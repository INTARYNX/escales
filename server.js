#!/usr/bin/env node
/* Escales — serveur léger (Node, sans dépendance) : fichiers statiques + API JSON + flux temps réel SSE */
'use strict';
const I18N = require('./shared/i18n.js'), M = I18N.M;
I18N.tokens = true;   // chaque joueur lit les phrases du jeu dans sa langue
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Game, DIFFS } = require('./shared/game.js');
const { createPush } = require('./push.js');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const SHARED = path.join(ROOT, 'shared');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

// Une fabrique : le serveur est instanciable (tests) au lieu d'être un script à effet de bord.
// Un salon n'existe que s'il a été créé par une inscription ; une simple lecture ne crée rien,
// et un salon vide est évacué — sinon 100 lectures suffisent à bloquer le serveur (revue C1).
function createServer(opts) {
  opts = opts || {};
  const env = opts.env || process.env;
  const num = function (v, def) { const n = Number(v); return isFinite(n) ? n : def; };
  const PORT = num(opts.port != null ? opts.port : env.PORT, 8080);
  const HOST = opts.host || env.HOST || '0.0.0.0';
  // Temps réel : un jour de jeu = un jour réel (le jour change à minuit, heure du serveur).
  const DAY_MS = Math.max(5, num(opts.daySeconds != null ? opts.daySeconds : env.DAY_SECONDS, 86400)) * 1000;
  const PACES = {
    reel: DAY_MS,
    vif: Math.max(5, num(opts.fastDaySeconds != null ? opts.fastDaySeconds : env.FAST_DAY_SECONDS, 300)) * 1000,
  };
  // durées de partie proposées (minutes), 0 = illimitée ; surchargeable pour les essais
  const DURATIONS = String(opts.durations || env.DURATIONS || '0').split(',').map(Number);
  // capital de départ d'un salon (30 000 pièces par défaut)
  const capitalEnv = opts.capital != null ? opts.capital : env.CAPITAL;
  const CAPITAL = num(capitalEnv, 0) > 0 ? num(capitalEnv, 0) : 0;
  const DATA = opts.dataDir || env.DATA_DIR || path.join(ROOT, 'data');
  const SAVE_FILE = path.join(DATA, 'rooms.json');
  const MAX_BODY = 32768;   // une trace d'entrees de manœuvre tient dans quelques kilo-octets
  const MAX_ROOMS = 100;            // nombre maximal de salons ouverts en mémoire
  const ROOM_TTL = 10 * 60 * 1000;  // un salon vide (aucun capitaine) et inactif est évacué
  const IP_QUOTA = 20;              // nombre de salons qu'une même adresse peut créer
  // derrière un proxy de confiance (nginx, Cloudflare) : l'adresse du joueur et le https viennent de ses en-têtes
  const TRUST_PROXY = !!(opts.trustProxy || env.TRUST_PROXY === '1');
  const push = createPush({ dataDir: DATA, contact: env.PUBLIC_URL, send: opts.pushSend, minDayMs: opts.pushMinDayMs || 6 * 3600 * 1000 });
  const SECURE = !!(opts.tlsCert || env.TLS_CERT) && !!(opts.tlsKey || env.TLS_KEY);

  const rooms = new Map();     // slug -> { slug, game, clients, sent, dirty }
  const meta = new Map();      // slug -> { at, ip }
  const ipCount = new Map();   // adresse -> nombre de salons créés
  const hits = new Map();      // cle de bridage -> { times, lastChat }

  // En-têtes de sécurité (revue M3). Aucune ressource externe : une CSP stricte passe.
  const SECURITY = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  };
  // Bridage du débit (revue M2) : chaque action diffuse l'état complet à tous les clients,
  // une rafale inonderait le salon (et le réseau).
  const RATE_WINDOW = 10000, RATE_PLAYER = 40, RATE_IP = 120, CHAT_MS = 2500;

  function rateOf(key) {
    let h = hits.get(key);
    if (!h) { h = { times: [], last: {} }; hits.set(key, h); }
    return h;
  }
  function allowRate(key, max, now) {
    const h = rateOf(key);
    const t = now - RATE_WINDOW;
    while (h.times.length && h.times[0] < t) h.times.shift();
    if (h.times.length >= max) return false;
    h.times.push(now);
    return true;
  }

  function startOfDay(now) { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function newGame(pace, gopts) {
    const dayMs = PACES[pace] || PACES.reel;
    const now = Date.now();
    gopts = gopts || {};
    return new Game({ dayMs: dayMs, now: now, epoch: dayMs === 86400000 ? startOfDay(now) : now, diff: gopts.diff, minutes: gopts.minutes, capital: CAPITAL || undefined });
  }
  function slugOf(s) {
    s = String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
    return s || 'principal';
  }
  function ipOf(req) {
    const h = TRUST_PROXY && req.headers['x-real-ip'];
    const a = h || (req.socket && req.socket.remoteAddress);
    return String(a || 'inconnu');
  }
  function touch(slug, ip) {
    const m = meta.get(slug);
    if (m) { m.at = Date.now(); if (ip) m.ip = ip; }
    else meta.set(slug, { at: Date.now(), ip: ip || null });
  }
  function dropRoom(slug) {
    if (!rooms.has(slug)) return;
    rooms.delete(slug);
    const m = meta.get(slug);
    meta.delete(slug);
    if (m && m.ip && ipCount.has(m.ip)) {
      const n = ipCount.get(m.ip) - 1;
      if (n > 0) ipCount.set(m.ip, n); else ipCount.delete(m.ip);
    }
  }
  // Un salon sans capitaine ne sert à rien : on l'évacue. En cas de saturation, on évince
  // d'abord les salons vides, les plus anciens d'abord ; un salon avec des capitaines reste.
  function evict(force) {
    const now = Date.now();
    const vide = [];
    for (const [slug, r] of rooms) {
      if (r.game.order.length || r.clients.size) continue;
      vide.push([slug, (meta.get(slug) || { at: now }).at]);
    }
    vide.sort(function (a, b) { return a[1] - b[1]; });
    for (const [slug, at] of vide) {
      if (force || now - at > ROOM_TTL) dropRoom(slug);
    }
  }
  // Renvoie { room } si le salon existe ou peut être créé, { error } sinon.
  // create = false : lecture seule (une lecture ne crée jamais de salon).
  function getRoom(slug, pace, gopts, create, ip) {
    let r = rooms.get(slug);
    if (r) { touch(slug, ip); return { room: r }; }
    if (!create) return { error: 'unknown' };
    if (ipCount.get(ip || '') >= IP_QUOTA) return { error: 'quota' };
    evict(true);
    if (rooms.size >= MAX_ROOMS) return { error: 'full' };
    r = { slug: slug, game: newGame(pace, gopts), clients: new Set(), sent: 0, dirty: true };
    rooms.set(slug, r);
    meta.set(slug, { at: Date.now(), ip: ip || null });
    ipCount.set(ip || '', (ipCount.get(ip || '') || 0) + 1);
    console.log('[salon] ' + slug + ' créé (' + (r.game.dayMs / 1000) + ' s par jour)');
    return { room: r };
  }

  function loadRooms() {
    try {
      const raw = JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8'));
      const now = Date.now();
      for (const slug of Object.keys(raw)) {
        if (rooms.size >= MAX_ROOMS) break;
        rooms.set(slug, { slug: slug, game: Game.fromJSON(raw[slug], now), clients: new Set(), sent: 0, dirty: false });
        meta.set(slug, { at: now, ip: null });
      }
      if (rooms.size) console.log('[salon] ' + rooms.size + ' salon(s) restauré(s)');
    } catch (e) {
      if (e.code !== 'ENOENT') console.error('[sauvegarde] illisible, démarrage à vide :', e.message);
    }
  }

  let saving = false;
  function save() {
    if (saving) return;
    saving = true;
    try {
      const out = {}, saved = [];
      let dirty = false;
      for (const [slug, r] of rooms) {
        if (!r.game.order.length) { r.dirty = false; continue; }   // un salon vide ne se sauvegarde pas
        if (r.dirty) dirty = true;
        out[slug] = r.game.toJSON(); saved.push(r);                // le fichier est réécrit en entier : tous les salons y vont
      }
      if (!dirty) return;
      fs.mkdirSync(DATA, { recursive: true });
      const tmp = SAVE_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(out));
      fs.renameSync(tmp, SAVE_FILE);
      for (const r of saved) r.dirty = false;
    } catch (e) {
      console.error('[sauvegarde] échec :', e.message);
    } finally {
      saving = false;
    }
  }

  function json(res, code, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) }, SECURITY));
    res.end(body);
  }

  // Le jeton de session passe dans un cookie HttpOnly (revue M3) : il ne se voit plus
  // dans l'URL du flux temps réel, ni dans les journaux du proxy.
  function cookiesOf(req) {
    const out = {};
    for (const part of String(req.headers.cookie || '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    }
    return out;
  }
  function sessionCookie(token, req) {
    const bits = ['pe_sess=' + encodeURIComponent(token), 'Path=/', 'HttpOnly', 'SameSite=Strict'];
    if (SECURE || (TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https')) bits.push('Secure');
    return bits.join('; ');
  }

  function readBody(req) {
    return new Promise(function (resolve, reject) {
      let n = 0, over = false;
      const chunks = [];
      req.on('data', function (c) {
        if (over) return;
        n += c.length;
        if (n > MAX_BODY) {
          over = true; chunks.length = 0;
          reject(Object.assign(new Error(M('Requête trop lourde.')), { code: 413 }));
          req.pause();
          return;
        }
        chunks.push(c);
      });
      req.on('end', function () {
        if (over) return;
        try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
        catch (e) { reject(Object.assign(new Error(M('JSON invalide.')), { code: 400 })); }
      });
      req.on('error', reject);
    });
  }

  function onlineOf(r) {
    const set = new Set();
    for (const c of r.clients) if (c.pid) set.add(c.pid);
    return set;
  }

  function broadcast(r) {
    if (!r.clients.size) return;
    const now = Date.now(), online = onlineOf(r), seq = r.game.logSeq;
    // journal incrémental (revue m7) : chaque client ne reçoit que les entrées qu'il n'a pas encore vues
    for (const c of r.clients) {
      const snap = r.game.snapshot(now, online, c.lastSeq === undefined ? null : c.lastSeq);
      c.res.write('event: state\ndata: ' + JSON.stringify(snap) + '\n\n');
      c.lastSeq = seq;
    }
    r.sent = now;
  }

  function stream(req, res, url) {
    const r = rooms.get(slugOf(url.searchParams.get('salon')));
    if (!r) return json(res, 404, { ok: false, error: M('Salon inconnu.') });
    touch(r.slug, ipOf(req));
    // la session vient du cookie HttpOnly ; le paramètre d'URL reste accepté (anciens clients)
    const tok = url.searchParams.get('token') || cookiesOf(req).pe_sess;
    const p = r.game.byToken(tok);
    res.writeHead(200, Object.assign({
      'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive', 'X-Accel-Buffering': 'no',
    }, SECURITY));
    if (req.socket) req.socket.setNoDelay(true);
    const client = { res: res, pid: p ? p.id : null, lastSeq: r.game.logSeq };
    r.clients.add(client);
    r.dirty = true;
    const data = JSON.stringify(r.game.snapshot(Date.now(), onlineOf(r)));
    res.write('event: state\ndata: ' + data + '\n\n');
    const beat = setInterval(function () { res.write(': ping\n\n'); }, 20000);
    req.on('close', function () { clearInterval(beat); r.clients.delete(client); r.dirty = true; });
  }

  function serveStatic(req, res, p) {
    const shared = p.indexOf('/shared/') === 0;
    const root = shared ? SHARED : PUBLIC;
    const rel = shared ? p.slice(8) : (p === '/' ? '/index.html' : p);
    const file = path.join(root, path.normalize(rel));
    if (file !== root && file.indexOf(root + path.sep) !== 0) return json(res, 403, { ok: false, error: 'Interdit.' });
    fs.stat(file, function (err, st) {
      if (err || !st.isFile()) return json(res, 404, { ok: false, error: 'Introuvable.' });
      const ext = path.extname(file).toLowerCase();
      // pages, scripts et styles sont revérifiés à chaque visite (« private » : Cloudflare ne les garde pas, sinon il impose 4 h) : une mise à jour ne mélange jamais deux versions
      const fresh = ext !== '.png' && ext !== '.webp', since = Date.parse(req.headers['if-modified-since'] || '');
      if (since >= Math.floor(st.mtimeMs / 1000) * 1000) { res.writeHead(304, Object.assign({ 'Cache-Control': fresh ? 'private, no-cache' : 'public, max-age=300' }, SECURITY)); return res.end(); }
      res.writeHead(200, Object.assign({
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': fresh ? 'private, no-cache' : 'public, max-age=300',
        'Last-Modified': st.mtime.toUTCString(),
      }, SECURITY));
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    });
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    try {
      if (p === '/api/health') return json(res, 200, { ok: true, rooms: rooms.size });
      if (p === '/api/state' && req.method === 'GET') {
        // lecture seule : une lecture ne crée pas de salon (revue C1)
        const r = rooms.get(slugOf(url.searchParams.get('salon')));
        if (!r) return json(res, 404, { ok: false, error: M('Salon inconnu.') });
        touch(r.slug, ipOf(req));
        return json(res, 200, r.game.snapshot(Date.now(), onlineOf(r)));
      }
      if (p === '/api/stream' && req.method === 'GET') return stream(req, res, url);
      if (p === '/api/join' && req.method === 'POST') {
        const b = await readBody(req);
        // reprise depuis un autre appareil : le code ne crée ni partie ni capitaine
        if (b.resume) {
          if (!allowRate('ip:' + ipOf(req), RATE_IP, Date.now())) return json(res, 429, { ok: false, error: M('Trop de demandes : ralentis un peu.') });
          const known = rooms.get(slugOf(b.salon));
          if (!known || !known.game.byToken(b.token)) return json(res, 404, { ok: false, error: M('Code de reprise inconnu.') });
        }
        const diff = DIFFS[b.diff] ? b.diff : 'expert';
        const minutes = DURATIONS.indexOf(Number(b.minutes)) >= 0 ? Number(b.minutes) : 0;
        const got = getRoom(slugOf(b.salon), b.pace === 'vif' ? 'vif' : 'reel', { diff: diff, minutes: minutes }, true, ipOf(req));
        if (got.error === 'quota') return json(res, 429, { ok: false, error: M('Trop de salons ouverts depuis cette adresse.') });
        if (got.error) return json(res, 503, { ok: false, error: M('Trop de salons ouverts.') });
        const r = got.room;
        const out = r.game.join(b.name, b.token, Date.now(), { company: b.company, home: b.home });
        if (out.ok) {
          r.dirty = true; broadcast(r);
          out.dayMs = r.game.dayMs; out.diff = r.game.diff; out.minutes = r.game.minutes;
          res.setHeader('Set-Cookie', sessionCookie(out.token, req));   // session HttpOnly (revue M3)
        }
        return json(res, out.ok ? 200 : 400, out);
      }
      if (p === '/api/act' && req.method === 'POST') {
        const b = await readBody(req);
        const now = Date.now();
        // bridage du débit (revue M2) : par adresse, puis par joueur
        if (!allowRate('ip:' + ipOf(req), RATE_IP, now)) return json(res, 429, { ok: false, error: M('Trop d\'ordres depuis cette adresse : ralentis un peu.') });
        const r = rooms.get(slugOf(b.salon));
        const pid = r ? r.game.byToken(b.token) : null;
        if (!pid) return json(res, 401, { ok: false, error: M('Session expirée : rejoins le salon.') });
        if (!allowRate('p:' + pid.id, RATE_PLAYER, now)) return json(res, 429, { ok: false, error: M('Trop d\'ordres en peu de temps : ralentis un peu.') });
        if (b.type === 'say' || b.type === 'emote') {
          const h = rateOf('p:' + pid.id);
          const last = h.last[b.type] || 0;
          if (now - last < CHAT_MS) return json(res, 429, { ok: false, error: M('Trop de messages : attends quelques secondes.') });
          h.last[b.type] = now;
        }
        const out = r.game.act(pid.id, b.type, b, now);
        if (out.ok && !out.read) { r.dirty = true; broadcast(r); }
        return json(res, out.ok ? 200 : 400, out);
      }
      if (p === '/api/push' && req.method === 'GET') return json(res, 200, { ok: true, key: push.publicKey() });
      if (p === '/api/push' && req.method === 'POST') {
        const b = await readBody(req);
        if (!allowRate('ip:' + ipOf(req), RATE_IP, Date.now())) return json(res, 429, { ok: false, error: M('Trop de demandes : ralentis un peu.') });
        const r = rooms.get(slugOf(b.salon)), pl = r ? r.game.byToken(b.token) : null;
        if (!pl) return json(res, 401, { ok: false, error: M('Session expirée : rejoins le salon.') });
        if (b.off) { push.unsubscribe(String(b.off), r.slug, pl.id); return json(res, 200, { ok: true }); }
        const ok = push.subscribe(r.slug, r.game, pl, b.sub);
        return json(res, ok ? 200 : 400, ok ? { ok: true } : { ok: false, error: M('Abonnement refusé.') });
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { ok: false, error: M('Méthode non autorisée.') });
      return serveStatic(req, res, p);
    } catch (e) {
      const code = e.code && e.code >= 400 && e.code < 600 ? e.code : 500;
      if (code >= 500) console.error(e);
      if (!res.headersSent) {
        json(res, code, { ok: false, error: code >= 500 ? M('Erreur du serveur.') : e.message });
        if (code === 413 && req.socket) req.socket.end();   // le corps était trop long : on coupe
      }
    }
  }

  const useTls = SECURE;
  const server = useTls
    ? https.createServer({ cert: fs.readFileSync(opts.tlsCert || env.TLS_CERT), key: fs.readFileSync(opts.tlsKey || env.TLS_KEY) }, handle)
    : http.createServer(handle);

  const tickTimer = setInterval(function () {
    const now = Date.now();
    for (const r of rooms.values()) {
      const before = r.game.rev;
      r.game.tick(now);
      const changed = r.game.rev !== before;
      if (changed) r.dirty = true;
      if (r.clients.size && (changed || now - r.sent >= 1000)) broadcast(r);
    }
    evict(false);   // les salons vides et inactifs s'en vont
  }, 500);
  const saveTimer = setInterval(save, 10000);
  const pushTimer = setInterval(function () { push.check(rooms, onlineOf, Date.now()); }, 30000);

  function shutdown() {
    clearInterval(tickTimer); clearInterval(saveTimer); clearInterval(pushTimer);
    for (const r of rooms.values()) r.dirty = true;
    save();
  }
  function listen(cb) { return server.listen(PORT, HOST, cb); }
  function close(cb) { clearInterval(tickTimer); clearInterval(saveTimer); clearInterval(pushTimer); server.close(cb); }

  loadRooms();

  return { server: server, rooms: rooms, handle: handle, listen: listen, close: close, save: save, push: push, onlineOf: onlineOf, shutdown: shutdown, slugOf: slugOf, PORT: PORT, HOST: HOST, DAY_MS: DAY_MS };
}

if (require.main === module) {
  const app = createServer();
  app.listen(function () {
    const proto = (process.env.TLS_CERT && process.env.TLS_KEY) ? 'https' : 'http';
    console.log('Escales — un jour dure ' + (app.DAY_MS / 1000) + M(' s'));
    console.log('  ' + proto + '://localhost:' + app.PORT);
    for (const list of Object.values(os.networkInterfaces())) {
      for (const i of list || []) if (i.family === 'IPv4' && !i.internal) console.log('  ' + proto + '://' + i.address + ':' + app.PORT + '  (téléphone, même Wi-Fi)');
    }
  });
  const bye = function () { app.shutdown(); process.exit(0); };
  process.on('SIGINT', bye);
  process.on('SIGTERM', bye);
}

module.exports = { createServer: createServer };

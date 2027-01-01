/* Escales — notifications du téléphone (Web Push), sans dépendance : VAPID (RFC 8292) et aes128gcm (RFC 8291).
   Prévient le capitaine absent : navire devant le port, glaces ou hauts-fonds en vue, radeau, navires prêts à partir.
   Les abonnements restent sur le serveur (push.json) ; ils n'apparaissent jamais dans l'état envoyé aux joueurs. */
'use strict';
const I18N = require('./shared/i18n.js'), M = I18N.M;
const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const path = require('path');
const WORLD = require('./shared/world.js');
const ALEAS = require('./shared/aleas.js');

const b64 = function (buf) { return Buffer.from(buf).toString('base64url'); };
const un64 = function (s) { return Buffer.from(String(s || ''), 'base64url'); };
// seuls les vrais services de notification sont joignables : le serveur ne sert pas de relais vers une adresse quelconque
const HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];
const MAX_DEVICES = 5, MORNING = 8, EVENING = 22;

function hkdf(salt, ikm, info, len) { return Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len)); }

// chiffre un message pour un appareil ; test : { priv, salt } figés pour vérifier l'exemple de la RFC
function encrypt(plain, p256dh, auth, test) {
  const ua = un64(p256dh), ec = crypto.createECDH('prime256v1');
  if (test) ec.setPrivateKey(un64(test.priv)); else ec.generateKeys();
  const as = ec.getPublicKey(), salt = test ? un64(test.salt) : crypto.randomBytes(16);
  const ikm = hkdf(un64(auth), ec.computeSecret(ua), Buffer.concat([Buffer.from('WebPush: info\0'), ua, as]), 32);
  const key = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const c = crypto.createCipheriv('aes-128-gcm', key, nonce), body = Buffer.concat([c.update(Buffer.from(plain)), c.update(Buffer.from([2])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(5); head.writeUInt32BE(4096, 0); head[4] = as.length;
  return Buffer.concat([salt, head, as, body]);
}

function checkSub(s) {
  let u;
  try { u = new URL(s && s.endpoint); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.port || u.username || u.href.length > 1000 || !HOSTS.some(function (h) { return h.test(u.hostname); })) return null;
  const k = s.keys || {}, pub = un64(k.p256dh);
  if (pub.length !== 65 || pub[0] !== 4 || un64(k.auth).length !== 16) return null;
  try { crypto.ECDH.convertKey(pub, 'prime256v1'); } catch (e) { return null; }   // le point doit être sur la courbe
  return { endpoint: u.href, p256dh: b64(pub), auth: b64(un64(k.auth)) };
}

function post(endpoint, headers, body) {
  return new Promise(function (resolve) {
    const req = https.request(endpoint, { method: 'POST', headers: headers, timeout: 10000 }, function (res) { res.resume(); res.on('end', function () { resolve(res.statusCode); }); });
    req.on('timeout', function () { req.destroy(); }); req.on('error', function () { resolve(0); });
    req.end(body);
  });
}

// Ce qui mérite un message pour ce joueur : [{ key, title, body }]. La clé évite d'envoyer deux fois la même chose.
function newsOf(game, p) {
  const out = [], name = function (id) { const q = WORLD.portById(id); return q ? q.name : id; };
  let idle = 0, only = null;
  const w = (p.wrecks || [])[(p.wrecks || []).length - 1];
  if (w && game.dayOf(w.at) >= game.day - 1) out.push({ key: 'wreck:' + w.at, title: w.name + M(' perdu'), body: w.text });
  (p.ships || []).forEach(function (s) {
    const tr = s.trip;
    if (tr) {
      const id = s.uid + ':' + (tr.at || tr.t0);   // l'heure du départ : t0 bouge à chaque changement de vitesse
      if (tr.enter) out.push({ key: 'enter:' + id, title: M('Devant ') + name(tr.to), body: s.nom + M(' attend à l\'entrée du port. Gare-le toi-même dans les 24 heures, sinon des remorqueurs payants le feront.') });
      else if (s.contract && s.contract.due && tr.t1 > s.contract.due) out.push({ key: 'late:' + s.uid + ':' + s.contract.due, title: M('En retard pour ') + name(tr.to), body: s.nom + M(' n\'arrivera pas dans les délais à cette vitesse.') });
      if (!tr.enter && tr.ev) { const d = ALEAS.describe(tr.ev); out.push({ key: 'alea:' + s.uid + ':' + tr.ev.at, title: s.nom + ' : ' + d.title.charAt(0).toLowerCase() + d.title.slice(1), body: d.text + M(' À toi de décider, sinon ton second le fera.') }); }
      else if (!tr.enter && s.fuel < -0.5) out.push({ key: 'fuel:' + id, title: M('Carburant trop juste'), body: s.nom + M(' tombera en panne sèche avant ') + name(tr.to) + M(' à cette vitesse. Ralentis.') });
      if (!tr.enter && tr.told) {
        if (tr.ice && !tr.ice.done) out.push({ key: 'ice:' + id, title: M('Glaces en vue'), body: s.nom + M(' approche d\'un champ d\'icebergs sur la route de ') + name(tr.to) + '.' });
        else if (tr.shoal && !tr.shoal.done) out.push({ key: 'shoal:' + id, title: M('Bancs de sable en vue'), body: s.nom + M(' approche de ') + tr.shoal.zone + '.' });
        else if (!tr.rescueDone) out.push({ key: 'raft:' + id, title: M('Un radeau à la dérive'), body: M('L\'équipage de ') + s.nom + M(' aperçoit un naufragé. Une seule tentative !') });
      }
    } else if (s.load || s.unload || s.yard || s.bunker) { /* les dockers travaillent : rien à demander au capitaine */
    } else if (s.agent) {   // l'agent s'en occupe ; il ne prévient que s'il est bloqué par le capitaine
      if (s.stuck && s.stuck.k !== 'freight') out.push({ key: 'agent:' + s.uid + ':' + s.stuck.at, title: s.nom + M(' : l\'agent est bloqué'), body: s.stuck.text });
    } else if (s.ready && game.dayOf(s.ready) === game.day) {
      out.push({ key: 'quay:' + s.uid + ':' + s.ready, title: s.nom + (s.contract ? M(' est chargé') : M(' est libre à quai')), body: s.contract ? M('Prêt à partir de ') + name(s.port) + M(' pour ') + name(s.contract.to) + '.' : M('La cargaison est payée. Le navire attend tes ordres à ') + name(s.port) + '.' });
    } else if (!s.laidUp && (s.lastActionDay || 0) < game.day) { idle++; only = s; }
  });
  if (idle) out.push({ key: 'day:' + game.day, title: M('Jour ') + game.day + M(' : où va-t-on, capitaine ?'), body: idle > 1 ? idle + M(' navires sont prêts à partir.') : only.nom + M(' est prêt à partir de ') + name(only.port) + '.' });
  return out;
}

function createPush(opts) {
  const FILE = path.join(opts.dataDir, 'push.json'), send = opts.send || post;
  let db = null, busy = false;
  function load() {
    if (db) return db;
    try { db = JSON.parse(fs.readFileSync(FILE, 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT') { console.error('[push] fichier illisible :', e.message); throw e; } db = {}; }
    if (!db.jwk) { db.jwk = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' }); db.players = {}; store(); }
    return db;
  }
  function store() {
    fs.mkdirSync(opts.dataDir, { recursive: true });
    fs.writeFileSync(FILE + '.tmp', JSON.stringify(db), { mode: 0o600 }); fs.renameSync(FILE + '.tmp', FILE);
  }
  function publicKey() { const k = load().jwk; return b64(Buffer.concat([Buffer.from([4]), un64(k.x), un64(k.y)])); }
  function vapid(endpoint) {
    const head = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' })), claims = b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: opts.contact || 'https://localhost' }));
    const key = crypto.createPrivateKey({ key: load().jwk, format: 'jwk' }), sig = crypto.sign('sha256', Buffer.from(head + '.' + claims), { key: key, dsaEncoding: 'ieee-p1363' });
    return 'vapid t=' + head + '.' + claims + '.' + b64(sig) + ', k=' + publicKey();
  }
  const idOf = function (slug, pid) { return slug + '/' + pid; };
  function remove(endpoint) {
    const all = load().players;
    for (const id in all) { all[id].subs = all[id].subs.filter(function (s) { return s.endpoint !== endpoint; }); if (!all[id].subs.length) delete all[id]; }
  }
  function subscribe(slug, game, p, raw) {
    const s = checkSub(raw); if (!s) return false;
    const old = load().players[idOf(slug, p.id)];
    const sent = old ? old.sent : newsOf(game, p).map(function (n) { return n.key; });   // ce qu'on voit déjà à l'écran n'est pas une nouvelle
    remove(s.endpoint);                                  // un appareil ne suit qu'un seul capitaine
    const e = db.players[idOf(slug, p.id)] || (db.players[idOf(slug, p.id)] = { subs: [], sent: sent });
    s.lang = raw.lang === 'en' ? 'en' : 'fr';
    e.subs.push(s); e.subs = e.subs.slice(-MAX_DEVICES); store();
    return true;
  }
  function unsubscribe(endpoint, slug, pid) {
    const e = load().players[idOf(slug, pid)];
    if (e && e.subs.some(function (s) { return s.endpoint === endpoint; })) { remove(endpoint); store(); }
  }
  async function deliver(id, msg) {
    const e = db.players[id];
    for (const s of e ? e.subs.slice() : []) {
      const body = encrypt(JSON.stringify({ title: I18N.render(msg.title, s.lang), body: I18N.render(msg.body, s.lang) }), s.p256dh, s.auth);
      const code = await send(s.endpoint, { Authorization: vapid(s.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', 'Content-Length': body.length, TTL: '43200', Urgency: 'normal' }, body);
      if (code === 404 || code === 410) { remove(s.endpoint); store(); }        // l'appareil s'est désabonné
      else if (code < 200 || code > 299) console.error('[push] refus du service : ' + code);
    }
  }
  // rooms : les salons ; onlineOf(r) : joueurs connectés. Pas de message la nuit : il part au matin.
  async function check(rooms, onlineOf, now) {
    if (busy) return;
    const h = new Date(now).getHours(); if (h < MORNING || h >= EVENING) return;
    busy = true;
    try {
      const all = load().players;
      for (const id of Object.keys(all)) {
        const cut = id.lastIndexOf('/'), r = rooms.get(id.slice(0, cut)), p = r && r.game.players[id.slice(cut + 1)];
        if (!p || r.game.over || r.game.dayMs < opts.minDayMs) continue;       // une partie accélérée se joue écran allumé
        const news = newsOf(r.game, p), fresh = news.filter(function (n) { return all[id].sent.indexOf(n.key) < 0; });
        const keys = news.map(function (n) { return n.key; });
        if (!fresh.length) { if (all[id].sent.length > keys.length + 20) { all[id].sent = keys; store(); } continue; }
        all[id].sent = all[id].sent.concat(fresh.map(function (n) { return n.key; })).slice(-60); store();
        if (onlineOf(r).has(p.id)) continue;                                    // il est devant l'écran : il le voit
        await deliver(id, fresh.length === 1 ? { title: fresh[0].title, body: fresh[0].body } : { title: fresh[0].title, body: fresh[0].body + M(' Et ') + (fresh.length - 1) + M(' autre') + (fresh.length > 2 ? M('s nouvelles') : M(' nouvelle')) + '.' });
      }
    } catch (e) { console.error('[push] ', e.message); } finally { busy = false; }
  }
  return { publicKey: publicKey, subscribe: subscribe, unsubscribe: unsubscribe, check: check };
}
module.exports = { createPush: createPush, encrypt: encrypt, checkSub: checkSub, newsOf: newsOf };

/* Escales — tests de la couche HTTP (serveur) : création de salon, sessions, bornes, sécurité.
   Ces tests couvrent la revue de code : un salon ne doit jamais être créé par une simple lecture
   (sinon 100 lectures suffisent à bloquer le serveur), et la sauvegarde ne doit pas conserver
   les salons vides. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server.js');

async function withServer(fn, opts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pe-srv-'));
  const app = createServer(Object.assign({ port: 0, host: '127.0.0.1', dataDir: dir, daySeconds: 3600 }, opts || {}));
  await new Promise(function (res) { app.listen(res); });
  const base = 'http://127.0.0.1:' + app.server.address().port;
  try {
    await fn(base, app, dir);
  } finally {
    if (app.server.closeAllConnections) app.server.closeAllConnections();
    await new Promise(function (res) { app.close(res); });
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
function post(base, path, body) {
  return fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

test('une lecture ne crée pas de salon', async function () {
  await withServer(async function (base, app) {
    const r = await fetch(base + '/api/state?salon=jamais-vu');
    assert.equal(r.status, 404);
    assert.equal((await r.json()).ok, false);
    const h = await (await fetch(base + '/api/health')).json();
    assert.equal(h.rooms, 0, 'aucun salon ne doit être créé par une lecture');
  });
});

test('cent lectures ne bloquent plus la création des salons', async function () {
  await withServer(async function (base, app) {
    for (let i = 0; i < 100; i++) {
      const r = await fetch(base + '/api/state?salon=plonge-' + i);
      assert.equal(r.status, 404);
    }
    const h = await (await fetch(base + '/api/health')).json();
    assert.equal(h.rooms, 0);
    const j = await post(base, '/api/join', { salon: 'principal', name: 'Lea', company: 'Lea & Cie', home: 'hambourg' });
    assert.equal(j.status, 200, 'un nouveau salon doit rester possible');
    assert.equal((await (await fetch(base + '/api/health')).json()).rooms, 1);
  });
});

test('le flux temps réel refuse un salon inconnu', async function () {
  await withServer(async function (base) {
    const r = await fetch(base + '/api/stream?salon=fantome');
    assert.equal(r.status, 404);
    await r.text();
  });
});

test('l\'inscription crée le salon, rend le jeton, et l\'état suit', async function () {
  await withServer(async function (base, app) {
    const j = await post(base, '/api/join', { salon: 'equipe', name: 'Lea', company: 'Lea & Cie', home: 'hambourg' });
    assert.equal(j.status, 200);
    const out = await j.json();
    assert.equal(out.ok, true);
    assert.ok(out.token && out.token.length >= 16);
    assert.equal(app.rooms.size, 1);
    const st = await (await fetch(base + '/api/state?salon=equipe')).json();
    assert.equal(st.players.length, 1);
    assert.equal(st.players[0].name, 'Lea');
    assert.ok(!('token' in st.players[0]), 'le jeton ne doit jamais sortir dans l\'état public');
  });
});

test('un salon vide ne se sauvegarde pas, un salon avec capitaine si', async function () {
  await withServer(async function (base, app, dir) {
    // une inscription refusée (nom vide) laisse un salon vide derrière elle
    const bad = await post(base, '/api/join', { salon: 'vide', name: '' });
    assert.equal(bad.status, 400);
    assert.equal(app.rooms.size, 1);
    app.save();
    const file = path.join(dir, 'rooms.json');
    assert.equal(fs.existsSync(file), false, 'un salon vide ne doit pas être écrit sur le disque');
    // avec un capitaine, le salon est sauvegardé
    await post(base, '/api/join', { salon: 'plein', name: 'Lea', company: 'Lea & Cie', home: 'hambourg' });
    app.save();
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(saved.plein, 'le salon du capitaine doit être sauvegardé');
    assert.ok(!saved.vide, 'le salon vide ne doit pas être sauvegardé');
  });
});

test('les salons vides sont évacués, un salon avec capitaine reste', async function () {
  await withServer(async function (base, app) {
    // une inscription refusée laisse un salon vide : il ne sert à rien, il part
    for (let i = 0; i < 5; i++) await post(base, '/api/join', { salon: 'evac-' + i, name: '' });
    assert.equal(app.rooms.size, 1, 'les salons vides sont évacués');
    // un salon avec des capitaines n'est jamais évacué
    await post(base, '/api/join', { salon: 'equipe', name: 'Lea' });
    await post(base, '/api/join', { salon: 'autre', name: 'Bob' });
    assert.ok(app.rooms.has('equipe'), 'le salon des capitaines reste');
    assert.ok(app.rooms.has('autre'));
  });
});

test('une action sans jeton est refusée', async function () {
  await withServer(async function (base) {
    await post(base, '/api/join', { salon: 'principal', name: 'Lea' });
    const r = await post(base, '/api/act', { salon: 'principal', type: 'say', text: 'bonjour' });
    assert.equal(r.status, 401);
  });
});

test('un corps de requête trop lourd est refusé', async function () {
  await withServer(async function (base) {
    const big = 'x'.repeat(40000);
    const r = await post(base, '/api/act', { salon: 'principal', type: 'say', text: big });
    assert.equal(r.status, 413);
  });
});

test('la traversée de chemin vers le serveur est refusée', async function () {
  await withServer(async function (base) {
    for (const u of ['/shared/../server.js', '/../server.js', '/shared/../../etc/passwd', '/%2e%2e/server.js']) {
      const r = await fetch(base + u);
      const txt = await r.text();
      assert.ok(r.status === 403 || r.status === 404, u + ' doit être refusé (' + r.status + ')');
      assert.ok(!txt.includes('createServer'), 'le contenu du serveur ne doit jamais sortir : ' + u);
    }
  });
});

test('les fichiers statiques sont servis et le reste est introuvable', async function () {
  await withServer(async function (base) {
    const ok = await fetch(base + '/');
    assert.equal(ok.status, 200);
    assert.ok((ok.headers.get('content-type') || '').includes('text/html'));
    const ko = await fetch(base + '/index.html.bidon');
    assert.equal(ko.status, 404);
  });
});
test('les en-tetes de securite sont servis (revue M3)', async function () {
  await withServer(async function (base) {
    for (const u of ['/', '/api/state?salon=x', '/index.html']) {
      const r = await fetch(base + u);
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff', u);
      assert.equal(r.headers.get('x-frame-options'), 'DENY', u);
      assert.equal(r.headers.get('referrer-policy'), 'no-referrer', u);
      assert.ok((r.headers.get('content-security-policy') || '').includes("script-src 'self'"), u);
    }
  });
});

test('la session passe par un cookie HttpOnly (revue M3)', async function () {
  await withServer(async function (base) {
    const j = await post(base, '/api/join', { salon: 'principal', name: 'Lea' });
    const cookie = j.headers.get('set-cookie') || '';
    assert.match(cookie, /pe_sess=/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    // le flux identifie le joueur grâce au cookie, sans jeton dans l'URL
    const ctrl = new AbortController();
    const res = await fetch(base + '/api/stream?salon=principal', { headers: { Cookie: cookie.split(';')[0] }, signal: ctrl.signal });
    const reader = res.body.getReader();
    const chunk = await reader.read();
    ctrl.abort();
    const txt = new TextDecoder().decode(chunk.value);
    const data = JSON.parse(txt.split('data: ')[1]);
    assert.equal(data.players[0].online, true, 'le joueur doit etre reconnu grace au cookie');
  });
});

test('une rafale d\'ordres est bridee (revue M2)', async function () {
  await withServer(async function (base) {
    const j = await post(base, '/api/join', { salon: 'principal', name: 'Lea' });
    const token = (await j.json()).token;
    let refuse = 0, accepte = 0;
    for (let i = 0; i < 60; i++) {
      const r = await post(base, '/api/act', { salon: 'principal', token: token, type: 'emote', k: 'coucou' });
      if (r.status === 429) refuse++; else accepte++;
    }
    assert.ok(refuse > 0, 'la rafale doit etre refusee');
    assert.ok(accepte <= 45, 'au plus 40 ordres par fenetre de 10 s');
  });
});


test('le journal n\'est renvoyé qu\'en increment (revue m7)', async function () {
  await withServer(async function (base, app) {
    const j = await post(base, '/api/join', { salon: 'journal', name: 'Lea' });
    const token = (await j.json()).token;
    const cookie = (j.headers.get('set-cookie') || '').split(';')[0];
    const ctrl = new AbortController();
    const res = await fetch(base + '/api/stream?salon=journal', { headers: { Cookie: cookie }, signal: ctrl.signal });
    const reader = res.body.getReader();
    let buf = '';
    const nextState = async function () {
      for (;;) {
        const cut = buf.lastIndexOf('data: ');
        const end = buf.indexOf('\n\n', cut);
        if (cut >= 0 && end > cut) {
          const raw = buf.slice(cut + 6, end);
          buf = buf.slice(end + 2);
          return JSON.parse(raw);
        }
        const chunk = await reader.read();
        if (chunk.done) throw new Error('flux terminé');
        buf += new TextDecoder().decode(chunk.value);
      }
    };
    const premier = await nextState();
    assert.ok(Array.isArray(premier.log), 'le premier état porte le journal');
    const total = premier.log.length;
    await post(base, '/api/act', { salon: 'journal', token: token, type: 'say', text: 'bonjour' });
    const second = await nextState();
    assert.equal(second.log.length, 1, 'seule la nouvelle entrée doit etre transmise');
    assert.equal(second.log[0].text, 'bonjour');
    assert.ok(second.logSeq >= total, 'le numéro de séquence accompagne le journal');
    ctrl.abort();
  });
});

test('les messages sont brides (revue M2)', async function () {
  await withServer(async function (base) {
    const j = await post(base, '/api/join', { salon: 'principal', name: 'Lea' });
    const token = (await j.json()).token;
    const r1 = await post(base, '/api/act', { salon: 'principal', token: token, type: 'say', text: 'bonjour' });
    assert.equal(r1.status, 200);
    const r2 = await post(base, '/api/act', { salon: 'principal', token: token, type: 'say', text: 'encore' });
    assert.equal(r2.status, 429, 'deux messages coup sur coup doivent etre refuses');
    // l'emoji a son propre compteur : il passe juste après un message
    const r3 = await post(base, '/api/act', { salon: 'principal', token: token, type: 'emote', k: 'coucou' });
    assert.equal(r3.status, 200);
  });
});


test('un script inchangé répond 304 et n\'est jamais gardé sans vérification', async function () {
  await withServer(async function (base) {
    const a = await fetch(base + '/js/app.js'); await a.text();
    assert.equal(a.headers.get('cache-control'), 'private, no-cache');
    const b = await fetch(base + '/js/app.js', { headers: { 'If-Modified-Since': a.headers.get('last-modified') } });
    assert.equal(b.status, 304);
    const c = await fetch(base + '/js/app.js', { headers: { 'If-Modified-Since': 'Thu, 01 Jan 1970 00:00:00 GMT' } }); await c.text();
    assert.equal(c.status, 200);
  });
});

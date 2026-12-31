/* Escales — notifications : chiffrement (exemple de la RFC 8291), abonnement, envoi, et sauvegarde des salons. */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server.js');
const { encrypt, checkSub } = require('../push.js');

const NOON = new Date(2027, 0, 5, 12).getTime(), NIGHT = new Date(2027, 0, 5, 3).getTime();
function device(n) {
  const ec = crypto.createECDH('prime256v1'); ec.generateKeys();
  return { endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, keys: { p256dh: ec.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') } };
}
async function withApp(fn, opts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pe-push-')), sent = [];
  const app = createServer(Object.assign({ port: 0, host: '127.0.0.1', dataDir: dir, pushSend: async function (url, h, body) { sent.push({ url: url, h: h, body: body }); return app.answer || 201; } }, opts));
  await new Promise(function (r) { app.listen(r); });
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const post = async function (p, b, h) { const r = await fetch(base + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, h), body: JSON.stringify(b) }); return { status: r.status, cookie: r.headers.get('set-cookie'), body: await r.json() }; };
  try { await fn({ app: app, dir: dir, sent: sent, post: post, base: base }); }
  finally { app.server.closeAllConnections(); await new Promise(function (r) { app.close(r); }); fs.rmSync(dir, { recursive: true, force: true }); }
}

test('le chiffrement donne l\'exemple de la RFC 8291', function () {
  const out = encrypt('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', { priv: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', salt: 'DGv6ra1nlYgDCS1FRnbzlw' });
  assert.equal(out.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('seuls les services de notification connus sont acceptés', function () {
  assert.ok(checkSub(device(1)));
  ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://fcm.googleapis.com.exemple.org/x', 'https://fcm.googleapis.com:8443/x', 'pas une adresse'].forEach(function (u) { assert.equal(checkSub(Object.assign(device(1), { endpoint: u })), null, u); });
  assert.equal(checkSub({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'AAAA', auth: 'AAAA' } }), null);
});

test('le capitaine absent est prévenu une seule fois, jamais la nuit, et l\'abonnement reste secret', async function () {
  await withApp(async function (t) {
    const j = (await t.post('/api/join', { salon: 'principal', name: 'Lea', home: 'hambourg' })).body, me = { salon: 'principal', token: j.token };
    assert.equal((await t.post('/api/push', { salon: 'principal', token: 'faux', sub: device(1) })).status, 401);
    assert.equal((await t.post('/api/push', Object.assign({ sub: device(1) }, me))).status, 200);
    const r = t.app.rooms.get('principal'), p = r.game.players[j.id], go = function (now) { return t.app.push.check(t.app.rooms, t.app.onlineOf, now); };
    p.ships.push({ uid: 1, id: 'cargo', name: 'Cargo', port: null, trip: { from: 'hambourg', to: 'dakar', t0: 1, t1: Date.now() + 1e9, pts: [[0, 0], [1, 1]], enter: { started: 1 } } });
    await go(NIGHT); assert.equal(t.sent.length, 0);
    await go(NOON); await go(NOON); assert.equal(t.sent.length, 1);
    assert.match(t.sent[0].h.Authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]{87}$/);
    const token = /t=([^,]+), k=(.+)$/.exec(t.sent[0].h.Authorization), parts = token[1].split('.'), pub = Buffer.from(token[2], 'base64url');
    const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') }, format: 'jwk' });
    assert.ok(crypto.verify('sha256', Buffer.from(parts[0] + '.' + parts[1]), { key: key, dsaEncoding: 'ieee-p1363' }, Buffer.from(parts[2], 'base64url')));
    p.ships.pop();
    assert.doesNotMatch(await (await fetch(t.base + '/api/state?salon=principal')).text(), /fcm\.googleapis/);
    // appareil désabonné : on l'oublie
    t.app.answer = 410; p.ships.push({ uid: 2, id: 'cargo', name: 'Cargo', port: 'hambourg', trip: null, lastActionDay: 0 });
    await go(NOON); assert.equal(t.sent.length, 2);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(t.dir, 'push.json'), 'utf8')).players, {});
  });
});

test('un salon inactif n\'est pas perdu quand un autre est sauvegardé', async function () {
  await withApp(async function (t) {
    await t.post('/api/join', { salon: 'un', name: 'Lea', home: 'hambourg' }); await t.post('/api/join', { salon: 'deux', name: 'Max', home: 'hambourg' });
    t.app.save(); t.app.rooms.get('un').dirty = true; t.app.save();
    assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(t.dir, 'rooms.json'), 'utf8'))).sort(), ['deux', 'un']);
  });
});

test('derrière un proxy de confiance : adresse réelle et cookie Secure ; sinon ces en-têtes sont ignorés', async function () {
  const h = { 'X-Real-IP': '203.0.113.7', 'X-Forwarded-Proto': 'https' };
  await withApp(async function (t) { assert.match((await t.post('/api/join', { salon: 'a', name: 'Lea', home: 'hambourg' }, h)).cookie, /Secure/); }, { trustProxy: true });
  await withApp(async function (t) { assert.doesNotMatch((await t.post('/api/join', { salon: 'a', name: 'Lea', home: 'hambourg' }, h)).cookie, /Secure/); });
});

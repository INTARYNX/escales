/* Vérifie dans le navigateur le sauvetage d'un naufragé (radeau à la dérive).
   Serveur d'essai à jour court : DAY_SECONDS=45 FAST_DAY_SECONDS=45 node server.js
   node tools/rescue-shot.js [base] */
'use strict';
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const base = process.argv[2] || 'http://127.0.0.1:8097';
const jpost = async (path, body) => { const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return r.json(); };
const jget = async (path) => { const r = await fetch(base + path); return r.json(); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const meOf = (snap, id) => snap.players.filter((x) => x.id === id)[0];

(async () => {
  // 1. chercher un salon dont la traversée Hambourg -> Londres tombe sur un naufrage
  let room = null, tok = null, pid = null, st = null;
  for (let i = 0; i < 80 && !room; i++) {
    const salon = 'rescue' + i + '-' + Date.now().toString(36).slice(-4);
    tok = 'tok' + i + Date.now().toString(36);
    const j = await jpost('/api/join', { salon: salon, name: 'Sauveur', company: 'Garde Côt.', home: 'hambourg', token: tok });
    if (!j.ok) { console.log('join KO', j.error); continue; }
    pid = j.id; tok = j.token;
    await jpost('/api/act', { salon: salon, token: tok, type: 'buyship', ship: 'neuf:caboteur' });
    const s1 = await jpost('/api/act', { salon: salon, token: tok, type: 'sail', to: 'londres', knots: 10 });
    if (!s1.ok) { console.log('sail KO', s1.error); continue; }
    const snap = await jget('/api/state?salon=' + encodeURIComponent(salon));
    const me = meOf(snap, pid);
    const ev = me && me.ship && me.ship.trip && me.ship.trip.plan && me.ship.trip.plan.event;
    process.stdout.write(ev + ' ');
    if (ev === 'naufrage') { room = salon; st = snap; }
  }
  console.log('');
  if (!room) throw new Error('aucun salon avec naufrage trouvé');
  const trip = meOf(st, pid).ship.trip;
  console.log('SALON:', room, '| trajet :', trip.days, 'jour(s) | prime :', trip.plan.detail.reward, 'pièces');

  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 1000 }, deviceScaleFactor: 2 });
  const errs = [];
  p.on('pageerror', (e) => { errs.push(e.message); console.log('ERR', e.message); });
  p.on('console', (m) => { if (m.type() === 'error') { errs.push(m.text()); console.log('CONSOLE', m.text()); } });
  const txt = async (sel) => (await p.textContent(sel)).replace(/\s+/g, ' ');
  await p.addInitScript((s0) => {
    try {
      localStorage.setItem('pe.token', s0.tok); localStorage.setItem('pe.name', 'Sauveur');
      localStorage.setItem('pe.salon', s0.room); localStorage.setItem('pe.pace', 'reel');
      localStorage.setItem('pe.company', 'Garde Côt.'); localStorage.setItem('pe.home', 'hambourg');
    } catch (e) {}
  }, { tok: tok, room: room });
  await p.goto(base + '/');
  await p.waitForSelector('#join.off', { state: 'attached' });
  console.log('CABINE:', (await txt('#chalk')).slice(0, 150));
  // 2. attendre que le quart signale le radeau (mi-traversée)
  await p.waitForSelector('#paper button[data-rescue]', { timeout: 150000 });
  console.log('RADEAU:', (await txt('#paper')).slice(0, 260));
  await p.screenshot({ path: 'shots/rescue-raft.png' });
  // 3. ouvrir la manœuvre et piloter en boucle fermée : le message donne le cap et la vitesse à tenir
  await p.click('#paper button[data-rescue]');
  await p.waitForTimeout(400);
  console.log('MANŒUVRE:', await txt('#rescue-msg'));
  await p.screenshot({ path: 'shots/rescue-start.png' });
  const held = {};
  const setKey = async (k, on) => { if (!!held[k] === on) return; held[k] = on; if (on) await p.keyboard.down(k); else await p.keyboard.up(k); };
  let shotApproach = false, shotHold = false, last = null, n = 0;
  for (; n < 760; n++) {
    const g = await p.evaluate(() => {
      const el = document.getElementById('rescue-msg');
      return { on: document.getElementById('rescue').classList.contains('on'), cap: el.getAttribute('data-cap'), vit: el.getAttribute('data-vit'), dist: Number(el.getAttribute('data-dist')), msg: el.textContent };
    });
    if (!g.on) break;
    last = g;
    if (!shotApproach && g.dist < 90) { shotApproach = true; await p.screenshot({ path: 'shots/rescue-approach.png' }); }
    if (!shotHold && /Auprès/.test(g.msg)) { shotHold = true; console.log('AUPRÈS:', g.msg); await p.screenshot({ path: 'shots/rescue-hold.png' }); }
    await setKey('ArrowLeft', g.cap === '<');
    await setKey('ArrowRight', g.cap === '>');
    await setKey('ArrowUp', g.vit === '+');
    await setKey('ArrowDown', g.vit === '-');
    await sleep(60);
  }
  for (const k of Object.keys(held)) await setKey(k, false);
  console.log('FIN MANŒUVRE:', last && last.msg);
  await p.waitForTimeout(2200);
  await p.click('.clipboard [data-panel="crew"]');
  await p.waitForTimeout(700);
  await p.screenshot({ path: 'shots/rescue-done.png' });
  console.log('JOURNAL:', (await txt('#paper')).slice(0, 340));
  console.log('ERREURS:', errs.length);
  await b.close();
  console.log('rescue ok');
})().catch((e) => { console.error(e.message); process.exit(1); });

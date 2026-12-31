/* Vérifie l'entrée au port dans le jeu : départ de Mombasa pour Dar es-Salaam (route sans hauts-fonds),
   le navire attend devant le port, capture du panneau et de la manœuvre d'accostage, accostage automatique
   (touches réelles), puis deuxième traversée où l'on appelle les remorqueurs depuis le panneau.
   Serveur d'essai : CAPITAL=500000 DAY_SECONDS=6. node tools/arrival-shot.js [base] */
'use strict';
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const base = process.argv[2] || 'http://127.0.0.1:8099';
const flat = (s) => String(s || '').replace(new RegExp(String.fromCharCode(92) + 's+', 'g'), ' ').trim();

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errs = [];
  p.on('pageerror', (e) => { errs.push(e.message); console.log('ERR', e.message); });
  p.on('console', (m) => { if (m.type() === 'error') { errs.push(m.text()); console.log('CONSOLE', m.text()); } });
  await p.goto(base + '/');
  await p.fill('#j-name', 'Sonde');
  await p.fill('#j-company', 'Ligne des ancres');
  await p.selectOption('#j-home', 'mombasa');
  const salon = 'entree' + Date.now().toString(36).slice(-4);
  await p.evaluate(() => { document.querySelector('#join details').open = true; }); await p.fill('#j-salon', salon);
  const waitQuarantine = async () => {
    for (let i = 0; i < 40; i++) {
      const st = await (await fetch(base + '/api/state?salon=' + salon)).json();
      const sh = st.players[0] && st.players[0].ship;
      if (!sh || !sh.quarantine) return;
      await p.waitForTimeout(1000);
    }
  };
  await p.click('#j-go'); await p.click('#tabs [data-tab="cabin"]');
  await p.waitForSelector('#join.off', { state: 'attached' });
  await p.waitForTimeout(1200);
  await p.click('.clipboard [data-panel="ship"]');
  await p.waitForTimeout(300);
  await p.click('#paper .lift button[data-floor="1"]');
  await p.waitForTimeout(300);
  await p.click('#paper button[data-act="buyship"][data-ship="neuf:cargo"]');
  await p.waitForTimeout(900);

  // ---------- traversée 1 : Mombasa -> Dar es-Salaam, accostage à la barre
  await p.click('.clipboard [data-panel="sail"]');
  await p.waitForTimeout(500);
  await p.click('#paper button[data-act="sail"][data-to="daressalaam"]:not([disabled])');
  await p.waitForTimeout(700);
  await p.click('#pilot-tug');            // les remorqueurs sortent le navire du port
  await p.waitForSelector('#paper [data-enter]', { timeout: 60000 });
  await p.waitForTimeout(500);
  console.log('PANNEAU:', flat(await p.textContent('#paper')).slice(0, 420));
  await p.screenshot({ path: 'shots/arrival-mer.png' });
  const hud0 = flat(await p.textContent('#hud'));
  await p.click('#paper [data-enter]');
  await p.waitForTimeout(500);
  console.log('JEU:', flat(await p.textContent('#pilot-title')), '|', flat(await p.textContent('#pilot-msg')));
  await p.screenshot({ path: 'shots/arrival-jeu.png' });
  // instrumentation de l'outil : l'état de la manœuvre est lu à chaque dessin
  await p.evaluate(() => { const d = PE.Pilot.draw; window.__st = null; PE.Pilot.draw = function (ctx, st, time) { window.__st = st; return d.call(PE.Pilot, ctx, st, time); }; });
  const keys = { ArrowUp: false, ArrowLeft: false, ArrowRight: false, ArrowDown: false };
  async function key(k, on) { if (keys[k] === on) return; keys[k] = on; if (on) await p.keyboard.down(k); else await p.keyboard.up(k); }
  const read = async () => {
    for (let k = 0; k < 20; k++) {
      const s = await p.evaluate(() => { const st = window.__st; return st ? { x: st.x, y: st.y, a: st.a, v: st.v, over: st.over, msg: st.msg, t: st.t, berth: st.berth } : null; });
      if (s) return s;
      await p.waitForTimeout(40);
    }
    return null;
  };
  let s = null;
  let phase = 0;
  for (let i = 0; i < 700; i++) {
    s = await read();
    if (!s || s.over) break;
    const b = s.berth;
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const dirx = Math.sin(b.a);
    const ex = cx - dirx * ((b.x1 - b.x0) / 2 + 34);
    const inBand = s.y > b.y0 - 8 && s.y < b.y1 + 8;
    const inBerth = s.x > b.x0 && s.x < b.x1 && s.y > b.y0 && s.y < b.y1;
    let want, fast;
    if (!phase) {
      want = Math.atan2(ex - s.x, -(cy - s.y));
      fast = true;
      if (inBand && Math.hypot(ex - s.x, cy - s.y) < 30) phase = 1;
    } else {
      want = b.a; fast = false;
      if (s.y < b.y0 - 6 || s.y > b.y1 + 6) { want = Math.atan2(0, -(cy - s.y)); fast = true; }
    }
    const d = Math.atan2(Math.sin(want - s.a), Math.cos(want - s.a));
    await key('ArrowLeft', d < -0.05); await key('ArrowRight', d > 0.05);
    await key('ArrowUp', fast ? (Math.abs(d) > 1 ? s.v < 7 : true) : (!inBerth && (Math.abs(d) < 0.3 ? s.v < 6 : s.v < 3)));
    await key('ArrowDown', false);
    await p.waitForTimeout(40);
  }
  for (const k of Object.keys(keys)) await key(k, false);
  console.log('ACCOSTAGE:', JSON.stringify(s ? { over: s.over, x: Math.round(s.x), y: Math.round(s.y), v: Math.round(s.v * 100) / 100, t: Math.round(s.t * 10) / 10, msg: s.msg } : null));
  await p.screenshot({ path: 'shots/arrival-accoste.png' });
  await p.waitForTimeout(2500);
  console.log('APRES ACCOSTAGE:', hud0, '->', flat(await p.textContent('#hud')));
  console.log('MODALE FERMEE:', await p.evaluate(() => !document.getElementById('pilot').classList.contains('on')), '| ligne d\'entrée encore affichée :', await p.locator('#paper [data-enter]').count());
  await p.screenshot({ path: 'shots/arrival-port.png' });

  // ---------- traversée 2 : retour, les remorqueurs accostent le navire
  await waitQuarantine();
  await p.click('.clipboard [data-panel="sail"]');
  await p.waitForSelector('#paper button[data-act="sail"][data-to="mombasa"]:not([disabled])', { timeout: 60000 });
  await p.click('#paper button[data-act="sail"][data-to="mombasa"]');
  await p.waitForTimeout(700);
  await p.click('#pilot-tug');
  await p.waitForSelector('#paper [data-enter]', { timeout: 60000 });
  await p.waitForTimeout(400);
  const hud2 = flat(await p.textContent('#hud'));
  await p.click('#paper [data-act="entertug"]');
  await p.waitForTimeout(2000);
  console.log('REMORQUEURS:', hud2, '->', flat(await p.textContent('#hud')), '| ligne d\'entrée encore affichée :', await p.locator('#paper [data-enter]').count());
  await p.screenshot({ path: 'shots/arrival-remorqueurs.png' });
  console.log('ERREURS:', errs.length);
  await b.close();
  console.log('arrival ok');
})().catch((e) => { console.error(e.message); process.exit(1); });

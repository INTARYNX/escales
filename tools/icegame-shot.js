/* Vérifie le mini-jeu des icebergs dans le jeu : départ de Point Hope en porte-conteneurs, champ annoncé à mi-traversée,
   capture du champ et du mini-jeu, puis les quatre modèles pilotés par un pilote automatique (passabilité du chenal).
   Serveur d'essai : CAPITAL=500000 DAY_SECONDS=6. node tools/icegame-shot.js [base] */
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
  await p.fill('#j-name', 'Glace');
  await p.fill('#j-company', 'Ligne polaire');
  await p.selectOption('#j-home', 'pointhope');
  await p.evaluate(() => { document.querySelector('#join details').open = true; }); await p.fill('#j-salon', 'glace' + Date.now().toString(36).slice(-4));
  await p.click('#j-go'); await p.click('#tabs [data-tab="cabin"]');
  await p.waitForSelector('#join.off', { state: 'attached' });
  await p.waitForTimeout(1200);
  await p.click('.clipboard [data-panel="ship"]');
  await p.waitForTimeout(300);
  await p.click('#paper .lift button[data-floor="1"]');   // étage 1 : les navires neufs
  await p.waitForTimeout(300);
  await p.click('#paper button[data-act="buyship"][data-ship="neuf:conteneur"]');
  await p.waitForTimeout(1000);
  await p.click('.clipboard [data-panel="sail"]');
  await p.waitForTimeout(500);
  await p.locator('#paper button[data-act="sail"]:not([disabled])').first().click();
  await p.waitForTimeout(600);
  await p.click('#pilot-tug');
  await p.waitForTimeout(2500);
  // le champ d'icebergs est annoncé à mi-traversée
  await p.waitForSelector('#paper [data-ice]', { timeout: 60000 });
  await p.waitForTimeout(600);
  console.log('PANNEAU:', flat(await p.textContent('#paper')).slice(0, 460));
  await p.screenshot({ path: 'shots/icegame-mer.png' });
  // le mini-jeu
  await p.click('#paper [data-ice]');
  await p.waitForTimeout(500);
  console.log('JEU:', flat(await p.textContent('#ice-title')), '|', flat(await p.textContent('#ice-msg')));
  await p.screenshot({ path: 'shots/icegame-jeu.png' });
  await p.keyboard.down('ArrowUp');
  await p.waitForTimeout(1600);
  await p.screenshot({ path: 'shots/icegame-jeu-marche.png' });
  await p.keyboard.up('ArrowUp');
  await p.click('#ice-quit');
  await p.waitForTimeout(300);
  // les quatre modèles : un pilote automatique suit le chenal ; capture à mi-parcours, puis résultat
  await p.evaluate(() => document.getElementById('ice').classList.add('on'));
  for (const id of ['caboteur', 'cargo', 'grand', 'conteneur']) {
    const mid = await p.evaluate((id) => {
      const st = PE.Field.create({ kind: 'ice', model: id, color: '#2e86de', cond: 100, seed: 4242 });
      const pilot = (st) => {
        const ch = st.channel; let best = 0, bd = 1e9;
        for (let i = 0; i < ch.length; i++) { const d = Math.hypot(ch[i][0] - st.x, ch[i][1] - st.y); if (d < bd) { bd = d; best = i; } }
        const look = st.hu.len / 2 + 10 + Math.abs(st.v) * 0.6;
        let acc = 0, j = best;
        while (j < ch.length - 1 && acc < look) { acc += Math.hypot(ch[j + 1][0] - ch[j][0], ch[j + 1][1] - ch[j][1]); j++; }
        const want = Math.atan2(ch[j][0] - st.x, -(ch[j][1] - st.y));
        const d = Math.atan2(Math.sin(want - st.a), Math.cos(want - st.a));
        const lim = st.hu.vmax * (Math.abs(d) > 0.5 ? 0.35 : Math.abs(d) > 0.2 ? 0.6 : 1);
        return { left: d < -0.06, right: d > 0.06, fwd: st.v < lim, back: st.v > lim + 2 };
      };
      const run = (until) => { while (!st.over && st.t < until && st.x > 128) PE.Field.update(st, pilot(st), 1 / 60); };
      run(PE.Field.LIMIT);
      PE.Field.draw(document.getElementById('ice-cv').getContext('2d'), st, st.t);
      document.getElementById('ice-title').textContent = id.toUpperCase();
      window.__st = st; window.__pilot = pilot;
      return { x: Math.round(st.x), y: Math.round(st.y), v: Math.round(st.v), hits: st.hits, bergs: st.bergs.length, voulu: st.hu.n };
    }, id);
    await p.waitForTimeout(150);
    await p.locator('#ice-cv').screenshot({ path: 'shots/icegame-' + id + '.png' });
    const end = await p.evaluate(() => { const st = window.__st; while (!st.over && st.t < PE.Field.LIMIT + 1) PE.Field.update(st, window.__pilot(st), 1 / 60); return { over: st.over, t: Math.round(st.t * 10) / 10, hits: st.hits, x: Math.round(st.x), msg: st.msg }; });
    console.log('MODELE', id, '| icebergs', mid.bergs + '/' + mid.voulu, '| à mi-parcours', JSON.stringify(mid), '| fin', JSON.stringify(end));
  }
  await p.evaluate(() => document.getElementById('ice').classList.remove('on'));
  // remorqueurs depuis le panneau de mer
  const hud0 = flat(await p.textContent('#hud'));
  await p.click('#paper [data-act="icetug"]');
  await p.waitForTimeout(1500);
  const hud1 = flat(await p.textContent('#hud'));
  const left = await p.locator('#paper [data-ice]').count();
  console.log('REMORQUEURS:', hud0, '->', hud1, '| ligne du champ encore affichée :', left);
  await p.screenshot({ path: 'shots/icegame-remorqueurs.png' });
  console.log('ERREURS:', errs.length);
  await b.close();
  console.log('icegame ok');
})().catch((e) => { console.error(e.message); process.exit(1); });

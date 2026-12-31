/* Vérifie le mini-jeu des hauts-fonds dans le jeu : départ de Londres pour Rotterdam (mer du Nord), champ annoncé à
   mi-traversée, capture du panneau et du mini-jeu, échouage volontaire sur le banc le plus proche (touches réelles),
   puis deuxième traversée Rotterdam -> Hambourg avec les remorqueurs depuis la modale, puis les quatre modèles
   pilotés par un pilote automatique (passabilité du chenal).
   Serveur d'essai : CAPITAL=500000 DAY_SECONDS=6. node tools/shoal-shot.js [base] */
'use strict';
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const base = process.argv[2] || 'http://127.0.0.1:8099';
const flat = (s) => String(s || '').replace(new RegExp(String.fromCharCode(92) + 's+', 'g'), ' ').trim();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errs = [];
  p.on('pageerror', (e) => { errs.push(e.message); console.log('ERR', e.message); });
  p.on('console', (m) => { if (m.type() === 'error') { errs.push(m.text()); console.log('CONSOLE', m.text()); } });
  await p.goto(base + '/');
  await p.fill('#j-name', 'Sonde');
  await p.fill('#j-company', 'Ligne des bancs');
  await p.selectOption('#j-home', 'londres');
  const salon = 'shoal' + Date.now().toString(36).slice(-4);
  await p.evaluate(() => { document.querySelector('#join details').open = true; }); await p.fill('#j-salon', salon);
  // si le port d'arrivée est en quarantaine (fièvre), le navire est retenu : on attend la levée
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
  await p.click('#paper .lift button[data-floor="1"]');   // étage 1 : les navires neufs
  await p.waitForTimeout(300);
  const ref = (await p.locator('#paper button[data-act="buyship"][data-ship="neuf:cargo"]').count()) ? 'neuf:cargo' : 'neuf:conteneur';
  await p.click('#paper button[data-act="buyship"][data-ship="' + ref + '"]');
  await p.waitForTimeout(1000);

  // ---------- traversée 1 : Londres -> Rotterdam, échouage volontaire
  await p.click('.clipboard [data-panel="sail"]');
  await p.waitForTimeout(500);
  await p.click('#paper button[data-act="sail"][data-to="rotterdam"]:not([disabled])');
  await p.waitForTimeout(600);
  await p.click('#pilot-tug');
  await p.waitForSelector('#paper [data-shoal]', { timeout: 60000 });
  await p.waitForTimeout(600);
  console.log('PANNEAU:', flat(await p.textContent('#paper')).slice(0, 520));
  await p.screenshot({ path: 'shots/shoal-mer.png' });
  const hud0 = flat(await p.textContent('#hud'));
  await p.click('#paper [data-shoal]');
  await p.waitForTimeout(500);
  console.log('JEU:', flat(await p.textContent('#shoal-title')), '|', flat(await p.textContent('#shoal-msg')));
  await p.screenshot({ path: 'shots/shoal-jeu.png' });
  // instrumentation de l'outil : l'état du champ vivant est récupéré à chaque dessin (aucune modification du jeu)
  await p.evaluate(() => { const d = PE.Field.draw; window.__st = null; PE.Field.draw = function (ctx, st, time) { window.__st = st; return d.call(PE.Field, ctx, st, time); }; });
  await p.waitForTimeout(300);   // le prochain dessin remplit window.__st
  const keys = { ArrowUp: false, ArrowLeft: false, ArrowRight: false };
  async function key(k, on) { if (keys[k] === on) return; keys[k] = on; if (on) await p.keyboard.down(k); else await p.keyboard.up(k); }
  const read = async () => {
    for (let k = 0; k < 20; k++) {
      const s = await p.evaluate(() => { const st = window.__st; return st ? { x: st.x, y: st.y, a: st.a, v: st.v, over: st.over, hits: st.hits, t: st.t, msg: st.msg, banks: st.bergs.map((o) => [o.cx, o.cy, o.r]) } : null; });
      if (s) return s;
      await p.waitForTimeout(40);
    }
    return null;
  };
  let s = null;
  for (let i = 0; i < 500; i++) {
    s = await read();
    if (!s || s.over) break;
    let bi = 0, bd = 1e9;
    for (let k = 0; k < s.banks.length; k++) { const d = Math.hypot(s.banks[k][0] - s.x, s.banks[k][1] - s.y) - s.banks[k][2]; if (d < bd) { bd = d; bi = k; } }
    const want = Math.atan2(s.banks[bi][0] - s.x, -(s.banks[bi][1] - s.y)), d = wrap(want - s.a);
    await key('ArrowUp', true); await key('ArrowLeft', d < -0.04); await key('ArrowRight', d > 0.04);
    await p.waitForTimeout(50);
  }
  for (const k of Object.keys(keys)) await key(k, false);
  console.log('ECHOUAGE:', JSON.stringify({ over: s && s.over, hits: s && s.hits, v: s && s.v, t: s && Math.round(s.t * 10) / 10, x: s && Math.round(s.x), y: s && Math.round(s.y), msg: s && s.msg }));
  await p.screenshot({ path: 'shots/shoal-echouage.png' });
  await p.waitForTimeout(2600);
  console.log('APRES ECHOUAGE:', hud0, '->', flat(await p.textContent('#hud')));
  console.log('MODALE FERMEE:', await p.evaluate(() => !document.getElementById('shoal').classList.contains('on')), '| ligne du champ encore affichée :', await p.locator('#paper [data-shoal]').count());
  await p.screenshot({ path: 'shots/shoal-apres.png' });

  // ---------- traversée 2 : Rotterdam -> Hambourg, remorqueurs depuis la modale
  // le navire attend devant le port : il entre à la barre (les remorqueurs l'accostent)
  await p.waitForSelector('#paper [data-enter]', { timeout: 60000 });
  await p.click('#paper [data-enter]');
  await p.waitForTimeout(400);
  await p.click('#pilot-tug');
  await p.waitForTimeout(1800);
  await waitQuarantine();
  await p.click('.clipboard [data-panel="sail"]');
  await p.waitForSelector('#paper button[data-act="sail"][data-to="hambourg"]:not([disabled])', { timeout: 60000 });
  await p.click('#paper button[data-act="sail"][data-to="hambourg"]');
  await p.waitForTimeout(600);
  await p.click('#pilot-tug');
  await p.waitForSelector('#paper [data-shoal]', { timeout: 60000 });
  await p.waitForTimeout(400);
  const hud2 = flat(await p.textContent('#hud'));
  await p.click('#paper [data-shoal]');
  await p.waitForTimeout(500);
  await p.click('#shoal-tug');
  await p.waitForTimeout(1500);
  console.log('REMORQUEURS:', hud2, '->', flat(await p.textContent('#hud')), '| modale fermée :', await p.evaluate(() => !document.getElementById('shoal').classList.contains('on')), '| ligne du champ encore affichée :', await p.locator('#paper [data-shoal]').count());

  // ---------- les quatre modèles : un pilote automatique suit le chenal ; capture à mi-parcours, puis résultat
  await p.evaluate(() => document.getElementById('shoal').classList.add('on'));
  for (const id of ['caboteur', 'cargo', 'grand', 'conteneur']) {
    const mid = await p.evaluate((id) => {
      const st = PE.Field.create({ kind: 'sand', model: id, color: '#2e86de', cond: 100, seed: 4242 });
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
      PE.Field.draw(document.getElementById('shoal-cv').getContext('2d'), st, st.t);
      document.getElementById('shoal-title').textContent = id.toUpperCase();
      window.__st = st; window.__pilot = pilot;
      return { x: Math.round(st.x), y: Math.round(st.y), v: Math.round(st.v), hits: st.hits, bancs: st.bergs.length, voulu: st.hu.n };
    }, id);
    await p.waitForTimeout(150);
    await p.locator('#shoal-cv').screenshot({ path: 'shots/shoal-' + id + '.png' });
    const end = await p.evaluate(() => { const st = window.__st; while (!st.over && st.t < PE.Field.LIMIT + 1) PE.Field.update(st, window.__pilot(st), 1 / 60); PE.Field.draw(document.getElementById('shoal-cv').getContext('2d'), st, st.t); return { over: st.over, t: Math.round(st.t * 10) / 10, hits: st.hits, x: Math.round(st.x), msg: st.msg }; });
    console.log('MODELE', id, '| bancs', mid.bancs + '/' + mid.voulu, '| à mi-parcours', JSON.stringify(mid), '| fin', JSON.stringify(end));
  }
  await p.evaluate(() => document.getElementById('shoal').classList.remove('on'));
  console.log('ERREURS:', errs.length);
  await b.close();
  console.log('shoal ok');
})().catch((e) => { console.error(e.message); process.exit(1); });

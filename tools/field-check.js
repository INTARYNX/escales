/* Vérifie que le serveur accepte une traversée réussie du champ de mer (revue C2) :
   le client pilote le champ dans le navigateur, le serveur rejoue la trace et valide.
   node tools/field-check.js [base] */
'use strict';
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const base = process.argv[2] || 'http://127.0.0.1:8090';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(base + '/');
  const salon = 'champ' + Date.now().toString(36).slice(-5);
  await page.fill('#j-name', 'Pilote');
  await page.fill('#j-company', 'Compagnie du Nord');
  await page.selectOption('#j-home', 'hambourg');
  await page.evaluate(() => { document.querySelector('#join details').open = true; }); await page.fill('#j-salon', salon);
  await page.evaluate(() => { document.querySelector('#join details').open = true; }); await page.evaluate(() => document.getElementById('j-pace').add(new Option('vif', 'vif'))); await page.selectOption('#j-pace', 'vif');
  await page.click('#j-go'); await page.click('#tabs [data-tab="cabin"]');
  await page.waitForSelector('#join.off', { state: 'attached', timeout: 8000 });
  await page.click('#paper button[data-act="buyship"][data-ship="caboteur"]');
  await page.waitForTimeout(700);
  // affrètement vers Rotterdam : la route traverse les hauts-fonds
  await page.click('.clipboard [data-panel="freight"]');
  await page.waitForTimeout(500);
  const btn = page.locator('#paper button[data-act="charter"]').first();
  await btn.click();
  await page.waitForTimeout(700);
  await page.click('.clipboard [data-panel="sail"]');
  await page.waitForTimeout(400);
  await page.click('#paper button[data-act="sail"][data-to="rotterdam"]');
  await page.waitForTimeout(600);
  // instrumentation : on lit l'etat du champ a chaque dessin et on pilote au clavier
  await page.evaluate(() => {
    const d = PE.Field.draw;
    window.__fs = null;
    PE.Field.draw = function (ctx, st, t) { window.__fs = st; return d.call(PE.Field, ctx, st, t); };
    window.__keys = {};
    window.__press = function (k, on) {
      if (!!window.__keys[k] === on) return;
      window.__keys[k] = on;
      document.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key: k, bubbles: true }));
    };
  });
  // le champ est annonce : on prend la barre
  await page.waitForSelector('#paper button[data-shoal]', { timeout: 120000 });
  await page.click('#paper button[data-shoal]');
  await page.waitForTimeout(800);
  // boucle de pilotage : on suit le chenal du champ
  for (let i = 0; i < 600; i++) {
    const st = await page.evaluate(() => {
      const s = window.__fs;
      return s ? { over: s.over, x: s.x, y: s.y, a: s.a, hits: s.hits, kind: s.kind } : null;
    });
    if (!st || st.over) break;
    const d = await page.evaluate(() => {
      const s = window.__fs;
      const ch = s.channel;
      let best = 0, bd = Infinity;
      for (let i = 0; i < ch.length; i++) {
        const dd = Math.hypot(ch[i][0] - s.x, ch[i][1] - s.y);
        if (dd < bd) { bd = dd; best = i; }
      }
      const t = ch[Math.min(ch.length - 1, best + 2)];
      const want = Math.atan2(t[0] - s.x, -(t[1] - s.y));
      const dd = Math.atan2(Math.sin(want - s.a), Math.cos(want - s.a));
      window.__press('ArrowUp', true);
      window.__press('ArrowLeft', dd < -0.04);
      window.__press('ArrowRight', dd > 0.04);
      return { over: s.over, hits: s.hits, x: Math.round(s.x), y: Math.round(s.y) };
    });
    if (d.over) break;
    if (i % 20 === 0) console.log('  etape', i, JSON.stringify(d), 'modal', await page.evaluate(() => document.getElementById('shoal').classList.contains('on')));
    await sleep(40);
  }
  await sleep(1500);
  const fin = await page.evaluate(() => {
    const s = window.__fs;
    return { over: s && s.over, hits: s && s.hits, msg: s && s.msg };
  });
  console.log('FIN CHAMP (client) :', JSON.stringify(fin));
  await sleep(1500);
  const hud = (await page.textContent('#hud')).replace(/\s+/g, ' ');
  console.log('HUD :', hud);
  const ligne = await page.locator('#paper [data-shoal]').count();
  console.log('ligne du champ encore affichée :', ligne, '(0 = le serveur a validé le passage)');
  console.log('ERREURS :', errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });

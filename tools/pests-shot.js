/* Vérifie les deux pestes du jeu d'origine : les rats (un navire mal tenu s'infeste) et la quarantaine
   (un port fermé par la fièvre retient le navire).
   Serveur d'essai : CAPITAL=500000 DAY_SECONDS=6. node tools/pests-shot.js [base] */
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
  await p.fill('#j-name', 'Peste');
  await p.fill('#j-company', 'Ligne des rats');
  await p.selectOption('#j-home', 'hambourg');
  const salon = 'pestes' + Date.now().toString(36).slice(-4);
  await p.evaluate(() => { document.querySelector('#join details').open = true; }); await p.fill('#j-salon', salon);
  await p.click('#j-go'); await p.click('#tabs [data-tab="cabin"]');
  await p.waitForSelector('#join.off', { state: 'attached' });
  await p.waitForTimeout(1200);

  // ---------- un navire d'occasion mal tenu (état ≤ 60 %) : les rats vont s'installer
  await p.click('.clipboard [data-panel="ship"]');
  await p.waitForTimeout(300);
  let bought = false;
  for (let day = 0; day < 12 && !bought; day++) {
    await p.click('#paper .lift button[data-floor="2"]');
    await p.waitForTimeout(250);
    const rows = p.locator('#paper .line');
    const n = await rows.count();
    for (let i = 0; i < n; i++) {
      const t = flat(await rows.nth(i).textContent());
      const mm = /état (\d+) %/.exec(t);
      if (mm && Number(mm[1]) <= 60) {
        const btn = rows.nth(i).locator('button[data-act="buyship"]');
        if (await btn.count() && await btn.isEnabled()) { await btn.click(); bought = true; break; }
      }
    }
    if (!bought) { await p.waitForTimeout(6500); await p.click('.clipboard [data-panel="ship"]'); await p.waitForTimeout(300); }
  }
  if (!bought) { console.log('aucune occasion en mauvais état trouvée'); await b.close(); return; }
  await p.waitForTimeout(1200);
  const hud0 = flat(await p.textContent('#hud'));
  console.log('NAVIRE:', hud0);
  // le jour change : les rats s'installent à quai (on interroge l'état du serveur)
  let rats = false;
  for (let i = 0; i < 120 && !rats; i++) {
    await p.waitForTimeout(500);
    const st = await (await fetch(base + '/api/state?salon=' + salon)).json();
    const sh = st.players[0] && st.players[0].ship;
    rats = !!(sh && sh.rats);
  }
  await p.click('.clipboard [data-panel="sail"]');   // panneau « Appareiller » : la section « À quai » y vit
  await p.waitForTimeout(400);
  console.log('RATS:', rats ? 'présents dans la cale' : 'absents');
  if (rats) {
    console.log('PANNEAU:', flat(await p.textContent('#paper')).slice(0, 300));
    await p.locator('#rat-cv').screenshot({ path: 'shots/pests-rat.png' });
    await p.screenshot({ path: 'shots/pests-rats.png' });
  }
  // ---------- quarantaine : un port est fermé par la fièvre
  const snap0 = await (await fetch(base + '/api/state?salon=' + salon)).json();
  console.log('PORTS EN QUARANTAINE:', (snap0.quarantine || []).join(', ') || 'aucun');
  let dest = null;
  for (let i = 0; i < 25 && !dest; i++) {
    await p.click('.clipboard [data-panel="sail"]');
    await p.waitForTimeout(350);
    const btns = p.locator('#paper button[data-act="sail"]:not([disabled])');
    const n = await btns.count();
    for (let k = 0; k < n; k++) {
      const line = await btns.nth(k).locator('xpath=ancestor::div[contains(@class,"line")]').textContent();
      if (flat(line).indexOf('quarantaine') >= 0) { dest = await btns.nth(k).getAttribute('data-to'); break; }
    }
    if (!dest) await p.waitForTimeout(3000);
  }
  if (!dest) { console.log('pas de port voisin en quarantaine à tester'); }
  else {
    await p.click('.clipboard [data-panel="sail"]');
    await p.waitForTimeout(400);
    await p.click('#paper button[data-act="sail"][data-to="' + dest + '"]:not([disabled])');
    await p.waitForTimeout(700);
    await p.click('#pilot-tug');
    await p.waitForSelector('#paper [data-enter]', { timeout: 60000 });
    await p.waitForTimeout(400);
    console.log('PANNEAU ENTREE:', flat(await p.textContent('#paper')).slice(0, 320));
    await p.screenshot({ path: 'shots/pests-quarantaine.png' });
    await p.click('#paper [data-enter]');
    await p.waitForTimeout(400);
    await p.click('#pilot-tug');     // les remorqueurs accostent le navire
    await p.waitForTimeout(2500);
    const st2 = await (await fetch(base + '/api/state?salon=' + salon)).json();
    console.log('APRES ENTREE:', flat(await p.textContent('#hud')), '| quarantaine du navire :', JSON.stringify(st2.players[0].ship.quarantine || null));
    await p.screenshot({ path: 'shots/pests-quarantaine-retenue.png' });
  }
  console.log('ERREURS:', errs.length);
  await b.close();
  console.log('pests ok');
})().catch((e) => { console.error(e.message); process.exit(1); });

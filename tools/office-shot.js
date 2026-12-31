/* Vérifie le bureau (comptes, banque, pavillon) et les cinq étages du courtier : node tools/office-shot.js [base] */
'use strict';
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const base = process.argv[2] || 'http://127.0.0.1:8099';
(async () => {
  const b = await chromium.launch();
  for (const [tag, vp, dpr] of [['mob', { width: 390, height: 844 }, 2], ['desk', { width: 1280, height: 900 }, 1]]) {
    const p = await b.newPage({ viewport: vp, deviceScaleFactor: dpr });
    p.on('pageerror', (e) => console.log('ERR', e.message));
    p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
    await p.goto(base + '/');
    await p.fill('#j-name', 'Bureau ' + tag);
    await p.fill('#j-company', 'Comptoir ' + tag);
    await p.click('#j-go'); await p.click('#tabs [data-tab="cabin"]');
    await p.waitForSelector('#join.off', { state: 'attached' });
    await p.waitForTimeout(1200);
    // acheter un caboteur d'occasion (étage 2)
    const buy = p.locator('#paper button[data-act="buyship"][data-ship="caboteur"]').first();
    if (await buy.count() && !(await buy.isDisabled())) { await buy.click(); await p.waitForTimeout(900); }
    // bureau
    await p.click('.clipboard [data-panel="office"]');
    await p.waitForTimeout(500);
    const t1 = (await p.textContent('#paper')).replace(/\s+/g, ' ');
    console.log('[' + tag + ' BUREAU]', t1.slice(0, 420));
    // emprunter
    const loan = p.locator('#paper button[data-act="loan"]').first();
    if (await loan.count() && !(await loan.isDisabled())) { await loan.click(); await p.waitForTimeout(900); }
    const t2 = (await p.textContent('#paper')).replace(/\s+/g, ' ');
    console.log('[' + tag + ' APRES EMPRUNT]', t2.slice(0, 420));
    // vérifier les comptes
    const of = p.locator('#paper button[data-act="office"]').first();
    if (await of.count()) { await of.click(); await p.waitForTimeout(800); }
    await p.screenshot({ path: 'shots/office-' + tag + '.png' });
    // courtier : les cinq étages
    await p.click('.clipboard [data-panel="ship"]');
    await p.waitForTimeout(400);
    for (const f of ['1', '2', '3', '4', '5']) {
      await p.click('#paper .lift button[data-floor="' + f + '"]');
      await p.waitForTimeout(300);
      const txt = (await p.textContent('#paper')).replace(/\s+/g, ' ');
      console.log('[' + tag + ' ETAGE ' + f + ']', txt.slice(0, 200));
      if (f === '1') await p.screenshot({ path: 'shots/broker-neuf-' + tag + '.png' });
      if (f === '5') await p.screenshot({ path: 'shots/broker-veille-' + tag + '.png' });
    }
    await p.close();
  }
  await b.close();
  console.log('office ok');
})().catch((e) => { console.error(e.message); process.exit(1); });

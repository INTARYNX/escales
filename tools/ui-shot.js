/* Captures de l'interface (cabine / carte) : node tools/ui-shot.js [base] [dossier] */
'use strict';
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const base = process.argv[2] || 'http://127.0.0.1:8099';
const outDir = process.argv[3] || 'shots';
(async () => {
  const browser = await chromium.launch();
  for (const [tag, vp, dpr] of [['mob', { width: 390, height: 844 }, 2], ['desk', { width: 1280, height: 900 }, 1]]) {
    const page = await browser.newPage({ viewport: vp, deviceScaleFactor: dpr });
    page.on('console', (m) => { if (m.type() === 'error') console.log('[' + tag + ' console]', m.text()); });
    page.on('pageerror', (e) => console.log('[' + tag + ' pageerror]', e.message));
    await page.goto(base + '/');
    await page.fill('#j-name', 'Amiral ' + tag);
    await page.fill('#j-company', 'Transports ' + tag);
    await page.click('#j-go'); await page.click('#tabs [data-tab="cabin"]');
    await page.waitForSelector('#join.off', { state: 'attached', timeout: 5000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: outDir + '/ui-' + tag + '-noship.png' });
    // acheter un caboteur
    const buy = page.locator('#paper button[data-act="buyship"][data-ship="caboteur"]').first();
    if (await buy.count() && !(await buy.isDisabled())) { await buy.click(); await page.waitForTimeout(1000); }
    await page.click('.clipboard [data-panel="freight"]');
    await page.waitForTimeout(600);
    await page.screenshot({ path: outDir + '/ui-' + tag + '-port.png' });
    await page.click('.clipboard [data-panel="fuel"]');
    await page.waitForTimeout(400);
    await page.screenshot({ path: outDir + '/ui-' + tag + '-fuel.png' });
    await page.click('.clipboard [data-panel="ship"]');
    await page.waitForTimeout(400);
    await page.screenshot({ path: outDir + '/ui-' + tag + '-broker.png' });
    await page.click('.clipboard [data-panel="crew"]');
    await page.waitForTimeout(400);
    await page.screenshot({ path: outDir + '/ui-' + tag + '-crew.png' });
    await page.click('#tabs button[data-view="map"]');
    await page.waitForTimeout(2200);
    await page.screenshot({ path: outDir + '/ui-' + tag + '-map.png' });
    await page.close();
  }
  await browser.close();
  console.log('ui shots ok');
})().catch((e) => { console.error(e.message); process.exit(1); });

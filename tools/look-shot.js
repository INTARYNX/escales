/* Captures du look de la cabine (haut de page + page entière, ordinateur et mobile) : node tools/look-shot.js [base] [dossier] */
'use strict';
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const base = process.argv[2] || 'http://127.0.0.1:8099';
const outDir = process.argv[3] || 'shots';
(async () => {
  const browser = await chromium.launch();
  for (const [tag, vp, dpr] of [['desk', { width: 1280, height: 900 }, 1], ['mob', { width: 390, height: 844 }, 2]]) {
    const page = await browser.newPage({ viewport: vp, deviceScaleFactor: dpr });
    page.on('console', (m) => { if (m.type() === 'error') console.log('[' + tag + ' console]', m.text()); });
    page.on('pageerror', (e) => console.log('[' + tag + ' pageerror]', e.message));
    await page.goto(base + '/');
    await page.fill('#j-name', 'Amiral ' + tag);
    await page.fill('#j-company', 'Transports ' + tag);
    await page.evaluate(() => { document.querySelector('#join details').open = true; }); await page.fill('#j-salon', 'look-' + tag + '-' + Date.now().toString(36));
    await page.click('#j-go'); await page.click('#tabs [data-tab="cabin"]');
    await page.waitForSelector('#join.off', { state: 'attached', timeout: 5000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: outDir + '/look-' + tag + '-join.png' });
    const buy = page.locator('#paper button[data-act="buyship"][data-ship="caboteur"]').first();
    if (await buy.count() && !(await buy.isDisabled())) { await buy.click(); await page.waitForTimeout(1000); }
    await page.click('.clipboard [data-panel="freight"]');
    await page.waitForTimeout(600);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: outDir + '/look-' + tag + '-cabin.png' });
    await page.screenshot({ path: outDir + '/look-' + tag + '-cabin-full.png', fullPage: true });
    await page.click('#tabs button[data-view="map"]');
    await page.waitForTimeout(2200);
    await page.screenshot({ path: outDir + '/look-' + tag + '-map.png' });
    await page.close();
  }
  await browser.close();
  console.log('look shots ok');
})().catch((e) => { console.error(e.message); process.exit(1); });

/* Débordement horizontal à 320 px : avec et sans la règle de ligne du grand livre. node tools/overflow-shot.js [base] */
'use strict';
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const base = process.argv[2] || 'http://127.0.0.1:8099';
function over() {
  const out = [];
  const vw = document.documentElement.clientWidth;
  document.querySelectorAll('body *').forEach((e) => {
    const r = e.getBoundingClientRect();
    if (r.width && (r.right > vw + 1 || e.scrollWidth > e.clientWidth + 1)) {
      out.push(e.tagName + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : '') + ' right=' + Math.round(r.right) + '/' + vw + ' sw=' + e.scrollWidth + ' cw=' + e.clientWidth);
    }
  });
  return out.slice(0, 12);
}
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 2 });
  await p.goto(base + '/');
  await p.fill('#j-name', 'Mini'); await p.fill('#j-company', 'Comptoir mini');
  await p.click('#j-go'); await p.click('#tabs [data-tab="cabin"]'); await p.waitForSelector('#join.off', { state: 'attached' }); await p.waitForTimeout(1200);
  const buy = p.locator('#paper button[data-act="buyship"][data-ship="caboteur"]').first();
  if (await buy.count() && !(await buy.isDisabled())) { await buy.click(); await p.waitForTimeout(900); }
  await p.click('.clipboard [data-panel="office"]'); await p.waitForTimeout(600);
  console.log('avec la règle :', JSON.stringify(await p.evaluate(over)));
  const cv = await p.evaluate(() => { const c = document.getElementById('room'); const r = c.getBoundingClientRect(); return { css: r.width, natif: c.width, echelle: +(r.width / c.width).toFixed(3), papier: document.getElementById('paper').clientWidth }; });
  console.log('illustration :', JSON.stringify(cv));
  await p.addStyleTag({ content: '.ledger td:first-child{white-space:normal !important}' });
  console.log('sans la règle :', JSON.stringify(await p.evaluate(over)));
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });

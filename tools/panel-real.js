/* Geste réel sur téléphone : on défile jusqu'au presse-papiers, on touche un ordre, on capture sans rien recaler.
   node tools/panel-real.js [base] */
'use strict';
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const base = process.argv[2] || 'http://127.0.0.1:8099';
const VPS = [['mob', { width: 390, height: 844 }], ['small', { width: 360, height: 640 }], ['mini', { width: 320, height: 568 }]];
function where() {
  const paper = document.getElementById('paper'), cv = document.getElementById('room');
  const pr = paper.getBoundingClientRect(), cr = cv ? cv.getBoundingClientRect() : null;
  return {
    scrollY: Math.round(window.scrollY), paperTop: Math.round(pr.top), paperBottom: Math.round(pr.bottom),
    illustration: cr ? { top: Math.round(cr.top), bottom: Math.round(cr.bottom), visible: cr.bottom > 0 && cr.top < window.innerHeight } : null,
    title: (paper.querySelector('h2') || {}).textContent || null,
    titleVisible: (function () { const h = paper.querySelector('h2'); if (!h) return false; const r = h.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight; })(),
    debordement: paper.scrollWidth > paper.clientWidth + 1 || document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
  };
}
(async () => {
  const b = await chromium.launch();
  for (const [tag, vp] of VPS) {
    const p = await b.newPage({ viewport: vp, deviceScaleFactor: 2 });
    p.on('pageerror', (e) => console.log('ERR', e.message));
    await p.goto(base + '/');
    await p.fill('#j-name', 'Réel ' + tag);
    await p.fill('#j-company', 'Comptoir ' + tag);
    await p.click('#j-go'); await p.click('#tabs [data-tab="cabin"]');
    await p.waitForSelector('#join.off', { state: 'attached' });
    await p.waitForTimeout(1200);
    const buy = p.locator('#paper button[data-act="buyship"][data-ship="caboteur"]').first();
    if (await buy.count() && !(await buy.isDisabled())) { await buy.click(); await p.waitForTimeout(900); }
    for (const [panel, name] of [['office', 'bureau'], ['ship', 'courtier']]) {
      await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await p.waitForTimeout(300);
      const before = await p.evaluate(where);
      await p.click('.clipboard [data-panel="' + panel + '"]');
      await p.waitForTimeout(700);
      const after = await p.evaluate(where);
      console.log('[' + tag + ' ' + name + '] avant :', JSON.stringify(before), ' après :', JSON.stringify(after));
      await p.screenshot({ path: 'shots/panel-reel-' + name + '-' + tag + '.png' });
    }
    await p.close();
  }
  await b.close();
  console.log('panel real ok');
})().catch((e) => { console.error(e.message); process.exit(1); });

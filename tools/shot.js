/* Capture d'écran d'une page : node tools/shot.js <url|fichier> <sortie.png> [largeur] [hauteur] [dpr] [attente_ms] */
'use strict';
const path = require('path');
const { chromium } = require('/usr/local/lib/node_modules/playwright');

(async () => {
  const [target, out, w = 1280, h = 800, dpr = 1, wait = 400] = process.argv.slice(2);
  if (!target || !out) { console.error('usage: node tools/shot.js <url|fichier> <sortie.png> [w] [h] [dpr] [wait]'); process.exit(2); }
  const url = /^(https?|file):/.test(target) ? target : 'file://' + path.resolve(target.split('?')[0]) + (target.includes('?') ? '?' + target.split('?')[1] : '');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[console]', m.type(), m.text()); });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(url);
  await page.waitForTimeout(+wait);
  await page.screenshot({ path: out });
  await browser.close();
  console.log('ok', out);
})().catch((e) => { console.error(e.message); process.exit(1); });

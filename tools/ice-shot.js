/* Vérifie la mer du nord dans le jeu : départ de Point Hope, puis contrôle de la vue en mer.
   node tools/ice-shot.js [base] */
'use strict';
const path = require('path');
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const base = process.argv[2] || 'http://127.0.0.1:8099';
const WORLD = require(path.join(__dirname, '..', 'shared', 'world.js'));
function maxLat(from, to) {
  const r = WORLD.routeBetween(from, to);
  let ymin = Infinity;
  r.line.forEach(function (q) { if (q[1] < ymin) ymin = q[1]; });
  return WORLD.LAT0 - ymin / WORLD.H * (WORLD.LAT0 - WORLD.LAT1);
}
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.on('pageerror', (e) => console.log('ERR', e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  await p.goto(base + '/');
  await p.fill('#j-name', 'Glace');
  await p.fill('#j-company', 'Ligne polaire');
  await p.selectOption('#j-home', 'pointhope');
  await p.evaluate(() => { document.querySelector('#join details').open = true; }); await p.fill('#j-salon', 'glace' + Date.now().toString(36).slice(-4));
  await p.click('#j-go'); await p.click('#tabs [data-tab="cabin"]');
  await p.waitForSelector('#join.off', { state: 'attached' });
  await p.waitForTimeout(1200);
  await p.click('#paper button[data-act="buyship"][data-ship="caboteur"]');
  await p.waitForTimeout(1000);
  await p.click('.clipboard [data-panel="sail"]');
  await p.waitForTimeout(500);
  const btn = p.locator('#paper button[data-act="sail"]').first();
  const dest = await btn.getAttribute('data-to');
  await btn.click();
  await p.waitForTimeout(600);
  await p.click('#pilot-tug');
  await p.waitForTimeout(3200);
  const info = await p.evaluate(() => {
    const c = document.getElementById('harbor'), d = c.getContext('2d').getImageData(266, 128, 50, 20).data;
    let white = 0;
    // blanc de jour (255) ou de nuit (138) : bien au-dessus de l'eau (68 le jour, 51 la nuit)
    for (let i = 0; i < d.length; i += 4) if (Math.min(d[i], d[i + 1], d[i + 2]) > 100) white++;
    return { blanc: white, total: d.length / 4, chalk: (document.getElementById('chalk').textContent || '').replace(/\s+/g, ' ').slice(0, 90) };
  });
  console.log('route pointhope -> ' + dest + ' : latitude max ' + maxLat('pointhope', dest).toFixed(1) + '° N');
  console.log('zone de l iceberg au premier plan : ' + info.blanc + ' pixels clairs sur ' + info.total + ' | ' + info.chalk);
  await p.screenshot({ path: 'shots/ice-port.png' });
  await b.close();
  // mer chaude : environ 5 % de pixels clairs (fuseaux de vagues) ; mer froide : plus de 35 % (glace)
  console.log(info.blanc > info.total * 0.25 ? 'icebergs ok' : 'ICEBERGS ABSENTS');
})().catch((e) => { console.error(e.message); process.exit(1); });

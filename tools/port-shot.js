/* Capture la vue d'un port : la scène (ville, quais, grues, reflets) et les navires des capitaines présents.
   Deux capitaines sont mis à quai dans le même port pour montrer les navires amarrés.
   node tools/port-shot.js [base] */
'use strict';
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const base = process.argv[2] || 'http://127.0.0.1:8097';

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const salon = 'port' + Date.now().toString(36).slice(-4);
  const mk = async function (name, company, home, ship) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    p.on('pageerror', function (e) { errs.push(e.message); console.log('ERR', e.message); });
    p.on('console', function (m) { if (m.type() === 'error') { errs.push(m.text()); console.log('CONSOLE', m.text()); } });
    await p.goto(base + '/');
    await p.fill('#j-name', name);
    await p.fill('#j-company', company);
    await p.selectOption('#j-home', home);
    await p.evaluate(() => { document.querySelector('#join details').open = true; }); await p.fill('#j-salon', salon);
    await p.click('#j-go'); await p.click('#tabs [data-tab="cabin"]');
    await p.waitForSelector('#join.off', { state: 'attached' });
    await p.waitForTimeout(900);
    await p.click('.clipboard [data-panel="ship"]');
    await p.waitForTimeout(400);
    await p.click('#paper .lift button[data-floor="1"]');
    await p.waitForTimeout(300);
    await p.click('#paper button[data-act="buyship"][data-ship="' + ship + '"]');
    await p.waitForTimeout(1000);
    return p;
  };
  const a = await mk('Lea', 'Ligne du Nord', 'hambourg', 'neuf:caboteur');
  const c = await mk('Bob', 'Armement du Sud', 'hambourg', 'neuf:conteneur');
  await a.click('#tabs button[data-tab="cabin"]');
  await a.waitForTimeout(1600);
  const box = await a.locator('#harbor').boundingBox();
  console.log('CANVAS PORT:', JSON.stringify(box));
  await a.screenshot({ path: 'shots/port-vue.png', fullPage: true });
  await a.locator('#harbor').scrollIntoViewIfNeeded();
  await a.waitForTimeout(300);
  await a.locator('#harbor').screenshot({ path: 'shots/port-scene.png' });
  // la vue en mer du capitaine qui a largué les amarres
  await c.click('.clipboard [data-panel="sail"]');
  await c.waitForTimeout(400);
  await c.click('#paper button[data-act="sail"]');
  await c.waitForTimeout(1500);
  await c.click('#tabs button[data-tab="cabin"]');
  await c.waitForTimeout(1600);
  await c.locator('#harbor').scrollIntoViewIfNeeded();
  await c.waitForTimeout(300);
  await c.locator('#harbor').screenshot({ path: 'shots/port-mer.png' });
  console.log('ERREURS:', errs.length);
  await b.close();
  console.log('port ok');
})().catch(function (e) { console.error(e.message); process.exit(1); });

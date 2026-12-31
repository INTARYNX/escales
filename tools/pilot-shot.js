/* Vérifie dans le navigateur : nœuds, sortie du port à la barre, propulseur transversal.
   Serveur d essai avec capital : CAPITAL=500000. node tools/pilot-shot.js [base] */
'use strict';
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const base = process.argv[2] || 'http://127.0.0.1:8099';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 1100 }, deviceScaleFactor: 2 });
  const errs = [];
  p.on('pageerror', (e) => { errs.push(e.message); console.log('ERR', e.message); });
  p.on('console', (m) => { if (m.type() === 'error') { errs.push(m.text()); console.log('CONSOLE', m.text()); } });
  const txt = async (sel) => (await p.textContent(sel)).replace(/\s+/g, ' ');
  await p.goto(base + '/');
  await p.fill('#j-name', 'Barre');
  await p.fill('#j-company', 'Ligne du Large');
  await p.selectOption('#j-home', 'hambourg');
  await p.evaluate(() => { document.querySelector('#join details').open = true; }); await p.fill('#j-salon', 'pilot-' + Date.now().toString(36));
  await p.click('#j-go'); await p.click('#tabs [data-tab="cabin"]');
  await p.waitForSelector('#join.off', { state: 'attached' });
  await p.waitForTimeout(1200);
  // courtier, étage 1 : un grand cargo neuf (propulseur transversal)
  await p.click('.clipboard [data-panel="ship"]');
  await p.waitForTimeout(400);
  await p.click('#paper .lift button[data-floor="1"]');
  await p.waitForTimeout(300);
  await p.click('#paper button[data-act="buyship"][data-ship="neuf:grand"]');
  await p.waitForTimeout(1000);
  await p.click('.clipboard [data-panel="sail"]');
  await p.waitForTimeout(500);
  console.log('PANNEAU:', (await txt('#paper')).slice(0, 520));
  await p.screenshot({ path: 'shots/pilot-sail.png' });
  // appareillage -> manœuvre de sortie
  await p.locator('#paper button[data-act="sail"]:not([disabled])').first().click();
  await p.waitForTimeout(500);
  console.log('SORTIE:', await txt('#pilot-title'), '|', await txt('#pilot-msg'));
  console.log('PROPULSEUR:', await p.locator('#pilot-thruster').evaluate((el) => el.classList.contains('on') && getComputedStyle(el).display));
  await p.screenshot({ path: 'shots/pilot-out.png' });
  // propulseur transversal : Q / E (ou Ctrl + flèches) ; E pousse vers tribord
  await p.keyboard.down('e');
  await p.waitForTimeout(900);
  await p.screenshot({ path: 'shots/pilot-out-thruster.png' });
  await p.keyboard.up('e');
  // remorqueurs : ils sortent le navire (300 pièces), puis l'appareillage suit
  await p.click('#pilot-tug');
  await p.waitForTimeout(3200);
  console.log('EN MER:', await p.locator('#pilot').evaluate((el) => el.classList.contains('on')), '|', (await txt('#chalk')).slice(0, 260));
  await p.screenshot({ path: 'shots/pilot-sea.png' });
  console.log('ERREURS:', errs.length);
  await b.close();
  console.log('pilot ok');
})().catch((e) => { console.error(e.message); process.exit(1); });

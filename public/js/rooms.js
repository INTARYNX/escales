/* Escales — les lieux à terre : l'entrée du courtier maritime (1280×370), et les bureaux de la compagnie (offices.js, 1280×340).
   Le décor occupe toute la largeur (les écrans étroits n'en montrent que le centre, x de 0 à 640).
   Le courtier, d'après l'écran du jeu d'origine : façade de briques, portes ouvertes, tapis rouge et ascenseur. */
(function () {
  'use strict';
  const M = window.I18N.M;
  const PE = window.PE, W = 1280, H = 340, OX = 320, lum = PE.lum, css = PE.css, lin = PE.lin, path = PE.path, line = PE.line;
  const WALL = [218, 178, 134], MAHO = [150, 78, 44], cache = {};

  // plafond à dalles lumineuses, en perspective vers le point de fuite
  function ceiling(g, x0, x1, X0, X1, y0, y1) {
    path(g, [[X0, y0], [X1, y0], [x1, y1], [x0, y1]], lin(g, 0, y0, 0, y1, [[0, [250, 250, 244]], [1, [214, 214, 206]]]));
    for (let k = 0; k <= 6; k++) { const t = k / 6; line(g, X0 + (X1 - X0) * t, y0, x0 + (x1 - x0) * t, y1, '#8d8a82', 2); }
    [0, 0.45, 0.78, 1].forEach(function (t) { line(g, X0 + (x0 - X0) * t, y0 + (y1 - y0) * t, X1 + (x1 - X1) * t, y0 + (y1 - y0) * t, '#8d8a82', 1.6); });
  }
  function wood(g, x, y, w, h, c) {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = lin(g, 0, y, 0, y + h, [[0, lum(c, 1.2)], [1, lum(c, 0.75)]]); g.fillRect(x, y, w, h);
    for (let k = 0; k < h * 1.3; k++) { const a = x + PE.hash(k, 1, 7) * w, b = y + PE.hash(k, 2, 7) * h; g.fillStyle = PE.hash(k, 3, 7) < 0.6 ? 'rgba(50,16,4,.26)' : 'rgba(255,196,140,.14)'; g.fillRect(a, b, 20 + PE.hash(k, 4, 7) * 90, 1); }
    g.restore();
  }

  // proportions de l'écran d'origine (640×370) : portes deux fois plus hautes que larges, ascenseur ouvert au fond du hall
  const BH = 370;
  function broker(g) {
    for (let r = 0; r * 10 < BH; r++) for (let x = -338 + (r % 2) * -13; x < 960; x += 26) {
      const n = PE.hash(x, r, 5), c = lum(n < 0.08 ? [150, 146, 142] : PE.mix([172, 78, 50], [128, 52, 36], n), 0.85 + PE.hash(x, r, 6) * 0.3);
      g.fillStyle = '#b8a490'; g.fillRect(x, r * 10, 26, 10); g.fillStyle = lin(g, 0, r * 10, 0, r * 10 + 9, [[0, lum(c, 1.25)], [0.3, c], [1, lum(c, 0.7)]]); g.fillRect(x, r * 10, 25, 8.8);
    }
    // hall : tout fuit vers (320, 150), le mur du fond est à 0,62
    const x0 = 206, x1 = 434, y0 = 74, y1 = 304, K = 0.62, bx0 = 249.3, bx1 = 390.7, by0 = 150 - 76 * K, by1 = 150 + 154 * K;
    ceiling(g, bx0, bx1, x0, x1, y0, by0);
    path(g, [[x0, y0], [bx0, by0], [bx0, by1], [x0, y1]], lin(g, x0, 0, bx0, 0, [[0, lum(WALL, 0.95)], [1, lum(WALL, 0.78)]])); path(g, [[x1, y0], [bx1, by0], [bx1, by1], [x1, y1]], lin(g, bx1, 0, x1, 0, [[0, lum(WALL, 0.88)], [1, lum(WALL, 0.68)]]));
    g.fillStyle = PE.rad(g, 320, 150, 5, 110, [[0, lum(WALL, 1.16)], [1, lum(WALL, 0.9)]]); g.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
    path(g, [[bx0, by1], [bx1, by1], [x1, y1], [x0, y1]], lin(g, 0, by1, 0, y1, [[0, [176, 162, 144]], [1, [236, 226, 208]]]));
    path(g, [[bx0, by1 - 4], [bx0, by1], [x0, y1], [x0, y1 - 6.5]], css(lum(MAHO, 0.8))); path(g, [[bx1, by1 - 4], [bx1, by1], [x1, y1], [x1, y1 - 6.5]], css(lum(MAHO, 0.65))); g.fillStyle = css(lum(MAHO, 0.75)); g.fillRect(bx0, by1 - 4, bx1 - bx0, 4);   // plinthes
    path(g, [[286, by1], [354, by1], [374.8, y1], [265.2, y1]], lin(g, 0, by1, 0, y1, [[0, [150, 24, 16]], [1, [218, 50, 28]]]));
    line(g, 289, by1, 270, y1, css(PE.BRASS), 1.5); line(g, 351, by1, 370, y1, css(PE.BRASS), 1.5);
    // ascenseur : cadre d'acier, cabine ouverte, tableau d'un cargo et main courante
    g.fillStyle = lin(g, 280, 0, 360, 0, [[0, [240, 240, 234]], [0.5, [176, 176, 172]], [1, [116, 116, 116]]]); g.fillRect(280, 138, 80, by1 - 138);
    g.fillStyle = '#2c221a'; g.fillRect(286, 144, 68, by1 - 144);
    path(g, [[286, 144], [354, 144], [345, 150], [295, 150]], '#f4f0e0'); path(g, [[286, 144], [295, 150], [295, 236], [286, by1]], css(lum(WALL, 0.72))); path(g, [[354, 144], [345, 150], [345, 236], [354, by1]], css(lum(WALL, 0.58)));
    path(g, [[295, 236], [345, 236], [354, by1], [286, by1]], css([128, 26, 20])); g.fillStyle = lin(g, 0, 150, 0, 236, [[0, lum(WALL, 1.2)], [1, lum(WALL, 0.86)]]); g.fillRect(295, 150, 50, 86);
    g.fillStyle = 'rgba(40,16,4,.35)'; g.fillRect(300, 167, 42, 28); wood(g, 299, 165, 42, 28, MAHO); g.fillStyle = lin(g, 0, 167, 0, 191, [[0, [120, 186, 226]], [0.6, [186, 220, 232]], [0.62, [40, 110, 140]], [1, [20, 74, 104]]]); g.fillRect(301.5, 167.5, 37, 23);
    const sp = PE.Ship.side('cargo', '#2e86de', 100, 0); g.drawImage(sp.c, 0, 0, sp.w, sp.h, 303, 170, 34, 34 * sp.h / sp.w);
    line(g, 296, 211.5, 344, 211.5, 'rgba(50,24,8,.45)', 2); line(g, 296, 209.5, 344, 209.5, css(PE.BRASS), 2); [303, 320, 337].forEach(function (x) { PE.ball(g, x, 210, 1.8, PE.BRASS); });
    for (let k = 0; k < 5; k++) { g.fillStyle = '#201a16'; g.fillRect(297 + k * 10, 122, 7, 7); if (k === 1) { g.fillStyle = '#ffb040'; g.fillRect(298.2 + k * 10, 123.2, 4.6, 4.6); } }
    g.fillStyle = 'rgba(40,16,4,.3)'; g.fillRect(265, 187, 8, 17); g.fillStyle = '#e8e4d8'; g.fillRect(264, 186, 8, 17); PE.ball(g, 268, 190.5, 2, [220, 60, 40]); PE.ball(g, 268, 198, 2, [90, 190, 90]);
    // encadrement et portes ouvertes
    g.fillStyle = css(STONE(1.1)); g.fillRect(192, 63, 256, 11); g.fillStyle = 'rgba(60,30,10,.4)'; g.fillRect(206, 74, 228, 2); [196, 434].forEach(function (x) { g.fillStyle = lin(g, x, 0, x + 10, 0, [[0, STONE(1.15)], [1, STONE(0.7)]]); g.fillRect(x, 74, 10, 230); });
    [70, 448].forEach(function (x, s) {
      g.fillStyle = 'rgba(20,8,4,.5)'; g.fillRect(x + 6, 76, 122, 232); wood(g, x, 70, 122, 236, [112, 60, 38]); g.fillStyle = 'rgba(255,214,170,.35)'; g.fillRect(x, 70, 122, 1.5);
      for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) { const a = x + 12 + i * 53, c = 82 + j * 55; g.fillStyle = 'rgba(20,6,0,.75)'; g.fillRect(a, c, 45, 45); g.fillStyle = 'rgba(255,206,160,.45)'; g.fillRect(a + 2, c + 43, 43, 2); g.fillRect(a + 43, c + 2, 2, 43); wood(g, a + 4, c + 4, 37, 37, [132, 72, 46]); g.fillStyle = 'rgba(255,214,170,.3)'; g.fillRect(a + 4, c + 4, 37, 1); }
      const h = s ? x + 116 : x + 6; line(g, h, 194, h, 222, css(lum(PE.BRASS, 0.7)), 4); line(g, h - 0.7, 194, h - 0.7, 222, css(lum(PE.BRASS, 1.3)), 1.4); [193, 223].forEach(function (y) { PE.ball(g, h, y, 3.2, PE.BRASS); });
      [92, 186, 280].forEach(function (y) { g.fillStyle = css(lum(PE.BRASS, 0.85)); g.fillRect(s ? x - 2 : x + 120, y, 4, 14); });   // gonds
    });
    // enseigne de pierre
    g.fillStyle = 'rgba(20,8,4,.5)'; g.fillRect(172, 11, 308, 50); g.fillStyle = lin(g, 0, 6, 0, 56, [[0, STONE(1.2)], [1, STONE(0.8)]]); g.fillRect(166, 6, 308, 50); g.strokeStyle = css(STONE(0.6)); g.lineWidth = 1.5; g.strokeRect(171, 11, 298, 40);
    PE.text(g, M('NAVIRES À VENDRE'), 320, 39, '#4a3626', '700 23px Georgia,serif', 'center', 'rgba(255,246,224,.8)');
    [[178, 18], [462, 18], [178, 44], [462, 44]].forEach(function (p) { PE.ball(g, p[0], p[1], 2.4, PE.BRASS); });
    // lanternes de part et d'autre de l'entrée
    [34, 606, -150, 790].forEach(function (x) {
      g.fillStyle = PE.rad(g, x, 152, 2, 84, [[0, [255, 214, 130], 0.55], [1, [255, 190, 100], 0]]); g.fillRect(x - 84, 68, 168, 168);
      g.fillStyle = '#17130f'; g.fillRect(x - 2.5, 112, 5, 14); path(g, [[x - 15, 132], [x, 121], [x + 15, 132]], '#17130f'); g.fillRect(x - 12, 132, 24, 42);
      g.fillStyle = lin(g, 0, 135, 0, 171, [[0, [255, 240, 190]], [1, [240, 170, 80]]]); g.fillRect(x - 9.5, 135, 8.5, 36); g.fillRect(x + 1, 135, 8.5, 36); path(g, [[x - 12, 174], [x + 12, 174], [x, 186]], '#17130f');
    });
    // marches
    [304, 326, 348].forEach(function (y, k) { g.fillStyle = lin(g, 0, y, 0, y + 22, [[0, [222, 150, 116]], [0.35, [196, 112, 80]], [0.4, [130, 56, 38]], [1, [96, 40, 28]]]); g.fillRect(-320, y, W, 22); for (let x = -320 + k * 7; x < 960; x += 14) { g.fillStyle = 'rgba(50,16,8,.4)'; g.fillRect(x, y, 1, 22); } });
  }
  function STONE(k) { return lum([212, 186, 156], k); }

  function draw(canvas, kind, n) {
    n = n || 0;
    const id = kind + ':' + n, bk = kind === 'broker', h = bk ? BH : H, z = 2;   // peint au double, pour rester net sur un téléphone
    if (!cache[id]) { const L = PE.layer(W * z, h * z); L.g.scale(z, z); L.g.translate(OX, 0); if (bk) broker(L.g); else PE.Offices.paint(L.g, n); L.g.setTransform(1, 0, 0, 1, 0, 0); PE.grain(L, 6, 3); PE.ham(L.g, W * z, h * z); cache[id] = L.c; }
    canvas.width = W * z; canvas.height = h * z;
    canvas.getContext('2d').drawImage(cache[id], 0, 0);
  }
  PE.Rooms = { draw: draw, W: W, H: H };
})();

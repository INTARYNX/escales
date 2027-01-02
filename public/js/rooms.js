/* Escales — le bureau de la compagnie et l'entrée du courtier maritime : 1280×340 et 1280×370.
   Ce sont des lieux à terre : le décor occupe toute la largeur (les écrans étroits n'en montrent que le centre, x de 0 à 640).
   Composition d'après les écrans du jeu d'origine : planisphère au mur, bureau d'acajou et fauteuils de cuir ;
   façade de briques, portes ouvertes, tapis rouge et ascenseur. */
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
  function chair(g, x, y, w, h) {
    g.fillStyle = PE.rad(g, x, y + h * 0.5, 0, w * 0.75, [[0, [92, 96, 108]], [0.35, [44, 46, 54]], [1, [10, 10, 14]]], x - w * 0.2, y + h * 0.12);
    g.beginPath(); g.moveTo(x - w / 2, y + h); g.quadraticCurveTo(x - w / 2 - 4, y + 2, x - w * 0.3, y); g.lineTo(x + w * 0.3, y); g.quadraticCurveTo(x + w / 2 + 4, y + 2, x + w / 2, y + h); g.fill();
    for (let k = 1; k < 4; k++) { const yy = y + h * k / 4; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - w * 0.45, yy); g.quadraticCurveTo(x, yy + 5, x + w * 0.45, yy); g.stroke(); g.strokeStyle = 'rgba(200,210,226,.28)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - w * 0.42, yy + 2.5); g.quadraticCurveTo(x, yy + 7, x + w * 0.42, yy + 2.5); g.stroke(); }
  }

  // Projection du bureau : X et Y se lisent sur le mur du fond (x 118 à 540, y 30 à 160), z est la distance en avant de ce mur.
  // Tout ce qui fuit passe par ici, donc vers le même point de fuite.
  const VX = 340, VY = 82, D = 350;
  function q(X, Y, z) { const k = D / (D - z); return [VX + (X - VX) * k, VY + (Y - VY) * k]; }
  function sideQuad(g, X, y0, y1, z0, z1, c) { path(g, [q(X, y0, z0), q(X, y0, z1), q(X, y1, z1), q(X, y1, z0)], c); }   // panneau sur un plan latéral
  function disc(g, X, Y, z, r, c) { const a = []; for (let k = 0; k < 28; k++) a.push(q(X, Y + Math.sin(k * 0.2244) * r, z + Math.cos(k * 0.2244) * r)); path(g, a, c); }

  function office(g) {
    g.save(); g.translate(0, 50);   // 50 de plus en haut (plafond et mur), 50 en bas (sol, bureau et fauteuils entiers)
    path(g, [q(118, -6, 0), q(540, -6, 0), q(540, -6, 260), q(118, -6, 260)], lin(g, 0, -50, 0, -6, [[0, [250, 250, 244]], [1, [214, 214, 206]]]));
    for (let k = 0; k <= 8; k++) { const a = q(118 + k * 52.75, -6, 0), b = q(118 + k * 52.75, -6, 260); line(g, a[0], a[1], b[0], b[1], '#8d8a82', 2); }
    [0, 52, 104].forEach(function (z) { const a = q(118, -6, z), b = q(540, -6, z); line(g, a[0], a[1], b[0], b[1], '#8d8a82', 1.6); });
    g.fillStyle = PE.rad(g, 330, 80, 20, 330, [[0, lum(WALL, 1.1)], [1, lum(WALL, 0.82)]]); g.fillRect(118, -6, 422, 166);
    path(g, [q(118, -6, 0), q(118, 160, 0), q(118, 160, 260), q(118, -6, 260)], lin(g, 0, 0, 118, 0, [[0, lum(WALL, 0.62)], [1, lum(WALL, 0.8)]]));
    path(g, [q(540, -6, 0), q(540, 160, 0), q(540, 160, 260), q(540, -6, 260)], lin(g, 540, 0, 640, 0, [[0, lum(WALL, 0.92)], [1, lum(WALL, 0.72)]]));
    path(g, [q(118, 160, 0), q(540, 160, 0), q(540, 160, 260), q(118, 160, 260)], lin(g, 0, 160, 0, 290, [[0, [62, 56, 56]], [1, [40, 36, 40]]]));
    // planisphère encadré : les vraies terres du jeu
    g.fillStyle = 'rgba(40,16,4,.35)'; g.fillRect(226, 42, 222, 96); wood(g, 220, 36, 222, 96, MAHO); g.fillStyle = '#f2ead2'; g.fillRect(227, 43, 208, 82);
    const L = window.LAND, w = 200, h = 74, im = g.createImageData(w, h);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const on = L.hr[Math.floor((y + 0.5) / h * L.SH2) * L.SW2 + Math.floor((x + 0.5) / w * L.SW2)], n = PE.noise2(x / 7, y / 7, 3), c = on ? (y < 7 ? [240, 244, 246] : PE.mix([64, 128, 62], [196, 140, 80], PE.smooth(0.45, 0.75, n))) : PE.mix([98, 162, 208], [64, 126, 180], y / h);
      im.data[i] = c[0]; im.data[i + 1] = c[1]; im.data[i + 2] = c[2]; im.data[i + 3] = 255;
    }
    g.putImageData(im, OX + 231, 97);   // putImageData ignore la translation path(g, [[231, 47], [330, 47], [280, 121], [231, 121]], 'rgba(255,255,255,.10)');
    // pendule accrochée au mur de gauche : la caisse dépasse du mur, son côté proche se voit de face
    path(g, [q(118, 48, 98), q(118, 106, 98), q(118, 106, 70), q(118, 48, 70)], 'rgba(30,12,4,.35)');
    path(g, [q(118, 44, 94), q(125, 44, 94), q(125, 102, 94), q(118, 102, 94)], css(lum(MAHO, 0.6)));
    sideQuad(g, 125, 44, 102, 70, 94, css(lum(MAHO, 1.15))); sideQuad(g, 125, 45.5, 100.5, 71.5, 92.5, css(MAHO));
    disc(g, 125, 57, 82, 9.5, css(lum(PE.BRASS, 1.1))); disc(g, 125, 57, 82, 7.6, '#f6f0dc');
    [[52, 82], [59, 76.5]].forEach(function (h) { const a = q(125, 57, 82), b = q(125, h[0], h[1]); line(g, a[0], a[1], b[0], b[1], '#201810', 1.3); });
    sideQuad(g, 125, 70, 98, 74, 90, '#24130a'); (function () { const a = q(125, 70, 82), b = q(125, 91, 80); line(g, a[0], a[1], b[0], b[1], '#d8b060', 1.3); })(); disc(g, 125, 91, 80, 3.6, css(lum(PE.BRASS, 1.15)));
    // buffet le long du mur de gauche : dessus et façade à tiroirs, qui viennent vers nous
    path(g, [q(150, 160, 34), q(158, 160, 34), q(158, 160, 260), q(150, 160, 260)], 'rgba(0,0,0,.35)');
    path(g, [q(118, 124, 34), q(153, 124, 34), q(153, 124, 260), q(118, 124, 260)], lin(g, 0, 130, 0, 230, [[0, lum(MAHO, 1.15)], [1, lum(MAHO, 1.5)]]));
    for (let k = 0; k < 9; k++) { const X = 121 + k * 3.6, z = 36 + PE.hash(k, 1, 15) * 90, a = q(X, 124, z), b = q(X, 124, z + 60 + PE.hash(k, 2, 15) * 70); line(g, a[0], a[1], b[0], b[1], 'rgba(60,20,6,.35)', 0.9); }
    sideQuad(g, 153, 124, 127, 34, 260, css(lum(MAHO, 1.75))); sideQuad(g, 150, 127, 160, 36, 260, lin(g, -60, 0, 130, 0, [[0, lum(MAHO, 0.8)], [1, lum(MAHO, 0.5)]]));
    for (let z = 38; z < 250; z += 42) for (let r = 0; r < 3; r++) {
      const y = 128.5 + r * 10;
      sideQuad(g, 150, y, y + 8.8, z, z + 39, 'rgba(24,6,0,.65)'); sideQuad(g, 150, y + 0.8, y + 8, z + 1.2, z + 37.8, css(lum(MAHO, 0.72 + z / 900))); sideQuad(g, 150, y + 0.8, y + 1.4, z + 1.2, z + 37.8, 'rgba(255,200,150,.3)');
      sideQuad(g, 150, y + 3.4, y + 5, z + 14, z + 25, css(lum(PE.BRASS, 1.15)));
    }
    // plante
    g.save(); g.translate(-40, 0); g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.ellipse(573, 176, 20, 4, 0, 0, 7); g.fill();
    PE.cyl(g, 556, 150, 30, 26, [150, 84, 54]);
    for (let k = 0; k < 46; k++) { const a = PE.hash(k, 1, 4) * 6.3, r = 6 + PE.hash(k, 2, 4) * 30, x = 571 + Math.cos(a) * r * 0.9, y = 108 + Math.sin(a) * r * 1.15, c = lum([58, 118, 56], 0.55 + PE.hash(k, 3, 4) * 0.9); line(g, 571, 148, x, y, 'rgba(50,60,30,.5)', 0.8); g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = css(c); g.beginPath(); g.ellipse(0, 0, 8, 3.6, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(210,240,190,.35)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(-7, 0); g.lineTo(7, 0); g.stroke(); g.restore(); }
    g.restore();
    // fauteuil et bureau, centrés sur le point de fuite
    g.save(); g.translate(-8, 0); chair(g, 348, 122, 118, 56);
    path(g, [[196, 164], [500, 164], [566, 200], [130, 200]], lin(g, 130, 164, 566, 200, [[0, lum(MAHO, 1.5)], [0.5, lum(MAHO, 1.12)], [1, lum(MAHO, 0.9)]]));
    for (let k = 0; k < 30; k++) { const t = PE.hash(k, 1, 8), y = 165 + t * 34, x0 = 196 - 66 * t, x1 = 500 + 66 * t, a = x0 + PE.hash(k, 2, 8) * (x1 - x0 - 90); line(g, a, y, a + 30 + PE.hash(k, 3, 8) * 60, y, 'rgba(60,20,6,.35)', 0.8); }
    g.fillStyle = css(lum(MAHO, 1.7)); g.fillRect(130, 200, 436, 2); g.fillStyle = css(lum(MAHO, 0.75)); g.fillRect(130, 202, 436, 5); wood(g, 146, 207, 404, 58, lum(MAHO, 0.7)); [146, 278, 416, 546].forEach(function (x) { g.fillStyle = css(lum(PE.BRASS, 0.9)); g.fillRect(x, 207, 2, 58); });
    g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(140, 265, 416, 6);
    path(g, [[256, 169], [412, 169], [436, 192], [236, 192]], '#1a1a1e'); path(g, [[264, 171], [404, 171], [424, 190], [250, 190]], css([160, 130, 88]));   // sous-main
    path(g, [[318, 172], [352, 174], [350, 184], [314, 182]], '#fbf8ee'); path(g, [[340, 175], [378, 172], [384, 183], [346, 186]], '#eae6d8'); for (let k = 0; k < 4; k++) line(g, 350, 176 + k * 2, 376, 174.6 + k * 2, 'rgba(60,60,80,.4)', 0.6);
    // l'ordinateur de la compagnie : moniteur beige, écran bleu et la courbe de la fortune
    const PC = [206, 186, 152];
    path(g, [[236, 170], [290, 170], [300, 166], [250, 165]], 'rgba(40,10,0,.35)');
    path(g, [[284, 122], [289, 125], [289, 157], [284, 160]], css(lum(PC, 0.55))); path(g, [[286, 160], [291, 159], [291, 166], [286, 169]], css(lum(PC, 0.5)));
    g.fillStyle = lin(g, 0, 160, 0, 169, [[0, lum(PC, 1.12)], [1, lum(PC, 0.82)]]); g.fillRect(234, 160, 52, 9); g.fillStyle = '#3a3026'; g.fillRect(262, 163, 19, 1.5); g.fillStyle = '#ff6a38'; g.fillRect(238, 163, 3, 1.5);
    g.fillStyle = lin(g, 0, 120, 0, 160, [[0, lum(PC, 1.25)], [1, lum(PC, 0.88)]]); g.fillRect(236, 120, 48, 40); g.fillStyle = css(lum(PC, 1.45)); g.fillRect(236, 120, 48, 1);
    g.fillStyle = '#2c2620'; g.fillRect(240, 124, 40, 30); g.fillStyle = '#0a5cb4'; g.fillRect(242, 126, 36, 26); g.fillStyle = '#ffffff'; g.fillRect(242, 126, 36, 3); g.fillRect(246, 132, 1, 17); g.fillRect(246, 148, 29, 1);
    [[247, 145], [252, 141], [257, 143], [262, 137], [267, 138], [274, 132]].forEach(function (p, k, all) { if (k) line(g, all[k - 1][0], all[k - 1][1], p[0], p[1], '#ffa040', 1.4); });
    // cadre posé sur le bureau, légèrement tourné : la photo d'un navire de la compagnie
    path(g, [[199, 187], [227, 184], [246, 180], [224, 181]], 'rgba(40,10,0,.38)');
    g.save(); g.transform(1, -0.1, -0.05, 1, 200, 155);
    g.fillStyle = css(lum(PE.BRASS, 0.55)); g.fillRect(-1.5, 0.5, 34, 32); g.fillStyle = lin(g, 0, 0, 32, 32, [[0, lum(PE.BRASS, 1.45)], [0.5, PE.BRASS], [1, lum(PE.BRASS, 0.7)]]); g.fillRect(0, 0, 33, 32);
    g.fillStyle = '#f4eedc'; g.fillRect(2.5, 2.5, 28, 27); g.fillStyle = lin(g, 0, 5, 0, 27, [[0, [120, 178, 220]], [0.62, [220, 226, 214]], [0.64, [48, 112, 146]], [1, [22, 70, 102]]]); g.fillRect(5, 5, 23, 22);
    const fp = PE.Ship.side('caboteur', '#d2422c', 100, 0); g.drawImage(fp.c, 0, 0, fp.w, fp.h, 6, 10, 21, 21 * fp.h / fp.w); path(g, [[5, 5], [15, 5], [9, 27], [5, 27]], 'rgba(255,255,255,.16)'); g.restore();
    // téléphone à touches
    path(g, [[454, 191], [506, 191], [512, 186], [500, 175], [462, 175]], 'rgba(40,10,0,.35)');
    path(g, [[462, 172], [494, 172], [502, 186], [454, 186]], lin(g, 0, 172, 0, 186, [[0, [214, 208, 190]], [1, [244, 240, 226]]])); path(g, [[454, 186], [502, 186], [502, 190], [454, 190]], css([176, 170, 152]));
    for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) { g.fillStyle = '#4a4a50'; g.fillRect(480 + k * 5 + r * 0.6, 174.5 + r * 2.8, 3.4, 1.7); }
    path(g, [[463, 170], [469, 168], [474, 170], [471, 186], [464, 188], [456, 186]], css([198, 192, 174])); path(g, [[463, 169], [469, 167], [473, 169], [469, 184], [463, 186], [457, 184]], lin(g, 456, 0, 474, 0, [[0, [252, 250, 240]], [1, [206, 200, 182]]]));
    // porte-stylos
    path(g, [[420, 171], [446, 171], [448, 175], [422, 175]], '#17171b'); g.fillStyle = '#34343c'; g.fillRect(422, 175, 26, 1.5);
    [[429, 422], [440, 446]].forEach(function (p) { line(g, p[0], 172, p[1], 155, '#1c1c22', 2.4); line(g, p[0] + (p[1] - p[0]) * 0.35, 166, p[1], 155, css(lum(PE.BRASS, 1.2)), 1.2); PE.ball(g, p[0], 172, 2, PE.BRASS); });
    g.restore(); g.restore();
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

  function draw(canvas, kind) {
    const bk = kind === 'broker', h = bk ? BH : H, z = bk ? 2 : 1;   // l'entrée est peinte au double, pour rester nette sur un téléphone
    if (!cache[kind]) { const L = PE.layer(W * z, h * z); L.g.scale(z, z); L.g.translate(OX, 0); (bk ? broker : office)(L.g); L.g.setTransform(1, 0, 0, 1, 0, 0); PE.grain(L, 6, 3); PE.ham(L.g, W * z, h * z); cache[kind] = L.c; }
    canvas.width = W * z; canvas.height = h * z;
    canvas.getContext('2d').drawImage(cache[kind], 0, 0);
  }
  PE.Rooms = { draw: draw, W: W, H: H };
})();

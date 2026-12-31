/* Escales — les villes : bâtiments, monuments, grues et arbres, et la composition de chacun des 28 ports.
   Chaque objet se peint sur g (la ville, à la lumière du jour) et sur l (ses lumières, visibles la nuit).
   Lumière en haut à gauche ; base : le bord du quai. */
(function () {
  'use strict';
  const PE = window.PE, lum = PE.lum, css = PE.css, lin = PE.lin, mix = PE.mix, path = PE.path, line = PE.line, cyl = PE.cyl;
  const STONE = [206, 192, 164], CREAM = [232, 220, 192], WHITE = [238, 236, 226], BRICK = [158, 78, 54], CONC = [176, 174, 168], SLATE = [84, 92, 108],
    TILE = [176, 88, 56], GLASS = [84, 126, 156], COPPER = [96, 156, 132], STEEL = [126, 134, 146], SAND = [214, 186, 138], GOLD = [226, 178, 72], REDL = [190, 66, 44];
  const WARM = ['rgba(255,214,120,.95)', 'rgba(255,190,96,.9)', 'rgba(255,236,176,.95)', 'rgba(190,220,255,.8)'];

  function K(g, l, rnd, base) {
    const o = { g: g, l: l, rnd: rnd, base: base };
    // corps : façade éclairée de la gauche, flanc droit à l'ombre
    o.body = function (x, top, w, h, c, sw) {
      sw = sw == null ? Math.min(12, w * 0.2) : sw;
      g.fillStyle = lin(g, x, top, x + w - sw, top + h * 0.6, [[0, lum(c, 1.16)], [0.5, c], [1, lum(c, 0.84)]]); g.fillRect(x, top, w - sw, h);
      g.fillStyle = lin(g, 0, top, 0, top + h, [[0, lum(c, 0.62)], [1, lum(c, 0.42)]]); g.fillRect(x + w - sw, top, sw, h);
      g.fillStyle = lin(g, 0, top + h - Math.min(30, h * 0.5), 0, top + h, [[0, [20, 24, 40], 0], [1, [20, 24, 40], 0.26]]); g.fillRect(x, top + h - Math.min(30, h * 0.5), w, Math.min(30, h * 0.5));
      return sw;
    };
    o.wins = function (x, y, w, h, dx, dy, ww, wh, lit) {
      for (let j = y; j + wh <= y + h; j += dy) for (let i = x; i + ww <= x + w; i += dx) {
        g.fillStyle = rnd() < 0.3 ? '#6d8494' : rnd() < 0.5 ? '#33404e' : '#465664'; g.fillRect(i, j, ww, wh);
        g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(i, j + wh, ww, 0.7);
        if (rnd() < (lit == null ? 0.42 : lit)) { l.fillStyle = WARM[Math.floor(rnd() * WARM.length)]; l.fillRect(i, j, ww, wh); }
      }
    };
    o.shop = function (x, w) {
      for (let i = x + 3; i < x + w - 7; i += 9) { g.fillStyle = '#2a323c'; g.fillRect(i, base - 8, 6, 7); if (rnd() < 0.6) { l.fillStyle = WARM[0]; l.fillRect(i, base - 8, 6, 7); } }
      if (rnd() < 0.45) { const c = rnd() < 0.5 ? REDL : [60, 116, 104]; for (let i = 0; i < w - 6; i += 4) { g.fillStyle = css(i % 8 ? lum(c, 1.1) : CREAM); g.fillRect(x + 3 + i, base - 12, 4, 3); } }
    };
    o.house = function (x, w, h, c, r) {
      const top = base - h, sw = o.body(x, top, w, h, c, 5), rh = Math.min(16, w * 0.36), m = x + (w - sw) / 2;
      path(g, [[m, top - rh], [m + sw, top - rh + 1], [x + w + 1.5, top + 1], [x + w - sw + 1, top + 1]], css(lum(r, 0.55)));
      path(g, [[x - 2, top + 1], [m, top - rh], [x + w - sw + 2, top + 1]], lin(g, x, top - rh, x + w, top, [[0, lum(r, 1.3)], [1, lum(r, 0.8)]]));
      for (let k = 3; k < rh; k += 2.5) line(g, m - (w - sw) / 2 * k / rh, top - rh + k, m + (w - sw) / 2 * k / rh, top - rh + k, 'rgba(50,16,6,.22)', 0.7);
      if (rnd() < 0.6) { const q = x + w * 0.62; o.body(q, top - rh + 1, 5, 9, BRICK, 1.5); }
      o.wins(x + 4, top + 5, w - sw - 6, h - 18, 8, 10, 4, 6); o.shop(x, w - sw);
    };
    o.block = function (x, w, h, c) {
      const top = base - h, sw = o.body(x, top, w, h, c);
      g.fillStyle = css(lum(c, 1.3)); g.fillRect(x - 1, top - 2, w - sw + 2, 3); g.fillStyle = css(lum(c, 0.7)); g.fillRect(x, top + 1, w - sw, 1.2);
      if (w > 24) { o.body(x + 5, top - 8, w * 0.3, 7, lum(c, 0.85), 3); line(g, x + w * 0.6, top, x + w * 0.6, top - 14, '#3a4250', 1); }
      o.wins(x + 4, top + 6, w - sw - 6, h - 20, 7, 8, 4, 4.6); o.shop(x, w - sw);
    };
    o.glass = function (x, w, h, c) {
      const top = base - h, sw = Math.min(14, w * 0.26); c = c || GLASS;
      g.fillStyle = lin(g, x, top, x + w * 0.5, base, [[0, mix(c, [220, 236, 246], 0.65)], [0.35, mix(c, [200, 224, 240], 0.3)], [0.6, c], [1, lum(c, 0.6)]]); g.fillRect(x, top, w - sw, h);
      g.fillStyle = lin(g, 0, top, 0, base, [[0, lum(c, 0.7)], [1, lum(c, 0.36)]]); g.fillRect(x + w - sw, top, sw, h);
      for (let j = top + 5; j < base; j += 5) { g.fillStyle = 'rgba(16,28,44,.30)'; g.fillRect(x, j, w, 1); }
      for (let i = x + 5; i < x + w - sw; i += 5) { g.fillStyle = 'rgba(240,250,255,.13)'; g.fillRect(i, top, 0.8, h); }
      for (let j = top + 6; j < base - 6; j += 5) for (let i = x + 1; i < x + w - sw - 3; i += 5) if (rnd() < 0.3) { l.fillStyle = WARM[Math.floor(rnd() * 4)]; l.fillRect(i, j, 4, 3.4); }
      g.fillStyle = css(lum(c, 0.55)); g.fillRect(x + 4, top - 4, w - sw - 8, 4);
      line(g, x + w * 0.4, top - 4, x + w * 0.4, top - 16, '#49525e', 1.2); l.fillStyle = '#ff5a3c'; l.fillRect(x + w * 0.4 - 1, top - 17, 2, 2);
    };
    o.shed = function (x, w, h, c, r) {
      const top = base - h, sw = o.body(x, top, w, h, c, 6), n = Math.max(1, Math.round(w / 34)), q = (w - sw) / n;
      for (let i = 0; i < n; i++) {
        path(g, [[x + i * q - 1, top + 1], [x + (i + 0.5) * q, top - 11], [x + (i + 1) * q + 1, top + 1]], lin(g, x + i * q, top - 11, x + (i + 1) * q, top, [[0, lum(r, 1.35)], [0.5, r], [1, lum(r, 0.6)]]));
        const m = x + (i + 0.5) * q; g.fillStyle = '#2c2a2c'; g.beginPath(); g.moveTo(m - 6, base); g.lineTo(m - 6, base - 11); g.quadraticCurveTo(m, base - 17, m + 6, base - 11); g.lineTo(m + 6, base); g.fill();
        g.fillStyle = css(lum(c, 0.7)); for (let k = -4; k < 6; k += 3) g.fillRect(m + k, base - 10, 0.8, 10);
        if (rnd() < 0.5) { l.fillStyle = 'rgba(255,200,110,.8)'; l.fillRect(m - 4, base - 9, 8, 9); }
        o.wins(m - 5, top + 3, 11, 6, 6, 8, 4, 4, 0.4);
      }
    };
    o.dome = function (cx, y, r, c, k) {
      k = k || 1;
      g.save(); g.translate(cx, y); g.scale(1, k); g.beginPath(); g.arc(0, 0, r, Math.PI, 0); g.closePath();
      g.fillStyle = PE.rad(g, 0, 0, 0, r * 1.45, [[0, lum(c, 1.55)], [0.4, lum(c, 1.08)], [1, lum(c, 0.42)]], -r * 0.42, -r * 0.55); g.fill();
      for (let a = -2; a <= 2; a++) { g.strokeStyle = 'rgba(40,30,30,.16)'; g.lineWidth = 0.8; g.beginPath(); g.ellipse(0, 0, Math.abs(a) * r / 2.6 + 0.1, r, 0, a < 0 ? Math.PI : -Math.PI / 2, a < 0 ? Math.PI * 1.5 : 0); g.stroke(); }
      g.restore();
      cyl(g, cx - 1.8, y - r * k - 7, 3.6, 7, c); line(g, cx, y - r * k - 7, cx, y - r * k - 15, css(GOLD), 1.4);
    };
    o.spire = function (cx, y, w, h, c) {
      path(g, [[cx - w / 2, y], [cx, y - h], [cx + w * 0.12, y]], css(lum(c, 1.25))); path(g, [[cx + w * 0.12, y], [cx, y - h], [cx + w / 2, y]], css(lum(c, 0.55)));
      line(g, cx, y - h, cx, y - h - 6, css(GOLD), 1.2);
    };
    o.arches = function (x, y, w, n, h, col) {
      const q = w / n;
      for (let i = 0; i < n; i++) {
        const a = x + (i + 0.22) * q, b = q * 0.56; g.fillStyle = col || '#3a3a44';
        g.beginPath(); g.moveTo(a, y); g.lineTo(a, y - h + b / 2); g.arc(a + b / 2, y - h + b / 2, b / 2, Math.PI, 0); g.lineTo(a + b, y); g.fill();
        l.fillStyle = 'rgba(255,196,104,.85)'; if (rnd() < 0.75) l.fillRect(a, y - h + b / 2, b, h - b / 2);
      }
    };
    return o;
  }

  // ---------- monuments : f(o, x) ; la valeur « w » est la place réservée
  const LM = {
    tvtower: { w: 30, f: function (o, x) { const g = o.g, b = o.base, c = x + 15; cyl(g, c - 4, b - 150, 8, 150, CONC); path(g, [[c - 9, b], [c - 4, b - 40], [c + 4, b - 40], [c + 9, b]], lin(g, c - 9, 0, c + 9, 0, [[0, CONC], [0.4, lum(CONC, 1.15)], [1, lum(CONC, 0.5)]])); [[-118, 15, 9], [-108, 11, 6], [-138, 9, 5]].forEach(function (q) { cyl(g, c - q[1], b + q[0], q[1] * 2, q[2], WHITE); g.fillStyle = '#34424e'; g.fillRect(c - q[1], b + q[0] + 3, q[1] * 2, 2.4); o.l.fillStyle = '#ffe2a0'; o.l.fillRect(c - q[1], b + q[0] + 3, q[1] * 2, 2.4); }); for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? '#e8e4da' : '#c03a28'; g.fillRect(c - 1.3, b - 150 - (k + 1) * 7, 2.6, 7); } o.l.fillStyle = '#ff4a30'; o.l.fillRect(c - 1.5, b - 194, 3, 3); } },
    steeple: { w: 60, f: function (o, x) { const b = o.base; o.body(x + 20, b - 40, 40, 40, BRICK, 7); path(o.g, [[x + 18, b - 39], [x + 30, b - 58], [x + 56, b - 58], [x + 62, b - 39]], css(lum(COPPER, 0.9))); o.arches(x + 24, b - 6, 28, 4, 24); o.body(x, b - 84, 22, 84, BRICK, 6); o.wins(x + 4, b - 70, 12, 40, 6, 16, 4, 9); o.dome(x + 11, b - 84, 11, COPPER, 0.8); cyl(o.g, x + 6, b - 108, 10, 14, COPPER); o.spire(x + 11, b - 106, 13, 40, COPPER); o.g.fillStyle = '#f0e8d0'; o.g.beginPath(); o.g.arc(x + 8, b - 76, 4.4, 0, 7); o.g.fill(); o.l.fillStyle = '#fff0c0'; o.l.beginPath(); o.l.arc(x + 8, b - 76, 4.4, 0, 7); o.l.fill(); } },
    clocktower: { w: 150, f: function (o, x) { const g = o.g, b = o.base, c = SAND; o.body(x, b - 42, 118, 42, c, 4); for (let i = 0; i < 118; i += 9) { g.fillStyle = css(lum(c, 1.2)); g.fillRect(x + i, b - 50, 2.6, 50); o.spire(x + i + 1.3, b - 50, 3.6, 7, c); } o.wins(x + 4, b - 36, 112, 32, 4.5, 11, 2.2, 8, 0.7); o.body(x + 124, b - 118, 22, 118, c, 6); for (let k = 0; k < 4; k++) { g.fillStyle = 'rgba(80,50,20,.28)'; g.fillRect(x + 127 + k * 4, b - 86, 1.2, 80); } o.body(x + 122, b - 122, 26, 26, lum(c, 1.05), 7); g.fillStyle = '#fbf4dc'; g.beginPath(); g.arc(x + 131.5, b - 109, 7.6, 0, 7); g.fill(); g.strokeStyle = '#3a3020'; g.lineWidth = 1; g.stroke(); line(g, x + 131.5, b - 109, x + 131.5, b - 114.5, '#201810', 1.2); line(g, x + 131.5, b - 109, x + 135, b - 107, '#201810', 1.2); o.l.fillStyle = '#fff2b8'; o.l.beginPath(); o.l.arc(x + 131.5, b - 109, 7.6, 0, 7); o.l.fill(); o.body(x + 125, b - 132, 20, 10, lum(c, 0.95), 5); o.arches(x + 126, b - 123, 13, 3, 8); o.spire(x + 135, b - 132, 22, 32, SLATE); } },
    lighthouse: { w: 34, f: function (o, x) { const g = o.g, b = o.base, c = x + 17, h = 104; for (let k = 0; k < 8; k++) { const y0 = b - k * 13, w0 = 11 - k * 0.6; cyl(g, c - w0, y0 - 13, w0 * 2, 13.4, k % 2 ? REDL : WHITE); } cyl(g, c - 10, b - h - 3, 20, 3.4, [60, 62, 70]); g.fillStyle = '#fff2b0'; g.fillRect(c - 4.5, b - h - 14, 9, 11); o.l.fillStyle = '#fff6c8'; o.l.fillRect(c - 5, b - h - 14, 10, 11); o.l.fillStyle = lin(o.l, c, 0, c - 190, 0, [[0, [255, 240, 180], 0.5], [1, [255, 240, 180], 0]]); path(o.l, [[c, b - h - 9], [c - 190, b - h - 34], [c - 190, b - h - 2]], o.l.fillStyle); o.dome(c, b - h - 14, 6.5, REDL, 0.9); } },
    deco: { w: 58, f: function (o, x) { const b = o.base, c = STONE; [[0, 58, 74], [6, 46, 122], [12, 34, 156], [18, 22, 174]].forEach(function (q) { o.body(x + q[0], b - q[2], q[1], q[2], c, q[1] * 0.26); for (let i = 3; i < q[1] * 0.7; i += 5) { o.g.fillStyle = 'rgba(50,44,50,.42)'; o.g.fillRect(x + q[0] + i, b - q[2] + 4, 2, q[2]); } }); o.wins(x + 14, b - 150, 22, 140, 5, 6, 2, 3, 0.5); o.spire(x + 28, b - 174, 13, 34, STEEL); o.l.fillStyle = 'rgba(255,230,170,.7)'; o.l.fillRect(x + 20, b - 172, 13, 12); } },
    statue: { w: 40, f: function (o, x) { const g = o.g, b = o.base; o.body(x + 4, b - 14, 32, 14, STONE, 7); path(g, [[x + 11, b - 14], [x + 14, b - 42], [x + 26, b - 42], [x + 29, b - 14]], lin(g, x + 11, 0, x + 29, 0, [[0, lum(STONE, 1.15)], [1, lum(STONE, 0.55)]])); path(g, [[x + 14, b - 42], [x + 17, b - 66], [x + 23, b - 66], [x + 26, b - 42]], lin(g, x + 14, 0, x + 26, 0, [[0, lum(COPPER, 1.3)], [1, lum(COPPER, 0.5)]])); PE.ball(g, x + 20, b - 69, 3.6, COPPER); line(g, x + 17, b - 64, x + 12, b - 80, css(lum(COPPER, 1.1)), 2.6); PE.ball(g, x + 12, b - 82, 2.6, GOLD); for (let k = -2; k < 3; k++) line(g, x + 20 + k, b - 71, x + 20 + k * 2.6, b - 76, css(COPPER), 0.9); o.l.fillStyle = '#ffdf8a'; o.l.fillRect(x + 10, b - 85, 4, 5); } },
    suspension: { w: 0, f: function (o, x) { const g = o.g, b = o.base, y = b - 34, T = [x, x + 210], h = 142, c = [186, 70, 42]; g.fillStyle = css(lum(c, 0.75)); g.fillRect(-10, y, 560, 5); g.fillStyle = css(lum(c, 1.2)); g.fillRect(-10, y, 560, 1.4); const cable = function (x0, y0, x1, y1, sag) { g.strokeStyle = css(c); g.lineWidth = 2.2; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2, sag, x1, y1); g.stroke(); for (let i = x0; i < x1; i += 9) { const t = (i - x0) / (x1 - x0), yy = (1 - t) * (1 - t) * y0 + 2 * t * (1 - t) * sag + t * t * y1; line(g, i, yy, i, y, css(c, 0.55), 0.7); } }; cable(T[0], b - h, T[1], b - h, y + 34); cable(-160, b - h + 60, T[0], b - h, y + 10); cable(T[1], b - h, T[1] + 190, y, y - 10); T.forEach(function (t) { [t - 7, t + 5].forEach(function (q) { cyl(g, q, b - h - 4, 4.4, h + 4, c); }); for (let k = 0; k < 5; k++) { g.fillStyle = css(lum(c, 0.85)); g.fillRect(t - 7, b - h + k * 21, 16, 4); } o.l.fillStyle = '#ff5038'; o.l.fillRect(t, b - h - 7, 2.4, 2.4); o.body(t - 13, b - 9, 28, 9, CONC, 8); }); for (let i = 0; i < 540; i += 18) { o.l.fillStyle = 'rgba(255,214,130,.9)'; o.l.fillRect(i, y - 4, 2, 2); } } },
    pyramid: { w: 44, f: function (o, x) { const g = o.g, b = o.base; path(g, [[x, b], [x + 20, b - 168], [x + 27, b]], lin(g, x, 0, x + 27, 0, [[0, WHITE], [1, lum(CONC, 0.95)]])); path(g, [[x + 27, b], [x + 20, b - 168], [x + 42, b]], css(lum(CONC, 0.5))); for (let k = 8; k < 140; k += 5) { const q = 1 - k / 168; g.fillStyle = 'rgba(40,54,70,.4)'; g.fillRect(x + 20 - 20 * q + 1.5, b - k, 26 * q - 3, 2); if (o.rnd() < 0.7) { o.l.fillStyle = 'rgba(255,224,150,.8)'; o.l.fillRect(x + 20 - 20 * q + 2 + o.rnd() * 10 * q, b - k, 9 * q, 2); } } } },
    sails: { w: 150, f: function (o, x) { const g = o.g, b = o.base; o.body(x, b - 16, 146, 16, WHITE, 6); o.wins(x + 4, b - 12, 136, 8, 7, 9, 5, 7, 0.7); for (let i = 0; i < 5; i++) { const q = x + 4 + i * 27; path(g, [[q, b - 16], [q + 13, b - 50], [q + 18, b - 22]], lin(g, q, 0, q + 18, 0, [[0, [255, 255, 250]], [1, [206, 216, 226]]])); path(g, [[q + 13, b - 50], [q + 18, b - 22], [q + 28, b - 17]], css([150, 166, 184])); line(g, q + 13, b - 48, q + 13, b - 58, '#d8dce0', 1); o.l.fillStyle = 'rgba(200,226,255,.28)'; path(o.l, [[q, b - 16], [q + 13, b - 50], [q + 28, b - 17]], o.l.fillStyle); } } },
    radome: { w: 60, f: function (o, x) { const b = o.base; o.shed(x, 38, 16, [150, 70, 54], SLATE); o.body(x + 40, b - 14, 20, 14, CONC, 5); PE.ball(o.g, x + 49, b - 24, 12, WHITE); } },
    cathedral: { w: 92, f: function (o, x) { const b = o.base, c = CREAM; o.body(x + 18, b - 46, 58, 46, c, 5); path(o.g, [[x + 18, b - 46], [x + 45, b - 62], [x + 72, b - 46]], css(lum(c, 1.12))); o.arches(x + 26, b, 40, 3, 22, '#4a3828'); o.g.fillStyle = '#4a5666'; o.g.beginPath(); o.g.arc(x + 45, b - 36, 6, 0, 7); o.g.fill(); o.l.fillStyle = '#ffd080'; o.l.beginPath(); o.l.arc(x + 45, b - 36, 6, 0, 7); o.l.fill(); [x, x + 70].forEach(function (t) { o.body(t, b - 74, 20, 74, c, 6); o.arches(t + 1, b - 54, 12, 1, 14); o.arches(t + 1, b - 28, 12, 1, 12); o.g.fillStyle = css(lum(c, 1.25)); o.g.fillRect(t - 2, b - 76, 24, 3); o.dome(t + 10, b - 76, 9, lum(c, 0.95), 0.95); }); } },
    obelisk: { w: 30, f: function (o, x) { const g = o.g, b = o.base; path(g, [[x + 4, b], [x + 8, b - 132], [x + 13, b - 146], [x + 15, b]], css(WHITE)); path(g, [[x + 15, b], [x + 13, b - 146], [x + 19, b - 132], [x + 23, b]], css(lum(WHITE, 0.55))); o.l.fillStyle = 'rgba(255,240,200,.4)'; o.l.fillRect(x + 6, b - 134, 12, 134); } },
    fortress: { w: 120, f: function (o, x) { const g = o.g, b = o.base, c = SAND; path(g, [[x, b], [x + 5, b - 34], [x + 112, b - 34], [x + 118, b]], lin(g, 0, b - 34, 0, b, [[0, lum(c, 1.1)], [1, lum(c, 0.66)]])); for (let k = 0; k < 46; k++) { g.fillStyle = 'rgba(80,50,24,' + (0.08 + o.rnd() * 0.14).toFixed(2) + ')'; g.fillRect(x + 6 + o.rnd() * 100, b - 32 + o.rnd() * 28, 7, 2.6); } for (let i = x + 5; i < x + 110; i += 9) { g.fillStyle = css(lum(c, 1.15)); g.fillRect(i, b - 40, 5.5, 7); } cyl(g, x + 72, b - 62, 30, 62, c); for (let i = 0; i < 4; i++) { g.fillStyle = css(lum(c, 1.1 - i * 0.16)); g.fillRect(x + 71 + i * 8.4, b - 68, 5.5, 7); } o.arches(x + 30, b, 22, 1, 20, '#2c2018'); o.arches(x + 80, b - 34, 14, 1, 12, '#2c2018'); line(g, x + 87, b - 66, x + 87, b - 94, '#4a4038', 1.4); path(g, [[x + 87, b - 94], [x + 106, b - 90], [x + 87, b - 84]], css(REDL)); } },
    mosque: { w: 116, f: function (o, x) { const b = o.base, c = WHITE; o.body(x + 16, b - 34, 78, 34, c, 8); o.arches(x + 20, b, 62, 6, 20, '#4a5868'); o.dome(x + 52, b - 34, 22, c, 1.05); o.dome(x + 25, b - 34, 8, c, 1); o.dome(x + 79, b - 34, 8, c, 1); [x, x + 98].forEach(function (t) { cyl(o.g, t, b - 104, 9, 104, c); cyl(o.g, t - 3, b - 82, 15, 4, lum(c, 0.95)); cyl(o.g, t - 3, b - 50, 15, 4, lum(c, 0.95)); o.spire(t + 4.5, b - 104, 12, 22, COPPER); o.l.fillStyle = '#9effc4'; o.l.fillRect(t, b - 86, 9, 3); }); } },
    stupa: { w: 90, f: function (o, x) { const b = o.base, c = [246, 244, 236]; cyl(o.g, x, b - 12, 88, 12, c); cyl(o.g, x + 7, b - 20, 74, 8, c); o.dome(x + 44, b - 20, 32, c, 1.05); o.body(x + 36, b - 66, 16, 12, c, 5); for (let k = 0; k < 7; k++) { const w = 12 - k * 1.6; cyl(o.g, x + 44 - w / 2, b - 71 - k * 5, w, 5.2, k % 2 ? c : GOLD); } line(o.g, x + 44, b - 104, x + 44, b - 116, css(GOLD), 2); o.l.fillStyle = 'rgba(255,240,206,.35)'; o.l.beginPath(); o.l.arc(x + 44, b - 20, 32, Math.PI, 0); o.l.fill(); } },
    memorial: { w: 140, f: function (o, x) { const b = o.base, c = WHITE; o.body(x, b - 36, 136, 36, c, 7); o.g.fillStyle = css(lum(c, 1.1)); o.g.fillRect(x - 2, b - 39, 134, 3.5); o.arches(x + 4, b, 120, 11, 26, '#5a6876'); o.body(x + 42, b - 58, 52, 24, c, 10); o.arches(x + 44, b - 36, 38, 4, 17, '#5a6876'); cyl(o.g, x + 50, b - 70, 36, 13, c); o.dome(x + 68, b - 70, 18, c, 1.1); [x + 9, x + 123].forEach(function (t) { cyl(o.g, t - 6, b - 50, 12, 12, c); o.dome(t, b - 50, 7, c, 1); }); } },
    prangs: { w: 130, f: function (o, x) { const b = o.base; [[20, 74, 28], [62, 140, 44], [106, 74, 28]].forEach(function (q) { for (let k = 0; k < 14; k++) { const t = k / 14, w = q[2] * Math.pow(1 - t, 0.72) * (k % 2 ? 0.92 : 1.04), h = q[1] / 14; cyl(o.g, x + q[0] - w / 2, b - (k + 1) * h, w, h + 0.5, k % 3 ? [220, 202, 168] : [196, 152, 96]); } line(o.g, x + q[0], b - q[1], x + q[0], b - q[1] - 14, css(GOLD), 2); o.l.fillStyle = 'rgba(255,196,96,.42)'; path(o.l, [[x + q[0] - q[2] / 2, b], [x + q[0], b - q[1]], [x + q[0] + q[2] / 2, b]], o.l.fillStyle); }); o.house(x + 76, 28, 26, WHITE, [198, 84, 40]); } },
    skydeck: { w: 128, f: function (o, x) { const g = o.g, b = o.base; [0, 44, 88].forEach(function (q) { o.glass(x + q, 28, 132, [122, 150, 166]); }); path(g, [[x - 10, b - 139], [x + 134, b - 143], [x + 122, b - 130], [x + 2, b - 130]], lin(g, 0, b - 143, 0, b - 130, [[0, WHITE], [0.4, [200, 204, 206]], [1, [96, 106, 116]]])); for (let i = 0; i < 9; i++) PE.ball(g, x + 6 + i * 13, b - 143, 3, [78, 128, 66]); o.l.fillStyle = 'rgba(190,220,255,.8)'; o.l.fillRect(x, b - 134, 122, 2.4); } },
    pearl: { w: 44, f: function (o, x) { const g = o.g, b = o.base, c = x + 22, P = [190, 72, 106]; path(g, [[c - 18, b], [c - 3, b - 60], [c + 3, b - 60], [c + 18, b]], css(lum(CONC, 0.8))); [-5, 0, 4].forEach(function (d) { cyl(g, c + d - 1, b - 140, 3, 140, CONC); }); PE.ball(g, c, b - 52, 16, P); PE.ball(g, c, b - 122, 11, P); PE.ball(g, c, b - 150, 5, P); line(g, c, b - 154, c, b - 196, '#c0c4cc', 2); o.l.fillStyle = 'rgba(255,120,190,.7)'; [[52, 16], [122, 11], [150, 5]].forEach(function (q) { o.l.beginPath(); o.l.arc(c, b - q[0], q[1], 0, 7); o.l.fill(); }); } },
    lattice: { w: 72, f: function (o, x) { const g = o.g, b = o.base, c = x + 36, R = [214, 84, 44], hw = function (t) { return 32 * Math.pow(1 - t, 2.1) + 2; }; for (let k = 0; k < 22; k++) { const t0 = k / 22, t1 = (k + 1) / 22, y0 = b - t0 * 172, y1 = b - t1 * 172, a = hw(t0), d = hw(t1), col = css(Math.floor(k / 4) % 2 ? WHITE : R); line(g, c - a, y0, c - d, y1, col, 2.8); line(g, c + a, y0, c + d, y1, css(lum(Math.floor(k / 4) % 2 ? WHITE : R, 0.6)), 2.8); line(g, c - a, y0, c + d, y1, col, 0.9); line(g, c + a, y0, c - d, y1, col, 0.9); } cyl(g, c - 15, b - 76, 30, 9, WHITE); cyl(g, c - 7, b - 126, 14, 6, WHITE); line(g, c, b - 172, c, b - 196, css(R), 2); o.l.strokeStyle = 'rgba(255,168,80,.85)'; o.l.lineWidth = 3; o.l.beginPath(); for (let k = 0; k <= 22; k++) o.l.lineTo(c - hw(k / 22), b - k / 22 * 172); o.l.stroke(); o.l.beginPath(); for (let k = 0; k <= 22; k++) o.l.lineTo(c + hw(k / 22), b - k / 22 * 172); o.l.stroke(); o.l.fillStyle = '#ffe6a8'; o.l.fillRect(c - 15, b - 73, 30, 3); } },
    shells: { w: 176, f: function (o, x) { const g = o.g, b = o.base; o.body(x, b - 15, 172, 15, [186, 142, 116], 5); g.fillStyle = 'rgba(60,30,20,.3)'; for (let i = 0; i < 168; i += 6) g.fillRect(x + i, b - 11, 1, 11); const sh = function (q, w, h, d) { g.beginPath(); g.moveTo(q, b - 14); g.quadraticCurveTo(q + d * w * 0.1, b - 14 - h * 0.86, q + d * w, b - 14 - h); g.quadraticCurveTo(q + d * w * 0.86, b - 14 - h * 0.42, q + d * w * 0.62, b - 14); g.closePath(); g.fillStyle = d > 0 ? lin(g, q, 0, q + w, 0, [[0, [255, 255, 250]], [0.55, [232, 232, 226]], [1, [170, 180, 194]]]) : lin(g, q - w, 0, q, 0, [[0, [226, 228, 228]], [1, [140, 152, 170]]]); g.fill(); for (let k = 1; k < 5; k++) { g.strokeStyle = 'rgba(110,120,140,.22)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(q + d * w * 0.12 * k, b - 14); g.quadraticCurveTo(q + d * w * (0.1 + 0.14 * k), b - 14 - h * 0.6, q + d * w, b - 14 - h); g.stroke(); } o.l.fillStyle = 'rgba(214,230,255,.3)'; o.l.beginPath(); o.l.moveTo(q, b - 14); o.l.quadraticCurveTo(q + d * w * 0.1, b - 14 - h * 0.86, q + d * w, b - 14 - h); o.l.lineTo(q + d * w * 0.62, b - 14); o.l.fill(); }; sh(x + 128, 44, 40, 1); sh(x + 84, 60, 60, 1); sh(x + 46, 62, 78, 1); sh(x + 58, 46, 40, -1); sh(x + 22, 40, 34, 1); } },
    archbridge: { w: 0, f: function (o, x) { const g = o.g, b = o.base, w = 270, y = b - 34, arc = function (t, d) { return b - 20 - Math.sin(t * Math.PI) * (76 + d) - d * 0.6; }, c = [92, 100, 112]; for (let k = 0; k < 30; k++) { const a = k / 30, e = (k + 1) / 30, xa = x + a * w, xe = x + e * w; line(g, xa, arc(a, 0), xe, arc(e, 0), css(c), 2.6); line(g, xa, arc(a, 16), xe, arc(e, 16), css(lum(c, 1.2)), 2.6); line(g, xa, arc(a, 0), xe, arc(e, 16), css(c), 1); line(g, xa, arc(a, 16), xe, arc(e, 0), css(c), 1); if (arc(a, 0) < y) line(g, xa, arc(a, 0), xa, y, css(c), 1); } g.fillStyle = css(lum(c, 0.8)); g.fillRect(x - 60, y, w + 120, 5); [x - 16, x + w - 4].forEach(function (t) { o.body(t, b - 70, 20, 70, SAND, 7); }); for (let i = x - 50; i < x + w + 50; i += 14) { o.l.fillStyle = '#ffdc90'; o.l.fillRect(i, y - 4, 2, 2); } } },
    cable: { w: 0, f: function (o, x) { const g = o.g, b = o.base, y = b - 34; g.fillStyle = css(lum(WHITE, 0.8)); g.fillRect(x - 150, y, 330, 4.5); path(g, [[x - 5, b], [x + 24, b - 152], [x + 29, b - 152], [x + 7, b]], lin(g, x, 0, x + 26, 0, [[0, WHITE], [1, lum(WHITE, 0.6)]])); for (let k = 0; k < 13; k++) line(g, x + 26, b - 150 + k * 4, x - 146 + k * 11, y, 'rgba(236,240,244,.75)', 0.8); for (let k = 0; k < 4; k++) line(g, x + 27, b - 150 + k * 5, x + 100 + k * 16, y, 'rgba(236,240,244,.75)', 1); for (let i = x - 146; i < x + 176; i += 14) { o.l.fillStyle = '#dcecff'; o.l.fillRect(i, y - 4, 2, 2); } } },
    cantilever: { w: 0, f: function (o, x) { const g = o.g, b = o.base, y = b - 26, c = [112, 118, 124]; const top = function (t) { return y - 10 - 84 * Math.max(0, 1 - Math.abs(t - 0.22) / 0.2) - 84 * Math.max(0, 1 - Math.abs(t - 0.78) / 0.2); }, w = 330; for (let k = 0; k < 36; k++) { const a = k / 36, e = (k + 1) / 36; line(g, x + a * w, top(a), x + e * w, top(e), css(lum(c, 1.25)), 2.4); line(g, x + a * w, top(a), x + e * w, y, css(c), 1); line(g, x + a * w, y, x + e * w, top(e), css(c), 1); line(g, x + a * w, y, x + a * w, top(a), css(c), 1); } g.fillStyle = css(lum(c, 0.7)); g.fillRect(x - 30, y, w + 60, 5); [0.22, 0.78].forEach(function (t) { cyl(g, x + t * w - 7, y, 14, 26, STONE); }); } },
    skytower: { w: 40, f: function (o, x) { const g = o.g, b = o.base, c = x + 20; cyl(g, c - 4, b - 138, 8, 138, CONC); path(g, [[c - 14, b - 122], [c + 14, b - 122], [c + 9, b - 112], [c - 9, b - 112]], css(lum(CONC, 0.7))); cyl(g, c - 15, b - 134, 30, 12, WHITE); g.fillStyle = '#2f4252'; g.fillRect(c - 15, b - 130, 30, 4); o.l.fillStyle = '#a8ffd8'; o.l.fillRect(c - 15, b - 130, 30, 4); cyl(g, c - 7, b - 148, 14, 12, WHITE); o.spire(c, b - 148, 5, 42, STEEL); } },
    gate: { w: 74, f: function (o, x) { const b = o.base, c = SAND; o.body(x, b - 58, 70, 58, c, 9); o.arches(x + 14, b, 32, 1, 44, '#3c3028'); o.g.fillStyle = css(lum(c, 1.2)); o.g.fillRect(x - 2, b - 62, 66, 4.5); o.wins(x + 5, b - 52, 8, 44, 8, 13, 5, 7); o.wins(x + 50, b - 52, 8, 44, 8, 13, 5, 7); [x + 3, x + 58].forEach(function (t) { cyl(o.g, t - 4, b - 74, 9, 13, c); o.dome(t + 0.5, b - 74, 5, c, 1); }); } },
    locks: { w: 150, f: function (o, x) { const g = o.g, b = o.base; o.body(x, b - 22, 146, 22, CONC, 8); [0, 1, 2].forEach(function (k) { path(g, [[x + 14 + k * 46, b], [x + 14 + k * 46, b - 17], [x + 30 + k * 46, b - 19], [x + 46 + k * 46, b - 17], [x + 46 + k * 46, b]], css([52, 70, 74])); line(g, x + 30 + k * 46, b - 19, x + 30 + k * 46, b, '#a8b4b4', 1.4); }); o.house(x + 56, 30, 40, WHITE, TILE); } },
    junk: { w: 0, f: function () {} },
  };

  // ---------- grue portique, arbres
  function crane(o, x, s) {
    const g = o.g, b = o.base, c = o.rnd() < 0.5 ? [204, 98, 44] : [70, 112, 148], h = 84 * s, w = 24 * s, y = b - h;
    [x, x + w].forEach(function (q) { line(g, q, b, q, y, css(lum(c, q === x ? 1.1 : 0.7)), 3 * s); });
    line(g, x, b - h * 0.42, x + w, b - h * 0.42, css(c), 2.2 * s); line(g, x, b - h * 0.42, x + w, y, css(lum(c, 0.8)), 1.3 * s); line(g, x + w, b - h * 0.42, x, y, css(lum(c, 0.8)), 1.3 * s);
    g.fillStyle = css(lum(c, 0.9)); g.fillRect(x - 62 * s, y - 2, w + 92 * s, 4.4 * s); g.fillStyle = css(lum(c, 1.35)); g.fillRect(x - 62 * s, y - 2, w + 92 * s, 1.2);
    line(g, x + w * 0.5, y, x + w * 0.5, y - 28 * s, css(c), 2.6 * s); line(g, x + w * 0.5, y - 28 * s, x - 56 * s, y, css(lum(c, 0.7)), 1.1); line(g, x + w * 0.5, y - 28 * s, x + w + 24 * s, y, css(lum(c, 0.7)), 1.1);
    const q = x - (18 + o.rnd() * 32) * s, d = (16 + o.rnd() * 28) * s; g.fillStyle = '#e6e2d2'; g.fillRect(q - 4, y + 3, 9 * s, 5 * s); line(g, q, y + 6, q, y + d, 'rgba(20,24,30,.8)', 0.8);
    g.fillStyle = css(lum(REDL, 0.9)); g.fillRect(q - 8 * s, y + d, 17 * s, 6.5 * s);
    o.l.fillStyle = '#ff5a3c'; o.l.fillRect(x + w * 0.5 - 1, y - 30 * s, 2.4, 2.4); o.l.fillStyle = 'rgba(255,240,200,.95)'; o.l.fillRect(q - 3, y + 7, 7, 2); o.l.fillRect(x - 40 * s, y + 3, 3, 2);
  }
  function palm(o, x, h) {
    const g = o.g, b = o.base, tx = x + h * 0.12, ty = b - h;
    g.strokeStyle = '#6a5038'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x, b); g.quadraticCurveTo(x - h * 0.04, b - h * 0.5, tx, ty); g.stroke();
    g.strokeStyle = 'rgba(220,190,140,.5)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x - 0.8, b); g.quadraticCurveTo(x - h * 0.04 - 0.8, b - h * 0.5, tx - 0.8, ty); g.stroke();
    for (let k = 0; k < 9; k++) { const a = -Math.PI + k * Math.PI / 8 + (o.rnd() - 0.5) * 0.2, r = 13 + o.rnd() * 5, ex = tx + Math.cos(a) * r, ey = ty + Math.sin(a) * r * 0.55 + 7; g.strokeStyle = css(lum([62, 116, 52], k < 5 ? 1.25 : 0.7)); g.lineWidth = 2.4; g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx + Math.cos(a) * r * 0.6, ty + Math.sin(a) * r * 0.9 - 3, ex, ey); g.stroke(); }
  }
  function pine(o, x, h) {
    const g = o.g, b = o.base; g.fillStyle = '#4a3424'; g.fillRect(x - 1, b - 5, 2.4, 5);
    for (let k = 0; k < 5; k++) { const y = b - 4 - k * h * 0.18, w = h * 0.24 * (1 - k * 0.17); path(g, [[x - w, y], [x, y - h * 0.32], [x + 1, y]], css(lum([44, 92, 62], 1.2))); path(g, [[x + 1, y], [x, y - h * 0.32], [x + w, y]], css(lum([44, 92, 62], 0.55))); }
  }
  function bush(o, x, r) {
    for (let k = 0; k < 6; k++) { const a = o.rnd() * 6.3, d = o.rnd() * r * 0.7; PE.ball(o.g, x + Math.cos(a) * d, o.base - r * 0.8 + Math.sin(a) * d * 0.6, r * (0.45 + o.rnd() * 0.2), mix([70, 116, 58], [104, 140, 66], o.rnd())); }
  }

  // ---------- les 28 ports. far : relief ; hue : sa couleur ; hm : hauteur ; back/front : bâtiments ; lm : monuments [nom, x]
  const EURO = { back: ['block', 'block', 'house'], bh: [44, 78], front: ['house', 'block', 'house', 'shed'], fh: [26, 48], walls: [CREAM, STONE, BRICK, WHITE], roofs: [TILE, SLATE] };
  const MODERN = { back: ['glass', 'block', 'glass'], bh: [70, 146], front: ['block', 'shed', 'block'], fh: [24, 52], walls: [CONC, WHITE, STONE], roofs: [SLATE] };
  const TROPIC = { back: ['block', 'block'], bh: [36, 74], front: ['house', 'shed', 'house', 'palm'], fh: [22, 38], walls: [WHITE, CREAM, [226, 190, 150], [186, 208, 204]], roofs: [TILE, [150, 98, 66]] };
  const DRY = { back: ['block', 'block'], bh: [34, 70], front: ['block', 'house', 'palm', 'shed'], fh: [20, 38], walls: [SAND, CREAM, WHITE], roofs: [SAND, TILE] };
  const G = [92, 118, 82], GB = [78, 108, 96], ROCK = [138, 120, 104], ARID = [184, 150, 112];
  const PORTS = {
    hambourg: { far: 'flat', hue: G, hm: 16, st: EURO, wall: [BRICK, BRICK, STONE], roof: [COPPER, SLATE], lm: [['steeple', 236], ['tvtower', 110]], cranes: [470, 560], tree: 'bush' },
    rotterdam: { far: 'flat', hue: G, hm: 10, st: MODERN, lm: [['tvtower', 120], ['cable', 330]], cranes: [500, 580], tree: 'bush' },
    londres: { far: 'flat', hue: G, hm: 14, st: EURO, wall: [STONE, BRICK, CREAM], roof: [SLATE], lm: [['clocktower', 150]], cranes: [540], tree: 'bush' },
    genes: { far: 'hills', hue: G, hm: 86, st: EURO, wall: [[222, 166, 112], CREAM, [206, 128, 92], [232, 200, 140]], roof: [TILE], lm: [['lighthouse', 96]], terrace: true, cranes: [548], tree: 'pine' },
    newyork: { far: 'flat', hue: G, hm: 8, st: MODERN, dense: true, wall: [STONE, BRICK, CONC], lm: [['statue', 60], ['deco', 300], ['deco', 452]], cranes: [], tree: 'bush' },
    sanfrancisco: { far: 'hills', hue: [156, 142, 92], hm: 58, st: MODERN, lm: [['suspension', 90], ['pyramid', 498]], from: 390, cranes: [], tree: 'bush' },
    vancouver: { far: 'alps', hue: [96, 116, 120], hm: 158, st: MODERN, bh: [40, 92], lm: [['sails', 180]], cranes: [570], tree: 'pine' },
    pointhope: { far: 'alps', hue: [128, 134, 146], hm: 74, st: EURO, sparse: true, wall: [REDL, [70, 104, 134], [206, 178, 110]], roof: [SLATE, WHITE], lm: [['radome', 380]], cranes: [540], tree: 'none', snow: true },
    lima: { far: 'hills', hue: ARID, hm: 96, st: DRY, wall: [[220, 178, 104], CREAM, [206, 134, 96]], lm: [['cathedral', 250]], cranes: [520], tree: 'palm' },
    rio: { far: 'sugar', hue: [84, 112, 78], hm: 140, st: TROPIC, back: ['block', 'glass'], bh: [44, 90], lm: [], cranes: [560], tree: 'palm' },
    buenosaires: { far: 'flat', hue: G, hm: 8, st: EURO, lm: [['obelisk', 300], ['cathedral', 150]], bh: [54, 100], cranes: [500, 580], tree: 'bush' },
    lecap: { far: 'table', hue: ROCK, hm: 130, st: EURO, wall: [WHITE, CREAM, [226, 190, 150]], lm: [['gate', 420]], cranes: [540], tree: 'bush' },
    daressalaam: { far: 'hills', hue: G, hm: 30, st: TROPIC, lm: [['steeple', 280]], cranes: [520], tree: 'palm' },
    mombasa: { far: 'hills', hue: G, hm: 26, st: TROPIC, lm: [['fortress', 220]], cranes: [530], tree: 'palm' },
    lagos: { far: 'flat', hue: GB, hm: 14, st: TROPIC, back: ['glass', 'block', 'block'], bh: [60, 124], lm: [['cable', 420]], cranes: [540], tree: 'palm' },
    dakar: { far: 'flat', hue: ARID, hm: 22, st: DRY, lm: [['mosque', 250]], cranes: [480, 570], tree: 'palm' },
    karachi: { far: 'hills', hue: ARID, hm: 34, st: DRY, lm: [['mosque', 210], ['gate', 400]], cranes: [540], tree: 'palm' },
    colombo: { far: 'hills', hue: G, hm: 44, st: TROPIC, lm: [['stupa', 220], ['lighthouse', 420]], cranes: [540], tree: 'palm' },
    calcutta: { far: 'flat', hue: G, hm: 12, st: TROPIC, wall: [CREAM, [210, 150, 100], STONE], lm: [['memorial', 100], ['cantilever', 290]], cranes: [], tree: 'palm' },
    bangkok: { far: 'flat', hue: GB, hm: 12, st: TROPIC, back: ['glass', 'block'], bh: [50, 116], roof: [[198, 84, 40], [66, 126, 86]], lm: [['prangs', 210]], cranes: [560], tree: 'palm' },
    singapour: { far: 'flat', hue: GB, hm: 14, st: MODERN, dense: true, lm: [['skydeck', 130]], cranes: [510, 590], tree: 'palm' },
    manille: { far: 'volcano', hue: GB, hm: 88, st: TROPIC, back: ['glass', 'block'], bh: [40, 100], lm: [['cathedral', 260]], cranes: [540], tree: 'palm' },
    hongkong: { far: 'hills', hue: [76, 108, 78], hm: 168, st: MODERN, dense: true, bh: [52, 132], lm: [], cranes: [590], tree: 'none', junk: true },
    shanghai: { far: 'flat', hue: GB, hm: 8, st: MODERN, dense: true, lm: [['pearl', 200], ['deco', 430]], cranes: [570], tree: 'none' },
    tokyo: { far: 'fuji', hue: [104, 122, 150], hm: 160, st: MODERN, bh: [30, 72], lm: [['lattice', 420]], cranes: [560], tree: 'none' },
    sydney: { far: 'hills', hue: G, hm: 20, st: MODERN, from: 470, lm: [['archbridge', 250], ['shells', 70]], cranes: [], tree: 'bush' },
    auckland: { far: 'volcano', hue: G, hm: 52, st: MODERN, bh: [46, 96], lm: [['skytower', 280]], cranes: [500, 584], tree: 'bush' },
    panama: { far: 'hills', hue: [80, 114, 74], hm: 62, st: MODERN, bh: [60, 140], lm: [['locks', 110], ['archbridge', 320]], from: 250, to: 330, cranes: [], tree: 'palm' },
  };

  // compose la ville d'un port : back = calque du second plan (dans la brume), near = premier plan
  function build(id, seed, back, near, lights, base) {
    const p = PORTS[id] || PORTS.hambourg, st = p.st, rnd = PE.rng(seed + 7), walls = p.wall || st.walls, roofs = p.roof || st.roofs;
    const pick = function (a) { return a[Math.floor(rnd() * a.length)]; };
    const from = p.from || -6, to = p.to || 646, bh = p.bh || st.bh;
    const put = function (o, k, x, w, h) {
      const c = lum(pick(walls), 0.92 + rnd() * 0.16);
      if (k === 'glass') o.glass(x, w, h, mix(GLASS, [96, 150, 140], rnd() * 0.6)); else if (k === 'house') o.house(x, Math.min(w, 34), h, c, pick(roofs));
      else if (k === 'shed') o.shed(x, w, Math.min(h, 26), rnd() < 0.5 ? BRICK : c, pick(roofs)); else o.block(x, w, h, c);
      return k === 'house' ? Math.min(w, 34) : w;
    };
    // second plan
    const B = K(back.g, lights.g, rnd, base);
    if (!p.sparse) for (let x = from; x < to;) { const k = pick(p.back || st.back), w = 24 + rnd() * 20, h = bh[0] + (bh[1] - bh[0]) * Math.pow(rnd(), p.dense ? 0.8 : 1.5); put(B, k, x, w, h); x += w + (p.dense ? -2 : rnd() * 12); }
    if (p.terrace) for (let r = 3; r > 0; r--) for (let x = from + r * 7; x < to; x += 22 + rnd() * 14) { B.base = base - r * 19 - 14 + Math.sin(x / 50) * 6; B.house(x, 22 + rnd() * 9, 24, lum(pick(walls), 0.95), pick(roofs)); }
    // premier plan, en laissant la place des monuments
    const N = K(near.g, lights.g, rnd, base), taken = p.lm.filter(function (m) { return LM[m[0]].w; }).map(function (m) { return [m[1] - 6, m[1] + LM[m[0]].w + 6]; });
    p.lm.forEach(function (m) { if (!LM[m[0]].w) LM[m[0]].f(N, m[1]); });
    for (let x = from + 2; x < to;) {
      const k = pick(st.front), w = k === 'shed' ? 36 + rnd() * 34 : 22 + rnd() * 18, hit = taken.filter(function (t) { return x < t[1] && x + w > t[0]; })[0];
      if (hit) { x = hit[1]; continue; }
      if (p.sparse && rnd() < 0.45) { x += 40; continue; }
      if (k === 'palm') { palm(N, x + 8, 28 + rnd() * 16); x += 18; continue; }
      x += put(N, k, x, w, st.fh[0] + rnd() * (st.fh[1] - st.fh[0])) + rnd() * 5;
    }
    p.lm.forEach(function (m) { if (LM[m[0]].w) LM[m[0]].f(N, m[1]); });
    if (p.tree !== 'none') for (let i = 0; i < 9; i++) { const x = 12 + rnd() * 610; if (x < from && !p.junk) continue; if (p.tree === 'palm') palm(N, x, 24 + rnd() * 16); else if (p.tree === 'pine') pine(N, x, 24 + rnd() * 14); else bush(N, x, 7 + rnd() * 5); }
    (p.cranes || []).forEach(function (x) { crane(N, x, 0.9 + rnd() * 0.35); });
    // lampadaires du quai
    for (let x = 26; x < 640; x += 74) { line(near.g, x, base, x, base - 25, '#2c3440', 1.6); line(near.g, x, base - 25, x + 6, base - 27, '#2c3440', 1.4); near.g.fillStyle = '#e8e4d0'; near.g.fillRect(x + 4, base - 27, 5, 2); lights.g.fillStyle = '#fff0c0'; lights.g.beginPath(); lights.g.arc(x + 6, base - 25, 2.6, 0, 7); lights.g.fill(); }
    return p;
  }
  PE.City = { build: build, PORTS: PORTS };
})();

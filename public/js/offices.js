/* Escales — les quatre bureaux de la compagnie, du local nu au salon de l'armateur : 1280×340, peints au double.
   Comme dans le jeu d'origine, la compagnie déménage avec sa réputation. Même pinceau que l'entrée du courtier :
   volumes éclairés d'en haut, bois veiné, grain et palette HAM8.
   Une petite caméra place tout : x vers la droite, y vers le haut, z vers le fond, en mètres. */
(function () {
  'use strict';
  const PE = window.PE, lum = PE.lum, css = PE.css, lin = PE.lin, rad = PE.rad, mix = PE.mix, hash = PE.hash, BRASS = PE.BRASS;
  const LEVELS = [0, 40, 100, 200];
  function level(status) { let n = 0; while (n < LEVELS.length - 1 && status >= LEVELS[n + 1]) n++; return n; }

  // e : hauteur de l'œil, f : focale, hy : horizon ; w, h, d : largeur, hauteur et profondeur de la pièce
  let g = null, C = null;
  function P(x, y, z) { const k = C.f / z; return [320 + x * k, C.hy + (C.e - y) * k]; }
  function face(pts, fill, stroke, lw) { PE.path(g, pts.map(function (p) { return P(p[0], p[1], p[2]); }), fill, stroke, lw); }
  function seg(a, b, col, lw) { const p = P(a[0], a[1], a[2]), r = P(b[0], b[1], b[2]); PE.line(g, p[0], p[1], r[0], r[1], col, lw); }
  function area(x0, x1, y0, y1, z) { const a = P(x0, y1, z), b = P(x1, y0, z); return [a[0], a[1], b[0] - a[0], b[1] - a[1]]; }
  function front(x0, x1, y0, y1, z, fill) { const r = area(x0, x1, y0, y1, z); g.fillStyle = fill; g.fillRect(r[0], r[1], r[2], r[3]); return r; }
  function shade(x0, x1, y0, y1, z, c, top, low) { const r = area(x0, x1, y0, y1, z); g.fillStyle = lin(g, 0, r[1], 0, r[1] + r[3], [[0, lum(c, top)], [1, lum(c, low)]]); g.fillRect(r[0], r[1], r[2], r[3]); return r; }
  // dessiner un objet à sa place, en centimètres, y vers le bas
  function at(x, y, z, fn) { const p = P(x, y, z), s = C.f / z / 100; g.save(); g.translate(p[0], p[1]); g.scale(s, s); fn(); g.restore(); }

  // bois veiné, fils allongés et quelques nœuds
  function wood(x, y, w, h, c, seed) {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = lin(g, 0, y, 0, y + h, [[0, lum(c, 1.16)], [1, lum(c, 0.78)]]); g.fillRect(x, y, w, h);
    const n = Math.min(260, Math.ceil(w * h / 26));
    for (let k = 0; k < n; k++) {
      const a = x - 20 + hash(k, 1, seed || 7) * (w + 20), b = y + hash(k, 2, seed || 7) * h;
      g.fillStyle = hash(k, 3, seed || 7) < 0.62 ? 'rgba(40,12,2,.2)' : 'rgba(255,200,146,.13)'; g.fillRect(a, b, 10 + hash(k, 4, seed || 7) * 54, 0.7);
    }
    g.restore();
  }
  // un meuble : dessus, flanc visible, façade. o.wood : veiné ; o.lip : épaisseur du plateau
  function box(x0, x1, y0, y1, z0, z1, c, o) {
    o = o || {};
    if (y1 < C.e) {
      const a = P(0, y1, z1)[1], b = P(0, y1, z0)[1];
      face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], lin(g, 0, a, 0, b, [[0, lum(c, 1.12)], [1, lum(c, 1.42)]]));
      if (o.wood) for (let k = 0; k < (b - a) * 2.4; k++) { const z = z0 + hash(k, 1, 31) * (z1 - z0), xa = x0 + hash(k, 2, 31) * (x1 - x0), xb = Math.min(x1, xa + 0.1 + hash(k, 3, 31) * 0.6); seg([xa, y1, z], [xb, y1, z], hash(k, 4, 31) < 0.6 ? 'rgba(50,16,4,.2)' : 'rgba(255,214,170,.2)', 0.7); }
    }
    const X = x1 < 0 ? x1 : x0 > 0 ? x0 : null;
    if (X !== null) { const a = P(X, 0, z0)[0], b = P(X, 0, z1)[0]; face([[X, y0, z0], [X, y1, z0], [X, y1, z1], [X, y0, z1]], lin(g, a, 0, b, 0, [[0, lum(c, 0.62)], [1, lum(c, 0.42)]])); }
    const r = area(x0, x1, y0, y1, z0);
    if (o.wood) wood(r[0], r[1], r[2], r[3], c, o.seed); else { g.fillStyle = lin(g, 0, r[1], 0, r[1] + r[3], [[0, lum(c, 1.05)], [1, lum(c, 0.72)]]); g.fillRect(r[0], r[1], r[2], r[3]); }
    g.fillStyle = css(lum(c, 1.75), 0.8); g.fillRect(r[0], r[1], r[2], 0.8);
    return r;
  }
  // ombre douce portée au sol (ou sur un plateau, à la hauteur y)
  function shadow(x0, x1, z0, z1, a, y) { y = y || 0; const n = y ? 7 : 12; for (let k = 0; k < n; k++) { const m = (y ? 0.006 : 0.014) * k; face([[x0 - m, y, z1 + m], [x1 + m, y, z1 + m], [x1 + m, y, Math.max(0.4, z0 - m)], [x0 - m, y, Math.max(0.4, z0 - m)]], 'rgba(10,6,4,' + a * 1.15 / n + ')'); } }
  function wallShadow(x0, x1, y0, y1, a) { for (let k = 0; k < 8; k++) { const m = 0.01 * k; front(x0 + 0.05 - m, x1 + 0.05 + m, y0 - 0.06 - m, y1 - 0.04 + m, C.d, 'rgba(24,12,4,' + a / 8 + ')'); } }
  // moulure en creux : ombre en haut à gauche, lumière en bas à droite
  function inset(x, y, w, h, c, s) { g.fillStyle = css(lum(c, 0.45)); g.fillRect(x, y, w, h); g.fillStyle = css(lum(c, 1.5)); g.fillRect(x + 1, y + 1, w - 1, h - 1); wood(x + 1, y + 1, w - 2, h - 2, lum(c, 1.02), s); }
  function glow(x, y, r, c, a) { g.fillStyle = rad(g, x, y, 0, r, [[0, c, a], [0.4, c, a * 0.42], [1, c, 0]]); g.fillRect(x - r, y - r, r * 2, r * 2); }

  // ---------- la pièce
  const NEAR = 0.45;
  function room(o) {
    const w = C.w / 2, h = C.h, d = C.d, c = o.wall, lx = P(-w, 0, d)[0], rx = P(w, 0, d)[0], ty = P(0, h, d)[1], by = P(0, 0, d)[1];
    face([[-w, h, d], [w, h, d], [w, h, NEAR], [-w, h, NEAR]], lin(g, 0, 0, 0, ty, [[0, lum(o.ceil, 1.02)], [1, lum(o.ceil, 0.8)]]));
    face([[-w, 0, d], [w, 0, d], [w, 0, NEAR], [-w, 0, NEAR]], lin(g, 0, by, 0, 340, [[0, lum(o.floor, 0.74)], [1, lum(o.floor, 1.08)]]));
    g.fillStyle = rad(g, 320, ty + 30, 20, rx - lx, [[0, lum(c, 1.14)], [0.5, lum(c, 0.96)], [1, lum(c, 0.74)]]); g.fillRect(lx, ty, rx - lx, by - ty);
    face([[-w, 0, d], [-w, h, d], [-w, h, NEAR], [-w, 0, NEAR]], lin(g, lx - 200, 0, lx, 0, [[0, lum(c, 0.5)], [1, lum(c, 0.7)]]));
    face([[w, 0, d], [w, h, d], [w, h, NEAR], [w, 0, NEAR]], lin(g, rx, 0, rx + 200, 0, [[0, lum(c, 0.82)], [1, lum(c, 0.6)]]));
  }
  // les angles de la pièce s'assombrissent : c'est ce qui lui donne du volume
  function corners(a) {
    const w = C.w / 2, lx = P(-w, 0, C.d)[0], rx = P(w, 0, C.d)[0], ty = P(0, C.h, C.d)[1], by = P(0, 0, C.d)[1], K = [14, 8, 4];
    g.fillStyle = lin(g, 0, ty, 0, ty + 22, [[0, K, a], [1, K, 0]]); g.fillRect(lx, ty, rx - lx, 22);
    g.fillStyle = lin(g, 0, by - 16, 0, by, [[0, K, 0], [1, K, a * 0.7]]); g.fillRect(lx, by - 16, rx - lx, 16);
    g.fillStyle = lin(g, lx, 0, lx + 26, 0, [[0, K, a * 0.8], [1, K, 0]]); g.fillRect(lx, ty, 26, by - ty);
    g.fillStyle = lin(g, rx - 26, 0, rx, 0, [[0, K, 0], [1, K, a * 0.8]]); g.fillRect(rx - 26, ty, 26, by - ty);
    g.fillStyle = lin(g, 0, by, 0, by + 20, [[0, K, a * 0.9], [1, K, 0]]); face([[-w, 0, C.d], [w, 0, C.d], [w, 0, C.d * 0.82], [-w, 0, C.d * 0.82]], g.fillStyle);
  }
  function skirting(y, c, t) {
    const w = C.w / 2; t = t || 0.1;
    front(-w, w, y, y + t, C.d, lin(g, 0, P(0, y + t, C.d)[1], 0, P(0, y, C.d)[1], [[0, lum(c, 1.25)], [1, lum(c, 0.7)]]));
    [-w, w].forEach(function (x) { face([[x, y, C.d], [x, y + t, C.d], [x, y + t, NEAR], [x, y, NEAR]], css(lum(c, x < 0 ? 0.6 : 0.78))); });
  }
  function ceilingTiles(step, lamps) {
    const w = C.w / 2;
    lamps.forEach(function (q) { face([[q[0], C.h, q[2]], [q[1], C.h, q[2]], [q[1], C.h, q[3]], [q[0], C.h, q[3]]], '#fffdf0'); });
    for (let x = -w; x <= w + 0.01; x += C.w / Math.round(C.w / step)) seg([x, C.h, C.d], [x, C.h, NEAR], 'rgba(92,86,74,.55)', 1);
    for (let z = C.d; z > NEAR; z -= step) seg([-w, C.h, z], [w, C.h, z], 'rgba(92,86,74,.55)', 1);
  }
  function carpet(c) { for (let k = 0; k < 900; k++) { const z = 0.9 + hash(k, 1, 41) * (C.d - 0.9), x = (hash(k, 2, 41) - 0.5) * C.w, p = P(x, 0, z); g.fillStyle = hash(k, 3, 41) < 0.5 ? css(lum(c, 1.35), 0.25) : 'rgba(0,0,0,.16)'; g.fillRect(p[0], p[1], 9 / z, 0.8); } }

  // ---------- par la fenêtre : le port. t : 0 plein jour, 1 soleil couchant
  function harbour(x, y, w, h, t, pane, ship) {
    const s = h / 100;
    g.save(); g.beginPath(); if (pane) g.rect(pane[0], pane[1], pane[2], pane[3]); else g.rect(x, y, w, h); g.clip(); ship = ship || 0.5;   // pane : la vitre par où l'on regarde
    g.fillStyle = lin(g, 0, y, 0, y + h * 0.66, t ? [[0, [72, 84, 132]], [0.55, [226, 140, 108]], [1, [255, 214, 140]]] : [[0, [84, 150, 212]], [1, [212, 232, 240]]]); g.fillRect(x, y, w, h);
    if (t) glow(x + w * 0.62, y + h * 0.58, h * 0.7, [255, 236, 170], 0.9);
    for (let k = 0; k < 9; k++) { const a = x + hash(k, 1, 51) * w, b = y + h * (0.08 + hash(k, 2, 51) * 0.34); g.fillStyle = t ? 'rgba(255,190,150,.35)' : 'rgba(255,255,255,.5)'; for (let j = 0; j < 4; j++) { g.beginPath(); g.ellipse(a + (j - 1.5) * 9 * s, b + (j % 2) * 2 * s, 10 * s, 2.6 * s, 0, 0, 7); g.fill(); } }
    const far = t ? [104, 84, 104] : [132, 152, 168];   // l'autre rive
    for (let k = 0, a = x; a < x + w; k++) { const bw = (7 + hash(k, 3, 52) * 12) * s, bh = (5 + hash(k, 4, 52) * 17) * s; g.fillStyle = css(lum(far, 0.86 + hash(k, 5, 52) * 0.24)); g.fillRect(a, y + h * 0.64 - bh, bw + 0.5, bh); a += bw; }
    g.fillStyle = lin(g, 0, y + h * 0.64, 0, y + h, t ? [[0, [236, 168, 116]], [0.4, [96, 88, 112]], [1, [40, 52, 82]]] : [[0, [142, 188, 206]], [1, [36, 96, 134]]]); g.fillRect(x, y + h * 0.64, w, h);
    for (let k = 0; k < 70; k++) { const b = hash(k, 6, 53), yy = y + h * (0.65 + b * 0.35); g.fillStyle = t ? 'rgba(255,214,150,.4)' : 'rgba(255,255,255,.32)'; g.fillRect(x + hash(k, 7, 53) * w, yy, (3 + b * 9) * s, 0.8); }
    // portique de quai
    const cr = function (cx, k, c) { const L = function (a, b, d, e, lw) { PE.line(g, cx + a * k, y + h * 0.74 + b * k, cx + d * k, y + h * 0.74 + e * k, c, lw * k); }; L(-9, 0, -7, -44, 1.8); L(9, 0, 7, -44, 1.8); L(-9, -16, 9, -16, 1.4); L(-8, -30, 8, -30, 1.4); L(-9, -16, 8, -30, 0.8); L(-22, -44, 42, -44, 2.4); L(0, -44, 0, -62, 1.6); L(0, -62, 42, -44, 0.9); L(0, -62, -22, -44, 0.9); L(28, -44, 28, -22, 0.7); g.fillStyle = c; g.fillRect(cx + 24 * k, y + h * 0.74 - 24 * k, 8 * k, 5 * k); };
    cr(x + w * 0.14, s * 0.82, t ? '#4c3a4a' : '#b8583a'); cr(x + w * 0.84, s * 0.68, t ? '#5a4452' : '#c48a3e');
    const sp = PE.Ship.side('cargo', '#b4402a', 100, 0), sw = Math.min(w * 0.62, 104 * s), sh = sw * sp.h / sp.w; g.drawImage(sp.c, 0, 0, sp.w, sp.h, x + w * ship - sw / 2, y + h * 0.79 - sh, sw, sh);
    if (t) { g.fillStyle = 'rgba(90,40,50,.28)'; g.fillRect(x + w * ship - sw / 2, y + h * 0.79 - sh, sw, sh); }
    g.restore();
  }
  // la lumière du dehors tombe sur le sol
  function sunPatch(x0, x1, z0, z1, c, a) { const m = (x0 + x1) / 2; for (let k = 0; k < 4; k++) { const e = 0.05 * k; face([[x0 + e, 0, z1 - e], [x1 - e, 0, z1 - e], [x1 + (x1 - m) * 0.25 - e, 0, z0 + e], [x0 + (x0 - m) * 0.25 + e, 0, z0 + e]], css(c, a / 4)); } }

  // ---------- fauteuils
  // cuir noir capitonné : rouleau de tête, côtes verticales, accoudoirs
  function leather(x, z, w, top, c) {
    at(x, 0, z, function () {
      const W = w * 50, T = -top * 100, B = -56;
      g.fillStyle = css(lum(c, 0.35)); [-1, 1].forEach(function (s) { g.beginPath(); g.ellipse(s * (W + 5), B - 16, 9, 24, 0, 0, 7); g.fill(); });
      [-1, 1].forEach(function (s) { g.fillStyle = rad(g, s * (W + 5), B - 30, 0, 12, [[0, lum(c, 2.3)], [1, lum(c, 0.5)]], s * (W + 5) - 3, B - 34); g.beginPath(); g.ellipse(s * (W + 5), B - 30, 9, 8, 0, 0, 7); g.fill(); });
      const shape = function (m) { g.beginPath(); g.moveTo(-W + m, B); g.bezierCurveTo(-W - 5 + m, T * 0.75 + B * 0.25, -W + 1 + m, T + 9 + m, -W + 14, T + 3 + m); g.quadraticCurveTo(0, T - 4 + m, W - 14, T + 3 + m); g.bezierCurveTo(W - 1 - m, T + 9 + m, W + 5 - m, T * 0.75 + B * 0.25, W - m, B); g.closePath(); };
      shape(0); g.fillStyle = lin(g, -W, 0, W, 0, [[0, lum(c, 0.5)], [0.25, lum(c, 1.3)], [1, lum(c, 0.3)]]); g.fill();
      g.save(); shape(4); g.clip();
      const n = 9, cw = (2 * W - 8) / n;
      for (let k = 0; k < n; k++) { const a = -W + 4 + k * cw, m = 1 - k / n * 0.45; g.fillStyle = lin(g, a, 0, a + cw, 0, [[0, lum(c, 0.3)], [0.35, lum(c, 2.1 * m)], [0.6, lum(c, 1.1 * m)], [1, lum(c, 0.22)]]); g.fillRect(a, T, cw + 0.4, B - T); }
      g.fillStyle = lin(g, 0, T, 0, B, [[0, [0, 0, 0], 0], [0.5, [0, 0, 0], 0.1], [1, [0, 0, 0], 0.6]]); g.fillRect(-W, T, 2 * W, B - T);
      g.fillStyle = lin(g, 0, T - 2, 0, T + 17, [[0, lum(c, 1.5)], [0.3, lum(c, 3)], [0.55, lum(c, 1.3)], [1, lum(c, 0.3)]]); g.fillRect(-W, T - 4, 2 * W, 20);
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(-W, T + 16, 2 * W, 1.4);
      g.fillStyle = 'rgba(226,234,255,.5)'; g.beginPath(); g.ellipse(-W * 0.42, T + 4.5, W * 0.34, 1.7, -0.04, 0, 7); g.fill();
      g.restore();
    });
  }
  // dactylo à roulettes, en tissu
  function swivel(x, z, c) {
    at(x, 0, z, function () {
      g.fillStyle = '#26262a'; g.fillRect(-3, -66, 6, 26);
      g.fillStyle = lin(g, -24, 0, 24, 0, [[0, lum(c, 0.7)], [0.3, lum(c, 1.25)], [1, lum(c, 0.5)]]); g.beginPath(); g.moveTo(-23, -62); g.quadraticCurveTo(-27, -100, -17, -106); g.quadraticCurveTo(0, -110, 17, -106); g.quadraticCurveTo(27, -100, 23, -62); g.quadraticCurveTo(0, -56, -23, -62); g.fill();
      g.strokeStyle = css(lum(c, 0.4)); g.lineWidth = 1; g.stroke(); g.fillStyle = 'rgba(255,255,255,.16)'; g.beginPath(); g.ellipse(-6, -101, 10, 2.4, 0, 0, 7); g.fill();
    });
  }
  // chaise d'école, deux lattes
  function slatChair(x, z) {
    at(x, 0, z, function () {
      const c = [162, 108, 62]; [-19, 15].forEach(function (a) { g.fillStyle = lin(g, a, 0, a + 4, 0, [[0, lum(c, 1.2)], [1, lum(c, 0.55)]]); g.fillRect(a, -96, 4, 60); });
      [[-94, 11], [-76, 7]].forEach(function (q) { g.fillStyle = lin(g, 0, q[0], 0, q[0] + q[1], [[0, lum(c, 1.35)], [1, lum(c, 0.75)]]); g.beginPath(); g.moveTo(-18, q[0] + 2); g.quadraticCurveTo(0, q[0] - 2, 18, q[0] + 2); g.lineTo(18, q[0] + q[1]); g.quadraticCurveTo(0, q[0] + q[1] - 3, -18, q[0] + q[1]); g.fill(); });
    });
  }

  // ---------- objets posés (x, z sur le plateau de hauteur y)
  function papers(x, y, z, n, s) {
    shadow(x - 0.11, x + 0.16, z - 0.02, z + 0.14, 0.4, y);
    for (let k = 0; k < n; k++) { const d = (hash(k, s, 5) - 0.5) * 0.045, yy = y + k * 0.016, blue = hash(k, s, 6) < 0.2; face([[x - 0.12 + d, yy + 0.016, z + 0.16], [x + 0.12 + d, yy + 0.016, z + 0.16], [x + 0.13 + d, yy + 0.016, z], [x - 0.13 + d, yy + 0.016, z]], blue ? '#8cacd2' : '#faf6ea'); front(x - 0.13 + d, x + 0.13 + d, yy, yy + 0.015, z, blue ? '#4c74a4' : k % 2 ? '#dcd6c4' : '#f2eee0'); }
  }
  function sheets(x, y, z) {
    [[-0.17, 0, 0.03], [0.02, 0.015, -0.03]].forEach(function (q, k) { const a = x + q[0], t = q[2], zz = z + q[1]; face([[a, y, zz + 0.2], [a + 0.17, y, zz + 0.2 + t], [a + 0.19, y, zz + t], [a + 0.01, y, zz]], k ? '#f1ecdc' : '#fffcf2'); for (let j = 0; j < 5; j++) seg([a + 0.035, y, zz + 0.16 - j * 0.028], [a + (j === 4 ? 0.09 : 0.155), y, zz + 0.16 - j * 0.028 + t], 'rgba(50,56,84,.45)', 0.6); });
  }
  function blotter(x0, x1, y, z0, z1, c) { shadow(x0, x1, z0, z1, 0.25, y); face([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], '#17161a'); const m = 0.035; face([[x0 + m, y, z1 - m / 2], [x1 - m, y, z1 - m / 2], [x1 - m, y, z0 + m / 2], [x0 + m, y, z0 + m / 2]], css(c)); }
  function keyPhone(x, y, z, c) {
    shadow(x - 0.11, x + 0.13, z - 0.02, z + 0.16, 0.45, y);
    at(x, y, z, function () {
      PE.path(g, [[-10, -7], [11, -7], [14, 0], [-13, 0]], lin(g, 0, -7, 0, 0, [[0, lum(c, 0.95)], [1, lum(c, 1.15)]])); g.fillStyle = css(lum(c, 0.55)); g.fillRect(-13, 0, 27, 2.2);
      for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) { g.fillStyle = '#3c3c44'; g.fillRect(1 + k * 3.3 + r * 0.3, -6.2 + r * 1.5, 2.2, 0.9); }
      g.strokeStyle = css(lum(c, 0.6)); g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(-8, -7); g.lineTo(-10.5, -0.5); g.stroke(); g.strokeStyle = css(lum(c, 1.25)); g.lineWidth = 3.6; g.beginPath(); g.moveTo(-8.3, -8); g.lineTo(-10.8, -1.6); g.stroke(); g.lineCap = 'butt';
    });
  }
  function dialPhone(x, y, z) {
    shadow(x - 0.1, x + 0.13, z - 0.02, z + 0.14, 0.45, y);
    at(x, y, z, function () {
      const c = [40, 40, 46]; PE.path(g, [[-8, -10], [8, -10], [13, 0], [-13, 0]], lin(g, 0, -10, 0, 0, [[0, lum(c, 1.9)], [1, lum(c, 0.7)]]));
      g.fillStyle = '#e2dcc8'; g.beginPath(); g.ellipse(0, -4.4, 5, 3.3, 0, 0, 7); g.fill(); g.fillStyle = '#26262a'; for (let k = 0; k < 9; k++) { const a = k * 0.66 + 0.5; g.beginPath(); g.arc(Math.cos(a) * 3.6, -4.4 + Math.sin(a) * 2.3, 0.55, 0, 7); g.fill(); }
      g.strokeStyle = '#121216'; g.lineWidth = 4.2; g.lineCap = 'round'; g.beginPath(); g.moveTo(-12, -10.5); g.quadraticCurveTo(0, -15.5, 12, -10.5); g.stroke(); g.strokeStyle = 'rgba(210,220,240,.55)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(-10, -12); g.quadraticCurveTo(-3, -14.6, 4, -14); g.stroke(); g.lineCap = 'butt';
    });
  }
  function penSet(x, y, z) { shadow(x - 0.08, x + 0.1, z, z + 0.06, 0.4, y); at(x, y, z, function () { g.fillStyle = '#1b1b20'; g.fillRect(-9, -2.4, 18, 3.4); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(-9, -2.4, 18, 0.7); [-1, 1].forEach(function (s) { PE.line(g, s * 4, -2, s * 8.5, -17, '#16161a', 1.9); PE.line(g, s * 6, -9, s * 8.5, -17, css(lum(BRASS, 1.3)), 1.1); PE.ball(g, s * 4, -2.6, 1.7, BRASS); }); }); }
  function photo(x, y, z, kind) {
    shadow(x - 0.1, x + 0.16, z - 0.01, z + 0.08, 0.4, y);
    at(x, y, z, function () {
      g.transform(1, -0.07, -0.05, 1, 0, 0); g.fillStyle = lin(g, -13, -21, 13, 0, [[0, lum(BRASS, 1.5)], [0.5, BRASS], [1, lum(BRASS, 0.6)]]); g.fillRect(-13, -21, 26, 21); g.fillStyle = '#f4eedc'; g.fillRect(-11.2, -19.2, 22.4, 17.4);
      g.fillStyle = lin(g, 0, -18, 0, -3, [[0, [112, 172, 216]], [0.6, [222, 228, 216]], [0.62, [44, 108, 142]], [1, [20, 66, 98]]]); g.fillRect(-9.6, -17.6, 19.2, 14.2);
      const sp = PE.Ship.side(kind, '#d2422c', 100, 0); g.drawImage(sp.c, 0, 0, sp.w, sp.h, -8.8, -6 - 17.6 * sp.h / sp.w, 17.6, 17.6 * sp.h / sp.w); PE.path(g, [[-9.6, -17.6], [-1, -17.6], [-6, -3.4], [-9.6, -3.4]], 'rgba(255,255,255,.2)');
    });
  }
  function computer(x, y, z, k) {
    const c = [216, 200, 168]; shadow(x - 0.26 * k, x + 0.3 * k, z - 0.02, z + 0.3, 0.5, y);
    box(x - 0.24 * k, x + 0.24 * k, y, y + 0.1 * k, z, z + 0.3, c); at(x, y, z, function () { g.scale(k, k); g.fillStyle = '#3a322a'; g.fillRect(3, -6.4, 17, 1.5); g.fillRect(3, -3.6, 17, 1); g.fillStyle = '#ff6a38'; g.fillRect(-20, -5, 2.6, 1.4); });
    box(x - 0.2 * k, x + 0.2 * k, y + 0.11 * k, y + 0.44 * k, z + 0.03, z + 0.28, c);
    at(x, y + 0.11 * k, z + 0.03, function () {
      g.scale(k, k);
      g.fillStyle = '#2a251e'; g.fillRect(-16.5, -30, 33, 25.5); g.fillStyle = rad(g, 0, -17, 1, 24, [[0, [40, 124, 214]], [1, [6, 50, 126]]]); g.fillRect(-15, -28.5, 30, 22.5);
      g.fillStyle = '#fff'; g.fillRect(-15, -28.5, 30, 2.6); g.fillRect(-12.5, -24, 0.8, 15); g.fillRect(-12.5, -9.6, 25, 0.8);
      const a = [[-11.5, -12], [-8, -14.5], [-4.5, -13], [-1, -17], [3, -16.4], [8, -21], [11.5, -23]]; g.strokeStyle = '#ffae48'; g.lineWidth = 1.3; g.beginPath(); a.forEach(function (p, k) { if (k) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.stroke();
      PE.path(g, [[-15, -28.5], [-3, -28.5], [-9, -6], [-15, -6]], 'rgba(255,255,255,.12)');
    });
  }
  function typewriter(x, y, z) {
    shadow(x - 0.2, x + 0.24, z - 0.02, z + 0.24, 0.5, y); const c = [84, 112, 116];
    at(x, y, z + 0.12, function () { g.fillStyle = '#fbf8ec'; g.fillRect(-10, -29, 20, 16); for (let k = 0; k < 4; k++) { g.fillStyle = 'rgba(50,56,84,.5)'; g.fillRect(-7.5, -26 + k * 2.6, k === 3 ? 8 : 15, 0.7); } g.fillStyle = '#1c1c20'; g.fillRect(-20, -15.5, 40, 4); PE.ball(g, -20.5, -13.5, 2.4, [60, 60, 66]); PE.ball(g, 20.5, -13.5, 2.4, [60, 60, 66]); });
    at(x, y, z, function () { PE.path(g, [[-15, -14], [15, -14], [19, 0], [-19, 0]], lin(g, 0, -14, 0, 0, [[0, lum(c, 1.5)], [0.4, lum(c, 1)], [1, lum(c, 0.6)]])); g.fillStyle = '#16181a'; PE.path(g, [[-13, -8], [13, -8], [16, -1], [-16, -1]], '#1a1c20'); for (let r = 0; r < 4; r++) for (let k = 0; k < 10; k++) { g.fillStyle = '#e8e2d0'; g.fillRect(-12.4 - r * 0.8 + k * (2.5 + r * 0.16), -7.4 + r * 1.65, 1.7, 1); } });
  }
  function mug(x, y, z, c) { shadow(x - 0.04, x + 0.07, z, z + 0.05, 0.4, y); at(x, y, z, function () { g.strokeStyle = css(lum(c, 0.8)); g.lineWidth = 1.3; g.beginPath(); g.arc(4.6, -4.5, 2.5, -1.5, 1.5); g.stroke(); PE.cyl(g, -4, -9, 8, 9, c); g.fillStyle = '#3a2214'; g.beginPath(); g.ellipse(0, -9, 4, 1.3, 0, 0, 7); g.fill(); g.strokeStyle = css(lum(c, 1.4)); g.lineWidth = 0.6; g.stroke(); }); }
  function banker(x, y, z) {
    shadow(x - 0.1, x + 0.12, z, z + 0.08, 0.4, y); const p = P(x, y + 0.1, z); glow(p[0], p[1], 74, [255, 214, 130], 0.5);
    at(x, y, z, function () { g.fillStyle = css(lum(BRASS, 0.7)); g.beginPath(); g.ellipse(0, -1, 10, 3, 0, 0, 7); g.fill(); g.fillStyle = css(lum(BRASS, 1.3)); g.beginPath(); g.ellipse(0, -2.2, 9, 2.4, 0, 0, 7); g.fill(); PE.cyl(g, -1.3, -30, 2.6, 28, BRASS); g.fillStyle = '#fff4c4'; g.fillRect(-14, -28, 28, 2.4); g.fillStyle = lin(g, 0, -40, 0, -28, [[0, [120, 214, 156]], [0.35, [34, 138, 88]], [1, [10, 74, 46]]]); g.beginPath(); g.moveTo(-17, -28); g.quadraticCurveTo(-15, -39, -9, -39.5); g.lineTo(9, -39.5); g.quadraticCurveTo(15, -39, 17, -28); g.fill(); g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(-9, -38, 12, 1); PE.ball(g, 0, -41, 1.6, BRASS); });
  }
  function shipModel(x, y, z, w, kind, color) {
    shadow(x - w / 2, x + w / 2 + 0.04, z - 0.03, z + 0.1, 0.5, y);
    at(x, y, z, function () { const W = w * 100, sp = PE.Ship.side(kind, color, 100, 0), h = W * sp.h / sp.w; wood(-W * 0.44, -3.4, W * 0.88, 3.4, [104, 50, 28], 9); g.fillStyle = css(lum(BRASS, 1.2)); g.fillRect(-W * 0.1, -2.6, W * 0.2, 1.6); [-0.26, 0.26].forEach(function (k) { PE.cyl(g, W * k - 1, -7, 2, 4, BRASS); }); g.drawImage(sp.c, 0, 0, sp.w, sp.h, -W / 2, -5.6 - h, W, h); });
  }
  // plante en pot : feuilles du fond sombres, celles de devant claires
  function plant(x, z, h, seed, pot) {
    shadow(x - 0.2, x + 0.24, z - 0.12, z + 0.14, 0.55);
    at(x, 0, z, function () {
      PE.path(g, [[-17, -32], [17, -32], [12.5, 0], [-12.5, 0]], lin(g, -17, 0, 17, 0, [[0, lum(pot, 0.8)], [0.3, lum(pot, 1.3)], [1, lum(pot, 0.45)]])); g.fillStyle = css(lum(pot, 1.15)); g.fillRect(-18.5, -35, 37, 5); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(-17, -30, 34, 1.6); g.fillStyle = '#2a1a10'; g.fillRect(-16, -35.5, 32, 1.6);
      const H = h * 100, n = 60;
      for (let k = 0; k < n; k++) {
        const t = k / n, a = -Math.PI / 2 + (hash(k, 1, seed) - 0.5) * 2.5, r = (0.35 + hash(k, 2, seed) * 0.65) * (H - 35) * (1 - Math.abs(a + Math.PI / 2) * 0.3), lx = Math.cos(a) * r * 0.62, ly = -36 + Math.sin(a) * r;
        g.strokeStyle = 'rgba(56,60,28,.55)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(0, -34); g.quadraticCurveTo(lx * 0.2, ly * 0.7 - 10, lx, ly); g.stroke();
        g.save(); g.translate(lx, ly); g.rotate(a + (lx < 0 ? -0.9 : 0.9)); const c = lum([52, 116, 54], 0.45 + t * 0.95), L = 11 + hash(k, 3, seed) * 7;
        g.fillStyle = lin(g, 0, -4, 0, 4, [[0, lum(c, 1.3)], [0.5, c], [1, lum(c, 0.6)]]); g.beginPath(); g.moveTo(-L * 0.3, 0); g.quadraticCurveTo(L * 0.3, -L * 0.42, L, 0); g.quadraticCurveTo(L * 0.3, L * 0.42, -L * 0.3, 0); g.fill(); g.strokeStyle = 'rgba(214,240,180,.4)'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(L * 0.85, 0); g.stroke(); g.restore();
      }
    });
  }
  function books(x0, x1, y, h, z, seed) {
    const COL = [[132, 40, 32], [38, 62, 98], [44, 88, 58], [176, 132, 62], [82, 48, 32], [196, 184, 160], [60, 54, 62]];
    for (let k = 0, x = x0; x < x1 - 0.03; k++) {
      const w = 0.03 + hash(k, 1, seed) * 0.035, t = h * (0.72 + hash(k, 2, seed) * 0.26), c = COL[Math.floor(hash(k, 3, seed) * COL.length)];
      if (hash(k, 5, seed) < 0.05) { x += w * 1.5; continue; }
      const r = area(x, Math.min(x1, x + w), y, y + t, z); g.fillStyle = lin(g, r[0], 0, r[0] + r[2], 0, [[0, lum(c, 0.7)], [0.35, lum(c, 1.35)], [1, lum(c, 0.55)]]); g.fillRect(r[0], r[1], r[2] - 0.3, r[3]);
      if (hash(k, 4, seed) < 0.7) { g.fillStyle = css(lum(BRASS, 1.25), 0.85); g.fillRect(r[0], r[1] + r[3] * 0.16, r[2] - 0.3, 0.9); g.fillRect(r[0], r[1] + r[3] * 0.72, r[2] - 0.3, 0.9); }
      x += w;
    }
  }
  function drawers(x0, x1, y0, y1, z, n, c, metal) {
    const s = (y1 - y0) / n;
    for (let k = 0; k < n; k++) {
      const r = area(x0, x1, y0 + k * s + s * 0.06, y0 + (k + 1) * s - s * 0.06, z), cx = r[0] + r[2] / 2, cy = r[1] + r[3] * 0.42;
      if (metal) { g.fillStyle = css(lum(c, 0.5)); g.fillRect(r[0] - 0.7, r[1] - 0.7, r[2] + 1.4, r[3] + 1.4); g.fillStyle = lin(g, 0, r[1], 0, r[1] + r[3], [[0, lum(c, 1.2)], [1, lum(c, 0.85)]]); g.fillRect(r[0], r[1], r[2], r[3]); g.fillStyle = css(lum(c, 0.42)); g.fillRect(cx - 6, cy + 1.4, 12, 1.2); g.fillStyle = '#e4e6e6'; g.fillRect(cx - 6, cy - 0.6, 12, 2); }
      else { inset(r[0], r[1], r[2], r[3], c, 20 + k); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(cx - 6, cy + 1.6, 12, 1); g.fillStyle = css(lum(BRASS, 1.3)); g.fillRect(cx - 6, cy, 12, 1.7); }
    }
  }
  function roundClock(x, y, r) { wallShadow(x - r, x + r, y - r, y + r, 0.2); at(x, y, C.d, function () { const R = r * 100; PE.ball(g, 0, 0, R, [70, 70, 76]); g.fillStyle = '#f8f5ea'; g.beginPath(); g.arc(0, 0, R * 0.86, 0, 7); g.fill(); for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; PE.line(g, Math.cos(a) * R * 0.68, Math.sin(a) * R * 0.68, Math.cos(a) * R * 0.8, Math.sin(a) * R * 0.8, '#222', 0.9); } PE.line(g, 0, 0, R * 0.32, -R * 0.3, '#16161a', 1.7); PE.line(g, 0, 0, R * 0.12, R * 0.64, '#16161a', 1.2); PE.line(g, 0, 0, -R * 0.5, -R * 0.36, '#c23a2a', 0.6); }); }

  // ---------- 1. le local nu, près des docks : peinture écaillée, néon, mobilier de récupération
  function bare() {
    C = { f: 360, e: 1.9, hy: 100, w: 4.3, h: 2.5, d: 4.5 };
    const w = C.w / 2, d = C.d, UP = [200, 192, 162], LOW = [104, 128, 110];
    room({ wall: UP, ceil: [206, 202, 186], floor: [128, 118, 98] });
    for (let z = d, r = 0; z > 0.6; z -= 0.36, r++) for (let k = 0; k < 12; k++) if ((k + r) % 2) { const x = -w + k * C.w / 12; face([[x, 0, z], [x + C.w / 12, 0, z], [x + C.w / 12, 0, z - 0.36], [x, 0, z - 0.36]], 'rgba(54,46,34,' + (0.2 + hash(k, r, 3) * 0.14) + ')'); }
    shade(-w, w, 0, 1.0, d, LOW, 0.98, 0.74); [-w, w].forEach(function (x) { face([[x, 0, d], [x, 1.0, d], [x, 1.0, NEAR], [x, 0, NEAR]], css(lum(LOW, x < 0 ? 0.56 : 0.68))); });   // soubassement peint
    skirting(0.99, [66, 76, 66], 0.03); skirting(0, [70, 62, 52], 0.08);
    // humidité, fissures et peinture qui s'écaille
    [[-1.5, 2.36, 0.42], [1.75, 2.3, 0.34]].forEach(function (q) { const p = P(q[0], q[1], d); g.fillStyle = rad(g, p[0], p[1], 2, q[2] * 80, [[0, [120, 92, 48], 0.3], [0.5, [110, 84, 44], 0.2], [0.8, [110, 84, 44], 0.07], [1, [110, 84, 44], 0]]); g.fillRect(p[0] - 36, Math.max(P(0, C.h, d)[1], p[1] - 36), 72, 72); });
    [[[-1.1, 2.5], [-1.02, 2.3], [-1.1, 2.16], [-1.0, 1.96]], [[1.3, 0.98], [1.24, 0.8], [1.34, 0.6]]].forEach(function (c) { for (let k = 1; k < c.length; k++) seg([c[k - 1][0], c[k - 1][1], d], [c[k][0], c[k][1], d], 'rgba(40,34,24,.55)', 0.8); });
    for (let k = 0; k < 16; k++) { const x = (hash(k, 1, 61) - 0.5) * 3.9, y = 0.12 + hash(k, 2, 61) * 0.8, p = P(x, y, d), s = 1 + hash(k, 3, 61) * 2.6; g.fillStyle = 'rgba(206,202,178,.5)'; g.fillRect(p[0], p[1], s * 1.6, s); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(p[0], p[1], s * 1.6, 0.6); }
    corners(0.34);
    // tuyau de chauffage
    [-1.98, -1.9].forEach(function (x) { const a = P(x, C.h, d), b = P(x, 0, d); PE.cyl(g, a[0], a[1], 4.4, b[1] - a[1], [156, 120, 92]); [0.5, 1.6].forEach(function (y) { const p = P(x, y, d); g.fillStyle = '#5e4a3a'; g.fillRect(p[0] - 1, p[1], 6.4, 2); }); });
    // fenêtre : le mur d'en face, à travers des stores de travers
    wallShadow(-0.72, 0.72, 1.08, 2.28, 0.25); shade(-0.72, 0.72, 1.08, 2.28, d, [150, 146, 130], 1.15, 0.8); let r = area(-0.66, 0.66, 1.14, 2.22, d);
    g.save(); g.beginPath(); g.rect(r[0], r[1], r[2], r[3]); g.clip();
    for (let y = 0; y < 24; y++) for (let x = -1; x < 14; x++) { g.fillStyle = css(lum([146, 84, 62], 0.7 + hash(x, y, 62) * 0.4)); g.fillRect(r[0] + x * 9 + (y % 2) * 4.5, r[1] + y * 4, 8.4, 3.5); }
    g.fillStyle = lin(g, 0, r[1], 0, r[1] + r[3], [[0, [214, 222, 220], 0.55], [1, [90, 90, 92], 0.25]]); g.fillRect(r[0], r[1], r[2], r[3]);
    g.fillStyle = '#54504a'; g.fillRect(r[0] + 14, r[1], 4, r[3]); PE.line(g, r[0] + 18, r[1] + 42, r[0] + 60, r[1] + 42, '#54504a', 3);
    for (let k = 0; k < 11; k++) { const y = r[1] + 2 + k * 4.7, t = k > 7 ? (k - 7) * 0.9 : 0; PE.path(g, [[r[0], y + t], [r[0] + r[2], y - t * 0.6], [r[0] + r[2], y + 2.9 - t * 0.6], [r[0], y + 2.9 + t]], lin(g, 0, y, 0, y + 3, [[0, [236, 232, 214]], [1, [178, 172, 150]]])); }
    g.restore(); PE.line(g, r[0] + r[2] - 8, r[1], r[0] + r[2] - 8, r[1] + 70, '#e8e2cc', 0.8);
    const sill = P(-0.78, 1.08, d), sl2 = P(0.78, 1.08, d); g.fillStyle = css([190, 184, 164]); g.fillRect(sill[0], sill[1] - 1, sl2[0] - sill[0], 4); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(sill[0], sill[1] + 3, sl2[0] - sill[0], 1.4);
    // radiateur en fonte
    for (let k = 0; k < 13; k++) { const p = area(-0.55 + k * 0.085, -0.48 + k * 0.085, 0.16, 0.86, d - 0.08); PE.cyl(g, p[0], p[1], p[2], p[3], [186, 180, 158]); }
    // calendrier du shipchandler, punaisé
    wallShadow(1.02, 1.46, 1.35, 2.05, 0.2); r = front(1.02, 1.46, 1.35, 2.05, d, '#f4efdd'); harbour(r[0] + 2, r[1] + 2, r[2] - 4, r[3] * 0.44, 0); g.fillStyle = '#b4362a'; g.fillRect(r[0] + 2, r[1] + r[3] * 0.47, r[2] - 4, 3.4); for (let a = 0; a < 5; a++) for (let b = 0; b < 7; b++) { g.fillStyle = b > 5 ? '#c04a3c' : '#5c584c'; g.fillRect(r[0] + 4 + b * 4.1, r[1] + r[3] * 0.57 + a * 4.4, 2, 1.8); } PE.ball(g, r[0] + r[2] / 2, r[1] + 1, 1.3, [200, 60, 50]);
    // étagère de classeurs
    wallShadow(-1.72, -0.94, 1.56, 1.62, 0.3); const BC = [[52, 76, 108], [142, 60, 44], [60, 92, 66], [46, 46, 52], [170, 138, 74]];
    for (let k = 0, x = -1.68; x < -1.04; k++) { const t = k === 6 ? 0.12 : 0.085; r = area(x, x + t - 0.012, 1.62, 1.92 - hash(k, 1, 63) * 0.04, d - 0.1); const c = BC[k % 5]; g.fillStyle = lin(g, r[0], 0, r[0] + r[2], 0, [[0, lum(c, 1.25)], [1, lum(c, 0.6)]]); g.fillRect(r[0], r[1], r[2], r[3]); g.fillStyle = '#ece6d2'; g.fillRect(r[0] + 1.2, r[1] + 4, r[2] - 2.4, 8); g.fillStyle = '#1c1c20'; g.beginPath(); g.arc(r[0] + r[2] / 2, r[1] + r[3] - 5, 1.2, 0, 7); g.fill(); x += t; }
    box(-1.74, -0.94, 1.58, 1.62, d - 0.24, d, [150, 102, 62], { wood: 1 });
    // armoire métallique cabossée, cartons
    shadow(1.42, 2.0, 3.55, 4.3, 0.5); box(1.5, 2.06, 0, 1.28, 3.7, 4.35, [118, 128, 120]); drawers(1.53, 2.03, 0.04, 1.25, 3.7, 4, [126, 136, 128], 1);
    at(1.78, 1.28, 3.85, function () { g.fillStyle = css([176, 132, 84]); g.fillRect(-18, -20, 34, 20); g.fillStyle = css([206, 164, 112]); PE.path(g, [[-18, -20], [-13, -25], [20, -25], [16, -20]], css([206, 164, 112])); g.fillStyle = 'rgba(232,214,170,.75)'; g.fillRect(-4, -25, 5, 25); });
    shadow(-2.1, -1.2, 3.0, 3.8, 0.5); box(-2.05, -1.42, 0, 0.46, 3.3, 3.9, [184, 140, 90]); box(-1.98, -1.5, 0.46, 0.84, 3.4, 3.85, [170, 126, 80]); [[-1.73, 0, 0.46, 3.3], [-1.74, 0.46, 0.84, 3.4]].forEach(function (q) { front(q[0] - 0.04, q[0] + 0.04, q[1], q[2], q[3], 'rgba(230,212,168,.7)'); });
    // néon nu
    face([[-0.75, C.h - 0.06, 3.3], [0.75, C.h - 0.06, 3.3], [0.75, C.h - 0.06, 3.1], [-0.75, C.h - 0.06, 3.1]], '#a8a698'); r = area(-0.72, 0.72, C.h - 0.13, C.h - 0.08, 3.1); glow(r[0] + r[2] / 2, r[1], 190, [240, 250, 236], 0.34); g.fillStyle = '#fdfff6'; g.fillRect(r[0], r[1], r[2], r[3]);
    // table de tôle : caisson à droite, pieds à gauche, on voit le sol dessous
    const S = [122, 132, 136], z0 = 2.95, z1 = 3.72; slatChair(-0.05, 3.95); shadow(-0.95, 1.0, 2.9, 3.8, 0.6);
    front(-0.9, 0.44, 0.34, 0.7, z1 - 0.04, css(lum(S, 0.42))); [[-0.9, z1 - 0.05], [-0.92, z0]].forEach(function (q) { const p = area(q[0], q[0] + 0.05, 0, 0.72, q[1]); PE.cyl(g, p[0], p[1], p[2], p[3], S); });
    box(0.44, 0.94, 0.06, 0.72, z0 + 0.02, z1, S); drawers(0.47, 0.91, 0.09, 0.7, z0 + 0.02, 3, S, 1);
    box(-0.98, 0.98, 0.72, 0.77, z0, z1, [146, 154, 154]);
    for (let k = 0; k < 7; k++) { const a = (hash(k, 1, 64) - 0.5) * 1.6, z = z0 + 0.1 + hash(k, 2, 64) * 0.5; seg([a, 0.77, z], [a + 0.16, 0.77, z + 0.05], 'rgba(60,66,70,.35)', 0.6); }
    papers(-0.7, 0.77, 3.2, 13, 1); papers(-0.42, 0.77, 3.38, 6, 2); sheets(0, 0.77, 3.06); mug(0.36, 0.77, 3.12, [214, 208, 190]); dialPhone(0.66, 0.77, 3.2);
  }

  // ---------- 2. le bureau avec vue sur le port : teck clair, moquette, la machine à écrire
  function view() {
    C = { f: 360, e: 1.9, hy: 100, w: 5.5, h: 2.7, d: 5.1 };
    const w = C.w / 2, d = C.d, TEAK = [178, 112, 62], F = [118, 96, 72];
    room({ wall: [222, 200, 158], ceil: [232, 228, 212], floor: F }); carpet(F);
    ceilingTiles(0.62, [[-1.55, -0.45, 2.0, 2.6], [0.45, 1.55, 2.0, 2.6], [-1.55, -0.45, 3.6, 4.2], [0.45, 1.55, 3.6, 4.2]]);
    for (let x = -w + 0.11; x < w; x += 0.22) { const a = P(x, C.h, d), b = P(x, 0, d); g.fillStyle = 'rgba(168,128,74,.16)'; g.fillRect(a[0], a[1], 5, b[1] - a[1]); }   // papier rayé
    skirting(0, [132, 84, 50], 0.1); corners(0.3);
    // baie vitrée, rideaux et appui
    wallShadow(-1.5, 1.5, 0.95, 2.35, 0.3); shade(-1.5, 1.5, 0.95, 2.35, d, [236, 230, 214], 1.1, 0.86); let r = area(-1.43, 1.43, 1.02, 2.28, d); harbour(r[0], r[1], r[2], r[3], 0);
    [-0.48, 0.48].forEach(function (x) { shade(x - 0.03, x + 0.03, 1.02, 2.28, d, [236, 230, 214], 1.05, 0.85); }); PE.path(g, [[r[0] + 20, r[1]], [r[0] + 48, r[1]], [r[0] + 14, r[1] + r[3]], [r[0] - 0, r[1] + r[3]], [r[0], r[1] + 40]], 'rgba(255,255,255,.13)');
    box(-1.6, 1.6, 0.9, 0.95, d - 0.16, d, [226, 218, 198]);
    const R = P(-1.95, 2.46, d), R2 = P(1.95, 2.46, d); PE.line(g, R[0], R[1], R2[0], R2[1], css(lum(BRASS, 0.9)), 2.2); PE.ball(g, R[0], R[1], 2.6, BRASS); PE.ball(g, R2[0], R2[1], 2.6, BRASS);
    [[-1.88, -1.3], [1.3, 1.88]].forEach(function (q) { const n = 7, s = (q[1] - q[0]) / n; for (let k = 0; k < n; k++) { const p = area(q[0] + k * s, q[0] + (k + 1) * s, 0.5, 2.44, d - 0.06), c = [188, 92, 48]; g.fillStyle = lin(g, p[0], 0, p[0] + p[2], 0, [[0, lum(c, 0.55)], [0.45, lum(c, 1.25)], [1, lum(c, 0.6)]]); g.fillRect(p[0], p[1], p[2] + 0.4, p[3]); } });
    sunPatch(-1.0, 1.0, 3.9, 4.9, [255, 240, 196], 0.34);
    roundClock(-2.3, 2.1, 0.17);
    // classeurs à tiroirs et dossiers
    shadow(-2.7, -1.7, 3.9, 4.9, 0.5); [[-2.68, -2.2], [-2.18, -1.7]].forEach(function (q) { box(q[0], q[1], 0, 1.2, 4.2, 4.85, TEAK, { wood: 1, seed: 12 }); drawers(q[0] + 0.03, q[1] - 0.03, 0.05, 1.16, 4.2, 3, TEAK); });
    books(-2.6, -2.05, 1.2, 0.3, 4.4, 71); papers(-1.9, 1.2, 4.3, 7, 4);
    plant(2.15, 4.25, 1.45, 4, [196, 190, 176]);
    // bureau de teck, façade lisse à deux caissons, sur piètement
    const z0 = 2.95, z1 = 3.8; swivel(0.1, 4.05, [60, 92, 124]); shadow(-1.15, 1.18, 2.88, 3.9, 0.6);
    front(-1.02, 1.02, 0.1, 0.7, z0 + 0.08, css(lum(TEAK, 0.4))); r = area(-1.06, 1.06, 0.12, 0.71, z0 + 0.03); wood(r[0], r[1], r[2], r[3], lum(TEAK, 0.82), 8);
    [-0.36, 0.36].forEach(function (x) { const p = area(x - 0.006, x + 0.006, 0.12, 0.71, z0 + 0.03); g.fillStyle = 'rgba(40,14,2,.6)'; g.fillRect(p[0], p[1], p[2] + 0.6, p[3]); g.fillStyle = 'rgba(255,214,166,.35)'; g.fillRect(p[0] + 1.6, p[1], 0.7, p[3]); });
    g.fillStyle = lin(g, 0, r[1], 0, r[1] + 9, [[0, [20, 6, 0], 0.5], [1, [20, 6, 0], 0]]); g.fillRect(r[0], r[1], r[2], 9); [-1.06, 1.02].forEach(function (x) { front(x, x + 0.05, 0, 0.14, z0 + 0.03, '#2c2622'); });
    box(-1.14, 1.14, 0.71, 0.77, z0, z1, TEAK, { wood: 1, seed: 6 });
    blotter(-0.34, 0.38, 0.77, 3.02, 3.42, [72, 104, 84]); sheets(0.02, 0.77, 3.1); typewriter(-0.72, 0.77, 3.2); photo(0.56, 0.77, 3.5, 'caboteur'); penSet(0.3, 0.77, 3.56); keyPhone(0.84, 0.77, 3.14, [206, 190, 156]);
  }

  // ---------- 3. la direction : acajou, planisphère, l'ordinateur et la courbe de la fortune
  const MAHO = [158, 78, 42];
  function worldMap(x0, x1, y0, y1) {
    wallShadow(x0 - 0.1, x1 + 0.1, y0 - 0.1, y1 + 0.1, 0.45); let r = area(x0 - 0.09, x1 + 0.09, y0 - 0.09, y1 + 0.09, C.d); wood(r[0], r[1], r[2], r[3], MAHO, 15); g.strokeStyle = 'rgba(255,214,170,.5)'; g.lineWidth = 0.9; g.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - 1, r[3] - 1);
    r = area(x0, x1, y0, y1, C.d); g.strokeStyle = css(lum(BRASS, 1.1)); g.lineWidth = 1.6; g.strokeRect(r[0], r[1], r[2], r[3]);
    const L = window.LAND, w = 440, h = 200, m = PE.layer(w, h), im = m.g.createImageData(w, h), land = function (x, y) { return L.hr[Math.min(L.SH2 - 1, Math.max(0, Math.floor((y + 0.5) / h * L.SH2))) * L.SW2 + Math.min(L.SW2 - 1, Math.max(0, Math.floor((x + 0.5) / w * L.SW2)))]; };
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const on = land(x, y), n = PE.fbm2(x / 16, y / 16, 3), edge = on && !land(x, y + 2), coast = !on && (land(x + 3, y) || land(x - 3, y) || land(x, y + 3) || land(x, y - 3));
      let c = on ? (y < 18 ? [236, 240, 240] : mix([92, 142, 74], [212, 172, 104], PE.smooth(0.42, 0.64, n))) : coast ? [150, 200, 222] : mix([104, 166, 206], [74, 136, 184], y / h); if (edge) c = lum(c, 0.62); if (!on && (x % 44 === 0 || y % 40 === 0)) c = lum(c, 1.12);
      im.data[i] = c[0]; im.data[i + 1] = c[1]; im.data[i + 2] = c[2]; im.data[i + 3] = 255;
    }
    m.g.putImageData(im, 0, 0); g.drawImage(m.c, r[0] + 1, r[1] + 1, r[2] - 2, r[3] - 2);
    window.WORLD.PORTS.forEach(function (p) { PE.ball(g, r[0] + p.x / window.WORLD.W * r[2], r[1] + p.y / window.WORLD.H * r[3], 1.2, [226, 60, 44]); });   // les ports du jeu, épinglés
    PE.path(g, [[r[0] + 10, r[1]], [r[0] + 70, r[1]], [r[0] + 30, r[1] + r[3]], [r[0], r[1] + r[3]], [r[0], r[1] + 30]], 'rgba(255,255,255,.1)');
  }
  function pendulum(z) {   // horloge sur le mur de gauche
    const X = -C.w / 2, x1 = X + 0.16, a = z, b = z + 0.42; face([[X, 1.1, b + 0.1], [X, 2.3, b + 0.1], [X, 2.3, a + 0.06], [X, 1.1, a + 0.06]], 'rgba(20,8,2,.35)');
    face([[X, 1.18, a], [x1, 1.18, a], [x1, 2.34, a], [X, 2.34, a]], css(lum(MAHO, 1.1))); const q = function (y0, y1, z0, z1, c) { face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], c); };
    q(1.18, 2.34, a, b, css(lum(MAHO, 0.72))); q(1.26, 1.82, a + 0.06, b - 0.06, '#1c0e08'); const ring = function (y, r, c) { const p = []; for (let k = 0; k < 28; k++) { const t = k * 0.2244; p.push([x1, y + Math.sin(t) * r, (a + b) / 2 + Math.cos(t) * r]); } face(p, c); };
    ring(2.08, 0.18, css(lum(BRASS, 1.2))); ring(2.08, 0.15, '#f8f2e0'); const m = (a + b) / 2; seg([x1, 2.08, m], [x1, 2.18, m + 0.03], '#201810', 1.4); seg([x1, 2.08, m], [x1, 2.02, m - 0.09], '#201810', 1.1); seg([x1, 1.8, m], [x1, 1.42, m + 0.03], css(lum(BRASS, 1.1)), 1.2); ring(1.4, 0.06, css(lum(BRASS, 1.35)));
  }
  function panelDesk(hw, z0, z1, c, n, top) {   // bureau massif : panneaux moulurés, plinthe et filets de laiton
    shadow(-hw - 0.08, hw + 0.1, z0 - 0.1, z1 + 0.1, 0.65);
    let r = area(-hw + 0.06, hw - 0.06, 0, 0.7, z0 + 0.04); wood(r[0], r[1], r[2], r[3], lum(c, 0.8), 10);
    const s = (2 * hw - 0.12) / n; for (let k = 0; k < n; k++) { const q = area(-hw + 0.06 + k * s + 0.07, -hw + 0.06 + (k + 1) * s - 0.07, 0.16, 0.6, z0 + 0.04); inset(q[0], q[1], q[2], q[3], lum(c, 0.86), 30 + k); g.strokeStyle = css(lum(BRASS, 1.15), 0.75); g.lineWidth = 0.9; g.strokeRect(q[0] + 4, q[1] + 4, q[2] - 8, q[3] - 8); }
    for (let k = 1; k < n; k++) { const q = area(-hw + 0.06 + k * s - 0.03, -hw + 0.06 + k * s + 0.03, 0.08, 0.7, z0 + 0.04); g.fillStyle = lin(g, q[0], 0, q[0] + q[2], 0, [[0, lum(c, 0.6)], [0.4, lum(c, 1.2)], [1, lum(c, 0.5)]]); g.fillRect(q[0], q[1], q[2], q[3]); }
    g.fillStyle = lin(g, 0, r[1], 0, r[1] + 10, [[0, [16, 4, 0], 0.6], [1, [16, 4, 0], 0]]); g.fillRect(r[0], r[1], r[2], 10); box(-hw + 0.02, hw - 0.02, 0, 0.08, z0, z0 + 0.1, lum(c, 0.7), { wood: 1 });
    box(-hw, hw, 0.7, top, z0, z1, c, { wood: 1, seed: 6 }); r = area(-hw, hw, 0.7, top, z0); g.fillStyle = css(lum(BRASS, 1.1), 0.8); g.fillRect(r[0], r[1] + r[3] - 1, r[2], 1);
  }
  function executive() {
    C = { f: 360, e: 1.9, hy: 102, w: 7, h: 2.95, d: 5.7 };
    const w = C.w / 2, d = C.d, F = [62, 74, 92];
    room({ wall: [226, 186, 136], ceil: [236, 232, 218], floor: F }); carpet(F);
    ceilingTiles(0.7, [[-2.1, -0.7, 2.0, 2.7], [0.7, 2.1, 2.0, 2.7], [-2.1, -0.7, 4.1, 4.8], [0.7, 2.1, 4.1, 4.8]]);
    shade(-w, w, 0, 0.92, d, MAHO, 0.92, 0.62); for (let k = 0; k < 10; k++) { const s = C.w / 10, r = area(-w + k * s + 0.07, -w + (k + 1) * s - 0.07, 0.17, 0.8, d); inset(r[0], r[1], r[2], r[3], lum(MAHO, 0.82), 40 + k); }
    [-w, w].forEach(function (x) { face([[x, 0, d], [x, 0.92, d], [x, 0.92, NEAR], [x, 0, NEAR]], css(lum(MAHO, x < 0 ? 0.5 : 0.62))); }); skirting(0.9, lum(MAHO, 1.1), 0.05); skirting(0, lum(MAHO, 0.6), 0.1); corners(0.3);
    worldMap(-1.32, 1.32, 1.16, 2.42);
    [-1.9, 1.9].forEach(function (x) { const p = P(x, 1.85, d); glow(p[0], p[1] - 8, 52, [255, 224, 150], 0.6); at(x, 1.85, d, function () { PE.ball(g, 0, 4, 3, BRASS); g.fillStyle = css(BRASS); g.fillRect(-1, -4, 2, 8); g.fillStyle = lin(g, 0, -24, 0, -4, [[0, [255, 250, 220]], [1, [250, 206, 128]]]); PE.path(g, [[-7, -24], [7, -24], [11, -4], [-11, -4]], g.fillStyle); }); });   // appliques
    pendulum(3.9);
    // buffet le long du mur de gauche, maquette et livres dessus
    const sx = -w + 0.62, za = 1.5, zb = 5.0; shadow(-w, sx + 0.12, za, zb, 0.5);
    face([[-w, 0.86, zb], [sx, 0.86, zb], [sx, 0.86, za], [-w, 0.86, za]], css(lum(MAHO, 1.4))); face([[sx, 0, za], [sx, 0.86, za], [sx, 0.86, zb], [sx, 0, zb]], lin(g, -60, 0, 110, 0, [[0, lum(MAHO, 0.78)], [1, lum(MAHO, 0.5)]]));
    for (let z = za + 0.05; z < zb - 0.2; z += 0.58) for (let k = 0; k < 3; k++) { const y = 0.08 + k * 0.255, f2 = function (y0, y1, z2, z3, c) { face([[sx, y0, z2], [sx, y1, z2], [sx, y1, z3], [sx, y0, z3]], c); }; f2(y, y + 0.235, z, z + 0.54, 'rgba(24,6,0,.7)'); f2(y + 0.015, y + 0.22, z + 0.02, z + 0.52, css(lum(MAHO, 0.84))); f2(y + 0.205, y + 0.22, z + 0.02, z + 0.52, 'rgba(255,204,154,.4)'); f2(y + 0.1, y + 0.13, z + 0.19, z + 0.35, css(lum(BRASS, 1.2))); }
    seg([sx, 0.86, za], [sx, 0.86, zb], css(lum(MAHO, 1.9)), 1);
    plant(2.72, 4.55, 1.75, 9, [150, 84, 54]);
    // comme chez Jim Sachs : l'ordinateur derrière le patron, sur son petit meuble
    shadow(0.96, 1.96, 4.4, 5.1, 0.5); box(1.02, 1.9, 0, 0.84, 4.5, 5.05, MAHO, { wood: 1, seed: 19 }); drawers(1.06, 1.44, 0.5, 0.8, 4.5, 1, MAHO); drawers(1.48, 1.86, 0.5, 0.8, 4.5, 1, MAHO); computer(1.46, 0.84, 4.56, 1.3);
    const z0 = 2.95, z1 = 3.9; leather(0.05, 4.1, 0.78, 1.3, [46, 48, 56]); panelDesk(1.34, z0, z1, MAHO, 3, 0.78);
    blotter(-0.42, 0.44, 0.78, 3.03, 3.5, [176, 142, 98]); sheets(0.02, 0.78, 3.14); photo(-0.84, 0.78, 3.3, 'cargo'); penSet(0.66, 0.78, 3.5); keyPhone(0.96, 0.78, 3.14, [222, 214, 196]); papers(-1.12, 0.78, 3.4, 5, 5);
  }

  // ---------- 4. le salon de l'armateur : boiseries, lustre, bibliothèques, le port au couchant
  function salon() {
    C = { f: 360, e: 1.9, hy: 118, w: 9, h: 3.7, d: 6.5 };
    const w = C.w / 2, d = C.d, OAK = [132, 70, 38], DK = [92, 42, 24];
    room({ wall: OAK, ceil: [122, 66, 38], floor: [134, 78, 42] });
    // parquet
    for (let k = 0; k < 30; k++) { const a = -w + k * C.w / 30, b = a + C.w / 30; for (let z = d, j = 0; z > NEAR; j++) { const z2 = Math.max(NEAR, z - 0.7 - hash(k, j, 81) * 0.8); face([[a, 0, z], [b, 0, z], [b, 0, z2], [a, 0, z2]], hash(k, j, 82) < 0.5 ? 'rgba(40,12,0,' + hash(k, j, 83) * 0.3 + ')' : 'rgba(255,196,130,' + hash(k, j, 83) * 0.16 + ')'); seg([a, 0, z2], [b, 0, z2], 'rgba(30,8,0,.5)', 0.6); z = z2; } seg([a, 0, d], [a, 0, NEAR], 'rgba(30,8,0,.5)', 0.7); }
    // plafond à caissons
    const nx = 7, sx = C.w / nx; for (let z = d, j = 0; z > 1; z -= 1.05, j++) for (let k = 0; k < nx; k++) { const a = -w + k * sx, q = function (m, y, c) { face([[a + m, y, z - m], [a + sx - m, y, z - m], [a + sx - m, y, z - 1.05 + m], [a + m, y, z - 1.05 + m]], c); }; q(0.02, C.h, css(lum(DK, 1.2))); q(0.13, C.h, css(lum(DK, 0.5))); q(0.19, C.h, css(lum([168, 104, 60], 1))); q(0.3, C.h, css(lum([206, 158, 92], 1.05))); q(0.33, C.h, css(lum([150, 90, 50], 1))); }
    // boiseries : grands panneaux, corniche dorée
    for (let k = 0; k < 9; k++) { const s = C.w / 9, a = -w + k * s; let r = area(a + 0.09, a + s - 0.09, 1.1, 3.3, d); inset(r[0], r[1], r[2], r[3], OAK, 50 + k); r = area(a + 0.09, a + s - 0.09, 0.22, 0.86, d); inset(r[0], r[1], r[2], r[3], lum(OAK, 0.9), 60 + k); }
    [-w, w].forEach(function (x) { for (let z = d; z > 1; z -= 1.1) [[1.1, 3.3], [0.22, 0.86]].forEach(function (y) { face([[x, y[0], z - 0.1], [x, y[1], z - 0.1], [x, y[1], z - 1.0], [x, y[0], z - 1.0]], css(lum(OAK, x < 0 ? 0.56 : 0.7)), 'rgba(20,6,0,.6)', 1); }); });
    skirting(0.95, lum(OAK, 1.15), 0.06); skirting(0, DK, 0.16); skirting(3.4, lum(OAK, 1.2), 0.3); skirting(3.4, lum(BRASS, 0.95), 0.035); corners(0.45);
    // deux hautes fenêtres sur le port, rideaux de velours
    [-2.05, 2.05].forEach(function (x) {
      shade(x - 0.62, x + 0.62, 0.95, 3.3, d, DK, 1.3, 0.8); const r = area(x - 0.54, x + 0.54, 1.02, 3.22, d); const all = area(-2.59, 2.59, 1.02, 3.22, d); harbour(all[0], all[1], all[2], all[3], 1, r, 0.87); g.fillStyle = css(DK); g.fillRect(r[0] + r[2] / 2 - 1.3, r[1], 2.6, r[3]); [0.3, 0.62].forEach(function (k) { g.fillRect(r[0], r[1] + r[3] * k, r[2], 2); });
      const c = [148, 26, 34]; [-1, 1].forEach(function (s) { for (let k = 0; k < 6; k++) { const a = area(x + s * 0.5 + (s < 0 ? -0.34 : 0) + k * 0.057, x + s * 0.5 + (s < 0 ? -0.34 : 0) + (k + 1) * 0.057, 0.06, 3.22, d - 0.08); g.fillStyle = lin(g, a[0], 0, a[0] + a[2], 0, [[0, lum(c, 0.4)], [0.45, lum(c, 1.35)], [1, lum(c, 0.45)]]); g.fillRect(a[0], a[1], a[2] + 0.4, a[3]); } const t = area(x + s * 0.67 - 0.18, x + s * 0.67 + 0.18, 1.34, 1.4, d - 0.1); g.fillStyle = css(lum(BRASS, 1.2)); g.fillRect(t[0], t[1], t[2], t[3]); });
      for (let k = 0; k < 5; k++) { const a = P(x - 0.86 + k * 0.344, 3.36, d - 0.1), b = P(x - 0.86 + (k + 1) * 0.344, 3.36, d - 0.1), m = (a[0] + b[0]) / 2, hw = (b[0] - a[0]) / 2; g.fillStyle = rad(g, m, a[1], 1, 22, [[0, lum(c, 1.4)], [1, lum(c, 0.5)]]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], a[1]); g.quadraticCurveTo(m, a[1] + 30, a[0], a[1]); g.fill(); g.strokeStyle = css(lum(BRASS, 1.2)); g.lineWidth = 1.1; g.beginPath(); g.moveTo(b[0], a[1]); g.quadraticCurveTo(m, a[1] + 30, m - hw, a[1]); g.stroke(); }
    });
    // le tableau de maître : le premier cargo de la maison
    wallShadow(-1.12, 1.12, 1.42, 3.12, 0.6); let r = area(-1.12, 1.12, 1.42, 3.12, d); g.fillStyle = lin(g, r[0], r[1], r[0] + r[2], r[1] + r[3], [[0, lum(BRASS, 1.6)], [0.4, lum(BRASS, 1)], [0.6, lum(BRASS, 1.35)], [1, lum(BRASS, 0.55)]]); g.fillRect(r[0], r[1], r[2], r[3]);
    for (let k = 0; k < 40; k++) { const W = r[2] - 7, H = r[3] - 7, x = r[0] + 3.5, y = r[1] + 3.5, a = k / 40 * 2 * (W + H), p = a < W ? [x + a, y] : a < W + H ? [x + W, y + a - W] : a < 2 * W + H ? [x + 2 * W + H - a, y + H] : [x, y + 2 * (W + H) - a]; PE.ball(g, p[0], p[1], 1.9, BRASS); }
    g.fillStyle = '#1e0e06'; g.fillRect(r[0] + 7, r[1] + 7, r[2] - 14, r[3] - 14); const q = [r[0] + 8, r[1] + 8, r[2] - 16, r[3] - 16]; g.save(); g.beginPath(); g.rect(q[0], q[1], q[2], q[3]); g.clip();
    g.fillStyle = lin(g, 0, q[1], 0, q[1] + q[3], [[0, [86, 104, 126]], [0.4, [214, 186, 142]], [0.68, [246, 222, 170]], [0.7, [62, 104, 112]], [1, [18, 44, 58]]]); g.fillRect(q[0], q[1], q[2], q[3]);
    for (let k = 0; k < 26; k++) { g.fillStyle = hash(k, 1, 91) < 0.5 ? 'rgba(255,236,196,.35)' : 'rgba(92,96,112,.3)'; g.beginPath(); g.ellipse(q[0] + hash(k, 2, 91) * q[2], q[1] + hash(k, 3, 91) * q[3] * 0.5, 5 + hash(k, 4, 91) * 14, 2 + hash(k, 5, 91) * 3, 0, 0, 7); g.fill(); }
    const sp = PE.Ship.side('cargo', '#8e2c20', 100, 0), sw = q[2] * 0.86, sh = sw * sp.h / sp.w; g.drawImage(sp.c, 0, 0, sp.w, sp.h, q[0] + q[2] * 0.07, q[1] + q[3] * 0.84 - sh, sw, sh);
    for (let k = 0; k < 46; k++) { const y = 0.79 + hash(k, 6, 91) * 0.21; g.fillStyle = k % 3 ? 'rgba(24,62,76,.6)' : 'rgba(226,236,220,.5)'; g.beginPath(); g.ellipse(q[0] + hash(k, 7, 91) * q[2], q[1] + y * q[3], 3 + hash(k, 8, 91) * 8, 0.9, 0, 0, 7); g.fill(); } g.fillStyle = 'rgba(92,52,8,.14)'; g.fillRect(q[0], q[1], q[2], q[3]); g.restore();
    const lp = area(-0.34, 0.34, 3.16, 3.22, d - 0.2); glow(320, lp[1] + 12, 84, [255, 226, 158], 0.42); PE.cyl(g, lp[0], lp[1], lp[2], 3.4, BRASS);
    // bibliothèques encastrées aux deux bouts
    [[-4.3, -3.12], [3.12, 4.3]].forEach(function (b, n) { shadow(b[0], b[1], d - 0.6, d, 0.5); box(b[0], b[1], 0, 3.24, d - 0.36, d, OAK, { wood: 1, seed: 13 }); const z = d - 0.36; for (let k = 0; k < 5; k++) { const y = 0.82 + k * 0.47; front(b[0] + 0.07, b[1] - 0.07, y, y + 0.43, z, '#1a0a04'); books(b[0] + 0.08, b[1] - 0.08, y, 0.41, z, 100 + n * 10 + k); const t = area(b[0] + 0.07, b[1] - 0.07, y, y + 0.43, z); g.fillStyle = lin(g, 0, t[1], 0, t[1] + 9, [[0, [10, 2, 0], 0.75], [1, [10, 2, 0], 0]]); g.fillRect(t[0], t[1], t[2], 9); } [[b[0] + 0.06, (b[0] + b[1]) / 2 - 0.02], [(b[0] + b[1]) / 2 + 0.02, b[1] - 0.06]].forEach(function (c, k) { const t = area(c[0], c[1], 0.12, 0.74, z); inset(t[0], t[1], t[2], t[3], OAK, 70 + k); PE.ball(g, k ? t[0] + 3 : t[0] + t[2] - 3, t[1] + t[3] / 2, 1.5, BRASS); }); const t = area(b[0] - 0.05, b[1] + 0.05, 3.2, 3.32, z); g.fillStyle = css(lum(BRASS, 1.05)); g.fillRect(t[0], t[1], t[2], 1.6); });
    sunPatch(-2.6, -1.4, 4.3, 6.1, [255, 178, 104], 0.4); sunPatch(1.4, 2.6, 4.3, 6.1, [255, 178, 104], 0.4);
    // tapis persan
    const rug = function (m, c) { face([[-2.5 + m, 0, 5.5 - m], [2.5 - m, 0, 5.5 - m], [2.5 - m, 0, 2.0 + m], [-2.5 + m, 0, 2.0 + m]], css(c)); }; rug(0, [176, 134, 74]); rug(0.06, [112, 20, 26]); rug(0.2, [28, 42, 74]); rug(0.36, [190, 150, 92]); rug(0.4, [140, 28, 32]);
    for (let z = 2.3; z < 5.3; z += 0.26) [-2.22, 2.22].forEach(function (x) { const p = P(x, 0, z), s = 12 / z; PE.path(g, [[p[0] - s * 2, p[1]], [p[0], p[1] - s], [p[0] + s * 2, p[1]], [p[0], p[1] + s]], '#d8ac62'); }); for (let x = -1.9; x < 2; x += 0.27) { const p = P(x, 0, 5.22), s = 2.1; PE.path(g, [[p[0] - s * 2, p[1]], [p[0], p[1] - s], [p[0] + s * 2, p[1]], [p[0], p[1] + s]], '#d8ac62'); }
    // globe terrestre sur pied
    shadow(-2.5, -1.9, 4.15, 4.6, 0.5); at(-2.25, 0, 4.4, function () { [-1, 0, 1].forEach(function (s) { PE.line(g, 0, -46, s * 19, 0, css(lum(DK, s < 0 ? 1.5 : 0.9)), 4); }); wood(-3, -60, 6, 18, OAK, 3); g.strokeStyle = css(lum(BRASS, 0.9)); g.lineWidth = 2.6; g.beginPath(); g.arc(0, -84, 27, 0.5, 4.2); g.stroke(); PE.ball(g, 0, -84, 24, [206, 172, 112]); g.save(); g.beginPath(); g.arc(0, -84, 24, 0, 7); g.clip(); [[-9, -94, 9, 7, 0.3], [-4, -78, 5, 9, -0.2], [11, -92, 9, 8, 0], [13, -76, 5, 6, 0.3]].forEach(function (c) { g.fillStyle = 'rgba(96,104,52,.7)'; g.beginPath(); g.ellipse(c[0], c[1], c[2], c[3], c[4], 0, 7); g.fill(); }); g.fillStyle = rad(g, 0, -84, 2, 26, [[0, [255, 250, 220], 0.35], [0.5, [0, 0, 0], 0], [1, [30, 10, 0], 0.6]], -9, -94); g.fillRect(-26, -110, 52, 52); g.restore(); g.strokeStyle = css(lum(BRASS, 1.3)); g.lineWidth = 1.8; g.beginPath(); g.ellipse(0, -80, 29, 6, 0, 0, 7); g.stroke(); });
    // maquette sous vitrine
    shadow(1.72, 2.95, 3.95, 4.6, 0.5); box(1.78, 2.88, 0, 0.78, 4.1, 4.5, OAK, { wood: 1, seed: 17 }); [[1.83, 2.31], [2.35, 2.83]].forEach(function (b, k) { const t = area(b[0], b[1], 0.1, 0.7, 4.1); inset(t[0], t[1], t[2], t[3], OAK, 80 + k); }); shipModel(2.33, 0.78, 4.25, 0.94, 'grand', '#20406e');
    r = area(1.8, 2.86, 0.78, 1.36, 4.12); g.fillStyle = 'rgba(206,232,240,.1)'; g.fillRect(r[0], r[1], r[2], r[3]); PE.path(g, [[r[0] + 8, r[1]], [r[0] + 26, r[1]], [r[0] + 10, r[1] + r[3]], [r[0], r[1] + r[3]], [r[0], r[1] + 18]], 'rgba(255,255,255,.17)'); g.strokeStyle = css(lum(BRASS, 1.2)); g.lineWidth = 1.5; g.strokeRect(r[0], r[1], r[2], r[3]);
    // lustre de laiton, ampoules allumées
    at(0, 3.16, 4.5, function () { PE.line(g, 0, -60, 0, -8, css(BRASS), 1.6); PE.cyl(g, -3, -14, 6, 20, BRASS); PE.ball(g, 0, 8, 5, BRASS); [-34, -20, 20, 34].forEach(function (a) { g.strokeStyle = css(lum(BRASS, 1.1)); g.lineWidth = 1.8; g.beginPath(); g.moveTo(0, 4); g.quadraticCurveTo(a * 0.6, 16, a, -1); g.stroke(); g.fillStyle = css(lum(BRASS, 1.3)); g.fillRect(a - 3.4, -2, 6.8, 1.8); g.fillStyle = '#f6efd8'; g.fillRect(a - 1.2, -8, 2.4, 6); g.fillStyle = '#fffbe0'; g.beginPath(); g.ellipse(a, -11, 1.9, 3.8, 0, 0, 7); g.fill(); }); });
    [-34, -20, 20, 34].forEach(function (a) { const p = P(a / 100, 3.27, 4.5); glow(p[0], p[1], 34, [255, 228, 156], 0.5); });
    // fauteuil et grand bureau d'associés
    const z0 = 3.02, z1 = 4.1; leather(0, 4.4, 0.98, 1.5, [104, 34, 28]); panelDesk(1.56, z0, z1, [140, 62, 34], 5, 0.8);
    blotter(-0.5, 0.5, 0.8, 3.1, 3.66, [34, 88, 62]); sheets(0.02, 0.8, 3.22); shipModel(-0.98, 0.8, 3.5, 0.72, 'conteneur', '#b4402a'); banker(0.8, 0.8, 3.56); penSet(0.36, 0.8, 3.76); keyPhone(1.2, 0.8, 3.22, [236, 222, 186]);
    // la pièce baigne dans une lumière de fin de journée
    g.fillStyle = rad(g, 320, 150, 120, 560, [[0, [255, 190, 110], 0.07], [0.5, [60, 20, 6], 0.05], [1, [16, 4, 0], 0.42]]); g.fillRect(-320, 0, 1280, 340);
  }

  const ROOMS = [bare, view, executive, salon];
  function paint(ctx, n) { g = ctx; ROOMS[n](); g = null; }
  PE.Offices = { paint: paint, level: level, LEVELS: LEVELS };
})();

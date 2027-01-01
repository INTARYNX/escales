/* Escales — moteur graphique « Amiga AGA » : haute résolution 640×400, couleurs HAM8.
   Les scènes sont peintes en vraies couleurs (dégradés, volumes éclairés d'en haut à gauche), puis ramenées à
   6 bits par composante avec un tramage ordonné : 262 144 couleurs, comme le mode HAM8 du chipset AGA. */
(function () {
  'use strict';
  const PE = (window.PE = window.PE || {});
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  // ---------- hasard et bruit (mêmes suites à chaque appel : aucune scène ne scintille)
  function hash(x, y, s) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function noise2(x, y, s) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  function fbm2(x, y, s) { return (noise2(x, y, s) + 0.5 * noise2(x * 2.1, y * 2.1, s + 11) + 0.25 * noise2(x * 4.3, y * 4.3, s + 23)) / 1.75; }

  // dalle de bruit lisse et raccordable, valeurs -1..1 : houle, grain, reflets
  const TILE = 256;
  let tileCache = null;
  function tile() {
    if (tileCache) return tileCache;
    const out = new Float32Array(TILE * TILE);
    const oct = [[16, 0.55], [32, 0.3], [64, 0.15]];
    for (let o = 0; o < oct.length; o++) {
      const n = oct[o][0], k = oct[o][1], step = n / TILE;
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        const gx = x * step, gy = y * step, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
        const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
        const a = hash(ix, iy, 71 + o), b = hash((ix + 1) % n, iy, 71 + o), c = hash(ix, (iy + 1) % n, 71 + o), d = hash((ix + 1) % n, (iy + 1) % n, 71 + o);
        out[y * TILE + x] += k * (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy);
      }
    }
    for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, (out[i] - 0.5) * 3.2));
    tileCache = out;
    return out;
  }

  // ---------- couleurs : tableaux [r, g, b]
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function hex(h) { const n = parseInt(String(h).slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  // k < 1 : ombre (un peu bleue) ; k > 1 : lumière (un peu chaude)
  function lum(c, k) {
    return k <= 1 ? [c[0] * k, c[1] * k * 1.01, Math.min(255, c[2] * (k + (1 - k) * 0.16))]
      : [Math.min(255, c[0] * k + (k - 1) * 26), Math.min(255, c[1] * k + (k - 1) * 20), Math.min(255, c[2] * k + (k - 1) * 8)];
  }
  function css(c, a) { return 'rgba(' + Math.round(clamp(c[0], 0, 255)) + ',' + Math.round(clamp(c[1], 0, 255)) + ',' + Math.round(clamp(c[2], 0, 255)) + ',' + (a == null ? 1 : a) + ')'; }

  // ---------- calques
  function layer(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return { c: c, g: c.getContext('2d', { willReadFrequently: true }), W: w, H: h };
  }
  // dégradé linéaire : stops = [[position, couleur, alpha]...]
  function lin(g, x0, y0, x1, y1, stops) {
    const r = g.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(function (s) { r.addColorStop(s[0], css(s[1], s[2])); });
    return r;
  }
  function rad(g, x, y, r0, r1, stops, fx, fy) {
    const r = g.createRadialGradient(fx == null ? x : fx, fy == null ? y : fy, r0, x, y, r1);
    stops.forEach(function (s) { r.addColorStop(s[0], css(s[1], s[2])); });
    return r;
  }
  function path(g, pts, fill, stroke, lw) {
    g.beginPath();
    pts.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); });
    if (fill) { g.closePath(); g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 1; g.stroke(); }
  }
  function line(g, x0, y0, x1, y1, col, lw) { g.strokeStyle = col; g.lineWidth = lw || 1; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  // volume cylindrique (tours, silos, cheminées)
  function cyl(g, x, y, w, h, c) {
    g.fillStyle = lin(g, x, 0, x + w, 0, [[0, lum(c, 0.8)], [0.28, lum(c, 1.18)], [0.6, lum(c, 0.86)], [1, lum(c, 0.45)]]);
    g.fillRect(x, y, w, h);
  }
  // boule lustrée (rivets, dômes, boutons de laiton)
  function ball(g, x, y, r, c) {
    g.fillStyle = rad(g, x, y, 0, r * 1.25, [[0, lum(c, 1.7)], [0.35, lum(c, 1.1)], [1, lum(c, 0.3)]], x - r * 0.35, y - r * 0.4);
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  function text(g, s, x, y, col, font, align, shadow) {
    g.font = font; g.textAlign = align || 'left'; g.textBaseline = 'alphabetic';
    if (shadow) { g.fillStyle = shadow; g.fillText(s, x + 1.5, y + 1.5); }
    g.fillStyle = col; g.fillText(s, x, y);
  }
  // grain de peinture sur ce qui est déjà peint
  function grain(L, amp, seed) {
    const im = L.g.getImageData(0, 0, L.W, L.H), d = im.data, n = tile();
    for (let y = 0, i = 0; y < L.H; y++) for (let x = 0; x < L.W; x++, i += 4) {
      if (!d[i + 3]) continue;
      const v = (n[((y * 3 + seed) & 255) * TILE + ((x * 3) & 255)] * 0.6 + (hash(x, y, seed) - 0.5) * 0.8) * amp;
      d[i] += v; d[i + 1] += v; d[i + 2] += v;
    }
    L.g.putImageData(im, 0, 0);
  }

  // ---------- sortie HAM8 : 6 bits par composante, tramage de Bayer 4×4
  const LUT = [];
  for (let b = 0; b < 16; b++) {
    const t = new Uint8Array(256), o = (BAYER[b] + 0.5) / 16;
    for (let v = 0; v < 256; v++) t[v] = Math.round(Math.min(63, Math.floor(v / 255 * 63 + o)) * 255 / 63);
    LUT.push(t);
  }
  function hamData(im) {
    const d = im.data, w = im.width, h = im.height;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const t = LUT[((y & 3) << 2) | (x & 3)];
      d[i] = t[d[i]]; d[i + 1] = t[d[i + 1]]; d[i + 2] = t[d[i + 2]];
    }
    return im;
  }
  function ham(g, w, h) { g.putImageData(hamData(g.getImageData(0, 0, w, h)), 0, 0); }

  // ---------- mer vue de dessus (manœuvre de port, sauvetage, champs de mer)
  let seaTex = null, seaGlint = null;
  function seaTop(g, w, h, time) {
    if (!seaTex) {
      const n = tile();
      seaTex = layer(640, 400);
      seaGlint = layer(512, 512);
      const im = seaTex.g.createImageData(640, 400), d = im.data;
      for (let y = 0, i = 0; y < 400; y++) for (let x = 0; x < 640; x++, i += 4) {
        const a = n[((y * 1.1) & 255) * TILE + ((x * 0.7 + y * 0.2) & 255)], b = n[((y * 1.1 + 2) & 255) * TILE + ((x * 0.7 + y * 0.2 + 2) & 255)];
        const big = noise2(x / 130, y / 90, 5), s = (a - b) * 62 + (big - 0.5) * 34;
        d[i] = 20 + s * 0.55; d[i + 1] = 92 + s; d[i + 2] = 112 + s * 0.95; d[i + 3] = 255;
      }
      seaTex.g.putImageData(im, 0, 0);
      const gm = seaGlint.g.createImageData(512, 512), e = gm.data;
      for (let y = 0, i = 0; y < 512; y++) for (let x = 0; x < 512; x++, i += 4) {
        // crêtes : là où le bruit passe près de zéro
        const v = Math.abs(n[(y & 255) * TILE + ((x >> 1) & 255)]), k = v < 0.05 ? (1 - v / 0.05) : 0;
        e[i] = 190; e[i + 1] = 236; e[i + 2] = 238; e[i + 3] = k * 70;
      }
      seaGlint.g.putImageData(gm, 0, 0);
    }
    g.drawImage(seaTex.c, 0, 0, w, h);
    const ox = Math.round((time * 7) % 512), oy = Math.round((time * 3) % 512);
    for (let y = -oy; y < h; y += 512) for (let x = -ox; x < w; x += 512) g.drawImage(seaGlint.c, x, y);
  }

  // ---------- instruments de bord : acajou et cadrans de laiton (colonne de droite des manœuvres)
  const BRASS = [206, 160, 74], WOOD = [104, 52, 28];
  function dial(g, x, y, r, label) {
    ball(g, x, y, r + 4, BRASS);
    g.fillStyle = rad(g, x, y, 0, r, [[0, [250, 246, 230]], [0.8, [226, 216, 188]], [1, [150, 134, 100]]], x - r * 0.3, y - r * 0.3);
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, q = k % 3 ? 0.86 : 0.76; line(g, x + Math.cos(a) * r * q, y + Math.sin(a) * r * q, x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95, '#3a2a1a', k % 3 ? 1 : 2); }
    text(g, label, x, y + r * 0.52, '#6a4a2a', '700 9px Georgia,serif', 'center');
  }
  function needle(g, x, y, r, a, col) {
    line(g, x + 1, y + 2, x + 1 + Math.cos(a) * r, y + 2 + Math.sin(a) * r, 'rgba(0,0,0,.35)', 3);
    line(g, x - Math.cos(a) * r * 0.2, y - Math.sin(a) * r * 0.2, x + Math.cos(a) * r, y + Math.sin(a) * r, col, 2.5);
    ball(g, x, y, 4, BRASS);
  }
  // o : { left (0..1), speed (0..1), helm (-1..1) }, x : bord gauche de la colonne (écran 640×400)
  function hud(g, x, o) {
    const w = 640 - x, cx = x + w / 2;
    g.fillStyle = lin(g, x, 0, 640, 0, [[0, lum(WOOD, 0.45)], [0.08, lum(WOOD, 1.35)], [0.5, WOOD], [1, lum(WOOD, 0.5)]]);
    g.fillRect(x, 0, w, 400);
    const n = tile();
    for (let k = 0; k < w; k += 2) { g.fillStyle = 'rgba(30,8,0,' + (0.10 + 0.14 * Math.abs(n[(k * 5) & 255])).toFixed(3) + ')'; g.fillRect(x + k, 0, 1, 400); }
    [[x + 12, 12], [628, 12], [x + 12, 388], [628, 388]].forEach(function (p) { ball(g, p[0], p[1], 4, BRASS); });
    const r = Math.min(40, w / 2 - 18);
    dial(g, cx, 70, r, window.I18N.M('TEMPS§cadran'));
    const a = -Math.PI / 2 + (1 - o.left) * Math.PI * 2;
    g.fillStyle = o.left < 0.25 ? 'rgba(190,40,24,.4)' : 'rgba(40,90,130,.25)';
    g.beginPath(); g.moveTo(cx, 70); g.arc(cx, 70, r * 0.72, a, Math.PI * 1.5); g.closePath(); g.fill();
    needle(g, cx, 70, r * 0.78, a, o.left < 0.25 ? '#b3200f' : '#1c2a3a');
    dial(g, cx, 190, r, window.I18N.M('NŒUDS§cadran'));
    needle(g, cx, 190, r * 0.78, Math.PI * 0.75 + clamp(o.speed, 0, 1) * Math.PI * 1.5, '#b3200f');
    // roue de gouvernail
    g.save(); g.translate(cx, 320); g.rotate(o.helm * 0.9);
    for (let k = 0; k < 8; k++) { g.rotate(Math.PI / 4); line(g, 0, 8, 0, r + 4, css(lum(WOOD, 1.9)), 5); line(g, -1, 8, -1, r + 4, css(lum(WOOD, 2.6)), 1); }
    g.lineWidth = 7; g.strokeStyle = css(lum(WOOD, 1.5)); g.beginPath(); g.arc(0, 0, r * 0.72, 0, 7); g.stroke();
    g.lineWidth = 2; g.strokeStyle = css(BRASS); g.beginPath(); g.arc(0, 0, r * 0.72, 0, 7); g.stroke();
    ball(g, 0, 0, 9, BRASS);
    g.restore();
    g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x - 2, 0, 3, 400);
  }
  // cadre bleu à atteindre : voile lumineux et coins
  function target(g, x, y, w, h, time) {
    const k = 0.5 + 0.5 * Math.sin(time * 4);
    g.fillStyle = 'rgba(96,200,255,' + (0.20 + 0.12 * k).toFixed(3) + ')'; g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(176,236,255,' + (0.7 + 0.3 * k).toFixed(3) + ')'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  }

  PE.hash = hash; PE.rng = rng; PE.noise2 = noise2; PE.fbm2 = fbm2; PE.tile = tile; PE.TILE = TILE;
  PE.clamp = clamp; PE.smooth = smooth; PE.hex = hex; PE.mix = mix; PE.lum = lum; PE.css = css;
  PE.layer = layer; PE.lin = lin; PE.rad = rad; PE.path = path; PE.line = line; PE.cyl = cyl; PE.ball = ball; PE.text = text; PE.grain = grain;
  PE.ham = ham; PE.hamData = hamData; PE.seaTop = seaTop; PE.hud = hud; PE.target = target; PE.BRASS = BRASS; PE.WOOD = WOOD;
})();

/* Escales — le port et la mer vus du hublot, en 640×400 : ciel peint selon l'heure, relief dans la brume, ville,
   eau qui reflète réellement la scène. Les calques lents sont gardés en mémoire ; seule l'eau est recalculée à chaque image. */
(function () {
  'use strict';
  const PE = window.PE, WORLD = window.WORLD, GAMELIB = window.GAMELIB, mix = PE.mix, css = PE.css, clamp = PE.clamp, smooth = PE.smooth;
  const W = 640, H = 400, HOR = 250, QY = 236, FQY = 374, TILE = PE.TILE;

  // ---------- la lumière au fil des heures : ciel (haut, milieu, horizon), nuages (lumière, ombre), teinte du sol
  const KEYS = [
    [0, [4, 6, 18], [9, 14, 36], [26, 36, 68], [50, 58, 90], [15, 19, 40], [0.27, 0.32, 0.50]],
    [4.8, [5, 8, 24], [14, 20, 48], [40, 44, 82], [56, 62, 98], [18, 22, 46], [0.28, 0.33, 0.51]],
    [5.8, [26, 32, 78], [96, 74, 124], [240, 146, 112], [244, 164, 142], [84, 70, 112], [0.48, 0.44, 0.56]],
    [6.8, [58, 96, 170], [150, 162, 202], [255, 208, 152], [255, 222, 184], [140, 130, 162], [0.90, 0.80, 0.74]],
    [9, [34, 90, 178], [92, 156, 220], [198, 226, 240], [255, 252, 244], [148, 166, 196], [1, 0.98, 0.95]],
    [12.5, [24, 82, 176], [82, 152, 222], [190, 224, 242], [255, 255, 255], [154, 172, 202], [1, 1, 1]],
    [16.5, [34, 88, 170], [112, 164, 214], [230, 228, 214], [255, 246, 222], [158, 160, 182], [1, 0.96, 0.87]],
    [18.3, [48, 60, 132], [192, 120, 122], [255, 190, 98], [255, 202, 138], [122, 84, 120], [1, 0.74, 0.54]],
    [19.2, [32, 32, 86], [142, 66, 100], [252, 116, 66], [244, 116, 88], [70, 46, 90], [0.62, 0.45, 0.50]],
    [20.2, [10, 14, 44], [32, 36, 80], [92, 66, 106], [82, 68, 106], [26, 28, 58], [0.30, 0.31, 0.47]],
    [21.2, [4, 6, 18], [9, 14, 36], [26, 36, 68], [50, 58, 90], [15, 19, 40], [0.27, 0.32, 0.50]],
    [24, [4, 6, 18], [9, 14, 36], [26, 36, 68], [50, 58, 90], [15, 19, 40], [0.27, 0.32, 0.50]],
  ];
  function lightAt(h) {
    let i = 1; while (i < KEYS.length - 1 && h > KEYS[i][0]) i++;
    const a = KEYS[i - 1], b = KEYS[i], t = clamp((h - a[0]) / (b[0] - a[0]), 0, 1), o = [];
    for (let k = 1; k < 7; k++) o.push(mix(a[k], b[k], t));
    return { top: o[0], mid: o[1], hor: o[2], cl: o[3], cs: o[4], amb: o[5], night: Math.max(1 - smooth(5, 6.4, h), smooth(18.8, 20, h)) };
  }

  // la même lumière, d'après la vraie hauteur du soleil : [hauteur, heure du matin, heure du soir] dans KEYS
  const ALTS = [[-14, 4.5, 21.2], [-6, 5.35, 19.85], [-0.83, 5.7, 19.4], [4, 6.2, 18.5], [10, 7, 17.6], [30, 9.5, 16], [55, 12.5, 12.5]];
  function lightOf(sky) {
    let i = 1; while (i < ALTS.length - 1 && sky.alt > ALTS[i][0]) i++;
    const a = ALTS[i - 1], b = ALTS[i], u = clamp((sky.alt - a[0]) / (b[0] - a[0]), 0, 1), k = sky.ha < -6 ? sky.ha + 24 : sky.ha;
    // le matin glisse vers le soir autour de midi, et l'inverse autour de minuit
    const pm = k < 6 ? smooth(-1.5, 1.5, k) : 1 - smooth(10.5, 13.5, k), A = lightAt(a[1] + (b[1] - a[1]) * u), B = lightAt(a[2] + (b[2] - a[2]) * u), S = {};
    ['top', 'mid', 'hor', 'cl', 'cs', 'amb'].forEach(function (n) { S[n] = mix(A[n], B[n], pm); });
    S.night = 1 - smooth(-7, 1, sky.alt);
    return S;
  }

  // ---------- nuages : de fins filets horizontaux étirés sur le ciel, plus serrés vers l'horizon ; aucun gros volume.
  // A : opacité, L : lumière reçue (le dessus du filet est clair, le dessous plus gris)
  function clouds(seed) {
    const A = new Float32Array(W * HOR), L = new Float32Array(W * HOR), n = function (x, y, k) { return PE.noise2(x, y, seed + k); };
    for (let y = 0; y < HOR; y++) {
      const h = (HOR - y) / HOR, sy = 5 + 15 * h, sx = 120 + 170 * h;                       // filets plus fins et plus courts au loin
      const zone = 0.30 + 0.34 * Math.sin(h * 7 + seed % 7) * 0.5 + 0.22 * (1 - h);
      for (let x = 0; x < W; x++) {
        const wob = (n(x / 210, y / 70, 3) - 0.5) * 14, v = (y + wob) / sy, u = x / sx;
        const f = 0.56 * n(u, v, 0) + 0.28 * n(u * 2.7, v * 2.1, 5) + 0.16 * n(u * 8, v * 3.4, 9), big = n(x / 330 + 4, y / 95, 20);
        const thr = 0.74 - zone * 0.22 - (big - 0.5) * 0.30, a = smooth(thr, thr + 0.17, f) * 0.72 * smooth(0, 0.10, h), j = y * W + x;
        A[j] = a; if (a > 0.003) L[j] = clamp(0.80 + (n(u, v - 0.3, 0) - n(u, v + 0.3, 0)) * -0.9, 0.25, 1);
      }
    }
    return { A: A, L: L };
  }

  // ---------- relief : silhouette par genre de côte, versants éclairés, neige
  function relief(kind, hm, hue, seed, snowAll) {
    const R = PE.layer(W, HOR), im = R.g.createImageData(W, HOR), d = im.data, prof = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      const n = PE.fbm2(x / 92, 2, seed), f = PE.fbm2(x / 24, 5, seed + 4) - 0.5, r = 1 - Math.abs(PE.noise2(x / 70, 9, seed + 8) * 2 - 1);
      let h;
      if (kind === 'alps') h = hm * (0.36 + 0.5 * r + 0.34 * f + 0.2 * n);
      else if (kind === 'table') { const u = (x - 330) / 200; h = hm * (0.3 * n + 0.78 * smooth(1.12, 0.86, Math.abs(u)) + 0.05 * f) + (Math.abs(u) > 0.9 ? hm * 0.45 * Math.max(0, 1 - Math.abs(x - 96) / 70) : 0); }
      else if (kind === 'sugar') h = Math.max(hm * (0.24 * n + 0.1 * f), hm * 0.9 * Math.pow(Math.max(0, 1 - Math.pow((x - 420) / 62, 2)), 0.62), hm * 0.42 * Math.pow(Math.max(0, 1 - Math.pow((x - 330) / 66, 2)), 0.7), hm * Math.pow(Math.max(0, 1 - Math.abs(x - 130) / 150), 1.25) + f * 8);
      else if (kind === 'fuji') h = Math.max(hm * (0.16 * n + 0.08), hm * Math.min(0.97, Math.pow(Math.max(0, 1 - Math.abs(x - 200) / 200), 1.55) * 1.08) + f * 2);
      else if (kind === 'volcano') h = Math.max(hm * (0.34 * n + 0.1 * f), hm * Math.min(0.9, Math.pow(Math.max(0, 1 - Math.abs(x - 450) / 170), 1.3) * 1.06) + f * 3);
      else if (kind === 'flat') h = hm * (0.4 + 0.8 * n);
      else h = hm * (0.24 + 0.95 * smooth(0.2, 0.85, n) + 0.16 * f);
      prof[x] = HOR - h;
    }
    const bald = kind === 'sugar', snow = snowAll ? 0.9 : kind === 'alps' ? 0.5 : kind === 'fuji' ? 0.42 : 0, sx = kind === 'alps' ? 26 : 34;
    for (let x = 0; x < W; x++) for (let y = Math.max(0, Math.floor(prof[x])); y < HOR; y++) {
      const i = (y * W + x) * 4, dy = y - prof[x], hh = HOR - prof[x];
      const a = PE.fbm2((x + dy * 0.5) / sx, dy / 34, seed + 20), b = PE.fbm2((x + 5 + dy * 0.5) / sx, (dy + 3) / 34, seed + 20);
      const sl = (prof[Math.min(W - 1, x + 4)] - prof[Math.max(0, x - 4)]) / 8;
      let k = 0.86 + (a - b) * 3.4 - clamp(sl, -1, 1) * 0.26;
      let c = mix(hue, bald && dy < hh * 0.6 ? [118, 108, 100] : [hue[0] * 0.74, hue[1] * 0.9, hue[2] * 0.72], smooth(0.35, 0.65, PE.fbm2(x / 15, y / 11, seed + 50)));
      if (kind === 'table' && dy < 46) { c = mix([164, 142, 122], c, smooth(26, 46, dy)); k += (PE.noise2(x / 4, 1, seed) - 0.5) * 0.3; }
      if (snow) { const s = smooth(0.06, -0.05, dy / Math.max(20, hh) - snow * (0.7 + 0.6 * PE.noise2(x / 7, y / 20, seed + 60)) * smooth(30, 80, snowAll ? 90 : hh)); c = mix(c, [240, 244, 252], s); k = k * (1 - s * 0.35) + s * 0.33; }
      k = clamp(k, 0.4, 1.3);
      const o = PE.lum(c, k); d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; d[i + 3] = 255 * clamp(y - prof[x], 0, 1);
    }
    R.g.putImageData(im, 0, 0);
    return R;
  }

  // ---------- quai d'en face et quai du premier plan
  function quay(g) {
    g.fillStyle = PE.lin(g, 0, QY, 0, HOR, [[0, [214, 204, 180]], [0.16, [168, 156, 136]], [0.3, [122, 112, 100]], [1, [58, 56, 58]]]); g.fillRect(0, QY, W, HOR - QY);
    for (let x = 0; x < W; x += 17) { g.fillStyle = 'rgba(20,18,20,.35)'; g.fillRect(x + ((x / 17) & 1) * 4, QY + 4, 1, 10); }
    for (let x = 14; x < W; x += 46) { PE.cyl(g, x, QY + 2, 5, HOR - QY - 2, [88, 62, 44]); g.fillStyle = '#26282e'; g.beginPath(); g.arc(x + 24, HOR - 5, 3.4, 0, 7); g.fill(); }
  }
  function foreground() {
    const F = PE.layer(W, H - FQY + 34), g = F.g, y = 34;
    g.fillStyle = PE.lin(g, 0, y, 0, F.H, [[0, [226, 212, 184]], [0.14, [184, 168, 142]], [0.2, [120, 106, 92]], [1, [64, 58, 56]]]); g.fillRect(0, y, W, 40);
    for (let x = 0; x < W; x += 52) { g.fillStyle = 'rgba(20,14,10,.5)'; g.fillRect(x, y, 1.4, 40); g.fillStyle = 'rgba(255,244,220,.25)'; g.fillRect(x + 1.4, y, 1, 40); }
    for (let i = 0; i < 4; i++) {
      const x = 62 + i * 172;
      if (i < 3) { // aussière en chaînette
        const rope = function (o, c, w) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x + 7, y - 13 + o); g.quadraticCurveTo(x + 86, y + 9 + o, x + 165, y - 13 + o); g.stroke(); };
        rope(1.5, 'rgba(30,18,10,.55)', 5); rope(0, '#8a6a42', 4); rope(-1, '#d8b680', 1.4);
      }
      g.fillStyle = 'rgba(20,14,10,.4)'; g.beginPath(); g.ellipse(x + 5, y + 5, 15, 4, 0, 0, 7); g.fill();
      PE.cyl(g, x - 7, y - 20, 14, 25, [58, 62, 70]); g.fillStyle = PE.rad(g, x, y - 21, 0, 15, [[0, [170, 176, 184]], [0.4, [86, 92, 102]], [1, [26, 28, 34]]], x - 5, y - 24); g.beginPath(); g.ellipse(x, y - 20, 11, 5, 0, 0, 7); g.fill();
      PE.cyl(g, x - 10, y + 2, 20, 4, [70, 74, 82]);
    }
    PE.grain(F, 9, 4);
    return F;
  }

  // ---------- iceberg de l'horizon
  function berg(g, x, y, w, h, seed) {
    const rnd = PE.rng(seed), n = 9, t = [];
    for (let i = 0; i <= n; i++) { const u = i / n; t.push([x + u * w, y - h * Math.pow(Math.sin(u * Math.PI), 0.6) * (0.45 + 0.55 * rnd())]); }
    t[0][1] = t[n][1] = y;
    PE.path(g, t, PE.lin(g, 0, y - h, 0, y, [[0, [236, 246, 252]], [0.7, [176, 214, 232]], [1, [84, 166, 192]]]));
    for (let i = 0; i < n; i++) {
      const a = t[i], b = t[i + 1], k = b[1] < a[1] ? 1.04 : 0.8, m = [(a[0] + b[0]) / 2 + (rnd() - 0.3) * w * 0.12, y - rnd() * h * 0.2];
      PE.path(g, [a, b, m], PE.lin(g, 0, y - h, 0, y, [[0, PE.lum([236, 246, 252], k)], [0.75, PE.lum([164, 208, 230], k)], [1, PE.lum([76, 156, 184], k)]]));
    }
  }

  // ---------- décor d'un lieu (sans la lumière) : gardé en mémoire
  const places = {};
  function place(key) {
    if (places[key]) return places[key];
    const seed = GAMELIB.hashStr('escale:' + key.replace(' cote', '')) % 100000, sea = /^(mer|glace)/.test(key), P = { seed: seed, sea: sea };
    P.cloud = clouds(seed);
    P.back = PE.layer(W, HOR); P.near = PE.layer(W, HOR); P.lights = PE.layer(W, HOR);
    if (sea) {
      const cold = key.indexOf('glace') === 0;
      // au large, rien que l'horizon : le relief n'apparaît que si une côte est vraiment en vue
      P.far = !/ cote$/.test(key) ? PE.layer(W, HOR) : relief(cold ? 'alps' : 'hills', cold ? 44 : 26, cold ? [120, 130, 146] : [96, 116, 96], seed, cold);
      if (cold) { berg(P.near.g, 40, HOR + 1, 74, 30, 5); berg(P.near.g, 500, HOR + 1, 104, 42, 8); berg(P.near.g, 392, HOR + 1, 34, 12, 11); }
    } else {
      const c = PE.City.PORTS[key] || PE.City.PORTS.hambourg;
      P.far = relief(c.far, c.hm, c.hue, seed, c.snow);
      PE.City.build(key, seed, P.back, P.near, P.lights, QY);
      quay(P.near.g);
      PE.grain(P.back, 8, 2); PE.grain(P.near, 8, 3);
    }
    // halo des lumières : le calque réduit puis agrandi
    const s = PE.layer(W / 8, Math.ceil(HOR / 8)); s.g.drawImage(P.lights.c, 0, 0, s.W, s.H);
    P.glow = PE.layer(W, HOR); P.glow.g.imageSmoothingEnabled = true; P.glow.g.drawImage(s.c, 0, 0, W, HOR);
    places[key] = P;
    const all = Object.keys(places); if (all.length > 4) delete places[all[0]];   // un téléphone n'en garde que quelques-uns
    return P;
  }

  // teinte un calque : lumière ambiante, puis brume de l'horizon
  const tmp = { c: null };
  function tinted(L, amb, haze, a0, a1) {
    if (!tmp.c) { const q = PE.layer(W, HOR); tmp.c = q.c; tmp.g = q.g; }
    const g = tmp.g;
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, HOR); g.drawImage(L.c, 0, 0);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = css([amb[0] * 255, amb[1] * 255, amb[2] * 255]); g.fillRect(0, 0, W, HOR);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(L.c, 0, 0);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = PE.lin(g, 0, 70, 0, HOR, [[0, haze, a0], [1, haze, a1]]); g.fillRect(0, 0, W, HOR);
    return tmp.c;
  }

  // ---------- la scène éclairée à une heure donnée (sans l'eau)
  const scenes = {};
  // le temps qu'il fait. wx : { bft: force du vent, fog: brume }. Le ciel se bouche de force 4 à 9, la lumière baisse et grisonne
  const coverOf = function (wx) { return wx ? smooth(3, 8.4, wx.bft) : 0; };
  function dull(S, cover, fog) {
    const o = { night: S.night }, k = Math.max(cover * 0.86, fog * 0.92), l = Math.max(46, (S.hor[0] + S.hor[1] + S.hor[2] + S.mid[0] + S.mid[1] + S.mid[2]) / 6 * (1 - 0.42 * cover));
    const slate = function (a, m) { return mix(a, [l * m * 0.92, l * m * 0.98, l * m * 1.07], k); };
    o.top = slate(S.top, fog ? 0.95 : 0.6); o.mid = slate(S.mid, fog ? 1 : 0.8); o.hor = slate(S.hor, 1.05); o.cl = slate(S.cl, 0.98); o.cs = slate(S.cs, 0.46);
    const a = (S.amb[0] + S.amb[1] + S.amb[2]) / 3 * (1 - 0.34 * cover); o.amb = mix(S.amb, [a * 0.95, a, a * 1.05], k);
    return o;
  }

  // when : la position du soleil (SUN.sky), ou une heure fixe pour les tableaux composés (accueil, naufrage)
  function scene(key, when, wx) {
    const cover = coverOf(wx), fog = wx && wx.fog ? 1 : 0, clear = (1 - cover) * (1 - fog);
    const sky = typeof when === 'object' ? when : null, bucket = sky ? 0 : Math.round(when * 6) / 6;
    const id = key + '|' + (sky ? Math.round(sky.alt * 2) + '|' + Math.round(sky.ha * 8) : bucket) + '|' + (wx ? wx.bft + (fog ? 'b' : '') : '');
    if (scenes[key] && scenes[key].id === id) return scenes[key];
    const P = place(key), S0 = sky ? lightOf(sky) : lightAt(bucket % 24), S = cover || fog ? dull(S0, cover, fog) : S0, out = PE.layer(W, HOR), im = out.g.createImageData(W, HOR), d = im.data, A = P.cloud.A, L = P.cloud.L, h = bucket % 24;
    // astre : le soleil de 5 h 30 à 19 h 30, la lune ensuite
    // avec la vraie position : le soleil monte selon sa hauteur (bas tout le jour en hiver), la lune occupe la nuit
    const day = sky ? sky.alt > -0.83 : h > 5.5 && h < 19.6;
    const u = sky ? clamp(day ? (sky.ha + sky.half) / (2 * sky.half) : ((sky.ha - sky.half + 24) % 24) / (24 - 2 * sky.half), 0, 1) : day ? (h - 5.5) / 14.1 : ((h - 19.6 + 24) % 24) / 9.9;
    const ax = 50 + u * 540, ay = HOR - 6 - (sky && day ? Math.pow(Math.max(0, Math.sin(sky.alt * Math.PI / 180)), 0.7) * 214 : Math.sin(u * Math.PI) * (day ? 214 : 176));
    const low = day ? 1 - smooth(0, 90, HOR - ay) : 0, sunc = mix([255, 250, 228], [255, 150, 70], low), glowR = day ? 120 + low * 170 : 70;
    for (let y = 0, i = 0, j = 0; y < HOR; y++) {
      const v = y / HOR, base = v < 0.55 ? mix(S.top, S.mid, Math.pow(v / 0.55, 0.9)) : mix(S.mid, S.hor, Math.pow((v - 0.55) / 0.45, 1.2));
      for (let x = 0; x < W; x++, i += 4, j++) {
        const dx = x - ax, dy = y - ay, r = Math.sqrt(dx * dx + dy * dy);
        let c0 = base[0], c1 = base[1], c2 = base[2];
        const gl = Math.pow(clamp(1 - r / glowR, 0, 1), 2.2) * (day ? 0.8 : 0.35) * (0.12 + 0.88 * clear), gc = day ? sunc : [150, 170, 214];
        c0 += (gc[0] - c0) * gl; c1 += (gc[1] - c1) * gl; c2 += (gc[2] - c2) * gl;
        if (S.night > 0.3) { const st = PE.hash(x, y, 77); if (st > 0.9986 && v < 0.9) { const k = S.night * clear * (0.3 + 0.7 * PE.hash(y, x, 5)) * (1 - v); c0 += 230 * k; c1 += 230 * k; c2 += 240 * k; } }
        const R = day ? 11 + low * 7 : 11, disc = clamp(R - r + 0.5, 0, 1) * clear;
        if (disc > 0) {
          const m = day ? mix([255, 254, 240], [255, 206, 120], low) : PE.lum([232, 234, 226], 0.78 + 0.22 * PE.noise2(x / 4, y / 4, 9) - clamp((dx + dy * 0.4) / 30, 0, 0.35));
          c0 += (m[0] - c0) * disc; c1 += (m[1] - c1) * disc; c2 += (m[2] - c2) * disc;
        }
        // plafond bas : de longues bandes sombres, sans contour
        if (cover > 0.02) { const b = PE.noise2(x / 190, y / 26, P.seed % 97 + 40) * 0.65 + PE.noise2(x / 60, y / 11, P.seed % 97 + 60) * 0.35, w = cover * smooth(0.34, 0.72, b) * 0.62 * (1 - v * 0.5); c0 += (S.cs[0] - c0) * w; c1 += (S.cs[1] - c1) * w; c2 += (S.cs[2] - c2) * w; }
        const a = A[j] * (1 - fog);
        if (a > 0.004) { const l = L[j], rim = gl * 0.7; for (let k = 0; k < 3; k++) { let q = S.cs[k] + (S.cl[k] - S.cs[k]) * l; q += (gc[k] - q) * rim; const w = a * (disc > 0 ? 0.9 : 1); if (k === 0) c0 += (q - c0) * w; else if (k === 1) c1 += (q - c1) * w; else c2 += (q - c2) * w; } }
        d[i] = c0; d[i + 1] = c1; d[i + 2] = c2; d[i + 3] = 255;
      }
    }
    out.g.putImageData(im, 0, 0);
    const g = out.g, hz = mix(S.hor, S.mid, 0.35), murk = Math.max(fog, cover * 0.5);   // la pluie et la brume mangent les lointains
    g.drawImage(tinted(P.far, S.amb, hz, 0.24 + murk * 0.5, Math.min(1, (P.sea ? 0.6 : 0.52) + murk)), 0, 0);
    g.drawImage(tinted(P.back, S.amb, hz, 0.10 + murk * 0.4, 0.24 + murk * 0.6), 0, 0);
    g.drawImage(tinted(P.near, S.amb, hz, murk * 0.3, 0.05 + murk * 0.45), 0, 0);
    if (S.night > 0.02) { g.globalAlpha = S.night; g.drawImage(P.lights.c, 0, 0); g.globalCompositeOperation = 'lighter'; g.globalAlpha = S.night * 0.95; g.drawImage(P.glow.c, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
    scenes[key] = { id: id, c: out.c, data: g.getImageData(0, 0, W, HOR).data, S: S, ax: ax, day: day, low: low, seed: P.seed, clear: clear };
    const all = Object.keys(scenes); if (all.length > 3) delete scenes[all[0]];
    return scenes[key];
  }

  // ---------- l'eau : reflet de la scène déplacé par la houle, teinte du fond, éclats. ships : [{sp, x, y}]
  function water(im, sc, t, ships, choppy) {
    const d = im.data, src = sc.data, N = PE.tile(), S = sc.S, amb = S.amb, deep = mix([S.top[0] * 0.6, S.top[1] * 0.75, S.top[2] * 0.7], [10 * amb[0], 78 * amb[1], 92 * amb[2]], 0.58), hi = mix(S.hor, [255, 255, 255], 0.25), sun = sc.day ? mix([255, 252, 236], [255, 170, 90], sc.low) : [196, 210, 240];
    const t1 = t * 13, t2 = t * 8, power = choppy || 1;
    for (let y = 0; y < H - HOR; y++) {
      const q = y / (H - HOR), amp = (0.8 + y * 0.115) * power, fr = 0.80 - 0.56 * q, k = 0.11 + 9 / (y + 10), v = 9000 / (y + 30);
      const r1 = ((v + t1 * 0.35) & 255) * TILE, r2 = ((v * 1.9 - t2 * 0.45 + 90) & 255) * TILE, col = 10 + q * 60;
      for (let x = 0, i = ((y + HOR) * W) * 4; x < W; x++, i += 4) {
        const n = N[r1 + (((x - 320) * k + t1 + 2560) & 255)] * 0.62 + N[r2 + (((x - 320) * k * 1.8 - t2 + 25600) & 255)] * 0.38;
        let sy = HOR - 2 - ((y * 1.32 + n * amp * 1.7) | 0), sx = (x + n * amp * 0.55) | 0;
        if (sy < 0) sy = 0; else if (sy > HOR - 2) sy = HOR - 2;
        if (sx < 0) sx = 0; else if (sx >= W) sx = W - 1;
        const j = (sy * W + sx) * 4;
        let r = deep[0] + (src[j] * 0.93 - deep[0]) * fr, g = deep[1] + (src[j + 1] * 0.96 - deep[1]) * fr, b = deep[2] + (src[j + 2] - deep[2]) * fr;
        if (n > 0.36) { const e = (n - 0.36) * 0.62; r += (hi[0] - r) * e; g += (hi[1] - g) * e; b += (hi[2] - b) * e; } else if (n < -0.3) { const e = 1 + (n + 0.3) * 0.42; r *= e; g *= e; b *= e; }
        // chemin de lumière sous l'astre
        const dx = Math.abs(x - sc.ax); if (dx < col && n > 0.12) { const e = (1 - dx / col) * (n - 0.12) * sc.clear * (sc.day ? 0.8 + sc.low : 0.7); r += (sun[0] - r) * e; g += (sun[1] - g) * e; b += (sun[2] - b) * e; }
        d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
      }
    }
    // reflet des navires, avec la même houle
    ships.forEach(function (s) {
      const sp = s.sp, y0 = Math.round(s.y) + sp.wl, z = sp.data;
      for (let y = 0; y < sp.wl * 0.85 && y0 + y < H; y++) {
        const yy = y0 + y - HOR; if (yy < 0) continue;
        const amp = (0.8 + yy * 0.115) * power, k = 0.11 + 9 / (yy + 10), v = 9000 / (yy + 30), r1 = ((v + t1 * 0.35) & 255) * TILE, fade = 0.66 * (1 - y / (sp.wl * 0.85));
        for (let x = -8; x < sp.w + 8; x++) {
          const X = Math.round(s.x) + x; if (X < 0 || X >= W) continue;
          const n = N[r1 + (((X - 320) * k + t1 + 2560) & 255)], sx = Math.round(x + n * amp * 0.9), sy = Math.round(sp.wl + 1 - y * 1.12 - n * amp * 1.1);
          if (sx < 0 || sx >= sp.w || sy < 0 || sy >= sp.h) continue;
          const j = (sy * sp.w + sx) * 4, a = z[j + 3] / 255 * fade; if (a < 0.02) continue;
          const i = ((y0 + y) * W + X) * 4; d[i] += (z[j] * amb[0] * 0.8 - d[i]) * a; d[i + 1] += (z[j + 1] * amb[1] * 0.85 - d[i + 1]) * a; d[i + 2] += (z[j + 2] * amb[2] * 0.9 - d[i + 2]) * a;
        }
      }
    });
  }

  let shipTmp = null;
  function drawShip(g, s, S, t) {
    const sp = s.sp; if (!shipTmp) shipTmp = PE.layer(280, 100);
    const q = shipTmp.g; q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, 280, 100); q.drawImage(sp.c, 0, 0);
    q.globalCompositeOperation = 'multiply'; q.fillStyle = css([S.amb[0] * 255, S.amb[1] * 255, S.amb[2] * 255]); q.fillRect(0, 0, 280, 100);
    q.globalCompositeOperation = 'destination-in'; q.drawImage(sp.c, 0, 0);
    // fumée : bouffées qui montent et se dissipent
    for (let k = 0; k < 7; k++) { const a = ((t * 0.16 + k / 7) % 1), r = 2 + a * 11; g.fillStyle = css(mix(S.cs, S.cl, 0.4), (0.34 * (1 - a)).toFixed(3)); g.beginPath(); g.arc(s.x + sp.funnel - a * 34 + Math.sin(k * 9 + t) * 2, s.y + sp.stack - 2 - a * 26, r, 0, 7); g.fill(); }
    g.drawImage(shipTmp.c, 0, 0, sp.w, sp.h, s.x, s.y, sp.w, sp.h);
    if (S.night > 0.1) { g.globalAlpha = S.night; g.drawImage(sp.lights, s.x, s.y); g.globalAlpha = 1; }
    g.fillStyle = css(mix(S.hor, [255, 255, 255], 0.4), 0.55); g.fillRect(s.x + 12, s.y + sp.wl, sp.w - 32, 1.2);
  }
  function gulls(g, t, S) {
    g.strokeStyle = css(mix(S.cs, [30, 34, 44], 0.4)); g.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) { const x = ((t * (11 + i * 4) + i * 190) % (W + 80)) - 40, y = 62 + i * 25 + Math.sin(t * 0.7 + i * 2) * 8, f = Math.sin(t * 6 + i) * 3; g.beginPath(); g.moveTo(x - 7, y - f); g.quadraticCurveTo(x - 3, y - 3, x, y); g.quadraticCurveTo(x + 3, y - 3, x + 7, y - f); g.stroke(); }
  }

  // moutons sur la mer dès la force 5, pluie dès la force 6, éclairs dès la force 10
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function foam(g, S, t, bft, k) {
    const n = Math.round(clamp(bft - 4, 0, 7) * 16 * k), c = mix(S.hor, [255, 255, 255], 0.45);
    for (let i = 0; i < n; i++) {
      const life = t * (0.22 + PE.hash(i, 1, 31) * 0.2) + PE.hash(i, 2, 31), e = life % 1, r = Math.floor(life), q = Math.pow(PE.hash(i, r, 33), 1.5), y = HOR + 6 + q * (H - HOR - 10), x = PE.hash(i, r, 35) * (W + 80) - 40 + e * (8 + q * 30), w = 3 + q * (12 + bft * 2.2);
      g.fillStyle = css(c, (Math.sin(e * Math.PI) * (0.25 + 0.4 * q)).toFixed(3)); g.beginPath(); g.ellipse(x, y, w, 0.7 + q * 1.8, 0, 0, 7); g.fill();
      if (bft >= 8) g.fillRect(x - w * 2.2, y + 1, w * 2, 0.8);                              // l'écume s'étire en traînées dans le vent
    }
  }
  function rain(g, S, t, bft) {
    if (bft >= 10 && !calm && t % 11 < 0.24) { g.fillStyle = 'rgba(214,226,255,.24)'; g.fillRect(0, 0, W, H); }
    if (bft < 6) return;
    const n = (bft - 5) * 34, lean = 2 + (bft - 5) * 2.2, len = 10 + bft;
    g.strokeStyle = css(mix(S.hor, [226, 234, 244], 0.5), (0.2 + bft * 0.012).toFixed(3)); g.lineWidth = 1; g.beginPath();
    for (let k = 0; k < n; k++) { const f = t * (1.3 + PE.hash(k, 3, 21) * 0.5) + PE.hash(k, 2, 21), y = (f % 1) * (H + 40) - 20, x = PE.hash(k, Math.floor(f), 23) * (W + 160) - y * lean / len; g.moveTo(x, y); g.lineTo(x - lean, y + len); }
    g.stroke();
    // gouttes sur la vitre
    for (let k = 0; k < (bft - 5) * 7; k++) { const f = t * 0.05 * (0.4 + PE.hash(k, 4, 25)) + PE.hash(k, 5, 25), r = Math.floor(f), x = PE.hash(k, r, 27) * W, y = PE.hash(k, r, 29) * H + Math.pow(f % 1, 3) * 60, s = 1.2 + PE.hash(k, 6, 25) * 1.8; g.fillStyle = css(mix(S.hor, [255, 255, 255], 0.3), 0.34); g.beginPath(); g.ellipse(x, y, s, s * 1.35, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x - s * 0.4, y - s * 0.7, 1, 1); }
  }
  // les lames : des crêtes de plus en plus hautes vers nous, dès la force 6
  function waves(g, S, t, bft) {
    const k = smooth(4.5, 11, bft); if (k < 0.03) return;
    const top = mix([S.hor[0] * 0.5, S.hor[1] * 0.64, S.hor[2] * 0.68], [34, 66, 76], 0.25), low = mix([S.top[0] * 0.5, S.top[1] * 0.66, S.top[2] * 0.7], [8, 24, 32], 0.4), white = mix(S.hor, [255, 255, 255], 0.5);
    // [distance sous l'horizon, hauteur, longueur d'onde, opacité]
    [[1, 3.5, 21, 0.9], [8, 8, 38, 0.85], [24, 15, 66, 0.8], [54, 26, 112, 0.78], [104, 40, 185, 0.75]].forEach(function (L, j) {
      const base = HOR + L[0], amp = L[1] * k * (1 + 0.25 * smooth(8, 11, bft)), len = L[2], sp = t * (0.62 - j * 0.05), ys = [], hs = [];
      for (let x = -40; x <= W + 40; x += 4) {
        const a = x / len + sp + j * 2.3 + Math.sin(x / len * 0.31 + j) * 0.8, s1 = 0.5 + 0.5 * Math.cos(2 * a + 0.45 * Math.sin(2 * a)), s2 = 0.5 + 0.5 * Math.sin(a * 0.41 + j * 1.7 + t * 0.12), s3 = PE.noise2(x / (len * 0.22) + sp * 3, j * 7 + t * 0.2, 51) - 0.5;
        const h = Math.pow(s1, 1.5) * (0.35 + 0.65 * s2); hs.push(h); ys.push(base - amp * (h * 1.45 - 0.3 + s3 * 0.22));
      }
      g.beginPath(); g.moveTo(-40, H + 60); ys.forEach(function (y, i) { g.lineTo(i * 4 - 40, y); }); g.lineTo(W + 40, H + 60); g.closePath();
      g.fillStyle = PE.lin(g, 0, base - amp * 1.15, 0, base + amp * 0.5 + 14, [[0, mix(top, white, 0.22), 0.96], [0.35, mix(top, low, 0.35), L[3]], [1, low, L[3] * 0.72]]); g.fill();
      if (bft < 7) return;
      // écume : un liseré sur la crête, puis un voile de fines gouttes que le vent couche vers la droite
      const thin = 0.7 + j * 0.45;
      for (let i = 1; i < ys.length; i++) { const w = smooth(0.62 - bft * 0.02, 1 - bft * 0.02, hs[i]) * k * smooth(0.42, 0.62, PE.noise2(i * 4 / (9 + j * 7) + t * 0.6, j * 5 + t * 0.3, 83)); if (w > 0.04) PE.line(g, i * 4 - 44, ys[i - 1], i * 4 - 40, ys[i], css(white, (w * 0.75).toFixed(3)), thin * (0.5 + w)); }
      for (let q = 0; q < 260; q++) {
        const x = PE.hash(q, j, 63) * (W + 80), i = x / 4 | 0, w = smooth(0.4 - bft * 0.02, 0.95 - bft * 0.02, hs[i]) * k * (0.35 + 0.65 * smooth(0.4, 0.62, PE.noise2(i * 4 / (9 + j * 7) + t * 0.6, j * 5 + t * 0.3, 83))); if (w < 0.05) continue;
        const e = (t * (0.35 + PE.hash(q, j, 65) * 0.4) + PE.hash(q, j, 67)) % 1, fall = e * (0.3 + PE.hash(q, j, 75)) * amp * 1.1, up = PE.hash(q, j, 69) < 0.3 * k ? -e * amp * 0.35 : fall, r = 0.5 + PE.hash(q, j, 73) * (0.5 + j * 0.28);
        g.fillStyle = css(white, (w * (1 - e) * 0.8).toFixed(3)); g.beginPath(); g.ellipse(x - 40 + e * (6 + j * 6), ys[i] + up, r * 3.4, r * 0.7, 0, 0, 7); g.fill();
      }
    });
  }
  // la brume : un voile qui efface l'horizon et s'éclaircit près du bord
  function mist(g, S) {
    g.fillStyle = PE.lin(g, 0, HOR - 90, 0, H, [[0, S.hor, 0.2], [0.36, S.hor, 1], [0.5, S.hor, 0.94], [1, S.hor, 0.3]]); g.fillRect(-60, HOR - 90, W + 120, H - HOR + 150);
  }
  const forceOf = function (wx) { return wx ? wx.bft : 3; };

  // Le port par le hublot du navire : l'eau, la ville en face, et rien au premier plan.
  // others : [{ name, color, model, cond }] navires des autres, à quai devant la ville ; hour : position du soleil (SUN.sky)
  function draw(g, portId, others, t, hour, wx) {
    const bft = forceOf(wx), sc = scene(portId, hour, wx), S = sc.S, list = others || [], slots = [150, 500, 322];
    const ships = list.slice(0, 3).map(function (p, i) { const sp = PE.Ship.side(p.model, p.color, p.cond, i); return { p: p, sp: sp, x: Math.round(clamp(slots[i] - sp.w / 2, 4, W - sp.w - 4)), y: HOR + [30, 38, 20][i] - sp.wl + Math.sin(t * 1.1 + i * 1.7) }; }).reverse();
    const im = g.createImageData(W, H); im.data.set(sc.data, 0); water(im, sc, t, ships, 0.6 + bft * 0.13); g.putImageData(im, 0, 0);   // bassin abrité : la houle reste courte
    foam(g, S, t, bft - 2, 0.6); if (bft < 8) gulls(g, t, S);
    ships.forEach(function (s) { drawShip(g, s, S, t); });
    rain(g, S, t, bft);
    ships.forEach(function (s) { PE.text(g, String(s.p.name || ''), s.x + s.sp.w / 2, s.y + s.sp.wl + 20, '#ffffff', '700 17px Georgia,serif', 'center', 'rgba(0,0,0,.8)'); });
    if (list.length > 3) PE.text(g, '+ ' + (list.length - 3), W - 16, H - 16, '#ffffff', '700 17px Georgia,serif', 'right', 'rgba(0,0,0,.8)');
    PE.ham(g, W, H);
  }

  // en mer par le hublot : la houle et l'horizon, que le roulis penche. cold : icebergs ; coast : une côte est en vue (et des mouettes)
  let swell = null;
  function sea(g, t, hour, cold, coast, wx) {
    const bft = forceOf(wx), rough = clamp(bft / 11, 0, 1), dy = 2 + rough * 17, rot = 0.006 + rough * 0.062, zoom = 1 + (2 * dy + W * rot) / H + 0.01;
    if (!swell) swell = PE.layer(W, H);
    const sc = scene((cold ? 'glace' : 'mer') + (coast ? ' cote' : ''), hour, wx), q = swell.g, im = q.createImageData(W, H);
    im.data.set(sc.data, 0); water(im, sc, t, [], 0.7 + bft * 0.24); q.putImageData(im, 0, 0);
    if (bft < 7) foam(q, sc.S, t, bft, 1);
    waves(q, sc.S, t, bft); if (wx && wx.fog) mist(q, sc.S);
    if (coast && bft < 8 && !(wx && wx.fog)) gulls(q, t, sc.S);
    g.save(); g.translate(W / 2, H / 2 + Math.sin(t * 0.8) * dy); g.rotate(Math.sin(t * 0.55) * rot); g.scale(zoom, zoom); g.drawImage(swell.c, -W / 2, -H / 2); g.restore();
    rain(g, sc.S, t, bft);
    PE.ham(g, W, H);
  }

  // écran d'accueil : le quai, sa chaîne et deux cargos devant les collines, au soleil couchant
  let front = null;
  function title(g, t) {
    const sc = scene('lima', 18.2), S = sc.S, ships = [['grand', '#e4572e', 40, 318], ['cargo', '#2e86de', 372, 306]].map(function (q) { const sp = PE.Ship.side(q[0], q[1], 92, 0); return { sp: sp, x: q[2], y: q[3] - sp.wl + Math.sin(t + q[2]) }; });
    const im = g.createImageData(W, H); im.data.set(sc.data, 0); water(im, sc, t, ships); g.putImageData(im, 0, 0);
    gulls(g, t, S); ships.slice().reverse().forEach(function (s) { drawShip(g, s, S, t); });
    if (!front) { front = foreground(); const q = front.g; q.globalCompositeOperation = 'source-atop'; q.fillStyle = css([40, 14, 40], 0.34); q.fillRect(0, 0, W, front.H); }
    g.drawImage(front.c, 0, FQY - 34);
    PE.ham(g, W, H);
  }

  PE.Harbor = { draw: draw, sea: sea, title: title, scene: scene, water: water, W: W, H: H, HOR: HOR };
})();

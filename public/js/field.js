/* Escales — champs de mer : le dessin. PE.Field
   Le navire part en haut à droite et doit atteindre le cadre bleu à gauche, entre les obstacles.
   Deux champs : 'ice' (icebergs : chaque choc repousse le navire, quatre chocs = échec) et
   'sand' (hauts-fonds : un seul contact échoue le navire, arrêt net).
   La physique est dans /shared/field.js : le serveur rejoue les mêmes entrées (revue C2).
   Dessin en 640×400 : une unité de jeu vaut deux pixels. Les obstacles sont peints une fois, au départ. */
(function () {
  'use strict';
  const M = window.I18N.M;
  const PE = window.PE, F = window.FIELD, W = F.W, H = F.H, FIELD = F.FIELD, LIMIT = F.LIMIT, MAX_HITS = F.MAX_HITS, K = 2;
  const lum = PE.lum, css = PE.css;

  // contour irrégulier autour du polygone de collision (jamais en dedans)
  function outline(poly, cx, cy, k, rough, seed) {
    const out = [];
    poly.forEach(function (a, i) {
      const b = poly[(i + 1) % poly.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.5));
      for (let j = 0; j < n; j++) { const x = a[0] + (b[0] - a[0]) * j / n, y = a[1] + (b[1] - a[1]) * j / n, q = k + rough * PE.hash(i, j, seed); out.push([(cx + (x - cx) * q) * K, (cy + (y - cy) * q) * K]); }
    });
    return out;
  }
  function iceberg(g, b, seed) {
    const cx = b.cx * K, cy = b.cy * K, R = b.R * K, o = outline(b.poly, b.cx, b.cy, 1, 0.07, seed);
    [[1.5, 0.16], [1.34, 0.26], [1.18, 0.42]].forEach(function (q) { PE.path(g, outline(b.poly, b.cx, b.cy, q[0], 0.14, seed + 3), 'rgba(110,226,226,' + q[1] + ')'); });   // glace immergée
    PE.path(g, o.map(function (p) { return [p[0] + 5, p[1] + 6]; }), 'rgba(0,30,46,.38)');
    PE.path(g, o, '#dcebf4');
    // facettes autour d'une arête : claires vers le haut à gauche
    const px = cx + R * 0.10, py = cy + R * 0.12, n = o.length, ridge = [[px - R * 0.26, py - R * 0.10], [px, py], [px + R * 0.22, py - R * 0.16]];
    for (let i = 0; i < n; i++) {
      const a = o[i], c = o[(i + 1) % n], mx = (a[0] + c[0]) / 2 - cx, my = (a[1] + c[1]) / 2 - cy, l = Math.hypot(mx, my) || 1, k = 0.86 - (mx * 0.62 + my * 0.78) / l * 0.24 + (PE.hash(i >> 1, 4, seed) - 0.5) * 0.12;
      const q = ridge[mx < -R * 0.2 ? 0 : mx > R * 0.2 ? 2 : 1];
      PE.path(g, [a, c, q], css(PE.mix([112, 172, 206], [250, 253, 255], PE.clamp((k - 0.6) * 2.1, 0, 1))));
    }
    PE.path(g, ridge.concat([[px, py - R * 0.2]]), '#ffffff');
    PE.path(g, o.concat([o[0]]), null, 'rgba(255,255,255,.75)', 1.2);
    for (let i = 0; i < 4; i++) { const a = PE.hash(i, 1, seed) * 6.3, r = R * 0.7 * PE.hash(i, 2, seed); PE.line(g, px, py, px + Math.cos(a) * r, py + Math.sin(a) * r, 'rgba(70,150,190,.4)', 1); }
  }
  function sandbank(g, b, seed) {
    [[1.55, 0.14, [104, 212, 200]], [1.36, 0.28, [140, 218, 190]], [1.16, 0.5, [196, 216, 160]]].forEach(function (q) { PE.path(g, outline(b.poly, b.cx, b.cy, q[0], 0.16, seed + 3), css(q[2], q[1])); });
    const o = outline(b.poly, b.cx, b.cy, 1, 0.08, seed), cx = b.cx * K, cy = b.cy * K, R = b.R * K;
    PE.path(g, o, PE.rad(g, cx, cy, 0, R * 1.05, [[0, [240, 214, 152]], [0.6, [218, 184, 118]], [1, [164, 126, 78]]], cx - R * 0.25, cy - R * 0.3));
    g.save(); g.beginPath(); o.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.clip();
    for (let k = -R; k < R; k += 5) { g.strokeStyle = 'rgba(120,84,44,.22)'; g.lineWidth = 1.2; g.beginPath(); for (let x = -R; x <= R; x += 6) g.lineTo(cx + x, cy + k + Math.sin(x / 9 + k) * 2); g.stroke(); }
    for (let k = 0; k < 7; k++) { const x = cx + (PE.hash(k, 1, seed) - 0.5) * R * 1.3, y = cy + (PE.hash(k, 2, seed) - 0.5) * R * 1.3; PE.ball(g, x, y, 1.6 + PE.hash(k, 3, seed) * 2.6, k % 3 ? [112, 98, 84] : [92, 116, 66]); }
    g.restore();
    PE.path(g, o.concat([o[0]]), null, 'rgba(250,252,240,.7)', 1.6);
  }

  // La disposition du champ est tirée par le serveur (graine) : le client ne fait que la dessiner.
  function create(opts) {
    const st = F.create(opts);
    st.art = PE.layer(FIELD * K, H * K);
    st.bergs.forEach(function (b, i) { (st.kind === 'sand' ? sandbank : iceberg)(st.art.g, b, i * 17 + 5); });
    return st;
  }
  function update(st, inp, dt) { F.update(st, inp, dt); }

  function draw(g, st, time) {
    const fr = st.frame;
    PE.seaTop(g, W * K, H * K, time);
    if (st.kind === 'ice') { g.fillStyle = 'rgba(150,196,214,.16)'; g.fillRect(0, 0, FIELD * K, H * K); }
    PE.target(g, fr.x * K, fr.y * K, fr.w * K, fr.h * K, time);
    g.drawImage(st.art.c, 0, 0);
    PE.Ship.drawTop(g, st.x * K, st.y * K, st.a, { id: st.id, color: st.color, cond: st.cond, k: K, v: st.v });
    // voyants de coque : chocs encaissés, ou l'unique contact des hauts-fonds
    const n = st.kind === 'sand' ? 1 : MAX_HITS;
    PE.text(g, st.kind === 'sand' ? M('FOND') : M('CHOCS'), 12, 22, '#ffffff', '700 13px Georgia,serif', 'left', 'rgba(0,0,0,.7)');
    for (let i = 0; i < n; i++) { PE.ball(g, 74 + i * 18, 17, 7, PE.BRASS); PE.ball(g, 74 + i * 18, 17, 4.6, i < st.hits ? [226, 44, 28] : [70, 150, 84]); }
    if (st.flash > 0) { g.strokeStyle = 'rgba(230,50,30,.85)'; g.lineWidth = 8; g.strokeRect(4, 4, FIELD * K - 8, H * K - 8); }
    PE.hud(g, FIELD * K, { left: Math.max(0, 1 - st.t / LIMIT), speed: Math.min(1, Math.abs(st.v) / st.hu.vmax), helm: PE.clamp((st.rud || st.rudder || 0), -1, 1) });
    PE.ham(g, W * K, H * K);
  }

  PE.Field = { create: create, update: update, draw: draw, LIMIT: LIMIT, MAX_HITS: MAX_HITS, DT: F.DT, W: W, H: H, FIELD: FIELD, HULLS: F.HULLS, KINDS: F.KINDS, maskOf: F.maskOf, rleOf: F.rleOf };
})();

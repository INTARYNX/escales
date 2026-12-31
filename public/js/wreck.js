/* Escales — le naufrage : le navire pique de l'étrave, se dresse et glisse sous l'eau. PE.Wreck
   Scène sans enjeu, 640×400, rejouable depuis le bureau. t : secondes depuis le début. */
(function () {
  'use strict';
  const PE = window.PE, LEN = 17, K = 1.45;
  let tmp = null, under = null;
  const sm = PE.smooth;

  // hauteur de la houle à l'abscisse x, au premier plan
  function swell(x, t) { return Math.sin(x * 0.021 + t * 1.5) * 5 + Math.sin(x * 0.047 - t * 2.1) * 2.4; }

  function boat(g, x, y, t, k) {
    const a = Math.sin(t * 1.4 + k * 2) * 0.10;
    g.save(); g.translate(x, y); g.rotate(a);
    for (let i = 0; i < 4; i++) { PE.ball(g, -11 + i * 7, -8, 2.7, [232, 190, 152]); g.fillStyle = i % 2 ? '#e07a24' : '#d8a020'; g.fillRect(-13.5 + i * 7, -6, 5, 6); }
    PE.path(g, [[-19, -3], [19, -3], [14, 5], [-14, 5]], PE.lin(g, 0, -3, 0, 5, [[0, [236, 226, 204]], [1, [120, 104, 88]]]));
    g.fillStyle = '#b5301c'; g.fillRect(-18, -3, 36, 1.6);
    const o = Math.sin(t * 2.6 + k) * 6; PE.line(g, -4, -2, -12 + o, 8, '#c8a878', 1.5); PE.line(g, 7, -2, -1 + o, 8, '#c8a878', 1.5);
    g.restore();
  }

  // w : { model, color, bft, who, where }
  function draw(g, w, t, hour) {
    const H = PE.Harbor, W = H.W, HH = H.H, sc = H.scene('mer', hour), S = sc.S, sp = PE.Ship.side(w.model, w.color, 40, 0), storm = w.bft >= 7;
    const im = g.createImageData(W, HH); im.data.set(sc.data, 0); H.water(im, sc, t, [], storm ? 2.6 : 1.5); g.putImageData(im, 0, 0);
    if (storm) { g.fillStyle = 'rgba(10,16,28,.42)'; g.fillRect(0, 0, W, HH); }
    const flash = storm && (t % 5.3 < 0.12 || (t % 5.3 > 0.22 && t % 5.3 < 0.3));
    if (flash) { g.fillStyle = 'rgba(214,226,255,.34)'; g.fillRect(0, 0, W, H.HOR); }

    // le navire : il pique (angle), s'enfonce, puis glisse le long de son axe
    const tilt = 0.05 * sm(0, 2.5, t) + 0.30 * sm(2.5, 8, t) + 0.72 * sm(8, 11.5, t), roll = Math.sin(t * 1.3) * 0.035 * (1 - sm(5, 9, t));
    const down = 12 * sm(1, 6, t) + 24 * sm(5, 10, t), slide = (sp.w * K * 1.25) * Math.pow(sm(9.6, 14, t), 1.5), a = tilt + roll;
    const WL = 292, cx = 330, cy = WL - 4 + down + swell(cx, t) * 0.7, night = Math.max(S.night, storm ? 0.7 : 0.25);
    const alive = 1 - sm(13.2, 14.2, t);
    if (!tmp) { tmp = PE.layer(W, HH); under = PE.layer(W, HH); }
    if (alive > 0) {
      const q = tmp.g; q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, W, HH);
      q.save(); q.translate(cx + Math.cos(a) * slide, cy + Math.sin(a) * slide); q.rotate(a); q.scale(K, K); q.drawImage(sp.c, -sp.w / 2, -sp.wl);
      q.globalCompositeOperation = 'source-atop'; const am = S.amb, dk = storm ? 0.62 : 0.85; q.globalCompositeOperation = 'multiply'; q.fillStyle = PE.css([am[0] * 255 * dk, am[1] * 255 * dk, am[2] * 275 * dk]); q.fillRect(-sp.w / 2, -sp.wl, sp.w, sp.h);
      q.globalCompositeOperation = 'destination-in'; q.drawImage(sp.c, -sp.w / 2, -sp.wl); q.globalCompositeOperation = 'source-over';
      const lit = t < 6.5 ? 1 : t < 8.2 ? (PE.hash(Math.floor(t * 11), 3, 5) < 0.5 ? 1 : 0.1) : 0;      // les feux vacillent, puis plus rien
      if (lit) { q.globalAlpha = night * lit; q.drawImage(sp.lights, -sp.w / 2, -sp.wl); q.globalAlpha = 1; }
      q.restore();
      // sous l'eau : une ombre bleutée, puis plus rien
      const u = under.g; u.globalCompositeOperation = 'source-over'; u.clearRect(0, 0, W, HH); u.drawImage(tmp.c, 0, 0); u.globalCompositeOperation = 'source-atop'; u.fillStyle = 'rgba(8,48,72,.8)'; u.fillRect(0, 0, W, HH);
      const sea = function (c, above) { c.beginPath(); c.moveTo(0, above ? 0 : HH); for (let x = 0; x <= W; x += 8) c.lineTo(x, WL + swell(x, t)); c.lineTo(W, above ? 0 : HH); c.closePath(); };
      g.save(); sea(g, false); g.clip(); g.beginPath(); g.rect(0, WL - 10, W, 62); g.clip(); g.globalAlpha = 0.3; g.drawImage(under.c, 0, 0); g.restore();
      // fumée noire, et la chaudière qui éclate quand l'eau l'atteint
      const fx = cx + Math.cos(a) * (sp.funnel - sp.w / 2) * K + Math.sin(a) * (sp.wl - sp.stack) * K, fy = cy + Math.sin(a) * (sp.funnel - sp.w / 2) * K - Math.cos(a) * (sp.wl - sp.stack) * K, smoke = 1 - sm(9, 11, t);
      if (smoke > 0) for (let k = 0; k < 16; k++) { const p = (t * 0.22 + k / 16) % 1, r = 5 + p * 30; g.fillStyle = 'rgba(' + (24 + p * 40 | 0) + ',' + (24 + p * 40 | 0) + ',' + (30 + p * 42 | 0) + ',' + (0.42 * (1 - p) * smoke).toFixed(3) + ')'; g.beginPath(); g.arc(fx - p * 120 + Math.sin(k * 5 + t) * 5, fy - p * 92, r, 0, 7); g.fill(); }
      g.save(); sea(g, true); g.clip(); g.drawImage(tmp.c, 0, 0); g.restore();
      const b = t - 8.4; if (b > 0 && b < 0.9) { const r = 14 + b * 70; g.fillStyle = PE.rad(g, fx, Math.min(fy, WL), 0, r, [[0, [255, 246, 200], 0.95 * (1 - b / 0.9)], [0.4, [250, 150, 40], 0.7 * (1 - b / 0.9)], [1, [120, 30, 10], 0]]); g.beginPath(); g.arc(fx, Math.min(fy, WL), r, 0, 7); g.fill(); }
      // écume là où la coque entre dans l'eau
      const half = sp.w * K / 2 * Math.max(0.28, Math.cos(tilt)) * (1 - sm(11, 14, t) * 0.6), mx = cx + Math.cos(a) * slide * 0.15;
      for (let k = 0; k < 60; k++) { const x = mx + (PE.hash(k, 1, 7) * 2 - 1) * half, e = (t * (0.7 + PE.hash(k, 2, 7)) + PE.hash(k, 3, 7)) % 1; g.fillStyle = 'rgba(232,244,248,' + (0.75 * (1 - e)).toFixed(3) + ')'; g.fillRect(x, WL + swell(x, t) + 1 - e * (3 + 16 * sm(7, 12, t)), 2 + PE.hash(k, 4, 7) * 8, 1.6); }
    }
    // après : bouillons, puis des débris qui dansent
    const boil = sm(11.5, 13.6, t) * (1 - sm(15.5, 19, t));
    if (boil > 0) for (let k = 0; k < 90; k++) { const e = (t * 0.9 + PE.hash(k, 1, 9)) % 1, an = PE.hash(k, 2, 9) * 6.283, r = e * 84; g.fillStyle = 'rgba(226,242,248,' + (0.7 * boil * (1 - e)).toFixed(3) + ')'; g.beginPath(); g.ellipse(cx + 30 + Math.cos(an) * r, WL + 8 + Math.sin(an) * r * 0.26, 1.5 + PE.hash(k, 3, 9) * 5, 1.5, 0, 0, 7); g.fill(); }
    const deb = sm(10, 12.5, t);
    if (deb > 0) for (let k = 0; k < 9; k++) { const x = cx + 26 + (PE.hash(k, 1, 13) * 2 - 1) * (40 + 90 * deb), y = WL + 6 + PE.hash(k, 2, 13) * 34 + swell(x, t) * 0.8; g.save(); g.globalAlpha = deb; g.translate(x, y); g.rotate(Math.sin(t * 1.2 + k) * 0.22); g.fillStyle = PE.css(PE.lum(k % 3 ? [150, 104, 60] : PE.hex(w.color || '#e4572e'), 0.8)); g.fillRect(-7, -5, 14, 7); g.fillStyle = 'rgba(255,240,210,.35)'; g.fillRect(-7, -5, 14, 1.5); g.restore(); }
    // les canots s'éloignent à la rame
    [[0, 3.2, 214, 318], [1, 4.6, 268, 338]].forEach(function (q) { const e = t - q[1]; if (e < 0) return; const x = q[2] - e * 8.5, y = q[3] + swell(q[2], t) * 0.9; g.save(); g.globalAlpha = Math.min(1, e * 2); boat(g, x, y, t, q[0]); g.restore(); });
    if (storm) { g.strokeStyle = 'rgba(200,216,236,.28)'; g.lineWidth = 1; g.beginPath(); for (let k = 0; k < 120; k++) { const x = (PE.hash(k, 1, 21) * 760 + t * 90) % 760 - 60, y = (PE.hash(k, 2, 21) * HH + t * (420 + PE.hash(k, 3, 21) * 160)) % HH; g.moveTo(x, y); g.lineTo(x - 4, y + 15); } g.stroke(); }
    const end = sm(14.2, 15.6, t);
    if (end > 0) { g.globalAlpha = end; PE.text(g, w.who || '', W / 2, 64, '#ffe9b8', '700 26px Georgia,serif', 'center', 'rgba(0,0,0,.85)'); PE.text(g, w.where || '', W / 2, 90, '#f4f0e2', 'italic 16px Georgia,serif', 'center', 'rgba(0,0,0,.85)'); g.globalAlpha = 1; }
    PE.ham(g, W, HH);
  }
  PE.Wreck = { draw: draw, LEN: LEN };
})();

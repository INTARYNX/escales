/* Escales — les navires, en volumes éclairés : profil pour le port et la mer, dessus pour la carte et les manœuvres.
   Quatre modèles et quatre paliers d'état (neuf, usé, rouillé, délabré) ; la rouille est semée par un générateur fixe. */
(function () {
  'use strict';
  const PE = window.PE, lum = PE.lum, css = PE.css, lin = PE.lin, mix = PE.mix;
  const HULL = [44, 50, 62], RED = [168, 44, 34], WHITE = [236, 234, 224], RUST = [142, 72, 34], BUFF = [204, 170, 112], DECK = [122, 74, 48];
  const LEVELS = ['neuf', 'usé', 'rouillé', 'délabré'];
  function level(cond) { const c = cond == null ? 100 : cond; return c >= 85 ? 0 : c >= 55 ? 1 : c >= 30 ? 2 : 3; }
  function byClass(cls) { return cls === 1 ? 'caboteur' : cls === 2 ? 'cargo' : 'grand'; }

  // unités : pixels de l'écran 640×400. fb : franc-bord ; house : [x, largeur, ponts] ; masts : [x, hauteur, sens des cornes]
  const MODELS = {
    caboteur: { W: 148, fb: 17, rake: 12, house: [10, 34, 2], funnel: [20, 10, 14], masts: [[78, 40, 1]], hatches: [[52, 20], [92, 24]], len: 13, hw: 2.5 },
    cargo: { W: 190, fb: 19, rake: 15, house: [78, 36, 2], funnel: [88, 12, 17], masts: [[50, 46, -1], [132, 46, 1]], hatches: [[18, 26], [56, 18], [118, 10], [140, 28]], len: 17, hw: 3 },
    grand: { W: 228, fb: 22, rake: 17, house: [12, 50, 3], funnel: [24, 14, 18], masts: [[90, 50, 1], [150, 50, -1]], hatches: [[70, 16], [98, 40], [158, 34]], len: 21, hw: 3.5 },
    conteneur: { W: 244, fb: 22, rake: 18, house: [16, 40, 4], funnel: [22, 14, 16], masts: [[222, 22, 0]], boxes: [[64, 6], [4, 4, 5, 3, 4, 3]], len: 25, hw: 4 },
  };
  const UP = 74;                         // hauteur réservée au-dessus de la flottaison
  function modelOf(id) { return MODELS[id] ? id : (typeof id === 'number' ? byClass(id) : 'cargo'); }

  const cache = {};
  function side(id, color, cond, variant) {
    id = modelOf(id);
    const lvl = level(cond), key = [id, color, lvl, variant || 0].join('|');
    if (cache[key]) return cache[key];
    const m = MODELS[id], W = m.W + 8, wl = UP, S = PE.layer(W, wl + 5), L = PE.layer(W, wl + 5), g = S.g, l = L.g;
    const rnd = PE.rng(((variant || 0) + 3) * 7919 + lvl * 31 + m.W), acc = PE.hex(color || '#e4572e');
    const deck = wl - m.fb, x0 = 4, x1 = x0 + m.W;
    const worn = function (c) { return mix(c, [150, 128, 104], lvl * 0.09); };

    // --- mâts de charge et cornes (derrière la superstructure)
    m.masts.forEach(function (k) {
      const x = x0 + k[0], top = deck - k[1];
      PE.cyl(g, x - 1.5, top, 3.5, k[1], worn(BUFF));
      if (k[2]) {
        [k[2], -k[2] * 0.75].forEach(function (d) {
          PE.line(g, x, deck - 8, x + d * 26, top + 12, css(lum(BUFF, 0.7)), 2.4);
          PE.line(g, x - 0.5, deck - 8.6, x + d * 26 - 0.5, top + 11.4, css(lum(BUFF, 1.15)), 0.9);
          PE.line(g, x, top + 2, x + d * 26, top + 12, 'rgba(20,22,28,.7)', 0.7);
          PE.line(g, x + d * 26, top + 12, x + d * 26, top + 26, 'rgba(20,22,28,.7)', 0.7);
        });
        g.fillStyle = css(lum(BUFF, 0.8)); g.fillRect(x - 5, top + 9, 11, 2.5);
      }
      PE.line(g, x, top + 1, x - 14, deck, 'rgba(30,30,36,.45)', 0.6); PE.line(g, x, top + 1, x + 14, deck, 'rgba(30,30,36,.45)', 0.6);
      l.fillStyle = '#ffe9a8'; l.fillRect(x - 1, top - 1, 2, 2);
    });
    // --- panneaux de cale bâchés
    (m.hatches || []).forEach(function (h) {
      g.fillStyle = lin(g, 0, deck - 6, 0, deck, [[0, lum(DECK, 1.5)], [0.3, DECK], [1, lum(DECK, 0.45)]]);
      g.fillRect(x0 + h[0], deck - 6, h[1], 6);
    });
    // --- conteneurs
    if (m.boxes) {
      const cols = [acc, [176, 62, 44], [44, 98, 132], [196, 142, 54], [70, 110, 78], [206, 202, 190], [112, 66, 50]];
      m.boxes[1].forEach(function (n, i) {
        for (let j = 0; j < n; j++) {
          const x = x0 + m.boxes[0][0] + i * 25, y = deck - (j + 1) * 9.5, c = worn(cols[Math.floor(rnd() * cols.length)]);
          g.fillStyle = lin(g, 0, y, 0, y + 9.5, [[0, lum(c, 1.35)], [0.15, c], [1, lum(c, 0.62)]]); g.fillRect(x, y, 24, 9);
          for (let r = 2; r < 24; r += 2.4) { g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x + r, y + 1.2, 1, 7); }
          g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x + 23.4, y, 0.8, 9.4);
          if (lvl > 1 && rnd() < 0.5) { g.fillStyle = css(RUST, 0.6); g.fillRect(x + rnd() * 16, y + 2, 5, 6); }
        }
      });
    }
    // --- superstructure : ponts en retrait, vitres, passerelle
    const h = m.house, dh = 9, hx = x0 + h[0], wh = worn(WHITE);
    for (let d = 0; d < h[2]; d++) {
      const y = deck - (d + 1) * dh, in0 = d * 2.5, w = h[1] - in0 * 2, x = hx + in0, top = d === h[2] - 1;
      g.fillStyle = lin(g, x, 0, x + w, 0, [[0, lum(wh, 1.06)], [0.7, lum(wh, 0.95)], [0.8, lum(wh, 0.72)], [1, lum(wh, 0.6)]]);
      g.fillRect(x, y, w, dh);
      g.fillStyle = 'rgba(40,48,66,.35)'; g.fillRect(x, y + 1.4, w, 1.4);
      g.fillStyle = css(lum(wh, 1.1)); g.fillRect(x - 2, y, w + 4, 1.4);
      if (top) {
        g.fillStyle = lin(g, 0, y + 3, 0, y + 7, [[0, [24, 34, 50]], [0.5, [70, 110, 140]], [1, [30, 40, 56]]]); g.fillRect(x + 2, y + 3, w - 4, 3.6);
        for (let q = x + 6; q < x + w - 3; q += 5) { g.fillStyle = css(wh); g.fillRect(q, y + 3, 1, 3.6); }
        l.fillStyle = 'rgba(255,214,130,.75)'; l.fillRect(x + 2, y + 3, w - 4, 3.6);
        g.fillStyle = css(lum(wh, 0.85)); g.fillRect(x - 5, y + dh - 1.6, w + 10, 1.6);
      } else for (let q = x + 4; q < x + w - 4; q += 5.5) {
        g.fillStyle = '#26303e'; g.fillRect(q, y + 4, 2.4, 2.6);
        if (rnd() < 0.6) { l.fillStyle = 'rgba(255,220,140,.95)'; l.fillRect(q, y + 4, 2.4, 2.6); }
      }
    }
    // --- cheminée à la couleur de la compagnie
    const f = m.funnel, roof = deck - h[2] * dh, fx = x0 + f[0];
    PE.cyl(g, fx, roof - f[2], f[1], f[2], acc);
    PE.cyl(g, fx - 0.5, roof - f[2] - 1, f[1] + 1, 4.5, [34, 34, 40]);
    PE.cyl(g, fx, roof - f[2] + 7, f[1], 2.4, WHITE);
    PE.line(g, hx + h[1] - 9, roof, hx + h[1] - 9, roof - 13, css([200, 200, 196]), 1.4);
    PE.line(g, hx + h[1] - 13, roof - 9, hx + h[1] - 5, roof - 9, css([200, 200, 196]), 1);
    // --- coque : tonture, étrave élancée, voûte arrière
    g.save();
    g.beginPath();
    g.moveTo(x0 + 1, deck - 3); g.quadraticCurveTo(x0 + m.W * 0.45, deck + 3, x1 - 20, deck - 5); g.lineTo(x1, deck - 9);
    g.quadraticCurveTo(x1 - m.rake * 0.4, wl - 7, x1 - m.rake, wl + 4); g.lineTo(x0 + 9, wl + 4); g.quadraticCurveTo(x0 + 2, wl - 4, x0 + 1, deck - 3);
    g.closePath(); g.clip();
    const hc = worn(HULL);
    g.fillStyle = lin(g, 0, deck - 6, 0, wl, [[0, lum(hc, 1.7)], [0.25, lum(hc, 1.25)], [0.7, hc], [1, lum(hc, 0.55)]]); g.fillRect(0, 0, W, wl + 5);
    g.fillStyle = lin(g, x1 - 46, 0, x1, 0, [[0, [255, 255, 255], 0], [0.55, [200, 220, 240], 0.22], [1, [0, 0, 0], 0.35]]); g.fillRect(x1 - 46, 0, 50, wl + 5);
    for (let x = x0 + 14; x < x1; x += 13) { g.fillStyle = 'rgba(0,0,0,.20)'; g.fillRect(x, 0, 0.8, wl); g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(x + 0.8, 0, 0.8, wl); }
    g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, deck + m.fb * 0.45, W, 0.8);
    // rouille : plaques et coulures
    for (let i = 0; i < [0, 9, 24, 52][lvl]; i++) {
      const x = x0 + 8 + rnd() * (m.W - 20), y = deck + rnd() * 6, len = 3 + rnd() * (4 + lvl * 4), w = 1 + rnd() * (1 + lvl * 1.6);
      g.fillStyle = lin(g, 0, y, 0, y + len, [[0, RUST, 0.85], [1, RUST, 0]]); g.fillRect(x, y, w, len);
    }
    g.fillStyle = lin(g, 0, wl - 5, 0, wl + 4, [[0, lum(RED, 1.25)], [0.5, RED], [1, lum(RED, 0.5)]]); g.fillRect(0, wl - 4.5, W, 9);
    g.fillStyle = css(lum(worn(WHITE), 0.95), 0.9); g.fillRect(0, wl - 5.6, W, 1.2);
    g.restore();
    // lisse blanche, écubier, nom
    g.strokeStyle = css(lum(worn(WHITE), lvl > 2 ? 0.7 : 1)); g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(x0 + 1, deck - 3); g.quadraticCurveTo(x0 + m.W * 0.45, deck + 3, x1 - 20, deck - 5); g.lineTo(x1, deck - 9); g.stroke();
    PE.ball(g, x1 - 17, deck + 3, 1.8, [70, 74, 84]);
    for (let x = x0 + 14; x < x0 + m.W * 0.36; x += 7) { g.fillStyle = '#12161e'; g.beginPath(); g.arc(x, deck + 5, 1.1, 0, 7); g.fill(); if (rnd() < 0.5) { l.fillStyle = '#ffd98a'; l.fillRect(x - 1, deck + 4, 2, 2); } }
    // garde-corps et pavillon
    g.strokeStyle = 'rgba(240,240,232,.55)'; g.lineWidth = 0.6; g.strokeRect(x1 - 30, deck - 10, 24, 3);
    PE.line(g, x0 + 3, deck - 3, x0 + 1, deck - 19, '#d8d4c4', 1);
    PE.path(g, [[x0 + 1, deck - 19], [x0 + 12, deck - 17], [x0 + 11, deck - 11], [x0 + 1.5, deck - 13]], lin(g, x0, 0, x0 + 12, 0, [[0, lum(acc, 0.8)], [0.5, lum(acc, 1.2)], [1, lum(acc, 0.7)]]));
    const sp = { c: S.c, lights: L.c, data: g.getImageData(0, 0, W, wl + 5).data, w: W, h: wl + 5, wl: wl, id: id, lvl: lvl, funnel: fx + f[1] / 2, stack: roof - f[2] };
    cache[key] = sp;
    return sp;
  }

  // ---------- vue de dessus, étrave vers le haut. len et hw en unités de jeu, k : pixels par unité
  const topCache = {};
  function top(id, color, cond, k) {
    id = modelOf(id);
    const lvl = level(cond), key = [id, color, lvl, k].join('|');
    if (topCache[key]) return topCache[key];
    const m = MODELS[id], w = m.hw * 2 * k, len = m.len * k, S = PE.layer(Math.ceil(w) + 8, Math.ceil(len) + 8), g = S.g, acc = PE.hex(color || '#e4572e');
    const cx = S.W / 2, y0 = 4, y1 = y0 + len, a = w / 2;
    const shape = function (q) {
      g.beginPath(); g.moveTo(cx, y0 + q); g.quadraticCurveTo(cx + a - q, y0 + len * 0.12, cx + a - q, y0 + len * 0.28); g.lineTo(cx + a - q, y1 - 5);
      g.quadraticCurveTo(cx + a - q, y1 - q, cx, y1 - q); g.quadraticCurveTo(cx - a + q, y1 - q, cx - a + q, y1 - 5); g.lineTo(cx - a + q, y0 + len * 0.28);
      g.quadraticCurveTo(cx - a + q, y0 + len * 0.12, cx, y0 + q); g.closePath();
    };
    shape(0); g.fillStyle = css(HULL); g.fill();
    shape(0.7); g.fillStyle = '#e8e4d6'; g.fill();
    shape(1.6); g.save(); g.clip();
    const dc = mix([134, 84, 58], RUST, lvl * 0.2);
    g.fillStyle = lin(g, cx - a, 0, cx + a, 0, [[0, lum(dc, 1.25)], [0.6, dc], [1, lum(dc, 0.55)]]); g.fillRect(0, 0, S.W, S.H);
    const block = function (s0, s1, r, c) {
      const y = y0 + len * s0, h = len * (s1 - s0), x = cx - a * r;
      g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(x + 1.5, y + 1.5, a * 2 * r, h);
      g.fillStyle = lin(g, x, 0, x + a * 2 * r, 0, [[0, lum(c, 1.2)], [0.6, c], [1, lum(c, 0.6)]]); g.fillRect(x, y, a * 2 * r, h);
    };
    const hatch = [186, 160, 112];
    if (id === 'conteneur') {
      const cols = [acc, [176, 62, 44], [44, 98, 132], [196, 142, 54], [206, 202, 190], [70, 110, 78]];
      for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
        const c = cols[Math.floor(PE.hash(i, j, 9) * cols.length)], x = cx - a * 0.78 + j * a * 0.8, y = y0 + len * (0.15 + i * 0.095);
        g.fillStyle = lin(g, x, 0, x + a * 0.76, 0, [[0, lum(c, 1.25)], [1, lum(c, 0.7)]]); g.fillRect(x, y, a * 0.76, len * 0.085);
      }
      block(0.76, 0.9, 0.82, WHITE);
    } else if (id === 'cargo') { block(0.2, 0.32, 0.55, hatch); block(0.35, 0.45, 0.55, hatch); block(0.5, 0.68, 0.8, WHITE); block(0.74, 0.88, 0.55, hatch); }
    else if (id === 'grand') { block(0.18, 0.32, 0.6, hatch); block(0.36, 0.48, 0.6, hatch); block(0.52, 0.64, 0.6, hatch); block(0.7, 0.9, 0.84, WHITE); }
    else { block(0.22, 0.38, 0.55, hatch); block(0.42, 0.58, 0.55, hatch); block(0.66, 0.86, 0.78, WHITE); }
    PE.ball(g, cx, y0 + len * (id === 'cargo' ? 0.62 : 0.82), Math.max(1.6, a * 0.3), acc);
    g.restore();
    topCache[key] = S.c;
    return S.c;
  }
  // dessine la vue de dessus au point (x, y), cap a (0 : vers le haut), v : vitesse signée pour le sillage
  function drawTop(g, x, y, a, o) {
    const sp = top(o.id, o.color, o.cond, o.k), len = sp.height, s = o.size || 1;
    g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s);
    const v = Math.abs(o.v || 0);
    if (v > 1) {
      const q = Math.min(1, v / 14), back = (o.v > 0 ? 1 : -1) * len / 2, wk = back + (o.v > 0 ? 1 : -1) * (18 + 40 * q), sw = sp.width / 2;
      const w = g.createLinearGradient(0, back, 0, wk);
      w.addColorStop(0, 'rgba(236,250,250,' + (0.75 * q).toFixed(3) + ')'); w.addColorStop(1, 'rgba(200,240,244,0)');
      g.fillStyle = w; g.beginPath(); g.moveTo(-sw * 0.5, back * 0.92); g.lineTo(sw * 0.5, back * 0.92); g.lineTo(sw * 1.7, wk); g.lineTo(-sw * 1.7, wk); g.closePath(); g.fill();
    }
    g.restore();
    // ombre portée, toujours du même côté
    g.save(); g.translate(x + 3 * s, y + 4 * s); g.rotate(a); g.scale(s, s); g.fillStyle = 'rgba(0,20,30,.32)';
    g.beginPath(); g.ellipse(0, 0, sp.width / 2 - 3, len / 2 - 3, 0, 0, 7); g.fill(); g.restore();
    g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s); g.drawImage(sp, -sp.width / 2, -len / 2); g.restore();
  }

  // portrait du courtier : le navire à flot, tous les modèles à la même échelle
  const PW = 256, PH = 104, PWL = 82, portraits = {};
  function portrait(canvas, id, color, cond) {
    const key = [modelOf(id), color, level(cond)].join('|');
    if (!portraits[key]) {
      const L = PE.layer(PW, PH), g = L.g, sp = side(id, color, cond, 0), x = Math.round((PW - sp.w) / 2), y = PWL - sp.wl;
      g.fillStyle = lin(g, 0, 0, 0, 72, [[0, [84, 148, 206]], [0.7, [168, 206, 226]], [1, [236, 224, 196]]]); g.fillRect(0, 0, PW, 72);
      for (let k = 0; k < 9; k++) { g.fillStyle = 'rgba(255,250,236,' + (0.16 + PE.hash(k, 3, 11) * 0.22) + ')'; g.fillRect(PE.hash(k, 1, 11) * PW - 40, 14 + PE.hash(k, 2, 11) * 46, 50 + PE.hash(k, 4, 11) * 90, 1.2); }
      g.fillStyle = lin(g, 0, 72, 0, PH, [[0, [96, 150, 176]], [1, [22, 66, 104]]]); g.fillRect(0, 72, PW, PH - 72);
      g.save(); g.beginPath(); g.rect(0, PWL, PW, PH - PWL); g.clip(); g.globalAlpha = 0.34; g.translate(x, PWL); g.scale(1, -0.6); g.drawImage(sp.c, 0, -sp.wl); g.restore();   // reflet
      g.drawImage(sp.c, 0, 0, sp.w, sp.wl, x, y, sp.w, sp.wl);
      for (let k = 0; k < 70; k++) { const yy = 74 + PE.hash(k, 2, 12) * (PH - 74); if (yy < PWL + 1) continue; g.fillStyle = PE.hash(k, 3, 12) < 0.5 ? 'rgba(214,236,240,.34)' : 'rgba(8,34,62,.32)'; g.fillRect(PE.hash(k, 1, 12) * PW, yy, 4 + PE.hash(k, 4, 12) * 16, 1); }
      g.fillStyle = 'rgba(236,246,246,.6)'; g.fillRect(x + 6, PWL, sp.w - 14, 1);
      PE.grain(L, 5, 9); PE.ham(g, PW, PH); portraits[key] = L.c;
    }
    canvas.getContext('2d').drawImage(portraits[key], 0, 0);
  }
  PE.Ship = { portrait: portrait, side: side, top: top, drawTop: drawTop, level: level, LEVELS: LEVELS, MODELS: MODELS };
})();

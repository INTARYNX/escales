/* Escales — manœuvre de port (pilotage à la barre) : PE.Pilot
   mode 'in'  : accoster — amener le navire dans la zone bleue, face à la flèche, à l'arrêt.
   mode 'out' : sortir — quitter le poste et franchir la fenêtre bleue du chenal (marche arrière permise).
   La physique est dans /shared/pilot.js : le serveur rejoue les mêmes entrées (revue C2).
   Le plan du port vient de là aussi : le serveur et le client ont donc la même carte.
   Dessin en 640×400 : une unité de jeu vaut deux pixels. Le port est peint une fois, puis gardé. */
(function () {
  'use strict';
  const PE = window.PE, P = window.PILOT, W = P.W, H = P.H, LIMIT = P.LIMIT, HUD = 258, K = 2;
  const lum = PE.lum, css = PE.css, lin = PE.lin;

  function create(mode, opts) { return P.create(mode, opts); }
  function update(st, inp, dt) { P.update(st, inp, dt); }

  // sol des quais : béton, margelle claire, mur et ombre du côté de l'eau
  function ground(g, plan) {
    const w = HUD * K, h = H * K, m = plan.mask, im = g.createImageData(w, h), d = im.data, n = PE.tile();
    const at = function (x, y) { x >>= 1; y >>= 1; return x < 0 || y < 0 || x >= HUD || y >= H ? 1 : m[y * W + x]; };
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      if (at(x, y)) {
        let k = 0.96 + n[((y * 2) & 255) * PE.TILE + ((x * 2) & 255)] * 0.07 + (PE.hash(x, y, 3) - 0.5) * 0.08 + (PE.noise2(x / 60, y / 60, plan.seed & 255) - 0.5) * 0.18;
        if (!at(x - 3, y) || !at(x, y - 3)) k = 1.28; else if (!at(x + 3, y) || !at(x, y + 3)) k = 1.12;
        if ((x % 40) === 0 || (y % 40) === 0) k *= 0.88;
        d[i] = 174 * k; d[i + 1] = 166 * k; d[i + 2] = 148 * k; d[i + 3] = 255;
      } else {
        const wall = at(x, y - 1) || at(x, y - 3) || at(x, y - 5), sh = at(x - 5, y - 5) || at(x - 9, y - 9);
        if (wall) { const k = at(x, y - 2) ? 0.62 : 0.4; d[i] = 122 * k; d[i + 1] = 108 * k; d[i + 2] = 92 * k; d[i + 3] = 255; }
        else if (sh) { d[i + 2] = 24; d[i + 1] = 14; d[i + 3] = 95; }
      }
    }
    g.putImageData(im, 0, 0);
  }
  const shadow = function (g, x, y, w, h, z) { g.fillStyle = 'rgba(14,16,30,.38)'; PE.path(g, [[x + w, y], [x + w + z, y + z], [x + w + z, y + h + z], [x + z, y + h + z], [x, y + h], [x + w, y + h]], 'rgba(14,16,30,.38)'); };
  // hangar : toit à deux pans et tôle ondulée
  function shed(g, x, y, w, h, c) {
    shadow(g, x, y, w, h, 6);
    const hz = w >= h;
    g.fillStyle = hz ? lin(g, 0, y, 0, y + h, [[0, lum(c, 1.3)], [0.48, lum(c, 1.05)], [0.52, lum(c, 0.72)], [1, lum(c, 0.5)]]) : lin(g, x, 0, x + w, 0, [[0, lum(c, 1.3)], [0.48, lum(c, 1.05)], [0.52, lum(c, 0.72)], [1, lum(c, 0.5)]]);
    g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(0,0,0,.13)';
    if (hz) for (let i = 3; i < w; i += 4) g.fillRect(x + i, y, 1, h); else for (let i = 3; i < h; i += 4) g.fillRect(x, y + i, w, 1);
    g.fillStyle = 'rgba(190,226,240,.65)';
    if (hz) for (let i = 8; i < w - 8; i += 16) g.fillRect(x + i, y + h * 0.2, 6, Math.max(2, h * 0.16)); else for (let i = 8; i < h - 8; i += 16) g.fillRect(x + w * 0.2, y + i, Math.max(2, w * 0.16), 6);
  }
  // immeuble : terrasse, acrotère, machinerie
  function flat(g, x, y, w, h, c, rnd) {
    shadow(g, x, y, w, h, 9);
    g.fillStyle = css(lum(c, 1.08)); g.fillRect(x, y, w, h);
    g.fillStyle = lin(g, x, y, x + w, y + h, [[0, lum(c, 0.86)], [1, lum(c, 0.68)]]); g.fillRect(x + 2, y + 2, w - 4, h - 4);
    for (let k = 0; k < 2 && w > 16 && h > 12; k++) { const a = x + 4 + rnd() * (w - 15), b = y + 3 + rnd() * Math.max(1, h - 11); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(a + 1.5, b + 1.5, 7, 5); g.fillStyle = css(lum([206, 208, 204], 0.8 + rnd() * 0.3)); g.fillRect(a, b, 7, 5); }
  }
  function boxes(g, x, y, nx, ny, rnd) {
    const C = [[186, 66, 46], [48, 104, 142], [202, 148, 58], [72, 118, 82], [208, 204, 192], [118, 66, 48]];
    shadow(g, x, y, nx * 11 - 1, ny * 5 - 1, 4);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const c = C[Math.floor(rnd() * C.length)]; g.fillStyle = lin(g, 0, y + j * 5, 0, y + j * 5 + 4, [[0, lum(c, 1.25)], [1, lum(c, 0.7)]]); g.fillRect(x + i * 11, y + j * 5, 10, 4); g.fillStyle = 'rgba(0,0,0,.18)'; for (let k = 2; k < 10; k += 2) g.fillRect(x + i * 11 + k, y + j * 5, 0.7, 4); }
  }
  function tree(g, x, y, r) { g.fillStyle = 'rgba(14,16,30,.35)'; g.beginPath(); g.arc(x + 3, y + 3, r, 0, 7); g.fill(); PE.ball(g, x, y, r, [74, 122, 60]); PE.ball(g, x - r * 0.3, y - r * 0.3, r * 0.5, [104, 152, 74]); }
  // grue portique vue de dessus, flèche au-dessus de l'eau (dx, dy)
  function crane(g, x, y, dx, dy) {
    const c = [216, 128, 40];
    g.save(); g.translate(x, y); g.rotate(Math.atan2(dy, dx));
    g.fillStyle = 'rgba(14,16,30,.32)'; g.fillRect(-10, 4, 46, 5);
    g.fillStyle = css(lum(c, 0.6)); g.fillRect(-7, -9, 3, 18); g.fillRect(6, -9, 3, 18);
    g.fillStyle = lin(g, 0, -3, 0, 3, [[0, lum(c, 1.3)], [1, lum(c, 0.7)]]); g.fillRect(-14, -2.5, 46, 5);
    g.fillStyle = 'rgba(0,0,0,.3)'; for (let k = -12; k < 30; k += 4) g.fillRect(k, -1, 2, 2);
    g.fillStyle = '#e8e4d6'; g.fillRect(-3, -4, 8, 8); g.fillStyle = '#28323e'; g.fillRect(18, -3.5, 5, 7);
    g.restore();
  }

  const cache = {};
  function scenery(plan) {
    if (cache[plan.id]) return cache[plan.id];
    const L = PE.layer(HUD * K, H * K), g = L.g, rnd = PE.rng(plan.seed ^ 0x5bd1), ships = [];
    const on = function (x, y, w, h) { for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) { const a = Math.round(x + w * i / 4), b = Math.round(y + h * j / 4); if (a < 0 || b < 0 || a >= HUD || b >= H || !plan.mask[b * W + a]) return false; } return true; };
    const ROOF = [[196, 92, 60], [150, 158, 166], [214, 206, 186], [96, 128, 132]], used = [];
    const put = function (x, y, w, h, kind) {   // en unités de jeu ; rien ne se chevauche
      if (w < 4 || h < 3 || !on(x - 1, y - 1, w + 3, h + 3)) return false;
      for (let i = 0; i < used.length; i++) { const u = used[i]; if (x < u[0] + u[2] + 2 && u[0] < x + w + 2 && y < u[1] + u[3] + 2 && u[1] < y + h + 2) return false; }
      used.push([x, y, w, h]);
      if (kind === 'boxes') boxes(g, x * K, y * K, Math.max(1, Math.floor(w * K / 11)), Math.max(1, Math.floor(h * K / 5)), rnd);
      else if (kind === 'flat') flat(g, x * K, y * K, w * K, h * K, lum([204, 192, 168], 0.85 + rnd() * 0.3), rnd);
      else shed(g, x * K, y * K, w * K, h * K, ROOF[Math.floor(rnd() * ROOF.length)]);
      return true;
    };
    ground(g, plan);
    for (let i = 0; i < 260; i++) {
      const big = i < 130, w = (big ? 14 : 6) + Math.floor(rnd() * (big ? 16 : 8)), h = (big ? 9 : 5) + Math.floor(rnd() * (big ? 12 : 6)), v = rnd() < 0.4, r = rnd();
      put(2 + Math.floor(rnd() * (HUD - 6)), 1 + Math.floor(rnd() * (H - 4)), v ? h : w, v ? w : h, r < 0.4 ? 'shed' : r < 0.7 ? 'flat' : 'boxes');
    }
    for (let i = 0; i < 90; i++) { const x = 3 + rnd() * (HUD - 8), y = 3 + rnd() * (H - 8); if (on(x - 2, y - 2, 5, 5) && !used.some(function (u) { return x > u[0] - 3 && x < u[0] + u[2] + 5 && y > u[1] - 3 && y < u[1] + u[3] + 5; })) tree(g, x * K, y * K, 3 + rnd() * 2.5); }
    // bollards au bord de l'eau
    for (let y = 4; y < H - 4; y += 3) for (let x = 4; x < HUD - 4; x += 3) if (plan.mask[y * W + x] && (x * 7 + y * 13) % 5 === 0 && (!plan.mask[y * W + x + 2] || !plan.mask[(y + 2) * W + x] || !plan.mask[y * W + x - 2])) PE.ball(g, x * K, y * K, 2, [66, 70, 80]);
    // grues : une par appontement, deux au quai du haut
    plan.piers.forEach(function (p) { const x = (p.x0 + p.x1) / 2, y = p.y0 + (p.y1 - p.y0) * 0.6; if (on(x - 2, y - 2, 4, 4)) crane(g, x * K, y * K, x * 2 > HUD ? -1 : 1, 0); });
    for (let k = 0; k < 2; k++) { const x = plan.left + (plan.right - plan.left) * (0.24 + k * 0.5); let y = 2; while (y < H && plan.mask[y * W + Math.round(x)]) y++; if (y > 8 && y < H - 20) crane(g, x * K, (y - 5) * K, 0, 1); }
    ships.push([plan.left + 9, 60 + Math.floor(rnd() * 40), 0, 'cargo', '#3a9d5d'], [plan.right - 9, 50 + Math.floor(rnd() * 50), Math.PI, 'caboteur', '#d9a441']);
    ships.forEach(function (s) { if (!plan.mask[Math.round(s[1]) * W + Math.round(s[0])]) PE.Ship.drawTop(g, s[0] * K, s[1] * K, s[2], { id: s[3], color: s[4], cond: 80, k: K }); });
    const keys = Object.keys(cache); if (keys.length > 2) delete cache[keys[0]];
    return (cache[plan.id] = L);
  }

  function arrow(g, x, y, a) {
    g.save(); g.translate(x, y); g.rotate(a);
    PE.path(g, [[0, -20], [15, 2], [6, 2], [6, 16], [-6, 16], [-6, 2], [-15, 2]], 'rgba(222,246,255,.82)', 'rgba(20,70,110,.8)', 1.5); g.restore();
  }

  function draw(g, st, time, inp) {
    const plan = st.plan || P.DEFAULT, b = plan.berth, win = plan.win, wx = win.x0 * K, ww = (win.x1 - win.x0) * K;
    PE.seaTop(g, W * K, H * K, time);
    g.drawImage(scenery(plan).c, 0, 0);
    const bx = b.x0 * K, by = b.y0 * K, bw = (b.x1 - b.x0) * K, bh = (b.y1 - b.y0) * K;
    if (st.mode === 'out') {
      PE.target(g, wx, plan.bottom * K - 24, ww, 32, time); arrow(g, wx + ww / 2, plan.bottom * K - 8, Math.PI);
      g.setLineDash([6, 5]); g.strokeStyle = 'rgba(200,236,255,.7)'; g.lineWidth = 1.5; g.strokeRect(bx, by, bw, bh); g.setLineDash([]);
    } else {
      g.fillStyle = 'rgba(120,210,255,.16)'; g.fillRect(wx, plan.bottom * K - 20, ww, 28);
      PE.target(g, bx, by, bw, bh, time); arrow(g, bx + bw / 2, by + bh / 2, b.a > 0 ? Math.PI / 2 : -Math.PI / 2);
    }
    const id = PE.Ship.MODELS[st.model] ? st.model : 'cargo', len = /conteneur|grand/.test(id) ? 19 : 17;
    PE.Ship.drawTop(g, st.x * K, st.y * K, st.a, { id: id, color: st.color, cond: st.cond, k: K, v: st.v, size: len / PE.Ship.MODELS[id].len });
    PE.hud(g, HUD * K, { left: Math.max(0, 1 - st.t / LIMIT), speed: Math.min(1, Math.abs(st.v) / 13), helm: inp && inp.left ? -1 : inp && inp.right ? 1 : 0 });
    PE.ham(g, W * K, H * K);
  }

  PE.Pilot = { create: create, update: update, draw: draw, LIMIT: LIMIT, DT: P.DT, W: W, H: H, TUG_FEE: (window.GAMELIB && window.GAMELIB.TUG_FEE) || 300, maskOf: P.maskOf, rleOf: P.rleOf, planOf: P.planOf };
})();

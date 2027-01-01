/* Escales — carte du monde (1920×744) : terres réelles Natural Earth, relief ombré, hauts-fonds, ports de laiton, routes, cargos */
(function () {
  'use strict';
  const M = window.I18N.M;
  const PE = window.PE, WORLD = window.WORLD, LAND = window.LAND;
  const css = PE.css;
  const SW = LAND.SW2, SH = LAND.SH2, K = SW / WORLD.W;
  function wrapX(x) { return ((x % SW) + SW) % SW; }
  let baseCache = null;

  function build() {
    if (baseCache) return baseCache;
    const S = PE.layer(SW, SH), g = S.g, hr = LAND.hr, W = WORLD.W, H = WORLD.H, mix = PE.mix, smooth = PE.smooth;

    // --- distance à la terre (chamfer, en millièmes de cellule, plafonnée)
    const INF = 30000;
    const dist = new Uint16Array(SW * SH);
    for (let i = 0; i < hr.length; i++) dist[i] = hr[i] ? 0 : INF;
    for (let y = 0; y < SH; y++) {
      for (let x = 0; x < SW; x++) {
        const j = y * SW + x; let v = dist[j]; if (!v) continue;
        if (x > 0 && dist[j - 1] + 1000 < v) v = dist[j - 1] + 1000;
        if (y > 0) {
          if (dist[j - SW] + 1000 < v) v = dist[j - SW] + 1000;
          if (x > 0 && dist[j - SW - 1] + 1414 < v) v = dist[j - SW - 1] + 1414;
          if (x < SW - 1 && dist[j - SW + 1] + 1414 < v) v = dist[j - SW + 1] + 1414;
        }
        dist[j] = v > INF ? INF : v;
      }
    }
    for (let y = SH - 1; y >= 0; y--) {
      for (let x = SW - 1; x >= 0; x--) {
        const j = y * SW + x; let v = dist[j]; if (!v) continue;
        if (x < SW - 1 && dist[j + 1] + 1000 < v) v = dist[j + 1] + 1000;
        if (y < SH - 1) {
          if (dist[j + SW] + 1000 < v) v = dist[j + SW] + 1000;
          if (x < SW - 1 && dist[j + SW + 1] + 1414 < v) v = dist[j + SW + 1] + 1414;
          if (x > 0 && dist[j + SW - 1] + 1414 < v) v = dist[j + SW - 1] + 1414;
        }
        dist[j] = v > INF ? INF : v;
      }
    }

    // --- champs de biome lissés (grille grossière interpolée bilinéairement)
    const CW = 192, CH = 75;
    const cR = new Float32Array(CW * CH), cD = new Float32Array(CW * CH), cN = new Float32Array(CW * CH);
    for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) {
      const wx = (cx + 0.5) / CW * W, wy = (cy + 0.5) / CH * H, i = cy * CW + cx;
      cR[i] = LAND.relief(wx, wy); cD[i] = LAND.desert(wx, wy);
      cN[i] = LAND.fbm(wx / 46, wy / 46, 7, 2);
    }
    function xsamp(arr) {
      return function (x, y) {
        const fx = (x + 0.5) / SW * CW - 0.5, fy = (y + 0.5) / SH * CH - 0.5;
        const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
        const cx0 = x0 < 0 ? 0 : x0 >= CW ? CW - 1 : x0, cx1 = x0 + 1 < 0 ? 0 : x0 + 1 >= CW ? CW - 1 : x0 + 1;
        const cy0 = y0 < 0 ? 0 : y0 >= CH ? CH - 1 : y0, cy1 = y0 + 1 < 0 ? 0 : y0 + 1 >= CH ? CH - 1 : y0 + 1;
        const a = arr[cy0 * CW + cx0], b = arr[cy0 * CW + cx1], c = arr[cy1 * CW + cx0], d = arr[cy1 * CW + cx1];
        const t0 = a + (b - a) * tx, t1 = c + (d - c) * tx;
        return t0 + (t1 - t0) * ty;
      };
    }
    const R = xsamp(cR), D = xsamp(cD), N = xsamp(cN);
    const latOf = function (y) { return LAND.LAT0 - (y + 0.5) / SH * (LAND.LAT0 - LAND.LAT1); };

    // --- altitude : grands massifs, puis crêtes fines ; l'ombrage vient de sa pente (lumière en haut à gauche)
    const T = PE.tile(), Q = PE.TILE, alt = new Float32Array(SW * SH);
    for (let y = 0, i = 0; y < SH; y++) for (let x = 0; x < SW; x++, i++) {
      if (!hr[i]) continue;
      const r = R(x, y), a = T[((y * 2) & 255) * Q + ((x * 2) & 255)], b = T[((y * 5) & 255) * Q + ((x * 5 + 90) & 255)];
      alt[i] = r * 5 + (1 - Math.abs(a)) * (0.5 + 3.4 * smooth(0.35, 1.2, r)) + b * (0.3 + 0.7 * smooth(0.4, 1.1, r));
    }
    const im = g.createImageData(SW, SH), px = im.data;
    const FOREST = [58, 104, 52], GRASS = [118, 142, 70], JUNGLE = [38, 92, 48], SAND = [222, 186, 122], DUNE = [204, 150, 88], ROCK = [138, 108, 80], TUNDRA = [146, 142, 112], SNOW = [238, 243, 248];
    const DEEP = [14, 46, 104], MID = [24, 82, 146], SHELF = [52, 142, 178], REEF = [122, 208, 206], ICE = [206, 226, 236];
    for (let y = 0, i = 0, p = 0; y < SH; y++) {
      const lat = latOf(y);
      for (let x = 0; x < SW; x++, i++, p += 4) {
        const n = N(x, y), f = T[((y * 2 + 60) & 255) * Q + ((x * 2 + 30) & 255)]; let c, k = 1;
        if (hr[i]) {
          const r = R(x, y), d = D(x, y), latN = lat + (n - 0.5) * 12 + f * 2;
          c = mix(FOREST, GRASS, smooth(0.36, 0.64, n + f * 0.10));
          c = mix(c, JUNGLE, smooth(22, 8, Math.abs(lat)) * smooth(0.62, 0.4, n) * 0.85);
          c = mix(c, mix(SAND, DUNE, smooth(0.35, 0.7, n + f * 0.14)), smooth(0.14, 0.56, d + f * 0.10 + (n - 0.5) * 0.5));
          c = mix(c, TUNDRA, smooth(56, 66, Math.abs(latN)) * 0.8);
          c = mix(c, ROCK, smooth(0.40, 0.85, r + f * 0.14) * 0.9);
          c = mix(c, SNOW, Math.max(smooth(66, 72, latN), smooth(0.98, 1.26, r + f * 0.16 + smooth(20, 60, Math.abs(lat)) * 0.16)));
          const e = x < SW - 2 ? alt[i + 2] || alt[i] : alt[i], s = y < SH - 2 ? alt[i + 2 * SW] || alt[i] : alt[i];
          k = PE.clamp(1.02 + ((alt[i] - e) * -0.30 + (alt[i] - s) * -0.36) * -0.55, 0.55, 1.5);
          if (x > 0 && y > 0 && (!hr[i - 1] || !hr[i - SW])) k *= 1.22; else if (x < SW - 1 && y < SH - 1 && (!hr[i + 1] || !hr[i + SW])) k *= 0.6;
        } else {
          const dd = dist[i] / 1000 + (n - 0.5) * 8;
          c = mix(REEF, SHELF, smooth(0.5, 5, dd)); c = mix(c, MID, smooth(4, 20, dd)); c = mix(c, DEEP, smooth(16, 95, dd + f * 6));
          k = 1 + f * 0.05 + (n - 0.5) * 0.16; c = mix(c, ICE, smooth(71, 75, lat + f * 2.4 + (n - 0.5) * 6) * 0.9);
          if (x > 2 && y > 2 && (hr[i - 1 - SW] || hr[i - 2 - 2 * SW])) k *= 0.72;        // ombre portée des côtes
        }
        px[p] = c[0] * k; px[p + 1] = c[1] * k; px[p + 2] = c[2] * k; px[p + 3] = 255;
      }
    }
    PE.hamData(im); g.putImageData(im, 0, 0);

    // --- graticule et tropiques
    g.strokeStyle = 'rgba(200,228,244,.13)'; g.lineWidth = 1; g.beginPath();
    for (let q = 1; q < 12; q++) { const gx = Math.round(q * SW / 12) + 0.5; g.moveTo(gx, 0); g.lineTo(gx, SH); }
    [60, 30, 0, -30].forEach(function (q) { const gy = Math.round((LAND.LAT0 - q) / (LAND.LAT0 - LAND.LAT1) * SH) + 0.5; g.moveTo(0, gy); g.lineTo(SW, gy); }); g.stroke();
    // --- routes maritimes en pointillés (une fois par route)
    WORLD.routes.forEach(function (r) {
      if (!(r.from < r.to)) return;
      let acc = 0, next = 4;
      for (let i = 1; i < r.line.length; i++) {
        const a = r.line[i - 1], b = r.line[i], seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
        while (next <= acc + seg) { const u = (next - acc) / seg, x = (a[0] + (b[0] - a[0]) * u) * K, y = (a[1] + (b[1] - a[1]) * u) * K; g.fillStyle = 'rgba(0,16,40,.45)'; g.fillRect(x, y + 1, 3, 2); g.fillStyle = 'rgba(255,240,196,.85)'; g.fillRect(x - 1, y - 1, 3, 2); next += 5; }
        acc += seg;
      }
    });
    // --- ports : boutons de laiton
    WORLD.PORTS.forEach(function (p) { const x = p.x * K, y = p.y * K; g.fillStyle = 'rgba(0,10,26,.5)'; g.beginPath(); g.arc(x + 2, y + 3, 10, 0, 7); g.fill(); PE.ball(g, x, y, 10, PE.BRASS); PE.ball(g, x, y, 6.4, [250, 244, 224]); PE.ball(g, x, y, 3, [186, 44, 28]); });
    // --- cartouche, dans l'océan Austral
    g.save(); g.translate(1090, SH - 88);
    g.fillStyle = 'rgba(0,8,22,.5)'; g.fillRect(20, 22, 330, 60); PE.path(g, [[14, 14], [344, 14], [344, 74], [14, 74]], PE.lin(g, 0, 14, 0, 74, [[0, [240, 224, 182]], [1, [206, 178, 126]]])); g.strokeStyle = '#6a4420'; g.lineWidth = 3; g.strokeRect(18, 18, 322, 52); g.lineWidth = 1; g.strokeRect(23, 23, 312, 42);
    PE.text(g, M('CARTE DU MONDE'), 179, 46, '#4a2a12', '700 23px Georgia,serif', 'center'); PE.text(g, M('à l’usage des capitaines d’Escales'), 179, 60, '#6a4420', 'italic 11px Georgia,serif', 'center'); g.restore();
    // --- rose des vents
    const cx = 92, cy = SH - 96;
    g.strokeStyle = css(PE.BRASS, 0.9); g.lineWidth = 2.5; g.beginPath(); g.arc(cx, cy, 44, 0, 7); g.stroke(); g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, 38, 0, 7); g.stroke();
    for (let q = 0; q < 16; q++) { const main = q % 4 === 0, len = main ? 54 : q % 2 ? 26 : 38, w = main ? 9 : q % 2 ? 4 : 7; g.save(); g.translate(cx, cy); g.rotate(q * Math.PI / 8); PE.path(g, [[0, 0], [-w, -w * 1.1], [0, -len]], css(PE.lum(main ? PE.BRASS : [226, 214, 186], 1.25))); PE.path(g, [[0, 0], [w, -w * 1.1], [0, -len]], css(PE.lum(main ? PE.BRASS : [226, 214, 186], 0.5))); g.restore(); }
    PE.ball(g, cx, cy, 5, PE.BRASS); PE.text(g, 'N', cx, cy - 60, '#fff0c8', '700 18px Georgia,serif', 'center', 'rgba(0,0,0,.7)');
    // --- vignette du bord
    g.strokeStyle = 'rgba(0,6,18,.55)'; g.lineWidth = 6; g.strokeRect(3, 3, SW - 6, SH - 6);

    baseCache = S.c;
    return baseCache;
  }

  // le fanion d'une compagnie, planté sur son port : du côté où il recouvre le moins d'étiquettes et de ports
  function flagSpot(x, y, w, h, taken) {
    let best = null, low = Infinity;
    [30, 46, 62].forEach(function (mast, far) { [1, -1].forEach(function (dir) { [-1, 1].forEach(function (up) {
      const x0 = dir > 0 ? x : x - w, y0 = up < 0 ? y - mast : y + mast - h; let bad = far * 60 + (up > 0 ? 90 : 0) + (dir < 0 ? 5 : 0);
      if (x0 < 4 || x0 + w > SW - 4 || y0 < 4 || y0 + h > SH - 4) bad += 1e5;
      taken.forEach(function (r) { bad += Math.max(0, Math.min(x0 + w, r[2]) - Math.max(x0, r[0])) * Math.max(0, Math.min(y0 + h, r[3]) - Math.max(y0, r[1])); });
      if (bad < low) { low = bad; best = { x: x0, y: y0, dir: dir, tip: y + up * mast }; }
    }); }); });
    return best;
  }

  // g : contexte 1920×744 ; labels : rectangles des noms de ports, dans ce repère
  // focus : le navire suivi, cerclé d'or
  function draw(g, snap, ownId, t, labels, focus) {
    g.drawImage(build(), 0, 0);
    if (!snap) return;
    // météo : force du vent (Beaufort) sur quatre zones de mer, pour la journée
    [['hambourg', 'newyork'], ['sanfrancisco', 'tokyo'], ['rio', 'lecap'], ['daressalaam', 'singapour']].forEach(function (z) {
      const a = WORLD.portById(z[0]), b = WORLD.portById(z[1]); if (!a || !b || !window.GAMELIB) return;
      const x = wrapX(((a.x + b.x) / 2 + (Math.abs(a.x - b.x) > WORLD.W / 2 ? WORLD.W / 2 : 0)) * K), y = (a.y + b.y) / 2 * K, f = window.GAMELIB.weatherFor(snap.seed, snap.day, z[0], z[1]), storm = f >= 8;
      g.fillStyle = 'rgba(0,8,22,.45)'; g.fillRect(x - 15, y - 13, 36, 32); g.fillStyle = PE.lin(g, 0, y - 16, 0, y + 16, storm ? [[0, [206, 62, 40]], [1, [128, 26, 16]]] : [[0, [252, 248, 234]], [1, [206, 198, 176]]]); g.fillRect(x - 18, y - 16, 36, 32); g.strokeStyle = css(PE.lum(PE.BRASS, 0.8)); g.lineWidth = 2; g.strokeRect(x - 18, y - 16, 36, 32);
      PE.text(g, String(f), x, y + 7, storm ? '#fff' : '#1c2a3a', '700 21px Georgia,serif', 'center');
    });
    // zones sous tension, hachurées
    if (window.MONDE) window.MONDE.ZONES.forEach(function (z) {
      const T = window.MONDE.tension(snap.seed, snap.day, z.id); if (T < window.MONDE.RISK_FROM) return;
      const hot = T >= 60, x0 = WORLD.xOfLon(z.box[0]) * K, x1 = WORLD.xOfLon(z.box[1]) * K, y0 = WORLD.yOfLat(z.box[3]) * K, y1 = WORLD.yOfLat(z.box[2]) * K;
      g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip(); g.strokeStyle = hot ? 'rgba(232,60,36,.6)' : 'rgba(245,190,70,.45)'; g.lineWidth = 2;
      g.beginPath(); for (let x = x0 - (y1 - y0); x < x1; x += 9) { g.moveTo(x, y1); g.lineTo(x + y1 - y0, y0); } g.stroke(); g.restore();
      g.strokeStyle = hot ? '#e83c24' : '#f5be46'; g.lineWidth = 2; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
    });
    // épaves
    snap.players.forEach(function (p) { (p.wrecks || []).forEach(function (w) { const x = wrapX(w.x * K), y = w.y * K; g.strokeStyle = 'rgba(0,8,22,.7)'; g.lineWidth = 6; g.beginPath(); g.moveTo(x - 8, y - 8); g.lineTo(x + 8, y + 8); g.moveTo(x + 8, y - 8); g.lineTo(x - 8, y + 8); g.stroke(); g.strokeStyle = p.color; g.lineWidth = 3; g.stroke(); }); });
    // à quai, rien n'est dessiné sur l'eau : un fanion planté sur le port pour soi, des pastilles sur son pourtour pour les autres
    const byPort = {};
    snap.players.forEach(function (p) { (p.ships || (p.ship ? [{ port: p.port, trip: p.trip, id: p.ship.id }] : [])).forEach(function (s) { if (!s.trip && s.port) (byPort[s.port] || (byPort[s.port] = [])).push({ p: p, s: s }); }); });
    const taken = (labels || []).concat(WORLD.PORTS.map(function (p) { return [p.x * K - 9, p.y * K - 9, p.x * K + 9, p.y * K + 9]; }));
    for (const pid in byPort) {
      const pt = WORLD.portById(pid); if (!pt) continue;
      const own = byPort[pid].filter(function (q) { return q.p.id === ownId; }), rest = byPort[pid].filter(function (q) { return q.p.id !== ownId; }).slice(0, 4);
      const x = pt.x * K, y = pt.y * K;
      rest.forEach(function (q, i) { const a = (i - (rest.length - 1) / 2) * 0.9 + Math.PI / 2, bx = x + Math.cos(a) * 13, by = y + Math.sin(a) * 13; g.fillStyle = 'rgba(0,8,22,.8)'; g.beginPath(); g.arc(bx, by, 6.6, 0, 7); g.fill(); PE.ball(g, bx, by, 5, PE.hex(q.p.color)); });
      if (own.length) {
        const label = own.length > 1 ? M('TOI ×') + own.length : M('TOI'), w = own.length > 1 ? 74 : 48, h = 25, f = flagSpot(x, y, w, h, taken), c = PE.hex(own[0].p.color), tail = f.dir > 0 ? f.x + w : f.x, root = f.dir > 0 ? f.x : f.x + w;
        if (own.some(function (q) { return q.s.uid === focus; })) { g.strokeStyle = '#ffe08a'; g.lineWidth = 4; g.beginPath(); g.arc(x, y, 15, 0, 7); g.stroke(); }
        PE.line(g, x + 1.5, y, x + 1.5, f.tip, 'rgba(0,8,22,.55)', 4); PE.line(g, x, y, x, f.tip, '#f2e2b4', 3); PE.ball(g, x, f.tip, 3.4, PE.BRASS);
        const cloth = function (d) { return [[root + d, f.y + d], [tail + d, f.y + d], [tail - f.dir * 8 + d, f.y + h / 2 + d], [tail + d, f.y + h + d], [root + d, f.y + h + d]]; };
        PE.path(g, cloth(3), 'rgba(0,8,22,.5)'); PE.path(g, cloth(0), PE.lin(g, root, 0, tail, 0, [[0, PE.lum(c, 1.05)], [0.35, PE.lum(c, 0.8)], [0.65, PE.lum(c, 1.1)], [1, PE.lum(c, 0.75)]])); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.5; g.stroke();
        PE.text(g, label, f.x + w / 2 - f.dir * 3, f.y + 18.5, '#fff', '700 17px Georgia,serif', 'center', 'rgba(0,0,0,.85)');
        taken.push([f.x, f.y, f.x + w, f.y + h]);
      }
    }
    snap.players.forEach(function (p) {
      (p.ships || (p.ship && p.trip ? [{ trip: p.trip }] : [])).forEach(function (s, k) {
        const tr = s.trip; if (!tr) return;
        const pos = WORLD.pointAt(tr.pts, window.GAMELIB.progress(tr, t)), x = wrapX(pos[0] * K), y = pos[1] * K, own = p.id === ownId;
        if (own && s.uid === focus) { g.strokeStyle = '#ffe08a'; g.lineWidth = 5; g.beginPath(); g.arc(x, y, 33, 0, 7); g.stroke(); }
        if (own) { g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 27, 0, 7); g.stroke(); }
        PE.Ship.drawTop(g, x, y, pos[2], { id: s.id || (p.ship && p.ship.id), color: p.color, cond: s.cond, k: 2.4, v: 12 });
        if (own) {   // « TOI » du côté du cercle où rien ne le cache
          const cover = function (q) { return taken.reduce(function (n, z) { return n + Math.max(0, Math.min(q[0] + 20, z[2]) - Math.max(q[0] - 20, z[0])) * Math.max(0, Math.min(q[1] + 4, z[3]) - Math.max(q[1] - 15, z[1])); }, 0) + (q[0] < 24 || q[0] > SW - 24 ? 1e5 : 0); };
          const at = [[x + 52, y - 14 - k * 10], [x, y - 33], [x, y + 46], [x - 52, y + 6]].reduce(function (a, b) { return cover(b) < cover(a) ? b : a; });
          PE.text(g, M('TOI'), at[0], at[1], '#ffe08a', '700 18px Georgia,serif', 'center', 'rgba(0,0,0,.85)');
        }
      });
    });
  }

  PE.Chart = { build: build, draw: draw, SW: SW, SH: SH, K: K, wrapX: wrapX };
})();

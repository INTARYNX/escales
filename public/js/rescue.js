/* Escales — sauvetage en mer : un radeau dérive. Approche-le, puis tiens la même vitesse
   et le même cap que lui, à portée (cercle bleu), pour repêcher le naufragé. PE.Rescue
   La physique est dans /shared/rescue.js : le serveur rejoue les mêmes entrées (revue C2).
   Dessin en 640×400 : une unité de jeu vaut deux pixels. */
(function () {
  'use strict';
  const M = window.I18N.M;
  const PE = window.PE, R = window.RESCUE, W = R.W, H = R.H, LIMIT = R.LIMIT, RANGE = R.RANGE, HOLD = R.HOLD, K = 2;
  const FONT = '700 13px Georgia,serif', DARK = 'rgba(0,0,0,.7)';

  function create() { return R.create(); }
  function update(st, inp, dt) { R.update(st, inp, dt); }

  function raft(g, r, time) {
    g.save(); g.translate(r.x * K, r.y * K + Math.sin(time * 2)); g.rotate(r.a);
    g.fillStyle = 'rgba(0,20,30,.35)'; g.fillRect(-9, -11, 24, 28);
    for (let i = 0; i < 6; i++) PE.cyl(g, -12 + i * 4, -14 + (i % 2), 3.7, 28, [150, 104, 60]);
    g.fillStyle = '#5a3c22'; g.fillRect(-12, -8, 24, 2.4); g.fillRect(-12, 7, 24, 2.4);
    PE.ball(g, 0, 1, 4.6, [226, 96, 44]); PE.ball(g, 0, -1.5, 2.8, [232, 190, 152]);
    const w = Math.sin(time * 9) * 4; PE.line(g, 3, 1, 9, -6 + w, '#e8be98', 2.4);     // il fait signe
    PE.line(g, -8, 10, -8, 24, '#6a4a2c', 1.6); PE.path(g, [[-8, 24], [4, 21 + Math.sin(time * 5) * 2], [-8, 17]], '#f4f0e2');
    g.restore();
  }
  function bar(g, x, y, w, h, k, c) {
    g.fillStyle = PE.css(PE.lum(PE.BRASS, 0.7)); g.fillRect(x - 3, y - 3, w + 6, h + 6); g.fillStyle = PE.css(PE.lum(PE.BRASS, 1.3)); g.fillRect(x - 3, y - 3, w + 6, 1.5);
    g.fillStyle = '#101822'; g.fillRect(x, y, w, h);
    g.fillStyle = PE.lin(g, 0, y, 0, y + h, [[0, PE.lum(c, 1.4)], [0.5, c], [1, PE.lum(c, 0.6)]]); g.fillRect(x, y, w * PE.clamp(k, 0, 1), h);
  }

  function draw(g, st, time) {
    const r = st.raft, fmt = function (v) { return (Math.round(v * 10) / 10).toFixed(1).replace('.', ','); };
    PE.seaTop(g, W * K, H * K, time);
    g.fillStyle = PE.rad(g, r.x * K, r.y * K, 0, RANGE * K, [[0, [150, 224, 255], st.inRange ? 0.34 : 0.10], [1, [150, 224, 255], st.inRange ? 0.10 : 0.02]]);
    g.beginPath(); g.arc(r.x * K, r.y * K, RANGE * K, 0, 7); g.fill();
    g.setLineDash([9, 7]); g.lineDashOffset = -time * 12; g.lineWidth = 2.4; g.strokeStyle = st.inRange ? '#d6f6ff' : 'rgba(150,216,250,.85)'; g.stroke(); g.setLineDash([]);
    raft(g, r, time);
    PE.Ship.drawTop(g, st.x * K, st.y * K, st.a, { id: 'cargo', color: '#e4572e', cond: 100, k: K, v: st.v });
    PE.text(g, M('Ta vitesse  ') + fmt(st.v), 14, 24, st.vit === '=' && st.inRange ? '#a8f0a0' : '#ffffff', FONT, 'left', DARK);
    PE.text(g, M('Radeau  ') + fmt(r.v), 14, 42, st.inRange ? '#ffe08a' : '#ffffff', FONT, 'left', DARK);
    bar(g, W * K - 118, 14, 100, 10, 1 - st.t / LIMIT, [222, 166, 56]);
    if (st.inRange) { PE.text(g, M('REPÊCHAGE'), W, H * K - 38, '#ffe08a', FONT, 'center', DARK); bar(g, W - 90, H * K - 30, 180, 12, st.hold / HOLD, [92, 196, 236]); }
    PE.ham(g, W * K, H * K);
  }

  PE.Rescue = { create: create, update: update, draw: draw, LIMIT: LIMIT, RANGE: RANGE, HOLD: HOLD, DT: R.DT, W: W, H: H, maskOf: R.maskOf, rleOf: R.rleOf };
})();

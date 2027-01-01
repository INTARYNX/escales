/* Escales — la jauge de la soute : un cadran de laiton, comme sur la passerelle.
   L'aiguille dit ce qu'il reste, le repère bleu ce que demande la route, le rouge la réserve à ne pas entamer. */
(function () {
  'use strict';
  const M = window.I18N.M;
  const PE = window.PE, W = 600, H = 340, CX = 300, CY = 286, R = 214, seen = {};
  const at = function (f) { return Math.PI * (1.06 + 0.88 * Math.max(0, Math.min(1, f))); };   // 0 : vide, à gauche ; 1 : plein, à droite
  const px = function (f, r) { return [CX + Math.cos(at(f)) * r, CY + Math.sin(at(f)) * r]; };
  function arc(g, a, b, r, w, c) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(CX, CY, r, at(a), at(b)); g.stroke(); }
  function ring(g, r, c) { g.fillStyle = c; g.beginPath(); g.arc(CX, CY, r, Math.PI * 0.94, Math.PI * 2.06); g.closePath(); g.fill(); }

  function draw(cv, level, cap, need) {
    const g = cv.getContext('2d'), f = level / cap, q = need / cap;
    g.clearRect(0, 0, W, H);
    // lunette de laiton, biseau, puis cadran crème
    const brass = g.createLinearGradient(0, CY - R - 50, 0, CY + 50);
    brass.addColorStop(0, '#e9d9a6'); brass.addColorStop(0.45, '#a8935a'); brass.addColorStop(0.8, '#6f5f38'); brass.addColorStop(1, '#4c4025');
    g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 12; g.shadowOffsetY = 5; ring(g, R + 46, brass); g.restore();
    ring(g, R + 32, '#3d331d'); const face = g.createRadialGradient(CX, CY - 60, 30, CX, CY, R + 30);
    face.addColorStop(0, '#fbf7ea'); face.addColorStop(1, '#ddd4b8'); ring(g, R + 28, face);
    arc(g, 0, 1, R, 20, '#c9c2ab'); arc(g, 0, 0.15, R, 20, '#a23b2a');
    if (need > 0) arc(g, 0.15, Math.max(0.15, Math.min(1, q)), R, 20, '#6d8ba3');
    // graduations : quarts chiffrés, huitièmes
    g.lineCap = 'butt'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i <= 16; i++) { const big = i % 4 === 0, a = px(i / 16, R + 12), b = px(i / 16, R - (big ? 26 : i % 2 ? 10 : 16)); g.strokeStyle = '#241d10'; g.lineWidth = big ? 6 : 3; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    g.fillStyle = '#241d10'; g.font = '700 30px Georgia,serif';
    ['¼', '½', '¾'].forEach(function (s, i) { const p = px((i + 1) / 4, R - 50); g.fillText(s, p[0], p[1]); });
    g.font = '700 25px Georgia,serif'; g.fillText(M('VIDE'), CX - R + 34, CY + 16); g.fillText(M('PLEIN'), CX + R - 40, CY + 16);
    g.font = 'italic 700 22px Georgia,serif'; g.fillStyle = '#5b4d2f'; g.fillText(M('carburant§cadran'), CX, CY - 92);
    // repère de la route
    if (need > 0) { const a = px(q, R + 8), b = at(q); g.save(); g.translate(a[0], a[1]); g.rotate(b); g.fillStyle = q > 1 ? '#a23b2a' : '#1f4f78'; g.strokeStyle = '#fbf7ea'; g.lineWidth = 3; g.beginPath(); g.moveTo(-22, 0); g.lineTo(18, -15); g.lineTo(18, 15); g.closePath(); g.fill(); g.stroke(); g.restore(); }
    // aiguille
    const tip = at(f); g.save(); g.translate(CX, CY); g.rotate(tip); g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 6; g.shadowOffsetY = 4;
    g.fillStyle = f < 0.15 ? '#8e2c1d' : '#1b1b1b'; g.beginPath(); g.moveTo(-34, -7); g.lineTo(R - 22, -2.5); g.lineTo(R - 22, 2.5); g.lineTo(-34, 7); g.closePath(); g.fill(); g.restore();
    PE.ball(g, CX, CY, 19, PE.BRASS);
  }
  // l'aiguille part du dernier niveau vu et glisse jusqu'au nouveau
  function mount(cv, still) {
    const n = function (k) { return Number(cv.getAttribute('data-' + k)) || 0; }, id = cv.getAttribute('data-uid'), to = n('level'), cap = n('cap') || 1, need = n('need'), from = seen[id] == null ? to : seen[id], t0 = Date.now();
    seen[id] = to;
    if (still || Math.abs(from - to) < cap * 0.01) { draw(cv, to, cap, need); return; }
    (function step() {
      if (!cv.isConnected) return;
      const k = Math.min(1, (Date.now() - t0) / 900), e = 1 - Math.pow(1 - k, 3);
      draw(cv, from + (to - from) * e, cap, need); if (k < 1) requestAnimationFrame(step);
    })();
  }
  PE.Gauge = { draw: draw, mount: mount };
})();

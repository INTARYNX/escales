/* Escales — la fortune de la compagnie sur l'ordinateur du bureau.
   D'après le moniteur beige à écran bleu des bureaux d'origine : quatre couleurs, gros pixels, police matricielle 5×7. */
(function () {
  'use strict';
  const M = window.I18N.M;
  const PE = window.PE, BLUE = '#2f5578', DEEP = '#264763', WHITE = '#ffffff', ORANGE = '#d9a671', PX = 2;
  // cinq colonnes par signe, bit de poids faible en haut
  const FONT = {};
  ('0 3E5149453E|1 00427F4000|2 4261514946|3 2141454B31|4 1814127F10|5 2745454539|6 3C4A494930|7 0171090503|8 3649494936|9 064949291E|' +
    'A 7E1111117E|B 7F49494936|C 3E41414122|D 7F4141221C|E 7F49494941|F 7F09090901|G 3E4149497A|H 7F0808087F|I 00417F4100|J 2040413F01|K 7F08142241|L 7F40404040|M 7F020C027F|' +
    'N 7F0408107F|O 3E4141413E|P 7F09090906|Q 3E4151215E|R 7F09192946|S 4649494931|T 01017F0101|U 3F4040403F|V 1F2040201F|W 3F4038403F|X 6314081463|Y 0708700807|Z 6151494543|' +
    '+ 08083E0808|- 0808080808|, 0050300000|: 0036360000').split('|').forEach(function (r) { FONT[r[0]] = r.slice(2).match(/../g).map(function (h) { return parseInt(h, 16); }); });
  function norm(s) { return String(s).toUpperCase().replace(/−/g, '-').replace(/\s/g, ' '); }
  function width(s) { return norm(s).length * 6 - 1; }
  function print(g, s, x, y, c, right) {
    s = norm(s); if (right) x -= width(s);
    g.fillStyle = c;
    for (const ch of s) { const f = FONT[ch]; if (f) for (let i = 0; i < 5; i++) for (let j = 0; j < 7; j++) if (f[i] >> j & 1) g.fillRect(x + i, y + j, 1, 1); x += 6; }
  }
  function num(n) { return Math.round(n).toLocaleString(window.I18N.locale()); }
  function signed(n) { return (n < 0 ? '-' : '+') + num(Math.abs(n)); }
  function short(n) { const a = Math.abs(n); return a >= 1e6 ? (n / 1e6).toLocaleString(window.I18N.locale(), { maximumFractionDigits: 2 }) + 'M' : a >= 1000 ? (n / 1000).toLocaleString(window.I18N.locale(), { maximumFractionDigits: 1 }) + 'K' : num(n); }
  function nice(span, n) { const r = span / n, p = Math.pow(10, Math.floor(Math.log10(r))), f = r / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }

  // o : { hist: [[jour, actifs]], day, now (jour décimal), value, all }
  function mount(box, o) {
    if (!o.hist) { box.innerHTML = ('<div class="note">' + M('Lecture des livres…') + '</div>'); return; }
    const long = o.hist.length > 0 && o.day - o.hist[0][0] > 30;
    let pts = o.hist.map(function (q) { return { x: q[0], v: q[1], name: M('Jour ') + q[0] }; });
    pts.push({ x: Math.max(o.now, o.day + 0.02), v: o.value, name: M('Maintenant') });
    if (long && !o.all) pts = pts.filter(function (q) { return q.x >= o.day - 30; });
    const a = pts[0], z = pts[pts.length - 1], d = z.v - a.v, open = !!box.querySelector('details[open]');
    const key = function (all, t) { return '<button data-fortune="' + (all ? 'all' : '30') + '" aria-pressed="' + (o.all === all) + '">' + t + '</button>'; };
    box.innerHTML = ('<div class="crt"><div class="tube"><canvas tabindex="0" role="img" aria-label="' + M('Fortune, du jour ')) + Math.floor(a.x) + M(' à maintenant : de ') + num(a.v) + M(' à §vers') + num(z.v) + ' pièces"></canvas></div>' +
      '<div class="crtbar"><span class="plate">AMIRAL 2000</span>' + (long ? key(false, M('30 JOURS')) + key(true, M('TOUT')) : '') + '<i class="led"></i></div></div>' +
      ('<div class="note">' + M('Fortune = caisse + valeur de la flotte − dette. Passe le doigt ou la souris sur l\'écran pour lire un jour.') + '</div>') +
      '<details' + (open ? ' open' : '') + ('><summary>' + M('Imprimer les chiffres') + '</summary><table class="ledger">') + pts.slice().reverse().map(function (q) { return '<tr><td>' + q.name + '</td><td>' + num(q.v) + '</td></tr>'; }).join('') + '</table></details>';

    const cv = box.querySelector('canvas'), W = Math.max(120, Math.floor((box.querySelector('.crtbar').clientWidth - 12) / PX / 4) * 4), SH = W * 3 / 4, g = cv.getContext('2d');
    // toujours le 4:3 d'un moniteur Amiga, en pixels carrés (12 : la bordure du tube)
    cv.width = W; cv.height = SH; cv.style.width = W * PX + 'px'; cv.style.height = SH * PX + 'px';
    const vs = pts.map(function (q) { return q.v; });
    let lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
    if (hi - lo < Math.max(1000, Math.abs(hi) * 0.05)) { const c = (hi + lo) / 2, r = Math.max(500, Math.abs(hi) * 0.025); lo = c - r; hi = c + r; }
    const T = 40, B = SH - 15, v0 = lo, v1 = hi; let st = 1;
    for (let n = 3; n > 0; n--) { st = Math.max(1, nice(v1 - v0, n)); lo = Math.floor(v0 / st + 1e-9) * st; hi = Math.ceil(v1 / st - 1e-9) * st; if ((hi - lo) / st * 11 <= B - T) break; }   // les graduations ne se touchent pas
    let L = 0; for (let v = lo; v <= hi + st / 2; v += st) L = Math.max(L, width(short(v)));
    L += 8; const R = W - 6, x0 = a.x, x1 = Math.max(a.x + 1, z.x);
    const X = function (x) { return Math.round(L + (x - x0) / (x1 - x0) * (R - L)); }, Y = function (v) { return Math.round(T + (hi - v) / (hi - lo) * (B - T)); };

    function paint(sel) {
      g.fillStyle = BLUE; g.fillRect(0, 0, W, SH);
      g.fillStyle = WHITE; g.fillRect(0, 0, W, 11); print(g, M('FORTUNE'), 4, 2, BLUE); print(g, M('JOUR ') + o.day, W - 4, 2, BLUE, true);
      // lignes de lecture : la situation, ou le jour pointé
      const q = sel == null ? z : pts[sel], prev = sel ? pts[sel - 1] : null;
      print(g, num(q.v) + (W >= 120 ? M(' PIECES') : ''), 4, 15, WHITE);
      if (sel == null) print(g, d ? signed(d) + M(' DEPUIS ') + (W > 200 ? M('LE JOUR ') : M('J')) + Math.floor(a.x) : 'STABLE', 4, 25, ORANGE);
      else print(g, q.name + (prev ? ' ' + signed(q.v - prev.v) : ''), 4, 25, ORANGE);
      // surface tramée sous la courbe, puis graduations en pointillé
      const ys = []; let k = 0;
      for (let x = X(a.x); x <= X(z.x); x++) { while (k < pts.length - 2 && X(pts[k + 1].x) <= x) k++; const p = pts[k], n = pts[k + 1], xa = X(p.x), xb = X(n.x), t = xb > xa ? Math.min(1, (x - xa) / (xb - xa)) : 1; ys.push(Y(p.v + (n.v - p.v) * t)); }
      g.fillStyle = DEEP; ys.forEach(function (y, i) { const x = L + i; for (let yy = y + 2; yy < B; yy++) if ((x + yy) & 1) g.fillRect(x, yy, 1, 1); });
      for (let v = lo; v <= hi + st / 2; v += st) { const y = Y(v); g.fillStyle = 'rgba(255,255,255,.55)'; for (let x = L; x <= R; x += 4) g.fillRect(x, y, 1, 1); print(g, short(v), L - 4, Math.min(B - 5, y - 3), WHITE, true); }
      g.fillStyle = WHITE; g.fillRect(L - 1, T, 1, B - T + 1); g.fillRect(L - 1, B, R - L + 2, 1);
      const xs = Math.max(1, nice(x1 - x0, Math.max(2, Math.floor((R - L) / 30))));
      for (let x = Math.ceil(x0 / xs) * xs || xs; x <= x1; x += xs) { const px = X(x), s = M('J') + x, w = width(s); g.fillStyle = WHITE; g.fillRect(px, B, 1, 3); print(g, s, Math.max(L, Math.min(R - w, px - (w >> 1))), B + 5, WHITE); }
      g.fillStyle = ORANGE; ys.forEach(function (y, i) { const p = i ? ys[i - 1] : y; g.fillRect(L + i, Math.min(y, p), 1, Math.abs(y - p) + 2); });
      // un point par jour, reliés par des droites ; trop serrés, les points cachent la ligne
      if ((R - L) / (x1 - x0) >= 9) { g.fillStyle = WHITE; pts.forEach(function (p) { g.fillRect(X(p.x) - 1, Y(p.v) - 1, 3, 3); }); }
      const px = X(q.x), py = Y(q.v);
      if (sel != null) { g.fillStyle = WHITE; for (let y = T; y < B; y += 2) g.fillRect(px, y, 1, 1); }
      g.fillStyle = WHITE; g.fillRect(px - 2, py - 2, 5, 5); g.fillStyle = ORANGE; g.fillRect(px - 1, py - 1, 3, 3);
    }
    let cur = pts.length - 1; paint(null);
    const at = function (e) { const px = (e.clientX - cv.getBoundingClientRect().left) / PX; let k = 0; pts.forEach(function (q, i) { if (Math.abs(X(q.x) - px) < Math.abs(X(pts[k].x) - px)) k = i; }); cur = k; paint(k); };
    const off = function () { paint(null); };
    cv.addEventListener('pointermove', at); cv.addEventListener('pointerdown', at); cv.addEventListener('pointerleave', off); cv.addEventListener('blur', off);
    cv.addEventListener('keydown', function (e) { const k = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (k) { e.preventDefault(); cur = Math.max(0, Math.min(pts.length - 1, cur + k)); paint(cur); } });
  }
  PE.Fortune = { mount: mount };
})();

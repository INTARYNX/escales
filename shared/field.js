/* Escales — champs de mer : physique partagée (serveur + navigateur).
   Deux genres : 'ice' (icebergs : quatre chocs et le navire est pris) et 'sand' (hauts-fonds :
   un seul contact échoue le navire). Le navire part en haut à droite et doit atteindre le
   cadre bleu à gauche, entre les obstacles.
   Comme pour la manœuvre de port, le serveur rejoue les entrées du capitaine (revue C2) :
   le champ est tiré par le serveur (graine), jamais par le client. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FIELD = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const M = (typeof module === 'object' && module.exports ? require('./i18n.js') : self.I18N).M;

  const W = 320, H = 200;
  const FIELD = 262;          // la colonne de droite (sablier, jauge) est hors du champ de manœuvre
  const LIMIT = 45;           // secondes
  const MAX_HITS = 4;
  const DT = 1 / 60;
  const MAX_STEPS = 60 * (LIMIT + 5);

  // palette (indices de gfx.js) : eau et glaces de la palette de Sachs
  const ICE_D = 5, ICE_M = 38, ICE_L = 41;
  const UMBER = 45, BEIGE = 39, WOOD = 46, BROWN = 40;
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  // même générateur que gfx.js : la graine doit donner le même champ des deux côtés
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

  // Maniabilité par modèle. len : longueur, hw : demi-largeur (px) ; vmax, acc, brake : px/s et px/s² ;
  // turn : taux de giration (rad/s) ; lag : temps de réponse de la barre (s) ;
  // gap : demi-largeur du chenal libre (px) ; n : nombre d'obstacles ; amp, waves : sinuosité du chenal ; twin : double gouvernail.
  const HULLS = {
    caboteur:  { len: 13, hw: 2.5, vmax: 26, acc: 16,  brake: 20, turn: 2.2, lag: 0.12, gap: 10,  n: 8,  amp: 34, waves: 2,    twin: false },
    cargo:     { len: 17, hw: 3,   vmax: 24, acc: 11,  brake: 14, turn: 1.6, lag: 0.25, gap: 9,   n: 10, amp: 30, waves: 1.5,  twin: false },
    grand:     { len: 21, hw: 3.5, vmax: 22, acc: 7.5, brake: 10, turn: 1.1, lag: 0.45, gap: 8.5, n: 12, amp: 26, waves: 1.25, twin: false },
    conteneur: { len: 25, hw: 4,   vmax: 20, acc: 5.5, brake: 8,  turn: 1.5, lag: 0.18, gap: 8,   n: 14, amp: 22, waves: 1,    twin: true },
  };

  function wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

  // ---------- géométrie
  // enveloppe convexe (chaîne monotone) : garantit des polygones convexes pour la collision
  function convexHull(pts) {
    const p = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    const cross = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); };
    const lo = [], up = [];
    for (let i = 0; i < p.length; i++) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p[i]) <= 0) lo.pop(); lo.push(p[i]); }
    for (let i = p.length - 1; i >= 0; i--) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p[i]) <= 0) up.pop(); up.push(p[i]); }
    lo.pop(); up.pop();
    return lo.concat(up);
  }
  function inside(poly, x, y) {
    let sign = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
      if (c !== 0) { if (sign === 0) sign = c > 0 ? 1 : -1; else if ((c > 0 ? 1 : -1) !== sign) return false; }
    }
    return true;
  }
  function scaled(poly, cx, cy, k) { return poly.map(function (p) { return [cx + (p[0] - cx) * k, cy + (p[1] - cy) * k]; }); }
  function segDist(px, py, a, b) {
    const ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey;
    let t = l2 ? ((px - a[0]) * ex + (py - a[1]) * ey) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - a[0] - ex * t, py - a[1] - ey * t);
  }
  // distance d'un point à un polygone convexe (0 s'il est dedans)
  function polyDist(poly, px, py) {
    if (inside(poly, px, py)) return 0;
    let d = Infinity;
    for (let i = 0; i < poly.length; i++) { const e = segDist(px, py, poly[i], poly[(i + 1) % poly.length]); if (e < d) d = e; }
    return d;
  }
  // deux polygones convexes se chevauchent-ils ? (axes séparateurs)
  function polysOverlap(A, B) {
    const polys = [A, B];
    for (let k = 0; k < 2; k++) {
      const P = polys[k];
      for (let i = 0; i < P.length; i++) {
        const p = P[i], q = P[(i + 1) % P.length], ex = q[0] - p[0], ey = q[1] - p[1], l = Math.hypot(ex, ey) || 1, ax = -ey / l, ay = ex / l;
        let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
        for (let j = 0; j < A.length; j++) { const d = A[j][0] * ax + A[j][1] * ay; if (d < amin) amin = d; if (d > amax) amax = d; }
        for (let j = 0; j < B.length; j++) { const d = B[j][0] * ax + B[j][1] * ay; if (d < bmin) bmin = d; if (d > bmax) bmax = d; }
        if (amax < bmin || bmax < amin) return false;
      }
    }
    return true;
  }
  // théorème des axes séparateurs : rectangle orienté (navire) contre polygone convexe (obstacle)
  function satRectPoly(cx, cy, fx, fy, hl, hw, poly) {
    const axes = [[fx, fy], [-fy, fx]];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey) || 1;
      axes.push([-ey / l, ex / l]);
    }
    let best = Infinity, bax = 0, bay = 0;
    for (let k = 0; k < axes.length; k++) {
      const ax = axes[k][0], ay = axes[k][1];
      const c = cx * ax + cy * ay, rr = hl * Math.abs(fx * ax + fy * ay) + hw * Math.abs(-fy * ax + fx * ay);
      let pmin = Infinity, pmax = -Infinity;
      for (let i = 0; i < poly.length; i++) { const d = poly[i][0] * ax + poly[i][1] * ay; if (d < pmin) pmin = d; if (d > pmax) pmax = d; }
      const o = Math.min(c + rr, pmax) - Math.max(c - rr, pmin);
      if (o <= 0) return null;
      if (o < best) { best = o; bax = ax; bay = ay; }
    }
    let px = 0, py = 0;
    for (let i = 0; i < poly.length; i++) { px += poly[i][0]; py += poly[i][1]; }
    px /= poly.length; py /= poly.length;
    if ((cx - px) * bax + (cy - py) * bay < 0) { bax = -bax; bay = -bay; }   // l'axe pointe de l'obstacle vers le navire
    return { depth: best, nx: bax, ny: bay };
  }

  // ---------- obstacles (géométrie seulement : le sprite est dessiné par le client)
  function obstacle(poly, cx, cy, R, haloK, shade) {
    let reach = 0, maxx = -Infinity;
    for (let i = 0; i < poly.length; i++) { reach = Math.max(reach, Math.hypot(poly[i][0] - cx, poly[i][1] - cy)); maxx = Math.max(maxx, poly[i][0]); }
    return { cx: cx, cy: cy, r: reach, maxx: maxx, poly: scaled(poly, cx, cy, 0.94), R: R, haloK: haloK, shade: shade };
  }
  // iceberg : polygone facetté, éclairé depuis le haut à gauche, tramé entre trois teintes
  function makeBerg(cx, cy, r, rnd) {
    const n = 6 + Math.floor(rnd() * 3), raw = [], a0 = rnd() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = a0 + ((i + (rnd() - 0.5) * 0.5) / n) * Math.PI * 2, rr = r * (0.78 + rnd() * 0.3);
      raw.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * (0.75 + rnd() * 0.2)]);
    }
    const poly = convexHull(raw), m = poly.length;
    // crête intérieure : chaque côté forme une facette avec elle
    const ax = cx + (rnd() - 0.5) * r * 0.5, ay = cy + (rnd() - 0.5) * r * 0.4;
    const ang = [], light = [], len = [];
    for (let i = 0; i < m; i++) {
      const p = poly[i], q = poly[(i + 1) % m];
      ang.push(Math.atan2(p[1] - ay, p[0] - ax));
      let nx = q[1] - p[1], ny = -(q[0] - p[0]);
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      if ((p[0] - cx) * nx + (p[1] - cy) * ny < 0) { nx = -nx; ny = -ny; }
      light.push(0.5 + 0.5 * (nx * -0.55 + ny * -0.83));
      len.push(l);
    }
    return obstacle(poly, cx, cy, Math.ceil(r * 1.15) + 4, 1.16, function (wx, wy, x, y) {
      const a = Math.atan2(wy - ay, wx - ax);
      let f = 0;
      for (let i = 0; i < m; i++) { const w = wrap(ang[(i + 1) % m] - ang[i]); if (w > 0 && wrap(a - ang[i]) < w) { f = i; break; } }
      const p = poly[f], q = poly[(f + 1) % m];
      const de = Math.abs((q[0] - p[0]) * (wy - p[1]) - (q[1] - p[1]) * (wx - p[0])) / (len[f] || 1);   // distance au bord de la facette
      const rim = 1 - Math.min(1, de / (r * 0.5));
      const d = (BAYER[((y & 3) << 2) | (x & 3)] + 0.5) / 16 - 0.5;
      const t = light[f] * 0.85 + rim * 0.15 + d * 0.26;
      return t < 0.36 ? ICE_D : t < 0.62 ? ICE_M : ICE_L;
    });
  }
  // banc de sable : lentille allongée, brune et mouchetée, lisière sombre en bas, claire en haut
  function makeBank(cx, cy, r, rnd) {
    const a = r * (1.3 + rnd() * 0.5), b = r * (0.36 + rnd() * 0.14), n = 10 + Math.floor(rnd() * 4), raw = [];
    const tilt = (rnd() - 0.5) * 0.5, ct = Math.cos(tilt), st = Math.sin(tilt);
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.25, k = 0.86 + rnd() * 0.22;
      const x = Math.cos(t) * a * k, y = Math.sin(t) * b * k;
      raw.push([cx + x * ct - y * st, cy + x * st + y * ct]);
    }
    const poly = convexHull(raw);
    return obstacle(poly, cx, cy, Math.ceil(a * 1.3) + 3, 1.24, function (wx, wy) {
      if (!inside(poly, wx, wy + 1)) return UMBER;                       // lisière du bas
      if (!inside(poly, wx, wy - 1)) return BEIGE;                       // lisière du haut
      const h = hash(Math.round(wx), Math.round(wy), 57);
      return h < 0.2 ? UMBER : h < 0.36 ? WOOD : h < 0.44 ? BEIGE : BROWN;
    });
  }

  const KINDS = {
    ice:  { rmin: 14, rmax: 38, extra: 0, make: makeBerg },
    sand: { rmin: 12, rmax: 24, extra: 1, make: makeBank },   // un seul contact échoue : chenal un peu plus large
  };

  // l'obstacle tient-il dans le champ ? chenal libre, zones de départ et du cadre dégagées, pas de chevauchement
  function fits(st, ob) {
    const gap = st.hu.gap + KINDS[st.kind].extra;
    for (let i = 0; i < st.channel.length; i++) if (polyDist(ob.poly, st.channel[i][0], st.channel[i][1]) < gap) return false;
    if (polyDist(ob.poly, st.x0, st.y0) < 24) return false;
    if (polyDist(ob.poly, 10, st.gy) < 38) return false;
    if (ob.maxx > FIELD - 2) return false;
    for (let i = 0; i < st.bergs.length; i++) {
      const o = st.bergs[i];
      if (Math.hypot(ob.cx - o.cx, ob.cy - o.cy) > ob.r + o.r + 3) continue;
      if (polysOverlap(scaled(ob.poly, ob.cx, ob.cy, 1 + 3 / ob.r), o.poly)) return false;
    }
    return true;
  }

  // opts : { kind, model, cls, color, cond, seed }
  function create(opts) {
    opts = opts || {};
    const kind = KINDS[opts.kind] ? opts.kind : 'ice';
    const id = HULLS[opts.model] ? opts.model : (opts.cls === 1 ? 'caboteur' : opts.cls === 2 ? 'cargo' : 'grand');
    const hu = HULLS[id], rnd = rng((opts.seed >>> 0) || 733);
    const sx = 232, sy = 24 + Math.floor(rnd() * 38), gy = 46 + Math.floor(rnd() * 108);
    const st = {
      kind: kind, id: id, hu: hu, twin: hu.twin, color: opts.color || '#e4572e', cond: opts.cond == null ? 100 : opts.cond,
      x: sx, y: sy, a: -Math.PI / 2, v: 0, w: 0, order: 0, hits: 0, t: 0, cool: 0, flash: 0, over: null, msg: '',
      x0: sx, y0: sy, gy: gy, frame: { x: 0, y: gy - 17, w: 22, h: 34 }, bergs: [], channel: [],
    };
    // chenal sinueux du départ au cadre bleu : toujours libre, sur une demi-largeur gap
    const phi = rnd() * Math.PI * 2, n = 60, lx = sx - 10;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      st.channel.push([sx - lx * t, sy + (gy - sy) * t + hu.amp * Math.sin(Math.PI * t) * Math.sin(2 * Math.PI * hu.waves * t + phi)]);
    }
    const K = KINDS[kind];
    let tries = 0;
    while (st.bergs.length < hu.n && tries++ < 1500) {
      const r = K.rmin + rnd() * (K.rmax - K.rmin), cx = -10 + rnd() * (FIELD + 10), cy = -10 + rnd() * (H + 20);
      const ob = K.make(cx, cy, r, rnd);
      if (fits(st, ob)) st.bergs.push(ob);
    }
    return st;
  }

  function update(st, inp, dt) {
    if (st.over) return;
    dt = Math.min(0.05, dt);
    st.t += dt;
    const hu = st.hu;
    // machine : en avant, marche arrière, freinage actif si on contre la vitesse, traîne sinon
    const th = inp.fwd ? 1 : inp.back ? -1 : 0;
    st.order = th;
    if (th) {
      if (st.v !== 0 && Math.sign(st.v) !== th) st.v -= Math.sign(st.v) * hu.brake * dt;
      else st.v += th * (th > 0 ? hu.acc : hu.acc * 0.7) * dt;
    } else st.v *= Math.exp(-0.5 * dt);
    if (Math.abs(st.v) < 0.05) st.v = 0;
    st.v = Math.max(-hu.vmax * 0.4, Math.min(hu.vmax, st.v));
    // barre : efficace avec de l'erre, inversée en marche arrière ; double gouvernail = réponse rapide, même presque à l'arrêt
    const dir = inp.left ? -1 : inp.right ? 1 : 0;
    const eff = Math.min(1, Math.abs(st.v) / 7 + (hu.twin ? 0.55 : 0.15));
    const target = dir * hu.turn * eff * (st.v < -0.5 ? -1 : 1);
    st.w += (target - st.w) * (1 - Math.exp(-dt / hu.lag));
    st.a = wrap(st.a + st.w * dt);
    // déplacement (a = 0 : nez vers le haut)
    let nx = st.x + Math.sin(st.a) * st.v * dt, ny = st.y - Math.cos(st.a) * st.v * dt;
    // bords du champ : rebond amorti, sans choc compté
    const m = hu.len / 2;
    if (nx < m) { nx = m; if (st.v > 0) st.v *= -0.3; }
    if (nx > FIELD - m) { nx = FIELD - m; if (st.v > 0) st.v *= -0.3; }
    if (ny < m) { ny = m; if (st.v > 0) st.v *= -0.3; }
    if (ny > H - m) { ny = H - m; if (st.v > 0) st.v *= -0.3; }
    // obstacles
    const fx = Math.sin(st.a), fy = -Math.cos(st.a), hl = hu.len / 2 - 0.5, hw = hu.hw - 0.3;
    for (let i = 0; i < st.bergs.length; i++) {
      const b = st.bergs[i];
      if (Math.hypot(nx - b.cx, ny - b.cy) > b.r + hu.len / 2 + 2) continue;
      const hit = satRectPoly(nx, ny, fx, fy, hl, hw, b.poly);
      if (!hit) continue;
      if (st.kind === 'sand') {
        // hauts-fonds : le navire s'échoue, arrêt net
        st.x = nx + hit.nx * (hit.depth + 0.5); st.y = ny + hit.ny * (hit.depth + 0.5);
        st.v = 0; st.w = 0; st.hits = 1; st.flash = 0.35;
        st.over = 'fail'; st.msg = M('Échouage ! La coque est endommagée : les remorqueurs dégagent le navire.');
        return;
      }
      // glaces : on repousse le navire hors du glaçon, il repart en arrière, amorti
      nx += hit.nx * (hit.depth + 0.5); ny += hit.ny * (hit.depth + 0.5);
      st.v = -st.v * 0.35; st.w = 0;
      if (st.cool <= 0) { st.hits++; st.cool = 0.9; st.flash = 0.35; }
    }
    st.x = nx; st.y = ny;
    if (st.cool > 0) st.cool -= dt;
    if (st.flash > 0) st.flash -= dt;
    const fr = st.frame;
    if (st.x <= fr.w && st.y >= fr.y - 2 && st.y <= fr.y + fr.h + 2) {
      st.over = 'ok';
      st.msg = st.kind === 'sand' ? M('Hauts-fonds franchis sans toucher le fond !')
        : st.hits ? M('Champ traversé avec ') + st.hits + ' choc' + (st.hits > 1 ? 's' : '') + M(' : la coque a trinqué.') : M('Champ traversé sans toucher la glace !');
      return;
    }
    if (st.hits >= MAX_HITS) { st.over = 'fail'; st.msg = M('La coque a trop cogné : il faut appeler les remorqueurs.'); return; }
    if (st.t >= LIMIT) { st.over = 'fail'; st.msg = st.kind === 'sand' ? M('Temps écoulé : la marée baisse, il faut appeler les remorqueurs.') : M('Temps écoulé : le navire est pris dans les glaces.'); }
  }

  // --- entrées (mêmes touches que les autres manœuvres)
  const BITS = { fwd: 1, back: 2, left: 4, right: 8 };
  function maskOf(inp) {
    let m = 0;
    for (const k in BITS) if (inp && inp[k]) m |= BITS[k];
    return m;
  }
  function inpOf(mask) {
    const m = mask | 0;
    return { fwd: !!(m & BITS.fwd), back: !!(m & BITS.back), left: !!(m & BITS.left), right: !!(m & BITS.right) };
  }
  function rleOf(masks) {
    const out = [];
    for (let i = 0; i < masks.length; i++) {
      const m = masks[i];
      if (out.length && out[out.length - 1][0] === m) out[out.length - 1][1]++;
      else out.push([m, 1]);
    }
    return out;
  }
  function rleOfSteps(steps) {
    const out = [];
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i], m = s[0] | 0, n = Math.max(1, Math.min(MAX_STEPS, s[1] | 0));
      if (out.length && out[out.length - 1][0] === m) out[out.length - 1][1] += n;
      else out.push([m, n]);
    }
    return out;
  }

  // Rejoue la traversée du champ : c'est le serveur qui décide du résultat et des chocs (revue C2).
  function replay(opts, steps) {
    const st = create(opts);
    const list = rleOfSteps(Array.isArray(steps) ? steps : []);
    let total = 0;
    for (let i = 0; i < list.length; i++) {
      const inp = inpOf(list[i][0]), n = list[i][1];
      for (let k = 0; k < n; k++) {
        if (st.over) break;
        if (++total > MAX_STEPS) break;
        update(st, inp, DT);
      }
      if (st.over) break;
    }
    return { over: st.over, t: st.t, hits: st.hits, steps: total, state: st };
  }

  return {
    W: W, H: H, FIELD: FIELD, LIMIT: LIMIT, MAX_HITS: MAX_HITS, DT: DT, MAX_STEPS: MAX_STEPS,
    HULLS: HULLS, KINDS: KINDS,
    create: create, update: update, maskOf: maskOf, inpOf: inpOf, rleOf: rleOf, replay: replay,
    inside: inside, scaled: scaled, hash: hash, rng: rng, wrap: wrap,
  };
});

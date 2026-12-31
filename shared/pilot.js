/* Escales — manœuvre de port : physique partagée (serveur + navigateur).
   Le serveur rejoue les entrées du capitaine : le résultat n'est plus déclaré par le client (revue C2).
   mode 'in'  : accoster — amener le navire dans la zone bleue, face à la flèche, à l'arrêt.
   mode 'out' : sortir — quitter le poste et franchir la fenêtre bleue du chenal (marche arrière permise).
   Chaque port a son plan : la terre (quais, appontements), le chenal et le poste d'accostage
   sont tirés du nom du port, donc le serveur et le client dessinent et rejouent la même carte.
   Les entrées sont enregistrées en pas fixes (DT) et envoyées au serveur sous forme de
   tranches (masque, nombre de pas) : le serveur rejoue exactement la même simulation. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PILOT = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const M = (typeof module === 'object' && module.exports ? require('./i18n.js') : self.I18N).M;

  const W = 320, H = 200, HUD = 258;   // la colonne d'instruments occupe la droite de l'écran
  const LIMIT = 45;      // secondes
  const DT = 1 / 60;      // pas de simulation (fixe : le rejeu serveur doit tomber juste)
  const MAX_STEPS = 60 * (LIMIT + 5);   // garde-fou : pas plus de 50 s de simulation

  // ---------- graine : le plan d'un port est tiré de son nom
  function fnv(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function rngOf(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Plan de port : la terre (rives en escalier, appont), le chenal, le poste d'accostage, les départs.
  // La terre est rasterisée dans un masque : serveur et client voient la même carte, bit pour bit.
  const SEG = 16;            // largeur des marches de la rive
  function planOf(portId) {
    const id = String(portId || 'port');
    const rnd = rngOf(fnv('plan:' + id));
    const top = 14 + Math.floor(rnd() * 10);
    const left = 14 + Math.floor(rnd() * 10);
    const right = HUD - 10 - Math.floor(rnd() * 14);
    const bottom = 166 + Math.floor(rnd() * 14);
    // le chenal : quelques marches de large, vers le bas de l'écran
    const cs = 4 + Math.floor(rnd() * 3);            // nombre de marches (largeur du chenal)
    const ci = 2 + Math.floor(rnd() * Math.max(1, Math.floor((HUD - 4) / SEG) - cs - 2));
    const win = { x0: ci * SEG, x1: (ci + cs) * SEG };
    // poste d'accostage : le long du quai du haut, nez à gauche ou à droite
    const bw = 70 + Math.floor(rnd() * 22);
    const minX = left + 16, maxX = right - bw - 16;
    const bx = Math.round(minX + rnd() * Math.max(1, maxX - minX));
    const nose = rnd() < 0.5 ? -1 : 1;
    const berth = { x0: bx, x1: bx + bw, y0: top + 4, y1: top + 34, a: nose * Math.PI / 2 };
    // les rives : la terre avance et recule par marches
    const nX = Math.ceil(HUD / SEG), nY = Math.ceil(H / SEG);
    const topD = [], leftD = [], rightD = [], botD = [];
    for (let i = 0; i < nX; i++) topD.push(Math.max(8, top + (Math.floor(rnd() * 3) - 1) * 6));
    for (let i = 0; i < nY; i++) { leftD.push(Math.max(8, left + (Math.floor(rnd() * 3) - 1) * 6)); rightD.push(Math.max(8, right - HUD + (Math.floor(rnd() * 3) - 1) * 6)); }
    for (let i = 0; i < nX; i++) botD.push(Math.max(6, (H - bottom) + (Math.floor(rnd() * 3) - 1) * 6));   // épaisseur du quai du bas
    // le poste doit avoir une rive plate devant lui
    for (let i = 0; i < nX; i++) if (i * SEG + SEG > berth.x0 - 8 && i * SEG < berth.x1 + 8) topD[i] = top;
    // le chenal : pas de terre en bas
    for (let i = ci; i < ci + cs && i < nX; i++) botD[i] = 0;
    // rasterisation de la terre
    const mask = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      const lw = leftD[Math.min(nY - 1, (y / SEG) | 0)], rw = rightD[Math.min(nY - 1, (y / SEG) | 0)];
      for (let x = 0; x < HUD; x++) {
        let terre = false;
        if (y < topD[Math.min(nX - 1, (x / SEG) | 0)]) terre = true;
        else if (x < lw) terre = true;
        else if (x > HUD - rw) terre = true;
        else if (y > H - botD[Math.min(nX - 1, (x / SEG) | 0)]) terre = true;
        if (terre) mask[y * W + x] = 1;
      }
    }
    // une crique : un coin de terre tranche la bassin en diagonale
    const w0 = 26 + Math.floor(rnd() * 34);
    const slope = 0.7 + rnd() * 0.9;
    const coins = [0, 1, 2, 3];
    for (let i = coins.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = coins[i]; coins[i] = coins[j]; coins[j] = t; }
    for (let ci = 0; ci < coins.length; ci++) {
      const c = coins[ci];
      if (c === 0 && bx - 26 < w0) continue;                       // haut-gauche : pas sur le poste
      if (c === 1 && bx + bw + 26 > HUD - w0) continue;             // haut-droit
      if (c === 2 && win.x0 - 26 < w0) continue;                    // bas-gauche : pas sur le chenal
      if (c === 3 && win.x1 + 26 > HUD - w0) continue;              // bas-droit
      for (let y = 0; y < H; y++) for (let x = 0; x < HUD; x++) {
        let t = false;
        if (c === 0 && y < w0 * slope && x < w0 - y / slope) t = true;
        if (c === 1 && y < w0 * slope && x > HUD - w0 + y / slope) t = true;
        if (c === 2 && y > H - w0 * slope && x < w0 - (H - y) / slope) t = true;
        if (c === 3 && y > H - w0 * slope && x > HUD - w0 + (H - y) / slope) t = true;
        if (t) mask[y * W + x] = 1;
      }
      break;
    }
    // un appont au quai, du côté vers lequel on pointe : il ne barre jamais l'entrée du poste
    const piers = [];
    if (rnd() < 0.85) {
      const len = 16 + Math.floor(rnd() * 20);
      const depth = 14 + Math.floor(rnd() * 16);
      const px = nose < 0 ? berth.x0 - 12 - len : berth.x1 + 12;
      if (px > left + 4 && px + len < right - 4) {
        for (let y = top; y < top + depth; y++) for (let x = px; x < px + len; x++) if (x >= 0 && x < HUD && y < H) mask[y * W + x] = 1;
        piers.push({ x0: px, x1: px + len, side: nose, depth: depth });
      }
    }
    const plan = {
      id: id, seed: fnv('plan:' + id), mask: mask,
      top: top, left: left, right: right, bottom: bottom,
      berth: berth, win: win, piers: piers,
    };
    plan.startIn = { x: Math.round((win.x0 + win.x1) / 2), y: Math.min(H - 7, bottom + 14), a: 0 };
    plan.startOut = { x: Math.round((berth.x0 + berth.x1) / 2), y: berth.y0 + 15, a: berth.a };
    return plan;
  }

  function wrapAngle(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

  function create(mode, opts) {
    opts = opts || {};
    const out = mode === 'out';
    const plan = opts.plan || planOf(opts.port);
    const s = out ? plan.startOut : plan.startIn;
    return {
      mode: out ? 'out' : 'in', x: s.x, y: s.y, a: s.a,
      v: 0, vx: 0, thruster: !!opts.thruster, bump: 0, t: 0, over: null, msg: '',
      plan: plan, mask: plan.mask, berth: plan.berth, win: plan.win,
    };
  }

  function update(st, inp, dt) {
    if (st.over) return;
    dt = Math.min(0.05, dt);
    st.t += dt;
    // machine : poussée, freinage actif si on contre la vitesse, traîne sinon
    const thrust = inp.fwd ? 1 : inp.back ? -1 : 0;
    if (thrust) {
      if (st.v !== 0 && Math.sign(st.v) !== thrust) st.v *= Math.exp(-2.4 * dt);
      else st.v += thrust * (thrust > 0 ? 10 : -7) * dt;
    } else {
      st.v *= Math.exp(-1.2 * dt);
    }
    if (Math.abs(st.v) < 0.05) st.v = 0;
    st.v = Math.max(-13, Math.min(22, st.v));
    // barre : efficace quand le navire a de l'erre (et inversée en marche arrière)
    const eff = Math.min(1, Math.abs(st.v) / 8 + 0.18);
    const dir = inp.left ? -1 : inp.right ? 1 : 0;
    if (dir) st.a = wrapAngle(st.a + dir * 1.15 * eff * dt * (st.v >= 0 ? 1 : -1));
    // propulseur transversal (grands navires seulement) : poussée latérale amortie
    const lat = (inp.tr ? 1 : 0) - (inp.tl ? 1 : 0);
    if (st.thruster && lat) st.vx += lat * 14 * dt;
    else st.vx *= Math.exp(-3 * dt);
    st.vx = Math.max(-9, Math.min(9, st.vx));
    if (Math.abs(st.vx) < 0.03) st.vx = 0;
    // déplacement (a = 0 : nez vers le haut de l'écran) ; le propulseur pousse vers tribord (droite du navire)
    let nx = st.x + Math.sin(st.a) * st.v * dt + Math.cos(st.a) * st.vx * dt;
    let ny = st.y - Math.cos(st.a) * st.v * dt + Math.sin(st.a) * st.vx * dt;
    // la terre du plan : on longe le quai plutôt que de s'y écraser
    let hit = false;
    const terre = function (x, y) {
      if (x < 0 || x >= HUD || y < 0 || y >= H) return false;
      return st.mask[(y | 0) * W + (x | 0)] === 1;
    };
    if (terre(nx, ny)) {
      hit = true;
      if (!terre(nx, st.y)) ny = st.y;               // on glisse le long de la rive
      else if (!terre(st.x, ny)) nx = st.x;
      else { nx = st.x; ny = st.y; }
    }
    // les bords de l'écran
    if (nx < 3) { nx = 3; hit = true; }
    else if (nx > HUD - 3) { nx = HUD - 3; hit = true; }
    if (ny < 3) { ny = 3; hit = true; }
    else if (ny > H - 3) { ny = H - 3; hit = true; }
    if (hit) {
      if (Math.abs(st.v) > 3 || Math.abs(st.vx) > 2) st.bump++;
      st.x = nx; st.y = ny;
      st.v = -st.v * 0.3; st.vx = -st.vx * 0.3;
      if (st.bump >= 4) { st.over = 'fail'; st.msg = M('La coque a trop cogné : les remorqueurs prennent le relais.'); return; }
    } else { st.x = nx; st.y = ny; }
    // réussite
    const outMode = st.mode === 'out';
    if (outMode) {
      // sortie : le navire a franchi le chenal (peu importe le sens, marche arrière comprise)
      if (st.y > st.plan.bottom + 2 && st.x > st.win.x0 && st.x < st.win.x1) { st.over = 'ok'; st.msg = M('Fenêtre franchie : le large est à toi.'); return; }
    } else {
      // accostage : dans la zone, nez dans le sens de la flèche, quasi à l'arrêt
      const b = st.berth;
      const inBerth = st.x >= b.x0 && st.x <= b.x1 && st.y >= b.y0 && st.y <= b.y1;
      const aligned = Math.abs(wrapAngle(st.a - b.a)) < 0.38;
      if (inBerth && aligned && Math.abs(st.v) < 4) { st.over = 'ok'; st.msg = M('Accosté ! Le port est à toi.'); return; }
    }
    if (st.t >= LIMIT) { st.over = 'fail'; st.msg = outMode ? M('Temps écoulé : les remorqueurs sortent le navire.') : M('Temps écoulé : les remorqueurs accostent le navire.'); }
  }

  const BITS = { fwd: 1, back: 2, left: 4, right: 8, tl: 16, tr: 32 };
  function maskOf(inp) {
    let m = 0;
    for (const k in BITS) if (inp && inp[k]) m |= BITS[k];
    return m;
  }
  function inpOf(mask) {
    const m = mask | 0;
    return { fwd: !!(m & BITS.fwd), back: !!(m & BITS.back), left: !!(m & BITS.left), right: !!(m & BITS.right), tl: !!(m & BITS.tl), tr: !!(m & BITS.tr) };
  }

  // compresse une suite de masques en tranches [masque, nombre de pas]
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

  // Rejoue une manœuvre : c'est le serveur qui décide (revue C2).
  // steps : suite de [masque, nombre de pas]. Sans trace, la manœuvre compte comme ratée.
  function replay(mode, steps, opts) {
    const st = create(mode, opts);
    const list = rleOfSteps(Array.isArray(steps) ? steps : []);
    let total = 0;
    for (let i = 0; i < list.length; i++) {
      const mask = list[i][0], n = list[i][1];
      const inp = inpOf(mask);
      for (let k = 0; k < n; k++) {
        if (st.over) break;
        if (++total > MAX_STEPS) break;
        update(st, inp, DT);
      }
      if (st.over) break;
    }
    return { over: st.over, t: st.t, bump: st.bump, steps: total, state: st };
  }

  const DEFAULT = planOf('');
  return {
    W: W, H: H, HUD: HUD, LIMIT: LIMIT, DT: DT, MAX_STEPS: MAX_STEPS,
    planOf: planOf, DEFAULT: DEFAULT,
    BERTH: DEFAULT.berth, WIN: DEFAULT.win, BASIN: { x0: DEFAULT.left, y0: DEFAULT.top, x1: DEFAULT.right, y1: DEFAULT.bottom },
    create: create, update: update, maskOf: maskOf, inpOf: inpOf, rleOf: rleOf, rleOfSteps: rleOfSteps, replay: replay,
  };
});
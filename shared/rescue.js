/* Escales — sauvetage en mer : physique partagée (serveur + navigateur).
   Un radeau dérive : on l'approche, puis on tient sa vitesse et son cap pour repêcher le naufragé.
   Comme pour la manœuvre de port, le serveur rejoue les entrées du capitaine (revue C2). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RESCUE = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const M = (typeof module === 'object' && module.exports ? require('./i18n.js') : self.I18N).M;

  const W = 320, H = 200;
  const LIMIT = 45;     // secondes
  const RANGE = 42;     // portée de repêchage (px)
  const HOLD = 1.2;     // secondes à tenir vitesse et cap du radeau
  const VTOL = 1;       // écart de vitesse toléré (px/s)
  const ATOL = 0.4;     // écart de cap toléré (radians)
  const DT = 1 / 60;
  const MAX_STEPS = 60 * (LIMIT + 5);

  function wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

  function create() {
    return {
      x: 84, y: 152, a: 0, v: 0,
      raft: { x: 196, y: 46, a: 2.4, v: 3.2 },
      t: 0, hold: 0, inRange: false, cap: '=', vit: '=', dist: 0, over: null, msg: '',
    };
  }

  function update(st, inp, dt) {
    if (st.over) return;
    dt = Math.min(0.05, dt);
    st.t += dt;
    // machine : en avant jusqu'à 20, freinage plus sec, marche arrière lente, traîne sinon
    if (inp.fwd) st.v += 9 * dt;
    else if (inp.back) st.v += (st.v > 0 ? -12 : -6) * dt;
    else st.v *= Math.exp(-0.35 * dt);
    if (Math.abs(st.v) < 0.04) st.v = 0;
    st.v = Math.max(-6, Math.min(20, st.v));
    // barre : plus efficace avec de l'erre, inversée en marche arrière
    const dir = inp.left ? -1 : inp.right ? 1 : 0;
    if (dir) st.a = wrap(st.a + dir * (0.6 + 0.8 * Math.min(1, Math.abs(st.v) / 8)) * dt * (st.v >= 0 ? 1 : -1));
    // déplacement (a = 0 : nez vers le haut)
    st.x += Math.sin(st.a) * st.v * dt;
    st.y -= Math.cos(st.a) * st.v * dt;
    // bords de la zone : rebond amorti (le navire comme le radeau)
    const m = 8;
    if (st.x < m || st.x > W - m) { st.x = Math.max(m, Math.min(W - m, st.x)); st.a = wrap(-st.a); st.v *= 0.4; }
    if (st.y < m || st.y > H - m) { st.y = Math.max(m, Math.min(H - m, st.y)); st.a = wrap(Math.PI - st.a); st.v *= 0.4; }
    // le radeau dérive à sa vitesse et à son cap, en rebondissant doucement sur les bords
    const r = st.raft;
    r.x += Math.sin(r.a) * r.v * dt;
    r.y -= Math.cos(r.a) * r.v * dt;
    if (r.x < 14 || r.x > W - 14) { r.a = wrap(Math.PI - r.a); r.x = Math.max(14, Math.min(W - 14, r.x)); }
    if (r.y < 14 || r.y > H - 14) { r.a = wrap(-r.a); r.y = Math.max(14, Math.min(H - 14, r.y)); }
    // distance et consignes
    const dx = r.x - st.x, dy = r.y - st.y, dist = Math.sqrt(dx * dx + dy * dy);
    st.dist = Math.round(dist);
    st.inRange = dist <= RANGE;
    if (!st.inRange) {
      // approche : mettre le cap sur le radeau, à une allure raisonnable
      const toRaft = Math.atan2(dx, -dy), d = wrap(toRaft - st.a);
      st.cap = d < -0.12 ? '<' : d > 0.12 ? '>' : '=';
      const targetV = 8, dv = targetV - st.v;
      st.vit = dv > 0.8 ? '+' : dv < -0.8 ? '-' : '=';
      st.hold = 0;
    } else {
      // à portée : même cap et même vitesse que le radeau, à tenir
      const d = wrap(r.a - st.a), dv = r.v - st.v;
      st.cap = d < -0.22 ? '<' : d > 0.22 ? '>' : '=';
      st.vit = dv > VTOL * 0.7 ? '+' : dv < -VTOL * 0.7 ? '-' : '=';
      if (Math.abs(d) <= ATOL && Math.abs(dv) <= VTOL) st.hold += dt;
      else st.hold = Math.max(0, st.hold - dt * 2);
      if (st.hold >= HOLD) { st.over = 'ok'; st.msg = M('Naufragé repêché ! Le quart hisse le radeau à bord.'); return; }
    }
    if (st.t >= LIMIT) { st.over = 'fail'; st.msg = M('Temps écoulé : le radeau et son naufragé s\'éloignent.'); }
  }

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

  // Rejoue le sauvetage : c'est le serveur qui décide (revue C2).
  function replay(steps) {
    const st = create();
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
    return { over: st.over, t: st.t, hold: st.hold, steps: total, state: st };
  }

  return {
    W: W, H: H, LIMIT: LIMIT, RANGE: RANGE, HOLD: HOLD, VTOL: VTOL, ATOL: ATOL, DT: DT, MAX_STEPS: MAX_STEPS,
    create: create, update: update, maskOf: maskOf, inpOf: inpOf, rleOf: rleOf, replay: replay,
  };
});

/* Escales — pilote automatique : trouve une trace d'entrées qui mène à bien une manœuvre.
   Sert aux tests (le serveur rejoue la trace) et aux outils de capture.
   Le même code de simulation est partagé : /shared/pilot.js.
   Le pilote reprend la méthode de l'outil d'arrivée : viser le poste d'accostage, puis
   s'aligner et STOPPER dans la zone bleue. */
'use strict';
const PILOT = require('../shared/pilot.js');

const BERTH = PILOT.BERTH, WIN = PILOT.WIN, BASIN = PILOT.BASIN;
const BITS = { fwd: 1, back: 2, left: 4, right: 8, tl: 16, tr: 32 };

function angDiff(want, a) { return Math.atan2(Math.sin(want - a), Math.cos(want - a)); }

// Commande de pilotage pour un état donné (le plan du port est dans l'état)
function control(st, mode) {
  const inp = { fwd: false, back: false, left: false, right: false, tl: false, tr: false };
  const plan = st.plan || PILOT.DEFAULT, berth = st.berth, win = st.win;
  if (mode === 'out') {
    // sortir : on descend sous les apponts, on se cale sur le chenal, puis on franchit
    const cx = (win.x0 + win.x1) / 2;
    const bx = (berth.x0 + berth.x1) / 2;
    let want, fast;
    if (!st.phase) {
      want = Math.atan2(bx - st.x, -((plan.bottom - 30) - st.y));   // on descend sous les apponts
      fast = true;
      if (st.y > plan.bottom - 40) st.phase = 1;
    } else if (st.phase === 1) {
      want = Math.atan2(cx - st.x, -((plan.bottom - 24) - st.y));   // on se cale sur le chenal
      fast = true;
      if (Math.abs(st.x - cx) < 8) st.phase = 2;
    } else {
      want = Math.atan2(cx - st.x, -((plan.bottom + 30) - st.y));   // on franchit
      fast = true;
    }
    const d = angDiff(want, st.a);
    inp.left = d < -0.04; inp.right = d > 0.04;
    inp.fwd = Math.abs(d) < 0.6 ? true : st.v < 8;
    inp.back = st.v > 16;
  } else {
    // accoster : on sort du chenal, on appelle le poste par le côté, on se met en travers, puis on stoppe
    const b = berth;
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const dirx = Math.sin(b.a);
    const ex = cx - dirx * ((b.x1 - b.x0) / 2 + 34);   // le point d'appel, du côté de l'approche
    const inBand = st.y > b.y0 - 8 && st.y < b.y1 + 8;
    const inBerth = st.x > b.x0 && st.x < b.x1 && st.y > b.y0 && st.y < b.y1;
    let want, fast;
    if (!st.phase) {
      // 1. on remonte le chenal tout droit
      want = Math.atan2((win.x0 + win.x1) / 2 - st.x, -((plan.bottom - 26) - st.y));
      fast = true;
      if (st.y < plan.bottom - 18) st.phase = 1;
    } else if (st.phase === 1) {
      // 2. on appelle le poste par le côté
      want = Math.atan2(ex - st.x, -(cy - st.y));
      fast = true;
      if (inBand && Math.hypot(ex - st.x, cy - st.y) < 30) st.phase = 2;
    } else {
      // 3. on se met en travers et on stoppe dans le poste
      want = b.a; fast = false;
      if (st.y < b.y0 - 6 || st.y > b.y1 + 6) { want = Math.atan2(0, -(cy - st.y)); fast = true; }
    }
    const d = angDiff(want, st.a);
    inp.left = d < -0.05; inp.right = d > 0.05;
    if (fast) inp.fwd = Math.abs(d) > 1 ? st.v < 7 : true;
    else inp.fwd = !inBerth && (Math.abs(d) < 0.3 ? st.v < 6 : st.v < 3);
    inp.back = st.v > 12;
  }
  let m = 0;
  for (const k in BITS) if (inp[k]) m |= BITS[k];
  return m;
}

// Trace d'entrées qui mène à bien la manœuvre (rejouable par le serveur)
function autoTrace(mode, opts) {
  opts = opts || {};
  const st = PILOT.create(mode, { thruster: !!opts.thruster, port: opts.port });
  const masks = [];
  for (let i = 0; i < PILOT.MAX_STEPS && !st.over; i++) {
    const m = control(st, mode);
    masks.push(m);
    PILOT.update(st, PILOT.inpOf(m), PILOT.DT);
  }
  return { steps: PILOT.rleOf(masks), masks: masks, over: st.over, t: st.t, state: st };
}

// ---------- sauvetage : approche du radeau, puis même cap et même vitesse
function rescueControl(st) {
  const inp = { fwd: false, back: false, left: false, right: false };
  const r = st.raft;
  const dx = r.x - st.x, dy = r.y - st.y;
  const want = st.inRange ? r.a : Math.atan2(dx, -dy);
  const d = angDiff(want, st.a);
  inp.left = d < -0.05; inp.right = d > 0.05;
  const targetV = st.inRange ? r.v : 8;
  const dv = targetV - st.v;
  inp.fwd = dv > 0.2; inp.back = dv < -0.2;
  let m = 0;
  for (const k in BITS) if (inp[k]) m |= BITS[k];
  return m;
}

function autoRescueTrace() {
  const RESCUE = require('../shared/rescue.js');
  const st = RESCUE.create();
  const masks = [];
  for (let i = 0; i < RESCUE.MAX_STEPS && !st.over; i++) {
    const m = rescueControl(st);
    masks.push(m);
    RESCUE.update(st, RESCUE.inpOf(m), RESCUE.DT);
  }
  return { steps: RESCUE.rleOf(masks), masks: masks, over: st.over, t: st.t, state: st };
}

// ---------- champ de mer : suivre le chenal (toujours libre) jusqu'au cadre bleu
function fieldControl(st) {
  const inp = { fwd: false, back: false, left: false, right: false };
  const ch = st.channel;
  // point du chenal le plus proche, puis on vise un peu plus loin
  let best = 0, bd = Infinity;
  for (let i = 0; i < ch.length; i++) {
    const d = Math.hypot(ch[i][0] - st.x, ch[i][1] - st.y);
    if (d < bd) { bd = d; best = i; }
  }
  const tgt = ch[Math.min(ch.length - 1, best + 2)];
  const want = Math.atan2(tgt[0] - st.x, -(tgt[1] - st.y));
  const d = angDiff(want, st.a);
  inp.left = d < -0.04; inp.right = d > 0.04;
  inp.fwd = true;
  let m = 0;
  for (const k in BITS) if (inp[k]) m |= BITS[k];
  return m;
}

function autoFieldTrace(opts) {
  const FIELD = require('../shared/field.js');
  const st = FIELD.create(opts);
  const masks = [];
  for (let i = 0; i < FIELD.MAX_STEPS && !st.over; i++) {
    const m = fieldControl(st);
    masks.push(m);
    FIELD.update(st, FIELD.inpOf(m), FIELD.DT);
  }
  return { steps: FIELD.rleOf(masks), masks: masks, over: st.over, t: st.t, hits: st.hits, state: st };
}

// ---------- champ de mer : variante « crash » : on fonce sur un obstacle (chocs, echouage)
// On essaie chaque obstacle et on garde la trace qui fait le plus de dégâts.
function fieldCrashControl(st, target) {
  const inp = { fwd: false, back: false, left: false, right: false };
  const fx = Math.sin(st.a), fy = -Math.cos(st.a);
  let want = st.a;
  if (target) {
    const dx = target.cx - st.x, dy = target.cy - st.y;
    // on vise l'obstacle, sauf s'il est derrière : on tourne alors vers le plus proche devant
    if (dx * fx + dy * fy > -0.2 * Math.hypot(dx, dy)) want = Math.atan2(dx, -dy);
  }
  const d = angDiff(want, st.a);
  inp.left = d < -0.04; inp.right = d > 0.04;
  inp.fwd = true;
  let m = 0;
  for (const k in BITS) if (inp[k]) m |= BITS[k];
  return m;
}

function crashAgainst(st0, target) {
  const FIELD = require('../shared/field.js');
  const st = Object.assign({}, st0);
  const masks = [];
  for (let i = 0; i < FIELD.MAX_STEPS && !st.over; i++) {
    const m = fieldCrashControl(st, target);
    masks.push(m);
    FIELD.update(st, FIELD.inpOf(m), FIELD.DT);
  }
  return { masks: masks, over: st.over, hits: st.hits, t: st.t };
}

function autoFieldCrash(opts) {
  const FIELD = require('../shared/field.js');
  const base = FIELD.create(opts);
  let best = crashAgainst(base, null);
  for (let i = 0; i < base.bergs.length; i++) {
    const r = crashAgainst(base, base.bergs[i]);
    if (r.hits > best.hits) best = r;
  }
  return { steps: FIELD.rleOf(best.masks), masks: best.masks, over: best.over, t: best.t, hits: best.hits, state: base };
}

module.exports = { autoTrace: autoTrace, control: control, autoRescueTrace: autoRescueTrace, rescueControl: rescueControl, autoFieldTrace: autoFieldTrace, fieldControl: fieldControl, autoFieldCrash: autoFieldCrash, fieldCrashControl: fieldCrashControl };

/* Tests des règles (Ports of Call) : node --test test/game.test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const WORLD = require('../shared/world.js');
const GL = require('../shared/game.js');
const { Game, START, SHIPS } = GL;

const T0 = 1_700_000_000_000;
const DAY = 86400000;

function fresh(opts) { const g = new Game(Object.assign({ dayMs: DAY, now: T0, epoch: T0, seed: 42, calm: true, quick: true }, opts || {})); g.tick(T0); return g; }
function join(g, name, opts, now) { const j = g.join(name, null, now || T0, opts || {}); assert.equal(j.ok, true, j.error); return j.id; }
function ok(g, id, type, data, now) { const out = g.act(id, type, data, now || T0); assert.equal(out.ok, true, out.error); return out; }
function ship(p) { return p.ships[p.active || 0]; }
function model(s) { return SHIPS.filter((m) => m.id === s.id)[0]; }
function planOf(g, p, s, to, day) {
  return GL.planTrip(g.seed, p.id, s.uid, s.trips || 0, day || g.day, s.port, to, GL.shipSpeed(s), model(s).conso);
}
// le temps passe jour après jour, comme sur le serveur, jusqu'à la veille immédiate de l'arrivée (la météo peut la reculer)
function landing(g, s) {
  for (let k = 0; k < 400; k++) {
    const mid = (s.trip.t0 + s.trip.t1) / 2, midnight = g.epoch + g.day * g.dayMs + 1, end = s.trip.t1;
    const t = Math.min(end - 1, midnight, s.trip.told ? Infinity : mid + 1);
    g.order.forEach((i) => { g.players[i].lastOffice = t; });
    g.tick(t);
    if (t === end - 1 && s.trip.t1 === end) return end;
  }
  throw new Error('le navire n\'arrive jamais');
}
function goodOf(id) { return WORLD.GOODS.filter((x) => x.id === id)[0]; }
const { autoTrace, autoRescueTrace, autoFieldTrace, autoFieldCrash } = require('../tools/autopilot.js');
const TRACES = {};
// Trace d'entrees qui reussit la manoeuvre : c'est le serveur qui la rejoue (revue C2).
let RESCUE_TRACE = null;
// Trace de sauvetage rejouable par le serveur (revue C2)
function rescueSteps() {
  if (!RESCUE_TRACE) RESCUE_TRACE = autoRescueTrace().steps;
  return RESCUE_TRACE;
}
// Champs de mer : la disposition est tiree par le serveur (graine), le rejeu se fait chez lui (revue C2).
function fieldOpts(g, id, kind) {
  const s = ship(g.players[id]);
  const f = s.trip && s.trip[kind];
  if (!f) return null;
  return { kind: kind === 'ice' ? 'ice' : 'sand', model: s.id, cls: 1, color: '#e4572e', cond: s.cond, seed: f.seed };
}
function fieldTrace(g, id, kind, crash) {
  const o = fieldOpts(g, id, kind);
  const key = (crash ? 'crash:' : 'pass:') + kind + ':' + (o ? o.seed + ':' + o.model : 'x');
  if (!TRACES[key]) TRACES[key] = (crash ? autoFieldCrash : autoFieldTrace)(o).steps;
  return TRACES[key];
}
function fieldSteps(g, id, kind) { return fieldTrace(g, id, kind, false); }
function fieldCrashSteps(g, id, kind) { return fieldTrace(g, id, kind, true); }
function pilotSteps(g, id, mode) {
  const s = ship(g.players[id]);
  const md = SHIPS.filter((m) => m.id === s.id)[0];
  const port = (s.trip && s.trip.to) ? s.trip.to : (s.port || 'hambourg');
  const key = mode + ':' + port + (md && md.thruster ? 'T' : '');
  if (!TRACES[key]) TRACES[key] = autoTrace(mode, { thruster: !!(md && md.thruster), port: port }).steps;
  return TRACES[key];
}
// saute au jour d sans déclencher de vol (bureau contrôlé la veille)
function gotoDay(g, id, d) { const t = T0 + (d - 1) * DAY; g.act(id, 'office', {}, t - 1); g.tick(t + 1); assert.equal(g.day, d); }

test('Compagnie : nom, port d\'attache, capital, et pas de navire au départ', () => {
  const g = fresh();
  const a = g.join('  Léa<script>  ', null, T0, { company: '  Léa & Cie !! ', home: 'londres' });
  assert.equal(a.ok, true);
  const p = g.players[a.id];
  assert.equal(p.name, 'Léascript');
  assert.equal(p.company, 'Léa & Cie');
  assert.equal(p.port, 'londres');
  assert.equal(p.home, 'londres');
  assert.equal(p.money, START.money);
  assert.equal(p.ships.length, 0, 'on doit acheter un navire');
  assert.equal(p.stats.ports, 1, 'le port d\'attache compte comme premier port desservi');
  const snap = g.snapshot(T0, new Set([a.id])).players[0];
  assert.equal(snap.ship, null);
  assert.equal(snap.cls, 0, 'invisible sur la carte tant qu\'on n\'a pas de navire');
  assert.equal(snap.company, 'Léa & Cie');
  // port inconnu -> Hambourg ; compagnie par défaut
  const b = g.join('Tom', null, T0 + 1, { home: 'atlantide' });
  assert.equal(g.players[b.id].port, 'hambourg');
  assert.equal(g.players[b.id].company, 'Tom & Cie');
  // reprise par jeton, doublon
  const again = g.join('autre', a.token, T0 + 5);
  assert.equal(again.id, a.id); assert.equal(again.resumed, true);
  const c = g.join('Léascript', null, T0 + 6);
  assert.equal(g.players[c.id].name, 'Léascript 2');
  assert.equal(g.join('   ', null, T0).ok, false);
  assert.notEqual(g.players[a.id].color, g.players[c.id].color);
});

test('Le jeton n\'apparaît jamais dans l\'état public', () => {
  const g = fresh();
  const a = g.join('Léa', null, T0);
  const snap = JSON.stringify(g.snapshot(T0, new Set([a.id])));
  assert.ok(!snap.includes(a.token));
  assert.equal(JSON.parse(snap).players[0].online, true);
});

test('Offres de fret : une par port voisin, déterministes, marchandise demandée par la destination', () => {
  const g = fresh();
  const o1 = GL.offersFor(g.seed, 1, 'hambourg'), o2 = GL.offersFor(g.seed, 1, 'hambourg');
  assert.deepEqual(o1, o2);
  assert.equal(o1.length, WORLD.neighbors('hambourg').length);
  for (const o of o1) {
    assert.equal(o.id, 'hambourg>' + o.to);
    assert.ok(WORLD.neighbors('hambourg').includes(o.to));
    assert.ok(WORLD.portById(o.to).demands.includes(o.good), 'marchandise demandée à destination');
    assert.ok(o.qty >= 40 && o.qty <= 700 && (o.qty - 40) % 60 === 0);
    assert.ok(o.rate >= 3);
    assert.equal(o.total, o.qty * o.rate);
    assert.equal(o.danger, !!goodOf(o.good).danger);
  }
  assert.ok(WORLD.GOODS.some((x) => x.danger), 'il existe des marchandises dangereuses');
  // change d'un jour à l'autre
  let diff = false;
  for (let d = 2; d < 12; d++) if (JSON.stringify(GL.offersFor(g.seed, d, 'hambourg')) !== JSON.stringify(o1)) diff = true;
  assert.ok(diff, 'le marché du fret bouge');
});

test('Prix du carburant selon le port', () => {
  const seen = new Set();
  for (const p of WORLD.PORTS) { const f = GL.fuelPriceFor(p.id); assert.ok(f >= 12 && f <= 20); seen.add(f); }
  assert.ok(seen.size >= 5, 'les prix varient selon le port');
  assert.equal(GL.fuelPriceFor('londres'), GL.fuelPriceFor('londres'));
});

test('Courtier : marché du jour, neuf au prix catalogue, la flotte s\'agrandit', () => {
  const g = fresh();
  const id = join(g, 'Léa');
  const p = g.players[id];
  const m = g.market();
  assert.equal(m.length, SHIPS.length);
  for (const o of m) assert.ok(o.cond >= 40 && o.cond <= 100);
  assert.deepEqual(g.market(5), g.market(5));
  assert.ok(m[3].price > m[1].price && m[1].price > m[0].price);
  assert.ok(m[3].cap > m[1].cap && m[1].cap > m[0].cap);
  const offer = m.filter((o) => o.id === 'caboteur')[0];
  ok(g, id, 'buyship', { ship: 'caboteur' });
  const s = ship(p);
  assert.equal(s.id, 'caboteur');
  assert.equal(s.cond, offer.cond);
  assert.equal(s.fuel, offer.fuelCap);
  assert.equal(p.money, START.money - offer.price);
  assert.equal(GL.shipCap(s), 160);
  assert.equal(g.snapshot(T0, new Set()).players[0].cls, 1);
  // neuf au prix catalogue : état 100 %, soute pleine, plein pot
  p.money = 200000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  assert.equal(p.ships.length, 2, 'un second navire rejoint la flotte');
  assert.equal(p.ships[1].cond, 100);
  assert.equal(p.ships[1].fuel, 440);
  assert.equal(p.money, 200000 - 9500);
  assert.equal(p.fin.ships, offer.price + 9500);
  assert.equal(p.active, 0, 'le navire actif ne change pas tout seul');
  // pas assez de pièces, navire inconnu, en mer
  p.money = 10;
  assert.equal(g.act(id, 'buyship', { ship: 'conteneur' }, T0).ok, false);
  assert.equal(g.act(id, 'buyship', { ship: 'neuf:yacht' }, T0).ok, false);
  p.money = 200000;
  ok(g, id, 'selectship', { i: 1 });
  assert.equal(g.snapshot(T0, new Set()).players[0].cls, 1);
});

test('Affréter puis appareiller : le fret est payé au débarquement', () => {
  const g = fresh();
  const id = join(g, 'Léa');
  const p = g.players[id];
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'cargo' });          // cale 400 t, conso 24/j, soute 800
  const s = ship(p);
  const offers = g.offers('hambourg');
  const o = offers.filter((x) => x.qty <= 400)[0];
  assert.ok(o, 'une offre tient dans la cale');
  const before = p.money;
  ok(g, id, 'charter', { offer: o.id });
  assert.equal(s.contract.good, o.good); assert.equal(s.contract.to, o.to);
  assert.equal(s.contract.qty, o.qty); assert.equal(s.contract.total, o.total);
  assert.equal(s.contract.danger, o.danger);
  const plan = planOf(g, p, s, o.to, 1);
  const r = ok(g, id, 'sail', { to: o.to }, T0);
  assert.equal(r.days, plan.days);
  assert.equal(r.fuel, plan.need);
  assert.equal(s.fuel, 800 - plan.need, 'le carburant du voyage est consommé');
  assert.equal(g.portOf(p), null);
  assert.ok(Array.isArray(s.trip.pts) && s.trip.pts.length > 3, 'trajet publié pour la carte');
  const arrT = landing(g, s) + 10;
  g.tick(arrT);
  assert.ok(s.trip.enter, 'le navire attend devant le port : il faut accoster à la barre');
  ok(g, id, 'pilot', { mode: 'in', steps: pilotSteps(g, id, 'in') }, arrT + 10);   // accostage : le navire entre au port
  assert.equal(s.port, o.to); assert.equal(s.trip, null);
  assert.equal(s.contract, null, 'cargaison débarquée');
  let exp = o.total;
  if (plan.event === 'cargo') exp = Math.round(o.total * 0.75);
  if (plan.event === 'avarie') exp -= plan.detail.fee;
  if (GL.shoalPts(WORLD.routeBetween('hambourg', o.to).line)) exp -= GL.TUG_FEE;   // hauts-fonds ignorés : remorqueurs d'office à l'arrivée
  const nd = g.dayOf(arrT) - 1, opex = GL.opexFor(s, p.home, g.diff) * nd;
  assert.equal(p.money, before + exp - opex, 'fret crédité (incidents et coûts d\'exploitation des jours passés compris)');
  assert.equal(p.fin.opex, opex);
  assert.equal(p.stats.trips, 1);
  assert.equal(p.stats.ports, 2, 'nouveau port desservi');
  assert.equal(p.fin.freight, plan.event === 'cargo' ? Math.round(o.total * 0.75) : o.total);
  assert.equal(g.status(p), 21 + Math.floor(g.assets(p) / 4000), '2 ports desservis (+20) et port maîtrisé (+1)');
  assert.ok(s.cond < 100, 'usure du navire');
  assert.ok(g.log.some((l) => l.kind === 'unload' && l.text.includes('+')), 'débarquement journalisé');
});

test('Charger une offre trop lourde est refusé ; sans navire, rien n\'est possible', () => {
  const g = fresh();
  const id = join(g, 'Léa');
  const p = g.players[id];
  assert.equal(g.act(id, 'charter', { offer: 'hambourg>rotterdam' }, T0).ok, false, 'pas de navire');
  assert.equal(g.act(id, 'sail', { to: 'londres' }, T0).ok, false, 'pas de navire');
  assert.equal(g.act(id, 'refuel', { qty: 10 }, T0).ok, false, 'pas de navire');
  assert.equal(g.act(id, 'repair', {}, T0).ok, false, 'pas de navire');
  assert.equal(g.act(id, 'sellship', {}, T0).ok, false, 'pas de navire');
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'caboteur' });       // cale 160 t
  const day1 = g.offers('hambourg');
  assert.ok(day1.some((x) => x.qty <= 160), 'une offre tient dans la cale du caboteur');
  let big = null;
  for (let d = 1; d < 20 && !big; d++) big = GL.offersFor(g.seed, d, 'hambourg').filter((x) => x.qty > 160)[0] || null;
  assert.ok(big, 'une offre dépasse la cale du caboteur');
  assert.equal(g.act(id, 'charter', { offer: big.id }, T0).ok, false);
  assert.equal(g.act(id, 'charter', { offer: 'nimporte>quoi' }, T0).ok, false);
  const small = day1.filter((x) => x.qty <= 160)[0];
  ok(g, id, 'charter', { offer: small.id });
});

test('Soute : sans carburant on ne part pas ; le ravitaillement se fait à quai et se paie', () => {
  const g = fresh();
  const id = join(g, 'Léa');
  const p = g.players[id];
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'cargo' });
  const s = ship(p);
  s.fuel = 0;
  assert.equal(g.act(id, 'sail', { to: 'londres' }, T0).ok, false, 'soute vide');
  const price = GL.fuelPriceFor('hambourg');
  const money0 = p.money;
  ok(g, id, 'refuel', { qty: 100 });
  assert.equal(s.fuel, 100);
  assert.equal(p.money, money0 - 100 * price);
  assert.equal(p.fin.fuel, 100 * price);
  ok(g, id, 'refuel', { qty: 99999 });
  assert.equal(s.fuel, 800, 'la soute est plafonnée');
  assert.equal(g.act(id, 'refuel', { qty: 10 }, T0).ok, false, 'soute pleine');
  const plan = planOf(g, p, s, 'londres', 1);
  const r = ok(g, id, 'sail', { to: 'londres' }, T0);
  assert.equal(r.days, plan.days);
  assert.equal(g.act(id, 'refuel', { qty: 10 }, T0 + 100).ok, false, 'en mer : ravitaillement impossible');
});

test('Un seul ordre par jour et par navire ; appareiller sans fret est permis (lest)', () => {
  const g = fresh();
  const id = join(g, 'Léa');
  const p = g.players[id];
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'cargo' });
  ok(g, id, 'buyship', { ship: 'caboteur' });
  const s0 = p.ships[0], s1 = p.ships[1];
  ok(g, id, 'sail', { to: 'londres' }, T0);
  assert.equal(g.portOf(p), null);
  assert.equal(s0.trip.to, 'londres');
  assert.equal(s0.contract, null, 'départ à vide');
  assert.equal(g.act(id, 'sail', { to: 'hambourg' }, T0 + 100).ok, false, 'en mer');
  assert.equal(g.act(id, 'charter', { offer: 'londres>newyork' }, T0 + 100).ok, false, 'en mer');
  // second navire, resté à quai : il peut partir le même jour
  ok(g, id, 'selectship', { i: 1 });
  ok(g, id, 'sail', { to: 'rotterdam' }, T0 + 50);
  assert.equal(s1.trip.to, 'rotterdam');
  // le navire 0 revient : nouvel ordre le lendemain
  ok(g, id, 'selectship', { i: 0 });
  const t1 = landing(g, s0), tA = Math.max(s0.trip.t1, T0 + DAY) + 10;
  g.tick(tA);
  ok(g, id, 'pilot', { mode: 'in', steps: pilotSteps(g, id, 'in') }, tA + 5);   // accostage à la barre
  assert.equal(s0.port, 'londres');
  const day = g.dayOf(tA + 6);
  const offers = GL.offersFor(g.seed, day, 'londres');
  ok(g, id, 'charter', { offer: offers[0].id }, tA + 6);
  ok(g, id, 'sail', { to: offers[0].to }, tA + 7);
});

test('En mer, on ne change pas de port ; à quai, on repart quand on veut', () => {
  const g = fresh(), id = join(g, 'Léa'), p = g.players[id]; p.money = 200000; p.port = 'londres';
  ok(g, id, 'buyship', { ship: 'neuf:conteneur' });
  const s = ship(p);
  ok(g, id, 'sail', { to: 'rotterdam' }, T0);
  assert.equal(g.act(id, 'divert', { to: 'londres' }, T0 + 10).ok, false);
  s.trip.plan.event = null;
  const t = landing(g, s) + 5; g.tick(t);
  assert.equal(g.day, 1, 'arrivé le jour même');
  ok(g, id, 'pilot', { mode: 'in', steps: pilotSteps(g, id, 'in') }, t + 5);
  s.quarantine = null;
  ok(g, id, 'sail', { to: 'hambourg' }, t + 10);
});

test('Délais : fret pressé mieux payé, dur à tenir, retard payé par le fret', () => {
  let n = 0, all = 0; const sizes = [];
  for (let d = 1; d <= 60; d++) for (const pt of WORLD.PORTS) for (const o of GL.offersFor(42, d, pt.id)) {
    all++; if (!o.limit) continue; n++;
    const kn = o.nm / (o.limit - 2 / 24) / 24, max = o.qty <= 160 ? 12 : o.qty <= 400 ? 14 : 18;
    assert.ok(kn >= 9.99 && kn <= max, o.qty + ' t à ' + kn); if (kn > 0.8 * max) sizes.push(o);
  }
  assert.ok(n / all > 0.33 && n / all < 0.47, 'quatre sur dix'); assert.ok(sizes.length > n * 0.6, 'souvent près du maximum');
  assert.deepEqual([0, 0.1, 1, 1.5, 4, 30].map((d) => Math.round(GL.lateCut(d) * 100)), [0, 20, 20, 30, 50, 80]);
  const deliver = (shift) => {
    const g = fresh(), id = join(g, 'Léa'), p = g.players[id]; p.money = 200000;
    ok(g, id, 'buyship', { ship: 'neuf:conteneur' });
    const s = ship(p), o = g.offers('hambourg')[0];
    ok(g, id, 'charter', { offer: o.id });
    if (o.limit) assert.equal(s.contract.due, T0 + Math.round(o.limit * DAY)); else assert.equal(s.contract.due, undefined);
    ok(g, id, 'sail', { to: o.to }, T0); s.trip.plan.event = null; s.trip.shoal = null; s.trip.ice = null;
    const t = landing(g, s); s.contract.due = t + shift; g.tick(t + 5);
    ok(g, id, 'pilot', { mode: 'in', steps: pilotSteps(g, id, 'in') }, t + 20 * 3600e3);   // attendre devant le port ne compte pas
    return [p.fin.freight / o.total, p.stats.late || 0, p.stats.ontime || 0];
  };
  assert.deepEqual(deliver(1000), [1, 0, 1]);
  const l = deliver(-1000); assert.ok(Math.abs(l[0] - 0.8) < 0.001); assert.equal(l[1], 1);
});

test('Révision : coût selon l\'état, remise à 100 %, refusée si nickel ou en mer', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'cargo' });
  const s = ship(p);
  s.cond = 40;
  const cost = GL.repairCostOf(s);
  assert.ok(cost > 0);
  const m0 = p.money;
  ok(g, id, 'repair', {});
  assert.equal(s.cond, 100);
  assert.equal(p.money, m0 - cost);
  assert.equal(p.fin.repair, cost);
  assert.equal(g.act(id, 'repair', {}, T0).ok, false);
  assert.ok(GL.shipSpeed({ id: 'cargo', cond: 25 }) < GL.shipSpeed({ id: 'cargo', cond: 100 }));
  // révision partielle : on choisit le niveau, 75 % puis 100 %, jamais en dessous de l'état actuel
  s.cond = 30;
  const part = Math.max(1, Math.round(24000 * (75 - 30) / 100 * GL.REPAIR));
  const m1 = p.money;
  ok(g, id, 'repair', { target: 75 });
  assert.equal(s.cond, 75);
  assert.equal(p.money, m1 - part);
  assert.equal(g.act(id, 'repair', { target: 50 }, T0).ok, false, 'déjà mieux que 50 %');
  assert.equal(g.act(id, 'repair', { target: 75 }, T0).ok, false);
  ok(g, id, 'repair', { target: 100 });
  assert.equal(s.cond, 100);
  ok(g, id, 'sail', { to: 'londres' }, T0);
  assert.equal(g.act(id, 'repair', {}, T0 + 100).ok, false, 'en mer');
});

test('Statut et classement : ports desservis, ports maîtrisés puis actifs', () => {
  const g = fresh();
  const a = join(g, 'Léa'), b = join(g, 'Tom');
  const pa = g.players[a], pb = g.players[b];
  assert.equal(g.status(pa), 10 + Math.floor(START.money / 4000));
  assert.equal(g.assets(pa), START.money, 'sans navire, les actifs sont la caisse');
  pa.money = 100000;
  ok(g, a, 'buyship', { ship: 'cargo' });
  assert.ok(g.assets(pa) > pa.money, 'le navire compte dans les actifs');
  assert.ok(g.status(pa) > g.status(pb), 'un navire moderne donne du statut');
  const snap = g.snapshot(T0, new Set());
  assert.equal(snap.v, 5);
  assert.ok(snap.market.length === SHIPS.length);
  assert.ok(typeof snap.seed === 'number');
  assert.equal(snap.diff, 'expert');
});

test('Le jour avance et le marché du fret est journalisé', () => {
  const g = fresh();
  join(g, 'Léa');
  g.tick(T0 + DAY + 1);
  assert.equal(g.day, 2);
  assert.ok(g.log.some((l) => l.kind === 'dawn' && l.text.startsWith('Jour 2.')));
  const snap = g.snapshot(T0 + DAY + 1, new Set());
  assert.ok(snap.dayLeft > 0 && snap.dayLeft <= DAY);
});

test('Émotes et messages : bornés et nettoyés', () => {
  const g = fresh();
  const id = join(g, 'Léa');
  ok(g, id, 'emote', { k: 'coucou' });
  assert.equal(g.act(id, 'emote', { k: 'nope' }, T0).ok, false);
  ok(g, id, 'say', { text: '  bonjour\nles amis  ' });
  assert.equal(g.log[g.log.length - 1].text, 'bonjour les amis');
  assert.equal(g.act(id, 'say', { text: '   ' }, T0).ok, false);
  ok(g, id, 'say', { text: 'x'.repeat(500) });
  assert.equal(g.log[g.log.length - 1].text.length, 80);
});

test('Sauvegarde et rechargement en plein voyage avec un contrat', () => {
  const g = fresh();
  const id = join(g, 'Léa');
  const p = g.players[id];
  p.money = 100000; p.port = 'londres';
  ok(g, id, 'buyship', { ship: 'cargo' });
  const s = ship(p);
  const o = g.offers('londres').filter((x) => x.qty <= 400 && x.to === 'newyork')[0] || g.offers('londres').filter((x) => x.qty <= 400)[0];
  ok(g, id, 'charter', { offer: o.id });
  const fuel0 = s.fuel;
  const plan = planOf(g, p, s, o.to, 1);
  ok(g, id, 'sail', { to: o.to }, T0);
  const raw = JSON.parse(JSON.stringify(g.toJSON()));
  delete raw.players[id].ships; delete raw.players[id].active;   // vieille sauvegarde : navire au niveau joueur
  raw.players[id].ship = { id: 'cargo', cond: s.cond, fuel: fuel0 - plan.need };
  raw.players[id].trip = s.trip; raw.players[id].contract = s.contract; raw.players[id].lastActionDay = 1;
  const h = Game.fromJSON(raw, T0 + DAY + 5);
  const hs = h.players[id].ships[0];
  assert.equal(hs.contract.qty, o.qty);
  assert.equal(hs.contract.due, s.contract.due); delete hs.contract.due;   // le délai a son propre test
  assert.equal(h.players[id].company, 'Léa & Cie');
  assert.equal(h.day, 2);
  assert.equal(hs.trip.to, o.to);
  assert.equal(hs.fuel, fuel0 - plan.need);
  assert.equal(hs.port, null);
  assert.equal(h.byToken(p.token).name, 'Léa');
  h.quick = true;
  const dayBefore = h.day, arrT = landing(h, hs) + 1;
  // un incident peut retarder l'arrivée d'un jour : le temps tourne jour par jour, comme sur le serveur
  if (h.dayOf(arrT) - h.day > 1) h.tick(arrT - DAY);
  ok(h, id, 'office', {}, arrT - 1);   // les comptes sont vérifiés : pas de vol de caisse pendant l'arrivée
  h.tick(arrT);
  ok(h, id, 'pilot', { mode: 'in', steps: pilotSteps(h, id, 'in') }, arrT + 10);   // accostage à la barre
  assert.equal(hs.port, o.to);
  assert.equal(hs.contract, null);
  let exp = o.total;
  if (plan.event === 'cargo') exp = Math.round(o.total * 0.75);
  if (plan.event === 'avarie') exp -= plan.detail.fee;
  if (GL.shoalPts(WORLD.routeBetween('londres', o.to).line)) exp -= GL.TUG_FEE;   // hauts-fonds ignorés : remorqueurs d'office à l'arrivée
  const opex = GL.opexFor(hs, h.players[id].home, h.diff) * Math.max(0, h.dayOf(arrT) - dayBefore);
  assert.equal(h.players[id].money, p.money + exp - opex, 'fret, incident et coûts d\'exploitation du jour');
});

test('Deux joueurs dans le même salon se voient, seul l\'armateur a un navire', () => {
  const g = fresh();
  const a = join(g, 'Léa'), b = join(g, 'Tom');
  g.players[a].money = 100000;
  ok(g, a, 'buyship', { ship: 'cargo' });
  ok(g, a, 'sail', { to: 'londres' }, T0);
  const snap = g.snapshot(T0 + 1000, new Set([a]));
  const pa = snap.players.find((x) => x.id === a), pb = snap.players.find((x) => x.id === b);
  assert.equal(pa.trip.to, 'londres');
  assert.equal(pb.port, 'hambourg');
  assert.equal(pb.ship, null);
  assert.equal(pb.ships.length, 0);
  assert.equal(pa.ships.length, 1);
  assert.equal(pa.online, true);
  assert.equal(pb.online, false);
});

test('Vente au courtier : reprise selon l\'état, refusée en mer, avec fret ou fret au temps', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'neuf:cargo' });
  const s = ship(p);
  s.cond = 80;
  const tin = GL.tradeInOf(s);
  assert.equal(tin, Math.round(24000 * (0.25 + 0.4 * 0.8)));
  const m0 = p.money;
  const out = ok(g, id, 'sellship', {});
  assert.equal(out.price, tin);
  assert.equal(p.money, m0 + tin);
  assert.equal(p.fin.sales, tin);
  assert.equal(p.ships.length, 0);
  assert.equal(p.port, 'hambourg', 'sans navire, on reste au port');
  assert.equal(g.act(id, 'sail', { to: 'londres' }, T0).ok, false, 'plus de navire');
  // avec un contrat en cale : refusé ; en mer : refusé
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const o = g.offers('hambourg').filter((x) => x.qty <= 160)[0];
  ok(g, id, 'charter', { offer: o.id });
  assert.equal(g.act(id, 'sellship', {}, T0).ok, false, 'fret en cale');
  ok(g, id, 'sail', { to: o.to }, T0);
  assert.equal(g.act(id, 'sellship', {}, T0 + 10).ok, false, 'en mer');
});

test('Bureau : emprunt, plafond de crédit, intérêts composés et remboursement', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  assert.equal(p.debt, 0);
  const lim = g.creditLimit(p);
  assert.ok(lim > 4000);
  const out = ok(g, id, 'loan', { amount: 10000 });
  assert.equal(out.amount, 10000);
  assert.equal(p.money, START.money + 10000);
  assert.equal(p.debt, 10000);
  assert.equal(p.fin.loanIn, 10000);
  assert.equal(g.act(id, 'loan', { amount: g.creditLimit(p) + 1 }, T0).ok, false, 'au-delà du plafond');
  g.tick(T0 + DAY + 1);
  const it = Math.round(10000 * GL.DIFFS.expert.interest);
  assert.equal(p.debt, 10000 + it);
  assert.equal(p.fin.interest, it);
  assert.equal(g.assets(p), p.money + 0 - p.debt);
  p.money = 50000;
  const d = p.debt;
  ok(g, id, 'repay', { amount: 1000 }, T0 + DAY + 2);
  assert.equal(p.debt, d - 1000);
  assert.equal(p.fin.repay, 1000);
  ok(g, id, 'repay', { amount: 0 }, T0 + DAY + 3);
  assert.equal(p.debt, 0);
  assert.equal(g.act(id, 'repay', { amount: 10 }, T0 + DAY + 4).ok, false);
  ok(g, id, 'buyship', { ship: 'caboteur' }, T0 + DAY + 5);
  ok(g, id, 'sail', { to: 'londres' }, T0 + DAY + 6);
  assert.equal(g.act(id, 'loan', { amount: 100 }, T0 + DAY + 7).ok, false, 'en mer, la banque ferme');
  assert.equal(g.act(id, 'repay', { amount: 100 }, T0 + DAY + 7).ok, false);
});

test('Bureau : sans contrôle des comptes, la caisse est pillée ; vérifier arrête l\'hémorragie', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 10000;
  const t = T0 + 5 * DAY;
  g.tick(t);
  assert.ok(p.money < 10000, 'vol constaté');
  assert.ok(p.fin.theft > 0);
  assert.ok(p.unseenTheft > 0);
  assert.ok(g.log.some((l) => l.kind === 'office' && l.text.includes('vol')));
  const m1 = p.money;
  g.tick(t + DAY);
  assert.ok(p.money < m1);
  const loss = p.unseenTheft;
  ok(g, id, 'office', {}, t + DAY + 10);
  assert.equal(p.unseenTheft, 0);
  assert.equal(p.lastOffice, t + DAY + 10);
  assert.ok(g.log[g.log.length - 1].text.includes(String(loss)), 'le rapport signale la disparition');
  const m2 = p.money;
  g.tick(t + 2 * DAY);
  assert.equal(p.money, m2);
  assert.equal(g.snapshot(t + 2 * DAY + 5, new Set()).players[0].lastOfficeAge, (t + 2 * DAY + 5) - (t + DAY + 10));
});

test('Pavillon : transférer le siège coûte des frais et change les coûts d\'exploitation', () => {
  const g = fresh();
  const id = join(g, 'Léa', { home: 'hambourg' }), p = g.players[id];
  assert.equal(p.home, 'hambourg');
  assert.equal(g.act(id, 'homeport', { port: 'londres' }, T0).ok, false, 'pas à quai à Londres');
  p.money = 100000; p.port = 'londres';
  ok(g, id, 'buyship', { ship: 'caboteur' });
  const s = ship(p);
  const m0 = p.money;
  ok(g, id, 'homeport', { port: 'londres' }, T0);
  assert.equal(p.home, 'londres');
  assert.equal(p.money, m0 - GL.FLAG_FEE);
  assert.equal(g.act(id, 'homeport', { port: 'londres' }, T0).ok, false, 'déjà le siège');
  assert.equal(g.act(id, 'homeport', { port: 'atlantide' }, T0).ok, false);
  // les facteurs de pavillon varient selon le port (0,70 à 1,30)
  const seen = new Set();
  for (const pt of WORLD.PORTS) { const f = GL.flagFactor(pt.id); assert.ok(f >= 0.7 && f <= 1.3); seen.add(f); }
  assert.ok(seen.size >= 5, 'tous les pavillons ne se valent pas');
  assert.equal(GL.opexFor(s, 'londres', 'expert'), Math.round(GL.OPEX.caboteur * GL.flagFactor('londres')) + GL.WAGES.caboteur);
});

test('Compte d\'exploitation : fret, carburant, révision, achats', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  assert.equal(p.fin.ships, 9500);
  s.fuel = 50;
  const price = GL.fuelPriceFor(p.port);
  ok(g, id, 'refuel', { qty: 10 });
  assert.equal(p.fin.fuel, 10 * price);
  s.cond = 80;
  const rc = GL.repairCostOf(s);
  ok(g, id, 'repair', {});
  assert.equal(p.fin.repair, rc);
});

test('Coûts d\'exploitation : débités chaque jour selon le pavillon, réduits au désarmement, découvert si la caisse est vide', () => {
  const g = fresh();
  const id = join(g, 'Léa', { home: 'hambourg' }), p = g.players[id];
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  const cost = GL.opexFor(s, p.home, 'expert');
  assert.equal(cost, Math.round(70 * GL.flagFactor('hambourg')) + GL.WAGES.caboteur);
  const idle = Math.round((cost - GL.WAGES.caboteur) * 0.4);   // désarmé : 40 %, et plus d'équipage à payer
  ok(g, id, 'office', {}, T0 + DAY - 5);
  const m0 = p.money;
  g.tick(T0 + DAY + 1);
  assert.equal(p.money, m0 - cost, 'coût d\'exploitation du jour débité sans journal');
  assert.equal(p.fin.opex, cost);
  assert.ok(!g.log.some((l) => l.text.includes('exploitation')), 'débit silencieux');
  // désarmé : 40 % du coût
  ok(g, id, 'layup', { on: true }, T0 + DAY + 2);
  assert.equal(GL.opexFor(s, p.home, 'expert'), idle);
  ok(g, id, 'office', {}, T0 + 2 * DAY - 5);
  const m1 = p.money;
  g.tick(T0 + 2 * DAY + 1);
  assert.equal(p.money, m1 - idle);
  // caisse vide : le reste passe en dette (découvert bancaire)
  p.money = 3;
  ok(g, id, 'office', {}, T0 + 3 * DAY - 5);
  const c = idle;
  g.tick(T0 + 3 * DAY + 1);
  assert.equal(p.money, 0);
  assert.ok(p.debt >= c - 3 && p.debt <= c - 3 + Math.round(c * 0.4) + 2, 'découvert puis intérêts');
});

test('Désarmement : plus de départ ni de fret, contrat abandonné, refusé en mer et pendant un fret au temps', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'caboteur' });
  const s = ship(p);
  const o = g.offers('hambourg').filter((x) => x.qty <= 160)[0];
  ok(g, id, 'charter', { offer: o.id });
  ok(g, id, 'layup', { on: true });
  assert.equal(s.laidUp, true);
  assert.equal(s.contract, null, 'le fret est abandonné');
  assert.equal(g.act(id, 'sail', { to: 'londres' }, T0).ok, false, 'désarmé');
  assert.equal(g.act(id, 'charter', { offer: o.id }, T0).ok, false, 'désarmé : pas de fret');
  assert.equal(g.act(id, 'layup', { on: true }, T0).ok, false, 'déjà désarmé');
  ok(g, id, 'layup', { on: false }, T0 + 1);
  ok(g, id, 'sail', { to: 'londres' }, T0 + 2);
  assert.equal(g.act(id, 'layup', { on: true }, T0 + 3).ok, false, 'en mer');
});

test('Fret au temps : payé seulement les jours en mer, jours à quai perdus, ni fret ni désarmement en parallèle', () => {
  const g = fresh();
  let home = null;
  for (const pt of WORLD.PORTS) if (GL.timeOffersFor(g.seed, 1, pt.id)) { home = pt.id; break; }
  assert.ok(home, 'au moins un port propose un fret au temps');
  const id = join(g, 'Léa', { home: home }), p = g.players[id];
  p.money = 200000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  const to = g.timeOffer(home);
  assert.ok(to && to.days >= 10 && to.days <= 30 && to.rate >= 3 && to.rate <= 5);
  assert.equal(g.act(id, 'time', { offer: 'time:x:1' }, T0).ok, false, 'offre inconnue');
  ok(g, id, 'time', { offer: to.id });
  assert.deepEqual(s.time, { rate: to.rate, days: to.days, left: to.days, paid: 0 });
  const nb = WORLD.neighbors(home)[0];
  // un fret de voyage est refusé pendant le fret au temps
  const vo = g.offers(home).filter((x) => x.qty <= 160 && x.to === nb)[0] || g.offers(home).filter((x) => x.qty <= 160)[0];
  assert.equal(g.act(id, 'charter', { offer: vo.id }, T0).ok, false);
  // jour 1 à quai : le jour court, rien n'est payé
  g.tick(T0 + DAY + 1);
  assert.equal(s.time.left, to.days - 1);
  assert.equal(s.time.paid, 0, 'jour à quai non payé');
  assert.equal(s.port, home);
  // jours suivants : on reste en mer à chaque changement de jour
  let t = T0 + DAY + 2;
  while (s.time) {
    if (!s.trip) {
      const back = s.port === home ? nb : home;
      const day = g.dayOf(t);
      const pl = planOf(g, p, s, back, day);
      if (s.fuel < pl.need) ok(g, id, 'refuel', { qty: 99999 }, t);
      s.quarantine = null;
      ok(g, id, 'sail', { to: back }, t);
    }
    t = T0 + (g.dayOf(t)) * DAY + 2;   // minuit suivant
    g.tick(t);
    if (s.trip && s.trip.enter) ok(g, id, 'pilot', { mode: 'in', steps: pilotSteps(g, id, 'in') }, t + 1);   // accostage à la barre
  }
  const daysAtSea = to.days - 1;
  assert.equal(p.fin.time, to.rate * 160 * daysAtSea, 'une journée payée par jour de mer');
  assert.ok(g.log.some((l) => l.kind === 'unload' && l.text.includes('termine sa location')));
  // le contrat est terminé : un fret de voyage redevient possible
  if (s.trip) {
    const t1 = landing(g, s);
    g.tick(t1 + 10);
    if (s.trip && s.trip.enter) ok(g, id, 'pilot', { mode: 'in', steps: pilotSteps(g, id, 'in') }, t1 + 20);
  }
  assert.ok(s.port, 'le navire est à quai');
  ok(g, id, 'charter', { offer: g.offers(s.port).filter((x) => x.qty <= 160)[0].id }, t + 5);
});

test('Marchandise dangereuse : elle abîme le navire à l\'arrivée', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  let found = null;
  for (let d = 1; d <= 40 && !found; d++) for (const pt of WORLD.PORTS) {
    const o = GL.offersFor(g.seed, d, pt.id).filter((x) => x.danger && x.qty <= 160)[0];
    if (o) { found = { d: d, port: pt.id, o: o }; break; }
  }
  assert.ok(found, 'une offre dangereuse est proposée');
  gotoDay(g, id, found.d);
  p.money = 200000; p.port = found.port;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  const priceDay = g.day;
  ok(g, id, 'charter', { offer: found.o.id });
  assert.equal(s.contract.danger, true);
  assert.ok(g.log.some((l) => l.text.includes('Marchandise dangereuse')));
  const pl = planOf(g, p, s, found.o.to, priceDay);
  ok(g, id, 'sail', { to: found.o.to }, T0 + (found.d - 1) * DAY + 2);
  const t1 = landing(g, s);
  g.tick(t1 + 10);
  ok(g, id, 'pilot', { mode: 'in', steps: pilotSteps(g, id, 'in') }, t1 + 20);
  assert.equal(s.port, found.o.to);
  assert.ok(g.log.some((l) => l.kind === 'arrive' && l.text.includes('marchandise dangereuse')), 'l\'arrivée signale les dégâts');
  assert.ok(s.cond <= 99 - 3, 'usure + marchandise dangereuse');
});

test('Météo (Beaufort) et incidents en mer : déterministes, soute majorée, retard et primes', () => {
  const g = fresh();
  for (let d = 1; d < 30; d++) {
    const b = GL.weatherFor(g.seed, d, 'hambourg', 'londres');
    assert.ok(b >= 0 && b <= 11);
    assert.equal(b, GL.weatherFor(g.seed, d, 'londres', 'hambourg'), 'même route, même météo');
  }
  // plan déterministe et cohérent
  const pl = GL.planTrip(g.seed, 'abcd', 's1', 0, 1, 'hambourg', 'londres', 1, 12);
  assert.deepEqual(pl, GL.planTrip(g.seed, 'abcd', 's1', 0, 1, 'hambourg', 'londres', 1, 12));
  assert.equal(pl.need, Math.ceil(12 * pl.base));
  assert.equal(pl.base, pl.nm / pl.knots / 24, 'temps réel : milles ÷ nœuds = heures');
  // trouver un jour avec coup de vent sur une route de Hambourg
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 300000;
  let stormDay = 0, stormTo = null;
  for (let d = 1; d <= 80 && !stormDay; d++) for (const nb of WORLD.neighbors('hambourg')) {
    if (GL.weatherFor(g.seed, d, 'hambourg', nb) >= 8) { stormDay = d; stormTo = nb; break; }
  }
  assert.ok(stormDay, 'il y a des coups de vent');
  gotoDay(g, id, stormDay);
  p.port = 'hambourg';
  ok(g, id, 'buyship', { ship: 'neuf:conteneur' });   // grande soute, gros navire
  const s = ship(p);
  s.fuel = 900;
  const plan = planOf(g, p, s, stormTo, stormDay);
  assert.equal(plan.storm, true);
  const r = ok(g, id, 'sail', { to: stormTo }, T0 + (stormDay - 1) * DAY + 2);
  assert.equal(r.fuel, plan.need);
  assert.ok(g.log.some((l) => l.kind === 'sail' && l.text.includes('Météo : force ' + plan.bft)));
  const t1 = landing(g, s);
  g.tick(t1 + 10);
  ok(g, id, 'pilot', { mode: 'in', steps: pilotSteps(g, id, 'in') }, t1 + 20);
  assert.equal(s.port, stormTo);
  assert.ok(s.cond < 100, 'le gros temps a marqué la coque');
  assert.ok(s.fuel < 900 - plan.need, 'et brûlé du carburant');
});

test('Difficulté et durée de partie : réglages du salon, temps écoulé, classement final, continuer', () => {
  const gd = fresh({ diff: 'debutant' });
  const gz = fresh({ diff: 'genie', minutes: 26 * 60 });   // 26 heures
  const id = join(gd, 'Léa'), p = gd.players[id];
  p.money = 100000;
  ok(gd, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  assert.ok(GL.opexFor(s, 'hambourg', 'genie') > GL.opexFor(s, 'hambourg', 'expert'));
  assert.ok(GL.opexFor(s, 'hambourg', 'expert') > GL.opexFor(s, 'hambourg', 'debutant'));
  assert.ok(GL.DIFFS.genie.interest > GL.DIFFS.expert.interest);
  assert.equal(GL.DIFFS.genie.theftDays < GL.DIFFS.expert.theftDays, true);
  // intérêts plus élevés en Génie
  const iz = join(gz, 'Tom'), pz = gz.players[iz];
  ok(gz, iz, 'loan', { amount: 10000 });
  gz.tick(T0 + DAY + 1);
  assert.equal(pz.fin.interest, Math.round(10000 * GL.DIFFS.genie.interest));
  // partie limitée dans le temps : à l'échéance, classement final et actions gelées
  assert.equal(gz.over, false);
  assert.equal(gz.minutes, 26 * 60);
  assert.equal(gz.over, false, 'toujours dans les temps après un jour');
  gz.tick(gz.endAt + 5);
  assert.equal(gz.over, true);
  const snap = gz.snapshot(gz.endAt + 6, new Set());
  assert.equal(snap.over, true);
  assert.ok(Array.isArray(snap.ranking) && snap.ranking.length === 1);
  assert.equal(snap.ranking[0].company, 'Tom & Cie');
  assert.equal(gz.act(iz, 'loan', { amount: 100 }, gz.endAt + 7).ok, false, 'partie terminée');
  ok(gz, iz, 'keepgoing', {}, gz.endAt + 8);
  assert.equal(gz.over, false);
  assert.equal(gz.endAt, 0);
  assert.equal(gz.snapshot(gz.endAt + 9, new Set()).over, false);
  ok(gz, iz, 'loan', { amount: 100 }, gz.endAt + 10);
});

test('Chaque port a son plan de manœuvre : quais, chenal et poste d\'accostage changent', () => {
  const PILOT = require('../shared/pilot.js');
  const a = PILOT.planOf('hambourg'), b = PILOT.planOf('tokyo');
  assert.notDeepEqual([a.top, a.left, a.right, a.bottom], [b.top, b.left, b.right, b.bottom], 'les deux ports ne doivent pas avoir le même plan');
  assert.notDeepEqual([a.berth.x0, a.berth.a], [b.berth.x0, b.berth.a], 'le poste d\'accostage doit changer de place et de cap');
  // le même port donne toujours le même plan (serveur et client doivent voir la même carte)
  assert.deepEqual(PILOT.planOf('londres'), PILOT.planOf('londres'));
  // et les plans sont tous différents
  const seen = new Set();
  for (const p of WORLD.PORTS) {
    const pl = PILOT.planOf(p.id);
    const key = [pl.top, pl.left, pl.right, pl.bottom, pl.berth.x0, pl.berth.a, pl.win.x0].join('|');
    assert.ok(!seen.has(key), 'le plan de ' + p.id + ' est identique à un autre port');
    seen.add(key);
  }
});

test('Le pilote automatique accoste et sort dans les 28 ports', () => {
  for (const p of WORLD.PORTS) {
    const t = autoTrace('in', { port: p.id });
    assert.equal(t.over, 'ok', p.id + ' : accostage impossible (' + t.t.toFixed(1) + ' s)');
    const o = autoTrace('out', { port: p.id });
    assert.equal(o.over, 'ok', p.id + ' : sortie impossible');
  }
});

test('Entrée au port : le navire attend devant le port et il faut accoster à la barre (port maîtrisé = +1 de statut)', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  // à quai, on ne manœuvre plus : l'entrée au port se fait à l'arrivée (manuel : « Entering a Harbor »)
  const r0 = g.act(id, 'pilot', { ok: true, mode: 'in' }, T0);
  assert.equal(r0.ok, false);
  assert.ok(/arrivée/.test(r0.error));
  ok(g, id, 'sail', { to: 'londres' }, T0);
  assert.equal(g.act(id, 'pilot', { ok: true }, T0 + 5).ok, false, 'en mer, on ne manœuvre pas');
  // la traversée se termine : le navire attend devant le port, il n'est pas encore arrivé
  const t1 = landing(g, s);
  g.tick(t1 + 1000);
  assert.ok(s.trip.enter, 'le navire attend à l\'entrée du port');
  assert.equal(s.port, null, 'pas encore arrivé : le navire est en rade');
  assert.ok(g.log.some((l) => l.kind === 'enter' && /entrée du port/.test(l.text)));
  // accostage à la barre : le navire entre, le port est maîtrisé (+1 point de statut)
  const st0 = g.status(p);
  const out = ok(g, id, 'pilot', { mode: 'in', steps: pilotSteps(g, id, 'in') }, t1 + 2000);
  assert.equal(out.entered, true);
  assert.equal(out.mastered, true);
  assert.equal(p.mastered['londres'], 1);
  assert.equal(g.status(p), st0 + 11, 'nouveau port desservi (+10) et port maîtrisé (+1)');
  assert.equal(s.trip, null);
  assert.equal(s.port, 'londres', 'le navire est entré au port');
  assert.ok(g.log.some((l) => l.kind === 'pilot' && /navire garé sans remorqueurs/.test(l.text)));
});

test('Entrée au port : les remorqueurs accostent le navire (300 pièces) ; sans fonds, il faut piloter', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  const plan = planOf(g, p, s, 'londres', 1);
  ok(g, id, 'sail', { to: 'londres' }, T0);
  const t1 = landing(g, s);
  g.tick(t1 + 1000);
  assert.ok(s.trip.enter);
  // sans les fonds pour les remorqueurs : rien n'est débité, le navire reste en rade
  p.money = GL.TUG_FEE - 1;
  const r = g.act(id, 'pilot', { ok: false, mode: 'in' }, t1 + 2000);
  assert.equal(r.ok, false);
  assert.ok(/remorqueurs/.test(r.error));
  assert.equal(p.money, GL.TUG_FEE - 1);
  assert.ok(s.trip.enter, 'le navire est toujours en rade');
  // avec les fonds : les remorqueurs accostent le navire, il entre au port sans point de maîtrise
  p.money = 100000;
  const m0 = p.money;
  const out = ok(g, id, 'pilot', { ok: false, mode: 'in' }, t1 + 3000);
  assert.equal(out.entered, true);
  assert.equal(out.mastered, false);
  const shal = GL.shoalPts(WORLD.routeBetween('hambourg', 'londres').line) ? GL.TUG_FEE : 0;
  assert.equal(p.money, m0 - GL.TUG_FEE - shal, 'remorqueurs de l\'accostage (+ hauts-fonds ignorés)');
  assert.equal(p.fin.tugs, GL.TUG_FEE + shal);
  assert.equal(s.port, 'londres', 'le navire est accosté');
  assert.ok(s.cond < 100, 'la coque a trinqué');
});

test('Entrée au port : si le capitaine ne prend pas la barre, le port accoste le navire', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  const plan = planOf(g, p, s, 'londres', 1);
  ok(g, id, 'sail', { to: 'londres' }, T0);
  const t1 = landing(g, s);
  g.tick(t1 + 1000);
  assert.ok(s.trip.enter);
  ok(g, id, 'office', {}, t1 + 1000);   // comptes vérifiés : une avarie ou une tempête retarde d'un jour, jusqu'au vol de caisse
  const m0 = p.money;
  g.tick(t1 + 1000 + GL.ENTER_GRACE + 1000);
  assert.equal(s.trip, null, 'le navire est accosté');
  assert.equal(s.port, 'londres');
  const shal = GL.shoalPts(WORLD.routeBetween('hambourg', 'londres').line) ? GL.TUG_FEE : 0;
  const opex = GL.opexFor(s, p.home, g.diff);
  assert.equal(p.money, m0 - GL.TUG_FEE - shal - opex, 'remorqueurs du port (+ hauts-fonds ignorés, + les frais du jour écoulé)');
  assert.ok(g.log.some((l) => l.kind === 'enter' && /remorqueurs du port/.test(l.text)));
});

test('Sélection du navire actif : chaque navire a ses ordres, son fret et sa position', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 300000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  ok(g, id, 'buyship', { ship: 'neuf:cargo' });
  const a = p.ships[0], b = p.ships[1];
  assert.equal(p.active, 0);
  ok(g, id, 'sail', { to: 'londres' }, T0);
  assert.equal(a.trip.to, 'londres');
  assert.equal(b.trip, null);
  ok(g, id, 'selectship', { i: 1 });
  assert.equal(p.active, 1);
  assert.equal(g.portOf(p), 'hambourg', 'le cargo est resté à quai');
  const o = g.offers('hambourg').filter((x) => x.qty <= 400)[0];
  ok(g, id, 'charter', { offer: o.id }, T0 + 10);
  assert.equal(b.contract.to, o.to);
  assert.equal(a.contract, null, 'le contrat ne va qu\'au navire actif');
  assert.equal(g.act(id, 'selectship', { i: 9 }, T0 + 11).ok, false);
  const snap = g.snapshot(T0 + 12, new Set());
  const me = snap.players[0];
  assert.equal(me.ships.length, 2);
  assert.equal(me.port, 'hambourg');
  assert.equal(me.ship.id, 'cargo');
  assert.equal(me.ships[0].trip.to, 'londres');
  assert.equal(me.ships[0].port, null);
  assert.equal(me.ships[1].port, 'hambourg');
  // les actifs comptent les deux navires
  assert.equal(g.assets(p), p.money + GL.shipValue(a) + GL.shipValue(b) - p.debt);
});

test('Allure du voyage : économe plus lente et moins gourmande, rapide plus vite et plus gourmande', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 300000;
  ok(g, id, 'buyship', { ship: 'neuf:conteneur' });
  const s = ship(p);
  const pl = (a) => GL.planTrip(g.seed, p.id, s.uid, 0, 1, 'hambourg', 'londres', GL.shipSpeed(s), 80, a);   // porte-conteneurs : croisière 15 nœuds
  const eco = pl(10), nor = pl(15), rap = pl(18);
  assert.ok(eco.base > nor.base && nor.base > rap.base, 'la vitesse demandée change la durée');
  const conso = (a) => GL.planTrip(g.seed, p.id, s.uid, 0, 1, 'hambourg', 'londres', GL.shipSpeed(s), 8000, a).need;   // assez gros pour que l'arrondi ne joue pas
  assert.ok(conso(10) < conso(15) && conso(15) < conso(18), 'plus vite = plus de soute');
  assert.ok(nor.nm > 0);
  // le moteur applique l'allure choisie
  const r = ok(g, id, 'sail', { to: 'londres', knots: 10 }, T0);
  assert.equal(r.fuel, eco.need);
  assert.equal(r.days, eco.days);
  // vitesse absente -> croisière
  const g2 = fresh();
  const id2 = join(g2, 'Tom'), p2 = g2.players[id2];
  p2.money = 300000;
  ok(g2, id2, 'buyship', { ship: 'neuf:conteneur' });
  const s2 = ship(p2);
  const nor2 = GL.planTrip(g2.seed, p2.id, s2.uid, 0, 1, 'hambourg', 'londres', GL.shipSpeed(s2), 80);
  assert.equal(nor2.knots, 15);
  assert.equal(pl(99).knots, 18, 'pas plus que ce que le navire sait faire');
  assert.equal(pl('x').knots, pl(0).knots);
  const r2 = ok(g2, id2, 'sail', { to: 'londres' }, T0);
  assert.equal(r2.fuel, nor2.need);
});

test('Sortie du port à la barre, remorqueurs seulement avec les fonds, propulseur et nœuds', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  // le caboteur n'a pas de propulseur transversal ; le grand cargo et le porte-conteneurs en ont un
  let sp = g.snapshot(T0, new Set()).players[0].ship;
  assert.equal(sp.thruster, false);
  p.money = 400000;
  ok(g, id, 'buyship', { ship: 'neuf:grand' });
  ok(g, id, 'buyship', { ship: 'neuf:conteneur' });
  const snapShips = g.snapshot(T0, new Set()).players[0].ships;
  assert.deepEqual(snapShips.map((x) => x.thruster), [false, true, true]);
  assert.equal(SHIPS.filter((x) => x.thruster).length, 2);
  // nœuds : l'allure économe est plus lente que la normale, la rapide plus vite
  const kj = GL.planTrip(g.seed, p.id, s.uid, 0, 1, 'hambourg', 'londres', 1, 12);
  assert.deepEqual([kj.min, kj.knots, kj.max], [5, 10, 12]);
  // sortie du port : réussie, on ne gagne pas de statut de port maîtrisé
  const st0 = g.status(p);
  const out = ok(g, id, 'pilot', { mode: 'out', steps: pilotSteps(g, id, 'out') });
  assert.equal(out.mastered, false);
  assert.equal(g.status(p), st0);
  assert.ok(g.log.some((l) => l.kind === 'pilot' && l.text.includes('sortie réussie')));
  // sortie ratée avec les fonds : les remorqueurs sortent le navire (300 pièces)
  const m0 = p.money;
  ok(g, id, 'pilot', { ok: false, mode: 'out' });
  assert.equal(p.money, m0 - GL.TUG_FEE);
  assert.ok(g.log.some((l) => l.kind === 'pilot' && l.text.includes('les remorqueurs sortent')));
  // sans les fonds pour les remorqueurs : refus, rien n'est débité, il faut manœuvrer à la barre
  p.money = GL.TUG_FEE - 1;
  const r = g.act(id, 'pilot', { ok: false, mode: 'out' }, T0);
  assert.equal(r.ok, false);
  assert.ok(/remorqueurs/.test(r.error));
  assert.equal(p.money, GL.TUG_FEE - 1);
  p.money = 1000;
  // une sortie ratée suivie de l'appareillage : le navire part bien, à quai -> en mer
  ok(g, id, 'pilot', { ok: false, mode: 'out' });
  assert.equal(s.trip, null, 'la manœuvre ne met pas le navire en mer');
  ok(g, id, 'sail', { to: 'londres' }, T0);
  assert.equal(s.trip.to, 'londres');
});

test('Capital de salon paramétrable et conservé par la sauvegarde', () => {
  const g = new Game({ dayMs: DAY, now: T0, epoch: T0, seed: 7, capital: 500000 });
  const id = join(g, 'Riche'), p = g.players[id];
  assert.equal(p.money, 500000);
  assert.equal(Game.fromJSON(JSON.parse(JSON.stringify(g)), T0).capital, 500000);
  const g0 = fresh();
  assert.equal(g0.players[join(g0, 'Pauvre')].money, START.money);
  const old = JSON.parse(JSON.stringify(g)); delete old.capital;
  assert.equal(Game.fromJSON(old, T0).capital, START.money);
});

test('Sauvetage du naufragé : manœuvre en mer, prime payée au repêchage, une seule tentative', () => {
  // l'événement dépend de l'identifiant tiré au hasard à l'affiliation : on essaie jusqu'à tomber sur un naufrage
  function naufrageGame() {
    for (let k = 0; k < 400; k++) {
      const g = fresh();
      const id = join(g, 'Léa'), p = g.players[id];
      const pl = GL.planTrip(g.seed, id, 's1', 0, 1, 'hambourg', 'londres', 1, 12);
      if (pl.event === 'naufrage') { p.money = 100000; return { g: g, id: id, p: p, pl: pl }; }
    }
    return null;
  }
  const a = naufrageGame();
  assert.ok(a, 'un salon avec un naufragé sur la route de Londres');
  const g = a.g, id = a.id, p = a.p;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  assert.equal(s.uid, 's1');
  ok(g, id, 'sail', { to: 'londres' }, T0);
  assert.equal(s.trip.plan.event, 'naufrage');
  // avant la mi-traversée : le radeau n'est pas encore signalé
  let r = g.act(id, 'rescue', { steps: rescueSteps() }, T0 + 1000);
  assert.equal(r.ok, false);
  assert.ok(/pas encore/.test(r.error));
  const mid = (s.trip.t0 + s.trip.t1) / 2 + 1;
  g.tick(mid);
  assert.equal(s.trip.told, true);
  assert.ok(g.log.some((l) => l.kind === 'event' && /radeau/.test(l.text)), 'le quart signale le radeau');
  // sauvetage réussi : la prime est payée tout de suite et comptée dans les sauvetages
  const m0 = p.money, reward = a.pl.detail.reward;
  r = ok(g, id, 'rescue', { steps: rescueSteps() }, mid + 1);
  assert.equal(r.rescued, true);
  assert.equal(r.reward, reward);
  assert.equal(p.money, m0 + reward);
  assert.equal(p.fin.rescue, reward);
  assert.ok(g.log.some((l) => l.kind === 'rescue' && /repêché/.test(l.text)));
  // une seule tentative par traversée
  assert.equal(g.act(id, 'rescue', { steps: rescueSteps() }, mid + 2).ok, false);
  // à l'arrivée : pas de seconde prime
  const t1 = landing(g, s);
  g.tick(t1 + 1);
  ok(g, id, 'pilot', { mode: 'in', steps: pilotSteps(g, id, 'in') }, t1 + 5);
  assert.equal(s.port, 'londres');
  assert.equal(p.fin.rescue, reward);
  // sauvetage raté : rien n'est payé, le radeau est perdu, pas de prime à l'arrivée non plus
  const b = naufrageGame();
  assert.ok(b, 'un autre salon avec un naufragé');
  const g2 = b.g, id2 = b.id, p2 = b.p;
  ok(g2, id2, 'buyship', { ship: 'neuf:caboteur' });
  const s2 = ship(p2);
  ok(g2, id2, 'sail', { to: 'londres' }, T0);
  const mid2 = (s2.trip.t0 + s2.trip.t1) / 2 + 1;
  g2.tick(mid2);
  const m2 = p2.money;
  r = ok(g2, id2, 'rescue', { ok: false }, mid2 + 1);
  assert.equal(r.rescued, false);
  assert.equal(p2.money, m2);
  assert.equal(p2.fin.rescue, 0);
  assert.ok(g2.log.some((l) => l.kind === 'rescue' && /éloigne/.test(l.text)));
  assert.equal(g2.act(id2, 'rescue', { ok: true }, mid2 + 2).ok, false);
  const t2 = landing(g2, s2);
  g2.tick(t2 + 1);
  ok(g2, id2, 'pilot', { mode: 'in', steps: pilotSteps(g2, id2, 'in') }, t2 + 5);
  assert.equal(s2.port, 'londres');
  assert.equal(p2.fin.rescue, 0, 'aucune prime automatique à l\'arrivée');
  // à quai, pas de sauvetage
  assert.equal(g2.act(id2, 'rescue', { ok: true }, T0).ok, false);
});

test('Champ d\'icebergs : routes du nord, remorqueurs, chocs, champ ignoré', () => {
  // seules les routes qui dépassent 60° N traversent les glaces
  assert.equal(GL.icyPts(WORLD.routeBetween('pointhope', 'vancouver').line), true);
  assert.equal(GL.icyPts(WORLD.routeBetween('pointhope', 'tokyo').line), true);
  assert.equal(GL.icyPts(WORLD.routeBetween('hambourg', 'londres').line), false);
  assert.equal(GL.icyPts([]), false);
  assert.equal(GL.ICE_LAT, 60);

  function iceGame(modelId, to) {
    const g = fresh();
    const id = join(g, 'Léa'), p = g.players[id];
    p.money = 300000; p.port = 'pointhope';
    ok(g, id, 'buyship', { ship: 'neuf:' + modelId });
    const s = ship(p);
    s.fuel = 99999;
    ok(g, id, 'sail', { to: to || 'vancouver' }, T0);
    s.trip.seen = 1e15; if (s.trip.plan.event === 'avarie') s.trip.plan.event = null;   // mer d'huile : seul le champ peut abîmer la coque ici
    return { g: g, id: id, p: p, s: s, mid: (s.trip.t0 + s.trip.t1) / 2 + 1 };
  }

  // route sans glaces : rien à piloter
  {
    const g = fresh();
    const id = join(g, 'Léa'), p = g.players[id];
    p.money = 100000;
    ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
    ok(g, id, 'sail', { to: 'londres' }, T0);
    assert.equal(ship(p).trip.ice, null);
    g.tick((ship(p).trip.t0 + ship(p).trip.t1) / 2 + 1);
    const r = g.act(id, 'ice', { steps: fieldSteps(g, id, 'ice') }, T0 + 5);
    assert.equal(r.ok, false);
    assert.ok(/Pas d'icebergs/.test(r.error));
  }

  // remorqueurs : seulement avec les fonds, une seule fois
  {
    const a = iceGame('caboteur');
    assert.equal(a.s.trip.ice.done, false);
    assert.equal(a.s.trip.ice.hits, 0);
    assert.ok(a.s.trip.ice.seed, 'le serveur tire la disposition du champ');
    let r = a.g.act(a.id, 'ice', { tug: true }, T0 + 10);
    assert.equal(r.ok, false, 'avant la mi-traversée, le champ n\'est pas en vue');
    assert.ok(/pas encore/.test(r.error));
    a.g.tick(a.mid);
    assert.equal(a.s.trip.told, true);
    assert.ok(a.g.log.some((l) => l.kind === 'ice' && /icebergs/.test(l.text)), 'le quart signale le champ');
    a.p.money = GL.TUG_FEE - 1;
    r = a.g.act(a.id, 'ice', { tug: true }, a.mid + 1);
    assert.equal(r.ok, false);
    assert.ok(/remorqueurs/.test(r.error));
    assert.equal(a.s.trip.ice.done, false);
    a.p.money = 1000;
    r = ok(a.g, a.id, 'ice', { tug: true }, a.mid + 2);
    assert.equal(r.tug, true);
    assert.equal(a.p.money, 1000 - GL.TUG_FEE);
    assert.equal(a.p.fin.tugs, GL.TUG_FEE);
    assert.equal(a.s.trip.ice.done, true);
    assert.equal(a.s.cond, 100, 'les remorqueurs ne touchent pas la coque');
    assert.equal(a.g.act(a.id, 'ice', { tug: true }, a.mid + 3).ok, false, 'déjà passé');
  }

  // traversée à la barre : réussie avec deux chocs (état −6), un seul essai par champ
  {
    const a = iceGame('cargo');
    a.g.tick(a.mid);
    // le serveur rejoue la trace : c'est lui qui compte les chocs (revue C2)
    const r = ok(a.g, a.id, 'ice', { steps: fieldSteps(a.g, a.id, 'ice') }, a.mid + 1);
    assert.equal(r.done, true);
    assert.equal(r.hits, 0, 'une passe propre ne donne aucun choc');
    assert.equal(a.s.cond, 100);
    assert.equal(a.s.trip.ice.done, true);
    assert.equal(a.p.fin.tugs, 0);
    assert.ok(a.g.log.some((l) => l.kind === 'ice' && /sans toucher la glace/.test(l.text)));
    assert.equal(a.g.act(a.id, 'ice', { steps: fieldSteps(a.g, a.id, 'ice') }, a.mid + 2).ok, false, 'un seul essai par champ');
  }

  // manœuvre ratée avec les fonds : les remorqueurs prennent le relais ; sans fonds : on reprend la barre
  {
    const a = iceGame('grand');
    a.g.tick(a.mid);
    a.p.money = 100;
    let r = a.g.act(a.id, 'ice', { steps: fieldCrashSteps(a.g, a.id, 'ice') }, a.mid + 1);
    assert.equal(r.ok, false);
    assert.equal(r.retry, true);
    assert.equal(r.hits, GL.ICE_MAX_HITS, 'les chocs sont plafonnés');
    assert.equal(a.s.cond, 100 - GL.ICE_MAX_HITS * GL.ICE_HIT);
    assert.equal(a.p.money, 100, 'rien n\'est débité sans les fonds');
    assert.equal(a.s.trip.ice.done, false);
    r = a.g.act(a.id, 'ice', { steps: fieldCrashSteps(a.g, a.id, 'ice') }, a.mid + 2);
    assert.equal(r.ok, false, 'toujours sans fonds');
    r = ok(a.g, a.id, 'ice', { steps: fieldSteps(a.g, a.id, 'ice') }, a.mid + 3);
    assert.equal(r.done, true);
    assert.equal(a.s.cond, 100 - 2 * GL.ICE_MAX_HITS * GL.ICE_HIT, 'les degats des deux tentatives restent');

    const b = iceGame('conteneur');
    b.g.tick(b.mid);
    const m0 = b.p.money;
    r = ok(b.g, b.id, 'ice', { steps: fieldCrashSteps(b.g, b.id, 'ice') }, b.mid + 1);
    assert.equal(r.tug, true);
    assert.equal(b.p.money, m0 - GL.TUG_FEE);
    assert.ok(b.s.cond < 100, 'la coque a trinqué');
    assert.equal(b.s.trip.ice.done, true);
    assert.ok(b.g.log.some((l) => l.kind === 'ice' && /renonce/.test(l.text)));
  }

  // champ ignoré : remorqueurs d'office à l'arrivée si la caisse suit, sinon état −5
  {
    const a = iceGame('caboteur');
    a.g.tick(a.mid);
    const m0 = a.p.money;
    const t1 = landing(a.g, a.s);
    a.g.tick(t1 + 1);
    assert.ok(a.s.trip.enter, 'le navire attend devant le port');
    ok(a.g, a.id, 'pilot', { mode: 'in', steps: pilotSteps(a.g, a.id, 'in') }, t1 + 2);   // accostage à la barre
    assert.equal(a.s.port, 'vancouver');
    assert.ok(a.g.log.some((l) => l.kind === 'arrive' && /remorqueurs/.test(l.text)));
    assert.equal(a.p.fin.tugs, GL.TUG_FEE);
    assert.ok(a.p.money <= m0 - GL.TUG_FEE, 'les remorqueurs sont payés à l\'arrivée');

    const b = iceGame('caboteur');
    b.g.tick(b.mid);
    b.p.money = 0; b.p.debt = 0;
    const t1b = landing(b.g, b.s);
    b.g.tick(t1b + 1);
    ok(b.g, b.id, 'pilot', { mode: 'in', steps: pilotSteps(b.g, b.id, 'in') }, t1b + 2);   // accostage à la barre
    assert.equal(b.s.port, 'vancouver');
    assert.ok(b.g.log.some((l) => l.kind === 'arrive' && /sans pilote/.test(l.text)));
    assert.ok(b.s.cond <= 100 - GL.ICE_MISS - 1, 'la coque a trinqué');
    assert.equal(b.p.fin.tugs, 0);
  }

  // le capitaine qui a pris la barre est attendu devant le champ (5 minutes au plus), puis le champ est passé d'office
  {
    const a = iceGame('caboteur');
    a.g.tick(a.mid);
    const t1 = a.s.trip.t1, near = t1 - 60000;   // la barre est prise une minute avant l'arrivée prévue
    ok(a.g, a.id, 'ice', { start: true }, near);
    assert.equal(a.s.trip.ice.started, near);
    a.g.tick(t1 + 1000);
    assert.equal(a.s.trip !== null, true, 'le navire attend devant le champ');
    assert.ok(a.s.trip.t1 > t1);
    assert.equal(a.s.port, null);
    a.g.tick(near + GL.FIELD_GRACE + 70000);
    assert.ok(a.s.trip && a.s.trip.enter, 'le navire attend devant le port');
    ok(a.g, a.id, 'pilot', { mode: 'in', steps: pilotSteps(a.g, a.id, 'in') }, near + GL.FIELD_GRACE + 80000);   // accostage à la barre
    assert.equal(a.s.port, 'vancouver', 'au bout de la grâce, le champ est passé d\'office');
    assert.equal(a.p.fin.tugs, GL.TUG_FEE);
  }

  // à quai : pas de champ d'icebergs
  {
    const g = fresh();
    const id = join(g, 'Léa'), p = g.players[id];
    p.money = 100000;
    ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
    assert.equal(g.act(id, 'ice', { steps: fieldSteps(g, id, 'ice') }, T0).ok, false);
  }
});

test('Hauts-fonds : mers peu profondes, échouage, remorqueurs, champ ignoré', () => {
  // seules les routes qui traversent une mer peu profonde ont des hauts-fonds
  assert.equal(GL.shoalPts(WORLD.routeBetween('hambourg', 'rotterdam').line), 'la mer du Nord et la Manche');
  assert.equal(GL.shoalPts(WORLD.routeBetween('londres', 'newyork').line), 'la mer du Nord et la Manche');
  assert.equal(GL.shoalPts(WORLD.routeBetween('rio', 'buenosaires').line), 'le Rio de la Plata');
  assert.ok(/Malacca/.test(GL.shoalPts(WORLD.routeBetween('singapour', 'bangkok').line)));
  assert.equal(GL.shoalPts(WORLD.routeBetween('hongkong', 'shanghai').line), 'la mer Jaune et la mer de Chine orientale');
  assert.equal(GL.shoalPts(WORLD.routeBetween('sanfrancisco', 'panama').line), 'le Golfe de Panama');
  assert.equal(GL.shoalPts(WORLD.routeBetween('genes', 'dakar').line), null);
  assert.equal(GL.shoalPts(WORLD.routeBetween('pointhope', 'vancouver').line), null, 'les glaces passent avant les hauts-fonds');
  assert.equal(GL.shoalPts([]), null);
  assert.equal(GL.SHOAL_HIT, 10);

  function shoalGame(modelId) {
    const g = fresh();
    const id = join(g, 'Léa'), p = g.players[id];
    p.money = 300000;
    ok(g, id, 'buyship', { ship: 'neuf:' + modelId });
    const s = ship(p);
    s.fuel = 99999;
    ok(g, id, 'sail', { to: 'rotterdam' }, T0);
    s.trip.seen = 1e15; if (s.trip.plan.event === 'avarie') s.trip.plan.event = null;   // mer d'huile : seul le champ peut abîmer la coque ici
    return { g: g, id: id, p: p, s: s, mid: (s.trip.t0 + s.trip.t1) / 2 + 1 };
  }

  // route sans hauts-fonds : rien à piloter
  {
    const g = fresh();
    const id = join(g, 'Léa'), p = g.players[id];
    p.money = 100000; p.port = 'genes';
    ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
    const s = ship(p);
    ok(g, id, 'sail', { to: 'dakar' }, T0);
    assert.equal(s.trip.shoal, null);
    g.tick((s.trip.t0 + s.trip.t1) / 2 + 1);
    const r = g.act(id, 'shoal', { steps: fieldSteps(g, id, 'shoal') }, T0 + 5);
    assert.equal(r.ok, false);
    assert.ok(/Pas de bancs de sable/.test(r.error));
  }

  // passage à la barre sans toucher le fond : aucun dégât
  {
    const a = shoalGame('caboteur');
    assert.equal(a.s.trip.shoal.done, false);
    assert.equal(a.s.trip.shoal.hits, 0);
    assert.equal(a.s.trip.shoal.zone, 'la mer du Nord et la Manche');
    assert.equal(a.s.trip.ice, null);
    let r = a.g.act(a.id, 'shoal', { tug: true }, T0 + 10);
    assert.equal(r.ok, false, 'avant la mi-traversée, les hauts-fonds ne sont pas en vue');
    assert.ok(/pas encore/.test(r.error));
    a.g.tick(a.mid);
    assert.ok(a.g.log.some((l) => l.kind === 'shoal' && /bancs de sable/.test(l.text) && /mer du Nord/.test(l.text)), 'le quart signale les hauts-fonds');
    r = ok(a.g, a.id, 'shoal', { steps: fieldSteps(a.g, a.id, 'shoal') }, a.mid + 1);
    assert.equal(r.hits, 0);
    assert.equal(a.s.cond, 100);
    assert.equal(a.s.trip.shoal.done, true);
    assert.equal(a.p.fin.tugs, 0);
    assert.ok(a.g.log.some((l) => l.kind === 'shoal' && /sans toucher le fond/.test(l.text)));
    assert.equal(a.g.act(a.id, 'shoal', { steps: fieldSteps(a.g, a.id, 'shoal') }, a.mid + 2).ok, false, 'déjà passés');
  }

  // échouage avec les fonds : coque endommagée (−10 %), remorqueurs (300 pièces)
  {
    const a = shoalGame('cargo');
    a.g.tick(a.mid);
    const m0 = a.p.money;
    const r = ok(a.g, a.id, 'shoal', { steps: fieldCrashSteps(a.g, a.id, 'shoal') }, a.mid + 1);
    assert.equal(r.tug, true);
    assert.equal(a.p.money, m0 - GL.TUG_FEE);
    assert.equal(a.p.fin.tugs, GL.TUG_FEE);
    assert.equal(a.s.cond, 100 - GL.SHOAL_HIT, 'la coque est endommagée');
    assert.equal(a.s.trip.shoal.done, true);
    assert.ok(a.g.log.some((l) => l.kind === 'shoal' && /s'échoue/.test(l.text)));
  }

  // échouage sans les fonds : rien n'est débité, la coque a trinqué, il faut reprendre la barre
  {
    const a = shoalGame('grand');
    a.g.tick(a.mid);
    a.p.money = 50;
    let r = a.g.act(a.id, 'shoal', { steps: fieldCrashSteps(a.g, a.id, 'shoal') }, a.mid + 1);
    assert.equal(r.ok, false);
    assert.equal(r.retry, true);
    assert.equal(a.p.money, 50);
    assert.equal(a.s.cond, 100 - GL.SHOAL_HIT);
    assert.equal(a.s.trip.shoal.done, false);
    r = ok(a.g, a.id, 'shoal', { steps: fieldSteps(a.g, a.id, 'shoal') }, a.mid + 2);
    assert.equal(r.done, true);
    assert.equal(a.s.cond, 100 - GL.SHOAL_HIT, 'les dégâts de l échouage restent');
  }

  // remorqueurs d'emblée : 300 pièces, la coque n'est pas touchée
  {
    const a = shoalGame('conteneur');
    a.g.tick(a.mid);
    a.p.money = GL.TUG_FEE - 1;
    let r = a.g.act(a.id, 'shoal', { tug: true }, a.mid + 1);
    assert.equal(r.ok, false);
    a.p.money = 1000;
    r = ok(a.g, a.id, 'shoal', { tug: true }, a.mid + 2);
    assert.equal(r.tug, true);
    assert.equal(a.p.money, 1000 - GL.TUG_FEE);
    assert.equal(a.s.cond, 100);
  }

  // hauts-fonds ignorés : remorqueurs d'office à l'arrivée si la caisse suit, sinon état −10
  {
    const a = shoalGame('caboteur');
    a.g.tick(a.mid);
    const t1 = landing(a.g, a.s);
    a.g.tick(t1 + 1);
    assert.ok(a.s.trip.enter, 'le navire attend devant le port');
    ok(a.g, a.id, 'pilot', { mode: 'in', steps: pilotSteps(a.g, a.id, 'in') }, t1 + 2);   // accostage à la barre
    assert.equal(a.s.port, 'rotterdam');
    assert.ok(a.g.log.some((l) => l.kind === 'arrive' && /bancs de sable passés avec les remorqueurs/.test(l.text)));
    assert.equal(a.p.fin.tugs, GL.TUG_FEE);

    const b = shoalGame('caboteur');
    b.g.tick(b.mid);
    b.p.money = 0; b.p.debt = 0;
    const t1b = landing(b.g, b.s);
    b.g.tick(t1b + 1);
    ok(b.g, b.id, 'pilot', { mode: 'in', steps: pilotSteps(b.g, b.id, 'in') }, t1b + 2);   // accostage à la barre
    assert.equal(b.s.port, 'rotterdam');
    assert.ok(b.g.log.some((l) => l.kind === 'arrive' && /bancs de sable passés sans pilote/.test(l.text)));
    assert.ok(b.s.cond <= 100 - GL.SHOAL_MISS, 'la coque a trinqué');
    assert.equal(b.p.fin.tugs, 0);
  }

  // le capitaine qui a pris la barre est attendu devant les hauts-fonds (5 minutes au plus)
  {
    const a = shoalGame('caboteur');
    a.g.tick(a.mid);
    const t1 = a.s.trip.t1, near = t1 - 60000;
    ok(a.g, a.id, 'shoal', { start: true }, near);
    a.g.tick(t1 + 1000);
    assert.equal(a.s.trip !== null, true, 'le navire attend devant les hauts-fonds');
    a.g.tick(near + GL.FIELD_GRACE + 70000);
    assert.ok(a.s.trip && a.s.trip.enter, 'le navire attend devant le port');
    ok(a.g, a.id, 'pilot', { mode: 'in', steps: pilotSteps(a.g, a.id, 'in') }, near + GL.FIELD_GRACE + 80000);   // accostage à la barre
    assert.equal(a.s.port, 'rotterdam');
  }
});

test('Quarantaine (fièvre) : le port ferme, le navire est retenu et la coque trinque', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  // un port voisin est en quarantaine certains jours (fenêtre de 3 jours)
  let found = null;
  for (let d = 2; d <= 80 && !found; d++) {
    for (const nb of WORLD.neighbors('hambourg')) {
      if (GL.quarantined(g.seed, d, nb) && GL.quarantined(g.seed, d + 1, nb)) { found = { d: d, port: nb }; break; }
    }
  }
  assert.ok(found, 'des ports sont en quarantaine certains jours');
  gotoDay(g, id, found.d);
  ok(g, id, 'sail', { to: found.port }, T0 + (found.d - 1) * DAY + 2);
  const t1 = landing(g, s);
  g.tick(t1 + 1000);
  assert.ok(s.trip.enter, 'le navire attend devant le port');
  ok(g, id, 'pilot', { mode: 'in', steps: pilotSteps(g, id, 'in') }, t1 + 2000);   // accostage à la barre
  // le navire attrape la maladie : coque entamée, quarantaine de deux jours
  assert.ok(s.quarantine, 'le navire est en quarantaine');
  assert.equal(s.quarantine.until, g.dayOf(t1 + 2000) + GL.QUARANTINE_DAYS);
  assert.ok(s.cond < 100, 'la coque a trinqué');
  assert.ok(g.log.some((l) => l.kind === 'arrive' && /quarantaine/.test(l.text)));
  // en quarantaine, on ne peut pas appareiller
  const r = g.act(id, 'sail', { to: 'hambourg' }, t1 + 3000);
  assert.equal(r.ok, false);
  assert.ok(/quarantaine/.test(r.error));
  // la quarantaine est levée au bout de quelques jours
  gotoDay(g, id, g.dayOf(t1 + 3000) + GL.QUARANTINE_DAYS + 1);
  assert.equal(s.quarantine, null);
  assert.ok(g.log.some((l) => l.kind === 'quarantine' && /levée/.test(l.text)));
});

test('Rats : un navire mal tenu s\'infeste, la cargaison est rongée, la révision les chasse', () => {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 200000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  s.cond = 40;                                   // mal tenu
  const o = g.offers('hambourg').filter((x) => x.qty <= 160)[0];
  ok(g, id, 'charter', { offer: o.id });
  const total = s.contract.total;
  // on cherche un jour où les rats s'installent
  let day = 0;
  for (let d = 2; d <= 40 && !day; d++) if (GL.ratsIn(g.seed, d, s.uid, 40)) day = d;
  assert.ok(day, 'les rats s\'installent un jour ou l\'autre');
  gotoDay(g, id, day);
  assert.equal(s.rats, 1, 'les rats sont dans la cale');
  assert.equal(s.cond, 40 - GL.RATS_HULL);
  assert.ok(g.log.some((l) => l.kind === 'rats' && /rats/.test(l.text)));
  // la cargaison est rongée au débarquement
  ok(g, id, 'sail', { to: o.to }, T0 + (day - 1) * DAY + 2);
  const plan = s.trip.plan, t1 = landing(g, s);
  g.tick(t1 + 1000);
  ok(g, id, 'pilot', { mode: 'in', steps: pilotSteps(g, id, 'in') }, t1 + 2000);
  let exp = total;
  if (plan.event === 'cargo') exp = Math.round(exp * 0.75);
  exp = Math.round(exp * (1 - GL.RATS_CARGO));
  assert.equal(p.fin.freight, exp, 'les rats ont mangé un quart de la cargaison');
  // la révision chasse les rats
  const before = s.cond;
  ok(g, id, 'repair', { target: 100 }, t1 + 3000);
  assert.equal(s.rats, null);
  assert.ok(s.cond > before);
  assert.ok(g.log.some((l) => l.kind === 'rats' && /chassé/.test(l.text)));
});

test('Sortie du port : les remorqueurs ne paient pas un départ impossible (revue M1)', () => {
  const g = fresh();
  const id = join(g, 'Lea');
  const p = g.players[id];
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  p.money = 200000;
  // le navire est retenu en quarantaine : le départ est impossible
  s.quarantine = { until: 5 };
  const argent = p.money;
  const out = g.act(id, 'pilot', { ok: false, mode: 'out', to: 'londres' }, T0);
  assert.equal(out.ok, false, 'la manœuvre de sortie doit être refusée');
  assert.equal(out.noSail, true);
  assert.match(out.error, /quarantaine/);
  assert.equal(p.money, argent, 'aucune pièce ne doit être perdue');
  // l'appareillage reste refusé, lui aussi
  const sail = g.act(id, 'sail', { to: 'londres' }, T0);
  assert.equal(sail.ok, false);
  assert.equal(p.money, argent);
});

test('Sortie du port : les remorqueurs sont remboursés si l\'appareillage échoue (revue M1)', () => {
  const g = fresh();
  const id = join(g, 'Lea');
  const p = g.players[id];
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  p.money = 200000;
  const argent = p.money;
  // la manœuvre de sortie est ratée : les remorqueurs prennent 300 pièces
  const out = ok(g, id, 'pilot', { ok: false, mode: 'out', to: 'londres' }, T0);
  assert.equal(out.fee, GL.TUG_FEE);
  assert.equal(p.money, argent - GL.TUG_FEE);
  // entre-temps, le navire est mis en quarantaine : l'appareillage devient impossible
  s.quarantine = { until: 5 };
  const sail = g.act(id, 'sail', { to: 'londres' }, T0);
  assert.equal(sail.ok, false);
  assert.equal(p.money, argent, 'les remorqueurs doivent être remboursés');
  assert.ok(g.log.some((l) => l.kind === 'tugs' && /rembours/.test(l.text)));
});

test('Sortie du port : si le départ est possible, la manœuvre et l\'appareillage se suivent', () => {
  const g = fresh();
  const id = join(g, 'Lea');
  const p = g.players[id];
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  p.money = 200000;
  ok(g, id, 'pilot', { mode: 'out', steps: pilotSteps(g, id, 'out'), to: 'londres' }, T0);
  ok(g, id, 'sail', { to: 'londres' }, T0);
  assert.ok(s.trip, 'le navire est parti');
});
test('Quarantaine : levée le jour venu, et jours restants visibles (revue M4)', () => {
  const g = fresh();
  const id = join(g, 'Lea');
  const p = g.players[id];
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  const jour = g.day;
  s.quarantine = { until: jour + 2 };
  let snap = g.snapshot(T0, new Set());
  assert.equal(snap.players[0].ships[0].quarantineLeft, 2, 'deux jours de retenue sont annoncés');
  // le lendemain, le navire est toujours retenu
  gotoDay(g, id, jour + 1);
  snap = g.snapshot(T0 + DAY, new Set());
  assert.equal(snap.players[0].ships[0].quarantineLeft, 1);
  assert.equal(g.act(id, 'sail', { to: 'londres' }, T0 + DAY).ok, false);
  // le surlendemain, la quarantaine est levée : le navire peut repartir
  gotoDay(g, id, jour + 2);
  assert.equal(s.quarantine, null, 'la quarantaine doit être levée le jour venu');
  snap = g.snapshot(T0 + 2 * DAY, new Set());
  assert.equal(snap.players[0].ships[0].quarantineLeft, 0);
  assert.equal(g.act(id, 'sail', { to: 'londres' }, T0 + 2 * DAY).ok, true);
});

test('La grace d\'entree au port suit la duree du jour (revue m5)', () => {
  const lent = fresh();
  assert.equal(lent.graceMs(), DAY, 'en temps réel, le navire attend une journée entière');
  const vif = fresh({ dayMs: 300000 });
  assert.equal(vif.graceMs(), 300000, 'en partie rapide aussi, un jour de jeu');
});

test('Manoeuvre de port : le serveur rejoue les entrees du capitaine (revue C2)', () => {
  const g = fresh();
  const id = join(g, 'Lea');
  const p = g.players[id];
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  // le navire attend devant le port
  s.trip = { from: 'hambourg', to: 'londres', t0: T0 - 1000, t1: T0 - 1000, pts: [], days: 1, plan: {}, told: true, ice: null, shoal: null };
  g.tick(T0 + 1000);
  assert.ok(s.trip.enter, 'le navire attend devant le port');
  // une trace qui reussit : le serveur la rejoue, le port est maitrise
  const out = ok(g, id, 'pilot', { mode: 'in', steps: pilotSteps(g, id, 'in') }, T0 + 2000);
  assert.equal(out.mastered, true, 'le port est maitrise apres un accostage rejoue');
  assert.ok(p.mastered.londres);
  assert.ok(g.log.some((l) => l.kind === 'pilot' && /navire garé sans remorqueurs/.test(l.text)));
});

test('Manoeuvre de port : declarer un resultat sans trace ne vaut rien (revue C2)', () => {
  const g = fresh();
  const id = join(g, 'Lea');
  const p = g.players[id];
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  p.money = 200000;
  const s = ship(p);
  s.trip = { from: 'hambourg', to: 'londres', t0: T0 - 1000, t1: T0 - 1000, pts: [], days: 1, plan: {}, told: true, ice: null, shoal: null };
  g.tick(T0 + 1000);
  const maitrise = Object.keys(p.mastered || {}).length;
  // un client bricolé annonce un accostage reussi sans envoyer d'entrees
  const out = g.act(id, 'pilot', { ok: true, mode: 'in', steps: [] }, T0 + 2000);
  assert.equal(out.ok, true);
  assert.equal(out.mastered, false, 'pas de port maitrise sans manoeuvre rejouee');
  assert.equal(Object.keys(p.mastered || {}).length, maitrise);
  assert.equal(out.fee, GL.TUG_FEE, 'les remorqueurs prennent le relais');
  assert.equal(p.money, 200000 - GL.TUG_FEE);
});

test('Manoeuvre de port : une trace qui rate ne maitrise pas le port (revue C2)', () => {
  const g = fresh();
  const id = join(g, 'Lea');
  const p = g.players[id];
  p.money = 200000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  s.trip = { from: 'hambourg', to: 'londres', t0: T0 - 1000, t1: T0 - 1000, pts: [], days: 1, plan: {}, told: true, ice: null, shoal: null };
  g.tick(T0 + 1000);
  // une trace qui ne fait rien : le navire reste au poste d'accostage
  const out = g.act(id, 'pilot', { mode: 'in', steps: [[0, 600]] }, T0 + 2000);
  assert.equal(out.mastered, false);
  assert.equal(out.fee, GL.TUG_FEE);
});

test('Sauvetage : declarer un repchage sans trace ne donne pas la prime (revue C2)', () => {
  function naufrageGame() {
    for (let k = 0; k < 400; k++) {
      const g = fresh();
      const id = join(g, 'Léa'), p = g.players[id];
      const pl = GL.planTrip(g.seed, id, 's1', 0, 1, 'hambourg', 'londres', 1, 12);
      if (pl.event === 'naufrage') { p.money = 100000; return { g: g, id: id, p: p }; }
    }
    return null;
  }
  const a = naufrageGame();
  assert.ok(a, 'un salon avec un naufragé sur la route de Londres');
  const g = a.g, id = a.id, p = a.p;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  ok(g, id, 'sail', { to: 'londres' }, T0);
  const mid = (s.trip.t0 + s.trip.t1) / 2 + 1;
  g.tick(mid);
  assert.equal(s.trip.told, true);
  const m0 = p.money;
  // un client bricolé annonce un repchage reussi sans envoyer d'entrees
  const out = g.act(id, 'rescue', { ok: true }, mid + 1);
  assert.equal(out.ok, true);
  assert.equal(out.rescued, false, 'pas de prime sans manœuvre rejouée');
  assert.equal(p.fin.rescue, 0);
  assert.equal(p.money, m0);
});

test('Champ de mer : declarer une traverse sans trace ne vaut rien (revue C2)', () => {
  const g = fresh();
  const id = join(g, 'Lea'), p = g.players[id];
  p.money = 300000; p.port = 'pointhope';
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p);
  s.fuel = 99999;
  ok(g, id, 'sail', { to: 'vancouver' }, T0);
  const mid = (s.trip.t0 + s.trip.t1) / 2 + 1;
  g.tick(mid);
  assert.ok(s.trip.ice, 'la route du nord a des glaces');
  const cond0 = s.cond;
  // un client bricolé annonce une traversée reussie, sans entrer
  const r = g.act(id, 'ice', { ok: true, hits: 0 }, mid + 1);
  assert.equal(r.ok, true);
  assert.equal(r.hits, 0, 'aucun choc sansmaneuvre rejouee');
  assert.equal(r.tug, true, 'les remorqueurs prennent le relais');
  assert.equal(s.cond, cond0, 'la coque n\'est pas touchee');
  assert.ok(g.log.some((l) => l.kind === 'ice' && /renonce/.test(l.text)));
});

// ---------- la journée : télégrammes et grande affaire
const DAILY = require('../shared/daily.js');
function captain() {
  const g = fresh();
  const id = join(g, 'Léa'), p = g.players[id];
  p.money = 100000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  return { g: g, id: id, p: p, s: ship(p) };
}
// place un télégramme choisi (le tirage du jour dépend de la graine)
function tele(c, extra) {
  const it = Object.assign({ key: 't', uid: c.s.uid, port: c.s.port, done: null, result: null }, extra);
  c.p.daily.items = [it];
  return it;
}

test('La journée : trois télégrammes à quai, renouvelés le lendemain, stables dans la journée', () => {
  const c = captain();
  assert.equal(c.p.daily.items.length, DAILY.QUAY_COUNT);
  const keys = c.p.daily.items.map((d) => d.key);
  c.g.tick(T0 + 3600000);
  assert.deepEqual(c.p.daily.items.map((d) => d.key), keys);
  gotoDay(c.g, c.id, 2);
  assert.equal(c.p.daily.day, 2);
  assert.notDeepEqual(c.p.daily.items.map((d) => d.key), keys);
  assert.equal(c.g.snapshot(T0 + DAY, new Set()).players[0].daily.length, DAILY.QUAY_COUNT);
});

test('La journée : un passager paie à destination, et reste à quai si on part ailleurs', () => {
  for (const to of ['londres', 'rotterdam']) {
    const c = captain();
    tele(c, { type: 'passager', to: 'londres', pay: 500 });
    ok(c.g, c.id, 'daily', { key: 't', choice: 'yes' });
    assert.equal(c.g.act(c.id, 'daily', { key: 't', choice: 'yes' }, T0).ok, false, 'une seule réponse');
    ok(c.g, c.id, 'sail', { to: to }, T0);
    assert.equal(c.s.extras.length, to === 'londres' ? 1 : 0);
    c.g.arrive(c.p, c.s, T0 + DAY);
    assert.equal(c.p.fin.extra, to === 'londres' ? 500 : 0);
  }
});

test('La journée : trop tard quand le navire est parti, et rien n\'est dû pour un télégramme ignoré', () => {
  const c = captain();
  tele(c, { type: 'marins', cost: 200 });
  ok(c.g, c.id, 'sail', { to: 'londres' }, T0);
  const money = c.p.money;
  assert.equal(c.g.act(c.id, 'daily', { key: 't', choice: 'yes' }, T0).ok, false);
  assert.equal(c.p.money, money);
});

test('La journée : don (statut), lot de carburant, carénage et tuyau du courtier', () => {
  const c = captain();
  const st = c.g.status(c.p);
  tele(c, { type: 'marins', cost: 200 });
  ok(c.g, c.id, 'daily', { key: 't', choice: 'yes' });
  assert.equal(c.p.rep, 1);
  assert.ok(c.g.status(c.p) >= st);
  c.s.fuel = 10;
  tele(c, { type: 'soute', qty: 50, price: 8 });
  ok(c.g, c.id, 'daily', { key: 't', choice: 'yes' });
  assert.equal(c.s.fuel, 60);
  c.s.cond = 70;
  tele(c, { type: 'chantier', gain: 8, cost: 100 });
  ok(c.g, c.id, 'daily', { key: 't', choice: 'yes' });
  assert.equal(c.s.cond, 78);
  tele(c, { type: 'rumeur', cost: 60 });
  assert.match(ok(c.g, c.id, 'daily', { key: 't', choice: 'yes' }).result, /demain/);
});

test('Grande affaire : la première cargaison livrée au port de la semaine empoche la prime, une seule fois', () => {
  const c = captain();
  const race = c.g.race();
  for (let i = 0; i < 2; i++) {
    c.s.trip = { from: 'x', to: race.port, plan: null };
    c.s.contract = { good: 'sel', to: race.port, qty: 10, rate: 1, total: 10 };
    c.g.arrive(c.p, c.s, T0);
  }
  assert.equal(c.p.fin.race, race.prize);
  assert.equal(c.g.race().winner.name, 'Léa');
  assert.equal(GL.Game.fromJSON(c.g.toJSON(), T0).race().winner.name, 'Léa', 'sauvegardé');
});

test('La journée en mer : pêche, épave et bouteille coûtent de la soute et ne plantent jamais', () => {
  for (const type of ['peche', 'epave', 'bouteille']) {
    const c = captain();
    ok(c.g, c.id, 'sail', { to: 'londres' }, T0);
    gotoDay(c.g, c.id, 1);
    const fuel = c.s.fuel;
    tele(c, { type: type, port: null, fuel: type === 'bouteille' ? 0 : 8, pay: 90 });
    assert.ok(ok(c.g, c.id, 'daily', { key: 't', choice: 'yes' }).result);
    assert.equal(c.s.fuel, type === 'bouteille' ? fuel : fuel - 8);
    assert.equal(DAILY.describe(c.p.daily.items[0]).yes.length > 0, true);
  }
});

test('Vendre un navire précis de la flotte, sans toucher au navire actif', () => {
  const g = fresh(), id = join(g, 'Léa'), p = g.players[id];
  p.money = 300000;
  ['neuf:caboteur', 'neuf:cargo', 'neuf:caboteur'].forEach((x) => ok(g, id, 'buyship', { ship: x }));
  const [a, b, c] = p.ships;
  ok(g, id, 'selectship', { i: 2 });
  const m0 = p.money, out = ok(g, id, 'sellship', { uid: a.uid });
  assert.equal(p.money, m0 + out.price);
  assert.deepEqual(p.ships.map((s) => s.uid), [b.uid, c.uid]);
  assert.equal(ship(p).uid, c.uid, 'le navire actif reste le même');
  assert.equal(g.act(id, 'sellship', { uid: 9999 }, T0).ok, false, 'navire inconnu');
  ok(g, id, 'selectship', { i: 0 });
  ok(g, id, 'sail', { to: 'londres' }, T0);
  assert.equal(g.act(id, 'sellship', { uid: b.uid }, T0).ok, false, 'en mer');
  ok(g, id, 'sellship', { uid: c.uid });
  assert.equal(p.ships.length, 1);
  assert.equal(ship(p).uid, b.uid);
});

test('Fortune : un point par jour, gardé à la sauvegarde ; un ancien salon repart de la mise de départ', () => {
  const g = fresh(), id = join(g, 'Léa'), p = g.players[id], cap = p.money;
  assert.deepEqual(p.hist, [[1, cap]]);
  p.money = 40000; g.tick(T0 + DAY + 10); g.tick(T0 + DAY + 20);
  assert.deepEqual(p.hist, [[1, cap], [2, 40000]]);
  const rev = g.rev, out = ok(g, id, 'history', {}, T0 + DAY + 30);
  assert.deepEqual(out.hist, p.hist); assert.equal(g.rev, rev, 'lecture seule');
  const raw = JSON.parse(JSON.stringify(g.toJSON()));
  assert.deepEqual(Game.fromJSON(raw, T0 + DAY + 40).players[id].hist, p.hist);
  delete raw.players[id].hist;
  assert.deepEqual(Game.fromJSON(raw, T0 + DAY + 40).players[id].hist[0], [1, cap]);
});

test('La durée dépend de la vitesse du navire : distance divisée par nœuds, sans arrondi au jour', () => {
  const pl = (speed, a) => GL.planTrip(42, 'x', 's1', 0, 1, 'singapour', 'sydney', speed, 12);
  const lent = pl(1), vite = pl(1.5);
  assert.ok(Math.abs(lent.base / vite.base - 1.5) < 1e-9);
  assert.equal(lent.nm, vite.nm);
  assert.ok(lent.nm > 3800 && lent.nm < 5500, 'Singapour-Sydney, en vrais milles : ' + lent.nm);
  assert.ok(GL.planTrip(42, 'x', 's1', 0, 1, 'hongkong', 'manille', 1, 12).base > 2, 'Hong Kong-Manille : plus de deux jours');
  const court = GL.planTrip(42, 'x', 's1', 0, 1, 'hambourg', 'rotterdam', 1, 12);
  assert.ok(Math.abs(court.base * 24 - court.nm / 10) < 1e-9, '10 nœuds, c\'est 10 milles à l\'heure');
  const g = fresh(), id = join(g, 'Léa'), p = g.players[id];
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const plan = planOf(g, p, ship(p), 'londres', 1);
  ok(g, id, 'sail', { to: 'londres' }, T0);
  if (plan.bft < 10) assert.equal(ship(p).trip.t1, T0 + Math.round(plan.days * DAY));
});

test('Gain net estimé : fret moins carburant, frais et usure ; les remorqueurs à part ; rien sur les incidents', () => {
  const s = { id: 'cargo', cond: 100 }, o = { freight: 800, opex: 135 };
  const e = GL.estimate(42, 1, s, 'hambourg', 'rotterdam', o);
  assert.equal(e.net, 800 - e.fuel - e.opex - e.wear);
  assert.equal(e.fuel, e.need * GL.fuelPriceFor('hambourg'));
  assert.equal(e.tugs, 3 * GL.TUG_FEE, 'sortie, hauts-fonds, entrée');
  assert.equal(e.netTugs, e.net - e.tugs);
  // la soute demandée au départ est la même, qu'un incident attende le navire ou non
  const needs = new Set(); for (let k = 0; k < 40; k++) needs.add(GL.planTrip(42, 'p' + k, 's1', 0, 1, 'hambourg', 'rotterdam', 1.12, 24).need);
  assert.equal(needs.size, 1);
});

test('Avance du courtier : à sec et sans argent, le navire repart ; elle est retenue sur le fret ou devient une dette', () => {
  const mk = () => { const g = fresh(), id = join(g, 'Léa'), p = g.players[id]; ok(g, id, 'buyship', { ship: 'neuf:caboteur' }); const s = ship(p); s.fuel = 0; return { g, id, p, s }; };
  const a = mk();
  assert.equal(a.g.act(a.id, 'advance', {}, T0).ok, false, 'pas de fret signé');
  const o = a.g.offers('hambourg').filter((x) => x.qty <= 160)[0];
  ok(a.g, a.id, 'charter', { offer: o.id });
  assert.equal(a.g.act(a.id, 'advance', {}, T0).ok, false, 'la caisse suffit');
  a.p.money = 10;
  assert.equal(a.g.act(a.id, 'sail', { to: o.to }, T0).ok, false, 'à sec');
  const adv = ok(a.g, a.id, 'advance').amount;
  assert.equal(a.p.money, GL.TUG_FEE, 'il reste de quoi payer les remorqueurs');
  assert.equal(a.g.act(a.id, 'advance', {}, T0).ok, false, 'une seule avance par fret');
  ok(a.g, a.id, 'sail', { to: o.to }, T0);
  a.s.trip.plan = {}; a.s.trip.ice = null; a.s.trip.shoal = null; a.p.money = 5000;
  const t = landing(a.g, a.s); a.p.lastOffice = t; a.g.tick(t + 1);
  const m0 = a.p.money;
  ok(a.g, a.id, 'pilot', { mode: 'in', steps: pilotSteps(a.g, a.id, 'in') }, t + 2);
  const race = a.g.won && a.g.won.name === a.p.name ? a.g.race().prize : 0;
  assert.equal(a.p.money, m0 + o.total - adv + race, 'retenue au débarquement');
  assert.equal(a.p.debt, 0);
  // fret abandonné : l'avance reste due
  const b = mk(); ok(b.g, b.id, 'charter', { offer: o.id }); b.p.money = 0;
  const n = ok(b.g, b.id, 'advance').amount;
  ok(b.g, b.id, 'layup', { on: true });
  assert.equal(b.p.debt, n);
});

test('Vitesse au nœud près : ralentir ménage la coque, surtout dans la tempête ; forcer l\'abîme', () => {
  const w = GL.hullPerDay;
  for (const b of [3, 8, 11]) assert.ok(w(b, 0.6) < w(b, 1) && w(b, 1) < w(b, 1.2), 'force ' + b);
  assert.ok(w(11, 1) - w(11, 0.6) > 3 * (w(3, 1) - w(3, 0.6)), 'l\'écart se creuse par gros temps');
  // même navire, même route, mêmes jours : seule la vitesse change ; ralentir gagne malgré la route plus longue
  const after = (knots) => {
    const g = fresh(), id = join(g, 'Léa'), p = g.players[id]; p.money = 50000; p.port = 'singapour';
    ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
    const s = ship(p); s.fuel = 440;
    ok(g, id, 'sail', { to: 'sydney', knots }, T0);
    s.trip.plan.event = null; s.trip.ice = null; s.trip.shoal = null;
    landing(g, s);
    return s.cond;
  };
  const eco = after(6), nor = after(10), rap = after(12);
  assert.ok(eco > nor && nor > rap, [eco, nor, rap].join(' '));
});

test('Changer de vitesse en route : même position, arrivée et carburant recalculés sur le reste', () => {
  const g = fresh(), id = join(g, 'Léa'), p = g.players[id]; p.money = 50000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p); s.fuel = 60;
  assert.equal(g.act(id, 'speed', { knots: 8 }, T0).ok, false, 'à quai');
  ok(g, id, 'sail', { to: 'londres' }, T0);
  const tr = s.trip; tr.t0 = T0; tr.t1 = T0 + Math.round(tr.plan.base * DAY);
  const L = tr.t1 - T0, half = T0 + L / 2, fuel0 = s.fuel;
  assert.equal(g.act(id, 'speed', { knots: 10 }, half).ok, false, 'déjà à cette vitesse');
  ok(g, id, 'speed', { knots: 5 }, half);
  assert.ok(Math.abs((half - tr.t0) / (tr.t1 - tr.t0) - 0.5) < 1e-6, 'le navire ne saute pas');
  assert.ok(Math.abs(tr.t1 - (half + L)) < 5, 'moitié de vitesse, reste deux fois plus long');
  assert.ok(s.fuel >= fuel0);
  // aller-retour de vitesse : jamais de carburant gagné
  ok(g, id, 'speed', { knots: 10 }, half + 1);
  assert.ok(s.fuel <= fuel0);
  s.fuel = 0; 
  assert.equal(g.act(id, 'speed', { knots: 12 }, half + 2).ok, false, 'soute vide');
});

test('Mer jour après jour : la tempête retarde, use et brûle du carburant', () => {
  const g = fresh(), id = join(g, 'Léa'), p = g.players[id]; p.money = 200000; p.port = 'singapour';
  let d0 = 0; for (let d = 2; d < 200 && !d0; d++) if (GL.weatherFor(g.seed, d, 'singapour', 'sydney') >= 10) d0 = d;
  gotoDay(g, id, d0 - 1); p.port = 'singapour';
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p), t = T0 + (d0 - 2) * DAY + 10;
  ok(g, id, 'sail', { to: 'sydney' }, t);
  s.trip.plan.event = null;
  const t1 = s.trip.t1, fuel = s.fuel, cond = s.cond;
  g.tick(T0 + (d0 - 1) * DAY + 1);
  assert.ok(Math.abs(s.trip.t1 - t1 - DAY / 3) < 5000, 'un tiers de journée perdu');
  g.tick(T0 + d0 * DAY + 1);
  assert.ok(s.cond <= cond - 3 && s.fuel < fuel);
  ok(g, id, 'speed', { knots: 6 }, T0 + d0 * DAY + 200);
  assert.equal(s.trip.plan.knots, 6);
  landing(g, s);
});

// ---------- le monde, les imprévus, la contrebande
const MONDE = require('../shared/monde.js'), ALEAS = require('../shared/aleas.js');
const HOUR = DAY / 24;
function atSeaWith(id, more) {   // un navire en route, avec l'imprévu voulu
  const g = fresh({ capital: 300000 }), pid = join(g, 'Ana').id || Object.keys(g.players)[0], p = g.players[pid] || Object.values(g.players)[0];
  if (!p.ships.length) ok(g, p.id, 'buyship', { ship: 'neuf:caboteur' }, T0);
  const s = p.ships[0]; ok(g, p.id, 'sail', { to: 'londres' }, T0);
  s.trip.plan.event = null; s.trip.shoal = null; g.tick(T0 + 6 * HOUR);
  g.raise(p, s, id, T0 + 6 * HOUR, more); return { g: g, p: p, s: s, t: T0 + 6 * HOUR };
}

test('monde : la tension est la même partout, bornée, continue, et finit par changer de niveau', () => {
  const lv = new Set();
  for (let d = 2; d <= 400; d++) for (const z of MONDE.ZONES) {
    const t = MONDE.tension(5, d, z.id); assert.ok(t >= 2 && t <= 100); lv.add(MONDE.levelOf(t));
    assert.ok(Math.abs(t - MONDE.tension(5, d - 1, z.id)) < 85);
  }
  assert.equal(lv.size, 4, 'du calme au conflit ouvert');
  assert.ok(MONDE.fuelIndex(5, 10) >= 1);
  assert.ok(MONDE.freightBonus(5, 3, 'genes', 'karachi') >= 1);
  assert.equal(MONDE.warPremium(5, 3, 'hambourg', 'londres', 9500), 0, 'pas de prime sur une route sûre');
});

test('fret : chaque route transporte ce qu\'un port exporte et que l\'autre achète ; aucun port isolé', () => {
  for (const p of WORLD.PORTS) {
    assert.ok(WORLD.neighbors(p.id).length > 0, p.id + ' a au moins une route');
    for (let d = 1; d <= 60; d++) for (const o of GL.offersFor(3, d, p.id)) {
      if (o.good === 'armes') { assert.ok(MONDE.risksOf(3, d, p.id, o.to).some((r) => r.t >= 60)); continue; }
      assert.ok(p.produces.includes(o.good) && WORLD.portById(o.to).demands.includes(o.good), p.id + '>' + o.to + ' ' + o.good);
    }
  }
});

test('risques : une coque usée, une machine poussée et le gros temps rendent la panne plus probable', () => {
  const h = (o) => ALEAS.hazards(Object.assign({ cond: 95, x: 1, bft: 4, e: 0.5 }, o)).machine;
  assert.ok(h({ cond: 50 }) > 4 * h({})); assert.ok(h({ x: 1.25 }) > 1.8 * h({})); assert.ok(h({ bft: 10 }) > h({}));
  const z = (t, m, kn) => ALEAS.zoneHazards('pirates', t, m, kn).pirates;
  assert.equal(z(30, 1, 10), 0); assert.ok(z(90, 1, 9) > z(60, 1, 9)); assert.ok(z(90, 0.25, 9) < z(90, 1, 9)); assert.ok(z(90, 1, 16) < z(90, 1, 9));
});

test('panne : le navire arrêté n\'avance plus, puis repart ; sans ordre le second tranche', () => {
  const { g, p, s, t } = atSeaWith('machine'), e = GL.progress(s.trip, t), t1 = s.trip.t1;
  assert.equal(GL.progress(s.trip, t + 5 * HOUR), e, 'à la dérive');
  assert.equal(g.act(p.id, 'speed', { knots: 11 }, t + HOUR).ok, false);
  const o = ok(g, p.id, 'alea', { choice: 'pieces' }, t + 5 * HOUR);
  assert.ok(o.text && !s.trip.ev);
  assert.ok(Math.abs(s.trip.t1 - (t1 + 12 * HOUR)) < 60000, 'cinq heures d\'attente et sept de réparation');
  assert.ok(Math.abs(GL.progress(s.trip, t + 5 * HOUR) - e) < 1e-6);
  const b = atSeaWith('machine'); b.g.tick(b.t + 20 * HOUR);
  assert.equal(b.s.trip.ev, null); assert.ok(b.g.log.some((x) => /ton second a choisi/.test(x.text)));
});

test('panne sèche : la soute vide arrête le navire, et le ravitailleur se paie très cher', () => {
  const g = fresh({ capital: 300000 }), pid = join(g, 'Ana').id, p = g.players[pid] || Object.values(g.players)[0];
  if (!p.ships.length) ok(g, p.id, 'buyship', { ship: 'neuf:caboteur' }, T0);
  const s = p.ships[0]; ok(g, p.id, 'sail', { to: 'londres' }, T0);
  g.calm = false; g.hazard = () => {}; s.trip.plan.event = null; s.trip.shoal = null;
  s.fuel = -6; assert.ok(GL.tankOf(s, T0) > 0, 'il reste de quoi faire un bout de route');
  const end = s.trip.t1; for (let t = T0; t < end && !s.trip.ev; t += HOUR) g.tick(t);
  assert.equal(s.trip.ev.id, 'sec'); assert.ok(GL.tankOf(s, s.trip.ev.at) < 1);
  const ev = s.trip.ev, d = ALEAS.describe(ev), m = p.money, now = ev.at + HOUR;
  const r = d.options.find((x) => x.k === 'ravit');
  assert.ok(r.cost > ev.c.miss * ev.c.fp * 6, 'plus de six fois le prix du port');
  ok(g, p.id, 'alea', { choice: 'ravit' }, now); assert.equal(p.money, m - r.cost); assert.ok(s.fuel >= 0);
  for (let t = now; t < now + 6 * DAY && s.trip && !s.trip.enter; t += HOUR) g.tick(t);
  assert.ok(s.trip.enter, 'le navire arrive');
});

test('panne sèche : ralentir à temps l\'évite', () => {
  const g = fresh({ capital: 300000 }), pid = join(g, 'Ana').id, p = g.players[pid] || Object.values(g.players)[0];
  if (!p.ships.length) ok(g, p.id, 'buyship', { ship: 'neuf:caboteur' }, T0);
  const s = p.ships[0]; ok(g, p.id, 'sail', { to: 'londres' }, T0); s.fuel = -2;
  ok(g, p.id, 'speed', { knots: 6 }, T0 + HOUR); assert.ok(s.fuel >= 0);
});

test('mer : le résultat ne dépend pas de la fréquence des appels du serveur', () => {
  const run = (step, seed, pid) => {
    const g = new Game({ dayMs: DAY, now: T0, epoch: T0, seed: seed, capital: 400000 }); g.tick(T0);
    // l'identifiant du joueur est tiré au hasard et entre dans les tirages : on le fixe AVANT le départ
    const o = g.join('Zoe', null, T0, { home: 'genes' }), p = g.players[o.id];
    delete g.players[o.id]; p.id = pid; g.players[pid] = p; g.order = [pid];
    ok(g, p.id, 'buyship', { ship: 'neuf:cargo' }, T0); ok(g, p.id, 'sail', { to: 'karachi', knots: 12, cover: true }, T0);
    p.ships[0].cond = 55; p.ships[0].nom = 'Titine'; p.lastOffice = 1e15;
    for (let t = T0; t <= T0 + 30 * DAY; t += step) { g.tick(t); }
    return [p.ships[0].cond, Math.round(p.ships[0].fuel), p.money, g.log.filter((e) => e.kind === 'event').map((e) => e.text).sort().join('|')];
  };
  for (const [seed, pid] of [[11, 'x'], [7, 'p1'], [19, 'p1'], [19, 'p3'], [3, 'p5']]) {
    const a = run(DAY / 4, seed, pid), b = run(DAY / 24, seed, pid);
    assert.ok(a[3].length > 0, 'il se passe quelque chose sur cette route'); assert.deepEqual(a, b);
  }
});

test('assurance de guerre : elle paie la rançon et la coque, pas les pannes', () => {
  const a = atSeaWith('frappe', { zone: 'rouge', t: 80, mine: true }), b = atSeaWith('frappe', { zone: 'rouge', t: 80, mine: true });
  b.s.trip.cover = true; const ma = a.p.money, mb = b.p.money;
  ok(a.g, a.p.id, 'alea', { choice: 'secours' }, a.t + HOUR); ok(b.g, b.p.id, 'alea', { choice: 'secours' }, b.t + HOUR);
  assert.ok(a.p.money < ma); assert.ok(b.p.money > mb); assert.equal(a.s.cond, b.s.cond);
});

test('contrebande : avance à la prise, solde à la livraison, saisie très chère', () => {
  let n = 0;
  for (let seed = 1; seed <= 40 && n < 2; seed++) {
    const g = new Game({ dayMs: DAY, now: T0, epoch: T0, seed: seed, capital: 300000, calm: true, quick: true }); g.tick(T0);
    const id = g.join('Zoe', null, T0, { home: 'hongkong' }).id, p = g.players[id]; ok(g, id, 'buyship', { ship: 'neuf:caboteur' }, T0);
    const o = g.smuggleOffer(p); if (!o) continue;
    n++; const s = p.ships[0], m = p.money;
    assert.equal(g.act(id, 'smuggle', { offer: 'faux' }, T0).ok, false);
    ok(g, id, 'smuggle', { offer: o.id }, T0); assert.equal(p.money, m + o.adv); assert.equal(g.act(id, 'sellship', { uid: s.uid }, T0).ok, false);
    ok(g, id, 'sail', { to: o.to }, T0); s.trip.plan.event = null; s.trip.shoal = null; s.trip.ice = null;
    if (n === 1) { const x = p.money; s.trip.enter = { started: T0 }; g.arrive(p, s, T0); assert.ok(p.money >= x + o.pay - o.adv - 1); assert.equal(p.trust, 1); assert.ok(p.heat > 0); assert.equal(s.contra, null); }
    else {
      const x = p.money; g.raise(p, s, 'douane', T0 + HOUR); g.roll = () => 0;
      ok(g, id, 'alea', { choice: 'fouille' }, T0 + 2 * HOUR); assert.ok(p.money <= x - o.pay * 1.5); assert.equal(s.contra, null); assert.ok(p.heat >= 35);
    }
  }
  assert.equal(n, 2);
});

test('un imprévu qui traîne ne fait jamais reculer le navire', () => {
  for (const id of ['brume', 'greve', 'mazout']) {
    const { g, p, s } = atSeaWith('helice'); ok(g, p.id, 'alea', { choice: 'plongeur' }, T0 + 6 * HOUR);
    const t = s.trip.t1 - HOUR; g.tick(t); g.raise(p, s, id, t);
    let e = GL.progress(s.trip, t);
    for (let x = t; x < t + 60 * HOUR && s.trip && !s.trip.enter; x += HOUR) { g.tick(x); const n = GL.progress(s.trip, x); assert.ok(n >= e - 0.006, id + ' ' + e + ' > ' + n); e = n; }
    assert.ok(s.trip.enter, 'il finit par arriver');
  }
});

test('français : d\'acier, de vin', () => { assert.equal(GL.ofGood('acier'), 'd\'acier'); assert.equal(GL.ofGood('vin'), 'de vin'); });

test('naufrage : le navire disparaît de la flotte, l\'assurance paie, le fret est perdu', () => {
  const { g, p, s, t } = atSeaWith('naufrage'), m = p.money, v = GL.shipValue ? GL.shipValue(s) : 0, n = p.ships.length;
  const o = ok(g, p.id, 'alea', { choice: 'quitte' }, t + HOUR);
  assert.ok(o.sunk); assert.equal(p.ships.length, n - 1); assert.ok(p.money > m); assert.equal(p.wrecks.length, 1);
  assert.ok(g.log.some((e) => e.kind === 'wreck')); g.tick(t + DAY); g.pub(p, t + DAY, new Set());
  if (!p.ships.length) ok(g, p.id, 'buyship', { ship: 'neuf:caboteur' }, t + DAY);
  assert.ok(ALEAS.hazards({ cond: 30, x: 1, bft: 9, e: 0.5 }).naufrage > 0); assert.equal(ALEAS.hazards({ cond: 60, x: 1, bft: 9, e: 0.5 }).naufrage, undefined);
});

test('naufrage : perdre un navire de la flotte n\'oublie pas les suivants', () => {
  const g = fresh({ capital: 500000 }), id = join(g, 'Ana'), p = g.players[id];
  while (p.ships.length < 3) ok(g, id, 'buyship', { ship: 'neuf:caboteur' }, T0);
  p.ships.forEach((s, i) => { p.active = i; ok(g, id, 'sail', { to: 'londres' }, T0); s.trip.plan.event = null; s.trip.shoal = null; });
  g.tick(T0 + HOUR); g.raise(p, p.ships[0], 'naufrage', T0 + HOUR); g.roll = () => 0.99;
  g.tick(T0 + 8 * HOUR); assert.equal(p.ships.length, 2, 'le second a tenté l\'échouage, raté');
  for (let t = T0 + 9 * HOUR; t < T0 + 9 * DAY; t += HOUR) g.tick(t);
  assert.ok(p.ships.every((s) => !s.trip), 'les deux autres sont arrivés');
});

test('naufragés : ni jamais, ni à chaque voyage, quel que soit le joueur', () => {
  for (const pid of ['abcd1234', '00ff00ff', 'deadbeef', '12345678']) for (const uid of ['s1', 's2', 's7']) {
    let n = 0, run = 0, best = 0;
    for (let i = 0; i < 400; i++) { const e = GL.planTrip(21, pid, uid, i, 1, 'hambourg', 'rotterdam', 1, 12).event; if (e) { n++; best = Math.max(best, ++run); } else run = 0; }
    assert.ok(n > 30 && n < 95, pid + uid + ' : ' + n + ' sur 400'); assert.ok(best <= 6, 'série de ' + best);
  }
});

test('navires : chacun son nom, et le capitaine peut rebaptiser', () => {
  const g = fresh({ capital: 500000 }), id = join(g, 'Ana'), p = g.players[id];
  while (p.ships.length < 5) ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  assert.equal(new Set(p.ships.map((s) => s.nom)).size, 5);
  ok(g, id, 'rename', { uid: p.ships[1].uid, name: '  Titine <b> ' }); assert.equal(p.ships[1].nom, 'Titine <b>');
  assert.equal(g.act(id, 'rename', { uid: p.ships[1].uid, name: ' ' }, T0).ok, false);
  const old = JSON.parse(JSON.stringify(g.toJSON())); old.players[id].ships.forEach((s) => { delete s.nom; });
  assert.ok(Game.fromJSON(old, T0).players[id].ships.every((s) => s.nom));
});

test('ravitaillement : une soute entamée au dixième ne met pas de décimales dans la caisse', () => {
  const g = fresh({ capital: 50000 }), id = join(g, 'Ana'), p = g.players[id];
  if (!p.ships.length) ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  p.ships[0].fuel = 100.37; ok(g, id, 'refuel', {}); assert.equal(p.money, Math.round(p.money)); assert.ok(p.ships[0].fuel <= 440);
});

test('journal : les imprévus d\'une flotte ne sont pas chassés par les lignes « nouveau jour »', () => {
  const g = fresh(), id = join(g, 'Ana'), p = g.players[id]; g.addLog('event', p, 'un imprévu');
  for (let d = 1; d <= 60; d++) g.tick(T0 + d * DAY);
  assert.equal(g.log.filter((e) => e.kind === 'dawn').length, 1); assert.ok(g.log.some((e) => e.text === 'un imprévu'));
});

test('large : une côte ne se voit que si elle est vraiment proche', () => {
  const LAND = require('../shared/land.js'), at = (lon, lat) => LAND.coastNear(LAND.xOfLon(lon), LAND.yOfLat(lat), 20);
  assert.equal(at(-35, 40), false); assert.equal(at(-150, 0), false); assert.equal(at(75, -20), false);
  assert.equal(at(-5.6, 35.95), true); assert.equal(at(1.5, 51), true);
});

// ---------- la manutention : charger et décharger prend de vraies heures
function docks(seed) {
  const g = fresh({ quick: false, seed: seed || 42, capital: 200000 }), id = join(g, 'Ana', { home: 'hambourg' }), p = g.players[id];
  ok(g, id, 'buyship', { ship: 'neuf:cargo' });
  return { g, id, p, s: p.ships[0], offers: g.offers('hambourg').filter((o) => o.qty <= 400) };
}
test('manutention : deux heures, puis la cadence du navire ; le pétrole se pompe, la chimie se ménage', () => {
  assert.equal(GL.quayHours('cargo', 'sel', 400), 10); assert.equal(GL.quayHours('cargo', 'petrole', 400), 6);
  assert.ok(GL.quayHours('cargo', 'chimie', 400) > 13); assert.ok(GL.quayHours('conteneur', 'sel', 400) < GL.quayHours('grand', 'sel', 400));
});
test('manutention : pas de départ avant la fin du chargement', () => {
  const { g, id, p, s, offers } = docks(), o = offers[0], hrs = Math.round(GL.quayHours('cargo', o.good, o.qty) * HOUR);
  ok(g, id, 'charter', { offer: o.id }); assert.equal(s.load.until, T0 + hrs);
  for (const type of ['sail', 'pilot']) assert.match(g.act(id, type, { to: o.to, mode: 'out' }, T0 + hrs - 1000).error, /Chargement en cours/);
  assert.equal(g.act(id, 'charter', { offer: o.id }, T0 + 1000).ok, false, 'le même fret ne se signe pas deux fois');
  ok(g, id, 'sail', { to: o.to }, T0 + hrs); assert.equal(s.load, null); assert.equal(s.contract.good, o.good);
});
test('manutention : à vide, on part tout de suite ; changer de fret recommence le chargement', () => {
  const a = docks(); ok(a.g, a.id, 'sail', { to: a.offers[0].to });
  const b = docks(), [x, y] = b.offers; ok(b.g, b.id, 'charter', { offer: x.id }); ok(b.g, b.id, 'charter', { offer: y.id }, T0 + HOUR);
  assert.equal(b.s.load.t0, T0 + HOUR); ok(b.g, b.id, 'layup', { on: true }, T0 + 2 * HOUR); assert.equal(b.s.load, null);
});
test('manutention : le délai court au départ, au plus tard 24 h après le chargement', () => {
  for (let seed = 1; seed < 40; seed++) {
    const { g, id, s, offers } = docks(seed), o = offers.find((x) => x.limit); if (!o) continue;
    ok(g, id, 'charter', { offer: o.id }); const end = s.load.until, lim = Math.round(o.limit * DAY), snap = JSON.stringify(g.toJSON());
    assert.equal(s.contract.due, end + DAY + lim);
    ok(g, id, 'sail', { to: o.to }, end + 5 * HOUR); assert.equal(s.contract.due, end + 5 * HOUR + lim);
    const h = Game.fromJSON(JSON.parse(snap), T0), hs = h.players[id].ships[0]; h.calm = true;
    ok(h, id, 'sail', { to: o.to }, end + DAY + 9 * HOUR); assert.ok(Math.abs(hs.contract.due - (end + DAY + lim)) < 2, 'traîner mange le délai'); return;
  }
  assert.fail('aucun fret pressé');
});
test('manutention : fret payé à la fin du déchargement, le suivant se charge ensuite, une sauvegarde n\'y change rien', () => {
  let { g, id, p, s, offers } = docks(); const o = offers[0];
  ok(g, id, 'charter', { offer: o.id }); const go = s.load.until; ok(g, id, 'sail', { to: o.to }, go);
  const end = landing(g, s) + 1; g.arrive(p, s, end); const m = p.money;
  assert.ok(s.unload.until > end); assert.equal(s.contract, null);
  assert.match(g.act(id, 'sail', { to: 'hambourg' }, end + 1000).error, /Déchargement en cours/); assert.equal(g.act(id, 'sellship', { uid: s.uid }, end + 1000).ok, false);
  const next = g.offers(s.port).find((x) => x.qty <= 400); ok(g, id, 'charter', { offer: next.id }, end + 2000);
  assert.equal(s.load.t0, s.unload.until); assert.equal(p.money, m, 'rien avant la fin');
  g = Game.fromJSON(JSON.parse(JSON.stringify(g.toJSON())), end + 3000); p = g.players[id]; s = p.ships[0];
  const total = s.unload.total, t = s.unload.until; g.players[id].lastOffice = t; const before = p.money; g.act(id, 'office', {}, t);
  assert.equal(p.money, before + total); assert.equal(s.unload, null); assert.ok(s.load);
  g.act(id, 'office', {}, s.load.until); assert.equal(s.load, null); assert.ok(s.ready);
});

test('manutention : un fret pressé signé en quarantaine garde son délai entier à la levée', () => {
  for (let seed = 1; seed < 40; seed++) {
    const { g, id, s, offers } = docks(seed), o = offers.find((x) => x.limit); if (!o) continue;
    s.quarantine = { until: 4 }; ok(g, id, 'charter', { offer: o.id });
    assert.equal(s.contract.due, T0 + 4 * DAY + Math.round(o.limit * DAY)); return;
  }
  assert.fail('aucun fret pressé');
});

test('imprévus : l\'arrivée annoncée pour chaque choix est celle que le navire aura', () => {
  let n = 0;
  for (const id of ['machine', 'barre', 'noir', 'helice', 'arrimage']) for (const opt of GL.ALEAS.describe({ id, c: { u: 10, cond: 80, x: 1, bft: 5, left: 100 } }).options) {
    const { g, p, s, t } = atSeaWith(id, {}), tr = s.trip, o = GL.ALEAS.describe(tr.ev).options.find((x) => x.k === opt.k), now = t + 2 * HOUR;
    const want = GL.arrivalAfter(tr, o, now, DAY), late = GL.ALEAS.resolve(tr.ev, o.k, 0).h; g.roll = () => 0;
    if (Math.abs(late - o.h) > 0.01) continue;
    ok(g, p.id, 'alea', { choice: o.k }, now); assert.ok(Math.abs(s.trip.t1 - want) < 60000, id + ' ' + o.k + ' : ' + (s.trip.t1 - want) / HOUR + ' h'); n++;
  }
  assert.ok(n >= 9, n + ' choix vérifiés');
});

test('contrebande : un lot ne se confie qu\'à un seul navire', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const g = fresh({ seed: seed, capital: 300000 }), id = join(g, 'Ana', { home: 'hongkong' }), p = g.players[id];
    ok(g, id, 'buyship', { ship: 'neuf:caboteur' }); ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
    const o = g.smuggleOffer(p); if (!o) continue;
    ok(g, id, 'smuggle', { offer: o.id }); const m = p.money; ok(g, id, 'selectship', { i: 1 });
    assert.equal(g.smuggleOffer(p), null); assert.equal(g.act(id, 'smuggle', { offer: o.id }, T0).ok, false); assert.equal(p.money, m); return;
  }
  assert.fail('aucune offre');
});
test('contrebande : devant la douane, le bon choix dépend du port et de la marchandise', () => {
  const T = GL.TRAFIC, best = (kind, to) => {   // part de la paie gagnée ou perdue, l'avance d'un quart étant déjà reçue
    const q = T.foundRisk(kind), h = T.honestRisk(to), v = { fouille: 0.75 * (1 - q) - 1.85 * q, payer: -0.35 + 0.75 * (1 - h) - 1.85 * h, jette: -0.5 };
    return Object.keys(v).sort((a, b) => v[b] - v[a])[0];
  };
  assert.equal(best('armes', 'lagos'), 'payer'); assert.equal(best('diamants', 'singapour'), 'fouille'); assert.equal(best('armes', 'singapour'), 'jette');
});
test('contrebande : la douane annonce ses vraies chances et ses vraies amendes, et le journal reste discret', () => {
  const run = (choice, r) => {
    const a = atSeaWith('mayday', {}), s = a.s; s.trip.ev = null; s.contra = { kind: 'armes', from: 'hambourg', to: 'londres', pay: 10000, adv: 2500 };
    a.g.raise(a.p, s, 'douane', a.t); const d = GL.ALEAS.describe(s.trip.ev); a.g.roll = () => r;
    const m = a.p.money; ok(a.g, a.p.id, 'alea', { choice }, a.t + HOUR); return { d, lost: m - a.p.money, s, log: a.g.log.map((e) => e.text).join('|') };
  };
  const x = run('fouille', 0.74); assert.equal(x.lost, 18500); assert.match(x.d.options[0].sub.replace(/\s/g, ' '), /75 % .*18 500/); assert.equal(x.s.contra, null);
  assert.ok(!/fusils/.test(x.log)); assert.ok(run('fouille', 0.76).s.contra);
  assert.ok(run('payer', 0.38).s.contra); assert.equal(run('payer', 0.36).s.contra, null); assert.equal(run('jette', 0).lost, 5000);
});

test('requêtes trafiquées : ni navire fantôme, ni départ sans destination', () => {
  const g = fresh({ capital: 50000 }), id = join(g, 'Ana'), p = g.players[id], n = p.ships.length, m = p.money;
  for (const ship of ['neuf:constructor', 'neuf:__proto__', 'neuf:toString', {}, null]) assert.equal(g.act(id, 'buyship', { ship }, T0).ok, false);
  assert.equal(p.ships.length, n); assert.equal(p.money, m);
  if (!n) ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  for (const to of [undefined, null, '', 'constructor', {}]) assert.equal(g.act(id, 'sail', { to }, T0).ok, false);
  assert.equal(g.act(id, 'emote', { k: 'constructor' }, T0).ok, false);
  assert.equal(g.act(id, 'rename', { uid: p.ships[0].uid, name: {} }, T0).ok, false);
});

test('naufrage : parti inapte à la mer, l\'assurance ne paie que la moitié', () => {
  const pay = (cond0) => { const { g, p, s, t } = atSeaWith('naufrage'); s.cond = 40; s.trip.cond0 = cond0; ok(g, p.id, 'alea', { choice: 'quitte' }, t + HOUR); return p.wrecks[0]; };
  const fit = pay(60), unfit = pay(40);
  assert.ok(Math.abs(unfit.pay * 2 - fit.pay) <= 1); assert.equal(unfit.unfit, 40); assert.equal(fit.unfit, 0);
});

test('naufrage : une brèche colmatée tient jusqu\'au port', () => {
  const { g, p, s, t } = atSeaWith('naufrage'); g.roll = () => 0.1;
  ok(g, p.id, 'alea', { choice: 'pompes' }, t + HOUR); assert.ok(s.trip.patched);
  assert.equal(ALEAS.hazards({ cond: 25, x: 1, bft: 9, e: 0.5, patched: true }).naufrage, undefined);
  assert.ok(GL.breachRisk(30, 5, 1, 10) > GL.breachRisk(44, 5, 1, 10)); assert.ok(GL.breachRisk(90, 9, 1, 3) === 0);
});

test('dépôt de bilan : seulement sans navire ni crédit, et la partie repart', () => {
  const g = fresh(), id = join(g, 'Ana'), p = g.players[id];
  assert.equal(g.act(id, 'bust', {}, T0).ok, false);
  p.ships = []; p.money = 0; p.debt = 90000; const rep = p.rep || 0;
  assert.ok(g.pub(p, T0, new Set()).bust); ok(g, id, 'bust', {});
  assert.equal(p.debt, 0); assert.equal(p.rep, rep - 20); ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  assert.equal(g.act(id, 'bust', {}, T0).ok, false);
});

test('changement de pavillon : les frais sont dans les comptes', () => {
  const g = fresh(), id = join(g, 'Ana'), p = g.players[id]; p.home = p.home === 'londres' ? 'rio' : 'londres'; const m = p.money, x = p.fin.spend;
  ok(g, id, 'homeport', { port: g.portOf(p) }); assert.equal(p.fin.spend - x, m - p.money);
});

test('serveur arrêté cinq jours : les frais de chaque jour sont comptés', () => {
  const g = fresh({ capital: 50000 }), id = join(g, 'Ana'), p = g.players[id]; if (!p.ships.length) ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const a = p.fin.opex; g.tick(T0 + DAY); const one = p.fin.opex - a; g.tick(T0 + 6 * DAY);
  assert.equal(p.fin.opex - a, 6 * one); assert.equal(g.day, 7);
});

test('dépôt de bilan : des dettes plus lourdes que la flotte, les navires sont saisis', () => {
  const g = fresh({ capital: 50000 }), id = join(g, 'Ana'), p = g.players[id]; if (!p.ships.length) ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  p.debt = 20000; assert.equal(g.isBust(p), false, 'encore solvable');
  p.money = 0; p.debt = 900000; ok(g, id, 'bust', {});
  assert.equal(p.ships.length, 0); assert.equal(p.debt, 0); assert.ok(p.port); g.tick(T0 + DAY); ok(g, id, 'buyship', { ship: 'neuf:caboteur' }, T0 + DAY);
});

test('agent maritime : il attend un jour, signe un fret sûr, fait partir le navire et prend 15 %', () => {
  let done = 0;
  for (let seed = 1; seed <= 12 && !done; seed++) {
    const g = new Game({ dayMs: DAY, now: T0, epoch: T0, seed, capital: 50000, calm: true }); g.tick(T0);
    const id = g.join('Ana', null, T0, { home: 'rotterdam' }).id, p = g.players[id]; ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
    const s = p.ships[0]; ok(g, id, 'agent', { uid: s.uid, on: true });
    for (let t = T0 + HOUR; t < T0 + 23 * HOUR; t += HOUR) { g.tick(t); assert.ok(!s.trip && !s.contract, 'un jour laissé au capitaine'); }
    let t = T0 + 23 * HOUR; for (; t < T0 + 12 * DAY && !s.trip; t += HOUR) g.tick(t);
    if (!s.trip) continue;
    assert.ok(s.contract.agent && !s.contract.limit && !s.contract.danger); const total = s.contract.total;
    for (; t < T0 + 60 * DAY && !p.fin.freight; t += HOUR) g.tick(t);
    assert.equal(p.fin.freight, total); assert.equal(p.fin.agent, Math.round(total * 0.15)); done = 1;
  }
  assert.ok(done);
});

test('agent maritime : il ne touche ni au navire fatigué, ni à celui qu\'on ne lui confie pas', () => {
  const g = fresh({ capital: 50000 }), id = join(g, 'Ana'), p = g.players[id]; while (p.ships.length < 2) ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  ok(g, id, 'agent', { uid: p.ships[0].uid, on: true }); p.ships[0].cond = 50; p.ships[1].cond = 100;
  for (let t = T0 + HOUR; t < T0 + 3 * DAY; t += HOUR) g.tick(t);
  assert.ok(!p.ships[0].trip); assert.equal(p.ships[0].stuck.k, 'repair'); assert.ok(!p.ships[1].trip && !p.ships[1].contract);
  assert.equal(g.act(id, 'agent', { uid: 'rien', on: true }, T0 + 3 * DAY).ok, false);
});

test('soleil et heure locale : saison, latitude et fuseau de chaque port', () => {
  const SUN = require('../shared/sun.js'), W = require('../shared/world.js');
  const at = (s) => Date.parse(s), sky = (s, id) => { const p = W.portById(id); return SUN.sky(at(s), p.lat, p.lon); };
  W.PORTS.forEach((p) => { assert.ok(SUN.ZONES[p.id], p.id); const h = SUN.clock(at('2026-12-31T12:00:00Z'), p.id, p.lon); assert.ok(h >= 0 && h < 24, p.id);
    const d = Math.abs(((h - (12 + p.lon / 15)) % 24 + 36) % 24 - 12); assert.ok(d < 2.6, p.id + ' ' + d); });
  assert.equal(SUN.clock(at('2026-07-01T12:00:00Z'), 'londres', 0), 13);
  assert.equal(SUN.clock(at('2026-12-31T12:00:00Z'), 'calcutta', 88), 17.5);
  assert.equal(SUN.clock(at('2026-12-31T12:00:00Z'), null, -44), 9);
  assert.ok(sky('2026-12-31T15:30:00Z', 'londres').alt > 0 && sky('2026-12-31T16:15:00Z', 'londres').alt < -0.83);
  assert.ok(sky('2026-06-21T19:30:00Z', 'londres').alt > 0);
  assert.equal(sky('2026-12-31T22:00:00Z', 'pointhope').half, 0);
  assert.equal(sky('2026-06-21T10:00:00Z', 'pointhope').half, 12);
  assert.equal(SUN.phase(sky('2026-06-21T11:00:00Z', 'pointhope')), 'soleil de minuit');
  assert.ok(sky('2026-12-31T02:00:00Z', 'sydney').alt > 70);
});

test('temps au port : une force jouée ce jour-là sur une des routes du port', () => {
  const L = require('../shared/game.js'), W = require('../shared/world.js'), seen = new Set();
  W.PORTS.forEach((p) => { for (let d = 1; d < 60; d++) { const f = L.portWeather('g', d, p.id); seen.add(f);
    assert.ok(W.neighbors(p.id).some((q) => L.weatherFor('g', d, p.id, q.id || q) === f)); } });
  assert.ok(seen.size > 6);
});

test('anglais : chaque phrase M() du code a sa traduction, et le serveur les envoie en jetons', () => {
  const fs = require('fs'), path = require('path'), EN = require('../shared/en.js'), I = require('../shared/i18n.js');
  const files = ['server.js', 'push.js'].concat(['shared', 'public/js'].flatMap((d) => fs.readdirSync(path.join(__dirname, '..', d)).filter((f) => f !== 'en.js' && f !== 'i18n.js').map((f) => d + '/' + f)));
  const lost = [];
  files.forEach((f) => { for (const m of fs.readFileSync(path.join(__dirname, '..', f), 'utf8').matchAll(/\bM\('((?:[^'\\\n]|\\.)*)'\)/g)) { const fr = m[1].replace(/\\(.)/g, '$1'); if (EN[fr] === undefined) lost.push(f + ' : ' + fr); } });
  assert.deepEqual(lost, []);
  I.tokens = true;
  const t = I.M('Londres') + ' : ' + I.lower(I.M('Londres')) + ' ' + I.num(1500);
  I.tokens = false;
  assert.equal(I.render(t, 'en'), 'London: london 1,500');
  assert.match(I.render(t, 'fr'), /^Londres : londres 1\s500$/);
});

test('travaux à quai : chantier et soute prennent des heures, à la suite, et retiennent le navire', () => {
  const { g, id, p, s, offers } = docks(); s.cond = 50; s.fuel = 100;
  const yard = GL.yardHours(50) * HOUR, bunker = GL.bunkerHours(400) * HOUR;
  ok(g, id, 'repair', { target: 100 }); ok(g, id, 'refuel', { qty: 400 });
  assert.deepEqual([s.cond, s.fuel], [50, 100], 'rien n\'est fait sur-le-champ');
  assert.equal(s.yard.until, T0 + yard); assert.equal(s.bunker.t0, T0 + yard); assert.equal(s.bunker.until, T0 + yard + bunker);
  assert.match(g.act(id, 'sail', { to: offers[0].to }, T0 + HOUR).error, /En réparation/);
  assert.match(g.act(id, 'sellship', { uid: s.uid }, T0 + HOUR).error, /travaux/i);
  assert.equal(g.act(id, 'repair', { target: 100 }, T0 + HOUR).ok, false, 'déjà commandé');
  ok(g, id, 'charter', { offer: offers[0].id }, T0 + HOUR); assert.equal(s.load.t0, s.bunker.until);
  const end = s.load.until; ok(g, id, 'refuel', { qty: 200 }, T0 + 2 * HOUR);
  assert.equal(s.bunker.qty, 600); assert.equal(s.load.until, end + HOUR, 'le chargement recule');
  g.tick(T0 + yard + 1000); assert.deepEqual([s.cond, s.yard], [100, null]); assert.match(g.act(id, 'sail', { to: offers[0].to }, T0 + yard + 2000).error, /Plein en cours/);
  g.tick(s.load.until); assert.deepEqual([s.fuel, s.bunker, s.load], [700, null, null]);
});

test('passagers : des cabines comptées, une seule route, payés à l\'arrivée', () => {
  const g = fresh({ capital: 200000 }), id = join(g, 'Ana', { home: 'londres' }), p = g.players[id];
  ok(g, id, 'buyship', { ship: 'neuf:grand' }); const s = p.ships[0];
  const list = GL.paxOffers(g.seed, g.day, 'londres'); assert.ok(list.length, 'graine sans passagers : en changer');
  const o = list[0], money = p.money;
  ok(g, id, 'book', { offer: o.id }); assert.equal(p.money, money, 'rien n\'est payé au départ');
  assert.equal(g.act(id, 'book', { offer: o.id }, T0).ok, false);
  const other = list.find((x) => x.to !== o.to); if (other) assert.match(g.act(id, 'book', { offer: other.id }, T0).error, /ailleurs/);
  s.rats = null; ok(g, id, 'sail', { to: o.to });
  assert.equal(s.pax.length, 1); const t1 = s.trip.t1, fin = p.fin.extra || 0;
  s.trip.ev = null; g.arrive(p, s, t1);
  assert.deepEqual(s.pax, []); assert.ok([o.fare, Math.round(o.fare / 2)].includes(p.fin.extra - fin));
});
test('passagers : ceux dont ce n\'est pas la route restent à quai', () => {
  const g = fresh({ capital: 200000 }), id = join(g, 'Ana', { home: 'londres' }), p = g.players[id];
  ok(g, id, 'buyship', { ship: 'neuf:grand' }); const o = GL.paxOffers(g.seed, g.day, 'londres')[0];
  ok(g, id, 'book', { offer: o.id }); const to = require('../shared/world.js').neighbors('londres').find((x) => x !== o.to);
  ok(g, id, 'sail', { to }); assert.deepEqual(p.ships[0].pax, []);
});

test('Équipage : la paie fait le moral, un équipage à bout se met en grève et déserte', () => {
  const g = fresh(), id = join(g, 'Léa'), p = g.players[id]; p.money = 100000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p), normal = GL.opexFor(s, p.home, 'expert');
  assert.equal(g.act(id, 'wages', { uid: s.uid, level: 'constructor' }, T0).ok, false);
  ok(g, id, 'wages', { uid: s.uid, level: 'low' });
  assert.ok(GL.opexFor(s, p.home, 'expert') < normal);
  for (let d = 1; d <= 10; d++) { p.lastOffice = T0 + d * DAY; s.cond = 100; s.rats = 0; g.tick(T0 + d * DAY + 1); }
  assert.equal(s.morale, 45);
  const h = GL.ALEAS.hazards({ cond: 100, x: 1, bft: 4, e: 0.5, morale: s.morale });
  assert.ok(h.bagarre > 0);
  assert.ok(GL.ALEAS.hazards({ cond: 100, x: 1, bft: 4, e: 0.5, morale: 25 }).mutinerie > 0);
  assert.equal(GL.ALEAS.hazards({ cond: 100, x: 1, bft: 4, e: 0.5, morale: 70 }).bagarre, undefined);
  ok(g, id, 'wages', { uid: s.uid, level: 'high' }, T0 + 10 * DAY + 2);
  for (let d = 11; d <= 25; d++) { p.lastOffice = T0 + d * DAY; s.cond = 100; s.rats = 0; g.tick(T0 + d * DAY + 1); }
  assert.equal(s.morale, 95);
});

test('Un navire s\'achète à tout moment : en mer, il est livré au port d\'attache', () => {
  const g = fresh(), id = join(g, 'Léa'), p = g.players[id];
  p.money = 200000;
  ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  const s = ship(p), home = p.home;
  s.port = home === 'londres' ? 'rotterdam' : 'londres';
  const r = ok(g, id, 'buyship', { ship: 'neuf:caboteur' });
  assert.equal(r.port, s.port, 'à quai : livré sur place');
  ok(g, id, 'sail', { to: home });
  assert.ok(s.trip, 'le navire actif est en mer');
  const q = ok(g, id, 'buyship', { ship: 'neuf:cargo' });
  assert.equal(q.port, home);
  assert.equal(p.ships[2].port, home);
  assert.equal(p.active, 0);
});

test('La journée : passager, sac et caisse suivent la route du navire, payés selon la distance', () => {
  const c = captain();
  c.s.contract = { good: 'sel', to: 'rotterdam', qty: 10, rate: 1, total: 10 };
  tele(c, { type: 'passager', to: 'londres', base: 500, pay: 560 });
  const seen = DAILY.fit(c.p.daily.items[0], c.s);
  assert.equal(seen.to, 'rotterdam');
  ok(c.g, c.id, 'daily', { key: 't', choice: 'yes' });
  assert.deepEqual([c.s.extras[0].to, c.s.extras[0].pay], [seen.to, seen.pay]);
});

test('La journée : rien d\'inutile n\'est proposé', () => {
  for (let day = 1; day <= 40; day++) {
    const types = DAILY.generate({ seed: 1, day: day, pid: 'p', uid: 's', port: 'hambourg', cond: 100, fuelPrice: 10, shipPrice: 9500, fuelFree: 0, chartered: true }).map((d) => d.type);
    assert.equal(types.length, DAILY.QUAY_COUNT);
    assert.ok(!types.some((x) => ['soute', 'chantier', 'rumeur'].includes(x)), types.join());
  }
});

test('La journée : ce qui peut encore devenir possible reste affiché', () => {
  const c = captain();
  const s = Object.assign({}, c.s, { fuelCap: 440, fuel: 440, laidUp: true });
  for (const type of ['soute', 'passager']) {
    const it = { type: type, to: 'londres', price: 5 };
    assert.equal(DAILY.moot(it, s), '');
    assert.notEqual(DAILY.blocker(it, s, 1000), '');
  }
});

test('La journée : à quai comme en mer, la plupart des télégrammes sont propres à l’endroit', () => {
  for (const port of require('../shared/world.js').PORTS.map((p) => p.id)) {
    const items = DAILY.generate({ seed: 1, day: 3, pid: 'p', uid: 's', port: port, cond: 80, fuelPrice: 10, shipPrice: 9500, fuelFree: 100 });
    assert.equal(items.filter((d) => d.local).length, 2, port);
    for (const d of items.filter((x) => x.local)) assert.ok(DAILY.describe(d).title.startsWith(DAILY.LOCAL[port][d.type]), port);
  }
  assert.equal(DAILY.seaOf(3, 55), 'nord');
  assert.equal(DAILY.seaOf(90, 5), 'indien');
  const sea = DAILY.generate({ seed: 1, day: 3, pid: 'p', uid: 's', port: null, lon: 18, lat: 36 });
  assert.ok(sea.some((d) => d.zone === 'med' && DAILY.describe(d).title === DAILY.SEAS.med[d.type]));
});

test('La journée : l’affaire du port se paie, puis rapporte plus ou moins', () => {
  const c = captain();
  const it = tele(c, { type: 'affaire', local: 1, cost: 200 });
  const money = c.p.money;
  ok(c.g, c.id, 'daily', { key: 't', choice: 'yes' });
  assert.ok(DAILY.gains(it).includes(c.p.money - money + 200));
});

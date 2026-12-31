/* Partie accélérée : des capitaines aux habitudes différentes jouent des mois avec le vrai moteur.
   node tools/playtest.js [jours] [parties par profil] [profil] */
'use strict';
const GL = require('../shared/game.js'), WORLD = require('../shared/world.js'), AP = require('./autopilot.js');
const DAYS = +process.argv[2] || 120, RUNS = +process.argv[3] || 12, ONLY = process.argv[4];
const DAY = 864e5, H = 36e5, T0 = Date.UTC(2027, 0, 4), HOMES = ['hambourg', 'rotterdam', 'singapour', 'newyork', 'lima', 'dakar'].filter((x) => WORLD.portById(x));
// hours : heures de visite un jour donné ; skill : manœuvres réussies ; tele : lit les télégrammes ; time : prend du fret au temps
const PROFILES = {
  assidu: { hours: () => [8, 13, 21], skill: 0.8, tele: true, time: true },
  quotidien: { hours: () => [20], skill: 0.7, tele: true, time: true },
  presse: { hours: () => [20], skill: 0, tele: false, time: false },
  tousles3j: { hours: (d) => d % 3 === 0 ? [20] : [], skill: 0.5, tele: true, time: false },
  // trafiquant : prend toute contrebande qui va dans sa direction ; cassecou : choisit toujours le plus rapide et le moins cher
  trafiquant: { hours: () => [20], skill: 0.7, tele: true, time: true, smuggle: true },
  cassecou: { hours: () => [20], skill: 0.7, tele: true, time: true, risky: true },
  // naïf : première offre qui tient dans la cale, remorqueurs partout ; naifbarre : pareil, mais tient la barre
  naif: { hours: () => [20], skill: 0, tele: false, time: false, naive: true },
  naifbarre: { hours: () => [20], skill: 0.7, tele: false, time: false, naive: true },
  // lecteur : débutant qui suit le gain net affiché, remorqueurs partout
  lecteur: { hours: () => [20], skill: 0, tele: false, time: false, reads: true },
  sanstemps: { hours: () => [20], skill: 0.7, tele: true, time: false },
  weekend: { hours: (d) => d % 7 >= 5 ? [10, 20] : [], skill: 0.7, tele: true, time: false },
};
const traces = {};
function trace(mode, port, th) { const k = mode + port + th; if (!(k in traces)) { let t = null; try { t = AP.autoTrace(mode, { port: port, thruster: th }).steps; } catch (e) { t = null; } traces[k] = t; } return traces[k]; }
const model = (s) => GL.SHIPS.find((m) => m.id === s.id);

function play(name, prof, run) {
  let r = 1 + run * 7919; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const g = new GL.Game({ dayMs: DAY, now: T0, epoch: T0, seed: 1000 + run * 37 }), id = g.join('Bot', null, T0, { home: HOMES[run % HOMES.length] }).id, p = g.players[id];
  const st = { visits: 0, idle: 0, acts: 0, games: 0, wait: 0, port: 0, sea: 0, second: null, best: null, broke: 0, min: 1e9, hist: {}, fails: {}, trips: 0, empty: 0, actsBy: {}, kinds: {} };
  g.evCount = {}; const raise0 = g.raise; g.raise = function (a, b, k) { this.evCount[k] = (this.evCount[k] || 0) + 1; return raise0.apply(this, arguments); };
  const act = (type, data, now, count) => { const o = g.act(id, type, data || {}, now); if (o.ok) { if (count !== false) { st.acts++; if (type !== 'office') vis++; st.kinds[type] = (st.kinds[type] || 0) + 1; } } else st.fails[type + ': ' + o.error.replace(/\d[\d ]*/g, 'N')] = (st.fails[type + ': ' + o.error.replace(/\d[\d ]*/g, 'N')] || 0) + 1; return o; };
  let vis = 0;
  const options = (s, day) => WORLD.neighbors(s.port).map((to) => { const pl = GL.planTrip(g.seed, id, s.uid, s.trips || 0, day, s.port, to, GL.shipSpeed(s), model(s).conso); return pl && { to, pl, cost: pl.need * GL.fuelPriceFor(s.port) }; }).filter(Boolean);
  function visit(now) {
    vis = 0; st.visits++; const g0 = st.games;
    if (now - p.lastOffice > DAY) act('office', {}, now);
    if (prof.tele) for (const it of (p.daily && p.daily.items || []).slice()) if (!it.done && ['bouteille', 'epave', 'peche', 'soute', 'chantier'].includes(it.type) && p.money > 1500) act('daily', { key: it.key, choice: 'yes' }, now);
    if (!p.ships.length) { const o = g.market().filter((x) => x.price < p.money - 3000).sort((a, b) => b.cap - a.cap)[0]; act('buyship', { ship: o ? o.id : 'neuf:caboteur' }, now); }
    for (let i = 0; i < p.ships.length; i++) {
      const s = p.ships[i]; act('selectship', { i }, now, false);
      if (s.trip && s.trip.ev && prof.skill) { const d = GL.ALEAS.describe(s.trip.ev), late = s.contract && s.contract.due; const o = d.options.slice().sort((a, b) => (a.cost + a.h * (late ? 60 : 15)) - (b.cost + b.h * (late ? 60 : 15))); st.alea = (st.alea || 0) + 1; act('alea', { choice: prof.risky ? o[0].k : d.def }, now); }
      if (s.trip && !s.trip.enter && s.fuel < -1 && s.trip.plan.knots > s.trip.plan.min && !(s.trip.ev && s.trip.ev.stop) && prof.skill) act('speed', { knots: s.trip.plan.knots - 1 }, now);
      if (s.trip && s.trip.told) {
        for (const k of ['ice', 'shoal']) if (s.trip[k] && !s.trip[k].done && prof.skill) { st.games++; const o = act(k, { start: true }, now, false); if (rnd() < prof.skill) { try { const t = AP.autoFieldTrace({ kind: k === 'ice' ? 'ice' : 'sand', model: s.id, cls: 1, color: '#e4572e', cond: s.cond, seed: o.seed }); act(k, { steps: t.steps }, now); } catch (e) { act(k, { tug: true }, now); } } else act(k, { tug: true }, now); }
        if (s.trip.plan && s.trip.plan.event === 'naufrage' && !s.trip.rescueDone && prof.skill) { st.games++; act('rescue', rnd() < prof.skill ? { steps: AP.autoRescueTrace().steps } : {}, now); }
      }
      if (s.trip && !s.trip.enter && s.contract && s.contract.due && s.trip.t1 > s.contract.due && s.trip.plan.knots < s.trip.plan.max && !prof.naive) act('speed', { knots: s.trip.plan.max }, now);
      if (s.trip && s.trip.enter) { st.wait += now - s.trip.enter.started; st.waits = (st.waits || 0) + 1; const t = rnd() < prof.skill ? trace('in', s.trip.to, !!model(s).thruster) : null; if (prof.skill) st.games++; act('pilot', { mode: 'in', steps: t }, now); }
      if (s.trip || !s.port) continue;
      if (s.load || (s.unload && s.contract)) continue;   // les dockers travaillent
      if (s.cond < 72 && p.money > 1500) act('repair', { target: 100 }, now);
      const day = g.dayOf(now); if (s.quarantine && s.quarantine.until > day) continue;
      const c0 = s.contract, opts = options(s, day).filter((x) => !c0 || x.to === c0.to), cap = GL.shipCap(s);
      const offers = c0 ? [{ to: c0.to, qty: c0.qty, total: c0.total, danger: c0.danger, nm: opts.length ? opts[0].pl.nm : 1, limit: c0.due ? Math.max(0.1, Math.min(c0.limit, (c0.due - now) / DAY)) : 0 }] : g.offers(s.port);
      const tm = prof.time && !s.time && !s.contract && g.timeOffer(s.port);
      const scored = opts.map((o) => { const f = offers.find((x) => x.to === o.to && x.qty <= cap); const quar = GL.quarantined ? GL.quarantined(g.seed, day + o.pl.days, o.to) : false; return { o, f, v: ((f && !s.time ? f.total : 0) - o.cost - 450 - (quar ? 1500 : 0) + (p.visited[o.to] ? 0 : 300)) / o.pl.days + (s.time ? s.time.rate * cap : 0) }; }).sort((a, b) => b.v - a.v);
      const best = prof.reads ? [5, 6, 7, 8, 9, 10, 11, 12, 14, 16].flatMap((al) => scored.map((x) => ({ x, al }))).map(({ x, al }) => ({ o: x.o, f: x.f, al, n: x.f ? GL.estimate(g.seed, day, s, s.port, x.o.to, { knots: al, freight: x.f.total, limit: x.f.limit, danger: x.f.danger, opex: GL.opexFor(s, p.home, g.diff) }).netTugs / Math.max(1, x.o.pl.days * 10 / al) : -1e6 })).sort((a, b) => b.n - a.n)[0] : prof.naive ? (scored.filter((x) => x.f).sort((a, b) => WORLD.neighbors(s.port).indexOf(a.o.to) - WORLD.neighbors(s.port).indexOf(b.o.to))[0] || scored[0]) : scored[0]; if (!best) continue; const al = best.f && best.f.limit && !prof.naive ? Math.min(GL.speedRange(GL.shipSpeed(s)).max, Math.ceil(best.f.nm / best.f.limit / 24 + 0.3)) : best.al == null ? undefined : best.al;
      if (tm && tm.rate * cap * 0.55 > best.v && act('time', { offer: tm.id }, now).ok) { best.f = null; }
      if (best.f && !s.time && !c0) act('charter', { offer: best.f.id }, now); else if (!s.time && !c0 && !s.unload) st.empty++;
      if (s.load || s.unload) continue;   // les dockers travaillent : on part à la visite suivante
      const need = Math.ceil(best.o.pl.need * 1.15); if (s.fuel < need) act('refuel', { qty: Math.min(model(s).fuelCap - s.fuel, Math.max(need - s.fuel, GL.fuelPriceFor(s.port) <= 14 && p.money > 20000 ? 9999 : 0)) }, now);
      if (prof.smuggle) { const c = g.smuggleOffer(p); if (c && c.to === best.o.to) act('smuggle', { offer: c.id }, now); }
      if (g.advanceFor(p, s) > 0 && act('advance', {}, now).ok) st.adv = (st.adv || 0) + 1;
      if (prof.skill) st.games++;
      const po = act('pilot', { mode: 'out', to: best.o.to, steps: rnd() < prof.skill ? trace('out', s.port, !!model(s).thruster) : null }, now);
      if (po.ok || po.retry) { if (act('sail', { to: best.o.to, knots: al, cover: !prof.naive }, now).ok) { st.trips++; st.kn = (st.kn || 0) + s.trip.plan.knots; } }
    }
    // agrandir la flotte : garder un fond de roulement
    const dock = p.ships.findIndex((x) => !x.trip);
    if (dock >= 0 && p.ships.length < 8) { act('selectship', { i: dock }, now, false); const o = g.market().filter((x) => x.price < p.money - 6000 - p.ships.length * 1500 && x.cond >= 55).sort((a, b) => b.price - a.price)[0]; if (o && act('buyship', { ship: o.id }, now).ok) { if (p.ships.length === 2 && !st.second) st.second = g.day; if (o.id === 'conteneur' && !st.best) st.best = g.day; } }
    if (!vis) st.idle++;
    if (now > T0 + (DAYS - 30) * DAY) { st.lv = (st.lv || 0) + 1; st.lg = (st.lg || 0) + st.games - g0; st.la = (st.la || 0) + vis; }
    if (now < T0 + 21 * DAY) { st.ev = (st.ev || 0) + 1; st.ea = (st.ea || 0) + vis; if (vis <= 1) st.e1 = (st.e1 || 0) + 1; }
    st.actsBy[Math.min(12, vis)] = (st.actsBy[Math.min(12, vis)] || 0) + 1;
  }
  for (let d = 0; d < DAYS; d++) {
    const at = prof.hours(d).map((h) => T0 + d * DAY + (h + (rnd() - 0.5) * 1.5) * H).sort((a, b) => a - b);
    for (let h = 0; h < 24; h++) { const t = T0 + d * DAY + h * H; while (at.length && at[0] < t) { const v = at.shift(); g.tick(v); visit(v); } g.tick(t); p.ships.forEach((s) => { if (s.trip && !s.trip.enter) st.sea++; else st.port++; }); }
    while (at.length) { const v = at.shift(); g.tick(v); visit(v); }
    st.min = Math.min(st.min, p.money); if (p.money < 300) st.broke++;
    if ([7, 14, 30, 60, 90, 120, 180, 365].includes(d + 1)) st.hist[d + 1] = Math.round(g.assets(p));
  }
  st.log = g.evCount || {}; st.fleet = p.ships.length; st.ports = Object.keys(p.visited).length; st.fin = p.fin; st.stats = p.stats; st.status = g.status(p); st.cash = p.money; st.models = p.ships.map((s) => s.id);
  return st;
}
const med = (a) => { a = a.filter((x) => x != null).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };
for (const name of Object.keys(PROFILES)) {
  if (ONLY && ONLY !== name) continue;
  const R = []; for (let i = 0; i < RUNS; i++) R.push(play(name, PROFILES[name], i));
  const m = (f) => med(R.map(f)), sum = (f) => R.reduce((a, x) => a + (f(x) || 0), 0);
  console.log('\n== ' + name + ' (' + RUNS + ' parties de ' + DAYS + ' jours)');
  console.log('fortune médiane', [7, 14, 30, 60, 90, 120, 180, 365].filter((d) => d <= DAYS).map((d) => 'j' + d + ':' + m((x) => x.hist[d])).join('  '), '| min/max finale', Math.min(...R.map((x) => x.hist[DAYS])), Math.max(...R.map((x) => x.hist[DAYS])));
  console.log('2e navire j' + m((x) => x.second) + ' (jamais: ' + R.filter((x) => !x.second).length + ') | porte-conteneurs j' + m((x) => x.best) + ' (jamais: ' + R.filter((x) => !x.best).length + ') | flotte ' + m((x) => x.fleet) + ' | ports ' + m((x) => x.ports) + '/28 | statut ' + m((x) => x.status));
  console.log('visites sans rien à faire ' + (100 * sum((x) => x.idle) / sum((x) => x.visits)).toFixed(0) + ' % | actions/visite ' + (sum((x) => x.acts) / sum((x) => x.visits)).toFixed(1) + ' | manœuvres/visite ' + (sum((x) => x.games) / sum((x) => x.visits)).toFixed(1) + ' | temps en mer ' + (100 * sum((x) => x.sea) / sum((x) => x.sea + x.port)).toFixed(0) + ' % | attente moyenne devant le port ' + (sum((x) => x.wait) / sum((x) => x.waits) / H).toFixed(1) + ' h | jours fauché ' + (sum((x) => x.broke) / RUNS).toFixed(1));
  console.log('3 premières semaines : ' + (sum((x) => x.ea) / sum((x) => x.ev)).toFixed(1) + ' actions/visite, ' + (100 * sum((x) => x.e1) / sum((x) => x.ev)).toFixed(0) + ' % de visites presque vides | dernier mois : ' + (sum((x) => x.la) / sum((x) => x.lv)).toFixed(1) + ' actions et ' + (sum((x) => x.lg) / sum((x) => x.lv)).toFixed(1) + ' manœuvres/visite | voyages ' + m((x) => x.trips) + ' | nœuds ' + (sum((x) => x.kn) / sum((x) => x.trips)).toFixed(1) + ' | délais tenus ' + sum((x) => x.stats.ontime) + ' manqués ' + sum((x) => x.stats.late) + ' | avances ' + m((x) => x.adv || 0));
  const F = {}; R.forEach((x) => Object.keys(x.fin).forEach((k) => { F[k] = (F[k] || 0) + x.fin[k] / RUNS; }));
  console.log('comptes moyens', Object.keys(F).filter((k) => F[k]).map((k) => k + ' ' + Math.round(F[k])).join(', '));
  const V = {}; R.forEach((x) => Object.keys(x.log).forEach((k) => { V[k] = (V[k] || 0) + x.log[k]; })); console.log('imprévus par voyage ' + (Object.values(V).reduce((a, b) => a + b, 0) / sum((x) => x.trips)).toFixed(2) + ' :', Object.entries(V).sort((a, b) => b[1] - a[1]).map((e) => e[0] + ' ' + e[1]).join(', '), '| contrebande livrée', sum((x) => x.stats.smuggled));
  const E = {}; R.forEach((x) => Object.keys(x.fails).forEach((k) => { E[k] = (E[k] || 0) + x.fails[k]; })); console.log('refus', Object.entries(E).sort((a, b) => b[1] - a[1]).slice(0, 5).map((e) => e[1] + '× ' + e[0]).join(' | ') || 'aucun');
}

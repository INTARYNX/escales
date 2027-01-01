/* La partie qui vérifie tout : douze capitaines aux habitudes différentes, dans le même monde, pendant un an.
   node tools/partie.js [jours] [graine]
   À la fin : ce qui ne tient pas debout (anomalies), les chances affichées comparées aux vraies, et ce qui n'est jamais arrivé.
   Code de sortie 1 s'il y a une anomalie. */
'use strict';
// le moteur parle en jetons, comme au serveur ; tout ce qu'il dit est relu à la fin dans les deux langues
const fs = require('fs'), I18N = require('../shared/i18n.js'), said = new Set(), heard = (s) => { said.add(s); return I18N.render(s, 'fr'); };
I18N.tokens = true;
const GL = require('../shared/game.js'), W = require('../shared/world.js'), AP = require('./autopilot.js'), { newsOf } = require('../push.js');
const { ALEAS, MONDE, TRAFIC } = GL, DAYS = +process.argv[2] || 365, SEED = +process.argv[3] || 21;
const D = 864e5, H = 36e5, T0 = Date.UTC(2027, 0, 4), END = Math.round(DAYS * 0.8);   // fin de partie annoncée, puis « continuer »
let r = SEED * 7919 + 1; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)];
const model = (s) => GL.SHIPS.find((m) => m.id === s.id), when = (t) => 'J' + (1 + Math.floor((t - T0) / D)) + ' ' + Math.floor((t - T0) % D / H) + 'h';

// repair : état sous lequel il révise ; rush : frets pressés ; smug : contrebande ; time : frets au temps ; fleet : navires au plus
const CAPS = [
  { name: 'Soigneux', home: 'rotterdam', repair: 80, rush: true, pay: 'high', fleet: 5, hours: [8, 13, 20] },
  { name: 'Presse', home: 'hambourg', repair: 70, rush: true, only: true, fleet: 4, hours: [8, 20] },
  { name: 'Quotidien', home: 'londres', repair: 60, fleet: 3, hours: [20] },
  { name: 'Weekend', home: 'manille', repair: 75, agent: true, fleet: 3, hours: [10, 20], week: true },
  { name: 'Trafiquant', home: 'lagos', repair: 70, rush: true, smug: true, fleet: 5, hours: [8, 13, 20] },
  { name: 'Passeur', home: 'hongkong', repair: 70, smug: true, fleet: 4, hours: [9, 19] },
  { name: 'Auxtemps', home: 'newyork', repair: 70, time: true, fleet: 4, hours: [9, 20] },
  { name: 'Negligent', home: 'dakar', repair: 0, rush: true, fleet: 5, hours: [8, 20] },
  { name: 'Radin', home: 'singapour', repair: 35, pay: 'low', fleet: 4, hours: [12] },
  { name: 'Grandnord', home: 'pointhope', repair: 70, fleet: 3, hours: [8, 20], roam: true },
  { name: 'Singe', home: 'rio', ape: true }, { name: 'Macaque', home: 'tokyo', ape: true }];

const bad = {}, B = (k, x) => { (bad[k] = bad[k] || { fois: 0, ex: String(x) }).fois++; };
const seen = {}, see = (k, v) => { (seen[k] = seen[k] || {})[v] = (seen[k][v] || 0) + 1; };
const traces = {}, trace = (mode, port, th) => { const k = mode + port + th; if (!(k in traces)) try { traces[k] = AP.autoTrace(mode, { port, thruster: th }).steps; } catch (e) { traces[k] = null; } return traces[k]; };
const raft = AP.autoRescueTrace().steps;
const SHIPNAMES = fs.readFileSync(require.resolve('../shared/game.js'), 'utf8').match(/'Belle Aurore'[\s\S]*?\];/)[0].match(/'(?:[^'\\\n]|\\.)*'/g).map((x) => x.slice(1, -1).replace(/\\'/g, "'")).sort((a, b) => b.length - a.length);

let g = new GL.Game({ dayMs: D, now: T0, epoch: T0, seed: SEED, minutes: END * 1440 }), last = 0, acts = 0, restarts = 0;
g.tick(T0); CAPS.forEach((c, i) => {   // identifiant fixe : la même graine rejoue la même partie
  const p = g.players[g.join(c.name, null, T0, { home: c.home }).id]; delete g.players[p.id]; p.id = c.id = 'cap' + i; g.players[c.id] = p; g.order[i] = c.id; c.wrecks = 0; c.busts = 0;
});
if (g.join('Treizième', null, T0, {}).ok) B('un treizième capitaine est entré', '');

// ---- comptes : la caisse moins la dette doit toujours s'expliquer par le grand livre
const IN = ['freight', 'time', 'rescue', 'sales', 'extra', 'race'], OUT = ['fuel', 'repair', 'tugs', 'ships', 'opex', 'interest', 'theft', 'spend', 'agent'], base = {};
const ledger = (p) => p.money - (p.debt || 0) - IN.reduce((a, k) => a + p.fin[k], 0) + OUT.reduce((a, k) => a + p.fin[k], 0) - p.ships.reduce((a, s) => a + (s.contract && s.contract.advance || 0) + (s.unload && s.unload.cargo.advance || 0), 0);
CAPS.forEach((c) => { base[c.id] = ledger(g.players[c.id]); });
const pos = {};
function check(c, t, what) {
  const p = g.players[c.id], l = ledger(p), at = what + ' ' + c.name + ' ' + when(t);
  if (Math.abs(l - base[c.id]) > 0.01) { B('écart de caisse après ' + what, Math.round(l - base[c.id]) + ' ' + at); base[c.id] = l; }
  if (!Number.isInteger(p.money) || p.money < 0) B('caisse', p.money + ' ' + at); if (!Number.isInteger(p.debt || 0) || p.debt < 0) B('dette', p.debt + ' ' + at);
  if (p.active < 0 || p.active >= Math.max(1, p.ships.length)) B('navire actif hors flotte', at);
  if (new Set(p.ships.map((s) => s.uid)).size !== p.ships.length) B('navire en double', at);
  for (const s of p.ships) {
    if (!(Number.isInteger(s.cond) && s.cond >= 25 && s.cond <= 100)) B('état', s.cond + ' ' + at);
    if (!isFinite(s.fuel) || s.fuel > model(s).fuelCap + 0.01) B('carburant', s.fuel + ' ' + at);
    if (!!s.trip === !!s.port) B('ni en mer ni à quai', at); if (s.trip && (s.load || s.unload || s.yard || s.bunker)) B('dockers en mer', at);
    if (GL.paxAboard(s) > GL.CABINS[s.id]) B('trop de passagers', at);
    if (s.yard) see('situation', 'au chantier'); if (s.bunker) see('situation', 'à la soute'); if (s.yard && s.bunker) see('situation', 'chantier et soute à la suite');
    if (s.contract && s.time) B('deux contrats', at); if (s.load && !s.contract) B('charge sans fret', at);
    if (s.trip && !s.trip.enter) { const e = GL.progress(s.trip, t), q = pos[c.id + s.uid]; if (q && q.at === s.trip.at && e < q.e - 0.006) B('le navire recule', at); pos[c.id + s.uid] = { at: s.trip.at, e }; }
  }
}
// ---- chances affichées contre chances vraies, relevées au passage
const odds = { 'voie d\'eau (navire parti sous 45 %)': [0, 0, 0, 0], 'fouille d\'un lot de contrebande': [0, 0, 0, 0], 'pompes : navire perdu': [0, 0, 0, 0], 'échouage : navire perdu': [0, 0, 0, 0] };   // essais, attendu, vu, variance
const odd = (k, p, hit) => { const o = odds[k]; o[0]++; o[1] += p; o[2] += hit ? 1 : 0; o[3] += p * (1 - p); };
const rush = { n: 0, ok: 0 }, due = {}, open = {};
function hook(G) {
  const wrap = (f, h) => { const o = G[f].bind(G); G[f] = (...a) => h(o, a); }, cap = (p) => CAPS.find((c) => c.id === p.id);
  wrap('raise', (o, a) => { see('imprévu', a[2]); const v = open[a[0].id + a[1].uid]; if (v && a[2] === 'naufrage') v.hit = true; if (v && a[2] === 'douane') v.found = true; return o(...a); });
  wrap('settle', (o, a) => { const [p, s, k] = a, id = s.trip.ev.id, out = o(...a); if (out) { see('choix', id + '/' + k); if (a[4]) see('décidé par', 'le second'); else see('décidé par', 'le joueur');
    if (id === 'naufrage' && k === 'pompes') odd('pompes : navire perdu', 0.55, out.sunk); if (id === 'naufrage' && k === 'echoue') odd('échouage : navire perdu', 0.25, out.sunk); } return out; });
  wrap('sink', (o, a) => { const [p, s] = a, n = p.ships.length, act = p.ships[p.active], out = o(...a); cap(p).wrecks++; close(p, s); if (p.ships.length !== n - 1 || (act !== s && p.ships[p.active] !== act)) B('flotte après naufrage', p.name); if (!p.ships.length) see('situation', 'dernier navire perdu'); if (p.wrecks[p.wrecks.length - 1].unfit) see('situation', 'assurance réduite'); return out; });
  wrap('arrive', (o, a) => { const [p, s] = a, c = s.contract, t1 = s.trip.t1, to = s.trip.to; close(p, s); see('port', to); const out = o(...a);
    if (c && s.unload && s.unload.cargo) { let w = c.total; if (c.due) { rush.n++; if (t1 <= c.due) rush.ok++; w = Math.round(w * (1 - GL.lateCut((t1 - c.due) / D))); } if (c.rats) w = Math.round(w * (1 - GL.RATS_CARGO)); if (Math.abs(w - s.unload.total) > 1) B('fret mal payé', c.total + ' attendu ' + w + ' payé ' + s.unload.total); due[p.id + s.uid] = 1; }
    if (s.quarantine) see('situation', 'quarantaine'); return out; });
  return G;
}
function close(p, s) { const v = open[p.id + s.uid]; if (!v) return; delete open[p.id + s.uid]; if (v.risk != null) odd('voie d\'eau (navire parti sous 45 %)', v.risk, v.hit); if (v.smug != null) odd('fouille d\'un lot de contrebande', v.smug, v.found); }
hook(g);

function act(c, t, type, data) {
  let o; acts++; const had = g.players[c.id].ships.length;
  try { o = g.act(c.id, type, data, t); } catch (e) { B('plantage ' + type + ' : ' + e.message, JSON.stringify(data)); return { ok: false }; }
  if (!o || (o.ok !== true && !o.error)) B('réponse sans explication ' + type, JSON.stringify(o)); else if (o.ok) see('action', type); else if (/undefined|NaN|null|\[object/.test(heard(o.error))) B('refus illisible', o.error);
  if (o && o.ok && type === 'bust') { base[c.id] = ledger(g.players[c.id]); c.busts++; if (had) see('situation', 'flotte saisie'); }
  check(c, t, type); return o || { ok: false };
}
function sail(c, t, s, to, knots) {
  const p = g.players[c.id], md = model(s), risky = MONDE.risksOf(SEED, g.day, s.port, to).some((x) => x.t >= 60), smug = s.contra ? s.smugRisk : null;
  act(c, t, 'pilot', { mode: 'out', to, steps: rnd() < 0.7 ? trace('out', s.port, !!md.thruster) : null });
  const cond = s.cond, o = act(c, t, 'sail', { to, knots, cover: risky && rnd() < 0.6 }); if (!o.ok) return o;
  const pl = s.trip.plan; if (Math.abs(pl.days * 24 - pl.nm / pl.knots) > 0.01) B('milles ÷ nœuds ≠ heures', pl.nm + '/' + pl.knots + ' ' + pl.days * 24);
  if (s.trip.cover) see('situation', 'assurance de guerre'); see('navire en mer', s.id);
  open[c.id + s.uid] = { risk: cond < 45 ? GL.breachRisk(cond, pl.bft, pl.x, pl.nm / pl.knots / 24) : null, smug }; return o;
}
// à chaque imprévu, le choix le moins joué jusqu'ici : tout finit par être essayé
function decide(c, t, s) {
  const id = s.trip.ev.id; if (rnd() < 0.15) return;   // parfois, il laisse faire le second
  const k = ALEAS.describe(s.trip.ev).options.map((o) => o.k).sort((a, b) => ((seen['choix'] || {})[id + '/' + a] || 0) - ((seen['choix'] || {})[id + '/' + b] || 0))[0];
  act(c, t, 'alea', { choice: k });
}
function captain(c, t) {
  const p = g.players[c.id], h = (t - T0) % D / H; if (rnd() < 0.5 || h === c.hours[0]) act(c, t, 'office', {});
  if (p.ships.length && g.isBust(p)) act(c, t, 'bust', {});
  if (!p.ships.length) { if (p.money + g.creditLimit(p) < GL.SHIPS[0].price) act(c, t, 'bust', {}); else if (p.money < 9500) act(c, t, 'loan', {}); act(c, t, 'buyship', { ship: 'neuf:caboteur' }); }
  for (const it of (p.daily && p.daily.items || []).filter((x) => !x.done)) { const yes = rnd() < 0.7 && p.money > 3000; if (act(c, t, 'daily', { key: it.key, choice: yes ? 'yes' : 'no' }).ok && yes) see('télégramme', it.type); }
  for (let i = 0; i < p.ships.length; i++) {
    const s = p.ships[i], md = model(s); act(c, t, 'selectship', { i });
    if (s.trip && s.trip.ev) { const n = p.ships.length; decide(c, t, s); if (p.ships.length < n) { i--; continue; } }
    if (s.trip && !s.trip.enter) {
      const tr = s.trip, pl = tr.plan; if (tr.ev && tr.ev.stop) continue;
      if (s.fuel < -0.5 && pl.knots > pl.min) act(c, t, 'speed', { knots: pl.knots - 1 }); else if (s.contract && s.contract.due && tr.t1 > s.contract.due && pl.knots < pl.max && s.fuel > md.conso) act(c, t, 'speed', { knots: pl.max });
      if (tr.told) { for (const k of ['ice', 'shoal']) if (tr[k] && !tr[k].done) { const f = act(c, t, k, rnd() < 0.5 ? { tug: true } : { start: true }); if (f.started) { let steps = null; try { steps = AP.autoFieldTrace({ kind: k === 'ice' ? 'ice' : 'shoal', model: s.id, cls: GL.shipClass(s), color: p.color, cond: s.cond, seed: f.seed }).steps; } catch (e) { } act(c, t, k, { steps }); } }
        if (pl.event === 'naufrage' && !tr.rescueDone) act(c, t, 'rescue', { steps: rnd() < 0.8 ? raft : null }); }
    }
    if (s.trip && s.trip.enter) act(c, t, 'pilot', { mode: 'in', steps: rnd() < 0.7 ? trace('in', s.trip.to, !!md.thruster) : null });
    if (s.trip || !s.port || (s.quarantine && s.quarantine.until > g.day)) continue;
    if (c.agent && !s.agent) act(c, t, 'agent', { uid: s.uid, on: true });
    if (c.pay && s.pay !== c.pay) act(c, t, 'wages', { uid: s.uid, level: c.pay });
    if (s.laidUp) { act(c, t, 'layup', { on: false }); continue; }
    if ((s.cond < c.repair || (s.rats && c.repair)) && p.money > 4000) act(c, t, 'repair', { target: 100 });
    if (s.unload && s.time) continue; if (s.load) continue;
    if (c.time && !s.contract && !s.time) { const o = g.timeOffer(s.port); if (o) act(c, t, 'time', { offer: o.id }); }
    const rg = GL.speedRange(GL.shipSpeed(s)), plan = (to, k) => GL.planTrip(SEED, c.id, s.uid, s.trips || 0, g.day, s.port, to, GL.shipSpeed(s), md.conso, k); let to, k = rg.cruise;
    if (!s.contract && !s.time) {
      const best = g.offers(s.port).filter((o) => o.qty <= GL.shipCap(s) && (!o.limit || c.rush) && (!c.only || o.limit || rnd() < 0.3)).map((o) => {
        const kn = o.limit ? Math.max(rg.cruise, Math.ceil(o.nm / o.limit / 24 + 0.4)) : rg.cruise; if (kn > rg.max || plan(o.to, kn).need > md.fuelCap) return null;
        const q = GL.quayHours(s.id, o.good, o.qty) / 12, e = GL.estimate(SEED, g.day, s, s.port, o.to, { knots: kn, freight: o.total, limit: o.limit, danger: o.danger, quay: q, opex: GL.opexFor(s, p.home, g.diff) });
        return { o, v: e.net / (e.days + q + 0.3) * (c.roam || !(seen['port'] || {})[o.to] ? 1 + 2 / (1 + ((seen['port'] || {})[o.to] || 0)) : 1) }; }).filter((x) => x && x.v > 0).sort((a, b) => b.v - a.v)[0];
      if (best && act(c, t, 'charter', { offer: best.o.id }).ok) { see('fret', best.o.good); if (best.o.limit) see('situation', 'fret pressé'); }
      else if (!s.unload && rnd() < 0.03) { act(c, t, 'layup', { on: true }); continue; }
    }
    if (s.load || s.unload || s.yard || s.bunker || (s.agent && !s.contract)) continue;   // pas de départ à vide : l'agent trouvera
    if (s.contract) { const ct = s.contract; to = ct.to; if (ct.due) k = Math.max(rg.cruise, Math.min(rg.max, Math.ceil(plan(to).nm / Math.min(ct.limit, Math.max(0.1, (ct.due - t) / D)) / 24 + 0.4))); }
    else { const sm = c.smug && g.smuggleOffer(p); to = sm && plan(sm.to) ? sm.to : W.neighbors(s.port).slice().sort((a, b) => ((seen['port'] || {})[a] || 0) - ((seen['port'] || {})[b] || 0))[0]; }
    while (k > rg.min && plan(to, k).need > md.fuelCap) k--;
    for (const o of GL.paxOffers(SEED, g.day, s.port)) if (o.to === to && rnd() < 0.7 && act(c, t, 'book', { offer: o.id }).ok) see('passagers', o.kind);
    const need = plan(to, k).need; if (s.fuel < need * 1.15) act(c, t, 'refuel', { qty: Math.ceil(need * 1.15 - s.fuel) }); if (s.fuel < need) act(c, t, 'advance', {});
    const sm = c.smug && g.smuggleOffer(p); if (sm && sm.to === to && act(c, t, 'smuggle', { offer: sm.id }).ok) { see('contrebande', sm.kind); s.smugRisk = sm.risk; }
    sail(c, t, s, to, k);
  }
  // la flotte : acheter, revendre le plus petit, rembourser, changer de pavillon
  const i = p.ships.findIndex((s) => !s.trip); if (i < 0) return; act(c, t, 'selectship', { i });
  if (p.debt > 0 && p.money > 15000) act(c, t, 'repay', { amount: p.money - 12000 });
  if (p.ships.length < c.fleet) { const o = g.market().filter((x) => x.cond >= Math.min(c.repair, 60) && x.price < p.money - 9000).sort((a, b) => b.price - a.price)[0]; if (o) act(c, t, 'buyship', { ship: rnd() < 0.8 ? o.id : 'neuf:' + o.id }); }
  else { const s = p.ships.filter((x) => !x.trip && !x.contract && !x.contra && !x.unload && !x.time).sort((a, b) => GL.shipCap(a) - GL.shipCap(b))[0], next = s && GL.SHIPS[GL.SHIPS.findIndex((m) => m.id === s.id) + 1]; if (next && p.money > next.price * 1.4) act(c, t, 'sellship', { uid: s.uid }); }
  if (rnd() < 0.004) act(c, t, 'homeport', { port: g.portOf(p) }); if (rnd() < 0.01) act(c, t, 'rename', { uid: p.ships[0].uid, name: pick(['Zoé', 'L\'Étoile', '<b>x</b>']) }); if (rnd() < 0.01) act(c, t, 'emote', { k: 'coucou' });
}
// le singe : n'importe quelle action, souvent avec n'importe quoi dedans
const junk = () => pick([null, undefined, -1, 0, NaN, Infinity, '', 'x', '__proto__', 'constructor', {}, [], 1e18, 'neuf:__proto__', 'neuf:constructor', -5.5, true, [1, 2]]);
function ape(c, t) {
  for (let q = 0; q < 1 + rnd() * 6; q++) {
    const p = g.players[c.id], s = p.ships[p.active], md = s && model(s), to = s && s.contract ? s.contract.to : pick(s && s.port ? W.neighbors(s.port) : ['rio']), sm = g.smuggleOffer(p);
    const A = { charter: { offer: s && s.port ? (pick(g.offers(s.port)) || {}).id : 0 }, time: { offer: s && s.port ? (g.timeOffer(s.port) || {}).id : 0 }, sail: { to, knots: pick([0, 8, 12, 20, undefined]), cover: rnd() < 0.3 }, smuggle: { offer: sm && sm.id }, alea: { choice: s && s.trip && s.trip.ev ? pick(ALEAS.describe(s.trip.ev).options).k : 'x' }, speed: { knots: Math.floor(rnd() * 25) }, advance: {}, book: { offer: s && s.port ? (pick(GL.paxOffers(SEED, g.day, s.port)) || {}).id : 0 }, refuel: { qty: Math.ceil(rnd() * 400) }, buyship: { ship: rnd() < 0.5 ? (pick(g.market()) || {}).id : 'neuf:' + pick(GL.SHIPS).id }, rename: { uid: s && s.uid, name: pick(['a', 'é'.repeat(99), 'Zoé']) }, sellship: { uid: s && s.uid }, repair: { target: pick([50, 85, 100]) }, layup: { on: rnd() < 0.4 }, selectship: { i: Math.floor(rnd() * (p.ships.length + 0.2)) }, office: {}, wages: { uid: s && s.uid, level: pick(['low', 'normal', 'high']) }, agent: { uid: s && s.uid, on: rnd() < 0.4 }, loan: { amount: Math.round(rnd() * 9000) }, repay: { amount: Math.round(rnd() * 9000) }, homeport: { port: s && s.port }, bust: {},
      pilot: s && s.trip && s.trip.enter ? { mode: 'in', steps: trace('in', s.trip.to, !!md.thruster) } : { mode: 'out', to, steps: null }, rescue: { steps: raft }, ice: pick([{ start: true }, { tug: true }, { steps: [] }]), shoal: pick([{ start: true }, { tug: true }, { steps: [[1, 5]] }]), emote: { k: pick(['bravo', 'x']) }, daily: { key: (pick(p.daily && p.daily.items || []) || {}).key, choice: pick(['yes', 'no']) }, say: { text: pick(['salut', '', '<script>', 'x'.repeat(5000)]) } };
    const type = !s ? pick(['buyship', 'bust', 'loan', 'office']) : pick(Object.keys(A).concat(s.trip ? ['alea', 'selectship'] : ['refuel', 'sail', 'sail'])); let d = A[type];
    if (rnd() < 0.15) for (const k of Object.keys(d)) if (rnd() < 0.6) d[k] = junk(); if (rnd() < 0.02) d = junk();
    act(c, t, type, d);
  }
}

const outage = T0 + Math.round(DAYS / 2) * D;   // panne du serveur : trois jours sans un seul tour d'horloge
for (let t = T0; t < T0 + DAYS * D; t += H) {
  if (t > outage && t < outage + 3 * D) continue;
  try { g.tick(t); } catch (e) { B('plantage de l\'horloge : ' + e.message, when(t)); console.log(e.stack); break; }
  CAPS.forEach((c) => check(c, t, 'l\'horloge'));
  for (const e of g.log) if (e.id > last) { see('journal', e.kind); if (e.kind !== 'chat' && /undefined|NaN|\bnull\b|\[object|Infinity/.test(heard(e.text))) B('journal illisible', heard(e.text)); for (const [re, k] of [[/passagers débarqués/, 'passagers débarqués'], [/arrivés trop tard/, 'passagers en retard'], [/restent à quai/, 'passagers restés à quai']]) if (re.test(heard(e.text))) see('situation', k); if (/on signale un vol/i.test(heard(e.text))) see('situation', 'caisse pillée'); if (/grande affaire à/.test(heard(e.text)) && e.kind === 'goal') see('situation', 'grande affaire gagnée'); }
  last = Math.max(last, ...g.log.map((e) => e.id));
  if (g.over) { see('situation', 'fin de partie'); if (g.act(CAPS[0].id, 'loan', { amount: 10 }, t).ok) B('on joue après la fin', when(t)); act(CAPS[0], t, 'keepgoing', {}); }
  const h = (t - T0) % D / H, day = Math.floor((t - T0) / D);
  for (const c of CAPS) { if (c.ape ? rnd() < 0.25 : c.hours.includes(h) && (!c.week || day % 7 >= 5)) (c.ape ? ape : captain)(c, t); }
  if (h % 6 === 0) for (const c of CAPS) for (const n of newsOf(g, g.players[c.id])) { see('notification', n.key.split(':')[0]); if (/undefined|NaN|null/.test(heard(n.title) + heard(n.body))) B('notification illisible', heard(n.title) + ' ' + heard(n.body)); }
  if (h === 3 && day % 15 === 0) {   // redémarrage : la partie sauvée puis relue doit être la même
    const view = (x) => JSON.stringify(x.snapshot(t, new Set(), 0)).replace(/"rev":\d+,/, ''), n = GL.Game.fromJSON(JSON.parse(JSON.stringify(g.toJSON())), t);
    if (view(g) !== view(n)) B('sauvegarde infidèle', when(t)); g = hook(n); restarts++;
  }
}

// ---- l'anglais : plus un mot de français dans ce que le moteur a dit, hors noms propres
const names = CAPS.map((c) => c.name).concat(CAPS.flatMap((c) => { const p = g.players[c.id]; return [p.company].concat(p.ships.map((x) => x.nom || '')); })).filter(Boolean);
const FRENCH = /[éèêàçùîôœ]|\b(le|la|les|un|une|des|du|au|aux|est|pas|sur|pour|avec|dans|navire|pièces|jour|jours|mer|fret|tu|ton|ta|qui|ne)\b/i;
let english = 0; const MISS = {};
for (const raw of said) { english++; let t = I18N.render(raw, 'en'); for (const x of names.concat(SHIPNAMES, 'L\'Étoile')) t = t.split(x).join(''); const hit = t.match(FRENCH); if (hit) { B('phrase restée en français', I18N.render(raw, 'en')); const k = hit[0].toLowerCase() + ' | ' + t.slice(Math.max(0, hit.index - 30), hit.index + 30).replace(/\d+/g, '#'); if (process.env.VOIR) (MISS[k] = (MISS[k] || 0) + 1); } }
if (process.env.VOIR) console.log(Object.keys(MISS).slice(0, 60).join('\n'));
if (english < 100) B('rien à relire en anglais', english);

// ---- le bilan
console.log('Une partie, ' + CAPS.length + ' capitaines, ' + DAYS + ' jours, ' + acts + ' actions, ' + restarts + ' redémarrages, graine ' + SEED + '\n');
CAPS.map((c) => ({ c, p: g.players[c.id] })).sort((a, b) => g.status(b.p) - g.status(a.p)).forEach(({ c, p }) => console.log('  ' + c.name.padEnd(11) + 'statut ' + String(g.status(p)).padStart(5) + '  actifs ' + String(g.assets(p)).padStart(8) + '  navires ' + p.ships.length + '  perdus ' + String(c.wrecks).padStart(2) + '  faillites ' + c.busts));
console.log('\nFrets pressés livrés à l\'heure : ' + rush.ok + ' sur ' + rush.n + '\n\nChances affichées et vraies');
for (const k in odds) { const o = odds[k], z = o[3] ? (o[2] - o[1]) / Math.sqrt(o[3]) : 0; console.log('  ' + k.padEnd(38) + (o[0] ? 'affiché ' + Math.round(100 * o[1] / o[0]) + ' %, vrai ' + Math.round(100 * o[2] / o[0]) + ' % sur ' + o[0] + ' cas' : 'aucun cas')); if (Math.abs(z) > 4) B('chances fausses : ' + k, 'écart de ' + z.toFixed(1) + ' écarts types'); }
const want = { action: ['charter', 'time', 'sail', 'smuggle', 'alea', 'speed', 'advance', 'refuel', 'buyship', 'rename', 'sellship', 'repair', 'layup', 'selectship', 'office', 'loan', 'repay', 'bust', 'homeport', 'pilot', 'rescue', 'ice', 'shoal', 'keepgoing', 'emote', 'daily', 'say', 'agent', 'book', 'wages'], passagers: Object.keys(GL.PAX),
  'imprévu': Object.keys(ALEAS.EV), choix: [].concat(...Object.keys(ALEAS.EV).map((k) => ALEAS.EV[k].opts.map((o) => k + '/' + o.k))), port: W.PORTS.map((x) => x.id), fret: [...new Set([].concat(...W.PORTS.map((x) => [].concat(...[1, 60, 120, 200, 300].map((d) => GL.offersFor(SEED, d, x.id).map((o) => o.good))))))], contrebande: Object.keys(TRAFIC.KINDS), 'navire en mer': GL.SHIPS.map((s) => s.id),
  'télégramme': ['passager', 'courrier', 'caisse', 'soute', 'chantier', 'prime', 'marins', 'rumeur', 'peche', 'epave', 'bouteille'], notification: ['wreck', 'enter', 'late', 'alea', 'fuel', 'ice', 'shoal', 'raft', 'quay', 'day', 'agent'], 'décidé par': ['le joueur', 'le second'],
  situation: ['fin de partie', 'dernier navire perdu', 'flotte saisie', 'assurance réduite', 'assurance de guerre', 'quarantaine', 'fret pressé', 'caisse pillée', 'grande affaire gagnée', 'au chantier', 'à la soute', 'chantier et soute à la suite', 'passagers débarqués', 'passagers en retard', 'passagers restés à quai'], journal: ['rats', 'quarantine', 'world', 'wreck', 'ice', 'shoal', 'tugs', 'office', 'rescue', 'agent', 'pax', 'crew'] };
console.log('\nCe qui a été joué'); let miss = 0;
for (const k in want) { const no = want[k].filter((x) => !(seen[k] || {})[x]); miss += no.length; console.log('  ' + k.padEnd(14) + (want[k].length - no.length) + ' sur ' + want[k].length + (no.length ? '   jamais : ' + no.join(', ') : '')); }
console.log('\n' + (Object.keys(bad).length ? 'ANOMALIES' : 'Aucune anomalie.')); for (const k in bad) console.log('  ' + bad[k].fois + ' × ' + k + '   (' + bad[k].ex.slice(0, 160) + ')');
process.exitCode = Object.keys(bad).length ? 1 : 0;

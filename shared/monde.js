/* Le monde : tension des zones à risque, jour après jour. Aucun tirage isolé : la tension d'aujourd'hui part de celle
   d'hier, revient vers son niveau habituel, prend des chocs (incident, offensive), se propage aux zones voisines et
   retombe après une trêve. Elle commande le risque en mer, la prime d'assurance, le fret et le prix du carburant.
   Déterministe : même graine, même jour, même monde, sur le serveur et chez le joueur. Chiffres à nous, pas du manuel. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./world.js'), require('./daily.js'));
  else root.MONDE = factory(root.WORLD, root.DAILY);
})(typeof self !== 'undefined' ? self : this, function (WORLD, DAILY) {
  'use strict';
  const M = (typeof module === 'object' && module.exports ? require('./i18n.js') : self.I18N).M;
  // box : [lon0, lon1, lat0, lat1] ; mu : tension habituelle ; near : zones qui prennent une part de ses chocs ; oil : poids sur le carburant
  // Les points chauds des années 80 : guerre des pétroliers, mines en mer Rouge, côtes d'Angola et du Mozambique, Atlantique Sud…
  const ZONES = [
    { id: 'ormuz',      name: M('les approches d\'Ormuz'), at: M('aux approches d\'Ormuz'),          kind: 'guerre',  box: [56, 67.5, 17, 27],      mu: 50, near: { rouge: 0.4 }, oil: 0.6 },
    { id: 'rouge',      name: M('la mer Rouge'), at: M('en mer Rouge'),                    kind: 'guerre',  box: [32, 51, 10, 29.9],      mu: 38, near: { ormuz: 0.3 }, oil: 0.25 },
    { id: 'guinee',     name: M('le golfe de Guinée'), at: M('dans le golfe de Guinée'),              kind: 'pirates', box: [-6, 9, -1, 7],          mu: 42, near: {}, oil: 0.1 },
    { id: 'angola',     name: M('le large de l\'Angola'), at: M('au large de l\'Angola'),           kind: 'guerre',  box: [6, 14, -18, -6],        mu: 40, near: { mozambique: 0.3 }, oil: 0.05 },
    { id: 'mozambique', name: M('le canal du Mozambique'), at: M('dans le canal du Mozambique'),          kind: 'guerre',  box: [33, 43, -27, -11],      mu: 34, near: { angola: 0.2 }, oil: 0 },
    { id: 'malacca',    name: M('le détroit de Malacca'), at: M('dans le détroit de Malacca'),           kind: 'pirates', box: [97, 105.5, -1, 6.5],    mu: 34, near: {}, oil: 0.1 },
    { id: 'chine',      name: M('la mer de Chine méridionale'), at: M('en mer de Chine méridionale'),     kind: 'pirates', box: [107, 119.9, 6, 20],     mu: 38, near: { formose: 0.2 }, oil: 0.05 },
    { id: 'formose',    name: M('le détroit de Formose'), at: M('dans le détroit de Formose'),           kind: 'guerre',  box: [117, 122, 22.3, 28.5],  mu: 26, near: { chine: 0.2 }, oil: 0 },
    { id: 'malouines',  name: M('l\'Atlantique Sud'), at: M('dans l\'Atlantique Sud'),               kind: 'guerre',  box: [-60, -42, -46, -34],    mu: 26, near: {}, oil: 0 },
    { id: 'centre',     name: M('les côtes d\'Amérique centrale'), at: M('sur les côtes d\'Amérique centrale'),  kind: 'guerre',  box: [-94, -82.5, 7, 13.5],   mu: 38, near: {}, oil: 0 },
  ];
  const ZONE = {};
  ZONES.forEach(function (z) { ZONE[z.id] = z; });
  const LEVELS = [[80, M('conflit ouvert')], [60, M('crise')], [40, M('sous tension')], [0, M('calme')]];
  const RISK_FROM = 40;   // en dessous, la zone se traverse sans y penser

  function rnd(key) { const h = DAILY.hash(key); return (((h ^ (h >>> 15)) * 2654435761) >>> 0) / 4294967296; }

  const memo = {};   // graine -> un tableau par jour
  function world(seed, day) {
    let m = memo[seed];
    if (!m) {
      const keys = Object.keys(memo); if (keys.length > 50) delete memo[keys[0]];
      const t0 = {}; ZONES.forEach(function (z) { t0[z.id] = z.mu + 10 * (rnd(seed + ':monde:0:' + z.id) - 0.5); });
      m = memo[seed] = [null, { t: t0, news: [] }];
    }
    day = Math.max(1, Math.floor(day) || 1);
    while (m.length <= day) {
      const d = m.length, was = m[d - 1].t, t = {}, news = [];
      ZONES.forEach(function (z) {
        const k = seed + ':monde:' + d + ':' + z.id;
        t[z.id] = was[z.id] + 0.05 * (z.mu - was[z.id]) + 9 * (rnd(k + ':a') + rnd(k + ':b') - 1);
      });
      ZONES.forEach(function (z) {
        const k = seed + ':monde:' + d + ':' + z.id;
        if (rnd(k + ':choc') < 0.012) {
          const n = 22 + 26 * rnd(k + ':force');
          t[z.id] += n; news.push({ zone: z.id, kind: 'choc' });
          Object.keys(z.near).forEach(function (o) { t[o] += n * z.near[o]; });
        } else if (was[z.id] >= 65 && rnd(k + ':treve') < 0.04) { t[z.id] -= 20 + 20 * rnd(k + ':force'); news.push({ zone: z.id, kind: 'treve' }); }
      });
      ZONES.forEach(function (z) { t[z.id] = Math.max(2, Math.min(100, t[z.id])); });
      m.push({ t: t, news: news });
    }
    return m[day];
  }
  function tension(seed, day, id) { return world(seed, day).t[id]; }
  function levelOf(t) { for (let i = 0; i < LEVELS.length; i++) if (t >= LEVELS[i][0]) return LEVELS[i][1]; }
  // prix du carburant : les crises des routes du pétrole le poussent, au-delà d'une tension de 55
  function fuelIndex(seed, day) {
    const t = world(seed, day).t; let n = 1;
    ZONES.forEach(function (z) { n += z.oil * Math.max(0, t[z.id] - 55) / 45; });
    return n;
  }
  // 0 dans une zone calme, 1 en pleine guerre
  function danger(t) { return t < RISK_FROM ? 0 : Math.pow((t - 30) / 70, 2); }

  // zones traversées par une route : part du trajet à l'entrée et à la sortie
  const cross = {};
  function crossed(from, to) {
    const key = from + '>' + to;
    if (cross[key]) return cross[key];
    const r = WORLD.routeBetween(from, to), out = [];
    if (r) for (let i = 0; i <= 400; i++) {
      const q = WORLD.pointAt(r.line, i / 400), lon = WORLD.LON0 + q[0] / WORLD.W * (WORLD.LON1 - WORLD.LON0), lat = WORLD.LAT0 - q[1] / WORLD.H * (WORLD.LAT0 - WORLD.LAT1);
      ZONES.forEach(function (z) {
        const b = z.box; if (lon < b[0] || lon > b[1] || lat < b[2] || lat > b[3]) return;
        const c = out.find(function (x) { return x.id === z.id; });
        if (c) c.e1 = i / 400; else out.push({ id: z.id, e0: i / 400, e1: i / 400 });
      });
    }
    return (cross[key] = out.filter(function (c) { return c.e1 > c.e0; }));
  }
  // les zones d'une route, avec leur tension du jour, de la plus dangereuse à la plus calme
  function risksOf(seed, day, from, to) {
    return crossed(from, to).map(function (c) { return { id: c.id, name: ZONE[c.id].name, kind: ZONE[c.id].kind, t: tension(seed, day, c.id) }; }).sort(function (a, b) { return b.t - a.t; });
  }
  // supplément de fret : personne n'envoie un navire à la guerre au tarif ordinaire
  function freightBonus(seed, day, from, to) { const r = risksOf(seed, day, from, to)[0]; return r ? 1 + 0.6 * danger(r.t) : 1; }
  // prime d'assurance « risques de guerre », pour une traversée : part de la valeur du navire
  function warPremium(seed, day, from, to, value) {
    let n = 0; risksOf(seed, day, from, to).forEach(function (r) { n += danger(r.t); });
    return n > 0 ? Math.max(20, Math.round(value * 0.15 * n)) : 0;
  }
  return { ZONES: ZONES, ZONE: ZONE, RISK_FROM: RISK_FROM, world: world, tension: tension, levelOf: levelOf, fuelIndex: fuelIndex, danger: danger, crossed: crossed, risksOf: risksOf, freightBonus: freightBonus, warPremium: warPremium, rnd: rnd };
});

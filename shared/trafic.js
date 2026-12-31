/* La contrebande des années 80 : une offre au bar du port, certains jours, selon ce que l'endroit fait passer.
   Elle voyage cachée, en plus du fret. Le risque de fouille dépend de la marchandise, de la sévérité du port d'arrivée
   et des soupçons que tu traînes. Chiffres à nous. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./world.js'), require('./monde.js'));
  else root.TRAFIC = factory(root.WORLD, root.MONDE);
})(typeof self !== 'undefined' ? self : this, function (WORLD, MONDE) {
  'use strict';
  const M = (typeof module === 'object' && module.exports ? require('./i18n.js') : self.I18N).M;
  const KINDS = {
    cigarettes:  { name: M('des cigarettes détaxées'),            f: 0.8, risk: 0.14, from: ['rotterdam', 'panama', 'hongkong', 'singapour', 'manille', 'genes', 'dakar'] },
    whisky:      { name: M('du whisky sans timbre fiscal'),       f: 0.8, risk: 0.13, from: ['londres', 'newyork', 'buenosaires'] },
    magneto:     { name: M('des magnétoscopes sans facture'),     f: 0.9, risk: 0.15, from: ['tokyo', 'hongkong', 'singapour'] },
    ordinateurs: { name: M('des ordinateurs sous embargo'),       f: 1.7, risk: 0.22, from: ['sanfrancisco', 'hambourg', 'londres', 'tokyo'] },
    ivoire:      { name: M('de l\'ivoire'),                       f: 1.4, risk: 0.20, from: ['mombasa', 'daressalaam', 'lagos', 'dakar'] },
    diamants:    { name: M('une bourse de diamants bruts'),       f: 1.9, risk: 0.20, from: ['lecap', 'lagos', 'colombo'] },
    antiquites:  { name: M('des statues tombées d\'un temple'),   f: 1.3, risk: 0.18, from: ['genes', 'calcutta', 'bangkok', 'karachi', 'lima', 'shanghai'] },
    animaux:     { name: M('des perroquets endormis'),            f: 1.1, risk: 0.20, from: ['sydney', 'auckland', 'rio', 'manille'] },
    fourrures:   { name: M('des fourrures interdites'),           f: 1.1, risk: 0.16, from: ['pointhope', 'vancouver'] },
    poudre:      { name: M('des sacs dont on ne parle pas'),      f: 2.7, risk: 0.36, from: ['lima', 'panama', 'bangkok', 'karachi'] },
    armes:       { name: M('des caisses de fusils'),              f: 2.3, risk: 0.28, from: ['hambourg', 'genes', 'newyork', 'londres', 'karachi', 'shanghai', 'buenosaires', 'lecap', 'lagos', 'singapour', 'sanfrancisco'], war: true },
  };
  const STRICT = { singapour: 1.7, tokyo: 1.5, newyork: 1.4, sydney: 1.4, londres: 1.3, sanfrancisco: 1.3, auckland: 1.3, shanghai: 1.3, hambourg: 1.2, vancouver: 1.2, rotterdam: 1.1,
    hongkong: 0.8, lima: 0.7, karachi: 0.6, manille: 0.6, bangkok: 0.6, dakar: 0.6, lagos: 0.5, panama: 0.4 };
  const ADVANCE = 0.25, CHANCE = 0.45;
  // une fois la douane à bord : la chance qu'elle trouve dépend de ce qu'il faut cacher ; celle de tomber sur un
  // douanier honnête, du port. Une bourse de diamants tient dans un sucrier, des caisses de fusils non.
  const FOUND = { diamants: 0.2, poudre: 0.4, ordinateurs: 0.45, cigarettes: 0.5, whisky: 0.5, ivoire: 0.5, fourrures: 0.5, antiquites: 0.55, magneto: 0.6, animaux: 0.65, armes: 0.75 };
  function foundRisk(kind) { return FOUND[kind] || 0.5; }
  function honestRisk(to) { return Math.max(0.05, Math.min(0.6, 0.25 * Math.pow(STRICT[to] || 1, 1.5))); }
  function fineOf(x) { return Math.round(x.pay * 1.6 + x.adv); }
  // probabilité que la douane s'intéresse au navire à l'arrivée
  function searchRisk(kind, to, heat) { return Math.min(0.85, KINDS[kind].risk * (STRICT[to] || 1) * (1 + (heat || 0) / 40)); }
  function payOf(kind, seed, day, from, to, nm, price, trust) {
    return Math.round((700 + 2 * nm) * KINDS[kind].f * Math.pow(price / 9500, 0.35) * (1 + 0.08 * Math.min(10, trust || 0)) * (KINDS[kind].war ? MONDE.freightBonus(seed, day, from, to) : 1) / 10) * 10;
  }
  // milesTo(to) : distance ; trust : livraisons déjà faites ; heat : soupçons de la douane, de 0 à 100
  function offerFor(seed, day, port, milesTo, price, trust, heat) {
    const k = seed + ':trafic:' + day + ':' + port;
    if (MONDE.rnd(k) >= CHANCE) return null;
    const nbs = WORLD.neighbors(port); if (!nbs.length) return null;
    const to = nbs[Math.floor(MONDE.rnd(k + ':to') * nbs.length)];
    const hot = MONDE.risksOf(seed, day, port, to).some(function (r) { return r.kind === 'guerre' && r.t >= MONDE.RISK_FROM; });
    const pool = Object.keys(KINDS).filter(function (x) { return KINDS[x].from.indexOf(port) >= 0 && (!KINDS[x].war || hot); });
    if (!pool.length) return null;
    const kind = hot && pool.indexOf('armes') >= 0 && MONDE.rnd(k + ':armes') < 0.6 ? 'armes' : pool[Math.floor(MONDE.rnd(k + ':quoi') * pool.length)];
    const pay = payOf(kind, seed, day, port, to, milesTo(to), price, trust);
    return { id: day + ':' + port + ':' + kind, kind: kind, name: KINDS[kind].name, to: to, pay: pay, adv: Math.round(pay * ADVANCE), risk: searchRisk(kind, to, heat) };
  }
  return { KINDS: KINDS, offerFor: offerFor, searchRisk: searchRisk, payOf: payOf, foundRisk: foundRisk, honestRisk: honestRisk, fineOf: fineOf };
});

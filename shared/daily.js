/* Escales — la journée du capitaine : télégrammes facultatifs du jour et grande affaire.
   Logique pure, partagée par le serveur (tirage et effets) et le navigateur (textes).
   Un télégramme ignoré expire à minuit, sans aucune pénalité. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./world.js'));
  else root.DAILY = factory(root.WORLD);
})(typeof self !== 'undefined' ? self : this, function (WORLD) {
  'use strict';
  const M = (typeof module === 'object' && module.exports ? require('./i18n.js') : self.I18N).M;

  const QUAY_COUNT = 3, SEA_COUNT = 2;
  const QUAY_TYPES = ['passager', 'courrier', 'caisse', 'soute', 'chantier', 'prime', 'marins', 'rumeur'];
  const SEA_TYPES = ['peche', 'epave', 'bouteille'];
  const WEEK = 28;   // un océan prend deux à quatre semaines : l'affaire court sur 28 jours

  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    // brassage final : sans lui, deux clés voisines donnent des tirages voisins
    h ^= h >>> 16; h = Math.imul(h, 2246822507); h ^= h >>> 13;
    return h >>> 0;
  }
  function between(h, min, max, step) { step = step || 1; return min + (h % (Math.floor((max - min) / step) + 1)) * step; }

  // ctx : { seed, day, pid, uid, port (null en mer), cond, fuelPrice, shipPrice }
  function generate(ctx) {
    const base = ctx.seed + ':jour:' + ctx.day + ':' + ctx.pid;
    const atSea = !ctx.port;
    let types = (atSea ? SEA_TYPES : QUAY_TYPES).filter(function (t) { return t !== 'chantier' || ctx.cond <= 92; });
    types = types.map(function (t) { return { t: t, r: hash(base + ':' + t) }; })
      .sort(function (a, b) { return a.r - b.r; }).slice(0, atSea ? SEA_COUNT : QUAY_COUNT).map(function (x) { return x.t; });
    const nbs = atSea ? [] : WORLD.neighbors(ctx.port);
    const far = function (to) { return Math.round(WORLD.routeBetween(ctx.port, to).length / 18); };   // jours de mer, à peu près
    return types.map(function (type, i) {
      const h = hash(base + ':' + type + ':detail');
      const it = { key: ctx.day + '-' + i, type: type, uid: ctx.uid, port: ctx.port || null, done: null, result: null };
      if (type === 'passager') { it.to = nbs[h % nbs.length]; it.pay = between(h >>> 5, 300, 900, 50) + far(it.to) * 60; }
      else if (type === 'courrier') { it.to = nbs[(h >>> 3) % nbs.length]; it.pay = between(h >>> 7, 150, 350, 10) + far(it.to) * 20; }
      else if (type === 'caisse') { it.to = nbs[(h >>> 4) % nbs.length]; it.pay = between(h >>> 9, 900, 1800, 100) + far(it.to) * 80; }
      else if (type === 'soute') { it.qty = between(h, 40, 100, 10); it.price = Math.round(ctx.fuelPrice * 0.6); }
      else if (type === 'chantier') { it.gain = between(h, 5, 10); it.cost = Math.max(1, Math.round(ctx.shipPrice * it.gain / 100 * 0.11)); }
      else if (type === 'prime') { it.cost = between(h, 120, 320, 10); }
      else if (type === 'marins') { it.cost = 200; }
      else if (type === 'rumeur') { it.cost = 60; }
      else if (type === 'peche') { it.fuel = 8; }
      else if (type === 'epave') { it.fuel = 12; }
      else if (type === 'bouteille') { it.pay = between(h, 40, 200, 10); }
      return it;
    });
  }

  function portName(id) { const p = WORLD.portById(id); return p ? p.name : id; }
  // textes d'un télégramme : titre, explication, bouton
  function describe(it) {
    const to = it.to ? portName(it.to) : '';
    switch (it.type) {
      case 'passager': return { title: M('Un passager pour ') + to, text: M('Paie ') + it.pay + M(' pièces au débarquement, si ton prochain départ va à ') + to + '.', yes: M('Embarquer') };
      case 'courrier': return { title: M('Sac postal pour ') + to, text: it.pay + M(' pièces à la livraison, si ton prochain départ va à ') + to + '.', yes: M('Prendre le sac') };
      case 'caisse': return { title: M('Une caisse sans papiers'), text: it.pay + M(' pièces si elle arrive à ') + to + M('. Trois fois sur dix la douane la trouve : amende du même montant.'), yes: M('Accepter la caisse') };
      case 'soute': return { title: M('Carburant à prix cassé'), text: M('Jusqu\'à ') + it.qty + M(' unités à ') + it.price + M(' pièces l\'unité, aujourd\'hui seulement.'), yes: M('Acheter ce carburant') };
      case 'chantier': return { title: M('Réparation express à moitié prix'), text: M('Une place s\'est libérée au chantier naval : état +') + it.gain + M(' % pour ') + it.cost + M(' pièces, moitié prix.'), yes: M('Réparer') };
      case 'prime': return { title: M('L\'équipage réclame une prime'), text: it.cost + M(' pièces et ils gratteront la rouille (+3 % d\'état). Refuse, et ils risquent de bâcler l\'entretien (−3 %).'), yes: M('Payer la prime'), no: M('Refuser') };
      case 'marins': return { title: M('Quête pour les veuves de marins'), text: M('Un don de ') + it.cost + M(' pièces : +1 de réputation.'), yes: M('Donner') };
      case 'rumeur': return { title: M('Un vieux courtier à la taverne'), text: M('Contre une tournée (') + it.cost + M(' pièces), il dit quelle sera ici la cargaison la mieux payée demain.'), yes: M('Payer la tournée') };
      case 'peche': return { title: M('Un banc de poissons'), text: M('Se détourner coûte ') + it.fuel + M(' unités de carburant. La pêche n\'est pas garantie.'), yes: M('Pêcher') };
      case 'epave': return { title: M('Une épave à la dérive'), text: M('Coûte ') + it.fuel + M(' unités de carburant. Peut rapporter gros, ou abîmer la coque.'), yes: M('Fouiller l\'épave') };
      case 'bouteille': return { title: M('Une bouteille à la mer'), text: M('Le mousse l\'a repêchée. Elle tinte.'), yes: M('La déboucher') };
    }
    return { title: it.type, text: '', yes: M('Accepter') };
  }

  // la grande affaire : un port toutes les quatre semaines, la première cargaison livrée là-bas empoche la prime
  function raceFor(seed, day) {
    const week = Math.floor((day - 1) / WEEK);
    const h = hash(seed + ':course:' + week);
    return { week: week, port: WORLD.PORTS[h % WORLD.PORTS.length].id, prize: between(h >>> 8, 12000, 24000, 2000), endDay: (week + 1) * WEEK };
  }

  return { generate: generate, describe: describe, raceFor: raceFor, hash: hash, WEEK: WEEK, QUAY_COUNT: QUAY_COUNT, SEA_COUNT: SEA_COUNT };
});

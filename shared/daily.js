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
  const LOCAL_TYPES = ['affaire', 'passager', 'courrier'];
  const QUAY_TYPES = ['caisse', 'soute', 'chantier', 'prime', 'marins', 'rumeur'];
  const SEA_TYPES = ['peche', 'epave', 'bouteille'];
  const SEAS_TYPES = { peche: 1, epave: 1 };
  const WEEK = 28;   // un océan prend deux à quatre semaines : l'affaire court sur 28 jours

  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    // brassage final : sans lui, deux clés voisines donnent des tirages voisins
    h ^= h >>> 16; h = Math.imul(h, 2246822507); h ^= h >>> 13;
    return h >>> 0;
  }
  function between(h, min, max, step) { step = step || 1; return min + (h % (Math.floor((max - min) / step) + 1)) * step; }

  // ce que chaque port a de particulier : son affaire, ses passagers, ses colis
  const LOCAL = {
    hambourg: { affaire: M('Un lot d’hélices de rechange'), passager: M('Un ingénieur des chantiers navals'), courrier: M('Des plans d’armateur') },
    rotterdam: { affaire: M('Des bulbes de tulipes en solde'), passager: M('Un courtier en pétrole'), courrier: M('Des contrats du marché libre') },
    londres: { affaire: M('Une vente aux enchères des douanes'), passager: M('Un assureur de la Lloyd’s'), courrier: M('Une police d’assurance signée') },
    genes: { affaire: M('Des meules de parmesan'), passager: M('Un chef mécanicien à la retraite'), courrier: M('Des échantillons de marbre') },
    newyork: { affaire: M('Un stock de blue-jeans'), passager: M('Un photographe de magazine'), courrier: M('Des bandes magnétiques de banque') },
    sanfrancisco: { affaire: M('Des micro-ordinateurs déclassés'), passager: M('Un programmeur en vacances'), courrier: M('Une disquette confidentielle') },
    vancouver: { affaire: M('Des peaux de saumon fumé'), passager: M('Un garde forestier'), courrier: M('Des relevés de scierie') },
    pointhope: { affaire: M('De l’artisanat sur os de baleine'), passager: M('Une institutrice du Grand Nord'), courrier: M('Des carottes de forage') },
    lima: { affaire: M('Des ponchos d’alpaga'), passager: M('Un archéologue'), courrier: M('Des relevés sur le courant El Niño') },
    rio: { affaire: M('Des costumes de carnaval'), passager: M('Un joueur de football'), courrier: M('Des pierres à expertiser') },
    buenosaires: { affaire: M('Des selles de gaucho'), passager: M('Un professeur de tango'), courrier: M('Des papiers d’un grand élevage') },
    lecap: { affaire: M('Des plumes d’autruche'), passager: M('Un océanographe'), courrier: M('Le courrier des Terres australes') },
    daressalaam: { affaire: M('Des clous de girofle de Zanzibar'), passager: M('Un médecin de brousse'), courrier: M('Des vaccins au frais') },
    mombasa: { affaire: M('Des sculptures en ébène'), passager: M('Un guide de safari'), courrier: M('Des films d’un documentariste') },
    lagos: { affaire: M('Des pagnes imprimés'), passager: M('Un foreur de plate-forme'), courrier: M('Des pièces de pompe urgentes') },
    dakar: { affaire: M('Des filets de pêche neufs'), passager: M('Un mécanicien du rallye'), courrier: M('Les sacs des coopératives de pêche') },
    karachi: { affaire: M('Des tapis noués main'), passager: M('Un ouvrier en route vers le Golfe'), courrier: M('Des mandats pour des familles') },
    colombo: { affaire: M('Des saphirs bruts de Ratnapura'), passager: M('Un dégustateur de thé'), courrier: M('Des échantillons de thé') },
    calcutta: { affaire: M('Des toiles de jute'), passager: M('Une troupe de musiciens'), courrier: M('Des manuscrits pour un éditeur') },
    bangkok: { affaire: M('De la soie thaïe'), passager: M('Un moine en pèlerinage'), courrier: M('Des orchidées en boîte') },
    singapour: { affaire: M('Des montres à quartz'), passager: M('Un expert maritime'), courrier: M('Des connaissements à porter en main') },
    manille: { affaire: M('Des meubles en rotin'), passager: M('Un marin qui rentre d’embarquement'), courrier: M('Les lettres des familles de marins') },
    hongkong: { affaire: M('Des baladeurs à cassettes'), passager: M('Un tailleur et sa malle'), courrier: M('Des maquettes de jouets') },
    shanghai: { affaire: M('De la porcelaine'), passager: M('Un interprète officiel'), courrier: M('Des documents consulaires') },
    tokyo: { affaire: M('Des calculatrices de fin de série'), passager: M('Un ingénieur en robotique'), courrier: M('Des cassettes de démonstration') },
    sydney: { affaire: M('De la laine déclassée'), passager: M('Un surfeur et ses planches'), courrier: M('Des résultats de vente de laine') },
    auckland: { affaire: M('Des peaux de mouton'), passager: M('Un équipier de régate'), courrier: M('Des pièces de voilier') },
    panama: { affaire: M('Des chapeaux de paille fine'), passager: M('Un pilote du canal'), courrier: M('Des papiers de pavillon') },
  };
  // et ce qu’on croise dans chaque mer
  const SEAS = {
    arctique: { peche: M('Un banc de morues du Pacifique'), epave: M('Un chalutier pris par les glaces') },
    nord: { peche: M('Des harengs en mer du Nord'), epave: M('Une barge arrachée à une plate-forme') },
    med: { peche: M('Des thons rouges en Méditerranée'), epave: M('Un yacht abandonné') },
    arabie: { peche: M('Des thazards en mer d’Arabie'), epave: M('Un boutre désemparé') },
    indien: { peche: M('Des bonites dans l’océan Indien'), epave: M('Un conteneur de thé à la dérive') },
    asie: { peche: M('Des maquereaux en mer de Chine'), epave: M('Une jonque sans équipage') },
    pacnord: { peche: M('Des saumons du Pacifique Nord'), epave: M('Des grumes échappées d’un cargo') },
    pacsud: { peche: M('Des espadons dans les mers du Sud'), epave: M('Une pirogue à moteur abandonnée') },
    amsud: { peche: M('Des merlus au large de l’Amérique du Sud'), epave: M('Un cargo rouillé à la dérive') },
    afrique: { peche: M('Des sardinelles au large de l’Afrique'), epave: M('Un remorqueur perdu') },
    atlantique: { peche: M('Des dorades coryphènes en Atlantique'), epave: M('Un ballon météo et sa nacelle') },
  };
  function seaOf(lon, lat) {
    const within = function (a, b, c, e) { return lon >= a && lon <= b && lat >= c && lat <= e; };
    if (lat > 50 && (lon < -140 || lon > 155)) return 'arctique';
    if (within(-12, 13, 46, 62)) return 'nord';
    if (within(-6, 36, 30, 46)) return 'med';
    if (within(32, 70, 10, 32)) return 'arabie';
    if (within(95, 145, -10, 40)) return 'asie';
    if (within(20, 95, -45, 25)) return 'indien';
    if ((lon > 145 || lon < -100) && lat > 15) return 'pacnord';
    if (within(-70, -30, -55, 5)) return 'amsud';
    if (within(-30, 20, -45, 30)) return 'afrique';
    if (within(-82, -6, 5, 62)) return 'atlantique';
    return 'pacsud';
  }

  // ce qui voyage avec le navire : pièces par jour de mer, en plus du prix de base
  const PER_DAY = { passager: 60, courrier: 20, caisse: 80 };
  function seaDays(from, to) { return Math.round(WORLD.routeBetween(from, to).length / 18); }   // à peu près

  // ctx : { seed, day, pid, uid, port (null en mer), cond, fuelPrice, shipPrice, fuelFree, chartered, laidUp, lon, lat (en mer) }
  function generate(ctx) {
    const base = ctx.seed + ':jour:' + ctx.day + ':' + ctx.pid;
    const atSea = !ctx.port;
    const ranked = function (list) {
      return list.filter(function (t) {
        // rien qui ne puisse servir à ce navire-là
        if (t === 'chantier') return ctx.cond <= 92;
        if (t === 'soute') return !(ctx.fuelFree < 40);
        if (t === 'rumeur') return !ctx.chartered;
        return !(PER_DAY[t] && ctx.laidUp);
      }).map(function (t) { return { t: t, r: hash(base + ':' + t) }; })
        .sort(function (a, b) { return a.r - b.r; }).map(function (x) { return x.t; });
    };
    // à quai : deux télégrammes du port et un ordinaire ; en mer : ceux de la zone, parfois une bouteille
    let types;
    if (atSea) types = hash(base + ':bouteille') % 4 ? SEA_TYPES.slice(0, 2) : ranked(SEA_TYPES).slice(0, SEA_COUNT);
    else {
      const local = ranked(LOCAL_TYPES).slice(0, 2);
      types = local.concat(ranked(QUAY_TYPES).slice(0, QUAY_COUNT - local.length));
    }
    const nbs = atSea ? [] : WORLD.neighbors(ctx.port);
    return types.map(function (type, i) {
      const h = hash(base + ':' + type + ':detail');
      const it = { key: ctx.day + '-' + i, type: type, uid: ctx.uid, port: ctx.port || null, done: null, result: null };
      if (!atSea && LOCAL_TYPES.indexOf(type) >= 0) it.local = 1;
      if (atSea && SEAS_TYPES[type]) it.zone = seaOf(ctx.lon || 0, ctx.lat || 0);
      if (type === 'affaire') it.cost = between(h >>> 2, 150, 600, 50);
      else if (type === 'passager') { it.to = nbs[h % nbs.length]; it.base = between(h >>> 5, 300, 900, 50); }
      else if (type === 'courrier') { it.to = nbs[(h >>> 3) % nbs.length]; it.base = between(h >>> 7, 150, 350, 10); }
      else if (type === 'caisse') { it.to = nbs[(h >>> 4) % nbs.length]; it.base = between(h >>> 9, 900, 1800, 100); }
      else if (type === 'soute') { it.qty = between(h, 40, 100, 10); it.price = Math.round(ctx.fuelPrice * 0.6); }
      else if (type === 'chantier') { it.gain = between(h, 5, 10); it.cost = Math.max(1, Math.round(ctx.shipPrice * it.gain / 100 * 0.11)); }
      else if (type === 'prime') { it.cost = between(h, 120, 320, 10); }
      else if (type === 'marins') { it.cost = 200; }
      else if (type === 'rumeur') { it.cost = 60; }
      else if (type === 'peche') { it.fuel = 8; }
      else if (type === 'epave') { it.fuel = 12; }
      else if (type === 'bouteille') { it.pay = between(h, 40, 200, 10); }
      if (PER_DAY[type]) it.pay = it.base + seaDays(ctx.port, it.to) * PER_DAY[type];
      return it;
    });
  }

  function gains(it) { return [Math.round(it.cost * 1.8), Math.round(it.cost * 0.5)]; }
  function portName(id) { const p = WORLD.portById(id); return p ? p.name : id; }
  // textes d'un télégramme : titre, explication, bouton
  function describe(it) {
    const to = it.to ? portName(it.to) : '';
    const here = it.local && LOCAL[it.port], sea = it.zone && SEAS[it.zone];
    const d = plain(it, to);
    if (here && here[it.type]) d.title = here[it.type] + (it.to ? M(' pour ') + to : '');
    if (sea) d.title = sea[it.type];
    return d;
  }
  function plain(it, to) {
    switch (it.type) {
      case 'affaire': return { title: it.type, text: M('Mise : ') + it.cost + M(' pièces. Six fois sur dix la revente rapporte ') + gains(it)[0] + M(', sinon il n’en reste que ') + gains(it)[1] + '.', yes: M('Tenter l’affaire') };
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

  // le port où le navire est déjà attendu, par sa cargaison, ses passagers ou ce qu'il a déjà pris à bord
  function heading(s) {
    const a = s.contract || (s.pax || [])[0] || (s.extras || [])[0];
    return a ? a.to : null;
  }
  // tant qu'on n'a pas répondu, passager, sac et caisse vont là où va le navire
  function fit(it, s) {
    const to = !it.done && PER_DAY[it.type] && heading(s);
    if (!to || to === it.to) return it;
    const pay = it.base == null ? it.pay : it.base + seaDays(it.port, to) * PER_DAY[it.type];
    return Object.assign({}, it, { to: to, pay: pay });
  }
  // plus aucun moyen de le rendre possible : il n'est plus montré
  function moot(it, s) {
    if (it.type === 'chantier' && (s.yard ? s.yard.cond : s.cond) >= 100) return M('Le navire est déjà nickel.');
    if (it.type === 'rumeur' && s.time) return M('Navire loué : il ne prend pas de cargaison.');
    return '';
  }
  // pourquoi on ne peut pas l'accepter ('' : on peut). Même règle à l'écran et au serveur.
  function blocker(it, s, money) {
    const why = moot(it, s);
    if (why) return why;
    // le reste se rattrape (remettre en service, consommer, emprunter) : le télégramme reste, avec ce qui manque
    if (PER_DAY[it.type] && s.laidUp) return M('Navire au repos : il ne part pas.');
    if (it.type === 'soute' && Math.floor(s.fuelCap - s.fuel - (s.bunker ? s.bunker.qty : 0)) <= 0) return M('Le réservoir est plein.');
    if (it.cost && money < it.cost) return M('Pas assez de pièces : il en faut ') + it.cost + '.';
    if (it.fuel && s.fuel < it.fuel) return M('Réserve trop basse : il faut ') + it.fuel + M(' unités de plus que la route.');
    if (it.type === 'soute' && money < it.price) return M('Pas assez de pièces.');
    return '';
  }

  // la grande affaire : un port toutes les quatre semaines, la première cargaison livrée là-bas empoche la prime
  function raceFor(seed, day) {
    const week = Math.floor((day - 1) / WEEK);
    const h = hash(seed + ':course:' + week);
    return { week: week, port: WORLD.PORTS[h % WORLD.PORTS.length].id, prize: between(h >>> 8, 12000, 24000, 2000), endDay: (week + 1) * WEEK };
  }

  return { generate: generate, describe: describe, blocker: blocker, gains: gains, seaOf: seaOf, LOCAL: LOCAL, SEAS: SEAS, moot: moot, fit: fit, heading: heading, raceFor: raceFor, hash: hash, WEEK: WEEK, QUAY_COUNT: QUAY_COUNT, SEA_COUNT: SEA_COUNT };
});

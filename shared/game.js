/* Escales — règles du jeu (logique pure, testable sans serveur), fidèles à Ports of Call :
   - chaque joueur fonde une compagnie, choisit son port d'attache (pavillon), reçoit un capital pour acheter un ou plusieurs navires ;
   - sans navire, on n'apparaît pas sur la carte ;
   - le fret : on affrète une cargaison vers un port voisin (payée au débarquement), ou un fret au temps (payé par jour de mer) ;
   - coffre-fort du navire : soute à carburant (prix selon le port), état (usure, révision), désarmement (lay up), avaries et météo ;
   - le bureau : comptes, compte d'exploitation, crédit (hypothèque/découvert), pavillon, vols si les comptes ne sont pas vérifiés ;
   - coûts d'exploitation quotidiens (taxes, gestion, équipage, sécurité) selon le pavillon et la difficulté ;
   - points de statut : 10 par port desservi, 1 par port maîtrisé à la barre, 1 par 4 000 pièces d'actifs ; classement par statut puis actifs.
   Temps réel : un jour de jeu = un jour réel. C'est la distance qui fait attendre : à quai comme en mer, le capitaine agit quand il veut. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./world.js'), require('./pilot.js'), require('./rescue.js'), require('./field.js'), require('./daily.js'), require('./monde.js'), require('./aleas.js'), require('./trafic.js'));
  else root.GAMELIB = factory(root.WORLD, root.PILOT, root.RESCUE, root.FIELD, root.DAILY, root.MONDE, root.ALEAS, root.TRAFIC);
})(typeof self !== 'undefined' ? self : this, function (WORLD, PILOT, RESCUE, FIELD, DAILY, MONDE, ALEAS, TRAFIC) {
  'use strict';
  const M = (typeof module === 'object' && module.exports ? require('./i18n.js') : self.I18N).M;
  const I18N = typeof module === 'object' && module.exports ? require('./i18n.js') : self.I18N;

  const GOODS = WORLD.GOODS, PORTS = WORLD.PORTS;
  const table = function (o) { return Object.assign(Object.create(null), o); };   // sans prototype : « constructor » n'est ni un navire ni un port
  const GOOD = table(), PORT = table();
  GOODS.forEach(function (g) { GOOD[g.id] = g; });
  PORTS.forEach(function (p) { PORT[p.id] = p; });

  // noms de baptême : tirés au neuvage, uniques dans un salon tant qu'il en reste ; le capitaine peut rebaptiser
  const NAMES = ['Belle Aurore', 'Étoile du Nord', 'Marie-Galante', 'Cap Corse', 'Ville d\'Oran', 'Pacifique', 'Albatros', 'Reine Mathilde', 'Cormoran', 'Saint-Malo', 'Liberté', 'Rose des Vents', 'Goéland', 'Tramontane', 'Cap Horn', 'Santa Lucia', 'Bonne Espérance', 'Mistral', 'Pétrel', 'Jeanne', 'Croix du Sud', 'Île de Sein', 'Orénoque', 'Vagabond', 'Danaé', 'Marsouin', 'Grand Large', 'Ariane', 'Cassiopée', 'Sirocco', 'Notre-Dame', 'Alcyon', 'Persévérance', 'Malabar', 'Capricorne', 'Équinoxe', 'La Fantasque', 'Antilope', 'Calypso', 'Nautile', 'Atalante', 'Ville de Sète', 'Morgane', 'Dauphin', 'Iroise', 'Zéphyr', 'Kerguelen', 'Comète'];
  function nomOf(s) { return s.nom || shipModel(s).name; }
  function who(p, s) { return p.name + ' (' + nomOf(s) + ')'; }
  // « de vin », « d'acier »
  function ofGood(id) { const n = I18N.lower(GOOD[id].name); return (/^[aeiouyéèê]/.test(I18N.render(n, 'fr')) ? M('d\'') : M('de ')) + n; }

  const START = { money: 30000, port: 'hambourg' };
  // Courtier maritime : tailles, vitesse, prix neuf, soute (capacité) et consommation par jour
  const SHIPS = [
    { id: 'caboteur',  name: M('Caboteur'),         cap: 160,  speed: 1.00, price: 9500,   fuelCap: 440, conso: 12 },
    { id: 'cargo',     name: M('Cargo'),            cap: 400,  speed: 1.12, price: 24000,  fuelCap: 800, conso: 24 },
    { id: 'grand',     name: M('Grand cargo'),      cap: 900,  speed: 1.22, price: 52000,  fuelCap: 1400, conso: 45, thruster: true },
    { id: 'conteneur', name: 'Porte-conteneurs', cap: 1800, speed: 1.50, price: 120000, fuelCap: 2000, conso: 80, thruster: true },
  ];
  const SHIP = table();
  SHIPS.forEach(function (s) { SHIP[s.id] = s; });
  const COLORS = ['#e4572e', '#2e86de', '#f2b134', '#3fb27f', '#a55eea', '#e84393', '#16a3a3', '#8c6d46'];
  const EMOTES = table({ coucou: M('fait coucou'), ancre: M('salue les quais'), bravo: M('applaudit'), coeur: M('envoie un cœur') });
  const MAX_PLAYERS = 12;
  const LOG_MAX = 240;   // une flotte de huit navires écrit une dizaine de lignes par jour
  const HIST_MAX = 1500;    // jours de fortune gardés par capitaine
  const INTEREST = 0.004;   // intérêt de base par jour sur la dette (modulé par la difficulté)
  const OFFICE_DAYS = 3;    // au-delà, sans contrôle des comptes, la caisse fuit
  // les ordres qui concernent le navire actif
  const SHIP_ORDERS = ['charter', 'time', 'sail', 'smuggle', 'book', 'alea', 'speed', 'advance', 'refuel', 'rename', 'repair', 'layup', 'selectship', 'pilot', 'rescue', 'ice', 'shoal'];
  const FLAG_FEE = 600;     // frais de transfert du siège (pavillon)
  const HULL_COVER = 0.7;   // assurance du corps : part de la valeur du navire rendue s'il coule
  const UNFIT_COVER = 0.35;  // la moitié si l'armateur l'a laissé partir sous 45 % d'état : navire inapte à la mer
  // agent maritime : un consignataire payé à la commission, pour les capitaines qui ne passent pas tous les jours
  const AGENT = { fee: 0.15, wait: 1, cond: 60 };
  const BUST_REP = -20;     // statut perdu en déposant le bilan
  const REPAIR = 0.45;      // part du prix neuf pour remettre à neuf une épave
  const DRUG_ROUTES = ['newyork>rio', 'rio>newyork', 'sanfrancisco>panama', 'panama>sanfrancisco', 'panama>lima', 'lima>panama'];   // des ballots y flottent parfois
  const TUG_FEE = 300;      // remorqueurs quand la manœuvre de port est ratée
  // Champ d'icebergs : au-delà de cette latitude, la route traverse les glaces (mini-jeu de pilotage en mer)
  const ICE_LAT = 60;
  const ICE_HIT = 3;        // état perdu par choc contre la glace (points de pourcentage)
  const ICE_MAX_HITS = 4;   // au-delà, la manœuvre est ratée
  const ICE_MISS = 5;       // champ ignoré sans fonds pour les remorqueurs : état perdu à l'arrivée
  const FIELD_GRACE = 5 * 60 * 1000; // le capitaine qui a pris la barre dans un champ est attendu 5 minutes devant
  const ENTER_GRACE = 24 * 3600 * 1000; // en temps réel, le navire attend une journée entière son capitaine devant le port
  // Quarantaine (épidémie) : certains ports sont fermés par la fièvre certains jours (jeu d'origine : « infectious diseases »)
  const QUARANTINE_COND = 10;   // état perdu si le navire attrape la maladie à l'entrée
  const QUARANTINE_DAYS = 2;    // jours de rétention du navire à quai
  const QUARANTINE_SPAN = 5;   // durée de l'épidémie (le port reste fermé cinq jours)
  // Rats : un navire mal tenu à quai s'infeste (« keep them in good condition to avoid disasters (like rats) »)
  const RATS_COND = 60;         // en dessous de cet état, les rats peuvent s'installer
  const RATS_CARGO = 0.25;      // part de la cargaison mangée par les rats
  const RATS_HULL = 3;          // état perdu (les rats rongent la coque)
  // Hauts-fonds en mer : mers peu profondes traversées par la route (mini-jeu de pilotage en mer)
  const SHOAL_HIT = 10;      // état perdu quand le navire s\'échoue sur un banc de sable (points de pourcentage)
  const SHOAL_MISS = 10;     // hauts-fonds ignorés sans fonds pour les remorqueurs : état perdu à l\'arrivée
  // zones [nom, lon0, lon1, lat0, lat1] : mers et détroits réellement peu profonds
  const SHOALS = [
    [M('la mer du Nord et la Manche'), -6, 9.5, 50, 56],
    [M('le golfe de Guinée'), -18.5, 9, 2.5, 6.5],
    [M('le Rio de la Plata'), -58.5, -52, -36.5, -33.5],
    [M('le détroit de Malacca et le golfe de Thaïlande'), 98, 106.5, 0.5, 13.5],
    [M('la mer Jaune et la mer de Chine orientale'), 117, 123.5, 21, 35],
    [M('le Golfe de Panama'), -85, -78, 5, 10],
    [M('la mer de Corail'), 143, 154, -27, -10],
  ];
  // textes et dégâts par champ (glaces, hauts-fonds)
  const ICE = { log: 'ice', engine: 'ice', hit: ICE_HIT, miss: ICE_MISS, sea: M('Glace : il faut être en mer.'), none: M('Pas d\'icebergs sur cette route.'), notYet: M('Le champ d\'icebergs n\'est pas encore en vue.'), already: M('Le champ d\'icebergs est déjà passé.'),
    where: M('dans le champ d\'icebergs'), okText: M('traverse les icebergs en pilotant'), clean: M(' sans toucher la glace.'), failText: M('renonce dans le champ d\'icebergs : les remorqueurs prennent le relais'),
    ignoredTug: M('champ d\'icebergs traversé par les remorqueurs'), ignored: M('champ d\'icebergs passé sans pilote') };
  const SHOAL = { log: 'shoal', engine: 'sand', hit: SHOAL_HIT, miss: SHOAL_MISS, sea: M('Bancs de sable : il faut être en mer.'), none: M('Pas de bancs de sable sur cette route.'), notYet: M('Les bancs de sable ne sont pas encore en vue.'), already: M('Les bancs de sable sont déjà passés.'),
    where: M('entre les bancs de sable'), okText: M('passe entre les bancs de sable en pilotant'), clean: M(' sans toucher le fond.'), failText: M('abandonne entre les bancs de sable : les remorqueurs prennent le relais'),
    aground: M('s\'échoue sur un banc de sable : coque endommagée, les remorqueurs dégagent le navire'),
    ignoredTug: M('bancs de sable passés avec les remorqueurs'), ignored: M('bancs de sable passés sans pilote') };
  // Difficulté : coûts d'exploitation, intérêts, patience des employés
  const DIFFS = table({
    debutant: { label: M('Débutant'), opex: 0.8,  interest: 0.003, theftDays: 4 },
    expert:   { label: M('Normal'),   opex: 1.0,  interest: 0.004, theftDays: 3 },
    genie:    { label: M('Génie'),    opex: 1.25, interest: 0.006, theftDays: 2 },
  });
  // Coûts d'exploitation quotidiens par modèle (taxes, gestion, équipage, sécurité)
  const OPEX = { caboteur: 70, cargo: 150, grand: 280, conteneur: 420 };
  // L'équipage (chiffres à nous) : salaires par jour, que le capitaine règle navire par navire, et le moral où mène chaque paie
  const WAGES = { caboteur: 25, cargo: 55, grand: 110, conteneur: 220 };
  const PAY = table({ low: { k: 0.7, morale: 45 }, normal: { k: 1, morale: 70 }, high: { k: 1.2, morale: 95 } });
  const MORALE_STEP = 5;      // chaque jour le moral remonte d'autant vers ce que la vie à bord mérite
  const MORALE_FALL = 10;     // et il tombe deux fois plus vite qu'il ne se regagne
  const MORALE_LOW = 45;      // en dessous, des marins désertent à l'escale
  const MORALE_GOOD = 80;     // au-dessus, l'équipage entretient la coque : un cinquième d'usure en moins
  const moraleOf = function (s) { return s.morale == null ? PAY.normal.morale : s.morale; };
  function wagesFor(s) { return s && s.laidUp ? 0 : Math.round((WAGES[shipModel(s).id] || 25) * (PAY[s && s.pay] || PAY.normal).k); }
  // Force du vent (échelle de Beaufort)
  const BFT = [M('calme'), M('presque calme'), M('faible'), M('faible'), M('modéré'), M('modéré'), M('frais'), M('grand frais'),
    M('coup de vent'), M('fort coup de vent'), M('tempête'), M('violente tempête')];
  const KNOTS = 10; // vitesse de croisière, en nœuds, d'un navire de vitesse 1
  // Le capitaine choisit sa vitesse au nœud près, sur l'écran de haute mer (manuel : « you may choose your traveling
  // speed (in knots). Remember, the higher the speed, the more fuel is consumed »). x = vitesse / croisière.
  const SLOW = 0.5, FAST = 1.25;
  const FREIGHT_DAY = 6;   // fret, en pièces par tonne et par jour de mer à 10 nœuds
  const burnOf = function (x) { return 0.4 + 0.6 * x * x; };   // carburant par mille
  // points de coque perdus par jour de mer : usure ordinaire, et coups de mer dès force 8 (ralentir y compte bien plus)
  const hullPerDay = function (bft, x) { return 0.1 * x * x + (bft >= 8 ? (bft - 7) * x * x * x : 0); };
  const HULL_STORM_AVG = 0.37;   // coups de mer d'un jour moyen, à la vitesse de croisière
  const hullExpected = function (days, x) { return days * (0.1 * x * x + HULL_STORM_AVG * x * x * x); };
  const ARRIVE_WEAR = 0.5;       // les manœuvres de port usent aussi un peu la coque
  const STORM_SLIP = 1 / 3;      // dans la tempête (force 10 et plus), le navire perd un tiers de sa route
  function speedRange(speed) {
    const cr = KNOTS * speed;
    return { min: Math.max(1, Math.ceil(cr * SLOW - 1e-9)), max: Math.floor(cr * FAST + 1e-9), cruise: Math.round(cr) };
  }
  // vraie distance d'une route, en milles marins (le temps en mer, lui, est accéléré, comme dans l'original)
  function milesOf(line) {
    const R = 3440, d = Math.PI / 180, at = (p) => [(WORLD.LON0 + p[0] / WORLD.W * (WORLD.LON1 - WORLD.LON0)) * d, (WORLD.LAT0 - p[1] / WORLD.H * (WORLD.LAT0 - WORLD.LAT1)) * d];
    let n = 0;
    for (let i = 1; i < line.length; i++) {
      const a = at(line[i - 1]), b = at(line[i]), u = Math.sin((b[1] - a[1]) / 2), v = Math.sin((b[0] - a[0]) / 2);
      n += 2 * R * Math.asin(Math.min(1, Math.sqrt(u * u + Math.cos(a[1]) * Math.cos(b[1]) * v * v)));
    }
    return Math.round(n);
  }
  // propulseur transversal : seulement sur les navires les plus chers (le grand cargo et le porte-conteneurs)
  const FIN_KEYS = ['freight', 'time', 'rescue', 'fuel', 'repair', 'tugs', 'ships', 'sales', 'opex', 'interest', 'theft', 'loanIn', 'repay', 'extra', 'spend', 'race', 'agent'];
  const nodeCrypto = (typeof require === 'function' && typeof module === 'object') ? require('crypto') : null;

  function newFin() { return { freight: 0, time: 0, rescue: 0, fuel: 0, repair: 0, tugs: 0, ships: 0, sales: 0, opex: 0, interest: 0, theft: 0, loanIn: 0, repay: 0, extra: 0, spend: 0, race: 0, agent: 0 }; }
  function finOf(p) {
    if (!p.fin) p.fin = newFin();
    for (let i = 0; i < FIN_KEYS.length; i++) if (p.fin[FIN_KEYS[i]] == null) p.fin[FIN_KEYS[i]] = 0;
    return p.fin;
  }

  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function randHex(n) {
    if (nodeCrypto) return nodeCrypto.randomBytes(n).toString('hex');
    let s = '';
    for (let i = 0; i < n * 2; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
  }
  function cleanName(s) { return String(s || '').replace(/[^\p{L}\p{N} _'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12); }
  function cleanCompany(s) { return String(s || '').replace(/[^\p{L}\p{N} &._'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 22); }
  function cleanText(s) { return (typeof s === 'string' ? s : '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); }
  function fail(error) { return { ok: false, error: error }; }
  function fmtDays(d) {
    if (d < 1 / 24) return Math.max(1, Math.round(d * 24 * 60)) + M(' min');
    if (d >= 0.98 && Math.abs(d - Math.round(d)) < 0.02) { const n = Math.round(d); return n + M(' jour') + (n > 1 ? 's' : ''); }
    if (d < 0.25) { const t = Math.round(d * 1440), h = Math.floor(t / 60), m = t % 60; return h + M(' h') + (m ? ' ' + (m < 10 ? '0' : '') + m : ''); }
    const t = Math.round(d * 24), j = Math.floor(t / 24);
    return t < 48 ? t + M(' h') : j + M(' jours') + (t % 24 ? ' ' + t % 24 + M(' h') : '');
  }

  // ---------- navires : les helpers prennent l'état d'un navire { id, cond, fuel, ... }
  function shipModel(s) { return (s && SHIP[s.id]) || SHIPS[0]; }
  function shipSpeed(s) { return shipModel(s).speed * (0.7 + 0.3 * (s ? s.cond : 100) / 100); }
  function shipCap(s) { return shipModel(s).cap; }
  function tradeInOf(s) { return Math.round(shipModel(s).price * (0.25 + 0.4 * (s ? s.cond : 100) / 100)); }
  function repairCostOf(s) { return Math.max(1, Math.round(shipModel(s).price * (100 - s.cond) / 100 * REPAIR)); }
  function shipClass(s) { const id = shipModel(s).id; return id === 'caboteur' ? 1 : id === 'cargo' ? 2 : 3; }
  function shipValue(s) { return s ? Math.round(shipModel(s).price * (0.4 + 0.5 * s.cond / 100)) : 0; }
  function opexBaseFor(s) { return OPEX[shipModel(s).id] || 70; }
  // facteur du pavillon (port d'attache) : 0,70 à 1,30 sur les coûts d'exploitation
  function flagFactor(portId) { return Math.round((0.7 + (hashStr('flag:' + portId) % 61) / 100) * 100) / 100; }
  function opexFor(s, homePortId, diff) {
    const d = DIFFS[diff] || DIFFS.expert;
    return Math.round(opexBaseFor(s) * flagFactor(homePortId || START.port) * d.opex * (s && s.laidUp ? 0.4 : 1)) + wagesFor(s);   // salaires compris
  }

  // prix du carburant à quai selon le port (12..20 pièces l'unité)
  // prix du port ; avec la graine et le jour, la situation du monde s'y ajoute
  function fuelPriceFor(portId, seed, day) { const n = 12 + (hashStr('fuel:' + portId) % 9); return seed == null ? n : Math.round(n * MONDE.fuelIndex(seed, day)); }
  // un port est-il en quarantaine (fièvre) ce jour-là ?
  function quarantined(seed, day, portId) {
    const h = hashStr(seed + ':quar:' + portId), cycle = 26;         // une épidémie tous les 26 jours environ
    const start = (h % cycle) + 3, d = ((day - start) % cycle + cycle) % cycle;
    return d < QUARANTINE_SPAN;                                     // cinq jours de quarantaine
  }
  // un navire mal tenu à quai peut se faire infester de rats
  function ratsIn(seed, day, uid, cond) { return cond <= RATS_COND && (hashStr(seed + ':rats:' + day + ':' + uid) % 100) < 45; }

  // Délai de livraison (manuel : « the deadline for delivery (if any) ») : quatre frets sur dix sont pressés. Ils paient
  // mieux, mais exigent une vitesse moyenne proche du maximum d'un navire de la taille voulue : une tempête ou une coque
  // usée suffit à le manquer. Le délai court dès la signature, jusqu'à l'arrivée devant le port.
  const RUSH_PCT = 40, RUSH_MARGIN = 2 / 24, LATE_FIRST = 0.2, LATE_DAY = 0.1, LATE_MAX = 0.8;
  function rushFor(key, qty, nm) {
    const h = DAILY.hash(key + ':delai');
    if (h % 100 >= RUSH_PCT) return null;
    const min = qty <= 160 ? 10 : qty <= 400 ? 11.5 : 13.5, span = qty <= 160 ? 1.7 : qty <= 400 ? 2.2 : 3.8, u = ((h >>> 8) % 6) / 5;
    return { limit: nm / (min + span * u) / 24 + RUSH_MARGIN, bonus: 1.25 + 0.3 * u };
  }
  // part du fret perdue pour un retard, en jours : 20 % le premier jour, 10 % de plus par jour entamé
  function lateCut(days) { return days > 0 ? Math.min(LATE_MAX, LATE_FIRST + LATE_DAY * (Math.ceil(days - 1e-9) - 1)) : 0; }

  // Temps à quai, en heures, pour charger OU décharger. Années 80 : deux heures d'amarrage, de panneaux et de papiers, puis
  // la cadence des mâts et des grues, en tonnes par heure. Le pétrole se pompe ; explosifs et chimie se manient lentement.
  // Ces chiffres sont les nôtres.
  const LAY_DAYS = 1, QUAY_FIXED = 2, QUAY_RATE = { caboteur: 22, cargo: 50, grand: 100, conteneur: 230 };
  function quayHours(shipId, good, qty) {
    const g = GOOD[good], pumped = good === 'petrole' || good === 'essence';
    return QUAY_FIXED + qty / ((QUAY_RATE[shipId] || 50) * (pumped ? 2 : g && g.danger ? 0.7 : 1));
  }
  // Réviser et ravitailler prennent du temps aussi (chiffres à nous) : au chantier, deux heures d'installation puis 24 minutes
  // par point d'état ; à la soute, une heure de branchement puis 200 unités à l'heure.
  const yardHours = function (points) { return 2 + 0.4 * points; }, bunkerHours = function (qty) { return 1 + qty / 200; };
  // un seul travail à la fois par navire : moment où tout sera fini à quai (dockers, chantier, soute) ; 0 s'il est libre
  function quayUntil(s) { return Math.max(s.unload ? s.unload.until : 0, s.load ? s.load.until : 0, s.yard ? s.yard.until : 0, s.bunker ? s.bunker.until : 0); }
  const fuelAfter = function (s) { return s.fuel + (s.bunker ? s.bunker.qty : 0); };

  // offres de fret du jour : une par port voisin (marchandise demandée par la destination, tonnage, taux de fret)
  function offersFor(seed, day, portId) {
    const port = PORT[portId];
    if (!port) return [];
    const out = [];
    const nbs = WORLD.neighbors(portId);
    for (let i = 0; i < nbs.length; i++) {
      const to = nbs[i], dest = PORT[to], r = WORLD.routeBetween(portId, to);
      const h = hashStr(seed + ':' + day + ':' + portId + '>' + to);
      // ce que ce port exporte et que l'autre achète ; vers une zone en crise, l'armée affrète aussi
      const sold = port.produces.filter(function (x) { return dest.demands.indexOf(x) >= 0; }), pool = sold.length ? sold : port.produces;
      const risk = MONDE.risksOf(seed, day, portId, to)[0], army = risk && risk.kind === 'guerre' && risk.t >= 60 && MONDE.rnd(seed + ':armee:' + day + ':' + portId + to) < 0.35;
      const gid = army ? 'armes' : pool[h % pool.length], g = GOOD[gid];
      const k = i === 0 ? ((h >>> 7) % 3) : (Math.floor(h / 7) % 12);          // le 1er voisin propose toujours une petite cargaison (40..160 t)
      const qty = 40 + 60 * k;                                               // 40..700 t
      const nm = milesOf(r.line), rush = rushFor(seed + ':' + day + ':' + portId + '>' + to, qty, nm);
      const rate = Math.max(3, Math.round((rush ? rush.bonus : 1) * MONDE.freightBonus(seed, day, portId, to) * (g.base * 0.3 + nm / (KNOTS * 24) * FREIGHT_DAY) * (0.85 + 0.3 * ((h >>> 3) % 100) / 100)));
      out.push({ id: portId + '>' + to, good: gid, to: to, qty: qty, rate: rate, total: qty * rate, danger: !!g.danger, limit: rush ? rush.limit : 0, nm: nm });
    }
    return out;
  }

  // Passagers payants (années 80 : un cargo en prend douze au plus, au-delà il lui faudrait un permis de navire à passagers).
  // Cabines, billets et profils sont à nous.
  const CABINS = { caboteur: 2, cargo: 8, grand: 12, conteneur: 4 };
  const PAX = {
    routard: { nom: M('routards'), fare: 0.6, min: 1, spread: 3 },
    famille: { nom: M('famille d\'émigrants'), fare: 0.85, min: 3, spread: 4 },
    affaires: { nom: M('hommes d\'affaires pressés'), fare: 1.8, min: 1, spread: 2 },
  };
  function paxOffersFor(seed, day, portId) {
    if (!PORT[portId]) return [];
    const out = [];
    for (const to of WORLD.neighbors(portId)) {
      const h = hashStr(seed + ':pax:' + day + ':' + portId + '>' + to);
      if (h % 100 >= 45) continue;
      const kind = ['routard', 'famille', 'affaires'][(h >>> 7) % 3], k = PAX[kind], n = k.min + (h >>> 11) % k.spread;
      const nm = milesOf(WORLD.routeBetween(portId, to).line), each = Math.round((100 + 0.25 * nm) * k.fare);
      // les gens pressés attendent d'arriver au rythme d'un navire ordinaire, avec peu de marge
      out.push({ id: 'pax:' + portId + '>' + to + ':' + day, kind: kind, to: to, n: n, each: each, fare: n * each, limit: kind === 'affaires' ? nm / (KNOTS * 24) * 1.15 + 0.25 : 0, nm: nm });
    }
    return out;
  }
  const paxAboard = function (s) { return (s.pax || []).reduce(function (a, x) { return a + x.n; }, 0); };

  // fret au temps du jour : un contrat par port, payé par tonne et par jour de mer (les jours à quai ne sont pas payés)
  function timeOffersFor(seed, day, portId) {
    if (!PORT[portId]) return null;
    const h = hashStr(seed + ':time:' + day + ':' + portId);
    if ((h % 100) < 22) return null;                 // pas d'offre au temps certains jours
    const days = 10 + (h >>> 3) % 21;                // 10..30 jours
    const rate = 3 + (h >>> 7) % 3;                  // 3..5 pièces par tonne et par jour
    return { id: 'time:' + portId + ':' + day, port: portId, days: days, rate: rate };
  }

  // marché du jour : une offre de navire par modèle, avec état (40..100 %) et prix selon l'état
  function marketFor(seed, day) {
    return SHIPS.map(function (s) {
      const cond = 40 + (hashStr(seed + ':' + day + ':' + s.id) % 61);
      const price = Math.round(s.price * (0.55 + 0.45 * cond / 100));
      return { key: s.id, id: s.id, name: s.name, cap: s.cap, speed: s.speed, cond: cond, neuf: cond >= 97, price: price, priceNew: s.price, fuelCap: s.fuelCap, conso: s.conso };
    });
  }

  // ---------- météo et incidents en mer (déterministes : identiques au serveur et au client)
  function routeKey(a, b) { return a < b ? a + '>' + b : b + '>' + a; }
  // force du vent (Beaufort 0..11) sur une route pour un jour donné
  function weatherFor(seed, day, a, b) {
    const v = (hashStr(seed + ':meteo:' + day + ':' + routeKey(a, b)) >>> 3) % 100;
    if (v < 20) return v % 3;             // 0..2 calme
    if (v < 52) return 3 + (v % 3);       // 3..5 modéré
    if (v < 82) return 6 + (v % 2);       // 6..7 frais
    if (v < 95) return 8 + (v % 2);       // 8..9 coup de vent
    return 10 + (v % 2);                  // 10..11 tempête
  }
  // temps au port : la force médiane du jour sur les routes qui en partent
  function portWeather(seed, day, port) {
    const f = WORLD.neighbors(port).map(function (q) { return weatherFor(seed, day, port, q.id || q); }).sort(function (a, b) { return a - b; });
    return f.length ? f[f.length >> 1] : 3;
  }
  // plan de voyage : jours de mer, météo, incident, carburant nécessaire
  // knots : vitesse voulue, ramenée à ce que le navire sait faire ; absente, c'est la croisière
  function planTrip(seed, pid, uid, no, day, from, to, speed, conso, knots) {
    const r = WORLD.routeBetween(from, to);
    if (!r) return null;
    const rg = speedRange(speed), kn = knots == null ? rg.cruise : Math.max(rg.min, Math.min(rg.max, Math.round(Number(knots)) || 0));
    const x = kn / (KNOTS * speed);
    // temps réel : milles ÷ nœuds = heures. La tempête du jour du départ se voit à la météo, pas ici.
    const nm = milesOf(r.line), bft = weatherFor(seed, day, from, to), base = nm / kn / 24;
    const h = DAILY.hash(seed + ':event:' + pid + ':' + uid + ':' + no);   // bien brassé : sinon un joueur voit un naufragé à chaque voyage, ou jamais
    const v = (h >>> 5) % 100;
    let event = null;
    if (v >= 15 && v < 30) event = 'naufrage';   // le reste (pannes, cargaison, zones à risque) se joue en route : voir aleas.js
    const mile = conso / (KNOTS * speed * 24), need = Math.ceil(nm * mile * burnOf(x));   // la soute se calcule sur la route : elle ne trahit pas un incident à venir
    let detail = null;
    if (event === 'naufrage') detail = { reward: 300 + (h % 6) * 100 };
    return { days: base, base: base, bft: bft, storm: bft >= 8, event: event, detail: detail, need: need, nm: nm, knots: kn, x: x, min: rg.min, max: rg.max, mile: mile };
  }
  const GALE_AVG = 0.37;   // gros temps moyen d'un jour de mer (forces 8 à 11 de weatherFor)
  // Chances que la coque s'ouvre pendant la traversée, pour un navire parti sous 45 % d'état
  function breachRisk(cond, bft, x, days) {
    const n = 24, storm = hullPerDay(bft, x); let h = 0;   // l'état baisse en route : le risque se cumule tranche par tranche
    for (let i = 0; i < n; i++) {   // météo du jour pour le premier jour, moyenne ensuite
      const d = (i + 0.5) / n * days, today = d < 1, wear = today ? storm * d : storm + hullExpected(d - 1, x);
      const r = ALEAS.hazards({ cond: Math.max(25, cond - wear), x: x, bft: today ? bft : 0, e: 0.5 }).naufrage || 0;
      h += r * (today ? 1 : 0.75 * (1 + 2 * GALE_AVG)) * days / n;   // 0,75 : un seul ennui par jour, les autres prennent parfois la place
    }
    return 1 - Math.exp(-h);
  }
  // Changer de vitesse en mer : le navire garde sa position, le reste de la route se fait à la nouvelle vitesse.
  // fuel : carburant à ajouter (négatif : rendu à la soute).
  function respeed(tr, now, dayMs, knots) {
    const pl = tr && tr.plan;
    if (!pl || !pl.mile || tr.enter || now >= tr.t1) return null;
    const kn = Math.max(pl.min, Math.min(pl.max, Math.round(Number(knots)) || 0)), x = pl.x * kn / pl.knots;
    const e = Math.max(0, (now - tr.t0) / (tr.t1 - tr.t0)), left = (tr.t1 - now) * pl.knots / kn, span = left / (1 - e);
    return { knots: kn, x: x, e: e, t0: now - e * span, t1: now + left, fuel: Math.ceil((1 - e) * pl.nm * pl.mile * (burnOf(x) - burnOf(pl.x)) - 1e-9) };
  }
  // retard en route : l'arrivée recule, le navire reste où il est
  function slip(tr, now, ms) {
    const e = Math.max(0, Math.min(1, (now - tr.t0) / (tr.t1 - tr.t0))), left = tr.t1 - now + ms;
    if (e >= 1) return;
    tr.t0 = now - e * left / (1 - e); tr.t1 = now + left;
  }
  // Ce qu'un voyage rapporte vraiment : fret moins carburant (au prix du port), frais du navire et usure moyenne.
  // net : manœuvres réussies à la barre ; netTugs : toutes confiées aux remorqueurs. Les incidents ne sont pas prévus.
  function estimate(seed, day, s, from, to, o) {
    const md = shipModel(s), pl = planTrip(seed, '', '', 0, day, from, to, shipSpeed(s), md.conso, o.knots);
    if (!pl) return null;
    const line = WORLD.routeBetween(from, to).line, tugs = TUG_FEE * (icyPts(line) || shoalPts(line) ? 3 : 2);
    const wearPct = ARRIVE_WEAR + hullExpected(pl.base, pl.x) + (o.danger ? 3.5 : 0);
    const fuel = pl.need * fuelPriceFor(from, seed, day), opex = Math.round((o.opex || 0) * Math.max(1, pl.base + (o.quay || 0))), wear = Math.round(md.price * wearPct / 100 * REPAIR);
    const late = o.limit ? Math.max(0, pl.base - o.limit) : 0, pay = Math.round((o.freight || 0) * (1 - lateCut(late))), net = pay - fuel - opex - wear;
    return { late: late, pay: pay, days: pl.base, knots: pl.knots, bft: pl.bft, need: pl.need, fuel: fuel, opex: opex, wear: wear, wearPct: wearPct, tugs: tugs, net: net, netTugs: net - tugs };
  }
  // carburant qu'il faut encore pour arriver, et contenu réel de la soute (s.fuel ne compte que ce qui restera à l'arrivée)
  function burnLeft(tr, now) { const pl = tr.plan; return pl && pl.mile ? (1 - progress(tr, now)) * pl.nm * pl.mile * burnOf(pl.x) : 0; }
  function tankOf(s, now) { return s.trip && !s.trip.enter ? Math.max(0, s.fuel + burnLeft(s.trip, now)) : Math.max(0, s.fuel); }
  // avancement ; un navire arrêté par une avarie n'avance plus
  function progress(tr, now) { const at = tr.ev && tr.ev.stop ? Math.min(now, tr.ev.at) : now; return Math.max(0, Math.min(1, (at - tr.t0) / (tr.t1 - tr.t0))); }
  // arrivée si l'on prend ce choix maintenant, sans coup dur de plus : les heures perdues, et la route finie au ralenti
  function arrivalAfter(tr, opt, now, dayMs) {
    const pl = tr.plan, ev = tr.ev, t1 = tr.t1 + (ev && ev.stop ? Math.max(0, now - ev.at) : 0) + opt.h * dayMs / 24;
    if (!opt.limp || tr.enter) return t1;
    const max = Math.max(1, Math.floor(pl.knots / pl.x * opt.limp));
    return pl.knots > max ? now + (t1 - now) * pl.knots / max : t1;
  }
  function bftName(b) { return BFT[Math.max(0, Math.min(11, b | 0))]; }
  // la route passe-t-elle par les glaces ? (latitude la plus haute de la route)
  function icyPts(pts) {
    if (!pts || !pts.length) return false;
    let ymin = Infinity;
    for (let i = 0; i < pts.length; i++) if (pts[i][1] < ymin) ymin = pts[i][1];
    return WORLD.LAT0 - ymin / WORLD.H * (WORLD.LAT0 - WORLD.LAT1) >= ICE_LAT;
  }
  // la route traverse-t-elle des hauts-fonds ? (nom de la mer peu profonde, ou null)
  function shoalPts(pts) {
    if (!pts || !pts.length) return null;
    for (let i = 0; i < pts.length; i++) {
      const lon = WORLD.LON0 + pts[i][0] / WORLD.W * (WORLD.LON1 - WORLD.LON0), lat = WORLD.LAT0 - pts[i][1] / WORLD.H * (WORLD.LAT0 - WORLD.LAT1);
      for (let k = 0; k < SHOALS.length; k++) { const z = SHOALS[k]; if (lon >= z[1] && lon <= z[2] && lat >= z[3] && lat <= z[4]) return z[0]; }
    }
    return null;
  }

  function roundPts(pts) { return pts.map(function (q) { return [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]; }); }

  class Game {
    constructor(opts) {
      opts = opts || {};
      this.dayMs = opts.dayMs || 86400000;
      this.seed = opts.seed != null ? opts.seed : Math.floor(Math.random() * 1e9);
      this.epoch = opts.epoch != null ? opts.epoch : (opts.now || Date.now());
      this.day = 1;
      this.diff = DIFFS[opts.diff] ? opts.diff : 'expert';
      this.minutes = Number(opts.minutes) > 0 ? Number(opts.minutes) : 0;
      // capital de départ : 30 000 pièces par défaut, surchargeable pour un salon (env CAPITAL)
      this.capital = Number(opts.capital) > 0 ? Math.round(Number(opts.capital)) : START.money;
      // l'échéance court à partir de l'ouverture du salon (et non de l'epoch, qui peut être minuit)
      this.endAt = this.minutes ? (opts.now != null ? opts.now : this.epoch) + this.minutes * 60000 : 0;
      this.over = false;
      this.players = {};
      this.order = [];
      this.log = [];
      this.logSeq = 0;
      this.rev = 1;
      this.quick = !!opts.quick;   // essais : manutention instantanée
      this.calm = !!opts.calm;   // essais : mer sans imprévu
    }

    static fromJSON(o, now) {
      const g = new Game({ now: now, epoch: o.epoch, dayMs: o.dayMs });
      Object.assign(g, o);
      const t = now || Date.now();
      g.day = g.dayOf(t);
      if (!DIFFS[g.diff]) g.diff = 'expert';
      g.minutes = Number(g.minutes) > 0 ? Number(g.minutes) : 0;
      g.endAt = g.minutes ? (g.endAt || (g.epoch + g.minutes * 60000)) : 0;
      g.over = !!g.over;
      if (!(g.capital > 0)) g.capital = START.money;
      // sauvegardes antérieures : on complète les champs manquants et on passe les navires en flotte
      for (let i = 0; i < g.order.length; i++) {
        const p = g.players[g.order[i]];
        finOf(p);
        if (p.debt == null) p.debt = 0;
        if (!p.home) p.home = p.port || START.port;
        if (p.lastOffice == null) p.lastOffice = t;
        // fortune : [jour, actifs nets] au début de chaque jour ; un ancien salon ne connaît que la mise de départ
        if (!p.hist) p.hist = p.joined ? [[g.dayOf(p.joined), g.capital]] : [];
        if (!p.visited) p.visited = {};
        if (p.lastPort === undefined) p.lastPort = null;
        if (!p.mastered) p.mastered = {};
        if (!p.ships) {
          p.ships = [];
          if (p.ship) {
            const md = SHIP[p.ship.id] || SHIPS[0];
            p.ships.push({
              uid: 's1', id: md.id, name: md.name, cond: p.ship.cond, fuel: p.ship.fuel,
              port: p.trip ? null : p.port, trip: p.trip || null, contract: p.contract || null,
              time: null, laidUp: false, lastActionDay: p.lastActionDay || 0, trips: p.stats ? (p.stats.trips || 0) : 0,
            });
            p.nextUid = 2;
          } else { p.nextUid = 1; }
          p.active = 0;
        }
        p.ships.forEach(function (s) { if (!s.nom) s.nom = g.baptize(s.uid + p.id); });
        if (p.active == null) p.active = 0;
        if (p.nextUid == null) p.nextUid = p.ships.length + 1;
        delete p.ship; delete p.trip; delete p.contract;
      }
      return g;
    }

    toJSON() {
      const players = {};
      for (const id in this.players) {
        const p = this.players[id];
        const c = Object.assign({}, p);
        delete c.ship; delete c.trip; delete c.contract;   // ces champs sont désormais dans p.ships
        players[id] = c;
      }
      return {
        seed: this.seed, epoch: this.epoch, day: this.day, dayMs: this.dayMs,
        diff: this.diff, minutes: this.minutes, endAt: this.endAt, over: this.over, capital: this.capital,
        players: players, order: this.order, log: this.log, logSeq: this.logSeq, won: this.won || null,
      };
    }

    dayOf(now) { return Math.floor((now - this.epoch) / this.dayMs) + 1; }
    // Combien de temps le navire attend son capitaine devant le port : une journée de jeu
    // (un jour = 24 h : personne n'est devant son téléphone à la minute de l'arrivée).
    graceMs() { return Math.max(60 * 1000, Math.min(ENTER_GRACE, this.dayMs)); }
    diffNow() { return DIFFS[this.diff] || DIFFS.expert; }

    addLog(kind, who, text) {
      this.log.push({ id: ++this.logSeq, day: this.day, kind: kind, who: who ? who.name : null, color: who ? who.color : null, text: text });
      if (this.log.length > LOG_MAX) this.log.splice(0, this.log.length - LOG_MAX);
    }

    byToken(token) {
      if (!token) return null;
      for (let i = 0; i < this.order.length; i++) { const p = this.players[this.order[i]]; if (p.token === token) return p; }
      return null;
    }

    // navire actif d'un joueur / port où il se trouve (null en mer)
    shipOf(p, i) {
      if (!p.ships || !p.ships.length) return null;
      let k = i == null ? (p.active || 0) : i;
      if (!(k >= 0 && k < p.ships.length)) k = 0;
      return p.ships[k];
    }
    portOf(p) { const s = this.shipOf(p); return s ? (s.trip ? null : s.port) : (p.port || null); }
    fleetValue(p) { let v = 0; for (let i = 0; i < p.ships.length; i++) v += shipValue(p.ships[i]); return v; }
    // débite la caisse puis passe en découvert bancaire (dette) si nécessaire
    charge(p, amount, kind) {
      if (!(amount > 0)) return 0;
      const paid = Math.min(p.money, amount);
      p.money -= paid;
      const rest = amount - paid;
      if (rest > 0) p.debt += rest;
      const f = finOf(p);
      if (kind && f[kind] != null) f[kind] += amount;
      return amount;
    }

    join(name, token, now, opts) {
      now = now || Date.now();
      opts = opts || {};
      const existing = this.byToken(token);
      if (existing) { existing.lastSeen = now; return { ok: true, id: existing.id, token: existing.token, name: existing.name, resumed: true }; }
      name = cleanName(name);
      if (!name) return fail(M('Choisis un nom de capitaine.'));
      if (this.order.length >= MAX_PLAYERS) return fail(M('Ce salon est complet (12 capitaines).'));
      const taken = {};
      this.order.forEach(function (id) { taken[this.players[id].name.toLowerCase()] = true; }, this);
      if (taken[name.toLowerCase()]) { let n = 2; while (taken[(name + ' ' + n).toLowerCase()]) n++; name = (name.slice(0, 10) + ' ' + n).replace(/ $/, ''); }
      const used = {};
      this.order.forEach(function (id) { used[this.players[id].color] = true; }, this);
      const color = COLORS.filter(function (c) { return !used[c]; })[0] || COLORS[this.order.length % COLORS.length];
      const company = cleanCompany(opts.company) || (name + ' & Cie').slice(0, 22);
      const home = opts.home && PORT[opts.home] ? opts.home : START.port;
      const p = {
        id: randHex(4), token: randHex(16), name: name, company: company, color: color,
        money: this.capital, port: home, debt: 0, home: home,
        ships: [], active: 0, nextUid: 1, mastered: {},
        visited: {}, lastOffice: now, lastPort: null, unseenTheft: 0, fin: newFin(),
        hist: [[this.dayOf(now), this.capital]],
        emote: null, lastSeen: now, joined: now, stats: { profit: 0, trips: 0, ports: 1 },
      };
      p.visited[home] = 1;
      this.players[p.id] = p;
      this.order.push(p.id);
      this.addLog('join', p, p.name + M(' fonde ') + p.company + M(' à ') + PORT[p.port].name + M(' (port d\'attache) avec ') + this.capital + M(' pièces. Reste à acheter un navire.'));
      this.rev++;
      return { ok: true, id: p.id, token: p.token, resumed: false };
    }

    act(pid, type, data, now) {
      now = now || Date.now();
      const p = this.players[pid];
      if (!p) return fail(M('Joueur inconnu.'));
      if (type === 'history') return { ok: true, read: true, hist: p.hist };   // simple lecture
      data = data || {};
      if (this.over && type !== 'keepgoing' && type !== 'say' && type !== 'emote') {
        return fail(M('La partie est terminée : consulte le classement final ou continue la partie.'));
      }
      for (let i = 0; i < p.ships.length; i++) this.quayWork(p, p.ships[i], now);
      let out;
      switch (type) {
        case 'charter': out = this.charter(p, data.offer, now); break;
        case 'time': out = this.charterTime(p, data.offer, now); break;
        case 'sail': out = this.sail(p, data.to, now, data.knots, !!data.cover); break;
        case 'smuggle': out = this.smuggle(p, data.offer, now); break;
        case 'book': out = this.book(p, data.offer); break;
        case 'alea': out = this.alea(p, data.choice, now); break;
        case 'speed': out = this.setSpeed(p, data.knots, now); break;
        case 'advance': out = this.advance(p, now); break;
        case 'refuel': out = this.refuel(p, data.qty, now); break;
        case 'buyship': out = this.buyShip(p, data.ship, now); break;
        case 'rename': out = this.rename(p, data.uid, data.name); break;
        case 'sellship': out = this.sellShip(p, data.uid, now); break;
        case 'repair': out = this.repair(p, data.target, now); break;
        case 'layup': out = this.layup(p, !!data.on, now); break;
        case 'selectship': out = this.selectShip(p, data.i, now); break;
        case 'office': out = this.office(p, now); break;
        case 'loan': out = this.loan(p, data.amount, now); break;
        case 'repay': out = this.repay(p, data.amount, now); break;
        case 'agent': out = this.agent(p, data.uid, !!data.on); break;
        case 'wages': out = this.wages(p, data.uid, data.level); break;
        case 'bust': out = this.bust(p, now); break;
        case 'homeport': out = this.homeport(p, data.port, now); break;
        case 'pilot': out = this.pilot(p, !!data.ok, now, data.mode === 'out' ? 'out' : 'in', data); break;
        case 'rescue': out = this.rescue(p, !!data.ok, now, data); break;
        case 'ice': out = this.ice(p, data, now); break;
        case 'shoal': out = this.shoal(p, data, now); break;
        case 'keepgoing': out = this.keepGoing(p, now); break;
        case 'emote': out = this.emote(p, data.k, now); break;
        case 'daily': out = this.dailyChoice(p, data.key, data.choice === 'yes', now); break;
        case 'say': out = this.say(p, data.text, now); break;
        default: out = fail(M('Action inconnue.'));
      }
      p.lastSeen = now;
      if (out.ok) {
        this.rev++;
        const acted = SHIP_ORDERS.indexOf(type) >= 0 && this.shipOf(p);
        if (acted) acted.actAt = now;
      }
      return out;
    }

    offers(portId, day) { return offersFor(this.seed, day || this.day, portId); }
    timeOffer(portId, day) { return timeOffersFor(this.seed, day || this.day, portId); }

    charter(p, offerId, now) {
      const s = this.shipOf(p);
      if (!s) return fail(M('Achète d\'abord un navire.'));
      if (s.laidUp) return fail(M('Navire au repos : remets-le en service avant de choisir une cargaison.'));
      if (s.trip) return fail(M('En mer, tu ne peux pas choisir de cargaison.'));
      if (s.time) return fail(M('Navire loué : termine la location avant de prendre une cargaison.'));
      let o = null;
      const offers = this.offers(s.port);
      for (let i = 0; i < offers.length; i++) if (offers[i].id === offerId) o = offers[i];
      if (!o) return fail(M('Cette cargaison n\'est plus proposée.'));
      if (o.qty > shipCap(s)) return fail(M('Trop lourd pour ta cale : ') + o.qty + M(' t à charger pour ') + shipCap(s) + M(' t de capacité.'));
      const old = s.contract;
      if (old && old.good === o.good && old.to === o.to && old.qty === o.qty) return fail(M('Cette cargaison est déjà à toi.'));
      const adv = s.contract && s.contract.advance || 0;   // une avance déjà reçue suit le nouveau contrat
      s.contract = { good: o.good, to: o.to, qty: o.qty, rate: o.rate, total: o.total, danger: !!GOOD[o.good].danger };
      // la cale se remplit dès que le quai est libre. Le délai court au départ, ou au plus tard 24 h après le chargement (staries)
      const t0 = Math.max(now, s.unload ? s.unload.until : 0, s.yard ? s.yard.until : 0, s.bunker ? s.bunker.until : 0), hrs = this.quayTime(s, o.good, o.qty);
      s.ready = null; s.load = hrs > 0 ? { t0: t0, until: t0 + hrs } : null;
      // un navire retenu par la fièvre n'y peut rien : les staries attendent la levée de la quarantaine
      const free = s.quarantine ? this.epoch + (s.quarantine.until - 1) * this.dayMs : 0;
      if (o.limit) { s.contract.limit = o.limit; s.contract.due = Math.max(t0 + hrs, free) + Math.round((o.limit + (this.quick ? 0 : LAY_DAYS)) * this.dayMs); }
      if (adv) s.contract.advance = adv;
      this.addLog('charter', p, who(p, s) + M(' prend ') + o.qty + M(' t ') + ofGood(o.good) + M(' pour ') + PORT[o.to].name + M(' : payé ') + o.total + M(' pièces') + (o.limit ? M(', à livrer en ') + fmtDays(o.limit) : '') + '.' + (s.load ? M(' Chargement : ') + fmtDays(hrs / this.dayMs) + (s.unload ? M(', après le déchargement') : '') + '.' : '') + (GOOD[o.good].danger ? M(' Marchandise dangereuse.') : ''));
      return { ok: true, total: o.total };
    }

    quayTime(s, good, qty) { return this.quick ? 0 : Math.round(quayHours(shipModel(s).id, good, qty) / 24 * this.dayMs); }
    // chantier et soute : le travail se met à la suite de ce qui est déjà commandé ; rend false s'il est fait sur-le-champ
    queue(s, slot, hours, now, more) {
      if (this.quick) return false;
      const ms = Math.round(hours / 24 * this.dayMs), job = s[slot];
      if (job) {   // le travail s'allonge : ce qui était prévu après lui recule d'autant
        for (const k of ['load', 'yard', 'bunker']) if (k !== slot && s[k] && s[k].t0 >= job.until) { s[k].t0 += ms; s[k].until += ms; }
        job.until += ms; Object.assign(job, more); return true;
      }
      const t0 = Math.max(now, quayUntil(s));
      s[slot] = Object.assign({ t0: t0, until: t0 + ms }, more); s.ready = null;
      return true;
    }
    refit(p, s, cond) {
      s.cond = Math.max(s.cond, cond);
      if (s.rats) { s.rats = null; this.addLog('rats', p, who(p, s) + M(' : la réparation a chassé les rats de la cale.')); }
    }
    // le travail des dockers : à l'heure dite, le fret débarqué est payé et la cale est pleine
    quayWork(p, s, now) {
      if (s.yard && now >= s.yard.until) { const y = s.yard; s.yard = null; s.ready = y.until; this.refit(p, s, y.cond); this.rev++; }
      if (s.bunker && now >= s.bunker.until) { const f = s.bunker; s.bunker = null; s.ready = f.until; s.fuel = Math.min(shipModel(s).fuelCap, s.fuel + f.qty); this.rev++; }
      if (s.unload && now >= s.unload.until) { const u = s.unload; s.unload = null; s.ready = u.until; this.landed(p, s, u); this.rev++; }
      if (s.load && now >= s.load.until) {
        s.ready = s.load.until; s.load = null; this.rev++;
        if (s.contract) this.addLog('charter', p, who(p, s) + M(' a fini de charger ') + s.contract.qty + M(' t ') + ofGood(s.contract.good) + M(' à ') + PORT[s.port].name + M(' : prêt à partir pour ') + PORT[s.contract.to].name + '.');
      }
    }
    // manuel : « After unloading his cargo, the captain is credited with the agreed amount »
    landed(p, s, u) {
      const f = finOf(p), c = u.cargo, total = u.total; let kept = '';
      p.money += total; p.stats.profit += total; f.freight += total;
      if (c.advance) { const back = Math.min(c.advance, p.money); p.money -= back; f.repay += back; if (c.advance > back) p.debt = (p.debt || 0) + c.advance - back; kept = M(' Avance remboursée : ') + c.advance + M(' pièces.'); }
      if (c.agent) kept += M(' Part de l\'agent : ') + Math.round(total * AGENT.fee) + M(' pièces.');
      this.addLog('unload', p, who(p, s) + M(' débarque ') + c.qty + M(' t ') + ofGood(c.good) + M(' à ') + PORT[s.port].name + ' : +' + total + M(' pièces.') + kept);
      if (c.agent) this.charge(p, Math.round(total * AGENT.fee), 'agent');
      const race = this.race();
      if (race.port === s.port && !race.winner) {
        this.won = { week: race.week, name: p.name, color: p.color };
        p.money += race.prize; p.stats.profit += race.prize; f.race += race.prize;
        this.addLog('goal', p, p.name + M(' remporte la grande affaire à ') + PORT[s.port].name + ' : +' + race.prize + M(' pièces.'));
      }
    }

    charterTime(p, offerId, now) {
      const s = this.shipOf(p);
      if (!s) return fail(M('Achète d\'abord un navire.'));
      if (s.laidUp) return fail(M('Navire au repos : remets-le en service avant de choisir une cargaison.'));
      if (s.trip) return fail(M('En mer, tu ne peux pas choisir de cargaison.'));
      if (s.contract) return fail(M('Une cargaison est à bord : livre-la avant de louer le navire.'));
      if (s.time) return fail(M('Ce navire est déjà loué.'));
      const o = this.timeOffer(s.port);
      if (!o || o.id !== offerId) return fail(M('Cette offre de location n\'est plus valable.'));
      s.time = { rate: o.rate, days: o.days, left: o.days, paid: 0 };
      this.addLog('charter', p, who(p, s) + M(' est loué à un client à ') + PORT[s.port].name + ' : ' + o.rate + M(' pièces par tonne et par jour pendant ') + o.days + M(' jours (') + fmtDays(o.days) + M('). Seuls les jours en mer sont payés.'));
      return { ok: true };
    }

    // Le départ est-il possible ? Renvoie le motif du refus, ou null si tout va bien.
    // Partagé par l'appareillage et par la manœuvre de sortie : on ne fait jamais payer
    // les remorqueurs pour une sortie qui n'aura pas lieu (revue M1).
    sailCheck(p, s, to, now, knots) {
      if (!s) return M('Achète d\'abord un navire.');
      if (s.laidUp) return M('Navire au repos : remets-le d\'abord en service.');
      if (s.trip) return M('Tu es déjà en mer.');
      const day = this.dayOf(now);
      if (s.quarantine && s.quarantine.until > day) return M('Le navire est en quarantaine (fièvre) jusqu\'au jour ') + s.quarantine.until + M(' : il ne peut pas partir.');
      if (s.yard && now < s.yard.until) return M('En réparation : encore ') + fmtDays((s.yard.until - now) / this.dayMs) + '.';
      if (s.bunker && now < s.bunker.until) return M('Plein en cours : encore ') + fmtDays((s.bunker.until - now) / this.dayMs) + '.';
      if (s.unload && now < s.unload.until) return M('Déchargement en cours : encore ') + fmtDays((s.unload.until - now) / this.dayMs) + '.';
      if (s.load && now < s.load.until && !(to && s.contract && s.contract.to !== to)) return M('Chargement en cours : encore ') + fmtDays((s.load.until - now) / this.dayMs) + '.';
      if (to != null) {   // null : simple contrôle avant la manœuvre de sortie
        const r = WORLD.routeBetween(s.port, to);
        if (!r) return M('Aucune route directe vers ce port.');
        const md = shipModel(s);
        const plan = planTrip(this.seed, p.id, s.uid, s.trips || 0, day, s.port, to, shipSpeed(s), md.conso, knots);
        if (!plan) return M('Aucune route directe vers ce port.');
        if (s.fuel < plan.need) return M('Pas assez de carburant : il faut ') + plan.need + M(' unités pour ce voyage (il reste ') + Math.floor(s.fuel) + M('). Fais le plein.');
      }
      return null;
    }

    // Les remorqueurs ont sorti le navire du port, mais l'appareillage est finalement impossible :
    // on rembourse, pour ne pas perdre les pièces d'une sortie qui n'a pas eu lieu (revue M1).
    refundOutTug(p, s, now) {
      if (!s || !s.outTug) return 0;
      const fee = s.outTug.fee, day = s.outTug.day;
      s.outTug = null;
      if (day !== this.dayOf(now)) return 0;
      p.money += fee;
      const f = finOf(p);
      if (f.tugs != null) f.tugs = Math.max(0, f.tugs - fee);
      this.addLog('tugs', p, p.name + M(' est remboursé des ') + fee + M(' pièces des remorqueurs : le départ était finalement impossible.'));
      return fee;
    }

    sail(p, to, now, knots, cover) {
      const s = this.shipOf(p);
      const chk = this.sailCheck(p, s, to == null ? '' : String(to), now, knots);
      if (chk) { this.refundOutTug(p, s, now); return fail(chk); }
      const day = this.dayOf(now);
      const r = WORLD.routeBetween(s.port, to);
      const md = shipModel(s);
      const plan = planTrip(this.seed, p.id, s.uid, s.trips || 0, day, s.port, to, shipSpeed(s), md.conso, knots);
      let cargo = null;
      if (s.contract && s.contract.to === to) { cargo = s.contract; if (cargo.limit) cargo.due = Math.min(cargo.due, now + Math.round(cargo.limit * this.dayMs)); }
      else if (s.contract) { this.addLog('charter', p, p.name + M(' part sans sa cargaison : le contrat pour ') + PORT[s.contract.to].name + M(' est abandonné.')); this.dropContract(p, s); }
      s.fuel -= plan.need;
      const prem = cover ? MONDE.warPremium(this.seed, day, s.port, to, shipValue(s)) : 0;
      if (prem > 0) this.charge(p, prem, 'spend');
      this.keepExtras(p, s, to);
      this.keepPax(p, s, to, now);
      const days = plan.days;
      const icy = icyPts(r.line), zone = icy ? null : shoalPts(r.line);
      const seedOf = (kind) => hashStr(this.seed + ':champ:' + kind + ':' + s.uid + ':' + (s.trips || 0)) >>> 0;
      s.trip = { from: s.port, to: to, t0: now, t1: now + Math.round(days * this.dayMs), pts: roundPts(r.line), days: days, plan: plan, told: false, seen: now, wear: 0, ice: icy ? { done: false, hits: 0, seed: seedOf('ice') } : null, shoal: zone ? { done: false, hits: 0, zone: zone, seed: seedOf('shoal') } : null };
      s.trip.at = s.trip.clock = now; s.trip.cond0 = s.cond; s.trip.cover = prem > 0; s.trip.no = s.trips || 0;
      s.trip.zones = MONDE.crossed(s.port, to).map(function (z) { return { id: z.id, e0: z.e0, e1: z.e1 }; });
      this.stormSlip(s.trip, now, plan.bft);
      s.trips = (s.trips || 0) + 1;
      s.port = null;
      s.lastActionDay = day; s.actAt = now; s.ready = null;
      this.addLog('sail', p, who(p, s) + M(' met le cap sur ') + PORT[to].name + M(' à §vitesse') + plan.knots + M(' nœuds (') + fmtDays(days) + ')' + (cargo ? M(' avec ') + cargo.qty + M(' t ') + ofGood(cargo.good) : M(' à vide')) + '.' +
        (plan.storm ? M(' Météo : force ') + plan.bft + ' (' + bftName(plan.bft) + M('), la coque va souffrir.') : M(' Météo : force ') + plan.bft + ' (' + bftName(plan.bft) + ').'));
      return { ok: true, days: days, fuel: plan.need };
    }

    // Journal de mer : ce que la mer a coûté depuis le dernier relevé, jour par jour, avec la météo de chaque jour.
    // L'usure s'accumule en dixièmes et passe sur la coque par points entiers ; le gros temps brûle aussi du carburant.
    seaLog(s, now) {
      const tr = s.trip, pl = tr && tr.plan;
      if (!pl || !pl.mile || tr.enter) return;
      if (tr.seen == null) tr.seen = tr.t0;
      while (tr.seen < now && tr.seen < tr.t1) {
        const d = this.dayOf(tr.seen), end = Math.min(now, tr.t1, this.epoch + d * this.dayMs), days = (end - tr.seen) / this.dayMs, b = weatherFor(this.seed, d, tr.from, tr.to);
        tr.wear = (tr.wear || 0) + days * hullPerDay(b, pl.x) * (moraleOf(s) >= MORALE_GOOD ? 0.8 : 1);
        if (b >= 8) s.fuel -= days * shipModel(s).conso * burnOf(pl.x) * pl.x * 0.12 * (b - 7);   // sous zéro : il en manquera avant le port
        tr.seen = end;
        if (end === this.epoch + d * this.dayMs && end < tr.t1) { pl.bft = weatherFor(this.seed, d + 1, tr.from, tr.to); this.stormSlip(tr, end, pl.bft); }
      }
      const n = Math.floor(tr.wear || 0);
      if (n > 0) { tr.wear -= n; if (s.cond > 25) s.cond = Math.max(25, s.cond - n); }
    }
    // tempête : jusqu'à la fin du jour, le navire ne fait que les deux tiers de sa route
    stormSlip(tr, now, bft) {
      if (bft < 10) return;
      const left = this.epoch + this.dayOf(now) * this.dayMs - now;
      if (tr.t1 - now <= left * (1 - STORM_SLIP)) slip(tr, now, (tr.t1 - now) * STORM_SLIP / (1 - STORM_SLIP)); else slip(tr, now, left * STORM_SLIP);
    }

    // ---- la mer, tranche par tranche (six heures) : relevé de la coque et du carburant, puis ce qui peut arriver
    // Le résultat ne dépend que de l'heure, pas de la fréquence des appels.
    atSea(p, s, now) {
      const tr = s.trip, pl = tr && tr.plan;
      if (!pl || !pl.mile || tr.enter) return;
      if (tr.clock == null) { tr.clock = tr.seen == null ? tr.t0 : Math.min(tr.seen, now); tr.zones = tr.zones || []; }   // voyage commencé avant cette règle
      const slot = this.dayMs / 4;
      for (let guard = 0; guard < 20000; guard++) {
        if (tr.ev) {
          if (!tr.ev.stop) this.seaLog(s, Math.min(now, tr.ev.until));   // le navire avance pendant que tu réfléchis
          if (now < tr.ev.until) return;
          this.settle(p, s, ALEAS.EV[tr.ev.id].def, tr.ev.until, true);
          if (!s.trip) return;   // il a coulé
          continue;
        }
        if (tr.clock >= tr.t1) return;
        const end = this.epoch + (Math.floor((tr.clock - this.epoch) / slot + 1e-9) + 1) * slot, span = tr.t1 - tr.t0;
        let next = Math.min(end, tr.t1), why = next === end ? 'slot' : null;
        if (!this.calm) {
          const all = pl.nm * pl.mile * burnOf(pl.x), dry = s.fuel < -0.5 ? Math.max(tr.clock, tr.t1 + s.fuel / all * span) : Infinity;
          if (dry < next) { next = dry; why = 'dry'; }
          const z = tr.zones.find(function (x) { return !x.seen; });   // annoncée douze heures avant la lisière
          const edge = z ? Math.max(tr.clock, tr.t0 + z.e0 * span - this.dayMs / 2) : Infinity;
          if (edge < next) { next = edge; why = 'zone'; }
          const sea = s.contra && !tr.customs ? Math.max(tr.clock, tr.t1 - Math.min(span * 0.15, this.dayMs / 4)) : Infinity;   // la vedette de la douane attend devant le port
          if (sea < next) { next = sea; why = 'customs'; }
        }
        if (next > now) return;
        this.seaLog(s, next);
        tr.clock = next;
        if (this.calm) continue;
        if (why === 'dry') this.raise(p, s, 'sec', next);
        else if (why === 'zone') this.nearZone(p, s, next);
        else if (why === 'customs') { tr.customs = 1; if (this.roll(s, 'douane') < TRAFIC.searchRisk(s.contra.kind, tr.to, p.heat)) this.raise(p, s, 'douane', next); }
        else if (why === 'slot') this.hazard(p, s, next);
      }
    }
    roll(s, key) { return MONDE.rnd(this.seed + ':alea:' + s.uid + ':' + s.trip.no + ':' + key); }
    nearZone(p, s, now) {
      const tr = s.trip, z = tr.zones.find(function (x) { return !x.seen; }), t = MONDE.tension(this.seed, this.dayOf(now), z.id);
      z.seen = 1;
      if (t >= MONDE.RISK_FROM) this.raise(p, s, 'zone', now, { zone: z.id, t: Math.round(t), zh: (z.e1 - z.e0) * (tr.t1 - tr.t0) / this.dayMs * 24 }, tr.t0 + z.e0 * (tr.t1 - tr.t0));
    }
    latOf(tr, e) { const q = WORLD.pointAt(tr.pts, e); return WORLD.LAT0 - q[1] / WORLD.H * (WORLD.LAT0 - WORLD.LAT1); }
    // une tranche de six heures vient de passer : que s'est-il produit ?
    hazard(p, s, now) {
      const tr = s.trip, pl = tr.plan, e = progress(tr, now), key = Math.round((now - this.epoch) / (this.dayMs / 4)), day = this.dayOf(now), c = s.contract;
      const z = tr.zones.find(function (x) { return e >= x.e0 && e <= x.e1; });
      if (z) {
        const t = MONDE.tension(this.seed, day, z.id);
        const id = ALEAS.pick(ALEAS.zoneHazards(MONDE.ZONE[z.id].kind, t, z.mult, pl.knots), 0.25, this.roll(s, key + ':z'), this.roll(s, key + ':zk'));
        if (id) return this.raise(p, s, id, now, { zone: z.id, t: Math.round(t), mine: this.roll(s, key + ':mine') < 0.4 });
      }
      if (tr.last && now - tr.last < this.dayMs) return;   // un ennui à la fois : l'équipage souffle une journée
      const id = ALEAS.pick(ALEAS.hazards({ cond: s.cond, morale: moraleOf(s), x: pl.x, bft: weatherFor(this.seed, day, tr.from, tr.to), cargo: !!c, danger: !!(c && c.danger), perish: !!(c && GOOD[c.good] && GOOD[c.good].perish), e: e,
        zone: z ? z.id : null, broke: p.money < 300, north: this.latOf(tr, e) > 40, patched: !!tr.patched, drug: !s.contra && DRUG_ROUTES.indexOf(tr.from + '>' + tr.to) >= 0,
        sick: quarantined(this.seed, this.dayOf(tr.at || tr.t0), tr.from) }), 0.25, this.roll(s, key + ':r'), this.roll(s, key + ':k'));
      if (id && !(id === 'greve' && tr.strike) && !((id === 'machine' || id === 'barre') && pl.limp)) { if (id === 'greve') tr.strike = 1; this.raise(p, s, id, now); }
    }
    raise(p, s, id, now, more, until) {
      const tr = s.trip, pl = tr.plan, d = ALEAS.EV[id], md = shipModel(s), hour = this.dayMs / 24, left = burnLeft(tr, now);
      const c = Object.assign({ u: md.price / 100, morale: moraleOf(s), cond: s.cond, x: pl.x, bft: weatherFor(this.seed, this.dayOf(now), tr.from, tr.to), cargo: !!s.contract, danger: !!(s.contract && s.contract.danger),
        fp: fuelPriceFor(tr.to, this.seed, this.dayOf(now)), contra: s.contra ? TRAFIC.KINDS[s.contra.kind].name : null, pay: s.contra ? s.contra.pay : 0, left: (tr.t1 - now) / hour, nm: (1 - progress(tr, now)) * pl.nm, kn: pl.knots, top: pl.max }, more || {});
      if (id === 'douane' && s.contra) { c.found = TRAFIC.foundRisk(s.contra.kind); c.honest = TRAFIC.honestRisk(tr.to); c.fine = TRAFIC.fineOf(s.contra); c.adv = s.contra.adv * 2; }
      if (id === 'sec') c.miss = Math.ceil(Math.max(-s.fuel + 0.1 * left, md.conso * 0.5));
      tr.ev = { id: id, at: now, until: Math.max(now + (d.wait || ALEAS.WAIT) * hour, until || 0), stop: !!d.stop, c: c };
      if (id !== 'zone') tr.last = now;
      this.rev++;
      this.addLog('event', p, who(p, s) + ' : ' + I18N.lowerFirst(d.title) + '. ' + (id === 'douane' ? M('Une vedette attendait devant le port.') : d.text(c)));   // le journal est public : il ne dit pas ce qui est caché
    }
    // applique un choix ; mate : c'est le second qui a tranché
    settle(p, s, k, now, mate) {
      const tr = s.trip, ev = tr.ev, pl = tr.plan, fx = ALEAS.resolve(ev, k, this.roll(s, 'fx:' + ev.id + ':' + ev.at));
      if (!fx) return null;
      tr.ev = null;
      if (ev.id === 'naufrage') tr.patched = true;   // la brèche colmatée tient jusqu'au port
      if (ev.stop) { const d = now - ev.at; tr.t0 += d; tr.t1 += d; tr.seen = now; }   // le navire n'a pas bougé
      else this.seaLog(s, now);
      tr.clock = Math.max(tr.clock, now); tr.last = Math.max(tr.last || 0, ev.id === 'zone' ? 0 : now);
      const md = shipModel(s), notes = [], ins = fx.war && tr.cover;
      if (fx.h > 0) { if (now < tr.t1) slip(tr, now, fx.h * this.dayMs / 24); else { const w = fx.h * this.dayMs / 24, span = Math.max(tr.t1 - tr.t0, 200 * w); tr.t1 = now + w; tr.t0 = tr.t1 - span; } }   // déjà devant le port : il y attend
      if (fx.tank) s.fuel += fx.tank;
      if (fx.fuel) s.fuel -= fx.fuel * md.conso * burnOf(pl.x);
      // un coup trop fort sur une coque déjà finie, et le navire part au fond
      if (fx.sink || (fx.hull > 0 && s.cond - fx.hull < 18)) {
        if (fx.money < 0) this.charge(p, -fx.money, 'repair');
        if (fx.rep) p.rep = (p.rep || 0) + fx.rep;
        return this.sink(p, s, now, tr, (mate ? M('sans ordre, ton second a choisi « ') + I18N.lower(fx.label) + ' ». ' : '') + fx.text, !!ins);
      }
      if (fx.hull) {
        const was = s.cond; s.cond = Math.min(100, Math.max(25, s.cond - fx.hull));
        if (ins && was > s.cond) { const back = Math.round(md.price * (was - s.cond) / 100 * REPAIR); p.money += back; finOf(p).extra += back; notes.push(M('coque −') + (was - s.cond) + M(' %, l\'assurance rembourse ') + back + M(' pièces')); }
        else if (was > s.cond) notes.push(M('coque −') + (was - s.cond) + ' %');
      }
      if (fx.cargo && s.contract) { const was = s.contract.total; s.contract.total = Math.round(was * (1 - fx.cargo / 100)); notes.push(M('paiement −') + (was - s.contract.total) + M(' pièces')); }
      if (fx.money < 0) {
        const cost = -fx.money;
        if (ins) notes.push(M('l\'assurance paie les ') + cost + M(' pièces')); else { this.charge(p, cost, ev.id === 'sec' ? 'fuel' : 'repair'); notes.push('−' + cost + M(' pièces')); }
      } else if (fx.money > 0) { p.money += fx.money; p.stats.profit += fx.money; finOf(p).extra += fx.money; notes.push('+' + fx.money + M(' pièces')); }
      if (fx.rep) { p.rep = (p.rep || 0) + fx.rep; notes.push((fx.rep > 0 ? '+' : '−') + Math.abs(fx.rep) + M(' de réputation')); }
      if (fx.fever) tr.fever = true;
      if (fx.morale) s.morale = Math.max(0, Math.min(100, moraleOf(s) + fx.morale));
      if (fx.contra === 'prise' && !s.contra) s.contra = { kind: 'poudre', from: tr.from, to: tr.to, adv: 0, pay: TRAFIC.payOf('poudre', this.seed, this.dayOf(now), tr.from, tr.to, pl.nm, md.price, 0) };
      else if (fx.contra && s.contra) {
        const x = s.contra, fine = Math.round(fx.contra === 'saisie' ? TRAFIC.fineOf(x) : x.adv * 2);
        s.contra = null; if (fine) { this.charge(p, fine, 'spend'); notes.push('−' + fine + M(' pièces')); }
        if (fx.contra === 'saisie') { p.heat = Math.min(100, (p.heat || 0) + 35); p.rep = (p.rep || 0) - 5; p.trust = 0; notes.push(M('marchandise saisie, −5 de réputation')); } else p.trust = Math.max(0, (p.trust || 0) - 2);
      }
      if (fx.mult != null) { const z = tr.zones.find(function (x) { return x.id === ev.c.zone; }); if (z) z.mult = fx.mult; }
      if (fx.limp) {
        const cruise = pl.knots / pl.x; pl.max = Math.max(1, Math.floor(cruise * fx.limp)); pl.min = Math.min(pl.min, pl.max); pl.limp = 1;
        if (pl.knots > pl.max) { const r = respeed(tr, now, this.dayMs, pl.max); if (r) { s.fuel = Math.min(md.fuelCap, s.fuel - r.fuel); tr.t0 = r.t0; tr.t1 = r.t1; pl.x = r.x; pl.knots = r.knots; } }
      }
      if (fx.h >= 1) notes.push(M('retard ') + Math.round(fx.h) + M(' h'));
      tr.days = (tr.t1 - tr.t0) / this.dayMs;
      this.rev++;
      this.addLog('event', p, who(p, s) + ' : ' + (mate ? M('sans ordre, ton second a choisi « ') + I18N.lower(fx.label) + ' ». ' : '') + fx.text + (notes.length ? ' (' + notes.join(', ') + ')' : ''));
      return { ok: true, text: fx.text, notes: notes };
    }
    // Le navire coule : flotte, fret et cachette partent avec lui. L'assurance du corps rend une part de sa valeur.
    sink(p, s, now, tr, text, war) {
      const md = shipModel(s), q = WORLD.pointAt(tr.pts, progress(tr, now)), i = p.ships.indexOf(s);
      const unfit = !war && tr.cond0 < ALEAS.SEAWORTHY, pay = Math.round(shipValue(s) * (war ? 1 : unfit ? UNFIT_COVER : HULL_COVER)), cargo = s.contract ? s.contract.qty + M(' t ') + ofGood(s.contract.good) : '';
      this.dropContract(p, s); s.contra = null; s.time = null; s.trip = null;
      p.money += pay; finOf(p).extra += pay; p.rep = (p.rep || 0) - 8;
      p.ships.splice(i, 1);
      if (!p.ships.length) { p.active = 0; p.port = tr.to; } else { if (i < p.active) p.active--; if (p.active >= p.ships.length) p.active = p.ships.length - 1; }
      p.wrecks = (p.wrecks || []).concat([{ at: now, model: md.id, name: nomOf(s), from: tr.from, to: tr.to, x: Math.round(q[0]), y: Math.round(q[1]), bft: weatherFor(this.seed, this.dayOf(now), tr.from, tr.to), text: text, cargo: cargo, pay: pay, unfit: unfit ? tr.cond0 : 0 }]).slice(-8);
      this.rev++;
      this.addLog('wreck', p, p.name + M(' perd ') + nomOf(s) + ' (' + I18N.lower(md.name) + M(') entre ') + PORT[tr.from].name + M(' et ') + PORT[tr.to].name + '. ' + text + (cargo ? ' ' + cargo + M(' au fond.') : '') + M(' L\'assurance verse ') + pay + M(' pièces') + (unfit ? M(', la moitié seulement : il était parti à ') + tr.cond0 + M(' % d\'état, inapte à la mer') : '') + M('. (−8 de réputation)'));
      return { ok: true, sunk: true, text: text, notes: [M('l\'assurance verse ') + pay + M(' pièces')] };
    }
    alea(p, choice, now) {
      const s = this.shipOf(p), tr = s && s.trip;
      if (tr) this.atSea(p, s, now);
      if (!tr || !s.trip || !tr.ev) return fail(M('Plus rien à décider : ton second s\'en est chargé.'));
      return this.settle(p, s, String(choice), now) || fail(M('Choix inconnu.'));
    }
    smuggleOffer(p) {
      const s = this.shipOf(p); if (!s || s.trip || s.laidUp || !s.port || s.contra) return null;
      const from = s.port, o = TRAFIC.offerFor(this.seed, this.day, from, function (to) { return milesOf(WORLD.routeBetween(from, to).line); }, shipModel(s).price, p.trust, p.heat);
      return o && (p.lots || []).indexOf(o.id) >= 0 ? null : o;   // un lot ne se confie qu'une fois
    }
    // Contrebande : un quart tout de suite, le reste à la livraison. Le journal public reste discret.
    smuggle(p, id, now) {
      const s = this.shipOf(p), o = this.smuggleOffer(p);
      if (!o || o.id !== id) return fail(s && s.contra ? M('Il y a déjà quelque chose dans la cachette.') : M('L\'homme du bar est parti.'));
      p.lots = (p.lots || []).slice(-9).concat(o.id);
      s.contra = { kind: o.kind, from: s.port, to: o.to, pay: o.pay, adv: o.adv };
      p.money += o.adv; finOf(p).extra += o.adv;
      return { ok: true, advance: o.adv };
    }
    // une zone change de niveau : tout le monde l'apprend
    worldNews(day) {
      if (day < 2) return;
      const w = MONDE.world(this.seed, day), past = [];
      for (let d = Math.max(1, day - 10); d < day; d++) past.push(MONDE.world(this.seed, d).t);   // un niveau n'est annoncé que s'il est nouveau depuis dix jours
      const rank = function (t) { return t >= 80 ? 3 : t >= 60 ? 2 : t >= 40 ? 1 : 0; };
      MONDE.ZONES.forEach((z) => {
        const r = rank(w.t[z.id]), old = past.map(function (t) { return rank(t[z.id]); }), b = MONDE.levelOf(w.t[z.id]), up = r > Math.max.apply(null, old);
        if (!up && r >= Math.min.apply(null, old)) return;
        if (r < 2 && Math.max.apply(null, old) < 2) return;   // entre calme et tension, les journaux n'en parlent pas
        const n = w.news.find(function (x) { return x.zone === z.id; }), pir = z.kind === 'pirates';
        const why = n && n.kind === 'treve' ? (pir ? M('Opération navale réussie. ') : M('Une trêve est signée. ')) : n ? (pir ? M('Série d\'abordages. ') : M('Un navire marchand a été visé. ')) : '';
        this.addLog('world', null, why + M('La situation ') + (up ? M('se dégrade') : M('s\'apaise')) + ' ' + z.at + ' : ' + b + (b === 'calme' ? '.' : ' (' + Math.round(w.t[z.id]) + M(' sur 100).')));
      });
    }

    // Changer de vitesse en mer, quand on veut : pousser brûle plus de carburant et fatigue la coque, ralentir en rend
    setSpeed(p, knots, now) {
      const s = this.shipOf(p), tr = s && s.trip;
      if (!tr) return fail(M('La vitesse se règle en mer.'));
      this.atSea(p, s, now);
      if (!s.trip) return fail(M('Le navire a coulé.'));
      if (tr.ev && tr.ev.stop) return fail(M('Le navire est arrêté : règle d\'abord l\'imprévu.'));
      this.seaLog(s, now);
      const n = respeed(tr, now, this.dayMs, knots);
      if (!n) return fail(M('Le navire est arrivé.'));
      if (n.knots === tr.plan.knots) return fail(M('Le navire file déjà ') + n.knots + M(' nœuds.'));
      if (n.fuel > 0 && n.fuel > s.fuel) return fail(M('Pas assez de carburant : il faut ') + n.fuel + M(' unités de plus pour filer ') + n.knots + M(' nœuds (il reste ') + Math.max(0, Math.floor(s.fuel)) + M(' en réserve).'));
      s.fuel = Math.min(shipModel(s).fuelCap, s.fuel - n.fuel);
      tr.t0 = n.t0; tr.t1 = n.t1; tr.days = (n.t1 - n.t0) / this.dayMs; tr.plan.x = n.x; tr.plan.knots = n.knots; tr.clock = Math.max(tr.clock || 0, now);
      this.addLog('speed', p, who(p, s) + M(' passe à ') + n.knots + M(' nœuds : arrivée à ') + PORT[tr.to].name + M(' dans ') + fmtDays((n.t1 - now) / this.dayMs) + '.');
      return { ok: true, knots: n.knots, fuel: n.fuel };
    }

    // Le navire est à sec et la caisse vide : le courtier avance de quoi partir (carburant manquant et remorqueurs
    // de sortie) sur le fret signé. L'avance est retenue au débarquement ; ce que le fret ne couvre pas devient une dette.
    advanceFor(p, s) {
      if (!s || s.trip || s.laidUp || !s.contract || s.contract.advance) return 0;
      const pl = planTrip(this.seed, p.id, s.uid, s.trips || 0, this.day, s.port, s.contract.to, shipSpeed(s), shipModel(s).conso);
      const want = Math.max(0, Math.ceil(pl.need - fuelAfter(s))) * fuelPriceFor(s.port, this.seed, this.day) + TUG_FEE;
      return Math.max(0, want - Math.max(0, Math.floor(p.money)));
    }
    advance(p, now) {
      const s = this.shipOf(p);
      if (!s) return fail(M('Pas de navire.'));
      if (s.trip) return fail(M('Avance : à quai seulement.'));
      if (!s.contract) return fail(M('Choisis d\'abord une cargaison : l\'avance est prise sur ce qu\'elle rapportera.'));
      if (s.contract.advance) return fail(M('Tu as déjà reçu une avance sur cette cargaison.'));
      const n = this.advanceFor(p, s);
      if (n <= 0) return fail(M('Ta caisse suffit pour partir : pas besoin d\'avance.'));
      p.money += n; s.contract.advance = n; finOf(p).loanIn += n;
      const pl = planTrip(this.seed, p.id, s.uid, s.trips || 0, this.day, s.port, s.contract.to, shipSpeed(s), shipModel(s).conso);
      const miss = Math.ceil(pl.need - fuelAfter(s)), price = fuelPriceFor(s.port, this.seed, this.day);
      if (miss > 0) { p.money -= miss * price; finOf(p).fuel += miss * price; if (!this.queue(s, 'bunker', (s.bunker ? miss / 200 : bunkerHours(miss)), now, { qty: (s.bunker ? s.bunker.qty : 0) + miss })) s.fuel += miss; }
      this.addLog('loan', p, p.name + M(' reçoit une avance de ') + n + M(' pièces sur sa cargaison pour ') + PORT[s.contract.to].name + M(', à rembourser à la livraison.'));
      return { ok: true, amount: n };
    }
    // fret abandonné : l'avance reste due
    dropContract(p, s) {
      if (s.contract && s.contract.advance) p.debt = (p.debt || 0) + s.contract.advance;
      s.contract = null; s.load = null;
    }

    refuel(p, qty, now) {
      const s = this.shipOf(p);
      if (!s) return fail(M('Pas de navire à qui faire le plein.'));
      if (s.trip) return fail(M('Le plein se fait à quai seulement.'));
      const md = shipModel(s), price = fuelPriceFor(s.port, this.seed, this.day);
      const room = Math.floor(md.fuelCap - fuelAfter(s));   // la mer entame la soute par fractions ; on vend à l'unité
      if (room <= 0) return fail(M('Le réservoir est plein.'));
      let want = Math.floor(Number(qty));
      if (!(want > 0) || want > room) want = room;
      const n = Math.min(want, room, Math.floor(p.money / price));
      if (n <= 0) return fail(M('Pas assez de pièces : le carburant coûte ') + price + M(' pièces l\'unité.'));
      p.money -= n * price; finOf(p).fuel += n * price;
      const qty0 = s.bunker ? s.bunker.qty : 0;
      if (!this.queue(s, 'bunker', (s.bunker ? n / 200 : bunkerHours(n)), now, { qty: qty0 + n })) s.fuel += n;
      this.addLog('refuel', p, who(p, s) + M(' fait le plein : ') + n + M(' unités à ') + price + M(' pièces (') + (n * price) + M(' pièces).'));
      return { ok: true, qty: n, price: price };
    }

    market(day) { return marketFor(this.seed, day || this.day); }

    // Achat : 'neuf:<modèle>' au prix catalogue (état 100 %) ou l'id d'une offre du jour chez le courtier ; ajoute le navire à la flotte
    // À tout moment, même en mer (manuel : « you may STOP ACTION at any time during the voyage to […] buy ships ») : livré là où est le navire actif, sinon au port d'attache
    buyShip(p, shipRef, now) {
      const where = this.portOf(p) || p.home;
      let offer = null;
      if (typeof shipRef === 'string' && shipRef.indexOf('neuf:') === 0) {
        const m = SHIP[shipRef.slice(5)];
        if (m) offer = { id: m.id, name: m.name, cond: 100, neuf: true, price: m.price, fuelCap: m.fuelCap };
      } else {
        const offers = this.market();
        for (let i = 0; i < offers.length; i++) if (offers[i].id === shipRef) offer = offers[i];
      }
      if (!offer) return fail(M('Navire inconnu.'));
      if (p.money < offer.price) return fail(M('Pas assez de pièces : il manque ') + (offer.price - p.money) + M(' (prix ') + offer.price + ').');
      p.money -= offer.price; finOf(p).ships += offer.price;
      const uid = 's' + (p.nextUid || 1); p.nextUid = (p.nextUid || 1) + 1;
      p.ships.push({ uid: uid, nom: this.baptize(uid + p.id), id: offer.id, name: offer.name, cond: offer.cond, fuel: offer.fuelCap, port: where, trip: null, contract: null, time: null, laidUp: false, lastActionDay: 0, trips: 0, actAt: now });
      if (p.ships.length === 1) p.active = 0;
      this.ensureDaily(p);
      this.addLog('ship', p, p.name + M(' achète un ') + offer.name + M(' d\'état ') + offer.cond + M(' % pour ') + offer.price + M(' pièces') + (p.ships.length > 1 ? M(' (flotte : ') + p.ships.length + M(' navires)') : '') + '.');
      const ship = p.ships[p.ships.length - 1];
      return { ok: true, uid: uid, name: nomOf(ship), model: offer.name, id: offer.id, cond: offer.cond, port: where };
    }

    baptize(key) {
      const used = {}; for (const i of this.order) this.players[i].ships.forEach(function (s) { used[s.nom] = 1; });
      const free = NAMES.filter(function (n) { return !used[n]; }), h = DAILY.hash(this.seed + ':nom:' + key);
      return free.length ? free[h % free.length] : NAMES[h % NAMES.length] + ' II';
    }
    rename(p, uid, name) {
      const s = p.ships.find(function (x) { return x.uid === uid; }), n = cleanText(name).slice(0, 24).trim();
      if (!s) return fail(M('Navire inconnu.'));
      if (n.length < 2) return fail(M('Il faut un nom d\'au moins deux lettres.'));
      const was = nomOf(s); if (n === was) return { ok: true, name: n };
      s.nom = n; this.addLog('ship', p, p.name + M(' rebaptise ') + was + M(' : le navire s\'appelle désormais ') + n + '.');
      return { ok: true, name: n };
    }

    // Vente au courtier (reprise) : navire actif, à quai, sans fret ni contrat au temps
    // uid : le navire de la flotte à vendre ; sans uid, le navire actif
    sellShip(p, uid, now) {
      const i = uid == null ? p.active : p.ships.findIndex(function (x) { return x.uid === uid; }), s = p.ships[i];
      if (!s) return fail(M('Aucun navire à vendre.'));
      if (s.trip) return fail(M('Impossible de vendre un navire en mer.'));
      if (s.time) return fail(M('Navire loué : impossible de le vendre.'));
      if (s.contract) return fail(M('Une cargaison est à bord : livre-la avant de vendre.'));
      if (s.unload) return fail(M('Déchargement en cours : attends que la cale soit vide.'));
      if (s.yard || s.bunker) return fail(M('Des travaux sont en cours à quai : attends qu\'ils soient finis.'));
      if (s.contra) return fail(M('Vide d\'abord la cachette : ce qu\'elle contient doit être livré.'));
      const tin = tradeInOf(s), md = shipModel(s), where = s.port;
      p.money += tin; finOf(p).sales += tin;
      p.ships.splice(i, 1);
      if (i < p.active) p.active--;
      if (!p.ships.length) { p.active = 0; p.port = where; }
      else if (p.active >= p.ships.length) p.active = p.ships.length - 1;
      this.addLog('ship', p, p.name + M(' vend ') + nomOf(s) + ' (' + I18N.lower(md.name) + M(') au courtier de ') + PORT[where].name + M(' : vendu ') + tin + M(' pièces.'));
      return { ok: true, price: tin };
    }

    // Révision : on choisit le niveau de réparation (100 % par défaut, ou 75 %, 50 %...)
    repair(p, target, now) {
      const s = this.shipOf(p);
      if (!s) return fail(M('Pas de navire à réparer.'));
      if (s.trip) return fail(M('Réparations : il faut être à quai.'));
      if (s.cond >= 100) return fail(M('Ton navire est déjà nickel.'));
      let t = target == null ? 100 : Math.round(Number(target));
      if (!(t > 0)) t = 100;
      if (t > 100) t = 100;
      const from = s.yard ? s.yard.cond : s.cond;   // une révision déjà commandée se prolonge
      if (t <= from) return fail(M('Ton navire est déjà au moins à l\'état ') + from + ' %.');
      const cost = Math.max(1, Math.round(shipModel(s).price * (t - from) / 100 * REPAIR));
      if (p.money < cost) return fail(M('Pas assez de pièces : cette réparation coûte ') + cost + '.');
      p.money -= cost; finOf(p).repair += cost;
      if (!this.queue(s, 'yard', s.yard ? 0.4 * (t - from) : yardHours(t - from), now, { cond: t })) this.refit(p, s, t);
      this.addLog('repair', p, p.name + M(' fait réparer ') + nomOf(s) + ' : ' + cost + M(' pièces, état ') + t + ' %.');
      return { ok: true, cost: cost, cond: t };
    }

    // Désarmement (lay up) : le navire reste à quai, ne peut plus naviguer, ses frais tombent à 40 %
    layup(p, on, now) {
      const s = this.shipOf(p);
      if (!s) return fail(M('Pas de navire.'));
      if (on) {
        if (s.trip) return fail(M('Pour mettre le navire au repos, il faut être à quai.'));
        if (s.time) return fail(M('Navire loué : impossible de le mettre au repos.'));
        if (s.laidUp) return fail(M('Ce navire est déjà au repos.'));
        if (s.yard || s.bunker) return fail(M('Des travaux sont en cours à quai : attends qu\'ils soient finis.'));
        if (s.contract) { this.addLog('charter', p, p.name + M(' met son navire au repos : la cargaison pour ') + PORT[s.contract.to].name + M(' est abandonné.')); this.dropContract(p, s); }
        this.keepExtras(p, s, null);
        this.keepPax(p, s, null);
        s.laidUp = true;
        this.addLog('layup', p, p.name + M(' met au repos ') + nomOf(s) + M(' à ') + PORT[s.port].name + M(' : il reste à quai, frais réduits.'));
      } else {
        if (!s.laidUp) return fail(M('Ce navire n\'est pas au repos.'));
        s.laidUp = false;
        this.addLog('layup', p, p.name + M(' remet en service ') + nomOf(s) + M(' à ') + PORT[s.port].name + '.');
      }
      return { ok: true };
    }

    selectShip(p, i, now) {
      const n = Math.floor(Number(i));
      if (!(n >= 0 && n < p.ships.length)) return fail(M('Navire inconnu.'));
      p.active = n;
      return { ok: true };
    }

    // Bureau de la compagnie : vérifier les comptes (sans contrôle régulier, la caisse est pillée)
    office(p, now) {
      const loss = p.unseenTheft || 0;
      p.unseenTheft = 0;
      p.lastOffice = now;
      if (loss > 0) this.addLog('office', p, p.name + M(' vérifie les comptes : il manquait ') + loss + M(' pièces dans la caisse.'));
      return { ok: true, loss: loss, debt: p.debt };
    }

    // Marge de crédit : solde de base + statut + valeur de la flotte - dette en cours
    creditLimit(p) {
      return Math.max(0, Math.floor(4000 + this.status(p) * 600 + this.fleetValue(p) * 0.5 - (p.debt || 0)));
    }

    // ---- l'agent maritime : confié navire par navire, il prend la main quand le navire attend depuis un jour
    agent(p, uid, on) {
      const s = p.ships.find(function (x) { return x.uid === uid; });
      if (!s) return fail(M('Navire inconnu.'));
      s.agent = on; s.idle = null; s.stuck = null;
      return { ok: true, on: on };
    }
    wages(p, uid, level) {
      const s = p.ships.find(function (x) { return x.uid === uid; });
      if (!s) return fail(M('Navire inconnu.'));
      if (!PAY[level]) return fail(M('Paie inconnue.'));
      s.pay = level;
      return { ok: true };
    }
    // le moral se gagne et se perd jour après jour : la paie, les rats, la coque, la longueur de la traversée, la caisse
    crewWorries(p, s, now) {
      const out = [];
      if (s.rats) out.push(['rats', 20]);
      if (s.cond < 60) out.push(['hull', 10]);
      if (s.trip) {   // le large use les hommes : quatre points par jour passé le premier, et le gros temps
        const long = Math.min(30, Math.max(0, Math.floor((now - s.trip.at) / this.dayMs) - 1) * 4);
        if (long) out.push(['long', long]);
        if (weatherFor(this.seed, this.dayOf(now), s.trip.from, s.trip.to) >= 8) out.push(['gale', 25]);
      }
      if (p.money < 300) out.push(['broke', 20]);
      return out;
    }
    crewDay(p, s, now) {
      if (s.laidUp) { s.morale = PAY.normal.morale; return; }   // équipage débarqué : le suivant repart à neuf
      const want = this.crewWorries(p, s, now).reduce(function (a, w) { return a - w[1]; }, (PAY[s.pay] || PAY.normal).morale);
      const m = moraleOf(s);
      s.morale = Math.max(0, m + Math.max(-MORALE_FALL, Math.min(MORALE_STEP, want - m)));
    }
    agentWork(p, s, now) {
      if (!s.agent || this.over) return;
      if (s.trip || s.load || s.unload || s.yard || s.bunker || s.time || s.laidUp || s.quarantine || s.contra) { s.idle = null; s.stuck = null; return; }
      if (s.idle == null) s.idle = now;
      // son propre fret part sitôt chargé ; pour le reste, il laisse un jour au capitaine
      if (!(s.contract && s.contract.agent) && now < s.idle + AGENT.wait * this.dayMs) return;
      if (s.stuck && now < s.stuck.next) return;
      const was = p.active, why = this.agentGo(p, s, now);
      p.active = was; this.rev++;
      s.stuck = why ? { k: why[0], text: why[1], at: s.stuck && s.stuck.k === why[0] ? s.stuck.at : now, next: now + this.dayMs / 4 } : null;   // il réessaie toutes les six heures
      if (!why) s.idle = null;
    }
    // renvoie [sujet, raison] s'il ne peut rien faire
    agentGo(p, s, now) {
      const md = shipModel(s), self = this;
      if (s.rats || s.cond < AGENT.cond) return ['repair', s.rats ? M('Il y a des rats à bord : l\'agent attend une réparation.') : M('Sous ') + AGENT.cond + M(' % d\'état, l\'agent ne fait pas partir un navire. Répare-le.')];
      p.active = p.ships.indexOf(s);
      if (!s.contract) {
        // il est prudent : ni délai, ni matière dangereuse, ni zone de guerre, ni port en quarantaine
        const cruise = speedRange(shipSpeed(s)).cruise, opex = opexFor(s, p.home, this.diff);
        const best = this.offers(s.port).filter(function (o) {
          return o.qty <= shipCap(s) && !o.limit && !o.danger && !quarantined(self.seed, self.day, o.to) && !MONDE.risksOf(self.seed, self.day, s.port, o.to).some(function (z) { return z.t >= 60; });
        }).map(function (o) {
          const quay = quayHours(s.id, o.good, o.qty) / 12, e = estimate(self.seed, self.day, s, s.port, o.to, { knots: cruise, freight: o.total, quay: quay, opex: opex });
          return e && e.need * 1.15 <= md.fuelCap ? { o: o, v: (e.netTugs - o.total * AGENT.fee) / (e.days + quay + 0.5) } : { v: 0 };
        }).filter(function (x) { return x.v > 0; }).sort(function (a, b) { return b.v - a.v; })[0];
        if (!best) return ['freight', M('Aucune cargaison sûre et rentable aujourd\'hui à ') + PORT[s.port].name + M(' : l\'agent attend.')];
        const r = this.charter(p, best.o.id, now); if (!r.ok) return ['freight', r.error];
        s.contract.agent = 1;
        if (s.load) return null;
      }
      const c = s.contract, rg = speedRange(shipSpeed(s)), plan = function (k) { return planTrip(self.seed, p.id, s.uid, s.trips || 0, self.day, s.port, c.to, shipSpeed(s), md.conso, k); };
      let k = rg.cruise; if (c.due) k = Math.max(k, Math.min(rg.max, Math.ceil(plan(k).nm / 24 / Math.max(0.1, Math.min(c.limit, (c.due - now) / this.dayMs)) + 0.4)));
      while (k > rg.min && plan(k).need > md.fuelCap) k--;
      const need = plan(k).need, want = Math.min(Math.floor(md.fuelCap - s.fuel), Math.ceil(need * 1.15 - s.fuel)), cost = fuelPriceFor(s.port, this.seed, this.day);
      if (want > 0 && !s.bunker && p.money - TUG_FEE >= cost) this.refuel(p, Math.min(want, Math.floor((p.money - TUG_FEE) / cost)), now);
      if ((fuelAfter(s) < need || p.money < TUG_FEE) && !c.advance) this.advance(p, now);
      if (s.bunker) { c.agent = 1; return null; }   // il repassera quand la soute sera pleine
      if (p.money < TUG_FEE || s.fuel < need) return ['fuel', M('Pas assez de pièces pour le carburant et les remorqueurs : l\'agent attend.')];
      const no = this.sailCheck(p, s, c.to, now, k); if (no) return ['sail', no];
      this.charge(p, TUG_FEE, 'tugs'); c.agent = 1;
      this.addLog('agent', p, M('L\'agent de ') + p.company + M(' à ') + PORT[s.port].name + M(' fait partir ') + nomOf(s) + M(' pour ') + PORT[c.to].name + M(', remorqueurs compris (') + TUG_FEE + M(' pièces).'));
      const out = this.sail(p, c.to, now, k, false);
      return out.ok ? null : ['sail', out.error];
    }

    // La compagnie est perdue : plus de navire et même le crédit ne paie pas un caboteur neuf,
    // ou bien des dettes qui dépassent la caisse et la flotte réunies, sans plus aucun crédit
    isBust(p) { const c = this.creditLimit(p); return p.ships.length ? c <= 0 && this.assets(p) < 0 : p.money + c < SHIPS[0].price; }
    // Dépôt de bilan : les créanciers effacent la dette, une nouvelle compagnie repart avec la moitié du capital
    bust(p, now) {
      if (!this.isBust(p)) return fail(M('Dépôt de bilan refusé : la compagnie peut encore payer.'));
      const lost = p.debt || 0, cash = Math.max(12000, Math.round(this.capital / 2));
      const seized = p.ships.length, port = this.portOf(p) || p.home;   // les créanciers prennent la flotte, avec ce qu'elle porte
      p.ships = []; p.active = 0; p.port = port;
      p.debt = 0; p.money = cash; p.fin = newFin(); p.unseenTheft = 0; p.lastOffice = now;
      p.rep = (p.rep || 0) + BUST_REP; p.stats.busts = (p.stats.busts || 0) + 1;
      this.addLog('loan', p, p.company + M(' dépose le bilan') + (seized ? ', ' + seized + (seized > 1 ? M(' navires saisis') : M(' navire saisi')) : '') + (lost ? ', ' + lost + M(' pièces de dettes effacées') : '') + '. ' + p.name + M(' repart avec ') + cash + M(' pièces. (−') + -BUST_REP + M(' de réputation)'));
      return { ok: true, money: cash };
    }

    loan(p, amount, now) {
      if (!this.portOf(p)) return fail(M('La banque : il faut être à quai.'));
      const lim = this.creditLimit(p);
      let want = Math.floor(Number(amount));
      if (!(want > 0)) want = lim;
      if (lim <= 0) return fail(M('La banque refuse : plus aucune marge de crédit.'));
      if (want > lim) return fail(M('La banque plafonne ce prêt à ') + lim + M(' pièces.'));
      p.money += want; p.debt += want;
      finOf(p).loanIn += want;
      this.addLog('loan', p, p.name + M(' emprunte ') + want + M(' pièces à la banque (dette ') + p.debt + M(' pièces).'));
      return { ok: true, amount: want, debt: p.debt };
    }

    repay(p, amount, now) {
      if (!this.portOf(p)) return fail(M('La banque : il faut être à quai.'));
      if (!(p.debt > 0)) return fail(M('Aucune dette à rembourser.'));
      let want = Math.floor(Number(amount));
      if (!(want > 0)) want = p.debt;
      const n = Math.min(want, p.debt, Math.max(0, Math.floor(p.money)));
      if (n <= 0) return fail(M('Pas assez de pièces pour rembourser.'));
      p.money -= n; p.debt -= n;
      finOf(p).repay += n;
      this.addLog('loan', p, p.name + M(' rembourse ') + n + M(' pièces à la banque (dette ') + p.debt + M(' pièces).'));
      return { ok: true, amount: n, debt: p.debt };
    }

    // Changer le port d'attache (pavillon) : depuis le bureau, il faut être à quai dans le nouveau port
    homeport(p, portId, now) {
      const here = this.portOf(p);
      if (!here) return fail(M('Le bureau : il faut être à quai.'));
      if (!PORT[portId]) return fail(M('Port inconnu.'));
      if (p.home === portId) return fail(M('Ce port est déjà ton port d\'attache.'));
      if (here !== portId) return fail(M('Pour changer de port d\'attache, il faut être à quai dans le nouveau port.'));
      const cur = PORT[p.home] || PORT[START.port];
      if (p.money < FLAG_FEE) return fail(M('Changer de port d\'attache coûte ') + FLAG_FEE + M(' pièces.'));
      p.money -= FLAG_FEE; finOf(p).spend += FLAG_FEE;
      p.home = portId;
      this.addLog('office', p, p.name + M(' déménage de ') + cur.name + M(' à §vers') + PORT[portId].name + ' (' + FLAG_FEE + M(' pièces de frais) : frais quotidiens ') + Math.round(flagFactor(portId) * 100) + M(' % de la base.'));
      return { ok: true, home: portId };
    }

    // Pilotage : manœuvre à la barre. mode 'in' = accostage (port maîtrisé, +1 de statut la première fois) ;
    // Manœuvre de port. mode 'out' : sortie par la fenêtre bleue, avant l'appareillage.
    // mode 'in' : entrée au port à l'arrivée (manuel : « Entering a Harbor » — garer le navire dans la zone
    // bleue, à l'arrêt, nez dans le sens de la flèche ; un port maîtrisé donne +1 point de statut).
    // Manquée ou renoncée : les remorqueurs prennent le relais (TUG_FEE), si la caisse le permet.
    // Le client n'envoie plus le résultat de la manœuvre mais la suite de ses entrées
    // (tranches [masque, nombre de pas]) : le serveur rejoue la même simulation et tranche
    // (revue C2). Sans trace, la manœuvre compte comme ratée.
    pilot(p, ok, now, mode, data) {
      data = data || {};
      const s = this.shipOf(p);
      if (!s) return fail(M('Pilotage : il faut un navire.'));
      const entering = !!(s.trip && s.trip.enter);
      const out = mode === 'out';
      if (!entering) {
        if (s.trip) return fail(M('Le navire est en mer : on ne manœuvre qu\'à l\'arrivée.'));
        if (!out) return fail(M('L\'entrée au port se fait à l\'arrivée.'));
        // Le départ doit être possible : sinon on ne fait pas payer les remorqueurs pour rien
        // (quarantaine, ordre du jour déjà donné, soute insuffisante, pas de route).
        const chk = this.sailCheck(p, s, data.to || null, now, data.knots == null ? 0 : data.knots);   // la vitesse se choisit après la sortie : la soute doit suffire à la plus basse
        if (chk) return { ok: false, error: chk, noSail: true };
      }
      const trace = Array.isArray(data.steps) ? data.steps : null;
      const portId = entering ? s.trip.to : s.port;
      const res = trace ? PILOT.replay(mode, trace, { thruster: !!shipModel(s).thruster, port: portId }) : null;
      const reussie = !!(res && res.over === 'ok');
      if (reussie) {
        if (entering) {
          const port = s.trip.to, fresh = !p.mastered[port];
          if (fresh) p.mastered[port] = 1;
          this.addLog('pilot', p, who(p, s) + M(' entre au port de ') + PORT[port].name + M(' en pilotant') + (fresh ? M(' : navire garé sans remorqueurs, +1 de réputation.') : M(' : navire garé à quai.')));
          this.arrive(p, s, now);
          return { ok: true, mastered: fresh, entered: true };
        }
        this.addLog('pilot', p, who(p, s) + M(' sort du port de ') + PORT[s.port].name + M(' en pilotant : sortie réussie.'));
        return { ok: true, mastered: false };
      }
      if (p.money < TUG_FEE) return { ok: false, retry: true, error: M('Pas assez d\'argent pour les remorqueurs (') + TUG_FEE + M(' pièces) : il faut piloter toi-même.') };
      this.charge(p, TUG_FEE, 'tugs');
      if (s.cond > 25) s.cond = Math.max(25, s.cond - 2);
      if (entering) {
        this.addLog('pilot', p, who(p, s) + M(' est garé à quai par les remorqueurs à ') + PORT[s.trip.to].name + ' (' + TUG_FEE + M(' pièces).'));
        this.arrive(p, s, now);
        return { ok: true, mastered: false, fee: TUG_FEE, entered: true };
      }
      this.addLog('pilot', p, who(p, s) + M(' rate sa sortie du port de ') + PORT[s.port].name + M(' : les remorqueurs sortent le navire (') + TUG_FEE + M(' pièces).'));
      s.outTug = { day: this.dayOf(now), fee: TUG_FEE };   // remboursé si l'appareillage échoue ensuite
      return { ok: true, mastered: false, fee: TUG_FEE };
    }

    // Sauvetage en mer : un radeau dérive (événement 'naufrage', signalé à mi-traversée). Réussi, la prime
    // est payée tout de suite ; raté ou ignoré, le radeau est perdu. Une seule tentative par traversée.
    rescue(p, ok, now, data) {
      const s = this.shipOf(p);
      if (!s || !s.trip) return fail(M('Sauvetage : il faut être en mer.'));
      const tr = s.trip, pl = tr.plan;
      if (!pl || pl.event !== 'naufrage') return fail(M('Aucun radeau en vue.'));
      if (!tr.told) return fail(M('Le radeau n\'est pas encore en vue.'));
      if (tr.rescueDone) return fail(M('Une seule tentative par traversée : le radeau, c\'est déjà fait.'));
      tr.rescueDone = true;
      // le serveur rejoue la manœuvre du client : c'est lui qui décide (revue C2)
      const res = data && Array.isArray(data.steps) ? RESCUE.replay(data.steps) : null;
      ok = !!(res && res.over === 'ok');
      if (!ok) {
        this.addLog('rescue', p, p.name + M(' n\'a pas réussi à repêcher le naufragé : le radeau s\'éloigne.'));
        return { ok: true, rescued: false };
      }
      tr.rescued = true;
      const reward = (pl.detail && pl.detail.reward) || 400;
      p.money += reward; finOf(p).rescue += reward; p.stats.profit += reward;
      this.addLog('rescue', p, p.name + M(' a repêché le naufragé en mer : prime de ') + reward + M(' pièces.'));
      return { ok: true, rescued: true, reward: reward };
    }

    // Champ en mer (icebergs ou hauts-fonds) : annoncé à mi-traversée, une seule fois.
    // data.start : le capitaine prend la barre ; data.tug : les remorqueurs prennent le relais tout de suite (TUG_FEE).
    // Sinon, résultat de la manœuvre à la barre : data.ok = traversée réussie ; data.hits = nombre de contacts
    // (état −k.hit par contact, plancher 25 %). Manœuvre ratée ou renoncée : remorqueurs si la caisse suit, sinon il faut reprendre la barre (retry).
    field(p, data, now, f, k) {
      const s = this.shipOf(p);
      if (!s || !s.trip) return fail(k.sea);
      if (!f) return fail(k.none);
      if (!s.trip.told) return fail(k.notYet);
      if (f.done) return fail(k.already);
      if (data.start) {
        // le capitaine prend la barre : le serveur lui tire le champ (graine) et l'attend devant
        if (!f.started) {
          f.started = now;
          f.tries = (f.tries || 0) + 1;
          if (f.tries > 1) f.seed = (hashStr(this.seed + ':champ:' + k.log + ':' + s.uid + ':' + (s.trips || 0) + ':' + f.tries) >>> 0);
        }
        return { ok: true, started: true, seed: f.seed };
      }
      if (data.tug) {
        if (p.money < TUG_FEE) return fail(M('Pas assez d\'argent pour les remorqueurs (') + TUG_FEE + M(' pièces) : il faut piloter.'));
        this.charge(p, TUG_FEE, 'tugs');
        f.done = true; f.tug = true;
        this.addLog(k.log, p, who(p, s) + M(' s\'en remet aux remorqueurs ') + k.where + ' (' + TUG_FEE + M(' pièces).'));
        return { ok: true, done: true, tug: true, fee: TUG_FEE, hits: f.hits };
      }
      // le serveur rejoue la traversée du champ : c'est lui qui compte les chocs (revue C2)
      const opts = { kind: k.engine, model: s.id, cls: shipClass(s), color: p.color, cond: s.cond, seed: f.seed };
      const res = data && Array.isArray(data.steps) ? FIELD.replay(opts, data.steps) : null;
      const reussi = !!(res && res.over === 'ok');
      const chocs = res ? Math.max(0, Math.min(ICE_MAX_HITS, res.hits)) : 0;
      if (chocs > 0) {
        f.hits += chocs;
        if (s.cond > 25) s.cond = Math.max(25, s.cond - k.hit * chocs);
      }
      if (reussi) {
        f.done = true;
        this.addLog(k.log, p, who(p, s) + ' ' + k.okText + (f.hits ? ' : ' + f.hits + ' choc' + (f.hits > 1 ? 's' : '') + M(', état ') + s.cond + ' %.' : k.clean));
        return { ok: true, done: true, hits: f.hits };
      }
      if (p.money < TUG_FEE) {
        this.rev++;
        return { ok: false, retry: true, hits: f.hits, error: M('Pas assez d\'argent pour les remorqueurs (') + TUG_FEE + M(' pièces) : il faut recommencer toi-même.') };
      }
      this.charge(p, TUG_FEE, 'tugs');
      f.done = true; f.tug = true;
      this.addLog(k.log, p, who(p, s) + ' ' + (f.hits && k.aground ? k.aground : k.failText) + ' (' + TUG_FEE + M(' pièces).'));
      return { ok: true, done: true, tug: true, fee: TUG_FEE, hits: f.hits };
    }
    ice(p, data, now) { const s = this.shipOf(p); return this.field(p, data, now, s && s.trip && s.trip.ice, ICE); }
    shoal(p, data, now) { const s = this.shipOf(p); return this.field(p, data, now, s && s.trip && s.trip.shoal, SHOAL); }

    keepGoing(p, now) {
      if (!this.endAt && !this.over) return fail(M('La partie n\'est pas limitée dans le temps.'));
      this.over = false; this.endAt = 0; this.minutes = 0;
      this.addLog('goal', null, M('La partie continue sans limite de temps.'));
      return { ok: true };
    }

    // ---------- la journée : télégrammes facultatifs, valables jusqu'à minuit
    ensureDaily(p) {
      if (!p.daily || p.daily.day !== this.day) { p.daily = { day: this.day, made: false, items: [] }; this.rev++; }
      if (p.daily.made || !p.ships.length) return;
      // de préférence le navire actif ; s'il est en mer, un autre navire à quai
      const act = this.shipOf(p);
      const free = function (x) { return !x.trip && !x.laidUp; };
      const s = free(act) ? act : (p.ships.filter(free)[0] || p.ships.filter(function (x) { return !x.trip; })[0] || act);
      const port = s.trip ? null : s.port;
      let lon = 0, lat = 0;
      if (s.trip) {
        const e = progress(s.trip, this.epoch + (this.day - 1) * this.dayMs), q = WORLD.pointAt(s.trip.pts, e);
        lon = ((q[0] / WORLD.W * 360) % 360 + 360) % 360 - 180;   // la route peut passer l'antiméridien
        lat = this.latOf(s.trip, e);
      }
      p.daily.items = DAILY.generate({ lon: lon, lat: lat, seed: this.seed, day: this.day, pid: p.id, uid: s.uid, port: port,
        cond: s.cond, fuelPrice: port ? fuelPriceFor(port, this.seed, this.day) : 0, shipPrice: shipModel(s).price,
        fuelFree: shipModel(s).fuelCap - fuelAfter(s), chartered: !!s.time, laidUp: !!s.laidUp });
      p.daily.made = true;
      this.rev++;
    }

    dailyChoice(p, key, yes, now) {
      this.ensureDaily(p);
      const it = p.daily.items.filter(function (x) { return x.key === key; })[0];
      if (!it) return fail(M('Ce télégramme n\'est plus valable.'));
      if (it.done) return fail(M('Tu as déjà répondu à ce télégramme.'));
      const s = p.ships.filter(function (x) { return x.uid === it.uid; })[0];
      if (!s) return fail(M('Le navire concerné n\'est plus à toi.'));
      if (yes) Object.assign(it, DAILY.fit(it, s));   // la destination et le prix vus à l'écran
      const md = shipModel(s);
      const roll = DAILY.hash(this.seed + ':sort:' + it.key + ':' + p.id + ':' + it.type) % 100;
      const done = (result) => {
        it.done = yes ? 'yes' : 'no'; it.result = result; s.actAt = now;
        this.addLog('daily', p, p.name + ' : ' + result);
        return { ok: true, result: result };
      };
      if (it.port ? (s.trip || s.port !== it.port) : !s.trip) {
        if (!yes) { it.done = 'no'; return { ok: true }; }
        return fail(it.port ? M('Le navire a quitté ') + PORT[it.port].name + M(' : trop tard.') : M('Le navire n\'est plus en mer : trop tard.'));
      }
      if (!yes) {
        if (it.type === 'prime') {
          s.morale = Math.max(0, moraleOf(s) - 5);
          if (roll < 40) { s.cond = Math.max(25, s.cond - 3); return done(M('prime refusée, l\'équipage bâcle l\'entretien (état ') + s.cond + ' %).'); }
          return done(M('prime refusée, l\'équipage grogne puis reprend le travail.'));
        }
        it.done = 'no';
        return { ok: true };
      }
      if (it.cost && p.money < it.cost) return fail(M('Pas assez de pièces : il en faut ') + it.cost + '.');
      if (it.fuel && s.fuel < it.fuel) return fail(M('Réserve trop basse : il faut ') + it.fuel + M(' unités de plus que la route.'));
      // la soute se mesure avec ce qui est en train d'être livré (le modèle du navire donne la capacité)
      const why = DAILY.blocker(it, Object.assign({}, s, { fuelCap: md.fuelCap }), p.money);
      if (why) return fail(why);
      const spend = (n) => { p.money -= n; finOf(p).spend += n; };
      const gain = (n) => { p.money += n; finOf(p).extra += n; p.stats.profit += n; };
      switch (it.type) {
        case 'passager': case 'courrier': case 'caisse': {
          s.extras = (s.extras || []).concat({ type: it.type, to: it.to, pay: it.pay, roll: roll });
          const what = it.type === 'passager' ? M('un passager embarque') : it.type === 'courrier' ? M('le sac postal est à bord') : M('une caisse sans papiers descend en cale');
          return done(what + M(' pour ') + PORT[it.to].name + '.');
        }
        case 'soute': {
          const n = Math.min(it.qty, Math.floor(md.fuelCap - fuelAfter(s)), Math.floor(p.money / it.price));
          if (n <= 0) return fail(fuelAfter(s) >= md.fuelCap ? M('Le réservoir est plein.') : M('Pas assez de pièces.'));
          p.money -= n * it.price; finOf(p).fuel += n * it.price;
          if (!this.queue(s, 'bunker', (s.bunker ? n / 200 : bunkerHours(n)), now, { qty: (s.bunker ? s.bunker.qty : 0) + n })) s.fuel += n;
          return done(n + M(' unités de carburant bradé pour ') + (n * it.price) + M(' pièces.'));
        }
        case 'chantier': {
          const from = s.yard ? s.yard.cond : s.cond, to = Math.min(100, from + it.gain);
          if (from >= 100) return fail(M('Le navire est déjà nickel.'));
          spend(it.cost);   // express : deux fois plus vite qu'une révision ordinaire
          if (!this.queue(s, 'yard', (s.yard ? 0.4 * (to - from) : yardHours(to - from)) / 2, now, { cond: to })) this.refit(p, s, to);
          return done(M('réparation express, état ') + to + ' %.');
        }
        case 'prime': spend(it.cost); s.cond = Math.min(100, s.cond + 3); s.morale = Math.min(100, moraleOf(s) + 10); return done(M('prime payée, l\'équipage gratte la rouille (état ') + s.cond + ' %).');
        case 'marins': spend(it.cost); p.rep = (p.rep || 0) + 1; return done(M('don aux veuves de marins, +1 de réputation.'));
        case 'rumeur': {
          spend(it.cost);
          let best = null;
          [it.port].forEach((from) => {
            offersFor(this.seed, this.day + 1, from).forEach((o) => { if (o.qty <= shipCap(s) && (!best || o.total > best.o.total)) best = { from: from, o: o }; });
          });
          const tip = best ? M('demain à ') + PORT[best.from].name + ', ' + best.o.qty + M(' t ') + ofGood(best.o.good) + M(' pour ') + PORT[best.o.to].name + ' (' + best.o.total + M(' pièces).') : M('rien d\'intéressant demain dans les parages.');
          it.done = 'yes'; it.result = M('Le courtier glisse : ') + tip;   // le tuyau reste secret : pas de journal
          return { ok: true, result: it.result };
        }
        case 'peche': {
          s.fuel -= it.fuel;
          if (roll < 55) { const n = 200 + (roll * 37) % 401; gain(n); return done(M('belle pêche, vendue ') + n + M(' pièces.')); }
          return done(M('les lignes remontent vides.'));
        }
        case 'epave': {
          s.fuel -= it.fuel;
          if (roll < 60) { const n = 400 + (roll * 53) % 801; gain(n); return done(M('l\'épave livre pour ') + n + M(' pièces de cuivre.')); }
          s.cond = Math.max(25, s.cond - 4); return done(M('l\'épave était vide et a raclé la coque (état ') + s.cond + ' %).');
        }
        case 'affaire': {
          const won = roll < 60, n = DAILY.gains(it)[won ? 0 : 1];
          p.money += n - it.cost; finOf(p).spend += it.cost; finOf(p).extra += n; p.stats.profit += n - it.cost;
          return done((won ? M('l’affaire rapporte ') : M('l’affaire tourne court, il reste ')) + n + M(' pièces.'));
        }
        case 'bouteille': gain(it.pay); return done(M('la bouteille contenait ') + it.pay + M(' pièces.'));
      }
      return fail(M('Télégramme inconnu.'));
    }

    // embarquer des passagers : des cabines libres, une seule destination, pas de rats ni de cargaison dangereuse
    book(p, offerId) {
      const s = this.shipOf(p);
      if (!s) return fail(M('Pas de navire.'));
      if (s.trip) return fail(M('Les passagers embarquent à quai.'));
      if (s.laidUp) return fail(M('Navire au repos : il ne part pas.'));
      const o = paxOffersFor(this.seed, this.day, s.port).find(function (x) { return x.id === offerId; });
      if (!o) return fail(M('Ces passagers ne sont plus là.'));
      if ((s.pax || []).some(function (x) { return x.id === o.id; })) return fail(M('Ils sont déjà à bord.'));
      if (paxAboard(s) + o.n > CABINS[s.id]) return fail(M('Pas assez de cabines libres.'));
      const other = s.contract ? s.contract.to : (s.pax || []).length ? s.pax[0].to : o.to;
      if (other !== o.to) return fail(M('Le navire est attendu ailleurs : ces passagers vont à ') + PORT[o.to].name + '.');
      if (s.contract && GOOD[s.contract.good].danger) return fail(M('Personne ne monte sur un navire chargé de matières dangereuses.'));
      if (s.rats) return fail(M('Des rats à bord : les passagers refusent de monter.'));
      s.pax = (s.pax || []).concat({ id: o.id, kind: o.kind, n: o.n, to: o.to, fare: o.fare, limit: o.limit });
      this.addLog('pax', p, who(p, s) + M(' : passagers retenus pour ') + PORT[o.to].name + ' (' + o.n + ').');
      this.rev++;
      return { ok: true };
    }

    // au départ : montent ceux dont c'est la route ; au passage, l'heure promise aux gens pressés commence
    keepPax(p, s, to, now) {
      if (!s.pax || !s.pax.length) return;
      const danger = !!(to && s.contract && s.contract.to === to && GOOD[s.contract.good].danger);
      const stay = s.pax.filter(function (x) { return danger || x.to !== to; });
      s.pax = s.pax.filter(function (x) { return !danger && x.to === to; });
      stay.forEach((x) => this.addLog('pax', p, who(p, s) + M(' : des passagers restent à quai (') + x.n + M(' pour ') + PORT[x.to].name + ').'));
      s.pax.forEach((x) => { if (x.limit) x.due = now + Math.round(x.limit * this.dayMs); });
    }

    // passagers, courrier et caisses ne suivent que si le cap va vers leur destination
    keepExtras(p, s, to) {
      if (!s.extras || !s.extras.length) return;
      const lost = s.extras.filter(function (x) { return x.to !== to; });
      s.extras = s.extras.filter(function (x) { return x.to === to; });
      lost.forEach((x) => this.addLog('daily', p, p.name + ' : ' + (x.type === 'passager' ? M('le passager pour ') : x.type === 'courrier' ? M('le courrier pour ') : M('la caisse pour ')) + PORT[x.to].name + M(' reste à quai.')));
    }

    race() {
      const r = DAILY.raceFor(this.seed, this.day);
      r.winner = this.won && this.won.week === r.week ? this.won : null;
      return r;
    }

    emote(p, k, now) {
      if (!EMOTES[k]) return fail('Inconnu.');
      p.emote = { k: k, t: now };
      this.addLog('emote', p, p.name + ' ' + EMOTES[k] + '.');
      return { ok: true };
    }

    say(p, text, now) {
      text = cleanText(text);
      if (!text) return fail(M('Rien à dire.'));
      this.addLog('chat', p, text);
      return { ok: true };
    }

    assets(p) { return p.money + this.fleetValue(p) - (p.debt || 0); }
    // statut : 10 points par port desservi + 1 par port maîtrisé à la barre + 1 point par 4 000 pièces d'actifs
    status(p) {
      return Object.keys(p.visited).length * 10 + Object.keys(p.mastered || {}).length + Math.floor(this.assets(p) / 4000) + (p.rep || 0);
    }

    eventText(s) {
      const tr = s.trip; if (!tr || !tr.plan) return null;
      const pl = tr.plan;
      if (pl.event === 'naufrage') return M('un naufragé dérive sur un radeau droit devant : approche-toi et avance à sa vitesse, dans sa direction, pour le repêcher (prime ') + pl.detail.reward + M(' pièces).');
      return null;
    }

    arrive(p, s, now) {
      const tr = s.trip; s.trip = null; s.port = tr.to; s.actAt = now;
      p.stats.trips = (p.stats.trips || 0) + 1;
      const plan = tr.plan || {};
      const f = finOf(p);
      // la fraction de point reste au navire : un court trajet n'use pas un point entier
      const worn = (s.scrape || 0) + (tr.wear || 0) + ARRIVE_WEAR, points = Math.floor(worn);
      s.scrape = worn - points;
      let cond = s.cond - points;
      const extras = [];
      // champ ignoré (glaces ou hauts-fonds) : les remorqueurs d'office si la caisse suit, sinon la coque trinque
      const fld = tr.ice || tr.shoal, k = tr.ice ? ICE : SHOAL;
      if (fld && !fld.done) {
        if (p.money >= TUG_FEE) { this.charge(p, TUG_FEE, 'tugs'); extras.push(k.ignoredTug + ' (' + TUG_FEE + M(' pièces)')); }
        else { cond -= k.miss; extras.push(k.ignored + M(' : état −') + k.miss); }
      }
      if (s.contract && s.contract.to === s.port) {
        const c = s.contract; s.contract = null;
        let total = c.total;
        const late = c.due ? (tr.t1 - c.due) / this.dayMs : 0;
        if (late > 0) { total = Math.round(total * (1 - lateCut(late))); extras.push(M('livré avec ') + fmtDays(late) + M(' de retard : paiement −') + Math.round(lateCut(late) * 100) + ' %'); p.stats.late = (p.stats.late || 0) + 1; }
        else if (c.due) { extras.push(M('livré dans les délais')); p.stats.ontime = (p.stats.ontime || 0) + 1; }
        if (c.rats) { total = Math.round(total * (1 - RATS_CARGO)); extras.push(M('cargaison rongée par les rats')); }
        const g = GOOD[c.good];
        if (g && g.danger) { const n = 2 + (hashStr(this.seed + ':' + s.uid + ':' + (s.trips || 0)) % 4); cond -= n; extras.push(M('marchandise dangereuse : état −') + n); }
        const hrs = this.quayTime(s, c.good, c.qty), u = { t0: now, until: now + hrs, cargo: c, total: total };
        if (hrs > 0) { s.unload = u; extras.push(M('déchargement : ') + fmtDays(hrs / this.dayMs) + M(', paiement à la fin')); } else this.landed(p, s, u);
      }
      if (s.contra && s.contra.to === s.port) {
        const x = s.contra, rest = x.pay - x.adv; s.contra = null;
        p.money += rest; p.stats.profit += rest; f.extra += rest; p.trust = (p.trust || 0) + 1; p.heat = Math.min(100, (p.heat || 0) + 10); p.stats.smuggled = (p.stats.smuggled || 0) + 1;
        extras.push(M('un inconnu paie sans demander de reçu : +') + rest + M(' pièces'));
      }
      // passagers payants : débarqués et payés à l'arrivée ; moitié prix si les rats ou le retard s'en sont mêlés
      (s.pax || []).forEach((x) => {
        const late = !!(x.due && tr.t1 > x.due), rats = !!(s.rats || (s.unload && s.unload.cargo.rats)), pay = late || rats ? Math.round(x.fare / 2) : x.fare;
        p.money += pay; p.stats.profit += pay; f.extra += pay; p.stats.pax = (p.stats.pax || 0) + x.n;
        extras.push((late ? M('passagers arrivés trop tard, moitié prix') : rats ? M('passagers furieux à cause des rats, moitié prix') : M('passagers débarqués')) + ' (' + x.n + ') : +' + pay + M(' pièces'));
      });
      s.pax = [];
      // passagers, courrier, caisses : payés à destination (la douane peut saisir la caisse)
      (s.extras || []).forEach((x) => {
        if (x.to !== s.port) return;
        if (x.type === 'caisse' && x.roll < 30) { this.charge(p, x.pay, 'spend'); extras.push(M('la douane saisit la caisse : amende ') + x.pay + M(' pièces')); return; }
        p.money += x.pay; p.stats.profit += x.pay; f.extra += x.pay;
        extras.push((x.type === 'passager' ? M('passager débarqué') : x.type === 'courrier' ? M('courrier remis') : M('caisse livrée')) + ' : +' + x.pay + M(' pièces'));
      });
      s.extras = [];
      // quarantaine : le port est fermé par la fièvre, le navire attrape la maladie et est retenu
      if (tr.fever && !quarantined(this.seed, this.dayOf(now), s.port)) {
        s.quarantine = { until: this.dayOf(now) + QUARANTINE_DAYS };
        extras.push(M('fièvre à bord : navire retenu ') + QUARANTINE_DAYS + M(' jours en quarantaine'));
      }
      if (s.fuel < 0) s.fuel = 0;
      if (quarantined(this.seed, this.dayOf(now), s.port)) {
        cond -= QUARANTINE_COND;
        s.quarantine = { until: this.dayOf(now) + QUARANTINE_DAYS };
        extras.push(M('port en quarantaine (fièvre) : coque −') + QUARANTINE_COND + M(' %, navire retenu ') + QUARANTINE_DAYS + M(' jours'));
      }
      // un équipage mécontent ne remonte pas toujours à bord : il faut recruter
      if (moraleOf(s) < MORALE_LOW && MONDE.rnd(this.seed + ':desert:' + s.uid + ':' + (s.trips || 0)) < 0.25) {
        const fee = 10 * (WAGES[s.id] || 25);
        this.charge(p, fee, 'spend'); s.morale = moraleOf(s) + 5;
        this.addLog('crew', p, who(p, s) + M(' : des marins ont déserté à l\'escale, il faut en recruter d\'autres (') + fee + M(' pièces).'));
      }
      s.cond = Math.max(25, Math.round(cond));
      this.rev++;
      if (!p.visited[s.port]) {
        p.visited[s.port] = 1; p.stats.ports++;
        this.addLog('arrive', p, who(p, s) + M(' arrive à ') + PORT[s.port].name + M(' : nouveau port visité, +10 de réputation.') + (extras.length ? ' (' + extras.join(', ') + ')' : ''));
      } else {
        this.addLog('arrive', p, who(p, s) + M(' arrive à ') + PORT[s.port].name + M(' (état ') + s.cond + ' %).' + (extras.length ? ' (' + extras.join(', ') + ')' : ''));
      }
    }

    tick(now) {
      const day = this.dayOf(now);
      // serveur arrêté plusieurs jours : chaque jour manqué est joué, avec ses frais et ses intérêts
      if (this.day > 0 && day > this.day + 1) for (let d = this.day + 1; d < day; d++) this.tick(this.epoch + (d - 1) * this.dayMs);
      const newDay = day !== this.day;
      if (newDay) {
        this.day = day;
        this.rev++;
        this.log = this.log.filter(function (e) { return e.kind !== 'dawn'; });   // une seule ligne « nouveau jour » : la dernière
        this.addLog('dawn', null, M('Jour ') + day + M('. Nouvelles cargaisons et nouveaux navires à vendre.'));
        this.worldNews(day);
      }
      const d = this.diffNow();
      for (let i = 0; i < this.order.length; i++) {
        const p = this.players[this.order[i]];
        const f = finOf(p);
        this.ensureDaily(p);
        if (newDay && p.heat) p.heat = Math.max(0, p.heat - 1.5);   // la douane oublie, lentement
        // banque : intérêts composés sur la dette à chaque nouveau jour
        if (newDay && p.debt > 0) {
          const it = Math.max(1, Math.round(p.debt * d.interest));
          p.debt += it; f.interest += it;
        }
        // bureau : sans contrôle des comptes depuis trop longtemps, la caisse est pillée
        // sauf si toute la flotte est confiée à l'agent : il tient aussi les comptes
        const kept = p.ships.length > 0 && p.ships.every(function (s) { return s.agent; });
        if (kept) p.lastOffice = Math.max(p.lastOffice || 0, now - d.theftDays * this.dayMs);
        if (newDay && !kept && now - (p.lastOffice || 0) > d.theftDays * this.dayMs && p.money > 200) {
          const late = Math.floor((now - p.lastOffice) / this.dayMs) - d.theftDays;
          const rate = 0.01 + 0.02 * Math.min(1, late / 10);
          const loss = Math.min(p.money, Math.max(1, Math.round(p.money * rate)));
          p.money -= loss; f.theft += loss; p.unseenTheft = (p.unseenTheft || 0) + loss;
          this.addLog('office', p, M('On signale un vol dans la caisse de ') + p.company + ' : ' + loss + M(' pièces manquent. Vérifie les comptes au bureau.'));
        }
        for (let k = 0; k < p.ships.length; k++) {
          const s = p.ships[k];
          // coûts d'exploitation (taxes, gestion, équipage, sécurité) : débités chaque jour, sans journal
          if (newDay) {
            this.crewDay(p, s, now);
            const cost = opexFor(s, p.home, this.diff);
            if (cost > 0) this.charge(p, cost, 'opex');
          }
          this.quayWork(p, s, now);
          // quarantaine : la fièvre retombe, le navire peut repartir
          if (s.quarantine) {
            if (day >= s.quarantine.until) {
              s.quarantine = null;
              this.addLog('quarantine', p, p.name + M(' : la quarantaine est levée, ') + nomOf(s) + M(' peut repartir.'));
            }
          }
          // rats : un navire mal tenu à quai s'infeste (astuce du jeu : tenir le navire en bon état)
          if (!s.trip && !s.laidUp && !s.rats && ratsIn(this.seed, day, s.uid, s.cond)) {
            s.rats = 1;
            if (s.cond > 25) s.cond = Math.max(25, s.cond - RATS_HULL);
            if (s.contract) s.contract.rats = true;
            this.addLog('rats', p, who(p, s) + M(' : des rats se sont installés dans la cale (état ') + s.cond + M(' %). Ils rongent la cargaison : fais réparer le navire pour les chasser.'));
          }
          // fret au temps : chaque jour consomme un jour de contrat ; seuls les jours en mer sont payés
          if (newDay && s.time) {
            if (s.trip || s.lastActionDay === day - 1) s.time.paid += s.time.rate * shipCap(s);
            s.time.left -= 1;
            if (s.time.left <= 0) {
              const pay = s.time.paid; s.time = null;
              if (pay > 0) { p.money += pay; f.time += pay; p.stats.profit += pay; }
              this.addLog('unload', p, who(p, s) + M(' termine sa location : +') + pay + M(' pièces.'));
            }
          }
          this.agentWork(p, s, now);
          if (s.trip && !s.trip.enter) this.atSea(p, s, now);
          if (p.ships[k] !== s) { k--; continue; }   // coulé
          // incident en mer annoncé à mi-trajet
          if (s.trip && !s.trip.told && !s.trip.ev && now >= (s.trip.t0 + s.trip.t1) / 2) {
            s.trip.told = true;
            const txt = this.eventText(s);
            if (txt) this.addLog('event', p, who(p, s) + ' : ' + txt);
            if (s.trip.ice) this.addLog('ice', p, who(p, s) + M(' : des icebergs barrent la route. Passe entre eux en pilotant, ou paie des remorqueurs (') + TUG_FEE + M(' pièces). Si tu ne fais rien, les remorqueurs s\'en chargeront à l\'arrivée.'));
            else if (s.trip.shoal) this.addLog('shoal', p, who(p, s) + M(' : des bancs de sable barrent la route (') + s.trip.shoal.zone + M('). Passe entre eux en pilotant, ou paie des remorqueurs (') + TUG_FEE + M(' pièces). Si tu en touches un, le navire reste coincé et la coque est endommagée. Si tu ne fais rien, les remorqueurs s\'en chargeront à l\'arrivée.'));
          }
          // le capitaine a pris la barre dans un champ : le navire l'attend un moment devant
          const fld = s.trip && (s.trip.ice || s.trip.shoal);
          if (fld && fld.started && !fld.done && now >= s.trip.t1 && now < fld.started + FIELD_GRACE) s.trip.t1 = now + 60000;
        }
      }
      // l'entrée au port : le navire attend devant le port et doit accoster à la barre (manuel : « Entering a Harbor »)
      for (const id of this.order) {
        const p = this.players[id];
        for (const s of p.ships) {
          if (!s.trip) continue;
          if (!s.trip.enter) {
            if (s.trip.ev || now < s.trip.t1) continue;   // la mer a déjà été relevée jusqu'au port (atSea)
            s.trip.enter = { started: now };
            this.addLog('enter', p, who(p, s) + M(' est à l\'entrée du port de ') + PORT[s.trip.to].name + M(' : gare-le à quai toi-même, ou laisse faire les remorqueurs (') + TUG_FEE + M(' pièces).'));
            this.rev++;
            continue;
          }
          const en = s.trip.enter;
          if (!en.done && now >= en.started + this.graceMs()) {
            en.done = true;
            if (p.money >= TUG_FEE) {
              this.charge(p, TUG_FEE, 'tugs');
              this.addLog('enter', p, who(p, s) + M(' attend trop longtemps devant ') + PORT[s.trip.to].name + M(' : les remorqueurs du port le garent à quai (') + TUG_FEE + M(' pièces).'));
            } else {
              if (s.cond > 25) s.cond = Math.max(25, s.cond - 2);
              this.addLog('enter', p, who(p, s) + M(' attend trop longtemps devant ') + PORT[s.trip.to].name + M(' : le navire est accosté quand même, la coque a trinqué.'));
            }
            this.arrive(p, s, now);
          }
        }
      }
      // fortune du jour, une fois les frais et les arrivées comptés
      for (const id of this.order) {
        const p = this.players[id], h = p.hist, last = h.length ? h[h.length - 1][0] : 0;
        if (last < day) { h.push([day, this.assets(p)]); if (h.length > HIST_MAX) h.splice(1, 1); }   // on garde toujours le point de départ
      }
      if (this.minutes && !this.over && now >= this.endAt) {
        this.over = true; this.rev++;
        this.addLog('goal', null, M('Temps écoulé : la partie est terminée. Voici le classement final.'));
      }
    }

    pub(p, now, online) {
      const diff = this.diff, day = this.day, dayMs = this.dayMs, self = this;
      const ships = p.ships.map(function (s) {
        const md = shipModel(s);
        return {
          uid: s.uid, id: md.id, name: nomOf(s), model: md.name, cond: s.cond, fuel: s.fuel, fuelCap: md.fuelCap, conso: md.conso, thruster: !!md.thruster,
          rats: !!s.rats, quarantine: s.quarantine || null,
          quarantineLeft: s.quarantine ? Math.max(0, s.quarantine.until - day) : 0,
          cap: shipCap(s), speed: Math.round(shipSpeed(s) * 100) / 100,
          tradeIn: tradeInOf(s), repair: s.cond < 100 ? repairCostOf(s) : 0, value: shipValue(s),
          port: s.trip ? null : s.port, trip: s.trip, contract: s.contract, load: s.load || null, unload: s.unload || null, yard: s.yard || null, bunker: s.bunker || null, pax: s.pax || [], time: s.time, laidUp: !!s.laidUp,
          lastActionDay: s.lastActionDay || 0, actAt: s.actAt || 0, pay: s.pay || 'normal', morale: Math.round(moraleOf(s)), wages: wagesFor(s), worries: s.laidUp ? [] : self.crewWorries(p, s, now), cls: shipClass(s), opex: opexFor(s, p.home, diff),
          trips: s.trips || 0, extras: s.extras || [], contra: s.contra || null, agent: !!s.agent, agentAt: s.agent && s.idle != null ? s.idle + AGENT.wait * dayMs : 0, stuck: s.stuck || null,
        };
      });
      const s = this.shipOf(p);
      let ai = s ? p.ships.indexOf(s) : -1;
      const active = ai >= 0 ? ships[ai] : null;
      const here = this.portOf(p);
      const ports = Object.keys(p.visited);
      return {
        id: p.id, name: p.name, company: p.company, color: p.color, money: p.money, home: p.home,
        debt: p.debt || 0, credit: this.creditLimit(p), bust: this.isBust(p), fin: finOf(p),
        lastPort: p.lastPort || null, lastOfficeAge: now - (p.lastOffice || now),
        port: here, ships: ships, active: ai >= 0 ? ai : 0,
        ship: active, trip: active ? active.trip : null, contract: active ? active.contract : null,
        lastActionDay: active ? active.lastActionDay : 0,
        advance: active ? this.advanceFor(p, this.shipOf(p)) : 0,
        cap: active ? active.cap : 0, speed: active ? active.speed : 0, cls: active ? active.cls : 0,
        timeOffer: here ? timeOffersFor(this.seed, this.day, here) : null,
        fuelPrice: here ? fuelPriceFor(here, this.seed, this.day) : null,
        wrecks: p.wrecks || [],
        smuggle: active ? this.smuggleOffer(p) : null, heat: Math.round(p.heat || 0), trust: p.trust || 0,
        status: this.status(p), assets: this.assets(p), ports: ports.length, visited: ports,
        daily: p.daily && p.daily.day === this.day ? p.daily.items : [], rep: p.rep || 0,
        mastered: Object.keys(p.mastered || {}), flagFactor: flagFactor(p.home || START.port),
        emote: p.emote && now - p.emote.t < 8000 ? p.emote : null,
        online: !!(online && online.has(p.id)), stats: p.stats,
      };
    }

    // fromSeq : n'envoie que les entrées de journal postérieures (revue m7) ; null = journal complet
    snapshot(now, online, fromSeq) {
      const self = this;
      const snap = {
        v: 5, rev: this.rev, now: now, day: this.day, dayMs: this.dayMs, epoch: this.epoch, seed: this.seed,
        diff: this.diff, diffLabel: this.diffNow().label, minutes: this.minutes || 0, endAt: this.endAt || 0, over: !!this.over,
        dayLeft: this.dayMs - (((now - this.epoch) % this.dayMs) + this.dayMs) % this.dayMs,
        timeLeft: this.endAt ? Math.max(0, this.endAt - now) : 0,
        players: this.order.map(function (id) { return self.pub(self.players[id], now, online); }),
        market: this.market(), race: this.race(),
        quarantine: WORLD.PORTS.filter(function (pt) { return quarantined(self.seed, self.day, pt.id); }).map(function (pt) { return pt.id; }),
        log: (fromSeq === null || fromSeq === undefined) ? this.log : this.log.filter(function (e) { return e.id > fromSeq; }),
        logSeq: this.logSeq,
      };
      if (snap.over) {
        snap.ranking = snap.players.slice().sort(function (a, b) { return b.status - a.status || b.assets - a.assets; })
          .map(function (q) { return { id: q.id, company: q.company, name: q.name, color: q.color, status: q.status, assets: q.assets, ports: q.ports, mastered: q.mastered.length }; });
      }
      return snap;
    }
  }

  return { Game: Game, START: START, SHIPS: SHIPS, COLORS: COLORS, EMOTES: EMOTES, DIFFS: DIFFS, BFT: BFT, OPEX: OPEX, speedRange: speedRange, respeed: respeed,
    AGENT: AGENT, breachRisk: breachRisk, ALEAS: ALEAS, MONDE: MONDE, TRAFIC: TRAFIC, ofGood: ofGood, burnLeft: burnLeft, tankOf: tankOf, progress: progress, offersFor: offersFor, timeOffersFor: timeOffersFor, fuelPriceFor: fuelPriceFor, marketFor: marketFor,
    weatherFor: weatherFor, portWeather: portWeather, planTrip: planTrip, hullPerDay: hullPerDay, hullExpected: hullExpected, REPAIR: REPAIR, WAGES: WAGES, PAY: PAY, MORALE_LOW: MORALE_LOW, lateCut: lateCut, estimate: estimate, paxOffers: paxOffersFor, CABINS: CABINS, PAX: PAX, paxAboard: paxAboard, quayHours: quayHours, yardHours: yardHours, bunkerHours: bunkerHours, quayUntil: quayUntil, arrivalAfter: arrivalAfter, milesOf: milesOf, bftName: bftName, flagFactor: flagFactor, opexFor: opexFor,
    INTEREST: INTEREST, OFFICE_DAYS: OFFICE_DAYS, FLAG_FEE: FLAG_FEE, TUG_FEE: TUG_FEE, KNOTS: KNOTS,
    ICE_LAT: ICE_LAT, ICE_HIT: ICE_HIT, ICE_MAX_HITS: ICE_MAX_HITS, ICE_MISS: ICE_MISS, FIELD_GRACE: FIELD_GRACE, icyPts: icyPts,
    ENTER_GRACE: ENTER_GRACE,
    SHOAL_HIT: SHOAL_HIT, SHOAL_MISS: SHOAL_MISS, SHOALS: SHOALS, shoalPts: shoalPts,
    QUARANTINE_COND: QUARANTINE_COND, QUARANTINE_DAYS: QUARANTINE_DAYS, QUARANTINE_SPAN: QUARANTINE_SPAN, quarantined: quarantined,
    RATS_COND: RATS_COND, RATS_CARGO: RATS_CARGO, RATS_HULL: RATS_HULL, ratsIn: ratsIn,
    shipSpeed: shipSpeed, shipCap: shipCap, tradeInOf: tradeInOf, repairCostOf: repairCostOf, shipValue: shipValue, shipClass: shipClass,
    cleanName: cleanName, cleanCompany: cleanCompany, hashStr: hashStr, fmtDays: fmtDays };
});

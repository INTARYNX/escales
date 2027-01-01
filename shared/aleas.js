/* Les imprévus de mer : pannes, panne sèche, équipage, cargaison, rencontres, pirates et conflits.
   hazards() donne, pour chaque imprévu, une fréquence par jour calculée sur l'état réel du navire : coque, régime,
   mer, cargaison, zone. Chaque imprévu laisse le capitaine choisir entre du temps, de l'argent et du risque.
   Sans ordre à temps, le second applique la solution prudente. Chiffres à nous : le manuel n'en donne pas. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./monde.js'));
  else root.ALEAS = factory(root.MONDE);
})(typeof self !== 'undefined' ? self : this, function (MONDE) {
  'use strict';
  const M = (typeof module === 'object' && module.exports ? require('./i18n.js') : self.I18N).M;
  const I18N = typeof module === 'object' && module.exports ? require('./i18n.js') : self.I18N;
  const WAIT = 12;   // heures laissées au capitaine avant que le second décide
  const n = function (x) { return Math.round(x); };
  const zn = function (c) { return MONDE.ZONE[c.zone] ? MONDE.ZONE[c.zone].name : M('la zone'); };
  const za = function (c) { return MONDE.ZONE[c.zone] ? MONDE.ZONE[c.zone].at : M('dans la zone'); };
  /* c : { u: 1 % du prix du navire, cond, x: vitesse / croisière, bft, cargo, fp: prix du carburant, miss, left: heures de route restantes,
           nm: milles restants, kn, zone, zh: heures dans la zone, t: tension }
     option : k, label, cost(c), h(c) heures perdues, risk: texte, fx(c, r) : { text, h, money, hull %, cargo %, fuel (jours de conso), tank (unités), rep, fever, limp, mult, war }
     stop : le navire est arrêté tant que rien n'est décidé */
  const EV = {
    sec: { title: M('Panne sèche'), stop: true, def: 'ravit', text: function (c) { return M('Plus une goutte de carburant, à ') + n(c.nm) + M(' milles du port. Le navire dérive. Il manque ') + c.miss + M(' unités pour arriver, et tout le monde sait que tu n\'as pas le choix.'); }, opts: [
      { k: 'ravit', label: M('Se faire livrer du carburant en mer'), cost: function (c) { return n(c.miss * c.fp * 6 + 12 * c.u); }, h: function () { return 10; }, risk: M('carburant à six fois le prix, plus le déplacement'), fx: function (c) { return { tank: c.miss, text: M('Le ravitailleur est venu à couple. Tu repars, et tu as payé le prix fort.') }; } },
      { k: 'remorque', label: M('Se faire tirer jusqu\'au port'), cost: function (c) { return n(20 * c.u + 0.35 * c.u * c.nm / 6); }, h: function (c) { return Math.max(4, c.nm / 6 - c.left); }, risk: M('remorqué à 6 nœuds'), fx: function (c) { return { tank: c.miss, text: M('Le remorqueur de haute mer te tire vers le port à 6 nœuds.') }; } },
      { k: 'cargo', label: M('Demander à un cargo de passage'), cost: function (c) { return n(c.miss * c.fp * 2.5); }, h: function () { return 26; }, risk: M('une chance sur trois que personne ne s\'arrête'), fx: function (c, r) { return r < 0.67 ? { tank: c.miss, text: M('Un cargo t\'a cédé du carburant.') } : { tank: c.miss, h: 16, money: -n(c.miss * c.fp * 3.5 + 12 * c.u), text: M('Personne ne s\'est arrêté. Il a fallu appeler le ravitailleur quand même, au prix fort.') }; } }] },
    machine: { title: M('Panne de moteur'), stop: true, def: 'equipe', text: function (c) { return M('Un cylindre a lâché, le navire est arrêté.') + (c.cond < 70 ? M(' À ') + c.cond + M(' % d\'état, la machine était fatiguée.') : c.x > 1.05 ? M(' Le régime forcé n\'a pas aidé.') : ''); }, opts: [
      { k: 'equipe', label: M('Réparer avec l\'équipage'), cost: function (c) { return n(1.5 * c.u); }, h: function () { return 14; }, risk: M('une chance sur quatre de devoir recommencer'), fx: function (c, r) { return r < 0.75 ? { text: M('Le chef mécanicien a changé le piston, la machine tourne.') } : { h: 12, hull: 2, text: M('La réparation a cédé une première fois : douze heures de plus.') }; } },
      { k: 'pieces', label: M('Faire venir pièces et technicien'), cost: function (c) { return n(9 * c.u); }, h: function () { return 7; }, fx: function () { return { text: M('Le technicien est monté à bord avec les pièces : machine remise en état.') }; } },
      { k: 'limp', limp: 0.6, label: M('Repartir au ralenti, moteur abîmé'), h: function () { return 3; }, risk: M('pas plus de 60 % de la vitesse de croisière jusqu\'au port'), fx: function () { return { limp: 0.6, hull: 2, text: M('Le navire repart, bridé à 60 % de sa vitesse de croisière jusqu\'au port.') }; } }] },
    noir: { title: M('Panne électrique'), stop: true, def: 'secours', text: function () { return M('Les génératrices ont disjoncté : plus de lumière, plus de radar, plus de barre.'); }, opts: [
      { k: 'secours', label: M('Réparer avant de repartir'), cost: function (c) { return n(c.u); }, h: function () { return 6; }, fx: function () { return { text: M('Le courant est revenu.') }; } },
      { k: 'vite', label: M('Repartir sur le petit moteur de secours'), h: function () { return 1; }, risk: M('une chance sur quatre qu\'il lâche'), fx: function (c, r) { return r < 0.75 ? { text: M('Le groupe de secours a tenu.') } : { h: 12, money: -n(4 * c.u), hull: 3, text: M('Le groupe de secours a grillé à son tour : douze heures dans le noir et une génératrice à remplacer.') }; } }] },
    barre: { title: M('Gouvernail en panne'), stop: true, def: 'repare', text: function (c) { return M('Le gouvernail ne répond plus') + (c.bft >= 8 ? M(', en plein gros temps') : '') + '.'; }, opts: [
      { k: 'repare', label: M('S\'arrêter et réparer le gouvernail'), cost: function (c) { return n(2 * c.u); }, h: function (c) { return c.bft >= 8 ? 13 : 9; }, fx: function () { return { text: M('La barre répond de nouveau.') }; } },
      { k: 'main', limp: 0.7, label: M('Diriger à la main, avec des cordages'), h: function () { return 2; }, risk: M('pas plus de 70 % de la vitesse de croisière jusqu\'au port'), fx: function () { return { limp: 0.7, text: M('Quatre hommes au palan se relaient : pas plus de 70 % de la vitesse de croisière.') }; } }] },
    mazout: { title: M('Mauvais carburant'), def: 'filtre', text: function () { return M('Le carburant du dernier port est plein d\'eau et de boue. Les filtres se bouchent.'); }, opts: [
      { k: 'filtre', label: M('S\'arrêter et nettoyer le carburant'), cost: function (c) { return n(0.5 * c.u); }, h: function () { return 7; }, fx: function () { return { fuel: 0.6, text: M('Soute purgée : une partie du carburant est perdue.') }; } },
      { k: 'force', label: M('Continuer comme ça'), risk: M('quatre chances sur dix d\'abîmer le moteur'), fx: function (c, r) { return r < 0.6 ? { text: M('La machine a toussé, mais elle a tenu.') } : { h: 15, money: -n(4 * c.u), hull: 3, text: M('Injecteurs encrassés : quinze heures d\'arrêt et des pièces à changer.') }; } }] },
    feu: { title: M('Incendie en machine'), def: 'co2', text: function (c) { return M('Une fuite d\'huile s\'est enflammée sur l\'échappement.') + (c.danger ? M(' Avec une cargaison dangereuse à côté.') : ''); }, wait: 6, opts: [
      { k: 'co2', label: M('Arrêter le moteur et étouffer le feu'), cost: function (c) { return n(3 * c.u); }, h: function () { return 11; }, fx: function () { return { hull: 2, text: M('Le feu est étouffé, la machine a refroidi puis redémarré.') }; } },
      { k: 'lance', label: M('Éteindre le feu sans s\'arrêter'), risk: M('quatre chances sur dix que le feu s\'étende'), fx: function (c, r) { return r < 0.6 ? { hull: 1, text: M('Feu maîtrisé à la lance, sans perdre une heure.') } : { h: 18, hull: c.danger ? 18 : 11, cargo: c.danger ? 30 : 0, money: -n(6 * c.u), text: M('Le feu a gagné le compartiment voisin : gros dégâts.') }; } }] },
    fuite: { title: M('L\'eau entre dans la coque'), def: 'colmate', text: function (c) { return M('L\'eau monte dans la cale') + (c.bft >= 8 ? M(' : la mer a fait sauter une tôle.') : M(' : une tôle rouillée a cédé.')); }, wait: 6, opts: [
      { k: 'colmate', label: M('Ralentir et boucher le trou'), cost: function (c) { return n(c.u); }, h: function () { return 8; }, fx: function () { return { hull: 1, text: M('La brèche est colmatée, les pompes ont repris le dessus.') }; } },
      { k: 'pompe', label: M('Continuer en pompant l\'eau'), risk: M('coque −5 %, et une chance sur trois de mouiller la cargaison'), fx: function (c, r) { return { hull: 5, cargo: r < 0.33 ? 20 : 0, text: r < 0.33 && c.cargo ? M('Les pompes n\'ont pas suffi : une partie de la cargaison est trempée.') : M('Les pompes ont tenu jusqu\'au bout.') }; } }] },
    helice: { title: M('Filet dans l\'hélice'), stop: true, def: 'plongeur', text: function () { return M('Un filet perdu s\'est enroulé autour de l\'hélice.'); }, opts: [
      { k: 'plongeur', label: M('Envoyer un plongeur'), cost: function (c) { return n(0.8 * c.u); }, h: function (c) { return c.bft >= 7 ? 10 : 5; }, fx: function () { return { text: M('Le plongeur a dégagé l\'hélice.') }; } },
      { k: 'force', label: M('Forcer le moteur pour arracher le filet'), risk: M('une chance sur deux d\'abîmer l\'hélice'), fx: function (c, r) { return r < 0.5 ? { text: M('Le filet a cédé.') } : { h: 14, hull: 5, money: -n(4 * c.u), text: M('Le joint d\'arbre est touché : réparation de fortune.') }; } }] },
    arrimage: { title: M('La cargaison bouge'), def: 'arrime', text: function (c) { return M('Force ') + c.bft + M(' : les attaches ont lâché, le navire penche.'); }, wait: 6, opts: [
      { k: 'arrime', label: M('S\'arrêter et rattacher la cargaison'), h: function () { return 8; }, fx: function () { return { text: M('La cargaison est réarrimée.') }; } },
      { k: 'tient', label: M('Continuer sans rien faire'), risk: M('une chance sur deux de perdre une partie de la cargaison'), fx: function (c, r) { return r < 0.5 ? { text: M('La cargaison a tenu.') } : { cargo: 15 + n(20 * (r - 0.5) * 2), hull: 2, text: M('Une partie de la cargaison est écrasée ou passée par-dessus bord.') }; } }] },
    froid: { title: M('Panne de froid'), def: 'repare', text: function () { return M('La chambre froide remonte en température. La cargaison ne tiendra pas longtemps.'); }, wait: 8, opts: [
      { k: 'repare', label: M('Réparer tout de suite'), cost: function (c) { return n(2 * c.u); }, h: function () { return 4; }, fx: function () { return { cargo: 4, text: M('Le froid est revenu, presque à temps.') }; } },
      { k: 'fonce', label: M('Continuer sans froid'), risk: M('la perte dépend du temps qui reste'), fx: function (c) { return { cargo: Math.min(70, 8 + n(c.left / 24 * 6)), text: M('Une partie de la cargaison a tourné avant le port.') }; } }] },
    rats: { title: M('Des rats à bord'), def: 'poison', text: function (c) { return M('Ils sortent de la cale.') + (c.cond < 70 ? M(' Un navire à ') + c.cond + M(' % d\'état, c\'est un palace.') : M(' Ils ont embarqué au dernier port.')); }, opts: [
      { k: 'poison', label: M('Tuer les rats'), cost: function (c) { return n(1.5 * c.u); }, h: function () { return 3; }, fx: function () { return { text: M('Cale dératisée.') }; } },
      { k: 'laisse', label: M('Laisser faire'), risk: M('cargaison rongée, et la fièvre une fois sur quatre'), fx: function (c, r) { return { cargo: 14, fever: r < 0.25, text: r < 0.25 ? M('Les rats ont rongé la cargaison, et des marins ont la fièvre : ce sera la quarantaine au port.') : M('Les rats ont rongé une partie de la cargaison.') }; } }] },
    fievre: { title: M('Fièvre à bord'), def: 'isole', text: function () { return M('Trois marins sont couchés avec une forte fièvre.'); }, opts: [
      { k: 'isole', label: M('Isoler les malades et continuer plus lentement'), cost: function (c) { return n(0.6 * c.u); }, h: function () { return 7; }, risk: M('une chance sur dix de quarantaine à l\'arrivée'), fx: function (c, r) { return r < 0.1 ? { fever: true, text: M('La fièvre s\'est étendue malgré l\'isolement : quarantaine à l\'arrivée.') } : { text: M('Les malades vont mieux.') }; } },
      { k: 'cache', label: M('Ne rien changer'), risk: M('une chance sur deux de quarantaine à l\'arrivée'), fx: function (c, r) { return r < 0.5 ? { text: M('La fièvre est retombée toute seule.') } : { fever: true, rep: -1, text: M('Tout l\'équipage y passe : le port est prévenu, ce sera la quarantaine.') }; } }] },
    malade: { title: M('Un marin gravement malade'), def: 'helico', text: function () { return M('L\'appendicite, sans doute. Il lui faut un chirurgien.'); }, wait: 6, opts: [
      { k: 'helico', label: M('Rejoindre l\'hélicoptère de secours'), cost: function (c) { return n(300 + 1.5 * c.u); }, h: function () { return 6; }, fx: function () { return { rep: 1, text: M('Le marin est opéré à terre, il s\'en sortira. L\'équipage s\'en souviendra.') }; } },
      { k: 'radio', label: M('Le soigner par radio'), risk: M('une chance sur trois que ça tourne mal'), fx: function (c, r) { return r < 0.67 ? { text: M('Les antibiotiques ont suffi, le médecin de garde a guidé le second.') } : { h: 9, money: -n(500 + 3 * c.u), rep: -3, text: M('Son état s\'est aggravé : évacuation d\'urgence, et on en parle dans tous les ports.') }; } }] },
    mayday: { title: 'Mayday', def: 'aide', text: function (c) { return M('Un chalutier coule, à une cinquantaine de milles. ') + (c.bft >= 8 ? M('La mer est mauvaise. ') : '') + M('Tu es le navire le plus proche.'); }, wait: 6, opts: [
      { k: 'aide', label: M('Aller les secourir'), h: function (c) { return 7 + 50 / Math.max(5, c.kn); }, risk: M('le carburant du détour est pour toi'), fx: function (c) { return { fuel: 0.5, rep: 4, hull: c.bft >= 8 ? 2 : 0, text: M('Six marins sauvés. La date limite de livraison, elle, n\'a pas attendu.') }; } },
      { k: 'relais', label: M('Transmettre l\'appel par radio et continuer'), risk: M('l\'obligation de secours existe : ta réputation en dépend'), fx: function (c, r) { return r < 0.5 ? { rep: -2, text: M('Un autre navire est arrivé à temps. On a noté que tu étais plus près.') } : { rep: -6, money: -n(4 * c.u), text: M('Personne n\'est arrivé à temps. Enquête, amende, et ton nom dans la presse.') }; } }] },
    remorque: { title: M('Un cargo en panne demande qu\'on le tire'), def: 'non', text: function () { return M('Machine morte, il dérive vers la côte. Son armateur promet une prime d\'assistance.'); }, wait: 6, opts: [
      { k: 'oui', label: M('Le tirer jusqu\'à un endroit sûr'), h: function () { return 20; }, risk: M('une fois sur quatre, le câble casse : pas de prime'), fx: function (c, r) { return r < 0.75 ? { fuel: 1, rep: 2, money: n(14 * c.u + 500), text: M('Cargo remis à un remorqueur : prime d\'assistance encaissée.') } : { fuel: 1, rep: 1, hull: 3, text: M('La remorque a cassé en fouettant la poupe. Pas de résultat, pas de prime.') }; } },
      { k: 'non', label: M('Prévenir les remorqueurs et continuer'), fx: function () { return { text: M('Un remorqueur s\'en est chargé.') }; } }] },
    clandestin: { title: M('Un passager clandestin'), def: 'declare', text: function () { return M('Un marin l\'a trouvé derrière les sacs, affamé.'); }, opts: [
      { k: 'declare', label: M('Le nourrir et le déclarer'), cost: function (c) { return n(250 + 0.8 * c.u); }, h: function () { return 3; }, fx: function () { return { rep: 1, text: M('Les autorités le prennent en charge à l\'arrivée. Paperasse et frais de rapatriement.') }; } },
      { k: 'tait', label: M('N\'en parler à personne'), risk: M('amende lourde une fois sur trois'), fx: function (c, r) { return r < 0.67 ? { text: M('Il a filé au port sans un mot.') } : { h: 5, money: -n(1200 + 4 * c.u), rep: -2, text: M('La police l\'a trouvé : amende et navire fouillé.') }; } }] },
    brume: { title: M('Brume épaisse'), def: 'lent', text: function () { return M('On ne voit plus l\'avant du navire, et il y a du monde autour, d\'après le radar.'); }, wait: 6, opts: [
      { k: 'lent', label: M('Ralentir et sonner la corne de brume'), h: function () { return 6; }, fx: function () { return { fuel: -0.1, text: M('Brume traversée au ralenti.') }; } },
      { k: 'radar', label: M('Garder la vitesse en suivant le radar'), risk: M('collision une fois sur huit'), fx: function (c, r) { return r < 0.875 ? { text: M('Brume traversée sans perdre une minute.') } : { h: 14, hull: 14, money: -n(5 * c.u), rep: -2, text: M('Abordage avec un caboteur : étrave enfoncée, et les torts sont pour toi.') }; } }] },
    greve: { title: M('Grève des pilotes à l\'arrivée'), def: 'attend', text: function () { return M('Le port tourne au ralenti. Les navires font la queue au mouillage.'); }, opts: [
      { k: 'attend', label: M('Prendre son tour'), h: function () { return 18; }, fx: function () { return { text: M('La file a fini par avancer.') }; } },
      { k: 'paie', label: M('Payer un passage prioritaire'), cost: function (c) { return n(400 + 4 * c.u); }, h: function () { return 3; }, fx: function () { return { text: M('Passage prioritaire obtenu.') }; } }] },
    homme: { title: M('Un homme à la mer'), def: 'retour', wait: 6, text: function (c) { return M('Le matelot de quart a crié.') + (c.bft >= 7 ? M(' Avec ces creux, on ne voit déjà plus sa tête.') : M(' La bouée est partie, il est quelque part derrière.')); }, opts: [
      { k: 'retour', label: M('Faire demi-tour et chercher'), h: function (c) { return c.bft >= 7 ? 9 : 4; }, risk: M('trois chances sur quatre de le retrouver'), fx: function (c, r) { return r < 0.75 ? { rep: 3, text: M('Retrouvé, transi, vivant. Le cuisinier a ouvert la bonne bouteille.') } : { h: 8, rep: 1, text: M('Cherché jusqu\'à la nuit, sans le retrouver. Personne ne te le reprochera.') }; } },
      { k: 'signale', label: M('Donner la position à la radio et continuer'), risk: M('personne ne l\'oubliera'), fx: function () { return { rep: -9, text: M('Le journal de bord dit l\'heure et la position. L\'équipage ne te parle plus.') }; } }] },
    refugies: { title: M('Un bateau de réfugiés'), def: 'embarque', wait: 6, text: function () { return M('Une barque de bois, soixante personnes, plus d\'eau depuis trois jours. D\'autres cargos sont passés sans s\'arrêter.'); }, opts: [
      { k: 'embarque', label: M('Les prendre à bord'), cost: function (c) { return n(300 + 1.5 * c.u); }, h: function () { return 6; }, risk: M('le port d\'arrivée peut refuser de les débarquer'), fx: function (c, r) { return r < 0.6 ? { rep: 7, text: M('Tout le monde est à bord, et débarquera au port sous la garde des Nations unies.') } : { h: 26, rep: 8, text: M('Le port a refusé le débarquement pendant une journée entière avant de céder.') }; } },
      { k: 'vivres', label: M('Donner eau, vivres et carburant'), cost: function (c) { return n(150 + 0.5 * c.u); }, h: function () { return 2; }, fx: function () { return { rep: 1, text: M('La barque repart avec de quoi tenir quatre jours.') }; } },
      { k: 'passe', label: M('Passer au large'), risk: M('ça se saura'), fx: function () { return { rep: -7, text: M('Un photographe était sur un autre navire. Ton nom est dans le journal.') }; } }] },
    vague: { title: M('Le baromètre s\'effondre'), def: 'cape', wait: 6, text: function (c) { return M('Force ') + c.bft + M('. Des murs d\'eau de quinze mètres arrivent par le travers.'); }, opts: [
      { k: 'cape', label: M('Ralentir et affronter les vagues de face'), h: function () { return 11; }, fx: function () { return { hull: 2, text: M('Le navire a fait le dos rond jusqu\'à ce que ça passe.') }; } },
      { k: 'cap', label: M('Continuer à pleine vitesse'), risk: M('une fois sur trois, une vague géante : gros dégâts'), fx: function (c, r) { return r < 0.67 ? { hull: 4, text: M('Ça a tapé dur, mais le navire est passé.') } : { hull: 15, cargo: 22, h: 8, money: -n(3 * c.u), text: M('Une vague scélérate a couché le navire : passerelle inondée, cargaison ravagée.') }; } }] },
    paie: { title: M('L\'équipage réclame sa paie'), def: 'promet', text: function () { return M('La caisse est vide et ils le savent. Le chef mécanicien a posé sa clé sur la table.'); }, opts: [
      { k: 'paie', label: M('Payer, quitte à s\'endetter'), cost: function (c) { return n(300 + 2 * c.u); }, fx: function () { return { rep: 1, text: M('Payés. La machine tourne rond.') }; } },
      { k: 'promet', label: M('Promettre pour l\'arrivée'), risk: M('grève du zèle une fois sur deux'), fx: function (c, r) { return r < 0.5 ? { text: M('Ils te croient. Cette fois.') } : { h: 12, rep: -2, text: M('Grève du zèle : douze heures à tourner en rond.') }; } }] },
    fantome: { title: M('Un cargo sans équipage'), def: 'signale', wait: 8, text: function () { return M('Feux éteints, canots partis, café froid sur la passerelle. Rien à la radio.'); }, opts: [
      { k: 'aborde', label: M('Envoyer une équipe à bord'), h: function () { return 11; }, risk: M('une fortune, ou une mauvaise surprise'), fx: function (c, r) { return r < 0.35 ? { money: n(1500 + 32 * c.u), text: M('Machine intacte : le navire est ramené sous remorque et le tribunal t\'accorde le sauvetage.') } : r < 0.7 ? { text: M('Tout ce qui valait quelque chose était déjà parti.') } : r < 0.85 ? { fever: true, text: M('L\'équipage avait fui une épidémie. Tes hommes l\'ont ramenée : quarantaine à l\'arrivée.') } : { hull: 6, money: -n(2 * c.u), text: M('Une explosion de gaz dans la cale : canot perdu, coque marquée.') }; } },
      { k: 'signale', label: M('Le signaler par radio et continuer'), fx: function () { return { rep: 1, text: M('Position transmise aux autorités.') }; } }] },
    sousmarin: { title: M('Un périscope à tribord'), def: 'rien', wait: 6, text: function () { return M('Puis un kiosque noir, sans numéro. Il t\'observe dix minutes et replonge.'); }, opts: [
      { k: 'signale', label: M('Prévenir la marine'), risk: M('prime de renseignement, ou longues questions'), fx: function (c, r) { return r < 0.6 ? { money: n(700 + 2 * c.u), rep: 1, text: M('Un monsieur en civil a payé pour la position et le cap.') } : { h: 13, text: M('Un patrouilleur t\'a arrêté pour interroger l\'équipage. Treize heures.') }; } },
      { k: 'rien', label: M('N\'avoir rien vu'), fx: function () { return { text: M('Il ne s\'est rien passé. C\'est écrit dans le journal de bord.') }; } }] },
    ballots: { title: M('Des ballots flottants'), def: 'laisse', wait: 6, text: function () { return M('Une vingtaine, emballés dans du plastique. Quelqu\'un les a jetés d\'un avion, et quelqu\'un va venir les chercher.'); }, opts: [
      { k: 'garde', label: M('En garder quelques-uns'), h: function () { return 2; }, risk: M('de la contrebande à bord, à passer sous le nez de la douane'), fx: function () { return { contra: 'prise', text: M('Les ballots sont cachés dans un ballast. Il reste à les passer au port.') }; } },
      { k: 'appelle', label: M('Appeler les garde-côtes'), h: function () { return 5; }, fx: function () { return { rep: 3, money: 600, text: M('Les garde-côtes ont tout repêché, avec une prime et une poignée de main.') }; } },
      { k: 'laisse', label: M('Ne toucher à rien'), fx: function () { return { text: M('Cap maintenu. Une vedette rapide est passée derrière toi, une heure plus tard.') }; } }] },
    douane: { title: M('La douane monte à bord'), stop: true, def: 'fouille', wait: 6, text: function (c) { return M('Une vedette t\'attendait devant le port. Tu transportes ') + c.contra + M(', et le chien a l\'air en forme.'); }, opts: [
      { k: 'fouille', label: M('Laisser fouiller, la cachette est bonne'), h: function () { return 5; }, risk: function (c) { return pct(c.found, 0.5) + M(' % de risque qu\'ils trouvent') + fineText(c); }, fx: function (c, r) { return r >= (c.found || 0.5) ? { text: M('Ils ont cherché quatre heures. Le chien aussi. Rien.') } : { h: 48, contra: 'saisie', text: M('Ils ont dévissé la bonne plaque.') }; } },
      { k: 'payer', label: M('Glisser une enveloppe'), cost: function (c) { return n(c.pay * 0.35); }, h: function () { return 1; }, risk: function (c) { return pct(c.honest, 0.25) + M(' % de risque qu\'il soit honnête') + fineText(c); }, fx: function (c, r) { return r >= (c.honest || 0.25) ? { text: M('L\'enveloppe a disparu dans une manche. Bonne escale, commandant.') } : { h: 60, contra: 'saisie', rep: -3, text: M('Il était honnête. Tentative de corruption en plus du reste.') }; } },
      { k: 'jette', label: M('Tout jeter par-dessus bord'), h: function () { return 1; }, risk: function (c) { return M('sans risque, mais il faudra rembourser l\'expéditeur au double') + (c.adv ? ' : ' + c.adv.toLocaleString('fr-FR') + M(' pièces') : ''); }, fx: function () { return { contra: 'jetee', text: M('Tout est au fond. L\'expéditeur, lui, est toujours à terre.') }; } }] },
    naufrage: { title: M('Le navire sombre'), stop: true, def: 'echoue', wait: 6, text: function (c) { return M('La coque, à ') + c.cond + M(' % d\'état, s\'est ouverte') + (c.bft >= 8 ? M(' dans la tempête') : '') + M('. L\'eau gagne sur les pompes et l\'étrave s\'enfonce.'); }, opts: [
      { k: 'pompes', label: M('Se battre pour le navire'), cost: function (c) { return n(3 * c.u); }, h: function () { return 20; }, risk: M('plus d\'une chance sur deux de le perdre'), fx: function (c, r) { return r < 0.45 ? { hull: -4, rep: 2, text: M('Vingt heures aux pompes, un paillet sur la brèche : il flotte encore. Au chantier, vite.') } : { sink: true, text: M('Les pompes ont calé l\'une après l\'autre. L\'équipage a eu le temps de gagner les canots.') }; } },
      { k: 'echoue', label: M('Le poser exprès sur un banc de sable'), cost: function (c) { return n(10 * c.u); }, h: function () { return 40; }, risk: M('une fois sur quatre, il sombre avant'), fx: function (c, r) { return r < 0.75 ? { cargo: 30, text: M('Posé sur le sable, vidé, rapiécé, déséchoué par deux remorqueurs.') } : { sink: true, text: M('Le haut-fond était à deux milles. Il a coulé avant.') }; } },
      { k: 'quitte', label: M('Abandonner le navire'), risk: M('tout l\'équipage est sauvé, le navire et sa cargaison sont perdus'), fx: function () { return { sink: true, rep: 2, text: M('Canots à la mer. Tout l\'équipage est sauf et regarde le navire s\'en aller.') }; } }] },
    bagarre: { title: M('Bagarre dans le poste d\'équipage'), def: 'calme', wait: 6, text: function (c) { return M('Les couteaux ne sont pas loin. Moral de l\'équipage : ') + n(c.morale) + M(' sur 100.'); }, opts: [
      { k: 'calme', label: M('Ouvrir une caisse et faire la paix'), cost: function (c) { return n(100 + 0.5 * c.u); }, h: function () { return 1; }, fx: function () { return { morale: 10, text: M('Tout le monde a trinqué. Jusqu\'à la prochaine fois.') }; } },
      { k: 'fers', label: M('Enfermer les meneurs dans leur cabine'), h: function () { return 5; }, risk: M('le navire tourne à effectif réduit, et on s\'en souviendra'), fx: function () { return { morale: -8, text: M('Les meneurs sont consignés. Le silence à table est glacial.') }; } }] },
    mutinerie: { title: M('Grève à bord'), stop: true, def: 'prime', text: function (c) { return M('L\'équipage a stoppé la machine. Moral : ') + n(c.morale) + M(' sur 100.'); }, opts: [
      { k: 'prime', label: M('Accorder une prime'), cost: function (c) { return n(200 + 3 * c.u); }, h: function () { return 3; }, fx: function () { return { morale: 30, text: M('La prime est sur la table, la machine repart.') }; } },
      { k: 'parler', label: M('Négocier autour d\'un café'), h: function () { return 12; }, risk: M('une chance sur deux d\'y passer une journée de plus'), fx: function (c, r) { return r < 0.5 ? { morale: 15, text: M('Des promesses, du café, et le travail a repris.') } : { h: 24, morale: -5, text: M('Un jour et demi de palabres avant que quelqu\'un retourne à la machine.') }; } },
      { k: 'menace', label: M('Menacer de les débarquer'), h: function () { return 2; }, risk: M('une chance sur deux de sabotage'), fx: function (c, r) { return r < 0.5 ? { morale: -10, text: M('Ils ont repris leur poste, les dents serrées.') } : { h: 10, hull: 6, morale: -15, text: M('Une vanne « oubliée » ouverte pendant la nuit : salle des machines inondée.') }; } }] },
    // ---- zones à risque
    zone: { title: M('Zone à risque droit devant'), def: 'convoi', text: function (c) { return M('La route traverse ') + zn(c) + ' : ' + MONDE.levelOf(c.t) + ' (' + n(c.t) + M(' sur 100), environ ') + n(c.zh) + M(' heures de traversée.') + (MONDE.ZONE[c.zone].kind === 'pirates' ? M(' Les pirates visent les navires lents.') : M(' Des navires marchands y ont été visés.')); }, opts: [
      { k: 'droit', label: M('Traverser tout droit'), risk: M('risque entier'), fx: function () { return { mult: 1, text: M('Cap maintenu à travers la zone.') }; } },
      { k: 'convoi', label: M('Attendre un convoi escorté'), cost: function (c) { return n(1.2 * c.u); }, h: function () { return 16; }, risk: M('risque divisé par quatre'), fx: function () { return { mult: 0.25, text: M('Le navire a pris sa place dans le convoi.') }; } },
      { k: 'large', label: M('Passer au large'), h: function (c) { return 5 + c.zh * 0.3; }, risk: M('risque divisé par deux, carburant en plus'), fx: function (c) { return { mult: 0.5, fuel: (5 + c.zh * 0.3) / 24, text: M('Route tracée au large, plus longue.') }; } },
      { k: 'noir', label: M('Passer de nuit, feux éteints et radio muette'), risk: M('risque réduit d\'un tiers, mais un navire invisible attire les soupçons'), fx: function (c, r) { return r < 0.85 ? { mult: 0.67, text: M('Passé dans le noir, sans un mot à la radio.') } : { mult: 0.67, h: 8, money: -n(3 * c.u), rep: -1, text: M('Un garde-côte a repéré ce navire sans feux : contrôle et amende.') }; } }] },
    pirates: { title: M('Des vedettes rapides à l\'arrière'), def: 'citadelle', wait: 6, text: function (c) { return M('Deux embarcations remontent dans ton sillage. Tu files ') + c.kn + M(' nœuds.'); }, opts: [
      { k: 'fuite', label: M('Pleine vitesse et zigzags'), risk: M('plus le navire est rapide, plus ça marche'), fx: function (c, r) { return r < Math.max(0.25, Math.min(0.92, (c.top - 5) / 12)) ? { fuel: 0.4, hull: 1, text: M('Les vedettes ont abandonné la poursuite.') } : { war: true, h: 30, hull: 5, money: -n(400 + 13 * c.u), rep: 0, text: M('Ils sont montés à bord : navire pillé, rançon payée, une journée perdue.') }; } },
      { k: 'citadelle', label: M('Enfermer l\'équipage à l\'abri et appeler la marine'), h: function () { return 14; }, risk: M('ils peuvent piller avant l\'arrivée de la marine'), fx: function (c, r) { return r < 0.6 ? { war: true, hull: 2, text: M('Les pirates sont repartis avant l\'arrivée de la frégate.') } : { war: true, hull: 4, cargo: 12, money: -n(2 * c.u), text: M('Ils ont vidé le coffre et une partie de la cargaison avant de fuir.') }; } },
      { k: 'paie', label: M('Négocier un passage'), cost: function (c) { return n(300 + 5 * c.u); }, h: function () { return 2; }, fx: function () { return { rep: -1, text: M('Ils ont pris l\'argent. Ils reviendront, chez toi ou chez un autre.') }; } }] },
    sommation: { title: M('Un navire de guerre te somme de stopper'), def: 'stoppe', wait: 6, text: function (c) { return M('Il veut inspecter ta cargaison avant de te laisser passer ') + za(c) + '.'; }, opts: [
      { k: 'stoppe', label: M('S\'arrêter et montrer les papiers'), h: function (c) { return c.danger ? 20 : 11; }, risk: M('une fois sur dix, navire retenu'), fx: function (c, r) { return c.contra && r > 0.6 ? { war: true, h: 40, contra: 'saisie', text: M('Ils ont trouvé ') + c.contra + M(' derrière une fausse cloison.') } : r < 0.9 ? { text: M('Papiers en règle, route libre.') } : { war: true, h: 60, money: -n(4 * c.u), text: M('Navire dérouté et retenu soixante heures, puis relâché contre une caution.') }; } },
      { k: 'ignore', label: M('Continuer sans répondre'), risk: M('quatre fois sur dix, des tirs'), fx: function (c, r) { return r < 0.6 ? { rep: -1, text: M('Ils n\'ont pas insisté.') } : { war: true, h: 22, hull: 16, money: -n(3 * c.u), rep: -2, text: M('Tirs dans la passerelle et la cheminée. Le navire a été fouillé quand même.') }; } }] },
    loran: { title: M('Radionavigation brouillée'), def: 'sextant', wait: 6, text: function (c) { return I18N.cap(za(c)) + M(', le Loran donne une position à quarante milles de la précédente. Quelqu\'un brouille les ondes.'); }, opts: [
      { k: 'sextant', label: M('Ralentir et se repérer aux étoiles'), h: function () { return 7; }, fx: function () { return { text: M('Position tenue à l\'ancienne jusqu\'à la sortie du brouillage.') }; } },
      { k: 'estime', label: M('Continuer au jugé'), risk: M('une fois sur six, le navire se coince sur un banc de sable'), fx: function (c, r) { return r < 0.84 ? { text: M('L\'estime était bonne.') } : { h: 20, hull: 13, money: -n(6 * c.u), text: M('Coincé sur un banc de sable : remorqueurs et tôles pliées.') }; } }] },
    frappe: { title: M('Le navire est touché'), stop: true, def: 'lutte', wait: 6, text: function (c) { return (c.mine ? M('Une mine dérivante a explosé contre la coque') : M('Un missile a frappé l\'arrière')) + ', ' + za(c) + M('. Il y a le feu et de l\'eau.'); }, opts: [
      { k: 'lutte', label: M('Éteindre, réparer et repartir'), cost: function (c) { return n(3 * c.u); }, h: function () { return 16; }, risk: M('les dégâts vont du simple au double'), fx: function (c, r) { return { war: true, hull: 14 + n(14 * r), cargo: r > 0.6 ? 20 : 0, text: M('Feu éteint, brèche fermée. Le navire repart, blessé.') }; } },
      { k: 'secours', label: M('Demander l\'assistance d\'un remorqueur militaire'), cost: function (c) { return n(9 * c.u); }, h: function () { return 26; }, fx: function () { return { war: true, hull: 14, text: M('Escorté et réparé au mouillage, puis renvoyé en route.') }; } }] },
  };

  // Fréquence de chaque imprévu, par jour de mer. s : { cond, x, bft, cargo, danger, perish, e: part du trajet, sick: port de départ en quarantaine,
  // zone : zone traversée, broke : caisse vide, north : hautes latitudes, drug : route des ballots }
  const SEAWORTHY = 45;   // état au-dessous duquel un navire n'est plus apte à la mer
  function hazards(s) {
    const k = (100 - s.cond) / 100, x3 = s.x * s.x * s.x, gale = s.bft >= 8 ? s.bft - 7 : 0, h = {};
    h.machine = 0.010 * Math.exp(4 * k) * x3 * (1 + 0.3 * gale) * (s.morale >= 80 ? 0.7 : 1);   // un équipage content graisse ses machines
    if (s.morale < 50) h.bagarre = 0.15 * (50 - s.morale) / 50;
    if (s.morale < 40) h.mutinerie = 0.4 * (40 - s.morale) / 40;
    h.noir = 0.005 * Math.exp(3 * k);
    h.barre = 0.003 * Math.exp(3 * k) * (1 + 1.5 * gale);
    h.feu = 0.002 * Math.exp(3 * k) * x3 * (s.danger ? 2 : 1);
    h.fuite = 0.002 * Math.exp(4 * k) * (1 + 3 * gale);
    h.mazout = s.e < 0.5 ? 0.007 : 0;
    h.helice = 0.005;
    if (s.cargo && gale) h.arrimage = 0.09 * gale * s.x * s.x;
    if (s.perish) h.froid = 0.015 * Math.exp(2 * k);
    h.rats = 0.002 * Math.exp(5 * k);
    h.fievre = 0.003 * (s.sick ? 12 : 1);
    h.malade = 0.005;
    h.mayday = 0.008 * (1 + 1.5 * gale);
    h.remorque = 0.004 * (1 + gale);
    if (s.e < 0.3) h.clandestin = 0.012;
    if (s.bft <= 3) h.brume = 0.022;
    if (s.e > 0.6) h.greve = 0.010;
    if (s.cond < SEAWORTHY && !s.patched) h.naufrage = 0.004 * Math.exp((45 - s.cond) / 7) * (1 + 2 * gale);   // sous 45 % d'état, la coque peut s'ouvrir
    h.homme = 0.002 * (1 + 2 * gale);
    if (s.bft >= 10) h.vague = 0.5;
    if (s.zone === 'chine') h.refugies = 0.05;
    if (s.broke) h.paie = 0.06;
    h.fantome = 0.003;
    if (s.north) h.sousmarin = 0.008;
    if (s.drug) h.ballots = 0.02;
    return h;
  }
  // Dans une zone à risque, par jour : la tension commande, la parade choisie et la vitesse (en nœuds) la corrigent
  function zoneHazards(kind, t, mult, kn) {
    const r = 0.9 * MONDE.danger(t) * (mult == null ? 1 : mult);
    if (kind === 'pirates') return { pirates: r * (kn < 10 ? 1.4 : kn < 14 ? 1 : 0.5) };
    return { sommation: r * 0.4, loran: r * 0.3, frappe: r * 0.3 };
  }
  // tire un imprévu pour une durée dt (en jours) avec deux nombres au hasard dans [0, 1[
  function pick(h, dt, r1, r2) {
    let sum = 0; for (const k in h) sum += h[k];
    if (r1 >= 1 - Math.exp(-sum * dt)) return null;
    let v = r2 * sum; for (const k in h) { v -= h[k]; if (v < 0) return k; }
    return null;
  }
  function hoursText(h) { h = Math.round(h); return h >= 1 ? h + M(' h') : M('sans attendre'); }
  function pct(p, d) { return Math.round((p || d) * 100); }
  function fineText(c) { return c.fine ? M(' (amende ') + I18N.num(c.fine) + M(' pièces, deux jours de retenue)') : ''; }
  function describe(ev) {
    const d = EV[ev.id]; if (!d) return null;
    return { title: d.title, text: d.text(ev.c), stop: !!d.stop, def: d.def, options: d.opts.map(function (o) {
      const cost = o.cost ? o.cost(ev.c) : 0, h = o.h ? o.h(ev.c) : 0;
      return { k: o.k, label: o.label, cost: cost, h: h, limp: o.limp || 0, sub: [cost ? I18N.num(cost) + M(' pièces') : M('gratuit'), hoursText(h)].concat(o.risk ? [typeof o.risk === 'function' ? o.risk(ev.c) : o.risk] : []).join(' · ') };
    }) };
  }
  // ce que donne un choix : effets cumulés, prix et heures compris
  function resolve(ev, k, r) {
    const d = EV[ev.id], o = d && d.opts.find(function (x) { return x.k === k; });
    if (!o) return null;
    const fx = Object.assign({}, o.fx(ev.c, r));
    fx.h = (fx.h || 0) + (o.h ? o.h(ev.c) : 0); fx.money = (fx.money || 0) - (o.cost ? o.cost(ev.c) : 0); fx.label = o.label;
    return fx;
  }
  return { SEAWORTHY: SEAWORTHY, EV: EV, WAIT: WAIT, hazards: hazards, zoneHazards: zoneHazards, pick: pick, describe: describe, resolve: resolve };
});

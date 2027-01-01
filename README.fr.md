# Escales

Jeu de commerce maritime multijoueur, temps réel, dans l'esprit de Ports of Call (Amiga) — carte du monde réelle, 28 ports, 36 routes, soute, fret, courtier maritime.

## Lancer

```bash
node server.js            # http://localhost:8080
DAY_SECONDS=300 node server.js               # jour accéléré pour tester (5 min)
CAPITAL=500000 node server.js                # capital de départ d'un salon (30 000 par défaut)
DURATIONS=0,1 node server.js                 # essais seulement : accepte une partie d'une minute (0 = illimitée, seul choix en ligne)
```

Sans dépendance (Node ≥ 18). Ouvre la page sur le téléphone (même Wi-Fi) et installe-la comme application (PWA).

## Règles (d'après le manuel Ports of Call)

- Chaque joueur **fonde une compagnie**, choisit son **port d'attache** parmi les 28 et reçoit un capital de 30 000 pièces.
- **Sans navire, on n'apparaît pas sur la carte** et on ne peut rien affréter : on commence par acheter un navire au **courtier maritime** (une offre par modèle et par jour, état de 40 à 100 %, prix selon l'état, reprise de l'ancien navire ; 4 tailles : Caboteur 160 t, Cargo 400 t, Grand cargo 900 t, Porte-conteneurs 1 800 t).
- **Fret (charte-partie)** : chaque port propose chaque jour une offre par port voisin (marchandise, tonnage, taux de fret). On **affrète** une offre qui tient dans la cale, on **appareille** (le fret est payé au **débarquement**). Appareiller à vide est permis, en lest.
- **Soute** : chaque jour de mer consomme du carburant selon le navire ; le prix du carburant varie selon le port (12 à 20 pièces l'unité). Pas assez de soute = pas de départ (RAVITAILLER).
- **État du navire** : le navire s'use à chaque traversée ; l'état joue sur la vitesse ; RÉVISER remet l'état à 100 % pour un coût proportionnel.
- **Aucun compteur d'actions** : à quai comme en mer, on agit quand on veut ; c'est la distance qui fait attendre. Frets, marché et télégrammes changent à minuit.
- **Manutention** : charger ou décharger prend 2 h, plus la cadence du navire (22, 50, 100 ou 230 t/h ; pétrole deux fois plus vite, explosifs et chimie plus lentement). Le fret est payé une fois déchargé, comme dans le manuel. On peut signer le fret suivant pendant le déchargement. À vide, on part dès que la cale est libre. Chiffres à nous.
- **Passagers payants** : comme dans les années 80, un cargo en prend douze au plus (2 cabines sur le caboteur, 8 sur le cargo, 12 sur le grand cargo, 4 sur le porte-conteneurs). Routards, familles d'émigrants et hommes d'affaires pressés attendent à quai, payés à l'arrivée ; moitié prix en cas de rats, ou de retard pour les gens pressés. Une seule destination à la fois, et personne ne monte avec des matières dangereuses ou des rats. Billets et profils à nous.
- **Chantier et soute** : réviser prend 2 h plus 24 min par point d'état, ravitailler 1 h plus 1 h par 200 unités (le carénage express des télégrammes va deux fois plus vite). Un seul travail à la fois par navire : dockers, chantier et soute se suivent dans l'ordre des commandes, et le navire ne part, ne se vend et ne se désarme qu'une fois libre. Les autres navires et le bureau restent disponibles. Chiffres à nous.
- **Délais** (manuel : « the deadline for delivery (if any) ») : quatre frets sur dix sont pressés. Ils paient 25 à 55 % de mieux, mais exigent une moyenne proche de la vitesse maximale ; une tempête, une avarie ou une coque usée suffit à les manquer. Le délai court au départ, ou 24 h après la fin du chargement si on tarde (les staries). Retard : −20 % le premier jour, −10 % par jour de plus, −80 % au pire. Ces chiffres sont les nôtres, le manuel n'en donne pas.
- **Sauvetage en mer** : un événement peut mettre un radeau avec un naufragé sur ta route (signalé à mi-traversée). Dans CHANGER DE CAP, « METTRE LE CAP SUR LE RADEAU » ouvre une manœuvre où il faut approcher le radeau, puis tenir sa vitesse (3,2 nœuds) et son cap à portée pendant 1,2 s pour le repêcher : la prime est payée au repêchage, une seule tentative par traversée (45 s).
- **Le monde des années 80** (`shared/monde.js`) : dix points chauds (Ormuz, mer Rouge, Angola, Malacca, Atlantique Sud…). La tension de chacun part de celle de la veille, revient vers son niveau habituel, prend des chocs, se propage aux voisins, retombe après une trêve. Elle commande le risque en mer, le prix du carburant, le fret et l'assurance de guerre.
- **Imprévus de mer** (`shared/aleas.js`) : pannes, panne sèche, voie d'eau, équipage, mayday, réfugiés, pirates, mines… Leur fréquence se calcule toutes les six heures de mer sur la coque, le régime, le vent, la cargaison et la zone. Chacun demande un choix entre temps, argent et risque ; sans ordre, le second prend la solution prudente.
- **Naufrage** : sous 45 % d'état, la coque peut s'ouvrir, surtout dans le gros temps ; un choc de trop coule aussi le navire. Fret perdu, 70 % de la valeur remboursée (tout si l'assurance de guerre joue, 35 % seulement si le navire est parti sous 45 % d'état : inapte à la mer), −8 de statut. Le risque est affiché avant le départ. Une brèche colmatée tient jusqu'au port. La scène (`public/js/wreck.js`) se revoit depuis le bureau.
- **Dépôt de bilan** (règle à nous) : sans navire, quand caisse et crédit ne paient plus un caboteur neuf, ou avec des dettes qui dépassent caisse et flotte réunies sans plus aucun crédit, le capitaine peut déposer le bilan depuis le bureau. Navires saisis, dettes effacées, nouvelle caisse (la moitié du capital de départ, 12 000 pièces au moins), −20 de statut.
- **Agent maritime** (règle à nous) : au bureau, on lui confie un ou plusieurs navires. Quand un navire attend depuis un jour, il signe le meilleur fret sûr, fait le plein et le fait partir avec les remorqueurs, contre 15 % du fret. Il refuse les frets pressés, dangereux ou en zone de guerre, les ports en quarantaine et les navires sous 60 % d'état ; bloqué, il prévient. Si toute la flotte lui est confiée, il tient aussi les comptes (pas de vol). Mesuré : environ +28 % pour un joueur du week-end, rien pour un joueur quotidien.
- **Panne sèche** : le gros temps et les détours mangent la réserve. Soute vide, le navire dérive et le ravitailleur facture six fois le prix, plus le déplacement.
- **Fret par route** : trente marchandises ; un fret relie ce qu'un port exporte à ce que l'autre achète. Vers une zone en crise, l'armée affrète aussi.
- **Contrebande** (`shared/trafic.js`) : une offre au bar certains soirs. Le risque de fouille dépend de la marchandise, du port et des soupçons accumulés. Un lot ne se confie qu'à un navire. Si la douane monte à bord : la cachette tient plus ou moins selon ce qu'on cache (diamants 20 % de risque, fusils 75 %), l'enveloppe selon l'honnêteté du port (Panama 6 %, Singapour 55 %), ou bien on jette tout et on rembourse le double de l'avance. Le jeu affiche ces chances et l'amende.
- Les chiffres de ces règles sont les nôtres, le manuel n'en donne pas.
- **Vrai temps réel** : c'est la raison d'être du jeu. Milles réels ÷ nœuds = heures réelles, sans accélération : Hambourg-Rotterdam prend un jour, Londres-New York deux semaines, Lima-Sydney un mois. La météo change chaque jour : dès force 8 la coque souffre et le navire brûle plus ; dès force 10 il perd un tiers de sa route du jour. Le fret suit la distance.
- **Gain net** : chaque fret affiche ce qu'il rapporte une fois payés carburant, frais, usure, puis remorqueurs. **Avance du courtier** : sans argent pour partir, il avance le carburant sur le fret signé et se rembourse au débarquement.
- **Vitesse** (manuel, « On the Open Sea ») : une fois sorti du port, on choisit sa vitesse au nœud près, de la moitié de la croisière à 25 % de plus, et on peut la changer en route. Plus vite : plus de carburant par mille (0,4 + 0,6 x²) et plus d'usure (0,1 x² point par jour, plus x³ par degré au-dessus de force 7), x étant la vitesse rapportée à la croisière. Le manuel ne chiffre pas ces effets : ces formules sont les nôtres.
- **Manœuvre de port** : chaque appareillage se fait à la barre — quitter le poste d'accostage et franchir la fenêtre bleue du chenal (marche arrière permise). Accoster à la barre en arrivant maîtrise le port (+1 de statut la première fois). Manqué ou renoncé : remorqueurs pour 300 pièces, seulement si la caisse peut les payer ; sinon il faut recommencer à la barre. Le grand cargo et le porte-conteneurs ont un propulseur transversal (Ctrl + flèches ou Q / E).
- **Équipage** : chaque navire paie des salaires (paie maigre, normale ou bonne (−30 % ou +20 %), réglée au bureau). Le moral suit la paie, jour après jour ; les rats, une coque sous 60 %, les semaines en mer, le gros temps et la caisse vide le font tomber. Content (80 et plus), l'équipage entretient la coque ; mécontent, il se bat, fait grève ou déserte à l'escale. Ces chiffres sont les nôtres.
- **Flotte** : plusieurs navires, chacun avec ses ordres, son fret et sa position ; coûts d'exploitation quotidiens modulés par le pavillon, la difficulté et le désarmement (40 %) ; reprise au courtier (étage 3) ; fret au temps payé par jour de mer ; marchandises dangereuses qui abîment le navire.
- **La journée** : l'écran d'ouverture liste ce qui presse (accoster, glaces, soute, rats, comptes), ce qui est fait, et la suite à donner à chaque navire.
- **Télégrammes du jour** (facultatifs, expirent à minuit, sans pénalité) : passager, courrier, caisse sans papiers, carburant bradé, carénage express, prime d'équipage, quête, tuyau du courtier ; en mer, pêche, épave, bouteille. Passagers, courrier et caisse ne paient que si le départ suivant va à leur destination.
- **La grande affaire** : la première cargaison livrée au port désigné empoche 12 000 à 24 000 pièces, un nouveau port toutes les quatre semaines (une course entre capitaines du salon).
- **Entrée au port** : le navire attend son capitaine une journée entière avant que les remorqueurs l'accostent d'office.
- **Classement** : statut = 10 par port desservi + 1 par port maîtrisé à la barre + 1 par 4 000 pièces d'actifs (navire compris) ; départage par actifs.
- 12 capitaines par salon, jusqu'à 100 salons ; sauvegarde dans `data/rooms.json`.

## Vérifications

```bash
node --test                       # tests des règles, du serveur et des notifications
node tools/partie.js               # LA partie qui vérifie tout : 12 capitaines, un an, toutes les règles, quelques secondes
node tools/check-world.js         # ports au bord de l'eau, routes sans traversée de terre
node tools/ui-shot.js http://127.0.0.1:8099 shots   # captures cabine / carte
node tools/e2e.js http://127.0.0.1:8098             # parcours complet sur serveur rapide (jour = 6 s)
node tools/pilot-shot.js http://127.0.0.1:8099      # nœuds, sortie du port, propulseur (serveur avec CAPITAL=500000)
node tools/rescue-shot.js http://127.0.0.1:8097     # sauvetage d'un naufragé (serveur avec DAY_SECONDS=45)
```

## Image

La composition s'inspire de Ports of Call : on est dans la cabine du navire, tôle rivetée et hublot, et le port se voit
par ce hublot, au ras de l'eau, sans quai ni pont au premier plan. L'ardoise, la fiche et le presse-papiers complètent l'écran.
Le rendu vise l'Amiga AGA : scènes peintes en 640×400 (`public/js/gfx.js`), dégradés et volumes, sortie à 6 bits par composante avec tramage (HAM8).
`city.js` décrit les 28 villes, `harbor.js` le ciel, l'eau et ses reflets. Les textures viennent de `python tools/make-ui.py` (Pillow, numpy).
Au rythme réel, la plaque du hublot donne l'heure légale du port (en mer, celle du fuseau traversé), et la lumière suit la vraie
hauteur du soleil selon la date, la latitude et la longitude (`shared/sun.js`) : nuit polaire et soleil de minuit à Point Hope compris.
On y voit aussi la météo du jeu : la force du vent de la route en mer, la médiane des routes voisines au port. Le ciel se bouche dès
la force 4, moutons à 5, pluie à 6, éclairs à 10, roulis selon la force, brume pendant l'imprévu du même nom.

## Notifications et hébergement

`push.js` envoie les notifications (Web Push, sans dépendance). Elles demandent le https. Clé et abonnements : `push.json`, dans `DATA_DIR`.

- `PUBLIC_URL` : adresse du site, donnée comme contact aux services de notification.
- `TRUST_PROXY=1` : derrière un proxy qui **impose** `X-Real-IP` et `X-Forwarded-Proto` ; sans proxy, ne pas l'activer.
- `TZ` : le jour de jeu change à minuit, heure du serveur.

## Carte

`shared/land.js` est généré par `tools/make-land.js` depuis Natural Earth 1:50m (domaine public, `tools/data/land-50m.geojson`) :
masque de navigation 960×372, masque d'affichage 1920×744, relief et déserts.

## Français et anglais
Chaque joueur choisit sa langue (à l'accueil, puis dans l'onglet Réglages de la barre du bas, avec les notifications ; par défaut celle du téléphone). Dans le code,
les phrases restent en français : `M('phrase')`, traduite dans `shared/en.js`. Le serveur envoie des jetons, donc le journal, les
imprévus et les notifications se lisent dans la langue de chacun, dans la même partie. Toute nouvelle phrase doit avoir sa traduction :
un test le vérifie, et `tools/partie.js` refuse tout français resté dans ce que le moteur dit en anglais.

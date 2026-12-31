/* Escales — monde partagé (serveur + navigateur) : carte du monde réelle, 28 ports, routes maritimes */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WORLD = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const M = (typeof module === 'object' && module.exports ? require('./i18n.js') : self.I18N).M;

  const W = 1600, H = 620;
  const LON0 = -180, LON1 = 180, LAT0 = 80, LAT1 = -58;
  const SPEED = 320; // unités de carte par jour à la vitesse de base

  function xOfLon(lon) { return (lon - LON0) / (LON1 - LON0) * W; }
  function yOfLat(lat) { return (LAT0 - lat) / (LAT0 - LAT1) * H; }

  // marchandises des années 80 ; perish : craint une panne de froid
  const GOODS = [
    { id: 'sel', name: M('Sel'), base: 6 },
    { id: 'charbon', name: M('Charbon'), base: 7 },
    { id: 'minerai', name: M('Minerai'), base: 8 },
    { id: 'poisson', name: M('Poisson'), base: 9, perish: true },
    { id: 'cereales', name: M('Céréales'), base: 9, fem: true },
    { id: 'engrais', name: M('Engrais'), base: 9 },
    { id: 'bois', name: M('Bois'), base: 11 },
    { id: 'riz', name: M('Riz'), base: 11 },
    { id: 'sucre', name: M('Sucre'), base: 12 },
    { id: 'petrole', name: M('Pétrole brut'), base: 13, danger: true },
    { id: 'fruits', name: M('Fruits'), base: 14, perish: true },
    { id: 'acier', name: M('Acier'), base: 15 },
    { id: 'coton', name: M('Coton'), base: 16 },
    { id: 'essence', name: M('Carburants raffinés'), base: 16, danger: true },
    { id: 'vin', name: M('Vin'), base: 17 },
    { id: 'caoutchouc', name: M('Caoutchouc'), base: 18 },
    { id: 'viande', name: M('Viande congelée'), base: 20, perish: true },
    { id: 'laine', name: M('Laine'), base: 21 },
    { id: 'cuir', name: M('Cuir'), base: 22 },
    { id: 'tissu', name: M('Tissu'), base: 23 },
    { id: 'jouets', name: M('Jouets'), base: 24 },
    { id: 'the', name: M('Thé'), base: 26 },
    { id: 'cacao', name: M('Cacao'), base: 27 },
    { id: 'chimie', name: M('Produits chimiques'), base: 27, danger: true },
    { id: 'cafe', name: M('Café'), base: 29 },
    { id: 'machines', name: 'Machines-outils', base: 30 },
    { id: 'voitures', name: M('Voitures'), base: 33 },
    { id: 'whisky', name: M('Whisky'), base: 35 },
    { id: 'epices', name: M('Épices'), base: 37, fem: true },
    { id: 'electronique', name: M('Magnétoscopes et téléviseurs'), base: 40 },
    { id: 'armes', name: M('Matériel militaire'), base: 46, danger: true },
  ];

  // produces / demands : ce que le port exporte et importe vraiment. Un fret relie toujours les deux.
  // lab : décalage de l'étiquette [dx, dy, align] en pixels de carte (l, r ou c)
  const RAW = [
    { id: 'hambourg',     name: M('Hambourg'),         lon: 8.4,    lat: 54.0,   theme: 'nord',    produces: ['machines', 'voitures', 'chimie', 'acier'], demands: ['cafe', 'cacao', 'cereales', 'bois', 'the', 'petrole', 'tissu', 'fruits', 'whisky'], lab: [8, 0, 'l'] },
    { id: 'rotterdam',    name: 'Rotterdam',        lon: 4.0,    lat: 52.15,  theme: 'village', produces: ['essence', 'chimie', 'fruits', 'machines'], demands: ['acier', 'voitures', 'bois', 'cereales', 'charbon', 'tissu', 'whisky'], lab: [-8, -7, 'r'] },
    { id: 'londres',      name: M('Londres'),          lon: 2.5,    lat: 51.45,   theme: 'brume',   produces: ['whisky', 'machines', 'acier'], demands: ['voitures', 'essence', 'fruits', 'vin', 'cereales', 'cafe', 'poisson', 'chimie'],   lab: [-8, 9, 'r'] },
    { id: 'genes',        name: M('Gênes'),            lon: 8.9,    lat: 43.93,  theme: 'corail',  produces: ['vin', 'machines', 'acier'], demands: ['whisky', 'poisson', 'coton', 'riz', 'petrole', 'engrais', 'tissu'], lab: [8, 0, 'l'] },
    { id: 'newyork',      name: 'New York',         lon: -73.7,  lat: 40.35,  theme: 'alize',   produces: ['cereales', 'machines', 'tissu'], demands: ['whisky', 'cafe', 'voitures', 'fruits', 'sucre', 'minerai'],   lab: [8, -2, 'l'] },
    { id: 'sanfrancisco', name: 'San Francisco',    lon: -122.8, lat: 37.75,  theme: 'brume',   produces: ['cereales', 'fruits', 'bois', 'electronique'], demands: ['voitures', 'electronique', 'bois', 'poisson', 'fruits', 'cafe'],    lab: [8, 0, 'l'] },
    { id: 'vancouver',    name: 'Vancouver',        lon: -126.2, lat: 49.1,   theme: 'nord',    produces: ['bois', 'cereales', 'poisson'], demands: ['fruits', 'electronique', 'machines', 'petrole'],      lab: [-8, 0, 'r'] },
    { id: 'pointhope',    name: 'Point Hope',       lon: -167.3, lat: 68.1,   theme: 'nord',    produces: ['poisson', 'petrole'], demands: ['machines', 'tissu', 'fruits', 'acier', 'cereales'],  lab: [8, 0, 'l'] },
    { id: 'lima',         name: 'Lima',             lon: -77.4,  lat: -12.2,  theme: 'desert',  produces: ['poisson', 'minerai', 'coton'], demands: ['sucre', 'fruits', 'cereales', 'laine', 'viande', 'machines'],    lab: [-8, 2, 'r'] },
    { id: 'rio',          name: 'Rio de Janeiro',   lon: -42.2,  lat: -23.2,  theme: 'corail',  produces: ['cafe', 'minerai', 'sucre'], demands: ['machines', 'cereales', 'viande', 'vin', 'charbon', 'cuir'],       lab: [8, 4, 'l'] },
    { id: 'buenosaires',  name: 'Buenos Aires',     lon: -56.9,  lat: -35.3,  theme: 'village', produces: ['viande', 'cuir', 'cereales'], demands: ['cafe', 'machines', 'charbon', 'sucre', 'fruits'],   lab: [8, 4, 'l'] },
    { id: 'lecap',        name: M('Le Cap'),           lon: 18.2,   lat: -34.4,  theme: 'village', produces: ['charbon', 'minerai', 'fruits', 'vin'], demands: ['viande', 'cereales', 'petrole', 'cacao', 'cafe', 'cuir', 'sucre', 'engrais', 'coton', 'epices'],    lab: [8, 4, 'l'] },
    { id: 'daressalaam',  name: 'Dar-es-Salaam',    lon: 39.7,   lat: -6.7,   theme: 'ile',     produces: ['coton', 'epices', 'cafe'], demands: ['cuir', 'the', 'machines', 'charbon', 'fruits', 'vin'],     lab: [8, 2, 'l'] },
    { id: 'mombasa',      name: M('Mombasa'),          lon: 40.0,   lat: -4.2,   theme: 'ile',     produces: ['the', 'cafe', 'cuir'], demands: ['coton', 'epices', 'riz', 'tissu', 'caoutchouc'],       lab: [8, -4, 'l'] },
    { id: 'lagos',        name: 'Lagos',            lon: 3.3,    lat: 6.1,    theme: 'ile',     produces: ['petrole', 'cacao', 'bois'], demands: ['poisson', 'engrais', 'vin', 'charbon', 'machines'],   lab: [-8, 2, 'r'] },
    { id: 'dakar',        name: 'Dakar',            lon: -17.9,  lat: 14.6,   theme: 'desert',  produces: ['poisson', 'engrais', 'coton'], demands: ['machines', 'petrole', 'tissu', 'vin', 'charbon', 'whisky'],     lab: [8, 0, 'l'] },
    { id: 'karachi',      name: 'Karachi',          lon: 66.8,   lat: 24.5,   theme: 'desert',  produces: ['coton', 'riz', 'tissu'], demands: ['the', 'epices', 'cafe', 'machines', 'acier'],  lab: [8, 0, 'l'] },
    { id: 'colombo',      name: 'Colombo',          lon: 79.4,   lat: 6.4,    theme: 'ile',     produces: ['the', 'caoutchouc', 'epices'], demands: ['cafe', 'cuir', 'tissu', 'riz', 'coton', 'engrais', 'electronique', 'essence'],   lab: [-8, 2, 'r'] },
    { id: 'calcutta',     name: 'Calcutta',         lon: 88.6,   lat: 21.2,   theme: 'nord',    produces: ['tissu', 'the', 'charbon'], demands: ['caoutchouc', 'epices', 'essence'],   lab: [8, 0, 'l'] },
    { id: 'bangkok',      name: 'Bangkok',          lon: 100.6,  lat: 13.0,   theme: 'ile',     produces: ['riz', 'caoutchouc', 'fruits'], demands: ['electronique', 'essence', 'jouets', 'machines', 'tissu'],   lab: [-8, 2, 'r'] },
    { id: 'singapour',    name: M('Singapour'),        lon: 104.0,  lat: 1.1,    theme: 'alize',   produces: ['electronique', 'essence', 'caoutchouc', 'epices'], demands: ['the', 'tissu', 'riz', 'fruits', 'cereales', 'charbon', 'viande', 'laine', 'jouets'], lab: [8, 2, 'l'] },
    { id: 'manille',      name: M('Manille'),          lon: 120.0,  lat: 14.1,   theme: 'ile',     produces: ['sucre', 'fruits', 'bois'], demands: ['jouets', 'electronique', 'tissu', 'machines'],     lab: [-8, 2, 'r'] },
    { id: 'hongkong',     name: 'Hong Kong',        lon: 114.4,  lat: 21.8,   theme: 'alize',   produces: ['jouets', 'tissu', 'electronique'], demands: ['riz', 'fruits', 'bois', 'epices', 'sucre', 'the', 'charbon'], lab: [8, -4, 'l'] },
    { id: 'shanghai',     name: 'Shanghai',         lon: 122.2,  lat: 31.2,   theme: 'alize',   produces: ['tissu', 'the', 'charbon'], demands: ['electronique', 'acier', 'machines', 'voitures'],   lab: [8, 0, 'l'] },
    { id: 'tokyo',        name: 'Tokyo',            lon: 140.0,  lat: 34.85,  theme: 'alize',   produces: ['voitures', 'electronique', 'acier'], demands: ['tissu', 'the', 'charbon', 'poisson', 'cereales', 'bois', 'fruits', 'laine', 'petrole'], lab: [8, 0, 'l'] },
    { id: 'sydney',       name: 'Sydney',           lon: 151.5,  lat: -33.95, theme: 'alize',   produces: ['laine', 'charbon', 'viande', 'cereales'], demands: ['minerai', 'poisson', 'electronique', 'epices', 'bois', 'caoutchouc', 'coton'],  lab: [8, 2, 'l'] },
    { id: 'auckland',     name: 'Auckland',         lon: 175.2,  lat: -36.4,  theme: 'village', produces: ['laine', 'viande', 'bois'], demands: ['charbon', 'cereales', 'minerai', 'coton', 'poisson', 'voitures'],    lab: [-8, 2, 'r'] },
    { id: 'panama',       name: 'Panama',           lon: -79.5,  lat: 8.3,    theme: 'ile',     produces: ['fruits', 'sucre', 'cafe'], demands: ['electronique', 'cereales', 'poisson', 'machines', 'minerai'],     lab: [-8, 2, 'r'] },
  ];
  const PORTS = RAW.map(function (p) {
    return { id: p.id, name: p.name, lon: p.lon, lat: p.lat, x: xOfLon(p.lon), y: yOfLat(p.lat), theme: p.theme, produces: p.produces, demands: p.demands, lab: p.lab };
  });

  // via : points de passage [lon, lat] entre les deux ports
  const ROUTES = [
    { a: 'hambourg', b: 'rotterdam', via: [[7.6, 54.1], [5.8, 54.0], [4.6, 53.3]] },
    { a: 'hambourg', b: 'londres', via: [[7.6, 54.3], [5.5, 54.6], [3.2, 53.6], [2.0, 52.2], [2.3, 51.7]] },
    { a: 'rotterdam', b: 'londres', via: [[3.6, 52.6], [2.6, 52.6], [2.4, 51.9], [2.5, 51.6]] },
    { a: 'londres', b: 'genes', via: [[2.1, 51.15], [1.6, 50.98], [1.1, 50.82], [0.4, 50.55], [-1.5, 49.9], [-5, 48.6], [-9.5, 45.5], [-10, 42], [-8.5, 36.5], [-5.5, 35.9], [-1, 36.6], [4.8, 39.2], [6.8, 41.8], [8.6, 43.5]] },
    { a: 'londres', b: 'newyork', via: [[2.1, 51.15], [1.6, 50.98], [1.1, 50.82], [0.4, 50.55], [-0.5, 50.2], [-2, 50.0], [-5, 49.4], [-8, 48.8], [-10, 48.2], [-20, 50.5], [-35, 50.5], [-48, 47.5], [-58, 44.5], [-66, 42.5], [-68, 40.0], [-71.5, 39.3], [-73.4, 39.9]] },
    { a: 'londres', b: 'dakar', via: [[2.1, 51.15], [1.6, 50.98], [1.1, 50.82], [0.4, 50.55], [-1.5, 50.0], [-6, 48.5], [-10, 45], [-11, 40], [-10, 35], [-13, 30], [-16, 24], [-18, 19], [-18, 15.5]] },
    { a: 'genes', b: 'dakar', via: [[8.5, 43.4], [6, 41.5], [2, 38], [-2, 36.2], [-5.5, 36.0], [-8.5, 35.0], [-10, 34.5], [-13, 30], [-17, 26], [-17.5, 21], [-18.5, 17.5], [-17.9, 15.3]] },
    { a: 'dakar', b: 'lagos', via: [[-18, 12], [-15, 8], [-12, 4.2], [-9, 3.2], [-5, 3.0], [-1, 3.5], [1.8, 4.5]] },
    { a: 'dakar', b: 'lecap', via: [[-18, 10], [-14, 3], [-8, -4], [-2, -10], [4, -18], [10, -27], [14, -32], [17.6, -34.7]] },
    { a: 'lagos', b: 'lecap', via: [[2, 4.5], [4, 1], [5, -4], [7, -10], [10, -18], [13, -26], [16, -32], [17.8, -34.8]] },
    { a: 'lecap', b: 'daressalaam', via: [[19.5, -35.3], [21, -35.6], [26, -34.5], [32, -30], [37, -24], [40, -17], [41.5, -11], [40.5, -7.5]] },
    { a: 'daressalaam', b: 'mombasa', via: [[39.9, -6.0], [40.2, -5.2]] },
    { a: 'mombasa', b: 'colombo', via: [[41.5, -3.8], [42.5, -2], [48, 1], [58, 3.5], [68, 5], [76, 6.5], [79, 6.8]] },
    { a: 'colombo', b: 'calcutta', via: [[80.3, 5.3], [81.5, 5.6], [83, 7.5], [84, 12.5], [87, 17.5], [88.5, 20.5]] },
    { a: 'colombo', b: 'singapour', via: [[80.5, 5.2], [83, 4.5], [90, 4.5], [95, 6.3], [97, 6.0], [98.8, 5.4], [99.6, 4.2], [101.8, 2.2], [102.4, 1.9]] },
    { a: 'singapour', b: 'bangkok', via: [[104.6, 1.05], [105.05, 1.45], [105.2, 2.2], [104.8, 5.5], [103, 8.5], [101, 11.5], [100.7, 12.5]] },
    { a: 'singapour', b: 'hongkong', via: [[104.6, 1.05], [105.05, 1.45], [105.6, 2.6], [107, 6], [110, 12], [113, 18], [114.6, 21]] },
    { a: 'singapour', b: 'sydney', via: [[105.2, 0.0], [106.8, -1.5], [108.8, -2.6], [110, -4.2], [113, -5.2], [116, -5.8], [122, -7.0], [127, -7.2], [129.5, -8.2], [134, -8.6], [136.5, -9.4], [140.5, -10.3], [143.5, -10.3], [148, -12.5], [153, -19], [155.5, -26], [154.5, -32], [152.6, -33.8]] },
    { a: 'bangkok', b: 'hongkong', via: [[102.5, 9.5], [105, 6.5], [107, 9], [109.8, 12.5], [111, 16.5], [112.8, 19.5]] },
    { a: 'hongkong', b: 'manille', via: [[116.5, 18.5], [118, 16.5], [119, 15.3]] },
    { a: 'hongkong', b: 'shanghai', via: [[118.2, 22.4], [119.2, 24.4], [120.3, 26.0], [121.3, 27.8], [122.4, 29.6], [122.7, 30.4]] },
    { a: 'shanghai', b: 'tokyo', via: [[124.5, 31.5], [127, 31.0], [129.5, 30.5], [131.5, 30.3], [134, 31.3], [137, 32.8], [139.4, 33.8]] },
    { a: 'tokyo', b: 'sanfrancisco', via: [[143, 36.5], [155, 40], [170, 43], [180, 44.5], [-170, 45.5], [-160, 45], [-148, 43], [-136, 40], [-127, 38]] },
    { a: 'sanfrancisco', b: 'vancouver', via: [[-123.8, 37.9], [-124.5, 39.5], [-124.8, 42.5], [-124.9, 45.5], [-125.5, 48.0], [-126.2, 48.9]] },
    { a: 'sanfrancisco', b: 'panama', via: [[-122, 35], [-118, 31], [-116.5, 27.5], [-113, 23.5], [-110, 22.2], [-106, 20.5], [-105, 17.5], [-98, 14.5], [-90, 10.5], [-84, 8.5], [-82, 7.0], [-81, 6.3], [-80, 6.8]] },
    { a: 'panama', b: 'lima', via: [[-80.3, 6.2], [-81.5, 3], [-82, -2], [-82, -6], [-80.8, -10.2]] },
    { a: 'lima', b: 'sydney', via: [[-78, -14], [-84, -20], [-95, -27], [-110, -33], [-125, -37], [-145, -40], [-165, -42], [-180, -42], [-174, -38.5], [-183, -35.0], [-193, -33.0], [-201, -33.0], [-206, -34.5]] },
    { a: 'sydney', b: 'auckland', via: [[153, -35], [158, -34.5], [164, -33.5], [170, -33.5], [174, -33.8], [176, -34.6], [175.8, -35.6]] },
    { a: 'newyork', b: 'rio', via: [[-73.5, 38], [-71, 32], [-64, 25], [-56, 17], [-48, 9], [-41, 1], [-32, -7], [-35, -12], [-38, -17], [-40, -21.5]] },
    { a: 'rio', b: 'buenosaires', via: [[-44, -24.5], [-47, -27], [-51.5, -33.0], [-53.0, -34.2], [-54.6, -35.0], [-56.0, -35.4]] },
    { a: 'rio', b: 'lecap', via: [[-40, -26], [-32, -31], [-22, -35], [-10, -37], [-2, -35.5], [8, -34.5], [15, -34.6]] },
    { a: 'buenosaires', b: 'lecap', via: [[-55, -37.5], [-48, -39], [-35, -38.5], [-20, -37], [-6, -36], [6, -35.5], [14, -34.8]] },
    { a: 'pointhope', b: 'vancouver', via: [[-169, 67.5], [-168.6, 66.0], [-167, 63.5], [-166.5, 62.0], [-168.0, 61.0], [-168.0, 60.0], [-167.5, 58.5], [-166.5, 56.5], [-166.5, 55.5], [-165.8, 54.8], [-166.0, 54.4], [-165.2, 53.4], [-164.8, 53.0], [-163.5, 53.0], [-162.5, 53.2], [-161, 54.0], [-160, 53.8], [-155, 53.5], [-147, 55], [-140, 56], [-136, 54.5], [-132.5, 52.2], [-131.8, 51.8], [-129.5, 51.0], [-127, 49.4]] },
    { a: 'pointhope', b: 'tokyo', via: [[-168.7, 65.8], [-173, 62.5], [-177, 60.5], [178, 58], [172, 55.5], [167, 51.5], [160, 46.5], [153, 42.5], [147, 39], [143, 36.2], [141.2, 35.2]] },
    { a: 'auckland', b: 'lima', via: [[177.5, -35.2], [180, -36.5], [-176, -37.5], [-170, -38.5], [-155, -34], [-138, -27], [-118, -20], [-100, -15], [-86, -13]] },
    { a: 'karachi', b: 'colombo', via: [[67.5, 22.5], [69.5, 18.5], [72, 13.5], [74.5, 9.5], [76.8, 7.2], [78.6, 6.3]] },
    { a: 'karachi', b: 'mombasa', via: [[65.5, 22.5], [61, 17], [56, 10.5], [51.5, 4], [46, -1], [42, -3.6]] },
    // par le canal de Suez, la mer Rouge et le golfe d'Oman : la route la plus courte, et la plus exposée
    { a: 'genes', b: 'karachi', via: [[9.75, 43.25], [9.85, 42.4], [10.7, 41.2], [11, 39], [11.1, 37.9], [12, 36.9], [14.5, 35.6], [18, 35.2], [23, 34.2], [28, 32.6], [31.6, 31.7], [32.3, 31.3], [32.4, 30.5], [32.7, 29.8], [32.75, 29.0], [33.25, 28.4], [34.4, 27.1], [36, 24.8], [38, 21], [40.2, 17], [42, 14.3], [43.2, 13.1], [43.6, 12.65], [43.8, 12.2], [46, 12.1], [51, 13.4], [56, 16], [60.2, 20.5], [63.5, 23.3]] },
  ];

  function smooth(pts, steps) {
    steps = steps || 10;
    if (pts.length < 3) return pts.map(function (p) { return [p[0], p[1]]; });
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (let s = 0; s < steps; s++) {
        const t = s / steps, t2 = t * t, t3 = t2 * t;
        const f = function (k) {
          return 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
        };
        out.push([f(0), f(1)]);
      }
    }
    out.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
    return out;
  }
  function measure(line) {
    let d = 0;
    for (let i = 1; i < line.length; i++) d += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    return d;
  }

  const portIndex = {};
  PORTS.forEach(function (p) { portIndex[p.id] = p; });
  const routes = [];
  const routeIndex = {};
  ROUTES.forEach(function (r) {
    const a = portIndex[r.a], b = portIndex[r.b];
    if (!a || !b) throw new Error(M('route inconnue : ') + r.a + '>' + r.b);
    // longitude déroulée pour traverser l'antiméridien sans saut
    const pts = [[a.lon, a.lat]];
    let prev = a.lon;
    for (const q of r.via || []) {
      let lon = q[0];
      while (lon - prev > 180) lon -= 360;
      while (lon - prev < -180) lon += 360;
      prev = lon;
      pts.push([lon, q[1]]);
    }
    let blon = b.lon;
    while (blon - prev > 180) blon -= 360;
    while (blon - prev < -180) blon += 360;
    pts.push([blon, b.lat]);
    const xy = pts.map(function (p) { return [xOfLon(p[0]), yOfLat(p[1])]; });
    const line = smooth(xy, 8);
    const len = measure(line);
    const fwd = { from: r.a, to: r.b, line: line, length: len };
    const back = { from: r.b, to: r.a, line: line.slice().reverse(), length: len };
    routes.push(fwd);
    routeIndex[r.a + '>' + r.b] = fwd;
    routeIndex[r.b + '>' + r.a] = back;
  });

  function routeBetween(a, b) { return routeIndex[a + '>' + b] || null; }
  function portById(id) { return portIndex[id] || null; }
  function neighbors(id) {
    const out = [];
    for (const k in routeIndex) {
      const i = k.indexOf('>');
      if (k.slice(0, i) === id) out.push(k.slice(i + 1));
    }
    return out;
  }
  function pointAt(line, t) {
    if (t <= 0) t = 0; else if (t >= 1) t = 1;
    const total = measure(line);
    let d = t * total;
    for (let i = 1; i < line.length; i++) {
      const dx = line[i][0] - line[i - 1][0], dy = line[i][1] - line[i - 1][1];
      const seg = Math.hypot(dx, dy);
      if (d <= seg || i === line.length - 1) {
        const u = seg ? Math.min(1, d / seg) : 0;
        return [line[i - 1][0] + dx * u, line[i - 1][1] + dy * u, Math.atan2(dy, dx)];
      }
      d -= seg;
    }
    const last = line[line.length - 1];
    return [last[0], last[1], 0];
  }

  return {
    W: W, H: H, LON0: LON0, LON1: LON1, LAT0: LAT0, LAT1: LAT1, SPEED: SPEED,
    GOODS: GOODS, PORTS: PORTS, routes: routes, ROUTES: ROUTES,
    routeBetween: routeBetween, portById: portById, neighbors: neighbors, pointAt: pointAt,
    xOfLon: xOfLon, yOfLat: yOfLat,
  };
});

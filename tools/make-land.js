/* Génère shared/land.js : masque des terres réelles (Natural Earth 1:50m, domaine public) + relief + déserts.
   node tools/make-land.js [chemin/vers/ne_50m_land.geojson] */
'use strict';
const fs = require('fs');
const path = require('path');
const SW = 960, SH = 372;                 // grille de navigation (masque de terre, routes validées dessus)
const SW2 = 1920, SH2 = 744;              // grille d'affichage (haute définition)
const LON0 = -180, LON1 = 180, LAT0 = 80, LAT1 = -58;
const W = 1600, H = 620;                  // monde
const src = process.argv[2] || path.join(__dirname, 'data', 'land-50m.geojson');
const gj = JSON.parse(fs.readFileSync(src, 'utf8'));
function makeMask(w, h) {
  const m = new Uint8Array(w * h);
  function fillPolygon(rings) {
    let minLat = 90, maxLat = -90;
    for (const r of rings) for (const p of r) { if (p[1] < minLat) minLat = p[1]; if (p[1] > maxLat) maxLat = p[1]; }
    let y0 = Math.floor((LAT0 - maxLat) / (LAT0 - LAT1) * h), y1 = Math.ceil((LAT0 - minLat) / (LAT0 - LAT1) * h);
    y0 = Math.max(0, y0); y1 = Math.min(h - 1, y1);
    for (let y = y0; y <= y1; y++) {
      const lat = LAT0 - (y + 0.5) / h * (LAT0 - LAT1);
      const xs = [];
      for (const r of rings) {
        for (let i = 0; i < r.length - 1; i++) {
          const a = r[i], b = r[i + 1];
          if ((a[1] <= lat && b[1] > lat) || (b[1] <= lat && a[1] > lat)) xs.push(a[0] + (lat - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
        }
      }
      xs.sort(function (p, q) { return p - q; });
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.ceil((xs[k] - LON0) / (LON1 - LON0) * w - 0.5), xb = Math.floor((xs[k + 1] - LON0) / (LON1 - LON0) * w - 0.5);
        for (let x = Math.max(0, xa); x <= Math.min(w - 1, xb); x++) m[y * w + x] = 1;
      }
    }
  }
  for (const f of gj.features) {
    const g = f.geometry; if (!g) continue;
    if (g.type === 'Polygon') fillPolygon(g.coordinates);
    else if (g.type === 'MultiPolygon') for (const poly of g.coordinates) fillPolygon(poly);
  }
  return m;
}
const mask = makeMask(SW, SH);
const maskHR = makeMask(SW2, SH2);
// Chenaux réels trop étroits pour la maille de 0,375° : on les creuse pour que la route passe.
const SEA_CUT = [
  { pts: [[2.5, 51.35], [2.1, 51.15], [1.6, 50.98], [1.1, 50.82], [0.4, 50.55]], r: 0.24 },     // pas de Calais
  { pts: [[103.8, 1.08], [104.6, 1.05], [105.05, 1.45]], r: 0.17 },                              // détroit de Singapour
  { pts: [[-80.2, 6.6], [-79.7, 7.5], [-79.5, 8.15]], r: 0.22 },                                  // golfe de Panama
];
for (const c of SEA_CUT) {
  for (let s = 0; s < c.pts.length - 1; s++) {
    const a = c.pts[s], b = c.pts[s + 1];
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05);
    for (let k = 0; k <= n; k++) {
      const lon = a[0] + (b[0] - a[0]) * k / n, lat = a[1] + (b[1] - a[1]) * k / n;
      for (let y = 0; y < SH; y++) {
        const cy = LAT0 - (y + 0.5) / SH * (LAT0 - LAT1);
        if (Math.abs(cy - lat) > c.r) continue;
        for (let x = 0; x < SW; x++) {
          const cx = LON0 + (x + 0.5) / SW * (LON1 - LON0);
          if (Math.hypot(cx - lon, cy - lat) <= c.r) mask[y * SW + x] = 0;
        }
      }
    }
  }
}
const bytes = Buffer.alloc(Math.ceil(SW * SH / 8));
for (let i = 0; i < SW * SH; i++) if (mask[i]) bytes[i >> 3] |= 1 << (i & 7);
const b64 = bytes.toString('base64');
const bytesHR = Buffer.alloc(Math.ceil(SW2 * SH2 / 8));
for (let i = 0; i < SW2 * SH2; i++) if (maskHR[i]) bytesHR[i >> 3] |= 1 << (i & 7);
const b64hr = bytesHR.toString('base64');

// ---- relief : [lon, lat, rayonLon, rayonLat, hauteur]
const RELIEF = [
  // Rocheuses
  [-150, 62, 9, 4, 0.85], [-141, 59, 9, 4, 0.9], [-131, 55, 8, 4, 0.95], [-121, 50, 7, 4, 0.95], [-113, 45, 7, 4, 0.9],
  [-109, 39, 6, 4, 0.85], [-106, 33, 6, 4, 0.7], [-104, 27, 5, 4, 0.6],
  // Alaska
  [-150, 65, 7, 3, 0.9], [-143, 62, 6, 3, 0.7],
  // Appalaches
  [-80, 36, 5, 3, 0.45], [-77, 41, 5, 3, 0.45], [-72, 44, 4, 2, 0.35],
  // Groenland (calotte)
  [-42, 72, 14, 8, 1.0], [-45, 64, 10, 5, 0.8],
  // Andes
  [-72, 6, 3, 5, 0.8], [-75, -4, 3, 6, 0.95], [-74, -15, 3, 7, 1.1], [-69, -24, 3, 6, 1.1], [-70, -35, 2.5, 6, 1.0], [-71, -46, 2.5, 6, 0.85],
  // Bouclier brésilien / Guyanes
  [-44, -18, 8, 5, 0.45], [-61, 4, 5, 3, 0.35],
  // Scandinavie / Écosse
  [13, 64, 5, 4, 0.5], [-4, 57, 3, 2.5, 0.35], [-8, 43, 5, 1, 0.25],
  // Pyrénées / Alpes / Carpates / Caucase
  [0, 42.7, 3, 1, 0.45], [9, 46.2, 6, 1.8, 0.85], [23, 46, 5, 2, 0.5], [44, 43, 4, 1.2, 0.8],
  // Atlas / hauts plateaux
  [-5, 32, 9, 2.2, 0.75], [4, 35, 5, 1.5, 0.45],
  // Oural / Sibérie / Altaï
  [60, 61, 2, 8, 0.45], [98, 63, 7, 4, 0.5], [130, 63, 7, 4, 0.6], [88, 49, 5, 2, 0.55],
  // Zagros / Iran / Afghanistan
  [48, 33, 6, 3, 0.65], [66, 34, 5, 2.5, 0.8],
  // Himalaya / Tibet / Tien Shan
  [75, 36, 6, 2, 1.15], [85, 29, 7, 1.8, 1.25], [93, 29, 6, 2, 1.1], [88, 33, 11, 3.5, 1.0],
  // Asie du Sud-Est / Chine
  [104, 25, 5, 4, 0.55], [114, 27, 5, 4, 0.45], [128, 37, 2, 2, 0.6],
  // Japon / Kamtchatka / Philippines
  [138, 36, 2, 2.5, 0.6], [160, 55, 3, 5, 0.7], [121, 8, 2, 4, 0.45], [100, 5, 3, 2, 0.35], [100, 18, 4, 3, 0.45],
  // Afrique de l'Est / Éthiopie / Drakensberg / Madagascar
  [38, 9, 4, 3, 0.7], [36, -3, 3, 4, 0.55], [29, -29, 3, 2, 0.5], [47, -19, 2, 4, 0.45],
  // Australie / Nouvelle-Zélande / Nouvelle-Guinée
  [148, -36, 3, 3, 0.55], [135, -25, 8, 3, 0.35], [170.5, -43.5, 1.5, 3, 0.55], [140, -5, 6, 2, 0.6],
];
// ---- déserts / arides : [lon, lat, rayonLon, rayonLat, force]
const DESERT = [
  [0, 23, 32, 9, 1], [45, 23, 11, 8, 1], [60, 38, 13, 7, 0.8], [105, 42, 14, 5, 0.8],
  [132, -25, 15, 7, 0.9], [22, -24, 7, 5, 0.7], [-69, -23, 2.5, 6, 0.8], [-110, 31, 8, 5, 0.6],
  [-60, -45, 6, 4, 0.5], [-42, -8, 6, 4, 0.4],
];

const out = `/* Escales — géographie mondiale (généré par tools/make-land.js)
   Terres : Natural Earth 1:50m, domaine public. Ne pas éditer à la main. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LAND = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SW = ${SW}, SH = ${SH}, LON0 = ${LON0}, LON1 = ${LON1}, LAT0 = ${LAT0}, LAT1 = ${LAT1};
  var W = ${W}, H = ${H};
  var SW2 = ${SW2}, SH2 = ${SH2};
  var MASK = '${b64}';
  var MASKHR = '${b64hr}';

  var bytes;
  if (typeof atob === 'function') { var bin = atob(MASK); bytes = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); }
  else bytes = new Uint8Array(Buffer.from(MASK, 'base64'));
  var N = SW * SH, land = new Uint8Array(N);
  for (var i = 0; i < N; i++) land[i] = (bytes[i >> 3] >> (i & 7)) & 1;

  // masque haute définition (affichage de la carte) : polygones bruts, sans chenaux creusés
  function decodeMask(s, n) {
    var by;
    if (typeof atob === 'function') { var bin = atob(s); by = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) by[i] = bin.charCodeAt(i); }
    else by = new Uint8Array(Buffer.from(s, 'base64'));
    var out = new Uint8Array(n);
    for (var k = 0; k < n; k++) out[k] = (by[k >> 3] >> (k & 7)) & 1;
    return out;
  }
  var hr = decodeMask(MASKHR, SW2 * SH2);

  // distance de chamfer (x1000) vers les cellules opposées
  function chamfer(isSeed) {
    var d = new Int32Array(N), INF = 120000000;
    for (var i = 0; i < N; i++) d[i] = isSeed(i) ? 0 : INF;
    for (var y = 0; y < SH; y++) for (var x = 0; x < SW; x++) {
      var j = y * SW + x, v = d[j]; if (!v) continue;
      if (x > 0 && d[j - 1] + 1000 < v) v = d[j - 1] + 1000;
      if (y > 0) {
        if (d[j - SW] + 1000 < v) v = d[j - SW] + 1000;
        if (x > 0 && d[j - SW - 1] + 1414 < v) v = d[j - SW - 1] + 1414;
        if (x < SW - 1 && d[j - SW + 1] + 1414 < v) v = d[j - SW + 1] + 1414;
      }
      d[j] = v;
    }
    for (var y2 = SH - 1; y2 >= 0; y2--) for (var x2 = SW - 1; x2 >= 0; x2--) {
      var k = y2 * SW + x2, w = d[k]; if (!w) continue;
      if (x2 < SW - 1 && d[k + 1] + 1000 < w) w = d[k + 1] + 1000;
      if (y2 < SH - 1) {
        if (d[k + SW] + 1000 < w) w = d[k + SW] + 1000;
        if (x2 < SW - 1 && d[k + SW + 1] + 1414 < w) w = d[k + SW + 1] + 1414;
        if (x2 > 0 && d[k + SW - 1] + 1414 < w) w = d[k + SW - 1] + 1414;
      }
      d[k] = w;
    }
    return d;
  }
  var dSea = chamfer(function (i) { return !land[i]; });   // 0 en mer ; distance à la mer pour la terre
  var dLand = chamfer(function (i) { return !!land[i]; }); // 0 sur terre ; distance à la terre pour la mer
  var field = new Float32Array(N);
  for (var i2 = 0; i2 < N; i2++) {
    if (land[i2]) field[i2] = Math.min(0.25, 0.006 + (dSea[i2] / 1000) * 0.008);
    else field[i2] = -Math.min(0.30, 0.004 + (dLand[i2] / 1000) * 0.008);
  }

  function xOfLon(lon) { return (lon - LON0) / (LON1 - LON0) * W; }
  function yOfLat(lat) { return (LAT0 - lat) / (LAT0 - LAT1) * H; }
  function lonOf(x) { return LON0 + x / W * (LON1 - LON0); }
  function latOf(y) { return LAT0 - y / H * (LAT0 - LAT1); }
  function cellIndex(wx, wy) {
    var gx = Math.floor(wx / W * SW), gy = Math.floor(wy / H * SH);
    if (gx < 0) gx = 0; else if (gx >= SW) gx = SW - 1;
    if (gy < 0) gy = 0; else if (gy >= SH) gy = SH - 1;
    return gy * SW + gx;
  }
  function fieldAt(wx, wy) { return field[cellIndex(wx, wy)]; }
  function isLand(wx, wy) { return !!land[cellIndex(wx, wy)]; }
  function cellField(gx, gy) { return field[gy * SW + gx]; }
  function cellLand(gx, gy) { return land[gy * SW + gx]; }

  // ---- champ de hachage et bruit
  function hash(ix, iy, s) {
    var h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, y, s) {
    var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    var ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    var a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  function fbm(x, y, s, oct) {
    var v = 0, amp = 0.5, f = 1, tot = 0;
    for (var i = 0; i < (oct || 3); i++) { v += amp * vnoise(x * f, y * f, s + i * 17); tot += amp; amp *= 0.5; f *= 2; }
    return v / tot;
  }

  var RELIEF = ${JSON.stringify(RELIEF)};
  var DESERT = ${JSON.stringify(DESERT)};
  var RB = [], DB = [];
  for (var r = 0; r < RELIEF.length; r++) {
    var q = RELIEF[r];
    RB.push([xOfLon(q[0]), yOfLat(q[1]), q[2] / (LON1 - LON0) * W, q[3] / (LAT0 - LAT1) * H, q[4]]);
  }
  for (var t = 0; t < DESERT.length; t++) {
    var z = DESERT[t];
    DB.push([xOfLon(z[0]), yOfLat(z[1]), z[2] / (LON1 - LON0) * W, z[3] / (LAT0 - LAT1) * H, z[4]]);
  }
  function blobs(list, wx, wy, k) {
    var s = 0;
    for (var i = 0; i < list.length; i++) {
      var b = list[i], dx = (wx - b[0]) / b[2], dy = (wy - b[1]) / b[3];
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1) { var v = 1 - d; s += v * v * b[4]; }
    }
    return s * (k || 1);
  }
  function relief(wx, wy) { return blobs(RB, wx, wy, 1) + (fbm(wx / 34, wy / 34, 31, 3) - 0.5) * 0.5; }
  function desert(wx, wy) {
    var s = 0;
    for (var i = 0; i < DB.length; i++) {
      var b = DB[i], dx = (wx - b[0]) / b[2], dy = (wy - b[1]) / b[3];
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1.35) { var v = Math.max(0, 1 - d / 1.35); s = Math.max(s, Math.min(1, v * 1.6 * b[4])); }
    }
    return s;
  }

  return {
    SW: SW, SH: SH, SW2: SW2, SH2: SH2, hr: hr, W: W, H: H, LON0: LON0, LON1: LON1, LAT0: LAT0, LAT1: LAT1,
    xOfLon: xOfLon, yOfLat: yOfLat, lonOf: lonOf, latOf: latOf,
    field: fieldAt, isLand: isLand, cellField: cellField, cellLand: cellLand, land: land, fieldGrid: field,
    relief: relief, desert: desert, hash: hash, vnoise: vnoise, fbm: fbm,
  };
});
`;
fs.writeFileSync(path.join(__dirname, '..', 'shared', 'land.js'), out);
// mini carte ASCII de contrôle
let s = '';
for (let y = 0; y < SH; y += 12) {
  for (let x = 0; x < SW; x += 6) s += mask[y * SW + x] ? '#' : '.';
  s += '\n';
}
console.log('land.js écrit :', out.length, 'octets ; cellules terre :', mask.reduce((a, b) => a + b, 0));

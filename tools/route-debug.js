/* Liste les traversées de terre des routes, groupées par zone. node tools/route-debug.js [route] */
'use strict';
const WORLD = require('../shared/world.js');
const LAND = require('../shared/land.js');
const W = WORLD.W;
function wrapX(x) { return ((x % W) + W) % W; }
const seen = {};
for (const r of WORLD.routes) {
  if (!(r.from < r.to)) continue;
  const hits = [];
  for (let i = 0; i < r.line.length; i++) {
    const pt = r.line[i], fx = wrapX(pt[0]);
    const f = LAND.field(fx, pt[1]);
    if (f > -0.006) hits.push({ i: i, lon: LAND.lonOf(fx), lat: LAND.latOf(pt[1]), f: f });
  }
  if (!hits.length) continue;
  // regrouper par proximité
  const groups = [];
  for (const h of hits) {
    const g = groups.find((x) => Math.abs(x.i1 - h.i) <= 4);
    if (g) { g.i1 = h.i; g.lons.push(h.lon); g.lats.push(h.lat); g.fmax = Math.max(g.fmax, h.f); }
    else groups.push({ i0: h.i, i1: h.i, lons: [h.lon], lats: [h.lat], fmax: h.f });
  }
  console.log((r.from + '>' + r.to).padEnd(26) + ' len=' + r.length.toFixed(0) + ' : ' + groups.map((g) => '[' + Math.min(...g.lons).toFixed(1) + '..' + Math.max(...g.lons).toFixed(1) + ' lon, ' + Math.min(...g.lats).toFixed(1) + '..' + Math.max(...g.lats).toFixed(1) + ' lat f=' + g.fmax.toFixed(3) + ' pts ' + g.i0 + '-' + g.i1 + ']').join(' '));
}

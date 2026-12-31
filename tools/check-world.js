/* Vérifie que les ports sont au bord de l'eau et qu'aucune route ne traverse la terre.
   node tools/check-world.js */
'use strict';
const WORLD = require('../shared/world.js');
const LAND = require('../shared/land.js');
const W = WORLD.W, H = WORLD.H;
function wrapX(x) { return ((x % W) + W) % W; }
let bad = 0;
for (const p of WORLD.PORTS) {
  const f = LAND.field(p.x, p.y);
  const ok = f < -0.004 && f > -0.3;
  if (!ok) {
    bad++;
    // suggère le point de mer le plus proche
    let best = null;
    for (let r = 1; r <= 30 && !best; r++) for (let a = 0; a < 16; a++) {
      const wx = p.x + Math.cos(a / 16 * 6.283) * r * 4, wy = p.y + Math.sin(a / 16 * 6.283) * r * 4;
      if (LAND.field(wx, wy) < -0.012) { best = [LAND.lonOf(wx).toFixed(1), LAND.latOf(wy).toFixed(1), Math.round(wx), Math.round(wy)]; break; }
    }
    console.log('BAD port ' + p.id.padEnd(12) + ' f=' + f.toFixed(3) + (best ? '  → mer la plus proche : lon=' + best[0] + ' lat=' + best[1] + ' (' + best[2] + ',' + best[3] + ')' : ''));
  } else console.log('ok  port ' + p.id.padEnd(12) + ' f=' + f.toFixed(3));
}
for (const r of WORLD.routes) {
  let worst = -9, at = null, where = null;
  for (const pt of r.line) {
    const fx = wrapX(pt[0]);
    const f = LAND.field(fx, pt[1]), lon = LAND.lonOf(fx), lat = LAND.latOf(pt[1]);
    if (lon > 32 && lon < 33.6 && lat > 28.2 && lat < 31.5) continue;   // le canal et le golfe de Suez, plus étroits que la maille des terres
    if (f > worst) { worst = f; at = pt; where = fx; }
  }
  const ok = worst < -0.006;
  if (!ok) bad++;
  console.log((ok ? 'ok  ' : 'BAD ') + (r.from + '>' + r.to).padEnd(28) + ' len=' + r.length.toFixed(0).padStart(4) + ' jours=' + (r.length / WORLD.SPEED).toFixed(2) + (ok ? '' : ' fmax=' + worst.toFixed(3) + ' @lon=' + LAND.lonOf(wrapX(at[0])).toFixed(1) + ' lat=' + LAND.latOf(at[1]).toFixed(1)));
}
console.log(bad ? bad + ' problème(s)' : 'Monde valide');
process.exit(bad ? 1 : 0);

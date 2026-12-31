/* Sonde : node tools/probe.js "lon,lat" "lon,lat" ... → f (négatif = mer) et terre */
'use strict';
const LAND = require('../shared/land.js');
for (const a of process.argv.slice(2)) {
  const [lon, lat] = a.split(',').map(Number);
  const wx = LAND.xOfLon(lon), wy = LAND.yOfLat(lat), f = LAND.field(wx, wy);
  console.log(a.padEnd(16), 'f=' + f.toFixed(3), f < -0.004 ? 'MER' : 'TERRE');
}

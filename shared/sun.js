/* Escales — l'heure du lieu et la hauteur du soleil.
   L'heure affichée est l'heure légale du port (été compris) ; en mer, celle du fuseau que traverse le navire.
   La lumière vient de la vraie hauteur du soleil : saison, latitude et longitude comptent. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SUN = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const M = (typeof module === 'object' && module.exports ? require('./i18n.js') : self.I18N).M;
  const RAD = Math.PI / 180, HOUR = 3600000, RISE = -0.83;   // bord du soleil à l'horizon, réfraction comprise
  const ZONES = {
    hambourg: 'Europe/Berlin', rotterdam: 'Europe/Amsterdam', londres: 'Europe/London', genes: 'Europe/Rome',
    newyork: 'America/New_York', sanfrancisco: 'America/Los_Angeles', vancouver: 'America/Vancouver', pointhope: 'America/Anchorage',
    lima: 'America/Lima', rio: 'America/Sao_Paulo', buenosaires: 'America/Argentina/Buenos_Aires', panama: 'America/Panama',
    lecap: 'Africa/Johannesburg', daressalaam: 'Africa/Dar_es_Salaam', mombasa: 'Africa/Nairobi', lagos: 'Africa/Lagos', dakar: 'Africa/Dakar',
    karachi: 'Asia/Karachi', colombo: 'Asia/Colombo', calcutta: 'Asia/Kolkata', bangkok: 'Asia/Bangkok', singapour: 'Asia/Singapore',
    manille: 'Asia/Manila', hongkong: 'Asia/Hong_Kong', shanghai: 'Asia/Shanghai', tokyo: 'Asia/Tokyo',
    sydney: 'Australia/Sydney', auckland: 'Pacific/Auckland',
  };
  const fmts = {};
  const wrap = function (h) { return (h % 24 + 24) % 24; };

  // heure légale, 0 à 24 ; port : identifiant, ou null en mer
  function clock(now, port, lon) {
    const z = ZONES[port];
    if (!z) return wrap(now / HOUR + Math.round(lon / 15));
    const f = fmts[z] || (fmts[z] = new Intl.DateTimeFormat('en-GB', { timeZone: z, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
    const p = {}; f.formatToParts(now).forEach(function (q) { p[q.type] = +q.value; });
    return p.hour + p.minute / 60;
  }

  // alt : hauteur en degrés ; ha : heures depuis midi solaire (-12 à 12) ; half : demi-durée du jour, en heures
  // solar : impose l'heure solaire (salon accéléré)
  function sky(now, lat, lon, solar) {
    const y = new Date(now), n = (now - Date.UTC(y.getUTCFullYear(), 0, 1)) / 86400000, g = 2 * Math.PI / 365 * (n - 0.5);
    const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g)) / 60;
    const ha = wrap(solar === undefined ? now / HOUR + lon / 15 + eq : solar) - 12, f = lat * RAD;
    const alt = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(ha * 15 * RAD)) / RAD;
    const c = (Math.sin(RISE * RAD) - Math.sin(f) * Math.sin(dec)) / (Math.cos(f) * Math.cos(dec));
    return { alt: alt, ha: ha, half: c <= -1 ? 12 : c >= 1 ? 0 : Math.acos(c) / RAD / 15 };
  }

  function phase(s) {
    const am = s.ha < 0;
    if (s.half === 0) return s.alt < -6 ? M('nuit polaire') : M('crépuscule polaire');
    if (s.half === 12) return Math.abs(s.ha) > 9 ? M('soleil de minuit') : M('jour polaire');
    return s.alt < -6 ? M('nuit') : s.alt < RISE ? (am ? M('aube') : M('crépuscule')) : s.alt < 5 && Math.abs(s.ha) > s.half - 1 ? (am ? M('lever du soleil') : M('coucher du soleil')) : M('jour');
  }
  return { ZONES: ZONES, RISE: RISE, clock: clock, sky: sky, phase: phase };
});

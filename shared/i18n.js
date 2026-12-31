/* Escales — français ou anglais. La phrase française sert de clé ; l'anglais est dans shared/en.js.
   Au navigateur, M('phrase') rend aussitôt la langue choisie. Au serveur (M.tokens), il rend un jeton que
   chaque joueur lit dans sa langue : render(texte, langue). Changer de langue recharge la page. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./en.js'), root);
  else root.I18N = factory(root.EN, root);
})(typeof self !== 'undefined' ? self : this, function (EN, root) {
  'use strict';
  const hash = function (s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return String(h >>> 0); };
  const byHash = {};
  Object.keys(EN).forEach(function (fr) { byHash[hash(fr)] = fr; });
  let stored = null;
  try { stored = root.localStorage.getItem('pe.lang'); } catch (e) {}
  const nav = root.navigator && root.document ? String(root.navigator.language || 'fr') : 'fr';
  const I = { lang: stored === 'fr' || stored === 'en' ? stored : /^fr/i.test(nav) ? 'fr' : 'en', tokens: false };
  I.tr = function (fr, lang) { return (lang || I.lang) === 'en' && Object.prototype.hasOwnProperty.call(EN, fr) ? EN[fr] : fr.replace(/§.*$/, ''); };   // « § » : précise le sens pour l'anglais
  I.M = function (fr) { return I.tokens ? '\u0001' + hash(fr) + '\u0002' : I.tr(fr); };
  const casing = { l: function (s) { return s.toLowerCase(); }, f: function (s) { return s.charAt(0).toLowerCase() + s.slice(1); }, c: function (s) { return s.charAt(0).toUpperCase() + s.slice(1); } };
  const locale = function (lang) { return (lang || I.lang) === 'en' ? 'en-GB' : 'fr-FR'; };
  I.render = function (s, lang) {
    return String(s).replace(/(?:\u0004([lfc]))?\u0001(\d+)\u0002/g, function (all, c, h) { const t = byHash[h] === undefined ? '' : I.tr(byHash[h], lang); return c ? casing[c](t) : t; })
      .replace(/\u0005([-\d.]+)\u0006/g, function (all, n) { return Number(n).toLocaleString(locale(lang)); })
      .replace(/ : /g, (lang || I.lang) === 'en' ? ': ' : ' : ');
  };
  // majuscules et minuscules d'une phrase traduite ; au serveur, la marque attend la langue du lecteur
  const cased = function (c, s) { s = String(s); return s.charAt(0) === '\u0001' ? '\u0004' + c + s : casing[c](s); };
  I.lower = function (s) { return cased('l', s); };
  I.lowerFirst = function (s) { return cased('f', s); };
  I.cap = function (s) { return cased('c', s); };
  I.num = function (n) { return I.tokens ? '\u0005' + n + '\u0006' : Number(n).toLocaleString(locale()); };
  I.dec = function (s) { return I.lang === 'en' ? String(s) : String(s).replace('.', ','); };
  // tout ce qui arrive du serveur, pour JSON.parse(texte, I18N.revive)
  I.revive = function (k, v) { return typeof v === 'string' && /[\u0001\u0005]/.test(v) ? I.render(v) : v; };
  I.locale = locale;
  // la page elle-même : textes et attributs
  I.page = function (doc) {
    if (I.lang !== 'en') return;
    doc.documentElement.lang = 'en';
    const w = doc.createTreeWalker(doc.body, 4);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.nodeValue.trim(); if (t && EN[t] !== undefined) n.nodeValue = n.nodeValue.replace(t, EN[t]); }
    ['placeholder', 'title', 'aria-label'].forEach(function (a) {
      doc.querySelectorAll('[' + a + ']').forEach(function (el) { const t = el.getAttribute(a); if (EN[t] !== undefined) el.setAttribute(a, EN[t]); });
    });
  };
  return I;
});

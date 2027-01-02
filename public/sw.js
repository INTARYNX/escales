/* Escales — service worker : coque hors ligne, données toujours fraîches */
'use strict';
const CACHE = 'pe-v98';
const SHELL = ['/', '/index.html', '/style.css', '/manifest.webmanifest',
  '/shared/en.js', '/shared/i18n.js', '/shared/land.js', '/shared/world.js', '/shared/pilot.js', '/shared/rescue.js', '/shared/field.js', '/shared/daily.js', '/shared/monde.js', '/shared/aleas.js', '/shared/trafic.js', '/shared/game.js', '/shared/sun.js',
  '/js/gfx.js', '/js/ships.js', '/js/city.js', '/js/harbor.js', '/js/offices.js', '/js/rooms.js', '/js/fortune.js', '/js/gauge.js', '/js/chart.js', '/js/pilot.js', '/js/rescue.js', '/js/wreck.js', '/js/field.js', '/js/app.js',
  '/img/bulkhead.png', '/img/pegboard.png', '/img/wood.png', '/img/window.png',
  '/img/telegraph.webp', '/img/telegraph-lever.webp', '/img/telegraph-hub.webp',
  '/img/wall-caboteur.png', '/img/window-caboteur.png', '/img/wall-grand.png', '/img/window-grand.png', '/img/wall-conteneur.png', '/img/window-conteneur.png',
  '/icons/escales-192.png', '/icons/escales-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.indexOf('/api/') === 0) return;
  e.respondWith(
    fetch(e.request).then(function (res) {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
      return res;
    }).catch(function () {
      return caches.match(e.request).then(function (hit) { return hit || caches.match('/index.html'); });
    })
  );
});
// notifications : le serveur envoie { title, body } ; un toucher ouvre le jeu sur la journée
self.addEventListener('push', function (e) {
  let m = {};
  try { m = e.data.json(); } catch (err) {}
  e.waitUntil(self.registration.showNotification(m.title || 'Escales', { body: m.body || '', icon: '/icons/escales-192.png', tag: 'escales', renotify: true, lang: 'fr' }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (l) { return l.length ? l[0].focus() : self.clients.openWindow('/'); }));
});

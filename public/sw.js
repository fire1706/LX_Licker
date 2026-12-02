// Minimal service worker: makes the app installable and shows a friendly page
// when the host PC can't be reached. Data (API calls) is never cached, so
// scores and rankings are always live.
const CACHE = 'kicker-shell-v1';
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll([OFFLINE_URL, '/icons/icon-192x192.png'])));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate') return; // let the browser handle everything else
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE_URL)));
});

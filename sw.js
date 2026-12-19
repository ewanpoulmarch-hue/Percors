// Service worker : app utilisable hors-ligne (les cartes déjà vues restent en cache)
const APP = 'percors-app-v1', TILES = 'percors-tiles-v1';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(APP).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest']))); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const isTile = /wmts|tile\.opentopomap|elevation-tiles-prod/.test(u.href);
  if (isTile) {
    e.respondWith(caches.open(TILES).then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok) c.put(e.request, r.clone());
      return r;
    }));
  } else if (u.origin === location.origin) {
    e.respondWith(fetch(e.request).then((r) => { const cl = r.clone(); caches.open(APP).then((c) => c.put(e.request, cl)); return r; }).catch(() => caches.match(e.request).then((m) => m || caches.match('./index.html'))));
  }
});

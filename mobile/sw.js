/**
 * FloraSIG — Service Worker (Offline-First + Cache de Tiles de Mapa)
 */
const APP_CACHE = 'flora-sig-app-v1';
const TILE_CACHE = 'flora-sig-tiles-v1';

const APP_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/mobile.css',
  './vendor/leaflet/leaflet.css',
  './vendor/leaflet/leaflet.js',
  './js/geo.js',
  './js/species-db.js',
  './js/zip-engine.js',
  './js/db.js',
  './js/photo-stamp.js',
  './js/map-controller.js',
  './js/app.js',
  './icons/icon-192.svg',
  './icons/icon-512.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) => cache.addAll(APP_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== APP_CACHE && k !== TILE_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

function isMapTileUrl(url) {
  return (
    url.includes('tile.openstreetmap.org') ||
    url.includes('arcgisonline.com/ArcGIS/rest/services/World_Imagery') ||
    url.includes('unpkg.com/leaflet')
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  if (isMapTileUrl(req.url)) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const resp = await fetch(req);
          if (resp && (resp.ok || resp.type === 'opaque')) {
            cache.put(req, resp.clone());
          }
          return resp;
        } catch (err) {
          return cached || new Response('', { status: 503 });
        }
      })
    );
    return;
  }

  // App shell: Cache-First com atualização em background
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(APP_CACHE).then((c) => c.put(req, copy));
          }
          return resp;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});

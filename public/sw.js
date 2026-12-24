/* NetInfantry service worker.
 *  - Navigations: network-first (fresh deploys), fallback to the cached shell.
 *  - <BASE>assets/* and <BASE>icons/*: cache-first (immutable/versioned content).
 * Keep PRECACHE in sync with src/assets/manifest.ts (manifest.test.ts checks it).
 *
 * Sub-path aware: GitHub Pages serves this app under /Game-Of-War/, so every path is
 * resolved relative to the service worker's scope (`BASE`) rather than the origin
 * root. At the origin root (local dev), `BASE` is just "/".
 */
const CACHE = 'netinfantry-v4';
const BASE = new URL(self.registration.scope).pathname;
const PRECACHE = [
  `${BASE}`,
  `${BASE}manifest.webmanifest`,
  `${BASE}icons/icon-192.png`,
  `${BASE}icons/icon-512.png`,
  `${BASE}assets/models/player.gltf`,
  `${BASE}assets/models/enemy.gltf`,
  `${BASE}assets/models/item.gltf`,
  `${BASE}assets/audio/pickup.wav`,
  `${BASE}assets/audio/adventure.mp3`,
  `${BASE}assets/ui/hud-atlas.png`,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(BASE, copy));
          return response;
        })
        .catch(() => caches.match(BASE)),
    );
    return;
  }

  if (url.pathname.startsWith(`${BASE}assets/`) || url.pathname.startsWith(`${BASE}icons/`)) {
    // cache-first for immutable/versioned assets.
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      }),
    );
    return;
  }

  // everything else: network-first with cache fallback.
  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
        return response;
      })
      .catch(() => caches.match(request)),
  );
});

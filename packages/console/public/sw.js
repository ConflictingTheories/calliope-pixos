/* global caches */
/*
 * PixoSpritz Console — Offline-First Service Worker
 * Caches the Console app shell, immutable Vite chunks, fonts, and played .pxz/.pxa cartridges
 * while keeping /api/* requests strictly network-only so auth and cloud sync stay fresh.
 */
const CACHE_NAME = 'pixospritz-console-v2';

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

/**
 * Returns true for requests safe to cache for offline Console playback.
 * @param {URL} url
 * @returns {boolean}
 */
function isCacheableAsset(url) {
  if (url.pathname.startsWith('/api/')) return false;
  return (
    url.pathname.includes('/assets/') ||
    /\.(?:js|css|png|jpg|jpeg|webp|svg|woff2?|ttf|pxz|pxa|pxpack|json)$/i.test(url.pathname)
  );
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Navigation requests: network-first with cached shell fallback for offline launches
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then(hit => hit || caches.match('./index.html')))
    );
    return;
  }

  // Network-first for cartridges, manifests, and non-hashed scripts/styles so updates arrive immediately.
  // Stale-while-revalidate only for immutable Vite hashed assets under /assets/.
  if (isCacheableAsset(url)) {
    const isImmutableChunk = url.pathname.includes('/assets/');
    if (isImmutableChunk) {
      event.respondWith(
        caches.open(CACHE_NAME).then(cache =>
          cache.match(request).then(cached => {
            const networkFetch = fetch(request)
              .then(response => {
                if (response.ok) cache.put(request, response.clone());
                return response;
              })
              .catch(() => cached);
            return cached || networkFetch;
          })
        )
      );
      return;
    }
    event.respondWith(
      caches.open(CACHE_NAME).then(cache =>
        fetch(request)
          .then(response => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => cache.match(request))
      )
    );
  }
});

/* global self, caches, fetch, URL */
// Service Worker Tchoply PWA Terrain (ADR-0006)
// Met en cache uniquement le shell statique de l'application ; aucun secret ni réponse API sensible n'est mis en cache.
const CACHE_NAME = 'tchoply-pwa-shell-v1';
const SHELL_URLS = ['/terrain', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_URLS)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/')) return;

  event.respondWith(
    fetch(req).catch(() => caches.match(req).then((cached) => cached || caches.match('/terrain')))
  );
});

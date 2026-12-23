const CACHE = 'roms-pwa-v15';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './src/app.js',
  './src/config.js',
  './src/store.js',
  './src/ui.js',
  './src/utils.js',
  './src/api.js',
  './src/services/orderService.js',
  './src/app/runtime.js',
  './src/app/helpers.js',
  './src/app/nav.js',
  './src/app/sync.js',
  './src/app/modals.js',
  './src/app/export.js',
  './src/app/shell.js',
  './src/views/login.js',
  './src/views/customer.js',
  './src/views/frontdesk.js',
  './src/views/kitchen.js',
  './src/views/owner.js',
  './src/views/orders.js',
  './src/views/accounting.js',
  './src/views/branches.js',
  './src/views/admin.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  const isNavigation = event.request.mode === 'navigate';
  if (isNavigation) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('./index.html', copy));
          return response;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});

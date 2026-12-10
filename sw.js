const CACHE_NAME = 'purchase-tracker-web-v21';
const APP_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './favicon.png',
  './icons/Icon-192.png',
  './icons/Icon-512.png',
  './icons/Icon-maskable-192.png',
  './icons/Icon-maskable-512.png',
  './css/styles.css',
  './js/app.js',
  './js/constants.js',
  './js/formatters.js',
  './js/models.js',
  './js/merge.js',
  './js/githubStorage.js',
  './js/store.js',
  './js/ui/components.js',
  './js/ui/icons.js',
  './js/ui/loginView.js',
  './js/ui/modals.js',
  './js/ui/homeView.js',
  './js/ui/calendarView.js',
  './js/ui/chartsView.js',
  './js/ui/templatesView.js',
  './js/ui/categoriesView.js',
  './js/ui/backupView.js',
  './js/ui/guideView.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_ASSETS))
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
  const url = new URL(event.request.url);
  // Never intercept GitHub API requests
  if (url.hostname === 'api.github.com' || event.request.method !== 'GET') {
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200 && url.origin === self.location.origin) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          const indexCached = await caches.match('./index.html');
          if (indexCached) return indexCached;
        }
        return Response.error();
      })
  );
});

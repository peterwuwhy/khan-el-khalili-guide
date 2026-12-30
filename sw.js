const CACHE_NAME = 'khan-el-khalili-guide-v10';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './data.js',
  './logic.js',
  './app.js',
  './manifest.json',
  './assets/hero-bazaar.jpg',
  './assets/craft-treasures.jpg',
  './assets/craft-metalwork.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cache-first runtime caching for item, shop & food photos; network-first for HTML/JS/CSS app shell
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  const isItemPhoto =
    url.origin === self.location.origin &&
    (url.pathname.includes('/assets/items/') ||
      url.pathname.includes('/assets/shops/') ||
      url.pathname.includes('/assets/food/'));

  if (isItemPhoto) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request)
          .then((resp) => {
            if (resp && resp.status === 200 && resp.type === 'basic') {
              const copy = resp.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
            }
            return resp;
          })
          .catch(() => caches.match(event.request));
      })
    );
    return;
  }

  const isHtmlNav =
    event.request.mode === 'navigate' ||
    (event.request.headers.get('accept') || '').includes('text/html');

  event.respondWith(
    fetch(event.request)
      .then((resp) => {
        if (resp && resp.status === 200 && resp.type === 'basic') {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return resp;
      })
      .catch(() =>
        caches
          .match(event.request)
          .then((cached) => cached || (isHtmlNav ? caches.match('./index.html') : undefined))
      )
  );
});

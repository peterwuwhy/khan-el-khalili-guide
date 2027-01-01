const CACHE_NAME = 'khan-el-khalili-guide-v11';

const CORE_ASSETS = [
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

const PHOTO_ASSETS = [
  // Luxor real photos (7)
  './assets/luxor/luxor-souk-entrance.jpg',
  './assets/luxor/luxor-souk-alley.jpg',
  './assets/luxor/luxor-alabaster-glow.jpg',
  './assets/luxor/luxor-alabaster-workshop.jpg',
  './assets/luxor/luxor-spices.jpg',
  './assets/luxor/luxor-temple-night.jpg',
  './assets/luxor/luxor-nile-ferry.jpg',
  // Cairo honest shop storefronts (6)
  './assets/shops/jordi-bazar.jpg',
  './assets/shops/galal-souvenir.jpg',
  './assets/shops/fair-trade-egypt.jpg',
  './assets/shops/nefertari-organics.jpg',
  './assets/shops/abu-auf.jpg',
  './assets/shops/el-sagha-gold.jpg',
  // Cairo food & cafe photos (6)
  './assets/food/el-fishawy.jpg',
  './assets/food/naguib-mahfouz.jpg',
  './assets/food/farahat-pigeon.jpg',
  './assets/food/el-dahan.jpg',
  './assets/food/el-malky.jpg',
  './assets/food/street-food.jpg',
  // Cairo 30 catalog item photos (30)
  './assets/items/alabaster-bowl.jpg',
  './assets/items/authentic-papyrus.jpg',
  './assets/items/blown-glass-perfume-bottle.jpg',
  './assets/items/brass-fanoos-lantern.jpg',
  './assets/items/brass-mabkhara-bakhoor.jpg',
  './assets/items/camel-bone-box.jpg',
  './assets/items/cotton-galabiya.jpg',
  './assets/items/dukkah-spices.jpg',
  './assets/items/egyptian-coffee-kanaka.jpg',
  './assets/items/egyptian-cotton-scarf.jpg',
  './assets/items/egyptian-saffron.jpg',
  './assets/items/egyptian-shisha-pipe.jpg',
  './assets/items/gold-cartouche.jpg',
  './assets/items/hammered-copper-tray.jpg',
  './assets/items/handmade-leather-goods.jpg',
  './assets/items/handwoven-kilim-rug.jpg',
  './assets/items/hieroglyph-bookmarks-totes.jpg',
  './assets/items/karkadeh-hibiscus.jpg',
  './assets/items/mother-of-pearl-box.jpg',
  './assets/items/nefertari-skincare.jpg',
  './assets/items/pharaoh-magnets.jpg',
  './assets/items/pure-perfume-oil.jpg',
  './assets/items/sand-art-bottle.jpg',
  './assets/items/scam-banana-papyrus.jpg',
  './assets/items/scam-fake-antiquities.jpg',
  './assets/items/scarab-stone-amulet.jpg',
  './assets/items/silver-ankh-horus.jpg',
  './assets/items/silver-cartouche.jpg',
  './assets/items/siwa-medjool-dates.jpg',
  './assets/items/stone-pyramid-set.jpg',
];

const ALL_OFFLINE_ASSETS = [...CORE_ASSETS, ...PHOTO_ASSETS];

async function broadcastToClients(payload) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
  for (const client of clients) {
    client.postMessage(payload);
  }
}

async function getOfflineStatus() {
  const cache = await caches.open(CACHE_NAME);
  let cached = 0;
  for (const path of ALL_OFFLINE_ASSETS) {
    const match = await cache.match(path, { ignoreSearch: true });
    if (match) cached += 1;
  }
  const total = ALL_OFFLINE_ASSETS.length;
  return { cached, total, ready: cached >= total };
}

async function precacheAssetsInBatches(paths, reportProgress = false) {
  const cache = await caches.open(CACHE_NAME);
  const total = ALL_OFFLINE_ASSETS.length;
  const BATCH_SIZE = 6;

  for (let i = 0; i < paths.length; i += BATCH_SIZE) {
    const slice = paths.slice(i, i + BATCH_SIZE);
    await Promise.allSettled(
      slice.map(async (assetPath) => {
        const existing = await cache.match(assetPath, { ignoreSearch: true });
        if (existing) return;
        const resp = await fetch(assetPath, { cache: 'no-cache' });
        if (resp && resp.ok) {
          await cache.put(assetPath, resp);
        }
      })
    );
    if (reportProgress) {
      const status = await getOfflineStatus();
      await broadcastToClients({ type: 'OFFLINE_PROGRESS', ...status });
    }
  }

  const finalStatus = await getOfflineStatus();
  if (reportProgress) {
    await broadcastToClients({ type: 'OFFLINE_PROGRESS', ...finalStatus });
  }
  return finalStatus;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => precacheAssetsInBatches(PHOTO_ASSETS, false))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(async () => {
        const status = await getOfflineStatus();
        await broadcastToClients({ type: 'OFFLINE_PROGRESS', ...status });
      })
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'GET_OFFLINE_STATUS') {
    event.waitUntil(
      getOfflineStatus().then((status) => {
        if (event.source && event.source.postMessage) {
          event.source.postMessage({ type: 'OFFLINE_PROGRESS', ...status });
        } else {
          return broadcastToClients({ type: 'OFFLINE_PROGRESS', ...status });
        }
      })
    );
  } else if (data.type === 'CACHE_ALL_OFFLINE') {
    event.waitUntil(precacheAssetsInBatches(ALL_OFFLINE_ASSETS, true));
  }
});

// Cache-first for local photos & Google Fonts; network-first with full offline fallback for app shell
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  const isSameOrigin = url.origin === self.location.origin;

  // 1. All local images (/assets/*): Cache-first for instant offline loading
  if (isSameOrigin && url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(event.request, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(event.request)
          .then((resp) => {
            if (resp && resp.status === 200 && resp.type === 'basic') {
              const copy = resp.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
            }
            return resp;
          })
          .catch(() => caches.match(event.request, { ignoreSearch: true }));
      })
    );
    return;
  }

  // 2. Google Fonts stylesheets & font files: Cache-first best-effort so fonts stay crisp offline too
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request)
          .then((resp) => {
            if (resp && (resp.status === 200 || resp.type === 'opaque')) {
              const copy = resp.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
            }
            return resp;
          })
          .catch(() => cached || new Response('', { status: 204 }));
      })
    );
    return;
  }

  if (!isSameOrigin) return;

  // 3. Same-origin HTML/JS/CSS/JSON app shell: Network-first with guaranteed offline cache fallback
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
          .match(event.request, { ignoreSearch: true })
          .then((cached) => cached || (isHtmlNav ? caches.match('./index.html', { ignoreSearch: true }) : undefined))
      )
  );
});

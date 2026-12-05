// Network-first service worker: a new deployment is used as soon as the device is online.
const CACHE = 'nutq-v1';
const SHELL = ['/', '/manifest.json', '/icons/icon-192.png', '/icons/icon-512.png'];
const SLOW_MS = 4000; // on a very slow network, show the cached copy

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const own = url.origin === self.location.origin;
  const model = url.hostname === 'cdn.jsdelivr.net' && url.pathname.startsWith('/npm/@mediapipe/');
  if ((!own && !model) || (own && url.pathname.startsWith('/api/'))) return; // API answers are never cached
  e.respondWith(networkFirst(e, req, own));
});

async function networkFirst(e, req, own) {
  const cache = await caches.open(CACHE);
  const key = req.mode === 'navigate' ? '/' : req;
  const network = (own ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req))
    .then(async (res) => {
      if (res.ok) await cache.put(key, res.clone()).catch(() => {});
      return res;
    });
  e.waitUntil(network.catch(() => {}));
  const cached = await cache.match(key);
  if (!cached) return network;
  const slow = new Promise((resolve) => setTimeout(() => resolve(cached), own ? SLOW_MS : 15000));
  return Promise.race([network.then((res) => (res.status >= 500 ? cached : res)), slow]).catch(() => cached);
}

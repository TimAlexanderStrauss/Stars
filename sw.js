// Macht das Spiel offline spielbar. Online kommt immer die neueste Fassung,
// ohne Netz die zuletzt geladene.

const CACHE = 'stars-3';
const FILES = [
  './', 'css/style.css', 'fonts/jost.woff2', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'js/app.js', 'js/auth.js', 'js/board.js', 'js/config.js', 'js/engine.js', 'js/hints.js', 'js/library.js', 'js/online.js', 'js/profile.js',
  'js/puzzles.js', 'js/store.js',
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('stars-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const fresh = fetch(e.request).then(async (res) => {
    if (res.ok) (await caches.open(CACHE)).put(e.request, res.clone());
    return res;
  });
  const cached = () => caches.match(e.request, { ignoreSearch: true });
  const slow = new Promise((resolve) => setTimeout(resolve, 2500)).then(cached);
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(
    Promise.race([fresh, slow.then((hit) => hit || fresh)]).catch(async () => (await cached()) || Response.error())
  );
});

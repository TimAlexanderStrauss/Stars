// Macht das Spiel offline spielbar. Online kommt immer die neueste Fassung,
// ohne Netz die zuletzt geladene.

const CACHE = 'stars-8';
const FILES = [
  './', 'css/style.css', 'fonts/bagel.woff2', 'fonts/figtree.woff2', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  ...[
    'app', 'art', 'auth', 'board', 'code', 'config', 'effects', 'engine', 'feel', 'friends', 'game', 'games', 'grid', 'hints', 'ids', 'library', 'logic',
    'online', 'profile', 'puzzles', 'store', 'text', 'touch', 'world', 'games/star-play', 'games/daynight', 'games/daynight-play',
    'games/daynight-pool', 'games/orbit', 'games/orbit-play', 'games/orbit-pool', 'games/picture', 'games/picture-play',
    'games/picture-pool', 'games/cargo', 'games/cargo-play', 'games/cargo-pool',
  ].map((name) => `js/${name}.js`),
];

// Beim Server nachfragen, statt dem Zwischenspeicher des Browsers zu glauben. Sonst
// mischen sich in den ersten Minuten nach einer Änderung alte und neue Dateien.
const CHECK = { cache: 'no-cache' };

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((file) => new Request(file, CHECK)))));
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
  const fresh = fetch(e.request.url, CHECK).then(async (res) => {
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

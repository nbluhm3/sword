// Lets the app open without internet. It asks for the newest files first,
// and uses the saved copies if there is no quick answer.
const CACHE = 'sword';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'words.js', 'match.js', 'lookup.js', 'themes.js', 'progress.js', 'store.js', 'sync.js', 'voice.js', 'config.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin && FILES.some(f => new URL(f, registration.scope).pathname === url.pathname)) e.respondWith(fresh(e.request));
});
async function fresh(request) {
  const cache = await caches.open(CACHE);
  const network = fetch(request.url, { cache: 'no-cache' }).then(r => { if (r.ok) cache.put(request.url, r.clone()); return r; });
  const saved = await cache.match(request.url, { ignoreSearch: true });
  if (!saved) return network;
  const slow = new Promise(r => setTimeout(() => r(saved), 3000));
  return Promise.race([network.then(r => r.ok ? r : saved), slow]).catch(() => saved);
}

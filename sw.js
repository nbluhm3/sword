// Lets the app open without internet. It asks for the newest files first,
// and uses the saved copies if there is no quick answer.
const CACHE = 'sword';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'words.js', 'match.js', 'lookup.js', 'themes.js', 'reminders.js', 'together.js', 'squire.js', 'talk.js', 'questions.js', 'progress.js', 'store.js', 'sync.js', 'voice.js', 'config.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname === 'fonts.gstatic.com' || url.hostname === 'fonts.googleapis.com') return e.respondWith(font(e.request));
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
// Fonts are kept too, so Sword looks the same offline
async function font(request) {
  const cache = await caches.open('sword-fonts'), saved = await cache.match(request);
  const network = fetch(request).then(r => { if (r.ok) cache.put(request, r.clone()); return r; });
  if (saved) { network.catch(() => {}); return saved; }
  return network;
}

/* The daily reminder. It arrives empty, and this fills in how many verses are ready on this device */
self.addEventListener('push', e => e.waitUntil(remind()));
async function remind() {
  let ready = [];
  try { ready = (await (await (await caches.open('sword-reminder')).match(new URL('./reminder-info', registration.scope))).json()).filter(v => !v.due || v.due <= Date.now()); } catch {}
  const n = ready.length, minutes = Math.max(1, Math.round(ready.reduce((s, v) => s + v.secs, 0) / 60)), many = (x, word) => `${x} ${word}${x === 1 ? '' : 's'}`;
  await registration.showNotification('Time for today’s review', { body: n ? `${many(n, 'verse')} · about ${many(minutes, 'minute')}` : 'A few minutes with your verses', icon: 'icon-512.png', tag: 'sword-daily' });
}
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(openSword()); });
async function openSword() {
  const open = (await clients.matchAll({ type: 'window', includeUncontrolled: true })).find(c => c.url.startsWith(registration.scope));
  return open ? open.focus() : clients.openWindow(registration.scope);
}

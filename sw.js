// Service worker: precache the app shell; same-origin stale-while-revalidate.
// Bump CACHE whenever the module import graph or any shell file changes.
const CACHE = 'drawandguess-v2';
const SHELL = ['./', './index.html', './manifest.webmanifest', './css/styles.css', './icons/icon.svg',
  './js/main.js', './js/ui.js', './js/howto.js', './js/board.js', './js/rules.js', './js/match.js', './js/words.js',
  './js/deck.js', './js/state.js', './js/intents.js', './js/net.js', './js/guards.js', './js/util.js',
  './js/wakelock.js', './js/site-footer.js'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const font = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (url.origin !== location.origin && !font) return; // PeerJS CDN and broker pass straight through
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: false });
    const net = fetch(req, { cache: 'no-cache' }).then((r) => { if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});

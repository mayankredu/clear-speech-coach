// Lets the app open with no connection. The big model files are kept by engine.js, so they are left out here.
const V = 'speak-up-1', SHELL = ['./', 'style.css', 'config.js', 'plan.js', 'measure.js', 'store.js', 'app.js', 'drill.js', 'inside.js', 'ear.js', 'engine.js', 'icon.svg', 'manifest.webmanifest', 'data/sample.wav'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('speak-up-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { const u = new URL(e.request.url); if (e.request.method !== 'GET' || (u.pathname.includes('/data/') && !u.pathname.endsWith('sample.wav'))) return;
  if (u.origin !== location.origin && !/^fonts\./.test(u.hostname)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(k => k.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error()))); });

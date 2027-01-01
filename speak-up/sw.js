// Lets the app open with no connection. The big model files are kept by engine.js, so they are left out here.
const V = 'speak-up-4', SHELL = ['./', 'style.css', 'config.js', 'plan.js', 'measure.js', 'store.js', 'app.js', 'drill.js', 'inside.js', 'ideal.js', 'ear.js', 'files.js', 'engine.js', 'voice.js', 'icon.svg', 'manifest.webmanifest', 'data/sample.wav', 'data/outfit.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('speak-up-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// These two headers let WebAssembly use several cores. GitHub Pages can't send them, so they are added here.
const open = r => { if (!r || !r.ok || r.type === 'opaque') return r; const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); };
self.addEventListener('fetch', e => { const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || /\/data\/.*\.(wasm|gz|bin|onnx)$/.test(u.pathname)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(k => k.put(e.request, c)).catch(() => {}); } return open(r); }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => open(r) || Response.error()))); });

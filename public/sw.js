/* Guarda la app en el teléfono para que abra aunque no haya señal.
   Los datos los maneja Firestore (también funciona sin conexión). */
const CACHE = 'flota-v1';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/backend.js', 'logo.png', 'manifest.webmanifest', 'icons/icon-192.png'];
const HOSTS = [self.location.host, 'www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || !HOSTS.includes(url.host)) return;
  if (url.host === self.location.host && url.pathname.startsWith('/__/auth/')) return; // login de Google
  // Usa lo guardado al instante y actualiza en segundo plano.
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(req, { ignoreSearch: url.host === self.location.host && req.mode === 'navigate' });
    const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});

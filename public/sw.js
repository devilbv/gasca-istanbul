// Gașca la Istanbul: păstrează aplicația în telefon, ca să meargă și fără internet.
const V = 'gasca-v13';
const SHELL = ['/', '/config.js', '/hero.jpg', '/hero-sm.jpg', '/manifest.webmanifest', '/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

async function networkFirst(req, key) {
  const c = await caches.open(V);
  try {
    const r = await fetch(req);
    if (r && (r.ok || r.type === 'opaque')) c.put(key || req, r.clone());
    return r;
  } catch (e) {
    const hit = await c.match(key || req);
    if (hit) return hit;
    throw e;
  }
}
async function cacheFirst(req) {
  const c = await caches.open(V);
  const hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone());
  return r;
}

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin === location.origin) {
    if (u.pathname.endsWith('/video')) return;                                         // video: direct din rețea, cu derulare
    if (u.pathname.startsWith('/api/photos/')) return e.respondWith(cacheFirst(r));   // pozele nu se schimbă
    if (u.pathname.startsWith('/api/')) return;                                        // datele le ține aplicația
    if (r.mode === 'navigate') return e.respondWith(networkFirst(r, '/'));
    return e.respondWith(networkFirst(r));
  }
  // fonturi, Leaflet, hărți: din rețea, iar fără internet din ce s-a văzut deja
  if (/fonts\.(googleapis|gstatic)\.com|cdnjs\.cloudflare\.com|tile\.openstreetmap\.org/.test(u.hostname)) {
    return e.respondWith(/tile\.openstreetmap/.test(u.hostname) ? cacheFirst(r) : networkFirst(r));
  }
});

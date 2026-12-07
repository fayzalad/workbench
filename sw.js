// Offline cache for Workbench. Bump VERSION when files change.
const VERSION = 'workbench-v5';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'tools.js', 'lib.js', 'tools-pdf.js', 'tools-data.js', 'tools-media.js', 'tools-biz.js', 'tools-more.js', 'vendor/pdf-lib.min.js', 'icon.svg', 'icon-256.png', 'manifest.json'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// network first, cache as fallback, so updates show up when online
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});

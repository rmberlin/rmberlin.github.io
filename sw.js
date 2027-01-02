// Offline: the pages you opened stay readable without a connection (U-Bahn, a cellar club). Nothing is sent
// anywhere: this only keeps copies of this site's own files in your browser's cache.
// Pages: the network first, so you always get tonight's list when there is a connection; the saved copy only when
// there is none. list.js sorts a saved copy's days by today's date, so an older copy still says "Heute" right.
// CSS, fonts and scripts: their names change with their content (/_astro/…, ?v=), so a saved copy is always right.
const PAGES = 'rmb-pages-v1';
const FILES = 'rmb-files-v1';
const MAX_PAGES = 80; // the gigs you opened, a few venues and genres besides the home page; older copies go first

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (![PAGES, FILES].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

const trim = async () => {
  const cache = await caches.open(PAGES);
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_PAGES))) await cache.delete(k);
};

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('.ics')) return;

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) {
          const cache = await caches.open(PAGES);
          await cache.delete(url.pathname); // re-added at the end: the newest copy is the last to go
          await cache.put(url.pathname, res.clone());
          trim();
        }
        return res;
      } catch (error) {
        // Offline: this page as last seen, else the home page in the same language, else the error as usual
        const cache = await caches.open(PAGES);
        const home = url.pathname.startsWith('/de/') ? '/de/' : '/';
        return (await cache.match(url.pathname)) ?? (await cache.match(home)) ?? Promise.reject(error);
      }
    })());
    return;
  }

  if (url.pathname.startsWith('/_astro/') || url.search.startsWith('?v=')) {
    e.respondWith((async () => {
      const cache = await caches.open(FILES);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
  }
});

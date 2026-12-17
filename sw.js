/* NAFBASE SCHOOLS ABJ - service worker.
   Network-first for the app page (so the newest version always wins when online; the last good copy is used offline),
   cached static files for offline start, and every older cache is deleted on activation. */
const VERSION = "nafbase-v20261217";
const PAGES = VERSION + "-pages", STATIC = VERSION + "-static", LIBS = VERSION + "-libs";
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC);
    await Promise.all(["manifest.json", "icon-192.png", "icon-512.png", "apple-touch-icon.png"].map(u => cache.add(u).catch(() => null)));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keep = new Set([PAGES, STATIC, LIBS]);
    (await caches.keys()).filter(k => !keep.has(k)).forEach(k => caches.delete(k));
    await self.clients.claim();
  })());
});
self.addEventListener("message", event => { if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting(); });
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Firebase data/auth traffic is never cached here (Firestore has its own offline persistence).
  if (/googleapis\.com|firebaseio\.com|identitytoolkit|securetoken/.test(url.hostname)) return;
  if (req.mode === "navigate" || (url.origin === location.origin && /\.html?$|\/$/.test(url.pathname))) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req, { cache: "no-store" });
        if (fresh && fresh.ok) (await caches.open(PAGES)).put("./index.html", fresh.clone());
        return fresh;
      } catch (e) {
        return (await caches.match("./index.html", { cacheName: PAGES })) || (await caches.match(req)) || Response.error();
      }
    })());
    return;
  }
  if (url.hostname === "www.gstatic.com") {              // versioned Firebase SDK files: cache-first
    event.respondWith((async () => {
      const hit = await caches.match(req, { cacheName: LIBS }); if (hit) return hit;
      const res = await fetch(req); if (res && res.ok) (await caches.open(LIBS)).put(req, res.clone()); return res;
    })());
    return;
  }
  if (url.origin === location.origin) {                  // own static files: network first, cache as fallback
    event.respondWith((async () => {
      try { const res = await fetch(req); if (res && res.ok) (await caches.open(STATIC)).put(req, res.clone()); return res; }
      catch (e) { return (await caches.match(req)) || Response.error(); }
    })());
  }
});

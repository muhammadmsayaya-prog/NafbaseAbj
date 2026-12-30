/*!
 * NAFBASE SCHOOLS ABJ — Service Worker
 * Safe static-asset caching only. Does NOT cache Auth, Firestore, or private school data.
 * Scope: relative to this file (works on GitHub Pages /NafbaseAbj/ and any host subdirectory).
 */
const CACHE_VERSION = "nafbase-static-v20261230";
const STATIC_CACHE = CACHE_VERSION;

/** App shell files that are safe to precache (public UI only). */
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-512-maskable.png",
  "./apple-touch-icon.png"
];

/** Host patterns that must always go to the network and must never be cached. */
function isSensitiveRequest(url) {
  const u = String(url || "");
  // Firebase Auth, Firestore, Storage, Installations, Secure Token, etc.
  if (/googleapis\.com/i.test(u)) return true;
  if (/gstatic\.com/i.test(u)) return true; // includes firebase JS SDKs + fonts; network preferred
  if (/firebaseio\.com/i.test(u)) return true;
  if (/firebasestorage\.googleapis\.com/i.test(u)) return true;
  if (/identitytoolkit\.googleapis\.com/i.test(u)) return true;
  if (/securetoken\.googleapis\.com/i.test(u)) return true;
  if (/firestore\.googleapis\.com/i.test(u)) return true;
  // Analytics / crash — never cache
  if (/google-analytics\.com|googletagmanager\.com/i.test(u)) return true;
  return false;
}

function isSameOrigin(url) {
  try {
    return new URL(url, self.location.href).origin === self.location.origin;
  } catch (e) {
    return false;
  }
}

function isNavigationRequest(request) {
  return request.mode === "navigate" ||
    (request.method === "GET" && request.headers.get("accept") && request.headers.get("accept").includes("text/html"));
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC_CACHE);
    // Precache individually so one missing file does not fail the whole install.
    await Promise.all(PRECACHE_URLS.map(async (url) => {
      try {
        const res = await fetch(url, { cache: "no-cache" });
        if (res && res.ok) await cache.put(url, res.clone());
      } catch (e) {
        // Offline during install is fine; runtime will fill the cache later.
      }
    }));
    // Activate updated worker promptly without disrupting open tabs mid-login.
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => {
      if (key !== STATIC_CACHE && key.startsWith("nafbase-")) {
        return caches.delete(key);
      }
      return undefined;
    }));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  const data = event && event.data;
  if (data && data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

/**
 * Fetch strategy:
 * - Sensitive (Firebase / Google APIs): network only, never cache.
 * - HTML navigations: network-first, fall back to cached index.html offline.
 * - Same-origin static assets (icons, manifest, css/js if any): stale-while-revalidate.
 * - Everything else same-origin GET: network-first with optional static cache fill.
 * - Cross-origin non-sensitive: network only (pass-through).
 */
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = request.url;

  // Never touch non-GET or sensitive backends.
  if (isSensitiveRequest(url)) return;

  // HTML app shell — prefer network so updates appear; offline uses cache.
  if (isNavigationRequest(request)) {
    event.respondWith((async () => {
      try {
        const network = await fetch(request);
        if (network && network.ok) {
          try {
            const cache = await caches.open(STATIC_CACHE);
            await cache.put("./index.html", network.clone());
          } catch (e) {}
        }
        return network;
      } catch (err) {
        const cached = await caches.match("./index.html") || await caches.match("./");
        if (cached) return cached;
        return new Response(
          "<!DOCTYPE html><html><body style='font-family:sans-serif;padding:24px'>" +
          "<h1>NAFBASE SCHOOLS ABJ</h1>" +
          "<p>You appear to be offline. Connect to the internet to sign in and load school data.</p>" +
          "</body></html>",
          { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      }
    })());
    return;
  }

  // Same-origin static assets only.
  if (!isSameOrigin(url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(STATIC_CACHE);
    const cached = await cache.match(request);
    const networkPromise = fetch(request).then(async (response) => {
      if (response && response.ok) {
        try { await cache.put(request, response.clone()); } catch (e) {}
      }
      return response;
    }).catch(() => null);

    // Prefer fresh network; fall back to cache if offline.
    const network = await networkPromise;
    if (network) return network;
    if (cached) return cached;
    return new Response("Offline", { status: 503, statusText: "Offline" });
  })());
});

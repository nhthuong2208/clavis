/* CLAVIS service worker (PLAN Phase 6: open offline to review).
 * - /_next/static/* (hashed, immutable): cache-first.
 * - Page navigations: network-first; the last good HTML of each page is kept so the
 *   app shell opens offline. Review data itself lives in IndexedDB (lib/offline).
 * - /hanzi-data/* (stroke data, one JSON per character, PLAN §11.6): cache-first in its own cache,
 *   so characters practised once can be written offline.
 * - Everything else (API routes, Supabase, RSC payloads) is left to the network.
 */
const VERSION = "v2";
const STATIC_CACHE = `clavis-static-${VERSION}`;
const PAGE_CACHE = `clavis-pages-${VERSION}`;
// Stroke data never changes for a given character: not versioned, so updates keep it.
const HANZI_CACHE = "clavis-hanzi";
const MAX_HANZI_ENTRIES = 4000;
const OFFLINE_PAGES = ["/", "/review"];
const MAX_STATIC_ENTRIES = 300;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([STATIC_CACHE, PAGE_CACHE, HANZI_CACHE]);
      for (const key of await caches.keys()) if (!keep.has(key)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(key);
}

async function cacheFirst(request, cacheName = STATIC_CACHE, max = MAX_STATIC_ENTRIES) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    trim(cacheName, max);
  }
  return response;
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGE_CACHE);
  const url = new URL(request.url);
  const key = url.pathname;
  try {
    const response = await fetch(request);
    // Only keep real pages (not the login redirect or errors).
    if (response.ok && !response.redirected && !url.pathname.startsWith("/login") && !url.pathname.startsWith("/auth")) {
      await cache.put(key, response.clone());
    }
    return response;
  } catch {
    const hit = (await cache.match(key)) || (await cache.match("/review")) || (await cache.match("/"));
    if (hit) return hit;
    return new Response(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>CLAVIS</title>' +
        '<body style="font-family:system-ui;padding:2rem;text-align:center"><h1>Đang offline</h1>' +
        "<p>Hãy mở CLAVIS một lần khi có mạng để dùng được khi offline.</p></body>",
      { headers: { "Content-Type": "text/html; charset=utf-8" }, status: 503 },
    );
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (url.pathname.startsWith("/hanzi-data/")) {
    event.respondWith(cacheFirst(request, HANZI_CACHE, MAX_HANZI_ENTRIES));
    return;
  }
  const isRsc = request.headers.get("RSC") === "1" || url.searchParams.has("_rsc");
  if (request.mode === "navigate" && !isRsc && !url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirstPage(request));
  }
});

// Warm the offline pages when asked by the app (after login, while online).
self.addEventListener("message", (event) => {
  if (event.data?.type !== "warm") return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(PAGE_CACHE);
      for (const path of OFFLINE_PAGES) {
        try {
          const response = await fetch(path, { credentials: "same-origin" });
          if (response.ok && !response.redirected) await cache.put(path, response);
        } catch {
          /* offline: try again next time */
        }
      }
    })(),
  );
});

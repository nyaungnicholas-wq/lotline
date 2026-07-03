/*
 * Lotline service worker — MINIMAL and SAFE.
 *
 * Goal: satisfy the PWA installability requirement (a fetch handler) WITHOUT
 * ever serving stale content. Correctness beats offline here. We do not
 * pre-cache, we do not cache API responses, and we never serve stale HTML or
 * data. Effectively a transparent network passthrough that only skips caching.
 */

// Take control on install/activate so the app is controlled without a reload.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        // Proactively drop any caches a previous SW version may have left,
        // so nothing stale can be served from disk.
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      } catch {
        // best-effort — cache API may be unavailable
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Only touch GET; let the browser handle everything else natively.
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return; // unparseable — leave it to the browser
  }

  // Never intercept cross-origin, API routes, or Next.js data/HMR traffic.
  // Passing through (returning) is the safest possible behavior.
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_next/")
  ) {
    return;
  }

  // Network-first, no caching. If the network fails we simply reject and let
  // the browser show its normal offline behavior — we never serve stale data.
  event.respondWith(fetch(request));
});

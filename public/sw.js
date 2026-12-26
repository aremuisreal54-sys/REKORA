const SHELL_CACHE = "rekora-shell-v2";
const PRECACHE_URLS = ["/offline", "/icon.svg", "/manifest.webmanifest"];

// --- Share target (installed app on Android Chrome) -------------------------
// A payment screenshot shared from another app arrives here as a POST. The
// service worker keeps the picture in this device's Cache Storage only — it is
// never sent to REKORA's servers before the owner confirms — and the open app
// picks it up (SharedReceiptReceiver). Entries expire after one day.
const SHARE_CACHE = "rekora-shared-receipts-v1";
const SHARE_ACTION_PATH = "/share";
const SHARE_MAX_BYTES = 12 * 1024 * 1024;
const SHARE_TTL_MS = 24 * 60 * 60 * 1000;

async function pruneSharedReceipts(cache, now = Date.now()) {
  const keys = await cache.keys();
  await Promise.all(
    keys.map(async (key) => {
      const cached = await cache.match(key);
      const sharedAt = Number(cached && cached.headers.get("X-Shared-At"));
      if (!cached || !sharedAt || now - sharedAt > SHARE_TTL_MS) {
        await cache.delete(key);
      }
    })
  );
}

async function storeSharedReceipt(request) {
  const redirect = (outcome) =>
    Response.redirect(new URL(`/?share=${outcome}`, self.location.origin), 303);
  try {
    const form = await request.formData();
    const file = form.get("receipt");
    if (
      typeof Blob === "undefined" ||
      !(file instanceof Blob) ||
      !file.type.startsWith("image/")
    ) {
      return redirect("unsupported");
    }
    if (file.size === 0 || file.size > SHARE_MAX_BYTES) {
      return redirect("too-large");
    }
    const cache = await caches.open(SHARE_CACHE);
    await pruneSharedReceipts(cache);
    // Time-prefixed key: cache.keys() then yields oldest-first order.
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    await cache.put(
      `${self.location.origin}/__shared/${stamp}`,
      new Response(file, {
        headers: { "Content-Type": file.type, "X-Shared-At": String(Date.now()) },
      })
    );
    return redirect("received");
  } catch (error) {
    return redirect("failed");
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== SHARE_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => caches.open(SHARE_CACHE))
      .then((shareCache) => pruneSharedReceipts(shareCache))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method === "POST" && new URL(request.url).pathname === SHARE_ACTION_PATH) {
    event.respondWith(storeSharedReceipt(request));
    return;
  }

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // Next.js static chunks: network-first so rebuilt/dev chunks never go stale,
  // falling back to cache only when offline. (Cache-first once served stale
  // chunks after a rebuild and broke the app with a webpack module error.)
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          throw new Error("offline");
        })
    );
    return;
  }

  // Icons and manifest: cache-first is safe (rarely change, small).
  if (url.pathname === "/icon.svg" || url.pathname === "/manifest.webmanifest") {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
      )
    );
    return;
  }

  // Page navigations: network-only, falling back to /offline when there is no connection.
  // Never serve stale cached financial data as live (T3: no offline mode in v1).
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cachedOffline = await caches.match("/offline");
        return (
          cachedOffline ||
          new Response(
            "You are offline. Connect to mobile data or Wi-Fi to continue using REKORA.",
            { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }
          )
        );
      })
    );
  }
});

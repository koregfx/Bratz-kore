const CACHE_PREFIX = "collector-";
const SHELL_CACHE = "collector-shell-v2";
const STATIC_CACHE = "collector-static-v2";
const CATALOG_CACHE = "collector-catalog-v2";
const CURRENT_CACHES = new Set([SHELL_CACHE, STATIC_CACHE, CATALOG_CACHE]);
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.add(OFFLINE_URL)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && !CURRENT_CACHES.has(key))
          .map((key) => caches.delete(key)),
      ),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
  }
});

async function navigate(request) {
  // The rendered archive embeds the current user's session details.
  try {
    return await fetch(request);
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    return (await cache.match(OFFLINE_URL)) ?? new Response("Sin conexión", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

async function fetchAndCache(request, cache) {
  const response = await fetch(request);
  if (response.ok && !response.redirected) {
    await cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

async function cacheStatic(request) {
  const cache = await caches.open(STATIC_CACHE);
  return (await cache.match(request)) ?? fetchAndCache(request, cache);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    if (!url.pathname.startsWith("/auth/")) {
      event.respondWith(navigate(request));
    }
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheStatic(request));
    return;
  }

  if (url.pathname === "/catalogo_colecciones.json" || url.pathname.startsWith("/collections/")) {
    const cache = caches.open(CATALOG_CACHE);
    const cached = cache.then((catalogCache) => catalogCache.match(request));
    const network = Promise.all([cache, cached]).then(([catalogCache]) =>
      fetchAndCache(request, catalogCache),
    );
    event.waitUntil(network.catch(() => undefined));
    event.respondWith(cached.then((response) => response ?? network));
  }
});

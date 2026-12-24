const CACHE_NAME = "ridecheck-public-v217";
const STATIC_ASSETS = [
  "/",
  "/theme.js",
  "/app.js",
  "/engine.js",
  "/engine.js?v=100",
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
  "/i18n/fr.json",
  "/i18n/de.json",
  "/i18n/es.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("ridecheck-") && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) {
    return;
  }
  if (url.pathname.startsWith("/api/")) {
    return;
  }
  const isNavigation = event.request.mode === "navigate" || url.pathname === "/" || url.pathname === "/index.html";
  if (
    isNavigation ||
    url.pathname === "/theme.js" ||
    url.pathname === "/app.js" ||
    url.pathname === "/engine.js" ||
    url.pathname.startsWith("/i18n/")
  ) {
    event.respondWith(
      fetch(event.request)
        .catch(() => null)
        .then(async (resp) => {
          if (!resp || resp.status >= 500) {
            const cached = await caches.match(event.request);
            if (cached) return cached;
            if (isNavigation) {
              const shell = await caches.match("/");
              if (shell) return shell;
            }
            return resp ?? new Response("Offline", { status: 503, statusText: "Offline" });
          }
          if (resp.ok && !resp.redirected) {
            const copy = resp.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)));
          }
          return resp;
        })
    );
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});

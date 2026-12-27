const CACHE_NAME = "ridecheck-public-v277";
const NETWORK_TIMEOUT_MS = 3000;
const STATIC_ASSETS = [
  "/theme.js",
  "/js/score-penalties.js",
  "/js/score-caps.js",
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

function withDeadline(promise, timeoutMs, onTimeout) {
  if (typeof setTimeout !== "function") return promise;
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try { onTimeout?.(); } catch (_) {}
      reject(new Error("Network timeout"));
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== null && typeof clearTimeout === "function") clearTimeout(timer);
  });
}

function fetchWithTimeout(request, timeoutMs = NETWORK_TIMEOUT_MS) {
  if (typeof setTimeout !== "function") return { promise: fetch(request), abort() {} };
  let controller = null;
  let fetchPromise;
  if (typeof AbortController === "function") {
    controller = new AbortController();
    const origSignal = typeof request === "object" && request ? request.signal : null;
    if (origSignal) {
      if (origSignal.aborted) controller.abort();
      else origSignal.addEventListener?.("abort", () => controller.abort(), { once: true });
    }
    fetchPromise = fetch(request, { signal: controller.signal });
  } else {
    fetchPromise = fetch(request);
  }
  const abort = () => { try { controller?.abort(); } catch (_) {} };
  return { promise: withDeadline(fetchPromise, timeoutMs, abort), abort };
}

function cacheable(response) {
  return response.status === 200 && !response.redirected &&
    !/\b(?:private|no-store)\b/i.test(response.headers.get("cache-control") || "");
}

async function installShell(cache) {
  // Never reuse a live navigation with a per-response nonce or bot script.
  const source = await fetch("/?offline=1", { headers: { "X-RideCheck-Shell": "offline" }, cache: "no-store" });
  if (!cacheable(source) || source.headers.get("x-ridecheck-shell") !== "offline" ||
      !source.headers.get("content-type")?.startsWith("text/plain") ||
      !source.headers.get("content-security-policy")?.includes("script-src 'self';")) {
    throw new Error("Offline shell unavailable");
  }
  const headers = new Headers(source.headers);
  for (const key of ["content-encoding", "content-length", "vary", "x-ridecheck-shell"]) headers.delete(key);
  headers.set("content-type", "text/html; charset=utf-8");
  await cache.put("/", new Response(source.body, { headers }));
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all([installShell(cache), ...STATIC_ASSETS.map(async path => {
      const response = await fetch(path, { cache: "reload" });
      if (!cacheable(response)) throw new Error("Offline asset unavailable");
      await cache.put(path, response);
    })]);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith("ridecheck-") && k !== CACHE_NAME).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== "GET") return;

  // Already open pre-v226 tabs may still construct a GET. Translate it locally
  // before the network until the tab reloads. API responses are never cached.
  if (url.pathname === "/api/surface" && request.mode !== "navigate" && url.searchParams.has("poly")) {
    event.respondWith(fetch("/api/surface", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ poly: url.searchParams.get("poly") }), cache: "no-store", signal: request.signal
    }));
    return;
  }
  if (url.pathname.startsWith("/api/")) return;
  const path = url.pathname + url.search;
  const asset = STATIC_ASSETS.includes(path);
  const navigation = !asset && (request.mode === "navigate" || url.pathname === "/" || url.pathname === "/index.html");
  if (!asset && !navigation) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (asset && !path.endsWith(".js") && !path.startsWith("/engine.js?") && !path.startsWith("/i18n/")) {
      const hit = await cache.match(path);
      if (hit) return hit;
    }
    const startedAt = Date.now();
    let response = null;
    let isCacheableResp = false;
    try {
      const { promise, abort } = fetchWithTimeout(request, NETWORK_TIMEOUT_MS);
      const raw = await promise;
      if (!raw || raw.type === "opaqueredirect" || raw.status === 0 || raw.status === 429 || raw.status >= 500) {
        response = raw;
      } else {
        isCacheableResp = cacheable(raw);
        const remaining = Math.max(1, NETWORK_TIMEOUT_MS - (Date.now() - startedAt));
        const body = await withDeadline(
          typeof raw.arrayBuffer === "function" ? raw.arrayBuffer() : raw.text(),
          remaining,
          abort
        );
        response = new Response(body, { status: raw.status, headers: raw.headers });
      }
    } catch {
      response = null;
    }
    if (!response || response.status === 429 || response.status >= 500) {
      return (await cache.match(navigation ? "/" : path)) ?? response ?? new Response("Offline", { status: 503 });
    }
    if (asset && isCacheableResp) event.waitUntil(cache.put(path, response.clone()));
    return response;
  })());
});

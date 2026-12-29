const CACHE_NAME = "ridecheck-public-v337";
const APP_VERSION = "v337";
const NETWORK_TIMEOUT_MS = 3000;
const INSTALL_TIMEOUT_MS = 10000;
const STATIC_ASSETS = [
  "/theme.js",
  "/js/score-penalties.js",
  "/js/score-caps.js",
  "/js/conversions.js",
  "/js/ride-window.js",
  "/js/ride-rain.js",
  "/js/weather-extremes.js",
  "/js/asphalt.js",
  "/js/gpx-geometry.js",
  "/js/solar.js",
  "/js/gpx-wind.js",
  "/js/gpx-route.js",
  "/js/gpx-surface.js",
  "/js/gpx-mud.js",
  "/js/gpx-departures.js",
  "/js/gpx-elevation.js",
  "/js/gpx-surface-view.js",
  "/js/gpx-pois-view.js",
  "/js/gpx-map-view.js",
  "/js/info-modals-view.js",
  "/js/prefs-modal-view.js",
  "/js/planner-view.js",
  "/js/gpx-modal-view.js",
  "/js/dashboard-view.js",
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
const ASSET_HASHES = {
  "/theme.js": "9d365d8e02204c5cae15f6bf672b20536fb7859e544f02bf149c39b68dfc6939",
  "/js/score-penalties.js": "a8e28425d8a2d48babf5bbe03e9472e2a9939df0bec00f0fbf34d36fb3904eca",
  "/js/score-caps.js": "3b0b5beb01ddfb350f7e01eb7b12ae491cac06753f2c39883371c8f852d64856",
  "/js/conversions.js": "ab82398e19c81b2dcf65e67e390925c96977ee51507c865d76e63de0b3051e0e",
  "/js/ride-window.js": "12fdbd35223de290f9ec35ee321530ee96ad3142d441c26d7837b5a7c647041c",
  "/js/ride-rain.js": "fd547430c0f2bb4f788da4eef9512621505eb94abb47d0e4e969f5ac1e22cf6a",
  "/js/weather-extremes.js": "b2849007a1bf6696e6dff3dbe4413b5de76e77bc02b92c60c7a8586364e7caae",
  "/js/asphalt.js": "4fa305a4eef1f094130ec4c87a7b8f79eac21fabb7871dda5ca6355cfaf7f36a",
  "/js/gpx-geometry.js": "3e3c6e45ccc6b77c626c4dec20479643b757ec871506b35f1fc90dd23843e470",
  "/js/solar.js": "acfb36c14d4f90927d5d7c09ba32e4497571bb7553d50d8f9736df7614949a9c",
  "/js/gpx-wind.js": "77ffe6b19391dad6045f99496838bb6421cb8f7466a6a9ed3b382eda3f8ba867",
  "/js/gpx-route.js": "e130c314d26f5fdd0057fd66d0fa8205ee7b5a3b4c03c09a15e807acf1ec9df3",
  "/js/gpx-surface.js": "65b590319b67965ef3b0ee2fb2daf319c828e2cb61301e22042dc62812c1a14d",
  "/js/gpx-mud.js": "237e4a1e174b1dc90e40289aa06eaeb0edae0c8f1dcb6ea81b22349e634eb934",
  "/js/gpx-departures.js": "3c4b7dc42d2d5a32c49fec0de93bd49bb1197949a0295245e728bde8f13c0885",
  "/js/gpx-elevation.js": "0e5993295861a9ca7fbc936f47f311d70e643bbce2d304f9f6e84f80ecf0917e",
  "/js/gpx-surface-view.js": "85e311d687519b342fa6fe603fe056de92c5af7d3380d62f98e69135311fa12d",
  "/js/gpx-pois-view.js": "6fe73c3382975e394372775430c09d34dffe8a6b04683a17663541f6bdbc78a9",
  "/js/gpx-map-view.js": "27a92093f7d552d473b1bf350f9676b2b83cce1ce1f6a5522655f26a25e6ddff",
  "/js/info-modals-view.js": "143c3c8c749c0d2a5b3ea890c84c565db91904600ba4975c58705076838cf06a",
  "/js/prefs-modal-view.js": "b37fe64d55b0c4465857c44c6520ff5a702a9d73832d69815905ddd92462ebf6",
  "/js/planner-view.js": "cd591ef96eb8713985bab36ccddf16adc2da5a01653064b358939169894fcb12",
  "/js/gpx-modal-view.js": "10908dac3d162f3fbd1830c0979d1ea65f99fa9b7797454837d84521b0d3164b",
  "/js/dashboard-view.js": "c335be4089e922e568c8b64549bf4cbfda2d6c19f06953a2f084778c94fffbdc",
  "/app.js": "d8697f0c19347f31e4f0c5f4d68e52266e2d0d43c7ceb4b1591e00cada4f634c",
  "/engine.js": "343037e11dbae390e3c845bd22a7349aca231c6bcb3b0513a33c02d52fa6d8fb",
  "/engine.js?v=100": "343037e11dbae390e3c845bd22a7349aca231c6bcb3b0513a33c02d52fa6d8fb",
  "/manifest.json": "d1e3b085c2bceeea344b130af47e8d66fa2474cd5a5aafcde0ed401159932338",
  "/icon-192.png": "5a01d6d63f147aad0ac5d18a0397e15b9c2dd34b5bb4c7a6b28766ed56eec978",
  "/icon-512.png": "9278d47ceaf3ab7ea7bc9ae1efbe6c4a41e81caef885324001f80b600270a877",
  "/i18n/fr.json": "914dce8bb2d7ffae7d06f3757ce7c3ed1334fe46ba16ab2843f2a3261ef23b4a",
  "/i18n/de.json": "50553e616e479df45a93320fd1e18f8001d164770073cb5bebd44e53739e1bc5",
  "/i18n/es.json": "4f0e607c8491b69f53db032fc8618723d044b4cabb573de362dca8cadebfc340"
};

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

function fetchWithTimeout(request, timeoutMs = NETWORK_TIMEOUT_MS, init = undefined) {
  if (typeof setTimeout !== "function") return { promise: fetch(request, init), abort() {} };
  let controller = null;
  let fetchPromise;
  if (typeof AbortController === "function") {
    controller = new AbortController();
    const origSignal = init?.signal || (typeof request === "object" && request ? request.signal : null);
    if (origSignal) {
      if (origSignal.aborted) controller.abort();
      else origSignal.addEventListener?.("abort", () => controller.abort(), { once: true });
    }
    fetchPromise = fetch(request, { ...(init || {}), signal: controller.signal });
  } else {
    fetchPromise = fetch(request, init);
  }
  const abort = () => { try { controller?.abort(); } catch (_) {} };
  return { promise: withDeadline(fetchPromise, timeoutMs, abort), abort };
}

function cacheable(response) {
  return Boolean(response) && response.status === 200 && !response.redirected &&
    !/\b(?:private|no-store)\b/i.test(response.headers.get("cache-control") || "");
}

async function readResponseBytes(response, remainingMs, abort) {
  if (typeof response.arrayBuffer === "function") {
    const buf = await withDeadline(response.arrayBuffer(), remainingMs, abort);
    return new Uint8Array(buf);
  }
  const text = await withDeadline(response.text(), remainingMs, abort);
  if (typeof TextEncoder === "function") return new TextEncoder().encode(text);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

function decodeUtf8(bytes) {
  if (typeof TextDecoder === "function") return new TextDecoder("utf-8").decode(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

async function sha256Hex(bytes) {
  const subtle = typeof crypto !== "undefined" ? crypto?.subtle : null;
  if (!subtle || typeof subtle.digest !== "function") return null;
  const digest = await subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

async function fetchVerifiedShell(signal) {
  // Never reuse a live navigation with a per-response nonce or bot script.
  const startedAt = Date.now();
  const { promise, abort } = fetchWithTimeout("/?offline=1", INSTALL_TIMEOUT_MS, {
    headers: { "X-RideCheck-Shell": "offline" },
    cache: "no-store",
    signal,
  });
  const source = await promise;
  if (!cacheable(source) || source.headers.get("x-ridecheck-shell") !== "offline" ||
      !source.headers.get("content-type")?.startsWith("text/plain") ||
      !source.headers.get("content-security-policy")?.includes("script-src 'self';")) {
    abort();
    throw new Error("Offline shell unavailable");
  }
  const remaining = Math.max(1, INSTALL_TIMEOUT_MS - (Date.now() - startedAt));
  const bytes = await readResponseBytes(source, remaining, abort);
  const htmlText = decodeUtf8(bytes);
  if (!htmlText.includes(`<small class="brand-version">${APP_VERSION}</small>`)) {
    throw new Error("Offline shell version mismatch");
  }
  const headers = new Headers(source.headers);
  for (const key of ["content-encoding", "content-length", "vary", "x-ridecheck-shell"]) headers.delete(key);
  headers.set("content-type", "text/html; charset=utf-8");
  return { key: "/", response: new Response(bytes, { status: 200, headers }) };
}

async function fetchVerifiedAsset(path, signal) {
  const startedAt = Date.now();
  const { promise, abort } = fetchWithTimeout(path, INSTALL_TIMEOUT_MS, {
    cache: "reload",
    signal,
  });
  const source = await promise;
  if (!cacheable(source)) {
    abort();
    throw new Error(`Offline asset unavailable: ${path}`);
  }
  const remaining = Math.max(1, INSTALL_TIMEOUT_MS - (Date.now() - startedAt));
  const bytes = await readResponseBytes(source, remaining, abort);
  const expectedHash = ASSET_HASHES[path];
  const actualHash = await sha256Hex(bytes);
  if (!expectedHash || !actualHash || actualHash !== expectedHash) {
    throw new Error(`Offline asset hash mismatch: ${path}`);
  }
  const headers = new Headers(source.headers);
  for (const key of ["content-encoding", "content-length"]) headers.delete(key);
  return { key: path, response: new Response(bytes, { status: source.status, headers }) };
}

async function installAtomicRelease() {
  const installAbort = typeof AbortController === "function" ? new AbortController() : null;
  const tasks = [
    () => fetchVerifiedShell(installAbort?.signal),
    ...STATIC_ASSETS.map(path => () => fetchVerifiedAsset(path, installAbort?.signal)),
  ];
  // Fase 1: haal en valideer alle releasebestanden eerst volledig in geheugen (incl. versie/hashes).
  const settledFetches = await Promise.allSettled(
    tasks.map(fn => fn().catch(err => {
      try { installAbort?.abort(); } catch (_) {}
      throw err;
    }))
  );
  const failedFetch = settledFetches.find(r => r.status === "rejected");
  if (failedFetch) throw failedFetch.reason;

  // Fase 2: schrijf atomisch naar de nieuwe releasecache; ruim op nádat alle schrijfacties beëindigd zijn.
  const entries = settledFetches.map(r => r.value);
  const cache = await caches.open(CACHE_NAME);
  const putResults = await Promise.allSettled(
    entries.map(({ key, response }) => cache.put(key, response))
  );
  const failedPut = putResults.find(r => r.status === "rejected");
  if (failedPut) {
    await caches.delete(CACHE_NAME);
    throw failedPut.reason;
  }
}

self.addEventListener("install", (event) => {
  // Geen geforceerde skipWaiting(): standaard SW-levenscyclus beschermt openstaande tabbladen.
  event.waitUntil(installAtomicRelease());
});

self.addEventListener("activate", (event) => {
  // Geen geforceerde clients.claim(): bestaande tabbladen blijven op hun eigen consistente release.
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith("ridecheck-") && k !== CACHE_NAME).map(k => caches.delete(k)));
  })());
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "APPLY_UPDATE") return;
  event.waitUntil((async () => {
    const wins = typeof self.clients?.matchAll === "function"
      ? await self.clients.matchAll({ type: "window", includeUncontrolled: true })
      : [];
    // Enkel veilig overnemen als er precies 1 venster open staat (het vragende tabblad zelf).
    if (wins.length === 1 && (!event.source || wins[0].id === event.source.id)) {
      await self.skipWaiting();
    }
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
    try {
      const cache = await caches.open(CACHE_NAME);
      const cacheKey = navigation ? "/" : path;
      // Onveranderlijke releasecache: HTML en alle releasebestanden komen altijd uit dezelfde CACHE_NAME.
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
    } catch {
      // Cache Storage niet beschikbaar: ga door naar geverifieerde netwerk-fallback.
    }

    // Alleen bij onverwachte cache-evictie rechtstreeks van het netwerk (nooit los terugschrijven in CACHE_NAME),
    // en uitsluitend na strenge versie- of SHA-256-verificatie tegen de actieve release.
    const isHtmlNav = navigation || request.mode === "navigate" || path === "/" || path === "/index.html";
    const startedAt = Date.now();
    try {
      const fetchTarget = isHtmlNav ? (url.pathname === "/index.html" ? "/" : path) : request;
      const fetchInit = isHtmlNav ? { redirect: "manual", credentials: "same-origin" } : undefined;
      const { promise, abort } = fetchWithTimeout(fetchTarget, NETWORK_TIMEOUT_MS, fetchInit);
      const raw = await promise;
      if (isHtmlNav && raw && raw.type === "opaqueredirect") {
        return raw;
      }
      if (!raw || raw.type === "opaqueredirect" || raw.status !== 200 || raw.redirected) {
        abort();
        return new Response("Offline", { status: 503 });
      }
      const remaining = Math.max(1, NETWORK_TIMEOUT_MS - (Date.now() - startedAt));
      const body = await readResponseBytes(raw, remaining, abort);
      if (navigation) {
        const htmlText = decodeUtf8(body);
        if (!htmlText.includes(`<small class="brand-version">${APP_VERSION}</small>`)) {
          return new Response("Release version mismatch", { status: 503 });
        }
      } else {
        const expectedHash = ASSET_HASHES[path];
        const actualHash = await sha256Hex(body);
        if (!expectedHash || !actualHash || actualHash !== expectedHash) {
          return new Response("Release asset hash mismatch", { status: 503 });
        }
      }
      const headers = new Headers(raw.headers);
      for (const key of ["content-encoding", "content-length"]) headers.delete(key);
      return new Response(body, { status: raw.status, headers });
    } catch {
      return new Response("Offline", { status: 503 });
    }
  })());
});

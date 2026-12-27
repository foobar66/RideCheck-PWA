// Gedragstests voor de versieconsistente service worker (public/sw.js):
// atomische installatie met SHA-256- en versieverificatie, opruiming bij falen,
// onveranderlijke cache-first releasecache, veilige multi-tab activatie en API/beveiligingsregels.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

const PUBLIC_DIR = new URL("../public/", import.meta.url);
const source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const indexHtml = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const ORIGIN = "https://ridecheck.test";
const CACHE_NAME = source.match(/const CACHE_NAME = "([^"]+)"/)[1];
const APP_VERSION = source.match(/const APP_VERSION = "([^"]+)"/)[1];
const ASSET_HASHES = JSON.parse(source.match(/const ASSET_HASHES = (\{[\s\S]*?\});/)[1]);

const okResp = (body, headers = {}) => new Response(body, { status: 200, headers });

function realAssetResponse(reqPath, init = {}) {
  if (reqPath === "/?offline=1") {
    assert.equal(init.headers?.["X-RideCheck-Shell"], "offline");
    return new Response(indexHtml, {
      status: 200,
      headers: {
        "x-ridecheck-shell": "offline",
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-cache",
        "content-security-policy": "script-src 'self';",
        "content-encoding": "gzip",
      },
    });
  }
  const cleanRel = reqPath.split("?")[0].replace(/^\/+/, "");
  const bytes = readFileSync(path.join(PUBLIC_DIR.pathname, cleanRel));
  return new Response(bytes, { status: 200, headers: { "cache-control": "no-cache" } });
}

/** Laadt sw.js in een sandbox met gemockte self, caches, clients, crypto en fetch. */
function loadSw({
  fetchImpl,
  cached = {},
  existingCaches = [],
  windows = [],
  putImpl = null,
  installTimeoutMs = null,
  cryptoImpl = globalThis.crypto,
} = {}) {
  const listeners = {};
  const log = { skipWaiting: 0, claim: 0, deleted: [], put: [], fetches: [], putOrder: [] };
  const cacheStores = new Map();
  for (const name of existingCaches) cacheStores.set(name, new Map());
  if (Object.keys(cached).length > 0) {
    cacheStores.set(CACHE_NAME, new Map(Object.entries(cached)));
  }

  function ensureStore(name) {
    if (!cacheStores.has(name)) cacheStores.set(name, new Map());
    return cacheStores.get(name);
  }

  const caches = {
    open: async (name) => {
      const store = ensureStore(name);
      return {
        put: async (key, resp) => {
          if (putImpl) await putImpl(key, resp, store, log);
          log.put.push(key);
          log.putOrder.push(`put:${key}`);
          store.set(key, resp);
        },
        match: async (key) => store.get(key)?.clone(),
      };
    },
    keys: async () => [...cacheStores.keys()],
    delete: async (name) => {
      log.deleted.push(name);
      log.putOrder.push(`delete:${name}`);
      return cacheStores.delete(name);
    },
  };

  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: async () => { log.skipWaiting++; },
    clients: {
      claim: async () => { log.claim++; },
      matchAll: async () => windows,
    },
  };

  const fetch = async (req, init) => {
    const reqPath = typeof req === "string" ? req : req.url;
    log.fetches.push(reqPath);
    if (!fetchImpl) throw new TypeError("offline");
    return fetchImpl(reqPath, init);
  };

  const swCode = installTimeoutMs !== null
    ? source.replace(/const INSTALL_TIMEOUT_MS = \d+;/, `const INSTALL_TIMEOUT_MS = ${installTimeoutMs};`)
    : source;

  vm.runInContext(
    swCode,
    vm.createContext({
      self,
      caches,
      fetch,
      Response,
      Headers,
      URL,
      Promise,
      AbortController,
      TextEncoder,
      TextDecoder,
      Uint8Array,
      crypto: cryptoImpl,
      setTimeout,
      clearTimeout,
      Date,
    }),
    { filename: "public/sw.js" }
  );

  return {
    listeners,
    log,
    cacheStores,
    get store() { return cacheStores.get(CACHE_NAME) || new Map(); },
  };
}

async function dispatchLifecycle(sw, type) {
  let p;
  sw.listeners[type]({ waitUntil: (x) => { p = x; } });
  await p;
}

async function dispatchMessage(sw, data, sourceClient = null) {
  let p;
  sw.listeners.message({ data, source: sourceClient, waitUntil: (x) => { p = x; } });
  if (p) await p;
}

async function dispatchFetch(sw, reqPath, { mode = "no-cors", origin = ORIGIN, method = "GET" } = {}) {
  let responsePromise = null;
  const waits = [];
  const event = {
    request: { url: origin + reqPath, mode, method },
    respondWith: (p) => { responsePromise = p; },
    waitUntil: (p) => waits.push(p),
  };
  sw.listeners.fetch(event);
  const response = responsePromise ? await responsePromise : undefined;
  await Promise.all(waits);
  return { handled: responsePromise !== null, response };
}

test("sw: ASSET_HASHES en APP_VERSION komen exact overeen met de bestanden in public/", () => {
  const htmlVer = indexHtml.match(/<small class="brand-version">(v\d+)<\/small>/)?.[1];
  assert.equal(APP_VERSION, htmlVer);
  for (const [assetPath, expectedHash] of Object.entries(ASSET_HASHES)) {
    const cleanRel = assetPath.split("?")[0].replace(/^\/+/, "");
    const actualHash = createHash("sha256")
      .update(readFileSync(path.join(PUBLIC_DIR.pathname, cleanRel)))
      .digest("hex");
    assert.equal(actualHash, expectedHash, `SHA-256 mismatch voor ${assetPath}`);
  }
});

test("sw: volledig geslaagde installatie bouwt consistente release zonder geforceerde skipWaiting", async () => {
  const sw = loadSw({
    fetchImpl: async (p, init) => realAssetResponse(p, init),
    existingCaches: ["ridecheck-public-v1"],
  });
  await dispatchLifecycle(sw, "install");
  for (const asset of ["/", "/js/score-penalties.js", "/js/score-caps.js", "/js/conversions.js", "/js/ride-window.js", "/js/ride-rain.js", "/js/weather-extremes.js", "/js/asphalt.js", "/js/gpx-geometry.js", "/js/solar.js", "/js/gpx-wind.js", "/js/gpx-route.js", "/js/gpx-surface.js", "/js/gpx-mud.js", "/js/gpx-departures.js", "/js/gpx-elevation.js", "/js/gpx-surface-view.js", "/js/gpx-pois-view.js", "/js/gpx-map-view.js", "/js/info-modals-view.js", "/js/prefs-modal-view.js", "/js/planner-view.js", "/js/gpx-modal-view.js", "/js/dashboard-view.js", "/app.js", "/engine.js", "/engine.js?v=100", "/theme.js", "/manifest.json"]) {
    assert.ok(sw.log.put.includes(asset), asset);
  }
  assert.equal(sw.log.skipWaiting, 0, "geen geforceerde skipWaiting tijdens install");
  assert.equal(sw.cacheStores.has("ridecheck-public-v1"), true, "oude cache blijft bestaan tot activate");
  assert.equal(sw.store.has("/?offline=1"), false);
  assert.equal(sw.store.get("/").headers.get("content-encoding"), null);
  assert.equal(sw.store.get("/").headers.get("content-security-policy"), "script-src 'self';");
  assert.match(sw.store.get("/").headers.get("content-type"), /^text\/html/);
});

test("sw: één ontbrekend JS-bestand (404) weigert installatie en laat oude release intact", async () => {
  const sw = loadSw({
    existingCaches: ["ridecheck-public-v1"],
    fetchImpl: async (p, init) => {
      if (p === "/js/score-caps.js") return new Response("not found", { status: 404 });
      return realAssetResponse(p, init);
    },
  });
  await assert.rejects(() => dispatchLifecycle(sw, "install"), /Offline asset unavailable/);
  assert.equal(sw.cacheStores.has(CACHE_NAME), false, "geen gedeeltelijke nieuwe cache aangemaakt");
  assert.equal(sw.cacheStores.has("ridecheck-public-v1"), true, "oude release blijft behouden");
  assert.equal(sw.log.skipWaiting, 0);
});

test("sw: HTTP 429 tijdens installatie weigert upgrade en behoudt oude release", async () => {
  const sw = loadSw({
    existingCaches: ["ridecheck-public-v1"],
    fetchImpl: async (p, init) => {
      if (p === "/app.js") return new Response("rate limited", { status: 429 });
      return realAssetResponse(p, init);
    },
  });
  await assert.rejects(() => dispatchLifecycle(sw, "install"), /Offline asset unavailable/);
  assert.equal(sw.cacheStores.has(CACHE_NAME), false);
  assert.equal(sw.cacheStores.has("ridecheck-public-v1"), true);
});

test("sw: timeout tijdens installatie weigert upgrade en behoudt oude release", async () => {
  const sw = loadSw({
    existingCaches: ["ridecheck-public-v1"],
    installTimeoutMs: 30,
    fetchImpl: async (p, init) => {
      if (p === "/js/score-penalties.js") {
        return new Promise((_, reject) => {
          init?.signal?.addEventListener?.("abort", () => reject(new Error("aborted")));
        });
      }
      return realAssetResponse(p, init);
    },
  });
  await assert.rejects(() => dispatchLifecycle(sw, "install"), /Network timeout/);
  assert.equal(sw.cacheStores.has(CACHE_NAME), false);
  assert.equal(sw.cacheStores.has("ridecheck-public-v1"), true);
});

test("sw: gemengde bestanden tijdens deploy (verkeerde hash of oude HTML-versie) blokkeren installatie", async () => {
  const swBadHash = loadSw({
    existingCaches: ["ridecheck-public-v1"],
    fetchImpl: async (p, init) => {
      if (p === "/app.js") return okResp("/* oude versie van app.js */");
      return realAssetResponse(p, init);
    },
  });
  await assert.rejects(() => dispatchLifecycle(swBadHash, "install"), /hash mismatch/);
  assert.equal(swBadHash.cacheStores.has(CACHE_NAME), false);
  assert.equal(swBadHash.cacheStores.has("ridecheck-public-v1"), true);

  const swOldShell = loadSw({
    existingCaches: ["ridecheck-public-v1"],
    fetchImpl: async (p, init) => {
      if (p === "/?offline=1") {
        return new Response('<small class="brand-version">v1</small>', {
          status: 200,
          headers: {
            "x-ridecheck-shell": "offline",
            "content-type": "text/plain; charset=utf-8",
            "cache-control": "no-cache",
            "content-security-policy": "script-src 'self';",
          },
        });
      }
      return realAssetResponse(p, init);
    },
  });
  await assert.rejects(() => dispatchLifecycle(swOldShell, "install"), /version mismatch/);
  assert.equal(swOldShell.cacheStores.has(CACHE_NAME), false);
  assert.equal(swOldShell.cacheStores.has("ridecheck-public-v1"), true);
});

test("sw: mislukte cache.put() wacht tot alle schrijfacties eindigen en ruimt gedeeltelijke cache op", async () => {
  let slowPutFinished = false;
  const sw = loadSw({
    existingCaches: ["ridecheck-public-v1"],
    fetchImpl: async (p, init) => realAssetResponse(p, init),
    putImpl: async (key) => {
      if (key === "/app.js") throw new Error("QuotaExceededError");
      if (key === "/js/score-penalties.js") {
        await new Promise(r => setTimeout(r, 25));
        slowPutFinished = true;
      }
    },
  });
  await assert.rejects(() => dispatchLifecycle(sw, "install"), /QuotaExceededError/);
  assert.equal(slowPutFinished, true, "wacht tot lopende schrijfacties beëindigd zijn vóór delete");
  assert.equal(sw.cacheStores.has(CACHE_NAME), false, "gedeeltelijke cache is opgeruimd");
  assert.equal(sw.cacheStores.has("ridecheck-public-v1"), true, "actieve oude cache blijft intact");
  const deleteIdx = sw.log.putOrder.lastIndexOf(`delete:${CACHE_NAME}`);
  const slowPutIdx = sw.log.putOrder.indexOf("put:/js/score-penalties.js");
  assert.ok(deleteIdx > slowPutIdx, "delete gebeurt pas ná de laatste schrijfactie");
});

test("sw: oude HTML met nieuw netwerk-JS beschikbaar mengt nooit versies en overschrijft cache niet", async () => {
  const sw = loadSw({
    fetchImpl: async (p) => okResp(`NIEUWE-RELEASE:${p}`),
    cached: {
      "/": okResp("OUDE-HTML-v276"),
      "/app.js": okResp("OUDE-APP-v276"),
      "/js/score-penalties.js": okResp("OUDE-PENALTIES-v276"),
      "/js/score-caps.js": okResp("OUDE-CAPS-v276"),
      "/i18n/fr.json": okResp('{"old":true}'),
    },
  });
  assert.equal(await (await dispatchFetch(sw, "/", { mode: "navigate" })).response.text(), "OUDE-HTML-v276");
  assert.equal(await (await dispatchFetch(sw, "/app.js")).response.text(), "OUDE-APP-v276");
  assert.equal(await (await dispatchFetch(sw, "/js/score-penalties.js")).response.text(), "OUDE-PENALTIES-v276");
  assert.equal(await (await dispatchFetch(sw, "/js/score-caps.js")).response.text(), "OUDE-CAPS-v276");
  assert.equal(await (await dispatchFetch(sw, "/i18n/fr.json")).response.text(), '{"old":true}');
  assert.equal(sw.log.fetches.length, 0, "geen losse netwerkverzoeken voor gecachete releasebestanden");
  assert.deepEqual(sw.log.put, [], "releasecache wordt tijdens fetch nooit overschreven");
});

test("sw: offline herstart serveert volledige gecachete release", async () => {
  const sw = loadSw({
    cached: {
      "/": okResp("shell-v277"),
      "/theme.js": okResp("theme-v277"),
      "/js/score-penalties.js": okResp("penalties-v277"),
      "/js/score-caps.js": okResp("caps-v277"),
      "/app.js": okResp("app-v277"),
      "/engine.js?v=100": okResp("engine-v277"),
      "/i18n/de.json": okResp('{"ok":1}'),
    },
  });
  assert.equal(await (await dispatchFetch(sw, "/een/diepe/link", { mode: "navigate" })).response.text(), "shell-v277");
  for (const [p, expected] of [
    ["/theme.js", "theme-v277"],
    ["/js/score-penalties.js", "penalties-v277"],
    ["/js/score-caps.js", "caps-v277"],
    ["/app.js", "app-v277"],
    ["/engine.js?v=100", "engine-v277"],
    ["/i18n/de.json", '{"ok":1}'],
  ]) {
    const { response } = await dispatchFetch(sw, p);
    assert.equal(response.status, 200, p);
    assert.equal(await response.text(), expected, p);
  }
});

test("sw: activate verwijdert enkel oude ridecheck-caches zonder geforceerde clients.claim", async () => {
  const sw = loadSw({ existingCaches: ["ridecheck-public-v1", "ridecheck-old", CACHE_NAME, "andere-app-cache"] });
  await dispatchLifecycle(sw, "activate");
  assert.deepEqual(sw.log.deleted.sort(), ["ridecheck-old", "ridecheck-public-v1"]);
  assert.equal(sw.log.claim, 0, "geen geforceerde clients.claim");
});

test("sw: twee geopende tabbladen weigeren APPLY_UPDATE; één tabblad mag veilig overnemen", async () => {
  const twoTabs = loadSw({ windows: [{ id: "tab-1" }, { id: "tab-2" }] });
  await dispatchMessage(twoTabs, { type: "APPLY_UPDATE" }, { id: "tab-1" });
  assert.equal(twoTabs.log.skipWaiting, 0, "bij 2 tabbladen geen voortijdige skipWaiting");

  const oneTab = loadSw({ windows: [{ id: "tab-1" }] });
  await dispatchMessage(oneTab, { type: "APPLY_UPDATE" }, { id: "tab-1" });
  assert.equal(oneTab.log.skipWaiting, 1, "bij 1 gereed tabblad mag veilig overgenomen worden");
});

test("sw: cross-origin en /api/* verzoeken worden niet onderschept", async () => {
  const sw = loadSw({ fetchImpl: async () => okResp("x") });
  assert.equal((await dispatchFetch(sw, "/api/buienradar?lat=50&lon=4")).handled, false);
  assert.equal((await dispatchFetch(sw, "/v1/forecast", { origin: "https://api.open-meteo.com" })).handled, false);
  assert.equal(sw.log.fetches.length, 0);
});

test("sw: navigatie met queryparams en onbekende parameters schrijven nooit naar de cache", async () => {
  const sw = loadSw({ fetchImpl: async () => okResp("vers"), cached: { "/": okResp("shell") } });
  for (const reqPath of ["/", "/index.html", "/?lang=fr", "/route?naam=rit", "/?offline=1"]) {
    assert.equal(await (await dispatchFetch(sw, reqPath, { mode: "navigate" })).response.text(), "shell");
  }
  for (const reqPath of ["/theme.js?extra=1", "/js/score-penalties.js?extra=1", "/js/score-caps.js?extra=1", "/js/conversions.js?extra=1", "/js/ride-window.js?extra=1", "/js/ride-rain.js?extra=1", "/js/weather-extremes.js?extra=1", "/js/asphalt.js?extra=1", "/js/gpx-geometry.js?extra=1", "/js/solar.js?extra=1", "/js/gpx-wind.js?extra=1", "/js/gpx-route.js?extra=1", "/js/gpx-surface.js?extra=1", "/js/gpx-mud.js?extra=1", "/js/gpx-departures.js?extra=1", "/js/gpx-elevation.js?extra=1", "/js/gpx-surface-view.js?extra=1", "/js/gpx-pois-view.js?extra=1", "/js/gpx-map-view.js?extra=1", "/js/info-modals-view.js?extra=1", "/js/prefs-modal-view.js?extra=1", "/js/planner-view.js?extra=1", "/js/gpx-modal-view.js?extra=1", "/js/dashboard-view.js?extra=1", "/engine.js?v=other", "/i18n/extra.json"]) {
    assert.equal((await dispatchFetch(sw, reqPath)).handled, false);
  }
  assert.equal((await dispatchFetch(sw, "/app.js", { method: "POST" })).handled, false);
  assert.deepEqual(sw.log.put, []);
  assert.deepEqual([...sw.store.keys()], ["/"]);
});

test("sw: private en no-store mogen de publieke cache niet vullen", async () => {
  for (const value of ["private", "public, NO-STORE", "private, no-store"]) {
    const sw = loadSw({ fetchImpl: async () => new Response("live", { headers: { "cache-control": value } }) });
    await dispatchFetch(sw, "/theme.js");
    await assert.rejects(() => dispatchLifecycle(sw, "install"));
    assert.equal(sw.log.skipWaiting, 0);
    assert.deepEqual(sw.log.put, []);
  }
});

test("sw: bestaande tabbladen sturen de /api/surface GET-route uitsluitend door als POST", async () => {
  const sw = loadSw({ fetchImpl: async (reqPath, init) => {
    assert.equal(reqPath, "/api/surface");
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(init.body), { poly: "??AA" });
    return okResp("ok");
  } });
  const result = await dispatchFetch(sw, "/api/surface?poly=%3F%3FAA", { mode: "cors" });
  assert.equal(await result.response.text(), "ok");
  assert.equal((await dispatchFetch(sw, "/api/surface", { method: "POST" })).handled, false);
  assert.deepEqual(sw.log.put, []);
});

test("sw: offline zonder cache geeft 503 voor navigatie en scripts", async () => {
  assert.equal((await dispatchFetch(loadSw(), "/", { mode: "navigate" })).response.status, 503);
  const sw = loadSw({ cached: { "/": okResp("shell") } });
  assert.equal((await dispatchFetch(sw, "/i18n/de.json")).response.status, 503);
});

test("sw: cache-miss verifieert SHA-256 en HTML-versie en weigert gemengde release met 503", async () => {
  // Server levert al nieuwere v999 app.js terwijl v278 SW een cache-miss heeft -> 503 i.p.v. mengen!
  const swBadAsset = loadSw({
    fetchImpl: async () => okResp("/* nieuwere release v999 */"),
    cached: { "/": okResp("shell-v278") },
  });
  const badAssetRes = await dispatchFetch(swBadAsset, "/app.js");
  assert.equal(badAssetRes.response.status, 503);
  assert.deepEqual(swBadAsset.log.put, []);

  // Server levert al nieuwere v999 HTML bij cache-miss op / -> 503 i.p.v. mengen!
  const swBadHtml = loadSw({
    fetchImpl: async () => okResp('<small class="brand-version">v999</small>'),
  });
  const badHtmlRes = await dispatchFetch(swBadHtml, "/", { mode: "navigate" });
  assert.equal(badHtmlRes.response.status, 503);

  // Server levert exact overeenkomende v278-hash bij cache-miss -> 200 zonder cache-overschrijving
  const swGood = loadSw({
    fetchImpl: async (p, init) => {
      if (p.endsWith("/")) return okResp(indexHtml);
      return realAssetResponse(new URL(p, ORIGIN).pathname, init);
    },
  });
  const goodAsset = await dispatchFetch(swGood, "/js/score-caps.js");
  assert.equal(goodAsset.response.status, 200);
  assert.deepEqual(swGood.log.put, [], "cache-miss overschrijft CACHE_NAME niet");
  const goodNav = await dispatchFetch(swGood, "/", { mode: "navigate" });
  assert.equal(goodNav.response.status, 200);
});

test("sw: verplichte hashverificatie faalt expliciet als crypto.subtle ontbreekt", async () => {
  const swNoCrypto = loadSw({
    fetchImpl: async (p, init) => realAssetResponse(p, init),
    cryptoImpl: null,
  });
  await assert.rejects(() => dispatchLifecycle(swNoCrypto, "install"), /hash mismatch/);
  assert.equal(swNoCrypto.cacheStores.has(CACHE_NAME), false);

  const missNoCrypto = await dispatchFetch(
    loadSw({ fetchImpl: async (p, init) => realAssetResponse(new URL(p, ORIGIN).pathname, init), cryptoImpl: null }),
    "/app.js"
  );
  assert.equal(missNoCrypto.response.status, 503);
});

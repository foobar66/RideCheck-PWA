// Gedragstests voor de service worker (public/sw.js): install, activate en de
// fetch-strategieën (network-first voor app-shell, cache-first voor overige assets).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const ORIGIN = "https://ridecheck.test";
const CACHE_NAME = source.match(/const CACHE_NAME = "([^"]+)"/)[1];

/** Laadt sw.js in een sandbox met gemockte self, caches en fetch. */
function loadSw({ fetchImpl, cached = {}, existingCaches = [] } = {}) {
  const listeners = {};
  const log = { skipWaiting: 0, claim: 0, deleted: [], put: [], fetches: [] };
  const store = new Map(Object.entries(cached));
  const cacheNames = new Set(existingCaches);
  const cacheObj = {
    put: async (path, resp) => { log.put.push(path); store.set(path, resp); },
    match: async path => store.get(path),
  };
  const caches = {
    open: async (name) => { assert.equal(name, CACHE_NAME); cacheNames.add(name); return cacheObj; },
    keys: async () => [...cacheNames],
    delete: async (name) => { log.deleted.push(name); return cacheNames.delete(name); },
  };
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: () => { log.skipWaiting++; },
    clients: { claim: () => { log.claim++; } },
  };
  const fetch = async (req, init) => {
    log.fetches.push(req.url ?? req);
    if (!fetchImpl) throw new TypeError("offline");
    return fetchImpl(req, init);
  };
  vm.runInContext(source, vm.createContext({ self, caches, fetch, Response, Headers, URL, Promise }), { filename: "public/sw.js" });
  return { listeners, log, store };
}

/** Stuurt een fetch-event en geeft { handled, response } terug. */
async function dispatchFetch(sw, path, { mode = "no-cors", origin = ORIGIN, method = "GET" } = {}) {
  let responsePromise = null;
  const waits = [];
  const event = {
    request: { url: origin + path, mode, method },
    respondWith: (p) => { responsePromise = p; },
    waitUntil: (p) => waits.push(p),
  };
  sw.listeners.fetch(event);
  const response = responsePromise ? await responsePromise : undefined;
  await Promise.all(waits);
  return { handled: responsePromise !== null, response };
}

const okResp = (body) => new Response(body, { status: 200 });

test("sw: install cachet alle statische assets en roept skipWaiting aan", async () => {
  const sw = loadSw({ fetchImpl: async (path, init) => {
    if (path !== "/?offline=1") return okResp(path);
    assert.equal(init.headers["X-RideCheck-Shell"], "offline");
    return new Response("shell", { headers: {
      "x-ridecheck-shell": "offline", "content-type": "text/plain", "cache-control": "no-cache",
      "content-security-policy": "script-src 'self';", "content-encoding": "gzip"
    } });
  } });
  let p;
  sw.listeners.install({ waitUntil: (x) => { p = x; } });
  await p;
  for (const asset of ["/", "/js/score-penalties.js", "/js/score-caps.js", "/app.js", "/engine.js", "/theme.js", "/manifest.json"]) {
    assert.ok(sw.log.put.includes(asset), asset);
  }
  assert.equal(sw.log.skipWaiting, 1);
  assert.equal(sw.store.has("/?offline=1"), false);
  assert.equal(sw.store.get("/").headers.get("content-encoding"), null);
  assert.equal(sw.store.get("/").headers.get("content-security-policy"), "script-src 'self';");
  assert.match(sw.store.get("/").headers.get("content-type"), /^text\/html/);
});

test("sw: activate verwijdert enkel oude ridecheck-caches en claimt clients", async () => {
  const sw = loadSw({ existingCaches: ["ridecheck-public-v1", "ridecheck-old", CACHE_NAME, "andere-app-cache"] });
  let p;
  sw.listeners.activate({ waitUntil: (x) => { p = x; } });
  await p;
  assert.deepEqual(sw.log.deleted.sort(), ["ridecheck-old", "ridecheck-public-v1"]);
  assert.equal(sw.log.claim, 1);
});

test("sw: cross-origin en /api/* verzoeken worden niet onderschept", async () => {
  const sw = loadSw({ fetchImpl: async () => okResp("x") });
  assert.equal((await dispatchFetch(sw, "/api/buienradar?lat=50&lon=4")).handled, false);
  assert.equal((await dispatchFetch(sw, "/v1/forecast", { origin: "https://api.open-meteo.com" })).handled, false);
  assert.equal(sw.log.fetches.length, 0);
});

test("sw: alleen bekende publieke scripts en vertalingen verversen hun eigen sleutel", async () => {
  for (const path of ["/js/score-penalties.js", "/js/score-caps.js", "/app.js", "/engine.js", "/engine.js?v=100", "/theme.js", "/i18n/fr.json"]) {
    const sw = loadSw({ fetchImpl: async () => okResp("vers"), cached: { [path]: okResp("oud") } });
    const { handled, response } = await dispatchFetch(sw, path);
    assert.ok(handled, path);
    assert.equal(await response.text(), "vers", path);
    assert.deepEqual(sw.log.put, [path], path);
  }
});

test("sw: navigatie en onbekende parameters schrijven nooit naar de cache", async () => {
  const sw = loadSw({ fetchImpl: async () => okResp("vers"), cached: { "/": okResp("shell") } });
  for (const path of ["/", "/index.html", "/?lang=fr", "/route?naam=rit", "/?offline=1"]) {
    assert.equal(await (await dispatchFetch(sw, path, { mode: "navigate" })).response.text(), "vers");
  }
  for (const path of ["/theme.js?extra=1", "/js/score-penalties.js?extra=1", "/js/score-caps.js?extra=1", "/engine.js?v=other", "/i18n/extra.json"]) {
    assert.equal((await dispatchFetch(sw, path)).handled, false);
  }
  assert.equal((await dispatchFetch(sw, "/app.js", { method: "POST" })).handled, false);
  assert.deepEqual(sw.log.put, []);
  assert.deepEqual([...sw.store.keys()], ["/"]);
});

test("sw: private en no-store mogen de publieke cache niet vervangen", async () => {
  for (const value of ["private", "public, NO-STORE", "private, no-store"]) {
    const sw = loadSw({ fetchImpl: async () => new Response("live", { headers: { "cache-control": value } }) });
    await dispatchFetch(sw, "/theme.js");
    let done;
    sw.listeners.install({ waitUntil: p => { done = p; } });
    await assert.rejects(done);
    assert.equal(sw.log.skipWaiting, 0);
    assert.deepEqual(sw.log.put, []);
  }
});

test("sw: bestaande tabbladen sturen de route uitsluitend door als POST", async () => {
  const sw = loadSw({ fetchImpl: async (path, init) => {
    assert.equal(path, "/api/surface");
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(init.body), { poly: "??AA" });
    return okResp("ok");
  } });
  const result = await dispatchFetch(sw, "/api/surface?poly=%3F%3FAA", { mode: "cors" });
  assert.equal(await result.response.text(), "ok");
  assert.equal((await dispatchFetch(sw, "/api/surface", { method: "POST" })).handled, false);
  assert.deepEqual(sw.log.put, []);
});

test("sw: network-first slaat foutieve responses niet op in de cache", async () => {
  const sw = loadSw({ fetchImpl: async () => new Response("fout", { status: 500 }) });
  const { response } = await dispatchFetch(sw, "/app.js");
  assert.equal(response.status, 500);
  assert.deepEqual(sw.log.put, []);
});

test("sw: gebruikt gecachete appbestanden bij een serverfout", async () => {
  for (const [path, mode] of [["/", "navigate"], ["/app.js", "no-cors"]]) {
    const sw = loadSw({
      fetchImpl: async () => new Response("fout", { status: 503 }),
      cached: { [path]: okResp("gecachet") }
    });
    const { response } = await dispatchFetch(sw, path, { mode });
    assert.equal(await response.text(), "gecachet");
    assert.deepEqual(sw.log.put, []);
  }
});

test("sw: navigatie gebruikt gecachete startpagina bij een serverfout", async () => {
  const sw = loadSw({
    fetchImpl: async () => new Response("fout", { status: 503 }),
    cached: { "/": okResp("shell") }
  });
  const { response } = await dispatchFetch(sw, "/een/diepe/link", { mode: "navigate" });
  assert.equal(await response.text(), "shell");
});

test("sw: geeft een 4xx-response door bij een gecachet appbestand", async () => {
  const sw = loadSw({
    fetchImpl: async () => new Response("verboden", { status: 403 }),
    cached: { "/app.js": okResp("gecachet") }
  });
  const { response } = await dispatchFetch(sw, "/app.js");
  assert.equal(response.status, 403);
  assert.deepEqual(sw.log.put, []);
});

test("sw: offline app-shell valt terug op cache", async () => {
  const sw = loadSw({ cached: { "/app.js": okResp("gecachet"), "/js/score-penalties.js": okResp("gecachet-penalties"), "/js/score-caps.js": okResp("gecachet-caps") } });
  assert.equal(await (await dispatchFetch(sw, "/app.js")).response.text(), "gecachet");
  assert.equal(await (await dispatchFetch(sw, "/js/score-penalties.js")).response.text(), "gecachet-penalties");
  assert.equal(await (await dispatchFetch(sw, "/js/score-caps.js")).response.text(), "gecachet-caps");
});

test("sw: offline navigatie zonder cache-entry valt terug op /", async () => {
  const sw = loadSw({ cached: { "/": okResp("shell") } });
  const { response } = await dispatchFetch(sw, "/een/diepe/link", { mode: "navigate" });
  assert.equal(await response.text(), "shell");
});

test("sw: offline navigatie zonder gecachete startpagina geeft 503", async () => {
  const { response } = await dispatchFetch(loadSw(), "/", { mode: "navigate" });
  assert.equal(response.status, 503);
});

test("sw: offline script zonder cache geeft 503 in plaats van index.html", async () => {
  const sw = loadSw({ cached: { "/index.html": okResp("shell") } });
  const { response } = await dispatchFetch(sw, "/i18n/de.json");
  assert.equal(response.status, 503);
});

test("sw: overige assets zijn cache-first", async () => {
  const sw = loadSw({ fetchImpl: async () => okResp("netwerk"), cached: { "/icon-192.png": okResp("cache") } });
  assert.equal(await (await dispatchFetch(sw, "/icon-192.png")).response.text(), "cache");
  assert.equal(sw.log.fetches.length, 0);
  assert.equal(await (await dispatchFetch(sw, "/icon-512.png")).response.text(), "netwerk");
  assert.equal(sw.log.fetches.length, 1);
});

test("sw: HTTP 429 valt terug op gecachet script", async () => {
  const sw = loadSw({
    fetchImpl: async () => new Response("te veel verzoeken", { status: 429 }),
    cached: { "/app.js": okResp("gecachet-app") }
  });
  const { response } = await dispatchFetch(sw, "/app.js");
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "gecachet-app");
  assert.deepEqual(sw.log.put, []);
});

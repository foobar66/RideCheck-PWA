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
  const log = { skipWaiting: 0, claim: 0, deleted: [], added: [], put: [], fetches: [] };
  const store = new Map(Object.entries(cached));
  const cacheNames = new Set(existingCaches);
  const cacheObj = {
    addAll: async (list) => { log.added.push(...list); },
    put: async (req, resp) => { log.put.push(typeof req === "string" ? req : req.url); store.set(new URL(req.url ?? req, ORIGIN).pathname, resp); },
  };
  const caches = {
    open: async (name) => { cacheNames.add(name); return cacheObj; },
    keys: async () => [...cacheNames],
    delete: async (name) => { log.deleted.push(name); return cacheNames.delete(name); },
    match: async (req) => store.get(new URL(typeof req === "string" ? req : req.url, ORIGIN).pathname),
  };
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: () => { log.skipWaiting++; },
    clients: { claim: () => { log.claim++; } },
  };
  const fetch = async (req) => {
    log.fetches.push(req.url);
    if (!fetchImpl) throw new TypeError("offline");
    return fetchImpl(req);
  };
  vm.runInContext(source, vm.createContext({ self, caches, fetch, Response, URL, Promise }), { filename: "public/sw.js" });
  return { listeners, log };
}

/** Stuurt een fetch-event en geeft { handled, response } terug. */
async function dispatchFetch(sw, path, { mode = "no-cors", origin = ORIGIN } = {}) {
  let responsePromise = null;
  const waits = [];
  const event = {
    request: { url: origin + path, mode },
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
  const sw = loadSw();
  let p;
  sw.listeners.install({ waitUntil: (x) => { p = x; } });
  await p;
  for (const asset of ["/", "/app.js", "/engine.js", "/theme.js", "/manifest.json"]) {
    assert.ok(sw.log.added.includes(asset), asset);
  }
  assert.equal(sw.log.skipWaiting, 1);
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

test("sw: app-shell is network-first en ververst de cache bij succes", async () => {
  for (const path of ["/", "/index.html", "/app.js", "/engine.js", "/theme.js", "/i18n/fr.json"]) {
    const sw = loadSw({ fetchImpl: async () => okResp("vers"), cached: { [path]: okResp("oud") } });
    const { handled, response } = await dispatchFetch(sw, path);
    assert.ok(handled, path);
    assert.equal(await response.text(), "vers", path);
    assert.deepEqual(sw.log.put, [ORIGIN + path], path);
  }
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
  const sw = loadSw({ cached: { "/app.js": okResp("gecachet") } });
  const { response } = await dispatchFetch(sw, "/app.js");
  assert.equal(await response.text(), "gecachet");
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

// Aanvullende tests voor src/index.ts, bovenop worker-api.test.mjs:
// upstream-timeouts, grenswaarden, cache-hits per endpoint en defensieve paden.
// Volledig offline. Vereist Node >= 22.18 (TypeScript type-stripping).
import test from "node:test";
import assert from "node:assert/strict";
import { VALID_POLY, apiRequest, mockBindings } from "./_worker-fixtures.mjs";

const worker = (await import("../src/index.ts")).default;

const ORIGIN = "https://ridecheck.test";
const real = { fetch: globalThis.fetch, caches: globalThis.caches, warn: console.warn };

function setup(handler = async () => { throw new Error("Onverwachte upstream-call"); }) {
  const calls = [];
  const store = new Map();
  const pending = [];
  globalThis.caches = {
    default: {
      match: async (req) => store.get(req.url)?.clone(),
      put: async (req, resp) => { store.set(req.url, resp.clone()); },
    },
  };
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  };
  console.warn = () => {};
  const ctx = { waitUntil: (p) => pending.push(p) };
  return { calls, store, ctx, flush: () => Promise.all(pending) };
}

test.afterEach(() => {
  globalThis.fetch = real.fetch;
  globalThis.caches = real.caches;
  console.warn = real.warn;
});

function call(path, { method = "GET", headers = {}, env = {}, ctx } = {}) {
  const assets = { fetch: async () => new Response("asset") };
  return worker.fetch(
    apiRequest(ORIGIN, path, { method, headers }),
    { ...mockBindings(), ASSETS: assets, ...env },
    ctx || { waitUntil() {} }
  );
}
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
const tick = () => new Promise((r) => setImmediate(r));

/** Upstream die nooit antwoordt en pas faalt wanneer het signaal wordt afgebroken. */
const hang = (_url, init) =>
  new Promise((_, reject) => {
    init.signal.addEventListener("abort", () => reject(new Error("aborted")));
  });

// --- Timeouts ---------------------------------------------------------------

for (const [path, ms, status] of [
  ["/api/buienradar?lat=50.9&lon=4.3", 6000, 200],
  ["/api/kmi-obs?lat=50.8&lon=4.36", 6500, 200],
  ["/api/reverse?lat=50.9&lon=4.3", 8000, 200],
  [{ poly: VALID_POLY }, 12000, 502],
]) {
  test(`timeout: ${(typeof path === "string" ? path.split("?")[0] : "/api/surface")} breekt af na ${ms} ms`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { calls, store, flush } = setup(hang);
    const pending = call(path);
    for(let i=0;i<100 && !calls.length;i++) await tick();
    assert.equal(calls.length, 1);
    t.mock.timers.tick(ms - 1);
    assert.equal(calls[0].init.signal.aborted, false);
    t.mock.timers.tick(1);
    assert.equal(calls[0].init.signal.aborted, true);
    assert.equal((await pending).status, status);
    await flush();
    assert.equal(store.size, 0);
  });
}

test("timeout: /api/pois beperkt mirrorpogingen tot 18 s totaal", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { calls } = setup(hang);
  const pending = call("/api/pois?lat=50&lon=4");
  for (let i = 0; i < 2; i++) {
    await tick();
    assert.equal(calls.length, i + 1);
    t.mock.timers.tick(9000);
  }
  assert.deepEqual((await (await pending).json()).pois, []);
});

// --- Grenswaarden -----------------------------------------------------------

test("surface: exact 12 segmenten en 80 punten zijn geldig", async () => {
  const handler = async () => json({ edges: [] });
  let s = setup(handler);
  assert.equal((await call({ poly: Array(12).fill(VALID_POLY).join(",") })).status, 200);
  assert.equal(s.calls.length, 12);
  s = setup(handler);
  assert.equal((await call({ pts: Array(80).fill("50,4").join(";") })).status, 200);
  assert.equal(s.calls.length, 1);
});

test("buienradar: rand van de Benelux-zone is inbegrepen", async () => {
  for (const q of ["lat=49.4&lon=2.5", "lat=53.6&lon=7.3"]) {
    setup(async () => new Response("000|10:00"));
    const d = await (await call(`/api/buienradar?${q}`)).json();
    assert.equal(d.in_zone, true, q);
  }
});

test("kmi-obs: middernacht in Brussel wordt 00:00 van de volgende dag", async () => {
  setup(async () => json({ features: [{ properties: { timestamp: "2026-01-15T23:00:00Z" } }] }));
  const d = await (await call("/api/kmi-obs?lat=50.8&lon=4.36")).json();
  assert.equal(d.hours[0].time, "2026-01-16T00:00");
});

// --- Cache-hits -------------------------------------------------------------

for (const [naam, path, data] of [
  ["reverse", "/api/reverse?lat=50.9&lon=4.3", { address: { town: "X" } }],
  ["surface (poly)", { poly: VALID_POLY }, { edges: [{ surface: "paved", length: 1 }] }],
  ["surface (pts)", { pts: "50,4;51,4" }, { edges: [] }],
  ["pois", "/api/pois?lat=50&lon=4", { elements: [] }],
]) {
  test(`cache: tweede verzoek voor ${naam} is een HIT zonder cache-header lek`, async () => {
    const { calls, ctx, flush } = setup(async () => json(data));
    const first = await call(path, { ctx });
    await flush();
    const second = await call(path, { ctx });
    for (const r of [first, second]) {
      assert.equal(r.headers.get("x-ridecheck-cache"), null);
      assert.equal(r.headers.get("cache-control"), "no-store");
    }
    assert.deepEqual(await second.json(), await first.json());
    assert.equal(calls.length, 1);
  });
}

// --- Defensieve paden -------------------------------------------------------

test("kmi-obs: onleesbare cache-inhoud wordt ongewijzigd doorgegeven", async () => {
  const { store, calls } = setup();
  store.set(`${ORIGIN}/api/kmi-obs?code=6447`, new Response("geen json"));
  const r = await call("/api/kmi-obs?lat=50.8&lon=4.36");
  assert.equal(await r.text(), "geen json");
  assert.equal(calls.length, 0);
});

test("rate limiting: ontbrekende vereiste limiter geeft fail-closed 503", async () => {
  const { calls } = setup();
  const ok = { limit: async () => ({ success: true }) };
  assert.equal((await call("/api/pois?lat=50&lon=4", { env: { API_LIMITER: undefined, SURFACE_LIMITER: ok } })).status, 503);
  assert.equal((await call("/api/pois?lat=50&lon=4", { env: { API_LIMITER: ok, SURFACE_LIMITER: undefined } })).status, 503);
  assert.equal((await call({ poly: VALID_POLY }, { env: { API_LIMITER: ok, SURFACE_LIMITER: undefined } })).status, 503);
  assert.equal((await call("/api/health", { env: { API_LIMITER: undefined, SURFACE_LIMITER: undefined } })).status, 200);
  assert.equal(calls.length, 0);
});

test("beveiliging: methodecontrole gaat voor op Origin-controle", async () => {
  setup();
  const r = await call("/api/health", { method: "POST", headers: { origin: "https://evil.example" } });
  assert.equal(r.status, 405);
});

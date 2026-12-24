import test from "node:test";
import assert from "node:assert/strict";
import worker, { NominatimGate } from "../src/index.ts";
import { encodePolyline6, VALID_POLY, VALID_POLY_QUERY, mockBindings } from "./_worker-fixtures.mjs";
import { loadAppRuntime, makePayload } from "./_ridecheck-runtime-regression.mjs";

const origin = "https://ridecheck.test";
const request = (lat, lon) => new Request(`https://nominatim-gate.invalid/reverse?lat=${lat}&lon=${lon}`);
const json = data => new Response(JSON.stringify(data));
const tick = () => new Promise(resolve => setImmediate(resolve));

function setup(t, handler, extra = {}) {
  const calls = [], writes = [], store = new Map(), pending = [];
  t.mock.method(globalThis, "fetch", async (url, init) => { calls.push(String(url)); return handler(url, init); });
  t.mock.method(console, "warn", () => {});
  const old = Object.getOwnPropertyDescriptor(globalThis, "caches");
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: {
    match: async req => store.get(req.url)?.clone(),
    put: async (req, res) => { writes.push(req.url); store.set(req.url, res.clone()); },
  } } });
  t.after(() => old ? Object.defineProperty(globalThis, "caches", old) : delete globalThis.caches);
  const env = { ...mockBindings(), ASSETS: { fetch: async () => new Response("asset") }, ...extra };
  return {
    calls, writes, store,
    call: (path, ip = "192.0.2.1") => worker.fetch(new Request(origin + path, { headers: { "cf-connecting-ip": ip } }), env, { waitUntil: p => pending.push(p) }),
    flush: () => Promise.all(pending),
  };
}

test("Nominatim: shared gate across IPs, concurrent calls, and restart", async t => {
  t.mock.timers.enable({ apis: ["Date"] });
  const storage = new Map();
  const state = { storage: { get: async k => storage.get(k), put: async (k, v) => { storage.set(k, v); } } };
  let release, gate = new NominatimGate(state);
  const { call, calls, flush } = setup(t, () => new Promise(resolve => { release = resolve; }), {
    NOMINATIM_GATE: { getByName: name => { assert.equal(name, "global"); return gate; } },
  });
  const first = call("/api/reverse?lat=50.93456&lon=4.37234");
  while (!release) await tick();
  const second = await call("/api/reverse?lat=51.2&lon=4.5", "192.0.2.2");
  assert.equal(second.headers.get("cache-control"), "no-store");
  assert.equal(calls.length, 1);
  assert.match(calls[0], /lat=50\.935&lon=4\.372&/);
  release(json({ address: { town: "Test", country_code: "be" } }));
  assert.deepEqual(await (await first).json(), { name: "Test", country_code: "BE" });
  await flush();
  assert.equal((await call("/api/reverse?lat=50.93459&lon=4.37240")).headers.get("x-ridecheck-cache"), "HIT");
  assert.deepEqual([...storage.keys()], ["nextAllowed"]);
  gate = new NominatimGate(state);
  assert.equal((await gate.fetch(request("51", "4"))).status, 429);
  t.mock.timers.tick(1000);
  release = null;
  const third = gate.fetch(request("51", "4"));
  while (!release) await tick();
  release(json({ address: { town: "Other" } }));
  assert.equal((await third).status, 200);
  assert.equal(calls.length, 2);
});

test("Nominatim: missing gate and pre-upgrade cache must not leak precise location", async t => {
  const s = setup(t, () => { throw Error("unexpected upstream"); }, { NOMINATIM_GATE: undefined });
  s.store.set(origin + "/api/reverse?lat=50.935&lon=4.372", json({ name: "old", lat: 50.9346, lon: 4.3723 }));
  const r = await s.call("/api/reverse?lat=50.93456&lon=4.37234");
  assert.deepEqual(await r.json(), { name: "50.935, 4.372", country_code: "" });
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(s.calls.length, 0);
});

test("Nominatim: disabled preview cannot read cache, call the gate or make upstream requests", async t => {
  let gateCalls = 0;
  const s = setup(t, () => { throw Error("unexpected upstream"); }, {
    ENABLE_NOMINATIM: "0",
    NOMINATIM_GATE: { getByName: () => { gateCalls++; throw Error("unexpected gate"); } },
  });
  s.store.set(origin + "/api/reverse?v=2&lat=50.935&lon=4.372", json({ name: "cached place", country_code: "BE" }));
  const r = await s.call("/api/reverse?lat=50.93456&lon=4.37234");
  assert.deepEqual(await r.json(), { name: "50.935, 4.372", country_code: "" });
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(gateCalls, 0);
  assert.equal(s.calls.length, 0);
});

test("surface: reject malformed, excessive, out-of-range and implausible geometry before fetch", async t => {
  const s = setup(t, () => { throw Error("unexpected upstream"); });
  const invalid = [
    "??", "???", "______", "_????", // truncated, noncanonical
    encodePolyline6([[91, 4], [91, 4.1]]),
    encodePolyline6([[50, 181], [50, 181]]),
    encodePolyline6(Array.from({ length: 251 }, (_, i) => [50 + i / 10000, 4])),
    encodePolyline6([[50, 4], [55, 4]]),
    encodePolyline6(Array.from({ length: 20 }, (_, i) => [50 + (i % 2) * 2, 4])),
  ];
  for (const poly of invalid) assert.equal((await s.call("/api/surface?poly=" + encodeURIComponent(poly))).status, 400, poly.slice(0, 30));
  assert.equal((await s.call("/api/surface?pts=50,4;55,4")).status, 400);
  assert.equal(s.calls.length, 0);
});

test("surface: cache uses hash, per-provider budget charges each segment but not hits", async t => {
  let allowed = true, charges = 0;
  const s = setup(t, () => json({ edges: [{ surface: "paved", length: 1 }] }), {
    UPSTREAM_LIMITER: { limit: async ({ key }) => { assert.match(key, /^upstream:valhalla:/); charges++; return { success: allowed }; } },
  });
  const path = `/api/surface?poly=${VALID_POLY_QUERY},${VALID_POLY_QUERY}`;
  assert.equal((await s.call(path)).status, 200);
  await s.flush();
  assert.equal(charges, 2);
  assert.match(s.writes[0], /\/api\/surface\?v=3&route=[a-f0-9]{64}$/);
  assert.ok(!s.writes[0].includes(VALID_POLY));
  allowed = false;
  assert.equal((await s.call(path)).headers.get("x-ridecheck-cache"), "HIT");
  assert.equal(charges, 2);
  assert.equal((await s.call(`/api/surface?poly=${VALID_POLY_QUERY}`)).status, 429);
  assert.equal(s.calls.length, 2);
});

test("surface: enforce total elapsed budget across multiple upstream calls", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const s = setup(t, (_url, init) => new Promise((resolve, reject) => {
    setTimeout(() => resolve(json({ edges: [] })), 11000);
    init.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
  }));
  const response = s.call(`/api/surface?poly=${VALID_POLY_QUERY},${VALID_POLY_QUERY},${VALID_POLY_QUERY}`);
  while (s.calls.length < 1) await tick();
  t.mock.timers.tick(11000);
  while (s.calls.length < 2) await tick();
  t.mock.timers.tick(9000);
  assert.equal((await response).status, 502);
  await s.flush();
  assert.equal(s.writes.length, 0);
});

test("upstream: oversized declared and streamed bodies are rejected and never cached", async t => {
  let streamed = false, cancelled = false;
  const s = setup(t, () => {
    if (!streamed) return new Response("000|10:00", { headers: { "content-length": "70000" } });
    return new Response(new ReadableStream({
      pull(controller) { controller.enqueue(new Uint8Array(65537)); },
      cancel() { cancelled = true; },
    }));
  });
  for (const path of ["/api/buienradar?lat=50.9&lon=4.3", "/api/buienradar?lat=50.91&lon=4.31"]) {
    const resp = await s.call(path);
    assert.deepEqual((await resp.json()).lines, []);
    streamed = true;
  }
  await s.flush();
  assert.equal(s.writes.length, 0);
  assert.ok(cancelled);
});

test("GPX: surface requests require explicit opt-in and in-flight requests abort on opt-out", async () => {
  const app = loadAppRuntime();
  let requests = 0, signal;
  app.ctx.fetch = (_url, init) => {
    requests++;
    signal = init.signal;
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
  };
  await app.run('ensureGpxSurface({surfacePts:"test"})');
  assert.equal(requests, 0);
  app.run("gpxSurfaceEnabled = true");
  const pending = app.run('ensureGpxSurface({surfacePts:"test"})');
  assert.equal(requests, 1);
  app.run("gpxSurfaceEnabled = false; resetGpxSurface()");
  assert.ok(signal.aborted);
  await pending;
  assert.equal(app.run("gpxSurfaceState.data"), null);
});

test("GPX: repeated points cannot trigger quadratic climb scanning", () => {
  const app = loadAppRuntime();
  const count = 10000;
  app.run(`const originalHaversine = gpxHaversine; let haversineCalls = 0;
    gpxHaversine = (...args) => { haversineCalls++; return originalHaversine(...args); };
    const repeated = Array.from({length:${count}}, (_,i) => ({lat:50.9, lon:4.3, ele:15, ts:null,newSeg:i===0,segIdx:0}));
    buildGpxFromPoints(repeated,"duplicate","duplicate.gpx");`);
  assert.ok(app.run("haversineCalls") < count * 100);
});

test("GPX: reject unsafe XML before invoking the parser", () => {
  const app = loadAppRuntime();
  assert.throws(() => app.run('parseGpxText("<!DOCTYPE gpx><gpx/>","test.gpx")'), /XML/);
});

test("payload: reject noncalendar timestamps, HTML and invalid secondary location", () => {
  const app = loadAppRuntime();
  const payload = makePayload();
  app.ctx.candidate = payload;
  assert.ok(app.run('validateRideCheckPayload(candidate,"grimbergen")'));
  const slot = payload.locations.grimbergen.slots[0], original = slot.time;
  for (const time of ["2026-02-31T12:00", "2026-12-24T25:00", "2026-12-24T<x>00", "2026-12-24T12:00<script>"]) {
    slot.time = time;
    assert.equal(app.run('validateRideCheckPayload(candidate,"grimbergen")'), null);
  }
  slot.time = original;
  payload.location_order.push("other");
  payload.locations.other = { slots: [{ time: "<bad>" }] };
  assert.equal(app.run('validateRideCheckPayload(candidate,"grimbergen")'), null);
});

test("upstream: do not follow redirects to a different provider", async t => {
  let redirectMode;
  const s = setup(t, (_url, init) => {
    redirectMode = init.redirect;
    return new Response(null, { status: 302, headers: { location: "https://other.invalid/example" } });
  });
  const result = await s.call("/api/buienradar?lat=50.9&lon=4.3");
  assert.equal(redirectMode, "manual");
  assert.deepEqual((await result.json()).lines, []);
  await s.flush();
  assert.equal(s.calls.length, 1);
  assert.equal(s.writes.length, 0);
});

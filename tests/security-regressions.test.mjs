import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker, { NominatimGate } from "../src/index.ts";
import { encodePolyline6, VALID_POLY, apiRequest, mockBindings } from "./_worker-fixtures.mjs";
import { installPayload, loadAppRuntime, makePayload } from "./_ridecheck-runtime-regression.mjs";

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
    call: (path, ip = "192.0.2.1") => worker.fetch(apiRequest(origin, path, { headers: { "cf-connecting-ip": ip } }), env, { waitUntil: p => pending.push(p) }),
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
  const cached = await call("/api/reverse?lat=50.93459&lon=4.37240");
  assert.equal(cached.headers.get("x-ridecheck-cache"), null);
  assert.equal(cached.headers.get("cache-control"), "no-store");
  assert.deepEqual(await cached.json(), { name: "Test", country_code: "BE" });
  assert.equal(calls.length, 1);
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
  for (const poly of invalid) assert.equal((await s.call({ poly })).status, 400, poly.slice(0, 30));
  assert.equal((await s.call({ pts: "50,4;55,4" })).status, 400);
  assert.equal(s.calls.length, 0);
});

test("surface: cache uses hash, per-provider budget charges each segment but not hits", async t => {
  let allowed = true, charges = 0;
  const s = setup(t, () => json({ edges: [{ surface: "paved", length: 1 }] }), {
    UPSTREAM_LIMITER: { limit: async ({ key }) => { assert.match(key, /^upstream:valhalla:/); charges++; return { success: allowed }; } },
  });
  const path = { poly: [VALID_POLY, VALID_POLY].join(",") };
  assert.equal((await s.call(path)).status, 200);
  await s.flush();
  assert.equal(charges, 2);
  assert.match(s.writes[0], /\/api\/surface\?v=3&route=[a-f0-9]{64}$/);
  assert.ok(!s.writes[0].includes(VALID_POLY));
  assert.ok(!(await s.store.get(s.writes[0]).clone().text()).includes(VALID_POLY));
  allowed = false;
  const hit = await s.call(path);
  assert.equal(hit.status, 200);
  assert.equal(hit.headers.get("x-ridecheck-cache"), null);
  assert.equal(hit.headers.get("cache-control"), "no-store");
  assert.equal(charges, 2);
  assert.equal((await s.call({ poly: VALID_POLY })).status, 429);
  assert.equal(s.calls.length, 2);
});

test("surface: enforce total elapsed budget across multiple upstream calls", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const s = setup(t, (_url, init) => new Promise((resolve, reject) => {
    setTimeout(() => resolve(json({ edges: [] })), 11000);
    init.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
  }));
  const response = s.call({ poly: Array(3).fill(VALID_POLY).join(",") });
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

test("GPX: public notice precedes file selection in all five languages", async () => {
  const app = loadAppRuntime();
  installPayload(app);
  const requested = [];
  app.ctx.fetch = async url => { requested.push(url); return new Response(null, { status: 404 }); };
  app.ctx.window.location.search = "?gpx_id=123";
  await app.run("checkPendingGpxParam()");
  const english = [];
  for (const lang of ["nl", "en", "fr", "de", "es"]) {
    const dict = ["nl", "en"].includes(lang) ? null :
      JSON.parse(readFileSync(new URL(`../public/i18n/${lang}.json`, import.meta.url), "utf8"));
    app.set("lang", lang);
    app.set("activeDict", dict);
    app.run("renderGpxModal()");
    const html = app.element("gpxModalBody").innerHTML;
    const notice = app.run("renderGpxPrivacyNotice()");
    assert.ok(html.slice(0, html.indexOf('id="gpxDropzone"')).includes(notice));
    assert.match(html, /id="gpxDropzone"[^>]+aria-describedby="gpxPrivacyNotice"/);
    assert.match(notice, /id="gpxPrivacyNotice"/);
    for (const term of ["250", "Valhalla", "Cloudflare", "Open-Meteo", "OpenStreetMap", "15 km", "Nominatim", "Overpass"]) {
      assert.ok(notice.includes(term), `${lang}: missing ${term}`);
    }
    if (lang === "en") english.push(...notice.split(/<[^>]+>/).map(text => text.trim()).filter(Boolean));
    if (dict) for (const key of english) {
      assert.ok(dict.strings[key] && notice.includes(dict.strings[key]), `${lang}: ${key}`);
    }
  }
  assert.deepEqual(requested, []);
});

for (const method of ["select", "drop"]) {
  test(`GPX: public ${method} starts one surface analysis without a checkbox`, async () => {
    const saved = method === "drop" ? { ridecheck_gpx_surface_enabled: "0" } : {};
    const app = loadAppRuntime({ stored: saved });
    installPayload(app);
    const urls = [];
    app.ctx.fetch = async (url, init) => {
      urls.push([url, init.method, init.headers["content-type"], JSON.parse(init.body)]);
      return json({ onroad_pct: 50, offroad_pct: 50 });
    };
    app.ctx.FileReader = class {
      readAsText() { this.result = "<gpx/>"; this.onload(); }
    };
    // Substitute the XML DOM and unrelated weather calls. Use the actual import and rendering paths.
    app.run(`
      parseGpxText = (_, fileName) => buildGpxFromPoints([
        {lat:50.934,lon:4.372,ele:40,ts:null,newSeg:true,segIdx:0},
        {lat:50.944,lon:4.382,ele:45,ts:null,newSeg:false,segIdx:0}
      ], "Test route", fileName);
      ensureGpxMudProfile = () => {};
      openGpxModal();
    `);
    assert.equal(urls.length, 0);
    const file = { name: "test.gpx", size: 100 };
    if (method === "drop") app.element("gpxDropzone").dispatch("drop", { dataTransfer: { files: [file] } });
    else app.element("gpxFileInput").dispatch("change", { target: { files: [file] } });
    await tick();
    app.run("renderGpxModal()");
    assert.deepEqual(urls, [["/api/surface", "POST", "application/json", { poly: encodePolyline6([[50.934,4.372],[50.944,4.382]]) }]]);
    const html = app.element("gpxModalBody").innerHTML;
    assert.doesNotMatch(html, /gpxSurfaceConsent|toestemming/);
    assert.match(html, /id="gpxChangeBtn"[^>]+aria-describedby="gpxPrivacyNotice"/);
    assert.match(html, /id="gpxPrivacyNotice"/);
    assert.equal(app.run("gpxSurfaceState.data.onroad_pct"), 50);
  });
}

test("GPX: private mode keeps explicit opt-in and aborts in-flight requests on opt-out", async () => {
  const app = loadAppRuntime({ privateHost: true });
  let requests = 0, signal;
  app.ctx.fetch = (_url, init) => {
    requests++;
    signal = init.signal;
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
  };
  await app.run('ensureGpxSurface({surfacePts:"test"})');
  assert.equal(requests, 0);
  app.run("bindGpxModalEvents(); renderGpxModal = () => {}");
  const checkbox = app.element("gpxSurfaceConsent");
  checkbox.checked = true;
  checkbox.dispatch("change");
  const pending = app.run('ensureGpxSurface({surfacePts:"test"})');
  assert.equal(requests, 1);
  checkbox.checked = false;
  checkbox.dispatch("change");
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

test("surface: require a bounded same-origin JSON POST, with no route in the URL", async t => {
  const s = setup(t, () => assert.fail("unexpected request"));
  const invoke = (req) => worker.fetch(req, mockBindings(), { waitUntil: assert.fail });
  const post = (body, headers = {}, query = "") => invoke(new Request(origin + "/api/surface" + query, {
    method: "POST", headers: { origin, "content-type": "application/json", ...headers },
    body, duplex: "half",
  }));
  const valid = JSON.stringify({ poly: VALID_POLY });
  const legacy = await s.call("/api/surface?poly=old");
  assert.equal(legacy.status, 405);
  assert.equal(legacy.headers.get("allow"), "POST");
  assert.equal((await post(valid, {}, "?poly=old")).status, 400);
  assert.equal((await post(valid, { "content-type": "text/plain" })).status, 415);
  assert.equal((await post(valid, { "content-encoding": "gzip" })).status, 415);
  assert.equal((await post(valid, { origin: "https://other.invalid" })).status, 403);
  assert.equal((await post(valid, { "sec-fetch-site": "cross-site" })).status, 403);
  for (const body of ["", "{", "null", "[]", '{"poly":[]}', '{"pts":42}', '{"other":"test"}']) {
    assert.equal((await post(body)).status, 400);
  }
  assert.equal((await post(valid, { "content-length": "8193" })).status, 413);
  let cancelled = false;
  const stream = new ReadableStream({
    start(c) { c.enqueue(new Uint8Array(8192)); c.enqueue(new Uint8Array(1)); },
    cancel() { cancelled = true; },
  });
  assert.equal((await post(stream)).status, 413);
  assert.ok(cancelled);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const stalled = post(new ReadableStream({}));
  for (let i = 0; i < 5; i++) await tick();
  t.mock.timers.tick(5000);
  assert.equal((await stalled).status, 408);
  assert.deepEqual(s.calls, []);
  assert.deepEqual(s.writes, []);
});

test("GPX: point, XML, group and distance limits apply before sharing", () => {
  const app = loadAppRuntime();
  const calls = [];
  app.ctx.fetch = (...args) => { calls.push(args); };
  assert.throws(() => app.run('parseGpxText("<ns:trkpt/>".repeat(100001), "route.gpx")'), /100.000/);
  assert.throws(() => app.run('parseGpxText("<rte/>".repeat(257), "route.gpx")'), /256/);
  assert.throws(() => app.run('parseGpxText("<x/>".repeat(500001), "route.gpx")'), /XML/);
  for (const coords of [[0, 3], Array.from({ length: 11 }, (_, i) => (i % 2) * 2)]) {
    app.ctx.coords = coords;
    assert.throws(() => app.run('buildGpxFromPoints(coords.map((lat,i)=>({ lat, lon:0, ts:null, ele:null, newSeg:!i })), "test", "route.gpx")'), /300 km/);
  }
  assert.deepEqual(calls, []);
});

test("GPX: an automatic start location and its weather stay out of persistent storage", async () => {
  const manual = { name: "Grimbergen", lat: 50.934, lon: 4.372 };
  const saved = { ridecheck_custom_loc_v1: JSON.stringify(manual), ridecheck_recent_locs_v1: JSON.stringify([manual]) };
  const app = loadAppRuntime({ stored: saved });
  const before = Object.fromEntries(app.store);
  installPayload(app);
  app.ctx.weather = makePayload();
  app.ctx.weather.locations.grimbergen.name = "GPX start";
  app.ctx.fetch = async url => {
    app.ctx.reverseUrl = url;
    return json({ name: "GPX start" });
  };
  app.run('getEngine = async () => ({ buildRideCheckPayload: async () => weather }); render = updateStaticHeader = renderGpxModal = () => {};');
  await app.run('syncLocationToGpxStart({rawPts:[{lat:51.21234,lon:4.43216}]},gpxLoadSeq)');
  assert.equal(app.ctx.reverseUrl, "/api/reverse?lat=51.212&lon=4.432");
  assert.equal(app.run("customLocation.name"), "GPX start");
  assert.equal(app.run("appData.locations.grimbergen.name"), "GPX start");
  await app.run("loadData({force:true})");
  assert.deepEqual(Object.fromEntries(app.store), before);
  assert.equal(loadAppRuntime({ stored: Object.fromEntries(app.store) }).run("customLocation.name"), "Grimbergen");
});

test("location control clears only location, forecast and GPX state after confirmation", () => {
  const prefs = { ridecheck_theme_v1: "light", unrelated: "keep" };
  const app = loadAppRuntime({ stored: {
    ...prefs, ridecheck_custom_loc_v1: '{"lat":50,"lon":4,"name":"Place"}',
    ridecheck_recent_locs_v1: '[{"lat":50,"lon":4,"name":"Place"}]',
    ridecheck_location_v1: "old", ridecheck_gpx_surface_enabled: "1",
  } });
  app.store.set("ridecheck_payload_cache_v2", "forecast");
  app.run('applyTheme("light")');
  app.run('gpxData = {routeName:"test"}');
  let reloads = 0;
  app.ctx.window.location.reload = () => reloads++;
  app.ctx.window.confirm = () => false;
  app.element("locClearBtn").dispatch("click");
  assert.equal(app.run("customLocation.name"), "Place");
  assert.equal(reloads, 0);
  app.ctx.window.confirm = () => true;
  app.element("locClearBtn").dispatch("click");
  assert.equal(reloads, 1);
  assert.equal(app.run("gpxData"), null);
  assert.deepEqual(Object.fromEntries(app.store), prefs);
  const fresh = loadAppRuntime({ stored: Object.fromEntries(app.store) });
  assert.equal(fresh.run("customLocation"), null);
  assert.equal(fresh.run("recentLocations.length"), 0);
});

test("GPS button sends 3-decimal coordinates with cache: no-store to /api/reverse", async () => {
  const app = loadAppRuntime();
  let reverseReq = null;
  app.ctx.fetch = async (url, init) => {
    reverseReq = { url, init };
    return json({ name: "Brussel", country_code: "BE" });
  };
  app.run("loadData = () => {}; closeLocationModal = () => {};");
  let cb = null;
  app.ctx.navigator.geolocation = { getCurrentPosition: ok => { cb = ok; } };
  app.element("locGpsBtn").dispatch("click");
  assert.equal(typeof cb, "function");
  await cb({ coords: { latitude: 50.85034, longitude: 4.35172 } });
  assert.equal(reverseReq.url, "/api/reverse?lat=50.850&lon=4.352");
  assert.equal(reverseReq.init?.cache, "no-store");
  assert.equal(app.run("customLocation.lat"), 50.85);
  assert.equal(app.run("customLocation.lon"), 4.352);
});

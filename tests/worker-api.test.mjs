// Tests voor de Cloudflare Worker (src/index.ts): routering, beveiliging, rate limiting,
// Edge-caching en alle /api/*-proxyhandlers. Volledig offline: fetch en caches worden gemockt.
// Vereist Node >= 22.18 (ingebouwde TypeScript type-stripping).
import test from "node:test";
import assert from "node:assert/strict";
import { VALID_POLY, apiRequest, mockBindings } from "./_worker-fixtures.mjs";

let worker = null;
let importError = null;
try {
  worker = (await import("../src/index.ts")).default;
} catch (err) {
  importError = err;
}
const wtest = (name, fn) =>
  importError
    ? test(name, { skip: `src/index.ts kon niet geladen worden (Node >= 22.18 nodig): ${importError.message}` }, () => {})
    : test(name, fn);

const ORIGIN = "https://ridecheck.test";
const realFetch = globalThis.fetch;
const realCaches = globalThis.caches;
const realWarn = console.warn;

/** In-memory vervanger voor caches.default. */
function memoryCache() {
  const store = new Map();
  return {
    store,
    async match(req) {
      const hit = store.get(typeof req === "string" ? req : req.url);
      return hit ? hit.clone() : undefined;
    },
    async put(req, resp) {
      store.set(typeof req === "string" ? req : req.url, resp.clone());
    },
  };
}

/** Zet een fetch-mock en lege cache klaar; geeft de log van upstream-calls terug. */
function setup(handler = async () => { throw new Error("Onverwachte upstream-call"); }) {
  const calls = [];
  const cache = memoryCache();
  globalThis.caches = { default: cache };
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  };
  console.warn = () => {};
  const pending = [];
  const ctx = { waitUntil: (p) => pending.push(p) };
  return { calls, cache, ctx, flush: () => Promise.all(pending) };
}

test.afterEach(() => {
  globalThis.fetch = realFetch;
  globalThis.caches = realCaches;
  console.warn = realWarn;
});

const env = (extra = {}) => ({
  ...mockBindings(),
  ASSETS: { fetch: async (req) => new Response(`asset:${new URL(req.url).pathname}`) },
  ...extra,
});
function call(path, { method = "GET", headers = {}, envExtra = {}, ctx } = {}) {
  const req = apiRequest(ORIGIN, path, { method, headers });
  return worker.fetch(req, env(envExtra), ctx || { waitUntil() {} });
}
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const text = (body, status = 200) => new Response(body, { status });

// ---------------------------------------------------------------------------
// Routering & beveiliging
// ---------------------------------------------------------------------------

wtest("routering: niet-API paden gaan naar de statische assets", async () => {
  const { calls } = setup();
  const r = await call("/index.html");
  assert.equal(await r.text(), "asset:/index.html");
  assert.equal(calls.length, 0);
});

wtest("routering: /api/health geeft status en beveiligingsheaders", async () => {
  setup();
  const r = await call("/api/health");
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { status: "ok", mode: "cloudflare-hybrid" });
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.equal(r.headers.get("x-frame-options"), "DENY");
  assert.equal(r.headers.get("referrer-policy"), "no-referrer");
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.match(r.headers.get("content-type"), /application\/json/);
});

wtest("routering: onbekend API-pad geeft 404", async () => {
  setup();
  const r = await call("/api/bestaat-niet");
  assert.equal(r.status, 404);
});

wtest("beveiliging: alleen GET is toegestaan op /api/*", async () => {
  setup();
  for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
    const r = await call("/api/health", { method });
    assert.equal(r.status, 405, method);
  }
});

wtest("beveiliging: vreemde Origin en cross-site Sec-Fetch-Site worden geweigerd", async () => {
  setup();
  assert.equal((await call("/api/health", { headers: { origin: "https://evil.example" } })).status, 403);
  assert.equal((await call("/api/health", { headers: { "sec-fetch-site": "cross-site" } })).status, 403);
  assert.equal((await call("/api/health", { headers: { "sec-fetch-site": "same-site" } })).status, 403);
  assert.equal((await call("/api/health", { headers: { origin: ORIGIN } })).status, 200);
  assert.equal((await call("/api/health", { headers: { "sec-fetch-site": "same-origin" } })).status, 200);
  assert.equal((await call("/api/health", { headers: { "sec-fetch-site": "none" } })).status, 200);
});

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------

function limiter(success) {
  const keys = [];
  return { keys, limit: async ({ key }) => (keys.push(key), { success }) };
}

wtest("rate limiting: health wordt nooit beperkt", async () => {
  setup();
  const api = limiter(false);
  const r = await call("/api/health", { envExtra: { API_LIMITER: api, SURFACE_LIMITER: limiter(false) } });
  assert.equal(r.status, 200);
  assert.equal(api.keys.length, 0);
});

wtest("rate limiting: API_LIMITER blokkeert met 429 en sleutelt per client-IP", async () => {
  const { calls } = setup();
  const api = limiter(false);
  const r = await call("/api/reverse?lat=50&lon=4", {
    headers: { "cf-connecting-ip": "203.0.113.7" },
    envExtra: { API_LIMITER: api },
  });
  assert.equal(r.status, 429);
  assert.deepEqual(api.keys, ["api:203.0.113.7"]);
  assert.equal(calls.length, 0, "geblokkeerd verzoek mag geen upstream-call doen");
});

wtest("rate limiting: SURFACE_LIMITER geldt enkel voor /api/surface en /api/pois", async () => {
  setup(async () => json({ address: { town: "X" } }));
  const surf = limiter(false);
  const envExtra = { API_LIMITER: limiter(true), SURFACE_LIMITER: surf };
  assert.equal((await call({ poly: "abc" }, { envExtra })).status, 429);
  assert.equal((await call("/api/pois?lat=50&lon=4", { envExtra })).status, 429);
  assert.equal((await call("/api/reverse?lat=50&lon=4", { envExtra })).status, 200);
  assert.deepEqual(surf.keys, ["surface:unknown", "surface:unknown"]);
});

// ---------------------------------------------------------------------------
// Coördinaatvalidatie (gedeeld door alle lat/lon-endpoints)
// ---------------------------------------------------------------------------

wtest("validatie: ongeldige, ontbrekende of te lange coördinaten geven 400 zonder upstream-call", async () => {
  const { calls } = setup();
  const bad = ["", "lat=50", "lon=4", "lat=91&lon=4", "lat=50&lon=181", "lat=abc&lon=4",
    "lat=NaN&lon=4", "lat=Infinity&lon=4", `lat=${"5".repeat(33)}&lon=4`];
  for (const ep of ["buienradar", "reverse", "kmi-obs", "pois"]) {
    for (const q of bad) {
      const r = await call(`/api/${ep}?${q}`);
      assert.equal(r.status, 400, `${ep}?${q}`);
    }
  }
  assert.equal(calls.length, 0);
});

wtest("validatie: grenswaarden ±90/±180 zijn geldig", async () => {
  setup();
  const r = await call("/api/buienradar?lat=-90&lon=180");
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { in_zone: false, lines: [] });
});

// ---------------------------------------------------------------------------
// /api/buienradar
// ---------------------------------------------------------------------------

wtest("buienradar: uitgeschakeld via ENABLE_BUIENRADAR=0", async () => {
  const { calls } = setup();
  const r = await call("/api/buienradar?lat=50.9&lon=4.3", { envExtra: { ENABLE_BUIENRADAR: "0" } });
  assert.deepEqual(await r.json(), { enabled: false, lines: [] });
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(calls.length, 0);
});

wtest("buienradar: buiten Benelux geen upstream-call", async () => {
  const { calls } = setup();
  const r = await call("/api/buienradar?lat=48.85&lon=2.35");
  assert.deepEqual(await r.json(), { in_zone: false, lines: [] });
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(calls.length, 0);
});

wtest("buienradar: filtert regels, rondt af op 2 decimalen en stuurt User-Agent mee", async () => {
  const body = "000|10:00\r\n 077|10:05 \nrommel\n1234|10:10\n100|1:15\n255|10:15\n\n";
  const { calls, cache, ctx, flush } = setup(async () => text(body));
  const r = await call("/api/buienradar?lat=50.93456&lon=4.37234", { ctx });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { in_zone: true, lines: ["000|10:00", "077|10:05", "255|10:15"] });
  assert.equal(r.headers.get("x-ridecheck-cache"), null);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://gadgets.buienradar.nl/data/raintext/?lat=50.93&lon=4.37");
  assert.match(calls[0].init.headers["user-agent"], /^RideCheck-PWA\//);
  await flush();
  assert.ok(cache.store.has(`${ORIGIN}/api/buienradar?lat=50.93&lon=4.37`));
});

wtest("buienradar: maximaal 64 regels", async () => {
  const body = Array.from({ length: 100 }, (_, i) => `000|${String(10 + (i % 10)).padStart(2, "0")}:00`).join("\n");
  setup(async () => text(body));
  const r = await call("/api/buienradar?lat=50.9&lon=4.3");
  assert.equal((await r.json()).lines.length, 64);
});

wtest("buienradar: Edge-cache HIT doet geen tweede upstream-call (ook bij licht andere coördinaten)", async () => {
  const { calls, ctx, flush } = setup(async () => text("077|10:05"));
  await call("/api/buienradar?lat=50.931&lon=4.371", { ctx });
  await flush();
  const r = await call("/api/buienradar?lat=50.934&lon=4.374", { ctx });
  assert.equal(r.headers.get("x-ridecheck-cache"), null);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.deepEqual((await r.json()).lines, ["077|10:05"]);
  assert.equal(calls.length, 1);
});

wtest("buienradar: lege respons, HTTP-fout en netwerkfout worden niet gecachet", async () => {
  for (const handler of [
    async () => text(""),
    async () => text("fout", 503),
    async () => { throw new Error("offline"); },
  ]) {
    const { cache, ctx, flush } = setup(handler);
    const r = await call("/api/buienradar?lat=50.9&lon=4.3", { ctx });
    assert.equal(r.status, 200);
    const data = await r.json();
    assert.equal(data.in_zone, true);
    assert.deepEqual(data.lines, []);
    await flush();
    assert.equal(cache.store.size, 0);
  }
});

wtest("buienradar: werkt zonder Cache API (caches niet beschikbaar)", async () => {
  setup(async () => text("077|10:05"));
  delete globalThis.caches;
  const r = await call("/api/buienradar?lat=50.9&lon=4.3");
  assert.deepEqual((await r.json()).lines, ["077|10:05"]);
});

// ---------------------------------------------------------------------------
// /api/reverse
// ---------------------------------------------------------------------------

wtest("reverse: naamprioriteit en landcode in hoofdletters", async () => {
  const cases = [
    [{ address: { municipality: "Grimbergen", town: "T", city: "C", country_code: "be" } }, "Grimbergen"],
    [{ address: { town: "T", city: "C", village: "V" } }, "T"],
    [{ address: { city: "C", village: "V" } }, "C"],
    [{ address: { village: "V", suburb: "S" } }, "V"],
    [{ address: { suburb: "S", county: "K" } }, "S"],
    [{ address: { county: "K" } }, "K"],
    [{ name: "Naam" }, "Naam"],
    [{}, "50.935, 4.372"],
  ];
  for (const [data, expected] of cases) {
    const { calls } = setup(async () => json(data));
    const r = await call("/api/reverse?lat=50.93456&lon=4.37234");
    const out = await r.json();
    assert.equal(out.name, expected);
    assert.equal("lat" in out, false);
    assert.equal("lon" in out, false);
    assert.match(calls[0].url, /lat=50\.935&lon=4\.372&zoom=12/);
  }
  setup(async () => json({ address: { town: "Gent", country_code: "be" } }));
  assert.equal((await (await call("/api/reverse?lat=51&lon=3.7")).json()).country_code, "BE");
});

wtest("reverse: upstream-fout geeft coördinaat-fallback die niet gecachet wordt", async () => {
  for (const handler of [async () => json({}, 500), async () => { throw new Error("offline"); }]) {
    const { cache, ctx, flush } = setup(handler);
    const r = await call("/api/reverse?lat=50.93456&lon=4.37234", { ctx });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { name: "50.935, 4.372", country_code: "" });
    assert.equal(r.headers.get("cache-control"), "no-store");
    await flush();
    assert.equal(cache.store.size, 0);
  }
});

wtest("reverse: succes wordt 24 u edge-gecachet onder 3-decimalen-sleutel maar geeft browser no-store", async () => {
  const { cache, ctx, flush } = setup(async () => json({ address: { town: "X" } }));
  const r = await call("/api/reverse?lat=50.93456&lon=4.37234", { ctx });
  assert.equal(r.headers.get("cache-control"), "no-store");
  await flush();
  const key = `${ORIGIN}/api/reverse?v=2&lat=50.935&lon=4.372`;
  assert.deepEqual([...cache.store.keys()], [key]);
  assert.equal(cache.store.get(key).headers.get("cache-control"), "public, max-age=86400");
  const hit = await call("/api/reverse?lat=50.93456&lon=4.37234", { ctx });
  assert.equal(hit.headers.get("x-ridecheck-cache"), null);
  assert.equal(hit.headers.get("cache-control"), "no-store");
});

// ---------------------------------------------------------------------------
// /api/surface
// ---------------------------------------------------------------------------

wtest("surface: ongeldige poly/pts-parameters geven 400 zonder upstream-call", async () => {
  const { calls } = setup();
  const bad = [
    "", "poly=", "poly=a", "poly=ab,c", "poly=ab,,cd", "poly=ab%20cd", "poly=ab~cd%7F",
    `poly=${Array(13).fill("ab").join(",")}`, `poly=${"a".repeat(4001)}`,
    "pts=50,4", "pts=50,4;", "pts=50,4;51", "pts=50,4;91,4", "pts=50,4;51,4|", "pts=50,4;51,4|52,4",
    `pts=${Array(41).fill("50,4;51,4").join("|")}`,
    `pts=${Array(81).fill("50,4").join(";")}`,
  ];
  for (const q of bad) assert.equal((await call(Object.fromEntries(new URLSearchParams(q)))).status, 400, q);
  assert.equal(calls.length, 0);
});

wtest("surface: classificeert Valhalla-wegdek en percentages tellen op tot 100", async () => {
  const edges = [
    { surface: "paved_smooth", length: 3 }, { surface: "Paved", length: 1 },
    { surface: "gravel", length: 2 }, { surface: "dirt", length: 1 },
    { surface: "weird", length: 0.5 }, { length: 0.5 }, { surface: "path", length: "x" },
  ];
  const { calls } = setup(async () => json({ edges }));
  const r = await call({ poly: VALID_POLY });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.onroad_km, 4);
  assert.equal(d.offroad_km, 3);
  assert.equal(d.unknown_km, 1);
  assert.equal(d.onroad_pct, 50);
  assert.equal(d.unknown_pct, 13);
  assert.equal(d.onroad_pct + d.offroad_pct + d.unknown_pct, 100);
  assert.equal(d.edges, 7);
  assert.deepEqual(d.surfaces.map((s) => s.type), ["paved_smooth", "gravel", "paved", "dirt", "unknown"]);
  assert.equal(d.surfaces.find((s) => s.type === "unknown").km, 1);
  assert.equal(calls[0].url, "https://valhalla1.openstreetmap.de/trace_attributes");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers["content-type"], "application/json");
  const payload = JSON.parse(calls[0].init.body);
  assert.equal(payload.encoded_polyline, VALID_POLY);
  assert.equal(payload.costing, "bicycle");
  assert.equal(payload.costing_options.bicycle.bicycle_type, "Cross");
});

wtest("surface: één Valhalla-call per segment, met legacy pts-formaat", async () => {
  const { calls } = setup(async () => json({ edges: [{ surface: "paved", length: 1 }] }));
  const r = await call({ pts: "50.123456,4.1;50.2,4.2|51,5;51.1,5.1" });
  const d = await r.json();
  assert.equal(calls.length, 2);
  assert.equal(d.onroad_pct, 100);
  assert.equal(d.offroad_pct, 0);
  const first = JSON.parse(calls[0].init.body);
  assert.deepEqual(first.shape, [{ lat: 50.1235, lon: 4.1 }, { lat: 50.2, lon: 4.2 }]);
});

wtest("surface: weiger dubbele geometrievelden", async () => {
  const { calls } = setup(async () => json({ edges: [] }));
  assert.equal((await call({ poly: VALID_POLY, pts: "50,4;51,4" })).status, 400);
  assert.equal(calls.length, 0);
});

wtest("surface: geen bruikbare edges geeft null-percentages", async () => {
  setup(async () => json({ edges: [{ surface: "paved", length: 0 }] }));
  const d = await (await call({ poly: VALID_POLY })).json();
  assert.deepEqual(d, { onroad_pct: null, offroad_pct: null, unknown_pct: null, surfaces: [], edges: 1 });
});

wtest("surface: Valhalla-fout geeft 502 en wordt niet gecachet", async () => {
  for (const handler of [async () => json({}, 500), async () => { throw new Error("offline"); }]) {
    const { cache, ctx, flush } = setup(handler);
    const r = await call({ poly: VALID_POLY }, { ctx });
    assert.equal(r.status, 502);
    await flush();
    assert.equal(cache.store.size, 0);
  }
});

wtest("surface: fout in tweede segment laat het hele verzoek falen (geen half resultaat)", async () => {
  let n = 0;
  setup(async () => (++n === 1 ? json({ edges: [{ surface: "paved", length: 5 }] }) : json({}, 504)));
  const r = await call({ poly: [VALID_POLY, VALID_POLY].join(",") });
  assert.equal(r.status, 502);
});

// ---------------------------------------------------------------------------
// /api/kmi-obs
// ---------------------------------------------------------------------------

wtest("kmi-obs: buiten België of te ver van een station geen upstream-call", async () => {
  const { calls } = setup();
  for (const q of ["lat=48.85&lon=2.35", "lat=52.37&lon=4.9", "lat=49.8&lon=6.4"]) {
    const r = await call(`/api/kmi-obs?${q}`);
    assert.deepEqual(await r.json(), { in_zone: false, station: null, hours: [] }, q);
    assert.equal(r.headers.get("cache-control"), "no-store", q);
  }
  assert.equal(calls.length, 0);
});

wtest("kmi-obs: dichtstbijzijnde station, UTC->Brussel, sortering en opschoning", async () => {
  const features = [
    { properties: { timestamp: "2026-01-15T09:00:00Z", precip_quantity: 0.333, temp_dry_shelter_avg: 4.26, humidity_rel_shelter_avg: 91.6, temp_soil_avg_5cm: 3.04 } },
    { properties: { timestamp: "2026-01-15T10:00:00Z", precip_quantity: -0.1, temp_dry_shelter_avg: "x", humidity_rel_shelter_avg: null } },
    { properties: { timestamp: "ongeldig" } },
    { properties: { timestamp: 123 } },
    {},
  ];
  const { calls } = setup(async () => json({ features }));
  const r = await call("/api/kmi-obs?lat=50.80&lon=4.36");
  const d = await r.json();
  assert.equal(d.in_zone, true);
  assert.equal(d.station, "Ukkel");
  assert.equal(d.code, 6447);
  assert.equal(typeof d.distance_km, "number");
  assert.ok(d.distance_km < 1);
  assert.deepEqual(d.hours, [
    { time: "2026-01-15T11:00", time_utc: "2026-01-15T10:00:00Z", precip_mm: 0, temp_c: null, humidity_pct: null, soil_temp_5cm_c: null },
    { time: "2026-01-15T10:00", time_utc: "2026-01-15T09:00:00Z", precip_mm: 0.33, temp_c: 4.3, humidity_pct: 92, soil_temp_5cm_c: 3 },
  ]);
  const u = decodeURIComponent(calls[0].url);
  assert.match(u, /code=6447 AND timestamp>=/);
  assert.match(u, /typenames=aws:aws_1hour/);
});

wtest("kmi-obs (7h.3a): wintertijd bewaart time_utc en sorteert 01:00Z vóór 00:00Z ondanks gelijke lokale 02:00", async () => {
  const features = [
    { properties: { timestamp: "2026-10-25T00:00:00Z", precip_quantity: 0.4, humidity_rel_shelter_avg: 88 } },
    { properties: { timestamp: "2026-10-25T01:00:00Z", precip_quantity: 1.6, humidity_rel_shelter_avg: 96 } },
    { properties: { timestamp: "2026-10-24T23:00:00Z", precip_quantity: 0.0, humidity_rel_shelter_avg: 82 } },
  ];
  setup(async () => json({ features }));
  const d = await (await call("/api/kmi-obs?lat=50.80&lon=4.36")).json();
  assert.deepEqual(
    d.hours.map((h) => ({ time: h.time, time_utc: h.time_utc, precip_mm: h.precip_mm })),
    [
      { time: "2026-10-25T02:00", time_utc: "2026-10-25T01:00:00Z", precip_mm: 1.6 },
      { time: "2026-10-25T02:00", time_utc: "2026-10-25T00:00:00Z", precip_mm: 0.4 },
      { time: "2026-10-25T01:00", time_utc: "2026-10-24T23:00:00Z", precip_mm: 0 },
    ]
  );
});

wtest("kmi-obs: zomertijd gebruikt UTC+2", async () => {
  setup(async () => json({ features: [{ properties: { timestamp: "2026-07-01T22:00:00Z", precip_quantity: 1 } }] }));
  const d = await (await call("/api/kmi-obs?lat=50.80&lon=4.36")).json();
  assert.equal(d.hours[0].time, "2026-07-02T00:00");
});

wtest("kmi-obs: cache per stationscode, distance_km per aanvrager", async () => {
  const { calls, cache, ctx, flush } = setup(async () => json({ features: [] }));
  const a = await (await call("/api/kmi-obs?lat=50.80&lon=4.36", { ctx })).json();
  await flush();
  const rb = await call("/api/kmi-obs?lat=50.85&lon=4.40", { ctx });
  const b = await rb.json();
  assert.equal(calls.length, 1, "tweede gebruiker bij zelfde station hergebruikt de cache");
  assert.equal(rb.headers.get("x-ridecheck-cache"), null);
  assert.equal(rb.headers.get("cache-control"), "no-store");
  assert.deepEqual([...cache.store.keys()], [`${ORIGIN}/api/kmi-obs?code=6447`]);
  assert.notEqual(a.distance_km, b.distance_km);
  assert.equal(b.station, "Ukkel");
});

wtest("kmi-obs: upstream-fout geeft lege uren en wordt niet gecachet", async () => {
  for (const handler of [async () => json({}, 503), async () => { throw new Error("offline"); }]) {
    const { cache, ctx, flush } = setup(handler);
    const d = await (await call("/api/kmi-obs?lat=50.80&lon=4.36", { ctx })).json();
    assert.equal(d.in_zone, true);
    assert.deepEqual(d.hours, []);
    await flush();
    assert.equal(cache.store.size, 0);
  }
});

// ---------------------------------------------------------------------------
// /api/metar
// ---------------------------------------------------------------------------

wtest("metar: buiten zone geen upstream-call", async () => {
  const { calls } = setup();
  const r = await call("/api/metar?lat=48.85&lon=2.35");
  assert.deepEqual(await r.json(), { in_zone: false, icao: null, station: null, latest: null, recent_wx: [] });
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(calls.length, 0);
});

wtest("metar: dichtstbijzijnde luchthaven EBBR, parsing van -DZ en negeren van VC", async () => {
  const reports = [
    { reportTime: "2026-12-26T08:50:00.000Z", wxString: "-DZ", temp: 9, dewp: 7, rawOb: "METAR EBBR 260850Z -DZ" },
    { reportTime: "2026-12-26T10:20:00.000Z", wxString: "-DZ VCSH", temp: 9, dewp: 8, rawOb: "METAR EBBR 261020Z -DZ" },
    { reportTime: "2026-12-26T09:50:00.000Z", wxString: "-DZ", temp: 9, dewp: 8, rawOb: "METAR EBBR 260950Z -DZ" },
  ];
  const { calls } = setup(async () => json(reports));
  const r = await call("/api/metar?lat=50.934&lon=4.372");
  const d = await r.json();
  assert.equal(d.in_zone, true);
  assert.equal(d.icao, "EBBR");
  assert.equal(d.station, "Brussel-Nationaal");
  assert.equal(d.latest.wmo_code, 51);
  assert.equal(d.latest.wx_string, "-DZ VCSH");
  assert.equal(d.wet_reports_3h, 3);
  assert.equal(d.wet_hours_3h, 3);
  assert.match(calls[0].url, /aviationweather\.gov\/api\/data\/metar\?ids=EBBR/);
});

wtest("metar (7h.3c.1): dubbele wintertijduren tellen als twee aparte natte uren in wet_hours_3h", async () => {
  const reports = [
    { reportTime: "2026-10-25T00:20:00Z", wxString: "-DZ", temp: 10, dewp: 9, rawOb: "METAR EBBR 250020Z -DZ" },
    { reportTime: "2026-10-25T01:20:00Z", wxString: "-DZ", temp: 9, dewp: 8.5, rawOb: "METAR EBBR 250120Z -DZ" },
  ];
  setup(async () => json(reports));
  const d = await (await call("/api/metar?lat=50.934&lon=4.372")).json();
  assert.equal(d.wet_reports_3h, 2);
  assert.equal(d.wet_hours_3h, 2, "00:20Z (02:00 zomer) en 01:20Z (02:00 winter) zijn 2 aparte natte uren");
});

wtest("metar: obsTime (echt meetmoment) heeft voorrang op vooruit-afgeronde reportTime", async () => {
  const obsSec = Math.floor(Date.parse("2026-12-28T07:50:00Z") / 1000);
  const reports = [
    { obsTime: obsSec, reportTime: "2026-12-28T08:00:00.000Z", wxString: "-DZ", temp: 10, dewp: 8, rawOb: "METAR EBBR 280750Z -DZ" },
    { obsTime: "2026-12-28T08:20:00+01:00", reportTime: "2026-12-28T08:00:00.000Z", wxString: "-DZ", temp: 10, dewp: 8, rawOb: "METAR EBBR 280720Z -DZ" },
  ];
  setup(async () => json(reports));
  const d = await (await call("/api/metar?lat=50.934&lon=4.372")).json();
  assert.equal(d.latest.time_utc, "2026-12-28T07:50:00.000Z");
  assert.equal(d.latest.local_hour, "2026-12-28T08:00");
  assert.equal(d.recent_wx[1].time_utc, "2026-12-28T07:20:00.000Z");
});

wtest("metar: hagel (GR/-GR/+GR/TSGR/+TSGR/SHGR) en UP worden naar WMO 96/99/61 vertaald en meegeteld", async () => {
  const reports = [
    { obsTime: "2026-12-28T10:50:00Z", wxString: "+GR", temp: 8, dewp: 6, rawOb: "METAR EBBR 281050Z +GR" },
    { obsTime: "2026-12-28T10:20:00Z", wxString: "+TSGR", temp: 8, dewp: 6, rawOb: "METAR EBBR 281020Z +TSGR" },
    { obsTime: "2026-12-28T09:50:00Z", wxString: "TSGR", temp: 8, dewp: 6, rawOb: "METAR EBBR 280950Z TSGR" },
    { obsTime: "2026-12-28T09:35:00Z", wxString: "SHGR", temp: 8, dewp: 6, rawOb: "METAR EBBR 280935Z SHGR" },
    { obsTime: "2026-12-28T09:20:00Z", wxString: "-GR", temp: 8, dewp: 6, rawOb: "METAR EBBR 280920Z -GR" },
    { obsTime: "2026-12-28T09:05:00Z", wxString: "GR", temp: 8, dewp: 6, rawOb: "METAR EBBR 280905Z GR" },
    { obsTime: "2026-12-28T08:50:00Z", wxString: "UP", temp: 8, dewp: 6, rawOb: "METAR EBBR 280850Z UP" },
    { obsTime: "2026-12-28T08:20:00Z", wxString: "VCGR", temp: 8, dewp: 6, rawOb: "METAR EBBR 280820Z VCGR" },
  ];
  setup(async () => json(reports));
  const d = await (await call("/api/metar?lat=50.934&lon=4.372")).json();
  assert.equal(d.latest.wmo_code, 99, "+GR -> WMO 99");
  assert.equal(d.latest.has_precip, true);
  assert.equal(d.recent_wx[1].wmo_code, 99, "+TSGR -> WMO 99");
  assert.equal(d.recent_wx[2].wmo_code, 96, "TSGR -> WMO 96");
  assert.equal(d.recent_wx[3].wmo_code, 96, "SHGR -> WMO 96");
  assert.equal(d.recent_wx[4].wmo_code, 96, "-GR -> WMO 96");
  assert.equal(d.recent_wx[5].wmo_code, 96, "GR -> WMO 96");
  assert.equal(d.wet_reports_3h, 7, "7 natte meldingen (+GR, +TSGR, TSGR, SHGR, -GR, GR, UP), VCGR niet meegeteld");
  assert.equal(d.wet_hours_3h, 3, "3 aparte uren (08u, 09u, 10u)");
  // Controleer UP en VCGR ook rechtstreeks als latest (recent_wx wordt op 6 afgekapt)
  setup(async () => json([
    { obsTime: "2026-12-28T08:50:00Z", wxString: "UP", temp: 8, dewp: 6, rawOb: "METAR EBBR 280850Z UP" },
    { obsTime: "2026-12-28T08:20:00Z", wxString: "VCGR", temp: 8, dewp: 6, rawOb: "METAR EBBR 280820Z VCGR" },
  ]));
  const d2 = await (await call("/api/metar?lat=50.934&lon=4.372")).json();
  assert.equal(d2.latest.wmo_code, 61, "UP -> WMO 61");
  assert.equal(d2.recent_wx[1].wmo_code, null, "VCGR (in de omgeving) wordt genegeerd");
  assert.equal(d2.wet_reports_3h, 1);
  assert.equal(d2.wet_hours_3h, 1);
});

wtest("metar: cache per ICAO-code, distance_km per aanvrager", async () => {
  const { calls, cache, ctx, flush } = setup(async () => json([
    { reportTime: "2026-12-26T10:20:00.000Z", wxString: "-DZ", temp: 9, dewp: 8, rawOb: "METAR EBBR" },
  ]));
  const a = await (await call("/api/metar?lat=50.934&lon=4.372", { ctx })).json();
  await flush();
  const rb = await call("/api/metar?lat=50.85&lon=4.40", { ctx });
  const b = await rb.json();
  assert.equal(calls.length, 1);
  assert.deepEqual([...cache.store.keys()], [`${ORIGIN}/api/metar?icao=EBBR`]);
  assert.notEqual(a.distance_km, b.distance_km);
  assert.equal(b.icao, "EBBR");
});

wtest("metar: upstream-fout geeft lege latest en wordt niet gecachet", async () => {
  for (const handler of [async () => json({}, 503), async () => { throw new Error("offline"); }]) {
    const { cache, ctx, flush } = setup(handler);
    const d = await (await call("/api/metar?lat=50.934&lon=4.372", { ctx })).json();
    assert.equal(d.in_zone, true);
    assert.equal(d.latest, null);
    await flush();
    assert.equal(cache.store.size, 0);
  }
});

// ---------------------------------------------------------------------------
// /api/pois
// ---------------------------------------------------------------------------

wtest("pois: radius wordt begrensd (500..4000) en afgerond op 500 m in de cachesleutel", async () => {
  const cases = [["", 2500], ["radius=100", 500], ["radius=99999", 4000], ["radius=1740", 1500],
    ["radius=1760", 2000], ["radius=abc", 2500]];
  for (const [q, expected] of cases) {
    const { cache, ctx, flush } = setup(async () => json({ elements: [] }));
    await call(`/api/pois?lat=50.93456&lon=4.37234&${q}`, { ctx });
    await flush();
    assert.deepEqual([...cache.store.keys()], [`${ORIGIN}/api/pois?v=2&lat=50.935&lon=4.372&radius=${expected}`], q);
  }
});

wtest("pois: classificatie, centercoördinaten, deduplicatie en inkorten", async () => {
  const elements = [
    { lat: 50.1, lon: 4.1, tags: { amenity: "cafe", name: "  Café A  ", opening_hours: "Mo-Su 08:00-18:00" } },
    { lat: 50.1, lon: 4.1, tags: { amenity: "cafe", name: "café a" } },
    { center: { lat: 50.2, lon: 4.2 }, tags: { shop: "bakery", name: "B".repeat(100) } },
    { lat: 50.3, lon: 4.3, tags: { amenity: "drinking_water" } },
    { lat: 50.4, lon: 4.4, tags: { amenity: "water_point", shop: "bakery" } },
    { lat: 50.5, lon: 4.5, tags: { amenity: "restaurant" } },
    { tags: { amenity: "cafe" } },
    { lat: "50", lon: 4, tags: { amenity: "cafe" } },
    { lat: 50.6, lon: 4.6 },
  ];
  setup(async () => json({ elements }));
  const { pois } = await (await call("/api/pois?lat=50&lon=4")).json();
  assert.deepEqual(pois.map((p) => p.kind), ["cafe", "bakery", "water", "water"]);
  assert.equal(pois[0].name, "Café A");
  assert.equal(pois[0].hours, "Mo-Su 08:00-18:00");
  assert.equal(pois[1].name.length, 80);
  assert.deepEqual([pois[1].lat, pois[1].lon], [50.2, 4.2]);
  assert.equal(pois[2].name, "");
  assert.equal("hours" in pois[2], false);
});

wtest("pois: valt terug op volgende Overpass-mirror", async () => {
  let n = 0;
  const { calls } = setup(async () => {
    n++;
    if (n === 1) throw new Error("timeout");
    if (n === 2) return json({}, 429);
    return json({ elements: [{ lat: 50, lon: 4, tags: { amenity: "cafe" } }] });
  });
  const { pois } = await (await call("/api/pois?lat=50&lon=4")).json();
  assert.equal(pois.length, 1);
  assert.equal(calls.length, 3);
  assert.equal(new Set(calls.map((c) => new URL(c.url).hostname)).size, 3);
  assert.equal(calls[0].init.method, "POST");
  assert.match(decodeURIComponent(calls[0].init.body), /\[bbox:/);
});

wtest("pois: alle mirrors falen of ongeldige JSON geeft lege lijst zonder caching", async () => {
  for (const handler of [async () => { throw new Error("offline"); }, async () => json({ nope: true })]) {
    const { cache, ctx, flush } = setup(handler);
    const r = await call("/api/pois?lat=50&lon=4", { ctx });
    const d = await r.json();
    assert.deepEqual(d.pois, []);
    assert.ok(d.error);
    await flush();
    assert.equal(cache.store.size, 0);
  }
});

wtest("pois: dezelfde sleutel geeft ook zonder cache dezelfde Overpass-rechthoek", async () => {
  const lookup = async (lat, lon) => {
    const { cache, calls, ctx, flush } = setup(async () => json({ elements: [] }));
    await call(`/api/pois?lat=${lat}&lon=${lon}&radius=2500`, { ctx });
    await flush();
    return { key: [...cache.store.keys()][0], query: calls[0].init.body };
  };
  const first = await lookup(50.93456, 4.37234);
  assert.equal(first.key, ORIGIN + "/api/pois?v=2&lat=50.935&lon=4.372&radius=2500");
  assert.deepEqual(first, await lookup(50.93542, 4.37162));
  assert.deepEqual(first, await lookup(50.935, 4.372));
});

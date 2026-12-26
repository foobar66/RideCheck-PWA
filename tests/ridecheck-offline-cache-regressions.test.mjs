import test from "node:test";
import assert from "node:assert/strict";
import { loadAppRuntime, NOW, makePayload } from "./_ridecheck-runtime-regression.mjs";

test("offline: brusselsNow levert een vergelijkbaar lokaal ISO-uur, ook bij middernacht en andere tijdzone", () => {
  const app = loadAppRuntime({now: Date.parse("2026-06-15T22:00:00Z")});
  assert.equal(app.run('brusselsNow("Europe/Brussels").nowHourIso'),"2026-06-16T00:00");
  assert.equal(app.run('brusselsNow("America/New_York").nowHourIso'),"2026-06-15T18:00");
  assert.equal(app.run('brusselsNow("Asia/Tokyo").nowHourIso'),"2026-06-16T07:00");
});

async function offline({time="2026-06-15T10:00", age=3600000, tz="Europe/Brussels", key="50.9340,4.3720|Grimbergen"}={}) {
  const payload = makePayload({tz});
  const loc = payload.locations.grimbergen;
  loc.slots = [{...loc.slots[0],time}];
  const app=loadAppRuntime({stored:{ridecheck_payload_cache_v2:JSON.stringify({key,savedAt:NOW-age,payload})}});
  // Test loadData/de cache zelf; de complexe UI-render is niet het onderwerp.
  app.run('getEngine = async()=>{throw new Error("offline")}; render = ()=>{}; updateStaticHeader = ()=>{};');
  await app.run('loadData({force:true})');
  return app;
}
test("offline: geldige cache wordt geladen en de gebruiker krijgt een offlinewaarschuwing", async () => {
  const a=await offline();
  assert.equal(a.run("appData?.locations.grimbergen.slots[0].time"),"2026-06-15T10:00");
  assert.match(a.element("app").children.map(c=>c.textContent).join(" "),/Offline/);
  assert.equal(a.element("refreshBtn").disabled,false);
});
for (const [label,opts] of [
  ["verstreken uren",{time:"2026-06-15T08:00"}],
  ["ouder dan 24 uur",{age:24*3600000+1}],
  ["andere locatie",{key:"51.0000,4.0000|Andere"}],
  ["reeds verstreken in Tokyo maar toekomstig in Brussel",{tz:"Asia/Tokyo",time:"2026-06-15T10:00"}],
]) {
  test("offline: cache weigeren bij "+label, async ()=>{
    const a=await offline(opts);
    assert.equal(a.run("appData"),null);
    assert.match(a.element("app").innerHTML,/Kon RideCheck-gegevens niet laden/);
  });
}
test("offline: toekomstig uur in New York wordt niet met Belgische klok geweigerd",async()=>{
  const a=await offline({tz:"America/New_York",time:"2026-06-15T07:00"});
  assert.ok(a.run("appData"));
});

test("opstarten haalt verse weerdata op als de recente cache ongeldig is", async () => {
  const cacheKey = "ridecheck_payload_cache_v2";
  const valid = makePayload();
  const invalid = structuredClone(valid);
  invalid.locations.grimbergen.slots[0].time += ":00";
  const app = loadAppRuntime({ stored: {
    [cacheKey]: JSON.stringify({ key: "50.9340,4.3720|Grimbergen", savedAt: NOW, payload: invalid })
  } });
  app.set("getEngine", async () => ({ buildRideCheckPayload: async () => valid }));
  app.run("render = () => {}; updateStaticHeader = () => {};");

  assert.equal(await app.run("loadData()"), true);
  assert.deepEqual(JSON.parse(app.store.get(cacheKey)).payload, JSON.parse(JSON.stringify(valid)));
});

test("ongeldige verse data laat de geldige offlinevoorspelling intact", async () => {
  const cacheKey = "ridecheck_payload_cache_v2";
  const valid = makePayload();
  const invalid = structuredClone(valid);
  invalid.locations.grimbergen.slots[0].time += ":00";
  const cached = JSON.stringify({ key: "50.9340,4.3720|Grimbergen", savedAt: NOW - 3600000, payload: valid });
  const app = loadAppRuntime({ stored: { [cacheKey]: cached } });
  app.set("getEngine", async () => ({ buildRideCheckPayload: async () => invalid }));
  app.run("render = () => {}; updateStaticHeader = () => {};");

  assert.equal(await app.run("loadData()"), false);
  assert.equal(app.store.get(cacheKey), cached);
  assert.match(app.element("app").children.map(c => c.textContent).join(" "), /Offline/);
});

test("offline: start verwijdert ongeldige of verlopen weerdata, ook voor een andere plaats", () => {
  for (const savedAt of [NOW - 86400001, NOW + 1000, null]) {
    const raw = JSON.stringify({ key: "Andere", savedAt, payload: {} });
    const app = loadAppRuntime({ stored: { ridecheck_payload_cache_v2: raw } });
    assert.equal(app.store.has("ridecheck_payload_cache_v2"), false);
  }
});

test("privé: haalt /data/ridecheck.json zonder cachebuster op, bewaart cache en herstelt offline", async () => {
  const valid = makePayload();
  const seenUrls = [];
  let online = true;
  const app = loadAppRuntime({ privateHost: true });
  app.set("fetch", async (url) => {
    seenUrls.push(String(url));
    if (!online) throw new Error("offline");
    return { ok: true, status: 200, text: async () => JSON.stringify(valid) };
  });
  app.run("render = () => {}; updateStaticHeader = () => {};");

  assert.equal(await app.run("loadData()"), true);
  assert.deepEqual(seenUrls, ["/data/ridecheck.json"]);
  assert.equal(app.store.has("ridecheck_payload_cache_v2"), true);

  // Nieuwe sessie offline op privé-host gebruikt opgeslagen voorspelling.
  online = false;
  const offlineApp = loadAppRuntime({
    privateHost: true,
    stored: { ridecheck_payload_cache_v2: app.store.get("ridecheck_payload_cache_v2") }
  });
  offlineApp.run("render = () => {}; updateStaticHeader = () => {};");
  assert.equal(await offlineApp.run("loadData()"), false);
  assert.ok(offlineApp.run("appData"));
  assert.equal(offlineApp.run("isOfflineFallback"), true);
});

test("offline: app-versie-update (v234 -> v235) weigert geen geldige opgeslagen voorspelling", async () => {
  const valid = makePayload();
  const app = loadAppRuntime({
    stored: {
      ridecheck_payload_cache_v2: JSON.stringify({
        key: "50.9340,4.3720|Grimbergen",
        version: "v234",
        schemaVersion: 1,
        savedAt: NOW - 3 * 60 * 1000,
        payload: valid
      })
    }
  });
  app.run('document.querySelector = sel => sel === ".brand-version" ? { textContent: "v235" } : null;');
  app.run('getEngine = async () => { throw new Error("offline"); }; render = () => {}; updateStaticHeader = () => {};');
  await app.run("loadData({ force: true })");
  assert.ok(app.run("appData"));
  assert.equal(app.run("isOfflineFallback"), true);
});

test("validatie & rollback: ontbrekende weather/mud of renderfout overschrijft goede cache niet", async () => {
  const cacheKey = "ridecheck_payload_cache_v2";
  const valid = makePayload();
  const cached = JSON.stringify({ key: "50.9340,4.3720|Grimbergen", schemaVersion: 1, savedAt: NOW - 600000, payload: valid });

  const missingMud = structuredClone(valid);
  delete missingMud.locations.grimbergen.slots[0].mud;
  const app1 = loadAppRuntime({ stored: { [cacheKey]: cached } });
  app1.set("getEngine", async () => ({ buildRideCheckPayload: async () => missingMud }));
  app1.run("render = () => {}; updateStaticHeader = () => {};");
  assert.equal(await app1.run("loadData({ force: true })"), false);
  assert.equal(app1.store.get(cacheKey), cached);

  // Als render() toch een fout gooit, wordt de cache niet overschreven en valt de app terug op de goede kopie.
  const app2 = loadAppRuntime({ stored: { [cacheKey]: cached } });
  let renderCalls = 0;
  app2.set("getEngine", async () => ({ buildRideCheckPayload: async () => valid }));
  app2.set("render", () => {
    renderCalls++;
    if (renderCalls === 1) throw new Error("render-crash");
  });
  app2.run("updateStaticHeader = () => {};");
  assert.equal(await app2.run("loadData({ force: true })"), false);
  assert.equal(app2.store.get(cacheKey), cached);
  assert.ok(app2.run("appData"));
  assert.equal(app2.run("isOfflineFallback"), true);
});

test("offline: alleen avondslots zonder bruikbaar vertrekuur (07-17u) worden geweigerd", async () => {
  const a = await offline({ time: "2026-06-15T19:00" });
  assert.equal(a.run("appData"), null);
  assert.match(a.element("app").innerHTML, /Kon RideCheck-gegevens niet laden/);
});

test("cachehit behoudt oorspronkelijke savedAt als lastLoadedAt", async () => {
  const valid = makePayload();
  const savedAt = NOW - 14 * 60 * 1000;
  const app = loadAppRuntime({
    stored: {
      ridecheck_payload_cache_v2: JSON.stringify({
        key: "50.9340,4.3720|Grimbergen",
        schemaVersion: 1,
        savedAt,
        payload: valid
      })
    }
  });
  app.run("render = () => {}; updateStaticHeader = () => {};");
  assert.equal(await app.run("loadData()"), true);
  assert.equal(app.run("lastLoadedAt"), savedAt);
});

test("offline-banner blijft zichtbaar na een echte herrender", async () => {
  const valid = makePayload();
  const app = loadAppRuntime({
    stored: {
      ridecheck_payload_cache_v2: JSON.stringify({
        key: "50.9340,4.3720|Grimbergen",
        schemaVersion: 1,
        savedAt: NOW - 10 * 60 * 1000,
        payload: valid
      })
    }
  });
  app.run('getEngine = async () => { throw new Error("offline"); }; updateStaticHeader = () => {};');
  await app.run("loadData({ force: true })");
  assert.match(app.element("app").innerHTML, /offlineForecastBanner/);
  // Herrenderen (bv. ander vertrekuur of uurwissel) mag de offline-melding niet verwijderen.
  app.run("render();");
  assert.match(app.element("app").innerHTML, /offlineForecastBanner/);
});

test("privé SW-fallback (x-ridecheck-sw-fallback: 1) zet isOfflineFallback, vernieuwt savedAt niet en bewaart generated_at", async () => {
  const oldGen = new Date(NOW - 48 * 3600 * 1000).toISOString();
  const stalePayload = makePayload();
  stalePayload.generated_at = oldGen;
  const app = loadAppRuntime({ privateHost: true });
  app.set("fetch", async () => ({
    ok: true,
    status: 200,
    headers: { get: (k) => (k.toLowerCase() === "x-ridecheck-sw-fallback" ? "1" : null) },
    text: async () => JSON.stringify(stalePayload),
  }));
  app.run("updateStaticHeader = () => {};");
  assert.equal(await app.run("loadData({ fromButton: true })"), true);
  assert.equal(app.run("isOfflineFallback"), true);
  assert.equal(app.run("lastLoadedAt"), Date.parse(oldGen));
  assert.equal(app.store.has("ridecheck_payload_cache_v2"), false);
  assert.match(app.element("app").innerHTML, /offlineForecastBanner/);
  assert.equal(app.element("refreshBtn").textContent, "⚠ Offline");
});

test("open tab die verbinding verliest bij verversing toont blijvende offline-banner", async () => {
  const valid = makePayload();
  const app = loadAppRuntime();
  let failNow = false;
  app.set("getEngine", async () => ({
    buildRideCheckPayload: async () => {
      if (failNow) throw new Error("offline");
      return valid;
    }
  }));
  app.run("updateStaticHeader = () => {};");
  assert.equal(await app.run("loadData({ force: true })"), true);
  assert.equal(app.run("isOfflineFallback"), false);

  failNow = true;
  assert.equal(await app.run("loadData({ force: true })"), false);
  assert.equal(app.run("isOfflineFallback"), true);
  assert.match(app.element("app").innerHTML, /offlineForecastBanner/);
});

test("privé /api/ridecheck voor andere locatie breekt stilvallende body af en valt terug op localStorage", async () => {
  const valid = makePayload();
  valid.locations.grimbergen.name = "Gent";
  const customLoc = { name: "Gent", lat: 51.0543, lon: 3.7174 };
  const cacheKey = `${Number(customLoc.lat).toFixed(4)},${Number(customLoc.lon).toFixed(4)}|${customLoc.name}`;
  const app = loadAppRuntime({
    privateHost: true,
    stored: {
      ridecheck_custom_loc_v1: JSON.stringify(customLoc),
      ridecheck_payload_cache_v2: JSON.stringify({
        key: cacheKey,
        schemaVersion: 1,
        savedAt: NOW - 5 * 60 * 1000,
        payload: valid,
      }),
    },
  });
  let aborted = false;
  app.set("setTimeout", (fn, ms) => setTimeout(fn, ms));
  app.set("clearTimeout", (id) => clearTimeout(id));
  app.run("PRIVATE_FETCH_TIMEOUT_MS = 25; updateStaticHeader = () => {};");
  app.set("fetch", async (url, init) => {
    assert.match(String(url), /^\/api\/ridecheck\?/);
    init?.signal?.addEventListener("abort", () => { aborted = true; });
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      text: () => new Promise(() => {}), // blijft na headers stilvallen
    };
  });

  assert.equal(await app.run("loadData({ force: true })"), false);
  assert.equal(aborted, true);
  assert.equal(app.run("isOfflineFallback"), true);
  assert.equal(app.run("appData?.locations?.grimbergen?.name"), "Gent");
  assert.match(app.element("app").innerHTML, /offlineForecastBanner/);
});

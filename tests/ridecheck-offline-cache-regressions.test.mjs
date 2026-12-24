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

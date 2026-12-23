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

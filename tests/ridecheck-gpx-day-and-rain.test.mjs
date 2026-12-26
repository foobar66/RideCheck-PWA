import test from "node:test";
import assert from "node:assert/strict";
import {loadAppRuntime,installPayload,setupGpx} from "./_ridecheck-runtime-regression.mjs";

function openRain(app,loc) {
  // Selecteer 09:00–11:00. Uurneerslag is geaccumuleerd over het voorgaande uur.
  for(const s of loc.slots.slice(0,4)) s.precip_models={knmi:0,arome:0,icon:0,ecmwf:0};
  app.run("openRainModelsModal(appData.locations.grimbergen,0,4,2)");
  return app.element("rainModelsBody").innerHTML;
}
test("regenmodellen: gemarkeerde uren komen overeen met de uren waarmee de ritneerslag berekend wordt",()=>{
  const app=loadAppRuntime(),loc=installPayload(app);
  const html=openRain(app,loc);
  const actual=[...html.matchAll(/<tr class="in-ride-row">\s*<td>(\d\d:\d\d)/g)].map(m=>m[1]);
  const expected=Array.from(app.run("getRideRainSlots(appData.locations.grimbergen,0,2)"),s=>s.time.slice(11,16));
  assert.deepEqual(actual,expected);
});
test("regenmodellen: onbekende consensus wordt niet als 0.0 mm gepresenteerd",()=>{
  const app=loadAppRuntime(),loc=installPayload(app);
  loc.slots[1].precip_mm=null;
  const html=openRain(app,loc);
  const hm=loc.slots[1].time.slice(11,16);
  const rows=[...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m=>m[1]);
  const row=rows.find(r=>r.includes("<td>"+hm));
  assert.ok(row,"Uur ontbreekt in modeltabel");
  assert.ok(!/class="consensus-col[^"]*"[^>]*>0\.0<\/td>/.test(row),"Onbekende consensus wordt als droog getoond");
});
test("GPX dagoverzicht: een dag zonder voldoende breed daglichtvenster krijgt geen positief routeadvies",()=>{
  const app=loadAppRuntime(),loc=setupGpx(app);
  const date="2026-06-16";
  // Een twee uur durende route past ook met de schemermarges niet in één uur daglicht.
  loc.daily_sun[date]={sunrise:"12:00",sunset:"13:00"};
  const day=loc.daily_forecast.find(d=>d.date===date);
  assert.ok(day,"Testdag ontbreekt in fixture");
  day.onroad_score=100; day.ride_score=100;
  app.run("renderGpxModal()");
  const html=app.element("gpxModalBody").innerHTML;
  const section=html.split("Komende dagen voor deze route")[1];
  assert.ok(section,"GPX dagoverzicht ontbreekt");
  const rows=[...section.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m=>m[1]);
  const row=rows.find(r=>r.includes("<strong>Morgen</strong>"));
  assert.ok(row,"Testdag ontbreekt in GPX dagoverzicht");
  assert.ok(!row.includes("👍")&&!row.includes("⭐"),"Dag zonder passend ritvenster krijgt toch een positief routeadvies");
});

import test from "node:test";
import assert from "node:assert/strict";
import { loadAppRuntime, installPayload, setupGpx } from "./_ridecheck-runtime-regression.mjs";

for (const [code,icon,text] of [
  [95,"⛈️","Onweer"], [96,"⛈️","Onweer"], [99,"⛈️","Onweer"],
  [56,"🌧️","Aanvriezende regen"], [57,"🌧️","Aanvriezende regen"],
  [66,"🌧️","Aanvriezende regen"], [67,"🌧️","Aanvriezende regen"]
]) {
  test(`veiligheid: WMO ${code} waarschuwt ook zonder meetbare neerslag`,()=>{
    const app=loadAppRuntime(), loc=installPayload(app);
    loc.slots[1].weather={code,icon,text};
    const checks=app.run("computeRideWindowChecks(appData.locations.grimbergen,0,2)");
    assert.equal(checks.severeCheck?.cls,"err");
    assert.match(checks.severeCheck.text,/Onweer|ijzel/);
    assert.equal(checks.rainTotal,0);
  });
}
test("veiligheid: droog, helder weer geeft geen onweers- of ijzelwaarschuwing",()=>{
  const app=loadAppRuntime();installPayload(app);
  const c=app.run("computeRideWindowChecks(appData.locations.grimbergen,0,2)");
  assert.equal(c.severeCheck,null);
});
test("veiligheid: GPX toont expliciete onweerswaarschuwing bij geselecteerd vertrekmoment",()=>{
  const app=loadAppRuntime(),loc=setupGpx(app);
  loc.slots[0].weather={code:95,icon:"⛈️",text:"Onweer"};
  app.run("renderGpxModal()");
  assert.ok(/Onweer verwacht|niet veilig om te fietsen/i.test(app.element("gpxModalBody").innerHTML), "Expliciete waarschuwing voor onweer ontbreekt");
});
test("veiligheid: ritplanner geeft geen onweer-venster op als onbeperkt aanbevolen rit",()=>{
  const app=loadAppRuntime(),loc=installPayload(app);
  for(const s of loc.slots) s.weather={code:95,icon:"⛈️",text:"Onweer"};
  app.run('plannerType="best"; plannerDur=2; plannerWhen="tomorrow"; renderPlannerModal()');
  const html=app.element("plannerResults").innerHTML;
  const cards=html.match(/<button[^>]*data-plan-idx[^>]*>[\s\S]*?<\/button>/g)||[];
  // Geen gewone ritadviezen bij onweer, tenzij iedere optie expliciet waarschuwt.
  assert.ok(cards.every(card=>/Onweer verwacht|niet veilig om te fietsen|onweer.*(?:vermijd|afgeraden|gevaarlijk)/i.test(card)),
    "Gewone ritadviezen ondanks onweer in alle vensters");
});
test("regen: nul mm is bekend droog, null in het einduur is geen droge voorspelling",()=>{
  const app=loadAppRuntime(),loc=installPayload(app);
  const run=()=>app.run("computeRideWindowChecks(appData.locations.grimbergen,0,2)");
  assert.equal(run().rainComplete,true);
  loc.slots[2].precip_mm=null;
  const checks=run();
  assert.equal(checks.rainComplete,false);
  assert.equal(checks.rainCheck.cls,"warn");
});
test("regen: GPX maakt expliciet duidelijk dat het laatste neerslaguur ontbreekt",()=>{
  const app=loadAppRuntime(),loc=setupGpx(app);
  loc.slots[2].precip_mm=null;
  app.run("renderGpxModal()");
  const html=app.element("gpxModalBody").innerHTML;
  assert.ok(/neerslagvoorspelling onvolledig|neerslaggegevens ontbreken|onvoldoende neerslaggegevens/i.test(html), "Expliciete waarschuwing voor onvolledige neerslag ontbreekt");
  assert.ok(!/Neerslag tijdens rit[^<]*:\s*<strong[^>]*>0\.0 mm<\/strong>/i.test(html), "Onbekende neerslag weergegeven als 0 mm");
});

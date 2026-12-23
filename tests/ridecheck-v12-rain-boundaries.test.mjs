import test from "node:test";
import assert from "node:assert/strict";
import {loadAppRuntime,installPayload,setupGpx} from "./_ridecheck-runtime-regression.mjs";

const todo={todo:"Randgeval in deze versie; verwijder todo na fix"};
test("GPX: een lang tracksegment wordt bij een weer-uurgrens verdeeld",todo,()=>{
  const app=loadAppRuntime(),loc=setupGpx(app);
  // Deze punten vormen een 2-uursrit met één lang segment dat de uurgrens kruist.
  loc.slots[0].precip_mm=0;
  loc.slots[1].precip_mm=0;
  loc.slots[2].precip_mm=3;
  const q=Array.from(app.run("computeGpxWindBreakdown(gpxData,0,appData.locations.grimbergen.slots.slice(0,2),2,getRideRainSlots(appData.locations.grimbergen,0,2)).quarters"),s=>s.rainMmH);
  // Bij de in de code gebruikte aanname van constante rijsnelheid valt de
  // eerste helft in het droge eerste uur en de tweede helft in het natte einduur.
  assert.deepEqual(q,[0,0,3,3]);
});
test("neerslagkop: regen vóór vertrek verandert het icoon van een droge voorspelling niet",todo,()=>{
  const app=loadAppRuntime(),loc=installPayload(app);
  for(let i=0;i<9;i++) loc.slots[i].precip_mm=i===0?5:0;
  app.run("render()");
  const html=app.element("app").innerHTML;
  const label=html.match(/<span>([^<]*Neerslag \(\+[^<]*)<\/span>/)?.[1];
  assert.ok(label,"Kop van neerslaggrafiek ontbreekt");
  assert.ok(!label.includes("🌧️")&&!label.includes("🌦️"),"Regen uit voorafgaand uur wordt als voorspelde regen aangeduid");
});
test("neerslagkop: zes toekomstige uren plus vertrekwaarde zijn geen zeven toekomstige uren",todo,()=>{
  const app=loadAppRuntime();installPayload(app);
  app.run("render()");
  const html=app.element("app").innerHTML;
  const label=html.match(/<span>([^<]*Neerslag \(\+[^<]*)<\/span>/)?.[1];
  assert.ok(label,"Kop van neerslaggrafiek ontbreekt");
  const count=html.match(/class="rain-col(?: in-ride)?\s*"/g)?.length||0;
  const hours=Number(label.match(/\+(\d+)u/)?.[1]);
  // Als de grafiek het vertrek-label toont, vertegenwoordigt dat een uur uit het verleden.
  const departure=app.run("appData.locations.grimbergen.slots[selectedSlotIdx].time").slice(11,16);
  const first=html.match(/class="rain-col(?: in-ride)?\s*" title="[^"]*?(\d\d:\d\d):/)?.[1];
  assert.equal(hours,count-(first===departure?1:0));
});

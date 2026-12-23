import test from "node:test";
import assert from "node:assert/strict";
import {loadAppRuntime,setupGpx} from "./_ridecheck-runtime-regression.mjs";

const todo={todo:"Open regressie in deze versie; verwijder todo na fix"};
function render(precip){
  const app=loadAppRuntime(),loc=setupGpx(app);
  // Open-Meteo: de waarde bij 10:00 geldt voor het afgelopen uur (09:00–10:00).
  for(let i=0;i<precip.length;i++) loc.slots[i].precip_mm=precip[i];
  app.run("renderGpxModal()");
  const html=app.element("gpxModalBody").innerHTML;
  const total=app.run("getRideRainSlots(appData.locations.grimbergen,0,2).reduce((a,s)=>a+(s?.precip_mm||0),0)");
  return {html,total};
}
test("GPX segmentregen: regen in het laatste rit-uur wordt onderweg gemeld",todo,()=>{
  const {html,total}=render([0,0,3]);
  assert.equal(total,3);
  assert.ok(/Regen onderweg rond km/.test(html),"De segmentanalyse vergeet het laatste regeninterval");
});
test("GPX segmentregen: regen vóór vertrek is geen regen onderweg",todo,()=>{
  const {html,total}=render([5,0,0]);
  assert.equal(total,0);
  assert.ok(!/Regen onderweg rond km/.test(html),"Regen uit het voorafgaande uur wordt als ritregen weergegeven");
});
test("GPX segmentregen: onbekend einduur wordt ook in de routeanalyse gemeld",todo,()=>{
  const {html}=render([0,0,null]);
  assert.ok(/Neerslagvoorspelling onvolledig voor deel van de route/.test(html),"Onbekend einduur ontbreekt in de routewaarschuwingen");
});

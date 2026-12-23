import test from "node:test";
import assert from "node:assert/strict";
import { loadAppRuntime, installPayload } from "./_ridecheck-runtime-regression.mjs";

const todo={};
function setup(hours) {
  const app=loadAppRuntime(), loc=installPayload(app);
  // Startuur bevat oude regen, einduur nieuwe regen: niet verwisselen.
  for(let i=0;i<=hours;i++){
    const mm=i===0?5:i===hours?3:0;
    loc.slots[i].precip_mm=mm;
    loc.slots[i].precip_models={knmi:mm,arome:mm};
  }
  app.set("rideHours",hours);
  app.run("render()");
  const expected=Array.from(app.run("getRideRainSlots(appData.locations.grimbergen,selectedSlotIdx,rideHours)"),s=>s.time.slice(11,16));
  return {app,expected};
}
for(const hours of [2,8]){
  test(`regenintegratie: hoofdgrafiek markeert precies de ${hours} uren van de neerslagberekening`,todo,()=>{
    const {app,expected}=setup(hours);
    const html=app.element("app").innerHTML;
    const displayed=[...html.matchAll(/class="rain-col in-ride" title="[^"]*?(\d\d:\d\d):/g)].map(m=>m[1]);
    assert.deepEqual(displayed,expected);
    assert.equal(app.run("computeRideWindowChecks(appData.locations.grimbergen,selectedSlotIdx,rideHours).rainTotal"),3);
  });
}
for(const hours of [5,6,7,8]){
  test(`regenintegratie: echte klik op modellenvenster toont alle ${hours} rituren`,hours>=6?todo:{},()=>{
    const {app,expected}=setup(hours);
    app.element("rainModelsBtn").dispatch("click");
    const html=app.element("rainModelsBody").innerHTML;
    const highlighted=[...html.matchAll(/<tr class="in-ride-row">\s*<td>(\d\d:\d\d)/g)].map(m=>m[1]);
    assert.deepEqual(highlighted,expected);
  });
}

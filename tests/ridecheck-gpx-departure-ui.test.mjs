import test from "node:test";
import assert from "node:assert/strict";
import {loadAppRuntime,makeElement,setupGpx} from "./_ridecheck-runtime-regression.mjs";

function setup() {
  const app=loadAppRuntime();
  const loc=setupGpx(app);
  const button=makeElement("suggestion");
  button.dataset.gpxDepIdx="3";
  app.element("gpxModalBody").querySelectorAll=sel=>sel==="[data-gpx-dep-idx]"?[button]:[];
  // Real handler binding and render. Use one listener binding per simulated element.
  return {app,loc,button,select:app.element("gpxSlotSelect")};
}
test("GPX: echte klik op vertreksuggestie bewaart index én tijd en rendert zonder ReferenceError",()=>{
  const {app,loc,button}=setup();
  app.run("bindGpxModalEvents()");
  button.dispatch("click");
  assert.equal(app.run("gpxSlotIdx"),3);
  assert.equal(app.run("gpxStartTime"),loc.slots[3].time);
  assert.ok(app.element("gpxModalBody").innerHTML.length>100);
});
test("GPX: echte dropdown-change bewaart vertrekuur",()=>{
  const {app,loc,select}=setup();
  app.run("bindGpxModalEvents()");
  select.value="4"; select.dispatch("change");
  assert.equal(app.run("gpxSlotIdx"),4);
  assert.equal(app.run("gpxStartTime"),loc.slots[4].time);
});
test("GPX: verschuivende voorspelling behoudt het gekozen ISO-uur",()=>{
  const {app,loc}=setup();
  app.run("gpxSlotIdx=4;gpxStartTime=appData.locations.grimbergen.slots[4].time");
  const time=loc.slots[4].time;
  loc.slots=loc.slots.slice(2);
  app.run("renderGpxModal()");
  assert.equal(app.run("gpxStartTime"),time);
  assert.equal(app.run("gpxSlotIdx"),2);
});
test("GPX: verlopen keuze valt terug op eerste beschikbare zichtbare uur",()=>{
  const {app,loc}=setup();
  app.run("gpxSlotIdx=1;gpxStartTime=appData.locations.grimbergen.slots[1].time");
  loc.slots=loc.slots.slice(2);
  const expected=loc.slots[0].time;
  app.run("renderGpxModal()");
  assert.equal(app.run("gpxStartTime"),expected);
});

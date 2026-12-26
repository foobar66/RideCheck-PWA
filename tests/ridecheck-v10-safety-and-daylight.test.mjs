import test from "node:test";
import assert from "node:assert/strict";
import {loadAppRuntime,installPayload,setupGpx} from "./_ridecheck-runtime-regression.mjs";

const todo={};
const warnThunder=/Onweer verwacht|niet veilig om te fietsen|onweer.*(?:afgeraden|gevaarlijk|vermijd)/i;
const warnIce=/Aanvriezende regen|ijzel|gevaarlijk glad/i;
function weather(loc,code,icon,text){
  for(const s of loc.slots) s.weather={code,icon,text};
}
function planner(app){
  app.run('plannerType="best";plannerDur=2;plannerWhen="tomorrow";renderPlannerModal()');
  return app.element("plannerResults").innerHTML;
}
test("veiligheid: ritplanner koppelt onweerwaarschuwing niet aan een uitstekend ritadvies",todo,()=>{
  const app=loadAppRuntime(),loc=installPayload(app);
  weather(loc,95,"⛈️","Onweer");
  const html=planner(app);
  assert.ok(!/Uitstekend voor een (?:offroad\/gravelrit|wegrit)/i.test(html),
    "Tegenstrijdig uitstekend advies bij onweer");
});
test("veiligheid: ritplanner waarschuwt ook expliciet voor aanvriezende regen",todo,()=>{
  const app=loadAppRuntime(),loc=installPayload(app);
  weather(loc,66,"🌧️","Aanvriezende regen");
  const html=planner(app);
  const cards=html.match(/<button[^>]*data-plan-idx[^>]*>[\s\S]*?<\/button>/g)||[];
  // Geen aanbevolen vensters is toegestaan; indien wel getoond, waarschuw per venster.
  assert.ok(cards.every(card=>warnIce.test(card)),"Gevaarlijke ritopties zonder ijzelwaarschuwing");
});
for(const [code,icon,label,warning] of [[95,"⛈️","Onweer",warnThunder],[66,"🌧️","Aanvriezende regen",warnIce]]){
  test(`veiligheid: iedere getoonde GPX vertreksuggestie waarschuwt voor ${label}`,todo,()=>{
    const app=loadAppRuntime(),loc=setupGpx(app);
    weather(loc,code,icon,label);
    app.run("renderGpxModal()");
    const html=app.element("gpxModalBody").innerHTML;
    const cards=html.match(/<button[^>]*data-gpx-dep-idx[^>]*>[\s\S]*?<\/button>/g)||[];
    assert.ok(cards.every(card=>warning.test(card)),"GPX vertreksuggestie mist individuele waarschuwing");
  });
}
test("weergrenzen: ontbrekend daglicht geeft geen groene bevestiging op hoofdscherm",todo,()=>{
  const app=loadAppRuntime(),loc=installPayload(app);
  loc.daily_sun[loc.slots[0].time.slice(0,10)]={sunrise:null,sunset:null};
  app.run("render()");
  const html=app.element("app").innerHTML;
  assert.ok(/Daglichtgegevens ontbreken/.test(html),"Daglichtwaarschuwing ontbreekt");
  assert.ok(!/Binnen jouw weergrenzen/.test(html),"Onbekend daglicht geaccepteerd als gunstig");
  assert.ok(/Onvoldoende gegevens om je weergrenzen te beoordelen/.test(html),"Waarschuwing ontbrekende gegevens ontbreekt");
});

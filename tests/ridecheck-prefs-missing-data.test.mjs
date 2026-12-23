import test from "node:test";
import assert from "node:assert/strict";
import {loadAppRuntime,installPayload} from "./_ridecheck-runtime-regression.mjs";

const good={rainMm:0,hasDrizzle:false,feelsC:10,bft:2,mudScore:10,daylightOk:true};
function evaluate(app,ctx) {
  app.ctx.__prefsInput=ctx;
  return app.run("evaluateWeatherPrefs(__prefsInput)");
}
for(const [field,bad,reason] of [
  ["rainMm",null,"regen"], ["rainMm",NaN,"regen"],
  ["feelsC",null,"gevoelstemp"], ["feelsC",Infinity,"gevoelstemp"],
  ["bft",undefined,"wind"], ["mudScore",NaN,"modder"], ["daylightOk",undefined,"daglicht"]
]){
  test(`weergrenzen: onbekende ${field} (${String(bad)}) geeft onvoldoende gegevens`,()=>{
    const app=loadAppRuntime();
    const res=evaluate(app,{...good,[field]:bad});
    assert.equal(res.ok,false);assert.equal(res.insufficient,true);
    assert.ok(res.missing.includes(reason));
  });
}
test("weergrenzen: bekende overschrijding blijft zichtbaar als een ander veld ontbreekt",()=>{
  const app=loadAppRuntime();
  const res=evaluate(app,{...good,rainMm:2,feelsC:null});
  assert.equal(res.ok,false);assert.equal(res.insufficient,false);
  assert.match(res.reasons.join(" "),/regen/);
  assert.ok(res.missing.includes("gevoelstemp"));
});
test("weergrenzen: hardcore zonder beperkingen accepteert onbekende gegevens",()=>{
  const app=loadAppRuntime();
  app.run("saveWeatherPrefs(PREFS_PRESETS.hardcore)");
  const res=evaluate(app,{});
  assert.equal(res.ok,true);assert.equal(res.insufficient,false);
});
test("weergrenzen: hoofdscherm geeft geen groene bevestiging bij ontbrekend neerslaguur",()=>{
  const app=loadAppRuntime(),loc=installPayload(app);
  loc.slots[2].precip_mm=null;
  app.run("render()");
  const html=app.element("app").innerHTML;
  assert.ok(!/Binnen jouw weergrenzen/.test(html), "Groene bevestiging bij onvolledige neerslag");
  assert.ok(/Onvoldoende gegevens om je weergrenzen te beoordelen/.test(html), "Waarschuwing over ontbrekende gegevens ontbreekt");
});

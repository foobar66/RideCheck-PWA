import test from "node:test";
import assert from "node:assert/strict";
import {loadEngine,slots,sun} from "./engine.mjs";
import {loadAppRuntime,installPayload,setupGpx} from "./_ridecheck-runtime-regression.mjs";

const todo={};
for(const [code,icon,text,cap] of [[95,"⛈️","Onweer",25],[66,"🌧️","Aanvriezende regen",35]]){
  test(`engine: ${text} begrenst onroad én offroad, ook zonder neerslag`,()=>{
    const e=loadEngine();
    const ss=slots(4,{weather:{code,icon,text}});
    const off=e.computeWindowOffroadScore(ss,0,2,sun,"06:00","20:00");
    const on=e.computeWindowOnroadScore(ss,0,2,sun,"06:00","20:00",new Map());
    assert.equal(off,cap);
    assert.equal(on,cap);
  });
  test(`GPX: rugwind mag absoluut scoreplafond bij ${text} niet verhogen`,todo,()=>{
    const app=loadAppRuntime(),loc=setupGpx(app);
    for(const s of loc.slots){
      s.weather={code,icon,text};
      s.wind.from_deg=180; s.wind.speed_kmh=30; s.wind.gusts_kmh=30;
      // Niet afhankelijk van vooraf berekende scores uit het oorspronkelijk droge fixture.
      s.offroad_scores=null;s.onroad_scores=null;
    }
    app.run("renderGpxModal()");
    const html=app.element("gpxModalBody").innerHTML;
    const cards=html.match(/<button[^>]*data-gpx-dep-idx[^>]*>[\s\S]*?<\/button>/g)||[];
    // Geen suggestie bij gevaarlijk weer is ook toegestaan.
    for(const card of cards){
      const score=card.match(/(\d+)\/100/);
      assert.ok(score,"Routescore ontbreekt in de suggestie");
      assert.ok(Number(score[1])<=cap,`Routescore ${score[1]} overschrijdt plafond ${cap}`);
    }
  });
}
for(const mode of ["onroad","offroad"]){
  test(`scoreuitleg: lokale onweersaftrek bij ${mode} wordt niet als backendcorrectie getoond`,todo,()=>{
    const app=loadAppRuntime(),loc=installPayload(app);
    for(const s of loc.slots.slice(0,2)){
      s.weather={code:95,icon:"⛈️",text:"Onweer"};
      s.offroad_scores=null;s.onroad_scores=null;
    }
    app.run(`openScoreInfoModal("${mode}",appData.locations.grimbergen,0,2)`);
    const html=app.element("scoreInfoBody").innerHTML;
    assert.ok(!/Backend-afstemming/.test(html),"Er is geen backendscore; de werkelijke aftrek is onweer");
    assert.ok(/onweer/i.test(html),"Expliciete uitleg over de weersgebonden aftrek ontbreekt");
  });
}
test("engine: WMO 82 (Hevige buien) gebruikt regenicoon en triggert geen onweerplafond van 25",()=>{
  const e=loadEngine();
  assert.equal(e.wmoInfo(82).icon,"🌧️");
  const ss=slots(4,{weather:{code:82,icon:"⛈️",text:"Hevige buien"}});
  assert.ok(e.computeWindowOffroadScore(ss,0,2,sun,"06:00","20:00")>25);
  assert.ok(e.computeWindowOnroadScore(ss,0,2,sun,"06:00","20:00",new Map())>25);
});

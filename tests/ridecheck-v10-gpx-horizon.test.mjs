import test from "node:test";
import assert from "node:assert/strict";
import {loadAppRuntime,setupGpx} from "./_ridecheck-runtime-regression.mjs";

const todo={};
function renderDay(app,date){
  app.ctx.__day=date;
  const label=app.run('formatTimeLabel(__day+"T12:00").dayLbl');
  app.run("renderGpxModal()");
  const section=app.element("gpxModalBody").innerHTML.split("Komende dagen voor deze route")[1];
  assert.ok(section,"GPX dagoverzicht ontbreekt");
  const rows=[...section.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m=>m[1]);
  const row=rows.find(r=>r.includes("<strong>"+label+"</strong>"));
  assert.ok(row,`GPX dagoverzicht mist ${label}`);
  return row;
}
test("GPX horizon: gedeeltelijk gescande vierde dag kan later nog een ritvenster hebben",todo,()=>{
  const app=loadAppRuntime(),loc=setupGpx(app);
  const date=loc.slots[72].time.slice(0,10);
  // Het 72-uurs scanvenster stopt om 09:00; vanaf 10:00 is er voldoende daglicht.
  loc.daily_sun[date]={sunrise:"10:00",sunset:"21:00"};
  const row=renderDay(app,date);
  assert.ok(/\d+\/100/.test(row),"Dag met een passend later vertrekvenster krijgt ten onrechte geen routescore");
});
test("GPX horizon: vijfde dag zonder passend daglichtvenster heeft geen positief routeadvies",todo,()=>{
  const app=loadAppRuntime(),loc=setupGpx(app);
  const day=loc.daily_forecast[4];
  loc.daily_sun[day.date]={sunrise:"12:00",sunset:"13:00"};
  day.onroad_score=100;day.ride_score=100;
  const row=renderDay(app,day.date);
  assert.ok(!row.includes("👍")&&!row.includes("⭐"),"Dagscore mag de onhaalbare GPX-route niet als geschikt voorstellen");
});

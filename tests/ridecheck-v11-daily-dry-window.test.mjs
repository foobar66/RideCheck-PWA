import test from "node:test";
import assert from "node:assert/strict";
import {loadEngine} from "./engine.mjs";
import {loadAppRuntime,installPayload,NOW} from "./_ridecheck-runtime-regression.mjs";

test("dagoverzicht: droog venster wordt berekend vanaf het weergegeven beste vertrekuur",
  {todo:"Open regressie in deze versie; verwijder todo na fix"},()=>{
  // Werkelijke payloadbouw met regen vanaf 12:00–13:00; nadien veel wind.
  const time=Array.from({length:312},(_,i)=>
    new Date(Date.parse("2026-06-08T00:00Z")+i*3600000).toISOString().slice(0,16));
  const fill=v=>time.map(()=>v);
  const dates=Array.from({length:13},(_,i)=>"2026-06-"+String(8+i).padStart(2,"0"));
  const late=t=>t.startsWith("2026-06-15")&&t.slice(11,16)>="12:00";
  const raw={timezone:"Europe/Brussels",hourly:{
    time,temperature_2m:fill(18),apparent_temperature:fill(17),relative_humidity_2m:fill(60),
    precipitation:time.map(t=>t==="2026-06-15T13:00"?2:0),
    weather_code:time.map(t=>t==="2026-06-15T13:00"?61:2),
    wind_speed_10m:time.map(t=>late(t)?50:10),wind_gusts_10m:time.map(t=>late(t)?60:20),
    wind_direction_10m:fill(270),uv_index:fill(2),shortwave_radiation:fill(300),
    visibility:fill(10000),et0_fao_evapotranspiration:fill(0),
    soil_moisture_0_to_1cm:fill(.18),soil_moisture_1_to_3cm:fill(.18),soil_moisture_3_to_9cm:fill(.18)
  },daily:{
    time:dates,sunrise:dates.map(d=>d+"T06:00"),sunset:dates.map(d=>d+"T21:00"),
    temperature_2m_min:dates.map(()=>10),temperature_2m_max:dates.map(()=>20),wind_speed_10m_max:dates.map(()=>60)
  }};
  const e=loadEngine();
  const pos={id:"grimbergen",name:"Grimbergen",lat:50.934,lon:4.372,soilFactor:1,soilType:"zandleem"};
  const loc=e.buildLocationPayload(pos,raw,e.getNowPartsForTimeZone(raw.timezone,new Date(NOW)),null,null,null,[]);
  const app=loadAppRuntime();
  installPayload(app,{generated_at:new Date(NOW).toISOString(),timezone:raw.timezone,default_location:"grimbergen",
    location_order:["grimbergen"],locations:{grimbergen:loc},garmin_routes:[]});
  app.run("render()");
  const today=app.element("app").innerHTML.match(/<button[^>]*class="day-card[^>]*>[\s\S]*?<\/button>/g)?.[0];
  assert.ok(today,"Dagkaart ontbreekt");
  const departure=today.match(/Best: (\d\d:\d\d)/)?.[1];
  assert.ok(departure,"Vertrekuur ontbreekt");
  const idx=loc.slots.findIndex(s=>s.time==="2026-06-15T"+departure);
  assert.ok(idx>=0,"Vertrekuur ontbreekt in forecast");
  let expected=0;
  for(let i=idx+1; i<Math.min(loc.slots.length,idx+13);i++){
    const s=loc.slots[i];
    if(!s.time.startsWith("2026-06-15")||s.time.slice(11,16)>"21:00"||!Number.isFinite(s.precip_mm)||s.precip_mm>=.05) break;
    expected++;
  }
  const displayed=today.match(/(\d+)u droog/)?.[1];
  if(displayed!==undefined) assert.equal(Number(displayed),expected,
    `Droog venster vanaf ${departure} moet ${expected} uur zijn`);
});

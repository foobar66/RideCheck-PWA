import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRideCheckPayload, geocodeLocations } from '../public/engine.js';
const now = '2026-06-15T12:00';
function forecast() {
  const time = Array.from({length:312},(_,i)=>new Date(Date.parse('2026-06-08T00:00Z')+i*3600000).toISOString().slice(0,16));
  const fill = value => time.map(()=>value);
  const days = Array.from({length:13},(_,i)=>`2026-06-${String(8+i).padStart(2,'0')}`);
  return { timezone:'Europe/Brussels',hourly:{time,temperature_2m:fill(18),apparent_temperature:fill(18),relative_humidity_2m:fill(60),
    precipitation:fill(0),weather_code:fill(2),wind_speed_10m:fill(10),wind_gusts_10m:fill(20),wind_direction_10m:fill(270),
    shortwave_radiation:fill(300),visibility:fill(10000),et0_fao_evapotranspiration:fill(0),
    soil_moisture_0_to_1cm:fill(0.18),soil_moisture_1_to_3cm:fill(0.18),soil_moisture_3_to_9cm:fill(0.18)},
    daily:{time:days,sunrise:days.map(d=>d+'T06:00'),sunset:days.map(d=>d+'T21:00'),temperature_2m_min:days.map(()=>10),temperature_2m_max:days.map(()=>20)}};
}
function setup(t,{kmi=false,radar=false,aq=null,codes=[2,2,2,2],rain=[0,0.2,0.4,10]}={}) {
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-06-15T10:00:00Z')});
  const raw=forecast(),snapshot=structuredClone(raw),requests=[];
  const models=['knmi_seamless','meteofrance_seamless','icon_eu','ecmwf_ifs025'];
  const extra={hourly:{time:[now]}};
  models.forEach((m,i)=>{extra.hourly[`precipitation_${m}`]=[rain[i]];extra.hourly[`weather_code_${m}`]=[codes[i]];});
  t.mock.method(globalThis,'fetch',async input=>{
    const u=new URL(input,'https://ridecheck.test');requests.push(u);
    let body;
    if(u.searchParams.has('models')) body=extra;
    else if(u.hostname==='air-quality-api.open-meteo.com') body=aq;
    else if(u.pathname==='/api/kmi-obs') body=kmi?{in_zone:true,station:'Ukkel',hours:[{time:now,precip_mm:1,humidity_pct:95}]}:null;
    else if(u.pathname==='/api/buienradar') body=radar?{lines:['141|12:00']}:null;
    else if(u.searchParams.has('minutely_15')) body=null;
    else body=raw;
    return {ok:true,json:async()=>body};
  });
  return {raw,snapshot,requests};
}
test('integratie: mediaan en bronmodels bereiken huidige slot zonder bronmutatie',async t=>{
  const {raw,snapshot}=setup(t);
  const p=await buildRideCheckPayload(50.934,4.372,'Grimbergen');
  const current=p.locations.grimbergen.current;
  assert.equal(current.precip_mm,0.3);assert.equal(current.precip_models.ecmwf,10);
  assert.equal(current.precip_models.knmi,0);assert.deepEqual(raw,snapshot);
});
test('integratie: bevestigde sneeuw wordt niet als helder doorgegeven',async t=>{
  setup(t,{codes:[75,75,2,2],rain:[0,0,0,0]});
  const current=(await buildRideCheckPayload(50.934,4.372)).locations.grimbergen.current;
  assert.equal(current.weather.code,75);assert.equal(current.weather.text,'Zware sneeuw');
});
test('integratie: KMI-waarneming en vochtigheidsvloer bereiken huidige slot',async t=>{
  const {raw,snapshot}=setup(t,{kmi:true});
  const loc=(await buildRideCheckPayload(50.934,4.372)).locations.grimbergen;
  assert.equal(loc.current.precip_mm,1);assert.equal(loc.current.humidity_pct,95);
  assert.equal(loc.kmi_obs.station,'Ukkel');assert.equal(loc.kmi_obs.applied_hours,1);
  assert.deepEqual(raw,snapshot);
});
test('integratie: radar verhoogt modelmediaan en maakt regen zichtbaar',async t=>{
  setup(t,{radar:true});
  const current=(await buildRideCheckPayload(50.934,4.372)).locations.grimbergen.current;
  assert.equal(current.precip_models.radar,0.83);assert.equal(current.precip_mm,0.83);
  assert.equal(current.weather.code,61);
});
for(const [value,label] of [[0,'Goed'],[20,'Redelijk'],[40,'Matig'],[60,'Slecht'],[80,'Zeer slecht']]) {
  test(`integratie: AQI ${value} bereikt payload als ${label}`,async t=>{
    setup(t,{aq:{hourly:{time:[now],european_aqi:[value],alder_pollen:[200],pm10:[12.26],ozone:[4.26]}}});
    const aq=(await buildRideCheckPayload(50.934,4.372)).locations.grimbergen.current.air_quality;
    assert.equal(aq.eaqi,value);assert.equal(aq.eaqi_label,label);assert.equal(aq.pollen_dominant,'Els');
    assert.equal(aq.pollen_level,'very_high');assert.equal(aq.pm10,12.3);assert.equal(aq.ozone,4.3);
  });
}
for(const result of [null,{},'geen array']) {
  test(`geocoding: afwijkende results ${JSON.stringify(result)} geeft lege lijst`,async t=>{
    t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>({results:result})}));
    assert.deepEqual(await geocodeLocations('Leuven'),[]);
  });
}
test('geocoding: ongeldige JSON wordt als fout doorgegeven',async t=>{
  const error=new SyntaxError('Invalid JSON');
  t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>{throw error;}}));
  await assert.rejects(geocodeLocations('Leuven'),actual=>actual===error);
});

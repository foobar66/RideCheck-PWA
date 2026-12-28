import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, hourly, plain } from './engine.mjs';
const ok = data => ({ok:true,json:async()=>data});
test('zoeken: te korte zoekopdracht start geen netwerkverzoek',async()=>{
  let calls=0;const e=loadEngine({fetch:async()=>{calls++;return ok({});}});
  for(const query of ['',null,' a ']) assert.deepEqual(plain(await e.geocodeLocations(query)),[]);
  assert.equal(calls,0);
});
test('zoeken: trimmen, limiet, veilige URL-encoding en taalfallback',async()=>{
  let url;const e=loadEngine({fetch:async u=>{url=new URL(u);return ok({results:[]});}});
  await e.geocodeLocations('  '+ 'A&B '.repeat(30)+'  ','xx');
  assert.equal(url.searchParams.get('name').length,80);assert.ok(url.searchParams.get('name').startsWith('A&B'));
  assert.equal(url.searchParams.get('language'),'en');assert.equal(url.searchParams.get('count'),'6');
});
test('zoeken: coördinaten afronden, ontbrekende resultaten en ongeldige waarden',async()=>{
  const e=loadEngine({fetch:async()=>ok({results:[{name:'Gent',latitude:'51.05434',longitude:'3.71742'}, {name:'Fout',latitude:'geen',longitude:3}, {latitude:50,longitude:4}]})});
  assert.deepEqual(plain(await e.geocodeLocations('Gent','nl')),[{name:'Gent',admin1:'',country:'',country_code:'',lat:51.0543,lon:3.7174}]);
  const empty=loadEngine({fetch:async()=>ok({})});assert.deepEqual(plain(await empty.geocodeLocations('Gent')),[]);
});
test('netwerk: HTTP-fout wordt doorgegeven',async()=>{
  const e=loadEngine({fetch:async()=>({ok:false,status:503})});await assert.rejects(e.geocodeLocations('Gent'),/HTTP 503/);
});
test('netwerk: reeds afgebroken verzoek doet geen fetch',async()=>{
  let calls=0;const c=new AbortController();c.abort();const e=loadEngine({fetch:async()=>{calls++;return ok({});}});
  await assert.rejects(e.geocodeLocations('Gent','nl',c.signal),err=>err.name==='AbortError');assert.equal(calls,0);
});
test('netwerk: afbreken tijdens fetch bereikt het upstream-verzoek',async()=>{
  const c=new AbortController();let upstreamSignal;
  const e=loadEngine({fetch:async(u,{signal})=>{
    upstreamSignal=signal;
    return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true}));
  }});
  const request=e.geocodeLocations('Gent','nl',c.signal);c.abort();
  await assert.rejects(request,err=>err.name==='AbortError');assert.equal(upstreamSignal.aborted,true);
});
test('netwerk: timeout wordt als TimeoutError gemeld',async()=>{
  const e=loadEngine({fetch:async(u,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true}))});
  await assert.rejects(e.fetchJsonWithTimeout('https://example.invalid',5),err=>err.name==='TimeoutError'&& /5ms/.test(err.message));
});
test('optionele bronnen: uitval blokkeert geen core en bewuste abort blijft zichtbaar',async()=>{
  const e=loadEngine({fetch:async()=>{throw new Error('Offline');}});
  assert.equal(await e.fetchAirQuality(50,4),null);
  assert.equal(await e.fetchMultiModelConsensus(50,4,['icon_eu']),null);
  const c=new AbortController();c.abort();await assert.rejects(e.fetchAirQuality(50,4,c.signal),err=>err.name==='AbortError');
});
test('radar: 5-minutenneerslag wordt per uur opgeteld over middernacht',async()=>{
  const e=loadEngine({fetch:async()=>ok({lines:['109|23:00','109|23:55','109|00:00','109|00:05','ongeldig']})});
  const m=await e.fetchBuienradarRadarNowcast(50.9,4.3,{dateStr:'2026-12-31',hour:23});
  assert.ok(Math.abs(m.get('2026-12-31T23:00')-1/12)<1e-10);
  assert.ok(Math.abs(m.get('2027-01-01T00:00')-2/12)<1e-10);
  assert.ok(Math.abs(m.get('2027-01-01T01:00')-1/12)<1e-10);
  assert.equal(m.size,3);
});
function forecast(){
  const start=Date.parse('2026-05-25T00:00:00Z');const length=312;
  const time=Array.from({length},(_,i)=>new Date(start+i*3600000).toISOString().slice(0,16));
  const h=hourly(length);Object.assign(h,{time,apparent_temperature:Array(length).fill(15),relative_humidity_2m:Array(length).fill(60),weather_code:Array(length).fill(0),shortwave_radiation:Array(length).fill(300),visibility:Array(length).fill(10000)});
  const days=Array.from({length:6},(_,i)=>`2026-06-0${i+1}`);
  return {timezone:'Europe/Brussels',hourly:h,daily:{time:days,sunrise:days.map(d=>d+'T06:00'),sunset:days.map(d=>d+'T20:00'),temperature_2m_min:Array(6).fill(10),temperature_2m_max:Array(6).fill(20)}};
}
function payloadEngine(raw, nowIso='2026-06-01T08:00:00Z'){
  const instant=Date.parse(nowIso);
  class FixedDate extends Date { constructor(...args){super(...(args.length?args:[instant]));} static now(){return instant;} }
  return loadEngine({Date:FixedDate,fetch:async url=>{
    const u=new URL(url,'https://ridecheck.test');
    if(u.hostname==='api.open-meteo.com'&&u.pathname==='/v1/forecast'&&!u.searchParams.has('models')&&u.searchParams.has('hourly')) return ok(raw);
    throw new Error('Optionele bron niet beschikbaar');
  }});
}
test('payload: complete forecast werkt bij uitval van alle optionele bronnen',async()=>{
  const raw=forecast(),snapshot=structuredClone(raw);const p=await payloadEngine(raw).buildRideCheckPayload(50.934,4.372,'Grimbergen');
  assert.equal(p.default_location,'grimbergen');assert.equal(p.timezone,'Europe/Brussels');assert.equal(p.generated_at,'2026-06-01T08:00:00.000Z');
  const l=p.locations.grimbergen;assert.equal(l.current.time,'2026-06-01T10:00');assert.equal(l.slots.length,121);assert.equal(l.rain_history_48h.length,8);assert.equal(l.kmi_obs,null);assert.equal(l.current.air_quality,null);
  assert.equal(l.current.offroad_scores.length,8);assert.equal(l.current.onroad_scores.length,8);assert.equal(l.slots.at(-1).offroad_scores[1],null);
  assert.ok(l.daily_forecast.length>=5);assert.ok(l.daily_forecast.slice(0,5).every(d=>d.precip_complete&&d.precip_sum_mm===0));
  if(l.daily_forecast[5]) assert.equal(l.daily_forecast[5].precip_complete,false,'laatste dag mist 00:00-eindslot van volgende dag');
  assert.deepEqual(raw,snapshot);
});
test('payload: ontbrekende temperatuur en neerslag blijven null en verlagen score',async()=>{
  const raw=forecast(),idx=raw.hourly.time.indexOf('2026-06-01T10:00');raw.hourly.temperature_2m[idx]=null;raw.hourly.precipitation[idx]=null;raw.hourly.precipitation[idx+1]=null;
  const p=await payloadEngine(raw).buildRideCheckPayload(50.934,4.372,'Grimbergen');const l=p.locations.grimbergen;
  assert.equal(l.current.temp_c,null);assert.equal(l.current.precip_mm,null);assert.equal(l.current.ride_score,60);
  assert.equal(l.current.offroad_scores[0],60);assert.equal(l.current.onroad_scores[0],60);assert.equal(l.daily_forecast[0].precip_complete,false);
});
test('payload: naamtrim, slug en standaardnaam voor andere locatie',async()=>{
  const e=payloadEngine(forecast());const p=await e.buildRideCheckPayload(51,4,'  Test Stad  ');assert.equal(p.default_location,'test-stad');assert.equal(p.locations['test-stad'].name,'Test Stad');
  const q=await e.buildRideCheckPayload(51,4,'');assert.equal(q.locations[q.default_location].name,'51.000, 4.000');
});
test('payload: core forecast-fout wordt niet als succes verborgen',async()=>{
  const e=loadEngine({fetch:async()=>({ok:false,status:502})});await assert.rejects(e.buildRideCheckPayload(40,-74,'New York'),/HTTP 502/);
});
test('payload: dagkaart gebruikt 1u-venster wanneer geen 2u-daglichtvenster meer past (geen onterechte donkerstraf)',async()=>{
  const raw=forecast();
  raw.daily.sunset=raw.daily.sunset.map(s=>s.replace(/T\d\d:\d\d/,'T16:44'));
  // 2026-06-01T13:00Z = 15:00 Europe/Brussels (zomertijd): 15:00..16:00 past (<= 16:59), 15:00..17:00 niet
  const e=payloadEngine(raw,'2026-06-01T13:00:00Z');
  const p=await e.buildRideCheckPayload(50.934,4.372,'Grimbergen');
  const l=p.locations.grimbergen;
  assert.equal(l.daily_forecast[0].date,'2026-06-01');
  assert.equal(l.daily_forecast[0].best_time,'2026-06-01T15:00');
  assert.equal(l.daily_forecast[0].offroad_score,l.slots[0].offroad_scores[0]);
  assert.equal(l.daily_forecast[0].onroad_score,l.slots[0].onroad_scores[0]);
  assert.equal(l.daily_forecast[0].offroad_score,100);
  assert.equal(l.daily_forecast[0].onroad_score,100);
});
test('payload: dagregen telt 01:00..23:00 op dag D plus 00:00 op dag D+1 (en sluit 00:00 op dag D uit)',async()=>{
  const raw=forecast();
  const idxMid=raw.hourly.time.indexOf('2026-06-02T00:00');
  assert.ok(idxMid>=0);
  raw.hourly.precipitation[idxMid]=3.0; // regen van 23:00–24:00 op 2026-06-01
  const p=await payloadEngine(raw).buildRideCheckPayload(50.934,4.372,'Grimbergen');
  const d1=p.locations.grimbergen.daily_forecast.find(d=>d.date==='2026-06-01');
  const d2=p.locations.grimbergen.daily_forecast.find(d=>d.date==='2026-06-02');
  assert.equal(d1.precip_sum_mm,3.0);
  assert.ok(d1.onroad_score<=85,'dagregen >= 1.0 mm begrenst 2026-06-01 op <= 85');
  assert.equal(d2.precip_sum_mm,0);
  assert.equal(d2.onroad_score,100,'2026-06-02 krijgt geen 3 mm van gisteravond 23–24u');
});

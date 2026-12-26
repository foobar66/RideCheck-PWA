import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, plain } from './engine.mjs';
const e=loadEngine();
const times=['2026-06-01T09:00','2026-06-01T10:00','2026-06-01T11:00'];
const models=['knmi_seamless','meteofrance_seamless','icon_eu','ecmwf_ifs025'];
function fixture(p=[0,0.2,0.4,10],w=[2,2,2,2]) {
  const raw={hourly:{time:[...times],precipitation:[7,0,0],weather_code:[61,2,2]}};
  const consensus={hourly:{time:[...times]}};
  models.forEach((m,i)=>{consensus.hourly[`precipitation_${m}`]=[p[i],p[i],p[i]];consensus.hourly[`weather_code_${m}`]=[w[i],w[i],w[i]];});
  return {raw,consensus};
}
function run(f,radar=null) { return e.applyMultiModelConsensus(f.raw,f.consensus,times[1],radar,models); }
test('consensus: mediaan beperkt invloed van uitschieter en bewaart verleden',()=>{
  const f=fixture();const snapshot=structuredClone(f);const r=run(f);
  assert.deepEqual(plain(r.forecastPrecip),[7,0.3,0.3]);assert.deepEqual(f,snapshot);assert.equal(r.modelsTbl.has(times[0]),false);
  assert.equal(r.modelsTbl.get(times[1]).ecmwf,10);
});
test('consensus: afwezige modellen worden niet als nul geïnterpreteerd',()=>{
  const f=fixture();delete f.consensus.hourly.precipitation_knmi_seamless;delete f.consensus.hourly.precipitation_meteofrance_seamless;
  assert.equal(run(f).forecastPrecip[1],5.2);
});
test('radar: sterkere regen verhoogt voorspelling, droge radar wist modelregen niet',()=>{
  const f=fixture();const r=run(f,new Map([[times[1],0.8],[times[2],0]]));
  assert.deepEqual(plain(r.forecastPrecip),[7,0.8,0.3]);assert.equal(r.forecastWmo[1],61);
});
test('radar: signaal onder 0.05 mm forceert geen neerslag',()=>{
  const f=fixture([0,0,0,0]);assert.equal(run(f,new Map([[times[1],0.049]])).forecastPrecip[1],0);
});
test('consensus: bevestigd onweer blijft behouden bij weinig neerslag',()=>{
  const r=run(fixture([0,0,0,0],[95,95,2,2]));assert.equal(r.forecastWmo[1],95);
});
test('consensus: twee motregenmodellen blijven motregen in plaats van helder',()=>{
  const r=run(fixture([0.01,0.01,0,0],[51,53,2,2]));assert.equal(r.forecastWmo[1],53);
});
test('consensus: zonder extra bronnen blijft basisverwachting intact',()=>{
  const f=fixture();const r=e.applyMultiModelConsensus(f.raw,null,times[1],null,models);
  assert.deepEqual(plain(r.forecastPrecip),f.raw.hourly.precipitation);assert.equal(r.modelsTbl.size,0);
});
test('KMI: max-blend verhoogt verleden/heden maar verandert toekomst niet',()=>{
  const h={precipitation:[2,0.1,0.1],relative_humidity_2m:[60,60,60]};const oldP=h.precipitation;
  const obs={station:'Teststation',hours:[{time:times[1],precip_mm:1,humidity_pct:95},{time:times[0],precip_mm:0.5},{time:times[2],precip_mm:9,humidity_pct:99}]};
  const meta=e.applyKmiObservations(h,times,times[1],obs);
  assert.deepEqual(plain(h.precipitation),[2,1,0.1]);assert.deepEqual(plain(h.relative_humidity_2m),[60,95,60]);assert.deepEqual(oldP,[2,0.1,0.1]);assert.equal(meta.applied_hours,1);
});
test('KMI: vorige uur levert vochtigheidsvloer wanneer actueel uur ontbreekt',()=>{
  const h={precipitation:[0,0,0],relative_humidity_2m:[60,70,60]};
  e.applyKmiObservations(h,times,times[1],{hours:[{time:times[0],precip_mm:0,humidity_pct:90}]});assert.equal(h.relative_humidity_2m[1],90);
});
test('KMI: ontbrekende invoer doet niets',()=>{
  const h={precipitation:[1]};assert.equal(e.applyKmiObservations(h,times,times[1],null),null);assert.deepEqual(h,{precipitation:[1]});
});
test('METAR: aanhoudende -DZ upgrade WMO-code van 3 naar 53 en past dauwpunt-RV toe',()=>{
  const h={weather_code:[3,3,3],relative_humidity_2m:[80,82,80]};
  const meta=e.applyMetarObservations(h,times,times[1],{
    in_zone:true,icao:'EBBR',station:'Brussel-Nationaal',distance_km:8.7,
    wet_hours_3h:3,wet_reports_3h:5,
    latest:{local_hour:times[1],wx_string:'-DZ',wmo_code:51,temp_c:9,dewp_c:8},
  });
  assert.equal(h.weather_code[1],53);
  assert.equal(h.weather_code[2],3);
  assert.ok(h.relative_humidity_2m[1]>=93);
  assert.equal(meta.applied,true);
  assert.equal(meta.wmo_code,53);
});
test('METAR: losse -DZ (1 uur) zet WMO-code op 51 zonder opschaling naar 53',()=>{
  const h={weather_code:[3,3,3],relative_humidity_2m:[80,85,80]};
  const meta=e.applyMetarObservations(h,times,times[1],{
    in_zone:true,icao:'EBBR',station:'Brussel-Nationaal',
    wet_hours_3h:1,wet_reports_3h:1,
    latest:{local_hour:times[1],wx_string:'-DZ',wmo_code:51,temp_c:10,dewp_c:8},
  });
  assert.equal(h.weather_code[1],51);
  assert.equal(meta.applied,true);
});
test('METAR: spoorneerslagvloer (0.08 mm) voor eenmalige -DZ houdt asfalt Licht vochtig (-14), niet Nat (-32)',()=>{
  const h={weather_code:[3,3,3],relative_humidity_2m:[90,94,89],precipitation:[0,0,0]};
  e.applyMetarObservations(h,times,times[1],{
    in_zone:true,icao:'EBBR',station:'Brussel-Nationaal',
    wet_hours_3h:1,wet_reports_3h:1,
    latest:{local_hour:times[1],wx_string:'-DZ',wmo_code:51,has_precip:true,temp_c:9,dewp_c:8},
    recent_wx:[{local_hour:times[1],wx_string:'-DZ',wmo_code:51,has_precip:true}],
  });
  assert.deepEqual(plain(h.precipitation),[0,0.08,0]);
  const pen=e.slotAsphaltPenalty({
    precip_mm:h.precipitation[1],temp_c:10,humidity_pct:94,solar_wm2:20,visibility_m:9000,
    wind:{speed_kmh:15},weather:{code:h.weather_code[1]},
    mud:{rain_3h_mm:0.08,rain_6h_mm:0.08,rain_12h_mm:0.08,rain_24h_mm:0.08},
  });
  assert.equal(pen,14);
});
test('METAR: verouderde waarneming (>60 min t.o.v. exacte tijd 10:55 vs 09:20) wordt niet als actueel toegepast en scheidt applied_current/history',()=>{
  const t3=['2026-12-26T08:00','2026-12-26T09:00','2026-12-26T10:00'];
  const h={weather_code:[3,3,3],relative_humidity_2m:[80,80,75],precipitation:[0,0,0]};
  const nowMs=Date.parse('2026-12-26T09:55:00.000Z'); // 10:55 CET
  const meta=e.applyMetarObservations(h,t3,'2026-12-26T10:00',{
    in_zone:true,icao:'EBBR',station:'Brussel-Nationaal',
    wet_hours_3h:1,wet_reports_3h:1,
    latest:{local_hour:'2026-12-26T09:00',time_utc:'2026-12-26T08:20:00.000Z',wx_string:'-DZ',wmo_code:51,has_precip:true,temp_c:9,dewp_c:8},
    recent_wx:[{local_hour:'2026-12-26T09:00',time_utc:'2026-12-26T08:20:00.000Z',wx_string:'-DZ',wmo_code:51,has_precip:true}],
  },nowMs);
  assert.equal(h.weather_code[2],3);
  assert.equal(h.relative_humidity_2m[2],75);
  assert.equal(h.precipitation[1],0.08);
  assert.equal(meta.wmo_code,null);
  assert.equal(meta.applied_current,false);
  assert.equal(meta.applied_history,true);
  assert.equal(meta.applied,true);
});
test('METAR: tijdgat >60 min tussen twee -DZ meldingen (08:20 en 10:20) schaalt niet op naar WMO 53',()=>{
  const t3=['2026-12-26T08:00','2026-12-26T09:00','2026-12-26T10:00'];
  const h={weather_code:[3,3,3],relative_humidity_2m:[80,80,90],precipitation:[0,0,0]};
  const nowMs=Date.parse('2026-12-26T09:30:00.000Z'); // 10:30 CET
  const meta=e.applyMetarObservations(h,t3,'2026-12-26T10:00',{
    in_zone:true,icao:'EBBR',wet_hours_3h:2,wet_reports_3h:2,
    latest:{local_hour:'2026-12-26T10:00',time_utc:'2026-12-26T09:20:00.000Z',wx_string:'-DZ',wmo_code:51,has_precip:true},
    recent_wx:[
      {local_hour:'2026-12-26T10:00',time_utc:'2026-12-26T09:20:00.000Z',wx_string:'-DZ',wmo_code:51,has_precip:true},
      {local_hour:'2026-12-26T08:00',time_utc:'2026-12-26T07:20:00.000Z',wx_string:'-DZ',wmo_code:51,has_precip:true},
    ],
  },nowMs);
  assert.equal(h.weather_code[2],51);
  assert.equal(meta.wmo_code,51);
  assert.equal(meta.applied_current,true);
  assert.equal(meta.applied_history,true);
});
test('METAR: ernstprioriteit: aanvriezende motregen (56) wint van regen (61); sneeuw (73) overschrijft ijzel (66) niet',()=>{
  const h1={weather_code:[3,61,3],relative_humidity_2m:[80,90,80]};
  e.applyMetarObservations(h1,times,times[1],{
    in_zone:true,icao:'EBBR',latest:{local_hour:times[1],wx_string:'FZDZ',wmo_code:56,has_precip:true},
  });
  assert.equal(h1.weather_code[1],56);
  const h2={weather_code:[3,66,3],relative_humidity_2m:[80,90,80]};
  e.applyMetarObservations(h2,times,times[1],{
    in_zone:true,icao:'EBBR',latest:{local_hour:times[1],wx_string:'SN',wmo_code:73,has_precip:true},
  });
  assert.equal(h2.weather_code[1],66);
});
test('METAR: onderbroken reeks (regen -> droog -> -DZ) schaalt niet op naar WMO 53',()=>{
  const t3=['2026-12-26T08:00','2026-12-26T09:00','2026-12-26T10:00'];
  const h={weather_code:[3,3,3],relative_humidity_2m:[80,80,90],precipitation:[0,0,0]};
  const meta=e.applyMetarObservations(h,t3,'2026-12-26T10:00',{
    in_zone:true,icao:'EBBR',wet_hours_3h:2,wet_reports_3h:2,
    latest:{local_hour:'2026-12-26T10:00',time_utc:'2026-12-26T09:20:00.000Z',wx_string:'-DZ',wmo_code:51,has_precip:true},
    recent_wx:[
      {local_hour:'2026-12-26T10:00',time_utc:'2026-12-26T09:20:00.000Z',wx_string:'-DZ',wmo_code:51,has_precip:true},
      {local_hour:'2026-12-26T09:00',time_utc:'2026-12-26T08:20:00.000Z',wx_string:null,wmo_code:null,has_precip:false},
      {local_hour:'2026-12-26T08:00',time_utc:'2026-12-26T07:20:00.000Z',wx_string:'RA',wmo_code:63,has_precip:true},
    ],
  });
  assert.equal(h.weather_code[2],51);
  assert.equal(meta.wmo_code,51);
});
test('METAR: droog onweer (TS zonder neerslag) zet WMO 95 maar voegt geen fictieve regen toe',()=>{
  const h={weather_code:[3,3,3],relative_humidity_2m:[70,70,70],precipitation:[0,0,0]};
  e.applyMetarObservations(h,times,times[1],{
    in_zone:true,icao:'EBBR',wet_hours_3h:0,wet_reports_3h:0,
    latest:{local_hour:times[1],wx_string:'TS',wmo_code:95,has_precip:false},
    recent_wx:[{local_hour:times[1],wx_string:'TS',wmo_code:95,has_precip:false}],
  });
  assert.equal(h.weather_code[1],95);
  assert.deepEqual(plain(h.precipitation),[0,0,0]);
});
test('METAR: enkel RV-verhoging markeert applied als true',()=>{
  const h={weather_code:[3,3,3],relative_humidity_2m:[70,70,70]};
  const meta=e.applyMetarObservations(h,times,times[1],{
    in_zone:true,icao:'EBBR',
    latest:{local_hour:times[1],wx_string:null,wmo_code:null,has_precip:false,temp_c:10,dewp_c:9},
  });
  assert.ok(h.relative_humidity_2m[1]>=93);
  assert.equal(meta.applied,true);
});
test('METAR: toekomstige waarneming (>5 min in de toekomst) wordt geweigerd voor actueel uur én spoorneerslag',()=>{
  const t3=['2026-12-26T08:00','2026-12-26T09:00','2026-12-26T10:00'];
  const h={weather_code:[3,3,3],relative_humidity_2m:[70,70,70],precipitation:[0,0,0]};
  const nowMs=Date.parse('2026-12-26T09:00:00.000Z'); // 10:00 CET
  const meta=e.applyMetarObservations(h,t3,'2026-12-26T10:00',{
    in_zone:true,icao:'EBBR',wet_hours_3h:1,wet_reports_3h:1,
    latest:{local_hour:'2026-12-26T10:00',time_utc:'2026-12-26T09:50:00.000Z',wx_string:'-DZ',wmo_code:51,has_precip:true,temp_c:9,dewp_c:8},
    recent_wx:[{local_hour:'2026-12-26T10:00',time_utc:'2026-12-26T09:50:00.000Z',wx_string:'-DZ',wmo_code:51,has_precip:true}],
  },nowMs);
  assert.equal(h.weather_code[2],3);
  assert.equal(h.relative_humidity_2m[2],70);
  assert.deepEqual(plain(h.precipitation),[0,0,0]);
  assert.equal(meta.applied,false);
  assert.equal(meta.wmo_code,null);
});
test('asfalt: 95% RV + 22 W/m² zon + 0.4 mm/24u is licht vochtig (10), niet droog',()=>{
  const pen=e.slotAsphaltPenalty({
    precip_mm:0,temp_c:10.7,humidity_pct:95,solar_wm2:22,visibility_m:9400,
    wind:{speed_kmh:19.1},weather:{code:3},
    mud:{rain_3h_mm:0,rain_6h_mm:0,rain_12h_mm:0.1,rain_24h_mm:0.4},
  });
  assert.equal(pen,10);
});

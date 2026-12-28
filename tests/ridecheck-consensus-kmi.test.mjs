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
  const r=run(fixture([0.01,0.01,0,0],[51,53,2,2]));assert.equal(r.forecastWmo[1],53);assert.equal(r.drizzleProbByIdx[1],50);
});
test('consensus: drizzleProbByIdx berekent model-aandeel, negeert <0.05 mm ruis en bevestigt radar',()=>{
  // 2/4 modellen met WMO 51, ECMWF 0.03 mm bij WMO 3 telt niet als motregen -> 50%
  const r2=run(fixture([0.1,0,0.2,0.03],[51,3,51,3]));
  assert.equal(r2.drizzleProbByIdx[1],50);
  // 4/4 modellen met WMO 51 -> 100%
  const r4=run(fixture([0.1,0.1,0.1,0.1],[51,51,51,51]));
  assert.equal(r4.drizzleProbByIdx[1],100);
  // 0/4 modellen maar live radar 0.12 mm -> 85%
  const rRad=run(fixture([0,0,0,0.03],[3,3,3,3]),new Map([[times[1],0.12]]));
  assert.equal(rRad.drizzleProbByIdx[1],85);
  // 1 enkel beschikbaar model met motregen wordt begrensd op 50% (geen schijnzekerheid)
  const f1=fixture([0.1,0,0,0],[51,3,3,3]);
  for (const m of models.slice(1)) {
    delete f1.consensus.hourly[`precipitation_${m}`];
    delete f1.consensus.hourly[`weather_code_${m}`];
  }
  assert.equal(run(f1).drizzleProbByIdx[1],50);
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
  assert.equal(h.precipitation[1],0,'09:20 CET raakt vorig uurslot 09:00 (08-09u) niet');
  assert.equal(h.precipitation[2],0.08,'09:20 CET plaatst spoorneerslag in uurslot 10:00 (09-10u)');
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

test('step 7h.3: dubbele wintertijduren behouden aparte modelregen, weercode, AQ, KMI/METAR en actuele slotselectie',()=>{
  const fallTimes=['2026-10-25T01:00','2026-10-25T02:00','2026-10-25T02:00','2026-10-25T03:00'];
  const raw={
    timezone:'Europe/Brussels',
    hourly:{
      time:fallTimes.slice(),
      precipitation:[0,5.5,0,0],
      weather_code:[2,2,2,2],
      temperature_2m:[12,11,10,9],
      apparent_temperature:[11,10,9,8],
      relative_humidity_2m:[80,82,84,86],
      wind_speed_10m:[10,10,10,10],
      wind_gusts_10m:[18,18,18,18],
      wind_direction_10m:[270,270,270,270],
      uv_index:[0,0,0,0],
      shortwave_radiation:[0,0,0,0],
      visibility:[10000,10000,10000,10000],
      et0_fao_evapotranspiration:[0,0,0,0],
      soil_moisture_0_to_1cm:[0.2,0.2,0.2,0.2],
      soil_moisture_1_to_3cm:[0.2,0.2,0.2,0.2],
      soil_moisture_3_to_9cm:[0.2,0.2,0.2,0.2],
    },
    daily:{
      time:['2026-10-25'],
      sunrise:['2026-10-25T07:20'],
      sunset:['2026-10-25T17:30'],
      temperature_2m_min:[8],
      temperature_2m_max:[14],
      wind_speed_10m_max:[15],
    },
  };
  const consensus={
    hourly:{
      time:fallTimes.slice(),
      precipitation_knmi_seamless:[0.0,0.1,2.0,0.0],
      precipitation_icon_eu:[0.0,0.1,2.0,0.0],
      weather_code_knmi_seamless:[2,51,63,2],
      weather_code_icon_eu:[2,51,63,2],
    },
  };
  const aq={
    hourly:{
      time:fallTimes.slice(),
      european_aqi:[15,20,55,18],
    },
  };

  // 1. Consensus vanaf 01:00: 02:00 zomeruur (0.1 mm / WMO 51) vs 02:00 winteruur (2.0 mm / WMO 63) mogen elkaar niet overschrijven
  const r1=e.applyMultiModelConsensus(raw,consensus,'2026-10-25T01:00',null,['knmi_seamless','icon_eu'],'Europe/Brussels',Date.parse('2026-10-24T23:15:00Z'));
  assert.deepEqual(plain(r1.forecastPrecip),[0,0.1,2.0,0]);
  assert.deepEqual(plain(r1.forecastWmo),[2,51,63,2]);
  assert.equal(r1.modelsByIdx[1].knmi,0.1);
  assert.equal(r1.modelsByIdx[2].knmi,2.0);

  // 2. Historische grens tijdens 2e 02:00 (winteruur 01:30Z): verleden 02:00 zomeruur (5.5 mm) blijft onaangeroerd!
  const r2=e.applyMultiModelConsensus(raw,consensus,'2026-10-25T02:00',null,['knmi_seamless','icon_eu'],'Europe/Brussels',Date.parse('2026-10-25T01:30:00Z'));
  assert.deepEqual(plain(r2.forecastPrecip),[0,5.5,2.0,0]);
  assert.equal(r2.modelsByIdx[1],null);
  assert.equal(r2.modelsByIdx[2].knmi,2.0);

  // 3. Consensus die pas start op het 2e 02:00 ([02:00, 03:00]) mag enkel op 02:00 winteruur landen via lookahead
  const consWinterOnly={
    hourly:{
      time:['2026-10-25T02:00','2026-10-25T03:00'],
      precipitation_knmi_seamless:[2.0,0.0],
      weather_code_knmi_seamless:[63,2],
    },
  };
  const r3=e.applyMultiModelConsensus(raw,consWinterOnly,'2026-10-25T01:00',null,['knmi_seamless'],'Europe/Brussels',Date.parse('2026-10-24T23:15:00Z'));
  assert.deepEqual(plain(r3.forecastPrecip),[0,5.5,2.0,0]);
  assert.equal(r3.modelsByIdx[1],null);
  assert.equal(r3.modelsByIdx[2].knmi,2.0);

  // 4. buildLocationPayload selecteert exact het juiste 02:00-slot (zomeruur bij 00:30Z, winteruur bij 01:30Z) + aparte AQ & precip_models
  const pos={id:'grimbergen',name:'Grimbergen',lat:50.934,lon:4.372,soilFactor:1,soilType:'zandleem'};
  const locSummer=e.buildLocationPayload(pos,raw,e.getNowPartsForTimeZone('Europe/Brussels',new Date('2026-10-25T00:30:00Z')),consensus,aq,null,['knmi_seamless','icon_eu']);
  assert.equal(locSummer.slots.length,3,'start bij 1e 02:00 -> [02:00 zomer, 02:00 winter, 03:00]');
  assert.equal(locSummer.slots[0].precip_mm,0.1);
  assert.equal(locSummer.slots[0].precip_models.knmi,0.1);
  assert.equal(locSummer.slots[0].air_quality.eaqi,20);
  assert.equal(locSummer.slots[1].precip_mm,2.0);
  assert.equal(locSummer.slots[1].precip_models.knmi,2.0);
  assert.equal(locSummer.slots[1].air_quality.eaqi,55);

  const locWinter=e.buildLocationPayload(pos,raw,e.getNowPartsForTimeZone('Europe/Brussels',new Date('2026-10-25T01:30:00Z')),consensus,aq,null,['knmi_seamless','icon_eu']);
  assert.equal(locWinter.slots.length,2,'start bij 2e 02:00 -> [02:00 winter, 03:00]');
  assert.equal(locWinter.slots[0].precip_mm,2.0);
  assert.equal(locWinter.slots[0].precip_models.knmi,2.0);
  assert.equal(locWinter.slots[0].air_quality.eaqi,55);
  assert.equal(locWinter.slots[1].time,'2026-10-25T03:00');
  assert.equal(locWinter.slots[1].precip_mm,0);

  // 5. America/New_York wintertijd (2026-11-01 01:00 EDT vs 01:00 EST)
  const nyTimes=['2026-11-01T00:00','2026-11-01T01:00','2026-11-01T01:00','2026-11-01T02:00'];
  const nyRaw={...raw,timezone:'America/New_York',hourly:{...raw.hourly,time:nyTimes,precipitation:[0,0,0,0]},daily:{...raw.daily,time:['2026-11-01'],sunrise:['2026-11-01T06:30'],sunset:['2026-11-01T16:50']}};
  const nyCons={hourly:{time:nyTimes,precipitation_icon_eu:[0,0.2,1.8,0],weather_code_icon_eu:[2,51,63,2]}};
  const nyEst=e.buildLocationPayload(pos,nyRaw,e.getNowPartsForTimeZone('America/New_York',new Date('2026-11-01T06:30:00Z')),nyCons,null,null,['icon_eu']);
  assert.equal(nyEst.slots.length,2,'NY 01:30 EST -> start bij 2e 01:00');
  assert.equal(nyEst.slots[0].time,'2026-11-01T01:00');
  assert.equal(nyEst.slots[0].precip_mm,1.8);
  assert.equal(nyEst.slots[0].precip_models.icon,1.8);

  // 6. KMI en METAR op het 2e 02:00 winteruur onderscheiden zomer- vs winter-02:00
  //    (zowel met expliciete time_utc in willekeurige volgorde als via chronologische fallback zonder time_utc)
  const kmiH={precipitation:[0,0,0,0],relative_humidity_2m:[70,70,70,70]};
  e.applyKmiObservations(kmiH,fallTimes,'2026-10-25T02:00',{
    station:'Ukkel',
    hours:[
      {time:'2026-10-25T02:00',precip_mm:1.6,humidity_pct:96},
      {time:'2026-10-25T02:00',precip_mm:0.4,humidity_pct:88},
      {time:'2026-10-25T01:00',precip_mm:0.0,humidity_pct:82},
    ],
  },'Europe/Brussels',Date.parse('2026-10-25T01:30:00Z'));
  assert.deepEqual(plain(kmiH.precipitation),[0,0.4,1.6,0]);
  assert.deepEqual(plain(kmiH.relative_humidity_2m),[70,70,96,70]);

  // 7h.3a: KMI met expliciete time_utc blijft exact, zelfs als de zomer-02:00 (00:00Z) vóór winter-02:00 (01:00Z) in de lijst staat
  const kmiUtcH={precipitation:[0,0,0,0],relative_humidity_2m:[70,70,70,70]};
  const kmiUtcMeta=e.applyKmiObservations(kmiUtcH,fallTimes,'2026-10-25T02:00',{
    station:'Ukkel',
    hours:[
      {time:'2026-10-25T02:00',time_utc:'2026-10-25T00:00:00Z',precip_mm:0.4,humidity_pct:88},
      {time:'2026-10-25T02:00',time_utc:'2026-10-25T01:00:00Z',precip_mm:1.6,humidity_pct:96},
      {time:'2026-10-25T01:00',time_utc:'2026-10-24T23:00:00Z',precip_mm:0.0,humidity_pct:82},
    ],
  },'Europe/Brussels',Date.parse('2026-10-25T01:30:00Z'));
  assert.deepEqual(plain(kmiUtcH.precipitation),[0,0.4,1.6,0]);
  assert.deepEqual(plain(kmiUtcH.relative_humidity_2m),[70,70,96,70]);
  assert.equal(kmiUtcMeta.precip_1h_mm,1.6,'nieuwste KMI-uur op basis van time_utc is 01:00Z (1.6 mm)');
  assert.equal(kmiUtcMeta.humidity_pct,96);

  const metarH={weather_code:[2,2,2,2],relative_humidity_2m:[70,70,70,70],precipitation:[0,0,0,0]};
  const mMeta=e.applyMetarObservations(metarH,fallTimes,'2026-10-25T02:00',{
    in_zone:true,icao:'EBBR',
    latest:{local_hour:'2026-10-25T02:00',time_utc:'2026-10-25T01:20:00Z',wx_string:'-DZ',wmo_code:51,has_precip:true,temp_c:10,dewp_c:9.5},
    recent_wx:[
      {local_hour:'2026-10-25T02:00',time_utc:'2026-10-25T01:20:00Z',wx_string:'-DZ',wmo_code:51,has_precip:true},
      {local_hour:'2026-10-25T02:00',time_utc:'2026-10-25T00:20:00Z',wx_string:'-DZ',wmo_code:51,has_precip:true},
    ],
  },Date.parse('2026-10-25T01:30:00Z'),'Europe/Brussels');
  assert.equal(metarH.weather_code[1],2,'zomer-02:00 weercode onaangeroerd');
  assert.equal(metarH.weather_code[2],53,'2 opeenvolgende echte uren -DZ (00:20Z + 01:20Z) schalen op naar 53 op winter-02:00');
  assert.ok(metarH.relative_humidity_2m[2]>=95,'dauwpunt-RV op winter-02:00');
  assert.equal(metarH.relative_humidity_2m[1],70,'zomer-02:00 RV onaangeroerd');
  assert.equal(mMeta.applied_current,true);
  assert.equal(mMeta.applied_history,true);

  // METAR trailing-hour neerslagslot + spiegeling naar huidig slot:
  // 13:50 CET (12:50Z) zet spoorneerslag in lopend uurslot 14:00 (13–14u) én spiegelt naar 13:00 voor actueel wegdek/modder
  const metarTrailTimes=['2026-12-28T12:00','2026-12-28T13:00','2026-12-28T14:00','2026-12-28T15:00'];
  const metarTrailH={weather_code:[3,3,3,3],relative_humidity_2m:[70,70,70,70],precipitation:[0,0,0,0]};
  const mTrail=e.applyMetarObservations(metarTrailH,metarTrailTimes,'2026-12-28T13:00',{
    in_zone:true,icao:'EBBR',
    latest:{local_hour:'2026-12-28T13:00',time_utc:'2026-12-28T12:50:00.000Z',wx_string:'-DZ',wmo_code:51,has_precip:true,temp_c:9,dewp_c:8.5},
    recent_wx:[
      {local_hour:'2026-12-28T13:00',time_utc:'2026-12-28T12:50:00.000Z',wx_string:'-DZ',wmo_code:51,has_precip:true},
    ],
  },Date.parse('2026-12-28T12:52:00Z'),'Europe/Brussels');
  assert.equal(metarTrailH.precipitation[1],0.08,'13:50 CET spiegelt spoorneerslag naar huidig slot 13:00 voor wegdek/modder nu');
  assert.equal(metarTrailH.precipitation[2],0.08,'13:50 CET plaatst spoorneerslag in lopend uurslot 14:00 (13-14u)');
  assert.equal(metarTrailH.precipitation[3],0,'15:00 blijft onaangeroerd');
  assert.equal(metarTrailH.weather_code[1],51,'actuele weercode blijft op huidig slot 13:00');
  assert.equal(mTrail.applied_current,true);
  assert.equal(mTrail.applied_history,false);

  // Actuele RA-melding om 15:05 lokale tijd (14:05Z) om 15:10 maakt het huidige wegdek direct nat (slotAsphaltPenalty >= 32)
  const raTimes=['2026-12-28T14:00','2026-12-28T15:00','2026-12-28T16:00','2026-12-28T17:00'];
  const raH={weather_code:[3,3,3,3],relative_humidity_2m:[70,70,70,70],precipitation:[0,0,0,0]};
  const mRa=e.applyMetarObservations(raH,raTimes,'2026-12-28T15:00',{
    in_zone:true,icao:'EBBR',
    latest:{local_hour:'2026-12-28T15:00',time_utc:'2026-12-28T14:05:00.000Z',wx_string:'RA',wmo_code:63,has_precip:true,temp_c:10,dewp_c:9},
    recent_wx:[
      {local_hour:'2026-12-28T15:00',time_utc:'2026-12-28T14:05:00.000Z',wx_string:'RA',wmo_code:63,has_precip:true},
    ],
  },Date.parse('2026-12-28T14:10:00Z'),'Europe/Brussels');
  assert.equal(raH.precipitation[1],0.25,'15:05 RA spiegelt 0.25 mm naar huidig slot 15:00');
  assert.equal(raH.precipitation[2],0.25,'15:05 RA zet 0.25 mm op lopend slot 16:00 (15-16u)');
  assert.equal(mRa.applied_current,true);
  assert.equal(mRa._mirrorPrecip?.idx,1);
  assert.equal(mRa._mirrorPrecip?.prevVal,0);
  assert.equal(Object.keys(mRa).includes('_mirrorPrecip'),false,'_mirrorPrecip lekt niet naar JSON');
  const raAsphaltPen=e.slotAsphaltPenalty({
    precip_mm:raH.precipitation[1],temp_c:10,humidity_pct:raH.relative_humidity_2m[1],
    solar_wm2:100,visibility_m:10000,weather:{code:raH.weather_code[1]},
    wind:{speed_kmh:10},mud:{rain_3h_mm:0.25,rain_6h_mm:0.25,rain_24h_mm:0.25},
  });
  assert.ok(raAsphaltPen>=32,`15:05 RA levert nat wegdek op (>= 32), kreeg ${raAsphaltPen}`);

  // Exact heel uur (12:00:00Z = 13:00 CET) blijft in slot 13:00 (12-13u), en toekomstige METAR (>5 min) schrijft niet in 14:00
  const metarExactH={weather_code:[3,3,3,3],relative_humidity_2m:[70,70,70,70],precipitation:[0,0,0,0]};
  const mExact=e.applyMetarObservations(metarExactH,metarTrailTimes,'2026-12-28T13:00',{
    in_zone:true,icao:'EBBR',
    latest:{local_hour:'2026-12-28T13:00',time_utc:'2026-12-28T12:00:00.000Z',wx_string:'-DZ',wmo_code:51,has_precip:true},
    recent_wx:[
      {local_hour:'2026-12-28T13:00',time_utc:'2026-12-28T12:00:00.000Z',wx_string:'-DZ',wmo_code:51,has_precip:true},
      {local_hour:'2026-12-28T13:00',time_utc:'2026-12-28T12:50:00.000Z',wx_string:'RA',wmo_code:61,has_precip:true},
    ],
  },Date.parse('2026-12-28T12:05:00Z'),'Europe/Brussels');
  assert.equal(metarExactH.precipitation[1],0.08,'exact 13:00 CET valt in slot 13:00 (12-13u)');
  assert.equal(metarExactH.precipitation[2],0,'toekomstige METAR 13:50 om 13:05 mag volgend slot 14:00 niet vullen');
  assert.equal(mExact.applied_history,true);

  // 7h.3c.1-fix: lookahead pariteit na een datagat vóór het dubbele wintertijduur
  const gappedWin=e.resolveHourlyTimesUtc(['2026-10-24T23:00','2026-10-25T02:00','2026-10-25T03:00'],'Europe/Brussels');
  assert.equal(gappedWin[1],Date.parse('2026-10-25T01:00:00Z'),'lookahead na datagat herkent winter-02:00 (01:00Z)');
  const gappedBoth=e.resolveHourlyTimesUtc(['2026-10-24T23:00','2026-10-25T02:00','2026-10-25T02:00','2026-10-25T03:00'],'Europe/Brussels');
  assert.deepEqual(plain(gappedBoth),[
    Date.parse('2026-10-24T21:00:00Z'),
    Date.parse('2026-10-25T00:00:00Z'),
    Date.parse('2026-10-25T01:00:00Z'),
    Date.parse('2026-10-25T02:00:00Z'),
  ]);

  // 7h.4a: resterende droge daglichturen stoppen bij datagaten (incl. neerslageindslot) en behouden 0.05 mm grens
  assert.equal(e.countDryDaylightHoursFromArrays(['2026-06-15T14:00','2026-06-15T15:00','2026-06-15T17:00'],[0,0,0],0,'2026-06-15',20*60,'Europe/Brussels'),1);
  assert.equal(e.countDryDaylightHoursFromArrays(['2026-06-15T14:00','2026-06-15T16:00'],[0,0],0,'2026-06-15',20*60,'Europe/Brussels'),0);
  assert.equal(e.countDryDaylightHoursFromArrays(['2026-06-15T14:00','2026-06-15T15:00','2026-06-15T16:00'],[0,0.04,0.05],0,'2026-06-15',20*60,'Europe/Brussels'),1);
  assert.equal(e.countDryDaylightHoursFromArrays(['2026-06-15T01:00','2026-06-15T03:00'],[0,0],0,'2026-06-15',20*60,'Europe/Brussels'),0);
  assert.equal(e.countDryDaylightHoursFromArrays(['2026-03-29T01:00','2026-03-29T03:00'],[0,0],0,'2026-03-29',20*60,'Europe/Brussels'),1);
  // 7h.5a: ontbrekend tweede winter-02:00 -> index 1 is zomer-02:00 (00:00Z), dus gat naar 03:00 (02:00Z) -> 0 droge uren
  assert.equal(e.countDryDaylightHoursFromArrays(['2026-10-25T01:00','2026-10-25T02:00','2026-10-25T03:00'],[0,0,0],1,'2026-10-25',20*60,'Europe/Brussels'),0);
  assert.equal(e.countDryDaylightHoursFromArrays(['2026-10-25T02:00','2026-10-25T03:00'],[0,0],0,'2026-10-25',20*60,'Europe/Brussels'),1);
});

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

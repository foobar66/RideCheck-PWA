import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, hourly } from './engine.mjs';
const e=loadEngine();
test('tijdzone: Brussels zomer/winter en New York op hetzelfde UTC-tijdstip',()=>{
  assert.equal(e.getNowPartsForTimeZone('Europe/Brussels',new Date('2026-01-01T12:00:00Z')).hour,13);
  assert.equal(e.getNowPartsForTimeZone('Europe/Brussels',new Date('2026-06-01T12:00:00Z')).hour,14);
  assert.equal(e.getNowPartsForTimeZone('America/New_York',new Date('2026-06-01T12:00:00Z')).hour,8);
});
test('tijdzone: ongeldige zone valt terug op Brussels',()=>assert.equal(e.getNowPartsForTimeZone('Ongeldig/Zone',new Date('2026-01-01T12:00:00Z')).timeZone,'Europe/Brussels'));
test('kalender: schrikkeldag en jaargrens',()=>{
  for(const [date,delta,result] of [['2024-02-28',1,'2024-02-29'],['2024-02-29',1,'2024-03-01'],['2026-12-31',1,'2027-01-01'],['2027-01-01',-1,'2026-12-31']]) assert.equal(e.addDaysIso(date,delta),result);
});
test('radardatum: rond middernacht naar vorige of volgende dag',()=>{
  assert.equal(e.resolveRadarDate(0,23,'gisteren','vandaag','morgen'),'morgen');assert.equal(e.resolveRadarDate(23,1,'gisteren','vandaag','morgen'),'gisteren');assert.equal(e.resolveRadarDate(12,12,'gisteren','vandaag','morgen'),'vandaag');
});
for(const [value,label] of [[19,'Goed'],[20,'Redelijk'],[39,'Redelijk'],[40,'Matig'],[59,'Matig'],[60,'Slecht'],[79,'Slecht'],[80,'Zeer slecht']]) test(`EAQI-drempel ${value}`,()=>assert.equal(e.classifyEaqi(value)[0],label));
test('luchtkwaliteit: volledig afwezige data levert geen gefingeerde waarden',()=>{
  assert.equal(e.buildAirQualityMap(null).size,0);assert.equal(e.buildAirQualityMap({hourly:{time:['t'],european_aqi:[null]}}).size,0);
});
for(const [value,level] of [[0,'none'],[1,'low'],[10,'moderate'],[50,'high'],[150,'very_high']]) test(`graspollen-drempel ${value}`,()=>{
  const row=e.buildAirQualityMap({hourly:{time:['t'],grass_pollen:[value]}}).get('t');assert.equal(row.pollen_level,level);assert.equal(row.eaqi,null);assert.equal(row.eaqi_label,'Onbekend');
});
test('pollen: dominant type kiest hoogste ernst, dan hoogste hoeveelheid',()=>{
  const row=e.buildAirQualityMap({hourly:{time:['t'],grass_pollen:[50],birch_pollen:[100]}}).get('t');assert.equal(row.pollen_dominant,'Berk');assert.equal(row.pollen_max,100);
});
test('luchtkwaliteit zonder pollen blijft pollen onbekend',()=>{
  const row=e.buildAirQualityMap({hourly:{time:['t'],european_aqi:[20],pm2_5:[1.234]}}).get('t');assert.equal(row.pollen_level,'unknown');assert.equal(row.pm2_5,1.2);
});
test('wind: vertrek tegen terugkeerwind en terugweg tegenovergestelde richting',()=>{
  const w=e.computeWindAdvice(hourly(3,{wind_direction_10m:[270,180,180]}),0,2);assert.equal(w.depart_compass,'Z');assert.equal(w.return_compass,'N');assert.ok(w.wind_shift_note);
});
test('wind: kalme terugkeer gebruikt huidige windrichting',()=>{
  const w=e.computeWindAdvice(hourly(3,{wind_speed_10m:[20,7,10],wind_direction_10m:[270,180,180]}),0,2);assert.equal(w.depart_compass,'W');
});
test('wind: 359 naar 1 graden is geen grote winddraaiing',()=>{
  const w=e.computeWindAdvice(hourly(3,{wind_direction_10m:[359,0,1]}),0,2);assert.equal(w.wind_shift_note,null);
});
test('wind: windstoten in tussenliggend uur tellen mee vanaf 45 km/h',()=>{
  const h=hourly(3,{wind_gusts_10m:[20,44.9,20]});assert.equal(e.computeWindAdvice(h,0,2).gust_warning,false);h.wind_gusts_10m[1]=45;assert.equal(e.computeWindAdvice(h,0,2).gust_warning,true);
});

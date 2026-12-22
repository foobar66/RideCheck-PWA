import test from 'node:test';
import assert from 'node:assert/strict';
import { degToCompass, kmhToBft, wmoInfo, computeMudAtIndex, computeOffroadScore, computeOnroadScore, computeDirectionAnchors, geocodeLocations } from '../public/engine.js';

test('compass wraps negative and 360-degree bearings', () => {
  for (const [deg, expected] of [[0,'N'],[360,'N'],[-360,'N'],[90,'O'],[180,'Z'],[270,'W'],[-90,'W'],[22.5,'NNO'],[45,'NO']]) assert.equal(degToCompass(deg),expected);
});
test('Beaufort boundary values and invalid inputs', () => {
  const boundaries=[1,6,12,20,29,39,50,62,75,89,103,118];
  boundaries.forEach((v,i)=>{assert.equal(kmhToBft(v),i+1);assert.equal(kmhToBft(v-0.01),i);});
  assert.equal(kmhToBft(null),0);assert.equal(kmhToBft('invalid'),0);
});
test('WMO dangerous weather codes are not silently reported as clear', () => {
  for (const code of [56,57,66,67,71,75,95,96,99]) {
    const w=wmoInfo(code); assert.equal(w.code,code);assert.notEqual(w.text,'Onbekend');assert.notEqual(w.text,'Helder');
  }
  assert.equal(wmoInfo(999).text,'Onbekend');
});
test('mud score stays bounded and reacts to rain and saturated soil', () => {
  const make=(rain,soil,temp=10)=>({precipitation:Array(180).fill(rain),et0_fao_evapotranspiration:Array(180).fill(0),soil_moisture_0_to_1cm:Array(180).fill(soil),soil_moisture_1_to_3cm:Array(180).fill(soil),soil_moisture_3_to_9cm:Array(180).fill(soil),temperature_2m:Array(180).fill(temp)});
  const dry=computeMudAtIndex(make(0,0.18),179,1,'zandleem');
  const wet=computeMudAtIndex(make(0.5,0.46),179,1,'zandleem');
  assert.equal(dry.score,0);assert.ok(wet.score>dry.score);assert.ok(wet.score<=100);
  assert.equal(wet.rain_3h_mm,1.5);assert.equal(wet.rain_6h_mm,3);
});
test('thaw and frozen wet ground are flagged',()=>{
  const h={precipitation:Array(180).fill(0.3),et0_fao_evapotranspiration:Array(180).fill(0),soil_moisture_0_to_1cm:Array(180).fill(0.4),temperature_2m:Array(180).fill(2)};
  h.temperature_2m[175]=-2;
  assert.equal(computeMudAtIndex(h,179,1,'leem').thaw_mud,true);
  h.temperature_2m[179]=0;
  const frozen=computeMudAtIndex(h,179,1,'leem');assert.equal(frozen.frozen,true);assert.equal(frozen.level,'frozen');
});
test('offroad scoring: clear baseline, thresholds and clamping',()=>{
  assert.equal(computeOffroadScore(0,false,0,0,false,15),100);
  assert.equal(computeOffroadScore(0,false,0,22,false,15),100);
  assert.equal(computeOffroadScore(0,false,0,23,false,15),99);
  assert.equal(computeOffroadScore(0,false,0,0,true,15),90);
  assert.equal(computeOffroadScore(0,false,0,0,false,1),90);
  assert.equal(computeOffroadScore(100,true,20,100,true,-10),0);
});
test('onroad score: dry baseline, active rain cap, day-rain cap, ice and fog',()=>{
  const score=(patch={})=>{const p={precipH:0,rain3h:0,rain6h:0,rain12h:0,rain24h:0,temp:15,hum:60,solar:300,windSpeed:5,gustWarning:false,visM:10000,uncertaintyPenalty:0,dayRainMm:0,...patch};return computeOnroadScore(...Object.values(p));};
  assert.equal(score(),100);assert.equal(score({dayRainMm:0.5}),90);assert.equal(score({dayRainMm:1}),85);
  assert.ok(score({precipH:0.2})<=58);assert.ok(score({temp:0,hum:95})<=45);
  assert.equal(score({visM:499}),88);assert.equal(score({visM:500}),94);
  assert.ok(score({windSpeed:40,gustWarning:true})<score());
});
test('direction anchors are empty outside supported Belgian region',()=>{
  assert.deepEqual(computeDirectionAnchors(40,-74,'New York'),{});
  assert.deepEqual(computeDirectionAnchors(NaN,4,'bad'),{});
  const a=computeDirectionAnchors(50.934,4.372,'Grimbergen');assert.ok(Object.keys(a).length>0);
});
test('geocoding ignores too-short queries without network',async()=>{
  assert.deepEqual(await geocodeLocations(' '),[]);assert.deepEqual(await geocodeLocations('A'),[]);
});

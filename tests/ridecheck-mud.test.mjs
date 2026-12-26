import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMudAtIndex } from '../public/engine.js';
import { hourly } from './engine.mjs';
const mud = h => computeMudAtIndex(h, 167, 1, 'zandleem');
test('modder: droge bodem zonder regen scoort nul', () => {
  const result = mud(hourly()); assert.equal(result.score,0); assert.equal(result.level,'dry');
  assert.equal(result.frozen,false); assert.equal(result.thaw_mud,false);
});
test('modder: neerslagvensters tellen elk uur precies eenmaal', () => {
  const h = hourly(168, { precipitation: Array(168).fill(1) }); const m = mud(h);
  for (const [key, expected] of [['rain_3h_mm',3],['rain_6h_mm',6],['rain_12h_mm',12],['rain_24h_mm',24],['rain_48h_mm',48],['rain_72h_mm',72],['rain_7d_mm',168]]) assert.equal(m[key],expected);
});
test('modder: toekomstregen mag historische score niet wijzigen', () => {
  const h = hourly(180); const before = mud(h); h.precipitation.fill(100,168);
  assert.deepEqual(mud(h),before);
});
test('modder: diepere natte bodem telt mee bij droge bovenlaag', () => {
  const h = hourly(); h.soil_moisture_1_to_3cm.fill(0.46); h.soil_moisture_3_to_9cm.fill(0.46);
  const result = mud(h); assert.equal(result.soil_moisture,0.334); assert.equal(result.score,21);
});
test('modder: verdamping verlaagt de score en brondata blijft intact', () => {
  const wet = hourly(168, { precipitation: Array(168).fill(0.2) });
  const dry = structuredClone(wet); dry.et0_fao_evapotranspiration.fill(0.4);
  const snapshot = structuredClone(wet); assert.ok(mud(dry).score < mud(wet).score); assert.deepEqual(wet,snapshot);
});
test('modder: oude winterregen blijft langer aanwezig dan bij hoge ET0', () => {
  const cold = hourly(); cold.precipitation.fill(1,0,96);
  const warm = structuredClone(cold); warm.et0_fao_evapotranspiration.fill(0.3);
  assert.ok(mud(cold).score > mud(warm).score);
});
test('modder: natte vorst en opdooi krijgen aparte signalen', () => {
  const h = hourly(); h.soil_moisture_0_to_1cm.fill(0.46); h.soil_moisture_1_to_3cm.fill(0.46); h.soil_moisture_3_to_9cm.fill(0.46);
  h.precipitation[167] = 1; h.temperature_2m[167] = 0.5;
  assert.equal(mud(h).frozen,true); assert.equal(mud(h).level,'frozen');
  h.temperature_2m[167] = 1.5; h.temperature_2m[166] = 0;
  assert.equal(mud(h).thaw_mud,true); assert.equal(mud(h).frozen,false);
  const thaw = mud(h).score; h.temperature_2m[166] = 2;
  assert.equal(thaw - mud(h).score,15);
});
test('modder: verzadiging begrenst score tot honderd', () => {
  const h = hourly(168,{ precipitation: Array(168).fill(20), soil_moisture_0_to_1cm: Array(168).fill(1) });
  assert.equal(computeMudAtIndex(h,167,1.2,'leem').score,100);
});
test('modder: korte of ontbrekende reeksen leveren eindige waarden', () => {
  for (const h of [{},hourly(1),hourly(2,{precipitation:[null,NaN]})]) {
    const m = computeMudAtIndex(h,0,1,'zandgrond'); assert.ok(Number.isFinite(m.score)); assert.ok(m.score >= 0 && m.score <= 100);
  }
});

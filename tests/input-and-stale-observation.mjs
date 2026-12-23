// Bewust afzonderlijk: deze regressietests tonen twee nog niet opgeloste fouten.
// Plaats deze map naast tests/ en public/; run expliciet zoals beschreven in README.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { geocodeLocations } from '../public/engine.js';
import { loadEngine } from '../tests/engine.mjs';

test('BUG: geocoding mag ontbrekende coördinaten niet omzetten naar 0,0', async t => {
  t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>({results:[
    {name:'Geen coördinaten',latitude:null,longitude:null},
    {name:'Lege coördinaten',latitude:'',longitude:''},
    {name:'Wel geldig',latitude:0,longitude:0},
  ]})}));
  assert.deepEqual(await geocodeLocations('Test'),[
    {name:'Wel geldig',admin1:'',country:'',country_code:'',lat:0,lon:0},
  ]);
});
test('BUG: vochtigheid van urenoude KMI-waarneming mag actuele vochtigheid niet verhogen', () => {
  const e=loadEngine();
  const times=['2026-06-01T06:00','2026-06-01T10:00'];
  const hourly={precipitation:[0,0],relative_humidity_2m:[60,60]};
  e.applyKmiObservations(hourly,times,times[1],{hours:[{time:times[0],humidity_pct:99,precip_mm:0}]});
  assert.equal(hourly.relative_humidity_2m[1],60);
});

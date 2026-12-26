import test from 'node:test';
import assert from 'node:assert/strict';
import { geocodeLocations } from '../public/engine.js';

test('geocoding validates and normalizes API results', async t => {
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old;});
  let requested;
  globalThis.fetch=async (url)=>{requested=new URL(url);return {ok:true,json:async()=>({results:[{name:'Leuven',latitude:50.87923,longitude:4.70098,country_code:'BE'}, {name:'Broken',latitude:'oops',longitude:4},{latitude:1,longitude:2}]})};};
  const results=await geocodeLocations(' Leuven ', 'nl');
  assert.equal(requested.searchParams.get('name'),'Leuven');
  assert.equal(requested.searchParams.get('count'),'6');
  assert.deepEqual(results,[{name:'Leuven',admin1:'',country:'',country_code:'BE',lat:50.8792,lon:4.701}]);
});
test('unsupported geocoding language falls back to English',async t=>{
  const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;});
  let lang;
  globalThis.fetch=async url=>{lang=new URL(url).searchParams.get('language');return {ok:true,json:async()=>({results:[]})};};
  assert.deepEqual(await geocodeLocations('Gent','xx'),[]);assert.equal(lang,'en');
});
test('geocoding HTTP failures propagate rather than pretending no matches',async t=>{
  const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;});
  globalThis.fetch=async()=>({ok:false,status:503});
  await assert.rejects(geocodeLocations('Leuven'),/HTTP 503/);
});

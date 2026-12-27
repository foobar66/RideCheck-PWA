import test from 'node:test';
import assert from 'node:assert/strict';
import { computeOffroadScore, computeOnroadScore } from '../public/engine.js';
import { loadEngine, slots, sun } from './engine.mjs';
const e = loadEngine();
const off = (s,i=0,h=2) => e.computeWindowOffroadScore(s,i,h,sun,'06:00','20:00');
const on = (s,i=0,h=2,days=new Map()) => e.computeWindowOnroadScore(s,i,h,sun,'06:00','20:00',days);
const road = (overrides={}) => { const a={p:0,r3:0,r6:0,r12:0,r24:0,t:15,h:60,s:300,w:10,g:false,v:10000,u:0,d:0,wmo:-1,...overrides}; return computeOnroadScore(a.p,a.r3,a.r6,a.r12,a.r24,a.t,a.h,a.s,a.w,a.g,a.v,a.u,a.d,a.wmo); };
test('offroad: ideale rit 100; onafhankelijke straf voor windstoten en koude', () => {
  assert.equal(computeOffroadScore(0,false,0,10,false,15),100);
  assert.equal(computeOffroadScore(0,false,0,10,true,15),90);
  assert.equal(computeOffroadScore(0,false,0,10,false,1.9),90);
});
test('offroad: modderdrempels 45, 60 en 75', () => {
  for (const [m,expected] of [[9,94],[10,89],[19,88],[20,79],[39,76],[40,59],[45,59],[59,59],[60,55],[74,46],[75,41]]) assert.equal(computeOffroadScore(m,false,0,10,false,15),expected);
});
test('offroad: natte vorst kost 18 punten vanaf modderscore 35', () => {
  assert.equal(computeOffroadScore(35,false,0,10,false,15)-computeOffroadScore(35,true,0,10,false,15),18);
  assert.equal(computeOffroadScore(34,false,0,10,false,15),computeOffroadScore(34,true,0,10,false,15));
});
test('onroad: ideale rit en mistdrempels', () => {
  assert.equal(road(),100); assert.equal(road({v:499}),88); assert.equal(road({v:500}),94); assert.equal(road({v:1000}),100);
});
test('onroad: dagregen begrenst score op 90 of 85', () => {
  assert.equal(road({d:0.499}),100); assert.equal(road({d:0.5}),90); assert.equal(road({d:1}),85);
});
test('onroad: actieve regen begrenst score op 58 vanaf 0.2 mm', () => assert.equal(road({p:0.2}),58));
test('onroad: vocht rond het vriespunt voorkomt ideaal advies', () => {
  assert.equal(road({t:1,h:90}),35); assert.equal(road({t:1,h:60}),90);
});
test('onroad: §5.2 pariteit voor dauw (r24>=0.2 / r12>=0.1) en motregen-WMO', () => {
  // Verzadigde lucht met lage zon + lichte recente regen: roadPenalty=10, air=-3, cap=79
  assert.equal(road({h:95,s:50,r24:0.2}),79);
  assert.equal(road({h:95,s:50,r12:0.1}),79);
  assert.equal(road({h:95,s:50,r24:0.19,r12:0.09,w:12}),100);
  // Optionele WMO-motregencodes (51 = licht, 53/55 = zwaar)
  assert.equal(road({wmo:51}),79);                 // light drizzle -> roadPenalty 10, cap 79
  assert.equal(road({wmo:51,h:88}),79);            // light drizzle + hum>=88 -> roadPenalty 14, cap 79
  assert.equal(road({wmo:53,h:85}),68);            // heavy drizzle + hum>=85 -> roadPenalty 32, cap 68
  assert.equal(road({wmo:51,t:1,h:80}),35);        // light drizzle bij <=1°C -> ijzelkans 55 + koude 10 = 35
});
test('scores blijven tussen nul en honderd bij extreme geldige omstandigheden', () => {
  assert.equal(computeOffroadScore(100,true,20,150,true,-10),0);
  assert.equal(road({p:20,t:-10,h:100,w:150,g:true,v:50,u:14,d:10}),0);
});
test('vensters: volledig aansluitende uren krijgen scores', () => { assert.equal(off(slots()),100); assert.equal(on(slots()),100); });
test('vensters: gaten en dubbele uren worden afgewezen', () => {
  for (const time of ['2026-06-01T12:00','2026-06-01T10:00']) { const s=slots(); s[1].time=time; assert.equal(off(s),null); assert.equal(on(s),null); }
});
test('vensters: ongeldige index, duur of onvoldoende uren is null', () => {
  for (const [i,h] of [[-1,2],[0,0],[0,1.5],[1.5,2],[3,2],[0,5]]) { assert.equal(off(slots(),i,h),null); assert.equal(on(slots(),i,h),null); }
});
test('vensters: overgang over middernacht en jaargrens sluit aan', () => {
  const s=[{time:'2026-12-31T23:00'},{time:'2027-01-01T00:00'}]; assert.equal(e.hasContiguousWindow(s,0,2),true);
});
test('vensters: ontbrekende temperatuur en regen zijn niet hetzelfde als goed weer', () => {
  for (const [field,penalty] of [['temp_c',25],['precip_mm',15]]) {
    const s=slots(); s[1][field]=null; assert.equal(off(s),100-penalty); assert.equal(on(s),100-penalty);
  }
  const s=slots(); s[1].temp_c=null; s[1].precip_mm=null; assert.equal(off(s),60); assert.equal(on(s),60);
});
test('vensters: regen en windstoten aan het einde tellen mee', () => {
  const s=slots(); s[1].precip_mm=1; s[1].wind.gusts_kmh=45;
  assert.equal(off(s),49); assert.ok(on(s) <= 58);
});
test('daglicht: vertrek bij zonsopgang en einde bij zonsondergang toegestaan', () => {
  const s=slots(1); s[0].time='2026-06-01T06:00'; assert.equal(e.slotWindowDark(s,0,1,sun,'06:00','20:00'),false);
  s[0].time='2026-06-01T19:00'; assert.equal(e.slotWindowDark(s,0,1,sun,'06:00','20:00'),false);
  assert.equal(e.slotWindowDark(s,0,2,sun,'06:00','20:00'),true);
});
test('daglicht: duisternis kost tien punten op beide rijtypes', () => {
  const s=slots(2); s[0].time='2026-06-01T05:00'; s[1].time='2026-06-01T06:00'; assert.equal(off(s,0,1),90); assert.equal(on(s,0,1),90);
});
test('modelonzekerheid: radar telt niet als onafhankelijk regenmodel', () => {
  assert.equal(e.countWetModels({radar:1,knmi:0.2,icon:0.19,arome:null}),1);
  const s=slots(); s[0].precip_models={knmi:0.2,icon:0.3}; assert.equal(on(s),86);
});

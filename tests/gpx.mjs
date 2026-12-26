import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { kmhToBft } from '../public/engine.js';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
function block(start,end){
  const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
  if(a<0||b<0) throw new Error(`GPX-testhulp: bronfunctie niet gevonden (${start}). Controleer de nieuwe app.js-structuur.`);
  return source.slice(a,b);
}
// Laad echte, aaneengesloten functiedefinities; start geen browserinterface.
export function loadGpx(overrides={}){
  const context=vm.createContext({
    COMPASS_16:['N','NNO','NO','ONO','O','OZO','ZO','ZZO','Z','ZZW','ZW','WZW','W','WNW','NW','NNW'],
    kmhToBft,isEn:()=>false,gpxSegStepKm:10,gpxMudState:{key:null,hourlyList:[]},...overrides,
  });
  vm.runInContext(block('function formatHmMinutes(', 'function dayOfYearFromStr(')+'\n'+block('function gpxHaversine(', 'function detectBikeFromGpxDoc(')+'\n'+block('function computeGpxWindBreakdown(', 'function getGpxQuarterFeel('),context,{filename:'public/app.js (GPX-functies)'});
  return context;
}

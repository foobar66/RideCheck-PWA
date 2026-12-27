import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { kmhToBft } from '../public/engine.js';
const gpxGeometrySource=readFileSync(new URL('../public/js/gpx-geometry.js',import.meta.url),'utf8');
const gpxWindSource=readFileSync(new URL('../public/js/gpx-wind.js',import.meta.url),'utf8');
const gpxRouteSource=readFileSync(new URL('../public/js/gpx-route.js',import.meta.url),'utf8');
const gpxSurfaceSource=readFileSync(new URL('../public/js/gpx-surface.js',import.meta.url),'utf8');
const gpxMudSource=readFileSync(new URL('../public/js/gpx-mud.js',import.meta.url),'utf8');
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
  vm.runInContext(gpxGeometrySource,context,{filename:'public/js/gpx-geometry.js'});
  vm.runInContext(gpxWindSource,context,{filename:'public/js/gpx-wind.js'});
  vm.runInContext(gpxRouteSource,context,{filename:'public/js/gpx-route.js'});
  vm.runInContext(gpxSurfaceSource,context,{filename:'public/js/gpx-surface.js'});
  vm.runInContext(gpxMudSource,context,{filename:'public/js/gpx-mud.js'});
  vm.runInContext(block('function formatHmMinutes(', 'function isSunnyEnoughForGlare(')+'\n'+block('function gpxDegToCompass(', 'function detectBikeFromGpxDoc(')+'\n'+block('function computeGpxWindBreakdown(', 'function getGpxQuarterFeel('),context,{filename:'public/app.js (GPX-functies)'});
  return context;
}

// Kleine DOM- en klokstub voor regressies van de echte public/app.js.
// De applicatiecode wordt niet aangepast: alleen de automatische bootstrap wordt niet gestart.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadEngine } from "./engine.mjs";

export const NOW = Date.parse("2026-06-15T07:00:00Z");
export const scorePenaltiesSource = readFileSync(new URL("../public/js/score-penalties.js", import.meta.url), "utf8");
export const scoreCapsSource = readFileSync(new URL("../public/js/score-caps.js", import.meta.url), "utf8");
export const conversionsSource = readFileSync(new URL("../public/js/conversions.js", import.meta.url), "utf8")
  .replace(/^export\s*\{[\s\S]*?\};?\s*$/gm, "");
export const rideWindowSource = readFileSync(new URL("../public/js/ride-window.js", import.meta.url), "utf8")
  .replace(/^export\s*\{[\s\S]*?\};?\s*$/gm, "");
export const rideRainSource = readFileSync(new URL("../public/js/ride-rain.js", import.meta.url), "utf8")
  .replace(/^import\s*\{[\s\S]*?\}\s*from\s*["'][^"']+["'];?\s*$/gm, "")
  .replace(/^export\s*\{[\s\S]*?\};?\s*$/gm, "");
export const weatherExtremesSource = readFileSync(new URL("../public/js/weather-extremes.js", import.meta.url), "utf8");
export const asphaltSource = readFileSync(new URL("../public/js/asphalt.js", import.meta.url), "utf8");
export const gpxGeometrySource = readFileSync(new URL("../public/js/gpx-geometry.js", import.meta.url), "utf8");
export const solarSource = readFileSync(new URL("../public/js/solar.js", import.meta.url), "utf8");
export const gpxWindSource = readFileSync(new URL("../public/js/gpx-wind.js", import.meta.url), "utf8");
export const gpxRouteSource = readFileSync(new URL("../public/js/gpx-route.js", import.meta.url), "utf8");
export const gpxSurfaceSource = readFileSync(new URL("../public/js/gpx-surface.js", import.meta.url), "utf8");
export const gpxMudSource = readFileSync(new URL("../public/js/gpx-mud.js", import.meta.url), "utf8");
export const gpxDeparturesSource = readFileSync(new URL("../public/js/gpx-departures.js", import.meta.url), "utf8");
export const gpxElevationSource = readFileSync(new URL("../public/js/gpx-elevation.js", import.meta.url), "utf8");
export const gpxSurfaceViewSource = readFileSync(new URL("../public/js/gpx-surface-view.js", import.meta.url), "utf8");
export const gpxPoisViewSource = readFileSync(new URL("../public/js/gpx-pois-view.js", import.meta.url), "utf8");
export const gpxMapViewSource = readFileSync(new URL("../public/js/gpx-map-view.js", import.meta.url), "utf8");
export const infoModalsViewSource = readFileSync(new URL("../public/js/info-modals-view.js", import.meta.url), "utf8");
export const prefsModalViewSource = readFileSync(new URL("../public/js/prefs-modal-view.js", import.meta.url), "utf8");
export const plannerViewSource = readFileSync(new URL("../public/js/planner-view.js", import.meta.url), "utf8");
export const gpxModalViewSource = readFileSync(new URL("../public/js/gpx-modal-view.js", import.meta.url), "utf8");
export const dashboardViewSource = readFileSync(new URL("../public/js/dashboard-view.js", import.meta.url), "utf8");
export const appSource = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");

export function makeElement(id = "") {
  const handlers = new Map(), classes = new Set(), children = [];
  return {
    id, value: "", innerHTML: "", textContent: "", style: {}, dataset: {}, disabled: false,
    children, handlers,
    classList: {
      contains: c => classes.has(c), add: c => classes.add(c),
      remove: c => classes.delete(c), toggle: c => classes.has(c) ? (classes.delete(c), false) : (classes.add(c), true),
    },
    setAttribute() {}, removeAttribute() {}, focus() {}, blur() {}, remove() {},
    appendChild(child) { children.push(child); },
    prepend(child) { children.unshift(child); },
    querySelectorAll: () => [], querySelector: () => null,
    addEventListener(name, callback) {
      if (!handlers.has(name)) handlers.set(name, []);
      handlers.get(name).push(callback);
    },
    dispatch(name, extra = {}) {
      const callbacks = handlers.get(name) || [];
      assert.ok(callbacks.length, `Geen ${name}-handler op #${id}`);
      for (const cb of [...callbacks]) cb({ target: this, preventDefault() {}, stopPropagation() {}, ...extra });
    },
  };
}

export function loadAppRuntime({ now = NOW, stored = {}, privateHost = false } = {}) {
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const store = new Map(Object.entries(stored));
  const nodes = new Map();
  const element = id => {
    if (!nodes.has(id)) nodes.set(id, makeElement(id));
    return nodes.get(id);
  };
  const doc = {
    documentElement: { dataset: privateHost ? { mode: "private" } : {} }, hidden: false,
    getElementById: id => id === "transientLoadError"
      ? element("app").children.find(c => c.id === id) || null
      : element(id),
    createElement: tag => makeElement(tag), querySelector: () => null,
    querySelectorAll: () => [], addEventListener() {},
  };
  const ctx = vm.createContext({
    console, Intl, Date: FixedDate, URL, URLSearchParams, AbortController, DOMException,
    document: doc, navigator: { language: "nl" },
    window: { addEventListener() {}, location: { search: "", reload() {} } },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k,v) => store.set(k,String(v)), removeItem: k => store.delete(k) },
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    fetch: async () => { throw new Error("Onverwachte netwerkcall in offline test"); }
  });
  const boot = appSource.lastIndexOf("loadLanguageDict(lang).then(");
  assert.ok(boot > 0, "Bootstrap van app.js niet gevonden; pas de testhulp aan.");
  vm.runInContext(scorePenaltiesSource, ctx, { filename: "public/js/score-penalties.js" });
  vm.runInContext(scoreCapsSource, ctx, { filename: "public/js/score-caps.js" });
  vm.runInContext(conversionsSource, ctx, { filename: "public/js/conversions.js" });
  vm.runInContext(rideWindowSource, ctx, { filename: "public/js/ride-window.js" });
  vm.runInContext(rideRainSource, ctx, { filename: "public/js/ride-rain.js" });
  vm.runInContext(weatherExtremesSource, ctx, { filename: "public/js/weather-extremes.js" });
  vm.runInContext(asphaltSource, ctx, { filename: "public/js/asphalt.js" });
  vm.runInContext(gpxGeometrySource, ctx, { filename: "public/js/gpx-geometry.js" });
  vm.runInContext(solarSource, ctx, { filename: "public/js/solar.js" });
  vm.runInContext(gpxWindSource, ctx, { filename: "public/js/gpx-wind.js" });
  vm.runInContext(gpxRouteSource, ctx, { filename: "public/js/gpx-route.js" });
  vm.runInContext(gpxSurfaceSource, ctx, { filename: "public/js/gpx-surface.js" });
  vm.runInContext(gpxMudSource, ctx, { filename: "public/js/gpx-mud.js" });
  vm.runInContext(gpxDeparturesSource, ctx, { filename: "public/js/gpx-departures.js" });
  vm.runInContext(gpxElevationSource, ctx, { filename: "public/js/gpx-elevation.js" });
  vm.runInContext(gpxSurfaceViewSource, ctx, { filename: "public/js/gpx-surface-view.js" });
  vm.runInContext(gpxPoisViewSource, ctx, { filename: "public/js/gpx-pois-view.js" });
  vm.runInContext(gpxMapViewSource, ctx, { filename: "public/js/gpx-map-view.js" });
  vm.runInContext(infoModalsViewSource, ctx, { filename: "public/js/info-modals-view.js" });
  vm.runInContext(prefsModalViewSource, ctx, { filename: "public/js/prefs-modal-view.js" });
  vm.runInContext(plannerViewSource, ctx, { filename: "public/js/planner-view.js" });
  vm.runInContext(gpxModalViewSource, ctx, { filename: "public/js/gpx-modal-view.js" });
  vm.runInContext(dashboardViewSource, ctx, { filename: "public/js/dashboard-view.js" });
  vm.runInContext(appSource.slice(0, boot), ctx, { filename: "public/app.js" });
  const run = code => vm.runInContext(code, ctx);
  const set = (name, value) => { ctx.__arg = value; run(`${name} = __arg`); delete ctx.__arg; };
  return { ctx, run, set, element, store, nodes };
}

export function makePayload({ now = NOW, tz = "Europe/Brussels" } = {}) {
  const e = loadEngine();
  const time = Array.from({length: 312}, (_, i) =>
    new Date(Date.parse("2026-06-08T00:00Z") + i*3600000).toISOString().slice(0,16));
  const fill = v => time.map(() => v);
  const dates = Array.from({length: 13}, (_, i) => `2026-06-${String(8+i).padStart(2,"0")}`);
  const raw = {
    timezone: tz,
    hourly: {
      time, temperature_2m: fill(18), apparent_temperature: fill(17), relative_humidity_2m: fill(60),
      precipitation: fill(0), weather_code: fill(2), wind_speed_10m: fill(10), wind_gusts_10m: fill(20),
      wind_direction_10m: fill(270), uv_index: fill(2), shortwave_radiation: fill(300), visibility: fill(10000),
      et0_fao_evapotranspiration: fill(0), soil_moisture_0_to_1cm: fill(0.18),
      soil_moisture_1_to_3cm: fill(0.18), soil_moisture_3_to_9cm: fill(0.18),
    },
    daily: {
      time: dates, sunrise: dates.map(d => d+"T06:00"), sunset: dates.map(d => d+"T21:00"),
      temperature_2m_min: dates.map(()=>10), temperature_2m_max: dates.map(()=>20),
      wind_speed_10m_max: dates.map(()=>10)
    }
  };
  const pos = {id:"grimbergen", name:"Grimbergen", lat:50.934, lon:4.372, soilFactor:1, soilType:"zandleem"};
  const loc = e.buildLocationPayload(pos, raw, e.getNowPartsForTimeZone(tz,new Date(now)), null, null, null, []);
  return { generated_at: new Date(now).toISOString(), timezone: tz, default_location: "grimbergen",
    location_order:["grimbergen"], locations:{grimbergen:loc}, garmin_routes:[], ai_briefing:null };
}

export function installPayload(app, payload = makePayload()) {
  app.set("appData",payload);
  app.run("selectedLoc = appData.default_location; selectedSlotIdx = 0; rideHours = 2;");
  return payload.locations[payload.default_location];
}

// Real GPX routebuilding/rendering; only external map/route requests are suppressed.
export function setupGpx(app, payload = makePayload()) {
  const loc = installPayload(app,payload);
  app.run(`
    gpxData = buildGpxFromPoints([
      {lat:50.934,lon:4.372,ele:40,ts:null,newSeg:true,segIdx:0},
      {lat:51.10,lon:4.372,ele:45,ts:null,newSeg:false,segIdx:0},
      {lat:51.13,lon:4.372,ele:40,ts:null,newSeg:false,segIdx:0}
    ], 'Test route', 'test.gpx');
    gpxBike = "road"; gpxData.avgSpeedKmh = gpxData.totalDistKm / 2;
    gpxSlotIdx = 0; gpxStartTime = null;
    ensureGpxSurface=()=>{}; ensureGpxMudProfile=()=>{};
  `);
  return loc;
}

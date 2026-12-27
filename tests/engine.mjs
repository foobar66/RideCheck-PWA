import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Alleen de import/export-syntax wordt aangepast; alle functies komen uit de echte broncode.
const stripModuleSyntax = (src) => src
  .replace(/^import\s*\{[\s\S]*?\}\s*from\s*["'][^"']+["'];?\s*$/gm, '')
  .replace(/^export\s*\{[\s\S]*?\};?\s*$/gm, '')
  .replace(/^export\s+/gm, '');
const conversionsSource = stripModuleSyntax(readFileSync(new URL('../public/js/conversions.js', import.meta.url), 'utf8'));
const rideWindowSource = stripModuleSyntax(readFileSync(new URL('../public/js/ride-window.js', import.meta.url), 'utf8'));
const rideRainSource = stripModuleSyntax(readFileSync(new URL('../public/js/ride-rain.js', import.meta.url), 'utf8'));
const source = stripModuleSyntax(readFileSync(new URL('../public/engine.js', import.meta.url), 'utf8'));
export function loadEngine(overrides = {}) {
  const context = vm.createContext({
    URL, URLSearchParams, AbortController, DOMException, setTimeout, clearTimeout,
    fetch: async () => { throw new Error('Onverwachte netwerkcall: voeg een mock toe'); },
    ...overrides,
  });
  vm.runInContext(conversionsSource, context, { filename: 'public/js/conversions.js' });
  vm.runInContext(rideWindowSource, context, { filename: 'public/js/ride-window.js' });
  vm.runInContext(rideRainSource, context, { filename: 'public/js/ride-rain.js' });
  vm.runInContext(source, context, { filename: 'public/engine.js' });
  return context;
}
export const plain = value => JSON.parse(JSON.stringify(value));
export function hourly(length = 168, overrides = {}) {
  const fill = value => Array(length).fill(value);
  return {
    precipitation: fill(0), et0_fao_evapotranspiration: fill(0),
    soil_moisture_0_to_1cm: fill(0.18), soil_moisture_1_to_3cm: fill(0.18),
    soil_moisture_3_to_9cm: fill(0.18), temperature_2m: fill(15),
    wind_speed_10m: fill(10), wind_gusts_10m: fill(20), wind_direction_10m: fill(270),
    ...overrides,
  };
}
export function slots(length = 4, overrides = {}) {
  return Array.from({ length }, (_, i) => ({
    time: `2026-06-01T${String(10 + i).padStart(2, '0')}:00`,
    temp_c: 15, humidity_pct: 60, precip_mm: 0, solar_wm2: 300,
    visibility_m: 10000, weather: { code: 0 },
    mud: { score: 0, frozen: false, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0 },
    wind: { speed_kmh: 10, gusts_kmh: 20 }, ...overrides,
  }));
}
export const sun = { '2026-06-01': { sunrise: '06:00', sunset: '20:00' } };

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const appSrc = fs.readFileSync(
  path.join(import.meta.dirname, "..", "public", "app.js"),
  "utf8"
);

function loadPrefsHelpers(stored = null) {
  const start = appSrc.indexOf("const PREFS_KEY = ");
  const end = appSrc.indexOf("function renderPrefsModal()");
  assert.ok(start > 0 && end > start, "PREFS helpers not found in app.js");
  const snippet = appSrc.slice(start, end);

  const store = new Map();
  if (stored !== null) store.set("ridecheck_weather_prefs_v1", JSON.stringify(stored));

  const ctx = vm.createContext({
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
    tr: (nl) => nl,
  });
  vm.runInContext(
    `${snippet}\nthis.api = { PREFS_KEY, PREFS_PRESETS, loadWeatherPrefs, saveWeatherPrefs, evaluateWeatherPrefs };`,
    ctx
  );
  return { ...ctx.api, store };
}

test("weather-prefs: standaard valt terug op allround preset", () => {
  const { loadWeatherPrefs, PREFS_PRESETS } = loadPrefsHelpers();
  assert.deepEqual({ ...loadWeatherPrefs() }, { ...PREFS_PRESETS.allround });
});

test("weather-prefs: saveWeatherPrefs slaat op en wordt teruggelezen", () => {
  const { saveWeatherPrefs, loadWeatherPrefs } = loadPrefsHelpers();
  const custom = {
    maxRainMm: 1.5,
    allowDrizzle: false,
    minFeelsC: -5,
    maxBft: 2,
    maxMud: 20,
    daylightOnly: false,
  };
  saveWeatherPrefs(custom);
  assert.deepEqual({ ...loadWeatherPrefs() }, custom);
});

test("weather-prefs: evaluateWeatherPrefs geeft ok=true binnen alle grenzen", () => {
  const { evaluateWeatherPrefs } = loadPrefsHelpers({
    maxRainMm: 1,
    allowDrizzle: true,
    minFeelsC: 5,
    maxBft: 4,
    maxMud: 50,
    daylightOnly: true,
  });
  const res = evaluateWeatherPrefs({
    rainMm: 0.4,
    feelsC: 8,
    bft: 3,
    mudScore: 40,
    daylightOk: true,
  });
  assert.equal(res.ok, true);
  assert.equal(res.reasons.length, 0);
});

test("weather-prefs: evaluateWeatherPrefs detecteert alle overschreden grenzen", () => {
  const { evaluateWeatherPrefs } = loadPrefsHelpers({
    maxRainMm: 0.5,
    allowDrizzle: true,
    minFeelsC: 10,
    maxBft: 3,
    maxMud: 30,
    daylightOnly: true,
  });
  const res = evaluateWeatherPrefs({
    rainMm: 1.2,
    feelsC: 4,
    bft: 5,
    mudScore: 65,
    daylightOk: false,
  });
  assert.equal(res.ok, false);
  assert.equal(res.reasons.length, 5);
  assert.ok(res.reasons.some((r) => r.includes("regen")));
  assert.ok(res.reasons.some((r) => r.includes("gevoelstemp")));
  assert.ok(res.reasons.some((r) => r.includes("wind")));
  assert.ok(res.reasons.some((r) => r.includes("modder")));
  assert.ok(res.reasons.some((r) => r.includes("daglicht")));
});

test("weather-prefs: allowDrizzle=false meldt motregen onder 0.5 mm", () => {
  const { evaluateWeatherPrefs } = loadPrefsHelpers({
    maxRainMm: 2,
    allowDrizzle: false,
    minFeelsC: null,
    maxBft: null,
    maxMud: null,
    daylightOnly: false,
  });
  const res = evaluateWeatherPrefs({
    rainMm: 0.2,
    feelsC: 12,
    bft: 2,
    mudScore: 10,
    daylightOk: true,
  });
  assert.equal(res.ok, false);
  assert.equal(res.reasons.length, 1);
  assert.ok(res.reasons[0].includes("motregen"));
});

test("weather-prefs: allowDrizzle=false meldt ook motregen bij 0 mm regen (hasDrizzle=true)", () => {
  const { evaluateWeatherPrefs } = loadPrefsHelpers({
    maxRainMm: 2,
    allowDrizzle: false,
    minFeelsC: null,
    maxBft: null,
    maxMud: null,
    daylightOnly: false,
  });
  const res = evaluateWeatherPrefs({
    rainMm: 0,
    hasDrizzle: true,
    feelsC: 12,
    bft: 2,
    mudScore: 10,
    daylightOk: true,
  });
  assert.equal(res.ok, false);
  assert.equal(res.reasons.length, 1);
  assert.ok(res.reasons[0].includes("motregen"));
});

test("weather-prefs: hoofdscherm detecteert motregen ook via precip_models >= 0.1 mm", () => {
  const rideRainSrc = fs.readFileSync(
    path.join(import.meta.dirname, "..", "public", "js", "ride-rain.js"),
    "utf8"
  );
  assert.ok(
    rideRainSrc.includes("function hasRideDrizzleHint(") &&
      rideRainSrc.includes('Object.entries(pm).some(([k, v]) => k !== "radar" && typeof v === "number" && Number.isFinite(v) && v >= 0.1)'),
    "precip_models check for drizzle missing in ride-rain.js"
  );
  assert.ok(
    rideRainSrc.includes("s?.weather?.text || s?.weather?.label"),
    "weather.text drizzle check missing in ride-rain.js"
  );
  assert.ok(
    appSrc.includes("hasDrizzle: hasRideDrizzleHint("),
    "evaluateWeatherPrefs must use centralized hasRideDrizzleHint"
  );
});

test("weather-prefs: UI-markup is beschikbaar zonder private-only gate", () => {
  const html = fs.readFileSync(
    path.join(import.meta.dirname, "..", "public", "index.html"),
    "utf8"
  );
  assert.ok(html.includes('id="prefsBtn"'));
  assert.ok(html.includes('id="prefsModal"'));
  assert.ok(!html.includes("#prefsBtn { display: none; }"));
});

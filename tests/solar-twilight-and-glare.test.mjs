import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { loadFrontendScripts } from "./_helpers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "../public");
const frontendSrc = loadFrontendScripts(path.join(PUBLIC_DIR, "index.html")).join("\n");

function extractFn(src, name) {
  const m = new RegExp(`function\\s+${name}\\s*\\(`).exec(src);
  if (!m) throw new Error(`Function not found: ${name}`);
  const i = src.indexOf("{", src.indexOf(")", m.index));
  let depth = 0;
  let j = i;
  for (; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  return src.slice(m.index, j + 1);
}

function loadSolarApi(lang = "nl", dict = null) {
  const ctx = vm.createContext({ console, Math, Number, String, Array, Object, Date, RegExp, isFinite, Infinity });
  const names = [
    "hmToMinutes",
    "formatHmMinutes",
    "dayOfYearFromStr",
    "solarDeclinationRad",
    "validLatitude",
    "computeCivilTwilight",
    "computeSolarPosition",
    "isSunnyEnoughForGlare",
    "compass8FromDeg",
    "getSunBoundsForDate",
    "computeRideLowSunWarning",
    "computeGpxLowSunWarning",
    "roundRainMm",
    "isWetRainMm",
    "buildTempSwingTip",
    "buildGearSections",
  ];
  vm.runInContext(
    `
    const lang = ${JSON.stringify(lang)};
    const activeDict = ${JSON.stringify(dict)};
    const activePatterns = (activeDict?.patterns || []).map(([p, r]) => [new RegExp(p), r]);
    const COMPASS_EN_MAP = { N: "N", NO: "NE", O: "E", ZO: "SE", Z: "S", ZW: "SW", W: "W", NW: "NW" };
    const trCompass = (c) => (lang === "nl" ? c : (activeDict?.compass?.[c] || COMPASS_EN_MAP[c] || c));
    function tr(nl, en) {
      if (lang === "nl") return nl;
      if (lang === "en") return en;
      if (activeDict?.strings && Object.prototype.hasOwnProperty.call(activeDict.strings, en)) return activeDict.strings[en];
      for (const [re, repl] of activePatterns) {
        if (re.test(en)) return en.replace(re, repl);
      }
      return en;
    }
    ${names.map(n => extractFn(frontendSrc, n)).join("\n")}
    globalThis.__api = { ${names.join(", ")}, tr, trCompass };
    `,
    ctx
  );
  return ctx.__api;
}

const api = loadSolarApi("nl");

test("hmToMinutes & validLatitude weigeren ongeldige invoer strikt", () => {
  assert.equal(api.hmToMinutes("08:30"), 510);
  assert.equal(api.hmToMinutes("onbekend"), null);
  assert.equal(api.hmToMinutes("25:00"), null);
  assert.equal(api.hmToMinutes("12:60"), null);
  assert.equal(api.hmToMinutes(null), null);

  assert.equal(api.validLatitude(50.9), 50.9);
  assert.equal(api.validLatitude(-33.9), -33.9);
  assert.equal(api.validLatitude(null), null);
  assert.equal(api.validLatitude(""), null);
  assert.equal(api.validLatitude(undefined), null);
  assert.equal(api.validLatitude(95), null);
});

test("computeCivilTwilight berekent realistische schemering en weigert ongeldige/middernacht-grenzen", () => {
  const eq = api.computeCivilTwilight("2026-03-21", 6 * 60 + 42, 18 * 60 + 54, 50.9);
  assert.ok(eq && eq.twilightMins >= 30 && eq.twilightMins <= 38);
  assert.equal(eq.dawnMin, 6 * 60 + 42 - eq.twilightMins);
  assert.equal(eq.duskMin, 18 * 60 + 54 + eq.twilightMins);

  const winter = api.computeCivilTwilight("2026-12-21", 8 * 60 + 42, 16 * 60 + 38, 50.9);
  assert.ok(winter && winter.twilightMins >= 36 && winter.twilightMins <= 44);

  const summer = api.computeCivilTwilight("2026-06-21", 5 * 60 + 28, 21 * 60 + 59, 50.9);
  assert.ok(summer && summer.twilightMins >= 44 && summer.twilightMins <= 56);

  // Ongeldige breedtegraad, omgekeerd tijdpaar of over middernacht -> null
  assert.equal(api.computeCivilTwilight("2026-12-21", 500, 1000, null), null);
  assert.equal(api.computeCivilTwilight("2026-12-21", 1000, 500, 50.9), null);
  assert.equal(api.computeCivilTwilight("2026-06-21", 10, 1430, 50.9), null);
});

test("computeSolarPosition werkt voor noordelijk én zuidelijk halfrond en weigert ongeldige paren", () => {
  const noonN = api.computeSolarPosition("2026-12-21", 12 * 60 + 40, 8 * 60 + 40, 16 * 60 + 40, 50.9);
  assert.ok(noonN && Math.abs(noonN.azDeg - 180) < 1 && noonN.altDeg >= 14 && noonN.altDeg <= 17);

  // Zuidelijk halfrond (Sydney, -33.9°): middagzon in het noorden (~0°/360°)
  const noonS = api.computeSolarPosition("2026-06-21", 12 * 60, 7 * 60, 17 * 60, -33.9);
  assert.ok(noonS && (noonS.azDeg < 2 || noonS.azDeg > 358), `south noon az=${noonS?.azDeg}`);
  assert.ok(noonS.altDeg > 30 && noonS.altDeg < 35, `south winter noon alt=${noonS?.altDeg}`);

  assert.equal(api.computeSolarPosition("2026-12-21", 700, 1000, 500, 50.9), null);
  assert.equal(api.computeSolarPosition("2026-12-21", 700, 500, 1000, ""), null);
});

test("isSunnyEnoughForGlare behandelt ontbrekende code, ontbrekende straling en regencodes correct", () => {
  assert.equal(api.isSunnyEnoughForGlare({ precip_mm: 0, solar_wm2: 0, weather: { code: 0 } }), true);
  assert.equal(api.isSunnyEnoughForGlare({ precip_mm: 0, solar_wm2: 0, weather: { code: null } }), false);
  assert.equal(api.isSunnyEnoughForGlare({ precip_mm: 0, solar_wm2: 120, weather: { code: 61 } }), false);
  assert.equal(api.isSunnyEnoughForGlare({ precip_mm: 0.3, solar_wm2: 200, weather: { code: 1 } }), false);
  assert.equal(api.isSunnyEnoughForGlare({ precip_mm: 0, solar_wm2: 120, weather: { code: 3 } }), true);
});

test("computeRideLowSunWarning kiest aaneengesloten venster en buildGearSections vermijdt dubbele brilregel", () => {
  const loc = {
    lat: 50.9,
    sunrise: "06:45",
    sunset: "18:45",
    daily_sun: { "2026-03-21": { sunrise: "06:45", sunset: "18:45" } },
    slots: [
      { time: "2026-03-21T07:00", precip_mm: 0, solar_wm2: 90, weather: { code: 0 } },
      { time: "2026-03-21T12:00", precip_mm: 0, solar_wm2: 500, weather: { code: 0 } },
      { time: "2026-03-21T17:00", precip_mm: 0, solar_wm2: 110, weather: { code: 0 } },
      { time: "2026-03-21T18:00", precip_mm: 0, solar_wm2: 60, weather: { code: 0 } },
    ],
  };
  // Ochtend (1u laag) + middag (hoog, geen laagstaande zon) + avond (2u laag):
  // moet alleen het langste aaneengesloten avondvenster teruggeven, niet 07:00–18:30!
  const warn = api.computeRideLowSunWarning(loc, 0, 4);
  assert.ok(warn);
  assert.ok(warn.fromHm.startsWith("17:"), `expected evening contiguous window, got ${warn.fromHm}–${warn.toHm}`);

  const gearLowUv = api.buildGearSections(8, 0, 12, 10, 2, 1, false, "dry", null, 70, warn);
  const glassesLines = gearLowUv.equipment.filter(s => /bril/i.test(s));
  assert.equal(glassesLines.length, 1, `expected single glasses line, got: ${JSON.stringify(glassesLines)}`);
});

test("computeGpxLowSunWarning stopt bij forecastgrens en herkent verspreide passages", () => {
  // 20 km westwaarts over 2 uur, maar slechts 1 weerslot beschikbaar -> alleen eerste 10 km tellen mee
  const segs20 = Array.from({ length: 20 }, () => ({ d: 1000, b: 255 }));
  const resPartial = api.computeGpxLowSunWarning(
    { totalDistM: 20000, segs: segs20, startLat: 50.9 },
    "2026-03-21", 17 * 60, 2.0, 6 * 60 + 45, 18 * 60 + 45,
    [{ time: "2026-03-21T17:00", precip_mm: 0, solar_wm2: 120, weather: { code: 0 } }],
    50.9
  );
  assert.ok(resPartial && resPartial.glareKm <= 10.1, `should stop at winSlots coverage, got ${resPartial?.glareKm}`);

  // Verspreide verblinding: km 0-2 west, km 2-18 oost, km 18-20 west -> contiguousSpan = false
  const scatteredSegs = [
    ...Array.from({ length: 2 }, () => ({ d: 1000, b: 255 })),
    ...Array.from({ length: 16 }, () => ({ d: 1000, b: 75 })),
    ...Array.from({ length: 2 }, () => ({ d: 1000, b: 255 })),
  ];
  const resScattered = api.computeGpxLowSunWarning(
    { totalDistM: 20000, segs: scatteredSegs, startLat: 50.9 },
    "2026-03-21", 17 * 60 + 30, 1.0, 6 * 60 + 45, 18 * 60 + 45,
    [{ time: "2026-03-21T17:30", precip_mm: 0, solar_wm2: 120, weather: { code: 0 } }],
    50.9
  );
  assert.ok(resScattered);
  assert.equal(resScattered.contiguousSpan, false);
});

test("FR, DE en ES vertalen alle nieuwe schemering-, verblindings- en kompasteksten zonder Engels lek", () => {
  const samples = [
    "🔦 Departure before sunrise (08:30, twilight from 07:50)",
    "🔦 After sunset (16:40, twilight until 17:20)",
    "🌅 Around dusk (sunset 16:40, twilight until 17:20)",
    "☀️ Full daylight (sunset 16:40, twilight 17:20)",
    "🔦 Departure before sunrise (08:00) and finish after sunset (17:00)",
    "🌅 Close to dusk (sunset 16:40, twilight until 17:20) — bring lights",
    "☀️ Well before sunset (16:40, twilight 17:20)",
    "🔦 Lights needed until km 12 (sunrise 08:00) and from km 95 (sunset 17:00)",
    "🔦 Lights needed from km 42 (sunset 16:40, twilight until 17:20) — depart by 14:30",
    "🕶️ Sunglasses (low sun from W)",
    "Low sun ahead (~4.2 km, km 10–15, W) — sunglasses",
    "Low sun ahead (~4.2 km scattered, W) — sunglasses",
  ];
  for (const lang of ["fr", "de", "es"]) {
    const dict = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, "i18n", `${lang}.json`), "utf8"));
    const lApi = loadSolarApi(lang, dict);
    for (const en of samples) {
      const out = lApi.tr(en, en);
      assert.notEqual(out, en, `${lang} did not translate: ${en}`);
      assert.equal(/twilight|sunset|sunrise|glare|sunglasses|scattered/i.test(out), false, `${lang} leaked English in: ${out}`);
    }
    if (lang === "fr" || lang === "es") {
      assert.equal(lApi.compass8FromDeg(270), "O", `${lang} West should be O`);
      assert.equal(lApi.compass8FromDeg(315), "NO", `${lang} NW should be NO`);
    }
  }
});

test("hasContiguousWindow ondersteunt zomer-/wintertijdovergang en weigert echte gaten", () => {
  const ctx = vm.createContext({ Math, Number, String, Array, Object, Date, Map, Intl, isFinite });
  vm.runInContext(`${extractFn(frontendSrc, "parseSlotTimeParts")}\n${extractFn(frontendSrc, "resolveSlotUtcInstants")}\n${extractFn(frontendSrc, "stepHourlyUtcCandidates")}\n${extractFn(frontendSrc, "resolveHourlyTimesUtc")}\n${extractFn(frontendSrc, "resolveStartUtcCandidates")}\n${extractFn(frontendSrc, "isNextHourlySlot")}\n${extractFn(frontendSrc, "hasContiguousWindow")}\nglobalThis.fn = hasContiguousWindow;`, ctx);
  const fn = ctx.fn;
  assert.equal(fn([{ time: "2026-03-29T01:00" }, { time: "2026-03-29T03:00" }, { time: "2026-03-29T04:00" }], 0, 3), true);
  assert.equal(fn([{ time: "2026-10-25T01:00" }, { time: "2026-10-25T02:00" }, { time: "2026-10-25T02:00" }, { time: "2026-10-25T03:00" }], 0, 4), true);
  assert.equal(fn([{ time: "2026-06-15T10:00" }, { time: "2026-06-15T12:00" }], 0, 2), false);
  assert.equal(fn([{ time: "2026-06-15T01:00" }, { time: "2026-06-15T03:00" }], 0, 2), false);
  assert.equal(fn([{ time: "2026-06-15T02:00" }, { time: "2026-06-15T02:00" }], 0, 2), false);
});

test("computeAsphaltStatus geeft unknown bij ontbrekende neerslagdata en crasht niet op strings", () => {
  const ctx = vm.createContext({ Math, Number, String, Array, Object, isFinite });
  vm.runInContext(`const tr = (nl) => nl;\n${extractFn(frontendSrc, "roundRainMm")}\n${extractFn(frontendSrc, "computeAsphaltDrying")}\n${extractFn(frontendSrc, "classifyAsphalt")}\n${extractFn(frontendSrc, "computeAsphaltMetrics")}\n${extractFn(frontendSrc, "buildAsphaltPresentation")}\n${extractFn(frontendSrc, "computeAsphaltStatus")}\nglobalThis.fn = computeAsphaltStatus;`, ctx);
  const fn = ctx.fn;
  const missing = fn({ temp_c: 18, humidity_pct: 60, solar_wm2: 300, wind: { speed_kmh: 10 }, mud: {} });
  assert.equal(missing.level, "unknown");
  const strRain = fn({ precip_mm: "0.5", temp_c: 12, humidity_pct: 70, solar_wm2: 200, wind: { speed_kmh: 10 }, mud: {} });
  assert.equal(strRain.level, "unknown");
});

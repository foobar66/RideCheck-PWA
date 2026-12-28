import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { loadFrontendScripts } from "./_helpers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "../public");
const PRIVATE_HTML = path.resolve(__dirname, "../../index.html");

const engineSrc =
  fs.readFileSync(path.join(PUBLIC_DIR, "js", "conversions.js"), "utf8") +
  "\n" +
  fs.readFileSync(path.join(PUBLIC_DIR, "js", "ride-window.js"), "utf8") +
  "\n" +
  fs.readFileSync(path.join(PUBLIC_DIR, "js", "ride-rain.js"), "utf8") +
  "\n" +
  fs.readFileSync(path.join(PUBLIC_DIR, "engine.js"), "utf8");

function extractFn(src, name) {
  const m = new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`).exec(src);
  if (!m) throw new Error(`Function not found: ${name}`);
  let i = src.indexOf("{", src.indexOf(")", m.index));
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

function loadFrontendHarness(htmlPath) {
  const frontendSrc = loadFrontendScripts(htmlPath).join("\n");
  const feCtx = vm.createContext({
    console,
    Math,
    Number,
    Date,
    Array,
    Object,
    String,
    Map,
    Intl,
    isFinite,
    Infinity,
  });
  vm.runInContext(
    `
    let lang = "nl";
    const tr = (nl, en) => (lang === "nl" ? nl : en);
    const isEn = () => lang === "en";
    ${[
      "scoreLabel",
      "hmToMinutes",
      "parseSlotTimeParts",
      "resolveSlotUtcInstants",
      "stepHourlyUtcCandidates",
      "resolveHourlyTimesUtc",
      "resolveStartUtcCandidates",
      "utcMsToLocalParts",
      "computeRideEndTime",
      "getRideEndTime",
      "isNextHourlySlot",
      "hasContiguousWindow",
      "computeAsphaltDrying",
      "classifyAsphalt",
      "computeAsphaltMetrics",
      "buildAsphaltPresentation",
      "computeAsphaltStatus",
      "getRideAsphaltSummary",
      "computeWorstAsphaltStatus",
      "computeOffroadScoreDetails",
      "computeOnroadScoreDetails",
      "countWetModels",
      "computeUncertaintyPenaltyFromWetModels",
      "computeWindowUncertaintyPenalty",
      "computeModelUncertaintyPenalty",
      "isWindowDark",
      "addDaysDateStr",
      "isDayPrecipSlot",
      "getDayPrecipSum",
      "computeOffroadRideScore",
      "computeOnroadRideScore",
      "buildTempSwingTip",
      "buildGearSections",
      "determineRecommendedRideType",
      "getRideRainSlots",
      "roundRainMm",
      "isWetRainMm",
      "formatRainMm",
      "getRideRainSummary",
      "isThunderstorm",
      "isFreezingPrecipitation",
      "getSevereWeatherFlags",
      "getSevereWeatherCap",
      "getOffroadScoreCap",
      "getRoadSurfaceCap",
      "getRideRainCap",
      "getDayRainCap",
      "computeRideRainPenalty",
      "computeRideWindPenalty",
      "computeRideGustPenalty",
      "computeCommonRidePenalties",
      "getRideScoreInputs",
      "getRideWeatherExtremes",
      "applySevereWeatherCap",
      "rankRideCandidates",
    ]
      .map((n) => extractFn(frontendSrc, n))
      .join("\n")}
    globalThis.__fe = {
      scoreLabel,
      stepHourlyUtcCandidates,
      resolveStartUtcCandidates,
      hasContiguousWindow,
      getRideRainSlots,
      getRideEndTime,
      isWindowDark,
      computeAsphaltMetrics,
      computeAsphaltStatus,
      computeOffroadRideScore,
      computeOnroadRideScore,
      buildTempSwingTip,
      buildGearSections,
      roundRainMm,
      isWetRainMm,
      rankRideCandidates,
      setLang: (l) => { lang = l; },
    };
  `,
    feCtx
  );
  return feCtx.__fe;
}

const enCtx = vm.createContext({
  console,
  Math,
  Number,
  Date,
  Array,
  Object,
  String,
  isFinite,
  Infinity,
  Map,
  Intl,
});
vm.runInContext(
  `
  ${[
    "safeFloat",
    "roundInt",
    "roundRainMm",
    "isWetRainMm",
    "hmStrToMins",
    "countWetModels",
    "computeUncertaintyPenaltyFromWetModels",
    "computeWindowUncertaintyPenalty",
    "computeOnroadScore",
    "slotAsphaltPenalty",
    "parseSlotTimeParts",
    "resolveSlotUtcInstants",
    "stepHourlyUtcCandidates",
    "resolveHourlyTimesUtc",
    "resolveStartUtcCandidates",
    "utcMsToLocalParts",
    "computeRideEndTime",
    "isNextHourlySlot",
    "hasContiguousWindow",
    "slotWindowDark",
    "computeWindowOffroadScore",
    "computeWindowOnroadScore",
  ]
    .map((n) => extractFn(engineSrc, n))
    .join("\n")}
  globalThis.__en = { roundRainMm, isWetRainMm, computeOnroadScore, slotAsphaltPenalty, stepHourlyUtcCandidates, resolveStartUtcCandidates, isNextHourlySlot, hasContiguousWindow, computeRideEndTime, slotWindowDark, computeWindowOffroadScore, computeWindowOnroadScore };
`,
  enCtx
);
const en = enCtx.__en;

const targets = [{ name: "public PWA", path: path.join(PUBLIC_DIR, "index.html") }];
if (fs.existsSync(PRIVATE_HTML)) {
  targets.push({ name: "private PWA", path: PRIVATE_HTML });
}

for (const target of targets) {
  const fe = loadFrontendHarness(target.path);

  test(`[${target.name}] scoreLabel thresholds (90/80/60/40/20)`, () => {
    fe.setLang("nl");
    const cases = [
      [0, "Zeer slecht"],
      [19, "Zeer slecht"],
      [20, "Slecht"],
      [39, "Slecht"],
      [40, "Matig"],
      [59, "Matig"],
      [60, "Goed"],
      [79, "Goed"],
      [80, "Zeer goed"],
      [89, "Zeer goed"],
      [90, "Uitstekend"],
      [100, "Uitstekend"],
    ];
    for (const [score, expected] of cases) {
      assert.equal(fe.scoreLabel(score), expected, `score=${score}`);
    }
  });

  test(`[${target.name}] Asphalt wet/puddles penalties (-32/-40) and active-rain <= 58 cap`, () => {
    fe.setLang("nl");
    const drySlot = {
      time: "2026-06-15T10:00",
      precip_mm: 0,
      temp_c: 20,
      humidity_pct: 55,
      solar_wm2: 400,
      visibility_m: 10000,
      wind: { speed_kmh: 10, gusts_kmh: 18 },
      weather: { code: 1 },
      mud: { rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0 },
    };
    assert.equal(fe.computeAsphaltStatus(drySlot).penalty, 0);
    assert.equal(en.slotAsphaltPenalty(drySlot), 0);

    const wetSlot = {
      ...drySlot,
      precip_mm: 0,
      temp_c: 8,
      humidity_pct: 88,
      solar_wm2: 20,
      mud: { rain_3h_mm: 0.4, rain_6h_mm: 0.5, rain_12h_mm: 0.5, rain_24h_mm: 0.5 },
    };
    assert.equal(fe.computeAsphaltStatus(wetSlot).penalty, 32);
    assert.equal(en.slotAsphaltPenalty(wetSlot), 32);

    const puddlesSlot = { ...wetSlot, precip_mm: 0.6 };
    assert.equal(fe.computeAsphaltStatus(puddlesSlot).penalty, 40);
    assert.equal(en.slotAsphaltPenalty(puddlesSlot), 40);

    // Wet road with saturated air (12.6°C, 99% RH, 0.3 mm/3h, 3 Bft wind):
    // 100 - 32 (wet) - 3 (>=93% RH on wet road) - 2 (16.5 km/h wind) = 63, capped <= 68.
    assert.equal(en.computeOnroadScore(0, 0.3, 0.4, 0.8, 7.0, 12.6, 99, 55, 16.5, false, 2080, 0, 0), 63);
    const wetBackendLoc = {
      slots: [
        { ...wetSlot, time: "2026-12-25T12:00", onroad_scores: [75, 75] },
        { ...wetSlot, time: "2026-12-25T13:00", onroad_scores: [75, 75] },
      ],
      sunrise: "08:44",
      sunset: "16:40",
      daily_sun: { "2026-12-25": { sunrise: "08:44", sunset: "16:40" } },
      daily_forecast: [{ date: "2026-12-25", precip_sum_mm: 0 }],
    };
    assert.equal(fe.computeOnroadRideScore(wetBackendLoc, 0, 2), 68);

    // Mild winter morning with saturated air (12.4°C, 98% RH, no sun, 0.2 mm/6h, 1.0 mm/12h, 6.7 mm/24h):
    // must stay damp (-14) rather than drying out to 0.
    const saturatedDampSlot = {
      ...drySlot,
      time: "2026-12-25T08:00",
      precip_mm: 0,
      temp_c: 12.4,
      humidity_pct: 98,
      solar_wm2: 0,
      wind: { speed_kmh: 16.9, gusts_kmh: 25 },
      weather: { code: 3 },
      mud: { rain_3h_mm: 0.09, rain_6h_mm: 0.2, rain_12h_mm: 1.0, rain_24h_mm: 6.7 },
    };
    assert.equal(fe.computeAsphaltStatus(saturatedDampSlot).level, "damp");
    assert.equal(fe.computeAsphaltStatus(saturatedDampSlot).penalty, 14);
    assert.equal(en.slotAsphaltPenalty(saturatedDampSlot), 14);
    assert.equal(en.computeOnroadScore(0, 0.09, 0.2, 1.0, 6.7, 12.4, 98, 0, 16.9, false, 4980, 0, 0), 79);
    // Even if a stale cached backend payload has onroad_scores: [90, 90], damp road must cap at <= 79.
    const staleBackendLoc = {
      slots: [
        { ...saturatedDampSlot, time: "2026-12-25T08:00", onroad_scores: [90, 90] },
        { ...saturatedDampSlot, time: "2026-12-25T09:00", onroad_scores: [90, 90] },
      ],
      sunrise: "08:44",
      sunset: "16:40",
      daily_sun: { "2026-12-25": { sunrise: "08:44", sunset: "16:40" } },
      daily_forecast: [{ date: "2026-12-25", precip_sum_mm: 0 }],
    };
    assert.equal(fe.computeOnroadRideScore(staleBackendLoc, 0, 2), 79);

    // Calm saturated dawn (97% RH, low sun, no rain): dew keeps road slightly damp (-10).
    const dewSlot = {
      ...drySlot,
      time: "2026-12-25T08:00",
      precip_mm: 0,
      temp_c: 12.0,
      humidity_pct: 97,
      solar_wm2: 0,
      wind: { speed_kmh: 6, gusts_kmh: 10 },
      weather: { code: 3 },
      mud: { rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0 },
    };
    assert.equal(fe.computeAsphaltStatus(dewSlot).level, "damp");
    assert.equal(fe.computeAsphaltStatus(dewSlot).penalty, 10);
    assert.equal(en.slotAsphaltPenalty(dewSlot), 10);

    const rainWindow = [
      { ...drySlot, time: "2026-06-15T10:00", precip_mm: 0.0 },
      { ...drySlot, time: "2026-06-15T11:00", precip_mm: 0.2 },
      { ...drySlot, time: "2026-06-15T12:00", precip_mm: 0.1 },
    ];
    const loc = {
      slots: rainWindow,
      sunrise: "05:30",
      sunset: "21:55",
      daily_sun: { "2026-06-15": { sunrise: "05:30", sunset: "21:55" } },
      daily_forecast: [{ date: "2026-06-15", precip_sum_mm: 0.3 }],
    };
    const feScore = fe.computeOnroadRideScore(loc, 0, 3);
    const enScore = en.computeWindowOnroadScore(
      rainWindow,
      0,
      3,
      loc.daily_sun,
      "05:30",
      "21:55",
      new Map([["2026-06-15", 0.3]])
    );
    assert.equal(feScore, enScore);
    assert.ok(feScore <= 58, `expected <= 58 with 0.3mm active rain, got ${feScore}`);
  });

  test(`[${target.name}] Engine vs frontend Onroad parity across 2,000 randomized windows`, () => {
    fe.setLang("nl");
    let seed = 42;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    const day = "2026-12-21";

    for (let t = 0; t < 500; t++) {
      const slots = [];
      for (let h = 0; h < 10; h++) {
        const hh = String(7 + h).padStart(2, "0");
        slots.push({
          time: `${day}T${hh}:00`,
          precip_mm: pick([0, 0, 0, 0.1, 0.3, 0.8, 2.0]),
          temp_c: pick([-1, 2, 6, 9, 14, 20]),
          humidity_pct: Math.round(55 + rnd() * 45),
          solar_wm2: pick([0, 80, 150, 300]),
          visibility_m: pick([10000, 10000, 800, 350]),
          wind: { speed_kmh: pick([4, 12, 20, 28]), gusts_kmh: pick([10, 30, 50]) },
          weather: { code: pick([0, 3, 51, 53, 61]) },
          mud: {
            rain_3h_mm: pick([0, 0.2, 1.8]),
            rain_6h_mm: pick([0, 0.5, 3.5]),
            rain_12h_mm: pick([0, 1.0]),
            rain_24h_mm: pick([0, 1.0, 5.0]),
          },
          precip_models: pick([
            { knmi: 0, icon: 0 },
            { knmi: 0.9, icon: 0 },
            { knmi: 0.5, icon: 0.4 },
          ]),
        });
      }
      const dayRain = pick([0, 0.6, 1.5]);
      const loc = {
        slots,
        sunrise: "08:39",
        sunset: "16:37",
        daily_sun: { [day]: { sunrise: "08:39", sunset: "16:37" } },
        daily_forecast: [{ date: day, precip_sum_mm: dayRain }],
      };
      const dayRainMap = new Map([[day, dayRain]]);

      for (const hours of [1, 2, 3, 4]) {
        const start = Math.floor(rnd() * 6);
        const feVal = fe.computeOnroadRideScore(loc, start, hours);
        const enVal = en.computeWindowOnroadScore(slots, start, hours, loc.daily_sun, "08:39", "16:37", dayRainMap);
        assert.equal(feVal, enVal, `mismatch at t=${t}, start=${start}, hours=${hours}`);
      }
    }
  });

  test(`[${target.name}] buildTempSwingTip triggers only when swing >= 5°C`, () => {
    fe.setLang("nl");
    assert.equal(fe.buildTempSwingTip(8, 12, 8, 12), null);
    assert.equal(fe.buildTempSwingTip(null, 12, null, 12), null);

    const warming = fe.buildTempSwingTip(4, 14, 4, 13);
    assert.ok(warming && warming.includes("Start fris"), `unexpected warming tip: ${warming}`);

    const cooling = fe.buildTempSwingTip(5, 14, 14, 6);
    assert.ok(cooling && cooling.includes("Koelt af"), `unexpected cooling tip: ${cooling}`);

    const swing = fe.buildTempSwingTip(5, 12, 8, 9);
    assert.ok(swing && swing.includes("Groot temperatuurverschil"), `unexpected swing tip: ${swing}`);
  });

  test(`[${target.name}] rankRideCandidates +10 dry bonus boundary (exact 10pt diff favors dry, 11pt favors wet)`, () => {
    const mk = (id, score, rain) => ({
      id,
      dateStr: "2026-12-21",
      startMin: 600,
      hasFullWindow: true,
      inDaylight: true,
      rainComplete: true,
      rainTotal: rain,
      offroadScore: score,
      onroadScore: score,
    });
    // Exact 10-point difference: dry 75 (rank 85) vs wet 85 (rank 85) -> dry wins
    const tie = fe.rankRideCandidates([mk("wet85", 85, 0.3), mk("dry75", 75, 0.0)], "best");
    assert.equal(tie[0].id, "dry75");
    // 11-point difference: dry 75 (rank 85) vs wet 86 (rank 86) -> wet wins
    const wetWins = fe.rankRideCandidates([mk("dry75", 75, 0.0), mk("wet86", 86, 0.3)], "best");
    assert.equal(wetWins[0].id, "wet86");
    // Incomplete or non-daylight candidates are excluded
    const filtered = fe.rankRideCandidates([
      { ...mk("bad", 99, 0), hasFullWindow: false },
      { ...mk("dark", 99, 0), inDaylight: false },
      mk("ok", 60, 0),
    ], "best");
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, "ok");
  });

  test(`[${target.name}] Incomplete or non-contiguous window returns null score and missing sun returns null`, () => {
    const oneSlot = [{
      time: "2026-06-15T10:00",
      precip_mm: 0,
      temp_c: 20,
      humidity_pct: 55,
      solar_wm2: 400,
      visibility_m: 10000,
      wind: { speed_kmh: 10, gusts_kmh: 18 },
      weather: { code: 1 },
      mud: { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0 },
    }];
    const loc = {
      slots: oneSlot,
      sunrise: "05:30",
      sunset: "21:55",
      daily_sun: { "2026-06-15": { sunrise: "05:30", sunset: "21:55" } },
      daily_forecast: [{ date: "2026-06-15", precip_sum_mm: 0 }],
    };
    assert.equal(en.computeWindowOffroadScore(oneSlot, 0, 8, loc.daily_sun, "05:30", "21:55"), null);
    assert.equal(en.computeWindowOnroadScore(oneSlot, 0, 8, loc.daily_sun, "05:30", "21:55", new Map()), null);
    assert.equal(fe.computeOffroadRideScore(loc, 0, 8), null);
    assert.equal(fe.computeOnroadRideScore(loc, 0, 8), null);
    assert.equal(en.slotWindowDark(oneSlot, 0, 1, {}, null, null), null);
  });

  test(`[${target.name}] computeOnroadScore and damp-road max-79 cap (dry+fog stays 88, damp <= 79)`, () => {
    // Single-slot engine computeOnroadScore (catches ReferenceError regressions like undefined roadPenalty)
    assert.equal(en.computeOnroadScore(0, 0, 0, 0, 0, 18, 60, 300, 10, false, 10000, 0, 0), 100);
    // Dry road + dense fog (<500m) = 100 - 12 = 88 (NOT capped at 79 because road is dry)
    assert.equal(en.computeOnroadScore(0, 0, 0, 0, 0, 18, 60, 300, 10, false, 300, 0, 0), 88);
    // Damp road (0.6mm in 6h, 76% RH, 8C, 19 km/h wind) capped at 79
    assert.equal(en.computeOnroadScore(0, 0, 0.6, 0.6, 0.6, 8, 76, 50, 19, false, 10000, 0, 0.6), 79);
    // Active rain >= 0.2mm capped at <= 58
    assert.ok(en.computeOnroadScore(0.3, 0.3, 0.3, 0.3, 0.3, 18, 60, 300, 10, false, 10000, 0, 0.3) <= 58);

    // Frontend vs engine parity for damp road cap vs dry+fog
    const dampSlot = {
      time: "2026-06-15T10:00",
      precip_mm: 0,
      temp_c: 8,
      humidity_pct: 76,
      solar_wm2: 50,
      visibility_m: 10000,
      wind: { speed_kmh: 19, gusts_kmh: 25 },
      weather: { code: 2 },
      mud: { score: 25, rain_3h_mm: 0, rain_6h_mm: 0.6, rain_12h_mm: 0.6, rain_24h_mm: 0.6 },
    };
    const fogDrySlot = {
      ...dampSlot,
      temp_c: 18,
      humidity_pct: 60,
      solar_wm2: 300,
      visibility_m: 300,
      wind: { speed_kmh: 10, gusts_kmh: 15 },
      mud: { score: 5, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0 },
    };
    const sun = { "2026-06-15": { sunrise: "05:30", sunset: "21:55" } };
    const dampNext = { ...dampSlot, time: "2026-06-15T11:00", precip_mm: 0 };
    const fogNext = { ...fogDrySlot, time: "2026-06-15T11:00", precip_mm: 0 };
    const dampLoc = { slots: [dampSlot, dampNext], sunrise: "05:30", sunset: "21:55", daily_sun: sun, daily_forecast: [{ date: "2026-06-15", precip_sum_mm: 0.6 }] };
    const fogLoc = { slots: [fogDrySlot, fogNext], sunrise: "05:30", sunset: "21:55", daily_sun: sun, daily_forecast: [{ date: "2026-06-15", precip_sum_mm: 0 }] };

    assert.equal(fe.computeOnroadRideScore(dampLoc, 0, 1), 79);
    assert.equal(en.computeWindowOnroadScore([dampSlot, dampNext], 0, 1, sun, "05:30", "21:55", new Map([["2026-06-15", 0.6]])), 79);
    assert.equal(fe.computeOnroadRideScore(fogLoc, 0, 1), 88);
    assert.equal(en.computeWindowOnroadScore([fogDrySlot, fogNext], 0, 1, sun, "05:30", "21:55", new Map([["2026-06-15", 0]])), 88);
  });

  test(`[${target.name}] buildGearSections accounts for damp air (>=85% RH) and wet roads on leg/knee advice`, () => {
    const dry15 = fe.buildGearSections(15, 0, 12, 10, 2, 3, false, "dry", null, 60);
    assert.ok(dry15.clothing.some((c) => c.includes("Korte broek")), "15C dry should advise shorts");

    const damp15 = fe.buildGearSections(15, 0, 12, 10, 2, 3, false, "dry", null, 90);
    assert.ok(damp15.clothing.some((c) => c.includes("Knie- of beenstukken")), "15C at 90% RH should advise knee/leg warmers");

    const wet15 = fe.buildGearSections(15, 0, 12, 10, 2, 3, false, "wet", null, 70);
    assert.ok(wet15.clothing.some((c) => c.includes("Knie- of beenstukken")), "15C on wet road should advise knee/leg warmers");

    const damp10 = fe.buildGearSections(10, 0, 12, 10, 2, 3, false, "dry", null, 88);
    assert.ok(damp10.clothing.some((c) => c.includes("dunne lange broek")), "10C at 88% RH should advise light tights/leg warmers");
  });

  test(`[${target.name}] Half-up 0.2 mm dryness threshold parity (0.14 vs 0.15 vs 0.10+0.05 vs 0.16)`, () => {
    for (const [val, expectedRound, expectedWet] of [
      [0.14, 0.1, false],
      [0.15, 0.2, true],
      [0.10 + 0.05, 0.2, true],
      [0.16, 0.2, true],
      [0.20, 0.2, true],
    ]) {
      assert.equal(fe.roundRainMm(val), expectedRound);
      assert.equal(en.roundRainMm(val), expectedRound);
      assert.equal(fe.isWetRainMm(val), expectedWet);
      assert.equal(en.isWetRainMm(val), expectedWet);
    }

    const sun = { "2026-06-15": { sunrise: "05:30", sunset: "21:55" } };
    const mk = (t, p) => ({
      time: t,
      precip_mm: p,
      temp_c: 18,
      humidity_pct: 55,
      solar_wm2: 400,
      visibility_m: 10000,
      wind: { speed_kmh: 10, gusts_kmh: 15 },
      weather: { code: 1 },
      mud: { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false },
    });
    for (const [s1, s2, expOn, expOff] of [
      [0, 0.14, 98, 98],
      [0, 0.15, 58, 59],
      [0.10, 0.05, 58, 59],
      [0, 0.16, 58, 59],
    ]) {
      const slots = [mk("2026-06-15T10:00", 0), mk("2026-06-15T11:00", s1), mk("2026-06-15T12:00", s2)];
      const loc = { slots, sunrise: "05:30", sunset: "21:55", daily_sun: sun, daily_forecast: [{ date: "2026-06-15", precip_sum_mm: s1 + s2 }] };
      const dayMap = new Map([["2026-06-15", s1 + s2]]);
      assert.equal(fe.computeOnroadRideScore(loc, 0, 2), expOn);
      assert.equal(en.computeWindowOnroadScore(slots, 0, 2, sun, "05:30", "21:55", dayMap), expOn);
      assert.equal(fe.computeOffroadRideScore(loc, 0, 2), expOff);
      assert.equal(en.computeWindowOffroadScore(slots, 0, 2, sun, "05:30", "21:55"), expOff);
    }
  });

  test(`[${target.name}] Fog on dry road does not mask damp road in another hour (engine parity)`, () => {
    const sun = { "2026-06-15": { sunrise: "05:30", sunset: "21:55" } };
    const fogDry = {
      time: "2026-06-15T10:00",
      precip_mm: 0,
      temp_c: 15,
      humidity_pct: 80,
      solar_wm2: 200,
      visibility_m: 400,
      wind: { speed_kmh: 10, gusts_kmh: 15 },
      weather: { code: 45 },
      mud: { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false },
    };
    const dampClear = {
      time: "2026-06-15T11:00",
      precip_mm: 0,
      temp_c: 15,
      humidity_pct: 80,
      solar_wm2: 200,
      visibility_m: 10000,
      wind: { speed_kmh: 10, gusts_kmh: 15 },
      weather: { code: 51 },
      mud: { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false },
    };
    const tail = { ...dampClear, time: "2026-06-15T12:00", weather: { code: 1 } };
    const slots = [fogDry, dampClear, tail];
    const loc = { slots, sunrise: "05:30", sunset: "21:55", daily_sun: sun, daily_forecast: [{ date: "2026-06-15", precip_sum_mm: 0 }] };
    const dayMap = new Map([["2026-06-15", 0]]);

    // Fog (-12, dry) in hour 1 + light drizzle (-10, damp) in hour 2 -> both engine and frontend cap at 79
    assert.equal(en.computeWindowOnroadScore(slots, 0, 2, sun, "05:30", "21:55", dayMap), 79);
    assert.equal(fe.computeOnroadRideScore(loc, 0, 2), 79);

    // Same window with 94% RH in hour 1 and 25 km/h wind (-9): both engine and frontend apply -3 humid-on-damp penalty -> 76
    const fogHumid = { ...fogDry, humidity_pct: 94, wind: { speed_kmh: 25, gusts_kmh: 30 } };
    const slotsHumid = [fogHumid, dampClear, tail];
    const locHumid = { ...loc, slots: slotsHumid };
    assert.equal(en.computeWindowOnroadScore(slotsHumid, 0, 2, sun, "05:30", "21:55", dayMap), 76);
    assert.equal(fe.computeOnroadRideScore(locHumid, 0, 2), 76);
  });

  test(`[${target.name}] Step 7h.4: getRideEndTime & isWindowDark/slotWindowDark parity across normal, midnight, spring-forward & fall-back`, () => {
    const mk = (t) => ({ time: t });
    const springSlots = [mk("2026-03-29T01:00"), mk("2026-03-29T03:00"), mk("2026-03-29T04:00")];
    const fallSlots = [mk("2026-10-25T01:00"), mk("2026-10-25T02:00"), mk("2026-10-25T02:00"), mk("2026-10-25T03:00")];
    const normalSlots = [mk("2026-06-15T10:00"), mk("2026-06-15T11:00"), mk("2026-06-15T21:00"), mk("2026-06-15T23:00")];
    const nySpringSlots = [mk("2026-03-08T01:00"), mk("2026-03-08T03:00"), mk("2026-03-08T04:00")];

    const cases = [
      // [label, slots, tz, idx, dur, expDate, expHm, expMin, expMid, expDst, expEndUtcIso]
      ["gewone dag 10:00 + 2u", normalSlots, "Europe/Brussels", 0, 2, "2026-06-15", "12:00", 720, false, false, "2026-06-15T10:00:00Z"],
      ["gewone dag 23:00 + 2u", normalSlots, "Europe/Brussels", 3, 2, "2026-06-16", "01:00", 60, true, false, "2026-06-15T23:00:00Z"],
      ["zomertijd 01:00 + 1u", springSlots, "Europe/Brussels", 0, 1, "2026-03-29", "03:00", 180, false, true, "2026-03-29T01:00:00Z"],
      ["zomertijd 01:00 + 2u", springSlots, "Europe/Brussels", 0, 2, "2026-03-29", "04:00", 240, false, true, "2026-03-29T02:00:00Z"],
      ["wintertijd 01:00 + 2u", fallSlots, "Europe/Brussels", 0, 2, "2026-10-25", "02:00", 120, false, true, "2026-10-25T01:00:00Z"],
      ["wintertijd 02:00 zomer + 1u", fallSlots, "Europe/Brussels", 1, 1, "2026-10-25", "02:00", 120, false, true, "2026-10-25T01:00:00Z"],
      ["wintertijd 02:00 winter + 1u", fallSlots, "Europe/Brussels", 2, 1, "2026-10-25", "03:00", 180, false, false, "2026-10-25T02:00:00Z"],
      ["GPX zomertijd 01:00 + 1u30", springSlots, "Europe/Brussels", 0, 1.5, "2026-03-29", "03:30", 210, false, true, "2026-03-29T01:30:00Z"],
      ["NY zomertijd 01:00 + 2u", nySpringSlots, "America/New_York", 0, 2, "2026-03-08", "04:00", 240, false, true, "2026-03-08T08:00:00Z"],
    ];

    for (const [label, sl, tz, idx, dur, expDate, expHm, expMin, expMid, expDst, expEndUtcIso] of cases) {
      const fRes = fe.getRideEndTime({ slots: sl, timezone: tz }, idx, dur);
      const eRes = en.computeRideEndTime(sl, idx, dur, tz);
      assert.ok(fRes && eRes, `${label}: non-null`);
      assert.deepEqual({ ...fRes }, { ...eRes }, `${label}: frontend & engine parity`);
      assert.equal(fRes.endDateStr, expDate, `${label}: endDateStr`);
      assert.equal(fRes.endHm, expHm, `${label}: endHm`);
      assert.equal(fRes.endMin, expMin, `${label}: endMin`);
      assert.equal(fRes.crossesMidnight, expMid, `${label}: crossesMidnight`);
      assert.equal(fRes.crossesDst, expDst, `${label}: crossesDst`);
      assert.equal(fRes.endUtc, Date.parse(expEndUtcIso), `${label}: endUtc`);
    }

    // Midnight crossing starting before sunset (21:00 + 4u -> 01:00 next day, sunset 22:00) MUST be dark in both!
    const juneSun = { "2026-06-15": { sunrise: "05:30", sunset: "22:00" } };
    assert.equal(fe.isWindowDark({ slots: normalSlots, timezone: "Europe/Brussels", daily_sun: juneSun }, 2, 4), true);
    assert.equal(en.slotWindowDark(normalSlots, 2, 4, juneSun, "05:30", "22:00", "Europe/Brussels"), true);
    // Daytime normal slot is light in both
    assert.equal(fe.isWindowDark({ slots: normalSlots, timezone: "Europe/Brussels", daily_sun: juneSun }, 0, 2), false);
    assert.equal(en.slotWindowDark(normalSlots, 0, 2, juneSun, "05:30", "22:00", "Europe/Brussels"), false);
    // Non-existent spring-forward 02:00 slot returns null in both
    const badSpring = [mk("2026-03-29T02:00")];
    assert.equal(fe.getRideEndTime({ slots: badSpring, timezone: "Europe/Brussels" }, 0, 1), null);
    assert.equal(en.computeRideEndTime(badSpring, 0, 1, "Europe/Brussels"), null);

    // Step 7h.4b: exact (unrounded) crossing detection for 59m50s just before DST / midnight
    const dur59m50s = 3590 / 3600;
    const fDstPre = fe.getRideEndTime({ slots: springSlots, timezone: "Europe/Brussels" }, 0, dur59m50s);
    const eDstPre = en.computeRideEndTime(springSlots, 0, dur59m50s, "Europe/Brussels");
    assert.deepEqual({ ...fDstPre }, { ...eDstPre }, "59m50s before DST: frontend & engine parity");
    assert.equal(fDstPre.endHm, "03:00", "59m50s before DST rounds display to 03:00");
    assert.equal(fDstPre.crossesDst, false, "59m50s arrival at 01:59:50 does NOT cross DST");
    assert.equal(fDstPre.crossesMidnight, false);

    const fMidPre = fe.getRideEndTime({ slots: normalSlots, timezone: "Europe/Brussels" }, 3, dur59m50s);
    const eMidPre = en.computeRideEndTime(normalSlots, 3, dur59m50s, "Europe/Brussels");
    assert.deepEqual({ ...fMidPre }, { ...eMidPre }, "59m50s before midnight: frontend & engine parity");
    assert.equal(fMidPre.endHm, "00:00", "59m50s before midnight rounds display to 00:00");
    assert.equal(fMidPre.crossesMidnight, false, "59m50s arrival at 23:59:50 does NOT cross midnight");
    assert.equal(fMidPre.crossesDst, false);
    // Rounding 23:59:50 -> 00:00 next day must STILL be classified dark (not fooled by endMin === 0)!
    assert.equal(fe.isWindowDark({ slots: normalSlots, timezone: "Europe/Brussels", daily_sun: juneSun }, 3, dur59m50s), true);
    assert.equal(en.slotWindowDark(normalSlots, 3, dur59m50s, juneSun, "05:30", "22:00", "Europe/Brussels"), true);
  });

  test(`[${target.name}] Step 7h.5: stepHourlyUtcCandidates frontend & engine parity`, () => {
    const check = (cands, nextSlot, tz, expected) => {
      const fOut = [...fe.stepHourlyUtcCandidates(cands, nextSlot, tz)];
      const eOut = [...en.stepHourlyUtcCandidates(cands, nextSlot, tz)];
      assert.deepEqual(fOut, expected);
      assert.deepEqual(eOut, expected);
    };
    const u00 = Date.parse("2026-10-25T00:00:00Z"); // 02:00 CEST
    const u01 = Date.parse("2026-10-25T01:00:00Z"); // 02:00 CET
    const u02 = Date.parse("2026-10-25T02:00:00Z"); // 03:00 CET
    check([u00, u01], { time: "2026-10-25T02:00" }, "Europe/Brussels", [u01]);
    check([u01], { time: "2026-10-25T02:00" }, "Europe/Brussels", []);
    check([u01], { time: "2026-10-25T03:00" }, "Europe/Brussels", [u02]);
    check([Date.parse("2026-03-29T00:00:00Z")], { time: "2026-03-29T03:00" }, "Europe/Brussels", [Date.parse("2026-03-29T01:00:00Z")]);
    check([Date.parse("2026-06-15T12:00:00Z")], { time: "2026-06-15T16:00" }, "Europe/Brussels", []);
    check([], { time: "2026-06-15T15:00" }, "Europe/Brussels", []);
    check([u01], null, "Europe/Brussels", []);
  });

  test(`[${target.name}] Step 7h.5a: missing second fall-back 02:00 uses consistent UTC start (00:00Z) everywhere`, () => {
    const mk = (t, precip_mm = 0) => ({
      time: t,
      precip_mm,
      temp_c: 12,
      humidity_pct: 70,
      solar_wm2: 100,
      visibility_m: 10000,
      wind: { speed_kmh: 10, gusts_kmh: 15 },
      weather: { code: 1 },
      mud: { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false },
    });
    // Missing second 02:00: [01:00 (23:00Z), 02:00 (00:00Z), 03:00 (02:00Z)] -> gap between index 1 and index 2!
    const gappedFall = [mk("2026-10-25T01:00", 0), mk("2026-10-25T02:00", 0), mk("2026-10-25T03:00", 5.0)];
    const u00 = Date.parse("2026-10-25T00:00:00Z");
    const u01 = Date.parse("2026-10-25T01:00:00Z");
    assert.deepEqual([...fe.resolveStartUtcCandidates(gappedFall, 1, "Europe/Brussels")], [u00]);
    assert.deepEqual([...en.resolveStartUtcCandidates(gappedFall, 1, "Europe/Brussels")], [u00]);
    assert.equal(fe.getRideEndTime({ slots: gappedFall, timezone: "Europe/Brussels" }, 1, 1).endUtc, u01);
    assert.equal(en.computeRideEndTime(gappedFall, 1, 1, "Europe/Brussels").endUtc, u01);
    assert.equal(fe.hasContiguousWindow(gappedFall, 1, 2, "Europe/Brussels"), false);
    assert.equal(en.hasContiguousWindow(gappedFall, 1, 2, "Europe/Brussels"), false);
    assert.deepEqual([...fe.getRideRainSlots({ slots: gappedFall, timezone: "Europe/Brussels" }, 1, 1)], [null]);

    // 1h score at index 1 must treat missing 01:00Z rain slot as missing (-15) rather than using 03:00's 5.0 mm!
    const fallSun = { "2026-10-25": { sunrise: "07:20", sunset: "17:25" } };
    const dayMap = new Map([["2026-10-25", 0]]);
    const loc = { slots: gappedFall, timezone: "Europe/Brussels", sunrise: "07:20", sunset: "17:25", daily_sun: fallSun, daily_forecast: [{ date: "2026-10-25", precip_sum_mm: 0 }] };
    // 100 - 15 (missing precip) - 10 (dark before 07:20) = 75 (if 5.0 mm from 03:00 leaked, score would be <= 58/59!)
    assert.equal(fe.computeOffroadRideScore(loc, 1, 1), 75);
    assert.equal(en.computeWindowOffroadScore(gappedFall, 1, 1, fallSun, "07:20", "17:25", "Europe/Brussels"), 75);
    assert.equal(fe.computeOnroadRideScore(loc, 1, 1), 75);
    assert.equal(en.computeWindowOnroadScore(gappedFall, 1, 1, fallSun, "07:20", "17:25", dayMap, "Europe/Brussels"), 75);

    // Positive lookahead case: sequence starting directly at [02:00 (winter), 03:00] resolves index 0 to 01:00Z -> contiguous!
    const winStart = [mk("2026-10-25T02:00", 0), mk("2026-10-25T03:00", 0)];
    assert.deepEqual([...fe.resolveStartUtcCandidates(winStart, 0, "Europe/Brussels")], [u01]);
    assert.deepEqual([...en.resolveStartUtcCandidates(winStart, 0, "Europe/Brussels")], [u01]);
    assert.equal(fe.hasContiguousWindow(winStart, 0, 2, "Europe/Brussels"), true);
    assert.equal(en.hasContiguousWindow(winStart, 0, 2, "Europe/Brussels"), true);
    assert.equal(fe.getRideRainSlots({ slots: winStart, timezone: "Europe/Brussels" }, 0, 1)[0]?.time, "2026-10-25T03:00");
    // Standalone isNextHourlySlot stays true without sequence context
    assert.equal(en.isNextHourlySlot(mk("2026-10-25T02:00"), mk("2026-10-25T03:00"), "Europe/Brussels"), true);
  });

  test(`[${target.name}] 3-way §5.2 road surface parity: classifyAsphalt ↔ slotAsphaltPenalty ↔ computeOnroadScore`, () => {
    const base = { p: 0, r3: 0, r6: 0, r12: 0, r24: 0, t: 16, h: 60, s: 300, w: 10, vis: 10000, wmo: 1 };
    const mk = (overrides) => ({ ...base, ...overrides });

    // Isolated on/off boundary pairs for EVERY drying, fog, and §5.2 road-surface comparison
    // (catches both stricter and looser threshold shifts in any of the 3 JS implementations)
    const pairs = [
      // Drying factors (solar, wind, temp, hum) observed via effR6 >= 0.2 boundary
      ["dry-solar-220", mk({ t: 20, h: 60, w: 0, r6: 0.7, s: 220 }), 0, mk({ t: 20, h: 60, w: 0, r6: 0.7, s: 219.9 }), 10],
      ["dry-solar-100", mk({ t: 20, h: 60, w: 0, r6: 0.3, s: 100 }), 0, mk({ t: 20, h: 60, w: 0, r6: 0.3, s: 99.9 }), 10],
      ["dry-wind-18", mk({ t: 20, h: 60, s: 0, r6: 0.48, w: 18 }), 0, mk({ t: 20, h: 60, s: 0, r6: 0.48, w: 17.9 }), 10],
      ["dry-wind-10", mk({ t: 20, h: 60, s: 0, r6: 0.22, w: 10 }), 0, mk({ t: 20, h: 60, s: 0, r6: 0.22, w: 9.9 }), 10],
      ["dry-temp-5", mk({ s: 250, w: 0, h: 60, r6: 0.45, t: 4.9 }), 10, mk({ s: 250, w: 0, h: 60, r6: 0.45, t: 5.0 }), 0],
      ["dry-temp-10", mk({ s: 250, w: 0, h: 60, r6: 0.65, t: 9.9 }), 10, mk({ s: 250, w: 0, h: 60, r6: 0.65, t: 10.0 }), 0],
      ["dry-temp-16", mk({ s: 250, w: 0, h: 60, r6: 0.9, t: 15.9 }), 10, mk({ s: 250, w: 0, h: 60, r6: 0.9, t: 16.0 }), 0],
      ["dry-hum-95", mk({ s: 250, w: 20, t: 20, r6: 0.25, h: 95 }), 10, mk({ s: 250, w: 20, t: 20, r6: 0.25, h: 94.9 }), 0],
      ["dry-hum-90", mk({ s: 250, w: 0, t: 20, r6: 0.35, h: 90 }), 10, mk({ s: 250, w: 0, t: 20, r6: 0.35, h: 89.9 }), 0],
      ["dry-hum-82", mk({ s: 250, w: 0, t: 20, r6: 0.6, h: 82 }), 10, mk({ s: 250, w: 0, t: 20, r6: 0.6, h: 81.9 }), 0],
      ["dry-hum-72", mk({ s: 250, w: 0, t: 20, r6: 0.85, h: 72 }), 10, mk({ s: 250, w: 0, t: 20, r6: 0.85, h: 71.9 }), 0],
      // Fog thresholds
      ["fog-500", mk({ vis: 499 }), 12, mk({ vis: 500 }), 6],
      ["fog-1000", mk({ vis: 999 }), 6, mk({ vis: 1000 }), 0],
      // Ice (-55)
      ["icy-temp-1", mk({ t: 1.0, h: 90 }), 55, mk({ t: 1.01, h: 90 }), 0],
      ["icy-p-0.05", mk({ t: 1.0, h: 70, p: 0.05 }), 55, mk({ t: 1.0, h: 70, p: 0.049 }), 0],
      ["icy-effR3-0.15", mk({ t: 1.0, h: 70, s: 0, w: 0, r3: 0.15 }), 55, mk({ t: 1.0, h: 70, s: 0, w: 0, r3: 0.149 }), 10],
      ["icy-effR6-0.3", mk({ t: 1.0, h: 70, s: 0, w: 0, r6: 0.3 }), 55, mk({ t: 1.0, h: 70, s: 0, w: 0, r6: 0.299 }), 10],
      ["icy-hum-90", mk({ t: 1.0, h: 90 }), 55, mk({ t: 1.0, h: 89.9 }), 0],
      ["icy-lightDrizzle", mk({ t: 1.0, h: 70, wmo: 51 }), 55, mk({ t: 1.0, h: 70, wmo: 3 }), 0],
      ["icy-heavyDrizzle", mk({ t: 1.0, h: 70, wmo: 53 }), 55, mk({ t: 1.0, h: 70, wmo: 3 }), 0],
      // Puddles (-40)
      ["puddles-p-0.5", mk({ p: 0.5 }), 40, mk({ p: 0.49 }), 32],
      ["puddles-effR3-1.5", mk({ s: 0, w: 0, r3: 1.5 }), 40, mk({ s: 0, w: 0, r3: 1.49 }), 32],
      ["puddles-effR6-3.0", mk({ s: 0, w: 0, r6: 3.0 }), 40, mk({ s: 0, w: 0, r6: 2.99 }), 32],
      // Wet (-32)
      ["wet-p-0.1", mk({ p: 0.1 }), 32, mk({ p: 0.09 }), 10],
      ["wet-effR3-0.3", mk({ s: 0, w: 0, r3: 0.3 }), 32, mk({ s: 0, w: 0, r3: 0.29 }), 10],
      ["wet-effR6-1.0", mk({ s: 0, w: 0, r6: 1.0 }), 32, mk({ s: 0, w: 0, r6: 0.99 }), 14],
      ["wet-heavyDrizzle-h85", mk({ wmo: 53, h: 85 }), 32, mk({ wmo: 53, h: 84.9 }), 14],
      ["wet-hum93-hum", mk({ h: 93, t: 9.9, r12: 1.0, s: 150, w: 0 }), 32, mk({ h: 92.9, t: 9.9, r12: 1.0, s: 150, w: 0 }), 14],
      ["wet-hum93-temp", mk({ h: 93, t: 9.9, r12: 1.0, s: 150, w: 0 }), 32, mk({ h: 93, t: 10.0, r12: 1.0, s: 150, w: 0 }), 10],
      ["wet-hum93-r6", mk({ h: 93, t: 9.9, r6: 0.4, s: 250, w: 20 }), 32, mk({ h: 93, t: 9.9, r6: 0.39, s: 250, w: 20 }), 10],
      ["wet-hum93-r12", mk({ h: 93, t: 9.9, r12: 1.0, s: 150, w: 0 }), 32, mk({ h: 93, t: 9.9, r12: 0.99, s: 150, w: 0 }), 14],
      ["wet-r24-5-r24", mk({ r24: 5.0, t: 9.9, h: 78, s: 200 }), 32, mk({ r24: 4.99, t: 9.9, h: 78, s: 200 }), 10],
      ["wet-r24-5-temp", mk({ r24: 5.0, t: 9.9, h: 78, s: 200 }), 32, mk({ r24: 5.0, t: 10.0, h: 78, s: 200 }), 10],
      ["wet-r24-5-hum", mk({ r24: 5.0, t: 9.9, h: 78, s: 200 }), 32, mk({ r24: 5.0, t: 9.9, h: 77.9, s: 200 }), 10],
      ["wet-r24-3-r24", mk({ r24: 3.0, t: 5.9, h: 82, s: 200 }), 32, mk({ r24: 2.99, t: 5.9, h: 82, s: 200 }), 10],
      ["wet-r24-3-temp", mk({ r24: 3.0, t: 5.9, h: 82, s: 200 }), 32, mk({ r24: 3.0, t: 6.0, h: 82, s: 200 }), 10],
      ["wet-r24-3-hum", mk({ r24: 3.0, t: 5.9, h: 82, s: 200 }), 32, mk({ r24: 3.0, t: 5.9, h: 81.9, s: 200 }), 10],
      // Damp (-14)
      ["damp14-effR6-0.35", mk({ s: 0, w: 0, t: 15, h: 70, r6: 0.35 }), 14, mk({ s: 0, w: 0, t: 15, h: 70, r6: 0.349 }), 10],
      ["damp14-heavyDrizzle", mk({ wmo: 55, h: 70 }), 14, mk({ wmo: 3, h: 70 }), 0],
      ["damp14-lightDrizzle-h88", mk({ wmo: 51, h: 88 }), 14, mk({ wmo: 51, h: 87.9 }), 10],
      ["damp14-r6-r6", mk({ r6: 0.4, h: 82, t: 11.9, s: 250, w: 0 }), 14, mk({ r6: 0.39, h: 82, t: 11.9, s: 250, w: 0 }), 0],
      ["damp14-r6-hum", mk({ r6: 0.4, h: 82, t: 11.9, s: 250, w: 0 }), 14, mk({ r6: 0.4, h: 81.9, t: 11.9, s: 250, w: 0 }), 0],
      ["damp14-r6-temp", mk({ r6: 0.4, h: 82, t: 11.9, s: 250, w: 0 }), 14, mk({ r6: 0.4, h: 82, t: 12.0, s: 250, w: 0 }), 0],
      ["damp14-r12-r12", mk({ r12: 0.8, t: 9.9, h: 85, s: 200 }), 14, mk({ r12: 0.79, t: 9.9, h: 85, s: 200 }), 10],
      ["damp14-r12-temp", mk({ r12: 0.8, t: 9.9, h: 85, s: 200 }), 14, mk({ r12: 0.8, t: 10.0, h: 85, s: 200 }), 10],
      ["damp14-r12-hum", mk({ r12: 0.8, t: 9.9, h: 85, s: 200 }), 14, mk({ r12: 0.8, t: 9.9, h: 84.9, s: 200 }), 10],
      ["damp14-hum93-hum", mk({ h: 93, s: 99, t: 15, r12: 0.6 }), 14, mk({ h: 92.9, s: 99, t: 15, r12: 0.6 }), 0],
      ["damp14-hum93-solar", mk({ h: 93, s: 99, t: 15, r12: 0.6 }), 14, mk({ h: 93, s: 100, t: 15, r12: 0.6 }), 0],
      ["damp14-hum93-r6", mk({ h: 93, s: 99, t: 15, w: 20, r6: 0.2 }), 14, mk({ h: 93, s: 99, t: 15, w: 20, r6: 0.19 }), 0],
      ["damp14-hum93-r12", mk({ h: 93, s: 99, t: 15, r12: 0.6 }), 14, mk({ h: 93, s: 99, t: 15, r12: 0.59 }), 0],
      ["damp14-hum93-r24", mk({ h: 93, s: 99, t: 15, r24: 2.0 }), 14, mk({ h: 93, s: 99, t: 15, r24: 1.99 }), 0],
      // Residual damp (-10)
      ["damp10-p-0.05", mk({ p: 0.05 }), 10, mk({ p: 0.049 }), 0],
      ["damp10-effR3-0.1", mk({ s: 0, w: 0, r3: 0.1 }), 10, mk({ s: 0, w: 0, r3: 0.099 }), 0],
      ["damp10-effR6-0.2", mk({ s: 0, w: 0, r6: 0.2 }), 10, mk({ s: 0, w: 0, r6: 0.199 }), 0],
      ["damp10-lightDrizzle", mk({ wmo: 51, h: 70 }), 10, mk({ wmo: 3, h: 70 }), 0],
      ["damp10-r12-r12", mk({ r12: 0.4, t: 11.9, h: 78 }), 10, mk({ r12: 0.39, t: 11.9, h: 78 }), 0],
      ["damp10-r12-temp", mk({ r12: 0.4, t: 11.9, h: 78 }), 10, mk({ r12: 0.4, t: 12.0, h: 78 }), 0],
      ["damp10-r12-hum", mk({ r12: 0.4, t: 11.9, h: 78 }), 10, mk({ r12: 0.4, t: 11.9, h: 77.9 }), 0],
      ["damp10-r24-0.8-r24", mk({ r24: 0.8, t: 9.9, h: 85 }), 10, mk({ r24: 0.79, t: 9.9, h: 85 }), 0],
      ["damp10-r24-0.8-temp", mk({ r24: 0.8, t: 9.9, h: 85 }), 10, mk({ r24: 0.8, t: 10.0, h: 85 }), 0],
      ["damp10-r24-0.8-hum", mk({ r24: 0.8, t: 9.9, h: 85 }), 10, mk({ r24: 0.8, t: 9.9, h: 84.9 }), 0],
      ["damp10-r24-1.5-r24", mk({ r24: 1.5, t: 7.9, h: 65 }), 10, mk({ r24: 1.49, t: 7.9, h: 65 }), 0],
      ["damp10-r24-1.5-temp", mk({ r24: 1.5, t: 7.9, h: 65 }), 10, mk({ r24: 1.5, t: 8.0, h: 65 }), 0],
      ["damp10-r24-1.5-hum", mk({ r24: 1.5, t: 7.9, h: 65 }), 10, mk({ r24: 1.5, t: 7.9, h: 64.9 }), 0],
      ["damp10-r24-2.0-r24", mk({ r24: 2.0, t: 11.9, h: 72 }), 10, mk({ r24: 1.99, t: 11.9, h: 72 }), 0],
      ["damp10-r24-2.0-temp", mk({ r24: 2.0, t: 11.9, h: 72 }), 10, mk({ r24: 2.0, t: 12.0, h: 72 }), 0],
      ["damp10-r24-2.0-hum", mk({ r24: 2.0, t: 11.9, h: 72 }), 10, mk({ r24: 2.0, t: 11.9, h: 71.9 }), 0],
      ["damp10-r24-4.0-r24", mk({ r24: 4.0, t: 9.9, h: 50 }), 10, mk({ r24: 3.99, t: 9.9, h: 50 }), 0],
      ["damp10-r24-4.0-temp", mk({ r24: 4.0, t: 9.9, h: 50 }), 10, mk({ r24: 4.0, t: 10.0, h: 50 }), 0],
      ["damp10-dew-hum95", mk({ h: 95, s: 79, t: 15, r24: 0.2, w: 12 }), 10, mk({ h: 94.9, s: 79, t: 15, r24: 0.2, w: 12 }), 0],
      ["damp10-dew-solar80", mk({ h: 95, s: 79, t: 15, r24: 0.2, w: 12 }), 10, mk({ h: 95, s: 80, t: 15, r24: 0.2, w: 12 }), 0],
      ["damp10-dew-r24", mk({ h: 95, s: 79, t: 15, r24: 0.2, w: 12 }), 10, mk({ h: 95, s: 79, t: 15, r24: 0.19, w: 12 }), 0],
      ["damp10-dew-r12", mk({ h: 95, s: 79, t: 15, r12: 0.1, w: 12 }), 10, mk({ h: 95, s: 79, t: 15, r12: 0.09, w: 12 }), 0],
      ["damp10-dew-hum97", mk({ h: 97, s: 79, t: 15, w: 11.9 }), 10, mk({ h: 96.9, s: 79, t: 15, w: 11.9 }), 0],
      ["damp10-dew-h97-solar80", mk({ h: 97, s: 79, t: 15, w: 11.9 }), 10, mk({ h: 97, s: 80, t: 15, w: 11.9 }), 0],
      ["damp10-dew-wind12", mk({ h: 97, s: 79, t: 15, w: 11.9 }), 10, mk({ h: 97, s: 79, t: 15, w: 12.0 }), 0],
    ];

    const checkCase = (label, c, expectedPen = null) => {
      const slot = {
        time: "2026-06-15T12:00",
        precip_mm: c.p,
        temp_c: c.t,
        humidity_pct: c.h,
        solar_wm2: c.s,
        visibility_m: c.vis,
        wind: { speed_kmh: c.w, gusts_kmh: c.w },
        weather: { code: c.wmo },
        mud: { score: 0, rain_3h_mm: c.r3, rain_6h_mm: c.r6, rain_12h_mm: c.r12, rain_24h_mm: c.r24 },
      };

      const metrics = fe.computeAsphaltMetrics(slot);
      const slotPen = en.slotAsphaltPenalty(slot);
      assert.equal(slotPen, metrics.penalty, `${label}: slotAsphaltPenalty vs computeAsphaltMetrics`);
      if (expectedPen !== null) {
        assert.equal(metrics.penalty, expectedPen, `${label}: expected penalty ${expectedPen}`);
      }

      const roadPenalty = metrics.breakdown.roadPenalty;
      const fogPenalty = metrics.breakdown.fogPenalty;
      let expected = 100 - roadPenalty - fogPenalty;
      expected -= Math.min(35, Math.round(c.p * 14));
      if (c.w > 14) expected -= Math.min(22, Math.round((c.w - 14) * 0.8));
      if (c.t < 2) expected -= 10;
      if (c.h >= 93 && c.t < 10) expected -= 5;
      else if (c.h >= 93 && roadPenalty >= 10) expected -= 3;
      if (roadPenalty >= 32) expected = Math.min(expected, 68);
      else if (roadPenalty >= 10) expected = Math.min(expected, 79);
      if (c.p >= 0.2) expected = Math.min(expected, 58);
      expected = Math.max(0, Math.min(100, expected));

      const actual = en.computeOnroadScore(c.p, c.r3, c.r6, c.r12, c.r24, c.t, c.h, c.s, c.w, false, c.vis, 0, 0, c.wmo);
      assert.equal(actual, expected, `${label}: computeOnroadScore vs classifyAsphalt (roadPen=${roadPenalty})`);
      return metrics.penalty;
    };

    for (const [label, onCase, onPen, offCase, offPen] of pairs) {
      assert.notEqual(onPen, offPen, `${label}: boundary pair must cross a penalty boundary`);
      checkCase(`${label}[on]`, onCase, onPen);
      checkCase(`${label}[off]`, offCase, offPen);
      // Also verify with dense fog (vis=400, -12) so -10 vs -14 stays distinguishable below the 79 cap in computeOnroadScore
      if (onCase.vis === 10000 && offCase.vis === 10000) {
        checkCase(`${label}[on+fog]`, { ...onCase, vis: 400 }, onPen + 12);
        checkCase(`${label}[off+fog]`, { ...offCase, vis: 400 }, offPen + 12);
      }
    }
    // Active rain cap boundary (0.19 vs 0.20 mm)
    checkCase("rain-cap-0.19", mk({ p: 0.19, r3: 0.19, r6: 0.19, r12: 0.19, r24: 0.19, t: 20, h: 50, s: 300, w: 5, wmo: 3 }), 32);
    checkCase("rain-cap-0.20", mk({ p: 0.2, r3: 0.2, r6: 0.2, r12: 0.2, r24: 0.2, t: 20, h: 50, s: 300, w: 5, wmo: 3 }), 32);

    // Deterministic seeded sweep over boundary-adjacent values (4,000 combinations)
    let seed = 0x52494445;
    const pick = (arr) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return arr[seed % arr.length];
    };
    const pVals = [0, 0.049, 0.05, 0.09, 0.1, 0.19, 0.2, 0.49, 0.5];
    const r3Vals = [0, 0.09, 0.1, 0.149, 0.15, 0.29, 0.3, 1.49, 1.5];
    const r6Vals = [0, 0.19, 0.2, 0.299, 0.3, 0.349, 0.35, 0.39, 0.4, 0.99, 1.0, 2.99, 3.0];
    const r12Vals = [0, 0.09, 0.1, 0.39, 0.4, 0.59, 0.6, 0.79, 0.8, 0.99, 1.0];
    const r24Vals = [0, 0.19, 0.2, 0.49, 0.5, 0.79, 0.8, 1.49, 1.5, 1.99, 2.0, 2.99, 3.0, 3.99, 4.0, 4.99, 5.0];
    const tVals = [0.9, 1.0, 1.01, 4.9, 5.0, 5.9, 6.0, 7.9, 8.0, 9.9, 10.0, 11.9, 12.0, 15.9, 16.0];
    const hVals = [64.9, 65, 71.9, 72, 77.9, 78, 81.9, 82, 84.9, 85, 87.9, 88, 89.9, 90, 92.9, 93, 94.9, 95, 96.9, 97];
    const sVals = [0, 79, 80, 99, 100, 219.9, 220];
    const wVals = [0, 9.9, 10, 11.9, 12, 17.9, 18];
    const visVals = [499, 500, 999, 1000];
    const wmoVals = [1, 51, 53, 55, 56, 57];

    for (let i = 0; i < 4000; i++) {
      checkCase(`seed#${i}`, {
        p: pick(pVals), r3: pick(r3Vals), r6: pick(r6Vals), r12: pick(r12Vals), r24: pick(r24Vals),
        t: pick(tVals), h: pick(hVals), s: pick(sVals), w: pick(wVals), vis: pick(visVals), wmo: pick(wmoVals),
      });
    }
  });
}

import test from "node:test";
import assert from "node:assert/strict";
import { loadAppRuntime, installPayload, setupGpx } from "./_ridecheck-runtime-regression.mjs";
import { loadEngine } from "./engine.mjs";

function setModelRain(slot, values) {
  slot.precip_models = { ...values };
  const nums = Object.values(values).filter(v => typeof v === "number");
  nums.sort((a, b) => a - b);
  const mid = Math.floor(nums.length / 2);
  slot.precip_mm = nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

test("model agreement uses ride rain slots [start+1..end], not pre-ride start slot", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);
  // 09:00..11:00 ride: slot[0] (09:00) is rain fallen during 08:00-09:00 (before ride)
  setModelRain(loc.slots[0], { knmi: 1.0, arome: 1.0, icon: 1.0, ecmwf: 1.0 });
  setModelRain(loc.slots[1], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });
  setModelRain(loc.slots[2], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });

  const res = app.run("computeRideWindowChecks(appData.locations.grimbergen, 0, 2)");
  assert.equal(res.rainTotal, 0);
  assert.ok(res.confidenceCheck, "expected model agreement check");
  assert.equal(res.confidenceCheck.cls, "ok");
  assert.match(res.confidenceCheck.text, /Sterke overeenstemming/);
  assert.match(res.confidenceCheck.text, /droog weer/);
});

test("model agreement includes end-hour slot [start+hours] for ride rain", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);
  // 09:00..11:00 ride: rain only in slot[2] (11:00 = rain during 10:00-11:00)
  setModelRain(loc.slots[0], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });
  setModelRain(loc.slots[1], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });
  setModelRain(loc.slots[2], { knmi: 1.0, arome: 1.2, icon: 0.8, ecmwf: 1.0 });

  const res = app.run("computeRideWindowChecks(appData.locations.grimbergen, 0, 2)");
  assert.equal(res.rainTotal, 1.0);
  assert.ok(res.confidenceCheck, "expected model agreement check");
  assert.equal(res.confidenceCheck.cls, "ok");
  assert.match(res.confidenceCheck.text, /Sterke overeenstemming/);
  assert.match(res.confidenceCheck.text, /voorspellen regen/);
});

test("model agreement reports moderate and weak agreement labels accurately", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);
  setModelRain(loc.slots[0], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });
  setModelRain(loc.slots[1], { knmi: 0.5, arome: 0.0, icon: 0.0, ecmwf: 0.0 });
  setModelRain(loc.slots[2], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });

  const mod = app.run("computeRideWindowChecks(appData.locations.grimbergen, 0, 2)");
  assert.equal(mod.confidenceCheck.cls, "warn");
  assert.match(mod.confidenceCheck.text, /Matige overeenstemming/);

  setModelRain(loc.slots[1], { knmi: 4.0, arome: 3.5, icon: 0.0, ecmwf: 0.0 });
  const weak = app.run("computeRideWindowChecks(appData.locations.grimbergen, 0, 2)");
  assert.equal(weak.confidenceCheck.cls, "err");
  assert.match(weak.confidenceCheck.text, /Zwakke overeenstemming/);
});

test("model agreement returns null when tail ride rain slot is missing", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);
  const lastIdx = loc.slots.length - 1;
  setModelRain(loc.slots[lastIdx], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });

  const res = app.run(`computeRideWindowChecks(appData.locations.grimbergen, ${lastIdx}, 2)`);
  assert.equal(res.confidenceCheck, null);
});

test("drizzle hint uses ride rain slots for precip_models and window slots for WMO codes", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);
  for (let i = 0; i <= 3; i++) {
    loc.slots[i].weather = { code: 2, icon: "⛅", text: "Deels bewolkt" };
    setModelRain(loc.slots[i], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });
  }
  // Rain only in pre-ride slot[0] (before departure) must NOT trigger drizzle hint on dashboard
  setModelRain(loc.slots[0], { knmi: 1.0, arome: 1.0, icon: 1.0, ecmwf: 1.0 });
  app.set("rideHours", 2);
  app.run("render()");
  assert.equal(app.run("hasRideDrizzleHint(appData.locations.grimbergen, 0, 2)"), false);
  assert.doesNotMatch(app.element("app").innerHTML, /Mogelijk motregen/);

  // Model trace >= 0.1 mm in end-hour slot[2] MUST trigger drizzle hint
  setModelRain(loc.slots[2], { knmi: 0.1, arome: 0.0, icon: 0.0, ecmwf: 0.0 });
  app.run("render()");
  assert.equal(app.run("hasRideDrizzleHint(appData.locations.grimbergen, 0, 2)"), true);
  assert.match(app.element("app").innerHTML, /Mogelijk motregen/);

  // WMO drizzle code on start slot[0] (current ride window) MUST still trigger drizzle hint
  setModelRain(loc.slots[2], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });
  loc.slots[0].weather = { code: 51, icon: "🌦️", text: "Lichte motregen" };
  assert.equal(app.run("hasRideDrizzleHint(appData.locations.grimbergen, 0, 2)"), true);
});

test("option A drizzle_prob: Beste fietsmoment and computeRideWeather distinguish Kans op motregen vs Lichte motregen vs Bewolkt", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);
  // Grimbergen scenario: start slot[0] (pre-ride hour) has code 51 & drizzle_prob 50,
  // ride rain slots[1..2] have 0.0 mm and 1/4 models (25%) -> "Kans op motregen (25%)", not "Lichte motregen"
  loc.slots[0].weather = { code: 51, icon: "🌦️", text: "Lichte motregen" };
  loc.slots[0].drizzle_prob = 50;
  loc.slots[0].precip_mm = 0.03;
  loc.slots[1].weather = { code: 3, icon: "☁️", text: "Bewolkt" };
  loc.slots[1].drizzle_prob = 25;
  loc.slots[1].precip_mm = 0.0;
  loc.slots[2].weather = { code: 3, icon: "☁️", text: "Bewolkt" };
  loc.slots[2].drizzle_prob = 0;
  loc.slots[2].precip_mm = 0.0;

  assert.equal(app.run("computeRideDrizzleProb(appData.locations.grimbergen, 0, 2)"), 25);
  const w25 = app.run("computeRideWeather(appData.locations.grimbergen, 0, 2)");
  assert.equal(w25.text, "Kans op motregen");
  assert.equal(w25.drizzle_prob, 25);

  app.set("rideHours", 2);
  app.run("render()");
  const html = app.element("app").innerHTML;
  assert.match(html, /Kans op motregen \(25%\)/);
  assert.doesNotMatch(html, /🌦️ Lichte motregen/);

  // 0% drizzle_prob during actual ride hours drops pre-ride code 51, falls back to Bewolkt, AND hides "Mogelijk motregen" in rain panel
  loc.slots[1].drizzle_prob = 0;
  loc.slots[2].drizzle_prob = 0;
  const w0 = app.run("computeRideWeather(appData.locations.grimbergen, 0, 2)");
  assert.equal(w0.text, "Bewolkt");
  assert.equal(w0.icon, "☁️");
  app.run("render()");
  const html0 = app.element("app").innerHTML;
  assert.doesNotMatch(html0, /Mogelijk motregen/);

  // Partial agreement (50%) on WMO 53 with 0.0 mm shows "Kans op motregen (50%)", not definite "Motregen"
  loc.slots[0].weather = { code: 53, icon: "🌦️", text: "Motregen" };
  loc.slots[1].drizzle_prob = 50;
  const w53Partial = app.run("computeRideWeather(appData.locations.grimbergen, 0, 2)");
  assert.equal(w53Partial.text, "Kans op motregen");
  assert.equal(w53Partial.drizzle_prob, 50);

  // 4/4 models / confirmed drizzle (>= 80%) keeps "Lichte motregen"
  loc.slots[0].weather = { code: 51, icon: "🌦️", text: "Lichte motregen" };
  loc.slots[1].drizzle_prob = 100;
  const w100 = app.run("computeRideWeather(appData.locations.grimbergen, 0, 2)");
  assert.equal(w100.text, "Lichte motregen");

  // Dry window slots with >= 50% drizzle_prob during ride rain slots surfaces "Kans op motregen (50%)"
  loc.slots[0].weather = { code: 3, icon: "☁️", text: "Bewolkt" };
  loc.slots[1].drizzle_prob = 50;
  const w50 = app.run("computeRideWeather(appData.locations.grimbergen, 0, 2)");
  assert.equal(w50.text, "Kans op motregen");
  assert.equal(w50.drizzle_prob, 50);

  // Missing ride-rain drizzle_prob does NOT fall back to pre-ride startSlot (prevents pre-ride leak)
  loc.slots[0].drizzle_prob = 75;
  loc.slots[1].drizzle_prob = null;
  loc.slots[1].precip_models = null;
  loc.slots[2].drizzle_prob = null;
  loc.slots[2].precip_models = null;
  assert.equal(app.run("computeRideDrizzleProb(appData.locations.grimbergen, 0, 2)"), null);

  // Live METAR drizzle at current hour (startIdx === 0) applies to a ride starting now, not a future ride
  loc.metar_obs = { applied_current: true, wmo_code: 51 };
  loc.slots[0].drizzle_prob = 100;
  loc.slots[1].drizzle_prob = 0;
  loc.slots[2].drizzle_prob = 0;
  assert.equal(app.run("computeRideDrizzleProb(appData.locations.grimbergen, 0, 2)"), 100);
  loc.slots[1].drizzle_prob = 100;
  loc.slots[2].drizzle_prob = 0;
  loc.slots[3].drizzle_prob = 0;
  assert.equal(app.run("computeRideDrizzleProb(appData.locations.grimbergen, 1, 2)"), 0);
});

test("0.2 mm dryness threshold is consistent around 0.14, 0.15, 0.10+0.05, 0.16 and 0.20 mm", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);
  const resetSlots = () => {
    for (let i = 0; i <= 3; i++) {
      loc.slots[i].weather = { code: 1, icon: "🌤️", text: "Licht bewolkt" };
      loc.slots[i].temp_c = 18;
      loc.slots[i].apparent_c = 18;
      loc.slots[i].humidity_pct = 55;
      loc.slots[i].solar_wm2 = 400;
      loc.slots[i].visibility_m = 10000;
      loc.slots[i].wind = { speed_kmh: 10, gusts_kmh: 15, bft: 2 };
      loc.slots[i].mud = { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false };
      setModelRain(loc.slots[i], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });
    }
  };

  // Floating-point half-up rounding parity: 0.15 and 0.10 + 0.05 must both round to 0.2
  assert.equal(app.run("roundRainMm(0.14)"), 0.1);
  assert.equal(app.run("isWetRainMm(0.14)"), false);
  assert.equal(app.run("roundRainMm(0.15)"), 0.2);
  assert.equal(app.run("isWetRainMm(0.15)"), true);
  assert.equal(app.run("roundRainMm(0.10 + 0.05)"), 0.2);
  assert.equal(app.run("isWetRainMm(0.10 + 0.05)"), true);
  assert.equal(app.run("roundRainMm(0.16)"), 0.2);
  assert.equal(app.run("isWetRainMm(0.16)"), true);

  // 0.15, 0.10+0.05, 0.16, 0.20 mm all display 0.2 mm, classify as wet, get 0 dry bonus, and cap Onroad/Offroad at 58/59
  for (const [label, s1Mm, s2Mm] of [
    ["0.15", 0, 0.15],
    ["0.10+0.05", 0.10, 0.05],
    ["0.16", 0, 0.16],
    ["0.20", 0, 0.20],
  ]) {
    resetSlots();
    setModelRain(loc.slots[1], { knmi: s1Mm, arome: s1Mm, icon: s1Mm, ecmwf: s1Mm });
    setModelRain(loc.slots[2], { knmi: s2Mm, arome: s2Mm, icon: s2Mm, ecmwf: s2Mm });
    app.set("rideHours", 2);
    app.run("render()");
    const checks = app.run("computeRideWindowChecks(appData.locations.grimbergen, 0, 2)");
    assert.match(checks.rainCheck.text, /Lichte neerslag \(0\.2 mm\)/, `${label}: rainCheck`);
    assert.equal(checks.confidenceCheck.cls, "ok", `${label}: confidenceCheck cls`);
    assert.match(checks.confidenceCheck.text, /Sterke overeenstemming/, `${label}: confidenceCheck label`);
    assert.match(checks.confidenceCheck.text, /voorspellen regen/, `${label}: confidenceCheck wet`);
    assert.match(app.element("app").innerHTML, /Rit: 0\.2 mm/, `${label}: badge`);
    assert.doesNotMatch(app.element("app").innerHTML, /Mogelijk motregen/, `${label}: no drizzle hint`);
    assert.equal(app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2).score"), 58, `${label}: onroad cap 58`);
    assert.equal(app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2).score"), 59, `${label}: offroad cap 59`);
    if (label === "0.15" || label === "0.10+0.05") {
      const onRow = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2).rows.find(r => r[0].includes('Regen tijdens rit'))");
      const offRow = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2).rows.find(r => r[0].includes('Regen tijdens rit'))");
      assert.equal(onRow[2], "0.15 × 14 = 2.1 → −2 (max −35)", `${label}: onroad formula uses unrounded 0.15`);
      assert.equal(offRow[2], "0.15 × 12 = 1.8 → −2 (max −30)", `${label}: offroad formula uses unrounded 0.15`);
    }
    const ranked = app.run(`rankRideCandidates([{ dateStr: "2026-06-15", startIdx: 0, offroadScore: 59, onroadScore: 58, rainComplete: true, rainTotal: ${s1Mm + s2Mm}, hasFullWindow: true, inDaylight: true }], "onroad")`);
    assert.equal(ranked[0].isDry, false, `${label}: planner isDry=false`);
    assert.equal(ranked[0].rankScore, 58, `${label}: planner no +10 dry bonus`);
  }

  // 0.14 mm rounds to 0.1 mm: dry across rainCheck, model agreement, planner (+10), and no rain cap (98/98)
  resetSlots();
  setModelRain(loc.slots[2], { knmi: 0.14, arome: 0.14, icon: 0.14, ecmwf: 0.14 });
  app.set("rideHours", 2);
  app.run("render()");
  const dry = app.run("computeRideWindowChecks(appData.locations.grimbergen, 0, 2)");
  assert.match(dry.rainCheck.text, /Droog tijdens je rit/);
  assert.equal(dry.confidenceCheck.cls, "ok");
  assert.match(dry.confidenceCheck.text, /Sterke overeenstemming/);
  assert.match(dry.confidenceCheck.text, /droog weer/);
  assert.match(app.element("app").innerHTML, /Rit: 0\.1 mm/);
  assert.equal(app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2).score"), 98);
  assert.equal(app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2).score"), 98);
  const dryRanked = app.run(`rankRideCandidates([{ dateStr: "2026-06-15", startIdx: 0, offroadScore: 98, onroadScore: 98, rainComplete: true, rainTotal: 0.14, hasFullWindow: true, inDaylight: true }], "onroad")`);
  assert.equal(dryRanked[0].isDry, true);
  assert.equal(dryRanked[0].rankScore, 108);
});

test("getRideRainSummary centralizes totals, half-up rounding, completeness, and wet/dry flags", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);
  for (let i = 0; i <= 4; i++) {
    loc.slots[i].precip_mm = 0;
  }

  // Pre-ride rain in slots[0] is excluded; 0.14 mm in ride window is dry
  loc.slots[0].precip_mm = 5.0;
  loc.slots[1].precip_mm = 0.0;
  loc.slots[2].precip_mm = 0.14;
  const dry = app.run("getRideRainSummary(appData.locations.grimbergen, 0, 2)");
  assert.equal(dry.slots.length, 2);
  assert.equal(dry.total, 0.14);
  assert.equal(dry.rounded, 0.1);
  assert.equal(dry.complete, true);
  assert.equal(dry.isWet, false);
  assert.equal(dry.isDry, true);

  // Floating-point sum 0.10 + 0.05 rounds half-up to 0.2 -> wet, not dry
  loc.slots[1].precip_mm = 0.10;
  loc.slots[2].precip_mm = 0.05;
  const boundary = app.run("getRideRainSummary(appData.locations.grimbergen, 0, 2)");
  assert.equal(boundary.rounded, 0.2);
  assert.equal(boundary.complete, true);
  assert.equal(boundary.isWet, true);
  assert.equal(boundary.isDry, false);

  // Incomplete window with known rain (>= 0.2 mm) is still isWet=true, complete=false, isDry=false
  loc.slots[1].precip_mm = 2.0;
  loc.slots[2].precip_mm = null;
  const partialWet = app.run("getRideRainSummary(appData.locations.grimbergen, 0, 2)");
  assert.equal(partialWet.total, 2.0);
  assert.equal(partialWet.rounded, 2.0);
  assert.equal(partialWet.complete, false);
  assert.equal(partialWet.isWet, true);
  assert.equal(partialWet.isDry, false);

  // Incomplete window without rain cannot claim isDry=true
  loc.slots[1].precip_mm = 0.0;
  loc.slots[2].precip_mm = null;
  const partialDry = app.run("getRideRainSummary(appData.locations.grimbergen, 0, 2)");
  assert.equal(partialDry.total, 0);
  assert.equal(partialDry.rounded, 0);
  assert.equal(partialDry.complete, false);
  assert.equal(partialDry.isWet, false);
  assert.equal(partialDry.isDry, false);

  // Missing tail slots past array length
  const lastIdx = loc.slots.length - 1;
  const tail = app.run(`getRideRainSummary(appData.locations.grimbergen, ${lastIdx}, 2)`);
  assert.equal(tail.complete, false);
  assert.equal(tail.isDry, false);

  // Zero-hour request never claims complete/dry
  const zero = app.run("getRideRainSummary(appData.locations.grimbergen, 0, 0)");
  assert.equal(zero.slots.length, 0);
  assert.equal(zero.complete, false);
  assert.equal(zero.isWet, false);
  assert.equal(zero.isDry, false);
});

test("GPX Plan B uses cumulative half-up dryness threshold rather than per-hour < 0.2 mm", () => {
  const app = loadAppRuntime();
  const loc = setupGpx(app);

  // Direct unit checks for computeDryPrefixHours
  assert.equal(app.run("computeDryPrefixHours([{ precip_mm: 0.10 }, { precip_mm: 0.10 }, { precip_mm: 0.40 }])"), 1);
  assert.equal(app.run("computeDryPrefixHours([{ precip_mm: 0.10 }, { precip_mm: 0.05 }, { precip_mm: 0.40 }])"), 1);
  assert.equal(app.run("computeDryPrefixHours([{ precip_mm: 0.06 }, { precip_mm: 0.06 }, { precip_mm: 0.40 }])"), 2);
  assert.equal(app.run("computeDryPrefixHours([{ precip_mm: 0.0 }, { precip_mm: null }, { precip_mm: 0.0 }])"), 1);

  // End-to-end GPX modal check for 3h ride with 0.10 + 0.10 + 0.40 mm -> Plan B must advise ~1u, not ~2u
  app.run("gpxData.totalDistKm = 60; gpxData.avgSpeedKmh = 20; gpxSlotIdx = 0;");
  for (let i = 0; i <= 5; i++) {
    loc.slots[i].precip_mm = 0;
  }
  loc.slots[1].precip_mm = 0.10;
  loc.slots[2].precip_mm = 0.10;
  loc.slots[3].precip_mm = 0.40;
  app.run("renderGpxModal()");
  const html = app.element("gpxModalBody").innerHTML;
  assert.match(html, /Plan B: het droge venster vanaf \d\d:\d\d is 1u \(3u00 gepland\)/);
  assert.doesNotMatch(html, /Plan B: het droge venster vanaf \d\d:\d\d is 2u/);
});

test("formatRainMm formats half-up rain values, incomplete markers, and missing values", () => {
  const app = loadAppRuntime();
  assert.equal(app.run("formatRainMm(0)"), "0.0 mm");
  assert.equal(app.run("formatRainMm(0.14)"), "0.1 mm");
  assert.equal(app.run("formatRainMm(0.15)"), "0.2 mm");
  assert.equal(app.run("formatRainMm(0.10 + 0.05)"), "0.2 mm");
  assert.equal(app.run("formatRainMm(1.25, false)"), "~1.3 mm*");
  assert.equal(app.run("formatRainMm(null)"), "—");
  assert.equal(app.run("formatRainMm(undefined, false)"), "—");
  assert.equal(app.run("formatRainMm(NaN)"), "—");
});

test("centralized WMO severe weather helpers handle codes, icon fallbacks, and GPX alerts consistently", () => {
  const app = loadAppRuntime();
  const loc = setupGpx(app);

  // Thunderstorm: numeric WMO >= 95 wins; valid non-thunder WMO (e.g. 82) overrides legacy ⛈️ icon; missing code falls back to icon
  assert.equal(app.run('isThunderstorm({ code: 95, icon: "🌧️" })'), true);
  assert.equal(app.run('isThunderstorm({ code: 99, icon: "⛈️" })'), true);
  assert.equal(app.run('isThunderstorm({ code: 82, icon: "⛈️" })'), false);
  assert.equal(app.run('isThunderstorm({ code: -1, icon: "⛈️" })'), true);
  assert.equal(app.run('isThunderstorm({ icon: "⛈️" })'), true);
  assert.equal(app.run('isThunderstorm({ code: 61, icon: "🌧️" })'), false);
  assert.equal(app.run("isThunderstorm(null)"), false);

  // Freezing precipitation: 56, 57, 66, 67 only
  for (const code of [56, 57, 66, 67]) {
    assert.equal(app.run(`isFreezingPrecipitation({ code: ${code} })`), true, `code ${code}`);
  }
  for (const code of [51, 55, 61, 65, 71, 82, 95]) {
    assert.equal(app.run(`isFreezingPrecipitation({ code: ${code} })`), false, `code ${code}`);
  }
  assert.equal(app.run("isFreezingPrecipitation(null)"), false);

  // getSevereWeatherFlags aggregates across slots cleanly
  const flags = app.run('getSevereWeatherFlags([{ weather: { code: 66 } }, { weather: { code: 95 } }])');
  assert.deepEqual({ hasThunder: flags.hasThunder, hasFreezing: flags.hasFreezing }, { hasThunder: true, hasFreezing: true });
  const wmo82Flags = app.run('getSevereWeatherFlags([{ weather: { code: 82, icon: "⛈️" } }])');
  assert.deepEqual({ hasThunder: wmo82Flags.hasThunder, hasFreezing: wmo82Flags.hasFreezing }, { hasThunder: false, hasFreezing: false });

  // GPX modal: WMO 82 with legacy ⛈️ icon must NOT emit thunderstorm alert chip or comparison warning
  app.run("gpxSlotIdx = 0;");
  loc.slots[0].weather = { code: 82, icon: "⛈️", text: "Hevige buien" };
  loc.slots[1].weather = { code: 61, icon: "🌧️", text: "Regen" };
  app.run("renderGpxModal()");
  assert.doesNotMatch(app.element("gpxModalBody").innerHTML, /Onweer verwacht — niet veilig om te fietsen/);

  // GPX modal: WMO 95 MUST emit thunderstorm alert chip
  loc.slots[0].weather = { code: 95, icon: "⛈️", text: "Onweer" };
  app.run("renderGpxModal()");
  assert.match(app.element("gpxModalBody").innerHTML, /Onweer verwacht — niet veilig om te fietsen/);
});

test("getRideWeatherExtremes handles temperatures, gusts, missing data, and keeps 10°C fallback strictly inside scoring", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);

  // Normal window
  const normal = app.run(`getRideWeatherExtremes([
    { temp_c: 8.5, wind: { speed_kmh: 18, gusts_kmh: 34 } },
    { temp_c: 12.2, wind: { speed_kmh: 24, gusts_kmh: 48 } }
  ])`);
  assert.deepEqual(
    { minTemp: normal.minTemp, maxTemp: normal.maxTemp, missingTemp: normal.missingTemp, maxWind: normal.maxWind, maxGust: normal.maxGust },
    { minTemp: 8.5, maxTemp: 12.2, missingTemp: false, maxWind: 24, maxGust: 48 }
  );

  // Partial missing temperature: minTemp/maxTemp use finite values, missingTemp is true
  const partial = app.run(`getRideWeatherExtremes([
    { temp_c: null, wind: { speed_kmh: 15, gusts_kmh: 25 } },
    { temp_c: 1.5, wind: { speed_kmh: 20, gusts_kmh: 46 } }
  ])`);
  assert.deepEqual(
    { minTemp: partial.minTemp, maxTemp: partial.maxTemp, missingTemp: partial.missingTemp, maxWind: partial.maxWind, maxGust: partial.maxGust },
    { minTemp: 1.5, maxTemp: 1.5, missingTemp: true, maxWind: 20, maxGust: 46 }
  );

  // All missing temperatures & non-finite wind: minTemp/maxTemp stay null (no 10°C leak into UI)
  const missingAll = app.run(`getRideWeatherExtremes([
    { temp_c: null, wind: { speed_kmh: NaN, gusts_kmh: undefined } },
    { temp_c: undefined, wind: null }
  ])`);
  assert.deepEqual(
    { minTemp: missingAll.minTemp, maxTemp: missingAll.maxTemp, missingTemp: missingAll.missingTemp, maxWind: missingAll.maxWind, maxGust: missingAll.maxGust },
    { minTemp: null, maxTemp: null, missingTemp: true, maxWind: 0, maxGust: 0 }
  );

  // Empty input
  const empty = app.run("getRideWeatherExtremes([])");
  assert.deepEqual(
    { minTemp: empty.minTemp, maxTemp: empty.maxTemp, missingTemp: empty.missingTemp, maxWind: empty.maxWind, maxGust: empty.maxGust },
    { minTemp: null, maxTemp: null, missingTemp: false, maxWind: 0, maxGust: 0 }
  );

  // Scoring still applies missing-temp penalty (-25) without triggering false <2°C cold penalty (-10)
  for (let i = 0; i <= 2; i++) {
    loc.slots[i].precip_mm = 0;
    loc.slots[i].temp_c = null;
    loc.slots[i].humidity_pct = 55;
    loc.slots[i].solar_wm2 = 400;
    loc.slots[i].visibility_m = 10000;
    loc.slots[i].weather = { code: 1, icon: "🌤️", text: "Licht bewolkt" };
    loc.slots[i].wind = { speed_kmh: 10, gusts_kmh: 15, bft: 2 };
    loc.slots[i].mud = { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false };
  }
  const offMissing = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  const onMissing = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(offMissing.score, 75);
  assert.equal(onMissing.score, 75);
});

test("getSevereWeatherCap centralizes thunderstorm (25) and freezing (35) caps across scoring and details", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);

  // Direct unit checks
  const thunder = app.run('getSevereWeatherCap([{ weather: { code: 95 } }])');
  assert.deepEqual({ limit: thunder.limit, reason: thunder.reason }, { limit: 25, reason: "thunder" });

  const freezing = app.run('getSevereWeatherCap([{ weather: { code: 66 } }])');
  assert.deepEqual({ limit: freezing.limit, reason: freezing.reason }, { limit: 35, reason: "freezing" });

  // Thunderstorm takes precedence over freezing precipitation when both appear in window
  const both = app.run('getSevereWeatherCap([{ weather: { code: 66 } }, { weather: { code: 99 } }])');
  assert.deepEqual({ limit: both.limit, reason: both.reason }, { limit: 25, reason: "thunder" });

  // WMO 82 with legacy ⛈️ icon and normal weather produce no cap
  assert.equal(app.run('getSevereWeatherCap([{ weather: { code: 82, icon: "⛈️" } }])'), null);
  assert.equal(app.run('getSevereWeatherCap([{ weather: { code: 1, icon: "🌤️" } }])'), null);
  assert.equal(app.run("getSevereWeatherCap([])"), null);

  // Integration check across Offroad/Onroad details and applySevereWeatherCap
  const reset = () => {
    for (let i = 0; i <= 2; i++) {
      loc.slots[i].precip_mm = 0;
      loc.slots[i].temp_c = 18;
      loc.slots[i].humidity_pct = 55;
      loc.slots[i].solar_wm2 = 400;
      loc.slots[i].visibility_m = 10000;
      loc.slots[i].weather = { code: 1, icon: "🌤️", text: "Licht bewolkt" };
      loc.slots[i].wind = { speed_kmh: 10, gusts_kmh: 15, bft: 2 };
      loc.slots[i].mud = { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false };
    }
  };

  // Freezing precipitation caps both at 35 with matching row
  reset();
  loc.slots[0].weather = { code: 56, icon: "🌧️", text: "Aanvriezende motregen" };
  const offFreeze = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  const onFreeze = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(offFreeze.score, 35);
  assert.equal(onFreeze.score, 35);
  assert.ok(offFreeze.rows.some(r => r[1] === "max 35"));
  assert.ok(onFreeze.rows.some(r => r[1] === "max 35"));
  assert.equal(app.run("applySevereWeatherCap(appData.locations.grimbergen, 0, 2, 90)"), 35);
  assert.equal(app.run("applySevereWeatherCap(appData.locations.grimbergen, 0, 2, 20)"), 20);

  // Thunderstorm + freezing caps both at 25 (thunder wins) and skips cap row if score already <= 25
  reset();
  loc.slots[0].weather = { code: 66, icon: "🌧️", text: "Aanvriezende regen" };
  loc.slots[1].weather = { code: 95, icon: "⛈️", text: "Onweer" };
  const offThunder = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  const onThunder = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(offThunder.score, 25);
  assert.equal(onThunder.score, 25);
  assert.ok(offThunder.rows.some(r => r[1] === "max 25"));
  assert.ok(onThunder.rows.some(r => r[1] === "max 25"));
  assert.equal(app.run("applySevereWeatherCap(appData.locations.grimbergen, 0, 2, 90)"), 25);

  // When score is already <= 25 (e.g., extreme mud + rain + wind + cold), no cap row is appended
  loc.slots[0].mud.score = 95;
  loc.slots[0].mud.frozen = true;
  loc.slots[0].temp_c = 0;
  loc.slots[0].wind = { speed_kmh: 50, gusts_kmh: 60, bft: 7 };
  loc.slots[1].precip_mm = 5;
  const offAlreadyLow = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.ok(offAlreadyLow.score <= 25);
  assert.ok(!offAlreadyLow.rows.some(r => r[1] === "max 25" || r[1] === "max 35"));
});

test("getOffroadScoreCap covers all mud/rain thresholds and preserves cap-before-wind ordering", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);

  // Exhaustive boundary table for getOffroadScoreCap
  const cases = [
    [9, false, null],
    [10, false, { limit: 89, reason: "mud10" }],
    [19, false, { limit: 89, reason: "mud10" }],
    [20, false, { limit: 79, reason: "mud20" }],
    [39, false, { limit: 79, reason: "mud20" }],
    [40, false, { limit: 59, reason: "mud40" }],
    [0, true, { limit: 59, reason: "rain" }],
    [40, true, { limit: 59, reason: "mud40" }],
  ];
  for (const [mud, isWet, expected] of cases) {
    const res = app.run(`getOffroadScoreCap(${mud}, ${isWet})`);
    if (expected === null) {
      assert.equal(res, null, `mud=${mud}, isWet=${isWet}`);
    } else {
      assert.deepEqual({ limit: res.limit, reason: res.reason }, expected, `mud=${mud}, isWet=${isWet}`);
    }
  }

  const setupWindow = (mudScore, rainMm, windKmh = 10) => {
    for (let i = 0; i <= 2; i++) {
      loc.slots[i].precip_mm = i === 1 ? rainMm : 0;
      loc.slots[i].temp_c = 18;
      loc.slots[i].humidity_pct = 55;
      loc.slots[i].solar_wm2 = 400;
      loc.slots[i].visibility_m = 10000;
      loc.slots[i].weather = { code: 1, icon: "🌤️", text: "Licht bewolkt" };
      loc.slots[i].wind = { speed_kmh: windKmh, gusts_kmh: windKmh + 5, bft: 2 };
      loc.slots[i].mud = { score: mudScore, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false };
    }
  };

  // Cap-before-wind ordering check: mud 40 -> capped to 59, then wind 32 km/h (-7) -> 52/100
  setupWindow(40, 0, 32);
  const mudWind = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(mudWind.score, 52);
  assert.ok(mudWind.rows.some(r => r[1] === "max 59" && r[0].includes("modder ≥40")));

  // Mud 40 + rain uses mud40 label
  setupWindow(40, 0.5, 10);
  const mudAndRain = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(mudAndRain.score, 59);
  assert.ok(mudAndRain.rows.some(r => r[1] === "max 59" && r[0].includes("modder ≥40")));

  // Mud 0 + rain uses active rain label
  setupWindow(0, 0.2, 10);
  const rainOnly = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(rainOnly.score, 59);
  assert.ok(rainOnly.rows.some(r => r[1] === "max 59" && r[0].includes("regen tijdens rit")));

  // Mud 9 (no cap -> 94), mud 10 (cap 89), mud 20 (cap 79)
  setupWindow(9, 0, 10);
  assert.equal(app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2).score"), 94);
  setupWindow(10, 0, 10);
  assert.equal(app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2).score"), 89);
  setupWindow(20, 0, 10);
  assert.equal(app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2).score"), 79);
});

test("Onroad score cap helpers preserve road, ride-rain, day-rain, and backend-score cap behavior", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);

  // Direct unit checks for getRoadSurfaceCap
  assert.equal(app.run('getRoadSurfaceCap("dry")'), null);
  assert.equal(app.run("getRoadSurfaceCap(null)"), null);
  for (const lvl of ["wet", "puddles", "icy"]) {
    const c = app.run(`getRoadSurfaceCap("${lvl}")`);
    assert.deepEqual({ limit: c.limit, reason: c.reason }, { limit: 68, reason: "wet" }, lvl);
  }
  const damp = app.run('getRoadSurfaceCap("damp")');
  assert.deepEqual({ limit: damp.limit, reason: damp.reason }, { limit: 79, reason: "damp" });

  // Direct unit checks for getRideRainCap
  assert.equal(app.run("getRideRainCap(false)"), null);
  const rCap = app.run("getRideRainCap(true)");
  assert.deepEqual({ limit: rCap.limit, reason: rCap.reason }, { limit: 58, reason: "rain" });

  // Direct unit checks for getDayRainCap (raw 0.5 and 1.0 thresholds)
  assert.equal(app.run("getDayRainCap(0.49)"), null);
  const d05 = app.run("getDayRainCap(0.5)");
  assert.deepEqual({ limit: d05.limit, reason: d05.reason }, { limit: 90, reason: "dayRain05" });
  const d099 = app.run("getDayRainCap(0.99)");
  assert.deepEqual({ limit: d099.limit, reason: d099.reason }, { limit: 90, reason: "dayRain05" });
  const d10 = app.run("getDayRainCap(1.0)");
  assert.deepEqual({ limit: d10.limit, reason: d10.reason }, { limit: 85, reason: "dayRain1" });
  assert.equal(app.run("getDayRainCap(NaN)"), null);

  const setupOnroad = ({ rainMm = 0, dayRain = 0, rain3h = 0, windKmh = 10, backendScore = null } = {}) => {
    const dateStr = loc.slots[0].time.slice(0, 10);
    loc.daily_forecast = [{ date: dateStr, precip_sum_mm: dayRain }];
    for (let i = 0; i <= 2; i++) {
      loc.slots[i].precip_mm = i === 1 ? rainMm : 0;
      loc.slots[i].temp_c = 18;
      loc.slots[i].humidity_pct = rain3h > 0 ? 92 : 55;
      loc.slots[i].solar_wm2 = rain3h > 0 ? 10 : 400;
      loc.slots[i].visibility_m = 10000;
      loc.slots[i].weather = { code: 1, icon: "🌤️", text: "Licht bewolkt" };
      loc.slots[i].wind = { speed_kmh: windKmh, gusts_kmh: windKmh + 5, bft: 2 };
      loc.slots[i].mud = { score: 0, rain_3h_mm: rain3h, rain_6h_mm: rain3h, rain_12h_mm: rain3h, rain_24h_mm: rain3h, frozen: false };
      loc.slots[i].onroad_scores = backendScore !== null ? [backendScore, backendScore] : null;
    }
  };

  // Dry ride with dayRain 0.5 -> cap 90; dayRain 1.0 -> cap 85
  setupOnroad({ dayRain: 0.5 });
  const d50Res = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(d50Res.score, 90);
  assert.ok(d50Res.rows.some(r => r[1] === "max 90"));

  setupOnroad({ dayRain: 1.0 });
  const d100Res = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(d100Res.score, 85);
  assert.ok(d100Res.rows.some(r => r[1] === "max 85"));

  // Active rain with dayRain >= 1.0 suppresses dayRain row and still shows max 58 even if score already <= 58
  setupOnroad({ rainMm: 3.0, dayRain: 3.0, windKmh: 35 });
  const wetHeavy = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.ok(wetHeavy.score < 58);
  assert.ok(wetHeavy.rows.some(r => r[1] === "max 58"));
  assert.ok(!wetHeavy.rows.some(r => r[1] === "max 85" || r[1] === "max 90"));

  // Backend score capping in computeOnroadRideScore via getRoadSurfaceCap (wet road -> max 68)
  setupOnroad({ rain3h: 0.5, backendScore: 92 });
  assert.equal(app.run("computeOnroadRideScore(appData.locations.grimbergen, 0, 2)"), 68);
});

test("getRideAsphaltSummary prevents dense fog from masking a damp road in another hour", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);
  const dateStr = loc.slots[0].time.slice(0, 10);
  loc.daily_forecast = [{ date: dateStr, precip_sum_mm: 0 }];

  // Hour 0: dry road + dense fog (400 m, WMO 45) -> roadPenalty 0, fogPenalty 12, total 12
  loc.slots[0].precip_mm = 0;
  loc.slots[0].temp_c = 15;
  loc.slots[0].humidity_pct = 80;
  loc.slots[0].solar_wm2 = 200;
  loc.slots[0].visibility_m = 400;
  loc.slots[0].weather = { code: 45, icon: "🌫️", text: "Mist" };
  loc.slots[0].wind = { speed_kmh: 10, gusts_kmh: 15, bft: 2 };
  loc.slots[0].mud = { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false };
  loc.slots[0].onroad_scores = [88, 79];

  // Hour 1: damp road (WMO 51) + clear visibility -> roadPenalty 10, fogPenalty 0, total 10
  loc.slots[1].precip_mm = 0;
  loc.slots[1].temp_c = 15;
  loc.slots[1].humidity_pct = 80;
  loc.slots[1].solar_wm2 = 200;
  loc.slots[1].visibility_m = 10000;
  loc.slots[1].weather = { code: 51, icon: "🌦️", text: "Lichte motregen" };
  loc.slots[1].wind = { speed_kmh: 10, gusts_kmh: 15, bft: 2 };
  loc.slots[1].mud = { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false };

  loc.slots[2].precip_mm = 0;
  loc.slots[2].temp_c = 15;
  loc.slots[2].humidity_pct = 80;
  loc.slots[2].solar_wm2 = 200;
  loc.slots[2].visibility_m = 10000;
  loc.slots[2].weather = { code: 1, icon: "🌤️", text: "Licht bewolkt" };
  loc.slots[2].wind = { speed_kmh: 10, gusts_kmh: 15, bft: 2 };
  loc.slots[2].mud = { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false };

  const sum = app.run("getRideAsphaltSummary(appData.locations.grimbergen, 0, 2)");
  assert.equal(sum.worstPenalty, 12);
  assert.equal(sum.worstStatus.level, "dry");
  assert.equal(sum.anyDampRoad, true);
  assert.equal(sum.anyWetRoad, false);

  // computeOnroadScoreDetails now matches engine (79) instead of 88, with damp cap row and no false backend reconciliation
  const details = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(details.score, 79);
  assert.ok(details.rows.some(r => r[1] === "max 79"));

  app.run('openScoreInfoModal("onroad", appData.locations.grimbergen, 0, 2)');
  assert.doesNotMatch(app.element("scoreInfoBody").innerHTML, /Backend-afstemming/);

  // Also verify computeOnroadRideScore applies damp cap even if backend score was higher
  loc.slots[0].onroad_scores = [88, 95];
  assert.equal(app.run("computeOnroadRideScore(appData.locations.grimbergen, 0, 2)"), 79);
});

test("computeAsphaltDrying covers all solar, wind, temp, humidity boundaries and clamping", () => {
  const app = loadAppRuntime();
  const runDry = (p) => app.run(`computeAsphaltDrying(${JSON.stringify(p)})`);

  // Solar boundaries: 99, 100, 219, 220 W/m²
  for (const [solar, exp] of [[99, 0], [100, 0.45], [219, 0.45], [220, 0.9]]) {
    assert.equal(runDry({ solar, wind: 0, temp: 20, hum: 60, r3: 1, r6: 2 }).solarTerm, exp, `solar=${solar}`);
  }
  // Wind boundaries: 9, 10, 17, 18 km/h
  for (const [wind, exp] of [[9, 0], [10, 0.25], [17, 0.25], [18, 0.5]]) {
    assert.equal(runDry({ solar: 0, wind, temp: 20, hum: 60, r3: 1, r6: 2 }).windTerm, exp, `wind=${wind}`);
  }
  // Temperature boundaries: 4.9, 5, 9.9, 10, 15.9, 16 °C
  for (const [temp, exp] of [[4.9, 0.25], [5, 0.45], [9.9, 0.45], [10, 0.75], [15.9, 0.75], [16, 1.0]]) {
    assert.equal(runDry({ solar: 220, wind: 18, temp, hum: 60, r3: 1, r6: 2 }).tempFactor, exp, `temp=${temp}`);
  }
  // Humidity boundaries: 71, 72, 81, 82, 89, 90, 94, 95%
  for (const [hum, exp] of [[71, 1.0], [72, 0.70], [81, 0.70], [82, 0.40], [89, 0.40], [90, 0.10], [94, 0.10], [95, 0.0]]) {
    assert.equal(runDry({ solar: 220, wind: 18, temp: 20, hum, r3: 1, r6: 2 }).humFactor, exp, `hum=${hum}`);
  }

  // Fully saturated air (>=95% RH): dryRate = 0, residual rain unchanged
  const sat = runDry({ solar: 500, wind: 30, temp: 25, hum: 95, r3: 0.4, r6: 0.8 });
  assert.equal(sat.dryRate, 0);
  assert.equal(sat.effR3, 0.4);
  assert.equal(sat.effR6, 0.8);

  // Fully dried asphalt: effR3 and effR6 clamp at 0 (never negative)
  const dried = runDry({ solar: 300, wind: 20, temp: 22, hum: 50, r3: 0.2, r6: 0.5 });
  assert.equal(dried.dryRate, 1.4);
  assert.equal(dried.effR3, 0);
  assert.equal(dried.effR6, 0);

  // Full numerical precision preserved
  const mid = runDry({ solar: 120, wind: 12, temp: 12, hum: 85, r3: 0.5, r6: 1.0 });
  assert.ok(Math.abs(mid.dryRate - 0.21) < 1e-12);
  assert.ok(Math.abs(mid.effR3 - 0.395) < 1e-12);
  assert.ok(Math.abs(mid.effR6 - 0.79) < 1e-12);
});

test("classifyAsphalt preserves exact 7-level priority, multi-rule precedence, and unknown placement", () => {
  const app = loadAppRuntime();
  const base = {
    pNow: 0, r3: 0, r6: 0, r12: 0, r24: 0,
    effR3: 0, effR6: 0,
    temp: 15, hum: 65, solar: 200, wind: 10,
    heavyDrizzle: false, lightDrizzle: false,
    hasPrecipNow: true, hasRecentRain: true,
  };
  const cls = (overrides = {}) => {
    const r = app.run(`classifyAsphalt(${JSON.stringify({ ...base, ...overrides })})`);
    return { level: r.level, roadPenalty: r.roadPenalty, wetness: r.wetness };
  };

  // All 7 baseline levels
  assert.deepEqual(cls({}), { level: "dry", roadPenalty: 0, wetness: 8 });
  assert.deepEqual(cls({ hasPrecipNow: false, hasRecentRain: false }), { level: "unknown", roadPenalty: 0, wetness: 0 });
  assert.deepEqual(cls({ lightDrizzle: true, hum: 80 }), { level: "damp", roadPenalty: 10, wetness: 30 });
  assert.deepEqual(cls({ lightDrizzle: true, hum: 88 }), { level: "damp", roadPenalty: 14, wetness: 42 });
  assert.deepEqual(cls({ pNow: 0.2 }), { level: "wet", roadPenalty: 32, wetness: 55 });
  assert.deepEqual(cls({ pNow: 0.6 }), { level: "puddles", roadPenalty: 40, wetness: 80 });
  assert.deepEqual(cls({ temp: 0.5, hum: 92 }), { level: "icy", roadPenalty: 55, wetness: 90 });

  // Multi-rule precedence: icy beats puddles
  assert.deepEqual(cls({ temp: 0.5, pNow: 2.0, effR3: 3.0, effR6: 5.0 }), { level: "icy", roadPenalty: 55, wetness: 90 });

  // Heavy drizzle boundary: hum 85 -> wet (32), hum 84 -> damp (14)
  assert.deepEqual(cls({ heavyDrizzle: true, hum: 85 }), { level: "wet", roadPenalty: 32, wetness: 55 });
  assert.deepEqual(cls({ heavyDrizzle: true, hum: 84 }), { level: "damp", roadPenalty: 14, wetness: 42 });

  // Missing precipitation data AFTER humidity/dew rules: saturated dew with missing precip still classifies as damp (10), not unknown
  assert.deepEqual(
    cls({ hasPrecipNow: false, hasRecentRain: false, hum: 97, solar: 0, wind: 5 }),
    { level: "damp", roadPenalty: 10, wetness: 30 }
  );

  // Fog penalty stays strictly separate from classifyAsphalt and is added in computeAsphaltStatus
  const dryFog = app.run('computeAsphaltStatus({ precip_mm: 0, temp_c: 15, humidity_pct: 65, solar_wm2: 200, wind: { speed_kmh: 10 }, visibility_m: 400, weather: { code: 45 }, mud: {} })');
  assert.equal(dryFog.level, "dry");
  assert.equal(dryFog.breakdown.roadPenalty, 0);
  assert.equal(dryFog.breakdown.fogPenalty, 12);
  assert.equal(dryFog.penalty, 12);
});

test("buildAsphaltPresentation builds labels, colors, notes, fog suffixes, and triggers across all 7 levels", () => {
  const app = loadAppRuntime();
  const base = {
    pNow: 0, r3: 0, r6: 0, r12: 0, r24: 0, effR3: 0, effR6: 0,
    temp: 15, hum: 65, solar: 200, wind: 10, vis: 10000, wmo: 1,
    heavyDrizzle: false,
  };
  const pres = (overrides) => app.run(`buildAsphaltPresentation(${JSON.stringify({ ...base, ...overrides })})`);

  assert.equal(pres({ level: "dry", roadPenalty: 0, reason: "dry" }).label, "Droog");
  assert.equal(pres({ level: "dry", roadPenalty: 0, reason: "dry", vis: 400 }).label, "Droog (mist)");
  assert.match(pres({ level: "dry", roadPenalty: 0, reason: "dry", vis: 400 }).note, /Dichte mist/);
  assert.match(pres({ level: "dry", roadPenalty: 0, reason: "dry", vis: 800 }).note, /Mistig/);
  assert.equal(pres({ level: "unknown", roadPenalty: 0, reason: "missingData" }).label, "Onbekend");
  assert.equal(pres({ level: "damp", roadPenalty: 10, reason: "damp10Drizzle" }).label, "Licht vochtig");
  assert.equal(pres({ level: "damp", roadPenalty: 14, reason: "damp14HeavyDrizzle", heavyDrizzle: true, wmo: 53 }).label, "Licht vochtig");
  assert.equal(pres({ level: "wet", roadPenalty: 32, reason: "wetPrecip", pNow: 0.2 }).label, "Nat");
  assert.equal(pres({ level: "puddles", roadPenalty: 40, reason: "puddlesPrecip", pNow: 0.8 }).label, "Nat / plassen");
  assert.equal(pres({ level: "icy", roadPenalty: 55, reason: "icyHumidity", temp: 0.5, hum: 92 }).label, "Glad / ijzelkans");
});

test("classifyAsphalt reason fixes icy-drizzle, dew trigger localization, and puddles 6h vs 3h presentation", () => {
  const app = loadAppRuntime();

  // 1. Icy due to light drizzle at 1°C and 80% RH (humidity < 90%) -> reason icyDrizzle
  const icySlot = { precip_mm: 0, temp_c: 1.0, humidity_pct: 80, solar_wm2: 0, wind: { speed_kmh: 5 }, visibility_m: 10000, weather: { code: 51 }, mud: {} };
  const icyNl = app.run(`computeAsphaltStatus(${JSON.stringify(icySlot)})`);
  assert.equal(icyNl.level, "icy");
  assert.equal(icyNl.breakdown.reason, "icyDrizzle");
  assert.match(icyNl.note, /lichte motregen/);
  assert.doesNotMatch(icyNl.note, /80% luchtvochtigheid/);
  assert.match(icyNl.breakdown.trigger, /lichte motregen/);

  // 2. Dew at 97% RH, 0 solar, 5 km/h wind, no recent rain -> reason damp10Dew with wind < 12 and localized sun
  const dewSlot = { precip_mm: 0, temp_c: 12, humidity_pct: 97, solar_wm2: 0, wind: { speed_kmh: 5 }, visibility_m: 10000, weather: { code: 3 }, mud: {} };
  const dewNl = app.run(`computeAsphaltStatus(${JSON.stringify(dewSlot)})`);
  assert.equal(dewNl.level, "damp");
  assert.equal(dewNl.penalty, 10);
  assert.equal(dewNl.breakdown.reason, "damp10Dew");
  assert.match(dewNl.breakdown.trigger, /97% ≥ 97%, zon 0 < 80 W\/m², wind 5 < 12 km\/u/);

  // 3. Puddles triggered by effR6 (3.2 >= 3.0) while effR3 (0.9 < 1.5) -> note cites 4.6 mm in 6u, NOT 1.6 mm in 3u
  const pudSlot = { precip_mm: 0, temp_c: 20, humidity_pct: 60, solar_wm2: 300, wind: { speed_kmh: 20 }, visibility_m: 10000, weather: { code: 2 }, mud: { rain_3h_mm: 1.6, rain_6h_mm: 4.6 } };
  const pudNl = app.run(`computeAsphaltStatus(${JSON.stringify(pudSlot)})`);
  assert.equal(pudNl.level, "puddles");
  assert.equal(pudNl.breakdown.reason, "puddlesEffR6");
  assert.match(pudNl.note, /4\.6 mm in 6u/);
  assert.doesNotMatch(pudNl.note, /1\.6 mm in 3u/);
  assert.match(pudNl.breakdown.trigger, /effR6 3\.20 ≥ 3\.0 mm/);

  // Verify English localization (no Dutch "zon" leaking, accurate drizzle & 6h note)
  app.set("lang", "en");
  const icyEn = app.run(`computeAsphaltStatus(${JSON.stringify(icySlot)})`);
  assert.match(icyEn.note, /light drizzle/);
  assert.doesNotMatch(icyEn.note, /80% humidity/);

  const dewEn = app.run(`computeAsphaltStatus(${JSON.stringify(dewSlot)})`);
  assert.match(dewEn.breakdown.trigger, /sun 0 < 80 W\/m², wind 5 < 12 km\/h/);
  assert.doesNotMatch(dewEn.breakdown.trigger, /\bzon\b/);

  const pudEn = app.run(`computeAsphaltStatus(${JSON.stringify(pudSlot)})`);
  assert.match(pudEn.note, /4\.6 mm in 6h/);
  assert.doesNotMatch(pudEn.note, /1\.6 mm in 3h/);
});

test("step 6d.3 fixes damp14Rain12 span, dew <threshold rounding, 0.15 mm half-up display, and puddles mm/h unit", () => {
  const app = loadAppRuntime();

  // 1. damp14Rain12 cites 0.9 mm in 12u (12h), NOT 0.2 mm in 6u (6h)
  const r12Slot = { precip_mm: 0, temp_c: 8, humidity_pct: 86, solar_wm2: 0, wind: { speed_kmh: 5 }, visibility_m: 10000, weather: { code: 3 }, mud: { rain_6h_mm: 0.2, rain_12h_mm: 0.9 } };
  const r12Nl = app.run(`computeAsphaltStatus(${JSON.stringify(r12Slot)})`);
  assert.equal(r12Nl.breakdown.reason, "damp14Rain12");
  assert.match(r12Nl.note, /0\.9 mm in 12u/);
  assert.doesNotMatch(r12Nl.note, /0\.2 mm in 6u/);

  // 2. Dew boundary 79.6 W/m² and 11.8 km/h never produces mathematically impossible "80 < 80" or "12 < 12"
  const dewEdgeSlot = { precip_mm: 0, temp_c: 12, humidity_pct: 97, solar_wm2: 79.6, wind: { speed_kmh: 11.8 }, visibility_m: 10000, weather: { code: 3 }, mud: {} };
  const dewEdgeNl = app.run(`computeAsphaltStatus(${JSON.stringify(dewEdgeSlot)})`);
  assert.equal(dewEdgeNl.breakdown.reason, "damp10Dew");
  assert.match(dewEdgeNl.breakdown.trigger, /zon 79\.6 < 80 W\/m², wind 11\.8 < 12 km\/u/);
  assert.doesNotMatch(dewEdgeNl.breakdown.trigger, /80 < 80|12 < 12/);

  // 3. 0.15 mm displays as 0.2 mm/u (half-up via roundRainMm) while keeping raw 0.15 in trigger
  const rain15Slot = { precip_mm: 0.15, temp_c: 15, humidity_pct: 70, solar_wm2: 100, wind: { speed_kmh: 10 }, visibility_m: 10000, weather: { code: 61 }, mud: {} };
  const rain15Nl = app.run(`computeAsphaltStatus(${JSON.stringify(rain15Slot)})`);
  assert.equal(rain15Nl.breakdown.reason, "wetPrecip");
  assert.match(rain15Nl.note, /0\.2 mm\/u/);
  assert.doesNotMatch(rain15Nl.note, /0\.1 mm\/u/);
  assert.match(rain15Nl.breakdown.trigger, /P 0\.15 ≥ 0\.1 mm/);

  // 4. Puddles active-rain trigger localizes mm/u (NL) vs mm/h (EN)
  const pudActiveSlot = { precip_mm: 0.5, temp_c: 15, humidity_pct: 80, solar_wm2: 50, wind: { speed_kmh: 10 }, visibility_m: 10000, weather: { code: 61 }, mud: {} };
  const pudActiveNl = app.run(`computeAsphaltStatus(${JSON.stringify(pudActiveSlot)})`);
  assert.match(pudActiveNl.breakdown.trigger, /P 0\.50 ≥ 0\.5 mm\/u/);

  // English checks for all 4 fixes
  app.set("lang", "en");
  const r12En = app.run(`computeAsphaltStatus(${JSON.stringify(r12Slot)})`);
  assert.match(r12En.note, /0\.9 mm in 12h/);
  const dewEdgeEn = app.run(`computeAsphaltStatus(${JSON.stringify(dewEdgeSlot)})`);
  assert.match(dewEdgeEn.breakdown.trigger, /sun 79\.6 < 80 W\/m², wind 11\.8 < 12 km\/h/);
  const rain15En = app.run(`computeAsphaltStatus(${JSON.stringify(rain15Slot)})`);
  assert.match(rain15En.note, /0\.2 mm\/h/);
  const pudActiveEn = app.run(`computeAsphaltStatus(${JSON.stringify(pudActiveSlot)})`);
  assert.match(pudActiveEn.breakdown.trigger, /P 0\.50 ≥ 0\.5 mm\/h/);
  assert.doesNotMatch(pudActiveEn.breakdown.trigger, /mm\/u/);
});

test("computeRideRainPenalty centralizes Offroad (x12, max 30) and Onroad (x14, max 35) rain penalties", () => {
  const app = loadAppRuntime();
  const cases = [
    [0, 0, 0, 0, 0],
    [0.14, 1.68, 2, 1.96, 2],
    [0.15, 1.8, 2, 2.1, 2],
    [0.16, 1.92, 2, 2.24, 2],
    [1, 12, 12, 14, 14],
    [2.5, 30, 30, 35, 35],
    [5, 60, 30, 70, 35],
  ];
  for (const [mm, expOffRaw, expOffPen, expOnRaw, expOnPen] of cases) {
    const off = app.run(`computeRideRainPenalty(${mm}, "offroad")`);
    assert.equal(off.factor, 12, `offroad factor mm=${mm}`);
    assert.equal(off.maxPenalty, 30, `offroad maxPenalty mm=${mm}`);
    assert.ok(Math.abs(off.raw - expOffRaw) < 1e-12, `offroad raw mm=${mm}`);
    assert.equal(off.penalty, expOffPen, `offroad penalty mm=${mm}`);

    const on = app.run(`computeRideRainPenalty(${mm}, "onroad")`);
    assert.equal(on.factor, 14, `onroad factor mm=${mm}`);
    assert.equal(on.maxPenalty, 35, `onroad maxPenalty mm=${mm}`);
    assert.ok(Math.abs(on.raw - expOnRaw) < 1e-12, `onroad raw mm=${mm}`);
    assert.equal(on.penalty, expOnPen, `onroad penalty mm=${mm}`);
  }

  // Non-finite or negative input safely returns 0 penalty
  for (const bad of ["null", "undefined", "NaN", "-2"]) {
    const offBad = app.run(`computeRideRainPenalty(${bad}, "offroad")`);
    assert.equal(offBad.penalty, 0);
    assert.equal(offBad.raw, 0);
  }
});

test("computeRideWindPenalty centralizes Offroad (>22 x0.7, max 18) and Onroad (>14 x0.8, max 22) wind penalties and shows unrounded wind in details", () => {
  const app = loadAppRuntime();
  const cases = [
    // [wind, offroadPenalty, onroadPenalty]
    [0, 0, 0],
    [14, 0, 0],
    [15, 0, 1],
    [16.4, 0, 2],
    [22, 0, 6],
    [23, 1, 7],
    [32, 7, 14],
    [45, 16, 22],
    [50, 18, 22],
  ];
  for (const [wind, expOffPen, expOnPen] of cases) {
    const off = app.run(`computeRideWindPenalty(${wind}, "offroad")`);
    assert.equal(off.threshold, 22, `offroad threshold wind=${wind}`);
    assert.equal(off.factor, 0.7, `offroad factor wind=${wind}`);
    assert.equal(off.maxPenalty, 18, `offroad maxPenalty wind=${wind}`);
    assert.equal(off.penalty, expOffPen, `offroad penalty wind=${wind}`);

    const on = app.run(`computeRideWindPenalty(${wind}, "onroad")`);
    assert.equal(on.threshold, 14, `onroad threshold wind=${wind}`);
    assert.equal(on.factor, 0.8, `onroad factor wind=${wind}`);
    assert.equal(on.maxPenalty, 22, `onroad maxPenalty wind=${wind}`);
    assert.equal(on.penalty, expOnPen, `onroad penalty wind=${wind}`);
  }

  // Invalid / non-finite / negative input safely returns 0 penalty
  for (const bad of ["null", "undefined", "NaN", "Infinity", "-5", '"30"']) {
    const offBad = app.run(`computeRideWindPenalty(${bad}, "offroad")`);
    assert.equal(offBad.penalty, 0, `offroad invalid wind=${bad}`);
    assert.equal(offBad.raw, 0, `offroad invalid raw wind=${bad}`);
    const onBad = app.run(`computeRideWindPenalty(${bad}, "onroad")`);
    assert.equal(onBad.penalty, 0, `onroad invalid wind=${bad}`);
    assert.equal(onBad.raw, 0, `onroad invalid raw wind=${bad}`);
  }

  // Presentation fix & cap ordering in score details
  const loc = installPayload(app);
  const setupWind = (windKmh, mudScore = 0) => {
    for (let i = 0; i <= 2; i++) {
      loc.slots[i].precip_mm = 0;
      loc.slots[i].temp_c = 18;
      loc.slots[i].humidity_pct = 55;
      loc.slots[i].solar_wm2 = 400;
      loc.slots[i].visibility_m = 10000;
      loc.slots[i].weather = { code: 1, icon: "🌤️", text: "Licht bewolkt" };
      loc.slots[i].wind = { speed_kmh: windKmh, gusts_kmh: Math.min(40, windKmh + 5), bft: 3 };
      loc.slots[i].mud = { score: mudScore, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false };
    }
  };

  // Onroad 16.4 km/u shows unrounded 16.4 in formula rather than rounded 16
  setupWind(16.4, 0);
  const on164 = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(on164.score, 98);
  const onWindRow = on164.rows.find(r => r[0].startsWith("Wind ("));
  assert.ok(onWindRow, "onroad wind row present at 16.4 km/u");
  assert.equal(onWindRow[1], "−2");
  assert.equal(onWindRow[2], "(16.4 − 14) × 0.8 = 1.9 → −2 (max −22)");

  // Offroad 23.4 km/u shows unrounded 23.4 in formula
  setupWind(23.4, 0);
  const off234 = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(off234.score, 99);
  const offWindRow = off234.rows.find(r => r[0].startsWith("Wind ("));
  assert.ok(offWindRow, "offroad wind row present at 23.4 km/u");
  assert.equal(offWindRow[1], "−1");
  assert.equal(offWindRow[2], "(23.4 − 22) × 0.7 = 1.0 → −1 (max −18)");

  // Offroad cap ordering preserved: mud 40 -> capped 59, then wind 32 km/u (-7) -> 52
  setupWind(32, 40);
  const offMudWind = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(offMudWind.score, 52);
});

test("computeRideGustPenalty centralizes Offroad (-10) and Onroad (-12) gust penalties at >=45 km/h", () => {
  const app = loadAppRuntime();
  const cases = [
    // [gust, active, offroadPenalty, onroadPenalty]
    [0, false, 0, 0],
    [35, false, 0, 0],
    [44.9, false, 0, 0],
    [45, true, 10, 12],
    [45.1, true, 10, 12],
    [80, true, 10, 12],
  ];
  for (const [gust, expActive, expOffPen, expOnPen] of cases) {
    const off = app.run(`computeRideGustPenalty(${gust}, "offroad")`);
    assert.equal(off.threshold, 45, `offroad threshold gust=${gust}`);
    assert.equal(off.active, expActive, `offroad active gust=${gust}`);
    assert.equal(off.penalty, expOffPen, `offroad penalty gust=${gust}`);

    const on = app.run(`computeRideGustPenalty(${gust}, "onroad")`);
    assert.equal(on.threshold, 45, `onroad threshold gust=${gust}`);
    assert.equal(on.active, expActive, `onroad active gust=${gust}`);
    assert.equal(on.penalty, expOnPen, `onroad penalty gust=${gust}`);
  }

  for (const bad of ["null", "undefined", "NaN", "Infinity", "-10", '"50"']) {
    const offBad = app.run(`computeRideGustPenalty(${bad}, "offroad")`);
    assert.equal(offBad.active, false, `offroad invalid gust=${bad}`);
    assert.equal(offBad.penalty, 0, `offroad invalid penalty gust=${bad}`);
    const onBad = app.run(`computeRideGustPenalty(${bad}, "onroad")`);
    assert.equal(onBad.active, false, `onroad invalid gust=${bad}`);
    assert.equal(onBad.penalty, 0, `onroad invalid penalty gust=${bad}`);
  }

  // Cumulative scoring checks with wind + gusts
  const loc = installPayload(app);
  const setupGust = (windKmh, gustKmh, mudScore = 0) => {
    for (let i = 0; i <= 2; i++) {
      loc.slots[i].precip_mm = 0;
      loc.slots[i].temp_c = 18;
      loc.slots[i].humidity_pct = 55;
      loc.slots[i].solar_wm2 = 400;
      loc.slots[i].visibility_m = 10000;
      loc.slots[i].weather = { code: 1, icon: "🌤️", text: "Licht bewolkt" };
      loc.slots[i].wind = { speed_kmh: windKmh, gusts_kmh: gustKmh, bft: 5 };
      loc.slots[i].mud = { score: mudScore, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false };
    }
  };

  // Offroad: mud 40 (cap 59) + wind 32 (-7) + gusts 45 (-10) -> 42/100
  setupGust(32, 45, 40);
  const offCum = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(offCum.score, 42);
  assert.ok(offCum.rows.some(r => r[0].includes("≥45") && r[1] === "−10"));

  // Onroad: dry + wind 32 (-14) + gusts 45 (-12) -> 74/100
  setupGust(32, 45, 0);
  const onCum = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(onCum.score, 74);
  assert.ok(onCum.rows.some(r => r[0].includes("≥45") && r[1] === "−12"));

  // Below threshold (44.9): no gust penalty applied
  setupGust(32, 44.9, 40);
  const offNoGust = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(offNoGust.score, 52);
  assert.ok(!offNoGust.rows.some(r => r[0].includes("≥45")));

  setupGust(32, 44.9, 0);
  const onNoGust = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(onNoGust.score, 86);
  assert.ok(!onNoGust.rows.some(r => r[0].includes("≥45")));
});

test("computeCommonRidePenalties centralizes cold, darkness, missing temp and missing precip penalties with preserved row ordering", () => {
  const app = loadAppRuntime();
  const cases = [
    ["2°C full daylight", { minTemp: 2, darkWin: false, missingTemp: false, missingPrecip: false }, { cold: 0, darkness: 0, missingTemp: 0, missingPrecip: 0 }, 0],
    ["1.9°C cold", { minTemp: 1.9, darkWin: false, missingTemp: false, missingPrecip: false }, { cold: 10, darkness: 0, missingTemp: 0, missingPrecip: 0 }, 10],
    ["darkness", { minTemp: 10, darkWin: true, missingTemp: false, missingPrecip: false }, { cold: 0, darkness: 10, missingTemp: 0, missingPrecip: 0 }, 10],
    ["unknown daylight (null)", { minTemp: 10, darkWin: null, missingTemp: false, missingPrecip: false }, { cold: 0, darkness: 0, missingTemp: 0, missingPrecip: 0 }, 0],
    ["unknown daylight (undefined)", { minTemp: 10, darkWin: undefined, missingTemp: false, missingPrecip: false }, { cold: 0, darkness: 0, missingTemp: 0, missingPrecip: 0 }, 0],
    ["all missing temp (no extra cold penalty)", { minTemp: null, darkWin: false, missingTemp: true, missingPrecip: false }, { cold: 0, darkness: 0, missingTemp: 25, missingPrecip: 0 }, 25],
    ["missing precip", { minTemp: 10, darkWin: false, missingTemp: false, missingPrecip: true }, { cold: 0, darkness: 0, missingTemp: 0, missingPrecip: 15 }, 15],
    ["both missing", { minTemp: null, darkWin: false, missingTemp: true, missingPrecip: true }, { cold: 0, darkness: 0, missingTemp: 25, missingPrecip: 15 }, 40],
    ["1°C + partial missing temp", { minTemp: 1, darkWin: false, missingTemp: true, missingPrecip: false }, { cold: 10, darkness: 0, missingTemp: 25, missingPrecip: 0 }, 35],
    ["1°C + dark + both partially missing", { minTemp: 1, darkWin: true, missingTemp: true, missingPrecip: true }, { cold: 10, darkness: 10, missingTemp: 25, missingPrecip: 15 }, 60],
  ];
  for (const [label, input, expected, expectedTotal] of cases) {
    const res = app.run(`computeCommonRidePenalties(${JSON.stringify(input)})`);
    assert.deepEqual(
      { cold: res.cold, darkness: res.darkness, missingTemp: res.missingTemp, missingPrecip: res.missingPrecip },
      expected,
      `${label}: breakdown`
    );
    assert.equal(res.cold + res.darkness + res.missingTemp + res.missingPrecip, expectedTotal, `${label}: total`);
  }

  // Verify score & detail row ordering in both Offroad and Onroad (clammy air stays between cold and darkness on Onroad)
  const loc = installPayload(app);
  // Make the window dark (21:00-23:00, well after sunset) with 1.9°C + 94% RH (cold + clammy, without icy road <=1.5°C)
  for (let i = 0; i <= 2; i++) {
    loc.slots[i].time = `2026-04-12T${String(21 + i).padStart(2, "0")}:00`;
    loc.slots[i].precip_mm = i === 1 ? null : 0; // partial missing precip in ride rain slots
    loc.slots[i].temp_c = i === 0 ? 1.9 : null;  // partial missing temp with known 1.9°C (<2°C, >1.5°C so no icy road)
    loc.slots[i].humidity_pct = 94;              // clammy cold air (>=93%, <10°C) on Onroad without >=95% saturated dew
    loc.slots[i].solar_wm2 = 0;
    loc.slots[i].visibility_m = 10000;
    loc.slots[i].weather = { code: 1, icon: "🌤️", text: "Licht bewolkt" };
    loc.slots[i].wind = { speed_kmh: 8, gusts_kmh: 12, bft: 2 };
    loc.slots[i].mud = { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false };
  }

  const offRes = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(offRes.score, 40, "Offroad 100 - 10 cold - 10 dark - 25 missingTemp - 15 missingPrecip = 40");
  const offLabels = offRes.rows.map(r => r[0]);
  const offColdIdx = offLabels.findIndex(l => l.startsWith("Koude"));
  const offDarkIdx = offLabels.findIndex(l => l.includes("donker"));
  const offMissTempIdx = offLabels.findIndex(l => l.includes("temperatuurdata"));
  const offMissPrecipIdx = offLabels.findIndex(l => l.includes("neerslagdata"));
  assert.ok(offColdIdx > 0 && offColdIdx < offDarkIdx && offDarkIdx < offMissTempIdx && offMissTempIdx < offMissPrecipIdx, "Offroad common penalty row order");

  const onRes = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(onRes.score, 35, "Onroad 100 - 10 cold - 5 clammy - 10 dark - 25 missingTemp - 15 missingPrecip = 35");
  const onLabels = onRes.rows.map(r => r[0]);
  const onColdIdx = onLabels.findIndex(l => l.startsWith("Koude"));
  const onClammyIdx = onLabels.findIndex(l => l.includes("Klamme koude lucht"));
  const onDarkIdx = onLabels.findIndex(l => l.includes("donker"));
  const onMissTempIdx = onLabels.findIndex(l => l.includes("temperatuurdata"));
  const onMissPrecipIdx = onLabels.findIndex(l => l.includes("neerslagdata"));
  assert.ok(
    onColdIdx > 0 && onColdIdx < onClammyIdx && onClammyIdx < onDarkIdx && onDarkIdx < onMissTempIdx && onMissTempIdx < onMissPrecipIdx,
    "Onroad row order keeps clammy air between cold and darkness"
  );

  // All-missing temperature must NOT add cold penalty (only -25, not -35)
  for (let i = 0; i <= 2; i++) {
    loc.slots[i].time = `2026-04-12T${String(11 + i).padStart(2, "0")}:00`;
    loc.slots[i].temp_c = null;
    loc.slots[i].precip_mm = 0;
    loc.slots[i].humidity_pct = 55;
    loc.slots[i].solar_wm2 = 400;
  }
  const offAllMissing = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(offAllMissing.score, 75);
  assert.ok(!offAllMissing.rows.some(r => r[0].startsWith("Koude")), "No cold row when all temps missing");
  const onAllMissing = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(onAllMissing.score, 75);
  assert.ok(!onAllMissing.rows.some(r => r[0].startsWith("Koude")), "No cold row on Onroad when all temps missing");
});

test("getRideScoreInputs centralizes shared score inputs across valid, interrupted, missing-data, and severe windows", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);

  const resetClean = () => {
    for (let i = 0; i <= 3; i++) {
      loc.slots[i].time = `2026-04-12T${String(11 + i).padStart(2, "0")}:00`;
      loc.slots[i].precip_mm = 0;
      loc.slots[i].temp_c = 18;
      loc.slots[i].humidity_pct = 55;
      loc.slots[i].solar_wm2 = 400;
      loc.slots[i].visibility_m = 10000;
      loc.slots[i].weather = { code: 1, icon: "🌤️", text: "Licht bewolkt" };
      loc.slots[i].wind = { speed_kmh: 10, gusts_kmh: 15, bft: 2 };
      loc.slots[i].mud = { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false };
    }
  };

  // 1. Valid complete ride window
  resetClean();
  const valid = app.run("getRideScoreInputs(appData.locations.grimbergen, 0, 2)");
  assert.ok(valid !== null);
  assert.equal(valid.windowSlots.length, 2);
  assert.equal(valid.rain.complete, true);
  assert.equal(valid.rain.total, 0);
  assert.equal(valid.extremes.minTemp, 18);
  assert.equal(valid.darkWin, false);
  assert.deepEqual(
    { cold: valid.commonPen.cold, darkness: valid.commonPen.darkness, missingTemp: valid.commonPen.missingTemp, missingPrecip: valid.commonPen.missingPrecip },
    { cold: 0, darkness: 0, missingTemp: 0, missingPrecip: 0 }
  );
  assert.equal(valid.severeCap, null);

  // 2. Non-contiguous (interrupted) ride window -> null, score details return incomplete
  loc.slots[1].time = "2026-04-12T13:00"; // 2h gap between slot 0 (11:00) and slot 1 (13:00)
  assert.equal(app.run("getRideScoreInputs(appData.locations.grimbergen, 0, 2)"), null);
  assert.equal(app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2).incomplete"), true);
  assert.equal(app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2).incomplete"), true);

  // 3. Missing tail precipitation slot (window slots contiguous, but end-hour slot absent) -> valid inputs with missingPrecip penalty
  resetClean();
  const savedSlots = loc.slots;
  loc.slots = savedSlots.slice(0, 2); // only 11:00 and 12:00 (2h window contiguous, tail rain slot 13:00 missing)
  const missingTail = app.run("getRideScoreInputs(appData.locations.grimbergen, 0, 2)");
  assert.ok(missingTail !== null);
  assert.equal(missingTail.rain.complete, false);
  assert.equal(missingTail.commonPen.missingPrecip, 15);
  assert.equal(app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2).score"), 85);
  assert.equal(app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2).score"), 85);
  loc.slots = savedSlots;

  // 4. All missing temperatures -> no cold penalty, only missingTemp (-25)
  resetClean();
  loc.slots[0].temp_c = null;
  loc.slots[1].temp_c = null;
  const allMissingTemp = app.run("getRideScoreInputs(appData.locations.grimbergen, 0, 2)");
  assert.equal(allMissingTemp.extremes.minTemp, null);
  assert.equal(allMissingTemp.commonPen.cold, 0);
  assert.equal(allMissingTemp.commonPen.missingTemp, 25);

  // 5. Partially missing temperature with cold (1.5°C) -> both cold (-10) and missingTemp (-25)
  resetClean();
  loc.slots[0].temp_c = 1.5;
  loc.slots[1].temp_c = null;
  const partialCold = app.run("getRideScoreInputs(appData.locations.grimbergen, 0, 2)");
  assert.equal(partialCold.extremes.minTemp, 1.5);
  assert.equal(partialCold.commonPen.cold, 10);
  assert.equal(partialCold.commonPen.missingTemp, 25);
  assert.equal(app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2).score"), 65);

  // 6. Thunderstorm & freezing precipitation caps computed upfront and still applied at the end
  resetClean();
  loc.slots[1].weather = { code: 95, icon: "⛈️", text: "Onweer" };
  const thunderInputs = app.run("getRideScoreInputs(appData.locations.grimbergen, 0, 2)");
  assert.deepEqual({ limit: thunderInputs.severeCap.limit, reason: thunderInputs.severeCap.reason }, { limit: 25, reason: "thunder" });
  const offThunder = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  const onThunder = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(offThunder.score, 25);
  assert.equal(onThunder.score, 25);
  assert.equal(offThunder.rows[offThunder.rows.length - 1][1], "max 25");
  assert.equal(onThunder.rows[onThunder.rows.length - 1][1], "max 25");

  resetClean();
  loc.slots[0].weather = { code: 66, icon: "🌧️", text: "Aanvriezende regen" };
  const freezeInputs = app.run("getRideScoreInputs(appData.locations.grimbergen, 0, 2)");
  assert.deepEqual({ limit: freezeInputs.severeCap.limit, reason: freezeInputs.severeCap.reason }, { limit: 35, reason: "freezing" });
  const offFreeze = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  const onFreeze = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  assert.equal(offFreeze.score, 35);
  assert.equal(onFreeze.score, 35);
  assert.equal(offFreeze.rows[offFreeze.rows.length - 1][1], "max 35");
  assert.equal(onFreeze.rows[onFreeze.rows.length - 1][1], "max 35");
});

test("step 7f: isNextHourlySlot guards tail rain slot against gaps while supporting midnight and DST across app.js and engine.js", () => {
  const app = loadAppRuntime();
  const engine = loadEngine();
  const loc = installPayload(app);

  const mkSlot = (time, precipMm, precipModels = null) => ({
    time,
    temp_c: 18,
    apparent_c: 18,
    humidity_pct: 55,
    precip_mm: precipMm,
    precip_models: precipModels,
    solar_wm2: 400,
    visibility_m: 10000,
    weather: { code: 1, icon: "🌤️", text: "Licht bewolkt" },
    wind: { speed_kmh: 10, gusts_kmh: 15, from_deg: 220, bft: 2 },
    mud: { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false },
  });

  const dailySun = {
    "2026-06-15": { sunrise: "06:00", sunset: "21:30" },
    "2026-03-29": { sunrise: "07:00", sunset: "20:00" },
    "2026-10-25": { sunrise: "07:30", sunset: "17:30" },
  };
  loc.daily_sun = dailySun;
  loc.sunrise = "06:00";
  loc.sunset = "21:30";
  loc.daily_forecast = [];

  const cases = [
    ["11 -> 12 -> 13 (complete)", ["2026-06-15T11:00", "2026-06-15T12:00", "2026-06-15T13:00"], true],
    ["11 -> 12 -> 14 (missing 13:00 tail)", ["2026-06-15T11:00", "2026-06-15T12:00", "2026-06-15T14:00"], false],
    ["11 -> 12 -> null (missing tail)", ["2026-06-15T11:00", "2026-06-15T12:00"], false],
    ["23 -> 00 -> 01 (midnight)", ["2026-06-15T23:00", "2026-06-16T00:00", "2026-06-16T01:00"], true],
    ["00 -> 01 -> 03 (DST spring)", ["2026-03-29T00:00", "2026-03-29T01:00", "2026-03-29T03:00"], true],
    ["01 -> 02 -> 02 (DST fall)", ["2026-10-25T01:00", "2026-10-25T02:00", "2026-10-25T02:00"], true],
  ];

  for (const [label, times, expComplete] of cases) {
    loc.slots = times.map(t => mkSlot(t, 0));
    const rain = app.run("getRideRainSummary(appData.locations.grimbergen, 0, 2)");
    assert.equal(rain.complete, expComplete, `${label}: rain.complete`);
    assert.equal(rain.isDry, expComplete, `${label}: rain.isDry (no dryness bonus when incomplete)`);
    const feOff = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2).score");
    const feOn = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2).score");
    const enOff = engine.computeWindowOffroadScore(loc.slots, 0, 2, dailySun, "06:00", "21:30");
    const enOn = engine.computeWindowOnroadScore(loc.slots, 0, 2, dailySun, "06:00", "21:30", new Map());
    assert.equal(feOff, enOff, `${label}: Offroad parity app.js vs engine.js`);
    assert.equal(feOn, enOn, `${label}: Onroad parity app.js vs engine.js`);
  }

  // Gap case (11 -> 12 -> 14): preserves known 0.10 mm rain on 12:00, ignores 5.0 mm + wet models on 14:00, applies -15 missingPrecip, and gives NO dryness bonus
  loc.slots = [
    mkSlot("2026-06-15T11:00", 0),
    mkSlot("2026-06-15T12:00", 0.10),
    mkSlot("2026-06-15T14:00", 5.0, { ecmwf: 5.0, knmi: 5.0 }),
  ];
  const gapRain = app.run("getRideRainSummary(appData.locations.grimbergen, 0, 2)");
  assert.equal(gapRain.complete, false);
  assert.ok(Math.abs(gapRain.total - 0.10) < 1e-12, "known 0.10 mm rain preserved");
  assert.equal(gapRain.isDry, false, "no dryness bonus when tail slot is missing/gapped");
  const gapOff = app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  const gapOn = app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2)");
  // Offroad: 100 - 1 (round(0.10*12)) - 15 (missingPrecip) = 84
  // Onroad: 100 - 32 (wet asphalt pNow=0.10 on 12:00) - 1 (round(0.10*14)) - 15 (missingPrecip) = 52
  assert.equal(gapOff.score, 84);
  assert.equal(gapOn.score, 52);
  assert.ok(gapOff.rows.some(r => r[0].includes("neerslagdata") && r[1] === "−15"));
  assert.ok(gapOn.rows.some(r => r[0].includes("neerslagdata") && r[1] === "−15"));
  assert.equal(engine.computeWindowOffroadScore(loc.slots, 0, 2, dailySun, "06:00", "21:30"), 84);
  assert.equal(engine.computeWindowOnroadScore(loc.slots, 0, 2, dailySun, "06:00", "21:30", new Map()), 52);

  // Planner ranking must NOT give +10 dryness bonus to incomplete gap window over an equally-scoring complete dry window
  const ranked = app.run(`rankRideCandidates([
    { score: 80, rainComplete: false, rainTotal: 0.10, isDry: false, startIdx: 0 },
    { score: 75, rainComplete: true, rainTotal: 0.0, isDry: true, startIdx: 1 }
  ])`);
  assert.equal(ranked[0].startIdx, 1, "complete dry window (+10 bonus -> 85) beats incomplete gapped window (no bonus -> 80)");
});

test("step 7g: explicit null slots in loc.slots never throw in getDayPrecipSum, scoring details, or engine", () => {
  const app = loadAppRuntime();
  const engine = loadEngine();
  const loc = installPayload(app);

  const mkSlot = (time, precipMm) => ({
    time,
    temp_c: 18,
    apparent_c: 18,
    humidity_pct: 55,
    precip_mm: precipMm,
    precip_models: null,
    solar_wm2: 400,
    visibility_m: 10000,
    weather: { code: 1, icon: "🌤️", text: "Licht bewolkt" },
    wind: { speed_kmh: 10, gusts_kmh: 15, from_deg: 220, bft: 2 },
    mud: { score: 0, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, frozen: false },
  });

  const dailySun = { "2026-06-15": { sunrise: "06:00", sunset: "21:30" } };
  loc.daily_sun = dailySun;
  loc.sunrise = "06:00";
  loc.sunset = "21:30";
  loc.daily_forecast = []; // forces getDayPrecipSum to iterate loc.slots

  // 1. Explicit null tail slot [11:00, 12:00, null] with empty daily_forecast
  loc.slots = [mkSlot("2026-06-15T11:00", 0), mkSlot("2026-06-15T12:00", 0), null];
  const rainNullTail = app.run("getRideRainSummary(appData.locations.grimbergen, 0, 2)");
  assert.equal(rainNullTail.complete, false);
  assert.equal(rainNullTail.isDry, false);
  assert.equal(app.run('getDayPrecipSum(appData.locations.grimbergen, "2026-06-15")'), 0);
  assert.equal(app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2).score"), 85);
  assert.equal(app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2).score"), 85);
  assert.equal(engine.computeWindowOffroadScore(loc.slots, 0, 2, dailySun, "06:00", "21:30"), 85);
  assert.equal(engine.computeWindowOnroadScore(loc.slots, 0, 2, dailySun, "06:00", "21:30", new Map()), 85);

  // 2. getDayPrecipSum sums valid slots while skipping explicit null entries
  loc.slots = [mkSlot("2026-06-15T11:00", 0.4), null, mkSlot("2026-06-15T12:00", 0.2), undefined];
  assert.ok(Math.abs(app.run('getDayPrecipSum(appData.locations.grimbergen, "2026-06-15")') - 0.6) < 1e-12);

  // 2b. getDayPrecipSum & isDayPrecipSlot: middernacht, jaargrens, zomer-/wintertijd en ontbrekend eindslot
  loc.slots = [
    mkSlot("2026-06-15T00:00", 5.0), // 23–24u van 14 jun -> hoort NIET bij 15 jun
    mkSlot("2026-06-15T01:00", 0.3),
    mkSlot("2026-06-15T23:00", 0.4),
    mkSlot("2026-06-16T00:00", 1.2), // 23–24u van 15 jun -> hoort WEL bij 15 jun
    mkSlot("2026-06-16T01:00", 4.0), // 00–01u van 16 jun -> hoort NIET bij 15 jun
  ];
  assert.ok(Math.abs(app.run('getDayPrecipSum(appData.locations.grimbergen, "2026-06-15")') - 1.9) < 1e-12);
  assert.ok(Math.abs(app.run('getDayPrecipSum(appData.locations.grimbergen, "2026-06-16")') - 4.0) < 1e-12);

  // Jaargrens: 2026-12-31 omvat 2027-01-01T00:00
  assert.equal(app.run('isDayPrecipSlot("2027-01-01T00:00", "2026-12-31")'), true);
  assert.equal(app.run('isDayPrecipSlot("2026-12-31T00:00", "2026-12-31")'), false);

  // Zomertijd (2026-03-29: geen 02:00) & wintertijd (2026-10-25: dubbel 02:00) + ontbrekend eindslot
  loc.slots = [
    mkSlot("2026-03-29T00:00", 9.0),
    mkSlot("2026-03-29T01:00", 0.2),
    mkSlot("2026-03-29T03:00", 0.3),
    mkSlot("2026-03-30T00:00", 0.5),
  ];
  assert.ok(Math.abs(app.run('getDayPrecipSum(appData.locations.grimbergen, "2026-03-29")') - 1.0) < 1e-12);

  loc.slots = [
    mkSlot("2026-10-25T00:00", 8.0),
    mkSlot("2026-10-25T02:00", 0.4),
    mkSlot("2026-10-25T02:00", 0.6),
    mkSlot("2026-10-26T00:00", 0.5),
  ];
  assert.ok(Math.abs(app.run('getDayPrecipSum(appData.locations.grimbergen, "2026-10-25")') - 1.5) < 1e-12);

  // Ontbrekend eindslot (geen 00:00 van volgende dag aanwezig) -> telt beschikbare 01:00..23:00 zonder fout
  loc.slots = [mkSlot("2026-06-15T00:00", 3.0), mkSlot("2026-06-15T14:00", 0.7)];
  assert.ok(Math.abs(app.run('getDayPrecipSum(appData.locations.grimbergen, "2026-06-15")') - 0.7) < 1e-12);

  // 3. Explicit null inside ride window [11:00, null, 13:00] -> incomplete / null, never throws
  loc.slots = [mkSlot("2026-06-15T11:00", 0), null, mkSlot("2026-06-15T13:00", 0)];
  assert.equal(app.run("hasContiguousWindow(appData.locations.grimbergen.slots, 0, 2)"), false);
  assert.equal(app.run("computeOffroadScoreDetails(appData.locations.grimbergen, 0, 2).incomplete"), true);
  assert.equal(app.run("computeOnroadScoreDetails(appData.locations.grimbergen, 0, 2).incomplete"), true);
  assert.equal(engine.computeWindowOffroadScore(loc.slots, 0, 2, dailySun, "06:00", "21:30"), null);
  assert.equal(engine.computeWindowOnroadScore(loc.slots, 0, 2, dailySun, "06:00", "21:30", new Map()), null);
  assert.equal(engine.slotWindowDark([null], 0, 1, dailySun, "06:00", "21:30"), null);
});

test("step 8b.1: open GPX modal defers SW APPLY_UPDATE and reload until modal closes", () => {
  const app = loadAppRuntime();
  let posted = 0;
  let reloaded = 0;
  app.ctx.window.location.reload = () => { reloaded++; };
  const fakeWaiting = { postMessage(msg) { if (msg?.type === "APPLY_UPDATE") posted++; } };

  // Open GPX modal -> requestSafeSwUpdate defers without sending APPLY_UPDATE or reloading
  app.element("gpxModal").classList.add("open");
  app.set("pendingSwReload", true);
  app.ctx.__w = fakeWaiting;
  app.run("requestSafeSwUpdate(__w)");
  delete app.ctx.__w;
  assert.equal(posted, 0, "no APPLY_UPDATE while GPX modal is open");
  assert.equal(reloaded, 0, "no reload while GPX modal is open");

  // Flushing while modal is still open does nothing
  app.run("flushPendingSwReload()");
  assert.equal(posted, 0);
  assert.equal(reloaded, 0);

  // Closing GPX modal flushes the deferred update & reload cleanly
  app.run("closeGpxModal()");
  assert.equal(posted, 1, "APPLY_UPDATE sent once GPX modal closes");
  assert.equal(reloaded, 1, "deferred reload runs once GPX modal closes");

  // Step 8b.3: retryPendingSwUpdate re-sends APPLY_UPDATE when a waiting worker exists (e.g. after second tab closed)
  app.ctx.navigator.serviceWorker = { controller: {} };
  app.ctx.__reg = { waiting: fakeWaiting };
  app.run("swReg = __reg");
  delete app.ctx.__reg;
  app.run("retryPendingSwUpdate()");
  assert.equal(posted, 2, "retryPendingSwUpdate re-requests APPLY_UPDATE when no modal is open");

  // Still respects open modal on retry
  app.element("gpxModal").classList.add("open");
  app.run("retryPendingSwUpdate()");
  assert.equal(posted, 2, "retryPendingSwUpdate defers when GPX modal is open");
});

test("step 7h.1: Smart Ride Planner and GPX departure comparison delegate window continuity to hasContiguousWindow", () => {
  const app = loadAppRuntime();
  const loc = setupGpx(app);

  // Remove 11:00 slot on tomorrow (2026-06-16) to create a gap 10:00 -> 12:00.
  // Make all other slots rainy so a non-skipped 10:00 window would otherwise rank #1.
  const tomorrow = "2026-06-16";
  loc.slots = loc.slots.filter(s => s.time !== `${tomorrow}T11:00`);
  const idx10 = loc.slots.findIndex(s => s.time === `${tomorrow}T10:00`);
  assert.ok(idx10 >= 0, "10:00 slot on tomorrow exists");
  for (const s of loc.slots) {
    if (!s.time.startsWith(`${tomorrow}T10:`) && !s.time.startsWith(`${tomorrow}T12:`) && !s.time.startsWith(`${tomorrow}T13:`) && !s.time.startsWith(`${tomorrow}T14:`)) {
      s.precip_mm = 3.0;
    }
  }

  // Spy on both hasContiguousWindow and computeOnroadRideScore:
  // if Planner/GPX delegate directly before scoring, idx10 is checked by hasContiguousWindow
  // (returning false) and computeOnroadRideScore is never even invoked for idx10.
  app.run(`
    globalThis.__origHasContiguous = hasContiguousWindow;
    globalThis.__origOnroadScore = computeOnroadRideScore;
    globalThis.__rejectedIdx10 = 0;
    globalThis.__scoredIdx10 = 0;
    hasContiguousWindow = function(slots, startIdx, hours, tz) {
      const ok = globalThis.__origHasContiguous(slots, startIdx, hours, tz);
      if (startIdx === ${idx10} && !ok) globalThis.__rejectedIdx10++;
      return ok;
    };
    computeOnroadRideScore = function(locArg, startIdx, hours) {
      if (startIdx === ${idx10}) globalThis.__scoredIdx10++;
      return globalThis.__origOnroadScore(locArg, startIdx, hours);
    };
  `);

  const plan = app.run('computeSmartPlan(appData.locations.grimbergen, "onroad", 2, "tomorrow")');
  assert.equal(app.run("globalThis.__rejectedIdx10"), 1, "Smart Ride Planner rejects idx10 directly via hasContiguousWindow");
  assert.equal(app.run("globalThis.__scoredIdx10"), 0, "Smart Ride Planner never scores gapped idx10");
  assert.ok(plan.length > 0, "Smart Ride Planner still finds contiguous tomorrow windows");
  assert.ok(plan.every(c => c.startHm !== "10:00"), "Smart Ride Planner skips gapped 10:00 window");
  assert.ok(plan.some(c => c.startHm === "12:00"), "Smart Ride Planner picks contiguous 12:00 window");

  // Reset spy counters and check GPX departure comparison
  app.run("globalThis.__rejectedIdx10 = 0; globalThis.__scoredIdx10 = 0; renderGpxModal();");
  assert.equal(app.run("globalThis.__rejectedIdx10"), 1, "GPX departure comparison rejects idx10 directly via hasContiguousWindow");
  assert.equal(app.run("globalThis.__scoredIdx10"), 0, "GPX departure comparison never scores gapped idx10");
  const gpxHtml = app.element("gpxModalBody").innerHTML;
  assert.doesNotMatch(gpxHtml, /Morgen 10:00[–-]12:00/, "GPX departure comparison skips gapped 10:00 window");
  assert.match(gpxHtml, /Morgen 12:00–14:00/, "GPX departure comparison includes contiguous 12:00 window");
});

test("step 7h.2: timezone-aware DST continuity, non-existent spring times, fall-back ambiguity, and Beste fietsmoment", () => {
  const app = loadAppRuntime();
  const engine = loadEngine();

  // 1. Pairwise matrix across timezones (app/ride-window.js + engine.js parity)
  const cases = [
    ["Europe/Brussels", "2026-03-29T01:00", "2026-03-29T03:00", true],
    ["Europe/Brussels", "2026-10-25T02:00", "2026-10-25T02:00", true],
    ["Europe/Brussels", "2026-06-15T01:00", "2026-06-15T03:00", false],
    ["Europe/Brussels", "2026-06-15T02:00", "2026-06-15T02:00", false],
    ["America/New_York", "2026-03-08T01:00", "2026-03-08T03:00", true],
    ["America/New_York", "2026-11-01T01:00", "2026-11-01T01:00", true],
    ["America/New_York", "2026-03-29T01:00", "2026-03-29T03:00", false],
    ["Europe/London", "2026-03-29T00:00", "2026-03-29T02:00", true],
    ["Europe/London", "2026-10-25T01:00", "2026-10-25T01:00", true],
    ["Asia/Tokyo", "2026-03-29T01:00", "2026-03-29T03:00", false],
    ["UTC", "2026-10-25T02:00", "2026-10-25T02:00", false],
    ["Europe/Brussels", "2026-06-15T23:00", "2026-06-16T00:00", true],
    // Negative tests for non-existent spring-forward local times
    ["Europe/Brussels", "2026-03-29T01:00", "2026-03-29T02:00", false],
    ["Europe/Brussels", "2026-03-29T02:00", "2026-03-29T03:00", false],
    ["America/New_York", "2026-03-08T01:00", "2026-03-08T02:00", false],
    ["America/New_York", "2026-03-08T02:00", "2026-03-08T03:00", false],
    ["Europe/London", "2026-03-29T00:00", "2026-03-29T01:00", false],
    ["Europe/London", "2026-03-29T01:00", "2026-03-29T02:00", false],
  ];

  for (const [tz, t1, t2, expected] of cases) {
    const fePair = app.run(`isNextHourlySlot({ time: "${t1}" }, { time: "${t2}" }, "${tz}")`);
    const enPair = engine.isNextHourlySlot({ time: t1 }, { time: t2 }, tz);
    assert.equal(fePair, expected, `frontend isNextHourlySlot(${t1} -> ${t2}, ${tz})`);
    assert.equal(enPair, expected, `engine isNextHourlySlot(${t1} -> ${t2}, ${tz})`);
  }

  // Non-existent spring-forward time rejected even for 1-hour windows
  for (const [tz, badTime] of [
    ["Europe/Brussels", "2026-03-29T02:00"],
    ["America/New_York", "2026-03-08T02:00"],
    ["Europe/London", "2026-03-29T01:00"],
  ]) {
    assert.equal(app.run(`hasContiguousWindow([{ time: "${badTime}" }], 0, 1, "${tz}")`), false, `frontend rejects non-existent 1h ${badTime} (${tz})`);
    assert.equal(engine.hasContiguousWindow([{ time: badTime }], 0, 1, tz), false, `engine rejects non-existent 1h ${badTime} (${tz})`);
  }

  // 2. Fall-back ambiguity & chain continuity:
  //    [01:00, 02:00, 02:00, 03:00] valid, [01:00, 02:00, 03:00] missing repeated hour, [02:00, 02:00, 02:00] invalid
  const mkDry = (time, precip_mm = 0) => ({
    time,
    temp_c: 18,
    humidity_pct: 55,
    precip_mm,
    solar_wm2: 400,
    visibility_m: 10000,
    weather: { code: 1, icon: "☀️", text: "Helder" },
    mud: { score: 0, frozen: false, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0 },
    wind: { speed_kmh: 10, gusts_kmh: 15, from_deg: 270 },
    precip_models: { knmi: 0, icon: 0 },
  });

  const beFallFull = [mkDry("2026-10-25T01:00"), mkDry("2026-10-25T02:00"), mkDry("2026-10-25T02:00"), mkDry("2026-10-25T03:00")];
  const beFallMissingRepeat = [mkDry("2026-10-25T01:00"), mkDry("2026-10-25T02:00"), mkDry("2026-10-25T03:00", 5.0)];
  const beFallTriple = [mkDry("2026-10-25T02:00"), mkDry("2026-10-25T02:00"), mkDry("2026-10-25T02:00")];
  const nyFallFull = [mkDry("2026-11-01T00:00"), mkDry("2026-11-01T01:00"), mkDry("2026-11-01T01:00"), mkDry("2026-11-01T02:00")];
  const nyFallMissingRepeat = [mkDry("2026-11-01T00:00"), mkDry("2026-11-01T01:00"), mkDry("2026-11-01T02:00", 5.0)];

  app.set("__beFallFull", beFallFull);
  app.set("__beFallMissingRepeat", beFallMissingRepeat);
  app.set("__beFallTriple", beFallTriple);
  app.set("__nyFallFull", nyFallFull);
  app.set("__nyFallMissingRepeat", nyFallMissingRepeat);

  assert.equal(app.run('hasContiguousWindow(__beFallFull, 0, 4, "Europe/Brussels")'), true);
  assert.equal(engine.hasContiguousWindow(beFallFull, 0, 4, "Europe/Brussels"), true);
  assert.equal(app.run('hasContiguousWindow(__beFallMissingRepeat, 0, 3, "Europe/Brussels")'), false);
  assert.equal(engine.hasContiguousWindow(beFallMissingRepeat, 0, 3, "Europe/Brussels"), false);
  assert.equal(app.run('hasContiguousWindow(__beFallTriple, 0, 3, "Europe/Brussels")'), false);
  assert.equal(engine.hasContiguousWindow(beFallTriple, 0, 3, "Europe/Brussels"), false);
  assert.equal(app.run('hasContiguousWindow(__nyFallFull, 0, 4, "America/New_York")'), true);
  assert.equal(engine.hasContiguousWindow(nyFallFull, 0, 4, "America/New_York"), true);
  assert.equal(app.run('hasContiguousWindow(__nyFallMissingRepeat, 0, 3, "America/New_York")'), false);
  assert.equal(engine.hasContiguousWindow(nyFallMissingRepeat, 0, 3, "America/New_York"), false);

  // Tail rain slot on missing repeated hour must be rejected (-15 missingPrecip, ignoring 5.0 mm on 03:00) in both app.js and engine.js
  const locBeMissing = { timezone: "Europe/Brussels", sunrise: "06:00", sunset: "21:30", daily_sun: {}, slots: beFallMissingRepeat };
  app.set("__locBeMissing", locBeMissing);
  const feRainMissing = app.run("getRideRainSummary(__locBeMissing, 0, 2)");
  assert.equal(feRainMissing.complete, false, "getRideRainSummary detects missing second 02:00 tail slot");
  assert.equal(feRainMissing.total, 0, "5.0 mm on skipped 03:00 slot is not counted");
  assert.equal(app.run("computeOffroadScoreDetails(__locBeMissing, 0, 2).score"), 75, "frontend offroad: 100 - 10(dark) - 15(missingPrecip)");
  assert.equal(engine.computeWindowOffroadScore(beFallMissingRepeat, 0, 2, {}, "06:00", "21:30", "Europe/Brussels"), 75, "engine offroad parity");
  assert.equal(app.run("computeOnroadScoreDetails(__locBeMissing, 0, 2).score"), 75, "frontend onroad: 100 - 10(dark) - 15(missingPrecip)");
  assert.equal(engine.computeWindowOnroadScore(beFallMissingRepeat, 0, 2, {}, "06:00", "21:30", new Map(), "Europe/Brussels"), 75, "engine onroad parity");

  // 3. Full America/New_York spring-forward scoring parity (01:00 -> 03:00 -> 04:00)
  const nySpringSlots = [mkDry("2026-03-08T01:00"), mkDry("2026-03-08T03:00"), mkDry("2026-03-08T04:00")];
  const locNySpring = { timezone: "America/New_York", sunrise: "06:00", sunset: "21:30", daily_sun: {}, slots: nySpringSlots };
  app.set("__locNySpring", locNySpring);
  assert.equal(app.run("getRideRainSummary(__locNySpring, 0, 2).complete"), true, "NY spring-forward rain slots complete");
  assert.equal(app.run("computeOffroadScoreDetails(__locNySpring, 0, 2).score"), 90, "frontend NY spring offroad (dark -10 only)");
  assert.equal(engine.computeWindowOffroadScore(nySpringSlots, 0, 2, {}, "06:00", "21:30", "America/New_York"), 90, "engine NY spring offroad parity");
  assert.equal(app.run("computeOnroadScoreDetails(__locNySpring, 0, 2).score"), 90, "frontend NY spring onroad (dark -10 only)");
  assert.equal(engine.computeWindowOnroadScore(nySpringSlots, 0, 2, {}, "06:00", "21:30", new Map(), "America/New_York"), 90, "engine NY spring onroad parity");

  // Same NY slots under Europe/Brussels must be rejected (2026-03-08 is NOT EU DST)
  assert.equal(engine.computeWindowOffroadScore(nySpringSlots, 0, 2, {}, "06:00", "21:30", "Europe/Brussels"), null);

  // 4. Invalid timezone falls back gracefully to Europe/Brussels without throwing, and formatter cache is reused
  assert.equal(app.run('isNextHourlySlot({ time: "2026-03-29T01:00" }, { time: "2026-03-29T03:00" }, "Invalid/Zone")'), true);
  assert.equal(engine.isNextHourlySlot({ time: "2026-03-29T01:00" }, { time: "2026-03-29T03:00" }, "Invalid/Zone"), true);
  assert.ok(app.run("resolveSlotUtcInstants._fmtCache.has('Europe/Brussels')"), "Intl.DateTimeFormat cache populated");

  // 5. Beste fietsmoment (app.js evalCand) delegates to hasContiguousWindow and preserves same-day guard
  const appBest = loadAppRuntime();
  const locBest = installPayload(appBest);
  const today = "2026-06-15";
  // Remove 11:00 today so 10:00..12:00 is gapped, and make all other today slots rainy except 10:00 and 12:00..14:00
  locBest.slots = locBest.slots.filter(s => s.time !== `${today}T11:00`);
  for (const s of locBest.slots) {
    s.offroad_scores = null;
    s.onroad_scores = null;
    if (s.time.startsWith(today) && !["10:00", "12:00", "13:00", "14:00"].includes(s.time.slice(11, 16))) {
      s.precip_mm = 4.0;
    }
  }
  appBest.run("rideHours = 2; selectedSlotIdx = 0; render();");
  const dashHtml = appBest.element("app").innerHTML;
  assert.doesNotMatch(dashHtml, /Beste fietsmoment vandaag:<\/strong>\s*10:00\s*–\s*12:00/, "Beste fietsmoment skips gapped 10:00 window");
  assert.match(dashHtml, /Beste fietsmoment vandaag:<\/strong>\s*12:00\s*–\s*14:00/, "Beste fietsmoment picks contiguous 12:00 window");
});

test("step 7h.3c.3: dashboard matchedNowSlot and checkHourRollover distinguish first vs second fall-back 02:00 hour", () => {
  // Load runtime at 2026-10-25T00:30:00Z (02:30 CEST = 1st 02:00) with a mutable clock
  const app = loadAppRuntime({ now: "2026-10-25T00:30:00Z" });
  const payload = installPayload(app);
  const mkSlot = (time, temp_c, weatherText) => ({
    time,
    temp_c,
    apparent_c: temp_c - 1,
    humidity_pct: 80,
    precip_mm: 0,
    solar_wm2: 0,
    visibility_m: 10000,
    weather: { code: 2, icon: "⛅", text: weatherText },
    mud: { score: 10, level: "dry", label: "Droog", color: "#4ade80", rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, rain_48h_mm: 0, frozen: false },
    wind: { speed_kmh: 10, gusts_kmh: 15, from_deg: 270, depart_deg: 270, depart_compass: "W", bft: 2 },
    offroad_scores: [80, 80, 80, 80, 80, 80, 80, 80],
    onroad_scores: [80, 80, 80, 80, 80, 80, 80, 80],
  });
  // Cached payload containing BOTH summer 02:00 (11.5°C) and winter 02:00 (7.5°C)
  payload.slots = [
    mkSlot("2026-10-25T01:00", 12.0, "Bewolkt"),
    mkSlot("2026-10-25T02:00", 11.5, "Zomeruur"),
    mkSlot("2026-10-25T02:00", 7.5, "Winteruur"),
    mkSlot("2026-10-25T03:00", 6.0, "Helder"),
  ];
  payload.current = payload.slots[0];

  // 1. At 00:30Z (first 02:00 CEST): matchedNowSlot & firstVisibleSlotIdx pick summer 02:00 (11.5°C)
  app.run("lastRenderedHourKey = brusselsNow().hourKey; render();");
  const headerSummer = app.element("headerMeta").innerHTML;
  const summerHourKey = app.run("brusselsNow().hourKey");
  assert.equal(app.run("firstVisibleSlotIdx(appData.locations[selectedLoc])"), 1, "firstVisibleSlotIdx picks 1st 02:00 at 00:30Z");
  assert.match(headerSummer, /Nu[\s\S]*11\.5°C/, "first 02:00 selects summer 02:00 slot (11.5°C)");
  assert.doesNotMatch(headerSummer, /7\.5°C/, "first 02:00 does not pick winter 02:00 slot");

  // 2. Advance clock by 1 hour to 01:30Z (second 02:00 CET): hourKey changes, checkHourRollover triggers render,
  //    and matchedNowSlot + firstVisibleSlotIdx pick winter 02:00 (7.5°C) from the same cached payload!
  app.run(`
    const RealDate = Date;
    const tWin = RealDate.parse("2026-10-25T01:30:00Z");
    Date = class extends RealDate {
      constructor(...args) { super(...(args.length ? args : [tWin])); }
      static now() { return tWin; }
    };
  `);
  const winterHourKey = app.run("brusselsNow().hourKey");
  assert.notEqual(winterHourKey, summerHourKey, "hourKey changes between 1st and 2nd 02:00 hour");
  assert.equal(app.run("firstVisibleSlotIdx(appData.locations[selectedLoc])"), 2, "firstVisibleSlotIdx picks 2nd 02:00 at 01:30Z");
  app.run("checkHourRollover();");
  const headerWinter = app.element("headerMeta").innerHTML;
  assert.match(headerWinter, /Nu[\s\S]*7\.5°C/, "second 02:00 rollover selects winter 02:00 slot (7.5°C)");
  assert.doesNotMatch(headerWinter, /11\.5°C/, "second 02:00 does not stay stuck on summer 02:00 slot");

  // 3. Cached payload starting directly at [winter 02:00, 03:00] or with a gap before [winter 02:00, 03:00]
  //    both resolve winter 02:00 via lookahead
  const winOnlySlots = [mkSlot("2026-10-25T02:00", 7.5, "Winteruur"), mkSlot("2026-10-25T03:00", 6.0, "Helder")];
  app.set("__winOnlySlots", winOnlySlots);
  const matched = app.run('findMatchingNowSlot(__winOnlySlots, brusselsNow("Europe/Brussels"), "Europe/Brussels")');
  assert.equal(matched?.temp_c, 7.5);
  const gappedUtc = app.run('resolveHourlyTimesUtc(["2026-10-24T23:00", "2026-10-25T02:00", "2026-10-25T03:00"], "Europe/Brussels")');
  assert.equal(gappedUtc[1], Date.parse("2026-10-25T01:00:00Z"), "lookahead resolves winter 02:00 even after a gap");

  // 4. Stale loc.current from 1st 02:00 (generated_at 00:15Z) is not labelled "Nu" at 01:30Z when 2nd 02:00 is missing
  payload.slots = [mkSlot("2026-10-25T03:00", 6.0, "Helder")];
  payload.current = mkSlot("2026-10-25T02:00", 11.5, "Zomeruur");
  app.run('appData.generated_at = "2026-10-25T00:15:00Z"; render();');
  const staleCurrentHeader = app.element("headerMeta").innerHTML;
  assert.doesNotMatch(staleCurrentHeader, /·\s*Nu\s*·/, "stale summer 02:00 current is not labeled Nu during winter 02:00");

  // 5. Step 7h.3c.1-fix: even with a fresh generated_at (01:15Z), an ambiguous loc.current from another date is NOT "Nu",
  //    whereas matching 2026-10-25T02:00 with fresh generated_at (01:15Z) IS "Nu"
  payload.current = mkSlot("2025-10-26T02:00", 9.0, "Vorig jaar");
  app.run('appData.generated_at = "2026-10-25T01:15:00Z"; render();');
  assert.doesNotMatch(app.element("headerMeta").innerHTML, /·\s*Nu\s*·/, "ambiguous loc.current from another date is not labeled Nu");
  payload.current = mkSlot("2026-10-25T02:00", 7.5, "Winteruur");
  app.run('appData.generated_at = "2026-10-25T01:15:00Z"; render();');
  assert.match(app.element("headerMeta").innerHTML, /·\s*Nu\s*·/, "matching ambiguous loc.current with fresh generated_at is labeled Nu");
});

test("step 7h.4: timezone-aware getRideEndTime, daylight/twilight checks, midnight crossing, and fractional GPX across DST", () => {
  const app = loadAppRuntime({ now: "2026-03-29T00:00:00Z" });
  const payload = installPayload(app);
  const mkSlot = (time) => ({
    time,
    temp_c: 12,
    apparent_c: 11,
    humidity_pct: 70,
    precip_mm: 0,
    solar_wm2: 100,
    visibility_m: 10000,
    weather: { code: 1, icon: "🌤️", text: "Licht bewolkt" },
    mud: { score: 10, level: "dry", label: "Droog", color: "#4ade80", rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, rain_48h_mm: 0, frozen: false },
    wind: { speed_kmh: 10, gusts_kmh: 15, from_deg: 270, depart_deg: 270, depart_compass: "W", bft: 2 },
    offroad_scores: [85, 85, 85, 85, 85, 85, 85, 85],
    onroad_scores: [85, 85, 85, 85, 85, 85, 85, 85],
  });

  // 1. Spring-forward (2026-03-29, sunrise 07:29, sunset 20:09):
  //    - 01:00 + 1u -> 03:00 (before sunrise only)
  //    - 01:00 + 2u -> 04:00 (before sunrise only)
  //    - 01:00 + 19u -> 21:00 (BOTH before sunrise AND after sunset, whereas naive 1+19=20:00 <= 20:09 missed sunset!)
  //    - 18:00 + 2u -> 20:00 (around dusk with civil twilight)
  payload.timezone = "Europe/Brussels";
  payload.lat = 50.934;
  payload.daily_sun = {
    "2026-03-29": { sunrise: "07:29", sunset: "20:09" },
    "2026-06-15": { sunrise: "05:30", sunset: "22:00" },
    "2026-10-25": { sunrise: "07:20", sunset: "17:25" },
  };
  payload.slots = [
    mkSlot("2026-03-29T01:00"),
    mkSlot("2026-03-29T03:00"),
    mkSlot("2026-03-29T04:00"),
    mkSlot("2026-03-29T18:00"),
    mkSlot("2026-03-29T19:00"),
    mkSlot("2026-03-29T20:00"),
  ];
  const chkSpring1 = app.run("computeRideWindowChecks(appData.locations[selectedLoc], 0, 1)");
  const chkSpring2 = app.run("computeRideWindowChecks(appData.locations[selectedLoc], 0, 2)");
  const chkSpring19 = app.run("computeRideWindowChecks(appData.locations[selectedLoc], 0, 19)");
  const chkSpringDusk = app.run("computeRideWindowChecks(appData.locations[selectedLoc], 3, 2)");
  assert.equal(chkSpring1.endHm, "03:00", "spring-forward 01:00 + 1u -> 03:00");
  assert.equal(chkSpring2.endHm, "04:00", "spring-forward 01:00 + 2u -> 04:00");
  assert.match(chkSpring2.lightCheck.text, /Vertrek vóór zonsopgang.*schemering vanaf/, "spring-forward 01:00 + 2u shows sunrise + twilight");
  assert.equal(chkSpring19.endHm, "21:00", "spring-forward 01:00 + 19u -> 21:00");
  assert.match(chkSpring19.lightCheck.text, /Vertrek vóór zonsopgang.*én aankomst na zonsondergang/, "spring-forward 01:00 + 19u detects finish after sunset");
  assert.equal(chkSpringDusk.endHm, "20:00", "18:00 + 2u -> 20:00");
  assert.match(chkSpringDusk.lightCheck.text, /Rond schemering.*schemering tot/, "18:00 + 2u detects dusk + twilight");

  // 2. Fall-back (2026-10-25, sunrise 07:20, sunset 17:25):
  //    - 01:00 + 2u -> 02:00 winteruur
  //    - 01:00 + 17u -> 17:00 CET (before sunrise ONLY; naive 1+17=18:00 wrongly claimed after sunset!)
  //    - 02:00 summer + 1u -> 02:00 winteruur
  //    - 02:00 winter + 1u -> 03:00 CET
  payload.slots = [
    mkSlot("2026-10-25T01:00"),
    mkSlot("2026-10-25T02:00"),
    mkSlot("2026-10-25T02:00"),
    mkSlot("2026-10-25T03:00"),
  ];
  const chkFall01_2 = app.run("computeRideWindowChecks(appData.locations[selectedLoc], 0, 2)");
  const chkFall01_17 = app.run("computeRideWindowChecks(appData.locations[selectedLoc], 0, 17)");
  const chkFallSum = app.run("computeRideWindowChecks(appData.locations[selectedLoc], 1, 1)");
  const chkFallWin = app.run("computeRideWindowChecks(appData.locations[selectedLoc], 2, 1)");
  assert.equal(chkFall01_2.endHm, "02:00");
  assert.equal(chkFall01_17.endHm, "17:00");
  assert.match(chkFall01_17.lightCheck.text, /Vertrek vóór zonsopgang/, "fall-back 01:00 + 17u is before sunrise");
  assert.doesNotMatch(chkFall01_17.lightCheck.text, /aankomst na zonsondergang/, "fall-back 01:00 + 17u finishes at 17:00 BEFORE 17:25 sunset");
  assert.equal(chkFallSum.endHm, "02:00");
  assert.equal(chkFallWin.endHm, "03:00");

  // 3. Normal day midnight crossing (21:00 + 4u -> 01:00 next day, sunset 22:00): MUST report after sunset, NOT daylight!
  payload.slots = [mkSlot("2026-06-15T21:00"), mkSlot("2026-06-15T22:00"), mkSlot("2026-06-15T23:00"), mkSlot("2026-06-16T00:00")];
  const chkMid = app.run("computeRideWindowChecks(appData.locations[selectedLoc], 0, 4)");
  assert.equal(chkMid.endHm, "01:00");
  assert.match(chkMid.lightCheck.text, /Na zonsondergang/, "21:00 + 4u crossing midnight is after sunset");
  assert.equal(app.run("isWindowDark(appData.locations[selectedLoc], 0, 4)"), true);

  // 4. GPX fractional duration (1u30) across spring-forward: 01:00 + 1.5h -> 03:30 (netto)
  const gpxApp = loadAppRuntime({ now: "2026-03-29T00:00:00Z" });
  const gpxLoc = setupGpx(gpxApp);
  gpxLoc.timezone = "Europe/Brussels";
  gpxLoc.daily_sun = { "2026-03-29": { sunrise: "07:29", sunset: "20:09" } };
  gpxLoc.slots = [
    mkSlot("2026-03-29T01:00"),
    mkSlot("2026-03-29T03:00"),
    mkSlot("2026-03-29T04:00"),
    mkSlot("2026-03-29T05:00"),
  ];
  gpxApp.run('gpxData.totalDistKm = 30; gpxData.avgSpeedKmh = 20; gpxBike = "road"; gpxSlotIdx = 0; renderGpxModal();');
  const gpxHtml = gpxApp.element("gpxModalBody").innerHTML;
  assert.match(gpxHtml, /01:00 → 03:30 \(netto\)/, "GPX 1u30 across spring-forward displays 01:00 → 03:30 (netto)");
});

test("step 7h.4a: remaining dry daylight hours enforce hourly UTC continuity across gaps and preserve 0.05 mm threshold", () => {
  const app = loadAppRuntime({ now: "2026-06-15T10:00:00Z" });
  const mk = (time, precip_mm = 0) => ({
    time,
    precip_mm,
    temp_c: 18,
    apparent_c: 18,
    humidity_pct: 60,
    solar_wm2: 400,
    visibility_m: 10000,
    weather: { code: 1, icon: "🌤️", text: "Licht bewolkt" },
    mud: { score: 5, level: "dry", label: "Droog", color: "#4ade80", rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, rain_48h_mm: 0, frozen: false },
    wind: { speed_kmh: 10, gusts_kmh: 15, from_deg: 270, depart_deg: 270, depart_compass: "W", bft: 2 },
    offroad_scores: [90, 90, 90, 90, 90, 90, 90, 90],
    onroad_scores: [90, 90, 90, 90, 90, 90, 90, 90],
  });

  // Exact scenario from review: 14:00 (0mm), 15:00 (0mm), 17:00 (0mm) -> only 1 contiguous dry hour (14->15), NOT 2!
  app.set("__dryLoc", {
    timezone: "Europe/Brussels",
    slots: [mk("2026-06-15T14:00", 0), mk("2026-06-15T15:00", 0), mk("2026-06-15T17:00", 0)],
  });
  assert.equal(app.run('countDryDaylightHours(__dryLoc, 0, "2026-06-15", 20 * 60)'), 1);

  // Gap immediately on first step (14:00 -> 16:00) -> 0 hours
  app.set("__dryLoc", {
    timezone: "Europe/Brussels",
    slots: [mk("2026-06-15T14:00", 0), mk("2026-06-15T16:00", 0)],
  });
  assert.equal(app.run('countDryDaylightHours(__dryLoc, 0, "2026-06-15", 20 * 60)'), 0);

  // Preserves < 0.05 mm/h threshold (0.04 passes, 0.05 stops)
  app.set("__dryLoc", {
    timezone: "Europe/Brussels",
    slots: [mk("2026-06-15T14:00", 0), mk("2026-06-15T15:00", 0.04), mk("2026-06-15T16:00", 0.05)],
  });
  assert.equal(app.run('countDryDaylightHours(__dryLoc, 0, "2026-06-15", 20 * 60)'), 1);

  // Preserves sunset boundary and rejects non-DST 01:00 -> 03:00 jump
  app.set("__dryLoc", {
    timezone: "Europe/Brussels",
    slots: [mk("2026-06-15T15:00", 0), mk("2026-06-15T16:00", 0), mk("2026-06-15T17:00", 0)],
  });
  assert.equal(app.run('countDryDaylightHours(__dryLoc, 0, "2026-06-15", 17 * 60)'), 2);
  assert.equal(app.run('countDryDaylightHours(__dryLoc, 0, "2026-06-15", 16 * 60 + 59)'), 1);

  app.set("__dryLoc", {
    timezone: "Europe/Brussels",
    slots: [mk("2026-06-15T01:00", 0), mk("2026-06-15T03:00", 0)],
  });
  assert.equal(app.run('countDryDaylightHours(__dryLoc, 0, "2026-06-15", 20 * 60)'), 0);
  app.set("__dryLoc", {
    timezone: "Europe/Brussels",
    slots: [mk("2026-03-29T01:00", 0), mk("2026-03-29T03:00", 0)],
  });
  assert.equal(app.run('countDryDaylightHours(__dryLoc, 0, "2026-03-29", 20 * 60)'), 1);

  // End-to-end daily overview render with 14:00 -> 15:00 -> 17:00 displays "1u droog", NOT "2u droog"
  const payload = installPayload(app);
  payload.timezone = "Europe/Brussels";
  payload.daily_sun = { "2026-06-15": { sunrise: "05:30", sunset: "20:00" } };
  payload.slots = [mk("2026-06-15T14:00", 0), mk("2026-06-15T15:00", 0), mk("2026-06-15T17:00", 0)];
  payload.daily_forecast = [{
    date: "2026-06-15", sunrise: "05:30", sunset: "20:00", temp_min_c: 12, temp_max_c: 20,
    precip_sum_mm: 0, precip_complete: true, wind_max_kmh: 12,
    weather: { code: 1, icon: "🌤️", text: "Licht bewolkt" },
    best_time: "2026-06-15T14:00", dry_hours: 2, ride_score: 90, offroad_score: 90, onroad_score: 90,
    mud_score: 5, mud_label: "Droog", mud_color: "#4ade80", depart_compass: "W", wind_speed_kmh: 10, wind_bft: 2,
  }];
  app.run("rideHours = 1; render();");
  const dashHtml = app.element("app").innerHTML;
  assert.match(dashHtml, /1u\s+droog/, "daily overview recomputedDry stops at 15:00->17:00 gap (1u droog)");
  assert.doesNotMatch(dashHtml, /2u\s+droog/, "daily overview does not count gapped 15:00->17:00 hour");

  // Step 7h.5a: missing second fall-back 02:00 [01:00, 02:00, 03:00] from index 1 -> 0 dry hours (NOT 1!)
  app.set("__dryLoc", {
    timezone: "Europe/Brussels",
    slots: [mk("2026-10-25T01:00", 0), mk("2026-10-25T02:00", 0), mk("2026-10-25T03:00", 0)],
  });
  assert.equal(app.run('countDryDaylightHours(__dryLoc, 1, "2026-10-25", 20 * 60)'), 0);
  // Starting directly at [02:00, 03:00] resolves via lookahead to winter 02:00 (01:00Z) -> 1 dry hour
  app.set("__dryLoc", {
    timezone: "Europe/Brussels",
    slots: [mk("2026-10-25T02:00", 0), mk("2026-10-25T03:00", 0)],
  });
  assert.equal(app.run('countDryDaylightHours(__dryLoc, 0, "2026-10-25", 20 * 60)'), 1);
});

test("step 8e.2: computeAsphaltMetrics isolates pure validation, drying, classification, and fog penalty", () => {
  const app = loadAppRuntime();
  // 1. r12 fallback to r24, heavyDrizzle flag, fog penalty separation, and no trigger in pure metrics
  const m = app.run(`computeAsphaltMetrics({
    precip_mm: 0,
    temp_c: 0.8,
    humidity_pct: 80,
    solar_wm2: 50,
    wind: { speed_kmh: 10 },
    visibility_m: 400,
    weather: { code: 53 },
    mud: { rain_3h_mm: 0, rain_6h_mm: 0, rain_24h_mm: 1.7 }
  })`);
  assert.equal(m.level, "icy");
  assert.equal(m.heavyDrizzle, true);
  assert.equal(m.breakdown.roadPenalty, 55);
  assert.equal(m.breakdown.fogPenalty, 12);
  assert.equal(m.penalty, 67);
  assert.equal(m.wetness, 90);
  assert.equal(m.breakdown.reason, "icyDrizzle");
  assert.equal(m.breakdown.r12, 1.7, "r12 falls back to r24 when rain_12h_mm is omitted");
  assert.equal("trigger" in m.breakdown, false, "trigger belongs strictly to presentation layer");

  // 2. Missing precip & recent rain -> unknown with safe numeric defaults
  const unk = app.run("computeAsphaltMetrics({ temp_c: 15, humidity_pct: 60, solar_wm2: 200, wind: { speed_kmh: 12 }, mud: {} })");
  assert.equal(unk.level, "unknown");
  assert.equal(unk.penalty, 0);
  assert.equal(unk.breakdown.reason, "missingData");
  assert.equal(unk.breakdown.wmo, -1);
});

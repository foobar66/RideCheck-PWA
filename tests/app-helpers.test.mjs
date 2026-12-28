// Unit tests voor veelgebruikte hulpfuncties in public/app.js:
// escapeHtml, scoreColor, mudColor, UV/luchtkwaliteit/pollen-labels,
// determineRecommendedRideType, buildRideAdvice en computeMudTrend.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");

function extractFn(name) {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`Functie niet gevonden in public/app.js: ${name}`);
  let i = source.indexOf("{", start);
  let depth = 0;
  for (; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}") {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`Kon einde van functie niet bepalen: ${name}`);
}

function loadAppHelpers(overrides = {}) {
  const names = [
    "escapeHtml",
    "scoreColor",
    "scoreLabel",
    "mudColor",
    "uvLabel",
    "uvColor",
    "pm25Label",
    "pm10Label",
    "ozoneLabel",
    "aqLevelColor",
    "pollenLevelColor",
    "determineRecommendedRideType",
    "buildRideAdvice",
    "addDaysStr",
    "computeMudTrend",
  ];
  const ctx = vm.createContext({
    tr: (nl, en) => nl,
    trCompass: (c) => c,
    getDayNames: () => ["zo", "ma", "di", "wo", "do", "vr", "za"],
    brusselsNow: () => ({ dateStr: "2026-06-01", hour: 10 }),
    ...overrides,
  });
  vm.runInContext(names.map(extractFn).join("\n"), ctx, { filename: "public/app.js (helpers)" });
  return ctx;
}

test("escapeHtml: ontsnapt HTML-speciale tekens en verwerkt null/undefined", () => {
  const { escapeHtml } = loadAppHelpers();
  assert.equal(escapeHtml(`<script>alert("x" & 'y')</script>`), "&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(42), "42");
});

test("scoreColor en mudColor: grenswaarden en ongeldige scores", () => {
  const { scoreColor, mudColor } = loadAppHelpers();
  assert.equal(scoreColor(null), "#64748b");
  assert.equal(scoreColor(NaN), "#64748b");
  assert.equal(scoreColor(80), "#4ade80");
  assert.equal(scoreColor(60), "#a3e635");
  assert.equal(scoreColor(40), "#facc15");
  assert.equal(scoreColor(39), "#f87171");

  assert.equal(mudColor(0), "#4ade80");
  assert.equal(mudColor(20), "#a3e635");
  assert.equal(mudColor(40), "#facc15");
  assert.equal(mudColor(60), "#fb923c");
  assert.equal(mudColor(80), "#f87171");
});

test("UV-, fijnstof-, ozon- en pollen-indicatoren: alle drempels en ongeldige invoer", () => {
  const { uvLabel, uvColor, pm25Label, pm10Label, ozoneLabel, aqLevelColor, pollenLevelColor } = loadAppHelpers();
  assert.deepEqual([uvLabel(2.9), uvLabel(3), uvLabel(6), uvLabel(8)], ["Laag", "Matig", "Hoog", "Zeer hoog"]);
  assert.deepEqual([uvColor(2.9), uvColor(3), uvColor(6), uvColor(8)], ["#4ade80", "#facc15", "#fb923c", "#f87171"]);

  assert.equal(pm25Label(NaN), "—");
  assert.deepEqual([pm25Label(9), pm25Label(10), pm25Label(20), pm25Label(25), pm25Label(50)], ["Laag", "Matig", "Verhoogd", "Hoog", "Zeer hoog"]);
  assert.equal(pm10Label(undefined), "—");
  assert.deepEqual([pm10Label(19), pm10Label(20), pm10Label(40), pm10Label(50), pm10Label(100)], ["Laag", "Matig", "Verhoogd", "Hoog", "Zeer hoog"]);
  assert.equal(ozoneLabel(null), "—");
  assert.deepEqual([ozoneLabel(49), ozoneLabel(50), ozoneLabel(100), ozoneLabel(130), ozoneLabel(240)], ["Laag", "Matig", "Verhoogd", "Hoog", "Zeer hoog"]);

  assert.equal(aqLevelColor(NaN, 10, 20, 30), "#52525b");
  assert.deepEqual(
    [aqLevelColor(5, 10, 20, 30), aqLevelColor(10, 10, 20, 30), aqLevelColor(20, 10, 20, 30), aqLevelColor(30, 10, 20, 30)],
    ["#4ade80", "#facc15", "#fb923c", "#f87171"]
  );
  assert.equal(pollenLevelColor(0), "#52525b");
  assert.deepEqual([pollenLevelColor(1), pollenLevelColor(20), pollenLevelColor(80), pollenLevelColor(200)], ["#4ade80", "#facc15", "#fb923c", "#f87171"]);
});

test("determineRecommendedRideType: respecteert expliciete keuze en kiest anders hoogste score", () => {
  const { determineRecommendedRideType } = loadAppHelpers();
  assert.equal(determineRecommendedRideType(20, 95, "offroad"), "offroad");
  assert.equal(determineRecommendedRideType(95, 20, "onroad"), "onroad");
  assert.equal(determineRecommendedRideType(80, 80, "best"), "offroad");
  assert.equal(determineRecommendedRideType(79, 80, "best"), "onroad");
});

test("buildRideAdvice: benoemt modder, ijzel, nat wegdek en windrichting", () => {
  const { buildRideAdvice } = loadAppHelpers();
  const muddy = buildRideAdvice({ effMode: "offroad", primaryScore: 42, worstMud: { score: 70 }, wind: { speed_kmh: 5, depart_compass: "ZW" } });
  assert.match(muddy, /modderige bospaden/);
  assert.match(muddy, /Weinig wind/);

  const icy = buildRideAdvice({ effMode: "onroad", primaryScore: 20, asphalt: { level: "icy" }, wind: { speed_kmh: 18, return_speed_kmh: 16, depart_compass: "NO", has_return_forecast: true } });
  assert.match(icy, /ijzelkans/);
  assert.match(icy, /rugwind op de terugweg/);

  const beyond = buildRideAdvice({ effMode: "onroad", primaryScore: 85, asphalt: { level: "dry" }, wind: { speed_kmh: 15, depart_compass: "W", has_return_forecast: false } });
  assert.match(beyond, /buiten voorspelling/);
});

test("computeMudTrend: berekent nachtregen, opdroogtrend, wachtadvies en ondergrondschaal", () => {
  const { computeMudTrend } = loadAppHelpers();
  const loc = {
    soil_type: "zandleem",
    slots: [
      { time: "2026-06-01T17:00", precip_mm: 5.0 }, // buiten nachtvenster
      { time: "2026-06-01T22:00", precip_mm: 1.2 },
      { time: "2026-06-02T05:00", precip_mm: 0.8 },
      { time: "2026-06-02T07:00", precip_mm: 4.0 }, // buiten nachtvenster
    ],
    daily_forecast: [
      { date: "2026-06-01", mud_score: 70 },
      { date: "2026-06-02", mud_score: 50 },
      { date: "2026-06-03", mud_score: 30 },
    ],
  };
  const res = computeMudTrend(loc, 70);
  assert.equal(res.tonightRain, 2.0);
  assert.equal(res.diff, -20);
  assert.equal(res.trendIcon, "📉");
  assert.match(res.trendText, /Droogt op/);
  assert.match(res.advice, /Wacht bij voorkeur tot morgen/);
  assert.deepEqual(
    Array.from(res.surfaces, (s) => s.score),
    [39, 56, 70, 78]
  );
});

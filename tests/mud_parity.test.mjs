import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { computeMudAtIndex } from "../public/engine.js";
import { loadFrontendScripts } from "./_helpers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicIndexPath = path.resolve(__dirname, "../public/index.html");
const privateIndexPath = path.resolve(__dirname, "../../index.html");

function extractFn(src, name) {
  const m = new RegExp(`function\\s+${name}\\s*\\(`).exec(src);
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

function loadMudProfileFn(indexPath) {
  if (!fs.existsSync(indexPath)) return null;
  const src = loadFrontendScripts(indexPath).join("\n").replace(/\r\n/g, "\n");
  const ctx = vm.createContext({ Math, Array, Boolean });
  vm.runInContext(`${extractFn(src, "computeGpxMudProfile")}\nglobalThis.computeGpxMudProfile = computeGpxMudProfile;`, ctx);
  return ctx.computeGpxMudProfile;
}

function makeHourly(overrides = {}) {
  const n = 200;
  const startMs = Date.UTC(2026, 5, 1, 0, 0);
  const time = Array.from({ length: n }, (_, i) => new Date(startMs + i * 3600000).toISOString().slice(0, 16));
  const h = {
    time,
    precipitation: Array(n).fill(0),
    et0_fao_evapotranspiration: Array(n).fill(0.05),
    soil_moisture_0_to_1cm: Array(n).fill(0.25),
    soil_moisture_1_to_3cm: Array(n).fill(0.25),
    soil_moisture_3_to_9cm: Array(n).fill(0.25),
    temperature_2m: Array(n).fill(10),
  };
  for (const [k, fn] of Object.entries(overrides)) {
    for (let i = 0; i < n; i++) h[k][i] = fn(i, h[k][i]);
  }
  return h;
}

const IDX = 180;

const SCENARIOS = [
  {
    name: "1. Dry summer",
    soilFactor: 1.0,
    soilType: "zandleem",
    expected: { score: 0, color: "#4ade80", frozen: false, thawMud: false },
    h: makeHourly({
      et0_fao_evapotranspiration: () => 0.2,
      soil_moisture_0_to_1cm: () => 0.16,
      soil_moisture_1_to_3cm: () => 0.16,
      soil_moisture_3_to_9cm: () => 0.16,
      temperature_2m: () => 22,
    }),
  },
  {
    name: "2. Light recent rain (zandleem)",
    soilFactor: 1.0,
    soilType: "zandleem",
    expected: { score: 36, color: "#a3e635", frozen: false, thawMud: false },
    h: makeHourly({
      precipitation: (i) => (i >= 175 && i <= 180 ? 0.6 : 0),
      soil_moisture_0_to_1cm: () => 0.32,
      soil_moisture_1_to_3cm: () => 0.3,
      soil_moisture_3_to_9cm: () => 0.28,
    }),
  },
  {
    name: "3. Multi-day cold winter rain (leem 1.2)",
    soilFactor: 1.2,
    soilType: "leem",
    expected: { score: 100, color: "#f87171", frozen: false, thawMud: false },
    h: makeHourly({
      precipitation: (i) => (i >= 60 && i <= 120 ? 0.5 : i >= 168 && i <= 180 ? 0.2 : 0),
      et0_fao_evapotranspiration: () => 0.01,
      soil_moisture_0_to_1cm: () => 0.42,
      soil_moisture_1_to_3cm: () => 0.44,
      soil_moisture_3_to_9cm: () => 0.43,
      temperature_2m: () => 3,
    }),
  },
  {
    name: "4. Multi-day warm summer rain (leem 1.2)",
    soilFactor: 1.2,
    soilType: "leem",
    expected: { score: 22, color: "#a3e635", frozen: false, thawMud: false },
    h: makeHourly({
      precipitation: (i) => (i >= 60 && i <= 120 ? 0.5 : 0),
      et0_fao_evapotranspiration: () => 0.25,
      soil_moisture_0_to_1cm: () => 0.3,
      soil_moisture_1_to_3cm: () => 0.32,
      soil_moisture_3_to_9cm: () => 0.35,
      temperature_2m: () => 24,
    }),
  },
  {
    name: "5. Thaw mud after night frost",
    soilFactor: 1.0,
    soilType: "zandleem",
    expected: { score: 60, color: "#fb923c", frozen: false, thawMud: true },
    h: makeHourly({
      precipitation: (i) => (i >= 150 && i <= 165 ? 0.4 : 0),
      soil_moisture_0_to_1cm: () => 0.36,
      soil_moisture_1_to_3cm: () => 0.35,
      soil_moisture_3_to_9cm: () => 0.34,
      temperature_2m: (i) => (i >= 170 && i <= 176 ? -1.5 : 3.0),
    }),
  },
  {
    name: "6. Frozen wet ground",
    soilFactor: 1.0,
    soilType: "zandleem",
    expected: { score: 79, color: "#38bdf8", frozen: true, thawMud: false },
    h: makeHourly({
      precipitation: (i) => (i >= 150 && i <= 175 ? 0.6 : 0),
      soil_moisture_0_to_1cm: () => 0.4,
      soil_moisture_1_to_3cm: () => 0.4,
      soil_moisture_3_to_9cm: () => 0.4,
      temperature_2m: () => -2.0,
    }),
  },
  {
    name: "7. Missing soil & temp (nulls)",
    soilFactor: 1.0,
    soilType: "zandleem",
    expected: { score: 38, color: "#a3e635", frozen: false, thawMud: false },
    h: makeHourly({
      precipitation: (i) => (i >= 170 && i <= 180 ? 0.5 : 0),
      soil_moisture_0_to_1cm: () => null,
      soil_moisture_1_to_3cm: () => null,
      soil_moisture_3_to_9cm: () => null,
      temperature_2m: () => null,
    }),
  },
];

const publicMudProfileFn = loadMudProfileFn(publicIndexPath);
const privateMudProfileFn = loadMudProfileFn(privateIndexPath);

for (const sc of SCENARIOS) {
  test(`Mud model regression & parity: ${sc.name}`, () => {
    const pub = computeMudAtIndex(sc.h, IDX, sc.soilFactor, sc.soilType);
    const pubNorm = {
      score: pub.score,
      color: pub.color,
      frozen: Boolean(pub.frozen && pub.score >= 35),
      thawMud: Boolean(pub.thaw_mud),
    };

    assert.deepEqual(pubNorm, sc.expected, `engine.js mismatch for ${sc.name}`);

    // Productiepad via computeGpxMudProfile(): bij 2 ankers, estHours=4 en baseIdx=IDX-1 geldt voor k=0:
    // hourOffset = round((0.5/2)*4) = 1 -> passIdx = IDX.
    const anchors = [
      { kmStart: 0, kmEnd: 10, lat: 50.93, lon: 4.37, soilType: sc.soilType, soilFactor: sc.soilFactor, muniName: "Test" },
      { kmStart: 10, kmEnd: 20, lat: 50.94, lon: 4.38, soilType: sc.soilType, soilFactor: sc.soilFactor, muniName: "Test" },
    ];
    const hourlyList = [{ hourly: sc.h }, { hourly: sc.h }];
    const startIso = sc.h.time[IDX - 1];

    for (const [label, fn] of [
      ["public index.html", publicMudProfileFn],
      ["private index.html", privateMudProfileFn],
    ]) {
      if (!fn) continue;
      const prof = fn(anchors, hourlyList, startIso, 4, computeMudAtIndex);
      assert.ok(prof && prof.segResults.length === 2, `${label} produced no mud profile for ${sc.name}`);
      const seg = prof.segResults[0];
      const norm = {
        score: seg.score,
        color: seg.color,
        frozen: Boolean(seg.frozen),
        thawMud: Boolean(seg.thawMud),
      };
      assert.deepEqual(norm, pubNorm, `${label} computeGpxMudProfile mismatch vs engine.js for ${sc.name}`);
    }
  });
}

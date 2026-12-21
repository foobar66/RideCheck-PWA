import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeMudAtIndex } from "../public/engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const privateIndexPath = path.resolve(__dirname, "../../index.html");

function loadPrivateMudFn() {
  if (!fs.existsSync(privateIndexPath)) return null;
  const html = fs.readFileSync(privateIndexPath, "utf8").replace(/\r\n/g, "\n");
  const baseDir = path.dirname(privateIndexPath);
  const src = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
    .map((m) => {
      const srcMatch = m[1].match(/\bsrc="(\/[^"]+)"/);
      if (srcMatch) return fs.readFileSync(path.join(baseDir, srcMatch[1].slice(1)), "utf8").replace(/\r\n/g, "\n");
      return m[2];
    })
    .join("\n");
  const delegated = src.match(
    /function computeLocalMudScoreAtIdx\([\s\S]*?engineMod\?\.computeMudAtIndex[\s\S]*?\n\s*\}/
  );
  if (delegated) {
    return new Function("engineMod", `return ${delegated[0]}`)({ computeMudAtIndex });
  }
  const match = src.match(
    /function computeLocalMudScoreAtIdx\([\s\S]*?\n\s*return \{ score, color, rain72h, frozen, thawMud \};\n\s*\}/
  );
  if (!match) {
    throw new Error(`computeLocalMudScoreAtIdx not found in ${privateIndexPath}`);
  }
  return new Function(`return ${match[0]}`)();
}

function makeHourly(overrides = {}) {
  const n = 200;
  const h = {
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
    expected: { score: 32, color: "#a3e635", frozen: false, thawMud: false },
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
    expected: { score: 92, color: "#f87171", frozen: false, thawMud: false },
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
    expected: { score: 18, color: "#4ade80", frozen: false, thawMud: false },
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
    expected: { score: 55, color: "#fb923c", frozen: false, thawMud: true },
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
    expected: { score: 72, color: "#38bdf8", frozen: true, thawMud: false },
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
    expected: { score: 36, color: "#a3e635", frozen: false, thawMud: false },
    h: makeHourly({
      precipitation: (i) => (i >= 170 && i <= 180 ? 0.5 : 0),
      soil_moisture_0_to_1cm: () => null,
      soil_moisture_1_to_3cm: () => null,
      soil_moisture_3_to_9cm: () => null,
      temperature_2m: () => null,
    }),
  },
];

const computePrivateJs = loadPrivateMudFn();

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

    if (computePrivateJs) {
      const priv = computePrivateJs(sc.h, IDX, sc.soilFactor);
      const privNorm = {
        score: priv.score,
        color: priv.color,
        frozen: Boolean(priv.frozen),
        thawMud: Boolean(priv.thawMud),
      };
      assert.deepEqual(privNorm, pubNorm, `private index.html mismatch vs engine.js for ${sc.name}`);
    }
  });
}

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

const LANGS = ["fr", "de", "es"];

for (const lang of LANGS) {
  test(`i18n/${lang}.json is valid JSON and translates dynamic asphalt, offroad, onroad & temp-swing notes`, () => {
    const dict = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, "i18n", `${lang}.json`), "utf8"));
    assert.ok(dict.strings && typeof dict.strings === "object");
    assert.ok(Array.isArray(dict.patterns));

    // Validate every regex pattern compiles cleanly
    for (const [pat] of dict.patterns) {
      assert.doesNotThrow(() => new RegExp(pat), `${lang}: invalid regex ${pat}`);
    }

    const untranslated = [];
    const ctx = vm.createContext({ console, Math, Number, String, Array, Object, isFinite, Infinity });
    vm.runInContext(
      `
      const lang = ${JSON.stringify(lang)};
      const activeDict = ${JSON.stringify(dict)};
      const activePatterns = (activeDict.patterns || []).map(([p, r]) => [new RegExp(p), r]);
      const isEn = () => false;
      const trSoil = (s) => activeDict.soil?.[s] || s;
      const computeModelUncertaintyPenalty = (loc, idx, h, rain) => loc.__uncPen || 0;
      const __miss = [];
      function tr(nl, en) {
        if (activeDict.strings && Object.prototype.hasOwnProperty.call(activeDict.strings, en)) {
          return activeDict.strings[en];
        }
        for (const [re, repl] of activePatterns) {
          if (re.test(en)) return en.replace(re, repl);
        }
        __miss.push(en);
        return en;
      }
      ${[
        "scoreLabel",
        "roundRainMm",
        "isWetRainMm",
        "formatRainMm",
        "computeAsphaltDrying",
        "classifyAsphalt",
        "computeAsphaltMetrics",
        "buildAsphaltPresentation",
        "computeAsphaltStatus",
        "isFutureForecastSlot",
        "buildOffroadExplanation",
        "buildOnroadExplanation",
        "buildTempSwingTip",
      ]
        .map((n) => extractFn(frontendSrc, n))
        .join("\n")}
      globalThis.__api = {
        scoreLabel,
        computeAsphaltStatus,
        buildOffroadExplanation,
        buildOnroadExplanation,
        buildTempSwingTip,
        getMisses: () => __miss,
      };
    `,
      ctx
    );

    const api = ctx.__api;

    // 1. Score labels
    for (const s of [10, 30, 50, 70, 85, 95]) api.scoreLabel(s);

    // 2. All asphalt levels & causes
    const asphaltSlots = [
      { precip_mm: 0.4, temp_c: 0.5, humidity_pct: 95, solar_wm2: 0, wind: { speed_kmh: 5 }, mud: {} },
      { precip_mm: 0, temp_c: 0.5, humidity_pct: 80, solar_wm2: 0, wind: { speed_kmh: 5 }, mud: { rain_3h_mm: 0.4 } },
      { precip_mm: 0, temp_c: 0.5, humidity_pct: 95, solar_wm2: 0, wind: { speed_kmh: 5 }, mud: { rain_6h_mm: 0.5 } },
      { precip_mm: 0, temp_c: 0.5, humidity_pct: 95, solar_wm2: 0, wind: { speed_kmh: 5 }, mud: {} },
      { precip_mm: 0, temp_c: 1.0, humidity_pct: 80, solar_wm2: 0, wind: { speed_kmh: 5 }, weather: { code: 51 }, mud: {} },
      { precip_mm: 0.8, temp_c: 7, humidity_pct: 90, solar_wm2: 0, wind: { speed_kmh: 5 }, mud: {} },
      { precip_mm: 0, temp_c: 7, humidity_pct: 90, solar_wm2: 0, wind: { speed_kmh: 5 }, mud: { rain_3h_mm: 1.8, rain_6h_mm: 3.5 } },
      { precip_mm: 0, temp_c: 20, humidity_pct: 60, solar_wm2: 300, wind: { speed_kmh: 20 }, mud: { rain_3h_mm: 1.6, rain_6h_mm: 4.6 } },
      { precip_mm: 0.2, temp_c: 7, humidity_pct: 90, solar_wm2: 0, wind: { speed_kmh: 5 }, mud: {} },
      { precip_mm: 0, temp_c: 7, humidity_pct: 90, solar_wm2: 0, wind: { speed_kmh: 5 }, mud: { rain_6h_mm: 2.0 } },
      { precip_mm: 0, temp_c: 7, humidity_pct: 90, solar_wm2: 0, wind: { speed_kmh: 5 }, weather: { code: 53 }, mud: {} },
      { precip_mm: 0, temp_c: 7, humidity_pct: 80, solar_wm2: 0, wind: { speed_kmh: 5 }, mud: { rain_24h_mm: 6.0 } },
      { precip_mm: 0, temp_c: 7, humidity_pct: 90, solar_wm2: 0, wind: { speed_kmh: 5 }, mud: { rain_6h_mm: 0.6 } },
      { precip_mm: 0, temp_c: 8, humidity_pct: 86, solar_wm2: 0, wind: { speed_kmh: 5 }, mud: { rain_6h_mm: 0.2, rain_12h_mm: 0.9 } },
      { precip_mm: 0, temp_c: 6, humidity_pct: 97, solar_wm2: 0, wind: { speed_kmh: 5 }, mud: { rain_24h_mm: 0.9 } },
      { precip_mm: 0, temp_c: 12, humidity_pct: 97, solar_wm2: 0, wind: { speed_kmh: 5 }, mud: {} },
      { precip_mm: 0, temp_c: 12.4, humidity_pct: 98, solar_wm2: 0, wind: { speed_kmh: 16.9 }, mud: { rain_6h_mm: 0.0, rain_12h_mm: 0.0, rain_24h_mm: 2.5 } },
      { precip_mm: 0, temp_c: 9, humidity_pct: 86, solar_wm2: 120, wind: { speed_kmh: 15 }, mud: { rain_24h_mm: 1.0 } },
      { precip_mm: 0, temp_c: 20, humidity_pct: 50, solar_wm2: 400, wind: { speed_kmh: 5 }, mud: { rain_6h_mm: 0.1 } },
      { precip_mm: 0, temp_c: 20, humidity_pct: 50, solar_wm2: 400, wind: { speed_kmh: 5 }, mud: {} },
    ];
    for (const s of asphaltSlots) {
      const a = api.computeAsphaltStatus(s);
      api.buildOnroadExplanation({ __uncPen: 5 }, 0, 3, a, { rainTotal: 0.3, maxWind: 24 }, { gust_warning: true }, true);
      api.buildOnroadExplanation({ __uncPen: 8 }, 0, 3, a, { rainTotal: 0, maxWind: 10 }, { gust_warning: false }, false);
    }

    // 3. All Offroad mud states + extras
    const mudViews = [
      { score: 50, frozen: true, thaw_mud: false, soil_type: "zandleem", soil_moisture: 0.35, rain_48h_mm: 5.0, rain_7d_mm: 10, et0_48h_mm: 1.2 },
      { score: 50, frozen: false, thaw_mud: true, soil_type: "leem", soil_moisture: 0.4, rain_48h_mm: 6.0, rain_7d_mm: 12, et0_48h_mm: 1.0 },
      { score: 85, frozen: false, thaw_mud: false, soil_type: "leem", soil_moisture: 0.45, rain_48h_mm: 20, rain_7d_mm: 40, et0_48h_mm: 0.5 },
      { score: 65, frozen: false, thaw_mud: false, soil_type: "zandleem", soil_moisture: 0.4, rain_48h_mm: 12, rain_7d_mm: 22, et0_48h_mm: 1.0 },
      { score: 45, frozen: false, thaw_mud: false, soil_type: "zandleem", soil_moisture: 0.35, rain_48h_mm: 6, rain_7d_mm: 10, et0_48h_mm: 1.5 },
      { score: 25, frozen: false, thaw_mud: false, soil_type: "zand", soil_moisture: 0.25, rain_48h_mm: 2, rain_7d_mm: 5, et0_48h_mm: 3.0 },
      { score: 10, frozen: false, thaw_mud: false, soil_type: "zand", soil_moisture: 0.18, rain_48h_mm: 0, rain_7d_mm: 0, et0_48h_mm: 6.0 },
    ];
    for (const m of mudViews) {
      api.buildOffroadExplanation(m, { rainTotal: 0.4, maxWind: 26 }, { gust_warning: true }, true);
    }

    // 4. Temp swing tips
    api.buildTempSwingTip(4, 14, 4, 14);
    api.buildTempSwingTip(5, 14, 14, 5);
    api.buildTempSwingTip(5, 12, 8, 9);

    untranslated.push(...api.getMisses());
    assert.deepEqual(untranslated, [], `${lang}: untranslated strings found`);
  });
}

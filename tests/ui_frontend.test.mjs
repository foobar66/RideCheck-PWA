import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { extractScriptTags, loadFrontendScripts } from "./_helpers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "../public");
const PRIVATE_HTML = path.resolve(__dirname, "../../index.html");
const PRIVATE_SW = path.resolve(__dirname, "../../sw.js");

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

const targets = [
  { name: "public PWA", htmlPath: path.join(PUBLIC_DIR, "index.html"), swPath: path.join(PUBLIC_DIR, "sw.js") },
];
if (fs.existsSync(PRIVATE_HTML) && fs.existsSync(PRIVATE_SW)) {
  targets.push({ name: "private PWA", htmlPath: PRIVATE_HTML, swPath: PRIVATE_SW });
}

for (const target of targets) {
  const html = fs.readFileSync(target.htmlPath, "utf8");
  const inlineScripts = extractScriptTags(html)
    .filter(({ attrs, body }) => !/\bsrc=/i.test(attrs) && body.trim().length > 0)
    .map(({ body }) => body);
  const scriptEntries = extractScriptTags(html)
    .map(({ attrs, body }) => {
      const srcMatch = attrs.match(/\bsrc="(\/[^"]+)"/i);
      const isModule = /\btype="module"/i.test(attrs);
      const code = srcMatch ? fs.readFileSync(path.join(path.dirname(target.htmlPath), srcMatch[1].slice(1)), "utf8") : body;
      return { isModule, code };
    })
    .filter(({ code }) => code.trim().length > 0);
  const scripts = loadFrontendScripts(target.htmlPath);
  const fullJs = scripts.join("\n");

  test(`[${target.name}] External scripts (no inline JS) and Service Worker have valid JS syntax`, () => {
    assert.equal(inlineScripts.length, 0, "expected no inline <script> blocks (strict CSP)");
    assert.ok(scriptEntries.length >= 1, "expected at least one local <script src=\"/...\">");
    for (const { isModule, code } of scriptEntries) {
      const checkable = isModule
        ? code.replace(/^import\s*\{[\s\S]*?\}\s*from\s*["'][^"']+["'];?\s*$/gm, "").replace(/^export\s*\{[\s\S]*?\};?\s*$/gm, "")
        : code;
      assert.doesNotThrow(() => new Function(checkable), "script syntax error");
    }
    const swSrc = fs.readFileSync(target.swPath, "utf8");
    assert.doesNotThrow(() => new Function(swSrc), "sw.js syntax error");
    assert.match(swSrc, /const CACHE_NAME = "ridecheck-/, "expected CACHE_NAME in sw.js");
  });

  test(`[${target.name}] UI layout & declutter invariants (ghost controls, merged cards, single banner, modals)`, () => {
    // Primary vs ghost header controls
    assert.match(html, /<button id="plannerBtn"[^>]*>/);
    assert.doesNotMatch(html, /<button id="plannerBtn"[^>]*ghost-ctrl/, "plannerBtn must stay primary");
    assert.match(html, /<button id="gpxCheckBtn"[^>]*>/);
    assert.doesNotMatch(html, /<button id="gpxCheckBtn"[^>]*ghost-ctrl/, "gpxCheckBtn must stay primary");
    assert.match(html, /<button id="locationBtn"[^>]*ghost-ctrl/, "locationBtn must be ghost-ctrl");
    assert.match(html, /<button id="refreshBtn"[^>]*ghost-ctrl/, "refreshBtn must be ghost-ctrl");

    // Modals present
    for (const id of ["rainModelsModal", "locationModal", "plannerModal", "gpxModal"]) {
      assert.ok(html.includes(`id="${id}"`), `missing modal #${id}`);
    }

    // Decluttered UI invariants
    assert.ok(fullJs.includes("primaryBestBanner"), "expected single primaryBestBanner");
    assert.ok(fullJs.includes("class=\"card-subpair\""), "expected merged Forecast/Rain/Mud card");
    assert.ok(fullJs.includes("class=\"card-subpair flush\""), "expected merged Offroad/Onroad card");
    assert.ok(fullJs.includes("class=\"card gear-card\""), "expected vertically distributed gear card");
    assert.ok(fullJs.includes("id=\"rainModelsBtn\" type=\"button\" class=\"subtle-link-btn\""), "expected subtle Models & radar link");
    assert.ok(fullJs.includes("class=\"modal-radar-links\""), "expected external radar links inside modal");
    assert.ok(fullJs.includes("id=\"gpxReverseBtn\""), "expected GPX reverse button");
    assert.ok(fullJs.includes("class=\"slot-day-sep"), "expected single day divider in timeline");

    // No unguarded null-temperature rendering regressions
    const unguardedRoundTemp = fullJs
      .split("\n")
      .filter((line) => line.includes("Math.round(s.temp_c)") && !line.includes("Number.isFinite(s.temp_c)"));
    assert.deepEqual(unguardedRoundTemp, [], "unguarded Math.round(s.temp_c) turns null into 0");
    assert.doesNotMatch(fullJs, /\(s\.temp_c \?\? 0\)/, "unguarded (s.temp_c ?? 0) turns null into 0");
  });

  test(`[${target.name}] Dynamic Offroad & Onroad explanations never output NaN/undefined even with null fields`, () => {
    const ctx = vm.createContext({ console, Math, Number, String, Array, Object, isFinite, Infinity });
    vm.runInContext(
      `
      let lang = "nl";
      const tr = (nl, en) => (lang === "nl" ? nl : en);
      const isEn = () => lang === "en";
      const trSoil = (s) => s;
      ${[
        "roundRainMm",
        "isWetRainMm",
        "formatRainMm",
        "computeAsphaltDrying",
        "classifyAsphalt",
        "computeAsphaltMetrics",
        "buildAsphaltPresentation",
        "computeAsphaltStatus",
        "countWetModels",
        "computeUncertaintyPenaltyFromWetModels",
        "computeWindowUncertaintyPenalty",
        "computeModelUncertaintyPenalty",
        "isFutureForecastSlot",
        "buildOffroadExplanation",
        "buildOnroadExplanation",
      ]
        .map((n) => extractFn(fullJs, n))
        .join("\n")}
      globalThis.__ui = { computeAsphaltStatus, buildOffroadExplanation, buildOnroadExplanation, setLang: (l) => { lang = l; } };
    `,
      ctx
    );
    const ui = ctx.__ui;
    const edgeSlots = [
      { precip_mm: null, temp_c: null, humidity_pct: null, solar_wm2: null, wind: null, weather: null, mud: null },
      { precip_mm: 0.3, temp_c: 8.5, humidity_pct: 92, solar_wm2: 15, wind: { speed_kmh: 25 }, weather: { code: 53 }, mud: { rain_3h_mm: 0.4, rain_6h_mm: 1.2, rain_24h_mm: 5.0 } },
      { precip_mm: 0, temp_c: 6.2, humidity_pct: 97, solar_wm2: 0, wind: { speed_kmh: 8 }, weather: { code: 3 }, mud: { rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0.8 } },
    ];
    for (const l of ["nl", "en"]) {
      ui.setLang(l);
      for (const s of edgeSlots) {
        const a = ui.computeAsphaltStatus(s);
        const onText = ui.buildOnroadExplanation({ slots: [s] }, 0, 1, a, { rainTotal: s.precip_mm || 0, maxWind: 24 }, { gust_warning: true }, true);
        assert.ok(onText.length > 10 && !/NaN|undefined|null|\[object/.test(onText), `bad onroad text: ${onText}`);

        const offText = ui.buildOffroadExplanation(
          { score: 45, frozen: false, thaw_mud: false, soil_type: "zandleem", soil_moisture: 0.36, rain_48h_mm: 5.5, rain_7d_mm: 9.0, et0_48h_mm: 1.4 },
          { rainTotal: 0.3, maxWind: 25 },
          { gust_warning: true },
          true
        );
        assert.ok(offText.length > 10 && !/NaN|undefined|null|\[object/.test(offText), `bad offroad text: ${offText}`);
      }
    }
  });
}

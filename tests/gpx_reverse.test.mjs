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

function extractConstArr(src, name) {
  const m = new RegExp(`const\\s+${name}\\s*=`).exec(src);
  if (!m) throw new Error(`Const not found: ${name}`);
  let i = src.indexOf("[", m.index);
  let depth = 0;
  let j = i;
  for (; j < src.length; j++) {
    if (src[j] === "[") depth++;
    else if (src[j] === "]") {
      depth--;
      if (depth === 0) break;
    }
  }
  return src.slice(m.index, j + 1) + ";";
}

function createHarness(htmlPath) {
  const frontendSrc = loadFrontendScripts(htmlPath).join("\n");
  const ctx = vm.createContext({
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
    Set,
  });
  vm.runInContext(
    `
    let lang = "nl";
    const tr = (nl, en) => (lang === "nl" ? nl : en);
    let gpxData = null;
    let gpxMudState = { key: null, loading: false, anchors: null, hourlyList: null, error: false };
    let renderCount = 0;
    function renderGpxModal() { renderCount++; }
    ${extractConstArr(frontendSrc, "COMPASS_16")}
    ${extractConstArr(frontendSrc, "VB_SOIL_MUNIS")}
    ${[
      "gpxHaversine",
      "gpxBearing",
      "gpxDegToCompass",
      "computeGpxSegmentsAndMetrics",
      "computeGpxLoopAndFurthest",
      "computeGpxElevationProfile",
      "detectGpxClimbs",
      "computeGpxMapPointsAndBbox",
      "computeGpxWindBins",
      "computeGpxRouteCore",
      "encodePolyline6",
      "computeGpxSurfaceSampling",
      "findNearestGpxSoilMunicipality",
      "computeGpxSoilCoverage",
      "buildGpxFromPoints",
      "reverseGpxRoute",
    ]
      .map((n) => extractFn(frontendSrc, n))
      .join("\n")}
    globalThis.__gpx = {
      build: (pts, opts) => buildGpxFromPoints(pts, "Test Loop", "test.gpx", opts),
      setData: (g) => { gpxData = g; },
      getData: () => gpxData,
      setMud: (m) => { gpxMudState = m; },
      getMud: () => gpxMudState,
      reverse: () => reverseGpxRoute(),
      getRenderCount: () => renderCount,
    };
  `,
    ctx
  );
  return ctx.__gpx;
}

const targets = [{ name: "public PWA", path: path.join(PUBLIC_DIR, "index.html") }];
if (fs.existsSync(PRIVATE_HTML)) {
  targets.push({ name: "private PWA", path: PRIVATE_HTML });
}

for (const target of targets) {
  test(`[${target.name}] reverseGpxRoute preserves distance, surfacePts, avgSpeed and reverses elevation, mapPts and mud anchors`, () => {
    const api = createHarness(target.path);
    const pts = [];
    const N = 200;
    const baseTs = Date.UTC(2026, 11, 20, 9, 0, 0);
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * 2 * Math.PI;
      const ele = i < 60 ? 20 + i * 1.2 : 92 - ((i - 60) / 140) * 72;
      pts.push({
        lat: 50.93 + 0.02 * Math.sin(a),
        lon: 4.37 + 0.03 * (1 - Math.cos(a)),
        ele,
        ts: baseTs + i * 12000,
        newSeg: i === 0,
        segIdx: 0,
      });
    }

    const fwd = api.build(pts);
    assert.equal(fwd.isReversed, false);
    assert.equal(fwd.isLoop, true);
    assert.ok(fwd.totalDistKm > 10, "expected > 10 km loop");
    assert.ok(fwd.avgSpeedKmh > 10 && fwd.avgSpeedKmh < 35, `unexpected avgSpeed: ${fwd.avgSpeedKmh}`);

    api.setData(fwd);
    const totKm = fwd.totalDistKm;
    api.setMud({
      key: fwd.surfacePts,
      loading: false,
      anchors: [
        { kmStart: 0, kmEnd: totKm / 2, muniName: "StartTown" },
        { kmStart: totKm / 2, kmEnd: totKm, muniName: "EndTown" },
      ],
      hourlyList: ["H_START", "H_END"],
      error: false,
    });

    api.reverse();
    const rev = api.getData();
    const mudRev = api.getMud();
    assert.equal(rev.isReversed, true);
    assert.ok(Math.abs(rev.totalDistKm - fwd.totalDistKm) < 1e-6);
    assert.equal(rev.surfacePts, fwd.surfacePts);
    assert.equal(rev.avgSpeedKmh, fwd.avgSpeedKmh);
    assert.equal(rev.movingHours, fwd.movingHours);
    assert.ok(Math.abs(rev.profile[0].ele - fwd.profile[fwd.profile.length - 1].ele) < 1e-6);
    assert.ok(Math.abs(rev.mapPts[0].lat - fwd.mapPts[fwd.mapPts.length - 1].lat) < 1e-6);
    assert.deepEqual(mudRev.hourlyList, ["H_END", "H_START"]);
    assert.equal(mudRev.anchors[0].muniName, "EndTown");
    assert.ok(Math.abs(mudRev.anchors[0].kmStart - 0) < 1e-6);
    assert.ok(Math.abs(mudRev.anchors[1].kmEnd - totKm) < 1e-6);

    api.reverse();
    const rev2 = api.getData();
    const mudRev2 = api.getMud();
    assert.equal(rev2.isReversed, false);
    assert.equal(rev2.surfacePts, fwd.surfacePts);
    assert.deepEqual(mudRev2.hourlyList, ["H_START", "H_END"]);
    assert.equal(api.getRenderCount(), 2);
  });
}

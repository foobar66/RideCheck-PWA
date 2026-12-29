import test from "node:test";
import assert from "node:assert/strict";
import { computeMudAtIndex, computeOffroadScore, computeOnroadScore } from "../public/engine.js";
import { loadGpx } from "./gpx.mjs";
import { loadAppRuntime } from "./_ridecheck-runtime-regression.mjs";

function makeHourly(len = 200, overrides = {}) {
  const fill = (v) => Array(len).fill(v);
  return {
    precipitation: fill(0),
    et0_fao_evapotranspiration: fill(0),
    soil_moisture_0_to_1cm: fill(0.22),
    soil_moisture_1_to_3cm: fill(0.22),
    soil_moisture_3_to_9cm: fill(0.22),
    temperature_2m: fill(14),
    ...overrides,
  };
}

test("mud: soil_data_complete en soil_data_confidence bij volledige vs. ontbrekende bodemdata", () => {
  const full = computeMudAtIndex(makeHourly(), 180, 1.0, "zandleem");
  assert.equal(full.soil_data_complete, true);
  assert.equal(full.soil_data_confidence, "high");

  const partialHourly = makeHourly();
  delete partialHourly.soil_moisture_1_to_3cm;
  const partial = computeMudAtIndex(partialHourly, 180, 1.0, "zandleem");
  assert.equal(partial.soil_data_complete, false);
  assert.equal(partial.soil_data_confidence, "partial");

  const missing = computeMudAtIndex({}, 0, 1.0, "zandleem");
  assert.equal(missing.soil_data_complete, false);
  assert.equal(missing.soil_data_confidence, "low");
});

test("onroad & offroad: vriespunt + regen vs. droog weer", () => {
  const dryOff = computeOffroadScore(0, false, 0, 10, false, 15);
  const dryOn = computeOnroadScore(0, 0, 0, 0, 0, 15, 65, 300, 10, false, 10000, 0, 0);
  assert.equal(dryOff, 100);
  assert.equal(dryOn, 100);

  const icyOn = computeOnroadScore(0.2, 0.2, 0.2, 0.2, 0.2, 0.5, 92, 0, 10, false, 10000, 0, 0.2);
  assert.ok(icyOn < 50, `Expected icy onroad score < 50, got ${icyOn}`);
});

test("gpx-mud: korte GPX-rit van 15 min gebruikt geen weersverwachting van een uur later", () => {
  const gpx = loadGpx();
  const anchors = [
    { kmStart: 0, kmEnd: 2.5, lat: 50.93, lon: 4.37, soilType: "zandleem", soilFactor: 1.0, muniName: "Grimbergen" },
    { kmStart: 2.5, kmEnd: 5.0, lat: 50.94, lon: 4.38, soilType: "zandleem", soilFactor: 1.0, muniName: "Grimbergen" },
  ];
  const hourlyList = anchors.map(() => ({
    hourly: { time: ["2026-12-28T14:00", "2026-12-28T15:00", "2026-12-28T16:00"] },
  }));
  const seenShort = [];
  const resShort = gpx.computeGpxMudProfile(anchors, hourlyList, "2026-12-28T14:00", 0.25, (_h, passIdx) => {
    seenShort.push(passIdx);
    return { score: 20 + passIdx * 50, color: "#4ade80", rain_72h_mm: 0, frozen: false, thaw_mud: false };
  });
  assert.deepEqual(seenShort, [0, 0], "15-minutenrit moet op beide segmenten het startuur (index 0) gebruiken");
  assert.equal(resShort.worstSeg.score, 20);

  // Langere rit van 2 uur blijft segmenten wel over uren spreiden
  const seenLong = [];
  gpx.computeGpxMudProfile(anchors, hourlyList, "2026-12-28T14:00", 2, (_h, passIdx) => {
    seenLong.push(passIdx);
    return { score: 30, color: "#4ade80", rain_72h_mm: 0, frozen: false, thaw_mud: false };
  });
  assert.deepEqual(seenLong, [1, 2]);
});

test("gpx parser: weigert ongeldige coördinaten zoals 50,935 in plaats van stilzwijgend naar 50 te parsen", async () => {
  const app = loadAppRuntime();
  const makeNode = (localName, attrs = {}, children = [], textContent = "") => {
    const node = {
      localName,
      children,
      textContent,
      parentElement: null,
      getAttribute: (k) => (k in attrs ? attrs[k] : null),
      getElementsByTagNameNS: (_ns, tag) => {
        const out = [];
        const walk = (n) => {
          for (const c of n.children || []) {
            if (c.localName === tag) out.push(c);
            walk(c);
          }
        };
        walk(node);
        return out;
      },
    };
    for (const c of children) c.parentElement = node;
    return node;
  };
  const buildDoc = (ptSpecs) => {
    const pts = ptSpecs.map(([lat, lon]) => makeNode("trkpt", { lat, lon }, []));
    const trkseg = makeNode("trkseg", {}, pts);
    const trk = makeNode("trk", {}, [trkseg]);
    const gpxRoot = makeNode("gpx", {}, [trk]);
    return {
      documentElement: gpxRoot,
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementsByTagName: (tag) => gpxRoot.getElementsByTagNameNS("*", tag),
      getElementsByTagNameNS: (_ns, tag) => gpxRoot.getElementsByTagNameNS(_ns, tag),
    };
  };

  let nextDoc = null;
  app.ctx.DOMParser = class {
    parseFromString() { return nextDoc; }
  };

  // Mengeling van 1 foutieve komma-coördinaat (50,935) en 2 geldige punten (~1.1 km)
  nextDoc = buildDoc([
    ["50,935", "4.372"],
    ["50.934", "4.372"],
    ["50.944", "4.372"],
  ]);
  const parsed = await app.run('parseGpxText("<gpx/>", "test.gpx", 0)');
  assert.equal(parsed.segs.length, 1, "punt met 50,935 moet overgeslagen worden zodat er 1 segment (2 geldige punten) overblijft");
  assert.ok(parsed.totalDistM > 1000 && parsed.totalDistM < 1300, `verwachte ~1.1 km, kreeg ${parsed.totalDistM} m`);

  // Enkel komma-coördinaten moet een fout gooien (niet als 50/4 geaccepteerd worden)
  nextDoc = buildDoc([
    ["50,934", "4,372"],
    ["50,944", "4,372"],
  ]);
  await assert.rejects(
    () => app.run('parseGpxText("<gpx/>", "bad.gpx", 0)'),
    /Geen track- of routepunten/
  );
});

test("locSearchInput: verouderde zoekresultaten zijn direct na nieuwe invoer niet meer aanklikbaar", () => {
  const app = loadAppRuntime();
  const resBox = app.element("locSearchResults");
  const inp = app.element("locSearchInput");

  // Simuleer oude klikbare resultaten van vorige zoekopdracht
  resBox.innerHTML = `<button type="button" class="loc-item" data-geo-idx="0">Antwerpen</button>`;
  inp.value = "Grimbergen";
  inp.dispatch("input");

  // Onmiddellijk (vóór de 300 ms debounce afloopt) moeten oude resultaten weg zijn
  assert.doesNotMatch(resBox.innerHTML, /Antwerpen/);
  assert.doesNotMatch(resBox.innerHTML, /data-geo-idx/);
  assert.match(resBox.innerHTML, /Zoeken\.\.\./);
});

test("gpx-elevation: segmentmarkers blijven uitgelijnd op werkelijke afstand bij gaten in hoogtedata", () => {
  const app = loadAppRuntime();
  // 40 km route waarbij enkel 0..20 km hoogtedata heeft
  const profile = Array.from({ length: 21 }, (_, i) => ({ km: i, ele: 20 + i, segIdx: 0 }));
  const gpx = { hasElev: true, profile, minEle: 20, maxEle: 40, totalDistKm: 40, totalDistM: 40000 };
  const quarters = [
    { startM: 0, endM: 10000 },
    { startM: 10000, endM: 20000 },
    { startM: 20000, endM: 30000 },
    { startM: 30000, endM: 40000 },
  ];
  const svg = app.ctx.renderGpxElevation(gpx, { quarters }, {
    isLightTheme: () => false,
    getGpxQuarterFeel: () => ({ icon: "🟢", color: "#4ade80", text: "Mee" }),
    escapeHtml: (s) => String(s),
    tr: (nl) => nl,
  });
  const cxValues = [...svg.matchAll(/<circle cx="([\d.]+)"/g)].map(m => Number(m[1]));
  assert.equal(cxValues.length, 4);
  // S4 midden = 35 km op 40 km -> midFrac = 0.875 -> x = 12 + 0.875 * 556 = 498.5 (niet ~260)
  assert.ok(cxValues[3] > 490 && cxValues[3] < 505, `verwachte S4 rond x=498.5, kreeg ${cxValues[3]}`);
});

test("closeGpxModal: verhoogt gpxLoadSeq altijd, wist pendingGpxAction en reset lopende POI-spinner", () => {
  const app = loadAppRuntime();
  app.set("activeGpxReader", null);
  app.set("pendingGpxAction", () => "stale");
  app.set("gpxPoisState", { key: "k1", loading: true, pois: null, error: false });
  const seqBefore = app.run("gpxLoadSeq");
  app.run("closeGpxModal()");
  assert.equal(app.run("gpxLoadSeq"), seqBefore + 1);
  assert.equal(app.run("pendingGpxAction"), null);
  assert.equal(app.run("gpxPoisState.loading"), false);
});

test("computeSmartPlan: gebruikt dezelfde -30m/+15m schemermarge als Beste fietsmoment", () => {
  const app = loadAppRuntime({ now: Date.parse("2026-12-28T07:00:00Z") });
  // Zonsondergang 16:50: rit 15:00-17:00 (+10 min marge) moet geldig zijn in Smart Planner
  const makeSlot = (hh) => ({
    time: `2026-12-28T${String(hh).padStart(2, "0")}:00`,
    temp_c: 10, apparent_c: 8, humidity_pct: 75, precip_mm: 0, solar_wm2: 120, visibility_m: 10000, uv_index: 1,
    weather: { code: 2, icon: "⛅", text: "Half bewolkt" },
    mud: { score: 20, level: "dry", label: "Droog", color: "#4ade80", frozen: false, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0, rain_48h_mm: 0 },
    wind: { speed_kmh: 12, gusts_kmh: 20, bft: 3, from_deg: 270, from_compass: "W", depart_deg: 270, depart_compass: "W", return_deg: 90, return_compass: "O", return_speed_kmh: 12, return_gusts_kmh: 20, return_bft: 3, has_return_forecast: true, gust_warning: false },
    air_quality: null,
  });
  app.set("appData", {
    generated_at: "2026-12-28T07:00:00+01:00",
    default_location: "grimbergen",
    location_order: ["grimbergen"],
    locations: {
      grimbergen: {
        id: "grimbergen", name: "Grimbergen", lat: 50.934, lon: 4.372, timezone: "Europe/Brussels",
        sunrise: "08:45", sunset: "16:50",
        daily_sun: { "2026-12-28": { sunrise: "08:45", sunset: "16:50" } },
        slots: [15, 16, 17].map(makeSlot),
      },
    },
  });
  app.set("selectedLoc", "grimbergen");
  const picked = app.run('computeSmartPlan(appData.locations.grimbergen, "best", 2, "today")');
  assert.ok(Array.isArray(picked) && picked.length >= 1, "15:00-17:00 binnen +15m schemermarge (sunset 16:50) moet als kandidaat overblijven");
  assert.equal(picked[0].startHm, "15:00");
  assert.equal(picked[0].endHm, "17:00");
});

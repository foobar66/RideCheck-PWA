import test from "node:test";
import assert from "node:assert/strict";
import { loadAppRuntime } from "./_ridecheck-runtime-regression.mjs";

test("GPX windBins: 315° en 45° benen bij 90° wind middelen niet uit tot 0° zijwind", () => {
  const app = loadAppRuntime();
  const res = app.run(`
    const pts = [];
    let lat = 50.9, lon = 4.3;
    pts.push({ lat, lon, ele: 20, ts: null, newSeg: true, segIdx: 0 });
    for (let i = 0; i < 600; i++) {
      // Wissel gelijkwaardige benen van ~45° (NO) en ~315° (NW) af
      lat += 0.0002;
      lon += (i % 2 === 0 ? 0.00032 : -0.00032);
      pts.push({ lat, lon, ele: 20, ts: null, newSeg: false, segIdx: 0 });
    }
    const gpx = buildGpxFromPoints(pts, "zigzag", "zigzag.gpx");
    const slots = [{ time: "2026-06-15T10:00", wind: { from_deg: 90, speed_kmh: 20 }, temp_c: 15, precip_mm: 0, weather: { icon: "☀️" } }];
    const full = computeGpxWindBreakdown(gpx, 90, slots, 1, null, false);
    const fast = computeGpxWindBreakdown(gpx, 90, slots, 1, null, true);
    ({ hasBins: Array.isArray(gpx.windBins) && gpx.windBins.length > 0, full, fast });
  `);
  assert.equal(res.hasBins, true);
  assert.ok(Math.abs(res.full.headPct - res.fast.headPct) <= 2, `headPct mismatch: full=${res.full.headPct}, fast=${res.fast.headPct}`);
  assert.ok(Math.abs(res.full.tailPct - res.fast.tailPct) <= 2, `tailPct mismatch: full=${res.full.tailPct}, fast=${res.fast.tailPct}`);
  assert.ok(res.fast.headPct >= 45 && res.fast.tailPct >= 45, `expected ~50/50 head/tail, got ${JSON.stringify(res.fast)}`);
  assert.ok(res.fast.crossPct <= 5, `expected ~0% crosswind, got ${res.fast.crossPct}%`);
});

test("GPX hoogteprofiel: ontbrekende hoogtes binnen één <trkseg> worden niet overbrugd in SVG", () => {
  const app = loadAppRuntime();
  const res = app.run(`
    const pts = [];
    for (let i = 0; i <= 30; i++) {
      const ele = i <= 10 ? 100 : (i >= 20 ? 200 : null);
      pts.push({ lat: 50.9 + i * 0.001, lon: 4.3, ele, ts: null, newSeg: i === 0, segIdx: 0 });
    }
    const gpx = buildGpxFromPoints(pts, "gap", "gap.gpx");
    const svg = buildGpxElevSvg(gpx, null);
    const polylines = (svg.match(/<polyline /g) || []).length;
    ({ hasElev: gpx.hasElev, polylines });
  `);
  assert.equal(res.hasElev, true);
  assert.equal(res.polylines, 2, `expected 2 separate polylines around missing elevation gap, got ${res.polylines}`);
});

test("GPX hoogte: twee geïsoleerde hoogtepunten zonder geldig been zetten hasElev niet aan", () => {
  const app = loadAppRuntime();
  const hasElev = app.run(`
    const pts = [
      { lat: 50.900, lon: 4.3, ele: 100, ts: null, newSeg: true, segIdx: 0 },
      { lat: 50.905, lon: 4.3, ele: null, ts: null, newSeg: false, segIdx: 0 },
      { lat: 50.910, lon: 4.3, ele: null, ts: null, newSeg: false, segIdx: 0 },
      { lat: 50.915, lon: 4.3, ele: 200, ts: null, newSeg: false, segIdx: 0 },
    ];
    buildGpxFromPoints(pts, "isolated", "isolated.gpx").hasElev;
  `);
  assert.equal(hasElev, false);
});

test("GPX windBins: 401 benen op koers 64° bij 0° wind behouden rangorde 10:00 boven 12:00", () => {
  const app = loadAppRuntime();
  const res = app.run(`
    const pts = [];
    let lat = 50.9, lon = 4.3;
    pts.push({ lat, lon, ele: 20, ts: null, newSeg: true, segIdx: 0 });
    const stepLat = 0.00018 * Math.cos(64 * Math.PI / 180);
    const stepLon = 0.00018 * Math.sin(64 * Math.PI / 180) / Math.cos(50.9 * Math.PI / 180);
    for (let i = 0; i < 401; i++) {
      lat += stepLat;
      lon += stepLon;
      pts.push({ lat, lon, ele: 20, ts: null, newSeg: false, segIdx: 0 });
    }
    const gpx = buildGpxFromPoints(pts, "grens64", "grens64.gpx");
    const mkSlot = (time, windDeg, windKmh) => ({
      time, temp_c: 18, apparent_c: 18, humidity_pct: 60, precip_mm: 0, solar_wm2: 300, visibility_m: 10000,
      wind: { from_deg: windDeg, speed_kmh: windKmh, gusts_kmh: windKmh, bft: kmhToBft(windKmh), from_compass: "N", depart_compass: "N" },
      mud: { score: 5, frozen: false, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0 },
      weather: { code: 0, icon: "☀️", text: "Helder" }, precip_models: null, onroad_scores: null, offroad_scores: null,
    });
    const loc = {
      id: "grimbergen", name: "Grimbergen", lat: 50.9, lon: 4.3, sunrise: "06:00", sunset: "21:00",
      daily_sun: { "2026-06-15": { sunrise: "06:00", sunset: "21:00" } },
      slots: [
        mkSlot("2026-06-15T10:00", 0, 20),
        mkSlot("2026-06-15T11:00", 0, 20),
        mkSlot("2026-06-15T12:00", 150, 24),
        mkSlot("2026-06-15T13:00", 150, 24),
      ],
    };
    function evalHour(idx, totalsOnly) {
      const win = loc.slots.slice(idx, idx + 1);
      const rainSlots = getRideRainSlots(loc, idx, 1);
      const baseSc = computeOnroadRideScore(loc, idx, 1);
      const wb = computeGpxWindBreakdown(gpx, win[0].wind.from_deg, win, gpx.totalDistKm / 25, rainSlots, totalsOnly);
      const avgWind = win[0].wind.speed_kmh;
      const headBias = (avgWind >= 12 && wb.hasWindCoverage)
        ? Math.round(((wb.headPct - wb.tailPct) / 100) * Math.min(12, avgWind * 0.4))
        : 0;
      return { baseSc, headPct: wb.headPct, tailPct: wb.tailPct, headBias, routeSc: Math.max(0, Math.min(100, baseSc - headBias)) };
    }
    ({
      segs: gpx.segs.length,
      full10: evalHour(0, false),
      full12: evalHour(2, false),
      fast10: evalHour(0, true),
      fast12: evalHour(2, true),
    });
  `);
  assert.equal(res.segs, 401);
  assert.equal(res.fast10.headPct, 0, "10:00 op koers 64° bij 0° wind moet 0% tegenwind blijven");
  assert.equal(res.fast10.routeSc, res.full10.routeSc);
  assert.equal(res.fast12.routeSc, res.full12.routeSc);
  assert.ok(res.fast10.routeSc > res.fast12.routeSc, `10:00 (${res.fast10.routeSc}) moet boven 12:00 (${res.fast12.routeSc}) eindigen`);
});

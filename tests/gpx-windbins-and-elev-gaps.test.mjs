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

test("GPX (9g): computeBestGpxDepartures bewaart 7-daagse horizon, daglicht, windbias, noodweerplafond, +10 droogtebonus, top-3 spreiding en dayBestMap", () => {
  const app = loadAppRuntime();
  const res = app.run(`
    const mkSlot = (time, { windDeg = 0, windKmh = 10, precip = 0, wmo = 0, temp = 18 } = {}) => ({
      time, temp_c: temp, apparent_c: temp, humidity_pct: 60, precip_mm: precip, solar_wm2: 300, visibility_m: 10000,
      wind: { from_deg: windDeg, speed_kmh: windKmh, gusts_kmh: windKmh, bft: kmhToBft(windKmh), from_compass: "N", depart_compass: "N" },
      mud: { score: 5, frozen: false, rain_3h_mm: 0, rain_6h_mm: 0, rain_12h_mm: 0, rain_24h_mm: 0 },
      weather: { code: wmo, icon: wmo === 95 ? "⛈️" : "☀️", text: "OK" },
      precip_models: null, onroad_scores: null, offroad_scores: null,
    });
    // 8 dagen uurslots (192u) om de 7-daagse limiet (168u) te testen
    const startMs = Date.UTC(2026, 5, 15, 0, 0);
    const slots = [];
    const dailySun = {};
    for (let i = 0; i < 192; i++) {
      const iso = new Date(startMs + i * 3600000).toISOString().slice(0, 16);
      const d = iso.slice(0, 10);
      dailySun[d] = { sunrise: "08:00", sunset: "20:00" };
      // Dag 8 (idx >= 168) krijgt kunstmatig perfecte score maar moet buiten 7-daagse horizon vallen
      slots.push(mkSlot(iso, { windDeg: 180, windKmh: 20, precip: 0 }));
    }
    // Op dag 1 (2026-06-15): maak 10:00 onweer (plafond 25), 12:00 nat (0.5 mm op 13:00), 14:00 droog met rugwind, 15:00 droog met rugwind (1u naast 14:00), 16:00 droog
    slots[10] = mkSlot(slots[10].time, { windDeg: 180, windKmh: 20, wmo: 95 });
    slots[13] = mkSlot(slots[13].time, { windDeg: 180, windKmh: 20, precip: 0.5 });

    const loc = { id: "test", name: "Test", timezone: "Europe/Brussels", sunrise: "08:00", sunset: "20:00", daily_sun: dailySun, slots };
    const gpx = { totalDistM: 25000, totalDistKm: 25, segs: [{ d: 25000, b: 0, gain: 0 }], windBins: null };

    const out = computeBestGpxDepartures({
      loc, gpx, windowHours: 2, estHours: 2, isOffroad: false,
      nowBr: { dateStr: "2026-06-15", hour: 8, minute: 0 },
      isVisibleSlot: (s) => s.time >= "2026-06-15T08:00",
      hmToMinutesFn: hmToMinutes,
      computeBaseScore: (l, idx) => (idx >= 168 ? 100 : (idx === 14 || idx === 15 || idx === 16 ? 85 : 70)),
      computeWindBreakdown: computeGpxWindBreakdown,
      formatDayLabel: (t) => t.slice(0, 10),
      kmhToBft,
    });

    // Test ook fallback wanneer er slechts 3 opeenvolgende kandidaten zijn (<2u spreiding)
    const tight = rankAndPickGpxDepartures([
      { idx: 10, routeSc: 90, isDry: true, rainMm: 0, headPct: 10 },
      { idx: 11, routeSc: 88, isDry: true, rainMm: 0, headPct: 10 },
      { idx: 12, routeSc: 85, isDry: true, rainMm: 0, headPct: 10 },
    ], slots);

    // Test onweerplafond op idx 10 rechtstreeks
    const thunderOnly = computeBestGpxDepartures({
      loc, gpx, windowHours: 2, estHours: 2, isOffroad: false,
      isVisibleSlot: (s) => s.time === slots[10].time,
      computeBaseScore: () => 95,
      computeWindBreakdown: computeGpxWindBreakdown,
      kmhToBft,
    });

    ({
      pickedIdxs: out.picked.map(p => p.idx),
      pickedDry: out.picked.map(p => p.isDry),
      pickedRank: out.picked.map(p => p.rankScore),
      hasDay8: out.dayBestMap.has("2026-06-22"),
      day1Best: out.dayBestMap.get("2026-06-15"),
      tightIdxs: tight.picked.map(p => p.idx),
      thunderSc: thunderOnly.picked[0]?.routeSc,
      thunderFlag: thunderOnly.picked[0]?.hasThunder,
    });
  `);

  assert.equal(res.pickedIdxs.length, 3);
  assert.equal(res.hasDay8, false, "Dag 8 valt buiten 7-daagse zoekhorizon");
  assert.ok(res.pickedIdxs.every(i => i < 168), "Alle gekozen vertrekken liggen binnen 7 dagen");
  // 14 en 16 hebben >=2u tussenruimte, 15 wordt overgeslagen bij eerste ronde
  assert.equal(res.pickedIdxs[0], 14);
  assert.equal(res.pickedIdxs[1], 16);
  assert.equal(res.pickedDry[0], true);
  assert.ok(res.day1Best > 85, "Rugwindbonus op dag 1 verhoogt routeSc boven 85");
  // Fallback vult top-3 aan met aaneengesloten slots als spreiding niet genoeg oplevert
  assert.deepEqual(Array.from(res.tightIdxs), [10, 12, 11]);
  assert.equal(res.thunderSc, 25);
  assert.equal(res.thunderFlag, true);
});

test("GPX hoogteprofiel: segmentlabels, themakleur en veilige tooltips", () => {
  const svg = loadAppRuntime().run(`
    renderGpxElevation({
      hasElev: true, minEle: 10, maxEle: 20, totalDistKm: 4, totalDistM: 4000,
      profile: [{ km: 0, ele: 10 }, { km: 4, ele: 20 }]
    }, {
      quarters: [0, 1, 2, 3].map(i => ({ startM: i * 1000, endM: (i + 1) * 1000 }))
    }, {
      isLightTheme: () => true, tr: (nl, en) => en, escapeHtml,
      getGpxQuarterFeel: () => ({ text: "wind < 5", icon: "↑", color: "green" })
    })
  `);
  assert.match(svg, /Elevation profile & segments/);
  assert.match(svg, /rgba\(15,23,42,0\.28\)/);
  assert.equal(svg.match(/<title>/g).length, 4);
  assert.ok(svg.includes("<title>S4 (3–4 km): wind &lt; 5</title>"));
});

test("GPX (10b): gpx-surface-view.js rendert chips, offroad-KPI, wegdekverdeling, moddergevoeligheid en modderprofiel zonder DOM", () => {
  const res = loadAppRuntime().run(`
    const depsEn = { tr: (_nl, en) => en, escapeHtml };
    const sampleData = {
      onroad_pct: 40, offroad_pct: 60, onroad_km: 12, offroad_km: 18, unknown_pct: 8,
      surfaces: [
        { type: "paved_smooth", km: 12, pct: 40 },
        { type: "gravel", km: 10, pct: 33 },
        { type: "path", km: 8, pct: 27 },
      ],
    };
    const chips = renderGpxSurfaceChips({ loading: false, error: false, data: sampleData }, 2, depsEn);
    const chipsLoad = renderGpxSurfaceChips({ loading: true, error: false, data: null }, 0, depsEn);
    const kpi = renderGpxOffroadKpi({ loading: false, error: false, data: sampleData }, depsEn);
    const kpiErr = renderGpxOffroadKpi({ loading: false, error: true, data: null }, depsEn);
    const bd = renderGpxSurfaceBreakdown({ loading: false, error: false, data: sampleData }, depsEn);
    const risk = renderGpxMudRiskSummary(sampleData, 60, depsEn);
    const times = ["2026-06-15T09:00", "2026-06-15T10:00", "2026-06-15T11:00", "2026-06-15T12:00"];
    const mudState = {
      key: "poly1", loading: false, error: false,
      anchors: [
        { kmStart: 0, kmEnd: 15, lat: 50.93, lon: 4.37, soilType: "zandleem", soilFactor: 1.0, muniName: "A<B>" },
        { kmStart: 15, kmEnd: 30, lat: 50.73, lon: 4.23, soilType: "leem", soilFactor: 1.12, muniName: "Halle" },
      ],
      hourlyList: [{ hourly: { time: times, tag: 0 } }, { hourly: { time: times, tag: 1 } }],
    };
    const prof = renderGpxMudProfile(mudState, "poly1", "2026-06-15T10:00", 2, {
      ...depsEn,
      computeMudAtIndex: (h) => ({ score: h.tag ? 62 : 20, color: h.tag ? "#fb923c" : "#4ade80", rain_72h_mm: h.tag ? 12.4 : 1.2, frozen: false, thaw_mud: false }),
    });
    const profWrongKey = renderGpxMudProfile(mudState, "other", "2026-06-15T10:00", 2, depsEn);
    ({ chips, chipsLoad, kpi, kpiErr, bd, risk, prof, profWrongKey });
  `);
  assert.match(res.chips, /Onroad: <strong>40%<\/strong>/);
  assert.match(res.chips, /Unknown: 8%/);
  assert.match(res.chips, /\+2 segm\. omitted/);
  assert.match(res.chipsLoad, /⏳/);
  assert.match(res.kpi, /60%/);
  assert.match(res.kpi, /18\.0 km · 40% onroad/);
  assert.match(res.kpiErr, /N\/A/);
  assert.match(res.bd, /Road surface types \(OSM\)/);
  assert.match(res.bd, /Forest path \/ singletrack/);
  assert.match(res.risk, /Mud risk by road surface/);
  assert.match(res.risk, /high risk of heavy mud/);
  assert.match(res.prof, /Mud profile/);
  assert.ok(res.prof.includes("A&lt;B&gt;"), "Gemeentenaam moet veilig ge-escaped worden");
  assert.match(res.prof, /Muddiest section.*Halle.*62\/100/);
  assert.equal(res.profWrongKey, "");
});

test("GPX (10c): POI-weergave negeert oude routes en vraagt matches alleen op na laden", () => {
  const res = loadAppRuntime().run(`
    let calls = 0;
    const show = (state, mp = { km: 25 }) => renderGpxPois(mp, "route", state, {
      tr: (_nl, en) => en, escapeHtml,
      getMatches: () => { calls++; return null; }
    });
    ({
      missing: show({}, null),
      stale: show({ key: "old", loading: true, error: true, pois: [] }),
      loading: show({ key: "route", loading: true, pois: [] }),
      error: show({ key: "route", error: true }),
      empty: show({ key: "route", pois: [] }),
      calls
    });
  `);
  assert.equal(res.missing, "");
  assert.match(res.stale, /Searches around km 15–35/);
  assert.match(res.loading, /Searching cafes/);
  assert.match(res.error, /id="gpxLoadPoisBtn".*try again/s);
  assert.match(res.empty, /No cafes.*No OSM drinking-water/s);
  assert.equal(res.calls, 1);
});

test("GPX (10c): POI-knoppen behouden kaartgegevens en escapen naam en openingsuren", () => {
  const html = loadAppRuntime().run(`
    const poi = { lat: 51, lon: 4, routeKm: 12.35, offRouteM: 123 };
    renderGpxPois({ km: 12 }, "r", { key: "r", pois: [] }, {
      tr: nl => nl, escapeHtml,
      getMatches: () => ({
        coffee: [{ ...poi, kind: "cafe", name: "<Café>", hours: "A & B" }, { ...poi, kind: "bakery" }],
        water: [{ ...poi, kind: "water", offRouteM: 1250 }]
      })
    });
  `);
  assert.match(html, /data-gpx-poi-lat="51" data-gpx-poi-lon="4" data-gpx-poi-kind="cafe"/);
  assert.match(html, /&lt;Café&gt;.*A &amp; B/);
  assert.match(html, /Bakkerij<\/button>/);
  assert.match(html, /Drinkwaterpunt<\/button>/);
  assert.match(html, /123 m van route/);
  assert.match(html, /1\.3 km van route/);
  assert.ok(html.includes('https://www.openstreetmap.org/?mlat=51&mlon=4#map=17/51/4'));
});

test("GPX (10d): gpx-map-view.js rendert tegels, SVG-route, segmentbadges, windoverlay, POI-pins en tooltip zonder DOM", () => {
  const res = loadAppRuntime().run(`
    const depsEn = {
      getGpxQuarterFeel: () => ({ icon: "🚀", text: "Tail < 5", color: "#4ade80" }),
      tr: (_nl, en) => en,
      trCompass: c => c,
      escapeHtml,
    };
    const gpx = {
      isLoop: false,
      totalDistM: 4000,
      mapPts: [
        { lat: 50.90, lon: 4.35, cum: 0, segIdx: 0 },
        { lat: 50.92, lon: 4.37, cum: 2000, segIdx: 0 },
        { lat: 50.93, lon: 4.39, cum: 2000, segIdx: 1 },
        { lat: 50.95, lon: 4.41, cum: 4000, segIdx: 1 },
      ],
    };
    const wb = { quarters: [0, 1, 2, 3].map(i => ({ startM: i * 1000, endM: (i + 1) * 1000 })) };
    const zoom = 12, W = 960, H = 385;
    const cPx = gpxProject(50.925, 4.38, zoom);
    const originX = cPx.x - W / 2, originY = cPx.y - H / 2;
    const matchedPois = {
      coffee: [{ lat: 50.925, lon: 4.38, kind: "cafe", name: "<Stop>", routeKm: 2.0, offRouteM: 120, hours: "09:00–17:00" }],
      water: [
        { lat: 50.93, lon: 4.385, kind: "water", name: "", routeKm: 2.5, offRouteM: 1400 },
        { lat: 10.0, lon: 10.0, kind: "water", name: "Far", routeKm: 2.5, offRouteM: 500 }, // buiten beeld
      ],
    };
    const darkMap = renderGpxMapHtml({
      gpx, wb,
      windInfo: { fromDeg: 225, comp: "ZW", spd: 22, bft: 4 },
      matchedPois,
      selectedPoi: { lat: 50.925, lon: 4.38, kind: "cafe" },
      mapStyle: "dark", zoom, originX, originY, W, H,
    }, depsEn);
    const osmNoWind = renderGpxMapHtml({
      gpx: { ...gpx, isLoop: true }, wb: null,
      windInfo: null, matchedPois: null, selectedPoi: null,
      mapStyle: "osm", zoom, originX, originY, W, H,
    }, depsEn);
    const tipCafe = renderGpxPoiTooltipHtml(matchedPois.coffee[0], depsEn);
    const tipWater = renderGpxPoiTooltipHtml(matchedPois.water[0], depsEn);
    ({
      darkHtml: darkMap.html,
      renderedPoiCount: darkMap.renderedPois.length,
      osmHtml: osmNoWind.html,
      tipCafe,
      tipWater,
    });
  `);

  assert.match(res.darkHtml, /class="gpx-map-tiles is-dark"/);
  assert.match(res.darkHtml, /tile\.openstreetmap\.org\/12\//);
  assert.match(res.darkHtml, /stroke="#38bdf8"/);
  assert.match(res.darkHtml, /fill="#ef4444"/, "Niet-lus route toont rood eindpunt");
  assert.ok(res.darkHtml.includes("<title>S1 (0–1 km): Tail &lt; 5</title>"));
  assert.match(res.darkHtml, /Prevailing wind.*ZW.*22 km\/h \(4 Bft\)/);
  assert.equal(res.renderedPoiCount, 2, "Off-screen POI wordt uitgefilterd");
  assert.ok(res.darkHtml.includes("&lt;Stop&gt;"), "Geselecteerd POI-label wordt ge-escaped");
  assert.match(res.osmHtml, /class="gpx-map-tiles "/);
  assert.match(res.osmHtml, /stroke="#0284c7"/);
  assert.doesNotMatch(res.osmHtml, /fill="#ef4444"/, "Lus-route toont geen apart rood eindpunt");
  assert.doesNotMatch(res.osmHtml, /Prevailing wind/);
  assert.ok(res.tipCafe.includes("&lt;Stop&gt;") && res.tipCafe.includes("120 m off route") && res.tipCafe.includes("09:00–17:00"));
  assert.ok(res.tipWater.includes("Drinking water") && res.tipWater.includes("1.4 km off route"));
});

import test from "node:test";
import assert from "node:assert/strict";
import { loadAppRuntime } from "./_ridecheck-runtime-regression.mjs";

test("Informatiemodals (10e): Beaufort, Neerslagmodellen, Score-uitleg en Bandendruk renderen zonder DOM met juiste NL/EN en escaping", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl, isEn: () => false, escapeHtml, trSoil: (s) => s, scoreColor, scoreLabel };
    const depsEn = { tr: (_nl, en) => en, isEn: () => true, escapeHtml, trSoil: (s) => s, scoreColor, scoreLabel };

    // 1) Beaufort (NL & EN + Wikipedia-link + huidige rij)
    const bftNl = renderBeaufortModalHtml({ curIdx: 4, scale: BEAUFORT_SCALE, lang: "nl" }, depsNl);
    const bftEn = renderBeaufortModalHtml({ curIdx: 4, scale: BEAUFORT_SCALE, lang: "en" }, depsEn);

    // 2) Rain models (met en zonder per-model data, KMI-grondmeting en escaping)
    const locBe = {
      name: "Grimbergen", lat: 50.934, lon: 4.372,
      kmi_obs: { station: "Ukkel <AWS>", distance_km: 8, precip_1h_mm: 0.4, precip_24h_mm: 3.2, humidity_pct: 84, soil_temp_5cm_c: 6.5 }
    };
    const rainNoData = renderRainModelsModalHtml({ loc: locBe, rows: [], cols: [], hours: 2, hasPerModel: false }, depsEn);
    const rainWithData = renderRainModelsModalHtml({
      loc: locBe,
      rows: [
        { time: "2026-06-15T10:00", precip_mm: 0, precip_models: { knmi: 0, arome: 0 } },
        { time: "2026-06-15T11:00", precip_mm: 0.05, precip_models: { knmi: 0.05, arome: 2.4 } },
      ],
      cols: [{ key: "knmi", label: "KNMI" }, { key: "arome", label: "AROME" }],
      hours: 1,
      hasPerModel: true
    }, depsNl);

    // 3) Score info summary (Offroad met modderopbouw + escaping, en Onroad)
    const scoreOff = renderScoreInfoSummaryModalHtml({
      mode: "offroad", hm: "10:00", durLbl: "2u",
      offScore: 68, onScore: 84, activeScore: 68,
      rows: [["Basisscore", "100"], ["Modder <test>", "−22", "detail & uitleg"]],
      worstMudSlot: {
        mud: {
          score: 36, soil_moisture: 0.36, rain_48h_mm: 4.2, rain_7d_mm: 12.0, et0_48h_mm: 1.1, rain_6h_mm: 1.0, soil_type: "leem",
          breakdown: { rain_pts: 14, soil_pts: 12, drizzle_pts: 4, fresh_pts: 2, winter_pts: 2, thaw_pts: 0, wet_hours_36h: 5, soil_factor: 1.12 }
        }
      }
    }, depsNl);
    const scoreOn = renderScoreInfoSummaryModalHtml({
      mode: "onroad", hm: "10:00", durLbl: "2h",
      offScore: 68, onScore: 84, activeScore: 84,
      rows: [["Base score", "100"]],
      worstMudSlot: null
    }, depsEn);

    // 4) Tyre pressure (NL komma vs EN punt, escaping van wegdeklabel)
    const tyreNl = renderTyrePressureModalHtml({
      hm: "10:00", hours: 2, asphaltLabel: "Nat <wegdek>", mudScore: 45,
      roadDelta: -0.3, roadReason: "−0,3 bar",
      gravelDelta: -0.15, gravelReason: "−0,15 bar",
      mtbDelta: 0.1, mtbReason: "+0,10 bar",
      roadTableData: [{ weight: 70, cells: [[5.2, 5.5], [4.7, 5.0], [4.2, 4.5]] }],
      gravelTableData: [{ weight: 70, cells: [[2.45, 2.65], [2.15, 2.35], [1.9, 2.1]] }],
      mtbTableData: [{ weight: 70, cells: [[1.6, 1.75], [1.5, 1.65], [1.45, 1.6]] }],
    }, depsNl);
    const tyreEn = renderTyrePressureModalHtml({
      hm: "", hours: 2, asphaltLabel: "Dry", mudScore: 10,
      roadDelta: 0, roadReason: "Standard",
      gravelDelta: 0.15, gravelReason: "+0.15 bar",
      mtbDelta: 0.1, mtbReason: "+0.10 bar",
      roadTableData: [{ weight: 70, cells: [[5.5, 5.8], [5.0, 5.3], [4.5, 4.8]] }],
      gravelTableData: [{ weight: 70, cells: [[2.6, 2.8], [2.3, 2.5], [2.05, 2.25]] }],
      mtbTableData: [{ weight: 70, cells: [[1.7, 1.85], [1.6, 1.75], [1.55, 1.7]] }],
    }, depsEn);

    ({ bftNl, bftEn, rainNoData, rainWithData, scoreOff, scoreOn, tyreNl, tyreEn });
  `);

  assert.match(res.bftNl.title, /Schaal van Beaufort/);
  assert.match(res.bftNl.bodyHtml, /nl\.wikipedia\.org\/wiki\/Schaal_van_Beaufort/);
  assert.match(res.bftNl.bodyHtml, /in-ride-row[\s\S]*4 🚴/);
  assert.match(res.bftEn.bodyHtml, /en\.wikipedia\.org\/wiki\/Beaufort_scale/);

  assert.match(res.rainNoData.bodyHtml, /No per-model rain data/);
  assert.match(res.rainNoData.bodyHtml, /meteo\.be/);
  assert.match(res.rainWithData.bodyHtml, /Ukkel &lt;AWS&gt;/);
  assert.match(res.rainWithData.bodyHtml, /rain-cell-high">2\.4<\/td>/);
  assert.match(res.rainWithData.bodyHtml, /11:00 🚴/);

  assert.match(res.scoreOff.title, /Offroad-scoring/);
  assert.ok(res.scoreOff.bodyHtml.includes("Modder &lt;test&gt;"));
  assert.ok(res.scoreOff.bodyHtml.includes("detail &amp; uitleg"));
  assert.match(res.scoreOff.bodyHtml, /Opbouw Modder-index \(36\/100\)/);
  assert.match(res.scoreOn.title, /Onroad scoring/);
  assert.doesNotMatch(res.scoreOn.bodyHtml, /Mud Index breakdown/);

  assert.match(res.tyreNl.title, /10:00 \(2u\)/);
  assert.ok(res.tyreNl.bodyHtml.includes("Nat &lt;wegdek&gt;"));
  assert.match(res.tyreNl.bodyHtml, /5,2.*5,5/);
  assert.match(res.tyreEn.title, /^🛞 Tyre pressure guide$/);
  assert.match(res.tyreEn.bodyHtml, /5\.5.*5\.8/);
});

test("Voorkeurenmodal (10f): renderPrefsModalHtml onderscheidt 0, null en ontbrekende waarden en behoudt selected/checked en opslaan", () => {
  const app = loadAppRuntime();
  const res = app.run(`
    const depsNl = { tr: (nl) => nl };
    const depsEn = { tr: (_nl, en) => en };

    const htmlZero = renderPrefsModalHtml({ maxRainMm: 0, allowDrizzle: false, minFeelsC: 0, maxBft: 3, maxMud: 20, daylightOnly: true }, depsNl);
    const htmlNull = renderPrefsModalHtml({ maxRainMm: null, allowDrizzle: true, minFeelsC: null, maxBft: null, maxMud: null, daylightOnly: false }, depsEn);
    const htmlEmpty = renderPrefsModalHtml({}, depsNl);

    // Opslag + heropening via renderPrefsModal()
    saveWeatherPrefs(PREFS_PRESETS.hardcore);
    renderPrefsModal();
    const reopenedHtml = document.getElementById("prefsModalBody").innerHTML;

    ({ htmlZero, htmlNull, htmlEmpty, reopenedHtml });
  `);

  assert.ok(res.htmlZero.includes('<option value="0" selected>0 mm (droog)</option>'));
  assert.ok(res.htmlZero.includes('<option value="0" selected>0°C</option>'));
  assert.ok(res.htmlZero.includes('<input id="prefAllowDrizzle" type="checkbox" />'));
  assert.ok(res.htmlZero.includes('<input id="prefDaylight" type="checkbox" checked />'));

  assert.ok(res.htmlNull.includes('<option value="" selected>No limit</option>'));
  assert.ok(res.htmlNull.includes('<option value="0">0 mm (dry)</option>'));
  assert.ok(res.htmlNull.includes('<input id="prefAllowDrizzle" type="checkbox" checked />'));
  assert.ok(res.htmlNull.includes('<input id="prefDaylight" type="checkbox" />'));

  assert.equal((res.htmlEmpty.match(/ selected/g) || []).length, 0, "Ontbrekende waarden selecteren geen optie");
  assert.ok(res.htmlEmpty.includes('<input id="prefAllowDrizzle" type="checkbox" checked />'), "allowDrizzle defaults to checked wanneer undefined");
  assert.ok(res.htmlEmpty.includes('<input id="prefDaylight" type="checkbox" />'));

  assert.ok(res.reopenedHtml.includes('id="prefsSaveBtn"'));
  assert.ok(res.reopenedHtml.includes('data-prefs-preset="hardcore"'));
});

test("Tijdsslot-icoonuitleg: renderSlotIconModalHtml dekt consensus, radar, METAR, base, fallback en escaping", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl, isEn: () => false, trWeather: (s) => s, escapeHtml };
    const depsEn = { tr: (_nl, en) => en, isEn: () => true, trWeather: (s) => s === "Half bewolkt" ? "Partly cloudy" : s === "Lichte motregen" ? "Light drizzle" : s, escapeHtml };

    const consDry = renderSlotIconModalHtml({
      slot: {
        time: "2026-06-15T10:00",
        precip_mm: 0.05,
        drizzle_prob: 25,
        humidity_pct: 74,
        visibility_m: 12500,
        solar_wm2: 420,
        weather: { code: 2, text: "Half bewolkt", icon: "⛅" },
        precip_models: { knmi: 0, arome: 0.05, icon: 0.1, ecmwf: 0 },
        weather_meta: {
          source: "consensus_dry",
          base_code: 3,
          models: { knmi: 1, arome: 2, icon: 51, ecmwf: 2 },
          pre_override_code: null,
          radar_mm: null,
        }
      },
      dayLbl: "ma 15 jun",
      hm: "10:00",
      locName: "Grimbergen <Test>"
    }, depsNl);

    const metarEn = renderSlotIconModalHtml({
      slot: {
        time: "2026-06-15T10:00",
        precip_mm: 0.2,
        weather: { code: 51, text: "Lichte motregen", icon: "🌦️" },
        weather_meta: {
          source: "metar",
          base_code: 2,
          models: null,
          pre_override_code: 2,
          radar_mm: null,
          metar_icao: "EBBR",
          metar_station: "Brussels <Apt>",
          metar_wx: "-DZ"
        }
      },
      dayLbl: "Mon 15 Jun",
      hm: "10:00",
      locName: "Brussels"
    }, depsEn);

    const radarNl = renderSlotIconModalHtml({
      slot: {
        time: "2026-06-15T11:00",
        precip_mm: 0.49,
        weather: { code: 51, text: "Lichte motregen", icon: "🌦️" },
        precip_models: { knmi: 0, radar: 0.49 },
        weather_meta: {
          source: "radar",
          base_code: 3,
          models: { knmi: 3 },
          pre_override_code: 3,
          radar_mm: 0.49
        }
      },
      dayLbl: "ma 15 jun",
      hm: "11:00",
      locName: "Antwerpen"
    }, depsNl);

    const rainFallbackNl = renderSlotIconModalHtml({
      slot: {
        time: "2026-06-15T12:00",
        precip_mm: 0.25,
        weather: { code: 3, text: "Bewolkt", icon: "☁️" },
        weather_meta: {
          source: "consensus_rain_fallback",
          base_code: 3,
          models: { knmi: 2, arome: 3 },
          pre_override_code: null,
          radar_mm: 0.25,
        }
      },
      dayLbl: "ma 15 jun",
      hm: "12:00",
      locName: "Gent"
    }, depsNl);

    const cachedFallback = renderSlotIconModalHtml({
      slot: {
        time: "2026-06-15T12:00",
        weather: { code: 0, text: "Helder", icon: "☀️" }
      },
      dayLbl: "ma 15 jun",
      hm: "12:00",
      locName: "Gent"
    }, depsEn);

    ({ consDry, metarEn, radarNl, rainFallbackNl, cachedFallback });
  `);

  assert.equal(res.consDry.title, "⛅ Waarom dit icoon? · ma 15 jun 10:00");
  assert.ok(res.consDry.bodyHtml.includes("Grimbergen &lt;Test&gt;"));
  assert.ok(res.consDry.bodyHtml.includes("Droge consensus"));
  assert.ok(res.consDry.bodyHtml.includes("KNMI"));
  assert.ok(res.consDry.bodyHtml.includes("WMO 51"));
  assert.ok(res.consDry.bodyHtml.includes("Motregenkans"));
  assert.ok(res.consDry.bodyHtml.includes("12,5 km"));

  assert.equal(res.metarEn.title, "🌦️ Why this icon? · Mon 15 Jun 10:00");
  assert.ok(res.metarEn.bodyHtml.includes("Live METAR observation overrode"));
  assert.ok(res.metarEn.bodyHtml.includes("METAR EBBR (Brussels &lt;Apt&gt;) · -DZ"));
  assert.ok(res.metarEn.bodyHtml.includes("Before override:"));
  assert.ok(res.metarEn.bodyHtml.includes("Partly cloudy"));

  assert.ok(res.radarNl.bodyHtml.includes("Radar- of kortetermijn-nowcast overschreef"));
  assert.ok(res.radarNl.bodyHtml.includes("0,49 mm/u"));
  assert.ok(res.radarNl.bodyHtml.includes("Vóór aanpassing:"));

  assert.ok(res.rainFallbackNl.bodyHtml.includes("Regenconsensus-terugval"));
  assert.ok(res.rainFallbackNl.bodyHtml.includes("0,25 mm/u"));
  assert.ok(res.rainFallbackNl.bodyHtml.includes("radar/nowcast boven 0,15 mm/u"));
  assert.ok(res.cachedFallback.bodyHtml.includes("Based on this time slot&#39;s WMO weather code"));

  // Runtime-integratietest: openSlotIconModal & closeSlotIconModal via formatTimeLabel zonder fouten
  const runtimeRes = loadAppRuntime().run(`
    const modal = document.getElementById("slotIconModal");
    const titleEl = document.getElementById("slotIconTitle");
    const bodyEl = document.getElementById("slotIconBody");
    const loc = {
      name: "Grimbergen",
      timezone: "Europe/Brussels",
      slots: [{
        time: "2026-06-15T10:00",
        precip_mm: 0,
        weather: { code: 2, text: "Half bewolkt", icon: "⛅" },
        weather_meta: { source: "base", base_code: 2, models: null, pre_override_code: null, radar_mm: null }
      }]
    };
    openSlotIconModal(loc, 0);
    const opened = modal.classList.contains("open");
    const titleTxt = titleEl.textContent;
    const bodyHtml = bodyEl.innerHTML;
    closeSlotIconModal();
    const closed = !modal.classList.contains("open");
    ({ opened, titleTxt, bodyHtml, closed });
  `);
  assert.equal(runtimeRes.opened, true);
  assert.equal(runtimeRes.closed, true);
  assert.match(runtimeRes.titleTxt, /^⛅ Waarom dit icoon\? · .+ 10:00$/);
  assert.ok(runtimeRes.bodyHtml.includes("Open-Meteo"));
});

import test from "node:test";
import assert from "node:assert/strict";
import { loadAppRuntime, makePayload, installPayload } from "./_ridecheck-runtime-regression.mjs";

test("Hoofddashboard (10i.1): leegmelding, header-meta, offline/verouderd-status en briefing (NL/EN & escaping)", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl, trWeather: (s) => s, escapeHtml };
    const depsEn = { tr: (_nl, en) => en, trWeather: (s) => s, escapeHtml };

    const emptyNl = renderDashboardEmptyHtml(depsNl);
    const emptyEn = renderDashboardEmptyHtml(depsEn);

    const metaActualNl = renderDashboardHeaderMetaHtml({
      locName: "Grimbergen <Noord> & Co",
      isActualNow: true, nowPrefixLbl: "Nu", nowHm: "10:00",
      nowSlot: { weather: { icon: "☀️", text: "Helder" }, temp_c: 19, apparent_c: 18 },
      sunrise: "05:30", sunset: "21:55", updatedStr: "15 jun 09:00"
    }, depsNl);

    const metaFallbackEn = renderDashboardHeaderMetaHtml({
      locName: "Brussels",
      isActualNow: false, nowPrefixLbl: "Mon 15", nowHm: "11:00",
      nowSlot: { weather: { icon: "☁️", text: "Cloudy" }, temp_c: null, apparent_c: null },
      sunrise: "", sunset: "", updatedStr: "unknown"
    }, depsEn);

    const statusBothKnownNl = renderDashboardStatusHtml({
      isOfflineFallback: true, isStaleData: true, hasGeneratedMs: true, updatedStr: "15 jun 06:00"
    }, depsNl);
    const statusStaleUnknownEn = renderDashboardStatusHtml({
      isOfflineFallback: false, isStaleData: true, hasGeneratedMs: false, updatedStr: ""
    }, depsEn);
    const statusFresh = renderDashboardStatusHtml({
      isOfflineFallback: false, isStaleData: false, hasGeneratedMs: true, updatedStr: "now"
    }, depsNl);

    const briefLocal = renderDashboardBriefingHtml({ briefingTitle: "Ritbriefing vandaag", briefingText: "Droog & <zonnig>" }, depsNl);
    const briefEmpty = renderDashboardBriefingHtml({ briefingTitle: "AI ride briefing", briefingText: "" }, depsEn);

    ({ emptyNl, emptyEn, metaActualNl, metaFallbackEn, statusBothKnownNl, statusStaleUnknownEn, statusFresh, briefLocal, briefEmpty });
  `);

  assert.equal(res.emptyNl, '<div class="error-box">Geen voorspellingsdata beschikbaar voor deze locatie.</div>');
  assert.equal(res.emptyEn, '<div class="error-box">No forecast data available for this location.</div>');

  assert.ok(res.metaActualNl.includes("Grimbergen &lt;Noord&gt; &amp; Co"));
  assert.ok(res.metaActualNl.includes("· Nu · ☀️ Helder (19°C, gevoel 18°C)"));
  assert.ok(res.metaActualNl.includes("☀️ 05:30 – 🌙 21:55 · Bijgewerkt: <strong>15 jun 09:00</strong>"));

  assert.ok(res.metaFallbackEn.includes("· Mon 15 11:00 · ☁️ Cloudy (—, feels like —)"));
  assert.ok(res.metaFallbackEn.includes("☀️ --:-- – 🌙 --:-- · Updated: <strong>unknown</strong>"));

  assert.ok(res.statusBothKnownNl.includes('id="offlineForecastBanner"'));
  assert.ok(res.statusBothKnownNl.includes("laatst bijgewerkt: 15 jun 06:00"));
  assert.ok(res.statusBothKnownNl.indexOf('id="offlineForecastBanner"') < res.statusBothKnownNl.indexOf("Weergegevens mogelijk verouderd"));
  assert.ok(!res.statusStaleUnknownEn.includes('id="offlineForecastBanner"'));
  assert.ok(res.statusStaleUnknownEn.includes("Weather data may be outdated (timestamp unknown)"));
  assert.equal(res.statusFresh.trim(), "");

  assert.ok(res.briefLocal.includes("✨ Ritbriefing vandaag:</strong>Droog &amp; &lt;zonnig&gt;"));
  assert.equal(res.briefEmpty, "");
});

test("Hoofddashboard (10i.1): renderDashboardBestBannerHtml (droog, nat, onvolledig, geen venster) en klikinteractie op jump-best-btn", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl, isWetRainMm, formatRainMm, trCompass: (c) => c };
    const depsEn = { tr: (_nl, en) => en, isWetRainMm, formatRainMm, trCompass: (c) => c };

    const dryNl = renderDashboardBestBannerHtml({
      primaryBestBanner: {
        title: "Beste fietsmoment vandaag",
        data: { title: "Beste fietsmoment vandaag", idx: 4, dur: 2, startHm: "11:00", endHm: "13:00", rainComplete: true, rainTotal: 0.14, offroad_score: 90, onroad_score: 92, depart_compass: "ZW", temp_c: 19 }
      },
      hUnit: "u"
    }, depsNl);

    const wetEn = renderDashboardBestBannerHtml({
      primaryBestBanner: {
        title: "Best ride window tomorrow",
        data: { title: "Best ride window tomorrow", idx: 28, dur: 3, startHm: "09:00", endHm: "12:00", rainComplete: true, rainTotal: 0.15, offroad_score: 59, onroad_score: 58, depart_compass: "W", temp_c: null }
      },
      hUnit: "h"
    }, depsEn);

    const incNl = renderDashboardBestBannerHtml({
      primaryBestBanner: {
        title: "Beste fietsmoment morgen",
        data: { title: "Beste fietsmoment morgen", idx: 30, dur: 2, startHm: "11:00", endHm: "13:00", rainComplete: false, rainTotal: 0, offroad_score: 75, onroad_score: 78, depart_compass: "N", temp_c: 15 }
      },
      hUnit: "u"
    }, depsNl);

    const noneEn = renderDashboardBestBannerHtml({
      primaryBestBanner: { title: "Best ride window tomorrow", data: null },
      hUnit: "h"
    }, depsEn);

    ({ dryNl, wetEn, incNl, noneEn });
  `);

  assert.ok(res.dryNl.includes("(<strong>2u</strong>, droog)"));
  assert.ok(res.dryNl.includes('class="jump-best-btn" data-best-idx="4" data-best-dur="2">Kies dit moment</button>'));
  assert.ok(res.wetEn.includes("(<strong>3h</strong>, not dry: 0.2 mm)"));
  assert.ok(res.wetEn.includes("· —"));
  assert.ok(res.incNl.includes("(<strong>2u</strong>, neerslag onvolledig)"));
  assert.ok(res.noneEn.includes("No suitable daylight ride window available."));
  assert.ok(!res.noneEn.includes("jump-best-btn"));
});

test("Hoofddashboard (10i.1): 17u-overgang (vandaag -> morgen) en klik op jump-best-btn werkt slot en ritduur bij", () => {
  // 1) Vóór 17u (09:00 Brussels) -> Beste fietsmoment vandaag + klik op jump-best-btn
  const morningApp = loadAppRuntime({ now: Date.parse("2026-06-15T07:00:00Z") });
  installPayload(morningApp, makePayload({ now: Date.parse("2026-06-15T07:00:00Z") }));

  const morningRes = morningApp.run(`
    const appEl = document.getElementById("app");
    let jumpBtns = [];
    let lastHtml = null;
    document.querySelectorAll = (sel) => {
      if (sel !== ".jump-best-btn") return [];
      if (appEl.innerHTML !== lastHtml) {
        lastHtml = appEl.innerHTML;
        jumpBtns = [];
        const re = /class="jump-best-btn" data-best-idx="(\\d+)" data-best-dur="(\\d+)"/g;
        let m;
        while ((m = re.exec(appEl.innerHTML))) {
          const handlers = [];
          jumpBtns.push({
            dataset: { bestIdx: m[1], bestDur: m[2] },
            addEventListener(ev, fn) { if (ev === "click") handlers.push(fn); },
            click() { handlers.forEach(fn => fn()); }
          });
        }
      }
      return jumpBtns;
    };

    rideHours = 3;
    selectedSlotIdx = 0;
    render();
    const beforeHtml = appEl.innerHTML;
    if (!jumpBtns.length) throw new Error("Geen jump-best-btn gevonden");
    const expectedIdx = Number(jumpBtns[0].dataset.bestIdx);
    const expectedDur = Number(jumpBtns[0].dataset.bestDur);
    // Verander rideHours vóór klik zodat ook duur-update getest wordt
    rideHours = 1;
    jumpBtns[0].click();
    ({ beforeHtml, expectedIdx, expectedDur, selectedSlotIdx, rideHours, storedDur: localStorage.getItem(DURATION_KEY) });
  `);

  assert.ok(morningRes.beforeHtml.includes("<strong>Beste fietsmoment vandaag:</strong>"));
  assert.equal(morningRes.selectedSlotIdx, morningRes.expectedIdx);
  assert.equal(morningRes.rideHours, morningRes.expectedDur);
  assert.equal(morningRes.storedDur, String(morningRes.expectedDur));

  // 2) Vanaf 17u (17:00 Brussels = 15:00Z in zomertijd) -> Beste fietsmoment morgen
  const eveningNow = Date.parse("2026-06-15T15:00:00Z");
  const eveningApp = loadAppRuntime({ now: eveningNow });
  installPayload(eveningApp, makePayload({ now: eveningNow }));
  const eveningHtml = eveningApp.run(`render(); document.getElementById("app").innerHTML;`);
  assert.ok(eveningHtml.includes("<strong>Beste fietsmoment morgen:</strong>"));
});

test("Hoofddashboard (10i.2): tijdlijn, check-pills, ritduur (1..8u), 0-vs-null scores/temp, dagscheiding, leegmelding en aria-attributen", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl, scoreColor, escapeHtml };
    const depsEn = { tr: (_nl, en) => en, scoreColor, escapeHtml };

    const checks = {
      lightCheck: { cls: "ok", text: "☀️ Daglicht" },
      confidenceCheck: { cls: "warn", text: "📊 Gemiddeld", title: "Model <spreiding> & info" },
      airCheck: { cls: "ok", text: "🌬️ Goed" },
      pollenCheck: { cls: "warn", text: "🌿 Matig" }
    };

    const timelineSlots = [
      {
        idx: 12, dayLbl: "ma 15", hm: "10:00", isNewDay: false, showDaySep: true,
        isSelectedSlot: true, isPartialSlot: false, slotDurLbl: "2u",
        windTip: "ZW 3 Bft", weatherIcon: "☀️", tempC: 0, sOff: 0, sOn: null
      },
      {
        idx: 36, dayLbl: "di 16", hm: "17:00", isNewDay: true, showDaySep: true,
        isSelectedSlot: false, isPartialSlot: true, slotDurLbl: "1/2u",
        windTip: "W 4 Bft", weatherIcon: "🌧️", tempC: null, sOff: 58, sOn: 0
      }
    ];

    const fullNl = renderDashboardRideControlsHtml(
      { checks, rideHours: 2, hUnit: "u", isPartialSelected: true, durLabel: "1/2u · voorlopig", timelineSlots },
      depsNl
    );
    const emptyEn = renderDashboardRideControlsHtml(
      { checks: { lightCheck: { cls: "ok", text: "☀️ Daylight" } }, rideHours: 8, hUnit: "h", isPartialSelected: false, durLabel: "8h", timelineSlots: [] },
      depsEn
    );

    ({ fullNl, emptyEn });
  `);

  // Check-pills en escaping van confidence-title
  assert.ok(res.fullNl.includes('title="Model &lt;spreiding&gt; &amp; info"'));
  assert.ok(res.fullNl.includes("🌬️ Goed"));
  assert.ok(res.fullNl.includes("🌿 Matig"));

  // Ritduur 1..8u en onvolledig-badge
  assert.equal((res.fullNl.match(/<option value="\d"/g) || []).length, 8);
  assert.ok(res.fullNl.includes('<option value="2" selected>2u</option>'));
  assert.ok(res.fullNl.includes("(1/2u · voorlopig)"));
  assert.ok(res.emptyEn.includes('<option value="8" selected>8h</option>'));

  // Oorspronkelijke idx (12 en 36), 0 vs null voor temp en scores, dagscheiding met with-line
  assert.ok(res.fullNl.includes('<div class="slot-day-sep " aria-hidden="true"><span>ma</span><span class="slot-day-sub">15</span></div>'));
  assert.ok(res.fullNl.includes('<div class="slot-day-sep with-line" aria-hidden="true"><span>di</span><span class="slot-day-sub">16</span></div>'));
  assert.ok(res.fullNl.includes('data-idx="12" aria-pressed="true" aria-label="ma 15 10:00, 0°C, Offroad 0/100, Onroad onvolledig" title="ma 15 10:00 · ZW 3 Bft"'));
  assert.ok(res.fullNl.includes("☀️ 0°</span>"));
  assert.ok(res.fullNl.includes(">0</span>"));
  assert.ok(res.fullNl.includes(">—</span>"));
  assert.ok(res.fullNl.includes('data-idx="36" aria-pressed="false" aria-label="di 16 17:00, Offroad 58/100, Onroad 0/100 — onvolledig venster (1/2u)"'));
  assert.ok(res.fullNl.includes("🌧️ —</span>"));
  assert.ok(res.fullNl.includes('<span class="slot-partial-tag" title="Onvolledig ritvenster aan het einde van de voorspelling">1/2u</span>'));

  // Leegmelding zonder toekomstige tijdsloten
  assert.ok(res.emptyEn.includes("No upcoming departure times remain in this forecast."));
});

test("Hoofddashboard (10i.2): klik op tijdslot, focusherstel, ritduurwijziging, scrollLeft en scrollActiveIntoView", () => {
  const app = loadAppRuntime({ now: Date.parse("2026-06-15T07:00:00Z") });
  installPayload(app, makePayload({ now: Date.parse("2026-06-15T07:00:00Z") }));

  const res = app.run(`
    const appEl = document.getElementById("app");
    const slotBarEl = document.getElementById("slotBar");
    slotBarEl.scrollLeft = 240;
    let scrolledIntoView = false;
    slotBarEl.querySelector = (sel) => sel === ".slot-btn.active" ? { scrollIntoView() { scrolledIntoView = true; } } : null;

    let slotBtns = [];
    let lastHtml = null;
    const focused = [];
    const ensureSlotBtns = () => {
      if (appEl.innerHTML === lastHtml) return;
      lastHtml = appEl.innerHTML;
      slotBtns = [];
      const re = /class="slot-btn[^"]*" data-idx="(\\d+)"/g;
      let m;
      while ((m = re.exec(appEl.innerHTML))) {
        const idxStr = m[1];
        const handlers = [];
        slotBtns.push({
          dataset: { idx: idxStr },
          addEventListener(ev, fn) { if (ev === "click") handlers.push(fn); },
          click() { handlers.forEach(fn => fn()); },
          focus() { focused.push(Number(idxStr)); }
        });
      }
    };
    document.querySelectorAll = (sel) => {
      ensureSlotBtns();
      return sel === ".slot-btn" ? slotBtns : [];
    };
    document.querySelector = (sel) => {
      ensureSlotBtns();
      const m = sel.match(/^\\.slot-btn\\[data-idx="(\\d+)"\\]$/);
      if (!m) return null;
      return slotBtns.find(b => b.dataset.idx === m[1]) || null;
    };

    render(true);
    const scrollAfterRender = slotBarEl.scrollLeft;
    const didScrollActive = scrolledIntoView;

    // Klik op het 3e zichtbare tijdslot (oorspronkelijke idx uit loc.slots)
    const targetBtn = slotBtns[2];
    const targetIdx = Number(targetBtn.dataset.idx);
    targetBtn.click();
    const afterClickIdx = selectedSlotIdx;

    // Wijzig ritduur via #durSelect
    const durSel = document.getElementById("durSelect");
    durSel.value = "5";
    durSel.dispatch("change");

    ({
      scrollAfterRender,
      didScrollActive,
      targetIdx,
      afterClickIdx,
      focused,
      rideHours,
      storedDur: localStorage.getItem(DURATION_KEY)
    });
  `);

  assert.equal(res.scrollAfterRender, 240);
  assert.equal(res.didScrollActive, true);
  assert.equal(res.afterClickIdx, res.targetIdx);
  assert.deepEqual(Array.from(res.focused), [res.targetIdx]);
  assert.equal(res.rideHours, 5);
  assert.equal(res.storedDur, "5");
});

test("Hoofddashboard (10i.3): weer-, luchtkwaliteit-, regen-, moddertrend-, score-, wind-, route- en kledijkaarten behouden ID's, thema en edge cases", () => {
  const res = loadAppRuntime().run(`
    const depsNl = {
      tr: (nl) => nl, trWeather: (s) => s, trEaqi: (s) => s, trPollenLvl: (s) => s, trPollenName: (s) => s,
      trCompass: (c) => c, uvColor, uvLabel, aqLevelColor, pm25Label, pm10Label, ozoneLabel, pollenLevelColor,
      formatRainMm, mudColor, scoreColor, scoreLabel, kmhToBft, escapeHtml
    };
    const depsEn = { ...depsNl, tr: (_nl, en) => en };

    // 1) Air quality: light vs dark contrast + null/missing values
    const aqLight = renderDashboardAirQualityHtml({
      rideAq: { eaqi: 20, eaqi_label: "Goed", eaqi_color: "#4ade80", pollen_label: "Laag", pollen_color: "#4ade80", pollen_dominant: "gras", pm2_5: 8, pm10: null, ozone: 62.4, pollen: { grass: 10, birch: 0, alder: null, mugwort: 0, ragweed: 0 } },
      isLight: true
    }, depsNl);
    const aqNone = renderDashboardAirQualityHtml({ rideAq: null, isLight: false }, depsNl);

    // 2) Rain: drizzle hint, KMI station, incomplete bar
    const rainHtml = renderDashboardRainHtml({
      rainAhead: [{ label: "06-15 10:00", short: "09u-10u", mm: 0, inRide: true }, { label: "06-15 11:00", short: "10u-11u", mm: null, inRide: true }],
      rainAheadTotal: 0, rainAheadSpan: 2, rainAheadComplete: false, maxRain: 1.5, rainAheadIcon: "☁️",
      hm: "09:00", hUnit: "u", kmiObs: { station: "Ukkel <AWS>", precip_24h_mm: 1.2 },
      rideRainTotal: 0, rideRainComplete: false, hasDrizzleHint: true, isEn: false
    }, depsNl);

    // 3) Mud trend: 0 days, 1 day, multi-day
    const mtZero = renderDashboardMudTrendHtml({ mudTrend: { days: [] } }, depsNl);
    const mtOne = renderDashboardMudTrendHtml({
      mudTrend: { trendIcon: "➡️", trendText: "Stabiel", tonightRain: 0, days: [{ label: "Vandaag", date: "2026-06-15", shortDay: "ma", score: 25 }], surfaces: [{ label: "Zand", score: 15 }], advice: "" }
    }, depsNl);
    const mtMulti = renderDashboardMudTrendHtml({
      mudTrend: { trendIcon: "📉", trendText: "Droogt op", tonightRain: 0.6, days: [{ label: "Vandaag", date: "2026-06-15", shortDay: "ma", score: 45 }, { label: "Morgen", date: "2026-06-16", shortDay: "di", score: 25 }], surfaces: [{ label: "Leem", score: 45 }], advice: "Wacht tot morgen" }
    }, depsNl);

    // 4) Weather + Scores (0 vs null score + soil_data_complete false)
    const weatherHtml = renderDashboardWeatherHtml({
      rideWeather: { icon: "⛅", text: "Half bewolkt" }, durLabel: "2u", rideTempLbl: "18.0°C",
      minApparent: null, maxUv: 4.2, rideAvgHum: 65,
      mudView: { soil_data_complete: false, soil_moisture: 0.34, score: 30, color: "#facc15" },
      airQuality: aqLight, rainHtml, mudTrendHtml: mtMulti
    }, depsNl);
    const scoresHtml = renderDashboardScoresHtml({
      offroadScore: 0, onroadScore: null, durLabel: "2u",
      mudView: { score: 80, color: "#f87171" }, mudTr: { label: "Zware modder" },
      offroadExplanation: "Te nat", asphalt: { color: "#4ade80", label: "Droog" }, onroadExplanation: "Onvolledig"
    }, depsNl);

    // 5) Route suggestions + Wind + Gear (incl. tyrePressureBtn)
    const routesHtml = renderDashboardRouteSuggestionsHtml({
      hasGarminRoutes: true, rideHours: 2, hUnit: "u", departCompass: "ZW",
      suggestedOffroad: { route: { id: 99, type: "gravel", name: "Bos & <Heide>", distance_km: 42, elevation_m: 310, depart_compass: "ZW" } },
      suggestedOnroad: null
    }, depsNl);
    const windHtml = renderDashboardWindHtml({
      wind: { from_compass: "ZW", bft: 4, speed_kmh: 24, gusts_kmh: 48, max_gust_kmh: 48, depart_compass: "ZW", wind_shifted: false, has_return_forecast: false, summary: "Stevige wind", gust_warning: true, wind_shift_note: "" },
      rideHours: 2, hUnit: "h", kmhUnit: "km/h", compassSvgHtml: "<svg/>", beaufortName: "Moderate breeze",
      severeCheck: { text: "⛈️ Storm" }, chillCheck: null,
      weatherPrefsEval: { ok: false, insufficient: false, reasons: ["wind > 3 Bft"] },
      routeSuggestionsHtml: routesHtml
    }, depsEn);
    const gearHtml = renderDashboardGearHtml({
      minApparent: 14.2, rideHours: 2, hUnit: "u",
      gearSections: { clothing: ["🦺 Windgilet"], equipment: ["🛞 Bandendruk: 4.5 bar", "💡 Licht"], nutrition: ["💧 2 bidons"] }
    }, depsNl);

    ({ aqLight, aqNone, rainHtml, mtZero, mtOne, mtMulti, weatherHtml, scoresHtml, routesHtml, windHtml, gearHtml });
  `);

  // Verplichte DOM-ID's, selectors & gradient-ID's
  assert.equal(res.aqNone.statBoxesHtml, "");
  assert.ok(res.aqLight.statBoxesHtml.includes('color:#166534'), "Light theme gebruikt donkergroene contrastkleur");
  assert.ok(res.aqLight.statBoxesHtml.includes('class="subtle-link-btn aq-toggle-btn" data-aq-panel="aqAirPanel" aria-expanded="false"'));
  assert.ok(res.aqLight.panelsHtml.includes('id="aqAirPanel" hidden'));
  assert.ok(res.aqLight.panelsHtml.includes('id="aqPollenPanel" hidden'));

  assert.ok(res.rainHtml.includes('id="rainModelsBtn"'));
  assert.ok(res.rainHtml.includes("Ukkel &lt;AWS&gt;"));
  assert.ok(res.rainHtml.includes("🌦️ Mogelijk motregen"));
  assert.ok(res.rainHtml.includes("· onvolledig"));

  assert.equal(res.mtZero, "");
  assert.ok(!res.mtOne.includes("<polyline"), "1 dag toont geen polyline");
  assert.ok(res.mtMulti.includes('id="mudLineGrad"') && res.mtMulti.includes('id="mudAreaGrad"'));
  assert.ok(res.mtMulti.includes("<polyline"));
  assert.ok(res.mtMulti.includes("Vannacht"));

  assert.ok(res.weatherHtml.includes("~34%"));
  assert.ok(res.weatherHtml.includes("(schatting)"));

  assert.ok(res.scoresHtml.includes('id="offroadInfoBtn"') && res.scoresHtml.includes('id="onroadInfoBtn"'));
  assert.ok(res.scoresHtml.includes('<div class="big-score">0<span> / 100'), "Score 0 wordt als 0/100 getoond");
  assert.ok(res.scoresHtml.includes('<div class="big-score">—<span> (2u)'), "Score null wordt als — getoond");

  assert.ok(res.windHtml.includes('id="beaufortInfoBtn"'));
  assert.ok(res.windHtml.includes('class="gpx-suggest-link" data-gpx-id="99"'));
  assert.ok(res.windHtml.includes("Bos &amp; &lt;Heide&gt;"));
  assert.ok(res.windHtml.includes("No forecast"));
  assert.ok(res.windHtml.includes("Strong gusts"));

  assert.ok(res.gearHtml.includes('id="tyrePressureBtn"'));
  assert.ok(res.gearHtml.includes("Bandendruk ↗</button>"));
});

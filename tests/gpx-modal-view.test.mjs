import test from "node:test";
import assert from "node:assert/strict";
import { loadAppRuntime, makePayload, installPayload } from "./_ridecheck-runtime-regression.mjs";

test("GPX-hoofdmodal (10h.1): leegmeldingen, upload/privacy (publiek & privaat) en fout-escaping", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl, escapeHtml };
    const depsEn = { tr: (_nl, en) => en, escapeHtml };

    const emptyHtml = renderGpxEmptyHtml("Geen RideCheck-data beschikbaar.");
    const uploadPubNl = renderGpxUploadHtml({ isPrivateHost: false, gpxError: null }, depsNl);
    const uploadPubErr = renderGpxUploadHtml({ isPrivateHost: false, gpxError: 'Ongeldig <GPX> & "XML"' }, depsEn);
    const uploadPrivNl = renderGpxUploadHtml({ isPrivateHost: true, gpxError: null }, depsNl);
    const detailsPubEn = renderGpxPrivacyDetailsHtml({ isPrivateHost: false }, depsEn);
    const detailsPrivEn = renderGpxPrivacyDetailsHtml({ isPrivateHost: true }, depsEn);

    ({ emptyHtml, uploadPubNl, uploadPubErr, uploadPrivNl, detailsPubEn, detailsPrivEn });
  `);

  assert.equal(res.emptyHtml, '<p class="modal-note">Geen RideCheck-data beschikbaar.</p>');

  // Publiek: volledige privacymelding vóór dropzone + aria-describedby
  assert.ok(res.uploadPubNl.includes('id="gpxPrivacyNotice"'));
  assert.ok(res.uploadPubNl.indexOf('id="gpxPrivacyNotice"') < res.uploadPubNl.indexOf('id="gpxDropzone"'));
  assert.ok(res.uploadPubNl.includes('role="button" tabindex="0" aria-describedby="gpxPrivacyNotice"'));
  assert.ok(!res.uploadPubNl.includes("Routebestanden worden lokaal verwerkt"));

  // Foutmelding veilig ge-escaped
  assert.ok(res.uploadPubErr.includes("Choose a GPX file or drag & drop it here"));
  assert.ok(res.uploadPubErr.includes("⚠️ Ongeldig &lt;GPX&gt; &amp; &quot;XML&quot;"));

  // Privaat: geen gpxPrivacyNotice, geen aria-describedby, wel korte lokale melding
  assert.ok(!res.uploadPrivNl.includes('id="gpxPrivacyNotice"'));
  assert.ok(!res.uploadPrivNl.includes('aria-describedby="gpxPrivacyNotice"'));
  assert.ok(res.uploadPrivNl.includes("Routebestanden worden lokaal verwerkt"));

  // Privacy-details enkel op publieke host
  assert.ok(res.detailsPubEn.includes('<details class="gpx-privacy-details">'));
  assert.ok(res.detailsPubEn.includes('id="gpxPrivacyNotice"'));
  assert.equal(res.detailsPrivEn, "");
});

test("GPX-hoofdmodal (10h.1): werkbalk voor lus, niet-lus, omgekeerde route, publiek/privaat en escaping", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl, trCompass: (c) => c, escapeHtml };
    const depsEn = { tr: (_nl, en) => en, trCompass: (c) => c, escapeHtml };

    const loopPub = renderGpxToolbarHtml({
      gpxData: { routeName: "Brabant <Bos> & Veld", fileName: "bos&veld.gpx", isLoop: true, furthestKm: 18.44, furthestCompass: "NNO", isReversed: false },
      isPrivateHost: false
    }, depsNl);

    const p2pRevPriv = renderGpxToolbarHtml({
      gpxData: { routeName: "Point A -> B", fileName: "a-b.gpx", isLoop: false, furthestKm: 42.0, furthestCompass: "SW", isReversed: true },
      isPrivateHost: true
    }, depsEn);

    ({ loopPub, p2pRevPriv });
  `);

  assert.ok(res.loopPub.includes("Brabant &lt;Bos&gt; &amp; Veld"));
  assert.ok(res.loopPub.includes("bos&amp;veld.gpx · Lus · verste punt 18.4 km (NNO)"));
  assert.ok(res.loopPub.includes('id="gpxReverseBtn" type="button" class="planner-pill "'));
  assert.ok(res.loopPub.includes("🔄 Keer route om</button>"));
  assert.ok(res.loopPub.includes('id="gpxChangeBtn" type="button" class="planner-pill" style="border-color:rgba(56,189,248,0.5);" aria-describedby="gpxPrivacyNotice"'));

  assert.ok(res.p2pRevPriv.includes("Point A -&gt; B"));
  assert.ok(res.p2pRevPriv.includes("Point-to-point · furthest 42.0 km (SW)"));
  assert.ok(res.p2pRevPriv.includes("🔄 Reversed</strong>"));
  assert.ok(res.p2pRevPriv.includes('id="gpxReverseBtn" type="button" class="planner-pill active"'));
  assert.ok(!res.p2pRevPriv.includes('aria-describedby="gpxPrivacyNotice"'));
});

test("GPX-hoofdmodal (10h.1): fietstype, snelheidsmelding en tijdslotopties (incl. ontbrekende temp en buiten bereik)", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl, trCompass: (c) => c, escapeHtml };
    const depsEn = { tr: (_nl, en) => en, trCompass: (c) => c, escapeHtml };

    const slotOptions = [
      { idx: 4, selected: false, dayLbl: "ma 15", hm: "10:00", tempC: 18.4, windSpeedKmh: 12.6, windFromCompass: "ZW" },
      { idx: 75, selected: true, dayLbl: "do <18>", hm: "04:00", tempC: null, windSpeedKmh: null, windFromCompass: "" }
    ];

    const ctrlNoTsNl = renderGpxControlsHtml(
      { gpxBike: "gravel", avgSpeedKmh: null, speedKmh: 21, slotOptions, kmhUnit: "km/u" },
      depsNl
    );
    const ctrlWithTsEn = renderGpxControlsHtml(
      { gpxBike: "road", avgSpeedKmh: 27.4, speedKmh: 27.4, slotOptions, kmhUnit: "km/h" },
      depsEn
    );
    const ctrlMtbNl = renderGpxControlsHtml(
      { gpxBike: "mtb", avgSpeedKmh: null, speedKmh: 17, slotOptions: [], kmhUnit: "km/u" },
      depsNl
    );

    ({ ctrlNoTsNl, ctrlWithTsEn, ctrlMtbNl });
  `);

  assert.ok(res.ctrlNoTsNl.includes('class="planner-pill active" data-gbike="gravel"'));
  assert.ok(res.ctrlNoTsNl.includes("GPX bevat geen tijdsinformatie, ik ga uit van een gemiddelde snelheid van 21 km/u"));
  assert.ok(res.ctrlNoTsNl.includes('aria-label="Vertrektijd"'));
  assert.ok(res.ctrlNoTsNl.includes('<option value="4" >ma 15 10:00 (18°C, 13 km/u ZW)</option>'));
  assert.ok(res.ctrlNoTsNl.includes('<option value="75" selected>do &lt;18&gt; 04:00 (—, 0 km/u )</option>'));

  assert.ok(res.ctrlWithTsEn.includes('class="planner-pill active" data-gbike="road">🛣️ Road</button>'));
  assert.ok(!res.ctrlWithTsEn.includes("no timestamps"));
  assert.ok(res.ctrlWithTsEn.includes('aria-label="Departure time"'));
  assert.ok(res.ctrlWithTsEn.includes("13 km/h ZW"));

  assert.ok(res.ctrlMtbNl.includes('class="planner-pill active" data-gbike="mtb"'));
  assert.ok(res.ctrlMtbNl.includes("17 km/u"));
});

test("GPX-hoofdmodal (10h.1): renderGpxModal behoudt geselecteerd tijdslot buiten normale 60-slot/daglichtgrenzen", () => {
  const app = loadAppRuntime();
  const payload = makePayload();
  installPayload(app, payload);

  const res = app.run(`
    gpxData = buildGpxFromPoints([
      { lat: 50.934, lon: 4.372, ele: 40, ts: null, newSeg: true, segIdx: 0 },
      { lat: 51.02, lon: 4.372, ele: 45, ts: null, newSeg: false, segIdx: 0 }
    ], "Nachtrit", "nacht.gpx");
    ensureGpxSurface = () => {};
    ensureGpxMudProfile = () => {};

    // Kies een slot na index 60 in de vroege nacht (buiten hNum 7..19 en idx >= 60)
    const loc = appData.locations[selectedLoc];
    const lateNightIdx = loc.slots.findIndex((s, i) => i >= 65 && s.time.endsWith("T03:00"));
    gpxSlotIdx = lateNightIdx;
    gpxStartTime = loc.slots[lateNightIdx].time;
    renderGpxModal();
    const html = document.getElementById("gpxModalBody").innerHTML;
    ({ lateNightIdx, html });
  `);

  assert.ok(res.lateNightIdx >= 65, "Testslot moet buiten index 60 liggen");
  assert.ok(res.html.includes(`<option value="${res.lateNightIdx}" selected>`), "Geselecteerd tijdslot buiten selectiegrenzen moet behouden blijven");
  assert.ok(res.html.includes("03:00"), "Nachtslot moet zichtbaar zijn als geselecteerde optie");
});

test("GPX-hoofdmodal (10h.2): renderGpxRouteKpisHtml toont volledige, onvolledige en ontbrekende route-/weergegevens in NL en EN", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl, formatDurationHm, scoreColor, scoreLabel, escapeHtml };
    const depsEn = { tr: (_nl, en) => en, formatDurationHm, scoreColor, scoreLabel, escapeHtml };

    const fullNl = renderGpxRouteKpisHtml({
      gpxData: { totalDistKm: 52.4, isLoop: true, hasElev: true, smoothedElevGain: 480, minEle: 15, maxEle: 112, avgSpeedKmh: 24.5, movingHours: 2.14 },
      estHours: 2.14, kmhUnit: "km/u", hUnit: "u", offroadKpiHtml: "<div>OFF</div>",
      rideScore: 86, forecastIncomplete: false, winSlotsCount: 3, windowHours: 3,
      weatherIcon: "☀️", minTemp: 16.2, maxTemp: 19.8
    }, depsNl);

    const partialEn = renderGpxRouteKpisHtml({
      gpxData: { totalDistKm: 31.0, isLoop: false, hasElev: false, smoothedElevGain: 0, minEle: 0, maxEle: 0, avgSpeedKmh: null, movingHours: null },
      estHours: 1.5, kmhUnit: "km/h", hUnit: "h", offroadKpiHtml: "<div>OFF</div>",
      rideScore: null, forecastIncomplete: true, winSlotsCount: 1, windowHours: 2,
      weatherIcon: "☁️", minTemp: null, maxTemp: null
    }, depsEn);

    ({ fullNl, partialEn });
  `);

  assert.ok(res.fullNl.includes("52.4 km"));
  assert.ok(res.fullNl.includes("Lusroute"));
  assert.ok(res.fullNl.includes("+480 m"));
  assert.ok(res.fullNl.includes("15–112 m"));
  assert.ok(res.fullNl.includes("24.5 km/u"));
  assert.ok(res.fullNl.includes("86/100"));
  assert.ok(res.fullNl.includes("16.2–19.8°C"));

  assert.ok(res.partialEn.includes("One-way"));
  assert.ok(res.partialEn.includes("No elevation"));
  assert.ok(res.partialEn.includes("no timestamps"));
  assert.ok(res.partialEn.includes("Weather score (partial)"));
  assert.ok(res.partialEn.includes("⚠️ 1/2h fcst"));
});

test("GPX-hoofdmodal (10h.2): renderGpxDeparturesHtml & renderGpxDepartureAdviceHtml (0/1/2/3 opties, noodweer, Plan B, voorkeuren, aria)", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl, scoreColor, formatDurationHm, escapeHtml };
    const depsEn = { tr: (_nl, en) => en, scoreColor, formatDurationHm, escapeHtml };

    const emptyDeps = renderGpxDeparturesHtml({ gpxPrepared: [] }, depsNl);

    const mkCand = (idx, dayLbl, depHm, arrHm, routeSc, rainMm, rainComplete, bft, headPct, lightOk, hasThunder = false, hasFreezing = false) => ({
      idx, dayLbl, depHm, arrHm, routeSc, rainMm, rainComplete, bft, headPct, lightOk, hasThunder, hasFreezing
    });

    const oneOpt = [{
      c: mkCand(2, "ma 15", "10:00", "12:00", 88, 0, true, 2, 20, true),
      i: 0, tempTxt: "18°C", rainTxt: "0.0 mm", windTxt: "20% tegenwind", lightTxt: "Daglicht",
      isSel: true, tempAvg: 18, lightNum: 1
    }];
    const htmlOne = renderGpxDeparturesHtml({ gpxPrepared: oneOpt, adviceHtml: "" }, depsNl);

    const threeOpts = [
      {
        c: mkCand(2, "ma <15>", "10:00", "12:00", 90, 0, true, 2, 15, true, true, true),
        i: 0, tempTxt: "18–20°C", rainTxt: "0.0 mm", windTxt: "15% tegenwind", lightTxt: "Daglicht",
        isSel: false, tempAvg: 19, lightNum: 1
      },
      {
        c: mkCand(6, "di 16", "14:00", "16:00", 90, 0.4, false, 3, null, false, false, true),
        i: 1, tempTxt: "—", rainTxt: "0.4+ mm", windTxt: "wind onbekend", lightTxt: "Schemering (−10)",
        isSel: true, tempAvg: null, lightNum: 0
      },
      {
        c: mkCand(10, "wo 17", "09:00", "11:00", 72, 1.2, true, 4, 45, true, false, false),
        i: 2, tempTxt: "14°C", rainTxt: "1.2 mm", windTxt: "45% tegenwind", lightTxt: "Daglicht",
        isSel: false, tempAvg: 14, lightNum: 1
      }
    ];

    const adviceBetterNl = renderGpxDepartureAdviceHtml({
      top: threeOpts[0].c,
      ref: threeOpts[2].c,
      scDiff: 18,
      rainDiff: 1.2,
      headDiff: 30,
      betterDaylight: false,
      bftDiff: 2,
      planB: { startHm: "14:00", dryHours: 2, estHours: 3.0 },
      evalTop: { ok: false, insufficient: false, reasons: ["wind > 4 Bft", "<regen>"] }
    }, depsNl);

    const adviceEqualEn = renderGpxDepartureAdviceHtml({
      top: threeOpts[0].c,
      ref: threeOpts[1].c,
      scDiff: 0,
      rainDiff: null,
      headDiff: null,
      betterDaylight: true,
      bftDiff: 1,
      planB: null,
      evalTop: { ok: true, insufficient: false, reasons: [] }
    }, depsEn);

    const adviceInsuffNl = renderGpxDepartureAdviceHtml({
      top: threeOpts[0].c,
      ref: threeOpts[1].c,
      scDiff: 0,
      rainDiff: null,
      headDiff: null,
      betterDaylight: false,
      bftDiff: 0,
      planB: null,
      evalTop: { ok: false, insufficient: true, reasons: [] }
    }, depsNl);

    const htmlThreeNl = renderGpxDeparturesHtml({ gpxPrepared: threeOpts, adviceHtml: adviceBetterNl }, depsNl);

    ({ emptyDeps, htmlOne, htmlThreeNl, adviceBetterNl, adviceEqualEn, adviceInsuffNl });
  `);

  assert.equal(res.emptyDeps, "");

  // 1 optie: geen legenda, geen =/≠, wel aria-pressed="true" en ✓ Actief
  assert.ok(res.htmlOne.includes('class="planner-cmp-table cols-1"'));
  assert.ok(!res.htmlOne.includes("planner-cmp-legend"));
  assert.ok(!res.htmlOne.includes("planner-cmp-tag"));
  assert.ok(res.htmlOne.includes('data-gpx-dep-idx="2" aria-pressed="true"'));
  assert.ok(res.htmlOne.includes("✓ Actief"));

  // 3 opties: cols-3, legenda, noodweerprioriteit (onweer vóór ijzel op optie 1, ijzel op optie 2)
  assert.ok(res.htmlThreeNl.includes('class="planner-cmp-table cols-3"'));
  assert.ok(res.htmlThreeNl.includes("planner-cmp-legend"));
  assert.ok(res.htmlThreeNl.includes('data-gpx-dep-idx="2" aria-pressed="false"'));
  assert.ok(res.htmlThreeNl.includes('data-gpx-dep-idx="6" aria-pressed="true"'));
  assert.ok(res.htmlThreeNl.includes('aria-label="🏆 Beste optie ma &lt;15&gt; 10:00–12:00, Routescore: 90/100"'));
  assert.ok(res.htmlThreeNl.includes("⛈️ Onweer verwacht — niet veilig om te fietsen"));
  assert.ok(res.htmlThreeNl.includes("🧊 Aanvriezende regen/ijzel verwacht — gevaarlijk glad"));
  assert.ok(res.htmlThreeNl.includes('title="Neerslagvoorspelling onvolledig"'));

  // Advies, Plan B en persoonlijke voorkeuren
  assert.ok(res.adviceBetterNl.includes("+18 ptn gunstiger"));
  assert.ok(res.adviceBetterNl.includes("1.2 mm minder regen, 30% minder tegenwind, 2 Bft minder wind"));
  assert.ok(res.adviceBetterNl.includes("☂️ Plan B: het droge venster vanaf 14:00 is 2u"));
  assert.ok(res.adviceBetterNl.includes("Boven jouw grens: wind &gt; 4 Bft, &lt;regen&gt;"));

  assert.ok(res.adviceEqualEn.includes("is comparable to di 16 14:00: fully in daylight, 1 Bft calmer."));
  assert.ok(!res.adviceEqualEn.includes("Plan B:"));
  assert.ok(res.adviceEqualEn.includes("✓ Within your weather limits"));

  assert.ok(res.adviceInsuffNl.includes("Onvoldoende gegevens om je weergrenzen te beoordelen"));
});

test("GPX-hoofdmodal (10h.2): klik op vertrekoptie werkt gpxSlotIdx en gpxStartTime bij", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app, makePayload());
  const res = app.run(`
    gpxData = buildGpxFromPoints([
      { lat: 50.934, lon: 4.372, ele: 40, ts: null, newSeg: true, segIdx: 0 },
      { lat: 51.05, lon: 4.40, ele: 55, ts: null, newSeg: false, segIdx: 0 }
    ], "Klikroute", "klik.gpx");
    gpxBike = "road";
    gpxSlotIdx = 0;
    gpxStartTime = null;
    ensureGpxSurface = () => {};
    ensureGpxMudProfile = () => {};

    const bodyEl = document.getElementById("gpxModalBody");
    let depBtns = [];
    let lastHtml = null;
    bodyEl.querySelectorAll = (sel) => {
      if (sel !== "[data-gpx-dep-idx]") return [];
      if (bodyEl.innerHTML !== lastHtml) {
        lastHtml = bodyEl.innerHTML;
        depBtns = [];
        const re = /data-gpx-dep-idx="(\\d+)"/g;
        let m;
        while ((m = re.exec(bodyEl.innerHTML))) {
          const idxStr = m[1];
          const handlers = [];
          depBtns.push({
            dataset: { gpxDepIdx: idxStr },
            addEventListener(ev, fn) { if (ev === "click") handlers.push(fn); },
            click() { handlers.forEach(fn => fn()); }
          });
        }
      }
      return depBtns;
    };

    renderGpxModal();
    if (!depBtns.length) throw new Error("Geen vertrekoptieknoppen gevonden vóór klik");
    const targetBtn = depBtns.find(b => Number(b.dataset.gpxDepIdx) !== gpxSlotIdx) || depBtns[0];
    const targetIdx = Number(targetBtn.dataset.gpxDepIdx);
    targetBtn.click();

    ({ btnCount: depBtns.length, targetIdx, gpxSlotIdx, gpxStartTime });
  `);

  assert.ok(res.btnCount >= 1, "Minstens één vertrekoptieknop verwacht");
  assert.equal(res.gpxSlotIdx, res.targetIdx);
  assert.equal(res.gpxStartTime, loc.slots[res.targetIdx].time);
});

test("GPX-hoofdmodal (10h.3): renderGpxWindAnalysisHtml, verdelingsbalk, Beaufort-fallbacks, 0.5 km-grens en segmentrijen", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl, trCompass: (c) => c, getQuarterFeel: getGpxQuarterFeel, escapeHtml };
    const depsEn = { tr: (_nl, en) => en, trCompass: (c) => c, getQuarterFeel: getGpxQuarterFeel, escapeHtml };

    const quarters = [
      { startM: 0, endM: 5000, hasWind: true, windComp: "ZW", windBft: 3, windSpd: 18, tempC: 17.6, rainMmH: 0.09, icon: "☀️", head: 2100, cross: 1500, tail: 1400, gain: 45 },
      { startM: 5000, endM: 10200, hasWind: true, windComp: "W", windBft: 4, windSpd: 24, tempC: 16.0, rainMmH: 0.1, icon: "☁️", head: 3000, cross: 1200, tail: 1000, gain: 80 },
      { startM: 10200, endM: 15000, hasWind: true, windComp: "NW", windBft: 4, windSpd: 26, tempC: null, rainMmH: 0.5, icon: "☁️", head: 1000, cross: 1000, tail: 2800, gain: 20 },
      { startM: 15000, endM: 20000, hasWind: false, windComp: "", windBft: null, windSpd: null, tempC: null, rainMmH: null, icon: null, head: 0, cross: 0, tail: 0, gain: 10 }
    ];

    const wbUnder = { hasWindCoverage: true, headPct: 40, crossPct: 25, tailPct: 35, headKm: 6.1, crossKm: 3.7, tailKm: 5.2, headBft: null, crossBft: 4, tailBft: undefined, unknownKm: 0.49, quarters };
    const wbExact = { ...wbUnder, unknownKm: 0.5 };
    const wbNoCov = { hasWindCoverage: false, headPct: 0, crossPct: 0, tailPct: 0, headKm: 0, crossKm: 0, tailKm: 0, unknownKm: 20, quarters };

    const htmlUnderNl = renderGpxWindAnalysisHtml(
      { wb: wbUnder, avgWindComp: "ZW", avgWindSpd: 20.4, avgBft: 3, maxGusts: 36.6, gpxSegStepKm: 5, hasElev: true, defaultWeatherIcon: "⛅", kmhUnit: "km/u" },
      depsNl
    );
    const htmlExactEn = renderGpxWindAnalysisHtml(
      { wb: wbExact, avgWindComp: "SW", avgWindSpd: 20.4, avgBft: 3, maxGusts: 36.6, gpxSegStepKm: 10, hasElev: false, defaultWeatherIcon: "⛅", kmhUnit: "km/h" },
      depsEn
    );
    const htmlNoCovNl = renderGpxWindAnalysisHtml(
      { wb: wbNoCov, avgWindComp: "N", avgWindSpd: 0, avgBft: 0, maxGusts: 0, gpxSegStepKm: 20, hasElev: true, defaultWeatherIcon: "☁️", kmhUnit: "km/u" },
      depsNl
    );

    ({ htmlUnderNl, htmlExactEn, htmlNoCovNl });
  `);

  // Segmentlengteknoppen 5/10/20 km en actieve status
  assert.ok(res.htmlUnderNl.includes('class="planner-pill active" data-gpx-segstep="5"'));
  assert.ok(res.htmlExactEn.includes('class="planner-pill active" data-gpx-segstep="10"'));
  assert.ok(res.htmlNoCovNl.includes('class="planner-pill active" data-gpx-segstep="20"'));

  // Beaufort-fallbacks (headBft null -> avgBft 3, crossBft 4, tailBft undefined -> avgBft 3)
  assert.ok(res.htmlUnderNl.includes("40% · 3 Bft"));
  assert.ok(res.htmlUnderNl.includes("25% · 4 Bft"));
  assert.ok(res.htmlUnderNl.includes("35% · 3 Bft"));

  // unknownKm grens 0.5 km: < 0.5 verborgen, >= 0.5 getoond
  assert.ok(!res.htmlUnderNl.includes("Onbekend"));
  assert.ok(res.htmlExactEn.includes("⚪ Unknown: <strong>0.5 km</strong>"));

  // Neerslaggrenzen 0.1 en 0.5 mm/u + ontbrekende waarden + hasElev false
  assert.ok(res.htmlUnderNl.includes("☀️ 18°C</td>")); // 0.09 < 0.1 -> origineel icoon, geen mm
  assert.ok(res.htmlUnderNl.includes('🌦️ 16°C <span style="color:#38bdf8;">0.1 mm</span>'));
  assert.ok(res.htmlUnderNl.includes('🌧️ — <span style="color:#38bdf8;">0.5 mm</span>'));
  assert.ok(res.htmlUnderNl.includes('data-gpx-seg-idx="3"'));
  assert.ok(res.htmlUnderNl.includes('<td>+45 m</td>'));
  assert.ok(res.htmlExactEn.includes('<td>—</td>'));

  // Ontbrekende winddekking behoudt de volledige segmenttabel
  assert.ok(res.htmlNoCovNl.includes("❓ Geen windvoorspelling beschikbaar voor deze route"));
  assert.ok(!res.htmlNoCovNl.includes("gpx-wind-bar"));
  assert.ok(res.htmlNoCovNl.includes('<table class="gpx-table">'));
  assert.ok(res.htmlNoCovNl.includes('data-gpx-seg-idx="0"'));
});

test("GPX-hoofdmodal (10h.3): klik op segmentlengte en hover op segmentrij werken samen met hoogteprofiel en kaart", () => {
  const app = loadAppRuntime();
  installPayload(app, makePayload());

  const res = app.run(`
    gpxData = buildGpxFromPoints([
      { lat: 50.934, lon: 4.372, ele: 40, ts: null, newSeg: true, segIdx: 0 },
      { lat: 51.02, lon: 4.39, ele: 70, ts: null, newSeg: false, segIdx: 0 },
      { lat: 51.12, lon: 4.41, ele: 55, ts: null, newSeg: false, segIdx: 0 }
    ], "Windtest", "wind.gpx");
    gpxBike = "road";
    gpxSegStepKm = 10;
    gpxSlotIdx = 0;
    gpxStartTime = null;
    ensureGpxSurface = () => {};
    ensureGpxMudProfile = () => {};

    const bodyEl = document.getElementById("gpxModalBody");
    let stepBtns = [];
    let segRows = [];
    let lastHtml = null;
    const rebuild = () => {
      if (bodyEl.innerHTML === lastHtml) return;
      lastHtml = bodyEl.innerHTML;
      stepBtns = [];
      segRows = [];
      let m;
      const reStep = /data-gpx-segstep="(\\d+)"/g;
      while ((m = reStep.exec(bodyEl.innerHTML))) {
        const val = m[1];
        const handlers = {};
        stepBtns.push({
          dataset: { gpxSegstep: val },
          addEventListener(ev, fn) { (handlers[ev] ||= []).push(fn); },
          trigger(ev) { (handlers[ev] || []).forEach(fn => fn()); }
        });
      }
      const reRow = /data-gpx-seg-idx="(\\d+)"/g;
      while ((m = reRow.exec(bodyEl.innerHTML))) {
        const val = m[1];
        const handlers = {};
        segRows.push({
          dataset: { gpxSegIdx: val },
          addEventListener(ev, fn) { (handlers[ev] ||= []).push(fn); },
          trigger(ev) { (handlers[ev] || []).forEach(fn => fn()); }
        });
      }
    };
    bodyEl.querySelectorAll = (sel) => {
      rebuild();
      if (sel === "[data-gpx-segstep]") return stepBtns;
      if (sel === "tr[data-gpx-seg-idx]") return segRows;
      return [];
    };

    const mapAttrs = {};
    const mapDot = document.getElementById("gpxHoverMapDot");
    mapDot.setAttribute = (k, v) => { mapAttrs[k] = v; };
    const readout = document.getElementById("gpxElevReadout");
    readout.dataset.default = "standaard";
    requestAnimationFrame = (fn) => { fn(); return 1; };

    renderGpxModal();
    const rowsAt10 = segRows.length;

    // Hover op eerste segmentrij -> werkt hoogteprofiel-readout en kaartstip bij
    segRows[0].trigger("mouseenter");
    const hoverReadout = readout.innerHTML;
    const hoverTransform = mapAttrs.transform || "";
    segRows[0].trigger("mouseleave");
    const clearedReadout = readout.textContent;

    // Klik op 5 km segmentlengte -> herberekent meer segmentrijen
    stepBtns.find(b => b.dataset.gpxSegstep === "5").trigger("click");
    const stepAfterClick = gpxSegStepKm;
    const rowsAt5 = segRows.length;

    ({ rowsAt10, rowsAt5, stepAfterClick, hoverReadout, hoverTransform, clearedReadout });
  `);

  assert.equal(res.stepAfterClick, 5);
  assert.ok(res.rowsAt5 > res.rowsAt10, "5 km segmenten moeten meer rijen opleveren dan 10 km");
  assert.ok(res.hoverReadout.includes("km "), "Hover op segmentrij moet hoogteprofiel-readout bijwerken");
  assert.ok(res.hoverTransform.startsWith("translate("), "Hover op segmentrij moet kaartstip positioneren");
  assert.equal(res.clearedReadout, "standaard");
});

test("GPX-hoofdmodal (10h.4): renderGpxRouteAlertsHtml en renderGpxTimingGearHtml behouden prioriteit, volgorde, CSS-klassen en dubbele neerslagmelding", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl, escapeHtml };
    const depsEn = { tr: (_nl, en) => en, escapeHtml };

    // 1) Alle waarschuwingen samen: onweer wint van ijzel, beide onvolledig-neerslagmeldingen gelijktijdig, aaneengesloten zon, regen, afkoeling
    const allAlertsNl = renderGpxRouteAlertsHtml({
      hasThunder: true,
      hasFreezing: true,
      rainIncomplete: true,
      lowSun: { contiguousSpan: true, glareKm: 6.4, firstKm: 10, lastKm: 16, compass: "W" },
      rainEnRoute: { firstKm: 12, lastKm: 28, t0Hm: "10:30", t1Hm: "11:15", maxR: 1.4 },
      hasMissingSegmentRain: true,
      tempChange: { kind: "cool", tStart: 16.2, tEnd: 12.8 }
    }, depsNl);

    // 2) IJzel zonder onweer, verspreide zon, opwarming (EN)
    const iceWarmEn = renderGpxRouteAlertsHtml({
      hasThunder: false,
      hasFreezing: true,
      rainIncomplete: false,
      lowSun: { contiguousSpan: false, glareKm: 3.2, firstKm: 2, lastKm: 19, compass: "E" },
      rainEnRoute: null,
      hasMissingSegmentRain: false,
      tempChange: { kind: "warm", tStart: 8.1, tEnd: 12.6 }
    }, depsEn);

    // 3) Geen enkele waarschuwing -> lege string
    const noAlerts = renderGpxRouteAlertsHtml({
      hasThunder: false, hasFreezing: false, rainIncomplete: false,
      lowSun: null, rainEnRoute: null, hasMissingSegmentRain: false, tempChange: null
    }, depsNl);

    // 4) Volledige sectie met ontbrekende gevoelstemperatuur en escaping van lightMsg
    const sectionNl = renderGpxTimingGearHtml({
      lightChipCls: "warn",
      lightMsg: "🔦 Vertrek <vroeg> & donker",
      startHm: "06:00",
      endHmNet: "08:30",
      minFeel: null,
      routeAlerts: {
        hasThunder: false, hasFreezing: false, rainIncomplete: false,
        lowSun: null, rainEnRoute: null, hasMissingSegmentRain: false, tempChange: null
      },
      gearTips: ["🧥 Lange broek", "🔦 Voor- en achterlicht"]
    }, depsNl);

    ({ allAlertsNl, iceWarmEn, noAlerts, sectionNl });
  `);

  // Onweer wint van ijzel
  assert.ok(res.allAlertsNl.includes('<span class="gpx-chip bad">⛈️ Onweer verwacht — niet veilig om te fietsen</span>'));
  assert.ok(!res.allAlertsNl.includes("ijzel"));

  // Beide onvolledig-neerslagmeldingen kunnen gelijktijdig verschijnen, in vaste volgorde
  const idxThunder = res.allAlertsNl.indexOf("⛈️");
  const idxRainInc = res.allAlertsNl.indexOf("Neerslagvoorspelling onvolledig<");
  const idxSun = res.allAlertsNl.indexOf("Laagstaande zon tegen (~6.4 km, km 10–16, W)");
  const idxRainRoute = res.allAlertsNl.indexOf("Regen onderweg rond km 12–28 (10:30–11:15, tot 1.4 mm/u)");
  const idxSegInc = res.allAlertsNl.indexOf("Neerslagvoorspelling onvolledig voor deel van de route");
  const idxCool = res.allAlertsNl.indexOf("Koelt onderweg af: 16°C → 13°C");
  assert.ok(idxThunder >= 0 && idxThunder < idxRainInc && idxRainInc < idxSun && idxSun < idxRainRoute && idxRainRoute < idxSegInc && idxSegInc < idxCool);

  // IJzel, verspreide zon en opwarming (class ok)
  assert.ok(res.iceWarmEn.includes('<span class="gpx-chip bad">🧊 Freezing rain/ice expected — hazardous roads</span>'));
  assert.ok(res.iceWarmEn.includes("Low sun ahead (~3.2 km scattered, E)"));
  assert.ok(res.iceWarmEn.includes('<span class="gpx-chip ok">☀️ Warms up en route: 8°C → 13°C</span>'));

  // Geen alerts -> geen lege wrapper
  assert.equal(res.noAlerts, "");

  // Volledige sectie
  assert.ok(res.sectionNl.includes('<span class="gpx-chip warn">🔦 Vertrek &lt;vroeg&gt; &amp; donker</span>'));
  assert.ok(res.sectionNl.includes("🕒 06:00 → 08:30 (netto)"));
  assert.ok(res.sectionNl.includes("🌡️ Gevoel: —"));
  assert.ok(res.sectionNl.includes('<span class="gpx-chip">🧥 Lange broek</span><span class="gpx-chip">🔦 Voor- en achterlicht</span>'));
});

test("GPX-hoofdmodal (10h.5): kaart, hoogteprofiel, toestemming, ondergrondadvies, POI's, komende dagen (75-grens) en samenstelling", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl, formatRainMm, trCompass: (c) => c, scoreColor, escapeHtml };
    const depsEn = { tr: (_nl, en) => en, formatRainMm, trCompass: (c) => c, scoreColor, escapeHtml };

    const mapDark = renderGpxMapSectionHtml({ gpxMapStyle: "dark" }, depsNl);
    const mapOsm = renderGpxMapSectionHtml({ gpxMapStyle: "osm" }, depsEn);

    const elevWith = renderGpxElevationSectionHtml({
      elevSvgHtml: "<svg id=\\"gpxElevSvg\\"></svg>",
      histNote: "Vergeleken met <3> ritten",
      climbs: [{ km: 12.34, grad: 6.8, gain: 74.6 }]
    }, depsNl);
    const elevEmpty = renderGpxElevationSectionHtml({
      elevSvgHtml: "<p>geen</p>",
      histNote: "",
      climbs: []
    }, depsEn);

    const consentPub = renderGpxSurfaceConsentHtml({ isPrivateHost: false, gpxSurfaceEnabled: true }, depsNl);
    const consentPrivOff = renderGpxSurfaceConsentHtml({ isPrivateHost: true, gpxSurfaceEnabled: false }, depsNl);
    const consentPrivOn = renderGpxSurfaceConsentHtml({ isPrivateHost: true, gpxSurfaceEnabled: true }, depsEn);

    const surfMud = renderGpxSurfaceAdviceHtml({
      showMudProfile: true, mudSc: 42, mudLbl: "Modderig", mudColor: "#f59e0b",
      rain72hMm: 8.4, rainTotal: 0.2, soilCoverage: 0.8, hasMunis: true,
      loamPct: 60, sandyLoamPct: 30, sandPct: 10,
      mudRiskHtml: "<span>RISK</span>", mudProfileHtml: "<span>PROF</span>",
      loamWarn: "⚠️ Leem", tireTip: "Allround <40mm>"
    }, depsNl);
    const surfPaved = renderGpxSurfaceAdviceHtml({
      showMudProfile: false, isOffroad: true, isPavedRoute: true, surfOnroadPct: 95,
      gpxAutoRoadNote: false, rideScore: 84, asphaltLabel: "Droog", asphaltNote: "Goed asfalt",
      rainTotal: 0, gpxRainComplete: true, surfaceChipsHtml: "<span>CHIPS</span>"
    }, depsNl);

    const poisNone = renderGpxPoisSectionHtml({ midpointKm: null, poisInnerHtml: "" }, depsNl);
    const poisSome = renderGpxPoisSectionHtml({ midpointKm: 24.6, poisInnerHtml: "<div>CAFES</div>" }, depsEn);

    const daysHtml = renderGpxUpcomingDaysHtml({
      dayRows: [
        { d: { date: "2026-06-15", weather: { icon: "☀️" }, temp_min_c: 12, temp_max_c: 20, precip_sum_mm: 0, precip_complete: true, wind_bft: 2, depart_compass: "ZW", mud_score: 10 }, sc: 75, dayLbl: "ma 15", isBest: true },
        { d: { date: "2026-06-16", weather: { icon: "⛅" }, temp_min_c: 10, temp_max_c: 18, precip_sum_mm: 0.5, precip_complete: true, wind_bft: 3, depart_compass: "W", mud_score: 20 }, sc: 75, dayLbl: "di 16", isBest: true },
        { d: { date: "2026-06-17", weather: { icon: "🌧️" }, temp_min_c: null, temp_max_c: null, precip_sum_mm: 2.0, precip_complete: false, wind_bft: 4, depart_compass: "NW", mud_score: 40 }, sc: 74, dayLbl: "wo 17", isBest: false },
        { d: { date: "2026-06-18", weather: { icon: "☁️" }, temp_min_c: 11, temp_max_c: 17, precip_sum_mm: 0, precip_complete: true, wind_bft: 2, depart_compass: "N", mud_score: 15 }, sc: null, dayLbl: "do 18", isBest: false }
      ]
    }, depsNl);

    const composed = renderGpxModalHtml({
      toolbarHtml: "<T/>", privacyDetailsHtml: "<P/>", controlsHtml: "<C/>",
      autoLocNote: "Startpunt <ver>", kpisHtml: "<K/>", departuresHtml: "<D/>",
      mapSectionHtml: mapDark, elevationSectionHtml: elevWith,
      surfaceConsentHtml: consentPrivOn, surfaceBreakdownHtml: "<SB/>",
      surfaceAdviceHtml: surfMud, windAnalysisHtml: "<W/>",
      timingGearHtml: "<TG/>", poisSectionHtml: poisSome, upcomingDaysHtml: daysHtml
    }, depsNl);

    ({ mapDark, mapOsm, elevWith, elevEmpty, consentPub, consentPrivOff, consentPrivOn, surfMud, surfPaved, poisNone, poisSome, daysHtml, composed });
  `);

  assert.ok(res.mapDark.includes('id="gpxMapStyleBtn" type="button" class="gpx-map-toggle">🗺️ OSM</button>'));
  assert.ok(res.mapOsm.includes('id="gpxMapStyleBtn" type="button" class="gpx-map-toggle">🌙 Dark</button>'));
  assert.ok(res.mapDark.includes('id="gpxMapWrap"'));

  assert.ok(res.elevWith.includes("Vergeleken met &lt;3&gt; ritten"));
  assert.ok(res.elevWith.includes("km 12.3 (6.8%, +75 m)"));
  assert.ok(!res.elevEmpty.includes("Steepest climbs"));

  assert.equal(res.consentPub, "");
  assert.ok(res.consentPrivOff.includes('id="gpxSurfaceConsent" >'));
  assert.ok(res.consentPrivOn.includes('id="gpxSurfaceConsent" checked>'));

  assert.ok(res.surfMud.includes('id="gpxMudRiskBox" data-mud-score="42"'));
  assert.ok(res.surfMud.includes('id="gpxMudProfileBox"'));
  assert.ok(res.surfMud.includes("Allround &lt;40mm&gt;"));
  assert.ok(res.surfPaved.includes('id="gpxSurfaceChips"'));
  assert.ok(res.surfPaved.includes("95% verhard"));

  assert.equal(res.poisNone, "");
  assert.ok(res.poisSome.includes("~km 25"));
  assert.ok(res.poisSome.includes('id="gpxPoisBox"'));

  // Komende dagen: gelijke beste scores (2x ⭐), 75-grens (👍 vs 👎) en ontbrekende score (⚠️ + —)
  assert.equal((res.daysHtml.match(/ ⭐<\/td>/g) || []).length, 2, "Gelijke beste scores krijgen beide ⭐");
  assert.ok(res.daysHtml.includes('title="Goed tot uitstekend (≥ 75/100)">👍</td>'));
  assert.ok(res.daysHtml.includes('title="Minder ideaal (&lt; 75/100)">👎</td>'));
  assert.ok(res.daysHtml.includes('title="Geen passend daglicht-ritvenster voor deze route">⚠️</td>'));
  assert.ok(res.daysHtml.includes(">—</strong>"));

  // Samenstelling behoudt DOM-ID's en escapet autoLocNote
  assert.ok(res.composed.includes("Startpunt &lt;ver&gt;"));
  assert.ok(res.composed.includes('<div id="gpxSurfaceBreakdownBox"><SB/></div>'));
  assert.ok(res.composed.includes('<div class="gpx-bottom-grid">'));
});

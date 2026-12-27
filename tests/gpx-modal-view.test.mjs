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

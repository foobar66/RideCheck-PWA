// Tests voor de nowcast- en KMI-fetchers in engine.js en hun integratie in de payload:
// fetchKmiObservations, fetchLocationRadarNowcast (Buienradar -> Open-Meteo fallback),
// fetchOpenMeteoMinutely15 en Buienradar-intensiteitsconversie.
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine, hourly } from "./engine.mjs";

const ok = (data) => ({ ok: true, json: async () => data });
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// ---------------------------------------------------------------------------
// fetchKmiObservations
// ---------------------------------------------------------------------------

test("KMI-fetch: buiten België geen netwerkverzoek", async () => {
  let calls = 0;
  const e = loadEngine({ fetch: async () => (calls++, ok({})) });
  for (const [lat, lon] of [[48.85, 2.35], [52.37, 4.9], [40.7, -74]]) {
    assert.equal(await e.fetchKmiObservations(lat, lon), null);
  }
  assert.equal(calls, 0);
});

test("KMI-fetch: URL gebruikt Worker-proxy met 3 decimalen", async () => {
  let url;
  const data = { in_zone: true, station: "Ukkel", hours: [{ time: "2026-01-01T10:00", precip_mm: 0 }] };
  const e = loadEngine({ fetch: async (u) => ((url = u), ok(data)) });
  const out = await e.fetchKmiObservations(50.93456, 4.37234);
  assert.equal(url, "/api/kmi-obs?lat=50.935&lon=4.372");
  assert.equal(out.station, "Ukkel");
});

test("KMI-fetch: buiten zone, lege uren of fout geeft null", async () => {
  for (const fetch of [
    async () => ok({ in_zone: false, hours: [] }),
    async () => ok({ in_zone: true, hours: [] }),
    async () => ok({ in_zone: true }),
    async () => ok(null),
    async () => ({ ok: false, status: 502 }),
    async () => { throw new Error("offline"); },
  ]) {
    assert.equal(await loadEngine({ fetch }).fetchKmiObservations(50.9, 4.4), null);
  }
});

test("KMI-fetch: bewuste abort wordt niet ingeslikt", async () => {
  const c = new AbortController();
  c.abort();
  const e = loadEngine({ fetch: async () => ok({}) });
  await assert.rejects(e.fetchKmiObservations(50.9, 4.4, c.signal), (err) => err.name === "AbortError");
});

// ---------------------------------------------------------------------------
// fetchOpenMeteoMinutely15
// ---------------------------------------------------------------------------

test("minutely15: kwartierwaarden worden per uur opgeteld, ongeldige waarden genegeerd", async () => {
  let url;
  const e = loadEngine({
    fetch: async (u) => ((url = new URL(u)), ok({
      minutely_15: {
        time: ["2026-06-01T10:00", "2026-06-01T10:15", "2026-06-01T10:30", "2026-06-01T11:00", "kort", "2026-06-01T12:00"],
        precipitation: [0.1, 0.2, null, 0.5, 9, NaN],
      },
    })),
  });
  const m = await e.fetchOpenMeteoMinutely15(48.856789, 2.351234);
  assert.equal(url.searchParams.get("latitude"), "48.8568");
  assert.equal(url.searchParams.get("minutely_15"), "precipitation");
  assert.equal(m.size, 2);
  assert.ok(near(m.get("2026-06-01T10:00"), 0.1));
  assert.ok(near(m.get("2026-06-01T11:00"), 0.7));
});

test("minutely15: ontbrekende of lege reeksen en fouten geven null", async () => {
  for (const fetch of [
    async () => ok({}),
    async () => ok({ minutely_15: { time: [], precipitation: [] } }),
    async () => ok({ minutely_15: { time: "x", precipitation: [1] } }),
    async () => { throw new Error("offline"); },
  ]) {
    assert.equal(await loadEngine({ fetch }).fetchOpenMeteoMinutely15(48.8, 2.3), null);
  }
});

// ---------------------------------------------------------------------------
// Buienradar-conversie en radar-dispatch
// ---------------------------------------------------------------------------

test("buienradar: intensiteit 0 is droog, 77 is 0.1 mm/u, 141 is 10 mm/u", async () => {
  const e = loadEngine({ fetch: async () => ok({ lines: ["000|10:00", "077|11:00", "141|12:00"] }) });
  const m = await e.fetchBuienradarRadarNowcast(50.9, 4.3, { dateStr: "2026-06-01", hour: 10 });
  assert.equal(m.get("2026-06-01T10:00"), 0);
  assert.ok(near(m.get("2026-06-01T11:00"), 0.1 / 12));
  assert.ok(near(m.get("2026-06-01T12:00"), 10 / 12));
});

test("buienradar: net na middernacht horen late radarregels bij gisteren", async () => {
  const e = loadEngine({ fetch: async () => ok({ lines: ["109|23:00", "109|23:55", "109|00:05"] }) });
  const m = await e.fetchBuienradarRadarNowcast(50.9, 4.3, { dateStr: "2026-03-01", hour: 0 });
  assert.ok(m.has("2026-02-28T23:00"), "schrikkeljaarloze februari-overgang");
  assert.ok(m.has("2026-03-01T00:00"));
});

test("buienradar: ongeldige regels en lege lijst geven null", async () => {
  for (const lines of [[], ["geen-streep", "abc|10:00", "077|1"], undefined]) {
    const e = loadEngine({ fetch: async () => ok({ lines }) });
    assert.equal(await e.fetchBuienradarRadarNowcast(50.9, 4.3, { dateStr: "2026-06-01", hour: 10 }), null);
  }
});

test("radar-dispatch: binnen Benelux wordt Buienradar gebruikt zonder Open-Meteo-call", async () => {
  const urls = [];
  const e = loadEngine({ fetch: async (u) => (urls.push(u), ok({ lines: ["109|10:00"] })) });
  const m = await e.fetchLocationRadarNowcast(50.93, 4.37, { dateStr: "2026-06-01", hour: 10 });
  assert.ok(m.has("2026-06-01T10:00"));
  assert.equal(urls.length, 1);
  assert.match(urls[0], /^\/api\/buienradar\?lat=50\.93&lon=4\.37$/);
});

test("radar-dispatch: Buienradar leeg of stuk -> fallback op Open-Meteo 15-minuten", async () => {
  for (const brResponse of [() => ok({ lines: [] }), () => ({ ok: false, status: 500 })]) {
    const urls = [];
    const e = loadEngine({
      fetch: async (u) => {
        urls.push(u);
        if (u.startsWith("/api/buienradar")) return brResponse();
        return ok({ minutely_15: { time: ["2026-06-01T10:00"], precipitation: [0.4] } });
      },
    });
    const m = await e.fetchLocationRadarNowcast(50.93, 4.37, { dateStr: "2026-06-01", hour: 10 });
    assert.equal(urls.length, 2);
    assert.match(urls[1], /minutely_15=precipitation/);
    assert.ok(near(m.get("2026-06-01T10:00"), 0.4));
  }
});

test("radar-dispatch: buiten Benelux nooit de Buienradar-proxy aanroepen", async () => {
  const urls = [];
  const e = loadEngine({ fetch: async (u) => (urls.push(u), ok({ minutely_15: { time: ["2026-06-01T10:00"], precipitation: [0] } })) });
  await e.fetchLocationRadarNowcast(48.85, 2.35, { dateStr: "2026-06-01", hour: 10 });
  assert.equal(urls.length, 1);
  assert.ok(!urls[0].includes("/api/buienradar"));
});

// ---------------------------------------------------------------------------
// Step 7h.3b: UTC-bewuste radaraggregatie (Buienradar 5-min + Open-Meteo 15-min)
// ---------------------------------------------------------------------------

test("step 7h.3b: Buienradar UTC-aggregatie over normale dag, middernacht, zomertijd en wintertijd", async () => {
  const e = loadEngine();
  const mm109 = 1 / 12; // val=109 -> 1.0 mm/u -> 1/12 mm per 5-min blok
  const mm141 = 10 / 12; // val=141 -> 10.0 mm/u -> 10/12 mm per 5-min blok

  // 1. Normale dag: 14:00 -> 14:00, 14:05 + 14:45 -> 15:00
  const mNorm = e.aggregateBuienradarLines(
    ["109|14:00", "109|14:05", "109|14:45"],
    e.getNowPartsForTimeZone("Europe/Brussels", new Date("2026-06-15T12:00:00Z")),
    "Europe/Brussels"
  );
  assert.ok(near(mNorm._byUtc.get(Date.parse("2026-06-15T12:00:00Z")), mm109), "14:00 -> 14:00");
  assert.ok(near(mNorm._byUtc.get(Date.parse("2026-06-15T13:00:00Z")), 2 * mm109), "14:05 + 14:45 -> 15:00");
  assert.ok(near(mNorm.get("2026-06-15T14:00"), mm109));
  assert.ok(near(mNorm.get("2026-06-15T15:00"), 2 * mm109));

  // 2. Middernacht: 23:55 -> 00:00 volgende dag
  const mMid = e.aggregateBuienradarLines(
    ["109|23:55"],
    e.getNowPartsForTimeZone("Europe/Brussels", new Date("2026-06-15T21:50:00Z")),
    "Europe/Brussels"
  );
  assert.ok(near(mMid._byUtc.get(Date.parse("2026-06-15T22:00:00Z")), mm109), "23:55 -> 00:00 volgende dag");
  assert.ok(near(mMid.get("2026-06-16T00:00"), mm109));

  // 3. Zomertijd (2026-03-29): 01:55 -> 03:00 zomeruur (01:00Z), géén niet-bestaand 02:00-slot!
  const mSpr = e.aggregateBuienradarLines(
    ["109|01:50", "109|01:55", "109|03:00", "109|03:05"],
    e.getNowPartsForTimeZone("Europe/Brussels", new Date("2026-03-29T00:50:00Z")),
    "Europe/Brussels"
  );
  assert.equal(mSpr.has("2026-03-29T02:00"), false, "geen niet-bestaand 02:00-slot bij zomertijd");
  assert.ok(near(mSpr._byUtc.get(Date.parse("2026-03-29T01:00:00Z")), 3 * mm109), "01:50+01:55+03:00 -> 03:00 zomeruur");
  assert.ok(near(mSpr._byUtc.get(Date.parse("2026-03-29T02:00:00Z")), mm109), "03:05 -> 04:00 zomeruur");
  assert.ok(near(mSpr.get("2026-03-29T03:00"), 3 * mm109));
  assert.ok(near(mSpr.get("2026-03-29T04:00"), mm109));

  // 4. Wintertijd (2026-10-25): 01:55 -> 02:00 zomer (00:00Z), 02:05 zomer -> 02:00 winter (01:00Z), 02:05 winter -> 03:00 winter (02:00Z)
  //    Volledige 2u-reeks (01:55 t.e.m. 03:00) zonder dubbeltelling en met exact behoud van totaalregen
  const fallLines = ["109|01:55", "109|02:00"]; // -> 02:00 zomer (00:00Z): 2 * mm109
  for (let m = 5; m <= 55; m += 5) fallLines.push(`141|02:${String(m).padStart(2, "0")}`); // 11 * mm141 -> 02:00 winter (01:00Z)
  fallLines.push("141|02:00"); // 12e blok -> 02:00 winter (01:00Z): totaal 12 * mm141 = 10.0 mm
  fallLines.push("109|02:05"); // -> 03:00 winter (02:00Z): 1 * mm109
  const mFall = e.aggregateBuienradarLines(
    fallLines,
    e.getNowPartsForTimeZone("Europe/Brussels", new Date("2026-10-24T23:55:00Z")),
    "Europe/Brussels"
  );
  const sumSummer02 = mFall._byUtc.get(Date.parse("2026-10-25T00:00:00Z"));
  const sumWinter02 = mFall._byUtc.get(Date.parse("2026-10-25T01:00:00Z"));
  const sumWinter03 = mFall._byUtc.get(Date.parse("2026-10-25T02:00:00Z"));
  assert.ok(near(sumSummer02, 2 * mm109), "01:55 + 02:00 zomer -> 02:00 zomer (00:00Z)");
  assert.ok(near(sumWinter02, 12 * mm141), "02:05..02:55 zomer + 02:00 winter -> 02:00 winter (01:00Z) = 10.0 mm");
  assert.ok(near(sumWinter03, mm109), "02:05 winter -> 03:00 winter (02:00Z)");
  const totalOut = [...mFall._byUtc.values()].reduce((a, b) => a + b, 0);
  const totalIn = 3 * mm109 + 12 * mm141;
  assert.ok(near(totalOut, totalIn), "totale radarneerslag exact behouden zonder dubbeltelling");

  // 5. Enkelvoudige 02:05-meting disambigueert via actueel UTC-tijdstip (zomer vs winter)
  const mSingleSum = e.aggregateBuienradarLines(
    ["141|02:05"],
    e.getNowPartsForTimeZone("Europe/Brussels", new Date("2026-10-25T00:05:00Z")),
    "Europe/Brussels"
  );
  assert.ok(near(mSingleSum._byUtc.get(Date.parse("2026-10-25T01:00:00Z")), mm141), "02:05 zomer -> 02:00 winter (01:00Z)");
  assert.equal(mSingleSum._byUtc.has(Date.parse("2026-10-25T02:00:00Z")), false);

  const mSingleWin = e.aggregateBuienradarLines(
    ["141|02:05"],
    e.getNowPartsForTimeZone("Europe/Brussels", new Date("2026-10-25T01:05:00Z")),
    "Europe/Brussels"
  );
  assert.ok(near(mSingleWin._byUtc.get(Date.parse("2026-10-25T02:00:00Z")), mm141), "02:05 winter -> 03:00 winter (02:00Z)");
  assert.equal(mSingleWin._byUtc.has(Date.parse("2026-10-25T01:00:00Z")), false);
});

test("step 7h.3b: Open-Meteo minutely_15 UTC-aggregatie incl. wintertijd-override, historische grens en Asia/Kolkata (+05:30)", async () => {
  const e = loadEngine();

  // 1. Zomertijd Brussel: 01:45 -> 03:00 zomeruur (01:00Z), géén 02:00
  const mSpr = e.aggregateMinutely15Radar({
    timezone: "Europe/Brussels",
    minutely_15: {
      time: ["2026-03-29T01:45", "2026-03-29T03:00", "2026-03-29T03:15"],
      precipitation: [0.4, 0.6, 0.2],
    },
  });
  assert.equal(mSpr.has("2026-03-29T02:00"), false);
  assert.ok(near(mSpr._byUtc.get(Date.parse("2026-03-29T01:00:00Z")), 1.0));
  assert.ok(near(mSpr._byUtc.get(Date.parse("2026-03-29T02:00:00Z")), 0.2));

  // 2. Wintertijd Brussel: radaroverride landt uitsluitend op het bedoelde 02:00-slot en raakt verleden niet
  const mFall = e.aggregateMinutely15Radar({
    timezone: "Europe/Brussels",
    minutely_15: {
      time: ["2026-10-25T01:45", "2026-10-25T02:00", "2026-10-25T02:15", "2026-10-25T02:00", "2026-10-25T02:15"],
      precipitation: [0.2, 0.1, 1.5, 0.5, 0.3],
    },
  });
  assert.ok(near(mFall._byUtc.get(Date.parse("2026-10-25T00:00:00Z")), 0.3), "01:45 + 02:00 zomer -> 02:00 zomer (00:00Z)");
  assert.ok(near(mFall._byUtc.get(Date.parse("2026-10-25T01:00:00Z")), 2.0), "02:15 zomer + 02:00 winter -> 02:00 winter (01:00Z)");
  assert.ok(near(mFall._byUtc.get(Date.parse("2026-10-25T02:00:00Z")), 0.3), "02:15 winter -> 03:00 winter (02:00Z)");

  const fallTimes = ["2026-10-25T01:00", "2026-10-25T02:00", "2026-10-25T02:00", "2026-10-25T03:00"];
  const rawFall = { hourly: { time: fallTimes, precipitation: [0, 0, 0, 0], weather_code: [2, 2, 2, 2] } };
  // Vanaf 01:00: beide 02:00-slots krijgen enkel hun eigen radaroverride (0.3 vs 2.0)
  const cAll = e.applyMultiModelConsensus(rawFall, null, "2026-10-25T01:00", mFall, [], "Europe/Brussels", Date.parse("2026-10-24T23:15:00Z"));
  assert.deepEqual(JSON.parse(JSON.stringify(cAll.forecastPrecip)), [0, 0.3, 2.0, 0.3]);
  assert.equal(cAll.modelsByIdx[1].radar, 0.3);
  assert.equal(cAll.modelsByIdx[2].radar, 2.0);
  // Tijdens winter-02:00 (01:30Z): verleden zomer-02:00 (basis 4.2 mm) wordt NIET overschreven door radar!
  const rawHist = { hourly: { time: fallTimes, precipitation: [0, 4.2, 0, 0], weather_code: [2, 2, 2, 2] } };
  const cHist = e.applyMultiModelConsensus(rawHist, null, "2026-10-25T02:00", mFall, [], "Europe/Brussels", Date.parse("2026-10-25T01:30:00Z"));
  assert.deepEqual(JSON.parse(JSON.stringify(cHist.forecastPrecip)), [0, 4.2, 2.0, 0.3]);
  assert.equal(cHist.modelsByIdx[1], null);
  assert.equal(cHist.modelsByIdx[2].radar, 2.0);

  // 3. Internationale halfuur-tijdzone: Asia/Kolkata (UTC+05:30)
  //    14:00 IST = 08:30Z, 15:00 IST = 09:30Z, 00:00 IST (volgende dag) = 18:30Z
  const mInd = e.aggregateMinutely15Radar({
    timezone: "Asia/Kolkata",
    minutely_15: {
      time: ["2026-06-15T14:00", "2026-06-15T14:15", "2026-06-15T14:45", "2026-06-15T23:45"],
      precipitation: [0.3, 0.5, 0.7, 0.9],
    },
  });
  assert.ok(near(mInd._byUtc.get(Date.parse("2026-06-15T08:30:00Z")), 0.3), "Kolkata 14:00 -> 08:30Z");
  assert.ok(near(mInd._byUtc.get(Date.parse("2026-06-15T09:30:00Z")), 1.2), "Kolkata 14:15+14:45 -> 15:00 IST (09:30Z)");
  assert.ok(near(mInd._byUtc.get(Date.parse("2026-06-15T18:30:00Z")), 0.9), "Kolkata 23:45 -> 00:00 volgende dag (18:30Z)");
  assert.ok(near(mInd.get("2026-06-15T14:00"), 0.3));
  assert.ok(near(mInd.get("2026-06-15T15:00"), 1.2));
  assert.ok(near(mInd.get("2026-06-16T00:00"), 0.9));

  // Koppeling met uurlijkse Asia/Kolkata-slots in applyMultiModelConsensus
  const indRaw = {
    hourly: {
      time: ["2026-06-15T14:00", "2026-06-15T15:00", "2026-06-16T00:00"],
      precipitation: [0, 0, 0],
      weather_code: [2, 2, 2],
    },
  };
  const cInd = e.applyMultiModelConsensus(indRaw, null, "2026-06-15T14:00", mInd, [], "Asia/Kolkata", Date.parse("2026-06-15T08:30:00Z"));
  assert.deepEqual(JSON.parse(JSON.stringify(cInd.forecastPrecip)), [0.3, 1.2, 0.9]);
  assert.equal(cInd.modelsByIdx[1].radar, 1.2);

  // 4. Geïsoleerde 02:15-meting tijdens wintertijd disambigueert via UTC-ankerpunt (00:15Z vs 01:15Z)
  const single0215 = { timezone: "Europe/Brussels", minutely_15: { time: ["2026-10-25T02:15"], precipitation: [0.8] } };
  const mIsoSummer = e.aggregateMinutely15Radar(single0215, "Europe/Brussels", Date.parse("2026-10-25T00:15:00Z"));
  assert.ok(near(mIsoSummer._byUtc.get(Date.parse("2026-10-25T01:00:00Z")), 0.8), "geïsoleerde 02:15 om 00:15Z -> 02:00 winter (01:00Z)");
  assert.equal(mIsoSummer._byUtc.has(Date.parse("2026-10-25T02:00:00Z")), false);

  const mIsoWinter = e.aggregateMinutely15Radar(single0215, "Europe/Brussels", Date.parse("2026-10-25T01:15:00Z"));
  assert.ok(near(mIsoWinter._byUtc.get(Date.parse("2026-10-25T02:00:00Z")), 0.8), "geïsoleerde 02:15 om 01:15Z -> 03:00 winter (02:00Z)");
  assert.equal(mIsoWinter._byUtc.has(Date.parse("2026-10-25T01:00:00Z")), false);
});

// ---------------------------------------------------------------------------
// Integratie: KMI-observaties in de volledige payload
// ---------------------------------------------------------------------------

function forecast() {
  const start = Date.parse("2026-05-25T00:00:00Z");
  const length = 312;
  const time = Array.from({ length }, (_, i) => new Date(start + i * 3600000).toISOString().slice(0, 16));
  const h = hourly(length);
  Object.assign(h, {
    time,
    apparent_temperature: Array(length).fill(15),
    relative_humidity_2m: Array(length).fill(60),
    weather_code: Array(length).fill(0),
    shortwave_radiation: Array(length).fill(300),
    visibility: Array(length).fill(10000),
  });
  const days = Array.from({ length: 6 }, (_, i) => `2026-06-0${i + 1}`);
  return {
    timezone: "Europe/Brussels",
    hourly: h,
    daily: { time: days, sunrise: days.map((d) => d + "T06:00"), sunset: days.map((d) => d + "T20:00"),
      temperature_2m_min: Array(6).fill(10), temperature_2m_max: Array(6).fill(20) },
  };
}

function payloadEngine(raw, kmi) {
  const instant = Date.parse("2026-06-01T08:00:00Z"); // 10:00 in Brussel
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [instant])); }
    static now() { return instant; }
  }
  return loadEngine({
    Date: FixedDate,
    fetch: async (url) => {
      if (url.startsWith("/api/kmi-obs")) return ok(kmi);
      const u = new URL(url, "https://ridecheck.test");
      if (u.hostname === "api.open-meteo.com" && u.pathname === "/v1/forecast" && !u.searchParams.has("models") && u.searchParams.has("hourly")) return ok(raw);
      throw new Error("Optionele bron niet beschikbaar");
    },
  });
}

test("payload: KMI-regen en -vochtigheid worden ingemengd en als metadata teruggegeven", async () => {
  const kmi = {
    in_zone: true, station: "Ukkel", code: 6447, distance_km: 15.2,
    hours: [
      { time: "2026-06-01T10:00", precip_mm: 1.2, temp_c: 14.1, humidity_pct: 97, soil_temp_5cm_c: 12 },
      { time: "2026-06-01T09:00", precip_mm: 2.5, temp_c: 14.5, humidity_pct: 95 },
      { time: "2026-06-01T08:00", precip_mm: 0, temp_c: 15, humidity_pct: 90 },
    ],
  };
  const dry = await payloadEngine(forecast(), { in_zone: false, hours: [] }).buildRideCheckPayload(50.934, 4.372, "Grimbergen");
  const wet = await payloadEngine(forecast(), kmi).buildRideCheckPayload(50.934, 4.372, "Grimbergen");
  const l = wet.locations.grimbergen;
  assert.equal(dry.locations.grimbergen.kmi_obs, null);
  assert.equal(l.kmi_obs.station, "Ukkel");
  assert.equal(l.kmi_obs.code, 6447);
  assert.equal(l.kmi_obs.distance_km, 15.2);
  assert.equal(l.kmi_obs.precip_1h_mm, 1.2);
  assert.equal(l.kmi_obs.precip_24h_mm, 3.7);
  assert.equal(l.kmi_obs.applied_hours, 2);
  assert.equal(l.current.precip_mm, 1.2);
  assert.equal(l.current.humidity_pct, 97);
  assert.ok(l.current.mud.score > dry.locations.grimbergen.current.mud.score, "waargenomen regen verhoogt de modderscore");
});

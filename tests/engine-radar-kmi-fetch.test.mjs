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

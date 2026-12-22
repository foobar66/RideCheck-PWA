import test from "node:test";
import assert from "node:assert/strict";
import { geocodeLocations, buildRideCheckPayload } from "../public/engine.js";

const reply = (body, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body });
const pad = (n) => String(n).padStart(2, "0");

/** Open-Meteo-achtige data: 7 dagen terug en 6 vooruit, rond 15 juni 2026. */
function forecast({ rain = 0 } = {}) {
  const time = [];
  const days = [];
  for (let d = 8; d <= 20; d++) {
    days.push(`2026-06-${pad(d)}`);
    for (let h = 0; h < 24; h++) time.push(`2026-06-${pad(d)}T${pad(h)}:00`);
  }
  const fill = (v) => time.map(() => v);
  return {
    timezone: "Europe/Brussels",
    hourly: {
      time,
      temperature_2m: fill(18), apparent_temperature: fill(18), relative_humidity_2m: fill(55),
      precipitation: fill(rain), weather_code: fill(rain ? 61 : 1), wind_speed_10m: fill(10),
      wind_direction_10m: fill(225), wind_gusts_10m: fill(20), uv_index: fill(3),
      shortwave_radiation: fill(300), visibility: fill(20000), et0_fao_evapotranspiration: fill(0.1),
      soil_moisture_0_to_1cm: fill(0.2), soil_moisture_1_to_3cm: fill(0.2), soil_moisture_3_to_9cm: fill(0.2),
    },
    daily: {
      time: days,
      sunrise: days.map((d) => `${d}T05:30`),
      sunset: days.map((d) => `${d}T21:55`),
      temperature_2m_min: days.map(() => 12),
      temperature_2m_max: days.map(() => 22),
      wind_speed_10m_max: days.map(() => 15),
    },
  };
}

/** Alleen de hoofdvoorspelling slaagt; alle optionele bronnen falen. */
function mockWeather(t, data) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-06-15T10:00:00Z") });
  return t.mock.method(globalThis, "fetch", async (url) => {
    const u = String(url);
    return u.includes("soil_moisture") ? reply(data) : reply({}, false);
  });
}

test("geocode: te korte zoekterm doet geen request", async (t) => {
  const f = t.mock.method(globalThis, "fetch", async () => reply({}));
  assert.deepEqual(await geocodeLocations(" a "), []);
  assert.equal(f.mock.callCount(), 0);
});

test("geocode: taal-fallback, filtering en afronding", async (t) => {
  const f = t.mock.method(globalThis, "fetch", async () => reply({ results: [
    { name: "Meise", latitude: 50.938123, longitude: 4.327987 },
    { name: "Kapot", latitude: "x", longitude: 4 },
    { latitude: 1, longitude: 1 },
  ] }));
  const out = await geocodeLocations("Meise", "xx");
  assert.deepEqual(out, [{ name: "Meise", admin1: "", country: "", country_code: "", lat: 50.9381, lon: 4.328 }]);
  assert.equal(new URL(f.mock.calls[0].arguments[0]).searchParams.get("language"), "en");
});

test("geocode: HTTP-fout wordt doorgegeven", async (t) => {
  t.mock.method(globalThis, "fetch", async () => reply({}, false));
  await assert.rejects(geocodeLocations("Gent"), /HTTP 500/);
});

test("payload: werkt ook als alle optionele bronnen falen", async (t) => {
  mockWeather(t, forecast());
  const p = await buildRideCheckPayload(50.934, 4.372);
  const loc = p.locations.grimbergen;
  assert.equal(p.default_location, "grimbergen");
  assert.equal(loc.current.time, "2026-06-15T12:00");
  assert.equal(loc.slots.length, 121);
  assert.equal(loc.daily_forecast.length, 6);
  assert.equal(loc.rain_history_48h.length, 8);
  assert.equal(loc.kmi_obs, null);
  assert.equal(loc.current.air_quality, null);
  assert.equal(loc.current.precip_models, null);
});

test("payload: alle scores liggen tussen 0 en 100", async (t) => {
  mockWeather(t, forecast({ rain: 1 }));
  const loc = (await buildRideCheckPayload(50.85, 4.35, "Brussel")).locations.brussel;
  for (const s of loc.slots) {
    assert.equal(s.offroad_scores.length, 8);
    for (const v of [s.ride_score, ...s.offroad_scores, ...s.onroad_scores]) {
      if (v !== null) assert.ok(v >= 0 && v <= 100, `${s.time}: ${v}`);
    }
  }
});

test("payload: ritvenster voorbij de laatste slot is null", async (t) => {
  mockWeather(t, forecast());
  const loc = (await buildRideCheckPayload(50.85, 4.35, "Brussel")).locations.brussel;
  const last = loc.slots.at(-1);
  assert.notEqual(last.offroad_scores[0], null);
  assert.equal(last.offroad_scores[1], null);
  assert.equal(last.onroad_scores[7], null);
});

test("payload: ontbrekende neerslag blijft null en kost punten", async (t) => {
  const data = forecast();
  data.hourly.precipitation[data.hourly.time.indexOf("2026-06-15T12:00")] = null;
  mockWeather(t, data);
  const loc = (await buildRideCheckPayload(50.85, 4.35, "Brussel")).locations.brussel;
  assert.equal(loc.current.precip_mm, null);
  assert.equal(loc.current.ride_score, loc.slots[1].ride_score - 15);
});

test("payload: fout in de hoofdvoorspelling wordt doorgegeven", async (t) => {
  t.mock.method(globalThis, "fetch", async () => reply({}, false));
  await assert.rejects(buildRideCheckPayload(50.85, 4.35), /HTTP 500/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./engine.mjs";

const e = loadEngine();

test("geografische bronzones: Europese consensus, Benelux-radar en KMI hebben eigen grenzen", () => {
  assert.equal(e.inEuropeConsensusZone(50.9, 4.4), true);
  assert.equal(e.inEuropeConsensusZone(34, -15), true);
  assert.equal(e.inEuropeConsensusZone(33.99, 4.4), false);
  assert.equal(e.inEuropeConsensusZone(50.9, 35.01), false);

  assert.equal(e.inBeneluxRadarZone(50.9, 4.4), true);
  assert.equal(e.inBeneluxRadarZone(49.4, 2.5), true);
  assert.equal(e.inBeneluxRadarZone(49.39, 4.4), false);
  assert.equal(e.inBeneluxRadarZone(50.9, 7.31), false);

  assert.equal(e.inBelgiumKmiZone(50.9, 4.4), true);
  assert.equal(e.inBelgiumKmiZone(49.45, 2.5), true);
  assert.equal(e.inBelgiumKmiZone(49.44, 4.4), false);
  assert.equal(e.inBelgiumKmiZone(50.9, 6.46), false);
});

test("consensusmodelkeuze: Europese locaties krijgen Europese modellen, daarbuiten globale", () => {
  const europe = e.getConsensusModelsForLocation(50.9, 4.4);
  const global = e.getConsensusModelsForLocation(40.7, -74.0);
  assert.ok(Array.isArray(europe) && europe.length > 0);
  assert.ok(Array.isArray(global) && global.length > 0);
  assert.notDeepEqual(europe, global);
  assert.deepEqual(e.getConsensusModelsForLocation(34, -15), europe);
});

test("numerieke helpers: veilige fallback, afronding en vectorgrenzen", () => {
  assert.equal(e.safeFloat("12.5", -1), 12.5);
  assert.equal(e.safeFloat(null, -1), -1);
  assert.equal(e.safeFloat("", -1), -1);
  assert.equal(e.safeFloat("not-a-number", 7), 7);
  assert.equal(e.safeFloat(Infinity, 7), 7);
  assert.equal(e.roundDec(1.236, 2), 1.24);
  assert.equal(e.roundInt(2.5), 3);

  const values = [10, null, 30];
  assert.equal(e.vecRefSafe(values, 0), 10);
  assert.equal(e.vecRefSafe(values, 1), null);
  assert.equal(e.vecRefSafe(values, 3), null);
  assert.equal(e.vecRefSafe(null, 0), null);
});

test("statistische helpers: mediaan sorteert kopie en som negeert ongeldige waarden", () => {
  const values = [9, 1, 5, 3];
  assert.equal(e.medianFloat(values), 4);
  assert.deepEqual(values, [9, 1, 5, 3]);
  assert.equal(e.medianFloat([7, 2, 4]), 4);
  assert.equal(e.medianFloat([]), 0);
  assert.equal(e.sumRange([1, null, "2", "x", 5], 0, 5), 8);
  assert.equal(e.sumRange([1, 2, 3], -2, 2), 3);
  assert.equal(e.sumRange([1, 2, 3], 2, 8), 3);
  assert.equal(e.sumRange(null, 0, 3), 0);
});

test("tijdhelpers: HH:MM parsing en locatienamen worden stabiel verwerkt", () => {
  assert.equal(e.hmStrToMins("06:30"), 390);
  assert.equal(e.hmStrToMins("21:05"), 1265);
  assert.equal(e.hmStrToMins("x"), null);
  assert.equal(e.hmStrToMins(null), null);
  assert.equal(e.hmStrToMins("ab:cd"), null);

  assert.equal(e.slugifyLocId("  Groot-Bijgaarden  ", 50.87, 4.27), "groot-bijgaarden");
  assert.equal(e.slugifyLocId("Écaussinnes / België", 50.57, 4.16), "ecaussinnes--belgie");
  assert.equal(e.slugifyLocId("", 50.876, 4.271), "loc-50.88-4.27");
});

test("afstand: haversine is nul voor hetzelfde punt en symmetrisch", () => {
  assert.equal(e.geoDistKm(50.9, 4.4, 50.9, 4.4), 0);
  const a = e.geoDistKm(50.85, 4.35, 51.05, 3.72);
  const b = e.geoDistKm(51.05, 3.72, 50.85, 4.35);
  assert.ok(a > 45 && a < 55, `onverwachte afstand: ${a}`);
  assert.ok(Math.abs(a - b) < 1e-9);
});

test("modelonzekerheid: hoogste natte-modelaantal in lokaal venster bepaalt straf", () => {
  const times = ["10:00", "11:00", "12:00", "13:00", "14:00"];
  const map = new Map([
    [times[0], { knmi: 0.3 }],
    [times[1], { knmi: 0.3, icon: 0.4 }],
    [times[2], { knmi: 0.1, icon: 0.1, ecmwf: 0.2 }],
    [times[3], { knmi: 0.1 }],
  ]);
  assert.equal(e.computeModelUncertaintyPenalty(map, times, 2, 0), 14);
  assert.equal(e.computeModelUncertaintyPenalty(map, times, 2, 1), 0);
  assert.equal(e.computeModelUncertaintyPenalty(new Map([[times[2], { knmi: 0.3 }]]), times, 2, 0), 8);
  assert.equal(e.computeModelUncertaintyPenalty(null, times, 2, 0), 0);
});

test("dagweer: lege of ontbrekende codes vallen terug; regen wordt alleen bij voldoende dagregen dominant", () => {
  assert.equal(e.pickDaytimeWeather({ hourly: {} }, []).code, 2);
  assert.equal(e.pickDaytimeWeather({ precipitation: [0, 0], weather_code: [null, null] }, [0, 1]).code, 2);

  const dry = e.pickDaytimeWeather(
    { precipitation: [0, 0.1, 0], weather_code: [61, 2, 1] }, [0, 1, 2]
  );
  assert.equal(dry.code, 1);

  const rainy = e.pickDaytimeWeather(
    { precipitation: [0.6, 0.6, 0.6], weather_code: [61, 63, 61] }, [0, 1, 2]
  );
  assert.equal(rainy.code, 61);
});

test("minutely-15: kwartierwaarden worden per uur opgeteld en ongeldige staart genegeerd", async () => {
  let requested;
  const eng = loadEngine({
    fetch: async (url) => {
      requested = new URL(url);
      return {
        ok: true,
        json: async () => ({
          minutely_15: {
            time: [
              "2026-06-01T10:00", "2026-06-01T10:15", "2026-06-01T10:30",
              "2026-06-01T10:45", "2026-06-01T11:00", "invalid"
            ],
            precipitation: [0.1, 0.2, 0.3, 0.4, 0.5, 9]
          }
        })
      };
    },
  });
  const result = await eng.fetchOpenMeteoMinutely15(50.93456, 4.37234);
  assert.equal(Object.prototype.toString.call(result), "[object Map]");
  assert.ok(Math.abs(result.get("2026-06-01T10:00") - 0.1) < 1e-9);
  assert.ok(Math.abs(result.get("2026-06-01T11:00") - 1.4) < 1e-9);
  assert.equal(result.has("invalid:00"), false);
  assert.equal(requested.searchParams.get("latitude"), "50.9346");
  assert.equal(requested.searchParams.get("minutely_15"), "precipitation");
});

test("minutely-15: ongeldige of lege API-data levert null op", async () => {
  let eng = loadEngine({ fetch: async () => ({ ok: true, json: async () => ({ minutely_15: { time: [], precipitation: [] } }) }) });
  assert.equal(await eng.fetchOpenMeteoMinutely15(50.9, 4.4), null);

  eng = loadEngine({ fetch: async () => ({ ok: true, json: async () => ({ minutely_15: { time: ["2026-06-01T10:00"], precipitation: [null] } }) }) });
  assert.equal(await eng.fetchOpenMeteoMinutely15(50.9, 4.4), null);

  eng = loadEngine({ fetch: async () => ({ ok: false, status: 503 }) });
  assert.equal(await eng.fetchOpenMeteoMinutely15(50.9, 4.4), null);
});

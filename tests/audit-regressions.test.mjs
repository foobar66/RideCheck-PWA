import test from "node:test";
import assert from "node:assert/strict";
import { computeMudAtIndex, computeOffroadScore, computeOnroadScore } from "../public/engine.js";

function makeHourly(len = 200, overrides = {}) {
  const fill = (v) => Array(len).fill(v);
  return {
    precipitation: fill(0),
    et0_fao_evapotranspiration: fill(0),
    soil_moisture_0_to_1cm: fill(0.22),
    soil_moisture_1_to_3cm: fill(0.22),
    soil_moisture_3_to_9cm: fill(0.22),
    temperature_2m: fill(14),
    ...overrides,
  };
}

test("mud: soil_data_complete en soil_data_confidence bij volledige vs. ontbrekende bodemdata", () => {
  const full = computeMudAtIndex(makeHourly(), 180, 1.0, "zandleem");
  assert.equal(full.soil_data_complete, true);
  assert.equal(full.soil_data_confidence, "high");

  const partialHourly = makeHourly();
  delete partialHourly.soil_moisture_1_to_3cm;
  const partial = computeMudAtIndex(partialHourly, 180, 1.0, "zandleem");
  assert.equal(partial.soil_data_complete, false);
  assert.equal(partial.soil_data_confidence, "partial");

  const missing = computeMudAtIndex({}, 0, 1.0, "zandleem");
  assert.equal(missing.soil_data_complete, false);
  assert.equal(missing.soil_data_confidence, "low");
});

test("onroad & offroad: vriespunt + regen vs. droog weer", () => {
  const dryOff = computeOffroadScore(0, false, 0, 10, false, 15);
  const dryOn = computeOnroadScore(0, 0, 0, 0, 0, 15, 65, 300, 10, false, 10000, 0, 0);
  assert.equal(dryOff, 100);
  assert.equal(dryOn, 100);

  const icyOn = computeOnroadScore(0.2, 0.2, 0.2, 0.2, 0.2, 0.5, 92, 0, 10, false, 10000, 0, 0.2);
  assert.ok(icyOn < 50, `Expected icy onroad score < 50, got ${icyOn}`);
});

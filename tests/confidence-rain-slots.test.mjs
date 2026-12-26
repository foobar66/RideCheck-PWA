import test from "node:test";
import assert from "node:assert/strict";
import { loadAppRuntime, installPayload } from "./_ridecheck-runtime-regression.mjs";

function setModelRain(slot, values) {
  slot.precip_models = { ...values };
  const nums = Object.values(values).filter(v => typeof v === "number");
  nums.sort((a, b) => a - b);
  const mid = Math.floor(nums.length / 2);
  slot.precip_mm = nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

test("model agreement uses ride rain slots [start+1..end], not pre-ride start slot", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);
  // 09:00..11:00 ride: slot[0] (09:00) is rain fallen during 08:00-09:00 (before ride)
  setModelRain(loc.slots[0], { knmi: 1.0, arome: 1.0, icon: 1.0, ecmwf: 1.0 });
  setModelRain(loc.slots[1], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });
  setModelRain(loc.slots[2], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });

  const res = app.run("computeRideWindowChecks(appData.locations.grimbergen, 0, 2)");
  assert.equal(res.rainTotal, 0);
  assert.ok(res.confidenceCheck, "expected model agreement check");
  assert.equal(res.confidenceCheck.cls, "ok");
  assert.match(res.confidenceCheck.text, /Sterke overeenstemming/);
  assert.match(res.confidenceCheck.text, /droog weer/);
});

test("model agreement includes end-hour slot [start+hours] for ride rain", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);
  // 09:00..11:00 ride: rain only in slot[2] (11:00 = rain during 10:00-11:00)
  setModelRain(loc.slots[0], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });
  setModelRain(loc.slots[1], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });
  setModelRain(loc.slots[2], { knmi: 1.0, arome: 1.2, icon: 0.8, ecmwf: 1.0 });

  const res = app.run("computeRideWindowChecks(appData.locations.grimbergen, 0, 2)");
  assert.equal(res.rainTotal, 1.0);
  assert.ok(res.confidenceCheck, "expected model agreement check");
  assert.equal(res.confidenceCheck.cls, "ok");
  assert.match(res.confidenceCheck.text, /Sterke overeenstemming/);
  assert.match(res.confidenceCheck.text, /voorspellen regen/);
});

test("model agreement reports moderate and weak agreement labels accurately", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);
  setModelRain(loc.slots[0], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });
  setModelRain(loc.slots[1], { knmi: 0.5, arome: 0.0, icon: 0.0, ecmwf: 0.0 });
  setModelRain(loc.slots[2], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });

  const mod = app.run("computeRideWindowChecks(appData.locations.grimbergen, 0, 2)");
  assert.equal(mod.confidenceCheck.cls, "warn");
  assert.match(mod.confidenceCheck.text, /Matige overeenstemming/);

  setModelRain(loc.slots[1], { knmi: 4.0, arome: 3.5, icon: 0.0, ecmwf: 0.0 });
  const weak = app.run("computeRideWindowChecks(appData.locations.grimbergen, 0, 2)");
  assert.equal(weak.confidenceCheck.cls, "err");
  assert.match(weak.confidenceCheck.text, /Zwakke overeenstemming/);
});

test("model agreement returns null when tail ride rain slot is missing", () => {
  const app = loadAppRuntime();
  const loc = installPayload(app);
  const lastIdx = loc.slots.length - 1;
  setModelRain(loc.slots[lastIdx], { knmi: 0.0, arome: 0.0, icon: 0.0, ecmwf: 0.0 });

  const res = app.run(`computeRideWindowChecks(appData.locations.grimbergen, ${lastIdx}, 2)`);
  assert.equal(res.confidenceCheck, null);
});

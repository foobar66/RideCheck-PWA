import test from "node:test";
import assert from "node:assert/strict";
import { computeMudAtIndex, computeOffroadScore, computeOnroadScore } from "../public/engine.js";

const N = 200;
const IDX = 180;
function hourly({ temp = 15, soil = 0.18, et0 = 0 } = {}) {
  const fill = (v) => Array(N).fill(v);
  return {
    precipitation: fill(0),
    et0_fao_evapotranspiration: fill(et0),
    soil_moisture_0_to_1cm: fill(soil),
    soil_moisture_1_to_3cm: fill(soil),
    soil_moisture_3_to_9cm: fill(soil),
    temperature_2m: fill(temp),
  };
}
const mud = (h, factor = 1) => computeMudAtIndex(h, IDX, factor, "zandleem");

test("modder: droog geeft 0", () => {
  const m = mud(hourly());
  assert.equal(m.score, 0);
  assert.equal(m.level, "dry");
});

test("modder: verse zware regen en bodemfactor", () => {
  const h = hourly();
  h.precipitation[IDX] = 15;
  assert.equal(mud(h).score, 57);
  assert.equal(mud(h).level, "wet");
  assert.equal(mud(h, 1.2).score, 68);
  assert.equal(mud(h).rain_3h_mm, 15);
});

test("modder: toekomstige regen telt niet mee", () => {
  const h = hourly();
  h.precipitation[IDX + 1] = 50;
  assert.equal(mud(h).score, 0);
});

test("modder: oude regen droogt sneller bij veel verdamping", () => {
  const cold = hourly();
  const warm = hourly({ et0: 0.2 });
  cold.precipitation[IDX - 100] = warm.precipitation[IDX - 100] = 30;
  assert.ok(mud(cold).score > mud(warm).score);
});

test("modder: score blijft begrensd op 100", () => {
  const h = hourly({ soil: 0.6 });
  h.precipitation.fill(10);
  assert.equal(mud(h, 2).score, 100);
});

test("modder: opdooi na nachtvorst", () => {
  const h = hourly({ temp: 3, soil: 0.35 });
  h.temperature_2m[IDX - 6] = -2;
  const m = mud(h);
  assert.equal(m.thaw_mud, true);
  assert.equal(m.score, 38);
  assert.equal(m.level, "muddy");
});

test("modder: nat en vriezend geeft 'frozen'", () => {
  const h = hourly({ temp: 0 });
  h.precipitation[IDX] = 15;
  assert.equal(mud(h).level, "frozen");
});

test("modder: leeg object gebruikt standaardwaarden", () => {
  const m = computeMudAtIndex({}, 0, 1, "zandleem");
  assert.equal(m.score, 10);
  assert.equal(m.soil_moisture, 0.25);
});

const off = (o = {}) => {
  const a = { mud: 0, frozen: false, rain: 0, wind: 0, gust: false, temp: 10, ...o };
  return computeOffroadScore(a.mud, a.frozen, a.rain, a.wind, a.gust, a.temp);
};

test("offroad: drempels en aftrek", () => {
  const cases = [[{}, 100], [{ mud: 9 }, 94], [{ mud: 10 }, 89], [{ mud: 19 }, 88], [{ mud: 20 }, 79],
    [{ mud: 39 }, 76], [{ mud: 40 }, 59], [{ mud: 45 }, 59], [{ mud: 60 }, 55], [{ mud: 75 }, 41],
    [{ mud: 34, frozen: true }, 79], [{ mud: 35, frozen: true }, 60], [{ rain: 1 }, 59], [{ rain: 10 }, 59],
    [{ wind: 22 }, 100], [{ wind: 32 }, 93], [{ wind: 100 }, 82], [{ gust: true }, 90],
    [{ temp: 2 }, 100], [{ temp: 1.9 }, 90],
    [{ mud: 100, frozen: true, rain: 10, wind: 100, gust: true, temp: -5 }, 0]];
  for (const [input, expected] of cases) assert.equal(off(input), expected, JSON.stringify(input));
});

const on = (o = {}) => {
  const a = { p: 0, r3: 0, r6: 0, r12: 0, r24: 0, temp: 18, hum: 50, solar: 0, wind: 0,
    gust: false, vis: 20000, unc: 0, day: 0, ...o };
  return computeOnroadScore(a.p, a.r3, a.r6, a.r12, a.r24, a.temp, a.hum, a.solar, a.wind,
    a.gust, a.vis, a.unc, a.day);
};

test("onroad: neerslag, ijzel, mist, wind en dagregen", () => {
  const cases = [[{}, 100], [{ p: 0.2 }, 58], [{ p: 0.5 }, 53], [{ p: 0.1, temp: 0 }, 34],
    [{ vis: 999 }, 94], [{ vis: 499 }, 88], [{ wind: 28 }, 89], [{ gust: true }, 88],
    [{ r3: 0.3, temp: 12.6, hum: 99, wind: 16.5 }, 63],
    [{ unc: -10 }, 100], [{ day: 0.49 }, 100], [{ day: 0.5 }, 90], [{ day: 1 }, 85]];
  for (const [input, expected] of cases) assert.equal(on(input), expected, JSON.stringify(input));
});

test("onroad: zon en wind drogen het asfalt", () => {
  const wet = { r3: 0.5, r6: 1.2 };
  assert.ok(on({ ...wet, solar: 400, wind: 18 }) > on(wet));
});

test("onroad: score daalt nooit bij minder regen", () => {
  let previous = 100;
  for (const p of [0, 0.05, 0.1, 0.2, 0.5, 1, 3, 10]) {
    const score = on({ p });
    assert.ok(score <= previous && score >= 0, `p=${p}`);
    previous = score;
  }
});

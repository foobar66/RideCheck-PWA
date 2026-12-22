import test from "node:test";
import assert from "node:assert/strict";
import { degToCompass, kmhToBft, wmoInfo, computeDirectionAnchors } from "../public/engine.js";

test("degToCompass: sectorgrenzen, negatieve en ongeldige waarden", () => {
  const cases = [[0, "N"], [11.24, "N"], [11.25, "NNO"], [90, "O"], [180, "Z"], [270, "W"],
    [348.75, "N"], [360, "N"], [-90, "W"], [810, "O"], [null, "N"], ["abc", "N"]];
  for (const [deg, label] of cases) assert.equal(degToCompass(deg), label, `deg=${deg}`);
});

test("kmhToBft: elke Beaufort-grens", () => {
  const limits = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
  limits.forEach((limit, bft) => {
    assert.equal(kmhToBft(limit - 0.01), bft);
    assert.equal(kmhToBft(limit), bft + 1);
  });
  assert.equal(kmhToBft(null), 0);
});

test("wmoInfo: bekende, afgeronde en onbekende codes", () => {
  assert.equal(wmoInfo(99).text, "Zwaar onweer met hagel");
  assert.equal(wmoInfo("99").code, 99);
  assert.equal(wmoInfo(98.6).code, 99);
  for (const v of [null, undefined, "x"]) {
    assert.deepEqual(wmoInfo(v), { code: -1, text: "Onbekend", icon: "⛅" });
  }
});

test("computeDirectionAnchors: buiten het gebied of ongeldig geeft {}", () => {
  assert.deepEqual(computeDirectionAnchors(48.85, 2.35), {});
  assert.deepEqual(computeDirectionAnchors(NaN, 4.3), {});
  assert.deepEqual(computeDirectionAnchors(50.9, undefined), {});
});

test("computeDirectionAnchors: eigen naam uitgesloten, max. 2 plaatsen per richting", () => {
  const anchors = computeDirectionAnchors(50.934, 4.372, " grimbergen ");
  assert.ok(Object.keys(anchors).length > 4);
  for (const label of Object.values(anchors)) {
    const names = label.split(" / ");
    assert.ok(names.length <= 2);
    assert.ok(!names.includes("Grimbergen"));
  }
});

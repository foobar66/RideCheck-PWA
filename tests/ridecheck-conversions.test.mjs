import test from 'node:test';
import assert from 'node:assert/strict';
import { degToCompass, kmhToBft, wmoInfo, computeDirectionAnchors } from '../public/engine.js';
const compass = ['N','NNO','NO','ONO','O','OZO','ZO','ZZO','Z','ZZW','ZW','WZW','W','WNW','NW','NNW'];
for (const [i, label] of compass.entries()) {
  test(`kompas: ${i * 22.5} graden is ${label}`, () => assert.equal(degToCompass(i * 22.5), label));
}
test('kompas: negatieve hoeken en meerdere omwentelingen', () => {
  for (const [angle, expected] of [[-90,'W'],[360,'N'],[720,'N'],[450,'O'],[11.249,'N'],[11.25,'NNO'],[348.75,'N']]) assert.equal(degToCompass(angle), expected);
});
test('kompas: ontbrekende en niet-eindige invoer gebruikt noord', () => {
  for (const value of [null, undefined, '', NaN, Infinity, 'ongeldig']) assert.equal(degToCompass(value), 'N');
});
for (const [speed, bft] of [[0,0],[1,1],[6,2],[12,3],[20,4],[29,5],[39,6],[50,7],[62,8],[75,9],[89,10],[103,11],[118,12]]) {
  test(`Beaufort-drempel ${speed} km/h`, () => {
    assert.equal(kmhToBft(speed), bft);
    if (speed > 0) assert.equal(kmhToBft(speed - 0.001), bft - 1);
  });
}
test('Beaufort: strings, ongeldige invoer en bovengrens', () => {
  assert.equal(kmhToBft('39'), 6);
  for (const value of [null, undefined, NaN, Infinity, -10]) assert.equal(kmhToBft(value), 0);
  assert.equal(kmhToBft(300), 12);
});
test('WMO: helder, ijzel, sneeuw en onweer blijven herkenbaar', () => {
  for (const [code,text] of [[0,'Helder'],[56,'Ijzel / motregen'],[75,'Zware sneeuw'],[95,'Onweer'],[99,'Zwaar onweer met hagel']]) {
    assert.equal(wmoInfo(code).text, text); assert.equal(wmoInfo(code).code, code);
  }
});
test('WMO: ontbrekende code is niet automatisch helder', () => {
  for (const value of [null, undefined, 'ongeldig', 999]) assert.equal(wmoInfo(value).text, 'Onbekend');
  assert.equal(wmoInfo('61').code, 61);
});
test('richtingankers: buiten België of ongeldige coördinaten geen ankers', () => {
  for (const [lat,lon] of [[40,-74],[NaN,4],[50,Infinity]]) assert.deepEqual(computeDirectionAnchors(lat,lon), {});
});
test('richtingankers: eigen plaatsnaam wordt niet als bestemming aanbevolen', () => {
  const anchors = computeDirectionAnchors(50.934,4.372,'Grimbergen');
  assert.ok(Object.keys(anchors).length > 0);
  for (const [direction, names] of Object.entries(anchors)) {
    assert.ok(compass.includes(direction)); assert.ok(!names.split(' / ').includes('Grimbergen'));
  }
});

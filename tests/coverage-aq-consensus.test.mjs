import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, plain } from './engine.mjs';
const e = loadEngine();
const time = '2026-06-01T10:00';

// Soortspecifieke drempels; de bestaande suite test alleen gras volledig.
for (const [species, label, thresholds] of [
  ['birch', 'Berk', [20, 80, 200]], ['alder', 'Els', [20, 80, 200]],
  ['mugwort', 'Bijvoet', [10, 30, 100]], ['ragweed', 'Ambrosia', [10, 30, 100]],
]) {
  thresholds.forEach((threshold, i) => test(`pollen ${species}: direct onder en op ${threshold}`, () => {
    const input = { hourly: { time: ['onder', 'op'], [`${species}_pollen`]: [threshold - 0.1, threshold] } };
    const snapshot = structuredClone(input);
    const rows = e.buildAirQualityMap(input);
    assert.equal(rows.get('onder').pollen_level, ['low', 'moderate', 'high'][i]);
    assert.equal(rows.get('op').pollen_level, ['moderate', 'high', 'very_high'][i]);
    assert.equal(rows.get('op').pollen_dominant, label);
    assert.equal(rows.get('op').pollen[species], threshold);
    assert.deepEqual(input, snapshot);
  }));
}
test('pollen: hogere ernst wint van hogere absolute concentratie', () => {
  const row = e.buildAirQualityMap({ hourly: { time: [time], grass_pollen: [50], birch_pollen: [79] } }).get(time);
  assert.equal(row.pollen_level, 'high'); assert.equal(row.pollen_dominant, 'Gras'); assert.equal(row.pollen_max, 50);
});
test('pollen: gemeten nul is geen ontbrekende meting', () => {
  const row = e.buildAirQualityMap({ hourly: { time: [time], alder_pollen: [0] } }).get(time);
  assert.equal(row.pollen_level, 'none'); assert.equal(row.pollen.alder, 0);
  assert.equal(row.pollen.birch, null); assert.equal(row.pollen_dominant, null);
});
test('luchtkwaliteit: kortere meetreeksen lekken niet naar latere uren', () => {
  const rows = e.buildAirQualityMap({ hourly: { time: ['a','b'], pm10: [12.26], ozone: [4.26] } });
  assert.equal(rows.size, 1); assert.equal(rows.get('a').pm10, 12.3); assert.equal(rows.get('a').ozone, 4.3);
  assert.equal(rows.get('a').eaqi, null); assert.equal(rows.has('b'), false);
});
const models = ['knmi_seamless', 'meteofrance_seamless', 'icon_eu', 'ecmwf_ifs025'];
function consensus(codes, precipitation = 0, initialCode = 61) {
  const raw = { hourly: { time: [time], precipitation: [0], weather_code: [initialCode] } };
  const extra = { hourly: { time: [time] } };
  models.forEach((m, i) => {
    extra.hourly[`precipitation_${m}`] = [precipitation];
    extra.hourly[`weather_code_${m}`] = [codes[i]];
  });
  const snapshot = structuredClone({ raw, extra });
  const result = e.applyMultiModelConsensus(raw, extra, time, null, models);
  assert.deepEqual({ raw, extra }, snapshot);
  return result;
}
for (const code of [56,57,66,67,71,73,75,77,85,86,96,99]) {
  test(`consensus: twee bevestigde gevaarlijke WMO-codes ${code} blijven behouden`, () => {
    assert.equal(consensus([code,code,2,2]).forecastWmo[0], code);
  });
}
test('consensus: één onweeruitschieter tegen drie droge modellen wordt niet bevestigd', () => {
  assert.equal(consensus([95,0,1,2]).forecastWmo[0], 1);
});
test('consensus: droogmodelmediaan selecteert bovenste middencode bij even aantal', () => {
  assert.equal(consensus([0,1,2,3]).forecastWmo[0], 2);
});
test('consensus: regen zonder natte WMO-codes gebruikt beschikbare modelcodes', () => {
  assert.equal(consensus([0,1,2,3], 0.5).forecastWmo[0], 2);
});
test('consensus: droge modellen wissen gewone regen zonder droge WMO-alternatieven', () => {
  assert.equal(consensus([61,61,61,61]).forecastWmo[0], 2);
});
// WMO-classificatie gebeurt na afronding op twee decimalen.
for (const [rain, expected] of [[0.074,2],[0.079,51],[0.08,51],[0.494,51],[0.499,61],[0.5,61]]) {
  test(`radar: ${rain} mm bepaalt WMO-grens ${expected}`, () => {
    const raw = { hourly: { time: [time], precipitation: [0], weather_code: [2] } };
    const result = e.applyMultiModelConsensus(raw, null, time, new Map([[time,rain]]), []);
    assert.equal(result.forecastWmo[0], expected);
    assert.equal(result.forecastPrecip[0], Math.round(rain * 100) / 100);
    assert.deepEqual(plain(result.modelsTbl.get(time)), { radar: Math.round(rain * 100) / 100 });
  });
}
test('consensus: tijdstempels worden gekoppeld, niet arrayposities', () => {
  const raw = { hourly: { time: ['2026-06-01T09:00',time], precipitation: [7,3], weather_code: [61,61] } };
  const extra = { hourly: { time: [time,'2026-06-01T09:00'], precipitation_icon_eu: [0.4,99] } };
  const result = e.applyMultiModelConsensus(raw, extra, time, null, ['icon_eu']);
  assert.deepEqual(plain(result.forecastPrecip), [7,0.4]); assert.equal(result.modelsTbl.size, 1);
});

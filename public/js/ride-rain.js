// Zuivere ritneerslag- en motregen-helpers (afhankelijk van /js/ride-window.js).
// Geen afhankelijkheden van DOM, vertalingen of applicatiestatus.

import {
  hasContiguousWindow,
  resolveStartUtcCandidates,
  stepHourlyUtcCandidates,
  utcMsToLocalParts,
} from "./ride-window.js";

// Open-Meteo precipitation om `t` is de som van het voorgaande uur (`t-1`..`t`); rit [startIdx..startIdx+hours) gebruikt `startIdx+1..startIdx+hours`.
function getRideRainSlots(loc, startIdx, hours) {
  const slots = Array.isArray(loc?.slots) ? loc.slots : [];
  const expectedHours = Math.max(0, Number(hours) || 0);
  const timeZone = loc?.timezone || "Europe/Brussels";
  const out = [];
  let candidates = resolveStartUtcCandidates(slots, startIdx, timeZone);
  for (let k = 1; k <= expectedHours; k++) {
    const cand = slots[startIdx + k] || null;
    candidates = stepHourlyUtcCandidates(candidates, cand, timeZone);
    out.push(candidates.length ? cand : null);
  }
  return out;
}

function roundRainMm(mm) {
  if (typeof mm !== "number" || !Number.isFinite(mm) || mm <= 0) return 0;
  return Math.floor(mm * 10 + 0.5 + 1e-9) / 10;
}

function isWetRainMm(mm) {
  return roundRainMm(mm) >= 0.2;
}

function formatRainMm(mm, complete = true) {
  if (typeof mm !== "number" || !Number.isFinite(mm)) return "—";
  const value = roundRainMm(mm).toFixed(1);
  return complete ? `${value} mm` : `~${value} mm*`;
}

// Centrale ritneerslag-samenvatting over [startIdx+1..startIdx+hours]:
// sommeert eerst ruwe mm, rondt daarna eenmalig half-up af voor weergave/classificatie.
function getRideRainSummary(loc, startIdx, hours) {
  const expectedHours = Math.max(0, Number(hours) || 0);
  const slots = getRideRainSlots(loc, startIdx, expectedHours);
  let total = 0;
  let complete = expectedHours > 0 && slots.length === expectedHours;
  for (const slot of slots) {
    const mm = slot?.precip_mm;
    if (typeof mm !== "number" || !Number.isFinite(mm)) {
      complete = false;
      continue;
    }
    total += mm;
  }
  const rounded = roundRainMm(total);
  const wet = isWetRainMm(total);
  return {
    slots,
    total,
    rounded,
    complete,
    isWet: wet,
    isDry: complete && !wet,
  };
}

// Tel hoeveel aaneengesloten starturen van een rit cumulatief droog blijven (< 0.2 mm na half-up afronding).
function computeDryPrefixHours(rainSlots) {
  if (!Array.isArray(rainSlots)) return 0;
  let dryHours = 0;
  let cumRain = 0;
  for (const ws of rainSlots) {
    const p = ws?.precip_mm ?? ws?.rain_mm;
    if (typeof p !== "number" || !Number.isFinite(p)) break;
    cumRain += p;
    if (!isWetRainMm(cumRain)) dryHours++;
    else break;
  }
  return dryHours;
}

// Bereken motregenkans (0..100%) op één slot: gebruikt voorberekende `drizzle_prob`
// uit de 4-model consensus of valt terug op het aandeel modellen met lichte neerslag in `precip_models`.
function computeSlotDrizzleProb(slot) {
  if (!slot || typeof slot !== "object") return null;
  if (typeof slot.drizzle_prob === "number" && Number.isFinite(slot.drizzle_prob)) {
    return Math.max(0, Math.min(100, Math.round(slot.drizzle_prob)));
  }
  const pm = slot.precip_models;
  if (pm && typeof pm === "object") {
    let modelCount = 0;
    let drizzleModels = 0;
    for (const [k, v] of Object.entries(pm)) {
      if (k === "radar" || k === "buienradar") continue;
      if (typeof v === "number" && Number.isFinite(v)) {
        modelCount += 1;
        if (v >= 0.05 && v < 0.5) drizzleModels += 1;
      }
    }
    if (modelCount > 0) {
      let prob = Math.round((drizzleModels * 100) / modelCount);
      if (modelCount === 1) prob = Math.min(prob, 50);
      if (typeof pm.radar === "number" && Number.isFinite(pm.radar) && pm.radar >= 0.08 && pm.radar < 0.5) {
        prob = Math.max(prob, 85);
      }
      return prob;
    }
  }
  return null;
}

// Bereken de piek-motregenkans (0..100%) over de rit-neerslagslots [start+1..einde].
// Valt nooit terug op het startslot vóór vertrek (tenzij live METAR-motregen op startIdx === 0).
function computeRideDrizzleProb(loc, startIdx, hours, fallbackSlots) {
  const span = Math.max(1, hours || 1);
  const rSlots = Array.isArray(loc?.slots)
    ? getRideRainSlots(loc, startIdx, span)
    : (Array.isArray(fallbackSlots) ? fallbackSlots : []);
  const probs = [];
  for (const s of rSlots) {
    const p = computeSlotDrizzleProb(s);
    if (p !== null) probs.push(p);
  }
  // Actieve METAR-motregen op het huidige uur (`startIdx === 0`) weegt direct mee voor een rit die nu start.
  const startSlot = Array.isArray(loc?.slots) ? loc.slots[startIdx] : null;
  if (startIdx === 0 && loc?.metar_obs?.applied_current && startSlot?.drizzle_prob === 100) {
    probs.push(100);
  }
  return probs.length > 0 ? Math.max(...probs) : null;
}

// Controleer motregensignaal: actuele WMO-weercodes op het ritvenster [start..einde),
// modelneerslag (`precip_models`) op de rit-neerslagslots [start+1..einde].
function hasRideDrizzleHint(loc, startIdx, hours, fallbackSlots) {
  const span = Math.max(1, hours || 1);
  const wSlots = Array.isArray(loc?.slots)
    ? loc.slots.slice(startIdx, startIdx + span)
    : (Array.isArray(fallbackSlots) ? fallbackSlots : []);
  const hasWeatherCodeDrizzle = wSlots.some(s => {
    const code = Number(s?.weather?.code);
    return [51, 53, 55, 56, 57].includes(code)
      || s?.weather?.icon === "🌦️"
      || s?.weather?.icon === "🌧️"
      || /motregen|drizzle|bruine|niesel|llovizna/i.test(s?.weather?.text || s?.weather?.label || "");
  });
  if (hasWeatherCodeDrizzle) return true;
  const rSlots = Array.isArray(loc?.slots)
    ? getRideRainSlots(loc, startIdx, span)
    : (Array.isArray(fallbackSlots) ? fallbackSlots : []);
  return rSlots.some(s => {
    const pm = s?.precip_models;
    return pm && Object.entries(pm).some(([k, v]) => k !== "radar" && typeof v === "number" && Number.isFinite(v) && v >= 0.1);
  });
}

// Gedeelde kernberekening voor opeenvolgende aaneengesloten droge daglichturen (< 0.05 mm/u) tot `sunsetMin`,
// inclusief strikte UTC-uurcontinuïteit naar het neerslageindslot (`idx + 1`).
function countDryDaylightHoursCore({
  items,
  getTime,
  getRainSlot,
  getPrecipMm,
  startIdx,
  dateStr,
  sunsetMin,
  timeZone = "Europe/Brussels",
  maxHours = 12,
}) {
  if (!Array.isArray(items) || startIdx < 0 || startIdx >= items.length || !Number.isFinite(sunsetMin)) return 0;
  let candidates = resolveStartUtcCandidates(items, startIdx, timeZone);
  if (!candidates.length) return 0;
  let dryHours = 0;
  for (let hOff = 0; hOff < maxHours; hOff++) {
    const idx = startIdx + hOff;
    if (idx + 1 >= items.length) break;
    const chkT = getTime(items, idx);
    if (typeof chkT !== "string" || !chkT.startsWith(dateStr)) break;
    const rainSlot = getRainSlot(items, idx + 1);
    if (!rainSlot) break;
    const matched = stepHourlyUtcCandidates(candidates, rainSlot, timeZone);
    if (!matched.length) break;
    const endUtc = matched[0];
    const startUtc = endUtc - 3600000;
    const startLoc = utcMsToLocalParts(startUtc, timeZone);
    const endLoc = utcMsToLocalParts(endUtc, timeZone);
    if (!startLoc || !endLoc || endLoc.dateStr !== startLoc.dateStr || endLoc.mins > sunsetMin) break;
    const pVal = getPrecipMm(items, idx + 1);
    if (typeof pVal !== "number" || !Number.isFinite(pVal) || pVal >= 0.05) break;
    candidates = matched;
    dryHours++;
  }
  return dryHours;
}

// Frontend-adapter op `loc.slots` (gebruikt door app.js).
function countDryDaylightHours(loc, startIdx, dateStr, sunsetMin, maxHours = 12) {
  const slots = Array.isArray(loc?.slots) ? loc.slots : [];
  const timeZone = loc?.timezone || "Europe/Brussels";
  return countDryDaylightHoursCore({
    items: slots,
    getTime: (arr, i) => arr[i]?.time,
    getRainSlot: (arr, i) => arr[i] || null,
    getPrecipMm: (arr, i) => arr[i]?.precip_mm,
    startIdx,
    dateStr,
    sunsetMin,
    timeZone,
    maxHours,
  });
}

// Engine-adapter op parallelle `times`- en `precipArr`-arrays (gebruikt door engine.js).
function countDryDaylightHoursFromArrays(times, precipArr, startIdx, dateStr, sunsetMin, timeZone = "Europe/Brussels", maxHours = 12) {
  return countDryDaylightHoursCore({
    items: times,
    getTime: (arr, i) => arr[i],
    getRainSlot: (arr, i) => ({ time: arr[i] }),
    getPrecipMm: (_arr, i) => (Array.isArray(precipArr) && i >= 0 && i < precipArr.length ? precipArr[i] : null),
    startIdx,
    dateStr,
    sunsetMin,
    timeZone,
    maxHours,
  });
}

// Telt het aantal onafhankelijke weermodellen (excl. radar) dat >= 0.2 mm/u voorspelt.
function countWetModels(pm) {
  if (!pm || typeof pm !== "object") return 0;
  let cnt = 0;
  for (const [k, v] of Object.entries(pm)) {
    if (k !== "radar" && typeof v === "number" && v >= 0.2) cnt++;
  }
  return cnt;
}

// Zet het hoogste aantal natte modellen om in een onzekerheidsaftrek (0, 8 of 14 pt),
// afgebouwd met de reeds meegewogen regen om dubbeltelling te vermijden.
function computeUncertaintyPenaltyFromWetModels(maxWetModels, rainTotal) {
  const rawPen = maxWetModels >= 2 ? 14 : maxWetModels === 1 ? 8 : 0;
  return Math.max(0, rawPen - Math.round((Number.isFinite(rainTotal) ? rainTotal : 0) * 14));
}

// Gedeelde modelonzekerheidsaftrek over een ritvenster [startIdx..startIdx+hours]
// (inclusief aansluitend neerslageindslot indien aaneengesloten), gebruikt door zowel engine.js als app.js.
function computeWindowUncertaintyPenalty(slots, startIdx, hours, rainTotal, timeZone = "Europe/Brussels") {
  const list = Array.isArray(slots) ? slots : [];
  const checkStart = Math.max(0, startIdx);
  const endIdx = startIdx + hours;
  const includeTail = endIdx < list.length && endIdx > checkStart && hasContiguousWindow(list, checkStart, endIdx - checkStart + 1, timeZone);
  const checkEnd = Math.min(list.length - 1, includeTail ? endIdx : endIdx - 1);
  let maxWetModels = 0;
  for (let i = checkStart; i <= checkEnd; i++) {
    maxWetModels = Math.max(maxWetModels, countWetModels(list[i]?.precip_models));
  }
  return computeUncertaintyPenaltyFromWetModels(maxWetModels, rainTotal);
}

// Kalenderdatum-verschuiving op YYYY-MM-DD (UTC-gebaseerd, ongevoelig voor zomertijd/wintertijd).
function addDaysDateStr(dateStr, deltaDays = 1) {
  if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return "";
  const y = Number(dateStr.slice(0, 4));
  const m = Number(dateStr.slice(5, 7));
  const d = Number(dateStr.slice(8, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

// Open-Meteo `precipitation` op tijdstip `t` is de neerslag van het voorgaande uur (`t-1..t`).
// De 24u-dagregen van `dateStr` (00:00–24:00) omvat daarom `01:00..23:00` op `dateStr` plus `00:00` op `nextDateStr`.
function isDayPrecipSlot(timeStr, dateStr, nextDateStr = addDaysDateStr(dateStr, 1)) {
  if (typeof timeStr !== "string" || timeStr.length < 16 || typeof dateStr !== "string" || !dateStr) return false;
  const hm = timeStr.slice(11, 16);
  if (timeStr.startsWith(dateStr)) return hm !== "00:00";
  return Boolean(nextDateStr) && timeStr.startsWith(nextDateStr) && hm === "00:00";
}

if (typeof globalThis !== "undefined") {
  Object.assign(globalThis, {
    getRideRainSlots,
    roundRainMm,
    isWetRainMm,
    formatRainMm,
    getRideRainSummary,
    computeDryPrefixHours,
    computeSlotDrizzleProb,
    computeRideDrizzleProb,
    hasRideDrizzleHint,
    countDryDaylightHoursCore,
    countDryDaylightHours,
    countDryDaylightHoursFromArrays,
    countWetModels,
    computeUncertaintyPenaltyFromWetModels,
    computeWindowUncertaintyPenalty,
    addDaysDateStr,
    isDayPrecipSlot,
  });
}

export {
  getRideRainSlots,
  roundRainMm,
  isWetRainMm,
  formatRainMm,
  getRideRainSummary,
  computeDryPrefixHours,
  computeSlotDrizzleProb,
  computeRideDrizzleProb,
  hasRideDrizzleHint,
  countDryDaylightHoursCore,
  countDryDaylightHours,
  countDryDaylightHoursFromArrays,
  countWetModels,
  computeUncertaintyPenaltyFromWetModels,
  computeWindowUncertaintyPenalty,
  addDaysDateStr,
  isDayPrecipSlot,
};

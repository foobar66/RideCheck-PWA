// Zuivere ritneerslag- en motregen-helpers (afhankelijk van resolveSlotUtcInstants uit /js/ride-window.js).
// Geen afhankelijkheden van DOM, vertalingen of applicatiestatus.

// Open-Meteo precipitation om `t` is de som van het voorgaande uur (`t-1`..`t`); rit [startIdx..startIdx+hours) gebruikt `startIdx+1..startIdx+hours`.
function getRideRainSlots(loc, startIdx, hours) {
  const slots = Array.isArray(loc?.slots) ? loc.slots : [];
  const expectedHours = Math.max(0, Number(hours) || 0);
  const timeZone = loc?.timezone || "Europe/Brussels";
  const out = [];
  let candidates = resolveSlotUtcInstants(slots[startIdx], timeZone);
  for (let k = 1; k <= expectedHours; k++) {
    const cand = slots[startIdx + k] || null;
    if (candidates.length && cand) {
      const nextInstants = resolveSlotUtcInstants(cand, timeZone);
      const matched = [];
      for (let i = 0; i < candidates.length; i++) {
        const target = candidates[i] + 3600000;
        if (nextInstants.includes(target)) matched.push(target);
      }
      if (matched.length) {
        out.push(cand);
        candidates = matched;
        continue;
      }
    }
    out.push(null);
    candidates = [];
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

// Telt opeenvolgende aaneengesloten droge daglichturen (< 0.05 mm/u) vanaf `startIdx` tot `sunsetMin`,
// inclusief strikte UTC-uurcontinuïteit naar het neerslageindslot (`idx + 1`).
function countDryDaylightHours(loc, startIdx, dateStr, sunsetMin, maxHours = 12) {
  const slots = Array.isArray(loc?.slots) ? loc.slots : [];
  const timeZone = loc?.timezone || "Europe/Brussels";
  if (startIdx < 0 || startIdx >= slots.length || !Number.isFinite(sunsetMin)) return 0;
  let candidates = resolveSlotUtcInstants(slots[startIdx], timeZone);
  if (!candidates.length) return 0;
  let dryHours = 0;
  for (let hOff = 0; hOff < maxHours; hOff++) {
    const idx = startIdx + hOff;
    const sRide = slots[idx];
    const sRain = slots[idx + 1];
    if (!sRide || !sRain || !(sRide.time || "").startsWith(dateStr)) break;
    const nextInstants = resolveSlotUtcInstants(sRain, timeZone);
    const matched = [];
    for (let j = 0; j < candidates.length; j++) {
      const target = candidates[j] + 3600000;
      if (nextInstants.includes(target)) matched.push(target);
    }
    if (!matched.length) break;
    const endUtc = matched[0];
    const startUtc = endUtc - 3600000;
    const startLoc = utcMsToLocalParts(startUtc, timeZone);
    const endLoc = utcMsToLocalParts(endUtc, timeZone);
    if (!startLoc || !endLoc || endLoc.dateStr !== startLoc.dateStr || endLoc.mins > sunsetMin) break;
    const pVal = sRain?.precip_mm;
    if (typeof pVal !== "number" || !Number.isFinite(pVal) || pVal >= 0.05) break;
    candidates = matched;
    dryHours++;
  }
  return dryHours;
}

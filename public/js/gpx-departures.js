// Zuivere GPX-vertrekadviesberekening: rangschikt alle geldige vertrekslots binnen 7 dagen
// op basis van daglicht, tijdzone/DST, weer-, wind- en noodweerregels.
// Afhankelijkheden: ride-window.js (getRideEndTime, hasContiguousWindow), ride-rain.js (getRideRainSummary),
// weather-extremes.js (getRideWeatherExtremes), score-caps.js (getSevereWeatherCap, getSevereWeatherFlags).
// Geen afhankelijkheden van DOM, vertalingen, klok of globale applicatiestatus.

function parseDepartureHmMinutes(hm) {
  if (typeof hm !== "string") return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

function rankAndPickGpxDepartures(cands, slots) {
  cands.forEach(c => {
    c.rankScore = c.routeSc + (c.isDry ? 10 : 0);
  });
  cands.sort((a, b) =>
    (b.rankScore - a.rankScore) ||
    (Number(b.isDry) - Number(a.isDry)) ||
    (b.routeSc - a.routeSc) ||
    (a.rainMm - b.rainMm) ||
    ((a.headPct ?? 100) - (b.headPct ?? 100)) ||
    (a.idx - b.idx)
  );
  const picked = [];
  for (const c of cands) {
    if (picked.every(p => Math.abs(p.idx - c.idx) >= 2)) {
      picked.push(c);
      if (picked.length === 3) break;
    }
  }
  if (picked.length < 3) {
    for (const c of cands) {
      if (!picked.some(p => p.idx === c.idx)) {
        picked.push(c);
        if (picked.length === 3) break;
      }
    }
  }
  const dayBestMap = new Map();
  for (const c of cands) {
    const dStr = slots[c.idx]?.time?.slice(0, 10);
    if (dStr && (!dayBestMap.has(dStr) || c.routeSc > dayBestMap.get(dStr))) {
      dayBestMap.set(dStr, c.routeSc);
    }
  }
  return { picked, dayBestMap };
}

function computeBestGpxDepartures({
  loc,
  gpx,
  windowHours,
  estHours,
  isOffroad,
  nowBr = null,
  isVisibleSlot = null,
  hmToMinutesFn = null,
  computeBaseScore,
  computeWindBreakdown,
  formatDayLabel = null,
  kmhToBft = null,
}) {
  const slots = Array.isArray(loc?.slots) ? loc.slots : [];
  const parseHm = typeof hmToMinutesFn === "function" ? hmToMinutesFn : parseDepartureHmMinutes;
  const checkVisible = typeof isVisibleSlot === "function" ? isVisibleSlot : () => true;
  const fmtDay = typeof formatDayLabel === "function" ? formatDayLabel : (t) => String(t || "").slice(0, 10);
  const toBft = typeof kmhToBft === "function" ? kmhToBft : null;

  const maxScan = Math.min(slots.length, 7 * 24) - windowHours;
  const cands = [];
  for (let idx = 0; idx <= maxScan; idx++) {
    const s = slots[idx];
    if (!s || !checkVisible(s, nowBr)) continue;
    const dateStr = s.time.slice(0, 10);
    const dSun = (loc.daily_sun && loc.daily_sun[dateStr]) || { sunrise: loc.sunrise, sunset: loc.sunset };
    const srMin = parseHm(dSun.sunrise);
    const ssMin = parseHm(dSun.sunset);
    if (srMin === null || ssMin === null) continue;
    const depMin = parseHm(s.time.slice(11, 16)) ?? 540;
    const arrInfo = getRideEndTime(loc, idx, estHours);
    if (!arrInfo) continue;
    if (depMin < srMin - 30 || arrInfo.crossesMidnight || arrInfo.endDateStr !== arrInfo.startDateStr || arrInfo.endMin > ssMin + 15) continue;

    if (!hasContiguousWindow(slots, idx, windowHours, loc?.timezone)) continue;
    const cWin = slots.slice(idx, idx + windowHours);
    const baseSc = computeBaseScore(loc, idx, windowHours, isOffroad);
    const cRain = getRideRainSummary(loc, idx, windowHours);
    const cRainSlots = cRain.slots;
    const cWb = computeWindBreakdown(gpx, s.wind?.from_deg ?? 0, cWin, estHours, cRainSlots, true);
    const validWindSpds = cWin.map(sl => sl.wind?.speed_kmh).filter(v => typeof v === "number" && Number.isFinite(v));
    const avgWind = validWindSpds.length ? validWindSpds.reduce((acc, v) => acc + v, 0) / validWindSpds.length : null;
    const headBias = (avgWind !== null && avgWind >= 12 && cWb.hasWindCoverage) ? Math.round(((cWb.headPct - cWb.tailPct) / 100) * Math.min(12, avgWind * 0.4)) : 0;
    const lightOk = depMin >= srMin && !arrInfo.crossesMidnight && arrInfo.endDateStr === arrInfo.startDateStr && arrInfo.endMin <= ssMin;
    const lightPen = lightOk ? 0 : 10;
    const rawRouteSc = Math.max(0, Math.min(100, baseSc - headBias - lightPen));
    const sevCap = getSevereWeatherCap(cWin);
    const routeSc = sevCap ? Math.min(rawRouteSc, sevCap.limit) : rawRouteSc;
    const rainComplete = cRain.complete;
    const rainMm = cRain.total;
    const { minTemp: minT, maxTemp: maxT } = getRideWeatherExtremes(cWin);
    const { hasThunder, hasFreezing } = getSevereWeatherFlags(cWin);
    cands.push({
      idx,
      dayLbl: fmtDay(s.time),
      depHm: s.time.slice(11, 16),
      arrHm: arrInfo.endHm,
      routeSc,
      rainComplete,
      rainMm,
      isDry: cRain.isDry,
      headPct: cWb.headPct,
      bft: (avgWind !== null && toBft) ? toBft(avgWind) : null,
      minT,
      maxT,
      lightOk,
      hasThunder,
      hasFreezing
    });
  }
  return rankAndPickGpxDepartures(cands, slots);
}

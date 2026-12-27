// Zuivere GPX-wind- en segmentberekening.
// Geen afhankelijkheden van DOM, vertalingen, globale applicatiestatus of andere helpers.

function computeGpxWindBreakdownPure(
  gpx,
  winSlots,
  estHours,
  {
    rainSlots = null,
    totalsOnly = false,
    stepKm = 10,
    routeHourly = null,
    degToCompass = null,
    kmhToBft = null,
  } = {}
) {
  let head = 0, cross = 0, tail = 0;
  let headSpdW = 0, crossSpdW = 0, tailSpdW = 0;
  const segStepKm = stepKm || 10;
  const totM = gpx.totalDistM || 1;
  const totKm = gpx.totalDistKm || (totM / 1000);
  const bounds = [];
  if (totKm >= 4 * segStepKm) {
    const stepM = segStepKm * 1000;
    let cur = 0;
    while (cur < totM - 1e-3 && bounds.length < 30) {
      let nxt = Math.min(totM, cur + stepM);
      if (totM - nxt > 0 && totM - nxt < 500) nxt = totM;
      if (bounds.length === 29) nxt = totM;
      bounds.push([cur, nxt]);
      cur = nxt;
    }
  } else {
    const qLen4 = totM / 4;
    for (let k = 0; k < 4; k++) bounds.push([k * qLen4, k === 3 ? totM : (k + 1) * qLen4]);
  }
  const nSegs = bounds.length;
  const quarters = bounds.map(([startM, endM]) => ({ startM, endM, head: 0, cross: 0, tail: 0, dist: 0, gain: 0, sinW: 0, cosW: 0, spdW: 0, tempW: 0, tempD: 0, rainMax: null, rainMissing: false, icon: null }));
  const hasSlots = Array.isArray(winSlots) && winSlots.length > 0;
  const startIso = hasSlots ? winSlots[0]?.time : null;
  const activeRouteHourly = (Array.isArray(routeHourly) && routeHourly.length && startIso)
    ? routeHourly
    : null;
  const routeBaseIdxs = activeRouteHourly ? activeRouteHourly.map(item => {
    const tArr = item?.hourly?.time || [];
    let bi = tArr.indexOf(startIso);
    if (bi < 0) bi = tArr.findIndex(t => t >= startIso);
    return bi;
  }) : null;
  // At most 2,000 km at the minimum supported speed of 8 km/h.
  const effHours = Math.min(250, Math.max(1, estHours || (hasSlots ? winSlots.length : 1)));
  let qi = 0;
  const totalDistM = gpx.totalDistM || 1;
  let cum = 0;
  const iterSegs = (totalsOnly && Array.isArray(gpx.windBins) && gpx.windBins.length) ? gpx.windBins : gpx.segs;
  for (const seg of iterSegs) {
    if (seg.d <= 0) continue;
    let segRem = seg.d;
    while (segRem > 1e-6) {
      const startFrac = Math.min(0.9999, Math.max(0, (cum + 1e-6) / totalDistM));
      const hourOff = Math.floor(startFrac * effHours);
      const nextHourM = ((hourOff + 1) / effHours) * totalDistM;
      const chunkD = Math.min(segRem, Math.max(1e-6, nextHourM - cum));
      const chunkFrac = chunkD / seg.d;
      const chunkGain = seg.gain * chunkFrac;
      const routeFrac = Math.min(0.9999, Math.max(0, (cum + chunkD * 0.5) / totalDistM));
      const slotIdx = (hasSlots && hourOff < winSlots.length) ? hourOff : -1;
      const validSlot = slotIdx >= 0 ? winSlots[slotIdx] : null;
      const validRainSlot = (Array.isArray(rainSlots) && hourOff < rainSlots.length) ? rainSlots[hourOff] : validSlot;
      let segSpd = (validSlot && Number.isFinite(validSlot.wind?.speed_kmh)) ? validSlot.wind.speed_kmh : null;
      let segFromDeg = (validSlot && Number.isFinite(validSlot.wind?.from_deg)) ? validSlot.wind.from_deg : null;
      let segTemp = (validSlot && typeof validSlot.temp_c === "number" && Number.isFinite(validSlot.temp_c)) ? validSlot.temp_c : null;
      let segRain = (validRainSlot && typeof validRainSlot.precip_mm === "number" && Number.isFinite(validRainSlot.precip_mm)) ? validRainSlot.precip_mm : null;
      const segIcon = validSlot ? (validSlot.weather?.icon || null) : null;
      if (activeRouteHourly) {
        const aIdx = Math.min(activeRouteHourly.length - 1, Math.floor(routeFrac * activeRouteHourly.length));
        const hObj = activeRouteHourly[aIdx]?.hourly;
        const bi = routeBaseIdxs[aIdx];
        if (hObj && bi >= 0) {
          const tLen = (hObj.time || []).length;
          const pIdx = bi + hourOff;
          if (pIdx < tLen) {
            const lDir = hObj.wind_direction_10m?.[pIdx];
            const lSpd = hObj.wind_speed_10m?.[pIdx];
            const lTmp = hObj.temperature_2m?.[pIdx];
            const lPrc = (pIdx + 1 < tLen) ? hObj.precipitation?.[pIdx + 1] : null;
            if (lDir !== null && lDir !== undefined && Number.isFinite(Number(lDir))) segFromDeg = Number(lDir);
            if (lSpd !== null && lSpd !== undefined && Number.isFinite(Number(lSpd))) segSpd = Number(lSpd);
            if (lTmp !== null && lTmp !== undefined && Number.isFinite(Number(lTmp))) segTemp = Number(lTmp);
            if (lPrc !== null && lPrc !== undefined && Number.isFinite(Number(lPrc))) segRain = segRain === null ? Number(lPrc) : Math.max(segRain, Number(lPrc));
          }
        }
      }
      const hasWind = segFromDeg !== null && segSpd !== null;
      let kind = null, wSin = 0, wCos = 0;
      if (hasWind) {
        const diff = Math.abs((((seg.b - segFromDeg) + 180) % 360 + 360) % 360 - 180);
        const nearBoundary = Array.isArray(seg.exactSegs) && ((diff > 55 && diff < 65) || (diff > 115 && diff < 125));
        if (nearBoundary) {
          const scale = chunkD / (seg.d || 1);
          for (const es of seg.exactSegs) {
            const eD = es.d * scale;
            const eDiff = Math.abs((((es.b - segFromDeg) + 180) % 360 + 360) % 360 - 180);
            if (eDiff <= 60) { head += eD; headSpdW += segSpd * eD; }
            else if (eDiff >= 120) { tail += eD; tailSpdW += segSpd * eD; }
            else { cross += eD; crossSpdW += segSpd * eD; }
          }
        } else {
          kind = diff <= 60 ? "head" : diff >= 120 ? "tail" : "cross";
          if (kind === "head") { head += chunkD; headSpdW += segSpd * chunkD; }
          else if (kind === "tail") { tail += chunkD; tailSpdW += segSpd * chunkD; }
          else { cross += chunkD; crossSpdW += segSpd * chunkD; }
        }
        const wRad = (segFromDeg * Math.PI) / 180;
        wSin = Math.sin(wRad); wCos = Math.cos(wRad);
      }

      // Splits chunk proportioneel over segmentgrenzen heen
      let rem = totalsOnly ? 0 : chunkD;
      let pos = cum;
      while (rem > 1e-6) {
        while (qi < nSegs - 1 && pos >= quarters[qi].endM - 1e-6) qi++;
        const qEnd = qi < nSegs - 1 ? quarters[qi].endM : Infinity;
        const part = Math.min(rem, Math.max(0, qEnd - pos));
        const frac = part / chunkD;
        quarters[qi].dist += part;
        quarters[qi].gain += chunkGain * frac;
        if (hasWind) {
          quarters[qi][kind] += part;
          quarters[qi].sinW += wSin * part;
          quarters[qi].cosW += wCos * part;
          quarters[qi].spdW += segSpd * part;
        }
        if (segTemp !== null) { quarters[qi].tempW += segTemp * part; quarters[qi].tempD += part; }
        if (segRain !== null && (quarters[qi].rainMax === null || segRain > quarters[qi].rainMax)) quarters[qi].rainMax = segRain;
        else if (segRain === null) quarters[qi].rainMissing = true;
        if (!quarters[qi].icon && segIcon) quarters[qi].icon = segIcon;
        pos += part;
        rem -= part;
        if (part <= 0) break;
      }
      cum += chunkD;
      segRem -= chunkD;
    }
  }
  const toCompass = typeof degToCompass === "function" ? degToCompass : null;
  const toBft = typeof kmhToBft === "function" ? kmhToBft : null;
  for (const q of quarters) {
    const wDist = q.head + q.cross + q.tail;
    q.hasWind = wDist > 0;
    const avgDeg = q.hasWind ? (((Math.atan2(q.sinW, q.cosW) * 180) / Math.PI) + 360) % 360 : null;
    const avgSpd = q.hasWind ? (q.spdW / wDist) : null;
    q.windDeg = avgDeg;
    q.windComp = (avgDeg !== null && toCompass) ? toCompass(avgDeg) : null;
    q.windSpd = avgSpd !== null ? Math.round(avgSpd) : null;
    q.windBft = (avgSpd !== null && toBft) ? toBft(avgSpd) : null;
    q.tempC = q.tempD > 0 ? (q.tempW / q.tempD) : null;
    q.rainMmH = q.rainMax !== null ? Math.round(q.rainMax * 10) / 10 : null;
  }
  const knownWindTot = head + cross + tail;
  const hasWindCoverage = knownWindTot > 0;
  const unknownKm = Math.max(0, (gpx.totalDistKm || (gpx.totalDistM / 1000)) - (knownWindTot / 1000));
  return {
    headKm: head / 1000, crossKm: cross / 1000, tailKm: tail / 1000,
    unknownKm,
    hasWindCoverage,
    headPct: hasWindCoverage ? Math.round((head / knownWindTot) * 100) : null,
    crossPct: hasWindCoverage ? Math.round((cross / knownWindTot) * 100) : null,
    tailPct: hasWindCoverage ? Math.round((tail / knownWindTot) * 100) : null,
    headBft: (head > 0 && toBft) ? toBft(headSpdW / head) : null,
    crossBft: (cross > 0 && toBft) ? toBft(crossSpdW / cross) : null,
    tailBft: (tail > 0 && toBft) ? toBft(tailSpdW / tail) : null,
    quarters
  };
}

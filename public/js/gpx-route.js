// Zuivere GPX-routeberekeningen: segmenten, afstand, snelheid, hoogteprofiel,
// klimdetectie, lus/verste punt, kaartpunten/bbox en wind-bins.
// Afhankelijkheden: gpxHaversine, gpxBearing (public/js/gpx-geometry.js).
// Geen afhankelijkheden van DOM, vertalingen of globale applicatiestatus.

function computeGpxSegmentsAndMetrics(pts) {
  let totalDistM = 0;
  let movingSec = 0;
  let movingDistM = 0;
  let elapsedSec = 0;
  let elapsedDistM = 0;
  let rawElevGain = 0;
  let smoothedElevGain = 0;
  let refEle = null;
  let minEle = Infinity, maxEle = -Infinity;
  let elevLegs = 0;
  const segs = [];
  const cumDists = [];

  for (let i = 0; i < pts.length; i++) {
    if (pts[i].ele !== null) {
      if (pts[i].ele < minEle) minEle = pts[i].ele;
      if (pts[i].ele > maxEle) maxEle = pts[i].ele;
    }
    if (i === 0 || pts[i].newSeg) {
      refEle = pts[i].ele;
      cumDists.push(totalDistM);
      continue;
    }
    const d = gpxHaversine(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
    totalDistM += d;
    if (!Number.isFinite(totalDistM) || totalDistM > 2000000 || d > 300000) {
      const err = new Error("GPX_TOO_LONG");
      err.code = "GPX_TOO_LONG";
      throw err;
    }
    cumDists.push(totalDistM);
    if (pts[i].ts !== null && pts[i - 1].ts !== null) {
      const dtSec = (pts[i].ts - pts[i - 1].ts) / 1000;
      if (dtSec > 0) {
        elapsedSec += dtSec;
        elapsedDistM += d;
        const speedMs = d / dtSec;
        if ((dtSec <= 120 && speedMs >= 0.6) || (dtSec > 120 && dtSec <= 1800 && speedMs >= 1.5)) {
          movingSec += dtSec;
          movingDistM += d;
        }
      }
    }
    const b = gpxBearing(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
    let de = 0;
    let segGain = 0;
    if (pts[i].ele !== null && pts[i - 1].ele !== null) {
      elevLegs++;
      de = pts[i].ele - pts[i - 1].ele;
      if (de > 0) rawElevGain += de;
      if (refEle !== null) {
        if (pts[i].ele - refEle >= 2.5) {
          segGain = pts[i].ele - refEle;
          smoothedElevGain += segGain;
          refEle = pts[i].ele;
        } else if (refEle - pts[i].ele >= 2.5) {
          refEle = pts[i].ele;
        }
      } else {
        refEle = pts[i].ele;
      }
    }
    segs.push({ d, b, gain: segGain, cum: totalDistM, lat: pts[i].lat, lon: pts[i].lon });
  }

  const hasElev = elevLegs >= 1;
  const effSec = movingSec >= 60 ? movingSec : (elapsedSec >= 60 ? elapsedSec : 0);
  const effDistM = movingSec >= 60 ? movingDistM : elapsedDistM;

  return {
    totalDistM,
    movingSec,
    movingDistM,
    elapsedSec,
    elapsedDistM,
    effSec,
    effDistM,
    rawElevGain,
    smoothedElevGain,
    minEle,
    maxEle,
    elevLegs,
    hasElev,
    segs,
    cumDists
  };
}

function computeGpxLoopAndFurthest(pts, totalDistM) {
  const start = pts[0], end = pts[pts.length - 1];
  const startEndGapM = gpxHaversine(start.lat, start.lon, end.lat, end.lon);
  const isLoop = totalDistM >= 300 && startEndGapM <= Math.min(2500, totalDistM * 0.15);
  let maxFromStart = 0, furthestIdx = 0;
  for (let i = 0; i < pts.length; i++) {
    const d = gpxHaversine(start.lat, start.lon, pts[i].lat, pts[i].lon);
    if (d > maxFromStart) { maxFromStart = d; furthestIdx = i; }
  }
  const furthestBearing = gpxBearing(start.lat, start.lon, pts[furthestIdx].lat, pts[furthestIdx].lon);
  return { start, end, startEndGapM, isLoop, maxFromStart, furthestIdx, furthestBearing };
}

function computeGpxElevationProfile(pts, cumDists, totalDistM, hasElev) {
  // Hoogteprofiel samples (~80 punten met lineaire interpolatie op vaste afstandsintervallen)
  const profile = [];
  if (hasElev && totalDistM > 0) {
    const steps = 80;
    let ptr = 0;
    let elevRunId = 0;
    let prevSegIdx = null;
    let hadGap = false;
    for (let s = 0; s <= steps; s++) {
      const targetD = (s / steps) * totalDistM;
      while (ptr < cumDists.length - 1 && cumDists[ptr] < targetD) ptr++;
      let e = pts[ptr].ele;
      let pLat = pts[ptr].lat, pLon = pts[ptr].lon;
      const pSegIdx = pts[ptr].segIdx ?? 0;
      if (ptr > 0 && !pts[ptr].newSeg) {
        const prevD = cumDists[ptr - 1];
        const nextD = cumDists[ptr];
        const prevE = pts[ptr - 1].ele;
        if (nextD > prevD) {
          const frac = Math.max(0, Math.min(1, (targetD - prevD) / (nextD - prevD)));
          pLat = pts[ptr - 1].lat + (pts[ptr].lat - pts[ptr - 1].lat) * frac;
          pLon = pts[ptr - 1].lon + (pts[ptr].lon - pts[ptr - 1].lon) * frac;
          if (prevE !== null && e !== null) {
            e = prevE + (e - prevE) * frac;
          } else if (frac < 1 && prevE === null) {
            e = null;
          } else if (frac > 0 && e === null) {
            e = null;
          }
        }
      }
      if (e !== null) {
        if (prevSegIdx !== null && (pSegIdx !== prevSegIdx || hadGap)) elevRunId++;
        prevSegIdx = pSegIdx;
        hadGap = false;
        profile.push({ km: targetD / 1000, ele: e, lat: pLat, lon: pLon, segIdx: elevRunId });
      } else {
        hadGap = true;
      }
    }
  }
  return profile;
}

function detectGpxClimbs(pts, cumDists, hasElev) {
  // Steilste klimmetjes (~250m venster, >= 4.5%, binnen hetzelfde segment)
  const climbs = [];
  if (hasElev) {
    // Two monotonic pointers per track segment: O(n) even for duplicate points.
    let startIdx = 0;
    while (startIdx < pts.length) {
      let endIdx = startIdx + 1;
      while (endIdx < pts.length && !pts[endIdx].newSeg) endIdx++;
      let j = startIdx + 1;
      for (let i = startIdx; i < endIdx - 1;) {
        j = Math.max(j, i + 1);
        while (j < endIdx && cumDists[j - 1] - cumDists[i] < 250) j++;
        const segD = cumDists[j - 1] - cumDists[i];
        const eStart = pts[i].ele, eEnd = pts[j - 1].ele;
        if (segD >= 150 && eStart !== null && eEnd !== null) {
          const de = eEnd - eStart;
          const grad = (de / segD) * 100;
          if (grad >= 4.5 && de >= 10) {
            climbs.push({ km: cumDists[i] / 1000, grad, gain: de, lenM: segD });
            i = j;
            continue;
          }
        }
        i++;
      }
      startIdx = endIdx;
    }
    climbs.sort((a, b) => b.grad - a.grad);
  }
  return climbs;
}

function computeGpxMapPointsAndBbox(pts, cumDists) {
  // Downsampled trackpunten voor kaartweergave (~260 punten max) + bounding box
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (const p of pts) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
  }
  const mapStep = Math.max(1, Math.floor(pts.length / 260));
  const mapPts = [];
  for (let i = 0; i < pts.length; i++) {
    if (i === 0 || i === pts.length - 1 || pts[i].newSeg || (i + 1 < pts.length && pts[i + 1].newSeg) || i % mapStep === 0) {
      mapPts.push({ lat: pts[i].lat, lon: pts[i].lon, cum: cumDists[i], segIdx: pts[i].segIdx });
    }
  }
  return { bbox: { minLat, maxLat, minLon, maxLon }, mapPts };
}

function computeGpxWindBins(segs) {
  // Richtingbehoudende wind-bins (24 tijd-/afstandsblokken × 36 richtingssectoren van 10°),
  // met oorspronkelijke koersen per sector voor exacte evaluatie op de 60°/120°-grenzen.
  if (segs.length <= 400) return null;
  const nChunks = 24;
  const chunkSize = Math.ceil(segs.length / nChunks);
  const windBins = [];
  for (let i = 0; i < segs.length; i += chunkSize) {
    const sectorD = new Float64Array(36);
    const sectorG = new Float64Array(36);
    const sectorSegs = Array.from({ length: 36 }, () => []);
    const endI = Math.min(segs.length, i + chunkSize);
    for (let j = i; j < endI; j++) {
      const s = segs[j];
      if (s.d <= 0) continue;
      const bIdx = Math.round((((s.b % 360) + 360) % 360) / 10) % 36;
      sectorD[bIdx] += s.d;
      sectorG[bIdx] += s.gain || 0;
      sectorSegs[bIdx].push({ d: s.d, b: s.b });
    }
    for (let k = 0; k < 36; k++) {
      if (sectorD[k] > 0) windBins.push({ d: sectorD[k], b: k * 10, gain: sectorG[k], exactSegs: sectorSegs[k] });
    }
  }
  return windBins;
}

function computeGpxRouteCore(pts, opts = {}) {
  const segMetrics = computeGpxSegmentsAndMetrics(pts);
  const loopInfo = computeGpxLoopAndFurthest(pts, segMetrics.totalDistM);
  const profile = computeGpxElevationProfile(pts, segMetrics.cumDists, segMetrics.totalDistM, segMetrics.hasElev);
  const climbs = detectGpxClimbs(pts, segMetrics.cumDists, segMetrics.hasElev);
  const mapInfo = computeGpxMapPointsAndBbox(pts, segMetrics.cumDists);
  const windBins = computeGpxWindBins(segMetrics.segs);

  const hasOverrideSpeed = Object.prototype.hasOwnProperty.call(opts, "overrideAvgSpeedKmh");
  const avgSpeedKmh = hasOverrideSpeed ? opts.overrideAvgSpeedKmh : (segMetrics.effSec >= 60 ? (segMetrics.effDistM / 1000) / (segMetrics.effSec / 3600) : null);
  const movingHours = Object.prototype.hasOwnProperty.call(opts, "overrideMovingHours") ? opts.overrideMovingHours : (segMetrics.effSec >= 60 ? segMetrics.effSec / 3600 : null);

  return {
    startLat: loopInfo.start.lat,
    totalDistKm: segMetrics.totalDistM / 1000,
    totalDistM: segMetrics.totalDistM,
    avgSpeedKmh,
    movingHours,
    smoothedElevGain: segMetrics.hasElev ? Math.round(segMetrics.smoothedElevGain) : null,
    rawElevGain: segMetrics.hasElev ? Math.round(segMetrics.rawElevGain) : null,
    minEle: segMetrics.hasElev ? Math.round(segMetrics.minEle) : null,
    maxEle: segMetrics.hasElev ? Math.round(segMetrics.maxEle) : null,
    hasElev: segMetrics.hasElev,
    isLoop: loopInfo.isLoop,
    startEndGapM: Math.round(loopInfo.startEndGapM),
    furthestKm: loopInfo.maxFromStart / 1000,
    furthestBearing: loopInfo.furthestBearing,
    profile,
    mapPts: mapInfo.mapPts,
    bbox: mapInfo.bbox,
    climbs: climbs.slice(0, 5),
    segs: segMetrics.segs,
    windBins
  };
}

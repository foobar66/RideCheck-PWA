// Zuivere GPX bodemtype-, gemeente- en route-modderberekeningen.
// Afhankelijkheden: gpxHaversine (public/js/gpx-geometry.js); moddermodel wordt via callback geïnjecteerd.
// Geen afhankelijkheden van DOM, vertalingen, netwerkverkeer of globale applicatiestatus.

const VB_SOIL_MUNIS = [
  ["Aarschot",50.984,4.837,"zandgrond",0.80], ["Affligem",50.905,4.112,"leem",1.12], ["Asse",50.910,4.198,"leem",1.12], ["Beersel",50.766,4.300,"leem",1.12],
  ["Begijnendijk",51.019,4.783,"zandgrond",0.80], ["Bekkevoort",50.941,4.971,"zandleem",1.00], ["Bertem",50.864,4.630,"leem",1.12], ["Bever",50.716,3.941,"leem",1.12],
  ["Bierbeek",50.829,4.759,"leem",1.12], ["Boortmeerbeek",50.980,4.573,"zandleem",1.00], ["Boutersem",50.840,4.835,"leem",1.12], ["Diest",50.985,5.051,"zandgrond",0.80],
  ["Dilbeek",50.848,4.260,"leem",1.12], ["Drogenbos",50.787,4.316,"leem",1.12], ["Geetbets",50.889,5.116,"zandleem",1.00], ["Glabbeek",50.873,4.946,"zandleem",1.00],
  ["Grimbergen",50.934,4.372,"zandleem",1.02], ["Haacht",50.977,4.637,"zandgrond",0.80], ["Halle",50.734,4.234,"leem",1.12], ["Herent",50.908,4.671,"zandleem",1.00],
  ["Hoegaarden",50.776,4.889,"leem",1.12], ["Hoeilaart",50.768,4.470,"leem",1.12], ["Holsbeek",50.920,4.755,"zandleem",1.00], ["Huldenberg",50.789,4.583,"leem",1.12],
  ["Kampenhout",50.943,4.550,"zandleem",1.00], ["Kapelle-op-den-Bos",51.012,4.357,"zandleem",1.00], ["Keerbergen",51.003,4.631,"zandgrond",0.80], ["Kortenaken",50.908,5.059,"zandleem",1.00],
  ["Kortenberg",50.888,4.541,"leem",1.12], ["Kraainem",50.861,4.467,"leem",1.12], ["Landen",50.755,5.082,"leem",1.12], ["Lennik",50.807,4.155,"leem",1.12],
  ["Leuven",50.879,4.701,"zandleem",1.00], ["Liedekerke",50.870,4.088,"leem",1.12], ["Linkebeek",50.768,4.337,"leem",1.12], ["Linter",50.838,5.033,"leem",1.12],
  ["Londerzeel",51.004,4.303,"zandleem",1.00], ["Lubbeek",50.881,4.841,"zandleem",1.00], ["Machelen",50.910,4.442,"leem",1.12], ["Meise",50.939,4.327,"leem",1.12],
  ["Merchtem",50.958,4.233,"leem",1.12], ["Opwijk",50.968,4.184,"zandleem",1.00], ["Oud-Heverlee",50.838,4.664,"zandleem",1.00], ["Overijse",50.774,4.535,"leem",1.12],
  ["Pajottegem",50.768,4.060,"leem",1.12], ["Pepingen",50.760,4.159,"leem",1.12], ["Roosdaal",50.840,4.084,"leem",1.12], ["Rotselaar",50.951,4.711,"zandgrond",0.80],
  ["Scherpenheuvel-Zichem",50.980,4.977,"zandgrond",0.80], ["Sint-Genesius-Rode",50.747,4.355,"leem",1.12], ["Sint-Pieters-Leeuw",50.779,4.244,"leem",1.12], ["Steenokkerzeel",50.911,4.509,"zandleem",1.00],
  ["Ternat",50.868,4.167,"leem",1.12], ["Tervuren",50.824,4.514,"leem",1.12], ["Tielt-Winge",50.935,4.909,"zandleem",1.00], ["Tienen",50.807,4.938,"leem",1.12],
  ["Tremelo",50.992,4.703,"zandgrond",0.80], ["Vilvoorde",50.928,4.424,"leem",1.12], ["Wemmel",50.908,4.306,"leem",1.12], ["Wezembeek-Oppem",50.840,4.494,"leem",1.12],
  ["Zaventem",50.884,4.472,"leem",1.12], ["Zemst",50.983,4.462,"zandleem",1.00], ["Zoutleeuw",50.833,5.103,"leem",1.12]
];

function findNearestGpxSoilMunicipality(lat, lon, { maxDistM = 12000, useBoundingBox = true, munis = VB_SOIL_MUNIS } = {}) {
  let best = null, bestD = Infinity;
  for (const m of munis) {
    // Outside this box no municipality can be within 12 km.
    if (useBoundingBox && (Math.abs(lat - m[1]) > 0.11 || Math.abs(lon - m[2]) > 0.18)) continue;
    const dm = gpxHaversine(lat, lon, m[1], m[2]);
    if (dm < bestD) { bestD = dm; best = m; }
  }
  if (!best || bestD > maxDistM) return null;
  return { name: best[0], lat: best[1], lon: best[2], soil: best[3], factor: best[4], distM: bestD };
}

// Bodemtype & gemeenten in Vlaams-Brabant (indien binnen 12 km van een gemeente)
function computeGpxSoilCoverage(segs, totalDistM, munisList = VB_SOIL_MUNIS) {
  const muniMap = new Map();
  let inVbDistM = 0;
  let loamDistM = 0, sandyLoamDistM = 0, sandDistM = 0;
  for (const seg of segs) {
    const nearest = findNearestGpxSoilMunicipality(seg.lat, seg.lon, { maxDistM: 12000, useBoundingBox: true, munis: munisList });
    if (nearest) {
      inVbDistM += seg.d;
      if (nearest.soil === "leem") loamDistM += seg.d;
      else if (nearest.soil === "zandleem") sandyLoamDistM += seg.d;
      else sandDistM += seg.d;
      const cur = muniMap.get(nearest.name) || { name: nearest.name, soil: nearest.soil, factor: nearest.factor, distM: 0 };
      cur.distM += seg.d;
      muniMap.set(nearest.name, cur);
    }
  }
  const munis = Array.from(muniMap.values()).sort((a, b) => b.distM - a.distM);
  const soilCoverage = totalDistM > 0 ? inVbDistM / totalDistM : 0;
  return {
    munis,
    soilCoverage,
    loamPct: inVbDistM > 0 ? Math.round((loamDistM / inVbDistM) * 100) : 0,
    sandyLoamPct: inVbDistM > 0 ? Math.round((sandyLoamDistM / inVbDistM) * 100) : 0,
    sandPct: inVbDistM > 0 ? Math.round((sandDistM / inVbDistM) * 100) : 0
  };
}

function buildGpxMudAnchors(gpx, munisList = VB_SOIL_MUNIS) {
  if (!gpx || !Array.isArray(gpx.segs) || !gpx.segs.length || !gpx.totalDistKm) return [];
  const nSegs = Math.max(3, Math.min(6, Math.round(gpx.totalDistKm / 15) + 1));
  const anchors = [];
  for (let k = 0; k < nSegs; k++) {
    const kmStart = (k / nSegs) * gpx.totalDistKm;
    const kmEnd = ((k + 1) / nSegs) * gpx.totalDistKm;
    const targetM = ((kmStart + kmEnd) / 2) * 1000;
    let pick = gpx.segs[gpx.segs.length - 1];
    for (const seg of gpx.segs) {
      if (seg.cum >= targetM) { pick = seg; break; }
    }
    const nearest = findNearestGpxSoilMunicipality(pick.lat, pick.lon, { maxDistM: 12000, useBoundingBox: false, munis: munisList });
    const soilType = nearest ? nearest.soil : "zandleem";
    const soilFactor = nearest ? nearest.factor : 1.0;
    const muniName = nearest ? nearest.name : null;
    anchors.push({
      kmStart, kmEnd,
      lat: Math.round(pick.lat * 10000) / 10000,
      lon: Math.round(pick.lon * 10000) / 10000,
      soilType, soilFactor, muniName
    });
  }
  return anchors;
}

function computeGpxMudProfile(anchors, hourlyList, startTimeIso, estHours, computeMudAtIndex) {
  if (!Array.isArray(anchors) || !Array.isArray(hourlyList) || typeof computeMudAtIndex !== "function") return null;
  const n = Math.min(anchors.length, hourlyList.length);
  if (n < 2) return null;

  const segResults = [];
  for (let k = 0; k < n; k++) {
    const a = anchors[k];
    const h = hourlyList[k]?.hourly;
    const times = h?.time || [];
    if (!times.length) continue;
    let baseIdx = times.indexOf(startTimeIso);
    if (baseIdx < 0) {
      baseIdx = times.findIndex(t => t >= startTimeIso);
      if (baseIdx < 0) baseIdx = times.length - 1;
    }
    const durHours = (typeof estHours === "number" && Number.isFinite(estHours) && estHours > 0) ? estHours : 2;
    const hourOffset = Math.round(((k + 0.5) / n) * durHours);
    const passIdx = baseIdx + hourOffset;
    if (passIdx < 0 || passIdx >= times.length) continue;
    const m = computeMudAtIndex(h, passIdx, a.soilFactor, a.soilType || "zandleem");
    if (!m) continue;
    segResults.push({
      ...a,
      score: m.score,
      color: m.color,
      rain72h: m.rain_72h_mm,
      frozen: Boolean(m.frozen && m.score >= 35),
      thawMud: Boolean(m.thaw_mud)
    });
  }
  if (!segResults.length) return null;

  const worstSeg = segResults.reduce((w, s) => (s.score > w.score ? s : w), segResults[0]);
  const minScore = Math.min(...segResults.map(s => s.score));
  const showPeakNote = worstSeg.score >= 55 || (worstSeg.score - minScore >= 12);
  return { segResults, worstSeg, minScore, showPeakNote };
}

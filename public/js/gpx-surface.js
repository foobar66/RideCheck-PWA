// Zuivere GPX polyline6-encoding en wegdeksampling voor /api/surface.
// Geen afhankelijkheden van DOM, vertalingen, globale applicatiestatus of andere modules.

function encodePolyline6(segList) {
  let out = "", prevLat = 0, prevLon = 0;
  for (const p of segList) {
    const iLat = Math.round(p.lat * 1e6);
    const iLon = Math.round(p.lon * 1e6);
    for (let v of [iLat - prevLat, iLon - prevLon]) {
      v = v < 0 ? ~(v << 1) : (v << 1);
      while (v >= 0x20) {
        out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
        v >>>= 5;
      }
      out += String.fromCharCode(v + 63);
    }
    prevLat = iLat;
    prevLon = iLon;
  }
  return out;
}

// ~250 gelijkmatig verdeelde punten per segment (polyline6, gescheiden door ',') voor /api/surface
// 2-staps budgetverdeling: eerst 2 per segment, daarna rest proportioneel (garandeert totaal <= 250)
function computeGpxSurfaceSampling(pts) {
  const segGroups = [];
  for (const p of pts) {
    if (!segGroups.length || p.newSeg) segGroups.push([]);
    segGroups[segGroups.length - 1].push(p);
  }
  const allValidSegGroups = segGroups.filter(g => g.length >= 2);
  const validSegGroups = allValidSegGroups.slice(0, 12);
  const surfaceTruncatedSegs = Math.max(0, allValidSegGroups.length - validSegGroups.length);
  const totalSegPts = validSegGroups.reduce((acc, g) => acc + g.length, 0) || 1;
  const maxBudget = Math.min(250, totalSegPts);
  const quotas = validSegGroups.map(() => 2);
  let remBudget = Math.max(0, maxBudget - quotas.length * 2);
  const totalExtraCap = validSegGroups.reduce((acc, g) => acc + Math.max(0, g.length - 2), 0);
  if (remBudget > 0 && totalExtraCap > 0) {
    for (let idx = 0; idx < validSegGroups.length; idx++) {
      const cap = Math.max(0, validSegGroups[idx].length - 2);
      const add = Math.min(cap, Math.floor((cap / totalExtraCap) * remBudget));
      quotas[idx] += add;
    }
    let used = quotas.reduce((a, b) => a + b, 0);
    for (let idx = 0; used < maxBudget && idx < validSegGroups.length; idx++) {
      if (quotas[idx] < validSegGroups[idx].length) {
        quotas[idx] += 1;
        used += 1;
      }
    }
  }
  const surfaceSegStrs = validSegGroups.map((g, idx) => {
    const quota = quotas[idx];
    const list = [];
    for (let i = 0; i < quota; i++) {
      list.push(g[Math.round((i * (g.length - 1)) / Math.max(1, quota - 1))]);
    }
    return encodePolyline6(list);
  });
  const surfacePts = surfaceSegStrs.join(",");
  return { surfacePts, surfaceTruncatedSegs };
}

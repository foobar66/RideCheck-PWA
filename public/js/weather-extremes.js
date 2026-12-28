// Zuivere helper voor temperatuur- en windextremen over een reeks rit-uurslots (zonder 10°C-fallback voor UI).
// Geen afhankelijkheden van DOM, vertalingen, applicatiestatus of andere helpers.

function getRideWeatherExtremes(slots) {
  const list = Array.isArray(slots) ? slots : [];
  const validTemps = list
    .map(s => s?.temp_c)
    .filter(t => typeof t === "number" && Number.isFinite(t));
  let maxWind = 0;
  let maxGust = 0;
  let hasWind = false;
  let hasGust = false;
  let missingWind = false;
  let missingGust = false;
  let missingHumidity = false;
  for (const s of list) {
    const w = s?.wind?.speed_kmh;
    if (typeof w === "number" && Number.isFinite(w)) {
      hasWind = true;
      if (w > maxWind) maxWind = w;
    } else {
      missingWind = true;
    }
    const g = s?.wind?.gusts_kmh;
    if (typeof g === "number" && Number.isFinite(g)) {
      hasGust = true;
      if (g > maxGust) maxGust = g;
    } else {
      missingGust = true;
    }
    const h = s?.humidity_pct;
    if (typeof h !== "number" || !Number.isFinite(h)) {
      missingHumidity = true;
    }
  }
  return {
    minTemp: validTemps.length ? Math.min(...validTemps) : null,
    maxTemp: validTemps.length ? Math.max(...validTemps) : null,
    missingTemp: validTemps.length < list.length,
    hasWind,
    hasGust,
    missingWind,
    missingGust,
    missingHumidity,
    maxWind,
    maxGust,
  };
}

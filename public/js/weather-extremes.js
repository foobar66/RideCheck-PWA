// Zuivere helper voor temperatuur- en windextremen over een reeks rit-uurslots (zonder 10°C-fallback voor UI).
// Geen afhankelijkheden van DOM, vertalingen, applicatiestatus of andere helpers.

function getRideWeatherExtremes(slots) {
  const list = Array.isArray(slots) ? slots : [];
  const validTemps = list
    .map(s => s?.temp_c)
    .filter(t => typeof t === "number" && Number.isFinite(t));
  let maxWind = 0;
  let maxGust = 0;
  for (const s of list) {
    const w = s?.wind?.speed_kmh;
    if (typeof w === "number" && Number.isFinite(w) && w > maxWind) maxWind = w;
    const g = s?.wind?.gusts_kmh;
    if (typeof g === "number" && Number.isFinite(g) && g > maxGust) maxGust = g;
  }
  return {
    minTemp: validTemps.length ? Math.min(...validTemps) : null,
    maxTemp: validTemps.length ? Math.max(...validTemps) : null,
    missingTemp: validTemps.length < list.length,
    maxWind,
    maxGust,
  };
}

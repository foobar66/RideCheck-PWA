// Zuivere zonnestand-, declinatie- en burgerlijke-schemeringsberekeningen.
// Geen afhankelijkheden van DOM, vertalingen, applicatiestatus of andere helpers.

function dayOfYearFromStr(dateStr) {
  if (typeof dateStr !== "string" || dateStr.length < 10) return 172;
  const y = Number(dateStr.slice(0, 4));
  const m = Number(dateStr.slice(5, 7));
  const d = Number(dateStr.slice(8, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return 172;
  const t0 = Date.UTC(y, 0, 0);
  const t1 = Date.UTC(y, m - 1, d);
  return Math.max(1, Math.min(366, Math.round((t1 - t0) / 86400000)));
}

function solarDeclinationRad(dateStr) {
  const n = dayOfYearFromStr(dateStr);
  return (23.44 * Math.PI / 180) * Math.sin((2 * Math.PI * (284 + n)) / 365);
}

function validLatitude(lat) {
  return typeof lat === "number" && Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : null;
}

function computeCivilTwilight(dateStr, srMin, ssMin, lat) {
  const latNum = validLatitude(lat);
  if (latNum === null || !Number.isFinite(srMin) || !Number.isFinite(ssMin) || ssMin <= srMin) return null;
  const phi = latNum * Math.PI / 180;
  const decl = solarDeclinationRad(dateStr);
  const cosPhiCosD = Math.cos(phi) * Math.cos(decl);
  if (Math.abs(cosPhiCosD) < 1e-6) return null;
  const sinPhiSinD = Math.sin(phi) * Math.sin(decl);
  const cosH = (altDeg) => (Math.sin(altDeg * Math.PI / 180) - sinPhiSinD) / cosPhiCosD;
  const cSun = cosH(-0.833);
  const cCiv = cosH(-6.0);
  if (cSun < -1 || cSun > 1 || cCiv < -1 || cCiv > 1) return null;
  const hSunDeg = Math.acos(cSun) * 180 / Math.PI;
  const hCivDeg = Math.acos(cCiv) * 180 / Math.PI;
  const twilightMins = Math.round(((hCivDeg - hSunDeg) / 15) * 60);
  if (twilightMins < 15 || twilightMins > 90) return null;
  const dawnMin = srMin - twilightMins;
  const duskMin = ssMin + twilightMins;
  if (dawnMin < 0 || duskMin >= 1440) return null;
  return { dawnMin, duskMin, twilightMins };
}

function computeSolarPosition(dateStr, localMin, srMin, ssMin, lat) {
  const latNum = validLatitude(lat);
  if (latNum === null || !Number.isFinite(localMin) || !Number.isFinite(srMin) || !Number.isFinite(ssMin) || ssMin <= srMin) return null;
  const phi = latNum * Math.PI / 180;
  const decl = solarDeclinationRad(dateStr);
  const solarNoonMin = (srMin + ssMin) / 2;
  const hourAngleRad = (((localMin - solarNoonMin) / 60) * 15) * Math.PI / 180;
  const sinAlt = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(hourAngleRad);
  const altDeg = Math.asin(Math.max(-1, Math.min(1, sinAlt))) * 180 / Math.PI;
  const y = -Math.cos(decl) * Math.sin(hourAngleRad);
  const x = Math.sin(decl) * Math.cos(phi) - Math.cos(decl) * Math.sin(phi) * Math.cos(hourAngleRad);
  const azDeg = ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
  return { altDeg, azDeg };
}

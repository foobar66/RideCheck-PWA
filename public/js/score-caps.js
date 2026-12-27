// Zuivere WMO-ernstcontroles en scoreplafond-helpers voor Offroad en Onroad.
// Geen afhankelijkheden van DOM, vertalingen, applicatiestatus of andere helpers.

// Centrale WMO-ernstcontroles: bij geldige numerieke WMO-code beslist de code,
// alleen bij ontbrekende code valt onweer terug op het icoon.
function isThunderstorm(weather) {
  if (typeof weather?.code === "number" && Number.isFinite(weather.code) && weather.code >= 0) {
    return weather.code >= 95;
  }
  return weather?.icon === "⛈️";
}

function isFreezingPrecipitation(weather) {
  const code = Number(weather?.code);
  return Number.isFinite(code) && (code === 56 || code === 57 || code === 66 || code === 67);
}

function getSevereWeatherFlags(slots) {
  let hasThunder = false;
  let hasFreezing = false;
  for (const sl of (Array.isArray(slots) ? slots : [])) {
    if (isThunderstorm(sl?.weather)) hasThunder = true;
    else if (isFreezingPrecipitation(sl?.weather)) hasFreezing = true;
  }
  return { hasThunder, hasFreezing };
}

function getSevereWeatherCap(slots) {
  const { hasThunder, hasFreezing } = getSevereWeatherFlags(slots);
  if (hasThunder) return { limit: 25, reason: "thunder" };
  if (hasFreezing) return { limit: 35, reason: "freezing" };
  return null;
}

function getOffroadScoreCap(mudScore, isWet) {
  if (mudScore >= 40) return { limit: 59, reason: "mud40" };
  if (isWet) return { limit: 59, reason: "rain" };
  if (mudScore >= 20) return { limit: 79, reason: "mud20" };
  if (mudScore >= 10) return { limit: 89, reason: "mud10" };
  return null;
}

function getRoadSurfaceCap(level) {
  if (level === "wet" || level === "puddles" || level === "icy") {
    return { limit: 68, reason: "wet" };
  }
  if (level && level !== "dry") {
    return { limit: 79, reason: "damp" };
  }
  return null;
}

function getRideRainCap(isWet) {
  return isWet ? { limit: 58, reason: "rain" } : null;
}

function getDayRainCap(dayRain) {
  if (typeof dayRain !== "number" || !Number.isFinite(dayRain)) return null;
  if (dayRain >= 1.0) return { limit: 85, reason: "dayRain1" };
  if (dayRain >= 0.5) return { limit: 90, reason: "dayRain05" };
  return null;
}

// Zuivere scoreaftrek-helpers gedeeld door Offroad- en Onroad-scoreberekeningen.
// Geen afhankelijkheden van DOM, vertalingen, applicatiestatus of andere helpers.

function computeRideRainPenalty(rainTotal, rideType) {
  const isOffroad = rideType === "offroad";
  const factor = isOffroad ? 12 : 14;
  const maxPenalty = isOffroad ? 30 : 35;
  const rain = (typeof rainTotal === "number" && Number.isFinite(rainTotal) && rainTotal > 0) ? rainTotal : 0;
  const raw = rain * factor;
  return {
    factor,
    maxPenalty,
    raw,
    penalty: Math.min(maxPenalty, Math.round(raw)),
  };
}

function computeRideWindPenalty(maxWind, rideType) {
  const isOffroad = rideType === "offroad";
  const threshold = isOffroad ? 22 : 14;
  const factor = isOffroad ? 0.7 : 0.8;
  const maxPenalty = isOffroad ? 18 : 22;
  const wind = (typeof maxWind === "number" && Number.isFinite(maxWind) && maxWind > 0) ? maxWind : 0;
  const raw = Math.max(0, wind - threshold) * factor;
  return {
    threshold,
    factor,
    maxPenalty,
    raw,
    penalty: Math.min(maxPenalty, Math.round(raw)),
  };
}

function computeRideGustPenalty(maxGust, rideType) {
  const threshold = 45;
  const active = typeof maxGust === "number" && Number.isFinite(maxGust) && maxGust >= threshold;
  return {
    threshold,
    active,
    penalty: active ? (rideType === "offroad" ? 10 : 12) : 0,
  };
}

function computeCommonRidePenalties({
  minTemp, darkWin, missingTemp, missingPrecip, missingWind, missingGust, missingHumidity
} = {}) {
  return {
    cold: typeof minTemp === "number" && Number.isFinite(minTemp) && minTemp < 2 ? 10 : 0,
    darkness: darkWin === true ? 10 : 0,
    missingTemp: Boolean(missingTemp) ? 25 : 0,
    missingPrecip: Boolean(missingPrecip) ? 15 : 0,
    missingWind: Boolean(missingWind) ? 10 : 0,
    missingGust: Boolean(missingGust) ? 5 : 0,
    missingHumidity: Boolean(missingHumidity) ? 5 : 0,
  };
}

// Zuivere asfalt- en wegdekberekeningen (droogfactor en 7-niveaus wegdekclassificatie).
// Geen afhankelijkheden van DOM, vertalingen, applicatiestatus of andere helpers.

// Zuivere droogfactorberekening op basis van zon, wind, temperatuur en luchtvochtigheid
// (in koud/vochtig winterweer droogt asfalt veel trager dan in de zomer).
function computeAsphaltDrying({ solar, wind, temp, hum, r3, r6 }) {
  const solarTerm = solar >= 220 ? 0.9 : solar >= 100 ? 0.45 : 0.0;
  const windTerm = wind >= 18 ? 0.5 : wind >= 10 ? 0.25 : 0.0;
  const tempFactor = temp < 5 ? 0.25 : temp < 10 ? 0.45 : temp < 16 ? 0.75 : 1.0;
  const humFactor = hum >= 95 ? 0.0 : hum >= 90 ? 0.10 : hum >= 82 ? 0.40 : hum >= 72 ? 0.70 : 1.0;
  const dryRate = (solarTerm + windTerm) * tempFactor * humFactor;
  return {
    solarTerm,
    windTerm,
    tempFactor,
    humFactor,
    dryRate,
    effR3: Math.max(0, r3 - dryRate * 0.5),
    effR6: Math.max(0, r6 - dryRate),
  };
}

// Zuivere wegdekclassificatie (strafpunten exclusief mist) in vaste prioriteitsvolgorde.
function classifyAsphalt({
  pNow, r3, r6, r12, r24,
  effR3, effR6,
  temp, hum, solar, wind,
  heavyDrizzle, lightDrizzle,
  hasPrecipNow, hasRecentRain
}) {
  if (temp <= 1.0) {
    if (pNow >= 0.05) return { level: "icy", roadPenalty: 55, wetness: 90, reason: "icyPrecip" };
    if (effR3 >= 0.15) return { level: "icy", roadPenalty: 55, wetness: 90, reason: "icyEffR3" };
    if (effR6 >= 0.3) return { level: "icy", roadPenalty: 55, wetness: 90, reason: "icyEffR6" };
    if (hum >= 90) return { level: "icy", roadPenalty: 55, wetness: 90, reason: "icyHumidity" };
    if (lightDrizzle || heavyDrizzle) return { level: "icy", roadPenalty: 55, wetness: 90, reason: "icyDrizzle" };
  }
  if (pNow >= 0.5) return { level: "puddles", roadPenalty: 40, wetness: 80, reason: "puddlesPrecip" };
  if (effR3 >= 1.5) return { level: "puddles", roadPenalty: 40, wetness: 80, reason: "puddlesEffR3" };
  if (effR6 >= 3.0) return { level: "puddles", roadPenalty: 40, wetness: 80, reason: "puddlesEffR6" };

  if (pNow >= 0.1) return { level: "wet", roadPenalty: 32, wetness: 55, reason: "wetPrecip" };
  if (effR3 >= 0.3) return { level: "wet", roadPenalty: 32, wetness: 55, reason: "wetEffR3" };
  if (effR6 >= 1.0) return { level: "wet", roadPenalty: 32, wetness: 55, reason: "wetEffR6" };
  if (heavyDrizzle && hum >= 85) return { level: "wet", roadPenalty: 32, wetness: 55, reason: "wetDrizzle" };
  if (hum >= 93 && temp < 10 && (r6 >= 0.4 || r12 >= 1.0)) return { level: "wet", roadPenalty: 32, wetness: 55, reason: "wetSaturated" };
  if ((r24 >= 5.0 && temp < 10 && hum >= 78) || (r24 >= 3.0 && temp < 6 && hum >= 82)) {
    return { level: "wet", roadPenalty: 32, wetness: 55, reason: "wetDayRain" };
  }

  if (effR6 >= 0.35) return { level: "damp", roadPenalty: 14, wetness: 42, reason: "damp14EffR6" };
  if (heavyDrizzle) return { level: "damp", roadPenalty: 14, wetness: 42, reason: "damp14HeavyDrizzle" };
  if (lightDrizzle && hum >= 88) return { level: "damp", roadPenalty: 14, wetness: 42, reason: "damp14LightDrizzle" };
  if (r6 >= 0.4 && hum >= 82 && temp < 12) return { level: "damp", roadPenalty: 14, wetness: 42, reason: "damp14Rain6" };
  if (r12 >= 0.8 && temp < 10 && hum >= 85) return { level: "damp", roadPenalty: 14, wetness: 42, reason: "damp14Rain12" };
  if (hum >= 93 && solar < 100 && (r6 >= 0.2 || r12 >= 0.6 || r24 >= 2.0)) {
    return { level: "damp", roadPenalty: 14, wetness: 42, reason: "damp14Saturated" };
  }

  if (pNow >= 0.05) return { level: "damp", roadPenalty: 10, wetness: 30, reason: "damp10Precip" };
  if (effR3 >= 0.1) return { level: "damp", roadPenalty: 10, wetness: 30, reason: "damp10EffR3" };
  if (effR6 >= 0.2) return { level: "damp", roadPenalty: 10, wetness: 30, reason: "damp10EffR6" };
  if (lightDrizzle) return { level: "damp", roadPenalty: 10, wetness: 30, reason: "damp10Drizzle" };
  if (r12 >= 0.4 && temp < 12 && hum >= 78) return { level: "damp", roadPenalty: 10, wetness: 30, reason: "damp10Rain12" };
  if (
    (r24 >= 0.8 && temp < 10 && hum >= 85) ||
    (r24 >= 1.5 && temp < 8 && hum >= 65) ||
    (r24 >= 2.0 && temp < 12 && hum >= 72) ||
    (r24 >= 4.0 && temp < 10)
  ) {
    return { level: "damp", roadPenalty: 10, wetness: 30, reason: "damp10Rain24" };
  }
  if (hum >= 95 && solar < 80 && (r24 >= 0.2 || r12 >= 0.1)) {
    return { level: "damp", roadPenalty: 10, wetness: 30, reason: "damp10Saturated" };
  }
  if (hum >= 97 && solar < 80 && wind < 12) {
    return { level: "damp", roadPenalty: 10, wetness: 30, reason: "damp10Dew" };
  }

  if (!hasPrecipNow && !hasRecentRain) {
    return { level: "unknown", roadPenalty: 0, wetness: 0, reason: "missingData" };
  }
  return { level: "dry", roadPenalty: 0, wetness: 8, reason: "dry" };
}

// Zuivere asfalt-metrics: invoervalidatie/normalisatie, droogcapaciteit, wegdekclassificatie en miststraf
// (zonder vertalingen, UI-labels of trigger-teksten).
function computeAsphaltMetrics(slot) {
  // 1. Invoer valideren & normaliseren
  const finNum = (v, fb) => (typeof v === "number" && Number.isFinite(v) ? v : fb);
  const hasPrecipNow = typeof slot?.precip_mm === "number" && Number.isFinite(slot.precip_mm);
  const hasRecentRain = (typeof slot?.mud?.rain_3h_mm === "number" && Number.isFinite(slot.mud.rain_3h_mm))
    || (typeof slot?.mud?.rain_6h_mm === "number" && Number.isFinite(slot.mud.rain_6h_mm))
    || (typeof slot?.mud?.rain_24h_mm === "number" && Number.isFinite(slot.mud.rain_24h_mm));
  const pNow = finNum(slot?.precip_mm, 0);
  const r3 = finNum(slot?.mud?.rain_3h_mm, 0);
  const r6 = finNum(slot?.mud?.rain_6h_mm, 0);
  const r12 = finNum(slot?.mud?.rain_12h_mm, finNum(slot?.mud?.rain_24h_mm, 0));
  const r24 = finNum(slot?.mud?.rain_24h_mm, 0);
  const temp = finNum(slot?.temp_c, 10);
  const hum = finNum(slot?.humidity_pct, 70);
  const solar = finNum(slot?.solar_wm2, 0);
  const wind = finNum(slot?.wind?.speed_kmh, 0);
  const vis = finNum(slot?.visibility_m, 10000);
  const rawWmo = slot?.weather?.code;
  const wmo = (typeof rawWmo === "number" && Number.isFinite(rawWmo)) ? rawWmo : -1;
  const heavyDrizzle = wmo === 53 || wmo === 55 || wmo === 56 || wmo === 57;
  const lightDrizzle = wmo === 51;

  // 2. Droogcapaciteit en restvocht
  const {
    solarTerm, windTerm, tempFactor, humFactor, dryRate, effR3, effR6
  } = computeAsphaltDrying({ solar, wind, temp, hum, r3, r6 });

  // 3. Wegdekclassificatie (exclusief mist)
  const { level, roadPenalty, wetness, reason } = classifyAsphalt({
    pNow, r3, r6, r12, r24,
    effR3, effR6,
    temp, hum, solar, wind,
    heavyDrizzle, lightDrizzle,
    hasPrecipNow, hasRecentRain
  });

  // 4. Miststraf berekenen
  const fogPenalty = vis < 500 ? 12 : vis < 1000 ? 6 : 0;

  return {
    level,
    penalty: roadPenalty + fogPenalty,
    wetness,
    heavyDrizzle,
    breakdown: {
      pNow, r3, r6, r12, r24,
      temp, hum, solar, wind, vis, wmo,
      solarTerm, windTerm, tempFactor, humFactor,
      dryRate, effR3, effR6,
      fogPenalty, roadPenalty, reason
    }
  };
}

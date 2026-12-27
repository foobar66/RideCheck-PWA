/**
 * @fileoverview RideCheck Client-Side Weather & Scoring Engine.
 *
 * 1-op-1 geport vanuit `ride_check.scm` voor de hybride Cloudflare Workers + PWA architectuur.
 * Draait rechtstreeks in de browser als ES-module (`public/engine.js`) en bouwt de volledige
 * payload met weer, modderindex, asfalt-droging, windadvies, luchtkwaliteit, pollen en
 * ritscores (Offroad & Onroad) die door `public/app.js` / `public/index.html` wordt getoond.
 *
 * ============================================================================
 * GEDETAILLEERD OVERZICHT VAN DE PIPELINE (NEDERLANDS)
 * ============================================================================
 *
 * 1. Constanten & Weermodellen (regels ~27–115)
 *    - `OPEN_METEO_URL`, `OPEN_METEO_AQ_URL`, `OPEN_METEO_GEOCODE_URL`: directe endpoints.
 *    - Binnen Europa (`34..72° N`, `-15..35° E`) gebruikt de engine `EUROPE_CONSENSUS_MODELS`
 *      (KNMI Harmonie, Météo-France AROME, ICON-EU, ECMWF IFS 0.25°). Daarbuiten valt hij
 *      terug op `GLOBAL_CONSENSUS_MODELS` (GFS, ICON-Global, ECMWF, GEM).
 *    - `WMO_TABLE` vertaalt numerieke WMO-weercodes naar leesbare beschrijvingen/iconen.
 *    - `POLLEN_LEVEL_META` koppelt pollenconcentraties aan ernst-niveaus en kleuren.
 *
 * 2. Wiskunde-, Geo- en Tijdzone-hulpfuncties (regels ~117–308)
 *    - Veilige conversies en afrondingen (`safeFloat`, `roundDec`, `roundInt`, `vecRefSafe`).
 *    - `geoDistKm` berekent hemelsbrede afstand (Haversine) in kilometer.
 *    - `getNowPartsForTimeZone` bepaalt de actuele lokale datum en uur in de IANA-tijdzone
 *      van de gekozen locatie (bv. `Europe/Brussels`), onafhankelijk van de systeemtijd.
 *    - `resolveRadarDate` koppelt een Buienradar `HH:MM`-tijdstip aan gisteren/vandaag/morgen
 *      rond middernacht.
 *
 * 3. Upstream Data Fetchers (regels ~310–510)
 *    - Haalt parallel data op bij Open-Meteo (uur- & dagverwachting, multi-model neerslag,
 *      luchtkwaliteit & pollen).
 *    - Binnen de Benelux wordt 5-minuten radar opgehaald via de Worker-proxy `/api/buienradar`
 *      (buiten de Benelux via Open-Meteo 15-minuten nowcast).
 *    - Binnen België worden actuele KMI-waarnemingen opgehaald via `/api/kmi-obs`.
 *
 * 4. KMI-waarnemingen & Luchtkwaliteit (regels ~512–722)
 *    - `applyKmiObservations` overschrijft het dichtstbijzijnde uurslot rond `nowStr` met
 *      échte metingen (temperatuur, wind, neerslag) voor hogere nauwkeurigheid in België.
 *    - `classifyEaqi` en `buildAirQualityMap` zetten de European Air Quality Index (EAQI)
 *      en pollenwaarden (gras, berk, els, bijvoet, ambrosia, olijf) om in een lookup-map per uur.
 *
 * 5. Multi-Model Consensus (`applyMultiModelConsensus`, regels ~723–992)
 *    - Combineert de 4 weermodellen per toekomstig uurslot tot een robuuste neerslag-
 *      verwachting (mediaan/gewogen blend) en telt hoeveel modellen regen voorspellen.
 *    - Voor de korte termijn (volgende 2 uur) wordt ook de radar-nowcast meegenomen.
 *    - Belangrijk: historische neerslag (gebruikt voor de modderindex) wordt NIET overschreven.
 *
 * 6. Windadvies, Onzekerheid, Modderindex & Asfalt-droging (regels ~993–1389)
 *    - `computeWindAdvice`: geeft advies voor de heen- en terugweg (tegenwind heen, rugwind
 *      terug) op basis van de dominante windrichting tijdens het gekozen ritvenster.
 *    - `computeModelUncertaintyPenalty`: geeft een lichte straf wanneer de 4 weermodellen het
 *      sterk oneens zijn over neerslag.
 *    - `slotAsphaltPenalty`: modelleert hoe nat asfalt blijft (regen in voorbije uren,
 *      verdamping/ET0, temperatuur en luchtvochtigheid).
 *    - `computeWindowOffroadScore` / `computeWindowOnroadScore`: berekenen een score (0–100)
 *      voor aaneengesloten ritvensters van 1–4 uur, inclusief daglichtcheck (`slotWindowDark`).
 *
 * 7. Payload Builder & Publieke API (regels ~1390–einde)
 *    - `pickDaytimeWeather` kiest een representatief weertype voor de 5-daagse samenvatting.
 *    - `BE_ANCHOR_TOWNS` bevat Belgische referentieplaatsen voor snelle geo-matching.
 *    - `buildLocationPayload` bundelt alle uurslots, 5-daags overzicht, 48u regenhistorie
 *      en de beste ritvensters tot één gestructureerd object voor de UI.
 *    - Publieke exports: `geocodeLocations()` en `buildRideCheckPayload()`.
 *
 * ============================================================================
 * VERKLARENDE AFKORTINGENLIJST (NL)
 * ============================================================================
 * - AQI / EAQI: (European) Air Quality Index — luchtkwaliteitsindex (0–100+).
 * - PM2.5 / PM10: fijnstofdeeltjes kleiner dan respectievelijk 2,5 µm en 10 µm.
 * - ET0: referentie-verdamping (evapotranspiratie in mm), maat voor hoe snel de bodem droogt.
 * - WMO: World Meteorological Organization — standaard weercode-tabel (bv. 0 = helder, 61 = regen).
 * - NWP: Numerical Weather Prediction — computergestuurde weermodellen (bv. KNMI, ECMWF, ICON).
 * - Bft: Beaufort — windkracht-schaal (0 = windstil, 12 = orkaan).
 * - IANA: internationale tijdzone-naamgeving (bv. `Europe/Brussels`).
 * - ISO: standaard datum/tijd-notatie (`YYYY-MM-DDTHH:MM`).
 * - KMI: Koninklijk Meteorologisch Instituut van België.
 * - KNMI: Koninklijk Nederlands Meteorologisch Instituut (Harmonie-model).
 * - ECMWF: European Centre for Medium-Range Weather Forecasts (IFS-model).
 * - ICON / GFS / GEM / AROME: internationale weermodellen (Duitsland, VS, Canada, Frankrijk).
 * - PWA: Progressive Web App — installeerbare webapp die ook offline kan werken.
 */

const OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";
const OPEN_METEO_AQ_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
const OPEN_METEO_GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";

const EUROPE_CONSENSUS_MODELS = [
  "knmi_seamless",
  "meteofrance_seamless",
  "icon_eu",
  "ecmwf_ifs025",
];

const GLOBAL_CONSENSUS_MODELS = [
  "gfs_seamless",
  "icon_global",
  "ecmwf_ifs025",
  "gem_seamless",
];

const CONSENSUS_SHORT_NAMES = {
  knmi_seamless: "knmi",
  meteofrance_seamless: "arome",
  icon_eu: "icon",
  icon_global: "icon",
  ecmwf_ifs025: "ecmwf",
  gfs_seamless: "gfs",
  gem_seamless: "gem",
};

/**
 * `true` if `(lat, lon)` falls within the European high-resolution domain
 * (`34..72 N`, `-15..35 E`), selecting `EUROPE_CONSENSUS_MODELS` instead of global models.
 */
function inEuropeConsensusZone(lat, lon) {
  return lat >= 34.0 && lat <= 72.0 && lon >= -15.0 && lon <= 35.0;
}

/** Select 4-model Open-Meteo precipitation consensus set for a given coordinate. */
function getConsensusModelsForLocation(lat, lon) {
  return inEuropeConsensusZone(lat, lon) ? EUROPE_CONSENSUS_MODELS : GLOBAL_CONSENSUS_MODELS;
}

/** windrichtingen */
const COMPASS_16 = [
  "N", "NNO", "NO", "ONO",
  "O", "OZO", "ZO", "ZZO",
  "Z", "ZZW", "ZW", "WZW",
  "W", "WNW", "NW", "NNW",
];

const WMO_TABLE = {
  0: { text: "Helder", icon: "☀️" },
  1: { text: "Licht bewolkt", icon: "🌤️" },
  2: { text: "Half bewolkt", icon: "⛅" },
  3: { text: "Bewolkt", icon: "☁️" },
  45: { text: "Mist", icon: "🌫️" },
  48: { text: "Rijpmist", icon: "🌫️" },
  51: { text: "Lichte motregen", icon: "🌦️" },
  53: { text: "Motregen", icon: "🌦️" },
  55: { text: "Dichte motregen", icon: "🌧️" },
  56: { text: "Ijzel / motregen", icon: "🌧️" },
  57: { text: "Zware ijzel", icon: "🌧️" },
  61: { text: "Lichte regen", icon: "🌧️" },
  63: { text: "Matige regen", icon: "🌧️" },
  65: { text: "Zware regen", icon: "🌧️" },
  66: { text: "Aanvriezende regen", icon: "🌧️" },
  67: { text: "Zware aanvriezende regen", icon: "🌧️" },
  71: { text: "Lichte sneeuw", icon: "🌨️" },
  73: { text: "Matige sneeuw", icon: "🌨️" },
  75: { text: "Zware sneeuw", icon: "❄️" },
  77: { text: "Sneeuwkorrels", icon: "🌨️" },
  80: { text: "Lichte buien", icon: "🌦️" },
  81: { text: "Matige buien", icon: "🌧️" },
  82: { text: "Hevige buien", icon: "🌧️" },
  85: { text: "Sneeuwbuien", icon: "🌨️" },
  86: { text: "Zware sneeuwbuien", icon: "❄️" },
  95: { text: "Onweer", icon: "⛈️" },
  96: { text: "Onweer met hagel", icon: "⛈️" },
  99: { text: "Zwaar onweer met hagel", icon: "⛈️" },
};

const POLLEN_LEVEL_META = [
  ["none", "Geen", "#4ade80"],
  ["low", "Laag", "#a3e635"],
  ["moderate", "Matig", "#facc15"],
  ["high", "Hoog", "#fb923c"],
  ["very_high", "Zeer hoog", "#f87171"],
];

/** Convert `val` to a finite floating-point number, or return `fallback` if null/NaN. */
function safeFloat(val, fallback = 0.0) {
  if (val === null || val === undefined || val === "") return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function roundDec(val, dec) {
  const f = 10 ** dec;
  return Math.round(val * f) / f;
}

function roundInt(val) {
  return Math.round(val);
}

/**
 * Deterministic half-up rounding to 0.1 mm (`0.15` and `0.10 + 0.05` both round to `0.2`).
 * Used for ride-level dry/wet classification and rain display after aggregating ride rain slots.
 */
function roundRainMm(mm) {
  if (typeof mm !== "number" || !Number.isFinite(mm) || mm <= 0) return 0;
  return Math.floor(mm * 10 + 0.5 + 1e-9) / 10;
}

/** `true` if aggregated ride rain rounds to at least `0.2 mm` (effective from `0.15 mm`). */
function isWetRainMm(mm) {
  return roundRainMm(mm) >= 0.2;
}

function vecRefSafe(arr, idx) {
  if (!Array.isArray(arr) || idx < 0 || idx >= arr.length) return null;
  const v = arr[idx];
  return v === undefined ? null : v;
}

function fmod(a, b) {
  return ((a % b) + b) % b;
}

/**
 * Convert a wind/bearing angle in degrees (`0..360`) to a 16-point Dutch compass label
 * (e.g. `N`, `NNO`, `ZW`).
 *
 * @param {number} deg - Direction in degrees.
 * @returns {string} 16-point compass label.
 */
export function degToCompass(deg) {
  const idx = Math.round(fmod(safeFloat(deg, 0), 360) / 22.5) % 16;
  return COMPASS_16[idx];
}

/**
 * Convert wind speed in km/h to the Beaufort scale (`0..12`).
 * Shared by both `engine.js` and `index.html` to keep wind/gust labels consistent.
 *
 * @param {number} kmh - Wind speed in km/h.
 * @returns {number} Beaufort force (`0..12`).
 */
/*
 * [NL] Windsnelheid omrekenen naar Beaufort (Bft)
 * Vertaalt windsnelheid in km/u naar de klassieke Beaufort-schaal (0 = windstil
 * tot 12 = orkaan) via de standaard drempelwaarden.
 * - Meer lezen: https://nl.wikipedia.org/wiki/Schaal_van_Beaufort
 */
export function kmhToBft(kmh) {
  const v = safeFloat(kmh, 0);
  if (v < 1) return 0;
  if (v < 6) return 1;
  if (v < 12) return 2;
  if (v < 20) return 3;
  if (v < 29) return 4;
  if (v < 39) return 5;
  if (v < 50) return 6;
  if (v < 62) return 7;
  if (v < 75) return 8;
  if (v < 89) return 9;
  if (v < 103) return 10;
  if (v < 118) return 11;
  return 12;
}

/**
 * Look up a WMO weather interpretation code (`0..99`) and return `{ code, text, icon }`.
 *
 * @param {number|null|undefined} code - WMO weather code.
 * @returns {{ code: number, text: string, icon: string }}
 */
export function wmoInfo(code) {
  const c = code === null || code === undefined ? -1 : Math.round(safeFloat(code, -1));
  const hit = WMO_TABLE[c];
  if (hit) return { code: c, text: hit.text, icon: hit.icon };
  return { code: c, text: "Onbekend", icon: "⛅" };
}

function medianFloat(vals) {
  if (!vals.length) return 0.0;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2.0;
}

function sumRange(arr, start, end) {
  if (!Array.isArray(arr)) return 0.0;
  const s = Math.max(0, start);
  const e = Math.min(arr.length, end);
  let acc = 0.0;
  for (let i = s; i < e; i++) {
    acc += safeFloat(arr[i], 0.0);
  }
  return acc;
}

function hmStrToMins(s) {
  if (typeof s !== "string" || s.length < 5) return null;
  const h = Number(s.slice(0, 2));
  const m = Number(s.slice(3, 5));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

/** Check whether `(lat, lon)` is inside the Benelux Buienradar coverage bounding box. */
function inBeneluxRadarZone(lat, lon) {
  return lat >= 49.4 && lat <= 53.6 && lon >= 2.5 && lon <= 7.3;
}

/** Great-circle distance in kilometres between two WGS84 coordinates (Haversine). */
/*
 * [NL] Hemelsbrede afstand (Haversine-formule)
 * Berekent de kortste afstand over het boloppervlak van de aarde (straal ≈ 6371 km)
 * tussen twee coördinaten (lat1, lon1) en (lat2, lon2).
 * - Meer lezen: https://nl.wikipedia.org/wiki/Haversine-formule
 */
function geoDistKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371.0 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function slugifyLocId(name, lat, lon) {
  const clean = String(name || "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
  return clean || `loc-${lat.toFixed(2)}-${lon.toFixed(2)}`;
}

/**
 * Extract localized calendar & clock components (`YYYY-MM-DD`, hour, minute, ISO timestamps,
 * plus yesterday/today/tomorrow date strings) for an IANA timezone using `Intl.DateTimeFormat`.
 *
 * @param {string} [timeZone="Europe/Brussels"] - IANA timezone name (e.g. `"America/New_York"`).
 * @param {Date} [date=new Date()] - Reference instant.
 */
function getNowPartsForTimeZone(timeZone = "Europe/Brussels", date = new Date()) {
  let tz = timeZone || "Europe/Brussels";
  let parts;
  try {
    parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(date);
  } catch (_) {
    tz = "Europe/Brussels";
    parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(date);
  }
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  const hourStr = map.hour === "24" ? "00" : map.hour;
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  return {
    timeZone: tz,
    dateStr,
    hour: Number(hourStr),
    hourStr,
    nowHourIso: `${dateStr}T${hourStr}:00`,
    isoTimestamp: `${dateStr}T${hourStr}:${map.minute}:${map.second}`,
    nowMs: date.getTime(),
  };
}

function addDaysIso(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * Resolve the calendar date (`YYYY-MM-DD`) for a bare `HH:MM` radar timestamp around midnight
 * (e.g. `00:15` when current hour is `23` maps to tomorrow).
 */
function resolveRadarDate(hh, nowH, yesterdayStr, todayStr, tomorrowStr) {
  if (nowH >= 21 && hh < 4) return tomorrowStr;
  if (nowH <= 2 && hh >= 21) return yesterdayStr;
  return todayStr;
}

// ============================================================================
// 3. Upstream Weather, Air Quality & Radar Fetchers
// ============================================================================

/**
 * Fetch and parse JSON with a combined timeout + optional external `AbortSignal`.
 *
 * @param {string} url - Target URL.
 * @param {number} timeoutMs - Timeout in milliseconds.
 * @param {AbortSignal} [externalSignal] - Optional caller abort signal.
 */
async function fetchJsonWithTimeout(url, timeoutMs, externalSignal) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw new DOMException("Aborted", "AbortError");
    }
    externalSignal.addEventListener("abort", onAbort, { once: true });
  }
  try {
    const resp = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return await resp.json();
  } catch (err) {
    if (timedOut && !externalSignal?.aborted) {
      const timeoutErr = new Error(`Request timed out after ${timeoutMs}ms`);
      timeoutErr.name = "TimeoutError";
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener("abort", onAbort);
  }
}

/**
 * Fetch primary hourly (7 past days + 6 forecast days) and daily Open-Meteo data
 * using `timezone=auto` so timestamps always match the location's local clock.
 */
async function fetchOpenMeteo(lat, lon, signal) {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    hourly: [
      "temperature_2m",
      "apparent_temperature",
      "relative_humidity_2m",
      "precipitation",
      "rain",
      "weather_code",
      "wind_speed_10m",
      "wind_direction_10m",
      "wind_gusts_10m",
      "uv_index",
      "shortwave_radiation",
      "visibility",
      "et0_fao_evapotranspiration",
      "soil_moisture_0_to_1cm",
      "soil_moisture_1_to_3cm",
      "soil_moisture_3_to_9cm",
    ].join(","),
    daily: "sunrise,sunset,precipitation_sum,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,weather_code",
    past_days: "7",
    forecast_days: "6",
    timezone: "auto",
  });
  return fetchJsonWithTimeout(`${OPEN_METEO_URL}?${params.toString()}`, 15000, signal);
}

/**
 * Fetch hourly precipitation from the 4 selected NWP models (1 past day + 6 forecast days)
 * [NL] NWP = Numerical Weather Prediction (computergestuurde weermodellen).
 * to compute multi-model consensus and forecast-confidence metrics.
 */
async function fetchMultiModelConsensus(lat, lon, models, signal) {
  try {
    const params = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      hourly: "precipitation,weather_code",
      models: models.join(","),
      past_days: "0",
      forecast_days: "6",
      timezone: "auto",
    });
    return await fetchJsonWithTimeout(`${OPEN_METEO_URL}?${params.toString()}`, 12000, signal);
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
    return null;
  }
}

/**
 * Fetch hourly European AQI, PM2.5/PM10, ozone, and 6 pollen species from Open-Meteo.
 * Returns `null` on failure so air quality never blocks the core weather payload.
 *
 * [NL] Afkortingen:
 * - AQI (Air Quality Index): luchtkwaliteitsindex (hoe lager, hoe schoner de lucht).
 * - PM2.5 / PM10 (Particulate Matter): fijnstof met diameter ≤ 2,5 µm (zeer fijn, dringt diep
 *   in de longen door) resp. ≤ 10 µm (grover fijnstof zoals stof en stuifmeel).
 */
async function fetchAirQuality(lat, lon, signal) {
  try {
    const params = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      hourly: [
        "european_aqi",
        "pm2_5",
        "pm10",
        "ozone",
        "alder_pollen",
        "birch_pollen",
        "grass_pollen",
        "mugwort_pollen",
        "ragweed_pollen",
      ].join(","),
      forecast_days: "5",
      timezone: "auto",
    });
    return await fetchJsonWithTimeout(`${OPEN_METEO_AQ_URL}?${params.toString()}`, 10000, signal);
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
    return null;
  }
}

function formatUtcToLocalParts(utcMs, timeZone = "Europe/Brussels") {
  const rawTz = typeof timeZone === "string" && timeZone.trim() ? timeZone.trim() : "Europe/Brussels";
  const cache = formatUtcToLocalParts._fmtCache || (formatUtcToLocalParts._fmtCache = new Map());
  let fmt = cache.get(rawTz);
  if (!fmt) {
    let tz = rawTz;
    try {
      fmt = new Intl.DateTimeFormat("en-GB", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      });
    } catch (_) {
      tz = "Europe/Brussels";
      fmt = cache.get(tz) || new Intl.DateTimeFormat("en-GB", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      });
      if (cache.size >= 64) cache.clear();
      cache.set(tz, fmt);
    }
    if (tz === rawTz) {
      if (cache.size >= 64) cache.clear();
      cache.set(tz, fmt);
    }
  }
  const parts = fmt.formatToParts(new Date(utcMs));
  let year = "0000", month = "01", day = "01", hour = "00", minute = "00";
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.type === "year") year = p.value;
    else if (p.type === "month") month = p.value;
    else if (p.type === "day") day = p.value;
    else if (p.type === "hour") hour = p.value;
    else if (p.type === "minute") minute = p.value;
  }
  if (hour === "24") hour = "00";
  const dateStr = `${year}-${month}-${day}`;
  return {
    dateStr,
    hh: Number(hour),
    mm: Number(minute),
    hourIso: `${dateStr}T${hour}:00`,
  };
}

/**
 * Map a sub-hourly radar observation UTC instant (`utcMs`) to the exact UTC instant
 * of its Open-Meteo hourly end-slot (`HH:00` local time, summing the preceding hour).
 * When `localMm` is provided, works identically for whole-hour, half-hour (e.g. Asia/Kolkata),
 * and quarter-hour timezones as well as standard 1-hour spring-forward and fall-back DST transitions.
 * Known low-priority international edge case: timezones with a 30-minute DST shift
 * (e.g. Australia/Lord_Howe) can land on `:30` locally across the transition.
 */
function radarEndHourUtc(utcMs, localMm = null) {
  if (typeof utcMs !== "number" || !Number.isFinite(utcMs)) return null;
  if (typeof localMm === "number" && Number.isFinite(localMm)) {
    const mm = Math.max(0, Math.min(59, Math.trunc(localMm)));
    return mm === 0 ? utcMs : utcMs + (60 - mm) * 60000;
  }
  return Math.ceil(utcMs / 3600000) * 3600000;
}

function resolveSubHourlyTimesUtc(times, stepMs, timeZone = "Europe/Brussels", anchorUtcMs = null) {
  if (!Array.isArray(times) || !times.length) return [];
  const out = new Array(times.length);
  const maxStepLookahead = Math.ceil(3600000 / stepMs) + 1;
  let prevUtc = null;
  for (let i = 0; i < times.length; i++) {
    const instants = resolveSlotUtcInstants({ time: times[i] }, timeZone);
    if (!instants.length) {
      out[i] = null;
      prevUtc = null;
    } else if (instants.length === 1) {
      out[i] = instants[0];
      prevUtc = instants[0];
    } else {
      const [uEarly, uLate] = instants;
      let chosen = uEarly;
      if (prevUtc !== null) {
        if (prevUtc + stepMs === uEarly) chosen = uEarly;
        else if (prevUtc + stepMs === uLate) chosen = uLate;
        else chosen = uEarly > prevUtc ? uEarly : uLate;
      } else {
        const maxLook = Math.min(times.length - 1 - i, maxStepLookahead);
        const scoreCandidate = (u0) => {
          let matched = 0;
          for (let k = 1; k <= maxLook; k++) {
            const nextInst = resolveSlotUtcInstants({ time: times[i + k] }, timeZone);
            if (!nextInst.length) break;
            if (nextInst.includes(u0 + k * stepMs)) matched++;
            else break;
          }
          return matched;
        };
        const sEarly = scoreCandidate(uEarly);
        const sLate = scoreCandidate(uLate);
        if (sEarly > sLate) chosen = uEarly;
        else if (sLate > sEarly) chosen = uLate;
        else if (typeof anchorUtcMs === "number" && Number.isFinite(anchorUtcMs)) {
          chosen = Math.abs(uLate - anchorUtcMs) < Math.abs(uEarly - anchorUtcMs) ? uLate : uEarly;
        }
      }
      out[i] = chosen;
      prevUtc = chosen;
    }
  }
  return out;
}

function aggregateMinutely15Radar(data, fallbackTimeZone = "Europe/Brussels", nowMs = null) {
  const times = data?.minutely_15?.time;
  const precs = data?.minutely_15?.precipitation;
  if (!Array.isArray(times) || !Array.isArray(precs)) return null;
  const tz = (typeof data?.timezone === "string" && data.timezone.trim())
    ? data.timezone.trim()
    : (fallbackTimeZone || "Europe/Brussels");
  const n = Math.min(times.length, precs.length);
  const timesUtc = resolveSubHourlyTimesUtc(times.slice(0, n), 15 * 60000, tz, nowMs);
  const tbl = new Map();
  tbl._byUtc = new Map();
  for (let i = 0; i < n; i++) {
    const t = times[i];
    const p = precs[i];
    const u = timesUtc[i];
    if (u === null || typeof t !== "string" || t.length < 16 || typeof p !== "number" || !Number.isFinite(p)) continue;
    const mm = Number(t.slice(14, 16));
    if (!Number.isFinite(mm)) continue;
    const endUtc = radarEndHourUtc(u, mm);
    if (endUtc === null) continue;
    const localKey = formatUtcToLocalParts(endUtc, tz).hourIso;
    const nextSum = (tbl._byUtc.get(endUtc) || 0) + p;
    tbl._byUtc.set(endUtc, nextSum);
    tbl.set(localKey, nextSum);
  }
  return tbl._byUtc.size > 0 ? tbl : null;
}

/**
 * Fetch 15-minute high-resolution precipitation nowcast (next 3 hours) from Open-Meteo
 * for locations outside the Benelux Buienradar zone, aggregated to hourly mm totals.
 */
async function fetchOpenMeteoMinutely15(lat, lon, signal, fallbackTimeZone = "Europe/Brussels", nowMs = null) {
  try {
    const url = `${OPEN_METEO_URL}?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&minutely_15=precipitation&forecast_minutely_15=12&timezone=auto`;
    const data = await fetchJsonWithTimeout(url, 8000, signal);
    return aggregateMinutely15Radar(data, fallbackTimeZone, nowMs);
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
    return null;
  }
}

function aggregateBuienradarLines(lines, nowParts, timeZone = "Europe/Brussels") {
  if (!Array.isArray(lines) || !lines.length) return null;
  const tz = (typeof timeZone === "string" && timeZone.trim()) ? timeZone.trim() : "Europe/Brussels";
  const yesterdayStr = addDaysIso(nowParts.dateStr, -1);
  const tomorrowStr = addDaysIso(nowParts.dateStr, 1);
  const anchorUtcMs = (typeof nowParts?.nowMs === "number" && Number.isFinite(nowParts.nowMs))
    ? nowParts.nowMs
    : (resolveSlotUtcInstants({ time: `${nowParts.dateStr}T${String(nowParts.hour ?? 0).padStart(2, "0")}:00` }, tz)[0] ?? null);

  const parsed = [];
  for (const line of lines) {
    if (typeof line !== "string") continue;
    const bar = line.indexOf("|");
    if (bar < 0 || line.length < bar + 6) continue;
    const val = Number(line.slice(0, bar));
    const hh = Number(line.slice(bar + 1, bar + 3));
    const mm = Number(line.slice(bar + 4, bar + 6));
    if (!Number.isFinite(val) || !Number.isInteger(hh) || !Number.isInteger(mm)) continue;
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) continue;
    const mmPerH = val <= 0 ? 0.0 : 10 ** ((val - 109.0) / 32.0);
    parsed.push({ hh, mm, mm5min: mmPerH / 12.0 });
  }
  if (!parsed.length) return null;

  const tbl = new Map();
  tbl._byUtc = new Map();
  let prevUtc = null;
  for (let idx = 0; idx < parsed.length; idx++) {
    const item = parsed[idx];
    let u = null;
    if (prevUtc !== null) {
      const cand5 = prevUtc + 5 * 60000;
      const lp = formatUtcToLocalParts(cand5, tz);
      if (lp.hh === item.hh && lp.mm === item.mm) {
        u = cand5;
      }
    }
    if (u === null) {
      const dStr = resolveRadarDate(item.hh, nowParts.hour, yesterdayStr, nowParts.dateStr, tomorrowStr);
      const localIso = `${dStr}T${String(item.hh).padStart(2, "0")}:${String(item.mm).padStart(2, "0")}`;
      const instants = resolveSlotUtcInstants({ time: localIso }, tz);
      if (!instants.length) {
        prevUtc = null;
        continue;
      }
      if (instants.length === 1) {
        u = instants[0];
      } else {
        const [uEarly, uLate] = instants;
        if (prevUtc !== null) {
          if (uEarly > prevUtc) u = uEarly;
          else if (uLate > prevUtc) u = uLate;
          else if (anchorUtcMs !== null) {
            u = Math.abs(uLate - anchorUtcMs) < Math.abs(uEarly - anchorUtcMs) ? uLate : uEarly;
          } else {
            u = uEarly;
          }
        } else {
          const maxLook = Math.min(parsed.length - 1 - idx, 13);
          const scoreCand = (u0) => {
            let matched = 0;
            for (let k = 1; k <= maxLook; k++) {
              const lp = formatUtcToLocalParts(u0 + k * 300000, tz);
              if (lp.hh === parsed[idx + k].hh && lp.mm === parsed[idx + k].mm) matched++;
              else break;
            }
            return matched;
          };
          const sEarly = scoreCand(uEarly);
          const sLate = scoreCand(uLate);
          if (sEarly > sLate) u = uEarly;
          else if (sLate > sEarly) u = uLate;
          else if (anchorUtcMs !== null) {
            u = Math.abs(uLate - anchorUtcMs) < Math.abs(uEarly - anchorUtcMs) ? uLate : uEarly;
          } else {
            u = uEarly;
          }
        }
      }
    }
    prevUtc = u;
    const endUtc = radarEndHourUtc(u, item.mm);
    if (endUtc === null) continue;
    const localKey = formatUtcToLocalParts(endUtc, tz).hourIso;
    const nextSum = (tbl._byUtc.get(endUtc) || 0) + item.mm5min;
    tbl._byUtc.set(endUtc, nextSum);
    tbl.set(localKey, nextSum);
  }
  return tbl._byUtc.size > 0 ? tbl : null;
}

/**
 * Fetch 5-minute Benelux radar raintext via the Worker proxy (`/api/buienradar`), convert
 * radar intensity values (`10^((v - 109) / 32)` mm/h) into 5-minute accumulations, and
 * sum them into an hourly `Map<isoHour, mm>` (with UTC-disambiguated `_byUtc` map).
 */
async function fetchBuienradarRadarNowcast(lat, lon, nowParts, signal) {
  try {
    const url = `/api/buienradar?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`;
    const data = await fetchJsonWithTimeout(url, 7000, signal);
    const lines = Array.isArray(data?.lines) ? data.lines : [];
    return aggregateBuienradarLines(lines, nowParts, nowParts?.timeZone || "Europe/Brussels");
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
    return null;
  }
}

/**
 * Dispatch short-range radar/nowcast fetching: Buienradar inside Benelux, falling back
 * to Open-Meteo 15-minute precipitation outside Benelux (or if Buienradar is unavailable).
 */
async function fetchLocationRadarNowcast(lat, lon, nowParts, signal) {
  if (inBeneluxRadarZone(lat, lon)) {
    const br = await fetchBuienradarRadarNowcast(lat, lon, nowParts, signal);
    if (br) return br;
  }
  return fetchOpenMeteoMinutely15(lat, lon, signal, nowParts?.timeZone || "Europe/Brussels", nowParts?.nowMs ?? null);
}

/*
 * [NL] KMI-waarnemingszone (België)
 * Controleert of (lat, lon) binnen België valt zodat we echte KMI-stationmetingen
 * mogen ophalen en gebruiken in plaats van alleen Open-Meteo modeldata.
 */
function inBelgiumKmiZone(lat, lon) {
  return lat >= 49.45 && lat <= 51.55 && lon >= 2.5 && lon <= 6.45;
}

/**
 * Fetch official Belgian KMI/RMI AWS hourly ground observations via our Worker
 * proxy (`/api/kmi-obs`, 10 min Edge cache). Fails silently and returns `null`
 * outside Belgium or when upstream is unavailable.
 */
async function fetchKmiObservations(lat, lon, signal) {
  if (!inBelgiumKmiZone(lat, lon)) return null;
  try {
    const data = await fetchJsonWithTimeout(
      `/api/kmi-obs?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`,
      6000,
      signal
    );
    if (!data || !data.in_zone || !Array.isArray(data.hours) || data.hours.length === 0) {
      return null;
    }
    return data;
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
    return null;
  }
}

/**
 * Blend KMI ground-station hourly rainfall & current humidity into past/current
 * hourly arrays (`times[i] <= nowStr`) using a conservative max-blend so real
 * drizzle/showers missed by NWP models are reflected in mud & asphalt wetness.
 */
/*
 * [NL] KMI-metingen toepassen op de uurlijkse forecast
 * Overschrijft alleen het actuele/dichtstbijzijnde uurslot rond `nowStr` met
 * echte metingen van het dichtstbijzijnde KMI-weerstation (temperatuur, wind,
 * neerslag). Toekomstige uren blijven ongewijzigd.
 */
function applyKmiObservations(hourly, times, nowStr, kmiRaw, timeZone = "Europe/Brussels", nowMs = null) {
  if (!kmiRaw || !Array.isArray(kmiRaw.hours) || kmiRaw.hours.length === 0) return null;
  const timesUtc = resolveHourlyTimesUtc(times, timeZone);
  const nowSlotUtc = resolveNowSlotUtc(nowStr, timeZone, nowMs);
  const curIdx = findExactSlotIndex(times, nowStr, timeZone, nowMs, timesUtc);

  // Prefer explicit `time_utc` from KMI WFS when present (exact across fall-back DST);
  // keep chronological local-time disambiguation as fallback for older cached payloads.
  const chronoTimes = [];
  for (let i = kmiRaw.hours.length - 1; i >= 0; i--) {
    chronoTimes.push(kmiRaw.hours[i]?.time || "");
  }
  const chronoUtc = resolveHourlyTimesUtc(chronoTimes, timeZone);

  const byUtc = new Map();
  const byTime = new Map();
  const refNowMs = nowSlotUtc !== null ? nowSlotUtc : Date.parse(nowStr);
  let sum24 = 0;
  let sum48 = 0;
  let latest = kmiRaw.hours[0];
  let latestUtc = null;
  let latestExactMs = -Infinity;
  let anyExplicitUtc = false;
  for (let i = 0; i < kmiRaw.hours.length; i++) {
    const h = kmiRaw.hours[i];
    if (!h || typeof h.time !== "string") continue;
    const explicitMs = typeof h.time_utc === "string" ? Date.parse(h.time_utc) : NaN;
    const hasExplicitUtc = Number.isFinite(explicitMs);
    const hUtc = hasExplicitUtc
      ? Math.floor(explicitMs / 3600000) * 3600000
      : chronoUtc[kmiRaw.hours.length - 1 - i];
    if (hasExplicitUtc) {
      anyExplicitUtc = true;
      if (explicitMs > latestExactMs) {
        latestExactMs = explicitMs;
        latest = h;
        latestUtc = hUtc;
      }
    } else if (!anyExplicitUtc && i === 0) {
      latest = h;
      latestUtc = hUtc;
    }
    if (hUtc !== null && !byUtc.has(hUtc)) byUtc.set(hUtc, h);
    if (!byTime.has(h.time)) byTime.set(h.time, h);
    if (typeof h.precip_mm === "number" && Number.isFinite(h.precip_mm)) {
      const hMs = hUtc !== null ? hUtc : Date.parse(h.time);
      if (Number.isFinite(refNowMs) && Number.isFinite(hMs)) {
        const ageMs = refNowMs - hMs;
        if (ageMs >= 0 && ageMs < 24 * 3600000) sum24 += h.precip_mm;
        if (ageMs >= 0 && ageMs < 48 * 3600000) sum48 += h.precip_mm;
      } else {
        if (i < 24) sum24 += h.precip_mm;
        if (i < 48) sum48 += h.precip_mm;
      }
    }
  }
  const precipArr = Array.isArray(hourly.precipitation) ? hourly.precipitation.slice() : [];
  const humArr = Array.isArray(hourly.relative_humidity_2m) ? hourly.relative_humidity_2m.slice() : [];
  let appliedHours = 0;

  for (let i = 0; i < times.length; i++) {
    const tStr = times[i];
    const u = timesUtc[i];
    if (u !== null && nowSlotUtc !== null ? u > nowSlotUtc : tStr > nowStr) break;
    const obs = (u !== null && byUtc.size > 0) ? byUtc.get(u) : byTime.get(tStr);
    if (!obs) continue;
    if (typeof obs.precip_mm === "number" && Number.isFinite(obs.precip_mm)) {
      const prev = precipArr[i];
      const prevValid = typeof prev === "number" && Number.isFinite(prev);
      if (!prevValid) {
        precipArr[i] = obs.precip_mm;
        appliedHours++;
      } else if (obs.precip_mm > prev) {
        precipArr[i] = obs.precip_mm;
        appliedHours++;
      }
    }
    const isCurSlot = curIdx >= 0 ? i === curIdx : tStr === nowStr;
    if (isCurSlot && typeof obs.humidity_pct === "number" && Number.isFinite(obs.humidity_pct)) {
      const prevH = humArr[i];
      if (typeof prevH !== "number" || !Number.isFinite(prevH) || obs.humidity_pct > prevH) {
        humArr[i] = obs.humidity_pct;
      }
    }
  }

  // If the latest KMI observation is for the immediately preceding hour (e.g. 10:00 at 11:05,
  // or summer 02:00 at winter 02:05) and no exact current KMI row exists yet, still apply its humidity floor.
  const hasNowObs = (nowSlotUtc !== null && byUtc.size > 0) ? byUtc.has(nowSlotUtc) : byTime.has(nowStr);
  if (!hasNowObs && latest && typeof latest.time === "string" && typeof latest.humidity_pct === "number" && Number.isFinite(latest.humidity_pct)) {
    const latestMs = latestUtc !== null ? latestUtc : Date.parse(latest.time);
    const diffMs = Number.isFinite(refNowMs) && Number.isFinite(latestMs) ? refNowMs - latestMs : NaN;
    const isPrevHour = Number.isFinite(diffMs) && diffMs > 0 && diffMs <= 3600000;
    if (curIdx >= 0 && isPrevHour) {
      const prevH = humArr[curIdx];
      if (typeof prevH !== "number" || !Number.isFinite(prevH) || latest.humidity_pct > prevH) {
        humArr[curIdx] = latest.humidity_pct;
      }
    }
  }

  hourly.precipitation = precipArr;
  hourly.relative_humidity_2m = humArr;

  return {
    station: kmiRaw.station || "KMI",
    code: kmiRaw.code || null,
    distance_km: typeof kmiRaw.distance_km === "number" ? kmiRaw.distance_km : null,
    timestamp: latest?.time || null,
    precip_1h_mm: typeof latest?.precip_mm === "number" ? roundDec(latest.precip_mm, 2) : null,
    precip_24h_mm: roundDec(sum24, 1),
    precip_48h_mm: roundDec(sum48, 1),
    temp_c: typeof latest?.temp_c === "number" ? latest.temp_c : null,
    humidity_pct: typeof latest?.humidity_pct === "number" ? latest.humidity_pct : null,
    soil_temp_5cm_c: typeof latest?.soil_temp_5cm_c === "number" ? latest.soil_temp_5cm_c : null,
    applied_hours: appliedHours,
  };
}

function inMetarZone(lat, lon) {
  return lat >= 49.2 && lat <= 53.8 && lon >= 2.3 && lon <= 7.5;
}

/**
 * Fetch airport METAR present-weather observations via our Worker proxy
 * (`/api/metar`, 10 min Edge cache). Detects fine drizzle (`-DZ`/`DZ`) missed by
 * rain gauges, radar, and NWP models. Fails silently and returns `null`.
 */
async function fetchMetarObservations(lat, lon, signal) {
  if (!inMetarZone(lat, lon)) return null;
  try {
    const data = await fetchJsonWithTimeout(
      `/api/metar?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`,
      5500,
      signal
    );
    if (!data || !data.in_zone || !data.latest) return null;
    return data;
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
    return null;
  }
}

function wmoSeverityRank(code) {
  if (typeof code !== "number" || !Number.isFinite(code) || code < 0) return 0;
  if (code >= 95) return 7;
  if (code === 56 || code === 57 || code === 66 || code === 67) return 6;
  if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) return 5;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 4;
  if (code >= 51 && code <= 55) return 3;
  if (code === 45 || code === 48) return 2;
  return 0;
}

function metarItemHasPrecip(item) {
  if (!item || typeof item !== "object") return false;
  if (typeof item.has_precip === "boolean") return item.has_precip;
  if (typeof item.wx_string === "string" && item.wx_string.trim()) {
    const tokens = item.wx_string.trim().toUpperCase().split(/\s+/);
    for (const tok of tokens) {
      if (!tok || tok.startsWith("VC")) continue;
      if (/(DZ|RA|SN|SG|PL|GS|GR|UP)/.test(tok)) return true;
    }
    return false;
  }
  const wc = typeof item.wmo_code === "number" && Number.isFinite(item.wmo_code) ? roundInt(item.wmo_code) : -1;
  return wc >= 51 && wc <= 86;
}

function parseMetarTimestampMs(item) {
  if (!item || typeof item !== "object") return null;
  if (typeof item.time_utc === "string") {
    const ms = Date.parse(item.time_utc);
    if (Number.isFinite(ms)) return ms;
  }
  if (typeof item.local_hour === "string") {
    const ms = Date.parse(item.local_hour);
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

function isMetarItemFuture(item, nowMs) {
  if (typeof nowMs !== "number" || !Number.isFinite(nowMs)) return false;
  if (!item || typeof item.time_utc !== "string") return false;
  const obsUtcMs = Date.parse(item.time_utc);
  if (!Number.isFinite(obsUtcMs)) return false;
  return (nowMs - obsUtcMs) / 60000 < -5;
}

function isMetarObservationFresh(latest, nowStr, nowMs = null) {
  if (!latest || typeof latest !== "object") return false;
  // Prefer comparing exact UTC report timestamp against the actual current instant in ms
  // so 09:20 at 10:55 (95 min old) is stale and future reports (>5 min clock skew) are rejected.
  if (typeof latest.time_utc === "string" && typeof nowMs === "number" && Number.isFinite(nowMs)) {
    const obsUtcMs = Date.parse(latest.time_utc);
    if (Number.isFinite(obsUtcMs)) {
      const ageMin = (nowMs - obsUtcMs) / 60000;
      return ageMin >= -5 && ageMin <= 60;
    }
  }
  if (typeof latest.local_hour !== "string" || typeof nowStr !== "string") return false;
  const refMs = Date.parse(nowStr);
  const obsHourMs = Date.parse(latest.local_hour);
  if (!Number.isFinite(refMs) || !Number.isFinite(obsHourMs)) return false;
  let obsMs = obsHourMs;
  if (typeof latest.time_utc === "string") {
    const utcDt = new Date(latest.time_utc);
    if (!Number.isNaN(utcDt.getTime())) {
      obsMs = obsHourMs + utcDt.getUTCMinutes() * 60000;
    }
  }
  const ageMin = (refMs - obsMs) / 60000;
  return ageMin >= -60 && ageMin <= 60;
}

/**
 * Blend airport METAR present-weather (e.g. `-DZ`/`DZ`/`RA`) and dewpoint humidity
 * into the current hourly slot (`nowStr`) so fine drizzle missed by rain gauges and
 * NWP models is reflected in road wetness and weather codes.
 */
function applyMetarObservations(hourly, times, nowStr, metarRaw, nowMs = null, timeZone = "Europe/Brussels") {
  if (!metarRaw || !metarRaw.in_zone || !metarRaw.latest) return null;
  const latest = metarRaw.latest;
  const wetHours = roundInt(safeFloat(metarRaw.wet_hours_3h, 0));
  const wetReports = roundInt(safeFloat(metarRaw.wet_reports_3h, 0));
  const hasRecentList = Array.isArray(metarRaw.recent_wx) && metarRaw.recent_wx.length > 0;
  const recentList = hasRecentList ? metarRaw.recent_wx : [latest];
  const isFresh = isMetarObservationFresh(latest, nowStr, nowMs);

  let effWmo = typeof latest.wmo_code === "number" && Number.isFinite(latest.wmo_code)
    ? roundInt(latest.wmo_code)
    : null;

  // Escalate light drizzle (-DZ, WMO 51) to moderate drizzle (WMO 53) only when
  // drizzle has persisted consecutively without dry reports or >60 min gaps.
  if (effWmo === 51) {
    let consecReports = 0;
    const consecHours = new Set();
    if (hasRecentList) {
      const sorted = recentList.slice().sort((a, b) => {
        const ka = a?.time_utc || a?.local_hour || "";
        const kb = b?.time_utc || b?.local_hour || "";
        return ka < kb ? 1 : ka > kb ? -1 : 0;
      });
      let prevTsMs = null;
      for (const item of sorted) {
        const wc = typeof item?.wmo_code === "number" && Number.isFinite(item.wmo_code) ? roundInt(item.wmo_code) : -1;
        const itemTsMs = parseMetarTimestampMs(item);
        if (prevTsMs !== null && itemTsMs !== null && (prevTsMs - itemTsMs) > 60 * 60000) {
          break;
        }
        if (wc >= 51 && wc <= 57 && metarItemHasPrecip(item)) {
          consecReports++;
          const hourKey = (typeof item.time_utc === "string" && itemTsMs !== null)
            ? Math.floor(itemTsMs / 3600000)
            : item.local_hour;
          if (hourKey !== undefined && hourKey !== null) consecHours.add(hourKey);
          if (itemTsMs !== null) prevTsMs = itemTsMs;
        } else {
          break;
        }
      }
    } else {
      consecReports = wetReports;
      if (wetHours >= 2) {
        consecHours.add("h1");
        consecHours.add("h2");
      }
    }
    if (consecHours.size >= 2 || consecReports >= 3) {
      effWmo = 53;
    }
  }

  const timesUtc = resolveHourlyTimesUtc(times, timeZone);
  const nowSlotUtc = resolveNowSlotUtc(nowStr, timeZone, nowMs);
  const curIdx = findExactSlotIndex(times, nowStr, timeZone, nowMs, timesUtc);
  const wmoArr = Array.isArray(hourly.weather_code) ? hourly.weather_code.slice() : [];
  const humArr = Array.isArray(hourly.relative_humidity_2m) ? hourly.relative_humidity_2m.slice() : [];
  const hasPrecip = Array.isArray(hourly.precipitation);
  const precipArr = hasPrecip ? hourly.precipitation.slice() : null;
  let appliedCurrent = false;
  let appliedHistory = false;

  // Apply a conservative trace-moisture floor to past/current METAR-confirmed
  // precipitation hours (<= current slot) where rain gauges/models read 0.0 mm.
  // Light drizzle (-DZ) uses 0.08 mm (< 0.1 mm wet threshold) so a single -DZ stays
  // Damp (-14) rather than immediately jumping to Wet (-32), while 3h of -DZ
  // (0.24 mm) still carries dampness into the next 1–2 hours.
  if (precipArr) {
    const wetByUtc = new Map();
    const wetByLocal = new Map();
    const mergeWet = (map, key, wc) => {
      const prevWc = map.get(key) ?? -1;
      if (wmoSeverityRank(wc) > wmoSeverityRank(prevWc) || (wmoSeverityRank(wc) === wmoSeverityRank(prevWc) && wc > prevWc)) {
        map.set(key, wc);
      }
    };
    for (const item of recentList) {
      if (!item) continue;
      if (isMetarItemFuture(item, nowMs)) continue;
      if (!metarItemHasPrecip(item)) continue;
      const wc = typeof item.wmo_code === "number" && Number.isFinite(item.wmo_code) ? roundInt(item.wmo_code) : null;
      if (wc === null || wc < 51) continue;
      const obsUtcMs = typeof item.time_utc === "string" ? Date.parse(item.time_utc) : NaN;
      if (Number.isFinite(obsUtcMs)) {
        const itemSlotUtc = Math.floor(obsUtcMs / 3600000) * 3600000;
        if (nowSlotUtc !== null && itemSlotUtc > nowSlotUtc) continue;
        mergeWet(wetByUtc, itemSlotUtc, wc);
      } else if (typeof item.local_hour === "string") {
        if (item.local_hour > nowStr) continue;
        mergeWet(wetByLocal, item.local_hour, wc);
      }
    }
    for (let i = 0; i < times.length; i++) {
      const tStr = times[i];
      const u = timesUtc[i];
      if (u !== null && nowSlotUtc !== null ? u > nowSlotUtc : tStr > nowStr) break;
      const wcUtc = u !== null ? wetByUtc.get(u) : undefined;
      const wcLoc = wetByLocal.get(tStr);
      let wc = wcUtc;
      if (wcLoc !== undefined) {
        if (wc === undefined || wmoSeverityRank(wcLoc) > wmoSeverityRank(wc) || (wmoSeverityRank(wcLoc) === wmoSeverityRank(wc) && wcLoc > wc)) {
          wc = wcLoc;
        }
      }
      if (wc === undefined) continue;
      const traceFloor = (wc >= 61 && wc <= 99) ? 0.25 : wc >= 53 ? 0.15 : 0.08;
      const prevP = precipArr[i];
      if (typeof prevP !== "number" || !Number.isFinite(prevP) || traceFloor > prevP) {
        precipArr[i] = traceFloor;
        const isCurrentSlot = curIdx >= 0 ? i === curIdx : tStr === nowStr;
        if (isCurrentSlot) appliedCurrent = true;
        else appliedHistory = true;
      }
    }
  }

  // Only apply current-hour WMO code and dewpoint RH floor when the latest METAR
  // observation is fresh (within 60 minutes of the actual current time).
  if (curIdx >= 0 && isFresh) {
    if (effWmo !== null) {
      const prevWmo = roundInt(safeFloat(wmoArr[curIdx], -1));
      const effRank = wmoSeverityRank(effWmo);
      const prevRank = wmoSeverityRank(prevWmo);
      if (effRank > prevRank || (effRank === prevRank && effWmo > prevWmo)) {
        wmoArr[curIdx] = effWmo;
        appliedCurrent = true;
      }
    }
    if (
      typeof latest.temp_c === "number" && Number.isFinite(latest.temp_c) &&
      typeof latest.dewp_c === "number" && Number.isFinite(latest.dewp_c)
    ) {
      const t = latest.temp_c;
      const td = latest.dewp_c;
      const rh = Math.round(
        Math.min(100, Math.max(0, 100 * Math.exp((17.625 * td) / (243.04 + td)) / Math.exp((17.625 * t) / (243.04 + t))))
      );
      const prevH = humArr[curIdx];
      if (typeof prevH !== "number" || !Number.isFinite(prevH) || rh > prevH) {
        humArr[curIdx] = rh;
        appliedCurrent = true;
      }
    }
  }

  hourly.weather_code = wmoArr;
  hourly.relative_humidity_2m = humArr;
  if (precipArr) hourly.precipitation = precipArr;

  return {
    icao: metarRaw.icao || null,
    station: metarRaw.station || null,
    distance_km: typeof metarRaw.distance_km === "number" ? metarRaw.distance_km : null,
    timestamp: latest.local_hour || latest.time_utc || null,
    wx_string: latest.wx_string || null,
    wmo_code: isFresh ? effWmo : null,
    wet_hours_3h: wetHours,
    wet_reports_3h: wetReports,
    temp_c: typeof latest.temp_c === "number" ? latest.temp_c : null,
    dewp_c: typeof latest.dewp_c === "number" ? latest.dewp_c : null,
    applied: appliedCurrent || appliedHistory,
    applied_current: appliedCurrent,
    applied_history: appliedHistory,
  };
}

// --- 6. Air Quality & Pollen ---

/** Classify a numeric European AQI value into `{ level, label, color }`. */
function classifyEaqi(eaqi) {
  if (eaqi < 20) return ["Goed", "#4ade80"];
  if (eaqi < 40) return ["Redelijk", "#a3e635"];
  if (eaqi < 60) return ["Matig", "#facc15"];
  if (eaqi < 80) return ["Slecht", "#fb923c"];
  return ["Zeer slecht", "#f87171"];
}

/**
 * Index raw Open-Meteo air-quality & pollen arrays into a `Map<isoHour, aqEntry>`
 * with per-species severity levels and dominant pollen summary.
 */
/*
 * [NL] Luchtkwaliteit & pollen lookup-map
 * Zet de Open-Meteo Air Quality respons (EAQI, PM2.5/PM10, en pollentypes)
 * om in een map geïndexeerd op ISO-uurtijdstip (`YYYY-MM-DDTHH:00`), zodat
 * `buildLocationPayload` snel per uurslot de luchtkwaliteit kan opzoeken.
 */
function buildAirQualityMap(aqRaw, timeZone = "Europe/Brussels") {
  const tbl = new Map();
  tbl._byUtc = new Map();
  const h = aqRaw?.hourly;
  if (!h || !Array.isArray(h.time)) return tbl;

  const times = h.time;
  const timesUtc = resolveHourlyTimesUtc(times, timeZone);
  const eaqiArr = h.european_aqi || [];
  const pm25Arr = h.pm2_5 || [];
  const pm10Arr = h.pm10 || [];
  const o3Arr = h.ozone || [];
  const specs = [
    ["grass", "Gras", h.grass_pollen || [], 10.0, 50.0, 150.0],
    ["birch", "Berk", h.birch_pollen || [], 20.0, 80.0, 200.0],
    ["alder", "Els", h.alder_pollen || [], 20.0, 80.0, 200.0],
    ["mugwort", "Bijvoet", h.mugwort_pollen || [], 10.0, 30.0, 100.0],
    ["ragweed", "Ambrosia", h.ragweed_pollen || [], 10.0, 30.0, 100.0],
  ];

  for (let i = 0; i < times.length; i++) {
    const eaqiVal = vecRefSafe(eaqiArr, i);
    const pm25Raw = vecRefSafe(pm25Arr, i);
    const pm10Raw = vecRefSafe(pm10Arr, i);
    const o3Raw = vecRefSafe(o3Arr, i);

    let worstRank = 0;
    let domName = null;
    let domVal = 0.0;
    let hasPollen = false;
    const pollenVals = {};

    for (const [key, nl, arr, tMod, tHigh, tVHigh] of specs) {
      const raw = vecRefSafe(arr, i);
      if (raw !== null) {
        const val = roundDec(safeFloat(raw, 0.0), 1);
        const rank =
          val >= tVHigh ? 4 :
          val >= tHigh ? 3 :
          val >= tMod ? 2 :
          val >= 1.0 ? 1 : 0;
        hasPollen = true;
        if (rank > worstRank || (rank === worstRank && rank > 0 && val > domVal)) {
          worstRank = rank;
          domName = nl;
          domVal = val;
        }
        pollenVals[key] = val;
      } else {
        pollenVals[key] = null;
      }
    }

    if (eaqiVal !== null || pm25Raw !== null || pm10Raw !== null || o3Raw !== null || hasPollen) {
      const eaqiInt = eaqiVal !== null ? roundInt(safeFloat(eaqiVal, 0.0)) : null;
      const [eaqiLabel, eaqiColor] = eaqiInt !== null ? classifyEaqi(eaqiInt) : ["Onbekend", "#9ca3af"];
      const [pollenLevel, pollenLabel, pollenColor] = hasPollen
        ? POLLEN_LEVEL_META[worstRank]
        : ["unknown", "Onbekend", "#9ca3af"];
      const entry = {
        eaqi: eaqiInt,
        eaqi_label: eaqiLabel,
        eaqi_color: eaqiColor,
        pm2_5: pm25Raw !== null ? roundDec(safeFloat(pm25Raw, 0.0), 1) : null,
        pm10: pm10Raw !== null ? roundDec(safeFloat(pm10Raw, 0.0), 1) : null,
        ozone: o3Raw !== null ? roundDec(safeFloat(o3Raw, 0.0), 1) : null,
        pollen_level: pollenLevel,
        pollen_label: pollenLabel,
        pollen_color: pollenColor,
        pollen_dominant: hasPollen ? domName : null,
        pollen_max: hasPollen ? domVal : null,
        pollen: pollenVals,
      };
      tbl.set(times[i], entry);
      if (timesUtc[i] !== null) tbl._byUtc.set(timesUtc[i], entry);
    }
  }
  return tbl;
}

// --- 7. Multi-Model Consensus ---

/**
 * Compute per-hour multi-model precipitation consensus (`precip_models`) and blend future
 * forecast precipitation with short-range radar nowcasts without mutating `raw.hourly`.
 *
 * Historical hours (`t < nowStr`) remain untouched; only future hours (`t >= nowStr`) are
 * updated in the returned `forecastPrecip` and `forecastWmo` arrays.
 *
 * @returns {{ modelsTbl: Map<string, object>, forecastPrecip: Array<number|null>, forecastWmo: Array<number|null> }}
 */
/*
 * [NL] Multi-model neerslagconsensus & radar-nowcast
 * Combineert de 4 geconfigureerde weermodellen (bv. KNMI, AROME, ICON-EU, ECMWF)
 * per toekomstig uurslot tot een robuuste neerslagverwachting en voegt voor de
 * korte termijn (volgende ~2 uur) de radar-nowcast toe.
 * Belangrijk: historische neerslag vóór `nowStr` wordt NIET overschreven, zodat
 * de modderindex op de werkelijke voorbije regen blijft rekenen.
 */
function applyMultiModelConsensus(raw, consensusRaw, nowStr, radarMap, consensusModels, timeZone = "Europe/Brussels", nowMs = null) {
  // Tabel met neerslag per model per uur (voor de UI-tooltip en onzekerheidsstraf).
  const modelsTbl = new Map();
  modelsTbl._byUtc = new Map();
  // Basis-uurlijkse forecast uit de primaire Open-Meteo call.
  const baseH = raw.hourly || {};
  const baseTimes = baseH.time || [];
  const modelsByIdx = new Array(baseTimes.length).fill(null);
  // Maak kopieën van neerslag en WMO-code zodat de originele historische arrays intact blijven (voor de modderindex).
  const forecastPrecip = [...(baseH.precipitation || [])];
  const forecastWmo = [...(baseH.weather_code || [])];
  // Controleer of er überhaupt multi-model consensusdata of radardata aanwezig is.
  const hasCons = Boolean(consensusRaw?.hourly?.time);
  if (!hasCons && !radarMap) return { modelsTbl, modelsByIdx, forecastPrecip, forecastWmo };

  // Disambigueer herhaalde lokale wintertijduren via unieke UTC-tijdstippen.
  const baseUtc = resolveHourlyTimesUtc(baseTimes, timeZone);
  const nowSlotUtc = resolveNowSlotUtc(nowStr, timeZone, nowMs);

  // Bouw een snelle tijdstip -> index lookup-map (op unieke UTC-ms, met string-fallback voor niet-ISO testdata).
  const consH = hasCons ? consensusRaw.hourly : null;
  const consByUtc = new Map();
  const consByStr = new Map();
  if (consH && Array.isArray(consH.time)) {
    const consUtc = resolveHourlyTimesUtc(consH.time, timeZone);
    for (let i = 0; i < consH.time.length; i++) {
      if (consUtc[i] !== null && !consByUtc.has(consUtc[i])) {
        consByUtc.set(consUtc[i], i);
      }
      if (!consByStr.has(consH.time[i])) {
        consByStr.set(consH.time[i], i);
      }
    }
  }

  for (let idx = 0; idx < baseTimes.length; idx++) {
    const t = baseTimes[idx];
    const u = baseUtc[idx];
    // Sla alle historische uren over: neerslag vóór het actuele uur mag niet door modelconsensus worden overschreven.
    if (u !== null && nowSlotUtc !== null ? u < nowSlotUtc : t < nowStr) continue;
    const ci = u !== null
      ? (consByUtc.has(u) ? consByUtc.get(u) : null)
      : (consByStr.has(t) ? consByStr.get(t) : null);
    const rmm = radarMap
      ? (u !== null && radarMap._byUtc
          ? (radarMap._byUtc.has(u) ? radarMap._byUtc.get(u) : null)
          : (radarMap.has(t) ? radarMap.get(t) : null))
      : null;
    // Geen consensusdata én geen radar voor dit uur? Laat de basisforecast ongewijzigd.
    if (ci === null && rmm === null) continue;

    // Verzamel alle geldige neerslagwaarden (`pVals`) en WMO-weercodes (`wVals`) uit de 4 modellen.
    const pVals = [];
    const wVals = [];
    const mObj = {};
    let hasModels = false;

    if (ci !== null && consH) {
      for (const m of consensusModels) {
        const pv = vecRefSafe(consH[`precipitation_${m}`], ci);
        const wv = vecRefSafe(consH[`weather_code_${m}`], ci);
        const shortK = CONSENSUS_SHORT_NAMES[m] || m;
        if (pv !== null) {
          const pf = safeFloat(pv, 0.0);
          pVals.push(pf);
          mObj[shortK] = roundDec(pf, 2);
          hasModels = true;
        }
        if (wv !== null) {
          wVals.push(roundInt(safeFloat(wv, 0.0)));
        }
      }
    }

    // Voeg eventuele radarmeting (Buienradar of 15-min nowcast) toe aan het overzicht per bron.
    if (rmm !== null) {
      mObj.radar = roundDec(rmm, 2);
      hasModels = true;
    }
    if (hasModels) {
      modelsTbl.set(t, mObj);
      modelsByIdx[idx] = mObj;
      if (u !== null) modelsTbl._byUtc.set(u, mObj);
    }

    let modelP;
    if (pVals.length > 0) {
      modelP = roundDec(medianFloat(pVals), 2);
      forecastPrecip[idx] = modelP;
    } else {
      modelP = safeFloat(vecRefSafe(forecastPrecip, idx), 0.0);
    }

    const radarOverride = rmm !== null && rmm > modelP && rmm >= 0.05;
    let blendedP = modelP;
    if (radarOverride) {
      blendedP = roundDec(rmm, 2);
      forecastPrecip[idx] = blendedP;
    }

    if (wVals.length > 0) {
      const isSevereWmo = (c) =>
        c >= 95 || c === 56 || c === 57 || c === 66 || c === 67 || (c >= 71 && c <= 77) || c === 85 || c === 86;
      const severeCodes = wVals.filter(isSevereWmo);
      const drizzleCodes = wVals.filter((c) => c >= 51 && c <= 57);
      if (severeCodes.length >= 2 || (severeCodes.length > 0 && severeCodes.length * 2 >= wVals.length)) {
        severeCodes.sort((a, b) => a - b);
        forecastWmo[idx] = severeCodes[Math.floor(severeCodes.length / 2)];
      } else if (blendedP < 0.15 && drizzleCodes.length >= 2) {
        drizzleCodes.sort((a, b) => a - b);
        forecastWmo[idx] = drizzleCodes[Math.floor(drizzleCodes.length / 2)];
      } else if (blendedP < 0.15) {
        const dryCodes = wVals.filter((c) => c < 51);
        const curCode = roundInt(safeFloat(vecRefSafe(forecastWmo, idx), 0.0));
        if (dryCodes.length > 0) {
          dryCodes.sort((a, b) => a - b);
          forecastWmo[idx] = dryCodes[Math.floor(dryCodes.length / 2)];
        } else if (curCode >= 51 && !isSevereWmo(curCode)) {
          forecastWmo[idx] = 2;
        }
      } else {
        const rainCodes = wVals.filter((c) => c >= 51);
        const pool = rainCodes.length > 0 ? rainCodes : wVals;
        pool.sort((a, b) => a - b);
        forecastWmo[idx] = pool[Math.floor(pool.length / 2)];
      }
    }

    if (radarOverride && blendedP >= 0.08 && safeFloat(vecRefSafe(forecastWmo, idx), 0.0) < 51.0) {
      forecastWmo[idx] = blendedP >= 0.5 ? 61 : 51;
    }
  }

  return { modelsTbl, modelsByIdx, forecastPrecip, forecastWmo };
}

// --- 8. Mud Index, Wind Advice & Ride Scores ---

/**
 * Compute the Offroad Mud Index (`0..100`) at hourly index `idx`.
 *
 * Combines four physical components scaled by `soilFactor`:
 * - **Weighted 7-day rain minus 48h ET0 evaporation** (max 48 pts), where days 4–7
 *   [NL] ET0 = referentie-verdamping (evapotranspiratie in mm): hoe hoger, hoe sneller de ondergrond droogt.
 *   (`72–168h`) carry an ET0-dependent cold-persistence weight so multi-day winter rain
 *   lingers on slow-drying loam while drying quickly in warm/sunny weather.
 * - **Multi-layer soil moisture (`0–1 / 1–3 / 3–9 cm`)** weighted `45% / 35% / 20%` and
 *   normalized over `0.18..0.40 m³/m³` (max 30 pts) so subsurface saturation persists even
 *   when the top 1 cm crusts over.
 * - **Persistence / drizzle wet hours** in the last 36h (max 12 pts)
 * - **Fresh rain boost** over the last 6h (max 8 pts)
 * - **Low-evaporation winter saturation boost** (+6 pts when `soil >= 0.35`, `ET0_48h < 1.5 mm`, and `rain_48h >= 2 mm`)
 * - Plus a **+15 pt thaw-mud penalty** when overnight frost (`<= 0°C`) thaws (`>= 1.5°C`) on wet soil.
 *
 * @param {object} hourly - Open-Meteo `hourly` object (with unmutated historical precipitation).
 * @param {number} idx - Target hour index.
 * @param {number} soilFactor - Soil drainage multiplier (e.g. `1.0` sandy loam, `1.2` heavy loam).
 * @param {string} soilType - Human-readable soil label (e.g. `"zandleem"`).
 */
export function computeMudAtIndex(hourly, idx, soilFactor, soilType) {
  // Lees de benodigde uurlijkse arrays uit het Open-Meteo `hourly`-object (met lege array als fallback).
  const precip = hourly.precipitation || [];
  const et0 = hourly.et0_fao_evapotranspiration || []; // ET0 = referentie-verdamping (mm/u).
  const soil = hourly.soil_moisture_0_to_1cm || [];    // Bodemvocht bovenste laag (0–1 cm).
  const soil1_3 = hourly.soil_moisture_1_to_3cm || []; // Bodemvocht middenlaag (1–3 cm).
  const soil3_9 = hourly.soil_moisture_3_to_9cm || []; // Bodemvocht diepere laag (3–9 cm).
  const temps = hourly.temperature_2m || [];           // Luchttemperatuur op 2 m hoogte (°C).

  // Tel de gevallen regen op per tijdvak in het verleden (recente regen telt zwaarder dan oude regen).
  const rain12h = sumRange(precip, idx - 11, idx + 1);      // Laatste 12 uur.
  const rain12_24h = sumRange(precip, idx - 23, idx - 11);  // 12 tot 24 uur geleden.
  const rain24_48h = sumRange(precip, idx - 47, idx - 23);  // 24 tot 48 uur geleden.
  const rain48_72h = sumRange(precip, idx - 71, idx - 47);  // 48 tot 72 uur geleden.
  const rain72_120h = sumRange(precip, idx - 119, idx - 71);  // Dag 4–5 geleden.
  const rain120_168h = sumRange(precip, idx - 167, idx - 119); // Dag 6–7 geleden.
  const rain24h = rain12h + rain12_24h;   // Totale regen afgelopen 24 uur.
  const rain48h = rain24h + rain24_48h;   // Totale regen afgelopen 48 uur.
  const rain72h = rain48h + rain48_72h;
  const rain7d = rain72h + rain72_120h + rain120_168h;
  const et0_48h = sumRange(et0, idx - 47, idx + 1);
  const et0_72h = sumRange(et0, idx - 71, idx + 1);
  const rawSoil0 = vecRefSafe(soil, idx);
  const rawSoil1 = vecRefSafe(soil1_3, idx);
  const rawSoil3 = vecRefSafe(soil3_9, idx);
  const hasSoil0 = typeof rawSoil0 === "number" && Number.isFinite(rawSoil0);
  const hasSoil1 = typeof rawSoil1 === "number" && Number.isFinite(rawSoil1);
  const hasSoil3 = typeof rawSoil3 === "number" && Number.isFinite(rawSoil3);
  const soilDataComplete = hasSoil0 && hasSoil1 && hasSoil3;
  const soilDataConfidence = soilDataComplete ? "high" : hasSoil0 ? "partial" : "low";
  const soil0 = safeFloat(rawSoil0, 0.25);
  const soil1 = safeFloat(rawSoil1, soil0);
  const soil3 = safeFloat(rawSoil3, soil1);
  const soilNow = soil0 * 0.45 + soil1 * 0.35 + soil3 * 0.20;
  const tempNow = safeFloat(vecRefSafe(temps, idx), 10.0);

  const tStart = Math.max(0, idx - 11);
  const tEnd = Math.min(temps.length, idx + 1);
  let minTemp12h = tempNow;
  if (tEnd > tStart) {
    minTemp12h = Infinity;
    for (let i = tStart; i < tEnd; i++) {
      minTemp12h = Math.min(minTemp12h, safeFloat(vecRefSafe(temps, i), 10.0));
    }
  }
  const thawMud = minTemp12h <= 0.0 && tempNow >= 1.5 && soilNow >= 0.3;

  // Days 4-7 rain lingers strongly in cold/low-ET0 weather (coldFactor=1.0) and fades in warm/sunny weather (0.25).
  const coldFactor = Math.max(0.25, Math.min(1.0, 1.0 - (et0_72h - 2.0) / 8.0));
  const weightedRain =
    rain12h * 1.0 +
    rain12_24h * 0.85 +
    rain24_48h * 0.6 +
    rain48_72h * 0.35 +
    rain72_120h * (0.28 * coldFactor) +
    rain120_168h * (0.16 * coldFactor);
  const effectiveRain = Math.max(0.0, weightedRain - et0_48h * 0.75);
  const rainScore = Math.min(48.0, (effectiveRain / 15.0) * 48.0);

  const soilNorm = Math.max(0.0, Math.min(1.0, (soilNow - 0.18) / (0.40 - 0.18)));
  const soilScore = soilNorm * 30.0;

  const wetStart = Math.max(0, idx - 35);
  const wetEnd = Math.min(precip.length, idx + 1);
  let wetHours36h = 0;
  for (let i = wetStart; i < wetEnd; i++) {
    if (safeFloat(vecRefSafe(precip, i), 0.0) >= 0.1) wetHours36h++;
  }
  const drizzleScore = Math.min(12.0, wetHours36h * 0.85);

  const rain3h = sumRange(precip, idx - 2, idx + 1);
  const rain6h = sumRange(precip, idx - 5, idx + 1);
  const freshBoost = Math.min(8.0, rain6h * 2.5);
  const winterWetBoost = soilNow >= 0.35 && et0_48h < 1.5 && rain48h >= 2.0 ? 6.0 : 0.0;

  const rawScore = (rainScore + soilScore + drizzleScore + freshBoost + winterWetBoost) * soilFactor + (thawMud ? 15.0 : 0.0);
  const score = roundInt(Math.max(0.0, Math.min(100.0, rawScore)));
  const frozen = tempNow <= 0.5;

  let level, label, color, advice;
  if (frozen && score >= 35) {
    level = "frozen";
    label = "Opgevroren / kans op ijzel";
    color = "#38bdf8";
    advice = "Natte ondergrond rond of onder het vriespunt: sporen kunnen keihard bevroren zijn, maar let op gladde bruggen en ijzel in schaduwzones.";
  } else if (thawMud) {
    level = score < 80 ? "muddy" : "soaked";
    label = "Opdooi / plakkerige modder";
    color = score < 80 ? "#fb923c" : "#f87171";
    advice = `Opdooi na nachtvorst op ${soilType}: bovenlaag wordt snel glibberig en plakkerig. Kies beter voor verharde wegen of stevige gravel.`;
  } else if (score < 20) {
    level = "dry";
    label = "Droog & snel";
    color = "#4ade80";
    advice = `Trage wegen (${soilType}) liggen er droog en snel bij. Ideaal gravel- en MTB-weer.`;
  } else if (score < 40) {
    level = "damp";
    label = "Licht vochtig";
    color = "#a3e635";
    advice = `Goede grip op ${soilType} met hoogstens enkele vochtige plekken in het bos.`;
  } else if (score < 60) {
    level = "wet";
    label = "Vochtig / plassen";
    color = "#facc15";
    advice = `Plassen in laaggelegen stukken en boswegen (${soilType}). Spatborden of profiel zijn handig.`;
  } else if (score < 80) {
    level = "muddy";
    label = "Modderig";
    color = "#fb923c";
    advice = `Zware ${soilType} en modder op onverharde veldwegen. Kies liever voor stevige gravel of verharde wegen.`;
  } else {
    level = "soaked";
    label = "Zeer drassig / zware modder";
    color = "#f87171";
    advice = `Trage wegen (${soilType}) zijn verzadigd. Blijf vandaag best op asfalt, jaagpaden of fietssnelwegen.`;
  }

  return {
    score,
    level,
    label,
    color,
    advice,
    frozen,
    thaw_mud: thawMud,
    soil_type: soilType,
    rain_3h_mm: roundDec(rain3h, 2),
    rain_6h_mm: roundDec(rain6h, 1),
    rain_12h_mm: roundDec(rain12h, 1),
    rain_24h_mm: roundDec(rain24h, 1),
    rain_48h_mm: roundDec(rain48h, 1),
    rain_72h_mm: roundDec(rain72h, 1),
    rain_7d_mm: roundDec(rain7d, 1),
    et0_48h_mm: roundDec(et0_48h, 1),
    soil_moisture: roundDec(soilNow, 3),
    soil_data_complete: soilDataComplete,
    soil_data_confidence: soilDataConfidence,
    breakdown: {
      rain_pts: roundDec(rainScore, 1),
      soil_pts: roundDec(soilScore, 1),
      drizzle_pts: roundDec(drizzleScore, 1),
      wet_hours_36h: wetHours36h,
      fresh_pts: roundDec(freshBoost, 1),
      winter_pts: roundDec(winterWetBoost, 1),
      thaw_pts: thawMud ? 15 : 0,
      soil_factor: roundDec(soilFactor, 2),
    },
  };
}

/**
 * Compute wind metrics and recommended outbound/return compass directions for a ride
 * starting at `idx` (`rideHours` later for return wind). Prefers departing into a headwind
 * so the rider enjoys a tailwind on the return leg.
 */
/*
 * [NL] Windadvies (heenweg / terugweg)
 * Bepaalt op basis van de gemiddelde windrichting over `rideHours` vanaf `idx`
 * in welke richting je best vertrekt (tegenwind heen, rugwind terug) zodat je
 * aan het einde van je rit minder vermoeid naar huis fietst.
 */
function computeWindAdvice(hourly, idx, rideHours = 2) {
  // Lees windsnelheid, windstoten en windrichting (allemaal op 10 m hoogte) uit het hourly-object.
  const speeds = hourly.wind_speed_10m || [];
  const gusts = hourly.wind_gusts_10m || [];
  const dirs = hourly.wind_direction_10m || [];

  // Haal de windwaarden bij vertrek (`idx`) op; `fmod(..., 360)` normaliseert de hoek tussen 0° en 360°.
  const speedNow = safeFloat(vecRefSafe(speeds, idx), 0.0);
  const gustNow = safeFloat(vecRefSafe(gusts, idx), 0.0);
  const dirFromNow = fmod(safeFloat(vecRefSafe(dirs, idx), 0.0), 360.0);

  // Bepaal het uurslot van het keermoment (`idx + max(1, round(rideHours / 2))`), gelijk aan `computeDynamicWind` in `app.js`.
  const retOffset = Math.max(1, Math.round(rideHours / 2));
  const rawRetIdx = idx + retOffset;
  const hasReturnForecast = rawRetIdx < speeds.length;
  const retIdx = Math.min(Math.max(0, speeds.length - 1), rawRetIdx);
  // Haal de verwachte windwaarden voor de terugweg op.
  const speedRet = safeFloat(vecRefSafe(speeds, retIdx), 0.0);
  const gustRet = safeFloat(vecRefSafe(gusts, retIdx), 0.0);
  const dirFromRet = fmod(safeFloat(vecRefSafe(dirs, retIdx), 0.0), 360.0);

  // Als de terugweg buiten de forecast valt of wind wegvalt (< 8 km/u bij >= 8 km/u vertrek), richten we ons op de huidige wind.
  const calmReturn = hasReturnForecast && speedRet < 8.0 && speedNow >= 8.0;
  // Kies de vertrekrichting tegen de relevante wind in, zodat de terugweg (180° omgekeerd) rugwind geeft.
  const departDeg = (!hasReturnForecast || calmReturn) ? dirFromNow : dirFromRet;
  const returnDeg = fmod(departDeg + 180.0, 360.0);

  // Vertaal graden naar kompasrichtingen (bv. ZW, NO) en km/u naar Beaufort (Bft).
  const fromCompass = degToCompass(dirFromNow);
  const departCompass = degToCompass(departDeg);
  const returnCompass = degToCompass(returnDeg);
  const bftNow = kmhToBft(speedNow);
  const bftRet = kmhToBft(speedRet);

  // Bereken de kleinste hoekverschuiving tussen vertrek- en terugwegwind (0–180°).
  const shift = Math.abs(fmod(dirFromRet - dirFromNow + 180.0, 360.0) - 180.0);
  // Geef een waarschuwing als de wind tijdens de rit 35° of meer draait.
  const windShiftNote =
    hasReturnForecast && shift >= 35.0
      ? `Let op: wind draait van ${fromCompass} naar ${degToCompass(dirFromRet)} over ${rideHours} uur.`
      : null;

  // Stel de korte Nederlandse adviestekst voor de PWA op (houd rekening met `hasReturnForecast`).
  let summary;
  if (!hasReturnForecast) {
    if (speedNow < 8.0) {
      summary = `Weinig wind bij vertrek (${bftNow} Bft · ${roundInt(speedNow)} km/u); terugkeermoment niet in voorspelling.`;
    } else {
      summary = `Vertrek richting ${departCompass} tegen de huidige wind; voor het terugkeermoment is nog geen windvoorspelling beschikbaar.`;
    }
  } else if (speedNow < 8.0 && speedRet < 10.0) {
    summary = `Weinig wind (${bftNow} Bft · ${roundInt(speedNow)} km/u) — je kunt vandaag vrij in elke richting vertrekken.`;
  } else if (calmReturn) {
    summary = `Vertrek richting ${departCompass} tegen de huidige wind; op de terugweg wordt weinig wind verwacht.`;
  } else {
    summary = `Vertrek richting ${departCompass} met tegenwind, dan keer je richting ${returnCompass} met rugwind terug.`;
  }

  let gustWarning = false;
  for (let i = idx; i <= retIdx; i++) {
    if (safeFloat(vecRefSafe(gusts, i), 0.0) >= 45.0) {
      gustWarning = true;
      break;
    }
  }

  return {
    speed_kmh: roundDec(speedNow, 1),
    gusts_kmh: roundDec(gustNow, 1),
    bft: bftNow,
    from_deg: roundInt(dirFromNow),
    from_compass: fromCompass,
    return_speed_kmh: roundDec(speedRet, 1),
    return_gusts_kmh: roundDec(gustRet, 1),
    return_bft: bftRet,
    depart_deg: roundInt(departDeg),
    depart_compass: departCompass,
    return_deg: roundInt(returnDeg),
    return_compass: returnCompass,
    has_return_forecast: hasReturnForecast,
    anchor: null,
    summary,
    wind_shift_note: windShiftNote,
    gust_warning: gustWarning,
  };
}

export function computeOffroadScore(mudScore, frozen, precipH, windSpeed, gustWarning, temp) {
  // Start met een perfecte score van 100 punten.
  let score = 100;
  // Trek de basis-modderstraf af (62% van de modderindex).
  score -= roundInt(mudScore * 0.62);
  // Extra drempelstraf bij zware modder zodat diep verzadigde trails duidelijk lager scoren.
  if (mudScore >= 75) score -= 12;
  else if (mudScore >= 60) score -= 8;
  else if (mudScore >= 45) score -= 4;
  // Opgevroren modder (sporen/ijs) is verraderlijk op MTB/gravel: extra aftrek.
  if (frozen && mudScore >= 35) score -= 18;
  // Trek actuele regen af (12 punten per mm/u, maximaal 30 punten).
  score -= Math.min(30, roundInt(precipH * 12.0));
  // Harde bovengrenzen: bij veel modder of regen mag de score niet te rooskleurig zijn.
  if (mudScore >= 40 || precipH >= 0.2) score = Math.min(score, 59);
  else if (mudScore >= 20) score = Math.min(score, 79);
  else if (mudScore >= 10) score = Math.min(score, 89);
  // Geleidelijke windstraf boven 22 km/u (maximaal 18 punten).
  if (windSpeed > 22.0) score -= Math.min(18, roundInt((windSpeed - 22.0) * 0.7));
  // Extra aftrek bij gevaarlijke windstoten (bv. kans op vallende takken in het bos).
  if (gustWarning) score -= 10;
  // Extra aftrek bij koude/vorstgevaar (< 2 °C).
  if (temp < 2.0) score -= 10;
  // Klem de eindscore altijd netjes tussen 0 en 100.
  return Math.max(0, Math.min(100, score));
}

function countWetModels(pm) {
  if (!pm || typeof pm !== "object") return 0;
  let cnt = 0;
  for (const [k, v] of Object.entries(pm)) {
    if (k !== "radar" && typeof v === "number" && v >= 0.2) cnt++;
  }
  return cnt;
}

/**
 * Penalize ride scores (0–8 pts) when neighbouring NWP models disagree about rain around `idx`,
 * [NL] NWP = Numerical Weather Prediction (de 4 aparte weermodellen die we vergelijken).
 * tapered down once rain is already reflected in `precipH`.
 */
/*
 * [NL] Modelonzekerheids-straf
 * Geeft een kleine aftrek op de ritscore wanneer de 4 weermodellen het sterk
 * oneens zijn over neerslag in hetzelfde uurslot (bv. 2 modellen droog, 2 nat).
 */
function computeModelUncertaintyPenalty(precipModelsMap, times, idx, precipH, timeZone = "Europe/Brussels") {
  // Bekijk een venster van 3 uur rond `idx`: het uur ervoor, het uur zelf en het uur erna.
  const start = Math.max(0, idx - 1);
  const end = Math.min(times.length, idx + 2);
  const timesUtc = precipModelsMap?._byUtc ? resolveHourlyTimesUtc(times, timeZone) : null;
  // Houd bij hoeveel weermodellen maximaal regen voorspellen in één van die 3 uren.
  let maxWetModels = 0;
  for (let i = start; i < end; i++) {
    // Haal de neerslagvoorspelling per model op (UTC-sleutel voor dubbele wintertijduren, anders tijdstring).
    const pm = precipModelsMap
      ? (timesUtc && timesUtc[i] !== null ? precipModelsMap._byUtc.get(timesUtc[i]) : precipModelsMap.get(times[i]))
      : null;
    // Update het maximum aantal "natte" modellen (regen >= 0.2 mm/u).
    maxWetModels = Math.max(maxWetModels, countWetModels(pm));
  }
  // 2+ natte modellen = 14 punten onzekerheidsstraf; 1 nat model = 8 punten; 0 = geen straf.
  const rawPen = maxWetModels >= 2 ? 14 : maxWetModels === 1 ? 8 : 0;
  // Bouw de straf af naarmate die regen al in `precipH` is verrekend (om dubbel straffen te voorkomen).
  return Math.max(0, rawPen - roundInt(precipH * 14.0));
}

/**
 * Compute the single-hour Onroad / Road-cycling score (`0..100`) from active precipitation,
 * recent rain (`3h/6h/12h/24h`) adjusted by solar + wind + temperature + humidity drying rate,
 * ice risk (`<= 1°C` with moisture), fog visibility, wind/gusts, and model uncertainty.
 */
export function computeOnroadScore(
  precipH, rain3h, rain6h, rain12h, rain24h,
  temp, hum, solar, windSpeed, gustWarning, visM,
  uncertaintyPenalty, dayRainMm
) {
  const tempFactor = temp < 5.0 ? 0.25 : temp < 10.0 ? 0.45 : temp < 16.0 ? 0.75 : 1.0;
  const humFactor = hum >= 95.0 ? 0.0 : hum >= 90.0 ? 0.1 : hum >= 82.0 ? 0.4 : hum >= 72.0 ? 0.7 : 1.0;
  const dryRate =
    ((solar >= 220.0 ? 0.9 : solar >= 100.0 ? 0.45 : 0.0) +
      (windSpeed >= 18.0 ? 0.5 : windSpeed >= 10.0 ? 0.25 : 0.0)) *
    tempFactor *
    humFactor;

  const effR3 = Math.max(0.0, rain3h - dryRate * 0.5);
  const effR6 = Math.max(0.0, rain6h - dryRate);
  const fogPenalty = visM < 500.0 ? 12 : visM < 1000.0 ? 6 : 0;

  let roadPenalty = 0;
  if (temp <= 1.0 && (precipH >= 0.05 || effR3 >= 0.15 || effR6 >= 0.3 || hum >= 90.0)) {
    roadPenalty = 55;
  } else if (precipH >= 0.5 || effR3 >= 1.5 || effR6 >= 3.0) {
    roadPenalty = 40;
  } else if (
    precipH >= 0.1 ||
    effR3 >= 0.3 ||
    effR6 >= 1.0 ||
    (hum >= 93.0 && temp < 10.0 && (rain6h >= 0.4 || rain12h >= 1.0)) ||
    (rain24h >= 5.0 && temp < 10.0 && hum >= 78.0) ||
    (rain24h >= 3.0 && temp < 6.0 && hum >= 82.0)
  ) {
    roadPenalty = 32;
  } else if (
    effR6 >= 0.35 ||
    (rain6h >= 0.4 && hum >= 82.0 && temp < 12.0) ||
    (rain12h >= 0.8 && temp < 10.0 && hum >= 85.0) ||
    (hum >= 93.0 && solar < 100.0 && (rain6h >= 0.2 || rain12h >= 0.6 || rain24h >= 2.0))
  ) {
    roadPenalty = 14;
  } else if (
    precipH >= 0.05 ||
    effR3 >= 0.1 ||
    effR6 >= 0.2 ||
    (rain12h >= 0.4 && temp < 12.0 && hum >= 78.0) ||
    (rain24h >= 0.8 && temp < 10.0 && hum >= 85.0) ||
    (rain24h >= 1.5 && temp < 8.0 && hum >= 65.0) ||
    (rain24h >= 2.0 && temp < 12.0 && hum >= 72.0) ||
    (rain24h >= 4.0 && temp < 10.0) ||
    (hum >= 95.0 && solar < 80.0 && (rain24h >= 0.5 || (hum >= 97.0 && windSpeed < 12.0)))
  ) {
    roadPenalty = 10;
  }

  // Begin met een maximale score van 100 en trek de weg-/asfaltstraf en miststraf af.
  let score = 100 - roadPenalty - fogPenalty;
  // Trek actuele regen af (14 punten per mm/u, maximaal 35 punten aftrek).
  score -= Math.min(35, roundInt(precipH * 14.0));
  // Trek eventuele modelonzekerheid af (wanneer de 4 weermodellen het oneens zijn).
  score -= Math.max(0, uncertaintyPenalty);
  // Boven 14 km/u wind geven we een geleidelijke windstraf (maximaal 22 punten).
  if (windSpeed > 14.0) score -= Math.min(22, roundInt((windSpeed - 14.0) * 0.8));
  // Extra straf bij gevaarlijke windstoten.
  if (gustWarning) score -= 12;
  // Extra straf bij vorstgevaar / koud wegdek (< 2 °C).
  if (temp < 2.0) score -= 10;
  // Extra straf bij zeer vochtige/verzadigde lucht (asfalt blijft lang nat en glad).
  if (hum >= 93.0 && temp < 10.0) score -= 5;
  else if (hum >= 93.0 && roadPenalty >= 10) score -= 3;
  // Begrens de maximale score als het wegdek nat (max 68) of licht vochtig (max 79) is, of als het regent (max 58).
  if (roadPenalty >= 32) score = Math.min(score, 68);
  else if (roadPenalty >= 10) score = Math.min(score, 79);
  if (precipH >= 0.2) score = Math.min(score, 58);
  // Ook bij significante dagregen blijft de score begrensd om te optimistische scores te voorkomen.
  if (dayRainMm >= 1.0) score = Math.min(score, 85);
  else if (dayRainMm >= 0.5) score = Math.min(score, 90);
  // Klem het eindresultaat altijd netjes tussen 0 en 100.
  return Math.max(0, Math.min(100, score));
}

/**
 * Estimate the asphalt wetness, black-ice, drizzle (WMO `51–57`), and fog penalty
 * for a single hourly slot, used when scoring multi-hour Onroad ride windows.
 */
/*
 * [NL] Asfalt-droging / natheidsstraf (Onroad)
 * Schat in hoe nat en glad het asfalt is op basis van recente regen,
 * luchtvochtigheid, temperatuur en verdamping, zodat de onroad-score niet
 * meteen naar 100 springt zodra het stopt met regenen.
 */
function slotAsphaltPenalty(slot) {
  // Lees actuele regen en recente neerslagtotalen (3u, 6u, 12u, 24u) uit het uurslot.
  const pNow = safeFloat(slot.precip_mm, 0.0);
  const mud = slot.mud || {};
  const r3 = safeFloat(mud.rain_3h_mm, 0.0);
  const r6 = safeFloat(mud.rain_6h_mm, 0.0);
  const r12 = safeFloat(mud.rain_12h_mm ?? mud.rain_24h_mm, 0.0);
  const r24 = safeFloat(mud.rain_24h_mm, 0.0);
  // Lees temperatuur, luchtvochtigheid, zonnestraling (W/m²), wind, zicht en WMO-weercode.
  const temp = safeFloat(slot.temp_c, 10.0);
  const hum = safeFloat(slot.humidity_pct, 70.0);
  const solar = safeFloat(slot.solar_wm2, 0.0);
  const wind = safeFloat(slot.wind?.speed_kmh, 0.0);
  const vis = safeFloat(slot.visibility_m, 10000.0);
  const wmo = roundInt(safeFloat(slot.weather?.code, -1));
  // Detecteer motregen op basis van WMO-codes (51 = licht, 53/55 = matig/zwaar, 56/57 = aanvriezend).
  const heavyDrizzle = wmo === 53 || wmo === 55 || wmo === 56 || wmo === 57;
  const lightDrizzle = wmo === 51;

  // Bereken hoe snel het asfalt opdroogt: kouder en vochtiger weer vertraagt het drogen sterk.
  const tempFactor = temp < 5.0 ? 0.25 : temp < 10.0 ? 0.45 : temp < 16.0 ? 0.75 : 1.0;
  const humFactor = hum >= 95.0 ? 0.0 : hum >= 90.0 ? 0.1 : hum >= 82.0 ? 0.4 : hum >= 72.0 ? 0.7 : 1.0;
  const dryRate =
    ((solar >= 220.0 ? 0.9 : solar >= 100.0 ? 0.45 : 0.0) +
      (wind >= 18.0 ? 0.5 : wind >= 10.0 ? 0.25 : 0.0)) *
    tempFactor *
    humFactor;

  // Trek de geschatte verdamping af van de regen van de afgelopen 3 en 6 uur.
  const effR3 = Math.max(0.0, r3 - dryRate * 0.5);
  const effR6 = Math.max(0.0, r6 - dryRate);
  // Extra straf bij beperkt zicht door mist (< 500 m = 12 pt, < 1000 m = 6 pt).
  const fogPen = vis < 500.0 ? 12 : vis < 1000.0 ? 6 : 0;

  let roadPen = 0;
  if (temp <= 1.0 && (pNow >= 0.05 || effR3 >= 0.15 || effR6 >= 0.3 || hum >= 90.0 || lightDrizzle || heavyDrizzle)) {
    roadPen = 55;
  } else if (pNow >= 0.5 || effR3 >= 1.5 || effR6 >= 3.0) {
    roadPen = 40;
  } else if (
    pNow >= 0.1 ||
    effR3 >= 0.3 ||
    effR6 >= 1.0 ||
    (heavyDrizzle && hum >= 85.0) ||
    (hum >= 93.0 && temp < 10.0 && (r6 >= 0.4 || r12 >= 1.0)) ||
    (r24 >= 5.0 && temp < 10.0 && hum >= 78.0) ||
    (r24 >= 3.0 && temp < 6.0 && hum >= 82.0)
  ) {
    roadPen = 32;
  } else if (
    effR6 >= 0.35 ||
    heavyDrizzle ||
    (lightDrizzle && hum >= 88.0) ||
    (r6 >= 0.4 && hum >= 82.0 && temp < 12.0) ||
    (r12 >= 0.8 && temp < 10.0 && hum >= 85.0) ||
    (hum >= 93.0 && solar < 100.0 && (r6 >= 0.2 || r12 >= 0.6 || r24 >= 2.0))
  ) {
    roadPen = 14;
  } else if (
    pNow >= 0.05 ||
    effR3 >= 0.1 ||
    effR6 >= 0.2 ||
    lightDrizzle ||
    (r12 >= 0.4 && temp < 12.0 && hum >= 78.0) ||
    (r24 >= 0.8 && temp < 10.0 && hum >= 85.0) ||
    (r24 >= 1.5 && temp < 8.0 && hum >= 65.0) ||
    (r24 >= 2.0 && temp < 12.0 && hum >= 72.0) ||
    (r24 >= 4.0 && temp < 10.0) ||
    (hum >= 95.0 && solar < 80.0 && (r24 >= 0.2 || r12 >= 0.1 || (hum >= 97.0 && wind < 12.0)))
  ) {
    roadPen = 10;
  }

  return roadPen + fogPen;
}

function parseSlotTimeParts(slot) {
  const t = slot?.time;
  if (typeof t !== "string" || t.length < 16) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t)) return null;
  const y = Number(t.slice(0, 4));
  const mo = Number(t.slice(5, 7));
  const d = Number(t.slice(8, 10));
  const hh = Number(t.slice(11, 13));
  const mm = Number(t.slice(14, 16));
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  const ts = Date.UTC(y, mo - 1, d, hh, mm);
  const dt = new Date(ts);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { ts, hh, y, mo, d, mm, dateStr: t.slice(0, 10) };
}

function resolveSlotUtcInstants(slot, timeZone = "Europe/Brussels") {
  const t = slot?.time;
  if (typeof t !== "string" || t.length < 16) return [];
  const rawTz = typeof timeZone === "string" && timeZone.trim() ? timeZone.trim() : "Europe/Brussels";
  const fmtCache = resolveSlotUtcInstants._fmtCache || (resolveSlotUtcInstants._fmtCache = new Map());
  const isUtc = rawTz === "UTC" || rawTz === "Etc/UTC" || rawTz === "GMT";
  const cacheTzKey = isUtc ? "UTC" : rawTz;

  let entry = fmtCache.get(cacheTzKey);
  if (!entry) {
    if (isUtc) {
      entry = { tz: "UTC", fmt: null, dayCache: null, slotCache: new Map() };
      if (fmtCache.size >= 64) fmtCache.clear();
      fmtCache.set("UTC", entry);
    } else {
      let tz = rawTz;
      let fmt;
      try {
        fmt = new Intl.DateTimeFormat("en-GB", {
          timeZone: tz,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        });
      } catch (_) {
        tz = "Europe/Brussels";
        entry = fmtCache.get(tz);
        if (!entry) {
          fmt = new Intl.DateTimeFormat("en-GB", {
            timeZone: tz,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
          });
          entry = { tz, fmt, dayCache: new Map(), slotCache: new Map() };
          if (fmtCache.size >= 64) fmtCache.clear();
          fmtCache.set(tz, entry);
        }
      }
      if (!entry) {
        entry = { tz, fmt, dayCache: new Map(), slotCache: new Map() };
        if (fmtCache.size >= 64) fmtCache.clear();
        fmtCache.set(tz, entry);
      }
    }
  }

  const key = t.length === 16 ? t : t.slice(0, 16);
  const cached = entry.slotCache.get(key);
  if (cached !== undefined) return cached;

  const p = parseSlotTimeParts(slot);
  if (!p) return [];

  let instants;
  if (entry.fmt === null) {
    instants = [p.ts];
  } else {
    const fmt = entry.fmt;
    const wallClockMs = (utcMs) => {
      const parts = fmt.formatToParts(new Date(utcMs));
      let y = 0, mo = 0, d = 0, hh = 0, mm = 0;
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (part.type === "year") y = Number(part.value);
        else if (part.type === "month") mo = Number(part.value);
        else if (part.type === "day") d = Number(part.value);
        else if (part.type === "hour") hh = Number(part.value);
        else if (part.type === "minute") mm = Number(part.value);
      }
      if (hh === 24) hh = 0;
      return Date.UTC(y, mo - 1, d, hh, mm);
    };

    let dayInfo = entry.dayCache.get(p.dateStr);
    if (!dayInfo) {
      const tsMidnight = Date.UTC(p.y, p.mo - 1, p.d, 0, 0);
      const off0 = wallClockMs(tsMidnight) - tsMidnight;
      const uA = tsMidnight - off0 - 4 * 3600000;
      const uB = tsMidnight - off0 + 28 * 3600000;
      const offA = wallClockMs(uA) - uA;
      const offB = wallClockMs(uB) - uB;
      if (offA === off0 && offB === off0) {
        dayInfo = { constantOffset: off0, offsets: null };
      } else {
        const offsets = [offA];
        if (!offsets.includes(off0)) offsets.push(off0);
        if (!offsets.includes(offB)) offsets.push(offB);
        dayInfo = { constantOffset: null, offsets };
      }
      if (entry.dayCache.size >= 512) entry.dayCache.clear();
      entry.dayCache.set(p.dateStr, dayInfo);
    }

    if (dayInfo.constantOffset !== null) {
      instants = [p.ts - dayInfo.constantOffset];
    } else {
      instants = [];
      for (let i = 0; i < dayInfo.offsets.length; i++) {
        const u = p.ts - dayInfo.offsets[i];
        if (wallClockMs(u) === p.ts && !instants.includes(u)) {
          instants.push(u);
        }
      }
      instants.sort((a, b) => a - b);
    }
  }

  if (typeof Object !== "undefined" && typeof Object.freeze === "function") Object.freeze(instants);
  if (entry.slotCache.size >= 2048) entry.slotCache.clear();
  entry.slotCache.set(key, instants);
  return instants;
}

function isNextHourlySlot(prev, next, timeZone = "Europe/Brussels") {
  const prevInstants = resolveSlotUtcInstants(prev, timeZone);
  if (!prevInstants.length) return false;
  const nextInstants = resolveSlotUtcInstants(next, timeZone);
  if (!nextInstants.length) return false;
  for (let i = 0; i < prevInstants.length; i++) {
    if (nextInstants.includes(prevInstants[i] + 3600000)) return true;
  }
  return false;
}

/*
 * [NL] Controle op aaneengesloten uurvenster
 * Verifieert dat er vanaf `startIdx` exact `hours` geldige uurslots achter elkaar
 * zitten met precies 1 verstreken uur (3.600.000 ms UTC) tussen opeenvolgende slots in `timeZone`.
 */
function hasContiguousWindow(slots, startIdx, hours, timeZone = "Europe/Brussels") {
  // Controleer dat de argumenten het juiste type hebben.
  if (!Array.isArray(slots) || !Number.isInteger(startIdx) || !Number.isInteger(hours)) return false;
  // Controleer dat het venster volledig binnen de arraygrenzen valt.
  if (startIdx < 0 || hours < 1 || startIdx + hours > slots.length) return false;
  let candidates = resolveSlotUtcInstants(slots[startIdx], timeZone);
  if (!candidates.length) return false;
  for (let i = startIdx + 1; i < startIdx + hours; i++) {
    const nextInstants = resolveSlotUtcInstants(slots[i], timeZone);
    if (!nextInstants.length) return false;
    const matched = [];
    for (let j = 0; j < candidates.length; j++) {
      const target = candidates[j] + 3600000;
      if (nextInstants.includes(target)) matched.push(target);
    }
    if (!matched.length) return false;
    candidates = matched;
  }
  return true;
}

function resolveHourlyTimesUtc(times, timeZone = "Europe/Brussels") {
  if (!Array.isArray(times) || !times.length) return [];
  const out = new Array(times.length);
  let prevUtc = null;
  for (let i = 0; i < times.length; i++) {
    const instants = resolveSlotUtcInstants({ time: times[i] }, timeZone);
    if (!instants.length) {
      out[i] = null;
      prevUtc = null;
    } else if (instants.length === 1) {
      out[i] = instants[0];
      prevUtc = instants[0];
    } else {
      const [uEarly, uLate] = instants;
      let chosen = uEarly;
      if (prevUtc !== null && prevUtc + 3600000 === uEarly) {
        chosen = uEarly;
      } else if (prevUtc !== null && prevUtc + 3600000 === uLate) {
        chosen = uLate;
      } else if (i + 1 < times.length) {
        const nextInstants = resolveSlotUtcInstants({ time: times[i + 1] }, timeZone);
        if (nextInstants.includes(uEarly + 3600000) && (prevUtc === null || uEarly > prevUtc)) chosen = uEarly;
        else if (nextInstants.includes(uLate + 3600000) && (prevUtc === null || uLate > prevUtc)) chosen = uLate;
        else if (prevUtc !== null) chosen = uEarly > prevUtc ? uEarly : uLate;
      } else if (prevUtc !== null) {
        chosen = uEarly > prevUtc ? uEarly : uLate;
      }
      out[i] = chosen;
      prevUtc = chosen;
    }
  }
  return out;
}

function resolveNowSlotUtc(nowStr, timeZone = "Europe/Brussels", nowMs = null) {
  const instants = resolveSlotUtcInstants({ time: nowStr }, timeZone);
  if (!instants.length) return null;
  if (instants.length === 1) return instants[0];
  if (typeof nowMs === "number" && Number.isFinite(nowMs)) {
    return nowMs >= instants[1] ? instants[1] : instants[0];
  }
  return instants[0];
}

function findCurrentSlotIndex(times, nowStr, timeZone = "Europe/Brussels", nowMs = null, timesUtc = null) {
  if (!Array.isArray(times) || !times.length) return 0;
  const utcArr = Array.isArray(timesUtc) ? timesUtc : resolveHourlyTimesUtc(times, timeZone);
  const nowSlotUtc = resolveNowSlotUtc(nowStr, timeZone, nowMs);
  if (nowSlotUtc !== null) {
    let lastLe = -1;
    let anyUtc = false;
    for (let i = 0; i < times.length; i++) {
      const u = utcArr[i];
      if (u === null || u === undefined) continue;
      anyUtc = true;
      if (u === nowSlotUtc) return i;
      if (u <= nowSlotUtc) lastLe = i;
    }
    if (anyUtc) return lastLe >= 0 ? lastLe : 0;
  }
  let currentIdx = 0;
  for (let i = 0; i < times.length; i++) {
    if (times[i] === nowStr) return i;
    if (times[i] <= nowStr) currentIdx = i;
  }
  return currentIdx;
}

function findExactSlotIndex(times, nowStr, timeZone = "Europe/Brussels", nowMs = null, timesUtc = null) {
  if (!Array.isArray(times) || !times.length) return -1;
  const utcArr = Array.isArray(timesUtc) ? timesUtc : resolveHourlyTimesUtc(times, timeZone);
  const nowSlotUtc = resolveNowSlotUtc(nowStr, timeZone, nowMs);
  if (nowSlotUtc !== null) {
    let anyUtc = false;
    for (let i = 0; i < times.length; i++) {
      const u = utcArr[i];
      if (u === null || u === undefined) continue;
      anyUtc = true;
      if (u === nowSlotUtc) return i;
    }
    if (anyUtc) return -1;
  }
  return times.indexOf(nowStr);
}

function utcMsToLocalParts(utcMs, timeZone = "Europe/Brussels") {
  if (typeof utcMs !== "number" || !Number.isFinite(utcMs)) return null;
  const rawTz = typeof timeZone === "string" && timeZone.trim() ? timeZone.trim() : "Europe/Brussels";
  const isUtc = rawTz === "UTC" || rawTz === "Etc/UTC" || rawTz === "GMT";
  let y, mo, d, hh, mm;
  if (isUtc) {
    const dt = new Date(utcMs);
    y = dt.getUTCFullYear();
    mo = dt.getUTCMonth() + 1;
    d = dt.getUTCDate();
    hh = dt.getUTCHours();
    mm = dt.getUTCMinutes();
  } else {
    const fmtCache = utcMsToLocalParts._fmtCache || (utcMsToLocalParts._fmtCache = new Map());
    let fmt = fmtCache.get(rawTz);
    if (!fmt) {
      let tz = rawTz;
      try {
        fmt = new Intl.DateTimeFormat("en-GB", {
          timeZone: tz,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        });
      } catch {
        tz = "Europe/Brussels";
        fmt = fmtCache.get(tz) || new Intl.DateTimeFormat("en-GB", {
          timeZone: tz,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        });
      }
      if (fmtCache.size >= 64) fmtCache.clear();
      fmtCache.set(rawTz, fmt);
    }
    const parts = fmt.formatToParts(new Date(utcMs));
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p.type === "year") y = Number(p.value);
      else if (p.type === "month") mo = Number(p.value);
      else if (p.type === "day") d = Number(p.value);
      else if (p.type === "hour") hh = Number(p.value);
      else if (p.type === "minute") mm = Number(p.value);
    }
    if (hh === 24) hh = 0;
  }
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d) || !Number.isFinite(hh) || !Number.isFinite(mm)) {
    return null;
  }
  const dateStr = `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const hm = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  const mins = hh * 60 + mm;
  const flooredUtcMinMs = Math.floor(utcMs / 60000) * 60000;
  const offsetMin = Math.round((Date.UTC(y, mo - 1, d, hh, mm) - flooredUtcMinMs) / 60000);
  return { dateStr, y, mo, d, hh, mm, hm, mins, offsetMin };
}

function computeRideEndTime(slots, startIdx, durationHours, timeZone = "Europe/Brussels") {
  if (!Array.isArray(slots) || startIdx < 0 || startIdx >= slots.length) return null;
  if (typeof durationHours !== "number" || !Number.isFinite(durationHours) || durationHours < 0) return null;
  const startSlot = slots[startIdx];
  const parsed = parseSlotTimeParts(startSlot);
  if (!parsed) return null;
  const tz = typeof timeZone === "string" && timeZone.trim() ? timeZone.trim() : "Europe/Brussels";
  const instants = resolveSlotUtcInstants(startSlot, tz);
  let startUtc = null;
  if (instants.length === 1) {
    startUtc = instants[0];
  } else if (instants.length === 2) {
    const timesUtc = resolveHourlyTimesUtc(slots.map(s => s?.time), tz);
    startUtc = timesUtc[startIdx] ?? instants[0];
  }
  if (startUtc === null) return null;

  const endUtc = startUtc + Math.round(durationHours * 3600000);
  const displayEndUtc = Math.round(endUtc / 60000) * 60000;
  const startLocal = utcMsToLocalParts(startUtc, tz);
  const exactEndLocal = utcMsToLocalParts(endUtc, tz);
  const endLocal = utcMsToLocalParts(displayEndUtc, tz);
  if (!startLocal || !exactEndLocal || !endLocal) return null;

  return {
    startUtc,
    endUtc,
    startDateStr: startLocal.dateStr,
    startHm: startLocal.hm,
    startMin: startLocal.mins,
    endDateStr: endLocal.dateStr,
    endHm: endLocal.hm,
    endMin: endLocal.mins,
    crossesMidnight: exactEndLocal.dateStr !== startLocal.dateStr,
    crossesDst: startLocal.offsetMin !== exactEndLocal.offsetMin,
  };
}

function slotWindowDark(slots, startIdx, hours, dailySun, fallbackSr, fallbackSs, timeZone = "Europe/Brussels") {
  // Bereken het tijdzone- en DST-bewuste eindtijdstip op basis van de werkelijk verstreken ritduur.
  const endInfo = computeRideEndTime(slots, startIdx, hours, timeZone);
  if (!endInfo) return null;
  // Zoek zonsopgang en zonsondergang voor de startdatum (of gebruik de fallback-tijden).
  const sun = dailySun[endInfo.startDateStr];
  const srMin = hmStrToMins(sun?.sunrise || fallbackSr);
  const ssMin = hmStrToMins(sun?.sunset || fallbackSs);
  if (srMin === null || ssMin === null) return null;
  // Geef `true` terug als de rit vóór zonsopgang start, over middernacht loopt (incl. afgerond 00:00) of ná zonsondergang eindigt.
  return endInfo.startMin < srMin || endInfo.crossesMidnight || endInfo.endDateStr !== endInfo.startDateStr || endInfo.endMin > ssMin;
}

function countDryDaylightHours(times, precipArr, startIdx, dateStr, sunsetMin, timeZone = "Europe/Brussels", maxHours = 12) {
  if (!Array.isArray(times) || startIdx < 0 || startIdx >= times.length || !Number.isFinite(sunsetMin)) return 0;
  let candidates = resolveSlotUtcInstants({ time: times[startIdx] }, timeZone);
  if (!candidates.length) return 0;
  let dryHours = 0;
  for (let hOff = 0; hOff < maxHours; hOff++) {
    const idx = startIdx + hOff;
    if (idx + 1 >= times.length) break;
    const chkT = times[idx];
    if (typeof chkT !== "string" || !chkT.startsWith(dateStr)) break;
    const nextInstants = resolveSlotUtcInstants({ time: times[idx + 1] }, timeZone);
    const matched = [];
    for (let j = 0; j < candidates.length; j++) {
      const target = candidates[j] + 3600000;
      if (nextInstants.includes(target)) matched.push(target);
    }
    if (!matched.length) break;
    const endUtc = matched[0];
    const startUtc = endUtc - 3600000;
    const startLoc = utcMsToLocalParts(startUtc, timeZone);
    const endLoc = utcMsToLocalParts(endUtc, timeZone);
    if (!startLoc || !endLoc || endLoc.dateStr !== startLoc.dateStr || endLoc.mins > sunsetMin) break;
    const chkP = vecRefSafe(precipArr, idx + 1);
    if (typeof chkP !== "number" || !Number.isFinite(chkP) || chkP >= 0.05) break;
    candidates = matched;
    dryHours++;
  }
  return dryHours;
}

/**
 * Compute the Offroad / Gravel score (`0..100`) over a contiguous `hours`-long ride window
 * starting at `startIdx`, accounting for mud, rain, wind/gusts, temperature, frost, darkness,
 * and model uncertainty. Returns `null` if the window is not fully covered by contiguous hourly slots.
 */
/*
 * [NL] Offroad-ritscore voor een tijdvenster (1–4 uur)
 * Berekent de gemiddelde/gewogen score voor MTB/gravel over `hours`
 * aaneengesloten uurslots, inclusief modderindex, regen, wind,
 * gevoelstemperatuur en een daglichtcheck (`slotWindowDark`).
 */
function computeWindowOffroadScore(slots, startIdx, hours, dailySun, fallbackSr, fallbackSs, timeZone = "Europe/Brussels") {
  // Controleer of alle `hours` uren vanaf `startIdx` aaneengesloten aanwezig zijn.
  if (!hasContiguousWindow(slots, startIdx, hours, timeZone)) return null;
  const endIdx = startIdx + hours;
  // Verzamel de slechtste condities over het hele ritvenster (worst-case principe).
  let maxMud = 0;
  let frozenWet = false;
  let rainTot = 0.0;
  let maxWind = 0.0;
  let gust = false;
  let minTemp = 100.0;
  let missingTemp = false;
  let missingPrecip = false;
  let rainCandidates = resolveSlotUtcInstants(slots[startIdx], timeZone);

  for (let i = startIdx; i < endIdx; i++) {
    const s = slots[i];
    const ms = roundInt(safeFloat(s.mud?.score, 0));
    maxMud = Math.max(maxMud, ms);
    if (s.mud?.frozen && ms >= 35) frozenWet = true;
    maxWind = Math.max(maxWind, safeFloat(s.wind?.speed_kmh, 0.0));
    if (safeFloat(s.wind?.gusts_kmh, 0.0) >= 45.0) gust = true;
    if (s.temp_c === null || s.temp_c === undefined) missingTemp = true;
    minTemp = Math.min(minTemp, safeFloat(s.temp_c, 10.0));
    // Open-Meteo precipitation om `t` is de som van het voorgaande uur (`t-1`..`t`); rit [startIdx..endIdx) gebruikt `i+1`.
    const cand = slots[i + 1];
    let rs = null;
    if (rainCandidates.length && cand) {
      const nextInstants = resolveSlotUtcInstants(cand, timeZone);
      const matched = [];
      for (let j = 0; j < rainCandidates.length; j++) {
        const target = rainCandidates[j] + 3600000;
        if (nextInstants.includes(target)) matched.push(target);
      }
      if (matched.length) {
        rs = cand;
        rainCandidates = matched;
      } else {
        rainCandidates = [];
      }
    } else {
      rainCandidates = [];
    }
    if (!rs || typeof rs.precip_mm !== "number" || !Number.isFinite(rs.precip_mm)) missingPrecip = true;
    else rainTot += rs.precip_mm;
  }

  // Bereken de eindscore met dezelfde strafpunten en bovengrenzen als `computeOffroadScore`.
  let score = 100 - roundInt(maxMud * 0.62);
  if (maxMud >= 75) score -= 12;
  else if (maxMud >= 60) score -= 8;
  else if (maxMud >= 45) score -= 4;
  if (frozenWet) score -= 18;
  score -= Math.min(30, roundInt(rainTot * 12.0));
  if (maxMud >= 40 || isWetRainMm(rainTot)) score = Math.min(score, 59);
  else if (maxMud >= 20) score = Math.min(score, 79);
  else if (maxMud >= 10) score = Math.min(score, 89);
  if (maxWind > 22.0) score -= Math.min(18, roundInt((maxWind - 22.0) * 0.7));
  if (gust) score -= 10;
  if (minTemp < 2.0) score -= 10;
  // Ontbrekende temperatuur of neerslag verlaagt de betrouwbaarheid van de score.
  if (missingTemp) score -= 25;
  if (missingPrecip) score -= 15;
  // Rijden in het donker krijgt 10 punten aftrek.
  if (slotWindowDark(slots, startIdx, hours, dailySun, fallbackSr, fallbackSs, timeZone) === true) score -= 10;
  // Gevaarlijke weercodes (onweer >= 95, aanvriezende regen 56/57/66/67) begrenzen de score hard.
  let hasThunder = false;
  let hasFreezing = false;
  for (let i = startIdx; i < endIdx; i++) {
    const wc = roundInt(safeFloat(slots[i]?.weather?.code, -1));
    if (wc >= 95 || (wc < 0 && slots[i]?.weather?.icon === "⛈️")) hasThunder = true;
    else if (wc === 56 || wc === 57 || wc === 66 || wc === 67) hasFreezing = true;
  }
  if (hasThunder) score = Math.min(score, 25);
  else if (hasFreezing) score = Math.min(score, 35);
  return Math.max(0, Math.min(100, score));
}

/**
 * Compute the Onroad / Road score (`0..100`) over a contiguous `hours`-long ride window
 * starting at `startIdx`, combining worst asphalt/drizzle/fog penalty, window rain,
 * wind/gusts, cold, darkness, and model uncertainty. Returns `null` if the window is not fully covered.
 */
/*
 * [NL] Onroad-ritscore voor een tijdvenster (1–4 uur)
 * Berekent de score voor racefiets/wegfiets over `hours` aaneengesloten uurslots.
 * Weegt neerslag, nat asfalt (`slotAsphaltPenalty`), wind, gevoelstemperatuur
 * en daglicht — maar niet de offroad-modderindex.
 */
function computeWindowOnroadScore(slots, startIdx, hours, dailySun, fallbackSr, fallbackSs, dayRainMap, timeZone = "Europe/Brussels") {
  // Controleer of alle `hours` uren vanaf `startIdx` aaneengesloten aanwezig zijn.
  if (!hasContiguousWindow(slots, startIdx, hours, timeZone)) return null;
  const endIdx = startIdx + hours;

  // Tel over het neerslagvenster (`startIdx` t.e.m. `endIdx`, indien aaneengesloten) het hoogste aantal modellen dat regen voorspelt.
  const includeTail = endIdx < slots.length && hasContiguousWindow(slots, startIdx, hours + 1, timeZone);
  const uncEnd = includeTail ? endIdx : endIdx - 1;
  let maxWetModels = 0;
  for (let i = startIdx; i <= uncEnd; i++) {
    maxWetModels = Math.max(maxWetModels, countWetModels(slots[i]?.precip_models));
  }

  // Houd de zwaarste weg-/asfaltstraf en overige extremen binnen het venster bij.
  let worstPen = 0;
  let anyDampRoad = false;
  let anyWetRoad = false;
  let rainTot = 0.0;
  let maxWind = 0.0;
  let gust = false;
  let minTemp = 100.0;
  let anyClammy = false;
  let anyHumid = false;
  let missingTemp = false;
  let missingPrecip = false;
  let rainCandidates = resolveSlotUtcInstants(slots[startIdx], timeZone);

  for (let i = startIdx; i < endIdx; i++) {
    const s = slots[i];
    const pen = slotAsphaltPenalty(s);
    worstPen = Math.max(worstPen, pen);
    const vis = safeFloat(s.visibility_m, 10000.0);
    const fogPen = vis < 500.0 ? 12 : vis < 1000.0 ? 6 : 0;
    const roadOnlyPen = pen - fogPen;
    if (roadOnlyPen >= 10) anyDampRoad = true;
    if (roadOnlyPen >= 32) anyWetRoad = true;
    // Open-Meteo precipitation om `t` is de som van het voorgaande uur (`t-1`..`t`); rit [startIdx..endIdx) gebruikt `i+1`.
    const cand = slots[i + 1];
    let rs = null;
    if (rainCandidates.length && cand) {
      const nextInstants = resolveSlotUtcInstants(cand, timeZone);
      const matched = [];
      for (let j = 0; j < rainCandidates.length; j++) {
        const target = rainCandidates[j] + 3600000;
        if (nextInstants.includes(target)) matched.push(target);
      }
      if (matched.length) {
        rs = cand;
        rainCandidates = matched;
      } else {
        rainCandidates = [];
      }
    } else {
      rainCandidates = [];
    }
    if (!rs || typeof rs.precip_mm !== "number" || !Number.isFinite(rs.precip_mm)) missingPrecip = true;
    else rainTot += rs.precip_mm;
    maxWind = Math.max(maxWind, safeFloat(s.wind?.speed_kmh, 0.0));
    if (safeFloat(s.wind?.gusts_kmh, 0.0) >= 45.0) gust = true;
    if (s.temp_c === null || s.temp_c === undefined) missingTemp = true;
    const tVal = safeFloat(s.temp_c, 10.0);
    const hVal = safeFloat(s.humidity_pct, 70.0);
    minTemp = Math.min(minTemp, tVal);
    if (hVal >= 93.0 && tVal < 10.0) anyClammy = true;
    if (hVal >= 93.0) anyHumid = true;
  }

  // Bereken de resterende modelonzekerheidsstraf (gebouwd om dubbel straffen met `rainTot` te vermijden).
  const rawUnc = maxWetModels >= 2 ? 14 : maxWetModels === 1 ? 8 : 0;
  const uncPen = Math.max(0, rawUnc - roundInt(rainTot * 14.0));
  const d0 = (slots[startIdx]?.time || "").slice(0, 10);
  const dayRain = safeFloat(dayRainMap.get(d0), 0.0);

  // Stel de uiteindelijke onroad-score (0–100) samen met strafpunten en harde bovengrenzen.
  let score = 100 - worstPen;
  score -= Math.min(35, roundInt(rainTot * 14.0));
  score -= uncPen;
  if (maxWind > 14.0) score -= Math.min(22, roundInt((maxWind - 14.0) * 0.8));
  if (gust) score -= 12;
  if (minTemp < 2.0) score -= 10;
  if (anyClammy) score -= 5;
  else if (anyHumid && anyDampRoad) score -= 3;
  if (missingTemp) score -= 25;
  if (missingPrecip) score -= 15;
  if (slotWindowDark(slots, startIdx, hours, dailySun, fallbackSr, fallbackSs, timeZone) === true) score -= 10;
  if (anyWetRoad) score = Math.min(score, 68);
  else if (anyDampRoad) score = Math.min(score, 79);
  if (isWetRainMm(rainTot)) score = Math.min(score, 58);
  if (dayRain >= 1.0) score = Math.min(score, 85);
  else if (dayRain >= 0.5) score = Math.min(score, 90);
  // Gevaarlijke weercodes (onweer >= 95, aanvriezende regen 56/57/66/67) begrenzen de score hard.
  let hasThunder = false;
  let hasFreezing = false;
  for (let i = startIdx; i < endIdx; i++) {
    const wc = roundInt(safeFloat(slots[i]?.weather?.code, -1));
    if (wc >= 95 || (wc < 0 && slots[i]?.weather?.icon === "⛈️")) hasThunder = true;
    else if (wc === 56 || wc === 57 || wc === 66 || wc === 67) hasFreezing = true;
  }
  if (hasThunder) score = Math.min(score, 25);
  else if (hasFreezing) score = Math.min(score, 35);
  return Math.max(0, Math.min(100, score));
}

function pickDaytimeWeather(hourly, dayIndices) {
  // Geen daguren beschikbaar? Valt terug op WMO-code 2 (licht bewolkt).
  if (!dayIndices.length) return wmoInfo(2);
  const precipArr = hourly.precipitation || [];
  const wmoArr = hourly.weather_code || [];
  // Houd de totale regen overdag, het aantal natte uren (>= 0.3 mm) en alle WMO-codes bij.
  let daytimeRain = 0.0;
  let rainyHours = 0;
  const codes = [];

  for (const i of dayIndices) {
    const p = safeFloat(vecRefSafe(precipArr, i), 0.0);
    daytimeRain += p;
    if (p >= 0.3) rainyHours++;
    const w = vecRefSafe(wmoArr, i);
    if (w !== null) codes.push(roundInt(safeFloat(w, 0.0)));
  }

  // Geen geldige WMO-codes gevonden? Gebruik opnieuw licht bewolkt (2) als fallback.
  if (!codes.length) return wmoInfo(2);
  // Filter alle neerslagcodes (WMO >= 51: motregen, regen, sneeuw, onweer).
  const rainCodes = codes.filter((c) => c >= 51);
  // Als het overdag stevig regent (>= 1.5 mm) of minstens 3 uur nat is, toon de meest voorkomende regencode.
  if ((daytimeRain >= 1.5 || rainyHours >= 3) && rainCodes.length > 0) {
    const counts = new Map();
    for (const c of rainCodes) counts.set(c, (counts.get(c) || 0) + 1);
    const uniq = [...counts.keys()].sort((a, b) => {
      const ca = counts.get(a);
      const cb = counts.get(b);
      return ca === cb ? b - a : cb - ca;
    });
    return wmoInfo(uniq[0]);
  }

  // Anders kiezen we de meest voorkomende luchtcode (en zetten losse neerslagcodes om naar 3 = bewolkt).
  const skyCodes = codes.map((c) => (c < 51 ? c : 3));
  const counts = new Map();
  for (const c of skyCodes) counts.set(c, (counts.get(c) || 0) + 1);
  const uniq = [...counts.keys()].sort((a, b) => {
    const ca = counts.get(a);
    const cb = counts.get(b);
    return ca === cb ? a - b : cb - ca;
  });
  return wmoInfo(uniq[0]);
}

// --- 9. Build Location Payload ---

/**
 * Assemble the complete per-location RideCheck payload:
 * - Current conditions & daily sunrise/sunset map
 * - Hourly forecast `slots` with mud, wind, air quality, WMO info, and `1..4h` offroad/onroad scores
 * - 48-hour historical rain timeline (`rain_history_48h`)
 * - 5-day aggregated `daily_forecast` and overall `best_slot`
 */
const BE_ANCHOR_TOWNS = [
  // Vlaams-Brabant & Brussel
  ["Brussel", 50.850, 4.352], ["Ukkel", 50.803, 4.334], ["Grimbergen", 50.934, 4.372],
  ["Vilvoorde", 50.928, 4.429], ["Meise", 50.938, 4.327], ["Londerzeel", 51.004, 4.303],
  ["Zemst", 50.983, 4.462], ["Kampenhout", 50.942, 4.550], ["Haacht", 50.976, 4.636],
  ["Zaventem", 50.884, 4.472], ["Tervuren", 50.824, 4.513], ["Overijse", 50.774, 4.535],
  ["Halle", 50.734, 4.234], ["Dilbeek", 50.848, 4.259], ["Asse", 50.910, 4.197],
  ["Merchtem", 50.958, 4.233], ["Opwijk", 50.967, 4.185], ["Lennik", 50.807, 4.155],
  ["Leuven", 50.879, 4.701], ["Aarschot", 50.986, 4.836], ["Diest", 50.985, 5.051],
  ["Tienen", 50.807, 4.938], ["Landen", 50.754, 5.081], ["Zoutleeuw", 50.833, 5.103],
  ["Scherpenheuvel", 50.980, 4.977], ["Bierbeek", 50.828, 4.760], ["Oud-Heverlee", 50.836, 4.661],
  // Antwerpen
  ["Antwerpen", 51.219, 4.402], ["Mechelen", 51.026, 4.478], ["Lier", 51.131, 4.570],
  ["Boom", 51.092, 4.366], ["Puurs", 51.076, 4.287], ["Bornem", 51.097, 4.234],
  ["Willebroek", 51.060, 4.360], ["Heist-op-den-Berg", 51.076, 4.728], ["Herentals", 51.177, 4.836],
  ["Geel", 51.163, 4.991], ["Mol", 51.192, 5.116], ["Turnhout", 51.323, 4.945],
  ["Hoogstraten", 51.401, 4.761], ["Kalmthout", 51.383, 4.477], ["Brasschaat", 51.292, 4.492],
  ["Malle", 51.299, 4.700], ["Westerlo", 51.090, 4.915], ["Balen", 51.170, 5.170],
  // Limburg
  ["Hasselt", 50.931, 5.338], ["Genk", 50.965, 5.500], ["Peer", 51.133, 5.453],
  ["Lommel", 51.230, 5.313], ["Pelt", 51.211, 5.424], ["Bree", 51.142, 5.597],
  ["Maaseik", 51.098, 5.792], ["Maasmechelen", 50.964, 5.696], ["Lanaken", 50.893, 5.647],
  ["Bilzen", 50.871, 5.518], ["Tongeren", 50.781, 5.465], ["Sint-Truiden", 50.816, 5.186],
  ["Beringen", 51.049, 5.226], ["Leopoldsburg", 51.119, 5.262], ["Hechtel-Eksel", 51.125, 5.367],
  ["Houthalen", 51.033, 5.374], ["Zonhoven", 50.991, 5.367], ["Oudsbergen", 51.069, 5.565],
  ["Kinrooi", 51.145, 5.741], ["Hamont-Achel", 51.251, 5.544], ["Borgloon", 50.802, 5.344],
  // Oost-Vlaanderen
  ["Gent", 51.054, 3.717], ["Aalst", 50.938, 4.039], ["Dendermonde", 51.028, 4.101],
  ["Sint-Niklaas", 51.165, 4.143], ["Lokeren", 51.104, 3.993], ["Wetteren", 51.007, 3.888],
  ["Zottegem", 50.870, 3.811], ["Geraardsbergen", 50.773, 3.882], ["Ninove", 50.835, 4.027],
  ["Oudenaarde", 50.843, 3.608], ["Ronse", 50.746, 3.599], ["Deinze", 50.984, 3.527],
  ["Aalter", 51.087, 3.449], ["Eeklo", 51.185, 3.565], ["Zelzate", 51.199, 3.809],
  ["Beveren", 51.213, 4.257], ["Buggenhout", 51.016, 4.202], ["Gavere", 50.929, 3.660],
  // West-Vlaanderen
  ["Brugge", 51.209, 3.225], ["Oostende", 51.215, 2.927], ["Knokke-Heist", 51.346, 3.287],
  ["Blankenberge", 51.313, 3.132], ["Nieuwpoort", 51.130, 2.752], ["Veurne", 51.073, 2.662],
  ["Diksmuide", 51.033, 2.865], ["Ieper", 50.851, 2.886], ["Poperinge", 50.855, 2.727],
  ["Kortrijk", 50.828, 3.265], ["Roeselare", 50.945, 3.123], ["Tielt", 50.999, 3.327],
  ["Torhout", 51.066, 3.101], ["Waregem", 50.889, 3.428], ["Menen", 50.796, 3.122],
  // Wallonië
  ["Waver", 50.717, 4.611], ["Nijvel", 50.598, 4.328], ["Waterloo", 50.715, 4.399],
  ["Geldenaken", 50.725, 4.868], ["Bergen", 50.454, 3.952], ["Doornik", 50.606, 3.388],
  ["Aat", 50.630, 3.778], ["Zinnik", 50.579, 4.071], ["La Louvière", 50.479, 4.188],
  ["Charleroi", 50.411, 4.444], ["Chimay", 50.049, 4.316], ["Namen", 50.467, 4.872],
  ["Gembloers", 50.561, 4.696], ["Dinant", 50.261, 4.912], ["Ciney", 50.296, 5.100],
  ["Rochefort", 50.162, 5.222], ["Couvin", 50.052, 4.496], ["Luik", 50.633, 5.567],
  ["Hoei", 50.519, 5.233], ["Borgworm", 50.698, 5.255], ["Verviers", 50.591, 5.864],
  ["Spa", 50.492, 5.864], ["Malmedy", 50.427, 6.028], ["Eupen", 50.628, 6.036],
  ["Aywaille", 50.474, 5.675], ["Sankt Vith", 50.281, 6.127], ["Durbuy", 50.352, 5.456],
  ["Marche-en-Famenne", 50.227, 5.344], ["La Roche-en-Ardenne", 50.183, 5.576],
  ["Bastenaken", 50.003, 5.721], ["Houffalize", 50.133, 5.789], ["Libramont", 49.919, 5.376],
  ["Bouillon", 49.794, 5.068], ["Aarlen", 49.683, 5.817], ["Virton", 49.568, 5.533],
  // Grenssteden (NL / FR / DE / LU)
  ["Eindhoven", 51.442, 5.470], ["Weert", 51.252, 5.707], ["Roermond", 51.194, 5.988],
  ["Sittard", 50.998, 5.869], ["Maastricht", 50.851, 5.691], ["Breda", 51.572, 4.768],
  ["Tilburg", 51.555, 5.091], ["Bergen op Zoom", 51.495, 4.292], ["Terneuzen", 51.336, 3.828],
  ["Sluis", 51.308, 3.388], ["Rijsel", 50.629, 3.057], ["Duinkerke", 51.034, 2.377],
  ["Valenciennes", 50.358, 3.523], ["Maubeuge", 50.277, 3.973], ["Aken", 50.775, 6.084],
  ["Clervaux", 50.055, 6.031], ["Luxemburg", 49.612, 6.132],
];

/*
 * [NL] Richtingsankers (referentiesteden per windrichting)
 * Zoekt binnen België/grensstreek voor elke van de 16 kompasrichtingen (N, NNO, NO, ...)
 * de 2 dichtstbijzijnde steden tussen 4 en 42 km afstand, zodat het windadvies concrete
 * plaatsnamen kan tonen (bv. "vertrek richting Mechelen / Lier").
 */
export function computeDirectionAnchors(lat, lon, locName = "") {
  // Alleen geldig voor eindige coördinaten.
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return {};
  // Beperk tot België en directe grensstreek (de steden in `BE_ANCHOR_TOWNS`).
  if (lat < 49.2 || lat > 51.8 || lon < 2.2 || lon > 6.8) return {};
  const cleanName = String(locName || "").trim().toLowerCase();
  // Correctiefactor voor breedtegraad: 1° lengtegraad is op 51° NB korter dan 1° breedtegraad.
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const buckets = {};
  for (const [name, tLat, tLon] of BE_ANCHOR_TOWNS) {
    // Sla de huidige woonplaats zelf over.
    if (name.toLowerCase() === cleanName) continue;
    // Bereken noord-zuid (`dLat`) en oost-west (`dLon`) afstand in km (1° ≈ 111.32 km).
    const dLat = (tLat - lat) * 111.32;
    const dLon = (tLon - lon) * 111.32 * cosLat;
    // Hemelsbrede afstand via Pythagoras.
    const dist = Math.hypot(dLat, dLon);
    // Gebruik alleen steden tussen 4 km (niet te dicht) en 42 km (nog relevant voor een fietsrit).
    if (dist < 4.0 || dist > 42.0) continue;
    // Bereken het kompas-azimut (0° = Noord, 90° = Oost, 180° = Zuid, 270° = West).
    const bearing = ((Math.atan2(dLon, dLat) * 180) / Math.PI + 360) % 360;
    // Rond af naar één van de 16 kompasrichtingen (360° / 16 = 22.5° per sector).
    const dir = COMPASS_16[Math.round(bearing / 22.5) % 16];
    if (!buckets[dir]) buckets[dir] = [];
    buckets[dir].push({ name, dist });
  }
  const out = {};
  // Sorteer per richting op afstand en bewaar de 2 dichtstbijzijnde plaatsnamen.
  for (const dir of COMPASS_16) {
    const list = buckets[dir];
    if (!list || !list.length) continue;
    list.sort((a, b) => a.dist - b.dist);
    out[dir] = list.slice(0, 2).map((x) => x.name).join(" / ");
  }
  return out;
}

/*
 * [NL] Hoofdbouwer voor één locatie (`buildLocationPayload`)
 * Voegt alle ruwe bronnen (Open-Meteo forecast, KMI-obs, multi-model consensus,
 * Buienradar/nowcast en luchtkwaliteit/pollen) samen tot het uiteindelijke
 * payload-object met alle uurslots, 48u regenhistorie, 5-daagse samenvatting
 * en de beste ritvensters voor Offroad en Onroad.
 */
function buildLocationPayload(loc, raw, nowParts, consensusRaw, aqRaw, radarMap, consensusModels, kmiRaw = null, metarRaw = null) {
  // Huidige uur-sleutel (`YYYY-MM-DDTHH:00`) en huidige datum (`YYYY-MM-DD`) in de lokale tijdzone van de locatie.
  const nowStr = nowParts.nowHourIso;
  const todayDate = nowParts.dateStr;
  const timeZone = nowParts.timeZone || "Europe/Brussels";
  const nowMs = typeof nowParts.nowMs === "number" && Number.isFinite(nowParts.nowMs) ? nowParts.nowMs : null;
  // Combineer de 4 weermodellen en radar-nowcast tot één verbeterde neerslag- en weercode-verwachting.
  const { modelsByIdx: precipModelsByIdx, forecastPrecip, forecastWmo } = applyMultiModelConsensus(
    raw,
    consensusRaw,
    nowStr,
    radarMap,
    consensusModels,
    timeZone,
    nowMs
  );
  // Bouw een snelle lookup-map voor luchtkwaliteit (EAQI, fijnstof) en pollen per uur.
  const aqMap = buildAirQualityMap(aqRaw, timeZone);

  // Stel het werk-`hourly`-object samen met de nieuwe consensus-neerslag en -weercodes.
  const hourly = {
    ...(raw.hourly || {}),
    precipitation: forecastPrecip,
    weather_code: forecastWmo,
  };
  const times = hourly.time || [];
  const timesUtc = resolveHourlyTimesUtc(times, timeZone);
  // Pas (alleen binnen België) het actuele uurslot aan met echte metingen van het dichtstbijzijnde KMI-station.
  const kmiMeta = applyKmiObservations(hourly, times, nowStr, kmiRaw, timeZone, nowMs);
  // Pas (binnen Benelux/grensstreek) actuele motregen/neerslag uit luchthaven-METAR toe.
  const metarMeta = applyMetarObservations(hourly, times, nowStr, metarRaw, nowMs, timeZone);
  const nTimes = times.length;

  // Zoek de index van het huidige uur (`currentIdx`) in de `times`-array (tijdzone- en wintertijdbewust).
  const currentIdx = findCurrentSlotIndex(times, nowStr, timeZone, nowMs, timesUtc);

  // Verwerk vanaf nu maximaal 121 uren vooruit (~5 dagen) tot uurslots voor de PWA.
  const endIdx = Math.min(nTimes, currentIdx + 121);
  // Haal alle uurlijkse referentie-arrays één keer op vóór de lus (sneller en overzichtelijker).
  const tempsArr = hourly.temperature_2m || [];
  const appArr = hourly.apparent_temperature || [];
  const humArr = hourly.relative_humidity_2m || [];
  const precipArr = hourly.precipitation || [];
  const uvArr = hourly.uv_index || [];
  const solarArr = hourly.shortwave_radiation || [];
  const visArr = hourly.visibility || [];
  const wmoArr = hourly.weather_code || [];

  // Bouw voor elk uur een compleet slot-object met modderindex, windadvies, scores en weerdata.
  const slots = [];
  for (let idx = currentIdx; idx < endIdx; idx++) {
    const tStr = times[idx];
    // Bereken de offroad-modderindex (0–100) en het 2-uurs windadvies voor dit uur.
    const mud = computeMudAtIndex(hourly, idx, loc.soilFactor, loc.soilType);
    const wind = computeWindAdvice(hourly, idx, 2);
    // Rond temperatuur af op 1 decimaal (of `null` als de meting ontbreekt).
    const tempRaw = vecRefSafe(tempsArr, idx);
    const temp = tempRaw !== null ? roundDec(safeFloat(tempRaw, 10.0), 1) : null;
    // Gevoelstemperatuur (valt terug op gewone temperatuur of 10 °C als die ontbreekt).
    const appRaw = vecRefSafe(appArr, idx);
    const apparent = appRaw !== null ? roundDec(safeFloat(appRaw, temp ?? 10.0), 1) : temp;
    // Relatieve luchtvochtigheid in procenten (afgerond op heel getal).
    const hum = roundInt(safeFloat(vecRefSafe(humArr, idx), 0.0));
    // Uurlijkse neerslag in mm (afgerond op 2 decimalen, of `null` als niet beschikbaar).
    const precipRaw = vecRefSafe(precipArr, idx);
    const precipH =
      typeof precipRaw === "number" && Number.isFinite(precipRaw)
        ? roundDec(precipRaw, 2)
        : null;
    // UV-index, zonnestraling (W/m²), zicht (m) en vertaalde WMO-weercode.
    const uvVal = roundDec(safeFloat(vecRefSafe(uvArr, idx), 0.0), 1);
    const solarWm2 = roundDec(safeFloat(vecRefSafe(solarArr, idx), 0.0), 1);
    const visM = roundInt(safeFloat(vecRefSafe(visArr, idx), 10000.0));
    const wmo = wmoInfo(vecRefSafe(wmoArr, idx));
    // Standaard `ride_score` voor dit uur (offroad) minus extra aftrek bij ontbrekende temp/neerslag.
    const rideScore = Math.max(
      0,
      computeOffroadScore(mud.score, Boolean(mud.frozen), precipH ?? 0.0, wind.speed_kmh, wind.gust_warning, temp ?? 10.0) -
        (temp === null ? 25 : 0) -
        (precipH === null ? 15 : 0)
    );

    // Voeg het volledig opgebouwde uurslot toe aan de `slots`-array voor de PWA.
    const slotUtc = timesUtc[idx];
    const aqEntry = (slotUtc !== null && aqMap._byUtc)
      ? (aqMap._byUtc.get(slotUtc) || null)
      : (aqMap.get(tStr) || null);
    slots.push({
      time: tStr,
      temp_c: temp,
      apparent_c: apparent,
      humidity_pct: hum,
      precip_mm: precipH,
      precip_models: precipModelsByIdx[idx] || null,
      uv_index: uvVal,
      solar_wm2: solarWm2,
      visibility_m: visM,
      weather: wmo,
      mud,
      wind,
      air_quality: aqEntry,
      ride_score: rideScore,
    });
  }

  // Bouw de 48-uurs regenhistorie op in 8 blokken van elk 6 uur (voor de grafiek in de UI).
  const rainHistory = [];
  for (let step = 0; step < 8; step++) {
    const bEnd = currentIdx - (7 - step) * 6 + 1;
    const bStart = bEnd - 6;
    const val = sumRange(precipArr, bStart, bEnd);
    const labelIdx = Math.max(0, Math.min(nTimes - 1, bEnd - 1));
    const lt = times[labelIdx] || nowStr;
    rainHistory.push({
      label: `${lt.slice(5, 10)} ${lt.slice(11, 16)}`,
      short: `${lt.slice(11, 13)}u`,
      mm: roundDec(val, 1),
    });
  }

  // Lees de dagelijkse arrays (zonsopgang, zonsondergang, min/max temp en max wind) uit `raw.daily`.
  const daily = raw.daily || {};
  const dailyTimes = daily.time || [];
  const dailySr = daily.sunrise || [];
  const dailySs = daily.sunset || [];
  const dailyTmin = daily.temperature_2m_min || [];
  const dailyTmax = daily.temperature_2m_max || [];
  const dailyWmax = daily.wind_speed_10m_max || [];

  // Lookup-map voor zonsopgang/zonsondergang per dag (`dailySun`), dagregen (`dayRainMap`) en de 6-daagse samenvatting.
  const dailySun = {};
  const dayRainMap = new Map();
  const dailyForecast = [];

  for (let i = 0; i < dailyTimes.length; i++) {
    const dStr = dailyTimes[i];
    const srRaw = vecRefSafe(dailySr, i);
    const ssRaw = vecRefSafe(dailySs, i);
    // Extraheer `HH:MM` uit de ISO-tijdstippen van zonsopgang en zonsondergang.
    const sr = typeof srRaw === "string" && srRaw.length >= 16 ? srRaw.slice(11, 16) : null;
    const ss = typeof ssRaw === "string" && ssRaw.length >= 16 ? ssRaw.slice(11, 16) : null;
    dailySun[dStr] = { sunrise: sr, sunset: ss };

    // Verwerk alleen vandaag en de volgende 5 dagen (maximaal 6 dagen in het overzicht).
    if (dStr >= todayDate && dailyForecast.length < 6) {
      const srMin = hmStrToMins(sr) ?? 480;   // Fallback 08:00 (480 min).
      const ssMin = hmStrToMins(ss) ?? 1020;  // Fallback 17:00 (1020 min).
      const minStart = Math.max(420, srMin - 30); // Niet vroeger starten dan 07:00 of 30 min voor zonsopgang.

      // Selecteer alle daguren op datum `dStr` (binnen `slots`) waarin een rit van minstens `minRideMins` bij daglicht past.
      const filterDayHours = (minRideMins) => {
        const res = [];
        for (let idx = currentIdx; idx < endIdx; idx++) {
          const t = times[idx];
          if (t.startsWith(dStr)) {
            const hh = Number(t.slice(11, 13));
            const endInfo = computeRideEndTime(slots, idx - currentIdx, minRideMins / 60, nowParts.timeZone);
            const endFits = endInfo
              ? (!endInfo.crossesMidnight && endInfo.endDateStr === endInfo.startDateStr && endInfo.endMin <= ssMin + 15)
              : (hh * 60 + minRideMins <= ssMin + 15);
            if (Number.isFinite(hh) && hh * 60 >= minStart && endFits && hh < 18) {
              res.push(idx);
            }
          }
        }
        return res;
      };

      // Probeer eerst een rit van 2 uur (120 min), dan 1 uur (60 min).
      // Als er geen daglichturen meer over zijn (bv. 's avonds laat), sla deze dag over zodat geen nachtelijk vertrekuur wordt aangeraden.
      let dayIndices = filterDayHours(120);
      if (!dayIndices.length) dayIndices = filterDayHours(60);

      if (dayIndices.length > 0) {
        let precipSum = 0.0;
        let precipDayComplete = true;
        let precipDayCount = 0;
        // Tel de totale dagregen over alle 24 uren van deze datum (en hou bij of alle uren geldig waren).
        for (let idx = 0; idx < nTimes; idx++) {
          if (times[idx].startsWith(dStr)) {
            const pr = vecRefSafe(precipArr, idx);
            if (typeof pr === "number" && Number.isFinite(pr)) {
              precipSum += pr;
              precipDayCount++;
            } else {
              precipDayComplete = false;
            }
          }
        }
        const blendedPrecipSum = precipDayCount > 0 ? roundDec(precipSum, 1) : null;
        dayRainMap.set(dStr, safeFloat(blendedPrecipSum, 0.0));

        // Zoek het beste ritvenster (`bestDay`) met exact dezelfde vensterscore-functies als de tijdlijn.
        let bestDay = null;
        for (const idx of dayIndices) {
          const slotIdx = idx - currentIdx;
          const slot0 = slots[slotIdx];
          if (!slot0) continue;
          const hasH2 = slotIdx + 1 < slots.length && (slots[slotIdx + 1].time || "").startsWith(dStr);
          const winHours = hasH2 ? 2 : 1;
          const offSc = computeWindowOffroadScore(slots, slotIdx, winHours, dailySun, sr, ss, nowParts.timeZone);
          const onSc = computeWindowOnroadScore(slots, slotIdx, winHours, dailySun, sr, ss, dayRainMap, nowParts.timeZone);
          if (offSc === null || onSc === null) continue;
          const combSc = Math.max(offSc, onSc);

          if (!bestDay || combSc > bestDay.combSc) {
            bestDay = { combSc, offSc, onSc, idx, mud0: slot0.mud, wind0: slot0.wind };
          }
        }
        if (!bestDay) continue;

        // Tel hoeveel aaneengesloten droge daglichturen (< 0.05 mm/u) er vanaf `bestDay.idx` nog volgen tot zonsondergang.
        const sunsetMins = hmStrToMins(ss) ?? 17 * 60;
        const dryHours = countDryDaylightHours(times, precipArr, bestDay.idx, dStr, sunsetMins, nowParts.timeZone, 12);

        // Voeg de samenvatting voor deze dag toe aan `dailyForecast`.
        dailyForecast.push({
          date: dStr,
          sunrise: sr,
          sunset: ss,
          temp_min_c: (() => {
            const v = vecRefSafe(dailyTmin, i);
            return v !== null && Number.isFinite(Number(v)) ? roundDec(Number(v), 1) : null;
          })(),
          temp_max_c: (() => {
            const v = vecRefSafe(dailyTmax, i);
            return v !== null && Number.isFinite(Number(v)) ? roundDec(Number(v), 1) : null;
          })(),
          precip_sum_mm: blendedPrecipSum,
          precip_complete: precipDayComplete,
          wind_max_kmh: roundDec(safeFloat(vecRefSafe(dailyWmax, i), 0.0), 1),
          weather: pickDaytimeWeather(hourly, dayIndices),
          best_time: times[bestDay.idx],
          dry_hours: dryHours,
          ride_score: bestDay.combSc,
          offroad_score: bestDay.offSc,
          onroad_score: bestDay.onSc,
          mud_score: bestDay.mud0.score,
          mud_label: bestDay.mud0.label,
          mud_color: bestDay.mud0.color,
          depart_compass: bestDay.wind0.depart_compass,
          wind_speed_kmh: bestDay.wind0.speed_kmh,
          wind_bft: bestDay.wind0.bft,
        });
      }
    }
  }

  // Zonsopgang en -ondergang van vandaag (voor de snelle daglichtchecks hieronder).
  const todaySun = dailySun[todayDate] || {};
  const sunrise = todaySun.sunrise ?? null;
  const sunset = todaySun.sunset ?? null;

  // Bereken voor elk uurslot de Offroad- en Onroad-score voor ritduren van 1 t.e.m. 8 uur.
  for (let i = 0; i < slots.length; i++) {
    slots[i].offroad_scores = [1, 2, 3, 4, 5, 6, 7, 8].map((h) =>
      computeWindowOffroadScore(slots, i, h, dailySun, sunrise, sunset, nowParts.timeZone)
    );
    slots[i].onroad_scores = [1, 2, 3, 4, 5, 6, 7, 8].map((h) =>
      computeWindowOnroadScore(slots, i, h, dailySun, sunrise, sunset, dayRainMap, nowParts.timeZone)
    );
  }

  // Zoek het beste startslot binnen de eerste 28 uur bij daglicht (of val terug op alle slots als er geen daglicht is).
  const nFirst28 = Math.min(28, slots.length);
  const daylightSlots = [];
  for (let i = 0; i < nFirst28; i++) {
    if (slotWindowDark(slots, i, 1, dailySun, sunrise, sunset, nowParts.timeZone) === false) {
      daylightSlots.push(slots[i]);
    }
  }
  const pool = daylightSlots.length > 0 ? daylightSlots : slots;
  let bestSlot = pool[0] || slots[0];
  for (const s of pool) {
    if (s.ride_score > bestSlot.ride_score) bestSlot = s;
  }

  // Geef de complete, voor de PWA klaargemaakte locatie-payload terug.
  return {
    id: loc.id,
    name: loc.name,
    lat: loc.lat,
    lon: loc.lon,
    timezone: nowParts.timeZone,
    soil_type: loc.soilType,
    direction_anchors: computeDirectionAnchors(loc.lat, loc.lon, loc.name),
    sunrise,
    sunset,
    daily_sun: dailySun,
    current: slots[0] || null,
    best_slot: bestSlot
      ? {
          time: bestSlot.time,
          ride_score: bestSlot.ride_score,
          mud_label: bestSlot.mud?.label || "",
          depart_compass: bestSlot.wind?.depart_compass || "N",
          temp_c: bestSlot.temp_c,
          precip_mm: bestSlot.precip_mm,
        }
      : null,
    rain_history_48h: rainHistory,
    kmi_obs: kmiMeta,
    metar_obs: metarMeta,
    daily_forecast: dailyForecast,
    slots,
  };
}

// --- Public API for index.html ---

/**
 * Search worldwide locations via the Open-Meteo Geocoding API (up to 6 results).
 *
 * @param {string} query - City or locality search query (min 2 chars).
 * @param {string} [lang="nl"] - Preferred result language (`en`, `nl`, `fr`, `de`, `es`).
 * @param {AbortSignal} [signal] - Optional abort signal.
 */
export async function geocodeLocations(query, lang = "nl", signal) {
  const trimmed = String(query || "").trim().slice(0, 80);
  if (trimmed.length < 2) return [];
  const validLang = ["en", "nl", "fr", "de", "es"].includes(lang) ? lang : "en";
  const params = new URLSearchParams({
    name: trimmed,
    count: "6",
    language: validLang,
    format: "json",
  });
  const data = await fetchJsonWithTimeout(`${OPEN_METEO_GEOCODE_URL}?${params.toString()}`, 10000, signal);
  const results = Array.isArray(data?.results) ? data.results : [];
  return results
    .filter((r) => {
      if (!r?.name) return false;
      const validCoord = (v) =>
        (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) &&
        Number.isFinite(Number(v));
      return validCoord(r.latitude) && validCoord(r.longitude);
    })
    .map((r) => ({
      name: r.name,
      admin1: r.admin1 || "",
      country: r.country || "",
      country_code: r.country_code || "",
      lat: roundDec(Number(r.latitude), 4),
      lon: roundDec(Number(r.longitude), 4),
    }));
}

/**
 * Main entrypoint called by `public/index.html` to fetch all weather, consensus, air quality,
 * and radar sources in parallel and return a complete RideCheck JSON payload for `(lat, lon)`.
 *
 * @param {number} lat - Latitude in decimal degrees.
 * @param {number} lon - Longitude in decimal degrees.
 * @param {string} [reqName] - Optional display name for the location.
 * @param {{ signal?: AbortSignal }} [opts] - Optional fetch options.
 */
export async function buildRideCheckPayload(lat, lon, reqName, opts = {}) {
  const signal = opts.signal;
  const nearGrimbergen = geoDistKm(lat, lon, 50.934, 4.372) <= 4.0;
  const cleanName = String(reqName || "").trim().slice(0, 64) || (nearGrimbergen ? "Grimbergen" : `${lat.toFixed(3)}, ${lon.toFixed(3)}`);
  const locId = nearGrimbergen ? "grimbergen" : slugifyLocId(cleanName, lat, lon);
  const loc = {
    id: locId,
    name: cleanName,
    lat: roundDec(lat, 4),
    lon: roundDec(lon, 4),
    soilType: "zandleem",
    soilFactor: nearGrimbergen ? 1.02 : 1.0,
  };

  const brusselsParts = getNowPartsForTimeZone("Europe/Brussels");
  const consensusModels = getConsensusModelsForLocation(loc.lat, loc.lon);

  const [raw, consensusRaw, aqRaw, radarMap, kmiRaw, metarRaw] = await Promise.all([
    fetchOpenMeteo(loc.lat, loc.lon, signal),
    fetchMultiModelConsensus(loc.lat, loc.lon, consensusModels, signal),
    fetchAirQuality(loc.lat, loc.lon, signal),
    fetchLocationRadarNowcast(loc.lat, loc.lon, brusselsParts, signal),
    fetchKmiObservations(loc.lat, loc.lon, signal),
    fetchMetarObservations(loc.lat, loc.lon, signal),
  ]);

  const locTz = raw?.timezone || "Europe/Brussels";
  const nowParts = getNowPartsForTimeZone(locTz);
  const built = buildLocationPayload(loc, raw, nowParts, consensusRaw, aqRaw, radarMap, consensusModels, kmiRaw, metarRaw);

  return {
    generated_at: new Date().toISOString(),
    timezone: nowParts.timeZone,
    default_location: locId,
    location_order: [locId],
    garmin_routes: [],
    ai_briefing: null,
    locations: {
      [locId]: built,
    },
  };
}

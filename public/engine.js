/**
 * @fileoverview RideCheck Client-Side Weather & Scoring Engine.
 *
 * Ported 1-to-1 from `ride_check.scm` for the hybrid Cloudflare Workers + PWA architecture.
 * Runs directly in the browser as an ES module (`public/engine.js`) and builds the complete
 * weather, mud, wind, air-quality, and ride-score payload consumed by `public/index.html`.
 *
 * Pipeline overview:
 * 1. Constants & Weather Models** — Open-Meteo endpoints, European vs. Global consensus models,
 *    WMO weather code table, compass labels, and pollen severity metadata.
 * 2. Math, Geo & Timezone Utilities** — Safe float/rounding helpers, Beaufort & compass
 *    conversions, Haversine distance, and IANA timezone date/time resolution.
 * 3. Upstream Fetchers** — Open-Meteo hourly/daily forecast, multi-model consensus,
 *    air quality & pollen, Benelux Buienradar 5-min radar (via `/api/buienradar`), and
 *    global Open-Meteo 15-min nowcast fallback.
 * 4. Air Quality & Pollen** — European AQI classification and hourly allergen lookup map.
 * 5. Multi-Model Consensus** — Blends 4 NWP models with short-range radar nowcasts without
 *    mutating historical precipitation used by the mud model.
 * 6. Mud Index, Wind Advice & Ride Scores** — 72h weighted rain + ET0 + soil moisture +
 *    frost/thaw mud index, outbound-headwind/return-tailwind compass advice, asphalt drying
 *    model, and 1–4h window scoring for Offroad and Onroad.
 * 7. Location Payload Builder** — Assembles hourly slots, 5-day summary, 48h rain history,
 *    and best ride windows.
 * 8. Public API** — `geocodeLocations()` and `buildRideCheckPayload()`.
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
  82: { text: "Hevige buien", icon: "⛈️" },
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

/**
 * Fetch 15-minute high-resolution precipitation nowcast (next 3 hours) from Open-Meteo
 * for locations outside the Benelux Buienradar zone, aggregated to hourly mm totals.
 */
async function fetchOpenMeteoMinutely15(lat, lon, signal) {
  try {
    const url = `${OPEN_METEO_URL}?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&minutely_15=precipitation&forecast_minutely_15=12&timezone=auto`;
    const data = await fetchJsonWithTimeout(url, 8000, signal);
    const times = data?.minutely_15?.time;
    const precs = data?.minutely_15?.precipitation;
    if (!Array.isArray(times) || !Array.isArray(precs)) return null;
    const tbl = new Map();
    const n = Math.min(times.length, precs.length);
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const p = precs[i];
      if (typeof t === "string" && t.length >= 13 && typeof p === "number" && Number.isFinite(p)) {
        const key = `${t.slice(0, 13)}:00`;
        tbl.set(key, (tbl.get(key) || 0) + p);
      }
    }
    return tbl.size > 0 ? tbl : null;
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
    return null;
  }
}

/**
 * Fetch 5-minute Benelux radar raintext via the Worker proxy (`/api/buienradar`), convert
 * radar intensity values (`10^((v - 109) / 32)` mm/h) into 5-minute accumulations, and
 * sum them into an hourly `Map<isoHour, mm>`.
 */
async function fetchBuienradarRadarNowcast(lat, lon, nowParts, signal) {
  try {
    const url = `/api/buienradar?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`;
    const data = await fetchJsonWithTimeout(url, 7000, signal);
    const lines = Array.isArray(data?.lines) ? data.lines : [];
    if (!lines.length) return null;
    const tbl = new Map();
    const yesterdayStr = addDaysIso(nowParts.dateStr, -1);
    const tomorrowStr = addDaysIso(nowParts.dateStr, 1);
    for (const line of lines) {
      const bar = line.indexOf("|");
      if (bar < 0 || line.length < bar + 6) continue;
      const val = Number(line.slice(0, bar));
      const hhStr = line.slice(bar + 1, bar + 3);
      const hh = Number(hhStr);
      if (!Number.isFinite(val) || !Number.isFinite(hh)) continue;
      const dStr = resolveRadarDate(hh, nowParts.hour, yesterdayStr, nowParts.dateStr, tomorrowStr);
      const key = `${dStr}T${hhStr}:00`;
      const mmPerH = val <= 0 ? 0.0 : 10 ** ((val - 109.0) / 32.0);
      const mm5min = mmPerH / 12.0;
      tbl.set(key, (tbl.get(key) || 0) + mm5min);
    }
    return tbl.size > 0 ? tbl : null;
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
  return fetchOpenMeteoMinutely15(lat, lon, signal);
}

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
function applyKmiObservations(hourly, times, nowStr, kmiRaw) {
  if (!kmiRaw || !Array.isArray(kmiRaw.hours) || kmiRaw.hours.length === 0) return null;
  const byTime = new Map();
  let sum24 = 0;
  let sum48 = 0;
  for (let i = 0; i < kmiRaw.hours.length; i++) {
    const h = kmiRaw.hours[i];
    if (!h || typeof h.time !== "string") continue;
    byTime.set(h.time, h);
    if (typeof h.precip_mm === "number" && Number.isFinite(h.precip_mm)) {
      if (i < 24) sum24 += h.precip_mm;
      if (i < 48) sum48 += h.precip_mm;
    }
  }
  const latest = kmiRaw.hours[0];
  const precipArr = Array.isArray(hourly.precipitation) ? hourly.precipitation.slice() : [];
  const humArr = Array.isArray(hourly.relative_humidity_2m) ? hourly.relative_humidity_2m.slice() : [];
  let appliedHours = 0;

  for (let i = 0; i < times.length; i++) {
    const tStr = times[i];
    if (tStr > nowStr) break;
    const obs = byTime.get(tStr);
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
    if (tStr === nowStr && typeof obs.humidity_pct === "number" && Number.isFinite(obs.humidity_pct)) {
      const prevH = humArr[i];
      if (typeof prevH !== "number" || !Number.isFinite(prevH) || obs.humidity_pct > prevH) {
        humArr[i] = obs.humidity_pct;
      }
    }
  }

  // If the latest KMI observation is for the immediately preceding hour (e.g. 10:00 at 11:05)
  // and no exact nowStr KMI row exists yet, still apply its humidity floor to nowStr.
  if (!byTime.has(nowStr) && latest && typeof latest.time === "string" && typeof latest.humidity_pct === "number" && Number.isFinite(latest.humidity_pct)) {
    const curIdx = times.indexOf(nowStr);
    const latestMs = Date.parse(latest.time);
    const nowMs = Date.parse(nowStr);
    const diffMs = nowMs - latestMs;
    const isPrevHour = Number.isFinite(latestMs) && Number.isFinite(nowMs) && diffMs > 0 && diffMs <= 3600000;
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
function buildAirQualityMap(aqRaw) {
  const tbl = new Map();
  const h = aqRaw?.hourly;
  if (!h || !Array.isArray(h.time)) return tbl;

  const times = h.time;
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
      tbl.set(times[i], {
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
      });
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
function applyMultiModelConsensus(raw, consensusRaw, nowStr, radarMap, consensusModels) {
  const modelsTbl = new Map();
  const baseH = raw.hourly || {};
  const baseTimes = baseH.time || [];
  const forecastPrecip = [...(baseH.precipitation || [])];
  const forecastWmo = [...(baseH.weather_code || [])];
  const hasCons = Boolean(consensusRaw?.hourly?.time);
  if (!hasCons && !radarMap) return { modelsTbl, forecastPrecip, forecastWmo };

  const consH = hasCons ? consensusRaw.hourly : null;
  const consTimeMap = new Map();
  if (consH && Array.isArray(consH.time)) {
    for (let i = 0; i < consH.time.length; i++) {
      consTimeMap.set(consH.time[i], i);
    }
  }

  for (let idx = 0; idx < baseTimes.length; idx++) {
    const t = baseTimes[idx];
    if (t < nowStr) continue;
    const ci = consTimeMap.has(t) ? consTimeMap.get(t) : null;
    const rmm = radarMap && radarMap.has(t) ? radarMap.get(t) : null;
    if (ci === null && rmm === null) continue;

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

    if (rmm !== null) {
      mObj.radar = roundDec(rmm, 2);
      hasModels = true;
    }
    if (hasModels) {
      modelsTbl.set(t, mObj);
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

  return { modelsTbl, forecastPrecip, forecastWmo };
}

// --- 8. Mud Index, Wind Advice & Ride Scores ---

/**
 * Compute the Offroad Mud Index (`0..100`) at hourly index `idx`.
 *
 * Combines four physical components scaled by `soilFactor`:
 * - **Weighted 7-day rain minus 48h ET0 evaporation** (max 48 pts), where days 4–7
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
  const precip = hourly.precipitation || [];
  const et0 = hourly.et0_fao_evapotranspiration || [];
  const soil = hourly.soil_moisture_0_to_1cm || [];
  const soil1_3 = hourly.soil_moisture_1_to_3cm || [];
  const soil3_9 = hourly.soil_moisture_3_to_9cm || [];
  const temps = hourly.temperature_2m || [];

  const rain12h = sumRange(precip, idx - 11, idx + 1);
  const rain12_24h = sumRange(precip, idx - 23, idx - 11);
  const rain24_48h = sumRange(precip, idx - 47, idx - 23);
  const rain48_72h = sumRange(precip, idx - 71, idx - 47);
  const rain72_120h = sumRange(precip, idx - 119, idx - 71);
  const rain120_168h = sumRange(precip, idx - 167, idx - 119);
  const rain24h = rain12h + rain12_24h;
  const rain48h = rain24h + rain24_48h;
  const rain72h = rain48h + rain48_72h;
  const rain7d = rain72h + rain72_120h + rain120_168h;
  const et0_48h = sumRange(et0, idx - 47, idx + 1);
  const et0_72h = sumRange(et0, idx - 71, idx + 1);
  const soil0 = safeFloat(vecRefSafe(soil, idx), 0.25);
  const soil1 = safeFloat(vecRefSafe(soil1_3, idx), soil0);
  const soil3 = safeFloat(vecRefSafe(soil3_9, idx), soil1);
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
function computeWindAdvice(hourly, idx, rideHours = 2) {
  const speeds = hourly.wind_speed_10m || [];
  const gusts = hourly.wind_gusts_10m || [];
  const dirs = hourly.wind_direction_10m || [];

  const speedNow = safeFloat(vecRefSafe(speeds, idx), 0.0);
  const gustNow = safeFloat(vecRefSafe(gusts, idx), 0.0);
  const dirFromNow = fmod(safeFloat(vecRefSafe(dirs, idx), 0.0), 360.0);

  const retIdx = Math.min(Math.max(0, speeds.length - 1), idx + rideHours);
  const speedRet = safeFloat(vecRefSafe(speeds, retIdx), 0.0);
  const gustRet = safeFloat(vecRefSafe(gusts, retIdx), 0.0);
  const dirFromRet = fmod(safeFloat(vecRefSafe(dirs, retIdx), 0.0), 360.0);

  const calmReturn = speedRet < 8.0 && speedNow >= 10.0;
  const departDeg = calmReturn ? dirFromNow : dirFromRet;
  const returnDeg = fmod(departDeg + 180.0, 360.0);

  const fromCompass = degToCompass(dirFromNow);
  const departCompass = degToCompass(departDeg);
  const returnCompass = degToCompass(returnDeg);
  const bftNow = kmhToBft(speedNow);
  const bftRet = kmhToBft(speedRet);

  const shift = Math.abs(fmod(dirFromRet - dirFromNow + 180.0, 360.0) - 180.0);
  const windShiftNote =
    shift >= 35.0
      ? `Let op: wind draait van ${fromCompass} naar ${degToCompass(dirFromRet)} over ${rideHours} uur.`
      : null;

  let summary;
  if (speedNow < 8.0 && speedRet < 10.0) {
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
    anchor: null,
    summary,
    wind_shift_note: windShiftNote,
    gust_warning: gustWarning,
  };
}

export function computeOffroadScore(mudScore, frozen, precipH, windSpeed, gustWarning, temp) {
  let score = 100;
  score -= roundInt(mudScore * 0.62);
  if (mudScore >= 75) score -= 12;
  else if (mudScore >= 60) score -= 8;
  else if (mudScore >= 45) score -= 4;
  if (frozen && mudScore >= 35) score -= 18;
  score -= Math.min(30, roundInt(precipH * 12.0));
  if (mudScore >= 40 || precipH >= 0.2) score = Math.min(score, 59);
  else if (mudScore >= 20) score = Math.min(score, 79);
  else if (mudScore >= 10) score = Math.min(score, 89);
  if (windSpeed > 22.0) score -= Math.min(18, roundInt((windSpeed - 22.0) * 0.7));
  if (gustWarning) score -= 10;
  if (temp < 2.0) score -= 10;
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
 * tapered down once rain is already reflected in `precipH`.
 */
function computeModelUncertaintyPenalty(precipModelsMap, times, idx, precipH) {
  const start = Math.max(0, idx - 1);
  const end = Math.min(times.length, idx + 2);
  let maxWetModels = 0;
  for (let i = start; i < end; i++) {
    const pm = precipModelsMap ? precipModelsMap.get(times[i]) : null;
    maxWetModels = Math.max(maxWetModels, countWetModels(pm));
  }
  const rawPen = maxWetModels >= 2 ? 14 : maxWetModels === 1 ? 8 : 0;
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
  const humFactor = hum >= 90.0 ? 0.15 : hum >= 82.0 ? 0.4 : hum >= 72.0 ? 0.7 : 1.0;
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
    roadPenalty = 28;
  } else if (
    effR6 >= 0.35 ||
    (rain6h >= 0.4 && hum >= 82.0 && temp < 12.0) ||
    (rain12h >= 0.8 && temp < 10.0 && hum >= 85.0)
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
    (rain24h >= 4.0 && temp < 10.0)
  ) {
    roadPenalty = 10;
  }

  let score = 100 - roadPenalty - fogPenalty;
  score -= Math.min(35, roundInt(precipH * 14.0));
  score -= Math.max(0, uncertaintyPenalty);
  if (windSpeed > 18.0) score -= Math.min(22, roundInt((windSpeed - 18.0) * 0.9));
  if (gustWarning) score -= 12;
  if (temp < 2.0) score -= 10;
  if (hum >= 93.0 && temp < 10.0) score -= 5;
  if (roadPenalty >= 10) score = Math.min(score, 79);
  if (precipH >= 0.2) score = Math.min(score, 58);
  if (dayRainMm >= 1.0) score = Math.min(score, 85);
  else if (dayRainMm >= 0.5) score = Math.min(score, 90);
  return Math.max(0, Math.min(100, score));
}

/**
 * Estimate the asphalt wetness, black-ice, drizzle (WMO `51–57`), and fog penalty
 * for a single hourly slot, used when scoring multi-hour Onroad ride windows.
 */
function slotAsphaltPenalty(slot) {
  const pNow = safeFloat(slot.precip_mm, 0.0);
  const mud = slot.mud || {};
  const r3 = safeFloat(mud.rain_3h_mm, 0.0);
  const r6 = safeFloat(mud.rain_6h_mm, 0.0);
  const r12 = safeFloat(mud.rain_12h_mm ?? mud.rain_24h_mm, 0.0);
  const r24 = safeFloat(mud.rain_24h_mm, 0.0);
  const temp = safeFloat(slot.temp_c, 10.0);
  const hum = safeFloat(slot.humidity_pct, 70.0);
  const solar = safeFloat(slot.solar_wm2, 0.0);
  const wind = safeFloat(slot.wind?.speed_kmh, 0.0);
  const vis = safeFloat(slot.visibility_m, 10000.0);
  const wmo = roundInt(safeFloat(slot.weather?.code, -1));
  const heavyDrizzle = wmo === 53 || wmo === 55 || wmo === 56 || wmo === 57;
  const lightDrizzle = wmo === 51;

  const tempFactor = temp < 5.0 ? 0.25 : temp < 10.0 ? 0.45 : temp < 16.0 ? 0.75 : 1.0;
  const humFactor = hum >= 90.0 ? 0.15 : hum >= 82.0 ? 0.4 : hum >= 72.0 ? 0.7 : 1.0;
  const dryRate =
    ((solar >= 220.0 ? 0.9 : solar >= 100.0 ? 0.45 : 0.0) +
      (wind >= 18.0 ? 0.5 : wind >= 10.0 ? 0.25 : 0.0)) *
    tempFactor *
    humFactor;

  const effR3 = Math.max(0.0, r3 - dryRate * 0.5);
  const effR6 = Math.max(0.0, r6 - dryRate);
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
    roadPen = 28;
  } else if (
    effR6 >= 0.35 ||
    heavyDrizzle ||
    (lightDrizzle && hum >= 88.0) ||
    (r6 >= 0.4 && hum >= 82.0 && temp < 12.0) ||
    (r12 >= 0.8 && temp < 10.0 && hum >= 85.0)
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
    (r24 >= 4.0 && temp < 10.0)
  ) {
    roadPen = 10;
  }

  return roadPen + fogPen;
}

function hasContiguousWindow(slots, startIdx, hours) {
  if (!Array.isArray(slots) || !Number.isInteger(startIdx) || !Number.isInteger(hours)) return false;
  if (startIdx < 0 || hours < 1 || startIdx + hours > slots.length) return false;
  let prevTs = null;
  for (let i = startIdx; i < startIdx + hours; i++) {
    const t = slots[i]?.time;
    if (typeof t !== "string" || t.length < 16) return false;
    const y = Number(t.slice(0, 4));
    const mo = Number(t.slice(5, 7));
    const d = Number(t.slice(8, 10));
    const hh = Number(t.slice(11, 13));
    const mm = Number(t.slice(14, 16));
    if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d) || !Number.isFinite(hh) || !Number.isFinite(mm)) return false;
    const ts = Date.UTC(y, mo - 1, d, hh, mm);
    if (prevTs !== null && ts - prevTs !== 3600000) return false;
    prevTs = ts;
  }
  return true;
}

function slotWindowDark(slots, startIdx, hours, dailySun, fallbackSr, fallbackSs) {
  if (startIdx < 0 || startIdx >= slots.length) return null;
  const tStr = slots[startIdx].time || "";
  if (tStr.length < 16) return null;
  const dateStr = tStr.slice(0, 10);
  const startMin = hmStrToMins(tStr.slice(11, 16));
  if (startMin === null) return null;
  const endMin = startMin + hours * 60;
  const sun = dailySun[dateStr];
  const srMin = hmStrToMins(sun?.sunrise || fallbackSr);
  const ssMin = hmStrToMins(sun?.sunset || fallbackSs);
  if (srMin === null || ssMin === null) return null;
  return startMin < srMin || endMin > ssMin;
}

/**
 * Compute the Offroad / Gravel score (`0..100`) over a contiguous `hours`-long ride window
 * starting at `startIdx`, accounting for mud, rain, wind/gusts, temperature, frost, darkness,
 * and model uncertainty. Returns `null` if the window is not fully covered by contiguous hourly slots.
 */
function computeWindowOffroadScore(slots, startIdx, hours, dailySun, fallbackSr, fallbackSs) {
  if (!hasContiguousWindow(slots, startIdx, hours)) return null;
  const endIdx = startIdx + hours;
  let maxMud = 0;
  let frozenWet = false;
  let rainTot = 0.0;
  let maxWind = 0.0;
  let gust = false;
  let minTemp = 100.0;
  let missingTemp = false;
  let missingPrecip = false;

  for (let i = startIdx; i < endIdx; i++) {
    const s = slots[i];
    const ms = roundInt(safeFloat(s.mud?.score, 0));
    maxMud = Math.max(maxMud, ms);
    if (s.mud?.frozen && ms >= 35) frozenWet = true;
    if (typeof s.precip_mm !== "number" || !Number.isFinite(s.precip_mm)) missingPrecip = true;
    else rainTot += s.precip_mm;
    maxWind = Math.max(maxWind, safeFloat(s.wind?.speed_kmh, 0.0));
    if (safeFloat(s.wind?.gusts_kmh, 0.0) >= 45.0) gust = true;
    if (s.temp_c === null || s.temp_c === undefined) missingTemp = true;
    minTemp = Math.min(minTemp, safeFloat(s.temp_c, 10.0));
  }

  let score = 100 - roundInt(maxMud * 0.62);
  if (maxMud >= 75) score -= 12;
  else if (maxMud >= 60) score -= 8;
  else if (maxMud >= 45) score -= 4;
  if (frozenWet) score -= 18;
  score -= Math.min(30, roundInt(rainTot * 12.0));
  if (maxMud >= 40 || rainTot >= 0.2) score = Math.min(score, 59);
  else if (maxMud >= 20) score = Math.min(score, 79);
  else if (maxMud >= 10) score = Math.min(score, 89);
  if (maxWind > 22.0) score -= Math.min(18, roundInt((maxWind - 22.0) * 0.7));
  if (gust) score -= 10;
  if (minTemp < 2.0) score -= 10;
  if (missingTemp) score -= 25;
  if (missingPrecip) score -= 15;
  if (slotWindowDark(slots, startIdx, hours, dailySun, fallbackSr, fallbackSs) === true) score -= 10;
  return Math.max(0, Math.min(100, score));
}

/**
 * Compute the Onroad / Road score (`0..100`) over a contiguous `hours`-long ride window
 * starting at `startIdx`, combining worst asphalt/drizzle/fog penalty, window rain,
 * wind/gusts, cold, darkness, and model uncertainty. Returns `null` if the window is not fully covered.
 */
function computeWindowOnroadScore(slots, startIdx, hours, dailySun, fallbackSr, fallbackSs, dayRainMap) {
  if (!hasContiguousWindow(slots, startIdx, hours)) return null;
  const endIdx = startIdx + hours;

  let maxWetModels = 0;
  for (let i = Math.max(0, startIdx - 1); i < endIdx; i++) {
    maxWetModels = Math.max(maxWetModels, countWetModels(slots[i].precip_models));
  }

  let worstPen = 0;
  let anyDampRoad = false;
  let rainTot = 0.0;
  let maxWind = 0.0;
  let gust = false;
  let minTemp = 100.0;
  let anyClammy = false;
  let missingTemp = false;
  let missingPrecip = false;

  for (let i = startIdx; i < endIdx; i++) {
    const s = slots[i];
    const pen = slotAsphaltPenalty(s);
    worstPen = Math.max(worstPen, pen);
    const vis = safeFloat(s.visibility_m, 10000.0);
    const fogPen = vis < 500.0 ? 12 : vis < 1000.0 ? 6 : 0;
    if (pen - fogPen >= 10) anyDampRoad = true;
    if (typeof s.precip_mm !== "number" || !Number.isFinite(s.precip_mm)) missingPrecip = true;
    else rainTot += s.precip_mm;
    maxWind = Math.max(maxWind, safeFloat(s.wind?.speed_kmh, 0.0));
    if (safeFloat(s.wind?.gusts_kmh, 0.0) >= 45.0) gust = true;
    if (s.temp_c === null || s.temp_c === undefined) missingTemp = true;
    const tVal = safeFloat(s.temp_c, 10.0);
    const hVal = safeFloat(s.humidity_pct, 70.0);
    minTemp = Math.min(minTemp, tVal);
    if (hVal >= 93.0 && tVal < 10.0) anyClammy = true;
  }

  const rawUnc = maxWetModels >= 2 ? 14 : maxWetModels === 1 ? 8 : 0;
  const uncPen = Math.max(0, rawUnc - roundInt(rainTot * 14.0));
  const d0 = (slots[startIdx].time || "").slice(0, 10);
  const dayRain = safeFloat(dayRainMap.get(d0), 0.0);

  let score = 100 - worstPen;
  score -= Math.min(35, roundInt(rainTot * 14.0));
  score -= uncPen;
  if (maxWind > 18.0) score -= Math.min(22, roundInt((maxWind - 18.0) * 0.9));
  if (gust) score -= 12;
  if (minTemp < 2.0) score -= 10;
  if (anyClammy) score -= 5;
  if (missingTemp) score -= 25;
  if (missingPrecip) score -= 15;
  if (slotWindowDark(slots, startIdx, hours, dailySun, fallbackSr, fallbackSs) === true) score -= 10;
  if (anyDampRoad) score = Math.min(score, 79);
  if (rainTot >= 0.2) score = Math.min(score, 58);
  if (dayRain >= 1.0) score = Math.min(score, 85);
  else if (dayRain >= 0.5) score = Math.min(score, 90);
  return Math.max(0, Math.min(100, score));
}

function pickDaytimeWeather(hourly, dayIndices) {
  if (!dayIndices.length) return wmoInfo(2);
  const precipArr = hourly.precipitation || [];
  const wmoArr = hourly.weather_code || [];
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

  if (!codes.length) return wmoInfo(2);
  const rainCodes = codes.filter((c) => c >= 51);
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

export function computeDirectionAnchors(lat, lon, locName = "") {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return {};
  if (lat < 49.2 || lat > 51.8 || lon < 2.2 || lon > 6.8) return {};
  const cleanName = String(locName || "").trim().toLowerCase();
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const buckets = {};
  for (const [name, tLat, tLon] of BE_ANCHOR_TOWNS) {
    if (name.toLowerCase() === cleanName) continue;
    const dLat = (tLat - lat) * 111.32;
    const dLon = (tLon - lon) * 111.32 * cosLat;
    const dist = Math.hypot(dLat, dLon);
    if (dist < 4.0 || dist > 42.0) continue;
    const bearing = ((Math.atan2(dLon, dLat) * 180) / Math.PI + 360) % 360;
    const dir = COMPASS_16[Math.round(bearing / 22.5) % 16];
    if (!buckets[dir]) buckets[dir] = [];
    buckets[dir].push({ name, dist });
  }
  const out = {};
  for (const dir of COMPASS_16) {
    const list = buckets[dir];
    if (!list || !list.length) continue;
    list.sort((a, b) => a.dist - b.dist);
    out[dir] = list.slice(0, 2).map((x) => x.name).join(" / ");
  }
  return out;
}

function buildLocationPayload(loc, raw, nowParts, consensusRaw, aqRaw, radarMap, consensusModels, kmiRaw = null) {
  const nowStr = nowParts.nowHourIso;
  const todayDate = nowParts.dateStr;
  const { modelsTbl: precipModelsMap, forecastPrecip, forecastWmo } = applyMultiModelConsensus(
    raw,
    consensusRaw,
    nowStr,
    radarMap,
    consensusModels
  );
  const aqMap = buildAirQualityMap(aqRaw);

  const hourly = {
    ...(raw.hourly || {}),
    precipitation: forecastPrecip,
    weather_code: forecastWmo,
  };
  const times = hourly.time || [];
  const kmiMeta = applyKmiObservations(hourly, times, nowStr, kmiRaw);
  const nTimes = times.length;

  let currentIdx = 0;
  for (let i = 0; i < nTimes; i++) {
    if (times[i] === nowStr) {
      currentIdx = i;
      break;
    }
    if (times[i] <= nowStr) {
      currentIdx = i;
    }
  }

  const endIdx = Math.min(nTimes, currentIdx + 121);
  const tempsArr = hourly.temperature_2m || [];
  const appArr = hourly.apparent_temperature || [];
  const humArr = hourly.relative_humidity_2m || [];
  const precipArr = hourly.precipitation || [];
  const uvArr = hourly.uv_index || [];
  const solarArr = hourly.shortwave_radiation || [];
  const visArr = hourly.visibility || [];
  const wmoArr = hourly.weather_code || [];

  const slots = [];
  for (let idx = currentIdx; idx < endIdx; idx++) {
    const tStr = times[idx];
    const mud = computeMudAtIndex(hourly, idx, loc.soilFactor, loc.soilType);
    const wind = computeWindAdvice(hourly, idx, 2);
    const tempRaw = vecRefSafe(tempsArr, idx);
    const temp = tempRaw !== null ? roundDec(safeFloat(tempRaw, 10.0), 1) : null;
    const appRaw = vecRefSafe(appArr, idx);
    const apparent = appRaw !== null ? roundDec(safeFloat(appRaw, temp ?? 10.0), 1) : temp;
    const hum = roundInt(safeFloat(vecRefSafe(humArr, idx), 0.0));
    const precipRaw = vecRefSafe(precipArr, idx);
    const precipH =
      typeof precipRaw === "number" && Number.isFinite(precipRaw)
        ? roundDec(precipRaw, 2)
        : null;
    const uvVal = roundDec(safeFloat(vecRefSafe(uvArr, idx), 0.0), 1);
    const solarWm2 = roundDec(safeFloat(vecRefSafe(solarArr, idx), 0.0), 1);
    const visM = roundInt(safeFloat(vecRefSafe(visArr, idx), 10000.0));
    const wmo = wmoInfo(vecRefSafe(wmoArr, idx));
    const rideScore = Math.max(
      0,
      computeOffroadScore(mud.score, Boolean(mud.frozen), precipH ?? 0.0, wind.speed_kmh, wind.gust_warning, temp ?? 10.0) -
        (temp === null ? 25 : 0) -
        (precipH === null ? 15 : 0)
    );

    slots.push({
      time: tStr,
      temp_c: temp,
      apparent_c: apparent,
      humidity_pct: hum,
      precip_mm: precipH,
      precip_models: precipModelsMap.get(tStr) || null,
      uv_index: uvVal,
      solar_wm2: solarWm2,
      visibility_m: visM,
      weather: wmo,
      mud,
      wind,
      air_quality: aqMap.get(tStr) || null,
      ride_score: rideScore,
    });
  }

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

  const daily = raw.daily || {};
  const dailyTimes = daily.time || [];
  const dailySr = daily.sunrise || [];
  const dailySs = daily.sunset || [];
  const dailyTmin = daily.temperature_2m_min || [];
  const dailyTmax = daily.temperature_2m_max || [];
  const dailyWmax = daily.wind_speed_10m_max || [];

  const dailySun = {};
  const dailyForecast = [];

  for (let i = 0; i < dailyTimes.length; i++) {
    const dStr = dailyTimes[i];
    const srRaw = vecRefSafe(dailySr, i);
    const ssRaw = vecRefSafe(dailySs, i);
    const sr = typeof srRaw === "string" && srRaw.length >= 16 ? srRaw.slice(11, 16) : null;
    const ss = typeof ssRaw === "string" && ssRaw.length >= 16 ? ssRaw.slice(11, 16) : null;
    dailySun[dStr] = { sunrise: sr, sunset: ss };

    if (dStr >= todayDate && dailyForecast.length < 6) {
      const srMin = hmStrToMins(sr) ?? 480;
      const ssMin = hmStrToMins(ss) ?? 1020;
      const minStart = Math.max(420, srMin - 30);

      const filterDayHours = (minRideMins) => {
        const res = [];
        for (let idx = currentIdx; idx < nTimes; idx++) {
          const t = times[idx];
          if (t.startsWith(dStr)) {
            const hh = Number(t.slice(11, 13));
            if (Number.isFinite(hh) && hh * 60 >= minStart && hh * 60 + minRideMins <= ssMin + 15 && hh < 18) {
              res.push(idx);
            }
          }
        }
        return res;
      };

      let dayIndices = filterDayHours(120);
      if (!dayIndices.length) dayIndices = filterDayHours(60);
      if (!dayIndices.length) {
        for (let idx = currentIdx; idx < nTimes; idx++) {
          if (times[idx].startsWith(dStr)) dayIndices.push(idx);
        }
      }

      if (dayIndices.length > 0) {
        let precipSum = 0.0;
        let precipDayComplete = true;
        let precipDayCount = 0;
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

        let bestDay = null;
        for (const idx of dayIndices) {
          const hasH2 = idx + 1 < nTimes && times[idx + 1].startsWith(dStr);
          const idx2 = hasH2 ? idx + 1 : idx;
          const mud0 = computeMudAtIndex(hourly, idx, loc.soilFactor, loc.soilType);
          const mud1 = hasH2 ? computeMudAtIndex(hourly, idx2, loc.soilFactor, loc.soilType) : mud0;
          const wind0 = computeWindAdvice(hourly, idx, 2);
          const wind1 = hasH2 ? computeWindAdvice(hourly, idx2, 2) : wind0;

          const t0Raw = vecRefSafe(tempsArr, idx);
          const t1Raw = hasH2 ? vecRefSafe(tempsArr, idx2) : t0Raw;
          const t0Valid = typeof t0Raw === "number" && Number.isFinite(t0Raw);
          const t1Valid = !hasH2 || (typeof t1Raw === "number" && Number.isFinite(t1Raw));
          const missingT = !t0Valid || !t1Valid;
          const t0 = t0Valid ? roundDec(t0Raw, 1) : 10.0;
          const t1 = hasH2 ? (t1Valid ? roundDec(t1Raw, 1) : 10.0) : t0;
          const p0Raw = vecRefSafe(precipArr, idx);
          const p1Raw = hasH2 ? vecRefSafe(precipArr, idx2) : 0.0;
          const p0Valid = typeof p0Raw === "number" && Number.isFinite(p0Raw);
          const p1Valid = !hasH2 || (typeof p1Raw === "number" && Number.isFinite(p1Raw));
          const missingP = !p0Valid || !p1Valid;
          const p0 = p0Valid ? roundDec(p0Raw, 1) : 0.0;
          const p1 = hasH2 && p1Valid ? roundDec(p1Raw, 1) : 0.0;
          const pWin = roundDec(p0 + p1, 1);

          const h0 = safeFloat(vecRefSafe(humArr, idx), 70.0);
          const h1 = hasH2 ? safeFloat(vecRefSafe(humArr, idx2), 70.0) : h0;
          const s0 = safeFloat(vecRefSafe(solarArr, idx), 0.0);
          const s1 = hasH2 ? safeFloat(vecRefSafe(solarArr, idx2), 0.0) : s0;
          const v0 = safeFloat(vecRefSafe(visArr, idx), 10000.0);
          const v1 = hasH2 ? safeFloat(vecRefSafe(visArr, idx2), 10000.0) : v0;

          const unc0 = computeModelUncertaintyPenalty(precipModelsMap, times, idx, p0);
          const unc1 = hasH2 ? computeModelUncertaintyPenalty(precipModelsMap, times, idx2, p1) : 0;

          const worstMudSc = Math.max(mud0.score, mud1.score);
          const anyFrozen = Boolean(mud0.frozen || mud1.frozen);
          const maxWs = Math.max(wind0.speed_kmh, wind1.speed_kmh);
          const anyGust = Boolean(wind0.gust_warning || wind1.gust_warning);
          const minT = Math.min(t0, t1);

          const dayRainNum = blendedPrecipSum ?? 0.0;
          const missingPen = (missingP ? 15 : 0) + (missingT ? 25 : 0);
          const offSc = Math.max(0, computeOffroadScore(worstMudSc, anyFrozen, pWin, maxWs, anyGust, minT) - missingPen);
          const onSc0 = Math.max(0, computeOnroadScore(
            pWin, mud0.rain_3h_mm, mud0.rain_6h_mm, mud0.rain_12h_mm, mud0.rain_24h_mm,
            minT, h0, s0, maxWs, anyGust, Math.min(v0, v1), Math.max(unc0, unc1), dayRainNum
          ) - missingPen);
          const onSc1 = hasH2
            ? Math.max(0, computeOnroadScore(
                pWin, mud1.rain_3h_mm, mud1.rain_6h_mm, mud1.rain_12h_mm, mud1.rain_24h_mm,
                minT, h1, s1, maxWs, anyGust, Math.min(v0, v1), Math.max(unc0, unc1), dayRainNum
              ) - missingPen)
            : onSc0;
          const onSc = Math.min(onSc0, onSc1);
          const combSc = Math.max(offSc, onSc);

          if (!bestDay || combSc > bestDay.combSc) {
            bestDay = { combSc, offSc, onSc, idx, mud0, wind0 };
          }
        }

        const sunsetMins = hmStrToMins(ss) ?? 17 * 60;
        let dryHours = 0;
        for (let hOff = 0; hOff < 12; hOff++) {
          const chkIdx = bestDay.idx + hOff;
          if (chkIdx >= nTimes) break;
          const chkT = times[chkIdx];
          if (!chkT.startsWith(dStr)) break;
          const chkH = Number(chkT.slice(11, 13));
          if (!Number.isFinite(chkH) || (chkH + 1) * 60 > sunsetMins) break;
          const chkP = vecRefSafe(precipArr, chkIdx);
          if (typeof chkP !== "number" || !Number.isFinite(chkP) || chkP >= 0.05) break;
          dryHours++;
        }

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

  const todaySun = dailySun[todayDate] || {};
  const sunrise = todaySun.sunrise ?? null;
  const sunset = todaySun.sunset ?? null;

  const dayRainMap = new Map();
  for (const fc of dailyForecast) {
    dayRainMap.set(fc.date, safeFloat(fc.precip_sum_mm, 0.0));
  }

  for (let i = 0; i < slots.length; i++) {
    slots[i].offroad_scores = [1, 2, 3, 4, 5, 6, 7, 8].map((h) =>
      computeWindowOffroadScore(slots, i, h, dailySun, sunrise, sunset)
    );
    slots[i].onroad_scores = [1, 2, 3, 4, 5, 6, 7, 8].map((h) =>
      computeWindowOnroadScore(slots, i, h, dailySun, sunrise, sunset, dayRainMap)
    );
  }

  const nFirst28 = Math.min(28, slots.length);
  const daylightSlots = [];
  for (let i = 0; i < nFirst28; i++) {
    if (slotWindowDark(slots, i, 1, dailySun, sunrise, sunset) === false) {
      daylightSlots.push(slots[i]);
    }
  }
  const pool = daylightSlots.length > 0 ? daylightSlots : slots;
  let bestSlot = pool[0] || slots[0];
  for (const s of pool) {
    if (s.ride_score > bestSlot.ride_score) bestSlot = s;
  }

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

  const [raw, consensusRaw, aqRaw, radarMap, kmiRaw] = await Promise.all([
    fetchOpenMeteo(loc.lat, loc.lon, signal),
    fetchMultiModelConsensus(loc.lat, loc.lon, consensusModels, signal),
    fetchAirQuality(loc.lat, loc.lon, signal),
    fetchLocationRadarNowcast(loc.lat, loc.lon, brusselsParts, signal),
    fetchKmiObservations(loc.lat, loc.lon, signal),
  ]);

  const locTz = raw?.timezone || "Europe/Brussels";
  const nowParts = getNowPartsForTimeZone(locTz);
  const built = buildLocationPayload(loc, raw, nowParts, consensusRaw, aqRaw, radarMap, consensusModels, kmiRaw);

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

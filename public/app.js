/**
 * @fileoverview RideCheck PWA — Frontend UI, State, GPX-Analyse & Kaarten (`public/app.js`).
 *
 * [NL] Overzicht van de frontend-architectuur:
 * - Laadt `public/engine.js` als ES-module voor alle weer- en scoreberekeningen.
 * - Beheert gebruikersvoorkeuren in `localStorage` (locatie, duur, taal, thema, persoonlijke weergrenzen).
 * - Cachet de volledige locatie-payload 15 minuten lokaal (`PAYLOAD_CACHE_TTL_MS`) voor snelle herstart.
 * - Rendert de dagkaarten, uurtijdlijn, beste ritvensters, kleding-/bandenspanningsadvies,
 *   GPX-routeanalyse (inclusief `/api/surface` en `/api/pois`) en de live buienradar-kaart.
 */

     // Sleutels voor lokale opslag (`localStorage`) en algemene app-instellingen.
     const STORAGE_KEY = "ridecheck_location_v1";
     const CUSTOM_LOC_KEY = "ridecheck_custom_loc_v1";
     const RECENT_LOCS_KEY = "ridecheck_recent_locs_v1";
     // Controleert of de app op een private host draait (in plaats van de publieke PWA).
     const IS_PRIVATE_HOST = document.documentElement.dataset.mode === "private";
     // Lokale cache van berekende weerdata (15 minuten geldig om onnodige API-calls te vermijden).
     const PAYLOAD_CACHE_KEY = "ridecheck_payload_cache_v2";
     const PAYLOAD_SCHEMA_VERSION = 1;
     const PAYLOAD_CACHE_TTL_MS = 15 * 60 * 1000;
     const OFFLINE_WEATHER_TTL_MS = 24 * 60 * 60 * 1000;
     // Standaard startlocatie voor nieuwe publieke bezoekers.
     const DEFAULT_PUBLIC_LOC = { lat: 50.934, lon: 4.372, name: "Grimbergen" };
     // Laad de reken-engine (`engine.js`) asynchroon in met retry bij mislukking.
     let engineMod = null;
     let enginePromise = null;
     function getEngine() {
       if (engineMod) return Promise.resolve(engineMod);
       if (!enginePromise) {
         enginePromise = import("/engine.js?v=100").then(m => {
           engineMod = m;
           if (IS_PRIVATE_HOST && appData && typeof render === "function") render();
           return m;
         }).catch(err => {
           enginePromise = null;
           throw err;
         });
       }
       return enginePromise;
     }
     if (IS_PRIVATE_HOST) getEngine().catch(() => {});
     const DURATION_KEY = "ridecheck_duration_v1";
     const LANG_KEY = "ridecheck_lang_v1";
     const THEME_KEY = "ridecheck_theme_v1";
     const isLightTheme = () => document.documentElement.dataset.theme === "light";
     // Schakelt tussen licht en donker thema, past de browser-themabalk aan en bewaart de keuze.
     function applyTheme(mode, shouldRender = false) {
       const light = mode === "light";
       if (light) document.documentElement.dataset.theme = "light";
       else delete document.documentElement.dataset.theme;
       // Update de kleur van de mobiele statusbalk (`meta[name="theme-color"]`).
       document.querySelector('meta[name="theme-color"]')?.setAttribute("content", light ? "#a9b6c7" : "#121212");
       const tb = document.getElementById("themeBtn");
       if (tb) {
         tb.textContent = light ? "🌙" : "☀️";
         const tip = light ? tr("Schakel naar donkere modus", "Switch to dark mode") : tr("Schakel naar lichte modus", "Switch to light mode");
         tb.title = tip;
         tb.setAttribute("aria-label", tip);
       }
       try { localStorage.setItem(THEME_KEY, light ? "light" : "dark"); } catch (_) {}
       if (shouldRender && typeof render === "function" && typeof appData !== "undefined" && appData) render();
     }
     const COMPASS_16 = ["N", "NNO", "NO", "ONO", "O", "OZO", "ZO", "ZZO", "Z", "ZZW", "ZW", "WZW", "W", "WNW", "NW", "NNW"];
     const COMPASS_EN_MAP = {
       N: "N", NNO: "NNE", NO: "NE", ONO: "ENE",
       O: "E", OZO: "ESE", ZO: "SE", ZZO: "SSE",
       Z: "S", ZZW: "SSW", ZW: "SW", WZW: "WSW",
       W: "W", WNW: "WNW", NW: "NW", NNW: "NNW"
     };
     const WMO_EN_MAP = {
       "Helder": "Clear",
       "Licht bewolkt": "Mostly clear",
       "Half bewolkt": "Partly cloudy",
       "Bewolkt": "Overcast",
       "Mist": "Fog",
       "Rijpmist": "Rime fog",
       "Lichte motregen": "Light drizzle",
       "Motregen": "Drizzle",
       "Dichte motregen": "Dense drizzle",
       "Ijzel / motregen": "Freezing drizzle",
       "Zware ijzel": "Heavy freezing drizzle",
       "Lichte regen": "Light rain",
       "Matige regen": "Moderate rain",
       "Zware regen": "Heavy rain",
       "Aanvriezende regen": "Freezing rain",
       "Zware aanvriezende regen": "Heavy freezing rain",
       "Lichte sneeuw": "Light snow",
       "Matige sneeuw": "Moderate snow",
       "Zware sneeuw": "Heavy snow",
       "Sneeuwkorrels": "Snow grains",
       "Lichte buien": "Light showers",
       "Matige buien": "Moderate showers",
       "Hevige buien": "Heavy showers",
       "Sneeuwbuien": "Snow showers",
       "Zware sneeuwbuien": "Heavy snow showers",
       "Onweer": "Thunderstorm",
       "Onweer met hagel": "Thunderstorm with hail",
       "Zwaar onweer met hagel": "Severe thunderstorm with hail",
       "Onbekend": "Unknown"
     };
     const EAQI_EN_MAP = { "Goed": "Good", "Redelijk": "Fair", "Matig": "Moderate", "Slecht": "Poor", "Zeer slecht": "Very poor", "Onbekend": "Unknown" };
     const POLLEN_LVL_EN_MAP = { "Geen": "None", "Laag": "Low", "Matig": "Moderate", "Hoog": "High", "Zeer hoog": "Very high", "Onbekend": "Unknown" };
     const POLLEN_NAME_EN_MAP = { "Gras": "Grass", "Berk": "Birch", "Els": "Alder", "Bijvoet": "Mugwort", "Ambrosia": "Ragweed" };
     const SOIL_EN_MAP = { "leem": "loam", "zandleem": "sandy loam", "zandgrond": "sandy soil" };
     const DAY_NAMES_NL = ["Zo", "Ma", "Di", "Wo", "Do", "Vr", "Za"];
     const DAY_NAMES_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

     function safeGetStorage(key) {
       try { return localStorage.getItem(key); } catch (_) { return null; }
     }
     function safeSetStorage(key, val) {
       try { localStorage.setItem(key, val); } catch (_) {}
     }
     function readStoredWeather() {
       const raw = safeGetStorage(PAYLOAD_CACHE_KEY);
       if (!raw) return null;
       try {
         const entry = JSON.parse(raw);
         const age = Date.now() - entry.savedAt;
         if (entry.payload && Number.isFinite(entry.savedAt) && age >= 0 && age <= OFFLINE_WEATHER_TTL_MS) return entry;
       } catch (_) {}
       try { localStorage.removeItem(PAYLOAD_CACHE_KEY); } catch (_) {}
       return null;
     }
     // Clean up even if the first request is a forced refresh or targets another place.
     readStoredWeather();

     const SUPPORTED_LANGS = ["en", "nl", "fr", "de", "es"];
     function detectInitialLang() {
       const saved = safeGetStorage(LANG_KEY);
       if (saved && SUPPORTED_LANGS.includes(saved)) return saved;
       const nav = (navigator.language || "en").slice(0, 2).toLowerCase();
       return SUPPORTED_LANGS.includes(nav) ? nav : "en";
     }
     let lang = detectInitialLang();
     const i18nCache = {};
     let activeDict = null;
     let activePatterns = [];

     async function loadLanguageDict(code) {
       if (code === "nl" || code === "en") {
         activeDict = null;
         activePatterns = [];
         return;
       }
       if (i18nCache[code]) {
         activeDict = i18nCache[code].dict;
         activePatterns = i18nCache[code].patterns;
         return;
       }
       let timer = null;
       let controller = null;
       try {
         const fetchOpts = {};
         if (typeof AbortController === "function" && typeof setTimeout === "function") {
           controller = new AbortController();
           fetchOpts.signal = controller.signal;
           timer = setTimeout(() => { try { controller.abort(); } catch (_) {} }, 5500);
         }
         const resp = await fetch(`/i18n/${code}.json`, fetchOpts);
         if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
         const dict = await resp.json();
         const patterns = Array.isArray(dict.patterns)
                        ? dict.patterns.map(([src, repl]) => [new RegExp(src), repl])
                        : [];
         i18nCache[code] = { dict, patterns };
         if (lang === code) {
           activeDict = dict;
           activePatterns = patterns;
         }
       } catch (_) {
         if (lang === code) {
           activeDict = null;
           activePatterns = [];
         }
       } finally {
         if (timer !== null && typeof clearTimeout === "function") clearTimeout(timer);
       }
     }

     const isEn = () => lang !== "nl";
     const getDayNames = () => (activeDict?.dayNames || (lang === "nl" ? DAY_NAMES_NL : DAY_NAMES_EN));
     function tr(nl, en) {
       if (lang === "nl") return nl;
       if (lang === "en" || !activeDict) return en;
       if (activeDict.strings && Object.prototype.hasOwnProperty.call(activeDict.strings, en)) {
         return activeDict.strings[en];
       }
       for (const [re, repl] of activePatterns) {
         if (re.test(en)) return en.replace(re, repl);
       }
       return en;
     }
     const trCompass = (c) => (lang === "nl" ? c : (activeDict?.compass?.[c] || COMPASS_EN_MAP[c] || c));
     const trWeather = (text) => {
       if (lang === "nl") return text;
       const en = WMO_EN_MAP[text] || text;
       return activeDict?.wmo?.[en] || en;
     };
     const trEaqi = (lbl) => {
       if (lang === "nl") return lbl;
       const en = EAQI_EN_MAP[lbl] || lbl;
       return activeDict?.eaqi?.[en] || en;
     };
     const trPollenLvl = (lbl) => {
       if (lang === "nl") return lbl;
       const en = POLLEN_LVL_EN_MAP[lbl] || lbl;
       return activeDict?.pollenLevel?.[en] || en;
     };
     const trPollenName = (n) => {
       if (lang === "nl") return n;
       const en = POLLEN_NAME_EN_MAP[n] || n;
       return activeDict?.pollenName?.[en] || en;
     };
     const trSoil = (s) => {
       if (lang === "nl") return s;
       const en = SOIL_EN_MAP[s] || s;
       return activeDict?.soil?.[en] || en;
     };

     function trMud(mud) {
       if (lang === "nl") return { label: mud.label, advice: mud.advice };
       const soil = trSoil(mud.soil_type || "leem");
       const m = activeDict?.mud;
       const fill = (tmpl, fallback) => (tmpl ? tmpl.replace("{soil}", soil) : fallback);
       if (mud.frozen && mud.score >= 35) {
         return {
           label: m?.frozenLabel || "Frozen / risk of ice",
           advice: m?.frozenAdvice || "Wet ground around or below freezing: ruts can be frozen solid, watch out for icy bridges and shaded sections."
         };
       }
       if (mud.thaw_mud) {
         return {
           label: m?.thawLabel || "Thaw / sticky mud",
           advice: fill(m?.thawAdvice, `Thawing after overnight frost on ${soil}: top layer turns slippery and sticky quickly. Better stick to paved roads or firm gravel.`)
         };
       }
       if (mud.score < 20) return { label: m?.dryLabel || "Dry & fast", advice: fill(m?.dryAdvice, `Unpaved trails (${soil}) are dry and fast. Ideal gravel and MTB conditions.`) };
       if (mud.score < 40) return { label: m?.dampLabel || "Slightly damp", advice: fill(m?.dampAdvice, `Good grip on ${soil} with at most a few damp patches in the woods.`) };
       if (mud.score < 60) return { label: m?.wetLabel || "Damp / puddles", advice: fill(m?.wetAdvice, `Puddles in low-lying sections and forest tracks (${soil}). Mudguards or knobby tyres are useful.`) };
       if (mud.score < 80) return { label: m?.muddyLabel || "Muddy", advice: fill(m?.muddyAdvice, `Heavy ${soil} and mud on unpaved tracks. Prefer firm gravel or paved roads.`) };
       return { label: m?.soakedLabel || "Waterlogged / heavy mud", advice: fill(m?.soakedAdvice, `Unpaved trails (${soil}) are saturated. Best stick to tarmac, towpaths or cycle highways today.`) };
     }

     function trMudLabel(score, nlLabel) {
       if (lang === "nl") return nlLabel;
       const m = activeDict?.mud;
       if (nlLabel.includes("Opgevroren")) return m?.frozenLabel || "Frozen / ice risk";
       if (nlLabel.includes("Opdooi")) return m?.thawLabel || "Thaw / sticky mud";
       if (score < 20) return m?.dryLabel || "Dry & fast";
       if (score < 40) return m?.dampLabel || "Slightly damp";
       if (score < 60) return m?.wetLabel || "Damp / puddles";
       if (score < 80) return m?.muddyLabel || "Muddy";
       return m?.soakedLabel || "Waterlogged / heavy mud";
     }

     function updateStaticHeader() {
       document.documentElement.lang = lang;
       document.title = tr("RideCheck", "RideCheck");
       const inst = document.getElementById("installBtn");
       if (inst) inst.textContent = tr("⬇ Installeer", "⬇ Install");
       const pln = document.getElementById("plannerBtn");
       if (pln) {
         pln.textContent = tr("🎯 Plan rit", "🎯 Plan ride");
         pln.title = tr("Slimme ritplanner", "Smart ride planner");
       }
       const gpxBtn = document.getElementById("gpxCheckBtn");
       if (gpxBtn) {
         gpxBtn.textContent = tr("🗺️ GPX Check", "🗺️ GPX Check");
         gpxBtn.title = tr("Check GPX-route tegenover RideCheck-data", "Check GPX route against RideCheck data");
       }
       const ref = document.getElementById("refreshBtn");
       if (ref) {
         ref.textContent = tr("↻ Vernieuw", "↻ Refresh");
         ref.title = tr("Herlaad gegevens", "Reload data");
       }
       const sel = document.getElementById("locationSelect");
       if (sel) sel.setAttribute("aria-label", tr("Kies startregio", "Choose starting municipality"));
       const lsel = document.getElementById("langSelect");
       if (lsel) lsel.value = lang;
       const locBtn = document.getElementById("locationBtn");
       if (locBtn) {
         const activeName = customLocation?.name || appData?.locations?.[selectedLoc]?.name || "Grimbergen";
         locBtn.textContent = `📍 ${activeName}`;
         locBtn.title = tr("Kies of zoek locatie", "Choose or search location");
       }
     }
     let appData = null;
     let customLocation = (() => {
       try {
         const raw = safeGetStorage(CUSTOM_LOC_KEY);
         if (!raw) return null;
         const parsed = JSON.parse(raw);
         if (parsed && Number.isFinite(parsed.lat) && Number.isFinite(parsed.lon) && typeof parsed.name === "string") {
           return parsed;
         }
       } catch (_) {}
       return null;
     })();
     let lastLoadedCustomLocation = customLocation;
     let recentLocations = (() => {
       try {
         const raw = safeGetStorage(RECENT_LOCS_KEY);
         const arr = raw ? JSON.parse(raw) : [];
         return Array.isArray(arr) ? arr.filter(x => x && Number.isFinite(x.lat) && Number.isFinite(x.lon) && typeof x.name === "string") : [];
       } catch (_) { return []; }
     })();
     function saveRecentLocation(locObj) {
       if (!locObj || !Number.isFinite(locObj.lat) || !Number.isFinite(locObj.lon)) return;
       recentLocations = [
         locObj,
         ...recentLocations.filter(x => !(Math.abs(x.lat - locObj.lat) < 0.01 && Math.abs(x.lon - locObj.lon) < 0.01))
       ].slice(0, 6);
       safeSetStorage(RECENT_LOCS_KEY, JSON.stringify(recentLocations));
     }
     let gpsReqSeq = 0;
     function setActiveCustomLocation(locObj) {
       gpsReqSeq++;
       const gpsBtn = document.getElementById("locGpsBtn");
       if (gpsBtn) gpsBtn.disabled = false;
       customLocation = locObj;
       if (locObj && !locObj.sessionOnly) {
         safeSetStorage(CUSTOM_LOC_KEY, JSON.stringify(locObj));
         saveRecentLocation(locObj);
       } else if (!locObj) {
         try { localStorage.removeItem(CUSTOM_LOC_KEY); } catch (_) {}
       }
       updateStaticHeader();
     }
     let selectedLoc = safeGetStorage(STORAGE_KEY) || "grimbergen";
     let selectedSlotIdx = 0;
     let rideHours = Number(safeGetStorage(DURATION_KEY)) || 2;
     if (![1, 2, 3, 4, 5, 6, 7, 8].includes(rideHours)) rideHours = 2;

     function degToCompass16(deg) {
       return COMPASS_16[Math.floor((((deg % 360) + 360) % 360 + 11.25) / 22.5) % 16];
     }

     function computeDominantWindDeg(loc, startIdx, hours) {
       const endIdx = Math.min(loc.slots.length, startIdx + hours);
       const windowSlots = loc.slots.slice(startIdx, endIdx);
       if (!windowSlots.length) return loc.slots[startIdx]?.wind?.from_deg ?? 0;
       let sumSin = 0, sumCos = 0;
       for (const s of windowSlots) {
         const deg = s.wind?.from_deg;
         if (!Number.isFinite(deg)) continue;
         const w = Math.max(1, s.wind?.speed_kmh || 0);
         const rad = (deg * Math.PI) / 180;
         sumSin += Math.sin(rad) * w;
         sumCos += Math.cos(rad) * w;
       }
       if (Math.hypot(sumSin, sumCos) < 1e-6) return windowSlots[0].wind.from_deg;
       return (Math.round((Math.atan2(sumSin, sumCos) * 180) / Math.PI) + 360) % 360;
     }

     function parseSlotTimeParts(slot) {
       const t = slot?.time;
       if (typeof t !== "string" || t.length < 16) return null;
       const y = Number(t.slice(0, 4));
       const mo = Number(t.slice(5, 7));
       const d = Number(t.slice(8, 10));
       const hh = Number(t.slice(11, 13));
       const mm = Number(t.slice(14, 16));
       if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d) || !Number.isFinite(hh) || !Number.isFinite(mm)) return null;
       return { ts: Date.UTC(y, mo - 1, d, hh, mm), hh };
     }

     function isNextHourlySlot(prev, next) {
       const p = parseSlotTimeParts(prev);
       const n = parseSlotTimeParts(next);
       if (!p || !n) return false;
       const diff = n.ts - p.ts;
       const isDstSpring = p.hh === 1 && n.hh === 3 && diff === 7200000;
       const isDstFall = p.hh === 2 && n.hh === 2 && diff === 0;
       return diff === 3600000 || isDstSpring || isDstFall;
     }

     // Open-Meteo precipitation om `t` is de som van het voorgaande uur (`t-1`..`t`); rit [startIdx..startIdx+hours) gebruikt `startIdx+1..startIdx+hours`.
     function getRideRainSlots(loc, startIdx, hours) {
       const slots = Array.isArray(loc?.slots) ? loc.slots : [];
       const expectedHours = Math.max(0, Number(hours) || 0);
       const out = [];
       let prev = slots[startIdx] || null;
       for (let k = 1; k <= expectedHours; k++) {
         const cand = slots[startIdx + k] || null;
         if (prev && cand && isNextHourlySlot(prev, cand)) {
           out.push(cand);
           prev = cand;
         } else {
           out.push(null);
           prev = null;
         }
       }
       return out;
     }

     function roundRainMm(mm) {
       if (typeof mm !== "number" || !Number.isFinite(mm) || mm <= 0) return 0;
       return Math.floor(mm * 10 + 0.5 + 1e-9) / 10;
     }
     function isWetRainMm(mm) {
       return roundRainMm(mm) >= 0.2;
     }

     function formatRainMm(mm, complete = true) {
       if (typeof mm !== "number" || !Number.isFinite(mm)) return "—";
       const value = roundRainMm(mm).toFixed(1);
       return complete ? `${value} mm` : `~${value} mm*`;
     }

     // Centrale ritneerslag-samenvatting over [startIdx+1..startIdx+hours]:
     // sommeert eerst ruwe mm, rondt daarna eenmalig half-up af voor weergave/classificatie.
     function getRideRainSummary(loc, startIdx, hours) {
       const expectedHours = Math.max(0, Number(hours) || 0);
       const slots = getRideRainSlots(loc, startIdx, expectedHours);
       let total = 0;
       let complete = expectedHours > 0 && slots.length === expectedHours;
       for (const slot of slots) {
         const mm = slot?.precip_mm;
         if (typeof mm !== "number" || !Number.isFinite(mm)) {
           complete = false;
           continue;
         }
         total += mm;
       }
       const rounded = roundRainMm(total);
       const wet = isWetRainMm(total);
       return {
         slots,
         total,
         rounded,
         complete,
         isWet: wet,
         isDry: complete && !wet,
       };
     }

     // Tel hoeveel aaneengesloten starturen van een rit cumulatief droog blijven (< 0.2 mm na half-up afronding).
     function computeDryPrefixHours(rainSlots) {
       if (!Array.isArray(rainSlots)) return 0;
       let dryHours = 0;
       let cumRain = 0;
       for (const ws of rainSlots) {
         const p = ws?.precip_mm ?? ws?.rain_mm;
         if (typeof p !== "number" || !Number.isFinite(p)) break;
         cumRain += p;
         if (!isWetRainMm(cumRain)) dryHours++;
         else break;
       }
       return dryHours;
     }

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

     function computeCommonRidePenalties({ minTemp, darkWin, missingTemp, missingPrecip } = {}) {
       return {
         cold: typeof minTemp === "number" && Number.isFinite(minTemp) && minTemp < 2 ? 10 : 0,
         darkness: darkWin === true ? 10 : 0,
         missingTemp: Boolean(missingTemp) ? 25 : 0,
         missingPrecip: Boolean(missingPrecip) ? 15 : 0,
       };
     }

     function getRideScoreInputs(loc, startIdx, hours) {
       if (!hasContiguousWindow(loc?.slots, startIdx, hours)) {
         return null;
       }
       const windowSlots = loc.slots.slice(startIdx, startIdx + hours);
       const rain = getRideRainSummary(loc, startIdx, hours);
       const extremes = getRideWeatherExtremes(windowSlots);
       const darkWin = isWindowDark(loc, startIdx, hours);
       return {
         windowSlots,
         rain,
         extremes,
         darkWin,
         commonPen: computeCommonRidePenalties({
           minTemp: extremes.minTemp,
           darkWin,
           missingTemp: extremes.missingTemp,
           missingPrecip: !rain.complete,
         }),
         severeCap: getSevereWeatherCap(windowSlots),
       };
     }

     // Centrale temperatuur- en windextremen over een reeks rit-uurslots (zonder 10°C-fallback voor UI).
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

     // Controleer motregensignaal: actuele WMO-weercodes op het ritvenster [start..einde),
     // modelneerslag (`precip_models`) op de rit-neerslagslots [start+1..einde].
     function hasRideDrizzleHint(loc, startIdx, hours, fallbackSlots) {
       const span = Math.max(1, hours || 1);
       const wSlots = Array.isArray(loc?.slots)
         ? loc.slots.slice(startIdx, startIdx + span)
         : (Array.isArray(fallbackSlots) ? fallbackSlots : []);
       const hasWeatherCodeDrizzle = wSlots.some(s => {
         const code = Number(s?.weather?.code);
         return [51, 53, 55, 56, 57].includes(code)
           || s?.weather?.icon === "🌦️"
           || s?.weather?.icon === "🌧️"
           || /motregen|drizzle|bruine|niesel|llovizna/i.test(s?.weather?.text || s?.weather?.label || "");
       });
       if (hasWeatherCodeDrizzle) return true;
       const rSlots = Array.isArray(loc?.slots)
         ? getRideRainSlots(loc, startIdx, span)
         : (Array.isArray(fallbackSlots) ? fallbackSlots : []);
       return rSlots.some(s => {
         const pm = s?.precip_models;
         return pm && Object.entries(pm).some(([k, v]) => k !== "radar" && typeof v === "number" && Number.isFinite(v) && v >= 0.1);
       });
     }

     function computeRideWeather(loc, startIdx, hours) {
       const endIdx = Math.min(loc.slots.length, startIdx + hours);
       const windowSlots = loc.slots.slice(startIdx, endIdx);
       if (!windowSlots.length) return loc.slots[startIdx]?.weather || { icon: "⛅", text: "Onbekend" };
       if (windowSlots.length === 1) return windowSlots[0].weather;

       const precipRank = (w) => {
         const code = Number(w?.code ?? -1);
         const ic = w?.icon || "";
         // Aanvriezende regen/motregen (56, 57, 66, 67) en onweer altijd hoogste prioriteit
         if (isThunderstorm(w)) return 6;
         if (isFreezingPrecipitation(w)) return 5;
         if (ic === "🌨️" || ic === "❄️") return 4;
         if (ic === "🌧️") return 3;
         if (ic === "🌦️" || code === 51 || code === 53 || code === 55) return 2;
         if (ic === "🌫️") return 1;
         return 0;
       };
       const rain = getRideRainSummary(loc, startIdx, hours);
       const rainTotal = rain.total;
       let worstPrecipSlot = null;
       let worstRank = 0;
       for (const s of windowSlots) {
         const r = precipRank(s.weather);
         if (r > worstRank) {
           worstRank = r;
           worstPrecipSlot = s;
         }
       }
       // Onweer, aanvriezende neerslag en sneeuw altijd tonen ongeacht mm
       if (worstRank >= 4) return worstPrecipSlot.weather;
       // Regen/buien tonen zodra er >= 0.2 mm valt, of bij expliciete motregen (51/53/55)
       if (worstRank >= 2 && rain.isWet) return worstPrecipSlot.weather;
       if (worstRank >= 2) {
         const worstCode = Number(worstPrecipSlot?.weather?.code ?? -1);
         const drizzleCount = windowSlots.filter(s => {
           const c = Number(s.weather?.code ?? -1);
           return c === 51 || c === 53 || c === 55;
         }).length;
         if (worstCode === 53 || worstCode === 55 || (drizzleCount * 2 >= windowSlots.length) || rainTotal >= 0.05) {
           return worstPrecipSlot.weather;
         }
       }
       if (worstRank === 1) {
         const fogCount = windowSlots.filter(s => s.weather?.icon === "🌫️").length;
         if (fogCount * 2 >= windowSlots.length) return worstPrecipSlot.weather;
       }

       // Droge rit: kijk of één weertype overheerst (> 50%), anders gewogen gemiddelde van bewolkingsgraad
       const counts = new Map();
       for (const s of windowSlots) {
         const k = s.weather?.text || "";
         counts.set(k, (counts.get(k) || 0) + 1);
       }
       let topText = null, topCount = 0;
       for (const [k, c] of counts.entries()) {
         if (c > topCount) { topCount = c; topText = k; }
       }
       if (topCount > windowSlots.length / 2) {
         const found = windowSlots.find(s => (s.weather?.text || "") === topText);
         if (found) return found.weather;
       }
       const skyScale = [
         { icon: "☀️", text: "Helder" },
         { icon: "🌤️", text: "Licht bewolkt" },
         { icon: "⛅", text: "Half bewolkt" },
         { icon: "☁️", text: "Bewolkt" }
       ];
       const skyRank = (ic) => (ic === "☀️" ? 0 : ic === "🌤️" ? 1 : ic === "⛅" ? 2 : ic === "☁️" ? 3 : null);
       const skyRanks = windowSlots.map(s => skyRank(s.weather?.icon)).filter(r => r !== null);
       if (!skyRanks.length) return windowSlots[0].weather;
       const avgRank = skyRanks.reduce((acc, r) => acc + r, 0) / skyRanks.length;
       return skyScale[Math.max(0, Math.min(3, Math.round(avgRank)))];
     }

     // Alle datum/tijd-logica draait in de lokale tijdzone van de gekozen locatie (standaard Europe/Brussels).
     const TZ_FMT_CACHE = new Map();
     function getActiveTimeZone() {
       return appData?.locations?.[selectedLoc]?.timezone || appData?.timezone || "Europe/Brussels";
     }
     function getTzFormatter(tz) {
       const key = tz || "Europe/Brussels";
       if (TZ_FMT_CACHE.has(key)) return TZ_FMT_CACHE.get(key);
       let fmt;
       try {
         fmt = new Intl.DateTimeFormat("en-CA", {
           timeZone: key, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
         });
       } catch (_) {
         fmt = new Intl.DateTimeFormat("en-CA", {
           timeZone: "Europe/Brussels", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
         });
       }
       TZ_FMT_CACHE.set(key, fmt);
       return fmt;
     }
     function brusselsNow(timeZone = getActiveTimeZone()) {
       const parts = Object.fromEntries(getTzFormatter(timeZone).formatToParts(new Date()).map(p => [p.type, p.value]));
       const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
       return { dateStr, hour: Number(parts.hour), nowHourIso: `${dateStr}T${parts.hour}:00` };
     }
     function formatBrusselsDateTime(ms, rawStr) {
       const hasOffset = typeof rawStr === "string" && /(Z|[+-]\d\d:?\d\d)$/.test(rawStr);
       if (!hasOffset || !Number.isFinite(ms)) return rawStr ? rawStr.replace("T", " ").slice(0, 16) : "-";
       const parts = Object.fromEntries(getTzFormatter(getActiveTimeZone()).formatToParts(new Date(ms)).map(p => [p.type, p.value]));
       return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
     }
     function addDaysStr(dateStr, days) {
       const d = new Date(dateStr + "T12:00:00Z");
       d.setUTCDate(d.getUTCDate() + days);
       return d.toISOString().slice(0, 10);
     }

     function escapeHtml(s) {
       return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
     }

     function kmhToBft(kmh) {
       const v = Number.isFinite(Number(kmh)) ? Number(kmh) : 0;
       const limits = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
       for (let i = 0; i < limits.length; i++) {
         if (v < limits[i]) return i;
       }
       return 12;
     }

     function formatTimeLabel(isoStr) {
       const [datePart, timePart] = isoStr.split("T");
       const today = brusselsNow().dateStr;
       const tomorrow = addDaysStr(today, 1);
       let dayLbl;
       if (datePart === today) dayLbl = tr("Vandaag", "Today");
       else if (datePart === tomorrow) dayLbl = tr("Morgen", "Tomorrow");
       else {
         const d = new Date(datePart + "T12:00:00");
         const names = getDayNames();
         const wd = names[d.getDay()].toUpperCase();
         dayLbl = `${wd} ${datePart.slice(8, 10)}/${datePart.slice(5, 7)}`;
       }
       return { dayLbl, hm: timePart.slice(0, 5), datePart };
     }

     function formatDayName(dateStr) {
       const today = brusselsNow().dateStr;
       const tomorrow = addDaysStr(today, 1);
       const d = new Date(dateStr + "T12:00:00");
       const wd = getDayNames()[d.getDay()];
       if (dateStr === today) return `${tr("Vandaag", "Today")} (${wd})`;
       if (dateStr === tomorrow) return `${tr("Morgen", "Tomorrow")} (${wd})`;
       return `${wd} ${dateStr.slice(8, 10)}/${dateStr.slice(5, 7)}`;
     }

     function scoreColor(score) {
       const light = typeof isLightTheme === "function" && isLightTheme();
       if (score === null || score === undefined || !Number.isFinite(score)) return light ? "#475569" : "#64748b";
       if (score >= 80) return light ? "#166534" : "#4ade80";
       if (score >= 60) return light ? "#3f6212" : "#a3e635";
       if (score >= 40) return light ? "#854d0e" : "#facc15";
       return light ? "#991b1b" : "#f87171";
     }

     function scoreLabel(score) {
       if (score === null || score === undefined || !Number.isFinite(score)) return tr("Onvolledig", "Incomplete");
       if (score >= 90) return tr("Uitstekend", "Excellent");
       if (score >= 80) return tr("Zeer goed", "Very good");
       if (score >= 60) return tr("Goed", "Good");
       if (score >= 40) return tr("Matig", "Fair");
       if (score >= 20) return tr("Slecht", "Poor");
       return tr("Zeer slecht", "Very poor");
     }

     function hmToMinutes(hm) {
       if (typeof hm !== "string") return null;
       const m = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
       if (!m) return null;
       const hh = Number(m[1]);
       const mm = Number(m[2]);
       if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
       return hh * 60 + mm;
     }

     function computeDynamicWind(loc, startIdx, hours) {
       const startSlot = loc.slots[startIdx];
       const retOffset = Math.max(1, Math.round(hours / 2));
       const retIdx = Math.min(loc.slots.length - 1, startIdx + retOffset);
       const retSlot = loc.slots[retIdx];
       const effWindHours = Math.max(0, retIdx - startIdx);
       const hasReturnForecast = effWindHours === retOffset;
       const windHLabel = effWindHours < retOffset ? `${effWindHours}/${hours}` : `${hours}`;
       const halfLblNl = `${retOffset}u`;
       const halfLblEn = `${retOffset}h`;

       const fromNow = startSlot.wind.from_deg;
       const fromRet = retSlot.wind.from_deg;
       const speedNow = startSlot.wind.speed_kmh;
       const gustsNow = startSlot.wind.gusts_kmh;
       const bftNow = startSlot.wind.bft;

       const speedRet = retSlot.wind.speed_kmh;
       const gustsRet = retSlot.wind.gusts_kmh;
       const bftRet = retSlot.wind.bft;

       const calmReturn = hasReturnForecast && speedRet < 8 && speedNow >= 8;
       const departDeg = (!hasReturnForecast || calmReturn) ? fromNow : fromRet;
       const returnDeg = (departDeg + 180) % 360;
       const fromCompass = degToCompass16(fromNow);
       const departCompass = degToCompass16(departDeg);
       const returnCompass = degToCompass16(returnDeg);

       const shift = Math.abs((((fromRet - fromNow + 180) % 360) + 360) % 360 - 180);
       const fromDisp = trCompass(fromCompass);
       const departDisp = trCompass(departCompass);
       const returnDisp = trCompass(returnCompass);
       const retFromDisp = trCompass(degToCompass16(fromRet));
       const windShiftNote = (hasReturnForecast && shift >= 35)
                           ? tr(
                             `Let op: wind draait van ${fromDisp} naar ${retFromDisp} tijdens je rit van ${windHLabel}u.`,
                             `Note: wind shifts from ${fromDisp} to ${retFromDisp} during your ${windHLabel}h ride.`
                           )
                           : null;

       const hasCustomAnchors = loc.direction_anchors && Object.keys(loc.direction_anchors).length > 0;
       const effectiveAnchors = hasCustomAnchors
         ? loc.direction_anchors
         : (typeof engineMod?.computeDirectionAnchors === "function" ? engineMod.computeDirectionAnchors(loc.lat, loc.lon, loc.name) : {});
       const anchor = effectiveAnchors[departCompass];
       let summary = "";
       if (speedNow < 8 && (!hasReturnForecast || speedRet < 10)) {
         summary = tr(
           `Weinig wind (${bftNow} Bft · ${Math.round(speedNow)} km/u) — je kunt vrij in elke richting vertrekken.`,
           `Light wind (${bftNow} Bft · ${Math.round(speedNow)} km/h) — you can head out in any direction.`
         );
       } else if (!hasReturnForecast) {
         summary = tr(
           `Vertrek richting ${departDisp} tegen de huidige wind (geen volledige windvoorspelling meer beschikbaar voor het terugkeermoment).`,
           `Depart towards ${departDisp} into the current headwind (no full wind forecast available for the return time).`
         );
         if (anchor) summary += tr(` (bv. richting ${anchor}).`, ` (e.g. towards ${anchor}).`);
       } else if (calmReturn) {
         summary = tr(
           `Vertrek richting ${departDisp} tegen de huidige wind; op de terugweg (na ±${halfLblNl}) wordt weinig wind verwacht.`,
           `Depart towards ${departDisp} into the current headwind; light wind is expected on your way back (after ~${halfLblEn}).`
         );
         if (anchor) summary += tr(` (bv. richting ${anchor}).`, ` (e.g. towards ${anchor}).`);
       } else if (shift >= 35) {
         summary = tr(
           `Vertrek richting ${departDisp} om op de terugweg (na ±${halfLblNl}) richting ${returnDisp} van rugwind te profiteren (bij vertrek komt de wind uit ${fromDisp}).`,
           `Depart towards ${departDisp} to catch a tailwind on your way back (after ~${halfLblEn}) towards ${returnDisp} (at departure the wind comes from ${fromDisp}).`
         );
         if (anchor) summary += tr(` (bv. richting ${anchor}).`, ` (e.g. towards ${anchor}).`);
       } else {
         summary = tr(
           `Vertrek richting ${departDisp} met tegenwind, dan keer je na ±${halfLblNl} richting ${returnDisp} met rugwind terug.`,
           `Depart towards ${departDisp} into a headwind, then turn back after ~${halfLblEn} towards ${returnDisp} with a tailwind.`
         );
         if (anchor) summary += tr(` (bv. richting ${anchor}).`, ` (e.g. towards ${anchor}).`);
       }

       const gustEndIdx = Math.min(loc.slots.length, startIdx + hours);
       const maxGustWindow = loc.slots
                                .slice(startIdx, gustEndIdx)
                                .reduce((m, s) => Math.max(m, s.wind?.gusts_kmh || 0), gustsNow);

       return {
         speed_kmh: speedNow,
         gusts_kmh: gustsNow,
         max_gust_kmh: maxGustWindow,
         bft: bftNow,
         from_deg: fromNow,
         from_compass: fromCompass,
         return_speed_kmh: speedRet,
         return_gusts_kmh: gustsRet,
         return_bft: bftRet,
         depart_deg: departDeg,
         depart_compass: departCompass,
         return_deg: returnDeg,
         return_compass: returnCompass,
         summary,
         wind_shift_note: windShiftNote,
         gust_warning: maxGustWindow >= 45,
         has_return_forecast: hasReturnForecast,
         eff_wind_hours: effWindHours,
         wind_shifted: hasReturnForecast && shift >= 35
       };
     }

     function angleDiffDeg(a, b) {
       return Math.abs((((a - b + 180) % 360) + 360) % 360 - 180);
     }

     function approxDistKm(lat1, lon1, lat2, lon2) {
       const dLat = (lat2 - lat1) * 111.0;
       const dLon = (lon2 - lon1) * 111.0 * Math.cos(lat1 * Math.PI / 180);
       return Math.hypot(dLat, dLon);
     }

     function findSuggestedGarminRoute(routes, category, departDeg, hours, loc) {
       if (!routes || !routes.length) return null;
       const speedMap = { gravel: 21, mtb: 17, road: 25 };
       const cands = [];
       for (const r of routes) {
         if (r.category !== category) continue;
         if (![r.depart_deg, r.start_lat, r.start_lon, r.distance_km].every(Number.isFinite)) continue;
         const speed = speedMap[r.type] || 21;
         const targetKm = hours * speed;
         if (r.distance_km < targetKm * 0.9 || r.distance_km > targetKm * 1.1) continue;
         const angDiff = angleDiffDeg(r.depart_deg, departDeg);
         if (angDiff > 60) continue;
         const startDist = approxDistKm(loc.lat, loc.lon, r.start_lat, r.start_lon);
         if (startDist > 20) continue;
         const distPctErr = Math.abs(r.distance_km - targetKm) / targetKm;
         cands.push({ route: r, angDiff, angBucket: Math.round(angDiff / 15), startDist, startDistBucket: Math.round(startDist / 4), distPctErr, targetKm });
       }
       if (!cands.length) return null;
       cands.sort((a, b) =>
         (a.angBucket - b.angBucket) ||
                          (a.startDistBucket - b.startDistBucket) ||
                          (a.distPctErr - b.distPctErr) ||
                          (a.startDist - b.startDist) ||
                          (b.route.date || "").localeCompare(a.route.date || "")
       );
       return cands[0];
     }

     function hasContiguousWindow(slots, startIdx, hours) {
       if (!Array.isArray(slots) || !Number.isInteger(startIdx) || !Number.isInteger(hours)) return false;
       if (startIdx < 0 || hours < 1 || startIdx + hours > slots.length) return false;
       if (!parseSlotTimeParts(slots[startIdx])) return false;
       for (let i = startIdx + 1; i < startIdx + hours; i++) {
         if (!isNextHourlySlot(slots[i - 1], slots[i])) return false;
       }
       return true;
     }

     function formatHmMinutes(totalMin) {
       const m = ((Math.round(totalMin) % 1440) + 1440) % 1440;
       return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
     }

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

     function isSunnyEnoughForGlare(slot) {
       if (!slot) return false;
       if (typeof slot.precip_mm === "number" && Number.isFinite(slot.precip_mm) && slot.precip_mm >= 0.2) return false;
       const rawCode = slot.weather?.code;
       const hasCode = typeof rawCode === "number" && Number.isFinite(rawCode);
       if (hasCode && rawCode >= 45) return false;
       const solar = typeof slot.solar_wm2 === "number" && Number.isFinite(slot.solar_wm2) ? slot.solar_wm2 : null;
       if (hasCode && rawCode >= 0 && rawCode <= 2) return true;
       if (solar !== null && solar >= 80) return true;
       return false;
     }

     function compass8FromDeg(deg) {
       const dirs = ["N", "NO", "O", "ZO", "Z", "ZW", "W", "NW"];
       const nl = dirs[Math.floor((((deg % 360) + 360) % 360 + 22.5) / 45) % 8];
       return trCompass(nl);
     }

     function getSunBoundsForDate(loc, dateStr) {
       const sun = (loc?.daily_sun && loc.daily_sun[dateStr]) || (dateStr === loc?.slots?.[0]?.time?.slice(0, 10) ? { sunrise: loc.sunrise, sunset: loc.sunset } : null);
       if (!sun) return null;
       const srMin = hmToMinutes(sun.sunrise);
       const ssMin = hmToMinutes(sun.sunset);
       if (srMin === null || ssMin === null || ssMin <= srMin) return null;
       return { srMin, ssMin };
     }

     function computeRideLowSunWarning(loc, startIdx, hours) {
       if (!loc || !Array.isArray(loc.slots) || !loc.slots.length) return null;
       const latNum = validLatitude(loc.lat);
       if (latNum === null) return null;
       const endIdx = Math.min(loc.slots.length, startIdx + hours);
       let bestRun = null;
       let curRun = null;
       const finishRun = () => {
         if (curRun && curRun.hits >= 2 && (!bestRun || curRun.hits > bestRun.hits)) {
           bestRun = curRun;
         }
         curRun = null;
       };
       for (let sIdx = startIdx; sIdx < endIdx; sIdx++) {
         const sl = loc.slots[sIdx];
         if (!sl || typeof sl.time !== "string" || sl.time.length < 16) { finishRun(); continue; }
         const dateStr = sl.time.slice(0, 10);
         const slotMin = hmToMinutes(sl.time.slice(11, 16));
         const sun = getSunBoundsForDate(loc, dateStr);
         if (slotMin === null || !sun || !isSunnyEnoughForGlare(sl)) { finishRun(); continue; }
         for (const off of [0, 15, 30, 45]) {
           const m = slotMin + off;
           const pos = computeSolarPosition(dateStr, m, sun.srMin, sun.ssMin, latNum);
           if (!pos || pos.altDeg < 1 || pos.altDeg > 18) { finishRun(); continue; }
           const rad = pos.azDeg * Math.PI / 180;
           if (!curRun) {
             curRun = { firstMin: m, lastMin: m, sinAz: Math.sin(rad), cosAz: Math.cos(rad), minAlt: pos.altDeg, maxAlt: pos.altDeg, hits: 1 };
           } else {
             curRun.lastMin = m;
             curRun.sinAz += Math.sin(rad);
             curRun.cosAz += Math.cos(rad);
             if (pos.altDeg < curRun.minAlt) curRun.minAlt = pos.altDeg;
             if (pos.altDeg > curRun.maxAlt) curRun.maxAlt = pos.altDeg;
             curRun.hits++;
           }
         }
       }
       finishRun();
       if (!bestRun) return null;
       const avgAz = ((Math.atan2(bestRun.sinAz, bestRun.cosAz) * 180 / Math.PI) + 360) % 360;
       return {
         fromHm: formatHmMinutes(bestRun.firstMin),
         toHm: formatHmMinutes(bestRun.lastMin),
         compass: compass8FromDeg(avgAz),
         azDeg: Math.round(avgAz),
         minAlt: Math.round(bestRun.minAlt),
         maxAlt: Math.round(bestRun.maxAlt),
       };
     }

     function computeGpxLowSunWarning(gpx, dateStr, startMin, estHours, srMin, ssMin, winSlots, lat, dailySun = null) {
       if (!gpx || !Array.isArray(gpx.segs) || !gpx.segs.length || !gpx.totalDistM) return null;
       const fallbackLat = validLatitude(gpx.startLat) ?? validLatitude(lat);
       if (fallbackLat === null || !Number.isFinite(startMin) || !Number.isFinite(estHours) || estHours <= 0) return null;
       if (!Array.isArray(winSlots) || !winSlots.length) return null;
       const totM = gpx.totalDistM;
       let cum = 0, glareM = 0, firstM = null, lastM = null, maxGapM = 0, prevEndM = null, sinAz = 0, cosAz = 0;
       for (const seg of gpx.segs) {
         if (!seg || seg.d <= 0) continue;
         const midFrac = Math.min(0.9999, Math.max(0, (cum + seg.d * 0.5) / totM));
         const exactH = midFrac * estHours;
         const hOff = Math.floor(exactH);
         if (hOff < winSlots.length) {
           const sl = winSlots[hOff];
           if (isSunnyEnoughForGlare(sl)) {
             const slTime = typeof sl?.time === "string" && sl.time.length >= 16 ? sl.time : null;
             const segDate = slTime ? slTime.slice(0, 10) : dateStr;
             const slBaseMin = slTime ? hmToMinutes(slTime.slice(11, 16)) : null;
             const localMin = slBaseMin !== null ? slBaseMin + (exactH - hOff) * 60 : startMin + exactH * 60;
             const dSun = dailySun && dailySun[segDate];
             const segSr = dSun ? hmToMinutes(dSun.sunrise) : srMin;
             const segSs = dSun ? hmToMinutes(dSun.sunset) : ssMin;
             const segLat = validLatitude(seg.lat) ?? fallbackLat;
             const pos = computeSolarPosition(segDate, localMin, segSr, segSs, segLat);
             if (pos && pos.altDeg >= 1 && pos.altDeg <= 18) {
               const diff = Math.abs((((seg.b - pos.azDeg) + 180) % 360 + 360) % 360 - 180);
               if (diff <= 35) {
                 glareM += seg.d;
                 if (firstM === null) firstM = cum;
                 if (prevEndM !== null) maxGapM = Math.max(maxGapM, cum - prevEndM);
                 lastM = cum + seg.d;
                 prevEndM = lastM;
                 const rad = pos.azDeg * Math.PI / 180;
                 sinAz += Math.sin(rad) * seg.d;
                 cosAz += Math.cos(rad) * seg.d;
               }
             }
           }
         }
         cum += seg.d;
       }
       const glareKm = glareM / 1000;
       const minThresholdKm = Math.min(1.5, Math.max(0.5, (totM / 1000) * 0.1));
       if (glareKm < minThresholdKm) return null;
       const avgAz = ((Math.atan2(sinAz, cosAz) * 180 / Math.PI) + 360) % 360;
       const totKmRounded = Math.max(1, Math.round(totM / 1000));
       const firstKm = Math.round(firstM / 1000);
       const lastKm = Math.min(totKmRounded, Math.round(lastM / 1000));
       const contiguousSpan = maxGapM <= 3000 && lastKm > firstKm;
       return {
         glareKm: Math.round(glareKm * 10) / 10,
         firstKm,
         lastKm,
         contiguousSpan,
         compass: compass8FromDeg(avgAz),
       };
     }

     function computeRideWindowChecks(loc, startIdx, hours) {
       const endIdx = Math.min(loc.slots.length, startIdx + hours);
       const windowSlots = loc.slots.slice(startIdx, endIdx);
       const hasFullCoverage = hasContiguousWindow(loc.slots, startIdx, hours);
       const rain = getRideRainSummary(loc, startIdx, hours);
       const rainSlots = rain.slots;
       const rainTotal = rain.total;
       const firstRainSlot = rainSlots.find(s => (s?.precip_mm || 0) > 0) || windowSlots[0];

       const rainComplete = hasFullCoverage && rain.complete;
       const displayedRain = rain.rounded;
       let rainCheck;
       if (!rainComplete) {
         rainCheck = { cls: "warn", text: tr("⚠️ Neerslagvoorspelling onvolledig", "⚠️ Incomplete precipitation forecast") };
       } else if (!rain.isWet) {
         rainCheck = { cls: "ok", text: tr(`✅ Droog tijdens je rit (${hours}u)`, `✅ Dry during your ride (${hours}h)`) };
       } else if (displayedRain < 1.5) {
         rainCheck = {
           cls: "warn",
           text: tr(
             `🌦️ Lichte neerslag (${formatRainMm(rainTotal)}) rond ${firstRainSlot.time.slice(11, 16)}`,
             `🌦️ Light rain (${formatRainMm(rainTotal)}) around ${firstRainSlot.time.slice(11, 16)}`
           )
         };
       } else {
         rainCheck = {
           cls: "err",
           text: tr(
             `🌧️ ${formatRainMm(rainTotal)} regen tijdens je rit (vanaf ${firstRainSlot.time.slice(11, 16)})`,
             `🌧️ ${formatRainMm(rainTotal)} rain during your ride (from ${firstRainSlot.time.slice(11, 16)})`
           )
         };
       }

       const startSlot = loc.slots[startIdx];
       const dateStr = startSlot.time.slice(0, 10);
       const startMin = hmToMinutes(startSlot.time.slice(11, 16));
       const endMin = startMin + hours * 60;
       const endH = Math.floor((endMin % 1440) / 60).toString().padStart(2, "0");
       const endM = (endMin % 60).toString().padStart(2, "0");
       const endHm = `${endH}:${endM}`;

       const sun = (loc.daily_sun && loc.daily_sun[dateStr]) || { sunrise: loc.sunrise, sunset: loc.sunset };
       const srMin = hmToMinutes(sun.sunrise);
       const ssMin = hmToMinutes(sun.sunset);
       const twilight = computeCivilTwilight(dateStr, srMin, ssMin, loc.lat);
       const dawnHm = twilight ? formatHmMinutes(twilight.dawnMin) : null;
       const duskHm = twilight ? formatHmMinutes(twilight.duskMin) : null;

       let lightCheck;
       if (srMin === null || ssMin === null || ssMin <= srMin) {
         lightCheck = { cls: "warn", missing: true, text: tr("⚠️ Daglichtgegevens ontbreken", "⚠️ Daylight data missing") };
       } else if (startMin < srMin && endMin > ssMin) {
         lightCheck = {
           cls: "warn",
           text: tr(
             `🔦 Vertrek vóór zonsopgang (${sun.sunrise}) én aankomst na zonsondergang (${sun.sunset})`,
             `🔦 Departure before sunrise (${sun.sunrise}) and finish after sunset (${sun.sunset})`
           )
         };
       } else if (startMin < srMin) {
         lightCheck = {
           cls: "warn",
           text: dawnHm
             ? tr(`🔦 Vertrek vóór zonsopgang (${sun.sunrise}, schemering vanaf ${dawnHm})`, `🔦 Departure before sunrise (${sun.sunrise}, twilight from ${dawnHm})`)
             : tr(`🔦 Vertrek vóór zonsopgang (${sun.sunrise})`, `🔦 Departure before sunrise (${sun.sunrise})`)
         };
       } else if (endMin > ssMin) {
         lightCheck = {
           cls: "warn",
           text: duskHm
             ? tr(`🔦 Na zonsondergang (${sun.sunset}, schemering tot ${duskHm})`, `🔦 After sunset (${sun.sunset}, twilight until ${duskHm})`)
             : tr(`🔦 Na zonsondergang (${sun.sunset})`, `🔦 After sunset (${sun.sunset})`)
         };
       } else if (endMin > ssMin - 30) {
         lightCheck = {
           cls: "warn",
           text: duskHm
             ? tr(`🌅 Rond schemering (zon onder ${sun.sunset}, schemering tot ${duskHm})`, `🌅 Around dusk (sunset ${sun.sunset}, twilight until ${duskHm})`)
             : tr(`🌅 Rond schemering (zon onder ${sun.sunset})`, `🌅 Around dusk (sunset ${sun.sunset})`)
         };
       } else {
         lightCheck = {
           cls: "ok",
           text: duskHm
             ? tr(`☀️ Volledig bij daglicht (zon onder ${sun.sunset}, schemering ${duskHm})`, `☀️ Full daylight (sunset ${sun.sunset}, twilight ${duskHm})`)
             : tr(`☀️ Volledig bij daglicht (zon onder ${sun.sunset})`, `☀️ Full daylight (sunset ${sun.sunset})`)
         };
       }
       const lowSun = computeRideLowSunWarning(loc, startIdx, hours);

       const apparentValues = windowSlots
         .map(s => (typeof s.apparent_c === "number" && Number.isFinite(s.apparent_c)) ? s.apparent_c : ((typeof s.temp_c === "number" && Number.isFinite(s.temp_c)) ? s.temp_c : null))
         .filter(v => v !== null);
       const minApparent = apparentValues.length ? Math.min(...apparentValues) : null;
       const maxApparent = apparentValues.length ? Math.max(...apparentValues) : null;
       const startApparent = apparentValues.length >= 2 ? apparentValues[0] : null;
       const endApparent = apparentValues.length >= 2 ? apparentValues[apparentValues.length - 1] : null;
       const { maxWind } = getRideWeatherExtremes(windowSlots);
       const maxUv = Math.max(...windowSlots.map(s => s.uv_index ?? 0));

       let minBikeChill = null;
       for (const s of windowSlots) {
         const t = s.temp_c;
         const w = s.wind?.speed_kmh || 0;
         if (Number.isFinite(t) && t <= 10 && w >= 12) {
           const v = 20 + w;
           const vPow = Math.pow(v, 0.16);
           const wc = 13.12 + 0.6215 * t - 11.37 * vPow + 0.3965 * t * vPow;
           if (minBikeChill === null || wc < minBikeChill) minBikeChill = wc;
         }
       }
       let severeCheck = null;
       const { hasThunder, hasFreezing: hasFreezingPrecip } = getSevereWeatherFlags(windowSlots);
       if (hasThunder) {
         severeCheck = { cls: "err", text: tr("⛈️ Onweer verwacht — niet veilig om te fietsen", "⛈️ Thunderstorm expected — unsafe to ride") };
       } else if (hasFreezingPrecip) {
         severeCheck = { cls: "err", text: tr("🧊 Aanvriezende regen/ijzel verwacht — gevaarlijk glad", "🧊 Freezing rain/ice expected — hazardous roads") };
       }

       let chillCheck = null;
       if (minBikeChill !== null && minBikeChill <= 4.0) {
         const chillRounded = Math.round(minBikeChill);
         chillCheck = {
           cls: minBikeChill <= -3.0 ? "err" : "warn",
           text: minBikeChill <= -3.0
               ? tr(`🥶 Ijskoude windchill (${chillRounded}°C tegen de wind)`, `🥶 Freezing windchill (${chillRounded}°C into headwind)`)
               : tr(`🥶 Koude windchill (${chillRounded}°C tegen de wind)`, `🥶 Cold windchill (${chillRounded}°C into headwind)`)
         };
       }

       const aqSlots = windowSlots.map(s => s.air_quality).filter(Boolean);
       let rideAq = null;
       let airCheck = null;
       let pollenCheck = null;

       if (aqSlots.length) {
         const maxFinite = (arr) => {
           const vals = arr.filter(Number.isFinite);
           return vals.length ? Math.max(...vals) : null;
         };
         const eaqiSlots = aqSlots.filter(a => Number.isFinite(a.eaqi));
         const worstEaqiSlot = eaqiSlots.length
                             ? eaqiSlots.reduce((w, a) => (a.eaqi > w.eaqi ? a : w), eaqiSlots[0])
                             : aqSlots[0];
         const maxEaqi = Number.isFinite(worstEaqiSlot.eaqi) ? worstEaqiSlot.eaqi : null;
         const maxPm25 = maxFinite(aqSlots.map(a => a.pm2_5));
         const maxPm10 = maxFinite(aqSlots.map(a => a.pm10));
         const maxOzone = maxFinite(aqSlots.map(a => a.ozone));

         const pollenRanks = { unknown: -1, none: 0, low: 1, moderate: 2, high: 3, very_high: 4 };
         let worstPollenAq = aqSlots[0];
         for (const a of aqSlots) {
           const rA = pollenRanks[a.pollen_level] ?? -1;
           const rW = pollenRanks[worstPollenAq.pollen_level] ?? -1;
           if (rA > rW || (rA === rW && (a.pollen_max ?? -1) > (worstPollenAq.pollen_max ?? -1))) {
             worstPollenAq = a;
           }
         }

         const maxPollen = {
           grass: maxFinite(aqSlots.map(a => a.pollen?.grass)),
           birch: maxFinite(aqSlots.map(a => a.pollen?.birch)),
           alder: maxFinite(aqSlots.map(a => a.pollen?.alder)),
           mugwort: maxFinite(aqSlots.map(a => a.pollen?.mugwort)),
           ragweed: maxFinite(aqSlots.map(a => a.pollen?.ragweed))
         };

         rideAq = {
           eaqi: maxEaqi,
           eaqi_label: worstEaqiSlot.eaqi_label,
           eaqi_color: worstEaqiSlot.eaqi_color,
           pm2_5: maxPm25,
           pm10: maxPm10,
           ozone: maxOzone,
           pollen_level: worstPollenAq.pollen_level,
           pollen_label: worstPollenAq.pollen_label,
           pollen_color: worstPollenAq.pollen_color,
           pollen_dominant: worstPollenAq.pollen_dominant,
           pollen_max: worstPollenAq.pollen_max,
           pollen: maxPollen
         };

         if (maxEaqi >= 60) {
           airCheck = {
             cls: maxEaqi >= 80 ? "err" : "warn",
             text: tr(`😷 Slechte luchtkwaliteit (EAQI ${maxEaqi}) — matig intensiteit`, `😷 Poor air quality (EAQI ${maxEaqi}) — ease intensity`)
           };
         }
         if ((pollenRanks[worstPollenAq.pollen_level] ?? -1) >= 3) {
           const dom = worstPollenAq.pollen_dominant ? ` (${trPollenName(worstPollenAq.pollen_dominant)}: ${worstPollenAq.pollen_max}/m³)` : "";
           pollenCheck = {
             cls: worstPollenAq.pollen_level === "very_high" ? "err" : "warn",
             text: tr(`🌿 Hoge pollenbelasting${dom}`, `🌿 High pollen levels${dom}`)
           };
         }
       }

       const modelLabels = {
         knmi: "KNMI",
         arome: "AROME",
         icon: "ICON",
         icon_eu: "ICON-EU",
         ecmwf: "ECMWF",
         gfs: "NOAA GFS",
         gem: "GEM",
         buienradar: "Buienradar"
       };
       const modelSums = {};
       const modelCounts = {};
       let hasRadar = false;
       let radarSum = 0;
       for (const s of rainSlots) {
         const pm = s?.precip_models;
         if (!pm || typeof pm !== "object") continue;
         for (const [k, v] of Object.entries(pm)) {
           if (typeof v !== "number" || !Number.isFinite(v)) continue;
           if (k === "radar") {
             hasRadar = true;
             radarSum += v;
           } else {
             modelSums[k] = (modelSums[k] || 0) + v;
             modelCounts[k] = (modelCounts[k] || 0) + 1;
           }
         }
       }
       const minHoursRequired = Math.max(1, rainSlots.length);
       const modelEntries = Object.entries(modelSums).filter(([k]) => (modelCounts[k] || 0) >= minHoursRequired);
       let confidenceCheck = null;
       if (modelEntries.length >= 2) {
         const modelCount = modelEntries.length;
         const vals = modelEntries.map(([, v]) => v);
         const wetCount = vals.filter(v => isWetRainMm(v)).length;
         const dryCount = modelCount - wetCount;
         const minMm = Math.min(...vals);
         const maxMm = Math.max(...vals);
         const spreadMm = maxMm - minMm;
         const allDry = wetCount === 0;
         const allWet = wetCount === modelCount;
         const radarShowsRain = hasRadar && isWetRainMm(radarSum);
         const detailParts = modelEntries.map(([k, v]) => `${modelLabels[k] || k.toUpperCase()} ${v.toFixed(1)} mm`);
         if (hasRadar) detailParts.push(`${tr("Radar actief", "Radar active")} (${radarSum.toFixed(1)} mm)`);
         const tooltip = `${tr("Neerslagconsensus", "Precipitation consensus")}: ${detailParts.join(" · ")}`;
         if (allDry && radarShowsRain) {
           confidenceCheck = {
             cls: "warn",
             text: tr("⚠️ Radar ziet regen (modellen droog)", "⚠️ Radar detects rain (models dry)"),
             title: tooltip
           };
         } else if ((allDry && spreadMm < 0.2 && !isWetRainMm(rainTotal)) || (allWet && spreadMm <= 1.5)) {
           confidenceCheck = {
             cls: "ok",
             text: allDry
                 ? tr(`🎯 Sterke overeenstemming (alle ${modelCount} weermodellen voorspellen droog weer${hasRadar ? " + radar" : ""})`, `🎯 Strong model agreement (all ${modelCount} weather models predict dry weather${hasRadar ? " + radar" : ""})`)
                 : tr(`🎯 Sterke overeenstemming (alle ${modelCount} weermodellen voorspellen regen)`, `🎯 Strong model agreement (all ${modelCount} weather models predict rain)`),
             title: tooltip
           };
         } else if (((wetCount === 1 || dryCount === 1) && spreadMm <= 2.5) || (allWet && spreadMm <= 3.5)) {
           confidenceCheck = {
             cls: "warn",
             text: wetCount === 1
                 ? tr(`🎯 Matige overeenstemming (1 weermodel ziet regen en ${dryCount} niet)`, `🎯 Moderate model agreement (1 weather model sees rain and ${dryCount} don't)`)
                 : allWet
                 ? tr(`🎯 Matige overeenstemming (alle ${modelCount} weermodellen zien regen, hoeveelheid onzeker)`, `🎯 Moderate model agreement (all ${modelCount} weather models see rain, amount uncertain)`)
                 : tr(`🎯 Matige overeenstemming (${wetCount} weermodellen zien regen en ${dryCount} niet)`, `🎯 Moderate model agreement (${wetCount} weather models see rain and ${dryCount} don't)`),
             title: tooltip
           };
         } else {
           confidenceCheck = {
             cls: "err",
             text: tr("⚠️ Zwakke overeenstemming (weermodellen zijn het oneens)", "⚠️ Weak model agreement (weather models disagree)"),
             title: tooltip
           };
         }
       }

       return { rainTotal, rainComplete, rainCheck, lightCheck, twilight, lowSun, severeCheck, chillCheck, airCheck, pollenCheck, confidenceCheck, rideAq, minApparent, maxApparent, startApparent, endApparent, maxWind, maxUv, endHm };
     }

     function uvLabel(uv) {
       if (uv < 3) return tr("Laag", "Low");
       if (uv < 6) return tr("Matig", "Moderate");
       if (uv < 8) return tr("Hoog", "High");
       return tr("Zeer hoog", "Very high");
     }

     function uvColor(uv) {
       const light = typeof isLightTheme === "function" && isLightTheme();
       if (uv < 3) return light ? "#166534" : "#4ade80";
       if (uv < 6) return light ? "#854d0e" : "#facc15";
       if (uv < 8) return light ? "#9a3412" : "#fb923c";
       return light ? "#991b1b" : "#f87171";
     }

     function pm25Label(val) {
       if (!Number.isFinite(val)) return "—";
       if (val < 10) return tr("Laag", "Low");
       if (val < 20) return tr("Matig", "Moderate");
       if (val < 25) return tr("Verhoogd", "Elevated");
       if (val < 50) return tr("Hoog", "High");
       return tr("Zeer hoog", "Very high");
     }

     function pm10Label(val) {
       if (!Number.isFinite(val)) return "—";
       if (val < 20) return tr("Laag", "Low");
       if (val < 40) return tr("Matig", "Moderate");
       if (val < 50) return tr("Verhoogd", "Elevated");
       if (val < 100) return tr("Hoog", "High");
       return tr("Zeer hoog", "Very high");
     }

     function ozoneLabel(val) {
       if (!Number.isFinite(val)) return "—";
       if (val < 50) return tr("Laag", "Low");
       if (val < 100) return tr("Matig", "Moderate");
       if (val < 130) return tr("Verhoogd", "Elevated");
       if (val < 240) return tr("Hoog", "High");
       return tr("Zeer hoog", "Very high");
     }

     function aqLevelColor(val, lowMax, modMax, elevMax) {
       const light = typeof isLightTheme === "function" && isLightTheme();
       if (!Number.isFinite(val)) return light ? "#475569" : "#52525b";
       if (val < lowMax) return light ? "#166534" : "#4ade80";
       if (val < modMax) return light ? "#854d0e" : "#facc15";
       if (val < elevMax) return light ? "#9a3412" : "#fb923c";
       return light ? "#991b1b" : "#f87171";
     }

     function pollenLevelColor(val) {
       const light = typeof isLightTheme === "function" && isLightTheme();
       if (!Number.isFinite(val) || val <= 0) return light ? "#475569" : "#52525b";
       if (val < 20) return light ? "#166534" : "#4ade80";
       if (val < 80) return light ? "#854d0e" : "#facc15";
       if (val < 200) return light ? "#9a3412" : "#fb923c";
       return light ? "#991b1b" : "#f87171";
     }

     function isWindowDark(loc, startIdx, hours) {
       const startSlot = loc.slots[startIdx];
       if (!startSlot) return null;
       const dateStr = startSlot.time.slice(0, 10);
       const startMin = hmToMinutes(startSlot.time.slice(11, 16));
       if (startMin === null) return null;
       const endMin = startMin + hours * 60;
       const sun = (loc.daily_sun && loc.daily_sun[dateStr]) || { sunrise: loc.sunrise, sunset: loc.sunset };
       const srMin = hmToMinutes(sun.sunrise);
       const ssMin = hmToMinutes(sun.sunset);
       if (srMin === null || ssMin === null) return null;
       return startMin < srMin || endMin > ssMin;
     }

     function mudColor(score) {
       const light = typeof isLightTheme === "function" && isLightTheme();
       if (score < 20) return light ? "#166534" : "#4ade80";
       if (score < 40) return light ? "#3f6212" : "#a3e635";
       if (score < 60) return light ? "#854d0e" : "#facc15";
       if (score < 80) return light ? "#9a3412" : "#fb923c";
       return light ? "#991b1b" : "#f87171";
     }

     function computeMudTrend(loc, currentMudScore) {
       const fc = Array.isArray(loc.daily_forecast) ? loc.daily_forecast.slice(0, 6) : [];
       const nowBr = brusselsNow();
       const todayStr = nowBr.dateStr;
       const tomorrowStr = addDaysStr(todayStr, 1);

       let tonightRain = 0;
       for (const s of (loc.slots || [])) {
         const ts = s.time || "";
         const hh = Number(ts.slice(11, 13));
         if (!Number.isFinite(hh)) continue;
         if ((ts.startsWith(todayStr) && hh >= 18) || (ts.startsWith(tomorrowStr) && hh <= 6)) {
           tonightRain += (s.precip_mm || 0);
         }
       }
       tonightRain = Math.round(tonightRain * 10) / 10;

       const dayNames = getDayNames();
       const days = fc.map((d) => {
         const dt = new Date(d.date + "T12:00:00");
         const shortDay = dayNames[dt.getDay()].toUpperCase();
         const lbl = d.date === todayStr ? tr("Vandaag", "Today")
                   : d.date === tomorrowStr ? tr("Morgen", "Tomorrow")
                   : shortDay;
         return { date: d.date, label: lbl, shortDay, score: Math.round(d.mud_score ?? 0) };
       });

       const diff = days.length >= 2 ? (days[1].score - days[0].score) : 0;
       let trendIcon = "➡️";
       let trendText = tr("Blijft stabiel tot morgen", "Steady until tomorrow");
       if (diff <= -10) {
         trendIcon = "📉";
         trendText = tr(`Droogt op (morgen ${diff} ptn)`, `Drying out (tomorrow ${diff} pts)`);
       } else if (diff >= 10) {
         trendIcon = "📈";
         trendText = tr(`Wordt natter (morgen +${diff} ptn)`, `Getting wetter (tomorrow +${diff} pts)`);
       }

       const firstGood = days.find((d, i) => i > 0 && d.score <= 40);
       const advice = (days.length >= 2 && days[0].score >= 55 && days[1].score <= days[0].score - 12)
                    ? tr(`Wacht bij voorkeur tot morgen voor je offroadrit (${days[0].score} → ${days[1].score}).`,
                         `Consider waiting until tomorrow for offroad (${days[0].score} → ${days[1].score}).`)
                    : (days.length >= 1 && days[0].score >= 55 && firstGood)
                    ? tr(`Bospaden weer goed berijdbaar vanaf ${firstGood.label} (~${firstGood.score}/100).`,
                         `Forest trails ridable again from ${firstGood.label} (~${firstGood.score}/100).`)
                    : "";

       const baseFac = loc.soil_type === "zandgrond" ? 0.80 : loc.soil_type === "leem" ? 1.12 : 1.00;
       const baseMud = (currentMudScore || 0) / baseFac;
       const scale = (f) => Math.max(0, Math.min(100, Math.round(baseMud * f)));
       const surfaces = [
         { label: tr("Gravel", "Gravel"), score: scale(0.55) },
         { label: tr("Zand", "Sand"), score: scale(0.80) },
         { label: tr("Zandleem", "Sandy loam"), score: scale(1.00) },
         { label: tr("Leem/bos", "Loam/woods"), score: scale(1.12) }
       ];

       return { days, diff, trendIcon, trendText, tonightRain, advice, surfaces };
     }

     function computeOffroadScoreDetails(loc, startIdx, hours) {
       const kmhU = isEn() ? "km/h" : "km/u";
       const inputs = getRideScoreInputs(loc, startIdx, hours);
       if (!inputs) {
         return { score: null, rows: [[tr("Onvoldoende voorspellingsdekking", "Insufficient forecast coverage"), "—"]], incomplete: true };
       }
       const { windowSlots, rain, extremes, commonPen, severeCap } = inputs;
       const rows = [[tr("Basisscore", "Base score"), "100"]];

       const mudScore = Math.max(...windowSlots.map(s => s.mud?.score ?? 0));
       const frozenWet = windowSlots.some(s => Boolean(s.mud?.frozen) && (s.mud?.score ?? 0) >= 35);
       const rainTotal = rain.total;
       const maxWind = extremes.maxWind;

       let score = 100;
       const mudPen = Math.round(mudScore * 0.62);
       score -= mudPen;
       if (mudPen > 0) rows.push([
         `${tr("Modder-index", "Mud index")} (${mudScore}/100)`,
         `−${mudPen}`,
         `${mudScore} × 0.62 = ${(mudScore * 0.62).toFixed(1)} → −${mudPen}`
       ]);
       const mudExtra = mudScore >= 75 ? 12 : mudScore >= 60 ? 8 : mudScore >= 45 ? 4 : 0;
       score -= mudExtra;
       if (mudExtra > 0) {
         const thr = mudScore >= 75 ? "≥75" : mudScore >= 60 ? "≥60" : "≥45";
         rows.push([
           tr("Extra drempelaftrek zware modder", "Heavy mud threshold penalty"),
           `−${mudExtra}`,
           tr(`modder ${thr} → −${mudExtra} (≥45: −4 · ≥60: −8 · ≥75: −12)`, `mud ${thr} → −${mudExtra} (≥45: −4 · ≥60: −8 · ≥75: −12)`)
         ]);
       }
       if (frozenWet) {
         score -= 18;
         rows.push([
           tr("Bevroren natte sporen", "Frozen wet ruts"),
           "−18",
           tr("temperatuur ≤0.5°C met modder ≥35", "temperature ≤0.5°C with mud ≥35")
         ]);
       }
       const rainPen = computeRideRainPenalty(rainTotal, "offroad");
       score -= rainPen.penalty;
       if (rainPen.penalty > 0) rows.push([
         `${tr("Regen tijdens rit", "Rain during ride")} (${formatRainMm(rainTotal)})`,
         `−${rainPen.penalty}`,
         `${Number(rainTotal.toFixed(2))} × ${rainPen.factor} = ${rainPen.raw.toFixed(1)} → −${rainPen.penalty} (max −${rainPen.maxPenalty})`
       ]);
       const offroadCap = getOffroadScoreCap(mudScore, rain.isWet);
       if (offroadCap && score > offroadCap.limit) {
         score = offroadCap.limit;
         if (offroadCap.reason === "mud40") {
           rows.push([
             tr("Plafond vochtig/plassen (modder ≥40)", "Wet/puddles cap (mud ≥40)"),
             "max 59",
             tr("Vochtig/plassen of regen kan nooit 'Goed' zijn", "Wet/puddles or active rain cannot rate 'Good'")
           ]);
         } else if (offroadCap.reason === "rain") {
           rows.push([
             tr("Plafond regen tijdens rit (≥0,2 mm)", "Active ride rain cap (≥0.2 mm)"),
             "max 59",
             tr("Vochtig/plassen of regen kan nooit 'Goed' zijn", "Wet/puddles or active rain cannot rate 'Good'")
           ]);
         } else if (offroadCap.reason === "mud20") {
           rows.push([
             tr("Plafond licht vochtige ondergrond (modder ≥20)", "Slightly damp trail cap (mud ≥20)"),
             "max 79",
             tr("Enkel volledig droge paden (<20) scoren 'Zeer goed'", "Only fully dry trails (<20) rate 'Very good'")
           ]);
         } else if (offroadCap.reason === "mud10") {
           rows.push([
             tr("Plafond niet langdurig kurkdroog (modder ≥10)", "Not prolonged bone-dry cap (mud ≥10)"),
             "max 89",
             tr("Enkel langdurig 100% droge paden (<10) scoren 'Uitstekend'", "Only prolonged 100% dry trails (<10) rate 'Excellent'")
           ]);
         }
       }
       const windPen = computeRideWindPenalty(maxWind, "offroad");
       score -= windPen.penalty;
       if (windPen.penalty > 0) rows.push([
         `${tr("Wind", "Wind")} (${Math.round(maxWind)} ${kmhU})`,
         `−${windPen.penalty}`,
         `(${Number(maxWind.toFixed(2))} − ${windPen.threshold}) × ${windPen.factor} = ${windPen.raw.toFixed(1)} → −${windPen.penalty} (max −${windPen.maxPenalty})`
       ]);
       const gustPen = computeRideGustPenalty(extremes.maxGust, "offroad");
       if (gustPen.active) { score -= gustPen.penalty; rows.push([tr("Sterke windstoten (≥45 km/u)", "Strong gusts (≥45 km/h)"), `−${gustPen.penalty}`]); }
       if (commonPen.cold > 0) { score -= commonPen.cold; rows.push([`${tr("Koude", "Cold")} (${extremes.minTemp.toFixed(1)}°C)`, `−${commonPen.cold}`, tr("onder 2°C → −10", "below 2°C → −10")]); }
       if (commonPen.darkness > 0) { score -= commonPen.darkness; rows.push([tr("Deels in het donker", "Partly after dark"), `−${commonPen.darkness}`, tr("vóór zonsopgang of na zonsondergang", "before sunrise or after sunset")]); }
       if (commonPen.missingTemp > 0) { score -= commonPen.missingTemp; rows.push([tr("Ontbrekende temperatuurdata", "Missing temperature data"), `−${commonPen.missingTemp}`]); }
       if (commonPen.missingPrecip > 0) { score -= commonPen.missingPrecip; rows.push([tr("Ontbrekende neerslagdata", "Missing precipitation data"), `−${commonPen.missingPrecip}`]); }
       if (severeCap && score > severeCap.limit) {
         score = severeCap.limit;
         rows.push(
           severeCap.reason === "thunder"
             ? [tr("Onweer: maximumscore 25", "Thunderstorm: max score 25"), "max 25"]
             : [tr("Aanvriezende regen/ijzel: maximumscore 35", "Freezing rain/ice: max score 35"), "max 35"]
         );
       }
       return { score: Math.max(0, Math.min(100, score)), rows };
     }

     function applySevereWeatherCap(loc, startIdx, hours, score) {
       if (score === null || score === undefined) return score;
       const slots = Array.isArray(loc?.slots) ? loc.slots : [];
       const endIdx = Math.min(slots.length, startIdx + hours);
       const cap = getSevereWeatherCap(slots.slice(startIdx, endIdx));
       return cap ? Math.min(score, cap.limit) : score;
     }

     function computeOffroadRideScore(loc, startIdx, hours) {
       if (!hasContiguousWindow(loc.slots, startIdx, hours)) return null;
       // Gebruik bij voorkeur de gezaghebbende backend-score (1–8u) uit ride_check.scm
       const backendScores = loc.slots?.[startIdx]?.offroad_scores;
       if (Array.isArray(backendScores) && hours >= 1 && hours <= backendScores.length && Number.isFinite(backendScores[hours - 1])) {
         return applySevereWeatherCap(loc, startIdx, hours, backendScores[hours - 1]);
       }
       return applySevereWeatherCap(loc, startIdx, hours, computeOffroadScoreDetails(loc, startIdx, hours).score);
     }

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

     // Presentatielaag voor wegdekstatus: labels, kleuren, uitlegteksten en detail-trigger op basis van `reason`.
     function buildAsphaltPresentation({
       level, roadPenalty, reason,
       pNow, r3, r6, r12, r24, effR3, effR6,
       temp, hum, solar, wind, vis, wmo,
       heavyDrizzle
     }) {
       const fogSuffix = vis < 500
                             ? tr(" 🌫️ Dichte mist (<500 m) — zet je fietslichten aan!", " 🌫️ Dense fog (<500 m) — turn on your bike lights!")
                             : vis < 1000
                                   ? tr(" 🌫️ Mistig (<1 km) — verlichting aangeraden.", " 🌫️ Foggy (<1 km) — lights recommended.")
                                   : "";
       const fmtRain = (v) => roundRainMm(v).toFixed(1);
       const fmtBelow = (val, limit) => {
         const r = Math.round(val);
         if (r < limit) return String(r);
         const d1 = Number(val.toFixed(1));
         if (d1 < limit) return d1.toFixed(1);
         return String(Math.floor(val * 10) / 10);
       };
       const tRnd = Math.round(temp);
       const hRnd = Math.round(hum);
       if (level === "icy") {
         const icyCause = reason === "icyPrecip"
                        ? tr(`${fmtRain(pNow)} mm/u neerslag`, `${fmtRain(pNow)} mm/h precip`)
                        : reason === "icyEffR3"
                        ? tr(`${fmtRain(r3)} mm regen in 3u`, `${fmtRain(r3)} mm rain in 3h`)
                        : reason === "icyEffR6"
                        ? tr(`${fmtRain(r6)} mm regen in 6u`, `${fmtRain(r6)} mm rain in 6h`)
                        : reason === "icyDrizzle"
                        ? (heavyDrizzle ? tr("motregen", "drizzle") : tr("lichte motregen", "light drizzle"))
                        : tr(`${hRnd}% luchtvochtigheid`, `${hRnd}% humidity`);
         return {
           label: tr("Glad / ijzelkans", "Icy / slippery"),
           color: (typeof isLightTheme === "function" && isLightTheme()) ? "#0369a1" : "#38bdf8",
           note: tr(
             `IJzelkans bij ${tRnd}°C (${icyCause}) — let op bruggen, bochten en schaduwstroken.`,
             `Ice risk at ${tRnd}°C (${icyCause}) — watch out on bridges, corners and shaded roads.`
           ) + fogSuffix,
           trigger: `T ${temp.toFixed(1)}°C ≤ 1.0°C (${icyCause})`
         };
       }
       if (level === "puddles") {
         const pudNote = reason === "puddlesPrecip"
                       ? tr(
                         `Actieve regen (${fmtRain(pNow)} mm/u) met plassen en opspattend water op het wegdek.`,
                         `Active rain (${fmtRain(pNow)} mm/h) with puddles and road spray.`
                       )
                       : tr(
                         `Nat wegdek met plassen na ${reason === "puddlesEffR3" ? `${fmtRain(r3)} mm in 3u` : `${fmtRain(r6)} mm in 6u`} (droogt traag bij ${tRnd}°C en ${hRnd}% luchtvochtigheid).`,
                         `Wet road with puddles after ${reason === "puddlesEffR3" ? `${fmtRain(r3)} mm in 3h` : `${fmtRain(r6)} mm in 6h`} (slow drying at ${tRnd}°C and ${hRnd}% RH).`
                       );
         const pudTrigger = reason === "puddlesPrecip" ? `P ${pNow.toFixed(2)} ≥ 0.5 ${tr("mm/u", "mm/h")}`
           : reason === "puddlesEffR3" ? `effR3 ${effR3.toFixed(2)} ≥ 1.5 mm`
           : `effR6 ${effR6.toFixed(2)} ≥ 3.0 mm`;
         return {
           label: tr("Nat / plassen", "Wet / puddles"),
           color: "#f87171",
           note: pudNote + fogSuffix,
           trigger: pudTrigger
         };
       }
       if (level === "wet") {
         const wetNote = reason === "wetPrecip"
                       ? tr(
                         `Nat wegdek door actieve regen (${fmtRain(pNow)} mm/u); spatbordje aangeraden.`,
                         `Wet road from active rain (${fmtRain(pNow)} mm/h); mudguard recommended.`
                       )
                       : (reason === "wetEffR3" || reason === "wetEffR6")
                       ? tr(
                         `Nat wegdek na ${reason === "wetEffR3" ? `${fmtRain(r3)} mm in 3u` : `${fmtRain(r6)} mm in 6u`} bij ${tRnd}°C en ${hRnd}% luchtvochtigheid; spatbordje is aangenaam.`,
                         `Wet road after ${reason === "wetEffR3" ? `${fmtRain(r3)} mm in 3h` : `${fmtRain(r6)} mm in 6h`} at ${tRnd}°C and ${hRnd}% RH; mudguard is nice to have.`
                       )
                       : reason === "wetDrizzle"
                       ? tr(
                         `Nat wegdek door motregen bij ${hRnd}% luchtvochtigheid en ${tRnd}°C; spatbordje is aangenaam.`,
                         `Wet road from drizzle at ${hRnd}% humidity and ${tRnd}°C; mudguard is nice to have.`
                       )
                       : reason === "wetSaturated"
                       ? tr(
                         `Nat wegdek na ${r6 >= 0.4 ? `${fmtRain(r6)} mm in 6u` : `${fmtRain(r12)} mm in 12u`} bij ${hRnd}% luchtvochtigheid en ${tRnd}°C (verzadigde lucht, droogt niet op).`,
                         `Wet road after ${r6 >= 0.4 ? `${fmtRain(r6)} mm in 6h` : `${fmtRain(r12)} mm in 12h`} at ${hRnd}% RH and ${tRnd}°C (saturated air, not drying).`
                       )
                       : tr(
                         `Nog nat wegdek na ${fmtRain(r24)} mm in 24u bij ${tRnd}°C en ${hRnd}% luchtvochtigheid (droogt traag).`,
                         `Still wet after ${fmtRain(r24)} mm in 24h at ${tRnd}°C and ${hRnd}% RH (slow drying).`
                       );
         const wetTrigger = reason === "wetPrecip" ? `P ${pNow.toFixed(2)} ≥ 0.1 mm`
           : reason === "wetEffR3" ? `effR3 ${effR3.toFixed(2)} ≥ 0.3 mm`
           : reason === "wetEffR6" ? `effR6 ${effR6.toFixed(2)} ≥ 1.0 mm`
           : reason === "wetDrizzle" ? `WMO ${wmo} (${tr("motregen", "drizzle")}) + ${hRnd}% ≥ 85%`
           : reason === "wetSaturated" ? `${hRnd}% ≥ 93%, ${temp.toFixed(1)}°C < 10°C, r6=${fmtRain(r6)}/r12=${fmtRain(r12)}`
           : `r24 ${fmtRain(r24)} mm + ${temp.toFixed(1)}°C + ${hRnd}%`;
         return {
           label: tr("Nat", "Wet"),
           color: "#fb923c",
           note: wetNote + fogSuffix,
           trigger: wetTrigger
         };
       }
       if (level === "damp" && roadPenalty === 14) {
         const use12hSpan = reason === "damp14Rain12" || (reason === "damp14Saturated" && r6 < 0.2 && r12 >= 0.6);
         const use24hSpan = reason === "damp14Saturated" && r6 < 0.2 && r12 < 0.6;
         const rainSpanNl = use12hSpan ? `${fmtRain(r12)} mm in 12u` : use24hSpan ? `${fmtRain(r24)} mm in 24u` : `${fmtRain(r6)} mm in 6u`;
         const rainSpanEn = use12hSpan ? `${fmtRain(r12)} mm in 12h` : use24hSpan ? `${fmtRain(r24)} mm in 24h` : `${fmtRain(r6)} mm in 6h`;
         const dampHeavyNote = (reason === "damp14HeavyDrizzle" || reason === "damp14LightDrizzle")
                             ? tr(
                               `Overal licht vochtig door motregen bij ${hRnd}% luchtvochtigheid en ${tRnd}°C; droogt traag op.`,
                               `Evenly damp from drizzle at ${hRnd}% RH and ${tRnd}°C; drying slowly.`
                             )
                             : tr(
                               `Overal licht vochtig na ${rainSpanNl} bij ${hRnd}% luchtvochtigheid en ${tRnd}°C; droogt traag op.`,
                               `Evenly damp after ${rainSpanEn} at ${hRnd}% RH and ${tRnd}°C; drying slowly.`
                             );
         const damp14Trigger = reason === "damp14EffR6" ? `effR6 ${effR6.toFixed(2)} ≥ 0.35 mm`
           : reason === "damp14HeavyDrizzle" ? `WMO ${wmo} (${tr("motregen", "drizzle")})`
           : reason === "damp14LightDrizzle" ? `WMO 51 + ${hRnd}% ≥ 88%`
           : reason === "damp14Rain6" ? `r6 ${fmtRain(r6)} ≥ 0.4, ${hRnd}% ≥ 82%, ${temp.toFixed(1)}°C < 12°C`
           : reason === "damp14Rain12" ? `r12 ${fmtRain(r12)} ≥ 0.8, ${temp.toFixed(1)}°C < 10°C, ${hRnd}% ≥ 85%`
           : `${hRnd}% ≥ 93%, ${tr("zon", "sun")} ${fmtBelow(solar, 100)} < 100 W/m², r6/12/24`;
         return {
           label: tr("Licht vochtig", "Damp"),
           color: (typeof isLightTheme === "function" && isLightTheme()) ? "#854d0e" : "#facc15",
           note: dampHeavyNote + fogSuffix,
           trigger: damp14Trigger
         };
       }
       if (level === "damp") {
         const lowSun = solar < 80;
         const calmWind = wind < 12;
         let dampNote;
         if (reason === "damp10Precip") {
           dampNote = tr(
             `Licht vochtig door heel lichte neerslag/motregen (${fmtRain(pNow)} mm/u).`,
             `Slightly damp from very light precipitation/drizzle (${fmtRain(pNow)} mm/h).`
           );
         } else if (reason === "damp10Drizzle") {
           dampNote = tr(
             "Licht vochtig door lichte motregen, vooral op schaduwstroken en onder bomen.",
             "Slightly damp from light drizzle, especially in shaded areas and under trees."
           );
         } else if (reason === "damp10EffR3" || reason === "damp10EffR6") {
           dampNote = tr(
             "Licht vochtig tot droog na recente buien, met natte plekken in schaduw en onder bomen.",
             "Slightly damp to dry after recent showers, with wet patches in shaded areas and under trees."
           );
         } else if (lowSun && calmWind) {
           dampNote = tr(
             `Licht vochtig tot droog: bij ${hRnd}% luchtvochtigheid, ${tRnd}°C, weinig zon en zwakke wind verdampt restvocht/dauw traag (vooral in schaduw en onder bomen).`,
             `Slightly damp to dry: at ${hRnd}% humidity, ${tRnd}°C, low sun and light wind, residual moisture/dew evaporates slowly (especially in shade and under trees).`
           );
         } else {
           dampNote = tr(
             `Licht vochtig tot droog: bij ${hRnd}% luchtvochtigheid en ${tRnd}°C droogt restvocht van het laatste etmaal traag op in schaduw en onder bomen.`,
             `Slightly damp to dry: at ${hRnd}% humidity and ${tRnd}°C, residual moisture from the past 24h dries slowly in shade and under trees.`
           );
         }
         const damp10Trigger = reason === "damp10Precip" ? `P ${pNow.toFixed(2)} ≥ 0.05 mm`
           : reason === "damp10EffR3" ? `effR3 ${effR3.toFixed(2)} ≥ 0.1 mm`
           : reason === "damp10EffR6" ? `effR6 ${effR6.toFixed(2)} ≥ 0.2 mm`
           : reason === "damp10Drizzle" ? `WMO 51 (${tr("lichte motregen", "light drizzle")})`
           : reason === "damp10Rain12" ? `r12 ${fmtRain(r12)} ≥ 0.4, ${temp.toFixed(1)}°C < 12°C, ${hRnd}% ≥ 78%`
           : reason === "damp10Saturated" ? `${hRnd}% ≥ 95%, ${tr("zon", "sun")} ${fmtBelow(solar, 80)} < 80 W/m², r12=${fmtRain(r12)}/r24=${fmtRain(r24)}`
           : reason === "damp10Dew" ? `${hRnd}% ≥ 97%, ${tr("zon", "sun")} ${fmtBelow(solar, 80)} < 80 W/m², ${tr("wind", "wind")} ${fmtBelow(wind, 12)} < 12 ${tr("km/u", "km/h")}`
           : `r24 ${fmtRain(r24)} mm (${temp.toFixed(1)}°C, ${hRnd}%)`;
         return {
           label: tr("Licht vochtig", "Slightly damp"),
           color: (typeof isLightTheme === "function" && isLightTheme()) ? "#854d0e" : "#facc15",
           note: dampNote + fogSuffix,
           trigger: damp10Trigger
         };
       }
       if (level === "unknown") {
         return {
           label: tr("Onbekend", "Unknown"),
           color: "#94a3b8",
           note: tr("Onvoldoende neerslaggegevens voor een betrouwbaar wegdekadvies.", "Insufficient precipitation data for a reliable road-surface estimate.") + fogSuffix,
           trigger: tr("Geen neerslaggegevens", "No precipitation data")
         };
       }
       return {
         label: vis < 500 ? tr("Droog (mist)", "Dry (fog)") : tr("Droog", "Dry"),
         color: vis < 500
           ? ((typeof isLightTheme === "function" && isLightTheme()) ? "#854d0e" : "#facc15")
           : ((typeof isLightTheme === "function" && isLightTheme()) ? "#166534" : "#4ade80"),
         note: (r6 > 0
                   ? tr(
                     `Droog en snel asfalt (${fmtRain(r6)} mm in 6u opgedroogd bij ${tRnd}°C en ${hRnd}% luchtvochtigheid).`,
                     `Dry and fast asphalt (${fmtRain(r6)} mm in 6h dried at ${tRnd}°C and ${hRnd}% RH).`
                   )
                   : tr(
                     `Droog en snel asfalt (geen recente regen, ${tRnd}°C en ${hRnd}% luchtvochtigheid).`,
                     `Dry and fast asphalt (no recent rain, ${tRnd}°C and ${hRnd}% RH).`
         )) + fogSuffix,
         trigger: tr("Geen nat-wegdekregel getriggerd", "No wet-road rule triggered")
       };
     }

     function computeAsphaltStatus(slot) {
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

       // 5. Presentatieteksten, label, kleur en trigger opbouwen
       const { label, color, note, trigger } = buildAsphaltPresentation({
         level, roadPenalty, reason,
         pNow, r3, r6, r12, r24, effR3, effR6,
         temp, hum, solar, wind, vis, wmo,
         heavyDrizzle
       });

       // 6. Resultaat samenstellen
       return {
         level,
         penalty: roadPenalty + fogPenalty,
         wetness,
         label,
         color,
         note,
         breakdown: {
           pNow, r3, r6, r12, r24, temp, hum, solar, wind, vis, wmo,
           solarTerm, windTerm, tempFactor, humFactor, dryRate, effR3, effR6,
           fogPenalty, roadPenalty, reason, trigger
         }
       };
     }

     function getRideAsphaltSummary(loc, startIdx, hours) {
       const slots = Array.isArray(loc?.slots) ? loc.slots : [];
       const endIdx = Math.min(slots.length, startIdx + hours);
       const windowSlots = slots.slice(startIdx, endIdx);
       if (!windowSlots.length) {
         const st = computeAsphaltStatus(slots[startIdx]);
         const roadPen = st?.breakdown?.roadPenalty ?? 0;
         return {
           worstStatus: st,
           worstPenalty: st?.penalty ?? 0,
           anyDampRoad: roadPen >= 10,
           anyWetRoad: roadPen >= 32,
         };
       }
       let worstStatus = null;
       let anyDampRoad = false;
       let anyWetRoad = false;
       for (const s of windowSlots) {
         const st = computeAsphaltStatus(s);
         const roadPen = st?.breakdown?.roadPenalty ?? 0;
         if (roadPen >= 10) anyDampRoad = true;
         if (roadPen >= 32) anyWetRoad = true;
         if (!worstStatus || st.penalty > worstStatus.penalty) {
           worstStatus = st;
         }
       }
       return {
         worstStatus,
         worstPenalty: worstStatus.penalty,
         anyDampRoad,
         anyWetRoad,
       };
     }

     function computeWorstAsphaltStatus(loc, startIdx, hours) {
       return getRideAsphaltSummary(loc, startIdx, hours).worstStatus;
     }

     function computeModelUncertaintyPenalty(loc, startIdx, hours, rainTotal) {
       const slots = Array.isArray(loc?.slots) ? loc.slots : [];
       const checkStart = Math.max(0, startIdx);
       const endIdx = startIdx + hours;
       const includeTail = endIdx < slots.length && endIdx > checkStart && isNextHourlySlot(slots[endIdx - 1], slots[endIdx]);
       const checkEnd = Math.min(slots.length - 1, includeTail ? endIdx : endIdx - 1);
       let maxWetModels = 0;
       for (let i = checkStart; i <= checkEnd; i++) {
         const pm = slots[i]?.precip_models;
         if (!pm || typeof pm !== "object") continue;
         let cnt = 0;
         for (const [k, v] of Object.entries(pm)) {
           if (k !== "radar" && typeof v === "number" && v >= 0.2) cnt++;
         }
         if (cnt > maxWetModels) maxWetModels = cnt;
       }
       const rawPen = maxWetModels >= 2 ? 14 : maxWetModels === 1 ? 8 : 0;
       return Math.max(0, rawPen - Math.round(rainTotal * 14));
     }

     function getDayPrecipSum(loc, dateStr) {
       if (!dateStr) return 0;
       const df = (loc.daily_forecast || []).find(d => d.date === dateStr);
       if (df && typeof df.precip_sum_mm === "number") return df.precip_sum_mm;
       return (loc.slots || []).reduce((acc, s) => (
         typeof s.time === "string" && s.time.startsWith(dateStr) ? acc + (s.precip_mm || 0) : acc
       ), 0);
     }

     function computeOnroadScoreDetails(loc, startIdx, hours) {
       const kmhU = isEn() ? "km/h" : "km/u";
       const inputs = getRideScoreInputs(loc, startIdx, hours);
       if (!inputs) {
         return { score: null, rows: [[tr("Onvoldoende voorspellingsdekking", "Insufficient forecast coverage"), "—"]], incomplete: true };
       }
       const { windowSlots, rain, extremes, commonPen, severeCap } = inputs;
       const rows = [[tr("Basisscore", "Base score"), "100"]];

       const asphaltSummary = getRideAsphaltSummary(loc, startIdx, hours);
       const worstRoad = asphaltSummary.worstStatus;
       const rainTotal = rain.total;
       const maxWind = extremes.maxWind;
       const anyClammy = windowSlots.some(s => (typeof s.humidity_pct === "number" ? s.humidity_pct : 70) >= 93 && (typeof s.temp_c === "number" ? s.temp_c : 10) < 10);
       const anyHumid = windowSlots.some(s => (typeof s.humidity_pct === "number" ? s.humidity_pct : 70) >= 93);

       let score = 100;
       score -= worstRoad.penalty;
       if (worstRoad.penalty > 0) {
         const metarObs = loc?.metar_obs;
         const metarCur = metarObs?.applied_current ?? metarObs?.applied;
         const metarTag = metarObs?.icao && metarCur && metarObs.wx_string && startIdx <= 2
           ? ` · METAR ${metarObs.icao} (${metarObs.wx_string}${metarObs.wet_hours_3h >= 2 ? `, ${metarObs.wet_hours_3h}${isEn() ? "h" : "u"}` : ""})`
           : "";
         rows.push([
           `${tr("Wegdek / mist", "Road surface / fog")} (${worstRoad.label})`,
           `−${worstRoad.penalty}`,
           tr("Droog 0 · Licht vochtig −10/−14 · Nat −32 · Plassen −40 · IJzel −55 (+mist −6/−12)", "Dry 0 · Damp −10/−14 · Wet −32 · Puddles −40 · Icy −55 (+fog −6/−12)") + metarTag
         ]);
       }
       const rainPen = computeRideRainPenalty(rainTotal, "onroad");
       score -= rainPen.penalty;
       if (rainPen.penalty > 0) rows.push([
         `${tr("Regen tijdens rit", "Rain during ride")} (${formatRainMm(rainTotal)})`,
         `−${rainPen.penalty}`,
         `${Number(rainTotal.toFixed(2))} × ${rainPen.factor} = ${rainPen.raw.toFixed(1)} → −${rainPen.penalty} (max −${rainPen.maxPenalty})`
       ]);
       const uncPen = computeModelUncertaintyPenalty(loc, startIdx, hours, rainTotal);
       score -= uncPen;
       if (uncPen > 0) rows.push([
         tr("Model-onzekerheid (regen in ander model)", "Model uncertainty (rain in another model)"),
         `−${uncPen}`,
         tr("1 nat model: −8 · ≥2 natte modellen: −14 (afgebouwd bij reeds meegewogen regen)", "1 wet model: −8 · ≥2 wet models: −14 (tapered if rain already counted)")
       ]);
       const windPen = computeRideWindPenalty(maxWind, "onroad");
       score -= windPen.penalty;
       if (windPen.penalty > 0) rows.push([
         `${tr("Wind", "Wind")} (${Math.round(maxWind)} ${kmhU})`,
         `−${windPen.penalty}`,
         `(${Number(maxWind.toFixed(2))} − ${windPen.threshold}) × ${windPen.factor} = ${windPen.raw.toFixed(1)} → −${windPen.penalty} (max −${windPen.maxPenalty})`
       ]);
       const gustPen = computeRideGustPenalty(extremes.maxGust, "onroad");
       if (gustPen.active) { score -= gustPen.penalty; rows.push([tr("Sterke windstoten (≥45 km/u)", "Strong gusts (≥45 km/h)"), `−${gustPen.penalty}`]); }
       if (commonPen.cold > 0) { score -= commonPen.cold; rows.push([`${tr("Koude", "Cold")} (${extremes.minTemp.toFixed(1)}°C)`, `−${commonPen.cold}`, tr("onder 2°C → −10", "below 2°C → −10")]); }
       if (anyClammy) { score -= 5; rows.push([tr("Klamme koude lucht (≥93% RV, <10°C)", "Clammy cold air (≥93% RH, <10°C)"), "−5"]); }
       else if (anyHumid && asphaltSummary.anyDampRoad) { score -= 3; rows.push([tr("Verzadigde lucht op nat wegdek (≥93% RV)", "Saturated air on wet road (≥93% RH)"), "−3"]); }
       if (commonPen.darkness > 0) { score -= commonPen.darkness; rows.push([tr("Deels in het donker", "Partly after dark"), `−${commonPen.darkness}`, tr("vóór zonsopgang of na zonsondergang", "before sunrise or after sunset")]); }
       if (commonPen.missingTemp > 0) { score -= commonPen.missingTemp; rows.push([tr("Ontbrekende temperatuurdata", "Missing temperature data"), `−${commonPen.missingTemp}`]); }
       if (commonPen.missingPrecip > 0) { score -= commonPen.missingPrecip; rows.push([tr("Ontbrekende neerslagdata", "Missing precipitation data"), `−${commonPen.missingPrecip}`]); }
       const roadCapLevel = asphaltSummary.anyWetRoad ? "wet" : asphaltSummary.anyDampRoad ? "damp" : "dry";
       const roadCap = getRoadSurfaceCap(roadCapLevel);
       if (roadCap && score > roadCap.limit) {
         score = roadCap.limit;
         rows.push(
           roadCap.reason === "wet"
             ? [tr("Plafond bij nat wegdek", "Wet road cap"), "max 68"]
             : [tr("Plafond bij licht vochtig wegdek", "Damp road cap"), "max 79"]
         );
       }
       const rainCap = getRideRainCap(rain.isWet);
       if (rainCap) {
         score = Math.min(score, rainCap.limit);
         rows.push([tr("Plafond bij actieve regen (≥0.2 mm)", "Active rain cap (≥0.2 mm)"), "max 58"]);
       }
       const dateStr = (windowSlots[0]?.time || "").slice(0, 10);
       const dayRain = getDayPrecipSum(loc, dateStr);
       const dayRainCap = getDayRainCap(dayRain);
       if (dayRainCap) {
         score = Math.min(score, dayRainCap.limit);
         if (!rainCap) {
           rows.push(
             dayRainCap.reason === "dayRain1"
               ? [`${tr("Plafond bij dagregen ≥1.0 mm", "Day rain ≥1.0 mm cap")} (${dayRain.toFixed(1)} mm)`, "max 85"]
               : [`${tr("Plafond bij dagregen ≥0.5 mm", "Day rain ≥0.5 mm cap")} (${dayRain.toFixed(1)} mm)`, "max 90"]
           );
         }
       }
       if (severeCap && score > severeCap.limit) {
         score = severeCap.limit;
         rows.push(
           severeCap.reason === "thunder"
             ? [tr("Onweer: maximumscore 25", "Thunderstorm: max score 25"), "max 25"]
             : [tr("Aanvriezende regen/ijzel: maximumscore 35", "Freezing rain/ice: max score 35"), "max 35"]
         );
       }
       return { score: Math.max(0, Math.min(100, score)), rows };
     }

     function computeOnroadRideScore(loc, startIdx, hours) {
       if (!hasContiguousWindow(loc.slots, startIdx, hours)) return null;
       // Gebruik bij voorkeur de gezaghebbende backend-score (1–8u) uit ride_check.scm
       const backendScores = loc.slots?.[startIdx]?.onroad_scores;
       let score;
       if (Array.isArray(backendScores) && hours >= 1 && hours <= backendScores.length && Number.isFinite(backendScores[hours - 1])) {
         score = backendScores[hours - 1];
         const asphaltSummary = getRideAsphaltSummary(loc, startIdx, hours);
         const roadCapLevel = asphaltSummary.anyWetRoad ? "wet" : asphaltSummary.anyDampRoad ? "damp" : "dry";
         const roadCap = getRoadSurfaceCap(roadCapLevel);
         if (roadCap) score = Math.min(score, roadCap.limit);
       } else {
         score = computeOnroadScoreDetails(loc, startIdx, hours).score;
       }
       return applySevereWeatherCap(loc, startIdx, hours, score);
     }

     function buildOffroadExplanation(mudView, checks, wind, needsLights, loc = null, startIdx = 0) {
       const soil = trSoil(mudView.soil_type || "zandleem");
       const smPct = Math.round((mudView.soil_moisture ?? 0.25) * 100);
       const r48 = Number(mudView.rain_48h_mm || 0);
       const r7d = Number(mudView.rain_7d_mm ?? mudView.rain_72h_mm ?? r48);
       const et48 = Number(mudView.et0_48h_mm || 0);
       const kmhU = isEn() ? "km/h" : "km/u";
       let base;
       if (mudView.frozen && mudView.score >= 35) {
         base = tr(
           `Bevroren natte ${soil} (${smPct}% bodemvocht, ${r48.toFixed(1)} mm/48u): sporen kunnen keihard zijn; pas op voor ijsplekken.`,
           `Frozen wet ${soil} (${smPct}% soil moisture, ${r48.toFixed(1)} mm/48h): ruts may be frozen solid; watch for icy spots.`
         );
       } else if (mudView.thaw_mud) {
         base = tr(
           `Opdooimodder op ${soil} (${smPct}% bodemvocht): toplaag wordt snel glibberig na nachtvorst — kies stevige gravel of asfalt.`,
           `Thaw mud on ${soil} (${smPct}% soil moisture): top layer turns slippery after overnight frost — stick to firm gravel or tarmac.`
         );
       } else if (mudView.score >= 80) {
         base = tr(
           `Verzadigde ${soil} (${smPct}% bodemvocht, ${r48.toFixed(1)} mm in 48u / ${r7d.toFixed(1)} mm in 7d, ${et48.toFixed(1)} mm verdamping/48u) — kies liever asfalt of jaagpaden.`,
           `Saturated ${soil} (${smPct}% soil moisture, ${r48.toFixed(1)} mm in 48h / ${r7d.toFixed(1)} mm in 7d, ${et48.toFixed(1)} mm evaporation/48h) — stick to tarmac or towpaths.`
         );
       } else if (mudView.score >= 60) {
         base = tr(
           `Zware ${soil} en modder door ${r48.toFixed(1)} mm regen in 48u (${r7d.toFixed(1)} mm/7d), ${smPct}% bodemvocht en ${et48.toFixed(1)} mm verdamping/48u.`,
           `Heavy ${soil} and mud from ${r48.toFixed(1)} mm rain in 48h (${r7d.toFixed(1)} mm/7d), ${smPct}% soil moisture and ${et48.toFixed(1)} mm evaporation/48h.`
         );
       } else if (mudView.score >= 40) {
         base = tr(
           `Vochtige ${soil} met plassen in boswegen (${r48.toFixed(1)} mm/48u, ${smPct}% bodemvocht, ${et48.toFixed(1)} mm verdamping/48u); spatborden of profiel handig.`,
           `Damp ${soil} with puddles on forest tracks (${r48.toFixed(1)} mm/48h, ${smPct}% soil moisture, ${et48.toFixed(1)} mm evaporation/48h); mudguards or knobs handy.`
         );
       } else if (mudView.score >= 20) {
         base = tr(
           `Goede grip op ${soil} (${smPct}% bodemvocht, ${r48.toFixed(1)} mm/48u) met hoogstens enkele vochtige plekken in het bos.`,
           `Good grip on ${soil} (${smPct}% soil moisture, ${r48.toFixed(1)} mm/48h) with at most a few damp spots in the woods.`
         );
       } else {
         base = tr(
           `Droge, snelle ${soil} (${smPct}% bodemvocht, ${r48.toFixed(1)} mm/48u, ${et48.toFixed(1)} mm verdamping/48u) — ideaal gravel- en MTB-weer.`,
           `Dry, fast ${soil} (${smPct}% soil moisture, ${r48.toFixed(1)} mm/48h, ${et48.toFixed(1)} mm evaporation/48h) — ideal gravel and MTB conditions.`
         );
       }
       const extras = [];
       if (isWetRainMm(checks.rainTotal)) extras.push(tr(`${formatRainMm(checks.rainTotal)} regen tijdens rit`, `${formatRainMm(checks.rainTotal)} rain during ride`));
       if (checks.maxWind > 22) extras.push(tr(`wind tot ${Math.round(checks.maxWind)} ${kmhU}`, `wind up to ${Math.round(checks.maxWind)} ${kmhU}`));
       if (wind.gust_warning) extras.push(tr("windstoten", "strong gusts"));
       if (needsLights) extras.push(tr("deels in het donker", "partly after dark"));
       const kmi = loc?.kmi_obs;
       const kmiNote = kmi?.station && startIdx <= 36 && typeof kmi.precip_24h_mm === "number"
                     ? ` ${tr(`Incl. meting KMI ${kmi.station} (${kmi.precip_24h_mm.toFixed(1)} mm/24u).`, `Incl. RMI ${kmi.station} observation (${kmi.precip_24h_mm.toFixed(1)} mm/24h).`)}`
                     : "";
       const main = extras.length ? `${base} ${tr("Extra aftrek:", "Extra deductions:")} ${extras.join(", ")}.` : base;
       const prefix = isFutureForecastSlot(loc, startIdx) ? `${tr("Verwachting:", "Forecast:")} ` : "";
       return prefix + main + kmiNote;
     }

     function isFutureForecastSlot(loc, startIdx) {
       const slotTime = loc?.slots?.[startIdx]?.time;
       const baseTime = loc?.current?.time || loc?.slots?.[0]?.time;
       if (typeof slotTime !== "string" || typeof baseTime !== "string") return false;
       const sMs = Date.parse(slotTime);
       const bMs = Date.parse(baseTime);
       if (!Number.isFinite(sMs) || !Number.isFinite(bMs)) return false;
       return (sMs - bMs) > 2 * 3600 * 1000;
     }

     function buildOnroadExplanation(loc, startIdx, hours, asphalt, checks, wind, needsLights) {
       const kmhU = isEn() ? "km/h" : "km/u";
       const extras = [];
       if (isWetRainMm(checks.rainTotal)) extras.push(tr(`${formatRainMm(checks.rainTotal)} regen tijdens rit (max 58)`, `${formatRainMm(checks.rainTotal)} rain during ride (capped at 58)`));
       const uncPen = computeModelUncertaintyPenalty(loc, startIdx, hours, checks.rainTotal);
       if (uncPen > 0) extras.push(tr(`model-onzekerheid (-${uncPen}: ${uncPen >= 10 ? "meerdere weermodellen zien regen" : "1 weermodel ziet regen"})`, `model uncertainty (-${uncPen}: ${uncPen >= 10 ? "multiple models see rain" : "1 model sees rain"})`));
       const winSlotsEx = (loc?.slots || []).slice(startIdx, Math.min((loc?.slots || []).length, startIdx + hours));
       if (winSlotsEx.some(s => (typeof s.humidity_pct === "number" ? s.humidity_pct : 70) >= 93 && (typeof s.temp_c === "number" ? s.temp_c : 10) < 10)) {
         extras.push(tr("klamme lucht (-5: ≥93% luchtvochtigheid)", "clammy air (-5: ≥93% humidity)"));
       }
       if (checks.maxWind > 14) extras.push(tr(`wind tot ${Math.round(checks.maxWind)} ${kmhU}`, `wind up to ${Math.round(checks.maxWind)} ${kmhU}`));
       if (wind.gust_warning) extras.push(tr("windstoten", "strong gusts"));
       if (needsLights) extras.push(tr("deels in het donker", "partly after dark"));
       const kmi = loc?.kmi_obs;
       const slotDate = loc?.slots?.[startIdx]?.time?.slice(0, 10);
       const kmiDate = typeof kmi?.timestamp === "string" ? kmi.timestamp.slice(0, 10) : null;
       const kmiNote = kmi?.station && slotDate && kmiDate && slotDate === kmiDate && typeof kmi.precip_1h_mm === "number" && typeof kmi.humidity_pct === "number"
                     ? ` ${tr(`Incl. meting KMI ${kmi.station} (${kmi.precip_1h_mm.toFixed(1)} mm/u${typeof kmi.precip_24h_mm === "number" ? `, ${kmi.precip_24h_mm.toFixed(1)} mm/24u` : ""}, ${kmi.humidity_pct}% luchtvochtigheid).`, `Incl. RMI ${kmi.station} observation (${kmi.precip_1h_mm.toFixed(1)} mm/h${typeof kmi.precip_24h_mm === "number" ? `, ${kmi.precip_24h_mm.toFixed(1)} mm/24h` : ""}, ${kmi.humidity_pct}% humidity).`)}`
                     : "";
       const metar = loc?.metar_obs;
       const metarCur = metar?.applied_current ?? metar?.applied;
       const metarNote = metar?.icao && metarCur && metar?.wx_string && startIdx <= 2
                       ? ` ${tr(`Incl. METAR ${metar.icao} (${metar.wx_string}).`, `Incl. METAR ${metar.icao} (${metar.wx_string}).`)}`
                       : "";
       const main = extras.length ? `${asphalt.note} ${tr("Extra aftrek:", "Extra deductions:")} ${extras.join(", ")}.` : asphalt.note;
       const prefix = isFutureForecastSlot(loc, startIdx) ? `${tr("Verwachting:", "Forecast:")} ` : "";
       return prefix + main + kmiNote + metarNote;
     }

     function determineRecommendedRideType(offScore, onScore, rideType = "best") {
       if (rideType === "offroad" || rideType === "onroad") return rideType;
       return offScore >= onScore ? "offroad" : "onroad";
     }

     function rankRideCandidates(candidates, rideType = "best") {
       return [...candidates]
         .filter(c => c.hasFullWindow !== false && c.inDaylight !== false)
         .map(c => {
           const off = c.offroadScore ?? c.off ?? 0;
           const on = c.onroadScore ?? c.on ?? 0;
           const effMode = determineRecommendedRideType(off, on, rideType);
           const primaryScore = rideType === "offroad" ? off : rideType === "onroad" ? on : Math.max(off, on);
           const isDry = Boolean(c.rainComplete && !isWetRainMm(c.rainTotal ?? 0));
           // Droog weer krijgt +10 rangschikkingsbonus: binnen 10 ptn wint droog, bij >10 ptn verschil wint hoogste score.
           const rankScore = primaryScore + (isDry ? 10 : 0);
           return { ...c, effMode, primaryScore, isDry, rankScore };
         })
         .sort((a, b) =>
           (b.rankScore - a.rankScore) ||
           (Number(b.isDry) - Number(a.isDry)) ||
           (b.primaryScore - a.primaryScore) ||
           ((a.rainTotal ?? 0) - (b.rainTotal ?? 0)) ||
           String(a.dateStr || "").localeCompare(String(b.dateStr || "")) ||
           ((a.startMin ?? a.startIdx ?? 0) - (b.startMin ?? b.startIdx ?? 0))
         );
     }

     function buildRideAdvice(opt) {
       const modeName = opt.effMode === "offroad"
                      ? tr("offroad/gravelrit", "offroad/gravel ride")
                      : tr("wegrit", "road ride");
       const mudSc = opt.worstMud?.score ?? 0;
       const sc = opt.primaryScore ?? 0;
       const rating = scoreLabel(sc);
       let quality;
       if (opt.effMode === "offroad" && mudSc >= 65) {
         quality = tr(`${rating} (${sc}/100): modderige bospaden (${mudSc}/100) — kies liever stevige gravel of de wegfiets.`, `${rating} (${sc}/100): muddy forest trails (${mudSc}/100) — prefer firm gravel or road bike.`);
       } else if (opt.effMode === "offroad" && mudSc >= 45) {
         quality = tr(`${rating} (${sc}/100): natte ondergrond (${mudSc}/100) — ga liever voor stevige gravel dan zware bospaden.`, `${rating} (${sc}/100): wet trails (${mudSc}/100) — prefer firm gravel over muddy forest paths.`);
       } else if (opt.effMode === "onroad" && opt.asphalt?.level === "icy") {
         quality = tr(`${rating} (${sc}/100): opgelet, ijzelkans op het wegdek — wees extra voorzichtig.`, `${rating} (${sc}/100): caution, icy road risk — ride with extra care.`);
       } else if (opt.effMode === "onroad" && (opt.asphalt?.level === "puddles" || opt.asphalt?.level === "wet")) {
         quality = tr(`${rating} (${sc}/100): nat wegdek — spatbordje is aangenaam.`, `${rating} (${sc}/100): wet road surface — a mudguard is recommended.`);
       } else if (sc >= 60) {
         quality = tr(`${rating} voor een ${modeName}.`, `${rating} for a ${modeName}.`);
       } else if (sc >= 40) {
         quality = tr(`${rating} voor een ${modeName} — houd rekening met weer of ondergrond.`, `${rating} for a ${modeName} — mind the weather or surface.`);
       } else {
         quality = tr(`${rating} voor een ${modeName} — overweeg een ander moment.`, `${rating} for a ${modeName} — consider another time.`);
       }
       const dir = trCompass(opt.wind.depart_compass);
       const windPart = opt.wind.speed_kmh < 8
                      ? tr(" Weinig wind: je kunt vrij in elke richting vertrekken.", " Light wind: head out in any direction.")
                      : (opt.wind.has_return_forecast === false
                       ? tr(` Vertrek richting ${dir} tegen de wind in (terugweg valt buiten voorspelling).`, ` Depart towards ${dir} into the wind (return leg beyond forecast range).`)
                       : tr(` Vertrek richting ${dir} voor rugwind op de terugweg.`, ` Depart towards ${dir} for a tailwind home.`));
       return quality + windPart;
     }

     function buildTempSwingTip(minFeel, maxFeel, startFeel, endFeel) {
       if (minFeel === null || maxFeel === null || (maxFeel - minFeel) < 5) return null;
       const lo = Math.round(minFeel), hi = Math.round(maxFeel);
       if (startFeel !== null && endFeel !== null && (endFeel - startFeel) >= 3) {
         return tr(
           `🌡️ Start fris (${Math.round(startFeel)}°C), later ${hi}°C → laagjes (armstukken/windvest)`,
           `🌡️ Chilly start (${Math.round(startFeel)}°C), warming to ${hi}°C → wear layers (arm warmers/gilet)`
         );
       }
       if (startFeel !== null && endFeel !== null && (startFeel - endFeel) >= 3) {
         return tr(
           `🌡️ Koelt af (${Math.round(startFeel)}°C → ${Math.round(endFeel)}°C) → extra laagje/windvest mee`,
           `🌡️ Cooling down (${Math.round(startFeel)}°C → ${Math.round(endFeel)}°C) → pack an extra layer/gilet`
         );
       }
       return tr(
         `🌡️ Groot temperatuurverschil (${lo}–${hi}°C) → kleed je in laagjes`,
         `🌡️ Wide temp swing (${lo}–${hi}°C) → dress in layers`
       );
     }

     function buildGearSections(minApparent, rainTotal, maxWind, mudScore, hours, maxUv, needsLights, asphaltLevel = "dry", tempRange = null, avgHumidity = null, lowSun = null) {
       const clothing = [];
       const equipment = [];
       const nutrition = [];

       const wetRoad = asphaltLevel === "wet" || asphaltLevel === "puddles" || asphaltLevel === "icy";
       const dampAir = typeof avgHumidity === "number" && Number.isFinite(avgHumidity) && avgHumidity >= 85;
       const dampColdLegs = dampAir || wetRoad;

       // 1) Kleding op basis van gevoelstemperatuur + luchtvochtigheid + wegdek + regen
       if (minApparent !== null) {
         if (minApparent < 2) {
           clothing.push(tr("🧥 Winterjas + thermisch ondershirt", "🧥 Winter jacket + thermal base layer"));
           clothing.push(tr("👖 Gevoerde lange broek", "👖 Thermal bib tights"));
           clothing.push(tr("🧤 Winterhandschoenen + overschoenen", "🧤 Winter gloves + overshoes"));
         } else if (minApparent < 8) {
           clothing.push(tr("🧥 Thermische jas / warm jack", "🧥 Thermal jacket"));
           clothing.push(tr("👖 Lange fietsbroek", "👖 Long cycling tights"));
           clothing.push(tr("🧤 Lange handschoenen + buff", "🧤 Full-finger gloves + neck warmer"));
         } else if (minApparent < 13) {
           clothing.push(tr("👕 Lange mouwen + windvest", "👕 Long-sleeve jersey + gilet"));
           clothing.push(dampColdLegs
             ? tr("🦵 Beenstukken of dunne lange broek (klamme lucht / nat wegdek)", "🦵 Leg warmers or light tights (damp air / wet roads)")
             : tr("🦵 Beenstukken of 3/4 broek", "🦵 Leg warmers or 3/4 bibs"));
           clothing.push(tr("🧤 Dunne handschoenen", "🧤 Light gloves"));
         } else if (minApparent < 18) {
           clothing.push(tr("👕 Kort shirt + armstukken", "👕 Short-sleeve jersey + arm warmers"));
           clothing.push(minApparent < 17 && dampColdLegs
             ? tr("🦵 Knie- of beenstukken (klamme lucht / opspattend water koelt knieën af)", "🦵 Knee or leg warmers (damp air / road spray cools knees)")
             : tr("🩳 Korte broek", "🩳 Bib shorts"));
           if (maxWind >= 20) clothing.push(tr("🦺 Licht windvest", "🦺 Light wind gilet"));
         } else {
           clothing.push(tr("👕 Kort-kort (luchtig)", "👕 Short-sleeve & shorts (breathable)"));
         }
         const swingTip = tempRange
                        ? buildTempSwingTip(minApparent, tempRange.maxApparent, tempRange.startApparent, tempRange.endApparent)
                        : null;
         if (swingTip) clothing.push(swingTip);
       }
       if (roundRainMm(rainTotal) >= 1.5) {
         clothing.push(tr("🌧️ Waterdichte regenjas", "🌧️ Waterproof rain jacket"));
       } else if (isWetRainMm(rainTotal)) {
         clothing.push(tr("🌦️ Compact regen-/windjasje", "🌦️ Packable rain/wind shell"));
       }
       if (needsLights) {
         clothing.push(tr("🦺 Reflecterende / fluo kleding (donker)", "🦺 Reflective / hi-vis gear (dark)"));
       }

       // 2) Uitrusting op basis van ondergrond, bandendruk, licht & UV
       if (mudScore >= 75) {
         equipment.push(tr("🛣️ Wegfiets / verharde route aanbevolen", "🛣️ Road bike / paved route recommended"));
         equipment.push(wetRoad
                      ? tr("🛞 Bandendruk: ~0,2 bar lager voor extra grip op nat wegdek", "🛞 Tyre pressure: drop ~0.2 bar for grip on wet roads")
                      : tr("🛞 Bandendruk: normale druk op asfalt · offroad ~0,3 bar lager", "🛞 Tyre pressure: normal on asphalt · drop ~0.3 bar offroad"));
       } else if (mudScore >= 45) {
         equipment.push(tr("🚲 Profielbanden + spatborden (ass-saver)", "🚲 Knobby tyres + mudguards (ass-saver)"));
         equipment.push(tr("🛞 Bandendruk: ~0,2 bar lager voor extra grip op natte bospaden", "🛞 Tyre pressure: drop ~0.2 bar for extra grip on damp trails"));
       } else if (mudScore >= 20) {
         equipment.push(tr("🚲 Gravelbanden ideaal", "🚲 Gravel tyres ideal"));
         equipment.push(wetRoad
                      ? tr("🛞 Bandendruk: ~0,2 bar lager op nat asfalt voor bochtengrip", "🛞 Tyre pressure: drop ~0.2 bar on wet asphalt for cornering grip")
                      : tr("🛞 Bandendruk: normale druk (vochtige plekken opletten)", "🛞 Tyre pressure: normal pressure (watch damp patches)"));
       } else {
         equipment.push(tr("⚡ Snelle banden — droge ondergrond", "⚡ Fast tyres — dry trails"));
         equipment.push(wetRoad
                      ? tr("🛞 Bandendruk: ~0,2 bar lager op nat asfalt", "🛞 Tyre pressure: drop ~0.2 bar on wet asphalt")
                      : tr("🛞 Bandendruk: normale druk (droog & snel)", "🛞 Tyre pressure: normal pressure (dry & fast)"));
       }
       if (needsLights) {
         equipment.push(tr("🔦 Voor- & achterlicht opgeladen (schemering/donker)", "🔦 Front & rear lights charged (dusk/dark)"));
       }
       if (maxUv >= 3) {
         equipment.push(tr("🕶️ Zonnebril + zonnecrème", "🕶️ Sunglasses + sunscreen"));
         if (lowSun) {
           equipment.push(tr(
             `⚠️ Laagstaande zon uit ${lowSun.compass} (${lowSun.fromHm}–${lowSun.toHm}) — risico op verblinding`,
             `⚠️ Low sun from ${lowSun.compass} (${lowSun.fromHm}–${lowSun.toHm}) — glare risk`
           ));
         }
       } else if (lowSun) {
         equipment.push(tr(
           `⚠️ Laagstaande zon uit ${lowSun.compass} (${lowSun.fromHm}–${lowSun.toHm}) — risico op verblinding, zonnebril aangeraden`,
           `⚠️ Low sun from ${lowSun.compass} (${lowSun.fromHm}–${lowSun.toHm}) — glare risk, sunglasses recommended`
         ));
       } else {
         equipment.push(tr("🕶️ Fietsbril (wind/opspattend vuil)", "🕶️ Cycling glasses (wind/spray)"));
       }

       // 3) Eten & drinken op basis van ritduur & temperatuur
       const warm = minApparent !== null && minApparent >= 20;
       if (hours === 1) {
         nutrition.push(warm ? tr("💧 1 bidon (750 ml water)", "💧 1 bottle (750 ml water)") : tr("💧 1 bidon (500 ml water)", "💧 1 bottle (500 ml water)"));
         nutrition.push(tr("🍫 Optioneel: 1 nood-reep of gel", "🍫 Optional: 1 emergency bar or gel"));
       } else if (hours === 2) {
         nutrition.push(warm ? tr("💧 2 bidons (1,2–1,5 L + elektrolyten)", "💧 2 bottles (1.2–1.5 L + electrolytes)") : tr("💧 1–2 bidons (750–1000 ml)", "💧 1–2 bottles (750–1000 ml)"));
         nutrition.push(tr("🍌 1 banaan of energiereep (~40–60g KH)", "🍌 1 banana or energy bar (~40–60g carbs)"));
       } else if (hours === 3) {
         nutrition.push(warm ? tr("💧 2 grote bidons (1,5 L) + bijvulstop", "💧 2 large bottles (1.5 L) + refill stop") : tr("💧 2 volle bidons (1,2–1,5 L + elektrolyten)", "💧 2 full bottles (1.2–1.5 L + electrolytes)"));
         nutrition.push(tr("🍌 2–3 repen/gels of banaan + koek (~120g KH)", "🍌 2–3 bars/gels or banana + snack (~120g carbs)"));
       } else if (hours === 4) {
         nutrition.push(tr("💧 2 grote bidons (1,5 L) + bijvulstop onderweg", "💧 2 large bottles (1.5 L) + refill stop"));
         nutrition.push(tr("🥪 3–4 repen/gels + broodje/banaan (~200g KH)", "🥪 3–4 bars/gels + sandwich/banana (~200g carbs)"));
       } else if (hours <= 6) {
         nutrition.push(tr("💧 2 grote bidons (1,5 L) + 1–2 bijvulstops + elektrolyten", "💧 2 large bottles (1.5 L) + 1–2 refill stops + electrolytes"));
         nutrition.push(tr("🥪 4–6 repen/gels + lunch/koffiestop (~300g KH)", "🥪 4–6 bars/gels + lunch/coffee stop (~300g carbs)"));
       } else {
         nutrition.push(tr("💧 2 grote bidons (1,5 L) + 2–3 bijvulstops + elektrolyten", "💧 2 large bottles (1.5 L) + 2–3 refill stops + electrolytes"));
         nutrition.push(tr("🥪 6+ repen/gels + stevige eetstop onderweg (~400g+ KH)", "🥪 6+ bars/gels + proper meal stop (~400g+ carbs)"));
       }

       return { clothing, equipment, nutrition };
     }

     function buildCompassSVG(wind) {
       const fromDeg = wind.from_deg;
       const departDeg = wind.depart_deg;
       const returnDeg = wind.return_deg;
       const lblE = tr("O", "E");
       const lblS = tr("Z", "S");
       const lblNE = tr("NO", "NE");
       const lblSE = tr("ZO", "SE");
       const lblSW = tr("ZW", "SW");

       return `
        <svg class="compass-svg" viewBox="0 0 220 220" role="img" aria-label="${tr("Windkompas", "Wind compass")}">
          <circle cx="110" cy="110" r="94" fill="${isLightTheme() ? "#f8fafc" : "#161616"}" stroke="var(--border)" stroke-width="2" />
          <circle cx="110" cy="110" r="64" fill="none" stroke="${isLightTheme() ? "#cbd5e1" : "#262626"}" stroke-width="1" stroke-dasharray="3 4" />

          <text x="110" y="28" text-anchor="middle" fill="var(--text-primary)" font-size="13" font-weight="700">N</text>
          <text x="195" y="114" text-anchor="middle" fill="var(--text-muted)" font-size="12" font-weight="600">${lblE}</text>
          <text x="110" y="200" text-anchor="middle" fill="var(--text-muted)" font-size="12" font-weight="600">${lblS}</text>
          <text x="25" y="114" text-anchor="middle" fill="var(--text-muted)" font-size="12" font-weight="600">W</text>
          <text x="169" y="53" text-anchor="middle" fill="var(--text-muted)" font-size="10" opacity="0.8">${lblNE}</text>
          <text x="169" y="175" text-anchor="middle" fill="var(--text-muted)" font-size="10" opacity="0.8">${lblSE}</text>
          <text x="51" y="175" text-anchor="middle" fill="var(--text-muted)" font-size="10" opacity="0.8">${lblSW}</text>
          <text x="51" y="53" text-anchor="middle" fill="var(--text-muted)" font-size="10" opacity="0.8">NW</text>

          ${wind.has_return_forecast ? `
       <g transform="rotate(${returnDeg} 110 110)">
       <line x1="110" y1="110" x2="110" y2="46" stroke="${isLightTheme() ? "#16a34a" : "#4ade80"}" stroke-width="2.5" stroke-dasharray="5 4" opacity="0.9" />
       <polygon points="110,36 104,49 116,49" fill="${isLightTheme() ? "#16a34a" : "#4ade80"}" opacity="0.9" />
       </g>
       ` : ""}

          <g transform="rotate(${departDeg} 110 110)">
            <line x1="110" y1="110" x2="110" y2="44" stroke="${isLightTheme() ? "#dc2626" : "#f87171"}" stroke-width="4" stroke-linecap="round" />
            <polygon points="110,32 102,48 118,48" fill="${isLightTheme() ? "#dc2626" : "#f87171"}" />
          </g>

          <g transform="rotate(${fromDeg} 110 110)">
            <polygon points="110,20 105,10 115,10" fill="${isLightTheme() ? "#ca8a04" : "#facc15"}" />
          </g>

          <circle cx="110" cy="110" r="6" fill="var(--text-primary)" />
        </svg>
       `;
     }

     function render(scrollActiveIntoView = false) {
       const app = document.getElementById("app");
       if (!appData) return;

       const prevSlotBar = document.getElementById("slotBar");
       const prevSlotScroll = prevSlotBar ? prevSlotBar.scrollLeft : 0;

       const loc = appData.locations[selectedLoc] || appData.locations[appData.default_location];
       if (!loc || !Array.isArray(loc.slots) || !loc.slots.length) {
         const hmEl = document.getElementById("headerMeta");
         if (hmEl) hmEl.innerHTML = "";
         app.innerHTML = `<div class="error-box">${tr("Geen voorspellingsdata beschikbaar voor deze locatie.", "No forecast data available for this location.")}</div>`;
         return;
       }

       const nowBr = brusselsNow();
       if (selectedSlotIdx >= loc.slots.length) selectedSlotIdx = 0;
       const visibleSlotEntries = loc.slots
                                     .map((s, idx) => ({ s, idx }))
                                     .filter(({ s }) => isVisibleTimelineSlot(s, nowBr));
       if (visibleSlotEntries.length && !visibleSlotEntries.some(e => e.idx === selectedSlotIdx)) {
         selectedSlotIdx = visibleSlotEntries[0].idx;
       }
       const slot = loc.slots[selectedSlotIdx];
       const mud = slot.mud;
       const wind = computeDynamicWind(loc, selectedSlotIdx, rideHours);
       const rideWeather = computeRideWeather(loc, selectedSlotIdx, rideHours);
       const checks = computeRideWindowChecks(loc, selectedSlotIdx, rideHours);
       const needsLights = checks.lightCheck.cls !== "ok" && !checks.lightCheck.missing;
       const rideWindowSlots = loc.slots.slice(selectedSlotIdx, Math.min(loc.slots.length, selectedSlotIdx + rideHours));
       const worstMudSlot = rideWindowSlots.reduce(
         (w, s) => ((s.mud?.score ?? 0) > (w.mud?.score ?? 0) ? s : w), slot
       );
       const mudView = worstMudSlot.mud;
       const rideTemps = rideWindowSlots.map(s => s.temp_c).filter(Number.isFinite);
       const rideMinTemp = rideTemps.length ? Math.min(...rideTemps) : slot.temp_c;
       const rideMaxTemp = rideTemps.length ? Math.max(...rideTemps) : slot.temp_c;
       const rideTempLbl = Number.isFinite(rideMinTemp) && Number.isFinite(rideMaxTemp)
                         ? (Math.abs(rideMaxTemp - rideMinTemp) >= 0.1
                          ? `${rideMinTemp.toFixed(1)}–${rideMaxTemp.toFixed(1)}°C`
                          : `${rideMinTemp.toFixed(1)}°C`)
                         : "—";
       const rideHums = rideWindowSlots.map(s => s.humidity_pct).filter(Number.isFinite);
       const rideAvgHum = rideHums.length
                        ? Math.round(rideHums.reduce((acc, h) => acc + h, 0) / rideHums.length)
                        : slot.humidity_pct;
       const asphalt = computeWorstAsphaltStatus(loc, selectedSlotIdx, rideHours);
       const gearSections = buildGearSections(
         checks.minApparent, checks.rainTotal, checks.maxWind, mudView.score, rideHours, checks.maxUv, needsLights, asphalt.level,
         { maxApparent: checks.maxApparent, startApparent: checks.startApparent, endApparent: checks.endApparent },
         rideAvgHum, checks.lowSun
       );
       const offroadScore = computeOffroadRideScore(loc, selectedSlotIdx, rideHours);
       const onroadScore = computeOnroadRideScore(loc, selectedSlotIdx, rideHours);
       const garminRoutes = appData.garmin_routes || [];
       const suggestedOffroad = findSuggestedGarminRoute(garminRoutes, "offroad", wind.depart_deg, rideHours, loc);
       const suggestedOnroad = findSuggestedGarminRoute(garminRoutes, "onroad", wind.depart_deg, rideHours, loc);

       const { dayLbl, hm } = formatTimeLabel(slot.time);
       // Beste fietsmoment: vóór 17u = vandaag (als er nog daglicht is), vanaf 17u = morgen
       const preferToday = nowBr.hour < 17;
       const todayStr = nowBr.dateStr;
       const tomorrowStr = addDaysStr(todayStr, 1);

       function findBestForDate(dateStr, title) {
         const dSun = (loc.daily_sun && loc.daily_sun[dateStr]) || { sunrise: loc.sunrise, sunset: loc.sunset };
         const dSrMin = hmToMinutes(dSun.sunrise);
         const dSsMin = hmToMinutes(dSun.sunset);
         if (dSrMin === null || dSsMin === null) return null;
         const minStartMin = dateStr === todayStr
                           ? Math.max(dSrMin - 30, 7 * 60, (nowBr.hour + 1) * 60)
                           : Math.max(dSrMin - 30, 7 * 60);
         const dIndices = [];
         for (let i = 0; i < loc.slots.length; i++) {
           if (loc.slots[i].time.startsWith(dateStr)) {
             const m = hmToMinutes(loc.slots[i].time.slice(11, 16));
             // Enkel uren die ook op de tijdlijn staan (07:00–17:59) en vandaag niet in het verleden liggen
             if (m !== null && m >= minStartMin && m < Math.min(dSsMin, 18 * 60)) {
               dIndices.push(i);
             }
           }
         }
         if (!dIndices.length) return null;

         function evalCand(startIdx, dur) {
           const endIdx = Math.min(loc.slots.length, startIdx + dur);
           const w = loc.slots.slice(startIdx, endIdx);
           const sMin = hmToMinutes(loc.slots[startIdx].time.slice(11, 16)) ?? 540;
           let hasFullWindow = w.length === dur;
           if (hasFullWindow) {
             for (let k = 0; k < dur; k++) {
               const tStr = w[k].time || "";
               const m = hmToMinutes(tStr.slice(11, 16));
               if (!tStr.startsWith(dateStr) || m !== sMin + k * 60) {
                 hasFullWindow = false;
                 break;
               }
             }
           }
           const rain = getRideRainSummary(loc, startIdx, dur);
           const rainComplete = rain.complete;
           const rainTotal = rain.total;
           const inDaylight = (sMin + dur * 60) <= dSsMin + 15;
           const off = computeOffroadRideScore(loc, startIdx, dur);
           const on = computeOnroadRideScore(loc, startIdx, dur);
           return { dateStr, startIdx, startMin: sMin, dur, hasFullWindow, rainComplete, rainTotal, inDaylight, offroadScore: off, onroadScore: on, score: (off !== null || on !== null) ? Math.max(off ?? -1, on ?? -1) : null, title };
         }

         const tryDurs = [];
         for (let d = Math.max(1, rideHours); d >= 1; d--) tryDurs.push(d);

         // Gebruik dezelfde centrale rangschikking als de Slimme ritplanner (+10 bonus voor droog; >10 ptn verschil wint hoogste score).
         let chosen = null;
         for (const dur of tryDurs) {
           const ranked = rankRideCandidates(dIndices.map(i => evalCand(i, dur)), "best");
           if (ranked.length) { chosen = ranked[0]; break; }
         }
         return chosen;
       }

       function formatBestObj(raw) {
         if (!raw) return null;
         const bestSlotObj = loc.slots[raw.startIdx];
         const bestWindObj = computeDynamicWind(loc, raw.startIdx, raw.dur);
         const bestStartHm = bestSlotObj.time.slice(11, 16);
         const bestEndMin = (hmToMinutes(bestStartHm) ?? 540) + raw.dur * 60;
         const bestEndHm = `${Math.floor((bestEndMin % 1440) / 60).toString().padStart(2, "0")}:${(bestEndMin % 60).toString().padStart(2, "0")}`;
         return {
           title: raw.title,
           idx: raw.startIdx,
           dur: raw.dur,
           startHm: bestStartHm,
           endHm: bestEndHm,
           rainComplete: raw.rainComplete,
           rainTotal: raw.rainTotal,
           offroad_score: raw.offroadScore,
           onroad_score: raw.onroadScore,
           depart_compass: bestWindObj.depart_compass,
           temp_c: bestSlotObj.temp_c
         };
       }

       const bestTodayTitle = tr("Beste fietsmoment vandaag", "Best ride window today");
       const bestTomorrowTitle = tr("Beste fietsmoment morgen", "Best ride window tomorrow");
       const bestTodayEntry = preferToday ? {
         title: bestTodayTitle,
         data: formatBestObj(findBestForDate(todayStr, bestTodayTitle))
       } : null;
       const bestTomorrowEntry = {
         title: bestTomorrowTitle,
         data: formatBestObj(findBestForDate(tomorrowStr, bestTomorrowTitle))
       };
       const primaryBestBanner = (bestTodayEntry && bestTodayEntry.data) ? bestTodayEntry : bestTomorrowEntry;

       // Bouw neerslag-forecast vooruit vanaf start rit (open-meteo slot t is voorgaand uur t-1..t, dus start bij offset 1)
       const rainAhead = [];
       const rainAheadCount = Math.min(Math.max(7, rideHours + 1), loc.slots.length - selectedSlotIdx);
       for (let offset = 1; offset < rainAheadCount; offset++) {
         const s = loc.slots[selectedSlotIdx + offset];
         const hasRain = typeof s.precip_mm === "number" && Number.isFinite(s.precip_mm);
         const endHhStr = s.time.slice(11, 13);
         const endHh = Number(endHhStr);
         const startHhStr = Number.isFinite(endHh) ? String((endHh + 23) % 24).padStart(2, "0") : endHhStr;
         rainAhead.push({
           label: s.time.slice(5, 10) + " " + s.time.slice(11, 16),
           short: `${startHhStr}u-${endHhStr}u`,
           rawMm: hasRain ? s.precip_mm : null,
           mm: hasRain ? Math.round(s.precip_mm * 10) / 10 : null,
           inRide: offset >= 1 && offset <= rideHours
         });
       }
       const rainAheadTotal = Math.round(rainAhead.reduce((a, b) => a + (b.rawMm ?? 0), 0) * 10) / 10;
       const rainAheadSpan = Math.max(1, rainAhead.length);
       const rainAheadComplete = rainAhead.length > 0 && rainAhead.every(b => b.rawMm !== null);
       const maxRain = Math.max(1.5, ...rainAhead.map(b => b.mm).filter(Number.isFinite));
       const generatedMs = appData.generated_at ? Date.parse(appData.generated_at) : NaN;
       const updatedStr = formatBrusselsDateTime(generatedMs, appData.generated_at);
       const isStaleData = !Number.isFinite(generatedMs)
                         || (Date.now() - generatedMs > 2 * 60 * 60 * 1000)
                         || (generatedMs - Date.now() > 60 * 60 * 1000);

       const rawDaily = loc.daily_forecast || [];
       // Dagoverzicht bepaalt het beste startuur + scores met exact dezelfde ritduur-logica als de tijdlijn
       const dailyList = (preferToday ? rawDaily : rawDaily.filter(d => d.date > todayStr)).slice(0, 5).map(d => {
         const dayBest = findBestForDate(d.date, "");
         if (dayBest) {
           const bSlot = loc.slots[dayBest.startIdx];
           const bWind = computeDynamicWind(loc, dayBest.startIdx, dayBest.dur);
           const dSunObj = (loc.daily_sun && loc.daily_sun[d.date]) || { sunrise: d.sunrise, sunset: d.sunset };
           const ssMinDay = hmToMinutes(dSunObj.sunset) ?? 17 * 60;
           let recomputedDry = 0;
           for (let hOff = 0; hOff < 12; hOff++) {
             const sRide = loc.slots[dayBest.startIdx + hOff];
             const sRain = loc.slots[dayBest.startIdx + 1 + hOff];
             if (!sRide || !(sRide.time || "").startsWith(d.date)) break;
             const rH = Number((sRide.time || "").slice(11, 13));
             if (!Number.isFinite(rH) || (rH + 1) * 60 > ssMinDay) break;
             const pVal = sRain?.precip_mm;
             if (typeof pVal !== "number" || !Number.isFinite(pVal) || pVal >= 0.05) break;
             recomputedDry++;
           }
           return {
             ...d,
             best_time: bSlot.time,
             dry_hours: recomputedDry,
             depart_compass: bWind.depart_compass,
             wind_bft: bWind.bft,
             wind_speed_kmh: bWind.speed_kmh,
             _slotIdx: dayBest.startIdx,
             _dur: dayBest.dur,
             _off: dayBest.offroadScore,
             _on: dayBest.onroadScore,
             _best: dayBest.score
           };
         }
         const hasSlotsForDay = loc.slots.some(s => s.time.startsWith(d.date));
         if (hasSlotsForDay) {
           return { ...d, _noWindow: true, _slotIdx: -1, _dur: null, _off: null, _on: null, _best: -1 };
         }
         const off = Number.isFinite(d.offroad_score) ? d.offroad_score : (Number.isFinite(d.ride_score) ? d.ride_score : null);
         const on = Number.isFinite(d.onroad_score) ? d.onroad_score : (Number.isFinite(d.ride_score) ? d.ride_score : null);
         const bestVal = (off !== null || on !== null) ? Math.max(off ?? -1, on ?? -1) : -1;
         return { ...d, _noWindow: (off === null && on === null), _slotIdx: -1, _dur: null, _off: off, _on: on, _best: bestVal };
       });
       const bestDayScore = dailyList.length ? Math.max(...dailyList.map(d => d._best)) : -1;

       const hUnit = tr("u", "h");
       const kmhUnit = tr("km/u", "km/h");
       const effectiveHours = Math.min(rideHours, loc.slots.length - selectedSlotIdx);
       const isPartialSelected = effectiveHours < rideHours;
       const durLabel = isPartialSelected ? `${effectiveHours}/${rideHours}${hUnit} · ${tr("voorlopig", "provisional")}` : `${rideHours}${hUnit}`;
       const mudTr = trMud(mudView);
       const nowHourPrefix = `${todayStr}T${String(nowBr.hour).padStart(2, "0")}:00`;
       const matchedNowSlot = loc.slots.find(s => typeof s.time === "string" && s.time.startsWith(nowHourPrefix));
       const nowSlot = matchedNowSlot || (loc.current?.weather ? loc.current : null) || loc.slots[0];
       const nowHm = typeof nowSlot.time === "string" && nowSlot.time.length >= 16 ? nowSlot.time.slice(11, 16) : "";
       const isActualNow = typeof nowSlot.time === "string" && nowSlot.time.startsWith(nowHourPrefix);
       const nowPrefixLbl = isActualNow ? tr("Nu", "Now") : (typeof nowSlot.time === "string" ? formatTimeLabel(nowSlot.time).dayLbl : tr("Nu", "Now"));

       const headerMeta = document.getElementById("headerMeta");
       if (headerMeta) {
         headerMeta.innerHTML = `
           <span>📍 <strong>${escapeHtml(loc.name)}</strong> · ${isActualNow ? nowPrefixLbl : `${nowPrefixLbl} ${escapeHtml(nowHm)}`} · ${escapeHtml(nowSlot.weather?.icon || "")} ${escapeHtml(trWeather(nowSlot.weather?.text || ""))} (${(typeof nowSlot.temp_c === "number" && Number.isFinite(nowSlot.temp_c)) ? `${nowSlot.temp_c}°C` : "—"}, ${tr("gevoel", "feels like")} ${(typeof nowSlot.apparent_c === "number" && Number.isFinite(nowSlot.apparent_c)) ? `${nowSlot.apparent_c}°C` : ((typeof nowSlot.temp_c === "number" && Number.isFinite(nowSlot.temp_c)) ? `${nowSlot.temp_c}°C` : "—")})</span>
           <span>☀️ ${escapeHtml(loc.sunrise || "--:--")} – 🌙 ${escapeHtml(loc.sunset || "--:--")} · ${tr("Bijgewerkt", "Updated")}: <strong>${escapeHtml(updatedStr)}</strong></span>
           `;
       }

       function buildLocalRideBriefing(locObj, todayObj, tomorrowObj) {
         if (!locObj) return "";
         const anchors = (locObj.direction_anchors && Object.keys(locObj.direction_anchors).length > 0)
           ? locObj.direction_anchors
           : (typeof engineMod?.computeDirectionAnchors === "function" ? engineMod.computeDirectionAnchors(locObj.lat, locObj.lon, locObj.name) : {});
         const dirTxt = (compass) => {
           const d = trCompass(compass);
           const a = anchors[compass];
           return a ? `${d} (${a})` : d;
         };
         const todaySc = todayObj ? Math.max(todayObj.offroad_score ?? 0, todayObj.onroad_score ?? 0) : -1;
         const tomSc = tomorrowObj ? Math.max(tomorrowObj.offroad_score ?? 0, tomorrowObj.onroad_score ?? 0) : -1;
         const parts = [];

         if (todayObj) {
           const isSelToday = Boolean(slot?.time?.startsWith(todayStr)) && (offroadScore !== null || onroadScore !== null);
           const refRain = isSelToday ? checks.rainTotal : todayObj.rainTotal;
           const refRainComplete = isSelToday ? checks.rainComplete : todayObj.rainComplete;
           const dispRain = Number(refRain.toFixed(1));
           const dayRain = getDayPrecipSum(locObj, todayStr);
           const dryTxt = refRainComplete
             ? (dispRain === 0 ? tr("droog", "dry") : `${refRain.toFixed(1)} mm ${tr("regen", "rain")}`)
             : tr("onzekere neerslag", "uncertain rain");
           const asph = isSelToday ? asphalt : computeWorstAsphaltStatus(locObj, todayObj.idx, todayObj.dur);
           const mudSc = isSelToday ? (mudView?.score ?? 0) : (locObj.slots?.[todayObj.idx]?.mud?.score ?? 0);
           const effSc = isSelToday ? Math.max(offroadScore ?? 0, onroadScore ?? 0) : todaySc;
           const hasWetCond = dispRain > 0 || dayRain >= 1.0 || asph.level === "wet" || asph.level === "puddles" || asph.level === "icy" || mudSc >= 60;
           const hasDampCond = dayRain >= 0.5 || asph.level === "damp" || mudSc >= 20;
           const qual = effSc < 40
             ? scoreLabel(effSc).toLowerCase()
             : hasWetCond
               ? (effSc >= 60 ? tr("niet ideaal", "not ideal") : scoreLabel(effSc).toLowerCase())
               : hasDampCond
                 ? (effSc >= 60 ? tr("redelijk", "decent") : scoreLabel(effSc).toLowerCase())
                 : scoreLabel(effSc).toLowerCase();
           const roadTxt = asph.level === "puddles"
             ? tr("nat wegdek met plassen", "wet roads with puddles")
             : asph.level === "icy"
               ? tr("ijzelkans op het wegdek", "icy road risk")
               : `${asph.label.toLowerCase()} ${tr("wegdek", "roads")}`;
           const surfTxt = mudSc >= 60
             ? tr("modderige bospaden", "muddy trails")
             : mudSc >= 40
               ? tr("vochtige offroad ondergrond", "damp trails")
               : mudSc >= 20
                 ? tr("licht vochtige paden", "slightly damp trails")
                 : tr("droge paden", "dry trails");
           const qualCap = qual ? (qual.charAt(0).toUpperCase() + qual.slice(1)) : qual;
           parts.push(`${qualCap} (${dryTxt}, ${roadTxt}, ${surfTxt}).`);
         } else {
           parts.push(`${tr("Geen geschikt daglichtvenster meer vandaag", "No suitable daylight window left today")}.`);
         }

         if (todayObj && tomorrowObj && tomSc >= todaySc + 15) {
           parts.push(
             `${tr("Morgen wordt duidelijk beter", "Tomorrow looks noticeably better")} (${tomorrowObj.startHm}, ${tr("richting", "towards")} ${dirTxt(tomorrowObj.depart_compass)}), ` +
             `${tr("of vertrek vandaag om", "or head out today at")} ${todayObj.startHm} ${tr("richting", "towards")} ${dirTxt(todayObj.depart_compass)} ${tr("voor rugwind terug", "for a tailwind home")}.`
           );
         } else if (todayObj) {
           const modeLbl = (todayObj.offroad_score ?? 0) >= (todayObj.onroad_score ?? 0)
             ? tr("offroad/gravel", "offroad/gravel")
             : tr("wegfiets", "road bike");
           parts.push(
             `${tr("Beste venster vandaag", "Best window today")}: ${todayObj.startHm}–${todayObj.endHm} (${modeLbl}), ` +
             `${tr("vertrek richting", "depart towards")} ${dirTxt(todayObj.depart_compass)} ${tr("voor rugwind terug", "for a tailwind home")}.`
           );
         } else if (tomorrowObj) {
           const tomDry = tomorrowObj.rainComplete
             ? (!isWetRainMm(tomorrowObj.rainTotal) ? tr("droog", "dry") : formatRainMm(tomorrowObj.rainTotal))
             : tr("onzekere neerslag", "uncertain rain");
           parts.push(
             `${tr("Beste optie morgen", "Best option tomorrow")}: ${tomorrowObj.startHm}–${tomorrowObj.endHm} (${tomDry}), ` +
             `${tr("vertrek richting", "depart towards")} ${dirTxt(tomorrowObj.depart_compass)} ${tr("voor rugwind terug", "for a tailwind home")}.`
           );
         }
         return parts.join(" ");
       }

       const briefingText = appData.ai_briefing || buildLocalRideBriefing(loc, bestTodayEntry?.data, bestTomorrowEntry?.data);
       const briefingTitle = appData.ai_briefing
         ? tr("AI fietsbriefing", "AI ride briefing")
         : tr("Ritbriefing vandaag", "Today's ride briefing");

       app.innerHTML = `
        ${isOfflineFallback ? `
       <div id="offlineForecastBanner" class="error-box" style="margin-bottom:0.65rem;">📡 ${tr("Offline — opgeslagen voorspelling gebruikt (mogelijk verouderd).", "Offline — showing cached forecast (may be outdated).")}</div>
       ` : ""}
        ${isStaleData ? `
       <div style="background:rgba(251,146,60,0.14);border:1px solid rgba(251,146,60,0.45);color:var(--text-primary);border-radius:10px;padding:0.45rem 0.75rem;margin-bottom:0.65rem;font-size:0.82rem;display:flex;align-items:center;justify-content:space-between;gap:0.5rem;">
       <span>⚠️ ${Number.isFinite(generatedMs)
         ? tr(`Weergegevens mogelijk verouderd (laatst bijgewerkt: ${escapeHtml(updatedStr)})`, `Weather data may be outdated (last updated: ${escapeHtml(updatedStr)})`)
         : tr("Weergegevens mogelijk verouderd (tijdstip onbekend)", "Weather data may be outdated (timestamp unknown)")}</span>
       </div>
       ` : ""}

        ${briefingText ? `
       <div style="background:linear-gradient(135deg,rgba(96,165,250,0.12),rgba(74,222,128,0.08));border:1px solid rgba(96,165,250,0.35);color:var(--text-primary);border-radius:12px;padding:0.55rem 0.85rem;margin-bottom:0.65rem;font-size:0.88rem;line-height:1.42;">
       <strong style="color:var(--accent);margin-right:0.35rem;">✨ ${briefingTitle}:</strong>${escapeHtml(briefingText)}
       </div>
       ` : ""}

        ${primaryBestBanner.data ? `
       <div class="best-banner">
       <div>
       <strong>${primaryBestBanner.data.title}:</strong> ${primaryBestBanner.data.startHm} – ${primaryBestBanner.data.endHm}
       (<strong>${primaryBestBanner.data.dur}${hUnit}</strong>${primaryBestBanner.data.rainComplete ? (!isWetRainMm(primaryBestBanner.data.rainTotal) ? tr(", droog", ", dry") : `${tr(", niet droog: ", ", not dry: ")}${formatRainMm(primaryBestBanner.data.rainTotal)}`) : tr(", neerslag onvolledig", ", rain incomplete")})
       · 🌲 Offroad ${primaryBestBanner.data.offroad_score} · 🛣️ Onroad ${primaryBestBanner.data.onroad_score} · ${tr("vertrek", "depart")} ${trCompass(primaryBestBanner.data.depart_compass)} · ${(typeof primaryBestBanner.data.temp_c === "number" && Number.isFinite(primaryBestBanner.data.temp_c)) ? `${primaryBestBanner.data.temp_c}°C` : "—"}
       </div>
       <button type="button" class="jump-best-btn" data-best-idx="${primaryBestBanner.data.idx}" data-best-dur="${primaryBestBanner.data.dur}">${tr("Kies dit moment", "Pick this slot")}</button>
       </div>
       ` : `
       <div class="best-banner">
       <div>
       <strong>${primaryBestBanner.title}:</strong>
       ${tr("Geen geschikt fietsmoment binnen daglicht beschikbaar.", "No suitable daylight ride window available.")}
       </div>
       </div>
       `}

        <section class="card">
          <h2>
            <span>${tr("Vertrekuur &amp; ritduur", "Start time &amp; duration")}</span>
            <span style="display:inline-flex;flex-wrap:wrap;align-items:center;gap:0.25rem 0.75rem;font-weight:400;margin-right:auto;">
              <span class="check-pill ${checks.lightCheck.cls}">${checks.lightCheck.text}</span>
              ${checks.confidenceCheck ? `<span class="check-pill ${checks.confidenceCheck.cls}" title="${escapeHtml(checks.confidenceCheck.title)}">${checks.confidenceCheck.text}</span>` : ""}
              ${checks.airCheck ? `<span class="check-pill ${checks.airCheck.cls}">${checks.airCheck.text}</span>` : ""}
              ${checks.pollenCheck ? `<span class="check-pill ${checks.pollenCheck.cls}">${checks.pollenCheck.text}</span>` : ""}
            </span>
            <span class="dur-group">
              <label for="durSelect" style="font-size:0.78rem;color:var(--text-muted);font-weight:400;">${tr("Ritduur:", "Duration:")}</label>
              <select id="durSelect" class="dur-select" aria-label="${tr("Ritduur", "Ride duration")}">
                ${[1, 2, 3, 4, 5, 6, 7, 8].map(h => `<option value="${h}" ${rideHours === h ? "selected" : ""}>${h}${hUnit}</option>`).join("")}
              </select>
              ${isPartialSelected ? `<span class="slot-partial-tag" style="font-size:0.72rem;" title="${tr("Er zijn minder voorspellingsuren over dan de gekozen ritduur.", "Fewer forecast hours remain than the selected ride duration.")}">(${durLabel})</span>` : ""}
            </span>
          </h2>
          <div class="slot-bar" id="slotBar">
            ${visibleSlotEntries.length ? visibleSlotEntries.map(({ s, idx }, arrIdx, arr) => {
              const t = formatTimeLabel(s.time);
              const isNewDay = arrIdx > 0 && arr[arrIdx - 1].s.time.slice(0, 10) !== s.time.slice(0, 10);
              const sOff = computeOffroadRideScore(loc, idx, rideHours);
              const sOn = computeOnroadRideScore(loc, idx, rideHours);
              const slotEffH = Math.min(rideHours, loc.slots.length - idx);
              const isPartialSlot = slotEffH < rideHours;
              const slotDurLbl = isPartialSlot ? `${slotEffH}/${rideHours}${hUnit}` : `${rideHours}${hUnit}`;
              const partialNote = isPartialSlot
                ? tr(` — onvolledig venster (${slotDurLbl})`, ` — incomplete window (${slotDurLbl})`)
                : "";
              const windTip = `${trCompass(degToCompass16(computeDominantWindDeg(loc, idx, rideHours)))} ${s.wind.bft} Bft`;
              const showDaySep = arrIdx === 0 || isNewDay;
              const daySepParts = t.dayLbl.split(" ");
              const daySepHtml = daySepParts.length > 1
                ? `<span>${escapeHtml(daySepParts[0])}</span><span class="slot-day-sub">${escapeHtml(daySepParts.slice(1).join(" "))}</span>`
                : `<span>${escapeHtml(t.dayLbl)}</span>`;
              const isSelectedSlot = idx === selectedSlotIdx;
              const tempAria = (typeof s.temp_c === "number" && Number.isFinite(s.temp_c)) ? `${Math.round(s.temp_c)}°C` : "";
              const offAria = `${tr("Offroad", "Offroad")} ${sOff !== null ? `${sOff}/100` : tr("onvolledig", "incomplete")}`;
              const onAria = `${tr("Onroad", "Onroad")} ${sOn !== null ? `${sOn}/100` : tr("onvolledig", "incomplete")}`;
              const slotAriaLabel = `${t.dayLbl} ${t.hm}${tempAria ? `, ${tempAria}` : ""}, ${offAria}, ${onAria}${partialNote}`;
              return `${showDaySep ? `<div class="slot-day-sep ${isNewDay ? "with-line" : ""}" aria-hidden="true">${daySepHtml}</div>` : ""}
       <button type="button" class="slot-btn ${isSelectedSlot ? "active" : ""} ${isPartialSlot ? "slot-partial" : ""}" data-idx="${idx}" aria-pressed="${isSelectedSlot ? "true" : "false"}" aria-label="${escapeHtml(slotAriaLabel)}" title="${escapeHtml(`${t.dayLbl} ${t.hm} · ${windTip}`)}">
       <span class="slot-time">${t.hm}</span>
       <span>${escapeHtml(s.weather.icon)} ${(typeof s.temp_c === "number" && Number.isFinite(s.temp_c)) ? `${Math.round(s.temp_c)}°` : "—"}</span>
       <span class="slot-scores">
       <span class="slot-score ${isPartialSlot ? "partial" : ""}" style="background:${scoreColor(sOff)}" title="${tr("Offroad ritscore", "Offroad ride score")} (${slotDurLbl}): ${sOff !== null ? `${sOff}/100` : tr("onvolledig", "incomplete")}${partialNote}">${sOff ?? "—"}</span>
       <span class="slot-score ${isPartialSlot ? "partial" : ""}" style="background:${scoreColor(sOn)}" title="${tr("Onroad ritscore", "Onroad ride score")} (${slotDurLbl}): ${sOn !== null ? `${sOn}/100` : tr("onvolledig", "incomplete")}${partialNote}">${sOn ?? "—"}</span>
       </span>
       ${isPartialSlot ? `<span class="slot-partial-tag" title="${tr("Onvolledig ritvenster aan het einde van de voorspelling", "Incomplete ride window at the end of the forecast")}">${slotDurLbl}</span>` : ""}
       </button>
       `;
            }).join("") : `<div style="padding:0.55rem 0.75rem;color:var(--text-muted);font-size:0.84rem;">${tr("Geen toekomstige vertrekuren meer in deze voorspelling. Vernieuw zodra je weer verbinding hebt.", "No upcoming departure times remain in this forecast. Refresh once you are back online.")}</div>`}
          </div>
        </section>

        <!-- OFFROAD, ONROAD, WIND & KLEDING (4 KOLOMMEN NAAST ELKAAR OP BREED SCHERM) -->
        <div class="grid-4">
          <div class="road-group">
            <!-- GEMEENSCHAPPELIJKE PARAMETERS OVER OFFROAD & ONROAD HEEN -->
            <section class="card">
              <h2 style="margin-bottom:0.45rem;">
                <span>${escapeHtml(rideWeather.icon)} ${tr("Verwachtingen tijdens je rit", "Forecast during your ride")} (${durLabel})</span>
                <span class="badge" style="background:#60a5fa">${escapeHtml(trWeather(rideWeather.text))} · ${rideTempLbl}</span>
              </h2>
              <div class="shared-stats">
                <div class="stat-box">
                  <div class="stat-label">${tr("Gevoelstemp.", "Feels like")}</div>
                  <div class="stat-value">${checks.minApparent !== null ? `${checks.minApparent.toFixed(1)}°C` : "—"}</div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">${tr("UV-index (max)", "UV index (max)")}</div>
                  <div class="stat-value">${checks.maxUv.toFixed(1)} <span style="color:${uvColor(checks.maxUv)}">(${uvLabel(checks.maxUv)})</span></div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">${tr("Vochtigheid", "Humidity")}</div>
                  <div class="stat-value">${rideAvgHum}%</div>
                </div>
                <div class="stat-box" title="${mudView.soil_data_complete === false ? tr("Bodemvochtgegevens ontbreken of onvolledig (geschatte waarde)", "Soil moisture data incomplete (estimated fallback)") : ""}">
                  <div class="stat-label">${tr("Bodemvocht", "Soil moisture")}</div>
                  <div class="stat-value">${mudView.soil_data_complete === false ? "~" : ""}${Math.round(mudView.soil_moisture * 100)}%${mudView.soil_data_complete === false ? ` <span style="font-size:0.74rem;font-weight:500;color:#f59e0b;">(${tr("schatting", "est.")})</span>` : ""}</div>
                </div>
                ${checks.rideAq ? `
                <div class="stat-box">
                  <div class="stat-label">
                    <button type="button" class="subtle-link-btn aq-toggle-btn" data-aq-panel="aqAirPanel" aria-expanded="false" style="font-size:inherit;text-transform:uppercase;letter-spacing:0.03em;">${tr("Luchtkwaliteit", "Air quality")}</button>
                  </div>
                  <div class="stat-value"><span style="color:${escapeHtml((isLightTheme() ? { "#4ade80": "#166534", "#a3e635": "#3f6212", "#facc15": "#854d0e", "#fb923c": "#9a3412", "#f87171": "#991b1b" }[checks.rideAq.eaqi_color] : null) || checks.rideAq.eaqi_color)}">${escapeHtml(trEaqi(checks.rideAq.eaqi_label))}</span> <span style="font-size:0.78rem;font-weight:500;color:var(--text-muted);">(EAQI ${checks.rideAq.eaqi ?? "—"})</span></div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">
                    <button type="button" class="subtle-link-btn aq-toggle-btn" data-aq-panel="aqPollenPanel" aria-expanded="false" style="font-size:inherit;text-transform:uppercase;letter-spacing:0.03em;">${tr("Pollen", "Pollen")}</button>
                  </div>
                  <div class="stat-value"><span style="color:${escapeHtml(checks.rideAq.pollen_color)}">${escapeHtml(trPollenLvl(checks.rideAq.pollen_label))}${checks.rideAq.pollen_dominant ? ` (${escapeHtml(trPollenName(checks.rideAq.pollen_dominant))})` : ""}</span></div>
                </div>
                ` : ""}
              </div>
              ${checks.rideAq ? `
       <div id="aqAirPanel" hidden style="margin-top:0.45rem;padding-top:0.45rem;border-top:1px solid rgba(255,255,255,0.08);font-size:0.82rem;color:var(--text-muted);">
         <div style="display:flex;flex-wrap:wrap;gap:0.25rem 0.9rem;align-items:center;">
           <span style="font-weight:600;color:var(--text-secondary);">🌬️ ${tr("Luchtkwaliteit", "Air quality")}:</span>
           <span class="stat-chip ${!Number.isFinite(checks.rideAq.pm2_5) ? "is-zero" : ""}" title="PM2.5: ${checks.rideAq.pm2_5 ?? "—"} µg/m³"><i class="chip-dot" style="background:${aqLevelColor(checks.rideAq.pm2_5, 10, 20, 25)}"></i>${tr("Fijnstof", "Fine dust")}: <strong>${pm25Label(checks.rideAq.pm2_5)}</strong></span>
           <span class="stat-chip ${!Number.isFinite(checks.rideAq.pm10) ? "is-zero" : ""}" title="PM10: ${checks.rideAq.pm10 ?? "—"} µg/m³"><i class="chip-dot" style="background:${aqLevelColor(checks.rideAq.pm10, 20, 40, 50)}"></i>${tr("Grof stof", "Coarse dust")}: <strong>${pm10Label(checks.rideAq.pm10)}</strong></span>
           <span class="stat-chip ${!Number.isFinite(checks.rideAq.ozone) ? "is-zero" : ""}" title="${tr("Ozon", "Ozone")}: ${Number.isFinite(checks.rideAq.ozone) ? Math.round(checks.rideAq.ozone) : "—"} µg/m³"><i class="chip-dot" style="background:${aqLevelColor(checks.rideAq.ozone, 50, 100, 130)}"></i>${tr("Ozon", "Ozone")}: <strong>${ozoneLabel(checks.rideAq.ozone)}</strong></span>
         </div>
       </div>
       <div id="aqPollenPanel" hidden style="margin-top:0.45rem;padding-top:0.45rem;border-top:1px solid rgba(255,255,255,0.08);font-size:0.82rem;color:var(--text-muted);">
         <div style="display:flex;flex-wrap:wrap;gap:0.25rem 0.9rem;align-items:center;">
           <span style="font-weight:600;color:var(--text-secondary);">🌿 ${tr("Pollen", "Pollen")}:</span>
           ${[
             [tr("Gras", "Grass"), checks.rideAq.pollen.grass],
             [tr("Berk", "Birch"), checks.rideAq.pollen.birch],
             [tr("Els", "Alder"), checks.rideAq.pollen.alder],
             [tr("Bijv.", "Mugw."), checks.rideAq.pollen.mugwort],
             [tr("Ambr.", "Ragw."), checks.rideAq.pollen.ragweed]
           ].map(([lbl, val]) => `<span class="stat-chip ${!Number.isFinite(val) || val <= 0 ? "is-zero" : ""}" title="${lbl}: ${val ?? "—"} /m³"><i class="chip-dot" style="background:${pollenLevelColor(val)}"></i>${lbl}: <strong>${val ?? "—"}</strong></span>`).join("")}
         </div>
       </div>
       ` : ""}

              <!-- NEERSLAG & MODDERTREND GEÏNTEGREERD IN DEZELFDE KAART -->
              <div class="card-subpair">
                <div class="card-subpanel">
                  <h2 style="margin-bottom:0.25rem;align-items:flex-start;flex-wrap:nowrap;gap:0.5rem;">
                    <span style="display:flex;flex-direction:column;gap:0.15rem;min-width:0;">
                      <span>${rainAheadTotal >= 1.5 ? "🌧️" : rainAheadTotal >= 0.2 ? "🌦️" : escapeHtml(computeRideWeather(loc, selectedSlotIdx, rainAheadSpan).icon)} ${tr("Neerslag", "Rain")} (+${rainAheadSpan}${hUnit} ${tr("vanaf", "from")} ${hm})${rainAheadComplete ? "" : ` · ${tr("onvolledig", "incomplete")}`}</span>
                      <span style="display:inline-flex;align-items:center;gap:0.35rem;flex-wrap:wrap;font-size:0.75rem;font-weight:500;color:var(--text-muted);text-transform:none;letter-spacing:0;">
                        ${loc.kmi_obs?.station ? `<span title="${escapeHtml(tr(`KMI-grondmeting (${loc.kmi_obs.station}): ${loc.kmi_obs.precip_24h_mm ?? 0} mm/24u`, `RMI ground station (${loc.kmi_obs.station}): ${loc.kmi_obs.precip_24h_mm ?? 0} mm/24h`))}" style="opacity:0.85;">${tr("KMI", "RMI")} ${escapeHtml(loc.kmi_obs.station)} ${tr("weerstation", "weather station")} ·</span>` : ""}
                        <button id="rainModelsBtn" type="button" class="subtle-link-btn">${tr("Modellen & radar", "Models & radar")} ↗</button>
                      </span>
                    </span>
                    <span style="display:flex;flex-direction:column;align-items:flex-end;gap:0.18rem;flex-shrink:0;">
                      <span class="badge" style="background:#60a5fa;text-transform:none;white-space:nowrap;" title="${checks.rainComplete ? "" : tr("Neerslagvoorspelling onvolledig", "Incomplete precipitation forecast")}">${tr("Rit", "Ride")}: ${formatRainMm(checks.rainTotal, checks.rainComplete)}</span>
                      ${(() => {
                        if (isWetRainMm(checks.rainTotal)) return "";
                        const hasDrizzleHint = hasRideDrizzleHint(loc, selectedSlotIdx, Math.max(1, rideHours));
                        return hasDrizzleHint ? `<span style="font-size:0.74rem;font-weight:500;color:#93c5fd;text-transform:none;letter-spacing:0;white-space:nowrap;">🌦️ ${tr("Mogelijk motregen", "Possible drizzle")}</span>` : "";
                      })()}
                    </span>
                  </h2>
                  <div class="rain-bars" style="grid-template-columns: repeat(${Math.max(1, rainAhead.length)}, minmax(0, 1fr));">
                    ${rainAhead.map(b => {
                      const pct = b.mm === null ? 5 : Math.max(5, Math.round((b.mm / maxRain) * 100));
                      const col = b.mm === null ? "#6b7280" : b.mm >= 2 ? "#f87171" : b.mm >= 0.8 ? "#facc15" : b.mm > 0 ? "#38bdf8" : "var(--border)";
                      const shortLbl = isEn() ? b.short.replace(/u/g, "h") : b.short;
                      const mmTitle = b.mm === null ? tr("onbekend", "unknown") : `${b.mm} mm`;
                      const mmVal = b.mm === null ? "—" : (b.mm > 0 ? b.mm : "0");
                      return `
       <div class="rain-col ${b.inRide ? "in-ride" : ""}" title="${b.inRide ? tr("Tijdens rit · ", "During ride · ") : ""}${b.label}: ${mmTitle}">
       <div class="rain-val">${mmVal}</div>
       <div class="rain-bar" style="height:${pct}%;background:${col}"></div>
       <div class="rain-lbl">${shortLbl}</div>
       </div>
       `;
                    }).join("")}
                  </div>
                </div>

                ${(() => {
                  const mt = computeMudTrend(loc, mudView.score);
                  if (!mt.days.length) return "";
                  const n = mt.days.length;
                  const w = 320, h = 72, padX = 24, yTop = 10, yBot = 50;
                  const xAt = (i) => n === 1 ? w / 2 : padX + (i / (n - 1)) * (w - 2 * padX);
                  const yAt = (sc) => yBot - (Math.max(0, Math.min(100, sc)) / 100) * (yBot - yTop);
                  const pts = mt.days.map((d, i) => ({ ...d, x: xAt(i), y: yAt(d.score), col: mudColor(d.score) }));
                  const polyPts = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
                  const areaPts = `${pts[0].x.toFixed(1)},${yBot} ${polyPts} ${pts[pts.length - 1].x.toFixed(1)},${yBot}`;
                  const gradStops = pts.map((p, i) => {
                    const pct = n === 1 ? 0 : Math.round((i / (n - 1)) * 100);
                    return `<stop offset="${pct}%" stop-color="${p.col}"/>`;
                  }).join("");
                  return `
       <div class="card-subpanel">
       <h2 style="margin-bottom:0.25rem;align-items:flex-start;">
       <span style="display:flex;flex-direction:column;gap:0.15rem;">
         <span>${mt.trendIcon} ${tr("Moddertrend", "Mud trend")}</span>
         ${mt.tonightRain >= 0.2 ? `<span style="font-size:0.75rem;font-weight:500;color:var(--text-muted);text-transform:none;letter-spacing:0;">🌧️ ${tr("Vannacht", "Tonight")}: ${mt.tonightRain} mm</span>` : ""}
       </span>
       <span class="badge" style="background:#60a5fa;text-transform:none;">${escapeHtml(mt.trendText)}</span>
       </h2>
       <div style="margin:0.15rem 0 0.35rem;">
       <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:72px;display:block;overflow:visible;" role="img" aria-label="${tr("Moddertrend grafiek", "Mud trend chart")}">
       <defs>
       <linearGradient id="mudLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">${gradStops}</linearGradient>
       <linearGradient id="mudAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
       <stop offset="0%" stop-color="#a3e635" stop-opacity="0.22"/>
       <stop offset="100%" stop-color="#a3e635" stop-opacity="0.0"/>
       </linearGradient>
       </defs>
       <line x1="${padX - 8}" y1="${yTop}" x2="${w - padX + 8}" y2="${yTop}" stroke="rgba(255,255,255,0.06)" stroke-dasharray="2,3"/>
       <line x1="${padX - 8}" y1="${(yTop + yBot) / 2}" x2="${w - padX + 8}" y2="${(yTop + yBot) / 2}" stroke="rgba(255,255,255,0.08)" stroke-dasharray="2,3"/>
       <line x1="${padX - 8}" y1="${yBot}" x2="${w - padX + 8}" y2="${yBot}" stroke="rgba(255,255,255,0.14)"/>
       ${n > 1 ? `<polygon points="${areaPts}" fill="url(#mudAreaGrad)"/>
           <polyline points="${polyPts}" fill="none" stroke="url(#mudLineGrad)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
       ${pts.map(p => `
             <g>
               <title>${escapeHtml(p.label)} (${p.date}): ${p.score}/100</title>
               <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${p.col}" stroke="var(--bg-card)" stroke-width="1.5"/>
               <text x="${p.x.toFixed(1)}" y="${h - 4}" text-anchor="middle" font-size="10.5" font-family="inherit">
                 <tspan fill="var(--text-muted)">${escapeHtml(p.shortDay)} </tspan><tspan fill="${p.col}" font-weight="700">${p.score}</tspan>
               </text>
             </g>
       `).join("")}
       </svg>
       </div>
       <div class="stat-chips" style="justify-content:center;">
       ${mt.surfaces.map(sf => `
                      <span class="stat-chip"><i class="chip-dot" style="background:${mudColor(sf.score)}"></i>${escapeHtml(sf.label)} <strong>${sf.score}</strong></span>
       `).join("")}
       </div>
       ${mt.advice ? `<p class="advice-text" style="margin:0.35rem 0 0;font-size:0.78rem;">${escapeHtml(mt.advice)}</p>` : ""}
       </div>`;
                })()}
              </div>
            </section>

            <!-- OFFROAD & ONROAD IN 1 KAART MET VERTICALE SCHEIDING -->
            <section class="card">
              <div class="card-subpair flush">
                <div class="card-subpanel">
                  <h2>
                    <span style="display:inline-flex;align-items:center;gap:0.45rem;"><span>🌲 Offroad</span><button id="offroadInfoBtn" type="button" class="subtle-link-btn">${tr("Uitleg", "How it's scored")} ↗</button></span>
                    <span class="badge" style="background:${escapeHtml(mudView.color)}">${escapeHtml(mudTr.label)}</span>
                  </h2>
                  <div class="big-score">${offroadScore !== null ? offroadScore : "—"}<span>${offroadScore !== null ? ` / 100` : ""} (${durLabel}) · <strong style="color:${scoreColor(offroadScore)};font-weight:700;">${scoreLabel(offroadScore)}</strong></span></div>
                  <div class="meter-track">
                    <div class="meter-fill" style="width:${offroadScore ?? 0}%;background:${scoreColor(offroadScore)};"></div>
                  </div>
                  <div class="sub-metric">${tr("Modder-index", "Mud index")}: <strong style="color:${escapeHtml(mudView.color)}">${mudView.score}/100</strong></div>
                  <p class="advice-text" style="margin-bottom:0;">${escapeHtml(buildOffroadExplanation(mudView, checks, wind, needsLights, loc, selectedSlotIdx))}</p>
                </div>

                <div class="card-subpanel">
                  <h2>
                    <span style="display:inline-flex;align-items:center;gap:0.45rem;"><span>🛣️ Onroad</span><button id="onroadInfoBtn" type="button" class="subtle-link-btn">${tr("Uitleg", "How it's scored")} ↗</button></span>
                    <span class="badge" style="background:${asphalt.color}">${asphalt.label}</span>
                  </h2>
                  <div class="big-score">${onroadScore !== null ? onroadScore : "—"}<span>${onroadScore !== null ? ` / 100` : ""} (${durLabel}) · <strong style="color:${scoreColor(onroadScore)};font-weight:700;">${scoreLabel(onroadScore)}</strong></span></div>
                  <div class="meter-track">
                    <div class="meter-fill" style="width:${onroadScore ?? 0}%;background:${scoreColor(onroadScore)};"></div>
                  </div>
                  <div class="sub-metric">${tr("Wegdek", "Road surface")}: <strong style="color:${asphalt.color}">${asphalt.label}</strong></div>
                  <p class="advice-text" style="margin-bottom:0;">${escapeHtml(buildOnroadExplanation(loc, selectedSlotIdx, rideHours, asphalt, checks, wind, needsLights))}</p>
                </div>
              </div>
            </section>
          </div>
          <!-- WIND KAART -->
          <section class="card wind-card">
            <h2 style="align-items:flex-start;flex-wrap:nowrap;gap:0.5rem;">
              <span style="display:flex;flex-direction:column;gap:0.15rem;min-width:0;">
                <span>${tr("Wind &amp; Rugwind", "Wind &amp; Tailwind")} (${rideHours}${hUnit})</span>
                <span style="font-size:0.78rem;font-weight:500;text-transform:none;letter-spacing:0;">
                  <button id="beaufortInfoBtn" type="button" class="subtle-link-btn">${escapeHtml(beaufortShortName(wind.bft))} ↗</button>
                </span>
              </span>
              <span class="badge" style="background:#60a5fa;white-space:nowrap;flex-shrink:0;">${trCompass(wind.from_compass)} · ${wind.bft} Bft · ${wind.speed_kmh} ${kmhUnit}</span>
            </h2>
            <div class="compass-wrap">
              ${buildCompassSVG(wind)}
              <div class="compass-legend">
                <span><i class="dot" style="background:#f87171"></i>${tr("Vertrek", "Depart")}: <strong>${trCompass(wind.depart_compass)}</strong>${wind.wind_shifted ? "" : ` (${tr("tegenwind", "headwind")})`}</span>
                ${wind.has_return_forecast
                  ? `<span><i class="dot" style="background:#4ade80"></i>${tr("Terug", "Return")}: <strong>${trCompass(wind.return_compass)}</strong> (${tr("rugwind", "tailwind")})</span>`
                  : `<span><i class="dot" style="background:#6b7280"></i>${tr("Terug", "Return")}: ${tr("onbekend", "unknown")}</span>`}
              </div>
            </div>
            <p class="advice-text" style="margin:0.45rem 0 0.45rem;">${escapeHtml(wind.summary)}</p>
            <div class="stats-grid">
              <div class="stat-box">
                <div class="stat-label">${tr("Bij start", "At start")}</div>
                <div class="stat-value">${wind.bft} Bft (${wind.speed_kmh} ${kmhUnit})</div>
                <div style="font-size:0.74rem;color:var(--text-muted);margin-top:2px;">${tr("Stoten", "Gusts")}: ${kmhToBft(wind.gusts_kmh)} Bft (${wind.gusts_kmh} ${kmhUnit})</div>
              </div>
              <div class="stat-box">
                <div class="stat-label">${tr("Op terugweg", "On return leg")}${wind.has_return_forecast ? ` (+${wind.eff_wind_hours}${hUnit})` : ""}</div>
                ${wind.has_return_forecast ? `
       <div class="stat-value">${wind.return_bft} Bft (${wind.return_speed_kmh} ${kmhUnit})</div>
       <div style="font-size:0.74rem;color:var(--text-muted);margin-top:2px;">${tr("Stoten", "Gusts")}: ${kmhToBft(wind.return_gusts_kmh)} Bft (${wind.return_gusts_kmh} ${kmhUnit})</div>
       ` : `
       <div class="stat-value" style="color:var(--text-muted)">—</div>
       <div style="font-size:0.74rem;color:var(--text-muted);margin-top:2px;">${tr("Geen voorspelling", "No forecast")}</div>
       `}
              </div>
            </div>
            ${wind.wind_shift_note ? `<div class="alert-note">🧭 ${wind.wind_shift_note}</div>` : ""}
            ${wind.gust_warning ? (() => { const maxGust = wind.max_gust_kmh ?? wind.gusts_kmh; return `<div class="alert-note">💨 ${tr("Sterke windstoten", "Strong gusts")} (${kmhToBft(maxGust)} Bft · ${maxGust} ${kmhUnit}) — ${tr("pas op in open veld en bosranden.", "watch out in exposed areas and forest edges.")}</div>`; })() : ""}
            ${checks.severeCheck ? `<div class="alert-note" style="color:#fca5a5;font-weight:600;">${checks.severeCheck.text}</div>` : ""}
           ${checks.chillCheck ? `<div class="alert-note">${checks.chillCheck.text}</div>` : ""}
            ${(() => {
              const ev = evaluateWeatherPrefs({
                rainMm: (checks?.rainComplete && typeof checks?.rainTotal === "number" && Number.isFinite(checks.rainTotal)) ? checks.rainTotal : null,
                hasDrizzle: hasRideDrizzleHint(loc, selectedSlotIdx, Math.max(1, rideHours)),
                feelsC: typeof checks?.minApparent === "number" && Number.isFinite(checks.minApparent) ? checks.minApparent : null,
                bft: typeof checks?.maxWind === "number" && Number.isFinite(checks.maxWind) ? kmhToBft(checks.maxWind) : null,
                mudScore: typeof mudView?.score === "number" && Number.isFinite(mudView.score) ? mudView.score : null,
                daylightOk: checks.lightCheck?.missing ? null : !needsLights,
              });
              return ev.insufficient
                ? `<div class="alert-note">⚠️ ${tr("Onvoldoende gegevens om je weergrenzen te beoordelen", "Insufficient data to evaluate your weather limits")}</div>`
                : ev.ok
                  ? `<div class="alert-note" style="background:rgba(34,197,94,0.12);border-color:rgba(34,197,94,0.35);color:#166534;">✓ ${tr("Binnen jouw weergrenzen", "Within your weather limits")}</div>`
                  : `<div class="alert-note">⚠️ ${tr("Boven jouw grens", "Above your limit")}: ${escapeHtml(ev.reasons.join(", "))}</div>`;
            })()}
            ${garminRoutes.length ? `
       <details class="aq-details" style="margin-top:0.65rem;padding-top:0.65rem;">
       <summary class="aq-summary">
       <span>🗺️ ${tr("Routesuggestie uit Garmin", "Garmin route suggestion")} <span style="color:var(--text-muted);">(${rideHours}${hUnit} · ${trCompass(wind.depart_compass)})</span></span>
       <span class="aq-summary-toggle">${tr("Details", "Details")}</span>
       </summary>
       <div style="display:flex;flex-direction:column;gap:0.45rem;margin-top:0.55rem;">
       <div class="stat-box" style="display:flex;flex-direction:column;gap:1px;">
       <div class="stat-label">🌲 Offroad (Gravel ~${rideHours * 21} / MTB ~${rideHours * 17} km)</div>
         ${suggestedOffroad ? `
               <div style="font-size:0.86rem;line-height:1.3;">
                 <a href="#gpx-check" class="gpx-suggest-link" data-gpx-id="${escapeHtml(String(suggestedOffroad.route.id))}" data-gpx-bike="${escapeHtml(suggestedOffroad.route.type === "mtb" ? "mtb" : "gravel")}" data-gpx-name="${escapeHtml(suggestedOffroad.route.name)}" title="${tr("Open GPX Check voor deze rit", "Open GPX Check for this ride")}" style="color:var(--ok);font-weight:700;text-decoration:none;">🗺️ ${escapeHtml(suggestedOffroad.route.name)}</a>
                 <span style="font-size:0.74rem;color:var(--text-muted);">(${suggestedOffroad.route.type === "gravel" ? "Gravel" : "MTB"} · ${suggestedOffroad.route.distance_km} km · ${suggestedOffroad.route.elevation_m} ${tr("hm", "m elev.")} · ${tr("richting", "heading")} ${trCompass(suggestedOffroad.route.depart_compass)})</span>
               </div>
         ` : `<div style="font-size:0.78rem;color:var(--text-muted);">${tr(`Geen passende route (±10% afstand / richting ${wind.depart_compass})`, `No matching route (±10% distance / heading ${trCompass(wind.depart_compass)})`)}</div>`}
         </div>
         <div class="stat-box" style="display:flex;flex-direction:column;gap:1px;">
         <div class="stat-label">🛣️ Onroad (${tr("Weg", "Road")} ~${rideHours * 25} km)</div>
         ${suggestedOnroad ? `
               <div style="font-size:0.86rem;line-height:1.3;">
                 <a href="#gpx-check" class="gpx-suggest-link" data-gpx-id="${escapeHtml(String(suggestedOnroad.route.id))}" data-gpx-bike="road" data-gpx-name="${escapeHtml(suggestedOnroad.route.name)}" title="${tr("Open GPX Check voor deze rit", "Open GPX Check for this ride")}" style="color:var(--accent);font-weight:700;text-decoration:none;">🗺️ ${escapeHtml(suggestedOnroad.route.name)}</a>
                 <span style="font-size:0.74rem;color:var(--text-muted);">(${tr("Weg", "Road")} · ${suggestedOnroad.route.distance_km} km · ${suggestedOnroad.route.elevation_m} ${tr("hm", "m elev.")} · ${tr("richting", "heading")} ${trCompass(suggestedOnroad.route.depart_compass)})</span>
               </div>
         ` : `<div style="font-size:0.78rem;color:var(--text-muted);">${tr(`Geen passende route (±10% afstand / richting ${wind.depart_compass})`, `No matching route (±10% distance / heading ${trCompass(wind.depart_compass)})`)}</div>`}
         </div>
         </div>
         </details>
         ` : ""}
          </section>

          <!-- KLEDING, UITRUSTING & VOEDING (1 RUSTIGE KAART MET PLATTE LIJSTEN) -->
          <section class="card gear-card">
            <div class="gear-group">
              <div class="gear-group-head">
                <span>👕 ${tr("Kleding", "Clothing")}</span>
                <span class="badge" style="background:#60a5fa;text-transform:none;">${checks.minApparent !== null ? `${checks.minApparent.toFixed(1)}°C` : "—"} ${tr("gevoel", "feels like")}</span>
              </div>
              <ul class="gear-list">
                ${gearSections.clothing.map(item => `<li class="gear-item">${item}</li>`).join("")}
              </ul>
            </div>
            <div class="gear-group">
              <div class="gear-group-head">
                <span>🚲 ${tr("Uitrusting", "Gear")}</span>
              </div>
              <ul class="gear-list">
                ${gearSections.equipment.map(item => {
                  const colonIdx = item.indexOf(":");
                  if (item.startsWith("🛞 ") && colonIdx > 3) {
                    const lbl = item.slice("🛞 ".length, colonIdx).trim();
                    return `<li class="gear-item">🛞 <button id="tyrePressureBtn" type="button" class="subtle-link-btn" style="font-size:inherit;font-weight:600;">${escapeHtml(lbl)} ↗</button></li>`;
                  }
                  return `<li class="gear-item">${item}</li>`;
                }).join("")}
              </ul>
            </div>
            <div class="gear-group">
              <div class="gear-group-head">
                <span>🍌 ${tr("Eten &amp; drinken", "Food &amp; drink")}</span>
                <span style="font-weight:400;text-transform:none;">${rideHours}${hUnit} ${tr("rit", "ride")}</span>
              </div>
              <ul class="gear-list">
                ${gearSections.nutrition.map(item => `<li class="gear-item">${item}</li>`).join("")}
              </ul>
            </div>
          </section>
        </div>

        <!-- 5-DAAGSE WEEKOVERZICHT -->
        ${dailyList.length ? `
         <section class="card">
         <h2>
         <span>📅 ${tr("Weekoverzicht (komende 5 dagen)", "5-day outlook")}</span>
         <span style="font-size:0.82rem;font-weight:400;color:var(--text-muted)">${tr("Klik op een dag om naar het beste uur te springen", "Click a day to jump to the best hour")}</span>
         </h2>
         <div class="forecast-grid">
         ${dailyList.map(d => {
           const slotIdx = d._slotIdx;
           const isBest = d._best === bestDayScore && bestDayScore >= 50;
           const offSc = d._off;
           const onSc = d._on;
           const wKmh = d.wind_speed_kmh != null ? " · " + Math.round(d.wind_speed_kmh) + " " + kmhUnit : "";
           const bestHmStr = typeof d.best_time === "string" && d.best_time.length >= 16 ? d.best_time.slice(11, 16) : "—";
           const compassStr = d.depart_compass ? trCompass(d.depart_compass) : "—";
           const bftStr = d.wind_bft != null ? `${d.wind_bft} Bft${wKmh}` : "—";
           const mudCol = escapeHtml(d.mud_color || "#9ca3af");
           return `
                <button type="button" class="day-card ${slotIdx >= 0 ? "clickable" : ""} ${d.date === (slot?.time || "").slice(0, 10) ? "active" : ""}" data-day-slot="${slotIdx}" data-day-dur="${d._dur ?? ""}">
                  <div class="day-top">
                    <span>${formatDayName(d.date)}</span>
                    <span style="display:inline-flex;align-items:center;gap:4px;">
                      ${d._noWindow ? `<span class="day-score" style="background:#3f3f46;color:#d4d4d8;">—</span>` : `
           <span class="day-score" style="background:${scoreColor(offSc ?? 0)}" title="Offroad score">🌲 ${offSc ?? "—"}</span>
           <span class="day-score" style="background:${scoreColor(onSc ?? 0)}" title="Onroad score">🛣️ ${onSc ?? "—"}</span>
           ${isBest ? `<span style="color:var(--ok);font-weight:700;font-size:0.86rem;line-height:1;" title="${tr("Beste fietsdag", "Best ride day")}">✓</span>` : ""}
           `}
                    </span>
                  </div>
                  <div>${escapeHtml(d.weather?.icon || "")} ${(typeof d.temp_min_c === "number" && Number.isFinite(d.temp_min_c) && typeof d.temp_max_c === "number" && Number.isFinite(d.temp_max_c)) ? `${Math.round(d.temp_min_c)}° / <strong>${Math.round(d.temp_max_c)}°C</strong>` : "—"} · 💧 ${(typeof d.precip_sum_mm === "number" && Number.isFinite(d.precip_sum_mm)) ? (d.precip_complete === false ? `~${d.precip_sum_mm} mm*` : `${d.precip_sum_mm} mm`) : "—"}</div>
                  <div style="font-size:0.78rem;color:var(--text-muted)">${tr("Modder", "Mud")}: <strong style="color:${mudCol}">${d.mud_score}</strong> (${escapeHtml(trMudLabel(d.mud_score, d.mud_label || ""))})</div>
                  <div class="day-mud-bar"><div class="day-mud-fill" style="width:${d.mud_score}%;background:${mudCol}"></div></div>
                  <div style="font-size:0.76rem;color:var(--text-muted)">${d._noWindow ? tr("Geen geschikt daglicht-venster", "No suitable daylight window") : `Best: ${bestHmStr} · ${tr("Vertrek", "Depart")} ${compassStr} (${bftStr})${d.dry_hours > 0 ? ` · <strong style="color:#4ade80">${d.dry_hours}${hUnit} ${tr("droog", "dry")}</strong>` : ""}`}</div>
                </button>
                  `;
         }).join("")}
         </div>
         </section>
         ` : ""}
         `;

         const newSlotBar = document.getElementById("slotBar");
         if (newSlotBar) {
           newSlotBar.scrollLeft = prevSlotScroll;
           if (scrollActiveIntoView) {
             const activeBtn = newSlotBar.querySelector(".slot-btn.active");
             if (activeBtn) {
               activeBtn.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
             }
           }
         }

         document.querySelectorAll(".slot-btn").forEach(btn => {
           btn.addEventListener("click", () => {
             selectedSlotIdx = Number(btn.dataset.idx);
             render();
             const nextSlotBtn = document.querySelector(`.slot-btn[data-idx="${selectedSlotIdx}"]`);
             if (nextSlotBtn && typeof nextSlotBtn.focus === "function") {
               nextSlotBtn.focus({ preventScroll: true });
             }
           });
         });

         document.querySelectorAll(".aq-toggle-btn").forEach(btn => {
           btn.addEventListener("click", () => {
             const panel = document.getElementById(btn.dataset.aqPanel);
             if (!panel) return;
             const willOpen = panel.hidden;
             panel.hidden = !willOpen;
             btn.setAttribute("aria-expanded", String(willOpen));
           });
         });

         const durSelect = document.getElementById("durSelect");
         if (durSelect) {
           durSelect.addEventListener("change", () => {
             rideHours = Number(durSelect.value);
             safeSetStorage(DURATION_KEY, String(rideHours));
             render();
           });
         }

         document.querySelectorAll(".day-card.clickable").forEach(btn => {
           btn.addEventListener("click", () => {
             const idx = Number(btn.dataset.daySlot);
             const dur = Number(btn.dataset.dayDur);
             if (idx >= 0) {
               selectedSlotIdx = idx;
               if ([1, 2, 3, 4, 5, 6, 7, 8].includes(dur) && dur !== rideHours) {
                 rideHours = dur;
                 safeSetStorage(DURATION_KEY, String(rideHours));
               }
               render(true);
               window.scrollTo({ top: 0, behavior: "smooth" });
             }
           });
         });

         document.querySelectorAll(".jump-best-btn").forEach(btn => {
           btn.addEventListener("click", () => {
             const idx = Number(btn.dataset.bestIdx);
             const dur = Number(btn.dataset.bestDur);
             if (Number.isInteger(idx) && idx >= 0) {
               selectedSlotIdx = idx;
               if ([1, 2, 3, 4, 5, 6, 7, 8].includes(dur) && dur !== rideHours) {
                 rideHours = dur;
                 safeSetStorage(DURATION_KEY, String(rideHours));
               }
               render(true);
             }
           });
         });

         const rainModelsBtn = document.getElementById("rainModelsBtn");
         if (rainModelsBtn) {
           rainModelsBtn.addEventListener("click", () => {
             openRainModelsModal(loc, selectedSlotIdx, rainAheadCount, rideHours);
           });
         }
         document.getElementById("beaufortInfoBtn")?.addEventListener("click", () => {
           openBeaufortModal(wind.bft);
         });
         document.getElementById("tyrePressureBtn")?.addEventListener("click", () => {
           openTyrePressureModal(loc, selectedSlotIdx, rideHours, asphalt, mudView, checks);
         });
         document.getElementById("offroadInfoBtn")?.addEventListener("click", () => {
           openScoreInfoModal("offroad", loc, selectedSlotIdx, rideHours);
         });
         document.getElementById("onroadInfoBtn")?.addEventListener("click", () => {
           openScoreInfoModal("onroad", loc, selectedSlotIdx, rideHours);
         });
     }

         function openRainModelsModal(loc, startIdx, count, hours) {
           const modal = document.getElementById("rainModelsModal");
           const titleEl = document.getElementById("rainModelsTitle");
           const bodyEl = document.getElementById("rainModelsBody");
           if (!modal || !bodyEl) return;

           const rows = loc.slots.slice(startIdx, startIdx + count);
           const hasBuienradar = rows.some(s => s.precip_models && s.precip_models.buienradar !== undefined);
           const hasRadar = rows.some(s => s.precip_models && s.precip_models.radar !== undefined);

           const hasGlobalModels = rows.some(s => s.precip_models && (s.precip_models.gfs !== undefined || s.precip_models.gem !== undefined));
           const cols = hasGlobalModels
                      ? [
                        { key: "gfs", label: "NOAA GFS" },
                        { key: "icon", label: "ICON" },
                        { key: "ecmwf", label: "ECMWF" },
                        { key: "gem", label: "GEM" }
                      ]
                      : [
                        { key: "knmi", label: "KNMI" },
                        { key: "arome", label: "AROME" },
                        { key: "icon", label: "ICON-EU" },
                        { key: "ecmwf", label: "ECMWF" }
                      ];
           if (hasBuienradar) cols.push({ key: "buienradar", label: "Buienradar" });
           if (hasRadar) cols.push({ key: "radar", label: tr("Radar 2u", "Radar 2h") });

           const fmtCell = (val) => {
             if (val === undefined || val === null) return `<td class="rain-cell-zero">—</td>`;
             const num = Number(val);
             const cls = num >= 2 ? "rain-cell-high" : num >= 0.8 ? "rain-cell-med" : num > 0 ? "rain-cell-low" : "rain-cell-zero";
             const txt = num > 0 ? num.toFixed(num < 0.1 ? 2 : 1) : "0.0";
             return `<td class="${cls}">${txt}</td>`;
           };

           titleEl.textContent = `📊 ${tr("Neerslagmodellen & radar", "Rain models & radar")} · ${loc.name}`;
           const hasCoords = typeof loc.lat === "number" && Number.isFinite(loc.lat) && typeof loc.lon === "number" && Number.isFinite(loc.lon);
           const radarLinksHtml = `
             <div class="modal-radar-links">
               <span class="modal-radar-label">${tr("Externe neerslagradars:", "External rain radars:")}</span>
               ${(hasCoords && loc.lat >= 49.45 && loc.lat <= 51.55 && loc.lon >= 2.50 && loc.lon <= 6.45) ? `<a href="https://www.meteo.be/nl/weer/waarnemingen/neerslagradar" target="_blank" rel="noopener noreferrer" class="action-chip-btn" style="color:var(--accent);">📡 KMI ↗</a>` : ""}
               ${(hasCoords && loc.lat >= 49.4 && loc.lat <= 53.6 && loc.lon >= 2.5 && loc.lon <= 7.3) ? (() => {
                 const isBe = loc.lat <= 51.55 && loc.lon <= 6.45;
                 const nearGrim = Math.abs(loc.lat - 50.934) < 0.04 && Math.abs(loc.lon - 4.372) < 0.06;
                 const brUrl = nearGrim ? "https://www.buienradar.be/weer/Grimbergen/BE/2797114" : (isBe ? "https://www.buienradar.be/" : "https://www.buienradar.nl/");
                 return `<a href="${brUrl}" target="_blank" rel="noopener noreferrer" class="action-chip-btn" style="color:#60a5fa;">🌤️ Buienradar ↗</a><a href="https://www.buienradar.nl/neerslag/motregenradar" target="_blank" rel="noopener noreferrer" class="action-chip-btn" style="color:#a78bfa;">🌦️ ${tr("Motregen", "Drizzle")} ↗</a>`;
               })() : ""}
               <a href="https://www.rainviewer.com/map.html${hasCoords ? `?loc=${encodeURIComponent(String(loc.lat))},${encodeURIComponent(String(loc.lon))},10&oC=1&oF=1&c=3&o=83&layer=radar` : ""}" target="_blank" rel="noopener noreferrer" class="action-chip-btn" style="color:#38bdf8;">🌧️ Radar ↗</a>
             </div>
               `;
           if (!rows.some(s => s.precip_models)) {
             bodyEl.innerHTML = `<p class="modal-note">${tr("Geen per-model regenwaarden beschikbaar in de huidige dataset. Vernieuw na de volgende backend-update.", "No per-model rain data available in the current dataset yet. Refresh after the next backend update.")}</p>${radarLinksHtml}`;
           } else {
             bodyEl.innerHTML = `
               <div class="models-table-wrap">
                 <table class="models-table">
                   <thead>
                     <tr>
                       <th>${tr("Uur", "Hour")}</th>
                       ${cols.map(c => `<th>${escapeHtml(c.label)}</th>`).join("")}
                  <th style="border-left:1px solid #3a3a3a;color:var(--text-primary);">${tr("Consensus", "Consensus")}</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map((s, idx) => {
                  const pm = s.precip_models || {};
                  const inRide = idx >= 1 && idx <= hours;
                  const hm = s.time.slice(11, 16);
                  const hasCons = typeof s.precip_mm === "number" && Number.isFinite(s.precip_mm);
                  const cons = hasCons ? s.precip_mm : 0;
                  const consCls = !hasCons ? "rain-cell-zero" : cons >= 2 ? "rain-cell-high" : cons >= 0.8 ? "rain-cell-med" : cons > 0 ? "rain-cell-low" : "rain-cell-zero";
                  const consTxt = hasCons ? cons.toFixed(cons > 0 && cons < 0.1 ? 2 : 1) : "—";
                  return `
             <tr class="${inRide ? "in-ride-row" : ""}">
             <td>${hm}${inRide ? " 🚴" : ""}</td>
             ${cols.map(c => fmtCell(pm[c.key])).join("")}
             <td class="consensus-col ${consCls}">${consTxt}</td>
             </tr>
             `;
                }).join("")}
              </tbody>
            </table>
          </div>
          <p class="modal-note">
            ${tr(
              "Waarden in mm/u. Consensus = mediaan van de beschikbare modellen (filtert uitschieters weg). Bij actieve neerslag krijgt de live 2u-radar voorrang. Groene rijen vallen binnen je geselecteerde ritduur.",
              "Values in mm/h. Consensus = median of available models (filters single-model outliers). During active rain, the live 2h radar takes precedence. Highlighted rows fall within your selected ride duration."
            )}
          </p>
          ${(() => {
            const kmi = loc.kmi_obs;
            if (!kmi || !kmi.station) return "";
            const hU = isEn() ? "h" : "u";
            const parts = [];
            if (typeof kmi.precip_1h_mm === "number") parts.push(`${kmi.precip_1h_mm.toFixed(1)} ${tr("mm/u", "mm/h")}`);
            if (typeof kmi.precip_24h_mm === "number") parts.push(`${kmi.precip_24h_mm.toFixed(1)} mm/24${hU}`);
            if (typeof kmi.humidity_pct === "number") parts.push(`${kmi.humidity_pct}% ${tr("luchtvochtigheid", "humidity")}`);
            if (typeof kmi.soil_temp_5cm_c === "number") parts.push(`${tr("bodem 5cm", "soil 5cm")} ${kmi.soil_temp_5cm_c.toFixed(1)}°C`);
            return `<p class="modal-note" style="margin-top:0.55rem;padding-top:0.55rem;border-top:1px solid rgba(255,255,255,0.08);">📡 <strong>${tr("KMI-grondmeting", "RMI ground observation")} (${escapeHtml(kmi.station)}${typeof kmi.distance_km === "number" ? `, ${kmi.distance_km} km` : ""}):</strong> ${parts.join(" · ")}. ${tr("Echte KMI-regenmetingen (48u) sturen de modderindex en wegdekstatus bij.", "Real KMI/RMI rain gauge measurements (48h) refine mud & road wetness.")}</p>`;
          })()}
          ${radarLinksHtml}
            `;
           }
           modal.classList.add("open");
         }

         function closeRainModelsModal() {
           const modal = document.getElementById("rainModelsModal");
           if (modal) modal.classList.remove("open");
         }

         function closeScoreInfoModal() {
           const modal = document.getElementById("scoreInfoModal");
           if (modal) modal.classList.remove("open");
         }

         function buildScoreDetailsSubView(mode, loc, startIdx, hours, winSlots, rows, activeScore, offScore, onScore) {
           const isOff = mode === "offroad";
           const hU = isEn() ? "h" : "u";
           const kmhU = isEn() ? "km/h" : "km/u";
           const secHdr = (txt) => `<div style="font-size:0.78rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);margin:0.85rem 0 0.35rem;">${escapeHtml(txt)}</div>`;

           // 1. Hour-by-hour inputs + core physical model breakdown
           let hourlyHtml = "";
           if (!isOff) {
             const statuses = winSlots.map(s => ({ slot: s, st: computeAsphaltStatus(s) }));
             const worstEntry = statuses.reduce((w, cur) => (cur.st.penalty > w.st.penalty ? cur : w), statuses[0]);
             const wb = worstEntry?.st?.breakdown;
             const worstHm = worstEntry?.slot?.time ? worstEntry.slot.time.slice(11, 16) : "";
             hourlyHtml = `
               ${secHdr(tr("1. Wegdek & droogmodel per uur", "1. Road surface & drying model per hour"))}
               <div style="overflow-x:auto;margin-bottom:0.65rem;">
                 <table class="beaufort-table">
                   <thead>
                     <tr>
                       <th>${tr("Uur", "Hour")}</th>
                       <th>T / RV</th>
                       <th>${tr("Zon / Wind", "Sun / Wind")}</th>
                       <th>WMO</th>
                       <th>P / r3 / r6 / r24</th>
                       <th>${tr("Wegdek", "Road")}</th>
                     </tr>
                   </thead>
                   <tbody>
                     ${statuses.map(({ slot: sl, st }) => {
                       const b = st.breakdown || {};
                       const isWorst = sl === worstEntry?.slot && st.penalty > 0;
                       const sHm = sl?.time ? sl.time.slice(11, 16) : "—";
                       const wmoTxt = b.wmo >= 0 ? String(b.wmo) : "—";
                       return `<tr class="${isWorst ? "in-ride-row" : ""}">
                         <td style="white-space:nowrap;font-weight:${isWorst ? "700" : "500"};">${escapeHtml(sHm)}${isWorst ? " ★" : ""}</td>
                         <td style="white-space:nowrap;">${Number(b.temp ?? 0).toFixed(1)}° / ${Math.round(b.hum ?? 0)}%</td>
                         <td style="white-space:nowrap;">${Math.round(b.solar ?? 0)} W/m² · ${Math.round(b.wind ?? 0)} ${kmhU}</td>
                         <td style="white-space:nowrap;">${escapeHtml(wmoTxt)}</td>
                         <td style="white-space:nowrap;">${Number(b.pNow ?? 0).toFixed(2)} / ${Number(b.r3 ?? 0).toFixed(1)} / ${Number(b.r6 ?? 0).toFixed(1)} / ${Number(b.r24 ?? 0).toFixed(1)}</td>
                         <td style="white-space:nowrap;font-weight:600;color:${st.color};">${escapeHtml(st.label)} (−${st.penalty})</td>
                       </tr>`;
                     }).join("")}
                   </tbody>
                 </table>
               </div>
               ${wb ? `<div style="border:1px solid var(--border);border-radius:10px;padding:0.55rem 0.7rem;background:rgba(148,163,184,0.06);font-size:0.78rem;line-height:1.5;margin-bottom:0.75rem;">
                 <div style="font-weight:700;margin-bottom:0.25rem;">${tr(`Bepalend uur (${worstHm})`, `Governing hour (${worstHm})`)}: ${escapeHtml(worstEntry.st.label)} (−${worstEntry.st.penalty})</div>
                 <div><code>dryRate = (${wb.solarTerm.toFixed(2)} + ${wb.windTerm.toFixed(2)}) × ${wb.tempFactor.toFixed(2)} × ${wb.humFactor.toFixed(2)} = ${wb.dryRate.toFixed(2)}</code></div>
                 <div><code>effR3 = max(0, ${wb.r3.toFixed(2)} − 0.5 × ${wb.dryRate.toFixed(2)}) = ${wb.effR3.toFixed(2)} mm</code> · <code>effR6 = max(0, ${wb.r6.toFixed(2)} − ${wb.dryRate.toFixed(2)}) = ${wb.effR6.toFixed(2)} mm</code></div>
                 <div style="margin-top:0.2rem;color:var(--text-secondary);"><strong>${tr("Getriggerde regel", "Triggered rule")}:</strong> ${escapeHtml(wb.trigger)}${wb.fogPenalty > 0 ? ` · ${tr("Mist", "Fog")} (${Math.round(wb.vis)} m): −${wb.fogPenalty}` : ""}</div>
               </div>` : ""}
             `;
           } else {
             const worstMudSlot = winSlots.reduce((best, s) => ((s?.mud?.score ?? 0) > (best?.mud?.score ?? -1) ? s : best), winSlots[0]);
             const m = worstMudSlot?.mud;
             const mb = m?.breakdown;
             const worstHm = worstMudSlot?.time ? worstMudSlot.time.slice(11, 16) : "";
             const subSum = mb ? (Number(mb.rain_pts || 0) + Number(mb.soil_pts || 0) + Number(mb.drizzle_pts || 0) + Number(mb.fresh_pts || 0) + Number(mb.winter_pts || 0)).toFixed(1) : "0.0";
             const soilLbl = trSoil(m?.soil_type || "zandleem");
             hourlyHtml = `
               ${secHdr(tr("1. Modder-index & invoer per uur", "1. Mud Index & inputs per hour"))}
               <div style="overflow-x:auto;margin-bottom:0.65rem;">
                 <table class="beaufort-table">
                   <thead>
                     <tr>
                       <th>${tr("Uur", "Hour")}</th>
                       <th>${tr("Modder", "Mud")}</th>
                       <th>${tr("Bodemvocht", "Soil moist.")}</th>
                       <th>r6 / r48 / r7d</th>
                       <th>ET₀ 48u</th>
                       <th>P / ${tr("Wind", "Wind")} / ${tr("Gevoel", "Feels")}</th>
                     </tr>
                   </thead>
                   <tbody>
                     ${winSlots.map(sl => {
                       const sm = sl?.mud || {};
                       const isWorst = sl === worstMudSlot;
                       const sHm = sl?.time ? sl.time.slice(11, 16) : "—";
                       const smPct = Math.round((sm.soil_moisture ?? 0) * 100);
                       const pTxt = typeof sl?.precip_mm === "number" ? sl.precip_mm.toFixed(1) : "—";
                       const wTxt = Math.round(sl?.wind?.speed_kmh ?? 0);
                       const apTxt = typeof sl?.apparent_c === "number" ? `${sl.apparent_c.toFixed(1)}°` : "—";
                       return `<tr class="${isWorst ? "in-ride-row" : ""}">
                         <td style="white-space:nowrap;font-weight:${isWorst ? "700" : "500"};">${escapeHtml(sHm)}${isWorst ? " ★" : ""}</td>
                         <td style="white-space:nowrap;font-weight:600;">${sm.score ?? "—"}/100</td>
                         <td style="white-space:nowrap;">${smPct}%</td>
                         <td style="white-space:nowrap;">${Number(sm.rain_6h_mm ?? 0).toFixed(1)} / ${Number(sm.rain_48h_mm ?? 0).toFixed(1)} / ${Number(sm.rain_7d_mm ?? sm.rain_72h_mm ?? 0).toFixed(1)}</td>
                         <td style="white-space:nowrap;">${Number(sm.et0_48h_mm ?? 0).toFixed(1)} mm</td>
                         <td style="white-space:nowrap;">${pTxt} mm · ${wTxt} ${kmhU} · ${apTxt}</td>
                       </tr>`;
                     }).join("")}
                   </tbody>
                 </table>
               </div>
               ${(m && mb) ? `<div style="border:1px solid var(--border);border-radius:10px;padding:0.55rem 0.7rem;background:rgba(148,163,184,0.06);font-size:0.78rem;line-height:1.5;margin-bottom:0.75rem;">
                 <div style="font-weight:700;margin-bottom:0.25rem;">${tr(`Opbouw Modder-index (${worstHm})`, `Mud Index breakdown (${worstHm})`)}: ${m.score} / 100 (${escapeHtml(soilLbl)})</div>
                 <div>${tr("Gewogen 7d-regen − 0.75×ET₀", "Weighted 7d rain − 0.75×ET₀")}: <strong>+${mb.rain_pts}/48</strong> · ${tr("Bodemvocht", "Soil moisture")}: <strong>+${mb.soil_pts}/30</strong></div>
                 <div>${tr("Natte uren (36u)", "Wet hours (36h)")}: <strong>+${mb.drizzle_pts}/12</strong> (${mb.wet_hours_36h ?? 0} × 0.85) · ${tr("Verse regen (6u)", "Fresh rain (6h)")}: <strong>+${mb.fresh_pts}/8</strong>${Number(mb.winter_pts || 0) > 0 ? ` · ${tr("Winterbonus", "Winter boost")}: <strong>+${mb.winter_pts}</strong>` : ""}${Number(mb.thaw_pts || 0) > 0 ? ` · ${tr("Opdooi", "Thaw")}: <strong>+${mb.thaw_pts}</strong>` : ""}</div>
                 <div style="margin-top:0.2rem;"><code>modder = (${subSum}) × ${Number(mb.soil_factor ?? 1).toFixed(2)}${Number(mb.thaw_pts || 0) > 0 ? ` + ${mb.thaw_pts}` : ""} = ${m.score} / 100</code></div>
               </div>` : ""}
             `;
           }

           // 2. Ground & airport calibration sources (KMI + METAR + precipitation models)
           const kmi = loc?.kmi_obs;
           const metar = loc?.metar_obs;
           const calItems = [];
           if (kmi?.station) {
             calItems.push(`<li><strong>KMI ${escapeHtml(kmi.station)}</strong>${typeof kmi.distance_km === "number" ? ` (${kmi.distance_km} km)` : ""}: ${typeof kmi.precip_1h_mm === "number" ? `${kmi.precip_1h_mm.toFixed(1)} mm/${hU}` : "—"}, ${typeof kmi.precip_24h_mm === "number" ? `${kmi.precip_24h_mm.toFixed(1)} mm/24${hU}` : "—"}, ${typeof kmi.precip_48h_mm === "number" ? `${kmi.precip_48h_mm.toFixed(1)} mm/48${hU}` : "—"}, ${typeof kmi.humidity_pct === "number" ? `${kmi.humidity_pct}% RV` : "—"}${typeof kmi.temp_c === "number" ? `, ${kmi.temp_c.toFixed(1)}°C` : ""}${typeof kmi.soil_temp_5cm_c === "number" ? `, ${tr("bodem 5cm", "soil 5cm")} ${kmi.soil_temp_5cm_c.toFixed(1)}°C` : ""} (${kmi.applied_hours ?? 0} ${tr("uren bijgestuurd", "hours adjusted")}).</li>`);
           }
           if (metar?.icao) {
             const wxTxt = metar.wx_string ? escapeHtml(metar.wx_string) : tr("geen neerslag gemeld", "no precipitation reported");
             const isMetarCur = metar.applied_current ?? metar.applied;
             const isMetarHist = metar.applied_history ?? false;
             const statusTxt = isMetarCur
               ? tr("toegepast op huidig uur", "applied to current hour")
               : isMetarHist
                 ? tr("toegepast op recente uren (droogmodel)", "applied to recent hours (drying model)")
                 : tr("informatief", "informational");
             calItems.push(`<li><strong>METAR ${escapeHtml(metar.icao)}${metar.station ? ` (${escapeHtml(metar.station)})` : ""}</strong>${typeof metar.distance_km === "number" ? ` (${metar.distance_km} km)` : ""}: <code>${wxTxt}</code> · ${metar.wet_reports_3h ?? 0} ${tr("natte berichten", "wet reports")} / ${metar.wet_hours_3h ?? 0}${hU} · WMO ${metar.wmo_code ?? "—"}${typeof metar.temp_c === "number" && typeof metar.dewp_c === "number" ? ` · ${metar.temp_c}°C / ${tr("dauwpunt", "dewpoint")} ${metar.dewp_c}°C` : ""} (${statusTxt}).</li>`);
           }
           const modelKeys = ["knmi", "arome", "icon", "ecmwf", "radar"];
           const modelSummary = winSlots.map(sl => {
             const pm = sl?.precip_models;
             if (!pm || typeof pm !== "object") return null;
             const sHm = sl?.time ? sl.time.slice(11, 16) : "";
             const parts = modelKeys.filter(k => typeof pm[k] === "number").map(k => `${k.toUpperCase()} ${pm[k].toFixed(2)}`);
             return parts.length ? `${sHm}: ${parts.join(" · ")}` : null;
           }).filter(Boolean);
           if (modelSummary.length) {
             calItems.push(`<li><strong>${tr("Weermodellen (mm/u)", "Weather models (mm/h)")}:</strong><div style="font-size:0.74rem;color:var(--text-muted);margin-top:0.15rem;">${modelSummary.map(s => escapeHtml(s)).join("<br>")}</div></li>`);
           }
           const calHtml = calItems.length
             ? `${secHdr(tr("2. Meetbronnen & weermodellen", "2. Observations & weather models"))}<ul style="margin:0 0 0.75rem 1.1rem;padding:0;font-size:0.78rem;line-height:1.5;display:flex;flex-direction:column;gap:0.3rem;">${calItems.join("")}</ul>`
             : "";

           // 3. Full window sum + caps
           const sumHtml = `
             ${secHdr(tr("3. Volledige venstersom & plafonds", "3. Full window sum & caps"))}
             <div style="overflow-x:auto;margin-bottom:0.75rem;">
               <table class="beaufort-table">
                 <tbody>
                   ${rows.map(([lbl, val, detail]) => `<tr><td style="text-align:left;"><div>${escapeHtml(lbl)}</div>${detail ? `<div style="font-size:0.73rem;color:var(--text-muted);margin-top:0.08rem;">${escapeHtml(detail)}</div>` : ""}</td><td style="text-align:right;font-weight:600;white-space:nowrap;vertical-align:top;">${escapeHtml(val)}</td></tr>`).join("")}
                   <tr>
                     <td style="text-align:left;font-weight:700;">${tr("Eindscore", "Final score")}</td>
                     <td style="text-align:right;font-weight:700;white-space:nowrap;color:${scoreColor(activeScore)};">${activeScore !== null ? `${activeScore} / 100 · ` : ""}${escapeHtml(scoreLabel(activeScore))}</td>
                   </tr>
                 </tbody>
               </table>
             </div>
           `;

           const docsUrl = isEn()
             ? "https://github.com/foobar66/RideCheck-PWA/blob/main/docs/SCORING.md"
             : "https://github.com/foobar66/RideCheck-PWA/blob/main/docs/SCORING.nl.md";

           return `
             <div style="display:flex;gap:0.45rem;margin-bottom:0.65rem;align-items:center;">
               <button type="button" class="score-back-btn" style="padding:0.4rem 0.65rem;border-radius:8px;border:1px solid var(--border);background:transparent;color:var(--text);font-weight:600;font-size:0.8rem;cursor:pointer;white-space:nowrap;">← ${tr("Terug", "Back")}</button>
               <button type="button" class="score-tab-btn" data-mode="offroad" style="flex:1;padding:0.4rem 0.5rem;border-radius:8px;border:1px solid ${isOff ? "var(--accent)" : "var(--border)"};background:${isOff ? "rgba(56,189,248,0.14)" : "transparent"};color:var(--text);font-weight:600;font-size:0.8rem;cursor:pointer;">🌲 Offroad (${offScore !== null ? `${offScore}/100` : "—"})</button>
               <button type="button" class="score-tab-btn" data-mode="onroad" style="flex:1;padding:0.4rem 0.5rem;border-radius:8px;border:1px solid ${!isOff ? "var(--accent)" : "var(--border)"};background:${!isOff ? "rgba(56,189,248,0.14)" : "transparent"};color:var(--text);font-weight:600;font-size:0.8rem;cursor:pointer;">🛣️ Onroad (${onScore !== null ? `${onScore}/100` : "—"})</button>
             </div>
             ${hourlyHtml}
             ${calHtml}
             ${sumHtml}
             <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;padding-top:0.45rem;border-top:1px solid var(--border);">
               <button type="button" class="score-back-btn" style="padding:0.4rem 0.7rem;border-radius:8px;border:1px solid var(--border);background:transparent;color:var(--text);font-weight:600;font-size:0.8rem;cursor:pointer;">← ${tr("Terug naar overzicht", "Back to summary")}</button>
               <a href="${docsUrl}" target="_blank" rel="noopener noreferrer" style="font-size:0.78rem;color:var(--accent);text-decoration:none;font-weight:600;">${tr("Volledige methodologie (GitHub) ↗", "Full methodology (GitHub) ↗")}</a>
             </div>
           `;
         }

         function openScoreInfoModal(mode, loc, startIdx, hours, view = "summary") {
           const modal = document.getElementById("scoreInfoModal");
           const titleEl = document.getElementById("scoreInfoTitle");
           const bodyEl = document.getElementById("scoreInfoBody");
           if (!modal || !bodyEl || !loc) return;

           const isOff = mode === "offroad";
           const isDetails = view === "details";
           const hU = isEn() ? "h" : "u";
           const endIdx = Math.min(loc.slots.length, startIdx + hours);
           const winSlots = loc.slots.slice(startIdx, endIdx);
           const slot = loc.slots[startIdx];
           const hm = slot?.time ? slot.time.slice(11, 16) : "";
           const effH = winSlots.length;
           const durLbl = effH < hours ? `${effH}/${hours}${hU} · ${tr("voorlopig", "provisional")}` : `${hours}${hU}`;

           const offScore = computeOffroadRideScore(loc, startIdx, hours);
           const onScore = computeOnroadRideScore(loc, startIdx, hours);
           const activeScore = isOff ? offScore : onScore;

           if (titleEl) {
             const baseTitle = isOff
               ? `🌲 ${tr("Offroad-scoring & kwalificatie", "Offroad scoring & rating")}`
               : `🛣️ ${tr("Onroad-scoring & kwalificatie", "Onroad scoring & rating")}`;
             titleEl.textContent = isDetails
               ? `${baseTitle} · ${tr("Details", "Details")} · ${hm} (${durLbl})`
               : `${baseTitle} · ${hm} (${durLbl})`;
           }

           const details = isOff
             ? computeOffroadScoreDetails(loc, startIdx, hours)
             : computeOnroadScoreDetails(loc, startIdx, hours);
           const rows = [...details.rows];
           if (activeScore !== null && details.score !== null && details.score !== activeScore) {
             rows.push([tr("Backend-afstemming (cached dataset)", "Backend calibration (cached dataset)"), `${activeScore - details.score >= 0 ? "+" : "−"}${Math.abs(activeScore - details.score)}`]);
           }

           if (isDetails) {
             bodyEl.innerHTML = buildScoreDetailsSubView(mode, loc, startIdx, hours, winSlots, rows, activeScore, offScore, onScore);
             bodyEl.querySelectorAll(".score-tab-btn").forEach(btn => {
               btn.addEventListener("click", () => openScoreInfoModal(btn.dataset.mode, loc, startIdx, hours, "details"));
             });
             bodyEl.querySelectorAll(".score-back-btn").forEach(btn => {
               btn.addEventListener("click", () => openScoreInfoModal(mode, loc, startIdx, hours, "summary"));
             });
             bodyEl.scrollTop = 0;
             modal.classList.add("open");
             return;
           }

           const scaleRows = isOff ? [
             ["90–100", tr("Uitstekend", "Excellent"), scoreColor(95), tr("Ondergrond al een periode 100% droog; rustig en ideaal offroad-weer.", "Trails 100% dry for an extended period; calm and ideal offroad weather.")],
             ["80–89", tr("Zeer goed", "Very good"), scoreColor(85), tr("Heel mooi weer, volledig droge ondergrond, met hoogstens een kleine kanttekening.", "Great weather, completely dry trails, with at most a minor caveat.")],
             ["60–79", tr("Goed", "Good"), scoreColor(70), tr("Droog weer, ondergrond bijna opgedroogd, hier en daar een plas waar je makkelijk omheen kan.", "Dry weather, trails nearly dried out, an occasional puddle easy to ride around.")],
             ["40–59", tr("Matig", "Fair"), scoreColor(50), tr("Actieve regen, modder/plassen of stevige wind; regenjas/spatbord aanbevolen.", "Active rain, mud/puddles or strong wind; shell/mudguards recommended.")],
             ["20–39", tr("Slecht", "Poor"), scoreColor(30), tr("Zware modder, veel regen, harde windstoten of ijzelkans.", "Heavy mud, significant rain, strong gusts or ice risk.")],
             ["0–19", tr("Zeer slecht", "Very poor"), scoreColor(10), tr("Afgeraden om te fietsen.", "Not recommended for riding.")],
           ] : [
             ["90–100", tr("Uitstekend", "Excellent"), scoreColor(95), tr("Droog, rustig en ideaal fietsweer.", "Dry, calm and ideal cycling conditions.")],
             ["80–89", tr("Zeer goed", "Very good"), scoreColor(85), tr("Heel mooi weer met hoogstens een kleine kanttekening.", "Great conditions with at most a minor caveat.")],
             ["60–79", tr("Goed", "Good"), scoreColor(70), tr("Goed fietsbaar; let op nat/vochtig wegdek of wind.", "Good to ride; mind damp/wet roads or wind.")],
             ["40–59", tr("Matig", "Fair"), scoreColor(50), tr("Actieve regen, nat wegdek of stevige wind; regenjas/spatbord aanbevolen.", "Active rain, wet roads or strong wind; shell/mudguards recommended.")],
             ["20–39", tr("Slecht", "Poor"), scoreColor(30), tr("Veel regen, harde windstoten of ijzelkans.", "Significant rain, strong gusts or ice risk.")],
             ["0–19", tr("Zeer slecht", "Very poor"), scoreColor(10), tr("Afgeraden om te fietsen.", "Not recommended for riding.")],
           ];

           const howText = isOff
                         ? tr(
                           "De Offroad-score vertrekt op 100 en weegt vooral de fysieke modder-index (7-daagse gewogen regen minus 48u verdamping ET₀, bodemvocht 0–7 cm, grondsoort en vorst/opdooi), aangevuld met voorspelde regen tijdens de rit, wind, koude en daglicht. In België sturen echte KMI-grondmetingen van de voorbije 24–48u de modder-index bij (terugblik, terwijl de ritregen uit de weermodellen komt).",
                           "The Offroad score starts at 100 and is driven primarily by the physical Mud Index (7-day weighted rain minus 48h evapotranspiration ET₀, 0–7 cm soil moisture, soil type and frost/thaw), plus forecast ride rain, wind, cold and daylight. In Belgium, real KMI/RMI rain gauge observations from the past 24–48h refine the Mud Index (measured history, while ride rain comes from the forecast models)."
                         )
                         : tr(
                           "De Onroad-score vertrekt op 100 en beoordeelt eerst het slechtste wegdek tijdens je rit (Droog 0, Licht vochtig −10/−14, Nat −32, Nat/plassen −40, IJzel −55; mist −6/−12) op basis van recente regen, zon, wind, temperatuur en luchtvochtigheid. Bij ≥0.2 mm actieve regen tijdens de rit wordt de score begrensd op max 58 (Matig). In België en de Benelux verfijnen echte KMI-grondmetingen (laatste uur, 24u-totaal en actuele luchtvochtigheid) én luchthaven-METAR weerswaarnemingen (bv. fijne motregen die regenmeters en radar missen) de huidige wegdekstatus, terwijl de voorspelde regen tijdens je rit uit de weermodellen en 2u-radar komt.",
                           "The Onroad score starts at 100 and first evaluates the worst road surface during your ride (Dry 0, Damp −10/−14, Wet −32, Puddles −40, Icy −55; fog −6/−12) from recent rain, sun, wind, temperature and humidity. Active rain ≥0.2 mm during the ride caps the score at 58 (Fair). In Belgium and the Benelux, real KMI/RMI ground observations (past hour, 24h total and current humidity) and airport METAR present-weather reports (e.g. fine drizzle missed by rain gauges and radar) refine current road wetness, while forecast rain during your ride comes from the weather models and 2h radar."
                         );

           const worstMudSlot = isOff && winSlots.length
             ? winSlots.reduce((best, s) => ((s?.mud?.score ?? 0) > (best?.mud?.score ?? -1) ? s : best), winSlots[0])
             : null;
           const mudBd = worstMudSlot?.mud?.breakdown || null;
           const mudBdHtml = (isOff && mudBd && worstMudSlot?.mud) ? (() => {
             const m = worstMudSlot.mud;
             const smPct = Math.round((m.soil_moisture ?? 0.25) * 100);
             const r48 = Number(m.rain_48h_mm || 0).toFixed(1);
             const r7d = Number(m.rain_7d_mm ?? m.rain_72h_mm ?? 0).toFixed(1);
             const et48 = Number(m.et0_48h_mm || 0).toFixed(1);
             const soilLbl = trSoil(m.soil_type || "zandleem");
             const subSum = (Number(mudBd.rain_pts || 0) + Number(mudBd.soil_pts || 0) + Number(mudBd.drizzle_pts || 0) + Number(mudBd.fresh_pts || 0) + Number(mudBd.winter_pts || 0)).toFixed(1);
             const bdRows = [
               [tr("Gewogen regen (7d) − 0.75×ET₀", "Weighted rain (7d) − 0.75×ET₀"), `+${mudBd.rain_pts} / 48`, `${r48} mm/48u · ${r7d} mm/7d · ${et48} mm ${tr("verdamping/48u", "evap/48h")}`],
               [tr("Bodemvocht 0–9 cm", "Soil moisture 0–9 cm"), `+${mudBd.soil_pts} / 30`, `${smPct}% (${tr("schaal 18–40%", "scale 18–40%")})`],
               [tr("Natte uren / miezer (36u)", "Wet hours / drizzle (36h)"), `+${mudBd.drizzle_pts} / 12`, `${mudBd.wet_hours_36h ?? 0} × 0.85`],
               [tr("Verse regen (6u)", "Fresh rain (6h)"), `+${mudBd.fresh_pts} / 8`, `${Number(m.rain_6h_mm || 0).toFixed(1)} mm × 2.5`],
             ];
             if (Number(mudBd.winter_pts || 0) > 0) {
               bdRows.push([tr("Winter-verzadigingsbonus", "Winter saturation boost"), `+${mudBd.winter_pts}`, tr("bodem ≥35%, verdamping <1.5 mm, regen 48u ≥2 mm", "soil ≥35%, evap <1.5 mm, rain 48h ≥2 mm")]);
             }
             if (Number(mudBd.thaw_pts || 0) > 0) {
               bdRows.push([tr("Opdooimodder na nachtvorst", "Thaw mud after overnight frost"), `+${mudBd.thaw_pts}`, tr("vorst ≤0°C → dooi ≥1.5°C op natte bodem", "frost ≤0°C → thaw ≥1.5°C on wet soil")]);
             }
             return `<details style="margin-bottom:0.8rem;border:1px solid var(--border);border-radius:10px;padding:0.45rem 0.65rem;background:rgba(148,163,184,0.06);">
               <summary style="cursor:pointer;font-size:0.8rem;font-weight:600;color:var(--text);">▸ ${tr(`Opbouw Modder-index (${m.score}/100) - hoger is slechter`, `Mud Index breakdown (${m.score}/100) - higher is worse`)}</summary>
               <div style="overflow-x:auto;margin-top:0.45rem;">
                 <table class="beaufort-table">
                   <tbody>
                     ${bdRows.map(([l, v, d]) => `<tr><td style="text-align:left;"><div>${escapeHtml(l)}</div><div style="font-size:0.72rem;color:var(--text-muted);">${escapeHtml(d)}</div></td><td style="text-align:right;font-weight:600;white-space:nowrap;vertical-align:top;">${escapeHtml(v)}</td></tr>`).join("")}
                     <tr>
                       <td style="text-align:left;font-weight:700;">${tr(`Totaal × grondfactor (${soilLbl})`, `Total × soil factor (${soilLbl})`)}</td>
                       <td style="text-align:right;font-weight:700;white-space:nowrap;">${subSum} × ${Number(mudBd.soil_factor ?? 1).toFixed(2)}${Number(mudBd.thaw_pts || 0) > 0 ? ` + ${mudBd.thaw_pts}` : ""} → ${m.score} / 100</td>
                     </tr>
                   </tbody>
                 </table>
               </div>
             </details>`;
           })() : "";

           bodyEl.innerHTML = `
             <div style="display:flex;gap:0.45rem;margin-bottom:0.7rem;">
               <button type="button" class="score-tab-btn" data-mode="offroad" style="flex:1;padding:0.42rem 0.6rem;border-radius:8px;border:1px solid ${isOff ? "var(--accent)" : "var(--border)"};background:${isOff ? "rgba(56,189,248,0.14)" : "transparent"};color:var(--text);font-weight:600;font-size:0.82rem;cursor:pointer;">🌲 Offroad (${offScore !== null ? `${offScore}/100` : "—"})</button>
               <button type="button" class="score-tab-btn" data-mode="onroad" style="flex:1;padding:0.42rem 0.6rem;border-radius:8px;border:1px solid ${!isOff ? "var(--accent)" : "var(--border)"};background:${!isOff ? "rgba(56,189,248,0.14)" : "transparent"};color:var(--text);font-weight:600;font-size:0.82rem;cursor:pointer;">🛣️ Onroad (${onScore !== null ? `${onScore}/100` : "—"})</button>
             </div>
             <div style="font-size:0.78rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);margin-bottom:0.35rem;">${tr("Berekening voor deze rit", "Breakdown for this ride")}</div>
             <div style="overflow-x:auto;margin-bottom:0.8rem;">
               <table class="beaufort-table">
                 <tbody>
                   ${rows.map(([lbl, val, detail]) => `<tr><td style="text-align:left;"><div>${escapeHtml(lbl)}</div>${detail ? `<div style="font-size:0.73rem;color:var(--text-muted);margin-top:0.08rem;">${escapeHtml(detail)}</div>` : ""}</td><td style="text-align:right;font-weight:600;white-space:nowrap;vertical-align:top;">${escapeHtml(val)}</td></tr>`).join("")}
                   <tr>
                     <td style="text-align:left;font-weight:700;">${tr("Eindscore", "Final score")}</td>
                     <td style="text-align:right;font-weight:700;white-space:nowrap;color:${scoreColor(activeScore)};">${activeScore !== null ? `${activeScore} / 100 · ` : ""}${escapeHtml(scoreLabel(activeScore))}</td>
                   </tr>
                 </tbody>
               </table>
             </div>
             ${mudBdHtml}
             <div style="font-size:0.78rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);margin-bottom:0.35rem;">${tr("Kwalificatieschaal", "Rating scale")}</div>
             <div style="overflow-x:auto;margin-bottom:0.75rem;">
               <table class="beaufort-table">
                 <thead>
                   <tr>
                     <th>${tr("Score", "Score")}</th>
                     <th>${tr("Kwalificatie", "Rating")}</th>
                     <th>${tr("Betekenis", "Meaning")}</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${scaleRows.map(([rng, lbl, col, desc]) => `<tr><td style="text-align:center;white-space:nowrap;font-weight:700;color:${col};">${rng}</td><td style="text-align:left;white-space:nowrap;font-weight:700;color:${col};">${escapeHtml(lbl)}</td><td style="text-align:left;color:var(--text-secondary);">${escapeHtml(desc)}</td></tr>`).join("")}
                 </tbody>
               </table>
             </div>
             <p class="modal-note" style="margin-top:0;">${escapeHtml(howText)}</p>
             <p class="modal-note" style="margin-top:0.5rem;">${escapeHtml(tr(
               "In de praktijk kom je op 0/100 uit bij extreme combinaties: bv. Offroad met zware modder + flinke regen + harde wind/stoten, of Onroad bij ijzel (−55) of nat/plassen (−40) + regen + harde wind/stoten + koude/donker.",
               "In practice, 0/100 is reached under extreme combinations: e.g. Offroad with heavy mud + significant rain + strong wind/gusts, or Onroad with ice (−55) or puddles (−40) + rain + strong wind/gusts + cold/darkness."
             ))}</p>
             <div style="display:flex;justify-content:flex-end;margin-top:0.75rem;padding-top:0.5rem;border-top:1px solid var(--border);">
               <button type="button" class="score-details-btn" style="padding:0.45rem 0.8rem;border-radius:8px;border:1px solid var(--accent);background:rgba(56,189,248,0.12);color:var(--text);font-weight:600;font-size:0.82rem;cursor:pointer;">🔍 ${tr("Details — volledige berekening ↗", "Details — full calculation ↗")}</button>
             </div>
                   `;
           bodyEl.querySelectorAll(".score-tab-btn").forEach(btn => {
             btn.addEventListener("click", () => openScoreInfoModal(btn.dataset.mode, loc, startIdx, hours, "summary"));
           });
           const detailsBtn = bodyEl.querySelector(".score-details-btn");
           if (detailsBtn) {
             detailsBtn.addEventListener("click", () => openScoreInfoModal(mode, loc, startIdx, hours, "details"));
           }
           modal.classList.add("open");
         }

         const BEAUFORT_SCALE = [
           { bft: 0, shortNl: "Windstil", shortEn: "Calm", fullNl: "Windstil", fullEn: "Calm", kmh: "< 1", ms: "0 – 0,2", landNl: "Rook stijgt recht of bijna recht omhoog.", landEn: "Smoke rises vertically." },
           { bft: 1, shortNl: "Zwakke wind", shortEn: "Light air", fullNl: "Zwakke wind (zeer zwak / flauw en stil)", fullEn: "Light air", kmh: "1 – 5", ms: "0,3 – 1,5", landNl: "Windrichting is goed af te leiden uit rookpluimen.", landEn: "Wind direction shown by smoke drift." },
           { bft: 2, shortNl: "Zwakke wind", shortEn: "Light breeze", fullNl: "Zwakke wind (flauwe koelte)", fullEn: "Light breeze", kmh: "6 – 11", ms: "1,6 – 3,3", landNl: "Wind is merkbaar in het gezicht; bladeren ritselen.", landEn: "Wind felt on face; leaves rustle." },
           { bft: 3, shortNl: "Matige wind", shortEn: "Gentle breeze", fullNl: "Matige wind (vrij matig / lichte koelte)", fullEn: "Gentle breeze", kmh: "12 – 19", ms: "3,4 – 5,4", landNl: "Stof waait op; vlaggen wapperen en bladeren bewegen voortdurend.", landEn: "Leaves and small twigs in constant motion; flags flutter." },
           { bft: 4, shortNl: "Matige wind", shortEn: "Moderate breeze", fullNl: "Matige wind (matige koelte)", fullEn: "Moderate breeze", kmh: "20 – 28", ms: "5,5 – 7,9", landNl: "Haar raakt in de war, kleding flappert en papier waait op.", landEn: "Raises dust and loose paper; small branches move." },
           { bft: 5, shortNl: "Vrij krachtige wind", shortEn: "Fresh breeze", fullNl: "Vrij krachtige wind (frisse bries)", fullEn: "Fresh breeze", kmh: "29 – 38", ms: "8,0 – 10,7", landNl: "Opwaaiend stof is hinderlijk; kleine bomen bewegen en vuilcontainers waaien om.", landEn: "Small trees sway; dust becomes noticeable." },
           { bft: 6, shortNl: "Krachtige wind", shortEn: "Strong breeze", fullNl: "Krachtige wind (stijve bries)", fullEn: "Strong breeze", kmh: "39 – 49", ms: "10,8 – 13,8", landNl: "Dikke takken bewegen; paraplu's zijn nog maar met moeite vast te houden.", landEn: "Large branches in motion; umbrellas difficult to use." },
           { bft: 7, shortNl: "Harde wind", shortEn: "Near gale", fullNl: "Harde wind", fullEn: "Near gale", kmh: "50 – 61", ms: "13,9 – 17,1", landNl: "Hele bomen bewegen; lastig om tegen de wind in te lopen of te fietsen.", landEn: "Whole trees in motion; effort needed to walk or cycle into the wind." },
           { bft: 8, shortNl: "Stormachtige wind", shortEn: "Gale", fullNl: "Stormachtige wind", fullEn: "Gale", kmh: "62 – 74", ms: "17,2 – 20,7", landNl: "Twijgen breken van bomen; voortbewegen is zeer moeilijk.", landEn: "Twigs break off trees; progress very difficult." },
           { bft: 9, shortNl: "Storm", shortEn: "Strong gale", fullNl: "Storm", fullEn: "Strong gale", kmh: "75 – 88", ms: "20,8 – 24,4", landNl: "Schoorsteenkappen en dakpannen waaien weg; takken breken af.", landEn: "Slight structural damage; roof tiles blown off." },
           { bft: 10, shortNl: "Zware storm", shortEn: "Storm", fullNl: "Zware storm", fullEn: "Storm", kmh: "89 – 102", ms: "24,5 – 28,4", landNl: "Grote schade aan gebouwen; bomen raken ontworteld.", landEn: "Trees uprooted; considerable structural damage." },
           { bft: 11, shortNl: "Zeer zware storm", shortEn: "Violent storm", fullNl: "Zeer zware storm", fullEn: "Violent storm", kmh: "103 – 117", ms: "28,5 – 32,6", landNl: "Enorme schade aan bossen.", landEn: "Widespread damage to forests and structures." },
           { bft: 12, shortNl: "Orkaan", shortEn: "Hurricane", fullNl: "Orkaan", fullEn: "Hurricane", kmh: "> 117", ms: "> 32,6", landNl: "Zware verwoestingen.", landEn: "Severe devastation." }
         ];

         function beaufortShortName(bft) {
           const idx = Math.max(0, Math.min(12, Math.round(Number(bft) || 0)));
           const row = BEAUFORT_SCALE[idx];
           return tr(row.shortNl, row.shortEn);
         }

         function closeBeaufortModal() {
           const modal = document.getElementById("beaufortModal");
           if (modal) modal.classList.remove("open");
         }

         function openBeaufortModal(currentBft) {
           const modal = document.getElementById("beaufortModal");
           const titleEl = document.getElementById("beaufortTitle");
           const bodyEl = document.getElementById("beaufortBody");
           if (!modal || !bodyEl) return;
           const curIdx = Math.max(0, Math.min(12, Math.round(Number(currentBft) || 0)));
           if (titleEl) titleEl.textContent = `💨 ${tr("Schaal van Beaufort", "Beaufort Wind Scale")}`;
           const rowsHtml = BEAUFORT_SCALE.map(r => {
             const isCur = r.bft === curIdx;
             return `
               <tr class="${isCur ? "in-ride-row" : ""}">
                 <td style="text-align:center;font-weight:700;white-space:nowrap;">${r.bft}${isCur ? " 🚴" : ""}</td>
                 <td style="text-align:left;font-weight:${isCur ? "700" : "500"};color:var(--text-primary);white-space:nowrap;">${escapeHtml(tr(r.fullNl, r.fullEn))}</td>
                 <td style="text-align:center;white-space:nowrap;">${escapeHtml(r.kmh)}</td>
                 <td style="text-align:left;color:var(--text-secondary);">${escapeHtml(tr(r.landNl, r.landEn))}</td>
               </tr>
             `;
           }).join("");
           const wikiUrls = {
             nl: "https://nl.wikipedia.org/wiki/Schaal_van_Beaufort",
             en: "https://en.wikipedia.org/wiki/Beaufort_scale",
             fr: "https://fr.wikipedia.org/wiki/%C3%89chelle_de_Beaufort",
             de: "https://de.wikipedia.org/wiki/Beaufortskala",
             es: "https://es.wikipedia.org/wiki/Escala_de_Beaufort"
           };
           const wikiUrl = wikiUrls[lang] || wikiUrls.en;
           bodyEl.innerHTML = `
             <div style="overflow-x:auto;">
               <table class="beaufort-table">
                 <thead>
                   <tr>
                     <th>Beaufort</th>
                     <th>${tr("Benaming (KMI/KNMI)", "Description")}</th>
                     <th>${tr("Snelheid (km/u)", "Speed (km/h)")}</th>
                     <th>${tr("Uitwerking op land", "Land conditions")}</th>
                   </tr>
                 </thead>
                 <tbody>${rowsHtml}</tbody>
               </table>
             </div>
             <p class="modal-note" style="margin-top:0.65rem;margin-bottom:0;text-align:right;font-size:0.82rem;">
               <a href="${wikiUrl}" target="_blank" rel="noopener noreferrer" style="color:var(--accent);text-decoration:none;">Wikipedia: ${escapeHtml(tr("Schaal van Beaufort", "Beaufort Wind Scale"))} ↗</a>
             </p>
           `;
           modal.classList.add("open");
         }

         function closeTyrePressureModal() {
           const modal = document.getElementById("tyrePressureModal");
           if (modal) modal.classList.remove("open");
         }

         function openTyrePressureModal(loc, startIdx, hours, asphalt, mudView, checks) {
           const modal = document.getElementById("tyrePressureModal");
           const titleEl = document.getElementById("tyrePressureTitle");
           const bodyEl = document.getElementById("tyrePressureBody");
           if (!modal || !bodyEl) return;

           const slot = loc?.slots?.[startIdx];
           const hm = slot?.time ? slot.time.slice(11, 16) : "";
           const hU = isEn() ? "h" : "u";
           const mudScore = mudView?.score ?? 0;
           const asphaltLvl = asphalt?.level || "dry";
           const rainTot = checks?.rainTotal ?? 0;
           const weights = [50, 60, 70, 80, 90];

           const fmtBar = (val, step, decimals) => {
             const rounded = Math.round(val / step) * step;
             const s = rounded.toFixed(decimals);
             return isEn() ? s : s.replace(".", ",");
           };

           // Automatische correcties op basis van gekozen rijslot
           let roadDelta = 0;
           let roadReason = tr("Standaarddruk (droog asfalt)", "Standard pressure (dry asphalt)");
           if (asphaltLvl === "icy") {
             roadDelta = -0.5;
             roadReason = tr("−0,5 bar toegepast (ijzelkans)", "−0.5 bar applied (ice risk)");
           } else if (asphaltLvl === "wet" || asphaltLvl === "puddles" || isWetRainMm(rainTot)) {
             roadDelta = -0.3;
             roadReason = tr("−0,3 bar toegepast (nat wegdek / regen)", "−0.3 bar applied (wet road / rain)");
           } else if (asphaltLvl === "damp") {
             roadDelta = -0.2;
             roadReason = tr("−0,2 bar toegepast (licht vochtig wegdek)", "−0.2 bar applied (damp road)");
           }

           let gravelDelta = 0;
           let gravelReason = tr("Standaarddruk (gemengde gravel)", "Standard pressure (mixed gravel)");
           if (mudScore >= 60) {
             gravelDelta = -0.25;
             gravelReason = tr("−0,25 bar toegepast (modder / zware ondergrond)", "−0.25 bar applied (mud / heavy surface)");
           } else if (mudScore >= 40) {
             gravelDelta = -0.15;
             gravelReason = tr("−0,15 bar toegepast (vochtige paden)", "−0.15 bar applied (damp trails)");
           } else if (mudScore < 20 && asphaltLvl === "dry") {
             gravelDelta = 0.15;
             gravelReason = tr("+0,15 bar toegepast (droog & snel)", "+0.15 bar applied (dry & fast)");
           }

           let mtbDelta = 0;
           let mtbReason = tr("Standaarddruk (gemiddelde XC-rit)", "Standard pressure (average XC ride)");
           if (mudScore >= 60) {
             mtbDelta = -0.15;
             mtbReason = tr("−0,15 bar toegepast (modder / gladde wortels)", "−0.15 bar applied (mud / slick roots)");
           } else if (mudScore >= 40) {
             mtbDelta = -0.10;
             mtbReason = tr("−0,10 bar toegepast (vochtige bospaden)", "−0.10 bar applied (damp forest trails)");
           } else if (mudScore < 20) {
             mtbDelta = 0.10;
             mtbReason = tr("+0,10 bar toegepast (droge, snelle trails)", "+0.10 bar applied (dry, fast trails)");
           }

           const fLbl = tr("V", "F");
           const rLbl = tr("A", "R");
           const buildRows = (cols, calcFn, step, decimals) => weights.map((w) => {
             const cells = cols.map((c) => {
               const [front, rear] = calcFn(w, c);
               return `<td style="text-align:center;white-space:nowrap;"><span style="color:var(--text-muted);font-size:0.84rem;font-weight:600;">${escapeHtml(fLbl)}</span> ${fmtBar(front, step, decimals)} <span style="color:var(--text-muted);">·</span> <span style="color:var(--text-muted);font-size:0.84rem;font-weight:600;">${escapeHtml(rLbl)}</span> ${fmtBar(rear, step, decimals)}</td>`;
             }).join("");
             return `<tr><td style="text-align:center;font-weight:700;white-space:nowrap;">${w} kg</td>${cells}</tr>`;
           }).join("");

           const roadRows = buildRows([25, 28, 30], (w, b) => {
             const baseRear = (1.8 + 0.05 * (w + 9)) * Math.pow(28 / b, 1.65);
             const rear = Math.max(3.0, Math.min(8.5, baseRear + roadDelta));
             const front = Math.max(2.8, rear - 0.3);
             return [front, rear];
           }, 0.1, 1);

           const gravelRows = buildRows([40, 45, 50], (w, b) => {
             const baseRear = (0.85 + 0.022 * (w + 10)) * Math.pow(45 / b, 1.5);
             const rear = Math.max(1.3, baseRear + gravelDelta);
             const front = Math.max(1.15, rear - 0.2);
             return [front, rear];
           }, 0.05, 2);

           const mtbRows = buildRows([2.25, 2.35, 2.40], (w, bInch) => {
             const baseRear = (0.55 + 0.014 * (w + 12)) * Math.pow(2.35 / bInch, 1.4);
             const rear = Math.max(1.0, baseRear + mtbDelta);
             const front = Math.max(0.9, rear - 0.15);
             return [front, rear];
           }, 0.05, 2);

           if (titleEl) {
             titleEl.textContent = `🛞 ${tr("Bandendruk-richtwaarden", "Tyre pressure guide")}${hm ? ` · ${hm} (${hours}${hU})` : ""}`;
           }

           const pillColor = (delta) => delta < 0 ? "#38bdf8" : delta > 0 ? "#4ade80" : "var(--text-muted)";

           bodyEl.innerHTML = `
             <p class="modal-note" style="margin-top:0;margin-bottom:0.5rem;">
               ${tr("Waarden zijn aangepast aan het gekozen rijslot", "Values are adapted to the selected ride slot")}
               (${escapeHtml(tr("Wegdek", "Road surface"))}: <strong>${escapeHtml(asphalt?.label || "")}</strong> · ${escapeHtml(tr("Modder-index", "Mud index"))}: <strong>${mudScore}/100</strong>).
               ${tr("Elke cel toont", "Each cell shows")} <strong>${tr("voor / achter (in bar)", "front / rear in bar")}</strong>.
             </p>

             <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:0.35rem;margin-bottom:0.2rem;">
               <div style="font-size:0.94rem;font-weight:700;color:var(--text-primary);">🛣️ ${tr("Koersfiets (binnenband)", "Road bike (inner tube)")}</div>
               <div style="font-size:0.85rem;font-weight:600;color:${pillColor(roadDelta)};">${escapeHtml(roadReason)}</div>
             </div>
             <div style="overflow-x:auto;margin-bottom:0.25rem;">
               <table class="beaufort-table">
                 <thead>
                   <tr>
                     <th style="text-align:center;">${tr("Gewicht", "Weight")}</th>
                     <th style="text-align:center;">25 mm</th>
                     <th style="text-align:center;">28 mm</th>
                     <th style="text-align:center;">30 mm</th>
                   </tr>
                 </thead>
                 <tbody>${roadRows}</tbody>
               </table>
             </div>
             <p class="modal-note" style="margin-top:0;margin-bottom:0.5rem;font-size:0.84rem;line-height:1.35;">
               • ${tr("Tubeless: −0,3 tot −0,5 bar · Slecht asfalt / kasseien: −0,3 tot −0,5 bar", "Tubeless: −0.3 to −0.5 bar · Rough tarmac / cobbles: −0.3 to −0.5 bar")}<br>
               • ${tr("Hookless velgen: maximaal 5,0 bar · Respecteer altijd het maximum op band en velg.", "Hookless rims: max 5.0 bar · Always stay below tyre and rim maximums.")}
             </p>

             <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:0.35rem;margin-bottom:0.2rem;">
               <div style="font-size:0.94rem;font-weight:700;color:var(--text-primary);">🚲 ${tr("Gravel 700c (tubeless)", "Gravel 700c (tubeless)")}</div>
               <div style="font-size:0.85rem;font-weight:600;color:${pillColor(gravelDelta)};">${escapeHtml(gravelReason)}</div>
             </div>
             <div style="overflow-x:auto;margin-bottom:0.25rem;">
               <table class="beaufort-table">
                 <thead>
                   <tr>
                     <th style="text-align:center;">${tr("Gewicht", "Weight")}</th>
                     <th style="text-align:center;">40 mm</th>
                     <th style="text-align:center;">45 mm</th>
                     <th style="text-align:center;">50 mm</th>
                   </tr>
                 </thead>
                 <tbody>${gravelRows}</tbody>
               </table>
             </div>
             <p class="modal-note" style="margin-top:0;margin-bottom:0.5rem;font-size:0.84rem;line-height:1.35;">
               • ${tr("Met binnenband: +0,3 bar · Vooral asfalt / harde gravel: +0,2 tot +0,3 bar", "With inner tubes: +0.3 bar · Mostly tarmac / hardpack: +0.2 to +0.3 bar")}<br>
               • ${tr("Bikepacking / tassen: tel het extra bagagegewicht bij je lichaamsgewicht op.", "Bikepacking / bags: add luggage weight to your rider weight.")}
             </p>

             <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:0.35rem;margin-bottom:0.2rem;">
               <div style="font-size:0.94rem;font-weight:700;color:var(--text-primary);">🌲 ${tr("MTB 29 inch (tubeless)", "MTB 29 inch (tubeless)")}</div>
               <div style="font-size:0.85rem;font-weight:600;color:${pillColor(mtbDelta)};">${escapeHtml(mtbReason)}</div>
             </div>
             <div style="overflow-x:auto;margin-bottom:0.25rem;">
               <table class="beaufort-table">
                 <thead>
                   <tr>
                     <th style="text-align:center;">${tr("Gewicht", "Weight")}</th>
                     <th style="text-align:center;">2.25" (57 mm)</th>
                     <th style="text-align:center;">2.35" (60 mm)</th>
                     <th style="text-align:center;">2.40" (62 mm)</th>
                   </tr>
                 </thead>
                 <tbody>${mtbRows}</tbody>
               </table>
             </div>
             <p class="modal-note" style="margin-top:0;margin-bottom:0;font-size:0.84rem;line-height:1.35;">
               • ${tr("Met binnenband: +0,2 tot +0,3 bar · Veel asfalt / veldwegen: +0,15 tot +0,2 bar", "With inner tubes: +0.2 to +0.3 bar · Mostly tarmac / firm tracks: +0.15 to +0.2 bar")}<br>
               • ${tr("Stevig trail-karkas of tire insert: −0,1 bar · Lichte XC-band / stenen: +0,1 bar.", "Reinforced trail casing or tyre insert: −0.1 bar · Light XC tyre / rocks: +0.1 bar.")}
             </p>
           `;
           modal.classList.add("open");
         }

         document.getElementById("rainModelsClose")?.addEventListener("click", closeRainModelsModal);
         document.getElementById("rainModelsModal")?.addEventListener("click", (e) => {
           if (e.target.id === "rainModelsModal") closeRainModelsModal();
         });
         document.getElementById("scoreInfoClose")?.addEventListener("click", closeScoreInfoModal);
         document.getElementById("scoreInfoModal")?.addEventListener("click", (e) => {
           if (e.target.id === "scoreInfoModal") closeScoreInfoModal();
         });
         document.getElementById("beaufortClose")?.addEventListener("click", closeBeaufortModal);
         document.getElementById("beaufortModal")?.addEventListener("click", (e) => {
           if (e.target.id === "beaufortModal") closeBeaufortModal();
         });
         document.getElementById("tyrePressureClose")?.addEventListener("click", closeTyrePressureModal);
         document.getElementById("tyrePressureModal")?.addEventListener("click", (e) => {
           if (e.target.id === "tyrePressureModal") closeTyrePressureModal();
         });

         window.addEventListener("error", (e) => {
           const app = document.getElementById("app");
           if (app && document.getElementById("loadingCard")) {
             app.innerHTML = `<div class="error-box">${tr("Scriptfout", "Script error")}: ${escapeHtml(e.message)}</div>`;
           }
         });

         function isVisibleTimelineSlot(s, nowBr = brusselsNow()) {
           if (!s || typeof s.time !== "string" || s.time.length < 13) return false;
           const h = Number(s.time.slice(11, 13));
           if (h < 7 || h > 17) return false;
           const d = s.time.slice(0, 10);
           if (d < nowBr.dateStr) return false;
           if (d === nowBr.dateStr && h < nowBr.hour) return false;
           return true;
         }

         function firstVisibleSlotIdx(loc) {
           if (!loc || !loc.slots || !loc.slots.length) return 0;
           const nowBr = brusselsNow();
           const idx = loc.slots.findIndex(s => isVisibleTimelineSlot(s, nowBr));
           if (idx >= 0) return idx;
           const futureIdx = loc.slots.findIndex(s => (s?.time || "") >= nowBr.nowHourIso);
           return futureIdx >= 0 ? futureIdx : loc.slots.length - 1;
         }

         let isLoading = false;
         let loadSeq = 0;
         let activeLoadController = null;
         let showButtonFeedback = false;
         let lastLoadedAt = 0;
         let isOfflineFallback = false;
         let PRIVATE_FETCH_TIMEOUT_MS = 10000;
         let refreshFeedbackTimer = null;
         function validateRideCheckPayload(candidate, preferredLocId) {
           const validOrder = Array.isArray(candidate?.location_order) && candidate.location_order.length > 0;
           const validLocs = candidate && typeof candidate.locations === "object" && candidate.locations !== null;
           if (!validOrder || !validLocs) return null;
           const targetLocId = candidate.locations[preferredLocId]
                             ? preferredLocId
                             : (candidate.locations[candidate.default_location] ? candidate.default_location : candidate.location_order[0]);
           const targetLoc = targetLocId ? candidate.locations[targetLocId] : null;
           if (!targetLoc || !Array.isArray(targetLoc.slots) || !targetLoc.slots.length) return null;
           const validSlotTime = time => {
             if (typeof time !== "string" || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return false;
             const parsed = new Date(time + ":00Z");
             return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 16) === time;
           };
           const isValidSlot = s => Boolean(
             s && validSlotTime(s.time) &&
             s.wind && typeof s.wind === "object" &&
             Number.isFinite(s.wind.from_deg) && Number.isFinite(s.wind.speed_kmh) &&
             s.weather && typeof s.weather === "object" && typeof s.weather.icon === "string" &&
             s.mud && typeof s.mud === "object" && Number.isFinite(s.mud.score)
           );
           const slotsValid = targetLoc.slots.every(isValidSlot);
           if (!slotsValid || !candidate.location_order.every(id =>
             Object.hasOwn(candidate.locations, id) && Array.isArray(candidate.locations[id]?.slots) &&
             candidate.locations[id].slots.length > 0 &&
             candidate.locations[id].slots.every(isValidSlot)
           )) return null;
           return { targetLocId, targetLoc };
         }

         async function loadData(opts = {}) {
           const silent = !!opts.silent;
           const fromButton = !!opts.fromButton;
           const force = !!opts.force;
           const refBtn = document.getElementById("refreshBtn");
           if (isLoading && !force) {
             if (fromButton && refBtn) {
               showButtonFeedback = true;
               refBtn.disabled = true;
               if (refreshFeedbackTimer) clearTimeout(refreshFeedbackTimer);
               refBtn.textContent = tr("↻ Laden...", "↻ Loading...");
             }
             return;
           }
           if (isLoading && force && activeLoadController) {
             activeLoadController.abort();
           }
           const mySeq = ++loadSeq;
           const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
           activeLoadController = controller;
           isLoading = true;
           showButtonFeedback = fromButton;
           const app = document.getElementById("app");
           if (refBtn && !silent) {
             refBtn.disabled = true;
             if (fromButton) {
               if (refreshFeedbackTimer) clearTimeout(refreshFeedbackTimer);
               refBtn.textContent = tr("↻ Laden...", "↻ Loading...");
             }
           }
           const prevTime = appData?.locations?.[selectedLoc]?.slots?.[selectedSlotIdx]?.time || null;
           const target = customLocation
                        ? { lat: customLocation.lat, lon: customLocation.lon, name: customLocation.name }
                        : DEFAULT_PUBLIC_LOC;
           const cacheKey = `${Number(target.lat).toFixed(4)},${Number(target.lon).toFixed(4)}|${target.name || ""}`;
           const appVer = (typeof document !== "undefined" && document.querySelector?.(".brand-version")?.textContent?.trim()) || "";
           const readLocalCache = () => {
             const entry = readStoredWeather();
             const schemaOk = entry?.schemaVersion === undefined || entry.schemaVersion === PAYLOAD_SCHEMA_VERSION;
             return !customLocation?.sessionOnly && entry?.key === cacheKey && schemaOk ? entry : null;
           };
           const writeLocalCache = (payload) => {
             try {
               localStorage.setItem(PAYLOAD_CACHE_KEY, JSON.stringify({
                 key: cacheKey,
                 schemaVersion: PAYLOAD_SCHEMA_VERSION,
                 version: appVer,
                 savedAt: Date.now(),
                 payload
               }));
             } catch (_) {}
           };
           try {
             const cachedEntry = !IS_PRIVATE_HOST && !force && !fromButton ? readLocalCache() : null;
             const cachedValidation = cachedEntry && (Date.now() - Number(cachedEntry.savedAt || 0)) < PAYLOAD_CACHE_TTL_MS
               ? validateRideCheckPayload(cachedEntry.payload, selectedLoc)
               : null;
             let candidate = cachedValidation ? cachedEntry.payload : null;
             let fromSwFallback = false;
             let privateTimedOut = false;
             if (IS_PRIVATE_HOST) {
               const isDefaultHome = !customLocation || (Math.abs(customLocation.lat - DEFAULT_PUBLIC_LOC.lat) < 0.02 && Math.abs(customLocation.lon - DEFAULT_PUBLIC_LOC.lon) < 0.02);
               const dataUrl = isDefaultHome
                 ? "/data/ridecheck.json"
                 : `/api/ridecheck?lat=${encodeURIComponent(customLocation.lat)}&lon=${encodeURIComponent(customLocation.lon)}&name=${encodeURIComponent(customLocation.name)}`;
               let privTimer = null;
               try {
                 const deadlinePromise = typeof setTimeout === "function"
                   ? new Promise((_, reject) => {
                       privTimer = setTimeout(() => {
                         privateTimedOut = true;
                         try { controller?.abort(); } catch (_) {}
                         const te = new Error(tr("Time-out bij laden van weergegevens", "Weather data request timed out"));
                         te.name = "TimeoutError";
                         reject(te);
                       }, PRIVATE_FETCH_TIMEOUT_MS);
                     })
                   : null;
                 const withPrivDeadline = (p) => deadlinePromise ? Promise.race([p, deadlinePromise]) : p;
                 const res = await withPrivDeadline(fetch(dataUrl, {
                   cache: "no-store",
                   credentials: "same-origin",
                   signal: controller ? controller.signal : undefined
                 }));
                 if (mySeq !== loadSeq) return;
                 if (!res.ok) throw new Error("HTTP " + res.status);
                 fromSwFallback = res.headers?.get?.("x-ridecheck-sw-fallback") === "1";
                 const text = await withPrivDeadline(res.text());
                 if (mySeq !== loadSeq) return;
                 if (!text || text.trim().startsWith("<")) {
                   throw new Error(tr("Sessie verlopen — herlaad de pagina om opnieuw in te loggen.", "Session expired — reload the page to sign in again."));
                 }
                 candidate = JSON.parse(text);
               } catch (privErr) {
                 if (privateTimedOut) {
                   const te = new Error(tr("Time-out bij laden van weergegevens", "Weather data request timed out"));
                   te.name = "TimeoutError";
                   throw te;
                 }
                 throw privErr;
               } finally {
                 if (privTimer !== null && typeof clearTimeout === "function") clearTimeout(privTimer);
               }
             } else if (!cachedValidation) {
               const { buildRideCheckPayload } = await getEngine();
               candidate = await buildRideCheckPayload(target.lat, target.lon, target.name, {
                 signal: controller ? controller.signal : undefined
               });
             }
             if (mySeq !== loadSeq) return;
             const validated = cachedValidation ?? validateRideCheckPayload(candidate, selectedLoc);
             if (!validated) {
               throw new Error(tr("Ongeldige of onvolledige RideCheck-data ontvangen.", "Received invalid or incomplete RideCheck data."));
             }
             const { targetLocId } = validated;
             const prevState = {
               appData,
               selectedLoc,
               selectedSlotIdx,
               lastLoadedAt,
               isOfflineFallback
             };
             try {
               appData = candidate;
               isOfflineFallback = fromSwFallback;
               const swGenMs = fromSwFallback && candidate?.generated_at ? Date.parse(candidate.generated_at) : NaN;
               lastLoadedAt = cachedValidation
                 ? Number(cachedEntry.savedAt || Date.now())
                 : (fromSwFallback ? (Number.isFinite(swGenMs) ? swGenMs : 0) : Date.now());

               const sel = document.getElementById("locationSelect");
               sel.innerHTML = "";
               for (const id of appData.location_order) {
                 if (!appData.locations[id]) continue;
                 const opt = document.createElement("option");
                 opt.value = id;
                 opt.textContent = appData.locations[id].name;
                 sel.appendChild(opt);
               }
               sel.style.display = appData.location_order.length > 1 ? "" : "none";
               selectedLoc = targetLocId;
               sel.value = selectedLoc;
               const curLoc = appData.locations[selectedLoc];
               if (prevTime) {
                 const nowBr = brusselsNow();
                 const keepIdx = curLoc.slots.findIndex(s => s.time === prevTime);
                 selectedSlotIdx = (keepIdx >= 0 && isVisibleTimelineSlot(curLoc.slots[keepIdx], nowBr)) ? keepIdx : firstVisibleSlotIdx(curLoc);
               } else {
                 selectedSlotIdx = firstVisibleSlotIdx(curLoc);
               }
               render();
             } catch (renderErr) {
               appData = prevState.appData;
               selectedLoc = prevState.selectedLoc;
               selectedSlotIdx = prevState.selectedSlotIdx;
               lastLoadedAt = prevState.lastLoadedAt;
               isOfflineFallback = prevState.isOfflineFallback;
               throw renderErr;
             }
             if (!customLocation?.sessionOnly && !cachedValidation && !fromSwFallback) writeLocalCache(candidate);
             lastLoadedCustomLocation = customLocation ? { ...customLocation } : null;
             updateStaticHeader();
             if (document.getElementById("plannerModal")?.classList.contains("open")) renderPlannerModal();
             if (pendingGpxAction) {
               const act = pendingGpxAction;
               pendingGpxAction = null;
               act();
             } else if (document.getElementById("gpxModal")?.classList.contains("open") && !gpxLoadingRemote) {
               renderGpxModal();
             }
             if (refBtn && showButtonFeedback) {
               refBtn.textContent = fromSwFallback ? tr("⚠ Offline", "⚠ Offline") : tr("✓ Bijgewerkt", "✓ Updated");
               refreshFeedbackTimer = setTimeout(() => {
                 updateStaticHeader();
               }, fromSwFallback ? 2500 : 1500);
             }
             return true;
           } catch (err) {
             if (err?.name === "AbortError" || mySeq !== loadSeq) return false;
             const offlineEntry = !appData ? readLocalCache() : null;
             const offlineValidated = offlineEntry?.payload ? validateRideCheckPayload(offlineEntry.payload, selectedLoc) : null;
             const offlineTz = offlineValidated?.targetLoc?.timezone || getActiveTimeZone();
             const offlineNow = brusselsNow(offlineTz);
             const offlineHasFuture = Boolean(offlineValidated?.targetLoc?.slots?.some(s => isVisibleTimelineSlot(s, offlineNow)));
             if (offlineEntry && offlineValidated && offlineHasFuture) {
               appData = offlineEntry.payload;
               isOfflineFallback = true;
               lastLoadedAt = Number(offlineEntry.savedAt || Date.now());
               selectedLoc = offlineValidated.targetLocId;
               const curLoc = offlineValidated.targetLoc;
               selectedSlotIdx = firstVisibleSlotIdx(curLoc);
               render();
               updateStaticHeader();
               const appEl = document.getElementById("app");
               if (appEl && !appEl.innerHTML.includes("offlineForecastBanner") && !document.getElementById("transientLoadError")) {
                 const warn = document.createElement("div");
                 warn.id = "transientLoadError";
                 warn.className = "error-box";
                 warn.textContent = tr("📡 Offline — opgeslagen voorspelling gebruikt (mogelijk verouderd).", "📡 Offline — showing cached forecast (may be outdated).");
                 appEl.prepend(warn);
               }
             } else if (!appData) {
               app.innerHTML = `<div class="error-box">${tr("Kon RideCheck-gegevens niet laden", "Could not load RideCheck data")} (${escapeHtml(err.message)}). ${tr("Controleer je internetverbinding en probeer opnieuw.", "Check your internet connection and try again.")}</div>`;
             } else {
               const failedName = customLocation?.name || target?.name || "";
               const switchedLoc = (customLocation?.name !== lastLoadedCustomLocation?.name)
                 || (customLocation?.lat !== lastLoadedCustomLocation?.lat)
                 || (customLocation?.lon !== lastLoadedCustomLocation?.lon);
               if (switchedLoc) {
                 customLocation = lastLoadedCustomLocation ? { ...lastLoadedCustomLocation } : null;
                 if (customLocation && !customLocation.sessionOnly) safeSetStorage(CUSTOM_LOC_KEY, JSON.stringify(customLocation));
                 else try { localStorage.removeItem(CUSTOM_LOC_KEY); } catch (_) {}
                 updateStaticHeader();
               } else {
                 isOfflineFallback = true;
                 render();
               }
               const existingErr = document.getElementById("transientLoadError");
               if (existingErr) existingErr.remove();
               if (switchedLoc || !app.innerHTML.includes("offlineForecastBanner")) {
                 const banner = document.createElement("div");
                 banner.id = "transientLoadError";
                 banner.className = "error-box";
                 banner.style.marginBottom = "0.75rem";
                 banner.textContent = switchedLoc
                   ? tr(`⚠️ Kon weergegevens voor ${failedName} niet laden (${err.message}). Vorige locatie blijft actief.`, `⚠️ Could not load weather for ${failedName} (${err.message}). Previous location restored.`)
                   : tr(`⚠️ Vernieuwen mislukt (${err.message}). Vorige gegevens blijven zichtbaar.`, `⚠️ Refresh failed (${err.message}). Showing previous data.`);
                 app.prepend(banner);
                 if (switchedLoc) setTimeout(() => { banner.remove(); }, 7000);
               }
             }
             if (refBtn && showButtonFeedback) {
               refBtn.textContent = tr("⚠ Mislukt", "⚠ Failed");
               refreshFeedbackTimer = setTimeout(() => {
                 updateStaticHeader();
               }, 2500);
             }
             return false;
           } finally {
             if (mySeq === loadSeq) {
               isLoading = false;
               showButtonFeedback = false;
               activeLoadController = null;
               if (refBtn) refBtn.disabled = false;
             }
           }
         }

         document.getElementById("locationSelect").addEventListener("change", (e) => {
           gpsReqSeq++;
           selectedLoc = e.target.value;
           safeSetStorage(STORAGE_KEY, selectedLoc);
           if (customLocation) {
             setActiveCustomLocation(null);
             loadData({ fromButton: true, force: true });
           } else {
             selectedSlotIdx = appData ? firstVisibleSlotIdx(appData.locations[selectedLoc]) : 0;
             render();
             lastLoadedCustomLocation = customLocation ? { ...customLocation } : null;
             updateStaticHeader();
             if (document.getElementById("plannerModal")?.classList.contains("open")) renderPlannerModal();
             if (document.getElementById("gpxModal")?.classList.contains("open")) renderGpxModal();
           }
         });

         document.getElementById("themeBtn")?.addEventListener("click", () => {
           applyTheme(isLightTheme() ? "dark" : "light", true);
         });
         applyTheme(isLightTheme() ? "light" : "dark", false);

         document.getElementById("refreshBtn").addEventListener("click", () => {
           if (swReg) swReg.update().catch(() => {});
           loadData({ fromButton: true });
         });

         document.getElementById("langSelect")?.addEventListener("change", async (e) => {
           const next = e.target.value;
           if (!SUPPORTED_LANGS.includes(next)) return;
           lang = next;
           safeSetStorage(LANG_KEY, lang);
           await loadLanguageDict(lang);
           updateStaticHeader();
           render();
           if (document.getElementById("plannerModal")?.classList.contains("open")) renderPlannerModal();
           if (document.getElementById("gpxModal")?.classList.contains("open")) renderGpxModal();
         });

         // --- Locatiekiezer modal (zoeken + huidige GPS-locatie) ---
         let locSearchTimer = null;
         let locSearchSeq = 0;
         function setLocStatus(msg, isError = false) {
           const el = document.getElementById("locStatusMsg");
           if (!el) return;
           if (!msg) {
             el.style.display = "none";
             el.textContent = "";
           } else {
             el.style.display = "block";
             el.style.color = isError ? "#fca5a5" : "#fde68a";
             el.textContent = msg;
           }
         }
         function renderSavedLocations() {
           const box = document.getElementById("locSavedSection");
           if (!box) return;
           if (!recentLocations.length) {
             box.innerHTML = "";
             return;
           }
           const items = [];
           for (let i = 0; i < recentLocations.length; i++) {
             const r = recentLocations[i];
             const isActive = customLocation && Math.abs(customLocation.lat - r.lat) < 0.01 && Math.abs(customLocation.lon - r.lon) < 0.01;
             items.push(`
          <button type="button" class="loc-item" data-recent-idx="${i}">
            <span><strong>📍 ${escapeHtml(r.name)}</strong>${r.sub ? ` <span class="loc-item-sub">${escapeHtml(r.sub)}</span>` : ""}</span>
            <span class="loc-item-sub">${isActive ? "✓" : `${r.lat.toFixed(2)}, ${r.lon.toFixed(2)}`}</span>
          </button>
            `);
           }
           box.innerHTML = `<div class="loc-section-lbl">${tr("Recent", "Recent")}</div><div class="loc-list">${items.join("")}</div>`;
           box.querySelectorAll("[data-recent-idx]").forEach(btn => {
             btn.addEventListener("click", () => {
               const r = recentLocations[Number(btn.dataset.recentIdx)];
               if (!r) return;
               setActiveCustomLocation(r);
               closeLocationModal();
               loadData({ fromButton: true, force: true });
             });
           });
         }
         function openLocationModal() {
           const modal = document.getElementById("locationModal");
           if (!modal) return;
           document.getElementById("locationModalTitle").textContent = tr("📍 Kies locatie", "📍 Choose location");
           document.getElementById("locGpsBtn").textContent = tr("🎯 Huidige locatie gebruiken", "🎯 Use current location");
           const clearBtn = document.getElementById("locClearBtn");
           if (clearBtn) clearBtn.textContent = tr("Locaties, weergegevens en GPX wissen", "Clear locations, weather data and GPX");
           const inp = document.getElementById("locSearchInput");
           inp.placeholder = tr("Zoek stad of gemeente (BE, NL, FR, DE...)", "Search city or town (BE, NL, FR, DE...)");
           inp.value = "";
           const sBtn = document.getElementById("locSearchBtn");
           if (sBtn) sBtn.setAttribute("aria-label", tr("Zoek locatie", "Search location"));
           document.getElementById("locSearchResults").innerHTML = "";
           setLocStatus("");
           renderSavedLocations();
           modal.classList.add("open");
           const isCoarsePointer = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
           if (!isCoarsePointer) {
             setTimeout(() => { if (modal.classList.contains("open")) inp.focus(); }, 50);
           }
         }
         function closeLocationModal() {
           locSearchSeq++;
           gpsReqSeq++;
           if (locSearchTimer) clearTimeout(locSearchTimer);
           const gpsBtn = document.getElementById("locGpsBtn");
           if (gpsBtn) gpsBtn.disabled = false;
           document.getElementById("locationModal")?.classList.remove("open");
           flushPendingSwReload();
         }
         function resetLocationSession() {
           // Invalidate pending callbacks before reloading the default location.
           ++loadSeq;
           ++gpsReqSeq;
           ++locSearchSeq;
           ++gpxLoadSeq;
           ++gpxMudRequestSeq;
           activeLoadController?.abort();
           resetGpxSurface();
           customLocation = lastLoadedCustomLocation = gpxData = pendingGpxAction = null;
           recentLocations = [];
           window.location.reload();
         }
         const CLEAR_LOCATIONS_EVENT = "ridecheck_clear_locations";
         window.addEventListener("storage", event => {
           if (event.key === CLEAR_LOCATIONS_EVENT && event.newValue) resetLocationSession();
         });
         document.getElementById("locClearBtn")?.addEventListener("click", () => {
           if (!window.confirm(tr(
             "Alle opgeslagen locaties en weergegevens op dit toestel wissen en de geopende GPX-route sluiten? RideCheck start opnieuw in Grimbergen. Je voorkeuren blijven behouden.",
             "Clear all saved locations and weather data on this device and close the open GPX route? RideCheck will restart in Grimbergen. Your preferences will be kept."
           ))) return;
           try {
             for (const key of [CUSTOM_LOC_KEY, RECENT_LOCS_KEY, STORAGE_KEY, PAYLOAD_CACHE_KEY, "ridecheck_gpx_surface_enabled"]) {
               localStorage.removeItem(key);
             }
           } catch (_) {
             setLocStatus(tr("Wissen mislukt. Controleer de opslaginstellingen van je browser.", "Could not clear data. Check your browser storage settings."), true);
             return;
           }
           safeSetStorage(CLEAR_LOCATIONS_EVENT, "1");
           try { localStorage.removeItem(CLEAR_LOCATIONS_EVENT); } catch (_) {}
           resetLocationSession();
         });
         document.getElementById("locationBtn")?.addEventListener("click", openLocationModal);
         document.getElementById("locationModalClose")?.addEventListener("click", closeLocationModal);
         document.getElementById("locationModal")?.addEventListener("click", (e) => {
           if (e.target.id === "locationModal") closeLocationModal();
         });
         async function executeLocationSearch(q, mySeq) {
           const resBox = document.getElementById("locSearchResults");
           if (!resBox || mySeq !== locSearchSeq) return;
           resBox.innerHTML = `<div class="loc-item-sub" style="padding:0.35rem 0.2rem;">${tr("Zoeken...", "Searching...")}</div>`;
           try {
             let list = [];
             if (IS_PRIVATE_HOST) {
               const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}&lang=${encodeURIComponent(lang)}`, { credentials: "same-origin" });
               if (mySeq !== locSearchSeq) return;
               if (!res.ok) throw new Error("HTTP " + res.status);
               const data = await res.json();
               list = Array.isArray(data?.results) ? data.results : (Array.isArray(data) ? data : []);
             } else {
               const { geocodeLocations } = await getEngine();
               list = await geocodeLocations(q, lang);
             }
             if (mySeq !== locSearchSeq) return;
             const validList = Array.isArray(list)
               ? list.filter(item => {
                 if (!item || typeof item !== "object") return false;
                 if (typeof item.name !== "string" || !item.name.trim()) return false;
                 const lat = Number(item.lat);
                 const lon = Number(item.lon);
                 return Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
               }).map(item => ({
                 ...item,
                 name: item.name.trim(),
                 lat: Number(item.lat),
                 lon: Number(item.lon),
               }))
               : [];
             if (!validList.length) {
               resBox.innerHTML = `<div class="loc-item-sub" style="padding:0.35rem 0.2rem;">${tr("Geen resultaten gevonden.", "No results found.")}</div>`;
               return;
             }
             resBox.innerHTML = validList.map((item, idx) => {
               const sub = [item.admin1, item.country].filter(Boolean).join(", ");
               return `
              <button type="button" class="loc-item" data-geo-idx="${idx}">
                <span><strong>${escapeHtml(item.name)}</strong>${sub ? ` <span class="loc-item-sub">${escapeHtml(sub)}</span>` : ""}</span>
                <span class="loc-item-sub">${escapeHtml(item.country_code || "")}</span>
              </button>
                `;
             }).join("");
             resBox.querySelectorAll("[data-geo-idx]").forEach(btn => {
               btn.addEventListener("click", () => {
                 const item = validList[Number(btn.dataset.geoIdx)];
                 if (!item) return;
                 const sub = [item.admin1, item.country_code].filter(Boolean).join(", ");
                 setActiveCustomLocation({ name: item.name, lat: item.lat, lon: item.lon, sub });
                 closeLocationModal();
                 loadData({ fromButton: true, force: true });
               });
             });
           } catch (err) {
             if (mySeq !== locSearchSeq) return;
             resBox.innerHTML = `<div class="loc-item-sub" style="color:#fca5a5;padding:0.35rem 0.2rem;">${tr("Zoeken mislukt", "Search failed")} (${escapeHtml(err.message)})</div>`;
           }
         }
         function triggerImmediateLocationSearch(dismissKeyboard = false) {
           const inp = document.getElementById("locSearchInput");
           const resBox = document.getElementById("locSearchResults");
           if (!inp || !resBox) return;
           const q = inp.value.trim();
           if (locSearchTimer) clearTimeout(locSearchTimer);
           const mySeq = ++locSearchSeq;
           if (dismissKeyboard) inp.blur();
           if (q.length < 2) {
             resBox.innerHTML = "";
             return;
           }
           executeLocationSearch(q, mySeq);
         }
         document.getElementById("locSearchInput")?.addEventListener("input", (e) => {
           const q = e.target.value.trim();
           const resBox = document.getElementById("locSearchResults");
           if (locSearchTimer) clearTimeout(locSearchTimer);
           const mySeq = ++locSearchSeq;
           if (q.length < 2) {
             resBox.innerHTML = "";
             return;
           }
           locSearchTimer = setTimeout(() => executeLocationSearch(q, mySeq), 300);
         });
         document.getElementById("locSearchInput")?.addEventListener("keydown", (e) => {
           if (e.key === "Enter") {
             e.preventDefault();
             triggerImmediateLocationSearch(true);
           }
         });
         document.getElementById("locSearchInput")?.addEventListener("search", () => {
           triggerImmediateLocationSearch(true);
         });
         document.getElementById("locSearchBtn")?.addEventListener("click", () => {
           triggerImmediateLocationSearch(true);
         });
         document.getElementById("locGpsBtn")?.addEventListener("click", () => {
           if (!navigator.geolocation) {
             setLocStatus(tr("Locatiebepaling wordt niet ondersteund door deze browser.", "Geolocation is not supported by this browser."), true);
             return;
           }
           const myGpsSeq = ++gpsReqSeq;
           const gpsBtn = document.getElementById("locGpsBtn");
           gpsBtn.disabled = true;
           setLocStatus(tr("Huidige locatie ophalen...", "Getting current location..."));
           navigator.geolocation.getCurrentPosition(
             async (pos) => {
               if (myGpsSeq !== gpsReqSeq) return;
               const lat = Math.round(pos.coords.latitude * 1000) / 1000;
               const lon = Math.round(pos.coords.longitude * 1000) / 1000;
               let name = `${lat.toFixed(3)}, ${lon.toFixed(3)}`;
               let sub = "";
               try {
                 const r = await fetch(`/api/reverse?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`, { credentials: "same-origin", cache: "no-store" });
                 if (myGpsSeq !== gpsReqSeq) return;
                 if (r.ok) {
                   const rev = await r.json();
                   if (myGpsSeq !== gpsReqSeq) return;
                   if (rev && rev.name) name = rev.name;
                   if (rev && rev.country_code) sub = rev.country_code;
                 }
               } catch (_) {}
               if (myGpsSeq !== gpsReqSeq) return;
               gpsBtn.disabled = false;
               setLocStatus("");
               setActiveCustomLocation({ name, lat, lon, sub });
               closeLocationModal();
               loadData({ fromButton: true, force: true });
             },
             (err) => {
               if (myGpsSeq !== gpsReqSeq) return;
               gpsBtn.disabled = false;
               let msg;
               if (err?.code === 1) {
                 msg = tr(
                   "Geen locatietoestemming. Controleer op iOS: Instellingen → Privacy en beveiliging → Locatievoorzieningen → Safari-websites (of zoek hieronder je stad).",
                   "Location permission denied. On iOS, check Settings → Privacy & Security → Location Services → Safari Websites (or search your city below)."
                 );
               } else if (err?.code === 3) {
                 msg = tr("Locatiebepaling duurde te lang. Probeer opnieuw of zoek hieronder je stad.", "Location request timed out. Try again or search your city below.");
               } else {
                 const detail = err?.message ? ` (${err.message})` : "";
                 msg = tr(`Kon locatie niet ophalen${detail}. Zoek eventueel hieronder je stad.`, `Could not get location${detail}. You can search your city below.`);
               }
               setLocStatus(msg, true);
             },
             { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 }
           );
         });

         updateStaticHeader();

         let deferredPrompt = null;
         const installBtn = document.getElementById("installBtn");
         window.addEventListener("beforeinstallprompt", (e) => {
           e.preventDefault();
           deferredPrompt = e;
           if (installBtn) installBtn.style.display = "inline-flex";
         });
         if (installBtn) {
           installBtn.addEventListener("click", async () => {
             if (!deferredPrompt) return;
             deferredPrompt.prompt();
             await deferredPrompt.userChoice;
             deferredPrompt = null;
             installBtn.style.display = "none";
           });
         }
         window.addEventListener("appinstalled", () => {
           if (installBtn) installBtn.style.display = "none";
         });

         let swReg = null;
         if ("serviceWorker" in navigator) {
           const SW_RELOAD_KEY = "ridecheck_sw_reload_ts";
           const hadController = !!navigator.serviceWorker.controller;
           let swReloaded = false;
           navigator.serviceWorker.addEventListener("controllerchange", () => {
             if (hadController && !swReloaded) {
               if (
                 document.getElementById("gpxModal")?.classList.contains("open") ||
                 document.getElementById("locationModal")?.classList.contains("open") ||
                 document.getElementById("plannerModal")?.classList.contains("open")
               ) {
                 pendingSwReload = true;
                 return;
               }
               // Prevent infinite Safari/iOS WebKit controllerchange reload loops (max 1 reload / 60s).
               try {
                 const lastTs = Number(sessionStorage.getItem(SW_RELOAD_KEY) || 0);
                 if (Date.now() - lastTs < 60 * 1000) {
                   return;
                 }
                 sessionStorage.setItem(SW_RELOAD_KEY, String(Date.now()));
               } catch (_) {}
               swReloaded = true;
               window.location.reload();
             }
           });
           navigator.serviceWorker.register("/sw.js").then((reg) => {
             swReg = reg;
           }).catch(() => {});
         }

         // Automatisch verversen: elke 15 min zolang het tabblad zichtbaar is,
         // en meteen bij terugkeren als de data ouder is dan 10 min.
         let lastRenderedHourKey = `${brusselsNow().dateStr}T${brusselsNow().hour}`;
         function checkHourRollover() {
           if (!appData) return;
           const nowBr = brusselsNow();
           const key = `${nowBr.dateStr}T${nowBr.hour}`;
           if (key !== lastRenderedHourKey) {
             lastRenderedHourKey = key;
             render();
           }
         }

         setInterval(() => {
           if (!document.hidden) checkHourRollover();
         }, 30 * 1000);

         setInterval(() => {
           if (!document.hidden && !isLoading) {
             loadData({ silent: true, force: true });
             if (swReg) swReg.update().catch(() => {});
           }
         }, 15 * 60 * 1000);

         document.addEventListener("visibilitychange", () => {
           if (!document.hidden) {
             checkHourRollover();
             if (!isLoading && Date.now() - lastLoadedAt > 10 * 60 * 1000) {
               loadData({ silent: true, force: true });
             }
             if (swReg) swReg.update().catch(() => {});
           }
         });

         // --- Slimme ritplanner modal ---
         let plannerType = "best";      // "offroad" | "onroad" | "best"
         let plannerDur = null;         // null -> neemt rideHours over bij openen
         let plannerWhen = "tomorrow";  // "today" | "tomorrow" | "day_after" | "weekend" | "week"

         function getPlannerMatchingDates(loc, scope) {
           const nowBr = brusselsNow();
           const todayStr = nowBr.dateStr;
           const tomorrowStr = addDaysStr(todayStr, 1);
           const dayAfterStr = addDaysStr(todayStr, 2);
           const allDates = [];
           const seen = new Set();
           for (const s of (loc.slots || [])) {
             const d = (s.time || "").slice(0, 10);
             if (d && d >= todayStr && !seen.has(d)) {
               seen.add(d);
               allDates.push(d);
             }
           }
           if (scope === "today") return allDates.filter(d => d === todayStr);
           if (scope === "tomorrow") return allDates.filter(d => d === tomorrowStr);
           if (scope === "day_after") return allDates.filter(d => d === dayAfterStr);
           if (scope === "weekend") {
             return allDates.filter(d => {
               const dow = new Date(d + "T12:00:00Z").getUTCDay();
               return dow === 0 || dow === 6;
             });
           }
           return allDates;
         }

         function computeSmartPlan(loc, rideType, durHours, scope) {
           const nowBr = brusselsNow();
           const todayStr = nowBr.dateStr;
           const dates = getPlannerMatchingDates(loc, scope);
           const garminRoutes = (appData && appData.garmin_routes) || [];
           const cands = [];

           for (const dateStr of dates) {
             const dSun = (loc.daily_sun && loc.daily_sun[dateStr]) || { sunrise: loc.sunrise, sunset: loc.sunset };
             const dSrMin = hmToMinutes(dSun.sunrise);
             const dSsMin = hmToMinutes(dSun.sunset);
             if (dSrMin === null || dSsMin === null) continue;
             const minStartMin = dateStr === todayStr
                               ? Math.max(dSrMin - 30, 7 * 60, (nowBr.hour + 1) * 60)
                               : Math.max(dSrMin - 30, 7 * 60);

             for (let i = 0; i < loc.slots.length; i++) {
               const t0 = loc.slots[i].time || "";
               if (!t0.startsWith(dateStr)) continue;
               const sMin = hmToMinutes(t0.slice(11, 16));
               if (sMin === null || sMin < minStartMin || sMin >= Math.min(dSsMin, 18 * 60)) continue;
               if ((sMin + durHours * 60) > dSsMin + 15) continue;

               const w = loc.slots.slice(i, i + durHours);
               if (w.length < durHours) continue;
               let consecutive = true;
               let prevTs = null;
               let prevHh = null;
               for (let k = 0; k < durHours; k++) {
                 const tk = w[k].time || "";
                 if (tk.length < 16 || !tk.startsWith(dateStr)) {
                   consecutive = false;
                   break;
                 }
                 const hh = Number(tk.slice(11, 13));
                 const mm = Number(tk.slice(14, 16));
                 const ts = Date.UTC(Number(tk.slice(0, 4)), Number(tk.slice(5, 7)) - 1, Number(tk.slice(8, 10)), hh, mm);
                 if (prevTs !== null) {
                   const diff = ts - prevTs;
                   const isDstSpring = prevHh === 1 && hh === 3 && diff === 7200000;
                   const isDstFall = prevHh === 2 && hh === 2 && diff === 0;
                   if (diff !== 3600000 && !isDstSpring && !isDstFall) {
                     consecutive = false;
                     break;
                   }
                 }
                 prevTs = ts;
                 prevHh = hh;
               }
               if (!consecutive) continue;

               const off = computeOffroadRideScore(loc, i, durHours);
               const on = computeOnroadRideScore(loc, i, durHours);
               const effMode = determineRecommendedRideType(off, on, rideType);
               const primaryScore = rideType === "offroad" ? off : rideType === "onroad" ? on : Math.max(off, on);
               const rain = getRideRainSummary(loc, i, durHours);
               const rainComplete = rain.complete;
               const rainTotal = rain.total;
               const wind = computeDynamicWind(loc, i, durHours);
               const weather = computeRideWeather(loc, i, durHours);
               const { minTemp: minT, maxTemp: maxT } = getRideWeatherExtremes(w);
               const worstMud = w.reduce((m, s) => ((s.mud?.score ?? 0) > (m.mud?.score ?? 0) ? s : m), w[0]).mud;
               const asphalt = computeWorstAsphaltStatus(loc, i, durHours);
               const routeMatch = findSuggestedGarminRoute(garminRoutes, effMode, wind.depart_deg, durHours, loc);
               const startHm = t0.slice(11, 16);
               const endMin = sMin + durHours * 60;
               const endHm = `${Math.floor((endMin % 1440) / 60).toString().padStart(2, "0")}:${(endMin % 60).toString().padStart(2, "0")}`;

               const inDaylight = sMin >= dSrMin && (sMin + durHours * 60) <= dSsMin;
               cands.push({
                 dateStr, startIdx: i, startMin: sMin, startHm, endHm, durHours,
                 hasFullWindow: true, inDaylight,
                 off, on, effMode, primaryScore, rainComplete, rainTotal, isDry: rain.isDry,
                 wind, weather, minT, maxT, worstMud, asphalt, routeMatch
               });
             }
           }

           const ranked = rankRideCandidates(cands, rideType);

           // Selecteer top 3 voldoende onderscheidende opties (op dezelfde dag minstens 2u uit elkaar)
           const picked = [];
           for (const c of ranked) {
             const tooClose = picked.some(p => p.dateStr === c.dateStr && Math.abs(p.startMin - c.startMin) < 120);
             if (!tooClose) picked.push(c);
             if (picked.length >= 3) break;
           }
           return picked;
         }

         function buildPlannerAdvice(opt) {
           return buildRideAdvice(opt);
         }

         function renderPlannerModal() {
           const ctrlEl = document.getElementById("plannerControls");
           const resEl = document.getElementById("plannerResults");
           if (!ctrlEl || !resEl || !appData) return;
           const loc = appData.locations[selectedLoc] || appData.locations[appData.default_location];
           if (!loc || !Array.isArray(loc.slots) || !loc.slots.length) {
             resEl.innerHTML = `<p class="modal-note">${tr("Geen voorspellingsdata beschikbaar.", "No forecast data available.")}</p>`;
             return;
           }
           const hUnit = isEn() ? "h" : "u";
           const kmhUnit = isEn() ? "km/h" : "km/u";
           const titleEl = document.getElementById("plannerModalTitle");
           if (titleEl) titleEl.textContent = tr(`🎯 Slimme ritplanner · ${loc.name}`, `🎯 Smart ride planner · ${loc.name}`);

           const typeOpts = [
             ["offroad", tr("🌲 Offroad / Gravel", "🌲 Offroad / Gravel")],
             ["onroad", tr("🛣️ Onroad / Weg", "🛣️ Onroad / Road")],
             ["best", tr("✨ Beste keuze", "✨ Best choice")]
           ];
           const whenOpts = [
             ["today", tr("Vandaag", "Today")],
             ["tomorrow", tr("Morgen", "Tomorrow")],
             ["day_after", tr("Overmorgen", "Day after tomorrow")],
             ["weekend", tr("Weekend", "Weekend")],
             ["week", tr("5 dagen", "5 days")]
           ];

           ctrlEl.innerHTML = `
             <div class="planner-group">
               <div class="loc-section-lbl" style="margin-top:0;">${tr("Type rit", "Ride type")}</div>
               <div class="planner-pills">
                 ${typeOpts.map(([val, lbl]) => `<button type="button" class="planner-pill ${plannerType === val ? "active" : ""}" data-ptype="${val}">${lbl}</button>`).join("")}
          </div>
        </div>
        <div class="planner-group">
          <div class="loc-section-lbl">${tr("Ritduur", "Duration")}</div>
          <div class="planner-pills">
            ${[1, 2, 3, 4, 5, 6, 7, 8].map(h => `<button type="button" class="planner-pill ${plannerDur === h ? "active" : ""}" data-pdur="${h}">${h}${hUnit}</button>`).join("")}
          </div>
        </div>
        <div class="planner-group" style="margin-bottom:0.2rem;">
          <div class="loc-section-lbl">${tr("Wanneer", "When")}</div>
          <div class="planner-pills">
            ${whenOpts.map(([val, lbl]) => `<button type="button" class="planner-pill ${plannerWhen === val ? "active" : ""}" data-pwhen="${val}">${lbl}</button>`).join("")}
          </div>
        </div>
            `;

           const options = computeSmartPlan(loc, plannerType, plannerDur, plannerWhen);
           if (!options.length) {
             const emptyMsg = (() => {
               const matchDates = getPlannerMatchingDates(loc, plannerWhen);
               if (matchDates.length && matchDates.every((d) => {
                 const s = (loc.daily_sun && loc.daily_sun[d]) || { sunrise: loc.sunrise, sunset: loc.sunset };
                 return hmToMinutes(s.sunrise) === null || hmToMinutes(s.sunset) === null;
               })) {
                 return tr("⚠️ Daglichtgegevens ontbreken", "⚠️ Daylight data missing");
               }
               if (plannerWhen === "weekend") {
                 const wkDates = getPlannerMatchingDates(loc, "weekend");
                 if (!wkDates.length) {
                   return tr(
                     "Het volgende weekend valt buiten de 5-daagse voorspelling. Kies 'Morgen' of '5 dagen'.",
                     "Next weekend falls outside the 5-day forecast window. Choose 'Tomorrow' or '5 days'."
                   );
                 }
                 const nowBrStr = brusselsNow().dateStr;
                 if (wkDates.length === 1 && wkDates[0] === nowBrStr && !computeSmartPlan(loc, plannerType, 1, "weekend").length) {
                   return tr(
                     "Voor vandaag is er geen daglicht meer over en het volgende weekend valt buiten de 5-daagse voorspelling. Kies 'Morgen' of '5 dagen'.",
                     "No daylight remains today and next weekend falls outside the 5-day forecast window. Choose 'Tomorrow' or '5 days'."
                   );
                 }
                 return tr(
                   `Er zijn wel weekenduren beschikbaar, maar geen volledig daglicht-ritvenster van ${plannerDur}u. Probeer een kortere ritduur of kies '5 dagen'.`,
                   `Weekend hours are available, but no full ${plannerDur}h daylight window fits. Try a shorter duration or choose '5 days'.`
                 );
               }
               return tr(
                 "Geen volledig daglicht-ritvenster gevonden voor deze keuze. Probeer een kortere ritduur of kies 'Morgen' / '5 dagen'.",
                 "No full daylight ride window found for this selection. Try a shorter duration or choose 'Tomorrow' / '5 days'."
               );
             })();
             resEl.innerHTML = `<p class="modal-note" style="padding:0.4rem 0;">${emptyMsg}</p>`;
           } else {
             const hasMultiple = options.length > 1;
             const prepared = options.map((opt, idx) => {
               const { dayLbl } = formatTimeLabel(loc.slots[opt.startIdx].time);
               const modeIcon = opt.effMode === "offroad" ? "🌲" : "🛣️";
               const modeLbl = opt.effMode === "offroad" ? "Offroad" : "Onroad";
               const tempStr = opt.minT !== null && opt.maxT !== null
                 ? (Math.abs(opt.maxT - opt.minT) >= 0.1 ? `${opt.minT.toFixed(1)}–${opt.maxT.toFixed(1)}°C` : `${opt.minT.toFixed(1)}°C`)
                 : "—";
               const rainStr = formatRainMm(opt.rainTotal, opt.rainComplete);
               const bft = opt.wind.bft ?? kmhToBft(opt.wind.speed_kmh);
               const windSpd = Math.round(opt.wind.speed_kmh);
               const windDir = trCompass(opt.wind.depart_compass);
               const surfKey = opt.effMode === "offroad"
                 ? `mud:${opt.worstMud?.score ?? 0}`
                 : `asphalt:${opt.asphalt.level}`;
               const surfHtml = opt.effMode === "offroad"
                 ? `🟤 ${tr("Modder", "Mud")}: <strong>${opt.worstMud?.score ?? 0}/100</strong>`
                 : `🛣️ <strong>${escapeHtml(opt.asphalt.label)}</strong>`;
               const surfNum = opt.effMode === "offroad" ? (opt.worstMud?.score ?? 0) : (opt.asphalt.penalty ?? 0);
               const optSlots = loc.slots.slice(opt.startIdx, opt.startIdx + opt.durHours);
               const { hasThunder, hasFreezing } = getSevereWeatherFlags(optSlots);
               return {
                 opt, idx, dayLbl, modeIcon, modeLbl, tempStr, rainStr, bft, windSpd, windDir,
                 surfKey, surfHtml, surfNum, hasThunder, hasFreezing,
                 tempAvg: opt.minT !== null && opt.maxT !== null ? (opt.minT + opt.maxT) / 2 : null,
                 routeKey: opt.routeMatch ? `${opt.routeMatch.route.name}|${opt.routeMatch.route.distance_km}` : "",
               };
             });

             const mkRow = (label, keys, cellsHtml, bestValues = null, prefer = "none") => {
               const allSame = !hasMultiple || keys.every(k => k === keys[0]);
               const cls = hasMultiple ? (allSame ? "is-same" : "is-diff") : "";
               const tag = hasMultiple
                 ? (allSame
                   ? `<span class="planner-cmp-tag same" title="${tr("Gelijk voor alle opties", "Same across all options")}">=</span>`
                   : `<span class="planner-cmp-tag diff" title="${tr("Verschil tussen opties", "Differs between options")}">≠</span>`)
                 : "";
               let bestTarget = null;
               if (hasMultiple && !allSame && Array.isArray(bestValues)) {
                 const nums = bestValues.filter(v => typeof v === "number" && Number.isFinite(v));
                 if (nums.length >= 2) {
                   bestTarget = prefer === "min" ? Math.min(...nums) : prefer === "max" ? Math.max(...nums) : null;
                 }
               }
               return `<tr class="${cls}">
                 <td class="planner-cmp-lbl">${tag}${escapeHtml(label)}</td>
                 ${cellsHtml.map((html, i) => {
                   const isBest = bestTarget !== null && bestValues[i] === bestTarget;
                   return `<td class="${isBest ? "is-best" : ""}">${html}</td>`;
                 }).join("")}
               </tr>`;
             };

             const rowsHtml = [
               mkRow(
                 tr("Score", "Score"),
                 prepared.map(p => `${p.opt.effMode}:${p.opt.primaryScore}`),
                 prepared.map(p => `<span class="badge" style="background:${scoreColor(p.opt.primaryScore)}">${p.modeIcon} ${p.modeLbl}: ${p.opt.primaryScore}/100</span>`),
                 prepared.map(p => p.opt.primaryScore),
                 "max"
               ),
               mkRow(
                 tr("Temperatuur", "Temperature"),
                 prepared.map(p => `${p.opt.weather.icon}|${p.tempStr}`),
                 prepared.map(p => `${escapeHtml(p.opt.weather.icon)} <strong>${p.tempStr}</strong>`),
                 prepared.map(p => p.tempAvg),
                 "max"
               ),
               mkRow(
                 tr("Neerslag", "Rain"),
                 prepared.map(p => p.rainStr),
                 prepared.map(p => `<span title="${p.opt.rainComplete ? "" : tr("Neerslagvoorspelling onvolledig", "Incomplete precipitation forecast")}">🌧️ <strong>${p.rainStr}</strong></span>`),
                 prepared.map(p => p.opt.rainTotal),
                 "min"
               ),
               mkRow(
                 tr("Wind", "Wind"),
                 prepared.map(p => `${p.bft}|${p.windSpd}|${p.windDir}`),
                 prepared.map(p => `💨 <strong>${p.bft} Bft · ${p.windSpd} ${kmhUnit}</strong><div style="font-size:0.82rem;color:var(--text-muted);">${tr("vertrek", "depart")} ${p.windDir}</div>`),
                 prepared.map(p => p.windSpd),
                 "min"
               ),
               mkRow(
                 tr("Ondergrond", "Surface"),
                 prepared.map(p => p.surfKey),
                 prepared.map(p => p.surfHtml),
                 prepared.map(p => p.surfNum),
                 "min"
               ),
               ...(prepared.some(p => p.opt.routeMatch) ? [mkRow(
                 tr("Route", "Route"),
                 prepared.map(p => p.routeKey),
                 prepared.map(p => p.opt.routeMatch
                   ? `🚴 <strong>${escapeHtml(p.opt.routeMatch.route.name)}</strong> <span style="color:var(--text-muted);">(${p.opt.routeMatch.route.distance_km} km)</span>`
                   : "—")
               )] : []),
             ].join("");

             const legendHtml = hasMultiple
               ? `<div class="planner-cmp-legend"><span><span class="planner-cmp-tag diff">≠</span>${tr("verschil", "differs")}</span><span><span class="planner-cmp-tag same">=</span>${tr("gelijk", "same")}</span></div>`
               : "";

             resEl.innerHTML = `
               <div class="planner-cmp-headbar">
                 <div class="loc-section-lbl" style="margin:0;">${tr("Beste opties (klik op een kolom om te bekijken)", "Best options (click a column to open)")}</div>
                 ${legendHtml}
               </div>
               <div class="planner-cmp-wrap">
                 <table class="planner-cmp-table cols-${prepared.length}">
                   <thead>
                     <tr>
                       <th class="planner-cmp-lblcol">${tr("Kenmerk", "Metric")}</th>
                       ${prepared.map(p => {
                         const rankBadge = p.idx === 0 ? tr("🏆 Beste optie", "🏆 Best option") : `${tr("Optie", "Option")} #${p.idx + 1}`;
                         const warnHtml = p.hasThunder
                           ? `<div style="color:var(--err);font-size:0.78rem;font-weight:700;">⛈️ ${tr("Onweer verwacht — niet veilig om te fietsen", "Thunderstorm expected — unsafe to ride")}</div>`
                           : p.hasFreezing
                             ? `<div style="color:var(--err);font-size:0.78rem;font-weight:700;">🧊 ${tr("Aanvriezende regen/ijzel verwacht — gevaarlijk glad", "Freezing rain/ice expected — hazardous roads")}</div>`
                             : "";
                         return `<th>
                           <button type="button" class="planner-col-btn ${p.idx === 0 ? "is-top" : ""}" data-plan-idx="${p.opt.startIdx}">
                             <span style="font-size:0.84rem;font-weight:700;color:${p.idx === 0 ? "var(--ok)" : "var(--text-muted)"};">${rankBadge}</span>
                             <span style="font-size:0.94rem;font-weight:700;">${escapeHtml(p.dayLbl)} ${p.opt.startHm}–${p.opt.endHm}</span>
                             ${warnHtml}
                           </button>
                         </th>`;
                       }).join("")}
                     </tr>
                   </thead>
                   <tbody>${rowsHtml}</tbody>
                 </table>
               </div>
               <div class="planner-cmp-advice">🏆 ${escapeHtml(buildPlannerAdvice(options[0]))}</div>
             `;
           }

           ctrlEl.querySelectorAll("[data-ptype]").forEach(btn => {
             btn.addEventListener("click", () => {
               plannerType = btn.dataset.ptype;
               renderPlannerModal();
               ctrlEl.querySelector(`[data-ptype="${plannerType}"]`)?.focus();
             });
           });
           ctrlEl.querySelectorAll("[data-pdur]").forEach(btn => {
             btn.addEventListener("click", () => {
               plannerDur = Number(btn.dataset.pdur);
               renderPlannerModal();
               ctrlEl.querySelector(`[data-pdur="${plannerDur}"]`)?.focus();
             });
           });
           ctrlEl.querySelectorAll("[data-pwhen]").forEach(btn => {
             btn.addEventListener("click", () => {
               plannerWhen = btn.dataset.pwhen;
               renderPlannerModal();
               ctrlEl.querySelector(`[data-pwhen="${plannerWhen}"]`)?.focus();
             });
           });
           resEl.querySelectorAll("[data-plan-idx]").forEach(btn => {
             btn.addEventListener("click", () => {
               const targetIdx = Number(btn.dataset.planIdx);
               if (!Number.isFinite(targetIdx)) return;
               rideHours = plannerDur;
               safeSetStorage(DURATION_KEY, String(rideHours));
               selectedSlotIdx = targetIdx;
               closePlannerModal();
               render(true);
             });
           });
         }

         let plannerPrevFocus = null;
         function openPlannerModal() {
           const modal = document.getElementById("plannerModal");
           if (!modal || !appData) return;
           plannerPrevFocus = document.activeElement && typeof document.activeElement.focus === "function" ? document.activeElement : null;
           if (plannerDur === null) plannerDur = rideHours;
           const nowBr = brusselsNow();
           if (plannerWhen === "today" && nowBr.hour >= 17) plannerWhen = "tomorrow";
           renderPlannerModal();
           modal.classList.add("open");
           document.getElementById("plannerModalClose")?.focus?.({ preventScroll: true });
         }
         function closePlannerModal() {
           const modal = document.getElementById("plannerModal");
           const wasOpen = modal?.classList.contains("open");
           modal?.classList.remove("open");
           const canRestore = plannerPrevFocus && (typeof document.contains === "function" ? document.contains(plannerPrevFocus) : plannerPrevFocus.isConnected !== false);
           if (wasOpen && canRestore && typeof plannerPrevFocus.focus === "function") {
             plannerPrevFocus.focus({ preventScroll: true });
           }
           plannerPrevFocus = null;
           flushPendingSwReload();
         }
         document.getElementById("plannerBtn")?.addEventListener("click", openPlannerModal);
         document.getElementById("plannerModalClose")?.addEventListener("click", closePlannerModal);
         document.getElementById("plannerModal")?.addEventListener("click", (e) => {
           if (e.target.id === "plannerModal") closePlannerModal();
         });
         document.addEventListener("keydown", (e) => {
           const modalClosers = [
             ["rainModelsModal", closeRainModelsModal],
             ["scoreInfoModal", closeScoreInfoModal],
             ["beaufortModal", closeBeaufortModal],
             ["tyrePressureModal", closeTyrePressureModal],
             ["locationModal", closeLocationModal],
             ["prefsModal", () => document.getElementById("prefsModal")?.classList.remove("open")],
             ["plannerModal", closePlannerModal],
             ["gpxModal", closeGpxModal],
           ];
           const activeEntry = modalClosers.find(([id]) => document.getElementById(id)?.classList.contains("open"));
           if (!activeEntry) return;
           if (e.key === "Escape") {
             activeEntry[1]();
             return;
           }
           if (e.key === "Tab") {
             const modalEl = document.getElementById(activeEntry[0]);
             const focusables = modalEl
               ? Array.from(modalEl.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
                   .filter(el => el.offsetParent !== null)
               : [];
             if (!focusables.length) return;
             const first = focusables[0];
             const last = focusables[focusables.length - 1];
             if (e.shiftKey) {
               if (document.activeElement === first || !modalEl.contains(document.activeElement)) {
                 e.preventDefault();
                 last.focus();
               }
             } else if (document.activeElement === last || !modalEl.contains(document.activeElement)) {
               e.preventDefault();
               first.focus();
             }
           }
         });

         // --- GPX Route Check modal (100% client-side) ---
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

         const GPX_BIKE_SPEEDS = { gravel: 21, mtb: 17, road: 25 };
         let gpxData = null;
         let gpxError = null;
         let gpxBike = "gravel";
         let gpxBikeUserChosen = false;
         let gpxAutoRoadNote = false;
         let gpxSlotIdx = null;
         let gpxStartTime = null;
         let gpxMapStyle = "dark";
         let gpxMapView = { zoom: null, cx: null, cy: null, fitZoom: null, fitLat: null, fitLon: null, centerLat: null, centerLon: null };
         let gpxLastWb = null;
         let gpxLastWind = null;
         let gpxSegStepKm = 10;
         let gpxSurfaceState = { key: null, loading: false, data: null };
         let gpxSurfaceReqSeq = 0;
         let gpxSurfaceController = null;
         // De publieke PWA meldt het delen vóór de bestandskeuze. Alleen de privéversie gebruikt de schakelaar.
         let gpxSurfaceEnabled = !IS_PRIVATE_HOST || safeGetStorage("ridecheck_gpx_surface_enabled") === "1";
         function resetGpxSurface() {
           ++gpxSurfaceReqSeq;
           gpxSurfaceController?.abort();
           gpxSurfaceController = null;
           gpxSurfaceState = { key: null, loading: false, data: null, error: false };
         }
        let gpxPoisState = { key: null, loading: false, pois: null, error: false };
        let gpxSelectedPoi = null;
         let gpxLoadSeq = 0;
         let gpxLoadingRemote = false;
         let pendingGpxAction = null;
         let pendingSwReload = false;

         function gpxHaversine(lat1, lon1, lat2, lon2) {
           const R = 6371000;
           const toRad = Math.PI / 180;
           const p1 = lat1 * toRad, p2 = lat2 * toRad;
           const dp = (lat2 - lat1) * toRad, dl = (lon2 - lon1) * toRad;
           const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
           return 2 * R * Math.asin(Math.sqrt(Math.min(1, a)));
         }

         function gpxBearing(lat1, lon1, lat2, lon2) {
           const toRad = Math.PI / 180;
           const p1 = lat1 * toRad, p2 = lat2 * toRad, dl = (lon2 - lon1) * toRad;
           const y = Math.sin(dl) * Math.cos(p2);
           const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
           return ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
         }

         function gpxDegToCompass(deg) {
           return COMPASS_16[Math.floor(((deg % 360) + 360 + 11.25) / 22.5) % 16];
         }

         function formatDurationHm(hoursFloat) {
           const totalMin = Math.round(hoursFloat * 60);
           const h = Math.floor(totalMin / 60);
           const m = totalMin % 60;
           const hU = isEn() ? "h" : "u";
           return h > 0 ? `${h}${hU}${String(m).padStart(2, "0")}` : `${m} min`;
         }

         function getGpxChildTextNS(doc, parentTag, childTag) {
           const parents = doc.getElementsByTagNameNS("*", parentTag);
           for (const p of parents) {
             for (const ch of p.children) {
               if (ch.localName === childTag) {
                 const txt = (ch.textContent || "").trim();
                 if (txt) return txt;
               }
             }
           }
           return "";
         }

         function detectBikeFromGpxDoc(doc, routeName, fileName) {
           const typeTxt = [
             getGpxChildTextNS(doc, "trk", "type"),
             getGpxChildTextNS(doc, "rte", "type"),
             getGpxChildTextNS(doc, "metadata", "type")
           ].filter(Boolean).join(" ");
           const matchType = (s) => {
             if (!s) return null;
             if (/\b(mtb|mountain[\s_-]?bik\w*|atb|vtt|enduro|singletrack|trail[\s_-]?ride|xc)\b/i.test(s)) return "mtb";
             if (/\b(gravel\w*|cyclocross|cx|bikepack\w*)\b/i.test(s)) return "gravel";
             if (/^(road|road[\s_-]?(bik\w*|cycl\w*|ride)|racing)$/i.test(s.trim()) || /\b(road[\s_-]?(bik\w*|cycl\w*|ride)|racefiets|wegfiets|koersfiets|wielren\w*|rennrad)\b/i.test(s)) return "road";
             return null;
           };
           const fromType = matchType(typeTxt);
           if (fromType) return fromType;
           const metaTxt = [
             getGpxChildTextNS(doc, "metadata", "keywords"),
             getGpxChildTextNS(doc, "trk", "desc"),
             getGpxChildTextNS(doc, "metadata", "desc"),
             routeName,
             fileName
           ].filter(Boolean).join(" ");
           return matchType(metaTxt);
         }

         function parseGpxText(xmlText, fileName, seq = gpxLoadSeq) {
           if (xmlText.length > MAX_GPX_BYTES || /<!DOCTYPE/i.test(xmlText)) {
             throw new Error(tr("GPX-bestand te groot of onveilige XML.", "GPX file too large or unsafe XML."));
           }
           // Limit DOM construction before parsing. The XML parser and parent checks
           // below are authoritative for namespaces, hierarchy and well-formedness.
           let elements = 0, points = 0, groups = 0;
           for (const match of xmlText.matchAll(/<([^!?/\s<>][^\s/<>]*)/g)) {
             const name = match[1].slice(match[1].lastIndexOf(":") + 1);
             if ((name === "trkpt" || name === "rtept") && ++points > 100000) {
               throw new Error(tr("GPX bevat te veel punten (maximaal 100.000).", "GPX contains too many points (maximum 100,000)."));
             }
             if ((name === "trkseg" || name === "rte") && ++groups > 256) {
               throw new Error(tr("GPX bevat te veel segmenten (maximaal 256).", "GPX contains too many segments (maximum 256)."));
             }
             if (++elements > 500000) throw new Error(tr("GPX bevat te veel XML-elementen.", "GPX contains too many XML elements."));
           }
           return readGpxPoints(xmlText, fileName, seq);
         }

         async function readGpxPoints(xmlText, fileName, seq) {
           const parser = new DOMParser();
           const doc = parser.parseFromString(xmlText, "application/xml");
           if (doc.querySelector("parsererror") || doc.documentElement?.localName !== "gpx") {
             throw new Error(tr("Ongeldig GPX/XML-bestand.", "Invalid GPX/XML file."));
           }
           if (doc.getElementsByTagNameNS("*", "trkpt").length + doc.getElementsByTagNameNS("*", "rtept").length > 100000) {
             throw new Error(tr("GPX bevat te veel punten (maximaal 100.000).", "GPX contains too many points (maximum 100,000)."));
           }
           const rawName = getGpxChildTextNS(doc, "trk", "name")
             || getGpxChildTextNS(doc, "rte", "name")
             || getGpxChildTextNS(doc, "metadata", "name")
             || (doc.getElementsByTagNameNS("*", "name")[0]?.textContent || "").trim();
           const routeName = rawName || fileName.replace(/\.gpx$/i, "");
           const detectedBikeFromGpx = detectBikeFromGpxDoc(doc, routeName, fileName);

           // Only direct GPX children belong to a route. A nested group must
           // never cause the same point to be read again through an ancestor.
           const root = doc.documentElement;
           const tracks = Array.from(doc.getElementsByTagNameNS("*", "trkseg"));
           const routes = Array.from(doc.getElementsByTagNameNS("*", "rte"));
           const hasTrackPts = tracks.some(g => Array.from(g.children).some(c => c.localName === "trkpt"));
           const useTracks = hasTrackPts || !routes.length;
           const groups = useTracks ? tracks : routes;
           const pointName = useTracks ? "trkpt" : "rtept";
           const numRe = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
           const pts = [];
           let segIdx = 0, visited = 0;
           for (const group of groups) {
             const parent = group.parentElement;
             if (useTracks ? parent?.localName !== "trk" || parent.parentElement !== root : parent !== root) {
               throw new Error(tr("Ongeldig GPX/XML-bestand.", "Invalid GPX/XML file."));
             }
             let firstInSeg = true;
             for (const el of group.children) {
               if (++visited % 2048 === 0) {
                 await new Promise(resolve => setTimeout(resolve, 0));
                 if (seq !== gpxLoadSeq) throw new DOMException("Cancelled", "AbortError");
               }
               if (el.localName !== pointName) continue;
               const lat = parseFloat(el.getAttribute("lat"));
               const lon = parseFloat(el.getAttribute("lon"));
               if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
               let ele = null, ts = null;
               for (const child of el.children) {
                 if (child.localName === "ele") {
                   const rawEle = (child.textContent || "").trim();
                   ele = numRe.test(rawEle) ? Number(rawEle) : null;
                 }
                 if (child.localName === "time") ts = Date.parse(child.textContent.trim());
               }
               pts.push({
                 lat, lon,
                 ele: Number.isFinite(ele) ? ele : null,
                 ts: Number.isFinite(ts) ? ts : null,
                 newSeg: firstInSeg,
                 segIdx
               });
               firstInSeg = false;
             }
             if (!firstInSeg) segIdx++;
           }
           if (pts.length < 2) {
             throw new Error(tr("Geen track- of routepunten gevonden in dit GPX-bestand.", "No track or route points found in this GPX file."));
           }
           const g = buildGpxFromPoints(pts, routeName, fileName);
           if (g.totalDistM < 10) {
             throw new Error(tr("GPX-route heeft geen bruikbare afstand (< 10 m).", "GPX route has no usable distance (< 10 m)."));
           }
           g.detectedBikeFromGpx = detectedBikeFromGpx;
           return g;
         }

         function buildGpxFromPoints(pts, routeName, fileName, opts = {}) {
           let totalDistM = 0;
           let movingSec = 0;
           let movingDistM = 0;
           let elapsedSec = 0;
           let elapsedDistM = 0;
           let rawElevGain = 0;
           let smoothedElevGain = 0;
           let refEle = null;
           let minEle = Infinity, maxEle = -Infinity;
           let elevLegs = 0;
           const segs = [];
           const cumDists = [];

           for (let i = 0; i < pts.length; i++) {
             if (pts[i].ele !== null) {
               if (pts[i].ele < minEle) minEle = pts[i].ele;
               if (pts[i].ele > maxEle) maxEle = pts[i].ele;
             }
             if (i === 0 || pts[i].newSeg) {
               refEle = pts[i].ele;
               cumDists.push(totalDistM);
               continue;
             }
             const d = gpxHaversine(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
             totalDistM += d;
             if (!Number.isFinite(totalDistM) || totalDistM > 2000000 || d > 300000) {
               throw new Error(tr("GPX te lang. Maximaal 2.000 km per route en 300 km tussen opeenvolgende punten.", "GPX too long. Maximum 2,000 km per route and 300 km between consecutive points."));
             }
             cumDists.push(totalDistM);
             if (pts[i].ts !== null && pts[i - 1].ts !== null) {
               const dtSec = (pts[i].ts - pts[i - 1].ts) / 1000;
               if (dtSec > 0) {
                 elapsedSec += dtSec;
                 elapsedDistM += d;
                 const speedMs = d / dtSec;
                 if ((dtSec <= 120 && speedMs >= 0.6) || (dtSec > 120 && dtSec <= 1800 && speedMs >= 1.5)) {
                   movingSec += dtSec;
                   movingDistM += d;
                 }
               }
             }
             const b = gpxBearing(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
             let de = 0;
             let segGain = 0;
             if (pts[i].ele !== null && pts[i - 1].ele !== null) {
               elevLegs++;
               de = pts[i].ele - pts[i - 1].ele;
               if (de > 0) rawElevGain += de;
               if (refEle !== null) {
                 if (pts[i].ele - refEle >= 2.5) {
                   segGain = pts[i].ele - refEle;
                   smoothedElevGain += segGain;
                   refEle = pts[i].ele;
                 } else if (refEle - pts[i].ele >= 2.5) {
                   refEle = pts[i].ele;
                 }
               } else {
                 refEle = pts[i].ele;
               }
             }
             segs.push({ d, b, gain: segGain, cum: totalDistM, lat: pts[i].lat, lon: pts[i].lon });
           }

           const hasElev = elevLegs >= 1;
           // Start/einde & verste punt
           const start = pts[0], end = pts[pts.length - 1];
           const startEndGapM = gpxHaversine(start.lat, start.lon, end.lat, end.lon);
           const isLoop = totalDistM >= 300 && startEndGapM <= Math.min(2500, totalDistM * 0.15);
           let maxFromStart = 0, furthestIdx = 0;
           for (let i = 0; i < pts.length; i++) {
             const d = gpxHaversine(start.lat, start.lon, pts[i].lat, pts[i].lon);
             if (d > maxFromStart) { maxFromStart = d; furthestIdx = i; }
           }
           const furthestBearing = gpxBearing(start.lat, start.lon, pts[furthestIdx].lat, pts[furthestIdx].lon);

           // Hoogteprofiel samples (~80 punten met lineaire interpolatie op vaste afstandsintervallen)
           const profile = [];
           if (hasElev && totalDistM > 0) {
             const steps = 80;
             let ptr = 0;
             let elevRunId = 0;
             let prevSegIdx = null;
             let hadGap = false;
             for (let s = 0; s <= steps; s++) {
               const targetD = (s / steps) * totalDistM;
               while (ptr < cumDists.length - 1 && cumDists[ptr] < targetD) ptr++;
               let e = pts[ptr].ele;
               let pLat = pts[ptr].lat, pLon = pts[ptr].lon;
               const pSegIdx = pts[ptr].segIdx ?? 0;
               if (ptr > 0 && !pts[ptr].newSeg) {
                 const prevD = cumDists[ptr - 1];
                 const nextD = cumDists[ptr];
                 const prevE = pts[ptr - 1].ele;
                 if (nextD > prevD) {
                   const frac = Math.max(0, Math.min(1, (targetD - prevD) / (nextD - prevD)));
                   pLat = pts[ptr - 1].lat + (pts[ptr].lat - pts[ptr - 1].lat) * frac;
                   pLon = pts[ptr - 1].lon + (pts[ptr].lon - pts[ptr - 1].lon) * frac;
                   if (prevE !== null && e !== null) {
                     e = prevE + (e - prevE) * frac;
                   } else if (frac < 1 && prevE === null) {
                     e = null;
                   } else if (frac > 0 && e === null) {
                     e = null;
                   }
                 }
               }
               if (e !== null) {
                 if (prevSegIdx !== null && (pSegIdx !== prevSegIdx || hadGap)) elevRunId++;
                 prevSegIdx = pSegIdx;
                 hadGap = false;
                 profile.push({ km: targetD / 1000, ele: e, lat: pLat, lon: pLon, segIdx: elevRunId });
               } else {
                 hadGap = true;
               }
             }
           }

           // Steilste klimmetjes (~250m venster, >= 4.5%, binnen hetzelfde segment)
           const climbs = [];
           if (hasElev) {
             // Two monotonic pointers per track segment: O(n) even for duplicate points.
             let startIdx = 0;
             while (startIdx < pts.length) {
               let endIdx = startIdx + 1;
               while (endIdx < pts.length && !pts[endIdx].newSeg) endIdx++;
               let j = startIdx + 1;
               for (let i = startIdx; i < endIdx - 1;) {
                 j = Math.max(j, i + 1);
                 while (j < endIdx && cumDists[j - 1] - cumDists[i] < 250) j++;
                 const segD = cumDists[j - 1] - cumDists[i];
                 const eStart = pts[i].ele, eEnd = pts[j - 1].ele;
                 if (segD >= 150 && eStart !== null && eEnd !== null) {
                   const de = eEnd - eStart;
                   const grad = (de / segD) * 100;
                   if (grad >= 4.5 && de >= 10) {
                     climbs.push({ km: cumDists[i] / 1000, grad, gain: de, lenM: segD });
                     i = j;
                     continue;
                   }
                 }
                 i++;
               }
               startIdx = endIdx;
             }
             climbs.sort((a, b) => b.grad - a.grad);
           }

           // Bodemtype & gemeenten in Vlaams-Brabant (indien binnen 12 km van een gemeente)
           const muniMap = new Map();
           let inVbDistM = 0;
           let loamDistM = 0, sandyLoamDistM = 0, sandDistM = 0;
           for (const seg of segs) {
             let best = null, bestD = Infinity;
             for (const m of VB_SOIL_MUNIS) {
               // Outside this box no municipality can be within 12 km.
               if (Math.abs(seg.lat - m[1]) > 0.11 || Math.abs(seg.lon - m[2]) > 0.18) continue;
               const dm = gpxHaversine(seg.lat, seg.lon, m[1], m[2]);
               if (dm < bestD) { bestD = dm; best = m; }
             }
             if (best && bestD <= 12000) {
               inVbDistM += seg.d;
               if (best[3] === "leem") loamDistM += seg.d;
               else if (best[3] === "zandleem") sandyLoamDistM += seg.d;
               else sandDistM += seg.d;
               const cur = muniMap.get(best[0]) || { name: best[0], soil: best[3], factor: best[4], distM: 0 };
               cur.distM += seg.d;
               muniMap.set(best[0], cur);
             }
           }
           const munis = Array.from(muniMap.values()).sort((a, b) => b.distM - a.distM);
           const soilCoverage = totalDistM > 0 ? inVbDistM / totalDistM : 0;

           // Downsampled trackpunten voor kaartweergave (~260 punten max) + bounding box
           let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
           for (const p of pts) {
             if (p.lat < minLat) minLat = p.lat;
             if (p.lat > maxLat) maxLat = p.lat;
             if (p.lon < minLon) minLon = p.lon;
             if (p.lon > maxLon) maxLon = p.lon;
           }
           const mapStep = Math.max(1, Math.floor(pts.length / 260));
           const mapPts = [];
           for (let i = 0; i < pts.length; i++) {
             if (i === 0 || i === pts.length - 1 || pts[i].newSeg || (i + 1 < pts.length && pts[i + 1].newSeg) || i % mapStep === 0) {
               mapPts.push({ lat: pts[i].lat, lon: pts[i].lon, cum: cumDists[i], segIdx: pts[i].segIdx });
             }
           }

           // ~250 gelijkmatig verdeelde punten per segment (polyline6, gescheiden door ',') voor /api/surface
           // 2-staps budgetverdeling: eerst 2 per segment, daarna rest proportioneel (garandeert totaal <= 250)
           const encodePolyline6 = (segList) => {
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
           };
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

           const effSec = movingSec >= 60 ? movingSec : (elapsedSec >= 60 ? elapsedSec : 0);
           const effDistM = movingSec >= 60 ? movingDistM : elapsedDistM;

           const hasOverrideSpeed = Object.prototype.hasOwnProperty.call(opts, "overrideAvgSpeedKmh");
           const avgSpeedKmh = hasOverrideSpeed ? opts.overrideAvgSpeedKmh : (effSec >= 60 ? (effDistM / 1000) / (effSec / 3600) : null);
           const movingHours = Object.prototype.hasOwnProperty.call(opts, "overrideMovingHours") ? opts.overrideMovingHours : (effSec >= 60 ? effSec / 3600 : null);

           // Richtingbehoudende wind-bins (24 tijd-/afstandsblokken × 36 richtingssectoren van 10°),
           // met oorspronkelijke koersen per sector voor exacte evaluatie op de 60°/120°-grenzen.
           let windBins = null;
           if (segs.length > 400) {
             const nChunks = 24;
             const chunkSize = Math.ceil(segs.length / nChunks);
             windBins = [];
             for (let i = 0; i < segs.length; i += chunkSize) {
               const sectorD = new Float64Array(36);
               const sectorG = new Float64Array(36);
               const sectorSegs = Array.from({ length: 36 }, () => []);
               const endI = Math.min(segs.length, i + chunkSize);
               for (let j = i; j < endI; j++) {
                 const s = segs[j];
                 if (s.d <= 0) continue;
                 const bIdx = Math.round((((s.b % 360) + 360) % 360) / 10) % 36;
                 sectorD[bIdx] += s.d;
                 sectorG[bIdx] += s.gain || 0;
                 sectorSegs[bIdx].push({ d: s.d, b: s.b });
               }
               for (let k = 0; k < 36; k++) {
                 if (sectorD[k] > 0) windBins.push({ d: sectorD[k], b: k * 10, gain: sectorG[k], exactSegs: sectorSegs[k] });
               }
             }
           }

           return {
             fileName,
             routeName,
             isReversed: !!opts.isReversed,
             rawPts: pts,
             startLat: start.lat,
             totalDistKm: totalDistM / 1000,
             totalDistM,
             avgSpeedKmh,
             movingHours,
             smoothedElevGain: hasElev ? Math.round(smoothedElevGain) : null,
             rawElevGain: hasElev ? Math.round(rawElevGain) : null,
             minEle: hasElev ? Math.round(minEle) : null,
             maxEle: hasElev ? Math.round(maxEle) : null,
             hasElev,
             isLoop,
             startEndGapM: Math.round(startEndGapM),
             furthestKm: maxFromStart / 1000,
             furthestCompass: gpxDegToCompass(furthestBearing),
             profile,
             mapPts,
             surfacePts: opts.preserveSurfacePts ?? surfacePts,
             surfaceTruncatedSegs: opts.preserveSurfaceTruncatedSegs ?? surfaceTruncatedSegs,
             bbox: { minLat, maxLat, minLon, maxLon },
             climbs: climbs.slice(0, 5),
             segs,
             windBins,
             munis,
             soilCoverage,
             loamPct: inVbDistM > 0 ? Math.round((loamDistM / inVbDistM) * 100) : 0,
             sandyLoamPct: inVbDistM > 0 ? Math.round((sandyLoamDistM / inVbDistM) * 100) : 0,
             sandPct: inVbDistM > 0 ? Math.round((sandDistM / inVbDistM) * 100) : 0
           };
         }

         function reverseGpxRoute() {
           if (!gpxData || !Array.isArray(gpxData.rawPts) || gpxData.rawPts.length < 2) return;
           const groups = [];
           for (const p of gpxData.rawPts) {
             if (!groups.length || p.newSeg) groups.push([]);
             groups[groups.length - 1].push(p);
           }
           const revPts = [];
           groups.reverse().forEach((grp, newSegIdx) => {
             const revGrp = grp.slice().reverse();
             revGrp.forEach((p, idx) => {
               revPts.push({
                 lat: p.lat,
                 lon: p.lon,
                 ele: p.ele,
                 ts: null,
                 newSeg: idx === 0,
                 segIdx: newSegIdx
               });
             });
           });
           const nextGpx = buildGpxFromPoints(revPts, gpxData.routeName, gpxData.fileName, {
             isReversed: !gpxData.isReversed,
             overrideAvgSpeedKmh: gpxData.avgSpeedKmh,
             overrideMovingHours: gpxData.movingHours,
             preserveSurfacePts: gpxData.surfacePts,
             preserveSurfaceTruncatedSegs: gpxData.surfaceTruncatedSegs
           });
           nextGpx.detectedBikeFromGpx = gpxData.detectedBikeFromGpx || null;
           if (gpxMudState.key === gpxData.surfacePts && Array.isArray(gpxMudState.anchors) && Array.isArray(gpxMudState.hourlyList)) {
             const totKm = nextGpx.totalDistKm;
             gpxMudState = {
               ...gpxMudState,
               anchors: gpxMudState.anchors.slice().reverse().map(a => ({
                 ...a,
                 kmStart: Math.max(0, totKm - a.kmEnd),
                 kmEnd: Math.max(0, totKm - a.kmStart)
               })),
               hourlyList: gpxMudState.hourlyList.slice().reverse()
             };
           } else if (gpxMudState.loading) {
             // Lopende modderprofiel-aanvraag voor de oude rijrichting ongeldig maken
             if (typeof gpxMudRequestSeq === "number") gpxMudRequestSeq++;
             gpxMudState = { key: null, loading: false, anchors: null, hourlyList: null, error: false, fetchedAt: 0 };
           }
           gpxData = nextGpx;
           renderGpxModal();
           if (!gpxData.isLoop && typeof syncLocationToGpxStart === "function") {
             syncLocationToGpxStart(gpxData, ++gpxLoadSeq);
           }
         }

         function computeGpxWindBreakdown(gpx, windFromDeg, winSlots, estHours, rainSlots = null, totalsOnly = false) {
           let head = 0, cross = 0, tail = 0;
           let headSpdW = 0, crossSpdW = 0, tailSpdW = 0;
           const stepKm = gpxSegStepKm || 10;
           const totM = gpx.totalDistM || 1;
           const totKm = gpx.totalDistKm || (totM / 1000);
           const bounds = [];
           if (totKm >= 4 * stepKm) {
             const stepM = stepKm * 1000;
             let cur = 0;
             while (cur < totM - 1e-3 && bounds.length < 30) {
               let nxt = Math.min(totM, cur + stepM);
               if (totM - nxt > 0 && totM - nxt < 500) nxt = totM;
               if (bounds.length === 29) nxt = totM;
               bounds.push([cur, nxt]);
               cur = nxt;
             }
           } else {
             const qLen4 = totM / 4;
             for (let k = 0; k < 4; k++) bounds.push([k * qLen4, k === 3 ? totM : (k + 1) * qLen4]);
           }
           const nSegs = bounds.length;
           const quarters = bounds.map(([startM, endM]) => ({ startM, endM, head: 0, cross: 0, tail: 0, dist: 0, gain: 0, sinW: 0, cosW: 0, spdW: 0, tempW: 0, tempD: 0, rainMax: null, rainMissing: false, icon: null }));
           const hasSlots = Array.isArray(winSlots) && winSlots.length > 0;
           const startIso = hasSlots ? winSlots[0]?.time : null;
           const routeHourly = (gpxMudState.key === gpx.surfacePts && Array.isArray(gpxMudState.hourlyList) && gpxMudState.hourlyList.length && startIso)
                             ? gpxMudState.hourlyList
                             : null;
           const routeBaseIdxs = routeHourly ? routeHourly.map(item => {
             const tArr = item?.hourly?.time || [];
             let bi = tArr.indexOf(startIso);
             if (bi < 0) bi = tArr.findIndex(t => t >= startIso);
             return bi;
           }) : null;
           // At most 2,000 km at the minimum supported speed of 8 km/h.
           const effHours = Math.min(250, Math.max(1, estHours || (hasSlots ? winSlots.length : 1)));
           let qi = 0;
           const totalDistM = gpx.totalDistM || 1;
           let cum = 0;
           const iterSegs = (totalsOnly && Array.isArray(gpx.windBins) && gpx.windBins.length) ? gpx.windBins : gpx.segs;
           for (const seg of iterSegs) {
             if (seg.d <= 0) continue;
             let segRem = seg.d;
             while (segRem > 1e-6) {
               const startFrac = Math.min(0.9999, Math.max(0, (cum + 1e-6) / totalDistM));
               const hourOff = Math.floor(startFrac * effHours);
               const nextHourM = ((hourOff + 1) / effHours) * totalDistM;
               const chunkD = Math.min(segRem, Math.max(1e-6, nextHourM - cum));
               const chunkFrac = chunkD / seg.d;
               const chunkGain = seg.gain * chunkFrac;
               const routeFrac = Math.min(0.9999, Math.max(0, (cum + chunkD * 0.5) / totalDistM));
               const slotIdx = (hasSlots && hourOff < winSlots.length) ? hourOff : -1;
               const validSlot = slotIdx >= 0 ? winSlots[slotIdx] : null;
               const validRainSlot = (Array.isArray(rainSlots) && hourOff < rainSlots.length) ? rainSlots[hourOff] : validSlot;
               let segSpd = (validSlot && Number.isFinite(validSlot.wind?.speed_kmh)) ? validSlot.wind.speed_kmh : null;
               let segFromDeg = (validSlot && Number.isFinite(validSlot.wind?.from_deg)) ? validSlot.wind.from_deg : null;
               let segTemp = (validSlot && typeof validSlot.temp_c === "number" && Number.isFinite(validSlot.temp_c)) ? validSlot.temp_c : null;
               let segRain = (validRainSlot && typeof validRainSlot.precip_mm === "number" && Number.isFinite(validRainSlot.precip_mm)) ? validRainSlot.precip_mm : null;
               const segIcon = validSlot ? (validSlot.weather?.icon || null) : null;
               if (routeHourly) {
                 const aIdx = Math.min(routeHourly.length - 1, Math.floor(routeFrac * routeHourly.length));
                 const hObj = routeHourly[aIdx]?.hourly;
                 const bi = routeBaseIdxs[aIdx];
                 if (hObj && bi >= 0) {
                   const tLen = (hObj.time || []).length;
                   const pIdx = bi + hourOff;
                   if (pIdx < tLen) {
                     const lDir = hObj.wind_direction_10m?.[pIdx];
                     const lSpd = hObj.wind_speed_10m?.[pIdx];
                     const lTmp = hObj.temperature_2m?.[pIdx];
                     const lPrc = (pIdx + 1 < tLen) ? hObj.precipitation?.[pIdx + 1] : null;
                     if (lDir !== null && lDir !== undefined && Number.isFinite(Number(lDir))) segFromDeg = Number(lDir);
                     if (lSpd !== null && lSpd !== undefined && Number.isFinite(Number(lSpd))) segSpd = Number(lSpd);
                     if (lTmp !== null && lTmp !== undefined && Number.isFinite(Number(lTmp))) segTemp = Number(lTmp);
                     if (lPrc !== null && lPrc !== undefined && Number.isFinite(Number(lPrc))) segRain = segRain === null ? Number(lPrc) : Math.max(segRain, Number(lPrc));
                   }
                 }
               }
               const hasWind = segFromDeg !== null && segSpd !== null;
               let kind = null, wSin = 0, wCos = 0;
               if (hasWind) {
                 const diff = Math.abs((((seg.b - segFromDeg) + 180) % 360 + 360) % 360 - 180);
                 const nearBoundary = Array.isArray(seg.exactSegs) && ((diff > 55 && diff < 65) || (diff > 115 && diff < 125));
                 if (nearBoundary) {
                   const scale = chunkD / (seg.d || 1);
                   for (const es of seg.exactSegs) {
                     const eD = es.d * scale;
                     const eDiff = Math.abs((((es.b - segFromDeg) + 180) % 360 + 360) % 360 - 180);
                     if (eDiff <= 60) { head += eD; headSpdW += segSpd * eD; }
                     else if (eDiff >= 120) { tail += eD; tailSpdW += segSpd * eD; }
                     else { cross += eD; crossSpdW += segSpd * eD; }
                   }
                 } else {
                   kind = diff <= 60 ? "head" : diff >= 120 ? "tail" : "cross";
                   if (kind === "head") { head += chunkD; headSpdW += segSpd * chunkD; }
                   else if (kind === "tail") { tail += chunkD; tailSpdW += segSpd * chunkD; }
                   else { cross += chunkD; crossSpdW += segSpd * chunkD; }
                 }
                 const wRad = (segFromDeg * Math.PI) / 180;
                 wSin = Math.sin(wRad); wCos = Math.cos(wRad);
               }

               // Splits chunk proportioneel over segmentgrenzen heen
               let rem = totalsOnly ? 0 : chunkD;
               let pos = cum;
               while (rem > 1e-6) {
                 while (qi < nSegs - 1 && pos >= quarters[qi].endM - 1e-6) qi++;
                 const qEnd = qi < nSegs - 1 ? quarters[qi].endM : Infinity;
                 const part = Math.min(rem, Math.max(0, qEnd - pos));
                 const frac = part / chunkD;
                 quarters[qi].dist += part;
                 quarters[qi].gain += chunkGain * frac;
                 if (hasWind) {
                   quarters[qi][kind] += part;
                   quarters[qi].sinW += wSin * part;
                   quarters[qi].cosW += wCos * part;
                   quarters[qi].spdW += segSpd * part;
                 }
                 if (segTemp !== null) { quarters[qi].tempW += segTemp * part; quarters[qi].tempD += part; }
                 if (segRain !== null && (quarters[qi].rainMax === null || segRain > quarters[qi].rainMax)) quarters[qi].rainMax = segRain;
                 else if (segRain === null) quarters[qi].rainMissing = true;
                 if (!quarters[qi].icon && segIcon) quarters[qi].icon = segIcon;
                 pos += part;
                 rem -= part;
                 if (part <= 0) break;
               }
               cum += chunkD;
               segRem -= chunkD;
             }
           }
           for (const q of quarters) {
             const wDist = q.head + q.cross + q.tail;
             q.hasWind = wDist > 0;
             const avgDeg = q.hasWind ? (((Math.atan2(q.sinW, q.cosW) * 180) / Math.PI) + 360) % 360 : null;
             const avgSpd = q.hasWind ? (q.spdW / wDist) : null;
             q.windDeg = avgDeg;
             q.windComp = avgDeg !== null ? gpxDegToCompass(avgDeg) : null;
             q.windSpd = avgSpd !== null ? Math.round(avgSpd) : null;
             q.windBft = avgSpd !== null ? kmhToBft(avgSpd) : null;
             q.tempC = q.tempD > 0 ? (q.tempW / q.tempD) : null;
             q.rainMmH = q.rainMax !== null ? Math.round(q.rainMax * 10) / 10 : null;
           }
           const knownWindTot = head + cross + tail;
           const hasWindCoverage = knownWindTot > 0;
           const unknownKm = Math.max(0, (gpx.totalDistKm || (gpx.totalDistM / 1000)) - (knownWindTot / 1000));
           return {
             headKm: head / 1000, crossKm: cross / 1000, tailKm: tail / 1000,
             unknownKm,
             hasWindCoverage,
             headPct: hasWindCoverage ? Math.round((head / knownWindTot) * 100) : null,
             crossPct: hasWindCoverage ? Math.round((cross / knownWindTot) * 100) : null,
             tailPct: hasWindCoverage ? Math.round((tail / knownWindTot) * 100) : null,
             headBft: head > 0 ? kmhToBft(headSpdW / head) : null,
             crossBft: cross > 0 ? kmhToBft(crossSpdW / cross) : null,
             tailBft: tail > 0 ? kmhToBft(tailSpdW / tail) : null,
             quarters
           };
         }

         function getGpxQuarterFeel(q) {
           if (q.hasWind === false) {
             return { icon: "❓", text: tr("❓ Wind onbekend", "❓ Wind unavailable"), color: "#9ca3af" };
           }
           if (q.head > q.tail * 1.4 && q.gain >= 120) {
             return { icon: "🔥", text: tr("🔥 Pittig: klimmen + tegenwind", "🔥 Tough: climbing + headwind"), color: "#f87171" };
           }
           if (q.head > q.tail * 1.4) {
             return { icon: "💨", text: tr("💨 Tegenwind", "💨 Headwind"), color: "#fca5a5" };
           }
           if (q.tail > q.head * 1.4) {
             return { icon: "🚀", text: tr("🚀 Rugwind", "🚀 Tailwind"), color: "#4ade80" };
           }
           return { icon: "↔️", text: tr("↔️ Afwisselend / zijwind", "↔️ Mixed / crosswind"), color: "#fbbf24" };
         }

         function gpxResetMapView() {
           gpxMapView = { zoom: null, fitZoom: null, fitLat: null, fitLon: null, centerLat: null, centerLon: null };
         }

         function gpxLatToMercY(lat) {
           const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
           return Math.log(Math.tan(Math.PI / 4 + (clamped * Math.PI) / 360)) / Math.PI;
         }

         function gpxMercYToLat(mercY) {
           return (Math.atan(Math.sinh(mercY * Math.PI)) * 180) / Math.PI;
         }

         function gpxProject(lat, lon, z) {
           const world = 256 * Math.pow(2, z);
           return {
             x: ((lon + 180) / 360) * world,
             y: ((1 - gpxLatToMercY(lat)) / 2) * world
           };
         }

         function gpxUnproject(px, py, z) {
           const world = 256 * Math.pow(2, z);
           const lon = (px / world) * 360 - 180;
           const mercY = 1 - (py / world) * 2;
           return { lat: gpxMercYToLat(mercY), lon };
         }

         function renderGpxMap(gpx, wb, windInfo = gpxLastWind) {
           const box = document.getElementById("gpxMapWrap");
           if (!box || !gpx || !gpx.mapPts || gpx.mapPts.length < 2) return;
           gpxLastWb = wb;
           if (windInfo) gpxLastWind = windInfo;
           const W = box.clientWidth || 960;
           const H = box.clientHeight || 385;
           const pad = 24;

           // Bereken standaard fit-zoom en centrum (1x per geladen GPX)
           if (gpxMapView.fitZoom === null) {
             const { minLat, maxLat, minLon, maxLon } = gpx.bbox;
             let fz = 6;
             for (let z = 15; z >= 6; z--) {
               const p1 = gpxProject(maxLat, minLon, z);
               const p2 = gpxProject(minLat, maxLon, z);
               if ((p2.x - p1.x) <= (W - pad * 2) && (p2.y - p1.y) <= (H - pad * 2)) {
                 fz = z;
                 break;
               }
             }
             const tl = gpxProject(maxLat, minLon, fz);
             const br = gpxProject(minLat, maxLon, fz);
             const fitCenter = gpxUnproject((tl.x + br.x) / 2, (tl.y + br.y) / 2, fz);
             gpxMapView.fitZoom = fz;
             gpxMapView.fitLat = fitCenter.lat;
             gpxMapView.fitLon = fitCenter.lon;
             if (gpxMapView.zoom === null) {
               gpxMapView.zoom = fz;
               gpxMapView.centerLat = fitCenter.lat;
               gpxMapView.centerLon = fitCenter.lon;
             }
           }

           const zoom = gpxMapView.zoom;
           const centerPx = gpxProject(gpxMapView.centerLat, gpxMapView.centerLon, zoom);
           const originX = centerPx.x - W / 2;
           const originY = centerPx.y - H / 2;
           gpxMapView.lastProj = { zoom, originX, originY, W, H };
           const maxTile = Math.pow(2, zoom) - 1;

           const txMin = Math.floor(originX / 256);
           const txMax = Math.floor((originX + W) / 256);
           const tyMin = Math.floor(originY / 256);
           const tyMax = Math.floor((originY + H) / 256);

           let tilesHtml = "";
           for (let tx = txMin; tx <= txMax; tx++) {
             for (let ty = tyMin; ty <= tyMax; ty++) {
               if (ty < 0 || ty > maxTile) continue;
               const wrapTx = ((tx % (maxTile + 1)) + (maxTile + 1)) % (maxTile + 1);
               const left = Math.round(tx * 256 - originX);
               const top = Math.round(ty * 256 - originY);
               const url = `https://tile.openstreetmap.org/${zoom}/${wrapTx}/${ty}.png`;
               tilesHtml += `<img src="${url}" alt="" style="left:${left}px;top:${top}px;" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"/>`;
             }
           }

           // Projecteer trackpunten naar SVG-coördinaten (per segment gesplitst)
           const svgPts = gpx.mapPts.map(p => {
             const pr = gpxProject(p.lat, p.lon, zoom);
             return { x: pr.x - originX, y: pr.y - originY, cum: p.cum, segIdx: p.segIdx ?? 0 };
           });
           const polyGroups = [];
           for (const p of svgPts) {
             if (!polyGroups.length || polyGroups[polyGroups.length - 1].segIdx !== p.segIdx) {
               polyGroups.push({ segIdx: p.segIdx, pts: [] });
             }
             polyGroups[polyGroups.length - 1].pts.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
           }
           const startP = svgPts[0];
           const endP = svgPts[svgPts.length - 1];

           // Q1-Q4 segment-symbooltjes in heldere donkere badges met gekleurde rand
           let qMarkers = "";
           if (wb && Array.isArray(wb.quarters) && wb.quarters.length >= 4 && gpx.totalDistM > 0) {
             const nSegs = wb.quarters.length;
             const fmtKm = (m) => { const v = m / 1000; return Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1); };
             for (let qi = 0; qi < nSegs; qi++) {
               const q = wb.quarters[qi];
               const targetCum = (q.startM + q.endM) * 0.5;
               const mp = svgPts.find(p => p.cum >= targetCum) || svgPts[Math.floor((targetCum / gpx.totalDistM) * svgPts.length)];
               if (!mp) continue;
               const feel = getGpxQuarterFeel(q);
               const tip = `S${qi + 1} (${fmtKm(q.startM)}–${fmtKm(q.endM)} km): ${feel.text}`;
               qMarkers += `
                 <g style="pointer-events:auto;">
                   <title>${escapeHtml(tip)}</title>
                   <circle cx="${mp.x.toFixed(1)}" cy="${mp.y.toFixed(1)}" r="11" fill="rgba(15,23,42,0.9)" stroke="${feel.color}" stroke-width="2"/>
                   <text x="${mp.x.toFixed(1)}" y="${(mp.y + 0.5).toFixed(1)}" font-size="12" text-anchor="middle" dominant-baseline="central">${feel.icon}</text>
                 </g>`;
             }
           }

           const trackColor = gpxMapStyle === "osm" ? "#0284c7" : "#38bdf8";
           const attrText = "© OpenStreetMap";

           // Subtiel windrichting-pijltjesveld over de kaart (pijlen wijzen in de blaasrichting)
           let windArrowsSvg = "";
           let windBadgeHtml = "";
           const wi = windInfo || gpxLastWind;
           if (wi && Number.isFinite(wi.fromDeg)) {
             const blowDeg = (wi.fromDeg + 180) % 360;
             const arrowCol = gpxMapStyle === "osm" ? "rgba(3,105,161,0.84)" : "rgba(125,211,252,0.85)";
             const arrowHalo = gpxMapStyle === "osm" ? "rgba(255,255,255,0.88)" : "rgba(0,0,0,0.75)";
             const cols = Math.max(4, Math.min(6, Math.round(W / 185)));
             const rows = Math.max(3, Math.min(4, Math.round(H / 120)));
             for (let r = 0; r < rows; r++) {
               for (let c = 0; c < cols; c++) {
                 const gx = ((c + 0.5) / cols) * W;
                 const gy = ((r + 0.5) / rows) * H;
                 // Laat hoeken voor zoom-controls (linksboven) en windbadge (rechtsboven) vrij
                 if (gx < 62 && gy < 110) continue;
                 if (gx > W - 265 && gy < 54) continue;
                 windArrowsSvg += `<g transform="translate(${gx.toFixed(1)},${gy.toFixed(1)}) rotate(${blowDeg.toFixed(1)})">
                   <path d="M0 13 L0 -11 M-6 -4.5 L0 -12 L6 -4.5" fill="none" stroke="${arrowHalo}" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>
                   <path d="M0 13 L0 -11 M-6 -4.5 L0 -12 L6 -4.5" fill="none" stroke="${arrowCol}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
                 </g>`;
               }
             }
             windBadgeHtml = `<div style="position:absolute;top:8px;right:8px;z-index:4;display:inline-flex;align-items:center;gap:0.35rem;background:rgba(15,23,42,0.86);border:1px solid rgba(96,165,250,0.45);border-radius:8px;padding:0.22rem 0.55rem;font-size:0.75rem;color:#e2e8f0;pointer-events:none;backdrop-filter:blur(4px);">
               <svg width="14" height="14" viewBox="-12 -12 24 24" aria-hidden="true" style="flex-shrink:0;"><g transform="rotate(${blowDeg.toFixed(1)})"><path d="M0 9 L0 -7 M-4.5 -2.5 L0 -8 L4.5 -2.5" fill="none" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></g></svg>
               <span>${tr("Hoofdwindrichting", "Prevailing wind")}: <strong>${escapeHtml(trCompass(wi.comp || ""))}</strong> · ${Math.round(wi.spd || 0)} ${tr("km/u", "km/h")} (${wi.bft ?? 0} Bft)</span>
             </div>`;
           }

           // Koffie- & waterpunten rond halverwege de route (indien opgevraagd)
           let poiMarkers = "";
           const renderedPois = [];
           const matchedPois = matchPoisToGpxMiddle(gpx);
           if (matchedPois) {
             const allPins = [...matchedPois.coffee, ...matchedPois.water];
             for (const poi of allPins) {
               const pr = gpxProject(poi.lat, poi.lon, zoom);
               const px = pr.x - originX;
               const py = pr.y - originY;
               if (px < -12 || px > W + 12 || py < -12 || py > H + 12) continue;
               const idx = renderedPois.length;
               renderedPois.push({ ...poi, px, py });
               const isSel = gpxSelectedPoi && Math.abs(gpxSelectedPoi.lat - poi.lat) < 1e-5 && Math.abs(gpxSelectedPoi.lon - poi.lon) < 1e-5 && gpxSelectedPoi.kind === poi.kind;
               const strokeCol = isSel ? "#facc15" : (poi.kind === "water" ? "#38bdf8" : "#f59e0b");
               const icon = poi.kind === "water" ? "💧" : (poi.kind === "bakery" ? "🥐" : "☕");
               const lbl = poi.name || (poi.kind === "water" ? tr("Drinkwaterpunt", "Drinking water") : tr("Koffiestop", "Coffee stop"));
               const shortLbl = lbl.length > 26 ? `${lbl.slice(0, 25)}…` : lbl;
               const labelW = Math.max(70, shortLbl.length * 6.8 + 16);
               const labelX = Math.max(6, Math.min(W - labelW - 6, px - labelW / 2));
               const labelY = py > 44 ? py - 34 : py + 18;
               poiMarkers += `<g class="gpx-poi-pin" data-poi-idx="${idx}" style="pointer-events:auto;cursor:pointer;">
                 ${isSel ? `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="16" fill="rgba(250,204,21,0.28)" stroke="#facc15" stroke-width="2"/>` : ""}
                 <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${isSel ? 12 : 10}" fill="rgba(15,23,42,0.92)" stroke="${strokeCol}" stroke-width="${isSel ? 2.4 : 1.8}"/>
                 <text x="${px.toFixed(1)}" y="${(py + 0.5).toFixed(1)}" font-size="${isSel ? 13 : 11}" text-anchor="middle" dominant-baseline="central">${icon}</text>
                 ${isSel ? `<rect x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" width="${labelW.toFixed(1)}" height="20" rx="6" fill="rgba(15,23,42,0.94)" stroke="#facc15" stroke-width="1.2"/>
                 <text x="${(labelX + labelW / 2).toFixed(1)}" y="${(labelY + 10.5).toFixed(1)}" font-size="11" font-weight="600" fill="#f8fafc" text-anchor="middle" dominant-baseline="central">${escapeHtml(shortLbl)}</text>` : ""}
               </g>`;
             }
           }

           box.innerHTML = `
             <div class="gpx-map-tiles ${gpxMapStyle === "dark" ? "is-dark" : ""}">${tilesHtml}</div>
             <svg class="gpx-map-svg" viewBox="0 0 ${W} ${H}">
               ${windArrowsSvg}
               ${polyGroups.map(g => `<polyline points="${g.pts.join(" ")}" fill="none" stroke="rgba(0,0,0,0.65)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`).join("")}
               ${polyGroups.map(g => `<polyline points="${g.pts.join(" ")}" fill="none" stroke="${trackColor}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`).join("")}
               <circle cx="${startP.x.toFixed(1)}" cy="${startP.y.toFixed(1)}" r="6" fill="#22c55e" stroke="#fff" stroke-width="2"/>
               ${!gpx.isLoop ? `<circle cx="${endP.x.toFixed(1)}" cy="${endP.y.toFixed(1)}" r="5.5" fill="#ef4444" stroke="#fff" stroke-width="2"/>` : ""}
               ${qMarkers}
               ${poiMarkers}
               <g id="gpxHoverMapDot" style="display:none;pointer-events:none;">
                 <circle r="11" fill="rgba(250,204,21,0.28)" stroke="#facc15" stroke-width="2"/>
                 <circle r="4.5" fill="#facc15" stroke="#0f172a" stroke-width="1.5"/>
               </g>
             </svg>
             ${windBadgeHtml}
             <div class="gpx-map-controls">
               <button type="button" class="gpx-map-ctrl-btn" data-mzoom="in" title="${tr("Inzoomen", "Zoom in")}" aria-label="${tr("Inzoomen", "Zoom in")}">+</button>
               <button type="button" class="gpx-map-ctrl-btn" data-mzoom="out" title="${tr("Uitzoomen", "Zoom out")}" aria-label="${tr("Uitzoomen", "Zoom out")}">−</button>
               <button type="button" class="gpx-map-ctrl-btn" data-mzoom="reset" title="${tr("Passend weergeven", "Fit route")}" aria-label="${tr("Passend weergeven", "Fit route")}">⟲</button>
             </div>
             <div class="gpx-map-attr">${attrText}</div>
             <div id="gpxPoiTooltip" style="display:none;position:absolute;z-index:6;pointer-events:none;background:rgba(15,23,42,0.95);color:#f8fafc;border:1px solid rgba(250,204,21,0.65);border-radius:10px;padding:0.42rem 0.62rem;font-size:0.78rem;line-height:1.35;box-shadow:0 6px 18px rgba(0,0,0,0.45);max-width:240px;backdrop-filter:blur(4px);"></div>`;

           const poiTip = document.getElementById("gpxPoiTooltip");
           if (poiTip && renderedPois.length) {
             const showPoiTip = (poi) => {
               const icon = poi.kind === "water" ? "💧" : (poi.kind === "bakery" ? "🥐" : "☕");
               const kindLbl = poi.kind === "water" ? tr("Drinkwaterpunt", "Drinking water") : (poi.kind === "bakery" ? tr("Bakkerij", "Bakery") : tr("Café", "Cafe"));
               const name = poi.name || kindLbl;
               const offTxt = poi.offRouteM < 1000 ? `${Math.round(poi.offRouteM)} m` : `${(poi.offRouteM / 1000).toFixed(1)} km`;
               poiTip.innerHTML = `<div style="font-weight:700;margin-bottom:0.12rem;">${icon} ${escapeHtml(name)}</div>
                 <div style="color:#cbd5e1;font-size:0.74rem;">${escapeHtml(kindLbl)} · <strong>km ${poi.routeKm.toFixed(1)}</strong> (${offTxt} ${tr("van route", "off route")})</div>
                 ${poi.hours ? `<div style="color:#94a3b8;font-size:0.72rem;margin-top:0.12rem;">🕒 ${escapeHtml(poi.hours)}</div>` : ""}`;
               poiTip.style.display = "block";
               const tw = poiTip.offsetWidth || 180;
               const th = poiTip.offsetHeight || 56;
               const left = Math.max(8, Math.min(W - tw - 8, poi.px - tw / 2));
               const top = poi.py > th + 20 ? (poi.py - th - 16) : Math.min(H - th - 8, poi.py + 18);
               poiTip.style.left = `${Math.round(left)}px`;
               poiTip.style.top = `${Math.round(top)}px`;
             };
             box.querySelectorAll(".gpx-poi-pin").forEach(el => {
               const poi = renderedPois[Number(el.dataset.poiIdx)];
               if (!poi) return;
               el.addEventListener("pointerenter", () => showPoiTip(poi));
               el.addEventListener("pointerleave", () => { poiTip.style.display = "none"; });
               el.addEventListener("pointerdown", (e) => e.stopPropagation());
               el.addEventListener("click", (e) => {
                 e.stopPropagation();
                 gpxSelectedPoi = { lat: poi.lat, lon: poi.lon, kind: poi.kind };
                 gpxMapView.zoom = Math.max(gpxMapView.zoom, 15);
                 gpxMapView.centerLat = poi.lat;
                 gpxMapView.centerLon = poi.lon;
                 renderGpxMap(gpxData, gpxLastWb);
               });
             });
           }

           box.querySelectorAll("[data-mzoom]").forEach(btn => {
             btn.addEventListener("click", (e) => {
               e.stopPropagation();
               const act = btn.dataset.mzoom;
               if (act === "in" && gpxMapView.zoom < 16) gpxMapView.zoom += 1;
               else if (act === "out" && gpxMapView.zoom > 6) gpxMapView.zoom -= 1;
               else if (act === "reset") {
                 gpxSelectedPoi = null;
                 gpxMapView.zoom = gpxMapView.fitZoom;
                 gpxMapView.centerLat = gpxMapView.fitLat;
                 gpxMapView.centerLon = gpxMapView.fitLon;
               }
               renderGpxMap(gpxData, gpxLastWb);
             });
           });

           if (!box.dataset.panBound) {
             box.dataset.panBound = "1";
             let drag = null;
             box.addEventListener("wheel", (e) => {
               e.preventDefault();
               if (e.deltaY < 0 && gpxMapView.zoom < 16) gpxMapView.zoom += 1;
               else if (e.deltaY > 0 && gpxMapView.zoom > 6) gpxMapView.zoom -= 1;
               renderGpxMap(gpxData, gpxLastWb);
             }, { passive: false });
             box.addEventListener("pointerdown", (e) => {
               if (e.target.closest(".gpx-map-controls")) return;
               const cPx = gpxProject(gpxMapView.centerLat, gpxMapView.centerLon, gpxMapView.zoom);
               drag = { x0: e.clientX, y0: e.clientY, cx0: cPx.x, cy0: cPx.y, z: gpxMapView.zoom };
               box.classList.add("dragging");
               box.setPointerCapture?.(e.pointerId);
             });
             box.addEventListener("pointermove", (e) => {
               if (!drag) return;
               const dx = e.clientX - drag.x0;
               const dy = e.clientY - drag.y0;
               const next = gpxUnproject(drag.cx0 - dx, drag.cy0 - dy, drag.z);
               gpxMapView.centerLat = Math.max(-85, Math.min(85, next.lat));
               gpxMapView.centerLon = next.lon;
               renderGpxMap(gpxData, gpxLastWb);
             });
             const endDrag = () => { drag = null; box.classList.remove("dragging"); };
             box.addEventListener("pointerup", endDrag);
             box.addEventListener("pointercancel", endDrag);
           }
         }

         function buildGpxElevSvg(gpx, wb) {
           if (!gpx.hasElev || gpx.profile.length < 2) return "";
           const w = 580, h = 114, padX = 12, padTop = 26, padBottom = 18;
           const plotW = w - padX * 2;
           const plotH = h - padTop - padBottom;
           const minE = gpx.minEle, maxE = Math.max(gpx.maxEle, minE + 5);
           const span = maxE - minE;
           const totKm = gpx.totalDistKm > 0 ? gpx.totalDistKm : 1;
           const ptXY = (idx) => {
             const p = gpx.profile[idx];
             const frac = Number.isFinite(p.km) ? Math.max(0, Math.min(1, p.km / totKm)) : (idx / (gpx.profile.length - 1));
             const x = padX + frac * plotW;
             const y = padTop + (1 - (p.ele - minE) / span) * plotH;
             return { x, y };
           };
           const baseY = h - padBottom;
           // Splits het hoogteprofiel per GPX-segment zodat gaten tussen <trkseg>-segmenten geen fictieve lijn trekken.
           const segRuns = [];
           for (let idx = 0; idx < gpx.profile.length; idx++) {
             const p = gpx.profile[idx];
             const sId = p.segIdx ?? 0;
             const { x, y } = ptXY(idx);
             const ptStr = `${x.toFixed(1)},${y.toFixed(1)}`;
             if (!segRuns.length || segRuns[segRuns.length - 1].sId !== sId) {
               segRuns.push({ sId, coords: [ptStr], startX: x.toFixed(1), endX: x.toFixed(1) });
             } else {
               const run = segRuns[segRuns.length - 1];
               run.coords.push(ptStr);
               run.endX = x.toFixed(1);
             }
           }
           const elevPathsHtml = segRuns
             .filter(r => r.coords.length >= 2)
             .map(r => {
               const area = `${r.startX},${baseY} ${r.coords.join(" ")} ${r.endX},${baseY}`;
               return `<polygon points="${area}" fill="url(#gpxElevGrad)"/><polyline points="${r.coords.join(" ")}" fill="none" stroke="#38bdf8" stroke-width="2"/>`;
             })
             .join("");

           // Segment-scheidingslijnen & km-aslabels op exacte segmentgrenzen (5/10/20 km)
           const segList = (wb && Array.isArray(wb.quarters) && wb.quarters.length >= 4) ? wb.quarters : null;
           const nSegs = segList ? segList.length : 4;
           const lblStep = nSegs > 16 ? 3 : nSegs > 10 ? 2 : 1;
           const fmtKm = (m) => { const v = m / 1000; return Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1); };
           const totM = gpx.totalDistM || 1;
           let gridHtml = "";
           for (let qi = 0; qi <= nSegs; qi++) {
             const distM = segList ? (qi < nSegs ? segList[qi].startM : segList[nSegs - 1].endM) : ((qi / nSegs) * totM);
             const frac = distM / totM;
             const x = padX + frac * plotW;
             const kmVal = fmtKm(distM);
             if (qi > 0 && qi < nSegs) {
               gridHtml += `<line x1="${x.toFixed(1)}" y1="${padTop - 4}" x2="${x.toFixed(1)}" y2="${baseY}" stroke="${isLightTheme() ? "rgba(15,23,42,0.28)" : "rgba(255,255,255,0.12)"}" stroke-dasharray="3,3" stroke-width="1"/>`;
             }
             if (qi === 0 || qi === nSegs || qi % lblStep === 0) {
               const anchor = qi === 0 ? "start" : qi === nSegs ? "end" : "middle";
               gridHtml += `<text x="${x.toFixed(1)}" y="${h - 4}" fill="#9ca3af" font-size="10" text-anchor="${anchor}">${kmVal}${qi === nSegs ? " km" : ""}</text>`;
             }
           }

           // Segment-symbooltjes (S1..Sn) op de hoogtelijn op het midden-km van elk segment
           let markersHtml = "";
           if (segList) {
             for (let qi = 0; qi < nSegs; qi++) {
               const q = segList[qi];
               const feel = getGpxQuarterFeel(q);
               const midFrac = ((q.startM + q.endM) * 0.5) / totM;
               const profIdx = Math.min(gpx.profile.length - 1, Math.round(midFrac * (gpx.profile.length - 1)));
               const { x, y } = ptXY(profIdx);
               const iconY = Math.max(15, y - 9);
               const tip = `S${qi + 1} (${fmtKm(q.startM)}–${fmtKm(q.endM)} km): ${feel.text}`;
               markersHtml += `
                 <g>
                   <title>${escapeHtml(tip)}</title>
                   <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${feel.color}" stroke="#121212" stroke-width="1.5"/>
                   <text x="${x.toFixed(1)}" y="${iconY.toFixed(1)}" font-size="${nSegs > 14 ? 11 : 14}" text-anchor="middle">${feel.icon}</text>
                 </g>`;
             }
           }

           const defaultElevReadout = `0 km → ${gpx.totalDistKm.toFixed(1)} km`;
           return `
             <div class="gpx-elev-wrap">
               <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:0.25rem 0.6rem;font-size:0.8rem;color:var(--text-muted);margin-bottom:0.2rem;">
                 <span>${tr("Hoogteprofiel & segmenten", "Elevation profile & segments")} (${minE}–${gpx.maxEle} m)</span>
                 <span id="gpxElevReadout" data-default="${escapeHtml(defaultElevReadout)}">${defaultElevReadout}</span>
               </div>
               <svg id="gpxElevSvg" viewBox="0 0 ${w} ${h}" data-w="${w}" data-h="${h}" data-padx="${padX}" data-plotw="${plotW}" data-padtop="${padTop}" data-basey="${baseY}" data-mine="${minE}" data-spane="${span}" style="width:100%;height:auto;display:block;cursor:crosshair;touch-action:pan-y;">
                 <defs>
                   <linearGradient id="gpxElevGrad" x1="0" y1="0" x2="0" y2="1">
                     <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.45"/>
                     <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.03"/>
                   </linearGradient>
                 </defs>
                 ${gridHtml}
                 ${elevPathsHtml}
                 ${markersHtml}
                 <line id="gpxElevCrosshair" x1="0" y1="${padTop - 4}" x2="0" y2="${baseY}" stroke="${isLightTheme() ? "rgba(180,83,9,0.9)" : "rgba(250,204,21,0.75)"}" stroke-dasharray="3,2" stroke-width="1.5" style="display:none;pointer-events:none;"/>
                 <circle id="gpxElevDot" cx="0" cy="0" r="5" fill="#facc15" stroke="#0f172a" stroke-width="1.8" style="display:none;pointer-events:none;"/>
               </svg>
             </div>`;
         }

         function renderGpxSurfaceChipsHtml() {
           if (gpxSurfaceState.loading) {
             return `<span class="gpx-chip" style="color:var(--text-muted);">⏳ ${tr("Onroad / offroad...", "Onroad / offroad...")}</span>`;
           }
           if (gpxSurfaceState.error) {
             return `<span class="gpx-chip" style="color:var(--text-muted);">⚠️ ${tr("Onroad/offroad n.b.", "Surface N/A")}</span>`;
           }
           const d = gpxSurfaceState.data;
           if (!d || typeof d.onroad_pct !== "number" || typeof d.offroad_pct !== "number") return "";
           const unkChip = (typeof d.unknown_pct === "number" && d.unknown_pct >= 5)
                         ? `<span class="gpx-chip" style="color:var(--text-muted);">❓ ${tr("Onbekend", "Unknown")}: ${d.unknown_pct}%</span>`
                         : "";
           const truncChip = (gpxData?.surfaceTruncatedSegs > 0)
                           ? `<span class="gpx-chip warn" title="${tr("Alleen de eerste 12 tracksegmenten zijn meegenomen in de wegdekanalyse.", "Only the first 12 track segments were included in the surface analysis.")}">⚠️ ${tr(`+${gpxData.surfaceTruncatedSegs} segm. overgeslagen`, `+${gpxData.surfaceTruncatedSegs} segm. omitted`)}</span>`
                           : "";
           return `<span class="gpx-chip">🛣️ Onroad: <strong>${d.onroad_pct}%</strong></span>`
                + `<span class="gpx-chip">🌲 Offroad: <strong>${d.offroad_pct}%</strong></span>`
                + unkChip
                + truncChip;
         }

         function renderGpxOffroadKpiHtml() {
           const lbl = `<div class="gpx-kpi-lbl">${tr("Offroad", "Offroad")}</div>`;
           if (gpxSurfaceState.loading) {
             return `${lbl}<div class="gpx-kpi-val" style="color:var(--text-muted);">⏳</div><div class="gpx-kpi-sub">${tr("wegdek laden...", "loading surface...")}</div>`;
           }
           const d = gpxSurfaceState.data;
           if (!d || typeof d.offroad_pct !== "number") {
             return `${lbl}<div class="gpx-kpi-val">—</div><div class="gpx-kpi-sub">${gpxSurfaceState.error ? tr("n.b.", "N/A") : tr("OSM wegdek", "OSM surface")}</div>`;
           }
           const sub = (typeof d.offroad_km === "number" && typeof d.onroad_pct === "number")
                     ? `${d.offroad_km.toFixed(1)} km · ${d.onroad_pct}% onroad`
                     : `${d.onroad_pct ?? "—"}% onroad`;
           return `${lbl}<div class="gpx-kpi-val">${d.offroad_pct}%</div><div class="gpx-kpi-sub">${sub}</div>`;
         }

         function renderGpxSurfaceBreakdownHtml() {
           if (gpxSurfaceState.loading) {
             return `<div class="gpx-section" style="padding:0.7rem 0.9rem;">
               <div class="gpx-section-title" style="margin-bottom:0.2rem;">🛣️ ${tr("Wegdektypes (OSM)", "Road surface types (OSM)")}</div>
               <div style="font-size:0.82rem;color:var(--text-muted);">⏳ ${tr("Wegdekverdeling langs route laden...", "Loading surface breakdown along route...")}</div>
             </div>`;
           }
           const d = gpxSurfaceState.data;
           const list = Array.isArray(d?.surfaces) ? d.surfaces : [];
           if (!d || !list.length) return "";
           const meta = {
             paved_smooth: { lbl: tr("Asfalt / glad", "Asphalt / smooth"), col: "#e5e7eb" },
             paved:        { lbl: tr("Verhard / beton", "Paved / concrete"), col: "#cbd5e1" },
             paved_rough:  { lbl: tr("Kasseien / ruw verhard", "Cobbles / rough paved"), col: "#a1a1aa" },
             compacted:    { lbl: tr("Dolomiet / verhard grind", "Compacted / fine gravel"), col: "#8b949e" },
             gravel:       { lbl: tr("Gravel / steenslag", "Gravel"), col: "#71717a" },
             dirt:         { lbl: tr("Aarde / veldweg", "Dirt / track"), col: "#52525b" },
             path:         { lbl: tr("Bospad / singletrack", "Forest path / singletrack"), col: "#3f3f46" },
             impassable:   { lbl: tr("Zeer ruw / onbegaanbaar", "Very rough / impassable"), col: "#27272a" },
             unknown:      { lbl: tr("Onbekend", "Unknown"), col: "#64748b" },
           };
           const totalKm = list.reduce((acc, s) => acc + (Number(s.km) || 0), 0) || 1;
           const barSegs = list.map((s, idx) => {
             const m = meta[s.type] || { lbl: s.type, col: "#64748b" };
             const wPct = Math.max(0.5, ((Number(s.km) || 0) / totalKm) * 100);
             const sep = idx < list.length - 1 ? "box-shadow:inset -1px 0 0 rgba(0,0,0,0.45);" : "";
             return `<div style="width:${wPct.toFixed(2)}%;background:${m.col};${sep}" title="${escapeHtml(m.lbl)}: ${Number(s.km).toFixed(1)} km (${s.pct}%)"></div>`;
           }).join("");
           const items = list.map(s => {
             const m = meta[s.type] || { lbl: s.type, col: "#6b7280" };
             return `<span style="display:inline-flex;align-items:center;gap:0.35rem;font-size:0.84rem;color:var(--text-secondary);">
               <span style="width:9px;height:9px;border-radius:50%;background:${m.col};flex-shrink:0;"></span>
               <span>${escapeHtml(m.lbl)}:</span>
               <strong style="color:var(--text-primary);">${Number(s.km).toFixed(1)} km</strong>
               <span style="color:var(--text-muted);">(${s.pct}%)</span>
             </span>`;
           }).join("");
           const summary = (typeof d.onroad_pct === "number" && typeof d.offroad_pct === "number")
                         ? `<span style="font-size:0.8rem;font-weight:400;color:var(--text-muted);">🛣️ Onroad <strong style="color:var(--text-primary);">${d.onroad_pct}%</strong> (${d.onroad_km ?? "—"} km) · 🌲 Offroad <strong style="color:var(--text-primary);">${d.offroad_pct}%</strong> (${d.offroad_km ?? "—"} km)</span>`
                         : "";
           return `<div class="gpx-section">
             <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.35rem 0.75rem;margin-bottom:0.45rem;">
               <div class="gpx-section-title" style="margin-bottom:0;">🛣️ ${tr("Wegdektypes (OSM)", "Road surface types (OSM)")}</div>
               ${summary}
             </div>
             <div class="gpx-wind-bar" style="margin-bottom:0.55rem;">${barSegs}</div>
             <div style="display:flex;flex-wrap:wrap;gap:0.4rem 1.05rem;">${items}</div>
           </div>`;
         }

         async function ensureGpxSurface(gpx) {
           if (!gpxSurfaceEnabled || !gpx || !gpx.surfacePts) return;
           const key = gpx.surfacePts;
           if (gpxSurfaceState.key === key && (gpxSurfaceState.loading || gpxSurfaceState.data)) return;
           gpxSurfaceController?.abort();
           const controller = new AbortController();
           gpxSurfaceController = controller;
           const mySeq = ++gpxSurfaceReqSeq;
           gpxSurfaceState = { key, loading: true, data: null, error: false };
           const el = document.getElementById("gpxSurfaceChips");
           if (el) el.innerHTML = renderGpxSurfaceChipsHtml();
           const bdLoad = document.getElementById("gpxSurfaceBreakdownBox");
           if (bdLoad) bdLoad.innerHTML = renderGpxSurfaceBreakdownHtml();
           const kpiLoad = document.getElementById("gpxOffroadKpi");
           if (kpiLoad) kpiLoad.innerHTML = renderGpxOffroadKpiHtml();
           try {
             const resp = await fetch("/api/surface", {
               method: "POST", headers: { "content-type": "application/json" },
               body: JSON.stringify({ poly: key }), cache: "no-store", signal: controller.signal
             });
             if (mySeq !== gpxSurfaceReqSeq || gpxSurfaceState.key !== key) return;
             if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
             const json = await resp.json();
             if (mySeq !== gpxSurfaceReqSeq || gpxSurfaceState.key !== key) return;
             gpxSurfaceState = { key, loading: false, data: json, error: false };
           } catch (_) {
             if (mySeq !== gpxSurfaceReqSeq || gpxSurfaceState.key !== key) return;
             gpxSurfaceState = { key, loading: false, data: null, error: true };
           }
           const d = gpxSurfaceState.data;
           const isAlmostAllRoad = d && typeof d.onroad_pct === "number" && d.onroad_pct >= 90;
           const hasGpxBike = Boolean(gpxData?.detectedBikeFromGpx);
           if (!gpxBikeUserChosen && !hasGpxBike && d) {
             let autoBike = "gravel";
             if (isAlmostAllRoad) {
               autoBike = "road";
             } else {
               const surfList = Array.isArray(d.surfaces) ? d.surfaces : [];
               const totalSurfKm = surfList.reduce((a, s) => a + (Number(s.km) || 0), 0);
               const roughKm = surfList
                 .filter(s => s.type === "path" || s.type === "dirt" || s.type === "impassable")
                 .reduce((a, s) => a + (Number(s.km) || 0), 0);
               const roughPct = totalSurfKm > 0 ? (roughKm / totalSurfKm) * 100 : 0;
               const offroadPct = typeof d.onroad_pct === "number" ? (100 - d.onroad_pct) : 0;
               if (roughPct >= 35 || (offroadPct >= 65 && roughPct >= 20)) {
                 autoBike = "mtb";
               }
             }
             if (autoBike !== gpxBike) {
               gpxBike = autoBike;
               gpxAutoRoadNote = (autoBike === "road");
               renderGpxModal();
               return;
             }
           }
           if (isAlmostAllRoad && gpxBike !== "road") {
             renderGpxModal();
             return;
           }
           const target = document.getElementById("gpxSurfaceChips");
           if (target) target.innerHTML = renderGpxSurfaceChipsHtml();
           const bd = document.getElementById("gpxSurfaceBreakdownBox");
           if (bd) bd.innerHTML = renderGpxSurfaceBreakdownHtml();
           const kpi = document.getElementById("gpxOffroadKpi");
           if (kpi) kpi.innerHTML = renderGpxOffroadKpiHtml();
           const riskBox = document.getElementById("gpxMudRiskBox");
           if (riskBox) riskBox.innerHTML = renderGpxMudRiskSummaryHtml(Number(riskBox.dataset.mudScore || 0));
         }

         function getGpxMidpoint(gpx) {
           if (!gpx || !Array.isArray(gpx.rawPts) || gpx.rawPts.length < 2) return null;
           const halfM = (gpx.totalDistM || 0) * 0.5;
           let acc = 0;
           for (let i = 1; i < gpx.rawPts.length; i++) {
             const a = gpx.rawPts[i - 1], b = gpx.rawPts[i];
             if (b.newSeg) continue;
             const seg = gpxHaversine(a.lat, a.lon, b.lat, b.lon);
             if (acc + seg >= halfM) {
               const t = seg > 0 ? (halfM - acc) / seg : 0;
               return {
                 lat: a.lat + (b.lat - a.lat) * t,
                 lon: a.lon + (b.lon - a.lon) * t,
                 km: halfM / 1000
               };
             }
             acc += seg;
           }
           const mid = gpx.rawPts[Math.floor(gpx.rawPts.length / 2)];
           return { lat: mid.lat, lon: mid.lon, km: halfM / 1000 };
         }

         function gpxPoisKey(gpx) {
           const mp = getGpxMidpoint(gpx);
           if (!mp) return null;
           const radius = Math.min(4000, Math.max(1500, Math.round((gpx.totalDistM || 0) * 0.08)));
           const rRounded = Math.round(radius / 500) * 500;
           return `${mp.lat.toFixed(3)},${mp.lon.toFixed(3)},${rRounded}`;
         }

         function matchPoisToGpxMiddle(gpx) {
           const key = gpxPoisKey(gpx);
           if (!key || gpxPoisState.key !== key || !Array.isArray(gpxPoisState.pois)) return null;
           const totM = gpx.totalDistM || 1;
           const minM = totM * 0.30;
           const maxM = totM * 0.70;
           const samplePts = [];
           let acc = 0, lastKept = -1e9;
           for (let i = 0; i < gpx.rawPts.length; i++) {
             const p = gpx.rawPts[i];
             if (i > 0 && !p.newSeg) acc += gpxHaversine(gpx.rawPts[i - 1].lat, gpx.rawPts[i - 1].lon, p.lat, p.lon);
             if (acc >= minM && acc <= maxM && (acc - lastKept >= 150 || i === gpx.rawPts.length - 1)) {
               samplePts.push({ lat: p.lat, lon: p.lon, km: acc / 1000 });
               lastKept = acc;
             }
           }
           if (!samplePts.length) {
             const mp = getGpxMidpoint(gpx);
             if (mp) samplePts.push(mp);
           }
           const scored = [];
           for (const poi of gpxPoisState.pois) {
             let bestD = Infinity, bestKm = totM / 2000;
             for (const sp of samplePts) {
               const d = gpxHaversine(poi.lat, poi.lon, sp.lat, sp.lon);
               if (d < bestD) { bestD = d; bestKm = sp.km; }
             }
             scored.push({ ...poi, offRouteM: bestD, routeKm: bestKm });
           }
           const pickGroup = (list) => {
             const near = list.filter(p => p.offRouteM <= 800);
             const pool = near.length ? near : list.filter(p => p.offRouteM <= 2000);
             return pool
               .sort((a, b) => (a.offRouteM - b.offRouteM) || (Math.abs(a.routeKm - totM / 2000) - Math.abs(b.routeKm - totM / 2000)))
               .slice(0, 5);
           };
           return {
             coffee: pickGroup(scored.filter(p => p.kind === "cafe" || p.kind === "bakery")),
             water: pickGroup(scored.filter(p => p.kind === "water")),
           };
         }

         async function fetchGpxMidpointPois(gpx) {
           const mp = getGpxMidpoint(gpx);
           const key = gpxPoisKey(gpx);
           if (!mp || !key) return;
           const radius = Math.round(Math.min(4000, Math.max(1500, Math.round((gpx.totalDistM || 0) * 0.08))) / 500) * 500;
           gpxPoisState = { key, loading: true, pois: null, error: false };
           const box = document.getElementById("gpxPoisBox");
           if (box) box.innerHTML = renderGpxPoisInnerHtml(gpx);
           try {
             const resp = await fetch(`/api/pois?lat=${mp.lat.toFixed(3)}&lon=${mp.lon.toFixed(3)}&radius=${radius}`, { cache: "no-store", credentials: "same-origin" });
             if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
             const json = await resp.json();
             if (gpxPoisState.key !== key) return;
             if (json.error && (!Array.isArray(json.pois) || !json.pois.length)) throw new Error(json.error);
             gpxPoisState = { key, loading: false, pois: Array.isArray(json.pois) ? json.pois : [], error: false };
           } catch (_) {
             if (gpxPoisState.key !== key) return;
             gpxPoisState = { key, loading: false, pois: null, error: true };
           }
           const boxAfter = document.getElementById("gpxPoisBox");
           if (boxAfter) {
             boxAfter.innerHTML = renderGpxPoisInnerHtml(gpx);
             bindGpxPoisEvents();
           }
           if (gpxData && gpxLastWb) renderGpxMap(gpxData, gpxLastWb);
         }

         function focusGpxPoi(lat, lon, kind) {
           if (!gpxData || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
           gpxSelectedPoi = { lat, lon, kind };
           gpxMapView.zoom = 15;
           gpxMapView.centerLat = lat;
           gpxMapView.centerLon = lon;
           renderGpxMap(gpxData, gpxLastWb);
           const mapEl = document.getElementById("gpxMapWrap");
           if (mapEl) mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
         }

         function bindGpxPoisEvents() {
           const retryBtn = document.getElementById("gpxLoadPoisBtn");
           if (retryBtn) retryBtn.addEventListener("click", () => fetchGpxMidpointPois(gpxData));
           document.querySelectorAll("[data-gpx-poi-lat]").forEach(btn => {
             btn.addEventListener("click", () => {
               const lat = Number(btn.dataset.gpxPoiLat);
               const lon = Number(btn.dataset.gpxPoiLon);
               const kind = btn.dataset.gpxPoiKind || "cafe";
               focusGpxPoi(lat, lon, kind);
             });
           });
         }

         function renderGpxPoisInnerHtml(gpx) {
           const mp = getGpxMidpoint(gpx);
           const key = gpxPoisKey(gpx);
           if (!mp || !key) return "";
           const loaded = gpxPoisState.key === key && Array.isArray(gpxPoisState.pois);
           const loading = gpxPoisState.key === key && gpxPoisState.loading;
           const errored = gpxPoisState.key === key && gpxPoisState.error;
           if (loading) {
             return `<div style="font-size:0.82rem;color:var(--text-muted);">⏳ ${tr("Koffiestops & drinkwaterpunten rond halverwege zoeken via OpenStreetMap...", "Searching cafes & drinking water around the midpoint via OpenStreetMap...")}</div>`;
           }
           if (!loaded) {
             return `<div style="display:flex;align-items:center;gap:0.6rem;flex-wrap:wrap;">
               <button type="button" id="gpxLoadPoisBtn" class="ghost-ctrl" style="padding:0.35rem 0.7rem;border-radius:8px;font-size:0.8rem;cursor:pointer;">🔍 ${tr("Zoek koffie & drinkwater", "Find coffee & drinking water")}</button>
               <span style="font-size:0.78rem;color:var(--text-muted);">${errored ? `⚠️ ${tr("OpenStreetMap (Overpass) tijdelijk niet bereikbaar — probeer opnieuw.", "OpenStreetMap (Overpass) temporarily unavailable — try again.")}` : tr(`Zoekt rond km ${Math.round(mp.km * 0.6)}–${Math.round(mp.km * 1.4)} (30–70% van de route) via OpenStreetMap.`, `Searches around km ${Math.round(mp.km * 0.6)}–${Math.round(mp.km * 1.4)} (30–70% of the route) via OpenStreetMap.`)}</span>
             </div>`;
           }
           const matched = matchPoisToGpxMiddle(gpx) || { coffee: [], water: [] };
           const renderRow = (poi) => {
             const icon = poi.kind === "water" ? "💧" : (poi.kind === "bakery" ? "🥐" : "☕");
             const fallbackName = poi.kind === "water" ? tr("Drinkwaterpunt", "Drinking water") : (poi.kind === "bakery" ? tr("Bakkerij", "Bakery") : tr("Café", "Cafe"));
             const name = poi.name || fallbackName;
             const offTxt = poi.offRouteM < 1000 ? `${Math.round(poi.offRouteM)} m` : `${(poi.offRouteM / 1000).toFixed(1)} km`;
             const osmUrl = `https://www.openstreetmap.org/?mlat=${poi.lat}&mlon=${poi.lon}#map=17/${poi.lat}/${poi.lon}`;
             return `<div style="display:flex;align-items:baseline;justify-content:space-between;gap:0.5rem;padding:0.28rem 0;border-bottom:1px solid rgba(148,163,184,0.12);font-size:0.82rem;flex-wrap:wrap;">
               <span>${icon} <button type="button" data-gpx-poi-lat="${poi.lat}" data-gpx-poi-lon="${poi.lon}" data-gpx-poi-kind="${poi.kind}" title="${escapeHtml(tr("Toon op de GPX-kaart hierboven", "Show on the GPX map above"))}" style="background:none;border:none;padding:0;margin:0;color:var(--accent);font:inherit;font-weight:600;cursor:pointer;text-align:left;">${escapeHtml(name)}</button>${poi.hours ? ` <span style="font-size:0.74rem;color:var(--text-muted);">(${escapeHtml(poi.hours)})</span>` : ""} <a href="${osmUrl}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(tr("Open in OpenStreetMap", "Open in OpenStreetMap"))}" style="font-size:0.72rem;color:var(--text-muted);text-decoration:none;">↗</a></span>
               <span style="font-size:0.76rem;color:var(--text-muted);white-space:nowrap;">km ${poi.routeKm.toFixed(1)} · ${offTxt} ${tr("van route", "off route")}</span>
             </div>`;
           };
           const coffeeHtml = matched.coffee.length
             ? matched.coffee.map(renderRow).join("")
             : `<div style="font-size:0.8rem;color:var(--text-muted);">${tr("Geen cafés of bakkerijen gevonden dicht bij het middenstuk.", "No cafes or bakeries found near the midpoint section.")}</div>`;
           const waterHtml = matched.water.length
             ? matched.water.map(renderRow).join("")
             : `<div style="font-size:0.8rem;color:var(--text-muted);">${tr("Geen drinkwaterpunten bekend in OSM dicht bij het middenstuk.", "No OSM drinking-water points found near the midpoint section.")}</div>`;
           return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:0.85rem;">
             <div>
               <div style="font-size:0.76rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);margin-bottom:0.25rem;">☕ ${tr("Koffie & bakkerij", "Coffee & bakery")} (${matched.coffee.length})</div>
               ${coffeeHtml}
             </div>
             <div>
               <div style="font-size:0.76rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);margin-bottom:0.25rem;">💧 ${tr("Bidon bijvullen (drinkwater)", "Refill bottle (drinking water)")} (${matched.water.length})</div>
               ${waterHtml}
             </div>
           </div>
           <div style="font-size:0.73rem;color:var(--text-muted);margin-top:0.45rem;">${tr("Bron: OpenStreetMap · Klik op een naam om in te zoomen op de GPX-kaart (met track) · ↗ opent in OpenStreetMap.", "Source: OpenStreetMap · Click a name to zoom in on the GPX map (with track) · ↗ opens in OpenStreetMap.")}</div>`;
         }

         function renderGpxMudRiskSummaryHtml(mudScore) {
           const d = gpxSurfaceState.data;
           const list = Array.isArray(d?.surfaces) ? d.surfaces : [];
           if (!d || !list.length || !Number.isFinite(mudScore)) return "";
           const factors = {
             paved_smooth: 0.0,
             paved: 0.0,
             paved_rough: 0.05,
             compacted: 0.45,
             gravel: 0.65,
             dirt: 1.05,
             path: 1.20,
             impassable: 1.30,
             unknown: 0.50,
           };
           let goodKm = 0, modKm = 0, highKm = 0;
           for (const s of list) {
             const km = Number(s.km) || 0;
             if (km <= 0) continue;
             const fac = factors[s.type] ?? 0.5;
             const eff = Math.min(100, Math.round(mudScore * fac));
             if (eff >= 65) highKm += km;
             else if (eff >= 38) modKm += km;
             else goodKm += km;
           }
           const tot = goodKm + modKm + highKm;
           if (tot <= 0) return "";
           const pct = (v) => Math.max(0, (v / tot) * 100);
           const fmtKm = (v) => (v >= 10 ? Math.round(v) : v.toFixed(1));
           const items = [
             { km: goodKm, col: "#4ade80", dot: "🟢", lbl: tr("goede omstandigheden", "good conditions") },
             { km: modKm,  col: "#fb923c", dot: "🟠", lbl: tr("mogelijk modderig", "possibly muddy") },
             { km: highKm, col: "#f87171", dot: "🔴", lbl: tr("hoog risico op zware modder", "high risk of heavy mud") },
           ].filter(it => it.km >= 0.05);
           if (!items.length) return "";
           return `
             <div style="margin-top:0.65rem;padding-top:0.55rem;border-top:1px solid rgba(255,255,255,0.08);">
               <div class="gpx-section-title" style="margin-bottom:0.35rem;">${tr("Moddergevoeligheid per wegdek", "Mud risk by road surface")} <span style="font-weight:400;text-transform:none;letter-spacing:0;opacity:0.75;">(${tr("langs de route", "along the route")})</span></div>
               <div style="display:flex;height:7px;border-radius:999px;overflow:hidden;gap:2px;background:rgba(255,255,255,0.06);margin-bottom:0.45rem;">
                 ${items.map(it => `<div style="width:${pct(it.km).toFixed(1)}%;background:${it.col};" title="${fmtKm(it.km)} km · ${escapeHtml(it.lbl)}"></div>`).join("")}
               </div>
               <div style="display:flex;flex-wrap:wrap;gap:0.35rem 0.9rem;font-size:0.82rem;color:var(--text-secondary);">
                 ${items.map(it => `<span style="display:inline-flex;align-items:center;gap:0.35rem;"><span style="width:9px;height:9px;border-radius:50%;background:${it.col};flex-shrink:0;"></span><span><strong>${fmtKm(it.km)} km</strong>: ${escapeHtml(it.lbl)}</span></span>`).join("")}
               </div>
             </div>`;
         }

         const GPX_MUD_CACHE_TTL_MS = 15 * 60 * 1000;
         let gpxMudRequestSeq = 0;
         let gpxMudState = { key: null, loading: false, anchors: null, hourlyList: null, error: false, fetchedAt: 0 };

         function buildGpxMudAnchors(gpx) {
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
             let soilType = "zandleem", soilFactor = 1.0, muniName = null;
             let bestD = Infinity;
             for (const m of VB_SOIL_MUNIS) {
               const dm = gpxHaversine(pick.lat, pick.lon, m[1], m[2]);
               if (dm < bestD) {
                 bestD = dm;
                 if (dm <= 12000) {
                   muniName = m[0];
                   soilType = m[3];
                   soilFactor = m[4];
                 }
               }
             }
             anchors.push({
               kmStart, kmEnd,
               lat: Math.round(pick.lat * 10000) / 10000,
               lon: Math.round(pick.lon * 10000) / 10000,
               soilType, soilFactor, muniName
             });
           }
           return anchors;
         }

         function computeLocalMudScoreAtIdx(h, idx, soilFactor, soilType = "zandleem") {
           if (!engineMod?.computeMudAtIndex) return null;
           const m = engineMod.computeMudAtIndex(h, idx, soilFactor, soilType);
           return { score: m.score, color: m.color, rain72h: m.rain_72h_mm, frozen: Boolean(m.frozen && m.score >= 35), thawMud: Boolean(m.thaw_mud) };
         }

         function renderGpxMudProfileHtml(startTimeIso, estHours) {
           if (!gpxData || gpxMudState.key !== gpxData.surfacePts) return "";
           if (gpxMudState.loading) {
             return `<div style="margin-top:0.55rem;font-size:0.82rem;color:var(--text-muted);">⏳ ${tr("Modderprofiel langs route laden...", "Loading mud profile along route...")}</div>`;
           }
           if (gpxMudState.error || !gpxMudState.anchors || !gpxMudState.hourlyList) {
             return "";
           }
           const anchors = gpxMudState.anchors;
           const list = gpxMudState.hourlyList;
           const n = Math.min(anchors.length, list.length);
           if (n < 2) return "";

           const segResults = [];
           for (let k = 0; k < n; k++) {
             const a = anchors[k];
             const h = list[k]?.hourly;
             const times = h?.time || [];
             if (!times.length) continue;
             let baseIdx = times.indexOf(startTimeIso);
             if (baseIdx < 0) {
               baseIdx = times.findIndex(t => t >= startTimeIso);
               if (baseIdx < 0) baseIdx = times.length - 1;
             }
             const hourOffset = Math.round(((k + 0.5) / n) * Math.max(1, estHours || 2));
             const passIdx = baseIdx + hourOffset;
             if (passIdx < 0 || passIdx >= times.length) continue;
             const res = computeLocalMudScoreAtIdx(h, passIdx, a.soilFactor, a.soilType || "zandleem");
             if (res) segResults.push({ ...a, ...res });
           }
           if (!segResults.length) return "";

           const worstSeg = segResults.reduce((w, s) => (s.score > w.score ? s : w), segResults[0]);
           const minSc = Math.min(...segResults.map(s => s.score));
           const showPeakNote = worstSeg.score >= 55 || (worstSeg.score - minSc >= 12);

           return `
             <div style="margin-top:0.65rem;padding-top:0.55rem;border-top:1px solid rgba(255,255,255,0.08);">
               <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.35rem;">
                 <span class="gpx-section-title" style="margin-bottom:0;">🗺️ ${tr("Modderprofiel", "Mud profile")} <span style="font-weight:400;text-transform:none;letter-spacing:0;opacity:0.75;">(${tr("langs de route", "along the route")})</span></span>
                 <span style="font-size:0.76rem;color:var(--text-muted);">${segResults.length} ${tr("segmenten", "segments")}</span>
               </div>
               <div style="display:flex;gap:3px;height:20px;border-radius:7px;overflow:hidden;margin-bottom:0.45rem;">
                 ${segResults.map(s => `<div style="flex:1;background:${s.color};color:#0b1220;font-size:0.74rem;font-weight:700;display:flex;align-items:center;justify-content:center;" title="${s.kmStart.toFixed(0)}–${s.kmEnd.toFixed(0)} km${s.muniName ? ` (${escapeHtml(s.muniName)})` : ""}: ${s.score}/100 (${tr("72u regen", "72h rain")}: ${s.rain72h.toFixed(1)} mm)">${s.score}</div>`).join("")}
               </div>
               <div style="display:flex;flex-wrap:wrap;gap:0.35rem 0.65rem;font-size:0.78rem;color:var(--text-muted);">
                 ${segResults.map(s => `<span><strong style="color:${s.color};">●</strong> ${s.kmStart.toFixed(0)}–${s.kmEnd.toFixed(0)} km${s.muniName ? ` (${escapeHtml(s.muniName)})` : ""}: <strong style="color:var(--text-primary);">${s.score}</strong> <span style="opacity:0.8;">(${s.rain72h.toFixed(1)} mm)</span></span>`).join("")}
               </div>
               ${showPeakNote ? `<p class="gpx-note" style="margin-top:0.4rem;">⚠️ ${tr("Modderigste stuk", "Muddiest section")}: <strong>${worstSeg.kmStart.toFixed(0)}–${worstSeg.kmEnd.toFixed(0)} km</strong>${worstSeg.muniName ? ` (${escapeHtml(worstSeg.muniName)})` : ""} — <strong style="color:${worstSeg.color};">${worstSeg.score}/100</strong> (${tr("72u regen", "72h rain")}: ${worstSeg.rain72h.toFixed(1)} mm).</p>` : ""}
             </div>
               `;
         }

         async function ensureGpxMudProfile(gpx, startTimeIso, estHours) {
           if (!gpx || !gpx.surfacePts) return;
           const key = gpx.surfacePts;
           const box = document.getElementById("gpxMudProfileBox");
           const cacheValid = gpxMudState.key === key && Array.isArray(gpxMudState.hourlyList) && (Date.now() - (gpxMudState.fetchedAt || 0) < GPX_MUD_CACHE_TTL_MS);
           if (!engineMod) {
             try { await getEngine(); } catch (_) {}
           }
           if (cacheValid) {
             if (box) box.innerHTML = renderGpxMudProfileHtml(startTimeIso, estHours);
             return;
           }
           if (gpxMudState.key === key && gpxMudState.loading) return;
           const anchors = buildGpxMudAnchors(gpx);
           if (anchors.length < 2) return;
           const requestSeq = ++gpxMudRequestSeq;
           gpxMudState = { key, loading: true, anchors, hourlyList: null, error: false, fetchedAt: 0 };
           if (box) box.innerHTML = renderGpxMudProfileHtml(startTimeIso, estHours);
           const mudCtrl = new AbortController();
           const mudTimer = setTimeout(() => mudCtrl.abort(), 12000);
           try {
             const lats = anchors.map(a => a.lat).join(",");
             const lons = anchors.map(a => a.lon).join(",");
             const url = IS_PRIVATE_HOST
               ? `/api/mudprofile?lats=${encodeURIComponent(lats)}&lons=${encodeURIComponent(lons)}`
               : `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&hourly=precipitation,et0_fao_evapotranspiration,soil_moisture_0_to_1cm,soil_moisture_1_to_3cm,soil_moisture_3_to_9cm,temperature_2m,wind_speed_10m,wind_direction_10m&past_days=7&forecast_days=6&timezone=auto`;
             const resp = await fetch(url, { cache: "no-store", credentials: IS_PRIVATE_HOST ? "same-origin" : "omit", signal: mudCtrl.signal });
             if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
             const json = await resp.json();
             if (requestSeq !== gpxMudRequestSeq || gpxMudState.key !== key) return;
             const hourlyList = Array.isArray(json) ? json : [json];
             gpxMudState = { key, loading: false, anchors, hourlyList, error: false, fetchedAt: Date.now() };
           } catch (_) {
             if (requestSeq !== gpxMudRequestSeq || gpxMudState.key !== key) return;
             gpxMudState = { key, loading: false, anchors, hourlyList: null, error: true, fetchedAt: 0 };
           } finally {
             clearTimeout(mudTimer);
           }
           if (gpxMudState.hourlyList && document.getElementById("gpxModal")?.classList.contains("open")) {
             renderGpxModal();
             return;
           }
           const target = document.getElementById("gpxMudProfileBox");
           if (target) target.innerHTML = renderGpxMudProfileHtml(startTimeIso, estHours);
         }

         function renderGpxPrivacyNotice() {
           return `
             <div id="gpxPrivacyNotice" class="gpx-privacy">
               <strong>${tr("Je GPX-bestand blijft op je toestel. Bij het openen deelt RideCheck automatisch routegegevens.", "Your GPX file stays on your device. Opening it automatically shares route data.")}</strong>
               <ul>
                 <li>${tr("Voor de wegdekanalyse ontvangt Valhalla via Cloudflare de coördinaten van maximaal 250 routepunten, inclusief begin- en eindpunten. Bij korte routes kan dit de hele route zijn.", "For surface analysis, Valhalla receives the coordinates of up to 250 route points via Cloudflare, including start and end points. For short routes this can be the entire route.")}</li>
                 <li>${tr("Open-Meteo ontvangt 3 tot 6 routepunten voor weer en modder. OpenStreetMap ziet het kaartgebied. Beide diensten zien ook je IP-adres.", "Open-Meteo receives 3 to 6 route points for weather and mud forecasts. OpenStreetMap sees the map area. Both services also see your IP address.")}</li>
                 <li>${tr("Ligt de start meer dan 15 km van je gekozen locatie? Dan gebruikt RideCheck het startpunt alleen tijdens deze sessie voor het weer. Nominatim kan de afgeronde startcoördinaten ontvangen voor de plaatsnaam.", "If the start is more than 15 km from your selected location, RideCheck uses it for weather during this session only. Nominatim may receive rounded start coordinates to look up the place name.")}</li>
                 <li>${tr("Alleen als je koffie of drinkwater zoekt, ontvangt Overpass het zoekgebied rond het midden van de route.", "Overpass receives the search area around the route midpoint only when you search for coffee or drinking water.")}</li>
               </ul>
               ${tr("Wil je deze gegevens niet delen? Kies of sleep dan geen GPX-bestand.", "If you prefer to keep this data private, do not select or drop a GPX file.")}
             </div>`;
         }

         function renderGpxModal() {
           const bodyEl = document.getElementById("gpxModalBody");
           const titleEl = document.getElementById("gpxModalTitle");
           if (!bodyEl || !appData) return;
           const loc = appData.locations[selectedLoc] || appData.locations[appData.default_location];
           if (!loc || !Array.isArray(loc.slots) || !loc.slots.length) {
             bodyEl.innerHTML = `<p class="modal-note">${tr("Geen RideCheck-data beschikbaar.", "No RideCheck data available.")}</p>`;
             return;
           }
           if (titleEl) {
             titleEl.textContent = tr(`🗺️ GPX Route Check · ${loc.name}`, `🗺️ GPX Route Check · ${loc.name}`);
           }

           const bikeOpts = [
             ["gravel", tr("🪨 Gravel", "🪨 Gravel")],
             ["mtb", tr("🚵 MTB", "🚵 MTB")],
             ["road", tr("🛣️ Weg", "🛣️ Road")]
           ];

           // Toon de gegevensdeling vóór de eerste klik of drop.
           if (!gpxData) {
             bodyEl.innerHTML = `
               ${IS_PRIVATE_HOST ? "" : renderGpxPrivacyNotice()}
               <div id="gpxDropzone" class="gpx-dropzone" role="button" tabindex="0" ${IS_PRIVATE_HOST ? "" : 'aria-describedby="gpxPrivacyNotice"'}>
                 <div style="font-size:1.8rem;">📂</div>
                 <div style="font-weight:700;font-size:0.95rem;">${tr("Kies een GPX-bestand of sleep het hierheen", "Choose a GPX file or drag & drop it here")}</div>
                 ${IS_PRIVATE_HOST ? `<div style="font-size:0.78rem;color:var(--text-muted);">${tr("Routebestanden worden lokaal verwerkt. Wegdekanalyse deelt maximaal 250 routepunten met Valhalla, alleen met jouw toestemming.", "Route files are processed locally. Surface analysis shares up to 250 route points with Valhalla only with your consent.")}</div>` : ""}
               </div>
               ${gpxError ? `<p class="gpx-note" style="color:#fca5a5;margin-top:0.55rem;">⚠️ ${escapeHtml(gpxError)}</p>` : ""}
               `;
             bindGpxModalEvents();
             return;
           }

           // Bepaal tijdslot (standaard huidig geselecteerd slot, of bewaarde GPX-starttijd na refresh)
           if (gpxStartTime) {
             const matchedIdx = loc.slots.findIndex(s => s.time === gpxStartTime);
             gpxSlotIdx = matchedIdx >= 0 ? matchedIdx : firstVisibleSlotIdx(loc);
           }
           if (gpxSlotIdx === null || gpxSlotIdx < 0 || gpxSlotIdx >= loc.slots.length) {
             gpxSlotIdx = Math.max(0, Math.min(selectedSlotIdx || 0, loc.slots.length - 1));
           }
           gpxStartTime = loc.slots[gpxSlotIdx]?.time || null;
           const startSlot = loc.slots[gpxSlotIdx];
           const speedKmh = (gpxData.avgSpeedKmh !== null && gpxData.avgSpeedKmh >= 8 && gpxData.avgSpeedKmh <= 45) ? gpxData.avgSpeedKmh : (GPX_BIKE_SPEEDS[gpxBike] || 21);
           const estHours = gpxData.totalDistKm / speedKmh;
           const windowHours = Math.min(250, Math.max(1, Math.ceil(estHours)));
           const endIdx = Math.min(loc.slots.length, gpxSlotIdx + windowHours);
           const winSlots = loc.slots.slice(gpxSlotIdx, endIdx);
           if (!winSlots.length) {
             bodyEl.innerHTML = `<p class="modal-note">${tr("Geen voorspellingsuren beschikbaar voor dit vertrekmoment.", "No forecast hours available for this departure time.")}</p>`;
             return;
           }
           const gpxRain = getRideRainSummary(loc, gpxSlotIdx, winSlots.length);
           const gpxRainSlots = gpxRain.slots;
           const gpxRainComplete = gpxRain.complete;
           const forecastIncomplete = winSlots.length < windowHours || !gpxRainComplete;

           const isOffroad = gpxBike !== "road";
           const rideScore = isOffroad
                           ? computeOffroadRideScore(loc, gpxSlotIdx, winSlots.length)
                           : computeOnroadRideScore(loc, gpxSlotIdx, winSlots.length);

           // Weer & wind gemiddeld over het ritvenster
           const rainTotal = gpxRain.total;
           const { minTemp, maxTemp, maxGust: maxGusts } = getRideWeatherExtremes(winSlots);
           const gpxValidFeels = winSlots.map(s => (typeof s.apparent_c === "number" && Number.isFinite(s.apparent_c)) ? s.apparent_c : (typeof s.temp_c === "number" && Number.isFinite(s.temp_c) ? s.temp_c : null)).filter(v => v !== null);
           const minFeel = gpxValidFeels.length ? Math.min(...gpxValidFeels) : null;
           const avgWindSpd = winSlots.reduce((a, s) => a + (s.wind?.speed_kmh ?? 0), 0) / winSlots.length;
           const avgBft = Math.round(winSlots.reduce((a, s) => a + (s.wind?.bft ?? 0), 0) / winSlots.length);
           // Circulair gemiddelde windrichting
           let sinW = 0, cosW = 0;
           for (const s of winSlots) {
             const rad = ((s.wind?.from_deg ?? 0) * Math.PI) / 180;
             sinW += Math.sin(rad); cosW += Math.cos(rad);
           }
           const avgWindDeg = ((Math.atan2(sinW, cosW) * 180 / Math.PI) + 360) % 360;
           const avgWindComp = gpxDegToCompass(avgWindDeg);
           const worstMud = winSlots.reduce((w, s) => ((s.mud?.score ?? 0) > (w?.score ?? -1) ? s.mud : w), startSlot.mud);
           const worstAsphalt = computeWorstAsphaltStatus(loc, gpxSlotIdx, winSlots.length);
           const weather = computeRideWeather(loc, gpxSlotIdx, winSlots.length);

           // Windverdeling op GPX
           const wb = computeGpxWindBreakdown(gpxData, avgWindDeg, winSlots, estHours, gpxRainSlots);

           // Timing & zonsondergang
           const dateStr = startSlot.time.slice(0, 10);
           const startHm = startSlot.time.slice(11, 16);
           const startMin = hmToMinutes(startHm) ?? 600;
           const endMinNet = startMin + Math.round(estHours * 60);
           const endMinBreak = startMin + Math.round((estHours + 0.33) * 60);
           const dSun = (loc.daily_sun && loc.daily_sun[dateStr]) || { sunrise: loc.sunrise, sunset: loc.sunset };
           const ssMin = hmToMinutes(dSun.sunset);
           const srMin = hmToMinutes(dSun.sunrise);
           const gpxLat = validLatitude(gpxData.startLat) ?? validLatitude(loc.lat);
           const gpxTwilight = computeCivilTwilight(dateStr, srMin, ssMin, gpxLat);
           const gpxDawnHm = gpxTwilight ? formatHmMinutes(gpxTwilight.dawnMin) : null;
           const gpxDuskHm = gpxTwilight ? formatHmMinutes(gpxTwilight.duskMin) : null;
           let lightFromKm = null;
           let darkUntilKm = null;
           let lightChipCls = "warn", lightMsg = tr("⚠️ Daglichtgegevens ontbreken", "⚠️ Daylight data missing");
           if (srMin !== null && ssMin !== null && ssMin > srMin) {
             const latestDepMin = ssMin - Math.round((estHours + 0.25) * 60);
             const beforeSr = startMin < srMin;
             const afterSs = endMinNet > ssMin;
             if (beforeSr) {
               darkUntilKm = Math.min(Math.round(gpxData.totalDistKm), Math.max(1, Math.round(((srMin - startMin) / 60) * speedKmh)));
             }
             if (afterSs) {
               lightFromKm = Math.max(0, Math.min(Math.round(gpxData.totalDistKm), Math.round(((ssMin - startMin) / 60) * speedKmh)));
             }
             if (beforeSr && afterSs) {
               lightChipCls = "bad";
               lightMsg = tr(
                 `🔦 Verlichting nodig tot km ${darkUntilKm} (zon op ${dSun.sunrise}) én vanaf km ${lightFromKm} (zon onder ${dSun.sunset})`,
                 `🔦 Lights needed until km ${darkUntilKm} (sunrise ${dSun.sunrise}) and from km ${lightFromKm} (sunset ${dSun.sunset})`
               );
             } else if (beforeSr) {
               lightChipCls = "warn";
               lightMsg = gpxDawnHm
                 ? tr(
                   `🔦 Verlichting nodig tot km ${darkUntilKm} (schemering vanaf ${gpxDawnHm}, zon op ${dSun.sunrise})`,
                   `🔦 Lights needed until km ${darkUntilKm} (twilight from ${gpxDawnHm}, sunrise ${dSun.sunrise})`
                 )
                 : tr(`🔦 Vertrek voor zonsopgang (${dSun.sunrise})`, `🔦 Departing before sunrise (${dSun.sunrise})`);
             } else if (afterSs) {
               lightChipCls = "bad";
               lightMsg = gpxDuskHm
                 ? tr(
                   `🔦 Verlichting nodig vanaf km ${lightFromKm} (zon onder ${dSun.sunset}, schemering tot ${gpxDuskHm}) — vertrek uiterlijk ${formatHmMinutes(latestDepMin)}`,
                   `🔦 Lights needed from km ${lightFromKm} (sunset ${dSun.sunset}, twilight until ${gpxDuskHm}) — depart by ${formatHmMinutes(latestDepMin)}`
                 )
                 : tr(
                   `🔦 Aankomst na zonsondergang (${dSun.sunset}) — vertrek best uiterlijk ${formatHmMinutes(latestDepMin)}`,
                   `🔦 Finishing after sunset (${dSun.sunset}) — depart by ${formatHmMinutes(latestDepMin)}`
                 );
             } else if (endMinBreak > ssMin - 15) {
               lightChipCls = "warn";
               lightMsg = gpxDuskHm
                 ? tr(
                   `🌅 Krap voor donker (zon onder ${dSun.sunset}, schemering tot ${gpxDuskHm}) — neem verlichting mee`,
                   `🌅 Close to dusk (sunset ${dSun.sunset}, twilight until ${gpxDuskHm}) — bring lights`
                 )
                 : tr(
                   `🌅 Krap voor donker (zon onder ${dSun.sunset}) — neem verlichting mee`,
                   `🌅 Close to dusk (sunset ${dSun.sunset}) — bring lights`
                 );
             } else {
               lightChipCls = "ok";
               lightMsg = gpxDuskHm
                 ? tr(
                   `☀️ Ruim bij daglicht binnen (zon onder ${dSun.sunset}, schemering ${gpxDuskHm})`,
                   `☀️ Well before sunset (${dSun.sunset}, twilight ${gpxDuskHm})`
                 )
                 : tr(
                   `☀️ Ruim bij daglicht binnen (zon onder ${dSun.sunset})`,
                   `☀️ Well before sunset (${dSun.sunset})`
                 );
             }
           }
           const gpxLowSun = computeGpxLowSunWarning(gpxData, dateStr, startMin, estHours, srMin, ssMin, winSlots, gpxLat, loc.daily_sun);

           // Vergelijking met eigen Garmin-ritten van hetzelfde type
           const histRoutes = (appData.garmin_routes || []).filter(r => r.type === gpxBike);
           let histNote = "";
           if (histRoutes.length >= 3) {
             const avgD = histRoutes.reduce((a, r) => a + (r.distance_km || 0), 0) / histRoutes.length;
             const avgE = histRoutes.reduce((a, r) => a + (r.elevation_m || 0), 0) / histRoutes.length;
             const elevComp = gpxData.hasElev && avgE > 0
                                                      ? (gpxData.smoothedElevGain > avgE * 1.35
                                                                                  ? tr("fiks heuvelachtiger", "significantly hillier")
                                                                                  : gpxData.smoothedElevGain < avgE * 0.7
                                                                                                             ? tr("vlakker", "flatter")
                                                                                                             : tr("vergelijkbaar qua hoogtemeters", "similar in elevation"))
                                                      : "";
             histNote = tr(
               `Vergeleken met je ${histRoutes.length} eerdere ${gpxBike}-ritten (gem. ${avgD.toFixed(0)} km / ${Math.round(avgE)} hm)${elevComp ? `: ${elevComp}` : ""}.`,
               `Compared to your ${histRoutes.length} past ${gpxBike} rides (avg ${avgD.toFixed(0)} km / ${Math.round(avgE)} m)${elevComp ? `: ${elevComp}` : ""}.`
             );
           }

           // Ondergrond & bodemadvies
           const surfData = gpxSurfaceState.key === gpxData.surfacePts ? gpxSurfaceState.data : null;
           const surfOnroadPct = (surfData && typeof surfData.onroad_pct === "number") ? surfData.onroad_pct : null;
           const isPavedRoute = surfOnroadPct !== null && surfOnroadPct >= 90;
           const showMudProfile = isOffroad && !isPavedRoute;
           const mudSc = worstMud?.score ?? 0;
           const mudLbl = trMudLabel(mudSc, worstMud?.label || "");
           const locIsLoam = (loc.soil_type || "").toLowerCase() === "leem";
           let surfaceHtml = "";
           if (showMudProfile) {
             const loamWarn = gpxData.soilCoverage >= 0.4 && gpxData.loamPct >= 45 && !locIsLoam
                            ? tr(
                              `⚠️ <strong>${gpxData.loamPct}%</strong> van je route loopt door zwaardere <strong>leemgrond</strong> (${gpxData.munis.filter(m => m.soil === "leem").slice(0, 4).map(m => `${escapeHtml(m.name)} ${(m.distM/1000).toFixed(0)} km`).join(", ")}), terwijl ${escapeHtml(loc.name)} op ${escapeHtml(loc.soil_type)} ligt. In holle wegen en bosstroken blijft het dus wat langer vettig/kleverig.`,
                              `⚠️ <strong>${gpxData.loamPct}%</strong> of your route crosses heavier <strong>loam soil</strong> (${gpxData.munis.filter(m => m.soil === "leem").slice(0, 4).map(m => `${escapeHtml(m.name)} ${(m.distM/1000).toFixed(0)} km`).join(", ")}), whereas ${escapeHtml(loc.name)} is ${escapeHtml(loc.soil_type)}. Shaded forest tracks and sunken lanes stay slicker longer.`
                            )
                            : "";
             let tireTip = "";
             if (mudSc >= 60) {
               tireTip = tr("Zware modder: grof profiel (MTB of brede noppenbanden) en lage bandendruk aangeraden, of kies verharde/stevige gravel.", "Heavy mud: aggressive tread and lower tire pressure recommended, or stick to firm gravel/tarmac.");
             } else if (mudSc >= 35 || (mudSc >= 20 && gpxData.loamPct >= 50)) {
               tireTip = tr("Allround gravelbanden met profiel (40 mm+) zijn ideaal; gladde slicks worden glibberig op natte leemstroken.", "All-round treaded gravel tires (40 mm+) are ideal; slicks will slip on damp loam sections.");
             } else {
               tireTip = tr("Snelle, stevige ondergrond — ook met lichter gravelprofiel rijd je hier vlot.", "Fast, firm surface — even lighter-tread gravel tires will roll smoothly.");
             }
             const muniSummary = gpxData.soilCoverage >= 0.4 && gpxData.munis.length
                               ? `<div class="gpx-chips" style="margin-top:0.5rem;">
                    ${gpxData.loamPct > 0 ? `<span class="gpx-chip ${gpxData.loamPct >= 50 ? "warn" : ""}">🟤 ${tr("Leem", "Loam")}: ${gpxData.loamPct}%</span>` : ""}
                    ${gpxData.sandyLoamPct > 0 ? `<span class="gpx-chip">🟠 ${tr("Zandleem", "Sandy loam")}: ${gpxData.sandyLoamPct}%</span>` : ""}
                    ${gpxData.sandPct > 0 ? `<span class="gpx-chip ok">🟡 ${tr("Zandgrond", "Sandy soil")}: ${gpxData.sandPct}%</span>` : ""}
                  </div>`
                                                                                                                                    : "";
             surfaceHtml = `
               <div class="gpx-section">
                 <div class="gpx-section-title">🟤 ${tr("Ondergrond & Modder", "Surface & Mud")} <span style="font-weight:400;text-transform:none;letter-spacing:0;opacity:0.75;">(${tr("op basis van hoofdlocatie", "based on main location")})</span></div>
                 <div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.45rem 0.75rem;font-size:0.9rem;">
                   <span class="badge" style="background:${worstMud?.color || "#a3e635"};color:#111;">${tr("Modder", "Mud")}: ${mudSc}/100 · ${escapeHtml(mudLbl)}</span>
                   <span style="color:var(--text-muted);">${tr("72u regen", "72h rain")}: <strong style="color:var(--text-primary);">${(worstMud?.rain_72h_mm ?? 0).toFixed(1)} mm</strong></span>
                   <span style="color:var(--text-muted);">${tr("Tijdens rit", "During ride")}: <strong style="color:var(--text-primary);">${formatRainMm(rainTotal)}</strong></span>
                 </div>
                 ${muniSummary}
                 <div id="gpxMudRiskBox" data-mud-score="${mudSc}">${renderGpxMudRiskSummaryHtml(mudSc)}</div>
                 <div id="gpxMudProfileBox">${renderGpxMudProfileHtml(startSlot.time, estHours)}</div>
                 ${loamWarn ? `<p class="gpx-note">${loamWarn}</p>` : ""}
                 <p class="gpx-note">🛞 ${escapeHtml(tireTip)}</p>
               </div>`;
           } else {
             const pavedBikeNote = isOffroad && isPavedRoute
                                 ? `<p class="gpx-note">ℹ️ ${tr(
                                 `Deze route is <strong>${surfOnroadPct}% verhard</strong> — modderprofiel is niet van toepassing; op asfalt telt vooral nat wegdek en opspattend water.`,
                                 `This route is <strong>${surfOnroadPct}% paved</strong> — mud profile does not apply; wet tarmac and road spray are the main factors.`
                 )}</p>`
                                                                                       : (gpxAutoRoadNote && surfOnroadPct !== null
                                                                                        ? `<p class="gpx-note">✨ ${tr(
                                                                                        `Automatisch op <strong>Weg</strong> gezet (${surfOnroadPct}% verhard).`,
                                                                                        `Automatically switched to <strong>Road</strong> (${surfOnroadPct}% paved).`
                     )}</p>`
                                                                                                                                       : "");
             surfaceHtml = `
               <div class="gpx-section">
                 <div class="gpx-section-title">🛣️ ${tr("Wegdek & Omstandigheden", "Road Surface & Conditions")}</div>
                 <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.45rem 0.75rem;font-size:0.9rem;">
                   <div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.45rem 0.75rem;">
                     <span class="badge" style="background:${scoreColor(rideScore)};">${escapeHtml(worstAsphalt.label)}</span>
                     <span style="color:var(--text-muted);">${tr("Neerslag tijdens rit", "Rain during ride")}: <strong style="color:var(--text-primary);">${formatRainMm(rainTotal, gpxRainComplete)}</strong></span>
                   </div>
                   <div id="gpxSurfaceChips" class="gpx-chips" style="margin-top:0;margin-left:auto;">${renderGpxSurfaceChipsHtml()}</div>
                 </div>
                 <p class="gpx-note">${escapeHtml(worstAsphalt.note || "")}</p>
                 ${pavedBikeNote}
               </div>`;
           }

           // Kledij & praktische tips
           const gearTips = [];
           if (minFeel !== null) {
             if (minFeel <= 2) gearTips.push(tr("🧤 Winterhandschoenen & thermische laag", "🧤 Winter gloves & thermal layer"));
             else if (minFeel <= 8) gearTips.push(tr("🧥 Lange broek, winddicht jack & handschoenen", "🧥 Long tights, windproof jacket & gloves"));
             else if (minFeel <= 14) gearTips.push(tr("🦺 Armstukken of windgilet", "🦺 Arm warmers or wind gilet"));
             else gearTips.push(tr("👕 Korte mouwen voldoende", "👕 Short sleeves sufficient"));
             const gpxHums = winSlots.map(s => s.humidity_pct).filter(Number.isFinite);
             const gpxAvgHum = gpxHums.length ? gpxHums.reduce((a, b) => a + b, 0) / gpxHums.length : null;
             const gpxWetRoad = worstAsphalt && (worstAsphalt.level === "wet" || worstAsphalt.level === "puddles" || worstAsphalt.level === "icy");
             if (minFeel > 8 && minFeel < 17 && ((gpxAvgHum !== null && gpxAvgHum >= 85) || gpxWetRoad)) {
               gearTips.push(tr("🦵 Knie- of beenstukken (klamme lucht / opspattend water koelt knieën af)", "🦵 Knee or leg warmers (damp air / road spray cools knees)"));
             }
             const gpxMaxFeel = gpxValidFeels.length ? Math.max(...gpxValidFeels) : null;
             const gpxStartFeel = gpxValidFeels.length >= 2 ? gpxValidFeels[0] : null;
             const gpxEndFeel = gpxValidFeels.length >= 2 ? gpxValidFeels[gpxValidFeels.length - 1] : null;
             const gpxSwingTip = buildTempSwingTip(minFeel, gpxMaxFeel, gpxStartFeel, gpxEndFeel);
             if (gpxSwingTip) gearTips.push(gpxSwingTip);
           }
           if (maxGusts >= 35) gearTips.push(tr(`💨 Windstoten tot ${Math.round(maxGusts)} km/u`, `💨 Gusts up to ${Math.round(maxGusts)} km/h`));
           if (rainTotal >= 0.3) gearTips.push(tr("🌧️ Regenjasje meenemen", "🌧️ Pack a rain jacket"));
           if ((isOffroad && (mudSc >= 20 || gpxData.loamPct >= 45)) || (!isOffroad && isWetRainMm(rainTotal))) {
             gearTips.push(tr("🛡️ Spatbordje / overschoenen handig", "🛡️ Mudguard / overshoes handy"));
           }
           if (darkUntilKm !== null && lightFromKm !== null) {
             gearTips.push(tr(
               `🔦 Voor- en achterlicht (nodig tot km ${darkUntilKm} én vanaf km ${lightFromKm})`,
               `🔦 Front & rear lights (needed until km ${darkUntilKm} and from km ${lightFromKm})`
             ));
           } else if (lightFromKm !== null) {
             gearTips.push(gpxDuskHm
               ? tr(`🔦 Voor- en achterlicht (nodig vanaf km ${lightFromKm} · schemering tot ${gpxDuskHm})`, `🔦 Front & rear lights (needed from km ${lightFromKm} · twilight until ${gpxDuskHm})`)
               : tr(`🔦 Voor- en achterlicht (nodig vanaf km ${lightFromKm})`, `🔦 Front & rear lights (needed from km ${lightFromKm})`));
           } else if (darkUntilKm !== null) {
             gearTips.push(tr(`🔦 Voor- en achterlicht (nodig tot km ${darkUntilKm} · zon op ${dSun.sunrise})`, `🔦 Front & rear lights (needed until km ${darkUntilKm} · sunrise ${dSun.sunrise})`));
           } else if (lightChipCls !== "ok" && srMin !== null && ssMin !== null && ssMin > srMin) {
             gearTips.push(tr("🔦 Voor- en achterlicht", "🔦 Front & rear lights"));
           }
           if (gpxLowSun) {
             gearTips.push(tr(
               `🕶️ Zonnebril (laagstaande zon uit ${gpxLowSun.compass})`,
               `🕶️ Sunglasses (low sun from ${gpxLowSun.compass})`
             ));
           }
           const aqi = startSlot.air_quality;
           if (aqi) {
             gearTips.push(`🌬️ AQI ${aqi.eaqi} (${escapeHtml(aqi.eaqi_label || "")})`);
           }

           if (forecastIncomplete) {
             gearTips.unshift(tr(
               `⚠️ Voorspelling dekt ${winSlots.length} van de ${windowHours} geschatte uren`,
               `⚠️ Forecast covers ${winSlots.length} of ${windowHours} estimated hours`
             ));
           }

           // Beste 3 vertrekuren voor deze specifieke GPX-route (alle beschikbare dagen, daglicht + route-wind)
           function findBestGpxDepartures() {
             const nowBr = brusselsNow();
             const maxScan = Math.min(loc.slots.length, 7 * 24) - windowHours;
             const cands = [];
             for (let idx = 0; idx <= maxScan; idx++) {
               const s = loc.slots[idx];
               if (!s || !isVisibleTimelineSlot(s, nowBr)) continue;
               const dateStr = s.time.slice(0, 10);
               const dSun = (loc.daily_sun && loc.daily_sun[dateStr]) || { sunrise: loc.sunrise, sunset: loc.sunset };
               const srMin = hmToMinutes(dSun.sunrise);
               const ssMin = hmToMinutes(dSun.sunset);
               if (srMin === null || ssMin === null) continue;
               const depMin = hmToMinutes(s.time.slice(11, 16)) ?? 540;
               const arrMin = depMin + Math.round(estHours * 60);
               if (depMin < srMin - 30 || arrMin > ssMin + 15) continue;

               const cWin = loc.slots.slice(idx, idx + windowHours);
               if (cWin.length < windowHours) continue;
               let contiguous = true;
               for (let k = 1; k < cWin.length; k++) {
                 const prevStr = cWin[k - 1].time || "";
                 const curStr = cWin[k].time || "";
                 const tPrev = Date.parse(`${prevStr}Z`);
                 const tCur = Date.parse(`${curStr}Z`);
                 const diff = tCur - tPrev;
                 const prevHh = Number(prevStr.slice(11, 13));
                 const curHh = Number(curStr.slice(11, 13));
                 const isDst = (prevHh === 1 && curHh === 3 && diff === 7200000) || (prevHh === 2 && curHh === 2 && diff === 0);
                 if (!Number.isFinite(tPrev) || !Number.isFinite(tCur) || (diff !== 3600000 && !isDst)) {
                   contiguous = false;
                   break;
                 }
               }
               if (!contiguous) continue;
               const baseSc = isOffroad
                            ? computeOffroadRideScore(loc, idx, windowHours)
                            : computeOnroadRideScore(loc, idx, windowHours);
               const cRain = getRideRainSummary(loc, idx, windowHours);
               const cRainSlots = cRain.slots;
               const cWb = computeGpxWindBreakdown(gpxData, s.wind?.from_deg ?? 0, cWin, estHours, cRainSlots, true);
               const avgWind = cWin.reduce((acc, sl) => acc + (sl.wind?.speed_kmh || 0), 0) / cWin.length;
               const headBias = (avgWind >= 12 && cWb.hasWindCoverage) ? Math.round(((cWb.headPct - cWb.tailPct) / 100) * Math.min(12, avgWind * 0.4)) : 0;
               const lightOk = depMin >= srMin && arrMin <= ssMin;
               const lightPen = lightOk ? 0 : 10;
               const routeSc = applySevereWeatherCap(loc, idx, windowHours, Math.max(0, Math.min(100, baseSc - headBias - lightPen)));
               const rainComplete = cRain.complete;
               const rainMm = cRain.total;
               const { minTemp: minT, maxTemp: maxT } = getRideWeatherExtremes(cWin);
               const { hasThunder, hasFreezing } = getSevereWeatherFlags(cWin);
               cands.push({
                 idx,
                 dayLbl: formatTimeLabel(s.time).dayLbl,
                 depHm: s.time.slice(11, 16),
                 arrHm: formatHmMinutes(arrMin),
                 routeSc,
                 rainComplete,
                 rainMm,
                 isDry: cRain.isDry,
                 headPct: cWb.headPct,
                 bft: kmhToBft(avgWind),
                 minT,
                 maxT,
                 lightOk,
                 hasThunder,
                 hasFreezing
               });
             }
             cands.forEach(c => {
               c.rankScore = c.routeSc + (c.isDry ? 10 : 0);
             });
             cands.sort((a, b) =>
               (b.rankScore - a.rankScore) ||
               (Number(b.isDry) - Number(a.isDry)) ||
               (b.routeSc - a.routeSc) ||
               (a.rainMm - b.rainMm) ||
               ((a.headPct ?? 100) - (b.headPct ?? 100)) ||
               (a.idx - b.idx)
             );
             const picked = [];
             for (const c of cands) {
               if (picked.every(p => Math.abs(p.idx - c.idx) >= 2)) {
                 picked.push(c);
                 if (picked.length === 3) break;
               }
             }
             if (picked.length < 3) {
               for (const c of cands) {
                 if (!picked.some(p => p.idx === c.idx)) {
                   picked.push(c);
                   if (picked.length === 3) break;
                 }
               }
             }
             const gpxDayBestMap = new Map();
             for (const c of cands) {
               const dStr = loc.slots[c.idx]?.time?.slice(0, 10);
               if (dStr && (!gpxDayBestMap.has(dStr) || c.routeSc > gpxDayBestMap.get(dStr))) {
                 gpxDayBestMap.set(dStr, c.routeSc);
               }
             }
             return { picked, dayBestMap: gpxDayBestMap };
           }
           const { picked: bestGpxDeps, dayBestMap: gpxDayBestMap } = findBestGpxDepartures();

           // Beste dagen vergelijking (gebruikt routespecifieke `windowHours`-score waar beschikbaar)
           const maxScanDate = loc.slots[loc.slots.length - 1]?.time?.slice(0, 10) || "";
           const days = (loc.daily_forecast || []).slice(0, 5);
           const getGpxDayScore = (d) => {
             if (gpxDayBestMap.has(d.date)) return gpxDayBestMap.get(d.date);
             if (maxScanDate && d.date <= maxScanDate) return null;
             return isOffroad ? (d.offroad_score ?? d.ride_score ?? 0) : (d.onroad_score ?? d.ride_score ?? 0);
           };
           const validDayScores = days.map(getGpxDayScore).filter(v => typeof v === "number");
           const bestDayScore = validDayScores.length ? Math.max(...validDayScores) : -1;

           // Tijdslot dropdown opties (daglicht-slots komende 48u + altijd het geselecteerde slot)
           const slotLimit = Math.min(loc.slots.length, Math.max(60, gpxSlotIdx + 1));
           const slotOptsHtml = loc.slots.slice(0, slotLimit).map((s, idx) => {
             const hm = s.time.slice(11, 16);
             const hNum = parseInt(hm.slice(0, 2), 10);
             if (idx !== gpxSlotIdx && (idx >= 60 || hNum < 7 || hNum > 19)) return "";
             const { dayLbl } = formatTimeLabel(s.time);
             return `<option value="${idx}" ${idx === gpxSlotIdx ? "selected" : ""}>${escapeHtml(dayLbl)} ${hm} (${(typeof s.temp_c === "number" && Number.isFinite(s.temp_c)) ? `${s.temp_c.toFixed(0)}°C` : "—"}, ${Math.round(s.wind?.speed_kmh || 0)} ${isEn() ? "km/h" : "km/u"} ${trCompass(s.wind?.from_compass || "")})</option>`;
           }).join("");

           const kmhU = isEn() ? "km/h" : "km/u";
           const fmtSegKm = (m) => { const v = m / 1000; return Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1); };
           const quarterRows = wb.quarters.map((q, qi) => {
             const km0 = fmtSegKm(q.startM);
             const km1 = fmtSegKm(q.endM);
             const feel = getGpxQuarterFeel(q).text;
             const segTempTxt = q.tempC !== null ? `${Math.round(q.tempC)}°C` : "—";
             const hasRain = typeof q.rainMmH === "number" && Number.isFinite(q.rainMmH);
             const segWIcon = hasRain && q.rainMmH >= 0.5 ? "🌧️" : hasRain && q.rainMmH >= 0.1 ? "🌦️" : escapeHtml(q.icon || weather.icon || "☁️");
             const segRainTxt = !hasRain ? ` <span style="color:#9ca3af;" title="${tr("Neerslag onbekend", "Rain unknown")}">🌧️?</span>` : q.rainMmH >= 0.1 ? ` <span style="color:#38bdf8;">${q.rainMmH.toFixed(1)} mm</span>` : "";
             return `<tr data-gpx-seg-idx="${qi}" style="cursor:pointer;">
               <td><strong>S${qi + 1}</strong> (${km0}–${km1})</td>
               <td title="${q.windSpd !== null ? `${q.windSpd} ${kmhU}` : ""}" style="white-space:nowrap;">${q.hasWind ? `${trCompass(q.windComp)} ${q.windBft} Bft` : "—"}</td>
               <td style="white-space:nowrap;">${q.hasWind || q.tempC !== null || hasRain ? `${segWIcon} ${segTempTxt}${segRainTxt}` : "—"}</td>
               <td style="color:#fca5a5;">${(q.head / 1000).toFixed(1)} km</td>
               <td style="color:#fde68a;">${(q.cross / 1000).toFixed(1)} km</td>
               <td style="color:#86efac;">${(q.tail / 1000).toFixed(1)} km</td>
               <td>${gpxData.hasElev ? `+${Math.round(q.gain)} m` : "—"}</td>
               <td>${feel}</td>
             </tr>`;
           }).join("");

           const climbsHtml = gpxData.climbs.length
                            ? `<p class="gpx-note" style="font-size:0.86rem;color:var(--text-muted);">⛰️ ${tr("Steilste klimmetjes", "Steepest climbs")}: ${gpxData.climbs.slice(0, 4).map(c => `km ${c.km.toFixed(1)} (${c.grad.toFixed(1)}%, +${Math.round(c.gain)} m)`).join(" · ")}</p>`
                            : "";

           bodyEl.innerHTML = `
             <div class="gpx-toolbar">
               <div style="min-width:0;">
                 <div style="font-weight:700;font-size:1.08rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(gpxData.routeName)}</div>
                 <div style="font-size:0.84rem;color:var(--text-muted);">${escapeHtml(gpxData.fileName)} · ${gpxData.isLoop ? tr("Lus", "Loop") : tr("Punt-naar-punt", "Point-to-point")} · ${tr("verste punt", "furthest")} ${gpxData.furthestKm.toFixed(1)} km (${trCompass(gpxData.furthestCompass)})${gpxData.isReversed ? ` · <strong style="color:#38bdf8;">🔄 ${tr("Omgekeerd", "Reversed")}</strong>` : ""}</div>
               </div>
               <div style="display:flex;align-items:center;gap:0.4rem;flex-shrink:0;">
                 <button id="gpxReverseBtn" type="button" class="planner-pill ${gpxData.isReversed ? "active" : ""}" title="${tr("Keer de rijrichting van de GPX-route om (vergelijk wind & klimmetjes)", "Reverse the GPX route direction (compare wind & climbs)")}">🔄 ${gpxData.isReversed ? tr("Omgekeerd", "Reversed") : tr("Keer route om", "Reverse route")}</button>
                 <button id="gpxChangeBtn" type="button" class="planner-pill" style="border-color:rgba(56,189,248,0.5);" ${IS_PRIVATE_HOST ? "" : 'aria-describedby="gpxPrivacyNotice"'}>📂 ${tr("Andere GPX", "Other GPX")}</button>
               </div>
             </div>

             ${IS_PRIVATE_HOST ? "" : `<details class="gpx-privacy-details">
               <summary>${tr("Welke gegevens deelt RideCheck bij elke GPX?", "What data does RideCheck share for each GPX file?")}</summary>
               ${renderGpxPrivacyNotice()}
             </details>`}

             <div class="gpx-controls-row">
               <div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.5rem 0.75rem;">
                 <div class="planner-pills">
                   ${bikeOpts.map(([val, lbl]) => `<button type="button" class="planner-pill ${gpxBike === val ? "active" : ""}" data-gbike="${val}">${lbl}</button>`).join("")}
                 </div>
                 ${gpxData.avgSpeedKmh === null ? `<span style="font-size:0.82rem;color:var(--text-muted);">${tr(`GPX bevat geen tijdsinformatie, ik ga uit van een gemiddelde snelheid van ${Math.round(speedKmh)} km/u`, `GPX has no timestamps, assuming an average speed of ${Math.round(speedKmh)} km/h`)}</span>` : ""}
               </div>
               <select id="gpxSlotSelect" class="gpx-slot-select" aria-label="${tr("Vertrektijd", "Departure time")}">${slotOptsHtml}</select>
             </div>

             ${gpxAutoLocNote ? `<div class="gpx-note" style="margin:0 0 0.6rem;padding:0.45rem 0.7rem;border-radius:8px;background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.35);color:var(--text-primary);">${escapeHtml(gpxAutoLocNote)}</div>` : ""}
             <div class="gpx-kpis">
               <div class="gpx-kpi">
                 <div class="gpx-kpi-lbl">${tr("Afstand", "Distance")}</div>
                 <div class="gpx-kpi-val">${gpxData.totalDistKm.toFixed(1)} km</div>
                 <div class="gpx-kpi-sub">${gpxData.isLoop ? tr("Lusroute", "Loop") : tr("Enkele rit", "One-way")}</div>
               </div>
               <div class="gpx-kpi">
                 <div class="gpx-kpi-lbl">${tr("Hoogtemeters", "Elevation gain")}</div>
                 <div class="gpx-kpi-val">${gpxData.hasElev ? `+${gpxData.smoothedElevGain} m` : "—"}</div>
                 <div class="gpx-kpi-sub">${gpxData.hasElev ? `${gpxData.minEle}–${gpxData.maxEle} m` : tr("Geen hoogtedata", "No elevation")}</div>
               </div>
               <div class="gpx-kpi">
                 <div class="gpx-kpi-lbl">${tr("Geschatte tijd", "Est. ride time")}</div>
                 <div class="gpx-kpi-val">${formatDurationHm(estHours)}</div>
                 <div class="gpx-kpi-sub">${tr("met pauze", "w/ break")} ~${formatDurationHm(estHours + 0.33)}</div>
               </div>
               <div class="gpx-kpi">
                 <div class="gpx-kpi-lbl">${tr("Gemiddelde snelheid", "Average speed")}</div>
                 <div class="gpx-kpi-val">${gpxData.avgSpeedKmh !== null ? `${gpxData.avgSpeedKmh.toFixed(1)} ${kmhU}` : "—"}</div>
                 <div class="gpx-kpi-sub">${gpxData.avgSpeedKmh !== null ? `${tr("gereden", "ridden")} · ${formatDurationHm(gpxData.movingHours)}` : tr("geen tijdstempels", "no timestamps")}</div>
               </div>
               <div id="gpxOffroadKpi" class="gpx-kpi">${renderGpxOffroadKpiHtml()}</div>
               <div class="gpx-kpi">
                 <div class="gpx-kpi-lbl">${tr("Weerscore", "Weather score")}${forecastIncomplete ? ` (${tr("deels", "partial")})` : ""}</div>
                 <div class="gpx-kpi-val" style="color:${scoreColor(rideScore)};">${rideScore !== null ? `${rideScore}/100${forecastIncomplete ? "*" : ""}` : "—"} <span style="font-size:0.84rem;font-weight:600;">· ${scoreLabel(rideScore)}</span></div>
                 <div class="gpx-kpi-sub">${forecastIncomplete ? `⚠️ ${winSlots.length}/${windowHours}${isEn() ? "h" : "u"} ${tr("voorsp.", "fcst")}` : `${escapeHtml(weather.icon)} ${(minTemp !== null && maxTemp !== null) ? `${minTemp.toFixed(1)}–${maxTemp.toFixed(1)}°C` : "—"}`}</div>
           </div>
           </div>

           ${bestGpxDeps.length ? (() => {
             const hasMultipleDeps = bestGpxDeps.length > 1;
             const gpxPrepared = bestGpxDeps.map((c, i) => {
               const tempTxt = c.minT !== null && c.maxT !== null
                 ? (Math.abs(c.maxT - c.minT) >= 0.5 ? `${c.minT.toFixed(0)}–${c.maxT.toFixed(0)}°C` : `${c.minT.toFixed(0)}°C`)
                 : "—";
               const rainTxt = formatRainMm(c.rainMm, c.rainComplete);
               const windTxt = c.headPct !== null
                 ? `${c.headPct}% ${tr("tegenwind", "headwind")}`
                 : tr("wind onbekend", "wind N/A");
               const lightTxt = c.lightOk ? tr("Daglicht", "Daylight") : tr("Schemering (−10)", "Dusk (−10)");
               return {
                 c, i, tempTxt, rainTxt, windTxt, lightTxt,
                 isSel: c.idx === gpxSlotIdx,
                 tempAvg: c.minT !== null && c.maxT !== null ? (c.minT + c.maxT) / 2 : null,
                 lightNum: c.lightOk ? 1 : 0,
               };
             });
             const mkGpxRow = (label, keys, cellsHtml, bestValues = null, prefer = "none") => {
               const allSame = !hasMultipleDeps || keys.every(k => k === keys[0]);
               const cls = hasMultipleDeps ? (allSame ? "is-same" : "is-diff") : "";
               const tag = hasMultipleDeps
                 ? (allSame
                   ? `<span class="planner-cmp-tag same" title="${tr("Gelijk voor alle opties", "Same across all options")}">=</span>`
                   : `<span class="planner-cmp-tag diff" title="${tr("Verschil tussen opties", "Differs between options")}">≠</span>`)
                 : "";
               let bestTarget = null;
               if (hasMultipleDeps && !allSame && Array.isArray(bestValues)) {
                 const nums = bestValues.filter(v => typeof v === "number" && Number.isFinite(v));
                 if (nums.length >= 2) {
                   bestTarget = prefer === "min" ? Math.min(...nums) : prefer === "max" ? Math.max(...nums) : null;
                 }
               }
               return `<tr class="${cls}">
                 <td class="planner-cmp-lbl">${tag}${escapeHtml(label)}</td>
                 ${cellsHtml.map((html, idx) => {
                   const isBest = bestTarget !== null && bestValues[idx] === bestTarget;
                   return `<td class="${isBest ? "is-best" : ""}">${html}</td>`;
                 }).join("")}
               </tr>`;
             };
             const gpxRowsHtml = [
               mkGpxRow(
                 tr("Routescore", "Route score"),
                 gpxPrepared.map(p => String(p.c.routeSc)),
                 gpxPrepared.map(p => `<span class="badge" style="background:${scoreColor(p.c.routeSc)}">${p.c.routeSc}/100</span>`),
                 gpxPrepared.map(p => p.c.routeSc),
                 "max"
               ),
               mkGpxRow(
                 tr("Neerslag", "Rain"),
                 gpxPrepared.map(p => p.rainTxt),
                 gpxPrepared.map(p => `<span title="${p.c.rainComplete ? "" : tr("Neerslagvoorspelling onvolledig", "Incomplete precipitation forecast")}">🌧️ <strong>${p.rainTxt}</strong></span>`),
                 gpxPrepared.map(p => p.c.rainMm),
                 "min"
               ),
               mkGpxRow(
                 tr("Wind", "Wind"),
                 gpxPrepared.map(p => `${p.c.bft}|${p.c.headPct}`),
                 gpxPrepared.map(p => `💨 <strong>${p.c.bft} Bft</strong><div style="font-size:0.82rem;color:var(--text-muted);">${p.windTxt}</div>`),
                 gpxPrepared.map(p => p.c.headPct !== null ? p.c.headPct : null),
                 "min"
               ),
               mkGpxRow(
                 tr("Temperatuur", "Temperature"),
                 gpxPrepared.map(p => p.tempTxt),
                 gpxPrepared.map(p => `🌡️ <strong>${p.tempTxt}</strong>`),
                 gpxPrepared.map(p => p.tempAvg),
                 "max"
               ),
               mkGpxRow(
                 tr("Daglicht", "Daylight"),
                 gpxPrepared.map(p => p.lightTxt),
                 gpxPrepared.map(p => `${p.c.lightOk ? "☀️" : "🌅"} <strong>${p.lightTxt}</strong>`),
                 gpxPrepared.map(p => p.lightNum),
                 "max"
               ),
             ].join("");
             const gpxLegendHtml = hasMultipleDeps
               ? `<div class="planner-cmp-legend"><span><span class="planner-cmp-tag diff">≠</span>${tr("verschil", "differs")}</span><span><span class="planner-cmp-tag same">=</span>${tr("gelijk", "same")}</span></div>`
               : "";
             return `
             <div class="gpx-section" style="padding:0.75rem 0.85rem;">
               <div class="planner-cmp-headbar" style="margin-bottom:0.2rem;">
                 <div class="gpx-section-title" style="margin:0;">🏆 ${tr("Beste vertrekuren voor deze route", "Best departure times for this route")}</div>
                 ${gpxLegendHtml}
               </div>
               <div style="font-size:0.78rem;color:var(--text-muted);margin-bottom:0.55rem;">${tr("De routescore houdt ook rekening met windrichting en daglicht. Droge vertrekuren krijgen voorrang in de rangschikking.", "The route score also accounts for wind direction and daylight. Dry departure times take priority in the ranking.")}</div>
               <div class="planner-cmp-wrap">
                 <table class="planner-cmp-table cols-${gpxPrepared.length}">
                   <thead>
                     <tr>
                       <th class="planner-cmp-lblcol">${tr("Kenmerk", "Metric")}</th>
                       ${gpxPrepared.map(p => {
                         const rankBadge = p.i === 0 ? tr("🏆 Beste optie", "🏆 Best option") : `${tr("Optie", "Option")} #${p.i + 1}`;
                         const warnHtml = p.c.hasThunder
                           ? `<div style="color:var(--err);font-size:0.78rem;font-weight:700;">⛈️ ${tr("Onweer verwacht — niet veilig om te fietsen", "Thunderstorm expected — unsafe to ride")}</div>`
                           : p.c.hasFreezing
                             ? `<div style="color:var(--err);font-size:0.78rem;font-weight:700;">🧊 ${tr("Aanvriezende regen/ijzel verwacht — gevaarlijk glad", "Freezing rain/ice expected — hazardous roads")}</div>`
                             : "";
                         return `<th>
                           <button type="button" class="planner-col-btn ${p.i === 0 ? "is-top" : ""}" data-gpx-dep-idx="${p.c.idx}" aria-pressed="${p.isSel ? "true" : "false"}" aria-label="${escapeHtml(`${rankBadge} ${p.c.dayLbl} ${p.c.depHm}–${p.c.arrHm}, ${tr("Routescore", "Route score")}: ${p.c.routeSc}/100`)}" style="${p.isSel ? "border:2px solid #38bdf8;box-shadow:0 0 0 2px rgba(56,189,248,0.2);" : ""}">
                             <span style="display:flex;align-items:center;justify-content:space-between;gap:0.35rem;width:100%;">
                               <span style="font-size:0.84rem;font-weight:700;color:${p.i === 0 ? "var(--ok)" : "var(--text-muted)"};">${rankBadge}</span>
                               ${p.isSel ? `<span style="background:#38bdf8;color:#0b1220;font-weight:700;font-size:0.72rem;padding:0.1rem 0.42rem;border-radius:999px;">${tr("✓ Actief", "✓ Active")}</span>` : ""}
                             </span>
                             <span style="font-size:0.94rem;font-weight:700;">${escapeHtml(p.c.dayLbl)} ${p.c.depHm}–${p.c.arrHm}</span>
                             ${warnHtml}
                           </button>
                         </th>`;
                       }).join("")}
                     </tr>
                   </thead>
                   <tbody>${gpxRowsHtml}</tbody>
                 </table>
               </div>`;
           })() + `
               ${(() => {
                 const top = bestGpxDeps[0];
                 const active = bestGpxDeps.find(c => c.idx === gpxSlotIdx);
                 const ref = (active && active.idx !== top.idx) ? active : (bestGpxDeps.length >= 2 ? bestGpxDeps[1] : null);
                 if (!ref) return "";
                 const reasons = [];
                 const rainDiff = (ref.rainMm ?? 0) - (top.rainMm ?? 0);
                 if (top.rainComplete && ref.rainComplete && rainDiff >= 0.2) {
                   reasons.push(tr(`${rainDiff.toFixed(1)} mm minder regen`, `${rainDiff.toFixed(1)} mm less rain`));
                 }
                 if (top.headPct !== null && ref.headPct !== null && (ref.headPct - top.headPct) >= 5) {
                   reasons.push(tr(`${ref.headPct - top.headPct}% minder tegenwind`, `${ref.headPct - top.headPct}% less headwind`));
                 }
                 if (top.lightOk && !ref.lightOk) {
                   reasons.push(tr("volledig bij daglicht", "fully in daylight"));
                 }
                 if (top.bft !== null && ref.bft !== null && (ref.bft - top.bft) >= 1) {
                   reasons.push(tr(`${ref.bft - top.bft} Bft minder wind`, `${ref.bft - top.bft} Bft calmer`));
                 }
                 const scDiff = top.routeSc - ref.routeSc;
                 const sameDay = top.dayLbl === ref.dayLbl;
                 const topLbl = sameDay ? top.depHm : `${escapeHtml(top.dayLbl)} ${top.depHm}`;
                 const refLbl = sameDay ? ref.depHm : `${escapeHtml(ref.dayLbl)} ${ref.depHm}`;
                 const detail = reasons.length ? `: ${reasons.join(", ")}` : "";
                 const lead = scDiff > 0
                   ? tr(`<b>${topLbl}</b> is +${scDiff} ptn gunstiger dan ${refLbl}${detail}.`, `<b>${topLbl}</b> is +${scDiff} pts better than ${refLbl}${detail}.`)
                   : tr(`<b>${topLbl}</b> is vergelijkbaar met ${refLbl}${detail}.`, `<b>${topLbl}</b> is comparable to ${refLbl}${detail}.`);
                 let planBHtml = "";
                 const planBRainSlots = getRideRainSlots(loc, gpxSlotIdx, winSlots.length);
                 if (Array.isArray(planBRainSlots) && planBRainSlots.length >= 2) {
                   const dryHours = computeDryPrefixHours(planBRainSlots);
                   if (dryHours >= 1 && dryHours < planBRainSlots.length) {
                     const planBText = tr(
                       `Plan B: het droge venster vanaf ${escapeHtml(winSlots[0]?.time?.slice(11, 16) || "")} is ${dryHours}u (${formatDurationHm(estHours)} gepland) — met een kortere rit van ~${dryHours}u blijf je droog.`,
                       `Plan B: the dry window from ${escapeHtml(winSlots[0]?.time?.slice(11, 16) || "")} is ${dryHours}h (${formatDurationHm(estHours)} planned) — a shorter ~${dryHours}h ride keeps you dry.`
                     );
                     planBHtml = `<div style="margin-top:0.3rem;font-size:0.8rem;color:var(--text-secondary);">☂️ ${planBText}</div>`;
                   }
                 }
                 let prefsBadgeHtml = "";
                 {
                   const topSlots = (typeof loc?.slots?.slice === "function" ? loc.slots.slice(top.idx, top.idx + Math.max(1, windowHours)) : winSlots) || [];
                   const topHasDrizzle = hasRideDrizzleHint(loc, top.idx, Math.max(1, windowHours), winSlots);
                   const topFeelsVals = topSlots.map(s => (typeof s?.apparent_c === "number" && Number.isFinite(s.apparent_c)) ? s.apparent_c : (typeof s?.temp_c === "number" && Number.isFinite(s.temp_c) ? s.temp_c : null)).filter(v => v !== null);
                   const topFeels = topFeelsVals.length ? Math.min(...topFeelsVals) : null;
                   const topBftVals = topSlots.map(s => (typeof s?.wind?.bft === "number" && Number.isFinite(s.wind.bft)) ? s.wind.bft : null).filter(v => v !== null);
                   const topMaxBft = topBftVals.length ? Math.max(...topBftVals) : top.bft;
                   const topMudVals = topSlots.map(s => (typeof s?.mud?.score === "number" && Number.isFinite(s.mud.score)) ? s.mud.score : null).filter(v => v !== null);
                   const topMaxMud = isOffroad ? (topMudVals.length ? Math.max(...topMudVals) : null) : 0;
                   const evalTop = evaluateWeatherPrefs({
                     rainMm: top.rainComplete ? top.rainMm : null,
                     hasDrizzle: topHasDrizzle,
                     feelsC: topFeels,
                     bft: topMaxBft,
                     mudScore: topMaxMud,
                     daylightOk: top.lightOk,
                   });
                   prefsBadgeHtml = evalTop.insufficient
                     ? `<div style="margin-top:0.3rem;font-size:0.78rem;color:#fbbf24;">⚠️ ${tr("Onvoldoende gegevens om je weergrenzen te beoordelen", "Insufficient data to evaluate your weather limits")}</div>`
                     : evalTop.ok
                       ? `<div style="margin-top:0.3rem;font-size:0.78rem;color:#4ade80;">✓ ${tr("Binnen jouw weergrenzen", "Within your weather limits")}</div>`
                       : `<div style="margin-top:0.3rem;font-size:0.78rem;color:#fb923c;">⚠️ ${tr("Boven jouw grens", "Above your limit")}: ${escapeHtml(evalTop.reasons.join(", "))}</div>`;
                 }
                 return `<div style="margin-top:0.5rem;font-size:0.8rem;color:var(--text-secondary);">💡 ${lead}</div>${planBHtml}${prefsBadgeHtml}`;
               })()}
             </div>` : ""}

           <div class="gpx-section">
           <div class="gpx-map-head">
           <div class="gpx-section-title" style="margin-bottom:0;">🗺️ ${tr("Kaart & GPX-track", "Map & GPX track")}</div>
           <button id="gpxMapStyleBtn" type="button" class="gpx-map-toggle">${gpxMapStyle === "dark" ? "🗺️ OSM" : "🌙 Dark"}</button>
           </div>
           <div id="gpxMapWrap" class="gpx-map-wrap"></div>
           </div>

           <div class="gpx-section">
           <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.35rem 0.75rem;margin-bottom:0.55rem;">
           <div class="gpx-section-title" style="margin-bottom:0;">⛰️ ${tr("Hoogteprofiel", "Elevation Profile")}</div>
           <div style="display:flex;flex-wrap:wrap;gap:0.25rem 0.65rem;font-size:0.78rem;color:var(--text-muted);">
           <span>🔥 ${tr("Klim + tegenwind", "Climb + headwind")}</span>
           <span>💨 ${tr("Tegenwind", "Headwind")}</span>
           <span>🚀 ${tr("Rugwind", "Tailwind")}</span>
           <span>↔️ ${tr("Zijwind / mix", "Crosswind / mix")}</span>
           </div>
           </div>
           ${buildGpxElevSvg(gpxData, wb)}
           ${histNote ? `<p class="gpx-note">📊 ${escapeHtml(histNote)}</p>` : ""}
           ${climbsHtml}
           </div>

           ${IS_PRIVATE_HOST ? `<div class="gpx-section">
             <label style="display:flex;align-items:center;gap:0.5rem;">
               <input type="checkbox" id="gpxSurfaceConsent" ${gpxSurfaceEnabled ? "checked" : ""}>
               ${tr("Wegdekanalyse (routepunten delen met Valhalla)", "Surface analysis (share route points with Valhalla)")}
             </label>
             <p class="gpx-note">${tr("Zonder toestemming worden geen routepunten voor wegdekanalyse verstuurd.", "Without consent, no route points are sent for surface analysis.")}</p>
           </div>` : ""}
           <div id="gpxSurfaceBreakdownBox">${renderGpxSurfaceBreakdownHtml()}</div>

           <div class="gpx-bottom-grid">
           ${surfaceHtml}

           <div class="gpx-section">
           <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.35rem 0.6rem;margin-bottom:0.55rem;">
           <div class="gpx-section-title" style="margin-bottom:0;">💨 ${tr("Windanalyse", "Wind Analysis")} · ${trCompass(avgWindComp)} ${Math.round(avgWindSpd)} ${kmhU} (${avgBft} Bft, ${tr("stoten", "gusts")} ${Math.round(maxGusts)} ${kmhU})</div>
           <div style="display:inline-flex;align-items:center;gap:0.28rem;" aria-label="${tr("Segmentlengte", "Segment length")}">
           ${[5, 10, 20].map(step => `<button type="button" class="planner-pill ${gpxSegStepKm === step ? "active" : ""}" data-gpx-segstep="${step}" style="padding:0.16rem 0.48rem;font-size:0.74rem;border-radius:7px;">${step} km</button>`).join("")}
           </div>
           </div>
           ${wb.hasWindCoverage ? `
                 <div class="gpx-wind-bar">
                   <div style="width:${wb.headPct}%;background:#f87171;" title="${tr("Tegenwind", "Headwind")} ${wb.headPct}%"></div>
                   <div style="width:${wb.crossPct}%;background:#fbbf24;" title="${tr("Zijwind", "Crosswind")} ${wb.crossPct}%"></div>
                   <div style="width:${wb.tailPct}%;background:#4ade80;" title="${tr("Rugwind", "Tailwind")} ${wb.tailPct}%"></div>
                 </div>
                 <div class="gpx-wind-legend">
                   <span>🔴 ${tr("Tegenwind", "Headwind")}: <strong>${wb.headKm.toFixed(1)} km (${wb.headPct}% · ${wb.headBft ?? avgBft} Bft)</strong></span>
                   <span>🟡 ${tr("Zijwind", "Crosswind")}: <strong>${wb.crossKm.toFixed(1)} km (${wb.crossPct}% · ${wb.crossBft ?? avgBft} Bft)</strong></span>
                   <span>🟢 ${tr("Rugwind", "Tailwind")}: <strong>${wb.tailKm.toFixed(1)} km (${wb.tailPct}% · ${wb.tailBft ?? avgBft} Bft)</strong></span>
                   ${wb.unknownKm >= 0.5 ? `<span>⚪ ${tr("Onbekend", "Unknown")}: <strong>${wb.unknownKm.toFixed(1)} km</strong></span>` : ""}
                 </div>` : `<p class="gpx-note" style="margin-top:0;">${tr("❓ Geen windvoorspelling beschikbaar voor deze route", "❓ No wind forecast available for this route")}</p>`}
           <div style="overflow-x:auto;">
           <table class="gpx-table">
           <thead>
           <tr>
           <th>${tr("Segment (km)", "Segment (km)")}</th>
           <th>${tr("Wind", "Wind")}</th>
           <th>${tr("Weer", "Weather")}</th>
           <th>${tr("Tegen", "Head")}</th>
           <th>${tr("Zij", "Cross")}</th>
           <th>${tr("Rug", "Tail")}</th>
           <th>${tr("Hm", "Elev")}</th>
           <th>${tr("Gevoel", "Feel")}</th>
           </tr>
           </thead>
           <tbody>${quarterRows}</tbody>
           </table>
           </div>
           </div>

           <div class="gpx-section">
           <div class="gpx-section-title">⏱️ ${tr("Timing, Temperatuur & Kledij", "Timing, Temp & Gear")}</div>
           <div class="gpx-chips" style="margin-top:0;">
           <span class="gpx-chip ${lightChipCls}">${escapeHtml(lightMsg)}</span>
           <span class="gpx-chip">🕒 ${startHm} → ${formatHmMinutes(endMinNet)} (${tr("netto", "net")})</span>
           <span class="gpx-chip">🌡️ ${tr("Gevoel", "Feels like")}: ${minFeel !== null ? `${minFeel.toFixed(1)}°C` : "—"}</span>
           </div>
           ${(() => {
             const routeAlerts = [];
             const { hasThunder: gpxHasThunder, hasFreezing: gpxHasFreezing } = getSevereWeatherFlags(winSlots);
             if (gpxHasThunder) {
               routeAlerts.push(`<span class="gpx-chip bad">⛈️ ${tr("Onweer verwacht — niet veilig om te fietsen", "Thunderstorm expected — unsafe to ride")}</span>`);
             } else if (gpxHasFreezing) {
               routeAlerts.push(`<span class="gpx-chip bad">🧊 ${tr("Aanvriezende regen/ijzel verwacht — gevaarlijk glad", "Freezing rain/ice expected — hazardous roads")}</span>`);
             }
             if (!gpxRainComplete) {
               routeAlerts.push(`<span class="gpx-chip warn">⚠️ ${tr("Neerslagvoorspelling onvolledig", "Incomplete precipitation forecast")}</span>`);
             }
             if (gpxLowSun) {
               const glareText = gpxLowSun.contiguousSpan
                 ? tr(
                   `Laagstaande zon tegen (~${gpxLowSun.glareKm.toFixed(1)} km, km ${gpxLowSun.firstKm}–${gpxLowSun.lastKm}, ${gpxLowSun.compass}) — zonnebril`,
                   `Low sun ahead (~${gpxLowSun.glareKm.toFixed(1)} km, km ${gpxLowSun.firstKm}–${gpxLowSun.lastKm}, ${gpxLowSun.compass}) — sunglasses`
                 )
                 : tr(
                   `Laagstaande zon tegen (~${gpxLowSun.glareKm.toFixed(1)} km verspreid, ${gpxLowSun.compass}) — zonnebril`,
                   `Low sun ahead (~${gpxLowSun.glareKm.toFixed(1)} km scattered, ${gpxLowSun.compass}) — sunglasses`
                 );
               routeAlerts.push(`<span class="gpx-chip warn">☀️ ${glareText}</span>`);
             }
             const wetSegs = wb.quarters.map((q, qi) => ({ q, qi })).filter(x => typeof x.q.rainMmH === "number" && Number.isFinite(x.q.rainMmH) && x.q.rainMmH >= 0.2);
             const missingRainSegs = wb.quarters.filter(q => q.rainMmH === null || q.rainMissing);
             if (wetSegs.length) {
               const firstM = wetSegs[0].q.startM;
               const lastM = wetSegs[wetSegs.length - 1].q.endM;
               const totRouteM = gpxData.totalDistM || 1;
               const firstKm = Math.round(firstM / 1000);
               const lastKm = Math.round(lastM / 1000);
               const maxR = Math.max(...wetSegs.map(x => x.q.rainMmH));
               const t0Min = startMin + Math.round((firstM / totRouteM) * estHours * 60);
               const t1Min = startMin + Math.round((lastM / totRouteM) * estHours * 60);
               routeAlerts.push(`<span class="gpx-chip warn">🌧️ ${tr(
               `Regen onderweg rond km ${firstKm}–${lastKm} (${formatHmMinutes(t0Min)}–${formatHmMinutes(t1Min)}, tot ${maxR.toFixed(1)} mm/u)`,
               `Rain en route around km ${firstKm}–${lastKm} (${formatHmMinutes(t0Min)}–${formatHmMinutes(t1Min)}, up to ${maxR.toFixed(1)} mm/h)`
                     )}</span>`);
             }
             if (missingRainSegs.length) {
               routeAlerts.push(`<span class="gpx-chip warn">⚠️ ${tr(
                       "Neerslagvoorspelling onvolledig voor deel van de route",
                       "Precipitation forecast incomplete for part of the route"
                     )}</span>`);
             }
             const segTemps = wb.quarters.map(q => q.tempC).filter(t => t !== null);
             if (segTemps.length >= 2) {
               const tStart = segTemps[0], tEnd = segTemps[segTemps.length - 1];
               if (tStart - tEnd >= 3.0) {
                 routeAlerts.push(`<span class="gpx-chip warn">🌡️ ${tr(
                 `Koelt onderweg af: ${Math.round(tStart)}°C → ${Math.round(tEnd)}°C — neem extra laagje mee`,
                 `Cools down en route: ${Math.round(tStart)}°C → ${Math.round(tEnd)}°C — bring an extra layer`
                       )}</span>`);
               } else if (tEnd - tStart >= 4.0) {
                 routeAlerts.push(`<span class="gpx-chip ok">☀️ ${tr(
                 `Warmt onderweg op: ${Math.round(tStart)}°C → ${Math.round(tEnd)}°C`,
                 `Warms up en route: ${Math.round(tStart)}°C → ${Math.round(tEnd)}°C`
                       )}</span>`);
               }
             }
             return routeAlerts.length ? `<div class="gpx-chips">${routeAlerts.join("")}</div>` : "";
           })()}
           <div class="gpx-chips">
           ${gearTips.map(t => `<span class="gpx-chip">${t}</span>`).join("")}
           </div>
           </div>

           ${(() => {
             const mp = getGpxMidpoint(gpxData);
             if (!mp) return "";
             return `<div class="gpx-section">
               <div class="gpx-section-title">☕ ${tr(`Koffie & water rond halverwege (~km ${Math.round(mp.km)})`, `Coffee & water near midpoint (~km ${Math.round(mp.km)})`)}</div>
               <div id="gpxPoisBox">${renderGpxPoisInnerHtml(gpxData)}</div>
             </div>`;
           })()}

           ${days.length ? `
               <div class="gpx-section">
                 <div class="gpx-section-title">📅 ${tr("Komende dagen voor deze route", "Upcoming days for this route")}</div>
                 <div style="overflow-x:auto;">
                   <table class="gpx-table">
                     <thead>
                       <tr>
                         <th>${tr("Dag", "Day")}</th>
                         <th>${tr("Weer", "Weather")}</th>
                         <th>${tr("Regen", "Rain")}</th>
                         <th>${tr("Wind", "Wind")}</th>
                         <th>${tr("Modder", "Mud")}</th>
                         <th>${tr("Score", "Score")}</th>
                         <th style="text-align:center;">${tr("Advies", "Verdict")}</th>
                       </tr>
                     </thead>
                     <tbody>
                       ${days.map(d => {
                         const sc = getGpxDayScore(d);
                         const { dayLbl } = formatTimeLabel(`${d.date}T12:00`);
                         const isBest = sc !== null && sc === bestDayScore;
                         const thumb = sc === null ? "⚠️" : sc >= 75 ? "👍" : "👎";
                         const thumbTitle = sc === null
                           ? tr("Geen passend daglicht-ritvenster voor deze route", "No suitable daylight ride window for this route")
                           : sc >= 75
                             ? tr("Goed tot uitstekend (≥ 75/100)", "Good to excellent (≥ 75/100)")
                             : tr("Minder ideaal (< 75/100)", "Less ideal (< 75/100)");
                         return `<tr style="${isBest ? "background:rgba(74,222,128,0.08);" : ""}">
             <td><strong>${escapeHtml(dayLbl)}</strong>${isBest ? " ⭐" : ""}</td>
             <td>${escapeHtml(d.weather?.icon || "")} ${(typeof d.temp_min_c === "number" && Number.isFinite(d.temp_min_c) && typeof d.temp_max_c === "number" && Number.isFinite(d.temp_max_c)) ? `${d.temp_min_c.toFixed(0)}–${d.temp_max_c.toFixed(0)}°C` : "—"}</td>
             <td>${formatRainMm(d.precip_sum_mm, d.precip_complete !== false)}</td>
             <td>${d.wind_bft ?? 0} Bft ${trCompass(d.depart_compass || "")}</td>
             <td>${d.mud_score ?? 0}</td>
             <td><strong style="color:${sc !== null ? scoreColor(sc) : "var(--text-muted)"};">${sc !== null ? `${sc}/100` : "—"}</strong></td>
             <td style="text-align:center;font-size:1.05rem;" title="${escapeHtml(thumbTitle)}">${thumb}</td>
             </tr>`;
                       }).join("")}
                     </tbody>
                   </table>
                 </div>
               </div>` : ""}
           </div>
           `;

           bindGpxModalEvents();
           requestAnimationFrame(() => renderGpxMap(gpxData, wb, { fromDeg: avgWindDeg, comp: avgWindComp, spd: avgWindSpd, bft: avgBft }));
           ensureGpxSurface(gpxData);
           ensureGpxMudProfile(gpxData, startSlot.time, estHours);
         }

         let gpxAutoLocNote = null;

         async function syncLocationToGpxStart(gpx, mySeq) {
           const sp = gpx?.rawPts?.[0];
           const curLoc = appData?.locations?.[selectedLoc];
           if (!sp || !curLoc || !Number.isFinite(sp.lat) || !Number.isFinite(sp.lon) || !Number.isFinite(curLoc.lat) || !Number.isFinite(curLoc.lon)) return;
           const distKm = gpxHaversine(sp.lat, sp.lon, curLoc.lat, curLoc.lon) / 1000;
           if (distKm <= 15) return;
           const prevName = curLoc.name || selectedLoc;
           gpxAutoLocNote = tr(
           `📍 Startpunt van GPX ligt ${Math.round(distKm)} km van ${prevName} — weer bijwerken naar startpunt...`,
           `📍 GPX start is ${Math.round(distKm)} km from ${prevName} — updating weather to start point...`
           );
           renderGpxModal();
           const lat = Number(sp.lat.toFixed(4));
           const lon = Number(sp.lon.toFixed(4));
           let name = `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
           let sub = "";
           if (gpxHaversine(lat, lon, 50.934, 4.372) <= 4000) {
             name = "Grimbergen";
             sub = "BE";
           } else {
             try {
               const r = await fetch(`/api/reverse?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`, { credentials: "same-origin", cache: "no-store" });
               if (mySeq !== gpxLoadSeq) return;
               if (r.ok) {
                 const rev = await r.json();
                 if (mySeq !== gpxLoadSeq) return;
                 if (rev && rev.name) name = rev.name;
                 if (rev && rev.country_code) sub = rev.country_code;
               }
             } catch (_) {}
           }
           if (mySeq !== gpxLoadSeq) return;
           setActiveCustomLocation({ lat, lon, name, sub, sessionOnly: true });
           const loadedOk = await loadData({ force: true });
           if (mySeq !== gpxLoadSeq) return;
           if (!loadedOk) {
             gpxAutoLocNote = tr(
               `⚠️ Kon weer voor startpunt GPX (${name}) niet laden; vorige locatie (${prevName}) blijft actief.`,
               `⚠️ Could not load weather for GPX start (${name}); keeping previous location (${prevName}).`
             );
             renderGpxModal();
             return;
           }
           gpxSlotIdx = selectedSlotIdx || 0;
           gpxStartTime = appData?.locations?.[selectedLoc]?.slots?.[gpxSlotIdx]?.time || null;
           gpxAutoLocNote = tr(
               `📍 Locatie automatisch aangepast naar startpunt GPX: ${name} (${Math.round(distKm)} km van ${prevName}).`,
               `📍 Location automatically switched to GPX start: ${name} (${Math.round(distKm)} km from ${prevName}).`
           );
           renderGpxModal();
         }

         const MAX_GPX_BYTES = 15 * 1024 * 1024;
         let activeGpxReader = null;
         function handleGpxFile(file) {
           if (!file) return;
           const mySeq = ++gpxLoadSeq;
           activeGpxReader?.abort();
           activeGpxReader = null;
           resetGpxSurface();
           gpxLoadingRemote = false;
           gpxError = null;
           gpxAutoLocNote = null;
           if (typeof file.size === "number" && file.size > MAX_GPX_BYTES) {
             gpxData = null;
             gpxError = tr("GPX-bestand is te groot (maximaal 15 MB).", "GPX file is too large (maximum 15 MB).");
             renderGpxModal();
             return;
           }
           const reader = new FileReader();
           activeGpxReader = reader;
           reader.onload = async () => {
             if (mySeq !== gpxLoadSeq) return;
             try {
               const parsed = await parseGpxText(String(reader.result || ""), file.name, mySeq);
               if (mySeq !== gpxLoadSeq) return;
               activeGpxReader = null;
               gpxData = parsed;
               gpxBike = gpxData.detectedBikeFromGpx || "gravel";
               gpxBikeUserChosen = false;
               gpxAutoRoadNote = false;
               resetGpxSurface();
               gpxPoisState = { key: null, loading: false, pois: null, error: false };
               gpxSelectedPoi = null;
               gpxResetMapView();
               gpxSlotIdx = selectedSlotIdx || 0;
           gpxStartTime = appData?.locations?.[selectedLoc]?.slots?.[gpxSlotIdx]?.time || null;
               renderGpxModal();
               syncLocationToGpxStart(gpxData, mySeq);
             } catch (err) {
               if (mySeq !== gpxLoadSeq) return;
               activeGpxReader = null;
               gpxData = null;
               gpxError = err?.message || tr("Kon GPX-bestand niet lezen.", "Could not read GPX file.");
               renderGpxModal();
             }
           };
           reader.onerror = () => {
             if (mySeq !== gpxLoadSeq) return;
             activeGpxReader = null;
             gpxError = tr("Fout bij het lezen van het bestand.", "Error reading file.");
             renderGpxModal();
           };
           reader.readAsText(file);
         }

         function bindGpxModalEvents() {
           const bodyEl = document.getElementById("gpxModalBody");
           if (!bodyEl) return;
           const loc = appData?.locations?.[selectedLoc] || appData?.locations?.[appData?.default_location];
           const fileInput = document.getElementById("gpxFileInput");
           bodyEl.querySelectorAll("[data-gbike]").forEach(btn => {
             btn.addEventListener("click", () => {
               gpxBike = btn.dataset.gbike;
               gpxBikeUserChosen = true;
               gpxAutoRoadNote = false;
               renderGpxModal();
             });
           });
           const consent = IS_PRIVATE_HOST && document.getElementById("gpxSurfaceConsent");
           if (consent) consent.addEventListener("change", () => {
             gpxSurfaceEnabled = consent.checked;
             safeSetStorage("ridecheck_gpx_surface_enabled", gpxSurfaceEnabled ? "1" : "0");
             if (!gpxSurfaceEnabled) {
               resetGpxSurface();
               if (!gpxBikeUserChosen) {
                 gpxBike = gpxData?.detectedBikeFromGpx || "gravel";
                 gpxAutoRoadNote = false;
               }
             }
             renderGpxModal();
           });
           const revBtn = document.getElementById("gpxReverseBtn");
           if (revBtn) revBtn.addEventListener("click", () => reverseGpxRoute());
           bindGpxPoisEvents();
           bodyEl.querySelectorAll("[data-gpx-dep-idx]").forEach(btn => {
             btn.addEventListener("click", () => {
               const idx = Number(btn.dataset.gpxDepIdx);
               if (Number.isFinite(idx) && idx >= 0) {
                 gpxSlotIdx = idx;
                 gpxStartTime = loc?.slots?.[idx]?.time ?? null;
                 renderGpxModal();
               }
             });
           });
           bodyEl.querySelectorAll("[data-gpx-segstep]").forEach(btn => {
             btn.addEventListener("click", () => {
               const step = Number(btn.dataset.gpxSegstep);
               if ([5, 10, 20].includes(step) && step !== gpxSegStepKm) {
                 gpxSegStepKm = step;
                 renderGpxModal();
               }
             });
           });
           const dz = document.getElementById("gpxDropzone");
           if (dz && fileInput) {
             dz.addEventListener("click", () => { fileInput.value = ""; fileInput.click(); });
             dz.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.value = ""; fileInput.click(); } });
             dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
             dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
             dz.addEventListener("drop", (e) => {
               e.preventDefault();
               dz.classList.remove("dragover");
               const f = e.dataTransfer?.files?.[0];
               if (f) handleGpxFile(f);
             });
           }
           const changeBtn = document.getElementById("gpxChangeBtn");
           if (changeBtn && fileInput) {
             changeBtn.addEventListener("click", () => { fileInput.value = ""; fileInput.click(); });
           }
           const slotSel = document.getElementById("gpxSlotSelect");
           if (slotSel) {
             slotSel.addEventListener("change", () => {
               gpxSlotIdx = Number(slotSel.value);
               gpxStartTime = loc?.slots?.[gpxSlotIdx]?.time ?? null;
               renderGpxModal();
             });
           }
           const mapToggle = document.getElementById("gpxMapStyleBtn");
           if (mapToggle) {
             mapToggle.addEventListener("click", () => {
               gpxMapStyle = gpxMapStyle === "dark" ? "osm" : "dark";
               renderGpxModal();
             });
           }

           // Interactieve koppeling: Hoogteprofiel & Windanalyse-rijen <-> OpenStreetMap-kaart
           const elevSvg = document.getElementById("gpxElevSvg");
           const elevCross = document.getElementById("gpxElevCrosshair");
           const elevDot = document.getElementById("gpxElevDot");
           const elevReadout = document.getElementById("gpxElevReadout");
           const showGpxHoverAtFrac = (frac) => {
             if (!gpxData || !Array.isArray(gpxData.profile) || gpxData.profile.length < 2) return;
             const f = Math.max(0, Math.min(1, frac));
             const prof = gpxData.profile;
             const totKm = gpxData.totalDistKm > 0 ? gpxData.totalDistKm : 1;
             const targetKm = f * totKm;
             let pIdx = 0;
             let bestDist = Infinity;
             for (let k = 0; k < prof.length; k++) {
               const d = Math.abs((Number.isFinite(prof[k].km) ? prof[k].km : (k / (prof.length - 1)) * totKm) - targetKm);
               if (d < bestDist) { bestDist = d; pIdx = k; }
             }
             const pt = prof[pIdx];
             const ptSeg = pt.segIdx ?? 0;
             const prevCand = prof[Math.max(0, pIdx - 1)];
             const nextCand = prof[Math.min(prof.length - 1, pIdx + 1)];
             const prevPt = (prevCand.segIdx ?? 0) === ptSeg ? prevCand : pt;
             const nextPt = (nextCand.segIdx ?? 0) === ptSeg ? nextCand : pt;
             const dKm = nextPt.km - prevPt.km;
             const grad = dKm > 0.001 ? ((nextPt.ele - prevPt.ele) / (dKm * 1000)) * 100 : 0;

             if (elevSvg && elevCross && elevDot) {
               const padX = Number(elevSvg.dataset.padx), plotW = Number(elevSvg.dataset.plotw);
               const padTop = Number(elevSvg.dataset.padtop), baseY = Number(elevSvg.dataset.basey);
               const minE = Number(elevSvg.dataset.mine), spanE = Number(elevSvg.dataset.spane) || 1;
               const ptFrac = Number.isFinite(pt.km) ? Math.max(0, Math.min(1, pt.km / totKm)) : (pIdx / (prof.length - 1));
               const px = padX + ptFrac * plotW;
               const py = padTop + (1 - (pt.ele - minE) / spanE) * (baseY - padTop);
               elevCross.setAttribute("x1", px.toFixed(1));
               elevCross.setAttribute("x2", px.toFixed(1));
               elevCross.style.display = "";
               elevDot.setAttribute("cx", px.toFixed(1));
               elevDot.setAttribute("cy", py.toFixed(1));
               elevDot.style.display = "";
             }

             const mapDot = document.getElementById("gpxHoverMapDot");
             if (mapDot && gpxMapView.lastProj && Number.isFinite(pt.lat) && Number.isFinite(pt.lon)) {
               const { zoom, originX, originY } = gpxMapView.lastProj;
               const mp = gpxProject(pt.lat, pt.lon, zoom);
               mapDot.setAttribute("transform", `translate(${(mp.x - originX).toFixed(1)},${(mp.y - originY).toFixed(1)})`);
               mapDot.style.display = "";
             }

             if (elevReadout) {
               const wbCur = gpxLastWb;
               let extra = "";
               if (wbCur && Array.isArray(wbCur.quarters) && wbCur.quarters.length) {
                 const distM = pt.km * 1000;
                 const q = wbCur.quarters.find(seg => distM <= seg.endM + 1e-3) || wbCur.quarters[wbCur.quarters.length - 1];
                 const wStr = q.windComp ? `${trCompass(q.windComp)} ${q.windBft ?? 0} Bft` : "";
                 const tStr = q.tempC !== null && q.tempC !== undefined ? `${Math.round(q.tempC)}°C` : "";
                 const rStr = typeof q.rainMmH === "number" && Number.isFinite(q.rainMmH) ? (q.rainMmH >= 0.1 ? `🌧️ ${q.rainMmH.toFixed(1)} mm/u` : "") : tr("🌧️ onbekend", "🌧️ unknown");
                 extra = [wStr, tStr, rStr].filter(Boolean).join(" · ");
               }
               const gradStr = `${grad >= 0 ? "+" : ""}${grad.toFixed(1)}%`;
               elevReadout.innerHTML = `<strong style="color:#facc15;">km ${pt.km.toFixed(1)}</strong> · ${Math.round(pt.ele)} m (${gradStr})${extra ? ` · ${extra}` : ""}`;
             }
           };
           const clearGpxHover = () => {
             if (elevCross) elevCross.style.display = "none";
             if (elevDot) elevDot.style.display = "none";
             const mapDot = document.getElementById("gpxHoverMapDot");
             if (mapDot) mapDot.style.display = "none";
             if (elevReadout && elevReadout.dataset.default) elevReadout.textContent = elevReadout.dataset.default;
           };
           if (elevSvg) {
             const onElevMove = (e) => {
               const rect = elevSvg.getBoundingClientRect();
               if (!rect.width) return;
               const w = Number(elevSvg.dataset.w) || 640;
               const padX = Number(elevSvg.dataset.padx) || 12;
               const plotW = Number(elevSvg.dataset.plotw) || (w - 24);
               const svgX = ((e.clientX - rect.left) / rect.width) * w;
               showGpxHoverAtFrac((svgX - padX) / plotW);
             };
             elevSvg.addEventListener("pointermove", onElevMove);
             elevSvg.addEventListener("pointerdown", onElevMove);
             elevSvg.addEventListener("pointerleave", clearGpxHover);
           }
           bodyEl.querySelectorAll("tr[data-gpx-seg-idx]").forEach(trEl => {
             trEl.addEventListener("mouseenter", () => {
               const qi = Number(trEl.dataset.gpxSegIdx);
               const q = gpxLastWb?.quarters?.[qi];
               if (q && gpxData?.totalDistM > 0) showGpxHoverAtFrac(((q.startM + q.endM) * 0.5) / gpxData.totalDistM);
             });
             trEl.addEventListener("mouseleave", clearGpxHover);
           });
         }

         let gpxPrevFocus = null;
         function openGpxModal() {
           const modal = document.getElementById("gpxModal");
           if (!modal) return;
           if (!modal.classList.contains("open")) {
             gpxPrevFocus = document.activeElement && typeof document.activeElement.focus === "function" ? document.activeElement : null;
           }
           modal.classList.add("open");
           const closeBtn = document.getElementById("gpxModalClose");
           if (closeBtn && typeof closeBtn.focus === "function") {
             closeBtn.focus({ preventScroll: true });
           }
           if (!appData) {
             const bodyEl = document.getElementById("gpxModalBody");
             if (bodyEl) bodyEl.innerHTML = `<p class="modal-note">⏳ ${tr("Weergegevens laden...", "Loading weather data...")}</p>`;
             pendingGpxAction = () => renderGpxModal();
             return;
           }
           renderGpxModal();
         }
         function flushPendingSwReload() {
           if (!pendingSwReload) return;
           if (
             document.getElementById("gpxModal")?.classList.contains("open") ||
             document.getElementById("locationModal")?.classList.contains("open") ||
             document.getElementById("plannerModal")?.classList.contains("open")
           ) {
             return;
           }
           pendingSwReload = false;
           window.location.reload();
         }
         function closeGpxModal() {
           if (activeGpxReader) {
             ++gpxLoadSeq;
             activeGpxReader.abort();
             activeGpxReader = null;
           }
           document.getElementById("gpxModal")?.classList.remove("open");
           if (gpxPrevFocus && gpxPrevFocus.isConnected && typeof gpxPrevFocus.focus === "function") {
             gpxPrevFocus.focus({ preventScroll: true });
           }
           gpxPrevFocus = null;
           flushPendingSwReload();
         }
         document.getElementById("gpxCheckBtn")?.addEventListener("click", openGpxModal);
         document.getElementById("gpxModalClose")?.addEventListener("click", closeGpxModal);
         document.getElementById("gpxModal")?.addEventListener("click", (e) => {
           if (e.target.id === "gpxModal") closeGpxModal();
         });
         document.getElementById("gpxFileInput")?.addEventListener("change", (e) => {
           const f = e.target.files?.[0];
           if (f) handleGpxFile(f);
         });

         async function openGpxById(gpxId, bikeType, routeName) {
           // De publieke PWA analyseert alleen bestanden die de gebruiker zelf kiest of sleept.
           if (!IS_PRIVATE_HOST) return;
           const cleanId = String(gpxId || "").trim();
           if (!/^\d{1,20}$/.test(cleanId)) return;
           if (!appData) {
             const modal = document.getElementById("gpxModal");
             const bodyEl = document.getElementById("gpxModalBody");
             if (modal && bodyEl) {
               bodyEl.innerHTML = `<p class="modal-note">⏳ ${tr("GPX-route laden...", "Loading GPX route...")}</p>`;
               modal.classList.add("open");
             }
             pendingGpxAction = () => openGpxById(cleanId, bikeType, routeName);
             return;
           }
           const mySeq = ++gpxLoadSeq;
           gpxLoadingRemote = true;

           const bike = String(bikeType || "").trim().toLowerCase();
           if (bike === "gravel" || bike === "mtb" || bike === "road") {
             gpxBike = bike;
           }
           const cleanName = String(routeName || "").trim();

           const modal = document.getElementById("gpxModal");
           const bodyEl = document.getElementById("gpxModalBody");
           if (modal && bodyEl) {
             bodyEl.innerHTML = `<p class="modal-note">⏳ ${tr("GPX-route laden...", "Loading GPX route...")}</p>`;
             modal.classList.add("open");
           }
           try {
             const resp = await fetch(`/api/gpx?id=${encodeURIComponent(cleanId)}`, { cache: "no-store" });
             if (mySeq !== gpxLoadSeq) return;
             if (!resp.ok) {
               throw new Error(tr(`Kon GPX niet ophalen (HTTP ${resp.status}).`, `Could not fetch GPX (HTTP ${resp.status}).`));
             }
             const xmlText = await resp.text();
             if (mySeq !== gpxLoadSeq) return;
             const parsed = await parseGpxText(xmlText, `${cleanId}.gpx`, mySeq);
             if (mySeq !== gpxLoadSeq) return;
             gpxData = parsed;
           gpxBikeUserChosen = false;
           gpxAutoRoadNote = false;
           gpxAutoLocNote = null;
           gpxSurfaceState = { key: null, loading: false, data: null, error: false };
          gpxPoisState = { key: null, loading: false, pois: null, error: false };
           gpxResetMapView();
           if (cleanName) gpxData.routeName = cleanName;
           gpxSlotIdx = selectedSlotIdx || 0;
           gpxStartTime = appData?.locations?.[selectedLoc]?.slots?.[gpxSlotIdx]?.time || null;
           gpxError = null;
           gpxLoadingRemote = false;
           renderGpxModal();
           syncLocationToGpxStart(gpxData, mySeq);
     } catch (err) {
       if (mySeq !== gpxLoadSeq) return;
       gpxLoadingRemote = false;
       gpxData = null;
       gpxError = err?.message || tr("Kon GPX-route niet laden.", "Could not load GPX route.");
       renderGpxModal();
     }
     }

     document.getElementById("app")?.addEventListener("click", (e) => {
       const link = e.target.closest(".gpx-suggest-link");
       if (!link) return;
       e.preventDefault();
       openGpxById(link.dataset.gpxId, link.dataset.gpxBike, link.dataset.gpxName);
     });

     let gpxParamHandled = false;
     async function checkPendingGpxParam() {
       if (gpxParamHandled || !appData) return;
       const params = new URLSearchParams(window.location.search);
       const gpxId = (params.get("gpx_id") || "").trim();
       if (!/^\d{1,20}$/.test(gpxId)) return;
       gpxParamHandled = true;
       await openGpxById(gpxId, params.get("bike"), params.get("name"));
     }

     // --- Private-only: Persoonlijke weergrenzen (#3) ---
     const PREFS_KEY = "ridecheck_weather_prefs_v1";
     const PREFS_PRESETS = {
       fair: { maxRainMm: 0, allowDrizzle: false, minFeelsC: 10, maxBft: 3, maxMud: 30, daylightOnly: true },
       allround: { maxRainMm: 0.5, allowDrizzle: true, minFeelsC: 5, maxBft: 4, maxMud: 50, daylightOnly: true },
       hardcore: { maxRainMm: null, allowDrizzle: true, minFeelsC: null, maxBft: null, maxMud: null, daylightOnly: false },
     };
     function loadWeatherPrefs() {
       try {
         const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
         if (raw && typeof raw === "object") return { ...PREFS_PRESETS.allround, ...raw };
       } catch {}
       return { ...PREFS_PRESETS.allround };
     }
     function saveWeatherPrefs(p) {
       try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch {}
     }
     // Toetst een ritvenster (`ctx`) aan de persoonlijke weergrenzen van de gebruiker (regen, motregen, gevoelstemp, wind, modder, daglicht).
     function evaluateWeatherPrefs(ctx) {
       const p = loadWeatherPrefs();
       const reasons = [];
       const missing = [];
       // Rond neerslag eerst af op 1 decimaal zodat bv. `0.02 mm` geen valse melding "regen 0.0 mm (max 0 mm)" veroorzaakt.
       const rainRounded = typeof ctx.rainMm === "number" && Number.isFinite(ctx.rainMm) ? Math.round(ctx.rainMm * 10) / 10 : null;
       if (p.maxRainMm !== null && rainRounded === null) {
         missing.push("regen");
       } else if (p.maxRainMm !== null && rainRounded !== null && rainRounded > p.maxRainMm) {
         reasons.push(tr(`regen ${rainRounded.toFixed(1)} mm (max ${p.maxRainMm} mm)`, `rain ${rainRounded.toFixed(1)} mm (max ${p.maxRainMm} mm)`));
       } else if (p.allowDrizzle === false && (ctx.hasDrizzle === true || (rainRounded !== null && rainRounded > 0 && rainRounded < 0.5))) {
         // Motregen-waarschuwing als de gebruiker `allowDrizzle` heeft uitgeschakeld.
         const mmTxt = rainRounded !== null && rainRounded > 0 ? ` (${rainRounded.toFixed(1)} mm)` : "";
         reasons.push(tr(`motregen mogelijk${mmTxt}`, `possible drizzle${mmTxt}`));
       }
       // Controleer minimale gevoelstemperatuur, maximale windkracht (Bft), maximale modderindex en daglichteis.
       if (p.minFeelsC !== null) {
         if (typeof ctx.feelsC !== "number" || !Number.isFinite(ctx.feelsC)) missing.push("gevoelstemp");
         else if (ctx.feelsC < p.minFeelsC) reasons.push(tr(`gevoelstemp ${ctx.feelsC.toFixed(0)}°C (min ${p.minFeelsC}°C)`, `feels-like ${ctx.feelsC.toFixed(0)}°C (min ${p.minFeelsC}°C)`));
       }
       if (p.maxBft !== null) {
         if (typeof ctx.bft !== "number" || !Number.isFinite(ctx.bft)) missing.push("wind");
         else if (ctx.bft > p.maxBft) reasons.push(tr(`wind ${ctx.bft} Bft (max ${p.maxBft} Bft)`, `wind ${ctx.bft} Bft (max ${p.maxBft} Bft)`));
       }
       if (p.maxMud !== null) {
         if (typeof ctx.mudScore !== "number" || !Number.isFinite(ctx.mudScore)) missing.push("modder");
         else if (ctx.mudScore > p.maxMud) reasons.push(tr(`modder ${Math.round(ctx.mudScore)} (max ${p.maxMud})`, `mud ${Math.round(ctx.mudScore)} (max ${p.maxMud})`));
       }
       if (p.daylightOnly) {
         if (typeof ctx.daylightOk !== "boolean") missing.push("daglicht");
         else if (ctx.daylightOk === false) reasons.push(tr("buiten daglicht", "outside daylight"));
       }
       if (reasons.length === 0 && missing.length > 0) {
         return { ok: false, insufficient: true, reasons: [], missing };
       }
       return { ok: reasons.length === 0, insufficient: false, reasons, missing };
     }
     function renderPrefsModal() {
       const body = document.getElementById("prefsModalBody");
       if (!body) return;
       const p = loadWeatherPrefs();
       const selOpt = (val, cur, lbl) => `<option value="${val === null ? "" : val}"${cur === val ? " selected" : ""}>${lbl}</option>`;
       body.innerHTML = `
         <div style="display:flex;flex-wrap:wrap;gap:0.4rem;margin-bottom:0.85rem;">
           <button type="button" class="ghost-ctrl" data-prefs-preset="fair">☀️ ${tr("Mooi-weerfietser", "Fair-weather")}</button>
           <button type="button" class="ghost-ctrl" data-prefs-preset="allround">🚴 ${tr("Allround", "All-round")}</button>
           <button type="button" class="ghost-ctrl" data-prefs-preset="hardcore">🌧️ ${tr("Doorrijder", "All-weather")}</button>
         </div>
         <div style="display:grid;gap:0.65rem;font-size:0.88rem;">
           <label style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
             <span>${tr("Max. regen tijdens rit", "Max rain during ride")}</span>
             <select id="prefMaxRain" class="ghost-ctrl">
               ${selOpt(0, p.maxRainMm, tr("0 mm (droog)", "0 mm (dry)"))}
               ${selOpt(0.5, p.maxRainMm, "0.5 mm")}
               ${selOpt(1, p.maxRainMm, "1 mm")}
               ${selOpt(1.5, p.maxRainMm, "1.5 mm")}
               ${selOpt(2, p.maxRainMm, "2 mm")}
               ${selOpt(2.5, p.maxRainMm, "2.5 mm")}
               ${selOpt(3, p.maxRainMm, "3 mm")}
               ${selOpt(null, p.maxRainMm, tr("Geen limiet", "No limit"))}
             </select>
           </label>
           <label style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
             <span>${tr("Motregen toegestaan", "Allow drizzle")}</span>
             <input id="prefAllowDrizzle" type="checkbox"${p.allowDrizzle !== false ? " checked" : ""} />
           </label>
           <label style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
             <span>${tr("Min. gevoelstemperatuur", "Min feels-like temp")}</span>
             <select id="prefMinFeels" class="ghost-ctrl">
               ${selOpt(-5, p.minFeelsC, "-5°C")}
               ${selOpt(0, p.minFeelsC, "0°C")}
               ${selOpt(5, p.minFeelsC, "5°C")}
               ${selOpt(10, p.minFeelsC, "10°C")}
               ${selOpt(15, p.minFeelsC, "15°C")}
               ${selOpt(null, p.minFeelsC, tr("Geen limiet", "No limit"))}
             </select>
           </label>
           <label style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
             <span>${tr("Max. wind", "Max wind")}</span>
             <select id="prefMaxBft" class="ghost-ctrl">
               ${selOpt(2, p.maxBft, "2 Bft")}
               ${selOpt(3, p.maxBft, "3 Bft")}
               ${selOpt(4, p.maxBft, "4 Bft")}
               ${selOpt(5, p.maxBft, "5 Bft")}
               ${selOpt(null, p.maxBft, tr("Geen limiet", "No limit"))}
             </select>
           </label>
           <label style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
             <span>${tr("Max. modderscore (offroad)", "Max mud score (offroad)")}</span>
             <select id="prefMaxMud" class="ghost-ctrl">
               ${selOpt(10, p.maxMud, "10")}
               ${selOpt(20, p.maxMud, "20")}
               ${selOpt(30, p.maxMud, "30")}
               ${selOpt(40, p.maxMud, "40")}
               ${selOpt(50, p.maxMud, "50")}
               ${selOpt(60, p.maxMud, "60")}
               ${selOpt(70, p.maxMud, "70")}
               ${selOpt(80, p.maxMud, "80")}
               ${selOpt(null, p.maxMud, tr("Geen limiet", "No limit"))}
             </select>
           </label>
           <label style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
             <span>${tr("Alleen bij daglicht", "Daylight only")}</span>
             <input id="prefDaylight" type="checkbox"${p.daylightOnly ? " checked" : ""} />
           </label>
         </div>
         <div style="margin-top:0.85rem;font-size:0.78rem;color:var(--text-muted);">
           ${tr("De objectieve score blijft onveranderd. Veiligheidswaarschuwingen (ijzel, onweer, storm) blijven altijd zichtbaar.", "The objective score stays unchanged. Safety warnings (ice, storms, thunder) always remain visible.")}
         </div>
         <div style="display:flex;justify-content:flex-end;gap:0.5rem;margin-top:0.85rem;">
           <button id="prefsSaveBtn" type="button" class="ghost-ctrl" style="font-weight:700;">${tr("Opslaan", "Save")}</button>
         </div>`;
       body.querySelectorAll("[data-prefs-preset]").forEach((btn) => {
         btn.addEventListener("click", () => {
           const preset = PREFS_PRESETS[btn.dataset.prefsPreset];
           if (preset) { saveWeatherPrefs(preset); renderPrefsModal(); }
         });
       });
       document.getElementById("prefsSaveBtn")?.addEventListener("click", () => {
         const numOrNull = (id) => {
           const v = document.getElementById(id)?.value ?? "";
           return v === "" ? null : Number(v);
         };
         saveWeatherPrefs({
           maxRainMm: numOrNull("prefMaxRain"),
           allowDrizzle: !!document.getElementById("prefAllowDrizzle")?.checked,
           minFeelsC: numOrNull("prefMinFeels"),
           maxBft: numOrNull("prefMaxBft"),
           maxMud: numOrNull("prefMaxMud"),
           daylightOnly: !!document.getElementById("prefDaylight")?.checked,
         });
         document.getElementById("prefsModal")?.classList.remove("open");
         if (typeof render === "function" && appData) render();
         if (typeof renderGpxModal === "function" && document.getElementById("gpxModal")?.classList.contains("open")) {
           renderGpxModal();
         }
       });
     }
     document.getElementById("prefsBtn")?.addEventListener("click", () => {
       renderPrefsModal();
       document.getElementById("prefsModal")?.classList.add("open");
     });
     document.getElementById("prefsModalClose")?.addEventListener("click", () => {
       document.getElementById("prefsModal")?.classList.remove("open");
     });
     document.getElementById("prefsModal")?.addEventListener("click", (e) => {
       if (e.target.id === "prefsModal") document.getElementById("prefsModal")?.classList.remove("open");
     });

     loadLanguageDict(lang).then(() => {
       updateStaticHeader();
       return loadData();
     }).then(() => { checkPendingGpxParam(); });

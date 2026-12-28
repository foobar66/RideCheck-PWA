# Repository Structure & File Overview

🌐 **Nederlands:** [ARCHITECTURE.nl.md](ARCHITECTURE.nl.md) · [README (EN)](../README.md)

This repository (`foobar66/RideCheck-PWA`) is intentionally compact and zero-framework. It is organized into three parts: the **Cloudflare Worker proxy & config**, the **browser-side PWA**, and **documentation, tests & licensing**.

---

## 1. Cloudflare Worker (Backend Proxy & Hosting)

| File | Purpose |
| --- | --- |
| [`src/index.ts`](../src/index.ts) | Cloudflare Worker entrypoint. Serves static PWA assets from `public/` and exposes lightweight, method-restricted (`POST` on `/api/surface` with JSON body; `GET` on all other endpoints), origin/Sec-Fetch-Site-checked, rate-limited proxy endpoints (`/api/buienradar`, `/api/kmi-obs`, `/api/metar` for Benelux/border airport METAR present-weather with 10-min cache per ICAO, `/api/reverse`, `/api/surface` with 250-point polyline6 & per-surface km breakdown, `/api/pois` for Overpass midpoint cafes/bakeries/drinking water with 7-day cache) plus `/api/health`, with Cloudflare Edge Caching (`caches.default`). |
| [`wrangler.jsonc`](../wrangler.jsonc) | Cloudflare Workers configuration: Worker name (`ridecheck-pwa`), static assets directory (`./public`), custom domain route, `workers_dev: false`, rate-limiter bindings (`API_LIMITER`, `SURFACE_LIMITER`, `UPSTREAM_LIMITER`), `NOMINATIM_GATE` SQLite Durable Object, observability (logs with `redact_query_string: true` & traces), preview env, and feature flags (`ENABLE_BUIENRADAR`, `ENABLE_NOMINATIM`). |
| [`package.json`](../package.json) | Project metadata (MIT license, repository/homepage links), `test` script (`node --test tests/*.test.mjs`), and `wrangler` devDependency with `dev` / `deploy` scripts for Cloudflare Git Builds. |

---

## 2. PWA Frontend (Runs in the User's Browser)

| File | Purpose |
| --- | --- |
| [`public/index.html`](../public/index.html) | Semantic HTML shell and CSS styles (dark & light mode) with **zero inline `<script>` blocks** for strict CSP compliance. |
| [`public/theme.js`](../public/theme.js) | Tiny render-blocking bootstrap script loaded in `<head>` that applies the saved light/dark theme before first paint (prevents flash of wrong theme without inline JS). |
| [`public/js/score-penalties.js`](../public/js/score-penalties.js) | Pure, zero-dependency score penalty helpers shared by Offroad and Onroad scoring (`computeRideRainPenalty`, `computeRideWindPenalty`, `computeRideGustPenalty`, `computeCommonRidePenalties`). |
| [`public/js/score-caps.js`](../public/js/score-caps.js) | Pure, zero-dependency WMO severe-weather classifiers and Offroad/Onroad score cap helpers (`isThunderstorm`, `isFreezingPrecipitation`, `getSevereWeatherFlags`, `getSevereWeatherCap`, `getOffroadScoreCap`, `getRoadSurfaceCap`, `getRideRainCap`, `getDayRainCap`). |
| [`public/js/conversions.js`](../public/js/conversions.js) | Shared ES module (`type="module"` + `globalThis`) providing unit conversions shared by `engine.js` and the frontend (`kmhToBft`). |
| [`public/js/ride-window.js`](../public/js/ride-window.js) | Shared ES module (`type="module"` + `globalThis`) providing pure, zero-dependency timezone- and DST-aware time-window helpers shared by `engine.js` and the frontend: UTC instant resolution, chronological disambiguation, candidate stepping, contiguous window checks, current-slot matching, and elapsed ride end-times (`parseSlotTimeParts`, `resolveSlotUtcInstants`, `stepHourlyUtcCandidates`, `isNextHourlySlot`, `resolveStartUtcCandidates`, `resolveHourlyTimesUtc`, `hasContiguousWindow`, `findMatchingNowSlot`, `utcMsToLocalParts`, `computeRideEndTime`, `getRideEndTime`). |
| [`public/js/ride-rain.js`](../public/js/ride-rain.js) | Shared ES module (`type="module"` + `globalThis`, imports from `ride-window.js`) providing pure ride-precipitation and model-uncertainty helpers shared by `engine.js` and the frontend: trailing-hour rain slots, half-up dryness thresholds, precipitation formatting, drizzle hints, Plan B dry prefix, shared dry-daylight-hour core & adapters, and window model-uncertainty calculation (`getRideRainSlots`, `roundRainMm`, `isWetRainMm`, `formatRainMm`, `getRideRainSummary`, `computeDryPrefixHours`, `hasRideDrizzleHint`, `countDryDaylightHoursCore`, `countDryDaylightHours`, `countDryDaylightHoursFromArrays`, `countWetModels`, `computeUncertaintyPenaltyFromWetModels`, `computeWindowUncertaintyPenalty`). |
| [`public/js/weather-extremes.js`](../public/js/weather-extremes.js) | Pure, zero-dependency helper computing temperature, wind, and wind-gust extremes across ride slots without UI fallbacks (`getRideWeatherExtremes`). |
| [`public/js/asphalt.js`](../public/js/asphalt.js) | Pure, zero-dependency asphalt drying capacity, 7-level road-surface classification, and numeric asphalt metrics (`computeAsphaltDrying`, `classifyAsphalt`, `computeAsphaltMetrics`). |
| [`public/js/gpx-geometry.js`](../public/js/gpx-geometry.js) | Pure, zero-dependency GPX geodesic and Web Mercator projection helpers (`gpxHaversine`, `gpxBearing`, `gpxLatToMercY`, `gpxMercYToLat`, `gpxProject`, `gpxUnproject`). |
| [`public/js/solar.js`](../public/js/solar.js) | Pure, zero-dependency astronomical solar position and civil twilight calculators (`dayOfYearFromStr`, `solarDeclinationRad`, `validLatitude`, `computeCivilTwilight`, `computeSolarPosition`). |
| [`public/js/gpx-wind.js`](../public/js/gpx-wind.js) | Pure GPX wind- and segment-breakdown calculator with explicit `stepKm`, `routeHourly`, `degToCompass`, and `kmhToBft` injection (`computeGpxWindBreakdownPure`, preserving `totalsOnly`, `windBins`, and `exactSegs` boundary precision). |
| [`public/js/gpx-route.js`](../public/js/gpx-route.js) | Pure GPX route analysis helpers (depends on `gpx-geometry.js`): distance/speed/elevation metrics with typed `GPX_TOO_LONG` limit error, loop/furthest detection, elevation profile with gap splitting, two-pointer climb detection, map downsampling/bbox, and directional wind-bins (`computeGpxSegmentsAndMetrics`, `computeGpxLoopAndFurthest`, `computeGpxElevationProfile`, `detectGpxClimbs`, `computeGpxMapPointsAndBbox`, `computeGpxWindBins`, `computeGpxRouteCore`). |
| [`public/js/gpx-surface.js`](../public/js/gpx-surface.js) | Pure, zero-dependency polyline6 encoder and `/api/surface` segment sampling enforcing the 250-point total budget and 12-segment limit (`encodePolyline6`, `computeGpxSurfaceSampling`). |
| [`public/js/gpx-mud.js`](../public/js/gpx-mud.js) | Pure Flemish Brabant municipal soil dataset (`VB_SOIL_MUNIS`) and GPX soil/mud helpers (depends on `gpx-geometry.js`, injects `engine.js`'s `computeMudAtIndex` via callback): `findNearestGpxSoilMunicipality`, `computeGpxSoilCoverage`, `buildGpxMudAnchors`, `computeGpxMudProfile`. |
| [`public/js/gpx-departures.js`](../public/js/gpx-departures.js) | Pure GPX departure ranking across the 7-day horizon (depends on `ride-window.js`, `ride-rain.js`, `weather-extremes.js`, `score-caps.js`; injects time/score/wind callbacks): daylight/DST filtering, wind bias, severe-weather caps, `+10` dry bonus, top-3 spaced selection, and per-day best map (`rankAndPickGpxDepartures`, `computeBestGpxDepartures`). |
| [`public/js/gpx-elevation.js`](../public/js/gpx-elevation.js) | DOM-free GPX elevation-profile SVG renderer (`buildGpxElevSvgPure`): climb/wind coloring, hover crosshair/dot markers, and readout placeholder. |
| [`public/js/gpx-surface-view.js`](../public/js/gpx-surface-view.js) | DOM-free GPX surface & mud HTML renderers (`renderGpxOffroadKpi`, `renderGpxSurfaceChips`, `renderGpxSurfaceBreakdown`, `renderGpxMudRiskSummary`, `renderGpxMudProfile`). |
| [`public/js/gpx-pois-view.js`](../public/js/gpx-pois-view.js) | DOM-free GPX midpoint coffee & drinking-water POI section renderer (`renderGpxPois`). |
| [`public/js/gpx-map-view.js`](../public/js/gpx-map-view.js) | DOM-free GPX OpenStreetMap tile grid, SVG track/segment overlays, wind arrows, wind badge, POI pins, and tooltip HTML builders (`buildGpxMapHtml`, `buildGpxPoiTooltipHtml`, and pure helpers; depends on `gpx-geometry.js`). |
| [`public/js/info-modals-view.js`](../public/js/info-modals-view.js) | DOM-free HTML renderers for the four info modals (`renderBeaufortModalHtml`, `renderRainModelsModalHtml`, `renderScoreInfoSummaryModalHtml`, `renderTyrePressureModalHtml`). |
| [`public/js/prefs-modal-view.js`](../public/js/prefs-modal-view.js) | DOM-free HTML renderer for the Personal Weather Limits modal (`renderPrefsModalHtml` with local `selOpt` helper). |
| [`public/js/planner-view.js`](../public/js/planner-view.js) | DOM-free HTML renderers for the Smart Ride Planner (`renderPlannerControlsHtml`, `renderPlannerEmptyHtml`, `renderPlannerResultsHtml`). |
| [`public/js/gpx-modal-view.js`](../public/js/gpx-modal-view.js) | DOM-free HTML renderers and composition for the full GPX Route Check modal (`renderGpxEmptyHtml`, `renderGpxPrivacyNoticeHtml`, `renderGpxPrivacyDetailsHtml`, `renderGpxUploadHtml`, `renderGpxToolbarHtml`, `renderGpxSlotOptionsHtml`, `renderGpxControlsHtml`, `renderGpxRouteKpisHtml`, `renderGpxDepartureAdviceHtml`, `renderGpxDeparturesHtml`, `renderGpxWindSegmentRowsHtml`, `renderGpxWindDistributionHtml`, `renderGpxWindAnalysisHtml`, `renderGpxRouteAlertsHtml`, `renderGpxGearTipsHtml`, `renderGpxTimingGearHtml`, `renderGpxMapSectionHtml`, `renderGpxElevationSectionHtml`, `renderGpxSurfaceConsentHtml`, `renderGpxSurfaceAdviceHtml`, `renderGpxPoisSectionHtml`, `renderGpxUpcomingDaysHtml`, `renderGpxModalHtml`). |
| [`public/js/dashboard-view.js`](../public/js/dashboard-view.js) | DOM-free HTML/SVG renderers and composition for the main dashboard (`renderDashboardEmptyHtml`, `renderDashboardHeaderMetaHtml`, `renderDashboardStatusHtml`, `renderDashboardBriefingHtml`, `renderDashboardBestBannerHtml`, `renderDashboardCheckPillsHtml`, `renderDashboardDurationHtml`, `renderDashboardSlotHtml`, `renderDashboardTimelineHtml`, `renderDashboardRideControlsHtml`, `renderDashboardAirQualityHtml`, `renderDashboardRainHtml`, `renderDashboardMudTrendHtml`, `renderDashboardWeatherHtml`, `renderDashboardScoresHtml`, `renderDashboardRouteSuggestionsHtml`, `renderDashboardWindHtml`, `renderDashboardGearHtml`, `renderDashboardDayCardHtml`, `renderDashboardWeeklyOverviewHtml`, `renderDashboardHtml`). |
| [`public/app.js`](../public/app.js) | Application coordination, state management, DOM event handling, localized copy/explanations, and network/cache orchestration: wires the 14 calculation modules and 9 view modules, manages `localStorage` state, i18n loading (EN/NL built-in + FR/DE/ES), location search/GPS, modal open/close & focus restoration, GPX file reading/drag-and-drop/map pan & zoom, and Service Worker update handling. |
| [`public/engine.js`](../public/engine.js) | Client-side weather & scoring engine. Fetches Open-Meteo multi-model forecasts (European 4-model ensemble in Europe; NOAA GFS/HRRR + ICON Global + ECMWF + GEM outside Europe), 7-day precipitation history, `0–9 cm` multi-layer soil moisture, air quality & pollen, 15-minute/Buienradar nowcasts, KMI/RMI ground observations, airport METAR present-weather observations, and geocoding directly from the user's browser; computes consensus, mud index, wind/tailwind advice, and 1–8h offroad/onroad ride scores in the location's local timezone. |
| [`public/i18n/*.json`](../public/i18n/) | JSON translation dictionaries for French (`fr.json`), German (`de.json`), and Spanish (`es.json`); English and Dutch are built into `public/app.js`. |
| [`public/sw.js`](../public/sw.js) | Version-consistent Service Worker using an atomic, SHA-256-verified cache-first release snapshot for HTML, JS modules, translations, manifest, and icons, while keeping `/api/*` network-only. |
| [`scripts/bump-version.mjs`](../scripts/bump-version.mjs) | Version & integrity sync script (invoked by the pre-commit hook) that bumps `CACHE_NAME` / `APP_VERSION` / `index.html`, regenerates SHA-256 `ASSET_HASHES` for all static assets in `STATIC_ASSETS`, and keeps the parent private `sw.js` `CACHE_NAME`, `APP_VERSION`, and `ASSET_HASHES` in sync with a unique cache name. |
| [`public/_headers`](../public/_headers) | Cloudflare Workers Static Assets security headers (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy`). |
| [`public/.well-known/security.txt`](../public/.well-known/security.txt) | RFC 9116 security disclosure contact file. |
| [`public/manifest.json`](../public/manifest.json) | Web App Manifest (app name, theme colors, icons, `standalone` display mode) enabling installation on Android, iOS, and desktop. |
| [`public/icon-192.png`](../public/icon-192.png), [`public/icon-512.png`](../public/icon-512.png) | App icons used for PWA installation and home screen shortcuts. |

---

## 3. Documentation, Tests & Licensing

| File | Purpose |
| --- | --- |
| [`README.md`](../README.md) / [`README.nl.md`](../README.nl.md) | Main project overview, live app link, screenshots, user guide, security summary, deployment instructions, and third-party data attributions / legal notices (English & Dutch). |
| [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) / [`docs/ARCHITECTURE.nl.md`](ARCHITECTURE.nl.md) | This repository structure and file reference page. |
| [`docs/SCORING.md`](SCORING.md) / [`docs/SCORING.nl.md`](SCORING.nl.md) | Detailed breakdown of the Mud Index, Offroad/Onroad scoring formulas, multi-model consensus, and wind/tailwind logic. |
| [`tests/*.test.mjs`](../tests/), [`tests/_helpers.mjs`](../tests/_helpers.mjs) | Automated Node.js test suite (`npm test`): mud parity, Onroad/Offroad scoring parity, timezone & DST regressions, KMI & METAR calibration, GPX route reversal, atomic Service Worker upgrade & offline tests, i18n coverage, runtime/DOM integration regressions, and frontend/CSP/UI invariants, plus shared test helpers. |
| [`SECURITY.md`](../SECURITY.md), [`.github/`](../.github/) | Vulnerability reporting policy, weekly Dependabot config, and OpenSSF Scorecard workflow. |
| [`docs/screenshots/`](screenshots/) | The Dutch README uses the screenshots with the `-nl` suffix. The English README uses the other screenshots. |
| [`LICENSE`](../LICENSE) | Open-source MIT License text. |
| [`.gitignore`](../.gitignore) | Excludes `node_modules/`, `.wrangler/`, and `dist/` from Git. |

---

## 4. Modular Frontend (`/js/`), Service Worker Cache & Update Architecture

### Script Load Order
To stay zero-build and zero-framework while keeping `public/app.js` focused on coordination and eliminating helper duplication with `public/engine.js`, 23 modular scripts (14 pure calculation modules + 9 DOM-free presentation modules) live flat under `public/js/` (matching the private Nginx regex `^/js/[a-z0-9-]+\.js$`). The three shared ES modules (`conversions.js`, `ride-window.js`, `ride-rain.js`) are imported directly by `public/engine.js` and loaded in `index.html` via `<script type="module">`, while the remaining bottom-of-body scripts use `<script defer>` so all 24 scripts execute in strict document order before `DOMContentLoaded`:

1. `/theme.js` (synchronous in `<head>`, prevents theme flash)
2. `/js/score-penalties.js` (`defer`, pure penalty calculators)
3. `/js/score-caps.js` (`defer`, pure WMO classifiers & score caps)
4. `/js/conversions.js` (`type="module"`, shared Beaufort conversion imported by `engine.js`)
5. `/js/ride-window.js` (`type="module"`, shared timezone/DST window continuity, UTC resolution & ride end-times imported by `engine.js`)
6. `/js/ride-rain.js` (`type="module"`, shared ride-rain, dryness-threshold, drizzle, dry-hours & window model-uncertainty helpers; imports `/js/ride-window.js` and is imported by `engine.js`)
7. `/js/weather-extremes.js` (pure temperature, wind & gust extremes)
8. `/js/asphalt.js` (pure drying capacity, road-surface classification & numeric asphalt metrics)
9. `/js/gpx-geometry.js` (pure geodesic distance/bearing & Web Mercator projection)
10. `/js/solar.js` (pure solar position & civil twilight calculations)
11. `/js/gpx-wind.js` (pure GPX wind- and segment-breakdown calculations)
12. `/js/gpx-route.js` (pure GPX route metrics, elevation profile, climbs, bbox & wind-bins; depends on `/js/gpx-geometry.js`)
13. `/js/gpx-surface.js` (pure polyline6 encoding & 250-point `/api/surface` sampling)
14. `/js/gpx-mud.js` (pure municipal soil coverage, mud anchors & route mud profile; depends on `/js/gpx-geometry.js`)
15. `/js/gpx-departures.js` (pure 7-day GPX departure candidate evaluation & ranking; depends on `/js/ride-window.js`, `/js/ride-rain.js`, `/js/weather-extremes.js`, `/js/score-caps.js`)
16. `/js/gpx-elevation.js` (DOM-free GPX elevation SVG renderer)
17. `/js/gpx-surface-view.js` (DOM-free GPX surface & mud HTML renderers; depends on `/js/gpx-mud.js` via callback)
18. `/js/gpx-pois-view.js` (DOM-free GPX midpoint POI HTML renderer)
19. `/js/gpx-map-view.js` (DOM-free GPX map tiles, SVG route, wind arrows & POI tooltip renderers; depends on `/js/gpx-geometry.js`)
20. `/js/info-modals-view.js` (DOM-free Beaufort, rain-models, score-info & tyre-pressure modal HTML renderers)
21. `/js/prefs-modal-view.js` (DOM-free personal weather limits modal HTML renderer)
22. `/js/planner-view.js` (DOM-free Smart Ride Planner HTML renderers)
23. `/js/gpx-modal-view.js` (DOM-free GPX Route Check modal HTML renderers & composition)
24. `/js/dashboard-view.js` (DOM-free main dashboard HTML/SVG renderers & composition)
25. `/app.js` (`defer`, application coordination, state, DOM events, localized explanations & network calls; dynamically imports `/engine.js?v=100` as an ES module)

### Separation of Calculations, Presentation, and Coordination
Frontend code is organized into three layers with explicit dependency injection (`tr`, `escapeHtml`, `scoreColor`, etc.) and zero circular dependencies:

```text
1. Pure Calculations (14 modules in public/js/; conversions, ride-window & ride-rain shared as ES modules with engine.js)
   score-penalties, score-caps, conversions, ride-window, ride-rain, weather-extremes, asphalt,
   gpx-geometry, solar, gpx-wind, gpx-route, gpx-surface, gpx-mud, gpx-departures
                            ↓
2. DOM-Free Presentation (9 modules in public/js/)
   gpx-elevation, gpx-surface-view, gpx-pois-view, gpx-map-view,
   info-modals-view, prefs-modal-view, planner-view, gpx-modal-view, dashboard-view
                            ↓
3. Application Coordination (public/app.js)
   state & localStorage · DOM assignment & event listeners · focus & scroll management ·
   fetch/caching orchestration · dynamic import of public/engine.js?v=100
```

In the self-hosted private installation (`foobar66/RideCheck`), `index.html`, `theme.js`, `app.js`, `engine.js`, and the entire `js/` directory are symlinked directly to `cloudflare-pwa/public/`, while Nginx enforces `^/js/[a-z0-9-]+\.js$` and injects `data-mode="private"`. Both Service Workers (`public/sw.js` and private `sw.js`) cache and SHA-256-verify the exact same 33 static assets.

### Phase 10 Baseline vs. Final Measurement (GUI Refactoring Complete)
Historical baseline measured at the end of Phase 9 (`v305` / `ridecheck-v418`) compared against the completed Phase 10 end state (`v321` / `ridecheck-v434`):

| Metric | Phase 10 Baseline (`v305`) | Phase 10 Final (`v321`) | Delta |
| --- | ---: | ---: | ---: |
| PWA / Private SW version | `v305` / `ridecheck-v418` | `v321` / `ridecheck-v434` | +16 releases |
| `public/app.js` | 7,489 lines | 5,896 lines | −1,593 (−21.3%) |
| `public/index.html` | 2,138 lines | 2,147 lines | +9 (`<script>` tags) |
| Pure calculation modules (`public/js/`) | 13 files (1,593 lines) | 13 files (1,593 lines) | unchanged |
| DOM-free view modules (`public/js/`) | 0 files (0 lines) | 9 files (2,233 lines) | +9 (+2,233 lines) |
| Total modules under `public/js/` | 13 files (1,593 lines) | 22 files (3,826 lines) | +9 (+2,233 lines) |
| SHA-256 hashed static assets (both SWs) | 23 | 32 | +9 |
| Automated tests (public Node + private SW + Guile) | 834 (568 + 8 + 258) | 863 (597 + 8 + 258) | +29 |
| Changes to `public/engine.js` and `src/` | — | 0 lines | unchanged |

### Timezone & DST Architecture
Forecast slots carry local wall-clock ISO timestamps (`YYYY-MM-DDTHH:MM`), while real riding time, observations, and daylight depend on exact elapsed UTC instants:

- **Per-location IANA timezone**: Every location carries its IANA timezone (`loc.timezone` / `nowParts.timeZone`; `Europe/Brussels` default in the private Guile backend), used consistently across window checks, end-time calculations, radar aggregation, and dashboard rollover.
- **UTC disambiguation of repeated fall-back hours**: Ambiguous winter-time hours (e.g., two `02:00` slots on the last Sunday of October) are resolved chronologically via `resolveHourlyTimesUtc()` and `resolveStartUtcCandidates()` (including lookahead after data gaps). Multi-model consensus, air quality, KMI ground observations, METAR observations/counters, radar aggregation, and dashboard `Now`-slot / hour-rollover tracking all use UTC keys so the first and second `02:00` hours stay distinct.
- **Missing-hour & non-existent spring-forward detection**: `resolveSlotUtcInstants()` returns `[]` for non-existent spring-forward hours, and `stepHourlyUtcCandidates()` / `hasContiguousWindow()` require exact 3,600,000 ms UTC steps between consecutive hourly slots so data gaps are never silently bridged.
- **Real elapsed ride duration vs. local clock time**: `getRideEndTime()` / `computeRideEndTime()` adds the real elapsed duration (`startUtc + Math.round(durationHours * 3600000)`) before converting back to local wall-clock time. Exact unrounded `endUtc` determines `crossesDst` and `crossesMidnight`, while minute-rounded `displayEndUtc` drives `endDateStr`, `endHm`, and `endMin`; daylight checks guard against both `crossesMidnight` and `endDateStr !== startDateStr`.
- **Separate precipitation tail slots**: Because Open-Meteo hourly precipitation at timestamp `t` represents the preceding hour `[t−1, t)`, a ride over `[startIdx..startIdx+hours)` reads precipitation from `[startIdx+1..startIdx+hours]` via UTC-checked `getRideRainSlots()` and `countDryDaylightHours()`.
- **Cross-runtime parity**: The same UTC resolution, candidate-stepping, end-time, daylight, and dry-hours semantics are maintained across the browser frontend (`public/js/ride-window.js`, `public/js/ride-rain.js`), client engine (`public/engine.js`), and private Guile backend (`ride_check.scm`). Note that JavaScript operates at millisecond resolution whereas Guile uses rounded integer seconds, which can only differ on synthetic sub-second fractional durations right at a DST or midnight boundary (not on standard hourly backend windows).

### Atomic Release Cache & Update Procedure
Because HTML and multiple JavaScript files must always match the exact same release, both the public (`public/sw.js`) and private Service Workers follow an **atomic cache-first app-shell** model:

1. **Two-phase atomic `install`**:
   - *Phase 1 (fetch & verify)*: Fetches the offline HTML shell (`/?offline=1` with `X-RideCheck-Shell: offline` on Cloudflare; `/` and `/index.html` on private Nginx) and every path in `STATIC_ASSETS` with `cache: "reload"` and an install timeout (`INSTALL_TIMEOUT_MS`). Verifies HTTP `200`, cacheability (rejecting `429`, `5xx`, redirects, `private`/`no-store`), the `<small class="brand-version">vNNN</small>` release marker in the HTML shell (including `/` and `/index.html` in the private `STATIC_ASSETS`), and mandatory SHA-256 digests (`crypto.subtle`) of every non-HTML static asset against `ASSET_HASHES`. On any failure or unavailable `crypto.subtle`, remaining fetches are aborted and the install rejects before creating the new cache.
   - *Phase 2 (atomic write)*: Writes all validated entries into the new `CACHE_NAME` via `Promise.allSettled`. If any write fails (e.g. storage quota), the SW waits for all pending writes to settle and then deletes the partial `CACHE_NAME`, leaving the active previous release untouched.
2. **Immutable release cache & verified cache-miss fallback (`fetch`)**:
   - Navigations (`/`, `/index.html`, or deep paths) and all `STATIC_ASSETS` (JS modules, `/i18n/*.json`, manifest, icons) are served **cache-first** from `CACHE_NAME` and are never overwritten by loose network responses during normal browsing.
   - On an unexpected cache miss (e.g. browser cache eviction), the SW fetches from the network without writing back into `CACHE_NAME` and enforces the same release checks (HTML version label for navigations; mandatory SHA-256 hash for static assets), returning HTTP `503` on any mismatch so mixed-release HTML and JS cannot be served.
   - Dynamic traffic is unaffected: `/api/*` remains network-only (legacy `GET /api/surface?poly=...` is still translated to `POST /api/surface` without caching), and on the private PWA `/data/ridecheck.json` remains network-first with schema validation and offline fallback (`x-ridecheck-sw-fallback: 1`).
3. **Safe multi-tab & modal-aware activation**:
   - `install` does **not** force `skipWaiting()`, and `activate` does **not** force `clients.claim()`. Multiple open tabs therefore continue running safely on their own release until all tabs close.
   - When only **one** window is open and no interactive modal (`gpxModal`, `locationModal`, `plannerModal`) is active, `app.js` sends `{ type: "APPLY_UPDATE" }` to the waiting worker (and retries on `visibilitychange`/`focus` once other tabs close); the SW verifies `clients.matchAll({ type: "window", includeUncontrolled: true }).length === 1` before calling `skipWaiting()`. Open GPX analyses are protected by deferring both `APPLY_UPDATE` and `controllerchange` reloads until the modal closes (with a 60-second Safari/WebKit reload-loop guard).
4. **Cloudflare JavaScript Detections & CSP nonce note**:
   - First/uncached visits hit `serveShell()` in `src/index.ts`, receiving a fresh per-request CSP nonce and allowing Cloudflare JavaScript Detections to run.
   - Repeat SW-controlled navigations are served locally from the nonce-free precached offline shell (`script-src 'self';`, fetched via `/?offline=1` as `text/plain` so Cloudflare never injects a per-request inline script into the cached copy). All `/api/*` requests continue to pass live through Cloudflare WAF, origin checks, and rate limiters.

### Requirements for Adding Future `/js/*.js` Modules
1. Name the file `public/js/<kebab-case>.js` (lowercase ASCII letters, digits, and hyphens only — required by the private Nginx regex `^/js/[a-z0-9-]+\.js$`). Keep dependencies explicit and acyclic.
2. Add `<script src="/js/<name>.js"></script>` in `public/index.html` in dependency order before `/app.js`.
3. Add `"/js/<name>.js"` to `STATIC_ASSETS` in both `public/sw.js` and the private `sw.js`.
4. Run `node scripts/bump-version.mjs` (or commit via the pre-commit hook) so `CACHE_NAME`, `APP_VERSION`, and `ASSET_HASHES` in `public/sw.js` and the private `sw.js` (including a unique private `CACHE_NAME`) are updated together, and commit the updated private `sw.js` in the parent repository.
5. Load the new script in `tests/_ridecheck-runtime-regression.mjs` before `app.js` (`loadFrontendScripts()` in `tests/_helpers.mjs` discovers it automatically from `index.html`), and extend `tests/service-worker.test.mjs`, `tests/html-security.test.mjs`, and private `test_sw.mjs`.

## Optional Web Application Firewall

The public site uses a custom Cloudflare WAF rule configured separately from [`wrangler.jsonc`](../wrangler.jsonc). Deploying the Worker does not create this rule.

To apply the same checks, scope the rule to your RideCheck hostname and exclude Cloudflare’s `/cdn-cgi/` paths. Allow `GET` and `HEAD` on listed paths and `POST` only on `/api/surface`. Block other requests. The Worker still enforces the method required by each API endpoint.

Include the app’s static files, modular scripts under `/js/`, translations under `/i18n/`, `/.well-known/security.txt` and API routes in the allowed paths. Update the list before deploying new files or routes.

## API abuse protection

The `NOMINATIM_GATE` SQLite Durable Object uses a single named instance for globally serialised Nominatim calls (at least one second between completion and the next request), a persistent crash lease and a bounded ten-minute in-memory result cache. Missing/failed bindings return the uncached coordinate fallback. The first deployment requires the `v1` Durable Object migration. `API_LIMITER` (60/min per IP on `/api/*` except `/api/health`) and `SURFACE_LIMITER` (10/min per IP on `/api/surface` and `/api/pois`) fail closed with HTTP 503 if a required binding is missing. Valhalla and Overpass each have a separate `UPSTREAM_LIMITER` budget (60 upstream calls/minute per IP) that also fails closed when unconfigured. Because Cloudflare Rate Limiting counters are evaluated per datacenter (PoP) rather than globally, these limits are best-effort per PoP rather than a strict worldwide cap. Surface accepts up to 250 polyline6 points (80 legacy points), 12 segments, 300 km per jump and 2,000 km total; total upstream deadlines are 20 s for surface and 18 s for POIs. Upstream bodies are streamed and byte-limited. The public PWA explains data sharing before file selection and starts surface analysis automatically after reading a valid GPX file.

PR previews use independent rate-limit namespace IDs and automatically isolated Durable Object storage. They disable Nominatim via `ENABLE_NOMINATIM=0` so public preview URLs cannot exceed the production-wide provider limit. The preview reverse endpoint returns an uncached coordinate fallback.

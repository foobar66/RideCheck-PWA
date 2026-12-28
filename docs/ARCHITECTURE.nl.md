# Repository-structuur & Bestandsoverzicht

🌐 **English:** [ARCHITECTURE.md](ARCHITECTURE.md) · [README (NL)](../README.nl.md)

Deze repository (`foobar66/RideCheck-PWA`) is bewust compact en zonder frameworks opgebouwd. Ze bestaat uit drie delen: de **Cloudflare Worker-proxy & configuratie**, de **browser-PWA** en **documentatie & licentie**.

---

## 1. Cloudflare Worker (Backend-proxy & Hosting)

| Bestand | Doel |
| --- | --- |
| [`src/index.ts`](../src/index.ts) | Entrypoint van de Cloudflare Worker. Serveert de statische PWA-bestanden uit `public/` en biedt lichte, methodebeperkte (`POST` op `/api/surface` met JSON-body; `GET` op alle overige endpoints), origin-/Sec-Fetch-Site-gecontroleerde en rate-limited proxy-endpoints (`/api/buienradar`, `/api/kmi-obs`, `/api/metar` voor Benelux-/grensluchthaven METAR-weerswaarnemingen met 10 min cache per ICAO, `/api/reverse`, `/api/surface` met 250-punts polyline6 & wegdekverdeling per km, `/api/pois` voor Overpass koffie-/bakkerij- & drinkwaterpunten rond het middelpunt met 7 dagen cache) plus `/api/health`, met Cloudflare Edge Caching (`caches.default`). |
| [`wrangler.jsonc`](../wrangler.jsonc) | Cloudflare Workers-configuratie: Worker-naam (`ridecheck-pwa`), statische assets-map (`./public`), domeinroute, `workers_dev: false`, rate-limiter bindings (`API_LIMITER`, `SURFACE_LIMITER`, `UPSTREAM_LIMITER`), `NOMINATIM_GATE` SQLite Durable Object, observability (logs met `redact_query_string: true` & traces), preview-omgeving en feature flags (`ENABLE_BUIENRADAR`, `ENABLE_NOMINATIM`). |
| [`package.json`](../package.json) | Projectmetadata (MIT-licentie, links), `test`-script (`node --test tests/*.test.mjs`) en `wrangler` devDependency met `dev` / `deploy`-scripts voor Cloudflare Git Builds. |

---

## 2. PWA Frontend (draait in de browser van de gebruiker)

| Bestand | Doel |
| --- | --- |
| [`public/index.html`](../public/index.html) | Semantische HTML-structuur en CSS-styling (donkere en lichte modus) met **nul inline `<script>`-blokken** voor een strikte CSP. |
| [`public/theme.js`](../public/theme.js) | Klein bootstrap-script in `<head>` dat het opgeslagen licht/donker-thema vóór de eerste render toepast (geen flash-of-wrong-theme en geen inline JS). |
| [`public/js/score-penalties.js`](../public/js/score-penalties.js) | Zuivere, zelfstandige scoreaftrek-helpers gedeeld door Offroad en Onroad (`computeRideRainPenalty`, `computeRideWindPenalty`, `computeRideGustPenalty`, `computeCommonRidePenalties`). |
| [`public/js/score-caps.js`](../public/js/score-caps.js) | Zuivere, zelfstandige WMO-ernstcontroles en scoreplafond-helpers voor Offroad en Onroad (`isThunderstorm`, `isFreezingPrecipitation`, `getSevereWeatherFlags`, `getSevereWeatherCap`, `getOffroadScoreCap`, `getRoadSurfaceCap`, `getRideRainCap`, `getDayRainCap`). |
| [`public/js/conversions.js`](../public/js/conversions.js) | Gedeelde ES-module (`type="module"` + `globalThis`) met eenheidsconversies gedeeld tussen `engine.js` en frontend (`kmhToBft`). |
| [`public/js/ride-window.js`](../public/js/ride-window.js) | Gedeelde ES-module (`type="module"` + `globalThis`) met zuivere, zelfstandige tijdzone- en DST-bewuste tijdvenster-helpers gedeeld tussen `engine.js` en frontend: UTC-resolutie, chronologische disambiguatie, kandidaatstappen, aaneengesloten venstercontrole, actueel-slotselectie en riteindtijden (`parseSlotTimeParts`, `resolveSlotUtcInstants`, `stepHourlyUtcCandidates`, `isNextHourlySlot`, `resolveStartUtcCandidates`, `resolveHourlyTimesUtc`, `hasContiguousWindow`, `findMatchingNowSlot`, `utcMsToLocalParts`, `computeRideEndTime`, `getRideEndTime`). |
| [`public/js/ride-rain.js`](../public/js/ride-rain.js) | Gedeelde ES-module (`type="module"` + `globalThis`, importeert uit `ride-window.js`) met zuivere ritneerslag- en modelonzekerheidshelpers gedeeld tussen `engine.js` en frontend: neerslageindslots, half-up droogtedrempels, neerslagweergave, motregensignaal, Plan B-droogvenster, gedeelde droge-daglichturenkern + adapters en venster-modelonzekerheid (`getRideRainSlots`, `roundRainMm`, `isWetRainMm`, `formatRainMm`, `getRideRainSummary`, `computeDryPrefixHours`, `hasRideDrizzleHint`, `countDryDaylightHoursCore`, `countDryDaylightHours`, `countDryDaylightHoursFromArrays`, `countWetModels`, `computeUncertaintyPenaltyFromWetModels`, `computeWindowUncertaintyPenalty`). |
| [`public/js/weather-extremes.js`](../public/js/weather-extremes.js) | Zuivere, zelfstandige helper voor temperatuur-, wind- en windstootextremen over een reeks rituren zonder UI-fallbacks (`getRideWeatherExtremes`). |
| [`public/js/asphalt.js`](../public/js/asphalt.js) | Zuivere, zelfstandige droogcapaciteit, 7-niveaus wegdekclassificatie en numerieke asfaltberekeningen (`computeAsphaltDrying`, `classifyAsphalt`, `computeAsphaltMetrics`). |
| [`public/js/gpx-geometry.js`](../public/js/gpx-geometry.js) | Zuivere, zelfstandige GPX-geodesie en Web Mercator-projectiehelpers (`gpxHaversine`, `gpxBearing`, `gpxLatToMercY`, `gpxMercYToLat`, `gpxProject`, `gpxUnproject`). |
| [`public/js/solar.js`](../public/js/solar.js) | Zuivere, zelfstandige astronomische zonpositie- en burgerlijke schemeringsberekeningen (`dayOfYearFromStr`, `solarDeclinationRad`, `validLatitude`, `computeCivilTwilight`, `computeSolarPosition`). |
| [`public/js/gpx-wind.js`](../public/js/gpx-wind.js) | Zuivere GPX wind- en segmentberekening met expliciete injectie van `stepKm`, `routeHourly`, `degToCompass` en `kmhToBft` (`computeGpxWindBreakdownPure`, met behoud van `totalsOnly`, `windBins` en `exactSegs`-grensprecisie). |
| [`public/js/gpx-route.js`](../public/js/gpx-route.js) | Zuivere GPX-routeanalyse (afhankelijk van `gpx-geometry.js`): afstand/snelheid/hoogtemeters met getypeerde `GPX_TOO_LONG`-fout, lus-/verstepuntdetectie, hoogteprofiel met gatscheiding, twee-pointer klimdetectie, kaart-downsampling/bbox en richtingbehoudende wind-bins (`computeGpxSegmentsAndMetrics`, `computeGpxLoopAndFurthest`, `computeGpxElevationProfile`, `detectGpxClimbs`, `computeGpxMapPointsAndBbox`, `computeGpxWindBins`, `computeGpxRouteCore`). |
| [`public/js/gpx-surface.js`](../public/js/gpx-surface.js) | Zuivere, zelfstandige polyline6-encoder en `/api/surface`-segmentbemonstering met 250-punten totaalbudget en 12-segmentlimiet (`encodePolyline6`, `computeGpxSurfaceSampling`). |
| [`public/js/gpx-mud.js`](../public/js/gpx-mud.js) | Statische Vlaams-Brabantse bodemdataset (`VB_SOIL_MUNIS`) en zuivere GPX bodem-/modderhelpers (afhankelijk van `gpx-geometry.js`, injecteert `computeMudAtIndex` uit `engine.js` via callback): `findNearestGpxSoilMunicipality`, `computeGpxSoilCoverage`, `buildGpxMudAnchors`, `computeGpxMudProfile`. |
| [`public/js/gpx-departures.js`](../public/js/gpx-departures.js) | Zuivere GPX-vertrekadviesrangschikking over de 7-daagse horizon (afhankelijk van `ride-window.js`, `ride-rain.js`, `weather-extremes.js`, `score-caps.js`; injecteert tijd-/score-/windcallbacks): daglicht-/DST-filtering, windbias, noodweerplafonds, `+10` droogtebonus, top-3 met spreiding en dagbeste-kaart (`rankAndPickGpxDepartures`, `computeBestGpxDepartures`). |
| [`public/js/gpx-elevation.js`](../public/js/gpx-elevation.js) | DOM-vrije GPX-hoogteprofiel SVG-weergave (`buildGpxElevSvgPure`): klim-/windkleuring, hover-crosshair/stip en uitleesplaats. |
| [`public/js/gpx-surface-view.js`](../public/js/gpx-surface-view.js) | DOM-vrije GPX-ondergrond- en modder-HTML-weergave (`renderGpxOffroadKpi`, `renderGpxSurfaceChips`, `renderGpxSurfaceBreakdown`, `renderGpxMudRiskSummary`, `renderGpxMudProfile`). |
| [`public/js/gpx-pois-view.js`](../public/js/gpx-pois-view.js) | DOM-vrije GPX-weergave voor koffie- en drinkwaterpunten rond het middelpunt (`renderGpxPois`). |
| [`public/js/gpx-map-view.js`](../public/js/gpx-map-view.js) | DOM-vrije GPX OpenStreetMap-tegels, SVG-route/segmenten, windpijlen, windbadge, POI-pinnen en tooltip-HTML (`buildGpxMapHtml`, `buildGpxPoiTooltipHtml` en zuivere helpers; afhankelijk van `gpx-geometry.js`). |
| [`public/js/info-modals-view.js`](../public/js/info-modals-view.js) | DOM-vrije HTML-weergave voor de vier informatiemodals (`renderBeaufortModalHtml`, `renderRainModelsModalHtml`, `renderScoreInfoSummaryModalHtml`, `renderTyrePressureModalHtml`). |
| [`public/js/prefs-modal-view.js`](../public/js/prefs-modal-view.js) | DOM-vrije HTML-weergave voor de modal Persoonlijke weergrenzen (`renderPrefsModalHtml` met lokale `selOpt`-helper). |
| [`public/js/planner-view.js`](../public/js/planner-view.js) | DOM-vrije HTML-weergave voor de Slimme ritplanner (`renderPlannerControlsHtml`, `renderPlannerEmptyHtml`, `renderPlannerResultsHtml`). |
| [`public/js/gpx-modal-view.js`](../public/js/gpx-modal-view.js) | DOM-vrije HTML-weergave en samenstelling van de volledige GPX Route Check-modal (`renderGpxEmptyHtml`, `renderGpxPrivacyNoticeHtml`, `renderGpxPrivacyDetailsHtml`, `renderGpxUploadHtml`, `renderGpxToolbarHtml`, `renderGpxSlotOptionsHtml`, `renderGpxControlsHtml`, `renderGpxRouteKpisHtml`, `renderGpxDepartureAdviceHtml`, `renderGpxDeparturesHtml`, `renderGpxWindSegmentRowsHtml`, `renderGpxWindDistributionHtml`, `renderGpxWindAnalysisHtml`, `renderGpxRouteAlertsHtml`, `renderGpxGearTipsHtml`, `renderGpxTimingGearHtml`, `renderGpxMapSectionHtml`, `renderGpxElevationSectionHtml`, `renderGpxSurfaceConsentHtml`, `renderGpxSurfaceAdviceHtml`, `renderGpxPoisSectionHtml`, `renderGpxUpcomingDaysHtml`, `renderGpxModalHtml`). |
| [`public/js/dashboard-view.js`](../public/js/dashboard-view.js) | DOM-vrije HTML/SVG-weergave en samenstelling van het hoofddashboard (`renderDashboardEmptyHtml`, `renderDashboardHeaderMetaHtml`, `renderDashboardStatusHtml`, `renderDashboardBriefingHtml`, `renderDashboardBestBannerHtml`, `renderDashboardCheckPillsHtml`, `renderDashboardDurationHtml`, `renderDashboardSlotHtml`, `renderDashboardTimelineHtml`, `renderDashboardRideControlsHtml`, `renderDashboardAirQualityHtml`, `renderDashboardRainHtml`, `renderDashboardMudTrendHtml`, `renderDashboardWeatherHtml`, `renderDashboardScoresHtml`, `renderDashboardRouteSuggestionsHtml`, `renderDashboardWindHtml`, `renderDashboardGearHtml`, `renderDashboardDayCardHtml`, `renderDashboardWeeklyOverviewHtml`, `renderDashboardHtml`). |
| [`public/app.js`](../public/app.js) | Applicatiecoördinatie, statusbeheer, DOM-events, gelokaliseerde uitlegteksten en netwerk-/cache-orkestratie: koppelt de 14 rekenmodules en 9 weergavemodules, beheert `localStorage`, i18n (NL/EN ingebouwd + FR/DE/ES), locatiezoeker/GPS, openen/sluiten/focusherstel van modals, GPX-bestandsinvoer/drag-and-drop/kaartinteractie en Service Worker-updates. |
| [`public/engine.js`](../public/engine.js) | Client-side weer- & scoring-engine. Haalt Open-Meteo multi-model voorspellingen (Europees 4-model-ensemble in Europa; NOAA GFS/HRRR + ICON Global + ECMWF + GEM buiten Europa), 7-daagse neerslaghistoriek, `0–9 cm` bodemvocht, luchtkwaliteit & pollen, 15-min/Buienradar nowcasts, KMI-grondmetingen, luchthaven-METAR weerswaarnemingen en geocoding op; berekent consensus, modder-index, wind-/rugwindadvies en 1–8u offroad/onroad-scores in de lokale tijdzone. |
| [`public/i18n/*.json`](../public/i18n/) | JSON-vertaalbestanden voor Frans (`fr.json`), Duits (`de.json`) en Spaans (`es.json`); Nederlands en Engels zitten rechtstreeks in `public/app.js`. |
| [`public/sw.js`](../public/sw.js) | Versieconsistente Service Worker met een atomische, via SHA-256 geverifieerde cache-first release-snapshot voor HTML, JS-modules, vertalingen, manifest en iconen, terwijl `/api/*` uitsluitend via het netwerk gaat. |
| [`scripts/bump-version.mjs`](../scripts/bump-version.mjs) | Versie- en integriteitsscript (aangeroepen door de pre-commit hook) dat `CACHE_NAME`, `APP_VERSION` en `index.html` bijwerkt, de SHA-256 `ASSET_HASHES` voor alle statische bestanden in `STATIC_ASSETS` herrekent en ook de bovenliggende private `sw.js` (`CACHE_NAME`, `APP_VERSION` en `ASSET_HASHES`) met een unieke cachenaam synchroon houdt. |
| [`public/_headers`](../public/_headers) | Security headers voor Cloudflare Workers Static Assets (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy`). |
| [`public/.well-known/security.txt`](../public/.well-known/security.txt) | RFC 9116-contactbestand voor het melden van kwetsbaarheden. |
| [`public/manifest.json`](../public/manifest.json) | Web App Manifest (app-naam, themakleuren, iconen, `standalone`-weergave) voor installatie op Android, iOS en desktop. |
| [`public/icon-192.png`](../public/icon-192.png), [`public/icon-512.png`](../public/icon-512.png) | App-iconen voor PWA-installatie en snelkoppelingen op het startscherm. |

---

## 3. Documentatie, Tests & Licentie

| Bestand | Doel |
| --- | --- |
| [`README.md`](../README.md) / [`README.nl.md`](../README.nl.md) | Hoofdoverzicht, live app-link, screenshots, gebruikershandleiding, beveiligingsoverzicht, deploy-instructies en bronvermeldingen (Engels en Nederlands). |
| [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) / [`docs/ARCHITECTURE.nl.md`](ARCHITECTURE.nl.md) | Dit overzicht van de repository-structuur en bestanden. |
| [`docs/SCORING.md`](SCORING.md) / [`docs/SCORING.nl.md`](SCORING.nl.md) | Gedetailleerde uitleg van de Modder-Index, Offroad/Onroad-formules, multi-model consensus en wind-/rugwindlogica. |
| [`tests/*.test.mjs`](../tests/), [`tests/_helpers.mjs`](../tests/_helpers.mjs) | Geautomatiseerde Node.js test suite (`npm test`): modder-pariteit, Onroad/Offroad-scoringspariteit, tijdzone- & DST-regressies, KMI- & METAR-kalibratie, GPX-omkering, atomische Service Worker-upgrade- & offlinetests, i18n-validatie, runtime-/DOM-integratietests en UI/CSP-checks, plus gedeelde test-helpers. |
| [`SECURITY.md`](../SECURITY.md), [`.github/`](../.github/) | Beveiligingsbeleid (vulnerability reporting), wekelijkse Dependabot-configuratie en OpenSSF Scorecard-workflow. |
| [`docs/screenshots/`](screenshots/) | De Nederlandse README gebruikt de afbeeldingen met het achtervoegsel `-nl`. De Engelse README gebruikt de overige afbeeldingen. |
| [`LICENSE`](../LICENSE) | Open-source MIT-licentietekst. |
| [`.gitignore`](../.gitignore) | Sluit `node_modules/`, `.wrangler/` en `dist/` uit van Git. |

---

## 4. Modulaire Frontend (`/js/`), Service Worker-cache & Updatearchitectuur

### Laadvolgorde van scripts
Om zonder bundler of framework een heldere modulaire structuur te behouden en duplicatie met `public/engine.js` te vermijden, staan 23 modules (14 zuivere rekenmodules + 9 DOM-vrije weergavemodules) vlak onder `public/js/` (passend op de private Nginx-regex `^/js/[a-z0-9-]+\.js$`). De drie gedeelde ES-modules (`conversions.js`, `ride-window.js`, `ride-rain.js`) worden rechtstreeks door `public/engine.js` geïmporteerd en in `index.html` geladen via `<script type="module">`, terwijl de overige scripts onderaan de body `<script defer>` gebruiken zodat alle 24 scripts in strikte documentvolgorde vóór `DOMContentLoaded` uitvoeren:

1. `/theme.js` (synchroon in `<head>`, voorkomt flits van het verkeerde thema)
2. `/js/score-penalties.js` (`defer`, zuivere scoreaftrek-helpers)
3. `/js/score-caps.js` (`defer`, zuivere WMO-ernstcontroles en scoreplafonds)
4. `/js/conversions.js` (`type="module"`, gedeelde Beaufort-conversie geïmporteerd door `engine.js`)
5. `/js/ride-window.js` (`type="module"`, gedeelde tijdzone-/DST-venstercontinuïteit, UTC-resolutie en riteindtijden geïmporteerd door `engine.js`)
6. `/js/ride-rain.js` (`type="module"`, gedeelde ritneerslag-, droogtedrempel-, motregen-, droge-uren- en venster-modelonzekerheidshelpers; importeert `/js/ride-window.js` en wordt geïmporteerd door `engine.js`)
7. `/js/weather-extremes.js` (zuivere temperatuur-, wind- en windstootextremen)
8. `/js/asphalt.js` (zuivere droogcapaciteit, wegdekclassificatie en numerieke asfaltberekeningen)
9. `/js/gpx-geometry.js` (zuivere geodesische afstand/koers en Web Mercator-projectie)
10. `/js/solar.js` (zuivere zonpositie- en schemeringsberekeningen)
11. `/js/gpx-wind.js` (zuivere GPX wind- en segmentberekeningen)
12. `/js/gpx-route.js` (zuivere GPX-routemetrieken, hoogteprofiel, klimmen, bbox en wind-bins; afhankelijk van `/js/gpx-geometry.js`)
13. `/js/gpx-surface.js` (zuivere polyline6-encoding en 250-punts `/api/surface`-bemonstering)
14. `/js/gpx-mud.js` (zuivere gemeentelijke bodemdekking, modderankers en route-modderprofiel; afhankelijk van `/js/gpx-geometry.js`)
15. `/js/gpx-departures.js` (zuivere 7-daagse GPX-vertrekadvies- en rangschikkingslogica; afhankelijk van `/js/ride-window.js`, `/js/ride-rain.js`, `/js/weather-extremes.js`, `/js/score-caps.js`)
16. `/js/gpx-elevation.js` (DOM-vrije GPX-hoogteprofiel SVG-weergave)
17. `/js/gpx-surface-view.js` (DOM-vrije GPX-ondergrond- en modder-HTML-weergave; gebruikt `/js/gpx-mud.js` via callback)
18. `/js/gpx-pois-view.js` (DOM-vrije GPX koffie- en drinkwaterweergave)
19. `/js/gpx-map-view.js` (DOM-vrije GPX-kaarttegels, SVG-track, windpijlen en POI-tooltips; afhankelijk van `/js/gpx-geometry.js`)
20. `/js/info-modals-view.js` (DOM-vrije HTML-weergave voor Beaufort-, regenmodellen-, score- en bandendrukmodal)
21. `/js/prefs-modal-view.js` (DOM-vrije HTML-weergave voor de voorkeurenmodal)
22. `/js/planner-view.js` (DOM-vrije HTML-weergave voor de Slimme ritplanner)
23. `/js/gpx-modal-view.js` (DOM-vrije HTML-weergave en samenstelling van de GPX-hoofdmodal)
24. `/js/dashboard-view.js` (DOM-vrije HTML/SVG-weergave en samenstelling van het hoofddashboard)
25. `/app.js` (`defer`, applicatiecoördinatie, statusbeheer, DOM-events, gelokaliseerde uitleg & netwerkverkeer; laadt `/engine.js?v=100` dynamisch als ES-module)

### Scheiding tussen berekeningen, presentatie en coördinatie
De frontend is opgebouwd in drie gescheiden lagen met expliciete afhankelijkheidsinjectie (`tr`, `escapeHtml`, `scoreColor`, enz.) en zonder circulaire afhankelijkheden:

```text
1. Zuivere berekeningen (14 modules in public/js/; conversions, ride-window & ride-rain gedeeld als ES-modules met engine.js)
   score-penalties, score-caps, conversions, ride-window, ride-rain, weather-extremes, asphalt,
   gpx-geometry, solar, gpx-wind, gpx-route, gpx-surface, gpx-mud, gpx-departures
                            ↓
2. DOM-vrije presentatie (9 modules in public/js/)
   gpx-elevation, gpx-surface-view, gpx-pois-view, gpx-map-view,
   info-modals-view, prefs-modal-view, planner-view, gpx-modal-view, dashboard-view
                            ↓
3. Applicatiecoördinatie (public/app.js)
   status & localStorage · DOM-toewijzing & eventlisteners · focus & scrollpositie ·
   fetch-/cache-orkestratie · dynamische import van public/engine.js?v=100
```

In de zelfgehoste private installatie (`foobar66/RideCheck`) verwijzen `index.html`, `theme.js`, `app.js`, `engine.js` en de volledige map `js/` via symlinks rechtstreeks naar `cloudflare-pwa/public/`, terwijl Nginx `^/js/[a-z0-9-]+\.js$` afdwingt en `data-mode="private"` injecteert. Beide Service Workers (`public/sw.js` en private `sw.js`) cachen en verifiëren exact dezelfde 33 statische assets met SHA-256.

### Nulmeting versus eindmeting (fase 10 afgerond)
Historische nulmeting aan het einde van fase 9 (`v305` / `ridecheck-v418`) vergeleken met de eindstand na afronding van fase 10 (`v321` / `ridecheck-v434`):

| Kenmerk | Nulmeting (`v305`) | Eindmeting (`v321`) | Verschil |
| --- | ---: | ---: | ---: |
| PWA / Private SW-versie | `v305` / `ridecheck-v418` | `v321` / `ridecheck-v434` | +16 releases |
| `public/app.js` | 7.489 regels | 5.896 regels | −1.593 (−21,3%) |
| `public/index.html` | 2.138 regels | 2.147 regels | +9 (`<script>`-tags) |
| Zuivere rekenmodules (`public/js/`) | 13 bestanden (1.593 regels) | 13 bestanden (1.593 regels) | ongewijzigd |
| DOM-vrije weergavemodules (`public/js/`) | 0 bestanden (0 regels) | 9 bestanden (2.233 regels) | +9 (+2.233 regels) |
| Totaal modules onder `public/js/` | 13 bestanden (1.593 regels) | 22 bestanden (3.826 regels) | +9 (+2.233 regels) |
| Gehashte statische assets (beide SW's) | 23 | 32 | +9 |
| Geautomatiseerde tests (publiek + privaat SW + Guile) | 834 (568 + 8 + 258) | 863 (597 + 8 + 258) | +29 |
| Wijzigingen aan `public/engine.js` en `src/` | — | 0 regels | ongewijzigd |

### Tijdzone- en DST-architectuur
Voorspellingsslots dragen lokale wandklok-tijdstempels (`YYYY-MM-DDTHH:MM`), terwijl werkelijke ritduur, metingen en daglicht afhangen van exacte verstreken UTC-tijdstippen:

- **Lokale IANA-tijdzone per locatie**: elke locatie draagt zijn eigen IANA-tijdzone (`loc.timezone` / `nowParts.timeZone`; standaard `Europe/Brussels` in de private Guile-backend), consequent gebruikt bij venstercontroles, eindtijden, radaraggregatie en dashboard-rollover.
- **UTC-disambiguatie van dubbele wintertijduren**: dubbelzinnige wintertijduren (bv. twee `02:00`-slots op de laatste zondag van oktober) worden chronologisch gedisambigueerd via `resolveHourlyTimesUtc()` en `resolveStartUtcCandidates()` (inclusief lookahead na datagaten). Multi-modelconsensus, luchtkwaliteit, KMI-grondmetingen, METAR-waarnemingen/-tellers, radaraggregatie en het actuele dashboard-slot (`Nu` + uur-rollover) gebruiken UTC-sleutels zodat het eerste en tweede `02:00`-uur strikt gescheiden blijven.
- **Detectie van ontbrekende uren en niet-bestaande zomertijduren**: `resolveSlotUtcInstants()` geeft `[]` terug voor niet-bestaande zomertijduren, en `stepHourlyUtcCandidates()` / `hasContiguousWindow()` eisen exact 3.600.000 ms UTC tussen opeenvolgende uurslots zodat datagaten nooit stilzwijgend worden overbrugd.
- **Werkelijk verstreken ritduur versus lokale kloktijd**: `getRideEndTime()` / `computeRideEndTime()` telt de werkelijk verstreken duur op (`startUtc + Math.round(durationHours * 3600000)`) vóór omzetting naar lokale wandkloktijd. De onafgeronde `endUtc` bepaalt `crossesDst` en `crossesMidnight`, terwijl de op de minuut afgeronde `displayEndUtc` de presentatievelden (`endDateStr`, `endHm`, `endMin`) levert; daglichtchecks controleren zowel `crossesMidnight` als `endDateStr !== startDateStr`.
- **Afzonderlijke neerslageindslots**: omdat Open-Meteo-neerslag op tijdstip `t` de som van het voorgaande uur `[t−1, t)` is, leest een rit over `[startIdx..startIdx+hours)` de neerslag uit `[startIdx+1..startIdx+hours]` via UTC-gecontroleerde `getRideRainSlots()` en `countDryDaylightHours()`.
- **Pariteit over alle drie de runtimes**: dezelfde UTC-resolutie, kandidaatstappen, eindtijd-, daglicht- en droge-urensemantiek worden synchroon onderhouden in de browser-frontend (`public/js/ride-window.js`, `public/js/ride-rain.js`), de client-engine (`public/engine.js`) en de private Guile-backend (`ride_check.scm`). JavaScript rekent daarbij op millisecondeniveau terwijl Guile met afgeronde gehele seconden werkt; dat kan enkel verschillen bij synthetische sub-seconde ritduren pal op een DST- of middernachtgrens (niet bij de reguliere uurlijkse backendvensters).

### Atomische releasecache & updateprocedure
Omdat HTML en meerdere JavaScript-bestanden altijd exact uit dezelfde release moeten komen, gebruiken zowel de publieke (`public/sw.js`) als de private Service Worker een **atomische cache-first app-shell**:

1. **Tweefase atomische `install`**:
   - *Fase 1 (ophalen & valideren)*: haalt de offline HTML-shell (`/?offline=1` met `X-RideCheck-Shell: offline` op Cloudflare; `/` en `/index.html` op private Nginx) en elk bestand uit `STATIC_ASSETS` op met `cache: "reload"` en een installatietimeout (`INSTALL_TIMEOUT_MS`). Controleert HTTP `200`, cachebaarheid (weigert `429`, `5xx`, redirects, `private`/`no-store`), het versielabel `<small class="brand-version">vNNN</small>` in de HTML-shell (inclusief `/` en `/index.html` in de private `STATIC_ASSETS`) en verplichte SHA-256-hashes (`crypto.subtle`) voor alle niet-HTML-assets tegen `ASSET_HASHES`. Bij elke fout of ontbrekende `crypto.subtle` worden lopende fetches afgebroken en faalt de installatie nog vóórdat een nieuwe cache wordt aangemaakt.
   - *Fase 2 (atomisch wegschrijven)*: schrijft alle gevalideerde bestanden via `Promise.allSettled` naar de nieuwe `CACHE_NAME`. Mislukt een schrijfactie (bv. opslagquotum), dan wacht de SW tot álle schrijfacties beëindigd zijn en verwijdert daarna de gedeeltelijke `CACHE_NAME`, zodat de actieve oudere release volledig intact blijft.
2. **Onveranderlijke releasecache & geverifieerde cache-miss-fallback (`fetch`)**:
   - Navigaties (`/`, `/index.html` of diepe paden) en alle `STATIC_ASSETS` (JS-modules, `/i18n/*.json`, manifest, iconen) worden **cache-first** uit `CACHE_NAME` geserveerd en tijdens normaal gebruik nooit met losse netwerkbestanden overschreven.
   - Bij een onverwachte cache-miss (bv. browser-evictie) haalt de SW het bestand op van het netwerk zonder het terug te schrijven in `CACHE_NAME`, en voert exact dezelfde releasecontrole uit (HTML-versielabel voor navigaties; verplichte SHA-256-hash voor statische bestanden). Bij elke mismatch antwoordt de SW met HTTP `503`, zodat HTML en JS uit verschillende releases ook bij een cache-miss niet gemengd kunnen worden.
   - Dynamisch verkeer blijft ongewijzigd: `/api/*` gaat altijd rechtstreeks via het netwerk (oude `GET /api/surface?poly=...` wordt nog steeds zonder caching vertaald naar `POST /api/surface`), en op de private PWA blijft `/data/ridecheck.json` network-first met schemavalidatie en offline fallback (`x-ridecheck-sw-fallback: 1`).
3. **Veilige activatie bij meerdere tabbladen en geopende modals**:
   - `install` forceert **geen** `skipWaiting()` en `activate` forceert **geen** `clients.claim()`. Meerdere geopende tabbladen blijven daardoor veilig op hun eigen consistente release draaien tot alle tabbladen gesloten zijn.
   - Staat er slechts **één** venster open én is er geen interactieve modal (`gpxModal`, `locationModal`, `plannerModal`) geopend, dan stuurt `app.js` `{ type: "APPLY_UPDATE" }` naar de wachtende worker (en herprobeert dat bij `visibilitychange`/`focus` zodra andere tabbladen sluiten); de SW controleert `clients.matchAll({ type: "window", includeUncontrolled: true }).length === 1` voordat `skipWaiting()` wordt aangeroepen. Geopende GPX-analyses blijven beschermd doordat zowel `APPLY_UPDATE` als `controllerchange`-herladingen worden uitgesteld totdat de modal sluit (met een 60s-bescherming tegen Safari/WebKit-herlaadlussen).
4. **Cloudflare JavaScript Detections & CSP-nonce**:
   - Eerste of ongecachete bezoeken raken `serveShell()` in `src/index.ts`, krijgen een verse per-request CSP-nonce en laten Cloudflare JavaScript Detections draaien.
   - Herhaalbezoeken onder controle van de SW worden lokaal geserveerd vanuit de nonce-vrije offline shell (`script-src 'self';`, opgehaald via `/?offline=1` als `text/plain` zodat Cloudflare geen inline bot-script in de gecachete kopie injecteert). Alle `/api/*`-verzoeken blijven rechtstreeks door de Cloudflare WAF, origin-controles en rate limiters lopen.

### Vereisten voor toekomstige `/js/*.js`-modules
1. Geef het bestand de naam `public/js/<kebab-case>.js` (alleen kleine ASCII-letters, cijfers en koppeltekens — vereist door de strikte private Nginx-regex `^/js/[a-z0-9-]+\.js$`). Houd afhankelijkheden expliciet en acyclisch.
2. Voeg `<script src="/js/<naam>.js"></script>` in afhankelijkheidsvolgorde vóór `/app.js` toe in `public/index.html`.
3. Voeg `"/js/<naam>.js"` toe aan `STATIC_ASSETS` in zowel `public/sw.js` als de private `sw.js`.
4. Draai `node scripts/bump-version.mjs` (of commit via de pre-commit hook) zodat `CACHE_NAME`, `APP_VERSION` en `ASSET_HASHES` in `public/sw.js` én de private `sw.js` (inclusief een unieke private `CACHE_NAME`) samen worden bijgewerkt, en commit de bijgewerkte private `sw.js` in de bovenliggende repository.
5. Laad het nieuwe bestand vóór `app.js` in `tests/_ridecheck-runtime-regression.mjs` (`loadFrontendScripts()` in `tests/_helpers.mjs` pikt het automatisch uit `index.html` op) en breid `tests/service-worker.test.mjs`, `tests/html-security.test.mjs` en de private `test_sw.mjs` uit.

## Optionele Web Application Firewall

De publieke site gebruikt een eigen Cloudflare WAF-regel die los van [`wrangler.jsonc`](../wrangler.jsonc) is ingesteld. Bij het deployen van de Worker wordt deze regel niet aangemaakt.

Wil je dezelfde controles toepassen, beperk de regel dan tot je RideCheck-hostnaam en zonder de Cloudflare-paden onder `/cdn-cgi/` uit. Sta `GET` en `HEAD` toe op de paden in de lijst en `POST` enkel op `/api/surface`. Blokkeer de overige verzoeken. De Worker controleert zelf ook welke methode elk API-endpoint vereist.

Neem de statische bestanden van de app, de modulaire scripts onder `/js/`, de vertalingen onder `/i18n/`, `/.well-known/security.txt` en de API-routes op in de lijst met toegestane paden. Werk de lijst bij voordat je nieuwe bestanden of routes uitrolt.

## Bescherming tegen API-misbruik

Het SQLite Durable Object `NOMINATIM_GATE` gebruikt één globale instantie voor opeenvolgende Nominatim-calls (minstens één seconde tussen het einde van een call en de volgende), een persistente crash-lease en een begrensde tienminutencache in het geheugen. Bij een ontbrekende of falende binding volgt een niet-gecachete coördinaatfallback. De eerste deployment vereist de Durable Object-migratie `v1`. `API_LIMITER` (60/min per IP op `/api/*` behalve `/api/health`) en `SURFACE_LIMITER` (10/min per IP op `/api/surface` en `/api/pois`) falen gesloten met HTTP 503 wanneer een vereiste binding ontbreekt. Valhalla en Overpass hebben daarnaast een afzonderlijk `UPSTREAM_LIMITER`-budget (60 upstream-calls/minuut per IP) dat eveneens gesloten faalt zonder binding. Omdat Cloudflare Rate Limiting per datacenter (PoP) telt en niet wereldwijd gesynchroniseerd is, zijn deze limieten best-effort per PoP en geen strikt wereldwijd maximum. Wegdekanalyse accepteert maximaal 250 polyline6-punten (80 legacy-punten), 12 segmenten, 300 km per sprong en 2.000 km totaal; totale upstream-deadlines zijn 20 s voor wegdek en 18 s voor POI's. Upstream-antwoorden worden gestreamd met een bytegrens. De publieke PWA meldt de gegevensdeling vóór de bestandskeuze en start de wegdekanalyse automatisch na het inlezen van een geldige GPX.

PR-previews gebruiken aparte rate-limit-namespace-ID’s en automatisch geïsoleerde Durable Object-opslag. Nominatim staat er uit (`ENABLE_NOMINATIM=0`) zodat publieke preview-URL’s de globale productielimiet niet kunnen omzeilen. Het reverse-endpoint in previews geeft een niet-gecachete coördinaatfallback.

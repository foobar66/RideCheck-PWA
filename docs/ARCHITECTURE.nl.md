# Repository-structuur & Bestandsoverzicht

🌐 **English:** [ARCHITECTURE.md](ARCHITECTURE.md) · [README (NL)](../README.nl.md)

Deze repository (`foobar66/RideCheck-PWA`) is bewust compact en zonder frameworks opgebouwd. Ze bestaat uit drie delen: de **Cloudflare Worker-proxy & configuratie**, de **browser-PWA** en **documentatie & licentie**.

---

## 1. Cloudflare Worker (Backend-proxy & Hosting)

| Bestand | Doel |
| --- | --- |
| [`src/index.ts`](../src/index.ts) | Entrypoint van de Cloudflare Worker. Serveert de statische PWA-bestanden uit `public/` en biedt lichte, methodebeperkte (`POST` op `/api/surface` met JSON-body; `GET` op alle overige endpoints), origin-/Sec-Fetch-Site-gecontroleerde en rate-limited proxy-endpoints (`/api/buienradar`, `/api/kmi-obs`, `/api/metar` voor Benelux-/grensluchthaven METAR-weerswaarnemingen met 10 min cache per ICAO, `/api/reverse`, `/api/surface` met 250-punts polyline6 & wegdekverdeling per km, `/api/pois` voor Overpass koffie-/bakkerij- & drinkwaterpunten rond het middelpunt met 7 dagen cache) plus `/api/health`, met Cloudflare Edge Caching (`caches.default`). |
| [`wrangler.jsonc`](../wrangler.jsonc) | Cloudflare Workers-configuratie: Worker-naam (`ridecheck-pwa`), statische assets-map (`./public`), domeinroute, `workers_dev: false`, rate-limiter bindings (`API_LIMITER`, `SURFACE_LIMITER`), observability (logs met `redact_query_string: true` & traces) en de `ENABLE_BUIENRADAR`-flag. |
| [`package.json`](../package.json) | Projectmetadata (MIT-licentie, links), `test`-script (`node --test tests/*.test.mjs`) en `wrangler` devDependency met `dev` / `deploy`-scripts voor Cloudflare Git Builds. |

---

## 2. PWA Frontend (draait in de browser van de gebruiker)

| Bestand | Doel |
| --- | --- |
| [`public/index.html`](../public/index.html) | Semantische HTML-structuur en CSS-styling (donkere en lichte modus) met **nul inline `<script>`-blokken** voor een strikte CSP. |
| [`public/theme.js`](../public/theme.js) | Klein bootstrap-script in `<head>` dat het opgeslagen licht/donker-thema vóór de eerste render toepast (geen flash-of-wrong-theme en geen inline JS). |
| [`public/app.js`](../public/app.js) | Volledige interactieve UI-logica: dashboard, uurlijkse tijdlijn (`1u–8u`), beste fietsmomenten, moddertrend, wind-/rugwindkompas + Beaufort-tabel, uitklapbare luchtkwaliteit/pollen, kleding-/uitrustings-/voedingsadvies, Slimme ritplanner, GPX Route Check (interactieve OpenStreetMap met windpijlen, hoogteprofiel, wegdektypes, moddergevoeligheid per wegdek, 5/10/20 km windsegmenten, modderprofiel langs de route, route omkeren & Top 3 vertrekmomenten), locatiezoeker/GPS, taalkiezer (NL/EN ingebouwd + FR/DE/ES) en lokale `localStorage`-cache. |
| [`public/engine.js`](../public/engine.js) | Client-side weer- & scoring-engine. Haalt Open-Meteo multi-model voorspellingen (Europees 4-model-ensemble in Europa; NOAA GFS/HRRR + ICON Global + ECMWF + GEM buiten Europa), 7-daagse neerslaghistoriek, `0–9 cm` bodemvocht, luchtkwaliteit & pollen, 15-min/Buienradar nowcasts, KMI-grondmetingen, luchthaven-METAR weerswaarnemingen en geocoding op; berekent consensus, modder-index, wind-/rugwindadvies en 1–8u offroad/onroad-scores in de lokale tijdzone. |
| [`public/i18n/*.json`](../public/i18n/) | JSON-vertaalbestanden voor Frans (`fr.json`), Duits (`de.json`) en Spaans (`es.json`); Nederlands en Engels zitten rechtstreeks in `public/app.js`. |
| [`public/sw.js`](../public/sw.js) | Service Worker die statische PWA-bestanden cachet voor snelle opstart en offline fallback, terwijl `/api/*` altijd via het netwerk gaat. |
| [`public/_headers`](../public/_headers) | Security headers voor Cloudflare Workers Static Assets (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`). |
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
| [`tests/*.test.mjs`](../tests/), [`tests/_helpers.mjs`](../tests/_helpers.mjs) | Geautomatiseerde Node.js test suite (`npm test`, 503 tests): modder-pariteit, 2.000-venster Onroad-pariteit, KMI- & METAR-kalibratie, GPX-omkering, i18n-validatie, runtime-/DOM-integratietests en UI/CSP-checks, plus gedeelde test-helpers. |
| [`SECURITY.md`](../SECURITY.md), [`.github/`](../.github/) | Beveiligingsbeleid (vulnerability reporting), wekelijkse Dependabot-configuratie en OpenSSF Scorecard-workflow. |
| [`docs/screenshots/`](screenshots/) | De Nederlandse README gebruikt de afbeeldingen met het achtervoegsel `-nl`. De Engelse README gebruikt de overige afbeeldingen. |
| [`LICENSE`](../LICENSE) | Open-source MIT-licentietekst. |
| [`.gitignore`](../.gitignore) | Sluit `node_modules/`, `.wrangler/` en `dist/` uit van Git. |

## Optionele Web Application Firewall

De publieke site gebruikt een eigen Cloudflare WAF-regel die los van [`wrangler.jsonc`](../wrangler.jsonc) is ingesteld. Bij het deployen van de Worker wordt deze regel niet aangemaakt.

Wil je dezelfde controles toepassen, beperk de regel dan tot je RideCheck-hostnaam en zonder de Cloudflare-paden onder `/cdn-cgi/` uit. Sta `GET` en `HEAD` toe op de paden in de lijst en `POST` enkel op `/api/surface`. Blokkeer de overige verzoeken. De Worker controleert zelf ook welke methode elk API-endpoint vereist.

Neem de statische bestanden van de app, de vertalingen onder `/i18n/`, `/.well-known/security.txt` en de API-routes op in de lijst met toegestane paden. Werk de lijst bij voordat je nieuwe bestanden of routes uitrolt.

## Bescherming tegen API-misbruik

Het SQLite Durable Object `NOMINATIM_GATE` gebruikt één globale instantie voor opeenvolgende Nominatim-calls (minstens één seconde tussen het einde van een call en de volgende), een persistente crash-lease en een begrensde tienminutencache in het geheugen. Bij een ontbrekende of falende binding volgt een niet-gecachete coördinaatfallback. De eerste deployment vereist de Durable Object-migratie `v1`. `API_LIMITER` (60/min per IP op `/api/*` behalve `/api/health`) en `SURFACE_LIMITER` (10/min per IP op `/api/surface` en `/api/pois`) falen gesloten met HTTP 503 wanneer een vereiste binding ontbreekt. Valhalla en Overpass hebben daarnaast een afzonderlijk `UPSTREAM_LIMITER`-budget (60 upstream-calls/minuut per IP) dat eveneens gesloten faalt zonder binding. Omdat Cloudflare Rate Limiting per datacenter (PoP) telt en niet wereldwijd gesynchroniseerd is, zijn deze limieten best-effort per PoP en geen strikt wereldwijd maximum. Wegdekanalyse accepteert maximaal 250 polyline6-punten (80 legacy-punten), 12 segmenten, 300 km per sprong en 2.000 km totaal; totale upstream-deadlines zijn 20 s voor wegdek en 18 s voor POI's. Upstream-antwoorden worden gestreamd met een bytegrens. De publieke PWA meldt de gegevensdeling vóór de bestandskeuze en start de wegdekanalyse automatisch na het inlezen van een geldige GPX.

PR-previews gebruiken aparte rate-limit-namespace-ID’s en automatisch geïsoleerde Durable Object-opslag. Nominatim staat er uit (`ENABLE_NOMINATIM=0`) zodat publieke preview-URL’s de globale productielimiet niet kunnen omzeilen. Het reverse-endpoint in previews geeft een niet-gecachete coördinaatfallback.

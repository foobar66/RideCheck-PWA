# 🚴 RideCheck PWA

[![Live App](https://img.shields.io/badge/Live%20App-ridecheck.foobar66.com-22c55e?style=flat-square)](https://ridecheck.foobar66.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![Cloudflare Workers](https://img.shields.io/badge/Hosted%20on-Cloudflare%20Workers-F38020?style=flat-square)](https://workers.cloudflare.com/)

**RideCheck** is an open-source Progressive Web App (PWA) for gravel, MTB, and road cyclists. It combines multi-model weather forecasts, a physical mud index, tailwind-optimized departure advice, air quality & pollen levels, clothing/gear recommendations, and an interactive **GPX Route Check** — running directly in your browser with a lightweight Cloudflare Worker proxy.

🌐 **Nederlands:** [README.nl.md](README.nl.md) · [Scoring & methodologie (NL)](docs/SCORING.nl.md) · [Architectuur (NL)](docs/ARCHITECTURE.nl.md)

👉 **Try it live:** **[https://ridecheck.foobar66.com](https://ridecheck.foobar66.com)** *(available in English, Dutch, French, German & Spanish — auto-detected from your browser)*

> **Why RideCheck?** Most cycling weather apps that analyze GPX routes and wind in depth (such as *Epic Ride Weather* or *MyWindsock*) sit behind a paid subscription — and virtually none combine a **physical mud index** (soil moisture, evaporation, 7-day weighted rainfall & soil type), **4-model weather consensus**, **OSM road-surface breakdown**, and **tailwind & clothing advice** in one place.  
> RideCheck is completely free — both as in *"free beer"* and as in *"freedom"* (MIT-licensed, no accounts, no user tracking, no paywall, and no ads). Your preferences and personal weather cache are stored locally in your browser. Location and route coordinates are shared with external data providers only as needed to provide the app's functionality. Before you open a GPX file, RideCheck explains which route data it shares automatically. If you don't believe that, read the source code ;-)

---

## ✨ Features

- **Multi-Model Weather Consensus (Worldwide)**: Automatically selects the best 4-model ensemble for your region via Open-Meteo — **KNMI HARMONIE, Météo-France AROME, DWD ICON-EU & ECMWF IFS** in Europe, and **NOAA GFS, DWD ICON Global, ECMWF IFS & GEM** outside Europe (US, Canada & worldwide) — plus live 5-minute radar nowcast (Buienradar in BE/NL, Open-Meteo 15-min nowcast worldwide) and automatic local timezone detection.
- **Separate Offroad & Onroad Ride Scores (0–100)**:
  - **Offroad / Gravel**: Physical mud index based on **7-day weighted rainfall** (with cold/low-ET₀ winter persistence for days 4–7), **multi-layer soil moisture (`0–1 / 1–3 / 3–9 cm`)**, FAO ET₀ evaporation, sustained drizzle hours, frost, and thaw-mud detection.
  - **Onroad / Road Bike**: Asphalt drying model factoring in solar radiation, wind, temperature, humidity, recent 3h/6h/12h/24h rain, explicit drizzle codes (WMO `51–57`), fog visibility, and model uncertainty.
- **Wind & Tailwind Advisor**: Calculates the optimal departure compass direction so you ride out into a headwind and return with a tailwind, including wind-shift and gust warnings.
- **Smart Ride Planner**: Finds the top ride windows across today, tomorrow, the weekend, or the next 5 days for your chosen ride type and duration (**1h–8h**).
- **Ride Briefing**: Instant 2-sentence summary banner at the top of the dashboard for any location worldwide (in all 5 languages), combining current road/trail conditions, best ride window today vs. tomorrow, and tailwind departure direction (with nearby Belgian & border town anchors).
- **GPX Route Check**: Drop any `.gpx` file to analyze distance, elevation profile, **250-point OSM/Valhalla surface breakdown** (dedicated grayscale **Road Surface Types** card with km & % per surface type, plus auto-switch to Road at `≥ 90%` paved), **wind direction arrows** on the OpenStreetMap view, configurable **5 km / 10 km / 20 km** wind & climb segments, **route-dependent mud profile**, **on-demand midpoint coffee & drinking-water stops** (pinned on the GPX map with hover popups & click-to-zoom), **Top 3 best departure times** ranked for your exact route, and multi-day suitability.
- **Clothing, Gear & Nutrition Advice**: Automatically tailored to feels-like temperature, rain, darkness, mud, and ride duration (including long 5h–8h day rides).
- **Interactive Tyre Pressure Guide**: Click **🛞 Tyre pressure ↗** under *Gear* to view front/rear bar tables (**50–90 kg**) for Road (`25 / 28 / 30 mm`), Gravel 700c (`40 / 45 / 50 mm`), and 29" MTB (`2.25" / 2.35" / 2.40"`), automatically adjusted to the selected ride slot's road wetness, rain, and mud index with tubeless/tube/surface correction tips.
- **Air Quality (EAQI) & Pollen**: Compact 1-line summary on the dashboard (expandable for PM2.5, PM10, O₃ worldwide and 5 pollen species in Europe).
- **Worldwide Support**: Works globally (Europe, US, Canada, etc.) with automatic local timezone detection for sunrise/sunset, hourly slots, and best ride windows. *(Note: pollen data is currently Europe-only via Open-Meteo CAMS; units are currently metric.)*
- **Installable PWA & Offline Fallback**: Installable on Android, iOS, and desktop, with per-user `localStorage` caching and no account or tracking required.
- **Dark / Light Mode**: Instant theme toggle in the header (persisted in `localStorage`) with high-contrast colors tuned for both dark and bright daylight viewing.
- **Personal Weather Limits (`⚙️`)**: Configurable rider thresholds (presets *Fair-weather*, *All-round*, *All-weather*; max rain, drizzle allowed, min feels-like temp, max wind Bft, max mud score, daylight only) stored in `localStorage`. Shows a personal badge on both the main dashboard and GPX Check while keeping the objective 0–100 score and safety warnings unchanged.

---

## 📸 Screenshots

RideCheck v239 in Grimbergen. The GPX screenshots use a fictional route with sample elevation and surface data.

### Which bike suits the conditions?

For the same two hours, the road score is **90/100** and the offroad score is **59/100**. The mud trend helps explain why the trails still have puddles even though the forecast is dry.

![Grimbergen dashboard with the 09:00 departure selected, hourly scores and a five-day outlook](docs/screenshots/dashboard.jpg)

### Compare three ride windows

Both Sunday rides score **99/100**. Check the wind row to break the tie. The noon ride has slightly less wind. Select a column heading to open that window on the dashboard.

![Smart ride planner comparing two Sunday departures with a warmer, windier Monday ride](docs/screenshots/ride-planner-table.png)

### GPX · Choose a departure time

The example route has the same route score at noon and 14:00. At noon you ride into a headwind for **26%** of the distance, compared with **29%** at 14:00.

![Three GPX departure options compared by route score, rain, wind, temperature and daylight](docs/screenshots/gpx-departures.png)

### GPX · Locate the climbs

Match the markers on the map with the elevation profile. The rocket marks a tailwind. The wind symbol flags a climb into a headwind. Map © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

![A 30.3 km loop near Grimbergen with matching wind markers on the map and elevation profile](docs/screenshots/gpx-map-elevation.jpg)

### GPX · Check the surface and wind by segment

This example is **93% paved**. Read the wind table from top to bottom to see how the initial tailwind turns into a headwind on the return leg. Switch between 5, 10 and 20 km to change the level of detail.

![Surface breakdown and wind analysis showing tailwind on the first two segments and headwind on the last two](docs/screenshots/gpx-analysis.jpg)

---

## 📖 User Guide

### 1. Choosing Your Location
- Click the **📍 location button** in the top bar.
- Search for any city or town worldwide (powered by Open-Meteo Geocoding), or click **🎯 Use current location** to detect your GPS coordinates.
- Your selected location and recent locations are saved locally in your browser (`localStorage`).

### 2. Switching Language (EN / NL / FR / DE / ES)
- RideCheck automatically detects your browser language on first visit (**English, Dutch, French, German, or Spanish**).
- You can switch languages at any time using the language selector in the top bar.

### 3. Reading the Timeline & Scores
- Select your **ride duration (`1h` to `8h`)** using the dropdown on the right of the timeline bar.
- **Visual cue**: primary actions (**Plan ride**, **GPX Check**) and the currently active hour or day are highlighted in **blue**, while secondary header controls, unselected timeline/day tiles, and expandable detail bars stay subtle until hovered. Purely informational lists (clothing, gear, nutrition, forecast values) are rendered flat without button borders.
- Each hourly tile shows two scores at the bottom:
  - **Left (🌲)**: Offroad / Gravel score (`0–100`)
  - **Right (🛣️)**: Onroad / Road bike score (`0–100`)
- Click any hour (or click **Pick this slot** on the top *Best ride window* banner) to inspect the detailed forecast, mud index, wind compass, and clothing/gear/nutrition advice for that exact ride window.
- Click the **Air quality & Pollen** summary bar under the ride forecast to expand full PM2.5/PM10/O₃ and pollen details, or click **🛞 Tyre pressure ↗** under **Gear** to open the slot-adjusted Road, Gravel, and 29" MTB tyre pressure tables.

### 4. Using the Smart Ride Planner
- Click **🎯 Plan ride** in the top bar.
- Choose **Offroad / Gravel**, **Onroad / Road**, or **Best choice**, pick your duration (`1h–8h`) and timeframe (*Today, Tomorrow, Day after tomorrow, Weekend, 5 days*).
- Each column is a departure time. Read across a row to compare rain, wind or surface conditions. `=` means all options agree on that row, and `≠` means at least one differs.
- Click any ranked option to jump straight to that time slot on the dashboard.

### 5. Checking a GPX Route
- Click **🗺️ GPX Check** in the top bar and read the data sharing notice. Online analysis starts as soon as you select or drop a valid `.gpx` file. If you prefer to keep your route private, do not open a GPX file.
- **Automatic start-location sync**: if the GPX track starts more than **15 km** from your currently selected location, RideCheck automatically resolves the GPX start point (via `/api/reverse`) and reloads weather, wind, and mud data for the route's actual starting area.
- Choose your bike profile (**Gravel**, **MTB**, or **Road**), start time, or click **🔄 Reverse route** to evaluate riding the loop/route in the opposite direction (headwind ↔ tailwind, climbs, and mud anchors update instantly with zero extra API calls).
- For automatic **surface analysis**, RideCheck sends up to 250 polyline-encoded coordinates via `/api/surface` to Valhalla (`Cross` profile). These include the start and end points of the selected segments. For short routes this can be the entire route.
  - Under the **Elevation Profile**, the **🛣️ Road surface types (OSM)** card shows a grayscale bar and exact distance (`km` & `%`) per surface type (*asphalt, paved, cobbles, compacted, gravel, dirt, forest path*).
  - In **🟤 Surface & Mud**, RideCheck combines the OSM surface breakdown with the current mud index into a **Mud risk by road surface** bar (**🟢 good conditions / 🟠 possibly muddy / 🔴 high risk of heavy mud** in `km`).
  - If a route is **`≥ 90%` paved**, RideCheck automatically switches to **Road** (unless you already chose a bike manually) and suppresses the offroad mud profile — showing wet-asphalt & road-spray guidance instead even if you switch back to MTB/Gravel.
- The **OpenStreetMap view** overlays **wind direction arrows** (pointing in the wind's blowing direction) plus a live wind badge that rotate automatically when you change departure time.
- In the **💨 Wind Analysis** card, switch between **`5 km`**, **`10 km`** *(default)*, and **`20 km`** segments (minimum 4 segments) — the table, elevation profile markers, and map markers all update together.
- Compare up to three options for the next 72 hours in **🏆 Best departure times for this route**. The weather score describes the selected time window. The route score also accounts for headwinds and tailwinds along your GPX and an additional daylight adjustment. Dry windows get a ranking bonus. Select a column heading to see the route analysis for that time.
- For offroad Gravel & MTB routes (`< 90%` paved), RideCheck also fetches a **route-dependent mud profile** across 3–6 segments along your GPX track (7-day weighted rainfall, ET₀, and `0–9 cm` soil moisture per segment) to highlight the muddiest section.
- **☕ Coffee & Water near Midpoint**: Click **🔍 Find coffee & drinking water** inside GPX Route Check to search OpenStreetMap (via `/api/pois`, 7-day Edge cache) for cafes, bakeries, and drinking-water points around **30–70% of your route**. Pins appear directly on the GPX map with instant hover popups; clicking any item zooms the map straight onto that stop alongside your GPX track.

### 6. Installing as a PWA (App)
- **Android (Chrome/Edge)**: Tap **⬇ Install** in the top bar, or open the browser menu → *Add to Home screen / Install app*.
- **iOS (Safari)**: Tap the **Share** button → *Add to Home Screen*.
- **Desktop (Chrome/Edge)**: Click **⬇ Install** in the top bar or the install icon in the address bar.

### 7. Riding offline

Open the app online for your chosen location before you leave. On a normal start, RideCheck can immediately reuse a forecast saved less than 15 minutes ago. If loading fails at startup, it can restore the last saved forecast when it was saved at most 24 hours ago, matches the location, has a compatible data format and still contains a departure between 07:00 and 17:00. A GPX start location used only for the current session is excluded from storage.

The offline banner stays visible as you browse the saved forecast. Check the **Updated** timestamp to see how old the forecast is. Tap **Refresh** when you have reception again.

---

## 🏗️ Architecture

RideCheck PWA uses a **hybrid serverless architecture** designed to run on the **Cloudflare Workers Free Tier**:

```text
Browser (PWA: public/index.html + public/theme.js + public/js/*.js + public/app.js + public/engine.js)
 ├── Direct fetch (user's IP) ──▶ Open-Meteo Forecast (4 models + minutely_15)
 ├── Direct fetch (user's IP) ──▶ Open-Meteo Air Quality & Pollen
 ├── Direct fetch (user's IP) ──▶ Open-Meteo Geocoding
 ├── Direct fetch (user's IP) ──▶ OpenStreetMap Map Tiles (GPX modal)
 └── Same-origin /api/*       ──▶ Cloudflare Worker (src/index.ts)
                                   ├── /api/buienradar  ──▶ Buienradar 5-min radar (BE/NL, optional)
                                   ├── /api/kmi-obs     ──▶ KMI/RMI AWS hourly ground stations (Belgium, 10 min cache)
                                   ├── /api/metar       ──▶ NOAA AviationWeather.gov airport METAR present-weather (Benelux/border, 10 min cache)
                                   ├── /api/reverse     ──▶ Nominatim reverse geocoding
                                   ├── /api/surface     ──▶ Valhalla OSM surface map-matching
                                   ├── /api/pois        ──▶ Overpass OSM midpoint cafes, bakeries & drinking water (7d cache)
                                   └── /api/health      ──▶ Health check
```

- **No database required**: Per-user location, preferences, and the last saved forecast live in `localStorage`, and static assets are cached by the Service Worker (`public/sw.js`).
- **Zero-cost static hosting**: Static PWA assets are served via Cloudflare Workers Static Assets (`wrangler.jsonc`).
- **Source file overview**: See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) ([Nederlands](docs/ARCHITECTURE.nl.md)) for a file-by-file breakdown of the repository.
- **Scoring methodology**: See [`docs/SCORING.md`](docs/SCORING.md) ([Nederlands](docs/SCORING.nl.md)) for the exact formulas behind the Mud Index, Offroad/Onroad scores, multi-model consensus, and tailwind advisor.

---

## 🔒 Security & Privacy

RideCheck is built with privacy and defense-in-depth from the ground up:

- **GPX and privacy** — Before choosing a file, the UI explains which route data is shared with which services. Your browser reads the file locally (max. 15 MB, 100,000 track or route points). The file, its name and timestamps stay on your device. Surface analysis automatically sends up to 250 route points in a `POST` JSON body to `/api/surface` (forwarded via `POST` to Valhalla, never in URLs). For weather and mud forecasts, your browser sends 3 to 6 points directly to Open-Meteo. OpenStreetMap receives requests for the visible map area. Both services also see your IP address. Overpass receives a rounded search area only when you look for coffee or drinking water.
- **Start location and storage** — If the start is more than 15 km from your selected location, RideCheck also fetches the weather for the start point for the current session only (it is not saved as a recent location). The Worker may send its coordinates rounded to three decimal places to Nominatim to look up the place name. Your browser saves the active and recent locations, preferences and weather data in `localStorage`, and includes a clear-data action that wipes stored locations, weather data and GPX state from the device. Cloudflare removes query strings from Worker logs and traces. External providers may log requests independently. The surface cache uses a SHA-256 key derived from the route geometry, stores successful analyses for 24 hours, and does not expose cache-hit status in responses.
- **Transport & DNS Security**: Enforced **HTTPS / TLS 1.3**, **1-year HSTS**, **DNSSEC**, **CAA**, and **RPKI** (**100% score on [Internet.nl](https://internet.nl/)**).
- **Web Application Firewall (WAF)** — On `ridecheck.foobar66.com`, Cloudflare blocks requests with disallowed URL paths or HTTP methods before they reach the Worker. If you self-host RideCheck, you can [configure this optional rule separately](docs/ARCHITECTURE.md#optional-web-application-firewall).
- **Browser security** — RideCheck loads its own JavaScript from same-origin files. The Worker adds a fresh nonce to the [content security policy](public/_headers) for each HTML response (while serving a separate nonce-free copy to the Service Worker for offline fallback). Cloudflare can use the nonce for its [bot detection script](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/javascript-detections/) and may set a `cf_clearance` security cookie. Other inline scripts remain blocked. Pages and API responses enforce `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, and `Cross-Origin-Resource-Policy: same-origin`. OpenStreetMap tile requests explicitly send only the site origin, without the page path or query string. Keep these headers intact in Cloudflare response rules.
- **Minimal Attack Surface**: Method-restricted `/api/*` proxy (`POST` only on `/api/surface` with validated uncompressed JSON; `GET` only on all other endpoints) with same-origin enforcement (`Origin` / `Sec-Fetch-Site`), per-IP rate limiting plus a per-provider budget for expensive calls, strict decoded geometry validation, bounded upstream response bodies and deadlines, zero runtime npm dependencies, and a [`/.well-known/security.txt`](public/.well-known/security.txt) contact.
- **Independent Security Scans (`ridecheck.foobar66.com`)**:
  - **[MDN HTTP Observatory](https://developer.mozilla.org/en-US/observatory/analyze?host=ridecheck.foobar66.com)**: **A+** (**135 / 100**, 12/12 tests passed, incl. CSP, HSTS, SRI, XFO, Referrer-Policy, COOP & CORP).
  - **[Qualys SSL Labs](https://www.ssllabs.com/ssltest/analyze.html?d=ridecheck.foobar66.com)**: **A** across all 4 Cloudflare IPv4/IPv6 endpoints.
  - **[Internet.nl](https://internet.nl/)**: **100%** (HTTPS/TLS 1.3, HSTS, DNSSEC, CAA, RPKI).
  - **[Google CSP Evaluator](https://csp-evaluator.withgoogle.com/) & [Report URI CSP Analyser](https://report-uri.com/tools/csp-analyser?url=https%3A%2F%2Fridecheck.foobar66.com%2F)**: **0 high/medium findings**; all directives pass with per-request script nonces.

---

## 🚀 Self-Hosting & Deployment

### Option 1: Cloudflare Workers Git Integration (Recommended)
1. Fork or clone this repository.
2. In the **Cloudflare Dashboard**, go to **Workers & Pages → Create → Import a repository**.
3. Select your repository and configure:
   - **Root directory**: *(leave empty)*
   - **Build command** — `npm run verify` runs the tests, bundles the Worker and runs a local runtime smoke test.
   - **Deploy command** — `node scripts/check-release.mjs OWNER/REPO && npx --no-install wrangler deploy`. Replace `OWNER/REPO` with your public GitHub repository.
4. Update `"routes"` in `wrangler.jsonc` to your own domain (or remove `"routes"` to use your free `*.workers.dev` subdomain).
5. Enable GitHub Actions and CodeQL for JavaScript/TypeScript and Actions. Deploy from `main` after these checks have run.

The [release check](scripts/check-release.mjs) waits up to ten minutes for Node, Semgrep, both CodeQL jobs and Scorecard on the exact commit. Missing results, failed checks, an unavailable GitHub API or a newer commit on `main` stop publication. Retry the build once the issue is resolved. Require Node and Semgrep on pull requests and enable the CodeQL merge rule. Scorecard runs on push to `main`.

### Option 2: Local Development & CLI Deploy
Use Node.js 24 and a Cloudflare account. A manual CLI deployment runs local verification only. Use Workers Builds for production.

```bash
npm ci --ignore-scripts
npm test         # Run the Node tests
npm run dev      # Local dev server via Wrangler
npm run deploy   # Deploy to Cloudflare Workers
```

The [Playwright tests](tests/e2e/dashboard.spec.mjs) run separately in Chromium. After `npm ci`, install the browser with `npx playwright install --with-deps chromium --only-shell` and run `npm run test:e2e`. The tests load files from `public/` with a fixed clock and mocked API responses. The real scoring engine runs in the browser. These tests exclude the Worker and service worker.

From this repository, run `make test` for the Node tests or `make verify` for the tests, Wrangler dry run and runtime smoke test. After deploying, run `make deploywait` to wait until the public `/sw.js` reports the same version as your local copy. For a custom domain, use `make deploywait DEPLOY_URL=https://ride.example.org/sw.js`.

### Configuration (`wrangler.jsonc`)
- `ENABLE_BUIENRADAR`: Set to `"1"` (default) to enable Buienradar 5-minute precipitation radar for Belgium & the Netherlands (with automatic fallback to Open-Meteo `minutely_15`). Set to `"0"` to disable Buienradar completely (recommended for commercial or non-Benelux deployments).

---

## 💬 Feedback, Ideas & Contributing

Feedback, bug reports, and feature ideas are very welcome (in **English or Dutch**)!

- **💡 Share an idea or feedback:** [Submit a feature request](https://github.com/foobar66/RideCheck-PWA/issues/new?template=feature_request.yml) or join [GitHub Discussions](https://github.com/foobar66/RideCheck-PWA/discussions)
- **🐛 Report a bug:** [Open a bug report](https://github.com/foobar66/RideCheck-PWA/issues/new?template=bug_report.yml)
- **📋 Browse open feedback & roadmap:** [View all Issues](https://github.com/foobar66/RideCheck-PWA/issues)

Whether you want to fix a bug, add a new language, introduce imperial units (`°F` / `mph`), or improve regional mud/weather models, feel free to jump in.

### How to contribute
1. **Open an Issue** on [GitHub Issues](https://github.com/foobar66/RideCheck-PWA/issues) to report a bug or discuss a larger feature before coding.
2. **Fork** the repository and create a feature branch (`git checkout -b feat/my-feature`).
3. **Make your changes** (see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for a quick tour of the codebase) and test locally with `npm run dev`.
4. **Open a Pull Request** against `main` with a short description of what changed and why.

### Adding a new language
Adding another language (e.g. Polish, Italian, Portuguese) is simple:
1. Copy [`public/i18n/fr.json`](public/i18n/fr.json) to `public/i18n/<lang>.json` and translate the values.
2. Add the language code to `SUPPORTED_LANGS` in `public/app.js` and `<select id="langSelect">` in `public/index.html` (plus `public/sw.js` and `public/engine.js`).
3. Open a Pull Request!

*Note: All contributions are licensed under the repository's [MIT License](LICENSE).*

---

## ⚖️ License, Third-Party Data & Legal Notice

### Source Code License
This project's source code is open source and licensed under the **[MIT License](LICENSE)** — see the [LICENSE](LICENSE) file for details.

### Third-Party Data Sources & Attributions
While the RideCheck source code is MIT-licensed, the live application fetches data from third-party services that are governed by their own licenses and usage policies:

| Service | Usage | License / Terms |
| --- | --- | --- |
| **[Open-Meteo](https://open-meteo.com/)** | Weather forecasts, multi-model consensus, air quality, pollen, geocoding | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) — free API is for **non-commercial use only**. Commercial deployments require an [Open-Meteo commercial plan](https://open-meteo.com/en/pricing). |
| **[OpenStreetMap](https://www.openstreetmap.org/copyright)** | Map tiles (`tile.openstreetmap.org`), reverse geocoding (`nominatim.openstreetmap.org`) & midpoint coffee/water POIs (Overpass API) | © OpenStreetMap contributors, licensed under [ODbL](https://opendatacommons.org/licenses/odbl/). Subject to the [OSM Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/) and [Nominatim Usage Policy](https://operations.osmfoundation.org/policies/nominatim/). |
| **[Valhalla (FOSSGIS / openstreetmap.de)](https://valhalla1.openstreetmap.de/)** | GPX surface classification (`onroad` vs. `offroad`) | Public community instance using © OpenStreetMap contributors data ([ODbL](https://opendatacommons.org/licenses/odbl/)). High-volume or commercial deployments should self-host Valhalla. |
| **[Buienradar](https://www.buienradar.nl/)** *(optional)* | 5-minute precipitation nowcast for Belgium & the Netherlands | Free feed is for **personal / non-commercial use only**. Can be disabled via `ENABLE_BUIENRADAR="0"` in `wrangler.jsonc`. |
| **[KMI / RMI Belgium](https://opendata.meteo.be/)** *(Belgium)* | Hourly Automatic Weather Station (AWS) ground observations (`aws:aws_1hour`, 14 stations within 35 km) to refine past 48h rainfall, road wetness & mud index | Official open data licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). |
| **[NOAA / AviationWeather.gov](https://aviationweather.gov/)** *(Benelux & border)* | Airport METAR present-weather observations (`-DZ`/`DZ`/`RA`/`FG`, 22 stations within 45 km) to detect fine drizzle missed by rain gauges, radar & NWP models | Free public US National Weather Service / NOAA data API (no API key required; cached 10 min per ICAO station). |

### Disclaimer
RideCheck provides automated weather, mud, wind, and route estimates for **informational purposes only**. Weather and trail/road conditions can change rapidly and may differ from model predictions (including ice, flooding, storms, or fallen trees). Always use your own judgment and verify local conditions before riding. Provided "as is", without warranty of any kind, in accordance with the MIT License.

### Acknowledgments
Parts of the codebase and documentation were developed with AI assistance using the **Gemini Neon** model.

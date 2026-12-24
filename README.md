# 🚴 RideCheck PWA

[![Live App](https://img.shields.io/badge/Live%20App-ridecheck.foobar66.com-22c55e?style=flat-square)](https://ridecheck.foobar66.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![Cloudflare Workers](https://img.shields.io/badge/Hosted%20on-Cloudflare%20Workers-F38020?style=flat-square)](https://workers.cloudflare.com/)

**RideCheck** is an open-source Progressive Web App (PWA) for gravel, MTB, and road cyclists. It combines multi-model weather forecasts, a physical mud index, tailwind-optimized departure advice, air quality & pollen levels, clothing/gear recommendations, and an interactive **GPX Route Check** — running directly in your browser with a lightweight Cloudflare Worker proxy.

🌐 **Nederlands:** [README.nl.md](README.nl.md) · [Scoring & methodologie (NL)](docs/SCORING.nl.md) · [Architectuur (NL)](docs/ARCHITECTURE.nl.md)

👉 **Try it live:** **[https://ridecheck.foobar66.com](https://ridecheck.foobar66.com)** *(available in English, Dutch, French, German & Spanish — auto-detected from your browser)*

> **Why RideCheck?** Most cycling weather apps that analyze GPX routes and wind in depth (such as *Epic Ride Weather* or *MyWindsock*) sit behind a paid subscription — and virtually none combine a **physical mud index** (soil moisture, evaporation, 7-day weighted rainfall & soil type), **4-model weather consensus**, **OSM road-surface breakdown**, and **tailwind & clothing advice** in one place.  
> RideCheck is completely free — both as in *"free beer"* and as in *"freedom"* (MIT-licensed, no accounts, no user tracking, no paywall, and no ads). Your preferences and personal weather cache are stored locally in your browser. Location and route coordinates are shared with external data providers only as needed to provide the app's functionality. GPX surface analysis is opt-in. If you don't believe that, read the source code ;-)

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

### Main Dashboard
*Hourly offroad & onroad scores, best ride windows, multi-model precipitation, mud trend, wind/tailwind compass, clothing & gear advice, and 5-day overview.*

![RideCheck Dashboard](docs/screenshots/dashboard.jpg)

### Smart Ride Planner
*Rank the best upcoming ride windows by ride type (Offroad/Gravel, Onroad, or Best choice), duration (1h–8h), and timeframe.*

![Smart Ride Planner](docs/screenshots/ride-planner.png)

### GPX Route Check — Map & Elevation Profile
*Interactive OpenStreetMap track view with wind direction arrows, elevation profile, and climb/headwind/tailwind segment markers.*

![GPX Route Check Map and Elevation](docs/screenshots/gpx-map-elevation.jpg)

### GPX Route Check — Surface, Wind & Multi-Day Analysis
*Road surface types breakdown, route mud profile, configurable 5/10/20 km wind analysis, timing/clothing tips, and 5-day route suitability.*

![GPX Route Check Analysis](docs/screenshots/gpx-analysis.jpg)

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
- Click any ranked option to jump straight to that time slot on the dashboard.

### 5. Checking a GPX Route
- Click **🗺️ GPX Check** in the top bar and select (or drag & drop) a `.gpx` file from your device.
- **Automatic start-location sync**: if the GPX track starts more than **15 km** from your currently selected location, RideCheck automatically resolves the GPX start point (via `/api/reverse`) and reloads weather, wind, and mud data for the route's actual starting area.
- Choose your bike profile (**Gravel**, **MTB**, or **Road**), start time, or click **🔄 Reverse route** to evaluate riding the loop/route in the opposite direction (headwind ↔ tailwind, climbs, and mud anchors update instantly with zero extra API calls).
- If you enable **Surface analysis** (off by default), RideCheck sends up to 250 polyline-encoded track points to `/api/surface` (OpenStreetMap/Valhalla `Cross` profile):
  - Under the **Elevation Profile**, the **🛣️ Road surface types (OSM)** card shows a grayscale bar and exact distance (`km` & `%`) per surface type (*asphalt, paved, cobbles, compacted, gravel, dirt, forest path*).
  - In **🟤 Surface & Mud**, RideCheck combines the OSM surface breakdown with the current mud index into a **Mud risk by road surface** bar (**🟢 good conditions / 🟠 possibly muddy / 🔴 high risk of heavy mud** in `km`).
  - If a route is **`≥ 90%` paved**, RideCheck automatically switches to **Road** (unless you already chose a bike manually) and suppresses the offroad mud profile — showing wet-asphalt & road-spray guidance instead even if you switch back to MTB/Gravel.
- The **OpenStreetMap view** overlays **wind direction arrows** (pointing in the wind's blowing direction) plus a live wind badge that rotate automatically when you change departure time.
- In the **💨 Wind Analysis** card, switch between **`5 km`**, **`10 km`** *(default)*, and **`20 km`** segments (minimum 4 segments) — the table, elevation profile markers, and map markers all update together.
- Use the **🏆 Best departure times for this route** cards to compare the top 3 daylight departure windows over the next 72 hours (scored on rain, route-specific headwind, temperature, mud/asphalt, and daylight) — click any card to switch the entire GPX analysis (indicated by a **✓ Active** badge).
- For offroad Gravel & MTB routes (`< 90%` paved), RideCheck also fetches a **route-dependent mud profile** across 3–6 segments along your GPX track (7-day weighted rainfall, ET₀, and `0–9 cm` soil moisture per segment) to highlight the muddiest section.
- **☕ Coffee & Water near Midpoint**: Click **🔍 Find coffee & drinking water** inside GPX Route Check to search OpenStreetMap (via `/api/pois`, 7-day Edge cache) for cafes, bakeries, and drinking-water points around **30–70% of your route**. Pins appear directly on the GPX map with instant hover popups; clicking any item zooms the map straight onto that stop alongside your GPX track.

### 6. Installing as a PWA (App)
- **Android (Chrome/Edge)**: Tap **⬇ Install** in the top bar, or open the browser menu → *Add to Home screen / Install app*.
- **iOS (Safari)**: Tap the **Share** button → *Add to Home Screen*.
- **Desktop (Chrome/Edge)**: Click **⬇ Install** in the top bar or the install icon in the address bar.

---

## 🏗️ Architecture

RideCheck PWA uses a **hybrid serverless architecture** designed to run on the **Cloudflare Workers Free Tier**:

```text
Browser (PWA: public/index.html + public/theme.js + public/app.js + public/engine.js)
 ├── Direct fetch (user's IP) ──▶ Open-Meteo Forecast (4 models + minutely_15)
 ├── Direct fetch (user's IP) ──▶ Open-Meteo Air Quality & Pollen
 ├── Direct fetch (user's IP) ──▶ Open-Meteo Geocoding
 ├── Direct fetch (user's IP) ──▶ OpenStreetMap Map Tiles (GPX modal)
 └── Same-origin /api/*       ──▶ Cloudflare Worker (src/index.ts)
                                   ├── /api/buienradar  ──▶ Buienradar 5-min radar (BE/NL, optional)
                                   ├── /api/kmi-obs     ──▶ KMI/RMI AWS hourly ground stations (Belgium, 10 min cache)
                                   ├── /api/reverse     ──▶ Nominatim reverse geocoding
                                   ├── /api/surface     ──▶ Valhalla OSM surface map-matching
                                   ├── /api/pois        ──▶ Overpass OSM midpoint cafes, bakeries & drinking water (7d cache)
                                   └── /api/health      ──▶ Health check
```

- **No database required**: Per-user location, preferences, and 15-minute weather cache live in `localStorage`, and static assets are cached by the Service Worker (`public/sw.js`).
- **Zero-cost static hosting**: Static PWA assets are served via Cloudflare Workers Static Assets (`wrangler.jsonc`).
- **Source file overview**: See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) ([Nederlands](docs/ARCHITECTURE.nl.md)) for a file-by-file breakdown of the repository.
- **Scoring methodology**: See [`docs/SCORING.md`](docs/SCORING.md) ([Nederlands](docs/SCORING.nl.md)) for the exact formulas behind the Mud Index, Offroad/Onroad scores, multi-model consensus, and tailwind advisor.

---

## 🔒 Security & Privacy

RideCheck is built with privacy and defense-in-depth from the ground up:

- **Privacy by Design**: No accounts, no cookies, no ads, and no cross-site tracking. Uploaded GPX files are parsed locally (max. 15 MB, 100,000 track/route points). Surface analysis is opt-in: it sends up to 250 sampled route coordinates to Valhalla via Cloudflare, not the complete file. The preference is stored in browser localStorage, which also holds location/settings and cached weather payloads. Location-based weather, map tiles, reverse geocoding and optional POI lookup may still disclose coordinates or map areas to their respective providers. Cloudflare query-string redaction is enabled; this does not guarantee that upstream providers never log requests. Reverse geocoding sends only three-decimal coordinates and returns no coordinate fields. Surface cache keys use SHA-256 of route geometry (24-hour cache for successful analysis), not raw routes.
- **Transport & DNS Security**: Enforced **HTTPS / TLS 1.3**, **1-year HSTS**, **DNSSEC**, **CAA**, and **RPKI** (**100% score on [Internet.nl](https://internet.nl/)**).
- **Strict Browser Hardening**: Zero inline `<script>` blocks (`public/theme.js`, `public/app.js`, `public/engine.js`) with a strict `Content-Security-Policy` (`object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy` (**A+ on Mozilla HTTP Observatory & SecurityHeaders.com**).
- **Minimal Attack Surface**: Read-only (`GET`-only) `/api/*` proxy with same-origin enforcement (`Origin` / `Sec-Fetch-Site`), per-IP rate limiting plus a per-provider budget for expensive calls, strict decoded geometry validation, bounded upstream response bodies and deadlines, zero runtime npm dependencies, and a [`/.well-known/security.txt`](public/.well-known/security.txt) contact.

---

## 🚀 Self-Hosting & Deployment

### Option 1: Cloudflare Workers Git Integration (Recommended)
1. Fork or clone this repository.
2. In the **Cloudflare Dashboard**, go to **Workers & Pages → Create → Import a repository**.
3. Select your repository and configure:
   - **Root directory**: *(leave empty)*
   - **Build command**: *(leave empty)*
   - **Deploy command**: `npx wrangler deploy`
4. Update `"routes"` in `wrangler.jsonc` to your own domain (or remove `"routes"` to use your free `*.workers.dev` subdomain).
5. Click **Deploy**.

### Option 2: Local Development & CLI Deploy
Requires Node.js 18+ and a Cloudflare account:

```bash
npm install
npm test         # Run the automated test suite
npm run dev      # Local dev server via Wrangler
npm run deploy   # Deploy to Cloudflare Workers
```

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

### Disclaimer
RideCheck provides automated weather, mud, wind, and route estimates for **informational purposes only**. Weather and trail/road conditions can change rapidly and may differ from model predictions (including ice, flooding, storms, or fallen trees). Always use your own judgment and verify local conditions before riding. Provided "as is", without warranty of any kind, in accordance with the MIT License.

### Acknowledgments
Parts of the codebase and documentation were developed with AI assistance using the **Gemini Neon** model.

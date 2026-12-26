# Repository Structure & File Overview

🌐 **Nederlands:** [ARCHITECTURE.nl.md](ARCHITECTURE.nl.md) · [README (EN)](../README.md)

This repository (`foobar66/RideCheck-PWA`) is intentionally compact and zero-framework. It is organized into three parts: the **Cloudflare Worker proxy & config**, the **browser-side PWA**, and **documentation, tests & licensing**.

---

## 1. Cloudflare Worker (Backend Proxy & Hosting)

| File | Purpose |
| --- | --- |
| [`src/index.ts`](../src/index.ts) | Cloudflare Worker entrypoint. Serves static PWA assets from `public/` and exposes lightweight, method-restricted (`POST` on `/api/surface` with JSON body; `GET` on all other endpoints), origin/Sec-Fetch-Site-checked, rate-limited proxy endpoints (`/api/buienradar`, `/api/kmi-obs`, `/api/metar` for Benelux/border airport METAR present-weather with 10-min cache per ICAO, `/api/reverse`, `/api/surface` with 250-point polyline6 & per-surface km breakdown, `/api/pois` for Overpass midpoint cafes/bakeries/drinking water with 7-day cache) plus `/api/health`, with Cloudflare Edge Caching (`caches.default`). |
| [`wrangler.jsonc`](../wrangler.jsonc) | Cloudflare Workers configuration: Worker name (`ridecheck-pwa`), static assets directory (`./public`), custom domain route, `workers_dev: false`, rate-limiter bindings (`API_LIMITER`, `SURFACE_LIMITER`), observability (logs with `redact_query_string: true` & traces), and the `ENABLE_BUIENRADAR` feature flag. |
| [`package.json`](../package.json) | Project metadata (MIT license, repository/homepage links), `test` script (`node --test tests/*.test.mjs`), and `wrangler` devDependency with `dev` / `deploy` scripts for Cloudflare Git Builds. |

---

## 2. PWA Frontend (Runs in the User's Browser)

| File | Purpose |
| --- | --- |
| [`public/index.html`](../public/index.html) | Semantic HTML shell and CSS styles (dark & light mode) with **zero inline `<script>` blocks** for strict CSP compliance. |
| [`public/theme.js`](../public/theme.js) | Tiny render-blocking bootstrap script loaded in `<head>` that applies the saved light/dark theme before first paint (prevents flash of wrong theme without inline JS). |
| [`public/app.js`](../public/app.js) | Complete interactive UI logic: dashboard, hourly timeline (`1h–8h`), best ride windows, mud trend, wind/tailwind compass + Beaufort scale, collapsible air quality/pollen, clothing/gear/nutrition advice, Smart Ride Planner, GPX Route Check (interactive OpenStreetMap with wind arrows, elevation profile, grayscale Road Surface Types card, mud risk by surface, 5/10/20 km wind segments, route mud profile, reverse route & Top 3 departure times), location search/GPS, multi-language switcher (EN/NL built-in + FR/DE/ES), and per-user `localStorage` caching. |
| [`public/engine.js`](../public/engine.js) | Client-side weather & scoring engine. Fetches Open-Meteo multi-model forecasts (European 4-model ensemble in Europe; NOAA GFS/HRRR + ICON Global + ECMWF + GEM outside Europe), 7-day precipitation history, `0–9 cm` multi-layer soil moisture, air quality & pollen, 15-minute/Buienradar nowcasts, KMI/RMI ground observations, airport METAR present-weather observations, and geocoding directly from the user's browser; computes consensus, mud index, wind/tailwind advice, and 1–8h offroad/onroad ride scores in the location's local timezone. |
| [`public/i18n/*.json`](../public/i18n/) | JSON translation dictionaries for French (`fr.json`), German (`de.json`), and Spanish (`es.json`); English and Dutch are built into `public/app.js`. |
| [`public/sw.js`](../public/sw.js) | Service Worker that caches static PWA assets for fast startup and offline fallback while keeping `/api/*` network-only. |
| [`public/_headers`](../public/_headers) | Cloudflare Workers Static Assets security headers (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`). |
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
| [`tests/*.test.mjs`](../tests/), [`tests/_helpers.mjs`](../tests/_helpers.mjs) | Automated Node.js test suite (`npm test`, 503 tests): mud parity, 2,000-window Onroad parity, KMI & METAR calibration, GPX route reversal, i18n coverage, runtime/DOM integration regressions, and frontend/CSP/UI invariants, plus shared test helpers. |
| [`SECURITY.md`](../SECURITY.md), [`.github/`](../.github/) | Vulnerability reporting policy, weekly Dependabot config, and OpenSSF Scorecard workflow. |
| [`docs/screenshots/`](screenshots/) | The Dutch README uses the screenshots with the `-nl` suffix. The English README uses the other screenshots. |
| [`LICENSE`](../LICENSE) | Open-source MIT License text. |
| [`.gitignore`](../.gitignore) | Excludes `node_modules/`, `.wrangler/`, and `dist/` from Git. |

## Optional Web Application Firewall

The public site uses a custom Cloudflare WAF rule configured separately from [`wrangler.jsonc`](../wrangler.jsonc). Deploying the Worker does not create this rule.

To apply the same checks, scope the rule to your RideCheck hostname and exclude Cloudflare’s `/cdn-cgi/` paths. Allow `GET` and `HEAD` on listed paths and `POST` only on `/api/surface`. Block other requests. The Worker still enforces the method required by each API endpoint.

Include the app’s static files, translations under `/i18n/`, `/.well-known/security.txt` and API routes in the allowed paths. Update the list before deploying new files or routes.

## API abuse protection

The `NOMINATIM_GATE` SQLite Durable Object uses a single named instance for globally serialised Nominatim calls (at least one second between completion and the next request), a persistent crash lease and a bounded ten-minute in-memory result cache. Missing/failed bindings return the uncached coordinate fallback. The first deployment requires the `v1` Durable Object migration. `API_LIMITER` (60/min per IP on `/api/*` except `/api/health`) and `SURFACE_LIMITER` (10/min per IP on `/api/surface` and `/api/pois`) fail closed with HTTP 503 if a required binding is missing. Valhalla and Overpass each have a separate `UPSTREAM_LIMITER` budget (60 upstream calls/minute per IP) that also fails closed when unconfigured. Because Cloudflare Rate Limiting counters are evaluated per datacenter (PoP) rather than globally, these limits are best-effort per PoP rather than a strict worldwide cap. Surface accepts up to 250 polyline6 points (80 legacy points), 12 segments, 300 km per jump and 2,000 km total; total upstream deadlines are 20 s for surface and 18 s for POIs. Upstream bodies are streamed and byte-limited. The public PWA explains data sharing before file selection and starts surface analysis automatically after reading a valid GPX file.

PR previews use independent rate-limit namespace IDs and automatically isolated Durable Object storage. They disable Nominatim via `ENABLE_NOMINATIM=0` so public preview URLs cannot exceed the production-wide provider limit. The preview reverse endpoint returns an uncached coordinate fallback.

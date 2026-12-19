# Repository Structure & File Overview

This repository (`foobar66/RideCheck-PWA`) is intentionally compact and zero-framework. It is organized into three parts: the **Cloudflare Worker proxy & config**, the **browser-side PWA**, and **documentation & licensing**.

---

## 1. Cloudflare Worker (Backend Proxy & Hosting)

| File | Purpose |
| --- | --- |
| [`src/index.ts`](../src/index.ts) | Cloudflare Worker entrypoint. Serves static PWA assets from `public/` and exposes three lightweight, origin-checked proxy endpoints (`/api/buienradar`, `/api/reverse`, `/api/surface` with 250-point polyline6 & per-surface km breakdown) plus `/api/health`, with Cloudflare Edge Caching (`caches.default`). |
| [`wrangler.jsonc`](../wrangler.jsonc) | Cloudflare Workers configuration: Worker name (`ridecheck-pwa`), static assets directory (`./public`), custom domain route, observability (logs & traces), and the `ENABLE_BUIENRADAR` feature flag. |
| [`package.json`](../package.json) | Project metadata (MIT license, repository/homepage links) and `wrangler` devDependency with `dev` / `deploy` scripts for Cloudflare Git Builds. |

---

## 2. PWA Frontend (Runs in the User's Browser)

| File | Purpose |
| --- | --- |
| [`public/engine.js`](../public/engine.js) | Client-side weather & scoring engine. Fetches Open-Meteo multi-model forecasts (European 4-model ensemble in Europe; NOAA GFS/HRRR + ICON Global + ECMWF + GEM outside Europe), 7-day precipitation history, `0–9 cm` multi-layer soil moisture, air quality & pollen, 15-minute/Buienradar nowcasts, and geocoding directly from the user's browser; computes consensus, mud index, wind/tailwind advice, and 1–8h offroad/onroad ride scores in the location's local timezone. |
| [`public/index.html`](../public/index.html) | Complete single-file UI (HTML, CSS, and interactive JS): dashboard, hourly timeline (`1h–8h`), best ride windows, mud trend, wind/tailwind compass, collapsible air quality/pollen, clothing/gear/nutrition advice, Smart Ride Planner, GPX Route Check (interactive OpenStreetMap with wind arrows, elevation profile, grayscale Road Surface Types card, 5/10/20 km wind segments, route mud profile & Top 3 departure times), location search/GPS, multi-language switcher (EN/NL/FR/DE/ES), and per-user `localStorage` caching. |
| [`public/i18n/*.json`](../public/i18n/) | JSON translation dictionaries for French (`fr.json`), German (`de.json`), and Spanish (`es.json`); English and Dutch are built into `index.html`. |
| [`public/sw.js`](../public/sw.js) | Service Worker that caches static PWA assets for fast startup and offline fallback while keeping `/api/*` network-only. |
| [`public/manifest.json`](../public/manifest.json) | Web App Manifest (app name, theme colors, icons, `standalone` display mode) enabling installation on Android, iOS, and desktop. |
| [`public/icon-192.png`](../public/icon-192.png), [`public/icon-512.png`](../public/icon-512.png) | App icons used for PWA installation and home screen shortcuts. |

---

## 3. Documentation, License & Git

| File | Purpose |
| --- | --- |
| [`README.md`](../README.md) | Main project overview, live app link, screenshots, user guide, deployment instructions, and third-party data attributions / legal notices. |
| [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) | This repository structure and file reference page. |
| [`docs/SCORING.md`](SCORING.md) | Detailed breakdown of the Mud Index, Offroad/Onroad scoring formulas, multi-model consensus, and wind/tailwind logic. |
| [`docs/screenshots/*.jpg`](screenshots/) | Application screenshots embedded in the README (`dashboard.jpg`, `ride-planner.jpg`, `gpx-map-elevation.jpg`, `gpx-analysis.jpg`). |
| [`LICENSE`](../LICENSE) | Open-source MIT License text. |
| [`.gitignore`](../.gitignore) | Excludes `node_modules/`, `.wrangler/`, and `dist/` from Git. |

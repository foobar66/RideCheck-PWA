# Repository-structuur & Bestandsoverzicht

🌐 **English:** [ARCHITECTURE.md](ARCHITECTURE.md) · [README (NL)](../README.nl.md)

Deze repository (`foobar66/RideCheck-PWA`) is bewust compact en zonder frameworks opgebouwd. Ze bestaat uit drie delen: de **Cloudflare Worker-proxy & configuratie**, de **browser-PWA** en **documentatie & licentie**.

---

## 1. Cloudflare Worker (Backend-proxy & Hosting)

| Bestand | Doel |
| --- | --- |
| [`src/index.ts`](../src/index.ts) | Entrypoint van de Cloudflare Worker. Serveert de statische PWA-bestanden uit `public/` en biedt lichte, origin-gecontroleerde proxy-endpoints (`/api/buienradar`, `/api/kmi-obs`, `/api/reverse`, `/api/surface` met 250-punts polyline6 & wegdekverdeling per km) plus `/api/health`, met Cloudflare Edge Caching (`caches.default`). |
| [`wrangler.jsonc`](../wrangler.jsonc) | Cloudflare Workers-configuratie: Worker-naam (`ridecheck-pwa`), statische assets-map (`./public`), domeinroute, observability (logs & traces) en de `ENABLE_BUIENRADAR`-flag. |
| [`package.json`](../package.json) | Projectmetadata (MIT-licentie, links), `test`-script (`node --test tests/*.test.mjs`) en `wrangler` devDependency met `dev` / `deploy`-scripts voor Cloudflare Git Builds. |

---

## 2. PWA Frontend (draait in de browser van de gebruiker)

| Bestand | Doel |
| --- | --- |
| [`public/engine.js`](../public/engine.js) | Client-side weer- & scoring-engine. Haalt Open-Meteo multi-model voorspellingen (Europees 4-model-ensemble in Europa; NOAA GFS/HRRR + ICON Global + ECMWF + GEM buiten Europa), 7-daagse neerslaghistoriek, `0–9 cm` bodemvocht, luchtkwaliteit & pollen, 15-min/Buienradar nowcasts, KMI-grondmetingen en geocoding op; berekent consensus, modder-index, wind-/rugwindadvies en 1–8u offroad/onroad-scores in de lokale tijdzone. |
| [`public/index.html`](../public/index.html) | Volledige single-file UI (HTML, CSS en interactieve JS): dashboard, uurlijkse tijdlijn (`1u–8u`), beste fietsmomenten, moddertrend, wind-/rugwindkompas + Beaufort-tabel, uitklapbare luchtkwaliteit/pollen, kleding-/uitrustings-/voedingsadvies, Slimme ritplanner, GPX Route Check (interactieve OpenStreetMap met windpijlen, hoogteprofiel, wegdektypes, moddergevoeligheid per wegdek, 5/10/20 km windsegmenten, modderprofiel langs de route & Top 3 vertrekmomenten), locatiezoeker/GPS, taalkiezer (NL/EN/FR/DE/ES), donkere/lichte modus en lokale `localStorage`-cache. |
| [`public/i18n/*.json`](../public/i18n/) | JSON-vertaalbestanden voor Frans (`fr.json`), Duits (`de.json`) en Spaans (`es.json`); Nederlands en Engels zitten rechtstreeks in `index.html`. |
| [`public/sw.js`](../public/sw.js) | Service Worker die statische PWA-bestanden cachet voor snelle opstart en offline fallback, terwijl `/api/*` altijd via het netwerk gaat. |
| [`public/manifest.json`](../public/manifest.json) | Web App Manifest (app-naam, themakleuren, iconen, `standalone`-weergave) voor installatie op Android, iOS en desktop. |
| [`public/icon-192.png`](../public/icon-192.png), [`public/icon-512.png`](../public/icon-512.png) | App-iconen voor PWA-installatie en snelkoppelingen op het startscherm. |

---

## 3. Documentatie, Tests & Licentie

| Bestand | Doel |
| --- | --- |
| [`README.md`](../README.md) / [`README.nl.md`](../README.nl.md) | Hoofdoverzicht, live app-link, screenshots, gebruikershandleiding, deploy-instructies en bronvermeldingen (Engels en Nederlands). |
| [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) / [`docs/ARCHITECTURE.nl.md`](ARCHITECTURE.nl.md) | Dit overzicht van de repository-structuur en bestanden. |
| [`docs/SCORING.md`](SCORING.md) / [`docs/SCORING.nl.md`](SCORING.nl.md) | Gedetailleerde uitleg van de Modder-Index, Offroad/Onroad-formules, multi-model consensus en wind-/rugwindlogica. |
| [`tests/*.test.mjs`](../tests/) | Geautomatiseerde Node.js test suite (modder-pariteit, 2.000-venster Onroad-pariteit, GPX-omkering, i18n-validatie en UI-checks). |
| [`docs/screenshots/`](screenshots/) | Screenshots gebruikt in de README. |
| [`LICENSE`](../LICENSE) | Open-source MIT-licentietekst. |
| [`.gitignore`](../.gitignore) | Sluit `node_modules/`, `.wrangler/` en `dist/` uit van Git. |

# RideCheck PWA

Publieke, serverloze PWA-versie van **RideCheck** (Modder, Wind & Fietsweer) op **Cloudflare Workers + Static Assets** (€0 Free tier).

## Architectuur (Hybride)
- **Browser (`public/engine.js`)**: haalt rechtstreeks Open-Meteo multi-model weerdata (`knmi_seamless`, `meteofrance_seamless`, `icon_eu`, `ecmwf_ifs025`), luchtkwaliteit/pollen en geocoding op en berekent lokaal de modder-index, windadvies en offroad/onroad-fietsscores. Locatie en weercache worden per gebruiker opgeslagen in `localStorage`.
- **Cloudflare Worker (`src/index.ts`)**: serveert de statische PWA uit `public/` en biedt een lichte proxy voor:
  - `GET /api/buienradar?lat=...&lon=...` (live 2-uurs neerslagradar voor BE/NL, met automatische fallback naar Open-Meteo `minutely_15`)
  - `GET /api/reverse?lat=...&lon=...` (Nominatim reverse geocoding)
  - `GET /api/surface?pts=...` (Valhalla OSM wegdekanalyse voor GPX Route Check)
  - `GET /api/health`

## Deploy op Cloudflare Workers (Git-integratie)
1. Ga naar **Cloudflare Dashboard → Workers & Pages → Create → Import a repository**.
2. Selecteer deze repository (`foobar66/RideCheck-PWA`).
3. Laat **Root directory** en **Build command** leeg, en gebruik als **Deploy command**:
   ```
   npx wrangler deploy
   ```
4. Klik op **Deploy**.

# 🚴 RideCheck PWA

[![Live App](https://img.shields.io/badge/Live%20App-ridecheck.foobar66.com-22c55e?style=flat-square)](https://ridecheck.foobar66.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![Cloudflare Workers](https://img.shields.io/badge/Hosted%20on-Cloudflare%20Workers-F38020?style=flat-square)](https://workers.cloudflare.com/)

🌐 **English:** [README.md](README.md) · [Scoring (EN)](docs/SCORING.md) · [Architecture (EN)](docs/ARCHITECTURE.md)

**RideCheck** is een open-source Progressive Web App (PWA) voor gravel-, MTB- en wielrenners. De app combineert multi-model weersvoorspellingen, een fysieke modder-index, rugwind-geoptimaliseerd vertrekadvies, luchtkwaliteit & pollen, kleding-/uitrustingstips en een interactieve **GPX Route Check** — rechtstreeks in je browser met een lichte Cloudflare Worker-proxy.

👉 **Probeer live:** **[https://ridecheck.foobar66.com](https://ridecheck.foobar66.com)** *(beschikbaar in het Nederlands, Engels, Frans, Duits & Spaans — automatisch herkend uit je browser)*

> **Waarom RideCheck?** De meeste fietsweer-apps die GPX-routes en wind grondig analyseren (zoals *Epic Ride Weather* of *MyWindsock*) zitten achter een betaald abonnement — en vrijwel geen enkele combineert een **fysieke modder-index** (bodemvocht, verdamping, 7-daagse gewogen neerslag & grondsoort), **4-model weerconsensus**, **OSM-wegdekanalyse** en **rugwind- & kledingadvies** op één plek.  
> RideCheck is volledig gratis én vrij (MIT-licentie, geen accounts, geen gebruikerstracking, geen betaalmuur en geen advertenties). Je voorkeuren en persoonlijke weercache worden lokaal in je browser opgeslagen. Locatie- en routecoördinaten worden alleen met externe dataproviders gedeeld voor zover nodig om de app te laten werken. GPX-wegdekanalyse gebeurt enkel met jouw toestemming. Geloof je het niet? Lees de broncode ;-)

---

## ✨ Functies

- **Multi-Model Weerconsensus (wereldwijd)**: Kiest automatisch het beste 4-model-ensemble voor jouw regio via Open-Meteo — **KNMI HARMONIE, Météo-France AROME, DWD ICON-EU & ECMWF IFS** in Europa, en **NOAA GFS, DWD ICON Global, ECMWF IFS & GEM** buiten Europa — plus live 5-minuten radar-nowcast (Buienradar in BE/NL, Open-Meteo 15-min nowcast wereldwijd), officiële **KMI-grondmetingen** in België en automatische lokale tijdzone.
- **Aparte Offroad- & Onroad-scores (0–100)**:
  - **Offroad / Gravel**: Fysieke modder-index op basis van **7-daagse gewogen neerslag** (met koude/lage-ET₀ winterpersistentie voor dagen 4–7), **meerlaags bodemvocht (`0–1 / 1–3 / 3–9 cm`)**, FAO ET₀-verdamping, aanhoudende natte uren, vorst en opdooi-detectie.
  - **Onroad / Wegfiets**: Asfalt-droogmodel met zonnestraling, wind, temperatuur, luchtvochtigheid (incl. verzadigde koude lucht ≥ 93% RV), recente 3u/6u/12u/24u regen, expliciete motregencodes (WMO `51–57`), mistzicht en model-onzekerheid.
- **Wind- & Rugwindadviseur**: Berekent de optimale vertrekrichting zodat je tegen de wind in vertrekt en met rugwind terugkeert, inclusief winddraai- en windstootwaarschuwingen én de volledige **Schaal van Beaufort**.
- **Slimme ritplanner**: Vindt de beste ritvensters voor vandaag, morgen, overmorgen, het weekend of de komende 5 dagen voor je gekozen rittype en ritduur (**1u–8u**).
- **Ritbriefing**: Directe samenvatting van 2 zinnen bovenaan het dashboard voor elke locatie wereldwijd (in alle 5 talen), met de actuele wegdek- en moddercondities, vergelijking met morgen, het beste ritvenster en de aanbevolen vertrekrichting met ankerplaatsen voor rugwind terug.
- **GPX Route Check**: Sleep een `.gpx`-bestand om afstand, hoogteprofiel, **250-punts OSM/Valhalla-wegdekanalyse** (*Wegdektypes* met km & % per type, automatische omschakeling naar Wegfiets bij `≥ 90%` verhard, én **Moddergevoeligheid per wegdek**), **windpijlen** op de OpenStreetMap-kaart, instelbare **5 km / 10 km / 20 km** wind- & klimsegmenten, **route-afhankelijk modderprofiel**, **koffie- & drinkwaterpunten rond halverwege** (op aanvraag via OSM, met pins, hover-popup & klik-om-in-te-zoomen op de GPX-kaart), **Top 3 beste vertrekmomenten** en meerdaagse geschiktheid te bekijken.
- **Kleding-, Uitrustings- & Voedingsadvies**: Automatisch afgestemd op gevoelstemperatuur (incl. laagjestip bij ≥ 5°C temperatuurschommeling), regen, duisternis, modder en ritduur (ook voor lange dagtochten van 5u–8u).
- **Interactieve Bandendruk-gids**: Klik op **🛞 Bandendruk ↗** onder *Uitrusting* voor tabellen (**voor / achter in bar**, **50–90 kg**) voor Koersfiets (`25 / 28 / 30 mm`), Gravel 700c (`40 / 45 / 50 mm`) en 29" MTB (`2.25" / 2.35" / 2.40"`), automatisch aangepast aan de wegdekstatus, regen en modder-index van het gekozen rijslot met extra correctietips.
- **Luchtkwaliteit (EAQI) & Pollen**: Compacte velden op het dashboard (klik op *Luchtkwaliteit* of *Pollen* voor PM2.5, PM10, O₃ wereldwijd en 5 pollensoorten in Europa).
- **Installeerbare PWA & Offline fallback**: Installeerbaar op Android, iOS en desktop, met lokale `localStorage`-cache en zonder account of tracking.
- **Donkere & Lichte modus (Dark/Light Mode)**: Directe themaknop in de header (opgeslagen in `localStorage`) met contrastrijke kleuren voor zowel donker als fel daglicht.
- **Persoonlijke weergrenzen (`⚙️`)**: Instelbare voorkeuren (presets *Mooi-weerfietser*, *Allround*, *Doorrijder*; max. regen, motregen toegestaan, min. gevoelstemperatuur, max. wind in Bft, max. modderscore en alleen daglicht) opgeslagen in `localStorage`. Toont een persoonlijke badge op het hoofdscherm en in GPX Check; de objectieve 0–100 score en veiligheidswaarschuwingen blijven onveranderd.

---

## 📸 Screenshots

### Hoofdscherm
*Uurlijkse offroad- & onroad-scores, beste fietsmomenten, multi-model neerslag, moddertrend, wind-/rugwindkompas, kleding- & uitrustingsadvies en 5-daags overzicht.*

![RideCheck Dashboard](docs/screenshots/dashboard.jpg)

### Slimme ritplanner
*Rangschik de beste komende ritvensters op rittype (Offroad/Gravel, Onroad of Beste keuze), duur (1u–8u) en periode.*

![Slimme ritplanner](docs/screenshots/ride-planner.png)

### GPX Route Check — Kaart & Hoogteprofiel
*Interactieve OpenStreetMap-weergave met windrichtingspijlen, hoogteprofiel en klim-/tegenwind-/rugwindmarkeringen.*

![GPX Route Check Kaart en Hoogteprofiel](docs/screenshots/gpx-map-elevation.jpg)

### GPX Route Check — Ondergrond, Wind & Meerdaagse Analyse
*Wegdektypes-verdeling, modderprofiel langs de route, instelbare 5/10/20 km windanalyse, timing-/kledingtips en 5-daagse geschiktheid.*

![GPX Route Check Analyse](docs/screenshots/gpx-analysis.jpg)

---

## 📖 Gebruikershandleiding

### 1. Locatie kiezen
- Klik op de **📍 locatieknop** bovenaan.
- Zoek eender welke stad of gemeente wereldwijd (via Open-Meteo Geocoding), of klik op **🎯 Huidige locatie gebruiken** voor je GPS-coördinaten.
- Je gekozen locatie en recente locaties worden lokaal in je browser (`localStorage`) bewaard.

### 2. Taal wisselen (NL / EN / FR / DE / ES)
- RideCheck herkent bij het eerste bezoek automatisch je browsertaal (**Nederlands, Engels, Frans, Duits of Spaans**).
- Je kunt op elk moment wisselen via de taalkiezer bovenaan.

### 3. Tijdlijn & scores lezen
- Kies je **ritduur (`1u` tot `8u`)** rechts naast de tijdlijn.
- Elk uurblokje toont onderaan twee scores:
  - **Links (🌲)**: Offroad / Gravel score (`0–100`)
  - **Rechts (🛣️)**: Onroad / Wegfiets score (`0–100`)
- Klik op een uur (of op **Kies dit moment** in de bovenste balk) om de volledige voorspelling, modder-index, windkompas en kleding-/uitrustingsadvies voor dat venster te zien.
- Klik op **Uitleg ↗** bij Offroad of Onroad voor de volledige berekening per factor en de kwalificatieschaal; klik op **Luchtkwaliteit** of **Pollen** voor de detailwaarden, en op **🛞 Bandendruk ↗** onder **Uitrusting** voor de 3 bandendruktabellen (Koersfiets, Gravel, MTB 29") aangepast aan het gekozen rijslot.

### 4. Slimme ritplanner gebruiken
- Klik op **🎯 Plan rit** bovenaan.
- Kies **Beste keuze**, **Offroad / Gravel** of **Onroad / Weg**, selecteer je ritduur (`1u–8u`) en periode (*Vandaag, Morgen, Overmorgen, Weekend, 5 dagen*).
- Klik op een voorgesteld moment om er op het hoofdscherm rechtstreeks naartoe te springen.

### 5. Een GPX-route analyseren
- Klik op **🗺️ GPX Check** bovenaan en kies (of sleep) een `.gpx`-bestand.
- **Automatische startlocatie-sync**: start je GPX meer dan **15 km** van je huidige locatie, dan schakelt RideCheck automatisch over naar de startplaats van de GPX (via `/api/reverse`) zodat weer, wind en modder exact bij de route horen.
- Kies je fietsprofiel (**Gravel**, **MTB** of **Wegfiets**), vertrekuur, of klik op **🔄 Route omkeren** om de lus in omgekeerde richting te evalueren (tegenwind ↔ rugwind, klimmen en moddersegmenten worden direct omgekeerd zonder extra API-calls).
- Als je **Wegdekanalyse** inschakelt (standaard uit), stuurt RideCheck maximaal 250 routepunten naar `/api/surface` (OpenStreetMap/Valhalla):
  - Onder het **Hoogteprofiel** toont **🛣️ Wegdektypes (OSM)** de exacte afstand (`km` & `%`) per wegdektype.
  - In **🟤 Ondergrond & Modder** combineert RideCheck de OSM-wegdektypes met de modder-index tot een balk **Moddergevoeligheid per wegdek (langs de route)** (**🟢 goede omstandigheden / 🟠 mogelijk modderig / 🔴 hoog risico op zware modder** in `km`).
  - Bij **`≥ 90%` verhard** schakelt RideCheck automatisch over op **Wegfiets** en toont asfalt-/opspattend-water-advies in plaats van het bosmodderprofiel.
- Voor onverharde Gravel- & MTB-routes berekent RideCheck ook het **Modderprofiel (langs de route)** over 3–6 segmenten om het modderigste stuk aan te wijzen.
- **☕ Koffie & water rond halverwege**: Klik in GPX Route Check op **🔍 Zoek koffie & drinkwater** om via OpenStreetMap (`/api/pois`, 7 dagen Edge-cache) cafés, bakkerijen en drinkwaterpunten rond **30–70% van de route** te vinden. De punten verschijnen als pins op de GPX-kaart met hover-popup; klikken op een naam zoomt direct in op dat punt mét je GPX-track zichtbaar.

### 6. Installeren als PWA (App)
- **Android (Chrome/Edge)**: Tik op **⬇ Installeer** bovenaan of browsermenu → *Toevoegen aan startscherm / App installeren*.
- **iOS (Safari)**: Tik op **Delen** → *Zet op beginscherm*.
- **Desktop (Chrome/Edge)**: Klik op **⬇ Installeer** bovenaan of op het installatie-icoon in de adresbalk.

---

## 🏗️ Architectuur & Documentatie

RideCheck PWA draait op een **hybride serverless architectuur** binnen de **Cloudflare Workers Free Tier**:

- **Overzicht van alle bestanden**: zie [`docs/ARCHITECTURE.nl.md`](docs/ARCHITECTURE.nl.md) *(Engels: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md))*.
- **Volledige scorings- & weermethodologie**: zie [`docs/SCORING.nl.md`](docs/SCORING.nl.md) *(Engels: [`docs/SCORING.md`](docs/SCORING.md))*.

---

## 🔒 Beveiliging & Privacy

RideCheck is van bij de basis ontworpen met focus op privacy en beveiliging:

- **Privacy by Design**: Geen accounts, geen cookies, geen advertenties en geen tracking. GPX-bestanden worden lokaal verwerkt (max. 15 MB, 100.000 track-/routepunten). Wegdekanalyse is opt-in: maximaal 250 gesamplede routepunten worden via Cloudflare naar Valhalla gestuurd, niet het volledige bestand. De voorkeur wordt opgeslagen in localStorage, net als locatie, instellingen en gecachete weerdata. Weerdata, kaarttegels, reverse geocoding en optionele POI-zoekopdrachten kunnen nog locatiegegevens of kaartgebieden met hun aanbieders delen. Cloudflare verbergt querystrings in Worker-logs; dit garandeert niet dat aanbieders zelf niets loggen. Reverse geocoding verstuurt enkel coördinaten op drie decimalen en retourneert geen coördinaatvelden. De wegdekcache gebruikt een SHA-256-sleutel van de routegeometrie (24 uur bij succes), niet de ruwe route.
- **Transport- & DNS-beveiliging**: Verplichte **HTTPS / TLS 1.3**, **HSTS (1 jaar)**, **DNSSEC**, **CAA** en **RPKI** (**100% score op [Internet.nl](https://internet.nl/)**).
- **Strikte Browser-hardening**: Geen inline `<script>`-blokken (`public/theme.js`, `public/app.js`, `public/engine.js`) met een strikte `Content-Security-Policy` (`object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` en `Permissions-Policy` (**A+ op Mozilla HTTP Observatory & SecurityHeaders.com**).
- **Minimaal aanvalsoppervlak**: Read-only (`GET`-only) `/api/*`-proxy met same-origin controle (`Origin` / `Sec-Fetch-Site`), per-IP rate limiting plus een budget per aanbieder voor zware calls, strikte geometrievalidatie, begrensde upstream-antwoorden en deadlines, nul runtime npm-dependencies en een [`/.well-known/security.txt`](public/.well-known/security.txt)-meldpunt.

---

## 🚀 Zelf hosten & deployen

### Optie 1: Cloudflare Workers Git-integratie (aanbevolen)
1. Fork of clone deze repository.
2. Ga in het **Cloudflare Dashboard** naar **Workers & Pages → Create → Import a repository**.
3. Kies je repository:
   - **Root directory**: *(leeg laten)*
   - **Build command**: *(leeg laten)*
   - **Deploy command**: `npx wrangler deploy`
4. Pas `"routes"` in `wrangler.jsonc` aan naar je eigen domein (of verwijder `"routes"` om je gratis `*.workers.dev`-subdomein te gebruiken).
5. Klik op **Deploy**.

### Optie 2: Lokaal ontwikkelen & CLI-deploy
Vereist Node.js 18+ en een Cloudflare-account:

```bash
npm install
npm test         # Draai de volledige test suite
npm run dev      # Lokale dev-server via Wrangler
npm run deploy   # Deploy naar Cloudflare Workers
```

---

## 💬 Feedback, ideeën & bijdragen

Feedback, bugmeldingen en ideeën zijn heel welkom (in het **Nederlands of Engels**)!

- **💡 Idee of feedback delen:** [Dien een feature request in](https://github.com/foobar66/RideCheck-PWA/issues/new?template=feature_request.yml) of praat mee via [GitHub Discussions](https://github.com/foobar66/RideCheck-PWA/discussions)
- **🐛 Bug melden:** [Open een bugrapport](https://github.com/foobar66/RideCheck-PWA/issues/new?template=bug_report.yml)
- **📋 Openstaande feedback bekijken:** [Alle Issues](https://github.com/foobar66/RideCheck-PWA/issues)

---

## ⚖️ Licentie, databronnen & disclaimer

De broncode van RideCheck is open source onder de **[MIT-licentie](LICENSE)**. De live applicatie haalt data op bij externe diensten met hun eigen voorwaarden: **[Open-Meteo](https://open-meteo.com/)** (CC BY 4.0, gratis API enkel niet-commercieel), **[OpenStreetMap](https://www.openstreetmap.org/copyright)** (ODbL), **[Valhalla (FOSSGIS)](https://valhalla1.openstreetmap.de/)** (ODbL), **[Buienradar](https://www.buienradar.nl/)** (optioneel, niet-commercieel) en **[KMI / RMI België](https://opendata.meteo.be/)** (CC BY 4.0).

RideCheck biedt geautomatiseerde schattingen uitsluitend ter informatie; weers- en wegdekcondities (zoals ijzel, storm of omgewaaide bomen) kunnen snel veranderen. Beoordeel altijd zelf de situatie ter plaatse.


# 🚴 RideCheck PWA

[![Live App](https://img.shields.io/badge/Live%20App-ridecheck.foobar66.com-22c55e?style=flat-square)](https://ridecheck.foobar66.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![Cloudflare Workers](https://img.shields.io/badge/Hosted%20on-Cloudflare%20Workers-F38020?style=flat-square)](https://workers.cloudflare.com/)

🌐 **English:** [README.md](README.md) · [Scoring (EN)](docs/SCORING.md) · [Architecture (EN)](docs/ARCHITECTURE.md)

**RideCheck** is een open-source Progressive Web App (PWA) voor gravel-, MTB- en wielrenners. De app combineert multi-model weersvoorspellingen, een fysieke modder-index, rugwind-geoptimaliseerd vertrekadvies, luchtkwaliteit & pollen, kleding-/uitrustingstips en een interactieve **GPX Route Check** — rechtstreeks in je browser met een lichte Cloudflare Worker-proxy.

👉 **Probeer live:** **[https://ridecheck.foobar66.com](https://ridecheck.foobar66.com)** *(beschikbaar in het Nederlands, Engels, Frans, Duits & Spaans — automatisch herkend uit je browser)*

> **Waarom RideCheck?** De meeste fietsweer-apps die GPX-routes en wind grondig analyseren (zoals *Epic Ride Weather* of *MyWindsock*) zitten achter een betaald abonnement — en vrijwel geen enkele combineert een **fysieke modder-index** (bodemvocht, verdamping, 7-daagse gewogen neerslag & grondsoort), **4-model weerconsensus**, **OSM-wegdekanalyse** en **rugwind- & kledingadvies** op één plek.  
> RideCheck is volledig gratis én vrij (MIT-licentie, geen accounts, geen gebruikerstracking, geen betaalmuur en geen advertenties). Je voorkeuren en persoonlijke weercache worden lokaal in je browser opgeslagen. Locatie- en routecoördinaten worden alleen met externe dataproviders gedeeld voor zover nodig om de app te laten werken. Vóór je een GPX opent, zie je welke routegegevens RideCheck automatisch deelt. Geloof je het niet? Lees de broncode ;-)

---

## ✨ Functies

- **Multi-Model Weerconsensus (wereldwijd)**: Kiest automatisch het beste 4-model-ensemble voor jouw regio via Open-Meteo — **KNMI HARMONIE, Météo-France AROME, DWD ICON-EU & ECMWF IFS** in Europa, en **NOAA GFS, DWD ICON Global, ECMWF IFS & GEM** buiten Europa — plus live 5-minuten radar-nowcast (Buienradar in BE/NL, Open-Meteo 15-min nowcast wereldwijd), officiële **KMI-grondmetingen** in België, **luchthaven-METAR weerswaarnemingen** (fijne motregen-detectie in de Benelux/grensstreek) en automatische lokale tijdzone.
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

RideCheck v239 in Grimbergen. De GPX-beelden gebruiken een fictieve route met voorbeeldgegevens voor hoogte en wegdek.

### Welke fiets past bij het weer?

Voor dezelfde twee uur scoort de weg **90/100** en offroad **59/100**. De moddertrend helpt verklaren waarom er nog plassen op de paden liggen terwijl er geen regen wordt voorspeld.

![Hoofdscherm voor Grimbergen met vertrek om 09.00 uur, uurscores en vijfdaagse verwachting](docs/screenshots/dashboard-nl.jpg)

### Drie ritvensters vergelijken

Beide ritten op zondag scoren **99/100**. Kijk bij een gelijke score naar de windrij. Om 12.00 uur waait het iets minder hard. Tik op de kolomkop om dat ritvenster op het hoofdscherm te openen.

![Slimme ritplanner met twee vertrekuren op zondag en een warmere maandag met meer wind](docs/screenshots/ride-planner-table-nl.png)

### GPX · Een vertrekuur kiezen

De voorbeeldroute krijgt om 12.00 en 14.00 uur dezelfde routescore. Vertrek je om 12.00 uur, dan heb je **26%** van de afstand tegenwind. Om 14.00 uur is dat **29%**.

![Drie GPX-vertrekuren met routescore, neerslag, wind, temperatuur en daglicht](docs/screenshots/gpx-departures-nl.png)

### GPX · Klimmen op de kaart vinden

Zoek dezelfde symbolen op de kaart en in het hoogteprofiel. De raket geeft rugwind aan. Het windsymbool markeert een klim met tegenwind. Kaart © [OpenStreetMap-bijdragers](https://www.openstreetmap.org/copyright).

![Lus van 30,3 km bij Grimbergen met overeenkomstige windmarkeringen op de kaart en in het hoogteprofiel](docs/screenshots/gpx-map-elevation-nl.jpg)

### GPX · Wegdek en wind per segment

Deze voorbeeldroute is **93% verhard**. Lees de windtabel van boven naar beneden. Je begint met rugwind en krijgt op de terugweg tegenwind. Kies 5, 10 of 20 km om meer of minder detail te zien.

![Wegdekverdeling en windanalyse met rugwind op de eerste twee segmenten en tegenwind op de laatste twee](docs/screenshots/gpx-analysis-nl.jpg)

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
- Elke kolom is een vertrekmoment. Lees een rij van links naar rechts om bijvoorbeeld regen, wind of ondergrond te vergelijken. `=` betekent dat alle opties voor dat kenmerk gelijk zijn, `≠` dat minstens één optie afwijkt.
- Klik op een voorgesteld moment om er op het hoofdscherm rechtstreeks naartoe te springen.

### 5. Een GPX-route analyseren
- Klik bovenaan op **🗺️ GPX Check** en lees de melding over gegevensdeling. Zodra je een geldig `.gpx`-bestand kiest of naar het vak sleept, begint de online analyse. Wil je geen routegegevens delen? Open dan geen GPX-bestand.
- **Automatische startlocatie-sync**: start je GPX meer dan **15 km** van je huidige locatie, dan schakelt RideCheck automatisch over naar de startplaats van de GPX (via `/api/reverse`) zodat weer, wind en modder exact bij de route horen.
- Kies je fietsprofiel (**Gravel**, **MTB** of **Wegfiets**), vertrekuur, of klik op **🔄 Route omkeren** om de lus in omgekeerde richting te evalueren (tegenwind ↔ rugwind, klimmen en moddersegmenten worden direct omgekeerd zonder extra API-calls).
- Voor de automatische **wegdekanalyse** stuurt RideCheck de coördinaten van maximaal 250 routepunten via `/api/surface` naar Valhalla. Dit omvat de begin- en eindpunten van de gekozen segmenten. Bij korte routes kan dit de hele route zijn.
  - Onder het **Hoogteprofiel** toont **🛣️ Wegdektypes (OSM)** de exacte afstand (`km` & `%`) per wegdektype.
  - In **🟤 Ondergrond & Modder** combineert RideCheck de OSM-wegdektypes met de modder-index tot een balk **Moddergevoeligheid per wegdek (langs de route)** (**🟢 goede omstandigheden / 🟠 mogelijk modderig / 🔴 hoog risico op zware modder** in `km`).
  - Bij **`≥ 90%` verhard** schakelt RideCheck automatisch over op **Wegfiets** en toont asfalt-/opspattend-water-advies in plaats van het bosmodderprofiel.
- Vergelijk in **🏆 Beste vertrekuren voor deze route** maximaal drie opties voor de komende 72 uur. De algemene weerscore hoort bij het gekozen tijdvenster. De routescore verwerkt ook tegen- en rugwind langs je GPX en een extra daglichtcorrectie. Droge vensters krijgen een bonus bij het rangschikken. Tik op een kolomkop om de routeanalyse voor dat uur te zien.
- Voor onverharde Gravel- & MTB-routes berekent RideCheck ook het **Modderprofiel (langs de route)** over 3–6 segmenten om het modderigste stuk aan te wijzen.
- **☕ Koffie & water rond halverwege**: Klik in GPX Route Check op **🔍 Zoek koffie & drinkwater** om via OpenStreetMap (`/api/pois`, 7 dagen Edge-cache) cafés, bakkerijen en drinkwaterpunten rond **30–70% van de route** te vinden. De punten verschijnen als pins op de GPX-kaart met hover-popup; klikken op een naam zoomt direct in op dat punt mét je GPX-track zichtbaar.

### 6. Installeren als PWA (App)
- **Android (Chrome/Edge)**: Tik op **⬇ Installeer** bovenaan of browsermenu → *Toevoegen aan startscherm / App installeren*.
- **iOS (Safari)**: Tik op **Delen** → *Zet op beginscherm*.
- **Desktop (Chrome/Edge)**: Klik op **⬇ Installeer** bovenaan of op het installatie-icoon in de adresbalk.

### 7. Onderweg zonder verbinding

Open de app vóór vertrek online voor de gewenste locatie. Bij een gewone start kan RideCheck een voorspelling van minder dan 15 minuten oud meteen tonen. Mislukt het laden bij het openen, dan kan de app de laatst opgeslagen voorspelling herstellen als die hoogstens 24 uur geleden is bewaard, bij dezelfde locatie hoort, een compatibele gegevensindeling heeft en nog een vertrek tussen 07.00 en 17.00 uur bevat. Een GPX-startplaats die alleen voor de huidige sessie geldt, wordt niet voor later bewaard.

De offlinebanner blijft bij de opgeslagen voorspelling staan als je een ander uur kiest. Controleer het tijdstip **Bijgewerkt** om te zien hoe oud de voorspelling is. Tik weer op **Vernieuw** zodra je bereik hebt.

---

## 🏗️ Architectuur & Documentatie

RideCheck PWA draait op een **hybride serverless architectuur** binnen de **Cloudflare Workers Free Tier**:

- **Overzicht van alle bestanden**: zie [`docs/ARCHITECTURE.nl.md`](docs/ARCHITECTURE.nl.md) *(Engels: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md))*.
- **Volledige scorings- & weermethodologie**: zie [`docs/SCORING.nl.md`](docs/SCORING.nl.md) *(Engels: [`docs/SCORING.md`](docs/SCORING.md))*.

---

## 🔒 Beveiliging & Privacy

RideCheck is van bij de basis ontworpen met focus op privacy en beveiliging:

- **GPX en privacy** — Vóór het kiezen van een bestand toont de interface welke routegegevens met welke diensten worden gedeeld. Je browser leest het bestand lokaal (max. 15 MB, 100.000 track- of routepunten). Het bestand, de bestandsnaam en tijdstempels blijven op je toestel. De wegdekanalyse stuurt automatisch maximaal 250 routepunten in een `POST`-JSON-body naar `/api/surface` (als `POST` doorgestuurd naar Valhalla, niet in URL’s). Voor weer en modder gaan 3 tot 6 punten rechtstreeks naar Open-Meteo. OpenStreetMap ontvangt aanvragen voor het zichtbare kaartgebied. Beide diensten zien ook je IP-adres. Overpass ontvangt alleen een afgerond zoekgebied wanneer je koffie of drinkwater zoekt.
- **Startlocatie en opslag** — Bij een start op meer dan 15 km van de gekozen locatie haalt RideCheck ook het weer voor het startpunt op, maar enkel voor de huidige sessie (het startpunt wordt niet bewaard als recente locatie). De Worker kan de startcoördinaten op drie decimalen naar Nominatim sturen om de plaatsnaam te bepalen. De browser bewaart de actieve en recente locaties, voorkeuren en weergegevens in `localStorage`, en biedt een wisfunctie om opgeslagen locaties, weergegevens en GPX-status van het toestel te verwijderen. Cloudflare verwijdert querystrings uit de Worker-logs en traces. Externe diensten kunnen zelf verzoeken loggen. De wegdekcache gebruikt een SHA-256-sleutel van de routegeometrie, bewaart geslaagde analyses 24 uur en onthult geen cache-hit-status in het antwoord.
- **Transport- & DNS-beveiliging**: Verplichte **HTTPS / TLS 1.3**, **HSTS (1 jaar)**, **DNSSEC**, **CAA** en **RPKI** (**100% score op [Internet.nl](https://internet.nl/)**).
- **Web Application Firewall (WAF)** — Op `ridecheck.foobar66.com` blokkeert Cloudflare verzoeken met een niet-toegestaan URL-pad of een niet-toegestane HTTP-methode voordat ze de Worker bereiken. Als je RideCheck zelf host, kun je [deze optionele regel apart instellen](docs/ARCHITECTURE.nl.md#optionele-web-application-firewall).
- **Browserbeveiliging** — RideCheck laadt eigen JavaScript uit bestanden op hetzelfde domein. De Worker voegt per HTML-antwoord een unieke code (nonce) toe aan het [beveiligingsbeleid](public/_headers) en levert een aparte noncevrije kopie voor de offline-cache van de Service Worker. Cloudflare kan de nonce gebruiken voor het [script voor botdetectie](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/javascript-detections/) en kan daarbij de beveiligingscookie `cf_clearance` plaatsen. Andere inline scripts blijven geblokkeerd. Pagina’s en API-antwoorden hanteren `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin` en `Cross-Origin-Resource-Policy: same-origin`. Bij het ophalen van kaarttegels krijgt OpenStreetMap enkel de oorsprong van de site als verwijzer, zonder het pad of de querystring. Laat deze headers intact in de Cloudflare-regels.
- **Minimaal aanvalsoppervlak**: Methodebeperkte `/api/*`-proxy (`POST` enkel op `/api/surface` met gevalideerde ongecomprimeerde JSON; `GET` enkel op alle overige endpoints) met same-origin controle (`Origin` / `Sec-Fetch-Site`), per-IP rate limiting plus een budget per aanbieder voor zware calls, strikte geometrievalidatie, begrensde upstream-antwoorden en deadlines, nul runtime npm-dependencies en een [`/.well-known/security.txt`](public/.well-known/security.txt)-meldpunt.
- **Onafhankelijke beveiligingsscans (`ridecheck.foobar66.com`)**:
  - **[MDN HTTP Observatory](https://developer.mozilla.org/en-US/observatory/analyze?host=ridecheck.foobar66.com)**: **A+** (**135 / 100**, 12/12 tests geslaagd, incl. CSP, HSTS, SRI, XFO, Referrer-Policy, COOP & CORP).
  - **[Qualys SSL Labs](https://www.ssllabs.com/ssltest/analyze.html?d=ridecheck.foobar66.com)**: **A** op alle 4 Cloudflare IPv4/IPv6-endpoints.
  - **[Internet.nl](https://internet.nl/)**: **100%** (HTTPS/TLS 1.3, HSTS, DNSSEC, CAA, RPKI).
  - **[Google CSP Evaluator](https://csp-evaluator.withgoogle.com/) & [Report URI CSP Analyser](https://report-uri.com/tools/csp-analyser?url=https%3A%2F%2Fridecheck.foobar66.com%2F)**: **0 hoge/middelmatige bevindingen**; alle directives groen met per-request script-nonces.

---

## 🚀 Zelf hosten & deployen

### Optie 1: Cloudflare Workers Git-integratie (aanbevolen)
1. Fork of clone deze repository.
2. Ga in het **Cloudflare Dashboard** naar **Workers & Pages → Create → Import a repository**.
3. Kies je repository:
   - **Root directory**: *(leeg laten)*
   - **Build command** — `npm run verify` draait de tests, bouwt de Worker en voert een lokale smoketest uit.
   - **Deploy command** — `node scripts/check-release.mjs OWNER/REPO && npx --no-install wrangler deploy`. Vervang `OWNER/REPO` door je publieke GitHub-repository.
4. Pas `"routes"` in `wrangler.jsonc` aan naar je eigen domein (of verwijder `"routes"` om je gratis `*.workers.dev`-subdomein te gebruiken).
5. Activeer GitHub Actions en CodeQL voor JavaScript/TypeScript en Actions. Publiceer vanuit `main` zodra deze controles hebben gedraaid.

De [publicatiecontrole](scripts/check-release.mjs) wacht maximaal tien minuten op Node, Semgrep, beide CodeQL-taken en Scorecard voor precies dezelfde commit. Ontbrekende resultaten, mislukte controles, een onbereikbare GitHub-API of een nieuwere commit op `main` blokkeren de publicatie. Herstart de build zodra de oorzaak verholpen is. Maak Node en Semgrep verplicht voor pull requests en activeer de CodeQL-regel voor samenvoegen. Scorecard draait bij een push naar `main`.

### Optie 2: Lokaal ontwikkelen & CLI-deploy
Gebruik Node.js 24 en een Cloudflare-account. Bij handmatig publiceren via de CLI draaien alleen de lokale controles. Gebruik Workers Builds voor productie.

```bash
npm ci --ignore-scripts
npm test         # Draai de Node-tests
npm run dev      # Lokale dev-server via Wrangler
npm run deploy   # Deploy naar Cloudflare Workers
```

De [Playwright-tests](tests/e2e/dashboard.spec.mjs) draaien apart in Chromium. Installeer de browser na `npm ci` met `npx playwright install --with-deps chromium --only-shell` en voer `npm run test:e2e` uit. De tests laden de bestanden uit `public/` met een vaste klok en gesimuleerde API-antwoorden. De echte rekenengine draait in de browser. De Worker en serviceworker vallen buiten deze tests.

Voer in deze repository `make test` uit voor de Node-tests of `make verify` voor de tests, de Wrangler dry-run en de runtime-smoketest. Start na publicatie `make deploywait` om te wachten tot de publieke `/sw.js` dezelfde versie meldt als je lokale kopie. Voor een eigen domein gebruik je bijvoorbeeld `make deploywait DEPLOY_URL=https://ride.example.org/sw.js`.

---

## 💬 Feedback, ideeën & bijdragen

Feedback, bugmeldingen en ideeën zijn heel welkom (in het **Nederlands of Engels**)!

- **💡 Idee of feedback delen:** [Dien een feature request in](https://github.com/foobar66/RideCheck-PWA/issues/new?template=feature_request.yml) of praat mee via [GitHub Discussions](https://github.com/foobar66/RideCheck-PWA/discussions)
- **🐛 Bug melden:** [Open een bugrapport](https://github.com/foobar66/RideCheck-PWA/issues/new?template=bug_report.yml)
- **📋 Openstaande feedback bekijken:** [Alle Issues](https://github.com/foobar66/RideCheck-PWA/issues)

---

## ⚖️ Licentie, databronnen & disclaimer

De broncode van RideCheck is open source onder de **[MIT-licentie](LICENSE)**. De live applicatie haalt data op bij externe diensten met hun eigen voorwaarden: **[Open-Meteo](https://open-meteo.com/)** (CC BY 4.0, gratis API enkel niet-commercieel), **[OpenStreetMap](https://www.openstreetmap.org/copyright)** (ODbL), **[Valhalla (FOSSGIS)](https://valhalla1.openstreetmap.de/)** (ODbL), **[Buienradar](https://www.buienradar.nl/)** (optioneel, niet-commercieel), **[KMI / RMI België](https://opendata.meteo.be/)** (CC BY 4.0) en **[NOAA / AviationWeather.gov](https://aviationweather.gov/)** (publieke METAR-data, 10 min cache per luchthaven).

RideCheck biedt geautomatiseerde schattingen uitsluitend ter informatie; weers- en wegdekcondities (zoals ijzel, storm of omgewaaide bomen) kunnen snel veranderen. Beoordeel altijd zelf de situatie ter plaatse.


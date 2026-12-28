# Scoring- & Weermethodologie

🌐 **English:** [SCORING.md](SCORING.md) · [README (NL)](../README.nl.md)

RideCheck berekent al zijn scores transparant in de browser: de weerengine staat in [`public/engine.js`](../public/engine.js), de gedeelde zuivere reken- en GPX-modules staan onder [`public/js/`](ARCHITECTURE.nl.md#4-modulaire-frontend-js-service-worker-cache--updatearchitectuur), en de UI-orkestratie staat in [`public/app.js`](../public/app.js). In plaats van enkel ruwe weerscijfers te tonen, modelleert de app **bosmodder**, **asfaltdroging**, **multi-model onzekerheid** en **rugwind-vertrekadvies** over je gekozen ritduur.

`engine.js` is een port van `ride_check.scm`. Op privé-hosts komt de dataset van die server-backend; dit document beschrijft de JavaScript-implementatie.

---

## 1. Databronnen

| Gegevens | Bron | Bereik |
| --- | --- | --- |
| Uurlijks weer, bodemvocht, ET₀ (referentie-evapotranspiratie / verdamping), zonnestraling, zicht | Open-Meteo Forecast | 7 voorbije dagen + 6 dagen vooruit |
| Neerslag en weercode per weermodel | Open-Meteo (4 modellen) | 6 dagen vooruit |
| Radar / nowcast | Buienradar (Benelux) of Open-Meteo `minutely_15` | ca. 2–3 uur |
| Grondmetingen (België) | KMI (Koninklijk Meteorologisch Instituut) / RMI automatische weerstations (AWS, *Automatic Weather Station*) | recente voorbije uren |
| Luchthaven-weerswaarnemingen (Benelux & grensstreek) | NOAA (*National Oceanic and Atmospheric Administration*) AviationWeather.gov METAR (*Meteorological Aerodrome Report*, `/api/metar`) | laatste 3 uur |
| Luchtkwaliteit en pollen | Open-Meteo Air Quality | 5 dagen |

De model-, luchtkwaliteit-, radar-, KMI- en METAR-aanvragen zijn optioneel: als er één faalt, wordt de dataset toch opgebouwd zonder die bron. Op publieke hosts kan een gewone start een voorspelling van minder dan 15 minuten oud hergebruiken. Zie de [gebruikershandleiding](../README.nl.md#7-onderweg-zonder-verbinding) voor offlineherstel.

---

## 2. Multi-Model Neerslagconsensus & Radar

RideCheck combineert vier weermodellen per regio:

- **Europa** (`34–72° N`, `15° W – 35° O`): `knmi_seamless` (KNMI HARMONIE), `meteofrance_seamless` (AROME), `icon_eu` (DWD ICON-EU), `ecmwf_ifs025` (ECMWF IFS)
- **Elders**: `gfs_seamless` (NOAA GFS / HRRR), `icon_global` (DWD ICON Global), `ecmwf_ifs025` (ECMWF IFS), `gem_seamless` (Environment Canada GEM)

Alleen het huidige uur en toekomstige uren worden samengevoegd. Voorbije uren behouden de basiswaarden van Open-Meteo (aangevuld met KMI-calibratie, zie 2.4).

### 2.1 Mediaan en weercode (WMO)

Voor elk uur is de neerslag de **mediaan** (middelste waarde) van de beschikbare weermodellen. De **WMO-weercode** (internationale standaard van de *World Meteorological Organization*) wordt daarna gekozen volgens onderstaande prioriteitsvolgorde (de eerste passende regel wint):

| Prioriteit | Situatie | Gekozen weercode |
| --- | --- | --- |
| 1 | **Gevaarlijk weer bevestigd:** minstens `2` modellen (of minstens de helft van de modellen) melden onweer (`95–99`), aanvriezende neerslag (`56, 57, 66, 67`) of sneeuw (`71–77, 85, 86`) | Mediaan van die gevaarlijke codes (ook bij lage neerslag, zodat waarschuwingen nooit verdwijnen) |
| 2 | **Motregen bij weinig mm:** samengevoegde neerslag `< 0,15 mm` én `>= 2` modellen melden motregen (`51–57`) | Mediaan van de motregencodes, zodat fijne motregen niet wordt weggefilterd |
| 3 | **Droog weer:** samengevoegde neerslag `< 0,15 mm`, overige gevallen | Mediaan van de droge codes (`< 51`, bv. helder/bewolkt/mist); als álle modellen én de basiscode een gewone regencode geven, valt RideCheck terug op `2` (*Half bewolkt*) |
| 4 | **Nat weer:** samengevoegde neerslag `>= 0,15 mm` | Mediaan van de natte codes (`>= 51`), of van alle modelcodes als geen enkel model een natte code gaf |

*(Bij een even aantal codes kiest de mediaan de bovenste van de twee middelste codes, zodat de keuze licht conservatief blijft.)*

#### Overzicht van WMO-weercodes in RideCheck

| Categorie | WMO-codes | Betekenis & icoon in de app |
| --- | --- | --- |
| **Droog (`< 51`)** | `0`, `1`, `2`, `3` | ☀️ Helder (`0`), 🌤️ Licht bewolkt (`1`), ⛅ Half bewolkt (`2`), ☁️ Bewolkt (`3`) |
| **Mist (`< 51`)** | `45`, `48` | 🌫️ Mist (`45`), 🌫️ Rijpmist (`48`) |
| **Motregen (`51–57`)** | `51`, `53`, `55` | 🌦️ Lichte motregen (`51`), 🌦️ Motregen (`53`), 🌧️ Dichte motregen (`55`) |
| **IJzel / aanvriezend** | `56`, `57`, `66`, `67` | 🌧️ IJzel / motregen (`56`), Zware ijzel (`57`), Aanvriezende regen (`66`, `67`) — **gevaarlijk** |
| **Regen (`61–65`, `80–82`)** | `61`, `63`, `65`, `80–82` | 🌧️ Lichte/matige/zware regen (`61/63/65`), 🌦️/🌧️/🌧️ Buien (`80/81/82`) |
| **Sneeuw (`71–77`, `85–86`)** | `71`, `73`, `75`, `77`, `85`, `86` | 🌨️ Lichte/matige sneeuw (`71/73`), ❄️ Zware sneeuw (`75`), Sneeuwkorrels (`77`), Sneeuwbuien (`85/86`) — **gevaarlijk** |
| **Onweer (`95–99`)** | `95`, `96`, `99` | ⛈️ Onweer (`95`), Onweer met hagel (`96`), Zwaar onweer met hagel (`99`) — **gevaarlijk** |

Op het actuele uur kan een **radar-voorrang** (sectie 2.2) of **luchthaven-METAR** (sectie 2.5) een droge weercode alsnog opschalen naar de werkelijk gemeten neerslag of motregen.

### 2.2 Neerslagradar-voorrang (nowcast)

Voor de korte termijn (de komende 2 à 3 uur) gebruikt RideCheck een **live neerslagradar-nowcast** naast de vier weermodellen:

- **Benelux** (`49,4–53,6° N`, `2,5–7,3° O`): de **Buienradar 5-minuten neerslagradar** (via `/api/buienradar`, opgeteld per klok-uur over de komende ~2 uur).
- **Buiten de Benelux, of als Buienradar niet beschikbaar is**: **Open-Meteo `minutely_15`** (15-minuten neerslagnowcast over de komende 3 uur, opgeteld per klok-uur).

Deze neerslagradar vervangt de modelmediaan zodra de radarwaarde `>= 0,05 mm` is **én** strikt hoger ligt dan de mediaan. Een droge weercode (`< 51`) wordt alleen opgeschaald wanneer die radar-voorrang actief is (`radar > modelmediaan`) én de radarwaarde `>= 0,08 mm` bedraagt: naar `61` (lichte regen, vanaf `0,5 mm`) of `51` (lichte motregen).

### 2.3 Model-onzekerheidsaftrek (`0–14 ptn`)

Gebruikt door de Onroad-score wanneer individuele weermodellen regen zien die door de mediaan verborgen kan blijven. Omdat Open-Meteo op uurslot `t` de neerslag van het voorgaande uur (`t − 1` tot `t`) rapporteert, inspecteert RideCheck de array-slots `start` t.e.m. `einde` (inclusief). De radar telt niet mee als weermodel.

Voorbeeld voor een rit van **10:00 tot 12:00** (`start = 10:00`, `einde = 12:00`):

| Berekening | Gebruikte uurslots |
| --- | --- |
| Temperatuur, wind en wegdek | `10:00`, `11:00` |
| Totale ritregen ($`R_{\text{rit}}`$) | `11:00`, `12:00` |
| Model-onzekerheid ($`P_{\text{unc}}`$) | `10:00`, `11:00`, `12:00` |

| Modellen met regen | Ruwe aftrek |
| --- | --- |
| `0` | `0` |
| `1` | `8` |
| `2` of meer | `14` |

De aftrek wordt verminderd met `round(regen_totaal × 14)` (minimum `0`), zodat regen die al meegeteld is niet dubbel wordt bestraft:

$$
P_{\text{unc}} = \max\left(0, P_{\text{raw}} - \mathrm{round}\left(14 \cdot R_{\text{rit}}\right)\right)
$$

Waarbij:
- $`P_{\text{unc}}`$: uiteindelijke aftrek voor modelonzekerheid (minimaal `0`).
- $`P_{\text{raw}}`$: ruwe onzekerheidsaftrek uit de tabel hierboven (`0`, `8` of `14`).
- $`R_{\text{rit}}`$: totale voorspelde regen tijdens de rit (in mm); $\mathrm{round}(\cdot)$ rondt af op het dichtstbijzijnde gehele getal.

Voor Benelux-radarnowcasts (Buienradar 5-minuten reflectiewaarden $V \in [0, 255]$) worden neerslagintensiteit $I$ (mm/u) en uurtotaal omgerekend met:

$$
I = \begin{cases} 0 & V = 0 \\ 10^{\frac{V - 109}{32}} & V > 0 \end{cases} \qquad P_{\text{radar,u}} = \sum_{k} \frac{I_k}{12}
$$

Waarbij:
- **$V$**: ruwe Buienradar-waarde (`0–255`) voor een 5-minutenblok (`0` = droog).
- **$I$** (en $`I_k`$): omgerekende regenintensiteit in mm/u voor blok $k$.
- $`P_{\text{radar,u}}`$: som van alle 5-minutenblokken in dat klok-uur (delen door `12` omdat één uur 12 blokken van 5 minuten telt).

### 2.4 KMI / RMI-grondmetingen (België)

Binnen de Belgische bounding box (`49,45–51,55° N`, `2,5–6,45° O`) vraagt RideCheck stationsmetingen op via `/api/kmi-obs`. De proxy kiest het dichtstbijzijnde van de 14 officiële automatische KMI/RMI-weerstations binnen **35 km** (`opendata.meteo.be`, `aws:aws_1hour`, CC BY 4.0), met een edge-cache van 10 minuten per station.

- Uurlijkse neerslag voor voorbije en het huidige uur wordt via maximum samengevoegd: `max(model, KMI)`.
- Relatieve luchtvochtigheid wordt enkel voor het huidige uur via maximum samengevoegd. Als er nog geen rij voor dat uur is, wordt de meest recente meting gebruikt.

### 2.5 Luchthaven-METAR weerswaarnemingen (Benelux & grensstreek)

Fijne motregen (`-DZ`) uit laaghangende stratusbewolking is een klassieke blinde vlek van klassieke weerbronnen:

- **Automatische regenmeters (zoals KMI-kantelbakken)** meten watervolume en blijven bij aanhoudende fijne motregen (`0,01–0,03 mm/u`) vaak op `0,0 mm/u` staan omdat druppels tussendoor verdampen of de drempel van ~`0,1 mm` niet halen.
- **Weerradar (zoals Buienradar)** schaalt met de zesde macht van de druppeldiameter ($D^6$) en scant vaak boven lage stratus (~`250 m`) door, waardoor fijne motregen nauwelijks radarecho geeft.
- **Weermodellen (KNMI, AROME, ICON, ECMWF)** ronden zulke lichte stratus-motregen vaak af op `0,0 mm` en WMO-code `3` (*Bewolkt*).
- **Luchthaven-METAR-stations** gebruiken optische *present weather*-sensoren (forward-scatter / disdrometers) én menselijke waarnemers die individuele druppeltjes op grootte en valsnelheid detecteren en direct `-DZ` of `DZ` melden.

Binnen de Benelux- en grensstreekzone (`49,2–53,8° N`, `2,3–7,5° O`) vraagt RideCheck via `/api/metar` de laatste 3 uur aan METAR-berichten op van het dichtstbijzijnde van **22 luchthavenstations binnen 45 km** via de gratis publieke NOAA/AWC (*Aviation Weather Center*) `aviationweather.gov` Data API (10 minuten Cloudflare Edge-cache per ICAO-code, *International Civil Aviation Organization*):

| Regio | ICAO-stations |
| --- | --- |
| **België (10)** | `EBBR` Brussel-Nationaal (Zaventem), `EBAW` Antwerpen (Deurne), `EBCI` Charleroi (Brussels South), `EBLG` Luik (Bierset), `EBOS` Oostende–Brugge, `EBKT` Kortrijk–Wevelgem, `EBBE` Bevekom (Beauvechain), `EBBL` Kleine-Brogel, `EBFS` Florennes, `EBCV` Chièvres |
| **Nederland (8)** | `EHAM` Amsterdam Schiphol, `EHRD` Rotterdam The Hague, `EHEH` Eindhoven, `EHBK` Maastricht Aachen, `EHWO` Woensdrecht, `EHGR` Gilze-Rijen, `EHGG` Groningen Eelde, `EHLW` Leeuwarden |
| **Grensstreek (4)** | `ELLX` Luxemburg (Findel, LU), `LFQQ` Rijsel / Lille–Lesquin (FR), `EDDK` Keulen/Bonn (DE), `EDDL` Düsseldorf (DE) |

#### Vertaling van METAR `wxString` naar WMO-weercode

Spatiegescheiden tokens in `wxString` worden op ernst geprioriteerd (hoogste ernst wint). Tokens in de omgeving (`VC*`, bv. `VCSH`, `VCFG`) worden genegeerd omdat ze niet op het station zelf vallen:

| Prioriteit | METAR-token(s) | WMO-code | Betekenis |
| --- | --- | --- | --- |
| 1 | `GR` / `-GR` / `+GR` (incl. `TSGR`, `SHGR`) | `96` / `99` | Hagel / zware hagel (noodweerplafond `<= 25`) |
| 1 | `TS*` (zonder `GR`) | `95` | Onweer |
| 2 | `FZRA` / `+FZRA` | `66` / `67` | Aanvriezende regen |
| 2 | `FZDZ` / `+FZDZ` | `56` / `57` | Aanvriezende motregen |
| 3 | `-RA` / `RA` / `+RA` (incl. `SHRA`, `RADZ`, `UP`) | `61` / `63` / `65` | Lichte / matige / zware regen (`UP` → `61`) |
| 4 | `-SN` / `SN` / `+SN` (incl. `SG`, `PL`, `GS`) | `71` / `73` / `75` | Lichte / matige / zware sneeuw |
| 5 | `-DZ` / `DZ` / `+DZ` | `51` / `53` / `55` | Lichte / matige / zware motregen |
| 6 | `FZFG` / `FG` | `48` / `45` | Aanvriezende mist / mist |

#### Verwerking op het actuele uur & opschaling bij aanhoudende motregen

- **Versheid & ernstprioriteit bij WMO-upgrade:** Actuele WMO-codes en dauwpunt-RV worden enkel toegepast als de nieuwste METAR vers is ten opzichte van het **exacte huidige tijdstip** (ouderdom binnen `[-5, 60]` minuten — verouderde meldingen én meldingen meer dan 5 minuten in de toekomst worden geweigerd); oudere meldingen voeden wel nog het droogmodel. Upgrades vergelijken meteorologische ernst (onweer > aanvriezende motregen/regen > regen > sneeuw > motregen > mist) in plaats van kale WMO-getallen, zodat aanvriezende motregen (`56`) wint van regen (`61`) en sneeuw (`73`) nooit aanvriezende regen (`66`) overschrijft.
- **Aaneengesloten lichte motregen:** Eén enkel `-DZ`-bericht (`51`) maakt het wegdek *Licht vochtig* (`−14` bij `H >= 88%`, of `−10` bij lagere RV, zolang geen zwaardere wegdekregel geldt). Enkel wanneer motregen **aaneengesloten** aanhoudt — zonder droog bericht, andere neerslag of een **tijdgat groter dan 60 minuten** — over minstens **`>= 2` afzonderlijke uren** of **`>= 3` halfuurberichten**, schaalt RideCheck op naar WMO **`53`** (matige motregen, `−32` *Nat wegdek* bij `H >= 85%`, plafond `68`).
- **Spoorneerslagvloer voor geleidelijk opdrogen:** Voor elk niet-toekomstig voorbij of huidig uur (`<= nu`, max. 5 min klokafwijking) met METAR-bevestigde vallende neerslag (dus geen droog onweer `TS` of enkel mist) past RideCheck een conservatieve max-blend vloer toe (`max(bestaand, vloer)` met `0,08 mm` bij `-DZ`, `0,15 mm` bij `DZ`/`+DZ`, `0,25 mm` bij `RA` — dit verhoogt zowel `0,0 mm` als kleinere positieve waarden onder de vloer). Door `-DZ` op `0,08 mm` (`< 0,1 mm`) te houden blijft het onderscheid tussen eenmalige `-DZ` (*Licht vochtig −14*) en aanhoudende `-DZ` (*Nat −32*) intact, terwijl restvocht toch natuurlijk doorwerkt naar de volgende 1–2 uren.
- **Dauwpunt-luchtvochtigheidsvloer:** Bevat een verse METAR luchttemperatuur ($T$) en dauwpunt ($`T_d`$) in °C, dan wordt via de Magnus-benadering de relatieve luchtvochtigheid berekend en als conservatieve ondergrens ($`\max(\text{RV}_{\text{model}}, \text{RV}_{\text{METAR}})`$) toegepast op het huidige uur (met `applied_current: true`):

$$
\text{RV}_{\text{METAR}} = \mathrm{round}\left(\mathrm{clamp}\left(100 \cdot \frac{\exp\left(\frac{17.625 T_d}{243.04 + T_d}\right)}{\exp\left(\frac{17.625 T}{243.04 + T}\right)}, 0, 100\right)\right)
$$

  Waarbij **$T$** de luchttemperatuur (°C) is, $`T_d`$ het dauwpunt (°C), **$\exp(x) = e^x$** de verzadigingsdampdruk benadert (Magnus-formule), **$\mathrm{clamp}(x, 0, 100)$** de uitkomst begrenst tussen `0%` en `100%`, en **$\mathrm{round}$** afrondt op hele procenten.
- **Transparantie in de UI:** De metadata onderscheidt **`applied_current`** (actueel uur bijgestuurd) en **`applied_history`** (enkel recente uren voor het droogmodel bijgestuurd). Alleen bij `applied_current` (met `wx_string`) toont de Onroad-uitleg `Incl. METAR <ICAO> (<wxString>).`; de Details-subview toont het onderscheid tussen *toegepast op huidig uur*, *toegepast op recente uren (droogmodel)* en *informatief*.

### 2.6 Modelovereenstemming (neerslag)

De ritchecks tonen hoe eensgezind de modellen zijn over de totale ritregen. Dit is informatief en verandert de score niet. De berekening gebruikt exact dezelfde neerslagslots als het rittotaal (`[start + 1u, einde]`) en vereist minstens twee modellen die elk uur van de rit dekken.

| Indicator | Voorwaarde (eerste passende rij geldt) |
| --- | --- |
| Waarschuwing: radar ziet regen | Alle modellen droog, radartotaal `>= 0,2 mm` |
| Sterke overeenstemming | Alle droog met spreiding `< 0,2 mm` en rittotaal `< 0,2 mm`, of alle nat met spreiding `<= 1,5 mm` |
| Matige overeenstemming | Slechts één model wijkt af (nat/droog) met spreiding `<= 2,5 mm`, of alle nat met spreiding `<= 3,5 mm` |
| Zwakke overeenstemming | Alle overige gevallen |

Een model telt als nat vanaf een afgerond totaal van `0,2 mm`; spreiding is het verschil tussen het hoogste en laagste modeltotaal.

#### Centrale droogtedrempel (`0,2 mm` na half-up afronding)

Om de weergave en alle beslissingen volledig gelijk te houden, telt RideCheck eerst de neerslag over alle rit-neerslagslots (`[start + 1u, einde]`) op en rondt dat totaal één keer deterministisch **half-up** af op `0,1 mm`:

$$
R_{\text{afgerond}} = \frac{\lfloor 10 \cdot R_{\text{rit}} + 0.5 + 10^{-9} \rfloor}{10}
$$

- **Classificatie (`R_afgerond >= 0,2 mm`, effectief vanaf `0,15 mm`):** bepaalt uniform de regencheck, de modelovereenstemming, de droogtebonus (`+10`) in de ritplanner en GPX-rangschikking, én de regenplafonds op de eindscore (`max 58` Onroad, `max 59` Offroad) — identiek in JavaScript (`engine.js`, `app.js`) en Guile (`ride_check.scm`). Zo stemt elke weergave van `0,2 mm` altijd overeen met *nat*.
- **Fysieke berekeningen behouden ruwe precisie:** de Modder-Index, het asfalt-droogmodel, verdamping en de lineaire regenstraf (`12 × R_rit` / `14 × R_rit`) blijven rekenen met de onafgeronde millimeterwaarden.

---

## 3. Fysieke Modder-Index (`0–100`)

De Modder-Index schat per uur hoe nat of modderig onverharde paden liggen. Vijf componenten worden opgeteld, vermenigvuldigd met een grondfactor $`f_{\text{grond}}`$ en aangevuld met een eventuele opdooi-toeslag $`S_{\text{opdooi}}`$:

$$
\text{Modder} = \mathrm{round}\left(\mathrm{clamp}\left(\left(S_{\text{regen}} + S_{\text{bodem}} + S_{\text{motregen}} + S_{\text{vers}} + S_{\text{winter}}\right)\cdot f_{\text{grond}} + S_{\text{opdooi}},  0,  100\right)\right)
$$

#### Formules per component

1. **Effectieve 7-daagse gewogen regen ($0\text{–}48$):**

$$
c_{\text{koud}} = \mathrm{clamp}\left(1 - \frac{\text{ET}_{0,72\text{u}} - 2}{8},  0.25,  1.0\right)
$$

$$
R_w = R_{0\text{–}12} + 0.85 R_{12\text{–}24} + 0.60 R_{24\text{–}48} + 0.35 R_{48\text{–}72} + 0.28 c_{\text{koud}} R_{72\text{–}120} + 0.16 c_{\text{koud}} R_{120\text{–}168}
$$

$$
R_{\text{eff}} = \max\left(0,  R_w - 0.75 \text{ET}_{0,48\text{u}}\right), \qquad S_{\text{regen}} = \min\left(48,  \frac{R_{\text{eff}}}{15}\cdot 48\right)
$$

2. **Meerlaags bodemvocht (`0–9 cm`, $0\text{–}30$):**

$$
\theta = 0.45 \theta_{0\text{–}1} + 0.35 \theta_{1\text{–}3} + 0.20 \theta_{3\text{–}9}, \qquad S_{\text{bodem}} = 30 \cdot \mathrm{clamp}\left(\frac{\theta - 0.18}{0.40 - 0.18},  0,  1\right)
$$

3. **Natte uren ($0\text{–}12$), verse regen ($0\text{–}8$), winterverzadiging ($0$ of $6$) & opdooi ($0$ of $15$):**

$$
S_{\text{motregen}} = \min\left(12,  0.85 N_{\text{nat},36\text{u}}\right), \qquad S_{\text{vers}} = \min\left(8,  2.5 R_{6\text{u}}\right)
$$

$$
S_{\text{winter}} = \begin{cases} 6 & \text{als } \theta \ge 0.35  \land  \text{ET}_{0,48\text{u}} < 1.5  \land  R_{48\text{u}} \ge 2.0 \\ 0 & \text{anders} \end{cases}, \qquad S_{\text{opdooi}} = \begin{cases} 15 & \text{als } T_{\min,12\text{u}} \le 0  \land  T \ge 1.5  \land  \theta \ge 0.30 \\ 0 & \text{anders} \end{cases}
$$

waarbij:
- $`S_{\text{regen}}, S_{\text{bodem}}, S_{\text{motregen}}, S_{\text{vers}}, S_{\text{winter}}`$: de vijf deelscores die samen de ruwe modderscore vormen.
- $`f_{\text{grond}}`$: grondfactor (zie 3.1: `0,80` zandgrond, `1,00` zandleem, `1,12` leem).
- $`S_{\text{opdooi}}`$: extra toeslag (`+15`) bij opdooimodder na nachtvorst.
- $`\text{ET}_{0,48\text{u}}, \text{ET}_{0,72\text{u}}`$: totale referentie-verdamping (in mm) over de voorbije 48 en 72 uur.
- $`c_{\text{koud}}`$: koudepersistentiefactor tussen `0,25` (warm/zonnig) en `1,0` (koud/somber); bepaalt hoe sterk regen van 3–7 dagen geleden blijft meetellen.
- $`R_{a\text{–}b}`$: regen gevallen tussen $a$ en $b$ uur geleden (mm); $`R_w`$ = gewogen som; $`R_{\text{eff}}`$ = effectieve regen na aftrek van verdamping.
- $`\theta_{0\text{–}1}, \theta_{1\text{–}3}, \theta_{3\text{–}9}`$: bodemvocht (in $\text{m}^3/\text{m}^3$) op 0–1, 1–3 en 3–9 cm diepte; **$\theta$** = gewogen gemiddelde.
- $`N_{\text{nat},36\text{u}}`$: aantal uren in de voorbije 36 uur met neerslag $\ge 0,1\text{ mm}$.
- $`T, T_{\min,12\text{u}}`$: huidige luchttemperatuur en laagste temperatuur in de voorbije 12 uur (°C).
- **$\land$** betekent logische *EN* (alle voorwaarden gelden tegelijk); **$\mathrm{clamp}(x, a, b)$** begrenst $x$ tussen minimum $a$ en maximum $b$.

| Component | Bereik | Formule / fysieke basis |
| --- | --- | --- |
| **1. Effectieve 7-daagse regen** | `0–48` | Gewogen regenvensters minus `0,75 × ET₀` van de voorbije 48u. Maximum bereikt bij `15 mm` effectieve regen. |
| **2. Bodemvocht (`0–9 cm`)** | `0–30` | `0–1 cm` (45%), `1–3 cm` (35%), `3–9 cm` (20%), lineair geschaald van `0,18` (droog) tot `0,40 m³/m³` (verzadigd), plus `+6` winter-verzadigingsbonus bij `bodem >= 0,35`, `ET₀ 48u < 1,5 mm` en `regen 48u >= 2 mm`. |
| **3. Aanhoudende motregen / natte uren** | `0–12` | `0,85 ptn` per uur met `>= 0,1 mm` in de voorbije 36u. |
| **4. Verse regen-boost** | `0–8` | `2,5 ptn` per mm in de voorbije 6u. |

Gewichten van de regenvensters:

| Ouderdom van de regen | Gewicht |
| --- | --- |
| `0–12 u` | `1,00` |
| `12–24 u` | `0,85` |
| `24–48 u` | `0,60` |
| `48–72 u` | `0,35` |
| `72–120 u` | `0,28 × coldFactor` |
| `120–168 u` | `0,16 × coldFactor` |

`coldFactor = clamp(1 − (ET₀_72u − 2) / 8, 0,25, 1,0)`. Oudere regen blijft dus langer hangen in koud, somber winterweer (72u ET₀ van 2 mm of minder) en verdwijnt snel in warm, zonnig weer (8 mm of meer).

Voor toekomstige uren gebruikt de index de samengevoegde voorspelde neerslag.

### 3.1 Grondfactor

| Context | Grondfactor |
| --- | --- |
| Standaard (*zandleem*) | `1,00` |
| Binnen 4 km van Grimbergen | `1,02` |
| GPX-modderprofiel: *zandgrond* | `0,80` |
| GPX-modderprofiel: *leem* | `1,12` |

De zand- en leemfactoren komen uit een tabel van Vlaams-Brabantse gemeenten (sectie 8.4).

### 3.2 Vorst en opdooi

- **Bevroren / ijskans**: temperatuur `<= 0,5 °C` en modderscore `>= 35`.
- **Opdooimodder (`+15 ptn`)**: minimumtemperatuur van de voorbije 12u `<= 0 °C`, huidige temperatuur `>= 1,5 °C`, en gewogen `0–9 cm` bodemvocht `>= 0,30`. Deze toeslag wordt ná de grondfactor opgeteld.

### 3.3 Modderniveaus

| Score | Label |
| --- | --- |
| `0–19` | Droog & snel |
| `20–39` | Licht vochtig |
| `40–59` | Vochtig / plassen |
| `60–79` | Modderig |
| `80–100` | Doorweekt / zware modder |

Bevroren grond en opdooi overschrijven deze labels.

### 3.4 Moddertrend en ondergrondschattingen

De moddertrend vergelijkt vandaag met morgen: vanaf `10` punten verschil toont de app *Droogt op* of *Wordt natter* (anders *Blijft stabiel tot morgen*). De schattingen per ondergrond zijn veelvouden van de huidige modderscore (gecorrigeerd voor grondsoort): gravel `× 0,55`, zand `× 0,80`, zandleem `× 1,00`, leem/bos `× 1,12`.

---

## 4. Offroad / Gravel-score (`0–100`)

Berekend in twee stappen over het ritvenster $`[t_0, t_0 + H)`$, vertrekkend vanaf **`100`**. Eerst worden modder, vorst en ritregen verrekend en afgekapt op het modder-/regenplafond $`C_{\text{modder}}`$, en **daarna** volgen de aftrekken voor wind, windstoten, koude, duisternis, ontbrekende data en het noodweerplafond $`C_{\text{ernst}}`$:

$$
S_{\text{basis}} = \min\left(100 - \mathrm{round}(0.62 M_{\max}) - P_{\text{drempel}} - P_{\text{vorst}} - P_{\text{regen}}, C_{\text{modder}}\right)
$$

$$
S_{\text{offroad}} = \mathrm{clamp}\left(\min\left(S_{\text{basis}} - P_{\text{wind}} - P_{\text{stoot}} - P_{\text{koude}} - P_{\text{donker}} - P_{\text{ontbr}}, C_{\text{ernst}}\right), 0, 100\right)
$$

met:

$$
P_{\text{regen}} = \min\left(30, \mathrm{round}(12 R_{\text{rit}})\right), \qquad P_{\text{wind}} = \begin{cases} \min\left(18, \mathrm{round}(0.7 (W_{\max} - 22))\right) & W_{\max} > 22 \\ 0 & W_{\max} \le 22 \end{cases}
$$

| Plafond | Voorwaarde (eerste passende rij geldt) | Maximumscore |
| --- | --- | --- |
| Modder-/regenplafond ($`C_{\text{modder}}`$, vóór wind/koude/donker) | $`M_{\max} \ge 40`$ of $`R_{\text{rit}} \ge 0,2\text{ mm}`$ | `59` |
| Modder-/regenplafond ($`C_{\text{modder}}`$, vóór wind/koude/donker) | $`M_{\max} \ge 20`$ | `79` |
| Modder-/regenplafond ($`C_{\text{modder}}`$, vóór wind/koude/donker) | $`M_{\max} \ge 10`$ | `89` |
| Noodweerplafond ($`C_{\text{ernst}}`$, aan het einde) | Onweer (`WMO >= 95`) | `25` |
| Noodweerplafond ($`C_{\text{ernst}}`$, aan het einde) | Aanvriezende neerslag (`WMO 56/57/66/67`) | `35` |

| Factor | Aftrek |
| --- | --- |
| Hoogste modder-index in venster ($`M_{\max}`$) | `−round(max_mud × 0,62)` |
| Extra drempelaftrek zware modder ($`P_{\text{drempel}}`$, enkel hoogste telt) | `−4` (`>= 45`), `−8` (`>= 60`), `−12` (`>= 75`) |
| Minstens één uur bevroren met modder `>= 35` ($`P_{\text{vorst}}`$) | `−18` |
| Totale regen tijdens de rit ($`P_{\text{regen}}`$, $`R_{\text{rit}}`$ in mm) | `−min(30, round(regen_totaal × 12))` |
| Max. windsnelheid `> 22 km/u` ($`P_{\text{wind}}`$, $`W_{\max}`$) | `−min(18, round((max_wind − 22) × 0,7))` |
| Minstens één windstoot `>= 45 km/u` ($`P_{\text{stoot}}`$) | `−10` |
| Minimumtemperatuur `< 2 °C` ($`P_{\text{koude}}`$) | `−10` |
| Start voor zonsopgang of eindigt na zonsondergang ($`P_{\text{donker}}`$) | `−10` |
| Ontbrekende temperatuurdata in een uur ($`P_{\text{ontbr}}`$) | `−25` |
| Ontbrekende neerslagdata in een uur ($`P_{\text{ontbr}}`$) | `−15` |
| Ontbrekende windsnelheid in een uur ($`P_{\text{ontbr}}`$) | `−10` |
| Ontbrekende windstoten in een uur ($`P_{\text{ontbr}}`$) | `−5` |
| Ontbrekende luchtvochtigheid in een uur ($`P_{\text{ontbr}}`$) | `−5` |

Elke categorie ontbrekende data telt maximaal één keer per ritvenster (samen maximaal `−20` voor windsnelheid, windstoten en luchtvochtigheid). De ruwe meetwaarde blijft `null` in de data (nooit omgezet naar `0`), terwijl een werkelijk gemeten `0` een geldige waarneming blijft.

De Offroad-score heeft geen model-onzekerheidsaftrek.

---

## 5. Onroad / Wegfiets-score (`0–100`)

Wegfietsen is veel gevoeliger voor **nat asfalt**, **ijzel**, **mist** en **wind** dan voor bosmodder.

### 5.1 Asfalt-droogmodel

Het droogmodel schat hoeveel millimeter regen ($d$, de *droogsnelheid*) er van het asfalt kan verdampen, en trekt dat af van de regen die in de voorbije 3 uur ($`r_3`$) en 6 uur ($`r_6`$) viel:

$$
d = (s_{\text{zon}} + s_{\text{wind}}) \cdot f_T \cdot f_H
$$

$$
r_{3,\text{eff}} = \max\left(0, r_3 - 0.5 d\right), \qquad r_{6,\text{eff}} = \max\left(0, r_6 - d\right)
$$

Waarbij:
- **$d$**: totale droogcapaciteit (in mm over 6 uur; voor 3 uur telt de helft: $0.5 d$).
- $`r_3, r_6`$: gemeten/voorspelde regen in de voorbije 3 en 6 uur (mm).
- $`r_{3,\text{eff}}, r_{6,\text{eff}}`$: *effectieve* (nog niet opgedroogde) regen op het asfalt (minimaal `0`).
- $`s_{\text{zon}}, s_{\text{wind}}`$: droogbijdrage van zonnestraling en wind (hoe meer zon/wind, hoe sneller het asfalt droogt).
- $`f_T, f_H`$: remfactoren tussen `0` en `1` voor temperatuur ($T$) en relatieve luchtvochtigheid ($H$) — in koude of verzadigde lucht ($\ge 95\%$ RV, $`f_H = 0`$) droogt asfalt vrijwel niet.

| Invoer (symbool) | Waarden |
| --- | --- |
| Zon ($`s_{\text{zon}}`$) | `0,9` (`>= 220 W/m²`), `0,45` (`>= 100 W/m²`), anders `0` |
| Wind ($`s_{\text{wind}}`$) | `0,5` (`>= 18 km/u`), `0,25` (`>= 10 km/u`), anders `0` |
| Temperatuurfactor ($`f_T`$) | `0,25` (`< 5 °C`), `0,45` (`< 10 °C`), `0,75` (`< 16 °C`), anders `1,0` |
| Vochtigheidsfactor ($`f_H`$) | `0,0` (`>= 95%`), `0,10` (`>= 90%`), `0,40` (`>= 82%`), `0,70` (`>= 72%`), anders `1,0` |

### 5.2 Wegdek-aftrek per uur

De eerste passende rij geldt. `P` is neerslag in dat uur, `T` temperatuur (°C), `H` relatieve luchtvochtigheid, `rN` regen in de voorbije N uur in mm. Lichte motregen is WMO `51`; zwaardere motregen is `53`, `55`, `56` of `57`.

| Aftrek | Status | Voorwaarden (één is voldoende) |
| --- | --- | --- |
| `−55` | Glad / ijzelkans | `T <= 1` en (`P >= 0,05`, `eff_r3 >= 0,15`, `eff_r6 >= 0,3`, `H >= 90` of motregen) |
| `−40` | Nat / plassen | `P >= 0,5`; `eff_r3 >= 1,5`; `eff_r6 >= 3,0` |
| `−32` | Nat wegdek | `P >= 0,1`; `eff_r3 >= 0,3`; `eff_r6 >= 1,0`; zware motregen en `H >= 85`; `H >= 93`, `T < 10` en (`r6 >= 0,4` of `r12 >= 1,0`); `r24 >= 5`, `T < 10`, `H >= 78`; `r24 >= 3`, `T < 6`, `H >= 82` |
| `−14` | Overal licht vochtig | `eff_r6 >= 0,35`; zware motregen; lichte motregen en `H >= 88`; `r6 >= 0,4`, `H >= 82`, `T < 12`; `r12 >= 0,8`, `T < 10`, `H >= 85`; `H >= 93`, `zon < 100` en (`r6 >= 0,2`, `r12 >= 0,6` of `r24 >= 2,0`) |
| `−10` | Restvocht / schaduw | `P >= 0,05`; `eff_r3 >= 0,1`; `eff_r6 >= 0,2`; lichte motregen; `r12 >= 0,4`, `T < 12`, `H >= 78`; `r24 >= 0,8`, `T < 10`, `H >= 85`; `r24 >= 1,5`, `T < 8`, `H >= 65`; `r24 >= 2`, `T < 12`, `H >= 72`; `r24 >= 4`, `T < 10`; `H >= 95`, `zon < 80` en (`r24 >= 0,2`, `r12 >= 0,1`, of (`H >= 97` en `wind < 12`)) |

Mist wordt bij het uur opgeteld: `−12` bij zicht onder `500 m`, `−6` onder `1000 m`. Het ritvenster neemt het **slechtste** uur.

### 5.3 Venster-aftrekken (vanaf `100`)

$$
S_{\text{onroad}} = \mathrm{clamp}\left(\min\left(100 - P_{\text{weg+mist}} - P_{\text{regen}} - P_{\text{unc}} - P_{\text{wind}} - P_{\text{stoot}} - P_{\text{koude}} - P_{\text{lucht}} - P_{\text{donker}} - P_{\text{ontbr}},  C_{\text{plafonds}}\right),  0,  100\right)
$$

met:

$$
P_{\text{regen}} = \min\left(35,  \mathrm{round}(14 R_{\text{rit}})\right), \qquad P_{\text{wind}} = \begin{cases} \min\left(22,  \mathrm{round}(0.8 (W_{\max} - 14))\right) & W_{\max} > 14 \\ 0 & W_{\max} \le 14 \end{cases}
$$

| Factor | Aftrek |
| --- | --- |
| Slechtste uurlijkse wegdek + mist ($`P_{\text{weg+mist}}`$) | zie 5.2 |
| Totale regen tijdens de rit ($`P_{\text{regen}}`$, $`R_{\text{rit}}`$ in mm) | `−min(35, round(regen_totaal × 14))` |
| Model-onzekerheid ($`P_{\text{unc}}`$) | `0` tot `−14` (zie 2.3) |
| Max. windsnelheid `> 14 km/u` ($`P_{\text{wind}}`$, $`W_{\max}`$) | `−min(22, round((max_wind − 14) × 0,8))` |
| Minstens één windstoot `>= 45 km/u` ($`P_{\text{stoot}}`$) | `−12` |
| Minimumtemperatuur `< 2 °C` ($`P_{\text{koude}}`$) | `−10` |
| Klamme koude lucht: minstens één uur met `H >= 93` en `T < 10` ($`P_{\text{lucht}}`$) | `−5` |
| Verzadigde lucht op vochtig/nat wegdek (`H >= 93`, niet koud, $`P_{\text{lucht}}`$) | `−3` |
| Start voor zonsopgang of eindigt na zonsondergang ($`P_{\text{donker}}`$) | `−10` |
| Ontbrekende temperatuurdata in een uur ($`P_{\text{ontbr}}`$) | `−25` |
| Ontbrekende neerslagdata in een uur ($`P_{\text{ontbr}}`$) | `−15` |
| Ontbrekende windsnelheid in een uur ($`P_{\text{ontbr}}`$) | `−10` |
| Ontbrekende windstoten in een uur ($`P_{\text{ontbr}}`$) | `−5` |
| Ontbrekende luchtvochtigheid in een uur ($`P_{\text{ontbr}}`$) | `−5` |

Elke categorie ontbrekende data telt maximaal één keer per ritvenster (samen maximaal `−20` voor windsnelheid, windstoten en luchtvochtigheid). De ruwe meetwaarde blijft `null` terwijl een gemeten `0` geldig blijft; voor asfaltdroging en klamme lucht gebruikt ontbrekende luchtvochtigheid neutraal `70%` (en ontbrekende wind conservatief `0 km/u`).

### 5.4 Scoreplafonds ($`C_{\text{plafonds}}`$)

| Voorwaarde | Maximumscore |
| --- | --- |
| Onweer (`WMO >= 95`) | `25` |
| Aanvriezende regen / motregen (`WMO 56/57/66/67`) | `35` |
| Totale regen tijdens de rit `>= 0,2 mm` | `58` (hoogstens *Matig*) |
| Nat wegdek of erger (`roadPen >= 32`) | `68` (hoogstens *Goed*) |
| Wegdek licht vochtig (`roadPen >= 10`) | `79` (hoogstens *Goed*) |
| Dagregen op de vertrekdatum `>= 1,0 mm` | `85` |
| Dagregen op de vertrekdatum `>= 0,5 mm` | `90` |

### 5.5 Kwalificatieschaal

| Score | Kwalificatie |
| --- | --- |
| `90–100` | Uitstekend |
| `80–89` | Zeer goed |
| `60–79` | Goed |
| `40–59` | Matig |
| `20–39` | Slecht |
| `0–19` | Zeer slecht |

De scorekleuren hanteren eigen drempels: groen `>= 75`, lichtgroen `>= 55`, geel `>= 40`, rood daaronder.

---

## 6. Wind- & Rugwindadviseur

De adviseur raadt aan om **tegen** de verwachte terugwegwind in te vertrekken, zodat je op de terugweg rugwind hebt.

- **Terugkeermoment**: `start + max(1, round(uren / 2))`.
- **Vertrekrichting**: de herkomstrichting van de wind op het terugkeermoment; de terugkeerrichting ligt `180°` verder.
- **Rustige terugweg**: als de terugwegwind `< 8 km/u` is terwijl de startwind `>= 8 km/u` is, bepaalt de startwind de richting.
- **Geen voorspelling voor terugkeermoment**: de startwind bepaalt de richting.
- **Weinig wind**: start `< 8 km/u` en terug `< 10 km/u` betekent dat elke richting prima is.
- Een winddraai van **`>= 35°`** geeft een melding; een windstoot **`>= 45 km/u`** in het venster geeft een waarschuwing.

De engine bewaart ook per uurslot een windadvies (gebruikt als fallback voor de 5-daagse voorspelling). Met de standaard ritduur van 2 uur ligt het terugkeermoment op `start + max(1, round(2 / 2))` — **1 uur** vooruit — en geldt dezelfde drempel van **`>= 8 km/u`** bij vertrek voor de rustige-terugweg-regel.

---

## 7. Keuze van vertrekmomenten

### 7.1 Slimme ritplanner en beste fietsmoment van de dag

Kandidaatvensters zijn aaneengesloten uren op één datum die:

- niet vroeger starten dan `07:00` en `zonsopgang − 30 min` (vandaag: vanaf het volgende volle uur);
- starten vóór `18:00` en vóór zonsondergang;
- eindigen uiterlijk `zonsondergang + 15 min`.

Kandidaten worden gerangschikt op **rangschikkingsscore**: droge vensters (`< 0,2 mm` en volledige neerslagdata) krijgen een **`+10` rangschikkingsbonus** bovenop hun ritscore (zodat een droog venster bij gelijke of licht lagere score voorrang krijgt, maar een aanzienlijk beter scorend venster met meer dan 10 punten voorsprong toch kan winnen), gevolgd door droog-vlag, ritscore, minste regen en vroegste tijd. In *best*-modus telt het maximum van Offroad en Onroad.

- De **ritplanner** toont de top 3, op dezelfde dag minstens 2 uur uit elkaar.
- **Beste fietsmoment van de dag** kiest het langste droge venster tot aan je ingestelde ritduur. Is er geen droog venster, dan het best gerangschikte venster van de langste passende ritduur.

### 7.2 5-daagse voorspelling

In de engine (`daily_forecast`) beoordeelt elke dag de kandidaat-daguren vanaf `07:00` of `zonsopgang − 30 min` (wat het laatste is), vóór `18:00`, en eindigend uiterlijk `zonsondergang + 15 min` op dezelfde datum (tijdzone- en zomertijd-/wintertijdbewust). Eerst worden **2-uursvensters** geprobeerd, daarna **1-uursvensters**; past er geen enkel daglichtvenster meer (bv. 's avonds laat), dan wordt de dag overgeslagen zodat geen nachtelijk vertrekuur wordt aangeraden.

Elke kandidaat gebruikt **exact dezelfde vensterscore-functies** als secties 4 en 5 (inclusief duisternis-aftrek, motregencodes in de wegdek-aftrek en de volledige meeruurse Onroad-berekening), met een 2-uursvenster als het volgende slot op dezelfde datum valt en anders 1 uur. De engine bewaart het uur met de hoogste `max(Offroad, Onroad)` plus het aantal aaneengesloten droge daglichturen (`< 0,05 mm`) vanaf dat moment tot zonsondergang (max. 12, begrensd op datagaten en middernacht).

In het PWA-dashboard overschrijft elke dagkaart met beschikbare uurslots deze 2-uurs-fallback met de logica van **beste fietsmoment van de dag** uit sectie 7.1 voor de gekozen ritduur (inclusief bijbehorend dynamisch windadvies en aantal droge uren). Enkel dagen zonder uurslots vallen terug op de `daily_forecast`-samenvatting van de engine.

---

## 8. GPX Route-analyse

### 8.1 Ritduur

De gemiddelde snelheid uit de GPX wordt gebruikt als die tussen `8` en `45 km/u` ligt. Anders: gravel `21`, MTB `17`, wegfiets `25 km/u`. De scores gebruiken de duur naar boven afgerond op hele uren.

### 8.2 Tegenwind en rugwind

Elk routesegment wordt vergeleken met de wind op het geschatte passagetijdstip via de hoek tussen rijrichting en windherkomst:

| Hoek | Classificatie |
| --- | --- |
| `<= 60°` | Tegenwind |
| `60–120°` | Zijwind |
| `>= 120°` | Rugwind |

Resultaten worden gegroepeerd in stukken van 5, 10 of 20 km (kortere routes in vier kwartieren). Zodra het modderprofiel geladen is, worden lokale wind en temperatuur langs de route gebruikt, en de hoogste van de lokale en hoofdlocatie-neerslag.

### 8.3 Beste vertrekmomenten (top 3)

RideCheck scant tot 72 uur vooruit voor vertrekken tussen `07:00` en `17:00` die niet vóór `zonsopgang − 30 min` starten en uiterlijk `zonsondergang + 15 min` aankomen.

1. Start vanaf de Offroad- (gravel/MTB) of Onroad- (wegfiets) vensterscore.
2. Is de gemiddelde wind $\bar{W} \ge 12\text{ km/u}$, pas dan de tegen-/rugwindaanpassing toe (een route met veel rugwind wint punten):

$$
\Delta S_{\text{wind}} = -\mathrm{round}\left(\frac{\text{tegen}\% - \text{rug}\%}{100} \cdot \min\left(12, 0.4 \bar{W}\right)\right)
$$

   Waarbij $`\Delta S_{\text{wind}}`$ de score-aanpassing is (negatief bij overwegend tegenwind, positief bij overwegend rugwind), **$\text{tegen}\%$** en **$\text{rug}\%$** het aandeel tegen- en rugwind op de route zijn, en **$\bar{W}$** de gemiddelde windsnelheid (km/u).
3. Trek `10` af bij vertrek vóór zonsopgang of aankomst na zonsondergang (bovenop de eventuele duisternis-aftrek in de vensterscore).

Rangschikking: droge vensters (`volledige neerslagdata` en `< 0,2 mm`) krijgen een `+10` rangschikkingsbonus (gelijk aan de slimme ritplanner), daarna droogte, routescore, minste regen, minste tegenwind en vroegste tijd. De drie suggesties liggen waar mogelijk minstens 2 uur uit elkaar. De tegenwind-aanpassing geldt enkel voor deze top 3, niet voor de hoofdscorekaart van de route.

### 8.4 Modderprofiel langs de route

Voor gravel- en MTB-routes kiest RideCheck `round(afstand_km / 15) + 1` ankerpunten (minimaal 3, maximaal 6) in één gebundelde Open-Meteo-aanvraag, gecachet per route. Voor elk punt wordt de Modder-Index op het geschatte passagetijdstip berekend met het volledige 7-dagenmodel uit sectie 3.

De grondfactor komt van de dichtstbijzijnde Vlaams-Brabantse gemeente binnen 12 km; daarbuiten geldt standaard zandleem (`1,00`). Het modderigste stuk wordt uitgelicht bij een score `>= 55` of minstens `12` punten hoger dan het droogste stuk.

Op publieke hosts gebruikt het profiel standaard Open-Meteo-data, zonder modelconsensus, radar of KMI-calibratie. Het wijzigt de routescore niet.

### 8.5 Wegdekverdeling

Voor de wegdekanalyse deelt RideCheck automatisch maximaal 250 routepunten via `/api/surface` met Valhalla. Open-Meteo ontvangt 3 tot 6 routepunten voor weer en modder. De browser berekent de scores lokaal.

---

## 9. Ritchecks & Advies

Deze meldingen begeleiden een ritvenster en veranderen de score niet.

| Check | Drempels |
| --- | --- |
| Regen | Droog `< 0,2 mm`; waarschuwing `< 1,5 mm`; alarm vanaf `1,5 mm` |
| Daglicht | Waarschuwing vóór zonsopgang, na zonsondergang of einde binnen 30 min van zonsondergang |
| Gevoelstemp. (windchill) | Enkel uren met `T <= 10` en wind `>= 12 km/u`, berekend met wind `+ 20 km/u` fietssnelheid. Waarschuwing `<= 4 °C`, alarm `<= −3 °C` |
| Luchtkwaliteit | Waarschuwing vanaf Europese AQI `60`, alarm vanaf `80` |
| Pollen | Waarschuwing bij *hoog*, alarm bij *zeer hoog* |

Bij voldoende gegevens over locatie en zonstijden toont de app ook de geschatte burgerlijke schemering (zon 6° onder de horizon). Bij helder genoeg weer kan het dashboard waarschuwen voor een zon op 1–18° boven de horizon en aangeven uit welke richting ze schijnt. De GPX-waarschuwing houdt ook rekening met de afstand die je binnen 35° van de zonnerichting rijdt. Dit is advies voor zicht en verlichting. Voor de score telt of je vóór zonsopgang vertrekt of na zonsondergang aankomt, zoals beschreven bij de vensterscores en de GPX-rangschikking.

Het kledingadvies volgt de laagste gevoelstemperatuur in banden `< 2`, `< 8`, `< 13`, `< 18` en `>= 18 °C`, plus regen en verlichting waar nodig. Uitrustings- en bandendruktips volgen de modderscore (`20`, `45`, `75`) en wegdeknatheid; eten en drinken volgen ritduur en temperatuur.

### Luchtkwaliteitsklassen

| Europese AQI | Klasse |
| --- | --- |
| `< 20` | Goed |
| `20–39` | Redelijk |
| `40–59` | Matig |
| `60–79` | Slecht |
| `>= 80` | Zeer slecht |

### Pollenniveaus (korrels/m³, ondergrenzen)

| Soort | Laag | Matig | Hoog | Zeer hoog |
| --- | --- | --- | --- | --- |
| Gras | `1` | `10` | `50` | `150` |
| Berk, els | `1` | `20` | `80` | `200` |
| Bijvoet, ambrosia | `1` | `10` | `30` | `100` |

### Bandendruk-richtwaarden (`public/app.js`)

Via **🛞 Bandendruk ↗** onder **Uitrusting** opent een venster met drie bandendruktabellen (**voor / achter in bar**, weergegeven als `V … · A …`, en gelokaliseerd als `F / R`, `AV / AR`, `V / H`, `D / T`) voor fietsergewichten van `50 / 60 / 70 / 80 / 90 kg`. De basisdruk achteraan wordt berekend op basis van het totaalgewicht (`W_totaal = W_fietser + fiets/uitrusting`) en een omgekeerde machtsverhouding met de bandbreedte (gebaseerd op het 15%-indrukkingsprincipe):

| Categorie | Breedtes | Fiets + uitrusting | Basisformule achter (bar) | Verschil voor | Afronding / grenzen |
| --- | --- | --- | --- | --- | --- |
| **Koersfiets (binnenband)** | `25 / 28 / 30 mm` | `+9 kg` | `(1,8 + 0,05 * W_totaal) * (28 / b)^1,65` | `achter − 0,30` | `0,1 bar` (`3,0–8,5` achter, min `2,8` voor) |
| **Gravel 700c (tubeless)** | `40 / 45 / 50 mm` | `+10 kg` | `(0,85 + 0,022 * W_totaal) * (45 / b)^1,5` | `achter − 0,20` | `0,05 bar` (min `1,30` achter / `1,15` voor) |
| **MTB 29" (tubeless)** | `2.25" / 2.35" / 2.40"` | `+12 kg` | `(0,55 + 0,014 * W_totaal) * (2,35 / b_inch)^1,4` | `achter − 0,15` | `0,05 bar` (min `1,00` achter / `0,90` voor) |

#### Automatische correcties op basis van het gekozen rijslot

Elke tabel past de waarden automatisch aan op basis van de wegdekstatus (`asphalt.level`), regen tijdens de rit (`rainTotal`) en modder-index (`mudView.score`) van het geselecteerde rijslot:

| Categorie | Voorwaarde | Toegepaste correctie |
| --- | --- | --- |
| **Koersfiets** | IJzelkans (`icy`) | `−0,5 bar` |
| **Koersfiets** | Nat wegdek / plassen of ritregen `>= 0,2 mm` | `−0,3 bar` |
| **Koersfiets** | Licht vochtig wegdek (`damp`) | `−0,2 bar` |
| **Koersfiets** | Droog asfalt | `0,0 bar` |
| **Gravel 700c** | Modder-index `>= 60` | `−0,25 bar` |
| **Gravel 700c** | Modder-index `>= 40` | `−0,15 bar` |
| **Gravel 700c** | Modder-index `< 20` en droog asfalt | `+0,15 bar` |
| **MTB 29"** | Modder-index `>= 60` | `−0,15 bar` |
| **MTB 29"** | Modder-index `>= 40` | `−0,10 bar` |
| **MTB 29"** | Modder-index `< 20` | `+0,10 bar` |

Onder elke tabel staan aanvullende praktijktips (koersfiets tubeless `−0,3 tot −0,5 bar`, slecht asfalt/kasseien `−0,3 tot −0,5 bar`, hookless max `5,0 bar`; gravel binnenband `+0,3 bar`, vooral asfalt/harde gravel `+0,2 tot +0,3 bar`, bikepacking-bagage bijtellen; MTB binnenband `+0,2 tot +0,3 bar`, veel asfalt/veldwegen `+0,15 tot +0,2 bar`, stevig trail-karkas/tire insert `−0,1 bar` of lichte XC-band/stenen `+0,1 bar`).

---

## 10. Scorebereik, Bovengrenzen & Niet-Uniciteit

### 10.1 Zitten er "gaten" tussen 0 en 100?

**Nee.** Wiskundig gezien is **elk geheel getal van `0` t.e.m. `100` bereikbaar** voor zowel Offroad (`computeOffroadScore`) als Onroad (`computeOnroadScore`) over alle mogelijke combinaties van invoerparameters (`0` onbereikbare waarden).

In de praktijk merk je wél **sprongen** door de harde bovengrenzen (`Math.min(score, ...)`) en drempelstappen:

- **Offroad**: `mud_score >= 10` begrenst op maximaal `89`; `>= 20` op `79`; `>= 40` of `precip >= 0,2 mm` op `59`. Extra drempelstappen gelden bij modderniveaus `45` (`−4`), `60` (`−8`), `75` (`−12`) en opgevroren modder (`−18`).
- **Onroad**: `day_rain >= 0,5 mm` begrenst op maximaal `90`; `>= 1,0 mm` op `85`; licht vochtig/nat asfalt (`road_penalty >= 10`) op `79`; actieve regen (`precip >= 0,2 mm`) op `58`.
- **Veiligheidsplafonds bij gevaarlijk weer (beide modes, ook na GPX-windcorrectie)**: onweer (`WMO >= 95` / `⛈️`) begrenst op maximaal **`25`**; aanvriezende regen/motregen (`WMO 56, 57, 66, 67`) begrenst op maximaal **`35`**.
- **Temporele neerslaguitlijning**: omdat Open-Meteo `precipitation` op uur `t` de som over het voorgaande uur (`t − 1` tot `t`) is, gebruiken ritvensters `[start, start + hours)` de neerslag op `slots[start + 1 .. start + hours]` (gelijk aan Buienradar/minutely-15 einduur-uitlijning), terwijl temperatuur, wind en modderhistorie op `start .. start + hours − 1` blijven.

Door die bovengrenzen zie je bij een licht vochtig wegdek bijvoorbeeld nooit een `82` of `88` (alles wordt afgekapt op `79`), terwijl bij droog weer met variërende wind die tussenliggende waarden wél kunnen voorkomen.

### 10.2 Is elke score een unieke combinatie van parameters?

**Nee.** Beide scorefuncties zijn **veel-op-één (many-to-one)**: duizenden verschillende combinaties van weerparameters leiden tot exact dezelfde score:

1. **Veel-op-één compressie**: `6` (Offroad) tot `13` (Onroad) invoerparameters worden samengevat in één enkel geheel getal (`0–100`).
2. **Uitwisselbare strafpunten**: verschillende weerfactoren kunnen optellen tot exact dezelfde aftrek. Zo kan **Onroad = `79`** onder meer ontstaan door:
   - Droog wegdek + stevige wind (`40 km/u`, `round((40 − 14) × 0,8) = −21` pt) → **`79`**
   - Droog wegdek + koude `1 °C` (`−10` pt) + wind `28 km/u` (`round((28 − 14) × 0,8) = −11` pt) → **`79`**
   - Licht vochtig wegdek (`road_penalty = 10`, overige omstandigheden ideaal) → afgekapt op **`79`**
3. **Afkappen onder- en bovenaan**: plafonds werken als **maximumscore** (lagere scores blijven mogelijk). Zo wordt elke situatie met `>= 0,2 mm` totale ritregen begrensd op maximaal **`59`** (Offroad) of **`58`** (Onroad), een modderscore `>= 40` begrenst enkel **Offroad** op maximaal **`59`** (modder beïnvloedt Onroad niet), en elke combinatie met `>= 100` totale strafpunten valt samen op **`0`**.

Een score is dus een **samenvattende fietsbaarheidsindex**, geen unieke vingerafdruk van het weer — daarom toont de UI er ook altijd de onderliggende parameters (regen, modder, wind, waarschuwingen) naast.

---

## 11. Afkortingenlijst

| Afkorting | Betekenis |
| --- | --- |
| **API** | *Application Programming Interface* — programmatische interface waarmee RideCheck weerdata ophaalt |
| **AROME** | *Application of Research to Operations at Mesoscale* — fijnmazig weermodel van [Météo-France](https://meteofrance.com/) |
| **AWC** | *[Aviation Weather Center](https://aviationweather.gov/)* — luchtvaartweerdienst van NOAA |
| **AWS** | *Automatic Weather Station* — automatisch grondweerstation (o.a. [KMI Open Data](https://opendata.meteo.be/)) |
| **Bft** | *[Beaufort](https://nl.wikipedia.org/wiki/Schaal_van_Beaufort)* — windkrachtschaal (`0–12`) |
| **DWD** | *[Deutscher Wetterdienst](https://www.dwd.de/)* — Duitse meteorologische dienst (beheerder van ICON) |
| **EAQI / AQI** | *[European Air Quality Index](https://airindex.eea.europa.eu/)* — Europese luchtkwaliteitsindex (EEA) |
| **ECMWF** | *[European Centre for Medium-Range Weather Forecasts](https://www.ecmwf.int/)* — Europees weermodelcentrum (IFS) |
| **ET₀** | *Referentie-evapotranspiratie* ([FAO-standaard](https://www.fao.org/4/x0490e/x0490e00.htm), in mm) — maat voor verdamping / droging van bodem |
| **GEM** | *Global Environmental Multiscale* — Canadees weermodel ([Environment Canada](https://weather.gc.ca/)) |
| **GFS / HRRR** | *[Global Forecast System](https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast)* / *High-Resolution Rapid Refresh* — Amerikaanse weermodellen van NOAA |
| **GPX** | *[GPS Exchange Format](https://www.topografix.com/gpx.asp)* — standaard bestandsformaat voor fietsroutes |
| **ICAO** | *[International Civil Aviation Organization](https://www.icao.int/)* — 4-letterige luchthavencode (bv. `EBBR` voor Brussel-Nationaal) |
| **ICON** | *[Icosahedral Nonhydrostatic](https://www.dwd.de/EN/ourservices/nwp_forecast_data/nwp_forecast_data.html)* — weermodel van DWD (`ICON-EU` en `ICON Global`) |
| **KMI / RMI** | *[Koninklijk Meteorologisch Instituut van België](https://www.meteo.be/)* / *Royal Meteorological Institute* ([opendata.meteo.be](https://opendata.meteo.be/)) |
| **KNMI** | *[Koninklijk Nederlands Meteorologisch Instituut](https://www.knmi.nl/)* (beheerder van HARMONIE) |
| **METAR** | *[Meteorological Aerodrome Report](https://aviationweather.gov/data/metar/)* — gestandaardiseerd halfuurlijks luchthaven-weerbericht |
| **MTB** | *Mountainbike* |
| **NOAA** | *[National Oceanic and Atmospheric Administration](https://www.noaa.gov/)* — Amerikaanse weer- en oceaanorganisatie |
| **NWP** | *Numerical Weather Prediction* — numeriek (rooster)weermodel |
| **OSM** | *[OpenStreetMap](https://www.openstreetmap.org/)* — open kaartdatabase voor kaarten, wegdektypes en POI's |
| **PM₂.₅ / PM₁₀** | *Particulate Matter* — fijnstofdeeltjes kleiner dan `2,5 µm` resp. `10 µm` |
| **POI** | *Point of Interest* — nuttig punt langs een route (café, bakkerij, drinkwaterpunt) |
| **PWA** | *Progressive Web App* — installeerbare webapplicatie met offline-ondersteuning |
| **RV / RH** | *Relatieve luchtvochtigheid* / *Relative Humidity* (in `%`) |
| **UI** | *User Interface* — gebruikersinterface |
| **UTC** | *Coordinated Universal Time* — internationale standaard-wereldtijd |
| **UV** | *Ultraviolet* — zonkrachtindex |
| **WMO** | *[World Meteorological Organization](https://wmo.int/)* — internationale standaard voor weercodes (`0–99`) |

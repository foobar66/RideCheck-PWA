# Scoring & Weather Methodology

RideCheck computes its scores transparently in the browser: the weather engine lives in [`public/engine.js`](../public/engine.js), shared pure scoring/GPX modules live under [`public/js/`](ARCHITECTURE.md#4-modular-frontend-js-service-worker-cache--update-architecture), and the UI orchestration lives in [`public/app.js`](../public/app.js). Rather than showing raw weather numbers alone, it models **trail mud**, **asphalt drying**, **multi-model uncertainty** and **tailwind return routing** across your chosen ride duration.

`engine.js` is a port of `ride_check.scm`. On private hosts the payload comes from that server backend instead; this document describes the JavaScript implementation.

---

## 1. Data Sources

| Data | Source | Range |
| --- | --- | --- |
| Hourly weather, soil moisture, ET₀ (reference evapotranspiration), radiation, visibility | Open-Meteo Forecast | 7 past days + 6 forecast days |
| Precipitation and weather code per model | Open-Meteo (4 models) | 6 forecast days |
| Radar / nowcast | Buienradar (Benelux) or Open-Meteo `minutely_15` | about 2–3 h |
| Ground observations (Belgium) | KMI / RMI (Royal Meteorological Institute of Belgium) Automatic Weather Stations (AWS) | recent hours |
| Airport present weather (Benelux & border) | NOAA (National Oceanic and Atmospheric Administration) AviationWeather.gov METAR (Meteorological Aerodrome Report, `/api/metar`) | last 3 hours |
| Air quality and pollen | Open-Meteo Air Quality | 5 days |

The model, air-quality, radar, KMI and METAR requests are optional: if one fails, the payload is still built without it. On public hosts a normal start can reuse a forecast saved less than 15 minutes ago. See the [user guide](../README.md#7-riding-offline) for offline recovery.

---

## 2. Multi-Model Precipitation Consensus & Radar

RideCheck blends four models per region:

- **Europe** (`34–72° N`, `15° W – 35° E`): `knmi_seamless` (KNMI HARMONIE), `meteofrance_seamless` (AROME), `icon_eu` (DWD ICON-EU), `ecmwf_ifs025` (ECMWF IFS)
- **Elsewhere**: `gfs_seamless` (NOAA GFS / HRRR), `icon_global` (DWD ICON Global), `ecmwf_ifs025` (ECMWF IFS), `gem_seamless` (Environment Canada GEM)

Only the current and future hours are blended. Past hours keep the primary Open-Meteo values (plus KMI calibration, see 2.4).

### 2.1 Median and weather code (WMO)

For each hour, precipitation is the **median** (middle value) of the available models. The **WMO weather code** (World Meteorological Organization standard) is then selected in the following priority order (first matching row wins):

| Priority | Condition | Weather code used |
| --- | --- | --- |
| 1 | **Severe weather confirmed:** at least `2` models (or at least half of available models) report thunderstorm (`95–99`), freezing precipitation (`56, 57, 66, 67`), or snow (`71–77, 85, 86`) | Median of those severe codes (kept even at low precipitation so safety warnings are never hidden) |
| 2 | **Drizzle at trace amounts:** blended precipitation `< 0.15 mm` and `>= 2` models report drizzle (`51–57`) | Median of the drizzle codes, so fine drizzle is not filtered out |
| 3 | **Dry weather:** blended precipitation `< 0.15 mm`, otherwise | Median of the dry codes (`< 51`, e.g. clear/cloudy/fog); if every model and the base forecast only give non-severe rain codes, falls back to `2` (*Partly cloudy*) |
| 4 | **Wet weather:** blended precipitation `>= 0.15 mm` | Median of the wet codes (`>= 51`), or of all model codes if none is wet |

*(When there is an even number of codes, the upper middle code is chosen so selection remains slightly conservative.)*

#### WMO weather code reference in RideCheck

| Category | WMO codes | Meaning & icon in the app |
| --- | --- | --- |
| **Dry (`< 51`)** | `0`, `1`, `2`, `3` | ☀️ Clear (`0`), 🌤️ Mainly clear (`1`), ⛅ Partly cloudy (`2`), ☁️ Overcast (`3`) |
| **Fog (`< 51`)** | `45`, `48` | 🌫️ Fog (`45`), 🌫️ Depositing rime fog (`48`) |
| **Drizzle (`51–57`)** | `51`, `53`, `55` | 🌦️ Light drizzle (`51`), 🌦️ Moderate drizzle (`53`), 🌧️ Dense drizzle (`55`) |
| **Freezing / ice** | `56`, `57`, `66`, `67` | 🌧️ Freezing drizzle (`56`, `57`), Freezing rain (`66`, `67`) — **severe** |
| **Rain (`61–65`, `80–82`)** | `61`, `63`, `65`, `80–82` | 🌧️ Light/moderate/heavy rain (`61/63/65`), 🌦️/🌧️/🌧️ Rain showers (`80/81/82`) |
| **Snow (`71–77`, `85–86`)** | `71`, `73`, `75`, `77`, `85`, `86` | 🌨️ Light/moderate snow (`71/73`), ❄️ Heavy snow (`75`), Snow grains (`77`), Snow showers (`85/86`) — **severe** |
| **Thunderstorm (`95–99`)** | `95`, `96`, `99` | ⛈️ Thunderstorm (`95`), Thunderstorm with hail (`96`, `99`) — **severe** |

For the current hour, a **radar override** (section 2.2) or **airport METAR** (section 2.5) can further upgrade a dry weather code to the actually observed rain or drizzle.

### 2.2 Precipitation radar override (nowcast)

For the short term (the next 2–3 hours), RideCheck uses a **live precipitation radar nowcast** alongside the four weather models:

- **Benelux** (`49.4–53.6° N`, `2.5–7.3° E`): the **Buienradar 5-minute precipitation radar** (via `/api/buienradar`, summed per clock hour over the next ~2 hours).
- **Outside the Benelux, or if Buienradar is unavailable**: **Open-Meteo `minutely_15`** (15-minute precipitation nowcast over the next 3 hours, summed per clock hour).

This precipitation radar replaces the model median when it is `>= 0.05 mm` **and** strictly higher than that median. A dry weather code (`< 51`) is upgraded only when that radar override is active (`radar > model median`) **and** the radar value is `>= 0.08 mm`: to `61` (light rain, from `0.5 mm`) or `51` (light drizzle).

### 2.3 Model uncertainty penalty (`0–14 pts`)

Used by the Onroad score when individual models see rain that the median may hide. Because Open-Meteo reports precipitation at hour `t` as the sum over the preceding hour (`t − 1` to `t`), RideCheck inspects array slots `start` through `end` (inclusive). Radar does not count as a model.

Example for a ride from **10:00 to 12:00** (`start = 10:00`, `end = 12:00`):

| Calculation | Hourly slots used |
| --- | --- |
| Temperature, wind and road surface | `10:00`, `11:00` |
| Total ride rain ($`R_{\text{ride}}`$) | `11:00`, `12:00` |
| Model uncertainty ($`P_{\text{unc}}`$) | `10:00`, `11:00`, `12:00` |

| Models seeing rain | Raw penalty |
| --- | --- |
| `0` | `0` |
| `1` | `8` |
| `2` or more | `14` |

The penalty is reduced by `round(rain_total × 14)`, floored at `0`, so rain that is already counted is not penalised twice:

$$
P_{\text{unc}} = \max\left(0, P_{\text{raw}} - \mathrm{round}\left(14 \cdot R_{\text{ride}}\right)\right)
$$

Where:
- $`P_{\text{unc}}`$: final model uncertainty penalty (floored at `0`).
- $`P_{\text{raw}}`$: raw uncertainty penalty from the table above (`0`, `8`, or `14`).
- $`R_{\text{ride}}`$: total forecast rain during the ride (mm); $\mathrm{round}(\cdot)$ rounds to the nearest integer.

For Benelux radar nowcasts (Buienradar 5-minute reflectivity values $V \in [0, 255]$), rain intensity $I$ (mm/h) and hourly accumulation are converted as:

$$
I = \begin{cases} 0 & V = 0 \\ 10^{\frac{V - 109}{32}} & V > 0 \end{cases} \qquad P_{\text{radar,h}} = \sum_{k} \frac{I_k}{12}
$$

Where:
- **$V$**: raw Buienradar reflectivity integer (`0–255`) for a 5-minute block (`0` = dry).
- **$I$** (and $`I_k`$): converted rain rate in mm/h for 5-minute block $k$.
- $`P_{\text{radar,h}}`$: hourly radar rainfall total in mm (divided by `12` because there are 12 five-minute blocks per hour).

### 2.4 KMI / RMI ground-station calibration (Belgium)

Within the Belgian bounding box (`49.45–51.55° N`, `2.5–6.45° E`), RideCheck requests station data from `/api/kmi-obs`. The proxy selects from the 14 official KMI/RMI Automatic Weather Stations within **35 km** (`opendata.meteo.be`, `aws:aws_1hour`, CC BY 4.0), with a 10-minute edge cache per station.

- Hourly rainfall for past and current hours is max-blended: `max(model, KMI)`.
- Relative humidity is max-blended for the current hour only. If there is no station row for that hour yet, the latest observation is used.

The result feeds both the Mud Index and the asphalt model. The active station and its measurements appear in the **Models & radar** modal.

### 2.5 Airport METAR present-weather calibration (Benelux & border)

Fine drizzle (`-DZ`) falling from low stratus clouds is a well-known blind spot across conventional weather sources:

- **Automatic rain gauges (e.g. KMI tipping buckets)** measure liquid volume and often stay at `0.0 mm/h` during prolonged light drizzle (`0.01–0.03 mm/h`) because droplets evaporate or fail to trip the ~`0.1 mm` bucket threshold.
- **Weather radar (e.g. Buienradar)** scales with the sixth power of droplet diameter ($D^6$) and scans above low stratus (~`250 m`), so fine drizzle produces virtually no radar echo.
- **NWP (Numerical Weather Prediction) models (KNMI, AROME, ICON, ECMWF)** frequently round trace stratus drizzle down to `0.0 mm` and WMO code `3` (*Overcast*).
- **Airport METAR stations** use optical forward-scatter present-weather sensors (disdrometers) and human observers that detect individual droplets by size and fall speed, immediately reporting `-DZ` or `DZ`.

Within the Benelux & border bounding box (`49.2–53.8° N`, `2.3–7.5° E`), RideCheck queries `/api/metar` for the nearest of **22 airport stations within 45 km** via the free public NOAA/AWC (Aviation Weather Center) `aviationweather.gov` Data API (last 3 hours, 10-minute Cloudflare Edge cache per ICAO — International Civil Aviation Organization — station):

| Country | ICAO stations |
| --- | --- |
| **Belgium (10)** | `EBBR` Brussels Airport (Zaventem), `EBAW` Antwerp (Deurne), `EBCI` Charleroi (Brussels South), `EBLG` Liège (Bierset), `EBOS` Ostend–Bruges, `EBKT` Kortrijk–Wevelgem, `EBBE` Beauvechain, `EBBL` Kleine-Brogel, `EBFS` Florennes, `EBCV` Chièvres |
| **Netherlands (8)** | `EHAM` Amsterdam Schiphol, `EHRD` Rotterdam The Hague, `EHEH` Eindhoven, `EHBK` Maastricht Aachen, `EHWO` Woensdrecht, `EHGR` Gilze-Rijen, `EHGG` Groningen Eelde, `EHLW` Leeuwarden |
| **Border (4)** | `ELLX` Luxembourg (Findel, LU), `LFQQ` Lille–Lesquin (FR), `EDDK` Cologne/Bonn (DE), `EDDL` Düsseldorf (DE) |

#### METAR `wxString` to WMO code mapping

Space-separated tokens in `wxString` are evaluated in priority order (highest severity wins). Vicinity tokens starting with `VC` (e.g. `VCSH`, `VCFG`) are ignored because they do not occur at the station itself:

| Priority | METAR token(s) | Mapped WMO code | Meaning |
| --- | --- | --- | --- |
| 1 | `GR` / `-GR` / `+GR` (incl. `TSGR`, `SHGR`) | `96` / `99` | Hail / heavy hail (severe cap `<= 25`) |
| 1 | `TS*` (without `GR`) | `95` | Thunderstorm |
| 2 | `FZRA` / `+FZRA` | `66` / `67` | Freezing rain |
| 2 | `FZDZ` / `+FZDZ` | `56` / `57` | Freezing drizzle |
| 3 | `-RA` / `RA` / `+RA` (incl. `SHRA`, `RADZ`, `UP`) | `61` / `63` / `65` | Light / moderate / heavy rain (`UP` → `61`) |
| 4 | `-SN` / `SN` / `+SN` (incl. `SG`, `PL`, `GS`) | `71` / `73` / `75` | Light / moderate / heavy snow |
| 5 | `-DZ` / `DZ` / `+DZ` | `51` / `53` / `55` | Light / moderate / heavy drizzle |
| 6 | `FZFG` / `FG` | `48` / `45` | Freezing fog / fog |

#### Current-hour blending & persistent drizzle escalation

- **Freshness & severity-ranked WMO upgrade:** Current-hour WMO codes and dewpoint humidity are only applied when the latest METAR report is fresh relative to the **exact current timestamp** (age within `[-5, 60]` minutes — stale reports and reports more than 5 minutes in the future are rejected); older reports still feed the past-hour drying model. Upgrades compare meteorological severity rank (thunderstorm > freezing drizzle/rain > rain > snow > drizzle > fog) rather than raw WMO numbers, so freezing drizzle (`56`) overrides rain (`61`) and snow (`73`) never overwrites freezing rain (`66`).
- **Consecutive light drizzle escalation:** A single `-DZ` report (`51`) marks the road as *Damp* (`−14` when `H >= 88%`, or `−10` at lower RH, provided no heavier road rule applies). Only when drizzle persists **consecutively** — without a dry report, non-drizzle rain, or a **time gap greater than 60 minutes** — across **`>= 2` distinct hours** or **`>= 3` half-hour reports** is it escalated to WMO **`53`** (moderate drizzle, `−32` *Wet road* at `H >= 85%`, capped at `68`).
- **Trace moisture floor for drying carry-over:** For each non-future past or current hour (`<= now`, max 5 min clock skew) with METAR-confirmed falling precipitation (excluding dry `TS` or fog-only reports), RideCheck applies a conservative max-blended trace moisture floor (`max(existing, floor)` with `0.08 mm` for `-DZ`, `0.15 mm` for `DZ`/`+DZ`, `0.25 mm` for `RA` — raising both `0.0 mm` and smaller positive values below the floor). Keeping `-DZ` at `0.08 mm` (`< 0.1 mm`) preserves the distinction between a single `-DZ` (*Damp −14*) and persistent `-DZ` (*Wet −32*) while carrying residual dampness into the next 1–2 hours.
- **Dewpoint humidity floor:** When a fresh METAR includes air temperature ($T$) and dewpoint ($`T_d`$) in °C, relative humidity is computed via the Magnus approximation and applied as a conservative floor ($`\max(\text{RH}_{\text{model}}, \text{RH}_{\text{METAR}})`$) on the current hour (marking `applied_current: true`):

$$
\text{RH}_{\text{METAR}} = \mathrm{round}\left(\mathrm{clamp}\left(100 \cdot \frac{\exp\left(\frac{17.625 T_d}{243.04 + T_d}\right)}{\exp\left(\frac{17.625 T}{243.04 + T}\right)}, 0, 100\right)\right)
$$

  Where **$T$** is air temperature (°C), $`T_d`$ is dewpoint temperature (°C), **$\exp(x) = e^x$** approximates saturation vapour pressure (Magnus formula), **$\mathrm{clamp}(x, 0, 100)$** bounds the result to `[0, 100]`, and **$\mathrm{round}$** rounds to whole percent.
- **UI transparency:** Metadata distinguishes **`applied_current`** (current hour modified) from **`applied_history`** (only recent hours modified for the drying model). The Onroad explanation appends `Incl. METAR <ICAO> (<wxString>).` only when `applied_current` is true (with `wx_string`), and the Details sub-view differentiates *applied to current hour*, *applied to recent hours (drying model)*, and *informational*.

### 2.6 Model agreement (precipitation)

The ride checks show how much the models agree on the ride total. This is informational and does not change the score. It uses the exact same ride rain slots (`[start + 1h, end]`) as the ride rain total and requires at least two models covering every hour of the ride.

| Indicator | Condition (the first matching row applies) |
| --- | --- |
| Warning: radar sees rain | All models dry, radar total `>= 0.2 mm` |
| Strong model agreement | All dry with spread `< 0.2 mm` and ride total `< 0.2 mm`, or all wet with spread `<= 1.5 mm` |
| Moderate model agreement | Only one model differs on wet/dry with spread `<= 2.5 mm`, or all wet with spread `<= 3.5 mm` |
| Weak model agreement | Everything else |

A model counts as wet from a rounded total of `0.2 mm`; spread is the difference between the highest and lowest model total.

#### Central dryness threshold (`0.2 mm` after half-up rounding)

To keep what the cyclist sees 100% consistent with every decision, RideCheck first sums precipitation across all ride rain slots (`[start + 1h, end]`) and then rounds that total once deterministically **half-up** to `0.1 mm`:

$$
R_{\text{rounded}} = \frac{\lfloor 10 \cdot R_{\text{ride}} + 0.5 + 10^{-9} \rfloor}{10}
$$

- **Classification (`R_rounded >= 0.2 mm`, effective from `0.15 mm`):** uniformly governs the rain check, model agreement, the `+10` dry-window ranking bonus in the planner and GPX ranking, and the active-rain score caps (`max 58` Onroad, `max 59` Offroad) — identically in JavaScript (`engine.js`, `app.js`) and Guile (`ride_check.scm`). Anything displayed as `0.2 mm` is always treated as *wet*.
- **Physical calculations keep raw precision:** the Mud Index, asphalt drying model, evapotranspiration, and linear rain penalties (`12 × R_ride` / `14 × R_ride`) continue to use unrounded millimetre values.

---

## 3. Physical Mud Index (`0–100`)

The Mud Index estimates how wet or muddy unpaved trails are at each hour. Five components are added, multiplied by a soil factor $`f_{\text{soil}}`$, and topped with an optional thaw penalty $`S_{\text{thaw}}`$:

$$
\text{Mud} = \mathrm{round}\left(\mathrm{clamp}\left(\left(S_{\text{rain}} + S_{\text{soil}} + S_{\text{drizzle}} + S_{\text{fresh}} + S_{\text{winter}}\right)\cdot f_{\text{soil}} + S_{\text{thaw}},  0,  100\right)\right)
$$

#### Component equations

1. **Effective 7-day weighted rain ($0\text{–}48$):**

$$
c_{\text{cold}} = \mathrm{clamp}\left(1 - \frac{\text{ET}_{0,72\text{h}} - 2}{8},  0.25,  1.0\right)
$$

$$
R_w = R_{0\text{–}12} + 0.85 R_{12\text{–}24} + 0.60 R_{24\text{–}48} + 0.35 R_{48\text{–}72} + 0.28 c_{\text{cold}} R_{72\text{–}120} + 0.16 c_{\text{cold}} R_{120\text{–}168}
$$

$$
R_{\text{eff}} = \max\left(0,  R_w - 0.75 \text{ET}_{0,48\text{h}}\right), \qquad S_{\text{rain}} = \min\left(48,  \frac{R_{\text{eff}}}{15}\cdot 48\right)
$$

2. **Multi-layer soil moisture (`0–9 cm`, $0\text{–}30$):**

$$
\theta = 0.45 \theta_{0\text{–}1} + 0.35 \theta_{1\text{–}3} + 0.20 \theta_{3\text{–}9}, \qquad S_{\text{soil}} = 30 \cdot \mathrm{clamp}\left(\frac{\theta - 0.18}{0.40 - 0.18},  0,  1\right)
$$

3. **Sustained drizzle / wet hours ($0\text{–}12$), fresh rain ($0\text{–}8$), winter saturation ($0$ or $6$) & thaw ($0$ or $15$):**

$$
S_{\text{drizzle}} = \min\left(12,  0.85 N_{\text{wet},36\text{h}}\right), \qquad S_{\text{fresh}} = \min\left(8,  2.5 R_{6\text{h}}\right)
$$

$$
S_{\text{winter}} = \begin{cases} 6 & \text{if } \theta \ge 0.35  \land  \text{ET}_{0,48\text{h}} < 1.5  \land  R_{48\text{h}} \ge 2.0 \\ 0 & \text{otherwise} \end{cases}, \qquad S_{\text{thaw}} = \begin{cases} 15 & \text{if } T_{\min,12\text{h}} \le 0  \land  T \ge 1.5  \land  \theta \ge 0.30 \\ 0 & \text{otherwise} \end{cases}
$$

where:
- $`S_{\text{rain}}, S_{\text{soil}}, S_{\text{drizzle}}, S_{\text{fresh}}, S_{\text{winter}}`$: the five component sub-scores.
- $`f_{\text{soil}}`$: soil drainage multiplier (section 3.1: `0.80` sand, `1.00` sandy loam, `1.12` loam).
- $`S_{\text{thaw}}`$: extra penalty (`+15`) for thaw mud after overnight frost.
- $`\text{ET}_{0,48\text{h}}, \text{ET}_{0,72\text{h}}`$: total FAO reference evapotranspiration (mm) over the past 48 and 72 hours.
- $`c_{\text{cold}}`$: cold-persistence factor in `[0.25, 1.0]` (`1.0` in cold/dull weather, `0.25` in warm/sunny weather), controlling how much 3–7 day old rain lingers.
- $`R_{a\text{–}b}`$: rainfall between $a$ and $b$ hours ago (mm); $`R_w`$ = weighted sum; $`R_{\text{eff}}`$ = effective rain after subtracting evaporation.
- $`\theta_{0\text{–}1}, \theta_{1\text{–}3}, \theta_{3\text{–}9}`$: volumetric soil moisture ($\text{m}^3/\text{m}^3$) at 0–1, 1–3, and 3–9 cm depth; **$\theta$** = weighted average.
- $`N_{\text{wet},36\text{h}}`$: number of hours in the past 36 h with precipitation $\ge 0.1\text{ mm}$.
- $`T, T_{\min,12\text{h}}`$: current air temperature and minimum temperature over the past 12 h (°C).
- **$\land$** denotes logical *AND* (all conditions must hold simultaneously); **$\mathrm{clamp}(x, a, b)$** bounds $x$ between $a$ and $b$.

| Component | Range | Formula / physical basis |
| --- | --- | --- |
| **1. Effective 7-day rain** | `0–48` | Weighted rain windows minus `0.75 × ET₀` of the last 48 h. Maximum reached at `15 mm` effective rain. |
| **2. Soil moisture (`0–9 cm`)** | `0–30` | `0–1 cm` (45 %), `1–3 cm` (35 %), `3–9 cm` (20 %), scaled linearly from `0.18` (dry) to `0.40 m³/m³` (saturated), plus a `+6` winter low-evaporation boost when `soil ≥ 0.35`, `ET₀ 48h < 1.5 mm`, and `rain 48h ≥ 2 mm`. |
| **3. Sustained drizzle / wet hours** | `0–12` | `0.85 pts` per hour with `>= 0.1 mm` in the last 36 h. |
| **4. Fresh rain boost** | `0–8` | `2.5 pts` per mm in the last 6 h. |

Rain window weights:

| Age of rain | Weight |
| --- | --- |
| `0–12 h` | `1.00` |
| `12–24 h` | `0.85` |
| `24–48 h` | `0.60` |
| `48–72 h` | `0.35` |
| `72–120 h` | `0.28 × coldFactor` |
| `120–168 h` | `0.16 × coldFactor` |

`coldFactor = clamp(1 − (ET₀_72h − 2) / 8, 0.25, 1.0)`. Older rain therefore lingers in cold, dull weather (72 h ET₀ of 2 mm or less) and fades in warm, sunny weather (8 mm or more).

For future hours the index uses the blended forecast precipitation.

### 3.1 Soil factor

| Context | Soil factor |
| --- | --- |
| Default (sandy loam, *zandleem*) | `1.00` |
| Within 4 km of Grimbergen | `1.02` |
| GPX mud profile: sandy soil (*zandgrond*) | `0.80` |
| GPX mud profile: loam (*leem*) | `1.12` |

The sandy and loam factors come from a table of Flemish Brabant municipalities (section 8.4).

### 3.2 Frost and thaw

- **Frozen / ice risk**: temperature `<= 0.5 °C` and mud score `>= 35`.
- **Thaw mud (`+15 pts`)**: minimum temperature of the last 12 h `<= 0 °C`, current temperature `>= 1.5 °C`, and weighted `0–9 cm` soil moisture `>= 0.30`. The penalty is added after the soil factor.

### 3.3 Mud levels

| Score | Label |
| --- | --- |
| `0–19` | Dry & fast |
| `20–39` | Slightly damp |
| `40–59` | Wet / puddles |
| `60–79` | Muddy |
| `80–100` | Soaked / heavy mud |

The frozen and thaw states override these labels.

### 3.4 Trend and surface estimates

The mud trend compares today with tomorrow: a change of `10` points or more shows as drying out or getting wetter. The per-surface figures are simple multiples of the current mud score (corrected for soil type): gravel `× 0.55`, sand `× 0.80`, sandy loam `× 1.00`, loam/woods `× 1.12`.

---

## 4. Offroad / Gravel Score (`0–100`)

Calculated in two stages over the ride window $`[t_0, t_0 + H)`$, starting from **`100`**. First, mud, frost, and ride rain are deducted and capped at the mud/rain ceiling $`C_{\text{mud}}`$; **then** wind, gusts, cold, darkness, missing data, and the severe-weather ceiling $`C_{\text{sev}}`$ are applied:

$$
S_{\text{base}} = \min\left(100 - \mathrm{round}(0.62 M_{\max}) - P_{\text{tier}} - P_{\text{frozen}} - P_{\text{rain}}, C_{\text{mud}}\right)
$$

$$
S_{\text{offroad}} = \mathrm{clamp}\left(\min\left(S_{\text{base}} - P_{\text{wind}} - P_{\text{gust}} - P_{\text{cold}} - P_{\text{dark}} - P_{\text{miss}}, C_{\text{sev}}\right), 0, 100\right)
$$

with:

$$
P_{\text{rain}} = \min\left(30, \mathrm{round}(12 R_{\text{ride}})\right), \qquad P_{\text{wind}} = \begin{cases} \min\left(18, \mathrm{round}(0.7 (W_{\max} - 22))\right) & W_{\max} > 22 \\ 0 & W_{\max} \le 22 \end{cases}
$$

| Cap | Condition (first matching row applies) | Maximum score |
| --- | --- | --- |
| Mud/rain cap ($`C_{\text{mud}}`$, before wind/cold/dark) | $`M_{\max} \ge 40`$ or $`R_{\text{ride}} \ge 0.2\text{ mm}`$ | `59` |
| Mud/rain cap ($`C_{\text{mud}}`$, before wind/cold/dark) | $`M_{\max} \ge 20`$ | `79` |
| Mud/rain cap ($`C_{\text{mud}}`$, before wind/cold/dark) | $`M_{\max} \ge 10`$ | `89` |
| Severe-weather cap ($`C_{\text{sev}}`$, at the end) | Thunderstorm (`WMO >= 95`) | `25` |
| Severe-weather cap ($`C_{\text{sev}}`$, at the end) | Freezing precipitation (`WMO 56/57/66/67`) | `35` |

| Factor | Penalty |
| --- | --- |
| Peak mud index in window ($`M_{\max}`$) | `−round(max_mud × 0.62)` |
| Heavy-mud tier ($`P_{\text{tier}}`$, highest applicable only) | `−4` (`>= 45`), `−8` (`>= 60`), `−12` (`>= 75`) |
| Any hour frozen with mud `>= 35` ($`P_{\text{frozen}}`$) | `−18` |
| Total rain during ride ($`P_{\text{rain}}`$, $`R_{\text{ride}}`$ in mm) | `−min(30, round(rain_total × 12))` |
| Max wind speed `> 22 km/h` ($`P_{\text{wind}}`$, $`W_{\max}`$) | `−min(18, round((max_wind − 22) × 0.7))` |
| Any gust `>= 45 km/h` ($`P_{\text{gust}}`$) | `−10` |
| Minimum temperature `< 2 °C` ($`P_{\text{cold}}`$) | `−10` |
| Starts before sunrise or ends after sunset ($`P_{\text{dark}}`$) | `−10` |
| Temperature missing for any hour ($`P_{\text{miss}}`$) | `−25` |
| Precipitation missing for any hour ($`P_{\text{miss}}`$) | `−15` |
| Wind speed missing for any hour ($`P_{\text{miss}}`$) | `−10` |
| Wind gusts missing for any hour ($`P_{\text{miss}}`$) | `−5` |
| Relative humidity missing for any hour ($`P_{\text{miss}}`$) | `−5` |

Each missing-data category is deducted at most once per ride window (up to `−20` combined for wind speed, gusts and humidity). Raw values stay `null` in the payload (never coerced to `0`), while a measured `0` remains a valid observation.

The Offroad score has no model uncertainty penalty.

---

## 5. Onroad / Road Bike Score (`0–100`)

Road cycling is far more sensitive to **wet asphalt**, **black ice**, **fog** and **wind** than to forest mud.

### 5.1 Asphalt drying model

The drying model estimates how many millimetres of water ($d$, the *drying rate*) can evaporate from tarmac, and subtracts that from the rainfall over the past 3 hours ($`r_3`$) and 6 hours ($`r_6`$):

$$
d = (s_{\text{solar}} + s_{\text{wind}}) \cdot f_T \cdot f_H
$$

$$
r_{3,\text{eff}} = \max\left(0, r_3 - 0.5 d\right), \qquad r_{6,\text{eff}} = \max\left(0, r_6 - d\right)
$$

Where:
- **$d$**: total drying capacity (in mm over 6 h; half of it, $0.5 d$, applies to the 3 h window).
- $`r_3, r_6`$: rainfall over the last 3 and 6 hours (mm).
- $`r_{3,\text{eff}}, r_{6,\text{eff}}`$: *effective* (not yet evaporated) water remaining on the asphalt (floored at `0`).
- $`s_{\text{solar}}, s_{\text{wind}}`$: drying contributions from solar radiation and wind speed.
- $`f_T, f_H`$: scaling factors in $[0, 1]$ for temperature ($T$) and relative humidity ($H$) — in cold or saturated air ($\ge 95\%$ RH, $`f_H = 0`$), asphalt barely dries at all.

| Input (symbol) | Values |
| --- | --- |
| Solar ($`s_{\text{solar}}`$) | `0.9` (`>= 220 W/m²`), `0.45` (`>= 100 W/m²`), else `0` |
| Wind ($`s_{\text{wind}}`$) | `0.5` (`>= 18 km/h`), `0.25` (`>= 10 km/h`), else `0` |
| Temperature factor ($`f_T`$) | `0.25` (`< 5 °C`), `0.45` (`< 10 °C`), `0.75` (`< 16 °C`), else `1.0` |
| Humidity factor ($`f_H`$) | `0.0` (`>= 95 %`), `0.10` (`>= 90 %`), `0.40` (`>= 82 %`), `0.70` (`>= 72 %`), else `1.0` |

### 5.2 Road surface penalty per hour

The first matching row applies. `P` is precipitation in that hour, `T` temperature (°C), `H` relative humidity, `rN` rain over the last N hours in mm. Light drizzle is WMO `51`; heavy drizzle is `53`, `55`, `56` or `57`.

| Penalty | State | Triggers (any one) |
| --- | --- | --- |
| `−55` | Ice risk | `T <= 1` and (`P >= 0.05`, `eff_r3 >= 0.15`, `eff_r6 >= 0.3`, `H >= 90` or any drizzle) |
| `−40` | Soaked / puddles | `P >= 0.5`; `eff_r3 >= 1.5`; `eff_r6 >= 3.0` |
| `−32` | Wet road | `P >= 0.1`; `eff_r3 >= 0.3`; `eff_r6 >= 1.0`; heavy drizzle and `H >= 85`; `H >= 93`, `T < 10` and (`r6 >= 0.4` or `r12 >= 1.0`); `r24 >= 5`, `T < 10`, `H >= 78`; `r24 >= 3`, `T < 6`, `H >= 82` |
| `−14` | Damp / slow drying | `eff_r6 >= 0.35`; heavy drizzle; light drizzle and `H >= 88`; `r6 >= 0.4`, `H >= 82`, `T < 12`; `r12 >= 0.8`, `T < 10`, `H >= 85`; `H >= 93`, `solar < 100` and (`r6 >= 0.2`, `r12 >= 0.6` or `r24 >= 2.0`) |
| `−10` | Residual damp spots | `P >= 0.05`; `eff_r3 >= 0.1`; `eff_r6 >= 0.2`; light drizzle; `r12 >= 0.4`, `T < 12`, `H >= 78`; `r24 >= 0.8`, `T < 10`, `H >= 85`; `r24 >= 1.5`, `T < 8`, `H >= 65`; `r24 >= 2`, `T < 12`, `H >= 72`; `r24 >= 4`, `T < 10`; `H >= 95`, `solar < 80` and (`r24 >= 0.2`, `r12 >= 0.1`, or (`H >= 97` and `wind < 12`)) |

Fog is added to the hour's penalty: `−12` below `500 m` visibility, `−6` below `1000 m`. The window uses its **worst** hour.

### 5.3 Window penalties (starting from `100`)

$$
S_{\text{onroad}} = \mathrm{clamp}\left(\min\left(100 - P_{\text{road+fog}} - P_{\text{rain}} - P_{\text{unc}} - P_{\text{wind}} - P_{\text{gust}} - P_{\text{cold}} - P_{\text{air}} - P_{\text{dark}} - P_{\text{miss}},  C_{\text{caps}}\right),  0,  100\right)
$$

with:

$$
P_{\text{rain}} = \min\left(35,  \mathrm{round}(14 R_{\text{ride}})\right), \qquad P_{\text{wind}} = \begin{cases} \min\left(22,  \mathrm{round}(0.8 (W_{\max} - 14))\right) & W_{\max} > 14 \\ 0 & W_{\max} \le 14 \end{cases}
$$

| Factor | Penalty |
| --- | --- |
| Worst hourly road surface + fog ($`P_{\text{road+fog}}`$) | see 5.2 |
| Total rain during ride ($`P_{\text{rain}}`$, $`R_{\text{ride}}`$ in mm) | `−min(35, round(rain_total × 14))` |
| Model uncertainty ($`P_{\text{unc}}`$) | `0` to `−14` (see 2.3) |
| Max wind speed `> 14 km/h` ($`P_{\text{wind}}`$, $`W_{\max}`$) | `−min(22, round((max_wind − 14) × 0.8))` |
| Any gust `>= 45 km/h` ($`P_{\text{gust}}`$) | `−12` |
| Minimum temperature `< 2 °C` ($`P_{\text{cold}}`$) | `−10` |
| Clammy cold air: any hour with `H >= 93` and `T < 10` ($`P_{\text{air}}`$) | `−5` |
| Saturated air on damp/wet road (`H >= 93`, not clammy, $`P_{\text{air}}`$) | `−3` |
| Starts before sunrise or ends after sunset ($`P_{\text{dark}}`$) | `−10` |
| Temperature missing for any hour ($`P_{\text{miss}}`$) | `−25` |
| Precipitation missing for any hour ($`P_{\text{miss}}`$) | `−15` |
| Wind speed missing for any hour ($`P_{\text{miss}}`$) | `−10` |
| Wind gusts missing for any hour ($`P_{\text{miss}}`$) | `−5` |
| Relative humidity missing for any hour ($`P_{\text{miss}}`$) | `−5` |

Each missing-data category is deducted at most once per ride window (up to `−20` combined for wind speed, gusts and humidity), raw values stay `null` while measured `0` remains valid, and inside the asphalt drying / clammy-air calculations missing humidity defaults to a neutral `70%` (and missing wind to a conservative `0 km/h`).

### 5.4 Score caps ($`C_{\text{caps}}`$)

| Condition | Maximum score |
| --- | --- |
| Thunderstorm (`WMO >= 95`) | `25` |
| Freezing rain / freezing drizzle (`WMO 56/57/66/67`) | `35` |
| Total rain during ride `>= 0.2 mm` | `58` (*Fair* at best) |
| Wet road or worse (`roadPen >= 32`) | `68` (*Good* at best) |
| Damp road (`roadPen >= 10`) | `79` (*Good* at best) |
| Rain on the departure date `>= 1.0 mm` | `85` |
| Rain on the departure date `>= 0.5 mm` | `90` |

### 5.5 Score labels

| Score | Label |
| --- | --- |
| `90–100` | Excellent |
| `80–89` | Very good |
| `60–79` | Good |
| `40–59` | Fair |
| `20–39` | Poor |
| `0–19` | Very poor |

Score colours use their own thresholds: green `>= 75`, light green `>= 55`, yellow `>= 40`, red below.

---

## 6. Wind & Tailwind Departure Advisor

The advisor recommends heading out **into** the wind you expect on the way back, so you ride home with a tailwind.

- **Return moment**: `start + max(1, round(hours / 2))`.
- **Departure heading**: the wind's origin direction at the return moment; the return heading is that `+ 180°`.
- **Calm return**: if the return wind is `< 8 km/h` while departure wind is `>= 8 km/h`, the departure wind sets the heading.
- **No forecast for the return moment**: the departure wind sets the heading.
- **Light wind**: departure `< 8 km/h` and return `< 10 km/h` means any direction is fine.
- A shift of **`>= 35°`** shows an explicit note; a gust **`>= 45 km/h`** anywhere in the window shows a warning.

The engine also stores a per-hour wind advice for each slot (used as fallback by the 5-day forecast). Using the default 2-hour ride duration, its return moment is `start + max(1, round(2 / 2))` — **1 hour** ahead — and it uses the same **`>= 8 km/h`** departure threshold for the calm-return rule.

---

## 7. Choosing Ride Times

### 7.1 Ride planner and best time of day

Candidate windows must be consecutive hours on one date that:

- start no earlier than `07:00` and `sunrise − 30 min` (today: from the next full hour);
- start before `18:00` and before sunset;
- end no later than `sunset + 15 min`.

Candidates are ranked by **ranking score**: dry windows (`< 0.2 mm` and complete rain data) receive a **`+10` ranking bonus** on top of their ride score (favouring dry slots when scores are close, while allowing a much higher-scoring slot with more than a 10-point lead to win), followed by dry flag, ride score, least rain and earliest time. In *best* mode the score is the higher of Offroad and Onroad.

- The **planner** shows the top 3, at least 2 hours apart on the same day.
- **Best time of day** takes the longest dry window up to your chosen duration. If there is no dry window, it takes the best-ranked window of the longest duration that fits.

### 7.2 5-day forecast

In the engine (`daily_forecast`), each day evaluates candidate daylight hours starting at `07:00` or `sunrise − 30 min` (whichever is later), before `18:00`, and ending by `sunset + 15 min` on the same date (timezone- and DST-aware). It tries **2-hour** fits first, then **1-hour** fits; if no daylight window fits (e.g. late in the evening), the day is skipped rather than recommending a nighttime hour.

Each candidate uses the **exact same window score functions** as sections 4 and 5 (including darkness penalty, drizzle WMO codes in the road surface penalty, and the full multi-hour Onroad calculation), with a 2-hour window when the next slot is on the same date and 1 hour otherwise. The engine stores the hour with the highest `max(Offroad, Onroad)` plus the number of consecutive dry daylight hours (`< 0.05 mm`) from then until sunset (at most 12, stopping at data gaps or midnight).

In the PWA dashboard, whenever hourly slots are available for a day, the 5-day card overrides this 2-hour fallback with the **best time of day** logic from section 7.1 for the user's selected ride duration (along with the matching dynamic wind advice and dry-hour count). Only days without hourly slots fall back to the engine's `daily_forecast` summary.

---

## 8. GPX Route Analysis

### 8.1 Ride duration

The average speed recorded in the GPX is used if it is between `8` and `45 km/h`. Otherwise: gravel `21`, MTB `17`, road `25 km/h`. Scores use the duration rounded up to whole hours.

### 8.2 Headwind and tailwind

Each track segment is compared with the wind at the estimated passage hour, using the angle between riding direction and wind origin:

| Angle | Classification |
| --- | --- |
| `<= 60°` | Headwind |
| `60–120°` | Crosswind |
| `>= 120°` | Tailwind |

Results are grouped in stretches of 5, 10 or 20 km (routes shorter than four stretches are split in quarters). Once the mud profile has loaded, local wind and temperature along the route are used, and rain is the higher of the local and selected-location values.

### 8.3 Best departure times (top 3)

RideCheck scans up to 72 hours ahead, for departures between `07:00` and `17:00` that start no earlier than `sunrise − 30 min` and arrive by `sunset + 15 min`.

1. Start from the Offroad (gravel/MTB) or Onroad (road) window score.
2. If average wind $\bar{W} \ge 12\text{ km/h}$, apply the headwind/tailwind adjustment (a tailwind-heavy route gains points):

$$
\Delta S_{\text{wind}} = -\mathrm{round}\left(\frac{\text{head}\% - \text{tail}\%}{100} \cdot \min\left(12, 0.4 \bar{W}\right)\right)
$$

   Where $`\Delta S_{\text{wind}}`$ is the score adjustment (negative for net headwind, positive for net tailwind), **$\text{head}\%$** and **$\text{tail}\%$** are the headwind and tailwind shares along the route, and **$\bar{W}$** is the average wind speed (km/h).
3. Subtract `10` if you leave before sunrise or arrive after sunset. This comes **on top of** the darkness penalty already in the window score.

Ranking: dry windows (`complete rain data` and `< 0.2 mm`) receive a `+10` ranking bonus (matching the smart planner), then dry flag, route score, least rain, least headwind, and earliest time. The three picks are at least 2 hours apart where possible.

The headwind adjustment applies to these three suggestions only, not to the route's main score card.

### 8.4 Mud profile along the route

For gravel and MTB routes, RideCheck samples `round(distance_km / 15) + 1` points (minimum 3, maximum 6) in one batched Open-Meteo request, cached per route. Each point's Mud Index is computed at its estimated passage time with the full 7-day model of section 3.

The soil factor comes from the nearest Flemish Brabant municipality within 12 km; farther away it defaults to sandy loam (`1.00`). The muddiest section is highlighted when it scores `>= 55` or at least `12` points above the driest section.

On public hosts the profile uses plain Open-Meteo data, without model consensus, radar or KMI calibration. It does not change the route score.

### 8.5 Surface breakdown

RideCheck automatically shares up to 250 route points with Valhalla via `/api/surface` for surface analysis. Open-Meteo receives 3 to 6 route points for weather and mud forecasts. The browser computes the scores locally.

---

## 9. Ride Checks & Advice

These messages accompany a ride window and do not change the score.

| Check | Thresholds |
| --- | --- |
| Rain | Dry `< 0.2 mm`; warning `< 1.5 mm`; alert from `1.5 mm` |
| Light | Warning before sunrise, after sunset, or ending within 30 min of sunset |
| Wind chill | Only hours with `T <= 10` and wind `>= 12 km/h`, computed with wind `+ 20 km/h` riding speed. Warning `<= 4 °C`, alert `<= −3 °C` |
| Air quality | Warning from European AQI `60`, alert from `80` |
| Pollen | Warning at *high*, alert at *very high* |

When location and sun times allow, the app also estimates civil twilight (sun 6° below the horizon). In sufficiently bright weather, the dashboard can warn of low sun at 1–18° above the horizon and show its compass direction. The GPX warning also accounts for the distance ridden within 35° of the sun’s direction. These messages guide visibility and lighting choices. The scoring rules use departure before sunrise or arrival after sunset, as described in the window scores and GPX ranking above.

Clothing advice follows the lowest apparent temperature in bands `< 2`, `< 8`, `< 13`, `< 18` and `>= 18 °C`, plus rain and lights where needed. Equipment and tyre-pressure tips follow the mud score (`20`, `45`, `75`) and road wetness; food and drink follow ride duration and temperature.

### Air quality classes

| European AQI | Class |
| --- | --- |
| `< 20` | Good |
| `20–39` | Fair |
| `40–59` | Moderate |
| `60–79` | Poor |
| `>= 80` | Very poor |

### Pollen levels (grains/m³, lower bounds)

| Species | Low | Moderate | High | Very high |
| --- | --- | --- | --- | --- |
| Grass | `1` | `10` | `50` | `150` |
| Birch, alder | `1` | `20` | `80` | `200` |
| Mugwort, ragweed | `1` | `10` | `30` | `100` |

### Tyre pressure guide (`public/app.js`)

Clicking **🛞 Tyre pressure ↗** under **Gear** opens a modal with front/rear bar tables (`F … · R …`, localized as `V / A`, `AV / AR`, `V / H`, `D / T`) for rider weights `50 / 60 / 70 / 80 / 90 kg` across three bike categories. Base rear pressure uses total system weight (`W_total = W_rider + bike/gear`) and inverse power-law scaling with tyre width (approximating the 15% tyre-drop principle):

| Category | Widths | Bike + gear | Base rear formula (bar) | Front offset | Rounding / clamp |
| --- | --- | --- | --- | --- | --- |
| **Road bike (inner tube)** | `25 / 28 / 30 mm` | `+9 kg` | `(1.8 + 0.05 * W_total) * (28 / b)^1.65` | `rear - 0.30` | `0.1 bar` (`3.0–8.5` rear, min `2.8` front) |
| **Gravel 700c (tubeless)** | `40 / 45 / 50 mm` | `+10 kg` | `(0.85 + 0.022 * W_total) * (45 / b)^1.5` | `rear - 0.20` | `0.05 bar` (min `1.30` rear / `1.15` front) |
| **MTB 29" (tubeless)** | `2.25" / 2.35" / 2.40"` | `+12 kg` | `(0.55 + 0.014 * W_total) * (2.35 / b_inch)^1.4` | `rear - 0.15` | `0.05 bar` (min `1.00` rear / `0.90` front) |

#### Automatic slot-based adjustments

Each table automatically applies a pressure delta based on the selected ride slot's road surface (`asphalt.level`), ride rain (`rainTotal`), and mud index (`mudView.score`):

| Category | Condition | Applied delta |
| --- | --- | --- |
| **Road bike** | Icy road risk (`icy`) | `−0.5 bar` |
| **Road bike** | Wet / puddles or ride rain `>= 0.2 mm` | `−0.3 bar` |
| **Road bike** | Damp road (`damp`) | `−0.2 bar` |
| **Road bike** | Dry asphalt | `0.0 bar` |
| **Gravel 700c** | Mud index `>= 60` | `−0.25 bar` |
| **Gravel 700c** | Mud index `>= 40` | `−0.15 bar` |
| **Gravel 700c** | Mud index `< 20` and dry asphalt | `+0.15 bar` |
| **MTB 29"** | Mud index `>= 60` | `−0.15 bar` |
| **MTB 29"** | Mud index `>= 40` | `−0.10 bar` |
| **MTB 29"** | Mud index `< 20` | `+0.10 bar` |

Manual correction hints are shown beneath each table (road tubeless `−0.3 to −0.5 bar`, rough tarmac/cobbles `−0.3 to −0.5 bar`, hookless rim `5.0 bar` max; gravel inner tubes `+0.3 bar`, tarmac/hardpack `+0.2 to +0.3 bar`, bikepacking luggage weight; MTB inner tubes `+0.2 to +0.3 bar`, firm tracks/tarmac `+0.15 to +0.2 bar`, trail casing/insert `−0.1 bar` or light XC/rocks `+0.1 bar`).

---

## 10. Score Range, Caps & Non-Uniqueness

### 10.1 Are there any "gaps" between 0 and 100?

**No.** Mathematically, **every integer from `0` to `100` is reachable** for both Offroad (`computeOffroadScore`) and Onroad (`computeOnroadScore`) across all possible input combinations (`0` unreachable values).

In practice, however, you will notice **jumps** caused by hard upper caps (`Math.min(score, ...)`) and discrete tier penalties:

- **Offroad**: `mud_score >= 10` caps at `89`; `>= 20` caps at `79`; `>= 40` or `precip >= 0.2 mm` caps at `59`. Additional step penalties apply at mud tiers `45` (`−4`), `60` (`−8`), `75` (`−12`) and frozen mud (`−18`).
- **Onroad**: `day_rain >= 0.5 mm` caps at `90`; `>= 1.0 mm` caps at `85`; damp/wet asphalt (`road_penalty >= 10`) caps at `79`; active rain (`precip >= 0.2 mm`) caps at `58`.
- **Severe weather safety caps (both modes, also after GPX wind adjustments)**: thunderstorm (`WMO >= 95` / `⛈️`) caps at **`25`**; freezing rain/drizzle (`WMO 56, 57, 66, 67`) caps at **`35`**.
- **Temporal rain alignment**: because Open-Meteo `precipitation` at hour `t` represents the preceding hour (`t − 1` to `t`), ride windows `[start, start + hours)` evaluate precipitation at `slots[start + 1 .. start + hours]` (matching Buienradar/minutely-15 end-of-hour alignment), while temperature, wind, and mud history use `start .. start + hours − 1`.

Because of these caps, a slightly damp road can never score `82` or `88` (everything is clamped to `79`), whereas dry conditions with varying wind can still produce those intermediate values.

### 10.2 Is each score a unique parameter combination?

**No.** Both scoring functions are **many-to-one**: thousands of distinct weather combinations map to the exact same integer score:

1. **Many-to-one compression**: `6` (Offroad) to `13` (Onroad) input parameters are compressed into a single `0–100` integer.
2. **Interchangeable penalties**: different weather factors can sum to the same total deduction. For example, **Onroad = `79`** can result from:
   - Dry road + strong wind (`40 km/h`, `round((40 − 14) × 0.8) = −21` pts) → **`79`**
   - Dry road + cold `1 °C` (`−10` pts) + wind `28 km/h` (`round((28 − 14) × 0.8) = −11` pts) → **`79`**
   - Slightly damp road (`road_penalty = 10`, otherwise ideal) → capped at **`79`**
3. **Clamping at the top and bottom**: caps act as **maximum scores** (lower scores remain possible). Any window with `>= 0.2 mm` total ride rain is capped at **`59`** (Offroad) or **`58`** (Onroad), a mud score `>= 40` caps only **Offroad** at **`59`** (mud does not affect Onroad), and any combination with `>= 100` total penalty points collapses onto **`0`**.

A score is therefore a **summary rideability index**, not a unique weather fingerprint — which is why the UI always displays the underlying parameters (rain, mud, wind, warnings) alongside it.

---

## 11. Glossary of Abbreviations

| Abbreviation | Meaning |
| --- | --- |
| **API** | Application Programming Interface — programmatic endpoint used to fetch weather data |
| **AROME** | Application of Research to Operations at Mesoscale — high-resolution [Météo-France](https://meteofrance.com/) weather model |
| **AWC** | [Aviation Weather Center](https://aviationweather.gov/) — NOAA's aviation meteorology service |
| **AWS** | Automatic Weather Station — automated ground observation station (e.g. [KMI/RMI Open Data](https://opendata.meteo.be/)) |
| **Bft** | [Beaufort](https://en.wikipedia.org/wiki/Beaufort_scale) — wind force scale (`0–12`) |
| **DWD** | [Deutscher Wetterdienst](https://www.dwd.de/) — German Meteorological Service (operator of ICON) |
| **EAQI / AQI** | [European Air Quality Index](https://airindex.eea.europa.eu/) (EEA) |
| **ECMWF** | [European Centre for Medium-Range Weather Forecasts](https://www.ecmwf.int/) (IFS model) |
| **ET₀** | Reference evapotranspiration ([FAO standard](https://www.fao.org/4/x0490e/x0490e00.htm), in mm) — measure of soil drying/evaporation |
| **GEM** | Global Environmental Multiscale — [Environment Canada](https://weather.gc.ca/) weather model |
| **GFS / HRRR** | [Global Forecast System](https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast) / High-Resolution Rapid Refresh — NOAA US weather models |
| **GPX** | [GPS Exchange Format](https://www.topografix.com/gpx.asp) — standard file format for cycling routes |
| **ICAO** | [International Civil Aviation Organization](https://www.icao.int/) — 4-letter airport identifier (e.g. `EBBR` for Brussels Airport) |
| **ICON** | [Icosahedral Nonhydrostatic](https://www.dwd.de/EN/ourservices/nwp_forecast_data/nwp_forecast_data.html) — DWD weather model (`ICON-EU` and `ICON Global`) |
| **KMI / RMI** | [Koninklijk Meteorologisch Instituut / Royal Meteorological Institute of Belgium](https://www.meteo.be/) ([opendata.meteo.be](https://opendata.meteo.be/)) |
| **KNMI** | [Royal Netherlands Meteorological Institute](https://www.knmi.nl/) (operator of HARMONIE) |
| **METAR** | [Meteorological Aerodrome Report](https://aviationweather.gov/data/metar/) — standardized half-hourly airport weather observation |
| **MTB** | Mountain bike |
| **NOAA** | [National Oceanic and Atmospheric Administration](https://www.noaa.gov/) |
| **NWP** | Numerical Weather Prediction — grid-based computer weather forecast model |
| **OSM** | [OpenStreetMap](https://www.openstreetmap.org/) — open map database used for tiles, road surfaces, and POIs |
| **PM₂.₅ / PM₁₀** | Particulate Matter — airborne fine dust smaller than `2.5 µm` / `10 µm` |
| **POI** | Point of Interest — useful stop along a route (café, bakery, drinking water) |
| **PWA** | Progressive Web App — installable web application with offline support |
| **RH / RV** | Relative Humidity / *Relatieve luchtvochtigheid* (in `%`) |
| **UI** | User Interface |
| **UTC** | Coordinated Universal Time |
| **UV** | Ultraviolet — solar UV index |
| **WMO** | [World Meteorological Organization](https://wmo.int/) — international standard for weather codes (`0–99`) |

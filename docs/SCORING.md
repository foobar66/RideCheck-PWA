# Scoring & Weather Methodology

RideCheck computes all scores transparently in [`public/engine.js`](../public/engine.js). Rather than showing raw weather numbers alone, it models **trail mud**, **asphalt drying**, **multi-model uncertainty**, and **tailwind return routing** across your chosen ride duration (`1h` to `8h`).

---

## 1. Multi-Model Precipitation Consensus & Radar

To avoid false alarms or missed showers from a single weather model, RideCheck blends four models per region:

- **Europe**: `knmi_seamless` (KNMI HARMONIE), `meteofrance_seamless` (AROME), `icon_eu` (DWD ICON-EU), `ecmwf_ifs025` (ECMWF IFS)
- **Outside Europe (US, Canada & worldwide)**: `gfs_seamless` (NOAA GFS / HRRR), `icon_global` (DWD ICON Global), `ecmwf_ifs025` (ECMWF IFS), `gem_seamless` (Environment Canada GEM)

How the hourly precipitation is combined:
1. **Median**: For every future hour, RideCheck takes the **median** precipitation across the available models (filtering out single-model outliers). When precipitation is very light (`< 0.15 mm`) but at least 2 models explicitly report drizzle (WMO `51–57`), the drizzle weather code is preserved so persistent mist/drizzle is not hidden.
2. **Live Radar Override (next 2–3h)**: When real-time radar detects active rain (`>= 0.05 mm` and higher than the model median), the radar value takes priority (`max(median, radar)`). In Belgium & the Netherlands this uses Buienradar's 5-minute radar (with automatic fallback to Open-Meteo `minutely_15`); worldwide it uses Open-Meteo `minutely_15`.
3. **Model Uncertainty Penalty (`0–8 pts`)**: Used by the Onroad score when the median looks dry but individual models disagree across `[start - 1h, end)`:
   - `1` model predicts `>= 0.2 mm` → raw penalty **5 pts**
   - `>= 2` models predict `>= 0.2 mm` → raw penalty **8 pts**
   - Reduced by `round(rain_total * 14)` so already-counted rain is not penalized twice.
4. **KMI / RMI Ground-Station Calibration (Belgium)**: For locations in Belgium within **35 km** of one of the 14 official KMI/RMI Automatic Weather Stations (`opendata.meteo.be`, `aws:aws_1hour`, CC BY 4.0), RideCheck fetches the past 48 hours of real rain-gauge and humidity measurements (cached for 10 minutes per station at the Cloudflare Edge via `/api/kmi-obs`). Past & current hourly precipitation (`time <= now`) and current relative humidity are conservatively max-blended (`max(model, kmi)`) so light drizzle or local showers underestimated by NWP models are accurately reflected in the current road wetness and Mud Index. The active station and its measurements are shown in the **Models & radar** modal.

---

## 2. Physical Mud Index (`0–100`)

The mud index estimates how wet or muddy unpaved trails and gravel roads will be at each hour using four physical components (multiplied by a soil factor, default `1.00` for sandy loam):

| Component | Weight | Formula / Physical Basis |
| --- | --- | --- |
| **1. Weighted 7-Day Effective Rain** | `0–48 pts` | Non-overlapping past rain windows (`0–12h × 1.0`, `12–24h × 0.85`, `24–48h × 0.60`, `48–72h × 0.35`, plus `72–120h × 0.28 × coldFactor` and `120–168h × 0.16 × coldFactor`, where `coldFactor` scales from `1.0` in cold/low-ET₀ winter weather down to `0.25` in warm/sunny weather) minus `75%` of 48h FAO evapotranspiration (`ET₀`). Reaches `48 pts` at `15 mm` effective rain. |
| **2. Multi-Layer Soil Moisture (`0–9 cm`)** | `0–30 pts` | Weighted blend of `0–1 cm` (`45%`), `1–3 cm` (`35%`), and `3–9 cm` (`20%`) linearly normalized from `0.18 m³/m³` (dry) to `0.46 m³/m³` (saturated), capturing subsurface wetness on slow-draining loam even when the top 1 cm crusts over. |
| **3. Sustained Drizzle / Wet Hours** | `0–12 pts` | `0.85 pts` per hour with `>= 0.1 mm` rain over the last 36 hours (capped at `12 pts`). |
| **4. Fresh Rain Boost** | `0–8 pts` | `2.5 pts` per mm fallen in the last 6 hours (capped at `8 pts`). |

### Winter & Freeze-Thaw Modifiers
- **Frozen / Ice Risk**: Triggered when temperature `<= 0.5°C` and mud score `>= 35`.
- **Thaw Mud (`+15 pts`)**: Triggered when the minimum temperature in the last 12 hours was `<= 0°C`, current temperature is `>= 1.5°C`, and surface soil moisture is `>= 0.30` (sticky freeze-thaw top layer).

### Mud Levels
| Score | Label |
| --- | --- |
| `0–19` | Dry & fast |
| `20–39` | Slightly damp |
| `40–59` | Wet / puddles |
| `60–79` | Muddy |
| `80–100` | Soaked / heavy mud |

---

## 3. Offroad / Gravel Score (`0–100`)

Calculated over the full ride window (`[start, start + hours)`), starting from **`100`** and subtracting:

| Factor | Penalty |
| --- | --- |
| Peak mud index in window (`max_mud`) | `-round(max_mud * 0.62)` |
| Heavy-mud tier extra penalty | `-4` (`>= 45`), `-8` (`>= 60`), `-12` (`>= 75`) |
| Frozen wet ground (`frozen` & `max_mud >= 35`) | `-18` |
| Total rain during ride (`rain_total` in mm) | `-min(30, round(rain_total * 12))` |
| Max wind speed `> 22 km/h` | `-min(18, round((max_wind - 22) * 0.7))` |
| Strong wind gusts (`>= 45 km/h`) | `-10` |
| Cold (`min_temp < 2°C`) | `-10` |
| Darkness (starts before sunrise or ends after sunset) | `-10` |

Final score is clamped to `0–100`.

---

## 4. Onroad / Road Bike Score (`0–100`)

Road cycling is far more sensitive to **wet asphalt**, **black ice**, **fog**, and **wind** than to forest mud.

### Asphalt Drying Model
For each hour, RideCheck estimates an asphalt drying rate (`dry_rate`):
- **Solar contribution**: `+0.9` (`>= 220 W/m²`), `+0.45` (`>= 100 W/m²`), else `0`
- **Wind contribution**: `+0.5` (`>= 18 km/h`), `+0.25` (`>= 10 km/h`), else `0`
- Multiplied by a **temperature factor** (`0.25` below `5°C`, `0.45` below `10°C`, `0.75` below `16°C`, `1.0` at `>= 16°C`) and a **humidity factor** (`0.15` at `>= 90%`, `0.40` at `>= 82%`, `0.70` at `>= 72%`, `1.0` below `72%`).

This drying rate reduces recent 3h and 6h rainfall (`eff_r3`, `eff_r6`) to estimate whether asphalt has dried or remains wet/damp. Explicit drizzle weather codes (WMO `51` light drizzle, `53/55` moderate/dense drizzle, `56/57` freezing drizzle) also trigger damp/wet/icy asphalt penalties even when measured rainfall is near `0.0 mm`.

### Penalties (starting from `100`)
| Factor | Penalty |
| --- | --- |
| Worst hourly road surface state in window | `-55` (ice risk: `<= 1°C` & wet/humid), `-40` (heavy rain / soaked road / puddles), `-28` (active rain / wet road), `-14` (damp / slow drying), `-10` (residual damp spots) |
| Fog visibility | `-12` (`< 500 m`) or `-6` (`< 1000 m`) |
| Total rain during ride (`rain_total` in mm) | `-min(35, round(rain_total * 14))` |
| Multi-model uncertainty penalty | `-0` to `-8` |
| Max wind speed `> 18 km/h` | `-min(22, round((max_wind - 18) * 0.9))` |
| Strong wind gusts (`>= 45 km/h`) | `-12` |
| Cold (`min_temp < 2°C`) | `-10` |
| Darkness (starts before sunrise or ends after sunset) | `-10` |

**Rain & wet-day caps**: Active rain during the ride window (`>= 0.2 mm`) caps the onroad score at **`58`** (*Fair* at best). On days with significant total rainfall, the onroad score is also capped at **`85`** (if daily rain `>= 1.0 mm`) or **`90`** (if `>= 0.5 mm`). Final score is clamped to `0–100`.

---

## 5. Wind & Tailwind Departure Advisor

- RideCheck looks ahead to the wind direction at the **return leg** (`start + ride_hours`) and recommends departing **into that wind** (`depart_deg`), so you ride home with a **tailwind** (`depart_deg + 180°`).
- If the return leg is predicted to be calm (`< 8 km/h`) while departure is breezy (`>= 10 km/h`), it aligns with the departure wind instead.
- If the wind direction rotates by **`>= 35°`** during the ride, an explicit wind-shift note is displayed; gusts **`>= 45 km/h`** trigger a gust warning.

---

## 6. GPX Route Best Departure Times (Top 3)

When a `.gpx` file is loaded, RideCheck scans all daylight-compatible departure hours over the next 72 hours for your estimated ride duration (`distance / bike_speed`):
- Starts from the Offroad (Gravel/MTB) or Onroad (Road) ride score over the estimated duration.
- Computes the exact **headwind vs. tailwind balance** along your GPX track segments (`computeGpxWindBreakdown`) and adjusts the route score when average wind is `>= 12 km/h`.
- Applies a `-10` dusk penalty if the ride starts slightly before sunrise or ends slightly after sunset (up to 30 min buffer).
- Selects the **Top 3** highest-scoring windows spaced at least 2 hours apart so you get distinct departure options.

---

## 7. Route-Dependent GPX Mud Profile

For Gravel and MTB GPX routes, RideCheck samples **3 to 6 anchor points** evenly along your track (`1` single Open-Meteo batch request, cached per route) and computes the physical **Mud Index (`0–100`)** at the estimated passage time of each segment using that segment's own 72h rainfall, ET₀ evaporation, surface soil moisture (`0–1 cm`), and local soil factor — highlighting the muddiest section along the route.

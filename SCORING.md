# RideCheck Scoring — Werking, Bereik & Eigenschappen

De ritscores in [engine.js](public/engine.js) (`computeOffroadScore` en `computeOnroadScore`) drukken de fietsbaarheid van elk uur (en elk ritvenster van 1–8 uur) uit als een geheel getal van **`0` t.e.m. `100`**.

---

## 1. Zijn er "gaten" tussen 0 en 100?

**Nee.** Wiskundig gezien is **elk geheel getal van `0` t.e.m. `100` bereikbaar** voor zowel Offroad als Onroad (gecontroleerd over alle mogelijke combinaties van invoerparameters: `0` ontbrekende scores).

In de praktijk kun je wél **sprongen** merken door de harde bovengrenzen (`Math.min(score, ...)`) en drempelstappen:

### Offroad (`computeOffroadScore`)
- `mudScore >= 10` → score maximaal **`89`**
- `mudScore >= 20` → score maximaal **`79`**
- `mudScore >= 40` of `precipH >= 0.2 mm/u` → score maximaal **`59`**
- Extra drempelstappen bij zware modder (`mudScore` `45`: `-4`, `60`: `-8`, `75`: `-12`) en opgevroren modder (`-18`).

### Onroad (`computeOnroadScore`)
- `dayRainMm >= 0.5 mm` → score maximaal **`90`**
- `dayRainMm >= 1.0 mm` → score maximaal **`85`**
- Nat/vochtig asfalt (`roadPenalty >= 10`) → score maximaal **`79`**
- Actieve neerslag (`precipH >= 0.2 mm/u`) → score maximaal **`58`**

Door die bovengrenzen zie je bijvoorbeeld bij een vochtig wegdek geen `82` of `88` (alles wordt afgekapt op `79`), maar bij droog weer met variërende wind kunnen ook die tussenliggende waarden gewoon voorkomen.

---

## 2. Is elke score een unieke combinatie van parameters?

**Nee.** De scorefuncties zijn **veel-op-één (many-to-one)**: duizenden verschillende combinaties van weerparameters leveren exact dezelfde score op.

Dat heeft drie oorzaken:
1. **Veel-op-één compressie:** `6` (Offroad) tot `13` (Onroad) verschillende invoerparameters worden samengevat in één enkel geheel getal (`0..100`).
2. **Uitwisselbare strafpunten:** verschillende weersomstandigheden kunnen optellen tot exact dezelfde aftrek.  
   *Voorbeeld Onroad = `79`:*
   - Droog wegdek + stevige wind (`~41 km/u`, `-21` pt) → **`79`**
   - Droog wegdek + koude `< 2 °C` (`-10` pt) + matige wind (`~30 km/u`, `-11` pt) → **`79`**
   - Licht vochtig asfalt (`roadPenalty = 10`) → afgekapt op **`79`**
3. **Afkappen onder- en bovenaan (`Math.min` / `Math.max`):**
   - Zodra er `>= 0.2 mm/u` regen valt of `mudScore >= 40` is, wordt elke hogere score samengedrukt op **`59`** (Offroad) of **`58`** (Onroad).
   - Alle situaties met `>= 100` totale strafpunten vallen samen op **`0`**.

De score is dus een **samenvattende fietsbaarheidsindex**, geen unieke vingerafdruk van het weer — daarom toont de PWA er ook altijd de onderliggende parameters (regen, modder, wind, waarschuwingen) naast.

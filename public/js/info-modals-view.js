// Informatiemodals (neerslagmodellen, score-uitleg, Beaufort-schaal en bandendruk) zonder DOM-toegang.
// Geen afhankelijkheden van DOM, statusbeheer of berekeningen: de app levert data en tekst-/kleurhelpers.

function renderRainModelsModalHtml({ loc, rows, cols, hours, hasPerModel }, { tr, isEn, escapeHtml }) {
  const fmtCell = (val) => {
    if (val === undefined || val === null) return `<td class="rain-cell-zero">—</td>`;
    const num = Number(val);
    const cls = num >= 2 ? "rain-cell-high" : num >= 0.8 ? "rain-cell-med" : num > 0 ? "rain-cell-low" : "rain-cell-zero";
    const txt = num > 0 ? num.toFixed(num < 0.1 ? 2 : 1) : "0.0";
    return `<td class="${cls}">${txt}</td>`;
  };

  const title = `📊 ${tr("Neerslagmodellen & radar", "Rain models & radar")} · ${loc.name}`;
  const hasCoords = typeof loc.lat === "number" && Number.isFinite(loc.lat) && typeof loc.lon === "number" && Number.isFinite(loc.lon);
  const radarLinksHtml = `
             <div class="modal-radar-links">
               <span class="modal-radar-label">${tr("Externe neerslagradars:", "External rain radars:")}</span>
               ${(hasCoords && loc.lat >= 49.45 && loc.lat <= 51.55 && loc.lon >= 2.50 && loc.lon <= 6.45) ? `<a href="https://www.meteo.be/nl/weer/waarnemingen/neerslagradar" target="_blank" rel="noopener noreferrer" class="action-chip-btn" style="color:var(--accent);">📡 KMI ↗</a>` : ""}
               ${(hasCoords && loc.lat >= 49.4 && loc.lat <= 53.6 && loc.lon >= 2.5 && loc.lon <= 7.3) ? (() => {
                 const isBe = loc.lat <= 51.55 && loc.lon <= 6.45;
                 const nearGrim = Math.abs(loc.lat - 50.934) < 0.04 && Math.abs(loc.lon - 4.372) < 0.06;
                 const brUrl = nearGrim ? "https://www.buienradar.be/weer/Grimbergen/BE/2797114" : (isBe ? "https://www.buienradar.be/" : "https://www.buienradar.nl/");
                 return `<a href="${brUrl}" target="_blank" rel="noopener noreferrer" class="action-chip-btn" style="color:#60a5fa;">🌤️ Buienradar ↗</a><a href="https://www.buienradar.nl/neerslag/motregenradar" target="_blank" rel="noopener noreferrer" class="action-chip-btn" style="color:#a78bfa;">🌦️ ${tr("Motregen", "Drizzle")} ↗</a>`;
               })() : ""}
               <a href="https://www.rainviewer.com/map.html${hasCoords ? `?loc=${encodeURIComponent(String(loc.lat))},${encodeURIComponent(String(loc.lon))},10&oC=1&oF=1&c=3&o=83&layer=radar` : ""}" target="_blank" rel="noopener noreferrer" class="action-chip-btn" style="color:#38bdf8;">🌧️ Radar ↗</a>
             </div>
               `;
  if (!hasPerModel) {
    return {
      title,
      bodyHtml: `<p class="modal-note">${tr("Geen per-model regenwaarden beschikbaar in de huidige dataset. Vernieuw na de volgende backend-update.", "No per-model rain data available in the current dataset yet. Refresh after the next backend update.")}</p>${radarLinksHtml}`
    };
  }
  const bodyHtml = `
               <div class="models-table-wrap">
                 <table class="models-table">
                   <thead>
                     <tr>
                       <th>${tr("Uur", "Hour")}</th>
                       ${cols.map(c => `<th>${escapeHtml(c.label)}</th>`).join("")}
                  <th style="border-left:1px solid #3a3a3a;color:var(--text-primary);">${tr("Consensus", "Consensus")}</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map((s, idx) => {
                  const pm = s.precip_models || {};
                  const inRide = idx >= 1 && idx <= hours;
                  const hm = s.time.slice(11, 16);
                  const hasCons = typeof s.precip_mm === "number" && Number.isFinite(s.precip_mm);
                  const cons = hasCons ? s.precip_mm : 0;
                  const consCls = !hasCons ? "rain-cell-zero" : cons >= 2 ? "rain-cell-high" : cons >= 0.8 ? "rain-cell-med" : cons > 0 ? "rain-cell-low" : "rain-cell-zero";
                  const consTxt = hasCons ? cons.toFixed(cons > 0 && cons < 0.1 ? 2 : 1) : "—";
                  return `
             <tr class="${inRide ? "in-ride-row" : ""}">
             <td>${hm}${inRide ? " 🚴" : ""}</td>
             ${cols.map(c => fmtCell(pm[c.key])).join("")}
             <td class="consensus-col ${consCls}">${consTxt}</td>
             </tr>
             `;
                }).join("")}
              </tbody>
            </table>
          </div>
          <p class="modal-note">
            ${tr(
              "Waarden in mm/u. Consensus = mediaan van de beschikbare modellen (filtert uitschieters weg). Bij actieve neerslag krijgt de live 2u-radar voorrang. Groene rijen vallen binnen je geselecteerde ritduur.",
              "Values in mm/h. Consensus = median of available models (filters single-model outliers). During active rain, the live 2h radar takes precedence. Highlighted rows fall within your selected ride duration."
            )}
          </p>
          ${(() => {
            const kmi = loc.kmi_obs;
            if (!kmi || !kmi.station) return "";
            const hU = isEn() ? "h" : "u";
            const parts = [];
            if (typeof kmi.precip_1h_mm === "number") parts.push(`${kmi.precip_1h_mm.toFixed(1)} ${tr("mm/u", "mm/h")}`);
            if (typeof kmi.precip_24h_mm === "number") parts.push(`${kmi.precip_24h_mm.toFixed(1)} mm/24${hU}`);
            if (typeof kmi.humidity_pct === "number") parts.push(`${kmi.humidity_pct}% ${tr("luchtvochtigheid", "humidity")}`);
            if (typeof kmi.soil_temp_5cm_c === "number") parts.push(`${tr("bodem 5cm", "soil 5cm")} ${kmi.soil_temp_5cm_c.toFixed(1)}°C`);
            return `<p class="modal-note" style="margin-top:0.55rem;padding-top:0.55rem;border-top:1px solid rgba(255,255,255,0.08);">📡 <strong>${tr("KMI-grondmeting", "RMI ground observation")} (${escapeHtml(kmi.station)}${typeof kmi.distance_km === "number" ? `, ${kmi.distance_km} km` : ""}):</strong> ${parts.join(" · ")}. ${tr("Echte KMI-regenmetingen (48u) sturen de modderindex en wegdekstatus bij.", "Real KMI/RMI rain gauge measurements (48h) refine mud & road wetness.")}</p>`;
          })()}
          ${radarLinksHtml}
            `;
  return { title, bodyHtml };
}

function renderScoreInfoSummaryModalHtml({ mode, hm, durLbl, offScore, onScore, activeScore, rows, worstMudSlot }, { tr, trSoil, scoreColor, scoreLabel, escapeHtml }) {
  const isOff = mode === "offroad";
  const baseTitle = isOff
    ? `🌲 ${tr("Offroad-scoring & kwalificatie", "Offroad scoring & rating")}`
    : `🛣️ ${tr("Onroad-scoring & kwalificatie", "Onroad scoring & rating")}`;
  const title = `${baseTitle} · ${hm} (${durLbl})`;

  const scaleRows = isOff ? [
    ["90–100", tr("Uitstekend", "Excellent"), scoreColor(95), tr("Ondergrond al een periode 100% droog; rustig en ideaal offroad-weer.", "Trails 100% dry for an extended period; calm and ideal offroad weather.")],
    ["80–89", tr("Zeer goed", "Very good"), scoreColor(85), tr("Heel mooi weer, volledig droge ondergrond, met hoogstens een kleine kanttekening.", "Great weather, completely dry trails, with at most a minor caveat.")],
    ["60–79", tr("Goed", "Good"), scoreColor(70), tr("Droog weer, ondergrond bijna opgedroogd, hier en daar een plas waar je makkelijk omheen kan.", "Dry weather, trails nearly dried out, an occasional puddle easy to ride around.")],
    ["40–59", tr("Matig", "Fair"), scoreColor(50), tr("Actieve regen, modder/plassen of stevige wind; regenjas/spatbord aanbevolen.", "Active rain, mud/puddles or strong wind; shell/mudguards recommended.")],
    ["20–39", tr("Slecht", "Poor"), scoreColor(30), tr("Zware modder, veel regen, harde windstoten of ijzelkans.", "Heavy mud, significant rain, strong gusts or ice risk.")],
    ["0–19", tr("Zeer slecht", "Very poor"), scoreColor(10), tr("Afgeraden om te fietsen.", "Not recommended for riding.")],
  ] : [
    ["90–100", tr("Uitstekend", "Excellent"), scoreColor(95), tr("Droog, rustig en ideaal fietsweer.", "Dry, calm and ideal cycling conditions.")],
    ["80–89", tr("Zeer goed", "Very good"), scoreColor(85), tr("Heel mooi weer met hoogstens een kleine kanttekening.", "Great conditions with at most a minor caveat.")],
    ["60–79", tr("Goed", "Good"), scoreColor(70), tr("Goed fietsbaar; let op nat/vochtig wegdek of wind.", "Good to ride; mind damp/wet roads or wind.")],
    ["40–59", tr("Matig", "Fair"), scoreColor(50), tr("Actieve regen, nat wegdek of stevige wind; regenjas/spatbord aanbevolen.", "Active rain, wet roads or strong wind; shell/mudguards recommended.")],
    ["20–39", tr("Slecht", "Poor"), scoreColor(30), tr("Veel regen, harde windstoten of ijzelkans.", "Significant rain, strong gusts or ice risk.")],
    ["0–19", tr("Zeer slecht", "Very poor"), scoreColor(10), tr("Afgeraden om te fietsen.", "Not recommended for riding.")],
  ];

  const howText = isOff
    ? tr(
      "De Offroad-score vertrekt op 100 en weegt vooral de fysieke modder-index (7-daagse gewogen regen minus 48u verdamping ET₀, bodemvocht 0–7 cm, grondsoort en vorst/opdooi), aangevuld met voorspelde regen tijdens de rit, wind, koude en daglicht. In België sturen echte KMI-grondmetingen van de voorbije 24–48u de modder-index bij (terugblik, terwijl de ritregen uit de weermodellen komt).",
      "The Offroad score starts at 100 and is driven primarily by the physical Mud Index (7-day weighted rain minus 48h evapotranspiration ET₀, 0–7 cm soil moisture, soil type and frost/thaw), plus forecast ride rain, wind, cold and daylight. In Belgium, real KMI/RMI rain gauge observations from the past 24–48h refine the Mud Index (measured history, while ride rain comes from the forecast models)."
    )
    : tr(
      "De Onroad-score vertrekt op 100 en beoordeelt eerst het slechtste wegdek tijdens je rit (Droog 0, Licht vochtig −10/−14, Nat −32, Nat/plassen −40, IJzel −55; mist −6/−12) op basis van recente regen, zon, wind, temperatuur en luchtvochtigheid. Bij ≥0.2 mm actieve regen tijdens de rit wordt de score begrensd op max 58 (Matig). In België en de Benelux verfijnen echte KMI-grondmetingen (laatste uur, 24u-totaal en actuele luchtvochtigheid) én luchthaven-METAR weerswaarnemingen (bv. fijne motregen die regenmeters en radar missen) de huidige wegdekstatus, terwijl de voorspelde regen tijdens je rit uit de weermodellen en 2u-radar komt.",
      "The Onroad score starts at 100 and first evaluates the worst road surface during your ride (Dry 0, Damp −10/−14, Wet −32, Puddles −40, Icy −55; fog −6/−12) from recent rain, sun, wind, temperature and humidity. Active rain ≥0.2 mm during the ride caps the score at 58 (Fair). In Belgium and the Benelux, real KMI/RMI ground observations (past hour, 24h total and current humidity) and airport METAR present-weather reports (e.g. fine drizzle missed by rain gauges and radar) refine current road wetness, while forecast rain during your ride comes from the weather models and 2h radar."
    );

  const mudBd = worstMudSlot?.mud?.breakdown || null;
  const mudBdHtml = (isOff && mudBd && worstMudSlot?.mud) ? (() => {
    const m = worstMudSlot.mud;
    const smPct = Math.round((m.soil_moisture ?? 0.25) * 100);
    const r48 = Number(m.rain_48h_mm || 0).toFixed(1);
    const r7d = Number(m.rain_7d_mm ?? m.rain_72h_mm ?? 0).toFixed(1);
    const et48 = Number(m.et0_48h_mm || 0).toFixed(1);
    const soilLbl = trSoil(m.soil_type || "zandleem");
    const subSum = (Number(mudBd.rain_pts || 0) + Number(mudBd.soil_pts || 0) + Number(mudBd.drizzle_pts || 0) + Number(mudBd.fresh_pts || 0) + Number(mudBd.winter_pts || 0)).toFixed(1);
    const bdRows = [
      [tr("Gewogen regen (7d) − 0.75×ET₀", "Weighted rain (7d) − 0.75×ET₀"), `+${mudBd.rain_pts} / 48`, `${r48} mm/48u · ${r7d} mm/7d · ${et48} mm ${tr("verdamping/48u", "evap/48h")}`],
      [tr("Bodemvocht 0–9 cm", "Soil moisture 0–9 cm"), `+${mudBd.soil_pts} / 30`, `${smPct}% (${tr("schaal 18–40%", "scale 18–40%")})`],
      [tr("Natte uren / miezer (36u)", "Wet hours / drizzle (36h)"), `+${mudBd.drizzle_pts} / 12`, `${mudBd.wet_hours_36h ?? 0} × 0.85`],
      [tr("Verse regen (6u)", "Fresh rain (6h)"), `+${mudBd.fresh_pts} / 8`, `${Number(m.rain_6h_mm || 0).toFixed(1)} mm × 2.5`],
    ];
    if (Number(mudBd.winter_pts || 0) > 0) {
      bdRows.push([tr("Winter-verzadigingsbonus", "Winter saturation boost"), `+${mudBd.winter_pts}`, tr("bodem ≥35%, verdamping <1.5 mm, regen 48u ≥2 mm", "soil ≥35%, evap <1.5 mm, rain 48h ≥2 mm")]);
    }
    if (Number(mudBd.thaw_pts || 0) > 0) {
      bdRows.push([tr("Opdooimodder na nachtvorst", "Thaw mud after overnight frost"), `+${mudBd.thaw_pts}`, tr("vorst ≤0°C → dooi ≥1.5°C op natte bodem", "frost ≤0°C → thaw ≥1.5°C on wet soil")]);
    }
    return `<details style="margin-bottom:0.8rem;border:1px solid var(--border);border-radius:10px;padding:0.45rem 0.65rem;background:rgba(148,163,184,0.06);">
               <summary style="cursor:pointer;font-size:0.8rem;font-weight:600;color:var(--text);">▸ ${tr(`Opbouw Modder-index (${m.score}/100) - hoger is slechter`, `Mud Index breakdown (${m.score}/100) - higher is worse`)}</summary>
               <div style="overflow-x:auto;margin-top:0.45rem;">
                 <table class="beaufort-table">
                   <tbody>
                     ${bdRows.map(([l, v, d]) => `<tr><td style="text-align:left;"><div>${escapeHtml(l)}</div><div style="font-size:0.72rem;color:var(--text-muted);">${escapeHtml(d)}</div></td><td style="text-align:right;font-weight:600;white-space:nowrap;vertical-align:top;">${escapeHtml(v)}</td></tr>`).join("")}
                     <tr>
                       <td style="text-align:left;font-weight:700;">${tr(`Totaal × grondfactor (${soilLbl})`, `Total × soil factor (${soilLbl})`)}</td>
                       <td style="text-align:right;font-weight:700;white-space:nowrap;">${subSum} × ${Number(mudBd.soil_factor ?? 1).toFixed(2)}${Number(mudBd.thaw_pts || 0) > 0 ? ` + ${mudBd.thaw_pts}` : ""} → ${m.score} / 100</td>
                     </tr>
                   </tbody>
                 </table>
               </div>
             </details>`;
  })() : "";

  const bodyHtml = `
             <div style="display:flex;gap:0.45rem;margin-bottom:0.7rem;">
               <button type="button" class="score-tab-btn" data-mode="offroad" style="flex:1;padding:0.42rem 0.6rem;border-radius:8px;border:1px solid ${isOff ? "var(--accent)" : "var(--border)"};background:${isOff ? "rgba(56,189,248,0.14)" : "transparent"};color:var(--text);font-weight:600;font-size:0.82rem;cursor:pointer;">🌲 Offroad (${offScore !== null ? `${offScore}/100` : "—"})</button>
               <button type="button" class="score-tab-btn" data-mode="onroad" style="flex:1;padding:0.42rem 0.6rem;border-radius:8px;border:1px solid ${!isOff ? "var(--accent)" : "var(--border)"};background:${!isOff ? "rgba(56,189,248,0.14)" : "transparent"};color:var(--text);font-weight:600;font-size:0.82rem;cursor:pointer;">🛣️ Onroad (${onScore !== null ? `${onScore}/100` : "—"})</button>
             </div>
             <div style="font-size:0.78rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);margin-bottom:0.35rem;">${tr("Berekening voor deze rit", "Breakdown for this ride")}</div>
             <div style="overflow-x:auto;margin-bottom:0.8rem;">
               <table class="beaufort-table">
                 <tbody>
                   ${rows.map(([lbl, val, detail]) => `<tr><td style="text-align:left;"><div>${escapeHtml(lbl)}</div>${detail ? `<div style="font-size:0.73rem;color:var(--text-muted);margin-top:0.08rem;">${escapeHtml(detail)}</div>` : ""}</td><td style="text-align:right;font-weight:600;white-space:nowrap;vertical-align:top;">${escapeHtml(val)}</td></tr>`).join("")}
                   <tr>
                     <td style="text-align:left;font-weight:700;">${tr("Eindscore", "Final score")}</td>
                     <td style="text-align:right;font-weight:700;white-space:nowrap;color:${scoreColor(activeScore)};">${activeScore !== null ? `${activeScore} / 100 · ` : ""}${escapeHtml(scoreLabel(activeScore))}</td>
                   </tr>
                 </tbody>
               </table>
             </div>
             ${mudBdHtml}
             <div style="font-size:0.78rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);margin-bottom:0.35rem;">${tr("Kwalificatieschaal", "Rating scale")}</div>
             <div style="overflow-x:auto;margin-bottom:0.75rem;">
               <table class="beaufort-table">
                 <thead>
                   <tr>
                     <th>${tr("Score", "Score")}</th>
                     <th>${tr("Kwalificatie", "Rating")}</th>
                     <th>${tr("Betekenis", "Meaning")}</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${scaleRows.map(([rng, lbl, col, desc]) => `<tr><td style="text-align:center;white-space:nowrap;font-weight:700;color:${col};">${rng}</td><td style="text-align:left;white-space:nowrap;font-weight:700;color:${col};">${escapeHtml(lbl)}</td><td style="text-align:left;color:var(--text-secondary);">${escapeHtml(desc)}</td></tr>`).join("")}
                 </tbody>
               </table>
             </div>
             <p class="modal-note" style="margin-top:0;">${escapeHtml(howText)}</p>
             <p class="modal-note" style="margin-top:0.5rem;">${escapeHtml(tr(
               "In de praktijk kom je op 0/100 uit bij extreme combinaties: bv. Offroad met zware modder + flinke regen + harde wind/stoten, of Onroad bij ijzel (−55) of nat/plassen (−40) + regen + harde wind/stoten + koude/donker.",
               "In practice, 0/100 is reached under extreme combinations: e.g. Offroad with heavy mud + significant rain + strong wind/gusts, or Onroad with ice (−55) or puddles (−40) + rain + strong wind/gusts + cold/darkness."
             ))}</p>
             <div style="display:flex;justify-content:flex-end;margin-top:0.75rem;padding-top:0.5rem;border-top:1px solid var(--border);">
               <button type="button" class="score-details-btn" style="padding:0.45rem 0.8rem;border-radius:8px;border:1px solid var(--accent);background:rgba(56,189,248,0.12);color:var(--text);font-weight:600;font-size:0.82rem;cursor:pointer;">🔍 ${tr("Details — volledige berekening ↗", "Details — full calculation ↗")}</button>
             </div>
                   `;
  return { title, bodyHtml };
}

function renderBeaufortModalHtml({ curIdx, scale, lang }, { tr, escapeHtml }) {
  const title = `💨 ${tr("Schaal van Beaufort", "Beaufort Wind Scale")}`;
  const rowsHtml = scale.map(r => {
    const isCur = r.bft === curIdx;
    return `
               <tr class="${isCur ? "in-ride-row" : ""}">
                 <td style="text-align:center;font-weight:700;white-space:nowrap;">${r.bft}${isCur ? " 🚴" : ""}</td>
                 <td style="text-align:left;font-weight:${isCur ? "700" : "500"};color:var(--text-primary);white-space:nowrap;">${escapeHtml(tr(r.fullNl, r.fullEn))}</td>
                 <td style="text-align:center;white-space:nowrap;">${escapeHtml(r.kmh)}</td>
                 <td style="text-align:left;color:var(--text-secondary);">${escapeHtml(tr(r.landNl, r.landEn))}</td>
               </tr>
             `;
  }).join("");
  const wikiUrls = {
    nl: "https://nl.wikipedia.org/wiki/Schaal_van_Beaufort",
    en: "https://en.wikipedia.org/wiki/Beaufort_scale",
    fr: "https://fr.wikipedia.org/wiki/%C3%89chelle_de_Beaufort",
    de: "https://de.wikipedia.org/wiki/Beaufortskala",
    es: "https://es.wikipedia.org/wiki/Escala_de_Beaufort"
  };
  const wikiUrl = wikiUrls[lang] || wikiUrls.en;
  const bodyHtml = `
             <div style="overflow-x:auto;">
               <table class="beaufort-table">
                 <thead>
                   <tr>
                     <th>Beaufort</th>
                     <th>${tr("Benaming (KMI/KNMI)", "Description")}</th>
                     <th>${tr("Snelheid (km/u)", "Speed (km/h)")}</th>
                     <th>${tr("Uitwerking op land", "Land conditions")}</th>
                   </tr>
                 </thead>
                 <tbody>${rowsHtml}</tbody>
               </table>
             </div>
             <p class="modal-note" style="margin-top:0.65rem;margin-bottom:0;text-align:right;font-size:0.82rem;">
               <a href="${wikiUrl}" target="_blank" rel="noopener noreferrer" style="color:var(--accent);text-decoration:none;">Wikipedia: ${escapeHtml(tr("Schaal van Beaufort", "Beaufort Wind Scale"))} ↗</a>
             </p>
           `;
  return { title, bodyHtml };
}

function renderTyrePressureModalHtml(
  { hm, hours, asphaltLabel, mudScore, roadDelta, roadReason, gravelDelta, gravelReason, mtbDelta, mtbReason, roadTableData, gravelTableData, mtbTableData },
  { tr, isEn, escapeHtml }
) {
  const hU = isEn() ? "h" : "u";
  const fmtBar = (val, step, decimals) => {
    const rounded = Math.round(val / step) * step;
    const s = rounded.toFixed(decimals);
    return isEn() ? s : s.replace(".", ",");
  };
  const fLbl = tr("V", "F");
  const rLbl = tr("A", "R");
  const buildRowsHtml = (tableData, step, decimals) => tableData.map(({ weight, cells }) => {
    const cellsHtml = cells.map(([front, rear]) =>
      `<td style="text-align:center;white-space:nowrap;"><span style="color:var(--text-muted);font-size:0.84rem;font-weight:600;">${escapeHtml(fLbl)}</span> ${fmtBar(front, step, decimals)} <span style="color:var(--text-muted);">·</span> <span style="color:var(--text-muted);font-size:0.84rem;font-weight:600;">${escapeHtml(rLbl)}</span> ${fmtBar(rear, step, decimals)}</td>`
    ).join("");
    return `<tr><td style="text-align:center;font-weight:700;white-space:nowrap;">${weight} kg</td>${cellsHtml}</tr>`;
  }).join("");

  const roadRows = buildRowsHtml(roadTableData, 0.1, 1);
  const gravelRows = buildRowsHtml(gravelTableData, 0.05, 2);
  const mtbRows = buildRowsHtml(mtbTableData, 0.05, 2);
  const title = `🛞 ${tr("Bandendruk-richtwaarden", "Tyre pressure guide")}${hm ? ` · ${hm} (${hours}${hU})` : ""}`;
  const pillColor = (delta) => delta < 0 ? "#38bdf8" : delta > 0 ? "#4ade80" : "var(--text-muted)";

  const bodyHtml = `
             <p class="modal-note" style="margin-top:0;margin-bottom:0.5rem;">
               ${tr("Waarden zijn aangepast aan het gekozen rijslot", "Values are adapted to the selected ride slot")}
               (${escapeHtml(tr("Wegdek", "Road surface"))}: <strong>${escapeHtml(asphaltLabel || "")}</strong> · ${escapeHtml(tr("Modder-index", "Mud index"))}: <strong>${mudScore}/100</strong>).
               ${tr("Elke cel toont", "Each cell shows")} <strong>${tr("voor / achter (in bar)", "front / rear in bar")}</strong>.
             </p>

             <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:0.35rem;margin-bottom:0.2rem;">
               <div style="font-size:0.94rem;font-weight:700;color:var(--text-primary);">🛣️ ${tr("Koersfiets (binnenband)", "Road bike (inner tube)")}</div>
               <div style="font-size:0.85rem;font-weight:600;color:${pillColor(roadDelta)};">${escapeHtml(roadReason)}</div>
             </div>
             <div style="overflow-x:auto;margin-bottom:0.25rem;">
               <table class="beaufort-table">
                 <thead>
                   <tr>
                     <th style="text-align:center;">${tr("Gewicht", "Weight")}</th>
                     <th style="text-align:center;">25 mm</th>
                     <th style="text-align:center;">28 mm</th>
                     <th style="text-align:center;">30 mm</th>
                   </tr>
                 </thead>
                 <tbody>${roadRows}</tbody>
               </table>
             </div>
             <p class="modal-note" style="margin-top:0;margin-bottom:0.5rem;font-size:0.84rem;line-height:1.35;">
               • ${tr("Tubeless: −0,3 tot −0,5 bar · Slecht asfalt / kasseien: −0,3 tot −0,5 bar", "Tubeless: −0.3 to −0.5 bar · Rough tarmac / cobbles: −0.3 to −0.5 bar")}<br>
               • ${tr("Hookless velgen: maximaal 5,0 bar · Respecteer altijd het maximum op band en velg.", "Hookless rims: max 5.0 bar · Always stay below tyre and rim maximums.")}
             </p>

             <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:0.35rem;margin-bottom:0.2rem;">
               <div style="font-size:0.94rem;font-weight:700;color:var(--text-primary);">🚲 ${tr("Gravel 700c (tubeless)", "Gravel 700c (tubeless)")}</div>
               <div style="font-size:0.85rem;font-weight:600;color:${pillColor(gravelDelta)};">${escapeHtml(gravelReason)}</div>
             </div>
             <div style="overflow-x:auto;margin-bottom:0.25rem;">
               <table class="beaufort-table">
                 <thead>
                   <tr>
                     <th style="text-align:center;">${tr("Gewicht", "Weight")}</th>
                     <th style="text-align:center;">40 mm</th>
                     <th style="text-align:center;">45 mm</th>
                     <th style="text-align:center;">50 mm</th>
                   </tr>
                 </thead>
                 <tbody>${gravelRows}</tbody>
               </table>
             </div>
             <p class="modal-note" style="margin-top:0;margin-bottom:0.5rem;font-size:0.84rem;line-height:1.35;">
               • ${tr("Met binnenband: +0,3 bar · Vooral asfalt / harde gravel: +0,2 tot +0,3 bar", "With inner tubes: +0.3 bar · Mostly tarmac / hardpack: +0.2 to +0.3 bar")}<br>
               • ${tr("Bikepacking / tassen: tel het extra bagagegewicht bij je lichaamsgewicht op.", "Bikepacking / bags: add luggage weight to your rider weight.")}
             </p>

             <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:0.35rem;margin-bottom:0.2rem;">
               <div style="font-size:0.94rem;font-weight:700;color:var(--text-primary);">🌲 ${tr("MTB 29 inch (tubeless)", "MTB 29 inch (tubeless)")}</div>
               <div style="font-size:0.85rem;font-weight:600;color:${pillColor(mtbDelta)};">${escapeHtml(mtbReason)}</div>
             </div>
             <div style="overflow-x:auto;margin-bottom:0.25rem;">
               <table class="beaufort-table">
                 <thead>
                   <tr>
                     <th style="text-align:center;">${tr("Gewicht", "Weight")}</th>
                     <th style="text-align:center;">2.25" (57 mm)</th>
                     <th style="text-align:center;">2.35" (60 mm)</th>
                     <th style="text-align:center;">2.40" (62 mm)</th>
                   </tr>
                 </thead>
                 <tbody>${mtbRows}</tbody>
               </table>
             </div>
             <p class="modal-note" style="margin-top:0;margin-bottom:0;font-size:0.84rem;line-height:1.35;">
               • ${tr("Met binnenband: +0,2 tot +0,3 bar · Veel asfalt / veldwegen: +0,15 tot +0,2 bar", "With inner tubes: +0.2 to +0.3 bar · Mostly tarmac / firm tracks: +0.15 to +0.2 bar")}<br>
               • ${tr("Stevig trail-karkas of tire insert: −0,1 bar · Lichte XC-band / stenen: +0,1 bar.", "Reinforced trail casing or tyre insert: −0.1 bar · Light XC tyre / rocks: +0.1 bar.")}
             </p>
           `;
  return { title, bodyHtml };
}

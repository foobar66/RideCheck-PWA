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

const SLOT_WMO_TABLE = {
  0: { text: "Helder", icon: "☀️" },
  1: { text: "Licht bewolkt", icon: "🌤️" },
  2: { text: "Half bewolkt", icon: "⛅" },
  3: { text: "Bewolkt", icon: "☁️" },
  45: { text: "Mist", icon: "🌫️" },
  48: { text: "Rijpmist", icon: "🌫️" },
  51: { text: "Lichte motregen", icon: "🌦️" },
  53: { text: "Motregen", icon: "🌦️" },
  55: { text: "Dichte motregen", icon: "🌧️" },
  56: { text: "Ijzel / motregen", icon: "🌧️" },
  57: { text: "Zware ijzel", icon: "🌧️" },
  61: { text: "Lichte regen", icon: "🌧️" },
  63: { text: "Matige regen", icon: "🌧️" },
  65: { text: "Zware regen", icon: "🌧️" },
  66: { text: "Aanvriezende regen", icon: "🌧️" },
  67: { text: "Zware aanvriezende regen", icon: "🌧️" },
  71: { text: "Lichte sneeuw", icon: "🌨️" },
  73: { text: "Matige sneeuw", icon: "🌨️" },
  75: { text: "Zware sneeuw", icon: "❄️" },
  77: { text: "Sneeuwkorrels", icon: "🌨️" },
  80: { text: "Lichte buien", icon: "🌦️" },
  81: { text: "Matige buien", icon: "🌧️" },
  82: { text: "Hevige buien", icon: "🌧️" },
  85: { text: "Sneeuwbuien", icon: "🌨️" },
  86: { text: "Zware sneeuwbuien", icon: "❄️" },
  95: { text: "Onweer", icon: "⛈️" },
  96: { text: "Onweer met hagel", icon: "⛈️" },
  99: { text: "Zwaar onweer met hagel", icon: "⛈️" },
};

function lookupSlotWmo(code) {
  const c = (typeof code === "number" && Number.isFinite(code)) ? Math.round(code) : -1;
  const hit = SLOT_WMO_TABLE[c];
  if (hit) return { code: c, text: hit.text, icon: hit.icon };
  return { code: c, text: "Onbekend", icon: "⛅" };
}

function renderSlotIconModalHtml(
  { slot, dayLbl, hm, locName },
  { tr, isEn, trWeather, escapeHtml }
) {
  const weather = (slot && typeof slot.weather === "object" && slot.weather) ? slot.weather : {};
  const icon = typeof weather.icon === "string" && weather.icon ? weather.icon : "⛅";
  const code = (typeof weather.code === "number" && Number.isFinite(weather.code)) ? Math.round(weather.code) : -1;
  const rawText = typeof weather.text === "string" && weather.text ? weather.text : lookupSlotWmo(code).text;
  const weatherText = trWeather ? trWeather(rawText) : rawText;
  const meta = (slot && typeof slot.weather_meta === "object" && slot.weather_meta) ? slot.weather_meta : null;
  const source = meta?.source || null;

  const whenLbl = [dayLbl, hm].filter(Boolean).join(" ");
  const title = `${icon} ${tr("Waarom dit icoon?", "Why this icon?")}${whenLbl ? ` · ${whenLbl}` : ""}`;

  const fmtNum = (val, dec = 1) => {
    const s = Number(val).toFixed(dec);
    return isEn() ? s : s.replace(".", ",");
  };
  const fmtPrecip = (val) => {
    const n = Number(val);
    const dec = n > 0 && n < 1 && Math.round(n * 100) % 10 !== 0 ? 2 : 1;
    return fmtNum(n, dec);
  };
  const mmUnit = tr("mm/u", "mm/h");

  let reasonText;
  if (source === "metar") {
    reasonText = tr(
      "Live METAR-observatie overschreef de voorspelling voor het huidige uur omdat de gemeten weercode ernstiger was.",
      "Live METAR observation overrode the forecast for the current hour because the observed weather code was more severe."
    );
  } else if (source === "radar") {
    reasonText = tr(
      "Radar- of kortetermijn-nowcast overschreef de droge voorspelling met neerslag (≥ 0,5 mm/u = lichte regen, < 0,5 mm/u = lichte motregen).",
      "Radar or short-term nowcast overrode the dry forecast with precipitation (≥ 0.5 mm/h = light rain, < 0.5 mm/h = light drizzle)."
    );
  } else if (source === "consensus_severe") {
    reasonText = tr(
      "Zwaar-weerregel: minstens de helft (of ≥ 2) van de weermodellen voorspelt zwaar weer (onweer, ijzel of sneeuw), dus de mediaan van die zware codes is gekozen.",
      "Severe weather rule: at least half (or ≥ 2) of the weather models forecast severe weather (thunderstorm, freezing rain, or snow), so the median of those severe codes was chosen."
    );
  } else if (source === "consensus_drizzle") {
    reasonText = tr(
      "Motregenconsensus: de consensus-neerslag ligt onder 0,15 mm/u, maar minstens 2 modellen melden motregen (WMO 51–57), dus de mediaan van de motregencodes is gekozen.",
      "Drizzle consensus: consensus rainfall is below 0.15 mm/h, but at least 2 models report drizzle (WMO 51–57), so the median drizzle code was chosen."
    );
  } else if (source === "consensus_dry") {
    reasonText = tr(
      "Droge consensus: de consensus-neerslag ligt onder 0,15 mm/u en minder dan 2 modellen melden motregen, dus de mediaan van de droge modelcodes (< 51) is gekozen.",
      "Dry consensus: consensus rainfall is below 0.15 mm/h and fewer than 2 models report drizzle, so the median of the dry model codes (< 51) was chosen."
    );
  } else if (source === "consensus_dry_fallback") {
    reasonText = tr(
      "Droge consensus: de consensus-neerslag ligt onder 0,15 mm/u zonder droge modelcode; de niet-zware natte code is teruggezet naar half bewolkt (WMO 2).",
      "Dry consensus: consensus rainfall is below 0.15 mm/h with no dry model code; the non-severe wet code was lowered to partly cloudy (WMO 2)."
    );
  } else if (source === "consensus_rain") {
    reasonText = tr(
      "Regenconsensus: de consensus-neerslag is minstens 0,15 mm/u, dus de mediaan van de natte modelcodes (≥ 51) is gekozen.",
      "Rain consensus: consensus rainfall is at least 0.15 mm/h, so the median of the wet model codes (≥ 51) was chosen."
    );
  } else if (source === "consensus_rain_fallback") {
    reasonText = tr(
      "Regenconsensus-terugval: de consensus-neerslag is minstens 0,15 mm/u, maar geen enkel model gaf een natte weercode; daarom is de mediaan van alle beschikbare modelcodes gekozen.",
      "Rain consensus fallback: consensus rainfall is at least 0.15 mm/h, but no model reported a wet weather code, so the median of all available model codes was chosen."
    );
  } else if (source === "base") {
    reasonText = tr(
      "Rechtstreeks uit de primaire Open-Meteo weersvoorspelling voor dit uur (geen modelconsensus-, radar- of METAR-aanpassing).",
      "Directly from the primary Open-Meteo weather forecast for this hour (no multi-model, radar, or METAR override)."
    );
  } else {
    reasonText = tr(
      "Gebaseerd op de WMO-weercode van dit tijdsslot. Vernieuw de gegevens voor gedetailleerde modelherkomst.",
      "Based on this time slot's WMO weather code. Refresh the data for detailed model provenance."
    );
  }

  let overrideDetailHtml = "";
  if (source === "metar") {
    const metarLabel = [
      meta?.metar_icao ? `METAR ${meta.metar_icao}` : "METAR",
      meta?.metar_station ? `(${meta.metar_station})` : "",
      meta?.metar_wx ? `· ${meta.metar_wx}` : ""
    ].filter(Boolean).join(" ");
    const prevInfo = (typeof meta?.pre_override_code === "number" && meta.pre_override_code >= 0)
      ? lookupSlotWmo(meta.pre_override_code)
      : null;
    overrideDetailHtml = `<div class="modal-note" style="margin:0.45rem 0 0;font-size:0.84rem;">
      <strong>${escapeHtml(metarLabel)}</strong>${prevInfo ? ` — ${tr("Vóór aanpassing:", "Before override:")} ${escapeHtml(prevInfo.icon)} ${escapeHtml(trWeather ? trWeather(prevInfo.text) : prevInfo.text)} (WMO ${prevInfo.code})` : ""}
    </div>`;
  } else if (source === "radar") {
    const prevInfo = (typeof meta?.pre_override_code === "number" && meta.pre_override_code >= 0)
      ? lookupSlotWmo(meta.pre_override_code)
      : null;
    const radarTxt = (typeof meta?.radar_mm === "number" && Number.isFinite(meta.radar_mm))
      ? `${fmtPrecip(meta.radar_mm)} ${mmUnit}`
      : "";
    overrideDetailHtml = `<div class="modal-note" style="margin:0.45rem 0 0;font-size:0.84rem;">
      <strong>📡 ${tr("Radar / nowcast", "Radar / nowcast")}${radarTxt ? `: ${escapeHtml(radarTxt)}` : ""}</strong>${prevInfo ? ` — ${tr("Vóór aanpassing:", "Before override:")} ${escapeHtml(prevInfo.icon)} ${escapeHtml(trWeather ? trWeather(prevInfo.text) : prevInfo.text)} (WMO ${prevInfo.code})` : ""}
    </div>`;
  } else if ((source === "consensus_rain" || source === "consensus_rain_fallback") && typeof meta?.radar_mm === "number" && Number.isFinite(meta.radar_mm)) {
    overrideDetailHtml = `<div class="modal-note" style="margin:0.45rem 0 0;font-size:0.84rem;">
      <strong>📡 ${tr("Radar / nowcast", "Radar / nowcast")}: ${escapeHtml(`${fmtPrecip(meta.radar_mm)} ${mmUnit}`)}</strong> — ${tr("Neerslag werd door radar/nowcast boven 0,15 mm/u getild.", "Radar/nowcast raised precipitation above 0.15 mm/h.")}
    </div>`;
  }

  const modelLabels = {
    knmi: "KNMI",
    arome: "AROME",
    icon: "ICON",
    ecmwf: "ECMWF",
    gfs: "NOAA GFS",
    gem: "GEM",
    radar: "Radar",
  };
  const modelOrder = ["knmi", "arome", "icon", "ecmwf", "gfs", "gem", "radar"];
  const wModels = (meta && typeof meta.models === "object" && meta.models) ? meta.models : {};
  const pModels = (slot && typeof slot.precip_models === "object" && slot.precip_models) ? slot.precip_models : {};
  const modelKeys = modelOrder.filter(k =>
    Object.prototype.hasOwnProperty.call(wModels, k) || Object.prototype.hasOwnProperty.call(pModels, k)
  );

  let modelsTableHtml = "";
  if (modelKeys.length > 0) {
    const fmtRain = (val) => {
      if (typeof val !== "number" || !Number.isFinite(val)) return `<td class="rain-cell-zero">—</td>`;
      const cls = val >= 2 ? "rain-cell-high" : val >= 0.8 ? "rain-cell-med" : val > 0 ? "rain-cell-low" : "rain-cell-zero";
      const txt = fmtPrecip(val);
      return `<td class="${cls}">${txt} ${mmUnit}</td>`;
    };
    const modelRowsHtml = modelKeys.map(k => {
      const mCode = wModels[k];
      const hasCode = typeof mCode === "number" && Number.isFinite(mCode);
      const info = hasCode ? lookupSlotWmo(mCode) : null;
      const wCell = info
        ? `${escapeHtml(info.icon)} ${escapeHtml(trWeather ? trWeather(info.text) : info.text)} <span style="color:var(--text-muted);font-size:0.78rem;">(WMO ${info.code})</span>`
        : `<span style="color:var(--text-muted);">—</span>`;
      return `<tr>
        <td style="text-align:left;font-weight:600;">${escapeHtml(modelLabels[k] || k)}</td>
        <td style="text-align:left;">${wCell}</td>
        ${fmtRain(pModels[k])}
      </tr>`;
    }).join("");

    const consRain = (typeof slot?.precip_mm === "number" && Number.isFinite(slot.precip_mm)) ? slot.precip_mm : null;
    modelsTableHtml = `
      <div class="models-table-wrap" style="margin-top:0.75rem;">
        <table class="models-table">
          <thead>
            <tr>
              <th style="text-align:left;">${tr("Model", "Model")}</th>
              <th style="text-align:left;">${tr("Weericoon", "Weather icon")}</th>
              <th>${tr("Neerslag", "Rain")}</th>
            </tr>
          </thead>
          <tbody>
            ${modelRowsHtml}
            <tr class="in-ride-row">
              <td style="text-align:left;font-weight:700;">${tr("Resultaat", "Result")}</td>
              <td style="text-align:left;font-weight:700;">${escapeHtml(icon)} ${escapeHtml(weatherText)}${code >= 0 ? ` <span style="font-weight:400;color:var(--text-muted);font-size:0.78rem;">(WMO ${code})</span>` : ""}</td>
              ${fmtRain(consRain)}
            </tr>
          </tbody>
        </table>
      </div>
    `;
  }

  const metrics = [];
  if (typeof slot?.precip_mm === "number" && Number.isFinite(slot.precip_mm)) {
    metrics.push(`${tr("Neerslag", "Rain")}: <strong>${fmtPrecip(slot.precip_mm)} ${mmUnit}</strong>`);
  }
  if (typeof slot?.drizzle_prob === "number" && Number.isFinite(slot.drizzle_prob) && slot.drizzle_prob > 0) {
    metrics.push(`${tr("Motregenkans", "Drizzle chance")}: <strong>${Math.round(slot.drizzle_prob)}%</strong>`);
  }
  if (typeof slot?.humidity_pct === "number" && Number.isFinite(slot.humidity_pct)) {
    metrics.push(`${tr("Luchtvochtigheid", "Humidity")}: <strong>${Math.round(slot.humidity_pct)}%</strong>`);
  }
  if (typeof slot?.visibility_m === "number" && Number.isFinite(slot.visibility_m)) {
    const visTxt = slot.visibility_m >= 1000 ? `${fmtNum(slot.visibility_m / 1000, 1)} km` : `${Math.round(slot.visibility_m)} m`;
    metrics.push(`${tr("Zicht", "Visibility")}: <strong>${visTxt}</strong>`);
  }
  if (typeof slot?.solar_wm2 === "number" && Number.isFinite(slot.solar_wm2)) {
    metrics.push(`${tr("Zonnestraling", "Solar radiation")}: <strong>${Math.round(slot.solar_wm2)} W/m²</strong>`);
  }

  const bodyHtml = `
    <div style="display:flex;align-items:center;gap:0.75rem;padding:0.6rem 0.75rem;border-radius:10px;background:rgba(148,163,184,0.1);margin-bottom:0.6rem;">
      <span style="font-size:2rem;line-height:1;" aria-hidden="true">${escapeHtml(icon)}</span>
      <div>
        <div style="font-size:1.02rem;font-weight:700;color:var(--text-primary);">${escapeHtml(weatherText)}${code >= 0 ? ` <span style="font-size:0.8rem;font-weight:500;color:var(--text-muted);">(WMO ${code})</span>` : ""}</div>
        ${locName ? `<div style="font-size:0.8rem;color:var(--text-muted);">${escapeHtml(locName)}${whenLbl ? ` · ${escapeHtml(whenLbl)}` : ""}</div>` : ""}
      </div>
    </div>
    <p class="modal-note" style="margin-top:0;color:var(--text-primary);">${escapeHtml(reasonText)}</p>
    ${overrideDetailHtml}
    ${modelsTableHtml}
    ${metrics.length ? `<div class="modal-note" style="margin-top:0.65rem;display:flex;flex-wrap:wrap;gap:0.35rem 0.85rem;font-size:0.83rem;">${metrics.map(m => `<span>${m}</span>`).join("")}</div>` : ""}
    <p class="modal-note" style="margin-top:0.6rem;margin-bottom:0;font-size:0.78rem;opacity:0.85;">
      ${tr("Tip: rechtsklik op een tijdsslot (of houd lang ingedrukt op mobiel) om deze uitleg te openen.", "Tip: right-click any time slot (or long-press on mobile) to open this explanation.")}
    </p>
  `;

  return { title, bodyHtml };
}

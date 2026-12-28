// GPX-hoofdmodal HTML-weergave (fase 10h.1–10h.5: volledige presentatie en samenstelling van de GPX-hoofdweergave).
// Geen afhankelijkheden van DOM, statusbeheer, bestandsverwerking of netwerkverkeer.

function renderGpxPrivacyNoticeHtml({ tr }) {
  return `
             <div id="gpxPrivacyNotice" class="gpx-privacy">
               <strong>${tr("Je GPX-bestand blijft op je toestel. Bij het openen deelt RideCheck automatisch routegegevens.", "Your GPX file stays on your device. Opening it automatically shares route data.")}</strong>
               <ul>
                 <li>${tr("Voor de wegdekanalyse ontvangt Valhalla via Cloudflare de coördinaten van maximaal 250 routepunten, inclusief begin- en eindpunten. Bij korte routes kan dit de hele route zijn.", "For surface analysis, Valhalla receives the coordinates of up to 250 route points via Cloudflare, including start and end points. For short routes this can be the entire route.")}</li>
                 <li>${tr("Open-Meteo ontvangt 3 tot 6 routepunten voor weer en modder. OpenStreetMap ziet het kaartgebied. Beide diensten zien ook je IP-adres.", "Open-Meteo receives 3 to 6 route points for weather and mud forecasts. OpenStreetMap sees the map area. Both services also see your IP address.")}</li>
                 <li>${tr("Ligt de start meer dan 15 km van je gekozen locatie? Dan gebruikt RideCheck het startpunt alleen tijdens deze sessie voor het weer. Nominatim kan de afgeronde startcoördinaten ontvangen voor de plaatsnaam.", "If the start is more than 15 km from your selected location, RideCheck uses it for weather during this session only. Nominatim may receive rounded start coordinates to look up the place name.")}</li>
                 <li>${tr("Alleen als je koffie of drinkwater zoekt, ontvangt Overpass het zoekgebied rond het midden van de route.", "Overpass receives the search area around the route midpoint only when you search for coffee or drinking water.")}</li>
               </ul>
               ${tr("Wil je deze gegevens niet delen? Kies of sleep dan geen GPX-bestand.", "If you prefer to keep this data private, do not select or drop a GPX file.")}
             </div>`;
}

function renderGpxPrivacyDetailsHtml({ isPrivateHost }, { tr }) {
  if (isPrivateHost) return "";
  return `<details class="gpx-privacy-details">
               <summary>${tr("Welke gegevens deelt RideCheck bij elke GPX?", "What data does RideCheck share for each GPX file?")}</summary>
               ${renderGpxPrivacyNoticeHtml({ tr })}
             </details>`;
}

function renderGpxEmptyHtml(message) {
  return `<p class="modal-note">${message}</p>`;
}

function renderGpxUploadHtml({ isPrivateHost, gpxError }, { tr, escapeHtml }) {
  return `
               ${isPrivateHost ? "" : renderGpxPrivacyNoticeHtml({ tr })}
               <div id="gpxDropzone" class="gpx-dropzone" role="button" tabindex="0" ${isPrivateHost ? "" : 'aria-describedby="gpxPrivacyNotice"'}>
                 <div style="font-size:1.8rem;">📂</div>
                 <div style="font-weight:700;font-size:0.95rem;">${tr("Kies een GPX-bestand of sleep het hierheen", "Choose a GPX file or drag & drop it here")}</div>
                 ${isPrivateHost ? `<div style="font-size:0.78rem;color:var(--text-muted);">${tr("Routebestanden worden lokaal verwerkt. Wegdekanalyse deelt maximaal 250 routepunten met Valhalla, alleen met jouw toestemming.", "Route files are processed locally. Surface analysis shares up to 250 route points with Valhalla only with your consent.")}</div>` : ""}
               </div>
               ${gpxError ? `<p class="gpx-note" style="color:#fca5a5;margin-top:0.55rem;">⚠️ ${escapeHtml(gpxError)}</p>` : ""}
               `;
}

function renderGpxToolbarHtml({ gpxData, isPrivateHost }, { tr, trCompass, escapeHtml }) {
  return `<div class="gpx-toolbar">
               <div style="min-width:0;">
                 <div style="font-weight:700;font-size:1.08rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(gpxData.routeName)}</div>
                 <div style="font-size:0.84rem;color:var(--text-muted);">${escapeHtml(gpxData.fileName)} · ${gpxData.isLoop ? tr("Lus", "Loop") : tr("Punt-naar-punt", "Point-to-point")} · ${tr("verste punt", "furthest")} ${gpxData.furthestKm.toFixed(1)} km (${trCompass(gpxData.furthestCompass)})${gpxData.isReversed ? ` · <strong style="color:#38bdf8;">🔄 ${tr("Omgekeerd", "Reversed")}</strong>` : ""}</div>
               </div>
               <div style="display:flex;align-items:center;gap:0.4rem;flex-shrink:0;">
                 <button id="gpxReverseBtn" type="button" class="planner-pill ${gpxData.isReversed ? "active" : ""}" title="${tr("Keer de rijrichting van de GPX-route om (vergelijk wind & klimmetjes)", "Reverse the GPX route direction (compare wind & climbs)")}">🔄 ${gpxData.isReversed ? tr("Omgekeerd", "Reversed") : tr("Keer route om", "Reverse route")}</button>
                 <button id="gpxChangeBtn" type="button" class="planner-pill" style="border-color:rgba(56,189,248,0.5);" ${isPrivateHost ? "" : 'aria-describedby="gpxPrivacyNotice"'}>📂 ${tr("Andere GPX", "Other GPX")}</button>
               </div>
             </div>`;
}

function renderGpxSlotOptionsHtml(slotOptions, { kmhUnit, trCompass, escapeHtml }) {
  return slotOptions.map((opt) =>
    `<option value="${opt.idx}" ${opt.selected ? "selected" : ""}>${escapeHtml(opt.dayLbl)} ${opt.hm} (${(typeof opt.tempC === "number" && Number.isFinite(opt.tempC)) ? `${opt.tempC.toFixed(0)}°C` : "—"}, ${Math.round(opt.windSpeedKmh || 0)} ${kmhUnit} ${trCompass(opt.windFromCompass || "")})</option>`
  ).join("");
}

function renderGpxControlsHtml({ gpxBike, avgSpeedKmh, speedKmh, slotOptions, kmhUnit }, { tr, trCompass, escapeHtml }) {
  const bikeOpts = [
    ["gravel", tr("🪨 Gravel", "🪨 Gravel")],
    ["mtb", tr("🚵 MTB", "🚵 MTB")],
    ["road", tr("🛣️ Weg", "🛣️ Road")]
  ];
  const slotOptsHtml = renderGpxSlotOptionsHtml(slotOptions, { kmhUnit, trCompass, escapeHtml });
  return `<div class="gpx-controls-row">
               <div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.5rem 0.75rem;">
                 <div class="planner-pills">
                   ${bikeOpts.map(([val, lbl]) => `<button type="button" class="planner-pill ${gpxBike === val ? "active" : ""}" data-gbike="${val}">${lbl}</button>`).join("")}
                 </div>
                 ${avgSpeedKmh === null ? `<span style="font-size:0.82rem;color:var(--text-muted);">${tr(`GPX bevat geen tijdsinformatie, ik ga uit van een gemiddelde snelheid van ${Math.round(speedKmh)} km/u`, `GPX has no timestamps, assuming an average speed of ${Math.round(speedKmh)} km/h`)}</span>` : ""}
               </div>
               <select id="gpxSlotSelect" class="gpx-slot-select" aria-label="${tr("Vertrektijd", "Departure time")}">${slotOptsHtml}</select>
             </div>`;
}

function renderGpxRouteKpisHtml(
  {
    gpxData, estHours, kmhUnit, hUnit, offroadKpiHtml,
    rideScore, forecastIncomplete, winSlotsCount, windowHours,
    weatherIcon, minTemp, maxTemp
  },
  { tr, formatDurationHm, scoreColor, scoreLabel, escapeHtml }
) {
  return `<div class="gpx-kpis">
               <div class="gpx-kpi">
                 <div class="gpx-kpi-lbl">${tr("Afstand", "Distance")}</div>
                 <div class="gpx-kpi-val">${gpxData.totalDistKm.toFixed(1)} km</div>
                 <div class="gpx-kpi-sub">${gpxData.isLoop ? tr("Lusroute", "Loop") : tr("Enkele rit", "One-way")}</div>
               </div>
               <div class="gpx-kpi">
                 <div class="gpx-kpi-lbl">${tr("Hoogtemeters", "Elevation gain")}</div>
                 <div class="gpx-kpi-val">${gpxData.hasElev ? `+${gpxData.smoothedElevGain} m` : "—"}</div>
                 <div class="gpx-kpi-sub">${gpxData.hasElev ? `${gpxData.minEle}–${gpxData.maxEle} m` : tr("Geen hoogtedata", "No elevation")}</div>
               </div>
               <div class="gpx-kpi">
                 <div class="gpx-kpi-lbl">${tr("Geschatte tijd", "Est. ride time")}</div>
                 <div class="gpx-kpi-val">${formatDurationHm(estHours)}</div>
                 <div class="gpx-kpi-sub">${tr("met pauze", "w/ break")} ~${formatDurationHm(estHours + 0.33)}</div>
               </div>
               <div class="gpx-kpi">
                 <div class="gpx-kpi-lbl">${tr("Gemiddelde snelheid", "Average speed")}</div>
                 <div class="gpx-kpi-val">${gpxData.avgSpeedKmh !== null ? `${gpxData.avgSpeedKmh.toFixed(1)} ${kmhUnit}` : "—"}</div>
                 <div class="gpx-kpi-sub">${gpxData.avgSpeedKmh !== null ? `${tr("gereden", "ridden")} · ${formatDurationHm(gpxData.movingHours)}` : tr("geen tijdstempels", "no timestamps")}</div>
               </div>
               <div id="gpxOffroadKpi" class="gpx-kpi">${offroadKpiHtml}</div>
               <div class="gpx-kpi">
                 <div class="gpx-kpi-lbl">${tr("Weerscore", "Weather score")}${forecastIncomplete ? ` (${tr("deels", "partial")})` : ""}</div>
                 <div class="gpx-kpi-val" style="color:${scoreColor(rideScore)};">${rideScore !== null ? `${rideScore}/100${forecastIncomplete ? "*" : ""}` : "—"} <span style="font-size:0.84rem;font-weight:600;">· ${scoreLabel(rideScore)}</span></div>
                 <div class="gpx-kpi-sub">${forecastIncomplete ? `⚠️ ${winSlotsCount}/${windowHours}${hUnit} ${tr("voorsp.", "fcst")}` : `${escapeHtml(weatherIcon)} ${(minTemp !== null && maxTemp !== null) ? `${minTemp.toFixed(1)}–${maxTemp.toFixed(1)}°C` : "—"}`}</div>
           </div>
           </div>`;
}

function renderGpxDepartureAdviceHtml(
  { top, ref, scDiff, rainDiff, headDiff, betterDaylight, bftDiff, planB, evalTop },
  { tr, formatDurationHm, escapeHtml }
) {
  if (!ref) return "";
  const reasons = [];
  if (typeof rainDiff === "number" && Number.isFinite(rainDiff) && rainDiff >= 0.2) {
    reasons.push(tr(`${rainDiff.toFixed(1)} mm minder regen`, `${rainDiff.toFixed(1)} mm less rain`));
  }
  if (typeof headDiff === "number" && Number.isFinite(headDiff) && headDiff >= 5) {
    reasons.push(tr(`${headDiff}% minder tegenwind`, `${headDiff}% less headwind`));
  }
  if (betterDaylight) {
    reasons.push(tr("volledig bij daglicht", "fully in daylight"));
  }
  if (typeof bftDiff === "number" && Number.isFinite(bftDiff) && bftDiff >= 1) {
    reasons.push(tr(`${bftDiff} Bft minder wind`, `${bftDiff} Bft calmer`));
  }
  const sameDay = top.dayLbl === ref.dayLbl;
  const topLbl = sameDay ? top.depHm : `${escapeHtml(top.dayLbl)} ${top.depHm}`;
  const refLbl = sameDay ? ref.depHm : `${escapeHtml(ref.dayLbl)} ${ref.depHm}`;
  const detail = reasons.length ? `: ${reasons.join(", ")}` : "";
  const lead = scDiff > 0
    ? tr(`<b>${topLbl}</b> is +${scDiff} ptn gunstiger dan ${refLbl}${detail}.`, `<b>${topLbl}</b> is +${scDiff} pts better than ${refLbl}${detail}.`)
    : tr(`<b>${topLbl}</b> is vergelijkbaar met ${refLbl}${detail}.`, `<b>${topLbl}</b> is comparable to ${refLbl}${detail}.`);

  let planBHtml = "";
  if (planB) {
    const planBText = tr(
      `Plan B: het droge venster vanaf ${escapeHtml(planB.startHm || "")} is ${planB.dryHours}u (${formatDurationHm(planB.estHours)} gepland) — met een kortere rit van ~${planB.dryHours}u blijf je droog.`,
      `Plan B: the dry window from ${escapeHtml(planB.startHm || "")} is ${planB.dryHours}h (${formatDurationHm(planB.estHours)} planned) — a shorter ~${planB.dryHours}h ride keeps you dry.`
    );
    planBHtml = `<div style="margin-top:0.3rem;font-size:0.8rem;color:var(--text-secondary);">☂️ ${planBText}</div>`;
  }

  let prefsBadgeHtml = "";
  if (evalTop) {
    prefsBadgeHtml = evalTop.insufficient
      ? `<div style="margin-top:0.3rem;font-size:0.78rem;color:#fbbf24;">⚠️ ${tr("Onvoldoende gegevens om je weergrenzen te beoordelen", "Insufficient data to evaluate your weather limits")}</div>`
      : evalTop.ok
        ? `<div style="margin-top:0.3rem;font-size:0.78rem;color:#4ade80;">✓ ${tr("Binnen jouw weergrenzen", "Within your weather limits")}</div>`
        : `<div style="margin-top:0.3rem;font-size:0.78rem;color:#fb923c;">⚠️ ${tr("Boven jouw grens", "Above your limit")}: ${escapeHtml(evalTop.reasons.join(", "))}</div>`;
  }

  return `<div style="margin-top:0.5rem;font-size:0.8rem;color:var(--text-secondary);">💡 ${lead}</div>${planBHtml}${prefsBadgeHtml}`;
}

function renderGpxDeparturesHtml({ gpxPrepared, adviceHtml = "" }, { tr, scoreColor, escapeHtml }) {
  if (!Array.isArray(gpxPrepared) || !gpxPrepared.length) return "";
  const hasMultipleDeps = gpxPrepared.length > 1;
  const mkGpxRow = (label, keys, cellsHtml, bestValues = null, prefer = "none") => {
    const allSame = !hasMultipleDeps || keys.every(k => k === keys[0]);
    const cls = hasMultipleDeps ? (allSame ? "is-same" : "is-diff") : "";
    const tag = hasMultipleDeps
      ? (allSame
        ? `<span class="planner-cmp-tag same" title="${tr("Gelijk voor alle opties", "Same across all options")}">=</span>`
        : `<span class="planner-cmp-tag diff" title="${tr("Verschil tussen opties", "Differs between options")}">≠</span>`)
      : "";
    let bestTarget = null;
    if (hasMultipleDeps && !allSame && Array.isArray(bestValues)) {
      const nums = bestValues.filter(v => typeof v === "number" && Number.isFinite(v));
      if (nums.length >= 2) {
        bestTarget = prefer === "min" ? Math.min(...nums) : prefer === "max" ? Math.max(...nums) : null;
      }
    }
    return `<tr class="${cls}">
                 <td class="planner-cmp-lbl">${tag}${escapeHtml(label)}</td>
                 ${cellsHtml.map((html, idx) => {
                   const isBest = bestTarget !== null && bestValues[idx] === bestTarget;
                   return `<td class="${isBest ? "is-best" : ""}">${html}</td>`;
                 }).join("")}
               </tr>`;
  };
  const gpxRowsHtml = [
    mkGpxRow(
      tr("Routescore", "Route score"),
      gpxPrepared.map(p => String(p.c.routeSc)),
      gpxPrepared.map(p => `<span class="badge" style="background:${scoreColor(p.c.routeSc)}">${p.c.routeSc}/100</span>`),
      gpxPrepared.map(p => p.c.routeSc),
      "max"
    ),
    mkGpxRow(
      tr("Neerslag", "Rain"),
      gpxPrepared.map(p => p.rainTxt),
      gpxPrepared.map(p => `<span title="${p.c.rainComplete ? "" : tr("Neerslagvoorspelling onvolledig", "Incomplete precipitation forecast")}">🌧️ <strong>${p.rainTxt}</strong></span>`),
      gpxPrepared.map(p => p.c.rainMm),
      "min"
    ),
    mkGpxRow(
      tr("Wind", "Wind"),
      gpxPrepared.map(p => `${p.c.bft}|${p.c.headPct}`),
      gpxPrepared.map(p => `💨 <strong>${p.c.bft != null ? `${p.c.bft} Bft` : "—"}</strong><div style="font-size:0.82rem;color:var(--text-muted);">${p.windTxt}</div>`),
      gpxPrepared.map(p => p.c.headPct !== null ? p.c.headPct : null),
      "min"
    ),
    mkGpxRow(
      tr("Temperatuur", "Temperature"),
      gpxPrepared.map(p => p.tempTxt),
      gpxPrepared.map(p => `🌡️ <strong>${p.tempTxt}</strong>`),
      gpxPrepared.map(p => p.tempAvg),
      "max"
    ),
    mkGpxRow(
      tr("Daglicht", "Daylight"),
      gpxPrepared.map(p => p.lightTxt),
      gpxPrepared.map(p => `${p.c.lightOk ? "☀️" : "🌅"} <strong>${p.lightTxt}</strong>`),
      gpxPrepared.map(p => p.lightNum),
      "max"
    ),
  ].join("");
  const gpxLegendHtml = hasMultipleDeps
    ? `<div class="planner-cmp-legend"><span><span class="planner-cmp-tag diff">≠</span>${tr("verschil", "differs")}</span><span><span class="planner-cmp-tag same">=</span>${tr("gelijk", "same")}</span></div>`
    : "";
  return `
             <div class="gpx-section" style="padding:0.75rem 0.85rem;">
               <div class="planner-cmp-headbar" style="margin-bottom:0.2rem;">
                 <div class="gpx-section-title" style="margin:0;">🏆 ${tr("Beste vertrekuren voor deze route", "Best departure times for this route")}</div>
                 ${gpxLegendHtml}
               </div>
               <div style="font-size:0.78rem;color:var(--text-muted);margin-bottom:0.55rem;">${tr("De routescore houdt ook rekening met windrichting en daglicht. Droge vertrekuren krijgen voorrang in de rangschikking.", "The route score also accounts for wind direction and daylight. Dry departure times take priority in the ranking.")}</div>
               <div class="planner-cmp-wrap">
                 <table class="planner-cmp-table cols-${gpxPrepared.length}">
                   <thead>
                     <tr>
                       <th class="planner-cmp-lblcol">${tr("Kenmerk", "Metric")}</th>
                       ${gpxPrepared.map(p => {
                         const rankBadge = p.i === 0 ? tr("🏆 Beste optie", "🏆 Best option") : `${tr("Optie", "Option")} #${p.i + 1}`;
                         const warnHtml = p.c.hasThunder
                           ? `<div style="color:var(--err);font-size:0.78rem;font-weight:700;">⛈️ ${tr("Onweer verwacht — niet veilig om te fietsen", "Thunderstorm expected — unsafe to ride")}</div>`
                           : p.c.hasFreezing
                             ? `<div style="color:var(--err);font-size:0.78rem;font-weight:700;">🧊 ${tr("Aanvriezende regen/ijzel verwacht — gevaarlijk glad", "Freezing rain/ice expected — hazardous roads")}</div>`
                             : "";
                         return `<th>
                           <button type="button" class="planner-col-btn ${p.i === 0 ? "is-top" : ""}" data-gpx-dep-idx="${p.c.idx}" aria-pressed="${p.isSel ? "true" : "false"}" aria-label="${escapeHtml(`${rankBadge} ${p.c.dayLbl} ${p.c.depHm}–${p.c.arrHm}, ${tr("Routescore", "Route score")}: ${p.c.routeSc}/100`)}" style="${p.isSel ? "border:2px solid #38bdf8;box-shadow:0 0 0 2px rgba(56,189,248,0.2);" : ""}">
                             <span style="display:flex;align-items:center;justify-content:space-between;gap:0.35rem;width:100%;">
                               <span style="font-size:0.84rem;font-weight:700;color:${p.i === 0 ? "var(--ok)" : "var(--text-muted)"};">${rankBadge}</span>
                               ${p.isSel ? `<span style="background:#38bdf8;color:#0b1220;font-weight:700;font-size:0.72rem;padding:0.1rem 0.42rem;border-radius:999px;">${tr("✓ Actief", "✓ Active")}</span>` : ""}
                             </span>
                             <span style="font-size:0.94rem;font-weight:700;">${escapeHtml(p.c.dayLbl)} ${p.c.depHm}–${p.c.arrHm}</span>
                             ${warnHtml}
                           </button>
                         </th>`;
                       }).join("")}
                     </tr>
                   </thead>
                   <tbody>${gpxRowsHtml}</tbody>
                 </table>
               </div>
               ${adviceHtml}
             </div>`;
}

function renderGpxWindSegmentRowsHtml(
  { quarters, hasElev, defaultWeatherIcon, kmhUnit },
  { tr, trCompass, getQuarterFeel, escapeHtml }
) {
  const fmtSegKm = (m) => { const v = m / 1000; return Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1); };
  return quarters.map((q, qi) => {
    const km0 = fmtSegKm(q.startM);
    const km1 = fmtSegKm(q.endM);
    const feel = getQuarterFeel(q).text;
    const segTempTxt = q.tempC !== null ? `${Math.round(q.tempC)}°C` : "—";
    const hasRain = typeof q.rainMmH === "number" && Number.isFinite(q.rainMmH);
    const segWIcon = hasRain && q.rainMmH >= 0.5 ? "🌧️" : hasRain && q.rainMmH >= 0.1 ? "🌦️" : escapeHtml(q.icon || defaultWeatherIcon || "☁️");
    const segRainTxt = !hasRain ? ` <span style="color:#9ca3af;" title="${tr("Neerslag onbekend", "Rain unknown")}">🌧️?</span>` : q.rainMmH >= 0.1 ? ` <span style="color:#38bdf8;">${q.rainMmH.toFixed(1)} mm</span>` : "";
    return `<tr data-gpx-seg-idx="${qi}" style="cursor:pointer;">
               <td><strong>S${qi + 1}</strong> (${km0}–${km1})</td>
               <td title="${q.windSpd !== null ? `${q.windSpd} ${kmhUnit}` : ""}" style="white-space:nowrap;">${q.hasWind ? `${trCompass(q.windComp)} ${q.windBft} Bft` : "—"}</td>
               <td style="white-space:nowrap;">${q.hasWind || q.tempC !== null || hasRain ? `${segWIcon} ${segTempTxt}${segRainTxt}` : "—"}</td>
               <td style="color:#fca5a5;">${(q.head / 1000).toFixed(1)} km</td>
               <td style="color:#fde68a;">${(q.cross / 1000).toFixed(1)} km</td>
               <td style="color:#86efac;">${(q.tail / 1000).toFixed(1)} km</td>
               <td>${hasElev ? `+${Math.round(q.gain)} m` : "—"}</td>
               <td>${feel}</td>
             </tr>`;
  }).join("");
}

function renderGpxWindDistributionHtml({ wb, avgBft }, { tr }) {
  return wb.hasWindCoverage ? `
                 <div class="gpx-wind-bar">
                   <div style="width:${wb.headPct}%;background:#f87171;" title="${tr("Tegenwind", "Headwind")} ${wb.headPct}%"></div>
                   <div style="width:${wb.crossPct}%;background:#fbbf24;" title="${tr("Zijwind", "Crosswind")} ${wb.crossPct}%"></div>
                   <div style="width:${wb.tailPct}%;background:#4ade80;" title="${tr("Rugwind", "Tailwind")} ${wb.tailPct}%"></div>
                 </div>
                 <div class="gpx-wind-legend">
                   <span>🔴 ${tr("Tegenwind", "Headwind")}: <strong>${wb.headKm.toFixed(1)} km (${wb.headPct}% · ${wb.headBft ?? avgBft} Bft)</strong></span>
                   <span>🟡 ${tr("Zijwind", "Crosswind")}: <strong>${wb.crossKm.toFixed(1)} km (${wb.crossPct}% · ${wb.crossBft ?? avgBft} Bft)</strong></span>
                   <span>🟢 ${tr("Rugwind", "Tailwind")}: <strong>${wb.tailKm.toFixed(1)} km (${wb.tailPct}% · ${wb.tailBft ?? avgBft} Bft)</strong></span>
                   ${wb.unknownKm >= 0.5 ? `<span>⚪ ${tr("Onbekend", "Unknown")}: <strong>${wb.unknownKm.toFixed(1)} km</strong></span>` : ""}
                 </div>` : `<p class="gpx-note" style="margin-top:0;">${tr("❓ Geen windvoorspelling beschikbaar voor deze route", "❓ No wind forecast available for this route")}</p>`;
}

function renderGpxWindAnalysisHtml(
  { wb, avgWindComp, avgWindSpd, avgBft, maxGusts, gpxSegStepKm, hasElev, defaultWeatherIcon, kmhUnit },
  { tr, trCompass, getQuarterFeel, escapeHtml }
) {
  const quarterRows = renderGpxWindSegmentRowsHtml(
    { quarters: wb.quarters, hasElev, defaultWeatherIcon, kmhUnit },
    { tr, trCompass, getQuarterFeel, escapeHtml }
  );
  const windHeaderDetail = (typeof avgWindSpd === "number" && Number.isFinite(avgWindSpd) && avgBft != null)
    ? `${trCompass(avgWindComp)} ${Math.round(avgWindSpd)} ${kmhUnit} (${avgBft} Bft${typeof maxGusts === "number" && Number.isFinite(maxGusts) ? `, ${tr("stoten", "gusts")} ${Math.round(maxGusts)} ${kmhUnit}` : ""})`
    : tr("windgegevens ontbreken", "wind data missing");
  return `<div class="gpx-section">
           <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.35rem 0.6rem;margin-bottom:0.55rem;">
           <div class="gpx-section-title" style="margin-bottom:0;">💨 ${tr("Windanalyse", "Wind Analysis")} · ${windHeaderDetail}</div>
           <div style="display:inline-flex;align-items:center;gap:0.28rem;" aria-label="${tr("Segmentlengte", "Segment length")}">
           ${[5, 10, 20].map(step => `<button type="button" class="planner-pill ${gpxSegStepKm === step ? "active" : ""}" data-gpx-segstep="${step}" style="padding:0.16rem 0.48rem;font-size:0.74rem;border-radius:7px;">${step} km</button>`).join("")}
           </div>
           </div>
           ${renderGpxWindDistributionHtml({ wb, avgBft }, { tr })}
           <div style="overflow-x:auto;">
           <table class="gpx-table">
           <thead>
           <tr>
           <th>${tr("Segment (km)", "Segment (km)")}</th>
           <th>${tr("Wind", "Wind")}</th>
           <th>${tr("Weer", "Weather")}</th>
           <th>${tr("Tegen", "Head")}</th>
           <th>${tr("Zij", "Cross")}</th>
           <th>${tr("Rug", "Tail")}</th>
           <th>${tr("Hm", "Elev")}</th>
           <th>${tr("Gevoel", "Feel")}</th>
           </tr>
           </thead>
           <tbody>${quarterRows}</tbody>
           </table>
           </div>
           </div>`;
}

function renderGpxRouteAlertsHtml(
  { hasThunder, hasFreezing, rainIncomplete, lowSun, rainEnRoute, hasMissingSegmentRain, tempChange },
  { tr }
) {
  const routeAlerts = [];
  if (hasThunder) {
    routeAlerts.push(`<span class="gpx-chip bad">⛈️ ${tr("Onweer verwacht — niet veilig om te fietsen", "Thunderstorm expected — unsafe to ride")}</span>`);
  } else if (hasFreezing) {
    routeAlerts.push(`<span class="gpx-chip bad">🧊 ${tr("Aanvriezende regen/ijzel verwacht — gevaarlijk glad", "Freezing rain/ice expected — hazardous roads")}</span>`);
  }
  if (rainIncomplete) {
    routeAlerts.push(`<span class="gpx-chip warn">⚠️ ${tr("Neerslagvoorspelling onvolledig", "Incomplete precipitation forecast")}</span>`);
  }
  if (lowSun) {
    const glareText = lowSun.contiguousSpan
      ? tr(
        `Laagstaande zon tegen (~${lowSun.glareKm.toFixed(1)} km, km ${lowSun.firstKm}–${lowSun.lastKm}, ${lowSun.compass}) — zonnebril`,
        `Low sun ahead (~${lowSun.glareKm.toFixed(1)} km, km ${lowSun.firstKm}–${lowSun.lastKm}, ${lowSun.compass}) — sunglasses`
      )
      : tr(
        `Laagstaande zon tegen (~${lowSun.glareKm.toFixed(1)} km verspreid, ${lowSun.compass}) — zonnebril`,
        `Low sun ahead (~${lowSun.glareKm.toFixed(1)} km scattered, ${lowSun.compass}) — sunglasses`
      );
    routeAlerts.push(`<span class="gpx-chip warn">☀️ ${glareText}</span>`);
  }
  if (rainEnRoute) {
    routeAlerts.push(`<span class="gpx-chip warn">🌧️ ${tr(
      `Regen onderweg rond km ${rainEnRoute.firstKm}–${rainEnRoute.lastKm} (${rainEnRoute.t0Hm}–${rainEnRoute.t1Hm}, tot ${rainEnRoute.maxR.toFixed(1)} mm/u)`,
      `Rain en route around km ${rainEnRoute.firstKm}–${rainEnRoute.lastKm} (${rainEnRoute.t0Hm}–${rainEnRoute.t1Hm}, up to ${rainEnRoute.maxR.toFixed(1)} mm/h)`
    )}</span>`);
  }
  if (hasMissingSegmentRain) {
    routeAlerts.push(`<span class="gpx-chip warn">⚠️ ${tr(
      "Neerslagvoorspelling onvolledig voor deel van de route",
      "Precipitation forecast incomplete for part of the route"
    )}</span>`);
  }
  if (tempChange) {
    if (tempChange.kind === "cool") {
      routeAlerts.push(`<span class="gpx-chip warn">🌡️ ${tr(
        `Koelt onderweg af: ${Math.round(tempChange.tStart)}°C → ${Math.round(tempChange.tEnd)}°C — neem extra laagje mee`,
        `Cools down en route: ${Math.round(tempChange.tStart)}°C → ${Math.round(tempChange.tEnd)}°C — bring an extra layer`
      )}</span>`);
    } else if (tempChange.kind === "warm") {
      routeAlerts.push(`<span class="gpx-chip ok">☀️ ${tr(
        `Warmt onderweg op: ${Math.round(tempChange.tStart)}°C → ${Math.round(tempChange.tEnd)}°C`,
        `Warms up en route: ${Math.round(tempChange.tStart)}°C → ${Math.round(tempChange.tEnd)}°C`
      )}</span>`);
    }
  }
  return routeAlerts.length ? `<div class="gpx-chips">${routeAlerts.join("")}</div>` : "";
}

function renderGpxGearTipsHtml(gearTips) {
  return `<div class="gpx-chips">
           ${gearTips.map(t => `<span class="gpx-chip">${t}</span>`).join("")}
           </div>`;
}

function renderGpxTimingGearHtml(
  { lightChipCls, lightMsg, startHm, endHmNet, minFeel, routeAlerts, gearTips },
  { tr, escapeHtml }
) {
  return `<div class="gpx-section">
           <div class="gpx-section-title">⏱️ ${tr("Timing, Temperatuur & Kledij", "Timing, Temp & Gear")}</div>
           <div class="gpx-chips" style="margin-top:0;">
           <span class="gpx-chip ${lightChipCls}">${escapeHtml(lightMsg)}</span>
           <span class="gpx-chip">🕒 ${startHm} → ${endHmNet} (${tr("netto", "net")})</span>
           <span class="gpx-chip">🌡️ ${tr("Gevoel", "Feels like")}: ${minFeel !== null ? `${minFeel.toFixed(1)}°C` : "—"}</span>
           </div>
           ${renderGpxRouteAlertsHtml(routeAlerts, { tr })}
           ${renderGpxGearTipsHtml(gearTips)}
           </div>`;
}

function renderGpxMapSectionHtml({ gpxMapStyle }, { tr }) {
  return `<div class="gpx-section">
           <div class="gpx-map-head">
           <div class="gpx-section-title" style="margin-bottom:0;">🗺️ ${tr("Kaart & GPX-track", "Map & GPX track")}</div>
           <button id="gpxMapStyleBtn" type="button" class="gpx-map-toggle">${gpxMapStyle === "dark" ? "🗺️ OSM" : "🌙 Dark"}</button>
           </div>
           <div id="gpxMapWrap" class="gpx-map-wrap"></div>
           </div>`;
}

function renderGpxElevationSectionHtml({ elevSvgHtml, histNote, climbs }, { tr, escapeHtml }) {
  const climbsHtml = Array.isArray(climbs) && climbs.length
    ? `<p class="gpx-note" style="font-size:0.86rem;color:var(--text-muted);">⛰️ ${tr("Steilste klimmetjes", "Steepest climbs")}: ${climbs.slice(0, 4).map(c => `km ${c.km.toFixed(1)} (${c.grad.toFixed(1)}%, +${Math.round(c.gain)} m)`).join(" · ")}</p>`
    : "";
  return `<div class="gpx-section">
           <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.35rem 0.75rem;margin-bottom:0.55rem;">
           <div class="gpx-section-title" style="margin-bottom:0;">⛰️ ${tr("Hoogteprofiel", "Elevation Profile")}</div>
           <div style="display:flex;flex-wrap:wrap;gap:0.25rem 0.65rem;font-size:0.78rem;color:var(--text-muted);">
           <span>🔥 ${tr("Klim + tegenwind", "Climb + headwind")}</span>
           <span>💨 ${tr("Tegenwind", "Headwind")}</span>
           <span>🚀 ${tr("Rugwind", "Tailwind")}</span>
           <span>↔️ ${tr("Zijwind / mix", "Crosswind / mix")}</span>
           </div>
           </div>
           ${elevSvgHtml}
           ${histNote ? `<p class="gpx-note">📊 ${escapeHtml(histNote)}</p>` : ""}
           ${climbsHtml}
           </div>`;
}

function renderGpxSurfaceConsentHtml({ isPrivateHost, gpxSurfaceEnabled }, { tr }) {
  if (!isPrivateHost) return "";
  return `<div class="gpx-section">
             <label style="display:flex;align-items:center;gap:0.5rem;">
               <input type="checkbox" id="gpxSurfaceConsent" ${gpxSurfaceEnabled ? "checked" : ""}>
               ${tr("Wegdekanalyse (routepunten delen met Valhalla)", "Surface analysis (share route points with Valhalla)")}
             </label>
             <p class="gpx-note">${tr("Zonder toestemming worden geen routepunten voor wegdekanalyse verstuurd.", "Without consent, no route points are sent for surface analysis.")}</p>
           </div>`;
}

function renderGpxSurfaceAdviceHtml(params, { tr, formatRainMm, scoreColor, escapeHtml }) {
  if (params.showMudProfile) {
    const muniSummary = params.soilCoverage >= 0.4 && params.hasMunis
      ? `<div class="gpx-chips" style="margin-top:0.5rem;">
                    ${params.loamPct > 0 ? `<span class="gpx-chip ${params.loamPct >= 50 ? "warn" : ""}">🟤 ${tr("Leem", "Loam")}: ${params.loamPct}%</span>` : ""}
                    ${params.sandyLoamPct > 0 ? `<span class="gpx-chip">🟠 ${tr("Zandleem", "Sandy loam")}: ${params.sandyLoamPct}%</span>` : ""}
                    ${params.sandPct > 0 ? `<span class="gpx-chip ok">🟡 ${tr("Zandgrond", "Sandy soil")}: ${params.sandPct}%</span>` : ""}
                  </div>`
      : "";
    return `
               <div class="gpx-section">
                 <div class="gpx-section-title">🟤 ${tr("Ondergrond & Modder", "Surface & Mud")} <span style="font-weight:400;text-transform:none;letter-spacing:0;opacity:0.75;">(${tr("op basis van hoofdlocatie", "based on main location")})</span></div>
                 <div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.45rem 0.75rem;font-size:0.9rem;">
                   <span class="badge" style="background:${params.mudColor || "#a3e635"};color:#111;">${tr("Modder", "Mud")}: ${params.mudSc}/100 · ${escapeHtml(params.mudLbl)}</span>
                   <span style="color:var(--text-muted);">${tr("72u regen", "72h rain")}: <strong style="color:var(--text-primary);">${(params.rain72hMm ?? 0).toFixed(1)} mm</strong></span>
                   <span style="color:var(--text-muted);">${tr("Tijdens rit", "During ride")}: <strong style="color:var(--text-primary);">${formatRainMm(params.rainTotal)}</strong></span>
                 </div>
                 ${muniSummary}
                 <div id="gpxMudRiskBox" data-mud-score="${params.mudSc}">${params.mudRiskHtml}</div>
                 <div id="gpxMudProfileBox">${params.mudProfileHtml}</div>
                 ${params.loamWarn ? `<p class="gpx-note">${params.loamWarn}</p>` : ""}
                 <p class="gpx-note">🛞 ${escapeHtml(params.tireTip)}</p>
               </div>`;
  }
  const pavedBikeNote = params.isOffroad && params.isPavedRoute
    ? `<p class="gpx-note">ℹ️ ${tr(
      `Deze route is <strong>${params.surfOnroadPct}% verhard</strong> — modderprofiel is niet van toepassing; op asfalt telt vooral nat wegdek en opspattend water.`,
      `This route is <strong>${params.surfOnroadPct}% paved</strong> — mud profile does not apply; wet tarmac and road spray are the main factors.`
    )}</p>`
    : (params.gpxAutoRoadNote && params.surfOnroadPct !== null
      ? `<p class="gpx-note">✨ ${tr(
        `Automatisch op <strong>Weg</strong> gezet (${params.surfOnroadPct}% verhard).`,
        `Automatically switched to <strong>Road</strong> (${params.surfOnroadPct}% paved).`
      )}</p>`
      : "");
  return `
               <div class="gpx-section">
                 <div class="gpx-section-title">🛣️ ${tr("Wegdek & Omstandigheden", "Road Surface & Conditions")}</div>
                 <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.45rem 0.75rem;font-size:0.9rem;">
                   <div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.45rem 0.75rem;">
                     <span class="badge" style="background:${scoreColor(params.rideScore)};">${escapeHtml(params.asphaltLabel)}</span>
                     <span style="color:var(--text-muted);">${tr("Neerslag tijdens rit", "Rain during ride")}: <strong style="color:var(--text-primary);">${formatRainMm(params.rainTotal, params.gpxRainComplete)}</strong></span>
                   </div>
                   <div id="gpxSurfaceChips" class="gpx-chips" style="margin-top:0;margin-left:auto;">${params.surfaceChipsHtml}</div>
                 </div>
                 <p class="gpx-note">${escapeHtml(params.asphaltNote || "")}</p>
                 ${pavedBikeNote}
               </div>`;
}

function renderGpxPoisSectionHtml({ midpointKm, poisInnerHtml }, { tr }) {
  if (midpointKm === null || midpointKm === undefined) return "";
  return `<div class="gpx-section">
               <div class="gpx-section-title">☕ ${tr(`Koffie & water rond halverwege (~km ${Math.round(midpointKm)})`, `Coffee & water near midpoint (~km ${Math.round(midpointKm)})`)}</div>
               <div id="gpxPoisBox">${poisInnerHtml}</div>
             </div>`;
}

function renderGpxUpcomingDaysHtml({ dayRows }, { tr, formatRainMm, trCompass, scoreColor, escapeHtml }) {
  if (!Array.isArray(dayRows) || !dayRows.length) return "";
  return `
               <div class="gpx-section">
                 <div class="gpx-section-title">📅 ${tr("Komende dagen voor deze route", "Upcoming days for this route")}</div>
                 <div style="overflow-x:auto;">
                   <table class="gpx-table">
                     <thead>
                       <tr>
                         <th>${tr("Dag", "Day")}</th>
                         <th>${tr("Weer", "Weather")}</th>
                         <th>${tr("Regen", "Rain")}</th>
                         <th>${tr("Wind", "Wind")}</th>
                         <th>${tr("Modder", "Mud")}</th>
                         <th>${tr("Score", "Score")}</th>
                         <th style="text-align:center;">${tr("Advies", "Verdict")}</th>
                       </tr>
                     </thead>
                     <tbody>
                       ${dayRows.map(({ d, sc, dayLbl, isBest }) => {
                         const thumb = sc === null ? "⚠️" : sc >= 75 ? "👍" : "👎";
                         const thumbTitle = sc === null
                           ? tr("Geen passend daglicht-ritvenster voor deze route", "No suitable daylight ride window for this route")
                           : sc >= 75
                             ? tr("Goed tot uitstekend (≥ 75/100)", "Good to excellent (≥ 75/100)")
                             : tr("Minder ideaal (< 75/100)", "Less ideal (< 75/100)");
                         return `<tr style="${isBest ? "background:rgba(74,222,128,0.08);" : ""}">
             <td><strong>${escapeHtml(dayLbl)}</strong>${isBest ? " ⭐" : ""}</td>
             <td>${escapeHtml(d.weather?.icon || "")} ${(typeof d.temp_min_c === "number" && Number.isFinite(d.temp_min_c) && typeof d.temp_max_c === "number" && Number.isFinite(d.temp_max_c)) ? `${d.temp_min_c.toFixed(0)}–${d.temp_max_c.toFixed(0)}°C` : "—"}</td>
             <td>${formatRainMm(d.precip_sum_mm, d.precip_complete !== false)}</td>
             <td>${d.wind_bft ?? 0} Bft ${trCompass(d.depart_compass || "")}</td>
             <td>${d.mud_score ?? 0}</td>
             <td><strong style="color:${sc !== null ? scoreColor(sc) : "var(--text-muted)"};">${sc !== null ? `${sc}/100` : "—"}</strong></td>
             <td style="text-align:center;font-size:1.05rem;" title="${escapeHtml(thumbTitle)}">${thumb}</td>
             </tr>`;
                       }).join("")}
                     </tbody>
                   </table>
                 </div>
               </div>`;
}

function renderGpxModalHtml(sections, { escapeHtml }) {
  return `
             ${sections.toolbarHtml}

             ${sections.privacyDetailsHtml}

             ${sections.controlsHtml}

             ${sections.autoLocNote ? `<div class="gpx-note" style="margin:0 0 0.6rem;padding:0.45rem 0.7rem;border-radius:8px;background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.35);color:var(--text-primary);">${escapeHtml(sections.autoLocNote)}</div>` : ""}
             ${sections.kpisHtml}

           ${sections.departuresHtml}

           ${sections.mapSectionHtml}

           ${sections.elevationSectionHtml}

           ${sections.surfaceConsentHtml}
           <div id="gpxSurfaceBreakdownBox">${sections.surfaceBreakdownHtml}</div>

           <div class="gpx-bottom-grid">
           ${sections.surfaceAdviceHtml}

           ${sections.windAnalysisHtml}

           ${sections.timingGearHtml}

           ${sections.poisSectionHtml}

           ${sections.upcomingDaysHtml}
           </div>
           `;
}

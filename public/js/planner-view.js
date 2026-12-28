// Slimme ritplanner HTML-weergave (knoppen, leegmeldingen en vergelijkingstabel) zonder DOM-toegang.
// Geen afhankelijkheden van DOM, statusbeheer of score-/rangschikkingsberekeningen.

function renderPlannerControlsHtml({ plannerType, plannerDur, plannerWhen, hUnit }, { tr }) {
  const typeOpts = [
    ["offroad", tr("🌲 Offroad / Gravel", "🌲 Offroad / Gravel")],
    ["onroad", tr("🛣️ Onroad / Weg", "🛣️ Onroad / Road")],
    ["best", tr("✨ Beste keuze", "✨ Best choice")]
  ];
  const whenOpts = [
    ["today", tr("Vandaag", "Today")],
    ["tomorrow", tr("Morgen", "Tomorrow")],
    ["day_after", tr("Overmorgen", "Day after tomorrow")],
    ["weekend", tr("Weekend", "Weekend")],
    ["week", tr("5 dagen", "5 days")]
  ];

  return `
             <div class="planner-group">
               <div class="loc-section-lbl" style="margin-top:0;">${tr("Type rit", "Ride type")}</div>
               <div class="planner-pills">
                 ${typeOpts.map(([val, lbl]) => `<button type="button" class="planner-pill ${plannerType === val ? "active" : ""}" data-ptype="${val}">${lbl}</button>`).join("")}
          </div>
        </div>
        <div class="planner-group">
          <div class="loc-section-lbl">${tr("Ritduur", "Duration")}</div>
          <div class="planner-pills">
            ${[1, 2, 3, 4, 5, 6, 7, 8].map(h => `<button type="button" class="planner-pill ${plannerDur === h ? "active" : ""}" data-pdur="${h}">${h}${hUnit}</button>`).join("")}
          </div>
        </div>
        <div class="planner-group" style="margin-bottom:0.2rem;">
          <div class="loc-section-lbl">${tr("Wanneer", "When")}</div>
          <div class="planner-pills">
            ${whenOpts.map(([val, lbl]) => `<button type="button" class="planner-pill ${plannerWhen === val ? "active" : ""}" data-pwhen="${val}">${lbl}</button>`).join("")}
          </div>
        </div>
            `;
}

function renderPlannerEmptyHtml(message, { padded = true } = {}) {
  return padded
    ? `<p class="modal-note" style="padding:0.4rem 0;">${message}</p>`
    : `<p class="modal-note">${message}</p>`;
}

function renderPlannerResultsHtml({ prepared, adviceText, kmhUnit }, { tr, scoreColor, escapeHtml }) {
  const hasMultiple = prepared.length > 1;
  const mkRow = (label, keys, cellsHtml, bestValues = null, prefer = "none") => {
    const allSame = !hasMultiple || keys.every(k => k === keys[0]);
    const cls = hasMultiple ? (allSame ? "is-same" : "is-diff") : "";
    const tag = hasMultiple
      ? (allSame
        ? `<span class="planner-cmp-tag same" title="${tr("Gelijk voor alle opties", "Same across all options")}">=</span>`
        : `<span class="planner-cmp-tag diff" title="${tr("Verschil tussen opties", "Differs between options")}">≠</span>`)
      : "";
    let bestTarget = null;
    if (hasMultiple && !allSame && Array.isArray(bestValues)) {
      const nums = bestValues.filter(v => typeof v === "number" && Number.isFinite(v));
      if (nums.length >= 2) {
        bestTarget = prefer === "min" ? Math.min(...nums) : prefer === "max" ? Math.max(...nums) : null;
      }
    }
    return `<tr class="${cls}">
                 <td class="planner-cmp-lbl">${tag}${escapeHtml(label)}</td>
                 ${cellsHtml.map((html, i) => {
                   const isBest = bestTarget !== null && bestValues[i] === bestTarget;
                   return `<td class="${isBest ? "is-best" : ""}">${html}</td>`;
                 }).join("")}
               </tr>`;
  };

  const rowsHtml = [
    mkRow(
      tr("Score", "Score"),
      prepared.map(p => `${p.opt.effMode}:${p.opt.primaryScore}`),
      prepared.map(p => `<span class="badge" style="background:${scoreColor(p.opt.primaryScore)}">${p.modeIcon} ${p.modeLbl}: ${p.opt.primaryScore}/100</span>`),
      prepared.map(p => p.opt.primaryScore),
      "max"
    ),
    mkRow(
      tr("Temperatuur", "Temperature"),
      prepared.map(p => `${p.opt.weather.icon}|${p.tempStr}`),
      prepared.map(p => `${escapeHtml(p.opt.weather.icon)} <strong>${p.tempStr}</strong>`),
      prepared.map(p => p.tempAvg),
      "max"
    ),
    mkRow(
      tr("Neerslag", "Rain"),
      prepared.map(p => p.rainStr),
      prepared.map(p => `<span title="${p.opt.rainComplete ? "" : tr("Neerslagvoorspelling onvolledig", "Incomplete precipitation forecast")}">🌧️ <strong>${p.rainStr}</strong></span>`),
      prepared.map(p => p.opt.rainTotal),
      "min"
    ),
    mkRow(
      tr("Wind", "Wind"),
      prepared.map(p => `${p.bft}|${p.windSpd}|${p.windDir}`),
      prepared.map(p => (p.bft != null && p.windSpd != null)
        ? `💨 <strong>${p.bft} Bft · ${p.windSpd} ${kmhUnit}</strong><div style="font-size:0.82rem;color:var(--text-muted);">${tr("vertrek", "depart")} ${p.windDir}</div>`
        : `💨 <strong>—</strong><div style="font-size:0.82rem;color:var(--text-muted);">${tr("wind onbekend", "wind unknown")}</div>`),
      prepared.map(p => p.windSpd),
      "min"
    ),
    mkRow(
      tr("Ondergrond", "Surface"),
      prepared.map(p => p.surfKey),
      prepared.map(p => p.surfHtml),
      prepared.map(p => p.surfNum),
      "min"
    ),
    ...(prepared.some(p => p.opt.routeMatch) ? [mkRow(
      tr("Route", "Route"),
      prepared.map(p => p.routeKey),
      prepared.map(p => p.opt.routeMatch
        ? `🚴 <strong>${escapeHtml(p.opt.routeMatch.route.name)}</strong> <span style="color:var(--text-muted);">(${p.opt.routeMatch.route.distance_km} km)</span>`
        : "—")
    )] : []),
  ].join("");

  const legendHtml = hasMultiple
    ? `<div class="planner-cmp-legend"><span><span class="planner-cmp-tag diff">≠</span>${tr("verschil", "differs")}</span><span><span class="planner-cmp-tag same">=</span>${tr("gelijk", "same")}</span></div>`
    : "";

  return `
               <div class="planner-cmp-headbar">
                 <div class="loc-section-lbl" style="margin:0;">${tr("Beste opties (klik op een kolom om te bekijken)", "Best options (click a column to open)")}</div>
                 ${legendHtml}
               </div>
               <div class="planner-cmp-wrap">
                 <table class="planner-cmp-table cols-${prepared.length}">
                   <thead>
                     <tr>
                       <th class="planner-cmp-lblcol">${tr("Kenmerk", "Metric")}</th>
                       ${prepared.map(p => {
                         const rankBadge = p.idx === 0 ? tr("🏆 Beste optie", "🏆 Best option") : `${tr("Optie", "Option")} #${p.idx + 1}`;
                         const warnHtml = p.hasThunder
                           ? `<div style="color:var(--err);font-size:0.78rem;font-weight:700;">⛈️ ${tr("Onweer verwacht — niet veilig om te fietsen", "Thunderstorm expected — unsafe to ride")}</div>`
                           : p.hasFreezing
                             ? `<div style="color:var(--err);font-size:0.78rem;font-weight:700;">🧊 ${tr("Aanvriezende regen/ijzel verwacht — gevaarlijk glad", "Freezing rain/ice expected — hazardous roads")}</div>`
                             : "";
                         return `<th>
                           <button type="button" class="planner-col-btn ${p.idx === 0 ? "is-top" : ""}" data-plan-idx="${p.opt.startIdx}">
                             <span style="font-size:0.84rem;font-weight:700;color:${p.idx === 0 ? "var(--ok)" : "var(--text-muted)"};">${rankBadge}</span>
                             <span style="font-size:0.94rem;font-weight:700;">${escapeHtml(p.dayLbl)} ${p.opt.startHm}–${p.opt.endHm}</span>
                             ${warnHtml}
                           </button>
                         </th>`;
                       }).join("")}
                     </tr>
                   </thead>
                   <tbody>${rowsHtml}</tbody>
                 </table>
               </div>
               <div class="planner-cmp-advice">🏆 ${escapeHtml(adviceText)}</div>
             `;
}

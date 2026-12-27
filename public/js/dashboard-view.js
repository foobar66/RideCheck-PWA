// Hoofddashboard HTML-weergave (fase 10i.1–10i.2: leegmelding, header-meta, status, briefing, beste-fietsmomentbanner, tijdlijn en ritduur).
// Geen afhankelijkheden van DOM, statusbeheer, tijdzone-/scoreberekeningen of eventlisteners.

function renderDashboardEmptyHtml({ tr }) {
  return `<div class="error-box">${tr("Geen voorspellingsdata beschikbaar voor deze locatie.", "No forecast data available for this location.")}</div>`;
}

function renderDashboardHeaderMetaHtml(
  { locName, isActualNow, nowPrefixLbl, nowHm, nowSlot, sunrise, sunset, updatedStr },
  { tr, trWeather, escapeHtml }
) {
  return `
           <span>📍 <strong>${escapeHtml(locName)}</strong> · ${isActualNow ? nowPrefixLbl : `${nowPrefixLbl} ${escapeHtml(nowHm)}`} · ${escapeHtml(nowSlot.weather?.icon || "")} ${escapeHtml(trWeather(nowSlot.weather?.text || ""))} (${(typeof nowSlot.temp_c === "number" && Number.isFinite(nowSlot.temp_c)) ? `${nowSlot.temp_c}°C` : "—"}, ${tr("gevoel", "feels like")} ${(typeof nowSlot.apparent_c === "number" && Number.isFinite(nowSlot.apparent_c)) ? `${nowSlot.apparent_c}°C` : ((typeof nowSlot.temp_c === "number" && Number.isFinite(nowSlot.temp_c)) ? `${nowSlot.temp_c}°C` : "—")})</span>
           <span>☀️ ${escapeHtml(sunrise || "--:--")} – 🌙 ${escapeHtml(sunset || "--:--")} · ${tr("Bijgewerkt", "Updated")}: <strong>${escapeHtml(updatedStr)}</strong></span>
           `;
}

function renderDashboardStatusHtml(
  { isOfflineFallback, isStaleData, hasGeneratedMs, updatedStr },
  { tr, escapeHtml }
) {
  return `${isOfflineFallback ? `
       <div id="offlineForecastBanner" class="error-box" style="margin-bottom:0.65rem;">📡 ${tr("Offline — opgeslagen voorspelling gebruikt (mogelijk verouderd).", "Offline — showing cached forecast (may be outdated).")}</div>
       ` : ""}
        ${isStaleData ? `
       <div style="background:rgba(251,146,60,0.14);border:1px solid rgba(251,146,60,0.45);color:var(--text-primary);border-radius:10px;padding:0.45rem 0.75rem;margin-bottom:0.65rem;font-size:0.82rem;display:flex;align-items:center;justify-content:space-between;gap:0.5rem;">
       <span>⚠️ ${hasGeneratedMs
         ? tr(`Weergegevens mogelijk verouderd (laatst bijgewerkt: ${escapeHtml(updatedStr)})`, `Weather data may be outdated (last updated: ${escapeHtml(updatedStr)})`)
         : tr("Weergegevens mogelijk verouderd (tijdstip onbekend)", "Weather data may be outdated (timestamp unknown)")}</span>
       </div>
       ` : ""}`;
}

function renderDashboardBriefingHtml({ briefingTitle, briefingText }, { escapeHtml }) {
  return briefingText ? `
       <div style="background:linear-gradient(135deg,rgba(96,165,250,0.12),rgba(74,222,128,0.08));border:1px solid rgba(96,165,250,0.35);color:var(--text-primary);border-radius:12px;padding:0.55rem 0.85rem;margin-bottom:0.65rem;font-size:0.88rem;line-height:1.42;">
       <strong style="color:var(--accent);margin-right:0.35rem;">✨ ${briefingTitle}:</strong>${escapeHtml(briefingText)}
       </div>
       ` : "";
}

function renderDashboardBestBannerHtml(
  { primaryBestBanner, hUnit },
  { tr, isWetRainMm, formatRainMm, trCompass }
) {
  return primaryBestBanner.data ? `
       <div class="best-banner">
       <div>
       <strong>${primaryBestBanner.data.title}:</strong> ${primaryBestBanner.data.startHm} – ${primaryBestBanner.data.endHm}
       (<strong>${primaryBestBanner.data.dur}${hUnit}</strong>${primaryBestBanner.data.rainComplete ? (!isWetRainMm(primaryBestBanner.data.rainTotal) ? tr(", droog", ", dry") : `${tr(", niet droog: ", ", not dry: ")}${formatRainMm(primaryBestBanner.data.rainTotal)}`) : tr(", neerslag onvolledig", ", rain incomplete")})
       · 🌲 Offroad ${primaryBestBanner.data.offroad_score} · 🛣️ Onroad ${primaryBestBanner.data.onroad_score} · ${tr("vertrek", "depart")} ${trCompass(primaryBestBanner.data.depart_compass)} · ${(typeof primaryBestBanner.data.temp_c === "number" && Number.isFinite(primaryBestBanner.data.temp_c)) ? `${primaryBestBanner.data.temp_c}°C` : "—"}
       </div>
       <button type="button" class="jump-best-btn" data-best-idx="${primaryBestBanner.data.idx}" data-best-dur="${primaryBestBanner.data.dur}">${tr("Kies dit moment", "Pick this slot")}</button>
       </div>
       ` : `
       <div class="best-banner">
       <div>
       <strong>${primaryBestBanner.title}:</strong>
       ${tr("Geen geschikt fietsmoment binnen daglicht beschikbaar.", "No suitable daylight ride window available.")}
       </div>
       </div>
       `;
}

function renderDashboardCheckPillsHtml({ lightCheck, confidenceCheck, airCheck, pollenCheck }, { escapeHtml }) {
  return `<span style="display:inline-flex;flex-wrap:wrap;align-items:center;gap:0.25rem 0.75rem;font-weight:400;margin-right:auto;">
              <span class="check-pill ${lightCheck.cls}">${lightCheck.text}</span>
              ${confidenceCheck ? `<span class="check-pill ${confidenceCheck.cls}" title="${escapeHtml(confidenceCheck.title)}">${confidenceCheck.text}</span>` : ""}
              ${airCheck ? `<span class="check-pill ${airCheck.cls}">${airCheck.text}</span>` : ""}
              ${pollenCheck ? `<span class="check-pill ${pollenCheck.cls}">${pollenCheck.text}</span>` : ""}
            </span>`;
}

function renderDashboardDurationHtml({ rideHours, hUnit, isPartialSelected, durLabel }, { tr }) {
  return `<span class="dur-group">
              <label for="durSelect" style="font-size:0.78rem;color:var(--text-muted);font-weight:400;">${tr("Ritduur:", "Duration:")}</label>
              <select id="durSelect" class="dur-select" aria-label="${tr("Ritduur", "Ride duration")}">
                ${[1, 2, 3, 4, 5, 6, 7, 8].map(h => `<option value="${h}" ${rideHours === h ? "selected" : ""}>${h}${hUnit}</option>`).join("")}
              </select>
              ${isPartialSelected ? `<span class="slot-partial-tag" style="font-size:0.72rem;" title="${tr("Er zijn minder voorspellingsuren over dan de gekozen ritduur.", "Fewer forecast hours remain than the selected ride duration.")}">(${durLabel})</span>` : ""}
            </span>`;
}

function renderDashboardSlotHtml(
  {
    idx, dayLbl, hm, isNewDay, showDaySep, isSelectedSlot,
    isPartialSlot, slotDurLbl, windTip, weatherIcon, tempC, sOff, sOn
  },
  { tr, scoreColor, escapeHtml }
) {
  const partialNote = isPartialSlot
    ? tr(` — onvolledig venster (${slotDurLbl})`, ` — incomplete window (${slotDurLbl})`)
    : "";
  const daySepParts = dayLbl.split(" ");
  const daySepHtml = daySepParts.length > 1
    ? `<span>${escapeHtml(daySepParts[0])}</span><span class="slot-day-sub">${escapeHtml(daySepParts.slice(1).join(" "))}</span>`
    : `<span>${escapeHtml(dayLbl)}</span>`;
  const tempAria = (typeof tempC === "number" && Number.isFinite(tempC)) ? `${Math.round(tempC)}°C` : "";
  const offAria = `${tr("Offroad", "Offroad")} ${sOff !== null ? `${sOff}/100` : tr("onvolledig", "incomplete")}`;
  const onAria = `${tr("Onroad", "Onroad")} ${sOn !== null ? `${sOn}/100` : tr("onvolledig", "incomplete")}`;
  const slotAriaLabel = `${dayLbl} ${hm}${tempAria ? `, ${tempAria}` : ""}, ${offAria}, ${onAria}${partialNote}`;
  return `${showDaySep ? `<div class="slot-day-sep ${isNewDay ? "with-line" : ""}" aria-hidden="true">${daySepHtml}</div>` : ""}
       <button type="button" class="slot-btn ${isSelectedSlot ? "active" : ""} ${isPartialSlot ? "slot-partial" : ""}" data-idx="${idx}" aria-pressed="${isSelectedSlot ? "true" : "false"}" aria-label="${escapeHtml(slotAriaLabel)}" title="${escapeHtml(`${dayLbl} ${hm} · ${windTip}`)}">
       <span class="slot-time">${hm}</span>
       <span>${escapeHtml(weatherIcon)} ${(typeof tempC === "number" && Number.isFinite(tempC)) ? `${Math.round(tempC)}°` : "—"}</span>
       <span class="slot-scores">
       <span class="slot-score ${isPartialSlot ? "partial" : ""}" style="background:${scoreColor(sOff)}" title="${tr("Offroad ritscore", "Offroad ride score")} (${slotDurLbl}): ${sOff !== null ? `${sOff}/100` : tr("onvolledig", "incomplete")}${partialNote}">${sOff ?? "—"}</span>
       <span class="slot-score ${isPartialSlot ? "partial" : ""}" style="background:${scoreColor(sOn)}" title="${tr("Onroad ritscore", "Onroad ride score")} (${slotDurLbl}): ${sOn !== null ? `${sOn}/100` : tr("onvolledig", "incomplete")}${partialNote}">${sOn ?? "—"}</span>
       </span>
       ${isPartialSlot ? `<span class="slot-partial-tag" title="${tr("Onvolledig ritvenster aan het einde van de voorspelling", "Incomplete ride window at the end of the forecast")}">${slotDurLbl}</span>` : ""}
       </button>
       `;
}

function renderDashboardTimelineHtml({ timelineSlots }, { tr, scoreColor, escapeHtml }) {
  return `<div class="slot-bar" id="slotBar">
            ${timelineSlots.length ? timelineSlots.map(item => renderDashboardSlotHtml(item, { tr, scoreColor, escapeHtml })).join("") : `<div style="padding:0.55rem 0.75rem;color:var(--text-muted);font-size:0.84rem;">${tr("Geen toekomstige vertrekuren meer in deze voorspelling. Vernieuw zodra je weer verbinding hebt.", "No upcoming departure times remain in this forecast. Refresh once you are back online.")}</div>`}
          </div>`;
}

function renderDashboardRideControlsHtml(
  { checks, rideHours, hUnit, isPartialSelected, durLabel, timelineSlots },
  { tr, scoreColor, escapeHtml }
) {
  return `<section class="card">
          <h2>
            <span>${tr("Vertrekuur &amp; ritduur", "Start time &amp; duration")}</span>
            ${renderDashboardCheckPillsHtml(checks, { escapeHtml })}
            ${renderDashboardDurationHtml({ rideHours, hUnit, isPartialSelected, durLabel }, { tr })}
          </h2>
          ${renderDashboardTimelineHtml({ timelineSlots }, { tr, scoreColor, escapeHtml })}
        </section>`;
}

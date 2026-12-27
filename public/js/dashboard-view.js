// Hoofddashboard HTML-weergave (fase 10i.1: leegmelding, header-meta, offline-/verouderd-status, briefing en beste-fietsmomentbanner).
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

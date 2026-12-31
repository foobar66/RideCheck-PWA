// Hoofddashboard HTML-weergave (fase 10i.1–10i.4: volledige presentatie en samenstelling van het hoofddashboard).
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
  { tr, isWetRainMm, formatRainMm, trCompass, trWeather, escapeHtml }
) {
  if (!primaryBestBanner.data) {
    return `
       <div class="best-banner">
       <div>
       <strong>${primaryBestBanner.title}:</strong>
       ${tr("Geen geschikt fietsmoment binnen daglicht beschikbaar.", "No suitable daylight ride window available.")}
       </div>
       </div>
       `;
  }
  const bestW = primaryBestBanner.data.weather;
  const bestWeatherBase = bestW && bestW.text
    ? (typeof trWeather === "function" ? trWeather(bestW.text) : bestW.text)
    : "";
  const bestWeatherTxt = (bestW && bestW.text === "Kans op motregen" && typeof bestW.drizzle_prob === "number" && Number.isFinite(bestW.drizzle_prob))
    ? `${bestWeatherBase} (${Math.round(bestW.drizzle_prob)}%)`
    : bestWeatherBase;
  const bestWeatherLabel = [bestW && bestW.icon ? bestW.icon : "", bestWeatherTxt].filter(Boolean).join(" ").trim();
  const bestWeatherSeg = bestWeatherLabel
    ? ` · ${typeof escapeHtml === "function" ? escapeHtml(bestWeatherLabel) : bestWeatherLabel}`
    : "";
  return `
       <div class="best-banner">
       <div>
       <strong>${primaryBestBanner.data.title}:</strong> ${primaryBestBanner.data.startHm} – ${primaryBestBanner.data.endHm}
       (<strong>${primaryBestBanner.data.dur}${hUnit}</strong>${primaryBestBanner.data.rainComplete ? (!isWetRainMm(primaryBestBanner.data.rainTotal) ? tr(", droog", ", dry") : `${tr(", niet droog: ", ", not dry: ")}${formatRainMm(primaryBestBanner.data.rainTotal)}`) : tr(", neerslag onvolledig", ", rain incomplete")})${bestWeatherSeg}
       · 🌲 Offroad ${primaryBestBanner.data.offroad_score} · 🛣️ Onroad ${primaryBestBanner.data.onroad_score} · ${tr("vertrek", "depart")} ${trCompass(primaryBestBanner.data.depart_compass)} · ${(typeof primaryBestBanner.data.temp_c === "number" && Number.isFinite(primaryBestBanner.data.temp_c)) ? `${primaryBestBanner.data.temp_c}°C` : "—"}
       </div>
       <button type="button" class="jump-best-btn" data-best-idx="${primaryBestBanner.data.idx}" data-best-dur="${primaryBestBanner.data.dur}">${tr("Kies dit moment", "Pick this slot")}</button>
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
  const iconHint = tr("klik rechts om te zien waarom dit icoon wordt getoond", "right-click to see why this icon is shown");
  const slotAriaLabel = `${dayLbl} ${hm}${tempAria ? `, ${tempAria}` : ""}, ${offAria}, ${onAria}${partialNote}`;
  return `${showDaySep ? `<div class="slot-day-sep ${isNewDay ? "with-line" : ""}" aria-hidden="true">${daySepHtml}</div>` : ""}
       <button type="button" class="slot-btn ${isSelectedSlot ? "active" : ""} ${isPartialSlot ? "slot-partial" : ""}" data-idx="${idx}" aria-pressed="${isSelectedSlot ? "true" : "false"}" aria-label="${escapeHtml(slotAriaLabel)}" title="${escapeHtml(`${dayLbl} ${hm} · ${windTip}, ${iconHint}`)}">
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

function renderDashboardAirQualityHtml(
  { rideAq, isLight },
  { tr, trEaqi, trPollenLvl, trPollenName, aqLevelColor, pm25Label, pm10Label, ozoneLabel, pollenLevelColor, escapeHtml }
) {
  if (!rideAq) return { statBoxesHtml: "", panelsHtml: "" };
  const lightEaqiColor = isLight
    ? { "#4ade80": "#166534", "#a3e635": "#3f6212", "#facc15": "#854d0e", "#fb923c": "#9a3412", "#f87171": "#991b1b" }[rideAq.eaqi_color]
    : null;
  const statBoxesHtml = `
                <div class="stat-box">
                  <div class="stat-label">
                    <button type="button" class="subtle-link-btn aq-toggle-btn" data-aq-panel="aqAirPanel" aria-expanded="false" style="font-size:inherit;text-transform:uppercase;letter-spacing:0.03em;">${tr("Luchtkwaliteit", "Air quality")}</button>
                  </div>
                  <div class="stat-value"><span style="color:${escapeHtml(lightEaqiColor || rideAq.eaqi_color)}">${escapeHtml(trEaqi(rideAq.eaqi_label))}</span> <span style="font-size:0.78rem;font-weight:500;color:var(--text-muted);">(EAQI ${rideAq.eaqi ?? "—"})</span></div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">
                    <button type="button" class="subtle-link-btn aq-toggle-btn" data-aq-panel="aqPollenPanel" aria-expanded="false" style="font-size:inherit;text-transform:uppercase;letter-spacing:0.03em;">${tr("Pollen", "Pollen")}</button>
                  </div>
                  <div class="stat-value"><span style="color:${escapeHtml(rideAq.pollen_color)}">${escapeHtml(trPollenLvl(rideAq.pollen_label))}${rideAq.pollen_dominant ? ` (${escapeHtml(trPollenName(rideAq.pollen_dominant))})` : ""}</span></div>
                </div>
                `;
  const panelsHtml = `
       <div id="aqAirPanel" hidden style="margin-top:0.45rem;padding-top:0.45rem;border-top:1px solid rgba(255,255,255,0.08);font-size:0.82rem;color:var(--text-muted);">
         <div style="display:flex;flex-wrap:wrap;gap:0.25rem 0.9rem;align-items:center;">
           <span style="font-weight:600;color:var(--text-secondary);">🌬️ ${tr("Luchtkwaliteit", "Air quality")}:</span>
           <span class="stat-chip ${!Number.isFinite(rideAq.pm2_5) ? "is-zero" : ""}" title="PM2.5: ${rideAq.pm2_5 ?? "—"} µg/m³"><i class="chip-dot" style="background:${aqLevelColor(rideAq.pm2_5, 10, 20, 25)}"></i>${tr("Fijnstof", "Fine dust")}: <strong>${pm25Label(rideAq.pm2_5)}</strong></span>
           <span class="stat-chip ${!Number.isFinite(rideAq.pm10) ? "is-zero" : ""}" title="PM10: ${rideAq.pm10 ?? "—"} µg/m³"><i class="chip-dot" style="background:${aqLevelColor(rideAq.pm10, 20, 40, 50)}"></i>${tr("Grof stof", "Coarse dust")}: <strong>${pm10Label(rideAq.pm10)}</strong></span>
           <span class="stat-chip ${!Number.isFinite(rideAq.ozone) ? "is-zero" : ""}" title="${tr("Ozon", "Ozone")}: ${Number.isFinite(rideAq.ozone) ? Math.round(rideAq.ozone) : "—"} µg/m³"><i class="chip-dot" style="background:${aqLevelColor(rideAq.ozone, 50, 100, 130)}"></i>${tr("Ozon", "Ozone")}: <strong>${ozoneLabel(rideAq.ozone)}</strong></span>
         </div>
       </div>
       <div id="aqPollenPanel" hidden style="margin-top:0.45rem;padding-top:0.45rem;border-top:1px solid rgba(255,255,255,0.08);font-size:0.82rem;color:var(--text-muted);">
         <div style="display:flex;flex-wrap:wrap;gap:0.25rem 0.9rem;align-items:center;">
           <span style="font-weight:600;color:var(--text-secondary);">🌿 ${tr("Pollen", "Pollen")}:</span>
           ${[
             [tr("Gras", "Grass"), rideAq.pollen.grass],
             [tr("Berk", "Birch"), rideAq.pollen.birch],
             [tr("Els", "Alder"), rideAq.pollen.alder],
             [tr("Bijv.", "Mugw."), rideAq.pollen.mugwort],
             [tr("Ambr.", "Ragw."), rideAq.pollen.ragweed]
           ].map(([lbl, val]) => `<span class="stat-chip ${!Number.isFinite(val) || val <= 0 ? "is-zero" : ""}" title="${lbl}: ${val ?? "—"} /m³"><i class="chip-dot" style="background:${pollenLevelColor(val)}"></i>${lbl}: <strong>${val ?? "—"}</strong></span>`).join("")}
         </div>
       </div>
       `;
  return { statBoxesHtml, panelsHtml };
}

function renderDashboardRainHtml(
  {
    rainAhead, rainAheadTotal, rainAheadSpan, rainAheadComplete, maxRain, rainAheadIcon,
    hm, hUnit, kmiObs, rideRainTotal, rideRainComplete, hasDrizzleHint, drizzleProb, isEn
  },
  { tr, formatRainMm, escapeHtml }
) {
  const drizzleProbSuffix = (typeof drizzleProb === "number" && Number.isFinite(drizzleProb) && drizzleProb > 0)
    ? ` (${Math.round(drizzleProb)}%)`
    : "";
  return `<div class="card-subpanel">
                  <h2 style="margin-bottom:0.25rem;align-items:flex-start;flex-wrap:nowrap;gap:0.5rem;">
                    <span style="display:flex;flex-direction:column;gap:0.15rem;min-width:0;">
                      <span>${rainAheadTotal >= 1.5 ? "🌧️" : rainAheadTotal >= 0.2 ? "🌦️" : escapeHtml(rainAheadIcon)} ${tr("Neerslag", "Rain")} (+${rainAheadSpan}${hUnit} ${tr("vanaf", "from")} ${hm})${rainAheadComplete ? "" : ` · ${tr("onvolledig", "incomplete")}`}</span>
                      <span style="display:inline-flex;align-items:center;gap:0.35rem;flex-wrap:wrap;font-size:0.75rem;font-weight:500;color:var(--text-muted);text-transform:none;letter-spacing:0;">
                        ${kmiObs?.station ? `<span title="${escapeHtml(tr(`KMI-grondmeting (${kmiObs.station}): ${kmiObs.precip_24h_mm ?? 0} mm/24u`, `RMI ground station (${kmiObs.station}): ${kmiObs.precip_24h_mm ?? 0} mm/24h`))}" style="opacity:0.85;">${tr("KMI", "RMI")} ${escapeHtml(kmiObs.station)} ${tr("weerstation", "weather station")} ·</span>` : ""}
                        <button id="rainModelsBtn" type="button" class="subtle-link-btn">${tr("Modellen & radar", "Models & radar")} ↗</button>
                      </span>
                    </span>
                    <span style="display:flex;flex-direction:column;align-items:flex-end;gap:0.18rem;flex-shrink:0;">
                      <span class="badge" style="background:#60a5fa;text-transform:none;white-space:nowrap;" title="${rideRainComplete ? "" : tr("Neerslagvoorspelling onvolledig", "Incomplete precipitation forecast")}">${tr("Rit", "Ride")}: ${formatRainMm(rideRainTotal, rideRainComplete)}</span>
                      ${hasDrizzleHint ? `<span style="font-size:0.74rem;font-weight:500;color:#93c5fd;text-transform:none;letter-spacing:0;white-space:nowrap;">🌦️ ${tr("Mogelijk motregen", "Possible drizzle")}${drizzleProbSuffix}</span>` : ""}
                    </span>
                  </h2>
                  <div class="rain-bars" style="grid-template-columns: repeat(${Math.max(1, rainAhead.length)}, minmax(0, 1fr));">
                    ${rainAhead.map(b => {
                      const pct = b.mm === null ? 5 : Math.max(5, Math.round((b.mm / maxRain) * 100));
                      const col = b.mm === null ? "#6b7280" : b.mm >= 2 ? "#f87171" : b.mm >= 0.8 ? "#facc15" : b.mm > 0 ? "#38bdf8" : "var(--border)";
                      const shortLbl = isEn ? b.short.replace(/u/g, "h") : b.short;
                      const mmTitle = b.mm === null ? tr("onbekend", "unknown") : `${b.mm} mm`;
                      const mmVal = b.mm === null ? "—" : (b.mm > 0 ? b.mm : "0");
                      return `
       <div class="rain-col ${b.inRide ? "in-ride" : ""}" title="${b.inRide ? tr("Tijdens rit · ", "During ride · ") : ""}${b.label}: ${mmTitle}">
       <div class="rain-val">${mmVal}</div>
       <div class="rain-bar" style="height:${pct}%;background:${col}"></div>
       <div class="rain-lbl">${shortLbl}</div>
       </div>
       `;
                    }).join("")}
                  </div>
                </div>`;
}

function renderDashboardMudTrendHtml({ mudTrend }, { tr, mudColor, escapeHtml }) {
  if (!mudTrend || !Array.isArray(mudTrend.days) || !mudTrend.days.length) return "";
  const mt = mudTrend;
  const n = mt.days.length;
  const w = 320, h = 72, padX = 24, yTop = 10, yBot = 50;
  const xAt = (i) => n === 1 ? w / 2 : padX + (i / (n - 1)) * (w - 2 * padX);
  const yAt = (sc) => yBot - (Math.max(0, Math.min(100, sc)) / 100) * (yBot - yTop);
  const pts = mt.days.map((d, i) => ({ ...d, x: xAt(i), y: yAt(d.score), col: mudColor(d.score) }));
  const polyPts = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaPts = `${pts[0].x.toFixed(1)},${yBot} ${polyPts} ${pts[pts.length - 1].x.toFixed(1)},${yBot}`;
  const gradStops = pts.map((p, i) => {
    const pct = n === 1 ? 0 : Math.round((i / (n - 1)) * 100);
    return `<stop offset="${pct}%" stop-color="${p.col}"/>`;
  }).join("");
  return `
       <div class="card-subpanel">
       <h2 style="margin-bottom:0.25rem;align-items:flex-start;">
       <span style="display:flex;flex-direction:column;gap:0.15rem;">
         <span>${mt.trendIcon} ${tr("Moddertrend", "Mud trend")}</span>
         ${mt.tonightRain >= 0.2 ? `<span style="font-size:0.75rem;font-weight:500;color:var(--text-muted);text-transform:none;letter-spacing:0;">🌧️ ${tr("Vannacht", "Tonight")}: ${mt.tonightRain} mm</span>` : ""}
       </span>
       <span class="badge" style="background:#60a5fa;text-transform:none;">${escapeHtml(mt.trendText)}</span>
       </h2>
       <div style="margin:0.15rem 0 0.35rem;">
       <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:72px;display:block;overflow:visible;" role="img" aria-label="${tr("Moddertrend grafiek", "Mud trend chart")}">
       <defs>
       <linearGradient id="mudLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">${gradStops}</linearGradient>
       <linearGradient id="mudAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
       <stop offset="0%" stop-color="#a3e635" stop-opacity="0.22"/>
       <stop offset="100%" stop-color="#a3e635" stop-opacity="0.0"/>
       </linearGradient>
       </defs>
       <line x1="${padX - 8}" y1="${yTop}" x2="${w - padX + 8}" y2="${yTop}" stroke="rgba(255,255,255,0.06)" stroke-dasharray="2,3"/>
       <line x1="${padX - 8}" y1="${(yTop + yBot) / 2}" x2="${w - padX + 8}" y2="${(yTop + yBot) / 2}" stroke="rgba(255,255,255,0.08)" stroke-dasharray="2,3"/>
       <line x1="${padX - 8}" y1="${yBot}" x2="${w - padX + 8}" y2="${yBot}" stroke="rgba(255,255,255,0.14)"/>
       ${n > 1 ? `<polygon points="${areaPts}" fill="url(#mudAreaGrad)"/>
           <polyline points="${polyPts}" fill="none" stroke="url(#mudLineGrad)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
       ${pts.map(p => `
             <g>
               <title>${escapeHtml(p.label)} (${p.date}): ${p.score}/100</title>
               <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${p.col}" stroke="var(--bg-card)" stroke-width="1.5"/>
               <text x="${p.x.toFixed(1)}" y="${h - 4}" text-anchor="middle" font-size="10.5" font-family="inherit">
                 <tspan fill="var(--text-muted)">${escapeHtml(p.shortDay)} </tspan><tspan fill="${p.col}" font-weight="700">${p.score}</tspan>
               </text>
             </g>
       `).join("")}
       </svg>
       </div>
       <div class="stat-chips" style="justify-content:center;">
       ${mt.surfaces.map(sf => `
                      <span class="stat-chip"><i class="chip-dot" style="background:${mudColor(sf.score)}"></i>${escapeHtml(sf.label)} <strong>${sf.score}</strong></span>
       `).join("")}
       </div>
       ${mt.advice ? `<p class="advice-text" style="margin:0.35rem 0 0;font-size:0.78rem;">${escapeHtml(mt.advice)}</p>` : ""}
       </div>`;
}

function renderDashboardWeatherHtml(
  { rideWeather, durLabel, rideTempLbl, minApparent, maxUv, rideAvgHum, mudView, airQuality, rainHtml, mudTrendHtml },
  { tr, trWeather, uvColor, uvLabel, escapeHtml }
) {
  const rideWeatherBase = trWeather(rideWeather.text);
  const rideWeatherTxt = (rideWeather && rideWeather.text === "Kans op motregen" && typeof rideWeather.drizzle_prob === "number" && Number.isFinite(rideWeather.drizzle_prob))
    ? `${rideWeatherBase} (${Math.round(rideWeather.drizzle_prob)}%)`
    : rideWeatherBase;
  return `<section class="card">
              <h2 style="margin-bottom:0.45rem;">
                <span>${escapeHtml(rideWeather.icon)} ${tr("Verwachtingen tijdens je rit", "Forecast during your ride")} (${durLabel})</span>
                <span class="badge" style="background:#60a5fa">${escapeHtml(rideWeatherTxt)} · ${rideTempLbl}</span>
              </h2>
              <div class="shared-stats">
                <div class="stat-box">
                  <div class="stat-label">${tr("Gevoelstemp.", "Feels like")}</div>
                  <div class="stat-value">${minApparent !== null ? `${minApparent.toFixed(1)}°C` : "—"}</div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">${tr("UV-index (max)", "UV index (max)")}</div>
                  <div class="stat-value">${maxUv.toFixed(1)} <span style="color:${uvColor(maxUv)}">(${uvLabel(maxUv)})</span></div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">${tr("Vochtigheid", "Humidity")}</div>
                  <div class="stat-value">${typeof rideAvgHum === "number" && Number.isFinite(rideAvgHum) ? `${rideAvgHum}%` : "—"}</div>
                </div>
                <div class="stat-box" title="${mudView.soil_data_complete === false ? tr("Bodemvochtgegevens ontbreken of onvolledig (geschatte waarde)", "Soil moisture data incomplete (estimated fallback)") : ""}">
                  <div class="stat-label">${tr("Bodemvocht", "Soil moisture")}</div>
                  <div class="stat-value">${mudView.soil_data_complete === false ? "~" : ""}${Math.round(mudView.soil_moisture * 100)}%${mudView.soil_data_complete === false ? ` <span style="font-size:0.74rem;font-weight:500;color:#f59e0b;">(${tr("schatting", "est.")})</span>` : ""}</div>
                </div>
                ${airQuality.statBoxesHtml}
              </div>
              ${airQuality.panelsHtml}

              <!-- NEERSLAG & MODDERTREND GEÏNTEGREERD IN DEZELFDE KAART -->
              <div class="card-subpair">
                ${rainHtml}

                ${mudTrendHtml}
              </div>
            </section>`;
}

function renderDashboardScoresHtml(
  { offroadScore, onroadScore, durLabel, mudView, mudTr, offroadExplanation, asphalt, onroadExplanation },
  { tr, scoreColor, scoreLabel, escapeHtml }
) {
  return `<section class="card">
              <div class="card-subpair flush">
                <div class="card-subpanel">
                  <h2>
                    <span style="display:inline-flex;align-items:center;gap:0.45rem;"><span>🌲 Offroad</span><button id="offroadInfoBtn" type="button" class="subtle-link-btn">${tr("Uitleg", "How it's scored")} ↗</button></span>
                    <span class="badge" style="background:${escapeHtml(mudView.color)}">${escapeHtml(mudTr.label)}</span>
                  </h2>
                  <div class="big-score">${offroadScore !== null ? offroadScore : "—"}<span>${offroadScore !== null ? ` / 100` : ""} (${durLabel}) · <strong style="color:${scoreColor(offroadScore)};font-weight:700;">${scoreLabel(offroadScore)}</strong></span></div>
                  <div class="meter-track">
                    <div class="meter-fill" style="width:${offroadScore ?? 0}%;background:${scoreColor(offroadScore)};"></div>
                  </div>
                  <div class="sub-metric">${tr("Modder-index", "Mud index")}: <strong style="color:${escapeHtml(mudView.color)}">${mudView.score}/100</strong></div>
                  <p class="advice-text" style="margin-bottom:0;">${escapeHtml(offroadExplanation)}</p>
                </div>

                <div class="card-subpanel">
                  <h2>
                    <span style="display:inline-flex;align-items:center;gap:0.45rem;"><span>🛣️ Onroad</span><button id="onroadInfoBtn" type="button" class="subtle-link-btn">${tr("Uitleg", "How it's scored")} ↗</button></span>
                    <span class="badge" style="background:${asphalt.color}">${asphalt.label}</span>
                  </h2>
                  <div class="big-score">${onroadScore !== null ? onroadScore : "—"}<span>${onroadScore !== null ? ` / 100` : ""} (${durLabel}) · <strong style="color:${scoreColor(onroadScore)};font-weight:700;">${scoreLabel(onroadScore)}</strong></span></div>
                  <div class="meter-track">
                    <div class="meter-fill" style="width:${onroadScore ?? 0}%;background:${scoreColor(onroadScore)};"></div>
                  </div>
                  <div class="sub-metric">${tr("Wegdek", "Road surface")}: <strong style="color:${asphalt.color}">${asphalt.label}</strong></div>
                  <p class="advice-text" style="margin-bottom:0;">${escapeHtml(onroadExplanation)}</p>
                </div>
              </div>
            </section>`;
}

function renderDashboardRouteSuggestionsHtml(
  { hasGarminRoutes, rideHours, hUnit, departCompass, suggestedOffroad, suggestedOnroad },
  { tr, trCompass, escapeHtml }
) {
  if (!hasGarminRoutes) return "";
  return `
       <details class="aq-details" style="margin-top:0.65rem;padding-top:0.65rem;">
       <summary class="aq-summary">
       <span>🗺️ ${tr("Routesuggestie uit Garmin", "Garmin route suggestion")} <span style="color:var(--text-muted);">(${rideHours}${hUnit} · ${trCompass(departCompass)})</span></span>
       <span class="aq-summary-toggle">${tr("Details", "Details")}</span>
       </summary>
       <div style="display:flex;flex-direction:column;gap:0.45rem;margin-top:0.55rem;">
       <div class="stat-box" style="display:flex;flex-direction:column;gap:1px;">
       <div class="stat-label">🌲 Offroad (Gravel ~${rideHours * 21} / MTB ~${rideHours * 17} km)</div>
         ${suggestedOffroad ? `
               <div style="font-size:0.86rem;line-height:1.3;">
                 <a href="#gpx-check" class="gpx-suggest-link" data-gpx-id="${escapeHtml(String(suggestedOffroad.route.id))}" data-gpx-bike="${escapeHtml(suggestedOffroad.route.type === "mtb" ? "mtb" : "gravel")}" data-gpx-name="${escapeHtml(suggestedOffroad.route.name)}" title="${tr("Open GPX Check voor deze rit", "Open GPX Check for this ride")}" style="color:var(--ok);font-weight:700;text-decoration:none;">🗺️ ${escapeHtml(suggestedOffroad.route.name)}</a>
                 <span style="font-size:0.74rem;color:var(--text-muted);">(${suggestedOffroad.route.type === "gravel" ? "Gravel" : "MTB"} · ${suggestedOffroad.route.distance_km} km · ${suggestedOffroad.route.elevation_m} ${tr("hm", "m elev.")} · ${tr("richting", "heading")} ${trCompass(suggestedOffroad.route.depart_compass)})</span>
               </div>
         ` : `<div style="font-size:0.78rem;color:var(--text-muted);">${tr(`Geen passende route (±10% afstand / richting ${departCompass})`, `No matching route (±10% distance / heading ${trCompass(departCompass)})`)}</div>`}
         </div>
         <div class="stat-box" style="display:flex;flex-direction:column;gap:1px;">
         <div class="stat-label">🛣️ Onroad (${tr("Weg", "Road")} ~${rideHours * 25} km)</div>
         ${suggestedOnroad ? `
               <div style="font-size:0.86rem;line-height:1.3;">
                 <a href="#gpx-check" class="gpx-suggest-link" data-gpx-id="${escapeHtml(String(suggestedOnroad.route.id))}" data-gpx-bike="road" data-gpx-name="${escapeHtml(suggestedOnroad.route.name)}" title="${tr("Open GPX Check voor deze rit", "Open GPX Check for this ride")}" style="color:var(--accent);font-weight:700;text-decoration:none;">🗺️ ${escapeHtml(suggestedOnroad.route.name)}</a>
                 <span style="font-size:0.74rem;color:var(--text-muted);">(${tr("Weg", "Road")} · ${suggestedOnroad.route.distance_km} km · ${suggestedOnroad.route.elevation_m} ${tr("hm", "m elev.")} · ${tr("richting", "heading")} ${trCompass(suggestedOnroad.route.depart_compass)})</span>
               </div>
         ` : `<div style="font-size:0.78rem;color:var(--text-muted);">${tr(`Geen passende route (±10% afstand / richting ${departCompass})`, `No matching route (±10% distance / heading ${trCompass(departCompass)})`)}</div>`}
         </div>
         </div>
         </details>
         `;
}

function renderDashboardWindHtml(
  { wind, rideHours, hUnit, kmhUnit, compassSvgHtml, beaufortName, severeCheck, chillCheck, weatherPrefsEval, routeSuggestionsHtml },
  { tr, trCompass, kmhToBft, escapeHtml }
) {
  const maxGust = wind.max_gust_kmh ?? wind.gusts_kmh;
  const hasStartSpeed = typeof wind.speed_kmh === "number" && Number.isFinite(wind.speed_kmh) && wind.bft != null;
  const hasStartGust = typeof wind.gusts_kmh === "number" && Number.isFinite(wind.gusts_kmh);
  const hasRetSpeed = typeof wind.return_speed_kmh === "number" && Number.isFinite(wind.return_speed_kmh) && wind.return_bft != null;
  const hasRetGust = typeof wind.return_gusts_kmh === "number" && Number.isFinite(wind.return_gusts_kmh);
  const windBadgeTxt = hasStartSpeed
    ? `${trCompass(wind.from_compass)} · ${wind.bft} Bft · ${wind.speed_kmh} ${kmhUnit}`
    : `${trCompass(wind.from_compass)} · —`;
  const prefsAlertHtml = weatherPrefsEval.insufficient
    ? `<div class="alert-note">⚠️ ${tr("Onvoldoende gegevens om je weergrenzen te beoordelen", "Insufficient data to evaluate your weather limits")}</div>`
    : weatherPrefsEval.ok
      ? `<div class="alert-note" style="background:rgba(34,197,94,0.12);border-color:rgba(34,197,94,0.35);color:#166534;">✓ ${tr("Binnen jouw weergrenzen", "Within your weather limits")}</div>`
      : `<div class="alert-note">⚠️ ${tr("Boven jouw grens", "Above your limit")}: ${escapeHtml(weatherPrefsEval.reasons.join(", "))}</div>`;
  return `<section class="card wind-card">
            <h2 style="align-items:flex-start;flex-wrap:nowrap;gap:0.5rem;">
              <span style="display:flex;flex-direction:column;gap:0.15rem;min-width:0;">
                <span>${tr("Wind &amp; Rugwind", "Wind &amp; Tailwind")} (${rideHours}${hUnit})</span>
                <span style="font-size:0.78rem;font-weight:500;text-transform:none;letter-spacing:0;">
                  <button id="beaufortInfoBtn" type="button" class="subtle-link-btn">${escapeHtml(beaufortName)} ↗</button>
                </span>
              </span>
              <span class="badge" style="background:#60a5fa;white-space:nowrap;flex-shrink:0;">${windBadgeTxt}</span>
            </h2>
            <div class="compass-wrap">
              ${compassSvgHtml}
              <div class="compass-legend">
                <span><i class="dot" style="background:#f87171"></i>${tr("Vertrek", "Depart")}: <strong>${trCompass(wind.depart_compass)}</strong>${hasStartSpeed && !wind.wind_shifted ? ` (${tr("tegenwind", "headwind")})` : ""}</span>
                ${hasStartSpeed && wind.has_return_forecast && hasRetSpeed
                  ? `<span><i class="dot" style="background:#4ade80"></i>${tr("Terug", "Return")}: <strong>${trCompass(wind.return_compass)}</strong> (${tr("rugwind", "tailwind")})</span>`
                  : `<span><i class="dot" style="background:#6b7280"></i>${tr("Terug", "Return")}: ${tr("onbekend", "unknown")}</span>`}
              </div>
            </div>
            <p class="advice-text" style="margin:0.45rem 0 0.45rem;">${escapeHtml(wind.summary)}</p>
            <div class="stats-grid">
              <div class="stat-box">
                <div class="stat-label">${tr("Bij start", "At start")}</div>
                <div class="stat-value">${hasStartSpeed ? `${wind.bft} Bft (${wind.speed_kmh} ${kmhUnit})` : "—"}</div>
                <div style="font-size:0.74rem;color:var(--text-muted);margin-top:2px;">${tr("Stoten", "Gusts")}: ${hasStartGust ? `${kmhToBft(wind.gusts_kmh)} Bft (${wind.gusts_kmh} ${kmhUnit})` : "—"}</div>
              </div>
              <div class="stat-box">
                <div class="stat-label">${tr("Op terugweg", "On return leg")}${wind.has_return_forecast ? ` (+${wind.eff_wind_hours}${hUnit})` : ""}</div>
                ${wind.has_return_forecast ? `
       <div class="stat-value">${hasRetSpeed ? `${wind.return_bft} Bft (${wind.return_speed_kmh} ${kmhUnit})` : "—"}</div>
       <div style="font-size:0.74rem;color:var(--text-muted);margin-top:2px;">${tr("Stoten", "Gusts")}: ${hasRetGust ? `${kmhToBft(wind.return_gusts_kmh)} Bft (${wind.return_gusts_kmh} ${kmhUnit})` : "—"}</div>
       ` : `
       <div class="stat-value" style="color:var(--text-muted)">—</div>
       <div style="font-size:0.74rem;color:var(--text-muted);margin-top:2px;">${tr("Geen voorspelling", "No forecast")}</div>
       `}
              </div>
            </div>
            ${wind.wind_shift_note ? `<div class="alert-note">🧭 ${wind.wind_shift_note}</div>` : ""}
            ${wind.gust_warning ? `<div class="alert-note">💨 ${tr("Sterke windstoten", "Strong gusts")} (${kmhToBft(maxGust)} Bft · ${maxGust} ${kmhUnit}) — ${tr("pas op in open veld en bosranden.", "watch out in exposed areas and forest edges.")}</div>` : ""}
            ${severeCheck ? `<div class="alert-note" style="color:#fca5a5;font-weight:600;">${severeCheck.text}</div>` : ""}
           ${chillCheck ? `<div class="alert-note">${chillCheck.text}</div>` : ""}
            ${prefsAlertHtml}
            ${routeSuggestionsHtml}
          </section>`;
}

function renderDashboardGearHtml({ minApparent, rideHours, hUnit, gearSections }, { tr, escapeHtml }) {
  return `<section class="card gear-card">
            <div class="gear-group">
              <div class="gear-group-head">
                <span>👕 ${tr("Kleding", "Clothing")}</span>
                <span class="badge" style="background:#60a5fa;text-transform:none;">${minApparent !== null ? `${minApparent.toFixed(1)}°C` : "—"} ${tr("gevoel", "feels like")}</span>
              </div>
              <ul class="gear-list">
                ${gearSections.clothing.map(item => `<li class="gear-item">${item}</li>`).join("")}
              </ul>
            </div>
            <div class="gear-group">
              <div class="gear-group-head">
                <span>🚲 ${tr("Uitrusting", "Gear")}</span>
              </div>
              <ul class="gear-list">
                ${gearSections.equipment.map(item => {
                  const colonIdx = item.indexOf(":");
                  if (item.startsWith("🛞 ") && colonIdx > 3) {
                    const lbl = item.slice("🛞 ".length, colonIdx).trim();
                    return `<li class="gear-item">🛞 <button id="tyrePressureBtn" type="button" class="subtle-link-btn" style="font-size:inherit;font-weight:600;">${escapeHtml(lbl)} ↗</button></li>`;
                  }
                  return `<li class="gear-item">${item}</li>`;
                }).join("")}
              </ul>
            </div>
            <div class="gear-group">
              <div class="gear-group-head">
                <span>🍌 ${tr("Eten &amp; drinken", "Food &amp; drink")}</span>
                <span style="font-weight:400;text-transform:none;">${rideHours}${hUnit} ${tr("rit", "ride")}</span>
              </div>
              <ul class="gear-list">
                ${gearSections.nutrition.map(item => `<li class="gear-item">${item}</li>`).join("")}
              </ul>
            </div>
          </section>`;
}

function renderDashboardDayCardHtml(
  { d, isBest, isActive, hUnit, kmhUnit },
  { tr, formatDayName, scoreColor, trCompass, trMudLabel, escapeHtml }
) {
  const slotIdx = d._slotIdx;
  const offSc = d._off;
  const onSc = d._on;
  const wKmh = d.wind_speed_kmh != null ? " · " + Math.round(d.wind_speed_kmh) + " " + kmhUnit : "";
  const bestHmStr = typeof d.best_time === "string" && d.best_time.length >= 16 ? d.best_time.slice(11, 16) : "—";
  const compassStr = d.depart_compass ? trCompass(d.depart_compass) : "—";
  const bftStr = d.wind_bft != null ? `${d.wind_bft} Bft${wKmh}` : "—";
  const mudCol = escapeHtml(d.mud_color || "#9ca3af");
  return `
                <button type="button" class="day-card ${slotIdx >= 0 ? "clickable" : ""} ${isActive ? "active" : ""}" data-day-slot="${slotIdx}" data-day-dur="${d._dur ?? ""}">
                  <div class="day-top">
                    <span>${formatDayName(d.date)}</span>
                    <span style="display:inline-flex;align-items:center;gap:4px;">
                      ${d._noWindow ? `<span class="day-score" style="background:#3f3f46;color:#d4d4d8;">—</span>` : `
           <span class="day-score" style="background:${scoreColor(offSc ?? 0)}" title="Offroad score">🌲 ${offSc ?? "—"}</span>
           <span class="day-score" style="background:${scoreColor(onSc ?? 0)}" title="Onroad score">🛣️ ${onSc ?? "—"}</span>
           ${isBest ? `<span style="color:var(--ok);font-weight:700;font-size:0.86rem;line-height:1;" title="${tr("Beste fietsdag", "Best ride day")}">✓</span>` : ""}
           `}
                    </span>
                  </div>
                  <div>${escapeHtml(d.weather?.icon || "")} ${(typeof d.temp_min_c === "number" && Number.isFinite(d.temp_min_c) && typeof d.temp_max_c === "number" && Number.isFinite(d.temp_max_c)) ? `${Math.round(d.temp_min_c)}° / <strong>${Math.round(d.temp_max_c)}°C</strong>` : "—"} · 💧 ${(typeof d.precip_sum_mm === "number" && Number.isFinite(d.precip_sum_mm)) ? (d.precip_complete === false ? `~${d.precip_sum_mm} mm*` : `${d.precip_sum_mm} mm`) : "—"}</div>
                  <div style="font-size:0.78rem;color:var(--text-muted)">${tr("Modder", "Mud")}: <strong style="color:${mudCol}">${d.mud_score}</strong> (${escapeHtml(trMudLabel(d.mud_score, d.mud_label || ""))})</div>
                  <div class="day-mud-bar"><div class="day-mud-fill" style="width:${d.mud_score}%;background:${mudCol}"></div></div>
                  <div style="font-size:0.76rem;color:var(--text-muted)">${d._noWindow ? tr("Geen geschikt daglicht-venster", "No suitable daylight window") : `Best: ${bestHmStr} · ${tr("Vertrek", "Depart")} ${compassStr} (${bftStr})${d.dry_hours > 0 ? ` · <strong style="color:#4ade80">${d.dry_hours}${hUnit} ${tr("droog", "dry")}</strong>` : ""}`}</div>
                </button>
                  `;
}

function renderDashboardWeeklyOverviewHtml(
  { dailyList, bestDayScore, activeDateStr, hUnit, kmhUnit },
  { tr, formatDayName, scoreColor, trCompass, trMudLabel, escapeHtml }
) {
  if (!Array.isArray(dailyList) || !dailyList.length) return "";
  return `
         <section class="card">
         <h2>
         <span>📅 ${tr("Weekoverzicht (komende 5 dagen)", "5-day outlook")}</span>
         <span style="font-size:0.82rem;font-weight:400;color:var(--text-muted)">${tr("Klik op een dag om naar het beste uur te springen", "Click a day to jump to the best hour")}</span>
         </h2>
         <div class="forecast-grid">
         ${dailyList.map(d => renderDashboardDayCardHtml(
           {
             d,
             isBest: d._best === bestDayScore && bestDayScore >= 50,
             isActive: d.date === activeDateStr,
             hUnit,
             kmhUnit
           },
           { tr, formatDayName, scoreColor, trCompass, trMudLabel, escapeHtml }
         )).join("")}
         </div>
         </section>
         `;
}

function renderDashboardHtml(sections) {
  return `
        ${sections.statusHtml}

        ${sections.briefingHtml}

        ${sections.bestBannerHtml}

        ${sections.rideControlsHtml}

        <!-- OFFROAD, ONROAD, WIND & KLEDING (4 KOLOMMEN NAAST ELKAAR OP BREED SCHERM) -->
        <div class="grid-4">
          <div class="road-group">
            <!-- GEMEENSCHAPPELIJKE PARAMETERS OVER OFFROAD & ONROAD HEEN -->
            ${sections.weatherCardHtml}

            <!-- OFFROAD & ONROAD IN 1 KAART MET VERTICALE SCHEIDING -->
            ${sections.scoresCardHtml}
          </div>
          <!-- WIND KAART -->
          ${sections.windCardHtml}

          <!-- KLEDING, UITRUSTING & VOEDING (1 RUSTIGE KAART MET PLATTE LIJSTEN) -->
          ${sections.gearCardHtml}
        </div>

        <!-- 5-DAAGSE WEEKOVERZICHT -->
        ${sections.weeklyOverviewHtml}
         `;
}

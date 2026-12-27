// GPX-hoofdmodal HTML-weergave (fase 10h.1: leegmelding, upload/privacy, werkbalk, bediening en tijdslotopties).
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

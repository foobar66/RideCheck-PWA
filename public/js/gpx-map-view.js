// GPX-kaartweergave (OSM-tegels, SVG-route, segmentmarkeringen, windpijlen/badge, POI-pins en POI-tooltip) zonder DOM-toegang.
// Afhankelijkheden: gpxProject (public/js/gpx-geometry.js).
// De app levert kaartprojectie/status en callbacks (getGpxQuarterFeel, tr, trCompass, escapeHtml).

function renderGpxMapTiles(zoom, originX, originY, W, H) {
  const maxTile = Math.pow(2, zoom) - 1;
  const txMin = Math.floor(originX / 256);
  const txMax = Math.floor((originX + W) / 256);
  const tyMin = Math.floor(originY / 256);
  const tyMax = Math.floor((originY + H) / 256);

  let tilesHtml = "";
  for (let tx = txMin; tx <= txMax; tx++) {
    for (let ty = tyMin; ty <= tyMax; ty++) {
      if (ty < 0 || ty > maxTile) continue;
      const wrapTx = ((tx % (maxTile + 1)) + (maxTile + 1)) % (maxTile + 1);
      const left = Math.round(tx * 256 - originX);
      const top = Math.round(ty * 256 - originY);
      const url = `https://tile.openstreetmap.org/${zoom}/${wrapTx}/${ty}.png`;
      tilesHtml += `<img src="${url}" alt="" style="left:${left}px;top:${top}px;" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"/>`;
    }
  }
  return tilesHtml;
}

function renderGpxMapRouteSvg(gpx, wb, { zoom, originX, originY, mapStyle }, { getGpxQuarterFeel, escapeHtml }) {
  // Projecteer trackpunten naar SVG-coördinaten (per segment gesplitst)
  const svgPts = gpx.mapPts.map(p => {
    const pr = gpxProject(p.lat, p.lon, zoom);
    return { x: pr.x - originX, y: pr.y - originY, cum: p.cum, segIdx: p.segIdx ?? 0 };
  });
  const polyGroups = [];
  for (const p of svgPts) {
    if (!polyGroups.length || polyGroups[polyGroups.length - 1].segIdx !== p.segIdx) {
      polyGroups.push({ segIdx: p.segIdx, pts: [] });
    }
    polyGroups[polyGroups.length - 1].pts.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
  }
  const startP = svgPts[0];
  const endP = svgPts[svgPts.length - 1];

  // Q1-Q4 segment-symbooltjes in heldere donkere badges met gekleurde rand
  let qMarkers = "";
  if (wb && Array.isArray(wb.quarters) && wb.quarters.length >= 4 && gpx.totalDistM > 0) {
    const nSegs = wb.quarters.length;
    const fmtKm = (m) => { const v = m / 1000; return Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1); };
    for (let qi = 0; qi < nSegs; qi++) {
      const q = wb.quarters[qi];
      const targetCum = (q.startM + q.endM) * 0.5;
      const mp = svgPts.find(p => p.cum >= targetCum) || svgPts[Math.floor((targetCum / gpx.totalDistM) * svgPts.length)];
      if (!mp) continue;
      const feel = getGpxQuarterFeel(q);
      const tip = `S${qi + 1} (${fmtKm(q.startM)}–${fmtKm(q.endM)} km): ${feel.text}`;
      qMarkers += `
                 <g style="pointer-events:auto;">
                   <title>${escapeHtml(tip)}</title>
                   <circle cx="${mp.x.toFixed(1)}" cy="${mp.y.toFixed(1)}" r="11" fill="rgba(15,23,42,0.9)" stroke="${feel.color}" stroke-width="2"/>
                   <text x="${mp.x.toFixed(1)}" y="${(mp.y + 0.5).toFixed(1)}" font-size="12" text-anchor="middle" dominant-baseline="central">${feel.icon}</text>
                 </g>`;
    }
  }

  const trackColor = mapStyle === "osm" ? "#0284c7" : "#38bdf8";
  return { polyGroups, startP, endP, qMarkers, trackColor };
}

function renderGpxMapWindOverlay(windInfo, { W, H, mapStyle }, { tr, trCompass, escapeHtml }) {
  // Subtiel windrichting-pijltjesveld over de kaart (pijlen wijzen in de blaasrichting)
  let windArrowsSvg = "";
  let windBadgeHtml = "";
  if (windInfo && Number.isFinite(windInfo.fromDeg)) {
    const blowDeg = (windInfo.fromDeg + 180) % 360;
    const arrowCol = mapStyle === "osm" ? "rgba(3,105,161,0.84)" : "rgba(125,211,252,0.85)";
    const arrowHalo = mapStyle === "osm" ? "rgba(255,255,255,0.88)" : "rgba(0,0,0,0.75)";
    const cols = Math.max(4, Math.min(6, Math.round(W / 185)));
    const rows = Math.max(3, Math.min(4, Math.round(H / 120)));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const gx = ((c + 0.5) / cols) * W;
        const gy = ((r + 0.5) / rows) * H;
        // Laat hoeken voor zoom-controls (linksboven) en windbadge (rechtsboven) vrij
        if (gx < 62 && gy < 110) continue;
        if (gx > W - 265 && gy < 54) continue;
        windArrowsSvg += `<g transform="translate(${gx.toFixed(1)},${gy.toFixed(1)}) rotate(${blowDeg.toFixed(1)})">
                   <path d="M0 13 L0 -11 M-6 -4.5 L0 -12 L6 -4.5" fill="none" stroke="${arrowHalo}" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>
                   <path d="M0 13 L0 -11 M-6 -4.5 L0 -12 L6 -4.5" fill="none" stroke="${arrowCol}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
                 </g>`;
      }
    }
    windBadgeHtml = `<div style="position:absolute;top:8px;right:8px;z-index:4;display:inline-flex;align-items:center;gap:0.35rem;background:rgba(15,23,42,0.86);border:1px solid rgba(96,165,250,0.45);border-radius:8px;padding:0.22rem 0.55rem;font-size:0.75rem;color:#e2e8f0;pointer-events:none;backdrop-filter:blur(4px);">
               <svg width="14" height="14" viewBox="-12 -12 24 24" aria-hidden="true" style="flex-shrink:0;"><g transform="rotate(${blowDeg.toFixed(1)})"><path d="M0 9 L0 -7 M-4.5 -2.5 L0 -8 L4.5 -2.5" fill="none" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></g></svg>
               <span>${tr("Hoofdwindrichting", "Prevailing wind")}: <strong>${escapeHtml(trCompass(windInfo.comp || ""))}</strong> · ${typeof windInfo.spd === "number" && Number.isFinite(windInfo.spd) ? `${Math.round(windInfo.spd)} ${tr("km/u", "km/h")}${windInfo.bft != null ? ` (${windInfo.bft} Bft)` : ""}` : "—"}</span>
             </div>`;
  }
  return { windArrowsSvg, windBadgeHtml };
}

function renderGpxMapPoisSvg(matchedPois, selectedPoi, { zoom, originX, originY, W, H }, { tr, escapeHtml }) {
  // Koffie- & waterpunten rond halverwege de route (indien opgevraagd)
  let poiMarkers = "";
  const renderedPois = [];
  if (matchedPois) {
    const allPins = [...matchedPois.coffee, ...matchedPois.water];
    for (const poi of allPins) {
      const pr = gpxProject(poi.lat, poi.lon, zoom);
      const px = pr.x - originX;
      const py = pr.y - originY;
      if (px < -12 || px > W + 12 || py < -12 || py > H + 12) continue;
      const idx = renderedPois.length;
      renderedPois.push({ ...poi, px, py });
      const isSel = selectedPoi && Math.abs(selectedPoi.lat - poi.lat) < 1e-5 && Math.abs(selectedPoi.lon - poi.lon) < 1e-5 && selectedPoi.kind === poi.kind;
      const strokeCol = isSel ? "#facc15" : (poi.kind === "water" ? "#38bdf8" : "#f59e0b");
      const icon = poi.kind === "water" ? "💧" : (poi.kind === "bakery" ? "🥐" : "☕");
      const lbl = poi.name || (poi.kind === "water" ? tr("Drinkwaterpunt", "Drinking water") : tr("Koffiestop", "Coffee stop"));
      const shortLbl = lbl.length > 26 ? `${lbl.slice(0, 25)}…` : lbl;
      const labelW = Math.max(70, shortLbl.length * 6.8 + 16);
      const labelX = Math.max(6, Math.min(W - labelW - 6, px - labelW / 2));
      const labelY = py > 44 ? py - 34 : py + 18;
      poiMarkers += `<g class="gpx-poi-pin" data-poi-idx="${idx}" style="pointer-events:auto;cursor:pointer;">
                 ${isSel ? `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="16" fill="rgba(250,204,21,0.28)" stroke="#facc15" stroke-width="2"/>` : ""}
                 <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${isSel ? 12 : 10}" fill="rgba(15,23,42,0.92)" stroke="${strokeCol}" stroke-width="${isSel ? 2.4 : 1.8}"/>
                 <text x="${px.toFixed(1)}" y="${(py + 0.5).toFixed(1)}" font-size="${isSel ? 13 : 11}" text-anchor="middle" dominant-baseline="central">${icon}</text>
                 ${isSel ? `<rect x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" width="${labelW.toFixed(1)}" height="20" rx="6" fill="rgba(15,23,42,0.94)" stroke="#facc15" stroke-width="1.2"/>
                 <text x="${(labelX + labelW / 2).toFixed(1)}" y="${(labelY + 10.5).toFixed(1)}" font-size="11" font-weight="600" fill="#f8fafc" text-anchor="middle" dominant-baseline="central">${escapeHtml(shortLbl)}</text>` : ""}
               </g>`;
    }
  }
  return { poiMarkers, renderedPois };
}

function renderGpxPoiTooltipHtml(poi, { tr, escapeHtml }) {
  const icon = poi.kind === "water" ? "💧" : (poi.kind === "bakery" ? "🥐" : "☕");
  const kindLbl = poi.kind === "water" ? tr("Drinkwaterpunt", "Drinking water") : (poi.kind === "bakery" ? tr("Bakkerij", "Bakery") : tr("Café", "Cafe"));
  const name = poi.name || kindLbl;
  const offTxt = poi.offRouteM < 1000 ? `${Math.round(poi.offRouteM)} m` : `${(poi.offRouteM / 1000).toFixed(1)} km`;
  return `<div style="font-weight:700;margin-bottom:0.12rem;">${icon} ${escapeHtml(name)}</div>
                 <div style="color:#cbd5e1;font-size:0.74rem;">${escapeHtml(kindLbl)} · <strong>km ${poi.routeKm.toFixed(1)}</strong> (${offTxt} ${tr("van route", "off route")})</div>
                 ${poi.hours ? `<div style="color:#94a3b8;font-size:0.72rem;margin-top:0.12rem;">🕒 ${escapeHtml(poi.hours)}</div>` : ""}`;
}

function renderGpxMapHtml({ gpx, wb, windInfo, matchedPois, selectedPoi, mapStyle, zoom, originX, originY, W, H }, { getGpxQuarterFeel, tr, trCompass, escapeHtml }) {
  const tilesHtml = renderGpxMapTiles(zoom, originX, originY, W, H);
  const { polyGroups, startP, endP, qMarkers, trackColor } = renderGpxMapRouteSvg(
    gpx, wb, { zoom, originX, originY, mapStyle }, { getGpxQuarterFeel, escapeHtml }
  );
  const { windArrowsSvg, windBadgeHtml } = renderGpxMapWindOverlay(
    windInfo, { W, H, mapStyle }, { tr, trCompass, escapeHtml }
  );
  const { poiMarkers, renderedPois } = renderGpxMapPoisSvg(
    matchedPois, selectedPoi, { zoom, originX, originY, W, H }, { tr, escapeHtml }
  );
  const attrText = "© OpenStreetMap";
  const html = `
             <div class="gpx-map-tiles ${mapStyle === "dark" ? "is-dark" : ""}">${tilesHtml}</div>
             <svg class="gpx-map-svg" viewBox="0 0 ${W} ${H}">
               ${windArrowsSvg}
               ${polyGroups.map(g => `<polyline points="${g.pts.join(" ")}" fill="none" stroke="rgba(0,0,0,0.65)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`).join("")}
               ${polyGroups.map(g => `<polyline points="${g.pts.join(" ")}" fill="none" stroke="${trackColor}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`).join("")}
               <circle cx="${startP.x.toFixed(1)}" cy="${startP.y.toFixed(1)}" r="6" fill="#22c55e" stroke="#fff" stroke-width="2"/>
               ${!gpx.isLoop ? `<circle cx="${endP.x.toFixed(1)}" cy="${endP.y.toFixed(1)}" r="5.5" fill="#ef4444" stroke="#fff" stroke-width="2"/>` : ""}
               ${qMarkers}
               ${poiMarkers}
               <g id="gpxHoverMapDot" style="display:none;pointer-events:none;">
                 <circle r="11" fill="rgba(250,204,21,0.28)" stroke="#facc15" stroke-width="2"/>
                 <circle r="4.5" fill="#facc15" stroke="#0f172a" stroke-width="1.5"/>
               </g>
             </svg>
             ${windBadgeHtml}
             <div class="gpx-map-controls">
               <button type="button" class="gpx-map-ctrl-btn" data-mzoom="in" title="${tr("Inzoomen", "Zoom in")}" aria-label="${tr("Inzoomen", "Zoom in")}">+</button>
               <button type="button" class="gpx-map-ctrl-btn" data-mzoom="out" title="${tr("Uitzoomen", "Zoom out")}" aria-label="${tr("Uitzoomen", "Zoom out")}">−</button>
               <button type="button" class="gpx-map-ctrl-btn" data-mzoom="reset" title="${tr("Passend weergeven", "Fit route")}" aria-label="${tr("Passend weergeven", "Fit route")}">⟲</button>
             </div>
             <div class="gpx-map-attr">${attrText}</div>
             <div id="gpxPoiTooltip" style="display:none;position:absolute;z-index:6;pointer-events:none;background:rgba(15,23,42,0.95);color:#f8fafc;border:1px solid rgba(250,204,21,0.65);border-radius:10px;padding:0.42rem 0.62rem;font-size:0.78rem;line-height:1.35;box-shadow:0 6px 18px rgba(0,0,0,0.45);max-width:240px;backdrop-filter:blur(4px);"></div>`;
  return { html, renderedPois };
}

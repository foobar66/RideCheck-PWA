// GPX-koffiestops en drinkwaterpunten zonder DOM-toegang.
// Vraag de routematches pas op wanneer de resultaten voor deze route klaar zijn.
function renderGpxPois(mp, key, state, { getMatches, tr, escapeHtml }) {
  if (!mp || !key) return "";
  const loaded = state.key === key && Array.isArray(state.pois);
  const loading = state.key === key && state.loading;
  const errored = state.key === key && state.error;
  if (loading) {
    return `<div style="font-size:0.82rem;color:var(--text-muted);">⏳ ${tr("Koffiestops & drinkwaterpunten rond halverwege zoeken via OpenStreetMap...", "Searching cafes & drinking water around the midpoint via OpenStreetMap...")}</div>`;
  }
  if (!loaded) {
    return `<div style="display:flex;align-items:center;gap:0.6rem;flex-wrap:wrap;">
               <button type="button" id="gpxLoadPoisBtn" class="ghost-ctrl" style="padding:0.35rem 0.7rem;border-radius:8px;font-size:0.8rem;cursor:pointer;">🔍 ${tr("Zoek koffie & drinkwater", "Find coffee & drinking water")}</button>
               <span style="font-size:0.78rem;color:var(--text-muted);">${errored ? `⚠️ ${tr("OpenStreetMap (Overpass) tijdelijk niet bereikbaar — probeer opnieuw.", "OpenStreetMap (Overpass) temporarily unavailable — try again.")}` : tr(`Zoekt rond km ${Math.round(mp.km * 0.6)}–${Math.round(mp.km * 1.4)} (30–70% van de route) via OpenStreetMap.`, `Searches around km ${Math.round(mp.km * 0.6)}–${Math.round(mp.km * 1.4)} (30–70% of the route) via OpenStreetMap.`)}</span>
             </div>`;
  }
  const matched = getMatches() || { coffee: [], water: [] };
  const renderRow = (poi) => {
    const icon = poi.kind === "water" ? "💧" : (poi.kind === "bakery" ? "🥐" : "☕");
    const fallbackName = poi.kind === "water" ? tr("Drinkwaterpunt", "Drinking water") : (poi.kind === "bakery" ? tr("Bakkerij", "Bakery") : tr("Café", "Cafe"));
    const name = poi.name || fallbackName;
    const offTxt = poi.offRouteM < 1000 ? `${Math.round(poi.offRouteM)} m` : `${(poi.offRouteM / 1000).toFixed(1)} km`;
    const osmUrl = `https://www.openstreetmap.org/?mlat=${poi.lat}&mlon=${poi.lon}#map=17/${poi.lat}/${poi.lon}`;
    return `<div style="display:flex;align-items:baseline;justify-content:space-between;gap:0.5rem;padding:0.28rem 0;border-bottom:1px solid rgba(148,163,184,0.12);font-size:0.82rem;flex-wrap:wrap;">
               <span>${icon} <button type="button" data-gpx-poi-lat="${poi.lat}" data-gpx-poi-lon="${poi.lon}" data-gpx-poi-kind="${poi.kind}" title="${escapeHtml(tr("Toon op de GPX-kaart hierboven", "Show on the GPX map above"))}" style="background:none;border:none;padding:0;margin:0;color:var(--accent);font:inherit;font-weight:600;cursor:pointer;text-align:left;">${escapeHtml(name)}</button>${poi.hours ? ` <span style="font-size:0.74rem;color:var(--text-muted);">(${escapeHtml(poi.hours)})</span>` : ""} <a href="${osmUrl}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(tr("Open in OpenStreetMap", "Open in OpenStreetMap"))}" style="font-size:0.72rem;color:var(--text-muted);text-decoration:none;">↗</a></span>
               <span style="font-size:0.76rem;color:var(--text-muted);white-space:nowrap;">km ${poi.routeKm.toFixed(1)} · ${offTxt} ${tr("van route", "off route")}</span>
             </div>`;
  };
  const coffeeHtml = matched.coffee.length
    ? matched.coffee.map(renderRow).join("")
    : `<div style="font-size:0.8rem;color:var(--text-muted);">${tr("Geen cafés of bakkerijen gevonden dicht bij het middenstuk.", "No cafes or bakeries found near the midpoint section.")}</div>`;
  const waterHtml = matched.water.length
    ? matched.water.map(renderRow).join("")
    : `<div style="font-size:0.8rem;color:var(--text-muted);">${tr("Geen drinkwaterpunten bekend in OSM dicht bij het middenstuk.", "No OSM drinking-water points found near the midpoint section.")}</div>`;
  return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:0.85rem;">
             <div>
               <div style="font-size:0.76rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);margin-bottom:0.25rem;">☕ ${tr("Koffie & bakkerij", "Coffee & bakery")} (${matched.coffee.length})</div>
               ${coffeeHtml}
             </div>
             <div>
               <div style="font-size:0.76rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);margin-bottom:0.25rem;">💧 ${tr("Bidon bijvullen (drinkwater)", "Refill bottle (drinking water)")} (${matched.water.length})</div>
               ${waterHtml}
             </div>
           </div>
           <div style="font-size:0.73rem;color:var(--text-muted);margin-top:0.45rem;">${tr("Bron: OpenStreetMap · Klik op een naam om in te zoomen op de GPX-kaart (met track) · ↗ opent in OpenStreetMap.", "Source: OpenStreetMap · Click a name to zoom in on the GPX map (with track) · ↗ opens in OpenStreetMap.")}</div>`;
}

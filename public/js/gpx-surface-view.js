// GPX-oppervlakte- en modderweergave zonder DOM-toegang.
// Afhankelijkheden: computeGpxMudProfile (public/js/gpx-mud.js).
// De app levert statusobjecten, vertaling (tr), escaping (escapeHtml) en moddercallback (computeMudAtIndex).

function renderGpxSurfaceChips(surfaceState, surfaceTruncatedSegs, { tr }) {
  if (surfaceState.loading) {
    return `<span class="gpx-chip" style="color:var(--text-muted);">⏳ ${tr("Onroad / offroad...", "Onroad / offroad...")}</span>`;
  }
  if (surfaceState.error) {
    return `<span class="gpx-chip" style="color:var(--text-muted);">⚠️ ${tr("Onroad/offroad n.b.", "Surface N/A")}</span>`;
  }
  const d = surfaceState.data;
  if (!d || typeof d.onroad_pct !== "number" || typeof d.offroad_pct !== "number") return "";
  const unkChip = (typeof d.unknown_pct === "number" && d.unknown_pct >= 5)
                ? `<span class="gpx-chip" style="color:var(--text-muted);">❓ ${tr("Onbekend", "Unknown")}: ${d.unknown_pct}%</span>`
                : "";
  const truncChip = (surfaceTruncatedSegs > 0)
                  ? `<span class="gpx-chip warn" title="${tr("Alleen de eerste 12 tracksegmenten zijn meegenomen in de wegdekanalyse.", "Only the first 12 track segments were included in the surface analysis.")}">⚠️ ${tr(`+${surfaceTruncatedSegs} segm. overgeslagen`, `+${surfaceTruncatedSegs} segm. omitted`)}</span>`
                  : "";
  return `<span class="gpx-chip">🛣️ Onroad: <strong>${d.onroad_pct}%</strong></span>`
       + `<span class="gpx-chip">🌲 Offroad: <strong>${d.offroad_pct}%</strong></span>`
       + unkChip
       + truncChip;
}

function renderGpxOffroadKpi(surfaceState, { tr }) {
  const lbl = `<div class="gpx-kpi-lbl">${tr("Offroad", "Offroad")}</div>`;
  if (surfaceState.loading) {
    return `${lbl}<div class="gpx-kpi-val" style="color:var(--text-muted);">⏳</div><div class="gpx-kpi-sub">${tr("wegdek laden...", "loading surface...")}</div>`;
  }
  const d = surfaceState.data;
  if (!d || typeof d.offroad_pct !== "number") {
    return `${lbl}<div class="gpx-kpi-val">—</div><div class="gpx-kpi-sub">${surfaceState.error ? tr("n.b.", "N/A") : tr("OSM wegdek", "OSM surface")}</div>`;
  }
  const sub = (typeof d.offroad_km === "number" && typeof d.onroad_pct === "number")
            ? `${d.offroad_km.toFixed(1)} km · ${d.onroad_pct}% onroad`
            : `${d.onroad_pct ?? "—"}% onroad`;
  return `${lbl}<div class="gpx-kpi-val">${d.offroad_pct}%</div><div class="gpx-kpi-sub">${sub}</div>`;
}

function renderGpxSurfaceBreakdown(surfaceState, { tr, escapeHtml }) {
  if (surfaceState.loading) {
    return `<div class="gpx-section" style="padding:0.7rem 0.9rem;">
               <div class="gpx-section-title" style="margin-bottom:0.2rem;">🛣️ ${tr("Wegdektypes (OSM)", "Road surface types (OSM)")}</div>
               <div style="font-size:0.82rem;color:var(--text-muted);">⏳ ${tr("Wegdekverdeling langs route laden...", "Loading surface breakdown along route...")}</div>
             </div>`;
  }
  const d = surfaceState.data;
  const list = Array.isArray(d?.surfaces) ? d.surfaces : [];
  if (!d || !list.length) return "";
  const meta = {
    paved_smooth: { lbl: tr("Asfalt / glad", "Asphalt / smooth"), col: "#e5e7eb" },
    paved:        { lbl: tr("Verhard / beton", "Paved / concrete"), col: "#cbd5e1" },
    paved_rough:  { lbl: tr("Kasseien / ruw verhard", "Cobbles / rough paved"), col: "#a1a1aa" },
    compacted:    { lbl: tr("Dolomiet / verhard grind", "Compacted / fine gravel"), col: "#8b949e" },
    gravel:       { lbl: tr("Gravel / steenslag", "Gravel"), col: "#71717a" },
    dirt:         { lbl: tr("Aarde / veldweg", "Dirt / track"), col: "#52525b" },
    path:         { lbl: tr("Bospad / singletrack", "Forest path / singletrack"), col: "#3f3f46" },
    impassable:   { lbl: tr("Zeer ruw / onbegaanbaar", "Very rough / impassable"), col: "#27272a" },
    unknown:      { lbl: tr("Onbekend", "Unknown"), col: "#64748b" },
  };
  const totalKm = list.reduce((acc, s) => acc + (Number(s.km) || 0), 0) || 1;
  const barSegs = list.map((s, idx) => {
    const m = meta[s.type] || { lbl: s.type, col: "#64748b" };
    const wPct = Math.max(0.5, ((Number(s.km) || 0) / totalKm) * 100);
    const sep = idx < list.length - 1 ? "box-shadow:inset -1px 0 0 rgba(0,0,0,0.45);" : "";
    return `<div style="width:${wPct.toFixed(2)}%;background:${m.col};${sep}" title="${escapeHtml(m.lbl)}: ${Number(s.km).toFixed(1)} km (${s.pct}%)"></div>`;
  }).join("");
  const items = list.map(s => {
    const m = meta[s.type] || { lbl: s.type, col: "#6b7280" };
    return `<span style="display:inline-flex;align-items:center;gap:0.35rem;font-size:0.84rem;color:var(--text-secondary);">
               <span style="width:9px;height:9px;border-radius:50%;background:${m.col};flex-shrink:0;"></span>
               <span>${escapeHtml(m.lbl)}:</span>
               <strong style="color:var(--text-primary);">${Number(s.km).toFixed(1)} km</strong>
               <span style="color:var(--text-muted);">(${s.pct}%)</span>
             </span>`;
  }).join("");
  const summary = (typeof d.onroad_pct === "number" && typeof d.offroad_pct === "number")
                ? `<span style="font-size:0.8rem;font-weight:400;color:var(--text-muted);">🛣️ Onroad <strong style="color:var(--text-primary);">${d.onroad_pct}%</strong> (${d.onroad_km ?? "—"} km) · 🌲 Offroad <strong style="color:var(--text-primary);">${d.offroad_pct}%</strong> (${d.offroad_km ?? "—"} km)</span>`
                : "";
  return `<div class="gpx-section">
             <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.35rem 0.75rem;margin-bottom:0.45rem;">
               <div class="gpx-section-title" style="margin-bottom:0;">🛣️ ${tr("Wegdektypes (OSM)", "Road surface types (OSM)")}</div>
               ${summary}
             </div>
             <div class="gpx-wind-bar" style="margin-bottom:0.55rem;">${barSegs}</div>
             <div style="display:flex;flex-wrap:wrap;gap:0.4rem 1.05rem;">${items}</div>
           </div>`;
}

function renderGpxMudRiskSummary(surfaceData, mudScore, { tr, escapeHtml }) {
  const d = surfaceData;
  const list = Array.isArray(d?.surfaces) ? d.surfaces : [];
  if (!d || !list.length || !Number.isFinite(mudScore)) return "";
  const factors = {
    paved_smooth: 0.0,
    paved: 0.0,
    paved_rough: 0.05,
    compacted: 0.45,
    gravel: 0.65,
    dirt: 1.05,
    path: 1.20,
    impassable: 1.30,
    unknown: 0.50,
  };
  let goodKm = 0, modKm = 0, highKm = 0;
  for (const s of list) {
    const km = Number(s.km) || 0;
    if (km <= 0) continue;
    const fac = factors[s.type] ?? 0.5;
    const eff = Math.min(100, Math.round(mudScore * fac));
    if (eff >= 65) highKm += km;
    else if (eff >= 38) modKm += km;
    else goodKm += km;
  }
  const tot = goodKm + modKm + highKm;
  if (tot <= 0) return "";
  const pct = (v) => Math.max(0, (v / tot) * 100);
  const fmtKm = (v) => (v >= 10 ? Math.round(v) : v.toFixed(1));
  const items = [
    { km: goodKm, col: "#4ade80", dot: "🟢", lbl: tr("goede omstandigheden", "good conditions") },
    { km: modKm,  col: "#fb923c", dot: "🟠", lbl: tr("mogelijk modderig", "possibly muddy") },
    { km: highKm, col: "#f87171", dot: "🔴", lbl: tr("hoog risico op zware modder", "high risk of heavy mud") },
  ].filter(it => it.km >= 0.05);
  if (!items.length) return "";
  return `
             <div style="margin-top:0.65rem;padding-top:0.55rem;border-top:1px solid rgba(255,255,255,0.08);">
               <div class="gpx-section-title" style="margin-bottom:0.35rem;">${tr("Moddergevoeligheid per wegdek", "Mud risk by road surface")} <span style="font-weight:400;text-transform:none;letter-spacing:0;opacity:0.75;">(${tr("langs de route", "along the route")})</span></div>
               <div style="display:flex;height:7px;border-radius:999px;overflow:hidden;gap:2px;background:rgba(255,255,255,0.06);margin-bottom:0.45rem;">
                 ${items.map(it => `<div style="width:${pct(it.km).toFixed(1)}%;background:${it.col};" title="${fmtKm(it.km)} km · ${escapeHtml(it.lbl)}"></div>`).join("")}
               </div>
               <div style="display:flex;flex-wrap:wrap;gap:0.35rem 0.9rem;font-size:0.82rem;color:var(--text-secondary);">
                 ${items.map(it => `<span style="display:inline-flex;align-items:center;gap:0.35rem;"><span style="width:9px;height:9px;border-radius:50%;background:${it.col};flex-shrink:0;"></span><span><strong>${fmtKm(it.km)} km</strong>: ${escapeHtml(it.lbl)}</span></span>`).join("")}
               </div>
             </div>`;
}

function renderGpxMudProfile(mudState, surfaceKey, startTimeIso, estHours, { computeMudAtIndex, tr, escapeHtml }) {
  if (!surfaceKey || mudState.key !== surfaceKey) return "";
  if (mudState.loading) {
    return `<div style="margin-top:0.55rem;font-size:0.82rem;color:var(--text-muted);">⏳ ${tr("Modderprofiel langs route laden...", "Loading mud profile along route...")}</div>`;
  }
  if (mudState.error || !mudState.anchors || !mudState.hourlyList) {
    return "";
  }
  const profile = computeGpxMudProfile(
    mudState.anchors,
    mudState.hourlyList,
    startTimeIso,
    estHours,
    computeMudAtIndex
  );
  if (!profile) return "";
  const { segResults, worstSeg, showPeakNote } = profile;

  return `
             <div style="margin-top:0.65rem;padding-top:0.55rem;border-top:1px solid rgba(255,255,255,0.08);">
               <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.35rem;">
                 <span class="gpx-section-title" style="margin-bottom:0;">🗺️ ${tr("Modderprofiel", "Mud profile")} <span style="font-weight:400;text-transform:none;letter-spacing:0;opacity:0.75;">(${tr("langs de route", "along the route")})</span></span>
                 <span style="font-size:0.76rem;color:var(--text-muted);">${segResults.length} ${tr("segmenten", "segments")}</span>
               </div>
               <div style="display:flex;gap:3px;height:20px;border-radius:7px;overflow:hidden;margin-bottom:0.45rem;">
                 ${segResults.map(s => `<div style="flex:1;background:${s.color};color:#0b1220;font-size:0.74rem;font-weight:700;display:flex;align-items:center;justify-content:center;" title="${s.kmStart.toFixed(0)}–${s.kmEnd.toFixed(0)} km${s.muniName ? ` (${escapeHtml(s.muniName)})` : ""}: ${s.score}/100 (${tr("72u regen", "72h rain")}: ${s.rain72h.toFixed(1)} mm)">${s.score}</div>`).join("")}
               </div>
               <div style="display:flex;flex-wrap:wrap;gap:0.35rem 0.65rem;font-size:0.78rem;color:var(--text-muted);">
                 ${segResults.map(s => `<span><strong style="color:${s.color};">●</strong> ${s.kmStart.toFixed(0)}–${s.kmEnd.toFixed(0)} km${s.muniName ? ` (${escapeHtml(s.muniName)})` : ""}: <strong style="color:var(--text-primary);">${s.score}</strong> <span style="opacity:0.8;">(${s.rain72h.toFixed(1)} mm)</span></span>`).join("")}
               </div>
               ${showPeakNote ? `<p class="gpx-note" style="margin-top:0.4rem;">⚠️ ${tr("Modderigste stuk", "Muddiest section")}: <strong>${worstSeg.kmStart.toFixed(0)}–${worstSeg.kmEnd.toFixed(0)} km</strong>${worstSeg.muniName ? ` (${escapeHtml(worstSeg.muniName)})` : ""} — <strong style="color:${worstSeg.color};">${worstSeg.score}/100</strong> (${tr("72u regen", "72h rain")}: ${worstSeg.rain72h.toFixed(1)} mm).</p>` : ""}
             </div>
               `;
}

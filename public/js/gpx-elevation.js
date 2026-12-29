// Hoogteprofiel zonder DOM-toegang. De app levert thema, segmentadvies en teksthelpers.
function renderGpxElevation(gpx, wb, { isLightTheme, getGpxQuarterFeel, escapeHtml, tr }) {
  if (!gpx.hasElev || gpx.profile.length < 2) return "";
  const w = 580, h = 114, padX = 12, padTop = 26, padBottom = 18;
  const plotW = w - padX * 2;
  const plotH = h - padTop - padBottom;
  const minE = gpx.minEle, maxE = Math.max(gpx.maxEle, minE + 5);
  const span = maxE - minE;
  const totKm = gpx.totalDistKm > 0 ? gpx.totalDistKm : 1;
  const ptXY = (idx) => {
    const p = gpx.profile[idx];
    const frac = Number.isFinite(p.km) ? Math.max(0, Math.min(1, p.km / totKm)) : (idx / (gpx.profile.length - 1));
    const x = padX + frac * plotW;
    const y = padTop + (1 - (p.ele - minE) / span) * plotH;
    return { x, y };
  };
  const baseY = h - padBottom;
  // Splits het hoogteprofiel per GPX-segment zodat gaten tussen <trkseg>-segmenten geen fictieve lijn trekken.
  const segRuns = [];
  for (let idx = 0; idx < gpx.profile.length; idx++) {
    const p = gpx.profile[idx];
    const sId = p.segIdx ?? 0;
    const { x, y } = ptXY(idx);
    const ptStr = `${x.toFixed(1)},${y.toFixed(1)}`;
    if (!segRuns.length || segRuns[segRuns.length - 1].sId !== sId) {
      segRuns.push({ sId, coords: [ptStr], startX: x.toFixed(1), endX: x.toFixed(1) });
    } else {
      const run = segRuns[segRuns.length - 1];
      run.coords.push(ptStr);
      run.endX = x.toFixed(1);
    }
  }
  const elevPathsHtml = segRuns
    .filter(r => r.coords.length >= 2)
    .map(r => {
      const area = `${r.startX},${baseY} ${r.coords.join(" ")} ${r.endX},${baseY}`;
      return `<polygon points="${area}" fill="url(#gpxElevGrad)"/><polyline points="${r.coords.join(" ")}" fill="none" stroke="#38bdf8" stroke-width="2"/>`;
    })
    .join("");

  // Segment-scheidingslijnen & km-aslabels op exacte segmentgrenzen (5/10/20 km)
  const segList = (wb && Array.isArray(wb.quarters) && wb.quarters.length >= 4) ? wb.quarters : null;
  const nSegs = segList ? segList.length : 4;
  const lblStep = nSegs > 16 ? 3 : nSegs > 10 ? 2 : 1;
  const fmtKm = (m) => { const v = m / 1000; return Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1); };
  const totM = gpx.totalDistM || 1;
  let gridHtml = "";
  for (let qi = 0; qi <= nSegs; qi++) {
    const distM = segList ? (qi < nSegs ? segList[qi].startM : segList[nSegs - 1].endM) : ((qi / nSegs) * totM);
    const frac = distM / totM;
    const x = padX + frac * plotW;
    const kmVal = fmtKm(distM);
    if (qi > 0 && qi < nSegs) {
      gridHtml += `<line x1="${x.toFixed(1)}" y1="${padTop - 4}" x2="${x.toFixed(1)}" y2="${baseY}" stroke="${isLightTheme() ? "rgba(15,23,42,0.28)" : "rgba(255,255,255,0.12)"}" stroke-dasharray="3,3" stroke-width="1"/>`;
    }
    if (qi === 0 || qi === nSegs || qi % lblStep === 0) {
      const anchor = qi === 0 ? "start" : qi === nSegs ? "end" : "middle";
      gridHtml += `<text x="${x.toFixed(1)}" y="${h - 4}" fill="#9ca3af" font-size="10" text-anchor="${anchor}">${kmVal}${qi === nSegs ? " km" : ""}</text>`;
    }
  }

  // Segment-symbooltjes (S1..Sn) op de hoogtelijn op het midden-km van elk segment
  let markersHtml = "";
  if (segList) {
    for (let qi = 0; qi < nSegs; qi++) {
      const q = segList[qi];
      const feel = getGpxQuarterFeel(q);
      const midFrac = Math.max(0, Math.min(1, ((q.startM + q.endM) * 0.5) / totM));
      const midKm = midFrac * totKm;
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let pi = 0; pi < gpx.profile.length; pi++) {
        const pk = gpx.profile[pi].km;
        const diff = Number.isFinite(pk) ? Math.abs(pk - midKm) : Math.abs((pi / (gpx.profile.length - 1)) * totKm - midKm);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = pi;
        }
      }
      const x = padX + midFrac * plotW;
      const { y } = ptXY(bestIdx);
      const iconY = Math.max(15, y - 9);
      const tip = `S${qi + 1} (${fmtKm(q.startM)}–${fmtKm(q.endM)} km): ${feel.text}`;
      markersHtml += `
                 <g>
                   <title>${escapeHtml(tip)}</title>
                   <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${feel.color}" stroke="#121212" stroke-width="1.5"/>
                   <text x="${x.toFixed(1)}" y="${iconY.toFixed(1)}" font-size="${nSegs > 14 ? 11 : 14}" text-anchor="middle">${feel.icon}</text>
                 </g>`;
    }
  }

  const defaultElevReadout = `0 km → ${gpx.totalDistKm.toFixed(1)} km`;
  return `
             <div class="gpx-elev-wrap">
               <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:0.25rem 0.6rem;font-size:0.8rem;color:var(--text-muted);margin-bottom:0.2rem;">
                 <span>${tr("Hoogteprofiel & segmenten", "Elevation profile & segments")} (${minE}–${gpx.maxEle} m)</span>
                 <span id="gpxElevReadout" data-default="${escapeHtml(defaultElevReadout)}">${defaultElevReadout}</span>
               </div>
               <svg id="gpxElevSvg" viewBox="0 0 ${w} ${h}" data-w="${w}" data-h="${h}" data-padx="${padX}" data-plotw="${plotW}" data-padtop="${padTop}" data-basey="${baseY}" data-mine="${minE}" data-spane="${span}" style="width:100%;height:auto;display:block;cursor:crosshair;touch-action:pan-y;">
                 <defs>
                   <linearGradient id="gpxElevGrad" x1="0" y1="0" x2="0" y2="1">
                     <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.45"/>
                     <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.03"/>
                   </linearGradient>
                 </defs>
                 ${gridHtml}
                 ${elevPathsHtml}
                 ${markersHtml}
                 <line id="gpxElevCrosshair" x1="0" y1="${padTop - 4}" x2="0" y2="${baseY}" stroke="${isLightTheme() ? "rgba(180,83,9,0.9)" : "rgba(250,204,21,0.75)"}" stroke-dasharray="3,2" stroke-width="1.5" style="display:none;pointer-events:none;"/>
                 <circle id="gpxElevDot" cx="0" cy="0" r="5" fill="#facc15" stroke="#0f172a" stroke-width="1.8" style="display:none;pointer-events:none;"/>
               </svg>
             </div>`;
}

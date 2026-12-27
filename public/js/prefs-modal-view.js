// Voorkeurenmodal HTML-weergave zonder DOM-toegang.
// De app levert het voorkeurenobject (prefs) en vertaalhelper (tr).

function renderPrefsModalHtml(prefs, { tr }) {
  const p = prefs || {};
  const selOpt = (val, cur, lbl) => `<option value="${val === null ? "" : val}"${cur === val ? " selected" : ""}>${lbl}</option>`;
  return `
         <div style="display:flex;flex-wrap:wrap;gap:0.4rem;margin-bottom:0.85rem;">
           <button type="button" class="ghost-ctrl" data-prefs-preset="fair">☀️ ${tr("Mooi-weerfietser", "Fair-weather")}</button>
           <button type="button" class="ghost-ctrl" data-prefs-preset="allround">🚴 ${tr("Allround", "All-round")}</button>
           <button type="button" class="ghost-ctrl" data-prefs-preset="hardcore">🌧️ ${tr("Doorrijder", "All-weather")}</button>
         </div>
         <div style="display:grid;gap:0.65rem;font-size:0.88rem;">
           <label style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
             <span>${tr("Max. regen tijdens rit", "Max rain during ride")}</span>
             <select id="prefMaxRain" class="ghost-ctrl">
               ${selOpt(0, p.maxRainMm, tr("0 mm (droog)", "0 mm (dry)"))}
               ${selOpt(0.5, p.maxRainMm, "0.5 mm")}
               ${selOpt(1, p.maxRainMm, "1 mm")}
               ${selOpt(1.5, p.maxRainMm, "1.5 mm")}
               ${selOpt(2, p.maxRainMm, "2 mm")}
               ${selOpt(2.5, p.maxRainMm, "2.5 mm")}
               ${selOpt(3, p.maxRainMm, "3 mm")}
               ${selOpt(null, p.maxRainMm, tr("Geen limiet", "No limit"))}
             </select>
           </label>
           <label style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
             <span>${tr("Motregen toegestaan", "Allow drizzle")}</span>
             <input id="prefAllowDrizzle" type="checkbox"${p.allowDrizzle !== false ? " checked" : ""} />
           </label>
           <label style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
             <span>${tr("Min. gevoelstemperatuur", "Min feels-like temp")}</span>
             <select id="prefMinFeels" class="ghost-ctrl">
               ${selOpt(-5, p.minFeelsC, "-5°C")}
               ${selOpt(0, p.minFeelsC, "0°C")}
               ${selOpt(5, p.minFeelsC, "5°C")}
               ${selOpt(10, p.minFeelsC, "10°C")}
               ${selOpt(15, p.minFeelsC, "15°C")}
               ${selOpt(null, p.minFeelsC, tr("Geen limiet", "No limit"))}
             </select>
           </label>
           <label style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
             <span>${tr("Max. wind", "Max wind")}</span>
             <select id="prefMaxBft" class="ghost-ctrl">
               ${selOpt(2, p.maxBft, "2 Bft")}
               ${selOpt(3, p.maxBft, "3 Bft")}
               ${selOpt(4, p.maxBft, "4 Bft")}
               ${selOpt(5, p.maxBft, "5 Bft")}
               ${selOpt(null, p.maxBft, tr("Geen limiet", "No limit"))}
             </select>
           </label>
           <label style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
             <span>${tr("Max. modderscore (offroad)", "Max mud score (offroad)")}</span>
             <select id="prefMaxMud" class="ghost-ctrl">
               ${selOpt(10, p.maxMud, "10")}
               ${selOpt(20, p.maxMud, "20")}
               ${selOpt(30, p.maxMud, "30")}
               ${selOpt(40, p.maxMud, "40")}
               ${selOpt(50, p.maxMud, "50")}
               ${selOpt(60, p.maxMud, "60")}
               ${selOpt(70, p.maxMud, "70")}
               ${selOpt(80, p.maxMud, "80")}
               ${selOpt(null, p.maxMud, tr("Geen limiet", "No limit"))}
             </select>
           </label>
           <label style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
             <span>${tr("Alleen bij daglicht", "Daylight only")}</span>
             <input id="prefDaylight" type="checkbox"${p.daylightOnly ? " checked" : ""} />
           </label>
         </div>
         <div style="margin-top:0.85rem;font-size:0.78rem;color:var(--text-muted);">
           ${tr("De objectieve score blijft onveranderd. Veiligheidswaarschuwingen (ijzel, onweer, storm) blijven altijd zichtbaar.", "The objective score stays unchanged. Safety warnings (ice, storms, thunder) always remain visible.")}
         </div>
         <div style="display:flex;justify-content:flex-end;gap:0.5rem;margin-top:0.85rem;">
           <button id="prefsSaveBtn" type="button" class="ghost-ctrl" style="font-weight:700;">${tr("Opslaan", "Save")}</button>
         </div>`;
}

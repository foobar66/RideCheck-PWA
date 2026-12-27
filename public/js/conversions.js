// Gedeelde eenheidsconversies voor engine.js en frontend.
// Geen afhankelijkheden van DOM, vertalingen of applicatiestatus.

function kmhToBft(kmh) {
  const raw = (kmh === null || kmh === undefined || kmh === "") ? 0 : Number(kmh);
  const v = Number.isFinite(raw) ? raw : 0;
  if (v < 1) return 0;
  if (v < 6) return 1;
  if (v < 12) return 2;
  if (v < 20) return 3;
  if (v < 29) return 4;
  if (v < 39) return 5;
  if (v < 50) return 6;
  if (v < 62) return 7;
  if (v < 75) return 8;
  if (v < 89) return 9;
  if (v < 103) return 10;
  if (v < 118) return 11;
  return 12;
}

if (typeof globalThis !== "undefined") {
  Object.assign(globalThis, { kmhToBft });
}

export { kmhToBft };

// Zuivere tijdvenster-helpers voor uurlijkse slot-continuïteit (incl. zomer-/wintertijd).
// Geen afhankelijkheden van DOM, vertalingen, applicatiestatus of andere helpers.

function parseSlotTimeParts(slot) {
  const t = slot?.time;
  if (typeof t !== "string" || t.length < 16) return null;
  const y = Number(t.slice(0, 4));
  const mo = Number(t.slice(5, 7));
  const d = Number(t.slice(8, 10));
  const hh = Number(t.slice(11, 13));
  const mm = Number(t.slice(14, 16));
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d) || !Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  return { ts: Date.UTC(y, mo - 1, d, hh, mm), hh };
}

function isNextHourlySlot(prev, next) {
  const p = parseSlotTimeParts(prev);
  const n = parseSlotTimeParts(next);
  if (!p || !n) return false;
  const diff = n.ts - p.ts;
  const isDstSpring = p.hh === 1 && n.hh === 3 && diff === 7200000;
  const isDstFall = p.hh === 2 && n.hh === 2 && diff === 0;
  return diff === 3600000 || isDstSpring || isDstFall;
}

function hasContiguousWindow(slots, startIdx, hours) {
  if (!Array.isArray(slots) || !Number.isInteger(startIdx) || !Number.isInteger(hours)) return false;
  if (startIdx < 0 || hours < 1 || startIdx + hours > slots.length) return false;
  if (!parseSlotTimeParts(slots[startIdx])) return false;
  for (let i = startIdx + 1; i < startIdx + hours; i++) {
    if (!isNextHourlySlot(slots[i - 1], slots[i])) return false;
  }
  return true;
}

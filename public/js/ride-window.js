// Zuivere tijdvenster-helpers voor uurlijkse slot-continuïteit (tijdzonebewust, incl. zomer-/wintertijd).
// Geen afhankelijkheden van DOM, vertalingen, applicatiestatus of andere helpers.

function parseSlotTimeParts(slot) {
  const t = slot?.time;
  if (typeof t !== "string" || t.length < 16) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t)) return null;
  const y = Number(t.slice(0, 4));
  const mo = Number(t.slice(5, 7));
  const d = Number(t.slice(8, 10));
  const hh = Number(t.slice(11, 13));
  const mm = Number(t.slice(14, 16));
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  const ts = Date.UTC(y, mo - 1, d, hh, mm);
  const dt = new Date(ts);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { ts, hh, y, mo, d, mm, dateStr: t.slice(0, 10) };
}

function resolveSlotUtcInstants(slot, timeZone = "Europe/Brussels") {
  const t = slot?.time;
  if (typeof t !== "string" || t.length < 16) return [];
  const rawTz = typeof timeZone === "string" && timeZone.trim() ? timeZone.trim() : "Europe/Brussels";
  const fmtCache = resolveSlotUtcInstants._fmtCache || (resolveSlotUtcInstants._fmtCache = new Map());
  const isUtc = rawTz === "UTC" || rawTz === "Etc/UTC" || rawTz === "GMT";
  const cacheTzKey = isUtc ? "UTC" : rawTz;

  let entry = fmtCache.get(cacheTzKey);
  if (!entry) {
    if (isUtc) {
      entry = { tz: "UTC", fmt: null, dayCache: null, slotCache: new Map() };
      if (fmtCache.size >= 64) fmtCache.clear();
      fmtCache.set("UTC", entry);
    } else {
      let tz = rawTz;
      let fmt;
      try {
        fmt = new Intl.DateTimeFormat("en-GB", {
          timeZone: tz,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        });
      } catch (_) {
        tz = "Europe/Brussels";
        entry = fmtCache.get(tz);
        if (!entry) {
          fmt = new Intl.DateTimeFormat("en-GB", {
            timeZone: tz,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
          });
          entry = { tz, fmt, dayCache: new Map(), slotCache: new Map() };
          if (fmtCache.size >= 64) fmtCache.clear();
          fmtCache.set(tz, entry);
        }
      }
      if (!entry) {
        entry = { tz, fmt, dayCache: new Map(), slotCache: new Map() };
        if (fmtCache.size >= 64) fmtCache.clear();
        fmtCache.set(tz, entry);
      }
    }
  }

  const key = t.length === 16 ? t : t.slice(0, 16);
  const cached = entry.slotCache.get(key);
  if (cached !== undefined) return cached;

  const p = parseSlotTimeParts(slot);
  if (!p) return [];

  let instants;
  if (entry.fmt === null) {
    instants = [p.ts];
  } else {
    const fmt = entry.fmt;
    const wallClockMs = (utcMs) => {
      const parts = fmt.formatToParts(new Date(utcMs));
      let y = 0, mo = 0, d = 0, hh = 0, mm = 0;
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (part.type === "year") y = Number(part.value);
        else if (part.type === "month") mo = Number(part.value);
        else if (part.type === "day") d = Number(part.value);
        else if (part.type === "hour") hh = Number(part.value);
        else if (part.type === "minute") mm = Number(part.value);
      }
      if (hh === 24) hh = 0;
      return Date.UTC(y, mo - 1, d, hh, mm);
    };

    let dayInfo = entry.dayCache.get(p.dateStr);
    if (!dayInfo) {
      const tsMidnight = Date.UTC(p.y, p.mo - 1, p.d, 0, 0);
      const off0 = wallClockMs(tsMidnight) - tsMidnight;
      const uA = tsMidnight - off0 - 4 * 3600000;
      const uB = tsMidnight - off0 + 28 * 3600000;
      const offA = wallClockMs(uA) - uA;
      const offB = wallClockMs(uB) - uB;
      if (offA === off0 && offB === off0) {
        dayInfo = { constantOffset: off0, offsets: null };
      } else {
        const offsets = [offA];
        if (!offsets.includes(off0)) offsets.push(off0);
        if (!offsets.includes(offB)) offsets.push(offB);
        dayInfo = { constantOffset: null, offsets };
      }
      if (entry.dayCache.size >= 512) entry.dayCache.clear();
      entry.dayCache.set(p.dateStr, dayInfo);
    }

    if (dayInfo.constantOffset !== null) {
      instants = [p.ts - dayInfo.constantOffset];
    } else {
      instants = [];
      for (let i = 0; i < dayInfo.offsets.length; i++) {
        const u = p.ts - dayInfo.offsets[i];
        if (wallClockMs(u) === p.ts && !instants.includes(u)) {
          instants.push(u);
        }
      }
      instants.sort((a, b) => a - b);
    }
  }

  if (typeof Object !== "undefined" && typeof Object.freeze === "function") Object.freeze(instants);
  if (entry.slotCache.size >= 2048) entry.slotCache.clear();
  entry.slotCache.set(key, instants);
  return instants;
}

function stepHourlyUtcCandidates(candidates, nextSlot, timeZone = "Europe/Brussels") {
  if (!Array.isArray(candidates) || !candidates.length || !nextSlot) return [];
  const nextInstants = resolveSlotUtcInstants(nextSlot, timeZone);
  if (!nextInstants.length) return [];
  const matched = [];
  for (let i = 0; i < candidates.length; i++) {
    const target = candidates[i] + 3600000;
    if (nextInstants.includes(target)) matched.push(target);
  }
  return matched;
}

function isNextHourlySlot(prev, next, timeZone = "Europe/Brussels") {
  return stepHourlyUtcCandidates(resolveSlotUtcInstants(prev, timeZone), next, timeZone).length > 0;
}

function hasContiguousWindow(slots, startIdx, hours, timeZone = "Europe/Brussels") {
  if (!Array.isArray(slots) || !Number.isInteger(startIdx) || !Number.isInteger(hours)) return false;
  if (startIdx < 0 || hours < 1 || startIdx + hours > slots.length) return false;
  let candidates = resolveStartUtcCandidates(slots, startIdx, timeZone);
  if (!candidates.length) return false;
  for (let i = startIdx + 1; i < startIdx + hours; i++) {
    candidates = stepHourlyUtcCandidates(candidates, slots[i], timeZone);
    if (!candidates.length) return false;
  }
  return true;
}

function resolveStartUtcCandidates(slotsOrTimes, startIdx, timeZone = "Europe/Brussels") {
  if (!Array.isArray(slotsOrTimes) || !Number.isInteger(startIdx) || startIdx < 0 || startIdx >= slotsOrTimes.length) {
    return [];
  }
  const item = slotsOrTimes[startIdx];
  const slot = typeof item === "string" ? { time: item } : item;
  const instants = resolveSlotUtcInstants(slot, timeZone);
  if (instants.length <= 1) return instants;
  const times = slotsOrTimes.map(el => (typeof el === "string" ? el : el?.time));
  const resolved = resolveHourlyTimesUtc(times, timeZone)[startIdx];
  return resolved !== null && resolved !== undefined ? [resolved] : [instants[0]];
}

function resolveHourlyTimesUtc(times, timeZone = "Europe/Brussels") {
  if (!Array.isArray(times) || !times.length) return [];
  const out = new Array(times.length);
  let prevUtc = null;
  for (let i = 0; i < times.length; i++) {
    const instants = resolveSlotUtcInstants({ time: times[i] }, timeZone);
    if (!instants.length) {
      out[i] = null;
      prevUtc = null;
    } else if (instants.length === 1) {
      out[i] = instants[0];
      prevUtc = instants[0];
    } else {
      const [uEarly, uLate] = instants;
      let chosen = uEarly;
      if (prevUtc !== null && prevUtc + 3600000 === uEarly) {
        chosen = uEarly;
      } else if (prevUtc !== null && prevUtc + 3600000 === uLate) {
        chosen = uLate;
      } else if (i + 1 < times.length) {
        const nextInstants = resolveSlotUtcInstants({ time: times[i + 1] }, timeZone);
        if (nextInstants.includes(uEarly + 3600000) && (prevUtc === null || uEarly > prevUtc)) chosen = uEarly;
        else if (nextInstants.includes(uLate + 3600000) && (prevUtc === null || uLate > prevUtc)) chosen = uLate;
        else if (prevUtc !== null) chosen = uEarly > prevUtc ? uEarly : uLate;
      } else if (prevUtc !== null) {
        chosen = uEarly > prevUtc ? uEarly : uLate;
      }
      out[i] = chosen;
      prevUtc = chosen;
    }
  }
  return out;
}

function findMatchingNowSlot(slots, nowInfo, timeZone = "Europe/Brussels") {
  if (!Array.isArray(slots) || !slots.length || !nowInfo) return null;
  const nowHourPrefix = nowInfo.nowHourIso || `${nowInfo.dateStr}T${String(nowInfo.hour).padStart(2, "0")}:00`;
  const targetUtc = (typeof nowInfo.nowSlotUtc === "number" && Number.isFinite(nowInfo.nowSlotUtc))
    ? nowInfo.nowSlotUtc
    : null;
  if (targetUtc !== null) {
    const timesUtc = resolveHourlyTimesUtc(slots.map(s => s?.time), timeZone);
    let anyUtc = false;
    for (let i = 0; i < slots.length; i++) {
      if (timesUtc[i] === null) continue;
      anyUtc = true;
      if (timesUtc[i] === targetUtc) return slots[i];
    }
    if (anyUtc) return null;
  }
  return slots.find(s => typeof s?.time === "string" && s.time.startsWith(nowHourPrefix)) || null;
}

function utcMsToLocalParts(utcMs, timeZone = "Europe/Brussels") {
  if (typeof utcMs !== "number" || !Number.isFinite(utcMs)) return null;
  const rawTz = typeof timeZone === "string" && timeZone.trim() ? timeZone.trim() : "Europe/Brussels";
  const isUtc = rawTz === "UTC" || rawTz === "Etc/UTC" || rawTz === "GMT";
  let y, mo, d, hh, mm;
  if (isUtc) {
    const dt = new Date(utcMs);
    y = dt.getUTCFullYear();
    mo = dt.getUTCMonth() + 1;
    d = dt.getUTCDate();
    hh = dt.getUTCHours();
    mm = dt.getUTCMinutes();
  } else {
    const fmtCache = utcMsToLocalParts._fmtCache || (utcMsToLocalParts._fmtCache = new Map());
    let fmt = fmtCache.get(rawTz);
    if (!fmt) {
      let tz = rawTz;
      try {
        fmt = new Intl.DateTimeFormat("en-GB", {
          timeZone: tz,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        });
      } catch {
        tz = "Europe/Brussels";
        fmt = fmtCache.get(tz) || new Intl.DateTimeFormat("en-GB", {
          timeZone: tz,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        });
      }
      if (fmtCache.size >= 64) fmtCache.clear();
      fmtCache.set(rawTz, fmt);
    }
    const parts = fmt.formatToParts(new Date(utcMs));
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p.type === "year") y = Number(p.value);
      else if (p.type === "month") mo = Number(p.value);
      else if (p.type === "day") d = Number(p.value);
      else if (p.type === "hour") hh = Number(p.value);
      else if (p.type === "minute") mm = Number(p.value);
    }
    if (hh === 24) hh = 0;
  }
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d) || !Number.isFinite(hh) || !Number.isFinite(mm)) {
    return null;
  }
  const dateStr = `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const hm = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  const mins = hh * 60 + mm;
  const flooredUtcMinMs = Math.floor(utcMs / 60000) * 60000;
  const offsetMin = Math.round((Date.UTC(y, mo - 1, d, hh, mm) - flooredUtcMinMs) / 60000);
  return { dateStr, y, mo, d, hh, mm, hm, mins, offsetMin };
}

function computeRideEndTime(slots, startIdx, durationHours, timeZone = "Europe/Brussels") {
  if (!Array.isArray(slots) || startIdx < 0 || startIdx >= slots.length) return null;
  if (typeof durationHours !== "number" || !Number.isFinite(durationHours) || durationHours < 0) return null;
  const startSlot = slots[startIdx];
  const parsed = parseSlotTimeParts(startSlot);
  if (!parsed) return null;
  const tz = typeof timeZone === "string" && timeZone.trim() ? timeZone.trim() : "Europe/Brussels";
  const startCands = resolveStartUtcCandidates(slots, startIdx, tz);
  if (!startCands.length) return null;
  const startUtc = startCands[0];

  const endUtc = startUtc + Math.round(durationHours * 3600000);
  const displayEndUtc = Math.round(endUtc / 60000) * 60000;
  const startLocal = utcMsToLocalParts(startUtc, tz);
  const exactEndLocal = utcMsToLocalParts(endUtc, tz);
  const endLocal = utcMsToLocalParts(displayEndUtc, tz);
  if (!startLocal || !exactEndLocal || !endLocal) return null;

  return {
    startUtc,
    endUtc,
    startDateStr: startLocal.dateStr,
    startHm: startLocal.hm,
    startMin: startLocal.mins,
    endDateStr: endLocal.dateStr,
    endHm: endLocal.hm,
    endMin: endLocal.mins,
    crossesMidnight: exactEndLocal.dateStr !== startLocal.dateStr,
    crossesDst: startLocal.offsetMin !== exactEndLocal.offsetMin,
  };
}

function getRideEndTime(loc, startIdx, durationHours) {
  return computeRideEndTime(loc?.slots, startIdx, durationHours, loc?.timezone || "Europe/Brussels");
}

if (typeof globalThis !== "undefined") {
  Object.assign(globalThis, {
    parseSlotTimeParts,
    resolveSlotUtcInstants,
    stepHourlyUtcCandidates,
    isNextHourlySlot,
    hasContiguousWindow,
    resolveStartUtcCandidates,
    resolveHourlyTimesUtc,
    findMatchingNowSlot,
    utcMsToLocalParts,
    computeRideEndTime,
    getRideEndTime,
  });
}

export {
  parseSlotTimeParts,
  resolveSlotUtcInstants,
  stepHourlyUtcCandidates,
  isNextHourlySlot,
  hasContiguousWindow,
  resolveStartUtcCandidates,
  resolveHourlyTimesUtc,
  findMatchingNowSlot,
  utcMsToLocalParts,
  computeRideEndTime,
  getRideEndTime,
};

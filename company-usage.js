(function (global) {
  "use strict";

  const prefix = "shukatsu-tracker-company-usage:";
  const day = 86400000;
  const halfLife = 14 * day;
  const expiry = 90 * day;
  const cooldown = 10000;
  const limit = 1000;
  const validId = id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,120}$/u.test(id);
  const validTime = time => Number.isFinite(time) && time >= 0;

  function storageKey(owner) {
    if (typeof owner !== "string" || !owner.trim()) return "";
    try { return prefix + encodeURIComponent(owner); } catch { return ""; }
  }

  function read(storage, key) {
    const raw = storage.getItem(key);
    let data;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
    const entries = new Map();
    if (Array.isArray(data?.entries)) {
      for (const row of data.entries) {
        if (!Array.isArray(row)) continue;
        const [id, score, last, copy, visit] = row;
        if (!validId(id) || !Number.isFinite(score) || score <= 0 || !validTime(last)) continue;
        entries.set(id, {
          score, last,
          copy: validTime(copy) && copy <= last ? copy : null,
          visit: validTime(visit) && visit <= last ? visit : null
        });
      }
    }
    return { enabled: data?.enabled !== false, entries };
  }

  function write(storage, key, data, now = Date.now()) {
    try {
      prune(data.entries, now);
      const entries = [...data.entries].map(([id, row]) => [id, row.score, row.last, row.copy, row.visit]);
      storage.setItem(key, JSON.stringify({ enabled: data.enabled, entries }));
      return true;
    } catch { return false; }
  }

  function decay(row, now) {
    return row.score * Math.pow(0.5, Math.max(0, now - row.last) / halfLife);
  }

  function prune(entries, now) {
    for (const [id, row] of entries) {
      if (now - row.last >= expiry) entries.delete(id);
    }
    if (entries.size <= limit) return;
    const newest = [...entries].sort((a, b) => b[1].last - a[1].last);
    for (const [id] of newest.slice(limit)) entries.delete(id);
  }

  function record(storage, owner, entryId, kind, now = Date.now()) {
    const key = storageKey(owner);
    if (!key || !validId(entryId) || !["copy", "visit"].includes(kind) || !validTime(now)) return false;
    try {
      const data = read(storage, key);
      if (!data.enabled) return false;
      const row = data.entries.get(entryId);
      if (row && (now < row.last || (row[kind] !== null && now - row[kind] < cooldown))) return false;
      const next = row && now - row.last < expiry ? row : { score: 0, last: now, copy: null, visit: null };
      next.score = decay(next, now) + 1;
      next.last = next[kind] = now;
      data.entries.set(entryId, next);
      return write(storage, key, data, now);
    } catch { return false; }
  }

  function scores(storage, owner, now = Date.now()) {
    const result = new Map();
    const key = storageKey(owner);
    if (!key || !validTime(now)) return result;
    try {
      const data = read(storage, key);
      if (!data.enabled) return result;
      prune(data.entries, now);
      for (const [id, row] of data.entries) result.set(id, decay(row, now));
    } catch { /* Storage may be unavailable. */ }
    return result;
  }

  function enabled(storage, owner) {
    const key = storageKey(owner);
    if (!key) return false;
    try { return read(storage, key).enabled; } catch { return false; }
  }

  function setEnabled(storage, owner, on) {
    const key = storageKey(owner);
    if (!key || typeof on !== "boolean") return false;
    try {
      const data = read(storage, key);
      data.enabled = on;
      return write(storage, key, data);
    } catch { return false; }
  }

  function reset(storage, owner) {
    const key = storageKey(owner);
    if (!key) return false;
    try {
      const data = read(storage, key);
      data.entries.clear();
      return write(storage, key, data);
    } catch { return false; }
  }

  const api = { storageKey, record, scores, reset, enabled, setEnabled };
  global.SHUKATSU_USAGE = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

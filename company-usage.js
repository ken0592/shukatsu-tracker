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

  function parseEntries(rows) {
    const entries = new Map();
    if (Array.isArray(rows)) {
      for (const row of rows) {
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
    return entries;
  }

  function read(storage, key) {
    const raw = storage.getItem(key);
    let data;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
    const sync = data?.sync;
    return {
      enabled: data?.enabled !== false, entries: parseEntries(data?.entries),
      sync: sync && validId(sync.device) ? sync : undefined
    };
  }

  function write(storage, key, data, now = Date.now()) {
    try {
      prune(data.entries, now);
      const entries = [...data.entries].map(([id, row]) => [id, row.score, row.last, row.copy, row.visit]);
      storage.setItem(key, JSON.stringify({ enabled: data.enabled, entries, sync: data.sync }));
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
      function add(entries) {
        prune(entries, now);
        for (const [id, row] of entries) result.set(id, (result.get(id) || 0) + decay(row, now));
      }
      add(data.entries);
      for (const [, rows] of data.sync?.others || []) add(parseEntries(rows));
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
      if (owner.startsWith("cloud:")) {
        const sync = ensureDevice(data);
        sync.preference = Math.max(Date.now(), sync.preference + 1);
      }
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
      if (owner.startsWith("cloud:")) {
        const sync = ensureDevice(data);
        sync.reset = Math.max(Date.now(), sync.reset + 1);
        sync.others = [];
      }
      return write(storage, key, data);
    } catch { return false; }
  }

  // Each browser owns one component per account. A retry replaces that
  // component instead of adding the downloaded total back into the score.
  function ensureDevice(data) {
    return data.sync ??= {
      device: global.crypto.randomUUID(), others: [], reset: 0, preference: data.enabled ? 0 : 1
    };
  }

  function aggregate(entries, now) {
    prune(entries, now);
    // The per-action cooldown timestamps never leave the browser.
    return [...entries].map(([id, row]) => [id, row.score, row.last]);
  }

  function components(rows, now) {
    const devices = new Map();
    if (Array.isArray(rows)) for (const pair of rows) {
      if (!Array.isArray(pair) || !validId(pair[0])) continue;
      const values = aggregate(parseEntries(pair[1]), now);
      if (values.length) devices.set(pair[0], values);
    }
    return devices;
  }

  function snapshot(storage, owner, now = Date.now()) {
    const key = storageKey(owner);
    const data = read(storage, key);
    const fresh = !data.sync;
    const sync = ensureDevice(data);
    if (fresh && !write(storage, key, data, now)) throw new Error("Cannot save usage identity");
    const devices = components(sync.others, now);
    const own = aggregate(data.entries, now);
    if (own.length) devices.set(sync.device, own);
    return { enabled: data.enabled, preference: sync.preference, reset: sync.reset, devices: [...devices] };
  }

  function receive(storage, owner, remote, pending, now = Date.now()) {
    if (!Array.isArray(remote?.devices) || !validTime(remote.reset) || !validTime(remote.preference)
      || typeof remote.enabled !== "boolean") throw new Error("Invalid usage data");
    const key = storageKey(owner);
    const data = read(storage, key);
    const sync = ensureDevice(data);
    const devices = components(remote.devices, now);
    const remoteOwn = devices.get(sync.device) || [];
    devices.delete(sync.device);
    let dirty = false;
    if (pending && sync.preference > remote.preference) dirty = true;
    else {
      data.enabled = remote.enabled;
      sync.preference = remote.preference;
    }
    if (pending && sync.reset > remote.reset) {
      // A local reset made while offline supersedes all older components.
      dirty = true;
    } else {
      if (pending && sync.reset === remote.reset) {
        if (JSON.stringify(aggregate(data.entries, now)) !== JSON.stringify(remoteOwn)) dirty = true;
      } else {
        // A reset on another device invalidates any pre-reset offline edits.
        const restored = parseEntries(remoteOwn);
        for (const [id, row] of restored) {
          const previous = data.entries.get(id);
          if (sync.reset === remote.reset && previous?.last === row.last) restored.set(id, previous);
        }
        data.entries = restored;
      }
      sync.reset = remote.reset;
      sync.others = [...devices];
    }
    if (!write(storage, key, data, now)) throw new Error("Cannot cache usage");
    return dirty;
  }

  const api = { storageKey, record, scores, reset, enabled, setEnabled, snapshot, receive };
  global.SHUKATSU_USAGE = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

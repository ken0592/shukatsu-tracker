(function (global) {
  "use strict";

  const validTarget = key => key === "quick" || /^(entry|detail):[a-zA-Z0-9_-]{1,120}$/u.test(key);
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  const text = value => typeof value === "string" ? value : "";
  const unique = ids => [...new Set(ids)].slice(0, 8);

  // Accept only fields captured by the ES editors. Never upload arbitrary form
  // properties, login IDs or URL fields from an old browser cache.
  function draftRecord(target, record) {
    if (record === null) return null;
    const input = record?.data;
    if (record?.version !== 1 || !input || typeof input !== "object" || Array.isArray(input)) {
      throw new TypeError("Invalid draft");
    }
    let data;
    if (target.startsWith("detail:")) {
      if (!Array.isArray(input.items)) throw new TypeError("Invalid ES items");
      data = {
        items: input.items.map(item => ({
          id: text(item.id), question: text(item.question), activeVariantId: text(item.activeVariantId),
          variants: item.variants.map(v => ({ id: text(v.id), label: text(v.label), answer: text(v.answer) }))
        })),
        memo: text(input.memo), interviewNotes: text(input.interviewNotes)
      };
    } else {
      const fields = ["esContent", "interviewNotes", "memo"];
      if (target === "entry:new") fields.push("companyName", "trackType", "status", "deadline", "eventDate", "eventTime", "eventType", "priority");
      data = Object.fromEntries(fields.filter(key => Object.hasOwn(input, key))
        .map(key => [key, input[key] === null ? null : text(input[key])]));
      if (target === "entry:new" && Array.isArray(input.additionalEvents)) {
        data.additionalEvents = input.additionalEvents.map(row => ({
          date: text(row.date), time: text(row.time), type: text(row.type)
        }));
      }
    }
    return { version: 1, revision: text(record.revision), time: Number(record.time) || 0, data };
  }

  // Merge only actual local edits into the latest server value. In particular,
  // a new visit must not resurrect a different device's cleared history.
  function mergeQuick(meta, local, remote) {
    const recent = unique([...(meta.visits || []), ...(meta.clear ? [] : remote.recent),
      ...(!meta.version && !meta.clear && !meta.historyCleared ? local.recent : [])]);
    const byName = list => new Map(list.map(item => [item.name, item]));
    const before = byName(meta.base || []);
    const left = byName(local.favorites);
    const result = byName(remote.favorites);
    for (const name of new Set([...before.keys(), ...left.keys()])) {
      const base = before.get(name), change = left.get(name), other = result.get(name);
      if (same(change, base) || same(change, other)) continue;
      if (!same(other, base) || (!meta.version && meta.favoritesPruned && change)) return null;
      if (change) result.set(name, change);
      else result.delete(name);
    }
    return result.size <= 8 ? { recent, favorites: [...result.values()] } : null;
  }

  function createStore({ storage, db, quick, drafts, usage, onQuick = () => {}, onUsage = () => {} }) {
    let scope = null;
    const supported = key => key === "usage" ? Boolean(usage) : validTarget(key);
    function localKey(s, key) {
      return key === "quick" ? quick.storageKey(s.owner) : drafts.keyFor(s.owner, key);
    }
    function read(s, key) {
      if (key === "quick") return quick.read(storage(), s.owner);
      if (key === "usage") return usage.snapshot(storage(), s.owner);
      return draftRecord(key, JSON.parse(storage().getItem(localKey(s, key)) || "null"));
    }
    function replace(s, key, value) {
      if (key === "quick") {
        if (!quick.write(storage(), s.owner, value)) throw new Error("Cannot cache favorites");
      } else if (value === null) storage().removeItem(localKey(s, key));
      else storage().setItem(localKey(s, key), JSON.stringify(value));
    }
    function notify(s, key, received = false) {
      if (s !== scope) return;
      if (key === "quick") onQuick();
      else if (key === "usage") onUsage(received);
      else for (const listener of s.listeners.get(key) || []) listener();
    }
    function notifyAll(s) {
      notify(s, "quick");
      if (usage) notify(s, "usage");
      for (const key of s.listeners.keys()) notify(s, key);
    }
    // Only versions and pending edits to the small quick panel are journaled.
    // The ES text lives in the existing per-owner draft, with no second copy.
    function metadata(s, key) {
      return s.meta.get(key) || { version: 0 };
    }
    function mark(s, key, meta) {
      s.meta.set(key, meta);
      try {
        storage().setItem(s.prefix + key, JSON.stringify(meta));
        s.unsaved.delete(key);
      } catch { s.unsaved.add(key); }
    }
    function setScope(owner) {
      if (scope?.owner === owner) return;
      if (scope) clearTimeout(scope.timer);
      scope = null;
      if (!db || !/^cloud:[a-zA-Z0-9_-]+$/u.test(owner)) return;
      const s = scope = {
        owner, user: owner.slice(6), prefix: "shukatsu-tracker-personal:v1:" + owner + ":",
        meta: new Map(), unsaved: new Set(), conflicts: new Map(), listeners: new Map(),
        ready: false, failed: false, flight: null, timer: null
      };
      try {
        const cache = storage(), existing = new Set();
        const draftPrefix = drafts.ownerPrefix(owner);
        for (let index = 0; index < cache.length; index++) {
          const name = cache.key(index);
          if (name?.startsWith(s.prefix)) {
            const key = name.slice(s.prefix.length);
            if (!supported(key)) continue;
            let meta;
            try { meta = JSON.parse(cache.getItem(name)); } catch { continue; }
            if (Number.isSafeInteger(meta?.version) && meta.version >= 0) s.meta.set(key, meta);
          } else if (name?.startsWith(draftPrefix)) {
            let key;
            try { key = decodeURIComponent(name.slice(draftPrefix.length)); } catch { continue; }
            if (validTarget(key) && key !== "quick") existing.add(key);
          }
        }
        const panel = quick.read(cache, owner);
        if (panel.recent.length || panel.favorites.length) existing.add("quick");
        // Pre-sync data belongs to this cloud account only. A device-only
        // profile is never silently attributed to the person signing in.
        for (const key of existing) if (!s.meta.has(key)) mark(s, key, { version: 0, dirty: true });
      } catch { s.failed = true; }
    }
    function status(key) {
      if (!scope) return "local";
      if (scope.conflicts.has(key)) return "conflict";
      if (scope.failed || scope.unsaved.has(key)) return "offline";
      return !scope.ready || metadata(scope, key).dirty ? "pending" : "synced";
    }
    function queue(s) {
      clearTimeout(s.timer);
      s.timer = setTimeout(() => { if (s === scope) void refresh(false); }, 700);
      s.timer.unref?.();
    }
    function changed(s, key, meta) {
      mark(s, key, { ...meta, dirty: true });
      notify(s, key);
      queue(s);
    }
    function quickChanged(before, after, visited = "") {
      const s = scope;
      if (!s || s.conflicts.has("quick")) return;
      const meta = { ...metadata(s, "quick") };
      if (!meta.dirty) meta.base = meta.version ? before.favorites : [];
      if (before.recent.length && !after.recent.length) {
        meta.visits = [];
        meta.clear = true;
        meta.historyCleared = true;
      } else if (visited || after.recent[0] !== before.recent[0]) {
        meta.visits = unique([visited || after.recent[0], ...(meta.visits || [])]);
      }
      if (after.favorites.length < before.favorites.length) meta.favoritesPruned = true;
      changed(s, "quick", meta);
    }
    function usageChanged() {
      if (scope && usage) changed(scope, "usage", metadata(scope, "usage"));
    }
    function forDraft() {
      const s = scope;
      if (!s) return null;
      return {
        status: key => s === scope ? status(key) : "local",
        conflict: key => s === scope ? s.conflicts.get(key) || null : null,
        resolve: (key, choice) => { if (s === scope) resolve(key, choice); },
        draftChanged(key) {
          if (s !== scope || !validTarget(key) || key === "quick" || s.conflicts.has(key)) return;
          changed(s, key, metadata(s, key));
        },
        subscribe(key, listener) {
          if (!s.listeners.has(key)) s.listeners.set(key, new Set());
          const listeners = s.listeners.get(key);
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
            if (!listeners.size) s.listeners.delete(key);
          };
        }
      };
    }

    function flags(key, meta, payload) {
      return key === "quick" ? {
        historyCleared: Boolean(meta.historyCleared || payload?.historyCleared),
        favoritesPruned: Boolean(meta.favoritesPruned || payload?.favoritesPruned)
      } : {};
    }
    function accept(s, row) {
      const { item_key: key, payload, version } = row;
      const old = metadata(s, key);
      if (version <= old.version || s.conflicts.get(key)?.version === version) return;
      if (key === "usage") {
        const dirty = usage.receive(storage(), s.owner, payload, old.dirty);
        mark(s, key, { version, dirty });
        notify(s, key, true);
        return;
      }
      const remote = key === "quick" ? quick.normalize(payload) : draftRecord(key, payload);
      const local = read(s, key);
      const extra = flags(key, old, payload);
      let value = remote;
      if (old.dirty && !same(local, remote)) {
        value = key === "quick" ? mergeQuick({ ...old, ...extra }, local, remote) : null;
        if (!value) {
          s.conflicts.set(key, { version, remote, extra });
          notify(s, key);
          return;
        }
      }
      if (!same(value, local)) replace(s, key, value);
      const dirty = !same(value, remote);
      mark(s, key, dirty ? { ...old, ...extra, version, base: remote.favorites } : { version, ...extra });
      s.conflicts.delete(key);
      notify(s, key);
    }
    function resolve(key, choice) {
      const s = scope, conflict = s?.conflicts.get(key);
      if (!conflict || !["local", "remote"].includes(choice)) return;
      const { version, remote, extra } = conflict;
      if (choice === "remote") replace(s, key, remote);
      s.conflicts.delete(key);
      const meta = { version, ...extra };
      if (choice === "remote") {
        mark(s, key, meta);
        notify(s, key);
      } else {
        if (key === "quick") {
          meta.base = remote.favorites;
          meta.visits = read(s, key).recent;
          meta.clear = true;
        }
        changed(s, key, meta);
      }
    }
    async function pull(s) {
      const rows = await db.list(s.user);
      if (s !== scope) return;
      const changed = rows.filter(({ item_key: key, version }) => supported(key)
        && version > metadata(s, key).version && version !== s.conflicts.get(key)?.version);
      if (!changed.length) return;
      const values = await db.get(s.user, changed.map(row => row.item_key));
      if (s !== scope) return;
      for (const row of values) if (supported(row.item_key)) accept(s, row);
    }
    async function push(s, key) {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (s !== scope || s.conflicts.has(key)) return;
        const before = metadata(s, key);
        if (!before.dirty) return;
        const value = read(s, key);
        const extra = flags(key, before);
        const version = await db.save(s.user, key, before.version, key === "quick" ? { ...value, ...extra } : value);
        if (s !== scope) return;
        if (version === null) {
          // Another device won the conditional update. Read, then merge or
          // ask the user. Never issue an unconditional overwrite.
          const [row] = await db.get(s.user, [key]);
          if (s !== scope) return;
          if (!row || row.item_key !== key) throw new Error("Cannot check concurrent edit");
          accept(s, row);
          continue;
        }
        const current = metadata(s, key);
        if (current.version >= version) return;
        if (before === current) {
          mark(s, key, { version, ...extra });
          notify(s, key);
          return;
        }
        // The user typed again while this request was in flight.
        const next = { ...current, version };
        if (key === "quick") next.base = value.favorites;
        mark(s, key, next);
      }
      if (s === scope && metadata(s, key).dirty && !s.conflicts.has(key)) queue(s);
    }
    async function run(s, download) {
      const notifyReady = !s.ready || s.failed;
      try {
        // Existing browser-only scores are a first contribution for this
        // account. Never migrate a device-only profile into a signed-in one.
        if (!s.ready && usage && !s.meta.has("usage") && storage().getItem(usage.storageKey(s.owner))) {
          mark(s, "usage", { version: 0, dirty: true });
        }
        for (const key of [...s.unsaved]) mark(s, key, metadata(s, key));
        if (download || !s.ready || s.failed) await pull(s);
        if (s !== scope) return;
        const pending = [...s.meta].filter(([key, meta]) => meta.dirty && !s.conflicts.has(key));
        let failed = false;
        // Limit parallel requests on the initial migration.
        for (let i = 0; i < pending.length && s === scope; i += 4) {
          const jobs = await Promise.allSettled(pending.slice(i, i + 4).map(([key]) => push(s, key)));
          if (jobs.some(job => job.status === "rejected")) failed = true;
        }
        if (s !== scope) return;
        s.ready = true;
        s.failed = failed;
        if (notifyReady || failed) notifyAll(s);
      } catch {
        if (s !== scope) return;
        s.failed = true;
        notifyAll(s);
      }
    }
    function refresh(download = true) {
      const s = scope;
      if (!s) return Promise.resolve();
      clearTimeout(s.timer);
      if (s.flight) {
        if (!download) s.again = true;
        return s.flight;
      }
      s.flight = (async () => {
        do {
          s.again = false;
          await run(s, download);
          download = false;
        } while (s === scope && s.again);
      })().finally(() => { s.flight = null; });
      return s.flight;
    }
    // A clean journal alone cannot prove the last draft write was synced
    // (e.g. a tab closed between writing a draft and marking it dirty).
    async function canClear(owner, records) {
      const s = scope;
      const clean = () => s && s === scope && s.owner === owner && s.ready && !s.failed
        && !s.unsaved.size && !s.conflicts.size && ![...s.meta.values()].some(meta => meta.dirty);
      if (!clean()) return false;
      const prefix = drafts.ownerPrefix(owner);
      const local = new Map();
      for (const [name, raw] of records) {
        if (name.startsWith(s.prefix) && JSON.parse(raw)?.dirty) return false;
        if (!name.startsWith(prefix)) continue;
        const target = decodeURIComponent(name.slice(prefix.length));
        if (!validTarget(target) || target === "quick" || localKey(s, target) !== name) return false;
        const draft = draftRecord(target, JSON.parse(raw));
        if (!draft) return false;
        local.set(target, draft);
      }
      if (local.size) {
        const rows = await db.get(s.user, [...local.keys()]);
        for (const row of rows) {
          if (local.has(row.item_key) && same(local.get(row.item_key), draftRecord(row.item_key, row.payload))) {
            local.delete(row.item_key);
          }
        }
      }
      return !local.size && clean();
    }
    function storageChanged(name) {
      const s = scope;
      if (!s || !name?.startsWith(s.prefix)) return;
      const key = name.slice(s.prefix.length);
      if (!supported(key)) return;
      try {
        const meta = JSON.parse(storage().getItem(name));
        if (!Number.isSafeInteger(meta?.version)) return;
        s.meta.set(key, meta);
        s.conflicts.delete(key);
        notify(s, key, true);
        if (meta.dirty) queue(s);
      } catch { s.failed = true; notify(s, key); }
    }
    return {
      setScope, refresh, storageChanged, status, quickChanged, usageChanged, forDraft, canClear,
      quickConflict: () => scope?.conflicts.get("quick")?.remote || null,
      resolveQuick: choice => resolve("quick", choice)
    };
  }

  const api = { createStore };
  global.SHUKATSU_PERSONAL_SYNC = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

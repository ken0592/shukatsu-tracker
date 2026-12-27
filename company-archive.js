(function (global) {
  "use strict";

  const prefix = "shukatsu-tracker-company-archive:";
  const pageSize = 500;
  const lookupSize = 100;
  const validId = id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,120}$/u.test(id);
  const storageKey = owner => typeof owner === "string" && owner
    ? prefix + encodeURIComponent(owner) : "";

  function createStore({ storage, client, onChange = () => {} }) {
    let scope = null;

    function notify() {
      try { onChange(); } catch { /* Rendering must not interrupt a save. */ }
    }
    function readLocal(owner) {
      try {
        const raw = storage().getItem(storageKey(owner));
        const data = raw ? JSON.parse(raw) : {};
        const decode = rows => new Map((Array.isArray(rows) ? rows : [])
          .filter(row => Array.isArray(row) && validId(row[0]) && typeof row[1] === "boolean"));
        return { values: decode(data.values), dirty: decode(data.dirty) };
      } catch { return { values: new Map(), dirty: new Map() }; }
    }
    function writeLocal(owner, values, dirty) {
      try {
        storage().setItem(storageKey(owner), JSON.stringify({ values: [...values], dirty: [...dirty] }));
        return true;
      } catch { return false; }
    }
    function same(left, right) {
      return left.size === right.size && [...left].every(([id, value]) => right.get(id) === value);
    }
    function cacheCloud(owner, values) {
      const previous = readLocal(owner);
      if (!same(previous.values, values) || previous.dirty.size) {
        writeLocal(owner, values, new Map());
      }
    }
    function setScope(owner) {
      owner = typeof owner === "string" && (owner === "local" || /^cloud:[^:]+$/u.test(owner)) ? owner : "";
      if (scope?.owner === owner) return;
      const data = owner ? readLocal(owner) : { values: new Map(), dirty: new Map() };
      scope = { owner, ...data, mode: owner.startsWith("cloud:") ? "pending" : "local", busy: false, flight: null };
    }
    function has(id) { return scope?.values.get(id) === true; }
    function missingTable(error) { return ["42P01", "PGRST205"].includes(error?.code); }
    function apply(token, values, dirty, mode) {
      if (scope !== token) return false;
      const changed = token.mode !== mode || !same(token.values, values);
      token.values = values;
      token.dirty = dirty;
      token.mode = mode;
      token.busy = false;
      if (changed) notify();
      return true;
    }
    async function readCloud(token) {
      const values = new Map();
      for (let start = 0; ; start += pageSize) {
        if (scope !== token) throw new Error("Scope changed");
        const { data, error } = await client().from("company_archives")
          .select("entry_id,archived").eq("user_id", token.owner.slice(6))
          .order("entry_id").range(start, start + pageSize - 1);
        if (error) throw error;
        if (!Array.isArray(data)) throw new Error("Invalid archive response");
        for (const row of data) {
          if (validId(row.entry_id) && typeof row.archived === "boolean") values.set(row.entry_id, row.archived);
        }
        if (data.length < pageSize) return values;
      }
    }
    async function ownedIds(token, ids) {
      const owned = new Set();
      // Keep the PostgREST URL comfortably below common proxy limits for UUIDs.
      for (let start = 0; start < ids.length; start += lookupSize) {
        if (scope !== token) throw new Error("Scope changed");
        const { data, error } = await client().from("entries").select("id")
          .eq("user_id", token.owner.slice(6)).in("id", ids.slice(start, start + lookupSize));
        if (error) throw new Error(error.message || "Could not verify entry ownership");
        if (!Array.isArray(data)) throw new Error("Invalid entries response");
        for (const row of data) if (validId(row.id)) owned.add(row.id);
      }
      return owned;
    }
    async function refresh() {
      const token = scope;
      if (!token?.owner || token.mode === "local") return false;
      if (token.mode === "fallback") return true;
      if (token.flight) return token.flight;
      if (token.busy) return false;
      token.busy = true;
      const task = (async () => {
        try {
          let values = await readCloud(token);
          if (scope !== token) return false;
          // Existing cloud rows, including explicit false, always win.
          const missing = [...token.dirty].filter(([id]) => !values.has(id));
          const owned = missing.length ? await ownedIds(token, missing.map(([id]) => id)) : new Set();
          if (scope !== token) return false;
          const seed = missing.filter(([id]) => owned.has(id))
            .map(([entry_id, archived]) => ({ user_id: token.owner.slice(6), entry_id, archived }));
          if (seed.length) {
            const { error } = await client().from("company_archives")
              .upsert(seed, { onConflict: "user_id,entry_id", ignoreDuplicates: true });
            if (error) throw error;
            if (scope !== token) return false;
            values = await readCloud(token);
            if (scope !== token) return false;
          }
          cacheCloud(token.owner, values);
          return apply(token, values, new Map(), "cloud");
        } catch (error) {
          if (scope !== token) return false;
          apply(token, token.values, token.dirty, missingTable(error) ? "fallback" : "error");
          return missingTable(error);
        } finally {
          token.busy = false;
          token.flight = null;
        }
      })();
      token.flight = task;
      return task;
    }
    async function set(ids, archived) {
      const token = scope;
      if (!token?.owner || token.busy || token.mode === "pending" || token.mode === "error" ||
          !Array.isArray(ids) || typeof archived !== "boolean") return false;
      const unique = [...new Set(ids)];
      if (!unique.length || unique.some(id => !validId(id))) return false;
      const values = new Map(token.values);
      const dirty = new Map(token.dirty);
      for (const id of unique) values.set(id, archived);
      token.busy = true;
      try {
        if (token.mode === "cloud") {
          const rows = unique.map(entry_id => ({ user_id: token.owner.slice(6), entry_id, archived }));
          const { error } = await client().from("company_archives")
            .upsert(rows, { onConflict: "user_id,entry_id" });
          if (scope !== token) return false;
          if (error) throw error;
          cacheCloud(token.owner, values);
          return apply(token, values, new Map(), "cloud");
        }
        if (token.mode === "fallback") for (const id of unique) dirty.set(id, archived);
        if (!writeLocal(token.owner, values, dirty)) return false;
        return apply(token, values, dirty, token.mode);
      } catch {
        if (scope === token) apply(token, token.values, token.dirty, "error");
        return false;
      } finally { token.busy = false; }
    }
    function reloadLocal() {
      const token = scope;
      if (!token?.owner || token.busy || !["local", "fallback"].includes(token.mode)) return false;
      const data = readLocal(token.owner);
      return apply(token, data.values, data.dirty, token.mode);
    }

    return { setScope, refresh, set, has, storageKey, reloadLocal,
      get mode() { return scope?.mode || "local"; },
      get busy() { return Boolean(scope?.busy); } };
  }

  const api = { createStore, storageKey };
  global.SHUKATSU_ARCHIVE = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

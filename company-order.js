(function (global) {
  "use strict";

  const prefix = "shukatsu-tracker-company-order:";
  const sorts = new Set(["name", "deadline", "priority", "updated", "manual"]);
  const isLayoutSort = mode => sorts.has(mode);
  const validOwner = owner => typeof owner === "string" && owner.trim().length > 0;
  const uuid = value => typeof value === "string" &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value) ? value.toLowerCase() : null;

  function storageKey(owner) {
    return validOwner(owner) ? prefix + encodeURIComponent(owner) : "";
  }

  function cleanIds(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set(), ids = [];
    for (const item of value) {
      if (typeof item !== "string" || !item.trim() || seen.has(item)) continue;
      seen.add(item);
      ids.push(item);
    }
    return ids;
  }

  function readRecord(storage, owner) {
    const key = storageKey(owner);
    let value;
    try {
      if (key) value = JSON.parse(storage.getItem(key) || "null");
    } catch { /* Unavailable or damaged cache. */ }
    // One malformed value would reject the entire PostgreSQL uuid[] write.
    const ids = key && owner.startsWith("cloud:") && Array.isArray(value?.ids)
      ? value.ids.map(uuid) : value?.ids;
    return {
      sort: isLayoutSort(value?.sort) ? value.sort : "name",
      ids: cleanIds(ids),
      revision: uuid(value?.revision),
      pending: uuid(value?.pending)
    };
  }

  function read(storage, owner) {
    const { sort, ids } = readRecord(storage, owner);
    return { sort, ids };
  }

  function write(storage, owner, settings) {
    const key = storageKey(owner);
    if (!key || !storage || typeof storage.setItem !== "function") return false;
    const value = {
      sort: isLayoutSort(settings?.sort) ? settings.sort : "name",
      ids: cleanIds(settings?.ids)
    };
    // A single storage transaction keeps an unsent edit together with its base.
    if (settings?.revision) value.revision = settings.revision;
    if (settings?.pending) value.pending = settings.pending;
    try {
      storage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  function groupIds(group) {
    const entries = Array.isArray(group?.entries) ? group.entries : [];
    return entries.map(entry => entry?.id).filter(id => typeof id === "string" && id.length > 0);
  }

  function orderGroups(groups, ids) {
    const source = Array.isArray(groups) ? groups : [];
    const rank = new Map(cleanIds(ids).map((id, index) => [id, index]));
    return source.map((group, index) => {
      let first = Infinity;
      for (const id of groupIds(group)) {
        if (rank.has(id)) first = Math.min(first, rank.get(id));
      }
      return { group, index, rank: first };
    }).sort((a, b) => a.rank - b.rank || a.index - b.index).map(item => item.group);
  }

  function mergeOrder(groups, visibleKeys) {
    const source = Array.isArray(groups) ? groups : [];
    const wanted = Array.isArray(visibleKeys) ? visibleKeys : [];
    const byKey = new Map(source.map(group => [group?.key, group]));
    const seen = new Set();
    const orderedVisible = [];
    for (const key of wanted) {
      if (typeof key !== "string" || seen.has(key) || !byKey.has(key)) continue;
      seen.add(key);
      orderedVisible.push(byKey.get(key));
    }
    let cursor = 0;
    return source.flatMap(group => {
      const chosen = seen.has(group?.key) ? orderedVisible[cursor++] : group;
      return groupIds(chosen);
    });
  }

  const api = { isLayoutSort, storageKey, read, readRecord, write, orderGroups, mergeOrder };
  global.SHUKATSU_ORDER = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

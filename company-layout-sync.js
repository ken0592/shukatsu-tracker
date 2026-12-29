(function (global) {
  "use strict";

  const order = typeof module !== "undefined" && module.exports ? require("./company-order.js") : global.SHUKATSU_ORDER;
  const layout = ({ sort, ids }) => ({ sort, ids: [...ids] });
  const same = (a, b) => a.sort === b.sort && a.ids.length === b.ids.length &&
    a.ids.every((id, i) => id === b.ids[i]);

  function createStore({ storage, read, put, token, apply, status, busy }) {
    let active = null;

    function setScope(userId, version) {
      if (active?.userId === userId && active?.version === version) return;
      active = null;
      status("idle");
      if (!userId) return;
      const owner = `cloud:${userId}`;
      const local = order.readRecord(storage, owner);
      active = { userId, version, owner, local, conflict: null, writing: null, reading: null };
      apply(layout(local));
    }

    function cache(s, next) {
      s.local = next;
      s.cacheSaved = order.write(storage, s.owner, next);
      apply(layout(next));
    }

    function accept(s, remote) {
      s.conflict = null;
      cache(s, { ...layout(remote), revision: remote.revision, pending: null });
      status("idle");
    }

    function conflict(s, remote) {
      s.conflict = remote;
      status("conflict");
    }

    // Only one write per device is in flight. A later drop or undo replaces
    // the queued layout, but still builds on the acknowledged revision.
    async function drain(s) {
      while (active === s && s.local.pending && !s.conflict) {
        const sent = s.local;
        const row = { ...layout(sent), revision: sent.pending };
        let ok = await put(s.userId, row, sent.revision);
        if (s !== active) return;
        if (!ok) {
          const current = await read(s.userId);
          if (s !== active) return;
          if (!current) throw new Error("Missing layout after concurrent update");
          // An interrupted request may already have committed on the server.
          ok = current.revision === row.revision;
          if (!ok) {
            if (same(s.local, current)) accept(s, current);
            else conflict(s, current);
            return;
          }
        }
        if (s.local === sent) {
          accept(s, row);
        } else if (s.local.pending && s.local.revision === sent.revision) {
          cache(s, { ...s.local, revision: row.revision });
        }
      }
    }

    function flush(s) {
      if (s.writing) return s.writing;
      if (s.conflict) return;
      status("saving");
      s.writing = drain(s).catch(error => {
        if (s === active && s.local.pending) status("error", error, s.cacheSaved);
      }).finally(() => { s.writing = null; });
      return s.writing;
    }

    function change(value) {
      const s = active;
      if (!s) return;
      cache(s, { ...layout(value), revision: s.local.revision, pending: token() });
      return flush(s);
    }

    async function pull(s) {
      const before = s.local;
      try {
        const remote = await read(s.userId);
        if (s !== active || s.local !== before || busy()) return;
        const custom = before.ids.length > 0 || before.sort !== "name";
        if (!remote) {
          // Don't seed an empty default on a fresh phone before the device
          // with the existing manual order has had a chance to connect.
          if (custom) return change(before);
          status("idle");
          return;
        }
        if (!before.revision && custom && !same(before, remote)) {
          // Two old browsers may each have their own pre-sync arrangement.
          conflict(s, remote);
        } else if (remote.revision !== before.revision || !same(before, remote)) {
          accept(s, remote);
        } else {
          status("idle");
        }
      } catch (error) {
        if (s === active && s.local === before) status("error", error);
      }
    }

    function refresh() {
      const s = active;
      if (!s || s.conflict) return;
      if (s.local.pending) return flush(s);
      if (busy()) return;
      if (!s.reading) s.reading = pull(s).finally(() => { s.reading = null; });
      return s.reading;
    }

    function choose(side) {
      const s = active;
      if (!s?.conflict) return;
      const remote = s.conflict;
      if (side === "remote") {
        accept(s, remote);
        return refresh();
      }
      if (side === "local") {
        s.conflict = null;
        const ids = s.local.ids.length || s.local.sort === "manual" ? s.local.ids : remote.ids;
        s.local = { ...s.local, ids, revision: remote.revision };
        return change(s.local);
      }
    }

    // Sibling tabs share one cache. Neither echo writes nor let a stale
    // network response replace a more recent change from a different tab.
    function storageChanged() {
      const s = active;
      // Don't adopt a revision the user hasn't seen while dragging. The next
      // refresh after editing will pull it or detect a concurrent change.
      if (!s || busy() || s.conflict || s.writing) return;
      const current = order.readRecord(storage, s.owner);
      if (s.local.revision === current.revision && s.local.pending === current.pending && same(s.local, current)) return;
      s.local = current;
      apply(layout(current));
      status(current.pending ? "saving" : "idle");
    }

    const canClear = owner => active?.owner === owner && !active.local.pending && !active.conflict && !active.writing;
    return { setScope, refresh, change, choose, storageChanged, canClear };
  }

  const api = { createStore };
  global.SHUKATSU_LAYOUT = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

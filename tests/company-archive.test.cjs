const test = require("node:test");
const assert = require("node:assert/strict");
const { createStore, storageKey } = require("../company-archive.js");

function memory() {
  const data = new Map();
  return { data, getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}
function deferred() {
  let resolve;
  const promise = new Promise(yes => { resolve = yes; });
  return { promise, resolve };
}
function cloud() {
  const rows = new Map(), writes = [], pages = [], lookups = [];
  const api = {
    rows, writes, pages, lookups, entries: null, error: null, gate: null,
    from(table) {
      if (table === "entries") return {
        select(fields) {
          assert.equal(fields, "id");
          return { eq(column, user) {
            assert.equal(column, "user_id");
            return { async in(field, ids) {
              assert.equal(field, "id");
              lookups.push({ user, ids });
              if (api.error) return { error: api.error };
              return { data: ids.filter(id => !api.entries || api.entries.has(user + ":" + id)).map(id => ({ id })) };
            } };
          } };
        }
      };
      assert.equal(table, "company_archives");
      return {
        select(fields) {
          assert.equal(fields, "entry_id,archived");
          return { eq(column, user) {
            assert.equal(column, "user_id");
            return { order(field) {
              assert.equal(field, "entry_id");
              return { async range(start, end) {
                pages.push([start, end]);
                if (api.gate) await api.gate.promise;
                if (api.error) return { error: api.error };
                const all = [...rows.values()].filter(row => row.user_id === user)
                  .sort((a, b) => a.entry_id.localeCompare(b.entry_id));
                return { data: all.slice(start, end + 1) };
              } };
            } };
          } };
        },
        async upsert(batch, options) {
          assert.equal(options.onConflict, "user_id,entry_id");
          writes.push({ batch, options });
          if (api.gate) await api.gate.promise;
          if (api.error) return { error: api.error };
          for (const row of batch) {
            const key = row.user_id + ":" + row.entry_id;
            if (!options.ignoreDuplicates || !rows.has(key)) rows.set(key, { ...row });
          }
          return {};
        }
      };
    }
  };
  return api;
}
function fixture(db = cloud(), local = memory()) {
  const changes = [];
  const store = createStore({ storage: () => local, client: () => db,
    onChange: () => changes.push({ mode: store.mode, busy: store.busy }) });
  return { store, db, local, changes };
}

test("local scope is isolated and persists changes in a single write", async () => {
  const { store, local, changes } = fixture();
  store.setScope("local");
  assert.equal(store.mode, "local");
  assert.equal(changes.length, 0);
  assert.equal(await store.set(["a", "b", "a"], true), true);
  assert.equal(local.data.size, 1);
  assert.equal(store.has("a"), true);
  assert.deepEqual(changes, [{ mode: "local", busy: false }]);
  store.setScope("cloud:one");
  assert.equal(store.mode, "pending");
  assert.equal(store.has("a"), false);
  assert.equal(await store.set(["a"], true), false);
  store.setScope("local");
  assert.equal(store.has("b"), true);
  assert.equal(await store.set(["a"], false), true);
  assert.equal(store.has("a"), false);
  store.setScope("");
  assert.equal(await store.set(["a"], true), false);
  assert.notEqual(storageKey("local"), storageKey("cloud:one"));
});

test("cloud writes batch once and refreshes other devices", async () => {
  const { store, db, changes } = fixture();
  const second = fixture(db).store;
  store.setScope("cloud:one"); second.setScope("cloud:one");
  assert.equal(await store.refresh(), true);
  assert.equal(store.mode, "cloud");
  assert.equal(await store.set(["a", "b", "a"], true), true);
  assert.equal(db.writes.length, 1);
  assert.equal(db.writes[0].batch.length, 2);
  assert.equal(await second.refresh(), true);
  assert.equal(second.has("b"), true);
  assert.equal(await second.set(["a"], false), true);
  await store.refresh();
  assert.equal(store.has("a"), false);
  assert.equal(store.has("b"), true);
  assert.ok(changes.every(change => !change.busy));
});

test("missing table falls back locally; migration only inserts missing rows and preserves cloud false", async () => {
  const { store, db, local } = fixture();
  db.error = { code: "PGRST205" };
  store.setScope("cloud:one");
  assert.equal(await store.refresh(), true);
  assert.equal(store.mode, "fallback");
  assert.equal(await store.set(["a", "b"], true), true);
  assert.equal(await store.set(["c"], false), true);
  db.error = null;
  db.rows.set("one:a", { user_id: "one", entry_id: "a", archived: false });
  await store.refresh();
  assert.equal(store.mode, "fallback");
  const next = fixture(db, local).store;
  next.setScope("cloud:one");
  assert.equal(await next.refresh(), true);
  assert.equal(next.mode, "cloud");
  assert.equal(next.has("a"), false);
  assert.equal(next.has("b"), true);
  assert.equal(db.writes.length, 1);
  assert.equal(db.writes[0].options.ignoreDuplicates, true);
  assert.equal(db.rows.get("one:c").archived, false);
  assert.equal(JSON.parse(local.getItem(storageKey("cloud:one"))).dirty.length, 0);
});

test("network errors block writes until a successful refresh", async () => {
  const { store, db } = fixture();
  store.setScope("cloud:one");
  db.error = { code: "NETWORK", message: "offline" };
  assert.equal(await store.refresh(), false);
  assert.equal(store.mode, "error");
  assert.equal(await store.set(["a"], true), false);
  db.error = null;
  assert.equal(await store.refresh(), true);
  db.error = { code: "42501" };
  assert.equal(await store.set(["a"], true), false);
  assert.equal(store.mode, "error");
  assert.equal(store.has("a"), false);
});

test("scope changes discard stale reads and writes; busy prevents concurrent writes", async () => {
  const { store, db } = fixture();
  store.setScope("cloud:one");
  db.gate = deferred();
  const oldRead = store.refresh();
  assert.equal(store.busy, true);
  assert.equal(await store.set(["a"], true), false);
  store.setScope("local");
  await store.set(["b"], true);
  db.gate.resolve();
  assert.equal(await oldRead, false);
  assert.equal(store.has("b"), true);
  db.gate = null;
  store.setScope("cloud:one");
  await store.refresh();
  db.gate = deferred();
  const oldWrite = store.set(["a"], true);
  assert.equal(await store.set(["b"], true), false);
  store.setScope("cloud:two");
  db.gate.resolve();
  assert.equal(await oldWrite, false);
  assert.equal(store.has("a"), false);
  assert.equal(store.mode, "pending");
});

test("local storage events, invalid input and failed storage leave state intact", async () => {
  const { store, local, changes } = fixture();
  store.setScope("local");
  assert.equal(await store.set(["https://example.org"], true), false);
  assert.equal(await store.set([], true), false);
  assert.equal(await store.set(["a"], "true"), false);
  local.setItem(storageKey("local"), JSON.stringify({ values: [["a", true]], dirty: [] }));
  assert.equal(store.reloadLocal(), true);
  assert.equal(store.has("a"), true);
  assert.equal(changes.length, 1);
  local.setItem = () => { throw Error("quota"); };
  assert.equal(await store.set(["a"], false), false);
  assert.equal(store.has("a"), true);
  assert.equal(store.busy, false);
});

test("cloud reads all pages in a stable order and unchanged polling never rewrites storage", async () => {
  const { store, db, local, changes } = fixture();
  for (let i = 0; i < 1101; i++) {
    const entry_id = "id-" + String(i).padStart(4, "0");
    db.rows.set("one:" + entry_id, { user_id: "one", entry_id, archived: true });
  }
  let writes = 0;
  const save = local.setItem;
  local.setItem = (...args) => { writes++; save(...args); };
  store.setScope("cloud:one");
  await store.refresh();
  assert.deepEqual(db.pages, [[0, 499], [500, 999], [1000, 1499]]);
  assert.equal(store.has("id-1100"), true);
  assert.equal(writes, 1);
  const count = changes.length;
  await store.refresh();
  assert.equal(writes, 1);
  assert.equal(changes.length, count);
});

test("migration checks ownership in chunks and skips deleted or foreign entries", async () => {
  const { db, local } = fixture();
  const dirty = Array.from({ length: 1101 }, (_, i) => ["id-" + i, true]);
  local.setItem(storageKey("cloud:one"), JSON.stringify({ values: dirty, dirty }));
  db.entries = new Set(dirty.slice(0, -2).map(([id]) => "one:" + id));
  db.entries.add("two:id-1100");
  db.rows.set("one:id-0", { user_id: "one", entry_id: "id-0", archived: false });
  const store = fixture(db, local).store;
  store.setScope("cloud:one");
  assert.equal(await store.refresh(), true);
  assert.deepEqual(db.lookups.map(call => call.ids.length), [...Array(10).fill(100), 100]);
  assert.ok(db.lookups.every(call => call.user === "one"));
  assert.equal(db.writes.length, 1);
  assert.equal(db.writes[0].batch.length, 1098);
  assert.equal(db.writes[0].options.ignoreDuplicates, true);
  assert.equal(store.has("id-0"), false);
  assert.equal(store.has("id-1098"), true);
  assert.equal(store.has("id-1099"), false);
  assert.equal(store.has("id-1100"), false);
  assert.deepEqual(JSON.parse(local.getItem(storageKey("cloud:one"))).dirty, []);
});

test("failed ownership lookup keeps all unsynced changes for retry", async () => {
  const { db, local } = fixture();
  const dirty = [["a", true]];
  const originalFrom = db.from.bind(db);
  db.from = table => table !== "entries" ? originalFrom(table) : {
    select: () => ({ eq: () => ({ in: async () => ({ error: { code: "NETWORK" } }) }) })
  };
  local.setItem(storageKey("cloud:one"), JSON.stringify({ values: dirty, dirty }));
  const store = fixture(db, local).store;
  store.setScope("cloud:one");
  assert.equal(await store.refresh(), false);
  assert.equal(store.mode, "error");
  assert.equal(db.writes.length, 0);
  assert.deepEqual(JSON.parse(local.getItem(storageKey("cloud:one"))).dirty, dirty);
});

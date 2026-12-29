const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../personal-sync-db.js");

// A small PostgREST query double. Every read/update must constrain user_id.
function database(initial = []) {
  const rows = initial.map(row => structuredClone(row));
  const requests = [];
  let failure;
  function from(table) {
    assert.equal(table, "personal_sync");
    let operation = "read", fields = "", filters = [], keys, bounds, value;
    const query = {
      select(columns) { fields = columns; return this; },
      eq(column, expected) { filters.push([column, expected]); return this; },
      in(column, values) { assert.equal(column, "item_key"); keys = values; return this; },
      order(column, options) { assert.equal(column, "item_key"); assert.equal(options.ascending, true); return this; },
      range(start, end) { bounds = [start, end]; return this; },
      insert(row) { operation = "insert"; value = row; return this; },
      update(row) { operation = "update"; value = row; return this; },
      then(resolve, reject) {
        return Promise.resolve().then(() => {
          requests.push({ operation, fields, filters, keys, bounds });
          if (failure) return { error: failure };
          if (operation === "insert") {
            if (rows.some(row => row.user_id === value.user_id && row.item_key === value.item_key)) {
              return { error: { code: "23505" } };
            }
            rows.push(structuredClone(value));
            return { data: [{ version: value.version }], error: null };
          }
          assert.ok(filters.some(([column]) => column === "user_id"));
          let selected = rows.filter(row => filters.every(([column, expected]) => row[column] === expected)
            && (!keys || keys.includes(row.item_key)));
          if (operation === "update") {
            assert.ok(filters.some(([column]) => column === "version"));
            selected.forEach(row => Object.assign(row, structuredClone(value)));
          }
          selected = selected.sort((a, b) => a.item_key < b.item_key ? -1 : a.item_key > b.item_key ? 1 : 0);
          if (bounds) selected = selected.slice(bounds[0], bounds[1] + 1);
          const columns = fields.split(",");
          return { data: selected.map(row => Object.fromEntries(columns.map(column => [column, structuredClone(row[column])]))), error: null };
        }).then(resolve, reject);
      }
    };
    return query;
  }
  return { client: { from }, rows, requests, fail: error => { failure = error; } };
}

test("metadata lists all pages without loading draft contents or other accounts", async () => {
  const rows = Array.from({ length: 407 }, (_, i) => ({
    user_id: "a", item_key: "detail:" + String(i).padStart(3, "0"), version: 2, payload: { text: "private" }
  }));
  rows.push({ user_id: "b", item_key: "quick", version: 1, payload: {} });
  const db = database(rows), api = create(db.client);
  const listed = await api.list("a");
  assert.equal(listed.length, 407);
  assert.deepEqual(Object.keys(listed[0]).sort(), ["item_key", "version"]);
  assert.equal(db.requests.length, 3);
  assert.ok(db.requests.every(request => request.fields === "item_key,version"));
});

test("get batches unique keys and only retrieves requested items for the account", async () => {
  const rows = Array.from({ length: 205 }, (_, i) => ({ user_id: "a", item_key: "k" + i, version: 1, payload: { i } }));
  rows.push({ user_id: "b", item_key: "k0", version: 3, payload: { secret: true } });
  const db = database(rows), api = create(db.client);
  assert.deepEqual(await api.get("a", []), []);
  const result = await api.get("a", [...rows.slice(0, 205).map(row => row.item_key), "k0"]);
  assert.equal(result.length, 205);
  assert.equal(db.requests.length, 3);
  assert.ok(result.every(row => !row.payload.secret));
});

test("insert, compare-and-swap, tombstone and conflicts preserve newer data", async () => {
  const db = database(), api = create(db.client);
  assert.equal(await api.save("a", "detail:1", 0, { text: "first" }), 1);
  assert.equal(await api.save("a", "detail:1", 0, { text: "stale" }), null);
  assert.equal(await api.save("a", "detail:1", 1, { text: "second" }), 2);
  assert.equal(await api.save("a", "detail:1", 1, null), null);
  assert.equal(await api.save("a", "detail:1", 2, null), 3);
  assert.deepEqual(await api.get("a", ["detail:1"]), [{ item_key: "detail:1", version: 3, payload: null }]);
  assert.equal(await api.save("b", "detail:1", 0, {}), 1);
  assert.equal(await api.save("b", "detail:1", 3, {}), null);
});

test("network and permission failures propagate and invalid input is rejected", async () => {
  const db = database(), api = create(db.client);
  await assert.rejects(api.list(""), TypeError);
  await assert.rejects(api.get("a", [""]), TypeError);
  await assert.rejects(api.save("a", "quick", -1, {}), TypeError);
  await assert.rejects(api.save("a", "quick", 0, []), TypeError);
  assert.equal(db.requests.length, 0);
  const error = { code: "42501", message: "permission denied" };
  db.fail(error);
  await assert.rejects(api.list("a"), value => value === error);
  await assert.rejects(api.get("a", ["quick"]), value => value === error);
  await assert.rejects(api.save("a", "quick", 0, {}), value => value === error);
  await assert.rejects(api.save("a", "quick", 1, {}), value => value === error);
});

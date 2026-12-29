"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const quick = require("../company-quick.js");
const drafts = require("../es-drafts.js");
const usage = require("../company-usage.js");
const { createStore } = require("../personal-sync.js");

function storage() {
  const values = new Map();
  return {
    get length() { return values.size; },
    key: index => [...values.keys()][index] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  };
}

function cloud() {
  const rows = new Map(), calls = [];
  let offline = false;
  const address = (user, key) => JSON.stringify([user, key]);
  const check = () => { if (offline) throw Error("offline"); };
  return {
    rows, calls, set offline(value) { offline = value; },
    async list(user) {
      calls.push(["list", user]); check();
      return [...rows.values()].filter(row => row.user === user)
        .map(({ item_key, version }) => ({ item_key, version }));
    },
    async get(user, keys) {
      calls.push(["get", user, [...keys]]); check();
      return keys.map(key => rows.get(address(user, key))).filter(Boolean)
        .map(({ item_key, version, payload }) => structuredClone({ item_key, version, payload }));
    },
    async save(user, key, expected, payload) {
      calls.push(["save", user, key]); check();
      const id = address(user, key), old = rows.get(id);
      if ((old?.version || 0) !== expected) return null;
      const version = expected + 1;
      rows.set(id, { user, item_key: key, version, payload: structuredClone(payload) });
      return version;
    }
  };
}

function device(db, local = storage(), owner = "cloud:a") {
  const store = createStore({ storage: () => local, db, quick, drafts, usage, onUsage() {}, onQuick() {} });
  store.setScope(owner);
  return { store, storage: local, owner };
}

function record(device, id, kind, now) {
  const changed = usage.record(device.storage, device.owner, id, kind, now);
  if (changed) device.store.usageChanged();
  return changed;
}
function score(device, id, now) {
  return usage.scores(device.storage, device.owner, now).get(id) || 0;
}
function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 0.00001, `${actual} != ${expected}`);
}

test("existing account-scoped browser aggregates migrate once and merge across devices", async () => {
  const db = cloud(), now = Date.now(), a = device(db), b = device(db);
  // Existing data from before synchronization was introduced.
  usage.record(a.storage, a.owner, "entry1", "copy", now);
  usage.record(b.storage, b.owner, "entry2", "visit", now);
  await a.store.refresh(); await b.store.refresh(); await a.store.refresh();
  close(score(a, "entry1", now), 1); close(score(a, "entry2", now), 1);
  close(score(b, "entry1", now), 1); close(score(b, "entry2", now), 1);
  for (let i = 0; i < 3; i++) {
    await a.store.refresh(); await b.store.refresh();
  }
  const reopened = device(db, a.storage);
  await reopened.store.refresh();
  close(score(reopened, "entry1", now), 1); close(score(reopened, "entry2", now), 1);
});

test("concurrent use on two devices accumulates without double counting on refresh", async () => {
  const db = cloud(), now = Date.now(), a = device(db), b = device(db);
  await a.store.refresh(); await b.store.refresh();
  assert.equal(record(a, "entry1", "copy", now), true);
  assert.equal(record(a, "entry1", "copy", now + 1), false);
  assert.equal(record(b, "entry1", "visit", now), true);
  assert.equal(record(b, "entry2", "copy", now), true);
  await a.store.refresh(); await b.store.refresh(); await a.store.refresh();
  close(score(a, "entry1", now), 2); close(score(b, "entry1", now), 2);
  close(score(a, "entry2", now), 1);
  await a.store.refresh(); close(score(a, "entry1", now), 2);
});

test("reset propagates and a stale offline device cannot restore old aggregates", async () => {
  const db = cloud(), now = Date.now(), a = device(db), b = device(db);
  await a.store.refresh(); await b.store.refresh();
  record(a, "entry1", "copy", now);
  await a.store.refresh(); await b.store.refresh();
  db.offline = true;
  record(b, "entry1", "visit", now + 10000);
  await b.store.refresh();
  assert.equal(usage.reset(a.storage, a.owner), true);
  a.store.usageChanged();
  db.offline = false;
  await a.store.refresh(); await b.store.refresh(); await a.store.refresh();
  close(score(a, "entry1", now + 10000), 0);
  close(score(b, "entry1", now + 10000), 0);
});

test("learning preference synchronizes and prevents recording while disabled", async () => {
  const db = cloud(), now = Date.now(), a = device(db), b = device(db);
  await a.store.refresh(); await b.store.refresh();
  record(a, "entry1", "copy", now); await a.store.refresh(); await b.store.refresh();
  assert.equal(usage.setEnabled(a.storage, a.owner, false), true);
  a.store.usageChanged();
  await a.store.refresh(); await b.store.refresh();
  assert.equal(usage.enabled(b.storage, b.owner), false);
  assert.equal(record(b, "entry2", "visit", now), false);
  assert.equal(usage.setEnabled(b.storage, b.owner, true), true);
  b.store.usageChanged();
  await b.store.refresh(); await a.store.refresh();
  assert.equal(usage.enabled(a.storage, a.owner), true);
  close(score(a, "entry1", now), 1);
});

test("offline usage survives a reload and syncs after reconnecting", async () => {
  const db = cloud(), now = Date.now(), a = device(db);
  await a.store.refresh();
  db.offline = true;
  record(a, "entry1", "copy", now);
  await a.store.refresh();
  const reopened = device(db, a.storage);
  await reopened.store.refresh();
  close(score(reopened, "entry1", now), 1);
  db.offline = false;
  await reopened.store.refresh();
  const other = device(db);
  await other.store.refresh();
  close(score(other, "entry1", now), 1);
});

test("unchanged refresh fetches metadata only and uploads no login ID or URL contents", async () => {
  const db = cloud(), now = Date.now(), a = device(db);
  const local = a.storage;
  local.setItem("unrelated-private-data", JSON.stringify({ mypageId: "private-login", url: "https://example.com/secret" }));
  await a.store.refresh();
  record(a, "internal-entry", "copy", now); await a.store.refresh();
  const gets = db.calls.filter(call => call[0] === "get").length;
  await a.store.refresh();
  assert.equal(db.calls.filter(call => call[0] === "get").length, gets);
  const payload = JSON.stringify([...db.rows.values()]);
  assert.match(payload, /internal-entry/);
  assert.doesNotMatch(payload, /private-login|example\.com|unrelated-private-data/);
});

test("account switching and local mode never upload another owner's learning data", async () => {
  const db = cloud(), now = Date.now(), a = device(db);
  await a.store.refresh();
  record(a, "entry1", "copy", now);
  a.store.setScope("cloud:b");
  await a.store.refresh();
  assert.equal(usage.scores(a.storage, "cloud:b", now).size, 0);
  assert.ok(db.calls.filter(call => call[0] === "save" && call[1] === "b").every(call => call[2] !== "usage"));
  a.store.setScope("local");
  const before = db.calls.length;
  await a.store.refresh();
  assert.equal(db.calls.length, before);
});

test("a stale conditional write merges both browsers and an interrupted acknowledgement does not duplicate scores", async () => {
  const db = cloud(), now = Date.now(), a = device(db), b = device(db);
  await a.store.refresh(); await b.store.refresh();
  record(a, "same", "visit", now); record(b, "same", "copy", now);
  await a.store.refresh(false);
  await b.store.refresh(false);
  close(score(b, "same", now), 2);
  const save = db.save.bind(db);
  db.save = async (...args) => {
    await save(...args);
    throw Error("response lost");
  };
  record(b, "same", "visit", now);
  await b.store.refresh(false);
  assert.equal(b.store.status("usage"), "offline");
  db.save = save;
  const again = device(db, b.storage);
  await again.store.refresh(); await a.store.refresh();
  close(score(a, "same", now), 3);
  close(score(again, "same", now), 3);
  assert.equal(record(again, "same", "copy", now + 200), false);
  close(score(again, "same", now + 14 * 86400000), 1.5);
  assert.equal(score(a, "same", now + 90 * 86400000), 0);
});

test("pre-sync format is filtered to score aggregates and reset keeps a late browser from re-seeding it", async () => {
  const db = cloud(), now = Date.now(), old = storage();
  const key = usage.storageKey("cloud:a");
  old.setItem(key, JSON.stringify({ enabled: true, entries: [
    ["valid", 4, now, now - 5, now, "sensitive-extra"], ["https://example.com", 1, now]
  ], mypageId: "sensitive-login" }));
  const a = device(db, old);
  await a.store.refresh();
  const [row] = await db.get("a", ["usage"]);
  assert.deepEqual(row.payload.devices[0][1], [["valid", 4, now]]);
  assert.doesNotMatch(JSON.stringify(row), /sensitive|example\.com/);
  const late = storage();
  late.setItem(key, JSON.stringify({ enabled: true, entries: [["valid", 5, now, null, now]] }));
  usage.reset(old, "cloud:a"); a.store.usageChanged(); await a.store.refresh();
  const b = device(db, late);
  await b.store.refresh();
  assert.equal(score(b, "valid", now), 0);
  record(b, "valid", "copy", now + 1);
  await b.store.refresh(); await a.store.refresh();
  close(score(a, "valid", now + 1), 1);
});

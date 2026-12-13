"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { randomUUID } = require("node:crypto");
const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
const order = require("../company-order.js");
const { createStore } = require("../company-layout-sync.js");

function makeStorage(values = new Map()) {
  return {
    values,
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
}

function remoteService(seed = {}) {
  const rows = new Map(Object.entries(seed).map(([userId, value]) => [userId, structuredClone(value)]));
  let online = true;
  let editing = false;
  const read = async userId => {
    if (!online) throw Error("offline");
    return structuredClone(rows.get(userId) || null);
  };
  const put = async (userId, value, expectedRevision) => {
    if (!online) throw Error("offline");
    const current = rows.get(userId);
    if ((current?.revision ?? null) !== expectedRevision) return false;
    rows.set(userId, structuredClone(value));
    return true;
  };
  const create = storage => {
    const applied = [], statuses = [];
    const store = createStore({
      storage, read, put, token: randomUUID,
      apply: value => applied.push(structuredClone(value)),
      status: value => statuses.push(value),
      busy: () => editing
    });
    return { store, applied, statuses, setBusy(value) { editing = value; } };
  };
  return { rows, create, setOnline(value) { online = value; } };
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test("二つの端末はアカウント別の保存順を取得し、更新を再読み込みできる", async () => {
  const remote = remoteService({ student: { sort: "manual", ids: [b, a], revision: randomUUID() } });
  const first = remote.create(makeStorage());
  const second = remote.create(makeStorage());
  await first.store.setScope("student", 1);
  await second.store.setScope("student", 1);
  await Promise.all([first.store.refresh(), second.store.refresh()]);
  assert.deepEqual(first.applied.at(-1), { sort: "manual", ids: [b, a] });
  assert.deepEqual(second.applied.at(-1), { sort: "manual", ids: [b, a] });

  await first.store.change({ sort: "manual", ids: [a, b] });
  assert.ok(first.statuses.includes("saving"));
  assert.deepEqual(remote.rows.get("student").ids, [a, b]);

  await second.store.refresh();
  assert.deepEqual(second.applied.at(-1), { sort: "manual", ids: [a, b] });
});

test("遅い同期応答は編集中の変更と別アカウントの表示に割り込まない", async () => {
  const aReads = [deferred(), deferred()], bRead = deferred();
  let readNumber = 0;
  const applied = [];
  const storage = makeStorage();
  const store = createStore({
    storage,
    read: userId => userId === "a" ? aReads[readNumber++].promise : bRead.promise,
    put: async () => true,
    token: randomUUID,
    apply: value => applied.push(structuredClone(value)),
    status() {}, busy() {}
  });

  await store.setScope("a", 1);
  const staleA = store.refresh();
  const newerLocal = { sort: "manual", ids: [a] };
  const pendingWrite = store.change(newerLocal);
  aReads[0].resolve({ sort: "name", ids: [b], revision: randomUUID() });
  await staleA;
  assert.deepEqual(applied.at(-1), newerLocal, "old refresh does not replace a change made while the read was pending");
  await pendingWrite;

  await store.setScope("b", 2);
  const staleB = store.refresh();
  await store.setScope("a", 3);
  const currentA = store.refresh();
  aReads[1].resolve({ sort: "manual", ids: [c], revision: randomUUID() });
  await currentA;
  const beforeLateReply = applied.length;
  bRead.resolve({ sort: "manual", ids: [randomUUID()], revision: randomUUID() });
  await staleB;
  assert.equal(applied.length, beforeLateReply, "a stale account response cannot change the active account's UI");
  assert.deepEqual(applied.at(-1), { sort: "manual", ids: [c] });
});

test("オフラインの手動変更は別インスタンスの再開後に同期でき、undoも即時に保存する", async () => {
  const remote = remoteService();
  const storage = makeStorage();
  const offline = remote.create(storage);
  await offline.store.setScope("student", 1);
  await offline.store.refresh();
  remote.setOnline(false);
  await offline.store.change({ sort: "manual", ids: [c, a, b] });
  assert.deepEqual(order.read(storage, "cloud:student"), { sort: "manual", ids: [c, a, b] });

  remote.setOnline(true);
  const reopened = remote.create(storage);
  await reopened.store.setScope("student", 2);
  await reopened.store.refresh();
  assert.deepEqual(remote.rows.get("student")?.ids, [c, a, b], "the pending device order is uploaded when the app reopens");
  assert.deepEqual(reopened.applied.at(-1), { sort: "manual", ids: [c, a, b] });

  await reopened.store.change({ sort: "name", ids: [] });
  assert.deepEqual(remote.rows.get("student")?.sort, "name", "restoring the previous sort is persisted as another change");
});

test("古い基準版での同時変更は競合になり、両方の選択肢を反映できる", async () => {
  const remote = remoteService({ student: { sort: "manual", ids: [a, b], revision: randomUUID() } });
  const localStorageA = makeStorage(), localStorageB = makeStorage();
  const deviceA = remote.create(localStorageA), deviceB = remote.create(localStorageB);
  await Promise.all([deviceA.store.setScope("student", 1), deviceB.store.setScope("student", 1)]);
  await Promise.all([deviceA.store.refresh(), deviceB.store.refresh()]);
  await deviceA.store.change({ sort: "manual", ids: [b, a] });
  await deviceB.store.change({ sort: "manual", ids: [a, c, b] });
  assert.ok(deviceB.statuses.includes("conflict"));
  await deviceB.store.choose("remote");
  assert.deepEqual(deviceB.applied.at(-1), { sort: "manual", ids: [b, a] });
  assert.deepEqual(remote.rows.get("student").ids, [b, a]);

  await deviceB.store.change({ sort: "manual", ids: [a, b] });
  await deviceA.store.refresh();
  await deviceA.store.change({ sort: "manual", ids: [b, c, a] });
  await deviceB.store.change({ sort: "manual", ids: [a, c, b] });
  assert.ok(deviceB.statuses.includes("conflict"));
  await deviceB.store.choose("local");
  assert.deepEqual(remote.rows.get("student").ids, [a, c, b]);
});

test("クラウドに順序がない場合だけ端末に保存したカスタム順を移行する", async () => {
  const remote = remoteService();
  const storage = makeStorage();
  assert.equal(order.write(storage, "cloud:student", { sort: "manual", ids: [b, a] }), true);
  const store = remote.create(storage);
  await store.store.setScope("student", 1);
  await store.store.refresh();
  assert.deepEqual(remote.rows.get("student")?.ids, [b, a]);
  assert.deepEqual(store.applied.at(-1), { sort: "manual", ids: [b, a] });

  const existing = remoteService({ student: { sort: "name", ids: [], revision: "existing" } });
  const staleStorage = makeStorage();
  assert.equal(order.write(staleStorage, "cloud:student", { sort: "manual", ids: [c] }), true);
  const otherDevice = existing.create(staleStorage);
  await otherDevice.store.setScope("student", 1);
  await otherDevice.store.refresh();
  assert.equal(existing.rows.get("student").revision, "existing");
  assert.equal(otherDevice.statuses.at(-1), "conflict");
  assert.deepEqual(order.read(staleStorage, "cloud:student").ids, [c]);
  await otherDevice.store.choose("remote");
  assert.deepEqual(otherDevice.applied.at(-1), { sort: "name", ids: [] });
});

test("既存の並べ方だけが違う場合も選択を待ち、クラウドにある手動順を残す", async () => {
  const remote = remoteService({ student: { sort: "manual", ids: [b, a], revision: randomUUID() } });
  const storage = makeStorage();
  order.write(storage, "cloud:student", { sort: "priority", ids: [] });
  const device = remote.create(storage);
  device.store.setScope("student", 1);
  await device.store.refresh();
  assert.equal(device.statuses.at(-1), "conflict");
  order.write(storage, "cloud:student", { sort: "updated", ids: [] });
  device.store.storageChanged();
  assert.equal(device.statuses.at(-1), "conflict");
  await device.store.choose("local");
  assert.deepEqual(device.applied.at(-1), { sort: "priority", ids: [b, a] });
  assert.equal(remote.rows.get("student").sort, "priority");
});

test("編集中は他タブの変更を保留し、終了後に読み込む。未確認の変更は上書きしない", async () => {
  const storage = makeStorage();
  const remote = remoteService();
  const tab = remote.create(storage), other = remote.create(storage);
  tab.store.setScope("student", 1);
  other.store.setScope("student", 1);
  tab.setBusy(true);
  await other.store.change({ sort: "manual", ids: [a, b] });
  tab.store.storageChanged();
  await tab.store.refresh();
  assert.equal(tab.applied.at(-1).sort, "name");
  tab.setBusy(false);
  await tab.store.refresh();
  assert.deepEqual(tab.applied.at(-1).ids, [a, b]);
  tab.setBusy(true);
  await other.store.change({ sort: "manual", ids: [b, a] });
  tab.store.storageChanged();
  await tab.store.change({ sort: "manual", ids: [c, a, b] });
  assert.equal(tab.statuses.at(-1), "conflict");
  assert.deepEqual(remote.rows.get("student").ids, [b, a]);
});

test("ドラッグ直後の並べ替えと取り消しを最後の状態にまとめ、直前の保存結果を基準にする", async () => {
  const storage = makeStorage(), first = deferred(), writes = [];
  const store = createStore({
    storage, token: randomUUID, apply() {}, status() {}, busy: () => false,
    put: async (owner, layout, revision) => {
      writes.push({ owner, layout, revision });
      return writes.length === 1 ? first.promise : true;
    }
  });
  store.setScope("student", 1);
  const save = store.change({ sort: "manual", ids: [b, a] });
  store.change({ sort: "manual", ids: [c, b, a] });
  store.change({ sort: "name", ids: [] });
  assert.equal(writes.length, 1);
  first.resolve(true);
  await save;
  assert.equal(writes.length, 2);
  assert.equal(writes[1].revision, writes[0].layout.revision);
  assert.equal(writes[1].layout.sort, "name");
  assert.equal(order.readRecord(storage, "cloud:student").pending, null);
});

test("壊れたIDを除外して既存の手動順をクラウドに移す", async () => {
  const remote = remoteService(), storage = makeStorage();
  storage.setItem(order.storageKey("cloud:student"), JSON.stringify({
    sort: "manual", ids: ["bad", a.toUpperCase(), a, b, null], revision: "bad", pending: "bad"
  }));
  const device = remote.create(storage);
  device.store.setScope("student", 1);
  await device.store.refresh();
  assert.deepEqual(remote.rows.get("student").ids, [a, b]);
});

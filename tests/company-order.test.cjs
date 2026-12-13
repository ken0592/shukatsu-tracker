"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const order = require("../company-order.js");
const groupsModel = require("../company-groups.js");
const appSource = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

const group = (key, ...ids) => ({ key, entries: ids.map(id => ({ id })) });

test("ownerごとに安全に保存し、sortと一意な有効IDだけを読む", () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  assert.equal(order.storageKey(""), "");
  assert.deepEqual(order.read(storage, ""), { sort: "name", ids: [] });
  assert.equal(order.write(storage, "", { sort: "manual", ids: ["a"] }), false);
  assert.equal(order.write(storage, "local", {
    sort: "manual", ids: ["b", "a", "b", "", null, 7]
  }), true);
  assert.deepEqual(order.read(storage, "local"), { sort: "manual", ids: ["b", "a"] });
  assert.deepEqual(order.read(storage, "cloud:one"), { sort: "name", ids: [] });
  assert.notEqual(order.storageKey("cloud:one"), order.storageKey("cloud:two"));
});

test("不正データと保存例外は安全な既定値へ戻る", () => {
  const storage = { getItem: () => "{", setItem() { throw Error("quota"); } };
  assert.deepEqual(order.read(storage, "local"), { sort: "name", ids: [] });
  assert.equal(order.write(storage, "local", { sort: "unexpected" }), false);
  const values = new Map([[order.storageKey("local"), JSON.stringify({ sort: "unexpected", ids: ["x", "x"] })]]);
  assert.deepEqual(order.read({ getItem: key => values.get(key) }, "local"), { sort: "name", ids: ["x"] });
});

test("手動順は最初に並んだ選考枝で企業を配置し、未登録企業を安定して末尾に置く", () => {
  const groups = [group("a", "a1", "a2"), group("b", "b1"), group("c", "c1"), group("d", "d1")];
  const result = order.orderGroups(groups, ["c1", "b1", "missing", "c1"]);
  assert.deepEqual(result.map(item => item.key), ["c", "b", "a", "d"]);
  assert.deepEqual(groups.map(item => item.key), ["a", "b", "c", "d"], "the original array is unchanged");
  assert.deepEqual(order.orderGroups(groups, ["a2", "c1"]).map(item => item.key), ["a", "c", "b", "d"]);
});

test("表示中の場所だけを並べ替え、絞り込みで隠れた企業の位置は保つ", () => {
  const groups = [group("a", "a1", "a2"), group("hidden", "h1"), group("b", "b1"), group("c", "c1", "c2")];
  assert.deepEqual(order.mergeOrder(groups, ["c", "a", "b"]), ["c1", "c2", "h1", "a1", "a2", "b1"]);
  assert.deepEqual(order.mergeOrder(groups, ["c", "missing", "c", "a"]), ["c1", "c2", "h1", "b1", "a1", "a2"]);
});

test("名前が変わって表示キーが一致しなくても枝のID順を維持する", () => {
  const groups = [group("new-name", "b", "b2"), group("other", "a")];
  assert.deepEqual(order.mergeOrder(groups, ["other", "old-name"]), ["b", "b2", "a"]);
  assert.deepEqual(order.orderGroups(groups, ["b2", "a"]).map(item => item.key), ["new-name", "other"]);
});

test("app.jsの企業配置保存は絞り込み位置と選考枝を保ち、所有者変更や undo で企業データを変えない", () => {
  const entries = [
    { id: "a1", companyName: "A社", trackType: "夏インターン", sortOrder: 0, memo: "Aメモ", esItems: [{ answer: "AのES" }] },
    { id: "b1", companyName: "B社", trackType: "夏インターン", sortOrder: 1, memo: "Bメモ", esItems: [{ answer: "BのES" }] },
    { id: "b2", companyName: "B社", trackType: "本選考", sortOrder: 2, memo: "本選考の記録", esItems: [{ answer: "Bの本選考ES" }] },
    { id: "c1", companyName: "C社", trackType: "本選考", sortOrder: 3, memo: "Cメモ", esItems: [{ answer: "CのES" }] }
  ];
  const savedEntries = structuredClone(entries);
  const values = new Map();
  const storage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); }
  };
  const state = { mode: "local", session: null, companySort: "name", companyOrderOwner: null, companyOrderIds: [], entries };
  const els = { companySortInput: { value: "name" } };
  const context = {
    state, els, localStorage: storage, window: { SHUKATSU_ORDER: order, SHUKATSU_GROUPS: groupsModel },
    companyLayoutSync: { setScope() {} },
    companyNameCollator: new Intl.Collator("ja"),
    activeEntries: () => state.entries.filter(entry => !entry.deletedAt),
    showToast() {}, Intl, Number, Map, Set, String, Object
  };
  vm.createContext(context);
  for (const name of ["companyOrderOwner", "loadCompanyOrder", "setCompanyOrder", "orderedCompanyGroups", "saveCompanyPlacement", "compareCompanyNames", "sortCompanyEntries"]) {
    const match = appSource.match(new RegExp(`(?:async )?function ${name}\\(`));
    assert.ok(match, `app.js exposes ${name}`);
    const start = match.index;
    const tail = appSource.slice(start);
    const next = tail.slice(1).search(/\n(?:async )?function /u);
    vm.runInContext(next < 0 ? tail : tail.slice(0, next + 1), context, { filename: `app.js:${name}` });
  }

  context.loadCompanyOrder();
  assert.deepEqual(context.state.companyOrderIds, []);
  const undo = context.saveCompanyPlacement(["c1", "a1"]);
  assert.equal(typeof undo, "function");
  assert.equal(state.companySort, "manual");
  assert.deepEqual(Array.from(state.companyOrderIds), ["c1", "b1", "b2", "a1"],
    "reordering filtered cards keeps the hidden company's slot and B's sibling entries together");
  assert.deepEqual(context.orderedCompanyGroups().map(item => item.key), ["c社", "b社", "a社"]);

  const persistedLocal = order.storageKey("local");
  assert.deepEqual(order.read(storage, "local"), { sort: "manual", ids: ["c1", "b1", "b2", "a1"] });
  assert.equal(values.size, 1, "only the device-local order record is written");
  assert.deepEqual(state.entries, savedEntries, "company, branch, memo, ES and database order fields are untouched");

  context.loadCompanyOrder();
  assert.deepEqual(context.orderedCompanyGroups().map(item => item.key), ["c社", "b社", "a社"], "reloading restores the saved manual order");
  state.mode = "cloud";
  state.session = { user: { id: "student-2" } };
  context.loadCompanyOrder();
  assert.equal(state.companySort, "name", "another account begins with its own default order");
  assert.deepEqual(Array.from(state.companyOrderIds), []);
  const cloudOwnerKey = order.storageKey("cloud:student-2");
  assert.notEqual(cloudOwnerKey, persistedLocal);
  assert.equal(values.has(cloudOwnerKey), false, "loading another account does not create or change its record");

  state.session = null;
  state.mode = "local";
  context.loadCompanyOrder();
  assert.deepEqual(context.orderedCompanyGroups().map(item => item.key), ["c社", "b社", "a社"], "returning to local mode restores that saved order");
  undo();
  assert.deepEqual(order.read(storage, "local"), { sort: "name", ids: [] }, "undo restores and saves the previous sort");
  assert.deepEqual(state.entries, savedEntries, "undo also leaves all company data untouched");
  assert.deepEqual([...values.keys()], [persistedLocal]);
});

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
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); }
  };
  const state = { mode: "local", session: null, companySort: "name", companyViewSort: "", companyOrderOwner: null, companyOrderIds: [], entries };
  const els = { companySortInput: { value: "name" } };
  const context = {
    state, els, localStorage: storage, window: { SHUKATSU_ORDER: order, SHUKATSU_GROUPS: groupsModel, SHUKATSU_SORT: require("../company-sort.js") },
    companyLayoutSync: { setScope() {} },
    companyNameCollator: new Intl.Collator("ja"),
    activeEntries: () => state.entries.filter(entry => !entry.deletedAt),
    showToast() {}, Intl, Number, Map, Set, String, Object
  };
  vm.createContext(context);
  for (const name of ["companyOrderOwner", "companyViewSortKey", "readCompanyViewSort", "setCompanyViewSort",
    "loadCompanyOrder", "setCompanyOrder", "orderedCompanyGroups", "saveCompanyPlacement", "compareCompanyNames", "sortCompanyEntries"]) {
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

function viewSortHarness() {
  const entries = [
    { id: "a1", companyName: "A社", trackType: "本選考", status: "気になる", priority: "低" },
    { id: "b1", companyName: "B社", trackType: "本選考", status: "一次面接", priority: "高", deadline: "2026-12-28" },
    { id: "b2", companyName: "B社", trackType: "夏インターン", status: "不採用", priority: "未定" },
    { id: "c1", companyName: "C社", trackType: "本選考", status: "採用", priority: "最優先" }
  ];
  const values = new Map(), writes = [], notices = [];
  let fail = false;
  const storage = {
    getItem: key => { if (fail) throw Error("storage"); return values.get(key) ?? null; },
    setItem: (key, value) => { if (fail) throw Error("quota"); values.set(key, value); },
    removeItem: key => { if (fail) throw Error("quota"); values.delete(key); }
  };
  const state = { mode: "local", session: null, companySort: "name", companyViewSort: "", companyOrderOwner: null,
    companyOrderIds: [], todayKey: "2026-12-27", entries };
  const els = { companySortInput: { value: "name" } };
  const context = {
    state, els, localStorage: storage,
    window: { SHUKATSU_ORDER: order, SHUKATSU_GROUPS: groupsModel, SHUKATSU_SORT: require("../company-sort.js") },
    companyNameCollator: new Intl.Collator("ja"), simpleStatuses: ["気になる", "応募済み", "選考中", "採用", "不採用", "辞退"],
    companyLayoutSync: { setScope() {}, change: value => writes.push(structuredClone(value)) },
    activeEntries: () => state.entries.filter(entry => !entry.deletedAt),
    renderCompanyList() {}, showToast: message => notices.push(message), Intl, Date, Map, Set, String, Object, Number
  };
  vm.createContext(context);
  const names = ["companyOrderOwner", "companyViewSortKey", "readCompanyViewSort", "setCompanyViewSort", "selectCompanySort",
    "loadCompanyOrder", "setCompanyOrder", "applyCloudCompanyLayout", "orderedCompanyGroups", "rankCompanyGroups",
    "saveCompanyPlacement", "compareCompanyNames", "sortCompanyEntries", "priorityScore", "simpleStatus", "toDateInputValue"];
  for (const name of names) {
    const match = appSource.match(new RegExp(`(?:async )?function ${name}\\(`));
    assert.ok(match, `app.js exposes ${name}`);
    const tail = appSource.slice(match.index);
    const next = tail.slice(1).search(/\n(?:async )?function /u);
    vm.runInContext(next < 0 ? tail : tail.slice(0, next + 1), context, { filename: `app.js:${name}` });
  }
  return { context, state, els, storage, values, writes, notices, failStorage: () => { fail = true; } };
}

test("おすすめ順は端末と所有者ごとに保存し、既存の手動配置を保持する", () => {
  const h = viewSortHarness();
  h.context.loadCompanyOrder();
  h.context.setCompanyOrder("manual", ["c1", "b1", "b2", "a1"]);
  h.context.selectCompanySort("smart");
  assert.equal(h.state.companySort, "manual");
  assert.equal(h.state.companyViewSort, "smart");
  assert.equal(h.els.companySortInput.value, "smart");
  assert.deepEqual(order.read(h.storage, "local"), { sort: "manual", ids: ["c1", "b1", "b2", "a1"] });
  assert.equal(h.context.orderedCompanyGroups()[0].key, "b社", "直近の選考が先");
  h.context.loadCompanyOrder();
  assert.equal(h.state.companyViewSort, "smart", "再読み込みでも上書きを復元");
  h.context.selectCompanySort("manual");
  assert.equal(h.state.companyViewSort, "");
  assert.equal(h.els.companySortInput.value, "manual");
  assert.deepEqual(Array.from(h.context.orderedCompanyGroups(), item => item.key), ["c社", "b社", "a社"]);
  h.state.mode = "cloud";
  h.state.session = { user: { id: "one" } };
  h.context.loadCompanyOrder();
  assert.equal(h.state.companyViewSort, "");
  h.context.selectCompanySort("industry");
  assert.equal(h.state.companyViewSort, "industry");
  assert.equal(h.writes.length, 0, "新しい表示順をクラウドに送らない");
  h.state.session = { user: { id: "two" } };
  h.context.loadCompanyOrder();
  assert.equal(h.state.companyViewSort, "");
  h.state.session = { user: { id: "one" } };
  h.context.loadCompanyOrder();
  assert.equal(h.state.companyViewSort, "industry");
});

test("クラウド配置の更新と手動変更の undo で表示順を正しく扱う", () => {
  const h = viewSortHarness();
  h.state.mode = "cloud";
  h.state.session = { user: { id: "one" } };
  h.context.loadCompanyOrder();
  h.context.applyCloudCompanyLayout({ sort: "manual", ids: ["c1", "b1", "b2", "a1"] });
  h.context.selectCompanySort("smart");
  assert.equal(h.writes.length, 0);
  h.context.applyCloudCompanyLayout({ sort: "manual", ids: ["a1", "c1", "b1", "b2"] });
  assert.equal(h.state.companyViewSort, "smart", "別端末の手動順更新でも表示選択を保持");
  assert.equal(h.els.companySortInput.value, "smart");
  const undo = h.context.saveCompanyPlacement(["b1", "a1", "c1"]);
  assert.equal(typeof undo, "function");
  assert.equal(h.state.companyViewSort, "");
  assert.equal(h.els.companySortInput.value, "manual");
  assert.equal(h.writes.at(-1).sort, "manual");
  undo();
  assert.equal(h.state.companyViewSort, "smart");
  assert.equal(h.els.companySortInput.value, "smart");
  assert.ok(h.writes.every(value => ["name", "deadline", "priority", "updated", "manual"].includes(value.sort)));
  h.context.selectCompanySort("deadline");
  assert.equal(h.state.companyViewSort, "");
  assert.equal(h.state.companySort, "deadline");
  assert.equal(h.writes.at(-1).sort, "deadline");
});

test("無効な表示順と保存失敗で既存の手動配置を壊さない", () => {
  const h = viewSortHarness();
  h.context.loadCompanyOrder();
  h.context.setCompanyOrder("manual", ["c1", "a1", "b1", "b2"]);
  h.context.selectCompanySort("smart");
  const before = { sort: h.state.companySort, view: h.state.companyViewSort, ids: Array.from(h.state.companyOrderIds) };
  h.context.selectCompanySort("unknown");
  assert.deepEqual({ sort: h.state.companySort, view: h.state.companyViewSort, ids: Array.from(h.state.companyOrderIds) }, before);
  assert.deepEqual(order.read(h.storage, "local").ids, ["c1", "a1", "b1", "b2"]);
  h.failStorage();
  assert.doesNotThrow(() => h.context.selectCompanySort("event"));
  assert.doesNotThrow(() => h.context.loadCompanyOrder());
  assert.ok(h.notices.some(message => message.includes("保存")), "端末保存失敗を通知する");
});

test("破損した端末設定は無視し、無効なクラウド順を保存しない", () => {
  const h = viewSortHarness();
  h.values.set("shukatsu-tracker-company-sort-view:local", "unknown");
  h.context.loadCompanyOrder();
  assert.equal(h.state.companyViewSort, "");
  assert.equal(h.els.companySortInput.value, "name");
  h.state.mode = "cloud";
  h.state.session = { user: { id: "one" } };
  h.context.loadCompanyOrder();
  assert.equal(h.context.setCompanyOrder("smart", ["a1"]), false);
  assert.equal(h.state.companySort, "name");
  assert.equal(h.writes.length, 0);
});

"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../app.js"), "utf8");
const groups = require("../company-groups.js");

const entry = (id, companyName, status = "選考中", extra = {}) => ({
  id, companyName, status, trackType: "本選考", priority: "未定", ...extra
});

function harness() {
  const h = {
    window: { SHUKATSU_GROUPS: groups },
    trashFilterValue: "trash",
    state: { entries: [], archive: { ids: new Set(), count: 0, rejected: [] },
      archiveView: false, filter: "all", searchQuery: "", deadlineFilter: "all", priorityFilter: "all" },
    simpleStatus: value => value,
    compareCompanyNames: (a, b) => a.companyName.localeCompare(b.companyName),
    daysUntil: () => 0,
    countCharacters: text => text.length
  };
  vm.createContext(h);
  for (const name of ["isTrashed", "isActive", "isFinished", "collectCompanyArchive",
    "matchesStandaloneListFilter", "countEntriesForListFilter", "scheduleItems",
    "priorityScore", "normalizeSearchText", "matchesSearchQuery", "activeEntries", "archiveTargets",
    "archiveUnavailable", "confirmCompanyArchive",
    "deadlineDates", "matchesDeadlineFilter", "matchesPriorityFilter"]) {
    const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
    assert.ok(start >= 0, name);
    const tail = source.slice(start);
    const end = tail.slice(1).search(/\n(?:async )?function /);
    vm.runInContext(end < 0 ? tail : tail.slice(0, end + 1), h, { filename: name + ".js" });
  }
  return h;
}

function actionHarness(id = "a1", archived = false) {
  const h = harness();
  const writes = [];
  const entries = [
    entry("a1", "A社", "不採用", { memo: "テストメモ", esItems: [{ question: "志望理由" }] }),
    entry("a2", "Ａ社", "不採用", { trackType: "夏インターン" }),
    entry("a3", "A社", "辞退", { deletedAt: "2026-01-01" }),
    entry("b", "B社", "選考中")
  ];
  const saved = new Set(archived ? ["a1", "a2"] : []);
  const scope = {};
  Object.assign(h.state, {
    entries, detailEditingId: id, archive: h.collectCompanyArchive(entries, saved),
    pendingStatusChanges: new Set(), pendingSelectionChanges: new Set()
  });
  Object.assign(h, {
    els: { archiveDialog: { close() {} }, toggleArchive: { focus() {} } },
    companyArchive: { mode: "local", set: async (ids, value) => { writes.push([[...ids], value]); return true; } },
    isCurrentUserScope: current => current === scope, prepareBranchNavigation: async () => true,
    renderArchiveControls() {}, showToast() {}
  });
  h.state.archivePrompt = { id, moving: !archived, groups: h.archiveTargets(id), scope };
  return { h, writes };
}

test("移動・復帰は全選考の内部IDだけを一括で保存し、元のESやゴミ箱は変更しない", async () => {
  for (const archived of [false, true]) {
    const { h, writes } = actionHarness("a1", archived);
    const before = structuredClone(h.state.entries);
    await h.confirmCompanyArchive();
    await h.confirmCompanyArchive();
    assert.deepEqual(writes, [[["a1", "a2"], !archived]]);
    assert.deepEqual(h.state.entries, before);
    assert.equal(h.state.archiveSaving, false);
  }
});

test("詳細保存失敗・アカウント切替・確認後の選考追加では保管しない", async () => {
  for (const reason of ["failure", "signed-out", "new-track"]) {
    const { h, writes } = actionHarness();
    h.prepareBranchNavigation = async () => {
      if (reason === "signed-out") h.isCurrentUserScope = () => false;
      if (reason === "new-track") h.state.entries.push(entry("a4", "A社", "選考中", { trackType: "冬インターン" }));
      return reason !== "failure";
    };
    await h.confirmCompanyArchive();
    assert.deepEqual(writes, []);
  }
});

test("まとめて移動する前に不採用でなくなった企業があれば実行しない", async () => {
  const { h, writes } = actionHarness("");
  h.state.entries[0] = { ...h.state.entries[0], status: "選考中" };
  h.state.archive = h.collectCompanyArchive(h.state.entries, new Set());
  await h.confirmCompanyArchive();
  assert.deepEqual(writes, []);
});

test("企業の全選考が保管されたときだけアーカイブに入り、ゴミ箱は除外する", () => {
  const h = harness();
  const entries = [
    entry("a1", "A社"), entry("a2", "Ａ社", "不採用", { trackType: "夏インターン" }),
    entry("b1", "B社", "不採用"), entry("b2", "B社", "不採用", { trackType: "夏インターン" }),
    entry("c1", "C社", "不採用"), entry("c2", "C社", "選考中", { trackType: "夏インターン" }),
    entry("d1", "D社", "不採用"), entry("d2", "D社", "採用", { deletedAt: "2026-01-01" }),
    entry("t1", "ゴミ箱社", "不採用", { deletedAt: "2026-01-01" })
  ];
  const store = new Set(["a1", "a2", "d2", "t1"]);
  const archive = h.collectCompanyArchive(entries, store);
  assert.deepEqual([...archive.ids].sort(), ["a1", "a2"]);
  assert.equal(archive.count, 1);
  assert.deepEqual(Array.from(archive.rejected, group => group.key).sort(), ["b社", "d社"]);
  entries.push(entry("a3", "A社", "気になる", { trackType: "冬インターン" }));
  const next = h.collectCompanyArchive(entries, store);
  assert.equal(next.count, 0);
  assert.equal(next.ids.size, 0, "新しい選考が加わった企業は一覧に戻る");
  store.add("a3");
  assert.equal(h.collectCompanyArchive(entries, store).count, 1);
});

test("不採用と進行中・辞退・採用が混在する企業を不採用候補に含めない", () => {
  const h = harness();
  const entries = [
    entry("a", "A社", "不採用"), entry("b", "B社", "不採用"),
    entry("b2", "B社", "選考中"), entry("c", "C社", "不採用"), entry("c2", "C社", "辞退"),
    entry("d", "D社", "不採用"), entry("d2", "D社", "採用"),
    entry("e", "E社", "不採用")
  ];
  const archive = h.collectCompanyArchive(entries, new Set(["e"]));
  assert.deepEqual(Array.from(archive.rejected, group => group.key), ["a社"]);
});

test("通常一覧とアーカイブは種類・検索・件数を維持し、ゴミ箱は独立する", () => {
  const h = harness();
  h.state.entries = [
    entry("a1", "A社", "不採用"), entry("a2", "A社", "不採用", { trackType: "夏インターン" }),
    entry("b", "B社"), entry("c", "C社", "不採用", { deletedAt: "2026-01-01" })
  ];
  h.state.archive = h.collectCompanyArchive(h.state.entries, new Set(["a1", "a2", "c"]));
  const matches = filter => h.state.entries.filter(e => h.matchesStandaloneListFilter(e, filter)).map(e => e.id);
  assert.deepEqual(matches("all"), ["b"]);
  assert.deepEqual(matches("本選考"), ["b"]);
  assert.deepEqual(matches("trash"), ["c"]);
  assert.equal(h.countEntriesForListFilter("all"), 1);
  h.state.archiveView = true;
  assert.deepEqual(matches("all"), ["a1", "a2"]);
  assert.deepEqual(matches("夏インターン"), ["a2"]);
  assert.deepEqual(matches("trash"), ["c"]);
  assert.equal(h.countEntriesForListFilter("all"), 1, "複数選考でも企業数で数える");
  h.state.searchQuery = "A社";
  assert.equal(h.countEntriesForListFilter("夏インターン"), 1);
  h.state.searchQuery = "B社";
  assert.equal(h.countEntriesForListFilter("all"), 0);
  h.state.archiveView = false;
  assert.equal(h.countEntriesForListFilter("all"), 1);
});

test("アーカイブは予定と締切から除外し、未保管の終了済み選考は既存のカレンダー仕様を保つ", () => {
  const h = harness();
  const entries = [
    entry("a", "A社", "不採用", { deadline: "2026-12-26", eventDate: "2026-12-27", eventType: "面接" }),
    entry("b", "B社", "選考中", { deadline: "2026-12-26" }),
    entry("c", "C社", "不採用", { eventDate: "2026-12-27", eventType: "面接" }),
    entry("d", "D社", "選考中", { deadline: "2026-12-26", deletedAt: "2026-01-01" })
  ];
  h.state.archive = h.collectCompanyArchive(entries, new Set(["a", "d"]));
  for (const view of [false, true]) {
    h.state.archiveView = view;
    assert.deepEqual(Array.from(h.scheduleItems(entries), item => item.entry.id).sort(), ["b", "c"]);
  }
});

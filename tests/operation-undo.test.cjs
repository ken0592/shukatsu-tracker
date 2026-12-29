"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../app.js"), "utf8");

function harness(mode = "local") {
  const nodes = new Map(), notices = [], writes = [], archiveWrites = [];
  const scope = { userId: "owner", version: 1 };
  const previous = { id: "a", companyName: "A社", trackType: "本選考", status: "一次面接", updatedAt: "v1" };
  const saved = { ...previous, status: "不採用", memo: "残すメモ", updatedAt: "v2" };
  const state = { mode, entries: [saved], pendingStatusChanges: new Set(), pendingSelectionChanges: new Set(), archiveSaving: false };
  let current = true, archived = true, refreshed = 0, renders = 0, timer;
  const request = {
    update(value) { writes.push(["update", value]); return this; },
    eq(key, value) { writes.push([key, value]); return this; },
    async select() { return { data: [{ ...saved, status: previous.status, updatedAt: "v3" }] }; }
  };
  const h = {
    state, document: { querySelector(key) { if (!nodes.has(key)) nodes.set(key, {}); return nodes.get(key); } },
    window: { clearTimeout() {}, setTimeout(fn) { timer = fn; return 1; } },
    isCurrentUserScope: () => current, isTrashed: entry => Boolean(entry.deletedAt),
    archiveUnavailable: () => state.archiveSaving,
    companyArchive: {
      mode, busy: false, has: () => archived,
      async refresh() { refreshed++; return true; },
      async set(ids, value) { archiveWrites.push([[...ids], value]); archived = value; return true; }
    },
    supabaseClient: { from: () => request }, fromDbEntry: row => row,
    fetchCloudEntry: async () => ({ ...saved, status: "応募済み", updatedAt: "v3" }),
    saveLocalEntries: entries => { writes.push(entries); return true; },
    render() { renders++; }, renderArchiveControls() {}, showToast: value => notices.push(value)
  };
  vm.createContext(h);
  for (const name of ["offerOperationUndo", "clearOperationUndo", "runOperationUndo", "undoStatusOperation", "undoArchiveOperation"]) {
    const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
    assert.ok(start >= 0, name);
    const tail = source.slice(start), end = tail.slice(1).search(/\n(?:async )?function /);
    vm.runInContext(tail.slice(0, end + 1), h);
  }
  return { h, state, previous, saved, scope, nodes, notices, writes, archiveWrites, request,
    invalidate() { current = false; }, setArchived(value) { archived = value; },
    timer: () => timer, refreshed: () => refreshed, renders: () => renders };
}

test("進捗の取り消しは旧形式の詳細な進捗を復元し、他の情報を保つ", async () => {
  for (const mode of ["local", "cloud"]) {
    const x = harness(mode);
    assert.equal(await x.h.undoStatusOperation(x.previous, x.saved, x.scope), true);
    assert.equal(x.state.entries[0].status, "一次面接");
    assert.equal(x.state.entries[0].memo, "残すメモ");
    assert.equal(x.state.pendingStatusChanges.size, 0);
    if (mode === "cloud") assert.deepEqual(JSON.parse(JSON.stringify(x.writes)), [
      ["update", { status: "一次面接" }], ["id", "a"], ["user_id", "owner"], ["updated_at", "v2"], ["status", "不採用"]
    ]);
  }
});

test("進捗の競合・削除・処理中・アカウント切替では書き込まない", async () => {
  for (const reason of ["status", "updated", "deleted", "pending", "scope"]) {
    const x = harness();
    if (reason === "status") x.state.entries = [{ ...x.saved, status: "採用" }];
    if (reason === "updated") x.state.entries = [{ ...x.saved, updatedAt: "v3" }];
    if (reason === "deleted") x.state.entries = [{ ...x.saved, deletedAt: "today" }];
    if (reason === "pending") x.state.pendingSelectionChanges.add("a");
    if (reason === "scope") x.invalidate();
    assert.equal(await x.h.undoStatusOperation(x.previous, x.saved, x.scope), false, reason);
    assert.equal(x.writes.length, 0, reason);
  }
});

test("クラウドの競合と通信中のアカウント切替で古い応答を適用しない", async () => {
  const conflict = harness("cloud");
  conflict.request.select = async () => ({ data: [] });
  assert.equal(await conflict.h.undoStatusOperation(conflict.previous, conflict.saved, conflict.scope), false);
  assert.equal(conflict.state.entries[0].status, "応募済み");
  const switched = harness("cloud");
  switched.request.select = async () => { switched.invalidate(); return { data: [{ status: "一次面接" }] }; };
  assert.equal(await switched.h.undoStatusOperation(switched.previous, switched.saved, switched.scope), false);
  assert.equal(switched.state.entries[0].status, "不採用");
  assert.equal(switched.renders(), 0);
});

test("アーカイブ移動と復帰を対象IDだけ逆方向に戻し、クラウドは最新状態を確認する", async () => {
  for (const moving of [true, false]) for (const mode of ["local", "cloud"]) {
    const x = harness(mode);
    x.setArchived(moving);
    assert.equal(await x.h.undoArchiveOperation(["a"], moving, x.scope), true);
    assert.deepEqual(x.archiveWrites, [[["a"], !moving]]);
    assert.equal(x.refreshed(), mode === "cloud" ? 1 : 0);
    assert.equal(x.state.archiveSaving, false);
    assert.equal(x.state.entries[0].memo, "残すメモ");
  }
});

test("アーカイブの状態変更・削除・ログアウト・保存失敗を扱う", async () => {
  for (const reason of ["changed", "deleted", "scope", "failed"]) {
    const x = harness("cloud");
    if (reason === "changed") x.setArchived(false);
    if (reason === "deleted") x.state.entries = [{ ...x.saved, deletedAt: "today" }];
    if (reason === "scope") x.h.companyArchive.refresh = async () => { x.invalidate(); return true; };
    if (reason === "failed") x.h.companyArchive.set = async () => false;
    assert.equal(await x.h.undoArchiveOperation(["a"], true, x.scope), false, reason);
    assert.equal(x.archiveWrites.length, 0, reason);
  }
});

test("案内は最新操作だけを表示し、重複実行を防ぎ、期限とアカウントを確認する", async () => {
  const x = harness();
  let old = 0, latest = 0;
  x.h.offerOperationUndo("旧", x.scope, async () => { old++; return true; });
  const oldTimer = x.timer();
  x.h.offerOperationUndo("新", x.scope, async () => { latest++; return true; });
  oldTimer();
  assert.equal(x.nodes.get("#operationUndo").hidden, false);
  await Promise.all([x.h.runOperationUndo(), x.h.runOperationUndo()]);
  assert.equal(old, 0);
  assert.equal(latest, 1);
  assert.equal(x.nodes.get("#operationUndo").hidden, true);
  x.h.offerOperationUndo("期限", x.scope, async () => true);
  x.timer()();
  assert.equal(x.nodes.get("#operationUndo").hidden, true);
  x.h.offerOperationUndo("切替", x.scope, async () => { latest++; return true; });
  x.invalidate();
  await x.h.runOperationUndo();
  assert.equal(latest, 1);
});

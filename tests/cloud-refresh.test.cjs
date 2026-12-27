"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const app = fs.readFileSync(require.resolve("../app.js"), "utf8");
const start = app.indexOf("async function loadCloudData()");
const end = app.indexOf("async function refreshCloudEntryColumnSupport", start);

function harness() {
  const state = {
    session: { user: { id: "owner" } }, cloudRequestId: 0, entries: ["以前の企業"], templates: ["以前の型"]
  };
  const calls = [];
  const context = vm.createContext({
    state,
    captureUserScope: () => state.session.user.id,
    isCurrentUserScope: user => user === state.session?.user?.id,
    refreshCloudEntryColumnSupport: async () => {},
    refreshCompanyPins() {},
    refreshCompanyLayout() {},
    companyOrderOwner: () => "cloud:owner",
    companyArchive: { setScope() {}, async refresh() {} },
    renderMode() {}, render() { calls.push(state.cloudLoadError); },
    fromDbEntry: row => row, fromDbTemplate: row => row,
    supabaseClient: { from: table => ({ select: () => ({ order: () => context.read(table) }) }) }
  });
  vm.runInContext(app.slice(start, end), context);
  return { state, calls, context };
}

test("型だけの取得失敗では以前の型を残し、再同期で両方を更新する", async () => {
  const { state, context } = harness();
  context.read = table => table === "entries" ? { data: ["新しい企業"] } : { error: new Error("offline") };
  await context.loadCloudData();
  assert.deepEqual(state.entries, ["新しい企業"]);
  assert.deepEqual(state.templates, ["以前の型"]);
  assert.match(state.cloudLoadError, /ESの型/);
  assert.equal(state.loading, false);
  context.read = table => ({ data: [table] });
  await context.loadCloudData();
  assert.deepEqual(state.templates, ["es_templates"]);
  assert.equal(state.cloudLoadError, "");
});

test("通信例外があっても読み込み中の表示から復帰し、元データを失わない", async () => {
  const { state, context } = harness();
  context.read = async () => { throw new Error("offline"); };
  await context.loadCloudData();
  assert.ok(state.cloudLoadError);
  assert.deepEqual(state.entries, ["以前の企業"]);
  assert.deepEqual(state.templates, ["以前の型"]);
  assert.equal(state.loading, false);
});

test("前の同期や別アカウントの応答で最新データを書き換えない", async () => {
  for (const signedOut of [true, false]) {
    const { state, context, calls } = harness();
    const pending = [];
    context.read = () => new Promise(resolve => pending.push(resolve));
    const old = context.loadCloudData();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(pending.length, 2);
    if (signedOut) {
      state.session = null;
      state.entries = [];
      state.templates = [];
    } else {
      context.read = table => ({ data: [table] });
      await context.loadCloudData();
    }
    pending.forEach(resolve => resolve({ data: ["遅れて届いた記録"] }));
    await old;
    assert.deepEqual(state.entries, signedOut ? [] : ["entries"]);
    assert.deepEqual(state.templates, signedOut ? [] : ["es_templates"]);
    assert.equal(calls.length, signedOut ? 0 : 1);
  }
});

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

test("通常の起動は企業データを一度だけ取得し、空の一覧ではゴミ箱の対応状況を確認する", async () => {
  const { state, context } = harness();
  let probes = 0;
  context.refreshCloudEntryColumnSupport = async () => { probes++; };
  context.read = table => ({ data: table === "entries" ? [{ id: "1", deleted_at: null }] : [] });
  await context.loadCloudData();
  assert.equal(state.cloudDeletedAtAvailable, true);
  assert.equal(probes, 0);
  context.read = () => ({ data: [] });
  await context.loadCloudData();
  assert.equal(probes, 1);
  context.read = table => ({ data: table === "entries" ? [{ id: "2" }] : [] });
  await context.loadCloudData();
  assert.equal(probes, 2, "旧形式の列も確認する");
});

test("初回のセッション通知が重複しても二重に同期せず、アカウント変更は反映する", async () => {
  const { state, context } = harness();
  let onAuth;
  const loaded = [];
  const initial = state.session;
  Object.assign(context, {
    initMascot() {}, navigator: {}, hasCloudConfig: true,
    window: { setTimeout: callback => callback() },
    clearUserScopedUiState() { state.entries = []; },
    loadCloudData: async () => { loaded.push(state.session.user.id); }
  });
  context.supabaseClient.auth = {
    getSession: async () => ({ data: { session: initial } }),
    onAuthStateChange: fn => { onAuth = fn; }
  };
  vm.runInContext(app.slice(app.indexOf("async function init()"), app.indexOf("function clearUserScopedUiState(")), context);
  await context.init();
  onAuth("INITIAL_SESSION", initial);
  assert.deepEqual(loaded, ["owner"]);
  onAuth("SIGNED_IN", { user: { id: "other" } });
  assert.deepEqual(loaded, ["owner", "other"]);
  assert.equal(state.entries.length, 0);
});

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

"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const app = fs.readFileSync(require.resolve("../app.js"), "utf8");
const html = fs.readFileSync(require.resolve("../index.html"), "utf8");

function harness() {
  const state = {
    mode: "cloud", session: { access_token: "test", user: { id: "u" } },
    entries: [{ id: "a", companyName: "テスト企業", logoUrl: "" }], loading: false, bulkIcons: null
  };
  const els = Object.fromEntries(["moreActions", "bulkIconControls", "bulkIconButton", "bulkIconAiOption",
    "bulkIconAi", "cancelBulkIconButton", "bulkIconStatus"].map((id) => [id, { dataset: {} }]));
  els.bulkIconAi.checked = true;
  const calls = [], jobs = [];
  const window = {
    SHUKATSU_AI_PRIVACY: { enabled: () => true },
    CareerAI: { send: async (body, options) => { calls.push({ body, options }); return { suggestions: [] }; } },
    SHUKATSU_ICONS: {
      needsIcon: (entry) => !entry.logoUrl,
      fillMissingIcons: async (options) => { jobs.push(options); }
    }
  };
  const context = { state, els, window, AbortController, captureUserScope: () => "u",
    isCurrentUserScope: () => true, showToast: () => {} };
  const start = app.indexOf("function sendIconAliases(");
  const end = app.indexOf("async function saveBulkIcon(", start);
  const handleStart = app.indexOf("async function handleBulkIcons(");
  const handleEnd = app.indexOf("function renderCompanyList(", handleStart);
  assert.ok(start >= 0 && end > start && handleStart >= 0 && handleEnd > handleStart);
  vm.createContext(context);
  vm.runInContext(app.slice(start, end) + "\n" + app.slice(handleStart, handleEnd), context);
  return { state, els, window, calls, jobs, context };
}

test("ログイン中は自動再検索が初期状態で有効で、利用枠と送信先を表示する", () => {
  assert.match(html, /id="bulkIconAi"[^>]*\bchecked\b/u);
  assert.match(html, /見つからない企業はQwenで自動再検索/u);
  assert.match(html, /企業名だけをCloudflareに送信/u);
  assert.match(html, /アイコンが見つからない場合、企業名だけをCloudflareに送り/u);
  const h = harness();
  h.context.renderBulkIcons();
  assert.equal(h.els.bulkIconAiOption.hidden, false);
  assert.equal(h.els.bulkIconAi.checked, true);
  assert.equal(h.context.iconAliasSearch(), h.context.iconAliasSearch());
});

test("ブラウザでAI送信が禁止されていれば一括検索にもQwenを渡さない", async () => {
  const h = harness();
  h.window.SHUKATSU_AI_PRIVACY.enabled = () => false;
  h.context.renderBulkIcons();
  assert.equal(h.els.bulkIconAiOption.hidden, true);
  await h.context.handleBulkIcons();
  assert.equal(h.jobs[0].suggestAliases, null);
});

test("一括設定はQwenを利用し、停止を選んだ場合は次回に既定へ戻す", async () => {
  const h = harness();
  await h.context.handleBulkIcons();
  assert.equal(h.jobs.length, 1);
  const signal = new AbortController().signal;
  await h.jobs[0].suggestAliases(["テスト企業"], signal);
  assert.equal(h.calls[0].body.task, "icon-aliases");
  assert.deepEqual(h.calls[0].body.names, ["テスト企業"]);
  assert.equal(h.calls[0].options.signal, signal);
  h.els.bulkIconAi.checked = false;
  h.context.renderBulkIcons();
  assert.equal(h.els.bulkIconAi.checked, false, "画面更新で利用者の選択を消さない");
  await h.context.handleBulkIcons();
  assert.equal(h.jobs[1].suggestAliases, null);
  assert.equal(h.els.bulkIconAi.checked, true);
});

test("端末保存と未ログインではAIを送信せず、アカウント変更時にキャッシュを破棄する", async () => {
  const h = harness();
  h.state.session = null;
  assert.equal(h.context.iconAliasSearch(), null);
  h.context.renderBulkIcons();
  assert.equal(h.els.bulkIconAiOption.hidden, true);
  h.state.mode = "local";
  await h.context.handleBulkIcons();
  assert.equal(h.jobs[0].suggestAliases, null);
  assert.equal(h.calls.length, 0);
  const clear = app.slice(app.indexOf("function clearUserScopedUiState("), app.indexOf("function captureUserScope("));
  assert.match(clear, /resetAiCache\?\.\(\)/u);
  assert.match(clear, /bulkIconAi\.checked = true/u);
});

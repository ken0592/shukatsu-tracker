"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const start = source.indexOf("async function handleImportLocalEntries()");
const end = source.indexOf("async function loadCloudData()", start);
assert.ok(start >= 0 && end > start, "local migration handler must remain extractable");
const handlerSource = source.slice(start, end);

const keys = ["entries", "pending", "backup"];
function makeHarness(options = {}) {
  const values = new Map(keys.map((key) => [key, `${key}-original`]));
  const removed = [];
  const messages = [];
  const confirms = [];
  const localEntries = [{ id: "local-id", companyName: "端末社", logoUrl: "https://example.com/logo.png" }];
  const upsertCalls = [];
  const context = vm.createContext({
    storageKey: keys[0], storagePendingKey: keys[1], storageBackupKey: keys[2],
    state: { entries: [], session: { user: { id: "user-1" } }, cloudDeletedAtAvailable: true },
    readSavedLocalEntries: () => {
      if (options.duringRead) options.duringRead(values);
      return localEntries;
    },
    isTrashed: (entry) => Boolean(entry.deletedAt),
    window: { confirm: (message) => { confirms.push(message); return true; } },
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      removeItem: (key) => {
        removed.push(key);
        values.delete(key);
        if (options.duringRemove) options.duringRemove(key, values);
      }
    },
    showToast: (message) => messages.push(message),
    captureUserScope: () => "scope-1",
    isCurrentUserScope: () => true,
    prepareBackupEntryRestore: () => options.restorePlan || { upserts: localEntries, blockingIssues: [] },
    toDbEntry: (entry) => ({ ...entry, logoUrl: "" }),
    cloudEntryErrorMessage: (error) => error.message,
    supabaseClient: { from: () => ({ upsert: (payload, config) => {
      upsertCalls.push({ payload, config });
      if (options.duringUpsert) options.duringUpsert(values);
      if (options.rejectUpsert) return Promise.reject(options.rejectUpsert);
      return Promise.resolve({ error: options.error || null });
    } }) },
    loadCloudData: async () => {}
  });
  vm.runInContext(`${handlerSource}\nglobalThis.runMigration = handleImportLocalEntries;`, context);
  return {
    run: () => context.runMigration(), values, removed, messages, confirms, upsertCalls
  };
}

const test = require("node:test");

test("長文メモ統合の競合があればクラウド保存前に中止し、端末データを残す", async () => {
  const h = makeHarness({ restorePlan: { upserts: [], blockingIssues: [{ field: "memo" }] } });
  await h.run();
  assert.equal(h.upsertCalls.length, 0);
  assert.deepEqual(h.removed, []);
  assert.match(h.messages[0], /長いメモ/u);
  assert.match(h.messages[0], /端末に残っています/u);
});

test("通信エラーで移行元を削除しない", async () => {
  const h = makeHarness({ error: new Error("通信エラー") });
  await h.run();
  assert.deepEqual(h.removed, []);
  assert.equal(h.values.get("entries"), "entries-original");
  assert.deepEqual(h.messages, ["通信エラー"]);
});

test("通信例外でも移行元を削除しない", async () => {
  const h = makeHarness({ rejectUpsert: new Error("接続できません") });
  await h.run();
  assert.deepEqual(h.removed, []);
  assert.equal(h.values.get("entries"), "entries-original");
  assert.deepEqual(h.messages, ["接続できません"]);
});

test("移行中に別タブで端末データが更新されたら更新分を残す", async () => {
  const h = makeHarness({ duringUpsert: (values) => values.set("pending", "pending-new") });
  await h.run();
  assert.deepEqual(h.removed, []);
  assert.equal(h.values.get("pending"), "pending-new");
  assert.match(h.messages[0], /端末にも残しています/u);
});

test("初回読み込み前後で端末データが変わった場合は削除しない", async () => {
  const h = makeHarness({ duringRead: (values) => values.set("entries", "entries-new") });
  await h.run();
  assert.deepEqual(h.removed, []);
  assert.equal(h.values.get("entries"), "entries-new");
  assert.match(h.messages[0], /端末にも残しています/u);
});

test("削除中に別タブが更新したキーを削除しない", async () => {
  const h = makeHarness({ duringRemove: (key, values) => {
    if (key === "entries") values.set("pending", "pending-new");
  } });
  await h.run();
  assert.deepEqual(h.removed, ["entries", "backup"]);
  assert.equal(h.values.get("pending"), "pending-new");
  assert.match(h.messages[0], /端末にも残しています/u);
});

test("確認文で企業データのみ、統合条件と画像URL除外を説明する", async () => {
  const h = makeHarness();
  await h.run();
  assert.match(h.confirms[0], /企業データ/u);
  assert.match(h.confirms[0], /同じ企業・種類/u);
  assert.match(h.confirms[0], /空欄と新しいメモ/u);
  assert.match(h.confirms[0], /画像URLは移しません/u);
  assert.match(h.confirms[0], /ESの型は対象外/u);
  assert.equal(h.upsertCalls[0].payload[0].logoUrl, "");
});

test("移行中に更新がなければ正常終了後に企業データを削除する", async () => {
  const h = makeHarness();
  await h.run();
  assert.deepEqual(h.removed, keys);
  assert.equal(h.messages[0], "企業データをクラウドへ移しました。");
});

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const model = require("../company-groups.js");
const source = fs.readFileSync(require.resolve("../app.js"), "utf8");
const entry = (id, trackType = "インターン", extra = {}) => ({ id, companyName: "A社", trackType, memo: "残すメモ", esItems: [{ answer: "元のES" }], status: "一次面接", updatedAt: "old", ...extra });
const result = (rows) => model.resultSummary(rows);
function load(context, names) {
  vm.createContext(context);
  for (const name of names) {
    const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
    const tail = source.slice(start);
    const end = tail.slice(1).search(/\n(?:async )?function /);
    vm.runInContext(tail.slice(0, end + 1), context);
  }
  return context;
}

test("同じ企業の選考は1グループにまとまり、全選考の記録を保持する", () => {
  const rows = [entry("s", "夏インターン", { companyName: "Ａ 社" }), entry("w", "冬インターン"), entry("b", "本選考", { companyName: "B社" })];
  const groups = model.group(rows);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].entries.map((e) => e.id), ["s", "w"]);
  assert.equal(model.branches([...rows, entry("trash", "本選考", { deletedAt: "today" })], rows[0]).length, 2);
  assert.equal(rows[0].esItems[0].answer, "元のES");
});

test("新しい枝は企業情報だけを引き継ぎ、他の枝のES・メモ・進捗に触れない", () => {
  const original = entry("s", "夏インターン", { mypageUrl: "https://company.example", deadline: "2026-08-01", logoUrl: "https://company.example/icon.png" });
  const draft = model.branchDraft(original, "冬インターン", "w", "now");
  assert.equal(draft.companyName, original.companyName);
  assert.equal(draft.mypageUrl, original.mypageUrl);
  assert.equal(draft.logoUrl, original.logoUrl);
  assert.equal(draft.status, "応募予定");
  assert.equal(draft.memo, "");
  assert.equal(draft.deadline, "");
  assert.deepEqual(draft.esItems, []);
  assert.equal(original.memo, "残すメモ");
  assert.equal(model.branchDraft(original, "invalid", "x", "now"), null);
  assert.deepEqual(model.availableTracks([original, entry("trash", "冬インターン", { deletedAt: "today" })], original), ["秋インターン", "早期選考", "本選考"]);
});

test("季節インターン枝は夏・秋・冬の順で追加候補に並ぶ", () => {
  assert.deepEqual(model.tracks.slice(0, 3), ["夏インターン", "秋インターン", "冬インターン"]);
  const original = entry("summer", "夏インターン");
  assert.deepEqual(model.availableTracks([original], original), ["秋インターン", "冬インターン", "早期選考", "本選考"]);
  const draft = model.branchDraft(original, "秋インターン", "autumn", "now");
  assert.equal(draft.trackType, "秋インターン");
});

function migrationHarness(mode = "local") {
  const state = { mode, entries: [entry("a"), entry("b", "インターン", { companyName: "B社" })], session: { user: { id: "owner" } } };
  const scope = { userId: "owner" }, calls = [];
  let current = true;
  const context = { state, window: { SHUKATSU_GROUPS: model }, captureUserScope: () => scope,
    isCurrentUserScope: () => current, activeEntries: () => state.entries.filter((e) => !e.deletedAt),
    renderSummerMigration() {}, renderCompanyList() {}, render() {}, saveLocalEntries: () => true,
    fromDbEntry: (row) => row };
  const request = { update: (data) => { calls.push(["update", data]); return request; }, eq: (key, value) => { calls.push([key, value]); return request; }, select: async () => ({ data: [] }) };
  context.supabaseClient = { from: () => request };
  load(context, ["handleSummerMigration"]);
  return { context, state, calls, request, invalidate: () => { current = false; state.entries = []; state.summerMigration = null; } };
}

test("未分類の一括移動は種類だけを変え、再実行や重複でも記録を失わない", async () => {
  const h = migrationHarness();
  const originals = structuredClone(h.state.entries);
  await h.context.handleSummerMigration();
  assert.equal(h.state.summerMigration.saved, 2);
  h.state.entries.forEach((e, i) => assert.deepEqual(JSON.parse(JSON.stringify(e)), { ...originals[i], trackType: "夏インターン", updatedAt: e.updatedAt }));
  await h.context.handleSummerMigration();
  assert.equal(h.state.summerMigration.saved, 0);
  assert.equal(model.canMoveToSummer([entry("a"), entry("summer", "夏インターン")], entry("a")), false);
  const failed = migrationHarness();
  failed.context.saveLocalEntries = () => false;
  await failed.context.handleSummerMigration();
  assert.equal(failed.state.entries[0].trackType, "インターン");
  assert.match(failed.state.summerMigration.error, /保存できなかった/);
});

test("クラウド移動は所有者と更新日時で保護し、ログアウト後の応答を破棄する", async () => {
  const h = migrationHarness("cloud");
  let resolve;
  h.request.select = () => new Promise((done) => { resolve = done; });
  const work = h.context.handleSummerMigration();
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls)), [["update", { track_type: "夏インターン" }], ["id", "a"], ["user_id", "owner"], ["track_type", "インターン"], ["updated_at", "old"]]);
  h.invalidate(); resolve({ data: [entry("a", "夏インターン")] }); await work;
  assert.equal(h.state.entries.length, 0);
});

test("枝の切り替えでは未保存の変更を先に保存し、失敗時は移動しない", async () => {
  let saves = 0, closed = 0;
  const opened = [];
  const state = { detailEditingId: "a", detailBaseEntry: { esItems: [], memo: "before", interviewNotes: "" }, entries: [entry("a"), entry("b", "冬インターン")] };
  const context = { state, els: { companyDetailDialog: { open: true }, detailMemoInput: { value: "after" }, detailInterviewNotesInput: { value: "" } },
    captureUserScope: () => ({}), isCurrentUserScope: () => true, collectDetailEsItems: () => [],
    closeCompanyDetail: () => { closed++; }, openCompanyDetail: (id) => opened.push(id), isTrashed: (e) => Boolean(e.deletedAt),
    handleDetailSubmit: async () => { saves++; return false; } };
  load(context, ["prepareBranchNavigation", "switchCompanyBranch"]);
  await context.switchCompanyBranch("b");
  assert.equal(saves, 1); assert.deepEqual(opened, []); assert.equal(closed, 0);
  context.handleDetailSubmit = async () => true;
  await context.switchCompanyBranch("b");
  assert.deepEqual(opened, ["b"]);
  context.els.detailMemoInput.value = "before";
  await context.prepareBranchNavigation();
  assert.equal(closed, 1);
});

test("本選考と早期選考の内定を優先し、他の終了結果があれば一部選考の内定と表示する", () => {
  assert.deepEqual(result([entry("a", "本選考", { status: "内定" })]), { kind: "offer", label: "内定" });
  assert.deepEqual(result([
    entry("a", "本選考", { status: "採用" }),
    entry("b", "早期選考", { status: "落選" }),
    entry("c", "冬インターン", { status: "参加済み" })
  ]), { kind: "offer", label: "内定あり" });
  assert.deepEqual(result([entry("a", "早期選考", { status: "採用" })]), { kind: "offer", label: "内定" });
  assert.equal(result([entry("a", "冬インターン", { status: "採用" })]).kind, "internship-success");
  assert.equal(result([entry("a", "冬インターン", { status: "内定" })]).label, "インターン合格");
  assert.equal(result([entry("a", "本選考", { status: "採用" }), entry("b", "冬インターン", { status: "不採用" })]).label, "内定あり");
});

test("インターンの通過と参加決定は就職の内定と区別する", () => {
  for (const status of ["インターン選考通過", "インターン参加決定", "参加済み"]) {
    assert.deepEqual(result([entry("i", "夏インターン", { status })]), { kind: "internship-success", label: "インターン合格" });
  }
  assert.equal(result([entry("i", "秋インターン", { status: "選考通過" })]), null);
  assert.equal(result([entry("i", "本選考", { status: "選考通過" })]), null);
});

test("不採用と落選は継続中の選考を隠さず一社全体の不採用とも表示しない", () => {
  assert.deepEqual(result([entry("a", "本選考", { status: "落選" })]), { kind: "rejected", label: "不採用" });
  assert.deepEqual(result([
    entry("a", "本選考", { status: "不採用" }),
    entry("b", "早期選考", { status: "一次面接" })
  ]), { kind: "mixed", label: "一部不採用" });
  assert.deepEqual(result([
    entry("a", "本選考", { status: "落選" }),
    entry("b", "夏インターン", { status: "インターン参加決定" })
  ]), { kind: "mixed", label: "合格・不採用あり" });
});

test("辞退を不採用と分け、混在時は内定や成功を誤表示しない", () => {
  assert.deepEqual(result([entry("a", "本選考", { status: "辞退" })]), { kind: "withdrawn", label: "辞退" });
  assert.deepEqual(result([
    entry("a", "本選考", { status: "辞退" }),
    entry("b", "冬インターン", { status: "一次面接" })
  ]), { kind: "withdrawn", label: "辞退あり" });
  assert.deepEqual(result([
    entry("a", "本選考", { status: "辞退" }),
    entry("b", "早期選考", { status: "落選" })
  ]), { kind: "mixed", label: "不採用・辞退" });
  assert.equal(result([entry("a", "本選考", { status: "選考中" })]), null);
  assert.equal(result([entry("a", "本選考", { status: "落選", deletedAt: "today" })]), null);
});

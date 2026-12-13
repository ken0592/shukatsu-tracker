const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function loadCareerAssistant() {
  const source = fs.readFileSync(require.resolve("../career-assistant.js"), "utf8");
  const context = { document: { readyState: "loading", addEventListener() {} }, setTimeout };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(source, context);
  return context.CareerAssistant;
}

const entry = {
  id: "acme", companyName: "株式会社サンプル", trackType: "本選考", status: "一次面接",
  deadline: "2027-01-10", eventDate: "2027-01-05", eventType: "面接",
  esItems: [{ question: "学生時代に力を入れたことは？", variants: [{ label: "提出版", answer: "メール user@example.com の私が取り組みました" }] }]
};

test("プレビューは選択した企業とチェックした情報だけを含める", () => {
  const career = loadCareerAssistant();
  const redact = value => value.replace(/user@example\.com/gu, "[メール]");
  const preview = career.buildContextPreview([entry, { ...entry, id: "other", companyName: "別企業" }], {
    selectedIds: ["acme"], deadlines: false, es: false
  }, redact);
  assert.match(preview, /株式会社サンプル/);
  assert.match(preview, /一次面接/);
  assert.doesNotMatch(preview, /別企業|締切|学生時代|user@example\.com/);
});

test("締切・予定とESは明示的に選んだときだけ追加され、プレビューにも伏せ字を反映する", () => {
  const career = loadCareerAssistant();
  const redact = value => value.replace(/user@example\.com/gu, "[メール]");
  const preview = career.buildContextPreview([entry], { selectedIds: ["acme"], deadlines: true, es: true, today: "2027-01-01" }, redact);
  assert.match(preview, /締切: 2027-01-10/);
  assert.match(preview, /次の予定: 2027-01-05（あと4日） \(面接\)/);
  assert.match(preview, /学生時代に力を入れたこと/);
  assert.match(preview, /\[メール\]/);
  assert.doesNotMatch(preview, /user@example\.com/);
});

test("未選択なら企業情報を返さず、contextは10,000文字に制限される", () => {
  const career = loadCareerAssistant();
  const longEntry = { ...entry, companyName: "会".repeat(12000), status: "" };
  assert.equal(career.buildContextPreview([entry], { selectedIds: [] }), "");
  const preview = career.buildContextPreview([longEntry], { selectedIds: ["acme"] }, value => value);
  assert.ok(Array.from(preview).length <= 10000);
});

test("企業別トレンドは進行中・内定・不採用・辞退を別に数え、選択したデータだけを使う", () => {
  const career = loadCareerAssistant();
  const rows = [
    { id: "a", companyName: "A社", status: "一次面接" },
    { id: "b", companyName: "B社", status: "内定" },
    { id: "c", companyName: "C社", status: "不採用" },
    { id: "d", companyName: "D社", status: "辞退" },
    { id: "x", companyName: "対象外", status: "内定" }
  ];
  const summary = career.buildTrendSummary(rows.slice(0, 4));
  assert.match(summary, /対象選考: 4件/);
  assert.match(summary, /選考進行中: 1件/);
  assert.match(summary, /応募前・検討中: 0件/);
  assert.match(summary, /終了: 3件/);
  assert.match(summary, /内定・採用: 1件/);
  assert.match(summary, /不採用・落選: 1件/);
  assert.match(summary, /辞退: 1件/);
  assert.doesNotMatch(summary, /対象外/);
});

test("期限表示は日本時間の基準日で残日数と超過日数を出す", () => {
  const career = loadCareerAssistant();
  const rows = [
    { id: "a", companyName: "A社", deadline: "2027-01-12", eventDate: "2027-01-01", eventType: "面接" }
  ];
  const preview = career.buildContextPreview(rows, { selectedIds: ["a"], deadlines: true, today: "2027-01-10" }, value => value);
  assert.match(preview, /締切: 2027-01-12（あと2日）/);
  assert.match(preview, /次の予定: 2027-01-01（9日超過） \(面接\)/);
});

test("AIへは企業ID・マイページID・URLなどの認証用項目を含めない", () => {
  const career = loadCareerAssistant();
  const credentialEntry = {
    ...entry,
    id: "id-secret",
    mypageId: "login-secret",
    mypageUrl: "https://private.example/login",
    interviewNotes: "internal-only",
    memo: "private memo"
  };
  const preview = career.buildContextPreview([credentialEntry], { selectedIds: ["id-secret"] }, value => value);
  assert.match(preview, /株式会社サンプル/);
  assert.doesNotMatch(preview, /id-secret|login-secret|private\.example|internal-only|private memo/);
});

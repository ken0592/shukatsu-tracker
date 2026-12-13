"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const ai = require("../ai.js");
const enhanced = require("../ai-es.js");

function sampleReview(overrides = {}) {
  return {
    summary: "結論が伝わる文章です。",
    strengths: ["行動が明確です。"],
    improvements: ["結果を補いましょう。"],
    revisedAnswer: "学園祭で案内を改善した。",
    scores: enhanced.criteria.map((criterion, index) => ({ criterion, score: index + 2, reason: `${criterion}の説明` })),
    companyFit: { score: 4, reason: "入力された基準との対応が見えます。" },
    flags: ["改善前後の数値は本人に確認してください。"],
    ...overrides
  };
}

test("空の回答でも自分の過去ESを選んだ場合だけ推敲案を依頼できる", () => {
  assert.throws(() => enhanced.prepare({ question: "学生時代に力を入れたこと", answer: "" }, ai), /回答を書くか/);
  const prepared = enhanced.prepare({ question: "学生時代に力を入れたこと", answer: "", referenceEs: "文化祭で企画を担当しました。", targetCharacters: 300 }, ai);
  assert.equal(prepared.value.answer, "");
  assert.equal(prepared.value.targetCharacters, 300);
  const preview = enhanced.buildPreviewPayload({ question: "氏名：山田太郎", answer: "", referenceEs: "文化祭で企画を担当しました。", companyCriteria: "主体性" }, ai);
  assert.deepEqual(Object.keys(preview), ["task", "question", "answer", "targetCharacters", "referenceEs", "companyCriteria", "companyName"]);
  assert.doesNotMatch(JSON.stringify(preview), /山田太郎/u);
  assert.match(enhanced.buildRequest(prepared.value, ai).messages[0].content, /参考ES/);
});

test("氏名、メール、電話番号を質問、回答、参考ES、企業基準で伏せ字にする", () => {
  const prepared = enhanced.prepare({
    question: "氏名：山田太郎",
    answer: "連絡はsample@example.com、電話090-0000-0000",
    referenceEs: "氏名：山田太郎の過去ES",
    companyCriteria: "氏名：山田太郎"
  }, ai);
  assert.equal(prepared.total, 5);
  assert.doesNotMatch(JSON.stringify(prepared.value), /sample@example|090-0000-0000|山田太郎/u);
});

test("設問、長さ、基準は境界を検証し、空の企業基準を推測しない", () => {
  assert.throws(() => enhanced.prepare({ question: "", answer: "回答" }, ai), /設問/);
  assert.throws(() => enhanced.prepare({ question: "設問", answer: "", referenceEs: "" }, ai), /参考にする過去ES/);
  assert.throws(() => enhanced.prepare({ question: "設問", answer: "回答", companyCriteria: "x".repeat(1001) }, ai), /1000文字以内/);
  assert.equal(enhanced.prepare({ question: "設問", answer: "回答", targetCharacters: 49 }, ai).value.targetCharacters, null);
  const request = enhanced.buildRequest({ question: "設問", answer: "回答" }, ai);
  assert.match(request.messages[0].content, /scoreを0/);
  assert.match(request.messages[0].content, /合否予測ではありません/);
  assert.deepEqual(enhanced.criteria, ["論理性", "具体性", "独自性", "説得力"]);
  assert.equal(request.response_format.json_schema.properties.scores.items.properties.score.maximum, 5);
});

test("Cloudflareの直接形式とJSON文字列形式を読み、基準欠落や不正点数は拒否する", () => {
  const result = enhanced.parseReview({ result: { response: JSON.stringify(sampleReview()) } }, ai);
  assert.equal(result.scores.length, 4);
  assert.equal(result.companyFit.score, 4);
  assert.equal(enhanced.parseReview({ result: { response: sampleReview({ companyFit: { score: 0, reason: "未評価" } }) } }, ai).companyFit, null);
  assert.equal(enhanced.parseReview({ result: { response: sampleReview({ scores: [] }) } }, ai), null);
  assert.equal(enhanced.parseReview({ result: { response: sampleReview({ scores: enhanced.criteria.map((criterion) => ({ criterion, score: 9, reason: "x" })) }) } }, ai), null);
});

test("HTML表示用の差分はスクリプトを実行せず、追加と削除を見分ける", () => {
  const result = enhanced.render(sampleReview({ revisedAnswer: "経験を説明しました <script>alert(1)</script>。参加者は25人でした。" }), { original: "経験を話した。" });
  assert.match(result, /<del class="ai-es-removed">/);
  assert.match(result, /<ins class="ai-es-added">/);
  assert.doesNotMatch(result, /<script>/);
  assert.match(result, /&lt;script&gt;/);
  assert.match(result, /元の回答・選択した過去ESにない数値表現があります（[^）]*25人[^）]*）/);
  assert.match(result, /<h4>推敲案<\/h4>/);
  assert.match(result, /良いところ/);
  assert.match(result, /見直すとよいところ/);
  assert.doesNotMatch(enhanced.render(sampleReview({ companyFit: null }), { original: "原文" }), /入力した企業基準との対応/);
});

test("参考ESだけを選んだカードの文章を自分の入力として利用する", () => {
  assert.equal(enhanced.getAnswerText({ esItems: [{ question: "設問", variants: [{ answer: "過去の回答" }] }] }), "設問\n過去の回答");
  assert.equal(enhanced.getAnswerText({ esItems: [{ variants: [{ answer: "回答1" }, { answer: "回答2" }] }] }), "回答1\n\n回答2");
});

test("参考ES選択肢は企業・設問・回答ごとに作り、編集中・削除済みの会社は除く", () => {
  const entries = [
    { id: "old", companyName: "架空社A", trackType: "本選考", esItems: [{ question: "設問1", variants: [{ label: "300字", answer: "一つ目" }, { label: "短縮版", answer: "二つ目" }] }] },
    { id: "current", companyName: "架空社B", esItems: [{ variants: [{ answer: "編集中" }] }] },
    { id: "deleted", deletedAt: "now", companyName: "架空社C", esItems: [{ variants: [{ answer: "削除済み" }] }] }
  ];
  const choices = enhanced.getReferenceChoices(entries, { entryId: "current" });
  assert.equal(choices.length, 2);
  assert.deepEqual(choices.map((choice) => choice.answer), ["一つ目", "二つ目"]);
  assert.equal(choices[0].question, "設問1");
});

test("数値の追加を全角数字と助数詞も含めて検出し、既存の数値は再警告しない", () => {
  assert.deepEqual(enhanced.findNewNumericFacts("改善率は３０％で、売上が２倍になった。", ["改善率は１０％です"]), ["推敲案に元の回答・選択した過去ESにない数値表現があります（30％、2倍）。事実か確認してください。"]);
  assert.deepEqual(enhanced.findNewNumericFacts("3人で進めた。", ["3人で活動した。"]), []);
});

test("送信ボタンの判定にはクラウドログイン、入力、参考ES、字数、処理状態を反映する", () => {
  const previousDocument = global.document;
  const previousContext = global.SHUKATSU_CAREER_CONTEXT;
  try {
    const controls = { "#aiEsReference": { value: "0" }, "#aiEsTarget": { value: "300" }, "#aiEsCustom": { value: "" } };
    const section = { _entries: [{ companyName: "架空社", trackType: "本選考", question: "経験", label: "300字", answer: "過去の回答" }], querySelector: (selector) => controls[selector] };
    global.document = { querySelector: () => section };
    global.SHUKATSU_CAREER_CONTEXT = () => ({ session: true });
    const draft = { userId: "user-1", question: "設問", answer: "" };
    assert.equal(enhanced.canSubmit(draft), true);
    assert.equal(enhanced.canSubmit({ ...draft, pending: true }), false);
    assert.equal(enhanced.canSubmit({ ...draft, review: {} }), false);
    controls["#aiEsReference"].value = "";
    assert.equal(enhanced.canSubmit(draft), false);
    controls["#aiEsTarget"].value = "custom";
    controls["#aiEsReference"].value = "0";
    controls["#aiEsCustom"].value = "2001";
    assert.equal(enhanced.canSubmit(draft), false);
    global.SHUKATSU_CAREER_CONTEXT = () => ({ session: false });
    controls["#aiEsTarget"].value = "300";
    assert.equal(enhanced.canSubmit(draft), false);
  } finally {
    if (previousDocument === undefined) delete global.document; else global.document = previousDocument;
    if (previousContext === undefined) delete global.SHUKATSU_CAREER_CONTEXT; else global.SHUKATSU_CAREER_CONTEXT = previousContext;
  }
});

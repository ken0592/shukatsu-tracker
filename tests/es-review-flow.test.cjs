"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
const start = source.indexOf("function esDraftCountText(");
const end = source.indexOf("function insertSelectedTemplateIntoDetail(", start);
assert.ok(start >= 0 && end > start);

function harness({ question = "学生時代に力を入れたこと（400字）", label = "400字", answer = "", issues = [] } = {}) {
  const countCharacters = (text) => Array.from(String(text)).length;
  const count = { textContent: "", classList: { values: {}, toggle(name, value) { this.values[name] = value; } } };
  const localCheck = { textContent: "", classList: { values: {}, toggle(name, value) { this.values[name] = value; } } };
  const answerField = { value: answer };
  const pane = { querySelector(selector) {
    return ({ "[data-es-answer]": answerField, "[data-es-count]": count,
      "[data-es-variant-label]": { value: label }, "[data-es-local-check]": localCheck })[selector] || null;
  } };
  const card = { querySelector: (selector) => selector === "[data-es-question]" ? { value: question } : null,
    querySelectorAll: () => [pane] };
  const context = vm.createContext({ localAi: { checkEsDraft: () => ({ count: countCharacters(answer), limit: 400, issues }) },
    els: { detailEsList: { querySelectorAll: () => [card] } },
    formatCharCount: (value) => `${countCharacters(value)}文字`, updateEsCardSummary() {} });
  vm.runInContext(source.slice(start, end), context);
  return { context, count, localCheck };
}

test("ES文字数は既存の空白と改行も数える", () => {
  const { context } = harness({ answer: "あ\n い" });
  assert.equal(context.esDraftCountText("経験", { answer: "あ\n い" }), "4 / 400文字（目安・あと396文字）");
});

test("編集中に字数と仮文言のローカル確認を表示する", () => {
  const h = harness({ answer: "○○で工夫しました。", issues: ["仮の文言や未記入の印が残っている可能性があります。"] });
  h.context.updateDetailEsCharCounts();
  assert.match(h.count.textContent, /^10 \/ 400文字/u);
  assert.match(h.localCheck.textContent, /仮の文言/u);
  assert.equal(h.localCheck.classList.values["has-issues"], true);
});

test("ESレビューUIと送信処理を読み込まない", () => {
  assert.doesNotMatch(source, /function (?:openEsReview|generateEsReview|applyEsReview)\(/u);
  assert.doesNotMatch(source, /data-es-review|AiEsEnhanced/u);
});

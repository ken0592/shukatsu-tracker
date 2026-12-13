"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const ai = require("../ai.js");
test("字数はUnicode文字で数え、目安と下限・曖昧な指定を区別する", () => {
  assert.equal(ai.esCharacterLimit("４００文字版"), 400);
  assert.equal(ai.esCharacterLimit("1,000字"), 1000);
  assert.equal(ai.esCharacterLimit("面接用", "300〜400字以内"), 400);
  assert.equal(ai.esCharacterLimit("400字以上"), null);
  assert.equal(ai.esCharacterLimit("400字程度"), null);
  assert.equal(ai.esCharacterLimit("200字・400字"), null);
  assert.equal(ai.esCharacterLimit("200字", "400字以内"), 200);
  const checked = ai.checkEsDraft({ question: "経験", label: "3字", answer: "あ😀\n○○" });
  assert.equal(checked.count, 5);
  assert.equal(checked.issues.length, 2);
  assert.equal(ai.checkEsDraft().issues.length, 2);
});

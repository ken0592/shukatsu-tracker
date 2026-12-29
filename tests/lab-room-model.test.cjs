"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const model = require("../lab-room-model.js");

const post = overrides => ({
  company: "株式会社あおぞら", year: "2026", track: "本選考", stage: "面接", note: "  面接は二回  ", ...overrides
});

test("企業候補は表記揺れをまとめ、ゴミ箱を除きアーカイブも含める", () => {
  const entries = [
    { companyName: "株式会社あおぞら" }, { companyName: "（株）あおぞら" },
    { companyName: "Ｂ社", archived: true }, { companyName: "B社" },
    { companyName: "削除済み", deletedAt: "2026-01-01" }, null
  ];
  assert.deepEqual(new Set(model.companies(entries)), new Set(["株式会社あおぞら", "Ｂ社"]));
  assert.deepEqual(model.companies(null), []);
});

test("共有する項目だけを取り出して検証し、年度と空のメモを正規化する", () => {
  assert.deepEqual(model.buildPost(post({ id: "secret", mypageId: "private", url: "https://example.com" })), {
    company: "株式会社あおぞら", year: 2026, track: "本選考", stage: "面接", note: "面接は二回"
  });
  assert.equal(model.buildPost(post({ year: "", note: "" })).year, null);
  assert.equal(model.buildPost(post({ note: "" })).note, "");
  for (const year of [1999, 2101, "2026.5", "invalid"]) {
    assert.throws(() => model.buildPost(post({ year })), /年度/);
  }
  assert.throws(() => model.buildPost(post({ company: "" })), /企業名/);
  assert.throws(() => model.buildPost(post({ company: "社".repeat(81) })), /企業名/);
  assert.throws(() => model.buildPost(post({ note: "文".repeat(601) })), /600/);
  assert.throws(() => model.buildPost(post({ track: "自由入力" })), /選考種別/);
  assert.throws(() => model.buildPost(post({ stage: "自由入力" })), /選考段階/);
});

test("連絡先やログイン情報の典型的な表記を拒否する", () => {
  for (const value of [
    "sample@example.com", "ｓａｍｐｌｅ＠ｅｘａｍｐｌｅ．ｃｏｍ", "https://example.com/path",
    "www.example.jp", "example.org", "03-1234-5678", "090 1234 5678",
    "+81 90 1234 5678", "マイページID: abc123", "login ID=abc123", "LINE ID：abc123"
  ]) {
    assert.equal(model.hasContact(value), true, value);
    assert.throws(() => model.buildPost(post({ note: value })), /連絡先/);
    assert.throws(() => model.buildPost(post({ company: value })), /連絡先/);
  }
  assert.equal(model.hasContact("2026年の面接は二回。ESは400字。"), false);
});

test("企業でまとめ、会社名の表記揺れと年度・種別で絞り込む", () => {
  const posts = [
    { id: "1", ...model.buildPost(post()), mine: true },
    { id: "2", ...model.buildPost(post({ company: "（株）あおぞら", year: 2025 })), mine: false },
    { id: "3", ...model.buildPost(post({ company: "Ｂ社", track: "夏インターン" })), mine: false },
    { id: "4", ...model.buildPost(post({ company: "b社" })), mine: false }
  ];
  const groups = model.groupPosts(posts);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups.find(group => group.company.includes("あおぞら")).posts.map(p => p.id), ["1", "2"]);
  assert.deepEqual(model.groupPosts(posts, { query: "（株）あおぞら", year: "2025", track: "本選考" })
    .flatMap(group => group.posts.map(p => p.id)), ["2"]);
  assert.equal(model.groupPosts(posts, { query: "b社", track: "夏インターン" })[0].posts[0].id, "3");
  assert.deepEqual(model.groupPosts(posts, { year: "1999" }), []);
  assert.deepEqual(model.groupPosts(null), []);
});

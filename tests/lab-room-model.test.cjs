"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const model = require("../lab-room-model.js");

test("一括共有の状況と手動投稿の選考段階を別々に絞り込む", () => {
  const common = { company: "サンプル", track: "本選考", senior_code: "0001234567" };
  const posts = [
    { ...common, stage: "非公開", status: "不採用" },
    { ...common, stage: "面接" },
    { ...common, stage: "非公開", status: "非公開" }
  ];
  for (const [stage, index] of [["status:不採用", 0], ["面接", 1], ["非公開", 2]]) {
    assert.deepEqual(model.groupPosts(posts, { stage })[0].posts, [posts[index]]);
    assert.deepEqual(model.groupSeniors(posts, { stage })[0].matched, [posts[index]]);
  }
});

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

test("企業検索はかな・半角を揃え、段階と自分の投稿で絞り込む", () => {
  const posts = [
    { id: "1", company: "株式会社あおぞら", year: 2026, track: "本選考", stage: "非公開", mine: true },
    { id: "2", company: "（株）ｱｵｿﾞﾗ", year: 2026, track: "本選考", stage: "面接", mine: false },
    { id: "3", company: "アオゾラ", year: 2025, track: "本選考", stage: "非公開", mine: false }
  ];
  assert.equal(model.groupPosts(posts).length, 1);
  assert.deepEqual(model.groupPosts(posts, { query: "あおぞら", stage: "非公開", mine: true })
    .flatMap(group => group.posts.map(post => post.id)), ["1"]);
  assert.deepEqual(model.groupPosts(posts, { mine: false, year: 2026 })[0].posts.map(post => post.id), ["1", "2"]);
  assert.deepEqual(model.groupPosts(posts, { stage: "all", year: "all", track: "all" })[0].posts, posts);
});

test("匿名名は10桁の大文字HEXから決定的に作り、不正なコードを表示しない", () => {
  const code = "A1B2C3D4E5";
  const label = model.seniorLabel(code);
  assert.match(label, /^.+先輩 #C3D4E5$/u);
  assert.equal(model.seniorLabel(code), label);
  for (const invalid of [null, "", "a1b2c3d4e5", "ABCDEFGHIJ", "A1B2C3D4E", "A1B2C3D4E50"]) {
    assert.equal(model.seniorLabel(invalid), "");
  }
});

test("先輩は一致した投稿と全投稿を分け、企業名・匿名名・コード・年度で探せる", () => {
  const posts = [
    { id: "a", senior_code: "0000A1B2C3", company: "株式会社あおぞら", year: 2026, track: "本選考", stage: "面接", mine: true },
    { id: "b", senior_code: "0000A1B2C3", company: "Ｂ社", year: 2025, track: "夏インターン", stage: "非公開", mine: true },
    { id: "c", senior_code: "0001D4E5F6", company: "あおぞら", year: 2027, track: "本選考", stage: "内定", mine: false },
    { id: "d", senior_code: "invalid", company: "あおぞら", year: 2028, track: "本選考", stage: "面接" }
  ];
  const groups = model.groupSeniors(posts, { query: "あおぞら" });
  assert.deepEqual(groups.map(group => group.code), ["0001D4E5F6", "0000A1B2C3"]);
  assert.deepEqual(groups[1].posts.map(post => post.id), ["a", "b"]);
  assert.deepEqual(groups[1].matched.map(post => post.id), ["a"]);
  const name = model.seniorLabel("0000A1B2C3").split(" ")[0];
  assert.deepEqual(model.groupSeniors(posts, { query: name, year: "2025", stage: "非公開" })
    .flatMap(group => group.matched.map(post => post.id)), ["b"]);
  assert.deepEqual(model.groupSeniors(posts, { query: "#d4e5f6" }).map(group => group.code), ["0001D4E5F6"]);
  assert.deepEqual(model.groupSeniors(posts, { year: 2026, mine: true }).map(group => group.code), ["0000A1B2C3"]);
  assert.deepEqual(model.groupSeniors(posts, { query: "#" }), []);
  assert.deepEqual(model.groupSeniors(null), []);
});

test("先輩は一致した最新年度、投稿数、匿名名の順に並べる", () => {
  const posts = [
    { senior_code: "0000AAAAAA", company: "A", year: null },
    { senior_code: "0001BBBBBB", company: "B", year: 2026 },
    { senior_code: "0002CCCCCC", company: "C", year: 2026 },
    { senior_code: "0002CCCCCC", company: "D", year: 2025 },
    { senior_code: "0003DDDDDD", company: "E", year: 2027 }
  ];
  assert.deepEqual(model.groupSeniors(posts).map(group => group.code),
    ["0003DDDDDD", "0002CCCCCC", "0001BBBBBB", "0000AAAAAA"]);
});

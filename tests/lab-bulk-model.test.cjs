"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const bulk = require("../lab-bulk-model.js");

const entry = (overrides = {}) => ({
  companyName: " 株式会社あおぞら ", trackType: "本選考", status: "選考中",
  mypageId: "private-id", mypageUrl: "https://example.com/private",
  esContent: "非公開の本文", memo: "個人メモ", ...overrides
});
const simpleStatus = value => value === "一次面接" ? "選考中" : value;
const row = (overrides = {}) => ({ company: "株式会社あおぞら", track: "本選考", status: "選考中", ...overrides });

test("前回伏せた状況を公開する行と、年度を変更して再投稿する行は自動選択しない", () => {
  const mine = { ...row(), id: "post", mine: true, status: "非公開", year: null };
  const [visible] = bulk.prepare([row()], [mine], {});
  assert.equal(visible.kind, "update");
  assert.equal(visible.manualOnly, true);
  const [changedYear] = bulk.prepare([row()], [mine], { year: 2025 });
  assert.equal(changedYear.kind, "new");
  assert.equal(changedYear.otherYear, true);
  assert.equal(changedYear.manualOnly, true);
  assert.equal(bulk.prepare([row()], [{ ...mine, mine: false }], {})[0].manualOnly, false);
  assert.equal(bulk.prepare([row()], [{ ...mine, status: "応募済み" }], {})[0].manualOnly, false);
});

test("選択企業から公開可能な3項目だけを取り出し、ゴミ箱・連絡先・未対応種別・重複を除く", () => {
  const result = bulk.collect([
    entry(), entry({ companyName: "株式会社あおぞら", status: "一次面接" }),
    entry({ status: "採用" }), entry({ deletedAt: "2026-01-01" }),
    entry({ trackType: "説明会" }), entry({ trackType: "面談" }), entry({ trackType: "OB/OG訪問" }),
    entry({ companyName: "a@example.com" }), entry({ companyName: "https://example.com" }),
    entry({ companyName: "社".repeat(81) }), entry({ status: "無効" }), null
  ], simpleStatus);
  assert.deepEqual(result.rows, [row(), row({ status: "採用" })]);
  assert.equal(result.skipped, 10);
  assert.doesNotMatch(JSON.stringify(result.rows), /private|example|本文|メモ/);
  assert.deepEqual(bulk.collect([], simpleStatus), { rows: [], skipped: 0 });
});

test("法人格を残すキーで自分の一括投稿だけを照合し、新規・更新・同一を区別する", () => {
  const rows = [row(), row({ status: "採用" }), row({ company: "あおぞら" }), row({ company: "Ｂ社" })];
  const posts = [
    { id: "other", ...row(), year: 2026, mine: false, status: "不採用", senior_code: "0000AAAAAA" },
    { id: "manual", company: "株式会社あおぞら", track: "本選考", year: 2026, mine: true, stage: "面接" },
    { id: "mine", ...row(), year: 2026, mine: true, status: "採用", senior_code: "0000AAAAAA" },
    { id: "b", ...row({ company: "b社" }), year: 2026, mine: true }
  ];
  const prepared = bulk.prepare(rows, posts, { year: "2026", hideStatus: false });
  assert.deepEqual(prepared.map(result => result.kind), ["update", "same", "new", "same"]);
  assert.deepEqual(prepared[0].item, {
    company: "株式会社あおぞら", track: "本選考", status: "選考中", year: 2026,
    previous_id: "mine", previous_status: "採用"
  });
  assert.equal(prepared[0].listed, true);
  assert.equal(prepared[1].item.previous_id, undefined);
  assert.equal(prepared[2].listed, false);
  assert.notEqual(prepared[0].key, prepared[2].key);
  assert.equal(prepared[0].key, prepared[1].key);
  assert.doesNotMatch(JSON.stringify(prepared), /private-id|example.com/);
});

test("非公開設定と空の年度を扱い、無効な年度や個人情報のある行を拒否する", () => {
  const posts = [{ id: "mine", ...row(), year: null, mine: true, status: "非公開" }];
  const [same] = bulk.prepare([row()], posts, { year: "", hideStatus: true });
  assert.equal(same.kind, "same");
  assert.equal(same.item.status, "非公開");
  assert.equal(same.item.year, null);
  const [update] = bulk.prepare([row()], [{ ...posts[0], status: "選考中" }], { hideStatus: true });
  assert.equal(update.kind, "update");
  assert.equal(update.item.previous_status, "選考中");
  for (const year of [1999, 2101, "2026.1", "invalid", true]) {
    assert.throws(() => bulk.prepare([row()], [], { year }), /年度/);
  }
  for (const invalid of [row({ company: "090-1234-5678" }), row({ track: "説明会" }), row({ status: "非公開" })]) {
    assert.throws(() => bulk.prepare([invalid], []), /共有/);
  }
});

test("キーは空白・全半角・英字大小を揃え、法人格、種別、年度の違いを保つ", () => {
  const rows = [
    row({ company: " Ａ 社 " }), row({ company: "a社" }), row({ company: "株式会社a社" }),
    row({ company: "a社", track: "夏インターン" }), row({ company: "a社" })
  ];
  const results = bulk.prepare(rows, [], { year: 2026 });
  assert.equal(results[0].key, results[1].key);
  assert.notEqual(results[1].key, results[2].key);
  assert.notEqual(results[1].key, results[3].key);
  assert.notEqual(results[4].key, bulk.prepare([rows[4]], [], { year: null })[0].key);
  assert.notEqual(bulk.prepare([row({ company: 'A","B' })], [], {})[0].key,
    bulk.prepare([row({ company: "A" })], [], {})[0].key);
});

"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const icons = require("../company-icons.js");

function entry(id, companyName, extra = {}) {
  return { id, companyName, logoUrl: "", updatedAt: "old", ...extra };
}

function imageAndFetch(t, respond) {
  const oldImage = global.Image, oldFetch = global.fetch;
  const requests = [];
  global.Image = class {
    removeAttribute() {}
    set src(url) {
      this.naturalWidth = this.naturalHeight = 64;
      queueMicrotask(() => this.onload?.());
    }
  };
  global.fetch = async (url, options) => {
    assert.equal(url, "/api/company-icons");
    const body = JSON.parse(options.body);
    requests.push(body);
    return Response.json(respond(body));
  };
  t.after(() => { global.Image = oldImage; global.fetch = oldFetch; });
  return requests;
}

function run(entries, options = {}) {
  const saved = [];
  const work = icons.fillMissingIcons({
    entries, signal: new AbortController().signal,
    getEntry: (id) => entries.find((item) => item.id === id),
    save: async (item, url) => { saved.push([item.id, url]); item.logoUrl = url; return "saved"; },
    findIcon: async () => "",
    ...options
  });
  return { work, saved };
}

test("通常検索を優先し、AIには未発見の企業名だけを重複なく10件ずつ送る", async (t) => {
  const requests = imageAndFetch(t, (body) => ({
    candidates: [{ id: "Q1", exact: true, website: "https://" + (body.hint || "sample.example") + "/", logos: [] }],
    automaticId: "Q1", originalId: "Q1"
  }));
  const entries = [
    entry("found", "通常検索株式会社"),
    ...Array.from({ length: 12 }, (_, i) => entry("id" + i, "企業名" + i, {
      mypageUrl: "https://recruit.example/private?token=SECRET",
      memo: "SECRET", officialUrl: ""
    })),
    entry("duplicate", "企業名0", { memo: "SECRET" }),
    entry("manual", "設定済み", { logoUrl: "https://manual.example/a.png" }),
    entry("trash", "削除済み", { deletedAt: "yesterday" })
  ];
  const batches = [], normal = [];
  const { work, saved } = run(entries, {
    findIcon: async (item) => { normal.push(item.companyName); return item.id === "found" ? "https://normal.example/icon.png" : ""; },
    suggestAliases: async (names, signal) => {
      assert.ok(signal instanceof AbortSignal);
      batches.push([...names]);
      return { suggestions: names.map((name, index) => ({ index, aliases: ["別名" + name], domain: "" })), remainingToday: 25 };
    }
  });
  const result = await work;
  assert.equal(result.saved, 14);
  assert.equal(saved.length, 14);
  assert.equal(saved[0][0], "found");
  assert.ok(normal.includes("企業名0"));
  assert.deepEqual(batches.map((batch) => batch.length), [10, 2]);
  assert.equal(new Set(batches.flat()).size, 12);
  assert.ok(!batches.flat().includes("通常検索株式会社"));
  assert.ok(!JSON.stringify(batches).includes("SECRET"));
  assert.ok(!JSON.stringify(requests).includes("SECRET"));
});

test("AI由来の別名は元の社名との照合ができた画像だけを保存する", async (t) => {
  let originalId = "";
  imageAndFetch(t, () => ({
    candidates: [{ id: "Q1", exact: true, website: "https://sample.example/", logos: [] }],
    automaticId: "Q1", originalId
  }));
  const suggestAliases = async () => ({ suggestions: [{ index: 0, aliases: ["別会社"], domain: "" }] });
  const first = run([entry("a", "企業名")], { suggestAliases });
  assert.equal((await first.work).saved, 0);
  assert.equal(first.saved.length, 0);
  originalId = "Q1";
  const second = run([entry("b", "企業名")], { suggestAliases });
  assert.equal((await second.work).saved, 1);
});

test("再設定では未照会の社名だけを送信し、提案を元の企業ごとに割り当て直す", async (t) => {
  const batches = [];
  const suggestAliases = async (names) => {
    batches.push([...names]);
    return { suggestions: names.map((name, index) => ({ index, aliases: [name + "本社"], domain: "" })), remainingToday: 28 };
  };
  const requests = imageAndFetch(t, () => ({ candidates: [], automaticId: "" }));
  const first = await run([entry("a", "星商事")], { suggestAliases }).work;
  const second = await run([entry("a", "星商事"), entry("b", "月産業")], { suggestAliases }).work;
  const third = await run([entry("b", "月産業"), entry("a", "星商事")], { suggestAliases }).work;
  assert.deepEqual(batches, [["星商事"], ["月産業"]]);
  assert.deepEqual([first.aiCalls, second.aiCalls, third.aiCalls], [1, 1, 0]);
  assert.equal(requests.length, 5);
  for (const request of requests) assert.equal(request.name, request.original + "本社");
});

test("元の社名との照合がない場合は登録済みの公式ドメインと一致した候補だけを使う", async (t) => {
  let website = "https://other.example/";
  imageAndFetch(t, () => ({
    candidates: [{ id: "Q1", exact: true, website, logos: [] }], automaticId: "Q1", originalId: ""
  }));
  const suggestAliases = async () => ({ suggestions: [{ index: 0, aliases: ["別名"], domain: "other.example" }] });
  const makeEntry = () => entry("a", "企業名", { officialUrl: "https://company.example/private?token=SECRET" });
  assert.equal((await run([makeEntry()], { suggestAliases }).work).saved, 0);
  website = "https://company.example/";
  assert.equal((await run([makeEntry()], { suggestAliases }).work).saved, 1);
});

test("通常検索で同名候補が曖昧な項目はAI一括設定に送らない", async () => {
  let calls = 0;
  const { work } = run([entry("a", "同名企業")], {
    findIcon: async (_item, { onAmbiguous }) => { onAmbiguous(); return ""; },
    suggestAliases: async () => { calls++; return { suggestions: [] }; }
  });
  assert.equal((await work).saved, 0);
  assert.equal(calls, 0);
});

test("Qwenによる漢字からカナへの補正は読みと公式ドメインが両方一致するときだけ一括保存する", async (t) => {
  let readingId = "Q1";
  imageAndFetch(t, () => ({
    candidates: [{ id: "Q1", exact: true, website: "https://www.asahibeer.co.jp/", logos: [] }],
    automaticId: "Q1", originalId: "", readingId
  }));
  async function check(domain, extra) {
    const suggestAliases = async () => ({ suggestions: [{ index: 0, aliases: ["アサヒビール"], domain }] });
    return (await run([entry("a", "朝日ビール", extra)], { suggestAliases }).work).saved;
  }
  assert.equal(await check("asahibeer.co.jp"), 1);
  assert.equal(await check("wrong.co.jp"), 0);
  assert.equal(await check(""), 0);
  assert.equal(await check("asahibeer.co.jp", { officialUrl: "https://different.co.jp" }), 0);
  readingId = "";
  assert.equal(await check("asahibeer.co.jp"), 0);
});

test("AI候補の取得中に編集・中止された項目は保存しない", async (t) => {
  imageAndFetch(t, () => ({
    candidates: [{ id: "Q1", exact: true, website: "https://sample.example/", logos: [] }],
    automaticId: "Q1", originalId: "Q1"
  }));
  const entries = [entry("a", "企業名")];
  const edited = run(entries, { suggestAliases: async () => {
    entries[0].companyName = "編集後";
    return { suggestions: [{ index: 0, aliases: ["別名"], domain: "" }] };
  } });
  assert.equal((await edited.work).saved, 0);
  const controller = new AbortController();
  const stopped = run([entry("b", "別企業")], { signal: controller.signal, suggestAliases: async () => {
    controller.abort();
    return { suggestions: [{ index: 0, aliases: ["別名"], domain: "" }] };
  } });
  assert.equal((await stopped.work).stopped, true);
  assert.equal(stopped.saved.length, 0);
});

test("AI障害でも通常検索で取得済みの画像を維持し、AI未指定なら呼び出さない", async () => {
  const found = async (item) => item.id === "a" ? "https://normal.example/icon.png" : "";
  const entries = () => [entry("a", "通常企業"), entry("b", "未発見企業")];
  const plain = run(entries(), { findIcon: found });
  assert.equal((await plain.work).saved, 1);
  const failed = run(entries(), { findIcon: found, suggestAliases: async () => { throw Error("AI unavailable"); } });
  await failed.work;
  assert.deepEqual(failed.saved, [["a", "https://normal.example/icon.png"]]);
});

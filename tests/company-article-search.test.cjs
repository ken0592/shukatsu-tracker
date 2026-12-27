"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const icons = require("../company-icons.js");
const { articleTitles, companyArticles, applyArticles } = require("../lib/company-articles.js");
const handler = require("../api/company-icons.js");

const claim = (value, extra = {}) => ({ mainsnak: { datavalue: { value } }, ...extra });
const entity = (id, name, website, extra = {}) => ({
  id, labels: { ja: { value: name } },
  claims: { P856: [claim(website)] }, ...extra
});
const page = (title, id, content, extra = {}) => ({
  ns: 0, title, pageprops: { wikibase_item: id },
  revisions: [{ slots: { main: { content } } }], ...extra
});
const infobox = (name, logo = "Example logo.svg") =>
  "{{基礎情報 会社\n| 社名 = " + name + "\n| ロゴ = [[ファイル:" + logo + "|200px]]\n| 本社所在地 = 東京\n}}";
const response = () => ({
  headers: {}, setHeader(key, value) { this.headers[key] = value; },
  status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; }
});
const request = (name, extra = {}) => ({
  method: "POST", headers: { "content-type": "application/json" }, body: { name, ...extra }
});

test("卒年・選考表記とグループ略称を照合し、子会社名は維持する", () => {
  for (const [input, expected] of [
    ["株式会社東雲 27卒", "東雲"],
    ["東雲株式会社（2027年卒向け）", "東雲"],
    ["東雲【夏インターンシップ】", "東雲"],
    ["東雲（本選考）", "東雲"],
    ["東雲HD", "東雲ホールディングス"],
    ["東雲GHD", "東雲グループホールディングス"],
    ["東雲FG", "東雲フィナンシャルグループ"]
  ]) assert.equal(icons.companyKey(input), icons.companyKey(expected), input);
  assert.notEqual(icons.companyKey("東雲食品"), icons.companyKey("東雲ホールディングス"));
});

test("短い名称と法人種別の Wikidata 情報を利用し、曖昧さページと終了済み組織は除く", () => {
  const base = entity("Q1", "東雲産業", "https://shinonome.example", { descriptions: { ja: { value: "事業体" } } });
  base.claims.P1813 = [claim({ text: "東雲", language: "ja" })];
  base.claims.P31 = [claim({ id: "Q4830453" })];
  const disambig = { ...base, id: "Q2", claims: { ...base.claims, P31: [claim({ id: "Q4167410" })] } };
  const former = { ...base, id: "Q3", claims: { ...base.claims, P576: [claim("2020")] } };
  const found = icons.makeCandidates({ Q1: base, Q2: disambig, Q3: former }, "東雲");
  assert.equal(found.automaticId, "Q1");
  assert.deepEqual(found.candidates.map(item => item.id), ["Q1"]);
});

test("日本語版の企業記事だけからロゴを抽出し、正規化と通常の転送を追跡する", () => {
  const titles = articleTitles("ACME");
  assert.ok(titles.includes("ACME (企業)"));
  assert.deepEqual(articleTitles("社名|別の記事"), []);
  const data = { query: {
    normalized: [{ from: "ACME (企業)", to: "ACME (企業)" }],
    redirects: [{ from: "ACME (企業)", to: "アクメ (会社)" }],
    pages: [page("アクメ (会社)", "Q9", infobox("アクメ", "Acme logo.svg"))]
  } };
  const articles = companyArticles(data, titles);
  assert.deepEqual(articles.get("Q9"), { title: "アクメ", logo: "Acme logo.svg" });
  const record = { id: "Q9", names: ["アクメ", "ACME"], websites: ["https://acme.example/"], logos: [] };
  const enriched = applyArticles([record], articles, "ACME");
  assert.equal(enriched[0].articleMatch, true);
  assert.deepEqual(enriched[0].logos, ["Acme logo.svg"]);
  assert.equal(icons.rankCandidates(enriched, "ACME").automaticId, "Q9");
});

test("英字・カナ混在の社名を英語の正式名で検索し、親会社を除外して日本語版のロゴを補う", async (t) => {
  const parent = entity("Q91", "アクメ", "https://acme.example/");
  parent.labels.en = { value: "Acme" };
  const child = entity("Q92", "アクメITソリューションズ", "https://acme-its.example/");
  child.labels.en = { value: "Acme IT Solutions" };
  const input = "acmeITソリューションズ";
  const searches = [];
  t.mock.method(global, "fetch", async (url) => {
    const p = new URL(url).searchParams;
    if (p.get("action") === "wbsearchentities") {
      searches.push(p.get("search"));
      return Response.json({ search: p.get("search") === "acme IT Solutions" ? [{ id: "Q92" }, { id: "Q91" }] : [] });
    }
    if (p.get("action") === "wbgetentities") return Response.json({ entities: { parent, child } });
    assert.ok(p.get("titles").split("|").includes(child.labels.ja.value));
    return Response.json({ query: { pages: [page(child.labels.ja.value, "Q92", infobox(child.labels.ja.value, "Acme IT.svg"))] } });
  });
  const res = response();
  await handler(request(input), res);
  assert.deepEqual(searches, [input, "acme IT Solutions"]);
  assert.equal(res.body.automaticId, "Q92");
  assert.deepEqual(res.body.candidates[0].logos, ["Acme IT.svg"]);
  assert.equal(icons.makeCandidates({ parent }, input).automaticId, "");
  assert.equal(icons.makeCandidates({ parent, child }, input, "other.example").automaticId, "");
  assert.equal(icons.makeCandidates({ child }, "AcmeITサービス").automaticId, "");
  assert.equal(icons.englishVariant("ＡＣＭＥ ジャパン"), "ACME Japan");
});

test("節への転送・曖昧さページ・非企業記事・記事本文のロゴは採用しない", () => {
  const titles = articleTitles("東雲");
  const data = { query: {
    redirects: [{ from: "東雲", to: "東雲の歴史", tofragment: "企業" }],
    pages: [
      page("東雲の歴史", "Q1", infobox("東雲")),
      page("東雲 (企業)", "Q2", infobox("東雲"), { pageprops: { wikibase_item: "Q2", disambiguation: "" } }),
      page("東雲 (会社)", "Q3", "{{基礎情報 国|社名=東雲}}\n[[ファイル:Other.svg]]"),
      page("東雲", "Q4", "{{基礎情報 会社\n| 社名 = 東雲\n}}\n| ロゴ = [[ファイル:Subsidiary.svg]]")
    ]
  } };
  const articles = companyArticles(data, titles);
  assert.deepEqual([...articles.keys()], ["Q4"]);
  assert.equal(articles.get("Q4").logo, "");
  assert.equal(companyArticles({ query: { pages: [page("東雲", "Q5", infobox("東雲", "../bad.svg"))] } }, titles).get("Q5").logo, "");
});

test("記事の転送先が製品名など別名でも、企業名の裏付けがなければ採用しない", () => {
  const articles = new Map([["Q6", { title: "別製品", logo: "Other.svg" }]]);
  const record = { id: "Q6", names: ["別会社"], websites: ["https://other.example"], logos: [] };
  assert.deepEqual(applyArticles([record], articles, "東雲"), [record]);
});

test("漢字とカナの表記違いは企業記事への転送と正式名称がそろった場合に限って扱う", () => {
  for (const [input, title, expected] of [
    ["札幌ビール", "サッポロビール", true], ["朝日飲料", "アサヒ飲料", true],
    ["豊田自動車", "トヨタ自動車", true], ["あさひ飲料", "アサヒ飲料", true],
    ["別企業", "親会社", false], ["東雲食品", "アカツキ飲料", false],
    ["東雲食品", "別会社食品", false], ["看板商品", "メーカー", false]
  ]) {
    const article = companyArticles({ query: {
      redirects: [{ from: input, to: title }], pages: [page(title, "Q7", infobox(title))]
    } }, articleTitles(input));
    const record = { id: "Q7", names: [title], websites: [], logos: [] };
    const result = icons.rankCandidates(applyArticles([record], article, input), input);
    assert.equal(result.automaticId, expected ? "Q7" : "", input);
    if (expected) {
      assert.deepEqual(result.candidates[0].logos, ["Example logo.svg"]);
      assert.equal(icons.rankCandidates(applyArticles([{ ...record, names: ["別法人"] }], article, input), input).automaticId, "");
    }
  }
  assert.ok(articleTitles("さっぽろビール").includes("サッポロビール"));
});

test("新旧の同名レコードは法人番号も同じときだけまとめ、優先指定された公式サイトを使う", () => {
  const old = entity("Q1", "電通総研", "https://old.example/");
  const current = entity("Q2", "株式会社電通総研", "https://archive.co.jp/");
  current.claims.P856.push(claim("https://current.com/", { rank: "preferred" }));
  old.claims.P3225 = current.claims.P3225 = [claim("7010401053829")];
  const records = icons.companyRecords({ old, current });
  const enriched = applyArticles(records, new Map([["Q2", { title: "電通総研", logo: "New.svg" }]]), "電通総研");
  for (const input of [enriched, enriched.slice().reverse()]) {
    const result = icons.rankCandidates(input, "電通総研");
    assert.equal(result.automaticId, "Q2");
    assert.equal(result.candidates.length, 1);
    assert.equal(result.candidates[0].website, "https://current.com/");
    assert.deepEqual(result.candidates[0].logos, ["New.svg"]);
    assert.equal(icons.rankCandidates(input, "電通総研", "unrelated.example").automaticId, "");
  }
  for (const number of [[], [claim("1234567890123")], [claim("7010401053829", { rank: "deprecated" })],
    [claim("7010401053829"), claim("1234567890123")]]) {
    old.claims.P3225 = number;
    assert.equal(icons.makeCandidates({ old, current }, "電通総研").automaticId, "");
  }
});

test("Qwenの別名を照合するときは同じ語尾の漢字部分の読みだけを検証する", async (t) => {
  const company = entity("Q9100", "アサヒビール", "https://www.asahibeer.co.jp/");
  company.claims.P154 = [claim("Asahi.svg")];
  const words = [];
  t.mock.method(global, "fetch", async (url) => {
    const p = new URL(url).searchParams;
    if (p.get("action") === "wbsearchentities") return Response.json({ search: [{ id: "Q9100" }] });
    if (p.get("action") === "wbgetentities") return Response.json({ entities: { company } });
    const title = p.get("titles");
    words.push(title);
    return Response.json({ query: { pages: [{ ns: 0, title, pageprops: { defaultsort: title === "朝日" ? "あさひ" : "あかり" } }] } });
  });
  for (const [original, expected] of [["朝日ビール", "Q9100"], ["朝日飲料", undefined], ["灯里ビール", undefined]]) {
    const res = response();
    await handler(request("アサヒビール", { original }), res);
    assert.equal(res.body.originalId, "");
    assert.equal(res.body.readingId, expected);
  }
  assert.deepEqual(words, ["朝日", "灯里"]);
});

test("略称が別会社と一致しても採用元のグループ名・英語の頭文字・公式サイトの三つで照合する", async (t) => {
  const swiss = entity("Q10", "SGS", "https://www.sgs.com/");
  const sony = entity("Q11", "ソニーグローバルソリューションズ", "https://www.sonyglobalsolutions.jp/");
  sony.labels.en = { value: "Sony Global Solutions Inc." };
  for (const item of [swiss, sony]) item.claims.P154 = [claim(item.id + ".svg")];
  const calls = [];
  t.mock.method(global, "fetch", async (url) => {
    const p = new URL(url).searchParams;
    calls.push(url);
    if (p.get("action") === "wbsearchentities") return Response.json({ search: [{ id: p.get("search") === "sony g" ? "Q11" : "Q10" }] });
    return Response.json({ entities: p.get("ids") === "Q11" ? { sony } : { swiss } });
  });
  for (const [hint, expected] of [["recruit.sony.co.jp", "Q11"], ["sgs.com", "Q10"], ["unrelated.example", ""],
    ["www.recruit.sony.co.jp", "Q11"], ["recruit.sony.co.jp.evil.com", ""]]) {
    const res = response();
    await handler(request("SGS", { hint }), res);
    assert.equal(res.body.automaticId, expected, hint);
  }
  assert.ok(calls.every((url) => !/recruit|\.co\.jp|unrelated|evil/u.test(url)));
  assert.equal(calls.filter((url) => new URL(url).searchParams.get("search") === "sony g").length, 1);
  const other = entity("Q12", "別の企業", "https://www.starglobalservices.com/");
  other.labels.en = { value: "Star Global Services" };
  assert.equal(icons.makeCandidates({ other }, "SGS", "career.star.com").automaticId, "Q12");
  assert.equal(icons.makeCandidates({ other }, "SGS", "career.sony.com").automaticId, "");
  assert.equal(icons.makeCandidates({ other }, "SGX", "career.star.com").automaticId, "");
  other.claims.P856 = [claim("https://www.unrelated.com/")];
  assert.equal(icons.makeCandidates({ other }, "SGS", "career.star.com").automaticId, "");
});

test("英語の別名でも日本語の企業記事を照合し、地域別のJPEGより記事のロゴを優先する", async (t) => {
  const company = entity("Q90909", "曙工業", "https://akebono.example");
  company.aliases = { en: [{ value: "Akebono Works" }] };
  company.claims.P154 = [claim("Regional photo.jpg")];
  t.mock.method(global, "fetch", async (url) => {
    const p = new URL(url).searchParams;
    if (p.get("action") === "wbsearchentities") return Response.json({ search: [{ id: "Q90909" }] });
    if (p.get("action") === "wbgetentities") return Response.json({ entities: { Q90909: company } });
    assert.ok(p.get("titles").split("|").includes("曙工業"));
    return Response.json({ query: { pages: [page("曙工業", "Q90909", infobox("曙工業", "Akebono.svg"))] } });
  });
  const res = response();
  await handler(request("Akebono Works"), res);
  assert.deepEqual(res.body.candidates[0].logos, ["Akebono.svg"]);
});

test("略称の一致でも同名企業を勝手に確定せず、ドメインの手がかりを優先する", () => {
  const records = [
    { id: "Q1", names: ["東雲"], websites: ["https://one.example"], logos: [] },
    { id: "Q2", names: ["東雲"], websites: ["https://two.example"], logos: [] }
  ];
  assert.equal(icons.rankCandidates(records, "東雲").automaticId, "");
  assert.equal(icons.rankCandidates(records, "東雲", "recruit.two.example").automaticId, "Q2");
  assert.equal(icons.rankCandidates(records, "東雲", "unrelated.example").automaticId, "");
});

test("本体の正式名と親グループまたは大学の別名を区別する", () => {
  const primary = { id: "Q1", names: ["東雲"], websites: ["https://shinonome.example"], logos: [], articleMatch: true };
  const parent = { id: "Q2", names: ["東雲ホールディングス", "東雲"], websites: ["https://group.example"], logos: [] };
  const university = { id: "Q3", names: ["東雲大学", "東雲"], websites: ["https://shinonome.ac.jp"], logos: [] };
  assert.equal(icons.rankCandidates([primary, parent, university], "東雲").automaticId, "Q1");
  const otherBusiness = { id: "Q4", names: ["東雲食品", "東雲"], websites: ["https://food.example"], logos: [] };
  assert.equal(icons.rankCandidates([primary, otherBusiness], "東雲").automaticId, "");
});

test("記事と公式ドメインが略称を裏付けても競合するドメインでは自動選択しない", () => {
  const records = [
    { id: "Q1", names: ["アクメ株式会社"], websites: ["https://acme.example"], logos: [], articleMatch: true },
    { id: "Q2", names: ["アクメホールディングス", "ACME"], websites: ["https://group.example"], logos: [] }
  ];
  assert.equal(icons.rankCandidates(records, "ACME").automaticId, "Q1");
  assert.equal(icons.rankCandidates(records, "ACME", "unrelated.example").automaticId, "");
});

test("検索候補になかった企業記事の QID を取得し、検索入力以外の秘密 URL を送らない", async () => {
  const original = global.fetch, calls = [];
  global.fetch = async (url) => {
    const parsed = new URL(url), p = parsed.searchParams;
    calls.push(parsed);
    if (parsed.hostname === "ja.wikipedia.org") return Response.json({ query: {
      redirects: [{ from: "茜工業", to: "茜工業 (会社)" }],
      pages: [page("茜工業 (会社)", "Q90001", infobox("茜工業", "Akane logo.svg"))]
    } });
    assert.equal(parsed.hostname, "www.wikidata.org");
    if (p.get("action") === "wbsearchentities") return Response.json({ search: [] });
    assert.equal(p.get("ids"), "Q90001");
    return Response.json({ entities: { Q90001: entity("Q90001", "茜工業", "https://akane.example") } });
  };
  try {
    const res = response();
    await handler(request("茜工業", { hint: "https://user:SECRET@evil.example/private?token=SECRET", tenant: "SECRET/PRIVATE" }), res);
    assert.equal(res.code, 200);
    assert.equal(res.body.automaticId, "Q90001");
    assert.deepEqual(res.body.candidates[0].logos, ["Akane logo.svg"]);
    assert.match(res.body.candidates[0].logoUrls[0], /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\//u);
    assert.ok(calls.some(url => url.hostname === "ja.wikipedia.org"));
    assert.ok(calls.every(url => !/SECRET|PRIVATE|evil\.example/u.test(url.href)));
    const n = calls.length;
    const again = response(); await handler(request("茜工業"), again);
    assert.equal(again.body.automaticId, "Q90001");
    assert.equal(calls.length, n);
  } finally { global.fetch = original; }
});

test("Wikipedia の障害時も取得済み Wikidata 候補を返す", async () => {
  const original = global.fetch;
  global.fetch = async (url) => {
    const parsed = new URL(url), p = parsed.searchParams;
    if (parsed.hostname === "ja.wikipedia.org") return new Response("", { status: 503 });
    assert.equal(parsed.hostname, "www.wikidata.org");
    if (p.get("action") === "wbsearchentities") return Response.json({ search: [{ id: "Q90002" }] });
    return Response.json({ entities: { Q90002: entity("Q90002", "青空製作所", "https://aozora.example") } });
  };
  try {
    const res = response(); await handler(request("青空製作所"), res);
    assert.equal(res.code, 200);
    assert.equal(res.body.automaticId, "Q90002");
    assert.equal(res.body.candidates[0].website, "https://aozora.example/");
  } finally { global.fetch = original; }
});

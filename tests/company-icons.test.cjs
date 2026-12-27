"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const icons = require("../company-icons.js");
const handler = require("../api/company-icons.js");
const entity = (id, name, website) => ({ id, labels: { ja: { value: name } }, aliases: {}, claims: { P856: [{ mainsnak: { datavalue: { value: website } } }] } });

test("公開ドメインだけを使い、認証URL・IP・ローカルホストを拒否する", () => {
  for (const value of ["https://127.0.0.1", "http://2130706433", "https://router.local", "https://[::1]", "https://user:pass@corp.example", "https://corp.example:8443", "javascript:alert(1)"])
    assert.equal(icons.publicSite(value), "");
  assert.equal(icons.domainHint("https://recruit.corp.example/app?id=PRIVATE#token"), "recruit.corp.example");
  assert.equal(icons.domainHint("https://job.axol.jp/hy/s/corp_27/entry?id=PRIVATE"), "");
  assert.equal(icons.recruitingTenant("https://job.axol.jp/hy/s/corp_27/entry?id=PRIVATE"), "corp");
  assert.equal(icons.recruitingTenant("https://hrmos.co/pages/corp/jobs/123?token=PRIVATE"), "corp");
  assert.equal(icons.recruitingTenant("https://unknown.example/SECRET"), "");
  assert.deepEqual(icons.iconSources("http://corp.example/path?token=PRIVATE").slice(0, 3), ["https://corp.example/favicon.svg", "https://corp.example/apple-touch-icon.png", "https://corp.example/favicon.ico"]);
  assert.deepEqual(icons.iconSources("https://hrmos.co/pages/corp"), []);
  assert.deepEqual(icons.iconSources("https://bad-.example"), []);
});

test("法人格、表記幅、選考名、正式名称と別名を照合する", () => {
  assert.equal(icons.companyKey("㈱ サンプル　夏インターン"), icons.companyKey("サンプル株式会社"));
  assert.equal(icons.companyKey("Example Co., Ltd."), icons.companyKey("EXAMPLE"));
  assert.equal(icons.searchName("Ｅｘａｍｐｌｅ， Ｉｎｃ．（夏インターン）"), "Example");
  const alias = { ...entity("Q3", "別表記", "https://alias.example"),
    aliases: { ja: [{ value: "サンプル" }] },
    claims: { P856: [{ mainsnak: { datavalue: { value: "https://alias.example" } } }],
      P1448: [{ mainsnak: { datavalue: { value: { text: "正式サンプル株式会社" } } } }] } };
  assert.equal(icons.makeCandidates({ Q3: alias }, "サンプル").automaticId, "Q3");
  assert.equal(icons.makeCandidates({ Q3: alias }, "正式サンプル").automaticId, "Q3");
});

test("共有採用サイトは公式サイトの判定・アイコン・AI候補に使用しない", async () => {
  const { corporateDomain } = require("../icon-ai-validation.js");
  for (const host of ["career50.sapsf.com", "mypage.0000.i-webs.jp", "jobs.myworkdayjobs.com",
    "career.successfactors.eu", "example.taleo.net", "boards.greenhouse.io"]) {
    const page = "https://" + host + "/login?token=SECRET";
    assert.equal(icons.domainHint(page), "");
    assert.equal(corporateDomain(host), "");
    assert.deepEqual(icons.iconSources(page), []);
    const h = pickerHarness();
    h.fields.mypageUrl.value = page;
    await h.run();
    assert.deepEqual(h.bodies, [{ name: "株式会社サンプル", hint: "", tenant: "" }]);
    await h.load(h.images()[0], 250, 150);
    assert.ok(h.fields.logoUrl.value.endsWith("Sample_logo.svg"));
  }
  for (const host of ["careers.company.co.jp", "not-sapsf.com", "sapsf.com.example"]) {
    assert.equal(icons.domainHint("https://" + host), host);
  }
});

test("英字の社名で片方の言語だけ一時的なエラーになっても再試行後に自動選択する", async (t) => {
  const company = entity("Q81", "BIPROGY", "https://www.biprogy.com/");
  company.claims.P154 = [{ mainsnak: { datavalue: { value: "BIPROGY logo.svg" } } }];
  const calls = [];
  t.mock.method(global, "fetch", async (url) => {
    const p = new URL(url).searchParams;
    const language = p.get("language");
    if (!language) return Response.json({ entities: { company } });
    if (language === "en" && !calls.includes(language)) {
      calls.push(language);
      return new Response("", { status: 503 });
    }
    calls.push(language);
    return Response.json({ search: [{ id: company.id }] });
  });
  const res = responseObject();
  await handler({ method: "POST", headers: { "content-type": "application/json" },
    body: { name: "BIPROGY", hint: "mypage.0000.i-webs.jp" } }, res);
  assert.equal(res.body.automaticId, "Q81");
  assert.deepEqual(calls, ["ja", "en", "en"]);
});

test("終了済みの公式サイトとロゴを除外し、画像名の安全性を確認する", () => {
  const claim = (value, extra = {}) => ({ mainsnak: { datavalue: { value } }, ...extra });
  const record = { id: "Q8", labels: { ja: { value: "サンプル" } }, claims: {
    P856: [claim("https://old.example", { qualifiers: { P582: [{}] } }), claim("https://current.example", { rank: "preferred" })],
    P154: [claim("Old.svg", { qualifiers: { P582: [{}] } }), claim("Current logo.svg")],
    P8972: [claim("../private.svg")] } };
  const [candidate] = icons.makeCandidates({ Q8: record }, "サンプル").candidates;
  assert.equal(candidate.website, "https://current.example/");
  assert.deepEqual(candidate.logos, ["Current logo.svg"]);
  assert.match(icons.imageChoices(candidate)[0].sources[0], /Current_logo\.svg$/u);
  assert.equal(icons.makeCandidates({ Q8: { ...record, claims: { ...record.claims, P576: [claim("2020")] } } }, "サンプル").candidates.length, 0);
});

test("同名候補を表示件数で切り捨てる前に曖昧さを判定する", () => {
  const entities = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [
    "Q" + (i + 1), entity("Q" + (i + 1), "サンプル", "https://sample" + i + ".example")]));
  const result = icons.makeCandidates(entities, "サンプル");
  assert.equal(result.candidates.length, 4);
  assert.equal(result.automaticId, "");
  assert.equal(icons.makeCandidates(entities, "サンプル", "sample5.example").automaticId, "Q6");
});

test("社名を基本に照合し、同名企業はURLの手がかりで絞る", () => {
  const first = entity("Q1", "株式会社サンプル", "https://sample.example");
  const second = entity("Q2", "サンプル", "https://other.example");
  const entities = { Q1: first, Q2: second };
  assert.equal(icons.companyKey("株式会社 サンプル"), icons.companyKey("サンプル株式会社"));
  assert.equal(icons.makeCandidates({ Q1: first }, "サンプル").automaticId, "Q1");
  assert.equal(icons.makeCandidates(entities, "サンプル").automaticId, "");
  assert.equal(icons.makeCandidates(entities, "サンプル", "recruit.other.example").automaticId, "Q2");
  assert.equal(icons.makeCandidates(entities, "サンプル", "", "sample").automaticId, "Q1");
  assert.equal(icons.makeCandidates({ Q1: first }, "サンプル", "unrelated.example").automaticId, "");
  assert.equal(icons.makeCandidates({ Q1: first }, "名前が違う").automaticId, "");
  assert.equal(icons.makeCandidates({ Q1: entity("Q1", "秘密", "https://127.0.0.1") }, "秘密").candidates.length, 0);
  const product = { ...first, descriptions: { ja: { value: "携帯型ゲーム機" } } };
  assert.equal(icons.makeCandidates({ Q1: product }, "サンプル").candidates.length, 0);
});

function responseObject() {
  return { headers: {}, setHeader(key, value) { this.headers[key] = value; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
}

test("同名の紀要や大学のリポジトリは企業候補から除く", () => {
  const company = entity("Q1", "Example", "https://example.co.jp/");
  const journal = entity("Q2", "Example", "https://publication.example/");
  journal.claims.P31 = [{ mainsnak: { datavalue: { value: { id: "Q11605103" } } } }];
  const archive = entity("Q3", "Example", "https://university.repo.nii.ac.jp/search?q=1");
  const result = icons.makeCandidates({ company, journal, archive }, "Example");
  assert.deepEqual(result.candidates.map(item => item.id), ["Q1"]);
  assert.equal(result.automaticId, "Q1");
});

test("サントリーとKIRINは略称・正式名を照合し、別会社や子会社は区別する", async () => {
  const original = global.fetch;
  global.fetch = async () => { throw new Error("外部検索停止中"); };
  try {
    for (const [names, host] of [
      [["サントリー", "サントリーホールディングス株式会社", "サントリーHD", "SUNTORY"], "www.suntory.co.jp"],
      [["KIRIN", "ＫＩＲＩＮ", "キリン", "キリンホールディングス", "Kirin Holdings Company, Limited"], "www.kirinholdings.com"]
    ]) {
      for (const name of names) {
        const response = responseObject();
        await handler({ method: "POST", headers: { "content-type": "application/json" }, body: { name } }, response);
        const top = response.body.candidates[0];
        assert.equal(response.code, 200);
        assert.equal(new URL(top.website).hostname, host);
        assert.equal(response.body.automaticId, top.id);
        assert.ok(top.logos.length);
      }
    }
    assert.equal(icons.verifiedCandidate("キリンビール"), null);
    assert.equal(icons.verifiedCandidate("サントリー食品インターナショナル"), null);
    assert.equal(icons.verifiedCandidate("KIRIN", "other.example").automaticId, "");
    assert.equal(icons.verifiedCandidate("サントリー", "", "other").automaticId, "");
    assert.ok(icons.verifiedCandidate("KIRIN", "www.kirin.co.jp").automaticId);
  } finally { global.fetch = original; }
});

test("ロゴ付きの企業が特定できればWikidataだけを参照し、同じ企業の検索を再利用する", async () => {
  const original = global.fetch;
  const calls = [];
  const company = entity("Q10", "検証株式会社", "https://verified.example");
  company.claims.P154 = [{ mainsnak: { datavalue: { value: "Verified Logo.svg" } } }];
  global.fetch = async (url) => {
    calls.push(String(url));
    return Response.json(new URL(url).searchParams.get("action") === "wbsearchentities"
      ? { search: [{ id: "Q10" }] } : { entities: { Q10: company } });
  };
  try {
    const request = { method: "POST", headers: { "content-type": "application/json" }, body: { name: "検証株式会社", hint: "https://evil.example/private?token=SECRET", tenant: "verified" } };
    const first = responseObject(); await handler(request, first);
    assert.equal(first.code, 200);
    assert.equal(first.body.automaticId, "Q10");
    const second = responseObject(); await handler(request, second);
    assert.equal(second.code, 200);
    assert.equal(calls.length, 2);
    assert.ok(calls.every((url) => new URL(url).origin === "https://www.wikidata.org"));
    assert.equal(calls.join("\n").includes("SECRET"), false);
    const bad = responseObject(); await handler({ ...request, body: { name: "user@example.com" } }, bad);
    assert.equal(bad.code, 400); assert.equal(calls.length, 2);
    const unavailable = responseObject(); global.fetch = async () => Response.json({}, { status: 503 });
    await handler({ ...request, body: { name: "未取得株式会社" } }, unavailable);
    assert.equal(unavailable.code, 502);
  } finally { global.fetch = original; }
});

test("片方の言語の検索が失敗した場合は手動候補だけを返す", async () => {
  const original = global.fetch;
  global.fetch = async (url) => {
    const params = new URL(url).searchParams;
    if (params.get("language") === "en") return new Response("", { status: 503 });
    return Response.json(params.get("action") === "wbsearchentities"
      ? { search: [{ id: "Q45" }] } : { entities: { Q45: entity("Q45", "Incomplete", "https://sample.example") } });
  };
  try {
    const response = responseObject();
    await handler({ method: "POST", headers: { "content-type": "application/json" }, body: { name: "Incomplete" } }, response);
    assert.equal(response.body.candidates[0].id, "Q45");
    assert.equal(response.body.automaticId, "");
  } finally { global.fetch = original; }
});

test("同じ別名検索でも、入力した元の社名が裏付けられるかは毎回独立に照合する", async (t) => {
  const company = entity("Q787", "東雲工業", "https://shinonome.example");
  company.aliases.ja = [{ value: "東雲工" }];
  company.claims.P154 = [{ mainsnak: { datavalue: { value: "Shinonome.svg" } } }];
  const calls = [];
  t.mock.method(global, "fetch", async (url) => {
    const p = new URL(url).searchParams;
    calls.push(p);
    return Response.json(p.get("action") === "wbsearchentities" ? { search: [{ id: "Q787" }] } : { entities: { Q787: company } });
  });
  for (const [original, id] of [["東雲工", "Q787"], ["全く別の企業", ""]]) {
    const response = responseObject();
    await handler({ method: "POST", headers: { "content-type": "application/json" }, body: { name: "東雲工業", original } }, response);
    assert.equal(response.body.automaticId, "Q787");
    assert.equal(response.body.originalId, id);
  }
  assert.equal(calls.length, 2);
  assert.ok(calls.every((parameters) => !parameters.has("original")));
});

test("英語名は日本語と英語の検索結果を合わせ、詳細をまとめて取得する", async () => {
  const original = global.fetch, calls = [];
  global.fetch = async (url) => {
    const params = new URL(url).searchParams; calls.push(params);
    if (params.get("action") === "wbsearchentities")
      return Response.json({ search: [{ id: params.get("language") === "ja" ? "Q41" : "Q42" }] });
    return Response.json({ entities: { Q41: entity("Q41", "Example Test", "https://first.example"),
      Q42: entity("Q42", "Example Test", "https://second.example") } });
  };
  try {
    const response = responseObject();
    await handler({ method: "POST", headers: { "content-type": "application/json" },
      body: { name: "Example Test Inc.", hint: "second.example" } }, response);
    assert.equal(response.code, 200);
    assert.equal(response.body.automaticId, "Q42");
    assert.deepEqual(calls.filter((p) => p.get("action") === "wbsearchentities").map((p) => p.get("language")), ["ja", "en"]);
    assert.equal(calls.filter((p) => p.get("action") === "wbgetentities").length, 1);
  } finally { global.fetch = original; }
});

function pickerHarness(candidates = [{ id: "Q1", name: "サンプル", website: "https://sample.example/", description: "企業", logos: ["Sample logo.svg"] }], automaticId = "Q1", ai = {}) {
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; this.handlers = {}; this.value = ""; this.attrs = {}; this.naturalWidth = 0; this.naturalHeight = 0; }
    addEventListener(name, fn) { this.handlers[name] = fn; }
    setAttribute(name, value) { this.attrs[name] = value; }
    removeAttribute(name) { delete this[name]; }
    append(...children) { this.children.push(...children); }
    set textContent(value) { this.text = value; this.children = []; }
    get textContent() { return this.text || ""; }
  }
  const fields = Object.fromEntries(["companyName", "mypageUrl", "officialUrl", "logoUrl"].map((name) => [name, new Element("input")]));
  fields.companyName.value = "株式会社サンプル";
  fields.mypageUrl.value = "https://recruit.sample.example/login?id=SECRET";
  const panel = new Element("panel"), button = new Element("button"), queryInput = new Element("input"), summary = new Element("summary"), timers = [], bodies = [];
  const aiPanel = new Element("div");
  const context = vm.createContext({ URL, AbortController, SHUKATSU_ICON_AI_VALIDATION: require("../icon-ai-validation.js"), document: { createElement: (tag) => new Element(tag) },
    setTimeout: (fn, delay) => { const timer = { fn, delay }; timers.push(timer); return timer; }, clearTimeout: (timer) => { if (timer) timer.cancelled = true; },
    fetch: async (_url, options) => {
      const body = JSON.parse(options.body);
      bodies.push(body);
      return Response.json(body.original && ai.response ? ai.response : { candidates, automaticId });
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../company-icons.js"), "utf8"), context);
  const picker = context.SHUKATSU_ICONS.createPicker({ form: { elements: fields }, panel, button, queryInput, summary, aiPanel, getSuggestAliases: () => ai.suggest });
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const run = async () => { picker.schedule(); await timers.findLast((timer) => timer.delay === 800 && !timer.cancelled)?.fn(); await flush(); };
  const walk = (node) => [node, ...node.children.flatMap(walk)];
  const options = () => walk(panel).filter((node) => node.tag === "button");
  const images = () => options().map((option) => option.children[0]);
  const load = async (image, width, height = width) => { image.naturalWidth = width; image.naturalHeight = height; image.onload?.(); await flush(); };
  const fail = async (image) => { image.onerror?.(); await flush(); };
  const aiButtons = () => aiPanel.children.filter((item) => item.tag === "button" && !item.hidden);
  return { fields, panel, button, queryInput, summary, picker, run, options, images, load, fail, bodies, flush, aiPanel, aiButtons,
    timers, resetAiCache: context.SHUKATSU_ICONS.resetAiCache };
}

test("通常の候補画像が読めるときはQwenを呼ばず、候補なしなら自動で再検索する", async () => {
  const calls = [];
  const ai = {
    suggest: async (names) => {
      calls.push([...names]);
      return { suggestions: [{ index: 0, aliases: ["別名商事"], domain: "" }], remainingToday: 29 };
    },
    response: { candidates: [{ id: "Q2", name: "別名商事", website: "https://sample.example/", exact: true }], automaticId: "Q2" }
  };
  const found = pickerHarness(undefined, "Q1", ai);
  await found.run();
  for (const image of found.images()) await found.load(image, 64);
  assert.equal(found.aiPanel.hidden, true);
  assert.equal(calls.length, 0);
  const h = pickerHarness([], "", ai);
  h.fields.companyName.value = "株式会社サンプル【本選考】";
  await h.run();
  assert.equal(h.aiButtons().length, 0);
  assert.deepEqual(calls, [["サンプル"]]);
  assert.equal(h.bodies.at(-1).name, "別名商事");
  assert.equal(h.bodies.at(-1).original, "サンプル");
  assert.ok(!JSON.stringify(h.bodies).includes("SECRET"));
  assert.match(h.aiPanel.children[0].textContent, /残り29回/u);
  await h.load(h.images()[0], 128);
  assert.equal(h.summary.textContent, "自動選択");
  assert.equal(h.fields.logoUrl.value, "https://sample.example/favicon.svg");
  assert.equal(h.fields.companyName.value, "株式会社サンプル【本選考】");
});

test("画像取得が全滅した場合の未確認ドメインは確認ボタンを押すまで読み込まない", async () => {
  const h = pickerHarness([{ id: "Q1", name: "検証", website: "https://example.example/" }], "Q1", {
    suggest: async () => ({ suggestions: [{ index: 0, aliases: [], domain: "new-corp.co.jp" }] })
  });
  await h.run();
  const [broken] = h.images();
  for (let i = 0; i < 5; i++) await h.fail(broken);
  assert.match(h.aiPanel.children[0].textContent, /new-corp\.co\.jp/u);
  assert.ok(!h.images().some((img) => img.src?.includes("new-corp")));
  const [check] = h.aiButtons();
  assert.match(check.textContent, /ドメイン/u);
  check.handlers.click();
  assert.equal(h.images()[0].src, "https://new-corp.co.jp/favicon.svg");
  await h.load(h.images()[0], 128);
  assert.equal(h.fields.logoUrl.value, "");
});

test("ユーザーが編集した場合はQwenの古い回答を無視し、停止・未ログイン・利用枠切れにも対応する", async () => {
  const guest = pickerHarness([], "");
  await guest.run();
  assert.equal(guest.aiButtons().length, 0);
  assert.match(guest.aiPanel.children[0].textContent, /ログイン/u);
  const exhausted = pickerHarness([], "", { suggest: async () => { throw Object.assign(Error("本日の上限です"), { status: 429 }); } });
  await exhausted.run();
  assert.equal(exhausted.aiButtons().length, 0);
  assert.equal(exhausted.button.disabled, false);
  assert.match(exhausted.aiPanel.children[0].textContent, /上限/u);
  let finish, signal;
  const h = pickerHarness([], "", { suggest: async (_, s) => {
    signal = s;
    return new Promise((resolve) => { finish = resolve; });
  } });
  await h.run();
  assert.equal(h.summary.textContent, "Qwenで再検索中…");
  h.fields.logoUrl.value = "https://manual.example/icon.png";
  h.fields.logoUrl.handlers.input();
  assert.equal(signal.aborted, true);
  finish({ suggestions: [{ index: 0, aliases: ["別会社"], domain: "" }] });
  await h.flush();
  assert.equal(h.bodies.length, 1);
  assert.equal(h.fields.logoUrl.value, "https://manual.example/icon.png");
  assert.equal(h.aiPanel.hidden, true);
});

test("候補画像の一部が失敗しても残りを待ち、同名候補を表示できればAI利用枠を使わない", async () => {
  let calls = 0;
  const h = pickerHarness(undefined, "", { suggest: async () => { calls++; return { suggestions: [] }; } });
  await h.run();
  const [logo, site] = h.images();
  await h.fail(logo);
  assert.equal(calls, 0);
  await h.load(site, 180);
  assert.equal(calls, 0);
  assert.equal(h.fields.logoUrl.value, "");
  assert.equal(h.summary.textContent, "候補あり");
  assert.equal(h.aiButtons()[0].textContent, "Qwenで再検索");
});

test("通常の画像がすべて失敗しても自動で再検索するのは1回で、AIの候補だけでは選択しない", async () => {
  let calls = 0;
  const h = pickerHarness([{ id: "Q1", website: "https://sample.example/" }], "Q1", {
    suggest: async () => { calls++; return { suggestions: [{ index: 0, aliases: ["別名工業"], domain: "" }] }; },
    response: { candidates: [{ id: "Q2", exact: true, name: "別名工業", website: "https://another.example/" }], automaticId: "Q2" }
  });
  await h.run();
  const [original] = h.images();
  for (let i = 0; i < 5; i++) await h.fail(original);
  const [additional] = h.images();
  assert.equal(calls, 1);
  assert.match(additional.src, /another\.example/u);
  await h.load(additional, 64);
  assert.equal(h.fields.logoUrl.value, "");
  assert.equal(h.summary.textContent, "Qwenの候補あり");
  h.options()[0].handlers.click();
  assert.equal(h.fields.logoUrl.value, additional.src);
  assert.equal(calls, 1);
});

test("企業名の変換中や編集直後はQwenを待機し、入力を変えたら古い処理を止める", async () => {
  const calls = [];
  const h = pickerHarness([], "", { suggest: async (names) => { calls.push(...names); return { suggestions: [] }; } });
  const field = h.fields.companyName;
  field.handlers.compositionstart();
  field.handlers.input({ isComposing: true });
  assert.equal(h.timers.length, 0);
  field.handlers.compositionend();
  await h.timers.findLast((timer) => timer.delay === 800).fn();
  await h.flush();
  assert.equal(calls.length, 0);
  const pending = h.timers.at(-1);
  assert.equal(h.summary.textContent, "Qwen再検索待ち");
  field.value = "別名商事";
  field.handlers.input();
  assert.equal(pending.cancelled, true);
  await pending.fn();
  assert.equal(calls.length, 0);
  await h.timers.findLast((timer) => timer.delay === 800).fn();
  await h.flush();
  await h.timers.at(-1).fn();
  assert.deepEqual(calls, ["別名商事"]);
});

test("同じ社名の提案は再利用し、ログアウト時の破棄後は再取得する", async () => {
  let calls = 0;
  const h = pickerHarness([], "", { suggest: async () => {
    calls++;
    return { suggestions: [{ index: 0, aliases: ["別の社名"], domain: "" }], remainingToday: 20 };
  } });
  await h.run();
  h.picker.reset();
  h.fields.mypageUrl.value = "https://recruit.new.example/login";
  await h.run();
  assert.equal(calls, 1);
  assert.equal(h.bodies.at(-1).hint, "recruit.new.example");
  assert.match(h.aiPanel.children[0].textContent, /再利用/u);
  h.resetAiCache();
  await h.run();
  assert.equal(calls, 2);
});

test("読み込めた画像から解像度を比較し、URLの秘密部分を送らない", async () => {
  const h = pickerHarness(); await h.run();
  assert.equal(h.fields.logoUrl.value, "");
  const [logo, site] = h.images();
  await h.load(logo, 24);
  assert.match(h.fields.logoUrl.value, /commons\.wikimedia\.org/);
  await h.load(site, 64);
  assert.equal(h.fields.logoUrl.value, "https://sample.example/favicon.svg");
  assert.equal(h.options()[1].attrs["aria-pressed"], "true");
  assert.equal(JSON.stringify(h.bodies).includes("SECRET"), false);
  h.fields.companyName.value = "別企業"; h.fields.companyName.handlers.input();
  assert.equal(h.fields.logoUrl.value, "");
});

test("手動URLを優先し、閉じた画面への遅い画像読み込みを無視する", async () => {
  const manual = pickerHarness(); manual.fields.logoUrl.value = "https://manual.example/logo.png"; await manual.run();
  assert.equal(manual.bodies.length, 0);
  const stale = pickerHarness(); await stale.run();
  const image = stale.images()[0], late = image.onload;
  stale.picker.reset(); image.naturalWidth = image.naturalHeight = 32; late(); await stale.flush();
  assert.equal(stale.fields.logoUrl.value, "");
  const changed = pickerHarness(); await changed.run();
  const other = changed.images()[0], delayed = other.onload;
  changed.fields.logoUrl.value = "https://manual.example/logo.png"; changed.fields.logoUrl.handlers.input();
  other.naturalWidth = other.naturalHeight = 32; delayed(); await changed.flush();
  assert.equal(changed.fields.logoUrl.value, "https://manual.example/logo.png");
});

test("小さすぎる画像と取得失敗では次の形式を試し、失敗候補は選択できない", async () => {
  const h = pickerHarness([{ id: "Q1", name: "サンプル", website: "https://sample.example/" }], "");
  await h.run(); const [image] = h.images();
  assert.match(image.src, /favicon\.svg$/);
  await h.load(image, 1); assert.match(image.src, /apple-touch-icon\.png$/);
  await h.fail(image); assert.match(image.src, /favicon\.ico$/);
  await h.fail(image); await h.fail(image); await h.fail(image);
  assert.equal(h.options()[0].hidden, true);
  assert.equal(h.fields.logoUrl.value, "");
});

test("曖昧な候補は手動選択でき、別名検索でも既存の画像を維持する", async () => {
  const h = pickerHarness([{ id: "Q1", name: "サンプル", website: "https://sample.example/", logos: ["Sample.svg"] }], "");
  await h.run(); const [logo, site] = h.images();
  await h.load(logo, 64); await h.load(site, 32);
  assert.equal(h.fields.logoUrl.value, "");
  h.options()[1].handlers.click();
  assert.equal(h.fields.logoUrl.value, "https://sample.example/favicon.svg");
  h.queryInput.value = "別名"; h.queryInput.handlers.input(); await h.button.handlers.click(); await h.flush();
  assert.equal(h.bodies.at(-1).name, "別名");
  await h.load(h.images()[0], 64);
  assert.equal(h.fields.logoUrl.value, "https://sample.example/favicon.svg");
});

test("マイページしかないときは手動検索でのみ確認し、採用サービスの画像は使わない", async () => {
  const h = pickerHarness([], "");
  await h.run();
  assert.equal(h.images().length, 0);
  await h.button.handlers.click();
  const [image] = h.images();
  assert.equal(image.src, "https://recruit.sample.example/favicon.svg");
  await h.load(image, 48);
  assert.equal(h.fields.logoUrl.value, "");
  h.fields.mypageUrl.value = "https://job.axol.jp/hy/s/sample_28/entry?token=SECRET";
  await h.button.handlers.click();
  assert.equal(h.images().length, 0);
  assert.ok(!JSON.stringify(h.bodies).includes("SECRET"));
});

test("手動で選んだ画像は、後から高解像度の画像が届いても変わらない", async () => {
  const h = pickerHarness();
  await h.run();
  const [logo, site] = h.images();
  await h.load(logo, 24);
  h.options()[0].handlers.click();
  await h.load(site, 128);
  assert.match(h.fields.logoUrl.value, /Sample_logo\.svg$/u);
  assert.equal(h.options()[0].attrs["aria-pressed"], "true");
  assert.equal(h.options()[1].attrs["aria-pressed"], "false");
});

test("個別編集でも登録サイトの既定アイコンが失敗したら照合済みの画像で補う", async () => {
  const site = "https://sample.example/";
  const h = pickerHarness([{ id: "Q1", name: "サンプル", website: site, siteIcons: [site + "images/logo.png"] }]);
  h.fields.officialUrl.value = site + "recruit?token=SECRET";
  await h.run();
  assert.equal(h.bodies.length, 0);
  const [first] = h.images();
  for (let i = 0; i < 5; i++) await h.fail(first);
  assert.equal(h.bodies.length, 1);
  assert.equal(JSON.stringify(h.bodies).includes("SECRET"), false);
  const [extra] = h.images();
  assert.equal(extra.src, site + "images/logo.png");
  await h.load(extra, 180);
  assert.equal(h.fields.logoUrl.value, extra.src);
});

test("採用マイページのドメインがあっても、公式サイトの画像が失敗しても企業ロゴを選べる", async () => {
  for (const [name, page, file] of [
    ["サントリー", "https://suntory.saiyo.jp/2028/login?id=SECRET", "SUNTORY_logo.svg"],
    ["KIRIN", "https://service.onecareercloud.jp/login?id=SECRET", "Kirin_logo.svg"]
  ]) {
    const h = pickerHarness([], "");
    h.fields.companyName.value = name;
    h.fields.mypageUrl.value = page;
    await h.run();
    assert.equal(icons.domainHint(page), "");
    assert.equal(h.bodies.length, 0);
    const [logo, site] = h.images();
    assert.equal(new URL(logo.src).hostname, "upload.wikimedia.org");
    assert.ok(logo.src.endsWith(file));
    assert.equal(site.src, name === "サントリー" ? "https://www.suntory.co.jp/favicon.ico" : "https://www.kirinholdings.com/icon-192.png");
    for (let i = 0; i < 8 && site.onerror; i++) await h.fail(site);
    await h.load(logo, 300, 44);
    assert.equal(h.fields.logoUrl.value, logo.src);
    assert.equal(h.options()[0].attrs["aria-pressed"], "true");
  }
});

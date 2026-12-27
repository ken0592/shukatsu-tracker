"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
process.env.CLOUDFLARE_ACCOUNT_ID = "demo";
process.env.CLOUDFLARE_AI_TOKEN = "test";
const api = require("../api/ai-cards.js");
const ai = require("../ai.js");
const aliases = require("../lib/ai-icon-aliases.js");

async function post(body, output, { status = 200, authorization = "Bearer user", quotaAllowed = true } = {}) {
  const original = global.fetch;
  const operations = [];
  let sent, providerUrl, authCalls = 0;
  const result = { setHeader() {}, status(code) { this.code = code; return this; }, json(value) { this.value = value; } };
  global.fetch = async (url, options) => {
    if (url.includes("/auth/v1/user")) {
      authCalls++;
      return Response.json({ id: "owner", email_confirmed_at: "2026-01-01" });
    }
    if (url.includes("/rpc/manage_ai_quota")) {
      const operation = JSON.parse(options.body);
      operations.push(operation);
      return Response.json([{ is_allowed: quotaAllowed, remaining: operation.operation === "release" ? 30 : 29 }]);
    }
    assert.match(url, /^https:\/\/api\.cloudflare\.com\//u);
    providerUrl = url;
    sent = JSON.parse(options.body);
    return Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] }, { status });
  };
  try {
    await api({ method: "POST", headers: { "content-type": "application/json", authorization }, body }, result);
  } finally { global.fetch = original; }
  return { ...result, operations, sent, providerUrl, authCalls };
}

test("ログインした利用者の企業名だけを標準Qwenへ送り、検証済みの候補を返す", async () => {
  const result = await post({ task: "icon-aliases", names: ["東京海上日動", "ＫＩＲＩＮ"], memo: "SECRET" }, {
    suggestions: [
      { index: 1, aliases: ["キリンホールディングス", "KIRIN", "Kirin Holdings"], domain: "WWW.KIRINHOLDINGS.COM" },
      { index: 0, aliases: ["東京海上日動火災保険", "Tokio Marine & Nichido"], domain: "www.tokiomarine-nichido.co.jp" }
    ]
  });
  assert.equal(result.code, 200);
  assert.equal(result.value.model, ai.defaultCloudflareModel);
  assert.ok(result.providerUrl.endsWith(ai.defaultCloudflareModel));
  assert.deepEqual(result.operations.map(x => x.operation), ["reserve", "commit"]);
  assert.equal(result.operations[0].ticket, result.operations[1].ticket);
  assert.deepEqual(result.value.suggestions, [
    { index: 0, aliases: ["東京海上日動火災保険", "Tokio Marine & Nichido"], domain: "tokiomarine-nichido.co.jp" },
    { index: 1, aliases: ["キリンホールディングス", "Kirin Holdings"], domain: "kirinholdings.com" }
  ]);
  assert.deepEqual(JSON.parse(result.sent.messages[1].content), [{ index: 0, name: "東京海上日動" }, { index: 1, name: "KIRIN" }]);
  assert.doesNotMatch(JSON.stringify(result.sent), /SECRET/u);
  assert.equal(result.sent.chat_template_kwargs.enable_thinking, false);
});

test("未ログイン、無効な件数や認証情報は利用枠とAIを呼ばない", async () => {
  const unauthenticated = await post({ task: "icon-aliases", names: ["東雲"] }, {}, { authorization: "" });
  assert.equal(unauthenticated.code, 401);
  assert.equal(unauthenticated.authCalls, 0);
  for (const names of [[], Array(11).fill("東雲"), ["a"], ["https://corp.co.jp/login?token=secret"],
    ["user@example.com"], ["password: abc"], ["パスワード 123456"], ["会社\n別会社"],
    ["ghp_123456789012345678901234567890"], ["a".repeat(121)], [null]]) {
    const result = await post({ task: "icon-aliases", names }, {});
    assert.equal(result.code, 400, JSON.stringify(names));
    assert.deepEqual(result.operations, []);
    assert.equal(result.sent, undefined);
  }
  const quota = await post({ task: "icon-aliases", names: ["東雲"] }, {}, { quotaAllowed: false });
  assert.equal(quota.code, 429);
  assert.deepEqual(quota.operations.map(x => x.operation), ["reserve"]);
  assert.equal(quota.sent, undefined);
});

test("不正な結果や候補なしでは利用枠を返却する", async () => {
  for (const output of [{}, { suggestions: [] },
    { suggestions: [{ index: 0, aliases: ["株式会社東雲"], domain: "" }] },
    { suggestions: [{ index: 7, aliases: ["東雲産業"], domain: "shinonome.co.jp" }] },
    { suggestions: [{ index: 0, aliases: ["https://evil.co.jp", "東雲"], domain: "https://evil.co.jp" }] },
    { suggestions: [{ index: 0, aliases: ["東雲産業"], domain: "" }, { index: 0, aliases: ["東雲商事"], domain: "" }] }]) {
    const result = await post({ task: "icon-aliases", names: ["東雲"] }, output);
    assert.equal(result.code, 422);
    assert.deepEqual(result.operations.map(x => x.operation), ["reserve", "release"]);
    assert.equal(result.value.remainingToday, 30);
  }
  const busy = await post({ task: "icon-aliases", names: ["東雲"] }, {}, { status: 429 });
  assert.equal(busy.code, 429);
  assert.deepEqual(busy.operations.map(x => x.operation), ["reserve", "release"]);
});

test("ドメインと別名は安全な形式に限り、重複や範囲外の index を除外する", () => {
  for (const value of ["https://example.co.jp", "127.0.0.1", "host.local", "corp.co.jp/path", "a@corp.co.jp", "corp.co.jp?x=1", "localhost",
    "0x7f.0x0.0x0.0x1", "127.0.0.1.nip.io", "co.jp", "company.saiyo.jp", "job.axol.jp", "company.github.io", "wordpress.com"]) {
    assert.equal(aliases.corporateDomain(value), "", value);
  }
  const result = aliases.parse({ result: { response: {
    suggestions: [
      { index: 0, aliases: ["東雲", "東雲産業", "東雲産業", "password abc"], domain: "www.shinonome.co.jp" },
      { index: 4, aliases: ["別企業"], domain: "other.co.jp" }
    ]
  } } }, ["東雲"]);
  assert.deepEqual(result, { suggestions: [{ index: 0, aliases: ["東雲産業"], domain: "shinonome.co.jp" }] });
});

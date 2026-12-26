"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const icons = require("../company-icons.js");
const { commonsIconUrl, addCommonsIconUrls } = require("../lib/commons-icon.js");

test("Commonsのファイル名から直接画像URLを作り、候補に対応付ける", () => {
  assert.equal(commonsIconUrl("SUNTORY logo.svg"), "https://upload.wikimedia.org/wikipedia/commons/3/34/SUNTORY_logo.svg");
  assert.equal(commonsIconUrl("Kirin logo.svg"), "https://upload.wikimedia.org/wikipedia/commons/3/3b/Kirin_logo.svg");
  const file = "日本企業 ロゴ.svg";
  const direct = commonsIconUrl(file);
  assert.match(direct, /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/[0-9a-f]\/[0-9a-f]{2}\//u);
  assert.equal(decodeURIComponent(direct.split("/").at(-1)), "日本企業_ロゴ.svg");
  const original = { candidates: [{ id: "Q1", logos: [file, "../private.svg"] }], automaticId: "Q1" };
  const result = addCommonsIconUrls(original);
  assert.deepEqual(result.candidates[0].logoUrls, [direct, ""]);
  assert.equal(original.candidates[0].logoUrls, undefined);
  assert.equal(commonsIconUrl("https://other.example/file.svg"), "");
});

test("直接画像を先に試し、URLのホスト・ファイル名が異なる場合は採用しない", () => {
  const file = "企業 ロゴ.svg";
  const direct = commonsIconUrl(file);
  const candidate = { logos: [file], logoUrls: [direct] };
  const sources = icons.imageChoices(candidate)[0].sources;
  assert.equal(sources[0], direct);
  assert.match(sources[1], /^https:\/\/commons\.wikimedia\.org\/wiki\/Special:FilePath\//u);
  for (const invalid of ["https://evil.example/logo.svg", direct + "?token=secret",
    direct.replace("upload.wikimedia.org", "upload.wikimedia.org.evil.example"), commonsIconUrl("別会社.svg")]) {
    const fallback = icons.imageChoices({ logos: [file], logoUrls: [invalid] })[0].sources;
    assert.equal(fallback.length, 1);
    assert.match(fallback[0], /^https:\/\/commons\.wikimedia\.org\//u);
  }
});

test("公式サイトのwww有無を補い、採用サービスやサブドメインへ推測を広げない", () => {
  assert.ok(icons.iconSources("https://example.co.jp/private?secret=x").includes("https://www.example.co.jp/favicon.ico"));
  assert.ok(icons.iconSources("https://www.example.com/").includes("https://example.com/favicon.ico"));
  assert.ok(icons.iconSources("https://recruit.example.co.jp/").every((url) => url.startsWith("https://recruit.example.co.jp/")));
  for (const host of ["co.jp", "ac.jp", "co.uk", "com.au", "org.uk"]) {
    assert.ok(icons.iconSources("https://" + host).every((url) => url.startsWith("https://" + host + "/")));
  }
  assert.ok(icons.iconSources("https://company.co.uk/").includes("https://www.company.co.uk/favicon.ico"));
  assert.deepEqual(icons.iconSources("https://hrmos.co/pages/company"), []);
});

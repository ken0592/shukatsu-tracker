"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const app = fs.readFileSync(require.resolve("../app.js"), "utf8");
const start = app.indexOf("function useNextLogoSource(");
const end = app.indexOf("function companyIconText(", start);
assert.ok(start >= 0 && end > start);
const context = vm.createContext({ URL });
vm.runInContext(app.slice(start, end), context);
const sources = (logoUrl) => Array.from(context.companyLogoSources({ logoUrl }));

test("Commons の直リンクだけ同じファイルの Special:FilePath を代替にする", () => {
  const direct = "https://upload.wikimedia.org/wikipedia/commons/f/f7/Dentsu_Soken_Logo.svg";
  const fallback = "https://commons.wikimedia.org/wiki/Special:FilePath/Dentsu_Soken_Logo.svg";
  assert.deepEqual(sources(direct), [direct, fallback]);
  const japanese = "https://upload.wikimedia.org/wikipedia/commons/1/12/" + encodeURIComponent("東雲_ロゴ.svg");
  assert.deepEqual(sources(japanese), [japanese,
    "https://commons.wikimedia.org/wiki/Special:FilePath/" + encodeURIComponent("東雲_ロゴ.svg")]);
  const image = { dataset: { logoSources: JSON.stringify(sources(direct)), logoIndex: "0" },
    src: direct, remove() { this.removed = true; } };
  context.useNextLogoSource(image);
  assert.equal(image.src, fallback);
  context.useNextLogoSource(image);
  assert.equal(image.removed, true);
});

test("無関係な URL や不正なファイル名には代替先を追加しない", () => {
  for (const url of [
    "https://commons.wikimedia.org/wiki/Special:FilePath/Example.svg",
    "https://example.com/logo.svg",
    "https://upload.wikimedia.org.evil.example/wikipedia/commons/f/f7/Logo.svg",
    "https://upload.wikimedia.org/wikipedia/commons/f/a7/Logo.svg",
    "https://upload.wikimedia.org/wikipedia/commons/f/f7/Logo%2Fother.svg",
    "https://upload.wikimedia.org/wikipedia/commons/f/f7/Logo%252Fother.svg",
    "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f7/Logo.svg/200px-Logo.svg",
    "https://upload.wikimedia.org:8443/wikipedia/commons/f/f7/Logo.svg"
  ]) assert.deepEqual(sources(url), [url]);
  assert.deepEqual(sources("https://upload.wikimedia.org/wikipedia/commons/f/f7/Logo.svg?token=secret"), []);
  assert.deepEqual(sources("http://upload.wikimedia.org/wikipedia/commons/f/f7/Logo.svg"), []);
});

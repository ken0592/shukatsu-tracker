"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const https = require("node:https");
const dns = require("node:dns");
const { Readable } = require("node:stream");
const { EventEmitter } = require("node:events");
const { parseSiteIcons, findSiteIcons } = require("../lib/site-icons.js");
const icons = require("../company-icons.js");

test("公式ページ内で宣言された同一オリジンのアイコンに限定し、サイズ順にクエリなしで返す", () => {
  const site = "https://corp.example/";
  const html = [
    '<link rel="shortcut icon" href="/custom/icon.ico?202501">',
    '<link href="img/app.png#name" sizes="180x180" rel="apple-touch-icon">',
    '<LINK REL=icon href="/assets/brand.svg?v=5">',
    '<link rel=icon href="https://other.example/x.svg">',
    '<link rel=icon href="https://user:private@corp.example/y.svg">',
    '<link rel=icon href="http://corp.example/a.svg">',
    '<link rel=icon href="//corp.example:8443/a.svg">',
    '<link rel=icon href="data:image/png,icon.svg">',
    '<link rel=stylesheet href="/wrong.svg">',
    '<!-- <link rel=icon href="/old.svg"> -->',
    '<script>const text = \'<link rel=icon href="/fake.svg">\'</script>',
    '</head><body><link rel=icon href="/body.svg">'
  ].join("\n");
  const expected = [site + "assets/brand.svg", site + "img/app.png", site + "custom/icon.ico"];
  assert.deepEqual(parseSiteIcons(html, site), expected);
  const choices = icons.imageChoices({ website: site, siteIcons: expected });
  assert.deepEqual(choices[0].sources.slice(0, 3), expected);
  assert.deepEqual(icons.imageChoices({ website: site, siteIcons: [
    "https://other.example/image.png", site + "secret.png?x=1", site + "bad.html"
  ] }, false), []);
});

test("検索APIの公式サイト確認は公開IPv4だけを使い、パス付きURL・リダイレクト・採用サービスを辿らない", async (t) => {
  let address, calls = 0, connect;
  t.mock.method(dns, "lookup", (_host, options, done) => {
    assert.equal(options.family, 4);
    done(null, address, 4);
  });
  t.mock.method(https, "get", (site, options, onResponse) => {
    calls++;
    assert.equal(options.agent, false);
    assert.equal(options.family, 4);
    connect = options.lookup;
    const response = Readable.from([Buffer.from('<link rel="icon" href="/new/logo.svg"></head>')]);
    response.statusCode = calls === 1 ? 302 : 200;
    response.headers = { "content-type": "text/html", location: "https://unexpected.invalid/" };
    queueMicrotask(() => onResponse(response));
    return new EventEmitter();
  });
  for (const site of ["https://127.0.0.1/", "https://private.local/", "https://hrmos.co/", "https://company.co.jp/login?code=SECRET"]) {
    assert.deepEqual(await findSiteIcons(site, "test"), []);
  }
  assert.equal(calls, 0);
  assert.deepEqual(await findSiteIcons("https://redirect.co.jp/", "test"), []);
  assert.equal(calls, 1);
  for (address of ["0.0.0.0", "10.0.0.1", "127.0.0.1", "172.18.0.1", "192.168.0.1", "169.254.169.254", "100.64.0.1", "::1"]) {
    connect("company.co.jp", {}, (error) => assert.ok(error));
  }
  address = "93.184.216.34";
  connect("company.co.jp", {}, (error, ip, family) => {
    assert.equal(error, null);
    assert.equal(ip, address);
    assert.equal(family, 4);
  });
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await findSiteIcons("https://company.co.jp/", "test"), ["https://company.co.jp/new/logo.svg"]);
  }
  assert.equal(calls, 2);
});

test("一括設定で公式サイトのルート画像が失敗したら、企業に対応するページ内アイコンを試す", async (t) => {
  const image = "https://official.example/nested/icon.png";
  const original = global.Image;
  t.after(() => { global.Image = original; });
  global.Image = class {
    removeAttribute() {}
    set src(url) {
      this.naturalWidth = this.naturalHeight = 180;
      queueMicrotask(() => url === image ? this.onload() : this.onerror());
    }
  };
  t.mock.method(global, "fetch", async () => Response.json({
    candidates: [{ id: "Q1", website: "https://official.example/", siteIcons: [image] }], automaticId: "Q1"
  }));
  const options = { signal: new AbortController().signal };
  assert.equal(await icons.findAutomaticIcon({ companyName: "東雲", officialUrl: "https://official.example/" }, options), image);
  assert.equal(await icons.findAutomaticIcon({ companyName: "東雲", officialUrl: "https://other.example/" }, options), "");
});

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const icons = require("../company-icons.js");
const entry = (id, extra = {}) => ({ id, companyName: "検証会社", logoUrl: "", updatedAt: "old", ...extra });

test("一括設定は空欄だけを保存し、同社の検索を再利用、途中の編集を保護する", async () => {
  let entries = [entry("a"), entry("manual", { logoUrl: "https://manual.example/icon.png" }),
    entry("trash", { deletedAt: "yesterday" }), entry("b"), entry("missing", { companyName: "不明会社" }),
    entry("edited", { companyName: "編集中" })];
  const lookedUp = [], saved = [];
  const result = await icons.fillMissingIcons({ entries, signal: new AbortController().signal,
    getEntry: (id) => entries.find((item) => item.id === id),
    findIcon: async (item) => {
      lookedUp.push(item.id);
      if (item.id === "edited") entries = entries.map((e) => e.id === item.id ? { ...e, logoUrl: "manual" } : e);
      return item.id === "missing" ? "" : "https://verified.example/favicon.ico";
    },
    save: async (item, url) => { saved.push(item.id); item.logoUrl = url; return "saved"; }
  });
  assert.deepEqual(lookedUp, ["a", "missing", "edited"]);
  assert.deepEqual(saved, ["a", "b"]);
  assert.deepEqual([result.total, result.completed, result.saved, result.missing, result.skipped], [4, 4, 2, 1, 1]);
  assert.equal(entries.find((e) => e.id === "edited").logoUrl, "manual");
});

test("中止後の検索結果は保存せず、保存済みの企業は再実行の対象外", async () => {
  const entries = [entry("a"), entry("b", { companyName: "別会社" }), entry("c")];
  const controller = new AbortController();
  const saved = [];
  const result = await icons.fillMissingIcons({ entries, signal: controller.signal,
    getEntry: (id) => entries.find((e) => e.id === id),
    findIcon: async (item) => { if (item.id === "b") controller.abort(); return "https://verified.example/favicon.ico"; },
    save: async (item, url) => { saved.push(item.id); item.logoUrl = url; return "saved"; }
  });
  assert.equal(result.stopped, true);
  assert.equal(result.saved, 1);
  assert.deepEqual(saved, ["a"]);
  assert.deepEqual(entries.filter(icons.needsIcon).map((e) => e.id), ["b", "c"]);
});

test("検索障害は記録し、混雑時と保存失敗時は残りを止める", async () => {
  for (const stopAt of ["search", "save"]) {
    const entries = [entry("a"), entry("b", { companyName: "別会社" }), entry("c")];
    const called = [];
    const result = await icons.fillMissingIcons({ entries, signal: new AbortController().signal,
      getEntry: (id) => entries.find((e) => e.id === id),
      findIcon: async (item) => {
        called.push(item.id);
        if (item.id === "a") throw new Error("temporary failure");
        if (stopAt === "search") throw Object.assign(new Error("混雑中"), { stopBatch: true });
        return "https://verified.example/favicon.ico";
      },
      save: async () => { throw Object.assign(new Error("保存失敗"), { stopBatch: true }); }
    });
    assert.deepEqual(called, ["a", "b"]);
    assert.equal(result.failed, 2);
    assert.equal(result.stopped, true);
    assert.equal(result.completed, 2);
  }
});

test("実画像の読み込みを確認し、候補が曖昧なら保存用URLを返さない", async () => {
  const originalImage = global.Image, originalFetch = global.fetch;
  const loaded = [];
  global.Image = class {
    removeAttribute() {}
    set src(url) { loaded.push(url); queueMicrotask(() => {
      this.naturalWidth = this.naturalHeight = 32;
      url.endsWith(".ico") ? this.onload?.() : this.onerror?.();
    }); }
  };
  try {
    global.fetch = async () => { throw new Error("公式URLでは検索不要"); };
    assert.equal(await icons.findAutomaticIcon(entry("a", { officialUrl: "https://verified.example/path?token=SECRET" }), { signal: new AbortController().signal }), "https://verified.example/favicon.ico");
    assert.deepEqual(loaded, ["https://verified.example/favicon.svg", "https://verified.example/apple-touch-icon.png", "https://verified.example/favicon.ico"]);
    global.fetch = async () => Response.json({ candidates: [{ id: "Q1", website: "https://verified.example" }], automaticId: "" });
    assert.equal(await icons.findAutomaticIcon(entry("b"), { signal: new AbortController().signal }), "");
    assert.equal(loaded.length, 3);
    global.fetch = async () => new Response("", { status: 429 });
    await assert.rejects(icons.findAutomaticIcon(entry("c"), { signal: new AbortController().signal }), { stopBatch: true });
  } finally { global.Image = originalImage; global.fetch = originalFetch; }
});

test("一時的な502では通常検索だけを一度再試行し、停止中や混雑時には再送しない", async (t) => {
  const entries = [entry("a")], calls = [];
  const controller = new AbortController();
  let status = 502;
  t.mock.method(global, "fetch", async (url) => {
    calls.push(url);
    if (calls.length === 2) return Response.json({ candidates: [], automaticId: "" });
    if (calls.length === 3) queueMicrotask(() => controller.abort());
    return new Response("", { status });
  });
  const run = (signal) => icons.findAutomaticIcon(entries[0], { signal });
  assert.equal(await run(new AbortController().signal), "");
  assert.deepEqual(calls, ["/api/company-icons", "/api/company-icons"]);
  await assert.rejects(run(controller.signal), { name: "AbortError" });
  assert.equal(calls.length, 3);
  status = 429;
  await assert.rejects(run(new AbortController().signal), { stopBatch: true });
  assert.equal(calls.length, 4);
});

test("公式サイトに画像がない場合は同一ドメインの企業ロゴだけを使う", async () => {
  const originalImage = global.Image, originalFetch = global.fetch;
  const loaded = [];
  global.Image = class {
    removeAttribute() {}
    set src(url) {
      loaded.push(url);
      queueMicrotask(() => {
        this.naturalWidth = this.naturalHeight = 64;
        url.startsWith("https://commons.wikimedia.org/") ? this.onload?.() : this.onerror?.();
      });
    }
  };
  try {
    const request = entry("a", { officialUrl: "https://verified.example/private?token=SECRET" });
    for (const website of ["https://verified.example/", "https://unrelated.example/"]) {
      let body;
      global.fetch = async (_url, options) => {
        body = JSON.parse(options.body);
        return Response.json({ candidates: [{ id: "Q1", website, logos: ["Verified logo.svg"] }], automaticId: "Q1" });
      };
      const url = await icons.findAutomaticIcon(request, { signal: new AbortController().signal });
      assert.equal(body.hint, "verified.example");
      assert.equal(JSON.stringify(body).includes("SECRET"), false);
      if (website.includes("verified")) assert.match(url, /Verified_logo\.svg$/u);
      else assert.equal(url, "");
    }
    assert.equal(loaded.filter((url) => url.startsWith("https://commons.wikimedia.org/")).length, 1);
  } finally { global.Image = originalImage; global.fetch = originalFetch; }
});

test("一括設定でもサントリーとKIRINの画像を確認し、直接URLが失敗すればCommonsに切り替える", async () => {
  const originalImage = global.Image, originalFetch = global.fetch;
  global.fetch = async () => { throw new Error("外部検索停止中"); };
  global.Image = class {
    removeAttribute() {}
    set src(url) {
      queueMicrotask(() => {
        this.naturalWidth = url.endsWith(".svg") ? 300 : 192;
        this.naturalHeight = url.endsWith(".svg") ? 44 : 192;
        if (url.endsWith("/icon-192.png") || url.startsWith("https://commons.wikimedia.org/")) this.onload?.();
        else this.onerror?.();
      });
    }
  };
  try {
    const options = { signal: new AbortController().signal };
    const suntory = entry("a", { companyName: "サントリー", officialUrl: "https://www.suntory.co.jp/recruit/" });
    const kirin = entry("b", { companyName: "KIRIN", mypageUrl: "https://service.onecareercloud.jp/login" });
    assert.equal(await icons.findAutomaticIcon(suntory, options), "https://commons.wikimedia.org/wiki/Special:FilePath/SUNTORY_logo.svg");
    assert.equal(await icons.findAutomaticIcon(kirin, options), "https://www.kirinholdings.com/icon-192.png");
    assert.equal(await icons.findAutomaticIcon({ ...kirin, mypageUrl: "https://unrelated.example/" }, options), "");
  } finally { global.Image = originalImage; global.fetch = originalFetch; }
});

test("一括設定は大きく正方形に近い画像を選ぶ", async () => {
  const originalImage = global.Image, originalFetch = global.fetch;
  global.Image = class {
    removeAttribute() {}
    set src(url) {
      queueMicrotask(() => {
        this.naturalWidth = url.includes("commons.wikimedia.org") ? 240 : 48;
        this.naturalHeight = url.includes("commons.wikimedia.org") ? 24 : 48;
        this.onload?.();
      });
    }
  };
  global.fetch = async () => Response.json({ candidates: [
    { id: "Q1", website: "https://verified.example/", logos: ["Wide logo.svg"] }
  ], automaticId: "Q1" });
  try {
    assert.equal(await icons.findAutomaticIcon(entry("a"), { signal: new AbortController().signal }), "https://verified.example/favicon.svg");
  } finally { global.Image = originalImage; global.fetch = originalFetch; }
});

test("一括検索で片方の画像だけタイムアウトしても読込済みのロゴを使い、手動停止では破棄する", async (t) => {
  const original = global.Image;
  let finish;
  t.mock.method(global, "fetch", async () => Response.json({ candidates: [
    { id: "Q1", website: "https://verified.example/", logos: ["Example.svg"] }
  ], automaticId: "Q1" }));
  const originalTimer = global.setTimeout;
  t.mock.method(global, "setTimeout", (callback, ms, ...args) => {
    if (ms === 30000) { finish = callback; return; }
    return originalTimer(callback, ms, ...args);
  });
  global.Image = class {
    removeAttribute() {}
    set src(url) {
      if (!url.startsWith("https://commons.wikimedia.org/")) return;
      this.naturalWidth = this.naturalHeight = 64;
      queueMicrotask(() => { this.onload(); finish(); });
    }
  };
  t.after(() => { global.Image = original; });
  const run = (controller) => icons.findAutomaticIcon(entry("a"), { signal: controller.signal });
  assert.match(await run(new AbortController()), /Example\.svg$/u);
  const stop = new AbortController();
  const stopped = run(stop);
  finish = () => stop.abort();
  await assert.rejects(stopped, { name: "AbortError" });
});

function saveHarness(mode = "cloud") {
  const source = fs.readFileSync(require.resolve("../app.js"), "utf8");
  const body = source.slice(source.indexOf("async function saveBulkIcon("), source.indexOf("async function handleBulkIcons("));
  const state = { entries: [entry("a", { memo: "大切なメモ" })], mode, session: { user: { id: "u1" } } };
  const calls = [], scope = { userId: "u1" };
  let settle;
  const response = new Promise((resolve) => { settle = resolve; });
  const request = { update: (data) => { calls.push(["update", data]); return request; },
    eq: (key, value) => { calls.push([key, value]); return request; }, select: () => response };
  const context = { state, window: { SHUKATSU_ICONS: icons }, supabaseClient: { from: () => request },
    isCurrentUserScope: (s) => s.userId === state.session?.user.id,
    fromDbEntry: (row) => ({ ...state.entries[0], logoUrl: row.logo_url, updatedAt: row.updated_at }),
    renderCompanyList() {}, saveLocalEntries: () => true };
  vm.createContext(context); vm.runInContext(body, context);
  return { state, calls, scope, settle, context, save: context.saveBulkIcon };
}

test("クラウドはアイコン列だけを版指定で更新し、別端末の更新を上書きしない", async () => {
  const h = saveHarness();
  const result = h.save(h.state.entries[0], "https://verified.example/favicon.ico", h.scope);
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls)), [["update", { logo_url: "https://verified.example/favicon.ico" }], ["id", "a"], ["user_id", "u1"], ["updated_at", "old"]]);
  h.settle({ data: [] });
  assert.equal(await result, "skipped");
  assert.equal(h.state.entries[0].logoUrl, "");
  assert.equal(h.state.entries[0].memo, "大切なメモ");
});

test("保存中のアカウント変更や編集を保護し、端末の保存失敗を表示できる", async () => {
  for (const kind of ["account", "edit", "success"]) {
    const h = saveHarness();
    const result = h.save(h.state.entries[0], "https://verified.example/favicon.ico", h.scope);
    if (kind === "account") { h.state.session = null; h.state.entries = []; }
    if (kind === "edit") h.state.entries = [{ ...h.state.entries[0], memo: "新しいメモ", logoUrl: "manual" }];
    h.settle({ data: [{ logo_url: "https://verified.example/favicon.ico", updated_at: "new" }] });
    await result;
    if (kind === "account") assert.equal(h.state.entries.length, 0);
    else if (kind === "edit") assert.equal(h.state.entries[0].logoUrl, "manual");
    else { assert.equal(h.state.entries[0].updatedAt, "new"); assert.equal(h.state.entries[0].memo, "大切なメモ"); }
  }
  const h = saveHarness("local");
  h.context.saveLocalEntries = () => false;
  await assert.rejects(h.save(h.state.entries[0], "https://verified.example/favicon.ico", h.scope), { stopBatch: true });
  assert.equal(h.state.entries[0].logoUrl, "");
});

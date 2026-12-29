const test = require("node:test");
const assert = require("node:assert/strict");
const quick = require("../company-quick.js");

function storage() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    data
  };
}

test("最近触った企業はIDだけを最大8件、重複なしでアカウント別に保存", () => {
  const store = storage();
  for (let i = 0; i < 10; i++) assert.equal(quick.record(store, "cloud:a", "id" + i), true);
  assert.equal(quick.record(store, "cloud:a", "id4"), true);
  assert.equal(quick.record(store, "cloud:a", "id4"), false);
  assert.deepEqual(quick.read(store, "cloud:a").recent, ["id4", "id9", "id8", "id7", "id6", "id5", "id3", "id2"]);
  assert.deepEqual(quick.read(store, "cloud:b").recent, []);
  assert.equal(quick.record(store, "", "id"), false);
  assert.equal(quick.record(store, "cloud:a", "https://example.com"), false);
  assert.equal(quick.clearRecent(store, "cloud:a"), true);
  assert.deepEqual(quick.read(store, "cloud:a").recent, []);
});

test("お気に入りは検索語を明示的に含めたときだけ保存し、履歴や他アカウントに影響しない", () => {
  const store = storage();
  quick.record(store, "local", "a");
  const source = { filter: "本選考", statusFilter: "active", deadlineFilter: "within7",
    priorityFilter: "高", searchQuery: "非公開の検索語", searchNamesOnly: true };
  assert.equal(quick.saveFavorite(store, "local", "本選考", source, false), true);
  assert.doesNotMatch(store.getItem(quick.storageKey("local")), /非公開の検索語/);
  assert.deepEqual(quick.read(store, "local").favorites[0].filters, {
    filter: "本選考", statusFilter: "active", deadlineFilter: "within7", priorityFilter: "高",
    searchQuery: "", searchNamesOnly: false
  });
  assert.equal(quick.saveFavorite(store, "local", "本選考", source, true), false);
  assert.equal(quick.saveFavorite(store, "local", "本選考", source, true, true), true);
  assert.equal(quick.read(store, "local").favorites[0].filters.searchQuery, source.searchQuery);
  assert.equal(quick.read(store, "local").favorites[0].filters.searchNamesOnly, true);
  assert.deepEqual(quick.read(store, "cloud:a").favorites, []);
  assert.equal(quick.removeFavorite(store, "local", "本選考"), true);
  assert.deepEqual(quick.read(store, "local"), { recent: ["a"], favorites: [] });
});

test("ゴミ箱や不正な値をお気に入りから適用できず、壊れた保存値を安全に扱う", () => {
  const store = storage();
  store.setItem(quick.storageKey("local"), JSON.stringify({
    recent: ["a", "a", "<script>"], favorites: [{ name: "検証", filters: {
      filter: "trash", statusFilter: "invalid", deadlineFilter: "bad", priorityFilter: "bad"
    } }]
  }));
  const value = quick.read(store, "local");
  assert.deepEqual(value.recent, ["a"]);
  assert.deepEqual(value.favorites[0].filters, { filter: "all", statusFilter: "all",
    deadlineFilter: "all", priorityFilter: "all", searchQuery: "", searchNamesOnly: false });
  store.setItem(quick.storageKey("local"), "{");
  assert.deepEqual(quick.read(store, "local"), { recent: [], favorites: [] });
  for (let i = 0; i < 8; i++) assert.equal(quick.saveFavorite(store, "local", "条件" + i, {}, false), true);
  assert.equal(quick.saveFavorite(store, "local", "9件目", {}, false), false);
  assert.equal(quick.record({ getItem() { throw Error(); }, setItem() { throw Error(); } }, "local", "a"), false);
});

test("同期用の正規化は許可された履歴と条件だけを残す", () => {
  const store = storage();
  const raw = { recent: ["a", "a", "<bad>", ...Array.from({ length: 12 }, (_, i) => "id" + i)],
    favorites: [{ name: "  条件  ", filters: { filter: "本選考", searchQuery: "検索", password: "secret" }, secret: 1 }],
    accessToken: "secret" };
  const value = quick.normalize(raw);
  assert.equal(value.recent.length, 8);
  assert.equal(value.favorites[0].name, "条件");
  assert.doesNotMatch(JSON.stringify(value), /secret|<bad>|password|accessToken/);
  assert.equal(quick.write(store, "cloud:a", raw), true);
  assert.deepEqual(quick.read(store, "cloud:a"), value);
  assert.deepEqual(quick.normalize(null), { recent: [], favorites: [] });
});

test("同期状態と競合を表示し、変更前後を通知する", () => {
  const vm = require("node:vm");
  const fs = require("node:fs");
  const confirms = [];
  const browser = { confirm: message => (confirms.push(message), true), addEventListener() {} };
  vm.runInNewContext(fs.readFileSync(require.resolve("../company-quick.js"), "utf8"), { window: browser });
  const api = browser.SHUKATSU_QUICK;
  class Element {
    constructor() { this.children = []; this.dataset = {}; this.events = {}; this.value = ""; }
    setAttribute() {}
    addEventListener(type, fn) { this.events[type] = fn; }
    emit(type) { this.events[type]?.({ preventDefault() {} }); }
    append(...items) { this.children.push(...items); }
    prepend(item) { this.children.unshift(item); }
    replaceChildren(...items) { this.children = items; }
    querySelectorAll() { return []; }
  }
  const elements = Object.fromEntries(["recent", "recent-note", "clear-recent", "favorite", "apply", "delete",
    "form", "name", "include-search"].map(key => [key, new Element()]));
  const body = new Element(), root = new Element();
  root.open = true;
  root.ownerDocument = { createElement: () => new Element() };
  root.querySelector = selector => selector === ".company-quick-body" ? body : elements[selector.slice(12, -1)];
  const store = storage(), changes = [], resolutions = [];
  let status = "synced";
  const ctx = { owner: "cloud:a", learning: true, entries: [], archived: new Set(), filters: { filter: "本選考" } };
  const syncStore = {
    status: () => status,
    quickChanged: (before, after) => changes.push([before, after]),
    quickConflict: () => ({ recent: [], favorites: [{ name: "別端末", filters: {} }] }),
    resolveQuick: choice => resolutions.push(choice)
  };
  const mounted = api.mount({ root, storage: store, context: () => ctx, syncStore, notify() {}, apply() {}, open() {} });
  mounted.sync();
  root.open = true;
  mounted.sync();
  const note = body.children[0];
  assert.equal(note.dataset.status, "synced");
  elements.name.value = "条件";
  elements.form.emit("submit");
  assert.equal(changes.length, 1);
  assert.equal(changes[0][0].favorites.length, 0);
  assert.equal(changes[0][1].favorites[0].name, "条件");
  status = "offline";
  mounted.refresh();
  assert.equal(note.dataset.status, "offline");
  status = "conflict";
  mounted.refresh();
  assert.equal(note.dataset.status, "conflict");
  assert.match(note.children[0].textContent, /別端末/);
  elements.name.value = "変更";
  elements.form.emit("submit");
  assert.equal(changes.length, 1);
  note.children.find(item => item?.type === "button").emit("click");
  assert.deepEqual(resolutions, ["local"]);
  assert.equal(confirms.length, 1);
});

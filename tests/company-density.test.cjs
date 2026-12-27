const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(require.resolve("../app.js"), "utf8");
const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
const css = fs.readFileSync(require.resolve("../styles.css"), "utf8");

function functionSource(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  const tail = source.slice(start);
  const next = tail.slice(1).search(/\nfunction /);
  return next < 0 ? tail : tail.slice(0, next + 1);
}

test("超コンパクトを選択して保存し、ゴミ箱では密度を適用しない", () => {
  const classes = new Set();
  const button = mode => ({
    dataset: { viewMode: mode },
    classList: { toggle(name, value) { this[name] = value; } },
    setAttribute(name, value) { this[name] = value; }
  });
  const buttons = ["normal", "medium", "compact", "ultra-compact", "icon"].map(button);
  const storage = new Map();
  const context = {
    state: { companyViewMode: "normal", filter: "all", entries: [], loading: true },
    els: {
      viewModeButtons: buttons,
      companyList: {
        classList: { toggle(name, value) { if (value) classes.add(name); else classes.delete(name); } }
      },
      emptyTrashButton: {}
    },
    trashFilterValue: "trash",
    arrangeCompanies: { end() {}, start: {} },
    companyOrderOwner: () => "local",
    renderBulkIcons() {}, renderSummerMigration() {},
    trashedEntries: () => [], normalizeSearchText: () => "",
    companyResultIds: () => null, matchesStatusFilter: () => true,
    matchesDeadlineFilter: () => true, matchesPriorityFilter: () => true,
    matchesSearchQuery: () => true, matchesListFilter: () => true,
    sortCompanyEntries: () => 0, sortTrashedEntries: () => 0,
    window: { SHUKATSU_GROUPS: { group: () => [] } },
    updateCompanyFilterButtons() {}, renderFilterSummary() {},
    emptyState: () => "", localStorage: { setItem: (key, value) => storage.set(key, value) },
    companyViewModeStorageKey: "view",
    companyViewModes: JSON.parse(source.match(/const companyViewModes = (\[[^;]+\])/)[1])
  };
  context.state.companyOrderOwner = "local";
  vm.createContext(context);
  for (const name of ["renderCompanyList", "setCompanyViewMode", "updateCompanyViewButtons", "updateCompanyViewClasses"]) {
    vm.runInContext(functionSource(name), context);
  }
  context.setCompanyViewMode("ultra-compact");
  assert.equal(storage.get("view"), "ultra-compact");
  assert.equal(buttons[3]["aria-pressed"], "true");
  assert.equal(buttons[2]["aria-pressed"], "false");
  assert.ok(classes.has("ultra-compact-view"));
  assert.ok(!classes.has("compact-view"));
  context.state.filter = "trash";
  context.renderCompanyList();
  assert.ok(!classes.has("ultra-compact-view"));
  assert.ok(classes.has("trash-view"));
  context.state.filter = "all";
  context.renderCompanyList();
  assert.ok(classes.has("ultra-compact-view"));
  context.setCompanyViewMode("compact");
  assert.ok(classes.has("compact-view"));
  assert.ok(!classes.has("ultra-compact-view"));
  context.setCompanyViewMode("icon");
  assert.equal(storage.get("view"), "icon");
  assert.equal(buttons[4]["aria-pressed"], "true");
  assert.equal(buttons[3]["aria-pressed"], "false");
  assert.ok(classes.has("icon-view"));
  assert.ok(!classes.has("compact-view"));
  context.state.filter = "trash";
  context.renderCompanyList();
  assert.ok(!classes.has("icon-view"));
  assert.ok(classes.has("trash-view"));
  context.state.filter = "all";
  context.renderCompanyList();
  assert.ok(classes.has("icon-view"));
  assert.equal(storage.get("view"), "icon", "trash does not overwrite the saved view");
  context.setCompanyViewMode("ultra-compact");
  assert.ok(classes.has("ultra-compact-view"));
  assert.ok(!classes.has("icon-view"));
});

test("表示切り替えと専用の密度スタイルが存在する", () => {
  assert.match(html, /data-view-mode="ultra-compact"[^>]*>[\s\S]*?超コンパクト<\/button>/);
  assert.match(css, /\.company-list\.ultra-compact-view\s*\{[^}]*grid-template-columns/);
  assert.match(css, /\.ultra-compact-view \.company-status-control/);
});

test("アイコン表示を選べるボタンと保存値を用意する", () => {
  const iconButtons = [...html.matchAll(/<button\b[^>]*\bdata-view-mode="icon"[^>]*>[\s\S]*?<\/button>/g)];
  assert.equal(iconButtons.length, 1);
  assert.match(iconButtons[0][0], /ウルトラコンパクト/);
  assert.ok(JSON.parse(source.match(/const companyViewModes = (\[[^;]+\])/)[1]).includes("icon"));
  assert.match(source, /companyViewModes\.includes\(localStorage\.getItem\(companyViewModeStorageKey\)\)/);
  assert.match(html, /data-view-mode="ultra-compact"/);
});

test("保存されたアイコン表示を起動時に復元し、未知の値は通常表示に戻す", () => {
  const modes = JSON.parse(source.match(/const companyViewModes = (\[[^;]+\])/)[1]);
  const expression = source.match(/companyViewMode:\s*(companyViewModes\.includes\(localStorage\.getItem\(companyViewModeStorageKey\)\)\s*\?\s*localStorage\.getItem\(companyViewModeStorageKey\)\s*:\s*"[^"]*")/)[1];
  for (const [stored, expected] of [["icon", "icon"], ["ultra-compact", "ultra-compact"], ["compact", "compact"], ["unknown", "normal"], [null, "normal"]]) {
    const mode = vm.runInNewContext(expression, {
      companyViewModes: modes, companyViewModeStorageKey: "view", localStorage: { getItem: () => stored }
    });
    assert.equal(mode, expected);
  }
});

test("アイコン表示は企業ごとの詳細ボタンだけを生成し、選考の描画処理を省く", () => {
  const entries = [
    { id: "a", companyName: "A", group: "A" },
    { id: "a2", companyName: "A", group: "A", logoUrl: "/logo.png" },
    { id: "b", companyName: "B", group: "B" }
  ];
  const calls = [];
  const group = items => [...new Set(items.map(item => item.group))].map(key => ({
    key, entries: items.filter(item => item.group === key)
  }));
  const trackCall = name => (...args) => { calls.push(name); return name === "result" ? null : []; };
  const context = {
    state: { entries, companyViewMode: "icon", companySort: "name" },
    els: { companyList: {} },
    window: { SHUKATSU_GROUPS: {
      group, branches: trackCall("branches"), availableTracks: trackCall("available"),
      restorableBranches: trackCall("restorable"), resultSummary: trackCall("result")
    } },
    isCompanyPinned: entry => entry.id === "b",
    escapeAttribute: value => value, escapeHtml: value => value,
    companyIconMarkup: entry => `<img data-logo-for="${entry.id}">`,
    companyStatusPicker: trackCall("status"), companyMypageLinks: trackCall("links"),
    companyResultBadge: () => ""
  };
  vm.createContext(context);
  vm.runInContext(functionSource("renderCompanyGroups"), context);
  context.renderCompanyGroups(entries);
  const html = context.els.companyList.innerHTML;
  assert.deepEqual(calls, []);
  assert.equal(html.split("<article ").length - 1, 2);
  assert.match(html, /data-detail-id="a"[^>]*aria-label="Aの詳細"/);
  assert.match(html, /data-logo-for="a2"/, "uses the available group logo");
  assert.match(html, /company-group-card is-pinned/);
  assert.doesNotMatch(html, /company-branch|company-card-actions|data-add-company-track/);
  context.state.companyViewMode = "ultra-compact";
  // Normal rendering still uses the existing branch and action path.
  context.companyResultBadge = () => "";
  context.renderCompanyGroups(entries);
  assert.ok(calls.includes("branches") && calls.includes("available") && calls.includes("links"));
  assert.match(context.els.companyList.innerHTML, /data-add-company-track/);
});

test("アイコン表示との切り替え時だけ一覧を再生成する", () => {
  const events = [];
  const modes = JSON.parse(source.match(/const companyViewModes = (\[[^;]+\])/)[1]);
  const context = {
    state: { companyViewMode: "normal", filter: "all" },
    companyViewModes: modes, companyViewModeStorageKey: "view", trashFilterValue: "trash",
    localStorage: { setItem: (_, value) => events.push(["save", value]) },
    arrangeCompanies: { end: () => events.push(["end"]) },
    updateCompanyViewButtons: () => events.push(["buttons"]),
    updateCompanyViewClasses: trash => events.push(["classes", trash]),
    renderCompanyList: () => events.push(["render"])
  };
  vm.createContext(context);
  vm.runInContext(functionSource("setCompanyViewMode"), context);
  context.setCompanyViewMode("compact");
  assert.deepEqual(events.map(event => event[0]), ["end", "save", "buttons", "classes"]);
  events.length = 0;
  context.setCompanyViewMode("icon");
  context.setCompanyViewMode("icon");
  context.setCompanyViewMode("ultra-compact");
  assert.deepEqual(events.map(event => event[0]), ["end", "save", "buttons", "render", "end", "save", "buttons", "render"]);
  assert.equal(context.state.companyViewMode, "ultra-compact");
});

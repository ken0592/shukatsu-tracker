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
  const buttons = ["normal", "medium", "compact", "ultra-compact"].map(button);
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
  for (const name of ["renderCompanyList", "setCompanyViewMode", "updateCompanyViewButtons"]) {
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
});

test("表示切り替えと専用の密度スタイルが存在する", () => {
  assert.match(html, /data-view-mode="ultra-compact"[^>]*>[\s\S]*?超コンパクト<\/button>/);
  assert.match(css, /\.company-list\.ultra-compact-view\s*\{[^}]*grid-template-columns/);
  assert.match(css, /\.ultra-compact-view \.company-status-control/);
});

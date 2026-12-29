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
  let tooltipHides = 0;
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
    hideCompanyIconTooltip() { tooltipHides++; },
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
  context.renderCompanyList();
  assert.equal(tooltipHides, 1, "一覧の再描画前に古いツールチップを閉じる");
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

test("一覧の再描画は表示内容が変わったカードだけを作り直し、ピン同期中も画像を保持する", () => {
  const state = {};
  const context = { state };
  vm.runInNewContext(functionSource("stableCompanyCards") + "\n" + functionSource("updateCompanyCards"), context);
  let created = 0, moves = 0;
  function parse(html, parentNode) {
    return Array.from(html.matchAll(/<article id="(\w+)">.*?<\/article>/g), ([, id]) => {
      created++;
      return {
        dataset: { companyId: id }, parentNode, pin: { disabled: false },
        querySelector(selector) {
          if (selector === "[data-select-company]") return null;
          assert.equal(selector, "[data-pin-company]");
          return this.pin;
        },
        remove() { list.children.splice(list.children.indexOf(this), 1); this.parentNode = null; }
      };
    });
  }
  const list = {
    children: [],
    set innerHTML(value) { this.children = parse(value, this); },
    ownerDocument: {
      createElement(tag) {
        assert.equal(tag, "template");
        return { content: {}, set innerHTML(value) { this.content.children = parse(value, this.content); } };
      }
    },
    insertBefore(card, before) {
      if (card.parentNode === this) { moves++; card.remove(); }
      card.parentNode = this;
      this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, card);
    }
  };
  const cache = {};
  const draw = (ids, pending = false) => context.updateCompanyCards(list, ids.map(([id, status]) => ({
    id, html: `<article id="${id}">${status || ""}</article>`, pinPending: pending, cached: (cache[id] ??= {})
  })));
  draw(["a", "b", "c"], true);
  const [a, b, c] = list.children;
  assert.ok(a.pin.disabled);
  draw(["b", "c", "a"]);
  assert.equal(moves, 1, "先頭を末尾に送るときにほかのカードを動かさない");
  assert.deepEqual(list.children, [b, c, a]);
  draw(["c", "b", "a"]);
  assert.equal(created, 3);
  assert.equal(c.pin.disabled, false);
  assert.deepEqual(list.children, [c, b, a]);
  draw(["c", "b採", "a"]);
  assert.equal(created, 4);
  assert.notEqual(list.children[1], b);
  assert.equal(list.children[0], c);
  assert.equal(list.children[2], a);
  draw(["a"]);
  assert.equal(list.children.length, 1);
  assert.equal(list.children[0], a);
  draw(["c", "a", "d"]);
  assert.equal(created, 5);
  assert.equal(list.children[0], c, "絞り込み解除で以前の画像とカードを再利用する");
  assert.deepEqual(list.children.map(card => card.dataset.companyId), ["c", "a", "d"]);
  assert.equal(list.children[1], a);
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
    updateCompanyCards(list, rows) { list.innerHTML = rows.map(row => row.html).join(""); },
    window: { SHUKATSU_GROUPS: {
      group, branches: trackCall("branches"), availableTracks: trackCall("available"),
      restorableBranches: trackCall("restorable"), resultSummary: trackCall("result")
    } },
    isCompanyPinned: entry => entry.id === "b",
    escapeAttribute: value => value, escapeHtml: value => value,
    companyIconMarkup: entry => `<img data-logo-for="${entry.id}">`,
    companyIconTooltipMarkup: trackCall("tooltip"),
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
  assert.doesNotMatch(html.match(/<button\b[^>]*data-detail-id="a"[^>]*>/)[0], /\btitle\s*=/,
    "独自ツールチップとブラウザーの title が重複しない");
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

test("アイコンのツールチップは同企業の現行選考を順番に表示し、機密情報を含めない", () => {
  const companyName = 'A<&"社';
  const main = { id: "main", companyName, trackType: "本選考", status: "採用", memo: "秘密メモ", mypageId: "秘密ID" };
  const entries = [
    main,
    { id: "winter", companyName, trackType: "冬インターン", status: "一次面接", esContent: "秘密ES" },
    { id: "other", companyName: "他社の名前", trackType: "説明会", status: "気になる" },
    { id: "deleted", companyName, trackType: "早期選考", status: "不採用", deletedAt: "2026-01-01" },
    { id: "summer", companyName, trackType: "夏インターン", status: "Webテスト" }
  ];
  const context = {
    state: { entries },
    window: { SHUKATSU_GROUPS: require("../company-groups.js") },
    simpleStatuses: ["気になる", "応募済み", "選考中", "採用", "不採用", "辞退"],
    trackTypeClassNames: { 夏インターン: "intern", 冬インターン: "intern", 本選考: "main" }
  };
  vm.createContext(context);
  for (const name of ["escapeHtml", "escapeAttribute", "trackTag", "simpleStatus", "statusTag",
    "statusLabelMarkup", "statusLabelParts", "companyIconTooltipMarkup"]) {
    vm.runInContext(functionSource(name), context);
  }
  const markup = context.companyIconTooltipMarkup(main);
  assert.match(markup, /A&lt;&amp;&quot;社/);
  assert.doesNotMatch(markup, /A<&"社|他社の名前|早期選考|秘密メモ|秘密ID|秘密ES/);
  for (const label of ["夏インターン", "冬インターン", "本選考", "Webテスト", "一次面接", "採用（内定）"]) {
    assert.ok(markup.includes(label), `表示に必要な内容: ${label}`);
  }
  assert.ok(markup.indexOf("夏インターン") < markup.indexOf("冬インターン"));
  assert.ok(markup.indexOf("冬インターン") < markup.indexOf("本選考"));
});

test("アイコンのプレビューは移動先だけを表示し、タッチ操作や配置変更中は開かない", () => {
  const events = () => ({
    addEventListener(type, handler) { this[type] = handler; }
  });
  const list = { ...events(), classList: { contains: name => name === "icon-view" }, contains: () => true };
  const tooltip = { id: "companyIconTooltip", hidden: true };
  const makeIcon = id => ({
    dataset: { detailId: id }, closest() { return this; }, matches: () => true,
    contains(node) { return node === this || node === this.image; }, image: {},
    setAttribute(name, value) { this[name] = value; }, removeAttribute(name) { delete this[name]; }
  });
  const a = makeIcon("a"), b = makeIcon("b");
  const calls = [], timers = new Set();
  const context = {
    state: { entries: [{ id: "a" }, { id: "b" }] },
    window: { ...events(), setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout(fn) { timers.delete(fn); } },
    document: events(), arrangeCompanies: { busy: false },
    companyIconTooltipMarkup(entry) { calls.push(entry.id); return entry.id; },
    positionCompanyIconTooltip() {}
  };
  vm.createContext(context);
  vm.runInContext(functionSource("bindCompanyIconTooltip"), context);
  context.bindCompanyIconTooltip(list, tooltip);
  list.pointerover({ target: a, pointerType: "touch" });
  assert.equal(timers.size, 0);
  list.pointerover({ target: a });
  list.pointerout({ target: a, relatedTarget: b });
  assert.equal(timers.size, 0);
  list.pointerover({ target: b });
  list.pointerout({ target: b, relatedTarget: b.image });
  assert.deepEqual(calls, []);
  for (const fn of timers) fn();
  assert.deepEqual(calls, ["b"]);
  assert.equal(tooltip.hidden, false);
  assert.equal(b["aria-describedby"], tooltip.id);
  context.document.pointerdown();
  assert.equal(tooltip.hidden, true);
  assert.equal(b["aria-describedby"], undefined);
  context.arrangeCompanies.busy = true;
  list.pointerover({ target: a });
  assert.equal(timers.size, 0);
  context.arrangeCompanies.busy = false;
  list.focusin({ target: a, type: "focusin" });
  assert.deepEqual(calls, ["b", "a"]);
  assert.equal(tooltip.hidden, false);
  context.document.keydown({ key: "Escape" });
  assert.equal(tooltip.hidden, true);
  assert.equal(a["aria-describedby"], undefined);
});

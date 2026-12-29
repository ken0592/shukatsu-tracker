"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(require.resolve("../app.js"), "utf8");

function fixedDateClass(today) {
  const NativeDate = Date;
  return class FixedDate extends NativeDate {
    constructor(...args) {
      super(...(args.length ? args : [`${today}T12:00:00`]));
    }
    static now() { return new NativeDate(`${today}T12:00:00`).getTime(); }
  };
}

function extractFunction(name) {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `missing ${name}`);
  const tail = source.slice(start);
  const next = tail.slice(1).search(/\n(?:async )?function /u);
  return next < 0 ? tail : tail.slice(0, next + 1);
}

function harness(today = "2026-12-13") {
  const context = {
    Date: fixedDateClass(today),
    Intl,
    state: { todayKey: today, searchQuery: "", companySort: "deadline", agendaExpanded: false, actionScope: "today" },
    companyNameCollator: new Intl.Collator("ja"),
    isTrashed: entry => Boolean(entry.deletedAt),
    isActive: entry => !entry.deletedAt && !["採用", "不採用"].includes(entry.status),
    isFinished: entry => ["採用", "不採用"].includes(entry.status),
    simpleStatus: status => status,
    escapeHtml: value => String(value),
    escapeAttribute: value => String(value),
    formatDate: value => value,
    els: {
      agendaDate: { textContent: "" },
      agendaButtons: ["today", "week", "overdue"].map(key => ({
        dataset: { agenda: key },
        querySelector: () => ({ textContent: "" }),
        setAttribute() {},
        classList: { toggle() {} }
      })),
      agendaList: { innerHTML: "" },
      agendaMore: { hidden: false, setAttribute() {}, textContent: "" }
    }
  };
  vm.createContext(context);
  for (const name of [
    "normalizeSearchText", "countCharacters", "startOfDay", "toDateInputValue", "daysUntil",
    "priorityScore", "compareCompanyNames", "entryEvents", "scheduleItems", "agendaGroups", "companyNameSearchKey", "companySearchWords", "matchesSearchQuery", "clearCompanyFilter",
    "deadlineDates", "compareDeadlineDates", "matchesDeadlineFilter", "sortCompanyEntries",
    "scheduleItemMarkup", "renderAgenda", "refreshLocalDate", "handleCalendarKeydown",
    "hasStructuredEs", "entryEsText", "matchesStatusFilter"
  ]) {
    vm.runInContext(extractFunction(name), context, { filename: `app.js:${name}` });
  }
  return context;
}

const entry = (overrides = {}) => ({
  id: "main", companyName: "A社", trackType: "本選考", status: "選考中", priority: "中",
  deadline: "", eventDate: "", eventType: "", deletedAt: "", esItems: [], esContent: "", ...overrides
});

test("当日と7日目の境界を含み、8日目と過去の予定を週表示から除く", () => {
  const h = harness();
  const rows = [
    { entry: entry({ id: "today" }), date: "2026-12-13", kind: "event", label: "面接" },
    { entry: entry({ id: "last-day" }), date: "2026-12-20", kind: "deadline", label: "締切" },
    { entry: entry({ id: "outside" }), date: "2026-12-21", kind: "event", label: "説明会" },
    { entry: entry({ id: "past" }), date: "2026-12-12", kind: "deadline", label: "締切" }
  ];
  const groups = h.agendaGroups(rows, h.state.todayKey);
  assert.deepEqual(Array.from(groups.today, item => item.entry.id), ["today"]);
  assert.deepEqual(Array.from(groups.week, item => item.entry.id), ["today", "last-day"]);
  assert.deepEqual(Array.from(groups.overdue, item => item.entry.id), ["past"]);
});

test("同じ選考の締切と面接を同日に両方残し、ES締切の重複だけを1件にまとめる", () => {
  const h = harness();
  const sameDay = "2026-12-13";
  const rows = h.scheduleItems([
    entry({ id: "interview", deadline: sameDay, eventDate: sameDay, eventType: "面接" }),
    entry({ id: "es", deadline: sameDay, eventDate: sameDay, eventType: "ES締切" })
  ]);
  assert.equal(rows.length, 3);
  assert.deepEqual(Array.from(rows, item => [item.entry.id, item.kind, item.label]), [
    ["es", "deadline", "ES締切"],
    ["interview", "deadline", "締切"],
    ["interview", "event", "面接"]
  ]);
});

test("終了済みはカレンダー対象に残し、ゴミ箱の予定は除外し、一覧は終了済みを除く", () => {
  const h = harness();
  const rows = h.scheduleItems([
    entry({ id: "finished", status: "採用", deadline: "2026-12-13" }),
    entry({ id: "rejected", status: "不採用", eventDate: "2026-12-13", eventType: "面接" }),
    entry({ id: "trashed", deletedAt: "2026-12-12", deadline: "2026-12-13" })
  ]);
  assert.deepEqual(Array.from(rows, item => item.entry.id), ["finished", "rejected"]);
  const groups = h.agendaGroups(rows, h.state.todayKey);
  assert.deepEqual(Array.from(groups.today, item => item.entry.id), []);
});

test("同じ企業の本選考と冬インターンは別の選考予定として保持する", () => {
  const h = harness();
  const rows = h.scheduleItems([
    entry({ id: "main", trackType: "本選考", deadline: "2026-12-14" }),
    entry({ id: "winter", trackType: "冬インターン", deadline: "2026-12-14" })
  ]);
  assert.deepEqual(Array.from(rows, item => [item.entry.id, item.entry.trackType]), [
    ["main", "本選考"], ["winter", "冬インターン"]
  ]);
});

test("予定が3件を超える日は件数を保ち、初期表示を3件、展開時に全件出す", () => {
  const h = harness();
  const rows = Array.from({ length: 5 }, (_, index) => entry({ id: `e${index}`, companyName: `会社${index}`, deadline: h.state.todayKey }));
  h.state.entries = rows;
  h.renderAgenda();
  assert.equal((h.els.agendaList.innerHTML.match(/class="schedule-item"/gu) || []).length, 3);
  assert.equal(h.els.agendaMore.hidden, false);
  assert.match(h.els.agendaMore.textContent, /残り2件/u);
  h.state.agendaExpanded = true;
  h.renderAgenda();
  assert.equal((h.els.agendaList.innerHTML.match(/class="schedule-item"/gu) || []).length, 5);
});

test("企業名の検索はかな・半角・空白・中点を吸収し、企業名のみに切り替えるとメモやURLは除外する", () => {
  const h = harness();
  const candidate = entry({ companyName: "ＡＢＣ　ﾃｽﾄ・しすてむ", memo: "面接対策", mypageUrl: "https://example.com" });
  h.state.searchNamesOnly = true;
  for (const query of ["abcてすとシステム", "テスト しすてむ", "てすと・システム", "ＡＢＣ"]) {
    h.state.searchQuery = query;
    assert.equal(h.matchesSearchQuery(candidate), true, query);
  }
  for (const query of ["てすと 面接対策", "example.com"]) {
    h.state.searchQuery = query;
    h.state.searchNamesOnly = true;
    assert.equal(h.matchesSearchQuery(candidate), false, query);
    h.state.searchNamesOnly = false;
    assert.equal(h.matchesSearchQuery(candidate), true, query);
  }
  h.state.searchQuery = "・";
  assert.equal(h.matchesSearchQuery(entry()), false, "区切りだけで全社に一致しない");
});

test("個別解除では対象の入力と状態だけを戻し、検索語・他の条件・選択した企業を保つ", () => {
  const h = harness();
  let renders = 0;
  h.renderCompanyList = () => { renders++; };
  h.els.statusFilterInput = { value: "不採用" };
  Object.assign(h.state, { filter: "本選考", statusFilter: "不採用", deadlineFilter: "today",
    searchQuery: "食品", searchNamesOnly: true, archiveSelection: { keys: new Set(["a社"]) } });
  h.clearCompanyFilter("statusFilter");
  assert.equal(h.state.statusFilter, "all");
  assert.equal(h.els.statusFilterInput.value, "all");
  assert.equal(h.state.filter, "本選考");
  h.clearCompanyFilter("filter");
  assert.equal(h.state.filter, "all");
  assert.equal(h.state.deadlineFilter, "today");
  assert.equal(h.state.searchQuery, "食品");
  assert.equal(h.state.searchNamesOnly, true);
  assert.deepEqual([...h.state.archiveSelection.keys], ["a社"]);
  assert.equal(renders, 2);
});

test("NFKC、大文字小文字、複数語検索で会社名とES本文を探せる", () => {
  const h = harness();
  const candidate = entry({
    companyName: "ＡＢＣ株式会社",
    esItems: [{ question: "志望理由", variants: [{ label: "提出版", answer: "データ分析で社会を支える" }] }]
  });
  h.state.searchQuery = "abc 志望理由 社会";
  let processed = 0;
  const normalize = h.normalizeSearchText;
  h.normalizeSearchText = value => {
    if (value.includes("提出版")) processed++;
    return normalize(value);
  };
  assert.equal(h.matchesSearchQuery(candidate), true);
  h.state.searchQuery = "abc 志望理由 海外";
  assert.equal(h.matchesSearchQuery(candidate), false);
  assert.equal(processed, 1, "入力のたびに同じES本文を処理しない");
  assert.equal(h.matchesSearchQuery({ ...candidate, memo: "海外" }), true);
  assert.equal(processed, 2, "編集後の選考は再度検索対象にする");
});

test("締切順は未来の昇順、過去の降順、締切なしの順に並ぶ", () => {
  const h = harness();
  const rows = [
    entry({ id: "none", companyName: "なし" }),
    entry({ id: "past-old", companyName: "過去古", deadline: "2026-12-09" }),
    entry({ id: "future-late", companyName: "未来後", deadline: "2026-12-18" }),
    entry({ id: "past-new", companyName: "過去新", deadline: "2026-12-12" }),
    entry({ id: "future-soon", companyName: "未来先", deadline: "2026-12-14" })
  ];
  rows.sort(h.sortCompanyEntries);
  assert.deepEqual(rows.map(item => item.id), ["future-soon", "future-late", "past-new", "past-old", "none"]);
});

test("年末の更新は当月なら翌月を開き、ユーザーが見ていた別の月は維持する", () => {
  for (const browsing of [false, true]) {
    const h = harness("2026-12-31");
    const renders = [];
    for (const name of ["renderDailyQuote", "renderAgenda", "renderMascotAgenda", "renderCalendar", "renderCompanyList"]) {
      h[name] = () => renders.push(name);
    }
    Object.assign(h.state, { entries: [], calendarYear: 2026, calendarMonth: browsing ? 9 : 11, selectedDay: "" });
    h.refreshLocalDate(new Date(2026, 11, 31, 23, 59));
    assert.equal(renders.length, 0);
    h.refreshLocalDate(new Date(2027, 0, 1, 0, 1));
    assert.equal(h.state.todayKey, "2027-01-01");
    assert.equal(h.state.calendarYear, browsing ? 2026 : 2027);
    assert.equal(h.state.calendarMonth, browsing ? 9 : 0);
    assert.equal(renders.length, 5);
  }
});

test("ES締切だけを予定として登録しても締切フィルターと並び順に反映する", () => {
  const h = harness("2028-02-28");
  const es = entry({ eventType: "ES締切", eventDate: "2028-02-29" });
  const dual = { ...es, deadline: "2028-02-27" };
  h.state.deadlineFilter = "within7";
  assert.ok(h.matchesDeadlineFilter(es));
  assert.ok(h.matchesDeadlineFilter(dual));
  assert.ok(h.sortCompanyEntries(dual, entry({ deadline: "2028-03-01" })) < 0);
  h.state.deadlineFilter = "overdue";
  assert.equal(h.matchesDeadlineFilter(es), false);
  assert.ok(h.matchesDeadlineFilter(dual));
  h.state.deadlineFilter = "none";
  assert.equal(h.matchesDeadlineFilter(es), false);
  assert.ok(h.matchesDeadlineFilter({ ...es, eventType: "面接" }));
  h.state.deadlineFilter = "today";
  assert.ok(h.matchesDeadlineFilter(entry({ deadline: "2028-02-28" })));
});

test("進行中と選考中を区別し、志望度順では未設定を末尾に置く", () => {
  const h = harness();
  const rows = [
    entry({ status: "応募済み", priority: "未定" }),
    entry({ status: "不採用", priority: "低" }),
    entry({ status: "選考中", priority: "最優先" })
  ];
  h.state.statusFilter = "active";
  assert.equal(rows.filter(h.matchesStatusFilter).length, 2);
  h.state.statusFilter = "選考中";
  assert.deepEqual(rows.filter(h.matchesStatusFilter), [rows[2]]);
  h.state.statusFilter = "finished";
  assert.deepEqual(rows.filter(h.matchesStatusFilter), [rows[1]]);
  h.state.companySort = "priority";
  assert.deepEqual(rows.sort(h.sortCompanyEntries).map(row => row.priority), ["最優先", "低", "未定"]);
});

test("カレンダーの矢印キーで12月末から翌年へ移動する", () => {
  const h = harness("2026-12-31");
  Object.assign(h.state, { calendarYear: 2026, calendarMonth: 11, selectedDay: "2026-12-31" });
  let rendered = 0, focused = 0, prevented = 0;
  const button = { tabIndex: -1, focus() { focused++; } };
  h.els.calendarGrid = { querySelector(selector) {
    if (selector === '[tabindex="0"]') return { tabIndex: 0 };
    assert.equal(selector, '[data-calendar-day="2027-01-01"]');
    return button;
  } };
  h.renderCalendar = () => rendered++;
  h.handleCalendarKeydown({ key: "ArrowRight", target: { dataset: { calendarDay: "2026-12-31" } }, preventDefault() { prevented++; } });
  assert.deepEqual([h.state.calendarYear, h.state.calendarMonth, h.state.selectedDay], [2027, 0, ""]);
  assert.deepEqual([rendered, focused, prevented, button.tabIndex], [1, 1, 1, 0]);
});

test("簡易メモだけのESは字数見出しを本文に混ぜず、複数案はプレビューにする", () => {
  const h = harness();
  h.normalizeEsItems = items => items;
  const item = { question: "", variants: [{ answer: "試し書き", label: "" }] };
  assert.equal(h.entryEsText(entry({ esItems: [item] })), "試し書き");
  assert.ok(h.hasStructuredEs([{ ...item, question: "あなたの長所は？" }]));
  assert.ok(h.hasStructuredEs([{ ...item, variants: [...item.variants, { answer: "別案" }] }]));
});

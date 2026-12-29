"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../app.js"), "utf8");
const plain = value => JSON.parse(JSON.stringify(value));

function harness() {
  const NativeDate = Date;
  class FixedDate extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [2026, 11, 29, 12])); }
    static now() { return new NativeDate(2026, 11, 29, 12).getTime(); }
  }
  let sequence = 0;
  const h = vm.createContext({
    Date: FixedDate, URL, createId: () => "generated-" + ++sequence,
    activeStatuses: ["気になる", "応募済み", "選考中", "一次面接"],
    finishedStatuses: ["採用", "不採用", "辞退"],
    trackTypeHints: { 本選考: "", 夏インターン: "" },
    simpleStatuses: ["気になる", "応募済み", "選考中", "採用", "不採用", "辞退"],
    companyNameCollator: new Intl.Collator("ja"),
    state: { todayKey: "2026-12-29", deadlineFilter: "all", companySort: "deadline",
      archive: { ids: new Set() }, session: { user: { id: "user-1" } }, cloudDeletedAtAvailable: true }
  });
  const fields = source.match(/const entryMergeFields = \[[\s\S]*?\n\];/u);
  assert.ok(fields);
  vm.runInContext(fields[0], h);
  for (const name of [
    "isPlainRecord", "normalizeStoredText", "normalizeStoredDate", "normalizeStoredTimestamp",
    "normalizeEventTime", "normalizeExternalUrl", "normalizeEntry", "createEsItem", "createEsVariant",
    "normalizeEsItems", "normalizeEsItem", "normalizeEsVariants", "esItemsToLegacyText", "esVariantTitle",
    "toDbEntry", "fromDbEntry", "entryEvents", "scheduleItems", "isTrashed", "priorityScore",
    "compareCompanyNames", "deadlineDates", "compareDeadlineDates", "sortCompanyEntries",
    "startOfDay", "daysUntil", "matchesDeadlineFilter", "mergeEntryVersions", "entryFieldValue",
    "copyEntryField", "entryFieldEquals", "cloneEntryFieldValue"
  ]) {
    const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
    assert.ok(start >= 0, name);
    const tail = source.slice(start), end = tail.slice(1).search(/\n(?:async )?function /u);
    assert.ok(end >= 0, name);
    vm.runInContext(tail.slice(0, end + 1), h, { filename: "app.js:" + name });
  }
  return h;
}

const sample = () => ({
  id: "a", companyName: "A社", trackType: "本選考", status: "選考中",
  deadline: "2026-12-30", eventDate: "2026-12-30", eventTime: "10:30", eventType: "面接",
  additionalEvents: [
    { date: "2026-12-30", time: "14:00", type: "Webテスト" },
    { date: "2026-12-31", time: "", type: "ES締切" },
    { date: "2027-01-02", time: "09:00", type: "説明会" }
  ],
  createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-02T00:00:00Z", memo: "残す"
});

test("旧データの時刻なしを保持し、不正な日付と時刻を安全に正規化する", () => {
  const h = harness();
  const old = h.normalizeEntry({ id: "old", eventDate: "2026-12-30", eventType: "面接" });
  assert.equal(old.eventTime, "");
  assert.deepEqual(plain(old.additionalEvents), []);
  assert.equal(h.normalizeEventTime("09:15:00"), "09:15");
  for (const invalid of ["25:00", "9:30", "12:60", "12:30:45", null]) assert.equal(h.normalizeEventTime(invalid), "");
  const normalized = h.normalizeEntry({ ...sample(), additionalEvents: [
    { date: "2026-02-30", time: "10:00", type: "面接" },
    { date: "2026-12-31", time: "99:99", type: "unknown" }
  ] });
  assert.deepEqual(plain(normalized.additionalEvents), [{ date: "2026-12-31", time: "", type: "" }]);
  const promoted = h.normalizeEntry({ additionalEvents: [{ date: "2027-01-01", time: "09:00", type: "面接" }] });
  assert.equal(promoted.eventDate, "2027-01-01");
  assert.equal(promoted.eventTime, "09:00");
  assert.equal(promoted.eventType, "面接");
});

test("複数の予定はクラウドへの保存と読み込みで日付・時刻・種類を保持する", () => {
  const h = harness(), entry = h.normalizeEntry(sample());
  const payload = h.toDbEntry(entry);
  assert.equal(payload.user_id, "user-1");
  assert.equal(payload.event_time, "10:30");
  assert.deepEqual(plain(payload.additional_events), sample().additionalEvents);
  // PostgreSQL time(0) returns seconds even when the UI accepts minutes.
  const restored = h.fromDbEntry({ ...payload, event_time: "10:30:00", updated_at: entry.updatedAt });
  assert.deepEqual(plain(h.entryEvents(restored)), plain(h.entryEvents(entry)));
  const old = h.fromDbEntry({ id: "old", company_name: "旧社", event_date: "2026-12-30", event_type: "面接" });
  assert.equal(old.eventTime, "");
  assert.deepEqual(plain(old.additionalEvents), []);
  assert.equal(h.toDbEntry(old).event_time, null);
});

test("カレンダーは同日複数予定と時刻を順に表示し、同日のES締切を重複させない", () => {
  const h = harness(), entry = h.normalizeEntry(sample());
  const rows = h.scheduleItems([entry, { ...entry, id: "trash", deletedAt: "2026-12-01" }, { ...entry, id: "archived" }]);
  h.state.archive.ids.add("archived");
  const visible = h.scheduleItems([entry, { ...entry, id: "trash", deletedAt: "2026-12-01" }, { ...entry, id: "archived" }]);
  assert.equal(visible.length, 5);
  assert.equal(rows.length, 10);
  assert.deepEqual(plain(visible.map(({ date, time, kind, label }) => [date, time || "", kind, label])), [
    ["2026-12-30", "", "deadline", "締切"],
    ["2026-12-30", "10:30", "event", "面接"],
    ["2026-12-30", "14:00", "event", "Webテスト"],
    ["2026-12-31", "", "deadline", "ES締切"],
    ["2027-01-02", "09:00", "event", "説明会"]
  ]);
  const same = h.normalizeEntry({ ...sample(), eventType: "ES締切" });
  assert.equal(h.scheduleItems([same]).filter(row => row.date === same.deadline && row.kind === "deadline").length, 1);
});

test("追加ES締切を期限フィルターと企業の締切順に含める", () => {
  const h = harness(), entry = h.normalizeEntry({ ...sample(), deadline: "" });
  assert.deepEqual(plain(h.deadlineDates(entry)), ["2026-12-31"]);
  h.state.deadlineFilter = "within7";
  assert.equal(h.matchesDeadlineFilter(entry), true);
  h.state.deadlineFilter = "today";
  assert.equal(h.matchesDeadlineFilter(entry), false);
  const later = h.normalizeEntry({ id: "b", companyName: "B社", deadline: "2027-01-05" });
  const noDate = h.normalizeEntry({ id: "c", companyName: "C社" });
  assert.deepEqual([noDate, later, entry].sort(h.sortCompanyEntries).map(e => e.id), ["a", "b", "c"]);
});

test("同時編集では日付・時刻・種類・追加予定を一組として競合判定する", () => {
  const h = harness(), base = sample();
  const draft = { ...base, eventDate: "2026-12-31" };
  const latest = { ...base, eventTime: "11:00", updatedAt: "2026-12-03T00:00:00Z" };
  const conflict = h.mergeEntryVersions(base, draft, latest);
  assert.deepEqual(plain(conflict.conflicts.map(field => field.key)), ["schedule"]);
  assert.equal(conflict.entry.eventDate, base.eventDate);
  assert.equal(conflict.entry.eventTime, "11:00");
  const extra = { ...base, additionalEvents: [...base.additionalEvents, { date: "2027-01-04", time: "15:00", type: "面談" }] };
  const extraConflict = h.mergeEntryVersions(base, extra, latest);
  assert.deepEqual(plain(extraConflict.conflicts.map(field => field.key)), ["schedule"]);
  const independent = h.mergeEntryVersions(base, draft, { ...base, memo: "別端末のメモ" });
  assert.deepEqual(plain(independent.conflicts), []);
  assert.equal(independent.entry.eventDate, draft.eventDate);
  assert.equal(independent.entry.memo, "別端末のメモ");
  h.copyEntryField(conflict.entry, h.normalizeEntry(draft), conflict.conflicts[0]);
  assert.equal(conflict.entry.eventDate, draft.eventDate);
  assert.equal(conflict.entry.eventTime, draft.eventTime);
  assert.deepEqual(plain(conflict.entry.additionalEvents), base.additionalEvents);
});

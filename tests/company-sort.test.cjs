"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { isExtra, rankGroups } = require("../company-sort.js");

const priorities = ["最優先", "高", "中", "低", "未定"];
const statuses = ["選考中", "応募済み", "気になる", "採用", "不採用", "辞退"];
const collator = new Intl.Collator("ja", { sensitivity: "base", numeric: true });
const options = {
  today: "2026-12-26", weekEnd: "2027-01-02", collator,
  priorityScore: priority => priorities.includes(priority) ? priorities.indexOf(priority) : 4,
  simpleStatus: status => status === "一次面接" ? "選考中" : statuses.includes(status) ? status : "気になる",
  compareCompanyNames: (a, b) => collator.compare(a.companyName, b.companyName) || a.id.localeCompare(b.id)
};
function group(name, ...rows) {
  return { key: name, entries: rows.map((row, i) => ({
    id: name + i, companyName: name, status: "気になる", priority: "未定", ...row
  })) };
}
const order = (groups, mode) => rankGroups(groups, mode, options).map(g => g.key);

test("extra modes are explicit and unknown modes preserve the order", () => {
  for (const mode of ["smart", "frequent", "progress", "event", "industry", "created", "stale"]) assert.equal(isExtra(mode), true);
  for (const mode of ["name", "manual", "deadline", "priority", "updated", "", undefined]) assert.equal(isExtra(mode), false);
  const groups = [group("B", {}), group("A", {})];
  assert.deepEqual(order(groups, "name"), ["B", "A"]);
});

test("frequent leads with usage, including finished companies, and breaks ties in smart order", () => {
  const groups = [
    group("A", { deadline: options.today }), group("B", { status: "選考中" }),
    group("C", { status: "採用" }, { priority: "高" }), group("D", { status: "辞退" }),
    group("E", { status: "不採用" })
  ];
  assert.deepEqual(order(groups, "frequent"), order(groups, "smart"));
  const usage = new Map([["B", 1.1], ["C", 1.1], ["D", 2]]);
  const ranked = rankGroups(groups, "frequent", { ...options, usage });
  assert.deepEqual(ranked.map(g => g.key), ["D", "C", "B", "A", "E"]);
  assert.equal(ranked[1].entries[0].id, "C1");
});

test("smart uses frequency after near dates and priority without promoting completed companies", () => {
  const groups = [
    group("A", { deadline: options.today, status: "選考中" }),
    group("B", { deadline: options.today, priority: "高" }),
    group("C", { deadline: options.today }), group("D", { deadline: "2026-12-27" }),
    group("E", {}), group("F", { status: "採用" }), group("G", { status: "辞退" })
  ];
  const usage = new Map([["C", .5], ["D", 20], ["E", 40], ["G", 60]]);
  assert.deepEqual(rankGroups(groups, "smart", { ...options, usage }).map(g => g.key), ["B", "C", "A", "D", "E", "F", "G"]);
  assert.deepEqual(rankGroups(groups, "progress", { ...options, usage }).map(g => g.key), order(groups, "progress"));
});

test("smart prioritizes upcoming week, then ongoing, then completed and respects group priorities", () => {
  const groups = [
    group("A", { status: "採用", deadline: "2026-12-26" }),
    group("B", { deadline: "2026-12-25", priority: "最優先" }),
    group("C", { deadline: "2027-01-03" }),
    group("D", { eventDate: "2026-12-27", eventType: "面接", priority: "低" }),
    group("E", { deadline: "2026-12-26" }),
    group("F", { deadline: "2026-12-27", priority: "高" }),
    group("G", { deadline: "2026-12-26", deletedAt: "2026-12-25" }, { status: "不採用" }),
    group("H", { status: "採用", priority: "最優先" }, { eventDate: "2027-01-02", eventType: "ES締切" })
  ];
  const original = structuredClone(groups);
  assert.deepEqual(order(groups, "smart"), ["E", "F", "D", "H", "B", "C", "A", "G"]);
  const ranked = rankGroups(groups, "smart", options);
  assert.equal(ranked.find(g => g.key === "H").entries[0].id, "H1");
  assert.deepEqual(groups, original, "input and nested entries remain unchanged");
});

test("smart uses active priority and progress on same date, and ignores past dates", () => {
  const groups = [
    group("A", { deadline: "2026-12-27", status: "応募済み", priority: "高" }),
    group("B", { deadline: "2026-12-27", status: "一次面接", priority: "高" }),
    group("C", { deadline: "2026-12-27", status: "気になる", priority: "最優先" }),
    group("D", { deadline: "2026-12-24", priority: "中" }),
    group("E", { deadline: "2026-12-01", priority: "中" }),
    group("F", { deadline: "2027-01-05", priority: "中" })
  ];
  assert.deepEqual(order(groups, "smart"), ["C", "B", "A", "F", "D", "E"]);
});

test("smart combines active tracks and opens the one due first without using a finished priority", () => {
  const groups = [
    group("A", { deadline: options.today, priority: "中" }, { status: "採用", priority: "最優先" }),
    group("B", { priority: "高" }, { eventDate: options.today, priority: "低", eventType: "面接" }),
    group("C", { priority: "最優先" }, { eventDate: options.today, deletedAt: options.today }),
    group("D", { deadline: options.today, deletedAt: options.today })
  ];
  const result = rankGroups(groups, "smart", options);
  assert.deepEqual(result.map(g => g.key), ["B", "A", "C"]);
  assert.equal(result[0].entries[0].id, "B1");
});

test("progress ranks individual statuses and uses priority and next date as ties", () => {
  const groups = [
    group("A", { status: "辞退" }), group("B", { status: "不採用" }), group("C", { status: "採用" }),
    group("D", { status: "気になる" }), group("E", { status: "応募済み" }),
    group("F", { status: "一次面接", priority: "高", deadline: "2026-12-28" }),
    group("G", { status: "選考中", priority: "高", deadline: "2026-12-27" }),
    group("H", { status: "採用" }, { status: "選考中", priority: "最優先" })
  ];
  assert.deepEqual(order(groups, "progress"), ["H", "G", "F", "E", "D", "C", "B", "A"]);
  assert.equal(rankGroups(groups, "progress", options)[0].entries[0].status, "選考中");
});

test("event ignores ES deadlines, past dates and finished selections", () => {
  const groups = [
    group("A", { eventDate: "2026-12-26", eventType: "ES締切" }),
    group("B", { eventDate: "2026-12-25", eventType: "面接" }),
    group("C", { eventDate: "2026-12-28", eventType: "面接" }),
    group("D", { eventDate: "2026-12-26", eventType: "説明会" }),
    group("E", { status: "採用", eventDate: "2026-12-26", eventType: "面接" }),
    group("F", { eventDate: "2026-12-26", eventType: "面接", deletedAt: "2026-12-25" }, {})
  ];
  assert.deepEqual(order(groups, "event"), ["D", "C", "A", "B", "F", "E"]);
});

test("industry normalizes width and whitespace and puts blanks last", () => {
  const groups = [group("B", { industry: " ＩＴ　サービス " }), group("A", { industry: "it サービス" }),
    group("C", { industry: "   " }), group("D", { industry: "通信" })];
  const result = order(groups, "industry");
  assert.ok(result.indexOf("A") < result.indexOf("B"));
  assert.equal(result.at(-1), "C");
});

test("created uses earliest registration and stale uses latest update for each company", () => {
  const groups = [
    group("A", { createdAt: "2026-01-01", updatedAt: "2026-12-20" }, { createdAt: "2026-12-01", updatedAt: "2026-12-24" }),
    group("B", { createdAt: "2026-06-01", updatedAt: "2026-11-01" }),
    group("C", { createdAt: "invalid", updatedAt: "" }),
    group("D", { createdAt: "2026-12-25", updatedAt: "2026-12-25" })
  ];
  assert.deepEqual(order(groups, "created"), ["D", "B", "A", "C"]);
  assert.deepEqual(order(groups, "stale"), ["B", "A", "D", "C"]);
});

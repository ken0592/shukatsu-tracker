"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const usage = require("../company-usage.js");

const day = 86400000;
function storage() {
  const values = new Map();
  return {
    values,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
}
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

test("copy and visit count independently, with a ten-second cooldown per ID and kind", () => {
  const s = storage(), now = Date.now();
  assert.equal(usage.enabled(s, "local"), true);
  assert.equal(usage.record(s, "local", "a", "copy", now), true);
  assert.equal(usage.record(s, "local", "a", "copy", now + 9999), false);
  assert.equal(usage.record(s, "local", "a", "visit", now + 9999), true);
  assert.equal(usage.record(s, "local", "a", "copy", now + 10000), true);
  assert.equal(usage.record(s, "local", "b", "copy", now + 10000), true);
  const scores = usage.scores(s, "local", now + 10000);
  assert.ok(scores.get("a") > 2.99 && scores.get("a") <= 3);
  assert.equal(scores.get("b"), 1);
});

test("scores decay continuously with a fourteen-day half-life, including between records", () => {
  const s = storage(), now = Date.now();
  usage.record(s, "local", "a", "copy", now);
  close(usage.scores(s, "local", now + 14 * day).get("a"), .5);
  usage.record(s, "local", "a", "visit", now + 14 * day);
  close(usage.scores(s, "local", now + 28 * day).get("a"), .75);
  assert.equal(usage.scores(s, "local", now + 104 * day).size, 0);
});

test("owner settings and scores stay separate; disabling and resetting preserve the setting", () => {
  const s = storage(), now = Date.now();
  assert.notEqual(usage.storageKey("local"), usage.storageKey("cloud:one"));
  usage.record(s, "cloud:one", "a", "copy", now);
  assert.equal(usage.scores(s, "cloud:two", now).size, 0);
  assert.equal(usage.setEnabled(s, "cloud:one", false), true);
  assert.equal(usage.record(s, "cloud:one", "a", "visit", now + 10000), false);
  assert.equal(usage.scores(s, "cloud:one", now).size, 0);
  usage.setEnabled(s, "cloud:one", true);
  assert.equal(usage.scores(s, "cloud:one", now).get("a"), 1);
  usage.setEnabled(s, "cloud:one", false);
  assert.equal(usage.reset(s, "cloud:one"), true);
  assert.equal(usage.enabled(s, "cloud:one"), false);
  usage.setEnabled(s, "cloud:one", true);
  assert.equal(usage.scores(s, "cloud:one", now).size, 0);
});

test("stored data contains only aggregates, expired rows are removed, and the latest 1000 remain", () => {
  const s = storage(), now = Date.now();
  const key = usage.storageKey("local");
  s.setItem(key, JSON.stringify({ enabled: true, entries: [
    ["old", 1, now - 90 * day, null, null],
    ...Array.from({ length: 1000 }, (_, i) => ["id-" + i, 1, now - 2000 + i, null, now - 2000 + i])
  ] }));
  assert.equal(usage.record(s, "local", "new", "copy", now), true);
  const saved = JSON.parse(s.getItem(key));
  assert.deepEqual(Object.keys(saved).sort(), ["enabled", "entries"]);
  assert.equal(saved.entries.length, 1000);
  assert.ok(saved.entries.every(row => row.length === 5));
  const scores = usage.scores(s, "local", now);
  assert.equal(scores.has("old"), false);
  assert.equal(scores.has("id-0"), false);
  assert.equal(scores.has("new"), true);
});

test("invalid input, corrupt storage and storage failures are handled without throwing", () => {
  const s = storage(), now = Date.now();
  assert.equal(usage.storageKey(""), "");
  assert.equal(usage.enabled(s, ""), false);
  assert.equal(usage.record(s, "", "a", "copy", now), false);
  assert.equal(usage.record(s, "local", "https://example.com", "visit", now), false);
  assert.equal(usage.record(s, "local", "a", "other", now), false);
  assert.equal(usage.record(s, "local", "a", "copy", NaN), false);
  assert.equal(usage.setEnabled(s, "local", "false"), false);
  s.setItem(usage.storageKey("local"), "{");
  assert.equal(usage.record(s, "local", "a", "copy", now), true);
  const broken = { getItem() { throw Error("unavailable"); }, setItem() { throw Error("unavailable"); } };
  assert.equal(usage.enabled(broken, "local"), false);
  assert.equal(usage.record(broken, "local", "a", "copy", now), false);
  assert.equal(usage.setEnabled(broken, "local", true), false);
  assert.equal(usage.reset(broken, "local"), false);
  assert.equal(usage.scores(broken, "local", now).size, 0);
});

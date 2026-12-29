"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function page(storage = new Map(), fetch = () => { throw Error("unexpected fetch"); }) {
  const events = new EventTarget();
  const context = {
    Event, AbortController, setTimeout, clearTimeout, fetch,
    document: { querySelectorAll: () => [] },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events)
  };
  context.window = context;
  vm.createContext(context);
  const load = file => vm.runInContext(fs.readFileSync(require.resolve("../" + file), "utf8"), context, { filename: file });
  load("privacy-ai.js");
  load("ai.js");
  load("career-ai.js");
  return context;
}

test("初期値は許可し、ブラウザに保存し、他タブの変更を通知する", () => {
  const storage = new Map();
  const first = page(storage), second = page(storage);
  let notices = 0;
  second.addEventListener("shukatsu-ai-privacy", () => notices++);
  assert.equal(first.SHUKATSU_AI_PRIVACY.enabled(), true);
  assert.equal(first.SHUKATSU_AI_PRIVACY.setEnabled(false), false);
  assert.equal(second.SHUKATSU_AI_PRIVACY.enabled(), false);
  const event = new Event("storage");
  Object.defineProperty(event, "key", { value: "shukatsu-ai-transmission-enabled-v1" });
  second.dispatchEvent(event);
  assert.equal(notices, 1);
  assert.equal(second.SHUKATSU_AI_PRIVACY.setEnabled(true), true);
  assert.equal(first.SHUKATSU_AI_PRIVACY.enabled(), true);
});

test("無効化すると進行中の通信を中止し、すべてのAI送信を拒否する", async () => {
  let calls = 0, signal;
  const app = page(new Map(), (_url, options) => {
    calls++;
    signal = options.signal;
    return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(Error("aborted"))));
  });
  app.CareerAI.configure(() => ({ access_token: "test" }));
  const sending = app.CareerAI.send({ task: "cards", memo: "test" });
  assert.equal(calls, 2); // status lookup and submission
  app.SHUKATSU_AI_PRIVACY.setEnabled(false);
  assert.equal(signal.aborted, true);
  await assert.rejects(sending, /無効/);
  await app.CareerAI.refresh();
  for (const input of [{ task: "cards", memo: "test" }, { task: "image", image: "test" }, { task: "icon-aliases", names: ["test"] }]) {
    await assert.rejects(app.CareerAI.send(input), /無効/);
  }
  await assert.rejects(app.SHUKATSU_AI.generateCards("test"), /無効/);
  assert.equal(calls, 2);
  delete app.CareerAI;
  await assert.rejects(app.SHUKATSU_AI.generateCards("test"), /無効/);
  assert.equal(calls, 2);
});

test("保存できない場合も現在のページで無効化を維持する", () => {
  const app = page();
  app.localStorage.setItem = () => { throw Error("storage unavailable"); };
  assert.equal(app.SHUKATSU_AI_PRIVACY.setEnabled(false), false);
  assert.equal(app.SHUKATSU_AI_PRIVACY.enabled(), false);
});

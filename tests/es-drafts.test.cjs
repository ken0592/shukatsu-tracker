const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(require.resolve("../es-drafts.js"), "utf8");

function harness() {
  class Element {
    constructor(tag) {
      this.tag = tag;
      this.children = [];
      this.listeners = new Map();
      this.ownerDocument = document;
      this.textContent = "";
    }
    append(child) { this.children.push(child); child.parent = this; }
    prepend(child) { this.children.unshift(child); child.parent = this; }
    remove() {
      if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this);
    }
    setAttribute(name, value) { this[name] = value; }
    addEventListener(name, callback) { this.listeners.set(name, callback); }
    removeEventListener(name, callback) {
      if (this.listeners.get(name) === callback) this.listeners.delete(name);
    }
    emit(name, event = {}) { this.listeners.get(name)?.({ type: name, target: this, ...event }); }
    querySelector() { return null; }
    focus() { this.focused = true; }
  }
  const document = { createElement: tag => new Element(tag) };
  const values = new Map(), timers = new Map(), events = new Map();
  let nextTimer = 0, failWrites = false, confirmed = true;
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem(key, value) { if (failWrites) throw Error("storage full"); values.set(key, value); },
    removeItem(key) { if (failWrites) throw Error("storage unavailable"); values.delete(key); }
  };
  const window = {
    localStorage: storage,
    confirm: () => confirmed,
    addEventListener: (name, callback) => events.set(name, callback),
    removeEventListener: (name, callback) => { if (events.get(name) === callback) events.delete(name); }
  };
  vm.runInNewContext(source, {
    window, Date,
    setTimeout(callback) { const id = ++nextTimer; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); }
  });
  const api = window.SHUKATSU_ES_DRAFTS;
  const controller = api.createController();
  function open({ owner = "cloud:a", target = "detail:1", revision = "v1", initial = "元の回答", sync } = {}) {
    const form = new Element("form");
    let data = { answer: initial };
    controller.start({ owner, target, revision, sync, form, capture: () => ({ ...data }),
      restore: value => { data = { ...value }; } });
    return {
      form, get data() { return data; }, set answer(value) { data.answer = value; },
      get panel() { return form.children[0]; },
      get actions() { return form.children[0]?.children[1]?.children; }
    };
  }
  return { api, controller, open, values, timers, events, storage,
    set failWrites(value) { failWrites = value; }, set confirmed(value) { confirmed = value; },
    runTimers() { const tasks = [...timers.values()]; timers.clear(); tasks.forEach(fn => fn()); } };
}

test("アカウントと選考ごとに保存先を分け、未ログイン時には保存しない", () => {
  const h = harness();
  assert.notEqual(h.api.keyFor("cloud:a", "detail:1"), h.api.keyFor("cloud:b", "detail:1"));
  assert.notEqual(h.api.keyFor("cloud:a", "detail:1"), h.api.keyFor("cloud:a", "detail:2"));
  assert.notEqual(h.api.keyFor("a:b", "c"), h.api.keyFor("a", "b:c"));
  const form = h.open({ owner: "" });
  assert.equal(form.panel, undefined);
  h.controller.flush();
  assert.equal(h.values.size, 0);
});

function syncHarness() {
  let callback = null, conflict = null, state = "synced";
  const writes = [], resolutions = [];
  const sync = {
    status: () => state,
    conflict: () => conflict,
    draftChanged(target, record) { writes.push({ target, record }); callback?.(); },
    subscribe(target, fn) { callback = fn; return () => { callback = null; }; },
    resolve(target, choice) { resolutions.push({ target, choice }); conflict = null; callback?.(); }
  };
  return { sync, writes, resolutions, notify() { callback?.(); },
    set conflict(value) { conflict = value; }, set state(value) { state = value; },
    get subscribed() { return Boolean(callback); } };
}

test("同期には下書きだけを渡し、自分の保存通知で復元待ちに戻らない", () => {
  const h = harness(), cloud = syncHarness(), form = h.open({ sync: cloud.sync });
  form.answer = "回答";
  h.controller.flush();
  assert.equal(cloud.writes.length, 1);
  assert.equal(cloud.writes[0].target, "detail:1");
  assert.equal(cloud.writes[0].record.data.answer, "回答");
  assert.equal(form.actions, undefined);
  h.controller.stop({ saved: true });
  assert.equal(cloud.writes[1].record, null);
  assert.equal(cloud.subscribed, false);
});

test("別端末の下書きが届いても編集中の入力を保持し、明示的な復元まで上書きしない", () => {
  const h = harness(), cloud = syncHarness(), form = h.open({ sync: cloud.sync });
  const key = h.api.keyFor("cloud:a", "detail:1");
  form.answer = "編集中";
  form.form.emit("input");
  h.storage.setItem(key, JSON.stringify({ version: 1, revision: "v1", time: 10, data: { answer: "別端末" } }));
  cloud.notify();
  assert.equal(form.data.answer, "編集中");
  h.runTimers();
  h.controller.flush();
  assert.equal(JSON.parse(h.values.get(key)).data.answer, "別端末");
  h.confirmed = false;
  form.actions[0].emit("click");
  assert.equal(form.data.answer, "編集中");
  h.confirmed = true;
  form.actions[0].emit("click");
  assert.equal(form.data.answer, "別端末");
  h.controller.stop();
});

test("同期先での削除を編集中に受けても閉じるときに復活させない", () => {
  const h = harness(), cloud = syncHarness(), form = h.open({ sync: cloud.sync });
  const key = h.api.keyFor("cloud:a", "detail:1");
  form.answer = "回答";
  h.controller.flush();
  h.storage.removeItem(key);
  cloud.notify();
  assert.match(form.panel.children[0].textContent, /削除/);
  h.controller.stop({ saved: true });
  assert.equal(h.values.has(key), false);
  assert.equal(cloud.writes.length, 1);
});

test("競合中は自動保存せず、確認後に選んだ側だけを同期に渡す", () => {
  const h = harness(), cloud = syncHarness(), form = h.open({ sync: cloud.sync });
  form.answer = "ローカル";
  h.controller.flush();
  cloud.conflict = { remote: { version: 1, data: { memo: "同期先のメモ" } } };
  cloud.notify();
  assert.equal(form.actions[3].children[1].textContent, "同期先のメモ");
  form.answer = "編集中";
  h.controller.flush();
  assert.equal(cloud.writes.length, 1);
  h.confirmed = false;
  form.actions[1].emit("click");
  assert.equal(cloud.resolutions.length, 0);
  h.confirmed = true;
  form.actions[1].emit("click");
  assert.equal(cloud.resolutions[0].choice, "remote");
  h.controller.stop();
});

test("入力をまとめて保存し、閉じる時と pagehide には最後の入力を保存する", () => {
  const h = harness(), form = h.open();
  form.answer = "途中";
  form.form.emit("input");
  form.answer = "続き";
  form.form.emit("input");
  assert.equal(h.timers.size, 1);
  h.runTimers();
  const key = h.api.keyFor("cloud:a", "detail:1");
  assert.equal(JSON.parse(h.values.get(key)).data.answer, "続き");
  form.answer = "閉じる直前";
  form.form.emit("input");
  h.events.get("pagehide")();
  assert.equal(JSON.parse(h.values.get(key)).data.answer, "閉じる直前");
  form.answer = "さらに追記";
  h.controller.stop();
  assert.equal(JSON.parse(h.values.get(key)).data.answer, "さらに追記");
  assert.equal(form.form.listeners.size, 0);
  assert.equal(h.events.size, 0);
});

test("復元を選ぶまで以前の下書きを保護し、更新済みの元データを知らせる", () => {
  const h = harness(), first = h.open();
  first.answer = "以前の下書き";
  h.controller.stop();
  const key = h.api.keyFor("cloud:a", "detail:1");
  const reopened = h.open({ revision: "v2", initial: "更新された回答" });
  assert.match(reopened.panel.children[0].textContent, /更新/);
  reopened.answer = "新しく入力";
  reopened.form.emit("input");
  h.runTimers();
  assert.equal(JSON.parse(h.values.get(key)).data.answer, "以前の下書き");
  h.confirmed = false;
  reopened.actions[0].emit("click");
  assert.equal(reopened.data.answer, "新しく入力");
  h.confirmed = true;
  reopened.actions[0].emit("click");
  assert.equal(reopened.data.answer, "以前の下書き");
  h.controller.stop({ saved: true });
  assert.equal(h.values.has(key), false);
});

test("明示的な破棄と保存成功だけで既存下書きを削除する", () => {
  const h = harness(), first = h.open();
  first.answer = "下書き";
  h.controller.stop();
  const key = h.api.keyFor("cloud:a", "detail:1");
  const reopened = h.open();
  h.confirmed = false;
  reopened.actions[1].emit("click");
  assert.equal(h.values.has(key), true);
  h.controller.stop({ saved: true });
  assert.equal(h.values.has(key), true, "復元を選ばなかった下書きを保護する");
  const again = h.open();
  h.confirmed = true;
  again.actions[1].emit("click");
  assert.equal(h.values.has(key), false);
  h.controller.stop();
});

test("保存失敗を表示し、入力が元に戻った場合は自分が作った下書きを消す", () => {
  const h = harness(), form = h.open();
  const key = h.api.keyFor("cloud:a", "detail:1");
  h.failWrites = true;
  form.answer = "変更";
  h.controller.flush();
  assert.match(form.panel.children[0].textContent, /保存できません/);
  assert.equal(form.data.answer, "変更");
  h.failWrites = false;
  h.controller.flush();
  assert.equal(h.values.has(key), true);
  form.answer = "元の回答";
  h.controller.flush();
  assert.equal(h.values.has(key), false);
  form.answer = "変更";
  h.controller.flush();
  assert.equal(JSON.parse(h.values.get(key)).data.answer, "変更");
  h.controller.stop();
});

"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../lab-room.js"), "utf8");

function harness() {
  let now = 100000;
  class TestDate extends Date { static now() { return now; } }
  const label = { textContent: "" };
  const context = { window: { document: { getElementById: () => label } }, Date: TestDate };
  vm.runInNewContext(source, context);
  const header = { hidden: false, setAttribute() {} }, calendar = { hidden: false }, share = { hidden: true };
  const calls = [], pending = [], changes = [];
  const client = { rpc(...args) {
    calls.push(args);
    return new Promise((resolve, reject) => pending.push({ resolve, reject }));
  } };
  const entrance = context.window.SHUKATSU_LAB_ROOM.createEntrance(client, header, calendar, share,
    (access, previous) => changes.push([access, previous]));
  return { entrance, header, calendar, share, label, calls, pending, changes, advance(ms) { now += ms; } };
}

async function access(h, state) {
  const checking = h.entrance.setScope("account-a");
  h.pending.shift().resolve({ data: state });
  await checking;
}

test("未参加と停止中は指定日を選んだときだけ入口を表示", async () => {
  for (const state of ["none", "blocked"]) {
    const h = harness();
    await access(h, state);
    assert.equal(h.header.hidden, true);
    for (const day of ["2003-01-09", "2003-02-10", "2004-01-10", ""]) {
      h.entrance.setDay(day);
      assert.equal(h.calendar.hidden, true);
    }
    h.entrance.setDay("2003-01-10");
    assert.equal(h.calendar.hidden, false);
    assert.equal(h.share.hidden, true);
    h.entrance.setDay("2003-01-11");
    assert.equal(h.calendar.hidden, true);
    assert.deepEqual(h.calls, [["lab_access"]]);
  }
});

test("参加者・管理者・承認待ちは常時表示し、共有は参加者だけに許可", async () => {
  for (const state of ["member", "admin", "pending"]) {
    const h = harness();
    await access(h, state);
    assert.equal(h.header.hidden, false);
    assert.equal(h.share.hidden, state === "pending");
    assert.equal(h.label.textContent, state === "pending" ? "研究室・承認待ち" : "研究室");
    h.entrance.setDay("2003-01-10");
    assert.equal(h.calendar.hidden, true);
  }
});

test("ログアウトとアカウント変更で古い照会結果を無視", async () => {
  const h = harness();
  const old = h.entrance.setScope("account-a");
  const oldRequest = h.pending.shift();
  const next = h.entrance.setScope("account-b");
  const nextRequest = h.pending.shift();
  oldRequest.resolve({ data: "admin" });
  await old;
  assert.equal(h.header.hidden, true);
  nextRequest.resolve({ data: "none" });
  await next;
  h.entrance.setDay("2003-01-10");
  const refreshing = h.entrance.refresh(true);
  const inFlight = h.pending.shift();
  h.entrance.setScope(null);
  inFlight.resolve({ data: "member" });
  await refreshing;
  assert.equal(h.header.hidden, true);
  assert.equal(h.calendar.hidden, true);
  assert.equal(h.share.hidden, true);
});

test("参加失効と照会失敗を通知し、古い応答で権限を戻さない", async () => {
  const h = harness();
  await access(h, "member");
  const refreshing = h.entrance.refresh(true);
  const stale = h.pending.shift();
  h.entrance.setAccess("blocked", true);
  stale.resolve({ data: "member" });
  await refreshing;
  assert.equal(h.entrance.getAccess(), "blocked");
  assert.equal(h.share.hidden, true);
  assert.ok(h.changes.some(([next, previous]) => next === "blocked" && previous === "member"));
  const failure = h.entrance.refresh(true);
  h.pending.shift().reject(Error("offline"));
  await failure;
  assert.equal(h.entrance.getAccess(), null);
  assert.equal(h.header.hidden, true);
});

test("照会は15秒間隔を守り、不正な結果では参加を許可しない", async () => {
  const h = harness();
  const checking = h.entrance.setScope("account-a");
  h.pending.shift().resolve({ data: "admin", error: Error("failed") });
  await checking;
  await h.entrance.setScope("account-a");
  await h.entrance.refresh();
  assert.equal(h.calls.length, 1);
  h.advance(15000);
  const retry = h.entrance.refresh();
  h.pending.shift().resolve({ data: true });
  await retry;
  assert.equal(h.header.hidden, true);
  assert.deepEqual(h.calls, [["lab_access"], ["lab_access"]]);
});

test("部屋は承認待ち・管理者・失効を画面と投稿管理に反映する", async () => {
  class Node {
    constructor() { this.events = {}; this.dataset = {}; this.value = ""; this.hidden = false; this.children = []; }
    addEventListener(name, fn) { (this.events[name] ||= []).push(fn); }
    fire(name) { for (const fn of this.events[name] || []) fn({ preventDefault() {} }); }
    setAttribute() {}
    replaceChildren(...children) { this.children = children; }
    append(...children) { this.children.push(...children); }
    add(node) { this.children.push(node); }
    focus() {}
    reset() {}
    showModal() { this.open = true; }
    close() { this.open = false; this.fire("close"); }
  }
  const keys = "close status retry join code inside bar counts reload bulk compose privacy bulkPanel post preview summary edit submit browse companies seniors query year track stage results clear mine list leave cancel listed".split(" ");
  const ui = Object.fromEntries(keys.map(key => [key, Object.assign(new Node(), { dataset: { lab: key } })]));
  const ids = Object.fromEntries("labRoom openLabRoom calendarLabRoom shareSelectedCompanies labAdminOpen labMyPostsOpen labAccessPanel labAccessMessage labCancelRequest labRefreshAccess".split(" ").map(key => [key, new Node()]));
  const dialog = ids.labRoom;
  const fields = Object.fromEntries(["year", "track", "stage", "company", "note"].map(key => [key, new Node()]));
  ui.post.elements = { namedItem: key => fields[key] };
  dialog.querySelectorAll = selector => selector === "[data-lab]" ? Object.values(ui) : [];
  dialog.querySelector = () => new Node();
  const document = { getElementById: key => ids[key] || null, createElement: () => new Node(),
    createDocumentFragment: () => new Node(), addEventListener() {} };
  let interval, state = "pending", ownOpened = 0, adminScope, postsScope;
  const window = { document, addEventListener() {}, setInterval(fn) { interval = fn; }, confirm: () => true,
    SHUKATSU_LAB_MODEL: { tracks: [], stages: [], groupPosts: () => [] }, SHUKATSU_LAB_BULK_MODEL: {},
    SHUKATSU_LAB_BULK: { mount: () => ({ reset() {} }) },
    SHUKATSU_LAB_ADMIN: { mount: () => ({ setScope: v => { adminScope = v; }, open() {} }) },
    SHUKATSU_LAB_POSTS: { mount: () => ({ setScope: v => { postsScope = v; }, open() { ownOpened++; } }) } };
  const calls = [];
  const client = { async rpc(name) {
    calls.push(name);
    if (name === "lab_access") return { data: state };
    if (name === "lab_room") return { data: state === "admin" ? { member: true, admin: true, posts: [], member_count: 1 } : { member: false, access: state } };
    if (name === "lab_leave") { state = "none"; return { data: true }; }
  } };
  const Option = class { constructor(label, value) { this.label = label; this.value = value; } };
  vm.runInNewContext(source, { window, document, Option });
  const room = window.SHUKATSU_LAB_ROOM.mount({ client });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  room.setScope("user"); await settle();
  ids.openLabRoom.fire("click"); await settle();
  assert.equal(ids.labAccessPanel.hidden, false);
  ids.labMyPostsOpen.fire("click"); assert.equal(ownOpened, 1); assert.equal(postsScope, "user");
  ids.labCancelRequest.fire("click"); await settle();
  assert.ok(calls.includes("lab_leave"));
  state = "admin";
  ids.labRefreshAccess.fire("click"); await settle();
  assert.equal(adminScope, "user");
  assert.equal(ids.labAdminOpen.hidden, false);
  state = "blocked";
  // Advance the throttle by forcing a room refresh through its explicit button.
  ui.reload.fire("click"); await settle();
  assert.equal(adminScope, null);
  assert.equal(ids.labAccessPanel.hidden, false);
  assert.equal(ui.inside.hidden, true);
  assert.equal(typeof interval, "function");
});

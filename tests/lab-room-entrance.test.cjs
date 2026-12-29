"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../lab-room.js"), "utf8");

function harness() {
  let now = 100000;
  class TestDate extends Date { static now() { return now; } }
  const context = { window: {}, Date: TestDate };
  vm.runInNewContext(source, context);
  const header = { hidden: false }, calendar = { hidden: false }, calls = [];
  const pending = [];
  const client = {
    rpc(...args) {
      calls.push(args);
      return new Promise((resolve, reject) => pending.push({ resolve, reject }));
    }
  };
  const share = { hidden: true };
  const entrance = context.window.SHUKATSU_LAB_ROOM.createEntrance(client, header, calendar, share);
  return { entrance, header, calendar, share, calls, pending, advance(ms) { now += ms; } };
}

test("未参加なら2003年1月10日を明示選択した時だけカレンダーの入口を表示", async () => {
  const h = harness();
  const checking = h.entrance.setScope("account-a");
  h.pending.shift().resolve({ data: false });
  await checking;
  assert.equal(h.header.hidden, true);
  assert.equal(h.calendar.hidden, true);
  for (const day of ["2003-01-09", "2003-02-10", "2004-01-10", ""]) {
    h.entrance.setDay(day);
    assert.equal(h.calendar.hidden, true);
  }
  h.entrance.setDay("2003-01-10");
  assert.equal(h.calendar.hidden, false);
  assert.equal(h.header.hidden, false);
  assert.equal(h.share.hidden, true);
  h.entrance.setDay("2003-01-11");
  assert.equal(h.calendar.hidden, true);
  assert.equal(h.header.hidden, true);
  assert.deepEqual(h.calls, [["lab_is_member"]]);
});

test("参加済みなら上の入口を常時表示し、カレンダーの入口を隠す", async () => {
  const h = harness();
  const checking = h.entrance.setScope("account-a");
  h.pending.shift().resolve({ data: true });
  await checking;
  assert.equal(h.header.hidden, false);
  assert.equal(h.share.hidden, false);
  for (const day of ["2003-01-10", "2026-12-29", ""]) {
    h.entrance.setDay(day);
    assert.equal(h.header.hidden, false);
    assert.equal(h.calendar.hidden, true);
  }
});

test("ログアウトと別アカウントへの変更で古い照会結果を無視する", async () => {
  const h = harness();
  const old = h.entrance.setScope("account-a");
  const oldRequest = h.pending.shift();
  const next = h.entrance.setScope("account-b");
  const nextRequest = h.pending.shift();
  oldRequest.resolve({ data: true });
  await old;
  assert.equal(h.header.hidden, true);
  nextRequest.resolve({ data: false });
  await next;
  h.entrance.setDay("2003-01-10");
  assert.equal(h.calendar.hidden, false);
  const refreshing = h.entrance.refresh(true);
  const inFlight = h.pending.shift();
  h.entrance.setScope(null);
  assert.equal(h.calendar.hidden, true);
  assert.equal(h.header.hidden, true);
  inFlight.resolve({ data: true });
  await refreshing;
  assert.equal(h.header.hidden, true);
  assert.equal(h.calendar.hidden, true);
  assert.equal(h.calls.length, 3);
  assert.ok(h.calls.every(args => args.length === 1 && args[0] === "lab_is_member"));
});

test("退出後は入口を隠し、通信失敗や古い参加照会で再表示しない", async () => {
  const h = harness();
  const checking = h.entrance.setScope("account-a");
  h.pending.shift().resolve({ data: true });
  await checking;
  const refreshing = h.entrance.refresh(true);
  const stale = h.pending.shift();
  h.entrance.setMember(false, true);
  assert.equal(h.header.hidden, true);
  assert.equal(h.share.hidden, true);
  assert.equal(h.calendar.hidden, true);
  stale.resolve({ data: true });
  await refreshing;
  assert.equal(h.header.hidden, true);
  const failure = h.entrance.refresh(true);
  h.pending.shift().reject(Error("offline"));
  await failure;
  assert.equal(h.header.hidden, true);
  assert.equal(h.calendar.hidden, true);
  h.entrance.setDay("2003-01-10");
  assert.equal(h.calendar.hidden, false);
});

test("照会は同一アカウントで15秒間隔を守り、RPCエラーでは参加を許可しない", async () => {
  const h = harness();
  const checking = h.entrance.setScope("account-a");
  h.pending.shift().resolve({ data: true, error: Error("failed") });
  await checking;
  await h.entrance.setScope("account-a");
  await h.entrance.refresh();
  assert.equal(h.calls.length, 1);
  assert.equal(h.header.hidden, true);
  h.advance(15000);
  const retry = h.entrance.refresh();
  h.pending.shift().resolve({ data: "true" });
  await retry;
  assert.equal(h.header.hidden, true);
  assert.deepEqual(h.calls, [["lab_is_member"], ["lab_is_member"]]);
});

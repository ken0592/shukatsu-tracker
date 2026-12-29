const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "..", "lab-invite-join.js"), "utf8");
const token = "a".repeat(32), code = "x".repeat(12);
class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.events = {}; }
  setAttribute(k, v) { this[k] = v; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  addEventListener(k, fn) { (this.events[k] ||= []).push(fn); }
  async fire(k) { for (const fn of this.events[k] || []) await fn({ target: this, preventDefault() {} }); }
  showModal() { this.open = true; }
  close() { this.open = false; this.fire("close"); }
  query(tag) { return this.children.flatMap(n => [...(n.tag === tag ? [n] : []), ...n.query(tag)]); }
}
function setup({ hash = "", store = new Map(), rpc = async () => ({ data: "joined" }) } = {}) {
  const location = { hash, pathname: "/", search: "" }, replaced = [], events = {};
  const window = {
    location, history: { state: null, replaceState: (...args) => { replaced.push(args); location.hash = ""; } },
    addEventListener: (name, fn) => { events[name] = fn; },
    sessionStorage: { getItem: k => store.get(k), setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) },
    setTimeout: () => 1, clearTimeout() {}
  };
  const document = { body: new Element("body"), createElement: t => new Element(t) };
  vm.runInNewContext(source, { window, document, atob });
  let joined = 0;
  const api = window.SHUKATSU_LAB_JOIN.mount({ client: { rpc }, onJoined: () => joined++ });
  const [banner, dialog] = document.body.children;
  return { api, banner, dialog, store, replaced, joined: () => joined,
    hashchange(hash) { location.hash = hash; events.hashchange(); } };
}
test("invite fragment is removed early and survives initial login in the same tab", async () => {
  const first = setup({ hash: `#lab-invite=${token}` });
  assert.equal(first.replaced[0][2], "/");
  assert.equal(first.banner.hidden, false); assert.ok(!first.dialog.open);
  assert.equal(first.store.size, 1);
  const calls = [];
  const second = setup({ hash: "#access_token=auth-callback", store: first.store,
    rpc: async (name, args) => { calls.push([name, args]); return { data: "joined" }; } });
  assert.equal(second.replaced.length, 0);
  second.api.setScope("account"); assert.equal(second.dialog.open, true);
  assert.equal(calls.length, 0);
  second.dialog.query("input")[0].value = code;
  await second.dialog.query("form")[0].fire("submit");
  assert.equal(calls[0][0], "lab_accept_invite");
  assert.equal(calls[0][1].p_token, token); assert.equal(calls[0][1].p_code, code);
  assert.equal(second.joined(), 1); assert.equal(second.store.size, 0); assert.equal(second.dialog.open, false);
});
test("unrelated auth fragments and invalid invite fragments are untouched", () => {
  for (const hash of ["#access_token=example", "#lab-invite=bad", "#other",
    "#lab=123", "#lab=" + "B".repeat(22), "#lab=" + "A".repeat(23), "#lab=" + "A".repeat(22) + "&x"]) {
    const state = setup({ hash }); state.api.setScope("account");
    assert.equal(state.replaced.length, 0); assert.ok(!state.dialog.open);
  }
});
test("compact QR links reproduce the full token for the existing acceptance RPC", async () => {
  const { inviteUrl } = require("../lab-invite.js");
  for (const tok of ["00".repeat(16), "ff".repeat(16), "fbfe010009aaf70fabfedccb940ac4c1", "ab".repeat(16)]) {
    const url = new URL(inviteUrl({origin:"https://shukatsu-tracker-nine.vercel.app"}, tok));
    assert.ok(url.href.length <= 74);
    assert.equal(url.search, "");
    assert.equal(url.hash, "#lab=" + Buffer.from(tok,"hex").toString("base64url"));
    let accepted;
    const s = setup({ hash: url.hash, rpc: async (name,args) => {
      assert.equal(name,"lab_accept_invite");
      accepted=args;
      return {data:"joined"};
    } });
    assert.equal(s.replaced[0][2], "/");
    s.api.setScope("example");
    s.dialog.query("input")[0].value=code;
    await s.dialog.query("form")[0].fire("submit");
    assert.equal(accepted.p_token,tok);
    assert.equal(accepted.p_code,code);
    assert.equal(s.store.size,0);
  }
});
test("invalid code never sent and rejected code is cleared for retry", async () => {
  let calls = 0;
  const state = setup({ hash: `#lab-invite=${token}`, rpc: async () => { calls++; return { data: "invalid" }; } });
  state.api.setScope("account"); const input = state.dialog.query("input")[0], form = state.dialog.query("form")[0];
  input.value = "   "; await form.fire("submit"); assert.equal(calls, 0);
  input.value = code; await form.fire("submit"); assert.equal(calls, 1);
  assert.equal(input.value, ""); assert.ok(state.dialog.open); assert.equal(state.joined(), 0);
});
test("short legacy keys are trimmed and sent", async () => {
  let args;
  const state = setup({ hash: `#lab-invite=${token}`, rpc: async (_, value) => { args = value; return { data: "joined" }; } });
  state.api.setScope("a"); state.dialog.query("input")[0].value = "  abc  ";
  await state.dialog.query("form")[0].fire("submit");
  assert.equal(args.p_code, "abc"); assert.equal(state.joined(), 1);
});
test("expired or blocked results stay visible until dismissed", async () => {
  for (const result of ["expired", "blocked"]) {
    const state = setup({ hash: `#lab-invite=${token}`, rpc: async () => ({ data: result }) });
    state.api.setScope("a"); state.dialog.query("input")[0].value = code;
    await state.dialog.query("form")[0].fire("submit"); state.api.setScope("a");
    assert.equal(state.dialog.open, true); assert.equal(state.dialog.query("input")[0].disabled, true);
    assert.equal(state.store.size, 0); assert.equal(state.banner.hidden, true);
    assert.ok(state.dialog.query("p").some(n => String(n.textContent).includes(result === "expired" ? "期限" : "参加できません")));
    await state.dialog.query("button").find(n => n.textContent === "招待を閉じる").fire("click");
    assert.equal(state.dialog.open, false);
  }
});
test("same-tab invites replace old tokens and invalidate outstanding requests", async () => {
  let resolve; const calls = [];
  const state = setup({ hash: `#lab-invite=${token}`, rpc: (_, args) => {
    calls.push(args); return calls.length === 1 ? new Promise(r => { resolve = r; }) : Promise.resolve({ data: "joined" });
  } });
  state.api.setScope("a"); state.dialog.query("input")[0].value = code;
  const old = state.dialog.query("form")[0].fire("submit");
  const next = "b".repeat(32); state.hashchange(`#lab-invite=${next}`);
  resolve({ data: "joined" }); await old;
  assert.equal(state.joined(), 0); assert.equal(state.dialog.open, true);
  state.dialog.query("input")[0].value = code; await state.dialog.query("form")[0].fire("submit");
  assert.equal(calls[1].p_token, next); assert.equal(state.joined(), 1);
});
test("route navigation clears an invite without rewriting auth fragments", () => {
  const state = setup({ hash: `#lab-invite=${token}` });
  state.hashchange("#access_token=example"); assert.equal(state.store.size, 1);
  state.hashchange("#/home"); assert.equal(state.store.size, 0);
});
test("cancel, logout and account switch discard pending invites", async () => {
  for (const action of ["cancel", "logout", "switch"]) {
    const state = setup({ hash: `#lab-invite=${token}` }); state.api.setScope("a");
    if (action === "cancel") await state.dialog.fire("cancel");
    else state.api.setScope(action === "logout" ? null : "b");
    assert.equal(state.store.size, 0); assert.equal(state.dialog.open, false);
  }
});
test("late response after account switch cannot open the room", async () => {
  let resolve;
  const state = setup({ hash: `#lab-invite=${token}`, rpc: () => new Promise(r => { resolve = r; }) });
  state.api.setScope("a"); state.dialog.query("input")[0].value = code;
  const pending = state.dialog.query("form")[0].fire("submit");
  state.api.setScope("b"); resolve({ data: "joined" }); await pending;
  assert.equal(state.joined(), 0); assert.equal(state.store.size, 0);
});
test("expired tab storage is discarded without opening a dialog", () => {
  const store = new Map([["shukatsu.lab.invite.pending.v1", JSON.stringify({ token, expires: Date.now() - 1 })]]);
  const state = setup({ store }); state.api.setScope("a");
  assert.equal(store.size, 0); assert.ok(!state.dialog.open);
});

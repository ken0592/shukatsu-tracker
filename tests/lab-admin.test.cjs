const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { validCode, generateCode } = require("../lab-admin.js");
const source = fs.readFileSync(path.join(__dirname, "..", "lab-admin.js"), "utf8");
const id = "00000000-0000-4000-8000-000000000001";
class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.events = {}; this.dataset = {}; }
  setAttribute(k, v) { this[k] = v; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  addEventListener(k, fn) { (this.events[k] ||= []).push(fn); }
  fire(k) { for (const fn of this.events[k] || []) fn({ target: this }); }
  querySelectorAll(selector) {
    const tags = selector.split(",").map(s => s.trim());
    return this.children.flatMap(child => [...(tags.includes(child.tag) ? [child] : []), ...child.querySelectorAll(selector)]);
  }
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.fire("close"); }
}
function setup(rpc) {
  const document = { body: new Element("body"), createElement: tag => new Element(tag) };
  const window = { crypto: { getRandomValues: bytes => { bytes.fill(7); return bytes; } } };
  vm.runInNewContext(source, { window, document, Uint8Array });
  const api = window.SHUKATSU_LAB_ADMIN.mount({ client: { rpc } });
  const dialog = document.body.children[0];
  const button = name => dialog.querySelectorAll("button").find(n => n.textContent === name);
  return { api, dialog, button };
}
const settle = () => new Promise(resolve => setImmediate(resolve));
test("keys require 12–64 printable non-space ASCII characters and secure randomness", () => {
  assert.equal(validCode("x".repeat(11)), false);
  assert.equal(validCode("x".repeat(64)), true);
  assert.equal(validCode("x".repeat(65)), false);
  assert.equal(validCode("x".repeat(12) + " "), false);
  assert.equal(validCode("あ".repeat(12)), false);
  assert.equal(generateCode({ getRandomValues: b => b.fill(1) }).length, 24);
  assert.throws(() => generateCode(null));
});
test("member decisions require confirmation and send only id and action", async () => {
  const calls = [];
  const { api, dialog, button } = setup(async (name, args) => {
    calls.push([name, args]);
    return { data: name === "lab_admin_members" ? [{ user_id: id, email: "<script>test</script>", state: "pending" }] : true };
  });
  api.setScope("admin"); await api.open();
  assert.equal(dialog.querySelectorAll("script").length, 0);
  button("承認").fire("click"); assert.equal(calls.length, 1);
  dialog.querySelectorAll("button").findLast(n => n.textContent === "承認").fire("click"); await settle();
  assert.equal(calls[1][0], "lab_admin_decide");
  assert.equal(calls[1][1].p_user, id);
  assert.equal(calls[1][1].p_action, "approve");
});
test("rotation validates, confirms and clears the key", async () => {
  const calls = [];
  const { api, dialog, button } = setup(async (name, args) => {
    calls.push([name, args]); return { data: name === "lab_admin_members" ? [] : true };
  });
  api.setScope("admin"); await api.open();
  const key = dialog.querySelectorAll("input")[0];
  button("新しいキーを生成").fire("click"); assert.equal(key.value.length, 24);
  button("キーを表示").fire("click"); assert.equal(key.type, "text");
  button("キーを変更").fire("click"); assert.equal(calls.length, 1);
  button("変更を確定").fire("click"); await settle();
  assert.equal(calls[1][0], "lab_rotate_code");
  assert.equal(calls[1][1].p_code.length, 24);
  assert.equal(key.value, ""); assert.equal(key.type, "password");
});
test("scope loss clears key and ignores late member responses", async () => {
  let resolve;
  const { api, dialog } = setup(() => new Promise(r => { resolve = r; }));
  api.setScope("admin"); const pending = api.open();
  const key = dialog.querySelectorAll("input")[0]; key.value = "private-key-value";
  api.setScope(null); resolve({ data: [{ user_id: id, email: "private", state: "member" }] }); await pending;
  assert.equal(dialog.open, false); assert.equal(key.value, "");
  assert.equal(dialog.querySelectorAll("span").length, 0);
  assert.equal(api.open(), undefined);
});
test("closing clears visible key and member details", async () => {
  const { api, dialog, button } = setup(async () => ({ data: [{ user_id: id, email: "private", state: "blocked" }] }));
  api.setScope("admin"); await api.open();
  const key = dialog.querySelectorAll("input")[0]; key.value = "private-key-value";
  button("閉じる").fire("click");
  assert.equal(key.value, ""); assert.equal(dialog.querySelectorAll("span").length, 0);
});

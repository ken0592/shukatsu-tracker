const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "lab-my-posts.js"), "utf8");
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.events = {}; this.dataset = {}; }
  setAttribute(key, value) { this[key] = value; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  get lastChild() { return this.children.at(-1); }
  addEventListener(name, fn) { (this.events[name] ||= []).push(fn); }
  fire(name) { for (const fn of this.events[name] || []) fn({ target: this }); }
  querySelectorAll(tag) { return this.children.flatMap(child => [
    ...(child.tag === tag ? [child] : []), ...child.querySelectorAll(tag)
  ]); }
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.fire("close"); }
}
function setup(rpc, onChange) {
  const document = { body: new Element("body"), createElement: tag => new Element(tag) };
  const window = {};
  vm.runInNewContext(source, { window, document });
  const api = window.SHUKATSU_LAB_POSTS.mount({ client: { rpc }, onChange });
  const dialog = document.body.children[0];
  const buttons = () => dialog.querySelectorAll("button");
  const button = name => buttons().find(node => node.textContent === name);
  const inputs = () => dialog.querySelectorAll("input");
  return { api, dialog, button, inputs };
}
const settle = () => new Promise(resolve => setImmediate(resolve));
const post = n => ({ id: id(n), mine: true, company: "企業" + n, year: 2025, track: "本選考", stage: "面接", note: "<script>text</script>" });

test("only own valid unique posts are displayed; text stays text", async () => {
  const { api, dialog } = setup(async () => ({ data: [post(1), post(1), { ...post(2), mine: false }, { ...post(3), id: "bad" }] }));
  api.setScope("a"); await api.open();
  assert.equal(dialog.querySelectorAll("strong").length, 1);
  assert.equal(dialog.querySelectorAll("script").length, 0);
});
test("delete requires explicit confirmation and sends selected IDs only", async () => {
  const calls = []; let changes = 0;
  const { api, button, inputs } = setup(async (name, args) => {
    calls.push([name, args]); return { data: name === "lab_my_posts" ? [post(1), post(2)] : 1 };
  }, () => { changes++; });
  api.setScope("a"); await api.open();
  inputs()[1].checked = true; inputs()[1].fire("change");
  button("選択した投稿を削除").fire("click");
  assert.equal(calls.length, 1);
  button("削除を確定").fire("click"); await settle();
  assert.equal(calls[1][0], "lab_delete_posts");
  assert.equal(calls[1][1].p_ids[0], id(1));
  assert.equal(calls[1][1].p_ids.length, 1);
  assert.equal(changes, 1);
});
test("all selection and privacy flags are sent without post content", async () => {
  const calls = [];
  const { api, button, inputs } = setup(async (name, args) => {
    calls.push([name, args]); return { data: name === "lab_my_posts" ? [post(1), post(2)] : 2 };
  });
  api.setScope("a"); await api.open();
  inputs()[0].checked = true; inputs()[0].fire("change");
  inputs()[3].checked = true; inputs()[3].fire("change");
  button("選択した投稿に適用").fire("click"); await settle();
  const [name, args] = calls[1];
  assert.equal(name, "lab_update_sharing");
  assert.equal(args.p_ids.length, 2);
  assert.equal(args.p_hide_year, true);
  assert.equal(args.p_hide_result, false);
  assert.equal(args.p_unlist, false);
  assert.deepEqual(Object.keys(args).sort(), ["p_hide_result", "p_hide_year", "p_ids", "p_unlist"]);
});
test("account switch discards stale responses and closes the dialog", async () => {
  let resolve;
  const { api, dialog } = setup(() => new Promise(r => { resolve = r; }));
  api.setScope("a"); const pending = api.open();
  api.setScope("b"); resolve({ data: [post(1)] }); await pending;
  assert.equal(dialog.open, false);
  assert.equal(dialog.querySelectorAll("strong").length, 0);
  api.setScope(null); assert.equal(api.open(), undefined);
});
test("year conflict is explained without claiming success", async () => {
  let changes = 0;
  const { api, dialog, button, inputs } = setup(async name => name === "lab_my_posts"
    ? { data: [post(1)] } : { error: { message: "lab_year_conflict" } }, () => { changes++; });
  api.setScope("a"); await api.open();
  inputs()[0].checked = true; inputs()[0].fire("change");
  inputs()[2].checked = true; inputs()[2].fire("change");
  button("選択した投稿に適用").fire("click"); await settle();
  assert.equal(changes, 0);
  assert.ok(dialog.querySelectorAll("p").some(p => String(p.textContent).includes("重複")));
});

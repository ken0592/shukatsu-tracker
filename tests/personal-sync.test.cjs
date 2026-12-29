const test = require("node:test");
const assert = require("node:assert/strict");
const quick = require("../company-quick.js");
const drafts = require("../es-drafts.js");
const { createStore } = require("../personal-sync.js");

function storage() {
  const values = new Map();
  return {
    get length() { return values.size; },
    key: i => [...values.keys()][i] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  };
}

function cloud() {
  const rows = new Map(), calls = [];
  let offline = false;
  const keyFor = (user, key) => JSON.stringify([user, key]);
  const check = () => { if (offline) throw Error("offline"); };
  return {
    calls, rows, set offline(value) { offline = value; },
    async list(user) {
      calls.push(["list", user]); check();
      return [...rows.values()].filter(row => row.user === user)
        .map(({ item_key, version }) => ({ item_key, version }));
    },
    async get(user, keys) {
      calls.push(["get", user, [...keys]]); check();
      return keys.map(key => rows.get(keyFor(user, key))).filter(Boolean)
        .map(({ item_key, version, payload }) => structuredClone({ item_key, version, payload }));
    },
    async save(user, key, expected, payload) {
      calls.push(["save", user, key]); check();
      const address = keyFor(user, key), old = rows.get(address);
      if ((old?.version || 0) !== expected) return null;
      const version = expected + 1;
      rows.set(address, { user, item_key: key, version, payload: structuredClone(payload) });
      return version;
    }
  };
}

function device(db, initial = storage(), owner = "cloud:a") {
  const store = createStore({ storage: () => initial, db, quick, drafts, onQuick() {} });
  store.setScope(owner);
  return { store, storage: initial };
}
function record(text) {
  return { version: 1, revision: "", time: 1, data: { memo: text, interviewNotes: "", items: [] } };
}
function writeDraft(device, target, value) {
  const key = drafts.keyFor("cloud:a", target);
  if (value) device.storage.setItem(key, JSON.stringify(value));
  else device.storage.removeItem(key);
  device.store.forDraft().draftChanged(target, value);
}
function readDraft(device, target) {
  return JSON.parse(device.storage.getItem(drafts.keyFor("cloud:a", target)) || "null");
}
function setQuick(device, value) {
  const before = quick.read(device.storage, "cloud:a");
  assert.equal(quick.write(device.storage, "cloud:a", value), true);
  device.store.quickChanged(before, value);
}

test("local cloud-owner drafts and quick settings migrate and synchronize to another device", async () => {
  const db = cloud(), local = storage();
  const initial = { recent: ["a1"], favorites: [{ name: "本選考", filters: quick.filters({ filter: "本選考" }) }] };
  quick.write(local, "cloud:a", initial);
  local.setItem(drafts.keyFor("cloud:a", "detail:a1"), JSON.stringify(record("下書き")));
  // An unrelated account's data must never be uploaded to this account.
  local.setItem(drafts.keyFor("cloud:b", "detail:b1"), JSON.stringify(record("別アカウント")));
  const first = device(db, local), second = device(db);
  await first.store.refresh();
  await second.store.refresh();
  assert.deepEqual(quick.read(second.storage, "cloud:a"), initial);
  assert.deepEqual(readDraft(second, "detail:a1"), record("下書き"));
  assert.equal(second.storage.getItem(drafts.keyFor("cloud:b", "detail:b1")), null);
  assert.ok(db.calls.every(call => call[1] === "a"));
});

test("draft edits and deletion and favorite removal propagate", async () => {
  const db = cloud(), first = device(db), second = device(db);
  await first.store.refresh();
  await second.store.refresh();
  setQuick(first, { recent: ["a1"], favorites: [{ name: "締切", filters: quick.filters({ deadlineFilter: "today" }) }] });
  writeDraft(first, "detail:a1", record("最初"));
  await first.store.refresh();
  await second.store.refresh();
  assert.equal(readDraft(second, "detail:a1").data.memo, "最初");
  assert.equal(quick.read(second.storage, "cloud:a").favorites.length, 1);
  writeDraft(second, "detail:a1", record("更新"));
  setQuick(second, { recent: [], favorites: [] });
  await second.store.refresh();
  await first.store.refresh();
  assert.equal(readDraft(first, "detail:a1").data.memo, "更新");
  assert.deepEqual(quick.read(first.storage, "cloud:a"), { recent: [], favorites: [] });
  writeDraft(second, "detail:a1", null);
  await second.store.refresh();
  await first.store.refresh();
  assert.equal(readDraft(first, "detail:a1"), null);
});

test("concurrent different drafts are preserved until an explicit choice", async () => {
  const db = cloud(), first = device(db), second = device(db);
  await first.store.refresh();
  writeDraft(first, "detail:a1", record("共通"));
  await first.store.refresh();
  await second.store.refresh();
  writeDraft(first, "detail:a1", record("端末A"));
  writeDraft(second, "detail:a1", record("端末B"));
  await first.store.refresh();
  await second.store.refresh();
  const sync = second.store.forDraft();
  assert.ok(sync.conflict("detail:a1"));
  assert.equal(readDraft(second, "detail:a1").data.memo, "端末B");
  sync.resolve("detail:a1", "local");
  await second.store.refresh();
  await first.store.refresh();
  assert.equal(readDraft(first, "detail:a1").data.memo, "端末B");
});

test("quick favorites from two devices merge without losing distinct names", async () => {
  const db = cloud(), first = device(db), second = device(db);
  await first.store.refresh(); await second.store.refresh();
  setQuick(first, { recent: ["a1"], favorites: [{ name: "A", filters: quick.filters({}) }] });
  setQuick(second, { recent: ["b1"], favorites: [{ name: "B", filters: quick.filters({}) }] });
  await first.store.refresh(); await second.store.refresh(); await first.store.refresh();
  const merged = quick.read(first.storage, "cloud:a");
  assert.deepEqual(merged.favorites.map(item => item.name).sort(), ["A", "B"]);
  assert.deepEqual(merged.recent.slice().sort(), ["a1", "b1"]);
});

test("same favorite edited differently requires an explicit resolution", async () => {
  const db = cloud(), first = device(db), second = device(db);
  await first.store.refresh();
  setQuick(first, { recent: [], favorites: [{ name: "共通", filters: quick.filters({}) }] });
  await first.store.refresh(); await second.store.refresh();
  setQuick(first, { recent: [], favorites: [{ name: "共通", filters: quick.filters({ filter: "本選考" }) }] });
  setQuick(second, { recent: [], favorites: [{ name: "共通", filters: quick.filters({ filter: "夏インターン" }) }] });
  await first.store.refresh(); await second.store.refresh();
  assert.ok(second.store.quickConflict());
  second.store.resolveQuick("remote");
  await second.store.refresh();
  assert.equal(quick.read(second.storage, "cloud:a").favorites[0].filters.filter, "本選考");
});

test("unchanged refresh uses metadata only and an offline edit survives reload", async () => {
  const db = cloud(), first = device(db);
  await first.store.refresh();
  writeDraft(first, "detail:a1", record("初期"));
  await first.store.refresh();
  const gets = db.calls.filter(call => call[0] === "get").length;
  await first.store.refresh();
  assert.equal(db.calls.filter(call => call[0] === "get").length, gets);
  db.offline = true;
  writeDraft(first, "detail:a1", record("オフライン"));
  await first.store.refresh();
  assert.equal(readDraft(first, "detail:a1").data.memo, "オフライン");
  const reopened = device(db, first.storage);
  await reopened.store.refresh();
  assert.equal(readDraft(reopened, "detail:a1").data.memo, "オフライン");
  db.offline = false;
  await reopened.store.refresh();
  const other = device(db);
  await other.store.refresh();
  assert.equal(readDraft(other, "detail:a1").data.memo, "オフライン");
});

test("switching account prevents stale requests and local mode never contacts cloud", async () => {
  const db = cloud(), first = device(db);
  await first.store.refresh();
  writeDraft(first, "detail:a1", record("A"));
  first.store.setScope("cloud:b");
  await first.store.refresh();
  assert.equal(first.storage.getItem(drafts.keyFor("cloud:b", "detail:a1")), null);
  assert.equal((await db.get("b", ["detail:a1"])).length, 0);
  first.store.setScope("local");
  const calls = db.calls.length;
  await first.store.refresh();
  assert.equal(db.calls.length, calls);
});

test("an in-flight read cannot apply its result after an account switch", async () => {
  const db = cloud(), first = device(db);
  const originalList = db.list.bind(db);
  let release, started;
  const entered = new Promise(resolve => { started = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  db.list = async user => {
    if (user === "a") { started(); await gate; }
    return originalList(user);
  };
  await db.save("a", "detail:a1", 0, record("A"));
  const reading = first.store.refresh();
  await entered;
  first.store.setScope("cloud:b");
  await first.store.refresh();
  release();
  await reading;
  assert.equal(first.storage.getItem(drafts.keyFor("cloud:b", "detail:a1")), null);
  assert.equal((await db.get("b", ["detail:a1"])).length, 0);
  assert.ok(db.calls.filter(call => call[0] === "save").every(call => call[1] === "a"));
});

test("a concurrent visit does not resurrect a cleared history or deleted favorite", async () => {
  const db = cloud(), first = device(db), second = device(db);
  await first.store.refresh();
  setQuick(first, { recent: ["old"], favorites: [{ name: "保存", filters: quick.filters({}) }] });
  await first.store.refresh(); await second.store.refresh();
  setQuick(first, { recent: [], favorites: [] });
  setQuick(second, { recent: ["new", "old"], favorites: [{ name: "保存", filters: quick.filters({}) }] });
  await first.store.refresh(); await second.store.refresh(); await first.store.refresh();
  assert.deepEqual(quick.read(first.storage, "cloud:a"), { recent: ["new"], favorites: [] });
});

test("typing during a pending save is retained and uploaded on the next refresh", async () => {
  const db = cloud(), first = device(db);
  await first.store.refresh();
  writeDraft(first, "detail:a1", record("先の入力"));
  const originalSave = db.save.bind(db);
  let release, started;
  const entered = new Promise(resolve => { started = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  db.save = async (...args) => {
    started();
    await gate;
    return originalSave(...args);
  };
  const saving = first.store.refresh();
  await entered;
  writeDraft(first, "detail:a1", record("後の入力"));
  release();
  await saving;
  await first.store.refresh();
  const other = device(db);
  await other.store.refresh();
  assert.equal(readDraft(other, "detail:a1").data.memo, "後の入力");
});

test("ESの複数回答と新規選考の日程を同期し、認証・URL欄や端末保存モードは含めない", async () => {
  const db = cloud(), first = device(db);
  const detail = record("メモ");
  detail.data.items.push({ id: "q1", question: "質問", activeVariantId: "v2", variants: [
    { id: "v1", label: "100字", answer: "選択肢1" }, { id: "v2", label: "200字", answer: "選択肢2" }
  ] });
  const data = { companyName: "テスト", esContent: "新規ES", memo: "新規メモ",
    additionalEvents: [{ date: "2027-01-01", time: "10:00", type: "面接" }] };
  const extra = { mypageId: "secret-id", mypageUrl: "secret-url", officialUrl: "secret-official" };
  first.storage.setItem(drafts.keyFor("local", "entry:new"), JSON.stringify(record("secret-local")));
  writeDraft(first, "detail:a1", detail);
  writeDraft(first, "entry:new", { version: 1, revision: "", time: 2, data: { ...data, ...extra } });
  writeDraft(first, "entry:a1", { version: 1, revision: "", time: 3, data: { ...data, ...extra } });
  await first.store.refresh();
  const other = device(db);
  await other.store.refresh();
  assert.deepEqual(readDraft(other, "detail:a1"), detail);
  assert.deepEqual(readDraft(other, "entry:new").data, data);
  assert.deepEqual(readDraft(other, "entry:a1").data, { esContent: "新規ES", memo: "新規メモ" });
  assert.doesNotMatch(JSON.stringify([...db.rows.values()]), /secret-/);
});

test("編集中に他端末で破棄された下書きは選択するまで消えず、削除を受け入れたら復活しない", async () => {
  const db = cloud(), first = device(db), second = device(db);
  writeDraft(first, "detail:a1", record("共通"));
  await first.store.refresh();
  await second.store.refresh();
  writeDraft(first, "detail:a1", null);
  writeDraft(second, "detail:a1", record("追記"));
  await first.store.refresh();
  // Exercise the conditional update path without a preceding metadata read.
  await second.store.refresh(false);
  const handle = second.store.forDraft();
  assert.equal(handle.conflict("detail:a1").remote, null);
  assert.equal(readDraft(second, "detail:a1").data.memo, "追記");
  handle.resolve("detail:a1", "remote");
  await second.store.refresh();
  assert.equal(readDraft(second, "detail:a1"), null);
  const reopened = device(db, second.storage);
  await reopened.store.refresh();
  assert.equal(readDraft(reopened, "detail:a1"), null);
  assert.equal([...db.rows.values()][0].payload, null);
});

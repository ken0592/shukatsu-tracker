const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const personalSync = require("../personal-sync.js");

class Storage {
  constructor(entries = []) { this.data = new Map(entries); }
  get length() { return this.data.size; }
  key(i) { return [...this.data.keys()][i] ?? null; }
  getItem(k) { return this.data.get(k) ?? null; }
  setItem(k, v) { this.data.set(k, String(v)); }
  removeItem(k) { this.data.delete(k); }
}

function loadPrivacy(storage = new Storage()) {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      checked: false, disabled: false, hidden: false, open: false, dataset: {},
      handlers: {}, addEventListener(type, fn) { this.handlers[type] = fn; },
      querySelectorAll() { return []; },
      showModal() { this.open = true; }, close() { this.open = false; },
      async click() { return this.handlers.click?.({}); },
    });
    return elements.get(id);
  }
  const calls = { signOut: 0, reload: 0, notices: [] };
  let aiEnabled = false, mounted;
  const root = {
    document: { getElementById: element }, localStorage: storage,
    confirm: () => true, location: { reload() { calls.reload++; } },
    addEventListener() {},
    SHUKATSU_AI_PRIVACY: {
      enabled: () => aiEnabled, persistent: () => true,
      setEnabled(v) { aiEnabled = v; return v; },
    },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../privacy-settings.js"), "utf8"), { window: root });
  const deps = {
    client: { auth: { async signOut() { calls.signOut++; mounted.setScope(null); return {}; } } },
    personal: { async canClear() { return true; } },
    syncForLogout: async () => {}, canClear: () => true,
    notify: value => calls.notices.push(value),
  };
  mounted = root.SHUKATSU_PRIVACY.mount(deps);
  return { api: root.SHUKATSU_PRIVACY, root, element, calls, deps, mounted, storage };
}

const base = "shukatsu-tracker-";
const owned = [
  base + "company-quick:cloud%3Aa",
  base + "company-usage:cloud%3Aa",
  base + "company-order:cloud%3Aa",
  base + "company-sort-view:cloud%3Aa",
  base + "company-archive:cloud%3Aa",
  base + 'company-pin:["a","entry1"]',
  base + 'company-pin:["cloud:a","entry2"]',
  base + "es-draft:v1:cloud%3Aa:entry%3Aone",
  base + "personal:v1:cloud:a:entry:one",
];
const noteKey = base + "scratchpad:user:a";
const untouched = [
  base + "company-quick:cloud%3Ab", base + "company-quick:local",
  base + 'company-pin:["b","entry1"]', base + 'company-pin:["local","entry1"]',
  base + "es-draft:v1:cloud%3Ab:entry%3Aone", base + "es-draft:v1:local:entry%3Aone",
  base + "personal:v1:cloud:b:entry:one", base + "personal:v1:local:entry:one",
  "sb-project-auth-token", "ai-privacy-setting", "unrelated",
];
function fixture() {
  return new Storage([...owned, noteKey, ...untouched].map(key => [key, "{}"]));
}
function setup() {
  const h = loadPrivacy(fixture());
  h.mounted.setScope("a");
  h.element("openPrivacy").click();
  return h;
}

test("snapshot limits deletion to the current cloud owner and optionally the note", () => {
  const h = loadPrivacy(fixture());
  const without = h.api.snapshot(h.storage, "a", false);
  assert.deepEqual([...without.keys()].sort(), owned.slice().sort());
  const withNote = h.api.snapshot(h.storage, "a", true);
  assert.deepEqual([...withNote.keys()].sort(), [...owned, noteKey].sort());
  assert.throws(() => h.api.snapshot(h.storage, "local:device", true));
  h.storage.setItem(base + "company-archive:cloud%3Aa", '{"dirty":["x"]}');
  assert.throws(() => h.api.snapshot(h.storage, "a", false), /Pending archive/);
  h.storage.setItem(base + "company-archive:cloud%3Aa", "{}");
  h.storage.setItem(base + "company-order:cloud%3Aa", '{"pending":true}');
  assert.throws(() => h.api.snapshot(h.storage, "a", false), /Pending layout/);
});

test("device mode cannot erase and note opt-in resets when switching accounts", async () => {
  const h = loadPrivacy(fixture());
  await h.element("privacyErase").click();
  assert.equal(h.calls.signOut, 0);
  h.mounted.setScope("a");
  h.element("privacyEraseNote").checked = true;
  h.mounted.setScope("b");
  assert.equal(h.element("privacyEraseNote").checked, false);
  h.mounted.setScope(null);
  await h.element("privacyErase").click();
  assert.equal(h.calls.signOut, 0);
});

test("successful erase preserves other owners, device data, note and AI preference by default", async () => {
  const h = setup();
  h.element("privacyAi").checked = true;
  h.element("privacyAi").handlers.change();
  await h.element("privacyErase").click();
  assert.equal(h.calls.signOut, 1);
  assert.equal(h.calls.reload, 1);
  assert.equal(h.root.SHUKATSU_AI_PRIVACY.enabled(), true);
  for (const key of owned) assert.equal(h.storage.getItem(key), null, key);
  for (const key of [noteKey, ...untouched]) assert.equal(h.storage.getItem(key), "{}", key);
});

test("explicit note opt-in removes only the current owner's note", async () => {
  const h = setup();
  h.element("privacyEraseNote").checked = true;
  await h.element("privacyErase").click();
  assert.equal(h.storage.getItem(noteKey), null);
  for (const key of untouched) assert.equal(h.storage.getItem(key), "{}", key);
});

test("unsynced data and active editor prevent sign-out and deletion", async () => {
  for (const failure of ["personal", "editor", "sync"]) {
    const h = setup();
    if (failure === "personal") h.deps.personal.canClear = async () => false;
    if (failure === "editor") {
      // canClear is captured by mount, so mount again with the new callback.
      h.deps.canClear = () => false;
      h.mounted = h.root.SHUKATSU_PRIVACY.mount(h.deps);
      h.mounted.setScope("a");
      h.deps.client.auth.signOut = async () => { h.calls.signOut++; return {}; };
    }
    if (failure === "sync") {
      h.deps.syncForLogout = async () => { throw Error("offline"); };
      h.mounted = h.root.SHUKATSU_PRIVACY.mount(h.deps);
      h.mounted.setScope("a");
    }
    await h.element("privacyErase").click();
    assert.equal(h.calls.signOut, 0, failure);
    assert.equal(h.storage.getItem(owned[0]), "{}", failure);
  }
});

test("account switch or edits during checks abort; sign-out errors preserve data", async () => {
  for (const failure of ["switch", "edit", "signout", "signout-edit", "signout-switch"]) {
    const h = setup();
    if (failure === "switch") h.deps.personal.canClear = async () => { h.mounted.setScope("b"); return true; };
    if (failure === "edit") h.deps.personal.canClear = async () => { h.storage.setItem(owned[0], "changed"); return true; };
    if (failure.startsWith("signout")) {
      h.deps.client.auth.signOut = async () => {
        h.calls.signOut++;
        if (failure === "signout") return { error: Error("failed") };
        if (failure === "signout-edit") { h.mounted.setScope(null); h.storage.setItem(owned[0], "changed"); }
        if (failure === "signout-switch") h.mounted.setScope("b");
        return {};
      };
    }
    await h.element("privacyErase").click();
    assert.equal(h.calls.reload, 0, failure);
    assert.notEqual(h.storage.getItem(owned[0]), null, failure);
    assert.equal(h.storage.getItem(owned[1]), "{}", failure);
    assert.equal(h.calls.signOut, failure.startsWith("signout") ? 1 : 0, failure);
  }
});

test("personal canClear compares actual draft content with the cloud, not only the journal", async () => {
  const storage = new Storage();
  const owner = "cloud:a";
  const prefix = value => base + "es-draft:v1:" + encodeURIComponent(value) + ":";
  const drafts = {
    ownerPrefix: prefix,
    keyFor: (value, target) => prefix(value) + encodeURIComponent(target),
  };
  const quick = {
    storageKey: value => base + "company-quick:" + encodeURIComponent(value),
    read: () => ({ recent: [], favorites: [] }),
  };
  const record = { version: 1, revision: "r1", time: 1, data: { esContent: "本文", memo: "メモ" } };
  let rows = [], duringGet = () => {};
  const db = {
    list: async () => [],
    get: async () => { duringGet(); return rows; },
  };
  const store = personalSync.createStore({ storage: () => storage, db, quick, drafts });
  store.setScope(owner);
  assert.equal(await store.canClear(owner, new Map()), false);
  await store.refresh();
  const name = drafts.keyFor(owner, "entry:one");
  const records = new Map([[name, JSON.stringify(record)]]);
  assert.equal(await store.canClear(owner, records), false, "missing cloud draft");
  rows = [{ item_key: "entry:one", payload: { ...record, data: { esContent: "別の本文" } } }];
  assert.equal(await store.canClear(owner, records), false, "different cloud draft");
  rows = [{ item_key: "entry:one", payload: record }];
  assert.equal(await store.canClear(owner, records), true, "matching cloud draft");
  assert.equal(await store.canClear("cloud:b", records), false, "wrong account");
  const dirty = new Map(records);
  dirty.set(base + "personal:v1:cloud:a:entry:one", '{"version":1,"dirty":true}');
  assert.equal(await store.canClear(owner, dirty), false, "dirty journal");
  duringGet = () => store.setScope("cloud:b");
  assert.equal(await store.canClear(owner, records), false, "account changed during lookup");
});

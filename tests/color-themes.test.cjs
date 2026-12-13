"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(require.resolve("../season-theme.js"), "utf8");

function createHarness({ initialDate = "2026-02-28T23:59:00", storedTheme, getThrows = false, setThrows = false } = {}) {
  const NativeDate = Date;
  let now = new NativeDate(initialDate);
  const handlers = { document: {}, window: {} };
  const toastMessages = [];
  function eventTarget() {
    const listeners = {};
    return {
      listeners,
      addEventListener(name, handler) { listeners[name] = handler; },
      dispatch(name, event = {}) { listeners[name]?.(event); }
    };
  }
  const meta = { content: "#old", setAttribute(name, value) { if (name === "content") this.content = value; } };
  const openButton = Object.assign(eventTarget(), { title: "", focus() {} });
  const cancelButton = eventTarget();
  const radio = { focus() {} };
  const form = Object.assign(eventTarget(), {
    elements: { theme: { value: "" } },
    querySelector() { return radio; }
  });
  const dialog = Object.assign(eventTarget(), {
    opened: false,
    showModal() { this.opened = true; },
    close() { this.opened = false; this.dispatch("close"); }
  });
  const hint = { textContent: "" };
  const document = {
    documentElement: { dataset: {} },
    visibilityState: "visible",
    addEventListener(name, handler) { handlers.document[name] = handler; },
    querySelector(selector) {
      return ({
        'meta[name="theme-color"]': meta,
        "#openThemeButton": openButton,
        "#themeDialog": dialog,
        "#themeForm": form,
        "#cancelThemeButton": cancelButton,
        "#seasonDescription": hint
      })[selector] || null;
    }
  };
  const localStorage = {
    getItem(key) {
      assert.equal(key, "shukatsu-color-theme");
      if (getThrows) throw new Error("storage unavailable");
      return storedTheme ?? null;
    },
    setItem(key, value) {
      assert.equal(key, "shukatsu-color-theme");
      if (setThrows) throw new Error("storage unavailable");
      storedTheme = value;
    }
  };
  class MutableDate extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [now.getTime()])); }
  }
  const window = {
    document,
    localStorage,
    clearTimeout() {},
    setTimeout() { return 1; },
    addEventListener(name, handler) { handlers.window[name] = handler; }
  };
  window.showToast = message => toastMessages.push(message);
  const context = { window, document, localStorage, Date: MutableDate, globalThis: window };
  vm.runInNewContext(source, context, { filename: "season-theme.js" });
  return {
    context, document, meta, handlers, openButton, cancelButton, form, dialog, toastMessages,
    savedTheme() { return storedTheme; },
    finishDomLoading() { handlers.document.DOMContentLoaded(); },
    setDate(value) { now = new NativeDate(value); },
    refreshOnPageShow() { handlers.window.pageshow(); },
    refreshOnVisibility() { handlers.document.visibilitychange(); }
  };
}

test("選択済みテーマをheadの初期ロード時に反映し、季節データも設定する", () => {
  const h = createHarness({ storedTheme: "teal" });
  assert.equal(h.document.documentElement.dataset.theme, "teal");
  assert.equal(h.document.documentElement.dataset.season, "winter");
  assert.notEqual(h.meta.content, "#old");
  assert.ok(h.handlers.document.visibilitychange);
  assert.ok(h.handlers.window.pageshow);
  h.finishDomLoading();
  assert.equal(h.openButton.title, "配色を選ぶ（現在は青緑とアイボリー）");
});

test("未設定・不正な保存値・localStorage読込不可はseasonalに戻す", () => {
  for (const options of [{}, { storedTheme: "neon" }, { storedTheme: "", getThrows: true }]) {
    const h = createHarness(options);
    assert.equal(h.document.documentElement.dataset.theme, "seasonal");
    assert.equal(h.document.documentElement.dataset.season, "winter");
    assert.notEqual(h.meta.content, "#old");
  }
});

test("季節の変わり目にseasonalの色とseason属性を更新する", () => {
  const h = createHarness({ initialDate: "2026-02-28T23:59:00", storedTheme: "seasonal" });
  const winterColor = h.meta.content;
  h.setDate("2026-03-01T00:01:00");
  h.refreshOnPageShow();
  assert.equal(h.document.documentElement.dataset.season, "spring");
  assert.equal(h.document.documentElement.dataset.theme, "seasonal");
  assert.notEqual(h.meta.content, winterColor);
});

test("ユーザー選択テーマは季節が変わっても維持する", () => {
  const h = createHarness({ initialDate: "2026-08-31T23:59:00", storedTheme: "lavender" });
  h.setDate("2026-09-01T00:01:00");
  h.refreshOnVisibility();
  assert.equal(h.document.documentElement.dataset.season, "autumn");
  assert.equal(h.document.documentElement.dataset.theme, "lavender");
});

test("配色選択をプレビューし、閉じると保存済み配色へ戻す", () => {
  const h = createHarness({ storedTheme: "teal" });
  h.finishDomLoading();
  h.openButton.dispatch("click");
  assert.equal(h.dialog.opened, true);
  assert.equal(h.form.elements.theme.value, "teal");
  h.form.dispatch("change", { target: { name: "other", value: "midnight" } });
  assert.equal(h.document.documentElement.dataset.theme, "teal");
  h.form.dispatch("change", { target: { name: "theme", value: "midnight" } });
  assert.equal(h.document.documentElement.dataset.theme, "midnight");
  assert.equal(h.meta.content, "#151a22");
  assert.equal(h.savedTheme(), "teal");
  h.cancelButton.dispatch("click");
  assert.equal(h.document.documentElement.dataset.theme, "teal");
  assert.equal(h.meta.content, "#12645e");
});

test("フォーム送信で選択テーマを保存し、storageイベントを別タブへ反映する", () => {
  const h = createHarness({ storedTheme: "seasonal" });
  h.finishDomLoading();
  h.openButton.dispatch("click");
  h.form.elements.theme.value = "terracotta";
  let prevented = false;
  h.form.dispatch("submit", { preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(h.dialog.opened, false);
  assert.equal(h.document.documentElement.dataset.theme, "terracotta");
  assert.equal(h.meta.content, "#a34a33");
  assert.equal(h.savedTheme(), "terracotta");
  const reloaded = createHarness({ storedTheme: h.savedTheme() });
  assert.equal(reloaded.document.documentElement.dataset.theme, "terracotta");
  h.handlers.window.storage({ key: "shukatsu-color-theme", newValue: "lavender" });
  assert.equal(h.document.documentElement.dataset.theme, "lavender");
  assert.equal(h.meta.content, "#6b50a7");
});

test("保存できない環境でもプレビュー配色を維持し、利用者へ知らせる", () => {
  const h = createHarness({ storedTheme: "seasonal", setThrows: true });
  h.finishDomLoading();
  h.openButton.dispatch("click");
  h.form.elements.theme.value = "lavender";
  h.form.dispatch("submit", { preventDefault() {} });
  assert.equal(h.document.documentElement.dataset.theme, "lavender");
  assert.equal(h.dialog.opened, false);
  assert.equal(h.toastMessages.length, 1);
  const reloaded = createHarness({ storedTheme: h.savedTheme() });
  assert.equal(reloaded.document.documentElement.dataset.theme, "seasonal");
});

for (const { id, color } of [
  { id: "skeleton", color: "#c8edfa" },
  { id: "cyberpunk", color: "#090d1d" }
]) {
  test(`${id}は初期読込・プレビュー・取消・保存・季節切替でも一貫する`, () => {
    const h = createHarness({ initialDate: "2026-02-28T23:59:00", storedTheme: id });
    assert.equal(h.document.documentElement.dataset.theme, id);
    assert.equal(h.document.documentElement.dataset.season, "winter");
    assert.equal(h.meta.content, color);
    h.finishDomLoading();
    h.openButton.dispatch("click");
    assert.equal(h.form.elements.theme.value, id);
    h.form.dispatch("change", { target: { name: "theme", value: "seasonal" } });
    assert.equal(h.document.documentElement.dataset.theme, "seasonal");
    assert.notEqual(h.meta.content, color);
    h.cancelButton.dispatch("click");
    assert.equal(h.document.documentElement.dataset.theme, id);
    assert.equal(h.meta.content, color);

    h.openButton.dispatch("click");
    h.form.elements.theme.value = id;
    h.form.dispatch("submit", { preventDefault() {} });
    assert.equal(h.savedTheme(), id);
    assert.equal(h.document.documentElement.dataset.theme, id);

    h.setDate("2026-03-01T00:01:00");
    h.refreshOnPageShow();
    assert.equal(h.document.documentElement.dataset.season, "spring");
    assert.equal(h.document.documentElement.dataset.theme, id);
    assert.equal(h.meta.content, color);
    const reloaded = createHarness({ storedTheme: h.savedTheme() });
    assert.equal(reloaded.document.documentElement.dataset.theme, id);
    assert.equal(reloaded.meta.content, color);
  });
}

test("HTMLの配色選択肢とCSSのカラー見本がJS定義のテーマと一致する", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const css = fs.readFileSync(require.resolve("../styles.css"), "utf8");
  const themeBlock = source.match(/const themes = \{([\s\S]*?)\n  \};/u)?.[1];
  assert.ok(themeBlock, "theme map should be declared in season-theme.js");
  const themeIds = Array.from(themeBlock.matchAll(/^\s{4}([a-z]+): \{/gmu), match => match[1]);
  const inputIds = Array.from(html.matchAll(/<input type="radio" name="theme" value="([a-z]+)"/gu), match => match[1]);
  const sampleIds = Array.from(html.matchAll(/data-sample="([a-z]+)"/gu), match => match[1]);
  assert.deepEqual(inputIds.sort(), [...themeIds].sort());
  assert.deepEqual(sampleIds.sort(), [...themeIds].sort());
  for (const id of themeIds.filter(id => id !== "seasonal")) {
    assert.match(css, new RegExp(`:root\\[data-theme="${id}"\\], \\[data-sample="${id}"\\]`, "u"));
  }
});

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(require.resolve("../season-theme.js"), "utf8");

function createHarness({ initialDate = "2026-02-28T23:59:00", storedTheme, storedSeasonChoice = "auto", storedMotionEnabled = "true", getThrows = false, setThrows = false } = {}) {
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
  const seasonPicker = { hidden: true };
  const radio = { focus() {} };
  const form = Object.assign(eventTarget(), {
    elements: { theme: { value: "" }, seasonChoice: { value: "auto" }, motionEnabled: { checked: true } },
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
        "#seasonDescription": hint,
        "#seasonPicker": seasonPicker
      })[selector] || null;
    }
  };
  const storageValues = new Map([
    ["shukatsu-color-theme", storedTheme ?? null],
    ["shukatsu-season-choice", storedSeasonChoice],
    ["shukatsu-motion-enabled", storedMotionEnabled]
  ]);
  const localStorage = {
    getItem(key) {
      if (getThrows) throw new Error("storage unavailable");
      return storageValues.get(key) ?? null;
    },
    setItem(key, value) {
      if (setThrows) throw new Error("storage unavailable");
      storageValues.set(key, value);
      if (key === "shukatsu-color-theme") storedTheme = value;
      if (key === "shukatsu-season-choice") storedSeasonChoice = value;
      if (key === "shukatsu-motion-enabled") storedMotionEnabled = value;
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
    context, document, meta, handlers, openButton, cancelButton, seasonPicker, form, dialog, toastMessages,
    savedTheme() { return storedTheme; },
    savedSeasonChoice() { return storedSeasonChoice; },
    savedMotionEnabled() { return storedMotionEnabled; },
    clearStorage() { storageValues.clear(); },
    finishDomLoading() { handlers.document.DOMContentLoaded(); },
    setDate(value) { now = new NativeDate(value); },
    refreshOnPageShow() { handlers.window.pageshow(); },
    refreshOnVisibility() { handlers.document.visibilitychange(); }
  };
}

test("選択済みテーマをheadの初期ロード時に反映し、季節データも設定する", () => {
  const h = createHarness({ storedTheme: "skeleton" });
  assert.equal(h.document.documentElement.dataset.theme, "skeleton");
  assert.equal(h.document.documentElement.dataset.season, "winter");
  assert.notEqual(h.meta.content, "#old");
  assert.ok(h.handlers.document.visibilitychange);
  assert.ok(h.handlers.window.pageshow);
  h.finishDomLoading();
  assert.equal(h.openButton.title, "配色を選ぶ（現在はスケルトン）");
});

test("未設定・不正な保存値・localStorage読込不可はseasonalに戻す", () => {
  for (const options of [{}, { storedTheme: "neon" }, { storedTheme: "teal" }, { storedTheme: "lavender" }, { storedTheme: "terracotta" }, { storedTheme: "midnight" }, { storedTheme: "quest-board-invalid" }, { storedTheme: "", getThrows: true }]) {
    const h = createHarness(options);
    assert.equal(h.document.documentElement.dataset.theme, "seasonal");
    assert.equal(h.document.documentElement.dataset.season, "winter");
    assert.notEqual(h.meta.content, "#old");
  }
});

test("手動の季節選択は再読み込みしても保持し、自動に戻すと日付へ追従する", () => {
  const h = createHarness({
    initialDate: "2026-08-31T23:59:00",
    storedTheme: "seasonal",
    storedSeasonChoice: "spring"
  });
  assert.equal(h.document.documentElement.dataset.season, "spring");
  assert.equal(h.document.documentElement.dataset.outfit, "spring");
  h.finishDomLoading();
  h.openButton.dispatch("click");
  assert.equal(h.seasonPicker.hidden, false);
  assert.equal(h.form.elements.seasonChoice.value, "spring");
  h.form.elements.seasonChoice.value = "auto";
  h.form.dispatch("change", { target: { name: "seasonChoice", value: "auto" } });
  assert.equal(h.document.documentElement.dataset.season, "summer");
  assert.equal(h.document.documentElement.dataset.outfit, "summer");
  h.form.elements.seasonChoice.value = "autumn";
  h.form.dispatch("change", { target: { name: "seasonChoice", value: "autumn" } });
  assert.equal(h.document.documentElement.dataset.season, "autumn");
  h.form.dispatch("submit", { preventDefault() {} });
  assert.equal(h.savedSeasonChoice(), "autumn");
  const reloaded = createHarness({ storedTheme: "seasonal", storedSeasonChoice: h.savedSeasonChoice() });
  assert.equal(reloaded.document.documentElement.dataset.season, "autumn");
  reloaded.setDate("2026-12-01T00:01:00");
  reloaded.refreshOnPageShow();
  assert.equal(reloaded.document.documentElement.dataset.season, "autumn");
});

test("seasonal以外は季節選択を隠し、切り替えて戻しても手動季節が使われる", () => {
  const h = createHarness({ storedTheme: "skeleton", storedSeasonChoice: "autumn" });
  assert.equal(h.document.documentElement.dataset.season, "winter");
  assert.equal(h.document.documentElement.dataset.outfit, "skeleton");
  h.finishDomLoading();
  h.openButton.dispatch("click");
  assert.equal(h.seasonPicker.hidden, true);
  h.form.dispatch("change", { target: { name: "theme", value: "seasonal" } });
  assert.equal(h.seasonPicker.hidden, false);
  assert.equal(h.document.documentElement.dataset.season, "autumn");
  assert.equal(h.document.documentElement.dataset.outfit, "autumn");
  h.form.dispatch("change", { target: { name: "theme", value: "cyberpunk" } });
  assert.equal(h.seasonPicker.hidden, true);
  assert.equal(h.document.documentElement.dataset.outfit, "cyberpunk");
  h.cancelButton.dispatch("click");
  assert.equal(h.document.documentElement.dataset.season, "winter");
  assert.equal(h.document.documentElement.dataset.outfit, "skeleton");
});

test("季節選択と動作のプレビューは取消で復元し、Esc相当の閉じる操作でも戻す", () => {
  const h = createHarness({ storedTheme: "seasonal" });
  h.finishDomLoading();
  h.openButton.dispatch("click");
  h.form.elements.seasonChoice.value = "autumn";
  h.form.dispatch("change", { target: { name: "seasonChoice", value: "autumn" } });
  h.form.elements.motionEnabled.checked = false;
  h.form.dispatch("change", { target: { name: "motionEnabled", checked: false } });
  assert.equal(h.document.documentElement.dataset.season, "autumn");
  assert.equal(h.document.documentElement.dataset.motion, "off");
  assert.equal(h.savedSeasonChoice(), "auto");
  assert.equal(h.savedMotionEnabled(), "true");
  h.dialog.close();
  assert.equal(h.document.documentElement.dataset.season, "winter");
  assert.equal(h.document.documentElement.dataset.motion, "on");

  h.openButton.dispatch("click");
  h.form.elements.theme.value = "skeleton";
  h.form.dispatch("change", { target: { name: "theme", value: "skeleton" } });
  assert.equal(h.seasonPicker.hidden, true);
  h.dialog.close();
  assert.equal(h.document.documentElement.dataset.theme, "seasonal");
  assert.equal(h.seasonPicker.hidden, false);
});

test("設定を保存し、別タブの季節・動作変更と自動切替を反映する", () => {
  const h = createHarness({ initialDate: "2026-02-28T23:59:00", storedTheme: "seasonal" });
  h.finishDomLoading();
  h.openButton.dispatch("click");
  h.form.elements.seasonChoice.value = "summer";
  h.form.dispatch("change", { target: { name: "seasonChoice", value: "summer" } });
  h.form.elements.motionEnabled.checked = false;
  h.form.dispatch("change", { target: { name: "motionEnabled", checked: false } });
  h.form.dispatch("submit", { preventDefault() {} });
  assert.equal(h.savedSeasonChoice(), "summer");
  assert.equal(h.savedMotionEnabled(), "false");
  assert.equal(h.document.documentElement.dataset.motion, "off");
  h.handlers.window.storage({ key: "shukatsu-season-choice", newValue: "spring" });
  assert.equal(h.document.documentElement.dataset.season, "spring");
  h.handlers.window.storage({ key: "shukatsu-motion-enabled", newValue: "true" });
  assert.equal(h.document.documentElement.dataset.motion, "on");
  h.handlers.window.storage({ key: "shukatsu-season-choice", newValue: "invalid" });
  assert.equal(h.document.documentElement.dataset.season, "winter");
  h.clearStorage();
  h.handlers.window.storage({ key: null });
  assert.equal(h.document.documentElement.dataset.season, "winter");
  assert.equal(h.document.documentElement.dataset.motion, "on");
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
  const h = createHarness({ initialDate: "2026-08-31T23:59:00", storedTheme: "skeleton" });
  h.setDate("2026-09-01T00:01:00");
  h.refreshOnVisibility();
  assert.equal(h.document.documentElement.dataset.season, "autumn");
  assert.equal(h.document.documentElement.dataset.theme, "skeleton");
});

test("配色選択をプレビューし、閉じると保存済み配色へ戻す", () => {
  const h = createHarness({ storedTheme: "skeleton" });
  h.finishDomLoading();
  h.openButton.dispatch("click");
  assert.equal(h.dialog.opened, true);
  assert.equal(h.form.elements.theme.value, "skeleton");
  h.form.dispatch("change", { target: { name: "other", value: "cyberpunk" } });
  assert.equal(h.document.documentElement.dataset.theme, "skeleton");
  h.form.dispatch("change", { target: { name: "theme", value: "cyberpunk" } });
  assert.equal(h.document.documentElement.dataset.theme, "cyberpunk");
  assert.equal(h.meta.content, "#090d1d");
  assert.equal(h.savedTheme(), "skeleton");
  h.cancelButton.dispatch("click");
  assert.equal(h.document.documentElement.dataset.theme, "skeleton");
  assert.equal(h.meta.content, "#c8edfa");
});

test("フォーム送信で選択テーマを保存し、storageイベントを別タブへ反映する", () => {
  const h = createHarness({ storedTheme: "seasonal" });
  h.finishDomLoading();
  h.openButton.dispatch("click");
  h.form.elements.theme.value = "cyberpunk";
  let prevented = false;
  h.form.dispatch("submit", { preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(h.dialog.opened, false);
  assert.equal(h.document.documentElement.dataset.theme, "cyberpunk");
  assert.equal(h.meta.content, "#090d1d");
  assert.equal(h.savedTheme(), "cyberpunk");
  const reloaded = createHarness({ storedTheme: h.savedTheme() });
  assert.equal(reloaded.document.documentElement.dataset.theme, "cyberpunk");
  h.handlers.window.storage({ key: "shukatsu-color-theme", newValue: "skeleton" });
  assert.equal(h.document.documentElement.dataset.theme, "skeleton");
  assert.equal(h.meta.content, "#c8edfa");
});

test("保存できない環境でもプレビュー配色を維持し、利用者へ知らせる", () => {
  const h = createHarness({ storedTheme: "seasonal", setThrows: true });
  h.finishDomLoading();
  h.openButton.dispatch("click");
  h.form.elements.theme.value = "skeleton";
  h.form.dispatch("submit", { preventDefault() {} });
  assert.equal(h.document.documentElement.dataset.theme, "skeleton");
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
  const additionalCss = fs.readFileSync(require.resolve("../storybook.css"), "utf8");
  const themeBlock = source.match(/const themes = \{([\s\S]*?)\n  \};/u)?.[1];
  assert.ok(themeBlock, "theme map should be declared in season-theme.js");
  const themeIds = Array.from(themeBlock.matchAll(/^\s{4}([a-z]+): \{/gmu), match => match[1]);
  const inputIds = Array.from(html.matchAll(/<input type="radio" name="theme" value="([a-z]+)"/gu), match => match[1]);
  const sampleIds = Array.from(html.matchAll(/data-sample="([a-z]+)"/gu), match => match[1]);
  assert.deepEqual(inputIds.sort(), [...themeIds].sort());
  assert.deepEqual(sampleIds.sort(), [...themeIds].sort());
  for (const id of themeIds.filter(id => id !== "seasonal")) {
    const themeRule = new RegExp(`:root\\[data-theme="${id}"\\], \\[data-sample="${id}"\\]`, "u");
    assert.ok(themeRule.test(css) || themeRule.test(additionalCss), `${id} has its theme colors`);
  }
});

test("新しいテーマもプレビュー・取消・保存・再読み込みで配色を保つ", () => {
  const themeBlock = source.match(/const themes = \{([\s\S]*?)\n  \};/u)?.[1];
  assert.ok(themeBlock, "theme map should be declared in season-theme.js");
  const ids = ["quest", "clockwork", "candy"];
  for (const id of ids) {
    const entry = themeBlock.match(new RegExp(`^    ${id}: \\{ name: "[^"]+", color: "([^"]+)" \\},?$`, "mu"));
    assert.ok(entry, `${id} declares a color and a visible name`);
    const color = entry[1];
    const h = createHarness({ storedTheme: id });
    assert.equal(h.document.documentElement.dataset.theme, id);
    assert.equal(h.document.documentElement.dataset.outfit, id);
    assert.equal(h.meta.content, color);
    h.finishDomLoading();
    h.openButton.dispatch("click");
    assert.equal(h.form.elements.theme.value, id);
    h.form.dispatch("change", { target: { name: "theme", value: "seasonal" } });
    h.form.dispatch("change", { target: { name: "theme", value: id } });
    assert.equal(h.meta.content, color);
    h.cancelButton.dispatch("click");
    assert.equal(h.document.documentElement.dataset.theme, id);

    h.openButton.dispatch("click");
    h.form.elements.theme.value = id;
    h.form.dispatch("submit", { preventDefault() {} });
    const restored = createHarness({ storedTheme: h.savedTheme() });
    assert.equal(restored.document.documentElement.dataset.theme, id);
    assert.equal(restored.document.documentElement.dataset.outfit, id);
    assert.equal(restored.meta.content, color);
  }
});

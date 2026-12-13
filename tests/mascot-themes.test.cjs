"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const themeSource = fs.readFileSync(path.join(root, "season-theme.js"), "utf8");

function createThemeHarness({ initialDate = "2026-02-28T23:59:00", storedTheme = "seasonal" } = {}) {
  let now = new Date(initialDate);
  const listeners = { document: {}, window: {} };
  const filters = Object.fromEntries(["r", "g", "b"].map(channel => [channel, {
    attributes: {},
    setAttribute(name, value) { this.attributes[name] = String(value); }
  }]));
  const meta = { content: "", setAttribute(name, value) { if (name === "content") this.content = value; } };
  function target() {
    return {
      handlers: {},
      addEventListener(name, handler) { this.handlers[name] = handler; },
      dispatch(name, event = {}) { this.handlers[name]?.(event); }
    };
  }
  const openButton = Object.assign(target(), { title: "" });
  const cancelButton = target();
  const form = Object.assign(target(), {
    elements: { theme: { value: "" } },
    querySelector() { return { focus() {} }; }
  });
  const dialog = Object.assign(target(), {
    open: false,
    showModal() { this.open = true; },
    close() { this.open = false; this.dispatch("close"); }
  });
  const document = {
    documentElement: { dataset: {} },
    visibilityState: "visible",
    addEventListener(name, handler) { listeners.document[name] = handler; },
    querySelector(selector) {
      if (selector === 'meta[name="theme-color"]') return meta;
      if (selector === "#openThemeButton") return openButton;
      if (selector === "#themeDialog") return dialog;
      if (selector === "#themeForm") return form;
      if (selector === "#cancelThemeButton") return cancelButton;
      if (selector === "#seasonDescription") return { textContent: "" };
      const match = selector.match(/^#mascot-dye-([rgb])$/u);
      return match ? filters[match[1]] : null;
    }
  };
  const storage = {
    getItem() { return storedTheme; },
    setItem(_key, value) { storedTheme = value; }
  };
  class MutableDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now.getTime()])); }
  }
  const window = {
    document,
    localStorage: storage,
    clearTimeout() {},
    setTimeout() { return 1; },
    addEventListener(name, handler) { listeners.window[name] = handler; }
  };
  const instrumentedSource = themeSource.replace(
    "const validTheme =",
    "global.__testOutfits = outfits;\n  const validTheme ="
  );
  const context = vm.createContext({ window, document, localStorage: storage, Date: MutableDate });
  vm.runInContext(instrumentedSource, context, { filename: "season-theme.js" });
  return {
    context, window, document, filters, openButton, cancelButton, form, dialog,
    setDate(value) { now = new Date(value); },
    refresh() { listeners.window.pageshow(); },
    dispatchStorage(event) { listeners.window.storage(event); },
    finishDomLoading() { listeners.document.DOMContentLoaded(); },
    channelValues(channel) { return filters[channel].attributes.tableValues?.split(" "); }
  };
}

function assertFilterMatchesCurrentOutfit(harness) {
  const outfits = harness.window.__testOutfits;
  const { theme, season } = harness.document.documentElement.dataset;
  const outfitKey = theme === "seasonal" ? season : theme;
  const stops = outfits[outfitKey]?.split(" ");
  assert.ok(stops, `outfit should exist for ${outfitKey}`);
  for (const [channelIndex, channel] of ["r", "g", "b"].entries()) {
    const values = harness.channelValues(channel);
    assert.ok(values, `filter channel ${channel} should be updated`);
    assert.equal(values.length, 9, `${channel} should have nine table values`);
    const expected = stops.map(hex => (parseInt(hex.slice(channelIndex * 2, channelIndex * 2 + 2), 16) / 255).toFixed(4));
    assert.deepEqual(values, expected);
    assert.ok(values.every(value => Number(value) >= 0 && Number(value) <= 1));
  }
}

test("夜景・プリズム・湖畔の背景が存在し、サービスワーカーで先読みされる", () => {
  const worker = fs.readFileSync(path.join(root, "service-worker.js"), "utf8");
  for (const asset of ["district-night.webp", "prism-glass.webp", "lakeside.svg"]) {
    assert.ok(fs.existsSync(path.join(root, "assets", asset)), `${asset} should be present in assets`);
    assert.match(worker, new RegExp(`\\./assets/${asset.replaceAll(".", "\\.")}`, "u"));
  }
});

test("SVG tint filter is attached to the mascot and starts with valid ramps", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const css = fs.readFileSync(path.join(root, "scenes.css"), "utf8");
  assert.match(html, /<filter\b[^>]*\bid="mascot-dye"/u);
  assert.match(css, /filter:\s*url\(["']?#mascot-dye["']?\)/u);
  for (const channel of ["r", "g", "b"]) {
    const element = html.match(new RegExp(`<feFunc${channel.toUpperCase()}\\b[^>]*\\bid="mascot-dye-${channel}"[^>]*>`, "u"))?.[0];
    assert.ok(element, `mascot-dye-${channel} should be an SVG component transfer function`);
    const valuesText = element.match(/\btableValues="([^"]+)"/u)?.[1];
    assert.ok(valuesText, `${channel} should define initial table values`);
    const values = valuesText.trim().split(/\s+/u).map(Number);
    assert.equal(values.length, 2, "the SVG starts with a valid identity ramp before the theme script can find it");
    assert.ok(values.every(value => Number.isFinite(value) && value >= 0 && value <= 1));
  }
});

test("季節配色の変化でマスコット色を切り替える", () => {
  const h = createThemeHarness({ storedTheme: "seasonal" });
  assertFilterMatchesCurrentOutfit(h);
  for (const [date, season] of [
    ["2026-03-01T00:01:00", "spring"],
    ["2026-06-01T00:01:00", "summer"],
    ["2026-09-01T00:01:00", "autumn"],
    ["2026-12-01T00:01:00", "winter"]
  ]) {
    h.setDate(date);
    h.refresh();
    assert.equal(h.document.documentElement.dataset.season, season);
    assertFilterMatchesCurrentOutfit(h);
  }
});

test("すべての固定テーマが対応するマスコット配色を使う", () => {
  const probe = createThemeHarness();
  const seasons = new Set(["spring", "summer", "autumn", "winter"]);
  for (const theme of Object.keys(probe.window.__testOutfits)) {
    if (seasons.has(theme)) continue;
    const h = createThemeHarness({ storedTheme: theme });
    assert.equal(h.document.documentElement.dataset.outfit, theme);
    assertFilterMatchesCurrentOutfit(h);
  }
});

test("テーマをプレビューし、取消で色を戻して固定テーマのまま季節変化にも追従する", () => {
  const h = createThemeHarness({ storedTheme: "teal" });
  h.finishDomLoading();
  assertFilterMatchesCurrentOutfit(h);
  h.openButton.dispatch("click");
  h.form.dispatch("change", { target: { name: "theme", value: "midnight" } });
  assert.equal(h.document.documentElement.dataset.theme, "midnight");
  assertFilterMatchesCurrentOutfit(h);
  h.cancelButton.dispatch("click");
  assert.equal(h.document.documentElement.dataset.theme, "teal");
  assertFilterMatchesCurrentOutfit(h);

  h.setDate("2026-03-01T00:01:00");
  h.refresh();
  assert.equal(h.document.documentElement.dataset.season, "spring");
  assert.equal(h.document.documentElement.dataset.theme, "teal");
  assertFilterMatchesCurrentOutfit(h);
});

test("保存したテーマを別画面へ反映し、テーマ選択を戻したとき色を更新する", () => {
  const h = createThemeHarness({ storedTheme: "seasonal" });
  h.finishDomLoading();
  h.openButton.dispatch("click");
  h.form.dispatch("change", { target: { name: "theme", value: "lavender" } });
  assertFilterMatchesCurrentOutfit(h);
  h.form.elements.theme.value = "lavender";
  h.form.dispatch("submit", { preventDefault() {} });
  assertFilterMatchesCurrentOutfit(h);

  h.dispatchStorage({ key: "shukatsu-color-theme", newValue: "seasonal" });
  assert.equal(h.document.documentElement.dataset.theme, "seasonal");
  assertFilterMatchesCurrentOutfit(h);
});

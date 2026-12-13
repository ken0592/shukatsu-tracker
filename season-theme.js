(function (global) {
  "use strict";

  // Use the device's local date, matching the calendar and mascot.
  function getSeason(date = new Date()) {
    const month = date.getMonth() + 1;
    if (month >= 3 && month <= 5) return "spring";
    if (month >= 6 && month <= 8) return "summer";
    if (month >= 9 && month <= 11) return "autumn";
    return "winter";
  }

  const api = { getSeason };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.SHUKATSU_SEASONS = api;
  const doc = global.document;
  if (!doc) return;

  const key = "shukatsu-color-theme";
  const colors = { spring: "#a33b67", summer: "#087b79", autumn: "#a44924", winter: "#3e63a3" };
  const descriptions = { spring: "春の桜", summer: "夏の新緑", autumn: "秋の紅葉", winter: "冬の雪" };
  const themes = {
    seasonal: { name: "季節に合わせる" },
    skeleton: { name: "スケルトン", color: "#c8edfa" },
    cyberpunk: { name: "サイバーパンク", color: "#090d1d" },
    teal: { name: "青緑とアイボリー", color: "#12645e" },
    lavender: { name: "ラベンダー", color: "#6b50a7" },
    terracotta: { name: "テラコッタ", color: "#a34a33" },
    midnight: { name: "ミッドナイト", color: "#151a22" }
  };
  const validTheme = value => Object.hasOwn(themes, value) ? value : "seasonal";
  let saved = "seasonal";
  try {
    saved = validTheme(global.localStorage.getItem(key));
  } catch {
    // The preview and session selection still work if storage is unavailable.
  }
  let preview = null;
  let timer;

  function applyTheme() {
    const theme = preview ?? saved;
    const season = doc.documentElement.dataset.season;
    doc.documentElement.dataset.theme = theme;
    doc.querySelector('meta[name="theme-color"]')?.setAttribute("content", themes[theme].color || colors[season]);
    const button = doc.querySelector("#openThemeButton");
    if (button) button.title = `配色を選ぶ（現在は${themes[theme].name}）`;
    const hint = doc.querySelector("#seasonDescription");
    if (hint) hint.textContent = `自動切り替え · 今は${descriptions[season]}`;
  }

  function refresh() {
    global.clearTimeout(timer);
    const now = new Date();
    doc.documentElement.dataset.season = getSeason(now);
    applyTheme();
    // Recheck at local midnight, and when a sleeping/hidden page returns.
    if (doc.visibilityState !== "hidden") {
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = global.setTimeout(refresh, midnight - now + 100);
    }
  }
  refresh();
  doc.addEventListener("visibilitychange", refresh);
  global.addEventListener("pageshow", refresh);
  global.addEventListener("storage", event => {
    if (event.key !== key && event.key !== null) return;
    saved = validTheme(event.newValue);
    applyTheme();
  });

  // Apply the saved palette in <head>, then wire up the controls once parsed.
  doc.addEventListener("DOMContentLoaded", () => {
    const open = doc.querySelector("#openThemeButton");
    const dialog = doc.querySelector("#themeDialog");
    const form = doc.querySelector("#themeForm");
    if (!open || !dialog || !form) return;
    applyTheme();
    open.addEventListener("click", () => {
      preview = saved;
      form.elements.theme.value = saved;
      dialog.showModal();
      form.querySelector("input:checked")?.focus();
    });
    form.addEventListener("change", event => {
      if (event.target.name !== "theme") return;
      preview = validTheme(event.target.value);
      applyTheme();
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
      saved = validTheme(form.elements.theme.value);
      try {
        global.localStorage.setItem(key, saved);
      } catch {
        global.showToast?.("配色を保存できないため、この画面を開いている間だけ適用します。");
      }
      dialog.close();
    });
    doc.querySelector("#cancelThemeButton").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => {
      preview = null;
      applyTheme();
    });
  });
})(typeof window !== "undefined" ? window : globalThis);

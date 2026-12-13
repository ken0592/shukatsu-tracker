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
  const seasonKey = "shukatsu-season-choice";
  const motionKey = "shukatsu-motion-enabled";
  const colors = { spring: "#a33b67", summer: "#087b79", autumn: "#a44924", winter: "#3e63a3" };
  const descriptions = { spring: "春の桜", summer: "夏の新緑", autumn: "秋の紅葉", winter: "冬の雪" };
  const themes = {
    seasonal: { name: "季節に合わせる" },
    skeleton: { name: "スケルトン", color: "#c8edfa" },
    cyberpunk: { name: "サイバーパンク", color: "#090d1d" },
    quest: { name: "クエストボード", color: "#244936" },
    clockwork: { name: "時計の中", color: "#101c27" },
    candy: { name: "おかしの国", color: "#ffe2ec" }
  };
  function dressMascot(theme, season) {
    doc.documentElement.dataset.outfit = theme === "seasonal" ? season : theme;
  }
  const validTheme = value => Object.hasOwn(themes, value) ? value : "seasonal";
  const seasons = ["spring", "summer", "autumn", "winter"];
  const validSeasonChoice = value => value === "auto" || seasons.includes(value) ? value : "auto";
  const storedChoice = (storageKey, fallback) => {
    try { return global.localStorage.getItem(storageKey) ?? fallback; }
    catch { return fallback; }
  };
  let saved = validTheme(storedChoice(key, "seasonal"));
  let savedSeasonChoice = validSeasonChoice(storedChoice(seasonKey, "auto"));
  let savedMotionEnabled = storedChoice(motionKey, "true") !== "false";
  let preview = null;
  let previewSeasonChoice = null;
  let previewMotionEnabled = null;
  let timer;

  function applyTheme() {
    const theme = preview ?? saved;
    const seasonChoice = previewSeasonChoice ?? savedSeasonChoice;
    const actualSeason = getSeason();
    const seasonalPreview = seasonChoice === "auto" ? actualSeason : seasonChoice;
    const season = theme === "seasonal" ? seasonalPreview : actualSeason;
    const motionEnabled = previewMotionEnabled ?? savedMotionEnabled;
    doc.documentElement.dataset.theme = theme;
    doc.documentElement.dataset.season = season;
    doc.documentElement.dataset.motion = motionEnabled ? "on" : "off";
    dressMascot(theme, season);
    doc.querySelector('meta[name="theme-color"]')?.setAttribute("content", themes[theme].color || colors[season]);
    const button = doc.querySelector("#openThemeButton");
    if (button) button.title = `配色を選ぶ（現在は${themes[theme].name}）`;
    const hint = doc.querySelector("#seasonDescription");
    if (hint) hint.textContent = seasonChoice === "auto"
      ? `自動切り替え · 今は${descriptions[actualSeason]}`
      : `手動設定 · ${descriptions[seasonalPreview]}`;
    const previewName = doc.querySelector("#themePreviewName");
    if (previewName) previewName.textContent = theme === "seasonal" ? descriptions[season] : themes[theme].name;
    const seasonPicker = doc.querySelector("#seasonPicker");
    if (seasonPicker) seasonPicker.hidden = theme !== "seasonal";
  }

  function refresh() {
    global.clearTimeout(timer);
    const now = new Date();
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
    if (event.key !== key && event.key !== seasonKey && event.key !== motionKey && event.key !== null) return;
    if (event.key === key) saved = validTheme(event.newValue);
    else if (event.key === seasonKey) savedSeasonChoice = validSeasonChoice(event.newValue);
    else if (event.key === motionKey) savedMotionEnabled = event.newValue !== "false";
    else {
      saved = validTheme(storedChoice(key, "seasonal"));
      savedSeasonChoice = validSeasonChoice(storedChoice(seasonKey, "auto"));
      savedMotionEnabled = storedChoice(motionKey, "true") !== "false";
    }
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
      previewSeasonChoice = savedSeasonChoice;
      previewMotionEnabled = savedMotionEnabled;
      form.elements.theme.value = saved;
      form.elements.seasonChoice.value = savedSeasonChoice;
      form.elements.motionEnabled.checked = savedMotionEnabled;
      dialog.showModal();
      form.querySelector("input:checked")?.focus();
    });
    form.addEventListener("change", event => {
      if (event.target.name === "theme") {
        preview = validTheme(event.target.value);
      } else if (event.target.name === "seasonChoice") {
        previewSeasonChoice = validSeasonChoice(event.target.value);
      } else if (event.target.name === "motionEnabled") {
        previewMotionEnabled = Boolean(event.target.checked);
      } else return;
      applyTheme();
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
      saved = validTheme(form.elements.theme.value);
      savedSeasonChoice = validSeasonChoice(form.elements.seasonChoice.value);
      savedMotionEnabled = Boolean(form.elements.motionEnabled.checked);
      preview = null;
      previewSeasonChoice = null;
      previewMotionEnabled = null;
      applyTheme();
      try {
        global.localStorage.setItem(key, saved);
        global.localStorage.setItem(seasonKey, savedSeasonChoice);
        global.localStorage.setItem(motionKey, String(savedMotionEnabled));
      } catch {
        global.showToast?.("設定を保存できないため、この画面を開いている間だけ適用します。");
      }
      dialog.close();
    });
    doc.querySelector("#cancelThemeButton").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => {
      preview = null;
      previewSeasonChoice = null;
      previewMotionEnabled = null;
      applyTheme();
    });
  });
})(typeof window !== "undefined" ? window : globalThis);

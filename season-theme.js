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
  // Nine luminance stops for the fabric, enamel and metallic trim. One SVG
  // filter dresses the live WebGL canvas and the still artwork identically.
  const outfits = {
    spring:     "230f28 571632 901e48 c93b70 f07aa4 ffafc6 f2b068 ffdfae fff9ef",
    summer:     "051f26 07383c 09575a 078174 18b393 5acfb1 e5b75a fff1ac fffff3",
    autumn:     "300c07 6a1806 9e260b d5320c f75512 ff922c fbb535 ffdf61 fffbe9",
    winter:     "0b1c4b 14346c 225491 4170b5 638edc 95c7ff f0c779 ffe1ad fffdf0",
    skeleton:   "101f57 174075 11609d 218ece 4fcde8 95f4fb afb1ff ead5ff ffffff",
    cyberpunk:  "0d0a24 17194b 362379 811398 ee2abe ff73d6 119ed0 2efffc e1fffe",
    teal:       "042425 093b39 065452 08716b 0d9385 43b5a0 d09b52 f4d09a fff6d5",
    lavender:   "210f3e 381758 542c82 8051bc a778de d1adf5 dca5cb ffd4e0 fff5ff",
    terracotta: "300d0a 5a1e11 833522 ab4027 c95d3c e98d62 e8a95f ffda97 ffffdd",
    midnight:   "030a27 101842 242e64 394d93 506fbd 6799e9 9cc4f3 a4e6ff f1faff"
  };
  let lastOutfit;

  function dressMascot(palette) {
    if (lastOutfit === palette) return;
    const ramps = ["r", "g", "b"].map(channel => doc.querySelector("#mascot-dye-" + channel));
    // During the first pass in <head> the inline SVG has not been parsed yet.
    if (ramps.some(ramp => !ramp)) return;
    const stops = outfits[palette].split(" ");
    ramps.forEach((ramp, channel) => {
      const start = channel * 2;
      const values = stops.map(hex => (parseInt(hex.slice(start, start + 2), 16) / 255).toFixed(4));
      ramp.setAttribute("tableValues", values.join(" "));
    });
    lastOutfit = palette;
    doc.documentElement.dataset.outfit = palette;
  }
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
    dressMascot(theme === "seasonal" ? season : theme);
    doc.querySelector('meta[name="theme-color"]')?.setAttribute("content", themes[theme].color || colors[season]);
    const button = doc.querySelector("#openThemeButton");
    if (button) button.title = `配色を選ぶ（現在は${themes[theme].name}）`;
    const hint = doc.querySelector("#seasonDescription");
    if (hint) hint.textContent = `自動切り替え · 今は${descriptions[season]}`;
    const previewName = doc.querySelector("#themePreviewName");
    if (previewName) previewName.textContent = theme === "seasonal" ? descriptions[season] : themes[theme].name;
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

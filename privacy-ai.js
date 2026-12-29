(function (root) {
  "use strict";

  const key = "shukatsu-ai-transmission-enabled-v1";
  const eventName = "shukatsu-ai-privacy";
  let fallback = false;
  let memoryOnly = false;

  function enabled() {
    if (memoryOnly) return fallback;
    try {
      const value = root.localStorage.getItem(key);
      return value === null || value === "true";
    } catch {
      return fallback;
    }
  }

  function notify() {
    root.dispatchEvent(new root.Event(eventName));
  }

  function setEnabled(value) {
    if (typeof value !== "boolean") throw new TypeError("AI送信の設定を確認してください。");
    fallback = value;
    try {
      root.localStorage.setItem(key, String(value));
      memoryOnly = false;
    } catch {
      // If storage is unavailable, keep the current page's choice in memory.
      memoryOnly = true;
    }
    notify();
    return enabled();
  }

  root.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) {
      memoryOnly = false;
      notify();
    }
  });
  root.SHUKATSU_AI_PRIVACY = { enabled, setEnabled, persistent: () => !memoryOnly };
})(window);

(function (global) {
  "use strict";
  const prefix = "shukatsu-tracker-es-draft:v1:";
  const keyFor = (owner, target) => owner && target
    ? prefix + encodeURIComponent(owner) + ":" + encodeURIComponent(target) : "";

  function createController({ storage = () => global.localStorage, delay = 350 } = {}) {
    let active = null;
    function read(key) {
      try {
        const record = JSON.parse(storage().getItem(key) || "null");
        return record?.version === 1 && record.data && typeof record.data === "object" ? record : null;
      } catch { return null; }
    }
    function remove(key) {
      try { storage().removeItem(key); return true; } catch { return false; }
    }
    function status(message) {
      if (active?.status) active.status.textContent = message;
    }
    function flush() {
      if (!active) return false;
      if (active.timer) { clearTimeout(active.timer); active.timer = null; }
      if (active.pending) return false;
      let data;
      try { data = active.capture(); } catch { return false; }
      const serialized = JSON.stringify(data);
      if (serialized === active.baseline) {
        if (active.written) remove(active.key);
        active.written = false;
        active.last = "";
        if (active.dirty) status("下書きの対象に変更はありません");
        return true;
      }
      if (serialized === active.last) return true;
      try {
        storage().setItem(active.key, JSON.stringify({ version: 1, revision: active.revision, time: Date.now(), data }));
        active.last = serialized;
        active.written = true;
        status("下書きをこの端末に保存しました");
        return true;
      } catch {
        status("下書きを保存できません。編集中の内容は画面に残っています");
        return false;
      }
    }
    function schedule() {
      if (!active) return;
      if (active.pending) {
        status("以前の下書きがあります。復元または破棄を選ぶまで、新しい入力は自動保存されません。");
        return;
      }
      active.dirty = true;
      if (active.timer) clearTimeout(active.timer);
      active.timer = setTimeout(flush, delay);
    }
    function onStructure(event) {
      if (event.target?.closest?.(
        "#addEsItemButton, [data-es-add-variant], [data-es-delete-variant], [data-es-delete], [data-es-insert-template], [data-es-variant-tab], [data-es-reorder]"
      )) schedule();
    }
    function onVisibility() {
      if (global.document?.hidden && active?.timer) flush();
    }
    function stop({ saved = false } = {}) {
      if (!active) return;
      const current = active;
      if (saved) {
        if (current.timer) clearTimeout(current.timer);
        if (!current.pending) remove(current.key);
      } else flush();
      current.form.removeEventListener("input", schedule);
      current.form.removeEventListener("change", schedule);
      current.form.removeEventListener("click", onStructure);
      current.form.removeEventListener("pointerup", onStructure);
      global.removeEventListener?.("pagehide", flush);
      global.document?.removeEventListener?.("visibilitychange", onVisibility);
      current.panel.remove();
      active = null;
    }
    function start({ owner, target, revision = "", form, capture, restore }) {
      stop();
      const key = keyFor(owner, target);
      if (!key || !form) return;
      const baseline = JSON.stringify(capture());
      const prior = read(key);
      const panel = form.ownerDocument.createElement("div");
      panel.className = "es-draft-panel";
      const info = form.ownerDocument.createElement("p");
      info.className = "es-draft-status";
      info.setAttribute("role", "status");
      panel.append(info);
      const current = active = { key, revision, form, capture, restore, baseline, panel, status: info, pending: Boolean(prior), written: false, last: "", timer: null };
      if (prior) {
        info.textContent = prior.revision && revision && prior.revision !== revision
          ? "下書きがあります。元の情報は下書き作成後に更新されています。復元前に内容を確認してください。"
          : "この端末に保存した下書きがあります。";
        const actions = form.ownerDocument.createElement("div");
        actions.className = "es-draft-actions";
        const button = (label, action) => {
          const el = form.ownerDocument.createElement("button");
          el.type = "button";
          el.className = "secondary-button small-button";
          el.textContent = label;
          el.addEventListener("click", action);
          actions.append(el);
        };
        button("下書きを復元", () => {
          if (active !== current) return;
          if (JSON.stringify(capture()) !== baseline && !global.confirm("現在の入力を下書きで置き換えますか？")) return;
          try {
            restore(prior.data);
            current.pending = false;
            current.written = true;
            current.last = "";
            actions.remove();
            flush();
            form.querySelector("textarea:not([readonly]), [data-es-question]")?.focus();
          } catch { status("下書きを復元できませんでした"); }
        });
        button("下書きを破棄", () => {
          if (active !== current || !global.confirm("この端末の下書きを破棄しますか？")) return;
          if (!remove(key)) { status("下書きを破棄できませんでした"); return; }
          current.pending = false;
          actions.remove();
          status("入力内容の下書き保存を開始します");
          schedule();
        });
        panel.append(actions);
      } else info.textContent = "ES・メモの下書きはこのブラウザーに自動保存されます";
      const heading = form.querySelector(".form-heading");
      if (heading) heading.after(panel);
      else form.prepend(panel);
      form.addEventListener("input", schedule);
      form.addEventListener("change", schedule);
      form.addEventListener("click", onStructure);
      form.addEventListener("pointerup", onStructure);
      global.addEventListener?.("pagehide", flush);
      global.document?.addEventListener?.("visibilitychange", onVisibility);
    }
    return { start, stop, flush, schedule };
  }
  const api = { createController, keyFor, detail: createController(), entry: createController() };
  global.SHUKATSU_ES_DRAFTS = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

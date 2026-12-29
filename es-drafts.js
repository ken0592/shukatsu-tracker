(function (global) {
  "use strict";
  const prefix = "shukatsu-tracker-es-draft:v1:";
  const ownerPrefix = owner => prefix + encodeURIComponent(owner) + ":";
  const keyFor = (owner, target) => owner && target
    ? ownerPrefix(owner) + encodeURIComponent(target) : "";

  function preview(record) {
    const data = record.data;
    const lines = [data.companyName, data.esContent];
    if (Array.isArray(data.items)) for (const item of data.items) {
      lines.push(item?.question);
      if (Array.isArray(item?.variants)) for (const variant of item.variants) {
        lines.push(variant?.label, variant?.answer);
      }
    }
    lines.push(data.memo, data.interviewNotes);
    return lines.filter(Boolean).join("\n") || "ES・メモの本文はありません";
  }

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
    function fingerprint(record) { return JSON.stringify(record || null); }
    function publish(current, record) {
      if (!current.sync) return;
      current.mutating = true;
      try { current.sync.draftChanged(current.target, record); }
      catch { /* The local draft remains available if sync cannot be reached. */ }
      finally { current.mutating = false; }
    }
    function syncMessage(current) {
      const state = current.sync?.status(current.target);
      return {
        pending: "下書きをこの端末に保存しました。Supabaseと同期中です。",
        synced: "下書きをSupabaseと同期しました。",
        offline: "この端末に保存しました。接続後に同期します。",
        conflict: "別の端末の下書きと競合しています。残す下書きを選んでください。"
      }[state] || "下書きをこの端末に保存しました";
    }
    function flush() {
      if (!active) return false;
      if (active.timer) { clearTimeout(active.timer); active.timer = null; }
      if (active.sync?.conflict(active.target)) {
        renderActions(active);
        return false;
      }
      if (active.pending) return false;
      let data;
      try { data = active.capture(); } catch { return false; }
      const serialized = JSON.stringify(data);
      if (serialized === active.baseline) {
        if (active.written) {
          // Do not remove a draft that arrived from another tab or device.
          if (fingerprint(read(active.key)) !== active.recordFingerprint) {
            refreshExternal(active);
            return false;
          }
          if (!remove(active.key)) {
            status("下書きを削除できませんでした");
            return false;
          }
          active.recordFingerprint = fingerprint(null);
          publish(active, null);
        }
        active.written = false;
        active.last = "";
        if (active.dirty) status("下書きの対象に変更はありません");
        return true;
      }
      if (serialized === active.last) return true;
      if (fingerprint(read(active.key)) !== active.recordFingerprint) {
        refreshExternal(active);
        return false;
      }
      try {
        const record = { version: 1, revision: active.revision, time: Date.now(), data };
        storage().setItem(active.key, JSON.stringify(record));
        active.recordFingerprint = fingerprint(record);
        active.last = serialized;
        active.written = true;
        publish(active, record);
        status(syncMessage(active));
        if (active.sync?.conflict(active.target)) renderActions(active);
        return true;
      } catch {
        status("下書きを保存できません。編集中の内容は画面に残っています");
        return false;
      }
    }
    function schedule() {
      if (!active) return;
      if (active.sync?.conflict(active.target)) {
        renderActions(active);
        return;
      }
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
    function refreshExternal(current) {
      if (active !== current) return;
      const record = read(current.key);
      const changed = fingerprint(record) !== current.recordFingerprint;
      if (changed) {
        if (current.timer) { clearTimeout(current.timer); current.timer = null; }
        current.recordFingerprint = fingerprint(record);
        // Leave the form untouched until the user chooses which draft to use.
        current.pending = Boolean(record) || current.written || current.dirty;
        current.written = false;
        current.last = "";
        current.external = true;
      }
      renderActions(current);
    }
    function renderActions(current) {
      if (active !== current) return;
      current.actions?.remove();
      current.actions = null;
      const record = read(current.key);
      const conflict = current.sync?.conflict(current.target);
      const syncState = current.sync?.status(current.target);
      const actions = current.form.ownerDocument.createElement("div");
      actions.className = "es-draft-actions";
      const button = (label, action) => {
        const el = current.form.ownerDocument.createElement("button");
        el.type = "button";
        el.className = "secondary-button small-button";
        el.textContent = label;
        el.addEventListener("click", action);
        actions.append(el);
      };
      const finish = () => {
        current.actions?.remove();
        current.actions = null;
      };
      if (conflict) {
        status("別の端末の下書きと競合しています。残す下書きを選んでください。");
        for (const [choice, label] of [["local", record ? "この端末の下書きを残す" : "この端末での削除を反映"],
          ["remote", conflict.remote ? "同期先の下書きを使う" : "同期先での削除を反映"]]) {
          button(label, () => {
            if (active !== current || conflict !== current.sync.conflict(current.target)
              || fingerprint(read(current.key)) !== current.recordFingerprint) return refreshExternal(current);
            const chosen = choice === "local" ? record : conflict.remote;
            if (!global.confirm(chosen ? label + "ことで、もう一方の内容を置き換えますか？"
              : "この下書きをすべての端末から削除しますか？")) return;
            current.mutating = true;
            try {
              current.sync.resolve(current.target, choice);
              refreshExternal(current);
            } catch { status("競合を解決できませんでした"); }
            finally { current.mutating = false; }
          });
        }
        for (const [label, value] of [["この端末", record], ["同期先", conflict.remote]]) {
          if (!value) continue;
          const details = current.form.ownerDocument.createElement("details");
          const summary = current.form.ownerDocument.createElement("summary");
          const content = current.form.ownerDocument.createElement("div");
          details.className = "es-draft-preview";
          summary.textContent = label + "の下書きを確認" + (value.time ? "　" + new Date(value.time).toLocaleString("ja-JP") : "");
          content.textContent = preview(value);
          details.append(summary);
          details.append(content);
          actions.append(details);
        }
      } else if (current.pending && record) {
        status(record.revision && current.revision && record.revision !== current.revision
          ? "下書きがあります。元の情報は下書き作成後に更新されています。復元前に内容を確認してください。"
          : syncState === "synced" ? "同期した下書きがあります。" : "この端末に保存した下書きがあります。");
        button("下書きを復元", () => {
          if (active !== current) return;
          const latest = read(current.key);
          if (fingerprint(latest) !== current.recordFingerprint) { refreshExternal(current); return; }
          if (JSON.stringify(current.capture()) !== current.baseline && !global.confirm("現在の入力を下書きで置き換えますか？")) return;
          try {
            current.restore(latest.data);
            current.pending = false;
            current.written = true;
            current.last = JSON.stringify(current.capture());
            current.external = false;
            finish();
            status(syncState === "synced" ? "同期した下書きを復元しました。" : "下書きを復元しました。");
            current.form.querySelector("textarea:not([readonly]), [data-es-question]")?.focus();
          } catch { status("下書きを復元できませんでした"); }
        });
        button("下書きを破棄", () => {
          if (active !== current || !global.confirm(current.sync
            ? "この下書きをすべての端末から破棄しますか？" : "保存した下書きを破棄しますか？")) return;
          if (fingerprint(read(current.key)) !== current.recordFingerprint) { refreshExternal(current); return; }
          if (!remove(current.key)) { status("下書きを破棄できませんでした"); return; }
          current.recordFingerprint = fingerprint(null);
          current.pending = false;
          current.written = false;
          current.last = "";
          current.external = false;
          publish(current, null);
          finish();
          status("入力内容の下書き保存を開始します");
          schedule();
        });
      } else if (current.pending && current.external) {
        status("別の端末で下書きが削除されました。現在の入力をどうするか選んでください。");
        button("現在の入力を下書きに保存", () => {
          if (active !== current || !global.confirm("現在の入力を新しい下書きとして保存しますか？")) return;
          current.pending = false;
          current.external = false;
          current.last = "";
          finish();
          flush();
        });
        button("同期した削除を受け入れる", () => {
          if (active !== current || !global.confirm("現在の入力の自動保存を停止しますか？")) return;
          current.pending = false;
          current.external = false;
          current.last = JSON.stringify(current.capture());
          finish();
          status("下書きの削除を反映しました。");
        });
      } else if (syncState === "offline" || syncState === "pending") {
        status(record ? syncMessage(current) : syncState === "pending"
          ? "下書きを同期中です。" : "下書きを同期できません。接続後に再試行します。");
      } else if (syncState === "synced") {
        status(record ? syncMessage(current) : "ES・メモの下書きは同じアカウントの端末間で同期されます。");
      } else {
        status("ES・メモの下書きはこのブラウザーに自動保存されます");
      }
      if (actions.children.length) {
        current.actions = actions;
        current.panel.append(actions);
      }
    }
    function stop({ saved = false } = {}) {
      if (!active) return;
      const current = active;
      if (saved) {
        if (current.timer) clearTimeout(current.timer);
        if (!current.pending && current.recordFingerprint !== fingerprint(null) && !current.sync?.conflict(current.target)
          && fingerprint(read(current.key)) === current.recordFingerprint && remove(current.key)) {
          current.recordFingerprint = fingerprint(null);
          publish(current, null);
        }
      } else flush();
      current.unsubscribe?.();
      current.form.removeEventListener("input", schedule);
      current.form.removeEventListener("change", schedule);
      current.form.removeEventListener("click", onStructure);
      current.form.removeEventListener("pointerup", onStructure);
      global.removeEventListener?.("pagehide", flush);
      global.document?.removeEventListener?.("visibilitychange", onVisibility);
      current.panel.remove();
      active = null;
    }
    function start({ owner, target, revision = "", form, capture, restore, sync = null }) {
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
      const current = active = { key, target, sync, revision, form, capture, restore, baseline, panel, status: info,
        pending: Boolean(prior), written: false, last: "", timer: null, recordFingerprint: fingerprint(prior) };
      renderActions(current);
      if (sync) current.unsubscribe = sync.subscribe(target, () => {
        if (active === current && !current.mutating) refreshExternal(current);
      });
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
  const api = { createController, keyFor, ownerPrefix, detail: createController(), entry: createController() };
  global.SHUKATSU_ES_DRAFTS = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

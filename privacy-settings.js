(function (root) {
  "use strict";
  const base = "shukatsu-tracker-";
  const pinPrefix = base + "company-pin:";

  // Only per-account caches belong here. Never clear origin-wide storage,
  // shared preferences, Supabase auth keys or local-mode collections.
  function snapshot(storage, id, eraseNote) {
    if (!id || !/^[a-zA-Z0-9_-]+$/u.test(id)) throw Error("Invalid account");
    const owner = "cloud:" + id, encoded = encodeURIComponent(owner);
    const exact = new Set(["quick", "usage", "order", "sort-view", "archive"]
      .map(type => base + "company-" + type + ":" + encoded));
    if (eraseNote) exact.add(base + "scratchpad:user:" + id);
    const records = new Map();
    for (let i = 0; i < storage.length; i++) {
      const name = storage.key(i);
      if (!name) continue;
      if (name.startsWith(pinPrefix)) {
        let pair;
        try { pair = JSON.parse(name.slice(pinPrefix.length)); } catch { continue; }
        if (!Array.isArray(pair) || ![id, owner].includes(pair[0])) continue;
      } else if (!exact.has(name) && !name.startsWith(base + "es-draft:v1:" + encoded + ":")
        && !name.startsWith(base + "personal:v1:" + owner + ":")) continue;
      const raw = storage.getItem(name);
      if (name === base + "company-order:" + encoded && JSON.parse(raw)?.pending) throw Error("Pending layout");
      if (name === base + "company-archive:" + encoded && JSON.parse(raw)?.dirty?.length) throw Error("Pending archive");
      records.set(name, raw);
    }
    return records;
  }

  function unchanged(before, after) {
    if (before.size !== after.size) return false;
    for (const [key, value] of before) if (after.get(key) !== value) return false;
    return true;
  }

  function mount({ client, personal, syncForLogout, canClear, notify }) {
    const doc = root.document;
    const byId = id => doc.getElementById(id);
    const dialog = byId("privacySettings"), ai = byId("privacyAi");
    const erase = byId("privacyErase"), note = byId("privacyEraseNote"), status = byId("privacyNotice");
    const policy = root.SHUKATSU_AI_PRIVACY;
    let scope = null, busy = false;
    function message(text = "", error = false) {
      status.textContent = text;
      status.hidden = !text;
      status.dataset.error = String(error);
    }
    function renderAi() {
      ai.checked = Boolean(policy?.enabled());
      ai.disabled = !policy;
      byId("iconAiHint").hidden = !ai.checked;
      byId("iconAiOff").hidden = ai.checked;
    }
    renderAi();
    root.addEventListener("shukatsu-ai-privacy", renderAi);
    ai.addEventListener("change", () => {
      const on = policy.setEnabled(ai.checked);
      if (!policy.persistent()) message("ブラウザに設定を保存できません。今のページでのみ有効です。", true);
      else message(on ? "AIへの送信を許可しました。" : "AIへの送信を停止しました。");
    });
    function setScope(user) {
      const id = user || null;
      if ((scope?.id || null) === id) return;
      scope = id ? { id } : null;
      note.checked = false;
      message();
      if (dialog.open) dialog.close();
      for (const section of dialog.querySelectorAll("[data-cloud-privacy]")) section.hidden = !scope;
    }
    byId("openPrivacy").addEventListener("click", () => {
      byId("moreActions").open = false;
      renderAi();
      message();
      note.checked = false;
      dialog.showModal();
    });
    byId("closePrivacy").addEventListener("click", () => dialog.close());
    dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
    erase.addEventListener("click", async () => {
      const token = scope, eraseNote = note.checked;
      if (!token || busy) return;
      if (!root.confirm("このブラウザのログイン中のアカウントの保存データを消してログアウトしますか？"
        + (eraseNote ? "\n自由メモも完全に削除します。復元できません。" : "\n自由メモは残します。")
        + "\nクラウドのデータと他の端末のログインはそのままです。")) return;
      busy = erase.disabled = note.disabled = byId("closePrivacy").disabled = true;
      message("同期と下書きの保存状態を確認しています…");
      const { id } = token, owner = "cloud:" + id;
      let signingOut = false;
      try {
        await syncForLogout();
        if (scope !== token) return;
        const store = root.localStorage;
        const records = snapshot(store, id, eraseNote);
        if (!await personal.canClear(owner, records) || scope !== token || !canClear(owner)
          || !unchanged(records, snapshot(store, id, eraseNote))) {
          if (scope === token) message("未同期のデータまたは編集中の項目があるため消去していません。保存と同期を確認してから再試行してください。", true);
          return;
        }
        signingOut = true;
        const { error } = await client.auth.signOut({ scope: "local" });
        if (error || scope !== null || !unchanged(records, snapshot(store, id, eraseNote))) {
          throw Error("Session or data changed");
        }
        for (const [key, raw] of records) {
          if (store.getItem(key) !== raw) throw Error("Concurrent write");
          store.removeItem(key);
        }
        if (snapshot(store, id, eraseNote).size) throw Error("New data");
        root.location.reload();
      } catch {
        if (!signingOut && scope !== token) return;
        const warning = signingOut
          ? "ログアウトまたは消去が完了していません。通信状態と他のタブでの編集を確認してください。"
          : "同期を確認できなかったため消去していません。接続と保存状態を確認してください。";
        if (scope === token && dialog.open) message(warning, true);
        else notify(warning);
      } finally {
        busy = erase.disabled = note.disabled = byId("closePrivacy").disabled = false;
      }
    });
    return { setScope };
  }

  const api = { mount, snapshot, unchanged };
  root.SHUKATSU_PRIVACY = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

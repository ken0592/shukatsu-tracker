(function (global) {
  "use strict";

  const prefix = "shukatsu-tracker-company-quick:";
  const validId = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,120}$/u.test(value);
  const keys = ["filter", "statusFilter", "deadlineFilter", "priorityFilter"];
  const choices = {
    filter: ["all", "夏インターン", "秋インターン", "冬インターン", "早期選考", "本選考", "インターン"],
    statusFilter: ["all", "active", "finished", "offer", "rejected", "気になる", "応募済み", "選考中", "採用", "不採用", "辞退"],
    deadlineFilter: ["all", "today", "within7", "within14", "overdue", "hasDeadline", "none"],
    priorityFilter: ["all", "最優先", "高", "中", "低", "未定"]
  };
  function storageKey(owner) {
    if (typeof owner !== "string" || !(owner === "local" || /^cloud:[a-zA-Z0-9_-]+$/u.test(owner))) return "";
    return prefix + encodeURIComponent(owner);
  }
  function filters(source = {}, includeSearch = true) {
    if (!source || typeof source !== "object") source = {};
    const result = {};
    for (const key of keys) result[key] = choices[key].includes(source[key]) ? source[key] : "all";
    result.searchQuery = includeSearch ? String(source.searchQuery || "").slice(0, 200) : "";
    result.searchNamesOnly = Boolean(result.searchQuery && source.searchNamesOnly);
    return result;
  }
  function normalize(value) {
    const recent = Array.isArray(value?.recent) ? [...new Set(value.recent.filter(validId))].slice(0, 8) : [];
    const favorites = [];
    if (Array.isArray(value?.favorites)) for (const item of value.favorites) {
      const name = typeof item?.name === "string" ? item.name.trim().slice(0, 30) : "";
      if (!name || favorites.some(f => f.name === name) || !item.filters || typeof item.filters !== "object") continue;
      favorites.push({ name, filters: filters(item.filters) });
      if (favorites.length === 8) break;
    }
    return { recent, favorites };
  }
  function read(storage, owner) {
    const key = storageKey(owner);
    if (!key) return normalize(null);
    try { return normalize(JSON.parse(storage.getItem(key) || "{}")); } catch { return normalize(null); }
  }
  function write(storage, owner, value) {
    const key = storageKey(owner);
    if (!key) return false;
    try { storage.setItem(key, JSON.stringify(normalize(value))); return true; } catch { return false; }
  }
  function record(storage, owner, id) {
    if (!validId(id)) return false;
    const value = read(storage, owner);
    if (value.recent[0] === id) return false;
    value.recent = [id, ...value.recent.filter(item => item !== id)].slice(0, 8);
    return write(storage, owner, value);
  }
  function saveFavorite(storage, owner, name, source, includeSearch, replace = false) {
    name = String(name || "").trim().slice(0, 30);
    if (!name) return false;
    const value = read(storage, owner);
    const index = value.favorites.findIndex(item => item.name === name);
    if (index >= 0 && !replace || index < 0 && value.favorites.length >= 8) return false;
    const item = { name, filters: filters(source, includeSearch) };
    if (index < 0) value.favorites.push(item);
    else value.favorites[index] = item;
    return write(storage, owner, value);
  }
  function removeFavorite(storage, owner, name) {
    const value = read(storage, owner);
    value.favorites = value.favorites.filter(item => item.name !== name);
    return write(storage, owner, value);
  }
  function clearRecent(storage, owner) {
    const value = read(storage, owner);
    value.recent = [];
    return write(storage, owner, value);
  }

  function mount({ root, storage, context, apply, open, notify, syncStore }) {
    const find = selector => root.querySelector("[data-quick-" + selector + "]");
    const recent = find("recent"), recentNote = find("recent-note"), clear = find("clear-recent");
    const favorite = find("favorite"), use = find("apply"), remove = find("delete");
    const form = find("form"), name = find("name"), include = find("include-search");
    let syncNote = null;
    if (syncStore) {
      syncNote = root.ownerDocument.createElement("p");
      syncNote.className = "company-quick-sync";
      syncNote.setAttribute("role", "status");
      root.querySelector(".company-quick-body")?.prepend(syncNote);
    }
    function syncStatus(ctx) {
      return ctx.owner?.startsWith("cloud:") ? syncStore?.status("quick") || "local" : "local";
    }
    function changed(ctx, before) {
      if (ctx.owner.startsWith("cloud:")) syncStore?.quickChanged(before, read(storage, ctx.owner));
    }
    function updateSyncNote(ctx) {
      if (!syncNote) return;
      const status = syncStatus(ctx);
      const messages = {
        local: "履歴とお気に入りはこのブラウザーに保存されます。",
        pending: "履歴とお気に入りを同期しています。",
        synced: "履歴とお気に入りは同じアカウントの端末間で同期されます。",
        offline: "同期できていません。このブラウザーに保存し、接続後に再試行します。",
        conflict: "別の端末でも変更されています。同期の競合を解決してください。"
      };
      syncNote.textContent = messages[status] || messages.local;
      syncNote.dataset.status = status;
      syncNote.hidden = false;
      const blocked = status === "conflict";
      for (const control of [name, include, ...form.querySelectorAll("button")]) control.disabled = blocked;
      if (blocked && typeof syncStore?.resolveQuick === "function") {
        const local = read(storage, ctx.owner);
        const remote = syncStore.quickConflict?.();
        const description = root.ownerDocument.createElement("span");
        const describe = value => normalize(value).favorites.map(({ name, filters: f }) => {
          const parts = keys.filter(key => f[key] !== "all").map(key => f[key]);
          if (f.searchQuery) parts.push("検索語 " + f.searchQuery + (f.searchNamesOnly ? "（企業名のみ）" : ""));
          return name + (parts.length ? "（" + parts.join("・") + "）" : "（指定なし）");
        }).join("、") || "なし";
        description.textContent = "この端末のお気に入り " + describe(local) + " / 別の端末のお気に入り " + describe(remote);
        syncNote.append(description);
        for (const [label, choice] of [["この端末を使う", "local"], ["別の端末の内容を使う", "remote"]]) {
          const button = root.ownerDocument.createElement("button");
          button.type = "button";
          button.textContent = label;
          button.addEventListener("click", () => {
            if (active() && global.confirm("選んだ内容で履歴とお気に入りを全端末に同期しますか？")) {
              syncStore.resolveQuick(choice);
              refresh();
            }
          });
          syncNote.append(" ", button);
        }
      }
    }
    let lastOwner = "", signature = "", lastEntries = null, lastArchive = null, lastLearning = null;

    function sync() {
      const ctx = context();
      root.hidden = !ctx.owner || ctx.blocked;
      if (ctx.owner !== lastOwner) {
        lastOwner = ctx.owner;
        signature = "";
        root.open = false;
        name.value = "";
        include.checked = false;
        favorite.replaceChildren();
        recent.replaceChildren();
      }
      if (ctx.blocked) root.open = false;
      if (root.hidden || !root.open) return;
      updateSyncNote(ctx);
      const learning = ctx.learning;
      if (ctx.entries === lastEntries && ctx.archived === lastArchive && learning === lastLearning && signature) return;
      lastEntries = ctx.entries;
      lastArchive = ctx.archived;
      lastLearning = learning;
      const data = read(storage, ctx.owner);
      const byId = new Map(ctx.entries.filter(entry => !entry.deletedAt && !ctx.archived.has(entry.id)).map(entry => [entry.id, entry]));
      const seen = new Set();
      const rows = [];
      if (learning) for (const id of data.recent) {
        const entry = byId.get(id);
        if (!entry) continue;
        const key = ctx.companyKey(entry);
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push([id, entry.companyName]);
      }
      const next = JSON.stringify([ctx.owner, learning, rows, data.favorites, syncStatus(ctx)]);
      if (next === signature) return;
      signature = next;
      recent.replaceChildren();
      for (const [id, title] of rows) {
        const button = root.ownerDocument.createElement("button");
        button.type = "button";
        button.textContent = title;
        button.dataset.quickOpen = id;
        recent.append(button);
      }
      recentNote.textContent = !learning ? "利用頻度の学習を停止中です。" : rows.length ? "最近操作した企業です。" : "企業を開くとここに表示されます。";
      clear.disabled = !data.recent.length || syncStatus(ctx) === "conflict";
      const selected = favorite.value;
      favorite.replaceChildren();
      const placeholder = root.ownerDocument.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "条件を選択";
      favorite.append(placeholder);
      for (const item of data.favorites) {
        const option = root.ownerDocument.createElement("option");
        option.value = option.textContent = item.name;
        favorite.append(option);
      }
      favorite.value = data.favorites.some(item => item.name === selected) ? selected : "";
      updateButtons();
    }
    function updateButtons() {
      const ctx = context();
      use.disabled = !favorite.value;
      remove.disabled = !favorite.value || syncStatus(ctx) === "conflict";
    }
    function refresh() { signature = ""; sync(); }
    function active() {
      const ctx = context();
      return ctx.owner && !ctx.blocked && ctx.owner === lastOwner ? ctx : null;
    }
    root.addEventListener("toggle", sync);
    favorite.addEventListener("change", updateButtons);
    recent.addEventListener("click", event => {
      const id = event.target.closest("[data-quick-open]")?.dataset.quickOpen;
      const ctx = active();
      if (ctx?.learning && id && ctx.entries.some(entry => entry.id === id && !entry.deletedAt && !ctx.archived.has(id))) open(id);
    });
    clear.addEventListener("click", () => {
      const ctx = active();
      if (!ctx || syncStatus(ctx) === "conflict" || !global.confirm(ctx.owner.startsWith("cloud:")
        ? "同期される最近触った企業の履歴をすべての端末から消しますか？"
        : "このブラウザーの最近触った企業の履歴を消しますか？")) return;
      const before = read(storage, ctx.owner);
      if (!clearRecent(storage, ctx.owner)) return notify("履歴を消去できませんでした。");
      changed(ctx, before);
      refresh();
      notify("履歴を消去しました。");
    });
    use.addEventListener("click", () => {
      const ctx = active();
      if (!ctx) return;
      const item = read(storage, ctx.owner).favorites.find(item => item.name === favorite.value);
      if (item) { apply(item.filters); notify("お気に入り条件を適用しました。"); }
    });
    remove.addEventListener("click", () => {
      const ctx = active(), selected = favorite.value;
      if (!ctx || !selected || syncStatus(ctx) === "conflict" || !global.confirm(ctx.owner.startsWith("cloud:")
        ? "このお気に入り条件をすべての端末から削除しますか？"
        : "このお気に入り条件を削除しますか？")) return;
      const before = read(storage, ctx.owner);
      if (!removeFavorite(storage, ctx.owner, selected)) return notify("お気に入りを削除できませんでした。");
      changed(ctx, before);
      refresh();
      notify("お気に入りを削除しました。");
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
      const ctx = active(), title = name.value.trim();
      if (!ctx || !title || syncStatus(ctx) === "conflict") return;
      const before = read(storage, ctx.owner);
      const existing = read(storage, ctx.owner).favorites.some(item => item.name === title);
      if (existing && !global.confirm("同じ名前のお気に入りを現在の条件で上書きしますか？")) return;
      if (!saveFavorite(storage, ctx.owner, title, ctx.filters, include.checked, existing)) return notify("保存できませんでした。お気に入りは8件までです。");
      changed(ctx, before);
      name.value = "";
      include.checked = false;
      refresh();
      favorite.value = title;
      updateButtons();
      notify("お気に入り条件を保存しました。");
    });
    global.addEventListener("storage", event => {
      if (event.key === null || event.key === storageKey(lastOwner) || event.key === context().usageKey) refresh();
    });
    return { sync, refresh };
  }
  const api = { storageKey, filters, normalize, read, write, record, saveFavorite, removeFavorite, clearRecent, mount };
  global.SHUKATSU_QUICK = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

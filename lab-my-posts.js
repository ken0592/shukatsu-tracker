(function (global) {
  "use strict";

  const validId = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(value);
  function ownPosts(data) {
    if (!Array.isArray(data)) return [];
    const seen = new Set();
    return data.filter(post => {
      if (!post || post.mine !== true || !validId(post.id) || seen.has(post.id)) return false;
      seen.add(post.id);
      return true;
    });
  }
  function mount({ client, onChange = () => {} }) {
    if (!client || typeof document === "undefined") return null;
    const make = (tag, text, className) => {
      const node = document.createElement(tag);
      if (text != null) node.textContent = text;
      if (className) node.className = className;
      return node;
    };
    const button = (text, action, className) => {
      const node = make("button", text, "secondary-button small-button " + (className || ""));
      node.type = "button";
      node.addEventListener("click", action);
      return node;
    };
    const check = (text, action) => {
      const label = make("label", null, "lab-my-check");
      const input = make("input");
      input.type = "checkbox";
      if (action) input.addEventListener("change", action);
      label.append(input, make("span", text));
      return { label, input };
    };
    const dialog = make("dialog", null, "lab-my-posts");
    dialog.setAttribute("aria-label", "自分の共有投稿");
    const heading = make("header", null, "lab-my-heading");
    const close = button("閉じる", () => dialog.close());
    heading.append(make("h2", "自分の共有投稿"), close);
    const body = make("section", null, "lab-my-body");
    const intro = make("p", "研究室に共有した投稿を管理します。個人用の企業・ES・IDなどのデータには影響しません。");
    const message = make("p", "", "lab-my-message");
    message.setAttribute("role", "status");
    const all = check("すべて選択", () => {
      selected = all.input.checked ? new Set(posts.map(post => post.id)) : new Set();
      confirm.hidden = true;
      renderList();
    });
    const count = make("span", "0件選択中");
    const toolbar = make("div", null, "lab-my-toolbar");
    toolbar.append(all.label, count);
    const list = make("div", null, "lab-my-list");
    const settings = make("fieldset", null, "lab-my-settings");
    settings.append(make("legend", "選択した投稿の匿名性を強化"));
    const hideYear = check("応募年度を伏せる", sync);
    const hideResult = check("選考段階・一括共有の状況を伏せる", sync);
    const unlist = check("先輩検索への掲載を外す", sync);
    settings.append(hideYear.label, hideResult.label, unlist.label,
      make("p", "伏せた年度・結果はこの画面から元に戻せません。メモ本文はそのまま共有されます。個人を特定できる内容があれば、投稿を削除してください。"));
    const update = button("選択した投稿に適用", () => mutate("update"));
    settings.append(update);
    const remove = button("選択した投稿を削除", confirmDelete, "lab-my-danger");
    const actions = make("div", null, "lab-my-actions");
    actions.append(remove);
    const confirm = make("section", null, "lab-my-confirm");
    confirm.hidden = true;
    const confirmText = make("p");
    const yes = button("削除を確定", () => mutate("delete"), "lab-my-danger");
    const cancel = button("キャンセル", () => { confirm.hidden = true; sync(); remove.focus(); });
    confirm.append(confirmText, yes, cancel);
    body.append(intro, message, toolbar, list, settings, actions, confirm);
    dialog.append(heading, body);
    document.body.append(dialog);

    let scope = null, generation = 0, busy = false, posts = [], selected = new Set();
    function tell(text, error = false) {
      message.textContent = text;
      message.dataset.error = String(error);
      if (error || text.includes("しました")) dialog.scrollTop = 0;
    }
    function sync() {
      count.textContent = `${selected.size}件選択中`;
      all.input.checked = posts.length > 0 && selected.size === posts.length;
      all.input.indeterminate = selected.size > 0 && selected.size < posts.length;
      all.input.disabled = busy || !posts.length;
      settings.disabled = busy || !selected.size;
      update.disabled = busy || !selected.size || !(hideYear.input.checked || hideResult.input.checked || unlist.input.checked);
      remove.disabled = busy || !selected.size;
      yes.disabled = busy || !selected.size;
      cancel.disabled = busy;
      for (const input of list.querySelectorAll("input")) input.disabled = busy;
    }
    function renderList() {
      list.replaceChildren();
      if (!posts.length) list.append(make("p", "共有した投稿はありません。"));
      for (const post of posts) {
        const row = check("", event => {
          if (event.target.checked) selected.add(post.id);
          else selected.delete(post.id);
          confirm.hidden = true;
          sync();
        });
        row.input.checked = selected.has(post.id);
        const details = row.label.lastChild;
        details.append(make("strong", String(post.company || "企業名なし")),
          make("small", [post.year == null ? "年度非公開" : `${post.year}年度`, post.track, post.status || post.stage || "段階非公開", post.senior_code ? "先輩検索掲載中" : "先輩検索非掲載"].filter(Boolean).join(" · ")));
        if (post.note) details.append(make("span", String(post.note), "lab-my-note"));
        list.append(row.label);
      }
      sync();
    }
    function clear() {
      posts = []; selected = new Set(); busy = false;
      hideYear.input.checked = hideResult.input.checked = unlist.input.checked = false;
      confirm.hidden = true;
      tell(""); renderList();
    }
    async function load(token, success = "") {
      busy = true; sync();
      tell("共有投稿を読み込んでいます。");
      try {
        const { data, error } = await client.rpc("lab_my_posts");
        if (token !== generation || !scope) return;
        if (error || !Array.isArray(data)) throw new Error();
        posts = ownPosts(data); selected.clear();
        hideYear.input.checked = hideResult.input.checked = unlist.input.checked = false;
        tell(success || ""); renderList();
      } catch {
        if (token === generation && scope) tell("共有投稿を読み込めませんでした。閉じてから再度お試しください。", true);
      } finally {
        if (token === generation && scope) { busy = false; sync(); }
      }
    }
    function confirmDelete() {
      if (!selected.size || busy) return;
      confirmText.textContent = `${selected.size}件の共有投稿を削除します。削除は取り消せません。個人用データは削除されません。`;
      confirm.hidden = false; yes.focus();
    }
    async function mutate(kind) {
      if (!scope || busy || !selected.size || (kind === "delete" && confirm.hidden)) return;
      const ids = [...selected], token = generation;
      const flags = { p_hide_year: hideYear.input.checked, p_hide_result: hideResult.input.checked, p_unlist: unlist.input.checked };
      if (kind === "update" && !Object.values(flags).some(Boolean)) return;
      busy = true; sync(); tell("処理しています。");
      try {
        const { data, error } = await (kind === "delete"
          ? client.rpc("lab_delete_posts", { p_ids: ids })
          : client.rpc("lab_update_sharing", { p_ids: ids, ...flags }));
        if (token !== generation || !scope) return;
        if (error) {
          tell(String(error.message || "").includes("lab_year_conflict")
            ? "年度を伏せると同じ企業・種別の投稿が重複します。対象を確認してください。"
            : "変更できませんでした。もう一度お試しください。", true);
          confirm.hidden = true;
          return;
        }
        confirm.hidden = true;
        try { Promise.resolve(onChange()).catch(() => {}); } catch { /* The room can refresh independently. */ }
        await load(token, `${Number(data) || 0}件を${kind === "delete" ? "削除" : "更新"}しました。`);
      } catch {
        if (token === generation && scope) { confirm.hidden = true; tell("通信に失敗しました。一覧を開き直して結果を確認してください。", true); }
      } finally {
        if (token === generation && scope) { busy = false; sync(); }
      }
    }
    dialog.addEventListener("cancel", () => { generation++; clear(); });
    dialog.addEventListener("close", () => {
      if (dialog.open) return;
      generation++; clear();
    });
    function setScope(userIdOrNull) {
      const next = userIdOrNull || null;
      if (scope === next) return;
      scope = next; generation++;
      if (dialog.open) dialog.close();
      clear();
    }
    function open() {
      if (!scope || dialog.open) return;
      generation++; clear(); dialog.showModal();
      return load(generation);
    }
    return { open, setScope };
  }
  const api = { mount };
  if (typeof module !== "undefined" && module.exports) module.exports = { ...api, ownPosts };
  global.SHUKATSU_LAB_POSTS = api;
})(typeof window !== "undefined" ? window : globalThis);

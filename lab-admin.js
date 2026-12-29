(function (global) {
  "use strict";

  const validId = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(value);
  const validCode = value => typeof value === "string" && /^[!-~]{12,64}$/u.test(value);
  function generateCode(crypto) {
    if (!crypto || typeof crypto.getRandomValues !== "function") throw new Error("乱数を生成できません。");
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    return Array.from(bytes, byte => alphabet[byte & 63]).join("");
  }
  function mount({ client }) {
    if (!client || typeof document === "undefined") return null;
    const make = (tag, text, className) => {
      const node = document.createElement(tag);
      if (text != null) node.textContent = text;
      if (className) node.className = className;
      return node;
    };
    const button = (text, action, className) => {
      const node = make("button", text, "secondary-button small-button " + (className || ""));
      node.type = "button"; node.addEventListener("click", action);
      return node;
    };
    const dialog = make("dialog", null, "lab-admin");
    dialog.setAttribute("aria-label", "研究室の管理");
    const header = make("header", null, "lab-admin-heading");
    const close = button("閉じる", () => { discard(); dialog.close(); });
    header.append(make("h2", "研究室の管理"), close);
    const body = make("section", null, "lab-admin-body");
    const message = make("p", "", "lab-admin-message");
    message.setAttribute("role", "status");
    const refresh = button("一覧を更新", () => load(), "lab-admin-refresh");
    const members = make("div", null, "lab-admin-members");
    const keySection = make("section", null, "lab-admin-key");
    keySection.append(make("h3", "参加キーの変更"), make("p", "変更すると承認待ちの申請は取り消されます。既存メンバーの参加は維持されます。新しいキーは安全な方法で共有してください。"));
    const keyLabel = make("label", "新しい参加キー（半角英数字・記号12〜64文字、空白不可）");
    const key = make("input");
    key.type = "password"; key.autocomplete = "new-password"; key.spellcheck = false;
    key.setAttribute("autocapitalize", "off"); key.setAttribute("maxlength", "64");
    keyLabel.append(key);
    const show = button("キーを表示", () => {
      const visible = key.type === "password";
      key.type = visible ? "text" : "password";
      show.textContent = visible ? "キーを隠す" : "キーを表示";
      show.setAttribute("aria-pressed", String(visible));
    });
    show.setAttribute("aria-pressed", "false");
    const generate = button("新しいキーを生成", () => {
      try { key.value = generateCode(global.crypto); tell("キーを生成しました。変更を確定するまで反映されません。"); }
      catch { tell("キーを生成できません。手入力してください。", true); }
      resetConfirmation();
    });
    const rotate = button("キーを変更", () => {
      if (!validCode(key.value)) { tell("キーは空白なしの半角英数字・記号12〜64文字で入力してください。", true); return; }
      const code = key.value;
      ask("変更後は新しいキーを再表示できません。安全な場所に控えましたか？ 未使用の招待QRと承認待ちの申請は無効になります。既存メンバーは参加したままです。", "変更を確定", () => run("lab_rotate_code", { p_code: code }, "参加キーを変更しました。"));
    });
    key.addEventListener("input", resetConfirmation);
    const keyActions = make("div", null, "lab-admin-actions");
    keyActions.append(show, generate, rotate);
    keySection.append(keyLabel, keyActions);
    const confirmation = make("section", null, "lab-admin-confirm");
    confirmation.hidden = true;
    const question = make("p");
    let confirmed = null;
    const yes = button("確定", () => { const action = confirmed; resetConfirmation(); if (action && !busy) action(); }, "lab-admin-danger");
    const no = button("キャンセル", resetConfirmation);
    confirmation.append(question, yes, no);
    body.append(message, refresh, members, keySection, confirmation);
    dialog.append(header, body); document.body.append(dialog);

    let scope = null, generation = 0, busy = false;
    function tell(text, error = false) {
      message.textContent = text;
      message.dataset.error = String(error);
      if (error) message.scrollIntoView?.({ block: "center" });
    }
    function resetConfirmation() { confirmed = null; confirmation.hidden = true; question.textContent = ""; }
    function resetKey() {
      key.value = ""; key.type = "password"; show.textContent = "キーを表示";
      show.setAttribute("aria-pressed", "false");
    }
    function setBusy(value) {
      busy = value;
      for (const node of body.querySelectorAll("button, input")) node.disabled = value;
    }
    function discard() {
      generation++; busy = false; members.replaceChildren(); resetKey(); resetConfirmation(); tell("");
    }
    function ask(text, label, action) {
      if (busy) return;
      question.textContent = text; yes.textContent = label; confirmed = action;
      confirmation.hidden = false; yes.focus();
    }
    function renderMembers(data) {
      members.replaceChildren();
      const states = [["pending", "承認待ち"], ["member", "メンバー"], ["admin", "管理者"], ["blocked", "ブロック中"]];
      const actions = {
        pending: [["承認", "approve", "研究室への参加を承認します。"], ["却下", "reject", "参加申請を却下します。投稿は削除されません。"]],
        member: [["強制退出・ブロック", "block", "参加を停止し、再参加をブロックします。共有投稿は残ります。"]],
        blocked: [["ブロック解除", "unblock", "ブロックを解除します。再参加には再申請と承認、または招待QRと共通キーが必要です。"]]
      };
      for (const [state, title] of states) {
        const section = make("section", null, "lab-admin-group");
        const rows = data.filter(row => row && row.state === state && validId(row.user_id));
        section.append(make("h3", `${title}（${rows.length}）`));
        if (!rows.length) section.append(make("p", "該当者はいません。"));
        for (const row of rows) {
          const line = make("div", null, "lab-admin-row");
          line.append(make("span", typeof row.email === "string" && row.email ? row.email : "メールアドレスなし"));
          const controls = make("div", null, "lab-admin-actions");
          for (const [label, action, description] of actions[state] || []) {
            const danger = action === "reject" || action === "block";
            controls.append(button(label, () => ask(`${row.email || "対象アカウント"} の操作を確認してください。${description}`, label,
              () => run("lab_admin_decide", { p_user: row.user_id, p_action: action }, "管理操作を完了しました。")),
            danger ? "lab-admin-danger" : "lab-admin-allow"));
          }
          line.append(controls); section.append(line);
        }
        members.append(section);
      }
    }
    async function load(success = "") {
      if (!scope || !dialog.open || busy) return;
      const token = ++generation;
      resetConfirmation(); members.replaceChildren(); setBusy(true); tell("一覧を読み込んでいます。");
      try {
        const { data, error } = await client.rpc("lab_admin_members");
        if (token !== generation || !scope || !dialog.open) return;
        if (error || !Array.isArray(data)) throw new Error();
        renderMembers(data); tell(success); dialog.scrollTop = 0;
      } catch {
        if (token === generation && scope) tell("管理者一覧を取得できませんでした。権限と通信状態を確認してください。", true);
      } finally { if (token === generation && scope) setBusy(false); }
    }
    async function run(name, args, success) {
      if (!scope || !dialog.open || busy) return;
      const token = ++generation;
      setBusy(true); tell("処理しています。");
      try {
        const { data, error } = await client.rpc(name, args);
        if (token !== generation || !scope || !dialog.open) return;
        if (error || data !== true) { tell("操作できませんでした。一覧を更新して確認してください。", true); return; }
        if (name === "lab_rotate_code") resetKey();
        setBusy(false); await load(success);
      } catch {
        if (token === generation && scope) tell("通信に失敗しました。一覧を更新して結果を確認してください。", true);
      } finally { if (token === generation && scope) setBusy(false); }
    }
    dialog.addEventListener("cancel", discard);
    dialog.addEventListener("close", () => { if (!dialog.open) discard(); });
    function setScope(userIdOrNull) {
      const next = userIdOrNull || null;
      if (next && next === scope) return;
      scope = next; discard();
      if (dialog.open) dialog.close();
    }
    function open() {
      if (!scope || dialog.open) return;
      discard(); dialog.showModal(); return load();
    }
    return { setScope, open };
  }
  global.SHUKATSU_LAB_ADMIN = { mount };
  if (typeof module !== "undefined" && module.exports) module.exports = { mount, validCode, generateCode };
})(typeof window !== "undefined" ? window : globalThis);

(function (global) {
  "use strict";

  const storageKey = "shukatsu.lab.invite.pending.v1";
  const lifetime = 10 * 60 * 1000;
  const validToken = token => typeof token === "string" && /^[a-f0-9]{32}$/iu.test(token);
  let pending = null;
  function save(value) {
    pending = value;
    try {
      if (value) global.sessionStorage.setItem(storageKey, JSON.stringify(value));
      else global.sessionStorage.removeItem(storageKey);
    } catch { /* Keep the invite in this page when tab storage is unavailable. */ }
  }
  function current() {
    if (pending && pending.expires > Date.now()) return pending;
    if (pending) save(null);
    return null;
  }
  function captureFragment() {
    const hash = global.location?.hash || "";
    // Accept existing invitations too. A 16-byte unpadded base64url value
    // has exactly two data bits in the final character.
    const compact = /^#lab=([A-Za-z0-9_-]{21}[AQgw])$/.exec(hash);
    let token = /^#lab-invite=([a-f0-9]{32})$/iu.exec(hash)?.[1];
    if (compact) {
      const raw = atob(compact[1].replaceAll("-", "+").replaceAll("_", "/") + "==");
      token = Array.from(raw, c => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
    }
    if (!token) return false;
    save({ token, expires: Date.now() + lifetime });
    try { global.history.replaceState(global.history.state, "", global.location.pathname + global.location.search); } catch { /* Browser may disallow history changes. */ }
    return true;
  }
  // Run before the authentication client reads its own callback fragment.
  if (!captureFragment()) {
    try {
      const stored = JSON.parse(global.sessionStorage.getItem(storageKey) || "null");
      if (stored && validToken(stored.token) && Number.isFinite(stored.expires)
        && stored.expires > Date.now() && stored.expires <= Date.now() + lifetime) pending = stored;
      else save(null);
    } catch { /* No usable pending invite. */ }
  }

  function mount({ client, onJoined = () => {} }) {
    if (!client || typeof document === "undefined") return null;
    const make = (tag, text, className) => {
      const node = document.createElement(tag);
      if (text != null) node.textContent = text;
      if (className) node.className = className;
      return node;
    };
    const button = (text, action) => {
      const node = make("button", text, "secondary-button"); node.type = "button";
      node.addEventListener("click", action); return node;
    };
    const banner = make("aside", null, "lab-invite-banner");
    banner.hidden = true;
    banner.setAttribute("role", "status");
    banner.append(make("p", "研究室の招待を受け取りました。ログインまたは新規登録すると参加手続きを続けられます。招待の保存はこのタブで最大10分です。"));
    const cancelBanner = button("招待を閉じる", clear);
    banner.append(cancelBanner);
    const dialog = make("dialog", null, "lab-invite-dialog");
    dialog.setAttribute("aria-label", "研究室への招待");
    const title = make("h2", "研究室への招待");
    const intro = make("p", "研究室の共通キーを入力してください。この招待では承認を待たずに参加できます。管理者には登録メールアドレスが表示されます。個人用の企業情報やESは自動共有されません。");
    const form = make("form", null, "lab-invite-form");
    const label = make("label", "研究室の共通キー");
    const code = make("input");
    code.type = "password"; code.autocomplete = "off"; code.spellcheck = false;
    code.setAttribute("maxlength", "72"); code.setAttribute("autocapitalize", "off");
    label.append(code);
    const message = make("p", "", "lab-invite-message");
    message.setAttribute("role", "status");
    const submit = make("button", "研究室に参加", "primary-button"); submit.type = "submit";
    const cancel = button("招待を閉じる", clear);
    const actions = make("div", null, "lab-invite-actions"); actions.append(submit, cancel);
    form.append(label, message, actions);
    dialog.append(title, intro, form);
    document.body.append(banner, dialog);

    let owner = null, generation = 0, busy = false, timer = null, ended = false;
    function wipeForm() {
      code.value = ""; message.textContent = ""; busy = false; ended = false;
      code.disabled = false; submit.disabled = false; submit.hidden = false;
    }
    function clear() {
      generation++; save(null); wipeForm();
      if (timer !== null) { global.clearTimeout(timer); timer = null; }
      banner.hidden = true;
      if (dialog.open) dialog.close();
    }
    function finish(messageText) {
      generation++; save(null); wipeForm(); ended = true;
      if (timer !== null) { global.clearTimeout(timer); timer = null; }
      banner.hidden = true; code.disabled = true; submit.disabled = true; submit.hidden = true;
      message.textContent = messageText;
      if (owner && !dialog.open) dialog.showModal();
    }
    function show() {
      const invite = current();
      if (timer !== null) { global.clearTimeout(timer); timer = null; }
      banner.hidden = !invite || Boolean(owner);
      if (ended && !invite) return;
      if (!invite) { if (dialog.open) { wipeForm(); dialog.close(); } return; }
      timer = global.setTimeout(() => owner
        ? finish("招待の有効期限が切れました。メンバーに新しい招待を依頼してください。") : clear(), Math.max(0, invite.expires - Date.now()));
      if (owner && !dialog.open) { wipeForm(); dialog.showModal(); }
    }
    function setScope(userIdOrNull) {
      const next = userIdOrNull || null;
      if (owner === next) { show(); return; }
      const previous = owner;
      owner = next; generation++; wipeForm();
      // Preserve the invite across the initial sign-in, never across accounts or sign-out.
      if (previous) { clear(); return; }
      show();
    }
    dialog.addEventListener("cancel", event => { event.preventDefault(); clear(); });
    dialog.addEventListener("close", () => { if (!dialog.open && current()) clear(); });
    global.addEventListener?.("hashchange", () => {
      // A new invite replaces the old one, including any in-flight submission.
      if (captureFragment()) {
        generation++; wipeForm();
        show();
      } else if (global.location.hash.startsWith("#/")) clear();
      // Leave authentication callback fragments untouched.
    });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const invite = current();
      if (ended) return;
      if (!owner || !invite || busy) { if (!invite) clear(); return; }
      const entered = code.value.trim();
      if (!entered || entered.length > 72) {
        message.textContent = "共通キーを入力してください。72文字以内で入力できます。"; return;
      }
      const token = ++generation;
      busy = true; submit.disabled = true; message.textContent = "参加を確認しています。";
      try {
        const { data, error } = await client.rpc("lab_accept_invite", { p_token: invite.token, p_code: entered });
        if (token !== generation || !owner || !current()) return;
        if (error) throw new Error();
        if (data === "joined" || data === "member") {
          clear();
          try { Promise.resolve(onJoined()).catch(() => {}); } catch { /* Joining already succeeded. */ }
        } else if (data === "expired" || data === "blocked") {
          finish(data === "expired" ? "この招待は期限切れか使用済み、または取り消されています。メンバーに新しい招待を依頼してください。" : "このアカウントでは参加できません。研究室の管理者に確認してください。");
        } else {
          message.textContent = data === "invalid" ? "共通キーを確認して、もう一度入力してください。"
            : data === "limited" ? "試行回数の上限に達しました。時間をおいてお試しください。" : "参加を確認できませんでした。";
          code.value = "";
        }
      } catch {
        if (token === generation) { message.textContent = "通信に失敗しました。もう一度お試しください。"; code.value = ""; }
      } finally {
        if (token === generation) { busy = false; submit.disabled = false; }
      }
    });
    show();
    return { setScope };
  }
  const api = { mount };
  global.SHUKATSU_LAB_JOIN = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

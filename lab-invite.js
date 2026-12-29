(function (root) {
  "use strict";
  const seasons = { spring: "桜の咲く夜", summer: "夏の星空", autumn: "紅葉の夜", winter: "雪の降る夜" };
  const lifetime = 600000;
  const valid = data => data && /^[0-9a-f-]{36}$/i.test(data.id) && /^[0-9a-f]{32}$/.test(data.token)
    && Number.isFinite(Date.parse(data.expires_at));

  function inviteUrl(location, token) {
    if (!/^[0-9a-f]{32}$/.test(token)) throw Error("Invalid invitation");
    const url = new URL("/", location.origin);
    if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) throw Error("HTTPS required");
    url.hash = "lab-invite=" + token;
    return url.href;
  }

  // The end frame is always a crisp monochrome QR with a four-module quiet zone.
  function paintQr(canvas, matrix) {
    const step = 16, size = (matrix.length + 8) * step;
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#080f20";
    matrix.forEach((row, y) => row.forEach((ink, x) => {
      if (ink) ctx.fillRect((x + 4) * step, (y + 4) * step, step, step);
    }));
  }

  function mount({ client, onJoined, loadScene = () => import("./lab-diorama.js") }) {
    const doc = root.document;
    const dialog = doc.getElementById("labInvite");
    if (!dialog || !client) return null;
    const get = key => doc.getElementById("invite" + key);
    const action = get("Action"), revoke = get("Revoke"), stage = get("Stage");
    const status = get("Status"), hint = get("Hint"), time = get("Time"), label = get("Label");
    const room = get("Room"), qr = get("Qr");
    const tabs = [...dialog.querySelectorAll("[data-invite-season]")];
    let scope, active, busy, season, drag, scene, timer, checking, plain = false;
    let serial = 0, lastCheck = 0, mode = "ready", top = false, moved = false;
    const stillOpen = n => scope && dialog.open && n === serial;
    function seasonTo(value) {
      season = Object.hasOwn(seasons, value) ? value : "winter";
      dialog.dataset.season = season;
      get("SeasonName").textContent = seasons[season];
      for (const tab of tabs) tab.setAttribute("aria-pressed", String(tab.dataset.inviteSeason === season));
      scene?.season(season);
    }
    function say(text, error = false) {
      status.dataset.error = String(error);
      status.textContent = text;
    }
    function count() {
      if (!active) return;
      const n = Math.max(0, Math.ceil((active.deadline - Date.now()) / 1000));
      time.textContent = "残り " + Math.floor(n / 60) + "分" + String(n % 60).padStart(2, "0") + "秒";
    }
    function render() {
      const done = mode === "used";
      label.textContent = done ? "新しい仲間が参加しました" : active ? "1人だけ参加できます" : "1人用の招待QR";
      if (active) count();
      else time.textContent = done ? "参加完了" : "10分間有効";
      revoke.hidden = !active;
      action.disabled = revoke.disabled = Boolean(busy);
      action.textContent = busy ? "処理中…" : active ? top ? (plain ? "QRを隠す" : "箱庭に戻る") : "QRを表示"
        : mode === "ready" ? "招待QRを発行" : "新しいQRを発行";
      stage.disabled = Boolean(busy || (done && !active));
      stage.dataset.qr = String(top);
      stage.hidden = plain && !top;
      stage.setAttribute("aria-label", top ? (plain ? "QRを隠す" : "招待QRを閉じて箱庭に戻る") : active ? "真上から招待QRを見る"
        : done ? "新しい仲間の席に明かりがつきました" : "箱庭をタップして招待QRを発行");
      hint.textContent = top ? "スマホのカメラで読み取ってください" : plain ? "標準のQR表示を使用しています" : done ? "空いていた席に明かりがともりました"
        : "ドラッグで見回す · タップで" + (active ? "QRを表示" : "招待QRを発行");
      for (const tab of tabs) tab.disabled = top || plain || Boolean(busy);
    }
    function display(showQr, welcome = false) {
      top = showQr && Boolean(active);
      const n = serial;
      qr.hidden = true;
      room.hidden = false;
      const goal = top;
      const finish = () => {
        if (!stillOpen(n) || goal !== top) return;
        qr.hidden = !goal;
        room.hidden = goal;
      };
      if (scene) scene.view(top, active?.matrix, welcome, finish);
      else finish();
      render();
    }
    function stopTimer() {
      root.clearInterval(timer);
      timer = null;
    }
    function finishInvite(result) {
      stopTimer();
      const used = result === "used";
      active = null;
      busy = false;
      mode = result;
      display(false, used);
      qr.width = qr.height = 1;
      say(used ? "招待が完了しました。このQRはもう使えません。"
        : result === "revoked" ? "この招待は取り消されました。"
        : "招待の有効期限が切れました。もう一度発行してください。");
      if (used) onJoined?.();
    }
    function watch(force = false) {
      if (!active || !dialog.open || doc.hidden || busy) return;
      count();
      const due = Date.now() >= active.deadline;
      if (due && top) display(false);
      if (checking || (!force && Date.now() - lastCheck < (due ? 1000 : 4000))) return;
      lastCheck = Date.now();
      const n = serial, invite = active;
      const check = checking = {};
      void (async () => {
        try {
          const { data, error } = await client.rpc("lab_invite_state", { p_id: invite.id });
          if (!stillOpen(n) || invite !== active || busy) return;
          if (error) throw error;
          if (data !== "active") finishInvite(data);
          else if (due) finishInvite("expired");
          else if (status.dataset.error === "true") say(instructions());
        } catch {
          if (!stillOpen(n) || invite !== active || busy) return;
          if (due) finishInvite("expired");
          else say("通信状態を確認してください。参加状況を再確認しています。", true);
        } finally {
          if (checking === check) checking = null;
        }
      })();
    }
    function instructions() {
      return active ? "読み取り後、相手の端末で共通キーを入力すると承認なしで参加できます。画面を閉じても期限内は有効です。"
        : "招待QRと共通キーの両方で、管理者の承認なしに参加できます。新しく発行すると、前に発行したQRは無効になります。";
    }
    function startTimer() {
      stopTimer();
      timer = root.setInterval(watch, 1000);
    }
    async function issue() {
      if (!scope || !dialog.open || busy || active) return;
      const n = serial, start = Date.now();
      busy = true; render(); say("招待を準備しています…");
      try {
        const { data, error } = await client.rpc("lab_issue_invite");
        if (!stillOpen(n)) return;
        if (error || !valid(data)) throw error || Error();
        const matrix = root.SHUKATSU_INVITE_QR.matrix(inviteUrl(root.location, data.token));
        paintQr(qr, matrix);
        // Time from the start of the request is a conservative upper bound.
        // Always use the server's state to confirm redemption and revocation.
        const expiry = Date.parse(data.expires_at);
        active = { id: data.id, matrix, deadline: expiry > start ? Math.min(expiry, start + lifetime) : start + lifetime };
        lastCheck = Date.now(); mode = "active";
        say(instructions());
        display(true);
        startTimer();
      } catch (error) {
        if (!stillOpen(n)) return;
        say(error?.message === "lab_invite_limit"
          ? "招待QRの発行は1時間に5回、24時間に20回までです。時間をおいてお試しください。"
          : "招待QRを発行できませんでした。接続と研究室の参加状態を確認してください。", true);
      } finally {
        if (stillOpen(n)) { busy = false; render(); }
      }
    }
    async function cancel() {
      if (!scope || !dialog.open || busy || !active) return;
      const n = serial;
      busy = true; render();
      try {
        const { data, error } = await client.rpc("lab_revoke_invite", { p_id: active.id });
        if (!stillOpen(n)) return;
        if (error) throw error;
        if (data === true) finishInvite("revoked");
        else { busy = false; watch(true); }
      } catch {
        if (stillOpen(n)) say("招待を取り消せませんでした。通信状態を確認してください。", true);
      } finally {
        if (stillOpen(n)) { busy = false; render(); }
      }
    }
    function toggle() {
      if (busy) return;
      if (!active) return issue();
      if (Date.now() >= active.deadline) return watch(true);
      display(!top);
    }
    function dispose() {
      serial++; stopTimer(); drag = checking = null;
      scene?.destroy(); scene = null;
      qr.width = qr.height = room.width = room.height = 1;
      qr.hidden = true;
      room.hidden = false;
      busy = top = moved = plain = false;
    }
    function setScope(id) {
      if (scope === id) return;
      scope = id;
      active = null;
      mode = "ready";
      dispose();
      if (dialog.open) dialog.close();
    }
    function open() {
      if (!scope || dialog.open) return;
      const n = ++serial;
      dialog.showModal();
      dialog.scrollTop = 0;
      if (!active) mode = "ready";
      seasonTo(doc.documentElement.dataset.season);
      if (active) { paintQr(qr, active.matrix); startTimer(); watch(true); }
      say(instructions());
      render();
      void loadScene().then(module => {
        if (!stillOpen(n)) return;
        scene = module.createRoom(room, season);
        if (top || mode === "used") display(top, mode === "used");
      }).catch(() => {
        if (stillOpen(n)) {
          scene = null;
          plain = true;
          render();
        }
      });
    }
    get("Close").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => { if (!dialog.open) { dispose(); stage.hidden = false; } });
    for (const tab of tabs) tab.addEventListener("click", () => seasonTo(tab.dataset.inviteSeason));
    action.addEventListener("click", toggle);
    revoke.addEventListener("click", cancel);
    stage.addEventListener("pointerdown", e => {
      moved = false;
      if (!scene || top || e.button !== 0) return;
      drag = { x: e.clientX, start: e.clientX, id: e.pointerId };
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener("pointermove", e => {
      if (drag?.id !== e.pointerId || !scene || top) return;
      if (Math.abs(e.clientX - drag.start) > 5) moved = true;
      if (moved) scene.turn((e.clientX - drag.x) / Math.max(1, stage.clientWidth));
      drag.x = e.clientX;
    });
    stage.addEventListener("lostpointercapture", () => { drag = null; });
    stage.addEventListener("click", e => { if (!moved || !e.detail) toggle(); moved = false; });
    doc.addEventListener("visibilitychange", () => { if (!doc.hidden && dialog.open) watch(true); });
    return { open, setScope };
  }
  const api = { mount, inviteUrl, paintQr };
  root.SHUKATSU_LAB_INVITE = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

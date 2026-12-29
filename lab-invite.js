(function (root) {
  "use strict";
  const lifetime = 600000;
  const valid = data => data && /^[0-9a-f-]{36}$/i.test(data.id) && /^[0-9a-f]{32}$/.test(data.token)
    && Number.isFinite(Date.parse(data.expires_at));

  function inviteUrl(location, token) {
    if (!/^[0-9a-f]{32}$/.test(token)) throw Error("Invalid invitation");
    const url = new URL("/", location.origin);
    if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) throw Error("HTTPS required");
    // Carry all 16 bytes in the fragment. The production URL now fits in
    // the stronger error correction level without making the tiles smaller.
    const raw = token.match(/../g).map(pair => String.fromCharCode(parseInt(pair, 16))).join("");
    url.hash = "lab=" + btoa(raw).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
    return url.href;
  }

  // The same invitation, with an extra module of margin for close framing.
  function paintQr(canvas, matrix) {
    const step = 16, size = (matrix.length + 10) * step;
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#000";
    matrix.forEach((row, y) => row.forEach((ink, x) => {
      if (ink) ctx.fillRect((x + 5) * step, (y + 5) * step, step, step);
    }));
  }

  // Persist only a public scenery ID. The invitation itself stays in memory.
  function sitePicker(get, dialog, onSelect) {
    const buttons = [...(get("Places")?.querySelectorAll("button[data-site]") || [])];
    const shuffle = get("Shuffle");
    const key = "shukatsu-launch-site";
    let previous;
    function mark(button) {
      dialog.dataset.site = button.dataset.site;
      get("Location").textContent = button.title;
      for (const item of buttons) item.setAttribute("aria-pressed", String(item === button));
    }
    function remember(button) {
      previous = button.dataset.site;
      mark(button);
      try { root.localStorage.setItem(key, previous); } catch {}
    }
    let saved;
    try { saved = root.localStorage.getItem(key); } catch {}
    const last = buttons.find(b => b.dataset.site === saved);
    previous = last?.dataset.site;
    if (buttons.length) mark(last || buttons[0]);
    for (const button of buttons) {
      button.addEventListener("click", () => {
        const id = button.dataset.site;
        if (button.disabled || dialog.dataset.site === id) return;
        onSelect(id);
        remember(button);
      });
    }
    function randomize() {
      // Exclude the previous selection, including a manually chosen site.
      const choices = buttons.filter(b => b.dataset.site !== previous);
      if (!choices.length) return;
      remember(choices[Math.floor(Math.random() * choices.length)]);
    }
    shuffle?.addEventListener("click", () => {
      if (shuffle.disabled) return;
      randomize();
      onSelect(dialog.dataset.site);
    });
    return {
      get site() { return dialog.dataset.site || "harbor"; },
      randomize,
      disable(value) {
        for (const b of buttons) b.disabled = value;
        if (shuffle) shuffle.disabled = value;
      }
    };
  }

  function mount({ client, onJoined, loadScene = () => import("./lab-diorama.js") }) {
    const doc = root.document;
    const dialog = doc.getElementById("labInvite");
    if (!dialog || !client) return null;
    const get = key => doc.getElementById("invite" + key);
    const action = get("Action"), revoke = get("Revoke"), stage = get("Stage");
    const status = get("Status"), hint = get("Hint"), time = get("Time"), label = get("Label");
    const room = get("Room"), qr = get("Qr"), plainButton = get("Plain");
    const prev = get("Prev"), next = get("Next"), rotateControls = get("Rotate"), side = get("Side");
    const tilt = get("Tilt"), unavailableMessage = get("Unavailable");
    const faces = ["正面", "右側面", "背面", "左側面"];
    function showFace(i) {
      get("Index").textContent = "0" + (i+1) + " / 04";
      get("Species").textContent = faces[i];
    }
    function showTilt(value) {
      if (!Number.isFinite(value)) return;
      const n = Math.round(Math.max(0, Math.min(1, value)) * 100);
      if (tilt.value === String(n) && tiltText === n) return;
      tilt.value = String(n);
      tiltText = n;
      tilt.setAttribute("aria-valuetext", n === 0 ? "横" : n === 100 ? "真上" : n + "%");
    }
    let scope, active, busy, drag, scene, timer, checking, plain = false, unavailable = false;
    let serial = 0, viewSerial = 0, lastCheck = 0, mode = "ready", top = false, moved = false;
    let tiltText = -1, sceneHasInvite = false;
    const picker = sitePicker(get, dialog, site => scene.setSite(site));
    const stillOpen = n => scope && dialog.open && n === serial;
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
      picker.disable(Boolean(busy || !scene?.setSite || (active && top)));
      label.textContent = done ? "新しい仲間が参加しました" : active ? "1人だけ参加できます" : "プレビュー（招待未発行）";
      if (active) count();
      else time.textContent = done ? "参加完了" : "発行後10分間有効";
      revoke.hidden = !active;
      action.disabled = revoke.disabled = Boolean(busy);
      action.textContent = busy ? "処理中…" : active ? sceneHasInvite || top ? "QRを隠す" : "QRを表示"
        : mode === "ready" ? "招待QRを発行" : "新しいQRを発行";
      stage.disabled = Boolean(busy || (unavailable && !top));
      stage.dataset.qr = String(top);
      rotateControls.hidden = !scene || top;
      side.hidden = !top;
      side.disabled = Boolean(busy);
      side.textContent = unavailable ? "QRを隠す" : "横から見る";
      tilt.disabled = Boolean(!scene || plain || busy || unavailable);
      unavailableMessage.hidden = !(unavailable && !top);
      prev.disabled = next.disabled = Boolean(busy);
      dialog.dataset.scanning = String(Boolean(active && (top || sceneHasInvite)));
      stage.hidden = false;
      stage.setAttribute("aria-label", top ? unavailable ? "白黒QRを隠す" : "ロケットを横から見る" : active ? "招待QRを真上から見る" : "ロケットを真上からプレビュー");
      hint.textContent = top ? active ? (plain || unavailable ? "白い余白までカメラに収めてください" : "白い余白まで写してください。読めないときは白黒QRへ") : "見本です。参加には招待QRを発行してください"
        : unavailable ? active ? "「QRを表示」で白黒QRを表示します" : "発行後は白黒QRを表示します"
        : done ? "ロケットが飛び立ち、新しい仲間が参加しました"
        : sceneHasInvite ? "タップで真上まで移動します"
        : "左右に回して機体を見る · タップで真上へ";
      if (plainButton) {
        plainButton.hidden = !(top && active && scene);
        plainButton.disabled = Boolean(busy);
        plainButton.textContent = plain ? "立体QRに切替" : "白黒QRに切替";
      }
    }
    function display(showQr, welcome = false) {
      top = Boolean(showQr && (active || scene));
      plain = false;
      const n = serial, view = ++viewSerial;
      qr.hidden = true;
      room.hidden = false;
      const goal = top;
      const finish = () => {
        if (!stillOpen(n) || view !== viewSerial) return;
        // The scene stays visible at the overhead angle. A plain QR remains
        // available for cameras that have difficulty reading the miniature.
        qr.hidden = !(goal && unavailable && active);
        room.hidden = unavailable;
      };
      sceneHasInvite = Boolean(top && active);
      if (scene) scene.view(top, sceneHasInvite ? active.matrix : null, welcome, finish);
      else finish();
      render();
    }
    function togglePlain() {
      if (!top || !active || !scene || busy) return;
      // Invalidate any unfinished camera animation before changing surfaces.
      viewSerial++;
      plain = !plain;
      qr.hidden = !plain;
      room.hidden = plain;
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
      if (due && (top || sceneHasInvite)) display(false);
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
      return active ? "相手がQRを読み取り、ログイン後に共通キーを入力すると参加できます。画面を閉じても期限内は有効です。"
        : "招待QRと共通キーがそろえば、承認なしで1人が参加できます。新しく発行すると前のQRは無効になります。";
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
        const encoder = root.SHUKATSU_INVITE_QR;
        const url = inviteUrl(root.location, data.token);
        const { matrix, plain: plainMatrix = matrix } = encoder.variants?.(url) || { matrix: encoder.matrix(url) };
        paintQr(qr, plainMatrix);
        // Time from the start of the request is a conservative upper bound.
        // Always use the server's state to confirm redemption and revocation.
        const expiry = Date.parse(data.expires_at);
        active = { id: data.id, matrix, plainMatrix, deadline: expiry > start ? Math.min(expiry, start + lifetime) : start + lifetime };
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
    function dispose() {
      serial++; stopTimer(); drag = checking = null;
      scene?.destroy(); scene = null;
      qr.width = qr.height = room.width = room.height = 1;
      qr.hidden = true;
      room.hidden = false;
      busy = top = moved = plain = unavailable = sceneHasInvite = false;
      tiltText = -1;
      viewSerial++;
      if (plainButton) plainButton.hidden = true;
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
      if (!active) {
        mode = "ready";
        picker.randomize();
      }
      if (active) {
        paintQr(qr, active.plainMatrix);
        top = Date.now() < active.deadline;
        startTimer(); watch(true);
      }
      say(instructions());
      render();
      void Promise.resolve().then(loadScene).then(module => {
        if (!stillOpen(n)) return;
        showFace(0);
        scene = module.createRoom(room, showFace, showTilt, picker.site);
        if (active || mode === "used") display(top, mode === "used");
        else render();
      }).catch(() => {
        if (stillOpen(n)) {
          scene = null;
          unavailable = true;
          if (active && top) display(true);
          render();
        }
      });
    }
    get("Close").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => { if (!dialog.open) { dispose(); stage.hidden = false; } });
    action.addEventListener("click", () => {
      if (busy) return;
      if (!active) return issue();
      if (Date.now() >= active.deadline) return watch(true);
      display(!(top || sceneHasInvite));
    });
    plainButton?.addEventListener("click", togglePlain);
    side.addEventListener("click", () => {
      if (!busy && top) display(false, mode === "used");
    });
    tilt.addEventListener("input", () => {
      if (!scene || plain || busy || unavailable) return;
      const value = Number(tilt.value) / 100;
      if (!Number.isFinite(value)) return;
      viewSerial++;
      top = value >= 1;
      qr.hidden = true;
      room.hidden = false;
      const showInvite = Boolean(active && Date.now() < active.deadline && value > 0);
      if (showInvite !== sceneHasInvite) {
        sceneHasInvite = showInvite;
        scene.view(showInvite, showInvite ? active.matrix : null, false);
      }
      scene.tilt(Math.max(0, Math.min(1, value)));
      showTilt(value);
      render();
    });
    const rotate = direction => {
      if (!busy && scene && !top) scene.step(direction);
    };
    prev.addEventListener("click", () => rotate(-1));
    next.addEventListener("click", () => rotate(1));
    stage.addEventListener("keydown", e => {
      if (top || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      rotate(e.key === "ArrowLeft" ? -1 : 1);
    });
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
    function release(e) {
      if (drag?.id !== e.pointerId) return;
      if (moved && !top) scene?.settle();
      drag = null;
    }
    for (const event of ["pointerup","pointercancel","lostpointercapture"]) stage.addEventListener(event, release);
    stage.addEventListener("click", e => {
      if ((!moved || !e.detail) && !busy) {
        if (active && Date.now() >= active.deadline) watch(true);
        else if (scene || active) display(!top, mode === "used");
      }
      moved = false;
    });
    doc.addEventListener("visibilitychange", () => { if (!doc.hidden && dialog.open) watch(true); });
    return { open, setScope };
  }
  const api = { mount, inviteUrl, paintQr };
  root.SHUKATSU_LAB_INVITE = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

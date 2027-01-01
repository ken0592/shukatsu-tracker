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

  const rocket = { subject:"ロケット", welcome:"ロケットが飛び立ちました",
    icon:"M11 16V8q3-5 6 0v8M11 12l-3 4h3m6-4 3 4h-3M5 18h18M14 3V1" };
  const scenes = {
    harbor:{ ...rocket, name:"海上発射基地" }, polar:{ ...rocket, name:"極光の雪原" },
    mesa:{ ...rocket, name:"夕陽の峡谷" }, lunar:{ ...rocket, name:"月面基地" },
    pagoda:{ name:"桜の五重塔", subject:"五重塔", welcome:"五重塔に桜が舞います",
      icon:"M14 1v3M8 8l6-4 6 4H8Zm-2 5 8-4 8 4H6Zm-2 5 10-4 10 4H4Z" },
    clock:{ name:"港の天文時計塔", subject:"時計塔", welcome:"時計塔から金色の光が広がります",
      icon:"M22 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM14 4v6l4 2" },
    mecha:{ name:"月面の飛行ロボット", subject:"ロボット", welcome:"ロボットの動力炉が点灯しました",
      icon:"M14 1v4M6 5h16v12H6zM10 9v3m8-3v3m-6 2h4M3 8v6m22-6v6" },
    jelly:{ name:"珊瑚の海のクラゲ", subject:"クラゲ", welcome:"クラゲの周りに光の泡が浮かびます",
      icon:"M5 11a9 9 0 0 1 18 0q-2 2-5 0-4 2-8 0-3 2-5 0Zm5 1q2 2 0 6m4-6q-2 3 0 7m4-7q2 2 0 5" }
  };

  // Store only the last public scene ID, never the invitation.
  function randomSite(previous) {
    const key = "shukatsu-launch-site";
    if (!previous) {
      try { previous = root.localStorage.getItem(key); } catch {}
    }
    const choices = Object.keys(scenes).filter(site => site !== previous);
    const site = choices[Math.floor(Math.random() * choices.length)];
    try { root.localStorage.setItem(key, site); } catch {}
    return site;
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
    function setTilt(value) {
      tiltPosition = Math.max(0, Math.min(1, value));
      const n = Math.round(tiltPosition * 100);
      if (tilt.value === String(n) && tiltText === n) return;
      tilt.value = String(n);
      tiltText = n;
      tilt.setAttribute("aria-valuetext", n === 0 ? "横" : n === 100 ? "真上" : n + "%");
    }
    function showTilt(value) {
      // The slider tracks the finger directly while the camera catches up.
      if (drag?.axis !== "tilt" && Number.isFinite(value)) setTilt(value);
    }
    let scope, active, busy, drag, scene, timer, checking, plain = false, unavailable = false;
    let serial = 0, viewSerial = 0, lastCheck = 0, mode = "ready", top = false, moved = false;
    let tiltText = -1, tiltPosition = 0, sceneHasInvite = false;
    let site;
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
      const {subject,welcome}=scenes[site];
      label.textContent = done ? "新しい仲間が参加しました" : active
        ? active.joinCount ? "参加 " + active.joinCount + "件 · 招待受付中" : active.multiUse ? "複数人用の招待QR" : "招待QR"
        : "プレビュー（招待未発行）";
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
      side.textContent = unavailable ? "QRを隠す" : site==="mecha" ? "ロボットに戻す" : "横から見る";
      tilt.disabled = Boolean(!scene || plain || busy || unavailable);
      unavailableMessage.hidden = !(unavailable && !top);
      prev.disabled = next.disabled = Boolean(busy);
      dialog.dataset.scanning = String(Boolean(active && (top || sceneHasInvite)));
      stage.hidden = false;
      stage.setAttribute("aria-label", site==="mecha" && !unavailable ?
        top ? "ロボットに戻す" : active ? "ロボットを招待QRに変形" : "ロボットの変形をプレビュー" :
        top ? unavailable ? "白黒QRを隠す" : subject+"を横から見る" : active ? "招待QRを真上から見る" : subject+"を真上からプレビュー");
      hint.textContent = top ? active ? (plain || unavailable ? "白い余白までカメラに収めてください" : "周りの余白まで写してください。読めないときは白黒QRへ") : "見本です。参加には招待QRを発行してください"
        : unavailable ? active ? "「QRを表示」で白黒QRを表示します" : "発行後は白黒QRを表示します"
        : done ? "新しい仲間が参加しました。" + welcome
        : site==="mecha" ? "タップでジェット点火・再合体 · 上下にドラッグでゆっくり再生"
        : sceneHasInvite ? "タップで真上まで移動します"
        : "左右で回転 · 上下で視点変更 · タップで真上へ";
      if (plainButton) {
        plainButton.hidden = !(top && active && scene);
        plainButton.disabled = Boolean(busy);
        plainButton.textContent = plain ? "立体QRに切替" : "白黒QRに切替";
      }
    }
    function display(showQr, welcome = false, cameraGesture = false) {
      // A camera gesture can follow the same pattern back to the side.
      // Hide, expiry, plain mode and revocation always clear it immediately.
      const returning=Boolean(cameraGesture && !showQr && sceneHasInvite && !plain &&
        active && Date.now()<active.deadline);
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
        if (returning) { sceneHasInvite=false; render(); }
      };
      sceneHasInvite = returning || Boolean(top && active);
      // Let everyone scan before the welcome animation moves the camera.
      if (!top && scene && active?.welcomePending) {
        active.welcomePending = false;
        welcome = true;
      }
      if (scene) scene.view(top, sceneHasInvite ? active.matrix : null, welcome, finish, returning);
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
          // Older installations return no join count at issue time. Keep
          // their state endpoint until the database migration is applied.
          const { data, error } = await client.rpc(
            invite.multiUse ? "lab_invite_status" : "lab_invite_state", { p_id: invite.id });
          if (!stillOpen(n) || invite !== active || busy) return;
          if (error) throw error;
          const state = invite.multiUse ? data?.state : data;
          if (state !== "active") {
            if (["used", "revoked", "expired", "none"].includes(state)) finishInvite(state === "none" ? "revoked" : state);
            else throw Error("Invalid invitation state");
          } else if (due) finishInvite("expired");
          else {
            const count = data?.join_count;
            if (invite.multiUse && Number.isSafeInteger(count) && count > invite.joinCount) {
              invite.joinCount = count;
              invite.welcomePending = true;
              render();
              say("新しい仲間が参加しました。このQRは期限まで引き続き使えます。");
              // Leave the QR and camera in place for the next participant.
              try { Promise.resolve(onJoined?.()).catch(() => {}); } catch {}
            } else if (status.dataset.error === "true") say(instructions());
          }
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
      if (active && !active.multiUse) return "この招待は旧版のため、1人が参加すると終了します。";
      return active ? "複数の人が同じQRを読み取り、ログイン後に共通キーを入力して参加できます。画面を閉じても期限内は有効です。"
        : "招待QRと共通キーがあれば、複数の人が承認なしで参加できます。新しく発行すると前のQRは無効になります。";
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
        active = { id: data.id, matrix, plainMatrix,
          multiUse: Number.isSafeInteger(data.join_count),
          joinCount: Number.isSafeInteger(data.join_count) ? data.join_count : 0,
          deadline: expiry > start ? Math.min(expiry, start + lifetime) : start + lifetime };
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
      tiltText = -1; tiltPosition = 0;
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
      if (!active) {
        mode = "ready";
        site = randomSite(site);
      }
      dialog.dataset.site = site;
      get("Location").textContent = scenes[site].name;
      get("Icon")?.setAttribute("d",scenes[site].icon);
      dialog.showModal();
      dialog.scrollTop = 0;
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
        scene = module.createRoom(room, showFace, showTilt, site);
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
      if (!busy && top) display(false, mode === "used", true);
    });
    function scrub(value) {
      if (!scene || plain || busy || unavailable || !Number.isFinite(value)) return;
      value = Math.max(0, Math.min(1, value));
      viewSerial++;
      const wasTop = top, wasShowing = sceneHasInvite;
      top = value >= 1;
      qr.hidden = true;
      room.hidden = false;
      const showInvite = Boolean(active && Date.now() < active.deadline && value > 0);
      if (showInvite !== sceneHasInvite) {
        sceneHasInvite = showInvite;
        scene.view(showInvite, showInvite ? active.matrix : null, false);
      }
      scene.tilt(value, drag?.axis === "tilt");
      setTilt(value);
      if (wasTop !== top || wasShowing !== sceneHasInvite) render();
    }
    tilt.addEventListener("input", () => {
      if (!scene || plain || busy || unavailable) return;
      const value = Number(tilt.value) / 100;
      scrub(value);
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
      if (drag) return;
      moved = false;
      if (!scene || plain || busy || unavailable || e.button !== 0) return;
      drag = { x: e.clientX, startX: e.clientX, startY: e.clientY,
        width: Math.max(1,stage.clientWidth), height: Math.max(120,stage.clientHeight || 300),
        position: tiltPosition, axis: null, id: e.pointerId };
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener("pointermove", e => {
      if (drag?.id !== e.pointerId || !scene || busy || plain || unavailable) return;
      const dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
      if (!drag.axis && Math.max(Math.abs(dx), Math.abs(dy)) > 5) {
        // A horizontal drag cannot orbit the fully overhead QR.
        drag.axis = Math.abs(dy) > Math.abs(dx) || top ? "tilt" : "turn";
        moved = true;
      }
      if (drag.axis === "tilt") {
        scrub(drag.position - dy / drag.height * 1.45);
      } else if (drag.axis === "turn") {
        scene.turn((e.clientX - drag.x) / drag.width, true);
      }
      if (drag.axis) drag.x = e.clientX;
    });
    function release(e) {
      if (drag?.id !== e.pointerId) return;
      const axis = drag.axis;
      drag = null;
      if (!axis || !scene || busy || !dialog.open || doc.hidden) return;
      if (active && Date.now() >= active.deadline) { watch(true); return; }
      if (axis === "turn") scene.settle();
      else display(tiltPosition >= .5, mode === "used", e.type === "pointerup");
    }
    for (const event of ["pointerup","pointercancel","lostpointercapture"]) stage.addEventListener(event, release);
    stage.addEventListener("click", e => {
      if ((!moved || !e.detail) && !busy) {
        if (active && Date.now() >= active.deadline) watch(true);
        else if (scene || active) display(!top, mode === "used", true);
      }
      moved = false;
    });
    doc.addEventListener("visibilitychange", () => {
      if (doc.hidden && drag) {
        const axis = drag.axis;
        drag = null;
        moved = true;
        // Drop any partially exposed invitation when the tab is hidden.
        if (axis === "tilt" && scene) display(false);
        else if (axis === "turn") scene?.settle();
      } else if (!doc.hidden && dialog.open) watch(true);
    });
    return { open, setScope };
  }
  const api = { mount, inviteUrl, paintQr };
  root.SHUKATSU_LAB_INVITE = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

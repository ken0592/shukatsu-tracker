(function (root) {
  "use strict";

  const ai = root.SHUKATSU_AI;
  let session = () => null, revision = 0, lookup = 0;
  let remaining = null, day = "", ready;
  const pending = new Set();
  const allowed = () => root.SHUKATSU_AI_PRIVACY?.enabled() === true;
  const privacyError = () => Error("AIへの送信は設定で無効になっています。");
  const today = () => new Date(Date.now() + 32400000).toISOString().slice(0,10);

  function paint() {
    for (const host of document.querySelectorAll(".career-ai-controls")) {
      host.querySelector("[data-model-label]").textContent = "Qwen 3.8 27B";
      host.querySelector("[data-status]").textContent = !allowed() ? "AIへの送信は無効です" : !session()?.access_token ? "ログインが必要です" :
        ready === false ? "AIは準備中です" :
        day === today() && Number.isInteger(remaining) ? "本日 残り " + remaining + " / " + ai.dailyAiLimit + " 回" :
        "1日" + ai.dailyAiLimit + "回";
    }
  }

  function mount(host) {
    if (!host || host.classList.contains("career-ai-controls")) return;
    host.classList.add("career-ai-controls");
    host.innerHTML = '<div class="career-ai-row"><strong data-model-label>Qwen 3.8 27B</strong><span data-status role="status"></span></div><small>送信先はCloudflareです。</small>';
    paint();
    if (!host.matches("[data-ai-controls]")) void refresh();
  }

  function update(result) {
    if (result.day && result.day !== today()) return;
    if (Number.isInteger(result.remainingToday)) {
      remaining = result.remainingToday;
      day = result.day || today();
    }
    if (typeof result.ready === "boolean") {
      ready = result.ready;
    }
    paint();
  }

  async function refresh() {
    if (!allowed()) { paint(); return; }
    const token = session()?.access_token;
    const id = ++lookup;
    const controller = new AbortController();
    pending.add(controller);
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(ai.endpoint, {
        headers: token ? {Authorization:"Bearer " + token} : {}, cache:"no-store", signal:controller.signal
      });
      if (!response.ok) return;
      const data = await response.json();
      if (id === lookup && token === session()?.access_token) update(data);
    } catch { /* Allow normal submission to handle network errors. */ }
    finally { clearTimeout(timer); pending.delete(controller); }
  }

  async function send(input, options = {}) {
    if (!allowed()) throw privacyError();
    const current = session();
    if (!current?.access_token) throw Error("AIを使うには公開版でログインしてください。");
    const {signal:embedded, model:_model, quality:_quality, ...body} = input;
    const signal = options.signal || embedded;
    const owner = revision;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (signal?.aborted) cancel();
    signal?.addEventListener("abort", cancel, {once:true});
    const timer = setTimeout(cancel, 65000);
    pending.add(controller);
    paint();
    try {
      const response = await fetch(ai.endpoint, {
        method:"POST", headers:{"Content-Type":"application/json", Authorization:"Bearer " + current.access_token},
        body:JSON.stringify(body), signal:controller.signal
      });
      let data;
      try { data = await response.json(); }
      catch { throw Error("AIの応答を読み取れませんでした。しばらく待って再度お試しください。"); }
      if (revision !== owner || controller.signal.aborted) throw Error("送信が中断されました。");
      ++lookup;
      update(data);
      if (!response.ok) throw Object.assign(Error(data.error || "AIに接続できませんでした。"), { status: response.status });
      return data;
    } catch (error) {
      if (!allowed()) throw privacyError();
      if (controller.signal.aborted) throw Error(signal?.aborted ? "送信を中止しました。" : "応答に時間がかかっています。少し待って再度お試しください。");
      if (error instanceof TypeError) throw Error("通信を確認してください。入力はそのまま再送できます。");
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      pending.delete(controller);
      paint();
    }
  }

  function reset() {
    ++revision;
    ++lookup;
    for (const request of pending) request.abort();
    pending.clear();
    day = "";
    remaining = null;
    paint();
  }

  root.addEventListener?.("shukatsu-ai-privacy", () => {
    if (!allowed()) reset();
    else { paint(); void refresh(); }
  });

  root.CareerAI = {mount, send, refresh, reset, configure(getSession) {
    session = getSession;
    document.querySelectorAll("[data-ai-controls]").forEach(mount);
    void refresh();
  }};
})(window);

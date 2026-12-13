(function (root) {
  "use strict";

  const ai = root.SHUKATSU_AI;
  const key = "shukatsu-ai-quality";
  const choices = {auto:"自動", fast:"高速", quality:"高精度", deep:"熟考"};
  let session = () => null, revision = 0, lookup = 0;
  let quality = "auto", selected = "", model = "", remaining = null, day = "", ready, hasMax = false;
  const pending = new Set();
  const today = () => new Date(Date.now() + 32400000).toISOString().slice(0,10);
  const standard = () => model === ai.defaultCloudflareModel ? "Qwen 3.8 27B" : model.split("/").pop();
  try {
    const previous = root.localStorage.getItem(key);
    if (Object.hasOwn(choices, previous)) quality = previous;
  } catch { /* private browsing */ }

  function paint() {
    for (const host of document.querySelectorAll(".career-ai-controls")) {
      const provider = host.querySelector("[data-model]");
      if (provider.options[0].textContent !== (standard() || "標準モデル")) provider.options[0].textContent = standard() || "標準モデル";
      provider.options[1].disabled = !hasMax;
      provider.options[1].textContent = hasMax ? "Qwen4-Max" : "Qwen4-Max（未設定）";
      provider.hidden = !hasMax;
      provider.value = selected;
      host.querySelector("[data-model-label]").hidden = hasMax;
      host.querySelector("[data-model-label]").textContent = standard() || "Qwen";
      host.querySelector("[data-quality]").value = quality;
      host.querySelector("[data-quality]").disabled = pending.size > 0;
      provider.disabled = pending.size > 0;
      host.querySelector("[data-status]").textContent = !session()?.access_token ? "ログインが必要です" :
        ready === false && !selected ? "標準AIは準備中" :
        day === today() && Number.isInteger(remaining) ? "本日 残り " + remaining + " / " + ai.dailyAiLimit + " 回" :
        "全機能で1日" + ai.dailyAiLimit + "回";
      host.querySelector("[data-explain]").textContent = (selected ? "送信先はAlibaba Cloud（有料API）です。" : "送信先はCloudflareです。") +
        (quality === "auto" ? "添削や分析は高精度、ほかは高速で処理します。" :
          quality === "deep" ? "推論を増やします。回答に時間がかかることがあります。" :
          quality === "quality" ? "推論を使って回答します。" : "短い待ち時間を優先します。");
    }
  }

  function mount(host) {
    if (!host || host.classList.contains("career-ai-controls")) return;
    host.classList.add("career-ai-controls");
    host.innerHTML = `<div class="career-ai-row"><strong data-model-label></strong>
      <select data-model aria-label="AIモデル" hidden><option value="">標準モデル</option><option value="qwen4-max">Qwen4-Max</option></select>
      <select data-quality aria-label="AIの処理モード">${Object.entries(choices).map(([v,label]) => '<option value="'+v+'">'+label+'</option>').join("")}</select>
      <span data-status role="status"></span></div><small data-explain></small>`;
    host.querySelector("[data-model]").addEventListener("change", e => {
      if (e.target.value && !root.confirm("Qwen4-Maxを選ぶと、今後のAI送信先がAlibaba Cloud（シンガポール）に変わります。サイト運営者のAPI利用料が発生します。この画面を開いている間、切り替えますか？")) {paint();return;}
      selected = e.target.value;
      paint();
    });
    host.querySelector("[data-quality]").addEventListener("change", e => {
      quality = e.target.value;
      try { root.localStorage.setItem(key, quality); } catch {}
      paint();
    });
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
      model = result.model || "";
      hasMax = Boolean(result.qwen4);
      if (!hasMax) selected = "";
    }
    paint();
  }

  async function refresh() {
    const token = session()?.access_token;
    const id = ++lookup;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(ai.endpoint, {
        headers: token ? {Authorization:"Bearer " + token} : {}, cache:"no-store", signal:controller.signal
      });
      if (!response.ok) return;
      const data = await response.json();
      if (id === lookup && token === session()?.access_token) update(data);
    } catch { /* Allow normal submission to handle network errors. */ }
    finally { clearTimeout(timer); }
  }

  async function send(input, options = {}) {
    const current = session();
    if (!current?.access_token) throw Error("AIを使うには公開版でログインしてください。");
    const {signal:embedded, ...body} = input;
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
        body:JSON.stringify({...body, quality, model:selected || undefined}), signal:controller.signal
      });
      let data;
      try { data = await response.json(); }
      catch { throw Error("AIの応答を読み取れませんでした。しばらく待って再度お試しください。"); }
      if (revision !== owner || controller.signal.aborted) throw Error("送信が中断されました。");
      ++lookup;
      update(data);
      if (!response.ok) throw Error(data.error || "AIに接続できませんでした。");
      return data;
    } catch (error) {
      if (controller.signal.aborted) throw Error(signal?.aborted ? "送信を中止しました。" : "応答に時間がかかっています。高速モードもお試しください。");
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
    selected = "";
    day = "";
    remaining = null;
    paint();
  }

  root.CareerAI = {mount, send, refresh, reset, configure(getSession) {
    session = getSession;
    document.querySelectorAll("[data-ai-controls]").forEach(mount);
    void refresh();
  }};
})(window);

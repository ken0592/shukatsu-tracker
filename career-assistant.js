(function (global) {
  "use strict";

  const MODES = ["plan", "analysis", "interview", "chat", "trends"];
  const TITLES = { plan: "今日の就活プラン", analysis: "就活の自己分析", interview: "模擬面接", chat: "資料を選んで相談", trends: "選考傾向" };
  const PROMPTS = {
    plan: "今日の状況を見て、無理のない就活プランを優先順位つきで提案してください。日付や締切が近いものを先に扱い、各項目の所要時間も目安で示してください。",
    analysis: "選考状況やESから見える強み・一貫性・改善の余地を、根拠とともに整理してください。断定せず、本人に確認する問いも最後に添えてください。",
    trends: "登録された選考状況を集計し、進捗の偏りや次に取れる行動を短く分析してください。データにない率や因果関係は作らないでください。",
    interview: "模擬面接を始めてください。選んだ企業と選考情報に合わせて質問を一つずつ出し、回答を受けたら自然な追質問をしてください。面接官として振る舞い、回答の途中で評価を挟まないでください。",
    chat: "就活について、具体的で実行しやすい助言をしてください。情報が足りない場合は一度に一つだけ質問してください。"
  };
  const esc = value => String(value ?? "").replace(/[&<>"']/gu, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const str = value => typeof value === "string" ? value.trim() : "";

  let dialog, mountPoint, currentMode = "chat", currentEntryId = "", history = [], pending = false, attached = false, requestSerial = 0, lastContextSnapshot = null, interviewEnded = false, currentRequest = null;
  const byId = id => dialog?.querySelector(`#${id}`);
  const sendButton = () => dialog?.querySelector(".ca-form [type=submit]");

  function getData() {
    const data = typeof global.SHUKATSU_CAREER_CONTEXT === "function" ? global.SHUKATSU_CAREER_CONTEXT() : {};
    return { entries: Array.isArray(data?.entries) ? data.entries.filter(e => e && !e.deletedAt) : [], session: Boolean(data?.session), remainingToday: data?.remainingToday };
  }
  function redact(value, limit = 10000) {
    const text = Array.from(String(value || "")).slice(0, limit).join("");
    const result = global.SHUKATSU_AI?.redactSensitiveMemo?.(text, limit);
    return typeof result?.text === "string" ? result.text : text;
  }
  function entryName(entry) { return str(entry.companyName) || "企業名未設定"; }
  function statusText(entry) { return [str(entry.trackType), str(entry.status)].filter(Boolean).join(" / ") || "状況未設定"; }
  function esText(entry) {
    const items = Array.isArray(entry.esItems) ? entry.esItems : [];
    return items.flatMap((item, i) => {
      const question = str(item?.question);
      const variants = Array.isArray(item?.variants) ? item.variants : [];
      const answers = variants.map((v, n) => [str(v?.label) || `回答${n + 1}`, str(v?.answer)].filter(Boolean).join("\n")).filter(Boolean);
      return [question ? `設問${i + 1}: ${question}` : "", ...answers].filter(Boolean);
    }).join("\n");
  }
  function jstDate(date = new Date()) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
    const part = type => parts.find(item => item.type === type)?.value || "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  }
  function dayDelta(date, today = jstDate()) {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(String(date || ""))) return null;
    const a = Date.parse(`${today}T00:00:00Z`), b = Date.parse(`${date}T00:00:00Z`);
    return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86400000) : null;
  }
  const closedStatuses = new Set(["内定", "落選", "辞退", "参加済み", "採用", "不採用", "インターン選考通過", "インターン参加決定"]);
  const preSelectionStatuses = new Set(["気になる", "応募予定"]);
  function buildTrendSummary(entries) {
    const rows = Array.isArray(entries) ? entries : [];
    const count = predicate => rows.filter(predicate).length;
    const statuses = new Map();
    const internship = entry => /インターン/.test(entry.trackType) || /インターン参加決定|インターン選考通過|参加済み/.test(entry.status);
    rows.forEach(entry => { const key = str(entry.status) || "状況未設定"; statuses.set(key, (statuses.get(key) || 0) + 1); });
    const statusLines = [...statuses].sort(([a], [b]) => a.localeCompare(b, "ja")).map(([label, total]) => `${label}: ${total}件`);
    return [
      `集計日（日本時間）: ${jstDate()}`,
      `対象選考: ${rows.length}件`,
      `選考進行中: ${count(entry => !closedStatuses.has(str(entry.status)) && !preSelectionStatuses.has(str(entry.status)))}件`,
      `応募前・検討中: ${count(entry => preSelectionStatuses.has(str(entry.status)))}件`,
      `終了: ${count(entry => closedStatuses.has(str(entry.status)))}件`,
      `内定・採用: ${count(entry => !internship(entry) && ["内定", "採用"].includes(str(entry.status)))}件`,
      `インターン合格・参加: ${count(entry => internship(entry) && ["内定","採用","インターン参加決定","インターン選考通過","参加済み"].includes(str(entry.status)))}件`,
      `不採用・落選: ${count(entry => ["不採用", "落選"].includes(str(entry.status)))}件`,
      `辞退: ${count(entry => str(entry.status) === "辞退")}件`,
      `選考ステータス内訳: ${statusLines.join("、") || "なし"}`
    ].join("\n");
  }
  function buildContextPreview(entries, options = {}, redactor = redact) {
    const chosen = new Set((options.selectedIds || []).map(String)), sections = [];
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (!entry || !chosen.has(String(entry.id))) continue;
      const lines = [`企業: ${entryName(entry)}`, `選考: ${statusText(entry)}`];
      if (options.deadlines) {
        const today = options.today || jstDate();
        if (str(entry.deadline)) { const delta = dayDelta(entry.deadline, today); lines.push(`締切: ${entry.deadline}${delta === null ? "" : delta < 0 ? `（${Math.abs(delta)}日超過）` : delta === 0 ? "（今日）" : `（あと${delta}日）`}`); }
        if (str(entry.eventDate)) { const delta = dayDelta(entry.eventDate, today); lines.push(`次の予定: ${entry.eventDate}${delta === null ? "" : delta < 0 ? `（${Math.abs(delta)}日超過）` : delta === 0 ? "（今日）" : `（あと${delta}日）`}${str(entry.eventType) ? ` (${str(entry.eventType)})` : ""}`); }
      }
      if (options.es) { const es = esText(entry); if (es) lines.push(`ES:\n${es}`); }
      sections.push(lines.join("\n"));
    }
    if (options.trends && chosen.size) sections.unshift(buildTrendSummary((Array.isArray(entries) ? entries : []).filter(entry => entry && chosen.has(String(entry.id)))));
    const cleaned = redactor(sections.join("\n\n"), 10000);
    return Array.from(cleaned).slice(0, 10000).join("");
  }
  function selectedContext() {
    const data = getData();
    return buildContextPreview(data.entries, {
      selectedIds: [...dialog.querySelectorAll("[data-context-entry]:checked")].map(el => el.value),
      deadlines: Boolean(dialog.querySelector('[data-context-type="deadlines"]')?.checked),
      es: Boolean(dialog.querySelector('[data-context-type="es"]')?.checked),
      trends: currentMode === "trends"
    });
  }
  function updatePreview() {
    const preview = byId("ca-preview");
    const context = selectedContext();
    if (preview) preview.textContent = context || "企業データは送信されません。必要な項目だけ選べます。";
    const entries = dialog.querySelectorAll("[data-context-entry]:checked").length;
    byId("ca-context-label").textContent = entries ? "送る情報を確認 ・ " + entries + " 選考" : "送る情報を選ぶ";
    const counter = byId("ca-context-count");
    if (counter) counter.textContent = `${Array.from(context).length.toLocaleString("ja-JP")} / 10,000文字`;
    if (lastContextSnapshot !== null && context !== lastContextSnapshot) {
      if (pending) { currentRequest?.abort(); requestSerial++; pending = false; if (sendButton()) sendButton().disabled = false; }
      if (history.length) { newChat(); setStatus("送信する情報を変更したため、会話を新しくしました。"); }
    }
    lastContextSnapshot = context;
  }
  function appendMessage(role, text) {
    const log = byId("ca-log"), item = document.createElement("article");
    item.className = `ca-message ${role}`;
    const label = document.createElement("strong"); label.textContent = role === "user" ? "あなた" : "AI";
    const body = document.createElement("p"); body.textContent = text;
    item.append(label, body); log.append(item); log.scrollTop = log.scrollHeight;
  }
  function mountCareerAiControls() {
    const host = byId("ca-ai-controls");
    if (host && typeof global.CareerAI?.mount === "function" && !host.dataset.mounted) {
      global.CareerAI.mount(host);
      host.dataset.mounted = "true";
    }
  }
  function makeDialog() {
    if (dialog) return dialog;
    dialog = document.createElement("dialog"); dialog.className = "career-assistant"; dialog.setAttribute("aria-labelledby", "ca-title");
    dialog.innerHTML = `<div class="ca-shell">
      <header class="ca-header"><div><p class="eyebrow">CAREER COMPANION</p><h2 id="ca-title">就活アシスタント</h2></div><button class="icon-button" type="button" data-close aria-label="閉じる">×</button></header>
      <nav class="ca-modes" aria-label="相談メニュー">${MODES.map(mode => `<button type="button" data-mode="${mode}">${TITLES[mode]}</button>`).join("")}</nav>
      <div class="ca-layout"><section class="ca-main"><div class="ca-mode-heading"><div><span class="ca-mode-icon" aria-hidden="true">✦</span><h3 id="ca-mode-title"></h3></div><button type="button" class="secondary-button small-button" data-new>新しい相談</button></div>
        <p id="ca-mode-intro" class="ca-intro"></p><div class="ca-interview-select" hidden><label for="ca-company">面接する企業</label><select id="ca-company"></select></div><div id="ca-ai-controls" class="ca-ai-controls" aria-label="AIモデル・利用状況"></div>
        <div class="ca-log" id="ca-log" aria-live="polite" aria-label="相談内容"></div>
        <form class="ca-form"><label class="visually-hidden" for="ca-question">メッセージ</label><textarea id="ca-question" rows="2" maxlength="1000" placeholder="相談したいことを書く（最大1,000文字）"></textarea><div class="ca-form-actions"><span id="ca-status" role="status" aria-live="polite"></span><div><button class="secondary-button small-button" type="button" data-feedback hidden>面接を終えて講評</button><button class="primary-button" type="submit">送信</button></div></div></form>
      </section><details class="ca-context" open><summary id="ca-context-label">送る情報を選ぶ</summary><p>選んだ項目だけを、この相談中のAIに送ります。伏せ字を含む送信内容を下で確認できます。</p>
        <label class="ca-check"><input type="checkbox" data-context-type="companies"><span>企業と選考状況</span></label>
        <label class="ca-check"><input type="checkbox" data-context-type="deadlines"><span>締切・次の予定</span></label>
        <label class="ca-check"><input type="checkbox" data-context-type="es"><span>ESの設問・回答</span></label>
        <div class="ca-batch"><button type="button" data-pick="all">全選考</button><button type="button" data-pick="active">進行中だけ</button><button type="button" data-pick="none">選択を解除</button></div><div id="ca-company-checks" class="ca-company-checks"></div><div class="ca-preview-heading"><strong>AIに送るプレビュー</strong><span id="ca-context-count"></span></div><pre id="ca-preview" class="ca-preview"></pre><p class="ca-privacy">選んだ資料・質問と直近10往復を送ります。閉じると会話は消えます。個人情報やログイン情報は入力しないでください。</p>
      </details></div>
    </div>`;
    (mountPoint || document.body).append(dialog);
    mountCareerAiControls();
    dialog.addEventListener("click", event => {
      const pick = event.target.closest("[data-pick]")?.dataset.pick;
      if (pick) {
        dialog.querySelector('[data-context-type="companies"]').checked = true;
        renderCompanyChecks();
        if (currentMode === "plan" && pick !== "none") dialog.querySelector('[data-context-type="deadlines"]').checked = true;
        const active = new Set(getData().entries.filter(e=>!closedStatuses.has(e.status)).map(e=>String(e.id)));
        dialog.querySelectorAll("[data-context-entry]").forEach(item => {
          item.checked = pick === "all" || (pick === "active" && active.has(item.value));
        });
        updatePreview();
      }
      const modeButton = event.target.closest("[data-mode]"); if (modeButton) setMode(modeButton.dataset.mode);
      if (event.target.closest("[data-close]")) close();
      if (event.target.closest("[data-new]")) { byId("ca-question").value = ""; newChat(); byId("ca-question").focus(); }
      if (event.target.closest("[data-feedback]")) sendFeedback();
      if (event.target.matches('[data-context-type="companies"]')) renderCompanyChecks();
      if (event.target.matches("[data-context-entry]")) updatePreview();
    });
    dialog.addEventListener("change", event => { if (event.target.matches("[data-context-type], [data-context-entry], #ca-company")) { if (event.target.id === "ca-company") selectInterviewCompany(event.target.value); updatePreview(); } });
    dialog.querySelector(".ca-form").addEventListener("submit", submit);
    dialog.addEventListener("cancel", event => {event.preventDefault(); close();});
    return dialog;
  }
  function renderCompanyChecks() {
    const host = byId("ca-company-checks"), data = getData(), on = dialog.querySelector('[data-context-type="companies"]')?.checked;
    host.hidden = !on; if (!on) { host.innerHTML = ""; updatePreview(); return; }
    const old = new Set([...host.querySelectorAll("input:checked")].map(el => el.value));
    host.innerHTML = data.entries.length ? data.entries.map(entry => `<label class="ca-check ca-company-check"><input type="checkbox" data-context-entry value="${esc(entry.id)}" ${old.has(String(entry.id)) || (attached && !host.querySelector("input") && String(entry.id) === currentEntryId) ? "checked" : ""}><span>${esc(entryName(entry))}<small>${esc(statusText(entry))}</small></span></label>`).join("") : `<p class="ca-empty">登録企業がありません。</p>`;
    updatePreview();
  }
  function selectInterviewCompany(id) {
    currentEntryId = id; attached = Boolean(id);
    dialog.querySelector('[data-context-type="companies"]').checked = Boolean(id);
    dialog.querySelectorAll("[data-context-entry]").forEach(input => { input.checked = Boolean(id) && input.value === id; });
    renderCompanyChecks();
    byId("ca-question").value = "";
    newChat();
  }
  function setMode(mode) {
    if (!MODES.includes(mode)) mode = "chat";
    if (currentMode !== mode) {
      byId("ca-question").value = "";
      dialog.querySelectorAll("[data-context-type], [data-context-entry]").forEach(item => item.checked = false);
      byId("ca-company-checks").replaceChildren();
      byId("ca-company").value = "";
      lastContextSnapshot = null;
    }
    currentMode = mode; if (mode !== "interview") { currentEntryId = ""; attached = false; }
    dialog.querySelector(".ca-batch").hidden = mode === "interview";
    if (mode === "plan") dialog.querySelector('[data-context-type="deadlines"]').checked = true;
    dialog.querySelectorAll("[data-mode]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.mode === mode)));
    byId("ca-mode-title").textContent = TITLES[mode];
    byId("ca-mode-intro").textContent = ({ plan: "今日の締切や予定から、取りかかる順番を組み立てます。", analysis: "選考とESの内容から、自分の強みや次に試せることを整理します。", trends: "登録した選考の件数を集計し、内定・進行中・辞退・不採用を分けて見ます。企業を選ぶと対象を絞れます。", interview: "企業を選ぶと、その企業向けの質問で練習できます。回答を受けて追質問し、最後に講評します。", chat: "企業情報を添付するか選び、就活のことを自由に相談できます。" })[mode];
    const box = dialog.querySelector(".ca-interview-select"); box.hidden = mode !== "interview";
    byId("ca-question").placeholder = mode === "interview" ? "面接を始めるには「開始」と送信。回答後は追質問します。" : "相談したいことを書く（最大1,000文字）";
    dialog.querySelector("[data-feedback]").hidden = mode !== "interview" || history.length < 2;
    newChat();
    updatePreview();
    mountCareerAiControls();
  }
  function setStatus(text, error = false) { const node = byId("ca-status"); node.textContent = text; node.classList.toggle("error", error); }
  function appendWelcome() {
    byId("ca-log").replaceChildren();
    const greeting = currentMode === "interview" ? "企業を選んで「開始」と送ると、面接官役のAIが最初の質問をします。" : ({ plan: `日本時間の今日（${jstDate()}）を基準に計画します。締切・次の予定を選び、必要なら「プランを作って」と送信してください。`, analysis: "分析に使う企業やESを選び、見てほしい点を添えてください。", trends: "企業と選考状況を選ぶと、採用・進行中・辞退・不採用を分けて集計します。", chat: "ここから新しい相談を始めます。前の会話は引き継ぎません。" })[currentMode];
    appendMessage("assistant", greeting);
  }
  function newChat() {
    if (pending) { currentRequest?.abort(); requestSerial++; pending = false; if (sendButton()) sendButton().disabled = false; }
    interviewEnded = false;
    byId("ca-question").disabled = false;
    sendButton().disabled = false;
    history = []; appendWelcome(); dialog.querySelector("[data-feedback]").hidden = true; setStatus("");
  }
  function cleanHistory(items) { return items.slice(-20).map(item => ({ role: item.role, content: redact(item.content, 1500) })); }
  async function send(mode, question, extra = {}) {
    if (pending) return;
    const data = getData(); if (!data.session) { setStatus("AI相談にはログインが必要です。", true); return; }
    if (!global.CareerAI?.send) { setStatus("AI機能を読み込めません。画面を更新してください。", true); return; }
    if (interviewEnded) return;
    const context = selectedContext();
    if (context !== lastContextSnapshot) {
      updatePreview(); dialog.querySelector(".ca-context").open = true;
      setStatus("資料が更新されました。プレビューを確認して再送してください。", true); return;
    }
    if (Array.from(context).length >= 10000) {
      setStatus("資料が長すぎます。選考を減らしてから送信してください。", true); return;
    }
    if (["plan","trends"].includes(mode) && !context) {
      setStatus("対象にする選考を選んでください。", true);
      dialog.querySelector(".ca-context").open = true;
      byId("ca-context-label").focus(); return;
    }
    pending = true; const serial = ++requestSerial;
    currentRequest = new AbortController();
    const questionLimit = 1000;
    const safeQuestion = Array.from(redact(question, questionLimit)).slice(0, questionLimit).join("");
    const userTurn = extra.feedback ? "ここまでの模擬面接を終了し、回答への具体的な講評をしてください。良かった点、改善点、より伝わる回答例、次の練習課題を含めてください。" : safeQuestion;
    appendMessage("user", userTurn); setStatus("AIが考えています…"); if (sendButton()) sendButton().disabled = true;
    const reqHistory = cleanHistory(history);
    try {
      const result = await global.CareerAI.send({ task: "career", mode, question: userTurn, context, history: reqHistory }, {signal:currentRequest.signal});
      if (serial !== requestSerial || !dialog?.open) return;
      const answer = str(result?.answer) || "回答を受け取れませんでした。もう一度お試しください。";
      appendMessage("assistant", answer); history.push({ role: "user", content: userTurn }, { role: "assistant", content: answer }); history = cleanHistory(history);
      const input = byId("ca-question"); if (input?.value.trim() === question.trim()) input.value = "";
      const left = Number.isFinite(result?.remainingToday) ? `（本日の残り${result.remainingToday}回）` : "";
      setStatus(`回答しました${left}`);
      interviewEnded = Boolean(extra.feedback);
      if (currentMode === "interview") dialog.querySelector("[data-feedback]").hidden = interviewEnded || history.length < 4;
      if (interviewEnded) { byId("ca-question").disabled = true; setStatus("面接終了 ・ 新しい相談から再開できます。"); }
    } catch (error) {
      if (serial === requestSerial && dialog?.open) { appendMessage("assistant", `送信できませんでした。入力は残してあります。${error?.message ? ` ${error.message}` : ""}`); setStatus("通信に失敗しました。再試行できます。", true); }
    } finally { if (serial === requestSerial) { pending = false; if (dialog?.open && sendButton()) sendButton().disabled = interviewEnded; } }
  }
  function submit(event) {
    event.preventDefault(); const input = byId("ca-question"), raw = input.value.trim();
    if (pending || interviewEnded) return;
    const validIds = new Set(getData().entries.map(entry => String(entry.id)));
    dialog.querySelectorAll("[data-context-entry]").forEach(item => { if (!validIds.has(item.value)) item.checked = false; });
    if (lastContextSnapshot !== selectedContext()) { updatePreview(); setStatus("資料が変わりました。送信前に確認してください。", true); return; }
    let question = raw || PROMPTS[currentMode];
    if (currentMode === "interview" && !currentEntryId) { setStatus("面接する企業を選んでください。", true); byId("ca-company").focus(); return; }
    if (currentMode === "interview" && ![...dialog.querySelectorAll("[data-context-entry]:checked")].some(el=>el.value===currentEntryId)) {
      setStatus("対象の選考を「送る情報」で選んでください。",true); dialog.querySelector(".ca-context").open = true; return;
    }
    if (!raw && history.length) { setStatus("続きのメッセージを入力してください。",true); return; }
    if (!raw && currentMode === "chat") { setStatus("相談内容を入力してください。",true); return; }
    const mode = currentMode; if (mode === "interview" && history.length === 0 && !raw) question = PROMPTS.interview;
    send(mode, question);
  }
  function sendFeedback() { if (currentMode === "interview" && history.length) send("interview_feedback", "", { feedback: true }); }
  function open(options = {}) {
    makeDialog(); const mode = MODES.includes(options.mode) ? options.mode : "chat";
    currentEntryId = options.entryId ? String(options.entryId) : ""; attached = Boolean(currentEntryId);
    dialog.querySelectorAll("[data-context-type], [data-context-entry]").forEach(input => { input.checked = false; });
    byId("ca-company-checks").replaceChildren();
    setMode(mode);
    const company = byId("ca-company"), entries = getData().entries;
    company.innerHTML = `<option value="">企業を選択</option>` + entries.map(entry => `<option value="${esc(entry.id)}">${esc(entryName(entry))} ・ ${esc(entry.trackType || "")}</option>`).join("");
    if (currentEntryId && entries.some(entry => String(entry.id) === currentEntryId)) company.value = currentEntryId;
    if (attached) { dialog.querySelector('[data-context-type="companies"]').checked = true; renderCompanyChecks(); }
    else if (dialog.querySelector('[data-context-type="companies"]').checked) renderCompanyChecks();
    dialog.querySelector(".ca-context").open = !global.matchMedia("(max-width:760px)").matches || ["plan","trends"].includes(mode);
    if (!dialog.open) dialog.showModal();
    updatePreview();
    global.CareerAI?.refresh?.();
    dialog.querySelector(".ca-layout").scrollTop = 0;
    if (!global.matchMedia("(max-width:760px)").matches) byId("ca-question").focus();
  }
  function close() {
    if (dialog?.open) dialog.close();
    requestSerial++; pending = false; currentRequest?.abort();
    lastContextSnapshot = null; history = []; currentEntryId = ""; attached = false;
    if (dialog) {
      byId("ca-log").replaceChildren(); byId("ca-question").value = ""; byId("ca-company").replaceChildren();
      dialog.querySelectorAll("[data-context-type], [data-context-entry]").forEach(input => { input.checked = false; });
      byId("ca-company-checks").replaceChildren(); byId("ca-preview").textContent = "企業データは送信されません。必要な項目だけ選べます。";
    }
  }
  function mount(where) { if (where instanceof HTMLElement) mountPoint = where; return makeDialog(); }

  global.CareerAssistant = { open, close, reset:close, mount, buildContextPreview, buildTrendSummary };
  if (document.readyState !== "loading") makeDialog(); else document.addEventListener("DOMContentLoaded", makeDialog, { once: true });
})(window);

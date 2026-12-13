"use strict";

const ai = require("../ai.js");
const tasks = require("../lib/ai-tasks.js");
const { randomUUID } = require("node:crypto");

const SUPABASE_URL = process.env.SUPABASE_URL || "https://fqsacoijtxgzsnvluecy.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_49ZKBFL3sb9DeJhPt5EXrg_YKvAsptw";
const CLOUDFLARE_MODEL = process.env.CLOUDFLARE_AI_MODEL || ai.defaultCloudflareModel;

module.exports = async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store, max-age=0");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  response.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");

  if (request.method === "GET") {
    const accessToken = readBearerToken(request.headers?.authorization);
    const day = tasks.dayJst();
    const quota = accessToken && await authenticateUser(accessToken)
      ? await manageQuota(accessToken, "check", null, day) : null;
    return response.status(200).json({
      ready: Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_AI_TOKEN),
      loginRequired: true, model: CLOUDFLARE_MODEL, qwen4: tasks.qwen4Ready(),
      remainingToday: quota?.remaining ?? null, day
    });
  }

  if (request.method !== "POST") {
    response.setHeader("Allow", "GET, POST");
    return response.status(405).json({ error: "この操作には対応していません。" });
  }

  const contentType = String(request.headers?.["content-type"] || "");
  if (!/^application\/json(?:\s*;|$)/iu.test(contentType)) {
    return response.status(415).json({ error: "JSON形式で送信してください。" });
  }
  const contentLength = Number(request.headers?.["content-length"] || 0);
  const bodyLimit = request.body?.task === "image" ? 3 * 1024 * 1024 :
    request.body?.task === "career" ? 192 * 1024 : 64 * 1024;
  if (contentLength > bodyLimit || Buffer.byteLength(typeof request.body === "string" ? request.body : JSON.stringify(request.body ?? "")) > bodyLimit) {
    return response.status(413).json({ error: "送信内容が大きすぎます。" });
  }

  const accessToken = readBearerToken(request.headers.authorization);
  if (!accessToken) return response.status(401).json({ error: "ログインし直してから、もう一度お試しください。" });

  const user = await authenticateUser(accessToken);
  if (!user) return response.status(401).json({ error: "ログインし直してから、もう一度お試しください。" });

  const payload = readPayload(request.body);
  if (!payload) return response.status(400).json({ error: "JSON形式の送信内容を確認してください。" });
  const task = payload.task || (typeof payload.memo === "string" ? "cards" : "");
  if (!["cards", "faq", "es-review", "image", "career"].includes(task)) {
    return response.status(400).json({ error: "AIの処理種類を確認してください。" });
  }
  const enhanced = task === "es-review" && payload.enhanced === true;
  let protectedInput;
  let base;
  if (task === "career" || task === "image" || task === "es-review") {
    try {
      if (task === "es-review" && !enhanced) {
        const prepared = ai.prepareEsReview(payload);
        protectedInput = { total: prepared.total };
        base = ai.buildEsReviewRequest(prepared.value);
      } else {
        const result = tasks.prepareExtra(task, payload);
        protectedInput = { total: result.total };
        base = result.request;
      }
    } catch (error) {
      return response.status(400).json({ error: String(error?.message || "送信内容を確認してください。") });
    }
  } else {
    const inputName = task === "faq" ? "question" : "memo";
    const maxLength = task === "faq" ? ai.maxFaqChars : ai.maxMemoChars;
    const input = typeof payload[inputName] === "string" ? payload[inputName].trim() : "";
    if (!input) {
      return response.status(400).json({ error: task === "faq" ? "AIへの質問を入力してください。" : "整理するメモを入力してください。" });
    }
    let normalizedInput;
    try {
      normalizedInput = ai.normalizeMemoText(input);
    } catch (error) {
      return response.status(400).json({ error: String(error?.message || "テキスト形式を確認してください。") });
    }
    if (ai.countCharacters(normalizedInput) > maxLength) {
      const label = task === "faq" ? "質問" : "メモ";
      return response.status(413).json({ error: `${label}は${maxLength.toLocaleString("ja-JP")}文字以内にしてください。途中で切らず、内容を分けてお試しください。` });
    }

    // ブラウザ側の処理を信用せず、サーバーでも必ず同じ伏せ字処理を行う。
    protectedInput = ai.redactSensitiveMemo(normalizedInput, maxLength);
    if (!protectedInput.text.trim()) {
      return response.status(400).json({ error: "個人情報を隠すと、AIが回答できる文章が残りませんでした。" });
    }
    if (task === "cards") {
      const candidateCount = ai.countMemoCardCandidates(protectedInput.text);
      if (candidateCount > ai.maxCards) {
        return response.status(422).json({
          error: `AIに送る会社・選考候補が${candidateCount}件あります。一度に整理できるのは${ai.maxCards}件までのため、内容を分けてお試しください。`
        });
      }
    }
  }

  let route;
  try {
    base ||= task === "faq" ? ai.buildFaqRequest(protectedInput.text, payload.history) : ai.buildRequest(protectedInput.text);
    route = tasks.route(task, payload, base, CLOUDFLARE_MODEL);
  } catch (error) {
    return response.status(400).json({ error: String(error?.message || "AIの設定を確認してください。") });
  }
  if (!route.useMax && !(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_AI_TOKEN)) {
    return response.status(503).json({ error: "公開AIはただいま準備中です。" });
  }

  const ticket = randomUUID();
  const day = tasks.dayJst();
  const quota = await manageQuota(accessToken, "reserve", ticket, day);
  if (!quota) return response.status(503).json({error: "利用回数を確認できません。少し待ってからお試しください。"});
  if (!quota.isAllowed) {
    response.setHeader("Retry-After", String(secondsUntilJstTomorrow()));
    return response.status(429).json({ error: "本日の利用回数の上限です。処理中の回答があれば完了をお待ちください。", remainingToday: 0, day });
  }

  const provider = await runProvider(route);
  let result;
  let failure;
  if (!provider.ok) {
    const busy = provider.status === 429;
    if (busy) response.setHeader("Retry-After", "60");
    console.error("AI provider failed", { status: provider.status, task, model: route.model });
    failure = { status: busy ? 429 : 502, message: busy
      ? "AIが混み合っています。1分ほど待ってお試しください。"
      : "AIの応答に失敗しました。高速モードにするか、内容を短くしてお試しください。" };
  } else {
    try {
      result = tasks.parseResult(task, provider.payload, enhanced);
    } catch (error) {
      failure = {status: 422, message: error.message};
    }
  }
  const final = await manageQuota(accessToken, failure ? "release" : "commit", ticket, day);
  if (failure) {
    return response.status(failure.status).json({
      error: failure.message + (final?.isAllowed ? " 今回の利用回数は消費していません。" : " 仮確保した枠は2分以内に戻ります。"),
      remainingToday: final?.remaining ?? null, day
    });
  }
  if (!final?.isAllowed) {
    return response.status(503).json({error:"利用回数の確定に失敗しました。少し待ってから再度お試しください。"});
  }
  return response.status(200).json({
    ...result, day, model: route.model, quality: route.preset,
    remainingToday: final.remaining, serverRedactions: protectedInput.total
  });
};

function readBearerToken(value) {
  const match = String(value || "").match(/^Bearer\s+([^\s]+)$/i);
  return match && match[1].length <= 4096 ? match[1] : "";
}

function readPayload(body) {
  let payload = body;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      return null;
    }
  }
  return payload && typeof payload === "object" && !Array.isArray(payload) ? payload : null;
}

async function authenticateUser(accessToken) {
  try {
    const result = await fetchWithTimeout(`${SUPABASE_URL}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${accessToken}`
      }
    }, 5000);
    if (!result.ok) return null;
    const user = await result.json();
    return user?.id && user?.email_confirmed_at ? { id: String(user.id) } : null;
  } catch {
    return null;
  }
}

async function manageQuota(accessToken, operation, ticket, day) {
  try {
    const response = await fetchWithTimeout(`${SUPABASE_URL}/rest/v1/rpc/manage_ai_quota`, {
      method: "POST",
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({operation, ticket, usage_day:day})
    }, 5000);
    if (!response.ok) return null;
    const payload = await response.json();
    const row = Array.isArray(payload) ? payload[0] : payload;
    if (typeof row?.is_allowed !== "boolean" || !Number.isInteger(row.remaining) || row.remaining < 0 || row.remaining > ai.dailyAiLimit) return null;
    return {isAllowed:row.is_allowed, remaining:row.remaining};
  } catch {
    return null;
  }
}

async function runProvider({useMax, model, request}) {
  const url = useMax
    ? `https://${process.env.QWEN4_WORKSPACE_ID}.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/chat/completions`
    : `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(process.env.CLOUDFLARE_ACCOUNT_ID)}/ai/run/${model}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 42000);
  try {
    const result = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${useMax ? process.env.QWEN4_API_KEY : process.env.CLOUDFLARE_AI_TOKEN}`,
        "Content-Type": "application/json"
      },
      redirect: "error",
      body: JSON.stringify(request),
      signal: controller.signal
    });
    return {ok:result.ok, status:result.status, payload:result.ok ? await result.json() : null};
  } catch {
    return {ok:false, status:502};
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function secondsUntilJstTomorrow(now = new Date()) {
  const shifted = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const nextMidnightUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() + 1
  ) - 9 * 60 * 60 * 1000;
  return Math.max(1, Math.ceil((nextMidnightUtc - now.getTime()) / 1000));
}

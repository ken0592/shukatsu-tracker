"use strict";
const icons = require("../company-icons.js");
const { addCommonsIconUrls } = require("../lib/commons-icon.js");
const { articleTitles, companyArticles, applyArticles, confirmReading } = require("../lib/company-articles.js");
const { findSiteIcons } = require("../lib/site-icons.js");
const cache = new Map();
const pending = new Map();
let coolingUntil = 0;
let articleCoolingUntil = 0;
const userAgent = "ShukatsuTracker/1.0 (https://github.com/ken0592/shukatsu-tracker)";

async function wikimedia(parameters, { articles = false, timeout = 5000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const api = articles ? "https://ja.wikipedia.org/w/api.php" : "https://www.wikidata.org/w/api.php";
  try {
    const response = await fetch(api + "?" + new URLSearchParams({ format: "json", ...parameters }), {
      headers: { "User-Agent": userAgent, Accept: "application/json" }, signal: controller.signal, redirect: "error"
    });
    if (response.status === 429) {
      const until = Date.now() + Math.min(300, Math.max(60, Number(response.headers.get("Retry-After")) || 60)) * 1000;
      if (articles) articleCoolingUntil = until;
      else coolingUntil = until;
    }
    if (!response.ok) throw Object.assign(new Error("upstream unavailable"), { retryable: response.status >= 500 });
    const value = await response.json();
    if (value.error) throw new Error("upstream error");
    return value;
  } finally { clearTimeout(timer); }
}

// Keep the original request budget. An early network or 5xx failure in
// either language would otherwise suppress an otherwise valid auto match.
async function lookup(parameters, timeout = 5000) {
  const started = Date.now();
  try { return await wikimedia(parameters, { timeout }); }
  catch (error) {
    const remaining = timeout - (Date.now() - started);
    if (coolingUntil > Date.now() || remaining < 1200 || !error.retryable && !(error instanceof TypeError)) throw error;
    return wikimedia(parameters, { timeout: remaining });
  }
}

async function details(ids, timeout) {
  if (!ids.length) return [];
  const data = await lookup({ action: "wbgetentities", ids: ids.join("|"), props: "claims|labels|aliases|descriptions", languages: "ja|en" }, timeout);
  if (!data.entities || typeof data.entities !== "object" || Array.isArray(data.entities)) throw new Error("invalid result");
  // A company with no site or logo can still acquire a verified infobox
  // logo below. Ranking ignores it until it actually has an image source.
  return icons.companyRecords(data.entities, { includeEmpty: true });
}

async function supplement(records, query, ids, match) {
  const titles = articleTitles(query);
  if (!titles.length) return records;
  // The alias may be English even when the company's article is in Japanese.
  if (match?.name && !titles.includes(match.name)) titles.push(...articleTitles(match.name));
  const data = await wikimedia({
    action: "query", formatversion: "2", titles: titles.join("|"), redirects: "1",
    prop: "pageprops|revisions", ppprop: "wikibase_item|disambiguation", rvprop: "content", rvslots: "main", rvsection: "0"
  }, { articles: true, timeout: 2400 });
  const articles = companyArticles(data, titles);
  const extra = [...articles.keys()].filter((id) => !ids.includes(id));
  const additional = await details(extra, 2400);
  return applyArticles([...records, ...additional], articles, query);
}

async function findRecords(name, { prefix = false } = {}) {
  const query = icons.searchName(name);
  const key = (prefix ? "prefix:" : "") + query.toLowerCase();
  const saved = cache.get(key);
  if (saved && saved.expires > Date.now()) return saved;
  if (pending.has(key)) return pending.get(key);
  if (pending.size >= 2 || coolingUntil > Date.now()) throw new Error("busy");
  const work = (async () => {
    const queries = [{ search: query, language: prefix ? "en" : "ja" }];
    if (!prefix && /^[\x20-\x7e]+$/u.test(query)) queries.push({ search: query, language: "en" });
    else if (!prefix && /[\s・]/u.test(query)) queries.push({ search: query.replace(/[\s・]/gu, ""), language: "ja" });
    const expanded = icons.expandGroupName(query);
    if (expanded !== query) queries.push({ search: expanded, language: "ja" });
    const variant = icons.englishVariant(query);
    if (variant) queries.push({ search: variant, language: "en" });
    const results = await Promise.allSettled(queries.map((parameters) => lookup({
      action: "wbsearchentities", ...parameters, uselang: "ja", limit: prefix ? "12" : "10", type: "item"
    }, prefix ? 2400 : 5000)));
    const searches = results.filter((result) => result.status === "fulfilled" && Array.isArray(result.value.search))
      .map((result) => result.value.search);
    if (!searches.length || coolingUntil > Date.now()) throw new Error("upstream unavailable");
    // Keep the highest hits from both languages, with a single bounded details request.
    const ids = [];
    for (let i = 0; i < 12 && ids.length < 12; i++) {
      for (const search of searches) {
        const id = search[i]?.id;
        if (/^Q\d+$/u.test(id) && !ids.includes(id) && ids.length < 12) ids.push(id);
      }
    }
    let records = await details(ids, prefix ? 2400 : 5000);
    const ranked = icons.rankCandidates(records, query);
    const match = ranked.candidates.find((item) => item.id === ranked.automaticId);
    let ttl = 3600000;
    // Keep the common path at two requests. An optional lookup failure should
    // neither discard valid Wikidata matches nor cache an incomplete result for an hour.
    if (!prefix && (!match?.logos.length || !match.website || match.logos.every((file) => /\.jpe?g$/iu.test(file)))) {
      if (articleCoolingUntil > Date.now()) ttl = 60000;
      else {
        try { records = await supplement(records, query, ids, match); }
        catch { ttl = 60000; }
      }
    }
    const result = { records, complete: searches.length === queries.length, expires: Date.now() + ttl };
    if (result.complete) {
      if (cache.size >= 200) cache.delete(cache.keys().next().value);
      cache.set(key, result);
    }
    return result;
  })();
  pending.set(key, work);
  try { return await work; } finally { pending.delete(key); }
}

module.exports = async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (request.method !== "POST") { response.setHeader("Allow", "POST"); return response.status(405).json({ error: "POSTで送信してください。" }); }
  if (!/^application\/json(?:\s*;|$)/iu.test(request.headers?.["content-type"] || "")) return response.status(415).json({ error: "JSONで送信してください。" });
  let body = request.body;
  if (typeof body === "string") {
    if (body.length > 2000) return response.status(413).json({ error: "送信内容が長すぎます。" });
    try { body = JSON.parse(body); } catch { return response.status(400).json({ error: "送信内容を確認してください。" }); }
  }
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (Array.from(name).length > 120 || icons.companyKey(name).length < 2 || /[\u0000-\u001f\u007f@/:]/u.test(name.normalize("NFKC"))) return response.status(400).json({ error: "企業名を確認してください。" });
  // URL全体・パス・クエリは受け取らず、公開ドメインだけを照合する。
  const rawHint = typeof body?.hint === "string" ? body.hint : "";
  const hint = rawHint.length <= 253 && /^[a-z0-9.-]*$/iu.test(rawHint) ? icons.domainHint(`https://${rawHint}`) : "";
  const tenant = typeof body?.tenant === "string" && /^[a-z][a-z0-9-]{2,30}$/u.test(body.tenant) ? body.tenant : "";
  // An AI-proposed alias is only a search term. Check the user's original name
  // separately against Wikidata, without borrowing the alias's article redirect.
  const original = typeof body?.original === "string" && body.original.length <= 240 ? body.original.trim() : "";
  const verified = icons.verifiedCandidate(name, hint, tenant);
  if (verified) {
    if (original) verified.originalId = icons.verifiedCandidate(original, hint, tenant)?.automaticId || "";
    return response.status(200).json(addCommonsIconUrls(verified));
  }
  try {
    const started = Date.now();
    const initial = await findRecords(name);
    const { complete } = initial;
    let records = initial.records;
    let result = icons.rankCandidates(records, name, hint, tenant);
    const brand = icons.recruitingBrand(name, hint);
    if (complete && brand && !tenant && !result.automaticId && Date.now() - started < 9200) {
      // Search the public group name and the next initial, never the URL.
      // The result must independently pass the full initials and site checks.
      try {
        const more = await findRecords(brand + " " + icons.companyKey(name)[1], { prefix: true });
        const seen = new Set(records.map((item) => item.id));
        records = records.concat(more.records.filter((item) => !seen.has(item.id)));
        result = icons.rankCandidates(records, name, hint, tenant);
      } catch { /* Keep any manual candidates from the original search. */ }
    }
    if (!complete) result.automaticId = "";
    if (complete && original && icons.companyKey(original).length >= 2) {
      result.originalId = icons.rankCandidates(records.map((item) => ({ ...item, articleMatch: false })), original, hint, tenant).automaticId;
    }
    const candidate = result.candidates.find((item) => item.id === result.automaticId);
    if (candidate?.website && original && !result.originalId && !hint && !tenant && articleCoolingUntil <= Date.now()
      && Date.now() - started < 10500 && icons.companyKey(name) === icons.companyKey(candidate.name)) {
      // A phonetic match is weaker than a direct company-name redirect.
      // The client also requires agreement with the independently found site.
      try {
        if (await confirmReading(original, candidate.name, wikimedia)) result.readingId = candidate.id;
      } catch { /* Keep the candidate available for manual selection. */ }
    }
    if (candidate?.website && !candidate.logos.length && Date.now() - started < 12500) {
      candidate.siteIcons = await findSiteIcons(candidate.website, userAgent);
    }
    return response.status(200).json(addCommonsIconUrls(result));
  } catch (error) {
    if (error.message === "busy" || coolingUntil > Date.now()) { response.setHeader("Retry-After", "60"); return response.status(429).json({ error: "検索が混み合っています。" }); }
    return response.status(502).json({ error: "企業情報を取得できませんでした。" });
  }
};

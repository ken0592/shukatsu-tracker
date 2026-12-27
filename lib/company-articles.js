"use strict";
const { companyKey, expandGroupName, englishVariant, commonsFile } = require("../company-icons.js");

// Only request article titles, never a URL from a search or a page.
function articleTitles(query) {
  if (/[|#<>{}\[\]:]/u.test(query)) return [];
  const expanded = expandGroupName(query);
  const names = new Set([query, expanded, expanded.replace(/[\s・]/gu, "")]);
  if (/[\u3041-\u3096]/u.test(query)) names.add(katakana(query));
  if (/^[a-z]{2,6}$/iu.test(query)) names.add(query.toUpperCase());
  return [...names].flatMap((name) => [name, name + " (企業)", name + " (会社)"]);
}

function katakana(name) {
  return name.replace(/[\u3041-\u3096]/gu, (char) => String.fromCharCode(char.charCodeAt(0) + 0x60));
}

// A redirect alone might be a product or a subsidiary. For a spelling
// change require the same trailing company-name text (e.g. 飲料 or ビール)
// and a switch between a kanji and kana spelling of the leading word.
function spellingParts(from, to) {
  const a = katakana(companyKey(from)), b = katakana(companyKey(to));
  let length = 0;
  while (length < Math.min(a.length, b.length) && a.at(-1 - length) === b.at(-1 - length)) length++;
  if (length < 2 || !/^[\p{Script=Han}\p{Script=Katakana}ー]+$/u.test(a.slice(-length))) return null;
  const kanji = /^\p{Script=Han}{2,8}$/u, kana = /^[\p{Script=Katakana}ー]{2,16}$/u;
  const left = a.slice(0, -length), right = b.slice(0, -length);
  if (kanji.test(left) && kana.test(right)) return { word: left, reading: right };
  if (kana.test(left) && kanji.test(right)) return { word: right, reading: left };
  return null;
}

async function confirmReading(original, name, query) {
  const parts = spellingParts(original, name);
  if (!parts) return false;
  const data = await query({ action: "query", formatversion: "2", titles: parts.word,
    prop: "pageprops", ppprop: "defaultsort" }, { articles: true, timeout: 1800 });
  const page = data?.query?.pages?.[0];
  const reading = page?.pageprops?.defaultsort;
  // Sort keys can omit voicing marks or use large kana. Do not guess when
  // the public reading doesn't exactly match the proposed spelling.
  return page?.ns === 0 && page.title === parts.word && typeof reading === "string" && katakana(reading) === parts.reading;
}

function companyArticles(data, titles) {
  const query = data?.query;
  if (!Array.isArray(query?.pages)) throw new Error("invalid articles");
  const accepted = new Set(titles);
  for (const { from, to } of query.normalized || []) {
    if (accepted.has(from)) accepted.add(to);
  }
  const redirected = new Map();
  const baseTitle = (title) => title.replace(/ \((?:企業|会社)\)$/u, "");
  for (const { from, to, tofragment } of query.redirects || []) {
    if (!accepted.has(from) || tofragment) continue;
    accepted.add(to);
    const alias = baseTitle(from), title = baseTitle(to);
    if (spellingParts(alias, title)) redirected.set(to, companyKey(alias));
  }
  const articles = new Map();
  for (const page of query.pages) {
    const id = page.pageprops?.wikibase_item;
    if (page.ns !== 0 || !accepted.has(page.title) || !/^Q\d+$/u.test(id)
      || Object.hasOwn(page.pageprops, "disambiguation")) continue;
    // Use the first company infobox only. Never take an arbitrary image, link or
    // second subsidiary's logo from the rest of the article.
    const lead = page.revisions?.[0]?.slots?.main?.content;
    if (typeof lead !== "string") continue;
    const box = lead.slice(0, 50000).replace(/<!--[\s\S]*?-->/gu, "")
      .match(/\{\{\s*基礎情報[ _]+会社\s*\|([\s\S]*?)(?:\n\s*\}\}|\{\{\s*基礎情報|$)/u)?.[1];
    if (!box || !/(?:^|\n\s*\|)\s*社名\s*=\s*\S/u.test(box)) continue;
    const file = box.match(/(?:^|\n\s*\|)\s*ロゴ\s*=[ \t]*(?:\[\[\s*(?:File|画像|ファイル):\s*)?([^\n|{}\[\]]+)/iu)?.[1].trim();
    const article = { title: baseTitle(page.title), logo: commonsFile(file) };
    if (redirected.has(page.title)) article.spellingAlias = redirected.get(page.title);
    articles.set(id, article);
  }
  return articles;
}

function applyArticles(records, articles, query) {
  const key = companyKey(query);
  const englishKey = companyKey(englishVariant(query));
  return records.map((record) => {
    const article = articles.get(record.id);
    if (!article) return record;
    const title = companyKey(article.title);
    // A redirect may refer to a product or former brand. Require agreement
    // with the entity's names before using it as an abbreviated company name.
    const names = record.names.map(companyKey);
    const articleMatch = title === key || names.includes(key) || (names.includes(title) &&
      (article.spellingAlias === key || katakana(title) === katakana(key) || (englishKey && names.includes(englishKey))
        || (key.length >= 3 && title.startsWith(key))));
    if (!articleMatch) return record;
    const logos = [...record.logos];
    if (article.logo && !logos.length) logos.push(article.logo);
    else if (/\.svg$/iu.test(article.logo) && logos.every((file) => /\.jpe?g$/iu.test(file))) {
      // A regional photo can be the sole Wikidata logo. Use the vector from
      // the matching Japanese company infobox when it is available.
      logos.splice(0, logos.length, article.logo);
    }
    return { ...record, articleMatch, logos };
  });
}

module.exports = { articleTitles, companyArticles, applyArticles, confirmReading };

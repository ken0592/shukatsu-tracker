"use strict";
const { companyKey, expandGroupName, commonsFile } = require("../company-icons.js");

// Only request article titles, never a URL from a search or a page.
function articleTitles(query) {
  if (/[|#<>{}\[\]:]/u.test(query)) return [];
  const expanded = expandGroupName(query);
  const names = new Set([query, expanded, expanded.replace(/[\s・]/gu, "")]);
  if (/^[a-z]{2,6}$/iu.test(query)) names.add(query.toUpperCase());
  return [...names].flatMap((name) => [name, name + " (企業)", name + " (会社)"]);
}

function companyArticles(data, titles) {
  const query = data?.query;
  if (!Array.isArray(query?.pages)) throw new Error("invalid articles");
  const accepted = new Set(titles);
  for (const { from, to } of query.normalized || []) {
    if (accepted.has(from)) accepted.add(to);
  }
  for (const { from, to, tofragment } of query.redirects || []) {
    if (accepted.has(from) && !tofragment) accepted.add(to);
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
    articles.set(id, { title: page.title.replace(/ \((?:企業|会社)\)$/u, ""), logo: commonsFile(file) });
  }
  return articles;
}

function applyArticles(records, articles, query) {
  const key = companyKey(query);
  return records.map((record) => {
    const article = articles.get(record.id);
    if (!article) return record;
    const title = companyKey(article.title);
    // A redirect may refer to a product or former brand. Require agreement
    // with the entity's names before using it as an abbreviated company name.
    const names = record.names.map(companyKey);
    const articleMatch = title === key || names.includes(key) || (key.length >= 3 && title.startsWith(key) && names.includes(title));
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

module.exports = { articleTitles, companyArticles, applyArticles };

(function (global) {
  "use strict";

  // Verified group names only. Do not infer a subsidiary from a shared prefix.
  const verifiedGroups = [
    { id: "Q1345267", name: "サントリー", aliases: ["サントリー", "suntory"],
      domains: ["suntory.co.jp", "suntory.com"], logo: "SUNTORY logo.svg", file: "3/34/SUNTORY_logo.svg" },
    { id: "Q13403399", name: "キリンホールディングス", aliases: ["キリン", "kirin"],
      domains: ["kirinholdings.com", "kirin.co.jp"], logo: "Kirin logo.svg", file: "3/3b/Kirin_logo.svg" }
  ];
  const preferredSiteIcons = new Map([
    ["https://www.suntory.co.jp/", "favicon.ico"],
    ["https://www.kirinholdings.com/", "icon-192.png"],
    ["https://www.kirin.co.jp/", "assets/images/icon-webicon.png"]
  ]);

  function searchName(value) {
    return typeof value === "string" ? value.normalize("NFKC")
      .replace(/株式[会會]社|有限会社|合同会社|\(\s*[株有]\s*\)/gu, " ")
      .replace(/(?:(?:\s+|[【(「\[])\s*(?:(?:20)?\d{2}年?卒(?:向け)?|新卒採用|(?:夏|秋|冬|春)(?:季|期)?(?:インターン(?:シップ)?|選考)|インターン(?:シップ)?|本選考|早期選考|説明会)\s*[】)」\]]?)+\s*$/u, "")
      .replace(/(?:^|\s|,\s*)(?:incorporated|corporation|limited|co\.?\s*,?\s*ltd\.?|inc\.?|corp\.?|ltd\.?)\s*$/iu, "")
      .replace(/\s+/gu, " ").trim() : "";
  }

  function expandGroupName(name) {
    // Expand Japanese group abbreviations without stripping the group designation.
    return name.replace(/([\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー])\s*(ghd|hd|fg)$/iu,
      (_, last, suffix) => last + ({ ghd: "グループホールディングス", hd: "ホールディングス", fg: "フィナンシャルグループ" })[suffix.toLowerCase()]);
  }

  function companyKey(value) {
    return expandGroupName(searchName(value)).toLowerCase().replace(/[\s・.,，。()（）]+/gu, "");
  }

  const englishEndings = new Map([
    ["ソリューションズ", "Solutions"], ["ソリューション", "Solution"],
    ["システムズ", "Systems"], ["システム", "System"], ["サービス", "Services"],
    ["テクノロジーズ", "Technologies"], ["テクノロジー", "Technology"],
    ["コンサルティング", "Consulting"], ["ホールディングス", "Holdings"],
    ["グループ", "Group"], ["ジャパン", "Japan"]
  ]);

  // Keep the entire brand and suffix. A parent brand alone is never a
  // match for a subsidiary with a mixed Latin / katakana name.
  function englishVariant(name) {
    const match = searchName(name).match(/^([a-zA-Z][a-zA-Z0-9&. -]+?)[ ・]*([ァ-ヶー]+)$/u);
    const ending = match && englishEndings.get(match[2]);
    if (!ending) return "";
    const brand = match[1].trim().replace(/([a-z])([A-Z])/gu, "$1 $2");
    return brand.length >= 2 ? brand + " " + ending : "";
  }

  function verifiedCandidate(name, hint = "", tenant = "") {
    const key = companyKey(name).replace(/(?:ホールディングス|グループ|hd|holdings(?:company)?|group)$/u, "");
    const group = verifiedGroups.find((item) => item.aliases.includes(key));
    if (!group) return null;
    const domainMatch = group.domains.some((domain) => hint === domain || hint.endsWith("." + domain));
    const tenantMatch = group.aliases.includes(tenant);
    const website = "https://www." + group.domains[0] + "/";
    const candidate = { id: group.id, name: group.name, website, logos: [group.logo], exact: true,
      source: "https://www.wikidata.org/wiki/" + group.id, description: "企業グループの公式サイト",
      domainMatch: domainMatch || tenantMatch };
    const conflict = hint ? !domainMatch : tenant && !tenantMatch;
    return { candidates: [candidate], automaticId: conflict ? "" : group.id };
  }

  function publicSite(value) {
    if (typeof value !== "string") return "";
    try {
      const url = new URL(value);
      const host = url.hostname.toLowerCase();
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port
        || !host.includes(".") || host.length > 253 || !host.split(".").every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(part))
        || /^(?:\d{1,3}\.){3}\d{1,3}$/u.test(host)
        || /(?:^|\.)(?:localhost|local|internal|home|lan|test|invalid)$/u.test(host)) return "";
      return `https://${host}/`;
    } catch { return ""; }
  }

  function domainHint(value) {
    const site = publicSite(value);
    if (!site) return "";
    const host = new URL(site).hostname.replace(/^www\./u, "");
    return aiValidation()?.isRecruitingHost?.(host) === false ? host : "";
  }

  function matchesDomain(website, hint) {
    const host = domainHint(website);
    return Boolean(host && hint && (host === hint || hint.endsWith(`.${host}`) || host.endsWith(`.${hint}`)));
  }

  // Only use a public brand from a recognisable recruiting host. Never turn
  // tenant IDs, paths, or arbitrary subdomains into external search terms.
  function recruitingBrand(name, hint) {
    const key = companyKey(name);
    const brand = hint?.match(/^(?:www\.)?(?:recruit|recruiting|saiyo|careers?|jobs?|mypage|entry)\.([a-z]{3,20})\.(?:co\.jp|jp|com)$/u)?.[1];
    return brand && /^[a-z]{3,6}$/u.test(key) && brand[0] === key[0] && brand !== key ? brand : "";
  }

  function matchesGroupInitials(names, website, brand, initials) {
    if (!brand) return false;
    const host = domainHint(website);
    return names.some((name) => {
      const words = searchName(name).toLowerCase().split(/[\s-]+/u);
      if (words.length !== initials.length || words[0] !== brand || !words.every((word) => /^[a-z]+$/u.test(word))
        || words.map((word) => word[0]).join("") !== initials) return false;
      // Require the full English name on the corporate domain as a separate
      // check. A group name or a shared first letter alone cannot pick a logo.
      const label = words.join("");
      return [".jp", ".co.jp", ".com"].some((suffix) => host === label + suffix);
    });
  }

  function recruitingTenant(value) {
    const site = publicSite(value);
    if (!site) return "";
    const url = new URL(value);
    const host = new URL(site).hostname;
    let slug = "";
    if (host.endsWith(".saiyo.jp")) {
      slug = host.split(".")[0];
      if (["www", "entry", "mypage", "login"].includes(slug)) return "";
    }
    if (host === "hrmos.co") slug = url.pathname.match(/^\/pages\/([a-z0-9_-]+)(?:\/|$)/iu)?.[1] || "";
    if (host === "job.axol.jp") slug = url.pathname.match(/^\/[a-z]{1,4}\/[sc]\/([a-z0-9_-]+)(?:\/|$)/iu)?.[1] || "";
    slug = slug.replace(/[_-]\d{2,4}$/u, "").toLowerCase();
    return /^[a-z][a-z0-9-]{2,30}$/u.test(slug) ? slug : "";
  }

  // Keep current statements in rank order. Historical logos often remain on Wikidata.
  function claims(entity, property, preferredOnly = false) {
    return (entity.claims?.[property] || [])
      .filter((claim) => (preferredOnly ? claim.rank === "preferred" : claim.rank !== "deprecated") && !claim.qualifiers?.P582?.length)
      .sort((a, b) => Number(b.rank === "preferred") - Number(a.rank === "preferred"))
      .map((claim) => claim.mainsnak?.datavalue?.value);
  }

  function commonsFile(value) {
    return typeof value === "string" && /^[^/\\?#%:\u0000-\u001f]{1,240}\.(?:svg|png|webp|jpe?g)$/iu.test(value)
      ? value : "";
  }

  function companyRecords(entities, { includeEmpty = false } = {}) {
    const records = [];
    for (const entity of Object.values(entities || {}).slice(0, 12)) {
      if (!entity || !/^Q\d+$/u.test(entity.id || "")) continue;
      const names = [entity.labels?.ja?.value, entity.labels?.en?.value,
        ...claims(entity, "P1448").map((item) => item?.text), ...claims(entity, "P1813").map((item) => item?.text),
        ...(entity.aliases?.ja || []).map((item) => item.value), ...(entity.aliases?.en || []).map((item) => item.value)].filter((item) => typeof item === "string");
      const descriptions = [entity.descriptions?.ja?.value, entity.descriptions?.en?.value].filter(Boolean);
      // A university journal can have a matching alias and URL but no description.
      const types = claims(entity, "P31").map((type) => type?.id);
      if (types.includes("Q11605103") || types.includes("Q4167410")) continue;
      if (claims(entity, "P576").length || descriptions.some((text) => /^(?:かつて存在した|かつての日本の企業|現存しない|defunct |former company)/iu.test(text))) continue;
      const business = types.some((id) => ["Q4830453", "Q783794", "Q891723", "Q6881511"].includes(id));
      if (!business && descriptions.length && !/企業|会社|法人|メーカー|銀行|証券|信用|保険|出版|大学|学校|協会|機構|財団|研究所|機関|自治体|病院|事業者|商社|代理店|製造業|小売業|通信業|ゼネコン|百貨店|スタジオ|チェーン|新聞社|放送局|グループ|company|corporation|manufacturer|bank|university|business|firm|agency|organization|institution|conglomerate|publisher|studio|retailer|cooperative|hospital|enterprise|subsidiary|operator|airline/iu.test(descriptions.join(" "))) continue;
      const websites = [...new Set(claims(entity, "P856").map(publicSite).filter((site) => {
        const host = domainHint(site);
        return host && !/(?:^|\.)repo\.nii\.ac\.jp$/u.test(host);
      }))];
      const logos = [...new Set(["P8972", "P154"].map((key) => claims(entity, key).map(commonsFile).find(Boolean)).filter(Boolean))];
      if (!includeEmpty && !websites.length && !logos.length) continue;
      const preferredWebsites = claims(entity, "P856", true).map(publicSite).filter(Boolean);
      const numbers = [...new Set(claims(entity, "P3225").filter((value) => typeof value === "string" && /^[1-9]\d{12}$/u.test(value)))];
      records.push({ id: entity.id, names, websites, preferredWebsites, logos,
        corporationNumber: numbers.length === 1 ? numbers[0] : "", description: (descriptions[0] || "").slice(0, 180) });
    }
    return records;
  }

  // Some renamed companies have two Wikidata entries for the same legal
  // entity. Only combine them with both a matching primary name and P3225.
  function consolidateRecords(records) {
    const groups = new Map();
    for (const item of records) {
      const name = companyKey(item.names[0]);
      const key = item.corporationNumber && name ? item.corporationNumber + ":" + name : item.id;
      const other = groups.get(key);
      if (!other) { groups.set(key, item); continue; }
      const [first, second] = item.articleMatch && !other.articleMatch ? [item, other] : [other, item];
      const combine = (field) => [...new Set([...(first[field] || []), ...(second[field] || [])])];
      groups.set(key, { ...first, names: combine("names"), websites: combine("websites"),
        preferredWebsites: combine("preferredWebsites"), logos: first.logos.length ? first.logos : second.logos });
    }
    return [...groups.values()];
  }

  function rankCandidates(records, name, hint = "", tenant = "") {
    const key = companyKey(name);
    const englishKey = companyKey(englishVariant(name));
    const brand = recruitingBrand(name, hint);
    const candidates = [];
    const matchesTenant = (site) => Boolean(tenant && domainHint(site).split(".").includes(tenant));
    for (const { id, names, websites, preferredWebsites, logos, description, articleMatch } of consolidateRecords(records)) {
      if (!websites.length && !logos.length) continue;
      const siteScore = (site) => (matchesDomain(site, hint) ? 8 : 0) + (matchesTenant(site) ? 4 : 0)
        + (preferredWebsites?.includes(site) ? 2 : 0) + Number(domainHint(site).endsWith(".jp"));
      const website = websites.slice().sort((a, b) => siteScore(b) - siteScore(a))[0] || "";
      const keys = names.map(companyKey).filter(Boolean);
      const groupMatch = matchesGroupInitials(names, website, brand, key);
      const exact = Boolean(key && (keys.includes(key) || articleMatch || groupMatch || (englishKey && keys.includes(englishKey))));
      const domainMatch = matchesDomain(website, hint) || matchesTenant(website) || groupMatch;
      if (!domainMatch && !exact && !keys.some((label) => label.includes(key) || (label.length >= 3 && key.includes(label)))) continue;
      candidates.push({ id, name: (names[0] || name).slice(0, 120), description, website, logos, articleMatch: Boolean(articleMatch),
        source: "https://www.wikidata.org/wiki/" + id, exact, domainMatch });
    }
    candidates.sort((a, b) => Number(b.domainMatch) - Number(a.domainMatch) || Number(b.exact) - Number(a.exact)
      || Number(b.articleMatch) - Number(a.articleMatch) || Number(companyKey(b.name) === key) - Number(companyKey(a.name) === key)
      || Number(Boolean(b.logos.length)) - Number(Boolean(a.logos.length)));
    // Check ambiguity before trimming the displayed list. A domain alone can belong to an entire group.
    const matching = candidates.filter((item) => item.exact && (!hint || matchesDomain(item.website, hint) || (brand && item.domainMatch && !tenant)));
    const strong = matching.filter((item) => item.domainMatch);
    const pool = strong.length ? strong : matching;
    const primary = pool.filter((item) => companyKey(item.name) === key);
    const articles = pool.filter((item) => item.articleMatch);
    // A title + primary name (or an acronym corroborated by the company's domain)
    // can resolve competing aliases. Never break a tie between identical primary names.
    const article = articles.length === 1 ? articles[0] : null;
    const parentOrSchool = (item) => {
      const parent = companyKey(item.name).replace(/(?:ホールディングス|グループ|holdings|group)$/u, "");
      return parent === key || domainHint(item.website).endsWith(".ac.jp");
    };
    const confirmed = article && (primary.length === 1 && primary[0] === article
      && pool.every((item) => item === article || parentOrSchool(item))
      || !primary.length && /^[a-z0-9-]{3,}$/u.test(key) && domainHint(article.website).split(".")[0] === key);
    const automatic = pool.length === 1 ? pool[0] : confirmed ? articles[0] : null;
    const unique = candidates.filter((item, index) => !item.website || candidates.findIndex((other) =>
      domainHint(other.website) === domainHint(item.website)) === index).slice(0, 4);
    return { candidates: unique, automaticId: unique.includes(automatic) ? automatic.id : "" };
  }

  function makeCandidates(entities, name, hint, tenant) {
    return rankCandidates(companyRecords(entities), name, hint, tenant);
  }

  function iconSources(website) {
    const site = publicSite(website);
    if (!domainHint(site)) return [];
    const files = [preferredSiteIcons.get(site), "favicon.svg", "apple-touch-icon.png", "favicon.ico", "favicon.png", "favicon-32x32.png"];
    const sources = [...new Set(files.filter(Boolean))].map((file) => site + file);
    // Some corporate sites serve icons only on the www (or bare) host.
    // Limit this to a plausible registered domain, never a recruiting subdomain.
    const host = new URL(site).hostname;
    const bare = host.replace(/^www\./u, "");
    const parts = bare.split(".");
    // Common country-code registry suffixes are not company domains.
    const registryLabels = /^(?:ac|ad|asn|co|com|ed|edu|firm|gen|go|gov|gr|id|ind|lg|ne|net|or|org|sch)$/u;
    const isApex = (parts.length === 2 && !(parts[1].length === 2 && registryLabels.test(parts[0])))
      || (parts.length === 3 && parts[2].length === 2 && registryLabels.test(parts[1]));
    // RFC 2606 reserves these top-level domains for examples and testing.
    if (isApex && !/\.(?:example|test|invalid|localhost)$/u.test(bare)) {
      const alternate = "https://" + (host.startsWith("www.") ? bare : "www." + bare) + "/";
      for (const file of ["favicon.svg", "apple-touch-icon.png", "favicon.ico"]) sources.push(alternate + file);
    }
    return sources;
  }

  function logoSources(candidate) {
    return (Array.isArray(candidate?.logos) ? candidate.logos : []).slice(0, 2).flatMap((file, index) => {
      if (!commonsFile(file)) return [];
      const link = "https://commons.wikimedia.org/wiki/Special:FilePath/" + encodeURIComponent(file.replace(/ /gu, "_"));
      const group = verifiedGroups.find((item) => item.logo === file);
      const supplied = candidate.logoUrls?.[index];
      let direct = "";
      if (typeof supplied === "string") {
        const match = supplied.match(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/([0-9a-f])\/([0-9a-f]{2})\/([^/?#]+)$/u);
        try {
          if (match && match[1] === match[2][0] && decodeURIComponent(match[3]) === file.replace(/ /gu, "_")) direct = supplied;
        } catch { /* Ignore malformed URLs. */ }
      }
      if (!direct && group) direct = "https://upload.wikimedia.org/wikipedia/commons/" + group.file;
      return direct ? [direct, link] : [link];
    });
  }

  function declaredIcons(candidate) {
    const site = publicSite(candidate?.website);
    if (!domainHint(site) || !Array.isArray(candidate.siteIcons)) return [];
    return candidate.siteIcons.slice(0, 3).filter((url) => typeof url === "string" && url.startsWith(site)
      && publicSite(url) === site && /^[^?#\\\s]+\.(?:ico|png|svg|webp|jpe?g)$/iu.test(url));
  }

  function imageChoices(candidate, includeCommon = true) {
    const logos = logoSources(candidate);
    const choices = [];
    if (logos.length) choices.push({ label: "企業ロゴ", sources: logos });
    const sources = [...new Set([...declaredIcons(candidate), ...(includeCommon ? iconSources(candidate?.website) : [])])];
    if (sources.length) choices.push({ label: "サイトアイコン", sources });
    return choices;
  }

  async function searchByName(name, hint, tenant, signal, original) {
    const request = () => fetch("/api/company-icons", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, hint, tenant, original }), signal });
    let response = await request();
    // A temporary gateway error is not a negative match. Retry only the
    // ordinary search once, never a quota-consuming request or a rate limit.
    if ([502, 503, 504].includes(response.status) && !response.headers.has("Retry-After")) {
      signal.throwIfAborted();
      await new Promise((resolve) => {
        const timer = setTimeout(done, 700);
        function done() {
          clearTimeout(timer);
          signal.removeEventListener("abort", done);
          resolve();
        }
        signal.addEventListener("abort", done, { once: true });
      });
      signal.throwIfAborted();
      response = await request();
    }
    if (!response.ok) {
      const error = new Error(response.status === 429 ? "検索が混み合っています。少し待って再度お試しください。" : "企業名で検索できませんでした。公式サイトURLを入力してお試しください。");
      error.stopBatch = response.status === 429;
      throw error;
    }
    const result = await response.json();
    if (!Array.isArray(result?.candidates)) throw new Error("検索結果を取得できませんでした。");
    return result;
  }

  function aiValidation() {
    return global.SHUKATSU_ICON_AI_VALIDATION || (typeof module !== "undefined" ? require("./icon-ai-validation.js") : null);
  }

  function aiName(value) {
    if (typeof value !== "string" || /[\u0000-\u001f\u007f]/u.test(value) || Array.from(value).length > 120) return "";
    const name = aiValidation()?.companyName(searchName(value));
    return name && companyKey(name).length >= 2 ? name : "";
  }

  // Share only Qwen's name suggestions between the form and bulk runs. Never
  // reuse a choice of company or image, since the site's hints can change.
  let suggestionCaches = new WeakMap();
  function resetAiCache() { suggestionCaches = new WeakMap(); }
  const aiAllowed = () => global.SHUKATSU_AI_PRIVACY?.enabled() !== false;
  global.addEventListener?.("shukatsu-ai-privacy", resetAiCache);

  async function requestAliases(suggest, names, signal) {
    if (!aiAllowed()) throw Error("AIへの送信は設定で無効になっています。");
    signal.throwIfAborted();
    if (!suggestionCaches.has(suggest)) suggestionCaches.set(suggest, new Map());
    const cache = suggestionCaches.get(suggest);
    const keys = names.map((name) => name.toLowerCase());
    const missing = [];
    const slots = keys.map((key, index) => {
      const saved = cache.get(key);
      if (saved && !saved.signal?.aborted && saved.expires > Date.now()) return saved;
      const slot = { key, name: names[index], signal, expires: Date.now() + 600000 };
      missing.push(slot);
      return slot;
    });
    let remainingToday;
    if (missing.length) {
      const work = suggest(missing.map((slot) => slot.name), signal);
      missing.forEach((slot, index) => {
        if (cache.size >= 300) cache.delete(cache.keys().next().value);
        cache.set(slot.key, slot);
        slot.work = work.then((result) => {
          signal.throwIfAborted();
          remainingToday = result.remainingToday;
          delete slot.signal;
          return result.suggestions?.find((item) => item.index === index);
        }).catch((error) => {
          if (cache.get(slot.key) === slot) cache.delete(slot.key);
          throw error;
        });
      });
    }
    const values = await Promise.all(slots.map((slot) => slot.work));
    signal.throwIfAborted();
    return { suggestions: values.flatMap((item, index) => item ? [{ ...item, index }] : []),
      cached: !missing.length, remainingToday };
  }

  // Qwen suggests words, never image URLs. Only the normal lookup can establish
  // an identity for bulk saving. Uncorroborated domains require a separate click.
  async function lookupSuggestions(entry, suggestion, signal) {
    const original = aiName(entry.companyName);
    const hint = domainHint(entry.officialUrl) || domainHint(entry.mypageUrl);
    const tenant = recruitingTenant(entry.mypageUrl);
    const domain = aiValidation().corporateDomain(suggestion?.domain);
    const aliases = [...new Set((Array.isArray(suggestion?.aliases) ? suggestion.aliases : [])
      .map(aiName).filter((name) => name && name.toLowerCase() !== original.toLowerCase()))].slice(0, 2);
    const candidates = new Map(), confirmed = new Set();
    let failure;
    for (const alias of aliases) {
      signal.throwIfAborted();
      let result;
      try { result = await searchByName(alias, hint, tenant, signal, original); }
      catch (error) {
        signal.throwIfAborted();
        if (error.stopBatch) throw error;
        failure = error;
        continue;
      }
      for (const item of result.candidates) {
        if (!item.exact && !item.domainMatch) continue;
        const previous = candidates.get(item.id);
        if (!previous || !previous.logos?.length || (!previous.logos.some((file) => /\.svg$/iu.test(file))
          && item.logos?.some((file) => /\.svg$/iu.test(file)))) candidates.set(item.id, item);
        if (item.id !== result.automaticId || !item.exact) continue;
        const knownSite = hint ? matchesDomain(item.website, hint)
          : tenant && domainHint(item.website).split(".").includes(tenant);
        const readingAndSite = item.id === result.readingId && domain && domainHint(item.website) === domain;
        if (knownSite || (!tenant && item.id === result.originalId && (!hint || item.domainMatch))
          || (!hint && !tenant && readingAndSite)) confirmed.add(item.id);
      }
    }
    const sites = [...candidates.values()].sort((a, b) => Number(matchesDomain(b.website, domain)) - Number(matchesDomain(a.website, domain)));
    const unverified = domain && domainHint("https://" + domain) && !sites.some((item) => item.website) ? domain : "";
    if (!sites.length && !unverified && failure) throw failure;
    return { candidates: sites, aliases, unverified, automaticId: !failure && confirmed.size === 1 ? [...confirmed][0] : "" };
  }

  async function lookupCandidates(entry, signal, manual = false) {
    const name = entry.companyName.trim();
    const official = domainHint(entry.officialUrl) ? publicSite(entry.officialUrl) : "";
    const hint = domainHint(official || entry.mypageUrl);
    const tenant = recruitingTenant(entry.mypageUrl);
    const registered = { id: "official", name, website: official, description: "登録した公式サイト" };
    const verified = verifiedCandidate(name, hint, tenant);
    if (verified?.automaticId) {
      if (official) return { candidates: [{ ...registered, logos: verified.candidates[0].logos }], automaticId: registered.id };
      return verified;
    }
    if (official && !manual) return { candidates: [registered], automaticId: registered.id };
    let result;
    try {
      result = verified || await searchByName(name, hint, tenant, signal);
    } catch (error) {
      if (signal.aborted || !manual || !hint) throw error;
      result = { candidates: [], automaticId: "" };
    }
    if (!manual) {
      const confident = result.candidates.find((item) => item.id === result.automaticId);
      return confident ? { candidates: [confident], automaticId: confident.id } : result;
    }

    // Never contact a My Page host just because it appeared in an import or background search.
    const candidates = result.candidates.slice();
    if (official) {
      const sameSite = candidates.find((item) => item.id === result.automaticId && matchesDomain(item.website, hint));
      if (sameSite) {
        registered.logos = sameSite.logos;
        registered.logoUrls = sameSite.logoUrls;
        if (sameSite.website === registered.website) registered.siteIcons = sameSite.siteIcons;
        registered.source = sameSite.source;
        candidates.splice(candidates.indexOf(sameSite), 1);
      }
      candidates.unshift(registered);
    } else if (hint && !candidates.some((item) => matchesDomain(item.website, hint))) {
      candidates.push({ id: "mypage", name, website: publicSite(entry.mypageUrl), description: "マイページのサイト（要確認）" });
    }
    return { candidates, automaticId: official ? registered.id : result.automaticId };
  }

  // Both the form and bulk setup use the same size checks, timeouts and fallback order.
  function loadIcon(img, sources, signal) {
    return new Promise((resolve) => {
      let index = 0, timer;
      function finish(value) {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        img.onload = img.onerror = null;
        if (!value) img.removeAttribute("src");
        resolve(value);
      }
      const abort = () => finish(null);
      function next() {
        clearTimeout(timer);
        const url = sources[index++];
        if (!url || signal.aborted) return abort();
        // Commons may redirect to the file server. Give that round trip time to finish.
        const isLogo = /^https:\/\/(?:commons|upload)\.wikimedia\.org\//u.test(url);
        timer = setTimeout(next, isLogo ? 8000 : 2600);
        img.onload = () => {
          const width = img.naturalWidth, height = img.naturalHeight;
          if (!(width >= 16 && height >= 16)) return next();
          const size = Math.min(width, height);
          finish({ url, score: Math.min(64, size) * size / Math.max(width, height) });
        };
        img.onerror = next;
        img.src = url;
      }
      img.referrerPolicy = "no-referrer";
      signal.addEventListener("abort", abort, { once: true });
      next();
    });
  }

  function bestImage(images) {
    return images.filter(Boolean).sort((a, b) => b.score - a.score)[0]?.url || "";
  }

  async function officialFallback(name, website, signal) {
    const hint = domainHint(website);
    const result = await searchByName(name, hint, "", signal);
    const match = result.candidates.find((item) => item.id === result.automaticId && matchesDomain(item.website, hint));
    return imageChoices(match, false).length ? match : null;
  }

  async function findAutomaticIcon(entry, { signal, suggestion, onAmbiguous }) {
    if (companyKey(entry.companyName).length < 2 || Array.from(entry.companyName).length > 120) return "";
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    const timer = setTimeout(abort, 30000);
    async function pick(candidate, includeCommon) {
      const choices = imageChoices(candidate, includeCommon);
      const images = await Promise.all(choices.map(({ sources }) => loadIcon(new Image(), sources, controller.signal)));
      // Stopping the batch must discard results. When only the per-company
      // deadline elapsed, keep a loaded image even if another source hung.
      signal.throwIfAborted();
      const best = bestImage(images);
      if (!best) controller.signal.throwIfAborted();
      return best;
    }
    try {
      const result = suggestion
        ? await lookupSuggestions(entry, suggestion, controller.signal)
        : await lookupCandidates(entry, controller.signal);
      if (!result.automaticId && result.candidates.filter((item) => item.exact).length > 1) onAmbiguous?.();
      const candidate = result.candidates.find((item) => item.id === result.automaticId);
      const best = await pick(candidate, true);
      if (best || candidate?.id !== "official" || candidate.logos?.length) return best;

      const match = await officialFallback(entry.companyName.trim(), candidate.website, controller.signal);
      return await pick(match, false);
    } finally {
      clearTimeout(timer); signal.removeEventListener("abort", abort);
    }
  }

  function needsIcon(entry) { return Boolean(entry && !entry.deletedAt && !String(entry.logoUrl || "").trim()); }
  function iconSearchKey(entry) { return JSON.stringify([entry.companyName, entry.officialUrl || "", entry.mypageUrl || ""]); }

  async function fillMissingIcons({ entries, getEntry, save, signal, onProgress = () => {}, findIcon = findAutomaticIcon, suggestAliases }) {
    const targets = entries.filter(needsIcon).map((entry) => ({ id: entry.id, key: iconSearchKey(entry) }));
    const progress = { total: targets.length, completed: 0, saved: 0, missing: 0, skipped: 0, failed: 0, currentName: "", stopped: false, reason: "" };
    const cache = new Map(), retry = [], ambiguous = new Set();
    function unchanged(target) {
      const entry = getEntry(target.id);
      return needsIcon(entry) && iconSearchKey(entry) === target.key ? entry : null;
    }
    for (const target of targets) {
      if (signal.aborted) break;
      const entry = getEntry(target.id);
      progress.currentName = entry?.companyName || "";
      onProgress({ ...progress });
      try {
        if (!needsIcon(entry) || iconSearchKey(entry) !== target.key) { progress.skipped++; continue; }
        let url = cache.get(target.key);
        if (url === undefined) {
          url = await findIcon(entry, { signal, onAmbiguous: () => ambiguous.add(target.key) });
          if (signal.aborted) break;
          cache.set(target.key, url);
        }
        const latest = getEntry(target.id);
        if (!needsIcon(latest) || iconSearchKey(latest) !== target.key) { progress.skipped++; continue; }
        if (!url) {
          progress.missing++;
          if (suggestAliases && !ambiguous.has(target.key)) retry.push(target);
        }
        else if (await save(latest, url) === "saved") progress.saved++;
        else progress.skipped++;
      } catch (error) {
        if (signal.aborted) break;
        progress.failed++;
        if (error.stopBatch) { progress.stopped = true; progress.reason = error.message; break; }
      } finally {
        if (!signal.aborted) progress.completed++;
        onProgress({ ...progress });
      }
    }
    if (retry.length && !progress.stopped && !signal.aborted && aiAllowed()) {
      // Run the ordinary pass first. Only unresolved, still-current company names
      // leave the device for AI, once per name even across multiple tracks.
      const groups = new Map();
      for (const target of retry) {
        const name = aiName(unchanged(target)?.companyName);
        if (!name) continue;
        const key = name.toLowerCase();
        if (!groups.has(key)) groups.set(key, { name, targets: [] });
        groups.get(key).targets.push(target);
      }
      const queue = [...groups.values()];
      cache.clear();
      progress.aiCalls = 0;
      for (let i = 0; i < queue.length && !signal.aborted && !progress.stopped; i += 10) {
        const batch = queue.slice(i, i + 10).filter((group) => group.targets.some(unchanged));
        if (!batch.length) continue;
        progress.currentName = "";
        progress.aiSearching = true;
        onProgress({ ...progress });
        let result;
        try {
          if (signal.aborted) break;
          result = await requestAliases(suggestAliases, batch.map((group) => group.name), signal);
          if (signal.aborted) break;
          if (!result.cached) {
            progress.aiCalls++;
            progress.remainingToday = result.remainingToday;
          }
        } catch (error) {
          if (error.status === 422) continue;
          if (!signal.aborted) progress.reason = "Qwenの再検索を終了しました。" + error.message;
          break;
        }
        for (const [index, group] of batch.entries()) {
          const suggestion = result.suggestions?.find((item) => item.index === index);
          if (!suggestion || !suggestion.aliases?.length) continue;
          for (const target of group.targets) {
            if (signal.aborted || progress.stopped) break;
            const entry = unchanged(target);
            if (!entry) continue;
            progress.currentName = group.name;
            onProgress({ ...progress });
            try {
              if (!cache.has(target.key)) cache.set(target.key, await findAutomaticIcon(entry, { signal, suggestion }));
              const url = cache.get(target.key), latest = unchanged(target);
              if (!url || !latest || signal.aborted) continue;
              if (await save(latest, url) === "saved") {
                progress.saved++;
                progress.missing--;
              }
            } catch (error) {
              if (signal.aborted) break;
              progress.failed++;
              progress.missing--;
              if (error.stopBatch) { progress.stopped = true; progress.reason = error.message; }
            }
          }
        }
        if (result.remainingToday === 0 && i + 10 < queue.length) {
          progress.reason = "本日のAI利用枠を使い切りました。";
          break;
        }
      }
      progress.aiSearching = false;
    }
    progress.stopped ||= signal.aborted;
    progress.currentName = "";
    onProgress({ ...progress });
    return progress;
  }

  function createPicker({ form, panel, button, queryInput, summary, aiPanel, getSuggestAliases }) {
    const { companyName, mypageUrl, officialUrl, logoUrl } = form.elements;
    let timer, controller, aiController, version = 0, automaticLogo = "";
    let aiTimer, aiReadyAt = 0, composing = false;
    const signature = () => JSON.stringify([companyName.value, mypageUrl.value, officialUrl.value, queryInput?.value]);
    function summarize(text, imageUrl = "") {
      if (!summary) return;
      summary.textContent = text;
      if (imageUrl) {
        const preview = document.createElement("img");
        preview.alt = ""; preview.referrerPolicy = "no-referrer"; preview.src = imageUrl;
        preview.onerror = () => { preview.hidden = true; };
        summary.append(preview);
      }
    }
    function clearAi() {
      clearTimeout(aiTimer);
      aiController?.abort();
      aiController = null;
      if (aiPanel) { aiPanel.hidden = true; aiPanel.textContent = ""; }
    }
    function cancel() {
      clearAi();
      clearTimeout(timer); controller?.abort(); version++;
      panel.textContent = "";
      button.disabled = false;
      summarize(logoUrl.value.trim() ? "設定済み" : "");
    }
    function reset() {
      cancel(); automaticLogo = "";
      aiReadyAt = 0; composing = false;
      if (queryInput) queryInput.value = "";
      summarize("");
    }
    function schedule(savedPreview = "") {
      if (automaticLogo && logoUrl.value === automaticLogo) logoUrl.value = "";
      automaticLogo = "";
      if (queryInput) queryInput.value = "";
      cancel();
      if (savedPreview && savedPreview === logoUrl.value) summarize("設定済み", savedPreview);
      if (logoUrl.value.trim() || companyKey(companyName.value).length < 2) return;
      timer = setTimeout(() => search(false), 800);
    }

    function offerAi(previous, current, automatic = false) {
      if (!aiPanel || !current() || !aiPanel.hidden) return;
      const name = aiName(queryInput?.value.trim() || companyName.value);
      if (!name) return;
      aiPanel.hidden = false;
      const note = document.createElement("p");
      note.className = "field-hint";
      aiPanel.append(note);
      if (!aiAllowed()) {
        note.textContent = "AIへの送信は設定で無効になっています。";
        return;
      }
      if (!getSuggestAliases?.()) {
        note.textContent = "公開版にログインすると、Qwenで別名を調べて再検索できます。";
        return;
      }
      const retry = document.createElement("button");
      retry.className = "secondary-button small-button";
      retry.type = "button";
      retry.textContent = "Qwenで再検索";
      retry.hidden = automatic;
      note.textContent = "「" + name + "」だけをCloudflareに送ります。別名などの提案が返るとAI利用枠を1回使います。";
      aiPanel.append(retry);
      async function runAi() {
        const suggest = getSuggestAliases?.();
        if (!current() || !suggest || retry.disabled || (automatic && (composing || logoUrl.value.trim()))) return;
        const request = aiController = new AbortController();
        const active = () => current() && aiController === request && !request.signal.aborted;
        retry.disabled = true;
        button.disabled = true;
        summarize("Qwenで再検索中…");
        note.textContent = "Qwenで「" + name + "」の正式名や英語名を調べています…";
        let quota = "", timeout;
        try {
          const response = await requestAliases(suggest, [name], request.signal);
          if (!active()) return;
          quota = response.cached ? " 前回の提案を再利用しました。" :
            Number.isInteger(response.remainingToday) ? " 本日のAI利用枠は残り" + response.remainingToday + "回です。" : "";
          note.textContent = "企業情報と照合しています…";
          timeout = setTimeout(() => {
            if (!active()) return;
            request.abort();
            button.disabled = false;
            summarize("照合できません");
            note.textContent = "企業情報の照合がタイムアウトしました。通常検索で再度お試しください。" + quota;
          }, 34000);
          const suggestion = response.suggestions?.find((item) => item.index === 0);
          const entry = { companyName: name, officialUrl: officialUrl.value, mypageUrl: mypageUrl.value };
          const result = await lookupSuggestions(entry, suggestion, request.signal);
          if (!active()) return;
          retry.hidden = true;
          const found = result.candidates.length > 0;
          const label = result.aliases.length ? "Qwenの提案「" + result.aliases.join("」「") + "」で再検索しました。" : "";
          note.textContent = label + (found ? "企業名とドメインを確認してください。" : "別名で確認できる企業はありませんでした。") + quota;
          const show = (items, automaticId = "") => {
            const combined = automatic ? items : [...items, ...previous.candidates];
            const candidates = combined.filter((item, i) => combined.findIndex((other) => other.id === item.id) === i);
            const allowAuto = automatic && !queryInput?.value.trim() && !logoUrl.value.trim() && Boolean(automaticId);
            display({ candidates, automaticId }, active, request.signal, allowAuto, { aiResult: true });
          };
          if (found) show(result.candidates, result.automaticId);
          else summarize(result.unverified ? "ドメイン要確認" : "候補なし");
          if (result.unverified) {
            const domain = result.unverified;
            const check = document.createElement("button");
            check.type = "button";
            check.className = "secondary-button small-button";
            check.textContent = "このドメインから画像を探す";
            note.textContent += " Qwenの候補「" + domain + "」は未確認です。公式サイトと確認できた場合だけ接続してください。";
            aiPanel.append(check);
            check.addEventListener("click", () => {
              if (!active() || check.disabled) return;
              check.disabled = true;
              show([{ id: "suggested", name, website: "https://" + domain + "/", description: "Qwenの候補（要確認）" }, ...result.candidates]);
            });
          }
        } catch (error) {
          if (!active()) return;
          summarize(logoUrl.value ? "設定済み" : error.status === 422 ? "候補なし" : "Qwen再検索不可");
          note.textContent = error.message + quota;
          retry.hidden = Boolean(quota) || error.status === 429 || error.status === 422;
          retry.disabled = retry.hidden;
        } finally {
          clearTimeout(timeout);
          if (active()) button.disabled = false;
        }
      }
      retry.addEventListener("click", runAi);
      if (!automatic) return;
      const delay = aiReadyAt - Date.now();
      if (delay > 0) {
        summarize("Qwen再検索待ち");
        aiTimer = setTimeout(runAi, delay);
      } else void runAi();
      return true;
    }

    function display(result, current, signal, allowAuto, { retryOfficial = false, includeCommon = true, aiResult = false } = {}) {
      panel.textContent = "";
      const message = document.createElement("p");
      panel.append(message);
      const options = [];
      let pending = 0, selected = false;
      function apply(option, automatic) {
        if (!current() || !option.image) return;
        if (!aiResult) clearAi();
        else if (aiPanel) aiPanel.hidden = true;
        selected = true;
        logoUrl.value = option.image.url;
        automaticLogo = automatic ? option.image.url : "";
        for (const item of options) item.choose.setAttribute("aria-pressed", String(item === option));
        summarize(automatic ? "自動選択" : "選択済み", logoUrl.value);
        message.textContent = automatic
          ? "アイコンを自動選択しました。企業情報を保存すると反映されます。"
          : "アイコンを選択しました。企業情報を保存すると反映されます。";
      }
      function update() {
        if (!current()) return;
        const ready = options.filter((item) => item.image);
        if (allowAuto && (!selected || automaticLogo)) {
          const matches = ready.filter((item) => item.id === result.automaticId);
          const best = bestImage(matches.map((item) => item.image));
          if (best && best !== logoUrl.value) apply(matches.find((item) => item.image.url === best), true);
        }
        if (selected) return;
        if (ready.length) {
          message.textContent = "企業名とドメインを確認し、使う画像を選んでください。";
          summarize(aiResult ? "Qwenの候補あり" : "候補あり");
          if (!pending && !aiResult && !result.automaticId) offerAi(result, current);
        } else if (pending) {
          message.textContent = "画像を確認しています…";
          if (aiResult) summarize("画像を確認中…");
        } else {
          if (!aiResult && offerAi(result, current, !logoUrl.value.trim())) {
            message.textContent = "通常検索では画像が見つかりませんでした。";
            return;
          }
          message.textContent = result.candidates.length === 1 && result.candidates[0].id === "official"
            ? "公式サイトのアイコンを取得できませんでした。別名や英語名で検索するか、画像URLを指定してください。"
            : (options.length ? "画像を読み込めませんでした。" : "候補が見つかりませんでした。")
              + "別の社名で再検索するか、公式サイトURL・画像URLを入力してください。";
          summarize(logoUrl.value ? "設定済み" : "候補なし");
        }
      }

      for (const candidate of result.candidates.slice(0, 5)) {
        const choices = imageChoices(candidate, includeCommon);
        if (!choices.length) continue;
        const row = document.createElement("div"); row.className = "company-icon-candidate";
        const info = document.createElement("div");
        const title = document.createElement("strong"); title.textContent = candidate.name;
        const site = publicSite(candidate.website);
        const link = document.createElement("a");
        link.href = site || "https://www.wikidata.org/wiki/" + encodeURIComponent(candidate.id);
        link.target = "_blank"; link.rel = "noopener noreferrer";
        link.textContent = site ? new URL(site).hostname : "Wikidataで確認";
        const description = document.createElement("span"); description.textContent = candidate.description || "";
        info.append(title, link, description);
        const images = document.createElement("div"); images.className = "company-icon-options";
        row.append(info, images); panel.append(row);
        let remaining = choices.length, loaded = 0;
        for (const choice of choices) {
          const choose = document.createElement("button");
          choose.type = "button"; choose.disabled = true;
          choose.setAttribute("aria-pressed", "false");
          choose.setAttribute("aria-label", candidate.name + "の" + choice.label + "を使う");
          const img = document.createElement("img"); img.alt = ""; img.width = 36; img.height = 36;
          const label = document.createElement("span"); label.textContent = choice.label;
          choose.append(img, label); images.append(choose);
          const option = { id: candidate.id, choose, image: null };
          options.push(option);
          choose.addEventListener("click", () => apply(option, false));
          pending++;
          loadIcon(img, choice.sources, signal).then(async (image) => {
            if (!current()) return;
            pending--; remaining--;
            option.image = image;
            if (image) {
              loaded++; choose.disabled = false;
              choose.setAttribute("aria-pressed", String(logoUrl.value === image.url));
            }
            else choose.hidden = true;
            if (!remaining && !loaded) row.hidden = true;
            if (!pending && !loaded && retryOfficial && candidate.id === "official" && !candidate.logos?.length) {
              message.textContent = "公式サイトに対応するロゴを探しています…";
              try {
                const match = await officialFallback(candidate.name, candidate.website, signal);
                if (current() && match) {
                  display({ candidates: [match], automaticId: match.id }, current, signal, allowAuto, { includeCommon: false });
                  return;
                }
              } catch { /* The registered site is still available for manual correction. */ }
              if (!current()) return;
            }
            update();
          });
        }
      }
      update();
    }

    async function search(manual) {
      cancel();
      if (manual) aiReadyAt = 0;
      const requestId = version, snapshot = signature();
      const current = () => version === requestId && snapshot === signature();
      const alternate = queryInput?.value.trim();
      const name = alternate || companyName.value.trim();
      if (companyKey(name).length < 2 || Array.from(name).length > 120) {
        panel.textContent = "企業名を2〜120文字で入力してください。"; return;
      }
      const allowAuto = !alternate && !logoUrl.value.trim();
      button.disabled = true;
      panel.textContent = "アイコンを探しています…";
      summarize("検索中…");
      const request = controller = new AbortController();
      const timeout = setTimeout(() => request.abort(), 16000);
      try {
        const result = await lookupCandidates({ companyName: name, officialUrl: alternate ? "" : officialUrl.value,
          mypageUrl: mypageUrl.value }, request.signal, manual);
        if (current()) display(result, current, request.signal, allowAuto, { retryOfficial: !manual });
      } catch (error) {
        if (!current()) return;
        summarize(logoUrl.value ? "設定済み" : "検索できません");
        panel.textContent = error.name === "AbortError" ? "検索がタイムアウトしました。再度お試しください。"
          : error.name === "TypeError" || error.name === "SyntaxError" ? "検索に接続できません。公式サイトURLからも探せます。" : error.message;
        if (!error.stopBatch) offerAi({ candidates: [] }, current);
      } finally {
        clearTimeout(timeout); if (current() && !aiController) button.disabled = false;
      }
    }
    function edit(event) {
      if (composing || event?.isComposing) { cancel(); return; }
      // Start ordinary lookup after 800 ms. Wait a little longer before spending
      // an AI use on a partially typed name, without delaying a slow lookup.
      aiReadyAt = Date.now() + 2000;
      schedule();
    }
    companyName.addEventListener("compositionstart", () => { composing = true; cancel(); });
    companyName.addEventListener("compositionend", () => { composing = false; edit(); });
    for (const input of [companyName, mypageUrl, officialUrl]) input.addEventListener("input", edit);
    logoUrl.addEventListener("input", () => { automaticLogo = ""; cancel(); });
    queryInput?.addEventListener("input", cancel);
    queryInput?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); search(true); }
    });
    button.addEventListener("click", () => search(true));
    return { reset, schedule };
  }

  global.SHUKATSU_ICONS = { searchName, expandGroupName, companyKey, englishVariant, verifiedCandidate, publicSite, domainHint, recruitingTenant, recruitingBrand, matchesDomain, commonsFile, companyRecords, resetAiCache,
    rankCandidates, makeCandidates, iconSources, imageChoices, createPicker, needsIcon, findAutomaticIcon, fillMissingIcons };
  if (typeof module !== "undefined" && module.exports) module.exports = global.SHUKATSU_ICONS;
})(typeof window !== "undefined" ? window : globalThis);

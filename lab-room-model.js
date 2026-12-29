(function (global) {
  "use strict";

  const tracks = Object.freeze(["本選考", "早期選考", "夏インターン", "秋インターン", "冬インターン", "インターン", "その他"]);
  const stages = Object.freeze(["非公開", "応募・ES", "筆記・適性検査", "面接", "最終面接", "インターン参加", "内定"]);
  const collator = new Intl.Collator("ja", { numeric: true, sensitivity: "base" });
  const clean = value => typeof value === "string" ? value.trim() : "";
  const length = value => Array.from(value).length;
  const normalize = value => clean(value).normalize("NFKC").toLowerCase().replace(/\s+/gu, "")
    .replace(/[ぁ-ゖ]/gu, kana => String.fromCharCode(kana.charCodeAt(0) + 0x60));
  function companyKey(value) {
    const raw = normalize(value);
    const key = raw.replace(/^(?:株式会社|有限会社|合同会社|\(株\)|\(有\)|\(同\))/u, "")
      .replace(/(?:株式会社|有限会社|合同会社|\(株\)|\(有\)|\(同\))$/u, "");
    return key || raw;
  }
  function compare(a, b) {
    return collator.compare(companyKey(a), companyKey(b)) || collator.compare(a, b);
  }
  function companies(entries) {
    const names = new Map();
    if (Array.isArray(entries)) for (const entry of entries) {
      if (!entry || entry.deletedAt || entry.deleted_at || entry.trashed || entry.isTrashed) continue;
      const name = clean(entry.companyName);
      const key = companyKey(name);
      if (key && !names.has(key)) names.set(key, name);
    }
    return [...names.values()].sort(compare);
  }

  // These patterns also apply to the company field. Normalize full-width
  // characters before checking. The server must enforce the same rules.
  function hasContact(value) {
    const text = value.normalize("NFKC");
    return /(?:https?:\/\/|www\.|\b[a-z0-9][a-z0-9.-]*\.(?:com|net|org|jp|co|io|me|info|biz|dev|app)(?:\b|\/))/iu.test(text)
      || /[^\s@]+@[^\s@]+\.[^\s@]+/u.test(text)
      || /(?:\+81[\s()-]*[0-9][\s()-]*[0-9][\s()-]*[0-9][\s()-]*[0-9][\s()-]*[0-9][\s()-]*[0-9][\s()-]*[0-9][\s()-]*[0-9][\s()-]*[0-9]|\b0[0-9][0-9\s()\-ー－]{7,14}[0-9]\b)/u.test(text)
      || /(?:\b(?:login\s*id|user\s*id|my\s*page\s*id|line\s*id)|ログイン\s*id|マイページ\s*id|メールアドレス|電話番号|連絡先)(?:\s*[:：=＝]\s*|\s+)\S+/iu.test(text)
      || /\bid\s*[:：=＝]\s*\S+/iu.test(text);
  }
  function buildPost(values = {}) {
    const company = clean(values.company), track = clean(values.track), stage = clean(values.stage), note = clean(values.note);
    if (!company || length(company) > 80) throw new Error("企業名は1〜80文字で入力してください。");
    if (!tracks.includes(track)) throw new Error("選考種別を選んでください。");
    if (!stages.includes(stage)) throw new Error("選考段階を選んでください。");
    if (length(note) > 600) throw new Error("共有メモは600文字以内で入力してください。");
    if (hasContact(company) || hasContact(note)) throw new Error("ID・連絡先・電話番号・URLを削除してから共有してください。");
    const rawYear = values.year == null ? "" : String(values.year).trim();
    const year = rawYear === "" ? null : /^\d{4}$/u.test(rawYear) ? Number(rawYear) : NaN;
    if (year !== null && (!Number.isInteger(year) || year < 2000 || year > 2100)) {
      throw new Error("年度は2000〜2100の整数で入力してください。");
    }
    return { company, year, track, stage, note };
  }
  const seniorNames = Object.freeze([
    "シロクマ", "アオウサギ", "ミドリカメ", "キイロヒヨコ", "アカギツネ", "クロネコ",
    "ムラサキフクロウ", "モモイロイルカ", "ハイイロオオカミ", "シロフクロウ",
    "アカリス", "アオペンギン", "シロウサギ", "キツネ", "カワウソ", "パンダ"
  ]);
  const validSeniorCode = code => typeof code === "string" && /^[A-F0-9]{10}$/u.test(code);
  function seniorLabel(code) {
    if (!validSeniorCode(code)) return "";
    return seniorNames[parseInt(code.slice(0, 4), 16) % seniorNames.length] + "先輩 #" + code.slice(-6);
  }
  function filters({ query = "", year = "", track = "", stage = "", mine = false } = {}) {
    const keyword = normalize(query), keyQuery = companyKey(query);
    const yearFilter = year == null || String(year).trim() === "" || String(year) === "all" ? null : Number(year);
    const trackFilter = track && track !== "all" ? track : "";
    const stageFilter = stage && stage !== "all" ? stage : "";
    const matchesCompany = company => !keyword || normalize(company).includes(keyword)
      || Boolean(keyQuery && companyKey(company).includes(keyQuery));
    const matchesFields = post => (yearFilter === null || post.year === yearFilter)
      && (!trackFilter || post.track === trackFilter)
      && (!stageFilter || (stageFilter.startsWith("status:") ? post.status === stageFilter.slice(7)
        : post.stage === stageFilter && (!post.status || post.status === "非公開")))
      && (mine !== true || post.mine === true);
    return { keyword, matchesCompany, matchesFields };
  }
  function groupPosts(posts, options = {}) {
    const { matchesCompany, matchesFields } = filters(options);
    const groups = new Map();
    if (Array.isArray(posts)) for (const post of posts) {
      if (!post || !clean(post.company) || !matchesFields(post) || !matchesCompany(post.company)) continue;
      const company = clean(post.company), key = companyKey(company);
      if (!groups.has(key)) groups.set(key, { company, posts: [] });
      groups.get(key).posts.push(post);
    }
    return [...groups.values()].sort((a, b) => compare(a.company, b.company));
  }
  function groupSeniors(posts, options = {}) {
    const { keyword, matchesCompany, matchesFields } = filters(options);
    if (keyword === "#") return [];
    const groups = new Map();
    if (Array.isArray(posts)) for (const post of posts) {
      if (!post || !validSeniorCode(post.senior_code) || !clean(post.company)) continue;
      const code = post.senior_code;
      if (!groups.has(code)) groups.set(code, { code, label: seniorLabel(code), posts: [], matched: [] });
      const group = groups.get(code);
      group.posts.push(post);
      const codeQuery = keyword.replace(/^#/u, "");
      const seniorMatch = !keyword || normalize(group.label).includes(keyword)
        || Boolean(codeQuery && code.toLowerCase().includes(codeQuery));
      if (matchesFields(post) && (seniorMatch || matchesCompany(post.company))) group.matched.push(post);
    }
    function latest(group) {
      return group.matched.reduce((year, post) => Number.isInteger(post.year) ? Math.max(year, post.year) : year, 0);
    }
    return [...groups.values()].filter(group => group.matched.length).sort((a, b) =>
      latest(b) - latest(a) || b.matched.length - a.matched.length
      || collator.compare(a.label, b.label) || a.code.localeCompare(b.code));
  }
  const api = { tracks, stages, companies, buildPost, groupPosts, groupSeniors, seniorLabel, companyKey, hasContact };
  global.SHUKATSU_LAB_MODEL = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

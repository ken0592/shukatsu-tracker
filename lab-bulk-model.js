(function (global) {
  "use strict";
  const model = global.SHUKATSU_LAB_MODEL
    || (typeof module !== "undefined" && module.exports ? require("./lab-room-model.js") : null);
  const statuses = Object.freeze(["気になる", "応募済み", "選考中", "採用", "不採用", "辞退"]);
  const sharedStatuses = [...statuses, "非公開"];
  const trim = value => typeof value === "string" ? value.trim() : "";
  const companyKey = company => trim(company).normalize("NFKC").toLowerCase().replace(/\s+/gu, "");
  const keyFor = (company, track, year) => JSON.stringify([companyKey(company), track, year]);
  function validCompany(company) {
    return Boolean(model && company && Array.from(company).length <= 80
      && !/[\u0000-\u001f\u007f]/u.test(company) && !model.hasContact(company));
  }
  function collect(entries, simpleStatus) {
    const rows = [], seen = new Set();
    let skipped = 0;
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (!entry || entry.deletedAt || entry.deleted_at || entry.trashed || entry.isTrashed
        || typeof simpleStatus !== "function" || !trim(entry.status)) {
        skipped++;
        continue;
      }
      const company = trim(entry.companyName), track = trim(entry.trackType);
      let status;
      try { status = simpleStatus(entry.status); } catch { skipped++; continue; }
      if (!validCompany(company) || !model.tracks.includes(track) || !statuses.includes(status)) {
        skipped++;
        continue;
      }
      const key = JSON.stringify([companyKey(company), track, status]);
      if (seen.has(key)) { skipped++; continue; }
      seen.add(key);
      // Only explicitly shared fields cross this boundary.
      rows.push({ company, track, status });
    }
    return { rows, skipped };
  }
  function parseYear(value) {
    const raw = value == null ? "" : String(value).trim();
    if (!raw) return null;
    if (!/^\d{4}$/u.test(raw) || Number(raw) < 2000 || Number(raw) > 2100) {
      throw new Error("年度は空欄か2000〜2100の整数にしてください。");
    }
    return Number(raw);
  }
  function prepare(rows, posts, { year = null, hideStatus = false } = {}) {
    const targetYear = parseYear(year);
    const previous = new Map();
    const otherYears = new Set();
    for (const post of Array.isArray(posts) ? posts : []) {
      if (!post || post.mine !== true || !sharedStatuses.includes(post.status)
        || !model?.tracks.includes(post.track) || !validCompany(trim(post.company))
        || !(post.year == null || Number.isInteger(post.year))
        || typeof post.id !== "string" || !post.id) continue;
      const key = keyFor(post.company, post.track, post.year ?? null);
      if ((post.year ?? null) !== targetYear) otherYears.add(keyFor(post.company, post.track, targetYear));
      if (!previous.has(key)) previous.set(key, post);
    }
    return (Array.isArray(rows) ? rows : []).map(row => {
      const company = trim(row?.company), track = trim(row?.track), status = trim(row?.status);
      if (!validCompany(company) || !model?.tracks.includes(track) || !statuses.includes(status)) {
        throw new Error("共有できる企業名・選考種別・進捗を確認してください。");
      }
      const key = keyFor(company, track, targetYear);
      const old = previous.get(key);
      const sharedStatus = hideStatus ? "非公開" : status;
      const item = { company, track, status: sharedStatus, year: targetYear };
      const kind = !old ? "new" : old.status === sharedStatus ? "same" : "update";
      if (kind === "update") {
        item.previous_id = old.id;
        item.previous_status = old.status;
      }
      const otherYear = !old && otherYears.has(key);
      // Presets cannot undo a previous choice to withhold a result, or repost under a new year.
      const manualOnly = otherYear || item.previous_status === "非公開";
      return { kind, item, listed: Boolean(old?.senior_code), key, otherYear, manualOnly };
    });
  }
  const api = { collect, prepare };
  global.SHUKATSU_LAB_BULK_MODEL = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

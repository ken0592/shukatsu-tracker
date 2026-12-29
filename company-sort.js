(function (global) {
  "use strict";

  const extra = new Set(["smart", "frequent", "progress", "event", "industry", "created", "stale"]);
  const progressRanks = new Map(["選考中", "応募済み", "気になる", "採用", "不採用", "辞退"]
    .map((status, index) => [status, index]));
  function isExtra(mode) {
    return extra.has(mode);
  }

  // Dates in normalized records use YYYY-MM-DD. Null sorts last, including
  // when newest/oldest is inverted for a company's registration or update.
  function rankGroups(groups, mode, { today, weekEnd, priorityScore, simpleStatus, compareCompanyNames, collator, usage }) {
    if (!isExtra(mode)) return groups.slice();
    const useSmart = mode === "smart" || mode === "frequent";
    function compare(a, b) {
      for (let i = 0; i < a.length; i++) {
        if (a[i] === b[i]) continue;
        if (a[i] === null) return 1;
        if (b[i] === null) return -1;
        const order = mode === "industry" ? collator.compare(a[i], b[i]) : a[i] < b[i] ? -1 : 1;
        if (order) return order;
      }
      return 0;
    }

    function entryRank(entry) {
      if (mode === "industry") {
        return [String(entry.industry || "").normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase() || null];
      }
      if (mode === "created" || mode === "stale") {
        const time = Date.parse(mode === "created" ? entry.createdAt : entry.updatedAt);
        // Choose the earliest registration or the most recent edit in the company.
        return [Number.isFinite(time) ? (mode === "created" ? time : -time) : null];
      }
      const progress = progressRanks.get(simpleStatus(entry.status)) ?? progressRanks.size;
      const finished = progress >= progressRanks.get("採用");
      const appointmentsOnly = mode === "event";
      let event = null;
      let time = "";
      const consider = (day, clock, type) => {
        if (!day || day < today || (appointmentsOnly && type === "ES締切")) return;
        if (!event || day < event || (day === event && (clock || "24:00") < (time || "24:00"))) {
          event = day;
          time = clock || "";
        }
      };
      consider(entry.eventDate, entry.eventTime, entry.eventType);
      for (const row of entry.additionalEvents || []) consider(row.date, row.time, row.type);
      if (mode === "event") {
        if (finished) return [2, null];
        return event ? [0, event, time || null] : [1, null];
      }
      const next = entry.deadline >= today && (!event || entry.deadline < event) ? entry.deadline : event;
      const priority = priorityScore(entry.priority);
      if (mode === "progress") return [progress, priority, next];
      if (finished) return [2, null, null, null, null];
      const soon = next && next <= weekEnd ? next : null;
      return [soon ? 0 : 1, soon, priority, progress, next];
    }

    // Pick a matching track for the detail button and compute the company's
    // sort key in one pass, before sorting. Never change the stored records.
    const ranked = [];
    for (const group of groups) {
      let best = null, lead = null, priority = Infinity, progress = Infinity, next = null;
      for (const entry of group.entries) {
        if (entry.deletedAt) continue;
        const key = entryRank(entry);
        if (!best || compare(key, best) < 0) {
          best = key;
          lead = entry;
        }
        if (useSmart && key[0] !== 2) {
          // A company may have its nearest date and highest priority on different tracks.
          priority = Math.min(priority, key[2]);
          progress = Math.min(progress, key[3]);
          if (key[4] && (!next || key[4] < next)) next = key[4];
        }
      }
      if (!lead) continue;
      if (useSmart) {
        const score = usage?.get(group.key) || 0;
        if (best[0] !== 2) best = [best[0], best[1], priority, progress, next];
        if (mode === "frequent") best.unshift(-score);
        else if (best[0] !== 2) best.splice(3, 0, -score);
      }
      if ((mode === "created" || mode === "stale") && best[0] !== null) best = [-best[0]];
      ranked.push({ group, lead, key: best });
    }

    return ranked.sort((a, b) => compare(a.key, b.key) || compareCompanyNames(a.lead, b.lead))
      .map(({ group, lead }) => lead === group.entries[0] ? group
        : { ...group, entries: [lead, ...group.entries.filter(entry => entry !== lead)] });
  }

  const api = { isExtra, rankGroups };
  global.SHUKATSU_SORT = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

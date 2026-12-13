(function (global) {
  "use strict";
  const tracks = ["夏インターン", "秋インターン", "冬インターン", "早期選考", "本選考"];
  function key(entry) {
    return String(entry?.companyName || "").normalize("NFKC").toLowerCase().replace(/[\s　]+/gu, "");
  }
  function resultSummary(branches) {
    // Keep raw decisions separate here. The simplified picker combines
    // internship and hiring success, as well as withdrawal and rejection.
    const decisions = new Set();
    for (const { status, trackType, deletedAt } of branches) {
      if (deletedAt) continue;
      const accepted = status === "内定" || status === "採用";
      if (accepted && (trackType === "本選考" || trackType === "早期選考")) {
        decisions.add("offer");
      } else if ((accepted && trackType?.endsWith("インターン")) ||
        ["インターン選考通過", "インターン参加決定", "参加済み"].includes(status)) {
        decisions.add("internship-success");
      } else if (status === "落選" || status === "不採用") {
        decisions.add("rejected");
      } else if (status === "辞退") {
        decisions.add("withdrawn");
      } else {
        decisions.add("ongoing");
      }
    }
    const mixed = decisions.size > 1;
    if (decisions.has("offer")) return { kind: "offer", label: mixed ? "内定あり" : "内定" };
    if (decisions.has("rejected")) {
      if (!mixed) return { kind: "rejected", label: "不採用" };
      if (decisions.has("internship-success")) return { kind: "mixed", label: "合格・不採用あり" };
      return { kind: "mixed", label: decisions.has("withdrawn") ? "不採用・辞退" : "一部不採用" };
    }
    if (decisions.has("internship-success")) return { kind: "internship-success", label: "インターン合格" };
    if (decisions.has("withdrawn")) return { kind: "withdrawn", label: mixed ? "辞退あり" : "辞退" };
    return null;
  }
  function group(entries) {
    const groups = new Map();
    for (const entry of entries) {
      const identity = key(entry) || `id:${entry.id}`;
      if (!groups.has(identity)) groups.set(identity, { key: identity, companyName: entry.companyName, entries: [] });
      groups.get(identity).entries.push(entry);
    }
    return [...groups.values()];
  }
  function branches(entries, source) {
    return entries.filter((entry) => !entry.deletedAt && key(entry) === key(source))
      .sort((a, b) => (tracks.indexOf(a.trackType) < 0 ? 9 : tracks.indexOf(a.trackType))
        - (tracks.indexOf(b.trackType) < 0 ? 9 : tracks.indexOf(b.trackType)));
  }
  function restorableBranches(entries, source) {
    return entries.filter(entry => entry.deletedAt && key(entry) === key(source)
      && !entries.some(other => !other.deletedAt && key(other) === key(source) && other.trackType === entry.trackType));
  }
  function availableTracks(entries, source) {
    // Trashed selections still occupy the database's unique company/type key.
    const occupied = new Set(entries.filter((entry) => key(entry) === key(source)).map((entry) => entry.trackType));
    return tracks.filter((track) => !occupied.has(track));
  }
  function branchDraft(source, track, id, now) {
    if (!tracks.includes(track)) return null;
    return { id, companyName: source.companyName, industry: source.industry, officialUrl: source.officialUrl,
      logoUrl: source.logoUrl, mypageUrl: source.mypageUrl, mypageId: source.mypageId, priority: source.priority,
      trackType: track, status: "応募予定", esItems: [], esContent: "", interviewNotes: "", memo: "",
      deadline: "", eventDate: "", eventType: "", createdAt: now, updatedAt: now, deletedAt: "" };
  }
  function canMoveToSummer(entries, source) {
    return source && !source.deletedAt && source.trackType === "インターン"
      && !entries.some((entry) => entry.id !== source.id && key(entry) === key(source) && entry.trackType === "夏インターン");
  }
  const api = { tracks, key, group, branches, restorableBranches, availableTracks, branchDraft, canMoveToSummer, resultSummary };
  global.SHUKATSU_GROUPS = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

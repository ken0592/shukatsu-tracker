// The memo remains plain text so tasks round-trip through existing cloud sync and backups.
(function (root) {
  "use strict";
  const taskLabels = {
    "未提出書類": "提出済み", "提出済み": "未提出書類",
    "次にやること": "完了", "完了": "次にやること"
  };

  function splitMemo(value) {
    const sections = [];
    const freeText = [];
    const tasks = [];
    String(value || "").split(/\r?\n/u).forEach((line, index) => {
      const match = line.match(/^\s*【(要点|予定|締切|未提出書類|次にやること|提出済み|完了)】\s*(.+?)\s*$/u);
      if (!match || !match[2].trim()) {
        freeText.push(line);
        return;
      }
      const [, label, text] = match;
      const done = label === "完了" || label === "提出済み";
      const section = { label, text, index, done };
      sections.push(section);
      if (taskLabels[label]) tasks.push(section);
    });
    return { sections, tasks, other: freeText.join("\n").trim() };
  }

  function toggleTask(memo, index, checked) {
    const task = splitMemo(memo).tasks.find(item => item.index === index);
    if (!task || task.done === checked) return memo;
    const lines = memo.split("\n");
    lines[index] = lines[index].replace("【" + task.label + "】", "【" + taskLabels[task.label] + "】");
    return lines.join("\n");
  }

  // Only the chosen name and track can accompany pasted text. Never serialize the entry.
  function forTarget(source, entry) {
    if (!source.trim() || !entry) return source;
    const name = entry.companyName.replace(/[\r\n]+/gu, " ").trim();
    return `【整理先の企業】${name}（${entry.trackType}）\n${source}`;
  }

  function checkTarget(cards, target, entries) {
    if (!target) return cards;
    const current = entries.find(item => item.id === target.id && !item.deletedAt);
    if (!current || current.companyName !== target.companyName || current.trackType !== target.trackType) {
      throw Error("整理先が変更されました。選考を選び直してください。");
    }
    const key = name => String(name || "").normalize("NFKC").toLowerCase().replace(/\s+/gu, "");
    if (cards.length !== 1 || key(cards[0].companyName) !== key(target.companyName) || cards[0].trackType !== target.trackType) {
      throw Error("選んだ企業・選考と読み取った内容が一致しません。文章を見直すか、自動振り分けを選んでください。");
    }
    return [{ ...cards[0], companyName: target.companyName }];
  }

  const organizer = { splitMemo, toggleTask, forTarget, checkTarget };
  if (typeof module === "object" && module.exports) module.exports = organizer;
  else root.SHUKATSU_ORGANIZER = organizer;
})(globalThis);

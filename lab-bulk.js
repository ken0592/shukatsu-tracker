(function (global) {
  "use strict";
  const model = global.SHUKATSU_LAB_BULK_MODEL;
  const finished = new Set(["採用", "不採用", "辞退"]);
  function statusText({ status, track }) {
    if (status === "採用" && ["本選考", "早期選考"].includes(track)) return "採用（内定）";
    if (status === "採用" && track.endsWith("インターン")) return "インターン合格";
    return status;
  }

  function mount({ panel, years, simpleStatus, cancel, submit, notice }) {
    const ui = Object.fromEntries([...panel.querySelectorAll("[data-bulk]")].map(node => [node.dataset.bulk, node]));
    ui.year.add(new Option("非公開", ""));
    for (const year of years) ui.year.add(new Option(year + "年度", year));
    let source = [];
    let published = [];
    let plans = [];
    let checked = new Set();
    let preview = null;
    let selectionOnly = false;
    let description = "";

    function reset() {
      source = [];
      published = [];
      plans = [];
      checked.clear();
      preview = null;
      selectionOnly = false;
      description = "";
      ui.rows.replaceChildren();
      ui.counts.textContent = ui.intro.textContent = ui.skip.textContent = "";
      ui.year.value = "";
      ui.listed.checked = ui.hideStatus.checked = false;
    }

    function start({ entries, hiddenCount = 0 }, posts, fromSelection) {
      reset();
      selectionOnly = fromSelection;
      const { rows, skipped } = model.collect(entries, simpleStatus);
      source = rows;
      published = posts.filter(post => post.mine && post.status);
      description = selectionOnly
        ? "選択した企業の選考です。「気になる」は外してあります。" + (hiddenCount ? " 絞り込みで表示外の" + hiddenCount + "社も含みます。" : "")
        : "企業一覧とアーカイブから、採用・不採用・辞退の選考にチェックを入れました。";
      ui.skip.hidden = !skipped;
      ui.skip.textContent = "説明会・面談・訪問、重複、共有できない企業名など " + skipped + "件を除外しました。";
      pick(selectionOnly ? "applied" : "finished");
    }

    function pick(mode) {
      checked.clear();
      for (const [index, row] of source.entries()) {
        if ((mode === "applied" && row.status !== "気になる") || (mode === "finished" && finished.has(row.status))) checked.add(index);
      }
      edit();
    }

    function line(plan, index, reviewing) {
      const { item, kind, listed } = plan;
      const row = document.createElement(reviewing ? "div" : "label");
      row.className = "lab-bulk-row";
      if (!reviewing) {
        const box = document.createElement("input");
        box.type = "checkbox";
        box.dataset.index = String(index);
        box.checked = checked.has(index) && kind !== "same";
        box.disabled = kind === "same";
        row.append(box);
      }
      const info = document.createElement("span");
      const title = document.createElement("strong");
      title.textContent = item.company;
      const detail = document.createElement("small");
      const text = item.status === "非公開" ? "状況非公開" : statusText(item);
      detail.textContent = item.track + " · " + text;
      if (item.status === "非公開" && !reviewing) detail.textContent += "（現在 " + statusText(source[index]) + "）";
      if (!reviewing && kind === "update") detail.textContent += " ／ 前回 " + item.previous_status;
      if (plan.otherYear) detail.textContent += " ／ 別年度で共有済み";
      if ((kind === "new" && reviewing && preview.p_listed) || listed) detail.textContent += " ／ 先輩検索にも掲載";
      info.append(title, detail);
      const badge = document.createElement("span");
      badge.className = "lab-bulk-kind";
      badge.textContent = { new: "新規", update: "更新", same: "共有済み" }[kind];
      row.append(info, badge);
      return row;
    }

    function selected() {
      return plans.filter((plan, index) => plan.kind !== "same" && checked.has(index));
    }

    function summarize(chosen) {
      const size = chosen.length;
      const unique = new Set(chosen.map(plan => plan.key)).size;
      const companies = new Set(chosen.map(({ item }) => item.company.normalize("NFKC").toLowerCase().replace(/\s+/gu, ""))).size;
      const add = chosen.filter(plan => plan.kind === "new").length;
      const duplicate = size !== unique;
      ui.counts.textContent = companies + "社・" + size + "件を選択（新規 " + add + "件／更新 " + (size - add) + "件）";
      if (duplicate) ui.counts.textContent += " 同じ企業・種別の選考は1件に絞ってください。";
      else if (size > 500) ui.counts.textContent += " 一度に500件まで選べます。";
      else if (!size && plans.length && plans.every(plan => plan.kind === "same")) ui.counts.textContent = "すべて同じ内容で共有済みです。";
      ui.next.disabled = !size || size > 500 || duplicate;
      ui.opt.hidden = Boolean(preview) || !add;
      if (!add) ui.listed.checked = false;
    }

    function edit(protect = true) {
      notice();
      preview = null;
      plans = model.prepare(source, published, { year: ui.year.value, hideStatus: ui.hideStatus.checked });
      for (const [index, plan] of plans.entries()) {
        if (plan.kind === "same" || (protect && plan.manualOnly)) checked.delete(index);
      }
      ui.title.textContent = "選考状況をまとめて共有";
      ui.intro.textContent = source.length ? description : "共有できる選考がありません。本選考やインターンなどが対象です。";
      if (plans.some(plan => plan.manualOnly)) ui.intro.textContent += " 前回の状況が非公開の選考や、別年度で共有済みの選考は、必要なものだけ個別に選んでください。";
      ui.edit.hidden = !source.length;
      ui.rows.replaceChildren(...plans.map((plan, index) => line(plan, index, false)));
      ui.rows.hidden = !source.length;
      ui.privacy.textContent = "共有するのは企業名・選考種別と、公開を選んだ年度・選考状況です。ES、メモ、マイページのIDやURLは送りません。同じ企業・種別・年度の一括共有分は状況だけ更新します。";
      ui.back.textContent = "キャンセル";
      ui.next.textContent = "共有内容を確認";
      summarize(selected());
    }

    function review() {
      const chosen = selected();
      summarize(chosen);
      if (ui.next.disabled) return;
      preview = { p_items: chosen.map(plan => plan.item), p_listed: ui.listed.checked };
      ui.title.textContent = "研究室に共有する内容";
      ui.intro.textContent = "応募年度は" + (ui.year.value ? ui.year.value + "年度" : "非公開") + "です。企業名などに個人情報が含まれていないか確認してください。";
      ui.edit.hidden = ui.opt.hidden = true;
      ui.rows.replaceChildren(...chosen.map(plan => line(plan, null, true)));
      ui.rows.scrollTop = 0;
      ui.privacy.textContent = "参加者に投稿者名は表示されません。管理者は投稿者を確認できます。退出後も投稿は残ります。今後の変更は自動共有されません。";
      ui.back.textContent = "修正する";
      ui.next.textContent = chosen.length + "件を匿名で共有";
      ui.title.focus();
    }

    ui.rows.addEventListener("change", event => {
      if (preview || !event.target.matches("input[data-index]")) return;
      const index = Number(event.target.dataset.index);
      if (event.target.checked) checked.add(index);
      else checked.delete(index);
      summarize(selected());
    });
    for (const key of ["finished", "applied", "none"]) ui[key].addEventListener("click", () => pick(key));
    ui.year.addEventListener("change", () => edit());
    ui.hideStatus.addEventListener("change", () => edit());
    ui.next.addEventListener("click", event => {
      if (!preview) review();
      else if (event.detail < 2) submit(preview, selectionOnly);
    });
    ui.back.addEventListener("click", () => {
      if (preview) { edit(false); ui.title.focus(); }
      else cancel(selectionOnly);
    });
    return { start, reset };
  }
  global.SHUKATSU_LAB_BULK = { mount, statusText };
})(window);

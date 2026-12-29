(function (global) {
  "use strict";

  const model = global.SHUKATSU_LAB_MODEL;
  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function options(select, values, empty = "", suffix = "") {
    const previous = select.value;
    select.replaceChildren();
    if (empty) select.add(new Option(empty, ""));
    for (const value of values) select.add(new Option(value + suffix, value));
    if (previous && values.some(value => String(value) === previous)) select.value = previous;
  }

  function mount({ client, entries }) {
    const dialog = document.getElementById("labRoom");
    const open = document.getElementById("openLabRoom");
    if (!dialog || !open || !client || !model) return null;

    const ui = Object.fromEntries([...dialog.querySelectorAll("[data-lab]")].map(el => [el.dataset.lab, el]));
    const names = dialog.querySelector("datalist");
    const field = name => ui.post.elements.namedItem(name);
    const years = [];
    for (let year = new Date().getFullYear() + 1; year >= 2000; year--) years.push(year);
    options(field("year"), years, "非公開", "年度");
    options(field("track"), model.tracks);
    options(field("stage"), model.stages);
    options(ui.track, model.tracks, "全ての選考");
    let scope = null;
    let generation = 0;
    let busy = false;
    let posts = [];
    let preview = null;

    function notice(message = "", error = false) {
      ui.status.textContent = message;
      ui.status.hidden = !message;
      ui.status.dataset.error = String(error);
      if (message) dialog.scrollTop = 0;
    }

    function view(mode) {
      ui.join.hidden = mode !== "join";
      ui.retry.hidden = mode !== "retry";
      ui.inside.hidden = !["browse", "post", "preview"].includes(mode);
      ui.browse.hidden = ui.compose.hidden = ui.reload.hidden = mode !== "browse";
      ui.post.hidden = mode !== "post";
      ui.preview.hidden = mode !== "preview";
      dialog.scrollTop = 0;
    }

    function clearDraft() {
      preview = null;
      ui.post.reset();
      names.replaceChildren();
      ui.summary.replaceChildren();
    }

    function clearFilters() {
      ui.query.value = ui.track.value = ui.year.value = "";
      ui.mine.checked = false;
    }

    function clearRoom() {
      clearDraft();
      clearFilters();
      ui.year.replaceChildren();
      posts = [];
      ui.list.replaceChildren();
      ui.counts.textContent = ui.results.textContent = ui.code.value = "";
      notice();
      view("closed");
    }

    function setBusy(value) {
      busy = value;
      dialog.setAttribute("aria-busy", String(value));
      for (const button of dialog.querySelectorAll("button")) {
        if (button !== ui.close) button.disabled = value;
      }
    }

    function reset() {
      generation++;
      clearRoom();
      setBusy(false);
    }

    function setScope(userId) {
      open.hidden = !userId;
      if (scope === userId) return;
      scope = userId;
      if (dialog.open) dialog.close();
      reset();
    }

    function displayPost(post) {
      const article = element("article", "", "lab-post");
      const top = element("div", "", "lab-post-top");
      if (post.year) top.append(element("span", post.year + "年度"));
      top.append(element("span", post.track));
      if (post.stage !== "非公開") top.append(element("span", post.stage));
      if (post.mine) {
        top.append(element("span", "自分の投稿"));
        const remove = element("button", "削除", "lab-link");
        remove.type = "button";
        remove.addEventListener("click", () => {
          if (!busy && global.confirm("「" + post.company + "」のこの投稿を削除しますか？\n削除すると元に戻せません。")) {
            run("lab_delete", { p_id: post.id });
          }
        });
        top.append(remove);
      }
      article.append(top);
      if (post.note) article.append(element("p", post.note));
      return article;
    }

    function renderList(newPostId) {
      const groups = model.groupPosts(ui.mine.checked ? posts.filter(post => post.mine) : posts, {
        query: ui.query.value, year: ui.year.value, track: ui.track.value
      });
      const count = groups.reduce((sum, group) => sum + group.posts.length, 0);
      ui.results.textContent = groups.length + "社・" + count + "件の体験";
      const fragment = document.createDocumentFragment();
      if (!groups.length) {
        const message = !posts.length ? "まだ投稿はありません。受けた企業と選考種別だけでも、後輩の参考になります。"
          : ui.mine.checked && !posts.some(post => post.mine) ? "自分の投稿はまだありません。"
          : "条件に合う投稿がありません。企業名や絞り込みを変えてみてください。";
        fragment.append(element("p", message, "lab-empty"));
      }
      for (const group of groups) {
        const details = element("details", "", "lab-company");
        const summary = element("summary");
        const latest = group.posts.find(post => post.year)?.year;
        const label = (latest ? latest + "年度" + (group.posts.some(post => post.year && post.year !== latest) ? " ほか" : "") + " · " : "") + group.posts.length + "件";
        summary.append(element("strong", group.company), element("small", label));
        details.append(summary);
        // 長いメモはその企業を展開した時だけ描画する。
        const expand = () => {
          if (details.open && details.childElementCount === 1) {
            for (const post of group.posts) details.append(displayPost(post));
          }
        };
        details.addEventListener("toggle", expand);
        details.open = groups.length === 1 || Boolean(newPostId && group.posts.some(post => post.id === newPostId));
        if (details.open) expand();
        fragment.append(details);
      }
      ui.list.replaceChildren(fragment);
    }

    function showRoom(data, newPostId) {
      if (data?.member === false) {
        clearRoom();
        view("join");
        ui.code.focus();
        return;
      }
      if (!data?.member || !Array.isArray(data.posts)) throw new Error();
      posts = data.posts;
      ui.counts.textContent = "参加者 " + data.member_count + "人 · 投稿 " + posts.length + "件";
      options(ui.year, [...new Set(posts.map(post => post.year).filter(Boolean))].sort((a, b) => b - a), "全ての年度", "年度");
      view("browse");
      renderList(newPostId);
    }

    // Closing or switching accounts invalidates every outstanding response, including chained reads.
    async function run(action = "lab_room", args = {}) {
      if (!scope || !dialog.open || busy) return;
      const token = generation;
      const active = () => token === generation && dialog.open;
      setBusy(true);
      notice(action === "lab_room" ? "研究室の部屋を読み込んでいます…" : "送信しています…");
      let success = "";
      let reading = action === "lab_room";
      try {
        let newPostId;
        if (!reading) {
          const { data, error } = await client.rpc(action, args);
          if (!active()) return;
          if (error) throw error;
          if (action === "lab_join") {
            if (data !== "joined") {
              const reasons = {
                invalid: "キーコードが違います。研究室で共有されたコードを確認してください。",
                limited: "入力回数の上限に達しました。10分ほど待ってから再度お試しください。",
                blocked: "このアカウントでは参加できません。研究室の管理者に確認してください。"
              };
              notice(reasons[data] || "参加の受付を停止しています。管理者に確認してください。", true);
              ui.code.focus();
              return;
            }
            success = "研究室に参加しました。";
          } else if (action === "lab_leave") {
            clearRoom();
            view("join");
            notice("研究室を退出しました。個人の就活管理は引き続き使えます。");
            return;
          } else if (action === "lab_post") {
            if (!data) throw new Error();
            newPostId = data;
            clearDraft();
            clearFilters();
            success = "選考体験を匿名で投稿しました。";
          } else if (action === "lab_delete") {
            success = data ? "投稿を削除しました。" : "この投稿はすでに削除されたか、削除できません。";
          }
        }
        reading = true;
        view("loading");
        const { data, error } = await client.rpc("lab_room");
        if (!active()) return;
        if (error) throw error;
        showRoom(data, newPostId);
        notice(success);
      } catch (error) {
        if (!active()) return;
        if (reading || error?.code === "42501") {
          clearRoom();
          view("retry");
          notice(success + "研究室の部屋を読み込めませんでした。通信とログイン状態を確認してください。", true);
        } else {
          const messages = {
            lab_contact: "ID・連絡先・電話番号・URLは共有できません。投稿を修正してください。",
            lab_invalid_post: "企業名やメモを確認してください。",
            lab_post_limit: "投稿は24時間に30件までです。時間をおいて再度お試しください。"
          };
          notice(messages[error?.message] || "処理結果を確認できませんでした。部屋を開き直して状況を確認してください。", true);
        }
      } finally {
        if (active()) setBusy(false);
      }
    }

    open.addEventListener("click", () => {
      if (!scope || dialog.open) return;
      reset();
      dialog.showModal();
      run();
    });
    function mayClose() {
      return (!preview && !field("company").value && !field("note").value)
        || global.confirm(busy ? "通信中です。閉じても送信は取り消されません。閉じますか？" : "入力した投稿内容を破棄しますか？");
    }
    ui.close.addEventListener("click", () => { if (mayClose()) dialog.close(); });
    dialog.addEventListener("cancel", event => { if (!mayClose()) event.preventDefault(); });
    dialog.addEventListener("close", () => { if (!dialog.open) reset(); });
    for (const button of [ui.retry, ui.reload]) button.addEventListener("click", () => run());
    ui.join.addEventListener("submit", event => {
      event.preventDefault();
      const code = ui.code.value.trim();
      ui.code.value = "";
      if (!code) return notice("キーコードを入力してください。", true);
      run("lab_join", { p_code: code });
    });
    ui.compose.addEventListener("click", () => {
      notice();
      clearDraft();
      names.replaceChildren(...model.companies(entries()).map(name => new Option(name, name)));
      view("post");
      field("company").focus();
    });
    ui.cancel.addEventListener("click", () => {
      if (!mayClose()) return;
      clearDraft();
      notice();
      view("browse");
      ui.compose.focus();
    });
    ui.post.addEventListener("submit", event => {
      event.preventDefault();
      try {
        preview = model.buildPost(Object.fromEntries(new FormData(ui.post)));
      } catch (error) {
        notice(error.message, true);
        return;
      }
      notice();
      ui.summary.replaceChildren(element("strong", preview.company), displayPost(preview));
      view("preview");
      ui.edit.focus();
    });
    ui.edit.addEventListener("click", () => {
      preview = null;
      ui.summary.replaceChildren();
      notice();
      view("post");
      field("company").focus();
    });
    ui.submit.addEventListener("click", () => {
      if (!preview || ui.preview.hidden) return;
      const { company, year, track, stage, note } = preview;
      run("lab_post", { p_company: company, p_year: year, p_track: track, p_stage: stage, p_note: note });
    });
    ui.query.addEventListener("input", () => renderList());
    for (const input of [ui.mine, ui.year, ui.track]) input.addEventListener("change", () => renderList());
    ui.leave.addEventListener("click", () => {
      if (global.confirm("研究室を退出しますか？ 再参加にはキーコードが必要です。\n投稿は残ります。消したい投稿は退出前に削除してください。")) run("lab_leave");
    });
    return { setScope };
  }

  global.SHUKATSU_LAB_ROOM = { mount };
})(window);

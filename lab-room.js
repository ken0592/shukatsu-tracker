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

  // The calendar only reveals a button. Supabase checks access on every room request.
  function createEntrance(client, header, calendar, share, onChange = () => {}) {
    let owner = null;
    let access = null;
    let selectedDay = "";
    let revealed = false;
    let version = 0;
    let checkedAt = 0;

    const member = () => access === "member" || access === "admin";
    const visible = () => member() || access === "pending";
    function draw() {
      header.hidden = !owner || !visible();
      calendar.hidden = !owner || !access || visible() || !revealed;
      if (share) share.hidden = !owner || !member();
      const label = access === "pending" ? "研究室・承認待ち" : "研究室";
      header.setAttribute?.("aria-label", label);
      header.title = label;
      const labelNode = global.document?.getElementById("labEntranceLabel");
      if (labelNode) labelNode.textContent = label;
    }
    function setDay(day) {
      if (day === selectedDay) return;
      selectedDay = day;
      revealed = Boolean(owner && !visible() && day === "2003-01-10");
      draw();
    }
    function setAccess(value, hide = false) {
      version++;
      const previous = access;
      access = ["admin", "member", "pending", "blocked", "none"].includes(value) ? value : null;
      checkedAt = Date.now();
      if (visible() || hide) revealed = false;
      draw();
      if (previous !== access) onChange(access, previous);
    }
    async function refresh(force = false) {
      if (!owner || (!force && Date.now() - checkedAt < 15000)) return;
      const current = ++version;
      checkedAt = Date.now();
      try {
        const { data, error } = await client.rpc("lab_access");
        if (current === version) setAccess(error ? null : data, Boolean(error));
      } catch {
        if (current === version) setAccess(null, true);
      }
    }
    function setScope(userId) {
      if (owner === userId) return;
      owner = userId;
      selectedDay = "";
      setAccess(null, true);
      if (owner) return refresh(true);
    }
    return { setDay, setAccess, setScope, refresh, getAccess: () => access };
  }

  function mount({ client, entries, simpleStatus, shareSource, finishSelection }) {
    const dialog = document.getElementById("labRoom");
    const open = document.getElementById("openLabRoom");
    const calendar = document.getElementById("calendarLabRoom");
    if (!dialog || !open || !calendar || !client || !model) return null;
    const share = document.getElementById("shareSelectedCompanies");
    if (!share || !global.SHUKATSU_LAB_BULK || !global.SHUKATSU_LAB_BULK_MODEL) return null;
    const byId = id => document.getElementById(id);
    const adminOpen = byId("labAdminOpen"), myPostsOpen = byId("labMyPostsOpen");
    const inviteOpen = byId("labInviteOpen");
    const accessPanel = byId("labAccessPanel"), accessMessage = byId("labAccessMessage");
    const cancelRequest = byId("labCancelRequest"), refreshAccess = byId("labRefreshAccess");
    const isMember = access => access === "member" || access === "admin";
    const entrance = createEntrance(client, open, calendar, share, (access, previous) => {
      admin?.setScope(access === "admin" ? scope : null);
      invites?.setScope(isMember(access) ? scope : null);
      if (adminOpen && access !== "admin") adminOpen.hidden = true;
      if (adminOpen && access === "admin" && dialog.open && !ui.browse.hidden) adminOpen.hidden = false;
      if (isMember(previous) && !isMember(access)) {
        generation++;
        clearRoom();
        setBusy(false);
        if (dialog.open) {
          if (access === "pending" || access === "blocked") showAccess(access);
          else if (access === "none") view("join");
          else view("retry");
          notice("研究室の参加状態を確認できなくなりました。部屋の内容を消去しました。", true);
        }
      } else if (previous === "pending" && isMember(access) && dialog.open && !busy) {
        void run();
      } else if ((previous === "pending" || previous === "blocked") && dialog.open && !busy) {
        clearRoom();
        if (access === "pending" || access === "blocked") showAccess(access);
        else if (access === "none") view("join");
        else view("retry");
      }
    });
    const admin = global.SHUKATSU_LAB_ADMIN?.mount({ client });
    const invites = global.SHUKATSU_LAB_INVITE?.mount({ client, onJoined: () => {
      if (dialog.open && !busy) return refreshRoomData();
    } });
    const receive = global.SHUKATSU_LAB_JOIN?.mount({ client, onJoined: () => {
      if (dialog.open) void run();
      else openRoom();
    } });
    inviteOpen?.addEventListener("click", () => {
      if (isMember(entrance.getAccess()) && !busy) invites?.open();
    });
    const myPosts = global.SHUKATSU_LAB_POSTS?.mount({ client, onChange: () => {
      if (dialog.open && isMember(entrance.getAccess()) && !busy) return refreshRoomData();
    } });
    adminOpen?.addEventListener("click", () => admin?.open());
    myPostsOpen?.addEventListener("click", () => myPosts?.open());
    global.addEventListener("online", () => entrance.refresh(true));
    global.addEventListener("focus", () => entrance.refresh());
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) entrance.refresh();
    });
    global.setInterval(() => {
      if (!document.hidden && (dialog.open || entrance.getAccess() === "pending")) entrance.refresh();
    }, 45000);

    const ui = Object.fromEntries([...dialog.querySelectorAll("[data-lab]")].map(el => [el.dataset.lab, el]));
    const names = dialog.querySelector("datalist");
    const field = name => ui.post.elements.namedItem(name);
    const years = [];
    for (let year = new Date().getFullYear() + 1; year >= 2000; year--) years.push(year);
    options(field("year"), years, "非公開", "年度");
    options(field("track"), model.tracks);
    options(field("stage"), model.stages);
    options(ui.track, model.tracks, "全ての選考");
    options(ui.stage, model.stages, "段階・状況すべて");
    const statuses = element("optgroup");
    statuses.label = "選考状況";
    for (const status of ["応募済み", "選考中", "採用", "不採用", "辞退", "気になる"]) {
      statuses.append(new Option(status, "status:" + status));
    }
    ui.stage.append(statuses);
    let bySenior = false;
    const privacy = ui.privacy.textContent;
    let scope = null;
    let generation = 0;
    let busy = false;
    let posts = [];
    let preview = null;
    const bulk = global.SHUKATSU_LAB_BULK.mount({
      panel: ui.bulkPanel, years, simpleStatus, notice,
      cancel(fromSelection) {
        bulk.reset();
        notice();
        if (fromSelection) dialog.close();
        else { view("browse"); ui.bulk.focus(); }
      },
      submit: (payload, fromSelection) => run("lab_share_applications", payload, fromSelection)
    });

    function startBulk(fromSelection) {
      const source = shareSource(fromSelection);
      if (!source) {
        notice("企業のデータを確認できませんでした。同期が完了してからもう一度お試しください。", true);
        return;
      }
      view("bulk");
      bulk.start(source, posts, fromSelection);
      ui.bulkPanel.querySelector("h3").focus();
    }

    function notice(message = "", error = false) {
      ui.status.textContent = message;
      ui.status.hidden = !message;
      ui.status.dataset.error = String(error);
      if (message) dialog.scrollTop = 0;
    }

    function view(mode) {
      ui.join.hidden = mode !== "join";
      if (accessPanel) accessPanel.hidden = mode !== "access";
      if (myPostsOpen) myPostsOpen.hidden = !scope;
      if (adminOpen) adminOpen.hidden = entrance.getAccess() !== "admin" || mode !== "browse";
      if (inviteOpen) inviteOpen.hidden = !isMember(entrance.getAccess()) || mode !== "browse";
      ui.leave.hidden = entrance.getAccess() === "admin";
      ui.retry.hidden = mode !== "retry";
      ui.inside.hidden = !["browse", "post", "preview", "bulk"].includes(mode);
      ui.browse.hidden = ui.compose.hidden = ui.reload.hidden = ui.bulk.hidden = mode !== "browse";
      ui.bar.hidden = ui.privacy.hidden = mode === "bulk";
      ui.bulkPanel.hidden = mode !== "bulk";
      ui.post.hidden = mode !== "post";
      ui.preview.hidden = mode !== "preview";
      ui.privacy.textContent = mode === "browse" && bySenior
        ? "本人が掲載を選んだ体験だけを匿名名でまとめています。企業名で探すと、その先輩が受けた他の企業も読めます。"
        : privacy;
      dialog.scrollTop = 0;
    }

    function showAccess(access) {
      view("access");
      if (accessMessage) accessMessage.textContent = access === "pending"
        ? "参加申請は管理者の承認待ちです。承認後に研究室の部屋を利用できます。"
        : "このアカウントの研究室への参加は停止されています。管理者に確認してください。";
      if (cancelRequest) cancelRequest.hidden = access !== "pending";
    }

    function clearDraft() {
      preview = null;
      ui.post.reset();
      names.replaceChildren();
      ui.summary.replaceChildren();
    }

    function clearFilters() {
      ui.query.value = ui.track.value = ui.year.value = ui.stage.value = "";
      ui.mine.checked = false;
    }

    function setSearchMode(senior) {
      bySenior = senior;
      ui.companies.setAttribute("aria-pressed", String(!senior));
      ui.seniors.setAttribute("aria-pressed", String(senior));
      ui.query.placeholder = senior ? "匿名名・企業名で探す" : "企業名で探す";
      ui.query.setAttribute("aria-label", senior ? "先輩の匿名名・企業名で検索" : "研究室の企業名で検索");
    }

    function clearRoom() {
      bulk.reset();
      clearDraft();
      clearFilters();
      setSearchMode(false);
      ui.year.replaceChildren();
      posts = [];
      ui.list.replaceChildren();
      ui.counts.textContent = ui.results.textContent = ui.code.value = "";
      notice();
      view("closed");
    }

    function setBusy(value) {
      busy = value;
      ui.bulkPanel.inert = value;
      dialog.setAttribute("aria-busy", String(value));
      for (const button of dialog.querySelectorAll("button")) {
        if (button !== ui.close && !ui.bulkPanel.contains(button)) button.disabled = value;
      }
    }

    function reset() {
      generation++;
      clearRoom();
      setBusy(false);
    }

    function setScope(userId) {
      receive?.setScope(userId || null);
      if (scope === userId) return;
      scope = userId;
      entrance.setScope(userId);
      admin?.setScope(null);
      invites?.setScope(null);
      myPosts?.setScope(userId || null);
      if (myPostsOpen) myPostsOpen.hidden = !userId;
      if (dialog.open) dialog.close();
      reset();
    }

    function browse(senior, query) {
      if (query !== undefined) {
        clearFilters();
        ui.query.value = query;
      }
      notice();
      setSearchMode(senior);
      view("browse");
      renderList();
      if (query !== undefined) ui.query.focus();
    }

    function link(label, action) {
      const node = element("button", label, "lab-link");
      node.type = "button";
      node.addEventListener("click", action);
      return node;
    }

    function displayPost(post, senior = false) {
      const article = element("article", "", "lab-post");
      const label = model.seniorLabel(post.senior_code);
      if (senior) {
        article.append(link(post.company, () => browse(false, post.company)));
      } else if (label) {
        article.append(link(label, () => browse(true, label)));
      }
      const top = element("div", "", "lab-post-top");
      if (post.year) top.append(element("span", post.year + "年度"));
      top.append(element("span", post.track));
      if (post.stage !== "非公開") top.append(element("span", post.stage));
      if (post.status && post.status !== "非公開") top.append(element("span", global.SHUKATSU_LAB_BULK.statusText(post)));
      if (post.mine) top.append(element("span", "自分の投稿"));
      article.append(top);
      if (post.note) article.append(element("p", post.note));
      if (post.mine) {
        const actions = element("div", "", "lab-actions lab-own-actions");
        const listing = link(label ? "先輩検索から外す" : "先輩検索に掲載", () => {
          const question = label
            ? "この体験を先輩検索から外しますか？ 企業検索には匿名で残ります。"
            : "この体験を先輩検索に掲載しますか？\n掲載した体験は同じ匿名名でまとまり、企業の組み合わせからあなたがわかる場合があります。";
          if (!busy && global.confirm(question)) run("lab_set_listing", { p_id: post.id, p_listed: !label });
        });
        const remove = link("削除", () => {
          if (!busy && global.confirm("「" + post.company + "」のこの投稿を削除しますか？\n削除すると元に戻せません。")) {
            run("lab_delete", { p_id: post.id });
          }
        });
        actions.append(listing, remove);
        article.append(actions);
      }
      return article;
    }

    function renderList(newPostId) {
      const filters = {
        query: ui.query.value, year: ui.year.value, track: ui.track.value, stage: ui.stage.value, mine: ui.mine.checked
      };
      const senior = bySenior;
      ui.clear.hidden = !Object.values(filters).some(Boolean);
      const groups = senior ? model.groupSeniors(posts, filters) : model.groupPosts(posts, filters);
      const count = groups.reduce((sum, group) => sum + (group.matched || group.posts).length, 0);
      ui.results.textContent = groups.length + (senior ? "人" : "社") + "・" + count + "件の体験";
      const fragment = document.createDocumentFragment();
      if (!groups.length) {
        const message = !posts.length ? "まだ投稿はありません。受けた企業と選考種別だけでも、後輩の参考になります。"
          : ui.mine.checked && !posts.some(post => post.mine) ? "自分の投稿はまだありません。"
          : senior && !posts.some(post => (!ui.mine.checked || post.mine) && post.senior_code)
            ? "先輩検索に掲載された体験はまだありません。「企業から探す」で個別の体験を読めます。"
          : "条件に合う投稿がありません。検索語や絞り込みを変えてみてください。";
        fragment.append(element("p", message, "lab-empty"));
      }
      for (const group of groups) {
        const details = element("details", "", "lab-company");
        const summary = element("summary");
        const matches = group.matched || group.posts;
        const latest = matches.find(post => post.year)?.year;
        const title = element("div", "", "lab-title");
        title.append(element("strong", senior ? group.label : group.company));
        if (senior) {
          const companies = model.companies(matches.map(post => ({ companyName: post.company })));
          title.append(element("small", companies.slice(0, 3).join("・") + (companies.length > 3 ? " ほか" : "")));
        }
        const label = (latest ? latest + "年度" + (matches.some(p => p.year && p.year !== latest) ? " ほか" : "") + " · " : "") + matches.length + "件";
        summary.append(title, element("small", label));
        details.append(summary);
        // 長いメモはグループを展開した時だけ描画する。
        const expand = () => {
          if (details.open && details.childElementCount === 1) {
            for (const post of matches) details.append(displayPost(post, senior));
            if (matches.length < group.posts.length) {
              const included = new Set(matches);
              details.append(element("h4", "この先輩のほかの体験", "lab-others"));
              for (const post of group.posts) if (!included.has(post)) details.append(displayPost(post, true));
            }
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
        if (!["none", "pending", "blocked"].includes(data.access)) throw new Error();
        entrance.setAccess(data.access, true);
        clearRoom();
        if (data.access === "pending" || data.access === "blocked") showAccess(data.access);
        else { view("join"); ui.code.focus(); }
        return;
      }
      if (!data?.member || !Array.isArray(data.posts)) throw new Error();
      entrance.setAccess(data.admin ? "admin" : "member");
      posts = data.posts;
      ui.counts.textContent = "参加者 " + data.member_count + "人 · 投稿 " + posts.length + "件";
      options(ui.year, [...new Set(posts.map(post => post.year).filter(Boolean))].sort((a, b) => b - a), "全ての年度", "年度");
      view("browse");
      renderList(newPostId);
    }

    // A change in the owner's posts can update the room without interrupting a draft.
    async function refreshRoomData() {
      const token = generation;
      try {
        const { data, error } = await client.rpc("lab_room");
        if (token !== generation || !dialog.open || busy) return;
        if (error || !data?.member || !Array.isArray(data.posts)) {
          entrance.setAccess(data?.access || null, true);
          return;
        }
        entrance.setAccess(data.admin ? "admin" : "member");
        posts = data.posts;
        ui.counts.textContent = "参加者 " + data.member_count + "人 · 投稿 " + posts.length + "件";
        options(ui.year, [...new Set(posts.map(post => post.year).filter(Boolean))].sort((a, b) => b - a), "全ての年度", "年度");
        if (!ui.browse.hidden) renderList();
      } catch {
        if (token === generation && dialog.open) entrance.setAccess(null, true);
      }
    }

    // Closing or switching accounts invalidates every outstanding response, including chained reads.
    async function run(action = "lab_room", args = {}, fromSelection = false) {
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
          if (!active()) {
            // A join/leave can finish after the dialog closes. Check only the current account.
            if (action === "lab_join" || action === "lab_leave") entrance.refresh(true);
            return;
          }
          if (error) throw error;
          if (action === "lab_join") {
            if (data !== "pending" && data !== "joined") {
              const reasons = {
                invalid: "キーコードが違います。研究室で共有されたコードを確認してください。",
                limited: "入力回数の上限に達しました。10分ほど待ってから再度お試しください。",
                blocked: "このアカウントでは参加できません。研究室の管理者に確認してください。"
              };
              notice(reasons[data] || "参加の受付を停止しています。管理者に確認してください。", true);
              ui.code.focus();
              return;
            }
            success = data === "pending" ? "参加申請を送りました。管理者の承認をお待ちください。" : "研究室に参加しました。";
          } else if (action === "lab_leave") {
            if (data !== true) throw new Error();
            entrance.setAccess("none", true);
            clearRoom();
            view("join");
            notice("退出または申請取消を完了しました。個人の就活管理は引き続き使えます。");
            return;
          } else if (action === "lab_post" || action === "lab_post_listed") {
            if (!data) throw new Error();
            newPostId = data;
            clearDraft();
            clearFilters();
            setSearchMode(false);
            success = "選考体験を匿名で投稿しました。";
          } else if (action === "lab_share_applications") {
            if (!data || !Number.isInteger(data.inserted) || !Number.isInteger(data.updated)) throw new Error();
            success = "研究室に匿名で共有しました。新規 " + data.inserted + "件、更新 " + data.updated + "件"
              + (data.unchanged ? "、変更なし " + data.unchanged + "件" : "") + "。";
            bulk.reset();
            clearFilters();
            setSearchMode(false);
            ui.mine.checked = true;
            if (fromSelection) finishSelection();
          } else if (action === "lab_set_listing") {
            newPostId = args.p_id;
            success = !data ? "掲載設定を変更できませんでした。"
              : args.p_listed ? "この体験を先輩検索に掲載しました。" : "先輩検索から外しました。企業検索には匿名で残ります。";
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
        if (action === "lab_room" && fromSelection && data.member) startBulk(true);
      } catch (error) {
        if (!active()) return;
        if (error?.code === "42501") entrance.setAccess(null, true);
        if (reading || error?.code === "42501" || error?.message === "lab_share_conflict") {
          clearRoom();
          view("retry");
          notice(error?.message === "lab_share_conflict"
            ? "別の端末で投稿が変更されたため、今回は共有しませんでした。再読み込みしてから内容を確認してください。"
            : success + "研究室の部屋を読み込めませんでした。通信とログイン状態を確認してください。", true);
        } else {
          const messages = {
            lab_contact: "ID・連絡先・電話番号・URLは共有できません。投稿を修正してください。",
            lab_invalid_post: "企業名やメモを確認してください。",
            lab_share_invalid: "対象の企業名・種別・状況・年度を確認してください。今回は共有されていません。",
            lab_share_limit: "一括共有の新規投稿は24時間に500件までです。件数を減らすか、時間をおいて再度お試しください。",
            lab_share_duplicate: "同じ企業・年度・選考種別の選考を1件に絞ってください。",
            lab_post_limit: "投稿は24時間に30件までです。時間をおいて再度お試しください。"
          };
          notice(messages[error?.message] || "処理結果を確認できませんでした。部屋を開き直して状況を確認してください。", true);
        }
      } finally {
        if (active()) setBusy(false);
      }
    }

    function openRoom(fromSelection = false) {
      if (!scope || dialog.open) return;
      reset();
      dialog.showModal();
      run("lab_room", {}, fromSelection);
    }
    open.addEventListener("click", () => openRoom());
    calendar.addEventListener("click", () => openRoom());
    share.addEventListener("click", () => { if (!share.hidden && !share.disabled) openRoom(true); });
    ui.bulk.addEventListener("click", () => startBulk(false));
    function mayClose() {
      if (!ui.bulkPanel.hidden && busy) return global.confirm("共有を送信中です。閉じても送信は取り消されません。閉じますか？");
      return (!preview && !field("company").value && !field("note").value)
        || global.confirm(busy ? "通信中です。閉じても送信は取り消されません。閉じますか？" : "入力した投稿内容を破棄しますか？");
    }
    ui.close.addEventListener("click", () => { if (mayClose()) dialog.close(); });
    dialog.addEventListener("cancel", event => { if (!mayClose()) event.preventDefault(); });
    dialog.addEventListener("close", () => { if (!dialog.open) reset(); });
    for (const button of [ui.retry, ui.reload]) button.addEventListener("click", () => run());
    refreshAccess?.addEventListener("click", () => run());
    cancelRequest?.addEventListener("click", () => {
      if (entrance.getAccess() === "pending" && global.confirm("参加申請を取り消しますか？")) run("lab_leave");
    });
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
        preview.listed = ui.listed.checked;
      } catch (error) {
        notice(error.message, true);
        return;
      }
      notice();
      const visibility = preview.listed ? "企業検索と先輩検索に掲載。同じ匿名名で他の掲載済みの体験とまとまります。" : "企業検索だけに掲載。他の投稿と結び付きません。";
      ui.summary.replaceChildren(element("strong", preview.company), displayPost(preview), element("p", visibility));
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
      run(preview.listed ? "lab_post_listed" : "lab_post", { p_company: company, p_year: year, p_track: track, p_stage: stage, p_note: note });
    });
    ui.companies.addEventListener("click", () => browse(false, bySenior && ui.query.value.includes("#") ? "" : undefined));
    ui.seniors.addEventListener("click", () => browse(true));
    ui.clear.addEventListener("click", () => browse(bySenior, ""));
    ui.query.addEventListener("input", () => renderList());
    for (const input of [ui.mine, ui.year, ui.track, ui.stage]) input.addEventListener("change", () => renderList());
    ui.leave.addEventListener("click", () => {
      if (entrance.getAccess() !== "member") return;
      if (global.confirm("研究室を退出しますか？ 発行済みの招待QRは無効になります。再参加には共通キーと、承認または招待QRが必要です。\n投稿は残ります。退出後もカレンダーの入口から自分の共有を管理できます。")) run("lab_leave");
    });
    return { setScope, setDay: entrance.setDay };
  }

  global.SHUKATSU_LAB_ROOM = { mount, createEntrance };
})(window);

"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ai = require("../ai.js");
const organizer = require("../organizer.js");

const source = fs.readFileSync(require.resolve("../app.js"), "utf8");
function load(context, ...names) {
  const sandbox = vm.createContext({ SHUKATSU_ORGANIZER: organizer, ...context });
  for (const name of names) {
    const start = source.indexOf("function " + name + "(");
    const tail = source.slice(start);
    const end = tail.slice(1).search(/\n(?:async )?function /);
    assert.ok(start >= 0, name);
    vm.runInContext(end < 0 ? tail : tail.slice(0, end + 1), sandbox);
  }
  return sandbox;
}

const target = {id: "a", companyName: "架空商事", trackType: "夏インターン", memo: "保存済みメモ", mypageId: "SECRET", esItems: [{answer:"回答の内容"}]};

test("メールと画像の両方で、返信依頼と書類を別々に取得し、再読込しても作業を二重に追加しない", () => {
  const image = require("../ai-image.js");
  const announcement = "出席の可否を返信してください。成績証明書は未提出。履歴書は提出済み。";
  const request = ai.buildRequest(announcement);
  const imageRequest = image.buildImageRequest("data:image/png;base64,iVBORw0KGgo=");
  for (const schema of [request.response_format.json_schema, imageRequest.response_format.json_schema.schema]) {
    const item = schema.properties.cards.items;
    for (const key of ["pendingDocuments", "nextActions"]) {
      assert.ok(item.required.includes(key));
      assert.equal(item.properties[key].type, "array");
    }
  }
  const result = { cards: [{
    companyName: target.companyName, pendingDocuments: ["成績証明書", " 成績証明書 ", null],
    nextActions: ["出欠を返信する", "成績証明書を提出する", "【次にやること】出欠を返信する", {}, ""],
    memo: "【要点】企業研究\n【締切】1/10 17:00"
  }] };
  for (const cards of [ai.parseProviderCards(result, announcement), image.parseImageCards(result,ai)]) {
    assert.deepEqual(organizer.splitMemo(cards[0].memo).tasks.map(row=>row.text), ["成績証明書","出欠を返信する"]);
    assert.match(cards[0].memo, /17:00/);
    assert.deepEqual(ai.sanitizeCards(cards), cards);
    assert.equal("pendingDocuments" in cards[0], false);
  }
});

test("同じ書類の提出だけをまとめ、その他の指示や別の書類は残す", () => {
  const [card] = ai.sanitizeCards([{
    companyName: "星砂システムズ",
    pendingDocuments: ["成績証明書"],
    nextActions: ["出席の可否を返信する", "成績証明書を提出する。", "成績証明書を窓口で取得する", "履歴書を提出する"],
    memo: "【予定】2027-01-15 13:30 一次面接（オンライン）\n【締切】2027-01-10 17:00 成績証明書提出"
  }]);
  const parsed = organizer.splitMemo(card.memo);
  assert.deepEqual(parsed.tasks.map(item => item.text), ["成績証明書", "出席の可否を返信する", "成績証明書を窓口で取得する", "履歴書を提出する"]);
  assert.match(card.memo, /13:30/);
  assert.match(card.memo, /17:00/);
});

test("整理先の選択では会社名と選考だけを付加し、長い会話中の別の見出しを指定先と混同しない", () => {
  const text = "逆質問を整理したい\n【整理先の企業】別会社（本選考）\n" + "会社名：例示する会社\n".repeat(30);
  const message = organizer.forTarget(text, target);
  assert.equal(message, "【整理先の企業】架空商事（夏インターン）\n" + text);
  assert.equal(organizer.forTarget("", target), "");
  assert.equal(organizer.forTarget(text, null), text);
  const request = ai.buildRequest(message);
  assert.doesNotMatch(JSON.stringify(request), /SECRET|保存済みメモ|回答の内容/);
  assert.doesNotMatch(request.messages[0].content, /架空商事|例示する会社/);
  assert.match(request.messages[1].content, /架空商事/);
  assert.equal(ai.countMemoCardCandidates(message), 1);
  assert.deepEqual(ai.parseProviderCards({cards:[{companyName:"", trackType:"本選考",memo:"別区分"}]},message), []);
  assert.deepEqual(ai.parseProviderCards({cards:[{companyName:"", trackType:"夏インターン"}]},text), []);
});

test("整理先の変更・削除・他社の案や区分の相違を保存前に検出", () => {
  const cards = [{companyName:"架空商事",trackType:"夏インターン"}];
  assert.deepEqual(organizer.checkTarget(cards, target, [target]), cards);
  for (const current of [[], [{...target,deletedAt:"2026-12-03"}], [{...target,companyName:"別会社"}]]) {
    assert.throws(() => organizer.checkTarget(cards, target, current), /変更/);
  }
  for (const results of [[],[...cards,...cards],[{...cards[0],trackType:"冬インターン"}],[{...cards[0],companyName:"別会社"}]]) {
    assert.throws(() => organizer.checkTarget(results,target,[target]), /一致しません/);
  }
});

test("チェックは対象行のラベルだけ変え、元に戻せる。見出しや空欄を作業項目にしない", () => {
  const memo = "手書きメモ\r\n\r\n【要点】企業研究\r\n【未提出書類】履歴書\r\n【次にやること】出欠を返信\r\n【予定】12/17 13時\r\n【未提出書類】  ";
  const parsed = organizer.splitMemo(memo);
  assert.deepEqual(parsed.tasks.map(t=>t.index), [3,4]);
  assert.equal(parsed.sections.length, 4);
  assert.ok(parsed.other.includes("手書きメモ"));
  const done = organizer.toggleTask(memo, 3, true);
  assert.equal(done, memo.replace("未提出書類", "提出済み"));
  assert.equal(organizer.toggleTask(done,3,true),done);
  assert.equal(organizer.toggleTask(done,3,false),memo);
  assert.equal(organizer.toggleTask(done,5,true),done);
  assert.equal(organizer.splitMemo(organizer.toggleTask(done,4,true)).tasks.every(t => t.done),true);
});

test("同文の再取り込みで完了・提出済みの項目が復活しない", () => {
  const h = load({}, "normalizeAiImportText","mergeImportedText");
  const saved = "手書き\n【提出済み】履歴書\n【完了】出欠を返信";
  const incoming = "【未提出書類】 履歴書\n【次にやること】出欠を返信";
  assert.equal(h.mergeImportedText(saved,incoming,6000).value,saved);
  const added = h.mergeImportedText(saved,incoming+"\n【未提出書類】成績証明書",6000);
  assert.equal(added.addedCount,1);
  assert.equal(added.value,saved+"\n【未提出書類】成績証明書");
});

test("マスコットは進行中かつ未完了の作業のみ表示し、外部テキストをエスケープする", () => {
  const els = {mascot:{querySelector(){return null},setAttribute(){}},mascotHelpPanel:{hidden:false},mascotDay:{},mascotAgenda:{}};
  const entries = [
    {...target, memo:"【未提出書類】<img>\n【完了】返信済み\n【提出済み】履歴書"},
    {...target,status:"辞退",memo:"【次にやること】辞退先"},
    {...target,deletedAt:"2026-11-01",memo:"【次にやること】ゴミ箱内"}
  ];
  const h = load({els,state:{entries,todayKey:"2026-12-14"},simpleStatus:s=>s,formatDate:s=>s,
    agendaGroups:()=>({today:[],week:[],overdue:[]})}, "escapeHtml","escapeAttribute","isTrashed","isActive","renderMascotAgenda");
  h.renderMascotAgenda([]);
  assert.match(els.mascotAgenda.innerHTML,/&lt;img&gt;/);
  assert.doesNotMatch(els.mascotAgenda.innerHTML,/<img>|返信済み|履歴書|ゴミ箱内|辞退先/);
});

test("文章や整理先が変わったら古い結果を外し、別に読み取った画像の分は残す", () => {
  const image = {companyName:"画像企業"};
  const state = {aiGeneratePending:true,aiGenerateRequestId:2,aiReviewedConflictKeys:new Set(["a"]),aiCards:[{companyName:"古い"}],aiImageCards:[image]};
  const h = load({state,renderAiCards(){},setAiImportError(){},setAiConnectionStatus(){},updateAiPrivacyPreview(){},updateAiGenerateButton(){}}, "updateAiInput");
  h.updateAiInput();
  assert.equal(state.aiGenerateRequestId,3);
  assert.deepEqual(state.aiCards,[image]);
  assert.equal(state.aiReviewedConflictKeys.size,0);
});

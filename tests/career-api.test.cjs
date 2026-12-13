"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");

process.env.CLOUDFLARE_ACCOUNT_ID="demo";
process.env.CLOUDFLARE_AI_TOKEN="test";
delete process.env.CLOUDFLARE_AI_MODEL;
delete process.env.QWEN4_API_KEY;
delete process.env.QWEN4_WORKSPACE_ID;
const api = require("../api/ai-cards.js");
const ai = require("../ai.js");
const es = require("../ai-es.js");
const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

async function post(body, output={answer:"確認しました。"}, error = 0) {
  const calls = [], response = {status(n){this.code=n;return this},json(v){this.value=v},setHeader(){}};
  const saved = global.fetch;
  let sent, url;
  global.fetch=async (endpoint,opts)=>{
    if (endpoint.includes("/auth/v1/user")) return Response.json({id:"owner",email_confirmed_at:"2026-01-01"});
    if (endpoint.includes("/rpc/manage_ai_quota")) {
      const query = JSON.parse(opts.body);
      calls.push(query);
      return Response.json([{is_allowed:true,remaining:query.operation === "release" ? 30 : 29}]);
    }
    sent=JSON.parse(opts.body);
    url=endpoint;
    if(error === -1)throw Error("offline");
    return Response.json({choices:[{message:{content:JSON.stringify(output),reasoning_content:"secret"}}]},{status:error||200});
  };
  try {
    await api({method:"POST",headers:{"content-type":"application/json",authorization:"Bearer user"},body},response);
  } finally { global.fetch=saved; }
  return {calls, sent, url, ...response};
}

test("日程、分析、面接、講評と個別相談の情報を再保護し、予約を一度だけ確定",async()=>{
  for(const mode of ["plan","analysis","interview","interview_feedback","trends","chat"]){
    const result=await post({task:"career",mode,question:"私は架空大学の山田太郎です。相談します。",context:"デモ社\n氏名：山田花子\n応募締切 2027-01-01",
      history:[{role:"system",content:"NOT_ALLOWED"},{role:"user",content:"mail@example.com"}]});
    assert.equal(result.code,200);
    assert.deepEqual(result.calls.map(c=>c.operation),["reserve","commit"]);
    assert.match(result.calls[0].ticket,/^[0-9a-f-]{36}$/);
    assert.equal(result.calls[0].ticket,result.calls[1].ticket);
    assert.doesNotMatch(JSON.stringify(result.value),/secret|ticket/);
    assert.doesNotMatch(JSON.stringify(result.sent),/山田太郎|山田花子|NOT_ALLOWED|mail@example/);
    assert.match(result.sent.messages[1].content,/デモ社/);
    assert.equal(result.value.remainingToday,29);
  }
});

test("通信エラー・混雑・不正な回答では予約を戻す",async()=>{
 for(const failure of [-1,429,502,0]){
  const result=await post({task:"career",mode:"chat",question:"こんにちは"}, {},failure);
  assert.deepEqual(result.calls.map(c=>c.operation),["reserve","release"]);
  assert.equal(result.calls[0].ticket,result.calls[1].ticket);
  assert.equal(result.value.remainingToday,30);
  assert.equal(result.code,failure===429 ? 429 : failure ? 502 : 422);
 }
});

test("送信先、処理モード、画像形式、文章量を検査してから予約", async()=>{
 for(const body of [
    {task:"image",image:"data:image/svg+xml;base64,AAA="},
    {mode:"chat",question:"OK",model:"qwen4-max"},
    {mode:"__proto__",question:"BAD"},
    {mode:"trends",context:"x".repeat(10001)},
    {mode:"chat",question:"OK",quality:"bad"},
    {mode:"chat",question:"OK",model:"https://example.org"}
 ]){
   const r=await post({task:"career",...body});
   assert.equal(r.code,400);assert.equal(r.calls.length,0);assert.equal(r.sent,undefined);
 }
});
test("強度を選べる、画像を送れる、辞退を不採用にしない",async()=>{
 for(const [quality,effort] of [["fast","low"],["quality","medium"],["deep","xhigh"]]){
  const result=await post({task:"image",image,quality},{cards:[{companyName:"テスト社",trackType:"本選考",status:"辞退"}]});
  assert.equal(result.code,200);
  assert.equal(result.value.cards[0].status,"辞退");
  assert.equal(result.sent.reasoning_effort,effort);
  assert.equal(result.sent.chat_template_kwargs.enable_thinking,quality!=="fast");
  assert.equal(result.sent.messages[1].content[1].image_url.url,image);
  assert.ok(result.sent.response_format.json_schema.schema.properties.cards.items.properties.status.enum.includes("辞退"));
 }
});
test("添削に過去ESのみを指定した下書きにも対応し、採点基準を扱う",async()=>{
 const req={task:"es-review",enhanced:true,question:"自己PR",referenceEs:"架空大学の山田太郎です。文化祭の案内を改善した。",companyCriteria:"改善力",targetCharacters:300};
 const reply={summary:"明確です",strengths:["具体性"],improvements:["動機"],revisedAnswer:"文化祭で案内を改善しました。",
    scores:es.criteria.map(criterion=>({criterion,score:4,reason:"具体例"})),companyFit:{score:4,reason:"改善の実績"},flags:[]};
 const result=await post(req,reply);
 assert.equal(result.code,200);
 assert.equal(result.sent.reasoning_effort,"medium");
 assert.equal(result.value.review.scores.length,4);
 assert.doesNotMatch(JSON.stringify(result.sent),/山田太郎/);
 assert.match(JSON.stringify(result.sent),/文化祭/);
});
test("設定済みのQwen4-Maxを明示的に選択した場合だけAlibabaへ送る",async()=>{
 process.env.QWEN4_API_KEY="test-qwen";
 process.env.QWEN4_WORKSPACE_ID="test-workspace";
 try{
   const standard=await post({task:"faq",question:"開始"});
   assert.ok(standard.url.endsWith(ai.defaultCloudflareModel));
   const picked=await post({task:"faq",question:"開始",model:"qwen4-max",quality:"quality"});
   assert.equal(picked.code,200);
   assert.match(picked.url,/^https:\/\/test-workspace\.ap-southeast-1\.maas\.aliyuncs\.com\/compatible-mode\/v1\/chat\/completions$/);
   assert.equal(picked.sent.model,"qwen4-max");
   assert.equal(picked.sent.enable_thinking,true);
   assert.equal(picked.sent.reasoning_effort,"high");
   assert.equal("chat_template_kwargs" in picked.sent,false);
   assert.ok(picked.sent.max_tokens>0);
 }finally{delete process.env.QWEN4_API_KEY;delete process.env.QWEN4_WORKSPACE_ID;}
});

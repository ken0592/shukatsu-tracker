"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");

process.env.CLOUDFLARE_ACCOUNT_ID="demo";
process.env.CLOUDFLARE_AI_TOKEN="test";
process.env.CLOUDFLARE_AI_MODEL="@cf/invalid/custom";
process.env.QWEN4_API_KEY="should-not-be-used";
process.env.QWEN4_WORKSPACE_ID="should-not-be-used";
const api = require("../api/ai-cards.js");
const ai = require("../ai.js");
const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

async function post(body, output={cards:[{companyName:"テスト社",trackType:"本選考",status:"気になる"}]}, error=0) {
 const calls=[], response={status(n){this.code=n;return this},json(v){this.value=v},setHeader(){}};
 const saved=global.fetch; let sent,url;
 global.fetch=async(endpoint,opts)=>{
  if(endpoint.includes("/auth/v1/user"))return Response.json({id:"owner",email_confirmed_at:"2026-01-01"});
  if(endpoint.includes("/rpc/manage_ai_quota")){const q=JSON.parse(opts.body);calls.push(q);return Response.json([{is_allowed:true,remaining:q.operation==="release"?30:29}]);}
  sent=JSON.parse(opts.body);url=endpoint;
  if(error===-1)throw Error("offline");
  return Response.json({choices:[{message:{content:JSON.stringify(output)}}]},{status:error||200});
 };
 try{await api({method:"POST",headers:{"content-type":"application/json",authorization:"Bearer user"},body},response);}
 finally{global.fetch=saved;}
 return {calls,sent,url,...response};
}

test("企業情報メモを伏せ字処理して標準Qwen 3.8へ送信し、利用枠を確定",async()=>{
 const r=await post({task:"cards",memo:"デモ社\n氏名：山田花子\n応募締切 2027-01-01"});
 assert.equal(r.code,200);
 assert.equal(r.value.cards[0].companyName,"テスト社");
 assert.deepEqual(r.calls.map(x=>x.operation),["reserve","commit"]);
 assert.equal(r.calls[0].ticket,r.calls[1].ticket);
 assert.equal(r.value.remainingToday,29);
 assert.equal(r.url.endsWith(ai.defaultCloudflareModel),true);
 assert.doesNotMatch(JSON.stringify(r.sent),/山田花子/);
 assert.match(JSON.stringify(r.sent),/デモ社/);
 assert.equal(r.sent.chat_template_kwargs.enable_thinking,false);
});
test("整理先の企業名を補い、指定外タスクを拒否",async()=>{
 const imageResult=await post({task:"image",image},{cards:[{companyName:"画像企業",trackType:"本選考",status:"辞退"}]});
 assert.equal(imageResult.code,200);
 assert.equal(imageResult.value.cards[0].status,"辞退");
 assert.ok(imageResult.sent.messages[1].content[1].image_url.url===image);
 const targeted=await post({task:"cards",memo:"【整理先の企業】テスト社（本選考）\n次回面接 2027年1月8日"},{cards:[{companyName:"",trackType:"",status:"気になる"}]});
 assert.equal(targeted.code,200);
 assert.equal(targeted.value.cards[0].companyName,"テスト社");
 assert.equal(targeted.value.cards[0].trackType,"本選考");
 for(const body of [
  {task:"career",mode:"chat",question:"相談"},
  {task:"career",mode:"interview",question:"模擬面接"},
  {task:"es-review",question:"添削"},
  {task:"faq",question:"FAQ"},
  {task:"cards",memo:"会社",model:"qwen4-max"},
  {task:"cards",memo:"会社",quality:"deep"}
 ]){
  const r=await post(body);
  assert.equal(r.code,body.task==="cards"?200:400);
 }
});
test("通信障害と不正な回答では仮確保枠を解放",async()=>{
 for(const [error,output,expected] of [[429,{},429],[0,{bad:true},422],[-1,{},502]]){
  const r=await post({task:"cards",memo:"企業メモ"},output,error);
  assert.deepEqual(r.calls.map(x=>x.operation),["reserve","release"]);
  assert.equal(r.code,expected);
 }
});
test("GETは標準モデルと回数状態だけ返す",async()=>{
 const saved=global.fetch;global.fetch=async(endpoint)=>endpoint.includes("/auth/v1/user")?
  Response.json({id:"owner",email_confirmed_at:"2026-01-01"}):
  Response.json([{is_allowed:true,remaining:17}]);
 const res={status(n){this.code=n;return this},json(v){this.value=v},setHeader(){}};
 try{await api({method:"GET",headers:{authorization:"Bearer user"}},res);}
 finally{global.fetch=saved;}
 assert.equal(res.value.model,ai.defaultCloudflareModel);
 assert.equal("qwen4" in res.value,false);
 assert.equal(res.value.remainingToday,17);
});

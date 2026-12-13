"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const aiImage = require("../ai-image.js");

test("小さい切り抜きを拡大し、長辺は1800pxまでに収める", () => {
  assert.ok(aiImage.imageScale(490,137) > 2);
  assert.equal(aiImage.imageScale(1440,880), 1);
  assert.equal(aiImage.imageScale(1000,3600), 0.5);
});
test("画像の志望度は明示された原文がある場合だけ採用する", () => {
  const ai = require("../ai.js");
  const cards = aiImage.parseImageCards({cards:[
    {companyName:"架空社A",priority:"中",priorityText:""},
    {companyName:"架空社B",priorityText:"中"},
    {companyName:"架空社C",priorityText:"志望度：高"},
    {companyName:"架空社D",priorityText:"第一志望"}
  ]}, ai);
  assert.deepEqual(cards.map(card=>card.priority),["未定","未定","高","最優先"]);
  assert.ok(ai.cardSchema.properties.cards.items.properties.priority);
});

const png = "data:image/png;base64,iVBORw0KGgo=";
const jpeg = "data:image/jpeg;base64,/9j/2Q==";
const webp = "data:image/webp;base64,UklGRgAAAABXRUJQ";

test("accepts supported, correctly signed PNG, JPEG and WebP data URLs", () => {
  assert.deepEqual(aiImage.validateImage(png), { mimeType: "image/png", dataUrl: png, bytes: 8 });
  assert.equal(aiImage.validateImage(jpeg).mimeType, "image/jpeg");
  assert.equal(aiImage.validateImage(webp).mimeType, "image/webp");
});

test("rejects non-data URLs, SVG, malformed base64 and MIME/signature mismatches", () => {
  for (const value of ["https://example.com/a.png", "data:image/svg+xml;base64,PHN2Zy8+", "data:image/png;base64,!!!", "data:image/png;base64,/9j/2Q=="]) {
    assert.throws(() => aiImage.validateImage(value));
  }
});

test("enforces the server-side 2 MiB image limit", () => {
  const oversized = `data:image/png;base64,${Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), Buffer.alloc(aiImage.MAX_IMAGE_BYTES)]).toString("base64")}`;
  assert.throws(() => aiImage.validateImage(oversized), /2MB/u);
});

test("builds a Qwen-compatible multimodal request using the existing card schema", () => {
  const request = aiImage.buildImageRequest(png);
  assert.equal(request.stream, false);
  assert.equal(request.reasoning_effort, "low");
  assert.deepEqual(request.chat_template_kwargs, { enable_thinking: false });
  assert.equal(request.response_format.json_schema.schema.type, "object");
  const userMessage = request.messages.at(-1);
  assert.equal(userMessage.role, "user");
  assert.equal(userMessage.content[1].type, "image_url");
  assert.equal(userMessage.content[1].image_url.url, png);
  assert.match(request.messages[0].content, /個人情報/u);
  assert.match(request.messages[0].content, /AIの回答例や添削案/u);
  assert.match(userMessage.content[0].text, /eventType/u);
  assert.match(userMessage.content[0].text, /memo/u);
  assert.match(userMessage.content[0].text, /時刻/u);
  assert.match(userMessage.content[0].text, /【次にやること】/u);
  assert.match(userMessage.content[0].text, /提出済み書類を未提出として記録しない/u);
});

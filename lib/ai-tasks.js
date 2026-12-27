"use strict";

const ai = require("../ai.js");
const { buildImageRequest, parseImageCards } = require("../ai-image.js");
const iconAliases = require("./ai-icon-aliases.js");

function dayJst() {
  return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
}

// Keep AI traffic on the configured standard Cloudflare Qwen model.
function route(task, _payload, baseRequest, configuredModel) {
  if (!["cards", "image", "icon-aliases"].includes(task)) throw Error("この整理方法には対応していません。");
  return {
    request: task === "image" ? baseRequest : ai.buildCloudflareRequest(baseRequest, configuredModel),
    preset: "standard",
    model: configuredModel
  };
}

function prepareExtra(task, payload) {
  if (task === "icon-aliases") return iconAliases.prepare(payload);
  if (task !== "image") throw Error("この整理方法には対応していません。");
  return { request: buildImageRequest(payload.image), total: 0 };
}

function parseResult(task, payload, memo = "", names = []) {
  if (task === "icon-aliases") return iconAliases.parse(payload, names);
  if (task !== "cards" && task !== "image") throw Error("この整理方法には対応していません。");
  const cards = task === "image" ? parseImageCards(payload, ai) : ai.parseProviderCards(payload, memo);
  if (!cards.length) throw Error("企業カードを作れませんでした。企業名と予定を確認してお試しください。");
  return { cards };
}

module.exports = { dayJst, route, prepareExtra, parseResult };

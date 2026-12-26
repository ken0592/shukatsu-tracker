"use strict";
const dns = require("node:dns");
const https = require("node:https");
const { BlockList, isIPv4 } = require("node:net");
const { publicSite, domainHint } = require("../company-icons.js");

const cache = new Map();
const blocked = new BlockList();
for (const range of [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12",
  "192.0.0.0/24", "192.0.2.0/24", "192.31.196.0/24", "192.52.193.0/24", "192.88.99.0/24",
  "192.168.0.0/16", "192.175.48.0/24", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24",
  "224.0.0.0/4", "240.0.0.0/4"
]) {
  const [address, bits] = range.split("/");
  blocked.addSubnet(address, Number(bits));
}

// Validate the very address used by this socket. No second lookup or redirects.
function lookupPublic(host, _options, done) {
  dns.lookup(host, { family: 4 }, (error, address) => {
    if (error || !isIPv4(address) || blocked.check(address)) return done(new Error("unavailable site"));
    done(null, address, 4);
  });
}

function parseSiteIcons(html, site) {
  const links = [];
  const head = html.split(/<\/head\b|<body\b/iu, 1)[0].replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/giu, "");
  for (const [tag] of head.matchAll(/<link\b[^<>]{1,2048}>/giu)) {
    const attrs = Object.create(null);
    for (const [, key, a, b, c] of tag.matchAll(/\s(rel|href|sizes)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/giu)) {
      attrs[key.toLowerCase()] = a ?? b ?? c;
    }
    if (!attrs.href || !/(?:^|\s)(?:apple-touch-icon(?:-precomposed)?|icon)(?:\s|$)/iu.test(attrs.rel)) continue;
    let url;
    try { url = new URL(attrs.href, site); } catch { continue; }
    if (publicSite(url.href) !== site || url.protocol !== "https:" || url.pathname.length > 512
      || !/\.(?:ico|png|svg|webp|jpe?g)$/iu.test(url.pathname)) continue;
    const size = Number(attrs.sizes?.match(/^(\d{1,4})x\1$/iu)?.[1]) || 0;
    const score = /\.svg$/iu.test(url.pathname) ? 512 : Math.min(size, 256);
    links.push({ url: url.origin + url.pathname, score });
  }
  return [...new Set(links.sort((a, b) => b.score - a.score).map((item) => item.url))].slice(0, 3);
}

function readHead(site, userAgent) {
  return new Promise((resolve) => {
    const request = https.get(site, {
      agent: false, family: 4, lookup: lookupPublic, signal: AbortSignal.timeout(2200),
      headers: { Accept: "text/html", "Accept-Encoding": "identity", "User-Agent": userAgent }
    }, (response) => {
      if (response.statusCode !== 200 || !/^text\/html\b/iu.test(response.headers["content-type"] || "")) {
        response.destroy();
        return resolve([]);
      }
      const chunks = [];
      let remaining = 98304;
      function finish() {
        resolve(parseSiteIcons(Buffer.concat(chunks).toString("utf8"), site));
        response.destroy();
      }
      response.on("data", (chunk) => {
        chunks.push(chunk.subarray(0, remaining));
        remaining -= chunk.length;
        if (remaining <= 0 || /<\/head>/iu.test(chunk.toString("latin1"))) finish();
      });
      response.on("end", finish);
      response.on("error", () => resolve([]));
    });
    request.on("error", () => resolve([]));
  });
}

// The caller supplies a ranked Wikidata P856 origin, never an input URL or hint.
async function findSiteIcons(site, userAgent) {
  if (!site || publicSite(site) !== site || !domainHint(site) || /\.(?:example|onion)\/$/u.test(site)) return [];
  const saved = cache.get(site);
  if (saved && saved.expires > Date.now()) return saved.work;
  if (cache.size >= 200) cache.delete(cache.keys().next().value);
  const work = readHead(site, userAgent).catch(() => []);
  cache.set(site, { work, expires: Date.now() + 3600000 });
  return work;
}

module.exports = { findSiteIcons, parseSiteIcons };

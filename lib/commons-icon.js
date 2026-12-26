"use strict";
const { createHash } = require("node:crypto");
const { commonsFile } = require("../company-icons.js");

// Wikimedia Commons stores originals under the first two MD5 digits of the
// normalized filename. This is a path convention, not a security hash.
function commonsIconUrl(file) {
  if (!commonsFile(file)) return "";
  const filename = file.replace(/ /gu, "_");
  const hash = createHash("md5").update(filename, "utf8").digest("hex");
  return "https://upload.wikimedia.org/wikipedia/commons/" + hash[0] + "/" + hash.slice(0, 2) + "/" + encodeURIComponent(filename);
}

function addCommonsIconUrls(result) {
  if (!Array.isArray(result?.candidates)) return result;
  return { ...result, candidates: result.candidates.map((candidate) => ({
    ...candidate,
    logoUrls: Array.isArray(candidate.logos) ? candidate.logos.slice(0, 2).map(commonsIconUrl) : []
  })) };
}

module.exports = { commonsIconUrl, addCommonsIconUrls };

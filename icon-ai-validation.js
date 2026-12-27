(function (root) {
  "use strict";
  const ai = typeof module !== "undefined" && module.exports ? require("./ai.js") : root.SHUKATSU_AI;

  function companyName(value) {
    if (typeof value !== "string") return "";
    const name = value.normalize("NFKC").trim();
    if (Array.from(name).length < 2 || Array.from(name).length > 120
      || !/^[\p{L}\p{M}\p{N} .,&()・ー'’+＆－-]+$/u.test(name)
      || /(?:password|passwd|secret|token|api[\s_-]*key|authorization|bearer|パスワード|暗証番号|認証|マイページID|ログインID)/iu.test(name)
      || /\b(?:sk|ghp|github_pat|xox[baprs])[-_][A-Z0-9_-]{10,}\b/iu.test(name)
      || /(?:^|\s)[a-z0-9_-]{32,}(?:$|\s)/iu.test(name)
      || !ai || ai.redactSensitiveMemo(name, 120).total) return "";
    return name;
  }

  // A recruiting portal identifies the software provider, not the employer.
  // Keep normal search, the image picker and Qwen on the same host list.
  const recruitingHosts = [
    "mynavi.jp", "rikunabi.com", "axol.jp", "i-web.jpn.com", "i-webs.jp", "e2r.jp", "snar.jp", "sonar-ats.jp",
    "hrmos.co", "jobcan.jp", "talent-p.net", "r-personal.com", "cloud-recruiting.net", "onecareer.jp",
    "onecareercloud.jp", "saiyo.jp", "wantedly.com", "openwork.jp", "herp.careers", "recruitment.jp",
    "career-tasu.jp", "entryweb.jp", "i-webs.co.jp", "e-2r.jp", "job-matching.jp",
    "sapsf.com", "successfactors.com", "successfactors.eu", "myworkdayjobs.com", "myworkdaysite.com",
    "taleo.net", "smartrecruiters.com", "greenhouse.io", "lever.co"
  ];
  function isRecruitingHost(domain) {
    return recruitingHosts.some((host) => domain === host || domain.endsWith("." + host));
  }
  const sharedHosts = [
    "github.io",
    "wordpress.com", "wixsite.com", "notion.site", "pages.dev", "blogspot.com", "nip.io", "sslip.io", "xip.io"
  ];

  function corporateDomain(value) {
    if (typeof value !== "string") return "";
    const domain = value.trim().toLowerCase().replace(/^www\./u, "");
    const parts = domain.split(".");
    if (domain.length > 253 || parts.length < 2
      || !parts.every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(part))
      || !/^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/u.test(parts.at(-1))
      || /(?:^|\.)(?:localhost|local|internal|home|lan|test|invalid|example|onion)$/u.test(domain)
      || /^\d+(?:\.\d+)*$/u.test(domain)
      || parts.slice(0, -1).every((part) => /^(?:\d+|0x[0-9a-f]+)$/u.test(part))
      || (parts.length === 2 && parts[1].length === 2 && /^(?:ac|co|com|edu|go|gov|ne|net|or|org)$/u.test(parts[0]))
      || isRecruitingHost(domain) || sharedHosts.some((host) => domain === host || domain.endsWith("." + host))) return "";
    return domain;
  }

  root.SHUKATSU_ICON_AI_VALIDATION = { companyName, corporateDomain, isRecruitingHost };
  if (typeof module !== "undefined" && module.exports) module.exports = root.SHUKATSU_ICON_AI_VALIDATION;
})(typeof window !== "undefined" ? window : globalThis);

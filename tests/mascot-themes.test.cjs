"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");

async function importText(source) {
  return import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
}

async function loadWardrobe() {
  return importText(read("mascot-wardrobe.js"));
}

async function loadRig() {
  const wardrobeModule = `data:text/javascript;base64,${Buffer.from(read("mascot-wardrobe.js")).toString("base64")}`;
  return importText(read("mascot-rig.js").replace(
    "'./mascot-wardrobe.js'",
    JSON.stringify(wardrobeModule)
  ));
}

async function loadBlink() {
  return importText(read("mascot-blink.js"));
}

function uniqueId(prefix, svg) {
  const ids = [...svg.matchAll(/\bid="([^"]+)"/gu)].map(match => match[1]);
  assert.ok(ids.length > 4, "each portrait includes its own gradients and face clips");
  assert.equal(new Set(ids).size, ids.length, "IDs inside each SVG are unique");
  assert.ok(ids.every(id => id.startsWith(prefix + "-")), "all IDs are scoped to this portrait");
  const idSet = new Set(ids);
  const uses = [
    ...[...svg.matchAll(/url\(#([^)]+)\)/gu)].map(match => match[1]),
    ...[...svg.matchAll(/\bhref="#([^"]+)"/gu)].map(match => match[1])
  ];
  assert.ok(uses.length > 5, "the portrait references its gradients, clips, and original artwork");
  for (const id of uses) assert.ok(idSet.has(id), `SVG reference #${id} resolves inside its portrait`);
}

function geometrySignature(svg) {
  return [...svg.matchAll(/<(?:path|circle|ellipse|rect|polygon|polyline)\b[^>]*>/gu)]
    .map(match => match[0]
      .replace(/\b(?:fill|stroke|stroke-width|fill-opacity|opacity)="[^"]*"/gu, "")
      .replace(/\s+/gu, " ").trim())
    .join("|");
}

function makeJointSvg(markup) {
  const nodes = [...markup.matchAll(/<[^>]+\bdata-joint="([^"]+)"[^>]*>/gu)].map(match => {
    const attrs = match[0];
    const node = {
      dataset: {
        joint: match[1],
        ...(attrs.match(/\bdata-x="([^"]+)"/u) && { x: attrs.match(/\bdata-x="([^"]+)"/u)[1] })
      },
      attributes: {},
      setAttribute(name, value) { this.attributes[name] = String(value); }
    };
    return node;
  });
  return {
    markup,
    parentHost: null,
    nodes,
    replaceWith(next) {
      const host = this.parentHost;
      if (!host) return;
      const index = host.children.indexOf(this);
      if (index !== -1) host.children[index] = next;
      next.parentHost = host;
      this.parentHost = null;
    },
    querySelectorAll(selector) {
      const joint = selector.match(/data-joint="([^"]+)"/u)?.[1];
      return joint ? nodes.filter(node => node.dataset.joint === joint) : nodes;
    }
  };
}

const outfitNames = ["spring", "summer", "autumn", "winter", "skeleton", "cyberpunk"];
const costumeHosts = ["mascot", "themePreview", "assistant", "celebration"];

test("新しい着ぐるみ、動き、背景がオフライン起動前にキャッシュされる", () => {
  const worker = read("service-worker.js");
  const assets = [
    "district-night.webp", "prism-glass.webp", "lakeside.svg",
    "mascot-2-5d.png", "mascot-blink-closed.png"
  ];
  const modules = ["mascot-motion.js", "mascot-rig.js", "mascot-wardrobe.js", "mascot-blink.js"];
  for (const asset of assets) {
    assert.ok(fs.existsSync(path.join(root, "assets", asset)), `assets/${asset} exists`);
    assert.ok(worker.includes(`./assets/${asset}`), `service worker caches assets/${asset}`);
  }
  for (const module of modules) {
    assert.ok(fs.existsSync(path.join(root, module)), `${module} exists`);
    assert.ok(worker.includes(`./${module}`), `service worker caches ${module}`);
  }
});

test("季節4種とテーマ2種は専用名と異なる衣装ジオメトリを持つ", async () => {
  const wardrobe = await loadWardrobe();
  const rig = await loadRig();
  const names = new Set();
  const geometries = new Set();
  for (const [index, outfit] of outfitNames.entries()) {
    const portrait = rig.buildPortrait(outfit, `wardrobe${index}`);
    assert.equal(wardrobe.wardrobe(outfit).name, portrait.name);
    assert.ok(portrait.name, `${outfit} has a display name for its design`);
    names.add(portrait.name);
    geometries.add(geometrySignature(portrait.svg));
    if (outfit === "skeleton") assert.match(portrait.svg, /data-joint="wing"/u);
    if (outfit === "cyberpunk") assert.match(portrait.svg, /data-joint="led"/u);
  }
  assert.equal(names.size, outfitNames.length, "every design has its own name");
  assert.equal(geometries.size, outfitNames.length, "each design changes actual garment outlines");
});

test("4つの同時表示でもSVGの定義、参照、クリップがインスタンスごとに独立する", async () => {
  const rig = await loadRig();
  const html = read("index.html");
  const dynamicallyCreatedMascot = read("app.js");
  assert.equal((html.match(/data-mascot-motion\b/gu) || []).length, costumeHosts.length);
  assert.match(html, /data-mascot-motion[^>]*aria-hidden="true"/u);
  assert.match(html, /id="costumeName"[^>]*aria-live="polite"/u);
  assert.match(html, /id="tryGesture"[^>]*>手を振る/u);
  assert.match(dynamicallyCreatedMascot, /mascot\.setAttribute\("data-mascot-motion", ""\)/u);

  for (const outfit of outfitNames) {
    const svgs = costumeHosts.map((_, index) => rig.buildPortrait(outfit, `paper${index}`).svg);
    for (const [index, svg] of svgs.entries()) uniqueId(`paper${index}`, svg);
    const sharedIds = svgs.map(svg => new Set([...svg.matchAll(/\bid="([^"]+)"/gu)].map(match => match[1])));
    for (let a = 0; a < sharedIds.length; a += 1) {
      for (let b = a + 1; b < sharedIds.length; b += 1) {
        assert.equal([...sharedIds[a]].filter(id => sharedIds[b].has(id)).length, 0,
          `host ${a} cannot override host ${b}'s SVG paints or clips`);
      }
    }
  }
});

test("本物のポーズと関節を使い、独立した手振り、まばたき、静止ポーズを確かめる", async () => {
  const { buildPortrait, gestureAt, bindJoints } = await loadRig();
  const { blinkAmountAt } = await loadBlink();
  const svg = makeJointSvg(buildPortrait("skeleton", "rig").svg);
  const pose = bindJoints(svg);
  const idle = gestureAt("idle", 0);

  const greeting = gestureAt("greet", 1.25);
  assert.equal(greeting.finished, false);
  assert.ok(Math.abs(greeting.wave) > 1);
  assert.equal(gestureAt("greet", 2.6).finished, true);
  assert.ok(gestureAt("celebrate", 1.6).leap > .8);
  assert.ok(gestureAt("encourage", 1.2).tilt > 0);
  assert.ok(gestureAt("dress", .65).leap > 0);

  const animatedTime = 2.534;
  pose(animatedTime, idle, 0, 0, 0, false);
  const livelyLeft = svg.nodes.find(node => node.dataset.joint === "left").attributes.transform;
  const livelyRight = svg.nodes.find(node => node.dataset.joint === "right").attributes.transform;
  assert.notEqual(livelyLeft, livelyRight, "the two arm joints move independently");
  assert.notEqual(livelyLeft, "rotate(0 99 153)", "the idle character occasionally waves by itself");
  const livelyWing = svg.nodes.filter(node => node.dataset.joint === "wing")
    .map(node => node.attributes.transform);
  assert.ok(livelyWing.some(transform => /scale\(1\.11 1\)/u.test(transform)),
    "prism wings breathe independently of the silhouette");

  pose(animatedTime, idle, .5, 0, 0, false);
  assert.match(svg.nodes.find(node => node.dataset.joint === "eyes").attributes.transform, /scale\(1 0\.5\)/u);
  assert.equal(blinkAmountAt(.065), 1, "the closed-eye patch reaches its real blink hold");
  assert.equal(blinkAmountAt(.205), 0, "the original eyes are restored after the blink");

  pose(animatedTime, idle, 0, 0, 0, true);
  assert.equal(svg.nodes.find(node => node.dataset.joint === "float").attributes.transform, "translate(0 0)",
    "paused or reduced motion settles the entire portrait");
  assert.equal(svg.nodes.find(node => node.dataset.joint === "left").attributes.transform, "rotate(0 99 153)");
  assert.equal(svg.nodes.find(node => node.dataset.joint === "eyes").attributes.transform, "translate(0 524)scale(1 1) translate(0 -524)");
});

test("実際のアニメーションを停止し、衣装変更で4つの表示を更新する", async () => {
  const [{ buildPortrait, gestureAt, bindJoints }, { createBlinkTimeline }] = await Promise.all([
    loadRig(), importText(read("mascot-blink.js"))
  ]);

  const hosts = costumeHosts.map((id, index) => ({
    id, dataset: {}, listeners: {}, children: [], parentDialog: index === 1,
    classList: { add(name) { (this.names ||= new Set()).add(name); } },
    addEventListener(name, callback) { this.listeners[name] = callback; },
    prepend(node) { node.parentHost = this; this.children.unshift(node); },
    closest(selector) { return selector === "#themeDialog" && this.parentDialog ? dialog : null; }
  }));
  const dialog = { open: true, contains(host) { return host.parentDialog; }, addEventListener() {} };
  const rootElement = { dataset: { outfit: "winter" }, listeners: {}, addEventListener() {} };
  const docListeners = {};
  dialog.querySelector = selector => selector === "[data-mascot-motion]" ? hosts[1] : null;
  const document = {
    documentElement: rootElement, hidden: false,
    querySelectorAll(selector) { return selector === "[data-mascot-motion]" ? hosts : []; },
    querySelector(selector) { return selector === "#themeDialog" ? dialog : selector === "#tryGesture" ? tryGesture : null; },
    getElementById() { return costumeName; },
    createElement() {
      return { content: { firstElementChild: null }, set innerHTML(markup) {
        this.content.firstElementChild = makeJointSvg(markup);
      } };
    },
    addEventListener(name, callback) { docListeners[name] = callback; }
  };
  const costumeName = { textContent: "" };
  const tryGesture = { hidden: true, addEventListener(name, callback) { this.listeners ||= {}; this.listeners[name] = callback; } };
  const observers = [];
  class FakeMutationObserver {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe(target) { this.target = target; }
  }
  class FakeIntersectionObserver {
    constructor(callback) { this.callback = callback; this.targets = []; observers.push(this); }
    observe(target) { this.targets.push(target); }
  }
  let scheduledFrame = 0;
  let canceledFrame = false;
  const window = {
    matchMedia() { return { matches: false, addEventListener() {} }; },
    addEventListener() {},
    requestAnimationFrame() { scheduledFrame += 1; return scheduledFrame; },
    cancelAnimationFrame() { canceledFrame = true; }
  };
  const context = vm.createContext({
    window, document, IntersectionObserver: FakeIntersectionObserver,
    MutationObserver: FakeMutationObserver,
    requestAnimationFrame: (...args) => window.requestAnimationFrame(...args),
    cancelAnimationFrame: (...args) => window.cancelAnimationFrame(...args),
    buildPortrait, gestureAt, bindJoints, createBlinkTimeline, Math, Set, Map,
    console
  });
  const motionSource = read("mascot-motion.js").replace(/^import .*;\r?\n/gmu, "");
  vm.runInContext(motionSource, context, { filename: "mascot-motion.js" });

  const jointObserver = observers.find(observer => observer instanceof FakeIntersectionObserver);
  jointObserver.callback(jointObserver.targets.map(target => ({ target, isIntersecting: true })));
  for (const [index, host] of hosts.entries()) {
    assert.equal(host.children.length, 1, `${host.id} receives one articulated SVG`);
    assert.equal(host.dataset.costume, "winter");
    assert.ok(host.dataset.motionState);
    uniqueId(`paper${index}`, host.children[0].nodes ? readRenderedSvg(host.children[0]) : "");
  }
  assert.equal(costumeName.textContent, "雪のケープコート");
  assert.equal(hosts[1].dataset.motionPlayback, "running");
  assert.equal(hosts[0].dataset.motionPlayback, "paused", "only the open costume preview animates in its dialog");
  tryGesture.listeners.click();
  assert.equal(hosts[1].dataset.motionGesture, "greet", "the preview control starts the real greeting pose");

  const pageObserver = observers.find(observer => observer instanceof FakeMutationObserver && observer.target === rootElement);
  rootElement.dataset.motion = "off";
  pageObserver.callback();
  for (const host of hosts) {
    assert.equal(host.dataset.motionPlayback, "paused", "all four animated displays pause together");
    assert.equal(host.dataset.motionState, "reduced");
  }
  assert.equal(canceledFrame, true, "pausing cancels the pending animation frame");

  canceledFrame = false;
  delete rootElement.dataset.motion;
  pageObserver.callback();
  assert.equal(hosts[1].dataset.motionPlayback, "running", "resuming starts the visible costume preview again");
  assert.equal(canceledFrame, false);

  dialog.open = false;
  const dialogObserver = observers.find(observer => observer instanceof FakeMutationObserver && observer.target === dialog);
  dialogObserver.callback();
  for (const host of hosts) assert.equal(host.dataset.motionPlayback, "running");
  document.hidden = true;
  docListeners.visibilitychange();
  for (const host of hosts) assert.equal(host.dataset.motionPlayback, "paused", "hidden browser tabs release the animation loop");

  rootElement.dataset.outfit = "skeleton";
  pageObserver.callback();
  for (const host of hosts) {
    assert.equal(host.dataset.costume, "skeleton");
    assert.ok(host.children[0].nodes.some(node => node.dataset.joint === "wing"));
  }
});

function readRenderedSvg(svg) {
  // The mock retains all original IDs on the parsed joint nodes. For the
  // instance-isolation test, compare the generated markup kept with the mock.
  return svg.markup || "";
}

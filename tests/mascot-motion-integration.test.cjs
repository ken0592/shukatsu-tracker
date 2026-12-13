"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const appSource = fs.readFileSync(path.join(root, "app.js"), "utf8");

function extractMascotDefault() {
  const match = appSource.match(/^const defaultMascotImage = (["'`])([^\n]*?)\1;$/m);
  assert.ok(match, "Expected app.js to declare defaultMascotImage as a string");
  return { declaration: match[0], source: match[2] };
}

function extractFunction(source, name) {
  const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
  assert.notEqual(start, -1, `Expected app.js to declare ${name}()`);
  const rest = source.slice(start);
  const next = rest.slice(1).search(/\n(?:async )?function /);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

function mascotMotionHarness(extra = {}) {
  const events = [];
  const hosts = [0, 1].map(() => ({
    dispatchEvent(event) { events.push({ host: this, event }); return true; }
  }));
  const images = [0, 1].map(() => {
    const parent = { classList: { remove() {} } };
    return {
      _src: "./assets/buddy-winter.png", hidden: true, reloads: 0,
      getAttribute(name) { return name === "src" ? this._src : null; },
      set src(value) { this._src = value; this.reloads++; },
      get src() { return this._src; },
      closest() { return parent; }
    };
  });
  const functions = ["getMascotImageSrc", "setMascotImage", "playMascotMotion", "showCelebration", "closeCelebration", "openMascotHelp"]
    .filter(name => appSource.includes(`function ${name}(`))
    .map(name => extractFunction(appSource, name));
  const context = {
    mascotState: { celebrationTimer: 1, didDrag: false },
    state: { aiReturnAfterCelebration: false, aiCards: [] },
    events,
    CustomEvent: class CustomEvent { constructor(type, options) { this.type = type; this.bubbles = false; Object.assign(this, options); } },
    document: {
      documentElement: { dataset: { outfit: "winter" } },
      querySelectorAll(selector) {
        if (selector === "[data-mascot-motion]") return hosts;
        if (selector === ".mascot img, .celebration-character") return images;
        assert.fail(`Unexpected mascot selector: ${selector}`);
      },
      body: { classList: { add() {}, remove() {} } }
    },
    window: { clearTimeout() {}, setTimeout() { return 1; } },
    els: {},
    ...extra
  };
  vm.createContext(context);
  vm.runInContext(`${extractMascotDefault().declaration}\n${functions.join("\n")}`, context);
  return { context, hosts, events, images };
}

test("all celebration moods keep the active theme-specific character artwork", () => {
  const { context } = mascotMotionHarness({
    document: {
      documentElement: { dataset: { outfit: "winter" } },
      querySelectorAll() { return []; },
      body: { classList: { add() {}, remove() {} } }
    }
  });
  const themes = ["spring", "summer", "autumn", "winter", "skeleton", "cyberpunk", "quest", "clockwork", "candy"];
  for (const outfit of [...themes, "unsafe", undefined]) {
    context.document.documentElement.dataset.outfit = outfit;
    const expected = outfit && themes.includes(outfit)
      ? `./assets/buddy-${outfit}.png`
      : extractMascotDefault().source;
    for (const mood of ["normal", "angry", "celebrate", "encourage", "unknown"]) {
      assert.equal(context.getMascotImageSrc(mood), expected, `mood ${mood} keeps ${expected}`);
    }
  }
});

test("theme changes update both portraits and repeated gestures do not reload artwork", () => {
  const { context, images } = mascotMotionHarness();
  context.setMascotImage("angry");
  for (const image of images) {
    assert.equal(image.src, "./assets/buddy-winter.png");
    assert.equal(image.reloads, 0);
    assert.equal(image.hidden, false);
  }
  context.document.documentElement.dataset.outfit = "cyberpunk";
  context.setMascotImage("celebrate");
  for (const image of images) {
    assert.equal(image.src, "./assets/buddy-cyberpunk.png");
    assert.equal(image.reloads, 1);
  }
  context.setMascotImage("encourage");
  for (const image of images) assert.equal(image.reloads, 1);
});

test("mascot motion dispatch reaches both app hosts for each supported gesture", () => {
  const { context, hosts, events } = mascotMotionHarness();
  for (const action of ["greet", "celebrate", "encourage", "idle"]) {
    context.playMascotMotion(action);
  }
  assert.equal(events.length, 8);
  for (const action of ["greet", "celebrate", "encourage", "idle"]) {
    const deliveries = events.filter(({ event }) => event.detail.action === action);
    assert.equal(deliveries.length, 2);
    assert.ok(hosts.every(host => deliveries.some(delivery => delivery.host === host)));
    assert.ok(deliveries.every(({ event }) => event.type === "mascot:motion" && event.bubbles === false));
  }
});

test("opening chat greets; success and rejection celebrate with matching gestures; closing stops the gesture", () => {
  const h = mascotMotionHarness({
    setMascotImage() {},
    renderCelebrationTitle() {},
    createConfetti() {},
    showMascotBubble() {},
    setMascotVelocity() {},
    showToast() {},
    openAiImportDialog() {}
  });
  const { context, events } = h;
  const classList = () => {
    const names = new Set();
    return {
      add(name) { names.add(name); },
      remove(name) { names.delete(name); },
      toggle(name, force) {
        if (force) names.add(name);
        else names.delete(name);
        return Boolean(force);
      },
      contains(name) { return names.has(name); }
    };
  };
  context.els = {
    mascotHelpPanel: { hidden: true }, mascot: { setAttribute() {}, classList: classList() },
    mascotOrganize: { focus() {} }, celebrationEyebrow: { textContent: "" },
    celebrationTitle: { innerHTML: "" }, celebrationMessage: { textContent: "" },
    celebrationOverlay: { hidden: true, classList: classList() },
    celebrationConfetti: { textContent: "" }
  };
  context.state = { aiReturnAfterCelebration: false, aiCards: [] };

  context.scheduleItems = () => [];
  context.renderMascotAgenda = () => "今日の予定";
  context.openMascotHelp();
  assert.equal(context.els.mascotHelpPanel.hidden, false);
  assert.deepEqual(events.map(({ event }) => event.detail.action), ["greet", "greet"]);

  context.showCelebration({ companyName: "テスト社" }, {
    mood: "normal", title: "通過！", message: "おめでとう", bubble: "やった！"
  });
  assert.equal(context.els.celebrationOverlay.hidden, false);
  assert.deepEqual(events.slice(-2).map(({ event }) => event.detail.action), ["celebrate", "celebrate"]);
  assert.equal(context.els.celebrationOverlay.classList.contains("is-rejection"), false);

  context.showCelebration({ companyName: "テスト社" }, {
    mood: "angry", title: "次へ！", message: "休んでいこう", bubble: "大丈夫"
  });
  assert.deepEqual(events.slice(-2).map(({ event }) => event.detail.action), ["encourage", "encourage"]);
  assert.equal(context.els.celebrationOverlay.classList.contains("is-rejection"), true);

  context.closeCelebration();
  assert.equal(context.els.celebrationOverlay.hidden, true);
  assert.deepEqual(events.slice(-2).map(({ event }) => event.detail.action), ["idle", "idle"]);
});

test("drag still moves and saves the mascot after renderer canvas is added", () => {
  const saves = [];
  const handlers = ["handleMascotPointerDown", "handleMascotPointerMove", "handleMascotPointerUp"]
    .map(name => extractFunction(appSource, name));
  const classNames = new Set();
  const host = {
    style: {},
    getBoundingClientRect() { return { left: 40, top: 50, width: 96, height: 113 }; },
    classList: {
      add(name) { classNames.add(name); },
      remove(name) { classNames.delete(name); },
      toggle() {}
    },
    setPointerCapture() {}, hasPointerCapture() { return true; }, releasePointerCapture() {}
  };
  const context = {
    els: { mascot: host },
    mascotState: { x: 28, y: 140, vx: 0.075, isDragging: false, didDrag: false },
    getMascotBounds: () => ({ minX: 10, minY: 74, maxX: 300, maxY: 500 }),
    clampNumber(value, min, max) { return Math.min(max, Math.max(min, value)); },
    applyMascotPosition() {},
    saveMascotPosition() { saves.push([context.mascotState.x, context.mascotState.y]); },
    Math, Set
  };
  vm.createContext(context);
  vm.runInContext(handlers.join("\n"), context);
  const event = (values = {}) => ({
    pointerType: "mouse", button: 0, pointerId: 7, clientX: 50, clientY: 60,
    preventDefault() {}, ...values
  });

  context.handleMascotPointerDown(event());
  assert.equal(context.mascotState.isDragging, true);
  context.handleMascotPointerMove(event({ clientX: 72, clientY: 84 }));
  assert.equal(context.mascotState.didDrag, true, "the click listener must suppress the post-drag click");
  assert.deepEqual([context.mascotState.x, context.mascotState.y], [62, 74]);
  assert.ok(classNames.has("is-dragging"));
  context.handleMascotPointerUp(event());
  assert.equal(context.mascotState.isDragging, false);
  assert.equal(saves.length, 1);
  assert.deepEqual(saves[0], [62, 74]);
  assert.ok(!classNames.has("is-dragging"));

  // On a phone the docked portrait is larger than the floating one.
  classNames.add("is-docked");
  host.getBoundingClientRect = () => classNames.has("is-docked")
    ? { left: 200, top: 100, width: 86, height: 98 }
    : { left: 0, top: 0, width: 60, height: 72 };
  context.handleMascotPointerDown(event({ clientX: 243, clientY: 149 }));
  context.handleMascotPointerMove(event({ clientX: 120, clientY: 200 }));
  assert.deepEqual([context.mascotState.x, context.mascotState.y], [90, 164]);
  context.handleMascotPointerUp(event());
  assert.deepEqual(saves[1], [90, 164]);
});

test("service-worker install precaches every new mascot module, renderer dependency, and artwork", async () => {
  const source = fs.readFileSync(path.join(root, "service-worker.js"), "utf8");
  const listeners = {};
  let precached;
  const context = vm.createContext({
    self: {
      addEventListener(name, callback) { listeners[name] = callback; },
      skipWaiting() {}
    },
    caches: {
      open: async () => ({ addAll: async assets => { precached = assets; } })
    }
  });
  vm.runInContext(source, context);
  let install;
  listeners.install({ waitUntil(promise) { install = promise; } });
  await install;

  for (const asset of [
    "./mascot-motion.js",
    "./mascot-studio.js",
    "./mascot-worker.js",
    "./mascot-catalog.js",
    "./mascot-rig.js",
    "./mascot-wardrobe.js",
    "./mascot-blink.js",
    "./vendor/three.module.min.js",
    ...["spring", "summer", "autumn", "winter", "skeleton", "cyberpunk", "quest", "clockwork", "candy"].map(key => `./assets/buddy-${key}.png`),
    "./storybook.css",
    "./company-cards.css",
    ...["spring", "summer", "autumn", "winter", "prism", "circuit"].map(name => `./assets/card-${name}.svg`),
    "./assets/quest-hall.svg",
    "./assets/clock-interior.svg",
    "./assets/brass-gear.svg",
    "./assets/candy-land.svg",
    "./assets/guild-scroll.svg",
    "./assets/guild-seal.svg",
    "./assets/watch-dial.svg",
    "./assets/butter-cookie.svg",
    "./assets/jam-heart.svg",
    "./assets/chocolate.svg",
    "./clockwork.css",
    "./atmosphere.css"
  ]) {
    assert.ok(precached.includes(asset), `${asset} must be available offline`);
    assert.ok(fs.existsSync(path.join(root, asset.slice(2))), `${asset} must exist at deploy time`);
  }
});

test("each companion moves, stays in frame and settles back into its original pose", async () => {
  const { createStudio } = await import("../mascot-studio.js");
  const { companions, actionDuration } = await import("../mascot-catalog.js");
  const size = 100;
  for (const key of Object.keys(companions)) {
    const studio = createStudio(key, size);
    const rest = studio.render({ still: true });
    const idle = studio.render({ time: 1.26 });
    const signature = studio.render({ time: 1.26, age: 1.26, action: "signature" });
    let changed = 0;
    for (let i = 0; i < idle.length; i += 4) {
      if (Math.abs(idle[i] - signature[i]) > 10 || idle[i + 3] !== signature[i + 3]) changed++;
    }
    assert.ok(changed > 100, `${key} has an active gesture at the same point in its idle cycle`);
    for (const [action, duration] of Object.entries(actionDuration)) {
      for (const step of [0.25, 0.5, 0.75]) {
        const t = duration * step;
        const frame = studio.render({ action, age: t, time: t, lookX: step < 0.5 ? 1 : -1, lookY: 1 });
        for (let i = 0; i < size; i++) {
          const top = frame[i * 4 + 3], bottom = frame[frame.length - i * 4 - 1];
          const left = frame[i * size * 4 + 3], right = frame[(i + 1) * size * 4 - 1];
          assert.equal(top | bottom | left | right, 0, `${key} ${action} stays in frame`);
        }
      }
    }
    assert.deepEqual(studio.render({ still: true }), rest, `${key} has no residual rotation or displacement`);
  }
});

test("each new scenery asset is linked from the app's themed stylesheet", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /href="\.\/storybook\.css"/u);
  const css = fs.readFileSync(path.join(root, "storybook.css"), "utf8");
  for (const name of ["quest-hall", "clock-interior", "brass-gear", "candy-land", "guild-scroll", "guild-seal", "watch-dial", "butter-cookie", "jam-heart", "chocolate"]) {
    assert.ok(css.includes(`./assets/${name}.svg`), `${name} is referenced in storybook.css`);
  }
});

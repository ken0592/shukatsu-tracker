"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const keys = ["spring", "summer", "autumn", "winter", "skeleton", "cyberpunk", "quest", "clockwork", "candy"];
const catalogModule = import("../mascot-catalog.js");
const studioModule = import("../mascot-studio.js");

async function render(key, options = {}) {
  const { createStudio } = await studioModule;
  const size = 96;
  const studio = createStudio(key, size);
  const pixels = studio.render({ time: 0, age: 0, action: "idle", blink: 0, lookX: 0, lookY: 0, still: true, ...options });
  assert.ok(pixels instanceof Uint8ClampedArray, `${key} returns an RGBA pixel buffer`);
  assert.equal(pixels.length, size * size * 4, `${key} renders a complete ${size}px image`);
  return pixels;
}

function changedPixels(left, right, threshold = 5) {
  let changed = 0;
  for (let i = 0; i < left.length; i += 4) {
    const largest = Math.max(
      Math.abs(left[i] - right[i]),
      Math.abs(left[i + 1] - right[i + 1]),
      Math.abs(left[i + 2] - right[i + 2]),
      Math.abs(left[i + 3] - right[i + 3])
    );
    if (largest > threshold) changed++;
  }
  return changed;
}

function visiblePixels(rgba) {
  let count = 0;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] > 12) count++;
  return count;
}

test("季節とテーマに固有の立体キャラクターを描画し、テーマ名と個性を持つ", async () => {
  const { companions } = await catalogModule;
  const portraits = new Map();
  for (const key of keys) {
    assert.ok(companions[key]?.name, `${key} has a display name`);
    assert.ok(companions[key]?.verb, `${key} has an identity phrase`);
    const pixels = await render(key);
    assert.ok(visiblePixels(pixels) > 300, `${key} renders a visible character with clothing detail`);
    portraits.set(key, pixels);
  }
  for (let a = 0; a < keys.length; a++) {
    for (let b = a + 1; b < keys.length; b++) {
      assert.ok(changedPixels(portraits.get(keys[a]), portraits.get(keys[b]), 10) > 100,
        `${keys[a]} and ${keys[b]} have visibly different characters`);
    }
  }
});

test("通常の静止ポーズは時刻に依存せず同じ画素を返す", async () => {
  const { createStudio } = await studioModule;
  for (const key of keys) {
    const studio = createStudio(key, 96);
    const first = studio.render({ time: 0, age: 0, action: "idle", blink: 0, lookX: 0, lookY: 0, still: true });
    const second = studio.render({ time: 3.1, age: 3.1, action: "idle", blink: 0, lookX: 0, lookY: 0, still: true });
    assert.equal(changedPixels(first, second, 0), 0, `${key} stays still when still=true`);
  }
});

test("桜うさぎの待機中の動き、まばたき、ジャンプを画素で確認する", async () => {
  const { createStudio } = await studioModule;
  const key = "spring";
  const studio = createStudio(key, 96);
  const frame = settings => studio.render({ time: 0, age: 2, action: "idle", blink: 0, lookX: 0, lookY: 0, still: false, ...settings });
  const atRest = frame({ time: 0 });
  const idleLater = frame({ time: 1.7, age: 3.7 });
  const blink = frame({ time: 0, blink: 1 });
  const jump = frame({ time: 0.8, action: "signature" });
  assert.ok(changedPixels(atRest, idleLater) > 20, "the idle character breathes or shifts over time");
  assert.ok(changedPixels(atRest, blink) > 0, "blink changes the rendered eyes");
  assert.ok(changedPixels(atRest, jump) > 30, "the signature greeting moves the character");
});

test("4画面でテーマ別ポスターを保ち、モーションの停止・再開と古いフレームを処理する", async () => {
  const { actionDuration, companions } = await catalogModule;
  let rectReads = 0;
  const source = fs.readFileSync(path.join(root, "mascot-motion.js"), "utf8")
    .replace(/^import .*;\r?\n/gmu, "")
    .replace("new URL('./mascot-worker.js', import.meta.url)", "{ href: './mascot-worker.js' }");
  const hosts = ["mascot", "preview", "assistant", "celebration"].map(id => {
    const image = {
      src: "./assets/buddy-winter.png",
      getAttribute(name) { return name === "src" ? this.src : null; },
      setAttribute(name, value) { if (name === "src") this.src = value; }
    };
    const canvas = { hidden: true, setAttribute() {}, getContext: () => ({ putImageData() {} }) };
    const classes = new Set();
    return {
      id, image, canvas, dataset: {}, listeners: {},
      classList: {
        add(name) { classes.add(name); },
        remove(name) { classes.delete(name); },
        contains(name) { return classes.has(name); }
      },
      querySelector(selector) { return selector === "img" ? image : null; },
      getBoundingClientRect() { rectReads++; return { x: 0, y: 0, width: 100, height: 100 }; },
      prepend(node) { this.canvas = node; },
      addEventListener(name, handler) { this.listeners[name] = handler; },
      closest(selector) { return selector === ".celebration-overlay" ? (id === "celebration" ? {} : null) : null; }
    };
  });
  const rootElement = { dataset: { outfit: "spring" }, listeners: {} };
  const reduced = { matches: false, listeners: {}, addEventListener(name, handler) { this.listeners[name] = handler; } };
  const observers = [];
  class MutationObserver {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe(target) { this.target = target; }
  }
  let intersection;
  class IntersectionObserver {
    constructor(callback) { this.callback = callback; intersection = this; }
    observe(target) { this.targets ||= []; this.targets.push(target); }
    disconnect() {}
  }
  const jobs = new Map();
  const scheduled = new Map();
  const workerListeners = {};
  let nextId = 0;
  const worker = {
    addEventListener(name, handler) { workerListeners[name] = handler; },
    postMessage(job) { jobs.set(job.id, job); },
    terminate() {},
    reply(id) {
      const job = jobs.get(id);
      workerListeners.message({ data: {
        type: "frame", id, key: job.key, size: job.size,
        pixels: new Uint8ClampedArray(job.size * job.size * 4)
      } });
    }
  };
  const preview = { open: false, contains() { return false; } };
  const elements = { "#themeDialog": preview, "#tryGesture": null, "#costumeName": { textContent: "" } };
  const documentListeners = {};
  const document = {
    documentElement: rootElement, hidden: false,
    createElement() { return { hidden: true, setAttribute() {}, getContext: () => ({ putImageData() {} }) }; },
    querySelector(selector) { return elements[selector] || null; },
    querySelectorAll(selector) { return selector === "[data-mascot-motion]" ? hosts : []; },
    getElementById(id) { return hosts.find(host => host.id === id) || null; },
    addEventListener(name, handler) { documentListeners[name] = handler; }
  };
  let now = 100;
  const windowListeners = {};
  const window = {
    matchMedia(query) { return query.includes("prefers-reduced-motion") ? reduced : { matches: false }; },
    addEventListener(name, handler) { windowListeners[name] = handler; },
    setTimeout(callback) { const id = ++nextId; scheduled.set(id, callback); return id; },
    clearTimeout(id) { scheduled.delete(id); }
  };
  const context = vm.createContext({
    window, document, Worker: class { constructor() { return worker; } },
    URL, performance: { now: () => now }, MutationObserver, IntersectionObserver,
    Uint8ClampedArray,
    ImageData: class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } },
    actionDuration, companions,
    createBlinkTimeline: () => ({ sample: () => 0, untilNextBlink: () => 5 }),
    Object, Math, Map, Set, Infinity
  });
  vm.runInContext(source, context, { filename: "mascot-motion.js" });
  const flushTimer = () => {
    const [id, callback] = [...scheduled.entries()].at(-1);
    assert.ok(callback, "visible characters have a scheduled animation frame");
    scheduled.delete(id);
    callback();
  };
  const observeVisibility = () => intersection.callback(intersection.targets.map(target => ({ target, isIntersecting: true })));
  const changeSettings = () => observers.find(observer => observer.target === rootElement).callback();
  const expectedSources = key => hosts.map(host => host.image.src === `./assets/buddy-${key}.png`);

  observeVisibility();
  assert.ok(hosts.every(host => host.dataset.motionPlayback === "running"));
  flushTimer();
  const oldSpringJob = [...jobs.values()].at(-1);
  assert.equal(oldSpringJob.key, "spring");
  worker.reply(oldSpringJob.id);
  assert.ok(hosts.every(host => !host.canvas.hidden && host.classList.contains("has-mascot-motion")));

  const beforeDrag = jobs.size;
  document.body = { classList: { contains: name => name === "arrange-dragging" } };
  now += 80;
  flushTimer();
  assert.equal(jobs.size, beforeDrag, "a card drag holds the current frame without starting a new render");
  assert.ok(hosts.every(host => !host.canvas.hidden));
  document.body.classList.contains = () => false;
  now += 80;
  flushTimer();
  assert.equal(jobs.size, beforeDrag + 1, "the entrance gesture resumes after release");
  worker.reply([...jobs.values()].at(-1).id);
  hosts[0].listeners["mascot:motion"]({ detail: { action: "signature" } });
  now += 50;
  flushTimer();
  assert.equal(jobs.size, beforeDrag + 2, "a gesture resumes rendering");
  worker.reply([...jobs.values()].at(-1).id);
  for (let step = 0; step < 5; step++) {
    now += 2000;
    flushTimer();
    const latest = [...jobs.values()].at(-1);
    worker.reply(latest.id);
  }
  const idleJobs = jobs.size;
  now += 1000;
  flushTimer();
  assert.equal(jobs.size, idleJobs, "idle characters do not continuously render");

  const previousFrame = [...jobs.values()].at(-1);
  for (let x = 60; x <= 90; x++) {
    windowListeners.pointermove({ pointerType: "mouse", clientX: x, clientY: 50 });
  }
  assert.equal(rectReads, 0, "pointer events do not read layout");
  now += 50;
  flushTimer();
  const gazeFrame = [...jobs.values()].at(-1);
  assert.equal(rectReads, 1, "the latest pointer position is measured once per tick");
  assert.ok(gazeFrame.lookX > 0);
  assert.ok(gazeFrame.time - previousFrame.time <= .08000001, "model time does not jump after idle");
  worker.reply(gazeFrame.id);
  windowListeners.blur();

  reduced.matches = true;
  reduced.listeners.change();
  assert.ok(hosts.every(host => host.dataset.motionPlayback === "paused" && host.canvas.hidden));
  assert.ok(expectedSources("spring").every(Boolean), "reduced motion shows the current theme poster");

  reduced.matches = false;
  now += 50;
  reduced.listeners.change();
  assert.ok(hosts.every(host => host.dataset.motionPlayback === "running"));
  flushTimer();
  const staleSpringJob = [...jobs.values()].at(-1);

  rootElement.dataset.outfit = "cyberpunk";
  changeSettings();
  assert.ok(expectedSources("cyberpunk").every(Boolean), "all four hosts switch to the theme's poster");
  worker.reply(staleSpringJob.id);
  assert.ok(hosts.every(host => host.canvas.hidden && !host.classList.contains("has-mascot-motion")),
    "a reply for the previous outfit cannot draw over the new poster");

  now += 50;
  flushTimer();
  const neonJob = [...jobs.values()].at(-1);
  assert.equal(neonJob.key, "cyberpunk");
  worker.reply(neonJob.id);
  assert.ok(hosts.every(host => !host.canvas.hidden && host.dataset.costume === "cyberpunk"));

  rootElement.dataset.motion = "off";
  changeSettings();
  assert.ok(hosts.every(host => host.dataset.motionPlayback === "paused" && host.canvas.hidden));
  assert.ok(expectedSources("cyberpunk").every(Boolean));
  delete rootElement.dataset.motion;
  changeSettings();
  assert.ok(hosts.every(host => host.dataset.motionPlayback === "running"),
    "removing the motion-off setting resumes visible characters");
});

test("production asset cache includes the motion renderer and each theme-specific character", () => {
  const worker = fs.readFileSync(path.join(root, "service-worker.js"), "utf8");
  for (const module of ["mascot-motion.js", "mascot-worker.js", "mascot-rig.js", "mascot-studio.js", "mascot-catalog.js", "vendor/three.module.min.js"]) {
    assert.ok(fs.existsSync(path.join(root, module)), `${module} exists`);
    assert.ok(worker.includes(`./${module}`), `${module} is available offline`);
  }
  for (const key of keys) {
    const file = `assets/buddy-${key}.png`;
    assert.ok(fs.existsSync(path.join(root, file)), `${file} exists`);
    assert.ok(worker.includes(`./${file}`), `${file} is available offline`);
  }
});

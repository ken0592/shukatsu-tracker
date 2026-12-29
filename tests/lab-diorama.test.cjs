const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const { matrix } = require("../lab-invite-qr.js");
const source = fs.readFileSync(require.resolve("../lab-diorama.js"), "utf8");
const qr = matrix("https://example.test/#lab-invite=" + "a".repeat(32));

function setup(reduced = false) {
  const frames = new Map(), timers = new Map();
  let last = 0, strokes = 0, now = 0;
  const queue = (set, fn) => { set.set(++last, fn); return last; };
  function draw(...coords) {
    for (const value of coords) assert.ok(Number.isFinite(value));
    strokes++;
  }
  const ctx = new Proxy({
    createRadialGradient(...coords) { draw(...coords); return { addColorStop() {} }; },
    drawImage(_img, ...coords) { draw(...coords); }
  }, { get(target, key) { return target[key] ?? draw; } });
  const canvas = { parentElement: { clientWidth: 360, clientHeight: 285 }, getContext: () => ctx };
  const document = { documentElement: { dataset: { motion: reduced ? "off" : "on" } },
    createElement() { return { ...canvas }; },
    addEventListener(event, fn) { this[event] = fn; },
    removeEventListener(event, fn) { assert.equal(fn, this[event]); delete this[event]; } };
  const env = { document, window: { matchMedia: () => ({ matches: false }), devicePixelRatio: 3 },
    ResizeObserver: class { observe() {} disconnect() {} }, performance: { now: () => now },
    setTimeout: fn => queue(timers, fn), clearTimeout: id => timers.delete(id),
    requestAnimationFrame: fn => queue(frames, fn), cancelAnimationFrame: id => frames.delete(id) };
  vm.runInNewContext(source.replace("export function createRoom", "function createRoom"), env);
  const room = env.createRoom(canvas, "winter");
  function tick(delta) {
    now += delta;
    const batch = [...frames.values()];
    frames.clear();
    for (const fn of batch) fn(now);
  }
  return { room, tick, document, canvas, active: () => timers.size + frames.size, strokes: () => strokes };
}

test("all four miniature rooms move to a stationary QR, then light the empty desk and release rendering", () => {
  const h = setup();
  for (const season of ["spring", "summer", "autumn", "winter"]) {
    const before = h.strokes();
    h.room.season(season);
    h.room.turn(.24);
    h.tick(16);
    assert.ok(h.strokes() > before);
  }
  assert.equal(h.canvas.width, 720);
  let finished = 0;
  h.room.view(true, qr, false, () => finished++);
  h.tick(450);
  assert.equal(finished, 0);
  h.tick(700);
  assert.equal(finished, 1);
  assert.equal(h.active(), 0);
  h.room.view(false, null, true, () => finished++);
  h.tick(390);
  h.tick(720);
  assert.equal(finished, 2);
  assert.ok(h.active() > 0);
  h.document.hidden = true;
  h.document.visibilitychange();
  assert.equal(h.active(), 0);
  h.document.hidden = false;
  h.document.visibilitychange();
  h.tick(50);
  h.room.destroy();
  assert.equal(h.active(), 0);
  assert.equal(h.document.visibilitychange, undefined);
});

test("motion off skips the flight and keeps no background drawing timer", () => {
  const h = setup(true);
  h.tick(16);
  assert.equal(h.active(), 0);
  let finished = false;
  h.room.view(true, qr, false, () => { finished = true; });
  h.tick(16);
  assert.equal(finished, true);
  assert.equal(h.active(), 0);
  h.room.destroy();
});

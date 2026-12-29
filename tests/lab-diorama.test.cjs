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
    arc(x,y,r,start,end) { draw(x,y,r,start,end); },
    createRadialGradient(...coords) { draw(...coords); return { addColorStop() {} }; },
    drawImage(_img, ...coords) { draw(...coords); }
  }, { get(target, key) { return target[key] ?? draw; } });
  const canvas = { parentElement: { clientWidth: 360, clientHeight: 285 }, getContext: () => ctx };
  const document = { documentElement: { dataset: { motion: reduced ? "off" : "on" } },
    createElement() { return { ...canvas }; },
    addEventListener(event, fn) { this[event] = fn; },
    removeEventListener(event, fn) { assert.equal(fn, this[event]); delete this[event]; } };
  const meshes = [], cameras = [];
  const env = { document, window: { matchMedia: () => ({ matches: false }), devicePixelRatio: 3,
      SHUKATSU_INVITE_QR: { matrix } },
    townFocalLength: require("../lab-town.js").townFocalLength,
    buildTown: (code, season, lit) => ({ vertices: {code,season,lit}, lamps: [] }),
    createRenderer: () => ({
      setMesh(v) { meshes.push(v); },
      draw(_, w, h, camera) { draw(w,h,...camera); cameras.push(camera); },
      destroy() {}
    }),
    ResizeObserver: class { observe() {} disconnect() {} }, performance: { now: () => now },
    setTimeout: fn => queue(timers, fn), clearTimeout: id => timers.delete(id),
    requestAnimationFrame: fn => queue(frames, fn), cancelAnimationFrame: id => frames.delete(id) };
  vm.runInNewContext(source.replace(/^import .*;$/gm, "").replace("export function createRoom", "function createRoom"), env);
  const room = env.createRoom(canvas, "winter");
  function tick(delta) {
    now += delta;
    const batch = [...frames.values()];
    frames.clear();
    for (const fn of batch) fn(now);
  }
  return { room, tick, document, canvas, cameras, meshes, active: () => timers.size + frames.size, strokes: () => strokes };
}

test("all four seasons render, moving the camera to a stationary QR, then lighting the clock tower", () => {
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
  h.tick(950);
  assert.equal(finished, 1);
  assert.equal(h.active(), 0);
  h.room.view(false, null, true, () => finished++);
  h.tick(390);
  h.tick(1000);
  assert.equal(finished, 2);
  assert.equal(h.meshes.at(-1).lit, true);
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

test("overhead preview and invitation share the exact projection, with no object movement in flight", () => {
  const h = setup();
  h.tick(16);
  h.room.turn(-.6); h.tick(16);
  const start = h.cameras.at(-1);
  h.room.view(true, null, false);
  h.tick(540);
  assert.notDeepEqual(h.cameras.at(-1), start);
  h.tick(900);
  assert.equal(h.meshes.length, 1);
  const overhead = h.cameras.at(-1);
  assert.equal(overhead[0], overhead[6]);
  for (const k of [1,2,4,5]) assert.ok(Math.abs(overhead[k]) < 1e-8);
  assert.notDeepEqual(h.meshes[0].code, qr);
  h.room.view(true, qr, false); h.tick(10);
  assert.equal(h.meshes.at(-1).code, qr);
  assert.deepEqual(h.cameras.at(-1), overhead);
  h.room.view(false, qr, false); h.tick(1500);
  assert.equal(h.meshes.length, 2);
  assert.deepEqual(h.cameras.at(-1), start);
  h.room.destroy();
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

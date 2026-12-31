const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const { matrix } = require("../lab-invite-qr.js");
const source = fs.readFileSync(require.resolve("../lab-diorama.js"), "utf8");
const qr = matrix("https://example.test/#lab-invite=" + "a".repeat(32));

function setup(reduced = false, site) {
  const frames = new Map(), timers = new Map(), scenes = [], faces = [], tilts = [];
  let last = 0, now = 0, painted = false, overlays = 0, skies = 0, disconnected = false;
  const queue = (set, fn) => { set.set(++last, fn); return last; };
  function draw(...coords) {
    for (const value of coords) if (typeof value === "number") assert.ok(Number.isFinite(value));
    if (painted) overlays++;
  }
  const ctx = new Proxy({
    drawImage(_img, ...coords) { draw(...coords); },
    fillRect(...coords) { draw(...coords); }
  }, { get(target, key) { return target[key] ?? draw; } });
  const canvas = { parentElement: { clientWidth: 360, clientHeight: 285 }, getContext: () => ctx };
  const backgrounds = [];
  const document = { documentElement: { dataset: { motion: reduced ? "off" : "on" } },
    createElement() {
      const background = { ...canvas };
      backgrounds.push(background);
      return background;
    },
    addEventListener(event, fn) { this[event] = fn; },
    removeEventListener(event, fn) { assert.equal(fn, this[event]); delete this[event]; } };
  const env = { document, window: { matchMedia: () => ({ matches: false }), devicePixelRatio: 3,
      SHUKATSU_INVITE_QR: { matrix } },
    drawSky() { skies++; },
    drawLaunch(_ctx, options, cache) {
      scenes.push({ ...options });
      painted = true;
      cache.canvas ||= { width: 16, height: 16 };
      cache.geometry = {};
    },
    ResizeObserver: class { observe() {} disconnect() { disconnected = true; } },
    performance: { now: () => now },
    setTimeout: fn => queue(timers, fn), clearTimeout: id => timers.delete(id),
    requestAnimationFrame: fn => queue(frames, fn), cancelAnimationFrame: id => frames.delete(id) };
  vm.runInNewContext(source.replace(/^import .*;$/gm, "").replace(/^export function /gm, "function "), env);
  const room = env.createRoom(canvas, face => faces.push(face), value => tilts.push(value), site);
  function tick(delta) {
    painted = false;
    now += delta;
    const batch = [...frames.values()];
    frames.clear();
    for (const fn of batch) fn(now);
  }
  return { room, tick, document, canvas, scenes, faces, tilts, backgrounds,
    overlays: () => overlays, skies: () => skies, disconnected: () => disconnected,
    active: () => timers.size + frames.size };
}

test("the camera moves overhead, then returns for a launch", () => {
  const h = setup();
  h.tick(16);
  assert.equal(h.canvas.width, 720);
  assert.equal(h.skies(), 1);
  let finished = 0;
  h.room.view(true, qr, false, () => finished++);
  h.tick(450);
  assert.equal(finished, 0);
  h.tick(1500);
  assert.equal(finished, 1);
  assert.equal(h.scenes.at(-1).grid, qr);
  assert.equal(h.scenes.at(-1).progress, 1);
  assert.equal(h.overlays(), 0);
  assert.equal(h.active(), 0);
  h.room.view(false, null, true, () => finished++);
  h.tick(390);
  assert.equal(h.scenes.at(-1).arrival, 0);
  h.tick(1610);
  assert.equal(finished, 2);
  assert.equal(h.scenes.at(-1).progress, 0);
  h.room.turn(0); h.tick(1870);
  assert.equal(h.scenes.at(-1).arrival, 1);
  assert.ok(h.active() > 0);
  h.document.hidden = true; h.document.visibilitychange();
  assert.equal(h.active(), 0);
  h.document.hidden = false; h.document.visibilitychange();
  h.tick(50);
  h.room.destroy();
  assert.equal(h.active(), 0);
  assert.equal(h.document.visibilitychange, undefined);
});

test("overhead preview and invitation stay centered and stationary", () => {
  const h = setup();
  h.tick(16);
  h.room.view(true, null, false);
  h.tick(540);
  assert.ok(h.scenes.at(-1).progress > 0 && h.scenes.at(-1).progress < 1);
  h.tick(1500);
  const overhead = h.scenes.at(-1);
  assert.equal(overhead.progress, 1);
  assert.ok(Number.isFinite(overhead.w) && Number.isFinite(overhead.h) && Number.isFinite(overhead.yaw));
  assert.equal(h.active(), 0);
  assert.notEqual(overhead.grid, qr);
  h.room.view(true, qr, false); h.tick(10);
  assert.equal(h.scenes.at(-1).grid, qr);
  for (const k of ["w", "h", "progress", "yaw"]) assert.equal(h.scenes.at(-1)[k], overhead[k], k);
  assert.equal(h.active(), 0);
  h.room.view(false, null, false); h.tick(2000);
  assert.equal(h.scenes.at(-1).progress, 0);
  assert.equal(h.scenes.at(-1).yaw, overhead.yaw);
  assert.equal(h.overlays(), 0);
  h.room.destroy();
});

test("drag, queued quarter turns, settle and return report the facing pane", () => {
  const h = setup();
  h.tick(16);
  const initial = h.scenes.at(-1).yaw;
  h.room.step(1); h.room.step(1);
  h.tick(260);
  assert.equal(h.scenes.at(-1).moving, true);
  h.tick(300);
  assert.equal(h.scenes.at(-1).moving, false);
  assert.equal(h.faces.at(-1), 2);
  assert.ok(Math.abs(h.scenes.at(-1).yaw-initial-Math.PI) < 1e-8);
  h.room.turn(.15); h.tick(16);
  const dragged = h.scenes.at(-1).yaw;
  h.room.settle(); h.tick(550);
  assert.equal(h.faces.at(-1), 2);
  assert.ok(Math.abs(h.scenes.at(-1).yaw-dragged) > .1);
  h.room.view(true, qr, false); h.tick(2000);
  const top = h.scenes.at(-1);
  h.room.turn(.9); h.room.step(1); h.room.settle(); h.tick(16);
  assert.equal(h.scenes.at(-1).yaw, top.yaw);
  assert.equal(h.faces.at(-1), 2);
  h.room.view(false, null, false); h.tick(2000);
  h.room.step(1); h.tick(550);
  assert.equal(h.faces.at(-1), 3);
  h.room.destroy();
  assert.equal(h.active(), 0);
});

test("auto tilt snaps a dragged view smoothly and does not jump during a step", () => {
  const h = setup();
  h.tick(16);
  h.room.turn(-.4); h.tick(16);
  const dragged = h.scenes.at(-1).yaw;
  h.room.view(true, qr, false); h.tick(0);
  assert.equal(h.scenes.at(-1).yaw, dragged);
  h.tick(260);
  const mid = h.scenes.at(-1).yaw;
  assert.ok(mid < dragged && mid > Math.PI / 2);
  h.tick(1700);
  assert.ok(Math.abs(h.scenes.at(-1).yaw - Math.PI / 2) < 1e-8);
  assert.equal(h.scenes.at(-1).progress, 1);
  h.room.view(false, null, false); h.tick(2000);
  h.room.step(1); h.tick(200);
  const before = h.scenes.at(-1).yaw;
  h.room.view(true, qr, false); h.tick(0);
  assert.equal(h.scenes.at(-1).yaw, before);
  h.tick(330);
  assert.ok(Math.abs(h.scenes.at(-1).yaw - Math.PI) < 1e-8);
  h.tick(1600);
  assert.equal(h.scenes.at(-1).progress, 1);
  h.room.destroy();
});

test("manual tilt scrubs continuously, keeps the grid, and reports only changes", () => {
  const h = setup();
  h.tick(16);
  h.room.view(true, qr, false);
  h.tick(400);
  assert.ok(h.scenes.at(-1).progress > 0);
  for (const t of [.12, .51, .83, .46, 1, .32, 0]) {
    h.room.tilt(t); h.tick(16);
    assert.equal(h.scenes.at(-1).progress, t);
    assert.equal(h.scenes.at(-1).grid, qr);
    assert.equal(h.tilts.at(-1), t);
    const reports = h.tilts.length;
    h.room.tilt(t); h.tick(16);
    assert.equal(h.tilts.length, reports);
    assert.equal(h.overlays(), 0);
  }
  h.room.turn(-.4); h.tick(16);
  h.room.tilt(1); h.tick(530);
  assert.ok(Math.abs(h.scenes.at(-1).yaw - Math.PI / 2) < 1e-8);
  const end = h.scenes.at(-1);
  h.room.tilt(1); h.tick(16);
  for (const k of ["w","h","progress","yaw","grid"]) assert.equal(h.scenes.at(-1)[k], end[k], k);
  h.room.destroy();
});

test("pointer follow coalesces input, tracks frame time and settles at full quality", () => {
  for(const frameTime of [8,16]) {
    const h=setup();
    h.tick(16);
    h.room.tilt(.18,true);
    h.room.tilt(.68,true);
    assert.equal(h.active(),1);
    for(let i=0;i<64;i+=frameTime) h.tick(frameTime);
    const mid=h.scenes.at(-1);
    assert.ok(Math.abs(mid.progress-.68*(1-Math.exp(-64/31)))<1e-8);
    assert.ok(mid.animating);
    h.room.view(true,qr,false);
    h.tick(0);
    assert.equal(h.scenes.at(-1).progress,mid.progress);
    h.tick(700);
    assert.equal(h.scenes.at(-1).progress,1);
    assert.equal(h.scenes.at(-1).animating,false);
    assert.equal(h.active(),0);
    h.room.destroy();
  }
});

test("reversing mid-flight keeps position, velocity and only the latest completion", () => {
  const h=setup(), finished=[];
  h.tick(16);
  h.room.view(true,qr,false,()=>finished.push("overhead"));
  for(let i=0;i<46;i++) h.tick(16);
  const before=h.scenes.at(-1).progress;
  const velocity=before-h.scenes.at(-2).progress;
  h.room.view(false,qr,false,()=>finished.push("side"),true);
  h.tick(0);
  assert.equal(h.scenes.at(-1).progress,before);
  h.tick(16);
  assert.ok(h.scenes.at(-1).progress>=before && h.scenes.at(-1).progress-before<=velocity);
  h.tick(300);
  assert.equal(h.scenes.at(-1).grid,qr);
  h.tick(1200);
  assert.equal(h.scenes.at(-1).progress,0);
  assert.notEqual(h.scenes.at(-1).grid,qr);
  assert.deepEqual(finished,["side"]);
  h.room.destroy();
});

test("hiding interrupts a return gesture and removes the live matrix immediately", () => {
  const h=setup();
  h.tick(16);
  const preview=h.scenes.at(-1).grid;
  h.room.view(true,qr,false); h.tick(2000);
  h.room.view(false,qr,false,null,true); h.tick(180);
  assert.equal(h.scenes.at(-1).grid,qr);
  h.room.view(false,null,false); h.tick(16);
  assert.ok(h.scenes.at(-1).progress>0);
  assert.equal(h.scenes.at(-1).grid,preview);
  h.room.destroy();
});

test("a short flick settles to the intended face even if the pointer outruns the next frame", () => {
  const h=setup();
  h.tick(16);
  h.room.turn(.15,true); h.room.turn(.12,true);
  h.room.settle(); h.tick(16);
  assert.ok(h.scenes.at(-1).moving);
  h.tick(520);
  assert.equal(h.scenes.at(-1).yaw,-Math.PI/2);
  h.room.destroy();
});

test("the assigned launch site stays fixed through rotation, tilt and QR display", () => {
  for (const site of ["harbor","polar","mesa","lunar","pagoda","clock","mecha","jelly"]) {
    const h = setup(true, site);
    h.tick(16);
    h.room.step(1);
    h.tick(16);
    h.room.tilt(.34);
    h.tick(16);
    h.room.view(true, qr, false);
    h.tick(16);
    assert.equal(h.scenes.at(-1).grid, qr);
    assert.ok(h.scenes.every(scene => scene.site === site));
    assert.equal(h.skies(), 1);
    assert.equal(h.active(), 0);
    h.room.destroy();
  }
});

test("robot pauses on the reassembled cube and reverses along the same flight paths",()=>{
  const h=setup(false,"mecha");
  h.tick(10);
  h.room.view(true,qr,false);
  const forward=[];
  for(let i=1;i<=43;i++) {
    h.tick(100);
    forward.push(h.scenes.at(-1).progress);
    assert.equal(h.scenes.at(-1).grid,qr);
  }
  assert.ok(forward.filter(t=>t>.16 && t<.49).length>=11);
  assert.ok(forward.filter(t=>t>=.64 && t<=.71).length>=4);
  assert.ok(forward.filter(t=>t>.8 && t<.99).length>=7);
  assert.equal(forward.at(-1),1);
  h.room.view(false,qr,false,null,true);
  for(let i=1;i<=forward.length;i++) {
    h.tick(100);
    const scene=h.scenes.at(-1);
    assert.ok(Math.abs(scene.progress-(forward[forward.length-1-i]??0))<1e-7);
    if(scene.progress>0) assert.equal(scene.grid,qr);
    else assert.notEqual(scene.grid,qr);
  }
  h.room.destroy();
});

test("motion off skips the flight and keeps no background drawing timer", () => {
  const h = setup(true);
  h.tick(16);
  assert.equal(h.active(), 0);
  h.room.step(-1); h.tick(16);
  assert.equal(h.faces.at(-1), 3);
  assert.equal(h.active(), 0);
  let finished = false;
  h.room.view(true, qr, false, () => { finished = true; });
  h.tick(16);
  assert.equal(finished, true);
  assert.equal(h.active(), 0);
  h.room.view(false, null, true); h.tick(16);
  assert.equal(h.scenes.at(-1).arrival, 1);
  assert.equal(h.active(), 0);
  h.room.destroy();
});

test("hiding pauses drawing during a transition and destroying releases the scene", () => {
  const h = setup();
  h.tick(16);
  let finished = 0;
  h.room.view(true, qr, false, () => finished++);
  h.tick(200);
  h.document.hidden = true; h.document.visibilitychange();
  assert.equal(h.active(), 0);
  h.tick(2000);
  assert.equal(finished, 0);
  h.document.hidden = false; h.document.visibilitychange(); h.tick(16);
  assert.equal(finished, 1);
  h.room.destroy();
  h.room.view(false, null, false, () => finished++);
  h.room.step(1); h.room.turn(.2); h.room.settle();
  assert.equal(h.active(), 0);
  assert.equal(h.document.visibilitychange, undefined);
  assert.equal(h.disconnected(), true);
  assert.equal(h.backgrounds[0].width, 1);
  assert.equal(h.backgrounds[0].height, 1);
});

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
    for (const value of coords) if (typeof value === "number") assert.ok(Number.isFinite(value));
    strokes++;
  }
  const ctx = new Proxy({
    arc(x,y,r,start,end) { draw(x,y,r,start,end); },
    createRadialGradient(...coords) { draw(...coords); return { addColorStop() {} }; },
    createLinearGradient(...coords) { draw(...coords); return { addColorStop() {} }; },
    drawImage(_img, ...coords) { draw(...coords); }
  }, { get(target, key) { return target[key] ?? draw; } });
  const canvas = { parentElement: { clientWidth: 360, clientHeight: 285 }, getContext: () => ctx };
  const document = { documentElement: { dataset: { motion: reduced ? "off" : "on" } },
    createElement() { return { ...canvas }; },
    addEventListener(event, fn) { this[event] = fn; },
    removeEventListener(event, fn) { assert.equal(fn, this[event]); delete this[event]; } };
  const scenes = [], scanViews = [], faces = [], textures = [];
  const env = { document, window: { matchMedia: () => ({ matches: false }), devicePixelRatio: 3,
      SHUKATSU_INVITE_QR: { matrix } },
    drawAquarium(_ctx, options, cache) {
      scenes.push({...options});
      if (!cache.length) { const texture={canvas:{width:16,height:16}}; cache.push(texture); textures.push(texture); }
    },
    ResizeObserver: class { observe() {} disconnect() {} }, performance: { now: () => now },
    setTimeout: fn => queue(timers, fn), clearTimeout: id => timers.delete(id),
    requestAnimationFrame: fn => queue(frames, fn), cancelAnimationFrame: id => frames.delete(id) };
  vm.runInNewContext(source.replace(/^import .*;$/gm, "").replace(/^export function /gm, "function "), env);
  const lighting = env.lightForCamera;
  env.lightForCamera = (context, code, ...args) => {
    scanViews.push(code);
    lighting(context, code, ...args);
  };
  const room = env.createRoom(canvas, face => faces.push(face));
  function tick(delta) {
    now += delta;
    const batch = [...frames.values()];
    frames.clear();
    for (const fn of batch) fn(now);
  }
  return { room, tick, document, canvas, scenes, scanViews, faces, textures,
    active: () => timers.size + frames.size, strokes: () => strokes };
}

test("the camera moves overhead, then returns to welcome a new animal", () => {
  const h = setup();
  h.tick(16);
  assert.ok(h.scenes.length > 0);
  assert.equal(h.canvas.width, 720);
  let finished = 0;
  h.room.view(true, qr, false, () => finished++);
  h.tick(450);
  assert.equal(finished, 0);
  assert.equal(h.scanViews.length, 0);
  h.tick(950);
  assert.equal(finished, 1);
  assert.deepEqual(h.scanViews, [qr]);
  assert.equal(h.active(), 0);
  h.room.view(false, null, true, () => finished++);
  h.tick(390);
  h.tick(1000);
  assert.equal(finished, 2);
  h.room.turn(0); h.tick(300);
  assert.equal(h.scenes.at(-1).arrival,1);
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

test("overhead preview and invitation stay centered and stationary", () => {
  const h = setup();
  h.tick(16);
  h.room.turn(-.6); h.tick(16);
  const start = h.scenes.at(-1);
  h.room.view(true, null, false);
  h.tick(540);
  assert.ok(h.scenes.at(-1).progress > 0 && h.scenes.at(-1).progress < 1);
  h.tick(900);
  const overhead = h.scenes.at(-1);
  assert.equal(overhead.progress,1);
  assert.ok(Number.isFinite(overhead.w) && Number.isFinite(overhead.h) && Number.isFinite(overhead.yaw));
  assert.equal(h.active(), 0);
  assert.equal(h.scanViews.length, 0);
  h.room.view(true, qr, false); h.tick(10);
  assert.deepEqual(h.scanViews, [qr]);
  for (const k of ["w", "h", "progress", "yaw"]) assert.equal(h.scenes.at(-1)[k], overhead[k], k);
  assert.equal(h.active(), 0);
  h.room.view(false, qr, false); h.tick(1500);
  assert.equal(h.scenes.at(-1).progress,start.progress);
  assert.equal(h.scenes.at(-1).yaw,start.yaw);
  assert.equal(h.scanViews.length, 1);
  h.room.destroy();
});

test("drag, queued quarter turns, settle and return report the facing pane", () => {
  const h=setup();
  h.tick(16);
  const initial=h.scenes.at(-1).yaw;
  h.room.step(1); h.room.step(1);
  h.tick(260);
  assert.equal(h.scenes.at(-1).moving,true);
  h.tick(300);
  assert.equal(h.scenes.at(-1).moving,false);
  assert.equal(h.faces.at(-1),2);
  assert.ok(Math.abs(h.scenes.at(-1).yaw-initial-Math.PI)<1e-8);
  h.room.turn(.15); h.tick(16);
  const dragged=h.scenes.at(-1).yaw;
  h.room.settle(); h.tick(550);
  assert.equal(h.faces.at(-1),2);
  assert.ok(Math.abs(h.scenes.at(-1).yaw-dragged)>.1);
  h.room.view(true,qr,false); h.tick(1300);
  const top=h.scenes.at(-1);
  h.room.turn(.9); h.room.step(1); h.room.settle(); h.tick(16);
  assert.equal(h.scenes.at(-1).yaw,top.yaw);
  assert.equal(h.faces.at(-1),2);
  h.room.view(false,qr,false); h.tick(1300);
  assert.equal(h.scenes.at(-1).progress,0);
  h.room.step(1); h.tick(550);
  assert.equal(h.faces.at(-1),3);
  h.room.destroy();
  assert.ok(h.textures.every(t=>t.canvas.width===1 && t.canvas.height===1));
  assert.equal(h.active(),0);
});

test("issued QR keeps four white modules around all edges and unbroken finders at fractional zoom", () => {
  const { lightForCamera } = require("../lab-diorama.js");
  const width = 585, height = 462, step = height / 53.2;
  const pixels = new Float32Array(width * height);
  const ctx = {
    save() {}, restore() {},
    fillRect(x, y, w, h) {
      assert.ok([x, y, w, h].every(Number.isInteger));
      const value = this.fillStyle === "#ffffff" ? this.globalAlpha : -this.globalAlpha;
      for (let j=y; j<y+h; j++) pixels.fill(value, j*width+x, j*width+x+w);
    }
  };
  lightForCamera(ctx, qr, step, width/2, height/2);
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    // A boundary through a pixel's exact center rounds to the next pixel.
    const i = Math.floor((x+.49999-width/2)/step+20.5), j = Math.floor((y+.49999-height/2)/step+20.5);
    if (i < -4 || i > 44 || j < -4 || j > 44) continue;
    const value = pixels[y*width+x];
    if (i < 0 || i >= 41 || j < 0 || j >= 41) assert.equal(value, 1);
    else {
      assert.equal(value < 0, qr[j][i]);
      if ((i < 8 && (j < 8 || j >= 33)) || (i >= 33 && j < 8)) assert.equal(Math.abs(value), 1);
      else assert.ok(Math.abs(value) > .5);
    }
  }
  assert.ok(Math.abs(pixels[231*width+292]) < 1, "the jellyfish remains visible beneath the ink");
});

test("motion off skips the flight and keeps no background drawing timer", () => {
  const h = setup(true);
  h.tick(16);
  assert.equal(h.active(), 0);
  h.room.step(-1); h.tick(16);
  assert.equal(h.faces.at(-1),3);
  assert.equal(h.active(),0);
  let finished = false;
  h.room.view(true, qr, false, () => { finished = true; });
  h.tick(16);
  assert.equal(finished, true);
  assert.equal(h.active(), 0);
  h.room.destroy();
});

test("hiding pauses drawing during a transition and destroying releases the scene", () => {
  const h=setup();
  h.tick(16);
  let finished=0;
  h.room.view(true,qr,false,()=>finished++);
  h.tick(200);
  h.document.hidden=true; h.document.visibilitychange();
  assert.equal(h.active(),0);
  h.tick(2000);
  assert.equal(finished,0);
  h.document.hidden=false; h.document.visibilitychange(); h.tick(16);
  assert.equal(finished,1);
  h.room.destroy();
  h.room.view(false,null,false,()=>finished++);
  h.room.step(1); h.room.turn(.2); h.room.settle();
  assert.equal(h.active(),0);
  assert.equal(h.document.visibilitychange,undefined);
  assert.ok(h.textures.every(t=>t.canvas.width===1 && t.canvas.height===1));
});

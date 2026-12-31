const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const { camera } = require("../lab-launch.js");
const source = fs.readFileSync(require.resolve("../lab-sky.js"), "utf8");

function setup(site) {
  const images = [], canvases = [], calls = [];
  let requests = 0;
  class Image {
    constructor() { this.listeners = {}; images.push(this); }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    removeEventListener(name) { delete this.listeners[name]; }
    fire(name) {
      const fn = this["on" + name] || this.listeners[name];
      if (fn) fn.call(this, { type: name, target: this });
    }
  }
  function canvas() {
    const surface = { width: 0, height: 0 };
    const methods = {
      canvas: surface,
      createLinearGradient: gradient,
      createRadialGradient: gradient,
      createPattern: () => ({}),
      measureText: () => ({ width: 10 })
    };
    function gradient(...args) {
      check(args);
      return { addColorStop(at) { assert.ok(at >= 0 && at <= 1); } };
    }
    function check(args) {
      for (const x of args) if (typeof x === "number") assert.ok(Number.isFinite(x));
    }
    const ctx = new Proxy(methods, {
      get(obj, key) {
        if (key in obj) return obj[key];
        return (...args) => { check(args); calls.push({ key, args }); };
      },
      set(obj, key, value) { obj[key] = value; return true; }
    });
    surface.getContext = () => ctx;
    canvases.push(surface);
    return surface;
  }
  const document = { createElement: name => {
    assert.equal(name, "canvas");
    return canvas();
  } };
  const env = { Image, document, Math };
  vm.runInNewContext(source.replace(/^export function /gm, "function "), env);
  const strip = canvas();
  const target = canvas();
  target.width = 640; target.height = 400;
  const ctx = target.getContext("2d");
  const sky = env.drawSky(strip.getContext("2d"), 640, 400, () => requests++, site);
  return { sky, strip, ctx, images, canvases, calls, requests: () => requests };
}

test("harbor images load locally and request a repaint when ready", () => {
  const h = setup();
  assert.deepEqual(h.images.map(i => i.src).sort(), [
    "./assets/lab-bridge.webp", "./assets/lab-harbor.webp"
  ]);
  const before = h.requests();
  h.images[0].fire("load");
  assert.equal(h.requests(), before);
  h.images[1].fire("load");
  assert.equal(h.requests(), before + 1);
  h.sky.paint(h.ctx, camera(640, 400, 0, 0), 1);
  assert.ok(h.calls.some(c => c.key === "drawImage" && c.args[0] === h.strip));
  h.sky.destroy();
  assert.equal(h.strip.width, 1);
  assert.equal(h.strip.height, 1);
});

test("the horizon wraps exactly, disappears overhead and isn't rebuilt while orbiting", () => {
  const h = setup();
  h.images.forEach(i => i.fire("load"));
  const surfaces = h.canvases.length;
  function views(yaw, tilt) {
    h.calls.length = 0;
    h.sky.paint(h.ctx, camera(360, 386, yaw, tilt), 1.5);
    return h.calls.filter(c => c.key === "drawImage").map(c => c.args.slice(1));
  }
  const front = views(0, 0);
  assert.ok(front.length);
  assert.notDeepEqual(views(Math.PI, 0), front);
  assert.deepEqual(views(2 * Math.PI, 0), front);
  assert.deepEqual(views(0, 1), []);
  assert.equal(h.canvases.length, surfaces);
  h.sky.destroy();
});

test("each new site loads just its two views, with no background images overhead", () => {
  for (const site of ["polar", "mesa", "lunar"]) {
    const h = setup(site);
    assert.deepEqual(h.images.map(i => i.src), [
      "./assets/lab-" + site + ".webp", "./assets/lab-" + site + "-back.webp"
    ]);
    h.images.forEach(i => i.fire("load"));
    h.sky.paint(h.ctx, camera(360, 386, 0, 0), 0);
    const surfaces = h.canvases.length;
    h.sky.paint(h.ctx, camera(360, 386, Math.PI, .27), 1);
    assert.equal(h.canvases.length, surfaces);
    h.calls.length = 0;
    h.sky.paint(h.ctx, camera(360, 386, 0, 1), 2);
    assert.ok(!h.calls.some(c => c.key === "drawImage"));
    h.sky.destroy();
  }
});

test("the sky can be painted at every quarter turn and pitch", () => {
  const h = setup();
  h.images.forEach(i => i.fire("load"));
  for (const t of [0, .15, .5, .9, 1]) {
    for (let i = 0; i <= 8; i++) {
      h.sky.paint(h.ctx, camera(640, 400, i * Math.PI / 4, t), 2);
    }
  }
  assert.ok(h.calls.length > 0);
  h.sky.destroy();
});

test("failed images still allow painting, and late loads after disposal are ignored", () => {
  const h = setup();
  h.images[0].fire("error");
  h.calls.length = 0;
  h.sky.paint(h.ctx, camera(640, 400, Math.PI, 0), 0);
  assert.ok(h.calls.some(c => c.key === "drawImage" && c.args[0] === h.strip));
  h.sky.destroy();
  const pending = setup();
  pending.images[0].fire("load");
  pending.sky.destroy();
  pending.images[1].fire("load");
  assert.equal(pending.requests(), 0);
  assert.equal(pending.strip.width, 1);
});

test("each miniature loads only its matching landscape and leaves no background under the QR", () => {
  for(const [model,sky] of Object.entries({pagoda:"mesa",clock:"harbor",mecha:"lunar",jelly:"polar"})) {
    const h=setup(model);
    assert.equal(h.images.length,2);
    assert.equal(h.images[0].src,"./assets/lab-"+sky+".webp");
    h.images.forEach(i=>i.fire("load"));
    h.sky.paint(h.ctx,camera(380,315,0,0,0,model),2);
    assert.ok(h.calls.some(c=>c.key==="drawImage" && c.args[0]===h.strip));
    h.calls.length=0;
    h.sky.paint(h.ctx,camera(380,315,0,1,0,model),2);
    assert.ok(!h.calls.some(c=>c.key==="drawImage"));
    h.sky.destroy();
  }
});

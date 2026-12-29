const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../lab-town-renderer.js"), "utf8");
const projection = [1,0,0,0, 0,1,0,0, 0,0,1,0];
const tri = (z, a, b = a, c = a) => new Float32Array([
  0,0,z,...a, 4,0,z,...b, 0,4,z,...c
]);
const red = [255,0,0], blue = [0,0,255], green = [0,255,0];
function setup(gl = null) {
  const canvases = [];
  const document = {
    createElement() {
      const events = new Map();
      const context = {
        createImageData(width, height) { return { width, height, data: new Uint8ClampedArray(width*height*4) }; },
        putImageData(image) { canvas.image = image; }
      };
      const canvas = {
        width: 0, height: 0, events, image: null,
        getContext(kind, options) {
          if (kind === "webgl2") { this.options = options; return gl; }
          if (kind === "2d") return context;
          return null;
        },
        addEventListener(name, fn) { events.set(name, fn); },
        removeEventListener(name) { events.delete(name); }
      };
      canvases.push(canvas);
      return canvas;
    }
  };
  const env = { document, Float32Array, Uint8ClampedArray };
  vm.runInNewContext(source.replace("export function createRenderer", "function createRenderer"), env);
  const renderer = env.createRenderer();
  const drawn = [];
  const ctx = { drawImage(...args) { drawn.push(args); } };
  return { renderer, canvases, ctx, drawn };
}
function mockGL() {
  const calls = [];
  const gl = {
    calls, VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
    ARRAY_BUFFER: 5, STATIC_DRAW: 6, DEPTH_TEST: 7, LESS: 8, CULL_FACE: 9,
    BLEND: 10, COLOR_BUFFER_BIT: 16, DEPTH_BUFFER_BIT: 32, FLOAT: 11, TRIANGLES: 12,
    createShader: () => ({}), createProgram: () => ({}), createBuffer: () => ({}),
    getShaderParameter: () => true, getProgramParameter: () => true,
    getAttribLocation: (_p, name) => name === "position" ? 0 : 1,
    getUniformLocation: (_p, name) => ({ name }),
    isContextLost: () => false
  };
  for (const name of ["shaderSource","compileShader","attachShader","linkProgram","bindBuffer","bufferData",
    "viewport","clearColor","clearDepth","enable","depthFunc","disable","clear","useProgram",
    "enableVertexAttribArray","vertexAttribPointer","uniform4fv","uniform2f","drawArrays",
    "deleteBuffer","deleteProgram","deleteShader"]) gl[name] = (...args) => calls.push([name, ...args]);
  return gl;
}
test("software rendering uses depth, interpolates colour and clears each frame", () => {
  const h = setup();
  h.renderer.setMesh(new Float32Array([...tri(5, red, green, blue), ...tri(0, blue)]));
  h.renderer.draw(h.ctx, 4, 4, projection);
  const pixel = (x, y) => Array.from(h.canvases[1].image.data.slice((y*4+x)*4, (y*4+x)*4+4));
  assert.deepEqual(pixel(0, 0), [191,32,32,255]);
  assert.deepEqual(pixel(3, 3), [0,0,0,0]);
  h.renderer.setMesh(tri(-20, green));
  h.renderer.draw(h.ctx, 4, 4, projection);
  assert.deepEqual(pixel(0, 0), [0,255,0,255]);
  h.renderer.setMesh(new Float32Array());
  h.renderer.draw(h.ctx, 4, 4, projection);
  assert.deepEqual(pixel(0, 0), [0,0,0,0]);
  assert.equal(h.drawn.length, 3);
  h.renderer.destroy();
  assert.equal(h.canvases[0].events.size, 0);
});
test("software supports reverse winding, clipping and resizing", () => {
  const h = setup();
  h.renderer.setMesh(new Float32Array([0,0,0,...red, 0,4,0,...red, 4,0,0,...red]));
  h.renderer.draw(h.ctx, 4, 4, projection);
  assert.equal(h.canvases[1].image.data[3], 255);
  h.renderer.setMesh(tri(101, blue));
  h.renderer.draw(h.ctx, 2, 2, projection);
  assert.equal(h.canvases[1].image.width, 2);
  assert.ok(h.canvases[1].image.data.every(v => v === 0));
  assert.throws(() => h.renderer.setMesh(new Float32Array(6)), /packed triangles/);
  h.renderer.destroy();
});
test("GPU clears colour and depth, falls back on loss and reuploads on restoration", () => {
  const gl = mockGL(), h = setup(gl);
  h.renderer.setMesh(tri(1, red));
  h.renderer.draw(h.ctx, 4, 4, projection);
  assert.equal(h.canvases[0].options.antialias, true);
  assert.ok(gl.calls.some(([name, value]) => name === "clear" && value === 48));
  assert.ok(gl.calls.some(([name, mode, start, count]) => name === "drawArrays" && mode === 12 && start === 0 && count === 3));
  let prevented = false;
  h.canvases[0].events.get("webglcontextlost")({ preventDefault() { prevented = true; } });
  h.renderer.draw(h.ctx, 4, 4, projection);
  assert.ok(prevented);
  assert.equal(h.canvases[1].image.data[3], 255);
  const uploads = () => gl.calls.filter(([name]) => name === "bufferData").length;
  const before = uploads();
  h.canvases[0].events.get("webglcontextrestored")();
  assert.equal(uploads(), before+1);
  h.renderer.draw(h.ctx, 4, 4, projection);
  assert.equal(h.drawn.at(-1)[0], h.canvases[0]);
  h.renderer.destroy();
  h.renderer.draw(h.ctx, 4, 4, projection);
  assert.equal(h.drawn.length, 3);
});
test("shader failure falls back without affecting the destination", () => {
  const gl = mockGL();
  gl.getShaderParameter = () => false;
  const h = setup(gl);
  h.renderer.setMesh(tri(1, red));
  h.renderer.draw(h.ctx, 4, 4, projection);
  assert.equal(h.canvases[1].image.data[0], 255);
  h.renderer.destroy();
});

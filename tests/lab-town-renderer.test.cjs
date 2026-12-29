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
  const env = { document, Float32Array, Uint8Array, Uint8ClampedArray };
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
    createShader: () => ({}), createProgram: () => ({}), createBuffer: () => ({}), createTexture: () => ({}),
    getShaderParameter: () => true, getProgramParameter: () => true,
    getAttribLocation: (_p, name) => ({ position: 0, colour: 1, texcoord: 2 })[name],
    getUniformLocation: (_p, name) => ({ name }),
    isContextLost: () => false
  };
  for (const name of ["shaderSource","compileShader","attachShader","linkProgram","bindBuffer","bufferData",
    "viewport","clearColor","clearDepth","enable","depthFunc","disable","clear","useProgram",
    "enableVertexAttribArray","vertexAttribPointer","uniform4fv","uniform2f","drawArrays",
    "deleteBuffer","deleteProgram","deleteShader","deleteTexture","activeTexture","bindTexture","texParameteri",
    "texImage2D","pixelStorei","disableVertexAttribArray","vertexAttrib2f","uniform1i","uniform1f"]) gl[name] = (...args) => calls.push([name, ...args]);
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

function atlas(uv) {
  return {
    size: 2,
    pixels: new Uint8Array([255,0,0,255, 0,255,0,255, 0,0,255,255, 255,255,255,255]),
    uv: new Float32Array(uv)
  };
}
test("software samples the top-down atlas at texel centres and interpolates without tint", () => {
  const h = setup();
  const pixel = (x, y) => Array.from(h.canvases[1].image.data.slice((y*4+x)*4, (y*4+x)*4+4));
  const mesh = tri(1, green);
  for (const [uv, expected] of [
    [[.25,.25], [255,0,0,255]], [[.75,.25], [0,255,0,255]],
    [[.25,.75], [0,0,255,255]], [[.75,.75], [255,255,255,255]],
    [[.5,.5], [128,128,128,255]], [[0,0], [255,0,0,255]], [[1,1], [255,255,255,255]]
  ]) {
    h.renderer.setMesh(mesh, atlas([...uv, ...uv, ...uv]));
    h.renderer.draw(h.ctx, 4, 4, projection);
    assert.deepEqual(pixel(0, 0), expected);
  }
  h.renderer.setMesh(mesh, atlas([.25,.25, .75,.25, .25,.75]));
  h.renderer.draw(h.ctx, 4, 4, projection);
  assert.deepEqual(pixel(0, 0), [199,32,32,255]);
  h.renderer.setMesh(mesh, atlas([-1,-1, -1,-1, -1,-1]));
  h.renderer.draw(h.ctx, 4, 4, projection);
  assert.deepEqual(pixel(0, 0), [0,255,0,255]);
  h.renderer.destroy();
});
test("GPU uploads unflipped atlas and UVs again after restoration, and frees resources", () => {
  const gl = mockGL(), h = setup(gl), texture = atlas([.25,.25, .75,.25, .25,.75]);
  h.renderer.setMesh(tri(1, red), texture);
  h.renderer.draw(h.ctx, 4, 4, projection);
  assert.ok(gl.calls.some(([name, , , , w, h, , , , pixels]) => name === "texImage2D" && w === 2 && h === 2 && pixels === texture.pixels));
  assert.ok(gl.calls.some(([name, , flip]) => name === "pixelStorei" && flip === false));
  assert.ok(gl.calls.some(([name, , data]) => name === "bufferData" && data === texture.uv));
  assert.ok(gl.calls.some(([name, index, size]) => name === "vertexAttribPointer" && index === 2 && size === 2));
  h.canvases[0].events.get("webglcontextlost")({ preventDefault() {} });
  h.canvases[0].events.get("webglcontextrestored")();
  assert.equal(gl.calls.filter(([name, , , , w]) => name === "texImage2D" && w === 2).length, 2);
  h.renderer.setMesh(tri(1, red));
  h.renderer.draw(h.ctx, 4, 4, projection);
  assert.ok(gl.calls.some(([name, index, u, v]) => name === "vertexAttrib2f" && index === 2 && u === -1 && v === -1));
  h.renderer.destroy();
  assert.ok(gl.calls.some(([name]) => name === "deleteTexture"));
});
test("rejects malformed atlases without replacing the previous mesh", () => {
  const h = setup(), mesh = tri(1, red);
  h.renderer.setMesh(mesh);
  assert.throws(() => h.renderer.setMesh(mesh, { ...atlas([0,0,0,0,0,0]), size: 0 }), /atlas/);
  assert.throws(() => h.renderer.setMesh(mesh, atlas([0,0])), /atlas/);
  h.renderer.draw(h.ctx, 4, 4, projection);
  assert.equal(h.canvases[1].image.data[0], 255);
  h.renderer.destroy();
});

test("perspective uses the projection centre and corrects vertex colours and UVs", () => {
  const h = setup();
  const mesh = new Float32Array([0,0,0,...red, 4,0,50,...green, 0,4,0,...blue]);
  const p = [1,0,0,4, 0,1,0,4, 0,0,1,0, .005];
  const pixel = () => Array.from(h.canvases[1].image.data.slice((4*12+4)*4, (4*12+4)*4+4));
  h.renderer.setMesh(mesh);
  h.renderer.draw(h.ctx, 12, 12, p);
  assert.deepEqual(pixel(), [193,31,31,255]);
  h.renderer.setMesh(mesh, atlas([.25,.25, .75,.25, .25,.75]));
  h.renderer.draw(h.ctx, 12, 12, p);
  assert.deepEqual(pixel(), [201,31,31,255]);
  h.renderer.destroy();
});
test("zero or omitted perspective retains orthographic output", () => {
  const h = setup();
  h.renderer.setMesh(tri(50, red, green, blue));
  h.renderer.draw(h.ctx, 4, 4, projection);
  const before = h.canvases[1].image.data.slice();
  h.renderer.draw(h.ctx, 4, 4, [...projection, 0]);
  assert.deepEqual(h.canvases[1].image.data, before);
  h.renderer.destroy();
  const gl = mockGL(), g = setup(gl);
  g.renderer.setMesh(tri(1, red));
  g.renderer.draw(g.ctx, 4, 4, [...projection, .005]);
  assert.ok(gl.calls.some(([name, location, value]) => name === "uniform1f" && location.name === "inverseFocal" && value === .005));
  g.renderer.draw(g.ctx, 4, 4, projection);
  assert.ok(gl.calls.some(([name, location, value]) => name === "uniform1f" && location.name === "inverseFocal" && value === 0));
  g.renderer.destroy();
});

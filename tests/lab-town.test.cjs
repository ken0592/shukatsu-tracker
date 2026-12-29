const test = require("node:test");
const assert = require("node:assert/strict");
const { buildTown } = require("../lab-town.js");
const { createRenderer } = require("../lab-town-renderer.js");
const { matrix } = require("../lab-invite-qr.js");
const seasons = ["spring", "summer", "autumn", "winter"];
const first = matrix("https://example.test/#lab-invite=" + "a".repeat(32));
const second = matrix("https://example.test/#lab-invite=" + "b".repeat(32));

function positions(vertices, minY = -Infinity) {
  const result = [];
  for (let i=0; i<vertices.length; i+=6) {
    if (vertices[i+1] > minY) result.push(vertices[i], vertices[i+1], vertices[i+2]);
  }
  return new Float32Array(result);
}

test("all seasonal meshes contain finite packed triangles with valid colours", () => {
  for (const season of seasons) {
    const town = buildTown(first, season, false);
    assert.ok(town.vertices instanceof Float32Array);
    assert.ok(town.vertices.length > 10000);
    assert.equal(town.vertices.length % 18, 0);
    for (let i=0; i<town.vertices.length; i++) {
      const v = town.vertices[i];
      assert.ok(Number.isFinite(v), season + " non-finite vertex " + i);
      if (i%6 >= 3) assert.ok(v >= 0 && v <= 255, season + " invalid colour " + i);
    }
    for (const lamp of town.lamps) assert.ok(lamp.every(Number.isFinite));
  }
});

test("changing an invitation or lighting never moves geometry within a season", () => {
  for (const season of seasons) {
    const base = positions(buildTown(first, season, false).vertices);
    assert.deepEqual(positions(buildTown(second, season, false).vertices), base, season);
    assert.deepEqual(positions(buildTown(first, season, true).vertices), base, season + " lit");
  }
});

test("the tower and buildings retain their positions in every season", () => {
  // Trees and other street decorations stay below y=5 and may change shape.
  const base = positions(buildTown(first, "winter", false).vertices, 5);
  assert.ok(base.length > 10000);
  for (const season of seasons) {
    assert.deepEqual(positions(buildTown(second, season, true).vertices, 5), base, season);
  }
});

test("the top-down software render preserves QR module contrast", () => {
  let image;
  const old = global.document;
  global.document = {
    createElement() {
      return {
        addEventListener() {}, removeEventListener() {},
        getContext(kind) {
          if (kind === "webgl2") return null;
          return {
            createImageData(width, height) { return { width, height, data: new Uint8ClampedArray(width*height*4) }; },
            putImageData(value) { image = value; }
          };
        }
      };
    }
  };
  try {
    const renderer = createRenderer(), scale = 8, size = 50*scale;
    const projection = [scale,0,0,size/2, 0,0,scale,size/2, 0,1,0,0];
    const ctx = { drawImage() {} };
    for (const season of seasons) {
      renderer.setMesh(buildTown(first, season, false).vertices);
      renderer.draw(ctx, size, size, projection);
      let mismatches = 0;
      for (let y=0; y<41; y++) for (let x=0; x<41; x++) {
        const p = ((y+5)*scale)*size*4 + ((x+5)*scale)*4;
        const luminance = .2126*image.data[p] + .7152*image.data[p+1] + .0722*image.data[p+2];
        if ((luminance < 128) !== first[y][x]) mismatches++;
      }
      assert.equal(mismatches, 0, season + " mismatched module centres");
    }
    renderer.destroy();
  } finally {
    if (old === undefined) delete global.document;
    else global.document = old;
  }
});

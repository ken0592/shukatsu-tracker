const test = require("node:test");
const assert = require("node:assert/strict");
const { buildTown, townFocalLength } = require("../lab-town.js");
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
    const town = buildTown(first, season, false), base = positions(town.vertices);
    const other = buildTown(second, season, false), lit = buildTown(first, season, true);
    assert.deepEqual(positions(other.vertices), base, season);
    assert.deepEqual(positions(lit.vertices), base, season + " lit");
    assert.deepEqual(other.atlas.uv, town.atlas.uv, season + " invitation UVs");
    assert.deepEqual(lit.atlas.uv, town.atlas.uv, season + " lit UVs");
    assert.notDeepEqual(other.atlas.pixels, town.atlas.pixels, season + " invitation texture");
  }
});

test("atlas contains finite packed UVs and a valid RGBA image", () => {
  for (const season of seasons) {
    const { vertices, atlas } = buildTown(first, season, false);
    assert.ok(atlas.pixels instanceof Uint8Array);
    assert.ok(Number.isInteger(atlas.size) && atlas.size > 0);
    assert.equal(atlas.pixels.length, atlas.size*atlas.size*4);
    assert.ok(atlas.uv instanceof Float32Array);
    assert.equal(atlas.uv.length, vertices.length/3);
    let textured = 0, plain = 0;
    for (let i=0; i<atlas.uv.length; i+=6) {
      const sentinel = atlas.uv[i] === -1 && atlas.uv[i+1] === -1;
      for (let j=0; j<6; j++) {
        const uv = atlas.uv[i+j];
        assert.ok(Number.isFinite(uv), season + " non-finite UV " + (i+j));
        if (sentinel) assert.equal(uv, -1);
        else assert.ok(uv >= 0 && uv <= 1, season + " UV outside atlas " + (i+j));
      }
      if (sentinel) plain++; else textured++;
    }
    assert.ok(textured > 100 && plain > 100, season + " needs textured and plain triangles");
  }
});

test("avenues, rooftops and the clock tower contain detailed, distinct materials", () => {
  const spring = buildTown(first, "spring", false).atlas;
  const winter = buildTown(first, "winter", false).atlas;
  function patch(atlas, x, z) {
    const step = atlas.size/41, colours = new Set(), samples = [];
    for (let y=0; y<step; y++) for (let u=0; u<step; u++) {
      const px = Math.floor((x+20.5)*step+u-step/2);
      const py = Math.floor((z+20.5)*step+y-step/2);
      const k = (py*atlas.size+px)*4, [r,g,b] = atlas.pixels.slice(k,k+3);
      colours.add((r>>4)*256 + (g>>4)*16 + (b>>4));
      samples.push(r,g,b);
    }
    return { colours: colours.size, samples };
  }
  // The processional avenue, a house roof and the clock tower's crown.
  const details = [["avenue",0,8], ["roof",3.5,7], ["clock",0,0]]
    .map(([name,x,z]) => ({ name, spring: patch(spring,x,z), winter: patch(winter,x,z) }));
  for (const item of details) assert.ok(item.spring.colours >= 8 && item.winter.colours >= 8, item.name + " lacks detail");
  assert.notDeepEqual(details[0].spring.samples, details[1].spring.samples, "avenue and roof should differ");
  assert.notDeepEqual(details[1].spring.samples, details[2].spring.samples, "roof and clock should differ");
  assert.notDeepEqual(details[1].spring.samples, details[1].winter.samples, "roof should change with the season");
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
    const projection = [scale,0,0,size/2, 0,0,scale,size/2, 0,1,0,0,1/townFocalLength];
    const ctx = { drawImage() {} };
    for (const season of seasons) {
      const town = buildTown(first, season, false);
      renderer.setMesh(town.vertices, town.atlas);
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

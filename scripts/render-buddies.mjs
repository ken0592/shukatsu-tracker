// Regenerate the posters with Node 24 using node scripts/render-buddies.mjs
import { crc32, deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { createStudio } from '../mascot-studio.js';
import { companions } from '../mascot-catalog.js';

function chunk(name, data) {
  const result = Buffer.alloc(12 + data.length);
  result.writeUInt32BE(data.length, 0);
  result.write(name, 4);
  result.set(data, 8);
  result.writeUInt32BE(crc32(result.subarray(4, -4)), 8 + data.length);
  return result;
}

function png(width, height, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6], 8);
  const stride = 4 * width;
  const rows = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    rows.set(rgba.subarray(y*stride, (y+1)*stride), y*(stride+1)+1);
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))
  ]);
}

// Downsample covered samples only, keeping the edge translucent.
function portrait(key, size, factor = 3) {
  const stride = factor * size;
  const fine = createStudio(key, stride).render({still: true});
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let i = 0; i < factor; i++) for (let j = 0; j < factor; j++) {
      const k = ((y * factor + i) * stride + x * factor + j) * 4;
      r += fine[k] * fine[k+3];
      g += fine[k+1] * fine[k+3];
      b += fine[k+2] * fine[k+3];
      a += fine[k+3];
    }
    if (a) rgba.set([r/a, g/a, b/a, a/(factor*factor)], (y*size+x)*4);
  }
  return rgba;
}

const size = 336;
for (const key of Object.keys(companions)) {
  const pixels = portrait(key, size);
  writeFileSync(new URL(`../assets/buddy-${key}.png`, import.meta.url), png(size, size, pixels));
}

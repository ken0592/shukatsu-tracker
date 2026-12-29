"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const qr = require("../lab-invite-qr.js");

// Read the byte stream independently from the symbol layout.
function decode(grid) {
  const n = grid.length;
  const reserved = (x, y) =>
    (x <= 8 && y <= 8) || (x >= n - 8 && y <= 8) ||
    (x <= 8 && y >= n - 8) || x === 6 || y === 6 ||
    (x >= 32 && x <= 36 && y >= 32 && y <= 36);
  const bits = [];
  let up = true;
  for (let x = n - 1; x > 0; x -= 2) {
    if (x === 6) x--;
    for (let k = 0; k < n; k++) {
      const y = up ? n - 1 - k : k;
      for (const col of [x, x - 1]) if (!reserved(col, y))
        bits.push(Number(grid[y][col]) ^ Number((col + y) % 2 === 0));
    }
    up = !up;
  }
  const words = Array.from({ length: 172 }, (_, i) =>
    bits.slice(i * 8, i * 8 + 8).reduce((v, b) => v * 2 + b, 0));
  const data = [];
  for (let block = 0; block < 4; block++) {
    const row = Array.from({ length: 27 }, (_, i) => words[i * 4 + block]);
    const ecc = Array.from({ length: 16 }, (_, i) => words[108 + i * 4 + block]);
    // Evaluate each Reed–Solomon codeword at its 16 generator roots.
    const mul = (a, b) => {
      let p = 0;
      for (let i = 7; i >= 0; i--) {
        p <<= 1;
        if (p & 256) p ^= 0x11d;
        if ((b >>> i) & 1) p ^= a;
      }
      return p;
    };
    let root = 1;
    for (let i = 0; i < 16; i++, root = mul(root, 2))
      assert.equal([...row, ...ecc].reduce((v, b) => mul(v, root) ^ b, 0), 0);
    data.push(...row);
  }
  const raw = data.flatMap(v => Array.from({ length: 8 }, (_, i) => (v >>> (7 - i)) & 1));
  const read = (start, count) => raw.slice(start, start + count).reduce((v, b) => v * 2 + b, 0);
  assert.equal(read(0, 4), 4);
  return new TextDecoder().decode(Uint8Array.from({ length: read(4, 8) }, (_, i) => read(12 + i * 8, 8)));
}

test("架空の招待URLをMレベルの正方形QRとして復号できる", () => {
  const url = "https://example.invalid/#lab-invite=0123456789abcdef0123456789abcdef";
  const matrix = qr.matrix(url);
  assert.equal(matrix.length, 41);
  assert.ok(matrix.every(row => row.length === 41 && row.every(v => typeof v === "boolean")));
  assert.equal(decode(matrix), url);
});
test("容量を超える入力を拒否する", () => {
  assert.throws(() => qr.matrix(""), /招待URL/);
  assert.throws(() => qr.matrix("a".repeat(107)), /招待URL/);
});

(function (root) {
  "use strict";
  // QR Model 2, version 6, byte mode, error correction M, mask 0.
  // Four blocks of 27 data and 16 Reed–Solomon parity codewords.
  function multiply(x, y) {
    let z = 0;
    for (; y; y >>>= 1) {
      if (y & 1) z ^= x;
      x <<= 1;
      if (x & 256) x ^= 0x11d;
    }
    return z;
  }
  function parity(data) {
    let divisor = [1], power = 1;
    for (let i = 0; i < 16; i++) {
      const next = Array(divisor.length + 1).fill(0);
      divisor.forEach((v, j) => { next[j] ^= v; next[j + 1] ^= multiply(v, power); });
      divisor = next; power = multiply(power, 2);
    }
    const rem = [...data, ...Array(16).fill(0)];
    for (let i = 0; i < data.length; i++) {
      const factor = rem[i];
      divisor.forEach((v, j) => { rem[i + j] ^= multiply(v, factor); });
    }
    return rem.slice(-16);
  }
  function matrix(url) {
    const bytes = new TextEncoder().encode(String(url));
    if (!bytes.length || bytes.length > 106) throw Error("招待URLが長すぎるか空です。");
    const bits = [];
    const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
    put(4, 4); put(bytes.length, 8);
    for (const b of bytes) put(b, 8);
    put(0, Math.min(4, 864 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => a * 2 + b, 0));
    for (let pad = 0; data.length < 108; pad++) data.push(pad % 2 ? 0x11 : 0xec);
    const blocks = Array.from({ length: 4 }, (_, i) => data.slice(i * 27, (i + 1) * 27));
    const checks = blocks.map(parity), stream = [];
    for (let j = 0; j < 27; j++) for (const block of blocks) stream.push(block[j]);
    for (let j = 0; j < 16; j++) for (const block of checks) stream.push(block[j]);
    const size = 41;
    const grid = Array.from({ length: size }, () => Array(size).fill(null));
    const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < size && y < size) grid[y][x] = Boolean(v); };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, d !== 2 && d !== 4);
      }
    }
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
      set(34 + dx, 34 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    const format = 0x5412;
    const bit = i => (format >>> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
    let index = 0, upward = true;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let row = 0; row < size; row++) {
        const y = upward ? size - 1 - row : row;
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          if (grid[y][x] !== null) continue;
          const value = index < stream.length * 8 ? (stream[index >>> 3] >>> (7 - index % 8)) & 1 : 0;
          set(x, y, value ^ Number((x + y) % 2 === 0)); index++;
        }
      }
      upward = !upward;
    }
    return grid;
  }
  root.SHUKATSU_INVITE_QR = { matrix };
  if (typeof module !== "undefined" && module.exports) module.exports = root.SHUKATSU_INVITE_QR;
})(typeof window !== "undefined" ? window : globalThis);

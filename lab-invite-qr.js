(function (root) {
  "use strict";
  // QR Model 2, version 6, byte mode. Q fits 74 bytes, M fits 106.
  function multiply(x, y) {
    let z = 0;
    for (; y; y >>>= 1) {
      if (y & 1) z ^= x;
      x <<= 1;
      if (x & 256) x ^= 0x11d;
    }
    return z;
  }
  function parity(data, degree) {
    let divisor = [1], power = 1;
    for (let i = 0; i < degree; i++) {
      const next = Array(divisor.length + 1).fill(0);
      divisor.forEach((v, j) => { next[j] ^= v; next[j + 1] ^= multiply(v, power); });
      divisor = next; power = multiply(power, 2);
    }
    const rem = [...data, ...Array(degree).fill(0)];
    for (let i = 0; i < data.length; i++) {
      const factor = rem[i];
      divisor.forEach((v, j) => { rem[i + j] ^= multiply(v, factor); });
    }
    return rem.slice(-degree);
  }
  function maskAt(mask, x, y) {
    const product = x*y;
    switch (mask) {
      case 0: return (x+y)%2 === 0;
      case 1: return y%2 === 0;
      case 2: return x%3 === 0;
      case 3: return (x+y)%3 === 0;
      case 4: return (Math.floor(y/2)+Math.floor(x/3))%2 === 0;
      case 5: return product%2 + product%3 === 0;
      case 6: return (product%2 + product%3)%2 === 0;
      default: return ((x+y)%2 + product%3)%2 === 0;
    }
  }
  function formatBits(level, mask) {
    const data = (level << 3) | mask;
    let rem = data;
    for (let i=0; i<10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    return ((data << 10) | rem) ^ 0x5412;
  }
  // A mask can avoid exact 1011101 runs yet produce a false locator under
  // blur. Look for a 1:1:3:1:1 cross in both directions, allowing half a
  // module of width variation. The real three corners score equally on all masks.
  function finderCrosses(grid) {
    const n = grid.length, centers = new Uint8Array(n*n);
    let count = 0;
    function line(read, start, stride, vertical) {
      // Keep the last five run lengths, ending on a dark run.
      let a=0, b=0, c=0, d=0, e=1;
      for (let i=1; i<=n; i++) {
        if (i<n && read(i)===read(i-1)) { e++; continue; }
        if (a && read(i-1) && c>=2) {
          const step=(a+b+c+d+e)/7;
          if (Math.min(a,b,d,e,c/3) >= step*.5 && Math.max(a,b,d,e,c/3) <= step*1.5) {
            const center=i-e-d-(c+1)/2;
            for (let t=Math.floor(center); t<=Math.ceil(center); t++) {
              const at=start+stride*t;
              if (!vertical) centers[at]=1;
              else if (centers[at]) count+=3;
              // Perspective and sampling can shift a candidate by one tile.
              else if (centers[at-1] || centers[at+1] || centers[at-n] || centers[at+n]) count++;
            }
          }
        }
        a=b; b=c; c=d; d=e; e=1;
      }
    }
    for (let i=0; i<n; i++) line(j=>grid[i][j], i*n, 1, false);
    for (let i=0; i<n; i++) line(j=>grid[j][i], i, n, true);
    return count;
  }
  function penalty(grid) {
    const n = grid.length;
    let score = 0, dark = 0;
    function line(read) {
      let run = 0, last = null, pattern = 0;
      for (let i=0; i<n; i++) {
        const value = read(i);
        if (value === last) run++;
        else { if (run >= 5) score += run-2; last = value; run = 1; }
        pattern = ((pattern << 1) | Number(value)) & 0x7ff;
        if (i >= 10 && (pattern === 0x05d || pattern === 0x5d0)) score += 40;
      }
      if (run >= 5) score += run-2;
    }
    for (let y=0; y<n; y++) {
      line(x => grid[y][x]);
      line(x => grid[x][y]);
      for (let x=0; x<n; x++) {
        const v = grid[y][x];
        if (v) dark++;
        if (x && y && v === grid[y-1][x] && v === grid[y][x-1] && v === grid[y-1][x-1]) score += 3;
      }
    }
    score += Math.floor(Math.abs(dark*20 - n*n*10)/(n*n))*10;
    // A cross is more disruptive to camera detection than a single run.
    return score + 80*finderCrosses(grid);
  }
  function variants(url) {
    const bytes = new TextEncoder().encode(String(url));
    if (!bytes.length || bytes.length > 106) throw Error("招待URLが長すぎるか空です。");
    const quartile = bytes.length <= 74;
    const dataPerBlock = quartile ? 19 : 27, eccPerBlock = quartile ? 24 : 16;
    const dataCount = dataPerBlock*4;
    const bits = [];
    const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
    put(4, 4); put(bytes.length, 8);
    for (const b of bytes) put(b, 8);
    put(0, Math.min(4, dataCount*8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => a * 2 + b, 0));
    for (let pad = 0; data.length < dataCount; pad++) data.push(pad % 2 ? 0x11 : 0xec);
    const blocks = Array.from({ length: 4 }, (_, i) => data.slice(i*dataPerBlock, (i+1)*dataPerBlock));
    const checks = blocks.map(block => parity(block, eccPerBlock)), stream = [];
    for (let j = 0; j < dataPerBlock; j++) for (const block of blocks) stream.push(block[j]);
    for (let j = 0; j < eccPerBlock; j++) for (const block of checks) stream.push(block[j]);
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
    function writeFormat(target, mask) {
      const format = formatBits(quartile ? 3 : 0, mask);
      const put = (x,y,i) => { target[y][x] = Boolean((format >>> i) & 1); };
      for (let i = 0; i <= 5; i++) put(8,i,i);
      put(8,7,6); put(8,8,7); put(7,8,8);
      for (let i=9; i<15; i++) put(14-i,8,i);
      for (let i=0; i<8; i++) put(size-1-i,8,i);
      for (let i=8; i<15; i++) put(8,size-15+i,i);
      target[size-8][8] = true;
    }
    // Reserve both copies of the format information before placing data.
    writeFormat(grid, 0);
    const dataCells = [];
    let index = 0, upward = true;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let row = 0; row < size; row++) {
        const y = upward ? size - 1 - row : row;
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          if (grid[y][x] !== null) continue;
          const value = index < stream.length * 8 ? (stream[index >>> 3] >>> (7 - index % 8)) & 1 : 0;
          dataCells.push([x,y]);
          set(x,y,value); index++;
        }
      }
      upward = !upward;
    }
    let best, alternate, bestScore = Infinity, alternateScore = Infinity;
    for (let mask=0; mask<8; mask++) {
      const candidate = grid.map(row => row.slice());
      for (const [x,y] of dataCells) candidate[y][x] = candidate[y][x] !== maskAt(mask,x,y);
      writeFormat(candidate, mask);
      const score = penalty(candidate);
      if (score < bestScore) {
        alternate = best; alternateScore = bestScore;
        best = candidate; bestScore = score;
      } else if (score < alternateScore) {
        alternate = candidate; alternateScore = score;
      }
    }
    // A different mask gives a struggling reader a second chance without
    // changing the URL, issuing another invitation, or extending its lifetime.
    return {matrix:best, plain:alternate};
  }
  function matrix(url) { return variants(url).matrix; }
  root.SHUKATSU_INVITE_QR = { matrix, variants };
  if (typeof module !== "undefined" && module.exports) module.exports = root.SHUKATSU_INVITE_QR;
})(typeof window !== "undefined" ? window : globalThis);

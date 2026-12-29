"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const qr = require("../lab-invite-qr.js");

const n = 41;
const firstFormat = [
  ...Array.from({length: 6}, (_, i) => [8,i]), [8,7], [8,8], [7,8],
  ...Array.from({length: 6}, (_, i) => [5-i,8])
];
const secondFormat = [
  ...Array.from({length: 8}, (_, i) => [n-1-i,8]),
  ...Array.from({length: 7}, (_, i) => [8,n-7+i])
];
const readFormat = (grid, coords) => coords.reduce((v, [x,y], i) => v | (Number(grid[y][x]) << i), 0);
// Polynomial long division, independently of the encoder's format calculation.
function remainder(value) {
  for (let bit=14; bit>=10; bit--) if (value & (1<<bit)) value ^= 0x537 << (bit-10);
  return value;
}
function formatWord(level, mask) {
  const value = ((level<<3) | mask)<<10;
  return (value | remainder(value)) ^ 0x5412;
}
const masks = [
  (x,y) => (x+y)%2 === 0, (_x,y) => y%2 === 0, x => x%3 === 0,
  (x,y) => (x+y)%3 === 0, (x,y) => (Math.floor(y/2)+Math.floor(x/3))%2 === 0,
  (x,y) => x*y%2+x*y%3 === 0, (x,y) => (x*y%2+x*y%3)%2 === 0,
  (x,y) => ((x+y)%2+x*y%3)%2 === 0
];
function dataCoordinates() {
  const reserved = (x,y) =>
    (x<=8 && y<=8) || (x>=n-8 && y<=8) || (x<=8 && y>=n-8) ||
    x===6 || y===6 || (x>=32 && x<=36 && y>=32 && y<=36);
  const coords = [];
  let up = true;
  for (let x=n-1; x>0; x-=2) {
    if (x===6) x--;
    for (let row=0; row<n; row++) {
      const y = up ? n-1-row : row;
      for (const col of [x,x-1]) if (!reserved(col,y)) coords.push([col,y]);
    }
    up = !up;
  }
  return coords;
}
const cells = dataCoordinates();
function multiply(a,b) {
  let p=0;
  for (let i=7; i>=0; i--) {
    p <<= 1;
    if (p & 256) p ^= 0x11d;
    if ((b>>>i)&1) p ^= a;
  }
  return p;
}
function decode(grid) {
  const format = readFormat(grid, firstFormat);
  assert.equal(readFormat(grid, secondFormat), format, "format copies");
  const unmasked = format ^ 0x5412;
  assert.equal(remainder(unmasked), 0, "BCH remainder");
  const level = (unmasked>>>13)&3, mask = (unmasked>>>10)&7;
  assert.ok(level === 0 || level === 3, "M or Q");
  const dataLength = level === 3 ? 19 : 27, eccLength = level === 3 ? 24 : 16;
  const bits = cells.map(([x,y]) => Number(grid[y][x]) ^ Number(masks[mask](x,y)));
  const words = Array.from({length: 172}, (_, i) => bits.slice(i*8,i*8+8).reduce((v,b) => v*2+b,0));
  assert.ok(bits.slice(172*8).every(b => b===0), "remainder bits");
  const data = [];
  for (let block=0; block<4; block++) {
    const row = Array.from({length: dataLength}, (_,i) => words[i*4+block]);
    const ecc = Array.from({length: eccLength}, (_,i) => words[dataLength*4+i*4+block]);
    let root=1;
    for (let i=0; i<eccLength; i++, root=multiply(root,2)) {
      assert.equal([...row,...ecc].reduce((v,b) => multiply(v,root)^b,0), 0, "RS syndrome");
    }
    data.push(...row);
  }
  const raw = data.flatMap(v => Array.from({length: 8}, (_,i) => (v>>>(7-i))&1));
  const read = (start,count) => raw.slice(start,start+count).reduce((v,b) => v*2+b,0);
  assert.equal(read(0,4), 4);
  const length = read(4,8);
  const text = new TextDecoder("utf-8", {fatal:true}).decode(Uint8Array.from({length}, (_,i) => read(12+i*8,8)));
  return { text, level, mask };
}
// Independently score potential camera locators from strings of runs.
function nearCenters(line) {
  const runs = [...line.map(Number).join("").matchAll(/0+|1+/g)];
  const centers = new Set();
  for (let i=2; i<runs.length-2; i++) {
    const middle = runs[i];
    if (middle[0][0] !== "1" || middle[0].length < 2) continue;
    const lengths = runs.slice(i-2,i+3).map(r=>r[0].length);
    const scale = lengths.reduce((sum,k)=>sum+k,0) / 7;
    if (lengths.every((w,j) => Math.abs(w / (j===2 ? 3 : 1) - scale) <= scale/2)) {
      const center = middle.index + (middle[0].length-1)/2;
      centers.add(Math.floor(center));
      centers.add(Math.ceil(center));
    }
  }
  return centers;
}
function score(grid) {
  const lines = [...grid, ...Array.from({length:n}, (_,x) => grid.map(row => row[x]))];
  let points=0;
  const centers = lines.map(nearCenters);
  for (let x=0; x<n; x++) for (const y of centers[n+x]) {
    if (centers[y].has(x)) points += 240;
    else if (centers[y].has(x-1) || centers[y].has(x+1) ||
        centers[y-1].has(x) || centers[y+1].has(x)) points += 80;
  }
  for (const line of lines) {
    const s = line.map(Number).join("");
    for (const run of s.match(/0+|1+/g)) if (run.length>=5) points += run.length-2;
    points += 40 * [...s.matchAll(/(?=00001011101|10111010000)/g)].length;
  }
  let dark=0;
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    dark += Number(grid[y][x]);
    if (x && y && grid[y][x]===grid[y-1][x] && grid[y][x]===grid[y][x-1] &&
      grid[y][x]===grid[y-1][x-1]) points += 3;
  }
  return points + Math.floor(Math.abs(dark/(n*n)*100-50)/5)*10;
}
function remask(grid, level, oldMask, newMask) {
  const next = grid.map(row => row.slice());
  for (const [x,y] of cells) next[y][x] = Boolean(Number(next[y][x]) ^ Number(masks[oldMask](x,y)) ^ Number(masks[newMask](x,y)));
  const format = formatWord(level,newMask);
  for (const coords of [firstFormat,secondFormat]) coords.forEach(([x,y],i) => { next[y][x] = Boolean((format>>>i)&1); });
  return next;
}
test("Q/M の境界と UTF-8 バイト数を判定し、BCH と Reed–Solomon を独立検証", () => {
  for (const length of [1, 73, 74, 75, 105, 106]) {
    const text = "a".repeat(length), grid = qr.matrix(text);
    assert.equal(grid.length,n);
    assert.ok(grid.every(row => row.length===n && row.every(v => typeof v==="boolean")));
    const decoded = decode(grid);
    assert.equal(decoded.text,text);
    assert.equal(decoded.level,length<=74 ? 3 : 0);
  }
  for (const [text,level] of [["桜".repeat(24)+"ab",3], ["桜".repeat(25),0]]) {
    const decoded = decode(qr.matrix(text));
    assert.equal(decoded.text,text);
    assert.equal(decoded.level,level);
  }
  assert.throws(() => qr.matrix(""), /招待URL/);
  assert.throws(() => qr.matrix("a".repeat(107)), /招待URL/);
  assert.throws(() => qr.matrix("桜".repeat(36)), /招待URL/);
});
test("選択したマスクは8候補中の最小ペナルティで、入力に応じて変わる", () => {
  const seen = new Set();
  for (let i=0; i<40; i++) {
    const text = "https://example.invalid/#test=" + i.toString(36).padStart(4,"0").repeat(i%7+1);
    const {matrix:grid,plain} = qr.variants(text), {text:decoded,level,mask} = decode(grid);
    assert.equal(decoded,text);
    seen.add(mask);
    const scores = masks.map((_,m) => score(remask(grid,level,mask,m)));
    assert.equal(mask,scores.indexOf(Math.min(...scores)));
    const second = decode(plain);
    assert.equal(second.text, text);
    assert.equal(second.level, level);
    scores[mask] = Infinity;
    assert.equal(second.mask, scores.indexOf(Math.min(...scores)));
  }
  assert.ok(seen.size >= 4, "mask selection should vary");
});

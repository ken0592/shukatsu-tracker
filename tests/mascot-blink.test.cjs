const test = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

async function loadBlinkModule() {
  const file = path.resolve(__dirname, '..', 'mascot-blink.js');
  const source = await readFile(file, 'utf8');
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
}

const sequence = values => {
  let index = 0;
  const random = () => values[index++] ?? 0.5;
  random.calls = () => index;
  return random;
};

test('each theme-specific character has a valid PNG image', async () => {
  const assets = path.resolve(__dirname, '..', 'assets');
  const names = ['spring', 'summer', 'autumn', 'winter', 'skeleton', 'cyberpunk'].map(key => `buddy-${key}.png`);
  const images = await Promise.all(names
    .map(name => readFile(path.join(assets, name))));
  for (const [index, image] of images.entries()) {
    assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], names[index]);
    assert.ok(image.readUInt32BE(16) > 0 && image.readUInt32BE(20) > 0, `${names[index]} has valid dimensions`);
  }
});

test('blink shape eases closed, holds briefly, and returns open', async () => {
  const { blinkAmountAt } = await loadBlinkModule();
  assert.equal(blinkAmountAt(-1), 0);
  assert.equal(blinkAmountAt(0), 0);
  assert.ok(blinkAmountAt(0.0325) > 0.45 && blinkAmountAt(0.0325) < 0.55);
  assert.equal(blinkAmountAt(0.065), 1);
  assert.equal(blinkAmountAt(0.0775), 1);
  assert.ok(blinkAmountAt(0.1475) > 0.45 && blinkAmountAt(0.1475) < 0.55);
  assert.equal(blinkAmountAt(0.205), 0);
  assert.equal(blinkAmountAt(Infinity), 0);
});

test('primary blink starts 4–7 seconds after creation and stays within range', async () => {
  const { createBlinkTimeline } = await loadBlinkModule();
  const random = sequence([0, 0.5, 0]);
  const timeline = createBlinkTimeline(random); // first blink at 4s
  assert.equal(timeline.sample(3.999), 0);
  assert.equal(timeline.sample(4), 0);
  assert.ok(timeline.sample(4.0325) > 0.45);
  assert.equal(timeline.sample(4.065), 1);
  assert.equal(timeline.sample(4.205), 0);
  assert.equal(timeline.sample(10), 0);
});

test('occasional double blink begins 280–400ms after the first blink ends', async () => {
  const { createBlinkTimeline } = await loadBlinkModule();
  const random = sequence([0, 0, 0.5, 0.5]); // start=4, double, gap=340ms, next interval=5.5
  const timeline = createBlinkTimeline(random);
  timeline.sample(4.01);
  assert.equal(timeline.sample(4.544), 0);
  assert.ok(timeline.sample(4.546) > 0); // 4 + .205 + .34
  assert.equal(timeline.sample(4.611), 1);
  assert.equal(timeline.sample(4.751), 0);
});

test('long jumps skip missed blinks with bounded random consumption', async () => {
  const { createBlinkTimeline } = await loadBlinkModule();
  const random = sequence([0, 0.2]);
  const timeline = createBlinkTimeline(random);
  assert.equal(timeline.sample(1_000_000), 0);
  assert.equal(random.calls(), 2); // creation plus one future interval only
  assert.equal(timeline.sample(1_000_004.59), 0);
  assert.ok(timeline.sample(1_000_004.61) > 0); // a future blink still runs
  assert.equal(random.calls(), 4);
});

test('reset suppresses an immediate blink after visibility resumes', async () => {
  const { createBlinkTimeline } = await loadBlinkModule();
  const random = sequence([0, 0.5, 0]);
  const timeline = createBlinkTimeline(random);
  timeline.sample(4.02);
  timeline.reset(500);
  assert.equal(timeline.sample(500), 0);
  assert.equal(timeline.sample(505.49), 0);
  assert.ok(timeline.sample(505.51) > 0);
});

test('idle wake timing follows primary and double blinks', async () => {
  const { createBlinkTimeline } = await loadBlinkModule();
  const timeline = createBlinkTimeline(sequence([0, 0, 0.5, 0.5]));
  assert.equal(timeline.untilNextBlink(0), 4);
  timeline.sample(4.03);
  assert.equal(timeline.untilNextBlink(4.03), 0);
  timeline.sample(4.3);
  assert.ok(Math.abs(timeline.untilNextBlink(4.3) - .245) < 1e-8);
  timeline.sample(4.56);
  assert.equal(timeline.untilNextBlink(4.56), 0);
  timeline.sample(4.8);
  assert.ok(timeline.untilNextBlink(4.8) > 4);
});

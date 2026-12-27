import { actionDuration, companions } from './mascot-catalog.js';
import { createBlinkTimeline } from './mascot-blink.js';

const outfits = new Set(Object.keys(companions));
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;
const preview = document.querySelector('#themeDialog');
const tryGesture = document.querySelector('#tryGesture');
const costumeName = document.querySelector('#costumeName');
const players = new Map();
const blinkTimeline = createBlinkTimeline();
let worker;
let pending;
let timer = 0;
let timerDue = 0;
let frameId = 0;
let time = 0;
let lastTick = null;
let lookX = 0;
let lookY = 0;
let action = 'idle';
let actionStarted = 0;
let generation = 0;
let lastSent = -Infinity;
let modelTime = 0;
let lastModelTime = 0;
let workerFailed = false;
let needsFrame = true;
let lastBlink = 0;
let lastLookX = 0;
let lastLookY = 0;
let blinking = false;

const still = () => reduced.matches || document.hidden || root.dataset.motion === 'off';
const outfitKey = () => outfits.has(root.dataset.outfit) ? root.dataset.outfit : 'winter';
const companion = key => companions[key] || companions.winter;

function fallbackFor(player, key = outfitKey()) {
  const poster = `./assets/buddy-${key}.png`;
  if (player.image.getAttribute('src') !== poster) player.image.setAttribute('src', poster);
  player.canvas.hidden = true;
  player.host.classList.remove('has-mascot-motion');
  player.host.dataset.motionState = still() ? 'reduced' : 'fallback';
}

function makeCanvas(host) {
  const canvas = document.createElement('canvas');
  canvas.className = 'mascot-puppet';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  host.prepend(canvas);
  return { canvas, context: canvas.getContext('2d', { alpha: true, desynchronized: true }) };
}

function makePlayer(host) {
  const image = host.querySelector('img');
  if (!image) return null;
  const { canvas, context } = makeCanvas(host);
  const player = { host, image, canvas, context, key: '', visible: false, running: false };
  players.set(host, player);
  fallbackFor(player);
  host.addEventListener('mascot:motion', event => play(event.detail?.action));
  if (host.id === 'mascot') {
    host.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse' && action === 'idle') play('greet');
    });
  }
  return player;
}

function updateCompanion(key) {
  const details = companion(key);
  if (costumeName) costumeName.textContent = details.name;
  if (tryGesture) tryGesture.textContent = details.verb;
}

function refreshOutfit() {
  const key = outfitKey();
  const changed = [...players.values()].some(player => player.key !== key);
  for (const player of players.values()) {
    if (player.key !== key) {
      player.key = key;
      fallbackFor(player, key);
      player.host.dataset.costume = key;
    }
  }
  updateCompanion(key);
  if (changed) {
    generation++;
    needsFrame = true;
    lastSent = -Infinity;
    if (preview?.open) play('signature');
    else if (!still()) play('dress');
  }
  sync();
}

function play(name) {
  if (!Object.hasOwn(actionDuration, name) || still()) return;
  // A gesture can start between idle wake-ups. Anchor it to the event time.
  const now = performance.now();
  if (lastTick !== null) time += Math.min(2, Math.max(0, (now - lastTick) / 1000));
  lastTick = now;
  action = name;
  actionStarted = time;
  generation++;
  needsFrame = true;
  for (const player of players.values()) player.host.dataset.motionGesture = action;
  sync();
}

function makeWorker() {
  if (worker || workerFailed) return worker;
  try {
    worker = new Worker(new URL('./mascot-worker.js', import.meta.url), { type: 'module', name: 'mascot-studio' });
    worker.addEventListener('message', receiveFrame);
    worker.addEventListener('error', failWorker);
    worker.addEventListener('messageerror', failWorker);
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

function failWorker() {
  workerFailed = true;
  worker?.terminate();
  worker = null;
  pending = null;
  for (const player of players.values()) fallbackFor(player);
  sync();
}

function frameSize(player) {
  if (player.host.closest('#themeDialog')) return 360;
  if (player.host.closest('.celebration-overlay')) return 420;
  return window.matchMedia('(max-width: 860px)').matches ? 176 : 196;
}

function pickPlayer() {
  const available = [...players.values()].filter(player =>
    player.visible && (!preview?.open || preview.contains(player.host))
  );
  if (!available.length) return null;
  const priority = player => player.host.closest('#themeDialog') ? 0
    : player.host.closest('.celebration-overlay') ? 1
      : player.host.id === 'mascot' ? 2 : 3;
  available.sort((a, b) => priority(a) - priority(b));
  return available[0];
}

function queueFrame(now, blink) {
  if (pending || workerFailed || still() || now - lastSent < 40) return;
  const player = pickPlayer();
  if (!player) return;
  const activeWorker = makeWorker();
  if (!activeWorker) {
    for (const item of players.values()) fallbackFor(item);
    sync();
    return;
  }
  const id = ++frameId;
  const age = Math.max(0, time - actionStarted);
  const nextModelTime = modelTime + Math.min(.08, Math.max(0, time - lastModelTime));
  pending = { id, key: player.key, generation, size: frameSize(player) };
  lastSent = now;
  try {
    activeWorker.postMessage({
      type: 'render',
      id,
      key: pending.key,
      size: pending.size,
      time: nextModelTime,
      action,
      age,
      blink,
      lookX,
      lookY,
      still: false
    });
    needsFrame = false;
    modelTime = nextModelTime;
    lastModelTime = time;
    lastBlink = blink;
    lastLookX = lookX;
    lastLookY = lookY;
  } catch {
    failWorker();
  }
}

function receiveFrame(event) {
  const message = event.data;
  const job = pending;
  if (!job || message?.id !== job.id) return;
  pending = null;
  if (message.type !== 'frame' || message.key !== job.key || message.size !== job.size
      || !(message.pixels instanceof Uint8ClampedArray)
      || message.pixels.length !== job.size * job.size * 4) {
    failWorker();
    return;
  }
  if (job.generation === generation && job.key === outfitKey() && !still()) {
    for (const player of players.values()) {
      if (!player.running || player.key !== job.key || !player.context) continue;
      try {
        if (player.canvas.width !== job.size) {
          player.canvas.width = job.size;
          player.canvas.height = job.size;
        }
        player.context.putImageData(new ImageData(message.pixels, job.size, job.size), 0, 0);
        player.canvas.hidden = false;
        player.host.classList.add('has-mascot-motion');
        player.host.dataset.motionState = 'ready';
        player.host.dataset.costume = job.key;
      } catch {
        failWorker();
        return;
      }
    }
  }
  if (!still() && pickPlayer()) schedule();
}

function gazeMoving() {
  return Math.abs(lookX - (pointer?.x || 0)) > .008
    || Math.abs(lookY - (pointer?.y || 0)) > .008;
}

function schedule() {
  if (workerFailed || still() || !pickPlayer()) return;
  const now = performance.now();
  const dragging = document.body?.classList.contains('arrange-dragging');
  const moving = needsFrame || action !== 'idle' || blinking || lastBlink > 0 || pointerDirty || gazeMoving();
  // Wake for the next blink while idle. The worker stays completely idle
  // between visual changes, even when a mascot remains on screen.
  const delay = dragging ? 100 : moving
    ? Math.max(12, 42 - (now - lastSent))
    : Math.max(12, Math.min(1000, blinkTimeline.untilNextBlink(time) * 1000));
  const due = now + delay;
  if (timer && timerDue <= due) return;
  if (timer) window.clearTimeout(timer);
  timerDue = due;
  timer = window.setTimeout(tick, delay);
}

function tick() {
  timer = 0;
  if (still()) {
    sync();
    return;
  }
  // Keep the last canvas frame while dragging instead of competing with the
  // cards for rendering time. No restart or new worker is needed on release.
  if (document.body?.classList.contains('arrange-dragging')) {
    lastTick = null;
    timer = window.setTimeout(tick, 80);
    return;
  }
  const now = performance.now();
  const delta = lastTick === null ? 0 : Math.min(2, Math.max(0, (now - lastTick) / 1000));
  lastTick = now;
  time += delta;
  if (action !== 'idle' && time - actionStarted >= (actionDuration[action] || 0)) {
    action = 'idle';
    generation++;
    needsFrame = true;
    for (const player of players.values()) player.host.dataset.motionGesture = action;
  }
  const smoothing = 1 - Math.exp(-Math.min(delta, .08) * 7);
  if (pointerDirty) {
    pointerDirty = false;
    if (pointerPosition && players.get(pointerPosition.host)?.running
        && !pointerPosition.host.classList.contains('is-dragging')) {
      const { host, x, y } = pointerPosition;
      const rect = host.getBoundingClientRect();
      const clamp = value => Math.max(-1, Math.min(1, value));
      pointer = {
        x: clamp((x - rect.x - rect.width / 2) / Math.max(1, rect.width / 2)),
        y: clamp((y - rect.y - rect.height / 2) / Math.max(1, rect.height / 2))
      };
    }
  }
  const desiredX = pointer?.x || 0;
  const desiredY = pointer?.y || 0;
  lookX += (desiredX - lookX) * smoothing;
  lookY += (desiredY - lookY) * smoothing;
  if (!gazeMoving()) {
    lookX = desiredX;
    lookY = desiredY;
  }
  const blink = blinkTimeline.sample(time);
  blinking = blinkTimeline.untilNextBlink(time) === 0;
  const gazeChanged = Math.abs(lookX - lastLookX) > .008 || Math.abs(lookY - lastLookY) > .008;
  if (needsFrame || action !== 'idle' || blinking || lastBlink > 0 || gazeChanged) {
    queueFrame(now, blink);
  }
  schedule();
}

function sync() {
  const paused = still();
  if (tryGesture) tryGesture.hidden = paused || workerFailed;
  let active = false;
  for (const player of players.values()) {
    const visible = player.visible && (!preview?.open || preview.contains(player.host));
    const wasRunning = player.running;
    player.running = !paused && visible && !workerFailed;
    if (player.running && !wasRunning) needsFrame = true;
    player.host.dataset.motionPlayback = player.running ? 'running' : 'paused';
    if (paused) fallbackFor(player);
    if (player.running) active = true;
  }
  if (paused) {
    if (timer) window.clearTimeout(timer);
    timer = 0;
    lastTick = null;
    needsFrame = true;
    generation++;
  } else if (active) {
    schedule();
  }
}

let pointer = null;
let pointerPosition = null;
let pointerDirty = false;
for (const host of document.querySelectorAll('[data-mascot-motion]')) {
  makePlayer(host);
}
if ([...players.values()].some(player => !player.context)) workerFailed = true;

const intersectionObserver = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    const player = players.get(target);
    if (player) player.visible = isIntersecting;
  }
  sync();
});
for (const player of players.values()) intersectionObserver.observe(player.host);

new MutationObserver(refreshOutfit).observe(root, { attributes: true, attributeFilter: ['data-outfit', 'data-motion'] });
if (preview) new MutationObserver(sync).observe(preview, { attributes: true, attributeFilter: ['open'] });
tryGesture?.addEventListener('click', () => play('signature'));
document.addEventListener('visibilitychange', sync);
reduced.addEventListener('change', sync);
window.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || still() || document.body.classList.contains('arrange-dragging')) return;
  const host = preview?.open ? preview.querySelector('[data-mascot-motion]') : document.getElementById('mascot');
  const player = players.get(host);
  if (!player?.running || host.classList.contains('is-dragging')) return;
  pointerPosition = { host, x: event.clientX, y: event.clientY };
  pointerDirty = true;
  schedule();
}, { passive: true });
window.addEventListener('blur', () => {
  pointer = null;
  pointerPosition = null;
  pointerDirty = false;
  schedule();
});
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  if (timer) window.clearTimeout(timer);
  intersectionObserver.disconnect();
  worker?.terminate();
});

refreshOutfit();

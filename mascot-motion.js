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
let frameId = 0;
let time = 0;
let lastTick = null;
let lookX = 0;
let lookY = 0;
let action = 'idle';
let actionStarted = 0;
let generation = 0;
let lastSent = -Infinity;
let workerFailed = false;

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
    lastSent = -Infinity;
    if (preview?.open) play('signature');
    else if (!still()) play('dress');
  }
  sync();
}

function play(name) {
  if (!Object.hasOwn(actionDuration, name) || still()) return;
  action = name;
  actionStarted = time;
  generation++;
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

function queueFrame(now) {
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
  pending = { id, key: player.key, generation, size: frameSize(player) };
  lastSent = now;
  try {
    activeWorker.postMessage({
      type: 'render',
      id,
      key: pending.key,
      size: pending.size,
      time,
      action,
      age,
      blink: blinkTimeline.sample(time),
      lookX,
      lookY,
      still: false
    });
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

function schedule() {
  if (timer || workerFailed || still() || !pickPlayer()) return;
  const delay = Math.max(12, 42 - (performance.now() - lastSent));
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
  const delta = lastTick === null ? 0 : Math.min(.08, Math.max(0, (now - lastTick) / 1000));
  lastTick = now;
  time += delta;
  if (action !== 'idle' && time - actionStarted >= (actionDuration[action] || 0)) {
    action = 'idle';
    generation++;
    for (const player of players.values()) player.host.dataset.motionGesture = action;
  }
  const smoothing = 1 - Math.exp(-delta * 7);
  const desiredX = pointer?.x || 0;
  const desiredY = pointer?.y || 0;
  lookX += (desiredX - lookX) * smoothing;
  lookY += (desiredY - lookY) * smoothing;
  queueFrame(now);
  schedule();
}

function sync() {
  const paused = still();
  if (tryGesture) tryGesture.hidden = paused || workerFailed;
  let active = false;
  for (const player of players.values()) {
    const visible = player.visible && (!preview?.open || preview.contains(player.host));
    player.running = !paused && visible && !workerFailed;
    player.host.dataset.motionPlayback = player.running ? 'running' : 'paused';
    if (paused) fallbackFor(player);
    if (player.running) active = true;
  }
  if (paused) {
    if (timer) window.clearTimeout(timer);
    timer = 0;
    lastTick = null;
    generation++;
  } else if (active) {
    schedule();
  }
}

let pointer = null;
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
  const rect = host.getBoundingClientRect();
  const clamp = value => Math.max(-1, Math.min(1, value));
  pointer = {
    x: clamp((event.clientX - rect.x - rect.width / 2) / Math.max(1, rect.width / 2)),
    y: clamp((event.clientY - rect.y - rect.height / 2) / Math.max(1, rect.height / 2))
  };
}, { passive: true });
window.addEventListener('blur', () => { pointer = null; });
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  if (timer) window.clearTimeout(timer);
  intersectionObserver.disconnect();
  worker?.terminate();
});

refreshOutfit();

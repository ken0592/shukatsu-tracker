import { buildPortrait, gestureAt, bindJoints } from './mascot-rig.js';
import { createBlinkTimeline } from './mascot-blink.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;
const still = () => reduced.matches || root.dataset.motion === 'off';
const players = new Map();
const preview = document.querySelector('#themeDialog');
const tryGesture = document.querySelector('#tryGesture');
let frame = 0;
let lastFrame = null;
let pointer = null;
let lookX = 0, lookY = 0;

function mount(host,id) {
  let svg, pose, outfit, action='idle', time=0, started=0;
  const timeline = createBlinkTimeline();

  function play(name) {
    if (still() || !['greet','celebrate','encourage','idle','dress'].includes(name)) return;
    action=name;
    started=time;
    host.dataset.motionGesture=action;
  }

  function draw(dt) {
    time+=dt;
    const gesture=gestureAt(action,time-started);
    if (gesture.finished && action!=='idle') play('idle');
    const fixed=still();
    pose(fixed ? 0 : time, fixed ? gestureAt('idle',0) : gesture,
      fixed ? 0 : timeline.sample(time), fixed ? 0 : lookX, fixed ? 0 : lookY, fixed);
  }

  function refresh() {
    const next = root.dataset.outfit;
    if (outfit!==next) {
      const art=buildPortrait(next, 'paper'+id);
      // This is a fixed SVG template, never populated with user content.
      const template=document.createElement('template');
      template.innerHTML=art.svg;
      const nextSvg=template.content.firstElementChild;
      if (svg) svg.replaceWith(nextSvg);
      else host.prepend(nextSvg);
      svg=nextSvg;
      pose=bindJoints(svg);
      outfit=next;
      host.dataset.costume=outfit;
      host.classList.add('has-mascot-motion');
      if (host.closest('#themeDialog')) document.getElementById('costumeName').textContent=art.name;
      play('dress');
    }
    if (still()) {
      action='idle';
      host.dataset.motionGesture=action;
    }
    host.dataset.motionState=still()?'reduced':'ready';
    draw(0);
  }

  host.addEventListener('mascot:motion',e=>play(e.detail?.action));
  if (host.id==='mascot') {
    host.addEventListener('pointerenter',e=>{
      if (e.pointerType==='mouse' && action==='idle') play('greet');
    });
  }
  refresh();
  return {draw,play,refresh,visible:false};
}

function animate(now) {
  frame=0;
  // Throttle SVG repaints on high refresh-rate monitors.
  if (lastFrame===null || now-lastFrame>=31) {
    const dt=lastFrame===null ? 0 : Math.min((now-lastFrame)/1000,.08);
    lastFrame=now;
    const follow=1-Math.exp(-dt*7);
    lookX+=((pointer?.x || 0)-lookX)*follow;
    lookY+=((pointer?.y || 0)-lookY)*follow;
    for (const player of players.values()) if (player.running) player.draw(dt);
  }
  frame=requestAnimationFrame(animate);
}

function sync() {
  const paused=still() || document.hidden;
  if (tryGesture) tryGesture.hidden=still();
  let active=false;
  for (const [host,player] of players) {
    player.running=!paused && player.visible && (!preview?.open || preview.contains(host));
    host.dataset.motionPlayback=player.running?'running':'paused';
    if (player.running) active=true;
  }
  if (active && !frame) frame=requestAnimationFrame(animate);
  if (!active && frame) {
    cancelAnimationFrame(frame);
    frame=0;
    lastFrame=null;
  }
}

function refresh() {
  for (const player of players.values()) player.refresh();
  sync();
}

const observer=new IntersectionObserver(entries=>{
  for (const {target,isIntersecting} of entries) players.get(target).visible=isIntersecting;
  sync();
});
for (const host of document.querySelectorAll('[data-mascot-motion]')) {
  players.set(host,mount(host,players.size));
  observer.observe(host);
}
new MutationObserver(refresh).observe(root,{attributes:true,attributeFilter:['data-outfit','data-motion']});
if (preview) new MutationObserver(sync).observe(preview,{attributes:true,attributeFilter:['open']});
tryGesture?.addEventListener('click',()=>players.get(preview.querySelector('[data-mascot-motion]'))?.play('greet'));
document.addEventListener('visibilitychange',sync);
reduced.addEventListener('change',refresh);
window.addEventListener('pointermove',event=>{
  if (!frame || event.pointerType!=='mouse') return;
  const host=preview?.open ? preview.querySelector('[data-mascot-motion]') : document.getElementById('mascot');
  if (!players.get(host)?.running || host.classList.contains('is-dragging')) return;
  const rect=host.getBoundingClientRect();
  const limit=n=>Math.max(-1,Math.min(1,n));
  pointer={x:limit((event.clientX-rect.x-rect.width/2)/260), y:limit((event.clientY-rect.y-rect.height/2)/200)};
},{passive:true});
window.addEventListener('blur',()=>{pointer=null;});
sync();

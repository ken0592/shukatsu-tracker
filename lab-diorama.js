import { drawLaunch } from "./lab-launch.js";
import { drawSky } from "./lab-sky.js";

const clamp = v=>Math.max(0,Math.min(1,v));
const smooth = t=>t*t*(3-2*t);
const mix = (a,b,t)=>a+(b-a)*t;
// Release, two counter-rotating flights and a staggered docking, then
// hold the closed machine in profile before aligning the QR.
const flightMs=2600, lockMs=400, alignMs=1300;
const assemblyMs=flightMs+lockMs+alignMs;
// A Hermite curve starts at the current velocity and parks at zero velocity.
// A short braking distance lets a second tap reverse even in mid-flight.
function travel(from,goal,speed,start,dragged,folding) {
  const distance=Math.abs(goal-from);
  const sequence=folding && !dragged && distance===1;
  const duration=sequence ? assemblyMs : !distance ? 0 : folding ?
    140+(dragged ? 2250 : 3450)*distance : dragged ? 100+590*distance : 220+1380*distance;
  const room=speed<0 ? from : 1-from;
  const tangent=Math.sign(speed)*Math.min(Math.abs(speed)*duration,room*2.6,
    speed*(goal-from)<0 ? .22 : distance*2.6);
  return {from,goal,start,duration,tangent,sequence};
}

// Slow down through the three-quarter view of the locked cube. The
// slopes match the middle interval so the camera never halts or jerks.
function assembly(t) {
  const ms=t*assemblyMs, rate=.07/lockMs;
  if(ms<flightMs) {
    // Ramp to cruising speed over the first 12% so the fast orbit
    // occupies enough frames to distinguish individual components.
    const u=ms/flightMs, ramp=.12, brake=.24;
    const speed=(.64-rate*flightMs*brake/2)/(1-(ramp+brake)/2);
    if(u<ramp) return speed*u*u/(2*ramp);
    const slowdown=Math.max(0,u-1+brake);
    return speed*(u-ramp/2)+(rate*flightMs-speed)*slowdown*slowdown/(2*brake);
  }
  if(ms<flightMs+lockMs) return .64+rate*(ms-flightMs);
  const u=(ms-flightMs-lockMs)/alignMs;
  return .71+.29*smooth(u)+rate*alignMs*u*(1-u)**2;
}

export function createRoom(canvas, onFace = () => {}, onTilt = () => {}, site = "harbor") {
  const ctx=canvas.getContext("2d");
  const background=document.createElement("canvas"), cache={request};
  const preview=window.SHUKATSU_INVITE_QR.matrix("PREVIEW ONLY / NO INVITATION");
  let matrix=preview, welcome=false, welcomeStart=0;
  const quarter=Math.PI/2;
  let progress=0, angle=0, face=0, spin=null, transition=null, dead=false;
  let inputTilt=null, inputYaw=null, lastDraw=-Infinity, tiltSpeed=0, lastInput=-Infinity;
  const motion=window.matchMedia("(prefers-reduced-motion: reduce)");
  function report() {
    const index=(Math.round(angle)%4+4)%4;
    if (index!==face) { face=index; onFace(index); }
  }
  function rotateTo(goal) {
    if (dead || progress===1 || transition) return;
    inputYaw=null;
    spin={start:performance.now(),from:angle,goal,duration:Math.min(520,270+250*Math.abs(goal-angle))};
    request();
  }
  function align() {
    if(!spin) return;
    angle=spin.goal;
    spin=null;
    report();
  }
  let frame=0, timer=0, lastTilt=-1;
  const reduced=()=>document.documentElement.dataset.motion==="off" || motion.matches;

  function measure() {
    const {clientWidth:w,clientHeight:h}=canvas.parentElement;
    if (!w || !h) return;
    const scale=Math.min(2,Math.max(1.5,window.devicePixelRatio||1),1120/Math.max(w,h));
    const width=Math.round(w*scale),height=Math.round(h*scale);
    if(canvas.width!==width) canvas.width=width;
    if(canvas.height!==height) canvas.height=height;
  }
  function stop() {
    cancelAnimationFrame(frame); clearTimeout(timer); frame=timer=0;
  }
  function request() {
    if(dead || document.hidden || frame) return;
    clearTimeout(timer);timer=0;
    frame=requestAnimationFrame(draw);
  }
  function draw(now) {
    frame=0;
    const {width:w,height:h}=canvas;
    if(!w || !h || dead || document.hidden) return;
    const still=reduced();
    const dt=now-lastDraw, before=progress;
    lastDraw=now;
    // Ease the gaps between touch samples equally on 60 and 120 Hz displays.
    const follow=still ? 1 : 1-Math.exp(-Math.min(32,Math.max(0,dt))/31);
    let done;
    if(inputYaw!==null) {
      angle=mix(angle,inputYaw,follow);
      if(Math.abs(inputYaw-angle)<.0005) { angle=inputYaw; inputYaw=null; }
      report();
    }
    if(inputTilt!==null) {
      progress=mix(progress,inputTilt,follow);
      if(Math.abs(inputTilt-progress)<.0004) { progress=inputTilt; inputTilt=null; }
    }
    if(spin) {
      const k=still ? 1 : clamp((now-spin.start)/spin.duration);
      angle=mix(spin.from,spin.goal,smooth(k));
      report();
      if(k===1) align();
    }
    if(transition) {
      const {start,duration,from,goal,tangent}=transition;
      const t=still || !duration ? 1 : clamp((now-start)/duration);
      progress=transition.sequence ? assembly(goal ? t : 1-t) :
        clamp(mix(from,goal,smooth(t))+t*(1-t)**2*tangent);
      if(t===1) {
        progress=transition.goal;
        if(transition.clearOnReturn) matrix=preview;
        done=transition.finish;
        transition=null;
      }
    }
    tiltSpeed=dt>0 && dt<90 ? (progress-before)/dt : 0;
    const t=progress;
    const time=still ? 1.5 : now/1000;
    const arrival=welcome ? smooth(still ? 1 : clamp((now-welcomeStart)/2100)) : 0;
    const moving=Boolean(spin || inputYaw!==null);
    const animating=Boolean(moving || transition || inputTilt!==null || (welcome && arrival<1));
    const settling=!still && now-lastInput<70 && t!==1;
    drawLaunch(ctx,{w,h,time,progress:t,yaw:angle*quarter,arrival,animating:animating||settling,moving,grid:matrix,coast,site},cache);
    if(t!==lastTilt) { lastTilt=t; onTilt(t); }
    done?.();
    if(dead || document.hidden) return;
    if(animating) request();
    else if(settling && !frame) timer=setTimeout(request,80);
    else if(!t && !still && !frame) timer=setTimeout(request,72);
  }

  function view(showQr, code, welcomeLight, finish, clearOnReturn=false) {
    if(dead) return;
    const now=performance.now(), goal=Number(showQr);
    const dragged=inputTilt!==null || now-lastInput<100;
    inputTilt=null;
    lastTilt=-1;
    if(showQr && !spin && angle!==Math.round(angle)) rotateTo(Math.round(inputYaw ?? angle));
    inputYaw=null;
    matrix=code || preview;
    if(transition?.goal===goal) transition.finish=finish;
    else transition={...travel(progress,goal,now-lastDraw<90 ? tiltSpeed : 0,now,dragged,site==="mecha"),finish};
    transition.clearOnReturn=!showQr && clearOnReturn;
    if(welcomeLight && !welcome) welcomeStart=now+Math.max(0,transition.duration-120);
    welcome=Boolean(welcomeLight);
    request();
  }
  function visibility() {
    if(document.hidden) stop();
    else request();
  }
  const {clientWidth,clientHeight}=canvas.parentElement;
  const coast=drawSky(background.getContext("2d"),clientWidth,clientHeight,request,site);
  const resize=new ResizeObserver(()=>{ if(!dead) { measure(); request(); } });
  resize.observe(canvas.parentElement);
  document.addEventListener("visibilitychange",visibility);
  measure(); request();
  return {view,
    tilt(value,follow=false) {
      if (dead || !Number.isFinite(value)) return;
      transition=null;
      if(value===1 && !spin && angle!==Math.round(angle)) rotateTo(Math.round(angle));
      lastInput=performance.now();
      inputTilt=follow ? clamp(value) : null;
      if(!follow) progress=clamp(value);
      request();
    },
    turn(delta,follow=false) {
      if(dead || transition || progress===1) return;
      spin=null;
      lastInput=performance.now();
      if(follow) inputYaw=(inputYaw ?? angle)-delta*2.6;
      else { inputYaw=null; angle-=delta*2.6; report(); }
      request();
    },
    step(direction) { rotateTo((spin?.goal ?? Math.round(angle))+direction); },
    settle() { rotateTo(Math.round(inputYaw ?? angle)); },
    destroy() {
      dead=true;stop();resize.disconnect();
      document.removeEventListener("visibilitychange",visibility);
      cache.gpu?.destroy();
      if(cache.canvas) cache.canvas.width=cache.canvas.height=1;
      for (const key of Object.keys(cache)) delete cache[key];
      coast?.destroy();
      matrix=transition=spin=null; background.width=background.height=1;
    }
  };
}

import { drawLaunch } from "./lab-launch.js";
import { drawSky } from "./lab-sky.js";

const clamp = v=>Math.max(0,Math.min(1,v));
const smooth = t=>t*t*(3-2*t);
const mix = (a,b,t)=>a+(b-a)*t;

export function createRoom(canvas, onFace = () => {}, onTilt = () => {}, initialSite = "harbor") {
  const ctx=canvas.getContext("2d");
  const background=document.createElement("canvas"), cache={};
  const preview=window.SHUKATSU_INVITE_QR.matrix("PREVIEW ONLY / NO INVITATION");
  let matrix=preview, welcome=false, welcomeStart=0;
  const quarter=Math.PI/2;
  let progress=0, angle=0, face=0, spin=null, transition=null, dead=false;
  function report() {
    const index=(Math.round(angle)%4+4)%4;
    if (index!==face) { face=index; onFace(index); }
  }
  function rotateTo(goal) {
    if (dead || progress===1 || transition) return;
    spin={start:performance.now(), from:angle, goal};
    request();
  }
  function align() {
    if(!spin) return;
    angle=spin.goal;
    spin=null;
    report();
  }
  let frame=0, timer=0, lastTilt=-1;
  const reduced=()=>document.documentElement.dataset.motion==="off" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function measure() {
    const {clientWidth:w,clientHeight:h}=canvas.parentElement;
    if (!w || !h) return;
    const scale=Math.min(2,Math.max(1.5,window.devicePixelRatio||1),1120/Math.max(w,h));
    canvas.width=Math.round(w*scale);
    canvas.height=Math.round(h*scale);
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
    let done;
    if(spin) {
      const k=still ? 1 : clamp((now-spin.start)/520);
      angle=mix(spin.from,spin.goal,smooth(k));
      report();
      if(k===1) align();
    }
    if(transition) {
      const t=still ? 1 : clamp((now-transition.start)/transition.duration);
      // Ease into and out of the camera move.
      const ramp=.14;
      const edge=Math.min(t,1-t);
      const f=(edge<ramp ? edge*edge/(2*ramp) : edge-ramp/2)/(1-ramp);
      progress=mix(transition.from,transition.goal,t<.5 ? f : 1-f);
      if(t===1) {
        progress=transition.goal;
        done=transition.finish;
        transition=null;
      }
    }
    const t=progress;
    const time=still ? 1.5 : now/1000;
    const arrival=welcome ? smooth(still ? 1 : clamp((now-welcomeStart)/2100)) : 0;
    const animating=Boolean(spin || transition || (arrival>0 && arrival<1));
    drawLaunch(ctx,{w,h,time,progress:t,yaw:angle*quarter,arrival,animating,moving:Boolean(spin),grid:matrix,coast,site},cache);
    if(t!==lastTilt) { lastTilt=t; onTilt(t); }
    done?.();
    if(dead || document.hidden) return;
    if(animating) request();
    else if(!t && !still && !frame) timer=setTimeout(request,72);
  }

  function view(showQr, code, welcomeLight, finish) {
    if(dead) return;
    if(showQr && !spin && angle!==Math.round(angle)) rotateTo(Math.round(angle));
    matrix=code || preview;
    if(welcomeLight && !welcome) welcomeStart=performance.now()+progress*1770;
    welcome=Boolean(welcomeLight);
    const goal=Number(showQr);
    transition={goal,from:progress,start:performance.now(),duration:Math.max(1,Math.abs(goal-progress)*1900),finish};
    request();
  }
  function visibility() {
    if(document.hidden) stop();
    else request();
  }
  let site=initialSite;
  function scenery() {
    const {clientWidth,clientHeight}=canvas.parentElement;
    return drawSky(background.getContext("2d"),clientWidth,clientHeight,request,site);
  }
  let coast=scenery();
  const resize=new ResizeObserver(()=>{ if(!dead) { measure(); request(); } });
  resize.observe(canvas.parentElement);
  document.addEventListener("visibilitychange",visibility);
  measure(); request();
  return {view,
    setSite(next) {
      if(dead || next===site || !["harbor","polar","mesa","lunar"].includes(next)) return;
      coast?.destroy();
      site=next;
      coast=scenery();
      request();
    },
    tilt(value) {
      if (dead || !Number.isFinite(value)) return;
      transition=null;
      if(value===1 && !spin && angle!==Math.round(angle)) rotateTo(Math.round(angle));
      progress=clamp(value);
      request();
    },
    turn(delta) {
      if(dead || transition || progress===1) return;
      spin=null;
      angle-=delta*2.6;
      report();
      request();
    },
    step(direction) { rotateTo((spin?.goal ?? Math.round(angle))+direction); },
    settle() { rotateTo(Math.round(angle)); },
    destroy() {
      dead=true;stop();resize.disconnect();
      document.removeEventListener("visibilitychange",visibility);
      if(cache.canvas) cache.canvas.width=cache.canvas.height=1;
      for (const key of Object.keys(cache)) delete cache[key];
      coast?.destroy();
      matrix=transition=spin=null; background.width=background.height=1;
    }
  };
}

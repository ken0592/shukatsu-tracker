import { buildTown, townFocalLength } from "./lab-town.js";
import { createRenderer } from "./lab-town-renderer.js";

const TAU = Math.PI * 2;
const clamp = n => Math.min(1, Math.max(0, n));
const night = {
  winter: ["#5386d5","#fffbe3","#ccefff"],
  summer: ["#0c9a9d","#ffecaa","#fff88d"],
  autumn: ["#ac5662","#ffdc91","#ff9145"],
  spring: ["#bd72ae","#fff0bc","#ffd0e1"]
};

// The camera travels from street level to directly over the clock.
// Leave room for the closest edge and for the tip of the spire.
function camera(w,h,angle,t) {
  const yaw = angle * (1-t), pitch = .365 + (Math.PI/2-.365)*t;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const up = Math.sin(pitch), forward = t === 1 ? 0 : Math.cos(pitch);
  const span = 25 * (Math.SQRT2*(1-t) + (Math.abs(c)+Math.abs(s))*t);
  const above = Math.max(32*forward/(1-32*up/townFocalLength),span*up+7*forward);
  const below = (span*up+4*forward)/(1-span*forward/townFocalLength);
  const unit = Math.min(w/(2*span+3),h/(above+below+3.2));
  return [unit*c, 0, -unit*s, w/2,
    unit*s*up, -unit*forward, unit*c*up, h/2 + (above-below)*unit/2,
    s*forward, up, c*forward, 0, 1/townFocalLength];
}
function project(p,x,y,z) {
  const w=1-(p[8]*x+p[9]*y+p[10]*z)*p[12];
  return [(p[0]*x+p[1]*y+p[2]*z)/w+p[3], (p[4]*x+p[5]*y+p[6]*z)/w+p[7]];
}
function halo(ctx,x,y,r,color,alpha) {
  const g = ctx.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color); g.addColorStop(1,color+"00");
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x-r,y-r,r*2,r*2);
  ctx.globalAlpha = 1;
}
function star(ctx,x,y,r,c) {
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.moveTo(x,y-r);
  for(let i=1;i<8;i++){
    const a = i*Math.PI/4, l = i%2 ? r*.22 : r;
    ctx.lineTo(x+Math.sin(a)*l,y-Math.cos(a)*l);
  }
  ctx.fill();
}
function sky(ctx,w,h,theme,t) {
  const size = Math.min(w,h);
  halo(ctx,w*.5,h*.5,size*.5,theme[0],.88);
  ctx.save();
  for (let i=1; i<=215; i++) {
    const x = w*(i*.618034%1), y = h*(Math.sin(8*i)*235.5%1+1)%h;
    ctx.globalAlpha = .22 + (i%7)*.09;
    if (i%11 === 0) star(ctx,x,y,size*.008,theme[1]);
    else {
      const r = size*(.00075+i%4*.00062);
      ctx.fillStyle = i%3 ? "#e6f6ff" : theme[1];
      ctx.fillRect(x,y,r,r);
    }
  }
  // Cut the crescent out of two circular arcs, leaving the sky visible.
  const x = w*.734, y = h*.158, r = size*.047;
  halo(ctx,x,y,r*3.6,theme[1],.23*(1-t));
  ctx.globalAlpha = 1-t;
  ctx.fillStyle = theme[1];
  ctx.beginPath();
  ctx.arc(x,y,r,-1.47, .74, true);
  ctx.arc(x+r*.838,y-r*.322,r,Math.PI-1.47,Math.PI+.74);
  ctx.fill();
  ctx.restore();
}
function illuminations(ctx,p,lamps,lit,t) {
  if (t===1) return;
  const unit = Math.hypot(p[0],p[2]), alpha = (1-t)**2;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const [x,y,z,r] of lamps) {
    if (x*p[8]+z*p[10]<-5) continue;
    const [a,b] = project(p,x,y,z);
    halo(ctx,a,b,r*unit,"#ff851e",.15*alpha);
  }
  const [a,b] = project(p,0,16,0);
  halo(ctx,a,b,unit*6,"#ff993f",alpha*(lit ? .78 : .22));
  const [x,y] = project(p,0,31,0);
  for(const [u,v] of [[-17,-17],[-17,17],[17,-17]]) {
    const scale=1-12.61/townFocalLength;
    const [i,j]=project(p,u*scale,12.61,v*scale);
    halo(ctx,i,j,unit*2.1,"#ff974b",.5*alpha);
    ctx.globalAlpha=alpha;
    star(ctx,i,j,unit*.52,"#ffe99f");
  }
  halo(ctx,x,y,Math.min(y,unit*(lit ? 8 : 4)),"#ffbd51",alpha*(lit ? .96 : .55));
  ctx.globalAlpha=alpha;
  star(ctx,x,y,unit*(lit ? 3.25 : 1.43),"#fff6b4");
  ctx.restore();
}

// Street lamps and reflections cross tile edges under perspective. In the
// stationary scan view, bound the brightness of the entire module, including
// those edges. Only the locator patterns and quiet zone need opaque ink.
export function lightForCamera(ctx, grid, step, cx, cy) {
  const size=grid.length;
  const x=i=>Math.round(cx+(i-size/2)*step);
  const y=i=>Math.round(cy+(i-size/2)*step);
  const last=size-1;
  const fixed=(i,j)=>i===6 || j===6 ||
    (i<=8 && j<=8) || (i>=size-8 && j<=8) || (i<=8 && j>=size-8) ||
    (Math.abs(i-(last-6))<=2 && Math.abs(j-(last-6))<=2);
  ctx.save();
  ctx.fillStyle="#ffffff";
  ctx.globalAlpha=1;
  // A continuous white margin covers the star inlays on the plinth.
  const left=x(-4.6), right=x(size+4.6), top=y(-4.6), bottom=y(size+4.6);
  ctx.fillRect(left,top,right-left,y(0)-top);
  ctx.fillRect(left,y(size),right-left,bottom-y(size));
  ctx.fillRect(left,y(0),x(0)-left,y(size)-y(0));
  ctx.fillRect(x(size),y(0),right-x(size),y(size)-y(0));
  for(let j=0; j<size; j++) {
    for(let i=0; i<size;) {
      const dark=grid[j][i], solid=fixed(i,j);
      let end=i+1;
      while(end<size && grid[j][end]===dark && fixed(end,j)===solid) end++;
      ctx.fillStyle=dark ? "#030713" : "#ffffff";
      ctx.globalAlpha=solid ? 1 : .56;
      ctx.fillRect(x(i),y(j),x(end)-x(i),y(j+1)-y(j));
      i=end;
    }
  }
  ctx.restore();
}

export function createRoom(canvas, currentSeason) {
  const ctx = canvas.getContext("2d");
  const still = document.createElement("canvas"), buffer = still.getContext("2d");
  // A scanned preview contains plain text, never a URL or a usable token.
  const preview = window.SHUKATSU_INVITE_QR.matrix("PREVIEW ONLY / NO INVITATION");
  const renderer = createRenderer();
  let matrix = preview, lit = false, lamps;
  let yaw = .57, progress = 0, transition = null, celebration = 0;
  let frame = 0, idle = 0, dead = false, dirty = true, rebuild = true;
  const reduced = () => document.documentElement.dataset.motion === "off" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function measure() {
    const {clientWidth:w,clientHeight:h} = canvas.parentElement;
    if (!w || !h) return;
    const scale = Math.min(2, Math.max(1.5,window.devicePixelRatio || 1), 1550/Math.max(w,h));
    still.width = canvas.width = Math.round(w*scale);
    still.height = canvas.height = Math.round(h*scale);
    dirty = true;
  }
  function weather(time,w,h,theme) {
    const winter = currentSeason==="winter", summer = currentSeason==="summer";
    const size = Math.min(w,h);
    ctx.save();
    ctx.fillStyle = theme[2];
    for(let i=0;i<53;i++){
      const phase=i*2.4;
      const x=w*((i*.61803+.04)%1)+Math.cos(phase+time*.45)*size*.025;
      const y=h*((i*.3461+.17+time*(summer?-.045:.056)+2e5)%1);
      const r=size*(.0017+(i%6)*.0006);
      ctx.globalAlpha=.38+.28*Math.sin(i+time*1.9);
      ctx.beginPath();
      if(winter || summer) ctx.arc(x,y,r,0,TAU);
      else ctx.ellipse(x,y,r*1.93,r*.86,phase+time*1.3,0,TAU);
      ctx.fill();
    }
    ctx.restore();
  }
  function welcome(now,p) {
    if(!celebration) return;
    const t=clamp((now-celebration)/1900);
    if(t===1){ celebration=0; return; }
    const [x,y]=project(p,0,24,0);
    ctx.save();
    ctx.globalAlpha=1-t;
    for(let i=0;i<34;i++){
      const a=i*2.4, d=(8+(i%6)*1.8)*Math.sin(t*1.8)*Math.hypot(p[0],p[2]);
      star(ctx,x+Math.cos(a)*d,y+Math.sin(a)*d+t*t*d*.7,d*.053,"#fff5bd");
    }
    ctx.restore();
  }
  function stop() {
    cancelAnimationFrame(frame); clearTimeout(idle); frame=idle=0;
  }
  function request() {
    if(dead || document.hidden || frame) return;
    clearTimeout(idle); frame=requestAnimationFrame(draw);
  }
  function draw(now) {
    frame=0;
    const w=canvas.width, h=canvas.height;
    if(dead || document.hidden || !w || !h) return;
    let done;
    const stillMode=reduced();
    if(rebuild) {
      const town=buildTown(matrix,currentSeason,lit);
      renderer.setMesh(town.vertices,town.atlas);
      lamps=town.lamps;
      rebuild=false; dirty=true;
    }
    if(transition){
      const t=stillMode ? 1 : clamp((now-transition.start)/transition.duration);
      const ease=t*t*t*(10+t*(-15+6*t));
      progress=transition.from+(transition.goal-transition.from)*ease;
      dirty=true;
      if(t===1){
        progress=transition.goal;
        done=transition.finish;
        transition=null;
        if(lit && !progress && !stillMode) celebration=now;
      }
    }
    const p=camera(w,h,yaw,progress), theme=night[currentSeason];
    if(dirty) {
      buffer.clearRect(0,0,w,h);
      sky(buffer,w,h,theme,progress);
      renderer.draw(buffer,w,h,p);
      illuminations(buffer,p,lamps,lit,progress);
      if(progress===1 && matrix!==preview) lightForCamera(buffer,matrix,p[0],p[3],p[7]);
      dirty=false;
    }
    ctx.clearRect(0,0,w,h);
    ctx.drawImage(still,0,0);
    if(!progress) {
      weather(stillMode ? 0 : now/1000,w,h,theme);
      welcome(now,p);
    }
    done?.();
    if(dead || document.hidden) return;
    if(transition || celebration) request();
    else if(!progress && !stillMode) idle=setTimeout(request,84);
  }
  function season(value) {
    if(value===currentSeason || dead) return;
    currentSeason=value; rebuild=true; request();
  }
  function view(showQr, code, welcomeLight, finish) {
    if(dead) return;
    const next=code || preview;
    if(lit!==welcomeLight || matrix!==next) {
      matrix=next; lit=welcomeLight; rebuild=true;
    }
    const goal=Number(showQr);
    transition={goal,from:progress,start:performance.now(),duration:Math.max(1,Math.abs(goal-progress)*1350),finish};
    celebration=0;
    request();
  }
  function visibility() {
    if(document.hidden) stop();
    else request();
  }
  const resize=new ResizeObserver(()=>{ measure(); request(); });
  resize.observe(canvas.parentElement);
  document.addEventListener("visibilitychange",visibility);
  measure(); request();
  return { season, view,
    turn(delta) {
      if(dead || transition || progress) return;
      yaw=Math.atan2(Math.sin(yaw-delta*4.6),Math.cos(yaw-delta*4.6));
      dirty=true; request();
    },
    destroy(){
      dead=true; stop(); resize.disconnect(); renderer.destroy();
      document.removeEventListener("visibilitychange",visibility);
      transition=null; matrix=lamps=null; still.width=still.height=1;
    }
  };
}

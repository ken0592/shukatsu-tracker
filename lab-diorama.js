import { drawAquarium } from "./lab-aquarium.js";

const {sin, cos, PI} = Math;
const clamp = v=>Math.max(0,Math.min(1,v));
const smooth = t=>t*t*(3-2*t);
const mix = (a,b,t)=>a+(b-a)*t;
const fract = n=>n-Math.floor(n);
const plankton = Array.from({length: 186}, (_,i)=>[
  fract((i+.1)*.618034), fract(sin(7*i+3)*448.349), fract(.754877*i)
]);

// Cache the shafts of moonlight at display resolution. Only the specks of
// plankton and the animal move while waiting for the invite to be read.
function water(ctx,w,h) {
  const g=ctx.createRadialGradient(w*.43,-h*.1,0,w*.43,-h*.1,Math.max(w*.8,h*1.1));
  g.addColorStop(0,"#165178");g.addColorStop(.31,"#0c3059");
  g.addColorStop(.66,"#071a3a");g.addColorStop(1,"#030b20");
  ctx.fillStyle=g; ctx.fillRect(0,0,w,h);
  ctx.save();
  ctx.globalCompositeOperation="lighter";
  for(let i=0;i<26;i++) {
    const x=w*(.14+fract(i*.618)*.78), spread=w*(.014+.17*fract(i*.724));
    const y=h*(.36+.64*fract(i*.856)), dx=-w*(.1+.24*fract(i*.593));
    const ray=ctx.createLinearGradient(x,0,x+dx,y);
    ray.addColorStop(0,"#39b4d9");ray.addColorStop(1,"#1c81e100");
    ctx.fillStyle=ray;ctx.globalAlpha=.017+.039*fract(i*.838);
    ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+spread*.25,0);
    ctx.lineTo(x+dx+spread,y);ctx.lineTo(x+dx,y);ctx.fill();
  }
  for(const [u,v,s] of plankton) {
    if(s<.68) continue;
    const r=(.002+s**12*.019)*h;
    const fog=ctx.createRadialGradient(u*w,v*h,0,u*w,v*h,r);
    fog.addColorStop(0,"#5ddfff");fog.addColorStop(1,"#3789fc00");
    ctx.fillStyle=fog;ctx.globalAlpha=.05+s**18*.17;
    ctx.fillRect(u*w-r,v*h-r,2*r,2*r);
  }
  ctx.restore();
}
function specks(ctx,w,h,time) {
  ctx.save();
  for (const [u,v,q] of plankton) {
    const x=w*fract(u+.021*sin(v*50+time*.27)), y=h*fract(v-time*(.002+.009*q));
    const r=Math.max(.6,Math.min(w,h)*(.00065+.0028*q**4));
    ctx.globalAlpha=(.18+.54*q)*(.74+.26*sin(u*88+time*.75));
    ctx.fillStyle=q<.63 ? "#9acffe" : "#a4fdfb";
    ctx.beginPath(); ctx.arc(x,y,r,0,PI*2); ctx.fill();
  }
  ctx.restore();
}

// During the flight dots of light propagate from the centre of the tank
// towards the edge. The QR is never sampled from moving frames.
function reveal(ctx, grid, step, cx, cy, t, demo) {
  if (t<=0) return;
  ctx.save();
  const size = grid.length;
  const progress = t*1.55;
  const scale = .75+.25*t;
  const radius = step*(demo ? .42 : .48);
  const limit = Math.round(Math.min(grid.length/2,progress*size));
  for (let j=0; j<size; j++) for (let i=0; i<size; i++) {
    const dx=i-(size-1)/2, dy=j-(size-1)/2;
    if (Math.max(Math.abs(dx),Math.abs(dy))>limit) continue;
    const wave = clamp((progress-Math.hypot(dx,dy)*.032)*2.7);
    if(!wave) continue;
    const dark=grid[j][i];
    ctx.globalAlpha = wave*(dark ? .74 : .78);
    const x=cx+dx*step*scale, y=cy+dy*step*scale;
    const r=radius*wave;
    ctx.fillStyle=dark ? "#020b25" : "#bcfaff";
    ctx.beginPath(); ctx.arc(x,y,r,0,PI*2); ctx.fill();
  }
  ctx.restore();
}

// Only stationary, issued codes get this high-contrast treatment. The
// three corner targets, timing, alignment and quiet zone stay fully opaque.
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
  // A continuous white margin covers the rim of the tank.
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
      ctx.globalAlpha=solid ? 1 : dark ? .69 : .845;
      ctx.fillRect(x(i),y(j),x(end)-x(i),y(j+1)-y(j));
      i=end;
    }
  }
  ctx.restore();
}

export function createRoom(canvas, onFace = () => {}) {
  const ctx=canvas.getContext("2d");
  const background=document.createElement("canvas"), textures=[];
  const preview=window.SHUKATSU_INVITE_QR.matrix("PREVIEW ONLY / NO INVITATION");
  let matrix=preview, welcome=false, welcomeStart=0;
  const resting=.2, quarter=PI/2;
  let progress=0, angle=0, face=0, spin=null, transition=null, dead=false;
  function report() {
    const index=(Math.round(angle)%4+4)%4;
    if (index!==face) { face=index; onFace(index); }
  }
  function rotateTo(goal) {
    if (dead || progress || transition) return;
    spin={start:performance.now(), from:angle, goal};
    request();
  }
  function align() {
    if(!spin) return;
    angle=spin.goal;
    spin=null;
    report();
  }
  let frame=0, timer=0;
  const reduced=()=>document.documentElement.dataset.motion==="off" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function measure() {
    const {clientWidth:w,clientHeight:h}=canvas.parentElement;
    if (!w || !h) return;
    const scale=Math.min(2,Math.max(1.5,window.devicePixelRatio||1),1440/Math.max(w,h));
    canvas.width=background.width=Math.round(w*scale);
    canvas.height=background.height=Math.round(h*scale);
    water(background.getContext("2d"),background.width,background.height);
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
      progress=mix(transition.from,transition.goal,smooth(t));
      if(t===1) {
        progress=transition.goal;
        done=transition.finish;
        transition=null;
      }
    }
    const t=progress, size=Math.min(w,h), step=size/53.2;
    const time=still ? 1.5 : now/1000;
    const arrival=welcome ? smooth(still ? 1 : clamp((now-welcomeStart)/1600)) : 0;
    ctx.drawImage(background,0,0);
    specks(ctx,w,h,time);
    // Follow the nearest quarter turn to the surface. Return to the same
    // viewing face instead of spinning all the way around a second time.
    const yaw=(angle-(t ? Math.round(angle/4)*4 : 0))*quarter+resting;
    drawAquarium(ctx,{w,h,time,progress:t,yaw,arrival,moving:Boolean(spin)},textures);
    const demo=matrix===preview;
    if(t>.58 && (demo || t<1)) reveal(ctx,matrix,step,w/2,h/2,(t-.58)/.42,demo);
    if(t===1 && !demo) lightForCamera(ctx,matrix,step,w/2,h/2);
    done?.();
    if(dead || document.hidden) return;
    if(transition || spin) request();
    else if(!t && !still && !frame) timer=setTimeout(request,27);
  }

  function view(showQr, code, welcomeLight, finish) {
    if(dead) return;
    align();
    matrix=code || preview;
    if(welcomeLight && !welcome) welcomeStart=performance.now();
    welcome=Boolean(welcomeLight);
    const goal=Number(showQr);
    transition={goal,from:progress,start:performance.now(),duration:Math.max(1,Math.abs(goal-progress)*1250),finish};
    request();
  }
  function visibility() {
    if(document.hidden) stop();
    else request();
  }
  const resize=new ResizeObserver(()=>{ if(!dead) { measure(); request(); } });
  resize.observe(canvas.parentElement);
  document.addEventListener("visibilitychange",visibility);
  measure(); request();
  return {view,
    turn(delta) {
      if(dead || transition || progress) return;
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
      for (const texture of textures) if(texture) texture.canvas.width=texture.canvas.height=1;
      textures.length=0;
      matrix=transition=spin=null; background.width=background.height=1;
    }
  };
}

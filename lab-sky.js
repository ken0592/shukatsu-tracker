// The two shorelines share a waterline at 82% of the image height.
// Build one continuous cylinder once per room, independent of the QR.
const { sin, cos, atan2, PI, min, max, abs } = Math;
const tau = 2*PI;
const clamp = v=>max(0,min(1,v));

function panorama(ctx, left, right, height) {
  const strip=ctx.canvas;
  const w=Math.round(height*2042/770), fade=Math.round(w*.105);
  strip.width=2*(w-fade); strip.height=height;
  ctx.drawImage(left,0,0,w,height);
  const other=document.createElement("canvas");
  other.width=w; other.height=height;
  const edge=other.getContext("2d");
  edge.drawImage(right,0,0,w,height);
  const mask=edge.createLinearGradient(0,0,w,0);
  mask.addColorStop(0,"#0000"); mask.addColorStop(fade/w,"#000");
  mask.addColorStop(1-fade/w,"#000"); mask.addColorStop(1,"#0000");
  edge.globalCompositeOperation="destination-in";
  edge.fillStyle=mask; edge.fillRect(0,0,w,height);
  ctx.drawImage(other,w-fade,0);
  ctx.drawImage(other,fade-w,0);
  other.width=other.height=1;
  // Fade the distant water into the near surface below the skyline.
  const sea=ctx.createLinearGradient(0,height*.852,0,height-1);
  sea.addColorStop(0,"#06234600"); sea.addColorStop(1,"#062346");
  ctx.fillStyle=sea; ctx.fillRect(0,0,strip.width,height);
}

function twilight(ctx) {
  const w=ctx.canvas.width=1520, h=ctx.canvas.height=320;
  const sky=ctx.createLinearGradient(0,0,0,h);
  for(const [y,color] of [[0,"#030d2a"],[.42,"#083b70"],[.68,"#9676a0"],
      [.77,"#ffb379"],[.8,"#1e385d"],[.82,"#142a47"],[1,"#062346"]]) sky.addColorStop(y,color);
  ctx.fillStyle=sky; ctx.fillRect(0,0,w,h);
  for(let i=0;i<580;i++) {
    const x=i*137%w;
    ctx.fillStyle=i%4 ? "#d8f9ff99" : "#ffdd98";
    ctx.fillRect(x,i*73%149,1,1);
    ctx.fillRect(x,h*.81+sin(i*.3)*1.4,1.4,.91);
  }
}

// Bake the fine surface texture once. Small crossing waves stay anchored
// to the bay as the eye moves, while larger highlights move with the swell.
function surface() {
  const map=document.createElement("canvas");
  map.width=map.height=1024;
  const ctx=map.getContext("2d");
  let seed=1189;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<13500;i++) {
    const u=random()*1024, v=random()*1024;
    const strength=random();
    const dx=2+random()*21;
    ctx.globalAlpha=.05+.19*strength**4;
    ctx.fillStyle=i%3 ? "#4394ca" : "#010a21";
    ctx.fillRect(u,v,dx,1.3);
    ctx.fillRect(u+dx*.8,v+.9,dx*.56,1);
    if(i%6===0) ctx.fillRect(u,v+3,1.7,dx*.4);
  }
  // A deeper shadow under the hull, edged by scattered, broken foam.
  ctx.globalAlpha=1;
  const shadow=ctx.createRadialGradient(512,512,116,512,512,204);
  shadow.addColorStop(0,"#01081dde"); shadow.addColorStop(.4,"#041632a1"); shadow.addColorStop(1,"#06234600");
  ctx.fillStyle=shadow; ctx.fillRect(300,300,424,424);
  for(let i=0;i<1050;i++) {
    const a=tau*random(), f=random(), r=(16.75+4.8*f*f)*8;
    ctx.globalAlpha=.38*(1-f);
    ctx.fillStyle=i%5 ? "#7bd2f9" : "#f2f7ff";
    ctx.fillRect(512+r*sin(a),512+r*cos(a),1+random()*5,1.4);
  }
  ctx.globalAlpha=1;
  return map;
}

export function drawSky(ctx,w,h,request) {
  const strip=ctx.canvas;
  twilight(ctx);
  const ripples=surface();
  const images=[];
  let ready=0;
  function detach() {
    for(const image of images) image.onload=image.onerror=null;
    images.length=0;
  }
  for(const path of ["./assets/lab-harbor.webp","./assets/lab-bridge.webp"]) {
    const image=new Image();
    images.push(image);
    image.onload=()=>{
      if(++ready!==2) return;
      const height=Math.round(min(770,max(512,h*1.6,w*.76)));
      panorama(ctx,images[0],images[1],height);
      detach();
      request();
    };
    image.onerror=detach;
    image.src=path;
  }
  return {
    paint(target,view,time,lamps=[]) {
      const {w,h,s,c,up,t}=view;
      const height=h*.92, period=height*strip.width/strip.height;
      const horizon=h*(.746-1.32*(up-.117));
      const top=horizon-.82*height;
      if(t>=.6) {
        target.fillStyle="#040c1b";
        target.fillRect(0,0,w,h);
        return;
      }
      // The horizon slides out of frame as the camera pitches down.
      const water=target.createLinearGradient(0,horizon+.17*height,0,max(h,horizon+.18*height));
      water.addColorStop(0,"#062346"); water.addColorStop(1,"#041327");
      target.fillStyle=water; target.fillRect(0,0,w,h);
      if(top+height>0) {
        // Keep the crescent to port, with the bridge on the opposite shore.
        const offset=(atan2(s,c)-.116)/tau*period+.21*w-height*.658;
        const start=offset-Math.ceil(offset/period)*period;
        for(let x=start;x<w;x+=period) {
          const a=Math.round(x), b=Math.round(x+period);
          target.drawImage(strip,a,top,b-a,height);
        }
      }
      seaLights(target,view,time,lamps,horizon,ripples);
      if(t>.22) {
        target.fillStyle="rgba(4,12,27,"+clamp((t-.22)/.38)+")";
        target.fillRect(0,0,w,h);
      }
    },
    destroy() {
      detach();
      strip.width=strip.height=ripples.width=ripples.height=1;
    }
  };
}

// Everything in the foreground is anchored to the same world as the pad.
// The sea cuts through the bottom of the piers at Y = -3.
function seaLights(ctx,view,time,lamps,horizon,ripples) {
  const {w,h,cx,cy,scale,up,side,s,c}=view;
  const sea=cy+3*scale*side;
  ctx.save();
  const coast=horizon+h*.04;
  ctx.beginPath(); ctx.rect(0,coast,w,h-coast); ctx.clip();
  ctx.transform(c*scale,s*up*scale,-s*scale,c*up*scale,cx,sea);
  ctx.drawImage(ripples,-64,-64,128,128);
  ctx.restore();
  // Short, broken wave crests. Deterministic phases avoid per-frame noise.
  ctx.save();
  ctx.globalCompositeOperation="lighter";
  for(let i=0;i<560;i++) {
    const x=(i*73%137)-68, z=(i*151%113)-76;
    const u=cx+scale*(c*x-s*z), v=sea+scale*up*(s*x+c*z);
    if(u<0 || v<horizon+h*.035 || u>w || v>h) continue;
    const pulse=.5+.5*cos(time*1.3+i*23);
    ctx.fillStyle=i%3 ? "#66b6ec" : "#99e7ff";
    ctx.globalAlpha=(.035+.13*pulse)*clamp((v-horizon)/(.18*h));
    ctx.fillRect(u,v,scale*(.24+pulse*1.63),max(.85,scale*.055));
  }
  for(const {x,y,z,color,r,kind} of lamps) {
    const depth=s*x+c*z;
    const u=cx+scale*(c*x-s*z), v=sea+scale*up*depth;
    if(u<-scale*6 || u>w+scale*6 || v>h) continue;
    if(kind==="lighthouse") {
      // Rotating lighthouse beam, projected horizontally over the bay.
      const a=time*.47, p=cy+scale*(up*depth-side*y);
      const dx=scale*25*(c*cos(a)-s*sin(a)), dy=scale*25*up*(s*cos(a)+c*sin(a));
      const beam=ctx.createLinearGradient(u,p,u+dx,p+dy);
      beam.addColorStop(0,"#fff4c09c"); beam.addColorStop(.42,"#ffe6a139"); beam.addColorStop(1,"#ffdfa100");
      ctx.globalAlpha=side*.78; ctx.fillStyle=beam;
      ctx.beginPath(); ctx.moveTo(u,p-scale*.29); ctx.lineTo(u+dx,p+dy-3*scale);
      ctx.lineTo(u+dx,p+dy+3*scale); ctx.lineTo(u,p+scale*.29); ctx.fill();
    }
    const dist=x*x+z*z;
    if(dist<17*17 || y>9 || v<horizon || dist<19*19 && depth<0) continue;
    ctx.fillStyle="#"+color.toString(16).padStart(6,"0");
    const length=scale*(3+r*4)*side;
    for(let i=0;i<15;i++) {
      const f=i/15, phase=sin(x*5+i*83+time*1.9);
      const span=scale*(.32+r*.44+f*.75)*(.7+phase*.36);
      const drift=scale*(.08+f*.62)*sin(3*i+time+z);
      ctx.globalAlpha=(1-f)*(.29+.16*phase)*side;
      ctx.fillRect(u-span/2+drift,v+f*length,span,max(.9,scale*.095));
    }
  }
  ctx.restore();
}

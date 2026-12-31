import { paintSurface, paintLandscape } from "./lab-landscape.js";

// Build one continuous cylinder once per room, independent of the QR.
const { sin, cos, atan2, PI, min, max, abs } = Math;
const tau = 2*PI;
const clamp = v=>max(0,min(1,v));

// Projection, color of the horizon and the horizontal location of the
// landmark in each front plate. Only the selected pair is decoded.
const sites={
  harbor:{paths:["./assets/lab-harbor.webp","./assets/lab-bridge.webp"],
    ratio:2042/770, edge:.82, anchor:.658, far:"#062346", near:"#041327"},
  polar:{paths:["./assets/lab-polar.webp","./assets/lab-polar-back.webp"],
    ratio:2114/744, edge:.826, anchor:1.16, far:"#4478af", near:"#244a7b"},
  mesa:{paths:["./assets/lab-mesa.webp","./assets/lab-mesa-back.webp"],
    ratio:3, edge:.836, anchor:.642, far:"#973e2d", near:"#4f2831"},
  lunar:{paths:["./assets/lab-lunar.webp","./assets/lab-lunar-back.webp"],
    ratio:3, edge:.866, anchor:.644, far:"#615773", near:"#353347"},
  pagoda:{paths:["./assets/lab-pagoda.webp","./assets/lab-pagoda-back.webp"],
    ratio:3, edge:.72, far:"#462d51", near:"#1e142f", sky:"#332757"},
  clock:{paths:["./assets/lab-clock.webp","./assets/lab-clock-back.webp"],
    ratio:3, edge:.748, far:"#103443", near:"#041821", sky:"#093145"},
  mecha:{paths:["./assets/lab-mecha.webp","./assets/lab-mecha-back.webp"],
    ratio:3, edge:.758, far:"#1b3244", near:"#0b1728", sky:"#0c1925"},
  jelly:{paths:["./assets/lab-jelly.webp","./assets/lab-jelly-back.webp"],
    ratio:3, edge:.778, far:"#0b4372", near:"#031b43", sky:"#02618e"}
};

function panorama(ctx, left, right, height,site) {
  const strip=ctx.canvas;
  const w=Math.round(height*site.ratio), fade=Math.round(w*(site.sky ? .062 : .105));
  strip.width=2*(w-fade); strip.height=height;
  ctx.drawImage(left,0,0,w,height);
  const other=document.createElement("canvas");
  other.width=w; other.height=height;
  const edge=other.getContext("2d");
  edge.drawImage(right,0,0,w,height);
  const mask=edge.createLinearGradient(0,0,w,0);
  // Narrow the blend where the sharp cliff silhouettes meet.
  const inset=site===sites.mesa || site===sites.mecha ? .34 : site.sky ? .18 : 0;
  mask.addColorStop(inset*fade/w,"#0000"); mask.addColorStop((1-inset)*fade/w,"#000");
  mask.addColorStop(1-(1-inset)*fade/w,"#000"); mask.addColorStop(1-inset*fade/w,"#0000");
  edge.globalCompositeOperation="destination-in";
  edge.fillStyle=mask; edge.fillRect(0,0,w,height);
  ctx.drawImage(other,w-fade,0);
  ctx.drawImage(other,fade-w,0);
  other.width=other.height=1;
  // Blend into the nearer, projected ground below the horizon.
  const sea=ctx.createLinearGradient(0,height*(site.edge+(site.sky ? .115 : .025)),0,height-1);
  sea.addColorStop(0,site.far+"00"); sea.addColorStop(1,site.far);
  ctx.fillStyle=sea; ctx.fillRect(0,0,strip.width,height);
}

function twilight(ctx,site) {
  const w=ctx.canvas.width=1520, h=ctx.canvas.height=320;
  const sky=ctx.createLinearGradient(0,0,0,h);
  if(site.sky) {
    sky.addColorStop(0,site.sky);
    sky.addColorStop(.65,site.far);
    sky.addColorStop(1,site.near);
    ctx.fillStyle=sky;
    ctx.fillRect(0,0,w,h);
    return;
  }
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

// Lay down a 128 x 128 world-unit patch of snow, hardpan or lunar dust.
// Cast the station's shadows into the same texture, once per site change.
function terrain(site,mesh) {
  const map=document.createElement("canvas");
  map.width=map.height=1024;
  const ctx=map.getContext("2d");
  const lunar=site==="lunar", snow=site==="polar";
  const bright=snow ? "#cbeaff" : lunar ? "#eee4da" : "#ffb063";
  const dark=snow ? "#183d7a" : lunar ? "#0f0f21" : "#40162b";
  let seed=933;
  function rand() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  // Dunes are long and wind-scoured; the lunar surface has tiny grains.
  for(let i=0;i<12000;i++) {
    const x=rand()*1024, z=rand()*1024;
    ctx.fillStyle=i%2 ? dark : bright;
    ctx.globalAlpha=(lunar ? .36 : .21)*rand();
    ctx.fillRect(x,z,.9+rand()*(lunar ? 3 : 19),.6+rand()*1.45);
  }
  if(lunar) {
    for(let i=0;i<340;i++) {
      const x=rand()*1024,z=rand()*1024,r=2+rand()**4*28;
      if(Math.hypot(x-512,z-512)<213+r) continue;
      const rim=ctx.createLinearGradient(x-r,z+r*.28,x+r,z-r*.28);
      for(const [n,color] of [[0,bright],[.13,dark],[.33,"#39324f"],[.81,"#a197a2"],[.96,bright],[1,dark]]) rim.addColorStop(n,color);
      ctx.fillStyle=rim; ctx.globalAlpha=.56;
      ctx.beginPath(); ctx.ellipse(x,z,r,r*.96,0,0,tau); ctx.fill();
    }
  }
  ctx.globalAlpha=1;
  if(!mesh) return map;
  // Cast the pad, gantry and outbuildings down the light direction.
  // A separate silhouette avoids accumulating opacity from overlapping faces.
  const shade=document.createElement("canvas");
  shade.width=shade.height=map.width;
  const shadow=shade.getContext("2d");
  const {xyz,faces,firstFace}=mesh;
  const dx=snow ? .46 : lunar ? 1.36 : 1.85;
  const dz=lunar ? -.49 : .56;
  shadow.fillStyle=dark;
  for(let i=0;i<firstFace;i+=5) {
    shadow.beginPath();
    for(let j=0;j<4;j++) {
      const k=faces[i+j], height=max(0,xyz[k+1]+3);
      shadow.lineTo(512+8*(xyz[k]+dx*height),512+8*(xyz[k+2]+dz*height));
    }
    shadow.fill();
  }
  ctx.globalAlpha=lunar ? .76 : snow ? .47 : .59;
  ctx.drawImage(shade,0,0);
  shade.width=shade.height=1;
  // Warm pools of light around the outpost and runway edge.
  ctx.globalCompositeOperation="lighter";
  for(const {x,y,z,r,color} of mesh.lamps) {
    if(x*x+z*z<17*17 || y>6) continue;
    const u=512+8*x, v=512+8*z, radius=13+14*r;
    const glow=ctx.createRadialGradient(u,v,0,u,v,radius);
    glow.addColorStop(0,"#"+color.toString(16).padStart(6,"0"));
    glow.addColorStop(1,"#0000");
    ctx.globalAlpha=.32;
    ctx.fillStyle=glow; ctx.fillRect(u-radius,v-radius,2*radius,2*radius);
  }
  return map;
}

function land(ctx,view,time,site,map,horizon) {
  const {w,h,t,cx,cy,scale,up,side,s,c}=view;
  ctx.save();
  ctx.beginPath(); ctx.rect(0,horizon+h*.04,w,h-horizon); ctx.clip();
  ctx.transform(c*scale,s*up*scale,-s*scale,c*up*scale,cx,cy+3*scale*side);
  ctx.drawImage(map,-64,-64,128,128);
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation="lighter";
  const yaw=atan2(s,c);
  if(site==="polar") {
    // Tiny drifting ice crystals in a few layers of depth.
    ctx.fillStyle="#c3efff";
    for(let i=0;i<135;i++) {
      const speed=1+(i%7)*.2;
      const angle=i*2.4+yaw+time*.024*speed;
      const x=cx+1.8*h*sin(angle);
      if(cos(angle)<0 || x<0 || x>w) continue;
      const y=((i*.618+time*.045*speed+t*2)%1)*h;
      ctx.globalAlpha=(.16+.48*sin(i+time)**2)*(1-t);
      const size=(h/650)*speed;
      ctx.fillRect(x,y,size,size*1.3);
    }
  } else if(site==="mesa") {
    // Wind carries fine sand across the distant flats.
    ctx.fillStyle="#ffba68";
    for(let k=0;k<30;k++) {
      const x=cx+1.65*h*sin(k*2.4+yaw+time*.06);
      const y=horizon+h*(.026+.105*(k%9)/9+.01*sin(k+time*.5));
      ctx.globalAlpha=.02+.026*sin(k*97+time*.51)**2;
      ctx.beginPath(); ctx.ellipse(x,y,.17*h,.009*h,0,0,tau); ctx.fill();
    }
  }
  ctx.restore();
}

export function drawSky(ctx,w,h,request,id="harbor") {
  const site=sites[id];
  const strip=ctx.canvas;
  twilight(ctx,site);
  let ground=id==="harbor" ? surface() : null;
  const images=[];
  let settled=0;
  function detach() {
    for(const image of images) image.onload=image.onerror=null;
    images.length=0;
  }
  // A partial offline cache can still supply one side of the scene.
  const loaded=[];
  site.paths.forEach((path,i)=>{
    const image=new Image();
    images.push(image);
    function finish() {
      if(++settled!==site.paths.length) return;
      const [front,back]=loaded;
      detach();
      if(!front && !back) return;
      const height=Math.round(min(770,max(512,h*1.6,w*.76)));
      panorama(ctx,front || back,back || front,height,site);
      loaded.length=0;
      request();
    }
    image.onload=()=>{ loaded[i]=image; finish(); };
    image.onerror=finish;
    image.src=path;
  });
  return {
    paint(target,view,time,lamps=[],mesh) {
      const {w,h,s,c,up}=view;
      // The robot finishes folding in the hangar before the camera climbs.
      const t=id==="mecha" ? max(0,(view.t-.51)*1.7) : view.t;
      const height=h*(site.sky ? .938 : max(.92,.75/site.edge));
      // Fit both landmarks on compact phones. Limit horizontal compression
      // so domes and the hangar doors still read as round when panning.
      const spread=site.sky ? max(.735,min(1,w/h*.715)) : 1;
      const period=height*strip.width/strip.height*spread;
      const horizon=(site.sky ? height*site.edge-h*.009 : .746*h)-1.32*h*(up-.117);
      const top=horizon-site.edge*height;
      if(t>=.6) {
        target.fillStyle="#040c1b";
        target.fillRect(0,0,w,h);
        return;
      }
      // The horizon slides out of frame as the camera pitches down.
      const water=target.createLinearGradient(0,horizon+(1-site.edge)*height,0,h);
      water.addColorStop(0,site.far); water.addColorStop(1,site.near);
      target.fillStyle=water; target.fillRect(0,0,w,h);
      if(top+height>0) {
        // Keep the moon, Earth or sun clear of the rocket on a narrow display.
        const anchor=id==="mesa" ? .155 : id==="lunar" ? .195 : .21;
        const focus=site.sky ? w/2-height*site.ratio*spread/2 : anchor*w-height*site.anchor;
        const offset=(atan2(s,c)-view.facing)/tau*period+focus;
        const start=offset-Math.ceil(offset/period)*period;
        for(let x=start;x<w;x+=period) {
          const a=Math.round(x), b=Math.round(x+period);
          target.drawImage(strip,a,top,b-a,height);
        }
      }
      if(site.sky) {
        if(!ground) {
          ground=document.createElement("canvas");
          ground.width=ground.height=1024;
          paintSurface(ground.getContext("2d"),id);
        }
        paintLandscape(target,id,view,time,horizon,period,ground,lamps);
      } else if(id==="harbor") {
        seaLights(target,view,time,lamps,horizon,ground);
      } else {
        ground ||= terrain(id,mesh);
        land(target,view,time,id,ground,horizon);
      }
      if(t>.22) {
        target.fillStyle="rgba(4,12,27,"+clamp((t-.22)/.38)+")";
        target.fillRect(0,0,w,h);
      }
    },
    destroy() {
      detach();
      loaded.length=0;
      strip.width=strip.height=1;
      if(ground) ground.width=ground.height=1;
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

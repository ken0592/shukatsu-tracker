import { paintHangarFloor } from "./lab-hangar-floor.js";
import { paintAirship } from "./lab-clock-ship.js";
import { paintOceanLife } from "./lab-ocean-life.js";

const {PI,sin,cos,min,max,abs}=Math, tau=2*PI;
const clamp=x=>max(0,min(1,x));

// Bake the near field once in the same X/Z plane as the masonry, reef
// and hangar. Its outer edge dissolves into the panoramic distant shore.
export function paintSurface(ctx,scene) {
  if(scene==="mecha") return paintHangarFloor(ctx);
  const reef=scene==="jelly", lake=scene==="pagoda";
  const [base,light,shade]=reef ? ["#073066","#27beda","#071437"] :
    lake ? ["#392646","#e195bc","#140e2d"] : ["#062934","#49b0b7","#031420"];
  let seed=731;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  ctx.save();
  ctx.fillStyle=base;
  ctx.fillRect(0,0,1024,1024);
  for(let i=0;i<6500;i++) {
    const x=rand()*1024,z=rand()*1024;
    ctx.globalAlpha=.045+rand()*.12;
    ctx.fillStyle=i%3 ? shade : light;
    ctx.fillRect(x,z,1+rand()*(reef ? 4 : 18),1.4);
  }
  if(reef) {
    // Offset ripples on the sand, interrupted by the shadow of the coral.
    ctx.strokeStyle=light;
    for(let i=0;i<720;i++) {
      const x=rand()*1024,z=rand()*1024;
      ctx.globalAlpha=.07+.18*rand();
      ctx.lineWidth=rand()*2.4;
      ctx.beginPath();ctx.moveTo(x,z);
      ctx.quadraticCurveTo(x+rand()*42,z+rand()*36,x+55,z+rand()*44-22);
      ctx.stroke();
    }
  }
  ctx.globalAlpha=1;
  const shadow=ctx.createRadialGradient(512,512,108,512,512,182);
  shadow.addColorStop(0,shade);shadow.addColorStop(.55,shade+"d2");shadow.addColorStop(1,shade+"00");
  ctx.fillStyle=shadow;ctx.fillRect(320,320,384,384);
  if(lake) {
    // Clusters of small petals collect in eddies around the stone island.
    ctx.fillStyle="#ffbcca";
    for(let i=0;i<35;i++) {
      const a=i*2.4,r=137+rand()**2*155;
      for(let j=0;j<12;j++) {
        const x=512+r*sin(a)+14*rand(),y=512+r*cos(a)+21*rand();
        ctx.globalAlpha=.27+rand()*.47;
        ctx.beginPath();ctx.ellipse(x,y,1.5,.76,rand()*PI,0,tau);ctx.fill();
      }
    }
  }
  ctx.globalAlpha=1;
  const edge=ctx.createRadialGradient(512,512,148,512,512,510);
  edge.addColorStop(0,"#fff");edge.addColorStop(.46,"#ffffff93");edge.addColorStop(1,"#fff0");
  ctx.globalCompositeOperation="destination-in";ctx.fillStyle=edge;ctx.fillRect(0,0,1024,1024);
  ctx.restore();
}

// Reflections are anchored to the projected lamp rather than screen space.
// The horizon and the island remain steady as the ripples move underneath.
function reflections(ctx,view,lamps,time,lake) {
  const {w,h,cx,cy,scale,side,up,s,c}=view;
  const water=cy+3*scale*side;
  ctx.save();
  ctx.globalCompositeOperation="lighter";
  for(const {x,y,z,r,kind} of lamps) {
    if(y>5 || x*x+z*z<115) continue;
    const d=s*x+c*z;
    if(d<=0 && kind!=="floating") continue;
    const u=cx+scale*(c*x-s*z),v=water+up*scale*d;
    if(u<0 || u>w || v>h) continue;
    ctx.fillStyle=lake ? "#ffad79" : "#ffb556";
    for(let i=0;i<20;i++) {
      const f=(i+.5)/20, k=sin(4.3*i+x+time*1.8);
      const ripple=sin(i*1.42+time+z);
      ctx.globalAlpha=side*(.21+.08*k+.04*ripple)*(1-f)*clamp(1-3*view.t);
      const width=scale*r*(.47+.48*f+.26*k);
      ctx.fillRect(u-width/2+scale*(.21*k+.5*f*ripple),
        v+scale*f*((kind==="floating" ? 1.2 : 3.4)+1.8*r+.52*k),width,max(.9,scale*(.04+.08*(1-f))));
    }
  }
  // Short broken arcs at the waterline help seat the quay in the lake.
  ctx.strokeStyle=lake ? "#e5a1d1" : "#61c6d5";
  ctx.lineWidth=max(.7,scale*.046);
  for(let i=0;i<30;i++) {
    const r=(lake ? 15.94 : 16.21)+.46*(i%5)+.15*sin(time*1.55+i);
    const a=i*.91+.02*sin(time*.75+i);
    ctx.globalAlpha=side*(.09+.072*sin(time+i))*clamp(1-3*view.t);
    ctx.beginPath();ctx.ellipse(cx,water,r*scale,r*scale*up,0,a,a+.12+.33*abs(cos(i)));
    ctx.stroke();
  }
  ctx.restore();
}

// Project the floor finish through the same orthographic lens as the deck.
// The platform is built at the origin, with the hangar floor at Y = -3.
function hangarContact(ctx,{cx,cy,scale,c,s,side,up,t}) {
  const fade=1-clamp((t-.38)/.26);
  if(!fade) return;
  ctx.save();
  ctx.transform(c*scale,s*up*scale,-s*scale,c*up*scale,cx,cy+3*scale*side);
  ctx.globalAlpha=fade;
  // A narrow penumbra outside the foot of the circular platform.
  const shadow=ctx.createRadialGradient(0,0,14.8,0,0,19.4);
  shadow.addColorStop(0,"#01060d60");
  shadow.addColorStop(.27,"#01060d55");
  shadow.addColorStop(.57,"#01060d25");
  shadow.addColorStop(1,"#01060d00");
  ctx.fillStyle=shadow;
  ctx.beginPath();ctx.arc(0,0,19.4,0,tau);ctx.fill();
  // Each amber rim lamp throws a short, soft reflection towards the lens.
  // The lobes are in floor coordinates, so they turn with the camera.
  ctx.globalCompositeOperation="lighter";
  for(let i=0;i<8;i++) {
    const a=i*tau/8, x=sin(a), z=cos(a), facing=s*x+c*z;
    if(facing<=0) continue;
    ctx.save();
    ctx.transform(c, -s, s, c, 16.7*x+.45*s, 16.7*z+.45*c);
    ctx.scale(.34,1.65);
    const glint=ctx.createRadialGradient(0,0,0,0,0,1);
    glint.addColorStop(0,"#ffab4840");
    glint.addColorStop(.36,"#ff9b3026");
    glint.addColorStop(1,"#ff891000");
    ctx.globalAlpha=fade*facing*.52;
    ctx.fillStyle=glint;ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  ctx.restore();
}

function weld(ctx,{cx,cy,scale,c,s,side,up},time) {
  ctx.save();
  ctx.globalCompositeOperation="lighter";
  for(const sign of [-1,1]) {
    const x=sign*12.59, z=-15;
    const d=s*x+c*z;
    if(d<0) continue;
    const u=cx+scale*(x*c-z*s),v=cy+scale*(up*d-side*12.25);
    const pulse=max(0,sin(time*1.37+sign*1.7))**8;
    if(pulse<.01) continue;
    const r=scale*(1.75+.58*sin(13*time));
    const light=ctx.createRadialGradient(u,v,0,u,v,r);
    light.addColorStop(0,"#ffffff");light.addColorStop(.29,"#77ceff96");light.addColorStop(1,"#70bfff00");
    ctx.globalAlpha=pulse;
    ctx.fillStyle=light;ctx.fillRect(u-r,v-r,r*2,r*2);
    ctx.strokeStyle="#ffc369";ctx.lineWidth=max(.9,.043*scale);
    for(let i=0;i<17;i++) {
      const f=(time*1.42+.618*i)%1;
      const dx=scale*4*sin(i*1.36),dy=scale*(9*f-1.83*sin(i*.76));
      ctx.globalAlpha=pulse*(1-f);
      ctx.beginPath();ctx.moveTo(u+dx*f,v+dy*f);
      ctx.lineTo(u+dx*(f+.038),v+(dy+.34*scale)*(f+.038));ctx.stroke();
    }
  }
  ctx.restore();
}

export function paintLandscape(ctx,scene,view,time,horizon,period,map,lamps) {
  const {w,h,cx,cy,scale,side,up,c,s,t}=view;
  ctx.save();
  ctx.beginPath();ctx.rect(0,horizon+.035*h,w,h-horizon);ctx.clip();
  ctx.transform(c*scale,s*up*scale,-s*scale,c*up*scale,cx,cy+3*scale*side);
  ctx.globalAlpha=min(1,(scene==="mecha" ? .48 : .16)+3*t);
  ctx.drawImage(map,-64,-64,128,128);
  ctx.restore();
  if(scene==="mecha") hangarContact(ctx,view);
  if(t>.28) return;
  if(scene==="jelly") {
    paintOceanLife(ctx,view,time,horizon,period);
  } else if(scene==="mecha") {
    weld(ctx,view,time);
  } else {
    reflections(ctx,view,lamps,time,scene==="pagoda");
    if(scene==="clock") paintAirship(ctx,view,time,horizon,period);
  }
}

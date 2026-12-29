import { drawJellyfish } from "./lab-jellyfish.js";
import { drawWhale } from "./lab-whale.js";
import { drawTurtle } from "./lab-turtle.js";
import { drawManta } from "./lab-manta.js";

const {sin,cos,PI,abs} = Math;
const quarter = PI/2, height=.704;
const fraction=n=>n-Math.floor(n);
const hash=n=>fraction(sin(973*n+14.3)*73215.47);
const mix=(a,b,t)=>a+(b-a)*t;
const ramp=t=>Math.min(1,Math.max(0,t));
const creatures = [drawWhale,drawTurtle,drawManta,drawJellyfish];

function contour(ctx,points) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for(let i=1;i<points.length;i++) ctx.lineTo(...points[i]);
  ctx.closePath();
}
function line(ctx,points,color,width) {
  ctx.strokeStyle=color;
  ctx.lineWidth=width;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for(let i=1;i<points.length;i++) ctx.lineTo(...points[i]);
  ctx.stroke();
}

function school(ctx,time,offset) {
  // The fish encounter the same current at different times along the shoal.
  for(let i=0;i<22;i++) {
    const t=time*.05+hash(i)*.63;
    const x=2.36*fraction(t)-1.18, y=.32+.133*sin(3*x+offset+time*.39)+hash(i+37)*.136;
    const s=.019+.027*hash(i+99), tail=-s*(1.7+.36*sin(6*time+39*i));
    ctx.fillStyle=i%5 ? "#89f6ff8f" : "#ffe8aaba";
    ctx.beginPath();ctx.moveTo(x+s,y);
    ctx.quadraticCurveTo(x+s*.22,y-s*.75,x-s,y-s*.075);
    ctx.lineTo(x+tail,y-s*.55);ctx.lineTo(x+tail*.86,y);
    ctx.lineTo(x+tail,y+s*.55);ctx.lineTo(x-s,y+s*.075);
    ctx.quadraticCurveTo(x+s*.22,y+s*.6,x+s,y);
    ctx.fill();
  }
}

// Moonlight, suspended particles, and a reef below the passing silhouettes.
// The lighting direction is shared by all four panes.
function pane(ctx,time,face,angle,arrival) {
  ctx.save();
  ctx.beginPath();ctx.rect(-1,-height,2,height*2);ctx.clip();
  const water=ctx.createRadialGradient(-.26,-.8,.05,0,-.5,1.51);
  water.addColorStop(0,"#2482a4"); water.addColorStop(.32,"#11517a");
  water.addColorStop(.72,"#0b2854"); water.addColorStop(1,"#081835");
  ctx.fillStyle=water;ctx.fillRect(-1,-height,2,height*2);
  const shaft=ctx.createLinearGradient(0,-height,0,.55);
  shaft.addColorStop(0,"#8bffff17");shaft.addColorStop(1,"#2fc7ff00");
  ctx.fillStyle=shaft;
  for(let i=0;i<21;i++) {
    const u=hash(i)*2.3-1,d=.016+.17*hash(i+27);
    const dx=.16+.084*cos(time*.72+i)+.22*angle;
    contour(ctx,[[u,-height],[u+d*.4,-height],[u+d-dx,.55],[u-dx,.55]]);
    ctx.fill();
  }
  for(let j=0;j<3;j++) {
    ctx.beginPath();ctx.moveTo(-1,height);
    for(let i=0;i<=96;i++){
      const x=i/48-1;
      const y=.56+.04*j+.043*sin(6*x+2*j+face)-.194*x*x-.04*hash(i+j*124);
      ctx.lineTo(x,y);
    }
    ctx.lineTo(1,height);
    ctx.fillStyle=["#053555b0","#021f41bf","#03132cc9"][j];ctx.fill();
  }
  for(let i=0;i<106;i++){
    const x=2*fraction(i*.61803-.032*angle+.011*sin(time*.35+i))-1;
    const y=1.43*fraction(hash(i)-time*(.008+hash(i+45)*.025))-.72;
    const r=.0017+.004*hash(i+140);
    ctx.beginPath();ctx.arc(x,y,r,0,PI*2);
    ctx.fillStyle=i%6 ? "#baffff7e" : "#f3ffffdc";ctx.fill();
    if(i%13===0) {ctx.strokeStyle="#b4faff5c";ctx.lineWidth=.002;ctx.beginPath();ctx.arc(x+r,y+r,r*2.41,0,PI*2);ctx.stroke();}
  }
  school(ctx,time,face*.71);
  const dx=.038*sin(time*.48+face)+.16*sin(angle)-.068*arrival;
  const dy=.039*cos(time*.87+face);
  if(face===3) {
    drawJellyfish(ctx,{x:dx,y:dy-.11,radius:.545,time,pitch:.385,yaw:angle,roll:-.24+.08*sin(.7*time)});
  } else {
    ctx.save();ctx.translate(dx,dy-.02);ctx.scale(.897,.897);
    creatures[face](ctx,{time,turn:angle,pitch:face===2 ? .44 : 0});
    ctx.restore();
  }
  if(arrival>0) {
    ctx.save();ctx.globalAlpha=arrival;
    drawJellyfish(ctx,{x:.65+.06*cos(time),y:.65-.33*arrival+.046*sin(time),
      radius:.18,pitch:.49,yaw:.2*time,roll:.3,time:1.34*time,juvenile:true});
    ctx.restore();
  }
  const glass=ctx.createLinearGradient(-1,0,1,0);
  for(const [stop,color] of [[0,"#5ad9ff50"],[.025,"#03284740"],[.14,"#0126320e"],
    [.66,"#06204600"],[.91,"#0218371c"],[.988,"#040c2b60"],[1,"#9defff77"]]) glass.addColorStop(stop,color);
  ctx.fillStyle=glass;ctx.fillRect(-1,-height,2,height*2);
  const dark=1-cos(angle);
  ctx.fillStyle="rgba(1,12,38,"+dark*.61+")";ctx.fillRect(-1,-height,2,height*2);
  ctx.restore();
}

// The four species occupy the corners of the same pool in plan view.
function surface(ctx,time) {
  ctx.save();
  ctx.beginPath();ctx.rect(-1,-1,2,2);ctx.clip();
  const ocean=ctx.createRadialGradient(-.2,-.05,.04,0,0,1.45);
  ocean.addColorStop(0,"#148cad");ocean.addColorStop(.62,"#0d517b");ocean.addColorStop(1,"#043254");
  ctx.fillStyle=ocean;ctx.fillRect(-1,-1,2,2);
  const pose=[[-.44,-.44,.42,-.42],[.45,-.42,.406,.79],[.4,.43,.41,-.38],[-.45,.43,.32,.35]];
  for(let i=0;i<4;i++) {
    const [x,y,r,a]=pose[i];
    if(i===3) {
      drawJellyfish(ctx,{x,y,radius:r,time,pitch:quarter,yaw:.08,roll:0});
    } else {
      ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.scale(r,r);
      creatures[i](ctx,{time,pitch:1,turn:0});
      ctx.restore();
    }
  }
  // Long and short wavelets on the surface, catching the same key light.
  for(let i=0;i<174;i++){
    const x=2*hash(i)-1,y=2*hash(i+371)-1+.025*sin(i*.61+time);
    const l=.013+hash(i+342)**3*.164;
    ctx.beginPath();
    ctx.moveTo(x-l,y);
    ctx.quadraticCurveTo(x,y+.025*sin(i+time),x+l,y+.014*cos(time+i));
    ctx.strokeStyle=i%6 ? "#6ff4ff42" : "#ceffff85";
    ctx.lineWidth=.003+hash(i+114)*.008;
    ctx.stroke();
  }
  ctx.restore();
}

// Prepaint each visible plane at most once per time slice. Reuse its
// pixels throughout a camera move instead of tessellating every animal on
// every animation frame. All caches are local to a single open invitation.
function plane(ctx,textures,index,width,halfHeight,update,paint) {
  if (!textures) return paint(ctx);
  let slot=textures[index];
  if (!slot) {
    const canvas=document.createElement("canvas");
    slot=textures[index]={canvas,ctx:canvas.getContext("2d")};
  }
  const image=slot.canvas;
  if (image.width!==width || slot.update!==update) {
    if (image.width!==width) {
      image.width=width;image.height=Math.round(width*halfHeight);
    }
    const c=slot.ctx;
    c.save();
    c.translate(width*.5,image.height*.5);
    c.scale(width*.5,image.height/(2*halfHeight));
    c.lineCap=c.lineJoin="round";
    paint(c);
    c.restore();
    slot.update=update;
  }
  ctx.drawImage(image,-1,-halfHeight,2,2*halfHeight);
}

export function drawAquarium(ctx,{w,h,time,progress:t,yaw,arrival,moving},textures) {
  const angle=yaw*(1-t), elevation=mix(.213,quarter,t);
  const side=cos(elevation), depth=sin(elevation);
  const c=cos(angle),s=sin(angle), span=abs(c)+abs(s);
  const extent=height*side+span*depth;
  const half=Math.min(w/(2*span+.16),h/(2*extent+.21));
  const r=mix(half,Math.min(w,h)*.479,ramp((t-.9)*10));
  const u=w*.5,v=h*.5;
  const width=Math.min(960,Math.ceil(Math.min(w,h)/2)*2);
  ctx.save();ctx.translate(u,v);ctx.scale(r,r);
  ctx.lineJoin="round";
  const map=(x,y,z)=>[c*x-s*z,side*y+depth*(s*x+c*z)];
  const corners=[[-1,1],[1,1],[1,-1],[-1,-1]];
  const lid=corners.map(([x,z])=>map(x,-height,z));
  if (t<1) {
    const glow=ctx.createRadialGradient(0,0,.1,0,0,1.46);
    glow.addColorStop(0,"#20bde958");glow.addColorStop(.73,"#1a93fc26");glow.addColorStop(1,"#1597ff00");
    ctx.fillStyle=glow;ctx.fillRect(-1.5,-1.5,3,3);
    const foot=corners.map(([x,z])=>map(x,height+.044,z));
    contour(ctx,foot);ctx.fillStyle="#06152c";ctx.fill();
    for(let i=0;i<4;i++){
      const a=angle-i*quarter;
      if(cos(a)<.001 || side<.003) continue;
      const [mx,my]=map(sin(i*quarter),0,cos(i*quarter));
      ctx.save();
      // The tank has four actual planes. Local axes are the projection of
      // each pane's tangent and vertical, so the shared edges stay joined.
      ctx.transform(cos(a),sin(a)*depth,0,side,mx,my);
      const azimuth=Math.atan2(sin(a),cos(a));
      const stamp=moving || t>0 ? textures?.[i]?.update ?? 0
        : Math.floor(time*(cos(a)>.67 ? 22 : 5)) + (arrival ? 1e7 : 0);
      plane(ctx,textures,i,width,height,stamp,
        c=>pane(c,time,i,Math.max(-.72,Math.min(.72,azimuth)),arrival));
      const base=ctx.createLinearGradient(-1,0,1,0);
      base.addColorStop(0,"#23668b");base.addColorStop(.42,"#0a2345");base.addColorStop(.98,"#061129");base.addColorStop(1,"#265780");
      ctx.fillStyle=base;ctx.fillRect(-1,height,2,.046);
      for(const x of [-1,1]) {
        line(ctx,[[x,-height],[x,height]],"#73dfff9c",.008);
        line(ctx,[[x*.982,-height],[x*.982,height]],"#bbfaff47",.005);
      }
      line(ctx,[[-1,height],[1,height]],"#6ce9ffab",.006);
      line(ctx,[[-1,height+.04],[1,height+.04]],"#338ac4",.006);
      line(ctx,[[-1,-height+.039],[1,-height+.039]],"#baffff77",.009);
      ctx.restore();
    }
  }
  ctx.save();
  ctx.transform(c,s*depth,-s,c*depth,0,-height*side);
  plane(ctx,textures,4,width,1,0,c=>surface(c,time));
  ctx.restore();
  contour(ctx,lid);ctx.strokeStyle="#baf8ffcc";ctx.lineWidth=.008;ctx.stroke();
  ctx.restore();
}

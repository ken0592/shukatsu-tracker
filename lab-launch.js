import { buildGantry } from "./lab-gantry.js";

// One unit on the launch deck is one QR module. The pad, gantry and
// vehicle all use the same world coordinates (+Y up, +Z towards the pier).
const { sin, cos, hypot, PI, min, max, abs, sqrt, floor } = Math;
const clamp = v => max(0, min(1, v));
const smooth = t => t * t * (3 - 2 * t);
const ink = 0x182638, steel = 0x788da5, white = 0xe9edf1, orange = 0xf56723;
const amber = 0xffb446, ice = 0xb9efff;

function geometry() {
  const points = [], faces = [], lamps = [];
  function point(x, y, z) {
    points.push(x, y, z);
    return points.length - 3;
  }
  function quad(a, b, c, d, color, nx, ny, nz, unlit = false) {
    // A warm key from port, sky illumination and a cool rim from aft.
    const key = max(0, -.69 * nx + .56 * ny + .45 * nz);
    const rim = max(0, .84 * nx + .15 * ny - .52 * nz);
    const shine = 56 * max(0, -.59 * nx + .81 * nz) ** 24;
    const tone = (v, f, k, r) => unlit ? v : min(255, v * (f + key * k + rim * r) + shine);
    const red = tone(color >> 16, .32, .96, .24);
    const green = tone(color >> 8 & 255, .42, .76, .38);
    const blue = tone(color & 255, .59, .54, .57);
    // Store the upper face's exposure to the light grid with the material.
    const material = (red | 0) | green << 8 | blue << 16 | (unlit ? 0 : max(0, ny) * 255) << 24;
    faces.push(a, b, c, d, material);
  }
  function box(x, y, z, w, h, depth, color, lit) {
    const a = x-w/2, b = x+w/2, l = y-h/2, u = y+h/2, f = z+depth/2, r = z-depth/2;
    const p = point(a,l,r), q = point(a,l,f), s = point(b,l,f), t = point(b,l,r);
    const P = point(a,u,r), Q = point(a,u,f), S = point(b,u,f), T = point(b,u,r);
    quad(P,Q,S,T,color,0,1,0,lit);
    quad(q,s,S,Q,color,0,0,1,lit);
    quad(p,t,T,P,color,0,0,-1,lit);
    quad(p,q,Q,P,color,-1,0,0,lit);
    quad(t,s,S,T,color,1,0,0,lit);
  }
  function beam(x,y,z,X,Y,Z,size,color,lit) {
    const dx = X-x, dy = Y-y, dz = Z-z;
    const len = hypot(dx,dy,dz), flat = hypot(dx,dz);
    if (!flat) return box(x,(y+Y)/2,z,size,len,size,color,lit);
    const a = -dz/flat, b = dx/flat, c = -b*dy/len, d = flat/len, e = a*dy/len;
    const pts = (i,j) => {
      const u = size/2*(i*a+j*c), v = size/2*j*d, w = size/2*(i*b+j*e);
      return [point(x+u,y+v,z+w),point(X+u,Y+v,Z+w)];
    };
    const p = pts(-1,-1), q = pts(1,-1), r = pts(1,1), s = pts(-1,1);
    quad(p[0],p[1],q[1],q[0],color,-c,-d,-e,lit);
    quad(q[0],q[1],r[1],r[0],color,a,0,b,lit);
    quad(r[0],r[1],s[1],s[0],color,c,d,e,lit);
    quad(s[0],s[1],p[1],p[0],color,-a,0,-b,lit);
  }
  // Each ring carries the material of the band below it.
  function lathe(x,z,rings,n=32) {
    let prev;
    for (const [y,r,color,lit] of rings) {
      const start = points.length;
      for (let i=0; i<n; i++) {
        const t = i*2*PI/n;
        point(x+sin(t)*r,y,z+cos(t)*r);
      }
      if (prev) {
        const dy = y-prev.y, dr = prev.r-r, len = hypot(dy,dr);
        for (let i=0; i<n; i++) {
          const a = 3*i, b = 3*((i+1)%n), t = (i+.5)*2*PI/n;
          quad(prev.start+a,prev.start+b,start+b,start+a,color,
            sin(t)*dy/len,dr/len,cos(t)*dy/len,lit);
        }
      }
      prev = {start,y,r};
    }
  }
  function light(x,y,z,color,r) { lamps.push({x,y,z,color,r}); }
  const tools = {box, beam, light, lathe};
  pad(tools);
  buildGantry(tools);
  const vehicle = points.length;
  rocket(tools);
  return {xyz:new Float32Array(points), faces:new Int32Array(faces), lamps, vehicle};
}

function rocket({box,beam,lathe}) {
  const silver = 0xb9c6d4, seam = 0x607286;
  // Vacuum jacket, instrument bay, interstage and a curved payload fairing.
  lathe(0,0,[
    [3,1.95],[4.3,1.18,ink],[4.5,2.35,seam],[5.1,2.55,ink],
    [5.35,2.55,orange],[6,2.55,white],[6.16,2.56,seam],[7.8,2.55,white],
    [8,2.55,silver],[8.3,2.55,ink],[8.48,2.56,white],
    [9,2.55,orange],[15.2,2.55,0xe55b1d],[15.28,2.56,0xb9411a],
    [20.6,2.55,orange],[20.72,2.55,0xb7441c],[24,2.55,orange],
    [24.35,2.56,white],[25.8,2.56,ink],[26,2.57,silver],[26.2,2.56,ink],
    [31.2,2.55,white],[31.32,2.56,seam],[31.85,2.56,white],[32.25,2.54,orange],
    [32.56,2.55,ink],[32.9,2.55,silver],[33.9,2.96,white],[34.08,2.98,silver],
    [38.8,2.98,white],[39.9,2.89,white],[40.9,2.7,white],[42,2.3,white],
    [43.1,1.7,white],[44.2,.92,white],[44.4,.75,orange],[45,0,orange]
  ],48);
  for (const i of [-1,1]) {
    // Painted roundel and chevron on both sides of the fairing.
    const z = 2.99*i;
    for(let k=-7;k<=7;k++) {
      const s = k*.096;
      box(0,36.4+s,z,2*sqrt(.53-s*s),.102,.04,0xef382a);
    }
    for (const j of [-1,1]) {
      beam(j*.82,27.4,2.56*i,0,29.9,2.56*i,.25,ink);
      beam(j*.49,27.4,2.56*i,0,28.67,2.56*i,.15,orange);
    }
    box(1.81*i,17.1,1.81,.24,17.9,.24,white);
    box(-1.81*i,17.1,-1.81,.24,17.9,.24,white);
    // Strap-on boosters with corrugated nozzles, separation bands and feed lines.
    const x = 4.12*i;
    lathe(x,0,[
      [3,.99],[3.32,.96,seam],[4,.65,ink],[4.14,1.35,silver],[4.8,1.5,ink],
      [5.1,1.5,orange],[6.3,1.5,white],[6.45,1.505,ink],[10.5,1.5,white],
      [10.65,1.51,seam],[15.05,1.5,white],[15.2,1.51,seam],[19.55,1.5,white],
      [19.72,1.51,seam],[22.4,1.5,white],[22.9,1.5,ink],[23.5,1.5,orange],
      [24.3,1.5,white],[25,1.46,white],[26,1.21,white],[27,.79,white],[28.3,0,white]
    ],32);
    box(x+i*1.5,14.25,0,.15,18.2,.2,silver);
    box(x,14.25,-1.5,.15,18.2,.12,seam);
    for (let j=0;j<5;j++) box(x,6.95+j*.48,1.5,.45,.24,.04,ink);
  }
}

function pad({box,beam,light,lathe}) {
  box(0,-1.05,0,50.8,2.1,50.8,ink);
  box(0,-.34,0,50.94,.18,50.94,steel);
  box(0,.1,0,41,.2,41,steel);
  // Square roof terraces of the three corner stations align with the
  // locator rings. Their insets and the fourth station are real elevations.
  for (const [x,z] of [[-17,-17],[17,-17],[-17,17],[14,14]]) {
    const n = x===14 ? 5 : 7;
    box(x,1,z,n,1.6,n,ink);
    box(x,1.25,z,n+.08,.29,n+.08,amber,true);
    box(x,1.81,z,n-2,.18,n-2,white);
    box(x,2.23,z,n-4,.7,n-4,ink);
    for(const k of [-1,1]) {
      box(x+k*(n/2-.21),1.85,z,.15,.11,n-.4,steel);
      box(x,1.85,z+k*(n/2-.21),n-.4,.11,.15,steel);
    }
    light(x,2.64,z,amber,.85);
  }
  for (const k of [-1,1]) {
    for (let i=-23; i<=23; i+=2) {
      box(i,.02,23*k,1.35,.05,.16,ice,true);
      box(23*k,.02,i,.16,.05,1.35,ice,true);
    }
    for(const j of [-1,1]) {
      box(22.98*k,.28,23*j,.52,.55,.52,amber,true);
      light(23*k,.6,23*j,amber,1.3);
    }
    for(let i=-20;i<=20;i+=4) {
      box(i,-.86,25.44*k,2,.16,.13,ice,true);
      box(25.44*k,-.86,i,.13,.16,2,ice,true);
    }
    box(0,.7,k*3,13.8,1,1.05,ink);
    box(0,2.67,k*3,13.8,.58,1.05,steel);
    box(0,2.94,k*3,13.8,.14,1.06,amber,true);
    for(let i=-6;i<=6;i+=2) {
      box(i,1.7,k*3,.4,2.42,.82,ink);
      beam(i-1,.56,k*3,i+.87,2.6,k*3,.18,steel);
    }
    box(k*6.4,2.76,0,1,.68,6.8,ink);
    // Perimeter floodlight pylons.
    const x = k*18.7, z = 3.6*k;
    for(const j of [-1,1]) {
      beam(x+j*.85,.24,z,x+j*.24,14,z,.18,steel);
      beam(x,.24,z+j*.85,x,14,z+j*.24,.17,steel);
    }
    for (let j=0;j<6;j++) {
      const y = j*2.1+.6, span = .84-j*.092;
      for(const s of [-1,1]) beam(x+span*s,y,z,x-(span-.09)*s,y+2.1,z,.11,steel);
    }
    box(x,13.45,z,2.1,.85,.84,ink);
    box(x,13.52,z+.44,1.83,.49,.05,ice,true);
    light(x,13.53,z+.52,ice,2.64);
    box(x,14.7,z,.14,2,.14,steel);
    light(x,15.76,z,0xff4029,.7);
  }
  for (const z of [-9,-4,1]) {
    lathe(-11.5,z,[[.2,1.94],[.84,1.94,ink],[1.3,1.94,orange],
      [4.28,1.94,white],[5,1.73,white],[5.7,1.12,white],[6,0,white]],20);
  }
  for(let j=0;j<3;j++) {
    const z=7+j*.56;
    beam(-11.5,1+j*.2,1,-11.5,1+j*.2,z,.28,steel);
    beam(-11.5,1+j*.2,z,6,1+j*.2,z,.28,j===0?orange:steel);
    beam(6,1+j*.2,z,6,1+j*.2,3,.28,steel);
  }
  for (let i=0;i<8;i++) {
    box(-8.75+i*2,.65,-14,1.62,.9,5.2,ink);
    box(-8.75+i*2,1.15,-14,1.44,.12,4.62,steel);
  }
}

export function camera(w, h, yaw, t, lift) {
  const pitch = .225+(PI/2-.225)*t;
  const up = sin(pitch), side = cos(pitch);
  const heading = yaw+.31*(1-smooth(t));
  const c = cos(heading), s = sin(heading), span = abs(c)+abs(s);
  const near = 25.5*span*up+2.1*side;
  // Frame the far edge and the nose together as their projected heights cross.
  const nose = (45+lift)*side, far = 25.5*span*up;
  const tower = 40*side+up*(-9*s+6*c+.3*span);
  const cap = (nose+tower+hypot(nose-tower,2*side))/2;
  const top = (cap+far+hypot(cap-far,2.8*side))/2;
  const scale = min(w/(51*span+2.2),h/(top+near+2.2+4*side));
  return {w,h,c,s,up,side,scale,cx:w/2,cy:h/2+(top-near)*scale/2,t,lift};
}

function project(mesh, frame, view) {
  const {c,s,up,side,scale,cx,cy,lift} = view;
  const {xyz,vehicle,faces} = mesh, p = frame.vertices;
  for (let i=0; i<xyz.length; i+=3) {
    const x=xyz[i], y=xyz[i+1]+(i>=vehicle ? lift : 0), z=xyz[i+2];
    const d=s*x+c*z;
    p[i]=cx+scale*(c*x-s*z);
    p[i+1]=cy+scale*(up*d-side*y);
    p[i+2]=side*d+up*y;
  }
  frame.z.fill(-Infinity);
  for(let i=0; i<faces.length; i+=5) {
    const a=faces[i], b=faces[i+1], c=faces[i+2], d=faces[i+3], material=faces[i+4];
    triangle(frame,a,b,c,material);
    triangle(frame,a,c,d,material);
  }
}

// Scan convert the triangles at pixel centres. Depth is kept in world units
// so that the deck pattern runs across curved, overlapping objects too.
function triangle({vertices:p,w,h,z,colors},a,b,c,material) {
  if(p[a+1]>p[b+1]) { const k=a; a=b; b=k; }
  if(p[b+1]>p[c+1]) { const k=b; b=c; c=k; }
  if(p[a+1]>p[b+1]) { const k=a; a=b; b=k; }
  const ax=p[a], ay=p[a+1], az=p[a+2];
  const bx=p[b]-ax, by=p[b+1]-ay, bz=p[b+2]-az;
  const dx=p[c]-ax, dy=p[c+1]-ay, dz=p[c+2]-az;
  const det=bx*dy-dx*by;
  if (abs(det)<1e-7) return;
  const left=dx/dy, upper=by ? bx/by : 0, lower=dy>by ? (dx-bx)/(dy-by) : 0;
  const slope=(bz*dy-dz*by)/det;
  const end=min(h,Math.ceil(p[c+1]-.5));
  for(let y=max(0,Math.ceil(ay-.5)); y<end; y++) {
    const t=y+.5-ay, x1=ax+left*t, x2=ax+(t<by ? upper*t : bx+lower*(t-by));
    const start=max(0,Math.ceil(min(x1,x2)-.5)), stop=min(w,Math.ceil(max(x1,x2)-.5));
    let distance=az+dz*t/dy+slope*(start+.5-x1);
    for(let j=y*w+start, last=y*w+stop; j<last; j++,distance+=slope) {
      if(distance>z[j]) { z[j]=distance; colors[j]=material; }
    }
  }
}

// The pattern is anchored to the XZ coordinates of the *visible surface*.
// At zenith the Y axis projects to a point. Every surface in a column then
// occupies exactly the same module, including the nose of the rocket.
function illuminate(frame,view,grid) {
  const {z,colors,image} = frame;
  const {w,h,c,s,scale,cx,cy,up,side,t} = view;
  const pixels=image.data;
  const contrast=smooth(t), sharpen=smooth(clamp((t-.68)/.32));
  for(let y=0,k=0; y<h; y++) {
    const v=(y+.5-cy)/scale;
    for(let x=0; x<w; x++, k++) {
      const distance=z[k], index=k*4;
      if(distance===-Infinity) { pixels[index+3]=0; continue; }
      const u=(x+.5-cx)/scale, d=up*v+side*distance;
      const i=c*u+s*d+20.5, j=c*d-s*u+20.5;
      const col=floor(i), row=floor(j);
      const inside=col>=0 && row>=0 && col<41 && row<41;
      const dark=inside && grid[row][col];
      const surface=colors[k], sky=(surface>>>24)/255, height=distance*up-v*side;
      const edge=inside && (i-col<.058 || j-row<.058);
      const roof=sky*(height<.31 ? .54 : .36);
      const reflect=inside ? roof+(1-roof)*contrast : .08+.92*contrast;
      const base=(1-reflect)*(edge ? 1-.43*sky : 1);
      const value=dark ? 0 : 1;
      const r=dark ? 4 : 252, g=dark ? 15 : 254, b=dark ? 29 : 255;
      const cool=reflect*(1-sharpen);
      pixels[index]=(surface&255)*base+reflect*r-cool*value*89;
      pixels[index+1]=(surface>>8&255)*base+reflect*g-cool*value*30;
      pixels[index+2]=(surface>>16&255)*base+reflect*b+cool*(1-value)*12;
      pixels[index+3]=255;
    }
  }
}

export function renderPad(mesh,frame,view,grid) {
  project(mesh,frame,view);
  illuminate(frame,view,grid);
}

export function buildPad() {
  const mesh=geometry();
  return {
    mesh,
    frame(w,h,image) {
      return {w,h,image,vertices:new Float32Array(mesh.xyz.length),
        z:new Float32Array(w*h), colors:new Int32Array(w*h)};
    }
  };
}

// Cache rasterized hardware between camera moves. Only beacon lights,
// condensation and exhaust are animated when the camera is parked.
export function drawLaunch(ctx,{w:width,h:height,time,progress,yaw,arrival,grid,animating},cache) {
  // Keep the CPU rasterizer responsive on dense displays. Restore native
  // backing resolution at rest, including the final scan-ready frame.
  const factor=animating ? min(1,680/max(width,height)) : 1;
  const w=Math.round(width*factor), h=Math.round(height*factor);
  if(!cache.pad) {
    cache.pad=buildPad();
    cache.canvas=document.createElement("canvas");
    cache.ctx=cache.canvas.getContext("2d");
  }
  const {pad,canvas} = cache;
  if(!cache.frame || canvas.width!==w || canvas.height!==h) {
    canvas.width=w; canvas.height=h;
    cache.frame=pad.frame(w,h,cache.ctx.createImageData(w,h));
    cache.view=null;
  }
  const lift=arrival*arrival*9.5;
  const view=camera(w,h,yaw,progress,lift);
  const {cx,cy,scale,s,c,up,side}=view;
  if(cache.grid!==grid || cache.yaw!==yaw || cache.view?.t!==progress || cache.view?.lift!==lift) {
    renderPad(pad.mesh,cache.frame,view,grid);
    cache.view=view; cache.grid=grid; cache.yaw=yaw;
    cache.ctx.putImageData(cache.frame.image,0,0);
  }
  ctx.drawImage(canvas,0,0,width,height);
  if(progress===1) return;
  const visible=(1-progress)**2;
  function glow(u,v,r,color,a) {
    const g=ctx.createRadialGradient(u,v,0,u,v,r);
    const hex="#"+color.toString(16).padStart(6,"0");
    g.addColorStop(0,"#fff"); g.addColorStop(.12,hex); g.addColorStop(.38,hex+"48"); g.addColorStop(1,hex+"00");
    ctx.fillStyle=g; ctx.globalAlpha=visible*a;
    ctx.fillRect(u-r,v-r,2*r,2*r);
  }
  ctx.save();
  ctx.scale(width/w,height/h);
  ctx.globalCompositeOperation="lighter";
  for(const {x,y,z,color,r} of pad.mesh.lamps) {
    const d=s*x+c*z, u=cx+scale*(c*x-s*z), v=cy+scale*(up*d-side*y);
    if(cache.frame.z[floor(v)*w+floor(u)]>side*d+up*y+1.2) continue;
    const green=color>>8&255;
    glow(u,v,r*scale,color,green<80 ? .22+.78*max(0,cos(4*time+x))**4 : .89);
  }
  const burn=clamp(arrival*6);
  if(burn>0) {
    for(const x of [-4.12,0,4.12]) {
      const u=cx+scale*x*c, v=cy+scale*(up*s*x-side*(3+lift));
      const length=scale*(4+lift)*side*burn;
      const jet=ctx.createLinearGradient(u,v,u,v+length);
      jet.addColorStop(0,"#cbfaff"); jet.addColorStop(.23,"#fffdac");
      jet.addColorStop(.63,"#ff691d"); jet.addColorStop(1,"#ff531000");
      ctx.fillStyle=jet; ctx.globalAlpha=visible*burn;
      ctx.beginPath(); ctx.moveTo(u-scale,v); ctx.lineTo(u+scale,v);
      ctx.lineTo(u+scale*2.3,v+length); ctx.lineTo(u-scale*2.3,v+length); ctx.fill();
      glow(u,v+scale,scale*(4+.31*sin(33*time+x)),0xff8f32,burn);
    }
  }
  // Chilled vapour drifts away from the fill port. On liftoff the
  // condensate spreads along the flame trench in both directions.
  for(let i=0; i<28; i++) {
    const f=(time*.23+i*.618)%1;
    const u=cx+scale*((burn ? (i%2 ? -1:1) : -1)*(2+f*(6+12*burn)));
    const v=cy-scale*side*(burn ? 2+3*sin(3*f+i) : 25.3-4*f+sin(i+5*f));
    glow(u,v,scale*(.7+f*(2.9+burn*6)),burn ? 0xffbd8e : 0xc4eaff,
      (.062+.26*burn)*sin(PI*f));
  }
  ctx.restore();
}

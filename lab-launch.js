import { buildPort } from "./lab-port.js";
import { buildPolar } from "./lab-polar.js";
import { buildMesa } from "./lab-mesa.js";
import { buildLunar } from "./lab-lunar.js";
import { buildGantry } from "./lab-gantry.js";

// +Y points up, +Z faces the pier. The launch stand is fixed scenery.
// Only fixed, upward-facing parts of the vehicle carry code modules.
const { sin, cos, hypot, PI, min, max, abs, floor, sqrt } = Math;
const clamp = v => max(0, min(1, v));
const mix = (a,b,t) => a+(b-a)*t;
const smooth = t => t * t * (3 - 2 * t);
const ink = 0x182638, steel = 0x788da5, white = 0xe9edf1, orange = 0xf56723;
const unit = .3, booster = 16.5*unit;
const half = 20, border = 5;
const amber = 0xffb446, ice = 0xb9efff;

// The 41 x 41 cells are painted on the rocket itself. Each cell gets one
// flat color even if several different parts of the model share that cell.
// The quiet border uses exactly the same light paint as the empty cells.
function qrPaint(paper, start, end, center) {
  // The rasterizer writes RGBA byte order through a Uint32Array.
  const packed = rgb => 0xff000000 | (rgb & 255) << 16 | (rgb & 0xff00) | rgb >>> 16;
  const ink=new Uint32Array(41*41);
  const gradient=Uint32Array.from({length:121},(_,i)=>{
    const channel=shift=>Math.round(mix(start>>shift & 255,end>>shift & 255,i/120));
    return packed(channel(16)<<16 | channel(8)<<8 | channel(0));
  });
  for(let y=0;y<41;y++) for(let x=0;x<41;x++) {
    // Accent the three 3 x 3 centers without touching their rings or gaps.
    const left=abs(x-3)<=1, top=abs(y-3)<=1;
    const eye=left && (top || abs(y-37)<=1) || top && abs(x-37)<=1;
    ink[y*41+x]=eye ? packed(center) : gradient[x+2*y];
  }
  return {paper:packed(paper),ink};
}

// The flight hardware and every QR address are common to all four sites.
const stations = {
  harbor: { build:buildPort, trim:orange, mid:0xe55b1d, seam:0xb9411a, emblem:0xef382a,
    qr:qrPaint(0xfff9ec,0x101d4d,0x005486,0x8c380a) },
  polar:  { build:buildPolar, trim:0x09b894, mid:0x038493, seam:0x106778, emblem:0x019993,
    qr:qrPaint(0xedfff9,0x072844,0x005e53,0x005e60) },
  mesa:   { build:buildMesa, trim:0xc42821, mid:0xb82624, seam:0x851d24, emblem:0xd73018,
    qr:qrPaint(0xfff3e4,0x4e142c,0x952f0d,0x902207) },
  lunar:  { build:buildLunar, trim:0xeeb64d, mid:0x254578, seam:0x1b2949, emblem:0x376bd0,
    qr:qrPaint(0xf3f4ff,0x141b4a,0x503da3,0x204c96) }
};

function geometry(site) {
  const paint=stations[site];
  const cold=site==="polar", warm=site==="mesa", vacuum=site==="lunar";
  let painting=false;
  const points = [], faces = [], lamps = [];
  function point(x, y, z) {
    points.push(x, y, z);
    return points.length - 3;
  }
  function quad(a, b, c, d, color, nx, ny, nz, unlit = false) {
    if(painting && site!=="harbor") {
      if(color===orange) color=paint.trim;
      else if(color===0xe55b1d) color=paint.mid;
      else if(color===0xb9411a || color===0xb7441c) color=paint.seam;
      else if(color===0xef382a) color=paint.emblem;
    }
    // A warm key from port, sky illumination and a cool rim from aft.
    const key = max(0, -.69 * nx + .56 * ny + .45 * nz);
    const rim = max(0, .84 * nx + .15 * ny - .52 * nz);
    const shine = 56 * max(0, -.59 * nx + .81 * nz) ** 24;
    const tone = (v, f, k, r) => unlit ? v : min(255, v * (f + key * k + rim * r) + shine);
    const red = tone(color >> 16, warm ? .48 : vacuum ? .21 : .32, cold ? .71 : .96, warm ? .75 : .24);
    const green = tone(color >> 8 & 255, cold ? .51 : vacuum ? .27 : .42, .76, cold ? .65 : .38);
    const blue = tone(color & 255, warm ? .41 : vacuum ? .4 : .59, warm ? .39 : .54, .57);
    const material = (red | 0) | green << 8 | blue << 16 | 0xff000000;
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
  function light(x,y,z,color,r,kind) { lamps.push({x,y,z,color,r,kind}); }
  // Assign a QR address to the actual triangles at construction time.
  // Painted metal has a negative packed colour, while tile addresses are
  // nonnegative. No texture projection or new geometry during the orbit.
  function tile(i,j) {
    return max(abs(i),abs(j))>half ? paint.qr.paper : (j+half)*41+i+half;
  }
  function plate(x,z,y,poly) {
    const a=point(poly[0][0],y,poly[0][1]);
    let b=point(poly[1][0],y,poly[1][1]);
    const address=tile(x,z);
    for(let k=2;k<poly.length;k++) {
      const c=point(poly[k][0],y,poly[k][1]);
      faces.push(a,b,c,c,address);
      b=c;
    }
  }
  // Clip a horizontal ledge to the module boundaries. This keeps circular
  // fairings round even where one square crosses several concentric rings.
  function trim(poly,axis,edge,dir) {
    const out=[];
    let a=poly.at(-1);
    for(const b of poly) {
      const inside=(b[axis]-edge)*dir>=0;
      if(inside!==((a[axis]-edge)*dir>=0)) {
        const k=(edge-a[axis])/(b[axis]-a[axis]);
        out.push([a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k]);
      }
      if(inside) out.push(b);
      a=b;
    }
    return out;
  }
  function ledge(poly,y) {
    const x=poly.map(v=>v[0]/unit+.5), z=poly.map(v=>v[1]/unit+.5);
    const right=floor(max(...x)), end=floor(max(...z));
    for(let i=floor(min(...x));i<=right;i++) {
      const strip=trim(trim(poly,0,(i-.5)*unit,1),0,(i+.5)*unit,-1);
      if(strip.length<3) continue;
      for(let j=floor(min(...z));j<=end;j++) {
        const part=trim(trim(strip,1,(j-.5)*unit,1),1,(j+.5)*unit,-1);
        if(part.length>=3) plate(i,j,y,part);
      }
    }
  }
  function fairing(x,z,radius,y,height,levels,n) {
    const rim=(a,r)=>[x+sin(a)*r,z+cos(a)*r];
    for(let level=0;level<levels;level++) {
      const r=radius*(1-level/levels), inner=radius*(1-(level+1)/levels);
      const low=y+height*sqrt(max(0,1-r/radius));
      const top=y+height*sqrt(max(0,1-inner/radius));
      const color=level>=levels*.79 ? orange : level===1 ? 0xbfcfe1 : white;
      for(let k=0;k<n;k++) {
        const a=k*2*PI/n, b=(k+1)*2*PI/n;
        const p=rim(a,r), q=rim(b,r);
        quad(point(p[0],low,p[1]),point(q[0],low,q[1]),point(q[0],top,q[1]),point(p[0],top,p[1]),
          color,sin((a+b)/2),0,cos((a+b)/2));
        ledge([p,q,rim(b,inner),rim(a,inner)],top);
      }
    }
  }
  const tools={box,beam,light,lathe};
  pad(tools);
  // Keep the gantry and access bridges outside the footprint of the vehicle.
  const start=points.length, firstLamp=lamps.length;
  buildGantry(tools);
  for(let i=start;i<points.length;i+=3) points[i]+=5.6;
  for(let i=firstLamp;i<lamps.length;i++) lamps[i].x+=5.6;
  // The vehicle is floodlit, the ground support is in shadow.
  for(let i=4;i<faces.length;i+=5) {
    const rgb=faces[i];
    faces[i]=0xff000000 | ((rgb&0xfefefe)>>>1);
  }
  // The exterior of the floating platform catches light from its service bays.
  for(let i=0;i<48;i++) {
    const a=i*PI/24, x=sin(a), z=cos(a);
    const r=18.01;
    const width=i%4===0 ? .68 : .29;
    beam(x*r-width*z,-.92,z*r+width*x,x*r+width*z,-.92,z*r-width*x,.12,
      i%4===0 ? 0xffb15d : 0x6394b7,true);
    if(i%4===0) light(x*r,-.92,z*r,0xffb663,.67);
  }
  paint.build(tools);
  painting=true;
  const vehicle=points.length;
  const firstFace=faces.length;
  rocket({...tools,fairing});
  stabilizers({plate,quad,point});
  return {xyz:new Float32Array(points),faces:new Int32Array(faces),vehicle,firstFace,lamps,qr:paint.qr};
}

function pad({box,beam,light,lathe}) {
  // Circular catwalk, hazard stripes and runway lights. No QR surface.
  lathe(0,0,[[-3.14,16.5],[-2.25,16.5,ink],[-2.1,17.4,steel],[-1.5,18,steel],[-.4,18,ink],[-.24,18,amber,true],
    [0,18,ink],[0,17.1,steel],[0,12,0x3b5067],[.02,11.7,orange],
    [.02,10.5,ink],[.02,10.35,white],[.02,0,0x374351]],80);
  for (let i=0;i<48;i++) {
    const a=i*PI/24, x=sin(a), z=cos(a);
    beam(17.33*x,.09,17.33*z,17.87*x,.09,17.87*z,.15,i%4?ice:amber,true);
    if(i%6===0) light(17.64*x,.23,17.64*z,ice,.94);
    beam(11.92*x,.06,11.92*z,12.67*x,.06,12.67*z,.14,0xfbb546);
  }
  for(const k of [-1,1]) {
    box(0,.7,k*3,15,1,1.05,ink);
    box(0,2.67,k*3,15,.58,1.05,steel);
    box(0,2.94,k*3,15,.14,1.06,amber,true);
    for(let i=-6;i<=6;i+=2) {
      box(i,1.7,k*3,.4,2.42,.82,ink);
      beam(i-1,.56,k*3,i+.87,2.6,k*3,.18,steel);
    }
    box(k*7,2.76,0,1,.68,6.8,ink);
    // Perimeter floodlight pylons.
    const x = k*16.3, z = 5.6*k;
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
  // Tank bands, inspection hatches and a common feed manifold.
  for (const z of [-9,-4,1]) {
    lathe(-11.5,z,[[.2,1.94],[.84,1.94,ink],[1.3,1.94,orange],
      [1.54,1.94,white],[1.64,1.95,steel],[3.76,1.95,white],[3.87,1.96,steel],
      [4.28,1.94,white],[5,1.73,white],[5.7,1.12,white],[6,0,white]],20);
    box(-11.5,6.03,z,.66,.21,.66,ink);
    box(-11.5,6.19,z,.48,.12,.48,orange);
    beam(-11.5,6.2,z,-13.81,6.2,z,.16,steel);
    beam(-13.81,6.2,z,-13.81,.48,z,.16,orange);
    for(let j=0;j<7;j++) box(-11.5,1.5+.51*j,z+1.95,.57,.07,.13,steel);
    for(const d of [-1,1]) box(-11.5+.28*d,3.06,z+1.94,.06,3.38,.09,ink);
    light(-11.5,6.26,z,0xff5025,.39);
  }
  for(let k=-2;k<=2;k++) {
    // Cable ducts and warning paint at the edge of the service road.
    for(const d of [-1,1]) {
      const z=d*14.32;
      box(k*2.05,.06,z,1.68,.08,.06,steel);
      beam(k*2.05-.46,.055,z-.5,k*2.05+.46,.055,z-1.27,.14,k===0 ? white : amber);
    }
  }
  for(let j=0;j<3;j++) {
    const z=7+j*.56;
    beam(-11.5,1+j*.2,1,-11.5,1+j*.2,z,.28,steel);
    beam(-11.5,1+j*.2,z,6,1+j*.2,z,.28,j===0?orange:steel);
    beam(6,1+j*.2,z,6,1+j*.2,3,.28,steel);
  }
}

const phase = (t,a,b) => smooth(clamp((t-a)/(b-a)));

function rocket({box,beam,lathe,fairing}) {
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
    [38.2,2.98,white]
  ],48);
  fairing(0,0,3.08,38.2,6.8,23,48);
  for (const i of [-1,1]) {
    // Painted roundel and chevron on both sides of the fairing.
    const z = 2.972*i;
    for(let k=-7;k<=7;k++) {
      const s = k*.096;
      box(0,36.4+s,z,2*sqrt(.50-s*s),.102,.031,0xef382a);
    }
    for (const j of [-1,1]) {
      beam(j*.82,27.4,2.56*i,0,29.9,2.56*i,.25,ink);
      beam(j*.49,27.4,2.56*i,0,28.67,2.56*i,.15,orange);
    }
    box(1.81*i,17.1,1.81,.24,17.9,.24,white);
    box(-1.81*i,17.1,-1.81,.24,17.9,.24,white);
    // Strap-on boosters with corrugated nozzles, separation bands and feed lines.
    for (const j of [-1,1]) {
      const x = booster*i, bz = booster*j;
      lathe(x,bz,[
        [3,.99],[3.32,.96,seam],[4,.65,ink],[4.14,1.35,silver],[4.8,1.5,ink],
        [5.1,1.5,orange],[6.3,1.5,white],[6.45,1.505,ink],[10.5,1.5,white],
        [10.65,1.51,seam],[15.05,1.5,white],[15.2,1.51,seam],[19.55,1.5,white],
        [19.72,1.51,seam],[22.4,1.5,white],[22.9,1.5,ink],[23.5,1.5,orange],
        [24.3,1.5,white]
      ],32);
      fairing(x,bz,1.55,24.3,4.6,12,32);
      box(x,17,bz+j*1.5,.17,11,.08,silver);
      for(let k=0;k<5;k++) box(x,17.1+k*.48,bz+1.5*j,.42,.23,.035,ink);
      for(const height of [8,19.7,22.8]) {
        beam(1.75*i,height,1.75*j,x,height,bz,.44,steel);
        beam(1.75*i,height+1.1,1.75*j,x,height,bz,.18,silver);
      }
    }
  }
}


// The sloping banks of stabilizers bridge the space between the core
// and the four strap-on boosters. Cold white outer vanes form the margin.
// Panels hidden inside a fairing are omitted, including its entire centre.
function stabilizers({plate,quad,point}) {
  const limit=half+border;
  function level(i,j) {
    const x=abs(i), z=abs(j), u=max(x,z), v=min(x,z);
    if(u>limit) return 0;
    if(hypot(x+.5,z+.5)*unit<3.065 ||
        hypot(abs(x-16.5)+.5,abs(z-16.5)+.5)*unit<1.53) return 0;
    if(u-v<=2 && v>=6 && u<=15) return 24.1-(u-8)*.067;
    // Four pairs of flared tail fins. The narrow central vanes reach
    // higher up the fuselage, the shorter ones surround the four engines.
    if(v>=12) return 8.1+1.35*(25-u)+.23*(v-12);
    const ridge=v<=1 ? 4.3 : v<=4 ? 1.1 : v<=8 ? 0 : 1.6;
    return 4.7+(25-u)*(.72+ridge*.12);
  }
  for(let i=-limit;i<=limit;i++) for(let j=-limit;j<=limit;j++) {
    const y=level(i,j);
    if(!y) continue;
    const x=i*unit,z=j*unit,d=unit/2;
    plate(i,j,y,[[x-d,z-d],[x+d,z-d],[x+d,z+d],[x-d,z+d]]);
    for(const [sx,sz] of [[0,1],[0,-1],[1,0],[-1,0]]) {
      const other=level(i+sx,j+sz);
      if(y<=other) continue;
      const low=max(y-1.35,other || y-.23);
      const x0=x+(sx+sz)*d,z0=z+(sz-sx)*d,x1=x+(sx-sz)*d,z1=z+(sz+sx)*d;
      const edge=max(abs(i),abs(j));
      const rib=min(abs(i),abs(j));
      const color=edge===25 || edge===19 ? orange :
        rib<=1 || rib>=9 && rib<12 ? steel : edge%6===0 ? ink : 0xaec0ce;
      quad(point(x0,y,z0),point(x0,low,z0),point(x1,low,z1),point(x1,y,z1),color,sx,0,sz);
    }
  }
}

// One rigid orthographic orbit, with progressively finer pitch control near
// the zenith. Neither panel positions nor paint colours depend on the view.
export function camera(w,h,yaw,t,lift=0) {
  const pitch=PI/2-(PI/2-.117)*(1-t)**2;
  const heading=yaw+.116*(1-smooth(t));
  const c=cos(heading),s=sin(heading),up=sin(pitch),side=cos(pitch);
  const span=abs(c)+abs(s);
  const footprint=unit*53.2*span;
  // Leave room for the lighthouse and antenna in narrow portrait windows.
  // This extra framing tapers away before the overhead reading angle.
  const spanX=max(footprint+24*side,52.5*side);
  const scale=min(w/spanX,h/(footprint*up+(52+lift)*side));
  const target=24-3*side+lift*(1-.5*side);
  return {w,h,c,s,up,side,scale,cx:w/2,cy:h/2+target*side*scale,t,lift};
}

function project(mesh,frame,view) {
  const {scale,cx,cy,side,up,s,c,lift}=view;
  const {xyz,vehicle}=mesh, p=frame.vertices;
  for(let k=0;k<xyz.length;k+=3) {
    const x=xyz[k], y=xyz[k+1]+(k>=vehicle ? lift : 0), z=xyz[k+2];
    const depth=s*x+c*z;
    p[k]=cx+scale*(c*x-s*z);
    p[k+1]=cy+scale*(up*depth-side*y);
    p[k+2]=side*depth+up*y;
  }
}

// Scan convert at pixel centres using one depth buffer for the entire scene.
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

export function renderPad(mesh,frame,view,grid) {
  frame.z.fill(-Infinity);
  frame.colors.fill(0);
  project(mesh,frame,view);
  const {faces}=mesh;
  // Dim the launch site as the camera approaches the reading angle.
  const shade=phase(view.t,.38,.94)*.88;
  for(let i=0;i<faces.length;i+=5) {
    const a=faces[i],b=faces[i+1],c=faces[i+2],d=faces[i+3],paint=faces[i+4];
    let color=paint<0 ? paint : grid[floor(paint/41)][paint%41] ? mesh.qr.ink[paint] : mesh.qr.paper;
    if(shade && a<mesh.vehicle) {
      const red=mix(color&255,4,shade), green=mix(color>>8&255,12,shade), blue=mix(color>>16&255,27,shade);
      color=0xff000000 | blue<<16 | green<<8 | red;
    }
    triangle(frame,a,b,c,color);
    if(c!==d) triangle(frame,a,c,d,color);
  }
}

export function buildPad(site="harbor") {
  const mesh=geometry(site);
  return {
    mesh,
    frame(w,h,image) {
      return {w,h,image,vertices:new Float32Array(mesh.xyz.length),
        z:new Float32Array(w*h),colors:new Uint32Array(image.data.buffer)};
    }
  };
}

// Cache rasterized hardware between camera moves. Only beacon lights,
// condensation and exhaust are animated when the camera is parked.
export function drawLaunch(ctx,{w:width,h:height,time,progress,yaw,arrival,grid,animating,coast,site="harbor"},cache) {
  // Keep the CPU rasterizer responsive on dense displays. Restore native
  // backing resolution at rest, including the final scan-ready frame.
  const factor=animating ? min(1,760/max(width,height)) : 1;
  const w=Math.round(width*factor), h=Math.round(height*factor);
  if(!cache.pad || cache.site!==site) {
    cache.site=site;
    cache.pad=buildPad(site);
    cache.frame=null;
  }
  if(!cache.canvas) {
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
  if(cache.grid!==grid || cache.yaw!==yaw || cache.view?.t!==progress || cache.view?.lift!==lift) {
    const view=camera(w,h,yaw,progress,lift);
    renderPad(pad.mesh,cache.frame,view,grid);
    cache.view=view; cache.grid=grid; cache.yaw=yaw;
    cache.ctx.putImageData(cache.frame.image,0,0);
  }
  const {cx,cy,scale,s,c,up,side}=cache.view;
  if(coast) {
    ctx.save();
    ctx.scale(width/w,height/h);
    coast.paint(ctx,cache.view,time,pad.mesh.lamps,pad.mesh);
    ctx.restore();
  }
  ctx.drawImage(canvas,0,0,width,height);
  if(progress>=.43) return;
  const visible=1-phase(progress,.06,.43);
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
    if(u<0 || v<0 || u>=w || v>=h || cache.frame.z[floor(v)*w+floor(u)]>side*d+up*y+1.2) continue;
    const green=color>>8&255;
    glow(u,v,r*scale,color,green<80 ? .22+.78*max(0,cos(4*time+x))**4 : .89);
  }
  const burn=clamp(arrival*6);
  if(burn>0) {
    for(const [x,z] of [[0,0],[-booster,-booster],[booster,-booster],[-booster,booster],[booster,booster]]) {
      const u=cx+scale*(x*c-z*s), v=cy+scale*(up*(s*x+c*z)-side*(3+lift));
      const length=scale*(4+lift)*side*burn;
      const jet=ctx.createLinearGradient(u,v,u,v+length);
      jet.addColorStop(0,"#cbfaff"); jet.addColorStop(.23,"#fffdac");
      jet.addColorStop(.63,"#ff691d"); jet.addColorStop(1,"#ff531000");
      const r=(x ? .82:1.4)*scale;
      ctx.fillStyle=jet; ctx.globalAlpha=visible*burn;
      ctx.beginPath(); ctx.moveTo(u-r,v); ctx.lineTo(u+r,v);
      ctx.lineTo(u+r*.42,v+length); ctx.lineTo(u-r*.42,v+length); ctx.fill();
      glow(u,v+scale,r*(3+.31*sin(33*time+x)),0xff8f32,burn);
    }
  }
  // Chilled vapour drifts away from the fill port. On liftoff the
  // condensate spreads along the flame trench in both directions.
  if(site==="lunar") { ctx.restore(); return; }
  for(let i=0; i<28; i++) {
    const f=(time*.23+i*.618)%1;
    const u=cx+scale*((burn ? (i%2 ? -1:1) : -1)*(2+f*(6+12*burn)));
    const v=cy-scale*side*(burn ? 2+3*sin(3*f+i) : 25.3-4*f+sin(i+5*f));
    glow(u,v,scale*(.7+f*(2.9+burn*6)),burn ? 0xffbd8e : 0xc4eaff,
      (.062+.26*burn)*sin(PI*f));
  }
  ctx.restore();
}

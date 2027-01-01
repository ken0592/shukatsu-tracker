import { prepareMetal, shadeMetal } from "./lab-metal.js";
import { prepareInlay, inlay, loadArtwork, castRelief, drawBorder } from "./lab-inlay.js";
import { buildPort } from "./lab-port.js";
import { buildPolar } from "./lab-polar.js";
import { buildMesa } from "./lab-mesa.js";
import { buildLunar } from "./lab-lunar.js";
import { buildGantry } from "./lab-gantry.js";
import { buildRocket } from "./lab-rockets.js";
import { createLaunchGL } from "./lab-launch-gl.js";
import { buildPagoda, pagodaGarden } from "./lab-pagoda.js";
import { buildClock, clockQuay } from "./lab-clock.js";
import { buildMecha, mechaBay, metalFinish, exhaustTrails } from "./lab-mecha.js";
import { buildJelly, coralLagoon } from "./lab-jelly.js";

// +Y points up, +Z faces the viewer. Only the central model carries the code.
const { sin, cos, hypot, PI, min, max, abs, floor, sqrt } = Math;
const clamp = v => max(0, min(1, v));
const mix = (a,b,t) => a+(b-a)*t;
const smooth = t => t * t * (3 - 2 * t);
const ink = 0x182638, steel = 0x788da5, white = 0xe9edf1, orange = 0xf56723;
const unit = .3;
const half = 20, border = 5;
const amber = 0xffb446, ice = 0xb9efff;

// Base colours for all 41 x 41 cells, including the matte finder marks.
// The inlay adds relief within each light or dark range at reading angles.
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

// All scenes share the same module spacing, even on tiered or curved surfaces.
const stations = {
  harbor: { build:buildPort, plume:["#fffdac","#ff691d",0xff8f32],
    qr:qrPaint(0xfff9ec,0x101d4d,0x005486,0x8c380a) },
  polar:  { build:buildPolar, plume:["#d9fffe","#00ccff",0x40f5ff],
    qr:qrPaint(0xedfff9,0x072844,0x005e53,0x005e60) },
  mesa:   { build:buildMesa, plume:["#ffef8c","#ff4912",0xff7419],
    qr:qrPaint(0xfff3e4,0x4e142c,0x952f0d,0x902207) },
  lunar:  { build:buildLunar, plume:["#d0edff","#8571ff",0x788bff],
    qr:qrPaint(0xf3f4ff,0x141b4a,0x503da3,0x204c96) },
  pagoda: { build:pagodaGarden, model:buildPagoda, height:31.2,
    qr:qrPaint(0xfff5f5,0x491335,0x8a2141,0x941c13) },
  clock: { build:clockQuay, model:buildClock, height:33.2,
    qr:qrPaint(0xfff7e5,0x102b3a,0x075650,0x703c08) },
  mecha: { build:mechaBay, model:buildMecha, height:32.8,
    qr:qrPaint(0xf1fff7,0x102337,0x105062,0x9e200d) },
  jelly: { build:coralLagoon, model:buildJelly, height:25,
    qr:qrPaint(0xf9f5ff,0x291859,0x633088,0x004f78) }
};

function geometry(site) {
  const paint=stations[site];
  const rig=site==="mecha" ? [] : null;
  const normals=rig ? [] : null;
  const cold=site==="polar" || site==="jelly", warm=site==="mesa" || site==="pagoda", vacuum=site==="lunar";
  const points = [], faces = [], lamps = [];
  let mapped=false;
  function point(x, y, z) {
    points.push(x, y, z);
    return points.length - 3;
  }
  function quad(a, b, c, d, color, nx, ny, nz, unlit = false, ceramic = false, curved = false) {
    if(rig) {
      const k=unlit ? 0 : 127;
      normals.push(Math.round(k*nx),Math.round(k*ny),Math.round(k*nz),curved && !unlit ? 1 : 0);
    }
    // A warm key from port, sky illumination and a cool rim from aft.
    const key = max(0, -.69 * nx + .56 * ny + .45 * nz);
    const rim = max(0, .84 * nx + .15 * ny - .52 * nz);
    const shine = (rig ? 14 : 56) * max(0, -.59 * nx + .81 * nz) ** 24;
    // Light from the hangar's overhead strips falls off inside the limbs.
    // Lanterns under a tiled eave and light filtering through water have
    // a different vertical falloff. Emissive elements keep their own hue.
    const y=(points[a+1]+points[c+1])*.5;
    const falloff=rig ? (.78+.18*clamp(y*.05)+.14*ny) :
      site==="jelly" ? .64+.42*clamp(y*.053) :
      paint.model ? .76+.19*clamp(y*.058)+.1*ny : 1;
    // Moving panels are lit in world space after the joint transform.
    const tone = (v, f, k, r) => unlit || (rig && mapped) ? v : min(255, v * (f + key * k + rim * r)*falloff + shine);
    const red = tone(color >> 16, warm ? .48 : vacuum ? .21 : .32, cold ? .71 : .96, warm ? .75 : .24);
    const green = tone(color >> 8 & 255, cold ? .51 : vacuum ? .27 : .42, .76, cold ? .65 : .38);
    const blue = tone(color & 255, warm ? .41 : vacuum ? .4 : .59, warm ? .39 : .54, .57);
    const material = (red | 0) | green << 8 | blue << 16 | 0xff000000;
    // Keep vertical facades in their original enamel. Mark all surfaces
    // with an X/Z footprint for world-space ink, including narrow bevels.
    // This avoids splitting thousands of roof tiles into smaller triangles.
    // Only upper surfaces of the packed machine carry ink. The engines
    // are modelled in their own 0..4 range, outside the painted region.
    if(mapped && (!rig || (ny!==-1 && max(points[a+1],points[b+1],points[c+1],points[d+1])>=9))) {
      const area=(i,j)=>(points[i]-points[a])*(points[j+2]-points[a+2])-
        (points[j]-points[a])*(points[i+2]-points[a+2]);
      if(abs(area(b,c))+abs(area(c,d))>1e-10) {
        // The low five bits identify the moving part, the upper three
        // its finish. 1 denotes the stationary model. 255 is bare metal.
        if(rig && rig.length>30) throw new RangeError("Too many joints for a packed paint tag");
        const finish=rig ? metalFinish((points[a]+points[c])*.5,y,
          (points[a+2]+points[c+2])*.5,ny,unlit,ceramic) : 0;
        const tag=rig ? (rig.length+1) | finish<<5 : 1;
        faces.push(a,b,c,d,(material & 0xffffff) | tag<<24);
        return;
      }
    }
    faces.push(a, b, c, d, material);
  }
  function box(x, y, z, w, h, depth, color, lit, ceramic) {
    const a = x-w/2, b = x+w/2, l = y-h/2, u = y+h/2, f = z+depth/2, r = z-depth/2;
    const p = point(a,l,r), q = point(a,l,f), s = point(b,l,f), t = point(b,l,r);
    const P = point(a,u,r), Q = point(a,u,f), S = point(b,u,f), T = point(b,u,r);
    quad(P,Q,S,T,color,0,1,0,lit,ceramic);
    // The undersides of the machine's castings face the camera in flight.
    if(mapped && rig) quad(p,t,s,q,color,0,-1,0,lit);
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
  // The clipped treads store a cell address instead of their material.
  // Keep their original enamel by face offset until the inlay is baked.
  const coatings=paint.model ? null : new Map();
  function plate(x,z,y,poly,rgb=white) {
    const enamel=0xff000000 | (rgb&255)<<16 | rgb&0xff00 | rgb>>>16;
    const a=point(poly[0][0],y,poly[0][1]);
    let b=point(poly[1][0],y,poly[1][1]);
    const address=tile(x,z);
    for(let k=2;k<poly.length;k++) {
      const c=point(poly[k][0],y,poly[k][1]);
      coatings.set(faces.length,enamel);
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
  function ledge(poly,y,rgb) {
    const x=poly.map(v=>v[0]/unit+.5), z=poly.map(v=>v[1]/unit+.5);
    const right=floor(max(...x)), end=floor(max(...z));
    for(let i=floor(min(...x));i<=right;i++) {
      const strip=trim(trim(poly,0,(i-.5)*unit,1),0,(i+.5)*unit,-1);
      if(strip.length<3) continue;
      for(let j=floor(min(...z));j<=end;j++) {
        const part=trim(trim(strip,1,(j-.5)*unit,1),1,(j+.5)*unit,-1);
        if(part.length>=3) plate(i,j,y,part,rgb);
      }
    }
  }
  function fairing(x,z,radius,y,height,levels,n,curve=sqrt,paintBand) {
    const rim=(a,r)=>[x+sin(a)*r,z+cos(a)*r];
    for(let level=0;level<levels;level++) {
      const r=radius*(1-level/levels), inner=radius*(1-(level+1)/levels);
      const low=y+height*curve(level/levels);
      const top=y+height*curve((level+1)/levels);
      const color=paintBand ? paintBand(level/levels) :
        level>=levels*.79 ? orange : level===1 ? 0xbfcfe1 : white;
      for(let k=0;k<n;k++) {
        const a=k*2*PI/n, b=(k+1)*2*PI/n;
        const p=rim(a,r), q=rim(b,r);
        quad(point(p[0],low,p[1]),point(q[0],low,q[1]),point(q[0],top,q[1]),point(p[0],top,p[1]),
          color,sin((a+b)/2),0,cos((a+b)/2));
        ledge([p,q,rim(b,inner),rim(a,inner)],top,color);
      }
    }
  }
  // Rigid components share one local coordinate system. The dock remains
  // on joint zero. Only this machine pays for a joint index or a pose.
  function part(pose) {
    rig.push({start:points.length,firstLamp:lamps.length,pose});
  }
  const tools={box,beam,light,lathe,point,quad,part};
  if(paint.model) {
    paint.build(tools);
    const vehicle=points.length, firstFace=faces.length;
    mapped=true;
    paint.model(tools);
    if(rig) {
      rig.normals=new Int8Array(normals);
      rig.joints=new Uint8Array(points.length/3);
      for(let j=0;j<rig.length;j++) {
        rig.joints.fill(j+1,rig[j].start/3,(rig[j+1]?.start ?? points.length)/3);
        for(let i=rig[j].firstLamp;i<(rig[j+1]?.firstLamp ?? lamps.length);i++) lamps[i].joint=j+1;
      }
      rig.transforms=new Float32Array(16*(rig.length+1));
      rig.transforms.set([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
      rig.update=t=>{
        if(rig.t!==t || rig.lastJetTurn!==rig.jetTurn) {
          for(let j=0;j<rig.length;j++) rig[j].pose(t,rig.transforms,16*(j+1),rig.jetTurn);
          rig.t=t;
          rig.lastJetTurn=rig.jetTurn;
        }
        return rig.transforms;
      };
    }
    return {xyz:new Float32Array(points),faces:new Int32Array(faces),vehicle,firstFace,
      lamps,qr:paint.qr,engines:[],mapped:true,rig};
  }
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
  const vehicle=points.length;
  const firstFace=faces.length;
  const engines=buildRocket(site,{...tools,fairing,plate,ledge},unit,half+border);
  return {xyz:new Float32Array(points),faces:new Int32Array(faces),vehicle,firstFace,lamps,qr:paint.qr,engines,coatings};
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
// Round the change between width- and height-limited framing. The end
// points remain exact, including the five-module margin overhead.
const softMax=(a,b,r)=>max(a,b)+(r ? max(0,r-abs(a-b))**2/(4*r) : 0);

// One rigid orthographic orbit, with progressively finer pitch control near
// the zenith. Match the lens to the subject while keeping the final QR size.
export function camera(w,h,yaw,t,lift=0,site="harbor",illustrated=false) {
  const folding=site==="mecha";
  // Pull back to follow the departing jets, then move towards the closed
  // machine for a three-quarter view before climbing to the reading angle.
  const orbit=folding ? phase(t,.018,.161)*(1-phase(t,.468,.65)) : 0;
  const pitch=folding ? .117+.59*phase(t,.105,.69)+(PI/2-.707)*phase(t,.67,1) :
    PI/2-(PI/2-.117)*(1-t)*(1-.87*t);
  const facing=site==="pagoda" || site==="clock" ? .36 : folding ? -.095 : .116;
  // Start nearly head-on so all four swept wings are visible, then
  // move around the shoulders while the wing roots retract.
  const heading=yaw+(folding ?
    (mix(facing,.235,phase(t,.018,.22))+.55*phase(t,.11,.56))*
    (1-.32*phase(t,.59,.744)-.68*phase(t,.71,1)) : facing*(1-smooth(t)));
  const c=cos(heading),s=sin(heading),up=sin(pitch),side=cos(pitch);
  // Keep the lens fixed during side-on rotation. Once aloft, smoothly
  // frame the square silhouette as it aligns with the viewport.
  const span=mix(Math.SQRT2,abs(c)+abs(s),phase(t,.14,.86));
  // Gradually align both edges of every module with physical pixels.
  // Leave the original framing on tiny canvases or where snapping would
  // noticeably shrink the code. Never crop the five-module quiet zone.
  // Make space for the surrounding illustration as the lens rises.
  const print=illustrated ? phase(t,folding ? .70 : .49,.98) : 0;
  const field=illustrated ? 69 : 53.2;
  const size=min(w,h), ideal=size/field;
  const modulePixels=min(Math.round(ideal),floor(size/(illustrated ? 67 : 51)));
  const snap=modulePixels>=3 && abs(modulePixels-ideal)<=ideal*.08 ? phase(t,.44,1) : 0;
  const finalField=snap ? mix(field,size/modulePixels,snap) : field;
  const footprint=unit*(illustrated ? mix(53.2,finalField,print) : finalField)*span;
  const center=n=>n/2+snap*((n+modulePixels)%2)*.5;
  // Leave room for the lighthouse and antenna in narrow portrait windows.
  // This extra framing tapers away before the overhead reading angle.
  const height=folding ? mix(stations[site].height,15.6,phase(t,.25,.62)) : stations[site].height;
  const framing=folding ? phase(t,.39,.61) : 0;
  const spanX=folding ? softMax(footprint+(7-3*framing)*side,(37-11*framing)*side,4*side) :
    height ? softMax(footprint+9*side,35*side,4*side) :
    softMax(footprint+24*side,52.5*side,4*side);
  const spanY=footprint*up+((height ? height+10-5*framing : 52)+lift)*side;
  const scale=h/softMax(mix(spanX,63,orbit)*h/w,mix(spanY,64,orbit),3.2*(1-t));
  const target=(folding ? mix(height/2+(.14*framing-.5)*side,24.1-6.3*phase(t,.38,.53),orbit) :
    height ? height/2-1.25*side : 24-3*side)+lift*(1-.5*side);
  // A large finder centre can fill a scanner's entire local threshold
  // window. Limit internal glare at that scale. Use display pitch here
  // so a lower resolution motion frame has the same finish as the scan.
  const cellPixels=scale*unit;
  const focus=(clamp((cellPixels-10)/2)+2*clamp((cellPixels-13)/8))/3;
  return {w,h,c,s,up,side,scale,focus,cx:center(w),cy:center(h)+target*side*scale,t,lift,facing};
}

function project(mesh,frame,view) {
  const {scale,cx,cy,side,up,s,c,lift}=view;
  const {xyz,vehicle,rig}=mesh, p=frame.vertices;
  const m=rig?.update(view.t);
  for(let k=0;k<xyz.length;k+=3) {
    let x=xyz[k], y=xyz[k+1]+(k>=vehicle ? lift : 0), z=xyz[k+2];
    if(rig && k>=vehicle) {
      const a=x,b=y,d=z,i=rig.joints[k/3]*16;
      x=m[i]*a+m[i+4]*b+m[i+8]*d+m[i+12];
      y=m[i+1]*a+m[i+5]*b+m[i+9]*d+m[i+13];
      z=m[i+2]*a+m[i+6]*b+m[i+10]*d+m[i+14];
    }
    const depth=s*x+c*z;
    p[k]=cx+scale*(c*x-s*z);
    p[k+1]=cy+scale*(up*depth-side*y);
    p[k+2]=side*depth+up*y;
  }
}

// Scan convert at pixel centres using one depth buffer for the entire scene.
function triangle(p,w,h,z,colors,a,b,c,material) {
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

// Invert the orthographic projection at the nearest visible surface. This
// matches the GPU's interpolated X/Z coordinates, even across separate
// buildings. Grazing light shows the underlying material through the ink.
function mapInk(mesh,{w,colors,z},{cx,cy,s,c,scale,up,side,t,focus},grid) {
  const {rig,mapped}=mesh;
  const strength=mapped ? inkStrength(t,rig) : 1;
  // The robot is rearranging in flight. Its final colour map only
  // takes over as it locks together. All other surfaces stay in place.
  const finishMix=rig ? 1-phase(side,.18,.82) : 1;
  const cast=mesh.atlas.art && castRelief(mesh.atlas.art,grid);
  const enamel=rig ? mix(.97,.598,phase(up,.118,.252)) : 0;
  const inv=1/scale;
  // All joints are rigid. To find the ink under the moving part, undo
  // its translation and dot the hit point with its two local axes.
  const m=rig && t<1 ? rig.transforms : null;
  for(let p=0;p<colors.length;p++) {
    const paint=colors[p];
    const tag=paint>>>24;
    if(!tag || tag===255) continue;
    const u=(p%w+.5-cx)*inv;
    const v=(floor(p/w)+.5-cy)*inv;
    const d=v*up+z[p]*side;
    let x=c*u+s*d, zz=c*d-s*u;
    if(m && tag>1) {
      const k=((tag&31)-1)*16, X=x-m[k+12], Y=z[p]*up-v*side-m[k+13], Z=zz-m[k+14];
      x=m[k]*X+m[k+1]*Y+m[k+2]*Z;
      zz=m[k+8]*X+m[k+9]*Y+m[k+10]*Z;
    }
    const a=x/unit+20.5,b=zz/unit+20.5;
    const color=inlay(mesh,grid,a,b,paint,z[p]*up-v*side,finishMix,side,focus,cast);
    let weight=strength;
    if(rig && t<1 && tag>>5) {
      const inside=a>=0 && a<41 && b>=0 && b<41;
      const finish=tag>>5;
      const reflectance=finish===7 ? .976 : finish===6 ? enamel : finish*.127;
      weight=1-side*(inside ? reflectance : .97);
    }
    if(weight===1) colors[p]=color;
    else colors[p]=0xff000000 | (mix(paint&255,color&255,weight)|0) |
      mix(paint>>8&255,color>>8&255,weight)<<8 | mix(paint>>16&255,color>>16&255,weight)<<16;
  }
}

const inkStrength=(t,rig)=>rig ? 1 : .06+.94*phase(t,.08,.71);

export function renderPad(mesh,frame,view,grid) {
  frame.z.fill(-Infinity);
  frame.colors.fill(0);
  project(mesh,frame,view);
  const {faces}=mesh;
  const metal=!!mesh.rig;
  // Dim the launch site as the camera approaches the reading angle.
  const shade=phase(view.t,.38,.94)*.88;
  for(let i=0;i<faces.length;i+=5) {
    const a=faces[i],b=faces[i+1],c=faces[i+2],d=faces[i+3],paint=faces[i+4];
    let color=paint;
    if(!metal && shade && a<mesh.vehicle) {
      const red=mix(color&255,4,shade), green=mix(color>>8&255,12,shade), blue=mix(color>>16&255,27,shade);
      color=0xff000000 | blue<<16 | green<<8 | red;
    }
    // The depth buffer and color buffer share the winning facet. Preserve
    // its joint tag through shading and clipping for the inverse mapping.
    const tag=paint>>>24;
    if(tag && tag!==255) color=(color & 0xffffff) | tag<<24;
    // The rocket already has clipped horizontal tiles. Mark those
    // surfaces (including the quiet margin) for the same finish pass.
    if(!mesh.mapped && a>=mesh.vehicle && (tag===0 || paint===mesh.qr.paper)) color=0x01ffffff;
    const id=metal ? i/5+1 : color;
    triangle(frame.vertices,frame.w,frame.h,frame.z,frame.colors,a,b,c,id);
    // The high bit in the temporary face buffer identifies the second
    // triangle for interpolating curved normals at the visible pixels.
    if(c!==d) triangle(frame.vertices,frame.w,frame.h,frame.z,frame.colors,a,c,d,metal ? id|0x80000000 : id);
  }
  if(metal) shadeMetal(mesh,frame,view,shade);
  mapInk(mesh,frame,view,grid);
}

export function buildPad(site="harbor") {
  const mesh=geometry(site);
  if(mesh.rig) prepareMetal(mesh,project,triangle);
  mesh.atlas=prepareInlay(mesh,site,project,triangle,unit);
  if(mesh.coatings) mesh.coatings=null;
  return {
    mesh,
    frame(w,h,image) {
      return {w,h,image,vertices:new Float32Array(mesh.xyz.length),
        z:new Float32Array(w*h),colors:new Uint32Array(image.data.buffer)};
    }
  };
}

// Don't resize the display canvas during a gesture. Only the software
// fallback uses a smaller working surface, and only while moving.
export function drawLaunch(ctx,{w:width,h:height,time,progress,yaw,arrival,grid,animating,coast,site="harbor"},cache) {
  if(!cache.pad || cache.site!==site) {
    cache.gpu?.destroy();
    cache.site=site;
    cache.pad=buildPad(site);
    loadArtwork(cache,site);
    cache.gpu=createLaunchGL(cache.pad.mesh,()=>{
      cache.gpu=null;
      cache.view=null;
      cache.request?.();
    });
    cache.frame=cache.view=null;
  }
  const {pad}=cache;
  // End on the unfiltered, pixel-centred projection of the very same mesh.
  const scanning=progress===1 && !animating;
  const budget=pad.mesh.rig ? 510 : 700;
  const factor=animating && !cache.gpu ? min(1,budget/max(width,height)) : 1;
  const w=Math.round(width*factor), h=Math.round(height*factor);
  const lift=pad.mesh.mapped ? 0 : arrival*arrival*9.5;
  const visible=site==="mecha" ? 1-phase(progress,.49,.65) : 1-phase(progress,.06,.43);
  if(cache.grid!==grid || cache.yaw!==yaw || cache.view?.t!==progress || cache.view?.lift!==lift ||
      cache.view?.w!==w || cache.view?.h!==h || cache.scanning!==scanning) {
    // Frame against the display, including the module alignment. The
    // software renderer may temporarily draw at a lower resolution.
    const view=camera(width,height,yaw,progress,lift,site,!!pad.mesh.atlas.art);
    if(pad.mesh.rig) {
      // Swivel through the hover position if a tap or a drag reverses
      // the flight. A stationary camera orbit must leave the jets alone.
      const delta=(cache.view?.t ?? progress)-progress;
      const rig=pad.mesh.rig;
      rig.jetTurn=clamp((rig.jetTurn ?? 0)+delta*16);
    }
    if(factor<1) {
      view.w=w; view.h=h;
      view.cx*=w/width; view.cy*=h/height;
      view.scale*=factor;
    }
    if(cache.gpu && !scanning) {
      if(!cache.gpu.draw(view,grid,phase(progress,.38,.94)*.88,visible,inkStrength(progress,pad.mesh.rig))) {
        cache.gpu.destroy();
        cache.gpu=null;
      }
    }
    if(cache.gpu && !scanning) {
      // Discard the scan pixels as soon as we leave the overhead view.
      if(cache.scanning && cache.frame) {
        cache.frame.colors.fill(0);
        cache.ctx.clearRect(0,0,cache.canvas.width,cache.canvas.height);
      }
    } else {
      if(!cache.canvas) {
        cache.canvas=document.createElement("canvas");
        cache.ctx=cache.canvas.getContext("2d");
      }
      if(!cache.frame || cache.canvas.width!==w || cache.canvas.height!==h) {
        cache.canvas.width=w; cache.canvas.height=h;
        cache.frame=pad.frame(w,h,cache.ctx.createImageData(w,h));
      }
      renderPad(pad.mesh,cache.frame,view,grid);
      cache.ctx.putImageData(cache.frame.image,0,0);
    }
    cache.view=view; cache.grid=grid; cache.yaw=yaw; cache.scanning=scanning;
  }
  const {cx,cy,scale,s,c,up,side}=cache.view;
  if(coast) {
    ctx.save();
    ctx.scale(width/w,height/h);
    coast.paint(ctx,cache.view,time,pad.mesh.lamps,pad.mesh);
    if(site==="mecha" && progress>.025 && progress<.64)
      exhaustTrails(ctx,cache.view,pad.mesh.rig);
    ctx.restore();
  }
  ctx.drawImage(cache.gpu && !scanning ? cache.gpu.canvas : cache.canvas,0,0,width,height);
  if(pad.mesh.atlas.art) {
    ctx.save();
    ctx.scale(width/w,height/h);
    drawBorder(ctx,pad.mesh.atlas.art,cache.view);
    ctx.restore();
  }
  if(!visible) return;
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
  if(!cache.gpu) for(const lamp of pad.mesh.lamps) {
    let {x,y,z}=lamp;
    const {color,r,joint}=lamp;
    if(joint) {
      const m=pad.mesh.rig.transforms,i=joint*16;
      x=m[i]*lamp.x+m[i+4]*lamp.y+m[i+8]*lamp.z+m[i+12];
      y=m[i+1]*lamp.x+m[i+5]*lamp.y+m[i+9]*lamp.z+m[i+13];
      z=m[i+2]*lamp.x+m[i+6]*lamp.y+m[i+10]*lamp.z+m[i+14];
    }
    const d=s*x+c*z, u=cx+scale*(c*x-s*z), v=cy+scale*(up*d-side*y);
    if(u<0 || v<0 || u>=w || v>=h || cache.frame.z[floor(v)*w+floor(u)]>side*d+up*y+1.2) continue;
    const green=color>>8&255;
    glow(u,v,r*scale,color,green<80 ? .22+.78*max(0,cos(4*time+x))**4 : .89);
  }
  if(pad.mesh.mapped) {
    welcomeEffects(ctx,cache.view,site,time,arrival,visible,glow);
    ctx.restore();
    return;
  }
  const burn=clamp(arrival*6);
  if(burn>0) {
    const [core,flame,halo]=stations[site].plume;
    for(const [x,z,radius] of pad.mesh.engines) {
      const u=cx+scale*(x*c-z*s), v=cy+scale*(up*(s*x+c*z)-side*(3+lift));
      const length=scale*(4+lift)*side*burn*(.78+radius*.14+.04*sin(28*time+x+z));
      const jet=ctx.createLinearGradient(u,v,u,v+length);
      jet.addColorStop(0,"#cbfaff"); jet.addColorStop(.23,core);
      jet.addColorStop(.63,flame); jet.addColorStop(1,flame+"00");
      const r=radius*scale;
      ctx.fillStyle=jet; ctx.globalAlpha=visible*burn;
      ctx.beginPath(); ctx.moveTo(u-r,v); ctx.lineTo(u+r,v);
      ctx.lineTo(u+r*.42,v+length); ctx.lineTo(u-r*.42,v+length); ctx.fill();
      glow(u,v+scale,r*(3+.31*sin(33*time+x)),halo,burn);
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


// Keep the miniature fixed and project its lights through the same lens.
// Nothing in this layer is painted while the code is being read.
function welcomeEffects(ctx,view,site,time,arrival,visible,glow) {
  const {cx,cy,scale,s,c,up,side}=view;
  const screen=(x,y,z)=>[cx+scale*(c*x-s*z),cy+scale*(up*(s*x+c*z)-side*y)];
  const wave=sin(PI*arrival);
  if(site==="mecha") {
    const front=clamp((c-.36)*3);
    const energy=arrival*front*(1-phase(view.t,0,.11));
    glow(...screen(0,28.03,3.37),scale*2.7,0x21caff,(1-phase(view.t,0,.11))*(.12*front+energy*.8));
    glow(...screen(0,22.44,3.93),scale*(2.5+wave*2),0x33ffce,energy*(.86+.11*cos(time*3)));
    if(wave>0) {
      const [x,y]=screen(0,1+27*arrival,0);
      ctx.globalAlpha=visible*wave*.78;
      ctx.strokeStyle="#67ffdc";ctx.lineWidth=scale*.1;
      ctx.beginPath();ctx.ellipse(x,y,7.9*scale,7.9*scale*up,0,0,2*PI);ctx.stroke();
      for(let i=-5;i<=5;i++) glow(x+i*scale,y+up*6*scale,scale*1.75,0x3dffcb,.13*wave);
    }
  } else if(site==="clock") {
    const x=cx,y=cy-22.15*scale*side;
    glow(x,y,scale*(5+wave*4),0xffad38,.19*arrival+.47*wave);
    ctx.strokeStyle="#ffde91";
    for(let j=0;j<3;j++) {
      const f=clamp(arrival*1.42-.21*j);
      if(!f || f===1) continue;
      const r=scale*(2.8+12*f);
      ctx.lineWidth=scale*.07;ctx.globalAlpha=visible*sin(PI*f)*.64;
      ctx.beginPath();ctx.arc(x,y,r,0,2*PI);ctx.stroke();
      for(let k=0;k<12;k++) {
        const a=k*PI/6+j*.24;
        glow(x+r*sin(a),y+r*cos(a),scale*.86,0xffcb64,.81*sin(PI*f));
      }
    }
  } else if(site==="pagoda") {
    ctx.globalCompositeOperation="source-over";
    for(let i=0;i<84;i++) {
      const t=(i*.618+time*(.053+.011*(i%5)))%1;
      const a=i*1.47+time*.27;
      const x=cx+scale*(36*(i*37%83/83-.5)+5*sin(4*t+i)+6*wave);
      const y=cy-scale*side*(1-t)*(i<24 ? 9 : 33);
      ctx.globalAlpha=visible*(i<24 ? .74 : arrival)*sin(PI*t);
      ctx.fillStyle=i%3 ? "#ffd3d9" : "#ff93a5";
      ctx.beginPath();
      ctx.ellipse(x,y,.21*scale,(.035+.072*abs(sin(a*5)))*scale,a,0,2*PI);ctx.fill();
    }
  } else if(site==="jelly") {
    glow(...screen(-2,18,-2),scale*(7+wave*3),0x4fe9ff,.12+.06*sin(2*time)+.45*wave);
    for(let i=0;i<68;i++) {
      const t=(i*.618+time*(.049+.008*(i%6)))%1;
      const x=cx+scale*(sin(i*4.51)*(6+t*10)+.76*sin(7*t+i));
      const y=cy-scale*side*(26*t);
      const r=scale*(.05+.038*(i%8));
      const opacity=sin(t*PI)*(i<19 ? .51 : .92*arrival);
      ctx.globalAlpha=visible*opacity;ctx.strokeStyle=i%3 ? "#62cfff" : "#ebaaff";
      ctx.lineWidth=Math.max(.65,scale*.038);
      ctx.beginPath();ctx.arc(x,y,r,0,2*PI);ctx.stroke();
      glow(x-.4*r,y-.46*r,r*1.3,0x96fcff,opacity);
    }
  }
}

import { buildGantry } from "./lab-gantry.js";

// +Y points up, +Z faces the pier. The launch stand is fixed scenery.
// Only the three curved rocket shells carry code modules.
const { sin, cos, hypot, PI, min, max, abs, floor } = Math;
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
  function light(x,y,z,color,r) { lamps.push({x,y,z,color,r}); }
  const tools = {box, beam, light, lathe};
  pad(tools);
  buildGantry(tools);
  return {xyz:new Float32Array(points), faces:new Int32Array(faces), lamps};
}

function pad({box,beam,light,lathe}) {
  // Circular catwalk, hazard stripes and runway lights. No QR surface.
  lathe(0,0,[[-2.1,17.4],[-1.5,18,steel],[-.4,18,ink],[-.24,18,amber,true],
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
    const x = k*15.3, z = 3.6*k;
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
}

const mix = (a,b,t) => a+(b-a)*t;
const phase = (t,a,b) => smooth(clamp((t-a)/(b-a)));

// The unfolded skin is 51 by 51, including five white modules on each side.
// Each booster wraps fourteen columns, with the remaining 23 on the core.
// The seam at the back of each cylinder becomes an edge of its strip.
const sections = [
  {first:0, count:14, side:-1, height:27.5},
  {first:14, count:23, side:0, height:42},
  {first:37, count:14, side:1, height:27.5}
];
const coreRings = [[0,0],[1,.89],[3,2.05],[5,2.81],[6,3.04],[8,3.19],[13,3.19],
  [14,2.79],[15,2.79],[16,2.83],[17,2.78],[23,2.78],[24,2.86],[25,2.84],
  [26,2.79],[43,2.79],[44,2.83],[46,2.8],[47,2.68],[48,2.6],[49,1.28],[51,2.05]];
const boosterRings = [[0,0],[2,.75],[4,1.29],[6,1.55],[8,1.68],[10,1.68],
  [11,1.69],[12,1.68],[44,1.68],[46,1.62],[47,1.58],[48,.82],[51,1.16]];
function radius(rings,row) {
  for(let k=1;k<rings.length;k++) {
    const [end,b]=rings[k], [start,a]=rings[k-1];
    if(row<=end) return mix(a,b,(row-start)/(end-start));
  }
}

function paint(side,row,u) {
  if(side) {
    if(row<1 || row===10 || row===45) return orange;
    if(row===11 || row===44 || row===46 || row>=48) return ink;
    if(row===18 || row===27 || row===36 || row===47) return steel;
    if(row>36 && row<43 && abs(u)<.5 && row%2===0) return ink;
    if(row>=12 && row<44 && abs(u-side*3.5)<.18) return steel;
    return white;
  }
  if(row<1 || row===15 || row===25 || (row>=26 && row<44) || row===46) return orange;
  if(row===16 || row===23 || row===24 || row===44 || row===48 || row>=49) return ink;
  if(row===13 || row===22 || row===47) return 0xa9bacc;
  return white;
}

// Subdivide curved surfaces for the fairing, paint and metallic highlights.
// Every sub-face retains the address of its parent module throughout flight.
function skin() {
  const shells=[];
  let offset=0;
  for(const section of sections) {
    const {count,side,first}=section;
    const rings=side ? boosterRings : coreRings;
    const columns=[], rows=[];
    for(let i=0;i<count;i++) {
      const n=side ? 2 : abs(i+.5-count/2)<2 ? 6 : 2;
      for(let k=0;k<n;k++) columns.push(i+k/n-count/2);
    }
    columns.push(count/2);
    for(let j=0;j<51;j++) {
      const n=!side && (j>=8 && j<=11 || j>=17 && j<=21) ? 5 : 1;
      for(let k=0;k<n;k++) rows.push(j+k/n);
    }
    rows.push(51);
    const radii=rows.map(j=>radius(rings,j));
    const bands=[];
    for(let j=0;j<rows.length-1;j++) {
      const v=(rows[j]+rows[j+1])/2, row=floor(v);
      const slope=(radii[j+1]-radii[j])*51/(section.height*(rows[j+1]-rows[j]));
      const faces=[];
      for(let i=0;i<columns.length-1;i++) {
        const u=(columns[i]+columns[i+1])/2;
        const col=first+floor(count/2+u);
        let color=paint(side,row,u);
        if(!side) {
          if((u/.99)**2+((v-10)/1.07)**2<1) color=0xe23125;
          if(v>=17.6 && v<21.2) {
            if(abs(abs(u)-(v-17.6)*.29)<.18) color=ink;
            else if(abs(u)<(v-19.1)*.19) color=orange;
          }
          if(row>23 && row<45 && abs(abs(u)-3)<.3) color=0xd8e0df;
        }
        const code=col>=5 && col<46 && row>=5 && row<46;
        faces.push({x:col-5, y:row-5, code, color, a:2*PI*u/count});
      }
      bands.push({faces,slope});
    }
    shells.push({...section,offset,columns,rows,radii,bands});
    offset+=columns.length*rows.length*3;
  }
  return {shells,size:offset};
}

export function camera(w,h,yaw,t,lift=0) {
  // Follow the vehicle out of its cradle. The coast and tower leave the
  // frame before the wings swing down, even on a wide phone in landscape.
  const rise=phase(t,0,.43), drop=84*rise;
  const angle=.18+phase(t,.28,1)*(PI/2-.18);
  // Ease around the stack during separation to keep the three barrels
  // visible from each of the four starting angles.
  const orbit=phase(t,.1,.47)*(1-phase(t,.62,.96));
  const heading=yaw+.27*(1-smooth(t))+orbit*(.53*cos(yaw)-.87*sin(yaw)-.47);
  const c=cos(heading), s=sin(heading), up=sin(angle), side=cos(angle);
  const tilt=phase(t,.39,.99)*PI/2;
  const offset=(3.15+lift*.5)*(1-rise);
  const scale=min(w/41,h/(56+lift));
  return {w,h,c,s,up,side,scale,cx:w/2,cy:h/2-offset*scale,t,lift,drop,
    roll:sin(tilt), upright:cos(tilt),offset};
}

function projectStand(mesh,frame,view) {
  if(view.t>=.43) return;
  const {c,s,up,side,scale,cx,cy,lift,drop}=view;
  const {xyz,faces}=mesh, p=frame.vertices;
  for(let i=0;i<xyz.length;i+=3) {
    const x=xyz[i], y=xyz[i+1]-24-lift-drop, z=xyz[i+2];
    const d=s*x+c*z;
    p[i]=cx+scale*(c*x-s*z);
    p[i+1]=cy+scale*(up*d-side*y);
    p[i+2]=side*d+up*y;
  }
  for(let i=0;i<faces.length;i+=5) {
    const a=faces[i], b=faces[i+1], c=faces[i+2], d=faces[i+3], material=faces[i+4];
    triangle(frame,a,b,c,material);
    triangle(frame,a,c,d,material);
  }
}

function boosterOffset(t) {
  return 4.52+15.9*phase(t,.16,.62)-1.92*phase(t,.69,.977);
}

// Open each tube along the rear seam, preserving the arc length of each
// ring as its curvature falls to zero. The tips extend last. The end rings
// and outboard edges supply the quiet zone, not a plane behind the model.
function unfold(mesh,frame,view) {
  const {t,c,s,up,side,roll,upright,w,h}=view;
  const p=frame.skin;
  let mx=0,my=0;
  for (const section of mesh.shells) {
    const {offset,columns,rows,radii,count,side:wing,height}=section;
    const axis=wing*boosterOffset(t);
    const extend=phase(t,wing ? .30:.44,.91);
    const centerY=(height/2-21)*(1-extend);
    const length=mix(height,51,extend);
    let k=offset;
    for (let j=0;j<rows.length;j++) {
      const row=rows[j], r=radii[j];
      const open=phase(t,(wing ? .26:.34)+row*.0025,.84+row*.002);
      const curve=2*PI*(1-open)/count;
      const width=mix(2*PI*r/count,1,open);
      const along=centerY+(25.5-row)*length/51;
      for (const u of columns) {
        const phi=curve*u;
        const x=axis+width*(curve<1e-7 ? u : sin(phi)/curve);
        const curl=curve<1e-7 ? 0 : (cos(phi)-1)/curve;
        const front=r*(1-open)+width*curl;
        const y=along*upright+front*roll, z=front*upright-along*roll;
        const d=x*s+z*c, a=x*c-z*s, b=up*d-side*y;
        p[k++]=a; p[k++]=b; p[k++]=side*d+up*y;
        mx=max(mx,abs(a)); my=max(my,abs(b));
      }
    }
  }
  const follow=phase(t,.18,.66);
  const spanX=max(mx*2+2.2,41-12*follow);
  const spanY=max(my*2+2.2,mix(56+view.lift,49,follow));
  view.scale=min(w/spanX,h/spanY);
  view.cy=h/2-view.offset*view.scale;
  for(let i=0;i<p.length;i+=3) {
    p[i]=view.cx+view.scale*p[i];
    p[i+1]=view.cy+view.scale*p[i+1];
  }
}

function hullMaterial(color,angle,slope,dark,strength) {
  const nx=sin(angle), nz=cos(angle);
  const key=max(0,-.7*nx+.57*slope+.46*nz);
  const rim=max(0,.86*nx+.16*slope-.5*nz);
  const glint=58*max(0,-.58*nx+.81*nz)**26;
  const red=min(255,(color>>16)*(.32+.98*key+.24*rim)+glint);
  const green=min(255,(color>>8&255)*(.42+.79*key+.4*rim)+glint);
  const blue=min(255,(color&255)*(.59+.59*key+.61*rim)+glint);
  const r=mix(red,dark?4:252,strength);
  const g=mix(green,dark?15:254,strength);
  const b=mix(blue,dark?29:255,strength);
  return (r|0) | g<<8 | b<<16 | 0xff000000;
}

function drawSkin(mesh,frame,view,grid) {
  const {t}=view;
  for(const section of mesh.shells) {
    const {columns,offset,bands,side}=section;
    const stride=columns.length*3;
    for(let j=0;j<bands.length;j++) {
      const {slope,faces}=bands[j];
      const row=faces[0].y+5;
      const open=phase(t,(side ? .26:.34)+row*.0025,.84+row*.002);
      const strength=.052+.948*phase(t,.135+.0025*row,.85+.002*row);
      for(let i=0;i<faces.length;i++) {
        const face=faces[i], dark=face.code && grid[face.y][face.x];
        const material=hullMaterial(face.color,face.a*(1-open),slope*(1-open),dark,strength);
        const a=offset+j*stride+i*3, b=a+3, d=a+stride, c=d+3;
        triangle(frame,a,b,c,material);
        triangle(frame,a,c,d,material);
      }
    }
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
  unfold(mesh,frame,view);
  frame.z.fill(-Infinity);
  frame.colors.fill(0);
  frame.vertices=frame.stand;
  projectStand(mesh,frame,view);
  frame.vertices=frame.skin;
  drawSkin(mesh,frame,view,grid);
}

export function buildPad() {
  const mesh={...geometry(),...skin()};
  return {
    mesh,
    frame(w,h,image) {
      return {w,h,image,stand:new Float32Array(mesh.xyz.length),skin:new Float32Array(mesh.size),
        z:new Float32Array(w*h),colors:new Uint32Array(image.data.buffer)};
    }
  };
}

// Cache rasterized hardware between camera moves. Only beacon lights,
// condensation and exhaust are animated when the camera is parked.
export function drawLaunch(ctx,{w:width,h:height,time,progress,yaw,arrival,grid,animating},cache) {
  // Keep the CPU rasterizer responsive on dense displays. Restore native
  // backing resolution at rest, including the final scan-ready frame.
  const factor=animating ? min(1,760/max(width,height)) : 1;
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
  if(cache.grid!==grid || cache.yaw!==yaw || cache.view?.t!==progress || cache.view?.lift!==lift) {
    const view=camera(w,h,yaw,progress,lift);
    renderPad(pad.mesh,cache.frame,view,grid);
    cache.view=view; cache.grid=grid; cache.yaw=yaw;
    cache.ctx.putImageData(cache.frame.image,0,0);
  }
  const {cx,cy,scale,s,c,up,side,drop}=cache.view;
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
  for(const {x,y:height,z,color,r} of pad.mesh.lamps) {
    const y=height-24-lift-drop;
    const d=s*x+c*z, u=cx+scale*(c*x-s*z), v=cy+scale*(up*d-side*y);
    if(cache.frame.z[floor(v)*w+floor(u)]>side*d+up*y+1.2) continue;
    const green=color>>8&255;
    glow(u,v,r*scale,color,green<80 ? .22+.78*max(0,cos(4*time+x))**4 : .89);
  }
  const launch=clamp(arrival*6);
  const burn=max(launch,phase(progress,0,.09));
  if(burn>0) {
    const dx=boosterOffset(progress);
    for(const x of [-dx,0,dx]) {
      const u=cx+scale*x*c, v=cy+scale*(up*s*x+side*21);
      const length=scale*(x?4:5.4)*side*burn+scale*lift;
      const jet=ctx.createLinearGradient(u,v,u,v+length);
      jet.addColorStop(0,"#cbfaff"); jet.addColorStop(.23,launch?"#fffdac":"#f5feff");
      jet.addColorStop(.63,launch?"#ff691d":"#459eff"); jet.addColorStop(1,"#ff531000");
      const r=(x ? .82:1.4)*scale;
      ctx.fillStyle=jet; ctx.globalAlpha=visible*burn;
      ctx.beginPath(); ctx.moveTo(u-r,v); ctx.lineTo(u+r,v);
      ctx.lineTo(u+r*.42,v+length); ctx.lineTo(u-r*.42,v+length); ctx.fill();
      glow(u,v+scale,r*(3+.31*sin(33*time+x)),launch?0xff8f32:0x3388ff,burn);
    }
  }
  // Chilled vapour drifts away from the fill port. On liftoff the
  // condensate spreads along the flame trench in both directions.
  for(let i=0; i<28 && (launch || !burn); i++) {
    const f=(time*.23+i*.618)%1;
    const u=cx+scale*((burn ? (i%2 ? -1:1) : -1)*(2+f*(6+12*burn)));
    const v=cy-scale*side*(burn ? -22-lift+3*sin(3*f+i) : 1.3-4*f+sin(i+5*f));
    glow(u,v,scale*(.7+f*(2.9+burn*6)),burn ? 0xffbd8e : 0xc4eaff,
      (.062+.26*burn)*sin(PI*f));
  }
  ctx.restore();
}

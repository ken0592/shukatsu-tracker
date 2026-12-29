// A swimming green sea turtle. Geometry is in animal-local coordinates.
// The aquarium supplies the transform from [-1, 1] to its viewing surface.
const PI = Math.PI, TAU = PI * 2;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const unit = a => { const n = Math.hypot(...a) || 1; return a.map(v => v/n); };
const random = n => { const v = Math.sin(n*127.1+311.7)*43758.5453; return v-Math.floor(v); };

const colors = {
  skin: [[15,47,57],[59,119,110],[155,191,151],[233,226,163]],
  scale: [[18,55,63],[74,137,119],[166,195,147],[236,221,151]],
  seam: [[20,40,48],[54,81,65],[102,130,92],[177,174,112]],
  shell: [[32,45,49],[121,100,57],[202,155,69],[255,219,127]],
  shell2: [[22,55,56],[65,108,90],[139,149,85],[227,202,111]],
  ridge: [[25,54,52],[103,118,75],[195,163,85],[255,223,139]],
  belly: [[38,61,65],[111,147,123],[199,196,142],[248,224,158]],
  dark: [[8,29,39],[24,54,56],[64,89,74],[123,137,87]],
  iris: [[27,30,21],[104,91,43],[197,151,57],[250,212,110]],
  eye: [[3,14,23],[7,28,34],[20,54,57],[48,85,83]],
  glint: [[85,179,187],[140,226,220],[208,249,231],[255,252,211]]
};
const light = unit([-.65, 1, -.28]);
function shade(material, normal, view, variation) {
  const pal = colors[material];
  const diffuse = clamp(dot(normal, light));
  const rim = Math.pow(1-clamp(dot(normal, view)), 3) * .17;
  const t = clamp(.13 + diffuse*.73 + variation + rim);
  const s = t*3, k = Math.min(2, Math.floor(s)), f = s-k;
  const halfway = unit([light[0]+view[0], light[1]+view[1], light[2]+view[2]]);
  const spec = Math.pow(clamp(dot(normal, halfway)), material === "eye" ? 38 : 18)
    * (material === "eye" ? .62 : material.startsWith("shell") ? .21 : .12);
  const rgb = pal[k].map((v,i) => Math.round(clamp(mix(v,pal[k+1][i],f)+spec*[112,150,148][i],0,255)));
  return "rgb("+rgb.join(",")+")";
}

// Clip a convex polygon against the half-plane nearer a scute's centre.
function clip(poly, a, b, c) {
  const result = [];
  for (let i=0; i<poly.length; i++) {
    const p=poly[i], q=poly[(i+1)%poly.length], dp=a*p[0]+b*p[1]-c, dq=a*q[0]+b*q[1]-c;
    if (dp<=0) result.push(p);
    if ((dp<=0)!==(dq<=0)) {
      const t=dp/(dp-dq);
      result.push([mix(p[0],q[0],t),mix(p[1],q[1],t)]);
    }
  }
  return result;
}
const shellSeeds = [];
// Five vertebral scutes, paired costal scutes and the marginal ring.
for (const x of [-.77,-.40,-.02,.36,.72]) shellSeeds.push([x,0]);
for (const side of [-1,1]) {
  for (const x of [-.63,-.20,.25,.63]) shellSeeds.push([x,side*(.49-.13*Math.abs(x))]);
  for (let i=0;i<9;i++) {
    const a = .18 + i*(PI-.36)/8;
    shellSeeds.push([Math.cos(a)*.95,side*Math.sin(a)*.95]);
  }
}
const disk = Array.from({length:64},(_,i)=>[Math.cos(i*TAU/64)*.984,Math.sin(i*TAU/64)*.984]);
const scutes = shellSeeds.map((seed,i)=>{
  let poly=disk;
  for(let j=0;j<shellSeeds.length;j++) if(i!==j) {
    const other=shellSeeds[j], a=other[0]-seed[0], b=other[1]-seed[1];
    const c=(other[0]**2+other[1]**2-seed[0]**2-seed[1]**2)/2;
    poly=clip(poly,a,b,c);
  }
  return poly;
});

export function drawTurtle(ctx, {time=0, pitch=0, turn=0} = {}) {
  const faces = [];
  const elevation = mix(.47,PI/2,clamp(pitch));
  const se=Math.sin(elevation), ce=Math.cos(elevation);
  const yaw=.18 + clamp(turn,-.75,.75)*.42;
  const sy=Math.sin(yaw), cy=Math.cos(yaw);
  // Rotate around the animal's vertical axis before orthographic projection.
  const view = [-sy*ce,se,cy*ce];
  function project(p) {
    const x=p[0]*cy+p[2]*sy, z=-p[0]*sy+p[2]*cy;
    return [x*.94,(z*se-p[1]*ce)*.68,z*ce+p[1]*se];
  }
  function face(points, material, outward, variation=0, edge=0) {
    if(points.length<3) return;
    let n=unit(cross(sub(points[1],points[0]),sub(points[2],points[0])));
    if(dot(n,outward)<0) n=n.map(v=>-v);
    const projected=points.map(project);
    const depth=projected.reduce((s,p)=>s+p[2],0)/projected.length;
    faces.push({points:projected,depth,fill:shade(material,n,view,variation),edge});
  }
  function ellipsoid(center, radii, material, slices=24, stacks=13, variation=0) {
    const point=(u,v)=>[center[0]+radii[0]*Math.cos(v)*Math.cos(u),
      center[1]+radii[1]*Math.sin(v),center[2]+radii[2]*Math.cos(v)*Math.sin(u)];
    for(let j=0;j<stacks;j++) for(let i=0;i<slices;i++) {
      const u=i*TAU/slices, u1=(i+1)*TAU/slices;
      const v=-PI/2+j*PI/stacks, v1=-PI/2+(j+1)*PI/stacks;
      const ps=[point(u,v),point(u1,v),point(u1,v1),point(u,v1)];
      const mid=ps[0].map((_,k)=>ps.reduce((s,p)=>s+p[k],0)/4);
      face(ps,material,sub(mid,center),variation);
    }
  }
  // Fins are curved tapered foils, with a thick root and a thin rounded tip.
  function fin(side, rear) {
    const phase=time*1.55+(rear ? 1.0 : 0);
    const sweep=Math.sin(phase)* (rear ? .045 : .095);
    const lift=Math.cos(phase)* (rear ? .025 : .055);
    const rootX=rear ? .38 : -.37, rootZ=rear ? .20 : .25;
    const reach=rear ? .31 : .66;
    function center(t) {
      return [rootX+(rear ? .36 : .34)*t*t + sweep*t*t,
        .015 - .07*t + lift*t, side*(rootZ+reach*Math.sin(t*PI*.49))];
    }
    function foil(t, a, inflate=1) {
      const p=center(t);
      const width=(rear ? .105 : .155)*Math.pow(Math.max(.0001,Math.sin(PI*(.20+.80*t))),.67)*inflate;
      const thick=(rear ? .041 : .055)*Math.pow(Math.max(.0001,1-t),.72)*inflate;
      return [p[0]+width*Math.cos(a),p[1]+thick*Math.sin(a),p[2]];
    }
    const rows=15, cols=12;
    for(let j=0;j<rows;j++) for(let i=0;i<cols;i++) {
      const t=j/rows,t1=(j+1)/rows,a=i*TAU/cols,a1=(i+1)*TAU/cols;
      const ps=[foil(t,a),foil(t,a1),foil(t1,a1),foil(t1,a)];
      const out=[Math.cos((a+a1)/2),Math.sin((a+a1)/2),0];
      face(ps, Math.sin((a+a1)/2)<-.45 ? "belly" : "skin",out,(random(j*19+i)-.5)*.035);
    }
    // Reticulated scales follow the upper foil surface.
    for(let j=1;j<12;j++) for(let i=0;i<4;i++) {
      const t=(j+(i%2)*.38)/13, a=.35+(i+.5)*(.76);
      const pts=[];
      for(let k=0;k<6;k++) {
        const q=k*TAU/6;
        pts.push(foil(clamp(t+Math.cos(q)*.027,.001,.99),a+Math.sin(q)*.27,1.025));
      }
      face(pts,"scale",[0,1,0],(random(j*7+i)-.5)*.19);
    }
  }
  for(const side of [-1,1]) { fin(side,true); fin(side,false); }
  // Tail, plastron, neck and head.
  ellipsoid([.57,-.015,0],[.16,.046,.057],"skin",17,8);
  ellipsoid([0,-.055,0],[.58,.125,.395],"belly",32,12);
  ellipsoid([-.52,.01,0],[.23,.115,.14],"skin",23,11);
  const hc=[-.765,.055,0], hr=[.193,.132,.151];
  ellipsoid(hc,hr,"skin",30,15);
  ellipsoid([-.926,.038,0],[.071,.067,.108],"ridge",19,10);
  // Polygonal scales on either cheek, conforming to the head's surface.
  function cheek(x,y,side,offset=1.015) {
    const nx=(x-hc[0])/hr[0],ny=(y-hc[1])/hr[1];
    const z=hr[2]*Math.sqrt(Math.max(.001,1-nx*nx-ny*ny));
    return [x,y,side*z*offset];
  }
  for(const side of [-1,1]) {
    for(let j=0;j<5;j++) for(let i=0;i<8;i++) {
      const x=-.929+i*.043+(j%2)*.019, y=-.043+j*.043;
      const nx=(x-hc[0])/hr[0],ny=(y-hc[1])/hr[1];
      if(nx*nx+ny*ny>.77 || (x<-.81 && y>.04 && y<.12)) continue;
      const points=[];
      for(let k=0;k<6;k++) {
        const a=k*TAU/6;
        points.push(cheek(x+Math.cos(a)*.019,y+Math.sin(a)*.018,side));
      }
      face(points,"scale",[0,.2,side],(random(i+j*13)-.5)*.16);
    }
    // Golden orbital ring, dark pupil and a tiny reflected glint.
    const eye=cheek(-.843,.087,side,1.025);
    ellipsoid(eye,[.052,.045,.024],"seam",18,9);
    ellipsoid([eye[0]-.005,eye[1]+.001,eye[2]+side*.014],[.041,.035,.019],"iris",18,9);
    ellipsoid([eye[0]-.010,eye[1]+.002,eye[2]+side*.024],[.024,.029,.014],"eye",16,8);
    ellipsoid([eye[0]-.018,eye[1]+.016,eye[2]+side*.035],[.009,.009,.007],"glint",10,6);
    const nostril=cheek(-.936,.075,side,1.015);
    ellipsoid(nostril,[.012,.008,.009],"dark",10,6);
  }
  // The shell is a low dome with a rolled, slightly scalloped margin.
  function shellPoint(u,v,raise=0) {
    const r=Math.min(.999,u*u+v*v);
    return [u*.568,.055+.255*Math.sqrt(1-r)+raise,v*.388];
  }
  for(let j=0;j<14;j++) for(let i=0;i<56;i++) {
    const r=j/14,r1=(j+1)/14,a=i*TAU/56,a1=(i+1)*TAU/56;
    const ps=[shellPoint(r*Math.cos(a),r*Math.sin(a)),shellPoint(r*Math.cos(a1),r*Math.sin(a1)),
      shellPoint(r1*Math.cos(a1),r1*Math.sin(a1)),shellPoint(r1*Math.cos(a),r1*Math.sin(a))];
    face(ps,"seam",[0,1,0],-.08);
  }
  for(let i=0;i<80;i++) {
    const a=i*TAU/80,a1=(i+1)*TAU/80;
    const ring=(q,y,r)=>[Math.cos(q)*.568*r,y,Math.sin(q)*.388*r];
    face([ring(a,.058,1),ring(a1,.058,1),ring(a1,.005,.985),ring(a,.005,.985)],
      "ridge",[Math.cos(a),.2,Math.sin(a)],(random(i)-.5)*.09);
  }
  scutes.forEach((poly,i)=>{
    if(poly.length<3) return;
    const c=[poly.reduce((s,p)=>s+p[0],0)/poly.length,poly.reduce((s,p)=>s+p[1],0)/poly.length];
    const inset=poly.map(p=>[mix(c[0],p[0],.947),mix(c[1],p[1],.947)]);
    const mat=i%5===3 || i>12 ? "shell2" : "shell";
    // Concentric subdivisions preserve the curve of the carapace.
    for(let k=0;k<inset.length;k++) {
      const p=inset[k],q=inset[(k+1)%inset.length];
      for(let band=0;band<3;band++) {
        const f=band/3, g=(band+1)/3;
        const at=(v,t)=>shellPoint(mix(c[0],v[0],t),mix(c[1],v[1],t),.004+.006*(1-t));
        face([at(p,f),at(q,f),at(q,g),at(p,g)],mat,[0,1,0],(random(i+42)-.5)*.15);
      }
    }
    // Fine growth lines, inset from the irregular polygon's edge.
    for(const f of [.48,.70,.86]) for(let k=0;k<inset.length;k++) {
      const p=inset[k],q=inset[(k+1)%inset.length];
      const at=(v,t)=>shellPoint(mix(c[0],v[0],t),mix(c[1],v[1],t),.014);
      face([at(p,f),at(q,f),at(q,f+.009),at(p,f+.009)],"ridge",[0,1,0],-.13);
    }
  });
  faces.sort((a,b)=>a.depth-b.depth);
  ctx.save();
  ctx.lineJoin="round";
  for(const f of faces) {
    ctx.beginPath();
    ctx.moveTo(f.points[0][0],f.points[0][1]);
    for(let i=1;i<f.points.length;i++) ctx.lineTo(f.points[i][0],f.points[i][1]);
    ctx.closePath();ctx.fillStyle=f.fill;ctx.fill();
    // Tiny same-colour overlap prevents hairline seams between adjacent facets.
    ctx.strokeStyle=f.fill;ctx.lineWidth=.0012;ctx.stroke();
  }
  ctx.restore();
}

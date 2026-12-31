const test = require("node:test");
const assert = require("node:assert/strict");
const { buildPad, camera, renderPad, drawLaunch } = require("../lab-launch.js");
const { matrix } = require("../lab-invite-qr.js");

const rockets = ["harbor","polar","mesa","lunar"];
const landmarks = ["pagoda","clock","mecha","jelly"];
const sites = [...rockets,...landmarks];
const pads = Object.fromEntries(sites.map(site=>[site,buildPad(site)]));
const pad = pads.harbor, mesh = pad.mesh;
const sample = matrix("https://example.test/#lab=ABCDEFGHIJKLMNOPQRSTUV");
const inverse = sample.map(row=>row.map(v=>!v));
const unit = .3;

function frame(w,h,source=pad) {
  return source.frame(w,h,{data:new Uint8ClampedArray(w*h*4)});
}

test("side rotation keeps a constant lens and scans land on whole pixels without cropping", () => {
  for(const [w,h] of [[320,370],[740,530],[285,530],[390,430],[391,427]]) {
    const scale=camera(w,h,0,0).scale;
    for(let i=1;i<=80;i++) {
      const yaw=i*Math.PI/40;
      assert.equal(camera(w,h,yaw,0).scale,scale);
      if(i%20===0) {
        const {cx,cy,scale}=camera(w,h,yaw,1);
        const pitch=scale*unit;
        assert.ok(Math.abs(pitch-Math.round(pitch))<1e-8);
        for(const [center,size] of [[cx,w],[cy,h]]) {
          const start=center-pitch*25.5;
          assert.ok(start>=-1e-8 && start+pitch*51<=size+1e-8);
          assert.ok(Math.abs(start-Math.round(start))<1e-8);
        }
      }
    }
  }
});

test("GPU motion ends on a native scan, clears it on return and recovers from GPU loss", t => {
  const old=global.document;
  t.after(()=>{ if(old) global.document=old; else delete global.document; });
  const layer={getContext:()=>({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData(){},clearRect(){}
  })};
  global.document={createElement:()=>layer};
  const ctx={drawImage(image){ this.image=image; }};
  let draws=0,disposed=false;
  const gpu={canvas:{},draw(){ return ++draws<3; },destroy(){ disposed=true; }};
  const cache={pad,site:"harbor",gpu};
  const draw=(progress,animating=true)=>drawLaunch(ctx,{
    w:760,h:460,progress,yaw:0,arrival:0,grid:sample,animating
  },cache);
  draw(.8);
  draw(.8);
  assert.equal(draws,1);
  assert.equal(ctx.image,gpu.canvas);
  draw(1,false);
  assert.equal(ctx.image,layer);
  assert.equal(cache.frame.w,760);
  const scan=cache.frame.colors;
  assert.ok(scan.some(Boolean));
  draw(.94);
  assert.equal(ctx.image,gpu.canvas);
  assert.ok(!scan.some(Boolean));
  draw(.77);
  assert.ok(disposed);
  assert.equal(ctx.image,layer);
  draw(.75);
  assert.ok(cache.frame.w<760);
  draw(1,true);
  const movingScale=cache.view.scale*760/cache.frame.w;
  draw(1,false);
  assert.equal(cache.frame.w,760);
  assert.ok(Math.abs(movingScale-cache.view.scale)<1e-6);
  assert.equal(cache.frame.colors[230*760+380],expected(mesh.qr,0,0,0));
});

// Screen module coordinates are rotated back into the fixed rocket's X/Z plane.
function expected(qr,x,z,turn,code=sample) {
  let i=x,j=z;
  for(let k=0;k<turn;k++) [i,j]=[j,-i];
  if(Math.max(Math.abs(i),Math.abs(j))>20 || !code[j+20][i+20]) return qr.paper>>>0;
  return qr.ink[(j+20)*41+i+20];
}

test("every model carries the exact QR and five modules of quiet border at each quarter turn", () => {
  for(const site of sites) for(const [w,h] of [[561,432],[320,441]]) {
    const source=pads[site], model=source.mesh, f=frame(w,h,source);
    for(let turn=0;turn<4;turn++) {
      const view=camera(w,h,turn*Math.PI/2,1,0,site);
      renderPad(model,f,view,sample);
      const {scale,cx,cy}=view;
      for(let z=-25;z<=25;z++) for(let x=-25;x<=25;x++) {
        const u=Math.floor(cx+x*unit*scale), v=Math.floor(cy+z*unit*scale);
        assert.equal(f.colors[v*w+u],expected(model.qr,x,z,turn),
          site+", turn "+turn+", module "+x+","+z+" at "+w+"x"+h);
      }
    }
  }
});

test("every pixel of the QR and quiet border uses the correct paint on every model", () => {
  // Include a small fallback surface, integer module sizes and odd-sized viewports.
  const light=sample.map(row=>row.map(()=>false));
  const dark=sample.map(row=>row.map(()=>true));
  for(const site of sites) for(const [w,h] of [[252,346],[316,346],[391,427]]) {
    const source=pads[site], {mesh}=source, f=frame(w,h,source);
    for(let turn=0;turn<4;turn++) {
      const view=camera(w,h,turn*Math.PI/2,1,0,site);
      const pitch=view.scale*unit;
      const startX=Math.round(view.cx-25.5*pitch), endX=Math.round(view.cx+25.5*pitch);
      const startY=Math.round(view.cy-25.5*pitch), endY=Math.round(view.cy+25.5*pitch);
      for(const code of [light,dark,sample]) {
        renderPad(mesh,f,view,code);
        for(let v=startY;v<endY;v++) for(let u=startX;u<endX;u++) {
          const x=Math.round((u+.5-view.cx)/pitch), z=Math.round((v+.5-view.cy)/pitch);
          assert.equal(f.colors[v*w+u],expected(mesh.qr,x,z,turn,code),
            site+" turn "+turn+" pixel "+u+","+v);
        }
      }
    }
  }
});

test("each exhaust plume originates at an engine bell on its own airframe", () => {
  for(const site of rockets) {
    const {xyz,vehicle,engines}=pads[site].mesh;
    assert.equal(engines.length,{harbor:5,polar:3,mesa:1,lunar:5}[site]);
    for(const [x,z,r] of engines) {
      // The circular nozzle has a rim at y=3 whose radius bounds the jet.
      const rim=[];
      for(let p=vehicle;p<xyz.length;p+=3) {
        if(xyz[p+1]!==3) continue;
        const dx=xyz[p]-x, dz=xyz[p+2]-z, dist=Math.hypot(dx,dz);
        if(dist>=r && dist<=r+.6) rim.push([dx,dz]);
      }
      for(const axis of [0,1]) for(const sign of [-1,1])
        assert.ok(rim.some(point=>point[axis]*sign>=r),site+" nozzle at "+x+","+z);
    }
  }
});

function luminance(color) {
  const channel = shift => {
    const value = ((color>>>shift)&255)/255;
    return value<=.04045 ? value/12.92 : ((value+.055)/1.055)**2.4;
  };
  return .2126*channel(0)+.7152*channel(8)+.0722*channel(16);
}

test("each site has its own high-contrast inks and a uniform quiet zone", () => {
  const papers=new Set(), inks=new Set();
  for(const site of sites) {
    const {qr}=pads[site].mesh;
    papers.add(qr.paper);
    inks.add(qr.ink[0]);
    const light=luminance(qr.paper);
    assert.ok(light>.88);
    for(const ink of qr.ink) {
      assert.equal(ink>>>24,255);
      assert.ok((light+.05)/(luminance(ink)+.05)>=7,site);
    }
  }
  assert.equal(papers.size,sites.length);
  assert.equal(inks.size,sites.length);
});

test("all models have distinct front silhouettes", () => {
  const masks=[];
  for(const site of sites) {
    const source=pads[site], model=source.mesh;
    const vehicle={...model,faces:model.faces.subarray(model.firstFace)};
    const f=frame(300,360,source);
    renderPad(vehicle,f,camera(f.w,f.h,0,0),sample);
    const mask=Uint8Array.from(f.z,z=>Number(Number.isFinite(z)));
    assert.ok(mask.reduce((sum,v)=>sum+v,0)>100,site+" has no visible vehicle");
    for(const [other,previous] of masks) {
      const difference=mask.reduce((sum,v,i)=>sum+Number(v!==previous[i]),0);
      assert.ok(difference>100,site+" and "+other+" have near-identical silhouettes");
    }
    masks.push([site,mask]);
  }
});

test("every rocket has a physical face for every QR module", () => {
  for(const site of rockets) {
    const {mesh}=pads[site];
    const seen=new Set();
    assert.ok(mesh.firstFace>0 && mesh.firstFace%5===0 && mesh.vehicle>0);
    for(let i=0;i<mesh.faces.length;i+=5) {
      const paint=mesh.faces[i+4];
      if(paint<0) continue;
      assert.ok(i>=mesh.firstFace && paint<1681);
      for(let j=0;j<4;j++) assert.ok(mesh.faces[i+j]>=mesh.vehicle);
      seen.add(paint);
    }
    assert.equal(seen.size,1681,site);
  }
});

test("the stand is independent of the invitation and the overhead QR survives without it", () => {
  const stand={...mesh,faces:mesh.faces.subarray(0,mesh.firstFace)};
  const rocket={...mesh,faces:mesh.faces.subarray(mesh.firstFace)};
  const a=frame(360,330), b=frame(360,330);
  for(const t of [0,.35,.72,.95,1]) {
    const view=camera(a.w,a.h,Math.PI/2,t);
    renderPad(stand,a,view,sample); renderPad(stand,b,view,inverse);
    assert.deepEqual(a.colors,b.colors);
    assert.deepEqual(a.z,b.z);
  }
  const view=camera(a.w,a.h,Math.PI/2,1);
  renderPad(rocket,a,view,sample); renderPad(mesh,b,view,sample);
  for(let z=-25;z<=25;z++) for(let x=-25;x<=25;x++) {
    const u=Math.floor(view.cx+x*unit*view.scale), v=Math.floor(view.cy+z*unit*view.scale);
    assert.equal(a.colors[v*a.w+u],b.colors[v*b.w+u]);
  }
});

test("orbiting leaves geometry and paint fixed while the projected positions change", () => {
  const xyz=mesh.xyz.slice(), faces=mesh.faces.slice();
  const a=frame(240,220), b=frame(240,220);
  for(const [yaw,t] of [[0,0],[.7,.24],[2.2,.61],[4.6,.91],[0,1]]) {
    const view=camera(a.w,a.h,yaw,t);
    renderPad(mesh,a,view,sample); renderPad(mesh,b,view,inverse);
    assert.deepEqual(a.z,b.z);
    assert.deepEqual(a.vertices,b.vertices);
    assert.deepEqual(mesh.xyz,xyz);
    assert.deepEqual(mesh.faces,faces);
    assert.notDeepEqual(a.colors,b.colors);
    // Orthographic projection preserves 3D distances in camera coordinates.
    for(let i=mesh.vehicle+90;i+173*3<xyz.length;i+=997*3) {
      const j=i+173*3, p=a.vertices, s=view.scale;
      const world=Math.hypot(xyz[i]-xyz[j],xyz[i+1]-xyz[j+1],xyz[i+2]-xyz[j+2]);
      const projected=Math.hypot((p[i]-p[j])/s,(p[i+1]-p[j+1])/s,p[i+2]-p[j+2]);
      assert.ok(Math.abs(world-projected)<.0001);
    }
  }
});

function posedPositions({xyz,rig},t) {
  if(!rig) return xyz;
  const m=rig.update(t);
  const out=new Float32Array(xyz.length);
  for(let i=0;i<out.length;i++) {
    const p=i-i%3, k=16*rig.joints[p/3]+i%3;
    out[i]=xyz[p]*m[k]+xyz[p+1]*m[k+4]+xyz[p+2]*m[k+8]+m[k+12];
  }
  return out;
}

test("the robot folds its own volume into a cube before the camera reaches the top",()=>{
  const {mesh}=pads.mecha,{rig,vehicle}=mesh;
  assert.ok(rig);
  const start=posedPositions(mesh,0), half=posedPositions(mesh,.35);
  const folded=posedPositions(mesh,.65), end=posedPositions(mesh,1);
  assert.deepEqual(folded,end);
  assert.notDeepEqual(start,half);
  assert.notDeepEqual(half,end);
  assert.deepEqual(half,posedPositions(mesh,.35));
  assert.deepEqual(start,posedPositions(mesh,0));
  assert.deepEqual(rig.transforms.slice(0,16),Float32Array.of(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1));
  function bounds(p) {
    const lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
    for(let i=vehicle;i<p.length;i+=3) for(let axis=0;axis<3;axis++) {
      lo[axis]=Math.min(lo[axis],p[i+axis]); hi[axis]=Math.max(hi[axis],p[i+axis]);
    }
    return {lo,hi};
  }
  const {lo,hi}=bounds(end), original=bounds(start);
  assert.ok(original.hi[1]-original.lo[1]>23);
  for(const axis of [0,2]) {
    assert.ok(Math.abs(lo[axis]+7.65)<.3, "minimum on axis "+axis);
    assert.ok(Math.abs(hi[axis]-7.65)<.3, "maximum on axis "+axis);
  }
  assert.ok(hi[1]-lo[1]>14.5 && hi[1]-lo[1]<16.5);
  assert.ok(Math.abs((hi[1]+lo[1])/2-7.9)<.6);
  const view=camera(318,318,0,.65,0,"mecha");
  assert.ok(Math.asin(view.up)<.76, "the cube must be visible from the side before the QR view");
});

test("the folded robot alone has four substantial sides and a relief QR",()=>{
  const source=pads.mecha,{mesh}=source, body={...mesh,faces:mesh.faces.slice(mesh.firstFace)};
  const w=320,h=320,f=frame(w,h,source), scale=16;
  // A true side-on projection of the folded geometry, with the dock omitted.
  // The production camera deliberately stops slightly above the horizon.
  for(let turn=0;turn<4;turn++) {
    const yaw=turn*Math.PI/2, c=Math.cos(yaw), s=Math.sin(yaw);
    const view={w,h,c,s,up:0,side:1,scale,cx:w/2,cy:286,t:1,lift:0};
    renderPad(body,f,view,sample);
    let filled=0, total=0;
    for(let y=.15;y<15.4;y+=.15) for(let x=-7.5;x<7.6;x+=.15) {
      const u=Math.floor(view.cx+scale*x), v=Math.floor(view.cy-scale*y);
      total++;
      if(Number.isFinite(f.z[v*w+u])) filled++;
    }
    assert.ok(filled/total>.80, "side "+turn+" occupancy "+filled/total);
  }
  const view=camera(w,h,0,1,0,"mecha");
  renderPad(body,f,view,sample);
  const heights=[];
  for(let z=-20;z<=20;z++) for(let x=-20;x<=20;x++) {
    const u=Math.floor(view.cx+x*unit*view.scale), v=Math.floor(view.cy+z*unit*view.scale);
    const i=v*w+u;
    assert.equal(f.colors[i],expected(mesh.qr,x,z,0), "folded body QR "+x+","+z);
    assert.ok(Number.isFinite(f.z[i]), "QR must sit on real body geometry");
    if(Math.abs(x)<=20 && Math.abs(z)<=20) heights.push(f.z[i]);
  }
  heights.sort((a,b)=>a-b);
  const q=p=>heights[Math.floor((heights.length-1)*p)];
  assert.ok(q(.9)-q(.1)>.4, "the code should follow raised and recessed body surfaces");
});

test("separate moving sockets conceal all three finders until release, then carry them through alignment",()=>{
  const source=pads.mecha,{mesh}=source,{faces,firstFace,xyz,rig,qr}=mesh;
  const f=frame(615,565,source);
  // Locate each socket by its final QR address, independent of the joint order.
  const eyes=[[-17,-17],[17,-17],[-17,17]].map(([x,z])=>{
    let best;
    for(let i=firstFace;i<faces.length;i+=5) {
      const a=faces[i],b=faces[i+2];
      if(Math.abs((xyz[a]+xyz[b])/2-x*unit)>.001 ||
         Math.abs((xyz[a+2]+xyz[b+2])/2-z*unit)>.001) continue;
      if(!best || xyz[a+1]>xyz[best.a+1]) best={a,b,x,z};
    }
    assert.ok(best);
    return best;
  });
  assert.equal(new Set(eyes.map(({a})=>rig.joints[a/3])).size,3);
  for(const t of [0,.12,.5,.55,.62,.65,.77,.85,.94,.99,1]) {
    const view=camera(f.w,f.h,0,t,0,"mecha");
    renderPad(mesh,f,view,sample);
    if(t<=.12) {
      assert.ok(!f.colors.includes(expected(qr,17,-17,0)),"stowed finders should not face forward");
      continue;
    }
    for(const {a,b,x,z} of eyes) {
      const u=Math.floor((f.vertices[a]+f.vertices[b])/2);
      const v=Math.floor((f.vertices[a+1]+f.vertices[b+1])/2);
      assert.equal(f.colors[v*f.w+u],expected(qr,x,z,0),"finder at "+x+","+z+" pose "+t);
    }
  }
});

test("data fragments ride with the hardware throughout release and reassembly",()=>{
  const source=pads.mecha,{mesh}=source;
  const a=frame(520,520,source), b=frame(a.w,a.h,source);
  const changed=sample.map((row,y)=>row.map((v,x)=>
    ((x<8 || x>=33) && (y<8 || y>=33)) ? v : !v));
  for(const t of [0,.28,.48,.65,.88]) {
    const view=camera(a.w,a.h,0,t,0,"mecha");
    renderPad(mesh,a,view,sample);
    renderPad(mesh,b,view,changed);
    assert.deepEqual(a.z,b.z);
    const regions=[0,0,0];
    for(let p=0;p<a.colors.length;p++) {
      if(Math.abs((a.colors[p]&255)-(b.colors[p]&255))<70) continue;
      const x=(p%a.w-view.cx)/view.scale;
      regions[x<-3.5 ? 0 : x>3.5 ? 2 : 1]++;
    }
    assert.ok(regions[1]>500,"printed torso at "+t);
    if(t>=.48) assert.ok(regions.every(n=>n>500),"spread across both flanks at "+t+": "+regions);
  }
});

test("13 rigid assemblies leave the chassis, circle in opposite directions and dock without crossing the floor",()=>{
  const {rig,xyz,vehicle}=pads.mecha.mesh;
  const flights=rig.filter(joint=>joint.pose.flight);
  assert.equal(flights.length,13);
  assert.equal(flights.filter(j=>j.pose.flight.inner).length,4);
  for(const {pose} of flights) {
    const {center:[x,y,z],inner,dock}=pose.flight;
    const matrix=new Float32Array(16);
    let turn=0,previous;
    for(let step=21;step<=44;step++) {
      pose(step/100,matrix,0);
      const [a,b,c,,d,e,f,,g,h,i,,u,v,w]=matrix;
      const determinant=a*(e*i-f*h)-d*(b*i-c*h)+g*(b*f-c*e);
      assert.ok(Math.abs(determinant-1)<1e-5);
      const X=a*x+d*y+g*z+u, Y=b*x+e*y+h*z+v;
      const angle=Math.atan2(X,Y-24);
      if(previous!==undefined) turn+=Math.atan2(Math.sin(angle-previous),Math.cos(angle-previous));
      previous=angle;
    }
    assert.ok((inner ? -turn : turn)>3,"travels around the core, not just away from it");
    pose(dock,matrix,0);
    assert.ok(matrix.every((v,k)=>Math.abs(v-(k%5===0 ? 1 : 0))<1e-6),"docked at "+dock);
  }
  for(let step=0;step<=65;step++) {
    const m=rig.update(step/100);
    let low=Infinity;
    for(let p=vehicle;p<xyz.length;p+=3) {
      const j=16*rig.joints[p/3];
      low=Math.min(low,m[j+1]*xyz[p]+m[j+5]*xyz[p+1]+m[j+9]*xyz[p+2]+m[j+13]);
    }
    assert.ok(low>=0,"floor clearance at "+step);
  }
});

test("every model stays in frame throughout orbit, pitch and liftoff", () => {
  for(const site of sites) {
    const {mesh}=pads[site], {vehicle}=mesh;
    for(let i=0;i<8;i++) for(let j=0;j<=10;j++) {
      const yaw=i*Math.PI/4, t=j/10;
      const xyz=posedPositions(mesh,t);
      const {c,s,up,side}=camera(1,1,yaw,t,0,site);
      // Project the actual vehicle vertices once. Scale and lift are applied
      // below for each viewport without rasterizing the scene.
      let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
      for(let k=vehicle;k<xyz.length;k+=3) {
        const x=xyz[k], y=xyz[k+1], z=xyz[k+2];
        const u=c*x-s*z, v=up*(s*x+c*z)-side*y;
        left=Math.min(left,u); right=Math.max(right,u);
        top=Math.min(top,v); bottom=Math.max(bottom,v);
      }
      for(const [w,h] of [[194,295],[285,185]]) for(const lift of mesh.mapped ? [0] : [0,9.5]) {
        const {scale,cx,cy}=camera(w,h,yaw,t,lift,site);
        const margin=Math.min(cx+scale*left,w-cx-scale*right,
          cy+scale*(top-side*lift),h-cy-scale*(bottom-side*lift));
        assert.ok(margin>=0,site+" out of frame at yaw "+i+", pitch "+j+", lift "+lift);
      }
    }
  }
});

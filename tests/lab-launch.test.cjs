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
  assertScanPixel(cache.frame.colors[230*760+380],mesh.qr,0,0,0);
});

// Screen module coordinates are rotated back into the fixed rocket's X/Z plane.
function expected(qr,x,z,turn,code=sample) {
  let i=x,j=z;
  for(let k=0;k<turn;k++) [i,j]=[j,-i];
  if(Math.max(Math.abs(i),Math.abs(j))>20 || !code[j+20][i+20]) return qr.paper>>>0;
  return qr.ink[(j+20)*41+i+20];
}

// Require a wide light/dark gap throughout the textured cells and
// quiet zone. In the finder and alignment regions also match exact RGB.
const brightness=c=>((c&255)*54+(c>>>8&255)*183+(c>>>16&255)*19)/256;
function protectedMark(i,j) {
  return i>=0 && i<41 && j>=0 && j<41 &&
    ((i<8 && (j<8 || j>32)) || (i>32 && j<8) ||
      (Math.abs(i-34)<=2 && Math.abs(j-34)<=2));
}
function assertScanPixel(pixel,qr,x,z,turn,code=sample,where="") {
  let i=x,j=z;
  for(let k=0;k<turn;k++) {const save=i; i=j; j=-save;}
  i+=20; j+=20;
  const dark=i>=0 && i<41 && j>=0 && j<41 && code[j][i];
  if((pixel>>>24)!==255) assert.fail(where+" transparent scan at "+x+","+z);
  if(protectedMark(i,j) && pixel!==((dark ? qr.ink[j*41+i] : qr.paper)>>>0))
    assert.fail(where+" changed protected mark at "+i+","+j);
  const value=brightness(pixel);
  if(dark ? value>96 : value<200)
    assert.fail(where+" wrong QR brightness at "+x+","+z+" value "+value);
}

test("every model carries the QR and five modules of light quiet border at each quarter turn", () => {
  for(const site of sites) for(const [w,h] of [[561,432],[320,441]]) {
    const source=pads[site], model=source.mesh, f=frame(w,h,source);
    for(let turn=0;turn<4;turn++) {
      const view=camera(w,h,turn*Math.PI/2,1,0,site);
      renderPad(model,f,view,sample);
      const {scale,cx,cy}=view;
      for(let z=-25;z<=25;z++) for(let x=-25;x<=25;x++) {
        const u=Math.floor(cx+x*unit*scale), v=Math.floor(cy+z*unit*scale);
        assertScanPixel(f.colors[v*w+u],model.qr,x,z,turn,sample,site);
      }
    }
  }
});

test("every pixel of the QR and quiet border retains its binary class on every model", () => {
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
        const where=site+" turn "+turn;
        for(let v=startY;v<endY;v++) for(let u=startX;u<endX;u++) {
          const x=Math.round((u+.5-view.cx)/pitch), z=Math.round((v+.5-view.cy)/pitch);
          assertScanPixel(f.colors[v*w+u],mesh.qr,x,z,turn,code,where);
        }
      }
    }
  }
});

test("scanning retains visible surface variation within light and dark modules",()=>{
  for(const site of sites) {
    const source=pads[site], f=frame(640,670,source);
    const view=camera(f.w,f.h,0,1,0,site);
    renderPad(source.mesh,f,view,sample);
    const {cx,cy,scale}=view, pitch=unit*scale;
    const ranges=[{min:255,max:0,count:0},{min:255,max:0,count:0}];
    let textured=0;
    for(let j=0;j<41;j++) for(let i=0;i<41;i++) {
      if(protectedMark(i,j)) continue;
      const x=cx+(i-20)*pitch,y=cy+(j-20)*pitch;
      let lo=255,hi=0;
      // Avoid the edges where the adjacent module may have another class.
      for(let dy=-.3;dy<=.31;dy+=.15) for(let dx=-.3;dx<=.31;dx+=.15) {
        const p=f.colors[Math.floor(y+dy*pitch)*f.w+Math.floor(x+dx*pitch)];
        const b=brightness(p);
        lo=Math.min(lo,b); hi=Math.max(hi,b);
      }
      const range=ranges[Number(Boolean(sample[j][i]))];
      range.min=Math.min(range.min,lo); range.max=Math.max(range.max,hi); range.count++;
      if(hi-lo>=2) textured++;
    }
    assert.ok(ranges.every(r=>r.count>100 && r.max-r.min>=5),site+" has flat ink or paper");
    assert.ok(textured>20,site+" has no visible variation within modules");
  }
});

test("the same coloured parts are visible under both ink and paper when the QR changes",()=>{
  for(const site of sites) {
    const source=pads[site],{mesh}=source,{atlas}=mesh;
    const size=atlas.size,a=frame(size,size,source),b=frame(size,size,source);
    const view=camera(size,size,0,1,0,site);
    renderPad(mesh,a,view,sample);
    renderPad(mesh,b,view,inverse);
    const coverage=new Map();
    const pitch=unit*view.scale;
    for(let j=0;j<41;j++) for(let i=0;i<41;i++) {
      if(protectedMark(i,j)) continue;
      const x=Math.floor(view.cx+(i-20)*pitch),y=Math.floor(view.cy+(j-20)*pitch);
      const p=y*size+x,material=atlas.surface[2*p+1];
      const dark=(sample[j][i] ? a : b).colors[p],light=(sample[j][i] ? b : a).colors[p];
      const start=material*256;
      assert.ok(atlas.ink.subarray(start,start+256).includes(dark),site+" ink lost its material");
      assert.ok(atlas.paper.subarray(start,start+256).includes(light),site+" paper lost its material");
      coverage.set(material,(coverage.get(material)||0)+1);
    }
    assert.ok([...coverage.values()].filter(n=>n>=20).length>=3,site+" lacks distinct panels");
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

test("each site has its own high-contrast inks and light paper", () => {
  const papers=new Set(), inks=new Set();
  for(const site of sites) {
    const {qr,atlas}=pads[site].mesh;
    if(atlas) {
      const ground=Math.min(...Array.from(atlas.paper,luminance));
      const ink=Math.max(...Array.from(atlas.ink,luminance));
      assert.ok((ground+.05)/(ink+.05)>=7,site+" material contrast");
    }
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

test("hangar lighting stays on the machine and repeats after a flight",()=>{
  const source=pads.mecha,{mesh}=source,{rig}=mesh,{metal}=rig;
  const f=frame(344,388,source), g=frame(f.w,f.h,source);
  const view=(yaw,t)=>camera(f.w,f.h,yaw,t,0,"mecha");
  const front=view(0,0);
  renderPad(mesh,f,front,sample);
  const neutral={...mesh,rig:{...rig,metal:{...metal,
    texture:new Uint8Array(metal.texture.length).fill(128),
    shadows:new Float32Array(metal.shadows.length).fill(-100)}}};
  renderPad(neutral,g,front,sample);
  assert.deepEqual(f.z,g.z);
  let changed=0;
  for(let p=0;p<f.colors.length;p++) {
    if(!Number.isFinite(f.z[p])) assert.equal(f.colors[p],0);
    else if(Math.abs((f.colors[p]&255)-(g.colors[p]&255))>12) changed++;
  }
  assert.ok(changed>1500,"visible reflections and occlusion");
  renderPad(mesh,g,view(.6,.32),sample);
  renderPad(mesh,g,front,sample);
  assert.deepEqual(g.colors,f.colors,"surface wear must not flicker or drift");
  renderPad(mesh,f,view(0,1),sample);
  renderPad(neutral,g,view(0,1),sample);
  // The scan may retain reflections, but both lighting setups must carry
  // the same readable code at every module centre.
  const {cx,cy,scale}=view(0,1);
  for(let z=-25;z<=25;z++) for(let x=-25;x<=25;x++) {
    const p=Math.floor(cy+z*unit*scale)*f.w+Math.floor(cx+x*unit*scale);
    assertScanPixel(f.colors[p],mesh.qr,x,z,0);
    assertScanPixel(g.colors[p],mesh.qr,x,z,0);
  }
});

test("curved armour shares unit normals, while seams and scan pixels stay independent",()=>{
  const source=pads.mecha,{mesh}=source,{rig,faces}=mesh;
  const normals=rig.normals.slice(),smooth=rig.metal.smooth;
  const rounded=new Set();
  for(let i=0,k=0;i<faces.length;i+=5,k+=4) {
    if(!normals[k+3]) continue;
    normals[k+3]=0;
    const joint=rig.joints[faces[i]/3];
    assert.ok(joint>0,"dock stays flat");
    rounded.add(rig[joint-1].pose.flight?.name);
    for(let j=0;j<4;j++) {
      const p=faces[i+j]/3*4;
      assert.ok(Math.abs(Math.hypot(smooth[p],smooth[p+1],smooth[p+2])-127)<1);
    }
  }
  for(const name of ["helmet","chest","portShell","starboardShell","claw","drill"])
    assert.ok(rounded.has(name),name);
  const flat={...mesh,rig:{...rig,normals}};
  const a=frame(320,360,source), b=frame(a.w,a.h,source);
  for(const t of [0,1]) {
    const view=camera(a.w,a.h,t ? 0 : -.48,t,0,"mecha");
    renderPad(mesh,a,view,sample);
    renderPad(flat,b,view,sample);
    assert.deepEqual(a.z,b.z);
    let changed=0;
    for(let p=0;p<a.colors.length;p++) if(a.colors[p]!==b.colors[p]) changed++;
    if(t===0) assert.ok(changed>1000,"smooth normals affect visible highlights");
    else {
      const {cx,cy,scale}=view;
      for(let z=-25;z<=25;z++) for(let x=-25;x<=25;x++) {
        const p=Math.floor(cy+z*unit*scale)*a.w+Math.floor(cx+x*unit*scale);
        assertScanPixel(a.colors[p],mesh.qr,x,z,0);
        assertScanPixel(b.colors[p],mesh.qr,x,z,0);
      }
    }
  }
});

test("all four swept wings fold inside the battery bays",()=>{
  const mesh=pads.mecha.mesh, standing=posedPositions(mesh,0), folded=posedPositions(mesh,.65);
  for(const side of [-1,1]) {
    const tips=new Set();
    for(let i=mesh.vehicle;i<standing.length;i+=3) {
      const x=side*standing[i],y=standing[i+1];
      if(!((x>11 && y>31) || (x>14 && y<16))) continue;
      tips.add(mesh.rig.joints[i/3]);
      assert.ok(Math.abs(folded[i])<3.46 && folded[i+1]<3 && Math.abs(folded[i+2])<=7.65);
    }
    assert.equal(tips.size,2,"two separately hinged stabilisers on each side");
  }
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
    assertScanPixel(f.colors[i],mesh.qr,x,z,0,sample,"folded body");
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

test("data fragments travel with the hardware throughout release and reassembly",()=>{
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
    if(t===.28) {
      assert.ok(regions[0]>500 && regions[2]>500,"printed surfaces travel to both flanks");
      assert.equal(regions[1],0,"no ink left suspended at the centre");
    } else assert.ok(regions[1]>500,"printed torso at "+t);
    if(t>=.48) assert.ok(regions.every(n=>n>500),"spread across both flanks at "+t+": "+regions);
  }
});

const torsoFlights=["spine","portBank","starboardBank","waist","chest","reactor","keel"];

test("limbs fly independently and dock in different bays across the chassis",()=>{
  const {rig,xyz,vehicle}=pads.mecha.mesh;
  const flights=rig.filter(joint=>joint.pose.flight && !torsoFlights.includes(joint.pose.flight.name));
  assert.equal(flights.length,13);
  const landings=new Set(), crossings=new Map();
  for(const {pose} of flights) {
    const {name,center:[x,y,z],dock}=pose.flight;
    const matrix=new Float32Array(16);
    const at=t=>{
      pose(t,matrix,0);
      const [a,b,c,,d,e,f,,g,h,i,,u,v,w]=matrix;
      const determinant=a*(e*i-f*h)-d*(b*i-c*h)+g*(b*f-c*e);
      assert.ok(Math.abs(determinant-1)<1e-5);
      return [a*x+d*y+g*z+u,b*x+e*y+h*z+v,c*x+f*y+i*z+w];
    };
    const [X,Y,Z]=at(0);
    if(name==="helmet") assert.ok(z-Z>5 && Y-y>12);
    else assert.ok(X*x<0 && Math.abs(x-X)>8,name+" crosses to the other side");
    if(name.endsWith("Boot")) assert.ok(y>11 && Y<9,"boots form the roof");
    else if(name.endsWith("Hip")) assert.ok(y>Y && y>11 && Y<12,"thighs turn over onto the roof");
    else if(name!=="helmet") assert.ok(y<7 && Y>10,"upper limbs and turbines form the base");
    let far=0;
    for(let step=1;step<=64;step++) {
      const [a,b,c]=at(step/100);
      far=Math.max(far,Math.hypot(a,c));
      if(X*a<0 && !crossings.has(name)) crossings.set(name,[Math.round(b/4),Math.round(c/4)].join(","));
    }
    assert.ok(far>18,name+" clears the core");
    at(dock);
    assert.ok(matrix.every((v,k)=>Math.abs(v-(k%5===0 ? 1 : 0))<1e-6),"docked at "+dock);
    landings.add(dock);
  }
  assert.ok(landings.size>=10);
  assert.ok(new Set(crossings.values()).size>=9,"paths cross at different heights and depths");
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

test("all seven torso assemblies leave the centre and reassemble with the limbs",()=>{
  const {rig,xyz,vehicle}=pads.mecha.mesh;
  const flights=rig.filter(j=>torsoFlights.includes(j.pose.flight?.name));
  assert.deepEqual(flights.map(j=>j.pose.flight.name).sort(),torsoFlights.slice().sort());
  const m=new Float32Array(16);
  for(const {pose} of flights) {
    const {name,center:[x,y,z],start,dock}=pose.flight;
    const point=t=>{
      pose(t,m,0);
      return [0,1,2].map(k=>m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12]);
    };
    const initial=point(start), mid=point(.29), final=point(dock);
    assert.ok(Math.hypot(...mid.map((v,k)=>v-initial[k]))>12,name+" leaves its original position");
    assert.ok(Math.hypot(...mid.map((v,k)=>v-final[k]))>10,name+" flies through the midpoint");
    assert.ok(final.every((v,k)=>Math.abs(v-[x,y,z][k])<1e-5),name+" docks in bind space");
    assert.ok(m.every((v,k)=>Math.abs(v-(k%5===0 ? 1 : 0))<1e-5),name+" locks rigidly");
  }
  // Check the actual posed mesh, excluding the stationary docking platform.
  // No central frame, battery bank, chest or waist should remain in the core.
  const posed=posedPositions(pads.mecha.mesh,.29);
  for(let p=vehicle;p<xyz.length;p+=3) {
    const x=posed[p],y=posed[p+1],z=posed[p+2];
    assert.ok(!(Math.abs(x)<2.5 && y>9 && y<23 && Math.abs(z)<2.5),
      "central stack should be empty at mid-flight");
  }
});

test("the workshop is visible through the centre during the flypast",()=>{
  const source=pads.mecha,f=frame(400,400,source);
  for(const t of [.24,.26,.28,.30,.32]) {
    renderPad(source.mesh,f,camera(f.w,f.h,0,t,0,"mecha"),sample);
    for(let y=176;y<224;y++) for(let x=176;x<224;x++)
      assert.equal(f.z[y*f.w+x],-Infinity,"clear central window at "+t);
  }
});

test("each jet stays on its casting, steers with travel and retracts for QR scanning",()=>{
  const {rig}=pads.mecha.mesh;
  const engines=rig.filter(j=>j.pose.jet);
  const parts=rig.filter(j=>j.pose.flight);
  assert.equal(engines.length,20);
  assert.equal(parts.length,20);
  for(const name of torsoFlights)
    assert.ok(engines.some(j=>j.pose.jet.name===name),"jet for "+name);
  for(const {pose} of parts) {
    const flight=pose.flight;
    const jet=engines.find(j=>j.pose.jet===flight);
    assert.ok(jet,flight.name);
    const base=new Float32Array(16),m=new Float32Array(16);
    const {center:[x,y,z],start,dock}=flight;
    for(const t of [0,start,.25,.35,dock,1]) {
      pose(t,base,0);
      jet.pose(t,m,0);
      for(let k=0;k<3;k++)
        assert.ok(Math.abs(base[k]*x+base[k+4]*y+base[k+8]*z+base[k+12]-m[k+12])<1e-4);
      if(t<=start || t>=dock) {
        assert.equal(jet.pose.thrust,0);
        assert.ok(m.slice(0,12).every(v=>v===0));
        continue;
      }
      assert.ok(jet.pose.thrust>.4);
      const forward=m.slice(4,7);
      assert.ok(Math.hypot(...forward)>.6);
      jet.pose(t,m,0,.5);
      assert.ok(m[5]<0 && Math.abs(m[4])+Math.abs(m[6])<1e-5,"hover while turning");
      jet.pose(t,m,0,1);
      assert.ok(m[4]*forward[0]+m[6]*forward[2]<0,"reverse jet");
    }
  }
});

test("every plume follows its projected nozzle when reversing or rotating mid-flight",()=>{
  const pad=buildPad("mecha"),{rig}=pad.mesh;
  const gpu={canvas:{},draw(view){ rig.update(view.t); return true; }};
  const cache={pad,site:"mecha",gpu}, origins=[];
  const gradient={addColorStop(){}};
  const ctx={
    save(){},restore(){},scale(){},rotate(){},drawImage(){},fillRect(){},beginPath(){},
    moveTo(){},lineTo(){},bezierCurveTo(){},fill(){},translate(x,y){origins.push([x,y]);},
    createLinearGradient:()=>gradient,createRadialGradient:()=>gradient
  };
  const coast={paint(){}};
  for(const [progress,yaw] of [[.32,0],[.31,0],[.31,1.4],[.23,1.4],[.65,0]]) {
    origins.length=0;
    drawLaunch(ctx,{w:350,h:410,time:0,progress,yaw,arrival:0,grid:sample,coast,site:"mecha"},cache);
    if(progress===.65) {
      assert.equal(origins.length,0);
      continue;
    }
    if(progress===.31) assert.ok(rig.jetTurn>0 && rig.jetTurn<1);
    if(progress===.23) assert.equal(rig.jetTurn,1);
    const {c,s,up,side,cx,cy}=cache.view;
    assert.deepEqual(origins.shift(),[cx,cy]);
    assert.equal(origins.length,20);
    for(const [j,{pose}] of rig.entries()) {
      if(!pose.jet) continue;
      const k=16*(j+1), m=rig.transforms;
      const [x,y,z]=[0,1,2].map(a=>m[k+12+a]+4*m[k+4+a]);
      const [u,v]=origins.shift();
      assert.ok(Math.abs(u-(c*x-s*z))<1e-5);
      assert.ok(Math.abs(v-(up*(s*x+c*z)-side*y))<1e-5);
    }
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

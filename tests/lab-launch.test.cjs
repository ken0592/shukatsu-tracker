const test = require("node:test");
const assert = require("node:assert/strict");
const { buildPad, camera, renderPad, drawLaunch } = require("../lab-launch.js");
const { matrix } = require("../lab-invite-qr.js");

const sites = ["harbor","polar","mesa","lunar"];
const pads = Object.fromEntries(sites.map(site=>[site,buildPad(site)]));
const pad = pads.harbor, mesh = pad.mesh;
const sample = matrix("https://example.test/#lab=ABCDEFGHIJKLMNOPQRSTUV");
const inverse = sample.map(row=>row.map(v=>!v));
const unit = .3;

function frame(w,h,source=pad) {
  return source.frame(w,h,{data:new Uint8ClampedArray(w*h*4)});
}

test("side rotation keeps a constant lens and overhead scans use the exact original framing", () => {
  for(const [w,h] of [[320,370],[740,530],[285,530]]) {
    const scale=camera(w,h,0,0).scale;
    for(let i=1;i<=80;i++) {
      const yaw=i*Math.PI/40;
      assert.equal(camera(w,h,yaw,0).scale,scale);
      if(i%20===0)
        assert.ok(Math.abs(camera(w,h,yaw,1).scale-Math.min(w,h)/(53.2*unit))<1e-8);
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
  draw(1,false);
  assert.equal(cache.frame.w,760);
  assert.equal(cache.frame.colors[230*760+380],expected(mesh.qr,0,0,0));
});

// Screen module coordinates are rotated back into the fixed rocket's X/Z plane.
function expected(qr,x,z,turn,code=sample) {
  let i=x,j=z;
  for(let k=0;k<turn;k++) [i,j]=[j,-i];
  if(Math.max(Math.abs(i),Math.abs(j))>20 || !code[j+20][i+20]) return qr.paper>>>0;
  return qr.ink[(j+20)*41+i+20];
}

test("every vehicle carries the exact QR and five modules of quiet border at each quarter turn", () => {
  for(const site of sites) for(const [w,h] of [[561,432],[320,441]]) {
    const source=pads[site], model=source.mesh, f=frame(w,h,source);
    for(let turn=0;turn<4;turn++) {
      const view=camera(w,h,turn*Math.PI/2,1);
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

test("every pixel of the QR and quiet border uses the correct paint on every vehicle", () => {
  // At this non-integral scale no pixel centre lands on a module boundary.
  const w=316, h=346;
  const light=sample.map(row=>row.map(()=>false));
  const dark=sample.map(row=>row.map(()=>true));
  for(const site of sites) {
    const source=pads[site], {mesh}=source, f=frame(w,h,source);
    for(let turn=0;turn<4;turn++) {
      const view=camera(w,h,turn*Math.PI/2,1);
      const pitch=view.scale*unit;
      const half=Math.round(25.5*pitch);
      for(const code of [light,dark,sample]) {
        renderPad(mesh,f,view,code);
        for(let v=h/2-half;v<h/2+half;v++) for(let u=w/2-half;u<w/2+half;u++) {
          const x=Math.round((u+.5-view.cx)/pitch), z=Math.round((v+.5-view.cy)/pitch);
          assert.equal(f.colors[v*w+u],expected(mesh.qr,x,z,turn,code),
            site+" turn "+turn+" pixel "+u+","+v);
        }
      }
    }
  }
});

test("each exhaust plume originates at an engine bell on its own airframe", () => {
  for(const site of sites) {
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
  assert.equal(papers.size,4);
  assert.equal(inks.size,4);
});

test("all four vehicles have distinct front silhouettes", () => {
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

test("every site has a physical rocket face for every QR module", () => {
  for(const site of sites) {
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

test("every rocket stays in frame throughout orbit, pitch and liftoff", () => {
  for(const site of sites) {
    const {mesh}=pads[site], {xyz,vehicle}=mesh;
    for(let i=0;i<8;i++) for(let j=0;j<=10;j++) {
      const yaw=i*Math.PI/4, t=j/10;
      const {c,s,up,side}=camera(1,1,yaw,t);
      // Project the actual vehicle vertices once. Scale and lift are applied
      // below for each viewport without rasterizing the scene.
      let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
      for(let k=vehicle;k<xyz.length;k+=3) {
        const x=xyz[k], y=xyz[k+1], z=xyz[k+2];
        const u=c*x-s*z, v=up*(s*x+c*z)-side*y;
        left=Math.min(left,u); right=Math.max(right,u);
        top=Math.min(top,v); bottom=Math.max(bottom,v);
      }
      for(const [w,h] of [[194,295],[285,185]]) for(const lift of [0,9.5]) {
        const {scale,cx,cy}=camera(w,h,yaw,t,lift);
        const margin=Math.min(cx+scale*left,w-cx-scale*right,
          cy+scale*(top-side*lift),h-cy-scale*(bottom-side*lift));
        assert.ok(margin>=0,site+" out of frame at yaw "+i+", pitch "+j+", lift "+lift);
      }
    }
  }
});

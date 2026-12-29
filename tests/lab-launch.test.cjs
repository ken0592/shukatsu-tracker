const test = require("node:test");
const assert = require("node:assert/strict");
const { buildPad, camera, renderPad } = require("../lab-launch.js");
const { matrix } = require("../lab-invite-qr.js");

const pad = buildPad(), mesh = pad.mesh;
const sample = matrix("https://example.test/#lab=ABCDEFGHIJKLMNOPQRSTUV");
const inverse = sample.map(row=>row.map(v=>!v));
const unit = .3;

function frame(w,h) {
  return pad.frame(w,h,{data:new Uint8ClampedArray(w*h*4)});
}

// Screen module coordinates are rotated back into the fixed rocket's X/Z plane.
function expected(x,z,turn) {
  let i=x,j=z;
  for(let k=0;k<turn;k++) [i,j]=[j,-i];
  if(Math.max(Math.abs(i),Math.abs(j))>20 || !sample[j+20][i+20]) return mesh.qr.paper>>>0;
  return mesh.qr.ink[(j+20)*41+i+20];
}

test("the fixed vehicle carries all QR modules and five modules of quiet border at each quarter turn", () => {
  for(const [w,h] of [[561,432],[320,441]]) {
    const f=frame(w,h);
    for(let turn=0;turn<4;turn++) {
      const view=camera(w,h,turn*Math.PI/2,1);
      renderPad(mesh,f,view,sample);
      const {scale,cx,cy}=view;
      for(let z=-25;z<=25;z++) for(let x=-25;x<=25;x++) {
        const u=Math.floor(cx+x*unit*scale), v=Math.floor(cy+z*unit*scale);
        assert.equal(f.colors[v*w+u],expected(x,z,turn),
          "turn "+turn+", module "+x+","+z+" at "+w+"x"+h);
      }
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
  for(const site of ["harbor","polar","mesa","lunar"]) {
    const {qr}=buildPad(site).mesh;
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

test("all sites have the same flight geometry and identical code pixels after thresholding", () => {
  const w=316, h=346, expected=frame(w,h);
  const flight=mesh.xyz.subarray(mesh.vehicle);
  for (const site of ["polar","mesa","lunar"]) {
    const other=buildPad(site), model=other.mesh;
    const inks=new Set(model.qr.ink);
    assert.deepEqual(model.xyz.subarray(model.vehicle),flight);
    const picture=other.frame(w,h,{data:new Uint8ClampedArray(w*h*4)});
    for(let turn=0;turn<4;turn++) {
      const view=camera(w,h,turn*Math.PI/2,1);
      renderPad(model,picture,view,sample);
      renderPad(mesh,expected,view,sample);
      const half=Math.floor(25.5*unit*view.scale);
      for(let y=h/2-half;y<h/2+half;y++) {
        const a=y*w+w/2-half, b=a+2*half;
        for(let p=a;p<b;p++) {
          const dark=expected.colors[p] !== (mesh.qr.paper>>>0);
          const pixel=picture.colors[p];
          if(dark) assert.ok(inks.has(pixel));
          else assert.equal(pixel,model.qr.paper>>>0);
        }
      }
    }
  }
});

test("every code face belongs to the rocket and every module has a physical face", () => {
  const seen=new Set();
  assert.ok(mesh.firstFace>0 && mesh.firstFace%5===0 && mesh.vehicle>0);
  for(let i=0;i<mesh.faces.length;i+=5) {
    const paint=mesh.faces[i+4];
    if(paint<0) continue;
    assert.ok(i>=mesh.firstFace && paint<1681);
    for(let j=0;j<4;j++) assert.ok(mesh.faces[i+j]>=mesh.vehicle);
    seen.add(paint);
  }
  assert.equal(seen.size,1681);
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

test("the whole fixed rocket stays in frame throughout orbit, pitch and liftoff", () => {
  for(const [w,h] of [[194,295],[285,185]]) {
    const f=frame(w,h);
    for(let i=0;i<8;i++) for(let j=0;j<=10;j++) for(const lift of [0,9.5]) {
      const view=camera(w,h,i*Math.PI/4,j/10,lift);
      renderPad(mesh,f,view,sample);
      let margin=Infinity;
      for(let k=mesh.vehicle;k<f.vertices.length;k+=3) {
        const x=f.vertices[k], y=f.vertices[k+1];
        margin=Math.min(margin,x,y,w-x,h-y);
      }
      assert.ok(margin>=0,"out of frame at yaw "+i+", pitch "+j+", lift "+lift);
    }
  }
});

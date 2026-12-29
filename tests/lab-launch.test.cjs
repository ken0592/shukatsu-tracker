const test = require("node:test");
const assert = require("node:assert/strict");
const { buildPad, camera, renderPad } = require("../lab-launch.js");
const { matrix } = require("../lab-invite-qr.js");

const pad = buildPad();
const sample = matrix("https://example.test/#lab=ABCDEFGHIJKLMNOPQRSTUV");

function frame(w, h) {
  return pad.frame(w, h, {data:new Uint8ClampedArray(w*h*4)});
}

test("all 1,681 modules and the white border line up from each of the four sides", () => {
  for (const [w,h] of [[561,432],[320,441]]) {
    const f=frame(w,h);
    for (let side=0; side<4; side++) {
      const view=camera(w,h,side*Math.PI/2,1,0);
      renderPad(pad.mesh,f,view,sample);
      const {scale,cx,cy}=view;
      for (let z=-4;z<45;z++) for (let x=-4;x<45;x++) {
        let i=x, j=z;
        for(let turn=0; turn<side; turn++) [i,j]=[j,40-i];
        const ink=Boolean(sample[j]?.[i]);
        const u=Math.floor(cx+(x-20)*scale), v=Math.floor(cy+(z-20)*scale);
        const k=(v*w+u)*4;
        assert.equal(f.image.data[k+3],255);
        assert.equal(ink ? f.image.data[k+2]<40 : f.image.data[k]>245,true,
          "side "+side+", column "+x+", row "+z);
      }
      // The rails and both seams are closed. No background shows
      // through even between sub-faces smaller than a single pixel.
      for(let v=Math.ceil(cy-25*scale);v<cy+25*scale;v++)
        for(let u=Math.ceil(cx-25*scale);u<cx+25*scale;u++)
          assert.equal(f.image.data[4*(v*w+u)+3],255);
    }
  }
});

test("each QR cell belongs to exactly one of the three rocket shells", () => {
  const seen=new Set();
  for(const shell of pad.mesh.shells) {
    const ids=new Set();
    for(const {faces} of shell.bands) for(const {x,y,code} of faces) {
      if(!code) continue;
      assert.ok(x>=0 && x<41 && y>=0 && y<41);
      ids.add(y*41+x);
    }
    assert.equal(ids.size,41*(shell.side ? 9 : 23));
    for(const id of ids) { assert.ok(!seen.has(id)); seen.add(id); }
  }
  assert.equal(seen.size,1681);
});

test("only the three shells react to the invitation, from liftoff to full deployment", () => {
  const a=frame(313,298), b=frame(313,298), stand=frame(313,298);
  const inverted=sample.map(row=>row.map(v=>!v));
  const fixed={...pad.mesh,shells:[],size:0};
  for (const t of [0,.27,.56,.8,.99,1]) {
    const view=camera(a.w,a.h,0,t);
    renderPad(pad.mesh,a,view,sample);
    renderPad(pad.mesh,b,view,inverted);
    assert.deepEqual(a.z,b.z);
    let changed=0;
    for (let k=0;k<a.z.length;k++) {
      if(a.colors[k]!==b.colors[k]) changed++;
    }
    assert.ok(changed>1000,"pattern missing at "+t);
    if(t===0) {
      const view=camera(a.w,a.h,0,0);
      const empty={...stand,skin:new Float32Array(0)};
      renderPad(fixed,empty,view,sample);
      let compared=0;
      for(let k=0;k<a.z.length;k++) {
        if(stand.colors[k] && stand.z[k]===a.z[k]) {
          assert.equal(a.colors[k],b.colors[k]);
          compared++;
        }
      }
      assert.ok(compared>1000);
    }
    if(t===1) {
      renderPad({...pad.mesh,faces:[]},stand,view,sample);
      assert.deepEqual(stand.colors,a.colors);
    }
  }
});

test("the rocket, both boosters and all unfolded edges stay in frame", () => {
  for(const [w,h] of [[194,295],[285,185]]) {
    const f=frame(w,h);
    for(let i=0;i<8;i++) for(let j=0;j<=10;j++) {
      const t=j/10;
      const view=camera(w,h,i*Math.PI/4,t,j===0?9.5:0);
      renderPad(pad.mesh,f,view,sample);
      let margin=Infinity;
      for(let k=0;k<f.skin.length;k+=3) {
        const x=f.skin[k], y=f.skin[k+1];
        margin=Math.min(margin,x,y,w-x,h-y);
      }
      assert.ok(margin>=0,"out of frame at yaw "+i+", tilt "+j);
    }
  }
});

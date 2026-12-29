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
      // The centre of the code really is the roof of the vehicle.
      assert.ok(f.z[Math.floor(cy)*w+Math.floor(cx)]>44);
    }
  }
});

test("the same pad and rocket carry the projected pattern through the entire tilt", () => {
  const a=frame(313,298), b=frame(313,298);
  const inverted=sample.map(row=>row.map(v=>!v));
  for (const t of [0,.27,.56,.8,.99,1]) {
    const view=camera(a.w,a.h,0,t,0);
    renderPad(pad.mesh,a,view,sample);
    renderPad(pad.mesh,b,view,inverted);
    assert.deepEqual(a.z,b.z);
    let changed=0,high=0;
    for (let k=0;k<a.z.length;k++) {
      if(a.image.data[4*k]===b.image.data[4*k]) continue;
      changed++;
      const v=(Math.floor(k/a.w)+.5-view.cy)/view.scale;
      if(a.z[k]*view.up-v*view.side>34) high++;
    }
    assert.ok(changed>1000 && high>10,"pattern missing at "+t);
  }
});

test("the vehicle and service tower stay in frame during turns, flight and tilt", () => {
  const {xyz,vehicle}=pad.mesh;
  for (const [w,h] of [[320,480],[604,350]]) for(const lift of [0,9.5]) {
    for(let i=0; i<16; i++) for(let j=0; j<=10; j++) {
      const {scale,cx,cy,c,s,up,side}=camera(w,h,i*Math.PI/8,j/10,lift);
      let margin=Infinity;
      for(let k=0; k<xyz.length; k+=3) {
        const x=xyz[k], y=xyz[k+1]+(k>=vehicle ? lift : 0), z=xyz[k+2];
        const u=cx+scale*(c*x-s*z), v=cy+scale*(up*(s*x+c*z)-side*y);
        margin=Math.min(margin,u,v,w-u,h-v);
      }
      assert.ok(margin>=0,"out of frame at yaw "+i+", tilt "+j);
    }
  }
});

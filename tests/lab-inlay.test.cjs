const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { setArtwork, loadArtwork, inlay, castRelief } = require("../lab-inlay.js");
const { buildPad, camera, renderPad } = require("../lab-launch.js");
const { matrix } = require("../lab-invite-qr.js");

const sites = ["harbor","polar","mesa","lunar","pagoda","clock","mecha","jelly"];
const n = 612;
const luminance = c => .25*(c&255)+.57*(c>>>8&255)+.18*(c>>>16&255);
const codes = [
  matrix("https://example.test/#lab=ABCDEFGHIJKLMNOPQRSTUV"),
  matrix("https://example.test/#lab=ZYXWVUTSRQPONMLKJIHGFE")
];

// Deliberately vivid pigments and fine variation, with no embedded QR.
function artwork() {
  const rgba = new Uint8ClampedArray(n*n*4);
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const k=4*(y*n+x), v=(x*3+y*7)%31;
    const red=x<n/2;
    rgba[k]=red ? 205+v : 19+v;
    rgba[k+1]=red ? 26+v : 116+v;
    rgba[k+2]=red ? 53+v : 209+v;
    rgba[k+3]=255;
  }
  return rgba;
}
const rgba=artwork();

test("adjacent cells share a sculpted edge while invitation centres stay fixed",()=>{
  const {mesh}=buildPad("mesa");
  setArtwork(mesh,rgba);
  const art=mesh.atlas.art, grid=codes[0].map(row=>row.slice());
  const other=grid.map(row=>row.slice());
  grid[20][20]=other[20][20]=grid[20][21]=true;
  other[20][21]=false;
  const solid=castRelief(art,grid), gap=castRelief(art,other);
  const x=25*12,y=25*12;
  assert.equal(castRelief(art,grid),solid,"an orbit reuses the same relief");
  assert.notEqual(solid,gap);
  assert.equal(solid[(y+6)*n+x+6],gap[(y+6)*n+x+6],"centre stays dark");
  assert.ok(luminance(solid[(y+6)*n+x+18])<luminance(gap[(y+6)*n+x+18]));
  // The bit on the left did not change. Its edge must respond to its
  // neighbour, which is impossible with a texture per isolated square.
  let changed=0;
  for(let j=0;j<12;j++) for(let i=8;i<12;i++) {
    const k=(y+j)*n+x+i;
    if(solid[k]!==gap[k]) changed++;
  }
  assert.ok(changed>8,"neighbour shapes the same panel");
  assert.equal(solid[0],gap[0],"no relief in the quiet margin");
});

test("exposure adapts to the paint around a stroke, including at the centre of a dark cell",()=>{
  const {mesh}=buildPad("mesa");
  const grid=codes[0].map(row=>row.slice());
  grid[20][20]=true;
  const pixel=(25*12+6)*n+25*12+6;
  function sample(background) {
    const paint=new Uint8ClampedArray(n*n*4).fill(background);
    // The same grey stroke crosses two different backgrounds. The
    // original pixel at the sample point must be identical in both.
    for(let y=0;y<n;y++) paint.fill(115,4*(y*n+305),4*(y*n+307));
    setArtwork(mesh,paint);
    const art=mesh.atlas.art;
    assert.equal(art.base[pixel]&255,115);
    return luminance(castRelief(art,grid)[pixel]);
  }
  const dark=sample(24),bright=sample(220);
  assert.ok(dark<113 && bright<113);
  assert.ok(dark>bright+20,"the surrounding paint determines how much to darken the stroke");
});

test("the scan view has no second layer of square ink under the artwork",()=>{
  const {mesh}=buildPad("clock");
  setArtwork(mesh,rgba);
  const grid=codes[0].map(row=>row.slice());
  grid[20][20]=true;
  grid[20][21]=false;
  for(const focus of [0,1]) {
    const sample=u=>inlay(mesh,grid,u,20.5,0xff8090a0,12,1,0,focus);
    assert.ok(luminance(sample(20.5))<113 && luminance(sample(21.5))>163);
    const left=sample(21-.00001),right=sample(21+.00001);
    for(const shift of [0,8,16])
      assert.ok(Math.abs((left>>>shift&255)-(right>>>shift&255))<=1);
  }
});

test("all eight artwork assets are nonempty WebP files",()=>{
  for(const site of sites) {
    const bytes=fs.readFileSync(path.join(__dirname,"../assets/lab-inlay",site+".webp"));
    assert.ok(bytes.length>32,site);
    assert.equal(bytes.toString("ascii",0,4),"RIFF",site);
    assert.equal(bytes.toString("ascii",8,12),"WEBP",site);
    assert.equal(bytes.readUInt32LE(4)+8,bytes.length,site);
  }
});

test("the illustrated border only paints outside the code and follows the same camera",()=>{
  const {mesh}=buildPad("mesa");
  setArtwork(mesh,rgba);
  const {frame}=mesh.atlas.art;
  assert.equal(frame.length,n*n);
  // The 68-module paper is registered at nine texels per module.
  // No opaque pixels in its central opening, including the finder rims.
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const radius=Math.max(Math.abs(x+.5-n/2),Math.abs(y+.5-n/2))/9;
    const alpha=frame[x+y*n]>>>24;
    if(radius<23.5 && alpha) assert.fail("covered centre at "+x+","+y);
    if(radius>25.5 && alpha!==255) assert.fail("unpainted edge at "+x+","+y);
  }
  for(const [w,h] of [[320,350],[435,390],[680,736],[1120,925]]) {
    const regular=camera(w,h,0,0,0,"mesa");
    assert.deepEqual(camera(w,h,0,0,0,"mesa",true),regular);
    for(let turn=0;turn<4;turn++) {
      const view=camera(w,h,turn*Math.PI/2,1,0,"mesa",true);
      const half=view.scale*.3*25.5;
      assert.ok(view.cx>=half && view.cx+half<=w && view.cy>=half && view.cy+half<=h);
    }
  }
});

test("painted lines cross all four sides without a rectangular wash or a sampling seam",()=>{
  const {mesh}=buildPad("mesa");
  // A pair of dark brush strokes on light paper, crossing the data
  // boundary at the four side midpoints, well away from the finders.
  const lines=new Uint8ClampedArray(4*n*n).fill(255);
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    if(Math.min(Math.abs(x+.5-n/2),Math.abs(y+.5-n/2))>=3) continue;
    lines.set([32,18,56,255],4*(y*n+x));
  }
  setArtwork(mesh,lines);
  for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]) {
    const sample=(radius,offset=0)=>inlay(mesh,codes[0],
      20.5+radius*dx-offset*dy,20.5+radius*dy+offset*dx,0xff8090a0,12,1,0,1);
    const a=sample(20.5-.00001),b=sample(20.5+.00001);
    for(const shift of [0,8,16])
      assert.ok(Math.abs((a>>>shift&255)-(b>>>shift&255))<=1);
    for(const radius of [20.5,21.5,23.5,25]) {
      assert.ok(luminance(sample(radius))<140,"stroke visible at "+radius);
      assert.ok(luminance(sample(radius,1))>163,"paper visible at "+radius);
    }
    // Check the paper where it overlaps the 3D surface as well.
    const frame=mesh.atlas.art.frame;
    assert.ok(luminance(frame[(n/2+dy*227)*n+n/2+dx*227])<60);
  }
});

test("artwork has fixed dimensions and retains pigment within both QR bands",()=>{
  const source=buildPad("harbor"), {mesh}=source;
  assert.throws(()=>setArtwork(mesh,new Uint8Array(4)),RangeError);
  setArtwork(mesh,rgba);
  assert.equal(mesh.atlas.art.size,n);
  let redDark=0,blueDark=0,redLight=0,blueLight=0;
  for(const code of codes) for(let turn=0;turn<4;turn++) {
    // Rotate screen coordinates into the model's fixed texture coordinates.
    for(let y=-5;y<46;y++) for(let x=-5;x<46;x++) {
      let i=x-20,j=y-20;
      for(let k=0;k<turn;k++) [i,j]=[j,-i];
      i+=20; j+=20;
      const dark=i>=0 && i<41 && j>=0 && j<41 && code[j][i];
      for(const offset of [0,.24,-.24]) {
        const pixel=inlay(mesh,code,i+.5+offset,j+.5,0xff8090a0,12,1,0);
        assert.equal(pixel>>>24,255);
        const l=luminance(pixel);
        assert.ok(dark ? l<113 : l>163,
          "wrong luminance at "+i+","+j+" turn "+turn+" value "+l);
        if(offset===0 && i>=8 && i<32 && j>=8 && j<32) {
          const r=pixel&255,g=pixel>>>8&255,b=pixel>>>16&255;
          if(r>b+10) { if(dark) redDark++; else redLight++; }
          if(b>r+10) { if(dark) blueDark++; else blueLight++; }
        }
      }
    }
  }
  assert.ok(redDark && blueDark && redLight && blueLight,"both pigments survive both exposures");
});

test("projected QR centres and five-module margin remain readable after artwork loads",()=>{
  let art;
  for(const site of sites) {
    const pad=buildPad(site), {mesh}=pad;
    if(!art) { setArtwork(mesh,rgba); art=mesh.atlas.art; }
    else mesh.atlas.art=art;
    const w=380,h=412,frame=pad.frame(w,h,{data:new Uint8ClampedArray(w*h*4)});
    for(const code of codes) for(let turn=0;turn<4;turn++) {
      const view=camera(w,h,turn*Math.PI/2,1,0,site);
      renderPad(mesh,frame,view,code);
      for(let y=-5;y<46;y++) for(let x=-5;x<46;x++) {
        let i=x-20,j=y-20;
        for(let k=0;k<turn;k++) [i,j]=[j,-i];
        i+=20; j+=20;
        const dark=i>=0 && i<41 && j>=0 && j<41 && code[j][i];
        const u=Math.floor(view.cx+(x-20)*.3*view.scale);
        const v=Math.floor(view.cy+(y-20)*.3*view.scale);
        const pixel=frame.colors[v*w+u], l=luminance(pixel);
        if((pixel>>>24)!==255 || (dark ? l>=113 : l<=163))
          assert.fail(site+" turn "+turn+" at "+x+","+y+" luminance "+l);
      }
    }
  }
});

test("large finder cores suppress local highlights without flattening the entire motif",()=>{
  const {mesh}=buildPad("mecha");
  setArtwork(mesh,rgba);
  const small=camera(360,410,0,1,0,"mecha").focus;
  const large=camera(1120,925,0,1,0,"mecha").focus;
  const sample=(i,j,focus)=>inlay(mesh,codes[0],i+.5,j+.5,0xffb0a080,15,1,0,focus);
  const red=c=>c&255;
  const core=red(mesh.qr.ink[41*3+3]);
  assert.ok(Math.abs(red(sample(3,3,large))-core)<Math.abs(red(sample(3,3,small))-core));
  const medium=camera(650,780,0,1,0,"mecha").focus;
  assert.equal(sample(0,3,medium),sample(0,3,small),"ring is unchanged while only the lens needs dimming");
  assert.notEqual(sample(0,3,large),mesh.qr.ink[3*41],"large ring keeps its engraving");
  assert.ok(luminance(sample(0,3,large))<113 && luminance(sample(1,3,large))>163);
  assert.notEqual(sample(14,20,large),sample(14,20,small));
});

test("all three sockets keep a curved contour and 1:1:3:1:1 scan lines at every scale",()=>{
  const finishes=new Set();
  for(const site of sites) {
    const {mesh}=buildPad(site);
    setArtwork(mesh,rgba);
    const read=(x,y,focus)=>inlay(mesh,codes[0],x,y,0xff8090a0,15,1,0,focus);
    for(const [cx,cy] of [[3.5,3.5],[37.5,3.5],[3.5,37.5]]) {
      for(const focus of [0,1/3,1]) {
        for(const sx of [-1,1]) for(const sy of [-1,1]) {
          // The tip of the old square now lies outside the metal rim.
          assert.ok(luminance(read(cx+sx*3.44,cy+sy*3.44,focus))>158,site+" clipped tip");
          assert.ok(luminance(read(cx+sx*3,cy+sy*3,focus))<113,site+" lug");
        }
        for(const [dx,dy] of [[1,0],[0,1]]) {
          for(let n=-44;n<=44;n++) {
            const d=n/12;
            const dark=Math.abs(d)<1.5 || (Math.abs(d)>2.5 && Math.abs(d)<3.5);
            if(Math.abs(n)%12===6) continue; // exact transition
            const l=luminance(read(cx+d*dx,cy+d*dy,focus));
            assert.ok(dark ? l<113 : l>163,site+" at "+d);
          }
        }
      }
    }
    finishes.add([read(3.5,3.5,0),read(.5,3.5,0),read(1.5,3.5,0)].join(","));
  }
  assert.equal(finishes.size,sites.length,"each model uses its own material");
});

test("art loading tolerates failure and ignores obsolete or destroyed rooms",t=>{
  const oldImage=global.Image, oldDocument=global.document;
  t.after(()=>{
    if(oldImage===undefined) delete global.Image; else global.Image=oldImage;
    if(oldDocument===undefined) delete global.document; else global.document=oldDocument;
  });
  const images=[];
  global.Image=class { constructor(){ images.push(this); } };
  let fail=false,requests=0,canvases=0;
  global.document={createElement(){
    canvases++;
    return {getContext:()=>({
      drawImage(){ if(fail) throw Error("blocked"); },
      getImageData:()=>({data:rgba})
    })};
  }};
  const pad={mesh:{atlas:{}}}, cache={pad,view:{},request(){requests++;}};
  loadArtwork(cache,"harbor");
  assert.equal(images[0].src,"./assets/lab-inlay/harbor.webp");
  assert.equal(pad.mesh.atlas.art,undefined,"pending image uses fallback");
  // Failed network loads do not call onload or request a repaint.
  images[0].onerror?.();
  assert.equal(requests,0);
  cache.pad={mesh:{atlas:{}}};
  images[0].onload();
  assert.equal(canvases,0,"old room cannot paint the new one");
  loadArtwork(cache,"polar");
  delete cache.pad;
  images[1].onload();
  assert.equal(canvases,0,"destroyed room cannot repaint");
  cache.pad=pad;
  loadArtwork(cache,"mecha");
  fail=true;
  images[2].onload();
  assert.equal(pad.mesh.atlas.art,undefined,"canvas failure uses fallback");
  assert.equal(requests,0);
  fail=false;
  images[2].onload();
  assert.ok(pad.mesh.atlas.art);
  assert.equal(cache.view,null);
  assert.equal(requests,1,"successful load invalidates and repaints once");
});

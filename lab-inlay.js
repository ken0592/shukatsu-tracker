// A casting keeps its hue on both sides of a QR boundary. Each enamel
// has a shadow and a highlight for ink, then another pair for light cells.
// The two luminance bands never overlap, even across different materials.
const dyes={
  graphite:[0x090e1a,0x26354b,0xc9d9eb,0xe7f1fa],
  silver:  [0x182a44,0x344153,0xd9ebf4,0xfffdf3],
  steel:   [0x0a1c37,0x174266,0xb9e3f8,0xf0f7ff],
  blue:    [0x0a175c,0x182e9d,0xc4d9ff,0xe3efff],
  indigo:  [0x1b1055,0x382897,0xd6d4ff,0xf1eaff],
  violet:  [0x33095e,0x531996,0xe7ceff,0xffedff],
  pink:    [0x520a45,0x74155d,0xffc6e5,0xffedf7],
  crimson: [0x470e24,0x731536,0xffc9da,0xffe5eb],
  scarlet: [0x600709,0x7d170a,0xffcbbd,0xffe6d5],
  orange:  [0x551805,0x732402,0xffd09d,0xffebcb],
  brass:   [0x4d2901,0x5f3500,0xffde71,0xfff7bf],
  mint:    [0x003228,0x00492f,0x9ef7d3,0xdaffdf],
  jade:    [0x002d2d,0x004942,0x9ef6e2,0xdcfff5],
  cyan:    [0x002d4c,0x004458,0x85f6ff,0xc9fffc],
  ice:     [0x042350,0x003e71,0xaaecff,0xe0fffa]
};

const {min,max,abs,sin,cos,sqrt,floor}=Math;
const clamp=v=>min(1,max(0,v));
const mix=(a,b,t)=>a+(b-a)*t;
const strip=d=>1/(1+d*d);
const density=8, size=51*density;

// Classify the real surface colour once in model coordinates. Graded
// steel uses its lightness to distinguish bare metal from a dark joint.
function enamel(p,site) {
  const r=p&255,g=p>>8&255,b=p>>16&255;
  const high=max(r,g,b),low=min(r,g,b),span=high-low;
  // The pagoda's grey tiles pick up a weak green or purple cast on
  // opposite slopes. Preserve the slate rather than amplifying that cast.
  if(site==="pagoda" && span<52) return high>92 ? "silver" : b>=g ? "steel" : "graphite";
  if(span<max(13,high*.18)) return high>165 ? "silver" : high<85 ? "graphite" : "steel";
  if(high<56) return "graphite";
  if(high===r) {
    if(b>g+span*.35) return "pink";
    if(b>g) return "crimson";
    if(g-b>span*.62) return "brass";
    return g-b>span*.24 ? "orange" : "scarlet";
  }
  if(high===g) return g-b>span*.36 ? "mint" : "jade";
  if(g>r) {
    if(g-r>span*.8) return "cyan";
    if(g-r>span*.52) return "ice";
    if(high<125) return "steel";
    return "blue";
  }
  return r-g>span*.53 ? "pink" : r-g>span*.12 ? "violet" : "indigo";
}

const names=Object.keys(dyes);
const ids=Object.fromEntries(names.map((key,i)=>[key,i]));
function ramps(offset) {
  return Uint32Array.from({length:256*names.length},(_,i)=>{
    const colors=dyes[names[i>>8]],lo=colors[offset],hi=colors[offset+1];
    const channel=k=>Math.round(mix(lo>>k&255,hi>>k&255,(i&255)/255));
    return 0xff000000|channel(16)|channel(8)<<8|channel(0)<<16;
  });
}
const ink=ramps(0),paper=ramps(2);

// The source art carries no invitation. Its colour, relief and the direction
// of the sculpted ridges are fixed in each part's local X/Z coordinates.
const artDensity=12, artSize=51*artDensity, plane=artSize*artSize;
const margin=5*artDensity;
const pack=(r,g,b)=>0xff000000 | (r+.5) | (g+.5)<<8 | (b+.5)<<16;
function blend(a,b,t) {
  return pack(mix(a&255,b&255,t),mix(a>>8&255,b>>8&255,t),mix(a>>16&255,b>>16&255,t));
}

// Follow the folds of the tiled roofs, swept armour, jelly bell, clock
// and the two opposite spiral directions of the turbine blades.
function fluting(site,x,y) {
  if(site==="pagoda") {
    const across=abs(x)>abs(y);
    return sin(.42*(across?y:x)+1.6*cos(.19*(across?x:y)));
  }
  if(site==="mecha" || site==="polar" || site==="lunar")
    return .6*cos(.44*(abs(x)-.86*y))+.4*sin(.61*y+.12*abs(x));
  const r=sqrt(x*x+y*y),a=Math.atan2(y,x);
  if(site==="jelly") return sin(.32*r+2*sin(.12*r+15*a));
  if(site==="clock") return .5*cos(.41*r)+.5*sin(52*a);
  return sin(.28*r+(site==="mesa"?22:-33)*a);
}

// Metal, stone or glass in the recess, its reflected light, and the ribs
// that tie the hub to the surrounding part. Packed just once per model.
const sockets={
  mecha:  {shell:0x131c2a, hub:0x0d586c, glint:0x83faff, ribs: 8, sweep: 0},
  pagoda: {shell:0x382034, hub:0x841528, glint:0xffcc74, ribs: 5, sweep: 0},
  clock:  {shell:0x50300d, hub:0x034c52, glint:0xffcf64, ribs:16, sweep: 0, chamfer:.555},
  jelly:  {shell:0x38207c, hub:0x183995, glint:0x83ffff, ribs: 8, sweep: 1},
  harbor: {shell:0x152b4b, hub:0x7a320a, glint:0xffb565, ribs:12, sweep: 2, chamfer:.555, recess:.040},
  polar:  {shell:0x092a46, hub:0x035455, glint:0x5dfdee, ribs: 6, sweep: 0},
  mesa:   {shell:0x570e20, hub:0x81120f, glint:0xffd16a, ribs:10, sweep:-4},
  lunar:  {shell:0x152040, hub:0x143a78, glint:0xffce66, ribs:12, sweep: 0, recess:.026}
};
for(const socket of Object.values(sockets)) for(const key of ["shell","hub","glint"]) {
  const rgb=socket[key];
  socket[key]=pack(rgb>>16,rgb>>8&255,rgb&255);
}

const luma=c=>((c&255)+2*(c>>8&255)+(c>>16&255))*.25;
// The three fixed finders have the same 1:1:3:1:1 axial silhouette at
// every scale. Between those axes the rim grows mounting ears or petals.
// Bake both a diffuse and a polished finish on the SAME curved profile:
// fading reflections must never expose a square tile underneath.
function socket(art,k,site,x,y) {
  const {shell,hub,glint,ribs,sweep,chamfer=.55,recess=.028}=sockets[site] || sockets.harbor;
  const r=sqrt(x*x+y*y),a=Math.atan2(y,x);
  const blade=cos(ribs*a+sweep*r), flute=.5+.5*blade;
  const light=.5-.32*(x+y)/r;
  const soft=site==="jelly" || site==="pagoda";
  const angular=site==="mecha" || site==="polar";
  // Project the three bands along the same spokes so that a diagonal
  // through a petal, tooth or bracket has the same width ratios.
  const tooth=site==="clock" ? clamp(.5+4*blade) : flute;
  const octagon=r/max(abs(x),abs(y),chamfer*(abs(x)+abs(y)));
  const relief=sin(4*a)**4;
  const span=octagon-relief*(soft ? .056 : recess);
  const outer=3.5*span+relief*(tooth-.66)*(soft ? .22 : .15);
  const inner=2.5*span+relief*(tooth-.5)*.12,pupil=1.50*span;
  const joint=sqrt((abs(x)-2.95)**2+(abs(y)-2.95)**2);
  const edge=min(outer-r,r-inner),glass=pupil-r;
  const mask=clamp(.5+max(edge,glass)*24);
  const dark=art.dark[k],bright=art.light[k];
  const lip=strip(13*(edge+.13))+strip(13*(glass+.10));
  const facet=angular ? abs(cos(4*a)) : flute;
  const vein=soft ? flute*flute : strip(5*(1-blade));
  // Mitred gold leaf on the outer bevel, ivory on the inside. The cuts
  // change direction at each corner, as on the frame of a painting.
  const bevelLight=abs(x)>abs(y) ? (x<0 ? .94:.22) : (y<0 ? .70:.06);
  const seam=strip(24*(abs(x)-abs(y)));
  const metal=blend(bright,glint,.1+.45*facet);
  const facetColor=blend(glint,0xfffbffff,bevelLight);
  const enamel=blend(facetColor,metal,.22*flute);
  const ivory=blend(enamel,0xffffffff,.83-.26*lip-.30*seam);
  const surround=blend(bright,ivory,clamp((edge+.55)*3+max(0,3.4-r)));
  let shadow,detail;
  if(r<2) {
    const shine=strip(25*((x+.49)**2+(y+.59)**2));
    const bevel=strip(18*(glass-.10)), band=strip(12*(r-.86));
    const pattern=strip(5*sin(a*ribs/2+r*(soft ? 1.5 : .5)));
    const lens=clamp(.15*shine+.17*bevel+.15*pattern+.06*band);
    shadow=blend(hub,0xff231628,.65);
    detail=blend(blend(0xff0d0703,hub,.6*light),glint,lens);
  } else {
    const groove=strip(12*(edge-.16));
    const trim=clamp(.24*groove*light+.12*vein+.11*strip(20*(r-3.13)));
    shadow=shell;
    const recess=blend(0xff0d0703,blend(shell,dark,.5),.44*facet);
    detail=blend(recess,glint,trim+.10*bevelLight);
  }
  const lo=luma(detail),hi=luma(surround);
  const shade=lo>84 ? blend(detail,0xff000000,1-84/lo) : detail;
  let polish=hi<185 ? blend(surround,0xffffffff,(185-hi)/(255-hi)) : surround;
  // Four fine mounting points hold the hub in the surrounding painting.
  const cap=soft ? vein*strip(6*(joint-.27)) : strip(12*(joint-.25))+.65*strip(7*joint);
  polish=blend(polish,shell,clamp(.44*cap)*clamp((r-outer)*3));
  art.base[k]=blend(blend(bright,ivory,.86),shadow,mask);
  art.dark[k]=art.light[k]=blend(polish,shade,mask);
}

// One 68-module illustration. The middle 51 modules are projected onto
// the model. Its outer flourishes stay on the paper around the model.
const printSize=68,printDensity=artSize/printSize;
const ricePaper=0xfff4f9ff;
const ease=x=>{const t=clamp(x);return t*t*(3-2*t);};

// Wide, unbroken dark areas against a finder can look like part of the
// code. Lift only those areas. Keep the detail in painted strokes that
// already have light running between them. The guide is sampled by both
// the paper and the object in the original illustration's coordinates.
function marginLight(rgba) {
  const n=printSize, lift=new Float32Array(n*n);
  const peaks=new Uint8Array(n*n), troughs=new Uint8Array(n*n).fill(255);
  for(let y=0,k=0;y<artSize;y++) for(let x=0;x<artSize;x++,k+=4) {
    const i=floor(y/printDensity)*n+floor(x/printDensity);
    const l=(rgba[k]+2*rgba[k+1]+rgba[k+2])>>2;
    peaks[i]=max(peaks[i],l);
    troughs[i]=min(troughs[i],l);
  }
  for(let j=1;j<n-1;j++) for(let i=1;i<n-1;i++) {
    const k=j*n+i;
    let hi=0,lo=255;
    for(let y=-1;y<=1;y++) for(let x=-1;x<=1;x++) {
      hi=max(hi,peaks[k+y*n+x]);
      lo=min(lo,troughs[k+y*n+x]);
    }
    // Favour a light ground in flat shadow. Protect the original
    // linework if a nearby stroke is already bright or high contrast.
    lift[k]=(1-ease((hi-154)/60))*(1-ease((hi-lo-72)/64));
  }
  return (x,y)=>{
    const u=x+n/2-.5,v=y+n/2-.5,i=floor(u),j=floor(v),k=j*n+i;
    const a=ease(u-i),b=ease(v-j);
    return mix(mix(lift[k],lift[k+1],a),mix(lift[k+n],lift[k+n+1],a),b);
  };
}

function makeBorder(rgba,lift) {
  const frame=new Uint32Array(plane);
  for(let y=0,k=0;y<artSize;y++) for(let x=0;x<artSize;x++,k++) {
    const u=(x+.5-artSize/2)/printDensity,v=(y+.5-artSize/2)/printDensity;
    const radius=max(abs(u),abs(v));
    if(radius<23.5) continue;
    const pixel=pack(rgba[4*k],rgba[4*k+1],rgba[4*k+2]);
    const edge=ease((radius-31.5)/2.5);
    const white=radius<30 ? lift(u,v)*(1-ease((radius-25.5)/4.5)) : 0;
    const ink=blend(pixel,ricePaper,max(edge,white*.8));
    frame[k]=(ink&0xffffff) | Math.round(255*ease((radius-23.5)/1.8))<<24;
  }
  return frame;
}

// This transparent mat meets the mesh inside its light outer margin.
// It contains no code. Both renderers use the same physical registration.
export function drawBorder(ctx,art,view) {
  const {scale,cx,cy,c,s,side,w,h}=view;
  const opacity=ease(1-side/.22);
  if(!opacity) return;
  if(!art.canvas) {
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=artSize;
    const g=canvas.getContext("2d"),image=g.createImageData(artSize,artSize);
    image.data.set(new Uint8ClampedArray(art.frame.buffer));
    g.putImageData(image,0,0);
    art.canvas=canvas;
    art.frame=null;
  }
  const span=printSize*.3*scale;
  ctx.save();
  ctx.globalAlpha=opacity;
  ctx.transform(c,s,-s,c,cx,cy);
  ctx.fillStyle="#fff9f4";
  const d=w+h;
  ctx.beginPath();
  ctx.rect(-d,-d,d*2,d*2);
  // Overlap the paper-coloured edge by two pixels at fractional scales.
  const inset=max(0,span/2-2);
  ctx.rect(-inset,-inset,2*inset,2*inset);
  ctx.fill("evenodd");
  ctx.imageSmoothingQuality="high";
  ctx.drawImage(art.canvas,-span/2,-span/2,span,span);
  ctx.restore();
}

export function setArtwork(mesh,rgba) {
  if(rgba.length!==4*plane) throw new RangeError("Invalid inlay dimensions");
  const lift=marginLight(rgba);
  const art={
    size:artSize,frame:makeBorder(rgba,lift),base:new Uint32Array(plane),dark:new Uint32Array(plane),
    light:new Uint32Array(plane),bias:new Float32Array(plane),casts:new WeakMap()
  };
  const coord=Float32Array.from({length:artSize},(_,n)=>
    (n+.5-artSize/2)*printDensity/artDensity+artSize/2-.5);
  for(let y=0,k=0;y<artSize;y++) for(let x=0;x<artSize;x++,k++) {
    const sx=floor(coord[x]),sy=floor(coord[y]),tx=coord[x]-sx,ty=coord[y]-sy;
    const p=(sx+artSize*sy)*4,q=p+4*artSize;
    const sample=c=>mix(mix(rgba[p+c],rgba[p+c+4],tx),mix(rgba[q+c],rgba[q+c+4],tx),ty);
    const r=sample(0),g=sample(1),b=sample(2),l=.25*r+.57*g+.18*b;
    art.base[k]=pack(r,g,b);
    // Prepare a pigment-specific pair of exposure limits. Dark reds
    // reflect gold, blues reflect cool light, and white retains detail.
    const tone=l/255;
    const ruby=ease((r-b+25)/70);
    const glaze=blend(pack(1,16,56),pack(90,0,13),ruby);
    const flash=blend(pack(38,208,255),pack(255,154,28),ruby);
    const sat=clamp((max(r,g,b)-min(r,g,b))/136);
    const wash=blend(art.base[k],glaze,.47*ease(tone*1.3)*(1-.6*sat));
    const foil=blend(art.base[k],flash,.95*ease((1-tone)*1.86)*(1-.16*sat));
    const shadowL=7+69*tone,shineL=178+73*tone;
    const low=luma(wash), high=luma(foil);
    art.dark[k]=low<=shadowL ? wash : blend(wash,0xff000000,1-shadowL/low);
    art.light[k]=high>=shineL ? foil : blend(foil,0xffffffff,(shineL-high)/(255-high));
    if(x<margin || y<margin || x>=artSize-margin || y>=artSize-margin) {
      // Carry the same fluting out into the unencoded paint. Only
      // the three finders need an uninterrupted light surround.
      const u=(x+.5)/artDensity-25.5,v=(y+.5)/artDensity-25.5;
      const cut=max(abs(u),abs(v))-20.5;
      const dx=max(0,abs(abs(u)-17)-3.5),dy=max(0,abs(abs(v)-17)-3.5);
      const gap=sqrt(dx*dx+dy*dy);
      const wave=fluting(mesh.atlas.site,u*artDensity,v*artDensity);
      const hold=(u<0||v<0) ? 1-ease((gap-.87)/(1.25+.44*wave)) : 0;
      const fade=1-ease(cut/(3.35+1.13*wave));
      const brush=.46*fade*(.68*wave+.35*sin(.36*x+.25*y+1.85*wave)+.19);
      const ink=blend(art.base[k],brush<0 ? art.dark[k] : art.light[k],abs(brush));
      art.light[k]=blend(ink,art.light[k],max(hold,lift(u,v)));
      continue;
    }
    const i=floor(x/artDensity)-5,j=floor(y/artDensity)-5;
    if(finder(i,j)) {
      const u=(x+.5)/artDensity-5,v=(y+.5)/artDensity-5;
      socket(art,k,mesh.atlas.site,u-(i>30?37.5:3.5),v-(j>30?37.5:3.5));
    } else if(alignment(i,j)) {
      art.bias[k]=.24*(tone-.5);
    } else {
      const grooves=fluting(mesh.atlas.site,x-artSize/2,y-artSize/2);
      art.bias[k]=((tone-.5)*.78+.19*grooves)*(i===6 || j===6 ? .33 : 1);
    }
  }
  mesh.atlas.art=art;
}

// Continuous exposure between four samples in the original painting.
const weights=Float32Array.from({length:artDensity},(_,i)=>{
  const t=abs((i+.5)/artDensity-.5);
  return t*t*(3-2*t);
});

// Measure the paint around each sample. Store only the correction to
// its brightness, leaving the original engraved lines and colour intact.
// At the perimeter taper the correction towards the local mid-tone.
const pitch=41+2;
function exposures(base,grid) {
  const shifts=new Float32Array(pitch*pitch);
  for(let j=-1;j<=41;j++) for(let i=-1;i<=41;i++) {
    const u=margin+(i+.5)*artDensity,v=margin+(j+.5)*artDensity;
    let sum=0;
    for(let y=-4;y<=4;y+=2) for(let x=-4;x<=4;x+=2)
      sum+=luma(base[(v+y)*artSize+u+x]);
    const mean=sum/25;
    shifts[(j+1)*pitch+i+1]=grid[j]?.[i]===undefined ? .45*(146-mean) :
      (grid[j][i] ? 13 : 178)-.70*mean;
  }
  return shifts;
}

export function castRelief(art,grid) {
  const cached=art.casts.get(grid);
  if(cached) return cached;
  const n=artSize, cast=art.light.slice(), shifts=exposures(art.base,grid);
  for(let y=margin;y<n-margin;y++) {
    const j=floor(y/artDensity)-5, ty=weights[y%artDensity];
    const row=grid[j];
    for(let x=margin;x<n-margin;x++) {
      const k=y*n+x,i=floor(x/artDensity)-5;
      if(finder(i,j)) {
        if(row[i]) cast[k]=art.dark[k];
        continue;
      }
      // Bend the paths between samples. The displacement vanishes at
      // each centre and is smaller on timing lines and the small target.
      const target=alignment(i,j);
      const spread=weights[x%artDensity]+ty;
      const mixin=ease((spread-.09)/.29);
      const curl=mixin*(target || i===6 || j===6 ? .3 : 1);
      const dx=x-artSize/2,dy=y-artSize/2;
      const u=(x+.5)/artDensity-5.5+curl*(.172*sin(.19*dy+.04*dx)+.095*cos(.29*dx-.31*dy));
      const v=(y+.5)/artDensity-5.5+curl*(.185*sin(.23*dx-.02*dy)+.08*cos(.25*dy+.38*dx));
      const X=floor(u), Y=floor(v),a=ease((u-X-.05)/.90),b=ease((v-Y-.05)/.90);
      const t=(Y+1)*pitch+X+1;
      const shift=mix(mix(shifts[t],shifts[t+1],a),mix(shifts[t+pitch],shifts[t+pitch+1],a),b);
      const orig=art.base[k],l=luma(orig);
      const shade=art.dark[k],glint=art.light[k];
      const rim=(min(x,y,n-x-1,n-y-1)-margin+.5)/artDensity;
      const opacity=1-.21*mixin*(1-ease(rim/(4+2*art.bias[k])));
      const tone=l+opacity*(shift+35*mixin*art.bias[k]);
      // Protect only the scanner's sample area. Let strokes in the
      // source cross every boundary, including the alignment target.
      const band=row[i] ? min(tone,82) : max(tone,185);
      let aim=mix(band,tone,ease((spread-.15)/.17));
      // Keep a strong horizontal and vertical cross in the 5×5 ring.
      if(target) {
        const ax=abs(dx+.5-14*artDensity),ay=abs(dy+.5-14*artDensity);
        const lock=1-ease((min(ax,ay)-8)/12);
        aim=mix(aim,row[i] ? 40 : 221,lock);
      }
      const lit=aim>=l ? blend(orig,glint,clamp((aim-l)/max(1,luma(glint)-l))) :
                        blend(orig,shade,clamp((l-aim)/max(1,l-luma(shade))));
      cast[k]=rim<.35 ? blend(orig,lit,ease(rim/.31)) : lit;
    }
  }
  art.casts.set(grid,cast);
  return cast;
}

// A missing/blocked optional WebP leaves the procedural material intact.
// A late image must never repaint a different room or a destroyed canvas.
export function loadArtwork(cache,site) {
  if(typeof Image==="undefined") return;
  const {pad}=cache, image=new Image();
  image.decoding="async";
  image.onload=()=>{
    if(cache.pad!==pad) return;
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=artSize;
    try {
      const ctx=canvas.getContext("2d");
      ctx.drawImage(image,0,0,artSize,artSize);
      setArtwork(pad.mesh,ctx.getImageData(0,0,artSize,artSize).data);
    } catch { return; }
    finally { canvas.width=canvas.height=1; }
    cache.view=null;
    cache.request?.();
  };
  image.src="./assets/lab-inlay/"+site+".webp";
}

// Project the solid once in local space, independently of the invitation.
// One RG texel stores relief lighting and the enamel of the visible part.
// No invitation data is stored in the surface map.
export function prepareInlay(mesh,site,project,triangle,unit) {
  const {xyz,faces,firstFace}=mesh;
  const vertices=new Float32Array(xyz.length),z=new Float32Array(size*size);
  const paint=new Uint32Array(size*size), surface=new Uint8Array(2*size*size);
  z.fill(-Infinity);
  project(mesh,{vertices},{scale:density/unit,cx:size/2,cy:size/2,side:0,up:1,c:1,s:0,lift:0,t:1});
  for(let i=firstFace;i<faces.length;i+=5) {
    const a=faces[i],b=faces[i+1],c=faces[i+2],d=faces[i+3];
    const color=mesh.coatings?.get(i) ?? faces[i+4];
    triangle(vertices,size,size,z,paint,a,b,c,color);
    if(c!==d) triangle(vertices,size,size,z,paint,a,c,d,color);
  }
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    const k=j*size+i, y=z[k];
    if(!Number.isFinite(y)) continue;
    surface[2*k+1]=ids[enamel(paint[k],site)];
    if(mesh.rig) continue;
    // Shade the actual steps of the nose, roofs and bell. Sample close
    // edges and the slope over one module to catch both scales of relief.
    const dx=z[k+(i>size-4 ? 0 : 3)]-z[k-(i<3 ? 0 : 3)];
    const dz=z[k+(j>size-4 ? 0 : 3*size)]-z[k-(j<3 ? 0 : 3*size)];
    const slope=Number.isFinite(dx+dz) ? (dx+dz*.78)/sqrt(.12+dx*dx+dz*dz) : 0;
    const shadow=y-z[k-(i<7 || j<7 ? 0 : 7*size+7)];
    const x=(i+.5-size/2)*unit/density,h=(j+.5-size/2)*unit/density;
    const p=paint[k], l=((p&255)*.25+(p>>8&255)*.57+(p>>16&255)*.18)/255;
    let v=.26*slope+.24*max(-1,min(1,shadow));
    if(site==="jelly") {
      // Radiating ribs and the interference fringes of the bell.
      const r=sqrt(x*x+h*h);
      v+=.14+.55*l+.16*cos(12*Math.atan2(x,h))+.15*sin(6*r-.8*y);
    } else if(site==="pagoda") {
      const along=abs(x)>abs(h) ? h : x;
      v+=.15+.68*l+.12*sin(23*along)+.19*cos(2.2*y);
    } else if(site==="clock") {
      v+=.12+.72*l+.11*cos(8*y)+.24*strip((x-h*.45+2)*2);
    } else {
      // Alternating brushed and polished sections of the rocket fairings.
      v+=.16+y*.012+.15*cos(4.1*y)+.34*strip((x+.46*h+1.2)*1.55)+.06*sin(38*h);
    }
    surface[2*k]=Math.round(255*clamp(v));
  }
  return {size,surface,ink,paper,site};
}

function finder(i,j) {
  return (i<8 && (j<8 || j>32)) || (i>32 && j<8);
}

function alignment(i,j) {
  return abs(i-34)<=2 && abs(j-34)<=2;
}

// The relief follows each part in model space. Add a little directional
// enamel shading, keeping the carved contours visible even at high DPI.
export function inlay({atlas,qr,rig},grid,u,v,paint,y,amount,side,focus=0,cast) {
  const i=floor(u),j=floor(v);
  const inside=i>=0 && i<41 && j>=0 && j<41;
  const dark=inside && grid[j][i];
  const color=dark ? qr.ink[41*j+i] : qr.paper;
  // Keep the finder sockets and alignment mark clear at every angle.
  const fixed=inside && finder(i,j);
  if(!amount || (!atlas.art && (fixed || (inside && alignment(i,j))))) return color;
  const a=min(size-1,max(0,floor((u+5)*density)));
  const b=min(size-1,max(0,floor((v+5)*density)));
  const k=2*(a+size*b), material=atlas.surface[k+1];
  let light=atlas.surface[k];
  if(rig) {
    // Moving metal retains live lighting and the machined bevel at ink edges.
    const l=((paint&255)*.25+(paint>>8&255)*.57+(paint>>16&255)*.18)/255;
    const stripe=.3*((u-20.5)+(v-20.5)*.62)+side*5;
    const q=(stripe+1.7)*.85, w=(stripe-4)*1.8;
    const glow=.36/(1+q*q)+.22/(1+w*w);
    let rim=0;
    if(dark) {
      const x=u-i,z=v-j;
      if(x<.135 && !grid[j][i-1]) rim-=.34-x*2.5;
      if(z<.135 && !grid[j-1]?.[i]) rim-=.34-z*2.5;
      if(x>.865 && !grid[j][i+1]) rim+=(x-.865)*4;
      if(z>.865 && !grid[j+1]?.[i]) rim+=(z-.865)*4;
    }
    light=Math.round(255*clamp((l-.12)*1.23+(y-14)*.054+glow+rim));
  }
  let shade=(dark ? atlas.ink : atlas.paper)[material*256+light];
  if(atlas.art) {
    const x=min(artSize-1,max(0,floor((u+5)*artDensity)));
    const z=min(artSize-1,max(0,floor((v+5)*artDensity)));
    const p=x+artSize*z;
    const plate=cast || castRelief(atlas.art,grid);
    let exposure=plate[p];
    if(fixed) {
      const core=(abs(i-3)<=1 && (abs(j-3)<=1 || abs(j-37)<=1)) ||
        (abs(i-37)<=1 && abs(j-3)<=1);
      // Large frames also span multiple local threshold windows. Reduce
      // glare on the lens first, then the two narrow engraved rings.
      const detail=core ? .96-.78*min(1,focus*3) : .96-.50*max(0,1.5*focus-.5);
      const polished=blend(atlas.art.base[p],exposure,detail);
      return amount===1 ? polished : blend(color,polished,amount);
    }
    // Sample across texels to keep fine curves smooth at fractional
    // display pitches. The finder engravings above retain crisp edges.
    if(side<.02 && x>0 && x<artSize-1 && z>0 && z<artSize-1) {
      const fx=(u+5)*artDensity-.5,fy=(v+5)*artDensity-.5;
      const i=floor(fx),j=floor(fy),k=j*artSize+i;
      const a=blend(plate[k],plate[k+1],fx-i);
      const b=blend(plate[k+artSize],plate[k+artSize+1],fx-i);
      exposure=blend(a,b,fy-j);
    }
    const t=clamp((side-.02)/.43);
    // At reading angles the painting carries the whole signal. Mixing
    // the flat ink back in here would trace every square in the grid.
    const turn=t*t*(3-2*t);
    if(focus && !turn) {
      const level=luma(exposure);
      const contrast=.035*focus*clamp(abs(level-128)/64);
      exposure=blend(exposure,level<128 ? 0xff000000 : 0xffffffff,contrast);
    }
    const enamel=turn ? blend(exposure,atlas.art.base[p],turn) : exposure;
    shade=turn ? blend(enamel,shade,.09*turn) : enamel;
  }
  return amount===1 ? shade : blend(color,shade,amount);
}

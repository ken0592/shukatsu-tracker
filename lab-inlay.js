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
const tint=(channel,l,scale,base)=>min(255,max(0,base+(channel-base)*scale+.42*(channel-l)));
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

// Recessed lens and bevels cut into the three finder frames and the
// smaller alignment socket. Keep both rings at their exact widths.
function bezel(art,qr,k,u,v) {
  const small=u>30 && v>30;
  const x=u-(small ? 34.5 : u>30 ? 37.5 : 3.5);
  const y=v-(small ? 34.5 : v>30 ? 37.5 : 3.5);
  const radius=max(abs(x),abs(y)), t=(small ? 2.5 : 3.5)-radius;
  const key=.5-.24*(x+y)/max(.1,radius);
  const frame=qr.ink[0],dark=art.dark[k],light=art.light[k];
  if(t>0 && t<1) {
    const line=.52*strip(32*(t-.22))+.48*strip(26*(t-.85));
    const accent=min(.105,line*(.11+key*.16)+.09*strip((abs(x)-abs(y))*11));
    art.dark[k]=blend(blend(frame,dark,.46),light,accent);
  } else if(t>=1 && t<2) {
    const lip=strip(20*(t-1.13))+strip(23*(t-1.87));
    art.light[k]=blend(light,frame,.071*lip);
  } else if(t>=2 && !small) {
    const r=sqrt(x*x+y*y);
    const reflection=strip(((x+.48)**2+(y+.49)**2)*14);
    const lens=blend(dark,qr.ink[41*3+3],(.61+.31*key)*max(0,1-r*.35));
    art.dark[k]=blend(lens,light,.24*strip((r-1.2)*21)+.26*reflection);
  }
}

export function setArtwork(mesh,rgba) {
  if(rgba.length!==4*plane) throw new RangeError("Invalid inlay dimensions");
  const art={
    size:artSize,base:new Uint32Array(plane),dark:new Uint32Array(plane),
    light:new Uint32Array(plane),bias:new Float32Array(plane),casts:new WeakMap()
  };
  for(let y=0,k=0;y<artSize;y++) for(let x=0;x<artSize;x++,k++) {
    const r=rgba[4*k],g=rgba[4*k+1],b=rgba[4*k+2],l=.25*r+.57*g+.18*b;
    const shadow=min(1,.31+10/max(1,l)),shine=min(1,.25+8/max(1,255-l));
    art.base[k]=pack(r,g,b);
    art.dark[k]=pack(tint(r,l,shadow,0),tint(g,l,shadow,0),tint(b,l,shadow,0));
    art.light[k]=pack(tint(r,l,shine,255),tint(g,l,shine,255),tint(b,l,shine,255));
    if(x<margin || y<margin || x>=artSize-margin || y>=artSize-margin) continue;
    const i=floor(x/artDensity)-5,j=floor(y/artDensity)-5;
    if(marker(i,j)) {
      if(mesh.qr) bezel(art,mesh.qr,k,(x+.5)/artDensity-5,(y+.5)/artDensity-5);
    } else {
      const grooves=fluting(mesh.atlas.site,x-artSize/2,y-artSize/2);
      art.bias[k]=((l/255-.5)*.75+.124*grooves)*(i===6 || j===6 ? .33 : 1);
    }
  }
  mesh.atlas.art=art;
}

// Interpolate between neighbouring module centres. Equal neighbours
// share one continuous surface. Where they differ, the material's own
// highlights and grooves steer the boundary away from the square grid.
const weights=Float32Array.from({length:artDensity},(_,i)=>{
  const t=abs((i+.5)/artDensity-.5);
  return t*t*(3-2*t);
});

export function castRelief(art,grid) {
  const cached=art.casts.get(grid);
  if(cached) return cached;
  const n=artSize,heights=new Float32Array(plane).fill(1);
  const cast=art.light.slice();
  for(let y=margin;y<n-margin;y++) {
    const j=floor(y/artDensity)-5, ty=weights[y%artDensity];
    const row=grid[j],next=grid[j+(y%artDensity<artDensity/2 ? -1 : 1)];
    for(let x=margin;x<n-margin;x++) {
      const k=y*n+x,i=floor(x/artDensity)-5;
      if(marker(i,j)) {
        heights[k]=row[i] ? 0 : 1;
        if(row[i]) cast[k]=art.dark[k];
        continue;
      }
      const adjacent=i+(x%artDensity<artDensity/2 ? -1 : 1),tx=weights[x%artDensity];
      const a=mix(Number(row[i]),row[adjacent]?1:0,tx);
      const b=next ? mix(Number(next[i]),next[adjacent]?1:0,tx) : 0;
      const influence=clamp((max(tx,ty)-.061)*3.25);
      const signed=.5-mix(a,b,ty)+influence*art.bias[k];
      const d=clamp(.5+signed*2.78);
      heights[k]=d*d*(3-2*d);
    }
  }
  // Light the slope of the new surface. Keep the module samples clear
  // of specular glints and the five-module quiet margin free of shadows.
  for(let y=margin;y<n-margin;y++) {
    const j=floor(y/artDensity)-5;
    for(let x=margin;x<n-margin;x++) {
      if(marker(floor(x/artDensity)-5,j)) continue;
      const k=y*n+x,h=heights[k];
      const edge=max(weights[x%artDensity],weights[y%artDensity]);
      const slope=heights[k+1]-heights[k-1]+.72*(heights[k+n]-heights[k-n]);
      const light=(slope>0 ? .64 : .54)*slope*clamp((edge-.07)*3.4);
      const body=blend(art.dark[k],art.light[k],h);
      const enamel=blend(body,art.base[k],.08+1.68*h*(1-h)+.24*abs(art.bias[k]+h-.5)*edge);
      cast[k]=light>0 ? blend(enamel,0xffebf9ff,min(.85,light)) : blend(enamel,0xff1a0d06,min(.8,-light));
    }
  }
  // The grid belongs to the live room. Its relief can be released with
  // the invitation, and is never written to storage or sent to a server.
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

function marker(i,j) {
  return (i<8 && (j<8 || j>32)) || (i>32 && j<8) || (abs(i-34)<=2 && abs(j-34)<=2);
}

// The relief follows each part in model space. Add a little directional
// enamel shading, keeping the carved contours visible even at high DPI.
export function inlay({atlas,qr,rig},grid,u,v,paint,y,amount,side,focus=0,cast) {
  const i=floor(u),j=floor(v);
  const inside=i>=0 && i<41 && j>=0 && j<41;
  const dark=inside && grid[j][i];
  const color=dark ? qr.ink[41*j+i] : qr.paper;
  // Keep the finder sockets and alignment mark clear at every angle.
  const fixed=inside && marker(i,j);
  if(!amount || (fixed && !atlas.art)) return color;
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
    const exposure=(cast || castRelief(atlas.art,grid))[p];
    if(fixed) {
      const core=(abs(i-3)<=1 && (abs(j-3)<=1 || abs(j-37)<=1)) ||
        (abs(i-37)<=1 && abs(j-3)<=1);
      // Large frames also span multiple local threshold windows. Reduce
      // glare on the lens first, then the two narrow engraved rings.
      const detail=core ? .64-.48*min(1,focus*3) : .96-.50*max(0,1.5*focus-.5);
      return blend(color,exposure,amount*detail);
    }
    const t=clamp((side-.02)/.43);
    const enamel=t ? blend(exposure,atlas.art.base[p],t*t*(3-2*t)) : exposure;
    shade=blend(enamel,shade,inside ? .055+.31*focus : .40);
  }
  return amount===1 ? shade : blend(color,shade,amount);
}

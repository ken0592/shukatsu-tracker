// The two colour ranges on each material stay disjoint even under the
// brightest highlight. Entries are ink shadow/light, then ground shadow/light.
const finishes={
  harbor:[0x07173b,0x164472,0xccdef1,0xfffbee],
  polar: [0x002835,0x004f51,0xc2eee7,0xf6fcff],
  mesa:  [0x451524,0x7a2a13,0xffd9bd,0xfffbea],
  lunar: [0x131338,0x383374,0xd1d8f8,0xfffbf6],
  pagoda:[0x441428,0x802030,0xfbd6dd,0xfffbec],
  clock: [0x08222d,0x124d41,0xc9e6db,0xfff3cf],
  jelly: [0x290f5b,0x4c2b86,0xe9d8ff,0xcdfffc]
};
const {min,max,abs,sin,cos,sqrt,floor}=Math;
const clamp=v=>min(1,max(0,v));
const mix=(a,b,t)=>a+(b-a)*t;
const strip=d=>1/(1+d*d);
const density=8, size=51*density;

function ramp(lo,hi) {
  return Uint32Array.from({length:256},(_,i)=>{
    const channel=k=>Math.round(mix(lo>>k&255,hi>>k&255,i/255));
    return 0xff000000|channel(16)|channel(8)<<8|channel(0)<<16;
  });
}

// Project the solid once in local space, independently of the invitation.
// A single byte per texel records the relief lighting. The camera and
// a departing rocket cannot slide this texture across the model.
export function prepareInlay(mesh,site,project,triangle,unit) {
  const {xyz,faces,firstFace}=mesh;
  const vertices=new Float32Array(xyz.length),z=new Float32Array(size*size);
  const paint=new Uint32Array(size*size), relief=new Uint8Array(size*size);
  z.fill(-Infinity);
  project(mesh,{vertices},{scale:density/unit,cx:size/2,cy:size/2,side:0,up:1,c:1,s:0,lift:0,t:1});
  for(let i=firstFace;i<faces.length;i+=5) {
    const a=faces[i],b=faces[i+1],c=faces[i+2],d=faces[i+3],color=faces[i+4];
    triangle(vertices,size,size,z,paint,a,b,c,color);
    if(c!==d) triangle(vertices,size,size,z,paint,a,c,d,color);
  }
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    const k=j*size+i, y=z[k];
    if(!Number.isFinite(y)) continue;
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
    relief[k]=Math.round(255*clamp(v));
  }
  const [a,b,c,d]=finishes[site];
  return {size,relief,ink:ramp(a,b),paper:ramp(c,d)};
}

// Sample inside the original cell, never across its boundary. The static
// motifs use precomputed shading. Moving metal keeps its live reflections.
export function inlay({atlas,qr},grid,u,v,paint,y,amount,side) {
  const i=floor(u),j=floor(v);
  const inside=i>=0 && i<41 && j>=0 && j<41;
  const dark=inside && grid[j][i];
  const color=dark ? qr.ink[41*j+i] : qr.paper;
  // Keep the three finder sockets, separators and alignment mark matte.
  if(!amount || (inside && ((i<8 && (j<8 || j>32)) || (i>32 && j<8) ||
    (abs(i-34)<=2 && abs(j-34)<=2)))) return color;
  if(atlas) {
    const a=min(size-1,max(0,floor((u+5)*density)));
    const b=min(size-1,max(0,floor((v+5)*density)));
    const shade=(dark ? atlas.ink : atlas.paper)[atlas.relief[a+size*b]];
    if(amount===1) return shade;
    return 0xff000000 | (mix(color&255,shade&255,amount)+.5) |
      (mix(color>>8&255,shade>>8&255,amount)+.5)<<8 |
      (mix(color>>16&255,shade>>16&255,amount)+.5)<<16;
  }
  const l=((paint&255)*.25+(paint>>8&255)*.57+(paint>>16&255)*.18)/255;
  const stripe=.3*((u-20.5)+(v-20.5)*.62)+side*5;
  const q=(stripe+1.7)*.85, w=(stripe-4)*1.8;
  const glow=.36/(1+q*q)+.22/(1+w*w);
  // A bevel only where the dark inlay actually ends, never a gap between
  // adjacent cells. The five-cell outer margin remains light everywhere.
  let rim=0;
  if(dark) {
    u-=i; v-=j;
    if(u<.135 && !grid[j][i-1]) rim-=.34-u*2.5;
    if(v<.135 && !grid[j-1]?.[i]) rim-=.34-v*2.5;
    if(u>.865 && !grid[j][i+1]) rim+=(u-.865)*4;
    if(v>.865 && !grid[j+1]?.[i]) rim+=(v-.865)*4;
  }
  const gloss=clamp((l-.12)*1.23+(y-14)*.054+glow+rim);
  const r=dark ? 3+22*gloss : 201+53*gloss;
  const g=dark ? 15+23*gloss : 235+19*gloss;
  const b=dark ? 27+23*gloss : 253-9*gloss;
  return 0xff000000 | (mix(color&255,r,amount)+.5) | (mix(color>>8&255,g,amount)+.5)<<8 |
    (mix(color>>16&255,b,amount)+.5)<<16;
}

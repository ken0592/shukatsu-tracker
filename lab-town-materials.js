// Planar UVs are baked once per town, never per camera frame. Each roof, tree,
// street and courtyard has a continuous material across its entire footprint.
// The direction of the warm key light is northwest, the shadow falls southeast.
const roofPaint = [0x963520,0xba622d,0x28467c,0x723349,0x136263,0x3e5173];
const garden = {
  spring: [0x79194b,0xffb9bc,0xf0dccd,0xdab17c],
  summer: [0x09613c,0x81bf51,0xe7dfc7,0xc8a577],
  autumn: [0xa72d17,0xff9e24,0xf1d6b7,0xdb9754],
  winter: [0x024532,0xc0e1e8,0xe2edfb,0x91acc8]
};
const texels = 20;
const width = 41*texels;
const fract = n => n-Math.floor(n);
const limit = n => Math.max(0,Math.min(1,n));
function tint(a,b,t) {
  const s=1-t;
  return ((s*(a>>16)+t*(b>>16))<<16) |
    ((s*(a>>8&255)+t*(b>>8&255))<<8) | ((s*(a&255)+t*(b&255))|0);
}
function lightness(color,t) {
  return t>0 ? tint(color,0xfff9d8,t) : tint(color,0x09132d,-t);
}
const gilt = 0xf9b34d, steel = 0x182942, lamp = 0xffed9c;

function cartography(vertices) {
  const uv=new Float32Array(vertices.length/3);
  uv.fill(-1);
  for(let i=0; i<vertices.length; i+=18) {
    const x=vertices[i], z=vertices[i+2];
    const cross=(vertices[i+6]-x)*(vertices[i+14]-z)-(vertices[i+12]-x)*(vertices[i+8]-z);
    // Facades and the outer plinth retain their own vertex materials.
    if(vertices[i+1]<=0 || Math.abs(cross)<1e-9 || Math.abs(x)>20.5 || Math.abs(z)>20.5) continue;
    for(let j=i;j<i+18;j+=6) {
      uv[j/3]=limit(.5+vertices[j]/41);
      uv[j/3+1]=limit(.5+vertices[j+2]/41);
    }
  }
  return uv;
}

function townhouse(lot,x,z,flake) {
  const gable=lot.w<=lot.d;
  const across=gable ? x : z, along=gable ? z : x;
  const a=Math.abs(across), b=Math.abs(along);
  const eave=(gable ? lot.w : lot.d)/2-a, end=(gable ? lot.d : lot.w)/2-b;
  const edge=Math.min(eave,end);
  const paint=roofPaint[lot.style];
  if(edge<.093) return 0x0c1626;
  if(edge<.164) return across<0 ? 0xeeb36a : 0x4c2412;
  const hip=lot.hipped;
  if(hip && Math.abs(end-eave)<.09) return end>eave ? 0xffd088 : 0x4c2719;
  if(a<.082 && (!hip || end>eave)) return across<0 ? 0xffbf6a : 0x45271c;
  // Overlapping courses of slate and clay tile, staggered on each row.
  const row=Math.floor(eave*5);
  const rib=fract((along + .14*(row%2))*3.6);
  const sun=hip && end<eave ? along<0 : across<0;
  const slope=hip ? Math.min(eave,end) : eave;
  let c=lightness(paint,(sun ? .24:-.51)+.3*(fract(slope*5)-.5)+.14*(rib-.5));
  if(rib<.17) c=lightness(c,-.2);
  if(flake && (slope<.27 || a<.15) && sun) c=0xc5dbec;
  // Dormer windows, with a little copper flashing and a lit pane.
  const pane=Math.abs(fract(along*.67+.5)-.5);
  if(pane<.19 && eave>.31 && eave<.98 && end>.5 && a>.23 && (!hip || end>eave)) {
    if(eave>.78) return lightness(steel,pane<.13 ? .15 : -.3);
    if(pane>.144 || eave<.4 || eave>.71) return 0x281925;
    return pane<.03 ? 0xaa5524 : 0xffbc3b;
  }
  if(lot.chimney) {
    const dx=x-lot.w/2+.5, dz=z-lot.d/2+.5;
    if(Math.max(Math.abs(dx),Math.abs(dz))<.235) return Math.abs(dx)+Math.abs(dz)<.18 ? steel : 0xa36c49;
    if(dx>0 && dx<.52 && dz>0 && dz<.6) return lightness(c,-.45);
  }
  return c;
}

function belfry(x,z) {
  const a=Math.abs(x), b=Math.abs(z), r=Math.sqrt(x*x+z*z), edge=Math.max(a,b);
  const side=a>b ? x<0 : z<0;
  if(edge>3.34) return 0x202c45;
  if(edge>3.21) return gilt;
  // Four copper pinnacles around an astronomical dial set into the spire.
  const corner=Math.hypot(a-2.8,b-2.8);
  if(corner<.47) return corner<.13 || corner>.36 ? gilt : steel;
  if(r>2.97) {
    if(Math.abs(a-b)<.12) return gilt;
    return lightness(0x146d83, (side ? .18:-.41) + (fract(edge*4)-.5)*.21);
  }
  const phi=Math.atan2(z,x);
  const tick=Math.abs(fract(phi*30/Math.PI+.5)-.5);
  if(r>2.56) {
    if(r>2.86 || r<2.65) return gilt;
    return steel;
  }
  if(r>1.82) {
    const hour=Math.abs(fract(phi*6/Math.PI+.5)-.5);
    return (tick<.13 && r>2.34 || hour<.072 && r>2.04) ? steel : 0xffdf86;
  }
  if(r>1.68) return 0xd98928;
  if(r<.27 || Math.abs(x*.8-z*.6)<.105 && x>0 || Math.abs(x*.67+z*.74)<.095 && x<0) return lamp;
  const facet=fract(phi*8/Math.PI);
  return lightness(0x124f72,(facet-.5)*.55+.06);
}

function courtyard(x,z) {
  const a=Math.abs(x), b=Math.abs(z), r=Math.max(a,b);
  const side=a>b ? x<0 : z<0;
  if(r<1.5) {
    const ring=Math.sqrt(a*a+b*b);
    if(ring<.27 || Math.abs(ring-1.13)<.092 || r>1.38) return 0x8c490d;
    if(Math.abs(a-b)<.08) return 0x805125;
    return side ? 0x026479 : 0x0f1a54;
  }
  if(r<2.5) return lightness(0xf7eaca, r<1.73 || r>2.31 ? -.18 : .03);
  if(a>2.5 && b>2.5) {
    const d=Math.hypot(a-3,b-3);
    return d<.16 || d>.42 ? 0x6f3827 : 0x124663;
  }
  if(Math.abs(r-3)<.075 || r>3.4 || r<2.58) return 0x8d3e0d;
  if(fract(Math.min(a,b)*2)<.17) return 0x101b30;
  return r<3 ? 0x125372 : 0x211537;
}

function fountain(x,z) {
  const r=Math.max(Math.abs(x),Math.abs(z));
  if(r>1.5) return r>2.35 || r<1.65 ? 0x853e16 : 0x124b67;
  if(r<.5) return Math.hypot(x,z)<.26 ? 0x894821 : 0x0f3b62;
  return Math.sin(18*Math.sqrt(x*x+z*z))>.2 ? 0xa6ecfd : 0xe8fffa;
}

function paving(x,z,u,v,stone,winter) {
  const a=Math.abs(x), b=Math.abs(z), s=Math.min(a,b), t=Math.max(a,b);
  const aroundTower=t<5.4;
  const lane=aroundTower ? Math.abs(t-4.46) : s;
  const length=aroundTower || a<b ? z+x : x-z;
  // Paired brass rails, a line of lanterns and zebra crossings make
  // the four streets legible independently of the code in the stone.
  if(lane<.88) {
    if(lane>.71) return lane>.8 ? 0xeebf71 : 0x283552;
    if(lane>.58) return 0xf2d595;
    if(!aroundTower && (Math.abs(t-6)<.32 || Math.abs(t-14)<.32))
      return fract(s*4)>.42 ? 0xf6ddac : 0x526282;
    if(lane<.055 && fract(length*.84)>.31) return lamp;
    if(lane>.48) return 0x162034;
    return 0x344864;
  }
  if(s<1.43 && t>5 && Math.abs(u)+Math.abs(v)<.36) return 0xdf9847;
  const row=Math.floor(z*3.2), grout=fract(x*2+row*.5)<.1 || fract(z*3.2)<.095;
  return grout ? lightness(stone,-.24) : winter ? 0xd3e7f4 : stone;
}

function grove(dx,dz,palette,evergreen,seed) {
  const radius=Math.sqrt(dx*dx+dz*dz);
  const angle=Math.atan2(dz,dx)+seed;
  const ray=fract(angle*5/Math.PI);
  const needles=Math.abs(ray-.5);
  const edge=.52-(evergreen ? .285 : .14)*needles;
  if(radius>edge) return lightness(palette[2],dx+dz>0 ? -.4 : -.1);
  const light=(.5-radius)*.6-.53*(dx+dz)+.33*fract(radius*7)-needles*.39+.15;
  const green=tint(palette[0],palette[1],limit(light));
  return evergreen && fract(radius*6+needles*.55)<.2 ? lightness(green,.22) : green;
}

export function townMaterials(mesh,lots,matrix,season) {
  const palette=garden[season], winter=season==="winter";
  const pixels=new Uint8Array(width*width*4);
  const uv=cartography(mesh);
  let seed=709;
  for(let j=0; j<41; j++) for(let i=0; i<41; i++) {
    const index=j*41+i, lot=lots[index];
    const west=i ? lots[index-1] : null, north=j ? lots[index-41] : null;
    const shadeLeft=west && west.h>lot.h+.4, shadeTop=north && north.h>lot.h+.4;
    const dark=matrix[j][i], finder=(Math.abs(i-34)<=2 && Math.abs(j-34)<=2) || (i<8 && (j<8 || j>32)) || (i>32 && j<8);
    const dx=i-20-lot.x, dz=j-20-lot.z;
    for(let py=0;py<texels;py++) for(let px=0;px<texels;px++) {
      const u=(px+.5)/texels-.5,v=(py+.5)/texels-.5;
      let c;
      switch(lot.kind) {
        case "fountain": c=fountain(dx+u,dz+v); break;
        case "house": c=townhouse(lot,dx+u,dz+v,winter); break;
        case "clock": c=belfry(dx+u,dz+v); break;
        case "gate": c=courtyard(dx+u,dz+v); break;
        case "tree": c=grove(u,v,palette,winter || season==="summer",index); break;
        case "lamp": {
          const dist=u*u+v*v;
          c=dist<.047 ? lamp : tint(0x5f5247,0xff9821,limit(1-3*dist));
          break;
        }
        default: c=paving(i-20+u,j-20+v,u,v,palette[2],winter);
      }
      // Short contact shadows and long soft-edged shadows on adjacent lots.
      const shadeX=shadeLeft ? limit((west.h-lot.h)*.15-u-.14) : 0;
      const shadeZ=shadeTop ? limit((north.h-lot.h)*.19-v-.11) : 0;
      const shadow=Math.max(shadeX,shadeZ);
      if(shadow>0 && !finder) c=tint(c,0x06193e,.59*shadow);
      const r=c>>16, g=c>>8&255, b=c&255;
      const y=.299*r+.587*g+.114*b;
      // Keep the sample area within each module high contrast. Away from its
      // centre, let continuous ridges, roof lights and curbs cross module edges.
      const distance=Math.max(Math.abs(u),Math.abs(v))+.16*Math.min(u*u,v*v);
      const strength=limit((.497-distance)*5.95);
      const masked=dark ? 20+.128*y : 198+.153*y;
      const safety=dark ? 29+y*.085 : 229+(y-180)*.09;
      const target=finder ? safety : y+(masked-y)*strength;
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const lum=target+((seed>>>24)-128)*(finder ? .018:.038);
      const k=((j*texels+py)*width+i*texels+px)*4;
      const chroma=finder ? 1 : lot.kind==="tree" ? 1.36 : 1.12;
      pixels[k]=Math.min(255,Math.max(0,lum+chroma*(r-y)));
      pixels[k+1]=Math.min(255,Math.max(0,lum+chroma*(g-y)));
      pixels[k+2]=Math.min(255,Math.max(0,lum+chroma*(b-y)));
      pixels[k+3]=255;
    }
  }
  return {pixels,size:width,uv};
}

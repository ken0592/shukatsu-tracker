import { townMaterials } from "./lab-town-materials.js";

// One world unit is one QR module. A lot always has the same footprint,
// height and silhouette, even when a different invitation is issued.
export const townFocalLength = 260;
const TAU = Math.PI * 2;
const palettes = {
  spring: { slate: [0x413562, 0x81365b, 0x463064], snow: 0xffe7ed, leaf: 0x902d58, bloom: 0xffcadf, trim: 0xffacbe },
  summer: { slate: [0x124d61, 0x21335d, 0x175155], snow: 0xe1fff7, leaf: 0x0c5644, bloom: 0xc8ffdc, trim: 0x69f5d7 },
  autumn: { slate: [0x4a2e48, 0x783022, 0x323454], snow: 0xffefd9, leaf: 0x982d1c, bloom: 0xffdfb4, trim: 0xff9b58 },
  winter: { slate: [0x213259, 0x153961, 0x313861], snow: 0xf1faff, leaf: 0x10465a, bloom: 0xe3f8ff, trim: 0x81dfff }
};
const gold = 0xffc46d, brass = 0xb06b32, navy = 0x192645, ice = 0xb8dbf6, light = 0xffefb8;
const mix = (a, b, t) => a + (b - a) * t;
function color(a, b, t) {
  return Math.round(mix(a >> 16, b >> 16, t)) << 16 |
    Math.round(mix(a >> 8 & 255, b >> 8 & 255, t)) << 8 |
    Math.round(mix(a & 255, b & 255, t));
}
const shade = (c, t) => color(c, t > 0 ? 0xffffff : 0x030b24, Math.abs(t));
const faceLight = [0, -.32, -.14, .12];

// Keep the luminance variation of each roof material small enough that
// a camera's local thresholding doesn't turn facets into extra modules.
// Preserve the hue and relief even at the centres of the three finders.
function enamel(c, dark, finder = false) {
  const r = c >> 16, g = c >> 8 & 255, b = c & 255;
  const y = .3*r + .59*g + .11*b;
  const value = finder ? 32 + Math.min(19,y*.22)
    : dark ? Math.min(80,12+y*.74) : Math.min(250,155+y*.39);
  const channel = v => Math.round(Math.min(255,Math.max(0,value+.95*(v-y))));
  return channel(r)<<16 | channel(g)<<8 | channel(b);
}

export function buildTown(matrix, season, lit) {
  const theme = palettes[season] || palettes.winter;
  const vertices = [], lamps = [], lots = [];
  // Set each block back by its roof height so the eaves, spires and
  // pavements register on the same physical grid through the overhead lens.
  // These offsets are baked into the static model, never animated.
  const setbacks = [];
  function block(height) { setbacks.push([vertices.length,height,lamps.length]); }
  function plot(kind,x,z,w,d,h,style=0) {
    const lot = {kind,x,z,w,d,h,style};
    for(let a=0; a<w; a++) for(let b=0; b<d; b++) {
      const u=x+a-(w-1)/2, v=z+b-(d-1)/2;
      lots[u+20+(v+20)*41]=lot;
    }
    return lot;
  }
  const ink = (x, z) => matrix[z + 20][x + 20];
  let seed = 314;
  function rand() {
    seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
    return seed / 4294967296;
  }
  function vertex(p, c) {
    vertices.push(p[0], p[1], p[2], c >> 16, c >> 8 & 255, c & 255);
  }
  function tri(a, b, c, ca, cb = ca, cc = ca) {
    vertex(a, ca); vertex(b, cb); vertex(c, cc);
  }
  function quad(a, b, c, d, low, high = low) {
    tri(a, b, c, low, low, high);
    tri(a, c, d, low, high, high);
  }
  // Vertical faces run clockwise, starting on the south (+Z) side.
  function wall(x, z, w, d, i) {
    const u = [0, 1, 0, -1][i], v = [1, 0, -1, 0][i];
    const depth = (i % 2 ? w : d) / 2;
    const p = (s, y, offset = 0) => [x + s * v + u * (depth + offset), y, z - s * u + v * (depth + offset)];
    function panel(s, y, width, height, low, high = low, offset = .016) {
      const l = s - width / 2, r = s + width / 2;
      quad(p(l,y,offset), p(r,y,offset), p(r,y+height,offset), p(l,y+height,offset), low, high);
    }
    return { p, panel, width: i % 2 ? d : w };
  }
  function plate(x, z, y, w, d, c, end = c) {
    const a = x - w / 2, b = x + w / 2, l = z - d / 2, r = z + d / 2;
    quad([a,y,l],[b,y,l],[b,y,r],[a,y,r], c, end);
  }
  function box(x, z, y, w, d, h, c, top = c, upper = c) {
    for (let i = 0; i < 4; i++) {
      const { panel, width } = wall(x,z,w,d,i);
      panel(0, y, width, h, shade(c,faceLight[i]), shade(upper,faceLight[i]), 0);
    }
    if (top != null) plate(x,z,y+h,w,d,top);
  }
  function cone(x,z,y,r,rt,h,c,n = 10) {
    const point = (i,r,y) => [x + Math.cos(i*TAU/n)*r, y, z + Math.sin(i*TAU/n)*r];
    const dark = ink(x,z);
    const finder = Math.abs(x)>=14 && Math.abs(z)>=14 && (x<0 || z<0);
    for (let j = 0; j < n; j++) {
      const face = shade(c, -.12 - .23 * Math.cos(j*TAU/n + .7));
      quad(point(j,r,y),point(j+1,r,y),point(j+1,rt,y+h),point(j,rt,y+h),
        enamel(shade(face,-.32),dark,finder),enamel(shade(face,.18),dark,finder));
    }
  }

  // Floating brass music box with an enamel frieze, inlaid diamonds and a pale
  // unbroken rim. All of its ornament is below the four-module quiet zone.
  function plinth() {
    box(0,0,-4.1,43,43,.65,brass,navy,gold);
    box(0,0,-3.55,46,46,.36,navy,navy,ice);
    box(0,0,-3.2,48,48,.34,brass,navy,gold);
    box(0,0,-2.88,49,49,2.4,0x0c132c,null,0x365182);
    box(0,0,-.69,49.6,49.6,.29,brass,light,gold);
    box(0,0,-.4,50,50,.4,0x90acd2,theme.snow,theme.snow);
    // Gilt bookbinding around the outside of the marble base.
    for (const side of [-1,1]) {
      for (const [offset,width,c] of [[25.16,.32,brass],[25.08,.12,light],[24.67,.085,0xc59a6e]]) {
        plate(side*offset,0,.02,width,50.3,c,gold);
        plate(0,side*offset,.02,50.3,width,c,gold);
      }
      for (const corner of [-1,1]) {
        const x=side*23.3, z=corner*23.3;
        for(let j=0; j<8; j++){
          const angle=j*Math.PI/4;
          const point=(a,r)=>[x+Math.cos(a)*r,.025,z+Math.sin(a)*r];
          tri(point(angle-.72,.32),point(angle+.72,.32),point(angle,j%2 ? .77 : 1.2),0xfbd795,0xffefc0,0xb98546);
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      const { p, panel } = wall(0,0,49,49,i);
      panel(0,-2.65,49,.06,gold);
      panel(0,-1.05,49,.055,gold);
      for (let j = -6; j <= 6; j++) {
        const u = j * 3.8, y = -1.83, r = j % 3 ? .18 : .47;
        quad(p(u-r,y,.04),p(u,y-r,.04),p(u+r,y,.04),p(u,y+r,.04),brass,light);
        for (const s of [-1,1]) panel(u+s*1.18,y,1.1,.055,theme.trim);
      }
    }
  }
  // The top is tiled on the *sloping geometry*, including the main spire.
  // Adjacent roof panels share their edges. No overlay or object reassembly
  // is needed when the camera looks down the Y axis.
  function roof(x, z, w, d, height, slate, hip = false) {
    for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) {
      const cx = x + a - (w - 1)/2, cz = z + b - (d - 1)/2;
      const dark = ink(cx,cz), c = dark ? slate : theme.snow;
      const at = (u,v) => [u,height(u-x,v-z),v];
      const points = [at(cx-.5,cz+.5),at(cx+.5,cz+.5),at(cx+.5,cz-.5),at(cx-.5,cz-.5)];
      const center = at(cx,cz);
      for (let i = 0; i < 4; i++) {
        const p = points[i], q = points[(i+1)%4];
        const dx = p[0]+q[0]+center[0]-3*x, dz = p[2]+q[2]+center[2]-3*z;
        const slope = (hip ? Math.abs(dx)<Math.abs(dz) : w>d) ? (dz<0 ? 2 : 0) : (dx<0 ? 3 : 1);
        const tint = dark ? [.025,-.4,-.17,.14][slope] : [-.04,-.27,-.14,0][slope];
        const tile = t => enamel(shade(c,t),dark,hip && w===3);
        const edge = tile(tint - (i === 0 ? .16 : .055));
        tri(p,q,center,edge,edge,tile(tint + .062));
      }
    }
  }
  function clock(side, y, radius) {
    const { p } = side;
    const polar = (a, r, depth) => p(Math.sin(a)*r, y+Math.cos(a)*r, depth);
    function disk(r,c,depth) {
      for (let i=0; i<48; i++)
        tri(p(0,y,depth),polar(TAU*i/48,r,depth),polar(TAU*(i+1)/48,r,depth),c);
    }
    disk(radius+ .23,navy,.035);
    disk(radius+ .16,gold,.05);
    disk(radius,brass,.07);
    disk(radius-.09,lit ? 0xfffcd1 : 0xffdb93,.09);
    for (let i=0; i<12; i++) {
      const a = i*TAU/12, r = radius-.17, l = r-(i%3 ? .2 : .36);
      quad(polar(a-.038,r,.1),polar(a+.038,r,.1),polar(a+.05,l,.1),polar(a-.05,l,.1),navy);
    }
    for (const [a,r] of [[-1.03,.56],[.96,.79]]) {
      tri(polar(a-1.57,.14,.11),polar(a+1.57,.14,.11),polar(a,radius*r,.11),navy);
      tri(polar(a-1.57,.14,.11),polar(a+1.57,.14,.11),polar(a+Math.PI,.34,.11),navy);
    }
    disk(.13,brass,.12);
  }
  function spire(x,z,y,size,peak) {
    const r = size/2;
    // A gently concave four-sided crown with a brass finial.
    const height = (u,v) => y + peak * (1 - Math.max(Math.abs(u),Math.abs(v))/r) ** 1.58;
    roof(x,z,size,size,height,theme.slate[0],true);
    const cap = ink(x,z) ? 0x5b392c : theme.snow;
    cone(x,z,y+peak-.58,.23,.09,1.25,cap);
    cone(x,z,y+peak+.65,.22,0,.47,cap);
  }
  function tower() {
    block(22);
    plot("clock",0,0,7,7,19);
    box(0,0,0,6.8,6.8,2,navy,navy,brass);
    box(0,0,2,5.85,5.85,10.5,0x38223a,navy,0xa4503e);
    box(0,0,12.48,6.56,6.56,.46,navy,navy,gold);
    box(0,0,11.41,6.35,6.35,.25,brass,navy,gold);
    box(0,0,12.92,6.15,6.15,6,0x452336,navy,0x97452f);
    box(0,0,18.85,6.95,6.95,.54,navy,null,gold);
    for (let i = 0; i < 4; i++) {
      const lower = wall(0,0,5.85,5.85,i), upper = wall(0,0,6.15,6.15,i);
      for (const s of [-1,1]) {
        lower.panel(s*2.65,2,.32,10.45,brass,gold);
        upper.panel(s*2.83,13,.21,5.85,brass,gold);
      }
      for (const s of [-1.38,0,1.38]) {
        lower.panel(s,3.25,1.05,8.2,brass,navy);
        lower.panel(s,3.36,.77,7.65,0xad4925,lit ? 0xfffdd8 : 0xffc45e,.035);
        for (let j=0; j<4; j++) lower.panel(s,4+j*2,.85,.14,navy,navy,.05);
        lower.panel(s,3.5,.09,7.5,navy,navy,.05);
        const { p } = lower;
        for (const direction of [-1,1]) {
          quad(p(s+.53*direction,10.85,.06),p(s,11.36,.06),
            p(s,11.22,.06),p(s+.53*direction,10.71,.06),brass,gold);
        }
      }
      clock(upper,15.92,2.25);
      for (const u of [-2.28,2.28]) for (const v of [13.7,18.11]) {
        const { p } = upper;
        quad(p(u-.2,v,.04),p(u,v-.28,.04),p(u+.2,v,.04),p(u,v+.28,.04),brass,light);
      }
      for (let j=-4; j<=4; j++) {
        lower.panel(j*.55,11.69,.19,.45,gold,light);
        upper.panel(j*.55,18.42,.21,.18,gold,light);
      }
    }
    spire(0,0,19.39,7,10.4);
    for (const x of [-1,1]) for (const z of [-1,1]) {
      const cap = ink(x*3,z*3) ? theme.slate[0] : theme.snow;
      cone(x*3,z*3,19.4,.45,.21,1.6,cap);
      cone(x*3,z*3,21,.23,0,1.16,cap);
    }
  }
  function gate(x,z) {
    // The three gate walls lean inward along the viewing rays to protect
    // the pale courtyard around each alignment target, at every height.
    block(-1);
    plot("gate",x,z,7,7,4);
    for (let i = 0; i < 4; i++) {
      const dx = [0,3,0,-3][i], dz = [3,0,-3,0][i];
      const w = dx ? 1 : 7, d = dz ? 1 : 7;
      box(x+dx,z+dz,0,w,d,2.8,navy,navy,0x936052);
      const { panel } = wall(x,z,7,7,i);
      for (let k = -2; k <= 2; k++) {
        panel(k,.6,.36,1.6,brass,light);
        panel(k,1.55,.42,.09,navy,navy,.035);
      }
      panel(0,2.47,7,.15,brass,gold);
    }
    for (const a of [-3,3]) for (const b of [-3,3]) {
      box(x+a,z+b,2.8,1,1,.83,brass,navy,0x844827);
      cone(x+a,z+b,3.63,.5,0,1.44,theme.slate[0],8);
    }

    box(x,z,0,2.82,2.82,6.95,0x4d324a,navy,0xbb7455);
    for (let i = 0; i < 4; i++) {
      const { panel } = wall(x,z,2.82,2.82,i);
      for (const s of [-.75,0,.75]) panel(s,4.4,.43,1.96,0xff8a26,light);
      panel(0,6.52,2.82,.18,brass,gold);
    }
    spire(x,z,6.95,3,4.7);
    lamps.push([x,5.45,z,1.9]);
  }
  function house(x,z,w,d) {
    const gable = w <= d, span = gable ? w : d;
    const h = 2.1 + (1-Math.hypot(x,z)/36) * (1+rand()*6.4);
    const peak = span*(.49+rand()*.4);
    block(h+peak*.32);
    const style = Math.floor(rand()*6);
    const c = [0xaa5442,0xd28d5b,0x426385,0x814155,0x22656a,0x836353][style];
    const lot = plot("house",x,z,w,d,h,style);
    const slate = theme.slate[Math.floor(rand()*3)];
    lot.hipped = style===2 || style===4 || style===5 || w===d;
    const height = (a,b) => {
      const eave = lot.hipped ? Math.min(w/2-Math.abs(a),d/2-Math.abs(b)) : span/2-Math.abs(gable ? a : b);
      return h + peak*2*eave/span;
    };
    box(x,z,0,w-.13,d-.13,h,0x1d1930,null,c);
    for (let i = 0; i < 4; i++) {
      const { p, panel, width } = wall(x,z,w-.13,d-.13,i);
      if (!lot.hipped && gable === (i%2 === 0)) {
        tri(p(-width/2,h-.03),p(width/2,h-.03),p(0,h+peak-.04),shade(c,-.06),shade(c,-.38),shade(c,-.42));
        for (const dir of [-1,1]) {
          quad(p(width/2*dir,h,.04),p(0,h+peak,.04),p(0,h+peak-.1,.04),p(width/2*dir,h-.1,.04),brass,gold);
        }
        panel(0,h+.09,.29,.45,gold,light);
      }
      panel(0,h-.23,width,.19,shade(c,-.65),brass);
      for (let j=0; j<width-.2; j++) {
        for (let y=h-1.44; y>.25; y-=1.53) {
          const s = j-(Math.round(width)-1)/2;
          const on = rand() > .26;
          panel(s,y,.48,.84,on ? 0xf78421 : 0x131b39,on ? light : 0x233359);
          if (on) {
            panel(s,y+.58,.5,.07,shade(c,-.61),shade(c,-.61),.034);
            panel(s,y-.11,.58,.1,shade(c,-.39),brass,.034);
          }
          if (on && rand() < .11) {
            const [u,v,t] = p(s,y+.36);
            lamps.push([u,v,t,1.4]);
          }
        }
      }
    }
    roof(x,z,w,d,height,slate);
    if (rand() < .77) {
      const u = x + (w-1)/2, v = z + (d-1)/2;
      const top = height(u-x,v-z)+.84;
      lot.chimney = true;
      box(u,v,h-.22,.35,.38,top-h+.22,0x572338,navy,0xab6954);
      box(u,v,top,.46,.46,.14,brass,enamel(ink(u,v) ? navy : theme.snow,ink(u,v)),light);
    }
  }
  // The small square pool occupies the alignment mark opposite the gates.
  function fountain() {
    block(.6);
    plot("fountain",14,14,5,5,1);
    box(14,14,0,5,5,.46,navy,navy,ice);
    box(14,14,.46,4.85,4.85,.14,brass,navy,gold);
    box(14,14,.6,3.48,3.48,.1,ice,0xa6ecfd);
    cone(14,14,.7,.42,.14,1.1,brass);
    cone(14,14,1.8,.15,.67,.27,brass);
    cone(14,14,2.07,.67,.12,.08,ice);
    cone(14,14,2.15,.12,0,.75,ice);
  }
  function tree(x,z) {
    const h = 1.35+rand()*2.54;
    block(h*.4);
    plot("tree",x,z,1,1,h);
    const c = ink(x,z) ? theme.leaf : theme.bloom;
    // Individual fir whorls and rounded blossom crowns occupy only their own tile.
    if (season === "winter" || season === "summer" && (x+z)%2 === 0) {
      for (let j=0; j<3; j++) cone(x,z,h*(.07+.23*j),.52-j*.085,0,h*.47,shade(c,j*.04),7);
    } else {
      box(x,z,0,.15,.15,h*.64,brass);
      cone(x,z,h*.33,.23,.54,h*.35,shade(c,-.12),7);
      cone(x,z,h*.68,.54,.19,h*.23,c,7);
      cone(x,z,h*.91,.19,0,h*.09,shade(c,.09),7);
    }
  }
  plinth();
  plate(0,0,.003,41,41,theme.snow);
  const occupied = new Set();
  function reserve(x,z,w,d) {
    for (let u=x; u<x+w; u++) for (let v=z; v<z+d; v++) occupied.add(u+v*41);
  }
  function fits(x,z,w,d) {
    if (x+w>21 || z+d>21) return false;
    for (let u=x; u<x+w; u++) for (let v=z; v<z+d; v++)
      if (occupied.has(u+v*41)) return false;
    return true;
  }
  reserve(-3,-3,7,7);
  tower();
  for (const [x,z] of [[-17,-17],[-17,17],[17,-17]]) {
    reserve(x-3,z-3,7,7);
    gate(x,z);
  }
  reserve(12,12,5,5);
  fountain();
  // Keep a continuous processional avenue on each side of the clock square.
  // Short terraces give the streets a readable rhythm even on small screens.
  for (const sx of [-1,1]) for (const sz of [-1,1]) {
    for(const [a,b,width,depth] of [
      [2,6,4,3],[2,10,4,3],[2,14,3,4],[6,2,3,4],[10,2,4,3],[15,2,4,3],
      [7,7,3,4],[11,6,4,3],[16,6,4,3],[7,12,3,3],[11,10,3,3],
      [15,10,4,3],[6,16,4,4],[11,14,2,4],[14,15,3,4],[18,15,3,4]
    ]) {
      const x = sx*(a+(width-1)/2), z = sz*(b+(depth-1)/2);
      const left=x-(width-1)/2, back=z-(depth-1)/2;
      if(!fits(left,back,width,depth)) continue;
      reserve(left,back,width,depth);
      house(x,z,width,depth);
    }
  }
  for (let z=-20; z<=20; z++) for (let x=-20; x<=20; x++) {
    if (!fits(x,z,1,1)) continue;
    const dark = ink(x,z);
    const c = dark ? theme.slate[0] : theme.snow;
    const shadow = occupied.has(x-1+z*41) || occupied.has(x+(z-1)*41);
    block(0);
    plate(x,z,.008,1,1,enamel(shade(c,shadow ? -.45 : -.14),dark),enamel(c,dark));
    plot("path",x,z,1,1,0);
    const band = Math.min(Math.abs(x),Math.abs(z));
    const distance = Math.max(Math.abs(x),Math.abs(z));
    if (band===0 || distance===4) continue;
    if (band===1 ? distance%3 === 0 : rand() < .09) {
      block(1.8);
      plot("lamp",x,z,1,1,1.8);
      box(x,z,.01,.11,.11,1.4,navy);
      box(x,z,1.4,.32,.32,.5,0xff942d,c,light);
      lamps.push([x,1.72,z,1.8]);
    } else if (band===1 ? distance%3===1 : rand()<.6) tree(x,z);
  }
  const mesh = new Float32Array(vertices);
  const atlas=townMaterials(mesh,lots,matrix,season);
  setbacks.push([mesh.length,0,lamps.length]);
  for(let k=0; k<setbacks.length-1; k++) {
    const [start,level,firstLamp] = setbacks[k];
    if(!level) continue;
    for(let i=start; i<setbacks[k+1][0]; i+=6) {
      const scale=1-(level<0 ? mesh[i+1] : level)/townFocalLength;
      mesh[i]*=scale;
      mesh[i+2]*=scale;
    }
    for(let i=firstLamp; i<setbacks[k+1][2]; i++) {
      const scale=1-(level<0 ? lamps[i][1] : level)/townFocalLength;
      lamps[i][0]*=scale;
      lamps[i][2]*=scale;
    }
  }
  return { vertices: mesh, lamps, atlas };
}

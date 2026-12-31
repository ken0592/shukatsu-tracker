// Airframes use a common grid in X/Z. Heights and profiles stay fixed
// as the camera moves from the launch pad to the scanning position.
const { abs, max, min, sqrt, cos, sin, PI } = Math;
const ink=0x182638, steel=0x788da5, white=0xe9edf1, orange=0xf56723;
const silver=0xb9c6d4, seam=0x607286;

function harbor(tools) {
  const {unit,box,beam,lathe,fairing}=tools;
  const booster = 16.5*unit;
  const engines = [[0,0,1.4]];
  // Vacuum jacket, instrument bay, interstage and a curved payload fairing.
  lathe(0,0,[
    [3,1.95],[4.3,1.18,ink],[4.5,2.35,seam],[5.1,2.55,ink],
    [5.35,2.55,orange],[6,2.55,white],[6.16,2.56,seam],[7.8,2.55,white],
    [8,2.55,silver],[8.3,2.55,ink],[8.48,2.56,white],
    [9,2.55,orange],[15.2,2.55,0xe55b1d],[15.28,2.56,0xb9411a],
    [20.6,2.55,orange],[20.72,2.55,0xb7441c],[24,2.55,orange],
    [24.35,2.56,white],[25.8,2.56,ink],[26,2.57,silver],[26.2,2.56,ink],
    [31.2,2.55,white],[31.32,2.56,seam],[31.85,2.56,white],[32.25,2.54,orange],
    [32.56,2.55,ink],[32.9,2.55,silver],[33.9,2.96,white],[34.08,2.98,silver],
    [38.2,2.98,white]
  ],48);
  fairing(0,0,3.08,38.2,6.8,23,48);
  for (const i of [-1,1]) {
    // Painted roundel and chevron on both sides of the fairing.
    const z = 2.972*i;
    for(let k=-7;k<=7;k++) {
      const s = k*.096;
      box(0,36.4+s,z,2*sqrt(.50-s*s),.102,.031,0xef382a);
    }
    for (const j of [-1,1]) {
      beam(j*.82,27.4,2.56*i,0,29.9,2.56*i,.25,ink);
      beam(j*.49,27.4,2.56*i,0,28.67,2.56*i,.15,orange);
    }
    box(1.81*i,17.1,1.81,.24,17.9,.24,white);
    box(-1.81*i,17.1,-1.81,.24,17.9,.24,white);
    // Strap-on boosters with corrugated nozzles, separation bands and feed lines.
    for (const j of [-1,1]) {
      const x = booster*i, bz = booster*j;
      engines.push([x,bz,.82]);
      lathe(x,bz,[
        [3,.99],[3.32,.96,seam],[4,.65,ink],[4.14,1.35,silver],[4.8,1.5,ink],
        [5.1,1.5,orange],[6.3,1.5,white],[6.45,1.505,ink],[10.5,1.5,white],
        [10.65,1.51,seam],[15.05,1.5,white],[15.2,1.51,seam],[19.55,1.5,white],
        [19.72,1.51,seam],[22.4,1.5,white],[22.9,1.5,ink],[23.5,1.5,orange],
        [24.3,1.5,white]
      ],32);
      fairing(x,bz,1.55,24.3,4.6,12,32);
      box(x,17,bz+j*1.5,.17,11,.08,silver);
      for(let k=0;k<5;k++) box(x,17.1+k*.48,bz+1.5*j,.42,.23,.035,ink);
      for(const height of [8,19.7,22.8]) {
        beam(1.75*i,height,1.75*j,x,height,bz,.44,steel);
        beam(1.75*i,height+1.1,1.75*j,x,height,bz,.18,silver);
      }
    }
  }
  // Small upper-stage separation vanes sit above the booster noses.
  for(const d of [-1,1]) {
    wing(tools,0,d,.46,[[2.48,29.4,33.15],[3.6,29.25,32.54],
      [5.1,28.7,30.63],[5.78,28.45,29.52]],
      [[.17,ink],[.78,white],[.9,orange],[1,silver]]);
  }
  return engines;
}

// Solid fins have vertical skins and a narrow, coded leading edge.
// Stations are [distance from axis, trailing height, leading height].
function wing({point,quad,ledge},dx,dz,width,stations,bands) {
  const half=width/2;
  const corner=(r,y,s)=>point(dx*r-dz*s,y,dz*r+dx*s);
  for(let k=1;k<stations.length;k++) {
    const [r0,b0,h0]=stations[k-1], [r1,b1,h1]=stations[k];
    let t=0;
    for(const [end,color,lit] of bands) {
      const lo0=b0+t*(h0-b0), hi0=b0+end*(h0-b0);
      const lo1=b1+t*(h1-b1), hi1=b1+end*(h1-b1);
      for(const s of [-1,1]) {
        const z=s*half;
        quad(corner(r0,lo0,z),corner(r1,lo1,z),corner(r1,hi1,z),corner(r0,hi0,z),
          color,-dz*s,0,dx*s,lit);
      }
      if(k===stations.length-1) {
        quad(corner(r1,lo1,-half),corner(r1,lo1,half),corner(r1,hi1,half),
          corner(r1,hi1,-half),color,dx,0,dz,lit);
      }
      t=end;
    }
    const rim=(r,s)=>[dx*r-dz*s,dz*r+dx*s];
    // Recess each painted tread between the armored risers. Even when a
    // fin is seen head-on the steep face keeps the color of its skin.
    const steps=Math.ceil(abs(h0-h1)/.47) || 1;
    const [,trim,lit]=bands.at(-1);
    const enamel=lit ? bands.at(-2)[1] : trim;
    for(let j=0;j<steps;j++) {
      const a=r0+j*(r1-r0)/steps,b=r0+(j+1)*(r1-r0)/steps;
      const y=h0+j*(h1-h0)/steps, next=h0+(j+1)*(h1-h0)/steps;
      // The visible leading edge is usually a narrow painted cap. Where
      // its last skin band is emissive, use the adjacent enamel over the
      // bulk of the edge and leave the lamp at the outboard tip.
      const cap=k===stations.length-1 && j===steps-1 ? trim : enamel;
      ledge([rim(a,-half),rim(b,-half),rim(b,half),rim(a,half)],y,cap);
      quad(corner(b,next,-half),corner(b,next,half),corner(b,y,half),corner(b,y,-half),trim,dx,0,dz,lit);
      for(const s of [-1,1]) {
        const c=corner(b,y,s*half);
        quad(corner(a,y,s*half),corner(b,next,s*half),c,c,trim,-dz*s,0,dx*s,lit);
      }
    }
  }
}

// A flush inset follows a cylindrical section of the hull. The glass,
// rim and highlights are separate strips on the same curved surface.
function inset({point,quad},angle,y,radius,rows) {
  const edge=(u,v)=>point(sin(angle+u/radius)*radius,y+v,cos(angle+u/radius)*radius);
  for(let j=1;j<rows.length;j++) {
    const [v0,w0]=rows[j-1], [v1,w1,color,lit]=rows[j];
    for(let i=-4;i<4;i++) {
      const a=i/4,b=a+.25,t=angle+(a+b)*(w0+w1)/4/radius;
      quad(edge(a*w0,v0),edge(b*w0,v0),edge(b*w1,v1),edge(a*w1,v1),
        color,sin(t),0,cos(t),lit);
    }
  }
}

// Two smooth pairs of swept skirts, with room to see the upper pair
// between the pylons. A shallow gradient keeps the vane skins continuous.
function polarProfile(x,z) {
  const u=max(abs(x),abs(z)), v=min(abs(x),abs(z));
  const sweep=1-abs(v-.57*u)/16;
  return 4.46+(25-u)*.075+(x*z>0 ? 5.16 : 2.17)*sweep+.085*v;
}

function mesaProfile(x,z) {
  const u=max(abs(x),abs(z)), v=min(abs(x),abs(z));
  const height=x*z>0 ? 5.26 : 1.74;
  return 5.68+.079*(25-u)+height*(v/25)**1.5;
}

function polar(tools) {
  const {lathe,fairing,box}=tools;
  const navy=0x0b1d36, teal=0x00878e, mint=0x80fff2, frost=0xebffff;
  // Needle nose, long dark canopy and a pair of ramjet nacelles.
  lathe(0,0,[
    [3,1.85],[3.34,1.85,steel],[4.6,1.24,navy],[5.2,2.46,steel],
    [6,2.65,navy],[6.25,2.65,mint,true],[7,2.65,teal],[9,2.74,frost],
    [9.4,2.74,steel],[11.7,2.74,navy],[11.92,2.74,mint,true],[12.3,2.74,teal],
    [22.3,2.74,frost],[22.5,2.74,silver],[25.3,2.74,frost],[25.9,2.74,teal],
    [26.06,2.74,navy],[34,2.74,frost]
  ],40);
  fairing(0,0,2.86,34,11.6,29,40,t=>t**.78,
    t=>t>.89 ? navy : t>.78 || t>.18 && t<.25 ? teal : t<.04 ? silver : frost);
  for(const a of [0,PI]) {
    inset(tools,a,25.8,2.77,[[0,.12],[2.1,1.7,navy],[5.2,1.5,navy],[8,.28,navy]]);
    inset(tools,a,26.45,2.81,[[0,.08],[1.72,1.42,teal],[2,1.42,mint,true],
      [3.5,1.34,0x06436b],[5.8,.39,0x0c2441],[6.6,.08,0x2c778e]]);
    inset(tools,a,12.4,2.78,[[0,1.2],[4,1.2,navy],[10.7,.08,teal]]);
    inset(tools,a,12.4,2.82,[[0,.18],[5,.18,mint,true],[8.8,0,mint,true]]);
    for(const side of [-1,1]) {
      const flank=a+side*.9;
      inset(tools,flank,22.83,2.79,[[0,.08],[1.05,.57,teal],[2.08,.08,teal]]);
      inset(tools,flank,26,2.79,[[0,.18],[5.6,.18,navy],[6.75,0,teal]]);
    }
  }
  const engines=[[0,0,1.65]];
  for(const d of [-1,1]) {
    const x=d*5.92;
    engines.push([x,0,1.01]);
    lathe(x,0,[[3,1.12],[3.44,1.12,steel],[4.57,.82,navy],[5.2,1.41,steel],
      [6.1,1.41,navy],[6.42,1.41,mint,true],[8,1.41,teal],[9.1,1.41,navy],
      [13.2,1.41,frost],[13.6,1.41,teal],[14.9,1.41,navy]],24);
    fairing(x,0,1.51,14.9,5.8,14,24,t=>t**.84,t=>t>.76 ? mint : teal);
    for(const s of [-1,1]) {
      for(let j=0;j<4;j++) box(x,10+j*.58,s*1.41,.72,.21,.08,navy);
    }
    wing(tools,d,0,1.22,[[2,6,30.8],[3.45,6.8,26.7],[5.94,6.3,16.8],[7.57,5.8,12.9]],
      [[.14,navy],[.23,teal],[.7,frost],[.78,teal],[.83,mint,true],[1,navy]]);
    wing(tools,0,d,.53,[[2,7,21],[4.1,6,15],[7.5,4.6,10.4]],
      [[.26,teal],[.88,navy],[1,mint,true]]);
    // A second, high pair of steering fins sits between the lower wings.
    // The swept leading edge is narrow enough to expose the pylons below.
    const a=PI/4+(d<0 ? .09 : -.09);
    wing(tools,d*sin(a),d*cos(a),.43,[[2.35,23.1,29.3],[3.4,22.8,27.4],
      [5.25,21.8,24.7],[6.62,21.2,22.35]],
      [[.21,teal],[.81,frost],[.92,teal],[1,mint,true]]);
  }
  return engines;
}

function mesa(tools) {
  const {lathe,fairing}=tools;
  const scarlet=0xe3291b, wine=0x821427, enamel=0xffedc7, brass=0xffbc47;
  // Polished, round-shouldered single engine with sweeping landing fins.
  lathe(0,0,[
    [3,2.54],[3.32,2.54,brass],[3.57,2.49,wine],[5.8,1.48,ink],
    [6.2,1.92,brass],[6.8,2.06,scarlet],[7.13,2.21,brass],[8.6,2.23,wine],
    [9.1,2.47,brass],[9.46,2.49,ink],[10,2.61,brass],
    [12,2.94,scarlet],[15.4,3.57,scarlet],[17.6,3.96,scarlet],
    [17.97,4.02,brass],[18.24,4.07,wine],[18.6,4.13,brass],
    [21.6,4.47,enamel],[24.7,4.68,enamel],[25.06,4.68,scarlet],
    [25.53,4.68,brass],[30.67,4.68,enamel],[31,4.68,brass],[31.43,4.68,wine]
  ],48);
  fairing(0,0,4.83,31.43,13.45,37,48,t=>t**.61,
    t=>t>.91 ? brass : t>.26 ? scarlet : t>.2 ? wine : t>.15 ? brass : enamel);
  // Four brass-rimmed observation windows with dark blue glass.
  for(let i=0;i<4;i++) {
    const a=i*PI/2;
    const disc=(r,depth,paint)=>{
      const rows=[];
      for(let j=0;j<=20;j++) {
        const v=j/10-1;
        rows.push([v*r,r*sqrt(max(0,1-v*v)),paint(v)]);
      }
      inset(tools,a,28.1,depth,rows);
    };
    disc(1.92,4.71,()=>wine);
    disc(1.74,4.74,t=>t>.5 ? 0xffde8b : brass);
    disc(1.42,4.77,t=>t<-.62 ? 0x196b8c : t<.24 ? 0x0a2141 : t<.6 ? 0x137799 : 0x91f6ff);
    inset(tools,a-.14,28.62,4.8,[[0,.03],[.21,.31,white,true],[.44,.12,white,true]]);
    // A star between the windows, set into the cream enamel.
    inset(tools,a+PI/4,26.36,4.74,[[0,.06],[1.38,.36,scarlet],[1.74,1.36,scarlet],
      [2.1,.36,scarlet],[3.48,.06,scarlet]]);
  }
  for(const [x,z] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    wing(tools,x,z,1.14,[
      [1.8,8.2,21.8],[3.3,10.3,21.2],[4.3,10.1,20.15],[5,9.4,19],
      [5.58,8.32,17.8],[6,6.85,16.6],[6.42,3.04,15],[6.95,3.04,12.3],
      [7.29,3.15,9.6],[7.52,5,7.45]
    ],[[.08,wine],[.64,scarlet],[.69,brass],[.76,enamel],[.95,scarlet],[1,wine]]);
  }
  return [[0,0,2.35]];
}

function lunar(tools) {
  const {box,lathe,beam,fairing}=tools;
  const gold=0xf7b53f, foil=0xbf6f1a, blue=0x3463b6, black=0x10182a, lamp=0x94edff;
  const flat=t=>t;
  // Docking collar, faceted ascent cabin and a blanket-wrapped descent stage.
  lathe(0,0,[
    [3,2.45],[3.38,2.45,steel],[5.5,1.3,ink],[6.1,3.35,steel],[6.7,3.73,blue],
    [7.05,3.78,silver],[7.85,3.78,black],[8.05,4.28,gold],[10.4,4.28,foil],
    [10.84,4.28,black],[11.06,4.28,gold],[15.8,4.28,gold],[16.3,4.28,ink],
    [16.87,3.02,steel],[21.3,3.02,black],[21.7,4.28,steel],[22.1,4.28,blue],
    [22.39,4.29,white],[22.7,4.29,black],[24.8,4.29,gold]
  ],12);
  fairing(0,0,4.65,24.8,1.34,6,12,flat,()=>silver);
  lathe(0,0,[[25,2.57],[27.43,2.57,black],[27.85,3.37,steel],[28.25,3.37,blue],
    [31.8,3.37,white],[32.16,3.37,steel],[34.65,3.37,black],[35.24,3.37,white]],12);
  fairing(0,0,3.62,35.24,4,13,12,flat,t=>t<.34 ? white : blue);
  lathe(0,0,[[37,1.62],[38.9,1.62,black],[39.18,1.69,white],[40.3,1.69,gold],
    [40.56,1.69,black],[40.87,1.69,silver],[41.13,1.69,blue]],16);
  fairing(0,0,1.75,41.13,.26,3,16,flat,()=>silver);
  for(let i=0;i<12;i++) {
    const a=i*PI/6,b=(i+1)*PI/6;
    const x=4.23*sin(a), z=4.23*cos(a);
    beam(x,8.22,z,x,15.8,z,.28,i%3 ? foil : silver);
    beam(x,16.2,z,x,21.7,z,.26,silver);
    beam(x,16.4,z,4.23*sin(b),21.5,4.23*cos(b),.21,gold);
    inset(tools,a+PI/12,32.3,3.39,[[0,.49],[1.6,.73,0x0b416b],[1.8,.72,lamp,true]]);
  }
  const engines=[[0,0,2.25]];
  for(const d of [-1,1]) {
    for(const s of [-1,1]) {
      // Independent spherical tanks with gold skirts sit above the outriggers.
      const x=5.18*d,z=5.18*s;
      engines.push([x,z,1.08]);
      lathe(x,z,[[3,1.22],[3.3,1.22,steel],[4.74,.88,black],[5.61,1.67,gold],
        [6.08,1.67,black],[6.5,1.8,silver],[7.2,1.9,blue],[10.52,1.9,gold],
        [10.9,1.9,ink],[11.5,1.32,foil],[19.14,1.32,black],[19.45,1.75,silver],
        [21.4,1.75,blue],[21.77,1.75,black],[22.3,1.29,gold],[23.47,1.29,steel],
        [24,1.83,silver],[25.2,2.03,white],[25.54,2.03,blue],[27.85,2.03,white],
        [28.1,2.03,gold],[28.7,2.03,white]],20);
      fairing(x,z,2.16,28.7,2.05,10,20,t=>sqrt(t*(2-t)),t=>t>.66 ? steel : white);
      for(const y of [12.15,15.9]) {
        lathe(x,z,[[y,.78],[y+.39,1.39,foil],[y+1.24,1.81,gold],[y+2.19,1.81,gold],
          [y+3.1,1.39,foil],[y+3.59,.77,foil]],16);
      }
      for(const y of [10,19.8]) beam(2.4*d,y,2.4*s,x,y,z,.53,steel);
      beam(x+1.32*d,10,z+1.32*s,x+1.32*d,21.3,z+1.32*s,.18,silver);
      beam(2.72*d,21.54,2.72*s,x,22.18,z,.31,gold);
      for(const y of [13.99,17.74]) {
        lathe(x,z,[[y,1.83],[y+.22,1.83,black],[y+.36,1.83,silver]],16);
      }
      box(x,8.57,z+1.9*s,.24,3.14,.18,silver);
      box(x,26.54,z+2*s,1.03,.48,.1,black);
      box(x,26.54,z+2.06*s,.61,.23,.03,lamp,true);
    }
    // Folded struts terminate in wide feet beside each engine.
    for(const [u,v] of [[d,0],[0,d]]) {
      beam(3.8*u,13,3.8*v,7*u,3.35,7*v,.38,gold);
      beam(3.6*u,6.3,3.6*v,6.58*u,4.7,6.58*v,.32,silver);
      lathe(7*u,7*v,[[3,.64],[3.26,.64,gold],[3.66,.28,steel]],12);
    }
    inset(tools,d===1 ? 0 : PI,28.59,3.41,[[0,1.02],[2.76,1.02,blue]]);
    inset(tools,d===1 ? 0 : PI,29.36,3.44,[[0,.6],[1.24,0,white]]);
    // Stowed thermal radiators on opposite faces of the descent stage.
    wing(tools,d,0,.48,[[3.7,15.3,20.75],[4.85,14.85,19.35],
      [6.28,14.35,16.4]],[[.13,gold],[.78,blue],[.87,silver],[1,black]]);
    wing(tools,0,d,.38,[[3.65,11.7,15.35],[4.85,11.25,14.55],
      [5.82,10.9,12.15]],[[.17,foil],[.78,gold],[.9,silver],[1,black]]);
  }
  return engines;
}

// Enamel on the broad upper skins of the four types of stabiliser. The
// leading tips, root rails, and inset panels share their colours with the
// fairings and the narrow fin skins. A few adjoining cells belong to each
// panel so these details remain visible in plan view.
function vanePaint(site,x,z,limit) {
  const u=max(abs(x),abs(z)),v=min(abs(x),abs(z));
  const high=x*z>0, edge=limit-u;
  const rail=v<=1, channel=v>=9 && v<12;
  const joint=edge%6===0, panel=Math.floor((u+2)/6)%3;
  if(site==="harbor") {
    if(edge<=1 || edge===6) return orange;
    if(rail || channel) return ink;
    if(joint) return seam;
    if(high && v>5 && u-v<5) return 0xe55b1d;
    return panel===0 ? silver : panel===1 ? white : 0xaec0ce;
  }
  if(site==="polar") {
    if(edge<=1 || edge===6) return 0x00878e;
    if(rail) return 0x0b1d36;
    if(channel) return high ? 0x00878e : 0x2c778e;
    if(joint) return steel;
    return panel===0 ? 0x80fff2 : panel===1 ? 0xebffff : 0xb9c6d4;
  }
  if(site==="mesa") {
    if(edge<=1 || channel) return 0x821427;
    if(edge===6 || rail || joint) return 0xffbc47;
    if(high && u-v<5) return 0xe3291b;
    return panel===0 ? 0xffedc7 : panel===1 ? 0xe3291b : 0xb9c6d4;
  }
  // Lunar thermal blankets, blue radiator panels and gold edge rails.
  if(edge<=1 || rail) return 0xd2902a;
  if(channel) return 0x3463b6;
  if(joint) return seam;
  return panel===0 ? 0xf7b53f : panel===1 ? 0xb9c6d4 : 0x3463b6;
}

// The outer vanes complete the margin around the coded nose and wing
// surfaces. Skip a vane only if the entire cell fits inside a fairing.
function stabilizers({plate,quad,point},unit,limit,caps,{site,profile,trim,lip=1.08}) {
  const size=limit*2+1;
  const heights=new Float32Array(size*size);
  const index=(i,j)=>(j+limit)*size+i+limit;
  for(let i=-limit;i<=limit;i++) for(let j=-limit;j<=limit;j++) {
    const covered=caps.some(([x,z,r])=>
      (abs(i*unit-x)+unit/2)**2+(abs(j*unit-z)+unit/2)**2<r*r);
    if(!covered) heights[index(i,j)]=profile(i,j);
  }
  const level=(i,j)=>abs(i)>limit || abs(j)>limit ? 0 : heights[index(i,j)];
  for(let i=-limit;i<=limit;i++) for(let j=-limit;j<=limit;j++) {
    const y=level(i,j);
    if(!y) continue;
    const x=i*unit,z=j*unit,d=unit/2;
    plate(i,j,y,[[x-d,z-d],[x+d,z-d],[x+d,z+d],[x-d,z+d]],vanePaint(site,i,j,limit));
    const edge=max(abs(i),abs(j)), rib=min(abs(i),abs(j));
    const color=edge===limit || edge===19 ? trim :
      rib<=1 || rib>=9 && rib<12 ? steel : edge%6===0 ? ink : 0xaec0ce;
    for(const [sx,sz] of [[0,1],[0,-1],[1,0],[-1,0]]) {
      const other=level(i+sx,j+sz);
      if(y<=other) continue;
      const low=max(y-1.35,other || y-(edge===limit ? lip : .23));
      const x0=x+(sx+sz)*d,z0=z+(sz-sx)*d,x1=x+(sx-sz)*d,z1=z+(sz+sx)*d;
      quad(point(x0,y,z0),point(x0,low,z0),point(x1,low,z1),point(x1,y,z1),color,sx,0,sz);
    }
  }
}

const vehicles={
  harbor:{build:harbor,trim:orange,lip:.23,profile(x,z) {
    const high=x*z>0;
    x=abs(x); z=abs(z);
    const u=max(x,z),v=min(x,z);
    if(u-v<=2 && v>=6 && u<=15) return 24.1-(u-8)*.067;
    if(v>=12) return 8.1+(high ? 1.35 : 1.04)*(25-u)+.23*(v-12);
    const ridge=v<=1 ? 4.3 : v<=4 ? 1.1 : v<=8 ? 0 : 1.6;
    return 4.7+(25-u)*(.72+ridge*.12)+(high && v>5 ? 1.2 : 0);
  }},
  polar:{build:polar,trim:0x08bea6,profile:polarProfile},
  mesa:{build:mesa,trim:0xc22817,profile:mesaProfile},
  lunar:{build:lunar,trim:0xd2902a,profile(x,z) {
    const high=x*z>0;
    x=abs(x); z=abs(z);
    const u=max(x,z),v=min(x,z);
    if(u-v<=2 && u<=14) return 22.65;
    if(v<=1) return 14.7-(u-14)*.94;
    return 6.6+Math.floor((25-u)/4)*.47+(v<9 ? .88 : 0)+
      (high && v>7 && u-v<5 ? 2.5 : 0);
  }}
};

export function buildRocket(site,tools,unit,limit) {
  const vehicle=vehicles[site], caps=[];
  const engines=vehicle.build({...tools,unit,fairing(x,z,r,y,h,levels,n,curve,band) {
    // The apothem is inside every facet, even for the low-poly hardware.
    caps.push([x,z,r*cos(PI/n)]);
    tools.fairing(x,z,r,y,h,levels,n,curve,band);
  }});
  stabilizers(tools,unit,limit,caps,{...vehicle,site});
  return engines;
}

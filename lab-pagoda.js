// A five-storey timber pagoda. All tower geometry fits inside the 15.3-unit
// square used by the invitation renderer. The garden is a separate layer.
const vermilion=0xb8291c, red=0xe54a2b, darkRed=0x69231d;
const timber=0x58372c, gold=0xeab451, paleGold=0xffd68a;
const tile=0x344c5e, tileHi=0x647d87, tileDark=0x223541;
const stone=0x686e70, cream=0xf1cd92, glow=0xffc36b;

// Four horizontal corners, in a consistent order around the axis.
function square(r,y) {
  return [[-r,y,-r],[r,y,-r],[r,y,r],[-r,y,r]];
}
function ring(tools,outer,inner,color,lit=false) {
  const {point,quad}=tools;
  const a=square(outer[0],outer[1]), b=square(inner[0],inner[1]);
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    quad(point(...a[i]),point(...a[j]),point(...b[j]),point(...b[i]),
      color,0,1,0,lit);
  }
}
function fascia(tools,r,low,high,color) {
  const {point,quad}=tools;
  const a=square(r,low), b=square(r,high);
  const normals=[[0,0,-1],[1,0,0],[0,0,1],[-1,0,0]];
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    quad(point(...a[i]),point(...a[j]),point(...b[j]),point(...b[i]),
      color,...normals[i]);
  }
}
// Position a narrow detail on one of the four elevations. The local u axis
// runs horizontally across that elevation.
function elevation(tools,side,u,y,r,w,h,d,color,lit=false) {
  const {box}=tools;
  if(side===0) box(u,y,r,w,h,d,color,lit);
  if(side===1) box(r,y,-u,d,h,w,color,lit);
  if(side===2) box(-u,y,-r,w,h,d,color,lit);
  if(side===3) box(-r,y,u,d,h,w,color,lit);
}
// Thin painted or carved details flush with a facade need only the outward
// face. This keeps the many shoji lattice strips inexpensive during orbit.
function panel({point,quad},side,u,y,r,w,h,color,lit=false) {
  const p=(a,b)=>side===0 ? point(a,b,r) : side===1 ? point(r,b,-a) :
    side===2 ? point(-a,b,-r) : point(-r,b,a);
  const normals=[[0,0,1],[1,0,0],[0,0,-1],[-1,0,0]];
  quad(p(u-w/2,y-h/2),p(u+w/2,y-h/2),p(u+w/2,y+h/2),p(u-w/2,y+h/2),
    color,...normals[side],lit);
}

function roof(tools,r,core,y,storey) {
  const {box,beam}=tools;
  // A deep tiled eave, its vermilion underside and bronze drip edge.
  fascia(tools,r-.13,y-.39,y-.22,darkRed);
  ring(tools,[r-.13,y-.22],[r,y-.22],tileDark);
  fascia(tools,r,y-.22,y-.04,tileDark);
  fascia(tools,r,y-.04,y+.09,tileHi);
  // Shallow stepped tiles make the curved roof visible in elevation while
  // leaving a continuous set of upward-facing surfaces for the QR paint.
  const tiers=6, inner=core-.12;
  let prev=r, bottom=y+.09;
  for(let k=1;k<=tiers;k++) {
    const t=k/tiers, next=r-(r-inner)*t;
    const top=y+.09+1.48*(t**1.54);
    ring(tools,[prev,bottom],[next,bottom],k%2 ? tile : tileHi);
    fascia(tools,next,bottom,top,k%2 ? tileDark : tile);
    bottom=top; prev=next;
  }
  // Regular ceramic end caps and short rafter tails below the eaves.
  const count=Math.floor(2*r/.49);
  for(let side=0;side<4;side++) {
    for(let i=0;i<=count;i++) {
      const u=-r+.22+(2*r-.44)*i/count;
      panel(tools,side,u,y-.17,r+.103,.16,.22,i%4===0 ? gold : tileHi);
      if(i%4===0)
        elevation(tools,side,u,y-.40,r-.32,.13,.29,.42,vermilion);
    }
  }
  // Raised ridge ornaments are set inboard of the silhouette limits.
  for(const x of [-1,1]) for(const z of [-1,1]) {
    const a=r-.19, b=r-.43;
    beam(x*b,y+.07,z*b,x*a,y+.35,z*a,.13,gold);
    box(x*a,y+.36,z*a,.17,.20,.17,paleGold);
  }
}

export function buildPagoda(tools) {
  const {box,beam,lathe,light}=tools;
  // The square plinth also gives the four corners of the QR a real surface.
  box(0,0,0,15.3,.5,15.3,stone);
  box(0,.32,0,12.4,.20,12.4,darkRed);
  box(0,.48,0,11.9,.14,11.9,gold);
  box(0,.62,0,11.55,.16,11.55,timber);
  const widths=[4.85,4.30,3.76,3.22,2.71];
  const roofs=[7.42,6.62,5.82,5.02,4.22];
  for(let floor=0;floor<5;floor++) {
    const r=widths[floor], y=.76+floor*5.12, eave=y+3.30;
    box(0,y+.10,0,2*r+.6,.20,2*r+.6,darkRed);
    box(0,y+.25,0,2*r+.47,.10,2*r+.47,gold);
    box(0,y+1.65,0,2*r-.45,2.7,2*r-.45,cream);
    // Timber framework, recessed paper screens and fine wooden lattices.
    for(let side=0;side<4;side++) {
      const bays=floor<2 ? 5 : 3;
      for(let k=0;k<=bays;k++) {
        const u=-r+2*r*k/bays;
        elevation(tools,side,u,y+1.72,r,.27,3.13,.32,vermilion);
        elevation(tools,side,u,y+.45,r,.36,.27,.40,darkRed);
      }
      for(let k=0;k<bays;k++) {
        const u=-r+(k+.5)*2*r/bays, w=2*r/bays-.33;
        panel(tools,side,u,y+1.81,r-.054,w,2.10,timber);
        panel(tools,side,u,y+1.81,r-.003,w-.16,1.94,
          (k+floor)%3===0 ? 0xffc77c : 0xe9bd7a);
        for(let j=-1;j<=1;j++)
          panel(tools,side,u+j*w/4,y+1.81,r+.031,.052,1.95,darkRed);
        for(const dy of [-.53,0,.53])
          panel(tools,side,u,y+1.81+dy,r+.039,w-.14,.055,darkRed);
      }
      elevation(tools,side,0,y+.56,r+.04,2*r+.22,.20,.28,vermilion);
      elevation(tools,side,0,y+2.98,r+.04,2*r+.42,.30,.39,vermilion);
      elevation(tools,side,0,y+3.17,r+.07,2*r+.54,.10,.44,gold);
      // Layered bracket blocks supporting the projecting roof.
      for(let k=0;k<=bays;k++) {
        const u=-r+2*r*k/bays;
        elevation(tools,side,u,y+3.09,r+.26,.42,.23,.52,darkRed);
        elevation(tools,side,u,y+3.25,r+.39,.54,.16,.67,red);
      }
    }
    roof(tools,roofs[floor],r-.27,eave,floor);
    box(0,eave+.91,0,2*(r-.32),1.86,2*(r-.32),tileDark);
    if(floor<4) {
      // Balustrade along the gallery outside the next storey.
      const b=r+.25;
      fascia(tools,b,y+.25,y+.39,darkRed);
    }
  }
  // Copper finial and nine rings of the sorin, at the very top.
  lathe(0,0,[[26.05,.67],[26.3,.67,gold],[26.48,.49,darkRed],
    [27.75,.30,tile],[27.91,.67,gold],[28.2,.67,gold],[28.36,.39,darkRed],
    [28.62,.44,gold],[28.83,.22,tile],[30.58,.18,gold],
    [30.75,.30,paleGold],[30.92,.16,gold],[31.14,.03,paleGold]],20);
  for(let i=0;i<9;i++) {
    const y=28.78+i*.204, r=.47-i*.018;
    lathe(0,0,[[y,r*.75],[y+.035,r,paleGold],[y+.085,r,gold],
      [y+.115,r*.72,darkRed]],16);
  }
  for(const x of [-1,1]) for(const z of [-1,1])
    light(x*4.9,2.3,z*4.9,glow,.38);
  return [];
}

// Garden structures live outside the code-bearing square.
export function pagodaGarden(tools) {
  const {box,beam,lathe,point,quad,light}=tools;
  const moss=0x627541, gravel=0x888478, bark=0x54362c;
  // A stone-faced island with a broad moss terrace.
  lathe(0,0,[[-3.25,15.35],[-3.04,15.82,tileDark],[-2.57,15.82,stone],
    [-2.44,15.9,tileHi],[-.91,15.9,stone],[-.71,16,gravel],
    [-.54,16,moss],[-.48,15.75,gravel],[-.46,0,moss]],64);
  for(let i=0;i<64;i++) {
    const a=i*Math.PI/32, x=Math.sin(a),z=Math.cos(a);
    // Individual masonry joints on the island's face.
    if(i%2===0) beam(15.91*x,-2.39,15.91*z,15.91*x,-.95,15.91*z,.038,tileDark);
    if(i%4===0) {
      box(15.7*x,-.35,15.7*z,.18,.23,.18,gold);
      light(15.7*x,-.16,15.7*z,glow,.28);
    }
  }
  // Floating paper lanterns sit at water level beyond the garden wall.
  for(let i=0;i<20;i++) {
    const a=i*2.4,r=18.5+6.6*(.5+.5*Math.sin(i*6.97));
    const x=r*Math.sin(a),z=r*Math.cos(a),w=.44+.21*Math.cos(i*2.48);
    const tint=i%3===0 ? 0xffad63 : 0xff7841;
    box(x,-2.96,z,w*1.5,.14,w*1.5,timber);
    box(x,-2.89+w*.59,z,w,w*1.18,w,tint,true);
    box(x,-2.88+w*1.18,z,w*1.06,.042,w*1.06,darkRed);
    light(x,-2.89+w*.78,z,0xffb355,w*2.2,"floating");
  }
  // Granite approach stones leading from the outer bank to the plinth.
  for(let side=0;side<4;side++) {
    for(let j=0;j<5;j++) {
      const d=8.13+j*1.48;
      elevation(tools,side,0,-.36,d,2.16,.18,1.16,j%2 ? 0x777972 : gravel);
      for(const u of [-1.37,1.37])
        elevation(tools,side,u,-.40,d,.19,.10,.74,stone);
    }
  }
  function lantern(x,z) {
    lathe(x,z,[[-.43,.59],[-.27,.59,stone],[-.20,.43,gravel],
      [.16,.31,stone],[.25,.47,gravel],[.42,.47,stone],
      [.50,.32,tileDark]],8);
    box(x,.88,z,.48,.71,.48,glow,true);
    for(const a of [-1,1]) for(const b of [-1,1])
      box(x+.27*a,.88,z+.27*b,.09,.79,.09,tileDark);
    lathe(x,z,[[1.23,.44],[1.33,.61,tile],[1.45,.48,tileHi],
      [1.72,.19,tile],[1.79,.20,gold],[1.96,.05,gold]],8);
    light(x,.93,z,glow,.8);
  }
  for(const [x,z] of [[-8.7,8.7],[8.7,8.7],[-8.7,-8.7],[8.7,-8.7],
    [-12,0],[12,0],[0,-12],[0,12]]) lantern(x,z);
  // Blossoms are small, irregular faceted clusters on branching trunks.
  let seed=21927;
  function rand() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  function blossom(x,y,z,r,color) {
    const v=[
      point(x,y+r*.72,z), point(x+r,y,z), point(x,y,z+r),
      point(x-r,y,z), point(x,y,z-r), point(x,y-r*.64,z)
    ];
    for(let i=1;i<=4;i++) {
      const j=i%4+1, a=(i-1)*Math.PI/2, b=i*Math.PI/2;
      const nx=Math.cos((a+b)/2), nz=Math.sin((a+b)/2);
      quad(v[0],v[i],v[j],v[j],color,nx*.47,.65,nz*.47);
      quad(v[5],v[j],v[i],v[i],color,nx*.47,-.65,nz*.47);
    }
  }
  const pinks=[0xe995a7,0xf2b6bd,0xffd7cf,0xd77a98];
  for(const [x,z] of [[-11,-6.7],[11,-6.7],[-11,6.7],[11,6.7],
    [-5.6,-11.8],[5.6,-11.8],[-5.6,11.8],[5.6,11.8]]) {
    beam(x,-.42,z,x+.24,1.42,z-.13,.39,bark);
    for(let b=0;b<5;b++) {
      const a=b*2*Math.PI/5+rand()*.32;
      const dx=Math.cos(a)*(1.03+rand()*.30), dz=Math.sin(a)*(1.03+rand()*.30);
      const y=2.25+rand()*.78;
      beam(x+.14, .7+rand()*.32,z,x+dx,y,z+dz,.16,bark);
      for(let k=0;k<3;k++) {
        const bx=x+dx+(rand()-.5)*.94, bz=z+dz+(rand()-.5)*.94;
        blossom(bx,y+(rand()-.5)*.68,bz,.40+rand()*.31,
          pinks[Math.floor(rand()*pinks.length)]);
      }
    }
  }
}

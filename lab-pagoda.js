// A timber pagoda and its staggered waterfront cloisters. +Z faces the approach.
// The low roofs interlock in plan, while their open galleries are separated in elevation.
const {sin,cos,PI,abs,hypot}=Math;
const vermilion=0xb8291c, red=0xe54a2b, darkRed=0x69231d;
const timber=0x58372c, gold=0xeab451, paleGold=0xffd68a;
const tile=0x344c5e, tileHi=0x647d87, tileDark=0x223541;
const stone=0x686e70, cream=0xf1cd92, glow=0xffc36b;

// Move a complete structure without changing its local facade coordinates.
function shifted(t,x,z) {
  return {...t,
    point:(u,y,v)=>t.point(u+x,y,v+z),
    box:(u,y,v,...rest)=>t.box(u+x,y,v+z,...rest),
    beam:(u,y,v,U,Y,V,...rest)=>t.beam(u+x,y,v+z,U+x,Y,V+z,...rest),
    lathe:(u,v,...rest)=>t.lathe(u+x,v+z,...rest),
    light:(u,y,v,...rest)=>t.light(u+x,y,v+z,...rest)};
}
function elevation(t,side,u,y,r,w,h,d,color,lit=false) {
  const {box}=t;
  if(side===0) box(u,y,r,w,h,d,color,lit);
  if(side===1) box(r,y,-u,d,h,w,color,lit);
  if(side===2) box(-u,y,-r,w,h,d,color,lit);
  if(side===3) box(-r,y,u,d,h,w,color,lit);
}
function panel({point,quad},side,u,y,r,w,h,color,lit=false) {
  const p=(a,b)=>side===0 ? point(a,b,r) : side===1 ? point(r,b,-a) :
    side===2 ? point(-a,b,-r) : point(-r,b,a);
  const n=[[0,0,1],[1,0,0],[0,0,-1],[-1,0,0]][side];
  quad(p(u-w/2,y-h/2),p(u+w/2,y-h/2),p(u+w/2,y+h/2),p(u-w/2,y+h/2),color,...n,lit);
}
// Ceramic hipped roofs use curved surfaces. Every eave reaches its actual
// footprint, and the rise at a corner is shared by both adjoining roof slopes.
function hipRoof(t,r,core,y,rise) {
  const {point,quad,beam,box}=t;
  const edge=(s,u,r,Y)=>{
    const a=(2*u-1)*r;
    return s===0 ? [a,Y,r] : s===1 ? [r,Y,-a] :
      s===2 ? [-a,Y,-r] : [-r,Y,a];
  };
  const top=(s,u,v,down=0)=>{
    const rad=r+(core-r)*v;
    const Y=y+rise*(v**1.42)+.47*(abs(2*u-1)**5)*(1-v)**2-down;
    return edge(s,u,rad,Y);
  };
  const vert=(s,u,v,down=0)=>point(...top(s,u,v,down));
  for(let s=0;s<4;s++) {
    const n=Math.max(12,Math.round(2*r/.42)), levels=5;
    for(let i=0;i<n;i++) {
      const u=i/n,U=(i+1)/n;
      // Thin bronze drip rail and the painted wood underneath.
      const [nx,nz]=[[0,1],[1,0],[0,-1],[-1,0]][s];
      quad(vert(s,u,0,.19),vert(s,U,0,.19),vert(s,U,0),vert(s,u,0),tileHi,nx,0,nz);
      quad(vert(s,u,0,.44),vert(s,U,0,.44),vert(s,U,0,.19),vert(s,u,0,.19),darkRed,nx,0,nz);
      // Expose the rolled vermilion lip from above as well as in profile.
      for(let k=-1;k<levels;k++) {
        const v=k<0 ? 0 : k===0 ? .067 : k/levels,V=k<0 ? .067 : (k+1)/levels;
        const A=top(s,u,v),B=top(s,U,v),C=top(s,U,V),D=top(s,u,V);
        const ax=B[0]-A[0],ay=B[1]-A[1],az=B[2]-A[2];
        const bx=D[0]-A[0],by=D[1]-A[1],bz=D[2]-A[2];
        let nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
        if(ny<0) {nx=-nx;ny=-ny;nz=-nz;}
        const len=hypot(nx,ny,nz)||1;
        quad(point(...A),point(...B),point(...C),point(...D),
          k<0 ? vermilion : i%4===0 ? tileHi : k%2 ? tile : 0x3c5668,nx/len,ny/len,nz/len);
      }
      // Half-round end tiles, cut short to remain inside the eave.
      if(i%2===0) {
        const p=top(s,(u+U)/2,.014), q=top(s,(u+U)/2,.09);
        beam(...p,...q,.075,tileHi);
      }
      if(i%3===0) {
        const p=top(s,(u+U)/2,.14,.47), q=top(s,(u+U)/2,.025,.47);
        beam(...p,...q,.14,vermilion);
      }
    }
    // Copper ridge caps run up each hip to the upper gallery.
    for(let k=0;k<5;k++) {
      const a=top(s,0,k/5),b=top(s,0,(k+1)/5);
      beam(...a,...b,.13,k%2 ? gold : tileDark);
    }
    const p=top(s,0,0);
    box(p[0]*.99,p[1]+.035,p[2]*.99,.13,.13,.13,gold);
  }
}
function bell(t,x,y,z) {
  const {lathe,beam,light}=t;
  beam(x,y+.39,z,x,y+.02,z,.055,gold);
  lathe(x,z,[[y-.39,.22],[y-.32,.25,gold],[y-.25,.22,timber],
    [y-.02,.15,gold],[y+.04,.07,paleGold]],10);
  beam(x,y-.31,z,x,y-.5,z,.07,gold);
  light(x,y-.1,z,glow,.29);
}
function gallery(t,r,y,floor) {
  const {box,beam,light}=t;
  // Floor and handrail are rings around an open walkway.
  box(0,y+.04,0,2*r,.22,2*r,darkRed);
  const inner=r-.73, bays=floor<2 ? 5 : 3;
  for(let s=0;s<4;s++) {
    elevation(t,s,0,y+.2,r-.035,2*r,.13,.16,gold);
    elevation(t,s,0,y+.88,r-.04,2*r-.12,.13,.13,vermilion);
    elevation(t,s,0,y+.45,r-.04,2*r-.12,.075,.10,darkRed);
    for(let j=0;j<=bays*2;j++)
      elevation(t,s,-r+.12+(2*r-.24)*j/(bays*2),y+.57,r-.04,.09,.74,.10,vermilion);
    for(let j=0;j<=bays;j++) {
      const u=-inner+2*inner*j/bays;
      elevation(t,s,u,y+1.69,inner,.24,2.96,.28,vermilion);
      elevation(t,s,u,y+.39,inner,.34,.28,.37,darkRed);
      elevation(t,s,u,y+2.91,inner+.16,.4,.23,.6,darkRed);
      elevation(t,s,u,y+3.08,inner+.28,.51,.15,.75,red);
      if(j===bays) continue;
      const m=u+inner/bays, w=2*inner/bays-.30;
      // The first and third storeys have open bays at the corners.
      if((floor===0 || floor===2) && (j===0 || j===bays-1)) continue;
      // Opposite central bays on the other levels form open passages.
      if((floor===1 || floor===3) && j===Math.floor(bays/2)) continue;
      panel(t,s,m,y+1.7,inner-.06,w,2.34,timber);
      panel(t,s,m,y+1.7,inner-.035,w-.14,2.18,
        (j+s+floor)%3===0 ? 0xffbd76 : cream);
      for(let k=-1;k<=1;k++)
        panel(t,s,m+k*w/4,y+1.7,inner-.01,.047,2.17,darkRed);
      for(const dy of [-.57,0,.57])
        panel(t,s,m,y+1.7+dy,inner+.005,w-.12,.052,darkRed);
    }
    elevation(t,s,0,y+3.09,inner+.11,2*inner+.42,.22,.42,vermilion);
  }
  // A small hanging bronze bell under each corner of the eave.
  if(floor<4) for(const x of [-1,1]) for(const z of [-1,1])
    bell(t,x*(r-.16),y+2.94,z*(r-.16));
  light(0,y+1.75,inner+.12,glow,.45);
}
// Rectangular tile roofs on the separate gate and cloister wings. The long
// ridge is gently arched, with raised end tiles; their columns leave open air.
function gable(t,x0,x1,z0,z1,y,rise,alongX) {
  const {point,quad,box,beam,light}=t;
  const at=(u,v,below=0)=>{
    const x=alongX ? x0+(x1-x0)*u : x0+(x1-x0)*v;
    const z=alongX ? z0+(z1-z0)*v : z0+(z1-z0)*u;
    const crown=1-abs(2*v-1);
    const Y=y+rise*crown**1.32+.34*abs(2*u-1)**5+.17*abs(2*v-1)**7-below;
    return [x,Y,z];
  };
  const n=Math.max(8,Math.ceil((alongX?x1-x0:z1-z0)/.4));
  for(let i=0;i<n;i++) {
    const u=i/n,U=(i+1)/n;
    for(let j=0;j<8;j++) {
      const v=j/8,V=(j+1)/8;
      const slope=(1-abs(2*(v+V)/2-1)), side=(v+V)/2<.5 ? -1 : 1;
      quad(point(...at(u,v)),point(...at(U,v)),point(...at(U,V)),point(...at(u,V)),
        i%4===0 ? tileHi : j%2 ? tile : 0x3b5463,
        alongX ? 0 : side*.44, .86,alongX ? side*.44 : 0);
      if(i%3===0 && (j===0 || j===7))
        beam(...at((u+U)/2,v),...at((u+U)/2,V),.069,tileHi);
    }
    beam(...at(u,.5),...at(U,.5),.15,gold);
    for(const v of [0,1]) {
      quad(point(...at(u,v,.26)),point(...at(U,v,.26)),point(...at(U,v)),point(...at(u,v)),
        darkRed,alongX ? 0 : v*2-1,0,alongX ? v*2-1 : 0);
    }
  }
  // Columns are inset from the roof boundary, and never close the alley.
  const posts=Math.max(2,Math.round((alongX?x1-x0:z1-z0)/2.4));
  for(let i=0;i<=posts;i++) {
    const u=.13+.74*i/posts;
    for(const v of [.19,.81]) {
      const [x,top,z]=at(u,v), h=top+.1;
      box(x,-.1,z,.54,.35,.54,stone);
      box(x,h/2,z,.24,h,.24,vermilion);
      box(x,h-.25,z,.42,.27,.42,darkRed);
      box(x,h-.03,z,.55,.16,.55,red);
    }
    if(i===0 || i===posts) {
      const a=at(u,.16,.3),b=at(u,.84,.3);
      beam(...a,...b,.23,vermilion);
    }
  }
  for(const v of [.19,.81])
    beam(...at(.11,v,.29),...at(.89,v,.29),.24,vermilion);
  const [x,top,z]=at(.5,.16);
  bell(t,x,top-.34,z);
  light(x,top-.5,z,glow,.55);
}

export function buildPagoda(tools) {
  const t=shifted(tools,-1.5,-1.5), {box,beam,lathe,light}=t;
  // Stepped stone footings under the main hall only.
  box(0,-.12,0,9.15,.38,9.15,stone);
  box(0,.13,0,8.78,.16,8.78,tileHi);
  const widths=[4.15,3.72,3.24,2.77,2.27];
  const roofs=[6.15,5.32,4.57,3.83,3.15];
  for(let f=0;f<5;f++) {
    const y=.48+5*f, r=widths[f], core=r-.73;
    gallery(t,r,y,f);
    hipRoof(t,roofs[f],core,y+3.22,1.48);
    // A compact upper storey bridges the roof without filling the gallery.
    box(0,y+3.91,0,core*1.82,1.43,core*1.82,tileDark);
  }
  lathe(0,0,[[25.13,.68],[25.39,.68,gold],[25.58,.44,darkRed],
    [26.98,.27,tile],[27.18,.60,gold],[27.45,.60,gold],[27.67,.34,darkRed],
    [27.92,.41,gold],[28.09,.21,tile],[30.58,.17,gold],
    [30.77,.28,paleGold],[30.96,.14,gold],[31.14,.03,paleGold]],20);
  for(let i=0;i<9;i++) {
    const y=28.16+i*.266,r=.47-i*.018;
    lathe(0,0,[[y,r*.75],[y+.035,r,paleGold],[y+.085,r,gold],
      [y+.115,r*.72,darkRed]],16);
  }
  // The roofs meet at their eaves in plan, but are at different heights.
  // The open passage between the supports is visible from either elevation.
  gable(tools,4.65,7.65,-7.65,-2.10,5.42,1.18,false);
  gable(tools,4.65,7.65,-2.10,1.60,2.44,.65,false);
  gable(tools,4.65,7.65,1.60,4.65,4.30,.87,false);
  gable(tools,-7.65,-3.20,4.65,7.65,2.72,.74,true);
  gable(tools,-3.20,1.15,4.65,7.65,3.31,.83,true);
  gable(tools,1.15,7.65,4.65,7.65,5.04,1.06,true);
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

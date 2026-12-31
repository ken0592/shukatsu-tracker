// An unarmed, articulated vacuum-service machine. +Z is the front.
// All parts are fixed in the docking frame, including the small servos.
const {sin,cos,PI,sqrt}=Math;
const ink=0x162338, rubber=0x243044, steel=0x8195a8, silver=0xc3d2d6;
const ivory=0xd9e4de, teal=0x177c80, mint=0x65ffe0, amber=0xffb541;
const red=0xc44031, dark=0x33465a, blue=0x28607c;

// Chamfered vertical armor with a flat top. Each edge has its own normal.
function armor(t,x,y,z,w,h,d,c,color,edge=dark) {
  const {point,quad}=t;
  const a=w/2,b=d/2;
  const ring=[[-a+c,-b],[a-c,-b],[a,-b+c],[a,b-c],
    [a-c,b],[-a+c,b],[-a,b-c],[-a,-b+c]];
  const lo=ring.map(([u,v])=>point(x+u,y-h/2,z+v));
  const hi=ring.map(([u,v])=>point(x+u,y+h/2,z+v));
  for(let i=0;i<8;i++) {
    const j=(i+1)%8, [u,v]=ring[i], [U,V]=ring[j];
    const nx=V-v,nz=u-U, n=Math.hypot(nx,nz);
    quad(lo[i],lo[j],hi[j],hi[i],color,nx/n,0,nz/n);
  }
  for(let i=1;i<7;i++) quad(hi[0],hi[i],hi[i+1],hi[i+1],edge,0,1,0);
}

// A recessed circular joint, seen along the front of the machine.
function dial(t,x,y,z,r,colors,n=18) {
  const {point,quad}=t;
  const [rim,well,hub]=colors;
  const ring=(radius,depth)=>Array.from({length:n},(_,i)=>
    point(x+radius*sin(2*PI*i/n),y+radius*cos(2*PI*i/n),z+depth));
  const a=ring(r,0),b=ring(r*.84,.055),c=ring(r*.68,.065),d=ring(r*.37,.075);
  const mid=point(x,y,z+.08);
  for(let i=0;i<n;i++) {
    const j=(i+1)%n;
    quad(a[i],a[j],b[j],b[i],rim,0,0,1);
    quad(b[i],b[j],c[j],c[i],well,0,0,1);
    quad(c[i],c[j],d[j],d[i],well,0,0,1);
    quad(d[i],d[j],mid,mid,hub,0,0,1);
  }
}

function grille({box},x,y,z,w,h,n) {
  box(x,y,z,w,h,.10,ink);
  for(let i=0;i<n;i++)
    box(x,y-h*.4+(i+.5)*h*.8/n,z+.075,w*.84,.065,.07,steel);
}

export function buildMecha(t) {
  const {box,beam,lathe,light}=t;
  // The two aisles carry the outer rows. The shoulders and torso fill
  // the opening between them when seen from directly above.
  for(const [r,y,h,color] of [[7.65,0,.5,steel],[7.4,.28,.08,dark]]) {
    for(const s of [-1,1]) {
      box(0,y,s*(r+1.06)/2,2*r,h,r-1.06,color);
      box(s*(r+5.74)/2,y,0,r-5.74,h,2.12,color);
    }
  }
  for(const s of [-1,1]) {
    box(s*7.38,.42,0,.22,.28,14.6,amber);
    box(0,.42,s*7.38,14.6,.28,.22,amber);
    for(let i=-6;i<=6;i+=2) {
      box(s*7.4,.65,i,.26,.16,.6,mint,true);
      box(i,.65,s*7.4,.6,.16,.26,mint,true);
    }
  }
  // Foot plates, five segmented toes, ankle bearings and piston housings.
  for(const s of [-1,1]) {
    const x=s*2.7;
    armor(t,x,.75,.55,3.25,.55,5.6,.5,rubber,steel);
    armor(t,x,1.24,.27,2.9,.67,4.75,.46,teal,ivory);
    armor(t,x,1.8,-.55,2.45,.68,2.6,.36,ivory,steel);
    for(let j=-2;j<=2;j++) {
      box(x+j*.53,1.12,2.67,.43,.42,.73,steel);
      box(x+j*.53,1.37,2.6,.35,.1,.56,ivory);
    }
    dial(t,x,2.05,.81,.75,[silver,ink,amber],16);
    // Shin armor is flanked by two exposed hydraulic rods.
    lathe(x,-.57,[[2.2,.62],[2.55,.8,steel],[5.8,.8,dark],
      [6.12,.96,silver],[6.4,.96,ink]],16);
    armor(t,x,4.25,.05,2.25,3.55,2.1,.34,ivory,teal);
    box(x,4.34,1.13,1.33,2.56,.15,teal);
    box(x,4.42,1.23,.32,2.05,.12,amber);
    for(const d of [-1,1]) {
      const u=x+d*1.15;
      lathe(u,-.82,[[2.52,.15],[2.72,.24,steel],[4.11,.24,dark],
        [4.3,.18,silver],[5.9,.18,silver],[6.13,.26,amber]],10);
    }
    armor(t,x,6.44,.04,2.65,1.2,2.65,.35,red,steel);
    dial(t,x,6.48,1.4,.87,[silver,ink,amber]);
    armor(t,x,8.74,-.4,2.38,3.2,2.2,.33,teal,ivory);
    box(x,8.93,.76,1.5,2.15,.14,ivory);
    box(x,8.95,.86,.22,1.67,.08,red);
    for(const d of [-1,1])
      beam(x+d*.88,7.08,-1.48,x+d*.88,10.48,-1.48,.23,silver);
    dial(t,x,10.57,.79,.78,[steel,ink,amber]);
  }
  // Pelvic frame and articulated waist, held between the two legs.
  armor(t,0,11.25,-.32,6.6,1.55,3.4,.6,dark,steel);
  armor(t,0,12.1,-.25,4.65,1.04,3.25,.5,ivory,teal);
  lathe(0,-.25,[[12.5,1.52],[12.75,1.58,steel],[13.15,1.58,ink],
    [13.35,1.66,amber],[13.77,1.66,rubber],[14,1.76,steel]],24);
  for(let j=-2;j<=2;j++) box(j*.72,11.55,1.43,.55,.52,.18,j?steel:amber);
  // The chest has a broad radiator, split ceramic breastplates and a core.
  armor(t,0,16.85,-.35,6.65,5.2,3.8,.62,teal,ivory);
  armor(t,0,19.65,-.35,7.65,.65,4.0,.58,ivory,steel);
  for(const s of [-1,1]) {
    armor(t,s*2.38,17.7,1.43,2.24,3.55,.72,.27,ivory,steel);
    box(s*2.38,18.86,1.82,1.72,.24,.12,red);
    grille(t,s*2.38,16.77,1.83,1.63,1.29,5);
    box(s*3.19,18.1,1.84,.16,.51,.13,amber,true);
  }
  armor(t,0,17.15,1.47,2.18,3.5,.73,.25,ink,steel);
  dial(t,0,17.7,1.88,.96,[amber,blue,mint],24);
  box(0,15.87,1.87,1.36,.2,.13,mint,true);
  // Rear heat exchangers and a dorsal spine.
  for(const s of [-1,1]) {
    armor(t,s*2.2,17.1,-2.62,2.05,4.1,1.45,.29,dark,steel);
    for(let i=0;i<7;i++)
      box(s*2.2,15.5+i*.47,-3.38,1.55,.14,.18,steel);
  }
  armor(t,0,17.1,-2.54,1.2,4.7,1.22,.2,red,steel);
  lathe(0,-.3,[[20,1.3],[20.3,1.36,steel],[20.7,1.18,ink],
    [21.35,1.18,steel]],20);
  // Helmet, camera bar and twin luminous optics. The central ridge is offset
  // from the visor so the face remains legible at a distance.
  armor(t,0,22.67,-.15,3.65,2.91,3.5,.46,ivory,teal);
  armor(t,0,24.1,-.29,3.39,.56,3.32,.48,teal,steel);
  box(0,24.41,-.26,.55,.23,2.96,red);
  box(0,23.05,1.62,3.37,1.18,.27,ink);
  box(0,23.16,1.79,3.04,.72,.14,blue);
  for(const s of [-1,1]) {
    box(s*.88,23.19,1.89,1.08,.45,.11,mint,true);
    box(s*1.36,22.17,1.67,.45,.62,.2,teal);
    dial(t,s*1.51,22.04,1.8,.21,[steel,ink,amber],10);
  }
  box(0,22.03,1.67,1.54,.44,.18,dark);
  for(let i=-2;i<=2;i++) box(i*.24,22.04,1.79,.1,.28,.09,steel);
  // A short offset sensor mast keeps the silhouette asymmetric.
  beam(-1.42,23.6,-.82,-2.06,25.62,-.87,.18,steel);
  box(-2.06,25.72,-.87,.53,.36,.53,amber,true);
  light(-2.06,25.76,-.87,amber,.33);
  light(0,23.15,2.04,mint,.63);
  // Shoulder sockets, armor pauldrons, forearms and individual fingers.
  for(const s of [-1,1]) {
    const x=s*4.92;
    beam(s*3.38,19.1,-.36,x,19.1,-.36,.8,steel);
    dial(t,x,19.05,1.04,1.15,[silver,ink,amber],20);
    armor(t,x,19.57,-.3,2.66,2.23,3.8,.4,ivory,teal);
    box(x,20.14,1.65,1.88,.33,.15,red);
    box(x,19.58,1.66,1.7,.14,.16,amber,true);
    armor(t,s*5.1,16.66,-.34,1.68,3.19,2.4,.27,teal,steel);
    for(const d of [-1,1])
      beam(s*5.1+d*.5,15.37,-1.48,s*5.1+d*.5,17.94,-1.48,.19,silver);
    dial(t,s*5.1,15.3,.96,.73,[steel,ink,amber],16);
    armor(t,s*5.14,13.59,-.1,2.26,2.77,2.8,.3,ivory,teal);
    box(s*5.14,13.67,1.35,1.43,1.96,.18,teal);
    grille(t,s*5.14,13.85,1.46,1.05,1.27,5);
    box(s*5.14,12.5,1.37,1.63,.24,.15,red);
    armor(t,s*5.14,11.8,.03,1.4,.72,1.76,.23,dark,steel);
    armor(t,s*5.14,11.13,.1,1.6,.77,1.8,.22,teal,ivory);
    for(let j=0;j<4;j++) {
      const u=s*5.14+(j-1.5)*.34;
      box(u,10.49,.54,.27,.65,.62,steel);
      box(u,10.13,.72,.26,.22,.44,ink);
      box(u,10.62,.87,.23,.22,.12,ivory);
    }
    box(s*6.05,10.91,.52,.35,.68,.74,steel);
    box(s*6.07,10.54,.77,.33,.27,.42,ink);
  }
}

// The service bay sits below and outside the coded docking square.
export function mechaBay(t) {
  const {box,beam,lathe,light}=t;
  lathe(0,0,[[-4.1,15.6],[-3.8,16.8,ink],[-3.35,17.1,steel],
    [-3.04,17.1,amber],[-3,16.8,dark],[-3,0,dark]],64);
  box(0,-1.65,0,14.9,2.8,14.9,ink);
  box(0,.035,0,11.5,.57,2.13,dark);
  for(let i=0;i<48;i++) {
    const a=2*PI*i/48,x=sin(a),z=cos(a);
    beam(16.25*x,-2.94,16.25*z,16.77*x,-2.94,16.77*z,.16,i%3?steel:amber,true);
    if(i%6===0) light(16.53*x,-2.77,16.53*z,amber,.52);
  }
  // Two tall service gantries flank the dock; no crossbars over the code.
  for(const s of [-1,1]) {
    const x=s*12.05;
    box(x,-2.52,0,3.7,.82,19.5,ink);
    box(x,-2.04,0,3.43,.18,19.2,steel);
    for(const z of [-7.8,-4.45,4.45,7.8]) {
      box(x,-1.62,z,2.1,.64,2.1,dark);
      box(x,9.45,z,.56,22.1,.56,steel);
      box(x,20.65,z,.95,.54,.95,amber);
      light(x,20.98,z,amber,.52);
      for(const d of [-1,1]) {
        const u=x+d*.77;
        beam(u,-1.3,z,x+d*.24,19.9,z,.16,steel);
      }
    }
    for(const z of [-7.8,4.45]) {
      for(let y=0;y<20;y+=3.8) {
        beam(x,y,z,x,y+3.8,z+3.35,.16,steel);
        beam(x,y+3.8,z,x,y,z+3.35,.16,dark);
      }
      for(const y of [4.1,10.1,16.1,20.4]) {
        box(x,y,z+1.675,1.32,.3,3.35,steel);
        box(x-s*.68,y+.42,z+1.675,.08,.6,3.1,amber);
      }
    }
    // Hoses and equipment are mounted on the outward faces.
    for(const z of [-5.8,-1.9,2,5.9]) {
      box(x,-.82,z,1.77,1.58,2.36,teal);
      box(x-s*.91,-.69,z,.09,.75,1.79,ink);
      for(let j=0;j<4;j++)
        box(x-s*.98,-.96+j*.18,z,.08,.07,1.55,steel);
      box(x, .04,z,1.21,.16,1.67,amber);
    }
  }
  // Low rear control consoles stay behind the QR footprint.
  for(let x=-6;x<=6;x+=3) {
    const z=-11.25;
    box(x,-2.28,z,2.7,.66,2.9,ink);
    box(x,-1.35,z,2.35,1.25,2.36,teal);
    box(x,-.61,z,2.51,.22,2.48,steel);
    box(x,-1.19,z+1.2,1.76,.55,.08,blue);
    box(x,-1.18,z+1.26,1.38,.29,.06,mint,true);
    light(x,-.43,z+1.12,mint,.35);
  }
}

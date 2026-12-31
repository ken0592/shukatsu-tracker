// Lunar maintenance rig. Y is up, +Z points towards the docking apron.
// The servos, armour and limbs move as rigid units around local pivots.
const {sin,cos,hypot,PI}=Math, tau=PI*2;
const black=0x0d1724, iron=0x26333f, gun=0x435365, steel=0x85929b, rim=0xd5e1de;
const chalk=0xefe8d5, tan=0xb9ad94, yellow=0xffac27, orange=0xeb6018, rust=0xa23c16;
const cyan=0x51ecff, mint=0xbafffa, gold=0xffbd45;

function ease(t,start,end) {
  const u=Math.min(1,Math.max(0,(t-start)/(end-start)));
  return u*u*(3-2*u);
}

// Column-major rigid transform around a hinge. Both renderers consume
// these exact same matrices, including the reverse trip and scrubbing.
function hinge(m,i,x,y,z,X,Y,Z,rx,rz) {
  const u=cos(rx),v=sin(rx),a=cos(rz),b=sin(rz);
  m[i]=a;     m[i+1]=b;    m[i+2]=0;
  m[i+4]=-b*u;m[i+5]=a*u;  m[i+6]=v;
  m[i+8]=b*v; m[i+9]=-a*v; m[i+10]=u;
  m[i+12]=X-a*x+b*(u*y-v*z);
  m[i+13]=Y-b*x-a*(u*y-v*z);
  m[i+14]=Z-v*y-u*z;
  m[i+15]=1;
}

function joint(t,pivot,delta,start,end,rx=0,rz=0,raise=0) {
  const [x,y,z]=pivot, [dx,dy,dz]=delta;
  return t.part((p,m,i)=>{
    const f=ease(p,start,end);
    // Clear the heel before swinging a foot underneath the torso.
    const clearance=raise*sin(PI*f);
    hinge(m,i,x,y,z,x+dx*f,y+dy*f+clearance,z+dz*f,rx*f,rz*f);
  });
}

// A folded sheet-metal shell, defined by successive octagonal cross
// sections [height, centre x, centre z, width, depth, corner cut, finish].
function shell({point,quad},rings,cap) {
  let prev;
  for(const [y,x,z,w,d,r,color] of rings) {
    const a=w*.5,b=d*.5;
    const row=[[-a+r,-b],[a-r,-b],[a,-b+r],[a,b-r],[a-r,b],[-a+r,b],[-a,b-r],[-a,-b+r]]
      .map(([u,v])=>({x:x+u,z:z+v,y,i:point(x+u,y,z+v)}));
    if(prev) for(let i=0;i<8;i++) {
      const j=(i+1)%8,p=prev[i],q=prev[j],v=row[i];
      const dx=q.x-p.x,dz=q.z-p.z,h=v.y-p.y;
      const nx=dz*h, nz=-dx*h, ny=dx*(v.z-p.z)-dz*(v.x-p.x);
      const n=hypot(nx,ny,nz);
      if(n) quad(p.i,q.i,row[j].i,v.i,color,nx/n,ny/n,nz/n);
    }
    prev=row;
  }
  for(let i=1;i<7;i++) quad(prev[0].i,prev[i].i,prev[i+1].i,prev[i+1].i,cap,0,1,0);
}

// Machined bearings, ribbed tubes and lamps share the same spindle.
// Its axis can point in any direction, including along a bent limb.
function spindle({point,quad},start,axis,bands,n=12) {
  const [x,y,z]=start,[a,b,c]=axis, r=hypot(a,b);
  const u=r ? [-b/r,a/r,0] : [1,0,0];
  const v=[b*u[2]-c*u[1],c*u[0]-a*u[2],a*u[1]-b*u[0]];
  const dir=t=>u.map((p,i)=>p*cos(t)+v[i]*sin(t));
  const dirs=Array.from({length:n},(_,i)=>dir(tau*i/n));
  let last,prev;
  for(const band of bands) {
    const [h,radius,color,lit]=band;
    const row=dirs.map(([dx,dy,dz])=>point(x+a*h+dx*radius,y+b*h+dy*radius,z+c*h+dz*radius));
    if(last) {
      const dh=h-prev[0],dr=prev[1]-radius,len=hypot(dh,dr);
      for(let i=0;i<n;i++) {
        const j=(i+1)%n;
        const nx=(dirs[i][0]+dirs[j][0])*.5, ny=(dirs[i][1]+dirs[j][1])*.5, nz=(dirs[i][2]+dirs[j][2])*.5;
        quad(last[i],last[j],row[j],row[i],color,(dh*nx+dr*a)/len,(dh*ny+dr*b)/len,(dh*nz+dr*c)/len,lit);
      }
    }
    last=row;prev=band;
  }
}

function piston(t,p,q,r,caseColor=gun) {
  const diff=q.map((x,i)=>x-p[i]),len=hypot(...diff);
  spindle(t,p,diff.map(x=>x/len),[[0,r],[len*.12,r,steel],[len*.15,r*.87,black],
    [len*.52,r*.87,caseColor],[len*.56,r,rim],[len*.62,r,iron],[len*.64,r*.63,black],
    [len*.94,r*.63,rim],[len,r*.94,steel]],8);
}

function bearing(t,x,y,z,s,r) {
  spindle(t,[x,y,z],[s,0,0],[[0,r],[.21,r,iron],[.32,.9*r,steel],
    [.33,.74*r,gun],[.36,.62*r,black],[.42,.46*r,yellow],[.44,.33*r,rust],[.45,0,gun]]);
}

function lens(t,x,y,z,r,outer) {
  spindle(t,[x,y,z],[0,0,1],[[0,r],[.13,r*.96,iron],[.19,r*.90,outer],
    [.22,r*.78,steel],[.23,r*.72,black],[.24,r*.64,cyan,true],[.25,r*.44,0x087690],
    [.32,r*.34,0x0d394b],[.37,0,mint,true]],24);
  t.light(x,y,z+.42,cyan,1.6*r);
}

function hose(t,start,mid,end,size,color) {
  let p=start;
  for(let i=1;i<=12;i++){
    const a=i/12,b=1-a;
    const q=p.map((_,k)=>b*b*start[k]+2*a*b*mid[k]+a*a*end[k]);
    t.beam(...p,...q,size,i%5===0 ? steel : color);
    p=q;
  }
}

// Slot vents with a deep shadow on the upper lip.
function vent({box},x,y,z,w,h,n,dir=1) {
  box(x,y,z,w,h,.11,black);
  for(let i=0;i<n;i++) box(x,y+h*((i+.5)/n-.5),z+dir*.09,w*.86,h*.34/n,.14,i ? gun : steel);
}

function legs(t,s,mounts) {
  const {box,beam}=t;
  const x=s*3.05,k=s*2.74,f=s<0?-.85:1.2;
  const bend=1.45+f*.7;
  const shin=joint(t,[k,5.8,bend],[s*.49,2.12,s<0 ? .62 : -.98],.19,.51,-1.29,-s*.13,1.39);
  mounts.shin=[shin,x,4.37,bend];
  // One foot advances, the other braces; both heels contact the floor.
  shell(t,[
    [.24,x,f,4.42,6.94,.65],[.64,x,f,4.42,6.94,.65,black],
    [.75,x,f,4.34,6.83,.6,steel],[1.28,x,f-.24,4.09,6.14,.48,iron],
    [1.97,x,f-.76,3.47,4.36,.55,orange],[2.32,x,f-.93,3.12,3.61,.57,yellow]],gun);
  for(let i=-1;i<=1;i++){
    box(x+1.12*i,.76,f+3.1,1.01,.86,1.04,gun);
    box(x+1.12*i,1.2,f+3.04,.97,.19,1.12,tan);
    box(x+1.12*i,.91,f+3.64,.68,.16,.07,black);
  }
  for(let j=-2;j<=2;j++) box(x+2.17*s,.63,f+1.04*j,.17,.47,.76,gun);
  bearing(t,x+1.5*s,1.94,f-.96,s,.79);
  for(const d of [-1,1]) {
    piston(t,[x+d*1.19,1.95,f-.94],[k+d*1.12,5.88,bend-.63],.29,yellow);
  }
  // Swept greaves and raised knee pads, split at the hinge.
  shell(t,[
    [2.1,x,f-.18,2.19,2.36,.4],[2.65,x,f+.22,2.67,2.25,.53,gun],
    [4.82,k,bend+.21,3.05,2.72,.6,chalk],[5.1,k,bend+.23,2.93,2.58,.54,tan],
    [5.3,k,bend,2.77,2.46,.41,iron]],gun);
  beam(x,2.54,f+1.39,k,4.92,bend+1.59,.33,orange);
  shell(t,[
    [4.96,k,bend,2.55,2.74,.57],[5.54,k,bend+.35,3.14,3.4,.64,orange],
    [6.28,k,bend+.36,2.88,3.28,.63,yellow],[6.87,k,bend,2.35,2.73,.45,tan]],gun);
  box(k,5.87,bend+2.05,1.26,.33,.15,black);
  box(k,5.9,bend+2.14,.77,.11,.045,gold,true);
  bearing(t,k+s*1.49,5.77,bend,s,1.04);
  joint(t,[s*1.88,10.31,-.8],[s*.86,-4.98,-1.19],.15,.52,-1.43);
  for(const d of [-1,1]) piston(t,[k+d*1.01,6.1,bend],[s*1.8+d*.96,10.41,-.91],.31);
  shell(t,[
    [6.39,k,bend-.29,2.12,2.19,.49],[6.98,k,bend-.42,2.5,2.82,.55,iron],
    [8.93,s*2.09,-.25,2.81,2.82,.6,gun],[9.38,s*1.94,-.55,2.71,2.36,.5,steel],
    [10.63,s*1.86,-.7,2.22,2.3,.4,black]],iron);
  for(let i=0;i<3;i++) box(k-s*.23,7.13+i*.44,bend+.96-i*.29,1.5,.21,.3,steel);
  bearing(t,s*3.22,9.92,-.73,s,1.03);
}

function chassis(t,mounts) {
  const {box,beam,lathe,light}=t;
  const pelvis=joint(t,[0,10,0],[0,-5.4,-1.4],.21,.5);
  for(const s of [-1,1]) mounts[s].hip=[pelvis,s*1.74,9.97,-1.3];
  shell(t,[
    [9.52,0,-.48,5.45,3.1,.66],[10.04,0,-.54,6.84,3.97,.74,gun],
    [10.84,0,-.53,6.76,3.89,.68,steel],[11.27,0,-.55,5.52,3.36,.63,iron]],black);
  for(const s of [-1,1]) {
    const x=s*2.64;
    shell(t,[[8.79,x,.86,2.21,1.67,.38],[9.11,x,.85,2.34,1.83,.41,tan],
      [10.84,x*.89,.79,2.52,1.72,.41,chalk],[11.12,x*.87,.67,2.31,1.53,.37,orange]],gun);
    vent(t,x,9.53,1.78,1.17,.57,2);
    piston(t,[s*1.39,10.6,1.01],[s*2.35,14.43,1.1],.41,orange);
    hose(t,[s*2.97,10.67,-.55],[s*4.83,11.04,-2.63],[s*2.27,15.68,-2.54],.28,black);
  }
  lathe(0,-.58,[[10.81,1.68],[11.2,1.81,black],[11.42,1.94,steel],
    [11.72,1.84,iron],[11.83,1.84,yellow],[12.05,1.71,black],[12.22,1.69,steel],
    [12.63,1.82,gun],[12.76,1.82,steel],[13.6,2.13,black]],18);
  joint(t,[0,13,0],[0,-6.42,.22],.22,.55);
  // Tapering ceramic breastplate over a ribbed pressurized core.
  shell(t,[[12.93,0,-.39,4.04,3.43,.81],[13.87,0,-.51,5.03,4.26,.8,gun],
    [14.08,0,-.46,5.21,4.34,.78,steel],[16.26,0,-.48,7.52,5.58,.94,iron],
    [17.77,0,-.38,7.66,5.29,.78,chalk],[18.58,0,-.68,6.92,4.11,.79,tan],
    [18.86,0,-.74,6.26,3.91,.8,gun]],black);
  for(const s of [-1,1]) {
    const x=s*2.52;
    shell(t,[[13.7,x*.8,1.23,1.28,1.45,.29],[14.3,x*.87,1.46,1.81,1.64,.33,tan],
      [16.42,x,1.86,2.39,2.2,.45,chalk],[16.63,x,1.87,2.43,2.15,.45,iron],
      [17.56,x,1.74,2.48,1.91,.45,chalk],[18.15,x*.92,1.11,2.16,1.78,.39,rim]],steel);
    vent(t,x,15.9,2.93,1.34,1.15,4);
    box(x,17.05,2.89,1.68,.54,.17,black);
    box(x,17.1,2.99,1.37,.17,.08,mint,true);
    light(x,17.16,3.09,cyan,.94);
    beam(0,13.22,1.57,s*1.42,14.04,2.01,.28,orange);
    for(let i=0;i<3;i++) {
      const u=s*(1.72+.23*i);
      beam(u,17.7,2.7,u,18.27,1.82,.12,gun);
    }
  }
  shell(t,[[13.57,0,1.62,1.32,1.33,.21],[15.03,0,2.11,2.87,1.57,.4,rust],
    [16.77,0,2.08,3.11,1.52,.4,orange],[17.94,0,1.78,2.64,1.39,.33,yellow]],gun);
  lens(t,0,15.97,2.89,1.21,yellow);
  for(let i=0;i<12;i++) {
    const a=i*PI/6;
    box(1.01*sin(a),15.97+1.01*cos(a),3.13,.115,.115,.09,black);
  }
  // The head sits low between the shoulders. The lower face is set back
  // from the lens hood; the jaw and ear cups have their own moving axes.
  joint(t,[0,19.35,0],[0,-8.97,1.14],.08,.48,.97);
  lathe(0,.18,[[18.61,1.24],[19.26,1.37,steel],[19.54,1.25,black]],18);
  shell(t,[[18.94,0,.82,2.55,2.45,.51],[19.77,0,.75,3.54,3.14,.67,gun],
    [21.47,0,.64,3.78,3.65,.7,black],[21.66,0,.71,4.21,4.14,.78,yellow],
    [22.36,0,.37,3.45,3.78,.77,chalk],[22.7,0,.21,2.42,3.11,.69,tan]],steel);
  vent(t,0,19.57,2.34,1.42,.55,3);
  box(0,20.69,2.37,2.97,1.32,.32,black);
  lens(t,0,20.76,2.54,.92,steel);
  for(const s of [-1,1]) {
    box(s*1.04,20.84,2.56,.46,.16,.1,cyan,true);
    bearing(t,s*1.78,20.68,.21,s,1.07);
    beam(s*1.45,19.54,2.06,s*1.67,20.25,2.35,.37,chalk);
    beam(s*.86,22.44,1.92,s*.86,22.71,-.7,.15,steel);
  }
  beam(1.71,20.83,-.6,2.16,24.32,-1.17,.12,iron);
  beam(1.75,20.84,-.6,1.98,22.83,-.9,.24,steel);
  box(2.16,24.3,-1.17,.24,.37,.24,gold,true);
  light(2.16,24.3,-1.17,orange,.71);
}

// Radiators are cantilevered from two different heights. Looking between
// them from the flank reveals the feed hoses and the opposite shoulder.
function pack(t,mounts) {
  const {box,beam,lathe,light}=t;
  const back=joint(t,[0,16,-3],[0,-6.76,-1.29],.15,.49,-.28);
  mounts.back=[back,0,14.38,-4.6];
  box(0,15.62,-3.01,6.84,5.69,2.4,iron);
  box(0,15.65,-4.94,4.82,4.37,1.52,gun);
  vent(t,0,15.43,-5.73,3.65,3.12,8,-1);
  for(const s of [-1,1]) {
    const h=s<0 ? 21.6 : 15.4;
    const fan=joint(t,[s*4.2,h,-5],[-s*.07,11.42-h,.27],.18,.52,-.09);
    mounts[s].fan=[fan,s*5.32,h,-5.55];
    beam(s*1.9,15.39,-3.41,s*4.17,h,-5.74,.74,steel);
    piston(t,[s*2.46,13.2,-3.03],[s*6.41,h-.57,-6.42],.34,orange);
    hose(t,[s*1.13,16.92,-5.69],[s*2.1,8.35,-6.79],[s*5.99,h,-6.51],.23,orange);
    for(let j=0;j<3;j++) {
      const x=s*(3.275+j*1.75), y=h+j*(s<0 ? .66 : -.78);
      box(x,y,-5.925,1.75,.65,3.45,gun);
      box(x,y+.32,-5.94,1.58,.16,3.26,steel);
      box(x,y+.51,-5.92,1.29,.24,3.44,j===0?orange:iron);
      box(x,y-.14,-7.63,1.25,.19,.04,cyan,true);
      beam(x,y-.32,-4.51,x,h-1.55,-4.51,.36,iron);
    }
    box(s*4.92,h-1.55,-4.57,5.14,.47,.61,rust);
    // Paired vertical pressure bottles and asymmetrical exhaust stacks.
    joint(t,[s*2.85,17,-3.04],[0,-8.55,-1.89],.16,.48,-.33);
    const x=s*2.85, y=s<0 ? 20.62:22.73;
    lathe(x,-3.04,[[12.94,.61],[13.46,.99,steel],[15.94,.99,orange],
      [16.31,1.08,black],[18.23,1.08,steel],[18.44,1.09,iron],[19,.89,yellow],
      [y-.72,.83,gun],[y-.44,.86,steel],[y-.15,.86,iron],[y,.79,orange],[y,.57,steel],[y-.24,.56,black],[y-.24,0,black]],14);
    light(x,y+.05,-3.04,gold,.6);
  }
}

function arms(t,s,mounts) {
  const {box,beam,light}=t;
  const x=5.49*s, y=s<0 ? 18.09 : 17.35;
  const elbow=5.98*s, z=s<0 ? .4 : -1.43;
  const shoulder=joint(t,[x,y,0],[-s*.22,12.57-y,-.5],.21,.56,.09,-s*.06);
  mounts.pauldron=[shoulder,x,y-1,-.28];
  mounts.hood=[shoulder,s*3.76,y,-.63];
  // Shoulder armor and hinged rear heat shields. Each side has a
  // different pitch and a clear view under the plate from the side.
  box(x,y-.49,-.11,4.32,1.31,3.93,gun);
  box(s*5.525,y-.76,-3.13,4.25,.43,2.14,iron);
  for(let i=0;i<4;i++) box(s*5.46,y-.47,-2.42-i*.46,3.93,.22,.31,i===3 ? orange : steel);
  shell(t,[[y-1.21,x,-.09,3.99,3.85,.56],[y-.44,x,-.02,4.32,4.55,.62,orange],
    [y+.46,x,-.19,4.32,4.92,.81,yellow],[y+1.45,x-s*.37,-.41,3.33,4.11,.68,chalk],
    [y+1.61,x-s*.43,-.39,3.11,3.95,.61,tan]],gun);
  for(let i=0;i<3;i++) beam(x+.64*(i-1)-s*.19,y-.39,2.26,x+.64*(i-1)+s*.22,y+.45,2.3,.31,iron);
  box(x-s*.33,y+1.64,-.6,2.51,.12,2.23,black);
  for(let i=-2;i<=2;i++) box(x-s*.33,y+1.72,-.6+i*.38,2.11,.18,.16,steel);
  for(const d of [-1,1]) {
    piston(t,[x+d*.77,y-.88,0],[elbow+d*.86,12.97,z],.34,steel);
    hose(t,[x+s*1.48,y-.82,-1.46],[elbow+1.39*s,14.42,z-2.58+d*.63],[elbow+s*1.21,12.37,z-.16],.24,d<0?orange:black);
  }
  shell(t,[[12.4,elbow,z,2.27,1.96,.52],[13.67,elbow,z,2.24,2.39,.44,gun],
    [y-1.26,x,0,2.76,2.83,.54,iron]],steel);
  bearing(t,elbow+s*1.16,12.67,z,s,1.21);
  const forearm=joint(t,[elbow,12.67,z],[-s*.39,-5.64,s<0 ? -1.36 : -2.14],.11,.54,s<0 ? .86 : -.35);
  mounts.tool=[forearm,elbow,s<0 ? 12.65 : 8.78,s<0 ? 3.74 : 2.6];
  if(s<0) {
    // Forward arm and open two-jaw lifting claw.
    box(-5.95,12.85,3.22,3.4,1.92,3.61,iron);
    for(const d of [-1,1]) piston(t,[-5.91+.99*d,13.47,.94],[-5.91+.99*d,14.42,5.23],.31,yellow);
    shell(t,[[11.59,-5.87,3.69,2.5,3.61,.51],[12.13,-5.91,3.68,3.47,4.72,.48,gun],
      [13.68,-5.91,3.47,3.47,4.48,.5,chalk],[14.18,-5.91,3.65,2.95,3.98,.55,tan]],orange);
    box(-5.95,13.8,6.29,3.4,1.27,2.72,gun);
    vent(t,-5.96,13.71,7.59,1.88,.83,3);
    for(const d of [-1,1]) {
      const u=-5.91+d*.96;
      const hinge=-5.91+d*1.37;
      beam(u,14,6.12,hinge,15.88,6.63,.58,orange);
      beam(hinge,15.88,6.63,u,17.23,6.97,.48,yellow);
      beam(u,17.23,6.97,u-.46*d,17.61,7.01,.36,steel);
      spindle(t,[hinge,15.88,6.69],[0,0,1],[[0,.39],[.22,.39,gun],[.26,.29,steel],[.29,0,black]],10);
      spindle(t,[u,14.32,7.01],[0,0,1],[[0,.56],[.29,.56,steel],[.33,.43,black],[.37,0,orange]],10);
    }
    box(-5.91,14.26,7.65,1.14,.14,.045,mint,true);
    light(-5.91,14.26,7.68,cyan,.91);
  } else {
    // Opposite arm carries a heavy circular socket at knee height.
    shell(t,[[7.88,5.89,2.07,2.91,2.56,.58],[8.67,5.89,1.69,3.08,3.26,.53,orange],
      [10.74,6.04,.39,3.21,3.72,.62,chalk],[11.12,6.04,.22,3.21,3.71,.61,steel],
      [11.42,6.04,0,3.19,3.62,.57,orange],[12.65,6.03,-.92,2.73,2.58,.44,gun]],iron);
    piston(t,[7.34,12.42,-1.43],[7.21,8.1,2.69],.28,yellow);
    box(5.95,7.89,2.32,3.4,1.21,3.17,iron);
    box(5.95,7.32,4.52,3.4,1.32,3.48,orange);
    // The fork under the socket protects it when the wrist is parked.
    box(5.95,5.66,6.41,3.4,.32,2.48,gun);
    for(const side of [-1,1]) {
      const u=5.95+side*1.53;
      box(u,6.11,5.97,.33,1.34,.53,orange);
      box(u,5.89,6.96,.33,.36,1.38,yellow);
    }
    spindle(t,[5.94,7.24,3.89],[0,0,1],[[0,1.54],[1.18,1.69,gun],[1.44,1.69,yellow],
      [1.65,1.69,iron],[2.42,1.46,steel],[2.57,1.46,black],[2.78,1.32,rim],
      [2.89,.97,gun],[2.89,.86,cyan,true],[3,.7,black],[3.57,.68,steel],[3.65,0,iron]],16);
    for(let j=0;j<10;j++) {
      const a=tau*j/10;
      box(5.94+1.08*cos(a),7.24+1.08*sin(a),6.85,.22,.22,.21,iron);
    }
    light(5.94,7.24,7.23,cyan,1.28);
  }
}

// Fixed guide tracks in the pit, outside the moving assembly.
function tracks({box,beam,light}) {
  for(const s of [-1,1]) {
    box(s*2.59,-.09,3.74,3.36,.66,4.02,gun);
    box(s*3.03,-.09,-1.08,4.34,.66,5.66,gun);
    box(s*3.11,-.1,1.77,3.46,.68,1.25,gun);
    box(s*3.06,-.34,5.75,2.42,.52,3.8,iron);
    box(s*1.43,-.98,6.66,.86,.37,1.98,steel);
    box(s*1.67,1.05,-6.61,1.48,2.33,2.08,gun);
    for(let i=0;i<4;i++) box(s*1.65,.18+i*.48,-7.53,1.29,.16,.23,steel);
    for(let i=0;i<5;i++) {
      box(s*3.04,-.012,5.92+i*.39,2.19,.13,.15,steel);
      box(s*3.01,.253,4.22+i*.29,2.99,.04,.12,iron);
    }
    beam(s*1.02,.04,2.9,s*1.02,.04,5.68,.08,yellow);
    light(s*3.02,.08,7.23,gold,.74);
  }
  box(0,-.13,-6.61,1.93,.43,2.08,iron);
  box(0,-.64,4.18,2,.53,4.19,iron);
  box(0,-1.21,6.91,2.04,.37,1.48,gun);
  for(let i=0;i<9;i++) box(0,-.34,2.56+i*.43,1.32,.11,.15,steel);
}

// The sleeve follows a socket on the limb, the rod follows its shield.
// Scale only the cylinder's length, keeping the bearings round.
function linkage(t,base,tip) {
  const at=(m,[i,x,y,z],axis)=>{
    i+=axis;
    return m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12];
  };
  t.part((_,m,i)=>{
    const x=at(m,base,0),y=at(m,base,1),z=at(m,base,2);
    const a=at(m,tip,0)-x,b=at(m,tip,1)-y,c=at(m,tip,2)-z;
    const d=hypot(a,b,c)||1, r=hypot(a,b)||1;
    m[i]=-b/r;      m[i+1]=a/r;      m[i+2]=0;
    m[i+4]=a;       m[i+5]=b;        m[i+6]=c;
    m[i+8]=a*c/r/d; m[i+9]=b*c/r/d; m[i+10]=-r/d;
    m[i+12]=x;      m[i+13]=y;       m[i+14]=z;   m[i+15]=1;
  });
  spindle(t,[0,0,0],[0,1,0],[[0,.42],[.38,.42,gun],[.42,.44,yellow],[.48,.44,iron],
    [.49,.28,steel],[.84,.28,rim],[.87,.37,black],[1,.37,orange]],8);
}

// The scanner is the outer skin of the machine. Mill the eleven shells
// in their locked position, then hinge them back to their service pose.
// Each module is assigned once and stays with the same moving part.
function shields(t,mounts) {
  const roof=15.45;
  function shield(left,back,nx,nz,home,rx,rz,start,end,reach,finish,mount) {
    const x=(left+(nx-1)*.5)*.3,z=(back+(nz-1)*.5)*.3;
    const [u,v,w]=home;
    const plate=t.part((p,m,i)=>{
      const travel=ease(p,start,end);
      const rotate=ease(p,start+.04,end-.035);
      const lock=ease(p,end-.14,end+.03);
      const arch=sin(PI*travel);
      const lift=ease(p,start,end-.17);
      const X=u+(x-u)*travel+arch*reach[0];
      const Y=v+(roof+reach[1]-v)*lift-reach[1]*lock;
      const Z=w+(z-w)*travel+arch*reach[2];
      hinge(m,i,x,roof,z,X,Y,Z,rx*(1-rotate),rz*(1-rotate));
    });
    const a=.3*nx,b=.3*nz;
    t.box(x,roof-.62,z,a-.55,.69,b-.5,iron);
    t.box(x,roof-.37,z,a-.23,.21,b-.23,finish);
    t.box(x,roof-.16,z,a-.06,.31,b-.06,gun);
    for(const d of [-1,1]) {
      t.box(x+d*(a*.5-.19),roof-.53,z,.28,.21,b*.64,steel);
      t.box(x,roof-.17,z+d*(b*.5-.031),a*.45,.088,.033,cyan,true);
      for(let j=-1;j<=1;j++) t.box(x+d*.22*a,roof-.96,z+j*.44,a*.37,.18,.18,steel);
    }
    for(let i=0;i<nx;i++) for(let j=0;j<nz;j++) {
      const dx=Math.min(i,nx-i-1), dz=Math.min(j,nz-j-1);
      const edge=Math.min(dx,dz);
      const paint=!edge ? iron : dx===1&&dz===1 ? rim :
        edge===1 ? steel : dz===2 ? finish : dx===2 ? gun :
        dz===3 || dz===4 ? ((i+j)%5<2 ? black : finish) :
        dx===3 ? iron : j%3===0 ? gun : black;
      t.enamel(left+i,back+j,roof,paint);
    }
    linkage(t,mount,[plate,x,roof-.79,z]);
  }
  // A rear hatch, two radiator fans, two pauldrons and their shutters,
  // two tool guards, and the two lower-leg guards. The last left latch
  // stays high until the right half is seated.
  shield(-8,-25,17,17,[0,15.43,-6.49],-PI/2,0,.11,.65,[0,2.1,-2],yellow,mounts.back);
  for(const s of [-1,1]) {
    const col=s<0 ? -25 : 9, mid=s<0 ? -8 : 0, width=s<0 ? 8 : 9;
    const offset=s<0 ? .025 : 0;
    shield(col,-25,17,17,[s*5.32,s<0 ? 23.45 : 16.22,-5.55],-.13,s<0 ? -.38 : -.42,
      .14,.69+offset,[s*1.7,2.97,-.8],orange,mounts[s].fan);
    shield(col,-8,17,17,[s*8.19,s<0 ? 16.74 : 16.08,-.36],0,-s*1.47,
      .21,.74+offset,[s*1.54,2.32,0],yellow,mounts[s].pauldron);
    shield(mid,-8,width,17,[s*5.15,s<0 ? 20.49 : 19.75,-.55],-.08,-s*.21,
      .15,.56+offset,[0,1.25,-.6],chalk,mounts[s].hood);
    shield(col,9,17,17,[s*8.23,s<0 ? 12.38 : 8.92,s<0 ? 3.89 : 3.13],.03,-s*1.53,
      .23,.79+offset,[s*1.39,2.35,1.98],orange,mounts[s].tool);
    shield(mid,9,width,17,[s*4.57,3.49,s<0 ? .24 : 1.85],-.26,-s*1.59,
      .29,.87+offset,[s*.53,1.83,4.75],yellow,mounts[s].shin);
  }
}

export function buildMecha(tools) {
  const mounts={[-1]:{},1:{}};
  pack(tools,mounts);
  chassis(tools,mounts);
  for(const sign of [-1,1]) {
    legs(tools,sign,mounts[sign]);
    arms(tools,sign,mounts[sign]);
    // A fixed cradle takes the weight as soon as the heels leave the rails.
    linkage(tools,[0,sign*2.43,.03,-4.3],mounts[sign].hip);
  }
  shields(tools,mounts);
}

// Split pit with two hydraulic lifts, not part of the invitation.
export function mechaBay(t) {
  const {box,beam,lathe,light}=t;
  tracks(t);
  lathe(0,0,[[-3.61,15.5],[-3.03,15.94,iron],[-2.86,15.94,steel],
    [-2.71,15.94,black],[-2.7,14.4,gun],[-2.66,14.27,orange],
    [-2.65,10.8,iron],[-2.59,10.8,steel],[-2.54,0,black]],64);
  for(let i=0;i<56;i++){
    const a=tau*i/56,x=sin(a),z=cos(a);
    beam(14.64*x,-2.64,14.64*z,15.68*x,-2.64,15.68*z,.22,i%4 ? iron : yellow);
    if(i%7===0) light(15.51*x,-2.53,15.51*z,gold,1.01);
  }
  for(const s of [-1,1]){
    box(s*3.03,-1.43,.3,4.25,1.89,12.35,black);
    for(let i=-1;i<=1;i++) box(s*3.03,-1.47,i*3.94,4.47,1.53,3.71,iron);
    for(const d of [-1,1]) {
      const u=s*3.03+d*1.98;
      beam(u,-1.44,-5.83,u,-1.44,7.27,.19,orange);
      beam(u,-1.11,-5.83,u,-1.11,7.27,.11,gun);
    }
    // A slim spot-welding column at the matching sweep of the sparks.
    const x=13.45*s,z=2.4*s;
    box(x,-2.11,z,3.32,.86,4.06,gun);
    box(x,-1.58,z,3.17,.25,3.77,yellow);
    lathe(x,z,[[-1.5,1.09],[1.12,1.09,iron],[1.4,.82,steel],[1.91,.82,orange],
      [2.3,.67,gun],[15.36,.47,iron],[15.74,.66,yellow],[16.02,.65,steel],[16.21,0,black]],12);
    for(const k of [-1,1]){
      beam(x+.54*k,2.15,z,x+.48*k,15.44,z,.14,steel);
      beam(x,1.88,z+1.43*k,x,13.58,z+.39*k,.19,gun);
      for(let j=0;j<6;j++) box(x,2.62+j*2.18,z+.51*k,1.32,.23,.35,j===4 ? yellow : gun);
    }
    hose(t,[x-1.43*s,-1.52,z],[x-3.67*s,3.37,z+1.25],[x-.58*s,12.17,z],.19,orange);
    box(x,16.25,z,1.21,.91,1.54,iron);
    box(x,16.7,z,.93,.16,1.48,gold,true);
    light(x,16.79,z,gold,.85);
    for(let j=0;j<4;j++) {
      const X=s*(9.37+j*.75),Z=-6.19*s;
      box(X,-1.87,Z,.66,1.23,4.07,iron);
      box(X,-1.18,Z,.68,.21,3.81,j%3 ? steel : yellow);
    }
  }
}

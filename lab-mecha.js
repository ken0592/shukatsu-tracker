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


// Build the machine in its packed pose. The coded surfaces are the actual
// castings, lenses, cylinders and tools. No detachable covers move over it.
// Three columns are 4.2 + 6.9 + 4.2 wide, on a 15.3-unit square footprint.
const flank=5.55, shoulder=11.72, elbow=8.08;
const quarter=PI/2;
const mix=(a,b,f)=>a+(b-a)*f;

// Each airframe has its own release, jet burns and approach, in world
// units [progress, x, height, z]. The last leg lines up with its NEW bay.
// The two boots rise to the roof, the intakes drop to the base, and every
// paired assembly crosses the centre line at a different height or depth.
const routes={
  spine: [0.079,[0.17,-4.2,34.1,-14.3],[0.265,-20.6,22.5,-15],[0.36,-23.7,19.5,-0.6],[0.46,-5.9,14.6,4.3],0.526],
  keel: [0.085,[0.176,-1.4,17.7,-12],[0.257,-21,16.8,-6],[0.348,6.5,5.9,-12],[0.43,0.8,16.4,-3.4],0.497],
  portBank: [0.041,[0.157,-8.8,24.5,-21.5],[0.235,-21.1,28.9,-6.9],[0.322,2.1,43,-19.3],[0.405,13.9,28.8,-6.6],0.48],
  starboardBank: [0.057,[0.165,12.8,26,-14.5],[0.243,18.5,29.9,-12.5],[0.335,-2.3,44,15.7],[0.407,-3.3,20,8.5],0.47],
  waist: [0.093,[0.195,-12.2,7.2,14.7],[0.29,-11,22.5,19.5],[0.39,9,32.2,11.2],[0.495,5.3,20.4,-9.7],0.57],
  chest: [0.077,[0.171,10.1,27,7.9],[0.278,25.5,15.7,3.7],[0.383,-0.3,9.9,22.5],[0.482,5.6,9.5,11.8],0.554],
  reactor: [0.026,[0.15,-10.5,33.7,15.6],[0.24,3,41.5,21.8],[0.354,26,32.6,-3.3],[0.504,7.3,32.2,-5.5],0.64],
  helmet: [0.036,[0.155,12.6,42.8,-5],[0.265,-4.6,49.4,2.3],[0.375,-7.6,19.1,15.3],[0.51,-8.8,18.7,19.4],0.598],
  portBoot: [0.06,[0.167,-20.4,9.2,3.9],[0.276,-24.1,32.8,2.1],[0.385,-3.2,47.4,8.8],[0.515,2.7,17.6,17.1],0.627],
  portHip: [0.102,[0.183,0.9,5.3,6.3],[0.287,-23.6,14.9,7.4],[0.39,1.9,44.5,-14.1],[0.505,12.8,21,-9.6],0.605],
  portDrive: [0.098,[0.216,-19.3,11,-8.8],[0.283,8.7,4.7,-6.6],[0.368,18.7,6,1.8],[0.443,22.4,7.3,-4.3],0.511],
  portShell: [0.073,[0.185,-20.4,31.3,-4.4],[0.286,7.5,49.1,-8.4],[0.4,23.5,29.1,-13.7],[0.481,10.8,18,-0.7],0.563],
  claw: [0.047,[0.159,-23.4,24.8,6.5],[0.238,-19.6,7,17.1],[0.34,1.3,5.2,14.5],[0.451,11.4,8.5,-7.7],0.547],
  portPod: [0.029,[0.147,-21.5,33.6,2.1],[0.245,-6.7,48.1,11.5],[0.353,2.3,21.4,26.2],[0.442,14.6,10.7,9.3],0.538],
  starboardBoot: [0.087,[0.195,11.8,8,17.4],[0.266,-7.3,11,23.9],[0.38,-23.2,24.7,10.6],[0.51,-15.2,30.3,10.3],0.636],
  starboardHip: [0.115,[0.223,24.7,6.7,-5.5],[0.305,17.8,25.6,-7.5],[0.43,-11.7,25.2,-18.4],[0.52,-13.4,21.9,-6.1],0.617],
  starboardDrive: [0.109,[0.198,3.2,38.7,-15.2],[0.308,17.8,44.7,3.5],[0.409,-18.9,26.8,0.5],[0.456,-16.8,11.4,3.6],0.516],
  starboardShell: [0.039,[0.157,8.7,34.2,-9.9],[0.298,14.8,36.3,-22.5],[0.372,-11.3,23.7,-18.2],[0.482,-22,16.8,2.9],0.571],
  drill: [0.065,[0.169,15.2,17.3,18.3],[0.265,3.1,45.8,2.4],[0.385,-3.3,49.5,-1.2],[0.479,-22.7,20.4,-8.9],0.552],
  starboardPod: [0.052,[0.181,26.4,23.8,-2.1],[0.26,14.3,5,15.7],[0.361,-11.7,18.5,21.6],[0.451,-15,7.7,18.1],0.522]
};

// Non-uniform cubic Hermite, at rest at either end. The velocity at a
// waypoint is shared by both segments, even for a reversal via the slider.
function trajectory(nodes,p,out) {
  let k=0;
  while(k<nodes.length-2 && p>nodes[k+1][0]) k++;
  const a=nodes[k],b=nodes[k+1],prev=nodes[k-1],next=nodes[k+2];
  const dt=b[0]-a[0], f=Math.max(0,Math.min(1,(p-a[0])/dt));
  const s=f*f*(3-2*f), v=dt*f*(1-f);
  for(let j=1;j<=3;j++) {
    const enter=prev ? (b[j]-prev[j])/(b[0]-prev[0]) : 0;
    const exit=next ? (next[j]-a[j])/(next[0]-a[0]) : 0;
    out[j-1]=mix(a[j],b[j],s)+v*((1-f)*enter-f*exit);
  }
  return out;
}

// Rotate the assembly about its own long axis before the hinge rotation.
function yawLocal(m,i,angle) {
  const a=cos(angle), b=sin(angle);
  for(let j=i;j<i+3;j++) {
    const x=m[j],z=m[j+8];
    m[j]=a*x-b*z; m[j+8]=b*x+a*z;
  }
}

function flight(name,home,center,rx,rz=0,ry=0) {
  const route=routes[name], start=route[0], dock=route[route.length-1];
  const nodes=[[start,...home],...route.slice(1,-1),[dock,...center]];
  const pos=new Float64Array(3);
  const [x,y,z]=center;
  function pose(p,m,i) {
    const [X,Y,Z]=trajectory(nodes,p,pos);
    const f=ease(p,start+.041,dock-.069);
    const lean=sin(PI*f), direction=home[0]>0 ? 1 : -1;
    const bank=lean*(.53*sin(2*PI*f+start*29)-.48*direction);
    hinge(m,i,0,0,0,X,Y,Z,rx*(1-f)+.56*lean*sin(2*PI*f),rz*(1-f)+bank);
    yawLocal(m,i,ry*(1-f)+lean*direction*1.75);
    m[i+12]-=m[i]*x+m[i+4]*y+m[i+8]*z;
    m[i+13]-=m[i+1]*x+m[i+5]*y+m[i+9]*z;
    m[i+14]-=m[i+2]*x+m[i+6]*y+m[i+10]*z;
  }
  pose.flight={name,center,nodes,start,dock};
  return pose;
}

// Build the actual castings at their new addresses. These half-turns
// also move the rivets, light sources and normals. Both renderers can
// keep their original bind-space QR sampling, including the last pixel.
function mount(t,dx,dy,dz,sx=1,sy=1,sz=1) {
  const at=(x,y,z)=>[sx*x+dx,sy*y+dy,sz*z+dz];
  return {
    part:t.part,
    point:(x,y,z)=>t.point(...at(x,y,z)),
    quad:(a,b,c,d,color,x,y,z,...args)=>t.quad(a,b,c,d,color,sx*x,sy*y,sz*z,...args),
    box:(x,y,z,...args)=>t.box(...at(x,y,z),...args),
    beam:(x,y,z,X,Y,Z,...args)=>t.beam(...at(x,y,z),...at(X,Y,Z),...args),
    light:(x,y,z,...args)=>t.light(...at(x,y,z),...args),
    lathe:(x,z,rings,n)=>t.lathe(x+dx,z+dz,rings.map(([y,...rest])=>[y+dy,...rest]),n)
  };
}

// Flip the legs over as they cross to the far side. Two QR finders
// sit behind the thighs and the third is recessed into a sole.
function legs(world,s) {
  const x=s*flank, t=mount(world,0,15.7,0,-1,-1,1);
  const {box,beam}=t;
  const advance=s<0 ? -3.21 : -1.65;
  t.part(flight(s<0?"portBoot":"starboardBoot",[3.19*s,4,3.94+advance],[-x,11.7,3.94],0,s*PI));
  // Foot, segmented sole and three independent shock pads.
  box(x,.91,3.825,4.2,.88,7.65,black);
  box(x,1.24,3.94,4.18,.17,7.37,steel);
  for(let k=-3;k<=3;k++)
    box(x,.44,3.94+k*1.03,3.94,.14,.91,k===-2 ? orange : gun);
  if(s>0) socket(world,-5.1,15.46,5.1);
  else {
    world.box(4.2,15.34,4.2,1.78,.37,1.78,orange);
    world.box(4.2,15.56,4.2,1.5,.14,1.5,steel,false,true);
  }
  shell(t,[[1.31,x,3.94,4.12,7.4,.33],[1.84,x,3.76,4.08,7.02,.42,gun],
    [2.34,x,3.11,3.76,5.63,.56,orange],[2.61,x,2.8,3.4,5.1,.5,yellow]],iron);
  for(const j of [-1,0,1]) {
    box(x+1.21*j,1.24,7.03,1.12,1.18,1.18,gun);
    box(x+1.21*j,1.85,6.86,1.02,.16,1.36,tan);
    box(x+1.21*j,1.29,7.63,.68,.18,.035,black);
  }
  for(let j=-2;j<=2;j++) box(x+2.01*s,.69,3.94+1.27*j,.16,.66,.94,gun);
  // Shin housing and recessed ankle rods.
  box(x,4.5,2.39,3.81,5.95,4.3,iron);
  shell(t,[[2.32,x,3.32,3.2,4.38,.62],[2.76,x,3.61,3.3,4.94,.62,gun],
    [5.3,x,4.18,3.88,5.85,.69,chalk],[5.66,x,4.29,3.84,5.84,.56,tan],
    [6.02,x,4.32,3.4,5.96,.56,iron]],steel);
  for(const d of [-1,1]) {
    piston(t,[x+d*1.74,1.71,2.5],[x+d*1.74,5.94,4.65],.26,yellow);
    beam(x+.92*d,2.72,6.1,x+.71*d,5.37,7.14,.17,gun);
  }
  beam(x,2.66,6.06,x,5.39,7.15,.47,orange);
  shell(t,[[5.47,x,4.39,3.49,5.52,.44],[6.01,x,4.58,4.08,6.11,.42,orange],
    [7.16,x,4.47,4.08,6.14,.42,yellow],[7.71,x,4.09,3.76,5.36,.47,tan]],gun);
  box(x,6.49,7.56,2.31,.62,.16,iron);
  box(x,6.55,7.62,1.47,.16,.04,gold,true);
  for(const z of [1.62,5.49]) {
    const X=x+s*2.02;
    box(X,3.07,z,.15,1.84,.37,gun);
    box(X,3.55,z,.16,.74,.16,gold);
  }
  const knee=4.48;
  bearing(t,x+s*1.64,5.06,1.68,s,1.43);
  t.part(flight(s<0?"portHip":"starboardHip",[3.19*s,8.34,advance-.27],[-x,11.7,-3.65],-quarter,s*PI));
  box(x,1.12,-3.825,4.2,.68,7.65,gun);
  socket(world,-s*5.1,15.55,-5.1);
  box(x,4.06,-3.68,3.39,6.37,7.56,iron);
  box(x,4.26,-6.92,3.93,6.59,1.39,gun);
  shell(t,[[.34,x,-3.83,3.85,7.46,.54],[.87,x,-3.83,4.06,7.58,.52,steel],
    [1.19,x,-3.83,4.06,7.58,.52,orange],[1.36,x,-3.83,3.92,7.12,.55,gun]],iron);
  shell(t,[[6.93,x,-3.68,3.81,6.82,.48],[7.29,x,-3.69,3.83,6.89,.52,steel],
    [7.67,x,-3.65,2.88,6.26,.44,chalk]],tan);
  box(x,7.68,-3.6,1.72,.17,4.8,iron);
  box(x,7.79,-3.6,.37,.09,4.18,orange);
  for(const z of [-5.88,-1.29]) box(x,7.77,z,1.51,.14,.28,steel);
  spindle(t,[x-s*1.25,knee,-5.87],[-s,0,0],[[0,1.46],[.62,1.46,steel],
    [.91,1.22,black],[1.26,1.22,gun]],14);
  for(const d of [-1,1]) {
    box(x+s*1.82,4.47,-3.47+d*1.39,.46,5.84,1.32,chalk);
    piston(t,[x+s*1.87,1.42,-3.47+d*.43],[x+s*1.87,7.02,-3.47+d*.43],.21,orange);
  }
  bearing(t,x+s*1.64,knee,-5.87,s,1.44);
  vent(t,x,3.95,-7.49,2.59,3.56,7,-1);
}

// The chest is built in an upright workshop frame. Its forward direction
// becomes world +Y in the cube. The same optic moves from chest to roof.
function torsoTools(t) {
  const at=(x,y,z)=>[x,11.69+z,19-y];
  return {
    point:(x,y,z)=>t.point(...at(x,y,z)),
    quad:(a,b,c,d,color,nx,ny,nz,lit)=>t.quad(a,b,c,d,color,nx,nz,-ny,lit),
    light:(x,y,z,...args)=>t.light(...at(x,y,z),...args),
    box:(x,y,z,w,h,d,...args)=>t.box(...at(x,y,z),w,d,h,...args),
    beam:(x,y,z,X,Y,Z,...args)=>t.beam(...at(x,y,z),...at(X,Y,Z),...args)
  };
}

function torso(world) {
  const t=mount(world,0,0,0,-1,1,-1);
  const local=torsoTools(t), {box,beam,light}=local;
  // All seven castings leave the centre. Their pivots use workshop
  // coordinates here, including the dropped battery harness at the back.
  function launch(name,x,y,z,drop=0) {
    t.part(flight(name,[x,y-drop,z],[-x,11.69+z,y-19],quarter,0,PI));
  }
  // The two halves of the backbone expose their couplings during flight.
  for(const s of [1,-1]) {
    const y=17.77+s*3.125;
    launch(s>0?"spine":"keel",0,y,-2.96);
    box(0,y,-2.96,6.36,6.25,2.69,iron);
    if(s<0) {
      box(0,11.64,-3.22,6.90,.58,2.31,iron);
      for(const d of [-1,1]) {
        box(1.72*d,11.51,-3.25,3.18,.23,1.12,gun);
        box(1.72*d,11.38,-3.24,2.41,.04,.19,steel);
      }
    }
    box(0,y,-4.30,4.32,5.39,.19,gun);
    vent(local,0,y,-4.43,3.31,3.98,8,-1);
    for(const d of [-1,1]) {
      piston(local,[d*2.55,y-2.72,-4.21],[d*2.55,y+2.72,-4.21],.36,yellow);
      box(d*2.76,y,-1.6,.54,5.82,.22,steel);
      box(d*2.75,y+.96*s,-1.47,.37,1.98,.1,orange);
      box(d*1.32,y+2.49*s,-4.43,1.78,.23,.08,cyan,true);
    }
    spindle(local,[0,y,-1.66],[0,0,1],[[0,1.87],[.21,1.87,gun],
      [.31,1.66,steel],[.33,1.14,black],[.35,.94,s>0 ? yellow : orange],[.36,0,iron]]);
  }
  for(const s of [-1,1]){
    const x=1.68*s;
    launch(s<0?"portBank":"starboardBank",x,18.98,-7.8,3.84);
    box(1.53*s,18.98,-7.36,2.8,15.2,6.38,black);
    shell(local,[[11.37,x,-7.86,3.18,6.67,.35],[11.94,x,-7.8,3.37,7.21,.33,steel],
      [12.48,x,-7.8,3.37,7.19,.33,orange],[12.71,x,-7.8,3.37,7.19,.33,black],
      [24.91,x,-7.8,3.31,7.03,.33,gun],[25.49,x,-7.8,3.37,7.23,.34,yellow],
      [26.6,x,-7.8,3.16,6.97,.4,iron]],gun);
    vent(local,x,18.84,-11.34,2.36,9.71,13,-1);
    // Inward-facing bus bars and three cell covers become visible
    // when the batteries peel away from one another.
    for(const z of [-5.01,-10.15])
      box(.055*s,18.98,z,.1,13.43,.25,steel);
    for(let k=-1;k<=1;k++) {
      const row=18.98+4.42*k;
      box(.065*s,row,-7.58,.12,3.99,4.48,gun);
      box(.035*s,row,-7.58,.06,3.51,4.01,iron);
      for(let i=-1;i<=1;i++) box(.015*s,row+i*.7,-7.72,.03,.32,3.01,steel);
      box(.015*s,row-1.46,-7.35,.03,.25,3.39,k ? orange : cyan,!k);
      vent(local,x,row,-4.12,2.39,3.25,5);
      box(x,row+1.9,-4.04,2.84,.23,.17,k ? steel : yellow);
    }
    for(let k=0;k<3;k++) {
      const y=13.36+4.35*k;
      box(x,y,-11.3,2.97,.53,.27,steel);
      box(x,y,-11.43,2.25,.21,.03,k===1 ? cyan : orange,true);
    }
    box(x,11.58,-7.56,2.74,.24,5.2,gun);
    box(x,11.51,-7.56,2.25,.1,3.8,black);
    for(let i=-2;i<=2;i++) box(x,11.43,-7.56+i*.66,1.99,.13,.24,steel);
    // Intake plumbing is on the flanks. The outer packs close over it.
    piston(local,[s*3.1,12.08,-6.23],[s*3.1,25.3,-6.23],.29,yellow);
    piston(local,[s*3.1,12.08,-8.02],[s*3.1,25.3,-8.02],.27);
    for(let j=0;j<3;j++) {
      const y=14.36+4.34*j;
      box(s*3.34,y,-7.6,.17,3.68,5.83,iron);
      box(s*3.44,y,-7.6,.07,3.38,5.18,j===1 ? gun : steel);
      box(s*3.5,y,-7.6,.09,2.98,4.75,gun);
      for(let k=-2;k<=2;k++) box(s*3.56,y+.47*k,-7.74,.11,.25,3.81,k===-2 ? orange : black);
    }
  }
  launch("waist",0,13.6,-.24);
  box(0,13.6,-.68,6.9,3.94,5.44,iron);
  shell(local,[[11.59,0,.04,6.84,6.23,.55],[11.92,0,.12,6.84,6.29,.57,tan],
    [12.3,0,.22,6.84,6.55,.64,chalk],[12.59,0,.19,6.84,6.41,.59,orange],
    [13.01,0,-.02,6.55,5.71,.72,steel],[13.86,0,-.39,5.45,4.65,.7,gun]],iron);
  for(const s of [-1,1]) {
    piston(local,[s*2.22,12.85,1.63],[s*2.69,16.6,1.09],.43,orange);
    box(s*2.47,11.54,.08,1.04,.11,4.64,steel);
    box(s*2.47,11.44,.69,.34,.05,2.9,yellow);
    for(let j=0;j<3;j++) box(s*2.48,11.42,-1.86+j*.41,.73,.09,.18,black);
    box(s*1.16,11.53,-2.17,1.82,.14,.3,gun);
    box(s*1.16,11.44,-2.17,1.24,.09,.11,cyan,true);
  }
  spindle(local,[0,13.42,0],[0,1,0],[[0,1.98],[.36,2.05,black],[.62,2.19,steel],
    [.85,2.18,iron],[1,2.18,yellow],[1.33,2.07,black],[1.58,2.23,steel],[2.4,2.29,gun]],18);
  spindle(local,[0,11.56,.17],[0,-1,0],[[0,1.52],[.08,1.48,steel],[.09,1.19,black],
    [.11,1.07,orange],[.13,.7,gun],[.15,.41,iron],[.17,0,cyan,true]],24);
  // The reactor leaves the intake housing first and locks in last.
  launch("chest",0,18.96,-.03);
  box(0,18.96,-.51,6.90,6.88,5.25,gun);
  shell(local,[[15.54,0,-.48,5.22,4.25,.63],[16.78,0,-.37,6.16,5.98,.71,gun],
    [17.33,0,-.37,6.84,6.19,.72,steel],[19.84,0,-.29,6.84,6.13,.71,iron],
    [21.52,0,-.26,6.84,6.2,.69,chalk],[22.39,0,-.32,6.28,5.39,.68,tan]],steel);
  for(const s of [-1,1]) {
    const x=2.46*s;
    shell(local,[[16.35,x*.85,1.88,1.39,1.27,.24],[17.81,x,2.44,1.89,1.74,.31,tan],
      [20.15,x,2.39,1.92,1.97,.32,chalk],[20.31,x,2.39,1.92,1.94,.32,gun],
      [21.68,x*.96,2.08,1.91,1.98,.33,chalk],[22.18,x*.91,1.72,1.79,1.44,.27,rim]],steel);
    vent(local,x,19.03,3.37,1.25,1.69,5);
    box(x,20.84,3.31,1.59,.59,.26,black);
    box(x,20.88,3.45,1.18,.16,.08,mint,true);
    light(x,20.88,3.52,cyan,1.1);
    beam(0,15.68,2.4,s*1.57,16.8,2.68,.32,orange);
    for(let j=0;j<3;j++) beam(s*(1.83+j*.29),21.46,3.19,s*(1.79+j*.29),22.1,2.52,.14,gun);
  }
  spindle(local,[0,18.93,2.42],[0,0,1],[[0,1.61],[.28,1.54,steel],
    [.4,1.47,black],[.41,1.31,orange],[.38,1.18,gun],[.36,0,black]],20);
  launch("reactor",0,18.93,2.85);
  shell(local,[[16.12,0,1.94,1.49,1.43,.26],[17.72,0,2.44,3.24,1.78,.39,rust],
    [19.81,0,2.41,3.24,1.78,.41,orange],[21.14,0,2.18,2.82,1.43,.38,yellow]],gun);
  lens(local,0,18.93,3.31,1.38,yellow);
  for(let i=0;i<12;i++) {
    const a=i*PI/6;
    box(1.19*sin(a),18.93+1.19*cos(a),3.51,.13,.13,.08,black);
  }
  // Helmet. The side radio boxes occupy the ends of its row.
  t.part(flight("helmet",[0,25.59,.21],[0,11.9,5.5],quarter,0,PI));
  box(0,24.5,-1.26,6.9,4.3,4.38,iron);
  spindle(t,[0,8.53,-5.5],[0,-1,0],[[0,2.08],[.32,1.97,gun],
    [.38,1.8,iron],[.4,1.55,steel],[.43,1.43,black],[.46,0,gun]],16);
  for(let i=-2;i<=2;i++) t.box(0,7.99,-5.5+i*.5,2.52-.3*Math.abs(i),.18,.23,i===0 ? cyan : iron,i===0);
  for(const s of [-1,1]){
    box(s*2.82,24.41,.24,1.15,4.1,2.71,gun);
    vent(local,s*2.86,24.55,1.61,.76,2.42,6);
    box(s*2.83,26.33,-.34,.93,.45,3.85,yellow);
    box(s*2.83,26.57,-.31,.63,.15,2.47,black);
    box(s*3.41,24.54,-.65,.16,3.44,3.1,steel);
    box(s*3.5,24.46,-.65,.08,2.91,2.54,gun);
    bearing(local,s*3.13,24.5,-.59,s,1.16);
    for(const j of [-1,1]) box(s*2.79,24.95+j*.68,1.68,.49,.17,.12,gold,true);
  }
  shell(local,[[22.35,0,.35,3.19,3.94,.63],[23.19,0,.29,4.07,4.69,.71,gun],
    [24.93,0,.37,4.28,4.98,.79,black],[25.18,0,.51,4.68,5.41,.71,yellow],
    [26.13,0,.12,4.14,4.93,.83,chalk],[26.65,0,-.05,3.09,4.35,.74,tan]],steel);
  box(0,24.16,2.74,3.7,1.51,.49,black);
  lens(local,0,24.17,3,1.02,rim);
  for(const s of [-1,1]){
    box(s*1.29,24.23,3.01,.64,.18,.11,cyan,true);
    bearing(local,s*1.98,24.26,.63,s,1.34);
    beam(s*1.22,22.77,2.25,s*1.83,23.54,2.69,.38,chalk);
    beam(s*.92,26.41,2.27,s*.92,26.57,-.75,.16,gun);
  }
  vent(local,0,22.97,2.74,1.47,.67,3);
}

// Reflective metal around the two optical lenses. The flat ceramic
// rings on the legs stay matte even in grazing light.
export function metalFinish(x,y,z,normalY,lit,ceramic) {
  if(ceramic) return 0;
  const optic=hypot(x,z)<1.4 || hypot(x,z-5.17)<1.05;
  return lit || optic ? 7 : y<11 || normalY<.45 ? 6 : normalY<.85 ? 5 : 4;
}

// The sockets fit nine modules: the actual finder and its separator.
// Stepped concentric castings carry the ink all the way to the lens.
function socket({box},x,y,z) {
  box(x,y-.27,z,3.27,.25,3.27,gun);
  box(x,y-.18,z,3.12,.18,3.12,yellow);
  box(x,y-.14,z,2.99,.17,2.99,black);
  for(const [size,rise,edge] of [[2.7,0,steel],[2.1,.065,iron],[1.5,.09,rim],[.9,.18,orange]])
    box(x,y+rise-.064,z,size,.128,size,edge,false,true);
}

// Shoulder, elbow drive and tool break away on three separate paths.
function arm(world,s) {
  const x=s*flank;
  let t=mount(world,0,-7.6,0,-1,1,-1);
  let {box,beam,light}=t;
  const armPose=(name,y)=>{
    const height=y-elbow, a=.26;
    return flight((s<0?"port":"starboard")+name,
      [x+s*1.18,14.73+cos(a)*height+sin(a)*2.55,.19+sin(a)*height-cos(a)*2.55],
      [-x,y-7.6,0],a,0,s*PI);
  };
  t.part(armPose("Drive",11.5));
  // Articulated supports between each roller and its shoulder.
  box(x,13.74,-2.04,2.93,3.55,1.01,iron);
  bearing(t,x+s*1.43,14.13,-1.64,s,1.03);
  // The long inboard bearing plugs into the opposite side of the torso.
  spindle(t,[x-s*1.11,13.37,-.12],[-s,0,0],[[0,1.62],[.94,1.62,iron],
    [1.21,1.43,orange],[1.55,1.39,steel],[2.79,1.23,gun],[3.51,1.03,black]],16);
  box(x,11.13,-.36,3.49,6.32,3.99,iron);
  for(const d of [-1,1]) {
    piston(t,[x+1.39*d,8.52,1.35],[x+1.39*d,13.16,.64],.31,yellow);
    hose(t,[x+s*1.33,8.62,-.49],[x+s*2.21,10.67,d*1.26],[x+s*1.31,13.31,-.73],.24,d<0?orange:black);
  }
  // The top rim of the shoulder is the wall of the intake plenum.
  box(x,11.11,0,4.2,.92,5.1,gun);
  bearing(t,x+s*1.65,13.44,-.19,s,1.6);
  bearing(t,x+s*1.64,9.28,1.13,s,1.15);
  for(const z of [-1.49,-.76,-.03]) box(x+s*1.78,9.48,z,.21,1.94,.28,steel);
  box(x,9.2,1.63,3.52,2.42,1.84,gun);
  vent(t,x,9.39,2.56,2.5,1.16,3);
  for(const d of [-1,1]) {
    box(x+d*1.64,9.33,2.47,.21,2.19,.24,steel);
    box(x+d*1.64,9.76,2.61,.21,.52,.09,orange);
  }
  box(x,10.37,2.57,2.67,.32,.15,black);
  box(x,10.39,2.67,1.26,.12,.07,cyan,true);
  t.part(armPose("Shell",13.5));
  shell(t,[[11.29,x,0,3.88,4.69,.43],[11.64,x,0,4.19,5.08,.44,orange],
    [12.71,x,0,4.19,5.08,.44,yellow],[13.16,x,0,3.97,4.98,.48,iron],
    [14.5,x,0,4.18,5.09,.51,chalk],[15.25,x-s*.24,-.25,3.35,4.13,.47,tan]],steel);
  box(x,12.2,2.54,3.02,1.04,.05,yellow);
  for(let j=-1;j<=1;j++) beam(x+j*.78-s*.24,11.71,2.54,x+j*.78+s*.24,12.68,2.54,.35,iron);
  box(x,15.3,-.12,2.98,.12,3.92,black);
  box(x-s*.22,15.38,-.12,2.84,.12,3.59,orange);
  box(x-s*.42,15.46,-.12,2.55,.13,3.49,iron);
  for(let i=-2;i<=2;i++) box(x-s*.42,15.52,-.12+i*.66,2.38,.1,.56,steel);

  // The gripper and rotary tool lock beneath the opposite thigh.
  const a=s<0 ? 3.01 : 2.62;
  const hand=flight(s<0?"claw":"drill",
    [x+s*1.18,14.73+cos(a)*3.62-sin(a)*2.55,.19+sin(a)*3.62+cos(a)*2.55],
    [-x,4.1,-5.1],a,0,s*PI);
  t.part(hand);
  box(x,8.55,5.1,4.2,.94,5.1,gun);
  spindle(t,[x,8.28,5.1],[0,-1,0],[[0,1.74],[.24,1.67,iron],
    [.29,1.41,steel],[.34,1.24,black],[.35,0,gun]],14);
  for(let i=-2;i<=2;i++) box(x,7.89,5.1+i*.43,2.09-.3*Math.abs(i),.14,.21,i===2 ? orange : iron);
  shell(t,[[8.14,x,5.1,3.57,4.81,.51],[8.93,x,5.1,4.13,5.08,.53,steel],
    [9.35,x,5.1,4.13,5.08,.53,orange],[10.9,x,5.1,4.2,5.09,.51,chalk],
    [11.82,x,5.1,3.89,4.87,.53,tan],[12.58,x,5.1,3.87,4.68,.39,iron]],gun);
  vent(t,x,10.35,7.49,2.47,1.64,5);
  box(x,11.51,7.55,2.21,.26,.13,orange);
  // Wrist access cover and two channels of status lights face the apron.
  vent(t,x,10.31,2.59,2.21,1.72,4,-1);
  for(const d of [-1,1]) {
    box(x+1.27*d,10.28,2.57,.23,1.96,.14,steel);
    box(x+1.27*d,10.8,2.45,.24,.68,.11,yellow);
  }
  box(x,9.03,2.59,2.57,.3,.14,black);
  box(x,9.03,2.48,1.92,.11,.11,cyan,true);
  box(x+s*2.05,10.41,5.08,.09,2.69,2.09,gun);
  for(let i=-2;i<=2;i++) box(x+s*2.04,10.43+i*.43,5.08,.11,.21,1.57,i===2 ? cyan : black,i===2);
  for(const d of [-1,1]) {
    box(x+1.62*d,10.61,7.5,.54,3.74,.28,steel);
    box(x+1.63*d,10.1,7.62,.22,1.83,.05,orange);
    piston(t,[x+s*1.78,8.44,5.1+d*1.41],[x+s*1.78,12.68,5.1+d*1.41],.29,orange);
  }
  spindle(t,[x,12.44,5.1],[0,1,0],[[0,1.94],[.38,1.94,steel],[.57,2.04,black],
    [.71,2.04,orange],[.95,1.95,gun],[1.04,1.95,steel],[1.09,0,iron]],24);
  if(s<0) {
    box(x,13.78,5.09,3.86,.61,4.59,iron);
    box(x,14.47,5.1,3.83,.93,3.75,gun);
    box(x,15.04,5.1,3.2,.29,3.12,steel);
    box(x,13.83,7.39,2.57,.39,.09,orange);
    box(x,13.86,7.48,1.66,.17,.11,mint,true);
    light(x,13.86,7.52,cyan,.91);
    for(const d of [-1,1]) {
      const u=x+d*1.76;
      // Close the claw in its local frame before the forearm turns.
      t.part((p,m,i)=>{
        hand(p,m,i);
        const open=1-ease(p,0,.11);
        const turn=d*open*.61, c=cos(turn), b=sin(turn);
        for(let j=i;j<i+3;j++) {
          const a=m[j],v=m[j+4];
          m[j]=c*a+b*v; m[j+4]=-b*a+c*v;
          m[j+12]-=(a-m[j])*u+(m[j+4]-v)*6.31-v*open*.48;
        }
      });
      box(u,14.4,5.08,.59,1.2,3.98,gun);
      beam(u,14.44,3.5,u,15.04,6.84,.52,orange);
      for(const z of [3.39,6.81]) {
        beam(u,14.91,z,u-d*.72,15.21,z,.46,yellow);
        box(u-d*.86,15.21,z,.44,.45,.46,steel);
      }
      spindle(t,[u,14.57,6.68],[0,0,1],[[0,.34],[.53,.34,gun],[.59,.29,steel],[.63,.21,orange],[.67,0,black]]);
    }
  } else {
    spindle(t,[x,13.32,5.1],[0,1,0],[[0,1.91],[.39,2.04,yellow],[.78,2.04,gun],
      [.91,1.98,steel],[1.22,1.83,iron],[1.45,1.74,rim],[1.52,1.36,gun],
      [1.54,1.23,cyan,true],[1.57,.87,black],[2,.81,steel],[2.1,.67,tan],[2.1,0,iron]],24);
    for(let i=0;i<12;i++) {
      const a=i*PI/6;
      box(x+1.58*cos(a),14.84,5.1+1.58*sin(a),.24,.19,.22,black);
    }
    light(x+.31,15.49,5.1,cyan,1.24);
  }
}

// The two turbine pods become the front corners of the base.
function powerUnit(world,s) {
  const x=s*flank, t=mount(world,-2*x,-7.6,9.86);
  const {box,beam,lathe}=t;
  t.part(flight(s<0?"portPod":"starboardPod",
    [x+s*1.99,shoulder+12.57,-1.28],[-x,shoulder-7.6,4.76],0,s*quarter));
  // The axle and the rear of the intake stay solid when viewed from behind.
  box(x,11.91,-3.18,2.73,2.37,1.12,gun);
  bearing(t,x+s*1.4,11.83,-3.72,s,.89);
  spindle(t,[x,8.19,-5.1],[0,-1,0],[[0,1.98],[.23,1.87,iron],
    [.26,1.51,steel],[.29,1.35,rust],[.33,1.18,black],[.34,0,gun]],18);
  for(let k=-2;k<=2;k++) box(x,7.83,-5.1+k*.41,2.05-.26*Math.abs(k),.1,.21,iron);
  box(x,11.4,-5.1,3.08,6.87,4.72,iron);
  box(x,11.68,-5.1,4.2,1.06,5.1,gun);
  lathe(x,-5.1,[[7.99,1.94],[8.34,2.04,steel],[8.73,1.99,black],[9.86,2.04,tan],[10.21,2.04,iron],
    [10.84,2.09,yellow],[11.19,2.08,black],[13.87,2.04,gun],[14.7,1.98,chalk],
    [15.14,1.86,steel],[15.19,1.81,black],[15.21,0,iron]],18);
  // Intake grille, concentric turbine and a luminous stator. These
  // become the internal coupling between the drive and the shoulder.
  for(const d of [-1,1]) {
    vent(t,x,shoulder+2.4*d,-2.73,2.72,1.37,4);
    box(x,shoulder+3.27*d,-2.71,2.82,.17,.18,orange);
    box(x+1.56*d,shoulder,-2.56,.22,5.72,.27,steel);
    box(x+1.56*d,shoulder,-2.38,.15,2.23,.11,yellow);
  }
  spindle(t,[x,shoulder,-2.81],[0,0,1],[[0,1.52],[.15,1.49,gun],
    [.23,1.39,steel],[.29,1.25,iron],[.31,1.14,orange],[.32,1.07,black],
    [.34,.87,gun],[.36,.76,black],[.39,.61,cyan,true],[.4,.44,iron],[.44,0,steel]],20);
  for(let n=0;n<12;n++) {
    const a=n*PI/6;
    beam(x+.79*sin(a),shoulder+.79*cos(a),-2.26,
      x+1.04*sin(a+.23),shoulder+1.04*cos(a+.23),-2.26,.096,steel);
  }
  t.light(x,shoulder,-2.30,cyan,1.13);
  box(x,15.36,-5.1,2.81,.27,2.94,gun);
  for(const d of [-1,1]){
    piston(t,[x+s*1.81,8.11,-5.1+1.63*d],[x+s*1.81,14.41,-5.1+1.63*d],.27,steel);
    beam(x+1.56*d,8.22,-7.39,x+1.56*d,14.52,-7.39,.29,orange);
  }
  vent(t,x,10.97,-7.49,2.6,4.55,8,-1);
  box(x,13.73,-7.49,2.72,.32,.1,orange);
  for(const d of [-1,1]) {
    box(x+1.36*d,12.95,-7.47,.24,3.43,.21,steel);
    box(x+1.36*d,8.88,-7.47,.24,1.36,.21,steel);
  }
}

// A swivelling engine per casting. The base rides on the casting's pivot,
// the exit is local (0,4,0). Sample the same path for the exhaust vector,
// including at a waypoint, so pausing or skipping frames cannot detach it.
function engine(t,carrier) {
  const flight=carrier.flight;
  const {name,nodes,start,dock}=flight;
  const before=new Float64Array(3),after=new Float64Array(3),pos=new Float64Array(3);
  const core=name==="reactor";
  const leg=/Boot|Hip/.test(name);
  const length=core ? 2.87 : leg ? 5.2 : /Drive|Shell/.test(name) ? 3.7 : 4.45;
  const battery=name.endsWith("Bank") ? new Float32Array(16) : null;
  // Brake the heavy legs early to swing the bells clear of the finders.
  const brakeAt=dock-(leg ? .151 : .105);
  function nozzle(p,m,i,reverse=0) {
    const [x,y,z]=trajectory(nodes,p,pos);
    const open=ease(p,start,start+.047)*(1-ease(p,dock-.052,dock));
    m[i+12]=x; m[i+13]=y; m[i+14]=z; m[i+15]=1;
    if(!open) {
      m.fill(0,i,i+12);
      nozzle.thrust=0;
      return;
    }
    trajectory(nodes,p-.014,before);
    trajectory(nodes,p+.014,after);
    const dx=after[0]-before[0],dy=after[1]-before[1],dz=after[2]-before[2];
    // Swing through a downward hover burn into reverse thrust on approach.
    const braking=mix(ease(p,brakeAt,dock-.052),ease(p,start+.036,start+.105),reverse);
    const drive=1-2*braking;
    let a=-dx*drive, b=-dy*drive-1.8-3*(1-drive*drive), c=-dz*drive;
    const d=hypot(a,b,c) || 1;
    a/=d; b/=d; c/=d;
    const r=hypot(a,c), u=r ? c/r : 1, v=r ? -a/r : 0;
    let extension=length;
    if(battery) {
      // These packs are four times longer than they are wide. Extend
      // through the nearest wall in the current engine direction.
      carrier(p,battery,0);
      const wall=(k,half)=>half/Math.abs(battery[k]*a+battery[k+1]*b+battery[k+2]*c);
      extension=1.25+Math.min(wall(0,1.72),wall(4,3.75),wall(8,7.62));
    }
    const reach=Math.min(extension,b<0 ? (y-1)/-b : extension)*open/4;
    m[i]=open*u; m[i+1]=0; m[i+2]=open*v;
    m[i+4]=a*reach; m[i+5]=b*reach; m[i+6]=c*reach;
    m[i+8]=-v*b*open; m[i+9]=(v*a-u*c)*open; m[i+10]=u*b*open;
    nozzle.thrust=open*(.48+Math.min(.65,hypot(dx,dy,dz)*.086)+.22*(1-drive*drive));
  }
  nozzle.jet=flight;
  t.part(nozzle);
  spindle(t,[0,0,0],[0,1,0],[
    [0,.63],[2.26,.8,iron],[2.36,1.02,steel],[2.64,1.02,orange],
    [2.75,.89,rim],[3.13,.75,gun],[3.25,.79,core ? orange : cyan,true],
    [3.84,1.04,iron],[4,1.07,steel],[4,.88,core ? gold : cyan,true],[3.9,0,0xedffff,true]
  ],10);
}

// Project each bell and its axis with the same matrix as its metalwork.
// The luminous core, expansion diamonds and outer gas fade with throttle.
export function exhaustTrails(ctx,{cx,cy,scale,c,s,side,up,t},rig) {
  const m=rig.transforms;
  ctx.save();
  ctx.translate(cx,cy);
  ctx.scale(scale,scale);
  ctx.globalCompositeOperation="lighter";
  for(let j=0;j<rig.length;j++) {
    const {thrust,jet}=rig[j].pose;
    if(!thrust) continue;
    const core=jet.name==="reactor";
    const i=(j+1)*16, a=m[i+4],b=m[i+5],d=m[i+6];
    const x=m[i+12]+4*a,y=m[i+13]+4*b,z=m[i+14]+4*d;
    const u=c*a-s*d,v=up*(s*a+c*d)-side*b;
    const flicker=1+.075*sin(t*343+13*j)+.052*sin(t*625+3*j);
    const reach=8.6*thrust*flicker*hypot(u,v)/hypot(a,b,d);
    ctx.save();
    ctx.translate(c*x-s*z,up*(s*x+c*z)-side*y);
    ctx.rotate(Math.atan2(v,u));
    ctx.globalAlpha=Math.min(1,thrust*1.35);
    const glow=ctx.createRadialGradient(0,0,0,0,0,3.6);
    glow.addColorStop(0,"#efffff"); glow.addColorStop(.25,core ? "#ffb328dd" : "#38cdffbb");
    glow.addColorStop(1,core ? "#ff510000" : "#176cff00");
    ctx.fillStyle=glow;
    ctx.fillRect(-3.6,-3.6,7.2,7.2);
    if(reach>.15) {
      ctx.scale(reach,Math.min(1,thrust*1.5));
      ctx.save();
      ctx.scale(.66,2.28);
      const haze=ctx.createRadialGradient(.53,0,0,.53,0,1);
      haze.addColorStop(0,core ? "#ffcd5199" : "#40dcff99"); haze.addColorStop(.46,core ? "#ff671155" : "#266fff55");
      haze.addColorStop(1,core ? "#fe580000" : "#4538ff00");
      ctx.fillStyle=haze;
      ctx.fillRect(-.47,-1,2,2);
      ctx.restore();
      const flame=ctx.createLinearGradient(0,0,1,0);
      flame.addColorStop(0,"#ffffff"); flame.addColorStop(.18,core ? "#ffdc52f0" : "#4de8ffd1");
      flame.addColorStop(.5,core ? "#ff7510db" : "#106dffb5"); flame.addColorStop(1,core ? "#ff310000" : "#6537f700");
      ctx.fillStyle=flame;
      ctx.beginPath();
      ctx.moveTo(0,-.86);
      ctx.bezierCurveTo(.24,-1.25,.64,-.53,1,0);
      ctx.bezierCurveTo(.64,.53,.24,1.25,0,.86);
      ctx.fill();
      ctx.fillStyle="#dfffffce";
      for(let k=0;k<3;k++) {
        const at=.17*k, r=.58-.14*k;
        ctx.beginPath();
        ctx.moveTo(at,0); ctx.lineTo(at+.064,-r); ctx.lineTo(at+.19,0); ctx.lineTo(at+.064,r);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

export function buildMecha(tools) {
  const flights=[];
  const body={...tools,part(pose){
    tools.part(pose);
    if(pose.flight) flights.push(pose);
  }};
  torso(body);
  for(const s of [-1,1]){
    legs(body,s);
    arm(body,s);
    powerUnit(body,s);
  }
  // The unprinted engines follow the painted joints in the vertex buffer.
  for(const pose of flights) engine(tools,pose);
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
    // Recessed guides for the lower arm assemblies.
    box(s*6.6,-1.49,0,3.41,2.08,15.87,black);
    box(s*6.19,-.23,.01,4.23,.57,15.96,gun);
    for(const z of [-5.74,-1.63,2.51,6.69]) {
      box(s*6.14,.13,z,4.16,.21,1.84,steel);
      box(s*6.11,.16,z,4.09,.16,1.22,iron);
      box(s*8.18,-.28,z,.31,.76,1.76,orange);
    }
    for(let i=0;i<6;i++) box(s*(3.27+.82*i),-.73,7.99,.48,.34,.11,i%2 ? black : yellow);
  }
  box(0,-.13,-6.61,1.93,.43,2.08,iron);
  box(0,-.64,4.18,2,.53,4.19,iron);
  box(0,-1.21,6.91,2.04,.37,1.48,gun);
  for(let i=0;i<9;i++) box(0,-.34,2.56+i*.43,1.32,.11,.15,steel);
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
    const x=12.59*s,z=-15;
    box(x,-2.11,z,3.32,.86,4.06,gun);
    box(x,-1.58,z,3.17,.25,3.77,yellow);
    lathe(x,z,[[-1.5,1.09],[1.12,1.09,iron],[1.4,.82,steel],[1.91,.82,orange],
      [2.3,.67,gun],[11.36,.47,iron],[11.74,.66,yellow],[12.02,.65,steel],[12.21,0,black]],12);
    for(const k of [-1,1]){
      beam(x+.54*k,2.15,z,x+.48*k,11.44,z,.14,steel);
      beam(x,1.88,z+1.43*k,x,9.58,z+.39*k,.19,gun);
      for(let j=0;j<4;j++) box(x,2.62+j*2.18,z+.51*k,1.32,.23,.35,j===3 ? yellow : gun);
    }
    hose(t,[x-1.43*s,-1.52,z],[x-3.67*s,3.37,z+1.25],[x-.58*s,9.17,z],.19,orange);
    box(x,12.25,z,1.21,.91,1.54,iron);
    box(x,12.7,z,.93,.16,1.48,gold,true);
    light(x,12.79,z,gold,.85);
    for(let j=0;j<4;j++) {
      const X=s*(9.37+j*.75),Z=-6.19*s;
      box(X,-1.87,Z,.66,1.23,4.07,iron);
      box(X,-1.18,Z,.68,.21,3.81,j%3 ? steel : yellow);
    }
  }
}

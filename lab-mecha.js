// Lunar interceptor. Y is up, +Z points towards the docking apron.
// The servos, armour and limbs move as rigid units around local pivots.
const {sin,cos,hypot,PI,min,abs}=Math, tau=PI*2;
const black=0x0d1724, iron=0x26333f, gun=0x435365, steel=0x85929b, rim=0xd5e1de;
const yellow=0xffac27, orange=0xeb6018, rust=0xa23c16;
const pearl=0xbac7ca, alloy=0x829399, slate=0x435568, carbon=0x172129;
const scarlet=0xbc432b, crimson=0x7c2d1d, whiteHot=0xcefffb, aqua=0x04fcff;
const tungsten=0x51616b, nickel=0xb3b9b5, seal=0x0a1115;
const cyan=0x51ecff, gold=0xffbd45;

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

// Loft rounded castings through successive sections [height, centre x,
// centre z, width, depth, fillet size, finish]. The crown of the helmet
// has almost elliptical sections. The shins retain broad straight flanks.
function shell({point,quad},rings,cap,steps=4) {
  let prev;
  const count=4*(steps+1);
  for(const [y,x,z,w,d,r,color] of rings) {
    const a=w*.5,b=d*.5,rx=min(a*.99,1.66*r),rz=min(b*.99,1.66*r);
    const row=[];
    for(let corner=0;corner<4;corner++) {
      const ox=x+(corner===1 || corner===2 ? 1 : -1)*(a-rx);
      const oz=z+(corner<2 ? -1 : 1)*(b-rz);
      for(let j=0;j<=steps;j++) {
        const angle=(2+corner+j/steps)*PI/2;
        const X=ox+rx*cos(angle),Z=oz+rz*sin(angle);
        row.push({x:X,z:Z,y,i:point(X,y,Z)});
      }
    }
    if(prev) for(let i=0;i<count;i++) {
      const j=(i+1)%count,p=prev[i],q=prev[j],v=row[i],u=row[j];
      // Use both diagonals so a changing taper has no preferred side.
      const dx=u.x-p.x,dz=u.z-p.z,h=v.y-p.y;
      const ex=v.x-q.x,ez=v.z-q.z;
      const nx=(dz-ez)*h,nz=(ex-dx)*h,ny=dx*ez-dz*ex;
      const n=hypot(nx,ny,nz);
      if(n) quad(p.i,q.i,u.i,v.i,color,nx/n,ny/n,nz/n,false,false,true);
    }
    prev=row;
  }
  for(let i=1;i<count-1;i++) quad(prev[0].i,prev[i].i,prev[i+1].i,prev[i+1].i,cap,0,1,0);
}

// A continuous skin over a curved frame. Both the stripes and the recessed
// channels follow the same sections as the casting instead of clipping
// through it at oblique angles. Adjacent cells share their actual vertices.
function fairing(t,s,columns,rows,section,closed=false) {
  let prev;
  for(const v of rows) {
    const row=columns.map(u=>{
      const [x,y,z,paint,lit]=section(u,v);
      return {x:s*x,y,z,paint,lit,i:t.point(s*x,y,z)};
    });
    if(closed) row.push(row[0]);
    if(prev) for(let i=1;i<row.length;i++) {
      const a=prev[i-1],b=prev[i],c=row[i],d=row[i-1];
      const X=c.x-a.x,Y=c.y-a.y,Z=c.z-a.z,U=d.x-b.x,V=d.y-b.y,W=d.z-b.z;
      const nx=Y*W-Z*V,ny=Z*U-X*W,nz=X*V-Y*U;
      const k=s/hypot(nx,ny,nz);
      t.quad(a.i,b.i,c.i,d.i,c.paint,nx*k,ny*k,nz*k,c.lit,false,true);
    }
    prev=row;
  }
}

function brow(t,s) {
  fairing(t,s,[0,.13,.15,.25,.36,.47,.58,.69,.76,.78,.84,.92,1],
    [0,.028,.047,.067,.11,.2,.29,.39,.5,.61,.71,.81,.91,1],(u,v)=>{
      // Run a narrowing spine from the visor up over the dome.
      const tip=.012+.105*Math.max(0,1-abs(v-.24)/.38);
      const angle=(u+min(1,u/.15)*(1-u)*(tip-.13))*1.39;
      const a=v*1.48,r=cos(a),l=sin(angle);
      const x=2.23*l*(.13+.87*r);
      const y0=24.46+.65*l;
      const y=y0+(26.81-y0)*sin(a);
      const groove=u===.78 || v===.047;
      const z=-.33+(2.11+1.73*cos(angle))*r-(groove ? .055 : 0);
      const paint=v<=.028 ? tungsten : groove ? carbon : v<=.067 ? nickel :
        u<=.13 && v<=.61 ? scarlet : u<=.15 && v<=.61 ? crimson : u>.78 ? alloy : pearl;
      return [x,y,z,paint];
    });
}

function pauldron(t,s) {
  // Sweep all the way over the top and around the back. Concentrate
  // sections along the edge of the chevron to keep the paint continuous.
  fairing(t,s,[-2,-1.83,-1.66,-1.49,-1.32,-1.16,-1,-.84,-.72,-.59,-.48,-.37,-.27,-.16,
    0,.13,.24,.34,.43,.51,.59,.67,.7,.78,.88,1,1.16,1.32,1.49,1.66,1.83],
    [0,.022,.045,.07,.116,.16,.205,.23,.27,.39,.48,.57,.64,.67,.74,.82,.89,.95,1],(u,v)=>{
      const angle=u*PI/2;
      const width=min(.86,Math.max(.03,abs(u)))*.4;
      const dist=v<=.23 || v>=.64 ? v : v<=.39 ? .23+(v-.23)*width/.16 :
        .23+width+(v-.39)*(.41-width)/.25;
      const a=dist*PI/2,r=cos(a),h=sin(a);
      const side=sin(angle),depth=cos(angle);
      const x=flank+.17*h+2.13*side*r*(1+.24*h*h+.13*depth*depth);
      const y0=12.64+.28*side*side-.11*side;
      const y=y0+(15.84+.25*side*r-y0)*h;
      const bevel=v===.022 ? -.085 : v===.045 ? -.045 : 0;
      const seam=u===.7 || v===.67;
      const port=u>=.34 && u<=.67 && (v===.48 || v===.57);
      const screw=(u===.34 || u===-.37) && v===.16;
      const z=.15-.46*h+depth*(2.85-.16*h+.3*side*side)*r+bevel;
      const stripe=u>0 && u<=.88 && v>.23 && v<=.39;
      const paint=v<=.022 ? carbon : v<=.045 ? nickel : v<=.07 ? tungsten : seam || screw ? iron :
        port ? (v===.57 ? gun : seal) :
        stripe ? (v<=.27 ? crimson : scarlet) : v>.67 || abs(u)>1.16 ? alloy : pearl;
      return [x,y,z,paint];
    },true);
}

function breastplate(t,s) {
  fairing(t,s,[0,.027,.052,.11,.15,.23,.29,.33,.42,.5,.58,.66,.75,.85,.89,.95,.974,1],
    [0,.07,.14,.17,.19,.23,.27,.32,.37,.42,.46,.56,.66,.74,.83,.87,.91,.94,1],(u,v)=>{
      const stripe=v>.46 && v<=.66 && u>.33 && u<=.95;
      const height=Math.max(.012,(u-.33)*.4);
      const f=v<=.46 || v>=.91 ? v : v<=.66 ? .46+(v-.46)*height/.2 :
        .46+height+(v-.66)*(.45-height)/.25;
      const edge=u<=.027 || u===1 || v<=.14 || v===1;
      const seam=u===.052 || u===.974 || v===.17 || v===.94;
      const mark=(u===.23 || u===.29 || u===.33) && v===.37;
      const bolt=(u===.15 || u===.89) && (v===.23 || v===.87);
      const x=.035+3.4*u;
      const y=19.23+1.07*u+f*(2.26-.24*u);
      const z=3.63-.77*u-f*(1.47+.26*u)+sin(PI*f)*.43+sin(PI*u)*.196-
        (u===0 || u===1 || v===0 || v===1 ? .095 : 0);
      const paint=seam || bolt ? seal : edge ? alloy : stripe ? scarlet :
        mark ? (u===.23 ? scarlet : gun) : pearl;
      return [x,y,z,paint];
    });
}

// Wrap the forearm around the wrist. The recessed vent follows the same
// swept V as the metal and the ceramic strip below it.
function gauntlet(t,s) {
  fairing(t,s,[-1,-.86,-.72,-.66,-.62,-.53,-.44,-.34,-.24,-.13,0,.14,.24,.33,.44,.53,.61,.65,.68,.79,.91,1],
    [0,.028,.06,.1,.21,.25,.34,.42,.445,.49,.52,.56,.59,.64,.71,.79,.87,.93,.96,1],(u,v)=>{
      const a=u*1.67,h=sin(a),r=cos(a),b=abs(h);
      const x=flank+(.18*v)+h*(1.43+.48*sin(PI*v)+.22*v);
      const y=10.55+v*4.68+b*(1.24-1.1*v)-.24*h;
      const groove=v===.445 || v===.59 || u===.68 || u===-.66;
      const z=4.98-.52*v+r*(2.32+.43*sin(v*PI)+.19*h)-
        (v===1 || v===0 ? .24 : groove ? .056 : 0);
      const lamp=u>.14 && u<=.61 && v===.52;
      const paint=v<=.028 || v===1 ? iron : groove || v>.445 && v<.59 ? (lamp ? aqua : carbon) :
        v<=.06 || v>.93 || b>.89 ? tungsten : v<=.21 ? scarlet : pearl;
      return [x,y,z,paint,lamp];
    });
}

// Pressed armour, with rolled shoulders and a separate recessed seam.
// Profiles are given from the centreline out, shared by both sides.
function panels(t,s=1,x=0,y=0,z=0) {
  return (color,outline,rise=.12,depth=.18,lit=false)=>{
    const n=outline.length;
    const centre=[0,1,2].map(j=>outline.reduce((v,p)=>v+p[j],0)/n);
    const vertex=([X,Y,Z])=>({x:x+s*X,y:y+Y,z:z+Z,i:t.point(x+s*X,y+Y,z+Z)});
    const peak=Array.isArray(rise) ? rise : [centre[0],centre[1],centre[2]+rise];
    const front=vertex(peak);
    const area=abs(outline.reduce((sum,[x,y],i)=>{
      const [X,Y]=outline[(i+1)%n];
      return sum+x*Y-y*X;
    },0))*.5;
    // Cut a shallow bevel and a recessed seam into substantial panels.
    // The exposed edge catches the overhead lights independently.
    const cut=!lit && depth>=.12 && area>1.1;
    const curved=!lit && area>.48 && (depth>=.12 || color===scarlet || color===alloy);
    // Carry a soft crown from the high point to the seam with
    // a quadratic arch instead of a pyramid. The fasteners sample the same
    // height as the metal underneath, even on an inclined breastplate.
    const relief=peak[2]-centre[2];
    const bow=curved ? Math.max(-.24,min(.64,relief*.74)) : 0;
    const height=t=>bow*t*(1-t);
    const edge=outline.map(([X,Y,Z])=>vertex([X,Y,Z-(cut ? .075 : 0)]));
    const ring=(fraction,sink=0)=>outline.map(p=>vertex(p.map((value,k)=>
      value+(peak[k]-value)*fraction+(k===2 ? height(fraction)-sink : 0))));
    const lip=cut && ring(.063,.008), seam=cut && ring(.124);
    const rows=[cut ? seam : edge];
    if(curved && area>1.1) rows.push(ring(.42),ring(.735));
    const back=outline.map(([X,Y,Z])=>vertex([X,Y,Z-depth]));
    const base=vertex([centre[0],centre[1],centre[2]-depth]);
    function face(a,b,c,d,paint,glow,round=false) {
      const X=b.x-a.x,Y=b.y-a.y,Z=b.z-a.z,U=c.x-a.x,V=c.y-a.y,W=c.z-a.z;
      const nx=Y*W-Z*V,ny=Z*U-X*W,nz=X*V-Y*U;
      const len=hypot(nx,ny,nz);
      if(len>1e-7) t.quad(a.i,b.i,c.i,d.i,paint,nx/len,ny/len,nz/len,glow,false,round);
    }
    const ccw=edge.reduce((a,p,i)=>a+p.x*edge[(i+1)%n].y-p.y*edge[(i+1)%n].x,0)>0;
    for(let i=0;i<n;i++) {
      const j=(i+(ccw ? 1 : n-1))%n;
      if(cut) {
        face(edge[i],edge[j],lip[j],lip[i],color===pearl ? nickel : steel,false);
        face(lip[i],lip[j],seam[j],seam[i],seal,false);
        if(area>3 && (color===pearl || color===slate)) {
          // Rivets, scoring and inspection marks use barycentric coordinates
          // on the inclined panel, so the fittings sit flush even on a wing.
          const point=(u,v,dz)=>{
            const p=outline[i],q=outline[j];
            return vertex(p.map((value,k)=>value+(peak[k]-value)*u+(q[k]-value)*v+(k===2?height(u)+dz:0)));
          };
          const length=hypot(...outline[j].map((v,k)=>v-outline[i][k]));
          const span=hypot(...peak.map((v,k)=>v-outline[i][k]));
          if(length>1.8 && span>1.2 && area>5) {
            const mark=(u,v,w,h,metal)=>{
              face(point(u,v,.012),point(u,v+w,.012),point(u+h,v+w,.012),point(u+h,v,.012),metal,false);
            };
            mark(.2,.26,.42,.055/span,gun);
            mark(.2,.68,.07/length,.21,gun);
            if(i===1 || i===3) {
              for(let k=0;k<3;k++)
                mark(.37,.16+k*.14/length,.085/length,.16,k ? tungsten : scarlet);
            } else mark(.32,.19,.26,.07/span,steel);
          }
          if(length>1.23 && span>1 && i%2===0) {
            const r=min(.077,.105/span), h=min(.072,.11/length);
            const head=point(.22,.13,.019),corners=[];
            for(let k=0;k<6;k++) corners.push(point(.22+r*cos(k*PI/3),.13+h*sin(k*PI/3),.009));
            for(let k=0;k<6;k++) {
              const a=corners[(k+1)%6],b=corners[k];
              face(head,a,b,b,k===1 ? nickel : seal,false);
            }
          }
        }
      }
      for(let k=1;k<rows.length;k++) {
        const outer=rows[k-1],inner=rows[k];
        face(outer[i],outer[j],inner[j],inner[i],color,lit,true);
      }
      const inner=rows[rows.length-1];
      face(front,inner[i],inner[j],inner[j],color,lit,curved);
      face(base,back[j],back[i],back[i],color,lit);
      face(edge[j],edge[i],back[i],back[j],lit ? color : tungsten,lit);
    }
  };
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
        quad(last[i],last[j],row[j],row[i],color,(dh*nx+dr*a)/len,(dh*ny+dr*b)/len,(dh*nz+dr*c)/len,lit,false,abs(dh)>abs(dr));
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
    [.33,.74*r,gun],[.36,.62*r,black],[.42,.46*r,0xb97c44],[.44,.33*r,rust],[.45,0,gun]]);
  for(let k=0;k<6;k++) {
    const angle=k*PI/3;
    t.box(x+s*.355,y+.77*r*cos(angle),z+.77*r*sin(angle),.085,.125,.125,black);
  }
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
const flank=5.55, lift=3.6;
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

  };
}

// Flip the legs over as they cross to the far side. Two QR finders
// sit behind the thighs and the third is recessed into a sole.
function legs(world,s) {
  const x=s*flank,t=mount(world,0,15.7,0,-1,-1,1),{box,beam}=t;
  const foot=panels(t,s,x);
  t.part(flight(s<0?"portBoot":"starboardBoot",[4.93*s,4,s<0 ? .28 : 2.19],[-x,11.7,3.94],0,s*PI,-s*.13));

  // Thin full-length soles join across the top. The ankle and toe armour
  // sit on separate shock mounts, with the knee canted towards the hip.
  box(x,.66,3.825,4.2,.62,7.65,black);
  for(let j=-3;j<=3;j++) box(x,.32,3.88+j*1.04,3.91,.13,.73,gun);
  if(s>0) socket(world,-5.1,15.46,5.1);
  else {
    world.box(4.2,15.34,4.2,1.78,.37,1.78,scarlet);
    world.box(4.2,15.56,4.2,1.5,.14,1.5,steel,false,true);
  }
  shell(t,[[.64,x,3.94,4.12,7.4,.33],[1.07,x,3.91,4.18,7.44,.44,slate],
    [1.49,x,3.66,3.92,6.93,.54,crimson],[1.91,x,3.18,3.66,5.1,.61,scarlet],
    [2.69,x,2.7,2.82,3.71,.63,carbon]],black);
  foot(carbon,[[-1.79,.67,7.45],[1.83,.67,7.38],[1.54,1.34,7.07],[-1.42,1.35,7.08]],.27);
  foot(pearl,[[-1.64,1.46,7.24],[1.53,1.46,7.28],[1.12,2.48,5.14],[-1.36,2.48,5.14]],[.03,2.18,6.59]);
  foot(scarlet,[[-.56,1.16,7.49],[.56,1.16,7.49],[0,2.17,6.93]],.14);
  foot(aqua,[[-.73,1.05,7.6],[.72,1.05,7.57],[.63,.91,7.6],[-.71,.91,7.61]],.025,.07,true);
  for(const d of [-1,1]) {
    piston(t,[x+d*1.52,1.37,2.59],[x+d*1.38,5.89,3.15],.25,gun);
    box(x+d*1.87,.99,3.3,.23,.29,4.84,iron);
    beam(x+d*1.93,1.02,5.86,x+d*1.23,2.34,3.6,.23,alloy);
  }
  const shin=panels(t,s,x-.17*s);
  shell(t,[[1.92,x,3.17,2.39,3.02,.44],[2.73,x,3.21,2.65,3.33,.54,gun],
    [3.12,x,3.22,2.94,3.79,.51,black],[5.26,x-.16*s,3.26,3.58,4.69,.52,slate],
    [6.38,x-.21*s,3.22,3.49,4.89,.6,gun],[7.68,x-.31*s,3.37,2.99,4.22,.61,carbon]],steel);
  shin(pearl,[[-1.44,6.24,5.41],[1.84,6.67,4.97],[1.36,3.57,4.68],[.11,2.47,5.42],[-1.01,3.4,4.85]],
    [.02,5.03,6.16],.31);
  shin(slate,[[.08,2.64,5.65],[.46,3.32,5.64],[.14,5.51,6.31],[-.28,3.57,5.91]],.05);
  shin(aqua,[[.09,3.06,5.87],[.15,4.99,6.44],[-.05,4.62,6.36]],.02,.06,true);
  shin(scarlet,[[1.18,3.68,5.06],[1.91,5.39,4.85],[1.51,5.86,5.51]],.08);
  bearing(t,x+1.36*s,6.46,3.25,s,1.18);
  // Upper end of the ankle strut meets the thigh even in the wide stance.
  spindle(t,[x-.39*s,6.96,2.52],[0,1,0],[[0,1.49],[.69,1.53,carbon],
    [.91,1.41,steel],[1.06,1.38,iron],[1.12,0,gun]],12);
  shin(carbon,[[-1.56,6.24,5.66],[.02,4.91,6.52],[1.46,6.28,5.68],[.93,7.62,5.37],[-1,7.62,5.71]],
    [-.19,6.42,6.94]);
  shin(pearl,[[-1.52,6.27,5.91],[-.13,5.33,6.94],[1.38,6.31,5.91],[.88,7.67,5.82],[-.84,7.66,6.12]],[-.17,6.62,7.24]);
  shin(scarlet,[[-.95,6.62,6.76],[.65,6.67,6.75],[-.13,5.56,7.31]],.13);
  for(let j=0;j<3;j++) box(x+1.73*s,4.32+.39*j,2.69,.22,.19,1.31,black);
  // Twin telescopic struts and the scuffed, replaceable ankle shoe.
  for(const d of [-1,1]) {
    const u=x+d*1.57;
    piston(t,[u,1.61,4.58],[u-.17*s,5.66,4.86],.196,d===s ? tungsten : nickel);
    box(x+d*1.85,.75,4.01,.29,.18,5.79,gun);
    for(let k=0;k<4;k++) box(x+d*1.99,.79,2.27+k*1.27,.13,.28,.19,seal);
  }
  box(x,2.4,5.28,1.92,.39,.44,seal);
  for(let j=0;j<5;j++) box(x+(j-2)*.33,2.44,5.51,.16,.36,.078,steel);
  for(let j=0;j<3;j++) {
    const y=5.83+j*.16;
    beam(x-.72*s,y,6.62+j*.09,x-.44*s,y+.09,6.87+j*.09,.066,gun);
  }

  const hip=flight(s<0?"portHip":"starboardHip",[s*3.51,11.12,s<0?-2.04:-.32],[-x,11.7,-3.65],-quarter,s*PI,-s*.24);
  t.part(hip);
  // Back plate, recessed finder and raised cooling ribs.
  box(x,.97,-3.825,4.2,.61,7.65,gun);
  socket(world,-s*5.1,15.55,-5.1);
  for(let j=1;j<=4;j++) box(x,.63,-.69*j,3.62,.19,.37,j===3 ? scarlet : carbon);
  const at=(X,Y,Z)=>[-X,11.7-Z,7.47-Y];
  const thigh={
    point:(X,Y,Z)=>world.point(...at(X,Y,Z)),
    quad:(a,b,c,d,color,nx,ny,nz,...args)=>world.quad(a,b,c,d,color,-nx,-nz,-ny,...args),
    box:(X,Y,Z,w,h,d,...args)=>world.box(...at(X,Y,Z),w,d,h,...args)
  };
  const skirt=panels(thigh,s,x);
  shell(thigh,[[7.48,x,-.33,3.57,4.62,.63],[8.64,x,-.3,3.35,4.76,.55,carbon],
    [9.38,x,-.13,3,4.51,.68,gun],[10.12,x,0,3.29,4.64,.71,iron],
    [12.46,x,-.13,3.92,5.21,.59,alloy],[13.6,x,-.1,3.8,5.21,.67,carbon],
    [15.06,x,-.47,3.57,4.61,.61,slate]],gun);
  bearing(thigh,x+s*1.36,8.83,.11,s,1.26);
  for(let j=0;j<3;j++) {
    const y=10.42+j*.46;
    thigh.box(x+s*1.87,y,-.56,.22,.21,2.66,j===2 ? scarlet : gun);
  }
  for(let j=0;j<3;j++) {
    const y=8.86+.28*j;
    thigh.box(x,y,2.02,2.57,.23,.27,seal);
    thigh.box(x,y+.08,2.17,2.42,.074,.14,tungsten);
  }
  for(const d of [-1,1]) piston(thigh,[x+d*1.37,8.67,.91],[x+d*1.71,12.82,1.16],.22,carbon);
  skirt(pearl,[[-1.52,10.08,1.92],[.11,9.38,2.58],[1.66,10.31,2.04],[1.72,12.61,2.05],[-1.27,12.5,2.33]],
    [.43,11.07,2.85]);
  skirt(slate,[[.34,9.68,2.89],[1.56,10.42,2.45],[1.61,12.03,2.33]],.06);
  skirt(carbon,[[-1.94,14.53,2.14],[.91,15.04,1.79],[2.01,13.12,2.22],[1.06,11.63,3.01],[-1.36,12.81,2.49]],
    [.65,13.55,3.32],.42);
  skirt(slate,[[-1.83,14.59,2.25],[1.47,14.71,2.2],[2,13.29,2.3],[.92,12.21,3.16]],.44);
  skirt(scarlet,[[-1.32,14.53,2.87],[1.71,13.94,3.16],[.91,12.84,3.66]],.19);
  skirt(aqua,[[-1.27,13.52,2.93],[.39,12.57,3.33],[-.97,13.06,3.06]],.1,.06,true);
}

// The chest is built in an upright workshop frame. Its forward direction
// becomes world +Y in the cube. The same optic moves from chest to roof.
function torsoTools(t) {
  const at=(x,y,z)=>[x,11.69+z,19-y];
  return {
    point:(x,y,z)=>t.point(...at(x,y,z)),
    quad:(a,b,c,d,color,nx,ny,nz,...args)=>t.quad(a,b,c,d,color,nx,nz,-ny,...args),
    light:(x,y,z,...args)=>t.light(...at(x,y,z),...args),
    box:(x,y,z,w,h,d,...args)=>t.box(...at(x,y,z),w,d,h,...args),
    beam:(x,y,z,X,Y,Z,...args)=>t.beam(...at(x,y,z),...at(X,Y,Z),...args)
  };
}

// The back of each battery carries a swept stabiliser. Slide the root
// along its rail and rotate around it before the battery crosses the bay.
function foldingSurface(t,bank,[x,y,z],[dx,dy,dz],turn,start,end) {
  t.part((p,m,i)=>{
    bank(p,m,i);
    const open=1-ease(p,start,end);
    if(!open) return;
    for(let j=i;j<i+3;j++)
      m[j+12]+=m[j]*(x+dx*open)+m[j+4]*(y+dy*open)+m[j+8]*(z+dz*open);
    yawLocal(m,i,turn*open);
    for(let j=i;j<i+3;j++) m[j+12]-=m[j]*x+m[j+4]*y+m[j+8]*z;
  });
}

function stabiliser(t,local,bank,s) {
  foldingSurface(t,bank,[-1.68*s,1.02,-6],[-2.48*s,3.94,10.47],-s*.708,.018,.173);
  const wing=panels(local,s,1.68*s,13,-10.67);
  wing(carbon,[[-1.57,-1.23,0],[.71,-1.47,0],[1.67,1.39,0],[1.54,6.23,0],[-1.12,13.55,0]],.35,.6);
  wing(slate,[[-1.2,2,.37],[-.28,3.36,.42],[-.19,10.05,.23],[-1.12,13.56,.08]],.16);
  wing(pearl,[[-1.1,13.6,.23],[-1.51,3.11,.28],[-.34,5.37,.57],[-.61,11.28,.38]],.14);
  wing(scarlet,[[-1.12,13.6,.33],[-1.22,10.36,.57],[-.64,10.01,.62]],.05,.1);
  wing(pearl,[[.16,8.95,.4],[.12,1.46,.48],[1.56,1.06,.29],[1.61,5.95,.21]],.29);
  wing(crimson,[[.24,3.92,.65],[1.59,2.36,.55],[1.61,3.44,.63],[.27,4.89,.73]],.05);
  wing(aqua,[[-.37,3.36,.61],[-.18,3.58,.67],[-.34,8.63,.63]],.03,.06,true);
  local.light(.58*s,26.17,-10.24,scarlet,.86);
  for(let j=0;j<4;j++) {
    const y=1.12+j*.56;
    wing(gun,[[-1.45,y,.57],[-.22,y-.33,.53],[-.22,y,.59],[-1.41,y+.37,.57]],.05);
  }
  wing(slate,[[-1.43,0,-.65],[1.33,2.9,-.68],[1.42,6.06,-.68],[-1.05,13.38,-.65]],-.23,.14);
  wing(scarlet,[[-1.22,5.48,-.86],[1.37,3.78,-.84],[1.4,4.97,-.86],[-1.2,6.35,-.88]],.02,.1);
  spindle(local,[s*1.68,13,-10.55],[0,0,1],[[0,1.37],[.72,1.37,slate],
    [.83,1.29,alloy],[.91,1.08,black],[.97,.79,scarlet],[1,.62,carbon],[1.02,0,gun]],12);
  // The lower vane folds the opposite way, nesting between the rails.
  foldingSurface(t,bank,[-1.68*s,2.05,5.28],[-2.9*s,.89,-.19],s*.867,.013,.147);
  const rudder=panels(local,s,1.68*s,24.28,-9.64);
  rudder(carbon,[[-1.49,.45,.1],[.63,1.17,0],[1.52,-2.64,.16],[1.09,-12.61,0],[-1.33,-5.18,.08]],.44,.53);
  rudder(slate,[[-1.31,-1.12,.32],[.54,-3.41,.61],[1.06,-12.51,.18],[-1.18,-5.03,.12]],.34);
  rudder(pearl,[[.19,-4.76,.73],[1.46,-3.49,.33],[1.12,-12.49,.21]],.16);
  rudder(scarlet,[[.83,-8.41,.59],[1.32,-7.01,.66],[1.12,-12.56,.37]],.09);
  rudder(aqua,[[-1.23,-3.88,.68],[.16,-6.93,.74],[-1.22,-4.58,.58]],.03,.06,true);
  rudder(alloy,[[.93,-11.82,-.55],[1.47,-3.26,-.45],[-.26,-6.06,-.48]],-.14,.2);
  rudder(scarlet,[[1.34,-6.83,-.72],[.32,-8.12,-.69],[1.01,-11.86,-.67]],-.06,.18);
}

function torso(world) {
  const t=mount(world,0,0,0,-1,1,-1);
  const local=torsoTools(t), {box,beam,light}=local;
  // All seven castings leave the centre. Their pivots use workshop
  // coordinates here, including the dropped battery harness at the back.
  function launch(name,x,y,z,drop=0) {
    const pose=flight(name,[x,y+lift-drop,z],[-x,11.69+z,y-19],quarter,0,PI);
    t.part(pose);
    return pose;
  }
  // The two halves of the backbone expose their couplings during flight.
  for(const s of [1,-1]) {
    const y=17.77+s*3.125;
    launch(s>0?"spine":"keel",0,y,-2.96,s>0?2.13:0);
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
    const bank=flight(s<0?"portBank":"starboardBank",
      [x,16.63,-6.12],[-x,3.89,-.02],quarter,0,PI);
    t.part(bank);
    // Tapered thrust housings. Their inner rails become the recesses
    // which receive the folded stabilisers after launch.
    shell(local,[[11.98,x,-7.62,3.19,5.24,.51],[12.45,x,-7.84,3.37,5.96,.52,gun],
      [13.83,x,-7.86,3.33,6.87,.34,carbon],[14.08,x,-7.86,3.37,6.93,.41,scarlet],
      [16.56,x,-7.82,3.33,7.1,.33,gun],[22.76,x,-7.82,3.37,7.16,.41,slate],
      [24.21,x,-7.55,3.23,6.73,.43,carbon],[25.86,x,-6.91,3,5.33,.51,alloy],
      [26.59,x,-6.29,2.32,3.56,.59,gun]],carbon);
    box(x,18.98,-5.41,3.32,15.2,2.02,iron);
    // Twin downward exhaust ports, recessed below the heat shields.
    spindle(local,[x,12.83,-9.05],[0,-1,0],[[0,1.43],[.45,1.51,gun],
      [.62,1.44,steel],[1.12,1.53,carbon],[1.3,1.56,alloy],[1.34,1.28,crimson],
      [1.36,1.09,aqua,true],[1.29,.92,slate],[1.1,0,black]],12);
    for(let j=0;j<3;j++) {
      const y=14.29+j*4.43;
      vent(local,x,y,-4.36,2.61,3.29,5);
      box(x,y+1.84,-4.29,2.81,.18,.27,j===1?scarlet:steel);
      box(.04*s,y,-7.7,.16,3.84,5.41,gun);
      box(.015*s,y,-7.74,.03,3.46,4.7,carbon);
      for(let k=-1;k<=1;k++) box(.01*s,y+.68*k,-7.69,.02,.31,3.62,steel);
    }
    const tail=panels(local,s,x,0,-11.26);
    tail(carbon,[[-1.48,15.12,0],[1.56,14.19,0],[1.57,22.73,.02],[.27,24.15,.33],[-1.51,22,.02]],-.11,.16);
    tail(alloy,[[-1.56,22.3,-.14],[.3,24.74,1.13],[1.48,23.35,.08],[.45,20.45,-.23]],-.2,.19);
    tail(scarlet,[[-1.43,22.86,-.15],[-.77,20.05,-.22],[.61,21.23,-.22]],-.09,.11);
    vent(local,x,17.34,-11.41,2.34,5.1,8,-1);
    for(const d of [-1,1]) {
      box(x+d*1.24,17.78,-11.51,.14,5.57,.11,alloy);
      box(x+d*.92,17.78,-11.55,.13,4.09,.08,aqua,true);
    }
    box(x,13.89,-11.29,2.77,.36,.19,scarlet);
    box(x,14.45,-11.39,2.46,.09,.11,whiteHot,true);
    piston(local,[s*3.16,13.07,-6.06],[s*3.16,24.77,-6.06],.29,slate);
    for(let k=0;k<5;k++) {
      const y=16.17+1.07*k;
      beam(s*3.37,y,-10.35,s*3.37,y+1.19,-6.68,.42,k===3?scarlet:iron);
    }
    stabiliser(t,local,bank,s);
  }
  // The waist is a piston stack between the breastplate and split pelvis.
  launch("waist",0,13.6,-.24);
  box(0,13.51,-2.38,6.9,4.02,.48,carbon);
  spindle(local,[0,12.87,0],[0,1,0],[[0,1.94],[.48,1.76,steel],[.57,1.76,black],
    [1.1,1.56,gun],[1.2,1.6,scarlet],[1.57,1.47,black],[1.86,1.83,slate],
    [2,1.84,alloy],[2.36,1.54,iron],[2.64,2.2,black],[2.71,0,steel]],12);
  shell(local,[[11.38,0,0,4.78,4.55,.61],[12.04,0,.22,6.3,5.34,.88,carbon],
    [12.74,0,-.14,6.78,4.64,.75,slate],[13.28,0,0,4.6,4.44,.85,iron]],black);
  for(const s of [-1,1]) {
    const plate=panels(local,s);
    piston(local,[2.31*s,12.69,1.33],[1.63*s,16.49,.66],.32,crimson);
    piston(local,[s*2.64,13.12,.64],[s*2.29,15.98,.43],.25,nickel);
    hose(local,[s*2.12,13.17,1.19],[s*2.98,14.58,1.31],[s*2.47,15.71,1.04],.14,seal);
    plate(pearl,[[1.02,12.83,2.39],[2.86,13.64,1.65],[3.44,11.45,2.35],[1.56,11.36,2.9]],[2.39,12.34,3]);
    plate(carbon,[[.1,13.07,2.66],[1.29,12.6,2.63],[.65,11.47,3.1],[0,11.42,3.2]],.18);
    plate(scarlet,[[0,13.02,2.98],[.78,12.7,2.95],[0,12,3.43]],.08);
    for(let i=0;i<2;i++){
      const y=13.66+i*.92;
      plate(i ? slate : gun,[[0,y,1.88],[1.78,y+.68,1.27],[1.33,y-.05,1.59],[0,y-.42,1.93]],.22);
    }
  }

  // Layered swept chest plates meet at the exposed reactor socket.
  launch("chest",0,18.96,-.03);
  box(0,18.97,-2.44,6.9,6.96,.82,carbon);
  shell(local,[[15.52,0,-.41,3.73,3.84,.64],[16.69,0,-.31,5.18,4.64,.76,gun],
    [18.1,0,-.11,6.73,4.98,.91,carbon],[20.87,0,-.17,6.85,5.12,.68,slate],
    [21.86,0,-.28,5.69,4.15,.67,gun],[22.35,0,-.17,3.34,3.37,.46,black]],black);
  spindle(local,[0,21.68,0],[0,1,0],[[0,1.63],[.36,1.49,gun],[.49,1.52,steel],
    [1.01,1.32,black],[1.18,1.44,slate],[1.19,0,gun]],12);
  for(const s of [-1,1]) {
    const plate=panels(local,s);
    plate(slate,[[0,15.6,1.89],[2.28,16.13,1.27],[3.42,18.78,1.94],[.3,17.1,2.65]],.23);
    plate(crimson,[[.12,15.6,2.16],[2.58,17.39,2.5],[3.38,19,2.29],[.5,17.79,2.86]],.08);
    plate(pearl,[[.04,16.09,2.38],[2.62,17.54,2.67],[3.42,18.54,2.38],[1.43,18.38,3.37]],[1.43,17.47,3.22]);
    plate(carbon,[[.51,19.02,3.11],[3.41,18.39,2.64],[3.37,21.23,2.12],[1.23,21.16,2.79]],.08);
    for(let i=0;i<4;i++) {
      const y=18.58+.31*i;
      plate(i===3 ? aqua : gun,[[1.53,y+.19,3.33],[3.21,y+.63,2.75],
        [3.2,y+.76,2.76],[1.58,y+.32,3.34]],.06,.08,i===3);
    }
    breastplate(local,s);
    plate(gun,[[.22,21.51,2.24],[3.42,22.35,1.16],[2.74,22.37,-1.24],[.62,21.78,-1.52]],.06);
    plate(black,[[0,18.4,2.94],[.8,17.6,2.94],[.05,16.11,2.61]],.1);
  }
  spindle(local,[0,18.93,2.32],[0,0,1],[[0,1.58],[.31,1.51,iron],[.38,1.4,alloy],
    [.39,1.27,crimson],[.37,1.16,gun],[.36,0,black]],12);
  launch("reactor",0,18.93,2.85);
  spindle(local,[0,18.93,1.82],[0,0,1],[[0,1.09],[.67,1.18,gun],[.99,1.42,black],
    [1.36,1.43,slate],[1.44,1.32,steel],[1.55,1.16,carbon],[1.59,0,black]],8);
  const jewel=panels(local);
  for(const [n,z,color,lit] of [[1,3.54,carbon,false],[.87,3.65,scarlet,false],[.72,3.72,black,false],
    [.56,3.81,aqua,true],[.29,3.86,whiteHot,true]]) {
    jewel(color,[[-1.61*n,18.93+.78*n,z],[1.61*n,18.93+.78*n,z],[0,18.93-1.94*n,z]],.04,.1,lit);
  }
  light(0,18.84,3.93,aqua,1.25);

  // The folded collar slides up behind the visor to seal the front bay.
  const helmet=flight("helmet",[0,24.68+lift,.46],[0,11.9,5.5],quarter,0,PI);
  t.part((p,m,i)=>{
    helmet(p,m,i);
    const slide=4.4*(1-ease(p,.033,.116));
    for(let k=i;k<i+3;k++) m[k+12]-=m[k+8]*slide;
  });
  box(0,24.5,-2.45,6.9,4.3,.86,carbon);
  for(const s of [-1,1]) {
    box(s*2.74,24.26,-2.93,.86,3.4,.22,slate);
    for(let j=0;j<5;j++) box(s*2.74,23.12+j*.52,-3.06,.81,.17,.19,alloy);
  }
  t.part(helmet);
  shell(local,[[22.44,0,1.04,1.68,2.47,.37],[23.18,0,.5,3.25,3.62,.52,carbon],
    [24.29,0,.48,4.41,4.24,1.18,black],[24.87,0,.43,4.49,4.38,1.28,slate],
    [25.26,0,.29,4.39,4.32,1.29,slate],[25.61,0,.11,4.16,4.09,1.27,pearl],
    [25.96,0,-.02,3.74,3.77,1.16,pearl],[26.24,0,-.18,3.14,3.34,1.06,pearl],
    [26.48,0,-.27,2.42,2.82,.89,pearl],[26.63,0,-.31,1.56,2.12,.71,pearl],
    [26.72,0,-.34,.78,1.14,.36,pearl],[26.74,0,-.34,.29,.43,.14,pearl]],pearl,7);
  for(const s of [-1,1]) {
    const plate=panels(local,s);
    brow(local,s);
    bearing(local,s*1.93,24.4,.32,s,.92);
    plate(slate,[[1.18,24.89,1.03],[2.48,24.02,.77],[3.36,26.59,-1.32],[2.17,25.66,-.87]],.28,.38);
    plate(scarlet,[[2.19,24.43,.94],[2.53,24.52,.62],[3.34,26.64,-.95]],.02,.08);
    plate(pearl,[[1.09,24.22,2.41],[2.29,24.88,1.32],[2.08,23.37,1.42],[1.03,22.65,2.42]],[1.69,23.85,2.37],.35);
    plate(black,[[0,23.18,3.21],[1.19,23.61,2.61],[2.14,24.72,2.03],[0,25.17,3.05]],[.69,24.42,3.11],.33);
    plate(aqua,[[.05,23.98,3.32],[.05,24.35,3.33],[2.04,24.79,2.21],[1.46,24.33,2.64]],.025,.08,true);
    plate(whiteHot,[[.25,24.17,3.38],[.28,24.31,3.37],[1.64,24.61,2.56]],.02,.04,true);
    light(.87*s,24.34,3.12,aqua,.92);
    plate(slate,[[.02,23.9,3.39],[1.18,23.63,2.85],[.62,22.57,2.84],[0,22.38,3.09]],[.57,23.18,3.23]);
    plate(pearl,[[0,23.79,3.56],[.62,23.38,3.26],[.25,22.48,3.19],[0,22.35,3.34]],.09);
    for(let j=0;j<2;j++) beam(.75*s,23.07+.2*j,3.01,1*s,23.24+.2*j,2.92,.08,black);
  }

}

// Keep the visor and running lights bright in profile. The high-gloss
// armour reveals its inlaid pattern as the camera rises. The ceramic
// fiducials on the legs stay matte in every pose.
export function metalFinish(x,y,z,normalY,lit,ceramic) {
  if(ceramic) return 0;
  if(lit || (y<10 && z>3.3 && Math.abs(x)<3.46)) return 7;
  if(y>12.97 || Math.abs(x)>2.35 || (z>3.3 && y<12)) return 6;
  return normalY<.55 ? 5 : 4;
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
  const x=flank*s,t=mount(world,0,-7.6,0,-1,1,-1);
  const {box,beam}=t;
  const plate=panels(t,s,x);
  t.part(flight(s<0?"portDrive":"starboardDrive",[s*5.88,21.07,-.28],[-x,3.9,0],.12,.19*s,PI));
  // Trunnion, split biceps and an exposed double elbow.
  spindle(t,[x-s*1.01,13.42,.08],[-s,0,0],[[0,1.35],[.91,1.29,slate],
    [1.26,1.23,steel],[2.39,1.11,carbon],[2.94,.91,gun]],14);
  shell(t,[[7.89,x,.32,2.79,3.26,.38],[8.44,x,.27,3.22,3.72,.48,gun],
    [9.68,x,.07,2.36,3.17,.52,carbon],[10.01,x,.06,2.89,3.27,.43,steel],
    [11.23,x,.01,3.25,3.8,.52,slate],[12.41,x,0,3.33,4.04,.52,carbon],
    [14.52,x,-.2,3.27,3.69,.58,gun]],iron);
  bearing(t,x+s*1.45,8.98,.42,s,1.15);
  bearing(t,x+s*1.51,13.22,-.01,s,1.46);
  for(const d of [-1,1]) {
    piston(t,[x+d*1.42,9.14,.41],[x+d*1.52,12.41,1.31],.29,d<0?crimson:gun);
    box(x+d*1.3,11.24,-1.96,.36,3.87,.43,steel);
  }
  plate(pearl,[[-1.36,12.58,1.41],[1.62,12.56,1.49],[1.42,10.14,1.48],
    [-.43,9.73,1.88],[-1.26,10.61,1.44]],[.42,11.05,2.49]);
  plate(slate,[[-1.34,11,1.84],[1.49,10.44,1.89],[1.36,9.88,1.63],[-1.11,10.4,1.62]],.1);
  for(let i=0;i<3;i++) beam(x+s*.27,11.7+i*.24,2.32,x+s*1.12,11.68+i*.24,2.03,.11,carbon);
  plate(carbon,[[-1.63,9.26,1.6],[1.51,9.61,1.74],[1.73,8.02,1.89],[-1.37,7.99,1.99]],.34);

  // Swept shoulder guards with a recessed line of running lights.
  t.part(flight(s<0?"portShell":"starboardShell",[5.46*s,23.83,.27],[-x,5.9,0],.04,-.22*s,PI));
  box(x,12.61,-1.19,3.44,2.43,1.99,carbon);
  shell(t,[[11.24,x,-.11,3.89,4.31,.61],[12.21,x,.01,4.18,4.94,.53,carbon],
    [13.34,x,.01,3.86,4.56,.81,slate],[14.41,x,-.13,3.07,3.69,.85,iron]],iron);
  pauldron(t,s);
  plate(black,[[-2,12.7,2.37],[1.92,12.73,2.59],[1.83,11.73,2.43],[-1.12,11.41,2.39]],.1);
  plate(aqua,[[-1.37,12.37,2.59],[1.48,12.42,2.79],[1.12,12.17,2.8]],.03,.04,true);
  t.light(x-.36*s,12.38,2.74,aqua,.8);
  for(let i=0;i<3;i++) {
    box(x+s*2.037,13.02+i*.38,-.17,.097,.24,2.88,black);
    box(x+s*2.09,13.1+i*.38,-.17,.051,.076,2.85,steel);
  }

  // Sabre-like forearm guard and an articulated, clenched manipulator.
  t.part(flight(s<0?"claw":"drill",[s<0?-7.81:6.68,s<0?14.47:15.51,s<0 ? .98 : 2.14],[-x,4.1,-5.1],
    s<0?-.23:-.72,s<0?-.27:.07,PI-s*.18));
  spindle(t,[x,10.03,5.1],[0,1,0],[[0,1.23],[.36,1.32,gun],[.49,1.47,iron],
    [.71,1.37,steel],[.87,1.39,scarlet],[1.03,1.59,black]],12);
  shell(t,[[10.77,x,5.1,2.86,3.41,.44],[11.28,x,4.87,3.51,3.43,.59,slate],
    [13.03,x,4.65,4.18,4.17,.84,carbon],[14.22,x,4.65,4.17,4.13,.86,gun],
    [14.91,x+.09*s,4.56,3.95,3.98,.91,gun],
    [15.43,x+.21*s,4.39,3.29,3.42,.41,carbon]],slate);
  gauntlet(t,s);
  for(const d of [-1,1]) {
    piston(t,[x+1.3*d,11.24,3.94],[x+1.53*d,14.74,3.91],.25);
    box(x+1.61*d,13.74,3.14,.33,3.25,.93,alloy);
    box(x+d*1.8,13.07,4.69,.39,2.86,3.64,seal);
    for(let k=0;k<5;k++)
      beam(x+d*2,11.97+k*.51,3.22,x+d*2,12.28+k*.51,5.84,.166,k===3 ? crimson : tungsten);
  }
  box(x,9.34,5.07,2.81,2.35,2.94,black);
  box(x+1.29*s,9.5,5.09,.59,1.96,3.14,slate);
  for(let k=0;k<4;k++) {
    const u=x+s*(k-1.5)*.7,y=8.61+.15*Math.abs(k-1.5);
    shell(t,[[y-.73,u,6.43,.52,.91,.1],[y-.62,u,6.52,.64,1.04,.12,iron],
      [y-.04,u,6.55,.64,1.09,.14,carbon],[y+.08,u,6.6,.62,1.13,.11,iron],
      [y+.58,u,6.57,.63,1.21,.13,gun],[y+.72,u,6.51,.56,1,.11,slate]],carbon,2);
    box(u,y-.56,5.49,.61,.61,2.29,iron);
    box(u,y+.33,7.21,.42,.16,.08,tungsten);
    box(u,y-.32,7.096,.38,.09,.11,steel);
  }
  beam(x-s*1.42,10.39,5.54,x-s*1.61,9.46,6.64,.96,gun);
  beam(x-s*1.61,9.46,6.64,x-s*.91,9.22,6.88,.8,carbon);
  vent(t,x,9.69,3.49,1.9,1.19,3,-1);
}

// Outboard engine nacelles lock into opposite corners of the base.
function powerUnit(world,s) {
  const x=flank*s,t=mount(world,0,-7.6,9.86,-1,1,-1);
  const {box,beam}=t;
  t.part(flight(s<0?"portPod":"starboardPod",
    [s*8.51,22.84,-2.73],[-x,4.12,4.76],-.18,-s*1.16,PI));
  const side=panels(t,s,x,11.72,5.1);
  shell(t,[[7.84,x,5.1,3.91,4.79,.49],[8.26,x,5.1,4.18,5.06,.44,carbon],
    [8.84,x,5.1,4.08,5.06,.52,scarlet],[10.15,x,5.1,4.18,5.03,.45,slate],
    [12.61,x,5.1,3.91,4.82,.51,carbon],[14.64,x,4.97,3.4,4.45,.55,gun],
    [15.48,x-.61*s,4.72,1.9,3.46,.33,slate]],gun);
  side(pearl,[[-2.03,-2.73,1.99],[-1.58,3.71,1.74],[.81,1.04,2.27],[.79,-2.21,2.53]],[-.86,.43,2.77]);
  side(scarlet,[[-1.61,3.71,1.99],[-1.33,1.29,2.81],[-.38,1.48,2.66]],.11);
  side(carbon,[[1.93,-2.31,2.06],[1.91,.81,2.02],[.78,2.19,2.24],[.46,-2.08,2.7]],.16);
  side(aqua,[[.78,-2.01,2.77],[.94,.56,2.6],[1.21,-1.89,2.68]],.035,.04,true);
  spindle(t,[x,8.51,5.1],[0,-1,0],[[0,1.79],[.3,1.88,gun],[.49,1.76,steel],[.64,1.6,black],
    [.72,1.3,cyan,true],[.59,1.11,slate],[.53,.85,black],[.51,0,iron]],16);
  for(let k=0;k<3;k++) {
    const y=10.2+k*1.64;
    vent(t,x,y,2.72,2.79,1.47,4,-1);
    box(x,y-.61,2.58,2.38,.13,.1,k===1?scarlet:steel);
  }
  for(let i=0;i<3;i++) {
    const y=11.24+i*.53;
    box(x+s*1.94,y,5.18,.13,.22,2.78,i===1 ? scarlet : black);
  }
  // Recessed bypass vanes on the outboard intake.
  box(x+s*.01,15.32,4.81,2.49,.21,2.92,carbon);
  for(let j=-2;j<=2;j++) box(x+s*.01,15.47,4.82+j*.51,2.03,.12,.15,alloy);
  for(const d of [-1,1]) beam(x+s*d*1.7,8.67,3.88,x+s*d*1.52,13.47,3.62,.26,alloy);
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
function tracks({box,beam,light,lathe}) {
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
    // Hydraulic jacks, lower tread and replaceable guards on the lift.
    for(const x of [3.2,5.38,7.62]) {
      lathe(s*x,7.82,[[-2.68,.49],[-2.27,.49,gun],[-2.06,.37,slate],
        [-1.28,.29,nickel],[-1.13,.43,black],[-.94,.43,steel],[-.89,0,gun]],8);
    }
    box(s*5.31,-1.01,8.02,6.05,.16,.27,steel);
    box(s*5.31,-.64,8.01,6.07,.62,.29,carbon);
    for(let i=0;i<7;i++) {
      const u=s*(2.86+.76*i);
      beam(u,-.89,8.18,u+s*.37,-.39,8.18,.26,0xd59831);
    }
    box(s*5.31,-.25,8.13,6.08,.12,.2,tungsten);
    for(const x of [2.75,7.84]) box(s*x,-.22,8.25,.49,.12,.07,gold,true);
    for(let i=0;i<6;i++) {
      box(s*8.26,-1.31,-6.46+2.47*i,.24,1.58,.36,gun);
      box(s*8.4,-1.07,-6.46+2.47*i,.19,.56,.41,steel);
    }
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
    if(i%7===0) {
      beam(15.51*x-.42*z,-2.51,15.51*z+.42*x,15.51*x+.42*z,-2.51,15.51*z-.42*x,.26,gold,true);
      light(15.51*x,-2.53,15.51*z,gold,1.01);
    }
    if(i%2===0) {
      beam(10*x,-2.53,10*z,14.14*x,-2.53,14.14*z,.09,tungsten);
      beam(15.91*x,-3.19,15.91*z,15.91*x,-2.8,15.91*z,.14,steel);
    }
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

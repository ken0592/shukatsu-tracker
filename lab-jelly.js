// A luminous shoal above submerged corals. Ring coordinates are shared at the
// scalloped margin so each radial stripe follows the curve of the bell.
const {sin,cos,PI,sqrt}=Math, tau=PI*2;
const ice=0xb8ffff, aqua=0x52ebff, pink=0xffa5ef, indigo=0x4748d0;

function medusa({point,quad,beam,light},x,y,z,size,tint,detail) {
  const n=detail ? 64 : 28, levels=detail ? 16 : 9;
  const at=(a,h,r)=>[x+size*r*sin(a),y+size*h,z+size*r*cos(a)];
  const vertex=(a,h,r)=>point(...at(a,h,r));
  const colors=[0x3432a7,0x4541d4,0x694ce4,0x7d63ee,0x736ffa,0x609bff,0x78daff,ice];
  const surface=(a,t)=>{
    const phi=t*1.68, ripple=cos(a*12);
    const r=7.18*sin(phi)*(1+t*.03*ripple);
    return [6.9*cos(phi)-.34*ripple*t**5,r];
  };
  let row;
  for(let k=0;k<=levels+3;k++) {
    const t=Math.min(k/levels,1), lip=Math.max(0,k-levels);
    const next=Array.from({length:n},(_,i)=>{
      const a=i*tau/n, [h,r]=surface(a,t);
      return vertex(a,h-lip*.19,r-[0,.04,.27,.54][lip]);
    });
    if(row) for(let i=0;i<n;i++) {
      const j=(i+1)%n, a=(i+.5)*tau/n;
      const base=colors[Math.floor((1-t)*7+.7)];
      const stripe=i%(detail ? 8 : 7)===0;
      const color=lip ? [0,tint,ice,indigo][lip] : stripe ? (detail ? aqua : tint) : base;
      const r=sin(t*1.68);
      quad(row[i],row[j],next[j],next[i],color,r*sin(a),cos(t*1.68),r*cos(a),stripe || !!lip);
    }
    row=next;
  }
  if(detail) {
    // Dotted bands of photophores below the crown and around the skirt.
    for(let i=0;i<32;i++) {
      const a=(i+.5)*tau/32;
      for(const t of [.54,.74,.93]) {
        const [h,r]=surface(a,t), w=.012+.025*(.5+.5*cos(i*4.36+t*12));
        const p=(dx,dy)=>vertex(a+dx*w,h+dy*w*r,r+.075);
        quad(p(0,1),p(1,0),p(0,-1),p(-1,0),i%4 ? ice : tint,0,1,0,true);
      }
      if(i%4===0) light(...at(a,-.82,7.46),tint,1.55);
    }
    light(x,y-2,z,aqua,5);
  } else if(size>.3) {
    for(let i=0;i<8;i++) light(...at(i*tau/8,-.82,7.46),tint,.79);
  }
  // Long fine threads curl outwards, shorter pleated ribbons trail from
  // the centre. The offset changes continuously along each strand.
  const count=detail ? 20 : 8;
  for(let i=0;i<count;i++) {
    const a=i*tau/count, ribbon=i%4===0, steps=detail ? 21 : 11;
    const length=(ribbon ? 12 : 7)+4.6*(.5+.5*sin(i*2.33));
    const pos=t=>{
      const angle=a+(.07+.24*t)*sin(10*t+a*3)+t*.33;
      const r=(ribbon ? 2.68 : 6.37)*(1-.25*sin(PI*t))+.54*sin(12*t+i);
      return at(angle,-.88-t*length,r);
    };
    let last=pos(0), edge;
    for(let k=0;k<=steps;k++) {
      const t=k/steps, v=pos(t);
      if(ribbon) {
        const f=a+16*t, w=(.68+.21*cos(35*t))*(1-t**3)*size;
        const p=s=>point(v[0]+s*w*sin(f),v[1],v[2]+s*w*cos(f));
        const pair=[p(-1),p(1)];
        if(edge) quad(...edge,pair[1],pair[0],i%8 ? 0x9772ff : 0xda76d9,
          cos(f),.24,-sin(f));
        edge=pair;
      }
      if(k) beam(...last,...v,size*(ribbon ? .18 : i%3 ? .063 : .13)*(1-.78*t),
        i%3===0 ? tint : i%3===1 ? aqua : 0x887fff,true);
      last=v;
    }
  }
}

export function buildJelly(tools) {
  const {point,quad,beam,light}=tools;
  // The animals drift through different currents. Their projected bells
  // overlap, while the water between them remains open at every elevation.
  const shoal=[
    [-2.0,17.7,-2.0,.64,pink,true],
    [ 3.9,13.5,-3.8,.45,aqua,false],
    [ 3.7, 9.5, 3.7,.48,0xff92c5,false],
    [-4.2, 6.8, 3.5,.44,0x97b5ff,false]
  ];
  for(const [x,y,z,size,tint,detail] of shoal) medusa(tools,x,y,z,size,tint,detail);

  // A broken, undercut reef occupies the remaining projection. Omit each
  // patch wholly beneath a bell; the resulting openings are genuine water
  // gaps, visible on the orbit. The edge of each bell is slightly scalloped,
  // so use its guaranteed inner radius when testing the four patch corners.
  const count=18, step=15.3/count;
  const coord=i=>-7.65+i*step;
  const height=(x,z)=>2.45+.66*sin(.79*x+.22*z)+.54*cos(.82*z-.26*x)+
    .48*sin(1.65*x-1.2*z)+.32*cos(2.9*z+.8*x);
  const covered=(i,j)=>shoal.some(([x,y,z,size])=>{
    const r=6.35*size;
    return [coord(i),coord(i+1)].every(u=>
      [coord(j),coord(j+1)].every(v=>(u-x)**2+(v-z)**2<r*r));
  });
  const gaps=Array.from({length:count},(_,j)=>
    Array.from({length:count},(_,i)=>covered(i,j)));
  const open=(i,j)=>i<0 || j<0 || i>=count || j>=count || gaps[j][i];
  const top=(x,z)=>point(x,height(x,z),z);
  const low=(x,z)=>point(x,height(x,z)-.95-.25*cos(x*1.2-z),z);
  for(let j=0;j<count;j++) for(let i=0;i<count;i++) {
    if(gaps[j][i]) continue;
    const x=coord(i),X=coord(i+1),z=coord(j),Z=coord(j+1);
    const mx=(x+X)/2,mz=(z+Z)/2;
    const nx=height(mx-.05,mz)-height(mx+.05,mz);
    const nz=height(mx,mz-.05)-height(mx,mz+.05);
    const len=Math.hypot(nx,.1,nz);
    const shade=.5+.5*sin(mx*1.11+mz*.73);
    const color=shade<.26 ? 0x263765 : shade<.59 ? 0x305887 : 0x36759a;
    quad(top(x,z),top(X,z),top(X,Z),top(x,Z),color,nx/len,.1/len,nz/len);
    if(open(i,j-1)) quad(low(x,z),low(X,z),top(X,z),top(x,z),0x234573,0,0,-1);
    if(open(i,j+1)) quad(low(x,Z),low(X,Z),top(X,Z),top(x,Z),0x234573,0,0,1);
    if(open(i-1,j)) quad(low(x,z),low(x,Z),top(x,Z),top(x,z),0x203b64,-1,0,0);
    if(open(i+1,j)) quad(low(X,z),low(X,Z),top(X,Z),top(X,z),0x203b64,1,0,0);
    // Small branching polyps on alternating shelves. Keep their reach
    // inside the footprint, and leave the crowns clear.
    if(i%3===1 && j%3===1 && Math.abs(mx)<6.6 && Math.abs(mz)<6.6) {
      const y=height(mx,mz), c=(i+j)%2 ? 0xea71bb : 0x69d9df;
      for(let k=-1;k<=1;k++) {
        const u=mx+k*.30, v=mz+.13*sin(i+j+k), h=y+.46+.18*cos(i*2+k*4);
        beam(mx,y-.05,mz,u,h,v,.105,c);
        beam(u,h,v,u+k*.08,h+.18,v+.07,.065,0xffa9de,true);
      }
      light(mx,y+.47,mz,c,.64);
    }
  }
}

export function coralLagoon(tools) {
  const {lathe,light,beam,point,quad}=tools;
  // Uneven shelves of dark basalt and branching sea fans frame the shoal.
  lathe(0,0,[[-3.24,16.77],[-2.86,16.9,0x0c1c46],[-1.38,15.87,0x182557],
    [-.28,13.47,0x183163],[-.2,10.2,0x114268],[-.2,0,0x0b2c50]],48);
  for(let i=0;i<36;i++) {
    const a=i*tau/36, x=sin(a), z=cos(a);
    const d=13.94+sin(4*i)*.73, h=.47+1.14*(.5+.5*cos(15*i));
    const r=1.52+.5*sin(4.5*i);
    lathe(d*x,d*z,[[-2.94,r*1.48],[-1.26,r*1.33,0x16204c],
      [h*.42,r,i%2 ? 0x224879 : 0x1b305d],[h,r*.68,0x286086],[h+.18,0,0x2e6792]],7);
    if(i%3===0) {
      // Ruffled plates of overlapping lavender and blue coral.
      for(let j=0;j<4;j++) {
        const b=a+j*2.43, X=d*x+cos(b)*.93,Z=d*z+sin(b)*.93,y=h-.32+j*.26;
        const s=1.01-.105*j;
        lathe(X,Z,[[y,.13],[y+.36,s,0x374389],[y+.45,s*1.06,0x9771e2],
          [y+.49,s*.94,0xffbaf7,true],[y+.55,0,0x734dbc]],9);
      }
    } else if(i%3===1) {
      const tint=i%2 ? 0xff657e : 0xf49559;
      // Antler-like gorgonian fronds growing in a plane tangent to the reef.
      const p=(u,v)=>[d*x+u*z,h+v,d*z-u*x];
      for(const k of [-2,-1,0,1,2]) {
        const w=k*.49, v=(2.55-.25*Math.abs(k))*(1+.29*cos(7*i+k));
        beam(...p(0,-.16),...p(w,v*.56),.19,0xab3862);
        beam(...p(w,v*.56),...p(w*1.32,v),.13,tint,true);
        for(const sign of [-1,1]) {
          const u=w*1.32+sign*.24;
          beam(...p(w*1.18,v*.82),...p(u,v+.16*sign),.085,tint,true);
          beam(...p(u,v+.16*sign),...p(u,v+.28+.16*sign),.077,0xffc78f,true);
        }
      }
      light(x*d,h+1.85,z*d,tint,1.14);
    } else {
      for(let k=0;k<7;k++) {
        const u=sin(k*4.15), end=h+1.2+.96*cos(k*3.65+i);
        const tip=(x1,y)=>point(d*x+z*x1,y,d*z-x*x1);
        const lo=tip(u*.74-.13,h),hi=tip(u*.74+.13,h),mid=tip(u,end);
        quad(lo,hi,mid,mid,k%2 ? 0x08a6ae : 0x126f97,x,.14,z);
      }
      light(d*x,h+1,d*z,aqua,.9);
    }
  }
  for(let i=0;i<5;i++) {
    const a=i*2.4-1.54,r=13.9+i%2*3;
    const x=r*sin(a),z=r*cos(a),y=9+i*2.58,size=.13+.015*i;
    medusa(tools,x,y,z,size,i%2 ? aqua : pink,false);
    light(x,y,z,aqua,2.8);
  }
}

// An ice lagoon under the aurora. Ring coordinates are shared at the
// scalloped margin so each radial stripe follows the curve of the bell.
const {sin,cos,PI,sqrt}=Math, tau=PI*2;
const ice=0xb8ffff, aqua=0x52ebff, pink=0xffa5ef, indigo=0x4748d0;

function medusa({point,quad,beam,light},x,y,z,size,tint,detail) {
  const n=detail ? 96 : 32, levels=detail ? 19 : 8;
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
      const stripe=detail && i%8===0;
      const color=lip ? [0,tint,ice,indigo][lip] : stripe ? aqua : base;
      const r=sin(t*1.68);
      quad(row[i],row[j],next[j],next[i],color,r*sin(a),cos(t*1.68),r*cos(a),stripe || !!lip);
    }
    row=next;
  }
  if(detail) {
    // Dotted bands of photophores below the crown and around the skirt.
    for(let i=0;i<48;i++) {
      const a=(i+.5)*tau/48;
      for(const t of [.54,.74,.93]) {
        const [h,r]=surface(a,t), w=.012+.025*(.5+.5*cos(i*4.36+t*12));
        const p=(dx,dy)=>vertex(a+dx*w,h+dy*w*r,r+.075);
        quad(p(0,1),p(1,0),p(0,-1),p(-1,0),i%4 ? ice : tint,0,1,0,true);
      }
      if(i%4===0) light(...at(a,-.82,7.46),tint,1.55);
    }
    light(x,y-2,z,aqua,5);
  }
  // Long fine threads curl outwards, shorter pleated ribbons trail from
  // the centre. The offset changes continuously along each strand.
  const count=detail ? 32 : 12;
  for(let i=0;i<count;i++) {
    const a=i*tau/count, ribbon=i%4===0, steps=detail ? 34 : 10;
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
  // A ring of ice around a pool. Only the corners missing from the bell
  // need support, so there is no second QR on the water below the animal.
  const {point,quad}=tools;
  const bank=(a,inside)=>{
    const x=sin(a),z=cos(a),r=inside ? 6.85 : 7.65/Math.max(Math.abs(x),Math.abs(z));
    return point(r*x,.04,r*z);
  };
  for(let i=0;i<64;i++) {
    const a=i*tau/64,b=(i+1)*tau/64;
    quad(bank(a,true),bank(b,true),bank(b,false),bank(a,false),0x2e679b,0,1,0);
  }
  medusa(tools,0,18.1,0,1,pink,true);
}

export function iceLagoon(tools) {
  const {lathe,light}=tools;
  lathe(0,0,[[-3.14,16.2],[-1.3,16.5,0x183b72],[-.36,16.3,0x276691],
    [-.23,16,aqua,true],[-.21,15.1,0x4290c8],[-.2,0,0x123565]],48);
  for(let i=0;i<32;i++) {
    const a=i*tau/32, r=13.45+1.4*sin(i*4.89);
    const x=r*sin(a), z=r*cos(a), h=.62+3.53*(.5+.5*sin(9*i))**2;
    const s=.46+sqrt(h)*.57;
    lathe(x,z,[[-.32,s],[h*.45,.73*s,0x3681c7],[h*.7,.55*s,0x7dd2ff],[h,0,ice]],5);
    if(i%2===0) light(x,h*.79,z,0x63cdff,1.75);
  }
  for(let i=0;i<5;i++) {
    const a=i*2.4-1.54,r=13.9+i%2*3;
    const x=r*sin(a),z=r*cos(a),y=9+i*2.58,size=.13+.015*i;
    medusa(tools,x,y,z,size,i%2 ? aqua : pink,false);
    light(x,y,z,aqua,2.8);
  }
}

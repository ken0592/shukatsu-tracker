// A moon jelly in local 3-D coordinates. Distances are in bell radii;
// y increases down the animal, z points towards the observer. All its
// features use the same camera, including the trailing edges of the arms.
const {sin, cos, sqrt, PI} = Math;
const TAU = 2*PI;
const fract = n => n-Math.floor(n);
const seed = i => fract(sin(97.33*i+17.432)*19499.78);
const blue = "#5bbcff", ice = "#adffff", lilac = "#be94ff";
const samples = Array.from({length: 640}, (_,i) =>
  [TAU*seed(i), Math.acos(1-seed(i+773)*.998), seed(i+1511)]);

export function drawJellyfish(ctx, { x, y, radius, pitch, yaw, roll, time, juvenile = false }) {
  const phase = time*1.84;
  // The bell contracts quickly, then opens slowly. The marginal ring lags
  // behind its apex; each arm receives the same impulse after a short delay.
  const beat = lag => (.5+.5*cos(phase-lag-.42*sin(phase-lag)))**2;
  const contraction = beat(.2);
  const breadth = 1-.117*contraction;
  const height = .64+.118*beat(-.48);
  const depth = sin(pitch), side = cos(pitch);
  const spin = yaw+.066*sin(time*.63);
  const resolution = juvenile ? 48 : 128;
  // Drawing units are bell radii, including inside the tank's cached panes.
  const thickness = juvenile ? .007 : .0026;
  const ink = ctx.globalAlpha;
  const V = (x,y,z) => [x,side*y + depth*z];
  const polar = (a,r,h) => V(r*cos(a),h,r*sin(a));
  // Sixteen shallow lobes and finer ripples along the margin.
  function shell(a, theta, extra = 0) {
    const s = sin(theta), c = cos(theta), edge = s**8;
    const folds = cos((a-spin)*16 + .5*sin(a*4-phase*.62));
    const flutter = .013*sin(5*a+phase)+.019*sin(a*3-phase*.7);
    const r = breadth*s*(1+edge*(.017*folds+flutter) + .013*c*cos(8*(a-spin))) + extra;
    const h = -height*c + edge*(.024*folds + .022*sin(a*8+phase*.8) + flutter);
    return polar(a,r,h);
  }
  function points(n, fn) {
    const path = [];
    for (let i=0; i<=n; i++) path.push(fn(i/n,i));
    return path;
  }
  function trace(path, close) {
    ctx.beginPath(); ctx.moveTo(...path[0]);
    for (let i=1; i<path.length; i++) ctx.lineTo(...path[i]);
    if (close) ctx.closePath();
  }
  function stroke(path, color, width, alpha) {
    ctx.lineWidth = Math.max(width,thickness);
    ctx.globalAlpha = ink*alpha;
    ctx.strokeStyle = color;
    if (path) trace(path);
    ctx.stroke();
  }
  function fill(path, color, alpha) {
    ctx.globalAlpha = ink*alpha;
    ctx.fillStyle = color;
    if (path) trace(path,true);
    ctx.fill();
  }
  function gradient(x,y,r,stops) {
    const grad = ctx.createRadialGradient(x,y,0,x,y,r);
    for (const [offset,color] of stops) grad.addColorStop(offset,color);
    return grad;
  }
  function glow(p,r,c,alpha) {
    ctx.globalAlpha = ink*alpha;
    const [x,y] = p;
    ctx.fillStyle = gradient(x,y,r,[[0,c],[.32,c+"6b"],[1,c+"00"]]);
    ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  function pearl(p,r,c,alpha) {
    ctx.beginPath(); ctx.arc(...p,r,0,TAU);
    fill(null,c,alpha);
  }
  function ribbon(path,c,a,w=1) {
    stroke(path,c,.048*w,.075*a);
    stroke(null,c,.016*w,.28*a);
    stroke(null,"#d6feff",.004*w,.78*a);
  }
  ctx.save();
  ctx.translate(x,y); ctx.rotate(roll); ctx.scale(radius,radius);
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.globalCompositeOperation = "lighter";
  const rim = PI*.529;

  // Fine marginal tentacles. The position of the base is shared with
  // the rim, while the tips are displaced by the previous pulse.
  const count = juvenile ? 34 : 112;
  for (let k=0;k<count;k++) {
    const f=seed(k*3), a=TAU*(k+.21*f)/count + spin;
    const length=.16+.37*seed(k+203)**2 + (k%14===2 ? .43 : 0);
    const trail = points(juvenile ? 6 : 14, u=>{
      const t=phase-u*1.8;
      const p=shell(a,rim);
      const r=u*(.06-.14*beat(u*1.8)+.048*sin(t+a*7)-.09*u);
      return [
        p[0]+r*cos(a)+u*(.055*sin(t+a*2)+.09*u)+.012*sin(u*10+a*5)*u,
        p[1]+side*length*u*(1+.06*cos(t+f*TAU))+depth*r*sin(a)
      ];
    });
    const power = (.14+.45*f)*(.67+.3*sin(a))*side;
    stroke(trail, k%4===0 ? lilac : ice, .0027, power);
    if(k%4===1) pearl(trail.at(-1),.005,ice,power);
  }
  // A fourfold set of folded oral arms. Each is a ruffled sheet between
  // a central rib and a winding outer edge, with light caught in the folds.
  const order = [0,1,2,3].sort((a,b)=>sin(spin+a*PI/2)-sin(spin+b*PI/2));
  for (const k of order) {
    const a = spin + k*PI/2 + .36;
    const length = [1.04,1.39,1.23,1.05][k];
    const steps = juvenile ? 24 : 88;
    const alpha = (.7+.23*sin(a))*(1-depth**4);
    const arm = (u,v)=>{
      const wave=phase-3.8*u;
      const turn=a+u*2+.35*sin(wave+a);
      const tilt=turn+6*u+1.3*sin(wave);
      const flare = (.06+.16*sin(PI*u)**.6)*(1-.71*u**5);
      const frill=sin(48*u+1.7*sin(19*u+a)+a*6+.8*wave);
      const reach=(.105+.21*u+.079*sin(wave+a*2))*(1-.14*beat(3*u));
      const r=flare*v*(1+.23*frill+.09*cos(u*103+wave));
      return V(
        reach*cos(turn)+r*cos(tilt)+u*(.21+.17*sin(wave*.6)),
        -.31+u*length*(1+.08*sin(wave+a))+.043*v*frill,
        reach*sin(turn)+r*sin(tilt)+.09*u*sin(wave)
      );
    };
    const rib=points(steps,u=>arm(u,0));
    stroke(rib,blue,.078,.13*alpha);
    stroke(null,ice,.006,.6*alpha);
    for (const dir of [-1,1]) {
      const edge=points(steps,u=>arm(u,dir));
      fill([...rib,...edge.slice().reverse()],dir===1?"#5fd5ff":"#8b67ff",.23*alpha);
      ribbon(edge,k%2 ? lilac : ice,alpha*.84,.72);
      if(!juvenile) {
        for (let i=1;i<=steps;i+=2) {
          const j=Math.max(0,i-2);
          fill([rib[j],edge[j],edge[i],rib[i]],i%8===1 ? ice : lilac,(.04+.18*seed(i+k))*alpha);
        }
        for (const v of [.32,.72]) stroke(points(steps,u=>arm(u,dir*v)),ice,.002,.38*alpha);
      }
    }
  }

  // The silhouette is the upper envelope of the half ellipsoid plus
  // the front half of the margin. Its outline becomes a circle overhead.
  const rise = Math.hypot(breadth*depth,height*side);
  const crown = points(resolution,u=>[-breadth*cos(u*PI),-rise*sin(u*PI)]);
  const border = points(resolution*2,u=>shell(TAU*u,rim));
  const outline = [...crown,...border.slice(0,resolution+1)];
  const membrane=gradient(-.04,-rise*.4,1.12,[
    [0,"#183f9c"],[.34,"#244ac0"],[.65,"#167eb6"],[.86,"#2a5dcd"],[1,"#2159c6"]
  ]);
  fill(outline,membrane,.41);
  glow([-.28,-rise*.5],.65,"#187ace",.23);
  glow([.32,-rise*.36],.82,"#624be9",.19);
  // Transmitted light and caustics collected by the curved upper surface.
  ctx.save(); trace(outline,true); ctx.clip();
  ctx.scale(breadth,rise);
  const edgeLight = gradient(0,0,1.02,[
    [0,"#22234800"],[.73,"#1a9fd007"],[.86,"#298ad130"],
    [.956,"#36befb61"],[.988,"#92f7ffbc"],[1,"#2173da2c"]
  ]);
  ctx.globalAlpha=ink*.9;ctx.fillStyle=edgeLight;ctx.fillRect(-1.1,-1.05,2.2,2.1);
  glow([-.53,-.68],.43,"#47e8ff",.38);
  glow([.54,-.53],.53,"#9871ff",.32);
  ctx.restore();

  // Branching canals follow meridians on the curved bell. Fine capillaries
  // split toward the skirt instead of crossing the four central organs.
  for(let k=0;k<16;k++) {
    const a=spin+TAU*k/16;
    const main = (u,branch=0)=>{
      const theta=.4+u*(rim-.4);
      return shell(a + branch + .021*sin(u*11+k+phase*.2)+.024*cos(6*u-2*k),theta);
    };
    const path=points(22,u=>main(u));
    stroke(path,k%2 ? blue : ice,.013,k%2 ? .11 : .17);
    stroke(null,ice,.0028,k%2 ? .26 : .5);
    if (juvenile) continue;
    for (const dir of [-1,1]) {
      for (let j=0;j<3;j++) {
        const start=.12+j*.23+.13*seed(8*k+j);
        const end=dir*(.176-j*.041);
        const f=(u,extra=0)=>main(start+(1-start)*u,end*(1-(1-u)**3)+extra+.009*u*sin(17*u+a*4));
        stroke(points(14,u=>f(u)),k%2 ? lilac : ice,.0021,.23);
        if (j===0) for (const s of [-1,1]) {
          stroke(points(10,u=>f(.5+u*.5,u*s*.027)),ice,.002,.18);
        }
      }
    }
  }
  // The four curved horseshoes under the bell can also be seen through
  // the centre in plan view, which makes the animal recognisable while turning.
  const warm = juvenile ? "#fff39e" : "#ff9cc8";
  for (let k=0;k<4;k++) {
    const a=spin+PI*(k/2+.25), da=cos(a), db=sin(a);
    const ring=(t,offset=0)=>{
      const theta=(t-.5)*PI*1.62;
      const r=.256+.17*cos(theta)+offset*cos(theta);
      const v=(.163+offset)*sin(theta);
      return V(da*r-db*v,-height+.08+.63*r*r+.016*cos(3*theta+phase),db*r+da*v);
    };
    const path=points(40,t=>ring(t));
    const center=polar(a,.29,-height+.14);
    glow(center,.3,"#ad51d4",.38);
    stroke(path,"#ff6dc1",.105,.17);
    stroke(null,warm,.031,.37);
    stroke(null,"#ffe5f5",.009,.53);
    for(const d of [-.024,.024]) stroke(points(30,t=>ring(t,d)),lilac,.006,.7);
    if(!juvenile) for(let i=0;i<32;i++) {
      const t=(i+.5)/32;
      stroke([ring(t,-.016),ring(t+.011,.019)],"#fff6ff",.005,.33);
    }
  }
  glow(polar(0,0,-height+.03),.16,ice,.39);
  // Microstructure caught by raking light.
  if(!juvenile) for(const [a,theta,q] of samples) {
    const p=shell(a+spin,theta);
    pearl(p,.0016+q**5*.005, q<.78?ice:"#fff3ff",.15+q*.57);
    if(q>.954) glow(p,.04,blue,.34);
  }
  // Scalloped rim seen through the transparent dome. Offset each ring
  // along the bell surface rather than translating it in screen space.
  for (const [t,alpha] of [[1.29,.24],[1.42,.43],[1.51,.3],[1.6,.6]]) {
    stroke(points(resolution*2,u=>shell(TAU*u,t)), t>1.4 ? ice : blue,.004,alpha);
  }
  ribbon(border.slice(resolution),lilac,.55);
  ribbon(border.slice(0,resolution+1),ice,.96);
  for(let i=0;i<(juvenile?32:144);i++){
    const a=spin+i*TAU/(juvenile?32:144);
    const p=shell(a,rim);
    const power=.66+.32*sin(a+depth);
    pearl(p,i%9 ? .004 : .012,ice,power);
    if(i%9===0) glow(p,.082,"#48e3ff",power*.68);
    if(!juvenile && i%3===0) {
      stroke(points(6,u=>shell(a+.016*sin(u*4),1.31+u*(rim-1.31))),ice,.003,.4);
    }
  }
  // Broken arcs of grazing light, brighter on the moon-facing side.
  ribbon(crown.slice(7,Math.floor(resolution*.68)),ice,.76,.74);
  for(const [start,end,r,d] of [[.12,.36,.975,.62],[.185,.29,.94,.45],[.62,.89,.986,.32]]) {
    stroke(points(26,u=>{
      const a=PI*(start+(end-start)*u);
      return [-r*breadth*cos(a),-r*rise*sin(a)];
    }),ice,.008,d);
  }
  ctx.restore();
}

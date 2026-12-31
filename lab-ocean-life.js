// Fish and suspended particles live on a cylinder around the lagoon. Keeping
// their azimuth in world space lets the camera orbit without a seam.
const {sin,PI,max,min,sqrt}=Math;
const tau=2*PI;
const clamp=x=>max(0,min(1,x));
const ease=x=>{ const t=clamp(x); return t*t*(3-2*t); };
const wrap=a=>a-tau*Math.floor((a+PI)/tau);
function randomAt(n) {
  let x=Math.imul(n+1,0x45d9f3b);
  x=Math.imul(x^(x>>>16),0x45d9f3b);
  return ((x^(x>>>16))>>>0)/4294967296;
}

// A slender, fork-tailed silhouette with a lit dorsal edge and a darker
// underside. Draw in local coordinates so tails can flex independently.
function fish(ctx,x,y,length,heading,phase,alpha,glint) {
  const tail=sin(phase)*.09;
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(heading*length,length);
  ctx.globalAlpha=alpha;
  ctx.fillStyle="#72b9ce";
  ctx.beginPath();
  ctx.moveTo(-.25,0);
  ctx.lineTo(-.54,-.19+tail);
  ctx.lineTo(-.46,tail);
  ctx.lineTo(-.55,.17+tail);
  ctx.lineTo(-.24,.055);
  ctx.closePath();ctx.fill();
  ctx.fillStyle="#a6dfdf";
  ctx.beginPath();
  ctx.moveTo(-.19,-.065);
  ctx.lineTo(-.06,-.19);
  ctx.lineTo(.075,-.1);
  ctx.closePath();ctx.fill();
  ctx.fillStyle=glint ? "#b6ebea" : "#83c2d6";
  ctx.beginPath();
  ctx.moveTo(-.31,0);
  ctx.quadraticCurveTo(.03,-.26,.32,-.11);
  ctx.quadraticCurveTo(.45,-.06,.48,0);
  ctx.quadraticCurveTo(.17,.24,-.08,.11);
  ctx.quadraticCurveTo(-.22,.07,-.31,0);
  ctx.fill();
  ctx.fillStyle="#428aaf";
  ctx.beginPath();
  ctx.moveTo(-.3,.013);
  ctx.quadraticCurveTo(.09,.09,.47,0);
  ctx.quadraticCurveTo(.15,.23,-.1,.11);
  ctx.closePath();ctx.fill();
  if(glint) {
    ctx.fillStyle="#d6f6eb";
    ctx.beginPath();
    ctx.ellipse(.04,-.075,.20,.022,0,0,tau);ctx.fill();
    ctx.fillStyle="#194462";
    ctx.beginPath();ctx.arc(.34,-.035,.035,0,tau);ctx.fill();
  }
  ctx.restore();
}

export function paintOceanLife(ctx,view,time,horizon,period) {
  const {w,h,s,c,t}=view;
  const visibility=1-ease(t/.27);
  if(visibility<=0) return;
  const yaw=Math.atan2(s,c)-view.facing;
  // Match the angular scale of the surrounding panoramic plates.
  const radius=period/tau, middle=w/2;
  const project=a=>middle+wrap(a+yaw)*radius;
  ctx.save();
  // A few motes are tied to azimuth and depth, so rotation is continuous.
  ctx.fillStyle="#9ce9ed";
  for(let i=0;i<74;i++) {
    const depth=randomAt(i*5+1);
    const angle=tau*randomAt(i*5+2)+time*(.004+depth*.007);
    const x=project(angle);
    if(x<0 || x>w) continue;
    const y=horizon-h*(.14+.68*randomAt(i*5+3))+
      h*.009*sin(time*.43+i*1.8);
    if(y<0 || y>h) continue;
    const r=h*(.00065+.00125*depth);
    ctx.globalAlpha=visibility*(.10+.20*depth)*(.77+.23*sin(time*.7+i));
    ctx.fillRect(x,y,max(.65,r),max(.65,r));
  }
  function school(base,count,seed,far) {
    // The group follows a slow curved path. Local offsets describe a tapered
    // shoal, with a travelling wave that is shared by neighbouring fish.
    const direction=far ? -1 : 1;
    const headingAngle=base+direction*time*.021+.13*sin(time*.17+seed);
    for(let i=0;i<count;i++) {
      const k=seed+i*7;
      const u=2*randomAt(k)-1;
      const spread=sqrt(max(0,1-u*u));
      const v=(2*randomAt(k+1)-1)*spread;
      const d=randomAt(k+2);
      const angle=headingAngle+u*(far ? .25 : .31)+
        .018*sin(time*.65+u*5+seed);
      const x=project(angle);
      const length=h*(far ? .008+.006*d : .016+.013*d);
      if(x < -length || x>w+length) continue;
      const y=horizon-h*(far ? .49 : .30)+h*(v*(far ? .045 : .073)+
        .019*sin(time*.5+u*4+seed));
      if(y < -length || y>h+length) continue;
      // The glint rises as the school banks, varying with each fish's depth.
      const bank=sin(time*.91+u*2+seed);
      const opacity=visibility*(far ? .35 : .65)*(.61+.39*d);
      fish(ctx,x,y,length,direction,time*(5+d*2)+i*1.7,opacity,bank>.28);
    }
  }
  school(.48,38,103,false);
  school(PI+.62,20,571,true);
  ctx.restore();
}

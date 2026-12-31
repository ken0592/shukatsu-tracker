// A tidal observatory on the old copper quay. All elevations are built in
// world coordinates so the same masonry is visible throughout the orbit.
const stone=0x9b7858, lightStone=0xcda77a, edge=0x624b40;
const brick=0x894338, mortar=0x61372e, copper=0x318b78, patina=0x56aa91;
const dark=0x162637, gold=0xe5ae55, pale=0xffe5a0, glass=0x245875;

// u is horizontal on a facade and d points out of that facade.
function facade(a) {
  const x=Math.sin(a), z=Math.cos(a);
  return (u,y,d)=>[z*u+x*d,y,-x*u+z*d];
}

function faceTools(tools,a) {
  const p=facade(a), {box,beam,point,quad}=tools;
  const block=(u,y,d,w,h,t,c,lit=false)=>{
    const [x,Y,z]=p(u,y,d);
    // Facades always lie along one of the cardinal axes.
    const across=Math.abs(Math.cos(a))>.5;
    box(x,Y,z,across?w:t,h,across?t:w,c,lit);
  };
  const rod=(u,y,d,U,Y,D,r,c,lit=false)=>beam(...p(u,y,d),...p(U,Y,D),r,c,lit);
  const poly=(coords,d,c,lit=false)=>{
    const ids=coords.map(([u,y])=>point(...p(u,y,d)));
    const nx=Math.sin(a), nz=Math.cos(a);
    if(ids.length===4) {
      quad(ids[0],ids[1],ids[2],ids[3],c,nx,0,nz,lit);
      return;
    }
    for(let i=1;i<ids.length-1;i++) quad(ids[0],ids[i],ids[i+1],ids[i+1],c,nx,0,nz,lit);
  };
  const line=(u,y,U,Y,d,w,c,lit=false)=>{
    const len=Math.hypot(U-u,Y-y), dx=(Y-y)*w/(2*len), dy=-(U-u)*w/(2*len);
    poly([[u-dx,y-dy],[U-dx,Y-dy],[U+dx,Y+dy],[u+dx,y+dy]],d,c,lit);
  };
  const ring=(u,y,d,inner,outer,c,lit=false,n=32)=>{
    for(let i=0;i<n;i++){
      const t=i*2*Math.PI/n, s=(i+1)*2*Math.PI/n;
      const at=(ang,r)=>[u+Math.sin(ang)*r,y+Math.cos(ang)*r];
      poly([at(t,inner),at(t,outer),at(s,outer),at(s,inner)],d,c,lit);
    }
  };
  return {p,block,rod,poly,ring,line};
}

function dial(tools,a) {
  const {block,poly,ring,line}=faceTools(tools,a);
  const y=22.15, d=3.54;
  block(0,y,d-.12,5.96,5.96,.28,edge);
  block(0,y,d+.04,5.64,5.64,.16,lightStone);
  ring(0,y,d+.14,0,2.67,dark);
  ring(0,y,d+.19,2.49,2.68,gold);
  ring(0,y,d+.22,2.38,2.45,pale,true);
  ring(0,y,d+.23,1.77,1.82,gold);
  // Roman numerals are cut from small straight brass strokes.
  const glyphs=["XII","I","II","III","IV","V","VI","VII","VIII","IX","X","XI"];
  for(let i=0;i<12;i++){
    const ang=i*Math.PI/6, u=1.99*Math.sin(ang), v=y+1.99*Math.cos(ang);
    const glyph=glyphs[i], width=.16;
    for(let j=0;j<glyph.length;j++){
      const x=u+(j-(glyph.length-1)/2)*width, c=glyph[j];
      if(c==="I") line(x,v-.19,x,v+.19,d+.27,.058,pale,true);
      if(c==="V"){
        line(x-.07,v+.18,x,v-.18,d+.27,.05,pale,true);
        line(x,v-.18,x+.07,v+.18,d+.27,.05,pale,true);
      }
      if(c==="X"){
        line(x-.07,v-.18,x+.07,v+.18,d+.27,.05,pale,true);
        line(x-.07,v+.18,x+.07,v-.18,d+.27,.05,pale,true);
      }
    }
  }
  for(let i=0;i<60;i++){
    const t=i*Math.PI/30, x=Math.sin(t), z=Math.cos(t);
    line(x*2.23,y+z*2.23,x*2.32,y+z*2.32,d+.27,.044,gold,true);
  }
  // Hands are tapered brass silhouettes, with an open circle at the tip.
  for(const [ang,len,w] of [[-.99,1.43,.17],[1.18,1.77,.115]]){
    const s=Math.sin(ang), c=Math.cos(ang);
    const at=(r,t)=>[s*r+c*t,y+c*r-s*t];
    poly([at(-.34,0),at(.2,-w),at(len*.74,-w*.55),at(len,0),
      at(len*.74,w*.55),at(.2,w)],d+.34,pale,true);
  }
  ring(0,y,d+.38,0,.22,gold,true,20);
  ring(0,y,d+.4,0,.095,glass,true,16);
}

function gear(tools,a,u,y,d,r) {
  const {poly,ring}=faceTools(tools,a);
  ring(u,y,d,0,r*.93,dark,false,16);
  ring(u,y,d+.02,r*.68,r*.83,gold,false,16);
  ring(u,y,d+.03,0,r*.18,gold,false,12);
  for(let k=0;k<8;k++){
    const ang=k*Math.PI/4, s=Math.sin(ang), c=Math.cos(ang);
    const at=(r,t)=>[u+s*r+c*t,y+c*r-s*t];
    poly([at(r*.18,-r*.04),at(r*.73,-r*.07),at(r*.73,r*.07),at(r*.18,r*.04)],d+.05,gold);
    poly([at(r*.81,-r*.09),at(r,-r*.09),at(r,r*.09),at(r*.81,r*.09)],d+.05,gold);
  }
}

export function buildClock(tools) {
  const {box,beam,lathe,light}=tools;
  // The four terraces are cut stone and brick, with pronounced cornices.
  box(0,0,0,15.3,.5,15.3,edge);
  box(0,.38,0,12.9,.45,12.9,lightStone);
  box(0,1.03,0,11.9,.86,11.9,stone);
  box(0,1.55,0,11.3,.24,11.3,gold);
  box(0,6.6,0,10.6,9.8,10.6,brick);
  box(0,11.45,0,11.1,.38,11.1,edge);
  box(0,11.78,0,11.5,.28,11.5,lightStone);
  box(0,12.07,0,11.8,.26,11.8,copper);
  box(0,15.38,0,8.8,6.4,8.8,stone);
  box(0,18.66,0,9.4,.34,9.4,edge);
  box(0,18.95,0,9.7,.28,9.7,lightStone);
  box(0,22.04,0,6.85,5.95,6.85,brick);
  box(0,25.11,0,7.6,.34,7.6,gold);
  box(0,25.4,0,8,.25,8,copper);
  // Stepped copper roof with visible vertical bands and panel seams.
  for(let i=0;i<9;i++){
    const w=7.75-i*.63, y=25.63+i*.58;
    box(0,y,0,w,.59,w,i%3===0?patina:copper);
    if(i<8) box(0,y+.23,0,w+.06,.075,w+.06,edge);
  }
  box(0,30.96,0,2.22,.34,2.22,gold);
  box(0,31.38,0,1.54,.55,1.54,dark);
  lathe(0,0,[[31.64,.55],[31.84,.63,gold],[32.2,.43,copper],[32.56,.2,gold],
    [32.9,.12,gold],[33.15,0,pale,true]],20);
  light(0,32.85,0,0xffc76a,.7);
  for(let k=0;k<4;k++){
    const a=k*Math.PI/2, f=faceTools(tools,a);
    const {block,rod,poly,line}=f;
    // Brick courses alternate their joints, with little inset masonry blocks.
    for(let row=0;row<18;row++){
      const y=2.1+row*.49;
      line(-5.29,y,5.29,y,5.33,.037,mortar);
      for(let j=-4;j<=4;j++){
        const u=j*1.14+(row%2?.56:0);
        if(Math.abs(u)<5.1) line(u,y+.01,u,y+.47,5.34,.043,mortar);
      }
    }
    // Three tall arched windows have warm panes and stone tracery.
    for(const u of [-3.38,0,3.38]){
      const arch=(w,bottom,spring,top,d,c,lit=false)=>{
        const pts=[[u-w,bottom],[u+w,bottom],[u+w,spring]];
        for(let j=1;j<=14;j++){
          const t=j*Math.PI/14;
          pts.push([u+w*Math.cos(t),spring+(top-spring)*Math.sin(t)]);
        }
        poly(pts,d,c,lit);
      };
      arch(1.18,2.45,7.7,9.45,5.4,lightStone);
      arch(.94,2.7,7.65,9.06,5.44,dark);
      arch(.78,2.95,7.55,8.8,5.47,0x8c572c);
      arch(.64,3.12,7.45,8.52,5.5,0xffba59,true);
      rod(u,3.1,5.55,u,8.44,5.55,.11,edge);
      for(const y of [4.45,5.86,7.35]) rod(u-.69,y,5.55,u+.69,y,5.55,.12,edge);
      block(u,2.52,5.51,2.54,.24,.45,lightStone);
    }
    // Corner pilasters and their alternating quoin blocks.
    for(const u of [-5.07,5.07]){
      block(u,6.65,5.32,.44,9.25,.32,stone);
      for(let j=0;j<12;j++) block(u,2.3+j*.74,5.5,j%2?.54:.77,.31,.18,lightStone);
    }
    // Open mechanical gallery below the dial.
    for(const u of [-3.32,-1.66,0,1.66,3.32]){
      block(u,15.4,4.41,1.36,4.57,.08,dark);
      block(u,15.38,4.47,1.06,4.18,.06,0x243e48);
      block(u,15.35,4.51,.055,4.2,.06,gold);
      for(const y of [14.15,15.45,16.75]) block(u,y,4.51,1.1,.08,.06,gold);
    }
    for(const u of [-4.18,-2.5,-.83,.83,2.5,4.18]){
      block(u,15.38,4.48,.24,6.13,.22,lightStone);
      block(u,17.88,4.53,.43,.26,.29,gold);
    }
    gear(tools,a,-2.75,15.05,4.68,.81);
    gear(tools,a,-1.43,16.03,4.68,.67);
    gear(tools,a,.05,14.7,4.68,1.02);
    gear(tools,a,1.59,15.67,4.68,.8);
    gear(tools,a,2.95,16.49,4.68,.57);
    dial(tools,a);
    for(const u of [-3.29,3.29]){
      block(u,22.04,3.47,.31,5.7,.24,lightStone);
      block(u,24.75,3.51,.49,.26,.31,gold);
    }
    // Copper corner pinnacles rise from the four gallery corners.
    const [x,,z]=f.p(3.95,0,3.95);
    box(x,19.19,z,.62,.48,.62,lightStone);
    box(x,19.82,z,.46,.8,.46,copper);
    lathe(x,z,[[20.19,.32],[20.38,.35,gold],[20.85,0,patina]],12);
    light(x,20.35,z,0xffbb62,.35);
    for(let j=-6;j<=6;j++){
      const [x,,z]=f.p(j*.82,0,5.73);
      light(x,12.16,z,0xffae48,.25);
    }
  }
}

export function clockQuay(tools) {
  const {box,beam,lathe,light}=tools;
  // A circular stone seawall surrounds the foundation. The square tower
  // footprint remains unobstructed from above.
  lathe(0,0,[[-3.15,15.7],[-2.95,16.1,edge],[-2.53,16.1,stone],
    [-2.4,16.15,lightStone],[-1.08,16.15,brick],[-.82,16.45,edge],
    [-.49,16.45,lightStone],[-.31,16.15,stone],[-.31,0,0x69594b]],96);
  for(let i=0;i<80;i++){
    const a=i*2*Math.PI/80, x=Math.sin(a), z=Math.cos(a);
    beam(16.18*x,-2.34,16.18*z,16.18*x,-1.12,16.18*z,.07,mortar);
    if(i%2===0) beam(14.75*x,-.29,14.75*z,15.72*x,-.29,15.72*z,.13,lightStone);
  }
  // Place small mooring bollards and gas lanterns beyond the QR square.
  for(let i=0;i<20;i++){
    const a=i*Math.PI/10, x=14.7*Math.sin(a), z=14.7*Math.cos(a);
    lathe(x,z,[[-.3,.4],[-.04,.4,edge],[.12,.27,gold],[.69,.23,dark],
      [.82,.34,gold],[.94,.31,dark]],12);
    if(i%2) continue;
    const X=13.3*Math.sin(a), Z=13.3*Math.cos(a);
    lathe(X,Z,[[-.3,.36],[-.07,.36,edge],[.21,.23,gold],[.48,.18,dark],
      [2.75,.105,dark],[2.91,.25,gold],[3.05,.32,dark]],12);
    box(X,3.34,Z,.48,.61,.48,0xffc364,true);
    for(const dx of [-.25,.25]) for(const dz of [-.25,.25])
      beam(X+dx,3.02,Z+dz,X+dx,3.68,Z+dz,.05,dark);
    lathe(X,Z,[[3.65,.4],[3.79,.42,dark],[4.05,.13,copper],[4.2,0,gold]],12);
    light(X,3.4,Z,0xffaf45,1.08);
  }
  // Four little dock warehouses stand at the corners, clear of the code.
  for(const sx of [-1,1]) for(const sz of [-1,1]){
    const x=sx*10.45,z=sz*10.45;
    box(x,-.07,z,3.65,.46,3.65,lightStone);
    box(x,1.3,z,3.18,2.36,3.18,brick);
    box(x,2.49,z,3.47,.2,3.47,edge);
    for(let j=0;j<5;j++){
      const w=3.6-j*.55;
      box(x,2.68+j*.32,z,w,.33,w,j%2?patina:copper);
    }
    box(x+.7,3.47,z-.55,.45,1.14,.45,mortar);
    box(x+.7,4.02,z-.55,.62,.19,.62,stone);
    for(const k of [-1,1]){
      box(x+k*.82,1.33,z+sz*1.6,.61,.84,.06,0xffb35b,true);
      box(x+sx*1.6,1.33,z+k*.82,.06,.84,.61,0xffb35b,true);
    }
    light(x,1.8,z+sz*1.66,0xffaa55,.49);
  }
}

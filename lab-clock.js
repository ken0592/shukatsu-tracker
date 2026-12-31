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
  ring(0,y,d+.14,0,2.67,0xf5ce89,true);
  ring(0,y,d+.19,2.49,2.68,gold);
  ring(0,y,d+.22,2.38,2.45,edge);
  ring(0,y,d+.23,1.77,1.82,edge);
  // Roman numerals are cut from small straight brass strokes.
  const glyphs=["XII","I","II","III","IV","V","VI","VII","VIII","IX","X","XI"];
  for(let i=0;i<12;i++){
    const ang=i*Math.PI/6, u=1.99*Math.sin(ang), v=y+1.99*Math.cos(ang);
    const glyph=glyphs[i], width=.16;
    for(let j=0;j<glyph.length;j++){
      const x=u+(j-(glyph.length-1)/2)*width, c=glyph[j];
      if(c==="I") line(x,v-.19,x,v+.19,d+.27,.075,dark,true);
      if(c==="V"){
        line(x-.07,v+.18,x,v-.18,d+.27,.07,dark,true);
        line(x,v-.18,x+.07,v+.18,d+.27,.07,dark,true);
      }
      if(c==="X"){
        line(x-.07,v-.18,x+.07,v+.18,d+.27,.07,dark,true);
        line(x-.07,v+.18,x+.07,v-.18,d+.27,.07,dark,true);
      }
    }
  }
  for(let i=0;i<60;i++){
    const t=i*Math.PI/30, x=Math.sin(t), z=Math.cos(t);
    line(x*2.17,y+z*2.17,x*2.32,y+z*2.32,d+.27,.065,dark,true);
  }
  // Hands are tapered brass silhouettes, with an open circle at the tip.
  for(const [ang,len,w] of [[-.99,1.43,.17],[1.18,1.77,.115]]){
    const s=Math.sin(ang), c=Math.cos(ang);
    const at=(r,t)=>[s*r+c*t,y+c*r-s*t];
    poly([at(-.34,0),at(.2,-w),at(len*.74,-w*.55),at(len,0),
      at(len*.74,w*.55),at(.2,w)],d+.34,dark,true);
  }
  ring(0,y,d+.38,0,.22,gold,true,20);
  ring(0,y,d+.4,0,.095,gold,true,16);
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

// A hipped copper roof with a rectangular ridge. The outer eaves meet the
// neighboring roofs only in plan. Open air and water remain beneath them.
function roofWing(tools,x,z,w,d,y,rise) {
  const {point,quad,beam,box}=tools;
  const ring=(a,b,h)=>[
    [x-a,h,z-b],[x+a,h,z-b],[x+a,h,z+b],[x-a,h,z+b]
  ];
  const a=w/2,b=d/2, ridgeX=Math.max(.12,a-b*.73), ridgeZ=Math.max(.12,b-a*.73);
  const levels=6;
  let prev=ring(a,b,y), previousY=y;
  for(let k=1;k<=levels;k++) {
    const t=k/levels, h=y+rise*(1-Math.pow(1-t,1.48));
    const next=ring(a+(ridgeX-a)*t,b+(ridgeZ-b)*t,h);
    for(let s=0;s<4;s++) {
      const j=(s+1)%4, A=prev[s], B=prev[j], C=next[j], D=next[s];
      const v=B.map((v,i)=>v-A[i]), u=D.map((v,i)=>v-A[i]);
      let n=[v[1]*u[2]-v[2]*u[1],v[2]*u[0]-v[0]*u[2],v[0]*u[1]-v[1]*u[0]];
      if(n[1]<0) n=n.map(v=>-v);
      const l=Math.hypot(...n)||1;
      quad(point(...A),point(...B),point(...C),point(...D),
        k%3===0 ? patina : copper,n[0]/l,n[1]/l,n[2]/l);
      // Fine raised standing seams converge towards the ridge.
      const count=Math.max(2,Math.floor(Math.hypot(...v)/.85));
      for(let i=1;i<count;i++) {
        const f=i/count, L=A.map((v,q)=>v+(B[q]-v)*f);
        const R=D.map((v,q)=>v+(C[q]-v)*f);
        if(k%2===1) beam(L[0],L[1]+.025,L[2],R[0],R[1]+.025,R[2],.035,edge);
      }
    }
    prev=next; previousY=h;
  }
  box(x,previousY+.025,z,Math.max(.24,2*ridgeX),.06,Math.max(.24,2*ridgeZ),gold);
  for(let s=0;s<4;s++){
    const A=ring(a-.05,b-.05,y-.08), B=A[(s+1)%4];
    beam(...A[s],...B,.10,gold);
  }
}

// Pointed stone arches frame real openings beneath each gallery. Their
// dressed voussoirs and recessed joints catch light at oblique angles.
function archArcade(tools,x,z,span,depth,top,axis,sign) {
  const {point,quad}=tools;
  const p=(u,y,v)=>axis===0 ? [x+u,y,z+sign*(depth+v)] :
    [x+sign*(depth+v),y,z+u];
  const n=axis===0 ? [0,0,sign] : [sign,0,0];
  const half=span/2, rise=Math.min(2.65,(top+2.2)*.56);
  const spring=top-rise-.27;
  // Two circular arcs meet at the crown of the opening.
  const at=t=>{
    const u=-half+span*t;
    const f=Math.max(0,1-Math.abs(2*t-1));
    return [u,spring+rise*Math.sqrt(Math.max(0,1-(1-f)**2))];
  };
  const P=(u,y,v)=>point(...p(u,y,v));
  for(let i=0;i<14;i++) {
    const [u,y]=at(i/14),[U,Y]=at((i+1)/14);
    for(const v of [-.20,.20]) {
      quad(P(u,y,v),P(U,Y,v),P(U,top,v),P(u,top,v),
        i%3===0 ? lightStone : stone,...n);
      // Narrow darker joints between the radial cut stones.
      quad(P(u,y,v+.008),P(U,Y,v+.008),P(U,Y+.25,v+.008),P(u,y+.25,v+.008),
        i%2 ? gold : edge,...n);
    }
    quad(P(u,y,-.20),P(U,Y,-.20),P(U,Y,.20),P(u,y,.20),edge,0,-1,0);
    quad(P(u,top,-.20),P(U,top,-.20),P(U,top,.20),P(u,top,.20),lightStone,0,1,0);
  }
}

function lancet(tools,x,z,y,w,h,axis,sign) {
  const {point,quad,box}=tools;
  const p=(u,v,d)=>axis===0 ? [x+u,y+v,z+sign*d] : [x+sign*d,y+v,z+u];
  const n=axis===0 ? [0,0,sign] : [sign,0,0];
  const shape=(width,height,d,color,lit)=>{
    const coords=[[-width/2,0],[width/2,0],[width/2,height*.68]];
    for(let i=1;i<=6;i++){
      const t=i/6, u=width/2*(1-t), v=height*(.68+.32*Math.sin(t*Math.PI/2));
      coords.push([u,v]);
    }
    for(let i=5;i>=0;i--){
      const t=i/6, u=-width/2*(1-t), v=height*(.68+.32*Math.sin(t*Math.PI/2));
      coords.push([u,v]);
    }
    const ids=coords.map(([u,v])=>point(...p(u,v,d)));
    for(let i=1;i<ids.length-1;i++) quad(ids[0],ids[i],ids[i+1],ids[i+1],color,...n,lit);
  };
  shape(w,h,.025,lightStone,false);
  shape(w*.75,h*.88,.042,dark,false);
  shape(w*.56,h*.79,.057,0xffbd61,true);
  const [X,Y,Z]=p(0,h*.40,.066);
  box(X,Y,Z,axis===0 ? .055 : .035,h*.75,axis===0 ? .035 : .055,edge);
}

// A small independent building on four piles. There is no deck spanning
// the gaps between buildings; the eaves hide those gaps only from above.
function wing(tools,x,z,w,d,y,rise,index) {
  const {box,beam,lathe,light}=tools;
  const bw=w*.61, bd=d*.61, top=y-.22, bottom=Math.max(.8,y-3.8);
  const cx=bw*.41,cz=bd*.41, pier=Math.min(.82,bw*.29,bd*.29);
  for(const sx of [-1,1]) for(const sz of [-1,1]) {
    const X=x+sx*bw*.41,Z=z+sz*bd*.41;
    box(X,-2.83,Z,pier*1.48,.57,pier*1.48,edge);
    box(X,-2.42,Z,pier*1.28,.28,pier*1.28,lightStone);
    box(X,(-2.29+bottom-.20)/2,Z,pier,bottom+2.09,pier,stone);
    // Short courses on the pillars continue down to their footings.
    for(let Y=-1.9,k=0;Y<bottom-.35;Y+=.91,k++)
      box(X,Y,Z,pier*1.07,.12,pier*1.07,k%3 ? lightStone : edge);
  }
  // Pointed arches support the masonry above the open water alleys.
  for(const s of [-1,1]) {
    archArcade(tools,x,z,2*cx-pier,cz,bottom-.25,0,s);
    archArcade(tools,x,z,2*cz-pier,cx,bottom-.25,1,s);
  }
  box(x,bottom-.15,z,bw+.28,.23,bd+.28,lightStone);
  box(x,(bottom+top)/2,z,bw,top-bottom,bd,brick);
  box(x,top-.04,z,bw+.31,.19,bd+.31,lightStone);
  // Gothic windows have a warm recessed pane and a narrow stone reveal.
  for(const s of [-1,1]) {
    for(const t of [-1,1]) {
      const X=x+t*bw*.245, Z=z+s*(bd/2+.015);
      lancet(tools,X,Z,bottom+(top-bottom)*.12,bw*.32,(top-bottom)*.77,0,s);
      const U=x+s*(bw/2+.015), V=z+t*bd*.245;
      lancet(tools,U,V,bottom+(top-bottom)*.12,bd*.32,(top-bottom)*.77,1,s);
    }
    for(let k=1;k<5;k++) {
      const Y=bottom+(top-bottom)*k/5;
      box(x,Y,z+s*bd/2,bw,.055,.065,mortar);
      box(x+s*bw/2,Y,z,.065,.055,bd,mortar);
    }
  }
  roofWing(tools,x,z,w,d,y,rise);
  // Offset flues, metal vents and corner lanterns vary between roofs.
  if(index%2===0) {
    const X=x+w*.20,Z=z-d*.12, Y=y+rise*.82;
    box(X,Y+.48,Z,.35,1.0,.35,mortar);
    box(X,Y+.99,Z,.51,.13,.51,stone);
    box(X,Y+1.10,Z,.33,.10,.33,dark);
  }
  const lx=x-w*.42,lz=z+d*.42;
  box(lx,y+.16,lz,.12,.31,.12,dark);
  box(lx,y+.34,lz,.19,.16,.19,0xffbd61,true);
  light(lx,y+.38,lz,0xffb04a,.29);
}

// The bridge is a narrow open truss rather than a solid block. The handrails
// and alternating diagonal timbers remain visible from every elevation.
function bridge(tools,x,z,X,Z,y,Y=y) {
  const {beam,light}=tools;
  const len=Math.hypot(X-x,Z-z), nx=-(Z-z)/len*.48,nz=(X-x)/len*.48;
  const n=Math.max(2,Math.ceil(len/1.25));
  for(const s of [-1,1]) {
    const a=x+s*nx,b=z+s*nz,A=X+s*nx,B=Z+s*nz;
    beam(a,y,b,A,Y,B,.17,edge);
    beam(a,y+1.18,b,A,Y+1.18,B,.12,gold);
    for(let i=0;i<=n;i++) {
      const t=i/n,u=a+(A-a)*t,v=b+(B-b)*t;
      const h=y+(Y-y)*t;
      beam(u,h,v,u,h+1.18,v,.10,copper);
      if(i<n) {
        const U=a+(A-a)*(i+1)/n,V=b+(B-b)*(i+1)/n;
        const H=y+(Y-y)*(i+1)/n;
        beam(u,h+(i%2?1.18:0),v,U,H+(i%2?0:1.18),V,.085,patina);
      }
    }
  }
  for(let i=0;i<=n;i++) {
    const t=i/n,u=x+(X-x)*t,v=z+(Z-z)*t;
    const h=y+(Y-y)*t;
    beam(u-nx,h,v-nz,u+nx,h,v+nz,.16,stone);
  }
}

export function buildClock(tools) {
  const {box,beam,lathe,light}=tools;
  // The central masonry alone occupies the middle square. Its balconies
  // and belfry are narrower, and four satellite buildings sit at other heights.
  box(0,-.03,0,6.85,.48,6.85,edge);
  box(0,.33,0,6.15,.26,6.15,lightStone);
  box(0,5.91,0,5.58,10.95,5.58,brick);
  box(0,11.31,0,6.06,.28,6.06,edge);
  box(0,11.55,0,6.45,.22,6.45,lightStone);
  box(0,11.75,0,6.74,.18,6.74,copper);
  box(0,15.24,0,5.82,6.82,5.82,stone);
  box(0,18.72,0,6.51,.25,6.51,edge);
  box(0,18.94,0,6.72,.22,6.72,lightStone);
  box(0,22.04,0,6.85,5.95,6.85,brick);
  box(0,25.11,0,7.16,.34,7.16,gold);
  box(0,25.4,0,7.35,.25,7.35,copper);
  // Copper dome, staggered ribs and a finial.
  const dome=[];
  for(let i=0;i<=16;i++){
    const a=i*Math.PI/32;
    dome.push([25.57+5.06*Math.sin(a),3.52*Math.cos(a),i%4===0?patina:copper]);
  }
  lathe(0,0,dome,48);
  for(let j=0;j<16;j++) {
    const a=j*Math.PI/8, X=Math.sin(a), Z=Math.cos(a);
    for(let i=0;i<8;i++){
      const u=i*Math.PI/16,v=(i+1)*Math.PI/16;
      beam(3.54*Math.cos(u)*X,25.59+5.08*Math.sin(u),3.54*Math.cos(u)*Z,
        3.54*Math.cos(v)*X,25.59+5.08*Math.sin(v),3.54*Math.cos(v)*Z,.055,gold);
    }
  }
  lathe(0,0,[[30.56,.51],[30.81,.61,gold],[31.18,.43,copper],
    [31.52,.23,gold],[32.13,.15,gold],[32.56,0,pale,true]],20);
  light(0,32.22,0,0xffc76a,.7);
  for(let k=0;k<4;k++){
    const a=k*Math.PI/2, f=faceTools(tools,a);
    const {block,rod,poly,line}=f;
    // Courses and an arched window on each face of the lower masonry.
    for(let row=0;row<20;row++){
      const y=.63+row*.53;
      line(-2.78,y,2.78,y,2.803,.035,mortar);
      for(let j=-2;j<=2;j++){
        const u=j*1.02+(row%2?.49:0);
        if(Math.abs(u)<2.6) line(u,y+.01,u,y+.50,2.806,.035,mortar);
      }
    }
    for(const u of [-1.26,1.26]) {
      const arch=(w,bottom,spring,top,d,c,lit=false)=>{
        const pts=[[u-w,bottom],[u+w,bottom],[u+w,spring]];
        for(let j=1;j<=12;j++){
          const t=j*Math.PI/12;
          pts.push([u+w*Math.cos(t),spring+(top-spring)*Math.sin(t)]);
        }
        poly(pts,d,c,lit);
      };
      arch(.92,2.15,7.2,8.8,2.84,lightStone);
      arch(.73,2.42,7.15,8.48,2.88,dark);
      arch(.57,2.67,7.1,8.21,2.92,0xffba59,true);
      rod(u,2.7,2.96,u,8.15,2.96,.09,edge);
      for(const y of [4.14,5.65,7.06]) rod(u-.6,y,2.96,u+.6,y,2.96,.09,edge);
    }
    for(const u of [-2.59,2.59]) {
      block(u,5.98,2.82,.31,10.4,.22,stone);
      for(let j=0;j<12;j++) block(u,1.16+j*.83,2.95,j%2?.40:.55,.26,.15,lightStone);
    }
    // Glazed mechanical gallery with the exposed clockwork.
    for(const u of [-2.16,-1.08,0,1.08,2.16]){
      block(u,15.36,2.93,.89,4.98,.08,dark);
      block(u,15.36,2.98,.69,4.52,.06,0x243e48);
      block(u,15.36,3.02,.055,4.55,.06,gold);
      for(const y of [13.8,15.3,16.8]) block(u,y,3.02,.75,.065,.06,gold);
    }
    for(const u of [-2.78,-1.62,-.54,.54,1.62,2.78]){
      block(u,15.38,2.99,.19,6.17,.20,lightStone);
      block(u,18.17,3.02,.33,.23,.24,gold);
    }
    gear(tools,a,-1.72,15.4,3.13,.68);
    gear(tools,a,-.61,16.1,3.13,.58);
    gear(tools,a,.4,14.85,3.13,.81);
    gear(tools,a,1.58,15.77,3.13,.67);
    dial(tools,a);
    for(const u of [-3.29,3.29]){
      block(u,22.04,3.47,.31,5.7,.24,lightStone);
      block(u,24.75,3.51,.49,.26,.31,gold);
    }
    const [x,,z]=f.p(3.12,0,3.12);
    box(x,19.19,z,.48,.43,.48,lightStone);
    lathe(x,z,[[19.4,.25],[19.69,.30,gold],[20.3,0,patina]],10);
    light(x,19.76,z,0xffbb62,.29);
  }
  // Eight offset observatory annexes. Adjacent eaves tile the 15.3-unit
  // footprint exactly, while their floors and roofs are at different heights.
  const limits=[-7.65,-3.425,3.425,7.65];
  const heights=[[5.8,10.7,7.5],[13.6,0,16.0],[8.1,5.0,10.0]];
  let index=0;
  for(let j=0;j<3;j++) for(let i=0;i<3;i++) {
    if(i===1 && j===1) continue;
    const w=limits[i+1]-limits[i], d=limits[j+1]-limits[j];
    const rises=[[1.1,2.35,1.35],[1.65,0,3.15],[.85,1.15,1.9]];
    wing(tools,(limits[i]+limits[i+1])/2,(limits[j]+limits[j+1])/2,
      w,d,heights[j][i],rises[j][i],index++);
  }
  bridge(tools,-2.65,0,-5.6,0,9.8);
  bridge(tools,2.65,0,5.6,0,12.2);
  bridge(tools,0,-2.65,0,-5.6,8.5);
  bridge(tools,0,2.65,0,5.6,3.7);
  bridge(tools,-5.5,-1.5,-5.5,-5.5,9.8,2);
  bridge(tools,5.5,-1.5,5.5,-5.5,12.2,3.7);
  // Flying buttresses beneath the clock and between the taller galleries.
  for(const s of [-1,1]) for(const z of [-2.1,2.1]) {
    beam(s*3.08,17.9,z,s*4.55,15.1,z,.22,lightStone);
    beam(s*4.55,15.1,z,s*5.48,14.7,z,.27,stone);
    beam(s*3.08,18.1,z,s*3.65,17.4,z,.13,gold);
  }
}

export function clockQuay(tools) {
  const {box,beam,lathe,light}=tools;
  // A circular stone seawall surrounds the foundation. The square tower
  // footprint remains unobstructed from above.
  lathe(0,0,[[-3.15,15.7],[-2.95,16.1,edge],[-2.53,16.1,stone],
    [-2.4,16.15,lightStone],[-1.08,16.15,brick],[-.82,16.45,edge],
    [-.49,16.45,lightStone],[-.31,16.15,stone],[-.31,14.8,stone],
    [-1.13,14.8,edge],[-3.15,15.7,edge]],96);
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
    for(const dx of [-1.29,1.29]) for(const dz of [-1.29,1.29])
      lathe(x+dx,z+dz,[[-3.17,.34],[-2.91,.36,edge],[-.28,.21,stone]],10);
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

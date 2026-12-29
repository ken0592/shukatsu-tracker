// Orthographic miniature. The room, furniture and QR cells share one 3D
// coordinate system. Cached stills keep the dialog idle between interactions.
const TAU = 2 * Math.PI;
const clamp = n => Math.min(1, Math.max(0, n));
const ease = n => n * n * (3 - 2 * n);
const lerp = (a, b, t) => a + (b - a) * t;
const palette = {
  spring: ["#fd94b5", "#ffdae1", "#b55487", "#5d4767", "#faac8e"],
  summer: ["#47c3a2", "#bfe884", "#1b9079", "#255164", "#78dada"],
  autumn: ["#ff9650", "#ffdb73", "#bf5143", "#624149", "#ffb067"],
  winter: ["#80c7f7", "#e1f8ff", "#6484d2", "#34436b", "#83beff"]
};
const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const shade = (rgb, f) => "rgb(" + rgb.map(v => Math.min(255, Math.round(v * f))).join(",") + ")";
const colors = new Map();
function blockColor(c) {
  if (!colors.has(c)) {
    const rgb = channels(c);
    colors.set(c, { top: c, front: shade(rgb, .82), side: shade(rgb, .65), rgb });
  }
  return colors.get(c);
}

function workshop(season, lit) {
  const [accent, light, deep, wall, sky] = palette[season];
  const shapes = [];
  let section = "shell";
  let seed = 53;
  function rand() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  const pick = a => a[Math.floor(rand() * a.length)];
  // x and z are plan coordinates at the centre. y is height above the floor.
  function box(x, y, z, w, h, d, color) {
    shapes.push({ section, x, y, z, w, h, d, paint: blockColor(color) });
  }
  const line = (path, color, width = .04) => shapes.push({ section, path, color, width });
  const glow = (x, y, z, radius, color, alpha = .6) => shapes.push({ section, x, y, z, radius, color, alpha });
  const sphere = (x, y, z, r, color) => shapes.push({ section, x, y, z, r, color });
  const shadow = (x, z, w, d) => shapes.push({ section, x, z, w, d, shadow: true });
  const wood = "#c38865", oak = "#f3bd81", walnut = "#865357", ink = "#27304e", milk = "#ffedce";
  const jackets = ["#8fbfea", "#ffbb6c", "#e97271", "#4ebaa4", "#e8dfc7", "#a591d0", accent];
  const plant = (x, y, z, k, blossom = false) => {
    box(x, y, z, .68*k, .65*k, .68*k, "#ffab7c");
    box(x, y+.53*k, z, .8*k, .15*k, .8*k, milk);
    box(x, y+.68*k, z, .65*k, .04*k, .65*k, walnut);
    for (let i=0; i<10; i++) {
      const a = i*2.4, dx = Math.cos(a)*(.16+rand()*.4), dz = Math.sin(a)*.47, dy = .95+rand()*.75;
      const end = [x+dx*k, y+dy*k, z+dz*k];
      line([[x,y+.68*k,z],end], "#78b7a0", .055*k);
      box(end[0],end[1]-.1*k,end[2], .36*k,.29*k,.36*k, blossom ? pick([accent,light,deep]) : pick(["#339b87","#72c59c","#97d697"]));
      if (blossom) sphere(end[0]+.07*k,end[1]+.15*k,end[2],.11*k,light);
    }
  };

  // Layered edge, wooden floorboards and the open front of the room.
  box(6,-.84,6,12.4,.44,12.4,"#263155");
  box(6,-.4,6,12.43,.095,12.43,accent);
  box(6,-.305,6,12.4,.3,12.4,walnut);
  for (let i=0;i<17;i++) {
    const z = (i+.5)*12/17, split = 2+rand()*8;
    for (const [left, w] of [[0,split],[split,12-split]]) {
      box(left+w/2,-.015,z,w-.024,.03,.685,pick(["#b17b69","#b67d68","#bd8770","#b57b65"]));
    }
  }
  box(0,0,6,.36,5.85,12.3,wall);
  box(6,0,0,12.3,5.85,.36,wall);
  for (const y of [.08, 5.78]) {
    box(.05,y,6,.48,.21,12.48,"#8791ad");
    box(6,y,.05,12.48,.21,.48,"#8791ad");
  }
  for (const [x,z] of [[.12,.12],[.05,12.04],[12.04,.05]]) box(x,.12,z,.44,5.68,.44,"#63719a");
  // Recessed moonlit window, city skyline and tiny apartment lights.
  box(.21,2.14,5.2,.12,3.14,6.9,"#191f44");
  box(.29,2.26,5.2,.1,2.92,6.67,"#344e90");
  box(.35,2.26,5.2,.025,1.8,6.64,"#5276b6");
  for (let i=0;i<28;i++) sphere(.4,3.3+rand()*1.75,2.1+rand()*6.25,.017+rand()*.023,light);
  sphere(.41,4.53,6.26,.39,"#fff2bf");
  glow(.41,4.53,6.26,1.05,"#ffe0a4",.3);
  for (let i=0;i<13;i++) {
    const z = 2.16+i*.51, h = .38+rand()*.97;
    box(.4,2.28,z,.08,h,.5,pick(["#21375f","#2d4576","#19294e"]));
    for(let j=0;j<4;j++) if (j*.25<h-.18 && rand()>.32) box(.45,2.45+j*.25,z,.03,.085,.225,pick(["#ffd584",sky,"#ffe8ac"]));
  }
  for (const z of [1.83,4.08,6.35,8.56]) box(.53,2.18,z,.1,3.08,.105,"#849aca");
  box(.54,4.02,5.2,.12,.1,6.79,"#8b9cbe");
  box(.49,2.09,5.2,.84,.16,7.1,oak);
  for(const z of [1.65,8.77]) for(let j=0;j<3;j++)
    box(.61,2.28+j*.055,z+(j-1)*.24,.22+j*.065,3.06-j*.055,.26,["#746b9d","#9785ac","#b4a2ce"][j]);
  // Research board: graph paper, pinned plots, a small atom and a clock.
  box(4.92,2.84,.32,5.7,2.56,.17,oak);
  box(4.92,2.98,.43,5.44,2.28,.09,"#295360");
  for (let i=0;i<3;i++) {
    const points=[];
    for(let k=0;k<=28;k++){
      const a=k*TAU/28, c=Math.cos(i*Math.PI/3), s=Math.sin(i*Math.PI/3);
      points.push([3.39+.82*Math.cos(a)*c-.28*Math.sin(a)*s,4.13+.82*Math.cos(a)*s+.28*Math.sin(a)*c,.49]);
    }
    line(points,"#96e7e0",.032);
  }
  sphere(3.39,4.13,.5,.1,"#ffd784");
  for(let i=0;i<5;i++) box(4.72+i*.22,3.6,.51,.14,[.48,.82,.64,1.06,1.37][i],.032, i===4 ? light : "#9bd5da");
  for(const [x,y,c] of [[6.45,4.25,milk],[7.13,4.08,"#ffcf79"],[6.73,3.35,accent]]) {
    box(x,y,.532,.64,.67,.05,c);
    sphere(x,y+.61,.58,.06,"#f96f66");
    for(let j=0;j<3;j++) box(x-.03,y+.15+j*.12,.57,.36,.034,.02,"#b08583");
  }
  sphere(1.27,4.67,.46,.68,oak);
  sphere(1.27,4.67,.5,.56,"#fff3c6");
  line([[1.04,4.8,.6],[1.27,4.67,.6],[1.27,5.04,.6]],ink,.06);
  // Warm pin lights on a sagging cable.
  const cable = [];
  for(let i=0;i<=16;i++){
    const z = .5+.7*i, y = 5.98-.66*Math.sin(i*Math.PI/16);
    cable.push([.8,y,z]);
    if(i%2===1){ sphere(.8,y-.07,z,.098,"#fff8cb"); glow(.8,y-.07,z,.49,"#ffb55e",.72); }
  }
  line(cable,"#ffe5a6",.026);

  section = "objects";
  // Runner with a woven border.
  shadow(6.8,7.9,8.7,6.1);
  box(6.8,.03,7.9,8.15,.055,5.75,deep);
  box(6.8,.086,7.9,7.86,.02,5.46,light);
  box(6.8,.11,7.9,7.69,.015,5.3,"#466279");
  for(let j=0;j<19;j++) box(3.04+j*.42,.045,10.89,.11,.03,.24,light);

  // Library against the back wall.
  shadow(10.1,1.4,3.65,2.35);
  box(10.04,.08,.63,3.44,4.42,.42,"#674451");
  for (let j=0;j<4;j++){
    const y=.18+j*1.03;
    box(10.04,y,1.21,3.49,.14,1.56,wood);
    let x=8.53;
    while(x<11.43){
      const w=.14+.19*rand(), h=.51+.35*rand(), z=1.41+rand()*.07;
      box(x+w/2,y+.14,z,w,h,.85,pick(jackets));
      if(rand()>.4) box(x+w/2,y+h*.72,z+.44,w*.73,.062,.02,milk);
      x+=w+.035;
    }
  }
  for(const x of [8.36,11.77]) box(x,.12,1.22,.16,4.32,1.58,wood);
  box(10.05,4.36,1.23,3.66,.19,1.74,oak);
  plant(9,4.55,1.3,.65,season==="spring");
  for (let i=0;i<3;i++) box(10.76,4.55+i*.16,1.24,1.2,.16,.85,pick(jackets));

  function chair(x,z,color,turned) {
    shadow(x,z,2.1,2.1);
    for(let i=0;i<4;i++) {
      const dx=i%2 ? .53:-.53, dz=i>1 ? .53:-.53;
      box(x+dx,.15,z+dz,.14,.95,.14,ink);
    }
    box(x,1,z,1.44,.28,1.44,color);
    box(x+ (turned ? .66:0),1.24,z+(turned?0:.66),turned ? .2:1.43,1.31,turned?1.43:.2,color);
    box(x+ (turned ? .78:0),1.58,z+(turned?0:.78),turned ? .05:.62,.26,turned ? .62:.05,ink);
  }
  function mug(x,y,z,color) {
    box(x,y,z,.38,.46,.38,color);
    box(x,y+.465,z,.29,.01,.29,"#713e3e");
    line([[x+.16,y+.36,z],[x+.33,y+.36,z],[x+.33,y+.13,z],[x+.16,y+.13,z]],color,.075);
  }
  function desk(x,z,side,active) {
    // Local coordinates along the desk and toward the chair.
    const part = (u,y,v,w,h,d,c) => side ? box(x+v,y,z+u,d,h,w,c) : box(x+u,y,z+v,w,h,d,c);
    const bulb = (u,y,v,r,c) => side ? sphere(x+v,y,z+u,r,c) : sphere(x+u,y,z+v,r,c);
    shadow(x,z,side?3:5.5,side?5.5:3);
    for (const u of [-2.05,2.05]) for(const v of [-.85,.85]) part(u,.08,v,.21,1.7,.2,walnut);
    part(-1.68,.18,.03,1.16,1.47,1.77,wood);
    for(let k=0;k<3;k++){
      part(-1.65,.26+k*.47,.93,1.02,.42,.06,"#d89966");
      part(-1.65,.48+k*.47,.98,.32,.064,.08,milk);
    }
    part(0,1.64,0,4.67,.21,2.21,oak);
    part(-.07,1.85,-.48,1.04,.1,.51,ink);
    part(-.07,1.9,-.48,.21,.45,.22,ink);
    part(-.07,2.25,-.5,2.27,1.4,.19,"#19253c");
    part(-.07,2.36,-.39,2.08,1.19,.04,active?"#375679":"#34405d");
    if(active) {
      for(let k=0;k<6;k++){
        const len=[.72,1.25,.61,.93,.52,1.16][k];
        part(-.87+len/2,2.54+k*.151,-.35,len,.067,.028,["#8cf6ef","#ffb9a1","#acb8ff"][k%3]);
      }
      part(.78,2.44,-.34,.18,.06,.04,"#76f2da");
    }
    part(-.07,1.86,.5,1.85,.085,.58,"#e6e4e0");
    for(let i=0;i<3;i++) part(-.07,1.953,.35+.155*i,1.62,.02,.072,"#697385");
    part(1.23,1.85,.43,.3,.15,.47,milk);
    // Anglepoise lamp. The far seat stays dark until someone joins.
    part(-1.75,1.86,-.52,.71,.105,.65,ink);
    part(-1.84,1.91,-.57,.085,1.46,.095,ink);
    part(-1.62,3.31,-.57,.52,.1,.105,ink);
    part(-1.4,3.09,-.57,.58,.34,.53,active?"#ffc964":"#7897b8");
    part(-1.4,3.01,-.57,.72,.13,.65,active?"#ffe3a6":"#95a7bc");
    bulb(-1.4,2.98,-.57,.175,active?"#fff3b1":"#547191");
    if(side) mug(x+.21,1.85,z+1.83,accent);
    else mug(x+1.79,1.85,z+.1,"#e98574");
    if(active) glow(side?x-.43:x-1.38,2.89,side?z-1.4:z-.43,1.65,"#ffb651",.82);
  }
  desk(5.53,1.81,false,lit);
  chair(5.69,3.96,lit?"#ffc16c":"#5e7d99",false);
  desk(1.95,6.15,true,true);
  chair(4.02,6.21,"#67a7aa",true);
  if(lit) {
    glow(5.7,3,2.12,2.65,"#ffcd76",.58);
    glow(5.66,1.65,4.06,2.07,"#ffb041",.5);
  }

  // Low rolling cabinet, pipettes and samples on the workbench.
  shadow(1.86,10.31,3.1,2.62);
  box(1.78,.15,10.39,2.18,1.68,2.19,"#6686a6");
  for(let i=0;i<3;i++){
    box(2.9,.28+i*.5,10.39,.08,.43,1.96,"#90a9c0");
    box(2.97,.54+i*.5,10.39,.08,.075,.53,milk);
  }
  box(1.79,1.82,10.4,2.36,.15,2.32,oak);
  for(let i=0;i<4;i++){
    const z=9.64+i*.43;
    box(2.13,2,z,.25,1.03,.25,"#afe2ea");
    box(2.16,2.07,z,.28,.39+i*.1,.28,jackets[i]);
    box(2.13,3.03,z,.33,.09,.33,milk);
  }
  for(const y of [2,2.67]) box(2.14,y,10.3,.58,.095,1.84,oak);
  plant(1.25,1.98,10.91,.73,season==="spring");

  // A different silhouette and a different desk accessory for every season.
  const seasonalTree = (x,z) => {
    box(x,.12,z,1.46,1.05,1.46,"#bc6f59");
    box(x,.94,z,1.61,.27,1.61,oak);
    box(x,1.22,z,1.36,.05,1.36,walnut);
    box(x,1.2,z,.31,2.01,.31,walnut);
    for(let i=0;i<8;i++){
      const dx=Math.cos(i*2.39)*1.03, dz=Math.sin(i*2.39)*1.03, y=2.45+i*.21;
      line([[x,1.5+i*.2,z],[x+dx,y,z+dz]],walnut,.12);
      for(let j=0;j<6;j++){
        const size=.48+rand()*.46;
        box(x+dx*.89+rand()*.73-.36,y+rand()*.63,z+dz*.89+rand()*.73-.36,size,size*.71,size,
          pick([accent,accent,light,deep]));
      }
    }
    box(x,4.22,z,1.13,.73,1.13,accent);
  };
  shadow(10.38,4.65,2.84,2.5);
  if(season==="spring" || season==="autumn") seasonalTree(10.36,4.52);
  else if(season==="summer"){
    // Fan by the window and a pot of new leaves.
    plant(10.77,.15,3.35,1.66);
    box(10.4,.14,5.45,1.4,.26,1.25,"#d5eeea");
    box(10.4,.36,5.45,.16,2.48,.16,"#c1eae5");
    const ring=[];
    for(let j=0;j<=32;j++) ring.push([10.4+Math.sin(j*TAU/32),2.97+Math.cos(j*TAU/32),5.51]);
    line(ring,"#adf1ed",.13);
    for(let j=0;j<12;j++) {
      const a=j*TAU/12;
      line([[10.4,2.97,5.58],[10.4+Math.cos(a),2.97+Math.sin(a),5.58]],light,.035);
      if(j%4===0) sphere(10.4+.52*Math.cos(a),2.97+.52*Math.sin(a),5.6,.36,accent);
    }
    sphere(10.4,2.97,5.65,.26,milk);
  } else {
    box(10.42,.12,4.37,1.02,.73,1.02,oak);
    for(let j=0;j<5;j++){
      const w=2.53-j*.38;
      box(10.42,.78+j*.57,4.37,w,.62,w,"#378b7a");
      box(10.42,1.28+j*.57,4.37,w+.03,.13,w+.03,light);
      for(let k=0;k<3;k++){
        const x=10.42+(k-1)*w*.4;
        sphere(x,1.05+j*.57,4.37+w/2,.12,pick(["#ffd866","#ff7976"]));
      }
    }
    sphere(10.42,3.97,4.37,.27,"#ffde78");
    glow(10.42,3.97,4.37,1.2,"#ffe278",.71);
  }
  // Work table in spring and autumn, a checkered kotatsu in winter.
  const winter=season==="winter";
  shadow(7.64,8.1,5.5,4);
  if(winter){
    for(let i=0;i<6;i++) {
      box(7.6,.14+i*.163,8,4.78-i*.21,.19,3.85-i*.196,i===2?"#ffbd8d":"#db6155");
      for(const x of [-1.13,1.08]) box(7.6+x,.14+i*.163,8,.17,.19,3.88-i*.196,"#ffd693");
    }
  } else {
    for(const dx of [-1.58,1.58]) for(const dz of [-1.02,1.02]) box(7.6+dx,.15,8+dz,.22,1.04,.22,walnut);
  }
  box(7.6,1.13,8,3.96,.22,2.78,oak);
  if(winter){
    box(7.15,1.36,7.76,1.4,.13,.98,"#f9edd0");
    for(let j=0;j<4;j++) sphere(6.86+j%2*.56,1.7,7.56+Math.floor(j/2)*.44,.24,"#ff9127");
    sphere(7.09,2.05,7.78,.25,"#ffb335");
    mug(8.76,1.36,8.18,light);
  } else {
    for(let i=0;i<(season==="autumn"?9:3);i++){
      box(6.64+rand()*.31,1.35+i*.124,7.69,1.32,.12,1.22,i%2?milk:pick(jackets));
    }
    box(8.31,1.36,8.3,1.3,.04,1.67,"#fff3df");
    for(let i=0;i<5;i++) box(8.26,1.41,7.81+i*.19,.88,.012,.052,"#77879c");
    mug(8.9,1.37,7.17,accent);
    if(season==="spring") plant(6.56,1.36,8.77,.85,true);
  }
  // A tiny sleeping cat on a cushion.
  shadow(5.12,10.33,2.46,1.55);
  box(5.14,.15,10.35,2.01,.24,1.23,accent);
  box(4.92,.39,10.37,1.31,.55,.85,"#ec9750");
  box(5.55,.46,10.44,.83,.71,.89,"#ffc273");
  for (const x of [5.25,5.84]) box(x,1.16,10.3,.22,.26,.23,"#f89c5a");
  for (const x of [5.36,5.73]) box(x,.85,10.898,.13,.058,.025,ink);
  box(5.54,.73,10.91,.1,.07,.04,"#ee8a79");
  box(4.8,.39,10.86,1.01,.23,.16,milk);
  return shapes;
}

function projection(w, h, yaw, phase) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw), angle=lerp(.56,Math.PI/2,phase);
  const up=Math.sin(angle), rise=Math.cos(angle);
  const size=lerp(Math.min(w/18.8,h/15.65),Math.min(w*.97,h*.94)/12.3,phase) *
    (1-.13*Math.sin(Math.PI*phase));
  const center=h*.5 + 2.5*size*rise;
  const locate = (x,y,z) => [
    w/2+size*((x-6)*cos-(z-6)*sin),
    center+size*(((x-6)*sin+(z-6)*cos)*up-y*rise)
  ];
  return { size, locate, cos, sin, up, rise };
}

function renderScene(ctx, w, h, proj, shapes, t) {
  const { locate, size, sin, cos, rise, up } = proj;
  function patch(x,y,u,v,r,s,color) {
    ctx.beginPath();
    ctx.moveTo(x,y); ctx.lineTo(x+u,y+v); ctx.lineTo(x+u+r,y+v+s); ctx.lineTo(x+r,y+s);
    ctx.closePath(); ctx.fillStyle=color; ctx.fill();
  }
  function cuboid(x,y,z,a,b,d,paint,fade) {
    const [left,top] = locate(x-a*.5,y+b,z-d*.5);
    const u=size*a*cos, v=size*a*sin*up, r=-size*d*sin, s=size*d*cos*up, height=b*rise*size;
    const rgb = paint.rgb;
    const mixed = (dark) => "rgb(" + Math.round(lerp(rgb[0]*dark,8,fade)) + "," + Math.round(lerp(rgb[1]*dark,15,fade)) + "," + Math.round(lerp(rgb[2]*dark,32,fade)) + ")";
    if (height > .15) {
      patch(left+u,top+v-.25,r,s,0,height+.3,fade?mixed(.65):paint.side);
      patch(left+r,top+s-.25,u,v,0,height+.3,fade?mixed(.82):paint.front);
    }
    patch(left,top,u,v,r,s,fade?mixed(1):paint.top);
  }
  function draw(item) {
    if(item.paint) {
      cuboid(item.x,item.y,item.z,item.w,item.h,item.d,item.paint,0);
    } else if(item.path) {
      ctx.beginPath();
      for (const point of item.path) ctx.lineTo(...locate(...point));
      ctx.strokeStyle=item.color;ctx.lineWidth=item.width*size;ctx.lineCap="round";ctx.stroke();
    } else if(item.shadow) {
      const [x,y]=locate(item.x,.08,item.z);
      ctx.save();
      ctx.transform(cos*size*item.w,sin*size*up*item.w,-sin*size*item.d,cos*size*up*item.d,x,y);
      const gradient=ctx.createRadialGradient(0,0,0,0,0,.73);
      gradient.addColorStop(0,"#15132eae"); gradient.addColorStop(.6,"#21183170"); gradient.addColorStop(1,"#25183100");
      ctx.fillStyle=gradient;ctx.fillRect(-.75,-.75,1.5,1.5);ctx.restore();
    } else {
      const [x,y]=locate(item.x,item.y,item.z);
      if (item.radius) {
        const r=item.radius*size;
        const gradient=ctx.createRadialGradient(x,y,0,x,y,r);
        gradient.addColorStop(0,item.color);gradient.addColorStop(1,item.color+"00");
        ctx.save();ctx.globalCompositeOperation="lighter";ctx.globalAlpha*=item.alpha;ctx.fillStyle=gradient;
        ctx.fillRect(x-r,y-r,2*r,2*r);ctx.restore();
      } else {
        ctx.fillStyle=item.color;ctx.beginPath();ctx.arc(x,y,item.r*size,0,TAU);ctx.fill();
      }
    }
  }

  if(t<.55) {
    ctx.globalAlpha=1-ease(clamp((t-.04)/.47));
    for(const item of shapes) if(item.section==="shell") draw(item);
  }
  if(t>0){
    // A blank plinth rotates into the white quiet zone.
    ctx.globalAlpha=ease(clamp((t-.09)/.52));
    const edge=12.3;
    cuboid(6,-.24,6,edge,.24,edge,blockColor("#ffffff"),0);
  }
  if(t<.31){
    ctx.globalAlpha=1-ease(clamp((t-.025)/.27));
    for(const item of shapes) if(item.section==="objects") draw(item);
  }
  ctx.globalAlpha=1;
  if(!t) return;
  const cells=proj.cells;
  ctx.globalAlpha=ease(clamp((t-.018)/.22));
  for(const m of cells){
    const k=ease(clamp((t-m.delay)/(1-m.delay)));
    const {x,y,z,w:a,h:b,d,paint} = m.from;
    const change=ease(clamp(k*1.9));
    const unit=lerp(.39,12.3*1.03/proj.grid,k);
    cuboid(lerp(x,m.x,k),lerp(y,0,k)+Math.sin(k*Math.PI)*m.lift,lerp(z,m.z,k),
      lerp(Math.min(1.95,a),unit,change),lerp(Math.min(1.8,b),.05,change),lerp(Math.min(d,1.95),unit,change),
      paint,ease(clamp((k-.45)*1.85)));
  }
  ctx.globalAlpha=1;
}

function makeCells(shapes, matrix) {
  const blocks = shapes.filter(obj => obj.section==="objects" && obj.paint && obj.h>.05 && obj.w<5);
  blocks.sort((a,b) => a.z-b.z || a.x-b.x);
  const cells=[];
  const step=12.3/(matrix.length+8), middle=(matrix.length-1)/2;
  matrix.forEach((row,i) => row.forEach((ink,j) => {
    if(ink) cells.push({ x:6+step*(j-middle),z:6+step*(i-middle) });
  }));
  // Match each row to the closest group of furniture. Multiple pieces can
  // emerge from one object but move independently on the way to their cells.
  const count = Math.ceil(cells.length / 8);
  for(let i=0;i<cells.length;i+=count){
    const stripe = cells.slice(i,i+count).sort((a,b)=>a.x-b.x);
    const starts=stripe.map((_,j)=>blocks[Math.floor((i+j)*blocks.length/cells.length)]).sort((a,b)=>a.x-b.x);
    stripe.forEach((cell,j)=>{
      cell.from=starts[j];
      cell.delay=.05+.16*cell.z/12+.05*Math.sin(i+j);
      cell.lift=.8+Math.abs(Math.sin(9*i+j))*1.6;
    });
  }
  return cells;
}

export function createRoom(canvas, currentSeason) {
  const ctx=canvas.getContext("2d");
  const still=document.createElement("canvas");
  const buffer=still.getContext("2d");
  let width=0, height=0, scale=1, yaw=.73, progress=0, transition=null, grid=49, lit=false;
  let shapes=workshop(currentSeason,false), cells=[], frame=0, idle=0, dead=false, dirty=true;
  let celebration=0;
  const reduced=() => document.documentElement.dataset.motion==="off" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function measure() {
    const parent = canvas.parentElement;
    const w=parent.clientWidth, h=parent.clientHeight;
    if (!w || !h) return;
    scale=Math.min(2, window.devicePixelRatio || 1);
    width=w; height=h;
    still.width=canvas.width=Math.round(width*scale);
    still.height=canvas.height=Math.round(height*scale);
    buffer.setTransform(scale,0,0,scale,0,0);
    ctx.setTransform(scale,0,0,scale,0,0);
    dirty=true;
  }
  function particles(now, front) {
    const winter=currentSeason==="winter", summer=currentSeason==="summer";
    const clock=now/1000;
    const glow=palette[currentSeason][1];
    ctx.save();
    for(let i=front?0:12;i<(front?12:72);i++){
      const phase=i*2.4;
      const x=width*((i*.61803+.04)%1)+Math.cos(phase+clock*.45)*9;
      const y=height*((i*.3461+.17+clock*(summer?-.054:.042)+2000)%1);
      const r=(winter ? .9:1.45)+(i%5)*.29;
      ctx.globalAlpha=(front ? .27:.56)+.16*Math.sin(i+clock*1.9);
      ctx.fillStyle=glow;
      ctx.beginPath();
      if(summer || winter) ctx.arc(x,y,r,0,TAU);
      else ctx.ellipse(x,y,r*1.55,r*.7,phase+clock*1.3,0,TAU);
      ctx.fill();
    }
    ctx.restore();
  }
  function welcome(now) {
    if(!celebration) return;
    const t=clamp((now-celebration)/2100);
    if(t===1){ celebration=0; return; }
    const [x,y]=projection(width,height,yaw,0).locate(5.2,3.1,2.2);
    ctx.save();
    ctx.globalAlpha=1-t;
    ctx.fillStyle="#fff5bd";
    for(let i=0;i<25;i++){
      const a=i*2.4, d=(20+(i%6)*9)*Math.sin(t*1.7);
      const dx=x+Math.cos(a)*d, dy=y+Math.sin(a)*d-t*70;
      const r=(2+i%3)*(1-t);
      ctx.fillRect(dx-r,dy-1,r*2,2);
      ctx.fillRect(dx-1,dy-r,2,r*2);
    }
    ctx.restore();
  }
  function stop() {
    cancelAnimationFrame(frame); clearTimeout(idle); frame=idle=0;
  }
  function request() {
    if(dead || document.hidden || frame) return;
    clearTimeout(idle); frame=requestAnimationFrame(draw);
  }
  function draw(now) {
    frame=0;
    if(dead || document.hidden || width===0) return;
    let done=null;
    const stillMode=reduced();
    if(transition){
      const t=stillMode?1:clamp((now-transition.start)/transition.duration);
      progress=lerp(transition.from, transition.goal, ease(t));
      if(t===1){
        done=transition.finish;
        transition=null;
        if(lit && !progress && !stillMode) celebration=now;
      }
    }
    ctx.clearRect(0,0,width,height);
    const view=projection(width,height,yaw*(1-progress),progress);
    if(!progress){
      if(dirty){
        buffer.clearRect(0,0,width,height);
        renderScene(buffer,width,height,view,shapes,0);
        dirty=false;
      }
      particles(stillMode?0:now,false);
      ctx.drawImage(still,0,0,width,height);
      particles(stillMode?0:now,true);
      welcome(now);
    } else {
      view.cells=cells;
      view.grid=grid;
      renderScene(ctx,width,height,view,shapes,progress);
    }
    if (done && progress===0) cells=[];
    done?.();
    if(transition || celebration) request();
    else if(!progress && !stillMode) idle=setTimeout(request,70);
  }
  function changeSeason(value) {
    currentSeason=value; shapes=workshop(value,lit); dirty=true; request();
  }
  function view(showQr, matrix, welcomeSeat, finish) {
    if(dead) return;
    if(lit!==welcomeSeat) {
      lit=welcomeSeat; changeSeason(currentSeason);
      if (lit && !progress && !reduced()) celebration=performance.now();
    }
    if(matrix){
      grid=matrix.length+8;
      cells=makeCells(shapes,matrix);
    }
    const goal=Number(showQr);
    transition={goal, from:progress, start:performance.now(), duration:Math.max(1,Math.abs(goal-progress)*1080), finish};
    if(showQr) celebration=0;
    request();
  }
  function visibility() { if(document.hidden) stop(); else if(progress!==1 || transition) request(); }
  const resize=new ResizeObserver(()=>{ measure(); request(); });
  resize.observe(canvas.parentElement);
  document.addEventListener("visibilitychange",visibility);
  measure(); request();
  return { season:changeSeason, view,
    turn(delta) {
      if(transition || progress) return;
      yaw=Math.max(.18,Math.min(1.39,yaw+delta*2.5));
      dirty=true; request();
    },
    destroy(){
      dead=true; stop(); resize.disconnect();
      document.removeEventListener("visibilitychange",visibility);
      transition=null; cells=[]; shapes=[]; still.width=still.height=1;
    }
  };
}

// A small brass-and-silk harbor airship, painted in a 240 x 90 local space.
// Its position follows the same wrapped horizon as the distant panorama.
const tau=2*Math.PI;
const smooth=x=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);};

export function paintAirship(ctx,view,time,horizon,period) {
  const {w,h,s,c,t,facing=0}=view;
  const opacity=1-smooth((t-.025)/.225);
  if(opacity<=0 || w<=0 || h<=0) return;
  const yaw=Math.atan2(s,c)-facing;
  // Match the panorama's angular scale. The craft is distant and drifts
  // slowly enough to stay visible as the viewer explores the harbor.
  const travel=h*.065*Math.sin(time*.056);
  const anchor=.19*w+yaw/tau*period+travel;
  const center=anchor-Math.floor(anchor/period)*period;
  const size=Math.min(h*.20,w*.34)/240;
  const y=horizon-.485*h+h*.006*Math.sin(time*.71);
  function ship(x) {
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(size,size);
    ctx.globalAlpha=opacity;
    ctx.lineJoin="round";
    ctx.lineCap="round";
    function path(points,fill,stroke,width=1) {
      ctx.beginPath();
      for(const [kind,...p] of points) {
        if(kind==="M") ctx.moveTo(...p);
        else if(kind==="L") ctx.lineTo(...p);
        else if(kind==="C") ctx.bezierCurveTo(...p);
        else if(kind==="Q") ctx.quadraticCurveTo(...p);
        else ctx.closePath();
      }
      if(fill) {ctx.fillStyle=fill;ctx.fill();}
      if(stroke) {ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
    }
    function line(x,y,X,Y,color,width=1) {
      path([["M",x,y],["L",X,Y]],null,color,width);
    }
    function ellipse(x,y,rx,ry,color,stroke) {
      ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,tau);
      ctx.fillStyle=color;ctx.fill();
      if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.9;ctx.stroke();}
    }
    const brass="#c69a58", light="#f5cf83", dark="#3f3540";
    const silk=ctx.createLinearGradient(0,-28,0,17);
    for(const [p,color] of [[0,"#4d5269"],[.12,"#ab9a8e"],[.27,"#d9bf9e"],
      [.44,"#a68f7e"],[.7,"#73656a"],[.9,"#464353"],[1,"#302f40"]])
      silk.addColorStop(p,color);
    const copper=ctx.createLinearGradient(0,12,0,30);
    copper.addColorStop(0,"#c59865");copper.addColorStop(.34,"#815341");
    copper.addColorStop(1,"#41343b");
    // Far tail planes and tension cables, behind the envelope.
    path([["M",87,-6],["L",104,-29],["Q",115,-31,119,-28],
      ["L",109,-4],["L",119,13],["L",109,15],["Z"]],"#665967",dark,1.5);
    path([["M",88,-4],["L",115,-13],["L",121,-9],["L",111,-2],["Z"]],"#a48a76",brass,1);
    line(103,-26,110,-8,light,.85);
    line(110,-8,117,-27,brass,.8);
    // Envelope silk and the narrow reflected rim.
    const hull=[["M",-120,-5],["C",-115,-19,-78,-30,-18,-29],
      ["C",42,-29,87,-18,106,-7],["Q",112,-3,106,1],
      ["C",73,17,23,19,-31,16],["C",-79,13,-111,6,-120,-5],["Z"]];
    path(hull,silk,dark,1.6);
    path([["M",-112,-10],["C",-88,-25,-37,-29,13,-26],
      ["C",-48,-26,-89,-20,-112,-10]],"#dfc8a6");
    // Fabric gores curve with the air envelope. Each rib has a thin
    // shadow and a warm glancing highlight.
    ctx.save();
    path(hull,null);
    ctx.clip();
    for(const x of [-102,-84,-62,-37,-10,18,44,67,85,99]) {
      const bend=6+12*(1-Math.abs(x)/120);
      path([["M",x-3,-31],["C",x-bend,-17,x-bend,4,x+3,19]],null,"#564953",1.15);
      path([["M",x-1,-31],["C",x-bend+2,-17,x-bend+2,4,x+5,19]],null,"#d2b494",.65);
    }
    path([["M",-121,-3],["C",-60,4,35,6,111,-4]],null,"#c39b66",1.4);
    path([["M",-111,2],["C",-38,14,46,14,103,2]],null,"#51434a",1.2);
    ctx.restore();
    // Suspension lines and the illuminated observation gondola.
    for(const [a,b] of [[-67,-47],[-43,-39],[32,19],[62,29]])
      line(a,10,b,24,"#a98a66",1.2);
    line(-68,12,31,25,"#65545a",.8);
    line(62,11,-47,25,"#65545a",.8);
    path([["M",-52,23],["Q",-51,19,-45,19],["L",24,19],
      ["Q",32,20,33,24],["L",28,30],["Q",-7,34,-43,30],["Z"]],copper,dark,1.4);
    line(-47,21,29,21,light,1);
    for(let i=0;i<8;i++) {
      const x=-42+i*8.8;
      ctx.fillStyle="#473641";ctx.fillRect(x,22,6.7,5.5);
      ctx.fillStyle=i%3===0 ? "#d6954d" : "#ffcb75";ctx.fillRect(x+1,23,4.7,3.5);
      line(x+1,23,x+5.4,23,"#ffe4a0",.7);
    }
    line(-37,31,23,31,brass,.9);
    // Propeller shaft, motion blur and two slim rotating blades.
    line(28,26,45,26,brass,1.6);
    ellipse(45,26,2.6,2.6,light,dark);
    ctx.save();ctx.translate(46,26);
    ctx.scale(.47,1);
    ctx.rotate(time*4.7);
    for(const a of [0,Math.PI]) {
      ctx.save();ctx.rotate(a);
      path([["M",0,0],["Q",-4,-4,-2,-11],["Q",2,-10,2,-3],["Z"]],
        "#a88968",dark,.8);
      ctx.restore();
    }
    ctx.restore();
    // Bow lamp and its diffuse atmospheric halo.
    const glow=ctx.createRadialGradient(-115,-4,0,-115,-4,11);
    glow.addColorStop(0,"rgba(255,220,142,.8)");
    glow.addColorStop(.26,"rgba(255,190,94,.35)");
    glow.addColorStop(1,"rgba(255,171,70,0)");
    ellipse(-115,-4,11,11,glow);
    ellipse(-117,-4,2.2,2.1,"#ffe6a4",brass);
    ellipse(113,-2,1.9,1.9,"#ff9761");
    ctx.restore();
  }
  // A second copy only appears if the viewport straddles the wrap seam.
  const reach=125*size;
  for(const x of [center-period,center,center+period])
    if(x+reach>=0 && x-reach<=w) ship(x);
}

// A fixed overhead deck map. World origin is the centre of the service dock.
// Draw once into a 1024 px square, at eight pixels per world unit.
export function paintHangarFloor(ctx) {
  const C=512, tau=2*Math.PI;
  let seed=71453;
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  function line(x,y,X,Y,width,color) {
    ctx.strokeStyle=color; ctx.lineWidth=width;
    ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(X,Y); ctx.stroke();
  }
  function ring(r,width,color) {
    ctx.strokeStyle=color; ctx.lineWidth=width;
    ctx.beginPath(); ctx.arc(C,C,r,0,tau); ctx.stroke();
  }
  function arc(r,a,b,width,color) {
    ctx.strokeStyle=color; ctx.lineWidth=width;
    ctx.beginPath(); ctx.arc(C,C,r,a,b); ctx.stroke();
  }
  function local(a,fn) {
    ctx.save(); ctx.translate(C,C); ctx.rotate(a); fn(); ctx.restore();
  }
  function bolt(x,y,r) {
    ctx.fillStyle="#070f18"; ctx.beginPath(); ctx.arc(x,y,r+.8,0,tau); ctx.fill();
    ctx.fillStyle="#426478"; ctx.beginPath(); ctx.arc(x,y,r,0,tau); ctx.fill();
    line(x-r*.55,y+.35,x+r*.55,y-.35,.8,"#102432");
    line(x-r*.55,y-r*.4,x+r*.2,y-r*.65,.7,"#7290a0");
  }
  ctx.save();
  // Feather only the perimeter. The central deck stays fully opaque.
  const fade=ctx.createRadialGradient(C,C,338,C,C,510);
  fade.addColorStop(0,"#ffffff"); fade.addColorStop(.65,"#ffffffed");
  fade.addColorStop(.88,"#ffffff72"); fade.addColorStop(1,"#ffffff00");
  ctx.fillStyle="#172b3b"; ctx.beginPath(); ctx.arc(C,C,510,0,tau); ctx.fill();
  // Rectangular armor panels run parallel to the hangar's service aisles.
  ctx.save(); ctx.beginPath(); ctx.arc(C,C,500,0,tau); ctx.clip();
  for(let y=0,row=0;y<1024;y+=64,row++) {
    for(let x=-96*(row%2);x<1024;x+=192) {
      const tone=Math.floor(random()*8);
      ctx.fillStyle="rgb("+(23+tone)+","+(40+tone)+","+(54+tone)+")";
      ctx.fillRect(x+1,y+1,190,62);
      line(x,y,x+192,y,2.1,"#091622");
      line(x+2,y+2,x+189,y+2,.9,"#385367");
      line(x,y,x,y+64,2.2,"#09141f");
      line(x+2,y+3,x+2,y+61,.9,"#304a5e");
      bolt(x+8,y+8,1.7); bolt(x+184,y+56,1.7);
    }
  }
  // Fine brushing and shallow scuffs, aligned with the deck plates.
  for(let i=0;i<1050;i++) {
    const x=random()*1024,y=random()*1024,len=1+random()**3*18;
    ctx.globalAlpha=.08+random()*.22;
    line(x,y,x+len,y+(random()-.5)*1.3,.45+random()*.5,
      i%3 ? "#7691a1" : "#060e18");
  }
  ctx.globalAlpha=1;
  ctx.restore();
  // Recessed concentric rails, with segmented inner lips and inset fasteners.
  for(const r of [159,181,264,280,365]) {
    ring(r,9,"#09151f");
    ring(r-3.2,1.15,"#466478");
    ring(r+3.2,1,"#263e50");
    ring(r,1.3,"#182c3c");
    for(let i=0;i<36;i++) {
      const a=i*tau/36;
      local(a,()=>{
        line(0,-r-2.6,0,-r+2.6,1.2,"#547184");
      });
    }
  }
  // Hazard paint in short arcs keeps the track from becoming a solid ring.
  for(const r of [193,293]) for(let sector=0;sector<8;sector++) {
    const a=sector*tau/8+.065, b=a+.24;
    arc(r,a,b,8,"#101a24");
    for(let j=0;j<8;j++) {
      const angle=a+.014+j*.029;
      local(angle,()=>{
        line(-2.6,-r-3.4,2.6,-r+3.4,2.9,"#b4893b");
      });
    }
  }
  // Flush grates and guide lamps are radial so they line up with the rails.
  for(let i=0;i<16;i++) {
    local(i*tau/16,()=>{
      ctx.fillStyle="#0a1723"; ctx.fillRect(-14,-245,28,45);
      ctx.strokeStyle="#456275"; ctx.lineWidth=1.4; ctx.strokeRect(-14,-245,28,45);
      for(let j=0;j<7;j++) {
        const y=-239+j*5.5;
        line(-10,y,10,y,1.6,"#304b60");
        line(-10,y+1,10,y+1,.7,"#182c3c");
      }
      bolt(-11,-242,1.25); bolt(11,-203,1.25);
    });
    local((i+.5)*tau/16,()=>{
      ctx.fillStyle="#0a1520"; ctx.fillRect(-4,-258,8,10);
      ctx.fillStyle="#1e5963"; ctx.fillRect(-3,-257,6,7);
      ctx.fillStyle="#60dfcc"; ctx.fillRect(-2,-256,4,5);
      ctx.fillStyle="#b5fff1"; ctx.fillRect(-1,-255,2,2);
      const glow=ctx.createRadialGradient(0,-254,0,0,-254,13);
      glow.addColorStop(0,"#5cf7df65"); glow.addColorStop(.35,"#2ad8c62c");
      glow.addColorStop(1,"#2ad8c600");
      ctx.fillStyle=glow; ctx.fillRect(-13,-267,26,26);
    });
  }
  // Soft contact occlusion around the circular platform.
  const shadow=ctx.createRadialGradient(C,C,124,C,C,155);
  shadow.addColorStop(0,"#02080ec9"); shadow.addColorStop(.59,"#02080e8c");
  shadow.addColorStop(1,"#02080e00");
  ctx.fillStyle=shadow; ctx.beginPath(); ctx.arc(C,C,155,0,tau); ctx.fill();
  // Destination-in masks the completed map, including paint and lamps.
  ctx.globalCompositeOperation="destination-in";
  ctx.fillStyle=fade; ctx.fillRect(0,0,1024,1024);
  ctx.restore();
}

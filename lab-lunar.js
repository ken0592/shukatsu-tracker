// Fixed structures on the lunar surface. Ground level is Y = -3.
export function buildLunar({box, beam, lathe, light}) {
  const hull=0xd9e4ec, edge=0x8499aa, frame=0x42566a, dark=0x233248;
  const gold=0xd6a14b, foil=0xf4c66b, copper=0x986336;
  const glass=0x397487, blue=0x5bc8e0, warm=0xffc57a, solar=0x254e89;

  // Habitation module and its circular footings.
  const hx=-21.7, hz=-8.3;
  lathe(hx,hz,[[-3.08,3.15],[-2.8,3.15,frame],[-2.55,2.98,edge],
    [-2.47,2.98,gold],[-2.36,2.92,dark],[-1.55,2.92,hull],
    [-1.42,2.96,edge],[-1.31,2.93,dark],[-.95,2.91,glass],
    [-.85,2.96,edge]],24);
  // Faceted transparent-looking glazing, with a lit interior.
  lathe(hx,hz,[[-.85,2.91],[-.12,2.7,glass],[.68,2.24,0x5599ab],
    [1.25,1.63,0x70b4c1],[1.65,.86,0x8bc9d0],[1.8,.12,edge]],24);
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/6, dx=Math.sin(a), dz=Math.cos(a);
    const at=(r,y)=>[hx+r*dx,y,hz+r*dz];
    const segments=[[2.92,-1.38],[2.91,-.85],[2.70,-.12],[2.24,.68],[1.63,1.25],[.86,1.65],[.12,1.8]];
    for(let j=1;j<segments.length;j++) {
      beam(...at(...segments[j-1]),...at(...segments[j]),.064,edge);
    }
    const b=(i+.5)*Math.PI/6;
    box(hx+2.92*Math.sin(b),-1.77,hz+2.92*Math.cos(b),.24,.22,.24,
      i%3 ? warm : blue,true);
  }
  lathe(hx,hz,[[1.78,.35],[1.92,.35,frame],[2.04,.24,foil],[2.1,0,edge]],16);
  light(hx,1.91,hz,blue,.62);
  // Radial doors and a short enclosed pressure tunnel to the pad.
  box(-18.86,-1.94,hz,.42,1.2,1.28,frame);
  box(-18.63,-1.95,hz,.08,.91,.91,glass);
  box(-18.57,-1.95,hz,.04,.87,.05,foil);
  for(let i=0;i<5;i++) {
    const x=-18.5+i*.34;
    box(x,-2.46,hz,.38,.18,1.19,frame);
    box(x,-2.08,hz,.35,.65,1.02,i%2 ? glass : hull);
    box(x,-1.71,hz,.38,.12,1.2,edge);
    for(const s of [-1,1]) box(x,-2.07,hz+s*.51,.24,.29,.045,warm,true);
  }
  light(-18.7,-1.34,hz,warm,.62);

  // Lunar lander with wide trussed legs and gold foil descent stage.
  const lx=22, lz=-8.4;
  for(let i=0;i<4;i++) {
    const a=(i+.5)*Math.PI/2, dx=Math.cos(a), dz=Math.sin(a);
    const fx=lx+3.3*dx, fz=lz+3.3*dz;
    lathe(fx,fz,[[-3.08,.68],[-2.98,.7,frame],[-2.82,.46,foil],[-2.76,.16,gold]],12);
    beam(fx,-2.76,fz,lx+1.42*dx,-.34,lz+1.42*dz,.17,foil);
    beam(fx,-2.76,fz,lx+1.66*dx,-1.67,lz+1.66*dz,.095,edge);
    beam(lx+2.42*dx,-1.54,lz+2.42*dz,lx+1.72*dx,-1.24,lz+1.72*dz,.11,gold);
  }
  lathe(lx,lz,[[-1.95,.63],[-1.72,.46,edge],[-1.39,.43,frame],[-1.25,1.45,dark],
    [-1.12,1.67,copper],[-.9,1.74,foil],[-.15,1.74,gold],
    [.08,1.53,foil],[.18,1.52,frame],[.26,1.27,edge],
    [1.12,1.27,hull],[1.75,.93,hull],[1.98,.56,edge],[2.04,0,hull]],16);
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/6, dx=Math.sin(a), dz=Math.cos(a);
    beam(lx+1.75*dx,-.9,lz+1.75*dz,lx+1.75*dx,-.16,lz+1.75*dz,.045,i%2 ? gold : copper);
    if(i%3===0) {
      box(lx+1.23*dx,.82,lz+1.23*dz,.4,.41,.4,glass);
      box(lx+1.28*dx,.85,lz+1.28*dz,.24,.23,.24,blue,true);
    }
  }
  beam(lx+.45,1.94,lz,lx+.45,2.95,lz,.067,edge);
  box(lx+.45,2.98,lz,.16,.16,.16,blue,true);
  light(lx+.45,3.05,lz,blue,.52);
  // Ladder on the descent stage.
  for(const s of [-1,1]) beam(lx+s*.26,-2.86,lz+2.58,lx+s*.26,.25,lz+1.65,.065,edge);
  for(let i=0;i<9;i++) {
    const f=i/8, z=lz+2.58-.93*f, y=-2.86+3.11*f;
    beam(lx-.26,y,z,lx+.26,y,z,.055,foil);
  }

  // Survey rover with six mesh wheels, instrument mast and camera heads.
  const rx=-23.2, rz=7.4;
  box(rx,-2.06,rz,2.12,.35,1.15,frame);
  box(rx,-1.79,rz,1.57,.23,.99,hull);
  box(rx,-1.62,rz,.8,.17,.67,gold);
  for(const s of [-1,1]) for(let i=0;i<3;i++) {
    const x=rx-.78+i*.78, z=rz+s*.76;
    beam(x,-2.1,rz+s*.44,x,-2.57,z,.11,edge);
    box(x,-2.64,z,.52,.63,.27,dark);
    box(x,-2.64,z+s*.15,.28,.32,.055,edge);
    box(x,-2.64,z+s*.19,.12,.15,.06,gold);
  }
  beam(rx-.48,-1.52,rz,rx-.48,-.35,rz,.09,edge);
  box(rx-.48,-.28,rz,.51,.28,.34,hull);
  box(rx-.48,-.26,rz+.18,.28,.16,.05,glass);
  light(rx-.48,-.26,rz+.2,blue,.38);

  // Deployable solar arrays, framed blue cells on tilted supports.
  for(const [x,z] of [[21,7.4],[-5,-25]]) {
    box(x,-2.88,z,3.8,.22,2.9,frame);
    beam(x,-2.78,z,x,-1.38,z,.18,edge);
    for(let i=0;i<4;i++) {
      const xx=x-1.48+i*.99;
      // Small strips form a shallow inclined panel with visible cell seams.
      for(let j=0;j<4;j++) {
        const zz=z-1.06+j*.7, yy=-1.6+j*.16;
        box(xx,yy,zz,.94,.09,.68,edge);
        box(xx,yy+.055,zz,.84,.035,.57,solar);
        box(xx,yy+.079,zz,.024,.018,.54,blue);
      }
    }
  }
  // Markers along the outer perimeter.
  for(const [x,z] of [[-17,16],[15,-20],[1,25]]) {
    lathe(x,z,[[-3.07,.32],[-2.9,.32,frame],[-2.77,.18,edge]],10);
    beam(x,-2.77,z,x,-1.86,z,.085,edge);
    box(x,-1.8,z,.19,.22,.19,warm,true);
    light(x,-1.7,z,warm,.4);
  }
}

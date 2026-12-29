// Desert range structures. All foundations meet the sand at Y = -3.
export function buildMesa({box, beam, lathe, light}) {
  const rock=0xa64d30, clay=0xc56c41, sand=0xd69762;
  const steel=0x76848a, dark=0x34434a, iron=0x573c32;
  const cream=0xe0c7a1, red=0xb84c32, gold=0xffb766;
  const glass=0x397a89, pale=0xe6e5cf;

  // Tracking antenna on a concrete turntable and a braced azimuth mount.
  const x=-21.9, z=-7.5;
  lathe(x,z,[[-3.3,3.05],[-2.77,3.05,rock],[-2.59,2.79,sand],
    [-2.55,2.46,cream],[-2.25,2.46,steel],[-2.13,2.2,dark],
    [-1.92,2.2,steel],[-1.89,1.6,iron]],24);
  box(x,-1.27,z,2.3,1.24,2.3,iron);
  box(x,-.57,z,2.5,.21,2.5,steel);
  for(const d of [-1,1]) {
    const xx=x+d*.94;
    beam(xx,-.48,z-1.05,xx,2.48,z,.27,steel);
    beam(xx,-.48,z+1.05,xx,2.48,z,.27,steel);
    beam(xx,-.41,z-.8,xx,1.63,z+.17,.12,cream);
    box(xx,2.41,z,.43,.52,.65,red);
  }
  beam(x-1.26,2.42,z,x+1.26,2.42,z,.42,dark);

  // Tilted parabolic reflector. A fine aluminium mesh follows a paraboloid
  // in a local coordinate system, so the dish has depth from every angle.
  const n=[-.32,.77,.55], u=[.865,0,.503], v=[.387,.639,-.665];
  const centre=[x,2.65,z], radius=3.35, depth=1.18;
  function dish(r,a) {
    const h=depth*(r/radius)**2, ca=Math.cos(a)*r, sa=Math.sin(a)*r;
    return centre.map((p,i)=>p+u[i]*ca+v[i]*sa+n[i]*h);
  }
  function link(a,b,width,color,lit) {
    beam(...a,...b,width,color,lit);
  }
  const rings=12, segments=28;
  for(let j=1;j<=rings;j++) {
    const r=radius*j/rings;
    for(let k=0;k<segments;k++) {
      const a=2*Math.PI*k/segments, b=2*Math.PI*(k+1)/segments;
      link(dish(r,a),dish(r,b),j===rings ? .15 : .105,j===rings ? cream : pale);
    }
  }
  for(let k=0;k<segments;k++) {
    const a=2*Math.PI*k/segments;
    for(let j=0;j<4;j++) {
      link(dish(radius*j/4,a),dish(radius*(j+1)/4,a),
        k%4===0 ? .15 : .065,k%4===0 ? steel : cream);
    }
  }
  const focus=centre.map((p,i)=>p+n[i]*2.37);
  for(let k=0;k<3;k++) {
    link(dish(radius,2*Math.PI*k/3),focus,.1,steel);
  }
  box(...focus,.34,.34,.34,red);

  // Weathered range control tower with an octagonal glazed lookout.
  const tx=21.3, tz=-5.2;
  box(tx,-2.89,tz,6,.43,5.1,rock);
  box(tx,-2.63,tz,5.7,.16,4.8,sand);
  box(tx,-1.84,tz,4.55,1.44,3.2,cream);
  box(tx,-1.07,tz,4.85,.19,3.47,iron);
  box(tx,-.86,tz,4.95,.2,3.62,red);
  box(tx,-.62,tz,2.44,.3,2.12,steel);
  for(const dx of [-1.04,1.04]) for(const dz of [-.86,.86]) {
    beam(tx+dx,-.45,tz+dz,tx+dx*.72,2.85,tz+dz*.72,.17,iron);
  }
  for(const s of [-1,1]) {
    beam(tx-1.02,-.4,tz+s*.83,tx+.76,2.75,tz+s*.6,.09,steel);
    beam(tx+1.02,-.4,tz+s*.83,tx-.76,2.75,tz+s*.6,.09,steel);
  }
  lathe(tx,tz,[[2.7,1.65],[2.84,1.98,iron],[3.03,1.98,cream],
    [3.12,1.66,dark],[3.24,1.66,red],[4.48,1.66,glass],
    [4.62,1.86,iron],[4.85,1.9,red],[5.05,1.44,cream],[5.17,0,red]],12);
  for(let k=0;k<12;k++) {
    const a=2*Math.PI*k/12, xx=tx+1.67*Math.sin(a), zz=tz+1.67*Math.cos(a);
    beam(xx,3.2,zz,xx,4.52,zz,.085,cream);
  }
  beam(tx,5.13,tz,tx,6.5,tz,.075,steel);
  box(tx,6.48,tz,.16,.18,.16,red,true);
  light(tx,6.55,tz,0xff5030,.48);
  for(let k=0;k<5;k++) {
    const xx=tx-1.72+k*.85;
    box(xx,-1.67,tz+1.61,.62,.65,.065,k%2 ? glass : gold,k%2===0);
  }
  light(tx,-1.48,tz+1.7,gold,.92);
  box(tx-2.3,-1.83,tz,.08,1.29,.71,red);
  // Exterior stair and safety rails.
  for(let i=0;i<7;i++) {
    box(tx-2.54-i*.19,-2.61-i*.043,tz+.15,.23,.13,.87,steel);
  }

  // Riveted water tank on the far side of the range.
  const wx=2.5, wz=-25;
  for(const dx of [-1,1]) for(const dz of [-1,1]) {
    box(wx+dx*1.45,-2.93,wz+dz*1.45,.65,.2,.65,sand);
    beam(wx+dx*1.45,-2.81,wz+dz*1.45,wx+dx*.87,2.37,wz+dz*.87,.18,iron);
  }
  for(const s of [-1,1]) {
    beam(wx-1.43,-2.6,wz+s*1.42,wx+.88,2.2,wz+s*.88,.09,steel);
    beam(wx+1.43,-2.6,wz+s*1.42,wx-.88,2.2,wz+s*.88,.09,steel);
    beam(wx+s*1.42,-2.6,wz-1.43,wx+s*.88,2.2,wz+.88,.09,steel);
  }
  lathe(wx,wz,[[2.15,.9],[2.42,1.64,iron],[2.53,1.68,steel],
    [2.7,1.68,red],[3.1,1.68,cream],[3.18,1.7,steel],[4.08,1.68,cream],
    [4.16,1.7,steel],[4.55,1.68,cream],[4.65,1.75,iron],[5.42,.18,red],[5.48,0,red]],20);
  // Low sedimentary outcrops and desert plants around the remaining sides.
  for(const [rx,rz,scale] of [[-24,7,1],[18,13,.8],[-12,-23,.75],[12,-22,.85]]) {
    for(let j=0;j<3;j++) {
      const xx=rx+(j-1)*.78*scale, zz=rz+(j%2)*.48*scale;
      const r=(1.05-j*.15)*scale;
      lathe(xx,zz,[[-3.26,r*.93],[-2.98,r,rock],[-2.78,r*.94,clay],
        [-2.57,r*.8,rock],[-2.38,r*.72,clay],[-2.22,r*.32,sand],[-2.2,0,clay]],7);
    }
  }
  const cactus=0x68815a, spine=0x9ba078;
  for(const [cx,cz,h] of [[-23,2,2.75],[-24,3.3,1.7],[23,6.3,2.15],
    [10,-24,2.1],[-8,23,2.5]]) {
    lathe(cx,cz,[[-3.14,.24],[-3+h-.18,.22,cactus],[-3+h,.13,spine],[-2.95+h,0,cactus]],10);
    for(const s of [-1,1]) {
      const y=-3+h*(s===1?.54:.35), end=cx+s*.64;
      beam(cx,y,cz,end,y+.19,cz,.23,cactus);
      lathe(end,cz,[[y+.15,.12],[y+.75,.12,cactus],[y+.87,.04,spine],[y+.88,0,cactus]],8);
    }
  }
}

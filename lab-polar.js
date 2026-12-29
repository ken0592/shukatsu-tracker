// Polar research outpost. Snow surface is Y = -3; the launch deck is central.
export function buildPolar({box, beam, lathe, light}) {
  const snow=0xe2eff8, frost=0xb5d5e8, ice=0x73abc9;
  const steel=0x64839b, dark=0x24394e, red=0xb84632, trim=0xf28546;
  const warm=0xffbd67, white=0xd9e9f5, teal=0x397b87;

  // Raised winter station, with foundation piles and a snow covered gable.
  const hx=-22, hz=-8.5;
  for(const dx of [-2.45,2.45]) for(const dz of [-2.5,2.5]) {
    box(hx+dx,-2.65,hz+dz,.34,1.1,.34,dark);
    box(hx+dx,-3.03,hz+dz,.76,.25,.76,steel);
  }
  box(hx,-2.06,hz,6.7,.35,7.2,dark);
  box(hx,-1.84,hz,6.8,.12,7.3,steel);
  box(hx,-.38,hz,5.8,2.84,5.7,red);
  box(hx,-1.48,hz,5.86,.16,5.75,trim);
  box(hx,.87,hz,5.86,.14,5.76,dark);
  for(const side of [-1,1]) {
    for(let i=0;i<5;i++) {
      const x=hx-2.34+i*1.16, z=hz+side*2.87;
      box(x,-.19,z,.86,1.03,.12,dark);
      box(x,-.16,z+side*.071,.68,.8,.045,warm,true);
      box(x,-.16,z+side*.098,.042,.83,.045,steel);
      box(x,-.7,z+side*.08,.94,.08,.19,snow);
    }
    for(let i=0;i<4;i++) {
      const z=hz-1.95+i*1.3, x=hx+side*2.92;
      box(x,-.19,z,.12,1.03,.86,dark);
      box(x+side*.071,-.16,z,.045,.8,.68,warm,true);
      box(x+side*.09,-.16,z,.05,.83,.042,steel);
    }
  }
  // Stepped sloping roof with a thin layer of snow and eaves.
  for(let i=0;i<12;i++) {
    const d=6.8-i*.55, y=1.02+i*.125;
    box(hx,y,hz,d,.17,6.5, i===0 ? dark : red);
    box(hx,y+.13,hz,d-.035,.12,6.53,snow);
  }
  box(hx+2,-1.34,hz+2.97,.74,1.05,.17,dark);
  box(hx+2,-1.1,hz+3.07,.48,.45,.06,warm,true);
  for(let i=0;i<4;i++)
    box(hx+2,-1.91-i*.22,hz+3.42+i*.22,1,.14,.36,steel);
  box(hx-1.7,2.5,hz-.9,.52,1.35,.52,dark);
  box(hx-1.7,3.18,hz-.9,.72,.14,.72,snow);
  light(hx+2,-.25,hz+3.12,warm,.82);

  // A radio mast with crossed braces, aerials and an illuminated beacon.
  const mx=-17.8, mz=-15.4;
  box(mx,-2.9,mz,2.2,.25,2.2,steel);
  for(const dx of [-1,1]) for(const dz of [-1,1]) {
    beam(mx+dx*.8,-2.7,mz+dz*.8,mx+dx*.16,7.1,mz+dz*.16,.11,steel);
  }
  for(let i=0;i<7;i++) {
    const y=-2.5+i*1.35, a=.78-i*.09, b=a-.09;
    for(const s of [-1,1]) {
      beam(mx-a,y,mz+s*a,mx+b,y+1.35,mz+s*b,.07,steel);
      beam(mx+s*a,y,mz-a,mx+s*b,y+1.35,mz+b,.07,steel);
    }
  }
  beam(mx,6.6,mz,mx,8.4,mz,.095,steel);
  beam(mx-1.1,6.4,mz,mx+1.1,6.4,mz,.09,steel);
  box(mx,8.44,mz,.22,.26,.22,0xff4434,true);
  light(mx,8.5,mz,0xff4434,.55);

  // Snow laden conifers in a sheltered research garden on the right.
  function tree(x,z,height,radius) {
    const base=-3.05;
    lathe(x,z,[[base,.2],[base+height*.58,.12,0x64452c]],7);
    for(let k=0;k<4;k++) {
      const y=base+height*(.13+k*.17), r=radius*(1-k*.19);
      const top=y+height*(.39-k*.025);
      lathe(x,z,[[y,r*.76],[y+.045,r,teal],
        [y+height*.11,r*.68,0x23666c],[top,0,teal]],9);
      lathe(x,z,[[y+height*.052,r*.92],[y+height*.085,r*.94,snow],
        [y+height*.16,r*.54,frost],[top+.03,0,snow]],9);
    }
  }
  for(const [x,z,h,r] of [[22,-9,5.9,1.32],[24,-5,4.8,1.18],
      [21,-2.2,4.3,1.06],[23,1.5,5.2,1.27],[20,5.6,3.7,.97]]) {
    tree(x,z,h,r);
  }
  // Low snow berm and markers around the garden.
  for(let i=0;i<13;i++) {
    const x=20+(i*7%9)*.53, z=-11+(i*11%19)*.95;
    const r=.42+(i%4)*.14;
    lathe(x,z,[[-3.18,r*.8],[-3,r,snow],[-2.76,r*.58,frost],[-2.68,0,snow]],7);
  }
  for(const z of [-10,-5,0,5]) {
    box(19.4,-2.35,z,.1,1.35,.1,trim);
    box(19.4,-1.74,z,.14,.18,.14,white);
  }

  // Tracked snow vehicle on the near side of the outpost.
  const bx=-12.8, bz=17.4;
  for(const side of [-1,1]) {
    box(bx+side*1.05,-2.57,bz,.48,.78,3.1,dark);
    for(let i=0;i<6;i++) {
      box(bx+side*1.06,-2.16,bz-1.3+i*.52,.51,.09,.12,steel);
      box(bx+side*1.3,-2.58,bz-1.29+i*.51,.035,.43,.24,steel);
    }
  }
  box(bx,-2.1,bz,2.16,.53,3.2,trim);
  box(bx,-1.49,bz-.27,1.8,.8,1.83,red);
  box(bx,-1.08,bz-.27,1.7,.57,1.73,teal);
  box(bx,-.74,bz-.27,1.96,.19,1.98,snow);
  box(bx,-1.04,bz+.61,1.43,.38,.04,warm,true);
  box(bx,-1.6,bz+1.39,1.7,.16,.14,warm,true);
  light(bx,-1.57,bz+1.5,warm,.66);

  // Ice cores and red survey flags on the far side of the launch site.
  for(let i=0;i<9;i++) {
    const x=-7+i*1.7, z=-24-(i%3)*.55;
    const h=.6+(i*7%5)*.33, r=.58+(i%3)*.14;
    lathe(x,z,[[-3.2,r],[-3+h*.62,r*.77,ice],[-3+h,r*.24,frost],
      [-3+h*1.16,0,snow]],6);
  }
  for(let i=0;i<4;i++) {
    const x=-5+i*3.4, z=22.8;
    box(x,-2.15,z,.07,1.7,.07,steel);
    box(x+.3,-1.46,z,.61,.35,.045,red);
  }
}

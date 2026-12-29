// Fixed harbor structures beyond the launch deck. Sea level is Y = -3.
export function buildPort({box, beam, light, lathe}) {
  const concrete=0x46546a, rock=0x35445a, steel=0x728da0, dark=0x1d3145;
  const white=0xe2e8e9, red=0xb64a32, gold=0xffbb63, cyan=0x83e6ff;
  const green=0x46edaa;

  // Lighthouse on a narrow stone breakwater.
  box(-21.5,-3.02,-11,7.3,1.0,9.2,rock);
  box(-21.5,-2.48,-11,6.8,.22,8.8,concrete);
  box(-21.5,-2.32,-11,6.45,.12,8.35,steel);
  for(let i=0;i<19;i++) {
    const x=-25.7+(i%5)*1.78, z=-15.6+Math.floor(i/5)*2.85;
    if(x>-24.9 && x<-18 && z>-15 && z<-6.6) continue;
    const r=.45+(i*7%9)*.075;
    lathe(x,z,[[-3.65,r*.85],[-3.03,r,rock],[-2.8,r*.53,concrete],[-2.72,0,rock]],7);
  }
  // Conical tower, alternating painted bands, gallery and lantern glazing.
  const x=-22, z=-12.1;
  lathe(x,z,[[-2.3,1.55],[-1.9,1.55,concrete],[-1.72,1.4,steel],
    [-.2,1.17,white],[.7,1.09,red],[2.1,.98,white],[3,.92,red],
    [4.65,.83,white],[4.82,1.4,dark],[5.02,1.45,steel],[5.15,1.35,red],
    [5.24,1.27,steel],[5.26,.89,dark],[6.7,.89,0x78b6c5,true],
    [6.78,1.13,dark],[6.91,1.13,red],[7.65,.35,red],[7.9,.06,steel]],20);
  for(let k=0;k<8;k++) {
    const a=k*Math.PI/4, b=(k+1)*Math.PI/4;
    const dx=Math.sin(a), dz=Math.cos(a);
    beam(x+.9*dx,5.22,z+.9*dz,x+.9*dx,6.73,z+.9*dz,.075,dark);
    beam(x+1.28*dx,5.22,z+1.28*dz,x+1.28*dx,5.82,z+1.28*dz,.055,steel);
    beam(x+1.28*dx,5.82,z+1.28*dz,x+1.28*Math.sin(b),5.82,z+1.28*Math.cos(b),.05,steel);
  }
  box(x,5.94,z,.42,.92,.42,gold,true);
  light(x,6.05,z,gold,1.5,"lighthouse");
  light(x,7.96,z,0xff412a,.53);
  // Keeper's house, hipped roof, windows and a short entrance stair.
  box(-19.75,-1.23,-9.8,2.3,2.05,2.2,white);
  box(-19.75,-.23,-9.8,2.62,.18,2.52,dark);
  box(-19.75,-.04,-9.8,2.4,.24,2.32,red);
  box(-19.75,.17,-9.8,2.05,.22,1.95,red);
  box(-19.75,.35,-9.8,1.48,.17,1.4,red);
  box(-19.75,.47,-9.8,1.15,.12,1.1,red);
  for(const xx of [-20.5,-19]) {
    box(xx,-1.04,-8.67,.52,.78,.05,dark);
    box(xx,-1.02,-8.63,.38,.57,.05,gold,true);
    box(xx,-1.02,-8.59,.04,.58,.06,dark);
  }
  box(-19.75,-1.45,-8.65,.52,1.5,.08,red);
  box(-19.75,-2.19,-8.14,1,.18,.7,concrete);
  light(-19.75,-.7,-8.5,gold,.65);

  // Survey office on piles. Glazed observation deck faces the launch pad.
  const hx=21.55, hz=-1.6;
  for(const dx of [-2.65,2.65]) for(const dz of [-2,2]) {
    box(hx+dx,-2.46,hz+dz,.43,1.17,.43,dark);
    box(hx+dx,-2.25,hz+dz,.68,.34,.68,steel);
  }
  box(hx,-1.78,hz,6.65,.4,5.25,dark);
  box(hx,-1.53,hz,6.9,.12,5.5,steel);
  box(hx,-1.42,hz,6.6,.1,5.18,concrete);
  box(hx,-.49,hz,3.8,1.8,2.8,white);
  box(hx,.25,hz,3.96,.28,2.95,dark);
  box(hx,.82,hz,4.03,.87,3.03,0x28566a);
  box(hx,1.35,hz,4.25,.23,3.24,dark);
  box(hx,1.53,hz,4.45,.13,3.46,steel);
  for(let i=0;i<6;i++) {
    const xx=hx-1.64+i*.655;
    for(const s of [-1,1]) {
      box(xx,.82,hz+s*1.53,.51,.59,.045,i%3===0 ? gold : cyan,true);
      box(xx+.29,.82,hz+s*1.57,.09,.83,.06,dark);
    }
  }
  for(let i=0;i<4;i++) for(const s of [-1,1]) {
    box(hx+s*2.04,.82,hz-1.08+i*.72,.04,.59,.54,i%2?cyan:gold,true);
  }
  box(hx-1.94,-.69,hz,.08,1.38,.75,red);
  // Deck rails with short luminous bollards.
  for(const zz of [hz-2.54,hz+2.54]) {
    beam(hx-3.25,-.62,zz,hx+3.25,-.62,zz,.075,steel);
    for(let i=0;i<=5;i++) {
      const xx=hx-3.25+i*1.3;
      beam(xx,-1.38,zz,xx,-.58,zz,.075,steel);
      if(i===0 || i===5) {
        box(xx,-.48,zz,.15,.18,.15,gold,true);
        light(xx,-.4,zz,gold,.57);
      }
    }
  }
  // Trussed antenna and parabolic dish, made of concentric facets.
  const ax=hx+1, az=hz-.22;
  for(const dx of [-.45,.45]) for(const dz of [-.45,.45]) {
    beam(ax+dx,1.59,az+dz,ax+dx*.34,5.35,az+dz*.34,.1,steel);
  }
  for(let i=0;i<4;i++) {
    const y=1.8+i*.83, a=.44-i*.066, b=a-.066;
    for(const s of [-1,1]) {
      beam(ax-a,y,az+s*a,ax+b,y+.83,az+s*b,.075,steel);
      beam(ax+s*a,y,az-a,ax+s*b,y+.83,az+b,.075,steel);
    }
  }
  lathe(ax,az,[[5.17,.18],[5.45,.32,dark],[5.6,.3,steel],
    [5.77,.72,white],[6.11,1.16,white],[6.22,1.19,steel],
    [6.15,.91,white],[5.98,.53,white],[5.91,.15,white]],16);
  beam(ax,5.98,az,ax,6.65,az,.09,dark);
  box(ax,6.67,az,.2,.2,.2,cyan,true);
  light(ax,6.65,az,cyan,.56);
  beam(hx-1.25,1.6,hz,hx-1.25,3.52,hz,.08,steel);
  box(hx-1.25,3.57,hz,.14,.19,.14,0xff3828,true);
  light(hx-1.25,3.62,hz,0xff3828,.48);
  light(hx,.85,hz+1.65,cyan,1.14);

  // Gangway linking the instruments to the launch deck.
  for(const s of [-1,1]) {
    const zz=hz+s*.69;
    beam(17.17,.08,zz,19.35,-1.38,zz,.16,dark);
    beam(17.17,.89,zz,19.35,-.57,zz,.072,steel);
    for(let i=0;i<5;i++) box(17.17+.545*i,.48-.365*i,zz,.063,.86,.063,steel);
  }
  for(let i=0;i<10;i++) box(17.25+i*.225,.1-i*.158,hz,.26,.14,1.35,concrete);

  // Harbor tug, compact wheelhouse and a stacked black-and-orange funnel.
  const bx=-28.9, bz=9.2;
  box(bx,-2.88,bz,2.25,.72,4.25,dark);
  box(bx,-2.66,bz-.1,2.38,.25,4.18,red);
  box(bx,-2.48,bz-.2,2.18,.18,3.98,steel);
  // Narrow stem and rub rails.
  box(bx,-2.84,bz-2.22,1.55,.62,.57,dark);
  box(bx,-2.83,bz-2.56,.8,.52,.36,dark);
  for(const s of [-1,1]) {
    beam(bx+s*1.14,-2.65,bz+1.85,bx+s*1.14,-2.65,bz-1.95,.12,dark);
    beam(bx+s*1.05,-2.11,bz+1.72,bx+s*1.05,-2.11,bz-1.85,.07,steel);
    for(let i=0;i<5;i++) box(bx+s*1.19,-2.69,bz-1.6+i*.76,.15,.33,.3,dark);
  }
  box(bx,-1.89,bz-.5,1.7,1.1,1.94,white);
  box(bx,-1.24,bz-.5,1.84,.16,2.06,dark);
  box(bx,-.87,bz-.5,1.74,.63,1.96,0x35778a);
  box(bx,-.49,bz-.5,1.95,.17,2.15,white);
  for(let i=0;i<3;i++) {
    box(bx-.54+i*.54,-.84,bz-1.495,.39,.4,.04,gold,true);
    for(const s of [-1,1]) box(bx+s*.88,-.84,bz-1.13+i*.62,.04,.4,.44,cyan,true);
  }
  lathe(bx,bz+1.17,[[-2.37,.37],[-1.32,.37,red],[-1.19,.4,gold],[-.88,.4,dark]],12);
  beam(bx,-.39,bz-.6,bx,1.08,bz-.6,.085,steel);
  beam(bx-.55,.65,bz-.6,bx+.55,.65,bz-.6,.055,steel);
  box(bx,1.13,bz-.6,.15,.16,.15,white,true);
  light(bx,1.16,bz-.6,white,.4);
  light(bx,-.82,bz-1.56,gold,.7);

  // Channel markers on the remaining sides of the launch site.
  for(const [xx,zz,col] of [[-3,25,green],[5,-27,0xff4732]]) {
    lathe(xx,zz,[[-3.55,.54],[-3.22,.73,dark],[-3.05,.68,col],
      [-2.75,.4,dark],[-2.6,.34,col]],12);
    beam(xx,-2.65,zz,xx,-1.18,zz,.13,steel);
    box(xx,-1.04,zz,.32,.3,.32,col,true);
    light(xx,-1,zz,col,.68);
  }
}

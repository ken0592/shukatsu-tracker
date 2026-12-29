// A moonlit whale shark. Coordinates are in body lengths, with +y down and
// +z toward the viewer. All markings live on the curved skin surface.
const PI = Math.PI, TAU = 2*PI;
const { sin, cos, sqrt, max, min } = Math;
const clamp = n => min(1, max(0, n));
const fract = n => n-Math.floor(n);
const random = n => fract(sin(n*83.171+21.37)*41931.771);

// x, vertical radius, lateral radius, centre height
const body = [
  [-.992,.006,.008,-.005],[-.982,.102,.19,-.012],[-.946,.176,.287,-.019],
  [-.865,.221,.344,-.030],[-.72,.246,.365,-.040],[-.52,.258,.350,-.043],
  [-.29,.249,.309,-.036],[-.04,.217,.254,-.024],[.18,.168,.199,-.008],
  [.37,.116,.142,.012],[.53,.071,.084,.025],[.65,.045,.048,.026],
  [.715,.023,.026,.022]
];
function section(x) {
  let i=0;
  while (i<body.length-2 && x>body[i+1][0]) i++;
  const a=body[i], b=body[i+1], before=body[max(0,i-1)], after=body[min(body.length-1,i+2)];
  const d=b[0]-a[0], t=clamp((x-a[0])/d), t2=t*t, t3=t2*t;
  const out=[];
  for (let k=1; k<4; k++) {
    const m0=(b[k]-before[k])/(b[0]-before[0])*d;
    const m1=(after[k]-a[k])/(after[0]-a[0])*d;
    out.push((2*t3-3*t2+1)*a[k] + (t3-2*t2+t)*m0 +
      (-2*t3+3*t2)*b[k] + (t3-t2)*m1);
  }
  return out;
}

export function drawWhale(ctx, { time=0, pitch=0, turn=0 }={}) {
  ctx.save();
  const alpha=ctx.globalAlpha;
  const angle=clamp(pitch)*PI/2, cp=cos(angle), sp=sin(angle);
  const ct=cos(turn), st=sin(turn);
  const wave=x => {
    const t=clamp((x+.30)/1.30);
    return .124*t*t*sin(time*2.15-x*4.0);
  };
  function point(x,y,z) {
    // Rotate the body about its vertical axis, then raise the camera.
    const xx=x*ct+z*st, zz=-x*st+z*ct;
    return [xx, y*cp+zz*sp];
  }
  function skin(x, theta, lift=0) {
    const [ry,rz,cy]=section(x);
    return point(x,cy+(ry+lift)*cos(theta),wave(x)+(rz+lift)*sin(theta));
  }
  function visible(x,theta) {
    const [ry,rz]=section(x);
    return (sin(theta)/max(.01,rz)*ct)*cp - cos(theta)/max(.01,ry)*sp;
  }
  function path(points, close=false) {
    ctx.beginPath();
    for (const p of points) {
      if (p.length===2) { const v=point(...p[1]); if(p[0]==="M")ctx.moveTo(...v); else ctx.lineTo(...v); }
      else if (p[0]==="C") {
        const a=point(...p[1]), b=point(...p[2]), c=point(...p[3]);
        ctx.bezierCurveTo(...a,...b,...c);
      } else if (p[0]==="Q") {
        const a=point(...p[1]), b=point(...p[2]);
        ctx.quadraticCurveTo(...a,...b);
      }
    }
    if (close) ctx.closePath();
  }
  function gradient(a,b,stops) {
    const g=ctx.createLinearGradient(...point(...a),...point(...b));
    for (const [offset,color] of stops) g.addColorStop(offset,color);
    return g;
  }
  const M=p=>["M",p], L=p=>["L",p], C=(a,b,c)=>["C",a,b,c], Q=(a,b)=>["Q",a,b];
  const finPaint = (side, dark=false) => gradient([-.4,-.48,side*.12],[.15,.34,side*.45],[
    [0,"#83eced"],[.22,dark?"#196480":"#268eab"],[.56,"#164765"],[.82,"#102d51"],[1,"#668fa4"]
  ]);
  function fin(shape, side, dark=false) {
    path(shape,true);
    ctx.fillStyle=finPaint(side,dark); ctx.fill();
    ctx.strokeStyle="rgba(120,218,228,.40)"; ctx.lineWidth=.0035; ctx.stroke();
  }
  const tailZ=x=>wave(x);
  const tailShape=[
    M([.59,.022,tailZ(.59)]),
    C([.72,-.005,tailZ(.72)],[.79,-.24,tailZ(.83)],[.997,-.487,tailZ(.997)]),
    C([.975,-.30,tailZ(.98)],[.88,-.105,tailZ(.89)],[.797,.013,tailZ(.8)]),
    C([.87,.095,tailZ(.86)],[.95,.203,tailZ(.94)],[.958,.304,tailZ(.96)]),
    C([.82,.267,tailZ(.84)],[.73,.129,tailZ(.73)],[.64,.071,tailZ(.64)]),
    L([.59,.022,tailZ(.59)])
  ];
  fin(tailShape,1,true);
  // Fine rays in the unequal caudal lobes.
  ctx.save(); path(tailShape,true); ctx.clip();
  ctx.strokeStyle="rgba(111,218,226,.30)"; ctx.lineWidth=.003;
  for (let i=0; i<11; i++) {
    const x=.815+i*.015, y=-.13-i*.032;
    path([M([.696,.035,tailZ(.70)]),Q([x-.045,y*.42,tailZ(x)],[x,y,tailZ(x)])]); ctx.stroke();
  }
  for (let i=0; i<7; i++) {
    const x=.79+i*.022, y=.105+i*.031;
    path([M([.70,.046,tailZ(.70)]),Q([x-.015,y*.7,tailZ(x)],[x,y,tailZ(x)])]); ctx.stroke();
  }
  ctx.restore();

  function pectoral(side) {
    const z=n=>side*n+wave(-.25);
    return [
      M([-.48,.075,z(.19)]),
      C([-.43,.112,z(.35)],[-.23,.206,z(.55)],[.018,.233,z(.604)]),
      C([-.032,.205,z(.52)],[-.04,.147,z(.38)],[-.095,.085,z(.20)]),
      Q([-.25,.055,z(.20)],[-.48,.075,z(.19)])
    ];
  }
  const near=ct>=0 ? 1 : -1;
  fin(pectoral(-near),-near,true);
  // Rear paired fins and the two dorsals.
  for (const s of [-1,1]) {
    fin([M([.20,.07,wave(.2)+s*.10]),
      Q([.25,.14,wave(.25)+s*.29],[.41,.18,wave(.41)+s*.30]),
      Q([.38,.10,wave(.38)+s*.16],[.35,.055,wave(.35)+s*.08])],s,true);
  }
  const dorsal=[
    M([-.39,-.225,wave(-.39)]),
    C([-.34,-.33,wave(-.34)],[-.25,-.482,wave(-.25)],[-.15,-.523,wave(-.15)]),
    C([-.13,-.438,wave(-.13)],[-.055,-.30,wave(-.055)],[.006,-.207,wave(.006)]),
    Q([-.19,-.20,wave(-.19)],[-.39,-.225,wave(-.39)])
  ];
  const dorsal2=[
    M([.265,-.108,wave(.265)]),
    Q([.31,-.225,wave(.31)],[.38,-.239,wave(.38)]),
    Q([.389,-.17,wave(.389)],[.438,-.085,wave(.438)]),
    L([.265,-.108,wave(.265)])
  ];
  fin(dorsal2,near);
  fin(dorsal,near);

  // Build the silhouette from the projected cross-sections. Sampling the
  // actual envelope keeps the blunt head broad even during the camera orbit.
  const upper=[], lower=[];
  for (let i=0; i<=72; i++) {
    const x=body[0][0]+(body.at(-1)[0]-body[0][0])*i/72;
    const [ry,rz,cy]=section(x);
    let hi=null, lo=null;
    for (let j=0; j<48; j++) {
      const theta=TAU*j/48;
      const p=point(x,cy+ry*cos(theta),wave(x)+rz*sin(theta));
      if (!hi || p[1]<hi[1]) hi=p;
      if (!lo || p[1]>lo[1]) lo=p;
    }
    upper.push(hi); lower.push(lo);
  }
  ctx.beginPath();
  ctx.moveTo(...upper[0]);
  for (const p of upper.slice(1)) ctx.lineTo(...p);
  for (const p of lower.reverse()) ctx.lineTo(...p);
  ctx.closePath();
  const top=min(...upper.map(p=>p[1])), bottom=max(...lower.map(p=>p[1]));
  const grad=ctx.createLinearGradient(-.34,top,-.28,bottom);
  grad.addColorStop(0,"#398da6");
  grad.addColorStop(.10,"#1f6b8d");
  grad.addColorStop(.29,"#184a71");
  grad.addColorStop(.53,sp>.8?"#163a61":"#275b7a");
  grad.addColorStop(.71,sp>.8?"#21577a":"#6c9aab");
  grad.addColorStop(.86,sp>.8?"#296985":"#b5d1ce");
  grad.addColorStop(1,sp>.8?"#438ba0":"#e1e8ce");
  ctx.fillStyle=grad; ctx.fill();
  ctx.save(); ctx.clip();
  // Diffuse moonlight across the crown and a cool shadow along the tail.
  const glow=ctx.createRadialGradient(-.58,top+.045,.01,-.45,top+.06,.82);
  glow.addColorStop(0,"rgba(121,226,222,.31)");
  glow.addColorStop(.48,"rgba(69,169,195,.10)");
  glow.addColorStop(1,"rgba(24,64,105,0)");
  ctx.fillStyle=glow; ctx.fillRect(-1.2,-.75,2.4,1.5);
  const shade=ctx.createLinearGradient(-.1,0,.72,0);
  shade.addColorStop(0,"rgba(11,28,64,0)");
  shade.addColorStop(1,"rgba(11,28,64,.35)");
  ctx.fillStyle=shade; ctx.fillRect(-1.2,-.75,2.4,1.5);

  // Broken, pale transverse bars run between the characteristic spot rows.
  for (let i=0; i<17; i++) {
    const x=-.86+i*.087;
    for (let j=0; j<14; j++) {
      const theta=.14+j*TAU/14, span=.21;
      if (visible(x,theta+span/2)<=0 || random(i*31+j)<.28) continue;
      ctx.beginPath();
      for (let k=0; k<=5; k++) {
        const a=theta+span*k/5;
        const p=skin(x+.012*sin(a*2+i*.7),a,.002);
        if (!k) ctx.moveTo(...p); else ctx.lineTo(...p);
      }
      ctx.strokeStyle="rgba(151,221,221,.43)"; ctx.lineWidth=.0032; ctx.stroke();
    }
  }
  // Longitudinal rows of irregular cream spots, with small secondary flecks.
  for (let i=0; i<24; i++) for (let j=0; j<18; j++) {
    const id=i*29+j, x=-.933+i*.068+(random(id+1)-.5)*.022;
    const theta=TAU*(j+.28*(i%2)+(random(id+202)-.5)*.28)/18;
    const facing=visible(x,theta);
    if (x>.67 || facing<=0 || cos(theta)>.64 || random(id+53)<.08) continue;
    const rx=.008+random(id+13)*.011, rt=.031+random(id+431)*.052;
    ctx.beginPath();
    for (let k=0; k<9; k++) {
      const a=TAU*k/8, irregular=.85+.25*random(id*9+k%8);
      const p=skin(x+rx*cos(a)*irregular,theta+rt*sin(a)*irregular,.003);
      if (!k) ctx.moveTo(...p); else ctx.lineTo(...p);
    }
    ctx.closePath();
    ctx.globalAlpha=alpha*min(.94,.62+facing*.11);
    ctx.fillStyle=random(id+66)>.75 ? "#fff1c9" : "#bce6df"; ctx.fill();
  }
  ctx.globalAlpha=alpha;
  // Broken, softly lit caustics skim the dorsal surface.
  ctx.strokeStyle="rgba(127,237,231,.20)"; ctx.lineWidth=.003;
  for (let i=0; i<19; i++) {
    const x=-.9+random(i+907)*1.46;
    const theta=PI*.73+random(i+303)*PI*.55;
    if (visible(x,theta)<=0) continue;
    ctx.beginPath();
    for (let k=0; k<=5; k++) {
      const p=skin(x+k*.012,theta+.027*sin(k*.9+i),.004);
      if (!k) ctx.moveTo(...p); else ctx.lineTo(...p);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Dorsal ridge and the near pectoral overlap the body at their roots.
  fin(dorsal2,near);
  fin(dorsal,near);
  fin(pectoral(near),near);
  ctx.save(); path(pectoral(near),true); ctx.clip();
  ctx.strokeStyle="rgba(137,220,216,.26)"; ctx.lineWidth=.0028;
  for (let i=0; i<8; i++) {
    const s=near, x=-.37+i*.036;
    path([M([x,.09,s*.23+wave(x)]),
      Q([x+.08,.15,s*.40+wave(x)],[.005-i*.025,.226-i*.009,s*(.595-i*.035)+wave(-.25)])]);
    ctx.stroke();
  }
  ctx.restore();

  // Five long, curved gill slits on each flank, and the tiny lateral eye.
  for (const side of [-1,1]) {
    const flank=side>0 ? PI/2 : -PI/2;
    for (let i=0; i<5; i++) {
      const x=-.625+i*.037;
      if (visible(x,flank)<.12) continue;
      const points=[];
      for (let k=0; k<=10; k++) {
        const theta=flank+side*(.56-k*.105);
        const p=skin(x+.012*sin(k*PI/10),theta,.006);
        points.push(p);
      }
      ctx.beginPath(); ctx.moveTo(...points[0]);
      for (const p of points.slice(1)) ctx.lineTo(...p);
      ctx.strokeStyle="rgba(8,37,57,.80)"; ctx.lineWidth=.009-i*.00055; ctx.stroke();
      ctx.save(); ctx.translate(-.003,-.002);
      ctx.strokeStyle="rgba(135,207,209,.48)"; ctx.lineWidth=.0025; ctx.stroke(); ctx.restore();
    }
    const theta=side*(PI/2+.19);
    if (visible(-.811,theta)>.12) {
      const p=skin(-.811,theta,.009), r=.021;
      const eye=ctx.createRadialGradient(p[0]-.005,p[1]-.006,.001,p[0],p[1],r);
      eye.addColorStop(0,"#e7f8dc"); eye.addColorStop(.16,"#6ca5ac");
      eye.addColorStop(.36,"#0b2339"); eye.addColorStop(.76,"#10253c"); eye.addColorStop(1,"#6b9ca3");
      ctx.beginPath(); ctx.ellipse(p[0],p[1],r*.82,r,0,0,TAU); ctx.fillStyle=eye; ctx.fill();
      ctx.beginPath(); ctx.arc(p[0]-.005,p[1]-.006,.0035,0,TAU); ctx.fillStyle="#e3fff1"; ctx.fill();
    }
  }
  // Broad terminal mouth and its pale lower lip, visible at the blunt snout.
  const mouth=[M([-.83,.065,wave(-.83)+.337]),
    C([-.93,.064,.27],[-.992,.045,.13],[-.995,.042,0]),
    C([-.992,.045,-.13],[-.93,.064,-.27],[-.83,.065,-.337])];
  if (turn>-.6 && sp<.91) {
    path(mouth);
    ctx.strokeStyle="rgba(12,42,61,.86)"; ctx.lineWidth=.008; ctx.stroke();
    ctx.save(); ctx.translate(0,.009);
    ctx.strokeStyle="rgba(207,222,197,.65)"; ctx.lineWidth=.004; ctx.stroke(); ctx.restore();
  }
  ctx.restore();
}

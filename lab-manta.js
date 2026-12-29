// A moonlit giant oceanic manta, drawn in normalized aquarium coordinates.
const TAU = Math.PI * 2;
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + (b - a) * t;
const hash = n => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const ink = c => 'rgb(' + c.map(v => Math.round(clamp(v, 0, 255))).join(',') + ')';
const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const norm = a => {
  const n = Math.hypot(...a) || 1;
  return a.map(v => v / n);
};

export function drawManta(ctx, { time = 0, pitch = 0, turn = 0 } = {}) {
  pitch = clamp(pitch);
  turn = clamp(turn, -.75, .75) - .13;
  const cs = Math.cos(turn), sn = Math.sin(turn);
  const se = .49 + .51 * pitch;
  const ce = Math.sqrt(Math.max(0, 1 - se * se));
  const wave = time * 1.22;
  const faces = [];
  const topDark = [11, 30, 59], topLight = [72, 153, 167];
  const lowerDark = [43, 91, 121], lowerLight = [203, 229, 215];

  // z points toward the viewer. Rotate the animal before orthographic projection.
  function project(p) {
    const [x, y, z] = p;
    const xx = x * cs + z * sn, zz = z * cs - x * sn;
    return [xx * .89, (zz * se - y * ce) * .67, zz * ce + y * se];
  }
  function face(points, color, options = {}) {
    const projected = points.map(project);
    const depth = projected.reduce((s, p) => s + p[2], 0) / projected.length + (options.depth || 0);
    faces.push({ p: projected, color, depth, ...options });
  }
  function shade(points, base, light, underside = false) {
    let n = norm(cross(sub(points[1], points[0]), sub(points[2], points[0])));
    if ((n[1] < 0) !== underside) n = n.map(v => -v);
    const diffuse = clamp(n[0] * -.45 + n[1] * .83 + n[2] * .32);
    return blend(base, light, .10 + .80 * diffuse);
  }
  function wing(x, v, underside = false) {
    const u = Math.abs(x);
    const front = .46 - .67 * Math.pow(u, 1.48);
    const back = -.49 + .28 * Math.pow(u, 1.18);
    const z = mix(front, back, v);
    const span = Math.max(0, 1 - u);
    const dome = Math.sin(Math.PI * v) * (.038 * span + .105 * Math.exp(-x*x/.072));
    const ripple = .19 * Math.pow(u, 1.7) * Math.sin(wave - u * 1.85 + (x < 0 ? .10 : 0));
    const bend = -.045 * Math.pow(u, 2.2);
    const thickness = (.014 + .065 * Math.exp(-x*x/.08)) * Math.sin(Math.PI * v) * span;
    return [x, dome + ripple + bend + (underside ? -thickness : 0), z];
  }
  // The whip follows a smooth, tapering curve behind the body.
  const tail = t => [
    .075 * t * t * Math.sin(wave * .64 - t * 2.4),
    -.02 - .05*t + .035*t*Math.sin(wave * .7 - t*2),
    -.42 - .51*t
  ];
  for (let i = 0; i < 19; i++) {
    const t = i/19, t2 = (i+1)/19, a = tail(t), b = tail(t2);
    const r = .019 * Math.pow(1-t, 1.45) + .0015, r2 = .019 * Math.pow(1-t2, 1.45) + .0006;
    face([[a[0]-r,a[1],a[2]],[a[0]+r,a[1]+r*.5,a[2]],
      [b[0]+r2,b[1]+r2*.5,b[2]],[b[0]-r2,b[1],b[2]]],
    blend([14,37,67],[76,139,148], .27*(1-t)));
  }
  // Dorsal and ventral surfaces share an undulating leading edge.
  const nx = 42, nv = 9;
  for (let i=0; i<nx; i++) {
    const x = -1+2*i/nx, x2 = -1+2*(i+1)/nx;
    for (let j=0; j<nv; j++) {
      const v = j/nv, v2 = (j+1)/nv;
      const p = [wing(x,v),wing(x2,v),wing(x2,v2),wing(x,v2)];
      let c = shade(p,topDark,topLight);
      // Broad pale shoulder markings characteristic of oceanic mantas.
      const xx = Math.abs((x+x2)*.5), vv = (v+v2)*.5;
      const shoulder = Math.exp(-Math.pow((xx-.29)/.20, 2)) *
        Math.exp(-Math.pow((vv-.20-xx*.15)/.15, 2));
      c = blend(c,[140,193,193], shoulder*.45);
      face(p,c);
      const q = [wing(x,v,true),wing(x,v2,true),wing(x2,v2,true),wing(x2,v,true)];
      face(q,shade(q,lowerDark,lowerLight,true));
    }
    for (const v of [0,1]) {
      const p = [wing(x,v),wing(x2,v),wing(x2,v,true),wing(x,v,true)];
      face(p, v === 0 ? [68,120,137] : [46,91,119]);
    }
  }
  // Small irregular silver spots, with a few larger pale flecks near the shoulders.
  for (let i=0; i<78; i++) {
    const x = (hash(i*5+3)*2-1)*.88;
    const v = .12+hash(i*5+4)*.74;
    if (Math.abs(x)<.11 || hash(i*5+8)<.20) continue;
    const rx = (.003+hash(i*5+5)*.008) * (1-Math.abs(x)*.45);
    const rv = .008+hash(i*5+6)*.020;
    const points = [];
    for (let j=0; j<6; j++) {
      const a = TAU*j/6;
      const p = wing(x+rx*Math.cos(a),v+rv*Math.sin(a));
      p[1] += .004;
      points.push(p);
    }
    face(points,blend([73,126,145],[171,207,202],hash(i*5+7)*.7),{depth:.007});
  }
  // Thin, broken ribbons of refracted moonlight run across the curved back.
  for (let k=0; k<12; k++) {
    const x0 = -.86 + hash(k+721)*1.48;
    const v0 = .14 + hash(k+849)*.64;
    const points = [];
    const length = .11 + hash(k+966)*.24;
    for (let j=0; j<=9; j++) {
      const t=j/9, x=x0+length*t, v=v0+.035*Math.sin(t*5+wave*.32+k);
      if (x>.96) break;
      const p=wing(x,v); p[1]+=.006; points.push(p);
    }
    if (points.length>1) face(points,[110,199,201],{line:true,alpha:.23,width:.0025,depth:.012});
  }
  // The fleshy head and rolled cephalic fins flank the wide mouth.
  function tube(path, radius, base, light, segments=12, sides=8) {
    function point(t,a) {
      const p=path(t), r=radius(t);
      return [p[0]+Math.cos(a)*r[0],p[1]+Math.sin(a)*r[1],p[2]];
    }
    for (let i=0;i<segments;i++) for (let j=0;j<sides;j++) {
      const t=i/segments,t2=(i+1)/segments,a=TAU*j/sides,b=TAU*(j+1)/sides;
      const p=[point(t,a),point(t,b),point(t2,b),point(t2,a)];
      const ang=(a+b)*.5;
      const l=clamp(.42+.42*Math.sin(ang)-.14*Math.cos(ang));
      face(p,blend(base,light,l));
    }
  }
  for (const side of [-1,1]) {
    tube(t=>[
      side*(.18+.026*Math.sin(t*Math.PI)-.027*t),
      .015+.023*Math.sin(t*Math.PI),
      .39+.32*t
    ], t=>[.051*(1-.68*t)+.006,.041*(1-.76*t)+.004],
    [25,64,89],[134,194,190]);
  }
  // Dark horizontal mouth with a pearly lower lip.
  const mouth = [];
  for (let i=0;i<=12;i++) {
    const x=-.145+.29*i/12;
    mouth.push([x,.001-.018*Math.sin(Math.PI*i/12),.466+.025*Math.sin(Math.PI*i/12)]);
  }
  face(mouth,[9,34,56],{line:true,width:.014,depth:.012});
  face(mouth.map(p=>[p[0],p[1]-.014,p[2]-.002]),[145,193,187],
    {line:true,width:.006,depth:.01});
  // Eyes and glints are projected tiny ellipses on either side of the head.
  for (const side of [-1,1]) {
    const eye=[side*.275,.04,.365];
    const ring=[];
    for(let j=0;j<12;j++){
      const a=TAU*j/12;
      ring.push([eye[0]+.027*Math.cos(a),eye[1]+.017*Math.sin(a),eye[2]+.014*Math.sin(a)]);
    }
    face(ring,[100,151,153],{depth:.022});
    const pupil=ring.map(p=>[mix(eye[0],p[0],.63),mix(eye[1],p[1],.68),mix(eye[2],p[2],.68)]);
    face(pupil,[8,26,43],{depth:.025});
    const glint=pupil.slice(0,5).map(p=>[mix(eye[0]-.006,p[0],.30),mix(eye[1]+.006,p[1],.30),eye[2]]);
    face(glint,[204,237,217],{depth:.03});
  }
  faces.sort((a,b)=>a.depth-b.depth);
  ctx.save();
  const inheritedAlpha=ctx.globalAlpha;
  ctx.lineJoin='round'; ctx.lineCap='round';
  for (const f of faces) {
    ctx.beginPath();
    ctx.moveTo(f.p[0][0],f.p[0][1]);
    for(let i=1;i<f.p.length;i++) ctx.lineTo(f.p[i][0],f.p[i][1]);
    ctx.globalAlpha=inheritedAlpha*(f.alpha ?? 1);
    const c=ink(f.color);
    if(f.line){
      ctx.strokeStyle=c; ctx.lineWidth=f.width || .003; ctx.stroke();
    } else {
      ctx.closePath(); ctx.fillStyle=c; ctx.fill();
      // A hairline of the same shade suppresses seams between adjacent facets.
      ctx.strokeStyle=c; ctx.lineWidth=.0015; ctx.stroke();
    }
  }
  ctx.restore();
}

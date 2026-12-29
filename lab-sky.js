// Two stacked views in one cached panorama. The camera tracks upward from
// the coastal launch site into the star field without changing canvases.
export function drawSky(ctx, w, h) {
  ctx.save();
  ctx.translate(0,h);
  ctx.scale(w / 760, h / 740);
  const W = 760, H = 740, horizon = 585;
  let seed = 4839221;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function ellipse(x, y, rx, ry, color) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  }
  function glow(x, y, rx, ry, stops) {
    ctx.save(); ctx.translate(x, y); ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [at, color] of stops) g.addColorStop(at, color);
    ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
  }
  const night=ctx.createLinearGradient(0,-H,0,0);
  night.addColorStop(0,"#020615"); night.addColorStop(.58,"#0b1c39"); night.addColorStop(1,"#03091e");
  ctx.fillStyle=night; ctx.fillRect(0,-H,W,H);
  glow(81,-312,260,204,[[0,"#116ba635"],[1,"#116ba600"]]);
  glow(705,-535,235,170,[[0,"#645cd32b"],[1,"#5841b100"]]);
  for(let i=0;i<885;i++) {
    const x=random()*W, y=-random()*H, a=random()**4;
    ellipse(x,y,.28+.62*a,.28+.62*a,`rgba(213,233,255,${.17+.71*a})`);
    if(a>.965) glow(x,y,5,5,[[0,"#c7dcffac"],[1,"#8accff00"]]);
  }
  const sky = ctx.createLinearGradient(0, 0, 0, horizon + 30);
  for (const [at, color] of [
    [0, "#03091e"], [.19, "#0c1534"], [.42, "#183054"],
    [.62, "#304969"], [.78, "#526984"], [.89, "#888595"],
    [.96, "#c39488"], [1, "#e6ad8f"]
  ]) sky.addColorStop(at, color);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  glow(560, 565, 370, 141, [[0, "#ffb878b0"], [.37, "#ef967b64"], [1, "#eb887700"]]);
  glow(22, 538, 340, 164, [[0, "#46c2d969"], [.46, "#358da138"], [1, "#358da100"]]);
  glow(150, 157, 92, 81, [[0, "#a9d7f32b"], [.3, "#8dc9e817"], [1, "#8dc9e800"]]);

  // Stars are sparse near the bright horizon. A few brighter stars have
  // a soft halo and fine diffraction spikes.
  for (let i = 0; i < 680; i++) {
    const x = random() * W, y = random() * 470;
    if (Math.hypot(x - 144, y - 155) < 20) continue;
    const strength = random() ** 3 * (1 - y / 560);
    const size = .34 + strength * 1.06;
    ellipse(x, y, size, size, `rgba(211,231,255,${.18 + .76 * strength})`);
    if (strength > .77) {
      glow(x, y, 8, 8, [[0, "#c8e7ff85"], [.24, "#8dc9ff36"], [1, "#8dc9ff00"]]);
      ctx.strokeStyle = "#d5ebff91"; ctx.lineWidth = .55;
      ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y);
      ctx.moveTo(x, y - 5); ctx.lineTo(x, y + 5); ctx.stroke();
    }
  }

  // Cratered lunar disc, with the terrain clipped to its illuminated limb.
  ctx.save();
  const mx = .19 * W, my = .21 * H, mr = 17;
  // Keep the disc circular on both wide monitors and narrow phones.
  const ratio = (h / H) / (w / W);
  ctx.translate(mx, my);
  ctx.scale(Math.min(1, ratio), Math.min(1, 1 / ratio));
  ctx.translate(-mx, -my);
  ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.clip();
  const moon = ctx.createRadialGradient(mx - 7, my - 6, 1, mx + 3, my + 2, 23);
  moon.addColorStop(0, "#fff1ce"); moon.addColorStop(.48, "#dddac5");
  moon.addColorStop(.78, "#aab2ba"); moon.addColorStop(1, "#616f91");
  ctx.fillStyle = moon; ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
  for (let i = 0; i < 42; i++) {
    const x = mx + (random() * 2 - 1) * mr, y = my + (random() * 2 - 1) * mr;
    const r = .25 + random() ** 2 * 4;
    ellipse(x, y, r, r * .72, `rgba(70,84,102,${.08 + random() * .17})`);
    ctx.strokeStyle = "#fff1cf38"; ctx.lineWidth = .5;
    ctx.beginPath(); ctx.ellipse(x - .25, y - .35, r, r * .72, 0, Math.PI, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();

  // Wind-stretched high cloud bands. Each band has several overlapping,
  // tapered edges to keep the sky atmospheric at small sizes.
  for (let i = 0; i < 52; i++) {
    const x = random() * (W + 160) - 100;
    const y = 295 + random() * 256;
    const length = 22 + random() ** 2 * 205;
    const thick = .5 + random() * 3.1;
    const drift = -3 + random() * 8;
    const tint = y > 473 ? "244,176,145" : "131,163,191";
    const cloud = ctx.createLinearGradient(x, y, x + length, y);
    cloud.addColorStop(0, `rgba(${tint},0)`);
    cloud.addColorStop(.27, `rgba(${tint},.12)`);
    cloud.addColorStop(.67, `rgba(${tint},.18)`);
    cloud.addColorStop(1, `rgba(${tint},0)`);
    ctx.fillStyle = cloud; ctx.beginPath(); ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + length * .28, y - thick, x + length * .52, y + drift - thick, x + length, y + drift);
    ctx.bezierCurveTo(x + length * .68, y + drift + thick, x + length * .24, y + thick, x, y);
    ctx.fill();
  }

  // Several irregular ridges separated by progressively denser haze.
  function ridge(base, amplitude, color, step) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, H);
    const phase = random() * Math.PI * 2;
    for (let x = 0; x <= W + step; x += step) {
      const y = base - amplitude * (.48 * Math.sin(x * .014 + phase) +
        .26 * Math.sin(x * .036 + 1.3) + .13 * Math.sin(x * .071 + .4) + .12 * random());
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W + step, H); ctx.closePath(); ctx.fill();
  }
  ridge(550, 20, "#716f83", 5);
  ridge(559, 18, "#4e576e", 4);
  ridge(571, 14, "#343f56", 4);

  // A distant settlement with warm windows and occasional cool harbor lamps.
  for (let i = 0; i < 154; i++) {
    const x = random() * W, y = 573 + random() * 11;
    const bw = 1 + random() ** 2 * 5, bh = 1 + random() ** 3 * 7;
    ctx.fillStyle = "#26344a"; ctx.fillRect(x, y - bh, bw, bh);
    if (random() > .23) {
      ctx.fillStyle = random() > .2 ? "#ffc68a" : "#8ce7f5";
      ctx.fillRect(x + .35, y - bh + .65, Math.max(.55, bw * .44), .7);
    }
  }
  glow(518, 579, 182, 15, [[0, "#ffc48c42"], [1, "#ffb67800"]]);

  const sea = ctx.createLinearGradient(0, horizon, 0, H);
  sea.addColorStop(0, "#54677c"); sea.addColorStop(.18, "#293e57");
  sea.addColorStop(.52, "#142941"); sea.addColorStop(1, "#0b192c");
  ctx.fillStyle = sea; ctx.fillRect(0, horizon, W, H - horizon);
  glow(560, 591, 182, 43, [[0, "#fcb47968"], [.38, "#e2a07938"], [1, "#d4937800"]]);
  glow(61, 612, 187, 67, [[0, "#59bbc147"], [1, "#40a8c400"]]);
  // Short broken highlights give the bay a different scale at the horizon.
  for (let i = 0; i < 660; i++) {
    const z = random(), y = horizon + z * (H - horizon);
    const x = random() * W, length = (.8 + random() * 13) * (.3 + z * 1.6);
    const warm = Math.max(0, 1 - Math.abs(x - 555) / 150) * (1 - z * .65);
    const alpha = .035 + random() * .10 + warm * .24;
    ctx.fillStyle = warm > .28 ? `rgba(255,190,137,${alpha})` : `rgba(137,190,210,${alpha})`;
    ctx.fillRect(x, y, length, .45 + z * .65);
  }
  ctx.restore();
}

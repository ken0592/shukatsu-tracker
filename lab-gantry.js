// The fixed service tower and its retractable access bridges.
export function buildGantry({ box, beam, light }) {
  const steel = 0x31556a, dark = 0x172d40, edge = 0x8ba5b2;
  const red = 0xc4512b, yellow = 0xeeb85b, lamp = 0xffbd60;
  const black = 0x25303b, beacon = 0xff3920;
  const xs = [6.75, 11.25], zs = [-8.25, -3.75];
  const levels = Array.from({ length: 8 }, (_, i) => 1 + 4.8 * i);

  // Anchor plates, columns and their exposed flanges.
  for (const x of xs) for (const z of zs) {
    box(x, .79, z, 1.05, .38, 1.05, dark);
    box(x, 1.06, z, .72, .18, .72, edge);
    beam(x, 1.1, z, x, 35.1, z, .29, steel);
    beam(x + .14, 1.2, z + .14, x + .14, 35, z + .14, .065, edge);
  }

  for (let i = 0; i < levels.length; i++) {
    const y = levels[i];
    // Rectangular floor beams and a narrow, open-centre steel walkway.
    for (const z of zs) {
      beam(xs[0], y, z, xs[1], y, z, .24, steel);
      box(9, y + .12, z + (z === zs[0] ? .34 : -.34), 4.5, .12, .72, dark);
    }
    for (const x of xs) {
      beam(x, y, zs[0], x, y, zs[1], .24, steel);
      box(x + (x === xs[0] ? .34 : -.34), y + .12, -6, .72, .12, 3.1, dark);
    }
    // Handrails on the outward-facing sides, with an amber toe board.
    for (const z of zs) {
      beam(xs[0], y + 1.06, z, xs[1], y + 1.06, z, .075, edge);
      beam(xs[0], y + .62, z, xs[1], y + .62, z, .055, steel);
      box(9, y + .23, z, 4.35, .13, .085, yellow);
      beam(9, y + .2, z, 9, y + 1.06, z, .07, edge);
    }
    for (const x of xs) {
      beam(x, y + 1.06, zs[0], x, y + 1.06, zs[1], .075, edge);
      beam(x, y + .62, zs[0], x, y + .62, zs[1], .055, steel);
      beam(x, y + .2, -6, x, y + 1.06, -6, .07, edge);
    }
    // Floodlight bars cast a warm line on the outer edge of each floor.
    box(9, y + .12, zs[1] + .15, 2.3, .09, .12, lamp, true);
    if (i % 2 === 0) {
      box(11.05, y + .64, -3.6, .25, .25, .23, yellow, true);
      light(11.05, y + .7, -3.48, lamp, .8);
    }
    if (i === levels.length - 1) continue;

    // Alternating diagonals form a continuous lattice on all four faces.
    const next = levels[i + 1], lo = y + .23, hi = next - .16;
    for (const z of zs) {
      const a = i % 2 ? xs[1] : xs[0], b = i % 2 ? xs[0] : xs[1];
      beam(a, lo, z, b, hi, z, .15, i % 2 ? red : steel);
      if (z === zs[1] && (i === 1 || i === 4))
        beam(b, lo, z, a, hi, z, .11, steel);
    }
    for (const x of xs) {
      const a = i % 2 ? zs[1] : zs[0], b = i % 2 ? zs[0] : zs[1];
      beam(x, lo, a, x, hi, b, .15, steel);
    }
    // Cable conduit and equipment lockers on the back of the structure.
    beam(10.65, lo, -8.02, 10.65, hi, -8.02, .105, black);
    if (i === 1 || i === 3 || i === 5) {
      box(10.3, y + 1.12, -7.72, .95, 1.8, .5, red);
      box(10.3, y + 1.53, -7.44, .65, .42, .055, black);
      box(10.3, y + 1.57, -7.40, .44, .19, .035, lamp, true);
    }
  }

  // Retractable access bridges, supported by triangular trusses.
  for (const y of [10.6, 20.2, 29.8]) {
    const x0 = 6.8, z0 = -5.9, x1 = 3.5, z1 = -2.2;
    for (const offset of [-.55, .55]) {
      beam(x0 + offset, y, z0, x1 + offset, y, z1, .19, red);
      beam(x0 + offset, y - 1.05, z0, x1 + offset, y - .22, z1, .15, steel);
      beam(x0 + offset, y + 1, z0, x1 + offset, y + 1, z1, .075, yellow);
      beam(x1 + offset, y, z1, x1 + offset, y + 1, z1, .07, edge);
    }
    for (let j = 0; j <= 4; j++) {
      const t = j / 4, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      beam(x - .55, y + .06, z, x + .55, y + .06, z, .13, edge);
    }
    box(x1, y + .04, z1, .95, .12, .68, yellow);
  }

  // Lightning mast, top beacon and aerial crossarms.
  beam(9, 35, -6, 9, 39.7, -6, .12, edge);
  beam(8.1, 37.4, -6, 9.9, 37.4, -6, .075, steel);
  box(9, 36.2, -6, .38, .45, .38, beacon, true);
  box(9, 39.7, -6, .23, .25, .23, beacon, true);
  light(9, 36.3, -6, beacon, 1.05);
  light(9, 39.8, -6, beacon, .75);
}

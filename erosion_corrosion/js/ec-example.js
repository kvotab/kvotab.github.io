/* ==========================================================================
   EROSION_CORROSION.HTML: A MADE-UP LAYOUT

   Hydro data of a real layout are seldom at hand for whoever wants to see
   what the page does, and none are given with it. This makes some up: 6,000
   deposition holes in two panels, and a set of fractures drawn at random
   that cut some of them. It is nobody's site and no measurement went into
   it; the numbers are chosen so that every criterion rejects some holes and
   a few canisters fail.

   The geometry is worked out properly, so that the columns hang together as
   those of a hydro model do. A fracture is a flat disc with a centre, a
   radius and an orientation. It cuts a hole when it passes through the
   canister's part of it; FPC and EFPC follow from which tunnels and which
   neighbours the same disc cuts, and flow, aperture and paths go with its
   size. The same number gives the same realisation every time.

   No DOM: runs in the page and under Node for the tests.
   ONE GLOBAL: ECExample.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./ec-hydro.js') : root.ECHydro);
  if (node) module.exports = api;
  root.ECExample = api;
}(typeof self !== 'undefined' ? self : globalThis, function (ECHydro) {
  'use strict';

  const NAME = 'Made-up layout';
  const TUNNELS = 40;                  // in each of the two panels
  const HOLES = 75;                    // along each tunnel
  const BETWEEN = { holes: 6, tunnels: 40, panels: 60 };      // m
  const HOLE = { radius: 0.875, half: 2.5 };                  // m: the canister's part of the hole, from its middle
  const DEPTH = -450;                  // m
  const FRACTURES = 9000;
  const ZONES = 4;                     // deformation zones: vertical, and through everything
  const YEAR = 3600 * 24 * 365;

  /** Random numbers that are the same for the same seed (mulberry32), even and normal. */
  function randomness(seed) {
    let a = seed >>> 0;
    const even = () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const normal = () => Math.sqrt(-2 * Math.log(1 - even())) * Math.cos(2 * Math.PI * even());
    return { even, normal };
  }

  /** The holes, tunnel by tunnel: the same in every realisation. */
  function layout() {
    const holes = [];
    const long = (HOLES - 1) * BETWEEN.holes;
    for (let panel = 0; panel < 2; panel++) {
      for (let t = 0; t < TUNNELS; t++) {
        for (let k = 0; k < HOLES; k++) {
          const along = BETWEEN.panels / 2 + k * BETWEEN.holes;
          holes.push({ tunnel: panel * TUNNELS + t, k, x: t * BETWEEN.tunnels, y: panel ? along : -along, z: DEPTH });
        }
      }
    }
    return { holes, width: (TUNNELS - 1) * BETWEEN.tunnels, height: 2 * long + BETWEEN.panels };
  }

  /**
   * One realisation of the made-up layout, as a table of ec-hydro.js.
   * @param {number} index  1, 2, 3, ...
   */
  function make(index = 1) {
    const { even, normal } = randomness(7919 * index + 104729);
    const { holes, width, height } = layout();
    const n = holes.length;
    const cut = Array.from({ length: n }, () => null);          // the fracture with the most flow through each hole

    for (let j = 0; j < FRACTURES + ZONES; j++) {
      const zone = j >= FRACTURES;
      // a disc: its size by a power law from 6 to 450 m, its normal anywhere
      const r = zone ? 5000 : 6 * Math.pow(1 - even() * (1 - Math.pow(6 / 450, 1.75)), -1 / 1.75);
      const c = { x: even() * width, y: (even() - 0.5) * height, z: zone ? 0 : (even() - 0.5) * 2 * Math.min(r, 60) };
      const nz = zone ? 0 : 1 - 2 * even();
      const side = 2 * Math.PI * even();
      const flat = Math.sqrt(1 - nz * nz);
      const [nx, ny] = [flat * Math.cos(side), flat * Math.sin(side)];

      // transmissivity goes with size; small discs often hang on no others, and carry no flow
      const T = Math.pow(10, Math.log10(1e-9 * Math.pow(r, 0.75)) + 0.85 * normal());
      const gradient = Math.pow(10, -3.5 + 0.45 * normal());
      const flows = zone || even() < 0.25 + 0.75 * Math.min(1, r / 90);
      if (!flows) continue;

      // The canister's part of a hole is cut when the plane passes within reach of its middle.
      const reach = HOLE.radius * flat + HOLE.half * Math.abs(nz);
      const hit = [];
      for (let i = 0; i < n; i++) {
        const dx = holes[i].x - c.x;
        const dy = holes[i].y - c.y;
        if (Math.abs(dx) > r || Math.abs(dy) > r) continue;
        const off = nx * dx + ny * dy - nz * c.z;
        if (Math.abs(off) > (zone ? 6 : reach)) continue;
        if (dx * dx + dy * dy + c.z * c.z - off * off > r * r) continue;
        hit.push(i);
      }
      if (!hit.length) continue;

      // neighbours in a tunnel cut by the same disc
      const run = new Map();
      for (let a = 0; a < hit.length;) {
        let b = a + 1;
        while (b < hit.length && hit[b] === hit[b - 1] + 1 && holes[hit[b]].tunnel === holes[hit[a]].tunnel) b++;
        for (let m = a; m < b; m++) run.set(hit[m], b - a);
        a = b;
      }
      for (const i of hit) {
        // the full tunnel perimeter: the disc crosses the tunnel's axis, 8 m up, with 3 m to spare
        let around = zone;
        if (!zone && Math.abs(ny) > 1e-6) {
          const dx = holes[i].x - c.x;
          const dz = 8 - c.z;
          const y = -(nx * dx + nz * dz) / ny;                  // from the disc's centre
          around = dx * dx + y * y + dz * dz < (r - 3) * (r - 3) && Math.abs(y + c.y - holes[i].y) < 8;
        }
        if (cut[i] && cut[i].T > T && !zone) continue;
        const local = Math.pow(10, 0.25 * normal());
        cut[i] = { T, r, zone, around, run: run.get(i), flux: T * gradient * local * YEAR };
      }
    }

    const h = ECHydro.emptyHydro(`${NAME} r${index}`, NAME, n);
    for (const k of ['x', 'y', 'z']) h[k] = Float64Array.from(holes, (p) => p[k]);
    for (let i = 0; i < n; i++) {
      h.id[i] = i + 1;
      const c = cut[i];
      // Drawn for every hole, so that one more fracture does not change the rest.
      const longer = normal();
      const lost = even() < 0.03;
      if (!c) continue;
      const round = (x, k = 4) => Number(x.toPrecision(k));
      const aperture = round(0.5 * Math.sqrt(c.T));
      const u0 = round(c.flux / 5);
      const v = u0 * 5 / aperture;
      h.okflag[i] = lost ? 1 : 0;
      h.u0[i] = u0;
      h.trapp[i] = aperture;
      h.qeq[i] = round(2 * u0 * 5 * Math.sqrt(4 * 0.0315 * (2 * HOLE.radius / v) / Math.PI));
      h.f[i] = round(Math.pow(10, 6.1 + 0.7 * longer - 0.35 * Math.log10(c.T / 1e-7)));
      h.tw[i] = round(h.f[i] * aperture / 2);
      h.fpc[i] = c.zone ? 2 : c.around ? 1 : 0;
      h.efpc[i] = c.run > 1 ? c.run : 0;
      h.flen[i] = c.zone ? 1000 : round(c.r * Math.sqrt(Math.PI));
    }
    h.notes.push('Made up by this page to try it out: no site, no measurement and no hydro model went into it.');
    h.meta.madeUp = index;
    ECHydro.finish(h);
    return h;
  }

  return { NAME, make };
}));

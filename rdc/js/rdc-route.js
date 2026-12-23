/* ==========================================================================
   RDC.HTML: ARROWS THAT KEEP CLEAR OF THE CIRCLES

   The members of a chain stand on a lattice, and the straight way from one
   to another may run behind a third: in ICRP 107's chain of Am-242m the
   arrow from Np-238 passes under U-238, and looks as if it ended there. This
   finds those arrows, and bends each past what stands in its way.

     RdcRoute.bends(circles, arrows)   Map: arrow id -> {distance, weight}

   An arrow with a clear way is not in the answer and is drawn straight. A
   bent one is one quadratic curve, given as cytoscape takes it: its control
   point is weight of the way along the line between the two centres and
   distance beside it. The bend may come at the middle, early or late, on
   either side; of the ways that are clear the slightest is taken, and where
   none is, the one that cuts least deep into the circles it meets: an arrow
   that grazes the edge of a circle is still seen to pass it, one through
   the middle looks as if it ended there. It is how the Chart of Nuclides
   routes the arrows of the same chains (ensdf/js/ensdf-chain.js).

   No page in it. One global: RdcRoute (module.exports under Node).
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RdcRoute = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ROOM = 4;          // what is left between an arrow and a circle that is not its own, px
  const STEP = 10;         // how far apart the points of a curve are looked at
  const CELL = 9;          // how close two arrows may come before they count as one on the other
  /* The bends tried, as shares of the arrow's length, and where along it. */
  const BENDS = [0.1, 0.18, 0.27, 0.38, 0.5, 0.65];
  const PLACES = [0.5, 1 / 3, 2 / 3, 0.2, 0.8];

  const square = (x, y) => x * x + y * y;

  /* The nearest a segment comes to a point. */
  function distanceToLine(ax, ay, bx, by, px, py) {
    const dx = bx - ax, dy = by - ay;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length)) : 0;
    return Math.hypot(ax + t * dx - px, ay + t * dy - py);
  }

  /* The points of a quadratic curve that lie outside its own two circles,
     x and y in turn. */
  function curve(a, q, b) {
    const length = Math.hypot(q.x - a.x, q.y - a.y) + Math.hypot(b.x - q.x, b.y - q.y);
    const n = Math.max(16, Math.ceil(length / STEP));
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      const x = u * u * a.x + 2 * u * t * q.x + t * t * b.x, y = u * u * a.y + 2 * u * t * q.y + t * t * b.y;
      if (square(x - a.x, y - a.y) >= a.r * a.r && square(x - b.x, y - b.y) >= b.r * b.r) out.push(x, y);
    }
    return out;
  }

  /* How far a curve cuts into the circles that are not its own: {hits, depth}. */
  function crossed(points, others) {
    let hits = 0, depth = 0;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < points.length; i += 2) {
      const x = points[i], y = points[i + 1];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    for (const c of others) {
      const r = c.r + ROOM;
      if (c.x - r >= x1 || c.x + r <= x0 || c.y - r >= y1 || c.y + r <= y0) continue;
      let nearest = Infinity;
      for (let i = 0; i < points.length; i += 2) nearest = Math.min(nearest, square(points[i] - c.x, points[i + 1] - c.y));
      if (nearest < r * r) { hits++; depth += r - Math.sqrt(nearest); }
    }
    return { hits, depth };
  }

  /* The places the arrows bent so far pass, on a grid of CELL px, and how
     many points of a curve lie on one of them. */
  const cell = (x, y) => Math.round(x / CELL) * 1e6 + Math.round(y / CELL);
  function shared(points, taken) {
    let n = 0;
    for (let i = 0; i < points.length; i += 2) if (taken.has(cell(points[i], points[i + 1]))) n++;
    return n;
  }

  /**
   * The arrows that have to bend, and how.
   *
   * @param {Array<{id: string, x: number, y: number, r: number}>} circles
   * @param {Array<{id: string, source: string, target: string}>} arrows
   * @returns {Map<string, {distance: number, weight: number, clear: boolean}>}
   *   clear is false where no way past the circles was found
   */
  function bends(circles, arrows) {
    const at = new Map(circles.map((c) => [c.id, c]));
    const out = new Map();
    const taken = new Set();
    for (const arrow of arrows) {
      const a = at.get(arrow.source), b = at.get(arrow.target);
      if (!a || !b || a === b) continue;
      const others = circles.filter((c) => c !== a && c !== b);
      if (!others.some((c) => distanceToLine(a.x, a.y, b.x, b.y, c.x, c.y) < c.r + ROOM)) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const length = Math.hypot(dx, dy) || 1;
      let best = null;
      for (const share of BENDS) {
        for (const side of [1, -1]) {
          for (const weight of PLACES) {
            /* A long arrow may swing out a quarter of its length, a short one far enough to be seen to bend. */
            const bend = side * Math.min(Math.max(220, length * 0.25), Math.max(12, share * length));
            const q = { x: a.x + dx * weight - (dy / length) * 2 * bend, y: a.y + dy * weight + (dx / length) * 2 * bend };
            const points = curve(a, q, b);
            const { hits, depth } = crossed(points, others);
            const along = shared(points, taken);
            const cost = hits * 300 + depth * 20 + along * 2 + (Math.abs(bend) / length) * 12 + (weight === 0.5 ? 0 : 1);
            if (!best || cost < best.cost) best = { cost, distance: 2 * bend, weight, clear: !hits, points };
          }
        }
        /* The bends grow: a clear one is not bettered by a greater. */
        if (best.clear && best.cost < 12) break;
      }
      for (let i = 0; i < best.points.length; i += 2) taken.add(cell(best.points[i], best.points[i + 1]));
      out.set(arrow.id, { distance: best.distance, weight: best.weight, clear: best.clear });
    }
    return out;
  }

  /** Whether any two circles overlap. */
  function overlapping(circles) {
    return circles.some((c, i) => circles.slice(i + 1).some((d) => Math.hypot(c.x - d.x, c.y - d.y) < c.r + d.r));
  }

  return { bends, overlapping, curve, distanceToLine, ROOM };
});

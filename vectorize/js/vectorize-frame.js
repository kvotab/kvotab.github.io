/*
  vectorize-frame.js -- the part of a picture that is traced, for
  vectorize.html: cropped, turned, mirrored, or straightened from a photograph
  taken at an angle.

  All of it is one thing, a frame: the four corners of that part in the
  picture's own pixels, [x0, y0, x1, y1, x2, y2, x3, y3], in the order they
  have in the result, top left, top right, bottom right, bottom left. A
  quarter turn or a mirror image is the same four corners in another order.
  Between the result and the picture lies a projective map, which is what a
  camera makes of a flat sheet of paper: straight lines stay straight, and the
  far side is smaller. mapOf works it out, and the drawing's edits, kept in the
  picture's own pixels, go through it both ways, so they stay where they were
  made however the picture is cropped afterwards. sheetIn finds the sheet of
  paper in a photograph, so that its corners need not be set by hand.

  Loaded in Node, for vectorize/tests, it exports its functions.
*/
'use strict';

const KVOT_VZ_FRAME = (() => {
  // A telephone's camera sees about as if the picture's longer side were 36 mm
  // and its lens 27 mm: what is assumed where a frame does not tell.
  const LENS = 0.75;

  const whole = (w, h) => [0, 0, w, 0, w, h, 0, h];
  const isWhole = (q, w, h) => !q || whole(w, h).every((v, i) => Math.abs(v - q[i]) < 0.01);

  // ── The same corners in another order ─────────────────────────────────────

  const order = (q, by) => by.flatMap(i => [q[2 * i], q[2 * i + 1]]);
  const turnRight = (q) => order(q, [3, 0, 1, 2]);
  const turnLeft = (q) => order(q, [1, 2, 3, 0]);
  const mirror = (q) => order(q, [1, 0, 3, 2]);

  /* How a frame lies in the picture: how many quarter turns to the right its
     result is turned, and whether it is a mirror image. */
  function lieOf(q) {
    let area = 0;
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; area += q[2 * i] * q[2 * j + 1] - q[2 * j] * q[2 * i + 1]; }
    const flip = area < 0, p = flip ? mirror(q) : q;
    // Unturned, the top runs to the right; turned right once, up.
    const a = Math.atan2(p[3] - p[1] + p[5] - p[7], p[2] - p[0] + p[4] - p[6]);
    return { turn: (4 - Math.round(a / (Math.PI / 2))) % 4, flip };
  }

  /* A frame as an upright rectangle: its sides run along the picture's. */
  function isBox(q) {
    const same = (a, b) => Math.abs(a - b) < 0.01;
    return (same(q[1], q[3]) && same(q[5], q[7]) && same(q[0], q[6]) && same(q[2], q[4])) ||
      (same(q[0], q[2]) && same(q[4], q[6]) && same(q[1], q[7]) && same(q[3], q[5]));
  }

  /* The box round a frame's corners, lying as the frame does. */
  function boxOf(q) {
    const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]];
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return place([x0, y0, x1, y1], lieOf(q));
  }

  /* The box [x0, y0, x1, y1] as a frame that lies so. */
  function place(b, lie) {
    let q = [b[0], b[1], b[2], b[1], b[2], b[3], b[0], b[3]];
    for (let i = 0; i < lie.turn; i++) q = turnRight(q);
    return lie.flip ? mirror(q) : q;
  }

  /* A frame that a sheet of paper could be: its corners go round once and
     none of them turns inwards. */
  function isGood(q, least = 4) {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const a = 2 * i, b = 2 * ((i + 1) % 4), c = 2 * ((i + 2) % 4);
      const cross = (q[b] - q[a]) * (q[c + 1] - q[b + 1]) - (q[b + 1] - q[a + 1]) * (q[c] - q[b]);
      if (Math.hypot(q[b] - q[a], q[b + 1] - q[a + 1]) < least || Math.abs(cross) < least * least) return false;
      if (sign && Math.sign(cross) !== sign) return false;
      sign = Math.sign(cross);
    }
    return true;
  }

  // ── The map ───────────────────────────────────────────────────────────────

  /* The map that takes the w by h result to the frame q in the picture, as
     its nine numbers by rows (Heckbert's square to quadrilateral). */
  function mapOf(q, w, h) {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const det = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / det, k = (dx1 * sy - sx * dy1) / det;
    return [(x1 - x0 + g * x1) / w, (x3 - x0 + k * x3) / h, x0, (y1 - y0 + g * y1) / w, (y3 - y0 + k * y3) / h, y0, g / w, k / h, 1];
  }

  const det = (m) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);

  function inverse(m) {
    const [a, b, c, d, e, f, g, h, i] = m, n = det(m);
    return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map(v => v / n);
  }

  /* Where (x, y) goes. A point beyond the horizon, which no picture shows,
     goes far away. */
  function go(m, x, y) {
    const w = m[6] * x + m[7] * y + m[8];
    if (!(w > 1e-9)) return [-1e7, -1e7];
    return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
  }

  /* How much longer a short length is after the map, at (x, y). */
  function scaleAt(m, x, y) {
    const w = m[6] * x + m[7] * y + m[8];
    return Math.sqrt(Math.abs(det(m) / (w * w * w)));
  }

  /* An edit of the drawing taken through the map. */
  function mapEdit(op, m) {
    const pts = (p) => { const out = new Array(p.length); for (let i = 0; i + 1 < p.length; i += 2) { const q = go(m, p[i], p[i + 1]); out[i] = q[0]; out[i + 1] = q[1]; } return out; };
    const stroke = (s) => Object.assign({}, s, { r: s.r * scaleAt(m, s.pts[0], s.pts[1]), pts: pts(s.pts) });
    if (op.remove) return Object.assign({}, op, { remove: go(m, op.remove[0], op.remove[1]) });
    if (op.erase) return Object.assign({}, op, { erase: stroke(op.erase) });
    if (op.draw) return Object.assign({}, op, { draw: stroke(op.draw) });
    return op;
  }

  // ── The result's size ─────────────────────────────────────────────────────

  /*
    How wide the sheet in frame q is to its height, seen by a camera whose
    picture is W by H. Two sides that run together towards the horizon tell
    how far the lens is from it, and with that how the sheet is tilted (Zhang
    and He, Whiteboard scanning and image enhancement, 2007). Where they do
    not, the lens is taken to be LENS.
  */
  function ratioOf(q, W, H) {
    const at = (i) => [q[2 * i] - W / 2, q[2 * i + 1] - H / 2, 1];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const m1 = at(0), m2 = at(1), m3 = at(3), m4 = at(2), c14 = cross(m1, m4);
    const k2 = dot(c14, m3) / dot(cross(m2, m4), m3), k3 = dot(c14, m2) / dot(cross(m3, m4), m2);
    const n2 = m2.map((v, i) => k2 * v - m1[i]), n3 = m3.map((v, i) => k3 * v - m1[i]);
    const long = Math.max(W, H);
    let f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
    if (!(f2 > (0.5 * long) ** 2 && f2 < (4 * long) ** 2)) f2 = (LENS * long) ** 2;
    const len = (n) => Math.sqrt((n[0] * n[0] + n[1] * n[1]) / f2 + n[2] * n[2]);
    return len(n2) / len(n3);
  }

  /* The size of the result, in pixels as large as the picture's or smaller:
     no side of the frame loses any, unless that is more than most in all. */
  function sizeOf(q, W, H, most = 16e6) {
    const len = (i, j) => Math.hypot(q[2 * i] - q[2 * j], q[2 * i + 1] - q[2 * j + 1]);
    let w = Math.max(len(0, 1), len(3, 2)), h = Math.max(len(0, 3), len(1, 2));
    if (!isBox(q)) { const r = ratioOf(q, W, H); if (w < h * r) w = h * r; else h = w / r; }
    const k = Math.min(1, Math.sqrt(most / (w * h)));
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  }

  // ── The picture itself ────────────────────────────────────────────────────

  /* The w by h result of frame q from the picture's RGBA: each pixel is what
     lies at its middle, between the four pixels nearest to it. */
  function warp(rgba, W, H, q, w, h) {
    const m = mapOf(q, w, h), out = new Uint8ClampedArray(4 * w * h);
    for (let y = 0, o = 0; y < h; y++) {
      for (let x = 0; x < w; x++, o += 4) {
        const u = x + 0.5, v = y + 0.5, z = m[6] * u + m[7] * v + 1;
        let X = (m[0] * u + m[1] * v + m[2]) / z - 0.5, Y = (m[3] * u + m[4] * v + m[5]) / z - 0.5;
        if (X < 0) X = 0; else if (X > W - 1) X = W - 1;
        if (Y < 0) Y = 0; else if (Y > H - 1) Y = H - 1;
        const i = Math.min(X | 0, W > 1 ? W - 2 : 0), j = Math.min(Y | 0, H > 1 ? H - 2 : 0), a = X - i, b = Y - j;
        const p = 4 * (j * W + i), right = W > 1 ? 4 : 0, down = H > 1 ? 4 * W : 0;
        const k00 = (1 - a) * (1 - b), k10 = a * (1 - b), k01 = (1 - a) * b, k11 = a * b;
        // Colours count by how much of them there is, so that nothing at all
        // lends no colour to an edge.
        const a00 = k00 * rgba[p + 3], a10 = k10 * rgba[p + right + 3], a01 = k01 * rgba[p + down + 3], a11 = k11 * rgba[p + down + right + 3], al = a00 + a10 + a01 + a11;
        if (!al) continue;
        for (let c = 0; c < 3; c++) out[o + c] = (a00 * rgba[p + c] + a10 * rgba[p + right + c] + a01 * rgba[p + down + c] + a11 * rgba[p + down + right + c]) / al;
        out[o + 3] = al;
      }
    }
    return out;
  }

  // ── The sheet of paper in a photograph ────────────────────────────────────

  const SHEET = { least: 0.15, most: 0.96, straight: 0.94, full: 0.6, drop: 10 };

  /* The convex hull of the points [x, y], going round once. */
  function hullOf(points) {
    const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const half = (list) => { const h = []; for (const q of list) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
    return half(p).concat(half(p.reverse()));
  }

  const areaOf = (p) => { let a = 0; p.forEach((v, i) => { const u = p[(i + 1) % p.length]; a += v[0] * u[1] - u[0] * v[1]; }); return Math.abs(a) / 2; };

  /* Where the line through a and b meets the one through c and d. */
  function meet(a, b, c, d) {
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - c[0], vy = d[1] - c[1], n = ux * vy - uy * vx;
    if (Math.abs(n) < 1e-9) return null;
    const t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / n;
    return [a[0] + t * ux, a[1] + t * uy];
  }

  /* The four-sided figure round a hull: its sides taken away one at a time,
     each time the one whose neighbours, drawn on until they meet, add least. */
  function fourOf(hull) {
    let p = hull.slice();
    while (p.length > 4) {
      let least = Infinity, at = -1, to = null;
      for (let i = 0; i < p.length; i++) {
        const n = p.length, a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n], m = meet(a, b, c, d);
        // They meet beyond the side, not behind it.
        if (!m || (m[0] - b[0]) * (b[0] - a[0]) + (m[1] - b[1]) * (b[1] - a[1]) < 0 || (m[0] - c[0]) * (c[0] - d[0]) + (m[1] - c[1]) * (c[1] - d[1]) < 0) continue;
        const more = areaOf([b, m, c]);
        if (more < least) { least = more; at = i; to = m; }
      }
      if (at < 0) return null;
      const n = p.length;
      p[at] = to;
      p.splice((at + 1) % n, 1);
    }
    return p.length === 4 ? p : null;
  }

  /* Whether what is within the four corners q has a colour paper may have:
     none to speak of, or that of a lamp's warm light. */
  function isPaper(rgba, W, H, q) {
    const m = mapOf(q.flat(), 1, 1), sum = [0, 0, 0];
    for (let j = 1; j < 30; j++) for (let i = 1; i < 30; i++) {
      const p = go(m, i / 30, j / 30), o = 4 * (Math.min(H - 1, p[1] | 0) * W + Math.min(W - 1, p[0] | 0));
      for (let k = 0; k < 3; k++) sum[k] += rgba[o + k];
    }
    const [r, g, b] = sum, most = Math.max(r, g, b);
    return most - Math.min(r, g, b) < 0.2 * most || (r >= g && g >= b && r - b < 0.5 * r);
  }

  /*
    The corners, as a frame, of the sheet of paper in a photograph: the large
    light thing in it that has four straight sides. Null where there is none,
    or where it is all of the picture.

    What is lighter than what lies round it is taken at four levels, the
    highest of them above a hand that holds the sheet; the largest piece of it
    that four sides fit is the sheet. Then each side is moved to where the
    light falls off most, along most of its length, which places it within a
    pixel, whatever lies over the edge elsewhere. A picture some 800 pixels
    long is enough.
  */
  function sheetIn(rgba, W, H) {
    const n = W * H, long = Math.max(W, H), a = new Float32Array(n), hist = new Float64Array(256);
    // Wood, cloth and grass are dark in one of the three at least.
    for (let i = 0, o = 0; i < n; i++, o += 4) { a[i] = Math.min(rgba[o], rgba[o + 1], rgba[o + 2]); hist[a[i] | 0]++; }
    let all = 0, low = 0, count = 0, best = -1, level = 0, dark = 0, light = 0;
    for (let v = 0; v < 256; v++) all += v * hist[v];
    for (let v = 0; v < 255; v++) {
      count += hist[v]; low += v * hist[v];
      if (!count || count === n) continue;
      const m0 = low / count, m1 = (all - low) / (n - count), d = count * (n - count) * (m1 - m0) * (m1 - m0);
      if (d > best) { best = d; level = v; dark = m0; light = m1; }
    }
    if (light - dark < 35) return null;
    let found = null, score = 0;
    for (const t of [level, (level + light) / 2, (level + 3 * light) / 4, (level + dark) / 2]) {
      const p = pieceOver(a, W, H, t, Math.max(1, Math.round(long / 200)));
      if (!p || p.count < SHEET.least * n) continue;
      const hull = hullOf(p.edge), q = hull.length >= 4 && fourOf(hull);
      if (!q) continue;
      const own = areaOf(hull), straight = own / areaOf(q), full = p.count / own;
      if (straight >= SHEET.straight && full >= SHEET.full && straight * full > score) { score = straight * full; found = q; }
    }
    if (!found) return null;
    const corners = (s) => s.map((v, i) => { const u = s[(i + 3) % 4]; return u && v ? meet(u[0], u[1], v[0], v[1]) : null; });
    let sides = found.map((c, i) => sideAt(a, W, H, c, found[(i + 1) % 4], found));
    // Once more from where they are now: with something sticking out over an
    // edge the figure they started from was well beside the sheet.
    const now = corners(sides);
    if (now.every(Boolean)) sides = now.map((c, i) => sideAt(a, W, H, c, now[(i + 1) % 4], now));
    // One side may be the picture's own, where the sheet runs out of it, no
    // more: a sky over a line has three.
    const own = ([c, d]) => Math.max(c[0], d[0]) < 4 || Math.min(c[0], d[0]) > W - 4 || Math.max(c[1], d[1]) < 4 || Math.min(c[1], d[1]) > H - 4;
    if (sides.some(s => !s) || sides.filter(own).length > 1) return null;
    let q = corners(sides);
    if (q.some(c => !c)) return null;
    // A hair inside the sheet, clear of its edge.
    const mx = q.reduce((u, c) => u + c[0] / 4, 0), my = q.reduce((u, c) => u + c[1] / 4, 0);
    q = q.map(c => { const d = Math.hypot(c[0] - mx, c[1] - my), k = 1 - 1.4 / d; return [Math.min(W, Math.max(0, mx + k * (c[0] - mx))), Math.min(H, Math.max(0, my + k * (c[1] - my)))]; });
    if (areaOf(q) > SHEET.most * n || areaOf(q) < SHEET.least * n) return null;
    if (!isPaper(rgba, W, H, q)) return null;
    // Clockwise, from the corner nearest to the picture's upper left.
    if ((q[1][0] - q[0][0]) * (q[2][1] - q[1][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[1][0]) < 0) q.reverse();
    let first = 0;
    q.forEach((c, i) => { if (c[0] / W + c[1] / H < q[first][0] / W + q[first][1] / H) first = i; });
    const out = [0, 1, 2, 3].flatMap(i => q[(first + i) % 4]);
    return isGood(out, 0.05 * long) ? out : null;
  }

  /* The largest connected piece of a above t, gaps up to 2r across closed
     over: how many pixels, and the ends of its rows. */
  function pieceOver(a, W, H, t, r) {
    const n = W * H, on = new Uint8Array(n);
    // Closed: near something light, and near nothing that is not near one.
    const pass = (src, want) => {
      const mid = new Uint8Array(n), out = new Uint8Array(n);
      for (let y = 0; y < H; y++) for (let x = 0, last = -1e9; x < W; x++) { const i = y * W + x; if (src(i) === want) last = x; if (x - last <= r) mid[i] = 1; }
      for (let y = 0; y < H; y++) for (let x = W - 1, last = 1e9; x >= 0; x--) { const i = y * W + x; if (src(i) === want) last = x; if (last - x <= r) mid[i] = 1; }
      for (let x = 0; x < W; x++) for (let y = 0, last = -1e9; y < H; y++) { const i = y * W + x; if (mid[i]) last = y; if (y - last <= r) out[i] = 1; }
      for (let x = 0; x < W; x++) for (let y = H - 1, last = 1e9; y >= 0; y--) { const i = y * W + x; if (mid[i]) last = y; if (last - y <= r) out[i] = 1; }
      return out;
    };
    const wide = pass(i => a[i] > t, true), off = pass(i => !wide[i], true);
    for (let i = 0; i < n; i++) on[i] = off[i] ? 0 : 1;
    let best = null;
    const stack = [];
    for (let s = 0; s < n; s++) {
      if (on[s] !== 1) continue;
      let count = 0;
      const lo = new Map(), hi = new Map();
      stack.push(s); on[s] = 2;
      while (stack.length) {
        const i = stack.pop(), x = i % W, y = (i / W) | 0;
        count++;
        if (!(x >= lo.get(y))) lo.set(y, x);
        if (!(x <= hi.get(y))) hi.set(y, x);
        if (x && on[i - 1] === 1) { on[i - 1] = 2; stack.push(i - 1); }
        if (x < W - 1 && on[i + 1] === 1) { on[i + 1] = 2; stack.push(i + 1); }
        if (y && on[i - W] === 1) { on[i - W] = 2; stack.push(i - W); }
        if (y < H - 1 && on[i + W] === 1) { on[i + W] = 2; stack.push(i + W); }
      }
      if (!best || count > best.count) best = { count, lo, hi };
    }
    if (!best) return null;
    const edge = [];
    for (const [y, x] of best.lo) edge.push([x, y], [x, y + 1]);
    for (const [y, x] of best.hi) edge.push([x + 1, y], [x + 1, y + 1]);
    return { count: best.count, edge };
  }

  /* The side from c to d of figure q, moved to where it is light within and
     dark without: two points of it, or null where there is no such edge. */
  function sideAt(a, W, H, c, d, q) {
    const len = Math.hypot(d[0] - c[0], d[1] - c[1]), ux = (d[0] - c[0]) / len, uy = (d[1] - c[1]) / len;
    const mx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, my = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    let nx = -uy, ny = ux;
    if ((c[0] - mx) * nx + (c[1] - my) * ny < 0) { nx = -nx; ny = -ny; }
    const at = (x, y) => {
      x -= 0.5; y -= 0.5;
      if (x < 0 || y < 0 || x > W - 1 || y > H - 1) return NaN;
      const i = Math.min(W - 2, x | 0), j = Math.min(H - 2, y | 0), f = x - i, g = y - j, o = j * W + i;
      return (1 - g) * ((1 - f) * a[o] + f * a[o + 1]) + g * ((1 - f) * a[o + W] + f * a[o + W + 1]);
    };
    const reach = Math.max(4, 0.02 * Math.max(W, H)), beyond = Math.round(Math.max(8, reach)), pts = [];
    for (let k = 0; k < 80; k++) {
      const s = len * (0.08 + 0.84 * k / 79), v = [];
      for (let e = -reach - 1; e <= reach + 1 + beyond / 2; e += 0.5) v.push(at(c[0] + s * ux + e * nx, c[1] + s * uy + e * ny));
      // Beyond the sheet it stays dark; beyond a line drawn on it, it does not.
      let drop = SHEET.drop, m = -1;
      for (let i = 2; i < v.length - beyond; i++) {
        let out = 0;
        for (let j = i + 2; j < i + beyond; j++) if (v[j] > out) out = v[j];
        const g = (v[i - 2] + v[i - 1]) / 2 - out;
        if (g > drop) { drop = g; m = i + 0.5; }
      }
      if (m > 0) pts.push([s, -reach - 1 + 0.5 * m]);
    }
    // The line most of them are on, of all through two of them far enough
    // apart; then the best through those near it. A thumb or a magnet over the
    // edge has points of its own, a third of them it may be, all to one side.
    let use = pts, most = 0, off = 0, slope = 0;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const run = pts[j][0] - pts[i][0];
      if (run < len / 5) continue;
      const k = (pts[j][1] - pts[i][1]) / run, near = pts.filter(p => Math.abs(p[1] - pts[i][1] - k * (p[0] - pts[i][0])) < 1);
      if (near.length > most) { most = near.length; use = near; }
    }
    for (let turn = 0; turn < 6 && use.length >= 20; turn++) {
      const N = use.length, S = use.reduce((u, p) => u + p[0], 0) / N, E = use.reduce((u, p) => u + p[1], 0) / N;
      let up = 0, down = 0;
      for (const p of use) { up += (p[0] - S) * (p[1] - E); down += (p[0] - S) * (p[0] - S); }
      slope = up / down; off = E - slope * S;
      const far = use.map(p => Math.abs(p[1] - off - slope * p[0])).sort((u, v) => u - v), by = Math.max(0.75, 2.5 * far[N >> 1]);
      const next = pts.filter(p => Math.abs(p[1] - off - slope * p[0]) <= by);
      if (next.length === use.length) break;
      use = next;
    }
    if (use.length < 20) {
      // No edge there: the sheet runs out of the picture, or it is no sheet.
      const edge = (u, v, end) => (u < 2.5 && v < 2.5) || (u > end - 2.5 && v > end - 2.5);
      return edge(c[0], d[0], W) || edge(c[1], d[1], H) ? [c, d] : null;
    }
    const on = (s) => { const e = off + slope * s; return [c[0] + s * ux + e * nx, c[1] + s * uy + e * ny]; };
    return [on(0), on(len)];
  }

  const api = { sheetIn, LENS, whole, isWhole, turnRight, turnLeft, mirror, lieOf, isBox, boxOf, place, isGood, mapOf, inverse, go, scaleAt, mapEdit, ratioOf, sizeOf, warp };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();

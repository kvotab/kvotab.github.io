/* ==========================================================================
   SUDOKU - READING A PUZZLE OFF A PICTURE

   For sudoku.html's import, apart from the page so that a worker and Node
   (resources/tests/sudoku) can run it. All of it works on grey levels in a
   Uint8Array, row by row; nothing leaves the device.

     toGray(rgba, w, h)       grey levels from a canvas's pixels;
     locate(gray, w, h)       the grid's four corners, or null: the largest
                              roughly square dark shape (the grid's lines are
                              joined), its sides fitted as straight lines;
     scan(gray, w, h, q)      the whole reading: straighten the grid by a
                              homography, follow each grid line (paper bends),
                              cut out each cell, find the digit in it, scale
                              it into 28 x 28 as handwriting sets do, and let a
                              small convolutional network name it;
     setModel(json), ready()  the network's weights
                              (resources/data/sudoku/digits.json, trained by
                              scripts/train-sudoku-digits.py on pictures that
                              script draws itself).

   Whether the grid is light on dark (a phone in dark mode) is read off the
   straightened grid itself: its cells are mostly empty, so its most common
   level is the ground. Marks far fainter than the grid's printed digits
   (the paper's grain, a newspaper's other side showing through, a camera's
   noise) are not taken for digits. SU_CORE.tidyReading then takes out a
   doubtful digit that would make the puzzle impossible.
   ========================================================================== */

const SU_SCAN = (() => {
  'use strict';

  // ── Grey levels ─────────────────────────────────────────────────────────

  function toGray(rgba, w, h) {
    const n = w * h;
    const out = new Uint8Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) out[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
    return out;
  }

  function resize(gray, w, h, max) {
    const k = Math.min(1, max / Math.max(w, h));
    if (k === 1) return { g: gray, w, h, k: 1 };
    const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
    const out = new Uint8Array(W * H);
    // box filter: average the source pixels each target pixel covers
    const sx = w / W, sy = h / H;
    for (let y = 0; y < H; y++) {
      const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
      for (let x = 0; x < W; x++) {
        const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
        let s = 0, c = 0;
        for (let yy = y0; yy < y1 && yy < h; yy++) for (let xx = x0; xx < x1 && xx < w; xx++) { s += gray[yy * w + xx]; c++; }
        out[y * W + x] = c ? s / c : 0;
      }
    }
    return { g: out, w: W, h: H, k: W / w };
  }

  // A picture that is mostly dark is light lines on a dark ground: turn it over.
  function polarity(gray) {
    let s = 0;
    const step = Math.max(1, (gray.length / 20000) | 0);
    let n = 0;
    for (let i = 0; i < gray.length; i += step) { s += gray[i]; n++; }
    return s / n < 105;
  }
  function invert(gray) { const out = new Uint8Array(gray.length); for (let i = 0; i < gray.length; i++) out[i] = 255 - gray[i]; return out; }

  // Dark against its neighbourhood: 1 where a pixel is darker than the mean
  // of the square around it (radius r) by more than c.
  function threshold(gray, w, h, r, c) {
    const W = w + 1;
    const sum = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += gray[y * w + x];
        sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
      }
    }
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const area = (y1 - y0) * (x1 - x0);
        const s = sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0];
        if (gray[y * w + x] * area < s - c * area) out[y * w + x] = 1;
      }
    }
    return out;
  }

  // Connected parts of a 0/1 mask (8 neighbours): a label per pixel and,
  // per part, its size and bounding box.
  function components(mask, w, h) {
    const label = new Int32Array(w * h).fill(-1);
    const parts = [];
    const stack = new Int32Array(w * h);
    for (let start = 0; start < w * h; start++) {
      if (!mask[start] || label[start] >= 0) continue;
      const id = parts.length;
      let sp = 0;
      stack[sp++] = start;
      label[start] = id;
      let n = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
      while (sp) {
        const p = stack[--sp];
        const x = p % w, y = (p / w) | 0;
        n++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            const q = yy * w + xx;
            if (mask[q] && label[q] < 0) { label[q] = id; stack[sp++] = q; }
          }
        }
      }
      parts.push({ id, n, x0, y0, x1, y1 });
    }
    return { label, parts };
  }

  // ── Finding the grid ────────────────────────────────────────────────────

  function convexHull(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [], upper = [];
    for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
    upper.pop(); lower.pop();
    return lower.concat(upper);
  }

  // A least-squares line through points, trimmed twice of its worst fifth:
  // [a, b, c] with a x + b y = c, (a, b) unit length.
  function fitLine(pts) {
    let use = pts;
    let line = null;
    for (let round = 0; round < 3; round++) {
      if (use.length < 2) break;
      let mx = 0, my = 0;
      for (const [x, y] of use) { mx += x; my += y; }
      mx /= use.length; my /= use.length;
      let sxx = 0, syy = 0, sxy = 0;
      for (const [x, y] of use) { const dx = x - mx, dy = y - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
      const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      const a = -Math.sin(ang), b = Math.cos(ang);
      line = [a, b, a * mx + b * my];
      if (round < 2) {
        const d = use.map((p) => Math.abs(line[0] * p[0] + line[1] * p[1] - line[2]));
        const sorted = d.slice().sort((x, y) => x - y);
        const cut = sorted[Math.floor(sorted.length * 0.8)];
        use = use.filter((p, k) => d[k] <= cut + 0.5);
      }
    }
    return line;
  }
  function meetLines(l1, l2) {
    const det = l1[0] * l2[1] - l1[1] * l2[0];
    if (Math.abs(det) < 1e-9) return null;
    return [(l1[2] * l2[1] - l1[1] * l2[2]) / det, (l1[0] * l2[2] - l1[2] * l2[0]) / det];
  }

  // The corners of the grid in the picture (top-left, top-right,
  // bottom-right, bottom-left), or null.
  function locate(gray0, w0, h0) {
    const small = resize(gray0, w0, h0, 640);
    let g = small.g;
    const w = small.w, h = small.h;
    if (polarity(g)) g = invert(g);
    const r = Math.max(7, Math.round(Math.min(w, h) / 40));
    const mask = threshold(g, w, h, r, 9);
    const { label, parts } = components(mask, w, h);
    const minSide = Math.min(w, h) * 0.22;
    let best = null;
    for (const p of parts) {
      const bw = p.x1 - p.x0 + 1, bh = p.y1 - p.y0 + 1;
      if (bw < minSide || bh < minSide) continue;
      const ratio = bw / bh;
      if (ratio < 0.55 || ratio > 1.8) continue;
      const fill = p.n / (bw * bh);
      if (fill < 0.015 || fill > 0.55) continue;
      const score = bw * bh;
      if (!best || score > best.score) best = Object.assign({ score }, p);
    }
    if (!best) return null;
    // the part's outline points: the first and last pixel of each row and column
    const rows = [];
    for (let y = best.y0; y <= best.y1; y++) {
      let a = -1, b = -1;
      for (let x = best.x0; x <= best.x1; x++) if (label[y * w + x] === best.id) { if (a < 0) a = x; b = x; }
      if (a >= 0) rows.push([a, y], [b, y]);
    }
    for (let x = best.x0; x <= best.x1; x++) {
      let a = -1, b = -1;
      for (let y = best.y0; y <= best.y1; y++) if (label[y * w + x] === best.id) { if (a < 0) a = y; b = y; }
      if (a >= 0) rows.push([x, a], [x, b]);
    }
    // first the grid's long lines, by a Hough transform of the part's pixels
    const pix = [];
    for (let y = best.y0; y <= best.y1; y++) for (let x = best.x0; x <= best.x1; x++) if (label[y * w + x] === best.id) pix.push(x, y);
    const viaLines = houghCorners(pix, w, h, best);
    if (viaLines) return finish(viaLines, small.k, w0, h0);
    const hull = convexHull(rows.map((p) => p.slice()));
    if (hull.length < 4) return null;
    // the orientation of the smallest rectangle round the hull
    let bestAng = 0, bestArea = Infinity;
    for (let i = 0; i < hull.length; i++) {
      const [x1, y1] = hull[i], [x2, y2] = hull[(i + 1) % hull.length];
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const c = Math.cos(-ang), s = Math.sin(-ang);
      let a = Infinity, b = -Infinity, cc = Infinity, d = -Infinity;
      for (const [x, y] of hull) { const u = x * c - y * s, v = x * s + y * c; if (u < a) a = u; if (u > b) b = u; if (v < cc) cc = v; if (v > d) d = v; }
      const area = (b - a) * (d - cc);
      if (area < bestArea) { bestArea = area; bestAng = ang; }
    }
    // turn so the grid is upright (the nearest quarter turn to the picture)
    bestAng = bestAng - Math.round(bestAng / (Math.PI / 2)) * (Math.PI / 2);
    const c = Math.cos(-bestAng), s = Math.sin(-bestAng);
    const toU = ([x, y]) => [x * c - y * s, x * s + y * c];
    const fromU = ([u, v]) => [u * c + v * s, -u * s + v * c];
    // rough corners: extremes along the diagonals, in the upright frame
    const U = hull.map(toU);
    const pick = (f) => U.reduce((m, p) => (f(p) > f(m) ? p : m), U[0]);
    const tl = pick((p) => -p[0] - p[1]), tr = pick((p) => p[0] - p[1]), br = pick((p) => p[0] + p[1]), bl = pick((p) => -p[0] + p[1]);
    // each side as a line, fitted to the outline points between its corners
    const all = rows.map(toU);
    const near = (a, b, side) => {
      const out = [];
      const [ax, ay] = a, [bx, by] = b;
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const nx = -(by - ay) / len, ny = (bx - ax) / len;
      for (const p of all) {
        const t = ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / (len * len);
        if (t < 0.12 || t > 0.88) continue;
        const d = (p[0] - ax) * nx + (p[1] - ay) * ny;
        if (Math.abs(d) < len * 0.06 && d * side >= -len * 0.02) out.push(p);
      }
      return out;
    };
    const lines = [near(tl, tr, -1), near(tr, br, -1), near(br, bl, -1), near(bl, tl, -1)].map((pts) => (pts.length >= 8 ? fitLine(pts) : null));
    let corners;
    if (lines.every(Boolean)) {
      corners = [meetLines(lines[3], lines[0]), meetLines(lines[0], lines[1]), meetLines(lines[1], lines[2]), meetLines(lines[2], lines[3])];
      if (corners.some((p) => !p)) corners = [tl, tr, br, bl];
      // a fit that went astray: keep the rough corner
      const rough = [tl, tr, br, bl];
      const side = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]);
      corners = corners.map((p, k) => (Math.hypot(p[0] - rough[k][0], p[1] - rough[k][1]) > side * 0.08 ? rough[k] : p));
    } else corners = [tl, tr, br, bl];
    return finish(corners.map(fromU), small.k, w0, h0);
  }

  // Corners found in the small picture, back in the picture's own pixels,
  // top-left first and going clockwise; null for a shape no grid has.
  function finish(corners, k, w0, h0) {
    const out = corners.map(([x, y]) => [x / k, y / k]);
    const cx = out.reduce((a, p) => a + p[0], 0) / 4, cy = out.reduce((a, p) => a + p[1], 0) / 4;
    out.sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
    let first = 0;
    for (let n = 1; n < 4; n++) if (out[n][0] + out[n][1] < out[first][0] + out[first][1]) first = n;
    const ordered = [0, 1, 2, 3].map((n) => out[(first + n) % 4]);
    if (quadArea(ordered) < w0 * h0 * 0.03) return null;
    // convex, and no side much shorter than its opposite
    let sign = 0;
    for (let n = 0; n < 4; n++) {
      const [ax, ay] = ordered[n], [bx, by] = ordered[(n + 1) % 4], [qx, qy] = ordered[(n + 2) % 4];
      const z = (bx - ax) * (qy - by) - (by - ay) * (qx - bx);
      if (!sign) sign = Math.sign(z); else if (Math.sign(z) !== sign) return null;
    }
    const len = (n) => Math.hypot(ordered[(n + 1) % 4][0] - ordered[n][0], ordered[(n + 1) % 4][1] - ordered[n][1]);
    if (Math.min(len(0), len(2)) < 0.5 * Math.max(len(0), len(2)) || Math.min(len(1), len(3)) < 0.5 * Math.max(len(1), len(3))) return null;
    return ordered;
  }

  // The grid's outer lines from a Hough transform of its pixels: the
  // strongest line gives the grid's direction; of the strong lines in that
  // direction and across it, the outermost two each way are the border.
  // Letters that touch the border make no long line, so they do not move it.
  function houghCorners(pix, w, h, box) {
    const n = pix.length / 2;
    if (n < 50) return null;
    const step = Math.max(1, Math.floor(n / 25000));
    const T = 180, R = Math.ceil(Math.hypot(w, h)) + 2;
    const RB = 2 * R;
    const acc = new Uint32Array(T * RB);
    const cs = new Float32Array(T), sn = new Float32Array(T);
    for (let t = 0; t < T; t++) { cs[t] = Math.cos(t * Math.PI / T); sn[t] = Math.sin(t * Math.PI / T); }
    for (let i = 0; i < n; i += step) {
      const x = pix[2 * i], y = pix[2 * i + 1];
      for (let t = 0; t < T; t++) acc[t * RB + ((x * cs[t] + y * sn[t] + R) | 0)]++;
    }
    // smooth across one bin of rho, so a thick line is one peak
    const sm = new Float32Array(T * RB);
    for (let t = 0; t < T; t++) for (let r = 1; r < RB - 1; r++) sm[t * RB + r] = acc[t * RB + r - 1] + 2 * acc[t * RB + r] + acc[t * RB + r + 1];
    let max = 0, maxT = 0;
    for (let i = 0; i < sm.length; i++) if (sm[i] > max) { max = sm[i]; maxT = (i / RB) | 0; }
    if (!max) return null;
    const side = Math.max(box.x1 - box.x0, box.y1 - box.y0);
    const peaks = [];
    const nmsT = 4, nmsR = Math.max(3, Math.round(side / 40));
    for (let t = 0; t < T; t++) {
      for (let r = 1; r < RB - 1; r++) {
        const v = sm[t * RB + r];
        if (v < max * 0.3) continue;
        let top = true;
        for (let dt = -nmsT; dt <= nmsT && top; dt++) {
          let tt = t + dt, rr0 = r;
          if (tt < 0) { tt += T; rr0 = RB - 1 - r; } else if (tt >= T) { tt -= T; rr0 = RB - 1 - r; }
          for (let dr = -nmsR; dr <= nmsR; dr++) {
            const rr = rr0 + dr;
            if (rr < 0 || rr >= RB || (dt === 0 && dr === 0)) continue;
            if (sm[tt * RB + rr] > v) { top = false; break; }
          }
        }
        if (top) peaks.push({ t, rho: r - R, v });
      }
    }
    // two families of lines, near the strongest direction and across it
    const angDist = (a, b) => { const d = Math.abs(a - b) % T; return Math.min(d, T - d); };
    const famOf = (axis) => peaks.filter((p) => angDist(p.t, axis) <= 22).map((p) => {
      // turn each line to the side of the axis it is nearest, so rho compares
      let t = p.t, rho = p.rho;
      if (Math.abs(t - axis) > T / 2) { t += t < axis ? T : -T; rho = -rho; }
      return { t, rho, v: p.v };
    });
    const A = famOf(maxT), Bf = famOf((maxT + 90) % T);
    // Seen at a slant, a direction's lines turn steadily from one side of
    // the grid to the other (by ten degrees or more): their angle follows a
    // straight line in their offset. The line best borne out by the strong
    // lines keeps the grid's; lines through text and strokes stray from it.
    const outer = (fam) => {
      if (fam.length < 2) return null;
      const top = fam.reduce((m, p) => Math.max(m, p.v), 0);
      const strong = fam.filter((p) => p.v >= top * 0.3);
      if (strong.length < 2) return null;
      let bestSet = null, bestScore = -1;
      for (let i = 0; i < strong.length; i++) {
        for (let j = i; j < strong.length; j++) {
          const p = strong[i], q = strong[j];
          const slope = j === i || q.rho === p.rho ? 0 : (q.t - p.t) / (q.rho - p.rho);
          if (Math.abs(slope) > 0.15) continue;
          const set = strong.filter((r) => Math.abs(r.t - (p.t + slope * (r.rho - p.rho))) <= 2.5);
          const score = set.reduce((m, r) => m + r.v, 0);
          if (score > bestScore) { bestScore = score; bestSet = set; }
        }
      }
      if (!bestSet || bestSet.length < 2) return null;
      // the border is drawn at least as heavily as the lines inside
      const heavy = bestSet.reduce((m, r) => Math.max(m, r.v), 0);
      const keep = bestSet.filter((r) => r.v >= heavy * 0.45).sort((p, q) => p.rho - q.rho);
      if (keep.length < 2) return null;
      return [keep[0], keep[keep.length - 1]];
    };
    const a = outer(A), b = outer(Bf);
    if (!a || !b) return null;
    const sepA = a[1].rho - a[0].rho, sepB = b[1].rho - b[0].rho;
    if (Math.min(sepA, sepB) < Math.min(w, h) * 0.15 || Math.max(sepA, sepB) > 2.2 * Math.min(sepA, sepB)) return null;
    const line = (p) => { const th = p.t * Math.PI / T; return [Math.cos(th), Math.sin(th), p.rho]; };
    const pts = [meetLines(line(a[0]), line(b[0])), meetLines(line(a[0]), line(b[1])), meetLines(line(a[1]), line(b[1])), meetLines(line(a[1]), line(b[0]))];
    if (pts.some((p) => !p || !isFinite(p[0]) || !isFinite(p[1]))) return null;
    // each corner inside the picture, give or take a little
    if (pts.some(([x, y]) => x < -w * 0.05 || y < -h * 0.05 || x > w * 1.05 || y > h * 1.05)) return null;
    return pts;
  }
  function quadArea(q) {
    let a = 0;
    for (let k = 0; k < 4; k++) { const [x1, y1] = q[k], [x2, y2] = q[(k + 1) % 4]; a += x1 * y2 - x2 * y1; }
    return Math.abs(a) / 2;
  }

  // ── Straightening ───────────────────────────────────────────────────────

  // The homography taking the unit square's corners (0,0) (1,0) (1,1) (0,1)
  // to the quadrilateral's.
  function squareToQuad(q) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
    const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
    let g = 0, h = 0;
    if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
      const den = dx1 * dy2 - dx2 * dy1;
      g = (sx * dy2 - dx2 * sy) / den;
      h = (dx1 * sy - sx * dy1) / den;
    }
    return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
  }
  function mapH(H, u, v) {
    const z = H[6] * u + H[7] * v + 1;
    return [(H[0] * u + H[1] * v + H[2]) / z, (H[3] * u + H[4] * v + H[5]) / z];
  }
  function sample(gray, w, h, x, y) {
    if (x < 0) x = 0; if (y < 0) y = 0; if (x > w - 1.001) x = w - 1.001; if (y > h - 1.001) y = h - 1.001;
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
    const i = y0 * w + x0;
    return (gray[i] * (1 - fx) + gray[i + 1] * fx) * (1 - fy) + (gray[i + w] * (1 - fx) + gray[i + w + 1] * fx) * fy;
  }

  // The grid straightened into size x size grey levels, with a small margin
  // of the picture around it (so the outer lines can be followed).
  function warp(gray, w, h, q, size, margin) {
    const H = squareToQuad(q);
    const out = new Uint8Array(size * size);
    const m = margin || 0;
    const k = (1 + 2 * m) / size;
    // four samples to a pixel: a camera's grain averages out, and a picture
    // larger than the grid is not read through gaps
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let s = 0;
        for (let sy = 0; sy < 2; sy++) {
          const v = (y + 0.25 + sy * 0.5) * k - m;
          for (let sx = 0; sx < 2; sx++) {
            const u = (x + 0.25 + sx * 0.5) * k - m;
            const p = mapH(H, u, v);
            s += sample(gray, w, h, p[0], p[1]);
          }
        }
        out[y * size + x] = s / 4;
      }
    }
    return out;
  }

  // Whether the straightened grid is light on dark: its cells are mostly
  // empty, so the most common level is the ground, and a ground darker
  // than the middle of the picture's range is a dark one.
  function darkGround(img) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < img.length; i++) hist[img[i]]++;
    const at = (f) => { let c = 0; const t = img.length * f; for (let v = 0; v < 256; v++) { c += hist[v]; if (c >= t) return v; } return 255; };
    const lo = at(0.03), mid = at(0.5), hi = at(0.97);
    return mid < (lo + hi) / 2;
  }

  // Even out the lighting of the straightened grid: each pixel against the
  // brightest of its neighbourhood (the paper), stretched to 0-255.
  function flatten(img, size) {
    const r = Math.max(4, Math.round(size / 18));
    const cells = Math.ceil(size / r);
    const top = new Float32Array(cells * cells);
    for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
      const vals = [];
      for (let y = cy * r; y < Math.min(size, (cy + 1) * r); y++) for (let x = cx * r; x < Math.min(size, (cx + 1) * r); x++) vals.push(img[y * size + x]);
      vals.sort((a, b) => a - b);
      top[cy * cells + cx] = vals[Math.floor(vals.length * 0.9)] || 255;
    }
    // a 3 x 3 maximum then mean over the cells, so dark lines do not pull the paper down
    const bg = new Float32Array(cells * cells);
    for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
      let m = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = cy + dy, xx = cx + dx;
        if (yy >= 0 && yy < cells && xx >= 0 && xx < cells) m = Math.max(m, top[yy * cells + xx]);
      }
      bg[cy * cells + cx] = m;
    }
    const out = new Uint8Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = Math.min(cells - 1.001, Math.max(0, x / r - 0.5)), fy = Math.min(cells - 1.001, Math.max(0, y / r - 0.5));
      const x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0;
      const x1 = Math.min(cells - 1, x0 + 1), y1 = Math.min(cells - 1, y0 + 1);
      const b = (bg[y0 * cells + x0] * (1 - ax) + bg[y0 * cells + x1] * ax) * (1 - ay) + (bg[y1 * cells + x0] * (1 - ax) + bg[y1 * cells + x1] * ax) * ay;
      const v = img[y * size + x] / Math.max(30, b) * 255;
      out[y * size + x] = v > 255 ? 255 : v;
    }
    return out;
  }

  // Where each of the ten lines across and ten down really runs, band by
  // band, near where a straight grid would have it.
  function gridLattice(img, size, margin) {
    const inner = size / (1 + 2 * margin);
    const off = inner * margin;
    const cp = inner / 9;
    const win = Math.max(2, Math.round(cp * 0.22));
    const xs = [], ys = [];   // xs[k][b]: line k down, in band b; ys[k][b]: line k across, in band b
    for (let k = 0; k <= 9; k++) {
      const col = [], row = [];
      for (let b = 0; b < 9; b++) {
        const lo = Math.round(off + (b + 0.15) * cp), hi = Math.round(off + (b + 0.85) * cp);
        const ex = off + k * cp;
        let bestX = ex, bestDark = -1, bestY = ex, bestDarkY = -1;
        for (let d = -win; d <= win; d++) {
          const x = Math.round(ex + d);
          if (x < 0 || x >= size) continue;
          let dark = 0, darkY = 0;
          for (let t = lo; t < hi; t++) { dark += 255 - img[t * size + x]; darkY += 255 - img[x * size + t]; }
          dark -= Math.abs(d) * 2; darkY -= Math.abs(d) * 2;
          if (dark > bestDark) { bestDark = dark; bestX = x; }
          if (darkY > bestDarkY) { bestDarkY = darkY; bestY = x; }
        }
        col.push(bestX);
        row.push(bestY);
      }
      // smooth along the line: a band that jumped (a digit beside the line) follows its neighbours
      const smooth = (a) => a.map((v, b) => {
        const nb = [a[b - 1], a[b], a[b + 1]].filter((x) => x !== undefined).sort((p, q) => p - q);
        return nb[(nb.length / 2) | 0];
      });
      xs.push(smooth(col));
      ys.push(smooth(row));
    }
    // the crossing of line j across (a row's top) with line k down (a column's left)
    const pt = (j, k) => {
      const bj = Math.min(8, Math.max(0, j - (j === 9 ? 1 : 0)));
      const bk = Math.min(8, Math.max(0, k - (k === 9 ? 1 : 0)));
      const x = j === 0 || j === 9 ? xs[k][bj] : (xs[k][j - 1] + xs[k][j]) / 2;
      const y = k === 0 || k === 9 ? ys[j][bk] : (ys[j][k - 1] + ys[j][k]) / 2;
      return [x, y];
    };
    return { pt, cp };
  }

  // ── Cells and digits ────────────────────────────────────────────────────

  // A cell's picture (n x n), from its four corners in the straightened grid.
  function cellImage(img, size, q, n) {
    const H = squareToQuad(q);
    const out = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const [sx, sy] = mapH(H, (x + 0.5) / n, (y + 0.5) / n);
      out[y * n + x] = sample(img, size, size, sx, sy);
    }
    return out;
  }

  // The digit in a cell, as 28 x 28 ink levels (0 paper .. 1 ink), or null
  // for an empty cell. Size, place and contrast decide what counts as a
  // digit; small marks (notes in a corner, specks) do not.
  const CELL = 48;
  // A thin, faint stroke can break apart at the first cut (a 7's diagonal),
  // leaving a piece too small to count: then the cell is looked at again
  // with a looser one, and only a mark of a digit's height counts there (a
  // note grows at a looser cut too, and the middle note is a 5).
  function digitOf(cell) {
    return markOf(cell, 0.5, 0.22) || markOf(cell, 0.68, 0.32);
  }
  // For training only (scripts/sudoku-scan-dump.mjs): the biggest mark in a
  // cell however faint or small, as the reader would scale it.
  function forcedMark(cell) {
    return markOf(cell, 0.62, 0.1, true);
  }
  function markOf(cell, level, least, forced) {
    const n = CELL;
    const m = Math.round(n * 0.1);
    const vals = [];
    for (let y = m; y < n - m; y++) for (let x = m; x < n - m; x++) vals.push(cell[y * n + x]);
    vals.sort((a, b) => a - b);
    const paper = vals[Math.floor(vals.length * 0.85)];
    const ink = vals[Math.floor(vals.length * 0.02)];
    if (paper - ink < (forced ? 8 : 30)) return null;
    const cut = ink + (paper - ink) * level;
    const mask = new Uint8Array(n * n);
    for (let y = m; y < n - m; y++) for (let x = m; x < n - m; x++) if (cell[y * n + x] < cut) mask[y * n + x] = 1;
    const { label, parts } = components(mask, n, n);
    // pieces close together are one mark (a thin stroke broken in two)
    const bits = parts.filter((p) => p.n >= 3);
    const group = bits.map((_, k) => k);
    const root = (k) => { while (group[k] !== k) k = group[k] = group[group[k]]; return k; };
    const gap = Math.max(2, Math.round(n * 0.08));
    for (let a = 0; a < bits.length; a++) {
      for (let b = a + 1; b < bits.length; b++) {
        const A = bits[a], Bp = bits[b];
        const dx = Math.max(0, Math.max(A.x0, Bp.x0) - Math.min(A.x1, Bp.x1));
        const dy = Math.max(0, Math.max(A.y0, Bp.y0) - Math.min(A.y1, Bp.y1));
        if (dx <= gap && dy <= gap) group[root(a)] = root(b);
      }
    }
    const marks = new Map();
    bits.forEach((p, k) => {
      const r = root(k);
      const g = marks.get(r) || { ids: new Set(), n: 0, x0: n, y0: n, x1: -1, y1: -1 };
      g.ids.add(p.id); g.n += p.n;
      g.x0 = Math.min(g.x0, p.x0); g.y0 = Math.min(g.y0, p.y0); g.x1 = Math.max(g.x1, p.x1); g.y1 = Math.max(g.y1, p.y1);
      marks.set(r, g);
    });
    let best = null;
    for (const g of marks.values()) {
      const bh = g.y1 - g.y0 + 1, bw = g.x1 - g.x0 + 1;
      if (bh < n * least || g.n < n * n * (forced ? 0.003 : 0.01)) continue;  // a note or a speck
      if (!forced && (bw > n * 0.78 || bh > n * 0.82)) continue;        // a line, not a digit
      const cx = (g.x0 + g.x1) / 2, cy = (g.y0 + g.y1) / 2;
      const dist = Math.hypot(cx - n / 2, cy - n / 2);
      if (dist > n * (forced ? 0.4 : 0.26)) continue;
      const score = g.n - dist * 4;
      if (!best || score > best.score) best = Object.assign({ score }, g);
    }
    if (!best) return null;
    // a short mark among other small ones is a cell of notes (its middle
    // note a 5), not a digit
    if (!forced && best.y1 - best.y0 + 1 < n * 0.34) {
      let others = 0;
      for (const g of marks.values()) if (g !== best && g.y1 - g.y0 + 1 >= n * 0.08 && g.n >= 6) others++;
      if (others >= 2) return null;
    }
    const { x0, y0, x1, y1 } = best;
    const keep = best.ids;
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    // how dark the mark's strokes are: the paper less the mean of its darkest
    // third (scan() weighs it against the other marks of the same grid)
    const inkVals = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (keep.has(label[y * n + x])) inkVals.push(cell[y * n + x]);
    inkVals.sort((a, b) => a - b);
    const third = Math.max(1, Math.floor(inkVals.length / 3));
    let core = 0;
    for (let k = 0; k < third; k++) core += inkVals[k];
    core /= third;
    const scale = 20 / Math.max(bw, bh);
    const out = new Float32Array(784);
    out.strength = paper - core;
    out.height = bh / n;
    const ox = 14 - bw * scale / 2, oy = 14 - bh * scale / 2;
    for (let y = 0; y < 28; y++) {
      for (let x = 0; x < 28; x++) {
        // 2 x 2 samples per output pixel
        let sum = 0;
        for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
          const fx = x0 + (x + 0.25 + sx * 0.5 - ox) / scale - 0.5, fy = y0 + (y + 0.25 + sy * 0.5 - oy) / scale - 0.5;
          if (fx < x0 - 1 || fx > x1 + 1 || fy < y0 - 1 || fy > y1 + 1) continue;
          const xi = Math.round(fx), yi = Math.round(fy);
          if (xi < 0 || yi < 0 || xi >= n || yi >= n) continue;
          // ink of the mark itself, and its soft edge; not of other marks
          const lab = label[yi * n + xi];
          if (lab >= 0 && !keep.has(lab)) continue;
          const v = (paper - sample(cell, n, n, fx, fy)) / Math.max(1, paper - ink);
          sum += v < 0 ? 0 : v > 1 ? 1 : v;
        }
        out[y * 28 + x] = sum / 4;
      }
    }
    return out;
  }

  // ── The network ─────────────────────────────────────────────────────────

  let net = null;
  function decode(b64) {
    const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Float32Array(bytes.buffer);
  }
  function setModel(json) {
    const w = {};
    for (const k of Object.keys(json.weights)) w[k] = decode(json.weights[k]);
    net = { w, classes: json.classes || 10 };
  }
  const ready = () => !!net;

  function conv(input, inC, size, weights, bias, outC, k) {
    const os = size - k + 1;
    const out = new Float32Array(outC * os * os);
    for (let o = 0; o < outC; o++) {
      for (let y = 0; y < os; y++) for (let x = 0; x < os; x++) {
        let s = bias[o];
        for (let c = 0; c < inC; c++) {
          const ib = c * size * size, wb = ((o * inC) + c) * k * k;
          for (let ky = 0; ky < k; ky++) {
            const row = ib + (y + ky) * size + x, wr = wb + ky * k;
            for (let kx = 0; kx < k; kx++) s += input[row + kx] * weights[wr + kx];
          }
        }
        out[(o * os + y) * os + x] = s > 0 ? s : 0;
      }
    }
    return { out, size: os };
  }
  function pool(input, ch, size) {
    const os = size >> 1;
    const out = new Float32Array(ch * os * os);
    for (let c = 0; c < ch; c++) for (let y = 0; y < os; y++) for (let x = 0; x < os; x++) {
      const b = c * size * size + 2 * y * size + 2 * x;
      out[(c * os + y) * os + x] = Math.max(input[b], input[b + 1], input[b + size], input[b + size + 1]);
    }
    return { out, size: os };
  }
  function dense(input, weights, bias, outN, relu) {
    const n = input.length;
    const out = new Float32Array(outN);
    for (let o = 0; o < outN; o++) {
      let s = bias[o];
      const wb = o * n;
      for (let i = 0; i < n; i++) s += input[i] * weights[wb + i];
      out[o] = relu && s < 0 ? 0 : s;
    }
    return out;
  }
  // The network's probabilities for 0 (no digit) and 1-9.
  function classify(img) {
    if (!net) return null;
    const w = net.w;
    let a = conv(img, 1, 28, w.c1w, w.c1b, 8, 5);
    a = pool(a.out, 8, a.size);
    a = conv(a.out, 8, a.size, w.c2w, w.c2b, 16, 5);
    a = pool(a.out, 16, a.size);
    const h = dense(a.out, w.f1w, w.f1b, 64, true);
    const z = dense(h, w.f2w, w.f2b, net.classes, false);
    let mx = -Infinity;
    for (const v of z) if (v > mx) mx = v;
    let sum = 0;
    const p = new Float32Array(z.length);
    for (let i = 0; i < z.length; i++) { p[i] = Math.exp(z[i] - mx); sum += p[i]; }
    for (let i = 0; i < z.length; i++) p[i] /= sum;
    return p;
  }

  // ── The whole reading ───────────────────────────────────────────────────

  const SIZE = 9 * CELL;
  const MARGIN = 0.03;
  // Marks under 40 % of the ink of the grid's darkest are not printed digits: the
  // paper's grain, its other side showing through, a shadow's edge.
  const FAINT = 0.4;

  function scan(gray0, w, h, corners, opts) {
    const q = corners || locate(gray0, w, h);
    if (!q) return null;
    const size = Math.round(SIZE * (1 + 2 * MARGIN));
    let raw = warp(gray0, w, h, q, size, MARGIN);
    if (darkGround(raw)) raw = invert(raw);
    const img = flatten(raw, size);
    const lat = gridLattice(img, size, MARGIN);
    const digits = new Int8Array(81), conf = new Float32Array(81);
    const samples = (opts && opts.samples) ? [] : null;
    const cells = (opts && opts.cells) ? [] : null;
    const marks = new Array(81).fill(null);
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const quad = [lat.pt(r, c), lat.pt(r, c + 1), lat.pt(r + 1, c + 1), lat.pt(r + 1, c)];
        const cell = cellImage(img, size, quad, CELL);
        if (cells) cells.push(cell);
        marks[r * 9 + c] = digitOf(cell);
      }
    }
    const strengths = marks.filter(Boolean).map((d) => d.strength).sort((a, b) => a - b);
    const darkest = strengths.length ? strengths[Math.floor((strengths.length - 1) * 0.9)] : 0;
    for (let i = 0; i < 81; i++) {
      let d = marks[i];
      if (d && d.strength < darkest * FAINT) d = null;
      if (samples) samples.push(d);
      if (!d) { conf[i] = 1; continue; }
      const p = classify(d);
      if (!p) { conf[i] = 0; continue; }
      let k = 0;
      for (let j = 1; j < p.length; j++) if (p[j] > p[k]) k = j;
      digits[i] = k;
      // a mark only a little darker than the cut is less sure
      const weight = Math.min(1, (d.strength / Math.max(1, darkest) - FAINT) / 0.25);
      conf[i] = p[k] * (0.6 + 0.4 * weight);
    }
    // the straightened picture without its margin, for the page to show
    const inner = Math.round(size / (1 + 2 * MARGIN));
    const off = Math.round((size - inner) / 2);
    const view = new Uint8Array(inner * inner);
    for (let y = 0; y < inner; y++) for (let x = 0; x < inner; x++) view[y * inner + x] = img[(y + off) * size + x + off];
    return { corners: q, digits: Array.from(digits), conf: Array.from(conf), warped: { data: view, size: inner }, samples, cells };
  }

  return { toGray, locate, scan, setModel, ready, classify, digitOf, forcedMark, warp, squareToQuad, mapH, CELL };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SU_SCAN;

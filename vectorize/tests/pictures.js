/* Pictures drawn in the tests of vectorize.html's engine, and what reads the
   paths that come back: shared by test-trace.js, test-light.js and
   test-colour.js. */
'use strict';

/* An RGBA image whose grey is 1 - coverage, coverage from inkAt(x, y) on an
   ss × ss grid inside each pixel (ss = 1: hard pixel edges, no antialiasing). */
function image(w, h, inkAt, ss = 4, grey = 0) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let c = 0;
      for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
        if (inkAt(x + (i + 0.5) / ss, y + (j + 0.5) / ss)) c++;
      }
      const v = Math.round(255 - (255 - grey) * c / (ss * ss));
      const o = 4 * (y * w + x);
      rgba[o] = rgba[o + 1] = rgba[o + 2] = v; rgba[o + 3] = 255;
    }
  }
  return { width: w, height: h, rgba };
}

/* The path's subpaths, each a list of Béziers [x0,y0,x1,y1,x2,y2,x3,y3]. */
function parse(d) {
  const tok = d.match(/[MCZ]|-?\d*\.?\d+(?:e-?\d+)?/g) || [];
  const subs = [];
  let i = 0, cur = null, x = 0, y = 0;
  while (i < tok.length) {
    const t = tok[i++];
    if (t === 'M') { x = +tok[i++]; y = +tok[i++]; cur = []; subs.push(cur); }
    else if (t === 'C') {
      const c = [x, y, +tok[i++], +tok[i++], +tok[i++], +tok[i++], +tok[i++], +tok[i++]];
      cur.push(c); x = c[6]; y = c[7];
    }
  }
  return subs;
}

function at(c, t) {
  const v = 1 - t;
  return [v * v * v * c[0] + 3 * v * v * t * c[2] + 3 * v * t * t * c[4] + t * t * t * c[6],
          v * v * v * c[1] + 3 * v * v * t * c[3] + 3 * v * t * t * c[5] + t * t * t * c[7]];
}

function samples(subs, per = 24) {
  const out = [];
  for (const s of subs) for (const c of s) for (let k = 0; k < per; k++) out.push(at(c, k / per));
  return out;
}

/* Rasterise the path at pixel centres with the nonzero rule, as a browser
   fills it. */
function rasterise(d, w, h) {
  const edges = [];
  for (const s of parse(d)) for (const c of s) {
    let p = at(c, 0);
    for (let k = 1; k <= 16; k++) { const q = at(c, k / 16); edges.push([p[0], p[1], q[0], q[1]]); p = q; }
  }
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const yc = y + 0.5, xs = [];
    for (const [x0, y0, x1, y1] of edges) {
      if ((y0 <= yc) === (y1 <= yc)) continue;
      xs.push([x0 + (yc - y0) * (x1 - x0) / (y1 - y0), y1 > y0 ? 1 : -1]);
    }
    xs.sort((a, b) => a[0] - b[0]);
    let wind = 0, k = 0;
    for (let x = 0; x < w; x++) {
      const xc = x + 0.5;
      while (k < xs.length && xs[k][0] < xc) wind += xs[k++][1];
      if (wind !== 0) ink[y * w + x] = 1;
    }
  }
  return ink;
}

/* A seeded random source, so the doodle is the same every run. */
function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/* A doodle of wavy strokes and rings, lines about `lw` px wide, drawn on a
   2× grid and averaged down, the way a scanned or exported drawing is. */
function doodle(w, h, n, lw, seed) {
  const r = rng(seed), W = 2 * w, H = 2 * h;
  const hi = new Uint8Array(W * H);
  const stamp = (cx, cy, rad) => {
    for (let y = Math.max(0, Math.floor(cy - rad)); y <= Math.min(H - 1, Math.ceil(cy + rad)); y++)
      for (let x = Math.max(0, Math.floor(cx - rad)); x <= Math.min(W - 1, Math.ceil(cx + rad)); x++)
        if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= rad * rad) hi[y * W + x] = 1;
  };
  for (let s = 0; s < n; s++) {
    const cx = r() * W, cy = r() * H, size = (0.03 + r() * 0.15) * W, rad = lw;
    if (r() < 0.4) {
      for (let a = 0; a < 2 * Math.PI; a += 0.5 / size) stamp(cx + size * Math.cos(a), cy + size * 0.7 * Math.sin(a), rad);
    } else {
      const ang = r() * Math.PI, f = 1 + r() * 3, amp = size * 0.2 * r();
      for (let t = -1; t <= 1; t += 0.5 / size) {
        const along = t * size, off = amp * Math.sin(f * t * Math.PI);
        stamp(cx + along * Math.cos(ang) - off * Math.sin(ang), cy + along * Math.sin(ang) + off * Math.cos(ang), rad);
      }
    }
  }
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 2 * y * W + 2 * x;
    const c = hi[i] + hi[i + 1] + hi[i + W] + hi[i + W + 1];
    const o = 4 * (y * w + x);
    rgba[o] = rgba[o + 1] = rgba[o + 2] = 255 - Math.round(255 * c / 4); rgba[o + 3] = 255;
  }
  return { width: w, height: h, rgba };
}

/* Grain of ±amp grey levels over the whole image, the same every run. */
function grain(img, amp, seed) {
  const r = rng(seed);
  for (let i = 0; i < img.rgba.length; i += 4) {
    const v = Math.max(0, Math.min(255, img.rgba[i] + Math.round((r() * 2 - 1) * amp)));
    img.rgba[i] = img.rgba[i + 1] = img.rgba[i + 2] = v;
  }
  return img;
}

/* A colour image from colourAt(x, y) -> [r, g, b] averaged on an ss × ss grid
   in each pixel, with the share of each pixel that is black ink (truth). */
function colourImage(w, h, colourAt, ss = 4) {
  const rgba = new Uint8ClampedArray(w * h * 4), truth = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, k = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const c = colourAt(x + (i + 0.5) / ss, y + (j + 0.5) / ss);
      r += c[0]; g += c[1]; b += c[2];
      if (c.black) k++;
    }
    const o = 4 * (y * w + x), n = ss * ss;
    rgba[o] = Math.round(r / n); rgba[o + 1] = Math.round(g / n); rgba[o + 2] = Math.round(b / n); rgba[o + 3] = 255;
    truth[y * w + x] = k / n;
  }
  return { width: w, height: h, rgba, truth };
}

/* The colour of a JPEG with 4:2:0 subsampling: brightness kept pixel by
   pixel, colour averaged over 2 × 2 blocks. */
function chromaBleed(img) {
  const { width: w, height: h, rgba } = img, out = new Uint8ClampedArray(rgba);
  const Y = (o) => 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
  for (let by = 0; by < h; by += 2) for (let bx = 0; bx < w; bx += 2) {
    let cb = 0, cr = 0, n = 0;
    for (let y = by; y < Math.min(h, by + 2); y++) for (let x = bx; x < Math.min(w, bx + 2); x++) {
      const o = 4 * (y * w + x), yy = Y(o);
      cb += 0.564 * (rgba[o + 2] - yy); cr += 0.713 * (rgba[o] - yy); n++;
    }
    cb /= n; cr /= n;
    for (let y = by; y < Math.min(h, by + 2); y++) for (let x = bx; x < Math.min(w, bx + 2); x++) {
      const o = 4 * (y * w + x), yy = Y(o);
      out[o] = yy + 1.402 * cr; out[o + 1] = yy - 0.344 * cb - 0.714 * cr; out[o + 2] = yy + 1.772 * cb;
    }
  }
  return Object.assign({}, img, { rgba: out });
}

/* The steps a JPEG of quality 50 rounds its waves to, for the grey and for the
   two colour differences: the standard's own tables. */
const GREY_STEPS = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const COLOUR_STEPS = [
  17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99];
const WAVES = Array.from({ length: 64 }, (_, k) => (k > 7 ? 0.5 : Math.SQRT1_2 / 2) * Math.cos((2 * (k % 8) + 1) * (k >> 3) * Math.PI / 16));

/* P, w × h values, with each block of 8 × 8 as cosine waves whose strengths
   are rounded to steps times scale. */
function coded(P, w, h, steps, scale) {
  const t = new Float64Array(64), S = new Float64Array(64);
  for (let by = 0; by < h; by += 8) for (let bx = 0; bx < w; bx += 8) {
    const at = (x, y) => (by + y) * w + bx + x;
    for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) { let sum = 0; for (let x = 0; x < 8; x++) sum += P[at(x, y)] * WAVES[8 * u + x]; t[8 * y + u] = sum; }
    for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) {
      let sum = 0;
      for (let y = 0; y < 8; y++) sum += t[8 * y + u] * WAVES[8 * v + y];
      const step = Math.max(1, steps[8 * v + u] * scale);
      S[8 * v + u] = Math.round(sum / step) * step;
    }
    for (let v = 0; v < 8; v++) for (let x = 0; x < 8; x++) { let sum = 0; for (let u = 0; u < 8; u++) sum += S[8 * v + u] * WAVES[8 * u + x]; t[8 * v + x] = sum; }
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { let sum = 0; for (let v = 0; v < 8; v++) sum += t[8 * v + x] * WAVES[8 * v + y]; P[at(x, y)] = sum; }
  }
}

/* The picture as a JPEG of this quality keeps it: a sample of colour for four
   pixels, spread out over them again; or with grey false the colour alone,
   and each pixel's grey as it is. */
function jpeg(img, quality = 75, grey = true) {
  const { width: w, height: h, rgba } = img, W = Math.ceil(w / 16) * 16, H = Math.ceil(h / 16) * 16, cw = W / 2, ch = H / 2;
  const scale = quality < 50 ? 50 / quality : 2 - quality / 50;
  const Y = new Float64Array(W * H), C = [new Float64Array(cw * ch), new Float64Array(cw * ch)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = 4 * (Math.min(h - 1, y) * w + Math.min(w - 1, x)), c = (y >> 1) * cw + (x >> 1), r = rgba[o], g = rgba[o + 1], b = rgba[o + 2];
    Y[y * W + x] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
    C[0][c] += (-0.169 * r - 0.331 * g + 0.5 * b) / 4;
    C[1][c] += (0.5 * r - 0.419 * g - 0.081 * b) / 4;
  }
  if (grey) coded(Y, W, H, GREY_STEPS, scale);
  for (const P of C) coded(P, cw, ch, COLOUR_STEPS, scale);
  const out = new Uint8ClampedArray(rgba);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // Three parts of the sample the pixel is in to one of the next, each way.
    const x0 = x >> 1, y0 = y >> 1, x1 = Math.min(cw - 1, Math.max(0, x0 + (x & 1 ? 1 : -1))), y1 = Math.min(ch - 1, Math.max(0, y0 + (y & 1 ? 1 : -1)));
    const [cb, cr] = C.map(P => (9 * P[y0 * cw + x0] + 3 * P[y0 * cw + x1] + 3 * P[y1 * cw + x0] + P[y1 * cw + x1]) / 16);
    const o = 4 * (y * w + x), v = Y[y * W + x] + 128;
    out[o] = v + 1.402 * cr; out[o + 1] = v - 0.344 * cb - 0.714 * cr; out[o + 2] = v + 1.772 * cb;
  }
  return Object.assign({}, img, { rgba: out });
}

/* Noise as a camera's: in each channel by itself, by this many levels in the
   root mean square; the same every run. */
function noise(img, by, seed) {
  const r = rng(seed), rgba = new Uint8ClampedArray(img.rgba);
  // The sum of six even throws is as good as normal; its variance is a half.
  for (let i = 0; i < rgba.length; i++) if (i % 4 !== 3) rgba[i] = img.rgba[i] + by * Math.SQRT2 * (r() + r() + r() + r() + r() + r() - 3);
  return Object.assign({}, img, { rgba });
}

/* Out of focus: each pixel the mean of the 3 × 3 round it, so many times. */
function soft(img, turns) {
  const { width: w, height: h } = img;
  let from = img.rgba;
  for (let k = 0; k < turns; k++) {
    const to = new Uint8ClampedArray(from);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
      let sum = 0, n = 0;
      for (let v = Math.max(0, y - 1); v <= y + 1 && v < h; v++) for (let u = Math.max(0, x - 1); u <= x + 1 && u < w; u++) { sum += from[4 * (v * w + u) + c]; n++; }
      to[4 * (y * w + x) + c] = sum / n;
    }
    from = to;
  }
  return Object.assign({}, img, { rgba: from });
}

/* Whether the point (x, y) is filled by the path, by the nonzero rule. */
function inside(d, x, y) {
  let wind = 0;
  for (const s of parse(d)) for (const c of s) {
    let p = at(c, 0);
    for (let k = 1; k <= 16; k++) {
      const q = at(c, k / 16);
      if ((p[1] <= y) !== (q[1] <= y) && p[0] + (y - p[1]) * (q[0] - p[0]) / (q[1] - p[1]) < x) wind += q[1] > p[1] ? 1 : -1;
      p = q;
    }
  }
  return wind !== 0;
}

/* How much of two masks is in both, of what is in either. */
function overlap(a, b) {
  let both = 0, either = 0;
  for (let i = 0; i < a.length; i++) { if (a[i] && b[i]) both++; if (a[i] || b[i]) either++; }
  return either ? both / either : 1;
}

module.exports = { image, parse, at, samples, rasterise, rng, doodle, grain, noise, soft, colourImage, chromaBleed, jpeg, inside, overlap };

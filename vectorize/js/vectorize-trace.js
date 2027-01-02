/*
  vectorize-trace.js -- the tracing engine of vectorize.html.

  It turns a raster image into filled outlines drawn with smooth curves, as
  SVG path data, in four steps:

    1. An ink field. How dark each pixel is (how light, for light lines on a
       dark ground), on an enlarged copy of the image, with faint lines
       darkened and the whole lightly blurred. The blur is what takes away the
       pixel steps and the compression noise that make a traced line jagged.
    2. Outlines. Marching squares follows the field's contour at the
       threshold, placing each crossing between two pixels by linear
       interpolation, so the outlines are not tied to the pixel grid.
    3. Corners. Where an outline turns more sharply than the corner setting
       allows, the point is kept as a corner; everywhere else the curve runs
       smoothly through it.
    4. Curves. Between corners, Schneider's least-squares fit (Graphics Gems,
       1990) lays as few cubic Béziers along the points as keep within the
       curve tolerance, each leaving in the direction the last one arrived.

  The outlines run with the ink on their left, so an outline and the holes
  inside it wind opposite ways and the default nonzero fill rule draws them
  right, even where fitting has nudged two outlines across each other.

  With black lines only, step 1 measures how black each pixel is rather
  than how dark (blackOf), so the coloured parts of a cartoon are paper.

  The drawing can be edited: strokes of paper and of ink are laid on the
  field before step 2, and whole pieces of ink, each found by a point inside
  it, are taken out, all in the order they were made (editField). They stay
  put as the settings change.

  Two more files belong to the engine, and are given these functions:
  vectorize-light.js evens out the light on a photograph before step 1, and
  vectorize-colour.js traces a picture in its colours, one shape for each.

  The file runs as a Web Worker (vectorize.js starts it). Loaded in Node, for
  vectorize/tests, it exports its functions instead.
*/
'use strict';

(function () {

  // ── 1. The ink field ──────────────────────────────────────────────────────

  /* Darkness 0..1 of every pixel; a transparent pixel counts as background. */
  function inkOf(rgba, sw, sh, invert) {
    const n = sw * sh;
    const ink = new Float32Array(n);
    const bg = invert ? 0 : 1;
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const a = rgba[j + 3] / 255;
      const l = (0.2126 * rgba[j] + 0.7152 * rgba[j + 1] + 0.0722 * rgba[j + 2]) / 255;
      const v = l * a + bg * (1 - a);
      ink[i] = invert ? v : 1 - v;
    }
    return ink;
  }

  /* Bilinear resampling, sampling at pixel centres. */
  function resample(src, sw, sh, ww, wh) {
    const out = new Float32Array(ww * wh);
    const kx = sw / ww, ky = sh / wh;
    const x0 = new Int32Array(ww), x1 = new Int32Array(ww), fx = new Float32Array(ww);
    for (let x = 0; x < ww; x++) {
      let u = (x + 0.5) * kx - 0.5;
      if (u < 0) u = 0; else if (u > sw - 1) u = sw - 1;
      const i = Math.floor(u);
      x0[x] = i; x1[x] = Math.min(i + 1, sw - 1); fx[x] = u - i;
    }
    for (let y = 0; y < wh; y++) {
      let v = (y + 0.5) * ky - 0.5;
      if (v < 0) v = 0; else if (v > sh - 1) v = sh - 1;
      const j = Math.floor(v);
      const r0 = j * sw, r1 = Math.min(j + 1, sh - 1) * sw, fy = v - j, o = y * ww;
      for (let x = 0; x < ww; x++) {
        const a = src[r0 + x0[x]], b = src[r0 + x1[x]];
        const c = src[r1 + x0[x]], d = src[r1 + x1[x]];
        const f = fx[x];
        const top = a + (b - a) * f;
        out[o + x] = top + (c + (d - c) * f - top) * fy;
      }
    }
    return out;
  }

  /* A true Gaussian, separable, edges extended. For small radii. */
  function blurExact(a, w, h, sigma, tmp) {
    const r = Math.max(1, Math.ceil(sigma * 3));
    const k = new Float32Array(2 * r + 1);
    let sum = 0;
    for (let i = -r; i <= r; i++) { const v = Math.exp(-(i * i) / (2 * sigma * sigma)); k[i + r] = v; sum += v; }
    for (let i = 0; i < k.length; i++) k[i] /= sum;
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let i = -r; i <= r; i++) {
          let xx = x + i;
          if (xx < 0) xx = 0; else if (xx >= w) xx = w - 1;
          acc += a[o + xx] * k[i + r];
        }
        tmp[o + x] = acc;
      }
    }
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0; x < w; x++) a[o + x] = 0;
      for (let i = -r; i <= r; i++) {
        let yy = y + i;
        if (yy < 0) yy = 0; else if (yy >= h) yy = h - 1;
        const q = yy * w, kk = k[i + r];
        for (let x = 0; x < w; x++) a[o + x] += tmp[q + x] * kk;
      }
    }
  }

  /* One running-sum box blur of radius r along rows (step 1) or columns
     (step w), edges extended. */
  function boxPass(src, dst, w, h, r, horizontal) {
    const len = horizontal ? w : h, lines = horizontal ? h : w;
    const step = horizontal ? 1 : w, lineStep = horizontal ? w : 1;
    const inv = 1 / (2 * r + 1);
    for (let l = 0; l < lines; l++) {
      const o = l * lineStep;
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += src[o + Math.min(Math.max(i, 0), len - 1) * step];
      for (let i = 0; i < len; i++) {
        dst[o + i * step] = acc * inv;
        const add = Math.min(i + r + 1, len - 1), sub = Math.max(i - r, 0);
        acc += src[o + add * step] - src[o + sub * step];
      }
    }
  }

  /* Three box blurs come within a few per cent of a Gaussian, at a cost that
     does not grow with the radius. For large radii. */
  function blurBoxes(a, w, h, sigma, tmp) {
    const n = 3;
    const wIdeal = Math.sqrt(12 * sigma * sigma / n + 1);
    let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--;
    const wu = wl + 2;
    const m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
    for (let i = 0; i < n; i++) {
      const r = ((i < m ? wl : wu) - 1) / 2;
      boxPass(a, tmp, w, h, r, true);
      boxPass(tmp, a, w, h, r, false);
    }
  }

  function blur(a, w, h, sigma) {
    if (sigma < 0.25) return;
    const tmp = new Float32Array(a.length);
    if (sigma <= 2) blurExact(a, w, h, sigma, tmp);
    else blurBoxes(a, w, h, sigma, tmp);
  }

  /*
    The largest value within r along rows or down columns, by van Herk's
    method: the same few steps a sample whatever r is. The line, with r of
    nothing at each end, is cut into blocks of 2r + 1, and any window is the
    end of one block and the start of the next: the larger of the largest from
    there to the block's end, to, and the largest from the next block's start
    so far, from. Down the columns all are taken at once, a row at a time.
    With sign -1 it is the smallest.

    Whatever kind of numbers src and dst hold, the loops only meet floats: a
    loop that has to ask at every sample is half as fast.
  */
  function extreme(src, dst, w, h, r, horizontal, sign) {
    const n = 2 * r + 1, none = -Infinity, row = new Float32Array(w);
    if (horizontal) {
      const m = Math.ceil((w + 2 * r) / n) * n, [line, to, from] = [0, 1, 2].map(() => new Float32Array(m).fill(sign * none));
      for (let o = 0; o < w * h; o += w) {
        line.set(src.subarray(o, o + w), r);
        for (let b = 0; b < m; b += n) {
          for (let i = b, v = none; i < b + n; i++) { const u = sign * line[i]; if (u > v) v = u; from[i] = v; }
          for (let i = b + n - 1, v = none; i >= b; i--) { const u = sign * line[i]; if (u > v) v = u; to[i] = v; }
        }
        for (let x = 0; x < w; x++) { const u = to[x], v = from[x + 2 * r]; row[x] = sign * (u > v ? u : v); }
        dst.set(row, o);
      }
      return;
    }
    const to = new Float32Array(n * w), from = new Float32Array(w), read = (y) => { row.set(src.subarray(y * w, y * w + w)); return row; };
    for (let b = 0; b < h; b += n) {
      for (let j = n - 1; j >= 0; j--) {
        const at = j * w, y = b + j - r;
        if (j === n - 1) to.fill(none, at); else to.copyWithin(at, at + w, at + 2 * w);
        if (y < 0 || y >= h) continue;
        read(y);
        for (let x = 0; x < w; x++) { const v = sign * row[x]; if (v > to[at + x]) to[at + x] = v; }
      }
      from.fill(none);
      for (let j = 0; j < n && b + j < h; j++) {
        const at = j * w, y = b + j + r;
        if (j && y < h) { read(y); for (let x = 0; x < w; x++) { const v = sign * row[x]; if (v > from[x]) from[x] = v; } }
        for (let x = 0; x < w; x++) { const u = to[at + x], v = from[x]; row[x] = sign * (u > v ? u : v); }
        dst.set(row, (b + j) * w);
      }
    }
  }
  function maxPass(src, dst, w, h, r, horizontal) { extreme(src, dst, w, h, r, horizontal, 1); }
  function minPass(src, dst, w, h, r, horizontal) { extreme(src, dst, w, h, r, horizontal, -1); }

  /* The largest (dilate) or smallest (erode) value within a square of
     radius r round each sample, written to out; tmp is scratch. */
  function dilate(a, w, h, r, tmp, out) { maxPass(a, tmp, w, h, r, true); maxPass(tmp, out, w, h, r, false); return out; }
  function erode(a, w, h, r, tmp, out) { minPass(a, tmp, w, h, r, true); minPass(tmp, out, w, h, r, false); return out; }

  /* The paper's own darkness: the median, since most of a drawing is paper,
     but never more than 0.3, so a dark image is not wiped out. */
  function paperLevel(ink) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < ink.length; i++) hist[Math.min(255, (ink[i] * 256) | 0)]++;
    let seen = 0, b = 0;
    for (; b < 255; b++) { seen += hist[b]; if (seen * 2 >= ink.length) break; }
    return Math.min(0.3, (b + 0.5) / 256);
  }

  /*
    Faint lines, 0..100. Each line is brought up to full strength by its own
    darkest point nearby (a maximum over r, smoothed), so a light grey line
    and a black one are both cut at half their own strength: the faint one
    stays unbroken and no thinner than it looks. The floor stops the paper's
    grain from being brought up the same way; the stronger the setting, the
    fainter the lines it reaches.
  */
  function liftFaint(a, w, h, faint, r, shade) {
    const f = Math.min(1, Math.max(0, faint / 100));
    lift(a, w, h, 0.03 + 0.97 * (1 - f) * (1 - f), r, shade);
  }

  /* Each line divided by its own darkest point nearby, or by floor where
     that is less. shade(y), where given, is row y of how much the picture was
     brightened there (vectorize-light.js), and the floor is raised by as
     much: the grain of paper in the shade grew with it, and is no line. */
  function lift(a, w, h, floor, r, shade) {
    const M = new Float32Array(a.length), tmp = new Float32Array(a.length);
    maxPass(a, tmp, w, h, r, true);
    maxPass(tmp, M, w, h, r, false);
    boxPass(M, tmp, w, h, r, true);
    boxPass(tmp, M, w, h, r, false);
    for (let y = 0, i = 0; y < h; y++) {
      const row = shade ? shade(y) : null;
      for (let x = 0; x < w; x++, i++) {
        const f = row ? Math.min(1, floor * row[x]) : floor;
        const v = a[i] / (M[i] > f ? M[i] : f);
        a[i] = v > 1 ? 1 : v;
      }
    }
  }

  /*
    Black lines only: how much of each pixel is black ink laid over the
    colour round it, 0..1, so that the coloured parts of a cartoon count as
    paper, however dark, and only its black lines and black areas as ink.

    A pixel's brightness here is its brightest channel, so a saturated
    colour is bright: red, blue and yellow are all far from black. A line
    is measured against the colour round it, the brightness a closing (the
    largest within BLACK_R, then the smallest of those) leaves once the
    lines are filled in, so the edge of a black line on red, half black and
    half red, is half ink, as is the grey edge of a black line on white.
    BLACK_R grows with the picture: a pen's line is 20 pixels wide where a
    telephone has photographed it.

    A wider area is measured against BLACK_FLOOR instead: a near-black area
    is ink, a dark blue, brown or grey one is not. A pen's black is seldom
    that dark in a photograph, so an area as dark as the picture's own black
    lines are (BLACK_OWN), and no more colourful, is ink too: the inside of
    the thickest lines, and where they cross. The soft edge of a wide black
    area is measured against the colour just outside it, the brightest within
    BLACK_EDGE, so it too is cut where it is half black.

    A thin line that is more colourful than the fill near it (a dark blue
    line on white) is not black, and is let go. A black line in a JPEG has
    colour smeared into it from the fill beside it, but never more than
    that fill has, so it stays. The fill is what is about as bright as the
    closing says, and its colour is read a little way off, at the least within
    BLACK_FILL's second number: a coloured line has smeared its own colour
    over the white beside it. Where lines cross no square is clear of them, so
    the fill is looked for in what is between them.

    A band of a dark colour no wider than a line would be one itself, and a
    black line across it set against the colour beyond: within such a band it
    is set against the band (BLACK_BAND).

    The same smear is let pass inside a solid black area, where it would leave
    holes: a pixel that is black in grey, where black is all round it.
  */
  const BLACK_R = [4, 0.004];     // half the widest line measured against its surroundings: px, and part of the longer side
  const BLACK_EDGE = 2;           // px, the softness of an edge measured against what is outside it
  const BLACK_FLOOR = 0.25;       // a wide area this dark or darker is black
  const BLACK_GATE = [0.04, 0.08]; // a thin line this much more colourful than the fill near it goes
  const BLACK_FILL = [0.9, 3, 1]; // fill is this bright of what is round it, read at its least within 3 px, and near within 1 px more than BLACK_R
  const BLACK_BAND = 0.8;         // a band that is less bright than that part of what is beyond it is measured by itself
  const BLACK_SOLID = [3, 0.15, 0.14]; // solid black: this dark on average within 3 px, and itself this dark in grey
  const BLACK_OWN = [0.66, 0.0001]; // the picture's own black is the median of what is this black, if that is this much of the picture
  const BLACK_LIKE = [1.25, 1.6]; // as dark as that is what is up to 1.25 times as bright, and less so up to 1.6
  const BLACK_LIFT = 0.5;         // thin black lines are brought to full strength above this

  function blackOf(rgba, sw, sh) {
    const n = sw * sh, bytes = () => new Uint8Array(n);
    const V = bytes(), C = bytes(), F = bytes(), E = bytes(), K = bytes(), t1 = bytes(), t2 = bytes();
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      let r = rgba[j], g = rgba[j + 1], b = rgba[j + 2];
      const al = rgba[j + 3];
      // A transparent pixel is paper: white under it.
      if (al < 255) { const k = al / 255, p = 255 - al; r = r * k + p; g = g * k + p; b = b * k + p; }
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
      V[i] = Math.round(mx);
      C[i] = Math.round(mx - mn);
      E[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    }
    // Inside a solid black area, the grey alone.
    boxPass(V, t1, sw, sh, BLACK_SOLID[0], true);
    boxPass(t1, t2, sw, sh, BLACK_SOLID[0], false);
    const deep = 255 * BLACK_SOLID[1], dark = 255 * BLACK_SOLID[2];
    for (let i = 0; i < n; i++) if (t2[i] <= deep && E[i] <= dark && V[i] > E[i]) { V[i] = E[i]; C[i] = 0; }
    // The colour round it.
    const R = Math.max(BLACK_R[0], Math.round(BLACK_R[1] * Math.max(sw, sh)));
    erode(dilate(V, sw, sh, R, t1, t2), sw, sh, R, t1, F);
    const floor = Math.round(255 * BLACK_FLOOR);
    const g0 = 255 * BLACK_GATE[0], g1 = 255 * BLACK_GATE[1];
    const [bright, off, near] = BLACK_FILL;
    const banded = narrowBands();
    // How colourful the fill near is.
    for (let i = 0; i < n; i++) K[i] = V[i] >= bright * F[i] ? C[i] : 255;
    erode(K, sw, sh, off, t1, t2);
    for (let i = 0; i < n; i++) if (V[i] < bright * F[i]) t2[i] = 0;
    dilate(t2, sw, sh, R + near, t1, K);
    // Next to black (anything that dark within BLACK_EDGE + 1), the colour
    // just outside, where that is brighter.
    dilate(V, sw, sh, BLACK_EDGE, t1, t2);
    erode(V, sw, sh, BLACK_EDGE + 1, t1, E);
    for (let i = 0; i < n; i++) if (E[i] < floor && t2[i] > F[i]) F[i] = t2[i];
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let v = 1 - V[i] / (F[i] > floor ? F[i] : floor);
      if (v <= 0) continue;
      out[i] = v * passes(C[i] - K[i]);
      if (banded && banded[i] > 255 * out[i]) out[i] = banded[i] / 255;
    }
    /* How much of a pixel more colourful than the fill by so much stays. */
    function passes(more) { return more <= g0 ? 1 : more >= g0 + g1 ? 0 : 1 - (more - g0) / g1; }

    /* Black across bands that the closing fills in, as if they were lines: a
       closing of half the reach leaves the band itself to measure by. In
       bytes, or null where the picture has none. */
    function narrowBands() {
      const r = R >> 1, f = bytes(), within = (i) => f[i] > floor && f[i] < BLACK_BAND * F[i];
      erode(dilate(V, sw, sh, r, t1, t2), sw, sh, r, t1, f);
      let some = 0;
      for (let i = 0; i < n; i++) if (within(i) && 2 * V[i] < f[i]) some++;
      if (!some) return null;
      const k = bytes(), got = bytes();
      for (let i = 0; i < n; i++) k[i] = V[i] >= bright * f[i] ? C[i] : 255;
      erode(k, sw, sh, 1, t1, t2);
      for (let i = 0; i < n; i++) if (V[i] < bright * f[i]) t2[i] = 0;
      dilate(t2, sw, sh, r + near, t1, k);
      for (let i = 0; i < n; i++) if (within(i) && V[i] < f[i]) got[i] = Math.round(255 * (1 - V[i] / f[i]) * passes(C[i] - k[i]));
      return got;
    }

    // Wide areas in the black of the lines, unless that is dark enough for
    // the floor as it is.
    const dim = new Uint32Array(256), tint = new Uint32Array(256);
    let sure = 0;
    for (let i = 0; i < n; i++) if (out[i] >= BLACK_OWN[0]) { dim[V[i]]++; tint[C[i]]++; sure++; }
    if (sure < BLACK_OWN[1] * n) return out;
    const mid = (hist) => { let k = 0; for (let s = hist[0]; 2 * s < sure; s += hist[k]) k++; return k; };
    const own = mid(dim), lo = BLACK_LIKE[0] * own, hi = BLACK_LIKE[1] * own, most = mid(tint) + g0;
    if (own < 0.4 * floor) return out;
    for (let i = 0; i < n; i++) {
      if (F[i] >= hi || V[i] >= hi || C[i] >= most + g1) continue;
      const v = BLACK_OWN[0] * (V[i] <= lo ? 1 : (hi - V[i]) / (hi - lo)) * (C[i] <= most ? 1 : 1 - (C[i] - most) / g1);
      if (v > out[i]) out[i] = v;
    }
    return out;
  }

  /* Otsu's threshold over the field: the split that best separates ink from
     paper. */
  function otsu(a) {
    const hist = new Float64Array(256);
    for (let i = 0; i < a.length; i++) {
      let b = (a[i] * 256) | 0;
      if (b > 255) b = 255; else if (b < 0) b = 0;
      hist[b]++;
    }
    let total = 0, sum = 0;
    for (let i = 0; i < 256; i++) { total += hist[i]; sum += i * hist[i]; }
    let wB = 0, sumB = 0, best = -1, at = 127;
    for (let i = 0; i < 255; i++) {
      wB += hist[i];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sumB += i * hist[i];
      const d = sumB / wB - (sum - sumB) / wF;
      const between = wB * wF * d * d;
      if (between > best) { best = between; at = i; }
    }
    return (at + 1) / 256;
  }

  /*
    The field, enlarged by p.detail (held under maxWork pixels in all), with a
    one-sample border of zero all round so every outline closes inside it.
    Sample (gx, gy) of the padded grid sits at source coordinate
    ((gx - 0.5) / sx, (gy - 0.5) / sy).

    With faint lines on, the paper's own tone is taken off first (a grey
    scan's paper is not ink), and the lines are lifted after the smoothing,
    so it is the smoothed line whose strength is measured. Where the light has
    been evened out that tone is what vectorize-light.js left of it, mostly
    nothing: the one most of the picture has may be that of the table the sheet
    lies on.

    With p.black, the field is blackOf's instead, and faint lines play no
    part: a line not black is not wanted. Thin black lines, which the
    smoothing leaves at part strength, are lifted all the same, but only
    above BLACK_LIFT, so a faint trace of colour is not.
  */
  function buildField(src, p, maxWork) {
    const sw = src.width, sh = src.height;
    let s = Math.max(0.05, +p.detail || 1);
    const cap = Math.sqrt((maxWork || 10e6) / (sw * sh));
    if (s > cap) s = cap;
    const ww = Math.max(1, Math.round(sw * s)), wh = Math.max(1, Math.round(sh * s));
    const black = !!p.black;
    const smooth = +p.smooth || 0, faint = black ? 0 : +p.faint || 0;
    const ink = black ? blackOf(src.rgba, sw, sh) : inkOf(src.rgba, sw, sh, !!p.invert);
    if (faint > 0) {
      const paper = src.shade ? src.tone : paperLevel(ink), k = 1 / (1 - paper);
      for (let i = 0; i < ink.length; i++) { const v = (ink[i] - paper) * k; ink[i] = v > 0 ? v : 0; }
    }
    const a = (ww === sw && wh === sh) ? ink : resample(ink, sw, sh, ww, wh);
    blur(a, ww, wh, smooth * s);
    const reach = Math.max(2, Math.round((2 + 2 * smooth) * s));
    if (black) lift(a, ww, wh, BLACK_LIFT, reach);
    else if (faint > 0) liftFaint(a, ww, wh, faint, reach, src.shade ? src.shade(ww, wh) : null);
    const GW = ww + 2, GH = wh + 2;
    const P = new Float32Array(GW * GH);
    for (let y = 0; y < wh; y++) P.set(a.subarray(y * ww, (y + 1) * ww), (y + 1) * GW + 1);
    return { P, GW, GH, ww, wh, sx: ww / sw, sy: wh / sh, auto: otsu(a) };
  }

  // ── 2. Outlines: marching squares ─────────────────────────────────────────

  /*
    A cell's corners are numbered clockwise on screen, 0 top-left, 1
    top-right, 2 bottom-right, 3 bottom-left, and its edge k runs from corner
    k to corner k + 1. Walking clockwise round a cell, an edge where the walk
    passes from paper into ink is where an outline enters the cell, and the
    outline leaves by the next edge where the walk passes from ink back to
    paper -- which keeps the ink on the outline's left. In a saddle cell (ink
    at two opposite corners) the cell's centre decides whether the two inks
    join: if they do, the outline leaves by the edge before instead of after.
    Leaving a cell by edge k, the outline enters the next cell by edge k + 2.
  */
  function traceContours(P, GW, GH, t) {
    const ins = new Uint8Array(GW * GH);
    for (let i = 0; i < ins.length; i++) ins[i] = P[i] > t ? 1 : 0;
    const NHW = GW - 1;
    const visited = new Uint8Array(NHW * GH);
    const loops = [];
    let buf = new Float32Array(1 << 15);
    const maxSteps = 4 * GW * GH;

    for (let y = 1; y < GH - 1; y++) {
      for (let x = 0; x < GW - 1; x++) {
        const i = y * GW + x;
        const a = ins[i];
        if (a === ins[i + 1] || visited[y * NHW + x]) continue;
        // The horizontal edge (x, y) is crossed: enter by it from whichever
        // of its two cells sees it as paper-to-ink.
        let cx = x, cy = a ? y - 1 : y, k = a ? 2 : 0;
        const sx = cx, sy = cy, sk = k;
        let n = 0, steps = 0;
        do {
          const i0 = cy * GW + cx;
          const v0 = P[i0], v1 = P[i0 + 1], v2 = P[i0 + GW + 1], v3 = P[i0 + GW];
          let px, py;
          if (k === 0) { px = cx + (t - v0) / (v1 - v0); py = cy; visited[cy * NHW + cx] = 1; }
          else if (k === 1) { px = cx + 1; py = cy + (t - v1) / (v2 - v1); }
          else if (k === 2) { px = cx + 1 - (t - v2) / (v3 - v2); py = cy + 1; visited[(cy + 1) * NHW + cx] = 1; }
          else { px = cx; py = cy + 1 - (t - v3) / (v0 - v3); }
          if (n + 2 > buf.length) { const nb = new Float32Array(buf.length * 2); nb.set(buf); buf = nb; }
          buf[n++] = px; buf[n++] = py;

          const b0 = ins[i0], b1 = ins[i0 + 1], b2 = ins[i0 + GW + 1], b3 = ins[i0 + GW];
          let e;
          if (b0 === b2 && b1 === b3 && b0 !== b1) {
            e = ((v0 + v1 + v2 + v3) * 0.25 > t) ? (k + 3) & 3 : (k + 1) & 3;
          } else if (b0 && !b1) e = 0;
          else if (b1 && !b2) e = 1;
          else if (b2 && !b3) e = 2;
          else e = 3;
          if (e === 0) cy--; else if (e === 1) cx++; else if (e === 2) cy++; else cx--;
          k = (e + 2) & 3;
          if (++steps > maxSteps) throw new Error('An outline did not close.');
        } while (cx !== sx || cy !== sy || k !== sk);

        const pts = buf.slice(0, n);
        let area = 0, len = 0;
        for (let j = 0, m = n - 2; j < n; m = j, j += 2) {
          area += pts[m] * pts[j + 1] - pts[j] * pts[m + 1];
          len += Math.hypot(pts[j] - pts[m], pts[j + 1] - pts[m + 1]);
        }
        // len: its length. ink: a sample of the ink it bounds, for labelInk.
        loops.push({ pts, area: area / 2, len, ink: a ? i : i + 1 });
      }
    }
    return loops;
  }

  /*
    The pieces of ink: each sample above t gets the number of the piece it
    belongs to, 1, 2, ..., and paper 0. Samples side by side are one piece,
    and two at the corners of a saddle cell are where traceContours joins
    them (the cell's centre above t), so the outline of a piece and its
    holes all bound the same piece. Each piece's darkest sample is its
    seed: the point that stays inside it as the settings change, by which a
    removed piece is found again.
  */
  function labelInk(P, GW, GH, t) {
    const n = GW * GH;
    const par = new Int32Array(n);
    for (let i = 0; i < n; i++) par[i] = P[i] > t ? i : -1;
    const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    const join = (a, b) => { a = find(a); b = find(b); if (a < b) par[b] = a; else if (b < a) par[a] = b; };
    for (let y = 0; y < GH - 1; y++) {
      for (let x = 0, i0 = y * GW; x < GW - 1; x++, i0++) {
        const i1 = i0 + 1, i3 = i0 + GW, i2 = i3 + 1;
        const b0 = par[i0] >= 0, b1 = par[i1] >= 0, b2 = par[i2] >= 0, b3 = par[i3] >= 0;
        if (b0) { if (b1) join(i0, i1); if (b3) join(i0, i3); }
        if (b0 === b2 && b1 === b3 && b0 !== b1 && (P[i0] + P[i1] + P[i2] + P[i3]) * 0.25 > t) {
          if (b0) join(i0, i2); else join(i1, i3);
        }
      }
    }
    // Number the pieces in the order their first samples come. A piece's
    // root is its first sample, so it is numbered before the rest point to it.
    for (let i = 0; i < n; i++) if (par[i] >= 0) par[i] = find(i);
    let count = 0;
    for (let i = 0; i < n; i++) {
      const r = par[i];
      if (r < 0) par[i] = 0;
      else if (r === i) par[i] = ++count;
      else par[i] = par[r];
    }
    const seed = new Int32Array(count + 1), best = new Float32Array(count + 1);
    for (let i = 0; i < n; i++) {
      const k = par[i];
      if (k && P[i] > best[k]) { best[k] = P[i]; seed[k] = i; }
    }
    return { labels: par, count, seed };
  }

  /*
    How wide the drawing's lines are, in source pixels, s samples to each; 0
    where there is nothing. Along some of the rows and columns each stretch of
    ink is measured, h samples long, and the stretch that crosses it in its
    middle, v. A straight line w wide has 1/w² = 1/h² + 1/v², whichever way it
    runs. Of all these w the middlemost, each counting for the less the wider
    it is, so that black areas do not count for more than the lines round
    them; dust, pieces under three pixels square, not at all.
  */
  function strokeWidth(P, GW, GH, t, s, T) {
    const size = new Float64Array(T.count + 1), found = [];
    for (const loop of T.loops) size[T.labels[loop.ink]] += loop.area;
    // The stretch of ink through sample i in steps of d, with room for so many
    // to each side: how long it is, its ends between the samples; its middle
    // and its last sample.
    const stretch = (i, d, before, after) => {
      let a = i, b = i;
      while (before > 0 && P[a - d] >= t) { a -= d; before--; }
      while (after > 0 && P[b + d] >= t) { b += d; after--; }
      const n = (b - a) / d, end = (j, k) => (P[j] - t) / (P[j] - P[k]);
      return { long: n + (before ? end(a, a - d) : 0) + (after ? end(b, b + d) : 0), middle: a + d * (n >> 1), last: b };
    };
    // Along every step-th of the n lines of samples, each across long: e from
    // one line to the next, d from one sample to the next in it.
    const along = (n, across, d, e, step) => {
      for (let y = step >> 1; y < n; y += step) {
        for (let x = 0; x < across; x++) {
          const i = y * e + x * d;
          if (P[i] < t) continue;
          const h = stretch(i, d, x, across - 1 - x), v = stretch(h.middle, e, y, n - 1 - y).long;
          if (Math.abs(size[T.labels[h.middle]]) >= 9 * s * s) found.push(h.long * v / Math.max(1e-9, Math.hypot(h.long, v)));
          x = (h.last - y * e) / d;
        }
      }
    };
    const step = Math.max(1, Math.round(Math.min(GW, GH) / 500));
    along(GH, GW, 1, GW, step);
    along(GW, GH, GW, 1, step);
    found.sort((a, b) => a - b);
    const all = found.reduce((a, w) => a + 1 / Math.max(1, w), 0);
    let seen = 0;
    for (const w of found) { seen += 1 / Math.max(1, w); if (2 * seen >= all) return w / s; }
    return 0;
  }

  /* The piece at source point (x, y): the darkest ink sample within about
     a source pixel of it that is not of a piece in gone, or 0 where there is
     none. */
  function pieceAt(T, F, P, x, y, gone) {
    const gx = Math.round(x * F.sx + 0.5), gy = Math.round(y * F.sy + 0.5);
    const r = Math.max(1, Math.round((F.sx + F.sy) / 2));
    let best = -1, k = 0;
    for (let yy = Math.max(0, gy - r); yy <= Math.min(F.GH - 1, gy + r); yy++) {
      for (let xx = Math.max(0, gx - r); xx <= Math.min(F.GW - 1, gx + r); xx++) {
        const i = yy * F.GW + xx, l = T.labels[i];
        if (l && P[i] > best && !(gone && gone.has(l))) { best = P[i]; k = l; }
      }
    }
    return k;
  }

  /*
    A stroke laid on field P: { r, pts: [x0, y0, x1, y1, ...] } in source
    pixels, a run of round-ended segments of radius r, or the one point of a
    dab. It leaves paper, or with draw ink. Its edge is a sample soft, so the
    outline along it comes out smooth.
  */
  function strokeOn(P, F, st, draw) {
    const GW = F.GW, GH = F.GH, s = (F.sx + F.sy) / 2;
    const R = Math.max(0.5, (+st.r || 0) * s), pts = st.pts || [], m = pts.length >> 1;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const Q = new Float64Array(2 * m);
    for (let k = 0; k < m; k++) {
      const x = Q[2 * k] = pts[2 * k] * F.sx + 0.5, y = Q[2 * k + 1] = pts[2 * k + 1] * F.sy + 0.5;
      if (!(Number.isFinite(x) && Number.isFinite(y))) return;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    x0 = Math.max(1, Math.floor(x0 - R - 1)); x1 = Math.min(GW - 2, Math.ceil(x1 + R + 1));
    y0 = Math.max(1, Math.floor(y0 - R - 1)); y1 = Math.min(GH - 2, Math.ceil(y1 + R + 1));
    if (!(x1 >= x0 && y1 >= y0)) return;
    // How much of each sample the stroke covers, over all its segments
    // first, so that where two meet the edge is one edge.
    const bw = x1 - x0 + 1, cover = new Float32Array(bw * (y1 - y0 + 1));
    for (let k = 0; k < Math.max(1, m - 1); k++) {
      const e = k + 1 < m ? k + 1 : k;
      const ax = Q[2 * k], ay = Q[2 * k + 1], bx = Q[2 * e], by = Q[2 * e + 1];
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      const u0 = Math.max(x0, Math.floor(Math.min(ax, bx) - R - 1)), u1 = Math.min(x1, Math.ceil(Math.max(ax, bx) + R + 1));
      const v0 = Math.max(y0, Math.floor(Math.min(ay, by) - R - 1)), v1 = Math.min(y1, Math.ceil(Math.max(ay, by) + R + 1));
      for (let y = v0; y <= v1; y++) {
        for (let x = u0; x <= u1; x++) {
          let u = L2 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0;
          if (u < 0) u = 0; else if (u > 1) u = 1;
          const ex = x - ax - u * dx, ey = y - ay - u * dy;
          const c = R + 0.5 - Math.sqrt(ex * ex + ey * ey), q = (y - y0) * bw + x - x0;
          if (c > cover[q]) cover[q] = c > 1 ? 1 : c;
        }
      }
    }
    for (let y = y0, q = 0; y <= y1; y++) {
      for (let x = x0, i = y * GW + x0; x <= x1; x++, i++, q++) {
        const c = cover[q];
        if (c <= 0) continue;
        if (!draw) P[i] *= 1 - c; else if (c > P[i]) P[i] = c;
      }
    }
  }

  /*
    The edits made on a field in the order they were made. An edit is
    { erase: stroke }, { draw: stroke } or { remove: [x, y] }, the last a
    point of the piece to take out. A piece taken out is only noted (gone)
    until a stroke follows, and is then cleared from the field: what is drawn
    where it was must not bring it back or go with it.

    Give state back to go on from there with a longer list of edits. It
    holds P, the field; T, its pieces, or null where they are not worked out;
    gone, the pieces of T to leave out; and hits, for each edit that took a
    piece out of this field, { k, turn }: which piece, and of which T, the
    pieces being worked out anew after each stroke. before(T, gone, turn),
    where given, is called with each T there is before it is let go.
  */
  function editField(F, t, ops, state, before) {
    const E = state || { P: F.P, own: false, T: null, gone: new Set(), turn: 0, hits: [], done: 0 };
    const change = () => {
      if (!E.own) { E.P = E.P.slice(); E.own = true; }
      if (E.gone.size) {
        if (before) before(E.T, E.gone, E.turn);
        const L = E.T.labels;
        for (let i = 0; i < L.length; i++) if (L[i] && E.gone.has(L[i])) E.P[i] = 0;
        E.gone = new Set();
      }
      E.T = null;
      E.turn++;
    };
    for (; E.done < ops.length; E.done++) {
      const op = ops[E.done];
      let hit = null;
      if (op.remove) {
        if (!E.T) E.T = labelInk(E.P, F.GW, F.GH, t);
        const k = pieceAt(E.T, F, E.P, +op.remove[0], +op.remove[1], E.gone);
        if (k) { E.gone.add(k); hit = { k, turn: E.turn }; }
      } else if (op.erase || op.draw) {
        change();
        strokeOn(E.P, F, op.erase || op.draw, !!op.draw);
      }
      E.hits.push(hit);
    }
    return E;
  }

  // ── 3 and 4. Corners and curves ───────────────────────────────────────────

  function bez(c, u, out) {
    const v = 1 - u, b0 = v * v * v, b1 = 3 * v * v * u, b2 = 3 * v * u * u, b3 = u * u * u;
    out[0] = b0 * c[0] + b1 * c[2] + b2 * c[4] + b3 * c[6];
    out[1] = b0 * c[1] + b1 * c[3] + b2 * c[5] + b3 * c[7];
  }

  function chordParams(Q, first, last) {
    const n = last - first + 1;
    const u = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      const a = 2 * (first + i), b = a - 2;
      u[i] = u[i - 1] + Math.hypot(Q[a] - Q[b], Q[a + 1] - Q[b + 1]);
    }
    const L = u[n - 1];
    if (L > 0) for (let i = 1; i < n; i++) u[i] /= L;
    else for (let i = 1; i < n; i++) u[i] = i / (n - 1);
    return u;
  }

  /* The least-squares cubic through Q[first..last] with the end tangents
     given: only the two handle lengths are free. */
  function generate(Q, first, last, u, t1x, t1y, t2x, t2y) {
    const p0x = Q[2 * first], p0y = Q[2 * first + 1], p3x = Q[2 * last], p3y = Q[2 * last + 1];
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
    for (let i = 0; i < u.length; i++) {
      const t = u[i], v = 1 - t;
      const b0 = v * v * v, b1 = 3 * v * v * t, b2 = 3 * v * t * t, b3 = t * t * t;
      const a1x = t1x * b1, a1y = t1y * b1, a2x = t2x * b2, a2y = t2y * b2;
      c00 += a1x * a1x + a1y * a1y;
      c01 += a1x * a2x + a1y * a2y;
      c11 += a2x * a2x + a2y * a2y;
      const j = 2 * (first + i);
      const tx = Q[j] - (p0x * (b0 + b1) + p3x * (b2 + b3));
      const ty = Q[j + 1] - (p0y * (b0 + b1) + p3y * (b2 + b3));
      x0 += a1x * tx + a1y * ty;
      x1 += a2x * tx + a2y * ty;
    }
    const det = c00 * c11 - c01 * c01;
    let al = det ? (x0 * c11 - x1 * c01) / det : 0;
    let ar = det ? (c00 * x1 - c01 * x0) / det : 0;
    const seg = Math.hypot(p3x - p0x, p3y - p0y);
    const eps = 1e-6 * seg;
    // Handles that point backwards or reach far past the chord give loops and
    // overshoot; Schneider's fallback of a third of the chord is safer.
    if (al < eps || ar < eps || al > 2 * seg || ar > 2 * seg) al = ar = seg / 3;
    return [p0x, p0y, p0x + t1x * al, p0y + t1y * al, p3x + t2x * ar, p3y + t2y * ar, p3x, p3y];
  }

  function maxError(Q, first, last, c, u) {
    let max = 0, at = (first + last) >> 1;
    const p = [0, 0];
    for (let i = 1; i < u.length - 1; i++) {
      bez(c, u[i], p);
      const j = 2 * (first + i);
      const dx = p[0] - Q[j], dy = p[1] - Q[j + 1];
      const d = dx * dx + dy * dy;
      if (d >= max) { max = d; at = first + i; }
    }
    return [max, at];
  }

  /* One Newton step on each parameter towards the closest point of the curve. */
  function reparam(Q, first, c, u) {
    const out = new Float64Array(u.length);
    const p = [0, 0];
    const d1 = [3 * (c[2] - c[0]), 3 * (c[3] - c[1]), 3 * (c[4] - c[2]), 3 * (c[5] - c[3]), 3 * (c[6] - c[4]), 3 * (c[7] - c[5])];
    const d2 = [2 * (d1[2] - d1[0]), 2 * (d1[3] - d1[1]), 2 * (d1[4] - d1[2]), 2 * (d1[5] - d1[3])];
    for (let i = 0; i < u.length; i++) {
      const t = u[i], v = 1 - t;
      bez(c, t, p);
      const qx = v * v * d1[0] + 2 * v * t * d1[2] + t * t * d1[4];
      const qy = v * v * d1[1] + 2 * v * t * d1[3] + t * t * d1[5];
      const rx = v * d2[0] + t * d2[2], ry = v * d2[1] + t * d2[3];
      const j = 2 * (first + i);
      const ex = p[0] - Q[j], ey = p[1] - Q[j + 1];
      const den = qx * qx + qy * qy + ex * rx + ey * ry;
      let nt = den ? t - (ex * qx + ey * qy) / den : t;
      if (!(nt >= 0)) nt = 0; else if (nt > 1) nt = 1;
      out[i] = nt;
    }
    return out;
  }

  function unit(x, y) {
    const l = Math.hypot(x, y);
    return l > 1e-12 ? [x / l, y / l] : [1, 0];
  }

  /*
    Schneider's fit of Q[first..last] within sqrt(err2), splitting at the
    worst point until each piece fits. A stack in place of recursion, so a
    long outline cannot run out of call stack; the left piece is always
    finished first, which keeps the curves in path order. Each curve is
    appended to out as its two handles and its end point.
  */
  function fitRange(Q, first, last, t1, t2, err2, m, out) {
    const stack = [[first, last, t1[0], t1[1], t2[0], t2[1]]];
    while (stack.length) {
      const [f, l, ax, ay, bx, by] = stack.pop();
      const n = l - f + 1;
      if (n === 2) {
        const d = Math.hypot(Q[2 * l] - Q[2 * f], Q[2 * l + 1] - Q[2 * f + 1]) / 3;
        out.push(Q[2 * f] + ax * d, Q[2 * f + 1] + ay * d, Q[2 * l] + bx * d, Q[2 * l + 1] + by * d, Q[2 * l], Q[2 * l + 1]);
        continue;
      }
      let u = chordParams(Q, f, l);
      let c = generate(Q, f, l, u, ax, ay, bx, by);
      let [e, split] = maxError(Q, f, l, c, u);
      if (e > err2 && e < 16 * err2) {
        for (let it = 0; it < 4; it++) {
          u = reparam(Q, f, c, u);
          c = generate(Q, f, l, u, ax, ay, bx, by);
          [e, split] = maxError(Q, f, l, c, u);
          if (e <= err2) break;
        }
      }
      if (e <= err2) { out.push(c[2], c[3], c[4], c[5], c[6], c[7]); continue; }
      if (split <= f) split = f + 1; else if (split >= l) split = l - 1;
      // The tangent at the split from points on either side, so both pieces
      // meet there smoothly.
      const q = Math.max(1, Math.min(m, split - f, l - split));
      const tc = unit(Q[2 * (split - q)] - Q[2 * (split + q)], Q[2 * (split - q) + 1] - Q[2 * (split + q) + 1]);
      stack.push([split, l, -tc[0], -tc[1], bx, by]);
      stack.push([f, split, ax, ay, tc[0], tc[1]]);
    }
  }

  /* Where the outline turns more sharply than maxTurn (radians), measured
     over m points either side, keeping only the sharpest point of each turn. */
  function findCorners(pts, n, m, maxTurn) {
    if (!(maxTurn < Math.PI) || n < 2 * m + 3) return [];
    const turn = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = (i - m + n) % n, b = (i + m) % n;
      const ax = pts[2 * i] - pts[2 * a], ay = pts[2 * i + 1] - pts[2 * a + 1];
      const bx = pts[2 * b] - pts[2 * i], by = pts[2 * b + 1] - pts[2 * i + 1];
      const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      if (!la || !lb) continue;
      let c = (ax * bx + ay * by) / (la * lb);
      if (c > 1) c = 1; else if (c < -1) c = -1;
      turn[i] = Math.acos(c);
    }
    const corners = [];
    for (let i = 0; i < n; i++) {
      const v = turn[i];
      if (v <= maxTurn) continue;
      // The sharpest within m either side; of equals, the first.
      let best = true;
      for (let j = 1; j <= m; j++) {
        if (turn[(i - j + n) % n] >= v || turn[(i + j) % n] > v) { best = false; break; }
      }
      if (best) corners.push(i);
    }
    return corners;
  }

  /*
    The path data for all loops whose area clears p.specks (in source px²),
    in source pixel coordinates. p.tolerance is the curve tolerance in source
    px; p.corners, 0..100, how readily a sharp turn is kept as a corner (0
    never).
  */
  function fitLoops(loops, p, sx, sy) {
    const c = fitContext(p, sx, sy);
    const minArea = (+p.specks || 0) * sx * sy;
    const parts = [];
    let shapes = 0, curves = 0;
    for (const loop of loops) {
      if (Math.abs(loop.area) < minArea) continue;
      const f = fitLoop(loop, c);
      if (!f) continue;
      parts.push(f.d);
      shapes++;
      curves += f.curves;
    }
    return { d: parts.join(''), shapes, curves };
  }

  /* What fitLoop needs from the curve settings and the field's scale. frame,
     where given, is the picture's own edge [x0, y0, x1, y1] in the padded
     grid: an outline that comes to it has a corner there, and runs along it
     dead straight. */
  function fitContext(p, sx, sy, frame) {
    const s = (sx + sy) / 2;
    const tol = Math.max(0.02, +p.tolerance || 0.5) * s;
    const cornerLevel = +p.corners || 0;
    return {
      sx, sy, err2: tol * tol, m: Math.max(2, Math.round(2 * s)),
      maxTurn: cornerLevel > 0 ? (180 - cornerLevel * 1.35) * Math.PI / 180 : Infinity,
      frame: frame || null,
    };
  }

  /* Which sides of the frame a point lies on: 1 left, 2 top, 4 right, 8
     bottom. */
  function onFrame(x, y, f) {
    return (Math.abs(x - f[0]) < 0.02 ? 1 : 0) | (Math.abs(y - f[1]) < 0.02 ? 2 : 0) |
      (Math.abs(x - f[2]) < 0.02 ? 4 : 0) | (Math.abs(y - f[3]) < 0.02 ? 8 : 0);
  }

  /* An outline's points with the frame's corners put in where it goes round
     one (marching squares cuts them off), and which of them are corners for
     lying where the outline comes to the frame, leaves it or turns with it. */
  function frameLoop(pts, n, f) {
    const out = [], hard = [];
    let on = onFrame(pts[2 * n - 2], pts[2 * n - 1], f);
    for (let i = 0; i < n; i++) {
      const x = pts[2 * i], y = pts[2 * i + 1], now = onFrame(x, y, f), before = on;
      on = now;
      if (now && before && !(now & before)) {
        const side = now | before;
        out.push(side & 1 ? f[0] : f[2], side & 2 ? f[1] : f[3]);
        hard.push(out.length / 2 - 1);
      } else if (!now !== !before) {
        // Coming to the frame, this point is the corner; leaving it, the last.
        if (now) hard.push(out.length / 2);
        else if (out.length) hard.push(out.length / 2 - 1);
        else hard.push(-1);
      }
      out.push(x, y);
    }
    const m = out.length / 2;
    return { pts: Float64Array.from(out), n: m, hard: [...new Set(hard.map(i => (i + m) % m))].sort((a, b) => a - b) };
  }

  /* One outline's path data, in source pixels, with its number of curves
     and the box round its points [x0, y0, x1, y1]; null for an outline of
     fewer than three points. */
  function fitLoop(loop, c) {
    const { sx, sy, err2, m, maxTurn } = c;
    const raw = loop.pts;
    // Drop repeated points (where the contour passes a sample exactly).
    let pts = new Float64Array(raw.length);
    let n = 0;
    for (let j = 0; j < raw.length; j += 2) {
      if (n && Math.abs(raw[j] - pts[2 * n - 2]) < 1e-4 && Math.abs(raw[j + 1] - pts[2 * n - 1]) < 1e-4) continue;
      pts[2 * n] = raw[j]; pts[2 * n + 1] = raw[j + 1]; n++;
    }
    if (n > 1 && Math.abs(pts[0] - pts[2 * n - 2]) < 1e-4 && Math.abs(pts[1] - pts[2 * n - 1]) < 1e-4) n--;
    if (n < 3) return null;

    let hard = null;
    if (c.frame) {
      const f = frameLoop(pts, n, c.frame);
      if (f.hard.length) { pts = f.pts; n = f.n; hard = f.hard; }
    }
    let corners = findCorners(pts, n, m, maxTurn);
    if (hard) {
      // Where the frame has a corner, one found near by is the same corner.
      const near = (i) => hard.some(j => { const d = Math.abs(i - j); return Math.min(d, n - d) <= m; });
      corners = hard.concat(corners.filter(i => !near(i))).sort((a, b) => a - b);
    }
    const start = corners.length ? corners[0] : 0;
    // The loop from its first corner (or its first point) round to the same
    // point again.
    const Q = new Float64Array(2 * (n + 1));
    for (let j = 0; j <= n; j++) {
      const k = (start + j) % n;
      Q[2 * j] = pts[2 * k]; Q[2 * j + 1] = pts[2 * k + 1];
    }
    const out = [];
    if (!corners.length) {
      const mm = Math.min(m, Math.floor(n / 3));
      const t = unit(Q[2 * mm] - Q[2 * (n - mm)], Q[2 * mm + 1] - Q[2 * (n - mm) + 1]);
      fitRange(Q, 0, n, t, [-t[0], -t[1]], err2, m, out);
    } else {
      const idx = corners.map(cn => (cn - start + n) % n).sort((a, b) => a - b);
      idx.push(n);
      for (let j = 0; j + 1 < idx.length; j++) {
        const f = idx[j], l = idx[j + 1];
        if (l - f < 2) {
          const d = Math.hypot(Q[2 * l] - Q[2 * f], Q[2 * l + 1] - Q[2 * f + 1]) / 3;
          const tt = unit(Q[2 * l] - Q[2 * f], Q[2 * l + 1] - Q[2 * f + 1]);
          out.push(Q[2 * f] + tt[0] * d, Q[2 * f + 1] + tt[1] * d, Q[2 * l] - tt[0] * d, Q[2 * l + 1] - tt[1] * d, Q[2 * l], Q[2 * l + 1]);
          continue;
        }
        const q = Math.max(1, Math.min(m, l - f - 1));
        const t1 = unit(Q[2 * (f + q)] - Q[2 * f], Q[2 * (f + q) + 1] - Q[2 * f + 1]);
        const t2 = unit(Q[2 * (l - q)] - Q[2 * l], Q[2 * (l - q) + 1] - Q[2 * l + 1]);
        fitRange(Q, f, l, t1, t2, err2, m, out);
      }
    }
    const X = (v) => Math.round(((v - 0.5) / sx) * 100) / 100;
    const Y = (v) => Math.round(((v - 0.5) / sy) * 100) / 100;
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    const pt = (x, y) => {
      if (x < box[0]) box[0] = x; if (x > box[2]) box[2] = x;
      if (y < box[1]) box[1] = y; if (y > box[3]) box[3] = y;
      return x + ' ' + y;
    };
    const d = ['M', pt(X(Q[0]), Y(Q[1]))];
    for (let j = 0; j < out.length; j += 6) {
      d.push('C', pt(X(out[j]), Y(out[j + 1])), pt(X(out[j + 2]), Y(out[j + 3])), pt(X(out[j + 4]), Y(out[j + 5])));
    }
    d.push('Z');
    return { d: d.join(' ').replace(/ ?([MCZ]) ?/g, '$1'), curves: out.length / 6, box };
  }

  /* The thresholded field as an RGBA image (ink black), at most ~4 Mpx: of
     P (F.P, or the field with erasures out), with the pieces in gone (by
     T's labels) left out as paper. */
  function previewOf(F, t, P, T, gone) {
    const G = P || F.P, L = T && gone && gone.size ? T.labels : null;
    const f = Math.max(1, Math.ceil(Math.sqrt(F.ww * F.wh / 4e6)));
    const w = Math.ceil(F.ww / f), h = Math.ceil(F.wh / f);
    const px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const gy = Math.min(F.wh - 1, y * f + (f >> 1)) + 1;
      for (let x = 0; x < w; x++) {
        const gx = Math.min(F.ww - 1, x * f + (f >> 1)) + 1;
        const i = gy * F.GW + gx;
        const v = G[i] > t && !(L && gone.has(L[i])) ? 0 : 255;
        const o = 4 * (y * w + x);
        px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = 255;
      }
    }
    return { width: w, height: h, data: px };
  }

  // ── The drawing as kept ───────────────────────────────────────────────────

  /* An outline's points as a key: the same points, the same key. */
  function loopKey(loop) {
    const q = loop.pts;
    let a = 0, b = 0;
    for (let i = 0; i < q.length; i++) { a += q[i] * (i + 1); b += q[i] * q[i]; }
    return q.length + ':' + q[0] + ',' + q[1] + ':' + a + ':' + b;
  }

  /*
    The outlines of one field grouped into pieces, each with the holes in it,
    in the order their outer outlines come, less the outlines smaller than
    minArea (in samples) and the pieces in gone. fitOf(loop) is the outline's
    fitted curves (fitLoop's); seedOf(k), piece k's seed, the point to find
    it by. Each is { d, box, seed, curves }, in source pixels.
  */
  function gather(T, minArea, fitOf, gone, seedOf) {
    const order = [], byPiece = new Map();
    for (const loop of T.loops) {
      if (Math.abs(loop.area) < minArea) continue;
      const k = T.labels[loop.ink];
      if (gone && gone.has(k)) continue;
      const f = fitOf(loop);
      if (!f) continue;
      let g = byPiece.get(k);
      if (!g) { g = { parts: [], box: [Infinity, Infinity, -Infinity, -Infinity], seed: seedOf(k), curves: 0 }; byPiece.set(k, g); order.push(g); }
      g.parts.push(f.d);
      const b = f.box;
      if (b[0] < g.box[0]) g.box[0] = b[0];
      if (b[1] < g.box[1]) g.box[1] = b[1];
      if (b[2] > g.box[2]) g.box[2] = b[2];
      if (b[3] > g.box[3]) g.box[3] = b[3];
      g.curves += f.curves;
    }
    for (const g of order) { g.d = g.parts.join(''); g.parts = null; }
    return order;
  }

  /*
    The pieces put together. d is the path data of all; piece k is
    d.slice(cuts[k], cuts[k + 1]), within the box boxes[4k .. 4k + 3], and its
    seed is (seeds[2k], seeds[2k + 1]).
  */
  function pack(list) {
    const n = list.length, cuts = new Int32Array(n + 1), boxes = new Float32Array(4 * n), seeds = new Float32Array(2 * n);
    let len = 0, curves = 0;
    for (let j = 0; j < n; j++) {
      const g = list[j];
      cuts[j] = len;
      len += g.d.length;
      boxes.set(g.box, 4 * j);
      seeds.set(g.seed, 2 * j);
      curves += g.curves;
    }
    cuts[n] = len;
    return { d: list.map(g => g.d).join(''), n, cuts, boxes, seeds, curves };
  }

  /* A field's outlines fitted once each: fitOf(loop) for gather, keeping the
     curves of the run before (fits) by the outlines' points. used is what
     this run asked for, to be the next run's fits. */
  function fitter(fits, c) {
    const used = new Map();
    const fitOf = (loop) => {
      const h = loop.key || (loop.key = loopKey(loop));
      let f = used.get(h);
      if (f === undefined) {
        f = fits.get(h);
        if (f === undefined) f = fitLoop(loop, c);
        used.set(h, f);
      }
      return f;
    };
    return { fitOf, used };
  }

  // ── The worker ────────────────────────────────────────────────────────────

  /*
    Each step's result is kept until something it depends on changes:
    moving the curve settings refits without retracing, moving the
    threshold retraces without rebuilding the field, an edit retraces and
    refits only the outlines it changed, and removing a piece only puts the
    drawing together again.

    A run's params beside the settings: even, whether to even out the light;
    ops, the edits in the order they were made (see editField), each with an
    id of its own; colour, to trace in colours, and with it colours, how many
    (0 for as many as there are), and paints, what the colours are changed to
    (see vectorize-colour.js).
  */
  function makeRunner(post) {
    let src = null;
    let lit = null, lKey = '';      // the picture with its light evened out
    let F = null, fKey = '';        // the field
    let E = null, eKey = '', ids = []; // the field with the edits made
    let T = null;                   // its outlines and pieces at the threshold
    let fits = new Map(), cKey = ''; // each outline's curves, by its points
    let inColour = null;            // the same for the colours

    const forget = () => {
      lit = F = E = T = null; lKey = fKey = eKey = cKey = ''; ids = []; fits = new Map();
      inColour = parts.colour.makeRun();
    };

    /* The picture to trace: as it is, or with its light evened out. */
    function picture(p, say) {
      if (!p.even) return { im: src, key: 'as it is' };
      const kind = p.colour ? 'colour' : p.invert && !p.black ? 'dark ground' : 'paper';
      if (lKey !== kind) {
        say('Evening out the light');
        lit = null;
        lit = parts.light.evenOut(src, parts.light.paperOf(src, kind === 'dark ground'), kind === 'colour');
        lKey = kind;
      }
      return { im: lit, key: kind };
    }

    return function handle(msg) {
      if (msg.type === 'source') {
        src = { width: msg.width, height: msg.height, rgba: new Uint8ClampedArray(msg.buffer) };
        forget();
        return;
      }
      if (!src) throw new Error('No image has been given yet.');
      if (msg.type === 'look') {
        post(Object.assign({ type: 'look', id: msg.id }, parts.colour.look(msg.of || src, parts.light)));
        return;
      }
      if (msg.type !== 'run') return;
      const p = msg.params;
      const t0 = Date.now();
      const say = (stage) => post({ type: 'progress', id: msg.id, stage });
      const ops = Array.isArray(p.ops) ? p.ops : [];
      const from = picture(p, say);
      const done = (r, extra, transfer) => post(Object.assign({
        type: 'result', id: msg.id, d: r.d, n: r.n, cuts: r.cuts, boxes: r.boxes, seeds: r.seeds, curves: r.curves,
        ops: ops.length ? ops[ops.length - 1].id : 0, ms: Date.now() - t0,
      }, extra), [r.cuts.buffer, r.boxes.buffer, r.seeds.buffer].concat(transfer || []));
      const t = Math.min(0.98, Math.max(0.02, +p.threshold));

      if (p.colour) {
        const r = inColour(from.im, from.key, Object.assign({}, p, { threshold: t }), ops, msg.maxWork, say, !!msg.wantPreview);
        done(r, { layers: r.layers, palette: r.palette, removed: r.removed, scale: r.scale, stroke: r.stroke, preview: r.preview }, r.preview ? [r.preview.data.buffer] : []);
        return;
      }

      const black = !!p.black;
      const key = [from.key, p.detail, p.smooth, black ? 0 : p.faint, p.invert && !black ? 1 : 0, black ? 1 : 0, msg.maxWork].join('|');
      if (key !== fKey) {
        say('Preparing the image');
        F = E = T = null; eKey = '';
        F = buildField(from.im, p, msg.maxWork);
        fKey = key;
      }
      const k1 = key + '|' + t, now = ops.map(op => op.id);
      // Edits added to those made are made on top of them; otherwise from
      // the start.
      if (k1 !== eKey || ids.length > now.length || ids.some((id, i) => id !== now[i])) E = T = null;
      if (!E || ids.length < now.length) {
        E = editField(F, t, ops, E);
        if (E.T !== T) T = null;
        eKey = k1; ids = now;
      }
      if (!T) {
        say('Tracing outlines');
        const loops = traceContours(E.P, F.GW, F.GH, t);
        E.T = T = Object.assign(E.T || labelInk(E.P, F.GW, F.GH, t), { loops });
      }
      say('Fitting curves');
      const c = fitContext(p, F.sx, F.sy);
      const ck = [c.err2, c.maxTurn, c.m, F.sx, F.sy].join('|');
      if (ck !== cKey) { fits = new Map(); cKey = ck; }
      const { fitOf, used } = fitter(fits, c);
      const seedOf = (k) => [((T.seed[k] % F.GW) - 0.5) / F.sx, (Math.floor(T.seed[k] / F.GW) - 0.5) / F.sy];
      const r = pack(gather(T, (+p.specks || 0) * F.sx * F.sy, fitOf, E.gone, seedOf));
      fits = used;
      const preview = msg.wantPreview ? previewOf(F, t, E.P, T, E.gone) : null;
      done(r, { layers: null, palette: null, removed: E.hits.filter(Boolean).length, auto: F.auto, scale: (F.sx + F.sy) / 2, stroke: strokeWidth(E.P, F.GW, F.GH, t, (F.sx + F.sy) / 2, T), preview }, preview ? [preview.data.buffer] : []);
    };
  }

  const api = {
    inkOf, blackOf, resample, blur, maxPass, minPass, paperLevel, lift, liftFaint, otsu, buildField, traceContours,
    labelInk, strokeWidth, pieceAt, strokeOn, editField, findCorners, fitLoops, fitLoop, fitContext, fitter, gather, pack, previewOf, makeRunner,
    BLACK_LIFT,
  };

  const inNode = typeof module !== 'undefined' && !!module.exports;
  // In the worker the two files come from the same version as this one: its
  // own ?v= goes with them.
  if (!inNode) importScripts('vectorize-light.js' + self.location.search, 'vectorize-colour.js' + self.location.search);
  const parts = inNode
    ? { light: require('./vectorize-light.js')(api), colour: require('./vectorize-colour.js')(api) }
    : { light: self.KVOT_VZ_LIGHT(api), colour: self.KVOT_VZ_COLOUR(api) };

  if (inNode) {
    module.exports = Object.assign(api, parts);
  } else {
    const handle = makeRunner((m, transfer) => self.postMessage(m, transfer || []));
    self.onmessage = (e) => {
      try { handle(e.data); }
      catch (err) {
        self.postMessage({ type: 'error', id: e.data && e.data.id, message: (err && err.message) || String(err) });
      }
    };
    // All three files are here: what goes wrong from now on is the tracing.
    self.postMessage({ type: 'ready' });
  }
})();

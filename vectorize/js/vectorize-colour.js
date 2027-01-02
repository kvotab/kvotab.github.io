/*
  vectorize-colour.js -- tracing in several colours, for vectorize.html.

  vectorize-trace.js turns a picture into one shape of ink. This file turns it
  into one shape for each of its colours, laid one on another:

    1. The black lines. What is truly black (blackInk) is taken off first and
       traced by itself, on top of everything, as Black lines only does.
    2. The colours. Pixels that lie on the way from one colour to another
       (onTheWay) are left out of the count; the rest are gathered into a
       palette by k-means in OKLab, a colour space in which equal distances
       look equally far apart, and near colours are put together until those
       left are plainly different, or until there are as many as asked for.
    3. The map. Every pixel is given its colour. At an edge, and in a line
       too thin to have a pixel of its own, a pixel is a mixture of two: it
       is given both and how much of each (mapColours), so that an edge is
       placed within the pixel, not on its side. Under the black lines the
       colours run on from both sides and meet.
    4. The shapes. Each colour's share of the pixels is a field, traced as the
       ink field is. The largest colour lies at the bottom, and each runs a
       little way in under those above it (TRAP), so no gap shows between two
       that meet.

  The drawing's edits act on the map: a stroke paints on it, and a part taken
  out is closed over by what is round it (removePart). On the black lines they
  act as they do in vectorize-trace.js. A part to take out may say which it is,
  of: 'lines' or 'colours', where one lies over the other; without it, it is
  the black line where there is one.

  Loaded by the worker after vectorize-trace.js, whose functions it is given,
  or in Node by require.
*/
'use strict';

(function () {

  const NONE = 255;           // nothing there: a transparent pixel, or a part taken out
  const OPEN = 254;           // not settled yet
  const MAX_COLOURS = 24;

  const WAY = 144;            // how much two steps the same way must have in common to be one edge
  const FLAT = 200;           // squared RGB distance to a neighbour of the same flat colour
  const NEAR = 0.06;          // OKLab: colours nearer than this are one, unless both are quite pure
  const PATCH = 0.05;         // of a colour's pixels, in flat patches: with fewer it is only in thin lines
  const LEAST = 0.02;         // OKLab: and nearer than this always
  const CHROMA = 0.5;         // the weight of colour against brightness when a pixel is taken apart
  const STRANGER = 300;       // squared distance a colour not found round about must win by
  const SURE = 0.66;          // a black line is this black, in the mean, at the blackest quarter of its own pixels
  const FAINT = 0.35;         // and holds together above this
  const OWN = 0.02;           // the least share of a black line's pixels that are its own, and not on the way to it
  const ALIKE = 0.08;         // OKLab: a black line this near a colour of the palette is in that colour
  const SPARSE = 0.12;        // of a black line's pixels at SURE: with fewer it may be only where two colours meet
  const PITCH = 36;           // but not when those are this dark, in the mean, in each of red, green and blue
  const DIM = 0.6;            // it is that if it has more than this of the brightness of the darker of the two,
  const TINT = 150;           // and a tint within this squared distance of one between theirs
  const SHADED = 0.12;        // a pixel this black, or more, is under a black line
  const UNDER = 5;            // px the colours run in under the black lines
  const TRAP = 2;             // px a colour runs in under those above it
  const LIFT = 0.3;           // thin lines are brought to full strength above this
  const TILE = 64;            // px, the squares a field is worked out in
  const PAPER = 0.4;          // the share of the picture's edge the paper has at least
  const WORK = 4e6;           // pixels, the most the colours are worked out at
  const LOOK = 4e5;           // and the most looked at to tell what kind of picture it is

  function make(T) {

    // ── Colour ──────────────────────────────────────────────────────────────

    const LIN = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const v = i / 255; LIN[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }

    /* Björn Ottosson's OKLab, from 8-bit sRGB. */
    function oklab(r, g, b) {
      r = LIN[r | 0]; g = LIN[g | 0]; b = LIN[b | 0];
      const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
      const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
      const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
      return [
        0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
      ];
    }

    const dist2 = (a, b) => (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]);

    /* Brightness and two colour differences, linear in sRGB, as two colours
       mix at an edge. Colour counts for less than brightness: a JPEG keeps it
       at half the resolution, so at an edge it is a pixel or two out of place
       where the brightness is not. */
    function ycc(r, g, b) {
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      return [y, (b - y) * 0.564 * CHROMA, (r - y) * 0.713 * CHROMA];
    }

    // ── The picture at a size to work on ────────────────────────────────────

    /* The picture made smaller, where it has more than maxPx pixels, each new
       pixel the mean of what it covers. */
    function shrink(src, maxPx) {
      const sw = src.width, sh = src.height, k = Math.sqrt(maxPx / (sw * sh));
      if (!(k < 1)) return src;
      const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
      const S = src.rgba, out = new Uint8ClampedArray(w * h * 4), row = new Float64Array(w * 4);
      // Which columns make up each new one, and how much of each.
      const from = new Int32Array(w + 1), kx = sw / w, ky = sh / h;
      for (let x = 0; x <= w; x++) from[x] = Math.min(sw, Math.floor(x * kx));
      for (let y = 0; y < h; y++) {
        row.fill(0);
        const y0 = y * ky, y1 = Math.min(sh, (y + 1) * ky);
        for (let yy = Math.floor(y0); yy < y1; yy++) {
          const wy = Math.min(y1, yy + 1) - Math.max(y0, yy), o = yy * sw;
          for (let x = 0, q = 0; x < w; x++, q += 4) {
            const x0 = x * kx, x1 = Math.min(sw, (x + 1) * kx);
            for (let xx = from[x]; xx < x1; xx++) {
              const c = (Math.min(x1, xx + 1) - Math.max(x0, xx)) * wy, i = 4 * (o + xx), a = S[i + 3] * c;
              row[q] += S[i] * a; row[q + 1] += S[i + 1] * a; row[q + 2] += S[i + 2] * a; row[q + 3] += a;
            }
          }
        }
        const area = kx * (y1 - y0);
        for (let x = 0, q = 0, i = 4 * y * w; x < w; x++, q += 4, i += 4) {
          const a = row[q + 3];
          if (a > 0) { out[i] = row[q] / a; out[i + 1] = row[q + 1] / a; out[i + 2] = row[q + 2] / a; out[i + 3] = a / area; }
        }
      }
      return { width: w, height: h, rgba: out };
    }

    /* The picture on white: what a transparent pixel shows of it. */
    function onWhite(rgba) {
      const out = new Uint8ClampedArray(rgba.length);
      for (let i = 0; i < rgba.length; i += 4) {
        const a = rgba[i + 3];
        if (a === 255) { out[i] = rgba[i]; out[i + 1] = rgba[i + 1]; out[i + 2] = rgba[i + 2]; }
        else { const k = a / 255, p = 255 - a; out[i] = rgba[i] * k + p; out[i + 1] = rgba[i + 1] * k + p; out[i + 2] = rgba[i + 2] * k + p; }
        out[i + 3] = 255;
      }
      return out;
    }

    /* How noisy the picture is: the middlemost difference between a pixel and
       the next, in levels of brightness. A drawing made on a computer has
       none; a photograph has a few. */
    function noiseOf(rgb, w, h) {
      const hist = new Uint32Array(1024), n = w * h, step = Math.max(1, Math.floor(n / 200000));
      let all = 0;
      for (let i = 0; i < n - 1; i += step) {
        if (i % w === w - 1) continue;
        const o = 4 * i;
        hist[Math.abs(2 * (rgb[o + 1] - rgb[o + 5]) + rgb[o] - rgb[o + 4] + rgb[o + 2] - rgb[o + 6])]++;
        all++;
      }
      let k = 0;
      for (let seen = 0; k < 1023; k++) { seen += hist[k]; if (seen * 2 >= all) break; }
      return k / 4;
    }

    /* The picture with its noise calmed: each pixel the mean of those round it
       that differ from it by no more than the noise does, twice over, so an
       edge stays where it is. Unchanged where there is hardly any noise. */
    function calm(rgb, w, h) {
      const s = noiseOf(rgb, w, h);
      if (s < 0.6) return rgb;
      const reach = Math.max(8, Math.min(30, 5 * s)), most = 3 * reach * reach;
      let from = rgb;
      for (let turn = 0; turn < 2; turn++) {
        const to = new Uint8ClampedArray(rgb.length);
        for (let y = 0; y < h; y++) {
          const ya = y ? -1 : 0, yb = y < h - 1 ? 1 : 0;
          for (let x = 0, o = 4 * y * w; x < w; x++, o += 4) {
            const xa = x ? -4 : 0, xb = x < w - 1 ? 4 : 0, r = from[o], g = from[o + 1], b = from[o + 2];
            let sr = 0, sg = 0, sb = 0, m = 0;
            for (let v = ya; v <= yb; v++) {
              const q0 = o + 4 * v * w;
              for (let q = q0 + xa; q <= q0 + xb; q += 4) {
                const er = from[q] - r, eg = from[q + 1] - g, eb = from[q + 2] - b;
                if (er * er + eg * eg + eb * eb > most) continue;
                sr += er; sg += eg; sb += eb; m++;
              }
            }
            to[o] = r + sr / m; to[o + 1] = g + sg / m; to[o + 2] = b + sb / m; to[o + 3] = 255;
          }
        }
        from = to;
      }
      return from;
    }

    /* 1 where a pixel lies on the way from one colour to another: where the
       step into it and the step out of it, along a row, a column or a
       diagonal, go the same way. The middle of a thin line does not: there
       the colour turns back. */
    function onTheWay(rgb, w, h) {
      const out = new Uint8Array(w * h);
      const go = [1, 0, 0, 1, 1, 1, 1, -1];
      for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i++) {
          const o = 4 * i, r = rgb[o], g = rgb[o + 1], b = rgb[o + 2];
          for (let k = 0; k < 8; k += 2) {
            const dx = go[k], dy = go[k + 1];
            if (x < 1 && dx || x > w - 2 && dx || y < 1 && dy || y > h - 2 && dy) continue;
            const p = o + 4 * (dy * w + dx), q = o - 4 * (dy * w + dx);
            const d = (rgb[p] - r) * (r - rgb[q]) + (rgb[p + 1] - g) * (g - rgb[q + 1]) + (rgb[p + 2] - b) * (b - rgb[q + 2]);
            if (d > WAY) { out[i] = 1; break; }
          }
        }
      }
      return out;
    }

    // ── Pieces of a mask or a map ───────────────────────────────────────────

    /* The pieces of same(i, j) pixels, side by side or corner to corner: each
       pixel the number of the first pixel of its piece, or -1 where use(i) is
       false. */
    function pieces(n, w, use, same) {
      const par = new Int32Array(n);
      const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
      const join = (i, j) => { const a = find(i), b = find(j); if (a < b) par[b] = a; else if (b < a) par[a] = b; };
      for (let i = 0; i < n; i++) {
        if (!use(i)) { par[i] = -1; continue; }
        par[i] = i;
        const x = i % w;
        if (x && par[i - 1] >= 0 && same(i, i - 1)) join(i, i - 1);
        if (i >= w) {
          if (par[i - w] >= 0 && same(i, i - w)) join(i, i - w);
          if (x && par[i - w - 1] >= 0 && same(i, i - w - 1)) join(i, i - w - 1);
          if (x < w - 1 && par[i - w + 1] >= 0 && same(i, i - w + 1)) join(i, i - w + 1);
        }
      }
      for (let i = 0; i < n; i++) if (par[i] >= 0) par[i] = find(i);
      return par;
    }

    /*
      The black lines and areas: blackOf's field, less the pieces of it that
      are no black line. The muddy pixels between two colours in a JPEG can be
      darker than either, but nearly all of them are on the way from one to
      the other (OWN); and thin grey lettering is half as dark as black, where
      a black line, however thin, has a quarter of its own pixels at SURE or
      more in the mean. A piece is what holds together above FAINT, so a line
      that is thin in places stands or falls as one.
    */
    function blackInk(rgb, w, h, way) {
      const n = w * h, all = T.blackOf(rgb, w, h);
      const par = pieces(n, w, i => all[i] >= FAINT, () => true), at = new Map();
      for (let i = 0; i < n; i++) {
        const r = par[i];
        if (r < 0) continue;
        let e = at.get(r);
        if (!e) at.set(r, e = { n: 0, own: 0, sum: [0, 0, 0], much: new Uint32Array(33), sure: 0, best: [0, 0, 0], keep: false });
        e.n++;
        if (way[i]) continue;
        const o = 4 * i;
        e.own++;
        e.sum[0] += rgb[o]; e.sum[1] += rgb[o + 1]; e.sum[2] += rgb[o + 2];
        e.much[Math.floor(32 * all[i])]++;
        if (all[i] >= SURE) { e.sure++; e.best[0] += rgb[o]; e.best[1] += rgb[o + 1]; e.best[2] += rgb[o + 2]; }
      }
      for (const e of at.values()) {
        if (!e.sure || e.own < OWN * e.n) continue;
        const need = Math.max(1, Math.ceil(e.own / 4));
        let got = 0, sum = 0;
        for (let k = 32; k >= 0 && got < need; k--) { const c = Math.min(e.much[k], need - got); got += c; sum += c * (k + 0.5) / 32; }
        e.keep = sum / got >= SURE;
      }
      return kept(all, par, at, w, h);
    }

    /* The black lines made up of the pieces kept: f, the field without the
       others; color, the black they are; and px, how many pixels they have,
       0 where there are none. */
    function kept(all, par, at, w, h) {
      const n = w * h, keep = new Uint8Array(n), tmp = new Uint8Array(n), near = new Uint8Array(n), f = new Float32Array(n);
      let px = 0, m = 0, own = 0;
      const best = [0, 0, 0], sum = [0, 0, 0];
      for (const e of at.values()) {
        if (!e.keep) continue;
        px += e.n; m += e.sure; own += e.own;
        for (let c = 0; c < 3; c++) { best[c] += e.best[c]; sum[c] += e.sum[c]; }
      }
      if (px) {
        for (let i = 0; i < n; i++) if (par[i] >= 0 && at.get(par[i]).keep) keep[i] = 1;
        T.maxPass(keep, tmp, w, h, 2, true); T.maxPass(tmp, near, w, h, 2, false);
        for (let i = 0; i < n; i++) if (near[i] && (par[i] < 0 || keep[i])) f[i] = all[i];
      }
      const color = m ? best.map(v => Math.round(v / m)) : own ? sum.map(v => Math.round(v / own)) : [0, 0, 0];
      return { all, par, at, f, color, px };
    }

    // Whether a piece that is not sure to be black may be a faint black line.
    const faint = (e) => e.own >= 4 && e.own > 4 * OWN * e.n;

    /*
      The pieces that may be only the edge between two colours. A JPEG keeps
      brightness as sharp as it is but smears the colours, so along an edge
      the pixels of the darker one are as dark as they were, and greyer: with
      orange beside dark blue they are nearly black. These are the faint
      pieces, and those with few pixels that are truly black (SPARSE). Each is
      given with the two colours that lie along it, a few pixels off, where
      hardly any other does.
    */
    function edgesOf(ink, w, h, pal, rgb, way) {
      const n = w * h, { par, at, all } = ink, count = new Map(), out = new Map(), near = new Int8Array(32768).fill(-1);
      for (const [r, e] of at) if (e.keep ? e.sure < SPARSE * e.n && Math.max(...e.best) > PITCH * e.sure : faint(e)) count.set(r, new Float64Array(pal.length));
      if (!count.size || pal.length < 2) return out;
      const add = (c, j) => {
        if (way[j] || all[j] > SHADED) return;
        const o = 4 * j, k = (rgb[o] >> 3) << 10 | (rgb[o + 1] >> 3) << 5 | rgb[o + 2] >> 3;
        if (near[k] < 0) near[k] = nearest(pal, [rgb[o], rgb[o + 1], rgb[o + 2]]);
        c[near[k]]++;
      };
      for (let i = 0; i < n; i++) {
        const c = par[i] >= 0 && count.get(par[i]);
        if (!c) continue;
        const x = i % w;
        if (x > 3) add(c, i - 4);
        if (x < w - 4) add(c, i + 4);
        if (i >= 4 * w) add(c, i - 4 * w);
        if (i < n - 4 * w) add(c, i + 4 * w);
      }
      for (const [r, c] of count) {
        const two = [...c.keys()].sort((a, b) => c[b] - c[a]).slice(0, 2), sum = c.reduce((a, b) => a + b, 0);
        if (c[two[1]] && c[two[0]] + c[two[1]] > 0.9 * sum) out.set(r, two);
      }
      return out;
    }

    /*
      The black lines once the palette is known. A piece in one of the
      palette's own colours is a part in that colour: the narrow tip of a dark
      green shape, or thin lettering in dark grey; it stays only where it is
      nearer still to the black of the pieces that are like no colour. One that
      may be only the edge between two colours (edgesOf) is that if it is not
      plainly darker than both of them. And a grey line too faint to be sure
      of, which no colour of the palette and no two of them make, is a thin
      black line after all.
    */
    function trueInk(ink, w, h, pal, rgb, way) {
      const at = new Map(), like = [], Y = pal.map(c => ycc(c.rgb[0], c.rgb[1], c.rgb[2]));
      // Squared, how far p is from the nearest mixture of a and b, in their
      // parts from k on: 0 with the brightness, 1 in the tint alone.
      const off = (p, a, b, k) => {
        let s = 0, L2 = 0, d = 0;
        for (let c = k; c < 3; c++) { s += (p[c] - a[c]) * (b[c] - a[c]); L2 += (b[c] - a[c]) ** 2; }
        const f = L2 ? Math.max(0, Math.min(1, s / L2)) : 0;
        for (let c = k; c < 3; c++) d += (p[c] - a[c] - f * (b[c] - a[c])) ** 2;
        return d;
      };
      const made = (p) => {
        for (let i = 0; i < Y.length; i++) for (let j = i; j < Y.length; j++) if (off(p, Y[i], Y[j], 0) < 150) return true;
        return false;
      };
      const edges = edgesOf(ink, w, h, pal, rgb, way);
      const muddy = (p, a, b) => p[0] > DIM * Math.min(a[0], b[0]) && off(p, a, b, 1) < TINT;
      let changed = false;
      for (const [r, e] of ink.at) {
        const q = Object.assign({}, e), two = edges.get(r);
        at.set(r, q);
        if (!e.keep && !faint(e)) continue;
        const m = e.keep ? e.best.map(v => v / e.sure) : e.sum.map(v => v / e.own), p = ycc(m[0], m[1], m[2]);
        q.keep = !(two && muddy(p, Y[two[0]], Y[two[1]])) && (e.keep || !made(p));
        if (q.keep && e.keep) {
          const lab = oklab(m[0], m[1], m[2]);
          let d = ALIKE * ALIKE;
          for (const c of pal) d = Math.min(d, dist2(c.lab, lab));
          if (d < ALIKE * ALIKE) { q.keep = false; like.push([q, lab, d]); }
        }
        if (q.keep !== e.keep) changed = true;
      }
      if (like.length) {
        const k = kept(ink.all, ink.par, at, w, h);
        if (k.px) { const black = oklab(k.color[0], k.color[1], k.color[2]); for (const [e, lab, d] of like) if (dist2(black, lab) < d) e.keep = true; }
      }
      const out = changed ? kept(ink.all, ink.par, at, w, h) : ink;
      return out.px ? out : null;
    }

    // ── The palette ─────────────────────────────────────────────────────────

    /* The pixels' colours in bins of 5 bits a channel, those in a flat patch
       counting three times the others. */
    function binsOf(rgb, w, h, way, skip) {
      const n = w * h, at = new Int32Array(32768).fill(-1), B = [];
      const flat = (o, p) => {
        const r = rgb[o] - rgb[p], g = rgb[o + 1] - rgb[p + 1], b = rgb[o + 2] - rgb[p + 2];
        return r * r + g * g + b * b < FLAT;
      };
      for (let i = 0; i < n; i++) {
        if (way[i] || skip(i)) continue;
        const x = i % w, o = 4 * i;
        const even = (!x || flat(o, o - 4)) && (x === w - 1 || flat(o, o + 4)) && (i < w || flat(o, o - 4 * w)) && (i >= n - w || flat(o, o + 4 * w));
        const k = (rgb[o] >> 3) << 10 | (rgb[o + 1] >> 3) << 5 | rgb[o + 2] >> 3;
        let e = at[k];
        if (e < 0) { e = at[k] = B.length; B.push({ n: 0, flat: 0, r: 0, g: 0, b: 0, places: [] }); }
        const q = B[e], c = even ? 1 : 0.33;
        q.n += c; q.flat += even ? 1 : 0;
        if (!even && q.places.length < 40) q.places.push(i);
        q.r += c * rgb[o]; q.g += c * rgb[o + 1]; q.b += c * rgb[o + 2];
      }
      for (const q of B) { q.r /= q.n; q.g /= q.n; q.b /= q.n; q.lab = oklab(q.r, q.g, q.b); }
      return B;
    }

    /* A group's own colour, and how far its bins lie from it (OKLab, root
       mean square). all is how much of the picture it stands for: its own
       pixels, and its part in the mixtures that are made of it (paletteOf). */
    function groupOf(bins, all) {
      const c = { n: 0, flat: 0, r: 0, g: 0, b: 0, bins };
      for (const q of bins) { c.n += q.n; c.flat += q.flat; c.r += q.n * q.r; c.g += q.n * q.g; c.b += q.n * q.b; }
      c.r /= c.n; c.g /= c.n; c.b /= c.n;
      c.lab = oklab(c.r, c.g, c.b);
      let s = 0;
      for (const q of bins) s += q.n * dist2(q.lab, c.lab);
      c.spread = Math.sqrt(s / c.n);
      c.all = all || c.n;
      return c;
    }

    /* K-means over the bins. The first centre is the commonest colour, and
       each after it the bin farthest from those there are, the commoner the
       sooner, so the same picture always gives the same colours. */
    function kmeans(B, K) {
      let top = 0;
      for (let i = 1; i < B.length; i++) if (B[i].n > B[top].n) top = i;
      const C = [B[top].lab.slice()], d = B.map(q => dist2(q.lab, C[0]));
      while (C.length < K) {
        let best = 0, at = -1;
        for (let i = 0; i < B.length; i++) { const s = Math.sqrt(B[i].n) * d[i]; if (s > best) { best = s; at = i; } }
        if (at < 0 || d[at] < 1e-5) break;
        const c = B[at].lab.slice();
        C.push(c);
        for (let i = 0; i < B.length; i++) { const v = dist2(B[i].lab, c); if (v < d[i]) d[i] = v; }
      }
      const own = new Int32Array(B.length).fill(-1);
      for (let turn = 0; turn < 40; turn++) {
        let moved = 0;
        const s = new Float64Array(4 * C.length);
        for (let i = 0; i < B.length; i++) {
          let best = Infinity, k = 0;
          for (let j = 0; j < C.length; j++) { const v = dist2(B[i].lab, C[j]); if (v < best) { best = v; k = j; } }
          if (own[i] !== k) { own[i] = k; moved++; }
          const q = B[i];
          s[4 * k] += q.n; s[4 * k + 1] += q.n * q.lab[0]; s[4 * k + 2] += q.n * q.lab[1]; s[4 * k + 3] += q.n * q.lab[2];
        }
        if (!moved) break;
        for (let j = 0; j < C.length; j++) if (s[4 * j]) C[j] = [s[4 * j + 1] / s[4 * j], s[4 * j + 2] / s[4 * j], s[4 * j + 3] / s[4 * j]];
      }
      const G = C.map(() => []);
      for (let i = 0; i < B.length; i++) G[own[i]].push(B[i]);
      return G.filter(g => g.length).map(g => groupOf(g));
    }

    /*
      What group c is made of, where it is no colour of its own: the groups it
      comes from and the part each has in it, or null. Such a group is seldom a
      flat patch, and either a mixture of two commoner colours, on the line
      between them and seen where both are; or a commoner colour in lines so
      thin that a JPEG, which keeps colour at half the resolution, has left
      them duller: the same hue on the same ground, as bright as such a line
      would be, but paler.
    */
    function madeOf(c, all, rgb, w, h) {
      if (c.flat > 0.5 * c.n) return null;
      const p = ycc(c.r, c.g, c.b), places = [].concat(...c.bins.map(q => q.places));
      const step = Math.max(1, Math.floor(places.length / 200));
      const isNear = (a, i) => {
        const x = i % w, y = (i / w) | 0;
        for (let v = Math.max(0, y - 3); v <= y + 3 && v < h; v++) for (let u = Math.max(0, x - 3); u <= x + 3 && u < w; u++) {
          const o = 4 * (v * w + u), r = rgb[o] - a.r, g = rgb[o + 1] - a.g, b = rgb[o + 2] - a.b;
          if (r * r + g * g + b * b < 1200) return true;
        }
        return false;
      };
      // Colour q in thin lines on ground g: is that what p is?
      const dull = (p, g, q) => {
        if (c.flat > PATCH * c.n || Math.abs(g[0] - q[0]) < 30) return false;
        const f = (g[0] - p[0]) / (g[0] - q[0]);
        if (!(f > 0.35 && f < 1.15)) return false;
        const u = p[1] - g[1] * (1 - f), v = p[2] - g[2] * (1 - f), s = Math.hypot(u, v), full = f * Math.hypot(q[1], q[2]);
        return full > 8 && s > 0.35 * full && s < 1.1 * full && s < 1.02 * Math.hypot(q[1], q[2]) && (u * q[1] + v * q[2]) * f > 0.97 * s * full;
      };
      const among = (g) => {
        let seen = 0, near = 0;
        for (let k = 0; k < places.length; k += step) { seen++; if (isNear(g, places[k])) near++; }
        return near > 0.7 * seen;
      };
      for (let i = 0; i < all.length; i++) {
        const a = all[i];
        if (a === c || a.all < c.all) continue;
        const pa = ycc(a.r, a.g, a.b);
        for (let j = i + 1; j < all.length; j++) {
          const b = all[j];
          if (b === c || b.all < c.all) continue;
          const pb = ycc(b.r, b.g, b.b), u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
          if (dull(p, pa, pb) && among(a)) return [[b, 1]];
          if (dull(p, pb, pa) && among(b)) return [[a, 1]];
          const L2 = u[0] * u[0] + u[1] * u[1] + u[2] * u[2];
          const f = ((p[0] - pa[0]) * u[0] + (p[1] - pa[1]) * u[1] + (p[2] - pa[2]) * u[2]) / L2;
          if (!(f > 0.1 && f < 0.9) || dist2(p, [pa[0] + f * u[0], pa[1] + f * u[1], pa[2] + f * u[2]]) > 260) continue;
          let both = 0, seen = 0;
          for (let k = 0; k < places.length; k += step) { seen++; if (isNear(a, places[k]) && isNear(b, places[k])) both++; }
          if (both > 0.5 * seen) return [[a, 1 - f], [b, f]];
        }
      }
      return null;
    }

    /*
      The palette, the commonest colour first: the colours that are plainly
      different, or with want that many of them. Fewer are had by putting
      together the two that lose least by it, so one colour fewer is two of
      them made one and the others as they were; more, by stopping before all
      that look much the same are one, which tells the shades of a colour
      apart. black is that of the black lines, if there are any: no colour of
      the palette, but one that others are mixed with. In a picture lit, one
      whose light was evened out, half of what two colours differ in brightness
      by is not counted: the light is never quite even.

      A line about a pixel wide has hardly a pixel in its own colour: nearly
      all of them are on the way to it, or paler. So what is seen to be a
      mixture is counted for the colours it is made of, and thin lines in a
      colour do not fall below what is too little to count.
    */
    function paletteOf(rgb, w, h, way, skip, want, black, lit) {
      const B = binsOf(rgb, w, h, way, skip);
      if (!B.length) return [];
      let all = 0;
      for (const q of B) all += q.n;
      const K = want > 0 ? Math.min(MAX_COLOURS, Math.max(1, Math.round(want))) : MAX_COLOURS;
      let P = kmeans(B, MAX_COLOURS + 8);
      const lines = black ? [{ r: black[0], g: black[1], b: black[2], all: Infinity }] : [];
      const real = () => {
        P.sort((a, b) => a.n - b.n);
        for (let i = 0; i < P.length && P.length > 1;) {
          const from = madeOf(P[i], P.concat(lines), rgb, w, h);
          if (!from) { i++; continue; }
          for (const [c, part] of from) c.all += part * P[i].all;
          P.splice(i, 1);
        }
      };
      const same = (a, b) => Math.hypot((a[0] - b[0]) * (lit ? 0.5 : 1), a[1] - b[1], a[2] - b[2]) < LEAST;
      // The two that lose least by being put together, of those within most of
      // each other: two small ones go before two large ones as far apart. one
      // says whether they are the same colour to look at.
      const pair = (most = Infinity) => {
        let best = null;
        for (let i = 0; i < P.length; i++) {
          for (let j = i + 1; j < P.length; j++) {
            const d = Math.sqrt(dist2(P[i].lab, P[j].lab)), ni = Math.sqrt(P[i].n), nj = Math.sqrt(P[j].n);
            if (d >= most) continue;
            const thin = P[i].flat < PATCH * P[i].n && P[j].flat < PATCH * P[j].n;
            const one = same(P[i].lab, P[j].lab) || (d < NEAR && (thin || d < 4 * (P[i].spread + P[j].spread))), cost = d * d * ni * nj / (ni + nj);
            if (!best || (one ? !best.one || cost < best.cost : !best.one && cost < best.cost)) best = { i, j, one, cost };
          }
        }
        return best;
      };
      // Two that are plainly different and yet put together are no less pure
      // for it: the one that is made of them would otherwise take a third.
      const join = (q) => {
        const a = P[q.i], b = P[q.j], c = groupOf(a.bins.concat(b.bins), a.all + b.all);
        if (!same(a.lab, b.lab)) c.spread = Math.max(a.spread, b.spread);
        P.splice(q.j, 1); P[q.i] = c;
      };
      real();
      for (let q; (q = pair()) && q.one;) {
        if (want > 0 && P.length <= K && !(q = pair(LEAST))) break;
        join(q);
      }
      // What is left of a colour too small to count is let go, and what only
      // now is seen to be a mixture.
      const least = Math.max(8, 0.00006 * all), big = P.filter(c => c.all >= least);
      if (big.length) P = big;
      real();
      while (P.length > K) join(pair());
      P.sort((a, b) => b.n - a.n);
      return P.map(c => ({ rgb: [Math.round(c.r), Math.round(c.g), Math.round(c.b)], lab: c.lab, n: c.n }));
    }

    // ── The map ─────────────────────────────────────────────────────────────

    /*
      Which colour each pixel has. A is the pixel's colour, B the other colour
      in it (or NONE) and al how much of it is A, 0..255; at an edge between
      two colours the two are measured by where the pixel lies on the line
      between them.

      A pixel is taken at its word only where it is not on the way from one
      colour to another and most of those round it have the same colour. Any
      other is explained by the colours of such pixels within reach: as one of
      them, as a mixture of two, or as a mixture of one with a colour from
      farther off, which is what a thin line is. For such a line A is the
      line's colour even where there is less of it than of the ground, so that
      the line is one piece.
    */
    function mapColours(rgba, rgb, w, h, way, ink, pal) {
      const n = w * h, K = pal.length;
      const A = new Uint8Array(n).fill(OPEN), B = new Uint8Array(n).fill(NONE), al = new Uint8Array(n).fill(255);
      const M = { w, h, A, B, al };
      if (!K) { A.fill(NONE); return M; }
      const Y = pal.map(c => ycc(c.rgb[0], c.rgb[1], c.rgb[2]));
      const black = ink ? ycc(ink.color[0], ink.color[1], ink.color[2]) : null;
      // Half the way to its nearest neighbour is still plainly a colour's own.
      const own = pal.map((c, i) => { let d = Infinity; pal.forEach((q, j) => { if (j !== i) d = Math.min(d, dist2(c.lab, q.lab)); }); return Math.max(0.05, Math.sqrt(d) / 2) ** 2; });

      // The nearest colour, the one it leans towards and how far, by a table
      // over 6 bits a channel that is filled as it is asked.
      const near = new Uint8Array(1 << 18).fill(OPEN), lean = new Uint8Array(1 << 18), part = new Uint8Array(1 << 18), pure = new Uint8Array(1 << 18);
      const look = (r, g, b) => {
        const k = (r >> 2) << 12 | (g >> 2) << 6 | b >> 2;
        if (near[k] !== OPEN) return k;
        r = (r & 252) + 2; g = (g & 252) + 2; b = (b & 252) + 2;
        const lab = oklab(r, g, b), y = ycc(r, g, b);
        let d = Infinity, a = 0;
        for (let j = 0; j < K; j++) { const v = dist2(lab, pal[j].lab); if (v < d) { d = v; a = j; } }
        let f = 0.12, e = NONE;
        for (let j = 0; j < K; j++) {
          if (j === a) continue;
          const u0 = Y[j][0] - Y[a][0], u1 = Y[j][1] - Y[a][1], u2 = Y[j][2] - Y[a][2];
          const v = ((y[0] - Y[a][0]) * u0 + (y[1] - Y[a][1]) * u1 + (y[2] - Y[a][2]) * u2) / (u0 * u0 + u1 * u1 + u2 * u2);
          if (v > f) { f = v; e = j; }
        }
        near[k] = a; lean[k] = e; part[k] = e === NONE ? 255 : Math.round(255 * (1 - Math.min(0.5, f))); pure[k] = d <= own[a] ? 1 : 0;
        return k;
      };

      const first = new Uint8Array(n).fill(OPEN), at = new Int32Array(n);
      for (let i = 0, o = 0; i < n; i++, o += 4) {
        if (rgba[o + 3] < 6) { A[i] = NONE; continue; }
        at[i] = look(rgb[o], rgb[o + 1], rgb[o + 2]);
        // Under the black lines, and in the pixels they shade.
        if (ink && ink.f[i] > SHADED) { first[i] = NONE; continue; }
        if (!way[i] && pure[at[i]] && rgba[o + 3] > 250) first[i] = near[at[i]];
      }
      // Taken at its word: most of those round it are the same.
      const solid = new Uint8Array(n).fill(OPEN), wait = [];
      for (let i = 0; i < n; i++) {
        const l = first[i];
        if (l === NONE || A[i] === NONE) continue;
        let same = 0;
        if (l !== OPEN) {
          const x = i % w, y = (i / w) | 0;
          let all = 0;
          for (let yy = y > 0 ? y - 1 : 0; yy <= y + 1 && yy < h; yy++) for (let xx = x > 0 ? x - 1 : 0; xx <= x + 1 && xx < w; xx++) { all++; if (first[yy * w + xx] === l) same++; }
          same = same >= Math.min(5, all - 1) ? 1 : 0;
        }
        if (!same) { wait.push(i); continue; }
        solid[i] = l;
        A[i] = l; B[i] = lean[at[i]]; al[i] = part[at[i]];
      }

      const seen = new Int32Array(K).fill(-1), set = [];
      for (const i of wait) {
        const x = i % w, y = (i / w) | 0, o = 4 * i;
        set.length = 0;
        let dark = false;
        for (let R = 2; R <= 4 && !set.length; R += 2) {
          const x0 = Math.max(0, x - R), x1 = Math.min(w - 1, x + R), y1 = Math.min(h - 1, y + R);
          for (let yy = Math.max(0, y - R); yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) { const j = yy * w + xx, l = solid[j]; if (l < K && seen[l] !== i) { seen[l] = i; set.push(l); } if (ink && ink.f[j] > 0.5) dark = true; }
        }
        const a8 = rgba[o + 3];
        if (a8 <= 250) {
          // A transparent edge: its own colour, as much of it as there is.
          const lab = oklab(rgba[o], rgba[o + 1], rgba[o + 2]);
          let d = Infinity, l = near[at[i]];
          if (set.length) for (const k of set) { const v = dist2(lab, pal[k].lab); if (v < d) { d = v; l = k; } }
          else for (let k = 0; k < K; k++) { const v = dist2(lab, pal[k].lab); if (v < d) { d = v; l = k; } }
          if (a8 >= 128) { A[i] = l; B[i] = NONE; al[i] = a8; } else { A[i] = NONE; B[i] = l; al[i] = 255 - a8; }
          continue;
        }
        if (!set.length) { const k = at[i]; A[i] = near[k]; B[i] = lean[k]; al[i] = part[k]; continue; }
        const p = ycc(rgb[o], rgb[o + 1], rgb[o + 2]);
        let best = Infinity, a = 0, b = NONE, f = 1, line = false;
        for (const l of set) { const d = dist2(p, Y[l]); if (d < best) { best = d; a = l; b = NONE; f = 1; } }
        for (let u = 0; u < set.length; u++) {
          const pu = Y[set[u]];
          for (let v = 0; v <= K; v++) {
            // Beside a black line, what is shaded by it is the ground's own.
            const pv = v < K ? Y[v] : dark ? black : null;
            if (!pv || v === set[u]) continue;
            const known = v === K || seen[v] === i;
            if (known && v < set[u]) continue;
            const u0 = pv[0] - pu[0], u1 = pv[1] - pu[1], u2 = pv[2] - pu[2], L2 = u0 * u0 + u1 * u1 + u2 * u2;
            let s = ((p[0] - pu[0]) * u0 + (p[1] - pu[1]) * u1 + (p[2] - pu[2]) * u2) / L2;
            if (s <= 0) continue;
            if (s > 1) s = 1;
            const e0 = p[0] - pu[0] - s * u0, e1 = p[1] - pu[1] - s * u1, e2 = p[2] - pu[2] - s * u2;
            const d = e0 * e0 + e1 * e1 + e2 * e2 + (known ? 0 : STRANGER);
            if (d >= best) continue;
            best = d; line = !known;
            if (v === K) { a = set[u]; b = NONE; f = 1; }
            else if (s >= 0.5 || (line && s > 0.25)) { a = v; b = set[u]; f = s; }
            else { a = set[u]; b = v; f = 1 - s; }
          }
        }
        A[i] = a; B[i] = b; al[i] = Math.round(255 * f);
      }
      if (ink) fillIn(M, UNDER);
      for (let i = 0; i < n; i++) if (A[i] === OPEN) A[i] = NONE;
      return M;
    }

    /* The OPEN pixels given the colour of the nearest settled one, as far as
       deep steps in from the edge. */
    function fillIn(M, deep) {
      const { w, h, A, B, al } = M, n = w * h;
      let edge = [];
      for (let i = 0; i < n; i++) {
        if (A[i] === OPEN) continue;
        const x = i % w;
        if ((x && A[i - 1] === OPEN) || (x < w - 1 && A[i + 1] === OPEN) || (i >= w && A[i - w] === OPEN) || (i < n - w && A[i + w] === OPEN)) edge.push(i);
      }
      for (let step = 0; edge.length && step < deep; step++) {
        const next = [];
        const give = (j, l) => { if (A[j] === OPEN) { A[j] = l; B[j] = NONE; al[j] = 255; next.push(j); } };
        for (const i of edge) {
          const x = i % w, l = A[i];
          if (x) give(i - 1, l);
          if (x < w - 1) give(i + 1, l);
          if (i >= w) give(i - w, l);
          if (i < n - w) give(i + w, l);
        }
        edge = next;
      }
    }

    /* The pixels beside piece r of par (its pixels in px), counted by colour;
       NONE is the picture's own outside where nothing else is. */
    function beside(M, px, inside, count) {
      const { w, h, A } = M, n = w * h;
      for (const i of px) {
        const x = i % w;
        if (x && !inside(i - 1)) count(A[i - 1], i - 1);
        if (x < w - 1 && !inside(i + 1)) count(A[i + 1], i + 1);
        if (i >= w && !inside(i - w)) count(A[i - w], i - w);
        if (i < n - w && !inside(i + w)) count(A[i + w], i + w);
      }
    }

    /* Parts smaller than least pixels are given to the colour they have most
       of round them, the smallest first. A pixel of two colours counts for
       its own part with as much as there is of its own, and with the rest for
       the part of that other colour beside it. */
    function clearSpecks(M, least) {
      const { w, h, A, B, al } = M, n = w * h;
      for (let turn = 0; turn < 3 && least > 0; turn++) {
        const par = pieces(n, w, () => true, (i, j) => A[i] === A[j]);
        const size = new Float32Array(n), small = new Map();
        for (let i = 0; i < n; i++) {
          const b = B[i], x = i % w, own = al[i] / 255;
          size[par[i]] += own;
          if (b === NONE) continue;
          const j = x && A[i - 1] === b ? i - 1 : x < w - 1 && A[i + 1] === b ? i + 1 : i >= w && A[i - w] === b ? i - w : i < n - w && A[i + w] === b ? i + w : -1;
          if (j >= 0) size[par[j]] += 1 - own;
        }
        for (let i = 0; i < n; i++) {
          const r = par[i];
          if (size[r] >= least || A[i] === NONE) continue;
          let e = small.get(r);
          if (!e) small.set(r, e = []);
          e.push(i);
        }
        if (!small.size) break;
        for (const px of [...small.values()].sort((a, b) => a.length - b.length)) {
          const r = par[px[0]], near = new Map();
          beside(M, px, j => par[j] === r, (l, j) => near.set(l, (near.get(l) || 0) + (size[par[j]] >= least ? 4 : 1)));
          let best = 0, to = -1;
          for (const [l, c] of near) if (c > best) { best = c; to = l; }
          if (to >= 0) for (const i of px) { A[i] = to; B[i] = NONE; al[i] = 255; }
        }
      }
    }

    /* The other colour of a pixel is let go where that colour has no pixel
       of its own near by: nothing of it is there for this to be the edge of. */
    function clearStrays(M) {
      const { w, h, A, B, al } = M;
      for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i++) {
          const b = B[i];
          if (b === NONE) continue;
          let ok = false;
          for (let yy = Math.max(0, y - 2); yy <= y + 2 && yy < h && !ok; yy++) for (let xx = Math.max(0, x - 2); xx <= x + 2 && xx < w; xx++) if (A[yy * w + xx] === b) { ok = true; break; }
          if (!ok) { B[i] = NONE; al[i] = 255; }
        }
      }
    }

    /* The colour the picture's edge has most of, where it has PAPER of it or
       more; NONE where no colour has. */
    function paperOf(M) {
      const { w, h, A } = M, c = new Map();
      const add = (i) => c.set(A[i], (c.get(A[i]) || 0) + 1);
      for (let x = 0; x < w; x++) { add(x); add((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { add(y * w); add(y * w + w - 1); }
      let best = 0, k = NONE;
      for (const [l, v] of c) if (v > best) { best = v; k = l; }
      return best >= PAPER * 2 * (w + h) ? k : NONE;
    }

    // ── The edits ───────────────────────────────────────────────────────────

    /*
      A stroke painted on the map: round-ended segments of radius st.r
      through st.pts, as in vectorize-trace.js, but on the map, whose pixels
      are kx by ky of the picture's. label is the colour it leaves, which may
      be NONE.
    */
    function paint(M, st, kx, ky, label) {
      const { w, h, A, B, al } = M;
      const R = Math.max(0.5, (+st.r || 0) * (kx + ky) / 2), pts = st.pts || [], m = pts.length >> 1;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const Q = new Float64Array(2 * m);
      for (let k = 0; k < m; k++) {
        const x = Q[2 * k] = pts[2 * k] * kx, y = Q[2 * k + 1] = pts[2 * k + 1] * ky;
        if (!(Number.isFinite(x) && Number.isFinite(y))) return;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      x0 = Math.max(0, Math.floor(x0 - R - 1)); x1 = Math.min(w - 1, Math.ceil(x1 + R + 1));
      y0 = Math.max(0, Math.floor(y0 - R - 1)); y1 = Math.min(h - 1, Math.ceil(y1 + R + 1));
      if (!(x1 >= x0 && y1 >= y0)) return;
      const bw = x1 - x0 + 1, cover = new Float32Array(bw * (y1 - y0 + 1));
      for (let k = 0; k < Math.max(1, m - 1); k++) {
        const e = k + 1 < m ? k + 1 : k;
        const ax = Q[2 * k], ay = Q[2 * k + 1], bx = Q[2 * e], by = Q[2 * e + 1];
        const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
        const u0 = Math.max(x0, Math.floor(Math.min(ax, bx) - R - 1)), u1 = Math.min(x1, Math.ceil(Math.max(ax, bx) + R + 1));
        const v0 = Math.max(y0, Math.floor(Math.min(ay, by) - R - 1)), v1 = Math.min(y1, Math.ceil(Math.max(ay, by) + R + 1));
        for (let y = v0; y <= v1; y++) {
          for (let x = u0; x <= u1; x++) {
            const px = x + 0.5 - ax, py = y + 0.5 - ay;
            let u = L2 ? (px * dx + py * dy) / L2 : 0;
            if (u < 0) u = 0; else if (u > 1) u = 1;
            const c = R + 0.5 - Math.hypot(px - u * dx, py - u * dy), q = (y - y0) * bw + x - x0;
            if (c > cover[q]) cover[q] = c > 1 ? 1 : c;
          }
        }
      }
      for (let y = y0, q = 0; y <= y1; y++) {
        for (let x = x0, i = y * w + x0; x <= x1; x++, i++, q++) {
          const c = cover[q];
          if (c <= 0) continue;
          if (c >= 0.5) {
            const was = A[i];
            A[i] = label;
            if (c >= 0.999 || was === label) { B[i] = NONE; al[i] = 255; } else { B[i] = was; al[i] = Math.round(255 * c); }
          } else if (A[i] !== label && al[i] > 255 * (1 - c)) { B[i] = label; al[i] = Math.round(255 * (1 - c)); }
        }
      }
    }

    /* The colours under a piece of the black lines that is taken out: where
       the piece was too wide for them to meet under it, they do now. */
    function uncover(M, px) {
      const { A } = M;
      let hole = false;
      for (const i of px) if (A[i] === NONE) { A[i] = OPEN; hole = true; }
      if (!hole) return;
      fillIn(M, Infinity);
      for (const i of px) if (A[i] === OPEN) A[i] = NONE;
    }

    /*
      The part at map pixel (x, y) taken out, as if it had never been drawn:
      closed over by the one colour that is nearly all round it, or else by
      each of its neighbours from its own side. The paper, and any part that
      has as much of the picture's edge as paper would, leaves nothing. False
      where there is no part.
    */
    function removePart(M, x, y) {
      const { w, h, A, B, al } = M, n = w * h;
      x = Math.floor(x); y = Math.floor(y);
      if (!(x >= 0 && y >= 0 && x < w && y < h)) return false;
      const at = y * w + x, l = A[at];
      if (l === NONE) return false;
      const mark = new Uint8Array(n), px = [at];
      mark[at] = 1;
      for (let k = 0; k < px.length; k++) {
        const i = px[k], xx = i % w, yy = (i / w) | 0;
        for (let v = yy ? yy - 1 : 0; v <= yy + 1 && v < h; v++) for (let u = xx ? xx - 1 : 0; u <= xx + 1 && u < w; u++) { const j = v * w + u; if (!mark[j] && A[j] === l) { mark[j] = 1; px.push(j); } }
      }
      let frame = 0, all = 0, most = 0, to = NONE;
      for (const i of px) { const xx = i % w; if (!xx || xx === w - 1) frame++; if (i < w || i >= n - w) frame++; }
      const near = new Map();
      beside(M, px, j => mark[j], (k) => { all++; near.set(k, (near.get(k) || 0) + 1); });
      for (const [k, c] of near) if (c > most) { most = c; to = k; }
      const empty = !all || frame >= 0.3 * 2 * (w + h);
      const one = empty ? NONE : most >= 0.85 * all ? to : OPEN;
      for (const i of px) { A[i] = one; B[i] = NONE; al[i] = 255; }
      if (one === OPEN) fillIn(M, Infinity);
      // The pixels round it that had some of its colour have none now.
      for (const i of px) {
        const xx = i % w, yy = (i / w) | 0;
        for (let v = Math.max(0, yy - 1); v <= yy + 1 && v < h; v++) for (let u = Math.max(0, xx - 1); u <= xx + 1 && u < w; u++) {
          const j = v * w + u;
          if (B[j] !== l || mark[j]) continue;
          B[j] = NONE;
          if (!empty) al[j] = 255;
        }
      }
      return true;
    }

    // ── The shapes ──────────────────────────────────────────────────────────

    /* The order the colours lie in, from the bottom up: the one with most
       pixels lowest. */
    function orderOf(M, K) {
      const count = new Float64Array(K);
      for (let i = 0; i < M.A.length; i++) if (M.A[i] < K) count[M.A[i]]++;
      return [...count.keys()].filter(k => count[k] > 0).sort((a, b) => count[b] - count[a]);
    }

    /* The box [x0, y0, x1, y1] each colour has any of itself in. */
    function boxesOf(M) {
      const { w, h, A, B } = M, out = [];
      for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i++) {
          for (let l = A[i], n = 0; n < 2; n++, l = B[i]) {
            if (l >= OPEN) continue;
            const q = out[l];
            if (!q) out[l] = [x, y, x, y];
            else { if (x < q[0]) q[0] = x; if (x > q[2]) q[2] = x; q[3] = y; }
          }
        }
      }
      return out;
    }

    /*
      Colour k's field, 0..1, in the box of the map where it has any: its
      share of each pixel, and in the pixels of the colours above it within
      TRAP of its own, as much as they have. rank is each colour's place from
      the bottom, -1 for one left out.
    */
    function shareOf(M, k, rank, boxes) {
      const { w, h, A, B, al } = M;
      if (!boxes[k]) return null;
      let [x0, y0, x1, y1] = boxes[k];
      // Room for the trap, the smoothing and a border.
      const pad = TRAP + 1;
      x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, f = new Float32Array(bw * bh), r = rank[k];
      for (let y = 0, q = 0; y < bh; y++) for (let x = 0, i = (y + y0) * w + x0; x < bw; x++, i++, q++) {
        if (A[i] === k) f[q] = al[i] / 255; else if (B[i] === k) f[q] = 1 - al[i] / 255;
      }
      const above = (i) => {
        let v = 0;
        if (A[i] < OPEN && A[i] !== k && rank[A[i]] > r) v += al[i] / 255;
        if (B[i] < OPEN && B[i] !== k && rank[B[i]] > r) v += 1 - al[i] / 255;
        return v;
      };
      // Only where the colour ends is there anything for it to run under.
      const add = new Float32Array(bw * bh);
      for (let y = 0, q = 0; y < bh; y++) {
        for (let x = 0; x < bw; x++, q++) {
          const v = f[q];
          if (v < 0.5) continue;
          if (x && f[q - 1] >= 0.999 && x < bw - 1 && f[q + 1] >= 0.999 && y && f[q - bw] >= 0.999 && y < bh - 1 && f[q + bw] >= 0.999) continue;
          for (let yy = Math.max(0, y - TRAP); yy <= y + TRAP && yy < bh; yy++) for (let xx = Math.max(0, x - TRAP); xx <= x + TRAP && xx < bw; xx++) {
            const j = yy * bw + xx;
            if (add[j] >= v || f[j] >= 0.999) continue;
            add[j] = v;
          }
        }
      }
      for (let y = 0, q = 0; y < bh; y++) for (let x = 0, i = (y + y0) * w + x0; x < bw; x++, i++, q++) {
        if (add[q] > 0) f[q] = Math.min(1, f[q] + Math.min(add[q], above(i)));
      }
      return { f, x0, y0, w: bw, h: bh };
    }

    /*
      A field in the box S of the map, traced: enlarged by s, smoothed and
      lifted as buildField does, but only in the squares of TILE pixels where
      it is neither all nothing nor all full, since only there can an outline
      run. The outlines come back in the whole picture's padded grid.
    */
    function traceShare(S, g, smooth, t, floor) {
      const q = fieldOf(S, g, smooth, floor), { P, GW, GH, X0, Y0 } = q;
      const loops = T.traceContours(P, GW, GH, t);
      const { labels, count, seed } = T.labelInk(P, GW, GH, t);
      if (X0 || Y0) for (const l of loops) for (let j = 0; j < l.pts.length; j += 2) { l.pts[j] += X0; l.pts[j + 1] += Y0; }
      return { GW, GH, X0, Y0, loops, labels, count, seed };
    }

    function fieldOf(S, g, smooth, floor) {
      // The enlarged grid is the whole picture's, so its samples in the box
      // begin and end between whole ones: the box is set out to whole ones.
      const { gw, gh, sx, sy } = g;
      const X0 = Math.floor(S.x0 * sx), Y0 = Math.floor(S.y0 * sy);
      const X1 = Math.min(gw, Math.ceil((S.x0 + S.w) * sx)), Y1 = Math.min(gh, Math.ceil((S.y0 + S.h) * sy));
      const ww = X1 - X0, wh = Y1 - Y0, GW = ww + 2, GH = wh + 2, P = new Float32Array(GW * GH);
      const sc = (sx + sy) / 2, sigma = smooth * sc;
      const reach = Math.max(2, Math.round((2 + 2 * smooth) * sc));
      const pad = Math.ceil((3 * sigma + 2 * reach) / sc) + 2;
      const tx = Math.ceil(S.w / TILE), ty = Math.ceil(S.h / TILE);
      const f = S.f;
      for (let v = 0; v < ty; v++) {
        // What each square of the row is: all nothing, all full, or both.
        const kind = new Uint8Array(tx);
        for (let u = 0; u < tx; u++) {
          const ax = Math.max(0, u * TILE - pad), bx = Math.min(S.w, (u + 1) * TILE + pad);
          const ay = Math.max(0, v * TILE - pad), by = Math.min(S.h, (v + 1) * TILE + pad);
          let some = false, full = true;
          for (let y = ay; y < by && (full || !some); y++) for (let x = ax, q = y * S.w + ax; x < bx; x++, q++) { if (f[q] > 0) some = true; if (f[q] < 1) full = false; }
          kind[u] = some ? (full ? 1 : 2) : 0;
        }
        const cy0 = v ? Math.round((S.y0 + v * TILE) * sy) - Y0 : 0, cy1 = v === ty - 1 ? wh : Math.round((S.y0 + (v + 1) * TILE) * sy) - Y0;
        for (let u = 0; u < tx;) {
          let e = u + 1;
          while (e < tx && kind[e] === kind[u]) e++;
          const cx0 = u ? Math.round((S.x0 + u * TILE) * sx) - X0 : 0, cx1 = e === tx ? ww : Math.round((S.x0 + e * TILE) * sx) - X0;
          if (kind[u] === 1) for (let y = cy0; y < cy1; y++) P.fill(1, (y + 1) * GW + cx0 + 1, (y + 1) * GW + cx1 + 1);
          else if (kind[u] === 2) {
            // This run of squares with room round it.
            const m = Math.ceil(3 * sigma + 2 * reach) + 1;
            const wx0 = Math.max(0, cx0 - m), wx1 = Math.min(ww, cx1 + m), wy0 = Math.max(0, cy0 - m), wy1 = Math.min(wh, cy1 + m);
            const a = sampleIn(S, X0 + wx0, Y0 + wy0, wx1 - wx0, wy1 - wy0, sx, sy);
            T.blur(a, wx1 - wx0, wy1 - wy0, sigma);
            T.lift(a, wx1 - wx0, wy1 - wy0, floor, reach);
            for (let y = cy0; y < cy1; y++) P.set(a.subarray((y - wy0) * (wx1 - wx0) + cx0 - wx0, (y - wy0) * (wx1 - wx0) + cx1 - wx0), (y + 1) * GW + cx0 + 1);
          }
          u = e;
        }
      }
      return { P, GW, GH, X0, Y0 };
    }

    /* The field of box S sampled at the enlarged grid's samples from (X, Y),
       bilinearly, edges extended. */
    function sampleIn(S, X, Y, w, h, sx, sy) {
      const out = new Float32Array(w * h), f = S.f;
      const at = new Int32Array(w), fx = new Float32Array(w);
      for (let x = 0; x < w; x++) {
        let u = (X + x + 0.5) / sx - 0.5 - S.x0;
        if (u < 0) u = 0; else if (u > S.w - 1) u = S.w - 1;
        at[x] = Math.min(S.w - 2 < 0 ? 0 : S.w - 2, Math.floor(u)); fx[x] = u - at[x];
      }
      const step = S.w > 1 ? 1 : 0;
      for (let y = 0; y < h; y++) {
        let v = (Y + y + 0.5) / sy - 0.5 - S.y0;
        if (v < 0) v = 0; else if (v > S.h - 1) v = S.h - 1;
        const j = Math.min(S.h - 2 < 0 ? 0 : S.h - 2, Math.floor(v)), fy = v - j;
        const r0 = j * S.w, r1 = S.h > 1 ? r0 + S.w : r0, o = y * w;
        for (let x = 0; x < w; x++) {
          const i = at[x], k = fx[x], a = f[r0 + i], b = f[r0 + i + step], c = f[r1 + i], d = f[r1 + i + step];
          const top = a + (b - a) * k;
          out[o + x] = top + (c + (d - c) * k - top) * fy;
        }
      }
      return out;
    }

    /* How far each pixel lies inside its own part, in steps of a third of a
       pixel (a 3-4 chamfer), the picture's edge counting as an end. */
    function depthOf(M) {
      const { w, h, A } = M, n = w * h, D = new Uint16Array(n).fill(60000);
      const pass = (from, to, step) => {
        for (let i = from; i !== to; i += step) {
          const x = i % w, l = A[i], xb = x - step, up = i - step * w;
          let d = Math.min(D[i], xb >= 0 && xb < w && A[i - step] === l ? D[i - step] + 3 : 3);
          if (up < 0 || up >= n) d = Math.min(d, 3);
          else {
            d = Math.min(d, A[up] === l ? D[up] + 3 : 3);
            if (x) d = Math.min(d, A[up - 1] === l ? D[up - 1] + 4 : 4);
            if (x < w - 1) d = Math.min(d, A[up + 1] === l ? D[up + 1] + 4 : 4);
          }
          D[i] = d;
        }
      };
      pass(0, n, 1); pass(n - 1, -1, -1);
      return D;
    }

    // ── The drawing, from run to run ────────────────────────────────────────

    /* A field's contents as a key: the same field, the same key. */
    function keyOf(S) {
      const u = new Uint32Array(S.f.buffer, S.f.byteOffset, S.f.length);
      let a = 2166136261, b = 5381;
      for (let i = 0; i < u.length; i++) { a = Math.imul(a ^ u[i], 16777619); b = (Math.imul(b, 33) + u[i]) | 0; }
      return [S.x0, S.y0, S.w, S.h, a >>> 0, b >>> 0].join(' ');
    }

    /*
      What each colour of the palette is shown in, and the black lines: as
      read, or as paints says. A paint is { from, to }: from is a colour as it
      was read (or 'lines'), and finds the colour nearest to it, so it holds
      when the palette is worked out anew and a shade has moved a little; to is
      [r, g, b], or null for a colour to leave out. by[k] is which of the
      paints colour k has, by.lines the lines', -1 for none.
    */
    function shown(pal, lines, paints) {
      const out = pal.map(c => c.rgb), taken = new Set(), by = Object.assign(pal.map(() => -1), { lines: -1 });
      let ink = lines;
      (paints || []).forEach((q, j) => {
        if (q.from === 'lines') { if (lines) { ink = q.to; by.lines = j; } return; }
        const lab = oklab(q.from[0], q.from[1], q.from[2]);
        let d = 0.06 * 0.06, at = -1;
        pal.forEach((c, i) => { const v = dist2(c.lab, lab); if (v < d && !taken.has(i)) { d = v; at = i; } });
        if (at >= 0) { taken.add(at); out[at] = q.to; by[at] = j; }
      });
      return { colours: out, lines: ink, by };
    }

    /* The palette's colour nearest to rgb. */
    function nearest(pal, rgb) {
      const lab = oklab(rgb[0], rgb[1], rgb[2]);
      let d = Infinity, at = NONE;
      pal.forEach((c, i) => { const v = dist2(c.lab, lab); if (v < d) { d = v; at = i; } });
      return at;
    }

    const hex = (c) => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

    /*
      Tracing in colours, each step's result kept until something it depends
      on changes, as in vectorize-trace.js: the picture made ready; its
      palette and map; the map with the edits made and the colours put
      together that are shown the same; each colour's outlines, kept while its
      own field stays as it is; and each outline's curves.
    */
    function makeRun() {
      let base = null, baseKey = '';
      let read = null, readKey = '';
      let made = null, madeKey = '';
      let lines = null, linesKey = '', edits = null, editsKey = '';
      let shapes = new Map(), shapesKey = '';
      let fits = new Map(), fitKey = '';

      function ready(src) {
        const im = shrink(src, WORK), { width: w, height: h } = im;
        const rgb = calm(onWhite(im.rgba), w, h), way = onTheWay(rgb, w, h);
        return { w, h, kx: w / src.width, ky: h / src.height, rgba: im.rgba, rgb, way, ink: blackInk(rgb, w, h, way), lit: !!src.shade };
      }

      function reading(b, p) {
        const { w, h, rgba, rgb, way } = b;
        const pal = paletteOf(rgb, w, h, way, i => rgba[4 * i + 3] < 250 || b.ink.f[i] > 0.06, p.colours, b.ink.px ? b.ink.color : null, b.lit);
        const ink = trueInk(b.ink, w, h, pal, rgb, way);
        const M = mapColours(rgba, rgb, w, h, way, ink, pal);
        clearSpecks(M, (+p.specks || 0) * b.kx * b.ky);
        clearStrays(M);
        // How much is seen of each, the black lines lying over them, and of the lines.
        const seen = new Float64Array(pal.length);
        let over = 0;
        for (let i = 0; i < w * h; i++) {
          const f = ink ? Math.min(1, ink.f[i]) : 0, own = M.al[i] / 255;
          over += f;
          if (M.A[i] < pal.length) seen[M.A[i]] += own * (1 - f);
          if (M.B[i] < pal.length) seen[M.B[i]] += (1 - own) * (1 - f);
        }
        return { pal, ink, M, order: orderOf(M, pal.length), seen, over, paper: paperOf(M) };
      }

      /* The map to draw from: colours shown the same are one, and the edits
         are made. under[i] is the map's pixels under the piece of the black
         lines that edit i took out, or null. */
      function making(r, show, b) {
        const M = { w: b.w, h: b.h, A: r.M.A.slice(), B: r.M.B.slice(), al: r.M.al.slice() }, one = new Uint8Array(256);
        for (let i = 0; i < 256; i++) one[i] = i;
        const by = new Map();
        let same = false;
        for (const k of r.order) {
          const c = show.colours[k] ? hex(show.colours[k]) : 'out ' + k;
          if (by.has(c)) { one[k] = by.get(c); same = true; } else by.set(c, k);
        }
        if (same) {
          const { A, B, al } = M;
          for (let i = 0; i < A.length; i++) { A[i] = one[A[i]]; B[i] = one[B[i]]; if (A[i] === B[i]) { B[i] = NONE; al[i] = 255; } }
        }
        if (r.ink && !show.lines) {
          // Without the black lines, what lay under the widest of them closes.
          const px = [];
          for (let i = 0; i < M.A.length; i++) if (r.ink.f[i] > SHADED && M.A[i] === NONE) px.push(i);
          uncover(M, px);
        }
        return { M, one, ids: [], paper: r.paper === NONE ? NONE : one[r.paper] };
      }

      function edit(m, r, b, ops, under) {
        for (let i = m.ids.length; i < ops.length; i++) {
          const op = ops[i];
          if (op.erase) paint(m.M, op.erase, b.kx, b.ky, m.paper);
          else if (op.draw) {
            if (!onLines(op, r)) paint(m.M, op.draw, b.kx, b.ky, m.one[nearest(r.pal, Array.isArray(op.draw.paint) ? op.draw.paint : [0, 0, 0])]);
          } else if (op.remove) {
            if (under[i]) uncover(m.M, under[i]);
            else if (op.of !== 'lines') removePart(m.M, op.remove[0] * b.kx, op.remove[1] * b.ky);
          }
          m.ids.push(op.id);
        }
      }

      /* Whether a stroke is drawn in the black lines, on top: one asked for
         in them, or made while only ink was traced. */
      const onLines = (op, r) => !!r.ink && (!op.draw.paint || op.draw.paint === 'lines');

      /* The edits as the black lines take them: those of the colours alone
         keep their place in the list and do nothing. */
      const ofLines = (ops, r) => ops.map(op => ((op.draw && !onLines(op, r)) || (op.remove && op.of === 'colours') ? { id: op.id } : op));

      return function run(src, key, p, ops, maxWork, say, wantPreview) {
        if (key !== baseKey) {
          say('Finding the black lines');
          base = read = made = lines = edits = null; readKey = madeKey = linesKey = editsKey = '';
          base = ready(src); baseKey = key;
        }
        const b = base;
        const k2 = [p.colours || 0, p.specks].join('|');
        if (k2 !== readKey) {
          say('Finding the colours');
          read = made = lines = edits = null; madeKey = linesKey = editsKey = '';
          read = reading(b, p); readKey = k2;
        }
        const r = read, show = shown(r.pal, r.ink && r.ink.color, p.paints);

        // The grid the outlines run on: the picture enlarged by detail.
        const s = Math.max(0.05, +p.detail || 1), cap = Math.sqrt((maxWork || 10e6) / (b.w * b.h));
        const sg = Math.min(s / ((b.kx + b.ky) / 2), cap), gw = Math.max(1, Math.round(b.w * sg)), gh = Math.max(1, Math.round(b.h * sg));
        const g = { gw, gh, sx: gw / b.w, sy: gh / b.h }, smooth = (+p.smooth || 0) * (b.kx + b.ky) / 2;
        const F = { GW: gw + 2, GH: gh + 2, sx: gw / src.width, sy: gh / src.height };
        const k4 = [gw, gh, smooth].join('|');
        const ids = ops.map(op => op.id), goesOn = (old) => old.length <= ids.length && old.every((id, i) => id === ids[i]);

        // The black lines, and what of them the edits take out.
        const under = new Array(ops.length).fill(null);
        if (r.ink) {
          if (linesKey !== k4) {
            say('Tracing the black lines');
            lines = Object.assign(fieldOf({ f: r.ink.f, x0: 0, y0: 0, w: b.w, h: b.h }, g, smooth, T.BLACK_LIFT), F);
            linesKey = k4; editsKey = '';
          }
          const k5 = k4 + '|' + p.threshold;
          if (editsKey !== k5 || !goesOn(edits.ids)) edits = { E: null, ids: [], px: new Map(), T: null };
          editsKey = k5;
          const e = edits;
          const pixels = (L, gone, turn) => e.px.set(turn, pixelsOf(L, gone, b, g));
          if (e.ids.length < ids.length || !e.E) {
            e.E = T.editField(lines, p.threshold, ofLines(ops, r), e.E, pixels);
            e.ids = ids;
            if (e.E.gone.size) pixels(e.E.T, e.E.gone, e.E.turn);
          }
          e.E.hits.forEach((hit, i) => { if (hit) under[i] = e.px.get(hit.turn).get(hit.k); });
          if (!e.E.T || !e.E.T.loops) e.E.T = Object.assign(e.E.T || T.labelInk(e.E.P, lines.GW, lines.GH, p.threshold), { loops: T.traceContours(e.E.P, lines.GW, lines.GH, p.threshold) });
        }

        // The map with the edits made. What the black lines' edits uncover
        // goes with how the lines are traced.
        const k3 = JSON.stringify([show.colours, show.lines]) + '|' + (ops.some(op => op.remove) ? editsKey : '');
        if (k3 !== madeKey || !goesOn(made.ids)) { made = making(r, show, b); madeKey = k3; }
        if (made.ids.length < ids.length) edit(made, r, b, ops, under);

        // Each colour's outlines, from the bottom up.
        const order = r.order.filter(k => made.one[k] === k && show.colours[k]), rank = new Int32Array(256).fill(-1);
        order.forEach((k, j) => { rank[k] = j; });
        if (k4 !== shapesKey) { shapes = new Map(); shapesKey = k4; }
        const c = T.fitContext(p, F.sx, F.sy, [0.5, 0.5, gw + 0.5, gh + 0.5]);
        const ck = [c.err2, c.maxTurn, k4].join('|');
        if (ck !== fitKey) { fits = new Map(); fitKey = ck; }
        const { fitOf, used } = T.fitter(fits, c), least = (+p.specks || 0) * F.sx * F.sy;
        const boxes = boxesOf(made.M), kept = new Map(), list = [], layers = [];
        // One by one: a picture in printed dots has more of them than a call takes arguments.
        const add = (pieces) => { for (const one of pieces) list.push(one); };
        let deep = null;
        order.forEach((k, j) => {
          const S = shareOf(made.M, k, rank, boxes);
          if (!S) return;
          const at = keyOf(S);
          let q = shapes.get(k);
          if (!q || q.key !== at) {
            say(`Tracing colour ${j + 1} of ${order.length}`);
            q = traceShare(S, g, smooth, 0.5, LIFT);
            q.key = at;
            q.seeds = seedsOf(made.M, deep || (deep = depthOf(made.M)), k, S, q, g);
          }
          kept.set(k, q);
          const from = list.length;
          add(T.gather(q, least, fitOf, null, i => [q.seeds[2 * i] / b.kx, q.seeds[2 * i + 1] / b.ky]));
          if (list.length > from) layers.push({ color: hex(show.colours[k]), of: r.pal[k].rgb, from, to: list.length });
        });
        shapes = kept;
        if (r.ink && show.lines) {
          const { T: L, gone } = edits.E, from = list.length;
          const seedOf = (i) => [((L.seed[i] % lines.GW) - 0.5) / F.sx, (Math.floor(L.seed[i] / lines.GW) - 0.5) / F.sy];
          add(T.gather(L, least, fitOf, gone, seedOf));
          if (list.length > from) layers.push({ color: hex(show.lines), of: 'lines', from, to: list.length });
        }
        fits = used;
        say('Putting the shapes together');

        const px = b.w * b.h, palette = r.order.map(k => ({ of: r.pal[k].rgb, show: show.colours[k], share: r.seen[k] / px, paper: k === r.paper, paint: show.by[k] })).sort((a, b) => b.share - a.share);
        if (r.ink) palette.push({ of: 'lines', rgb: r.ink.color, show: show.lines, share: r.over / px, paper: false, paint: show.by.lines });
        return Object.assign(T.pack(list), {
          layers, palette, scale: (F.sx + F.sy) / 2, stroke: r.ink ? T.strokeWidth(edits.E.P, F.GW, F.GH, p.threshold, F.sx, edits.E.T) : 0,
          removed: ops.reduce((a, op, i) => a + (op.remove ? 1 : 0), 0),
          preview: wantPreview ? mapPicture(made.M, show.colours, r.ink && show.lines ? { P: edits.E.P, T: edits.E.T, gone: edits.E.gone, GW: lines.GW, g, color: show.lines, t: p.threshold } : null) : null,
        });
      };
    }

    /* The map's pixels under the pieces in gone, each piece's a list. */
    function pixelsOf(L, gone, b, g) {
      const out = new Map([...gone].map(k => [k, []])), GW = g.gw + 2;
      for (let y = 0, i = 0; y < b.h; y++) {
        const o = Math.min(g.gh, Math.max(1, Math.round((y + 0.5) * g.sy + 0.5))) * GW;
        for (let x = 0; x < b.w; x++, i++) {
          const l = L.labels[o + Math.min(g.gw, Math.max(1, Math.round((x + 0.5) * g.sx + 0.5)))];
          if (l && gone.has(l)) out.get(l).push(i);
        }
      }
      return out;
    }

    /* Each piece's seed, in map pixels: the middle of the pixel that lies
       deepest in it, which is inside it still when a colour grows or shrinks.
       A piece with no pixel of its own, a line thinner than one, has its
       fullest sample. */
    function seedsOf(M, D, k, S, q, g) {
      const { w, A } = M, seeds = new Float32Array(2 * (q.count + 1)), best = new Uint16Array(q.count + 1);
      for (let i = 1; i <= q.count; i++) { seeds[2 * i] = ((q.seed[i] % q.GW) + q.X0 - 0.5) / g.sx; seeds[2 * i + 1] = (Math.floor(q.seed[i] / q.GW) + q.Y0 - 0.5) / g.sy; }
      for (let y = S.y0; y < S.y0 + S.h; y++) {
        const gy = Math.round((y + 0.5) * g.sy + 0.5) - q.Y0;
        if (gy < 1 || gy > q.GH - 2) continue;
        for (let x = S.x0, i = y * w + x; x < S.x0 + S.w; x++, i++) {
          if (A[i] !== k) continue;
          const gx = Math.round((x + 0.5) * g.sx + 0.5) - q.X0;
          if (gx < 1 || gx > q.GW - 2) continue;
          const l = q.labels[gy * q.GW + gx];
          if (l && D[i] > best[l]) { best[l] = D[i]; seeds[2 * l] = x + 0.5; seeds[2 * l + 1] = y + 0.5; }
        }
      }
      return seeds;
    }

    /* The map as an RGBA picture in the colours shown, the black lines (as
       in makeRun) on top; where there is nothing, or a colour is left out, it
       is transparent. */
    function mapPicture(M, colours, ink) {
      const { w, h, A } = M, data = new Uint8ClampedArray(w * h * 4);
      for (let y = 0, i = 0, o = 0; y < h; y++) {
        const row = ink ? Math.min(ink.g.gh, Math.max(1, Math.round((y + 0.5) * ink.g.sy + 0.5))) * ink.GW : 0;
        for (let x = 0; x < w; x++, i++, o += 4) {
          let c = A[i] < OPEN ? colours[A[i]] : null;
          if (ink) {
            const j = row + Math.min(ink.g.gw, Math.max(1, Math.round((x + 0.5) * ink.g.sx + 0.5)));
            if (ink.P[j] > ink.t && !ink.gone.has(ink.T.labels[j])) c = ink.color;
          }
          if (c) { data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255; }
        }
      }
      return { width: w, height: h, data };
    }

    // ── What kind of picture ────────────────────────────────────────────────

    /*
      What a picture is like, so the page can say what would suit it:
        colour   how much of it is in a clear colour (its share of the pixels)
        lines    how much of it is black lines and areas
        dark     whether it is light on a dark ground
        uneven   whether the light on it is uneven, for dark and light grounds
    */
    function look(src, light) {
      const im = shrink(src, LOOK), { width: w, height: h } = im, n = w * h, rgb = onWhite(im.rgba);
      const day = light.paperOf(im, false), night = light.paperOf(im, true), tint = light.tintOver(im, day);
      let colour = 0, seen = 0;
      const luma = new Uint32Array(256), edge = new Uint32Array(256);
      let t = null;
      for (let i = 0, o = 0; i < n; i++, o += 4) {
        const y = (0.2126 * rgb[o] + 0.7152 * rgb[o + 1] + 0.0722 * rgb[o + 2]) | 0, x = i % w;
        if (!x) t = tint(i / w);
        luma[y]++;
        if (!x || x === w - 1 || i < w || i >= n - w) edge[y]++;
        if (im.rgba[o + 3] < 128) continue;
        seen++;
        const c = oklab(Math.min(255, rgb[o] / t[0][x]), Math.min(255, rgb[o + 1] / t[1][x]), Math.min(255, rgb[o + 2] / t[2][x]));
        if (Math.hypot(c[1], c[2]) > 0.07) colour++;
      }
      const mid = (hist) => { let all = 0, s = 0, k = 0; for (const v of hist) all += v; for (; k < 255; k++) { s += hist[k]; if (2 * s >= all) break; } return k; };
      const ink = blackInk(rgb, w, h, onTheWay(rgb, w, h));
      return {
        colour: seen ? colour / seen : 0, lines: ink.px / n,
        dark: mid(luma) < 90 && mid(edge) < 90,
        uneven: { paper: light.shadeOf(im, day).uneven, ground: light.shadeOf(im, night).uneven },
      };
    }

    return {
      NONE, OPEN, MAX_COLOURS, SURE, LIFT, TRAP, makeRun, look, mapPicture, shown,
      oklab, dist2, shrink, onWhite, noiseOf, calm, onTheWay, pieces, blackInk, binsOf, paletteOf, mapColours, fillIn,
      clearSpecks, clearStrays, trueInk, paperOf, paint, uncover, removePart, orderOf, boxesOf, shareOf, traceShare, depthOf,
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = make;
  else if (typeof self !== 'undefined') self.KVOT_VZ_COLOUR = make;
})();

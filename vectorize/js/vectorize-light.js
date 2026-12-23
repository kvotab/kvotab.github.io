/*
  vectorize-light.js -- evening out the light on a photographed drawing, for
  vectorize.html.

  A drawing photographed on a table is lit from one side, and has the shadow of
  the telephone across it. Paper in the shadow is darker than a grey line in
  the light, so no one threshold tells ink from paper. Here the paper's own
  brightness is worked out at every point, and the picture divided by it, which
  leaves paper white everywhere and the ink as dark as it is against its own
  paper.

  The paper's brightness is what is left when everything drawn is painted over
  by what is round it: a closing, the brightest within a radius and then the
  darkest of those. Two are taken. The fine one (FINE of the longer side)
  follows the edge of a shadow closely, but lines and small dark areas only are
  gone from it; the coarse one (COARSE of the shorter side) is of the paper
  behind larger areas too, but blurs the shadow. The paper is the brighter of
  the fine one and STEP of the coarse one: a dark area too wide for the fine one
  is still no paper, unless the light falls to about half there. And it is
  never less than LEAST of the brightest paper, so a wholly black picture stays
  black.

  The light's own tint, the yellow of a lamp, is taken off too, and followed
  over the paper as it changes: a lamp lights one side of a sheet, and the
  window the other (tintsOf).

  In colour only the coarse one is used, so that a small area in a dull colour
  is not taken for paper in the shade. What is in a clear colour is no paper
  however wide it is: there the paper is what the paper round it is (spread).

  Loaded by the worker after vectorize-trace.js, whose functions it is given,
  or in Node by require.
*/
'use strict';

(function () {

  const GRID = 1000;            // the longer side the paper is worked out at, at most
  const FINE = 0.014, COARSE = 0.09;
  const STEP = 0.55, LEAST = 0.3;
  const DIM = [0.35, 0.8];      // of the brightest paper: paper in the shade is between these
  const SHADE = 0.08;           // this much of the picture in the shade, and the light is uneven
  const SOFT = 0.6;             // this much of the change from light to shade being gradual
  const PALE = [0.55, 0.75];     // the least a tint leaves of its weakest colour: a warm light, a cool one
  const BLOCK = 8;              // cells, the side of the squares the light's tint is measured in
  const TURN = 0.035;           // from one square to the next the light's tint changes by less than this
  const CUT = 0.05;             // and paper cut off from the rest has the tint expected there to within this
  const PATCH = 0.05;           // of the picture: a smaller area is no sheet of paper
  const TAKE = 0.5;             // no light takes more than this of a colour: what is left is the paper's own tone
  const CLEAR = 0.75;           // a colour whose weakest channel is less than this of its strongest is no paper
  const RIM = 3;                // cells round such a colour that have some of it in them
  const SEEN = 0.05;            // and with less of the picture than this left as paper, its light is not known

  function make(T) {

    const close = (a, w, h, r) => {
      const t = new Float32Array(a.length), u = new Float32Array(a.length), v = new Float32Array(a.length);
      T.maxPass(a, t, w, h, r, true); T.maxPass(t, u, w, h, r, false);
      T.minPass(u, t, w, h, r, true); T.minPass(t, v, w, h, r, false);
      return v;
    };

    /* Near the picture's edge a closing sees only inwards, and where the light
       falls off towards a corner it finds the paper brighter than it is there.
       What is left of the fall, up to a fifth, is taken from the coarse one
       with a closing of a third the reach. */
    function edges(fine, coarse, gw, gh, rc) {
      const q = new Float32Array(fine.length);
      for (let i = 0; i < q.length; i++) q[i] = Math.min(1, fine[i] / Math.max(coarse[i], 1e-3));
      const c = close(q, gw, gh, Math.max(3, Math.round(rc / 3)));
      for (let y = 0, i = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++, i++) if (x < rc || y < rc || x >= gw - rc || y >= gh - rc) coarse[i] *= Math.max(0.8, c[i]);
      }
    }

    /*
      The paper of a picture, on a grid of cells of f by f pixels: fine and
      coarse as above, top the brightest paper (the 95th percentile of the
      coarse one). With dark, of a dark ground that light lines are drawn on:
      the same of the picture's negative.
    */
    function paperOf(src, dark) {
      const { width: w, height: h, rgba } = src;
      const f = Math.max(1, Math.ceil(Math.max(w, h) / GRID)), gw = Math.ceil(w / f), gh = Math.ceil(h / f);
      const L = new Float32Array(gw * gh);
      for (let y = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++) {
          let s = 0, n = 0;
          for (let j = y * f; j < h && j < y * f + f; j++) {
            for (let i = x * f, o = 4 * (j * w + i); i < w && i < x * f + f; i++, o += 4) {
              const a = rgba[o + 3];
              let r = rgba[o], g = rgba[o + 1], b = rgba[o + 2];
              // A transparent pixel is ground: white, or black under light lines.
              if (a < 255) { const k = a / 255, p = dark ? 0 : 255 - a; r = r * k + p; g = g * k + p; b = b * k + p; }
              s += dark ? 255 - (0.2126 * r + 0.7152 * g + 0.0722 * b) : (r > g ? (r > b ? r : b) : (g > b ? g : b));
              n++;
            }
          }
          L[y * gw + x] = s / n / 255;
        }
      }
      T.blur(L, gw, gh, 1);
      const rf = Math.max(3, Math.round(FINE * Math.max(gw, gh))), rc = Math.max(8, Math.round(COARSE * Math.min(gw, gh)));
      const p = { gw, gh, f, rf, rc, dark: !!dark };
      return Object.assign(p, closed(L, p));
    }

    function closed(L, p) {
      const { gw, gh, rf, rc } = p, fine = close(L, gw, gh, rf), coarse = close(fine, gw, gh, rc);
      edges(fine, coarse, gw, gh, rc);
      // Every ninth cell is enough to tell that by.
      const some = coarse.filter((_, i) => i % 9 === 0).sort();
      return { fine, coarse, top: Math.max(0.02, some[Math.floor(0.95 * (some.length - 1))]) };
    }

    /* The mean red, green and blue of each cell, 0..255, and how opaque it
       is, 0..1. */
    function cellsOf(src, { gw, gh, f }) {
      const { width: w, height: h, rgba } = src, C = new Float32Array(4 * gw * gh);
      for (let y = 0, i = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++, i += 4) {
          let r = 0, g = 0, b = 0, a = 0, n = 0;
          for (let j = y * f; j < h && j < y * f + f; j++) for (let k = x * f, o = 4 * (j * w + k); k < w && k < x * f + f; k++, o += 4) { const c = rgba[o + 3]; r += rgba[o] * c; g += rgba[o + 1] * c; b += rgba[o + 2] * c; a += c; n++; }
          if (!a) continue;
          C[i] = r / a; C[i + 1] = g / a; C[i + 2] = b / a; C[i + 3] = a / n / 255;
        }
      }
      return C;
    }

    /*
      The light's tint over the picture, or null where there is no telling: as
      three factors the largest of which is 1, t, in w by h squares of BLOCK by
      BLOCK cells. A square's is that of its cells as bright as the paper is
      there and no more coloured than a light makes them: a blue sky is no
      paper in a blue light.

      That is the paper's where it can be got to from the brightest paper with
      no edge between: a tint of the light's changes gradually, and an area in
      a pale blue begins at once. Elsewhere it is what the paper round it has
      (spread); paper cut off from the rest, by a thick line for one, is known
      by having about that.

      In ink there is only paper and what is drawn on it, so a paper may be of
      any colour, and another large area in a pale one is a paper too: a page
      by lamplight, say, with a white border round it. tone is what is left of
      the paper's own colour, as ink, where no light could have made it.
    */
    function tintsOf(src, p, ink, C = cellsOf(src, p)) {
      const { gw, gh, coarse } = p, w = Math.ceil(gw / BLOCK), h = Math.ceil(gh / BLOCK), n = w * h, half = BLOCK / 2;
      const pale = (r, g, b) => { const m = Math.max(r, g, b); return Math.min(r, g, b) >= (b >= m ? PALE[1] : PALE[0]) * m; };
      // The sums of red, green and blue in each quarter of a square, and of how many cells.
      const S = new Float32Array(16 * n);
      for (let y = 0, i = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++, i++) {
          const r = C[4 * i], g = C[4 * i + 1], b = C[4 * i + 2], m = Math.max(r, g, b);
          if (C[4 * i + 3] < 0.98 || m < 230 * coarse[i] || m < 30 || !(ink || pale(r, g, b))) continue;
          const q = 16 * (Math.floor(y / BLOCK) * w + Math.floor(x / BLOCK)) + 4 * ((y % BLOCK < half ? 0 : 2) + (x % BLOCK < half ? 0 : 1));
          S[q] += r; S[q + 1] += g; S[q + 2] += b; S[q + 3]++;
        }
      }
      // Of some of a square's quarters: the three as parts of their mean.
      const part = (k, of) => {
        let r = 0, g = 0, b = 0, c = 0;
        for (const j of of) { const q = 16 * k + 4 * j; r += S[q]; g += S[q + 1]; b += S[q + 2]; c += S[q + 3]; }
        const m = (r + g + b) / 3;
        return { c, m: m / c, v: [r / m, g / m, b / m] };
      };
      const apart = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
      const own = [0, 1, 2].map(() => new Float32Array(n)), at = (k) => [own[0][k], own[1][k], own[2][k]];
      const bright = new Float32Array(n);
      for (let k = 0; k < n; k++) {
        const all = part(k, [0, 1, 2, 3]);
        if (all.c < BLOCK * BLOCK / 4) continue;
        const edge = [[[0, 2], [1, 3]], [[0, 1], [2, 3]]].some(([a, b]) => {
          const u = part(k, a), v = part(k, b);
          return u.c >= BLOCK && v.c >= BLOCK && apart(u.v, v.v) > TURN;
        });
        if (!edge) { bright[k] = all.m; all.v.forEach((v, c) => { own[c][k] = v; }); }
      }
      // The areas that hang together, and of them the brightest that is no mere patch.
      const been = new Uint8Array(n), areas = [];
      for (let k = 0; k < n; k++) {
        if (!bright[k] || been[k]) continue;
        const list = [k];
        let top = 0;
        been[k] = 1;
        for (let j = 0; j < list.length; j++) {
          const i = list[j], x = i % w, a = at(i);
          top = Math.max(top, bright[i]);
          for (const q of [x > 0 ? i - 1 : -1, x + 1 < w ? i + 1 : -1, i - w, i + w]) {
            if (q >= 0 && q < n && bright[q] && !been[q] && apart(a, at(q)) <= TURN) { been[q] = 1; list.push(q); }
          }
        }
        areas.push({ list, top });
      }
      if (!areas.length) return null;
      const most = areas.reduce((a, q) => Math.max(a, q.list.length), 0);
      const paper = areas.filter(q => q.list.length >= Math.min(most, PATCH * n)).reduce((a, q) => (q.top > a.top ? q : a));

      const known = new Float32Array(n), t = own.map(v => v.slice());
      const fill = () => t.forEach((v, c) => { v.set(own[c]); spread(v, known, w, h); });
      for (const k of paper.list) known[k] = 1;
      fill();
      const mean = (of, list) => of.map(v => list.reduce((a, k) => a + v[k], 0) / list.length);
      const more = areas.filter(q => q !== paper && ((ink && q.list.length >= PATCH * n && pale(...mean(own, q.list))) || apart(mean(own, q.list), mean(t, q.list)) <= CUT));
      if (more.length) { for (const q of more) for (const k of q.list) known[k] = 1; fill(); }

      // What is spread is spread in squares: smooth, but for what is known.
      const left = [];
      for (const v of t) T.blur(v, w, h, 1);
      for (let k = 0; k < n; k++) {
        const its = known[k] ? at(k) : t.map(v => v[k]), top = Math.max(...its), of = its.map(v => v / top);
        of.forEach((v, c) => { t[c][k] = Math.max(TAKE, v); });
        if (known[k]) left.push(1 - 0.2126 * of[0] / t[0][k] - 0.7152 * of[1] / t[1][k] - 0.0722 * of[2] / t[2][k]);
      }
      return { w, h, t, tone: left.sort((a, b) => a - b)[left.length >> 1] };
    }

    /* rows(y) gives the three factors along row y of a w by h picture that has
       f of its pixels to a square's side: all 1 where there is no telling. */
    function tintRows(q, f, w, h) {
      const r = [0, 1, 2].map(() => new Float32Array(w).fill(1)), of = q ? q.t.map(t => rowsOf(t, q.w, q.h, f, w, h)) : [];
      return (y) => { of.forEach((go, c) => go(y, r[c])); return r; };
    }
    /* The same for each pixel of the picture whose paper p is. */
    const tintOver = (src, p) => tintRows(tintsOf(src, p), p.f * BLOCK, src.width, src.height);

    /*
      The paper as above, p, with the light's tint taken off, C being its cells
      and tints the light's: a pale blue in a yellow light is not as bright as
      the paper is.

      In colour what is no paper is first painted over with the paper round it
      (known is 1 for a cell that is paper; null where hardly any is). Paper
      is in no clear colour and as bright as all that is near it, the clear
      colours counting as brighter than anything: a black line next to one is
      no paper, however little there is to compare it with. In a gap between
      two of them that would leave nothing: there it is as bright as the
      brightest of what is in no clear colour further round, and not much
      darker than the paper known so far would have it, if that is not too
      little to tell.
    */
    function inWhiteLight(p, C, tints, colour) {
      const { gw, gh } = p, n = gw * gh, rows = tintRows(tints, BLOCK, gw, gh);
      const [R, G, B, L, clear] = [0, 1, 2, 3, 4].map(() => new Float32Array(n));
      for (let y = 0, i = 0; y < gh; y++) {
        const t = rows(y);
        for (let x = 0; x < gw; x++, i++) {
          const r = C[4 * i] / t[0][x], g = C[4 * i + 1] / t[1][x], b = C[4 * i + 2] / t[2][x], a = C[4 * i + 3], top = Math.max(r, g, b);
          if (top > 30 && Math.min(r, g, b) < CLEAR * top) clear[i] = 1;
          // What is transparent is white ground.
          R[i] = a * r / 255 + 1 - a; G[i] = a * g / 255 + 1 - a; B[i] = a * b / 255 + 1 - a;
        }
      }
      // Each by itself: the brightest of three that are noisy is too bright.
      for (const v of [R, G, B]) T.blur(v, gw, gh, 1);
      for (let i = 0; i < n; i++) L[i] = Math.max(R[i], G[i], B[i]);
      if (!colour) return Object.assign({}, p, closed(L, p));
      const M = new Float32Array(n), known = new Float32Array(n);
      T.maxPass(clear, M, gw, gh, RIM, true); T.maxPass(M, clear, gw, gh, RIM, false);
      for (let i = 0; i < n; i++) M[i] = clear[i] ? Infinity : L[i];
      const near = close(M, gw, gh, p.rf), t = new Float32Array(n);
      let seen = 0;
      for (let i = 0; i < n; i++) {
        if (clear[i]) M[i] = 0;
        else if (L[i] >= 0.9 * near[i]) { known[i] = 1; seen++; }
      }
      // And in the gaps, where near is Infinity throughout.
      T.maxPass(M, t, gw, gh, p.rc, true); T.maxPass(t, M, gw, gh, p.rc, false);
      if (seen < SEEN * n) t.fill(0); else { t.set(L); spread(t, known, gw, gh); }
      for (let i = 0; i < n; i++) if (!known[i] && !clear[i] && L[i] >= Math.max(0.9 * M[i], 0.75 * t[i], DIM[0] * p.top)) { known[i] = 1; seen++; }
      if (seen < SEEN * n) return null;
      M.set(L); spread(M, known, gw, gh);
      return Object.assign({}, p, closed(M, p), { known });
    }

    /* The cells of a that are not known given what those round them have:
       means of 2 by 2 cells, and of those again, up to one, and then back
       down, each cell not known taking the coarser mean where it lies. */
    function spread(a, known, gw, gh) {
      const up = [{ w: gw, h: gh, v: a, k: known }];
      while (up[up.length - 1].w > 1 || up[up.length - 1].h > 1) {
        const q = up[up.length - 1], w = Math.ceil(q.w / 2), h = Math.ceil(q.h / 2), v = new Float32Array(w * h), k = new Float32Array(w * h);
        for (let y = 0, i = 0; y < q.h; y++) for (let x = 0; x < q.w; x++, i++) { const j = (y >> 1) * w + (x >> 1); v[j] += q.k[i] * q.v[i]; k[j] += q.k[i]; }
        for (let j = 0; j < v.length; j++) if (k[j] > 0) { v[j] /= k[j]; if (k[j] > 1) k[j] = 1; }
        up.push({ w, h, v, k });
      }
      for (let l = up.length - 2; l >= 0; l--) {
        const q = up[l], c = up[l + 1], row = new Float32Array(q.w), rows = rowsOf(c.v, c.w, c.h, 2, q.w, q.h);
        for (let y = 0, i = 0; y < q.h; y++) { rows(y, row); for (let x = 0; x < q.w; x++, i++) if (q.k[i] < 1) q.v[i] = q.k[i] * q.v[i] + (1 - q.k[i]) * row[x]; }
      }
    }

    /*
      Whether the light on the paper of src is uneven, p being its paper: how
      much of the picture is in the shade, and how much of the way from light
      to shade is gradual. A grey area next to a white one is darker too, but
      from one pixel to the next. What is no paper has no part in it, unless
      there is hardly anything else: what the paper would be under a coloured
      sky is a guess between a white sun and a grey cloud.
    */
    function shadeOf(src, p) {
      const C = p.dark ? null : cellsOf(src, p), { gw, gh, coarse, top, known } = C && inWhiteLight(p, C, tintsOf(src, p, false, C), true) || p;
      let dim = 0, soft = 0, all = 0;
      for (let y = 0, i = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++, i++) {
          if (known && !known[i]) continue;
          const v = coarse[i] / top;
          if (v > DIM[0] && v < DIM[1]) dim++;
          for (const j of [x + 1 < gw ? i + 1 : i, y + 1 < gh ? i + gw : i]) {
            const d = Math.abs(coarse[j] - coarse[i]) / top;
            if (d < 0.0005) continue;
            all += d;
            if (d < 0.03) soft += d;
          }
        }
      }
      const share = dim / (gw * gh), gradual = all ? soft / all : 0;
      return { share, gradual, uneven: share >= SHADE && gradual >= SOFT };
    }

    /*
      The picture with the paper white all over: { width, height, rgba }, and
      with it shade(w, h), which gives for each row of a w by h copy of it how
      many times brighter it was made there than in the best light (the grain
      of paper in the shade is made that much stronger too), and tone, what is
      left of a tone of the paper's own. The picture itself where it is all in
      clear colours: there is no paper to tell the light by.
    */
    function evenOut(src, p, colour) {
      const C = p.dark ? null : cellsOf(src, p), tints = C && tintsOf(src, p, !colour, C);
      if (C) p = inWhiteLight(p, C, tints, colour);
      if (!p) return src;
      const { width: w, height: h, rgba } = src, { gw, gh, f, fine, coarse, top, rf, dark } = p;
      const P = new Float32Array(gw * gh);
      for (let i = 0; i < P.length; i++) P[i] = Math.max(colour ? coarse[i] : fine[i], colour ? 0 : STEP * coarse[i], LEAST * top);
      T.blur(P, gw, gh, rf / 2);
      // How many times stronger each cell is made in red, green and blue. The
      // paper itself is a little noisy: what is a shade under it is white.
      const K = [0, 1, 2].map(() => new Float32Array(gw * gh)), tint = tintRows(tints, BLOCK, gw, gh);
      for (let y = 0, i = 0; y < gh; y++) {
        const t = tint(y);
        for (let x = 0; x < gw; x++, i++) for (let c = 0; c < 3; c++) K[c][i] = 1.02 / (P[i] * t[c][x]);
      }
      const out = new Uint8ClampedArray(w * h * 4), rows = K.map(k => rowsOf(k, gw, gh, f, w, h)), [r, g, b] = K.map(() => new Float32Array(w));
      for (let y = 0, o = 0; y < h; y++) {
        rows[0](y, r); rows[1](y, g); rows[2](y, b);
        for (let x = 0; x < w; x++, o += 4) {
          if (dark) {
            out[o] = 255 - (255 - rgba[o]) * r[x]; out[o + 1] = 255 - (255 - rgba[o + 1]) * g[x]; out[o + 2] = 255 - (255 - rgba[o + 2]) * b[x];
          } else {
            out[o] = rgba[o] * r[x]; out[o + 1] = rgba[o + 1] * g[x]; out[o + 2] = rgba[o + 2] * b[x];
          }
          out[o + 3] = rgba[o + 3];
        }
      }
      const shade = (ww, wh) => {
        const at = rowsOf(P, gw, gh, f * ww / w, ww, wh), r = new Float32Array(ww);
        return (y) => { at(y, r); for (let x = 0; x < ww; x++) r[x] = Math.max(1, top / r[x]); return r; };
      };
      return { width: w, height: h, rgba: out, shade, tone: tints ? tints.tone : 0 };
    }

    /* rows(y, out) fills out with row y of the grid's values over a w by h
       picture whose pixels are 1/f of a cell, bilinearly. */
    function rowsOf(P, gw, gh, f, w, h) {
      const at = new Int32Array(w), fx = new Float32Array(w), kf = 1 / f;
      for (let x = 0; x < w; x++) {
        let u = (x + 0.5) * kf - 0.5;
        if (u < 0) u = 0; else if (u > gw - 1) u = gw - 1;
        at[x] = Math.min(Math.max(0, gw - 2), Math.floor(u)); fx[x] = u - at[x];
      }
      const next = gw > 1 ? 1 : 0, q = new Float32Array(gw);
      return (y, out) => {
        let v = (y + 0.5) * kf - 0.5;
        if (v < 0) v = 0; else if (v > gh - 1) v = gh - 1;
        const j = Math.min(Math.max(0, gh - 2), Math.floor(v)), fy = v - j, r0 = j * gw, r1 = gh > 1 ? r0 + gw : r0;
        for (let i = 0; i < gw; i++) q[i] = P[r0 + i] + (P[r1 + i] - P[r0 + i]) * fy;
        for (let x = 0; x < w; x++) { const a = q[at[x]]; out[x] = a + (q[at[x] + next] - a) * fx[x]; }
      };
    }

    return { paperOf, shadeOf, tintOver, evenOut };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = make;
  else if (typeof self !== 'undefined') self.KVOT_VZ_LIGHT = make;
})();

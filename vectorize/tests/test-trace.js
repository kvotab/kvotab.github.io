#!/usr/bin/env node
/* vectorize.html's engine, in Node: vectorize/js/vectorize-trace.js against
   images drawn in the test, with no page and no browser.

       node vectorize/tests/test-trace.js

   Exit status 0 when every check passes. */
'use strict';

const path = require('path');
const V = require(path.join(__dirname, '../js/vectorize-trace.js'));
const { image, parse, samples, rasterise, rng, doodle, grain, colourImage, chromaBleed, jpeg, inside } = require('./pictures.js');

let checks = 0;
const failures = [];
function check(label, ok, detail) {
  checks++;
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${detail === undefined ? '' : ': ' + detail}`);
}

const BASE = { detail: 2, smooth: 0.5, faint: 0, invert: false, threshold: 0.5, specks: 0, tolerance: 0.25, corners: 0 };

function trace(img, p) {
  const q = Object.assign({}, BASE, p);
  const F = V.buildField(img, q, 10e6);
  const loops = V.traceContours(F.P, F.GW, F.GH, q.threshold);
  return Object.assign(V.fitLoops(loops, q, F.sx, F.sy), { loops, F });
}

// ── A ring: two outlines, wound opposite ways, on the right radii ─────────────
{
  const img = image(100, 100, (x, y) => { const d = Math.hypot(x - 50, y - 50); return d >= 30 && d <= 40; });
  const r = trace(img, {});
  check('ring: two outlines', r.shapes === 2, `${r.shapes}`);
  check('ring: outline and hole wind opposite ways',
    r.loops.length === 2 && Math.sign(r.loops[0].area) === -Math.sign(r.loops[1].area));
  const rad = samples(parse(r.d)).map(([x, y]) => Math.hypot(x - 50, y - 50));
  const off = Math.max(...rad.map(v => Math.min(Math.abs(v - 30), Math.abs(v - 40))));
  check('ring: curves within 0.3 px of the true circles', off < 0.3, `${off.toFixed(3)} px`);
  check('ring: a handful of curves, not hundreds', r.curves <= 24, `${r.curves}`);
}

// ── A hard-edged circle: smoothing takes the pixel steps out ──────────────────
{
  const img = image(48, 48, (x, y) => Math.hypot(x - 24, y - 24) <= 15, 1);
  const dev = (p) => {
    const r = trace(img, p);
    const rad = samples(parse(r.d)).map(([x, y]) => Math.hypot(x - 24, y - 24));
    const mean = rad.reduce((a, b) => a + b, 0) / rad.length;
    return { spread: Math.max(...rad) - Math.min(...rad), curves: r.curves, mean };
  };
  // A tight curve tolerance for both, so the spread is the outline's own and
  // not the fit's.
  const raw = dev({ smooth: 0, tolerance: 0.1 }), smooth = dev({ smooth: 1, tolerance: 0.1 });
  check('pixel circle: smoothed outline is round (radius spread under 0.3 px)', smooth.spread < 0.3,
    `${smooth.spread.toFixed(3)} px with smoothing, ${raw.spread.toFixed(3)} px without`);
  check('pixel circle: smoothing needs fewer curves', smooth.curves < raw.curves, `${smooth.curves} vs ${raw.curves}`);
  check('pixel circle: smoothing keeps the size (mean radius within 0.5 px of 15)', Math.abs(smooth.mean - 15) < 0.5,
    `${smooth.mean.toFixed(3)} px`);
}

// ── The largest and the smallest value near by, against looking at them all ───
{
  const rnd = rng(5), wrong = [];
  for (let k = 0; k < 400; k++) {
    const w = 1 + Math.floor(rnd() * 24), h = 1 + Math.floor(rnd() * 24), r = Math.floor(rnd() * (k % 3 ? 5 : 40));
    const Kind = k % 2 ? Uint8Array : Float32Array, a = Kind.from({ length: w * h }, () => (k % 2 ? rnd() * 256 : rnd()));
    for (const [pass, best] of [['maxPass', Math.max], ['minPass', Math.min]]) for (const along of [true, false]) {
      const got = new Kind(w * h);
      V[pass](a, got, w, h, r, along);
      const right = got.every((v, i) => {
        const x = i % w, y = Math.floor(i / w), near = [];
        for (let d = -r; d <= r; d++) { const u = along ? x + d : x, t = along ? y : y + d; if (u >= 0 && u < w && t >= 0 && t < h) near.push(a[t * w + u]); }
        return v === best(...near);
      });
      if (!right) wrong.push(`${pass} ${along ? 'along' : 'down'} ${w} x ${h}, r ${r}`);
    }
  }
  check('the largest and the smallest value within r, along rows and down columns, however wide r is', !wrong.length, wrong.length ? `${wrong.length} wrong, ${wrong[0]}` : '1,600 fields');
}

// ── Faint lines: kept unbroken, at their own width, on grainy grey paper ─────
{
  // A 1.2 px line at grey 200 -- a fifth of black -- with grain on it.
  const img = grain(image(80, 40, (x, y) => Math.abs((y - 20) - 0.3 * (x - 40)) < 0.6 && x > 10 && x < 70, 4, 200), 10, 3);
  const plain = trace(img, { faint: 0, specks: 4 }), lifted = trace(img, { faint: 70, smooth: 0.7, specks: 4 });
  check('faint line: gone without Faint lines', plain.shapes === 0, `${plain.shapes}`);
  check('faint line: one unbroken shape with Faint lines', lifted.shapes === 1, `${lifted.shapes}`);
}
{
  // A black and a light grey line, both 2 px wide: lifted, they trace alike.
  const img = image(100, 60, (x, y) => x > 10 && x < 90 && (Math.abs(y - 20) < 1 || Math.abs(y - 40) < 1), 4, 0);
  for (let y = 30; y < 60; y++) for (let x = 0; x < 100; x++) {
    const o = 4 * (y * 100 + x), v = 255 - Math.round((255 - img.rgba[o]) * 0.3);
    img.rgba[o] = img.rgba[o + 1] = img.rgba[o + 2] = v;
  }
  const r = trace(img, { faint: 70, smooth: 0.7 });
  const areas = r.loops.map(l => Math.abs(l.area)).sort((a, b) => a - b);
  check('faint line: as wide as a black one of the same width (area within 25 %)',
    areas.length === 2 && areas[1] / areas[0] < 1.25, areas.map(a => (a / 4).toFixed(0)).join(' vs ') + ' px²');
}
{
  // Grey, grainy paper (grey 225 ± 12) with one black disc on it.
  const img = grain(image(120, 90, (x, y) => Math.hypot(x - 60, y - 45) < 12, 4, 0), 12, 5);
  for (let i = 0; i < img.rgba.length; i += 4) {
    const v = Math.round(img.rgba[i] * 225 / 255);
    img.rgba[i] = img.rgba[i + 1] = img.rgba[i + 2] = v;
  }
  const r = trace(img, { faint: 70, smooth: 0.7, specks: 4 });
  check('grey paper: the paper stays paper, the disc is one shape', r.shapes === 1, `${r.shapes}`);
}

// ── Corners: kept when asked for, rounded when not ────────────────────────────
{
  const img = image(100, 100, (x, y) => x >= 30 && x <= 70 && y >= 30 && y <= 70, 4);
  const near = (r) => {
    const ends = parse(r.d).flatMap(s => s.map(c => [c[6], c[7]]));
    return [[30, 30], [70, 30], [70, 70], [30, 70]].map(([cx, cy]) =>
      Math.min(...ends.map(([x, y]) => Math.hypot(x - cx, y - cy))));
  };
  const sharp = near(trace(img, { corners: 70, smooth: 0.3 }));
  check('square: a node within 0.6 px of every corner with corners on', Math.max(...sharp) < 0.6,
    sharp.map(v => v.toFixed(2)).join(', '));
  const soft = trace(img, { corners: 0, smooth: 0.3 });
  check('square: still one closed shape with corners off', soft.shapes === 1, `${soft.shapes}`);
}

// ── Specks are dropped by area, light-on-dark by invert ───────────────────────
{
  const img = image(60, 60, (x, y) => Math.hypot(x - 15, y - 15) < 1.2 || Math.hypot(x - 40, y - 40) < 10);
  check('specks: the dot goes, the disc stays', trace(img, { specks: 20 }).shapes === 1);
  check('specks: both kept at 0', trace(img, { specks: 0 }).shapes === 2);
  const neg = image(60, 60, (x, y) => !(Math.hypot(x - 30, y - 30) < 12));
  check('invert: a white disc on black traces as one shape', trace(neg, { invert: true }).shapes === 1);
}

// ── Saddles: a checkerboard closes every outline ──────────────────────────────
{
  const img = image(64, 64, (x, y) => ((Math.floor(x / 8) + Math.floor(y / 8)) & 1) === 1, 1);
  let ok = true, r;
  try { r = trace(img, { smooth: 0, detail: 1 }); } catch (e) { ok = false; }
  check('checkerboard: every outline closes', ok && r.shapes > 0, ok ? `${r.shapes} shapes` : 'threw');
}

// ── Black lines only: a coloured cartoon ──────────────────────────────────────

const BLACK = Object.assign([0, 0, 0], { black: true });
/* A cartoon: flat fills of every kind with black outlines, a solid black
   disc, a thin black fold line across the red, and a thin dark blue line,
   not black, on the white. Regions name each fill's inside, away from any
   black, for the checks. */
const CARTOON_FILLS = {
  red: { c: [220, 30, 30], inside: (x, y) => x > 18 && x < 62 && y > 18 && y < 62 && Math.abs(x - 40 - 0.25 * (y - 40)) > 3 },
  navy: { c: [20, 30, 90], inside: (x, y) => Math.hypot(x - 105, y - 40) < 17 },
  brown: { c: [70, 40, 20], inside: (x, y) => ((x - 160) / 22) ** 2 + ((y - 40) / 14) ** 2 < 0.7 },
  grey: { c: [128, 128, 128], inside: (x, y) => x > 18 && x < 62 && y > 88 && y < 122 },
  darkgrey: { c: [80, 80, 80], inside: (x, y) => Math.hypot(x - 105, y - 105) < 14 },
};
function cartoonAt(x, y) {
  const ring = (d, r, lw) => d <= r && d >= r - lw;
  // Red square, outlined 3 px, with a fold line 1.2 px wide across it.
  if (x >= 12 && x <= 68 && y >= 12 && y <= 68) {
    if (x < 15 || x > 65 || y < 15 || y > 65) return BLACK;
    if (Math.abs(x - 40 - 0.25 * (y - 40)) < 0.6 && y > 22 && y < 58) return BLACK;
    return CARTOON_FILLS.red.c;
  }
  const dn = Math.hypot(x - 105, y - 40);
  if (ring(dn, 24, 2.5)) return BLACK;
  if (dn < 21.5) return CARTOON_FILLS.navy.c;
  const de = Math.hypot((x - 160) / 28, (y - 40) / 18);
  if (de <= 1 && de >= 1 - 2.5 / 18) return BLACK;
  if (de < 1) return CARTOON_FILLS.brown.c;
  if (x >= 12 && x <= 68 && y >= 82 && y <= 128) {
    if (x < 15 || x > 65 || y < 85 || y > 125) return BLACK;
    return CARTOON_FILLS.grey.c;
  }
  const dg = Math.hypot(x - 105, y - 105);
  if (ring(dg, 20, 2.5)) return BLACK;
  if (dg < 17.5) return CARTOON_FILLS.darkgrey.c;
  if (Math.hypot(x - 160, y - 105) < 8) return BLACK;                   // a solid black disc
  if (x > 140 && x < 185 && Math.abs(y - 125 - 0.1 * (x - 160)) < 1) return [20, 30, 110]; // dark blue line
  return [255, 255, 255];
}
{
  const LINEART = { detail: 2, smooth: 0.7, faint: 70, threshold: 0.55 };
  const score = (img, F) => {
    const { width: w, height: h } = img;
    let tp = 0, fp = 0, fn = 0;
    const inside = {};
    for (const k of Object.keys(CARTOON_FILLS)) inside[k] = [0, 0];
    let blue = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const gx = Math.round((x + 0.5) * F.sx - 0.5) + 1, gy = Math.round((y + 0.5) * F.sy - 0.5) + 1;
      const ink = F.P[gy * F.GW + gx] > LINEART.threshold, tr = img.truth[y * w + x] > 0.5;
      if (ink && tr) tp++; else if (ink) fp++; else if (tr) fn++;
      for (const [k, f] of Object.entries(CARTOON_FILLS)) if (f.inside(x + 0.5, y + 0.5)) { inside[k][1]++; if (ink) inside[k][0]++; }
      if (ink && x > 142 && x < 183 && Math.abs(y + 0.5 - 125 - 0.1 * (x + 0.5 - 160)) < 1.5) blue++;
    }
    return { iou: tp / (tp + fp + fn), inside, blue };
  };
  for (const [label, img] of [['clean', colourImage(200, 140, cartoonAt)], ['JPEG colour', chromaBleed(colourImage(200, 140, cartoonAt))]]) {
    const dark = score(img, V.buildField(img, LINEART, 10e6));
    const black = score(img, V.buildField(img, Object.assign({ black: true }, LINEART), 10e6));
    if (label === 'clean') {
      check('cartoon: traced by darkness, the dark fills come out as solid ink', dark.inside.navy[0] / dark.inside.navy[1] > 0.9 &&
        dark.inside.brown[0] / dark.inside.brown[1] > 0.9, `navy ${dark.inside.navy[0]}/${dark.inside.navy[1]}, brown ${dark.inside.brown[0]}/${dark.inside.brown[1]}`);
    }
    const filled = Object.entries(black.inside).filter(([, v]) => v[0] > 0).map(([k, v]) => `${k} ${v[0]}/${v[1]}`);
    check(`cartoon, ${label}: black lines only leaves every fill as paper (red, navy, brown, grey, dark grey)`, !filled.length, filled.join(', ') || 'none inked');
    check(`cartoon, ${label}: black lines only traces the black lines (overlap over 0.8)`, black.iou > 0.8, black.iou.toFixed(3));
    check(`cartoon, ${label}: a dark blue line on white is not black`, black.blue === 0, `${black.blue} px inked`);
  }
  // The fold line, 1.2 px wide on red, comes out unbroken; the black disc keeps its size.
  const img = chromaBleed(colourImage(200, 140, cartoonAt));
  const q = Object.assign({ black: true }, LINEART);
  const F = V.buildField(img, q, 10e6);
  let gaps = 0;
  for (let y = 24; y <= 56; y += 0.5) {
    const x = 40 + 0.25 * (y - 40);
    if (!(F.P[Math.round(y * F.sy + 0.5) * F.GW + Math.round(x * F.sx + 0.5)] > q.threshold)) gaps++;
  }
  check('cartoon: a thin black fold line across a colour comes out unbroken', gaps === 0, `${gaps} gaps`);
  const loops = V.traceContours(F.P, F.GW, F.GH, q.threshold);
  const disc = loops.map(l => l.pts).filter(p => Math.abs(p[0] - (160 * F.sx + 0.5)) < 12 * F.sx && Math.abs(p[1] - (97 * F.sy + 0.5)) < 4 * F.sy);
  const area = loops.filter(l => Math.abs(l.pts[0] - (160 * F.sx + 0.5)) < 12 * F.sx && Math.abs(l.pts[1] - (97 * F.sy + 0.5)) < 4 * F.sy)
    .reduce((s, l) => s + Math.abs(l.area), 0) / (F.sx * F.sy);
  // Its edge is measured against the white just outside it, so it is cut
  // where it is half black; against the floor, it came out 6.5 % small.
  check('cartoon: a solid black disc keeps its area (within 5 %)', disc.length === 1 && Math.abs(area / (Math.PI * 64) - 1) < 0.05,
    `${area.toFixed(0)} px² against ${(Math.PI * 64).toFixed(0)}`);
  // Lines that cross on a colour, so close together that little of it is clear
  // of them, as a JPEG keeps them: whole, at the crossings too. And a line
  // in a colour, which has smeared it over the white beside it, is still let go.
  const grid = colourImage(120, 60, (x, y) => ((x + 4) % 12 < 2 || (y + 6) % 12 < 2) ? BLACK : x < 60 ? [217, 65, 43] : [47, 111, 208]);
  for (const quality of [90, 75, 50]) {
    const G = V.buildField(jpeg(grid, quality, false), q, 10e6);
    let open = 0, n = 0;
    for (let y = 7; y < 54; y += 0.5) for (let x = 9; x < 110; x += 0.5) {
      if ((x + 4) % 12 !== 1 && (y + 6) % 12 !== 1) continue;
      n++;
      if (!(G.P[Math.round(y * G.sy + 0.5) * G.GW + Math.round(x * G.sx + 0.5)] > q.threshold)) open++;
    }
    check(`cartoon, JPEG of quality ${quality}: black lines that cross on red and on blue come out unbroken`, n > 500 && !open, `open at ${open} of ${n} places`);
  }
  // The fill a line is measured against is what is as bright as it is round
  // about, which a darker band beside it is not, and no line itself.
  const bands = [[[125, 15, 155], [65, 200, 15], 15, 20, 1.3, 1, 45], [[37, 75, 80], [255, 255, 255], 20, 15, 1.1, 0.3, 90]].map(([a, b, across, down, lw, slant, quality]) => {
    const im = colourImage(96, 72, (x, y) => (x + slant * y) % across > across / 2 - lw / 2 && (x + slant * y) % across < across / 2 + lw / 2 || Math.abs(y % down - down / 2) < lw / 2 ? BLACK : Math.floor((y + slant * x) / 10) % 2 ? a : b);
    const f = V.blackOf(jpeg(im, quality).rgba, 96, 72);
    let open = 0, n = 0;
    for (let y = 3; y < 69; y++) for (let x = 3; x < 93; x++) if (im.truth[y * 96 + x] >= 0.99) { n++; if (!(f[y * 96 + x] > 0.5)) open++; }
    return open / n;
  });
  check('cartoon, JPEG: thin black lines over bands of two colours, and of one on white, are black (over 0.95 of them)', bands.every(v => v < 0.05), bands.map(v => (1 - v).toFixed(3)).join(', '));
  // And bands of a dark colour as narrow as a line may be.
  const narrow = [[[20, 90, 120], 6], [[120, 30, 40], 8], [[30, 100, 50], 7], [[90, 40, 130], 8]].map(([a, wide]) => {
    const im = colourImage(96, 72, (x, y) => (Math.abs((x + 0.2 * y) % 24 - 12) < 1 ? BLACK : y % (wide + 12) < wide ? a : [255, 255, 255]));
    const f = V.blackOf(jpeg(im, 75, false).rgba, 96, 72);
    let open = 0, n = 0, none = 0, all = 0;
    for (let y = 3; y < 69; y++) for (let x = 3; x < 93; x++) {
      const i = y * 96 + x, off = Math.abs((x + 0.5 + 0.2 * (y + 0.5)) % 24 - 12);
      if (im.truth[i] >= 0.99) { n++; if (!(f[i] > 0.5)) open++; } else if (off > 3) { all++; if (f[i] > 0.5) none++; }
    }
    return [open / n, none / all];
  });
  check('cartoon, JPEG: black lines over bands 6 to 8 px wide are black (over 0.97 of them), and the bands are not', narrow.every(([a, b]) => a < 0.03 && b < 0.01), narrow.map(v => v.map(u => u.toFixed(3)).join(' ')).join(', '));
  const pens = colourImage(120, 60, (x, y) => Math.abs(y - 12) < 1 ? [26, 63, 174] : Math.abs(y - 30) < 1.5 ? [20, 105, 44] : Math.abs(y - 48) < 2 ? [179, 32, 42] : [255, 255, 255]);
  const pen = trace(jpeg(pens, 75, false), q).shapes;
  check('cartoon, JPEG of quality 75: lines in blue, green and red on white are not black', pen === 0, `${pen} outlines`);
  // Solid black that a JPEG has smeared a colour into, its grey as it was: no
  // hole. A dark blue as dark in grey is no black, though.
  const blot = colourImage(60, 60, (x, y) => Math.hypot(x - 30, y - 30) < 20 ? [20, 20, 20] : [255, 210, 31]);
  for (let y = 26; y < 31; y++) for (let x = 24; x < 29; x++) blot.rgba.set([44, 12, 0], 4 * (y * 60 + x));
  check('cartoon: solid black with a colour smeared into it has no hole', trace(blot, q).shapes === 1, `${trace(blot, q).shapes} outlines`);
  const dusk = colourImage(60, 60, (x, y) => Math.hypot(x - 30, y - 30) < 20 ? [10, 10, 110] : [255, 255, 255]);
  check('cartoon: a wide dark blue, as dark as black in grey, is not black', trace(dusk, q).shapes === 0, `${trace(dusk, q).shapes} outlines`);
  // A felt pen's black is no darker than this in a photograph, and its lines
  // are wide. What is a little lighter, or as dark in a colour, is not black.
  const PEN = Object.assign([58, 57, 62], { black: true }), PAPER = [246, 243, 236];
  const pens2 = colourImage(260, 150, (x, y) => (Math.abs(Math.hypot(x - 90, y - 75) - 50) < 7 || Math.abs(y - 75 - 0.3 * (x - 90)) < 7 || Math.abs(x - 170) < 11 ? PEN
    : Math.hypot(x - 90, y - 75) < 50 ? [250, 205, 50] : x > 200 && y < 40 ? [118, 118, 120] : x > 200 && y > 112 ? [28, 31, 78] : x > 200 && y > 50 && y < 100 ? [78, 43, 29] : PAPER), 2);
  const overlap = (img, F) => {
    let both = 0, either = 0, other = 0;
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
      const ink = F.P[(Math.round((y + 0.5) * F.sy - 0.5) + 1) * F.GW + Math.round((x + 0.5) * F.sx - 0.5) + 1] > q.threshold, tr = img.truth[y * img.width + x] > 0.5;
      if (ink && tr) both++;
      if (ink || tr) either++;
      if (ink && x > 203 && Math.abs(y - 75 - 0.3 * (x - 90)) > 12) other++;
    }
    return { share: both / either, other };
  };
  const r2 = rng(5), grainy = { width: pens2.width, height: pens2.height, rgba: pens2.rgba.map((v, i) => (i % 4 === 3 ? v : v + 12 * r2() - 6)) };
  const got = [pens2, jpeg(pens2, 80, false), grainy].map(im => overlap(Object.assign(im, { truth: pens2.truth }), V.buildField(im, q, 10e6)));
  check('felt pen, clean, as a JPEG and grainy: lines 14 and 22 px wide are solid, though no darker than a quarter of white (overlap over 0.95)', got.every(o => o.share > 0.95), got.map(o => o.share.toFixed(3)).join(', '));
  check('felt pen: a dark grey, a dark blue and a brown beside them are not black', got.every(o => o.other < 5), got.map(o => o.other + ' px inked').join(', '));
  // Nor is a wide area for a speck that is as dark.
  const speck = colourImage(700, 500, (x, y) => (Math.hypot(x - 60, y - 60) < 2.6 ? [56, 56, 56] : x > 200 && x < 600 && y > 100 && y < 400 ? [68, 68, 70] : [255, 255, 255]), 1);
  check('felt pen: a speck does not say what the black of a picture is', trace(speck, Object.assign({}, q, { detail: 1, specks: 4 })).shapes === 1, `${trace(speck, Object.assign({}, q, { detail: 1, specks: 4 })).shapes} outlines`);
  // As wide on the paper, in a photograph of 3000 pixels: a line still.
  const large = colourImage(3000, 90, (x, y) => (Math.abs(y - 45 - 8 * Math.sin(x / 200)) < 9 ? Object.assign([75, 75, 80], { black: true }) : PAPER), 1);
  const wide = overlap(large, V.buildField(large, Object.assign({}, q, { detail: 1 }), 10e6)).share;
  check('felt pen: what is wide goes by the size of the picture', wide > 0.95, wide.toFixed(3));
  // Transparency is paper, in this mode too.
  const clear = image(40, 40, (x, y) => Math.hypot(x - 20, y - 20) < 8);
  for (let i = 0; i < clear.rgba.length; i += 4) if (clear.rgba[i] > 128) clear.rgba[i + 3] = 0;
  check('black lines only: a transparent background is paper', trace(clear, { black: true }).shapes === 1);
}

// ── Pieces: an outline and its holes are one piece ────────────────────────────
{
  // A ring, a disc in its hole, and a dot apart.
  const img = image(100, 100, (x, y) => {
    const d = Math.hypot(x - 45, y - 45);
    return (d >= 25 && d <= 33) || d <= 10 || Math.hypot(x - 88, y - 88) < 4;
  });
  const r = trace(img, {});
  const T = V.labelInk(r.F.P, r.F.GW, r.F.GH, BASE.threshold);
  const labs = r.loops.map(l => T.labels[l.ink]);
  check('pieces: three, for four outlines', T.count === 3 && r.loops.length === 4, `${T.count} pieces, ${r.loops.length} outlines`);
  const byArea = r.loops.map((l, i) => [Math.abs(l.area), labs[i], Math.sign(l.area)]).sort((a, b) => b[0] - a[0]);
  check('pieces: the ring\'s outline and its hole are one piece, the disc in the hole another',
    byArea[0][1] === byArea[1][1] && byArea[0][2] === -byArea[1][2] && byArea[2][1] !== byArea[0][1], JSON.stringify(labs));
  const seedInk = [1, 2, 3].every(k => r.F.P[T.seed[k]] > BASE.threshold && T.labels[T.seed[k]] === k);
  check('pieces: each seed is ink of its own piece', seedInk);
  // Saddles: the pieces join where the outlines do.
  const cb = image(64, 64, (x, y) => ((Math.floor(x / 8) + Math.floor(y / 8)) & 1) === 1, 1);
  const rc = trace(cb, { smooth: 0, detail: 1 });
  const Tc = V.labelInk(rc.F.P, rc.F.GW, rc.F.GH, BASE.threshold);
  const outer = new Map();
  for (const l of rc.loops) if (l.area < 0) outer.set(Tc.labels[l.ink], (outer.get(Tc.labels[l.ink]) || 0) + 1);
  check('pieces: on a checkerboard, every piece has one outer outline', outer.size === Tc.count && [...outer.values()].every(v => v === 1),
    `${Tc.count} pieces, ${outer.size} with an outer outline`);
  // Below half, every corner where four squares meet joins the black ones:
  // one piece, the white squares its holes.
  const loops4 = V.traceContours(rc.F.P, rc.F.GW, rc.F.GH, 0.4);
  const T4 = V.labelInk(rc.F.P, rc.F.GW, rc.F.GH, 0.4);
  const outer4 = loops4.filter(l => l.area < 0).length;
  check('pieces: joined at the corners, a checkerboard is one piece with one outer outline',
    T4.count === 1 && outer4 === 1 && loops4.every(l => T4.labels[l.ink] === 1), `${T4.count} pieces, ${outer4} outer outlines, ${loops4.length} in all`);
}

// ── How wide the lines are ─────────────────────────────────────────────────────
{
  // Lines at five angles and a ring, all as wide; with them two black areas
  // and dust, which have no say in it.
  const segs = [[20, 30, 180, 30], [20, 60, 170, 105], [30, 120, 150, 240], [230, 20, 262, 180], [285, 20, 285, 200]];
  const off = (x, y, [a, b, c, d]) => { const u = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))); return Math.hypot(x - a - u * (c - a), y - b - u * (d - b)); };
  const wide = (w, areas) => {
    const img = image(400, 300, (x, y) => segs.some(s => off(x, y, s) <= w / 2) || Math.abs(Math.hypot(x - 210, y - 235) - 40) <= w / 2 ||
      (areas && (Math.hypot(x - 345, y - 70) <= 45 || (x > 270 && x < 390 && y > 215 && y < 285))) || (areas && x < 200 && y > 250 && x % 20 < 1 && y % 10 < 1), 6);
    const posts = [], run = V.makeRunner(m => posts.push(m));
    run({ type: 'source', width: 400, height: 300, buffer: img.rgba.slice().buffer });
    run({ type: 'run', id: 1, maxWork: 10e6, params: Object.assign({}, BASE, { detail: 2 }) });
    return posts.find(m => m.type === 'result').stroke;
  };
  const got = [2, 3.5, 6].map(w => [w, wide(w, false), wide(w, true)]);
  check('width: of the drawing\'s lines, whichever way they run, within 5 %', got.every(([w, a]) => Math.abs(a / w - 1) < 0.05), got.map(([w, a]) => `${w}: ${a.toFixed(2)}`).join(', '));
  // A short line among large black areas, and one among a scan's dust: more of
  // the picture's rows cross those than the line.
  const width = (at) => { const im = image(400, 300, at, 4), posts = [], run = V.makeRunner(m => posts.push(m)); run({ type: 'source', width: 400, height: 300, buffer: im.rgba.slice().buffer }); run({ type: 'run', id: 1, maxWork: 10e6, params: Object.assign({}, BASE, { detail: 2 }) }); return posts.find(m => m.type === 'result').stroke; };
  const blobs = width((x, y) => [[70, 80], [200, 80], [330, 80], [70, 220]].some(([u, v]) => Math.hypot(x - u, y - v) <= 55) || Math.abs(y - 230) <= 1.75 && x > 180 && x < 330);
  const dusty = width((x, y) => Math.abs(Math.hypot(x - 200, y - 150) - 60) <= 1.75 || Math.hypot(x - 200, y - 150) > 70 && x % 6 < 1.2 && y % 6 < 1.2);
  check('width: a short line among large black areas, and one among dust, is as wide as it is (within 8 %)', [blobs, dusty].every(v => Math.abs(v / 3.5 - 1) < 0.08), `${blobs.toFixed(2)}, ${dusty.toFixed(2)} for 3.5`);
  check('width: black areas and dust beside them make no difference, within 5 %', got.every(([w, , b]) => Math.abs(b / w - 1) < 0.05), got.map(([w, , b]) => `${w}: ${b.toFixed(2)}`).join(', '));
}

// ── The runner: removing pieces, erasing and drawing ──────────────────────────
{
  const posts = [];
  const run = V.makeRunner((m) => posts.push(m));
  // A ring with a disc in its hole, a bar, and a dot.
  const img = image(120, 100, (x, y) => {
    const d = Math.hypot(x - 40, y - 45);
    return (d >= 22 && d <= 30) || d <= 9 || (x >= 80 && x <= 112 && y >= 40 && y <= 50) || Math.hypot(x - 100, y - 85) < 3;
  });
  run({ type: 'source', width: img.width, height: img.height, buffer: img.rgba.slice().buffer });
  const params = (extra) => Object.assign({}, BASE, { specks: 0 }, extra);
  const go = (extra, id) => {
    posts.length = 0;
    run({ type: 'run', id, maxWork: 10e6, params: params(extra) });
    return { res: posts.find(m => m.type === 'result'), stages: posts.filter(m => m.type === 'progress').map(m => m.stage) };
  };
  const first = go({}, 1).res;
  check('runner: four pieces, each with its slice of the path, box and seed',
    first.n === 4 && first.cuts.length === 5 && first.cuts[4] === first.d.length && first.boxes.length === 16 && first.seeds.length === 8, `${first.n} pieces`);
  const pieceOf = (res, x, y) => {
    for (let k = 0; k < res.n; k++) {
      const b = res.boxes.subarray(4 * k, 4 * k + 4);
      if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) return k;
    }
    return -1;
  };
  // The ring's piece: the largest box.
  let ring = 0;
  for (let k = 1; k < first.n; k++) if (first.boxes[4 * k + 2] - first.boxes[4 * k] > first.boxes[4 * ring + 2] - first.boxes[4 * ring]) ring = k;
  const ringD = first.d.slice(first.cuts[ring], first.cuts[ring + 1]);
  check('runner: a piece\'s path is its outline and its hole', (ringD.match(/M/g) || []).length === 2, ringD.slice(0, 40) + '…');
  const seed = [first.seeds[2 * ring], first.seeds[2 * ring + 1]];
  const removed = go({ ops: [{ id: 1, remove: seed }] }, 2);
  check('runner: removing by the seed takes the ring, hole and all, and leaves the disc in it', removed.res.n === 3 &&
    removed.res.removed === 1 && !removed.res.d.includes(ringD) && pieceOf(removed.res, 40, 45) >= 0, `${removed.res.n} pieces`);
  check('runner: removing a piece only puts the drawing together again', removed.stages.join() === 'Fitting curves', removed.stages.join(', '));
  const nearEdge = go({ ops: [{ id: 2, remove: [40 + 22.4, 45] }] }, 3).res;
  check('runner: a point at the edge of the ink finds the piece too', nearEdge.n === 3 && nearEdge.removed === 1, `${nearEdge.n} pieces`);
  check('runner: a point on the paper removes nothing', go({ ops: [{ id: 3, remove: [60, 10] }] }, 4).res.n === 4);
  const thinner = go({ ops: [{ id: 1, remove: seed }], threshold: 0.8 }, 5).res;
  check('runner: the removed piece stays removed with thinner lines', thinner.n === 3 && thinner.removed === 1, `${thinner.n} pieces`);
  // Erase a band across the bar: it falls in two, cut where the stroke ran.
  const before = go({}, 6).res;
  const keep = before.d.slice(before.cuts[pieceOf(before, 40, 45)], before.cuts[pieceOf(before, 40, 45) + 1]);
  const band = { id: 4, erase: { r: 3, pts: [96, 30, 96, 60] } };
  const cut = go({ ops: [band] }, 7);
  const bars = [];
  for (let k = 0; k < cut.res.n; k++) if (cut.res.boxes[4 * k + 1] >= 38 && cut.res.boxes[4 * k + 3] <= 52) bars.push(cut.res.boxes.slice(4 * k, 4 * k + 4));
  bars.sort((a, b) => a[0] - b[0]);
  check('runner: erasing across the bar cuts it in two', cut.res.n === 5 && bars.length === 2, `${cut.res.n} pieces`);
  check('runner: the cut follows the stroke (edges within 0.5 px of 93 and 99)', bars.length === 2 &&
    Math.abs(bars[0][2] - 93) < 0.5 && Math.abs(bars[1][0] - 99) < 0.5, bars.map(b => `${b[0].toFixed(2)}..${b[2].toFixed(2)}`).join(', '));
  check('runner: an outline the stroke did not touch keeps its curves exactly', cut.res.d.includes(keep));
  const back = go({}, 8).res;
  check('runner: no strokes, the bar whole again', back.n === 4 && back.d === before.d);
  // The order of the edits. The ring is taken out and a stroke then goes
  // through the point it is found by: it must not come back for that. And a
  // line drawn where it was is no part of it.
  const through = go({ ops: [{ id: 1, remove: seed }, { id: 5, erase: { r: 2, pts: [seed[0], seed[1]] } }] }, 20).res;
  check('runner: a piece taken out stays out when its place is erased after', through.n === 3 && pieceOf(through, 40, 20) < 0, `${through.n} pieces`);
  const line = { id: 6, draw: { r: 2, pts: [40, 5, 40, 85] } };
  const after = go({ ops: [{ id: 1, remove: seed }, line] }, 21).res;
  check('runner: a line drawn over the place of a piece taken out is there, and the piece is not',
    after.n === 3 && after.boxes[4 * pieceOf(after, 40, 7) + 1] < 3.5 && !inside(after.d, 16, 45) && inside(after.d, 40, 20), `${after.n} pieces`);
  const under = go({ ops: [line, { id: 7, remove: seed }] }, 22).res;
  check('runner: drawn before, the line joins the ring and goes out with it', under.n === 2 && !inside(under.d, 40, 20), `${under.n} pieces`);
  // Drawing: as wide as the stroke, at both ends round, and joined to what it
  // touches.
  const drawn = go({ ops: [{ id: 8, draw: { r: 3, pts: [10, 90, 60, 90] } }] }, 23).res;
  const dk = pieceOf(drawn, 12, 90), dp = samples(parse(drawn.d.slice(drawn.cuts[dk], drawn.cuts[dk + 1])), 32);
  const db = [Math.min(...dp.map(q => q[0])), Math.min(...dp.map(q => q[1])), Math.max(...dp.map(q => q[0])), Math.max(...dp.map(q => q[1]))];
  check('runner: a drawn stroke is a piece as wide as its brush (within 0.3 px)', drawn.n === 5 && Math.abs(db[0] - 7) < 0.3 && Math.abs(db[1] - 87) < 0.3 &&
    Math.abs(db[2] - 63) < 0.3 && Math.abs(db[3] - 93) < 0.3, db.map(v => v.toFixed(2)).join(' '));
  const over = go({ ops: [{ id: 13, draw: { r: 2, pts: [36, 45, 44, 45] } }] }, 25).res;
  check('runner: a stroke drawn within a black area changes nothing', over.d === first.d);
  const mended = go({ ops: [band, { id: 9, draw: { r: 5, pts: [90, 45, 102, 45] } }] }, 24).res;
  check('runner: a gap that is drawn over is one piece again', mended.n === 4 && pieceOf(mended, 85, 45) === pieceOf(mended, 108, 45), `${mended.n} pieces`);
  // Edits added one at a time come out as all at once, and one taken back as
  // if it had never been.
  const all = [band, { id: 1, remove: seed }, line, { id: 10, remove: [100, 85] }, { id: 11, erase: { r: 4, pts: [40, 60] } }];
  const steps = [];
  for (let i = 0; i <= all.length; i++) steps.push(go({ ops: all.slice(0, i) }, 30 + i).res.d);
  const fresh = V.makeRunner((m) => { if (m.type === 'result') steps.push(m.d); });
  fresh({ type: 'source', width: img.width, height: img.height, buffer: img.rgba.slice().buffer });
  fresh({ type: 'run', id: 1, maxWork: 10e6, params: params({ ops: all }) });
  check('runner: edits made one by one and all at once give the same drawing', steps[all.length + 1] === steps[all.length] && new Set(steps.slice(0, -1)).size === all.length + 1);
  check('runner: an edit taken back leaves the drawing as before it', go({ ops: all.slice(0, 3) }, 40).res.d === steps[3] && go({}, 41).res.d === steps[0]);
  const tidy = go({ ops: all }, 42).stages, more = go({ ops: all.concat([{ id: 12, remove: [40, 30] }]) }, 43).stages;
  check('runner: a piece taken out after strokes only puts the drawing together again', tidy.includes('Tracing outlines') && more.join() === 'Fitting curves', more.join(', '));
  const loose = go({ tolerance: 2 }, 9).res;
  check('runner: a looser curve fit refits every outline', loose.curves < back.curves && !loose.d.includes(keep), `${loose.curves} curves against ${back.curves}`);
}
{
  // A slanted stroke across a square's corner: the cut is as straight as
  // the stroke's edge, not stepped by the samples (a hard-edged eraser was
  // 0.5 px off, in 71 curves).
  const posts = [], run = V.makeRunner((m) => posts.push(m));
  const img = image(100, 100, (x, y) => x >= 20 && x <= 80 && y >= 20 && y <= 80);
  run({ type: 'source', width: 100, height: 100, buffer: img.rgba.slice().buffer });
  const R = 4, x0 = 0, y0 = 70, x1 = 100, y1 = 70 - 100 * Math.tan(25 * Math.PI / 180);
  run({ type: 'run', id: 1, maxWork: 10e6, params: Object.assign({}, BASE, { ops: [{ id: 1, erase: { r: R, pts: [x0, y0, x1, y1] } }] }) });
  const res = posts.find(m => m.type === 'result');
  const nx = y0 - y1, ny = x1 - x0, nl = Math.hypot(nx, ny);
  let worst = 0, n = 0;
  for (const [px, py] of samples(parse(res.d), 32)) {
    if (px < 26 || px > 74 || py < 26 || py > 74) continue;
    const dist = Math.abs((px - x0) * nx + (py - y0) * ny) / nl;
    if (dist < R + 2) { n++; worst = Math.max(worst, Math.abs(dist - R)); }
  }
  check('erasing: a slanted cut follows the stroke\'s edge (within 0.3 px) in few curves', res.n === 2 && n > 50 && worst < 0.3 && res.curves < 40,
    `${res.n} pieces, ${worst.toFixed(3)} px off, ${res.curves} curves`);
}

// ── The whole picture: the fill matches the drawing, and in good time ─────────
{
  const img = doodle(1080, 810, 160, 1.6, 7);
  // By the processor's own clock: on a busy computer the wall's says little.
  const t0 = process.cpuUsage();
  // The line-art preset's settings (line weight 45 %).
  const r = trace(img, { detail: 3, smooth: 0.7, faint: 70, threshold: 0.55, specks: 4, tolerance: 0.5, corners: 15 });
  const used = process.cpuUsage(t0), ms = (used.user + used.system) / 1000;
  const ink = rasterise(r.d, 1080, 810);
  // The drawing's own ink: pixels at least half covered.
  let both = 0, either = 0;
  for (let i = 0; i < ink.length; i++) {
    const src = (255 - img.rgba[4 * i]) / 255 > 0.5 ? 1 : 0;
    if (src && ink[i]) both++;
    if (src || ink[i]) either++;
  }
  const iou = both / either;
  check('doodle: filled area matches the drawing (overlap over 0.84)', iou > 0.84, iou.toFixed(3));
  check('doodle: 1080 × 810 at 3× detail in under 15 s of work', ms < 15000, `${(ms / 1000).toFixed(1)} s, ${r.shapes} shapes, ${r.curves} curves, ${(r.d.length / 1024).toFixed(0)} kB`);
}

console.log(`\n${checks - failures.length}/${checks} checks passed`);
if (failures.length) { console.log('Failed:\n  ' + failures.join('\n  ')); process.exit(1); }

#!/usr/bin/env node
/* Places in the order of all differences of two levels, outside the browser:
   the shifts and limits of the rank comparisons (differencesAt in
   smui/js/smui-differences.mjs) against every difference, sorted.

       node smui/tests/test-differences.js

   Exit status 0 when every check passes. */
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');

let bad = 0, n = 0;
function check(what, got, want) {
  n++;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a !== b) { bad++; console.log(`FAIL  ${what}: ${a} (expected ${b})`); } else console.log(`ok    ${what}`);
}

let seed = 1;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const int = (k) => Math.floor(k * rnd());

const KINDS = {
  'normal': gauss,
  'rounded to 0.1': () => Math.round(10 * gauss()) / 10,
  'rounded to 0.01': () => Math.round(100 * gauss()) / 100,
  'five answers': () => 1 + int(5),
  'yes and no': () => int(2),
  'six zeros in ten': () => (rnd() < 0.6 ? 0 : -Math.log(1 - rnd())),
  'heavy tails': () => Math.tan(Math.PI * (rnd() - 0.5)),
  'over 20 powers of ten': () => Math.exp(8 * gauss()),
  'two humps far apart': () => gauss() + 1000 * int(2),
  'all equal': () => 0.3,
  'one apart from all others': (i) => (i ? 1 : 1e9),
  'evenly spaced': (i) => i / 64,
  'far from zero': () => 1e8 + Math.round(100 * gauss()) / 100,
  'quarters beside 2 to the power 54': () => (rnd() < 0.4 ? 2 ** 54 + 4 * int(50) : int(200) / 4),
  'the least numbers there are': () => int(40) * Number.MIN_VALUE,
  'the greatest': () => 4e307 * (2 * rnd() - 1),
  'three in ten as far off as can be': () => (rnd() < 0.3 ? -4e307 : gauss()),
};

(async () => {
  const { differencesAt, work } = await import(pathToFileURL(path.join(__dirname, '..', 'js', 'smui-differences.mjs')).href);

  /* The pairs of a list of levels, at the places that the limits at 95 % have (or another normal quantile than 1.96), or at any four. */
  function at(levels, pairs, any = false, quantile = 1.96) {
    const size = Int32Array.from(levels, (x) => x.length), start = Int32Array.from(size);
    for (let g = 0, s = 0; g < size.length; g++) { start[g] = s; s += size[g]; }
    const y = new Float64Array(size.reduce((s, v) => s + v, 0)), places = new Float64Array(4 * pairs.length), out = new Float64Array(4 * pairs.length);
    levels.forEach((x, g) => y.set(x, start[g]));
    pairs.forEach(([i, j], r) => {
      const a = size[i], b = size[j], m = a * b, c = Math.max(1, Math.floor(m / 2 - quantile * Math.sqrt(m * (a + b + 1) / 12)));
      const four = any ? [int(m), int(m), int(m), int(3) ? int(m) : int(2) * (m - 1)].sort((p, q) => p - q) : [c - 1, Math.floor((m - 1) / 2), Math.floor(m / 2), m - c];
      four.forEach((k, w) => { places[w * pairs.length + r] = k; });
    });
    work.walks = 0;
    const before = process.cpuUsage();
    differencesAt(y, start, size, Int32Array.from(pairs, (p) => p[0]), Int32Array.from(pairs, (p) => p[1]), places, out);
    const took = process.cpuUsage(before);
    return { places, out, walks: work.walks / pairs.length, seconds: (took.user + took.system) / 1e6 };
  }
  const sorted = (make, size) => Float64Array.from({ length: size }, (_, i) => make(i)).sort();
  /* How many of the answers, of one call or of several, are not what stands at the place when all differences are sorted. */
  function unlike(levels, pairs, ...calls) {
    let wrong = 0;
    pairs.forEach(([i, j], r) => {
      const X = levels[i], Z = levels[j], d = new Float64Array(X.length * Z.length);
      for (let q = 0, e = 0; q < Z.length; q++) for (let p = 0; p < X.length; p++) d[e++] = X[p] - Z[q];
      d.sort();
      for (const { places, out } of calls) for (let w = 0; w < 4; w++) if (out[w * pairs.length + r] !== d[places[w * pairs.length + r]]) wrong++;
    });
    return wrong;
  }

  const SIZES = [1, 2, 3, 7, 12, 31, 90, 150, 240, 300, 420, 1100, 5000];
  for (const [kind, make] of Object.entries(KINDS)) {
    const levels = SIZES.map((s) => sorted(make, s)), pairs = [];
    for (let i = 0; i < SIZES.length; i++) for (let j = 0; j < SIZES.length; j++) if (SIZES[i] * SIZES[j] <= 130000) pairs.push([i, j]);
    check(`${kind}: of ${pairs.length} pairs the median and its limits, and any places, are those of every difference`, unlike(levels, pairs, at(levels, pairs), at(levels, pairs, true), at(levels, pairs, true)), 0);
  }

  // the work: how often it goes along two levels of 300, for which there are four places to find
  const few = [];
  for (const [kind, most] of [['normal', 4.3], ['rounded to 0.01', 8], ['five answers', 7], ['six zeros in ten', 7], ['heavy tails', 5], ['over 20 powers of ten', 30], ['two humps far apart', 30]]) {
    const levels = Array.from({ length: 20 }, () => sorted(KINDS[kind], 300)), pairs = [];
    for (let i = 0; i < 20; i++) for (let j = 0; j < i; j++) pairs.push([i, j]);
    const got = at(levels, pairs);
    few.push(`${kind} ${got.walks.toFixed(1)}`);
    check(`${kind}: 190 pairs of 300 and 300 are right, with no more than ${most} walks a pair`, [unlike(levels, pairs, got), got.walks <= most || got.walks], [0, true]);
  }
  console.log(`      (walks a pair: ${few.join(', ')})`);
  {
    // three in four values next to each other and the rest far off, below in one level and above in the other: after
    // thousands of such pairs the guess for a pair of another kind is at no number at all. In that pair every sample of
    // the differences is from the middle of its row, far above the place.
    const near = (far) => sorted((i) => (i < 9 ? far * (1 + rnd()) : 1e-20 * rnd()), 40), levels = [];
    for (let g = 0; g < 60; g++) levels.push(near(-1e290), near(1e290));
    levels.push(sorted(() => 1e15 * gauss(), 3000), sorted(gauss, 128));
    const pairs = [];
    for (let i = 0; i < 120; i += 2) for (let j = 1; j < 120; j += 2) pairs.push([i, j]);
    pairs.push([120, 121]);
    check('a pair after 3600 of quite another shape: all are right', unlike(levels, pairs, at(levels, pairs, false, 17)), 0);
  }
  {
    const levels = [sorted(KINDS['rounded to 0.01'], 2000), sorted(KINDS['rounded to 0.01'], 1900)], got = at(levels, [[0, 1]]);
    check('heaps of differences that are equal but for the last bits: right', unlike(levels, [[0, 1]], got), 0);
    check('  and soon found', got.walks < 60 || got.walks, true);
  }
  {
    const X = sorted(gauss, 60000), Z = sorted((i) => gauss() + 0.1, 50000), { places, out, walks } = at([X, Z], [[0, 1]]);
    const count = (v, upto) => { let c = 0; for (const z of Z) { let l = 0, h = X.length; while (l < h) { const q = (l + h) >> 1, d = X[q] - z; if (d < v || (upto && d === v)) l = q + 1; else h = q; } c += l; } return c; };
    check('three billion differences: as many lie below the median and its limits as should', [0, 1, 2, 3].map((w) => count(out[w], false) <= places[w] && places[w] < count(out[w], true)), [true, true, true, true]);
    check('  found in few walks', walks < 20 || walks, true);
  }
  {
    const levels = [sorted(gauss, 200000), ...Array.from({ length: 400 }, () => sorted(gauss, 5))], pairs = levels.slice(1).map((_, i) => [0, i + 1]), got = at(levels, pairs);
    check('a level of 200,000 with each of 400 levels of 5: right (the first ten looked at)', unlike(levels, pairs.slice(0, 10), { places: got.places.filter((_, k) => k % 400 < 10), out: got.out.filter((_, k) => k % 400 < 10) }), 0);
    check('  and not by going along all of it, which would take seconds', got.seconds < 1 || got.seconds, true);
  }

  console.log(`\n${n - bad} of ${n} checks passed`);
  process.exitCode = bad ? 1 : 0;
})();

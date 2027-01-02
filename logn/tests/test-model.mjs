/* ==========================================================================
   logn/js/logn-model.js, the arithmetic of logn.html

       node logn/tests/test-model.mjs

   Four kinds of check. Against mpmath (40 to 50 digits) and SciPy: μ and σ
   from each kind of pair of metrics, with every lognormal where a pair has
   two or three, the statistics where the spread is small, shares and
   percentiles, the fits to a data set, with values below a limit too, and
   what a fit is judged by. Of itself: any two metrics of a distribution
   made at random give that distribution back, and as many lognormals as a
   search along σ finds. Against the arithmetic as it was written inline in
   logn.html, taken from git (the blob below; skipped if git does not have
   it), over every selection the page offered then. And what the page says
   and does: each message, what a click on a metric does, products of
   distributions, and numbers as the results write them.

   It needs nothing but Node (and git for the comparison).
   ========================================================================== */

import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const file = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const ERF = readFileSync(file('../../resources/js/erf.js'), 'utf8');

/* The model as the page has it: erf.js first, then the numbers and the
   model, as classic scripts sharing one global object. */
const page = vm.createContext({});
vm.runInContext(ERF, page, { filename: 'erf.js' });
for (const name of ['logn-number.js', 'logn-model.js']) vm.runInContext(readFileSync(file(`../js/${name}`), 'utf8'), page, { filename: name });
const M = page.LognModel;

let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks++;
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
}
const off = (got, want) => Math.abs(got - want) / (want === 0 ? 1 : Math.abs(want));
function close(label, got, want, tol = 1e-13) {
  check(label, off(got, want) <= tol, `${got} vs ${want} (relative ${off(got, want).toExponential(1)})`);
}
const same = (label, got, want) => check(label, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
/* An outcome in a line. */
const show = (outcome) => JSON.stringify([(outcome.solutions || []).map((s) => [s.mu, s.sigma]), outcome.error || null, outcome.missing || null]);
/* A seeded generator, so that a failure can be run again. */
const generator = (start) => {
  let seed = start;
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};

/* ---- μ and σ from the metrics, against mpmath ------------------------------ */

/* The stores of a pair: each metric with its value, a percentile as [p, x]. */
const pair = (a, va, b, vb) => {
  const store = (metric, v) => (metric === 'percentile' ? { p: v[0], x: v[1] } : { [M.METRIC_FIELD[metric]]: v });
  return [[a, b], { [`${a}@1`]: store(a, va), [`${b}@2`]: store(b, vb) }];
};
const points = (p1, x1, p2, x2) => [['percentile'], { 'percentile@1': { p: p1, x: x1 }, 'percentile@2': { p: p2, x: x2 } }];
const interval = (min, max, p) => [['minmax'], { 'minmax@1': { min, max, p } }];
const dataSet = (text, method, comma) => [['data'], { 'data@1': { data: text, data_method: method, data_comma: comma } }];

const REF = [
  ['μ, σ', pair('mu', '1', 'sigma', '0.5'), [[1.0, 0.5]]],
  ['μ, mean', pair('mu', '1', 'mean', '4'), [[1.0, 0.8789702624320013]]],
  ['μ, mode', pair('mu', '1', 'mode', '0.5'), [[1.0, 1.3012098910475378]]],
  ['μ, P95', pair('mu', '1', 'percentile', ['95', '10']), [[1.0, 0.7919155064321569]]],
  ['μ, sd', pair('mu', '1', 'SD', '3'), [[1.0, 0.7331022918928707]]],
  ['μ, a very small sd', pair('mu', '1', 'SD', '1e-6'), [[1.0, 3.6787944117140497e-07]]],
  ['μ, gsd', pair('mu', '1', 'GSD', '2'), [[1.0, 0.6931471805599453]]],
  ['μ, CV', pair('mu', '1', 'CV', '0.3'), [[1.0, 0.29356037920852385]]],
  ['μ, a very small CV', pair('mu', '1', 'CV', '1e-7'), [[1.0, 9.999999999999974e-08]]],
  ['μ, CV in percent', pair('mu', '1', 'CV', '30 %'), [[1.0, 0.29356037920852385]]],
  ['μ, error factor', pair('mu', '1', 'error', '3'), [[1.0, 0.6678494156037141]]],
  ['gm, gsd', pair('GM', '3', 'GSD', '2'), [[1.0986122886681098, 0.6931471805599453]]],
  ['mean, sd', pair('mean', '50', 'SD', '20'), [[3.8378130028690096, 0.3852531701599265]]],
  ['mean, a very small sd', pair('mean', '5', 'SD', '1e-6'), [[1.6094379124340805, 1.99999999999998e-07]]],
  ['mean, mode', pair('mean', '5', 'mode', '2'), [[1.3040076684760487, 0.7815756443979709]]],
  ['mean, σ', pair('mean', '5', 'sigma', '0.8'), [[1.2894379124341004, 0.8]]],
  ['mode, CV', pair('mode', '2', 'CV', '0.5'), [[0.9162907318741551, 0.47238072707743883]]],
  ['P95, σ', pair('percentile', ['95', '10'], 'sigma', '0.5'), [[1.4801582795183093, 0.5]]],
  ['two percentiles', points('10', '2', '90', '20'), [[1.8444397270569681, 0.8983583473738542]]],
  ['min/max', interval('1', '100', '95'), [[2.302585092994046, 1.1748099001596677]]],
  ['data, by maximum likelihood', dataSet('2 3 4 6 9 13 20 31 48', 'MLE'), [[2.2258786359245315, 1.0213516643814236]]],
  ['data, with n − 1', dataSet('2 3 4 6 9 13 20 31 48', 'N1'), [[2.225878635924532, 1.083307031790407]]],
  ['data, by moments', dataSet('2 3 4 6 9 13 20 31 48', 'MOM'), [[2.3849543563285334, 0.8129894858745706]]],
  /* one lognormal, two, or three */
  ['mean, a percentile below it', pair('mean', '5', 'percentile', ['95', '4']), [[-4.239422808897588, 3.420193187915469]]],
  ['mean, a percentile above it: two', pair('mean', '5', 'percentile', ['95', '12']), [[1.3864499882375632, 0.667814231948582], [-1.8277235968523917, 2.6218930219543632]]],
  ['mean, a percentile just above it', pair('mean', '5', 'percentile', ['95', '5.0001']), [[1.609437912360179, 1.2159059989492054e-05], [-3.801608996082802, 3.2896950948429557]], 2e-11],
  ['mean, P5', pair('mean', '5', 'percentile', ['5', '1']), [[1.298051655242777, 0.7891593719792264]]],
  ['mode, P95', pair('mode', '2', 'percentile', ['95', '20']), [[1.5095366934022374, 0.9035427565103337]]],
  ['mode, a P5 above it', pair('mode', '2', 'percentile', ['5', '3']), [[4.162230243348731, 1.8625474659156434]]],
  ['mode, a P5 below it: two', pair('mode', '2', 'percentile', ['5', '1.5']), [[0.7327345204256133, 0.19896567509414267], [2.78373914988613, 1.44588795185733]]],
  /* sd with what fixes σ, the mode and a percentile */
  ['sd, σ', pair('SD', '3', 'sigma', '0.5'), [[1.6029580633911258, 0.5]]],
  ['sd, a small σ', pair('SD', '3', 'sigma', '1e-4'), [[10.308952653144292, 1e-4]]],
  ['sd, a large σ', pair('SD', '3', 'sigma', '3'), [[-7.901326002622039, 3]]],
  ['sd, mode', pair('SD', '3', 'mode', '2'), [[1.147672495696496, 0.6741849265124154]]],
  ['a very small sd, mode', pair('SD', '1e-6', 'mode', '2'), [[0.6931471805601953, 4.999999999997812e-07]]],
  ['a very large sd, mode', pair('SD', '1e6', 'mode', '2'), [[7.254682547689532, 2.5615494075128797]]],
  ['sd, P95', pair('SD', '3', 'percentile', ['95', '10']), [[1.2782933366840523, 0.6227251711195652]]],
  ['sd, P5', pair('SD', '3', 'percentile', ['5', '1']), [[1.1242438662789247, 0.6834917392391735]]],
  ['sd, the median as P50', pair('SD', '3', 'percentile', ['50', '1']), [[0, 1.124507376115164]]],
  ['sd, P99.9: three', pair('SD', '1', 'percentile', ['99.9', '9.3715']), [[1.6710289032291457, 0.18336623575411734], [-0.39512338589291157, 0.8519736685992828], [-3.7776182640516414, 1.9465499149894288]], 1e-11],
];
for (const [name, [metrics, values], want, tol = 1e-13] of REF) {
  const outcome = M.resolve(metrics, values, 5), got = outcome.solutions || [];
  check(`${name}: ${want.length === 1 ? 'one lognormal' : `${want.length} lognormals`}`, got.length === want.length, show(outcome));
  if (got.length !== want.length) continue;
  want.forEach(([mu, sigma], i) => {
    /* μ within the tolerance of its own size or of one */
    check(`${name}: μ${want.length > 1 ? ` of number ${i + 1}` : ''}`, Math.abs(got[i].mu - mu) <= tol * Math.max(1, Math.abs(mu)), `${got[i].mu} vs ${mu}`);
    close(`${name}: σ${want.length > 1 ? ` of number ${i + 1}` : ''}`, got[i].sigma, sigma, tol);
  });
  /* the same two the other way round */
  if (metrics.length === 2) {
    const [a, b] = metrics;
    const turned = M.resolve([b, a], { [`${b}@1`]: values[`${b}@2`], [`${a}@2`]: values[`${a}@1`] }, 5);
    same(`${name}: the same with the panels the other way round`, turned.solutions, outcome.solutions);
  }
}
{
  const [metrics, values] = pair('mean', '5', 'percentile', ['95', '12']);
  const chosen = (pick) => { const o = M.resolve(metrics, values, 5, { pick }); return [o.pick, o.stats.sigma > 2]; };
  same('the narrowest where nothing is chosen', chosen(undefined), [0, false]);
  same('the other where it is', chosen(1), [1, true]);
  same('the last where there are fewer than was chosen', chosen(7), [1, true]);
  same('the narrowest for a choice that is none', chosen('x'), [0, false]);
}

/* Any two metrics of a distribution, taken from it, give it back. */
{
  const random = generator(20261222);
  const ALL_PAIRABLE = ['mu', 'mean', 'GM', 'mode', 'percentile', 'sigma', 'SD', 'GSD', 'CV', 'error'];
  const bad = [];
  let n = 0, several = 0;
  for (const a of ALL_PAIRABLE) for (const b of ALL_PAIRABLE) {
    if (a >= b || !M.pairAllowed(a, b)) continue;
    for (let k = 0; k < 400; k++) {
      const mu = (random() - .5) * 20, sigma = Math.exp((random() - .75) * 8);          /* σ from 0.0025 to 7.4 */
      const stats = M.statsFrom(mu, sigma);
      const p = [5, 50, 95, 99.5, 99.99, 0.01][Math.floor(random() * 6)];
      if (p === 50 && [a, b].some((m) => m === 'mu' || m === 'GM')) continue;            /* the median twice */
      const value = (metric) => (metric === 'percentile' ? [String(p), String(M.percentile(mu, sigma, p))] : String(stats[M.STAT_OF_FIELD[M.METRIC_FIELD[metric]]]));
      const outcome = M.resolve(...pair(a, value(a), b, value(b)), 5);
      n++;
      if ((outcome.solutions || []).length > 1) several++;
      /* A pair of numbers near each other fixes a small σ through their
         difference, so what is lost there is their last digits over σ². */
      const tol = 1e-9 + 1e-13 / sigma ** 2;
      if (!(outcome.solutions || []).some((s) => Math.abs(s.sigma - sigma) <= tol * Math.max(1, sigma) && Math.abs(s.mu - mu) <= tol * 60 * Math.max(1, sigma))) {
        bad.push([a, b, p, mu, sigma, show(outcome)]);
      }
    }
  }
  check(`${n} pairs taken from distributions at random give them back`, bad.length === 0, JSON.stringify(bad.slice(0, 3)));
  check('and some of them had more than one', several > 100, String(several));
}

/* As many lognormals as a search along σ finds. */
{
  const random = generator(7);
  const bad = [];
  const counts = {};
  for (let k = 0; k < 6000; k++) {
    const kind = ['mean', 'mode', 'SD'][k % 3], p = [1, 5, 20, 80, 95, 99, 99.9, 99.99][Math.floor(random() * 8)];
    const other = Math.exp((random() - .5) * 2), x = Math.exp((random() - .5) * 8), z = M.zOf(p);
    const f = (s) => {
      const S = s * s, mu = Math.log(x) - z * s;
      const got = kind === 'mean' ? mu + S / 2 : kind === 'mode' ? mu - S : mu + S / 2 + Math.log(Math.expm1(S)) / 2;
      return got - Math.log(other);
    };
    let found = 0, last = f(1e-5);
    for (let u = Math.log(1e-5) + 0.002; u < Math.log(40); u += 0.002) { const v = f(Math.exp(u)); if (v === 0 || v * last < 0) found++; last = v; }
    const outcome = M.resolve(...pair(kind, String(other), 'percentile', [String(p), String(x)]), 5);
    const got = (outcome.solutions || []).length;
    counts[`${kind} ${got}`] = (counts[`${kind} ${got}`] || 0) + 1;
    /* two so close to each other that the search steps over both */
    const near = (outcome.solutions || []).some((s, i, all) => i && s.sigma / all[i - 1].sigma < 1.003);
    if (got !== found && !near) bad.push([kind, other, p, x, got, found]);
  }
  check('as many as a search along σ finds, in 6000 random pairs with a percentile', bad.length === 0, `${bad.length}: ${JSON.stringify(bad.slice(0, 3))}`);
  check('among them none, one, two and three', ['mean 0', 'mean 1', 'mean 2', 'mode 0', 'mode 1', 'mode 2', 'SD 1', 'SD 3'].every((k) => counts[k] > 0), JSON.stringify(counts));
}

/* ---- The statistics --------------------------------------------------------- */

const STATS = {
  mu: 0.7, sigma: 0.9, mean: 3.0192244688065686, median: 2.0137527074704766, mode: 0.8958341352965282,
  variance: 11.375575291152634, sd: 3.3727696765644457, gsd: 2.45960311115695, cv: 1.117098020173911,
  skewness: 4.74532960179723, kurtosis: 57.41075685704604, entropy: 2.0135780175468465,
  error_factor: 4.395142702968958,
};
const stats = M.statsFrom(0.7, 0.9);
for (const [key, want] of Object.entries(STATS)) close(`statsFrom(0.7, 0.9).${key}`, stats[key], want);
check('statsFrom gives nothing else', Object.keys(stats).sort().join() === Object.keys(STATS).sort().join(), Object.keys(stats).join());
/* Where σ² is lost beside one, which gave a CV of 0 at σ = 10⁻⁹. */
for (const [sigma, want] of Object.entries({
  '1e-9': { cv: 1e-9, sd: 2.0137527074704766e-9, variance: 4.0551999668446744e-18, skewness: 3e-9, kurtosis: 1.6e-17 },
  '1e-4': { cv: 0.00010000000025, sd: 0.0002013752722573622, variance: 4.055200027672675e-8, skewness: 0.00030000000175, kurtosis: 1.6000000230000002e-7 },
  0.01: { cv: 0.010000250005208412, sd: 0.020139037450069213, variance: 0.0004055808294152902, skewness: 0.030001750090628672, kurtosis: 0.0016002300236686085 },
})) {
  const got = M.statsFrom(0.7, Number(sigma));
  for (const [key, value] of Object.entries(want)) close(`statsFrom(0.7, ${sigma}).${key}`, got[key], value);
}
for (const [p, want] of [[0.001, 0.04335203148170415], [2.5, 0.345083940383252], [10, 0.6354661791848517], [97.5, 11.751343636394521],
  [5, 0.45823722783674187], [25, 1.0974169869844692], [75, 3.6952225224686304], [95, 8.849564637051788]]) close(`P${p}`, M.percentile(0.7, 0.9, p), want);
/* 99.999 as a double is 7·10⁻¹⁵ off, which is 10⁻¹² of what is above it */
close('P99.999', M.percentile(0.7, 0.9, 99.999), 93.5411750786371, 1e-11);
check('P50 is the median to the last digit', M.percentile(0.7, 0.9, 50) === stats.median);
for (const [x, under, over] of [[0.01, 1.877569046663185e-9, 0.9999999981224309], [1, 0.21835001536137888, 0.7816499846386211], [2.0137527074704766, 0.5, 0.5],
  [10, 0.962515185389926, 0.03748481461007403], [1e6, 1, 2.092246100071048e-48]]) {
  close(`the share below ${x}`, M.below(0.7, 0.9, x), under);
  close(`the share above ${x}`, M.above(0.7, 0.9, x), over, 1e-12);
}
close('the share between 1 and 10', M.between(0.7, 0.9, 1, 10), 0.7441651700285471);
close('far out on the right, where the shares below are both 1', M.between(0.7, 0.9, 1e5, 1e6), 1.4933357322202386e-33, 1e-12);
close('far out on the left', M.between(0.7, 0.9, 1e-6, 1e-5), 3.019511532622966e-42, 1e-12);
same('with no spread all of it is at the median', [M.below(0, 0, 0.9), M.below(0, 0, 1), M.above(0, 0, 0.9), M.above(0, 0, 1)], [0, 1, 1, 0]);
same('nothing lies below 0', [M.below(0.7, 0.9, 0), M.above(0.7, 0.9, 0), M.below(0.7, 0.9, -1)], [0, 1, 0]);

/* A wide one, whose variance no double holds though its sd is held; one so far
   down that it is the variance that is lost; and numbers very far apart. */
close('the sd where the variance is too large', M.statsFrom(0, 19).sd, 6.0298702490003524e156, 1e-12);
same('which is then not shown as a number', Number.isFinite(M.statsFrom(0, 19).variance), false);
close('the CV at σ = 30', M.statsFrom(0, 30).cv, 2.7071782767869983e+195, 1e-12);
close('the sd of a very small one', M.statsFrom(-400, 1).sd, Math.exp(-399.5) * Math.sqrt(Math.expm1(1)), 1e-12);
same('a number too small for a double is none, and no 0', [M.statsFrom(-400, 1).variance, M.statsFrom(-800, 1).median, M.statsFrom(0, 40).mode].map(Number.isNaN), [true, true, true]);
same('without spread the sd and the variance are 0', [M.statsFrom(0, 0).sd, M.statsFrom(0, 0).variance], [0, 0]);
{
  const far = (mean, sd) => M.resolve(...pair('mean', mean, 'SD', sd), 5).stats, wide = Math.sqrt(2 * 200 * Math.LN10);
  close('a mean and an sd 200 powers of ten apart: σ', far('1e-100', '1e100').sigma, wide); close('and μ', far('1e-100', '1e100').mu, -100 * Math.LN10 - wide * wide / 2);
  close('the other way', far('1e100', '1e-100').sigma, 1e-200);
  close('a CV of 1e200', M.resolve(...pair('mean', '1', 'CV', '1e200'), 5).stats.sigma, wide);
}

/* ---- A data set --------------------------------------------------------------- */

const NINE = '48 2 31 3 20 4 13 6 9';
const fitted = M.resolve(...dataSet(NINE), 5);
close('KS distance of the fit, the values in any order', fitted.data && fitted.data.ks, 0.12780413679378516);
close('KS with n − 1', M.resolve(...dataSet(NINE, 'N1'), 5).data.ks, 0.1141693195288912);
check('a fit is by maximum likelihood unless another is chosen', fitted.data && fitted.data.method === 'MLE' && M.resolve(...dataSet(NINE, 'nonsense'), 5).data.method === 'MLE');
close('KS where the foot of a step is the farther', M.ksDistance([10, 11, 12], 0, 1), 0.9893489006583267, 1e-12);
close('A² of the nine', fitted.data.ad.a2, 0.14128565821031103, 1e-11);
close('its p-value', fitted.data.ad.p, 0.9536823902238901, 1e-10);
const SKEW = [5.0325, 0.7709, 1.8544, 2.7842, 3.4633, 0.3707, 7.1384, 0.0631, 1.1661, 0.9834, 0.4957, 0.5005, 0.2449, 0.5462, 4.822, 0.1435, 0.4836, 0.4532,
  1.1045, 0.0728, 0.2618, 0.098, 3.033, 1.3644, 3.8437, 2.0465, 0.2829, 0.4994, 0.1889, 0.0231];
close('A² of thirty', M.andersonDarling(SKEW).a2, 0.2191199258027332, 1e-11);
close('its p-value, in the next branch', M.andersonDarling(SKEW).p, 0.821105065678291, 1e-10);
close('of nine that lie less well', M.andersonDarling([1, 1, 1, 2, 3, 5, 9, 40, 90]).p, 0.1913931198053059, 1e-10);
close('and of eight with one far out', M.andersonDarling([2, 3, 3, 4, 4, 5, 6, 40]).p, 0.01790428433963804, 1e-10);
check('no p-value for seven values', M.andersonDarling([1, 2, 3, 4, 5, 6, 7]) === null);
check('nor where all are the same', M.andersonDarling([3, 3, 3, 3, 3, 3, 3, 3, 3]) === null);
{
  /* The p-value does what a p-value does: of lognormal samples a twentieth
     lie under 0.05 and a tenth under 0.1, whatever μ, σ and the method. */
  const random = generator(31);
  for (const n of [8, 20, 60]) {
    let under5 = 0, under10 = 0;
    for (let k = 0; k < 6000; k++) {
      const values = Array.from({ length: n }, () => Math.exp(1.3 + 0.8 * M.norminv(0, 1, random() || .5)));
      const { p } = M.andersonDarling(values);
      if (p < .05) under5++;
      if (p < .1) under10++;
    }
    check(`p < 0.05 in a twentieth of lognormal samples of ${n}, p < 0.1 in a tenth`, Math.abs(under5 / 6000 - .05) < .01 && Math.abs(under10 / 6000 - .1) < .014, `${under5 / 6000}, ${under10 / 6000}`);
  }
  const uneven = Array.from({ length: 60 }, () => (random() < .5 ? 1 : 100) * Math.exp(.2 * M.norminv(0, 1, random() || .5)));
  check('and next to nothing for values in two heaps', M.andersonDarling(uneven).p < 1e-6, String(M.andersonDarling(uneven).p));
}

/* Values below a limit. */
for (const [name, text, mu, sigma] of [
  ['two under one limit', '0.4 0.9 2.2 1.4 3.1 0.6 <0.3 <0.3', -0.3634064287903593, 1.0713173710561072],
  ['four under three limits', '0.4 0.9 2.2 1.4 3.1 0.6 12 <0.3 <0.5 < 1 <1', -0.2588748073716172, 1.373871385055633],
  ['most of them under the limit', `0.9 1.1 ${'<0.5 '.repeat(8)}`, -1.510314638937661, 1.0226876367649607],
]) {
  const outcome = M.resolve(...dataSet(text, 'MLE'), 5);
  check(`${name}: a fit`, !!outcome.stats, show(outcome));
  if (!outcome.stats) continue;
  close(`${name}: μ`, outcome.stats.mu, mu, 1e-10);
  close(`${name}: σ`, outcome.stats.sigma, sigma, 1e-10);
  check(`${name}: no KS distance and no A²`, outcome.data.ks === undefined && outcome.data.ad === undefined);
}
close('a limit far below everything changes nothing', M.fitBelow([2, 3, 4], [1e-300]).sigma > M.fitData([2, 3, 4], 'MLE').sigma ? 1 : 0, 1);
{
  /* It is the top of the likelihood: a step aside is lower. */
  const random = generator(12), bad = [];
  for (let k = 0; k < 300; k++) {
    const values = Array.from({ length: 3 + Math.floor(random() * 10) }, () => Math.exp(random() * 4 - 2));
    const limits = Array.from({ length: 1 + Math.floor(random() * 6) }, () => Math.exp(random() * 4 - 3));
    const { mu, sigma } = M.fitBelow(values, limits);
    const likelihood = (m, s) => values.reduce((sum, v) => sum + Math.log(M.normpdf(m, s, Math.log(v))), 0) + limits.reduce((sum, v) => sum + Math.log(M.below(m, s, v)), 0);
    const top = likelihood(mu, sigma);
    if (![[1e-3, 0], [-1e-3, 0], [0, 1e-3], [0, -1e-3], [1e-3, 1e-3], [-1e-3, 1e-3]].every(([a, b]) => likelihood(mu + a * sigma, sigma * (1 + b)) < top)) bad.push([values, limits, mu, sigma]);
  }
  check('a fit with limits is the top of its likelihood, in 300 random sets', bad.length === 0, JSON.stringify(bad.slice(0, 2)));
}
/* The step CDF. */
same('the steps of a data set', M.stepCdf([3, 1, 2, 2]).map((s) => [s.x, s.foot, s.top]), [[1, 0, .25], [2, .25, .75], [3, .75, 1]]);
{
  const KM = [[0.4, 0.18543956043956045], [0.6, 0.3708791208791209], [0.9, 0.4945054945054945], [1.4, 0.6923076923076923], [2.2, 0.7692307692307692], [3.1, 0.8461538461538461], [12, 0.9230769230769231]];
  const steps = M.stepCdf([0.4, 0.9, 2.2, 1.4, 3.1, 0.6, 0.9, 12], [0.3, 0.5, 1, 1, 0.9]);
  check('with values below limits, Kaplan and Meier\'s', steps.length === KM.length && steps.every((s, i) => s.x === KM[i][0] && off(s.foot, KM[i][1]) < 1e-14), JSON.stringify(steps));
  check('each step ends where the next begins, and the last at 1', steps.every((s, i) => s.top === (i + 1 < steps.length ? steps[i + 1].foot : 1)), JSON.stringify(steps));
}

/* ---- What the page says about its inputs ----------------------------------------- */

const outcomeOf = ([metrics, values], digits = 5, options) => M.resolve(metrics, values, digits, options);
const says = (label, outcome, message, field) => check(label, !outcome.stats && outcome.error === message
  && (field === undefined || JSON.stringify(outcome.bad) === JSON.stringify(field ? [{ slot: field[0], field: field[1] }] : [])), JSON.stringify([outcome.error, outcome.bad, outcome.missing, !!outcome.stats]));
const waits = (label, outcome, ...missing) => check(label, !outcome.stats && !outcome.error
  && JSON.stringify(outcome.missing.map((m) => `${m.slot}.${m.field}`)) === JSON.stringify(missing), JSON.stringify(outcome));

/* A pair that no lognormal fits says why, and which field says it. */
const point = (metric, value, p, x) => pair(metric, value, 'percentile', [p, x]);
says('μ = 0 and P95 = 0.5: P95 below the median', outcomeOf(point('mu', '0', '95', '0.5')), 'P95 cannot be below the median, e^μ = 1.', [2, 'x']);
says('gm = 3 and P5 = 4: P5 above the median', outcomeOf(point('GM', '3', '5', '4')), 'P5 cannot be above the median, gm = 3.', [2, 'x']);
says('the median as P50 with μ: σ is anything', outcomeOf(point('mu', '1', '50', String(Math.E))), 'P50 is the median, which μ already gives: choose another percentile.', [2, 'p']);
says('P50 with gm, not at the median', outcomeOf(point('GM', '2', '50', '3')), 'P50 is the median, which gm already gives: choose another percentile.', [2, 'p']);
says('mean = 1 and P5 = 1.2', outcomeOf(point('mean', '1', '5', '1.2')), 'P5 cannot be above the mean, 1.', [2, 'x']);
says('mean = 1 and P50 = 1.2: the median is below the mean', outcomeOf(point('mean', '1', '50', '1.2')), 'P50 cannot be above the mean, 1.', [2, 'x']);
says('mean = 1 and P95 = 4, above mean · e^(z²/2) = 3.868132', outcomeOf(point('mean', '1', '95', '4')), 'P95 cannot be above 3.8681 when the mean is 1.', [2, 'x']);
says('that limit rounded down, where 3.87 would be refused', outcomeOf(point('mean', '1', '95', '4'), 3), 'P95 cannot be above 3.86 when the mean is 1.');
says('the percentile chosen first', outcomeOf(pair('percentile', ['97.5', '40'], 'mean', '1')), 'P97.5 cannot be above 6.8259 when the mean is 1.', [1, 'x']);
says('mode = 2 and P95 = 1.5', outcomeOf(point('mode', '2', '95', '1.5')), 'P95 cannot be below the mode, 2.', [2, 'x']);
says('mode = 2 and P5 = 1, below mode · e^(−z²/4) = 1.016903; rounded up, where 1.0169 would be refused',
     outcomeOf(point('mode', '2', '5', '1')), 'P5 cannot be below 1.017 when the mode is 2.', [2, 'x']);
says('gm = 3 and mean = 2', outcomeOf(pair('GM', '3', 'mean', '2')), 'The mean cannot be below the median, gm = 3.', [2, 'mean']);
says('gm = 3 and mode = 4', outcomeOf(pair('GM', '3', 'mode', '4')), 'The mode cannot be above the median, gm = 3.', [2, 'mode']);
says('μ = 1 and mean = 2', outcomeOf(pair('mu', '1', 'mean', '2')), 'The mean cannot be below the median, e^μ = 2.7183.', [2, 'mean']);
says('in the digits the results are written in', outcomeOf(pair('mu', '1', 'mean', '2'), 3), 'The mean cannot be below the median, e^μ = 2.72.');
says('μ = 1 and mode = 3', outcomeOf(pair('mu', '1', 'mode', '3')), 'The mode cannot be above the median, e^μ = 2.7183.', [2, 'mode']);
says('mean = 2 and mode = 3', outcomeOf(pair('mean', '2', 'mode', '3')), 'The mode cannot be above the mean, 2.', [2, 'mode']);
says('sd with gsd = 1', outcomeOf(pair('SD', '3', 'GSD', '1')), 'A distribution with no spread, σ = 0, has an sd of 0 and no other.', [1, 'SD']);
says('min above max', outcomeOf(interval('5', '2', '95')), 'max must be above min.', [1, 'max']);
says('min and max the same', outcomeOf(interval('5', '5', '95')), 'max must be above min.', [1, 'max']);
says('the two points the same percentile', outcomeOf(points('50', '2', '50', '3')), 'The two percentiles must differ.', [2, 'p']);
says('the higher percentile the lower value', outcomeOf(points('10', '20', '90', '2')), 'The higher percentile must have the higher value.', [2, 'x']);
says('two percentiles with one value', outcomeOf(points('10', '2', '90', '2')), 'The two percentiles must have different values.', [2, 'x']);
/* One number by itself. */
says('σ = 0 typed', outcomeOf(pair('mu', '0', 'sigma', '0')), 'σ must be above 0.', [2, 'sigma']);
says('a negative mean', outcomeOf(pair('mean', '-2', 'SD', '1')), 'The mean must be above 0.', [1, 'mean']);
says('gsd below 1', outcomeOf(pair('mu', '0', 'GSD', '0.5')), 'gsd must be 1 or more.', [2, 'GSD']);
says('error factor below 1', outcomeOf(pair('mu', '0', 'error', '0,5')), 'The error factor must be 1 or more.', [2, 'error_factor']);
says('P100', outcomeOf(pair('percentile', ['100', '1'], 'sigma', '1')), 'The percentile must be above 0 and below 100.', [1, 'p']);
says('a percentile of −5 of two', outcomeOf(points('10', '20', '-5', '2')), 'The second percentile must be above 0 and below 100.', [2, 'p']);
says('a probability of 100', outcomeOf(interval('1', '2', '100')), 'The probability must be above 0 and below 100.', [1, 'p']);
says('no number', outcomeOf(pair('mu', '1 2', 'sigma', '1')), 'μ: “1 2” is not a number.', [1, 'mu']);
says('a value no double holds', outcomeOf(pair('mu', '1e999', 'sigma', '1')), 'μ: “1e999” is not a number.', [1, 'mu']);
check('a decimal comma is one', outcomeOf(pair('mu', '0,5', 'sigma', '1,5')).stats.sigma === 1.5 && outcomeOf(pair('mu', '0,5', 'sigma', '1,5')).stats.mu === .5);

/* At each limit there is still a distribution, and the limit a message
   shows, typed, is taken. */
for (const [label, what, digits = 5] of [
  ['μ = 0 and P95 = 1, the median', point('mu', '0', '95', '1')], ['gm = 3 and P5 = 3', point('GM', '3', '5', '3')],
  ['mean = 1 and P5 = 1', point('mean', '1', '5', '1')], ['mode = 2 and P95 = 2', point('mode', '2', '95', '2')],
  ['gm = 3 and mean = 3', pair('GM', '3', 'mean', '3')], ['gm = 3 and mode = 3', pair('GM', '3', 'mode', '3')], ['mean = 3 and mode = 3', pair('mean', '3', 'mode', '3')],
  ['mean = 1 and P95 = 3.8681, the limit shown', point('mean', '1', '95', '3.8681')], ['mean = 1 and P95 = 3.86, the limit shown in 3 digits', point('mean', '1', '95', '3.86'), 3],
  ['mode = 2 and P5 = 1.017, the limit shown', point('mode', '2', '5', '1.017')],
]) check(`${label}: a distribution`, !!outcomeOf(what, digits).stats, show(outcomeOf(what, digits)));
{
  const at = outcomeOf(point('mean', '5', '95', '5'));
  check('a P95 at the mean: the one with a spread, not the one without', at.solutions.length === 1 && at.stats.sigma > 3, show(at));
}
const flat = outcomeOf(pair('mu', '0', 'GSD', '1'));
check('gsd = 1 is σ = 0, a distribution with no spread', flat.stats && flat.stats.sigma === 0 && flat.stats.mean === 1 && flat.stats.sd === 0, show(flat));

/* What is still to be filled in is no error, and is named. */
waits('μ, then a percentile with no value', outcomeOf(pair('mu', '1', 'percentile', ['95', ''])), '2.x');
waits('a percentile with no value, then μ', outcomeOf(pair('percentile', ['95', ''], 'mu', '1')), '1.x');
waits('σ empty', outcomeOf(pair('mu', '1', 'sigma', '  ')), '2.sigma');
waits('min/max with no probability', outcomeOf(interval('1', '2', '')), '1.p');
waits('nothing typed at all', M.resolve(['mu', 'sigma'], {}, 5), '1.mu', '2.sigma');
waits('nothing chosen', M.resolve([], {}, 5), '1.');
waits('one metric chosen', M.resolve(['mean'], { 'mean@1': { mean: '3' } }, 5), '2.');
waits('two percentiles, one point typed', outcomeOf(points('10', '2', '90', '')), '2.x');
waits('no data', outcomeOf(dataSet('  \n ')), '1.data');
says('what is typed is checked though the rest is empty', outcomeOf(pair('mean', '-1', 'SD', '')), 'The mean must be above 0.', [1, 'mean']);
{
  const [metrics, values] = pair('mu', '1', 'sigma', '2e-');
  const typing = M.resolve(metrics, values, 5, { typing: { slot: 2, field: 'sigma' } });
  check('a number on its way is waited for in the field that is typed in', typing.partial === true && !typing.error, JSON.stringify(typing));
  says('and is none once nobody is typing', M.resolve(metrics, values, 5), 'σ: “2e-” is not a number.', [2, 'sigma']);
  says('nor while another field is typed in', M.resolve(metrics, values, 5, { typing: { slot: 1, field: 'mu' } }), 'σ: “2e-” is not a number.', [2, 'sigma']);
}

/* A data set. */
for (const text of ['5', 'a, -3, 0', '<0.1']) says(`data "${text}"`, outcomeOf(dataSet(text)), 'A fit takes two values above 0, or more.');
check('what was read is there with the message', outcomeOf(dataSet('5 x 0')).data.n === 1 && outcomeOf(dataSet('5 x 0')).data.text[0] === 'x' && outcomeOf(dataSet('5 x 0')).data.zero[0] === '0');
says('values that are all the same', outcomeOf(dataSet('5 5 5')), 'These values are all the same: there is no spread to fit.');
says('limits by moments', outcomeOf(dataSet('1 2 <0.5', 'MOM')), 'Values below a limit (<) can only be fitted by maximum likelihood: choose it as the fit method, or take them out.');
says('one value and limits', outcomeOf(dataSet('1 1 <0.5 <0.6')), 'With values below a limit (<), a fit takes two different values above it, or more.');
same('decimal commas in a data set', outcomeOf(dataSet('0,12\n0,35\n1,7')).data.values, [0.12, 0.35, 1.7]);
same('taken as separators on request', outcomeOf(dataSet('0,12\n0,35\n1,7', 'MLE', 'separator')).data.values, [12, 35, 1, 7]);
same('its least and greatest', [fitted.data.least, fitted.data.greatest], [2, 48]);

/* ---- What a click on a metric does -------------------------------------------------- */

const ALL = ['mu', 'mean', 'GM', 'mode', 'percentile', 'minmax', 'sigma', 'SD', 'GSD', 'CV', 'error', 'data'];
check('data, min/max and a product go with nothing', [...ALL, 'product'].every((m) => ['data', 'minmax', 'product'].every((alone) => !M.pairAllowed(alone, m) && !M.pairAllowed(m, alone))));
same('the pairs that are not offered', ALL.flatMap((a) => ALL.filter((b) => a < b && !M.pairAllowed(a, b) && ![a, b].some((m) => m === 'data' || m === 'minmax')).map((b) => `${a}+${b}`)).sort(),
  ['CV+GSD', 'CV+error', 'CV+sigma', 'GM+mu', 'GSD+error', 'GSD+sigma', 'error+sigma']);
check('one percentile is a pair of points', M.slotMetrics(['percentile']).join() === 'percentile,percentile');
check('data takes the first panel', M.slotMetrics(['data']).join() === 'data,' && M.slotMetrics(['product']).join() === 'product,');
check('μ, then a percentile', M.slotMetrics(['mu', 'percentile']).join() === 'mu,percentile');
const click = (metrics, order, id) => { const c = M.choose(metrics, order, id); return [c.metrics, c.order, c.out, c.why]; };
same('a third metric takes the place of the one chosen longest ago', click(['mu', 'sigma'], ['mu', 'sigma'], 'mean'), [['mean', 'sigma'], ['sigma', 'mean'], ['mu'], 'oldest']);
same('in its panel', click(['mean', 'sigma'], ['sigma', 'mean'], 'SD'), [['mean', 'SD'], ['mean', 'SD'], ['sigma'], 'oldest']);
same('or of the one that says the same', click(['mu', 'sigma'], ['mu', 'sigma'], 'GSD'), [['mu', 'GSD'], ['mu', 'GSD'], ['sigma'], 'same']);
same('a chosen one clicked is taken out', click(['mu', 'sigma'], ['mu', 'sigma'], 'mu'), [['sigma'], ['sigma'], ['mu'], 'clicked']);
same('one beside it', click(['sigma'], ['sigma'], 'GM'), [['sigma', 'GM'], ['sigma', 'GM'], [], '']);
same('or instead of it, where it says the same', click(['sigma'], ['sigma'], 'CV'), [['CV'], ['CV'], ['sigma'], 'same']);
same('data clears the rest', click(['mu', 'sigma'], ['mu', 'sigma'], 'data'), [['data'], ['data'], ['mu', 'sigma'], 'alone']);
same('from data to gm: gsd comes with it', click(['data'], ['data'], 'GM'), [['GM', 'GSD'], ['GSD', 'GM'], ['data'], 'whole']);
same('from min/max to sd: the mean comes with it', click(['minmax'], ['minmax'], 'SD'), [['mean', 'SD'], ['mean', 'SD'], ['minmax'], 'whole']);
same('two percentiles', click(['mu', 'sigma'], ['mu', 'sigma'], 'pair'), [['percentile'], ['percentile'], ['mu', 'sigma'], 'alone']);
same('clicked again, none', click(['percentile'], ['percentile'], 'pair'), [[], [], ['pair'], 'clicked']);
same('a metric beside two percentiles takes the second point', click(['percentile'], ['percentile'], 'mean'), [['percentile', 'mean'], ['percentile', 'mean'], [], 'point']);
same('one percentile instead of two', click(['percentile'], ['percentile'], 'percentile'), [['percentile', 'sigma'], ['sigma', 'percentile'], ['pair'], 'whole']);
{
  /* Whatever is chosen, two different metrics clicked one after the other
     are the two chosen where they go together, and always the selection is
     one the page can work with. */
  const PILLS = [...ALL, 'product', 'pair'], random = generator(3), bad = [];
  let state = { metrics: ['mu', 'sigma'], order: ['mu', 'sigma'] };
  let before = null;
  for (let k = 0; k < 20000; k++) {
    const id = PILLS[Math.floor(random() * PILLS.length)], had = state.metrics.slice();
    state = M.choose(state.metrics, state.order, id);
    const { metrics, order } = state;
    if (metrics.length > 2 || new Set(metrics).size !== metrics.length || (metrics.length === 2 && !M.pairAllowed(...metrics))
      || [...order].sort().join() !== [...metrics].sort().join()) bad.push(['selection', had, id, state]);
    const wasThere = id === 'pair' ? had.length === 1 && had[0] === 'percentile' : had.includes(id) && !(id === 'percentile' && had.length === 1);
    const isThere = id === 'pair' ? metrics.length === 1 && metrics[0] === 'percentile' : metrics.includes(id);
    if (isThere === wasThere) bad.push(['click', had, id, state]);
    /* the one clicked before is still there, unless this one was it or excludes it */
    if (before && before !== id && before !== 'pair' && id !== 'pair' && had.includes(before) && M.pairAllowed(before, id) && !metrics.includes(before)) bad.push(['before', before, had, id, state]);
    before = isThere ? id : null;
  }
  check('20000 clicks at random: the two clicked last are the two chosen', bad.length === 0, JSON.stringify(bad.slice(0, 3)));
}

/* ---- A product of distributions --------------------------------------------------------- */

const parsed = (text) => { const v = M.parseProduct(text, (name) => (name.toLowerCase() === 'kd' ? 'B' : '')); return v.error || v.empty ? v : [v.powers, +Math.exp(v.lnConstant).toPrecision(12)]; };
for (const [text, want] of [
  ['A*B', [{ A: 1, B: 1 }, 1]], ['a × b / c', [{ A: 1, B: 1, C: -1 }, 1]], ['A x B', [{ A: 1, B: 1 }, 1]], ['A·B÷C', [{ A: 1, B: 1, C: -1 }, 1]],
  ['1000*A', [{ A: 1 }, 1000]], ['A/1000', [{ A: 1 }, 0.001]], ['2,5*A', [{ A: 1 }, 2.5]], ['1e-3*A', [{ A: 1 }, 0.001]], ['2E3*A', [{ A: 1 }, 2000]], ['2*E', [{ E: 1 }, 2]],
  ['A^2', [{ A: 2 }, 1]], ['A²/B³', [{ A: 2, B: -3 }, 1]], ['A^-1', [{ A: -1 }, 1]], ['A^(1/2)', [{ A: .5 }, 1]], ['A^(-1.5)', [{ A: -1.5 }, 1]], ['A**2', [{ A: 2 }, 1]], ['A^0,5', [{ A: .5 }, 1]],
  ['sqrt(A*B)', [{ A: .5, B: .5 }, 1]], ['√A', [{ A: .5 }, 1]], ['sqrt(4*A)', [{ A: .5 }, 2]], ['(A*B)^2/A', [{ A: 1, B: 2 }, 1]], ['A/(B*C)', [{ A: 1, B: -1, C: -1 }, 1]],
  ['A/B*C', [{ A: 1, B: -1, C: 1 }, 1]], ['A/A', [{ A: 0 }, 1]], ['(2*A)^3', [{ A: 3 }, 8]], ['1/A', [{ A: -1 }, 1]], ['A^2^3', [{ A: 6 }, 1]],
]) same(`the product ${text}`, parsed(text), want);
for (const [text, message] of [
  ['A+B', 'A sum or a difference of lognormals is no lognormal: use ×, / and powers.'], ['A - B', 'A sum or a difference of lognormals is no lognormal: use ×, / and powers.'], ['-A', 'A sum or a difference of lognormals is no lognormal: use ×, / and powers.'],
  ['A B', 'Write × or / before “B”.'], ['2A', 'Write × or / before “A”.'], ['A*', 'The product is not finished.'], ['A*(B', 'A bracket is not closed.'], ['A*B)', 'There is a bracket too many.'],
  ['Kd*A', 'Write B for “Kd”: a product names a distribution by its letter.'], ['Conc*A', '“Conc” is no distribution: a product names each by its letter, such as A.'], ['J*A', '“J” is no distribution: a product names each by its letter, such as A.'],
  ['12', 'Name a distribution by its letter, such as A × B.'], ['0*A', 'The number in a product must be above 0.'], ['A^B', 'A power is a number, such as A^2 or A^-1.'], ['A^(1/2', 'A power is a number, such as A^2 or A^(1/2).'],
  ['sqrt A', 'Write sqrt with brackets, such as sqrt(A*B).'], ['A*#', '“#” cannot stand here.'], ['1.2.3*A', '“1” cannot stand here.'],
]) same(`the product ${text} is refused`, parsed(text).error, message);
same('those that more text can put right', ['A*', 'A*(B', 'A^(1/2', '12', 'A^', 'sqrt', '(A'].map((text) => parsed(text).unfinished), Array(7).fill(true));
same('and those that it cannot', ['A+B', 'A B', 'A*B)', 'J*A', '0*A', 'A^B', 'sqrt A', 'A*#'].map((text) => parsed(text).unfinished), Array(8).fill(false));
same('no product yet', parsed('  '), { empty: true });
for (const [text, want] of [
  ['A⁻¹', [{ A: -1 }, 1]], ['A⁴', [{ A: 4 }, 1]], ['A² × B⁻³', [{ A: 2, B: -3 }, 1]], ['10⁻³ × A', [{ A: 1 }, 0.001]], ['3.5×10⁻⁴ × A', [{ A: 1 }, 0.00035]], ['A / 10^3', [{ A: 1 }, 0.001]],
  ['1 000 × A', [{ A: 1 }, 1000]], ['1\u00a0000 × A', [{ A: 1 }, 1000]], ['1,000.5*A', [{ A: 1 }, 1000.5]], ['1.000,5*A', [{ A: 1 }, 1000.5]], ['1,000,000*A', [{ A: 1 }, 1e6]], ['A*2 100', [{ A: 1 }, 2100]], ['1,000*A', [{ A: 1 }, 1]], ['10 × 100 × A', [{ A: 1 }, 1000]],
]) same(`the product ${text}`, parsed(text), want);
same('thousands that are none', [parsed('1,000.500,2*A').error, parsed('1 00*A').error], ['“1,000.500,2” is not a number.', 'Write × or / before “00*A”.']);
same('the numbers that were written in a way of their own, to be read back', ['1 000 × A', '1,000 × A × 2,5', '1000 × A', '1e3*A', '10⁻³ × A'].map((text) => M.parseProduct(text).readAs), [[1000], [1, 2.5], [], [], []]);

const made = (letter, text, name) => ({ letter, name, metrics: ['product'], values: { 'product@1': { product: text } } });
const given = (letter, mu, sigma, name) => ({ letter, name, metrics: ['mu', 'sigma'], values: { 'mu@1': { mu: String(mu) }, 'sigma@2': { sigma: String(sigma) } } });
{
  const A = given('A', 1, .5), B = given('B', -2, .3, 'Kd');
  const [, , C, D, E, F] = M.resolveAll([A, B, made('C', '10*A/B^2'), made('D', 'C*B^2'), made('E', 'A/A'), made('F', 'A*B*A')], 5);
  close('a product: μ', C.stats.mu, 1 + 4 + Math.log(10)); close('a product: σ', C.stats.sigma, Math.sqrt(.25 + 4 * .09));
  same('what it is made of, with the share of σ² of each', C.product.terms.map((t) => [t.letter, t.power, +t.share.toFixed(6)]), [['A', 1, +(.25 / .61).toFixed(6)], ['B', -2, +(.36 / .61).toFixed(6)]]);
  close('and the number', C.product.constant, 10);
  close('a product of a product is taken apart: (10·A/B²)·B² is 10·A, μ', D.stats.mu, 1 + Math.log(10)); close('and σ', D.stats.sigma, .5);
  same('A/A is the number 1', [E.stats.mu, E.stats.sigma, E.product.terms[0].share], [0, 0, 0]);
  close('a factor twice is the same variable: A·B·A', F.stats.sigma, Math.sqrt(4 * .25 + .09));
  same('the products come last or first, all the same', M.resolveAll([made('C', '10*A/B^2'), A, B], 5)[0].stats, C.stats);
  const error = (...list) => M.resolveAll(list, 5).map((o) => o.error || (o.missing ? 'missing' : 'ok'));
  same('made from itself', error(A, made('B', 'A*B')), ['ok', 'B cannot be made from itself.']);
  same('two made from each other', error(A, made('B', 'C*A', 'Kd'), made('C', 'B')), ['ok', 'C is itself made from B (Kd).', 'B (Kd) is itself made from C.']);
  same('three in a ring, and one beside it', error(made('A', 'B'), made('B', 'C'), made('C', 'A'), made('D', 'A*2')),
    ['B is itself made from A.', 'C is itself made from B.', 'A is itself made from C.', 'A, which it is made from, has no distribution yet.']);
  same('a letter that is not there', error(A, made('B', 'A*D')), ['ok', 'There is no distribution D on the page.']);
  same('a factor that has no distribution', error({ ...B, values: {} }, made('C', 'B')), ['missing', 'B (Kd), which it is made from, has no distribution yet.']);
  same('nothing typed', error(A, made('B', '')), ['ok', 'missing']);
  const typed = (text, typing) => { const o = M.resolveAll([A, B, made('C', text)], 5, { typing })[2]; return [!!o.partial, o.error || '']; };
  const inC = { letter: 'C', slot: 1, field: 'product' };
  same('a product on its way is waited for', [typed('A*', inC), typed('2*(A*B', inC), typed('A^', inC), typed('sqrt', inC)], Array(4).fill([true, '']));
  same('what no more of it can put right is said at once', [typed('A+', inC), typed('A*?', inC), typed('A*B)', inC)].map(([partial, message]) => [partial, message !== '']), Array(3).fill([false, true]));
  same('nor is it waited for while another is typed in', typed('A*', { letter: 'A', slot: 1, field: 'mu' }), [false, 'The product is not finished.']);
  const half = { letter: 'A', metrics: ['mu', 'sigma'], values: pair('mu', '1', 'sigma', '2e')[1] };
  same('a number on its way, in the one field of the one distribution', ['A', 'B'].map((letter) => { const [a, b] = M.resolveAll([half, { ...half, letter: 'B' }], 5, { typing: { letter, slot: 2, field: 'sigma' } }); return [!!a.partial, !!b.partial]; }), [[true, false], [false, true]]);
  same('a name for a letter', error(A, B, made('C', 'A*kd')), ['ok', 'ok', 'Write B for “kd”: a product names a distribution by its letter.']);
  same('the factors keep their own choice of two', M.resolveAll([{ letter: 'A', metrics: ['mean', 'percentile'], values: pair('mean', '5', 'percentile', ['95', '12'])[1], pick: 1 }, made('B', 'A')], 5).map((o) => o.stats.sigma > 2), [true, true]);
}

/* ---- Numbers as the results write them ------------------------------------------------- */

for (const [v, digits, want] of [[1234567, 5, '1.2346e+6'], [0.00001234, 5, '1.234e-5'],
  [12345678, 4, '1.235e+7'], [12344999, 4, '1.234e+7'], [1.5e8, 10, '1.5e+8'], [999999.5, 5, '1e+6'], [-0.5, 3, '-0.5'], [0, 5, '0'], [-0, 5, '0'], [NaN, 5, '—'], [Infinity, 5, '—'],
  [null, 5, '—'], [undefined, 5, '—'], [2.718281828459045, 7, '2.718282'], [0.0001, 3, '0.0001']]) {
  check(`format(${v}, ${digits})`, M.format(v, digits) === want, M.format(v, digits));
}
/* A limit as a message writes it, rounded up for a least value and down for
   a greatest. */
for (const [v, digits, up, want] of [[3.868132092353788, 5, false, '3.8681'], [3.868132092353788, 3, false, '3.86'],
  [1.0169025760358368, 5, true, '1.017'], [1.0169025760358368, 5, false, '1.0169'], [2, 5, true, '2'], [2, 5, false, '2'],
  [0.99999999, 5, false, '0.99999'], [999999.7, 5, false, '999990'], [999999.7, 5, true, '1e+6'],
  [0.00009999999, 5, false, '9.9999e-5'], [0.0000999, 5, true, '9.99e-5'], [1234567, 5, true, '1.2346e+6'],
  [1234567, 5, false, '1.2345e+6'], [1e-7, 3, true, '1e-7'], [0.000099999999, 5, true, '0.0001']]) {
  const got = M.formatLimit(v, digits, up);
  check(`formatLimit(${v}, ${digits}, ${up ? 'up' : 'down'})`, got === want, got);
}
{
  /* On the side that passes, written as format() writes it, and no further
     from the limit than one unit of the last digit shown. */
  const random = generator(11);
  const bad = [];
  for (let k = 0; k < 40000; k++) {
    const v = Math.exp((random() - 0.5) * 60), digits = [3, 5, 7, 10][k % 4], up = k % 8 < 4;
    const text = M.formatLimit(v, digits, up), n = Number(text);
    const unit = 10 ** (Math.floor(Math.log10(n)) - digits + 1);
    if (!(up ? n >= v : n <= v) || M.format(n, digits) !== text || Math.abs(n - v) > unit * (1 + 1e-9)) bad.push([v, digits, up, text]);
  }
  check('formatLimit: on the side that passes, as format() writes it, within a unit of the last digit, in 40000 random limits',
        bad.length === 0, JSON.stringify(bad.slice(0, 3)));
}

/* ---- Every selection filled in at random ------------------------------------------------ */

/* The fields of each metric's panel, and a value for one, out of range now
   and then. */
const FIELDS = { mu: ['mu'], GM: ['GM'], mean: ['mean'], mode: ['mode'], sigma: ['sigma'], SD: ['SD'], GSD: ['GSD'],
  CV: ['CV'], error: ['error_factor'], percentile: ['p', 'x'], minmax: ['min', 'max', 'p'], data: ['data', 'data_method'] };
const randomValueBy = (random) => (field) => {
  if (field === 'p') return String(+(random() * 100).toPrecision(1 + Math.floor(random() * 6)) || 50);
  if (field === 'mu') return String((random() - 0.5) * 20);
  if (field === 'data') return Array.from({ length: 2 + Math.floor(random() * 30) }, () => Math.exp((random() - 0.5) * 10).toPrecision(4)).join(' ');
  if (field === 'data_method') return ['MLE', 'MOM', 'N1'][Math.floor(random() * 3)];
  if (field === 'GSD' || field === 'error_factor') return String(1 + random() * 5);
  return String(Math.exp((random() - 0.5) * 12));
};
/* Every selection filled in -- a pair, two percentile points, min/max, a
   data set -- has a distribution or a message: nothing that no lognormal
   fits is left without a word. And a limit a message gives, typed in place
   of the value, gives a distribution. */
{
  const random = generator(20261210), randomValue = randomValueBy(random);
  const complete = [['percentile'], ['minmax'], ['data']];
  for (const a of ALL) for (const b of ALL) if (a !== b && M.pairAllowed(a, b)) complete.push([a, b]);
  const LIMIT = / cannot be (?:above|below) (\S+) when the (?:mean|mode) is /;
  const silent = [], refused = [], html = [];
  let said = 0, limits = 0;
  for (const selection of complete) {
    const slots = M.slotMetrics(selection);
    for (let k = 0; k < 1500; k++) {
      const values = {};
      slots.forEach((metric, i) => {
        if (!metric) return;
        const store = values[M.storeKey(metric, i + 1)] = {};
        for (const field of FIELDS[metric]) store[field] = randomValue(field);
      });
      const digits = [3, 5, 7, 10][k % 4];
      const outcome = M.resolve(selection, values, digits);
      if (!outcome.stats && !outcome.error) silent.push([selection, values]);
      if (outcome.error) said++;
      if (/[<>&](?!\))/.test(outcome.error || '') || /too far apart/.test(outcome.error || '')) html.push([selection, values, outcome.error]);
      const limit = outcome.error && LIMIT.exec(outcome.error);
      if (!limit) continue;
      limits++;
      const typed = JSON.parse(JSON.stringify(values));
      typed[M.storeKey('percentile', slots.indexOf('percentile') + 1)].x = limit[1];
      const again = M.resolve(selection, typed, digits);
      if (!again.stats) refused.push([selection, values, outcome.error, show(again)]);
    }
  }
  check(`every selection filled in has a distribution or a message, in ${complete.length * 1500} random ones`,
        silent.length === 0, JSON.stringify(silent.slice(0, 3)));
  check('a limit a message gives, typed, gives a distribution', limits > 0 && refused.length === 0,
        `${limits} limits; ${JSON.stringify(refused.slice(0, 3))}`);
  check('a message is plain text, and says something of its own', html.length === 0, JSON.stringify(html.slice(0, 3)));
  console.log(`filled in at random: ${complete.length * 1500} selections, ${said} with a message, ${limits} of them a limit typed again`);
}

/* ---- Against the arithmetic as it was inline in logn.html ------------------ */

/* logn.html at a249ed88, the last version with its script inline. A blob
   is named by its content, so the name survives a rewrite of the history. */
const OLD_BLOB = '24ba26b32054013c120acc3b77260054f32af9a5';
let oldPage = null;
try {
  oldPage = execFileSync('git', ['-C', file('.'), 'cat-file', 'blob', OLD_BLOB],
                         { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 24 });
} catch (error) {
  console.log(`skip  the comparison with the inline arithmetic: git has no blob ${OLD_BLOB}`);
}

/* One declaration of the old script, from its first line to where its
   brackets close. */
function declaration(source, start) {
  const at = source.indexOf(start);
  if (at < 0 || source.indexOf(start, at + 1) >= 0) throw new Error(`"${start}" is not in the old page once`);
  let depth = 0, opened = false, i = at;
  for (; i < source.length; i++) {
    const c = source[i];
    if ('{(['.includes(c)) { depth++; opened = true; } else if ('})]'.includes(c)) depth--;
    else if (c === '\n' && opened && depth === 0) break;
  }
  return source.slice(at, i);
}

if (oldPage) {
  const NAMES = ['function norminv(', 'function normpdf(', 'function logninv(', 'function logncdf(', 'function lognpdf(',
    'function linspace(', 'const SLOT_COUNT =', 'function slotMetrics(', 'function storeKey(', 'const metricRules =',
    'function isPairDisallowed(', 'function fmt(', 'function getMuSigma(', 'function fitLognormalMLE(',
    'function fitLognormalMOM(', 'function validateTwoPercentilePairs(', 'const METRIC_FIELD =',
    'const REBUILDABLE =', 'const MUST_BE_POSITIVE =', 'function collectArgs(', 'function statsFrom(',
    'function resolveDistribution('];
  let digits = 5;
  const old = vm.createContext({ document: { getElementById: (id) => (id === 'precisionSelect' ? { value: String(digits) } : null) } });
  vm.runInContext(ERF, old, { filename: 'erf.js' });
  vm.runInContext(NAMES.map((name) => declaration(oldPage, name)).join('\n')
    + '\nglobalThis.OLD = { norminv, normpdf, logninv, logncdf, lognpdf, linspace, slotMetrics, isPairDisallowed, fmt,'
    + ' statsFrom, resolveDistribution };', old, { filename: 'logn.html (inline, old)' });
  const OLD = old.OLD;
  const is = (a, b) => Object.is(a, b);

  /* every selection the page offered, in the order the pills were chosen */
  const selections = ALL.map((m) => [m]);
  for (const a of ALL) for (const b of ALL) if (a !== b && !OLD.isPairDisallowed(a, b)) selections.push([a, b]);
  const more = ALL.flatMap((a) => ALL.filter((b) => a < b && M.pairAllowed(a, b) === OLD.isPairDisallowed(a, b)).map((b) => `${a}+${b}`)).sort();
  same('the pairs offered then, and sd with what fixes σ, the mode and a percentile', more, ['CV+SD', 'GSD+SD', 'SD+error', 'SD+mode', 'SD+percentile', 'SD+sigma']);
  check('the same panels for every selection', selections.every((s) => M.slotMetrics(s).join() === OLD.slotMetrics(s).join()));

  const NUMBERS = ['', '0', '-1', '0.5', '1', '2.5', '10', '1e-3', '1e3', '1e999', '7e-310'];
  const GRID = {
    p: ['', '0', '5', '50', '95', '99.99', '100', '0.001', '-5'],
    data: ['', '5', '5 5 5', '2 3 4 6 9 13 20 31 48', 'a, 2, -3, 0, 4,5;6\n7 x 1e2', '0.1 0.2', '1e-300 1e300'],
    data_method: ['MLE', 'MOM', ''],
  };
  const random = generator(20261209), randomValue = randomValueBy(random);

  /* The stores of one selection: every combination of the grid, then random ones. */
  function* stores(selection) {
    const slots = M.slotMetrics(selection);
    const places = [];
    slots.forEach((metric, index) => { if (metric) for (const field of FIELDS[metric]) places.push([M.storeKey(metric, index + 1), field]); });
    const build = (pick) => {
      const values = {};
      places.forEach(([key, field], i) => { (values[key] || (values[key] = {}))[field] = pick(field, i); });
      return values;
    };
    const lists = places.map(([, field]) => GRID[field] || NUMBERS);
    const total = lists.reduce((n, list) => n * list.length, 1);
    for (let k = 0; k < total; k++) {
      let rest = k;
      yield build((field, i) => { const list = lists[i]; const v = list[rest % list.length]; rest = Math.floor(rest / list.length); return v; });
    }
    for (let k = 0; k < 400; k++) yield build((field) => { const v = randomValue(field); return v === 'N1' ? 'MLE' : v; });
  }

  /* μ and σ as they were, but for the digits the old arithmetic lost: it
     took ln(1 + v) by adding the 1, which leaves σ² good to 2·10⁻¹⁶. */
  const agree = (was, now) => Math.abs(now.sigma - was.sigma) <= 1e-12 * Math.max(1, was.sigma) + 1e-15 / Math.max(was.sigma, 1e-8)
    && Math.abs(now.mu - was.mu) <= 1e-12 * Math.max(1, Math.abs(was.mu), was.sigma ** 2) + 1e-14 + 4e-15 / Math.max(was.sigma, 1e-8);
  /* 'tiny': a mean over 7·10⁻³¹⁰ overflowed then and gave nothing */
  const count = { same: 0, wider: 0, negative: 0, message: 0, limit: 0, waiting: 0, explained: 0, tiny: 0 };
  const mismatches = [];
  let compared = 0;
  for (digits of [5, 3]) {
    for (const selection of selections) {
      for (const values of stores(selection)) {
        const now = M.resolve(selection, values, digits), was = OLD.resolveDistribution({ metrics: selection, values });
        const all = now.solutions || [];
        compared++;
        let kind = '';
        if (was.stats && was.stats.sigma < 0) { if (now.error) kind = 'negative'; }
        else if (was.stats) {
          /* where there are two the page took the wider, and shows the narrower first */
          const at = all.findIndex((s) => agree(was.stats, s));
          if (at === 0 && all.length === 1) kind = 'same';
          else if (at === all.length - 1 && all.length > 1) kind = 'wider';
        } else if (was.error) {
          if (now.error) kind = 'message';
          /* an empty field is waited for and is no error */
          else if (now.missing) kind = 'waiting';
          /* the mean at the median or at the mode, and the mode at the median: no spread */
          else if (now.stats && now.stats.sigma < 1e-150) kind = 'limit';
        } else if (now.stats && /7e-310/.test(JSON.stringify(values))) kind = 'tiny';
        else if (now.error) kind = 'explained';
        else if (now.missing) kind = 'waiting';
        if (kind) count[kind]++;
        else mismatches.push([JSON.stringify(was.stats ? [was.stats.mu, was.stats.sigma] : was.error || 'incomplete'), selection, values, show(now)]);
      }
    }
  }
  check(`the outcome of then, in ${compared} cases of ${selections.length} selections`, mismatches.length === 0,
        `${mismatches.length}: ${mismatches.slice(0, 3).map((m) => JSON.stringify(m)).join(' | ')}`);
  check('each kind of outcome was there to compare', Object.values(count).every((n) => n > 0), JSON.stringify(count));
  console.log(`compared with the inline arithmetic: ${compared} outcomes, ${JSON.stringify(count)}`);

  /* The statistics, the curves and the numbers. */
  let differ = [];
  for (let k = 0; k < 4000; k++) {
    const mu = (random() - 0.5) * 40, sigma = .05 + random() * 4;
    const a = M.statsFrom(mu, sigma), b = OLD.statsFrom(mu, sigma);
    for (const key of Object.keys(a)) if (off(a[key], b[key]) > 1e-12) differ.push([key, mu, sigma, a[key], b[key]]);
    for (const p of [5, 25, 50, 75, 95]) if (M.percentile(mu, sigma, p) !== b[`p${p}`]) differ.push([`p${p}`, mu, sigma]);
  }
  check('the statistics and the percentiles as before', differ.length === 0, JSON.stringify(differ.slice(0, 3)));

  differ = [];
  for (const p of M.linspace(0.00001, 0.99999, 3001)) {
    for (const [mu, sigma] of [[0, 1], [2.3, 0.4], [-7, 2.5]]) {
      const x = M.logninv(mu, sigma, p);
      if (!is(x, OLD.logninv(mu, sigma, p)) || !is(M.norminv(mu, sigma, p), OLD.norminv(mu, sigma, p))
          || !is(M.lognpdf(mu, sigma, x), OLD.lognpdf(mu, sigma, x)) || !is(M.normpdf(mu, sigma, x), OLD.normpdf(mu, sigma, x))
          || !is(M.logncdf(mu, sigma, x), OLD.logncdf(mu, sigma, x))) differ.push([mu, sigma, p]);
    }
  }
  check('the curves as before', differ.length === 0, JSON.stringify(differ.slice(0, 3)));

  differ = [];
  const numbers = [0, -0, 1, -1, 0.0001, 0.00009999, 0.000099999, 999999, 999999.5, 1e6, 123456.789, 1 / 3, -2 / 3, 1e-300, 1e300,
    5e-324, NaN, Infinity, -Infinity, null, undefined];
  for (let k = 0; k < 3000; k++) numbers.push((random() - 0.5) * 10 ** Math.floor((random() - 0.5) * 30));
  /* In exponent notation the inline arithmetic gave a digit fewer than was asked for, and rounded twice to come to it. */
  for (const v of numbers) for (const sig of [3, 5, 7, 10]) {
    const text = M.format(v, sig), was = OLD.fmt(v, sig);
    if (/e/.test(text) ? !/e/.test(was) || Number(text) !== Number(v.toPrecision(sig)) : text !== was) differ.push([v, sig, text, was]);
  }
  check('numbers written out as before, the others with as many digits', differ.length === 0, JSON.stringify(differ.slice(0, 3)));
}

for (const f of failures) console.log(`FAIL  ${f}`);
console.log(`${checks - failures.length} of ${checks} checks passed`);
process.exitCode = failures.length ? 1 : 0;

/* ==========================================================================
   resources/js/logn-model.js, the arithmetic of logn.html

       node resources/tests/logn/test-model.mjs

   Three kinds of check. Against mpmath (50 digits) evaluating the same
   closed forms: μ and σ from each kind of pair of metrics, the two fits to a
   data set and the KS distance of one, and every statistic of one
   distribution. Against the arithmetic as it was when it was written inline
   in logn.html, taken from git (the blob below; the checks are skipped if git
   does not have it), bit for bit over every selection the page offers, a
   grid of typed values with the edge cases and random ones. And what the page
   says about its inputs: a percentile on the wrong side of μ, the mean or the
   mode fixes no distribution (it gave σ < 0), an empty field is no argument
   wherever it stands, and each message.

   It needs nothing but Node (and git for the comparison).
   ========================================================================== */

import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const file = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const ERF = readFileSync(file('../../js/erf.js'), 'utf8');
const MODEL = readFileSync(file('../../js/logn-model.js'), 'utf8');

/* The model as the page has it: erf.js first, then the model, as classic
   scripts sharing one global object. */
const page = vm.createContext({});
vm.runInContext(ERF, page, { filename: 'erf.js' });
vm.runInContext(MODEL, page, { filename: 'logn-model.js' });
const M = page.LognModel;

let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks++;
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
}
function close(label, got, want, tol = 1e-13) {
  const err = Math.abs(got - want) / (want === 0 ? 1 : Math.abs(want));
  check(label, err <= tol, `${got} vs ${want} (relative ${err.toExponential(1)})`);
}
/* An outcome in a line: μ and σ, the message, the data set's size and KS distance. */
const show = (outcome) => JSON.stringify([outcome.stats ? [outcome.stats.mu, outcome.stats.sigma] : null,
  outcome.error || null, outcome.data ? [outcome.data.n, outcome.data.ks] : null]);

/* ---- Against mpmath ----------------------------------------------------- */

const REF = [
  ['mu, sigma', ['mu', 'sigma'], { 'mu@1': { mu: '1' }, 'sigma@2': { sigma: '0.5' } }, 1.0, 0.5],
  ['mu, mean', ['mu', 'mean'], { 'mu@1': { mu: '1' }, 'mean@2': { mean: '4' } }, 1.0, 0.8789702624320013],
  ['mu, mode', ['mu', 'mode'], { 'mu@1': { mu: '1' }, 'mode@2': { mode: '0.5' } }, 1.0, 1.3012098910475378],
  ['mu, P95', ['mu', 'percentile'], { 'mu@1': { mu: '1' }, 'percentile@2': { p: '95', x: '10' } }, 1.0, 0.7919155064321569],
  ['mu, sd', ['mu', 'SD'], { 'mu@1': { mu: '1' }, 'SD@2': { SD: '3' } }, 1.0, 0.7331022918928707],
  ['mu, gsd', ['mu', 'GSD'], { 'mu@1': { mu: '1' }, 'GSD@2': { GSD: '2' } }, 1.0, 0.6931471805599453],
  ['mu, CV', ['mu', 'CV'], { 'mu@1': { mu: '1' }, 'CV@2': { CV: '0.3' } }, 1.0, 0.29356037920852385],
  ['mu, error factor', ['mu', 'error'], { 'mu@1': { mu: '1' }, 'error@2': { error_factor: '3' } }, 1.0, 0.6678494156037141],
  ['gm, gsd', ['GM', 'GSD'], { 'GM@1': { GM: '3' }, 'GSD@2': { GSD: '2' } }, 1.0986122886681098, 0.6931471805599453],
  ['mean, sd', ['mean', 'SD'], { 'mean@1': { mean: '50' }, 'SD@2': { SD: '20' } }, 3.8378130028690096, 0.3852531701599265],
  ['mean, mode', ['mean', 'mode'], { 'mean@1': { mean: '5' }, 'mode@2': { mode: '2' } }, 1.3040076684760487, 0.7815756443979709],
  ['mean, P95', ['mean', 'percentile'], { 'mean@1': { mean: '5' }, 'percentile@2': { p: '95', x: '12' } }, -1.8277235968523917, 2.6218930219543632],
  ['mean, sigma', ['mean', 'sigma'], { 'mean@1': { mean: '5' }, 'sigma@2': { sigma: '0.8' } }, 1.2894379124341004, 0.8],
  ['mode, P95', ['mode', 'percentile'], { 'mode@1': { mode: '2' }, 'percentile@2': { p: '95', x: '20' } }, 1.5095366934022374, 0.9035427565103337],
  ['mode, CV', ['mode', 'CV'], { 'mode@1': { mode: '2' }, 'CV@2': { CV: '0.5' } }, 0.9162907318741551, 0.47238072707743883],
  ['two percentiles', ['percentile'], { 'percentile@1': { p: '10', x: '2' }, 'percentile@2': { p: '90', x: '20' } }, 1.8444397270569681, 0.8983583473738542],
  ['P95, sigma', ['percentile', 'sigma'], { 'percentile@1': { p: '95', x: '10' }, 'sigma@2': { sigma: '0.5' } }, 1.4801582795183093, 0.5],
  ['min/max', ['minmax'], { 'minmax@1': { min: '1', max: '100', p: '95' } }, 2.302585092994046, 1.1748099001596677],
  ['data, MLE', ['data'], { 'data@1': { data: '2 3 4 6 9 13 20 31 48', data_method: 'MLE' } }, 2.2258786359245315, 1.0213516643814236],
  ['data, MOM', ['data'], { 'data@1': { data: '2 3 4 6 9 13 20 31 48', data_method: 'MOM' } }, 2.3849543563285334, 0.8129894858745706],
];
for (const [name, metrics, values, mu, sigma] of REF) {
  const outcome = M.resolve(metrics, values, 5);
  check(`${name}: resolves`, !!outcome.stats, show(outcome));
  if (!outcome.stats) continue;
  close(`${name}: μ`, outcome.stats.mu, mu);
  close(`${name}: σ`, outcome.stats.sigma, sigma);
}
const fitted = M.resolve(['data'], { 'data@1': { data: '48 2 31 3 20 4 13 6 9' } }, 5);
close('KS distance of the fit, the values in any order', fitted.data && fitted.data.ks, 0.12780413679378505);
check('a fit is by maximum likelihood unless MOM is chosen', fitted.data && fitted.data.method === 'MLE');

const STATS = {
  mu: 0.7, sigma: 0.9, mean: 3.0192244688065686, median: 2.0137527074704766, mode: 0.8958341352965282,
  variance: 11.375575291152634, sd: 3.3727696765644457, gsd: 2.45960311115695, cv: 1.117098020173911,
  skewness: 4.74532960179723, kurtosis: 57.41075685704604, entropy: 2.0135780175468465,
  error_factor: 4.395142702968958, p5: 0.45823722783674187, p25: 1.0974169869844692,
  p50: 2.0137527074704766, p75: 3.6952225224686304, p95: 8.849564637051788,
};
const stats = M.statsFrom(0.7, 0.9);
for (const [key, want] of Object.entries(STATS)) close(`statsFrom(0.7, 0.9).${key}`, stats[key], want);
check('statsFrom gives nothing else', Object.keys(stats).sort().join() === Object.keys(STATS).sort().join(), Object.keys(stats).join());

/* ---- What the page says about its inputs -------------------------------- */

const outcomeOf = (metrics, values, digits = 5) => M.resolve(metrics, values, digits);
const nothing = (label, outcome) => check(label, !outcome.stats && !outcome.error, show(outcome));
const says = (label, outcome, message) => check(label, !outcome.stats && outcome.error === message, show(outcome));

/* σ < 0 is no lognormal: a percentile on the wrong side gave one, and drawn
   it put P5 above P95. */
nothing('μ = 0 and P95 = 0.5: P95 below the median', outcomeOf(['mu', 'percentile'], { 'mu@1': { mu: '0' }, 'percentile@2': { p: '95', x: '0.5' } }));
nothing('gm = 3 and P5 = 4: P5 above the median', outcomeOf(['GM', 'percentile'], { 'GM@1': { GM: '3' }, 'percentile@2': { p: '5', x: '4' } }));
nothing('mean = 1 and P5 = 1.2', outcomeOf(['mean', 'percentile'], { 'mean@1': { mean: '1' }, 'percentile@2': { p: '5', x: '1.2' } }));
nothing('mode = 2 and P95 = 1.5', outcomeOf(['mode', 'percentile'], { 'mode@1': { mode: '2' }, 'percentile@2': { p: '95', x: '1.5' } }));
nothing('the median as P50 with μ: σ is anything', outcomeOf(['mu', 'percentile'], { 'mu@1': { mu: '1' }, 'percentile@2': { p: '50', x: String(Math.E) } }));
const right = outcomeOf(['mu', 'percentile'], { 'mu@1': { mu: '0' }, 'percentile@2': { p: '95', x: '2' } });
check('P95 above the median: σ > 0 and P5 < P95', right.stats && right.stats.sigma > 0 && right.stats.p5 < right.stats.p95, show(right));
const flat = outcomeOf(['mu', 'GSD'], { 'mu@1': { mu: '0' }, 'GSD@2': { GSD: '1' } });
check('gsd = 1 is σ = 0, a distribution with no spread', flat.stats && flat.stats.sigma === 0 && flat.stats.p5 === 1, show(flat));

/* An empty field is no argument, wherever it is: the form is not filled in
   yet, which is no message. */
nothing('μ, then a percentile with no value', outcomeOf(['mu', 'percentile'], { 'mu@1': { mu: '1' }, 'percentile@2': { p: '95', x: '' } }));
nothing('μ, then a value with no percentile', outcomeOf(['mu', 'percentile'], { 'mu@1': { mu: '1' }, 'percentile@2': { p: '', x: '3' } }));
nothing('a percentile with no value, then μ', outcomeOf(['percentile', 'mu'], { 'percentile@1': { p: '95', x: '' }, 'mu@2': { mu: '1' } }));
nothing('σ empty', outcomeOf(['mu', 'sigma'], { 'mu@1': { mu: '1' }, 'sigma@2': { sigma: '' } }));
nothing('min/max with no probability', outcomeOf(['minmax'], { 'minmax@1': { min: '1', max: '2', p: '' } }));
nothing('nothing typed at all', outcomeOf(['mu', 'sigma'], {}));
nothing('nothing chosen', outcomeOf([], {}));
/* Two percentile points ask for all four numbers, in either point. */
const PAIR = 'Please provide two complete percentile/value pairs.';
for (const [slot, field] of [[1, 'p'], [1, 'x'], [2, 'p'], [2, 'x']]) {
  const values = { 'percentile@1': { p: '10', x: '2' }, 'percentile@2': { p: '90', x: '20' } };
  values[`percentile@${slot}`][field] = '';
  says(`two percentiles, ${field} of point ${slot} empty`, outcomeOf(['percentile'], values), PAIR);
}

says('μ = 1 and mean = 2', outcomeOf(['mu', 'mean'], { 'mu@1': { mu: '1' }, 'mean@2': { mean: '2' } }),
     'Mean must exceed e<sup>μ</sup> = 2.7183');
says('in the digits the results are written in', outcomeOf(['mu', 'mean'], { 'mu@1': { mu: '1' }, 'mean@2': { mean: '2' } }, 3),
     'Mean must exceed e<sup>μ</sup> = 2.72');
says('μ = 1 and mode = 3', outcomeOf(['mu', 'mode'], { 'mu@1': { mu: '1' }, 'mode@2': { mode: '3' } }),
     'Mode must be less than e<sup>μ</sup> = 2.7183');
says('mean = 2 and mode = 3', outcomeOf(['mean', 'mode'], { 'mean@1': { mean: '2' }, 'mode@2': { mode: '3' } }), 'Mean must exceed mode');
says('min above max', outcomeOf(['minmax'], { 'minmax@1': { min: '5', max: '2', p: '95' } }), 'Min must be smaller than max');
says('gsd below 1', outcomeOf(['mu', 'GSD'], { 'mu@1': { mu: '0' }, 'GSD@2': { GSD: '0.5' } }), 'GSD must be ≥ 1');
says('error factor below 1', outcomeOf(['mu', 'error'], { 'mu@1': { mu: '0' }, 'error@2': { error_factor: '0.5' } }), 'Error factor must be ≥ 1');
says('σ = 0 typed', outcomeOf(['mu', 'sigma'], { 'mu@1': { mu: '0' }, 'sigma@2': { sigma: '0' } }), 'sigma must be positive');
says('a value no double holds', outcomeOf(['mu', 'sigma'], { 'mu@1': { mu: '1e999' }, 'sigma@2': { sigma: '1' } }), 'Invalid value for mu');
says('P100', outcomeOf(['percentile', 'sigma'], { 'percentile@1': { p: '100', x: '1' }, 'sigma@2': { sigma: '1' } }),
     'Percentile must be greater than 0 and less than 100');
says('the two points the same percentile', outcomeOf(['percentile'], { 'percentile@1': { p: '50', x: '2' }, 'percentile@2': { p: '50', x: '3' } }),
     'The two percentile probabilities must be different.');
says('the higher percentile the lower value', outcomeOf(['percentile'], { 'percentile@1': { p: '10', x: '20' }, 'percentile@2': { p: '90', x: '2' } }),
     'The value for the higher percentile must be greater than the value for the lower percentile.');

/* A data set: fewer than two values is one message, whatever was typed. */
const FEW = 'Please provide at least two positive values.';
for (const text of ['', '5', 'a, -3, 0']) {
  const outcome = outcomeOf(['data'], { 'data@1': { data: text } });
  says(`data "${text}"`, outcome, FEW);
}
check('a single value is counted', outcomeOf(['data'], { 'data@1': { data: '5' } }).data.n === 1);
check('no value, no count', outcomeOf(['data'], { 'data@1': { data: '' } }).data === null);
const junk = outcomeOf(['data'], { 'data@1': { data: 'a, 2, -3, 0, 4,5;6\n7 x 1e2' } });
check('only the positive numbers are data, split at spaces, commas and semicolons',
      junk.data && junk.data.values.join() === '2,4,5,6,7,100', junk.data && junk.data.values.join());
says('the same value three times has σ = 0', outcomeOf(['data'], { 'data@1': { data: '5 5 5' } }), 'sigma must be positive');
says('Infinity is a value but fits nothing', outcomeOf(['data'], { 'data@1': { data: '2 3 Infinity' } }), 'Invalid value for mu');

/* Which metrics go together, and the panels they take. */
const ALL = ['mu', 'mean', 'GM', 'mode', 'percentile', 'minmax', 'sigma', 'SD', 'GSD', 'CV', 'error', 'data'];
check('data and min/max go with nothing', ALL.every((m) => !M.pairAllowed('data', m) && !M.pairAllowed(m, 'minmax')));
check('a pair is allowed or not either way round', ALL.every((a) => ALL.every((b) => M.pairAllowed(a, b) === M.pairAllowed(b, a))));
check('one percentile is a pair of points', M.slotMetrics(['percentile']).join() === 'percentile,percentile');
check('data takes the first panel', M.slotMetrics(['data']).join() === 'data,');
check('μ, then a percentile', M.slotMetrics(['mu', 'percentile']).join() === 'mu,percentile');

/* Numbers as the results write them. */
for (const [v, digits, want] of [[1234567, 5, '1.235e+6'], [0.00001234, 5, '1.234e-5'],
  [999999.5, 5, '1.000e+6'], [-0.5, 3, '-0.5'], [0, 5, '0'], [-0, 5, '0'], [NaN, 5, '—'], [Infinity, 5, '—'],
  [null, 5, '—'], [undefined, 5, '—'], [2.718281828459045, 7, '2.718282'], [0.0001, 3, '0.0001']]) {
  check(`format(${v}, ${digits})`, M.format(v, digits) === want, M.format(v, digits));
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
    /* what a panel newly shown was filled with, from μ and σ */
    + `\nfunction refill(mu, sigma) { ${declaration(oldPage, 'const vals = {')} return vals; }`
    + '\nglobalThis.OLD = { norminv, normpdf, logninv, logncdf, lognpdf, linspace, slotMetrics, isPairDisallowed, fmt,'
    + ' statsFrom, resolveDistribution, refill };', old, { filename: 'logn.html (inline, old)' });
  const OLD = old.OLD;

  const same = (a, b) => Object.is(a, b);
  const sameStats = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => same(a[k], b[k]));

  /* every selection the page offers, in the order the pills were chosen */
  const selections = ALL.map((m) => [m]);
  for (const a of ALL) for (const b of ALL) if (a !== b && !OLD.isPairDisallowed(a, b)) selections.push([a, b]);
  check('the same pairs are offered', ALL.every((a) => ALL.every((b) => a === b || M.pairAllowed(a, b) === !OLD.isPairDisallowed(a, b))));
  check('the same panels for every selection', selections.every((s) => M.slotMetrics(s).join() === OLD.slotMetrics(s).join()));

  const FIELDS = { mu: ['mu'], GM: ['GM'], mean: ['mean'], mode: ['mode'], sigma: ['sigma'], SD: ['SD'], GSD: ['GSD'],
    CV: ['CV'], error: ['error_factor'], percentile: ['p', 'x'], minmax: ['min', 'max', 'p'], data: ['data', 'data_method'] };
  const NUMBERS = ['', '0', '-1', '0.5', '1', '2.5', '10', '1e-3', '1e3', '1e999', '7e-310'];
  const GRID = {
    p: ['', '0', '5', '50', '95', '99.99', '100', '0.001', '-5'],
    data: ['', '5', '5 5 5', '2 3 4 6 9 13 20 31 48', 'a, 2, -3, 0, 4,5;6\n7 x 1e2', '2 3 Infinity', '0.1 0.2', '1e-300 1e300'],
    data_method: ['MLE', 'MOM', ''],
  };
  /* A seeded generator, so that a failure can be run again. */
  let seed = 20261209;
  const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const randomValue = (field) => {
    if (field === 'p') return String(+(random() * 100).toPrecision(1 + Math.floor(random() * 6)) || 50);
    if (field === 'mu') return String((random() - 0.5) * 20);
    if (field === 'data') return Array.from({ length: 2 + Math.floor(random() * 30) }, () => Math.exp((random() - 0.5) * 10).toPrecision(4)).join(' ');
    if (field === 'data_method') return random() < 0.5 ? 'MLE' : 'MOM';
    if (field === 'GSD' || field === 'error_factor') return String(1 + random() * 5);
    return String(Math.exp((random() - 0.5) * 12));
  };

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
    for (let k = 0; k < 400; k++) yield build((field) => randomValue(field));
  }

  /* Where the old page did not take an empty field for no argument: a value
     or a percentile beside another metric, and the second of two points. */
  function emptyWhereItCounted(selection, values) {
    const slots = M.slotMetrics(selection);
    if (slots[1] !== 'percentile') return false;
    const second = values[M.storeKey('percentile', 2)] || {};
    return second.p === '' || second.x === '';
  }
  const noPositiveData = (selection, values) => selection[0] === 'data'
    && M.parseData((values['data@1'] || {}).data).length === 0;

  let compared = 0, negative = 0, emptied = 0, unfitted = 0;
  const mismatches = [];
  for (digits of [5, 3]) {
    for (const selection of selections) {
      for (const values of stores(selection)) {
        const now = M.resolve(selection, values, digits);
        /* An empty field is the same as none. */
        const without = JSON.parse(JSON.stringify(values));
        for (const store of Object.values(without)) for (const k of Object.keys(store)) if (store[k] === '') delete store[k];
        if (show(M.resolve(selection, without, digits)) !== show(now)) mismatches.push(['empty is not none', selection, values]);

        if (emptyWhereItCounted(selection, values)) { emptied++; continue; }
        const was = OLD.resolveDistribution({ metrics: selection, values });
        compared++;
        let ok;
        if (was.stats && was.stats.sigma < 0) { negative++; ok = !now.stats && !now.error; }
        else if (was.stats) ok = !!now.stats && sameStats(now.stats, was.stats);
        else if (was.error && noPositiveData(selection, values)) {
          unfitted++;
          ok = was.error === 'Please provide at least two positive numeric values.' && now.error === FEW;
        } else if (was.error) ok = now.error === was.error && !now.stats;
        else ok = !now.stats && !now.error;
        const wasN = was.args._dataStats ? was.args._dataStats.n : undefined;
        ok = ok && same(now.data ? now.data.n : undefined, wasN) && same(now.data ? now.data.ks : undefined, was.args._ks);
        if (!ok) mismatches.push([JSON.stringify(was.stats ? was.stats.sigma : was.error || 'incomplete'), selection, values, show(now)]);
      }
    }
  }
  check(`the same outcome, bit for bit, in ${compared} cases of ${selections.length} selections`, mismatches.length === 0,
        mismatches.slice(0, 3).map((m) => JSON.stringify(m)).join(' | '));
  check('among them the percentiles on the wrong side, which gave σ < 0', negative > 0, String(negative));
  check('and data with no positive value, which had a message of its own', unfitted > 0, String(unfitted));
  check('the empty fields that gave a message were there to skip', emptied > 0, String(emptied));
  console.log(`compared with the inline arithmetic: ${compared} outcomes, ${negative} of them σ < 0 then;`
    + ` ${emptied} with an empty field that gave a message then, not compared`);

  /* The statistics, the refill of a panel, the curves and the numbers. */
  let differ = [];
  const sigmas = [0, 1e-9, 0.01, 0.3, 0.9, 1, 1.7, 3, 6];
  const mus = [-30, -5, -1, 0, 0.7, 1, 2.5, 12, 300];
  for (let k = 0; k < 4000; k++) { sigmas.push(random() * 4); mus.push((random() - 0.5) * 40); }
  for (let k = 0; k < sigmas.length; k++) {
    const mu = mus[k % mus.length], sigma = sigmas[k];
    const a = M.statsFrom(mu, sigma), b = OLD.statsFrom(mu, sigma);
    if (!sameStats(a, b)) differ.push(['statsFrom', mu, sigma]);
    const was = OLD.refill(mu, sigma);
    for (const [field, value] of Object.entries(was)) {
      if (!same(a[M.STAT_OF_FIELD[field]], value)) differ.push(['refill', field, mu, sigma, a[M.STAT_OF_FIELD[field]], value]);
    }
  }
  check('statsFrom as before, and a panel refilled from it with what was computed for it', differ.length === 0, JSON.stringify(differ.slice(0, 3)));

  differ = [];
  for (const p of M.linspace(0.00001, 0.99999, 3001)) {
    for (const [mu, sigma] of [[0, 1], [2.3, 0.4], [-7, 2.5]]) {
      const x = M.logninv(mu, sigma, p);
      if (!same(x, OLD.logninv(mu, sigma, p)) || !same(M.norminv(mu, sigma, p), OLD.norminv(mu, sigma, p))
          || !same(M.lognpdf(mu, sigma, x), OLD.lognpdf(mu, sigma, x)) || !same(M.normpdf(mu, sigma, x), OLD.normpdf(mu, sigma, x))
          || !same(M.logncdf(mu, sigma, x), OLD.logncdf(mu, sigma, x))) differ.push([mu, sigma, p]);
    }
  }
  check('the curves as before', differ.length === 0, JSON.stringify(differ.slice(0, 3)));
  const grid = OLD.linspace(0.001, 0.999, 800);
  check('the grid as before', M.linspace(0.001, 0.999, 800).every((v, i) => same(v, grid[i])));

  differ = [];
  const numbers = [0, -0, 1, -1, 0.0001, 0.00009999, 0.000099999, 999999, 999999.5, 1e6, 123456.789, 1 / 3, -2 / 3, 1e-300, 1e300,
    5e-324, NaN, Infinity, -Infinity, null, undefined];
  for (let k = 0; k < 3000; k++) numbers.push((random() - 0.5) * 10 ** Math.floor((random() - 0.5) * 30));
  for (const v of numbers) for (const sig of [3, 5, 7, 10]) if (M.format(v, sig) !== OLD.fmt(v, sig)) differ.push([v, sig]);
  check('numbers written as before', differ.length === 0, JSON.stringify(differ.slice(0, 3)));
}

for (const f of failures) console.log(`FAIL  ${f}`);
console.log(`${checks - failures.length} of ${checks} checks passed`);
process.exit(failures.length ? 1 : 0);

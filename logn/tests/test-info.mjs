/* ==========================================================================
   logn/js/logn-info.js, the texts behind the (i) buttons

       node logn/tests/test-info.mjs

   What the texts say is worked out again: every number given in them, every
   formula, every limit of the page, every example of something that can be
   typed. The test names the words it checks, with # where a number stands,
   so a text that is changed is a test that has to be looked at. That every
   (i) has a text and every text an (i) is for test-ui.py, in the page.
   ========================================================================== */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
/* The page's scripts, with as much of a document as logn-ui-parts.js asks for when it is loaded. */
const ear = { addEventListener() {} };
const root = vm.createContext({ document: ear, window: ear });
for (const name of ['../../resources/js/erf.js', ...['number', 'model', 'code', 'link', 'table', 'chart', 'ui-parts', 'info'].map((part) => `../js/logn-${part}.js`)]) {
  vm.runInContext(read(name), root, { filename: name });
}
const { LognNumber: N, LognModel: M, LognCode: C, LognLink: L, LognTable: T, LognChart: G, LognParts: P } = root;

let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks++;
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
}
const same = (label, got, want) => check(label, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
const near = (label, got, want, rel = 1e-9) => check(label, Math.abs(got - want) <= rel * Math.max(1e-300, Math.abs(want)), `${got}, not ${want}`);

/* ---- The texts, on a new page ------------------------------------------------- */

const state = L.clean({ dists: [{ letter: 'A', metrics: ['mu', 'sigma'], values: { 'mu@1': { mu: '0' }, 'sigma@2': { sigma: '1' } } }] });
const dists = state.dists.map((dist) => ({ ...dist, shown: { stats: M.statsFrom(0, 1) } }));
const page = {
  dists, settings: state.settings, limit: L.LETTERS.length, active: () => dists[0], several: () => dists.length > 1, name: (dist) => dist.name || dist.letter,
  number: (v) => M.format(v, 5), exact: (v) => N.write(v), percentiles: () => ({ list: N.percentiles(state.settings.percentiles) }),
};
const topics = root.lognInfoTopics(page);
const drawn = (key) => (typeof topics[key] === 'function' ? topics[key]() : topics[key]);
/* Every string of a topic, one under another. */
const strings = (thing) => (typeof thing === 'string' ? [thing] : thing && typeof thing === 'object' ? Object.values(thing).flatMap(strings) : []);
const texts = Object.fromEntries(Object.keys(topics).map((key) => [key, strings(drawn(key)).join('\n')]));

const has = (key, words) => check(`${key} says “${words}”`, (texts[key] || '').includes(words));
/** Numbers of a text: its words with # for each number, and what each is, as exact as it is written. */
function gives(key, words, ...values) {
  const pattern = new RegExp(words.split('#').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\d,]+(?:\\.\\d+)?)'));
  const found = pattern.exec(texts[key] || '');
  if (!found) { check(`${key} says “${words}”`, false); return; }
  found.slice(1).forEach((said, i) => {
    const decimals = (said.split('.')[1] || '').length;
    same(`${key}: “${words}”${values.length > 1 ? `, number ${i + 1}` : ''}`, said.replace(/,/g, ''), values[i].toFixed(decimals));
  });
}

const ids = new Set([...read('../../logn.html').matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
for (const [key, text] of Object.entries(texts)) {
  const topic = drawn(key);
  check(`${key} has a kind, a title and a lead`, !!(topic.kicker && topic.title && topic.lead));
  check(`${key}: nothing missing in the text`, !/undefined|null|NaN|\[object/.test(text), text.slice(0, 80));
  check(`${key}: its marks come in pairs`, strings(topic).every((s) => (s.match(/\*\*/g) || []).length % 2 === 0 && (s.match(/`/g) || []).length % 2 === 0));
  check(`${key}: the page as it is, not what it was`, !/no longer|used to be|previously|formerly|(?:old|new|earlier) version/i.test(text));
  if (topic.more) check(`${key}: “Read more” goes somewhere`, ids.has(topic.more.id), topic.more.id);
  if (topic.sections) check(`${key}: no choice is in force twice`, topic.sections.every(({ choices }) => !choices || choices.filter(([, , on]) => on).length === 1));
}

/* ---- The numbers ----------------------------------------------------------------- */

const { exp, log, sqrt } = Math, z = (percent) => M.norminv(0, 1, percent / 100);
const sigmas = (args) => M.solutions(args).map(([, sigma]) => sigma);
const one = M.statsFrom(0, 1);

gives('metric:mu', 'ln 1000 = #.', log(1000));
gives('metric:mu', 'ln 10 = #', log(10));
gives('metric:mean', 'by the factor e^(σ²/2): # at σ = 0.5, # at σ = 1, # at σ = 2', ...[.5, 1, 2].map((s) => exp(s * s / 2)));
gives('metric:mean', 'A mean of 5 with P95 = 12 gives σ = # or σ = #.', ...sigmas({ mean: 5, p: 95, x: 12 }));
gives('metric:mean', '# times the mean for P95', exp(z(95) ** 2 / 2));
gives('metric:mode', '# times the mode for P5', exp(-(z(5) ** 2) / 4));
gives('metric:minmax', '95 % makes min the #th percentile and max the #th; 90 % makes them the #th and the #th', 2.5, 97.5, 5, 95);
gives('metric:sigma', 'σ = 0.1: nearly symmetric, with a CV of #.', M.statsFrom(0, .1).cv);
gives('metric:sigma', 'σ = 1: 90 % of it lies within a factor # of the median', exp(z(95)));
gives('metric:sigma', 'σ = 2.3: one gsd is a factor of #.', exp(2.3));
gives('metric:GSD', 'lies # % of the distribution, and from median ÷ gsd² to median × gsd², # %', 100 * M.between(0, 1, exp(-1), exp(1)), 100 * M.between(0, 1, exp(-2), exp(2)));
gives('metric:CV', '`30` without the sign is a CV of # %, σ = #', 3000, sqrt(Math.log1p(900)));
gives('metric:CV', 'a CV of 0.1 is σ = #', sqrt(Math.log1p(.01)));
gives('metric:error', 'Φ⁻¹(0.95) = # rounded', z(95));
gives('metric:error', 'part in the fourth digit: # and # at σ = 1', exp(1.645), M.percentile(0, 1, 95));
gives('metric:data', 'σ is larger, by # % at n = 10', 100 * (sqrt(10 / 9) - 1));
gives('sec:results', 'Both grow very fast with σ: # and # at σ = 1', one.skewness, one.kurtosis);
gives('set:range', 'at σ = 1, P99.9 is # times the median', M.percentile(0, 1, 99.9));
gives('sec:equations', 'Φ⁻¹(0.95) = #', z(95));

/* an interval's ends are those percentiles */
for (const [p, low, high] of [[95, 2.5, 97.5], [90, 5, 95]]) {
  const [[mu, sigma]] = M.solutions({ min: 2, max: 9, p });
  near(`${p} % between 2 and 9: the lower end`, M.percentile(mu, sigma, low), 2);
  near('and the upper', M.percentile(mu, sigma, high), 9);
}

/* ---- The formulas ------------------------------------------------------------------ */

/* Each as it is written in the text, and the same in code: from the statistics of a lognormal it gives back the
   parameter it is for. x and z are a percentile's. */
const FORMULAS = [
  ['metric:mu', 'σ² = ln((1 + √(1 + 4 sd²/e^(2μ)))/2)', 'sigma', (s) => sqrt(log((1 + sqrt(1 + 4 * s.sd ** 2 / exp(2 * s.mu))) / 2))],
  ['metric:mean', 'e^(μ + σ²/2)', 'mean', (s) => exp(s.mu + s.sigma ** 2 / 2)],
  ['metric:mean', '**sd**: σ² = ln(1 + sd²/mean²)', 'sigma', (s) => sqrt(log(1 + s.sd ** 2 / s.mean ** 2))],
  ['metric:mean', 'and μ = ln mean − σ²/2', 'mu', (s) => log(s.mean) - s.sigma ** 2 / 2],
  ['metric:mean', '**μ** or **gm**: σ = √(2(ln mean − μ))', 'sigma', (s) => sqrt(2 * (log(s.mean) - s.mu))],
  ['metric:mean', '**mode**: σ² = ⅔ ln(mean/mode)', 'sigma', (s) => sqrt(2 / 3 * log(s.mean / s.mode))],
  ['metric:mean', 'σ²/2 − zσ + ln(x/mean) = 0', 'none', (s) => s.sigma ** 2 / 2 - s.z * s.sigma + log(s.x / s.mean)],
  ['metric:mode', 'e^(μ − σ²)', 'mode', (s) => exp(s.mu - s.sigma ** 2)],
  ['metric:mode', '**μ** or **gm**: σ = √(μ − ln mode)', 'sigma', (s) => sqrt(s.mu - log(s.mode))],
  ['metric:mode', '**mean**: σ² = ⅔ ln(mean/mode)', 'sigma', (s) => sqrt(2 / 3 * log(s.mean / s.mode))],
  ['metric:mode', 'μ = ln mode + σ²', 'mu', (s) => log(s.mode) + s.sigma ** 2],
  ['metric:mode', 'σ² + zσ − ln(x/mode) = 0', 'none', (s) => s.sigma ** 2 + s.z * s.sigma - log(s.x / s.mode)],
  ['metric:percentile', 'x = e^(μ + zσ)', 'x', (s) => exp(s.mu + s.z * s.sigma)],
  ['metric:percentile', 'μ = ln x − zσ', 'mu', (s) => log(s.x) - s.z * s.sigma],
  ['metric:percentile', 'σ = (ln x − μ)/z', 'sigma', (s) => (log(s.x) - s.mu) / s.z],
  ['metric:pair', 'σ = (ln x₂ − ln x₁)/(z₂ − z₁)', 'sigma', (s) => (log(s.x2) - log(s.x)) / (s.z2 - s.z)],
  ['metric:pair', 'μ = ln x₁ − z₁σ', 'mu', (s) => log(s.x) - s.z * s.sigma],
  ['metric:minmax', '√(min · max)', 'median', (s) => sqrt(s.min * s.max)],
  ['metric:minmax', 'σ = ln(max/min)/(2z) with z = Φ⁻¹(½ + p/200)', 'sigma', (s) => log(s.max / s.min) / (2 * z(100 * (.5 + 80 / 200)))],
  ['metric:sigma', 'gsd = e^σ', 'gsd', (s) => exp(s.sigma)],
  ['metric:sigma', 'CV = √(e^(σ²) − 1)', 'cv', (s) => sqrt(exp(s.sigma ** 2) - 1)],
  ['metric:sigma', 'error factor = e^(1.645σ)', 'error_factor', (s) => exp(1.645 * s.sigma)],
  ['metric:sigma', 'μ = ln sd − σ²/2 − ½ ln(e^(σ²) − 1)', 'mu', (s) => log(s.sd) - s.sigma ** 2 / 2 - log(exp(s.sigma ** 2) - 1) / 2],
  ['metric:SD', 'mean · √(e^(σ²) − 1)', 'sd', (s) => s.mean * sqrt(exp(s.sigma ** 2) - 1)],
  ['metric:SD', 'the mean is sd/√(e^(σ²) − 1)', 'mean', (s) => s.sd / sqrt(exp(s.sigma ** 2) - 1)],
  ['metric:SD', 'σ² = ln((1 + √(1 + 4 sd²/e^(2μ)))/2)', 'sigma', (s) => sqrt(log((1 + sqrt(1 + 4 * s.sd ** 2 / exp(2 * s.mu))) / 2))],
  ['metric:CV', 'σ = √(ln(1 + CV²))', 'sigma', (s) => sqrt(log(1 + s.cv ** 2))],
  ['metric:error', 'ln(EF)/1.645', 'sigma', (s) => log(s.error_factor) / 1.645],
  ['sec:results', '½(1 + ln 2πσ²) + μ', 'entropy', (s) => (1 + log(2 * Math.PI * s.sigma ** 2)) / 2 + s.mu],
];
for (const [key, words, parameter, formula] of FORMULAS) {
  has(key, words);
  for (const [mu, sigma, p, p2] of [[0, 1, 95, 20], [1.7, .4, 10, 99], [-6, 2.2, 30, 60]]) {
    const s = { ...M.statsFrom(mu, sigma), z: z(p), x: M.percentile(mu, sigma, p), z2: z(p2), x2: M.percentile(mu, sigma, p2), min: M.percentile(mu, sigma, 10), max: M.percentile(mu, sigma, 90), none: 0 };
    const got = formula(s), want = s[parameter];
    check(`${key}: ${words} at μ = ${mu}, σ = ${sigma}`, Math.abs(got - want) <= 1e-9 * Math.max(1, Math.abs(want)), `${got}, not ${want}`);
  }
}

/* ---- When no lognormal fits, and when several do -------------------------------------- */

const fits = (args) => M.solutions(args).length;
has('metric:mu', 'The mean must not be below e^μ, nor the mode above it.');
same('a mean below, at and above the median', [.99, 1, 1.01].map((mean) => fits({ mu: 0, mean })), [0, 1, 1]);
same('a mode below, at and above it', [.99, 1, 1.01].map((mode) => fits({ mu: 0, mode })), [1, 1, 0]);
has('metric:mu', 'The value of a percentile above 50 must not be below e^μ, and that of one below 50 not above it.');
same('P90 and P10 on the two sides of the median', [[90, .9], [90, 1.1], [10, .9], [10, 1.1]].map(([p, x]) => fits({ mu: 0, p, x })), [0, 1, 1, 0]);
has('metric:mu', 'P50 is the median itself and says nothing of the spread.');
check('P50 with μ is refused', !!M.resolve(['mu', 'percentile'], { 'mu@1': { mu: '0' }, 'percentile@2': { p: '50', x: '2' } }, 5).error);
has('metric:mode', 'The mode must not be above the mean.');
same('a mode below and above the mean', [.9, 1.1].map((mode) => fits({ mean: 1, mode })), [1, 0]);

has('metric:mean', 'a value above it at a percentile above 50 fit two lognormals');
same('a value above the mean, below it, and past the limit', [1.1, .9, 3.86, 3.88].map((x) => fits({ mean: 1, p: 95, x })), [2, 1, 2, 0]);
same('and at a percentile below 50', [.5, .99].map((x) => fits({ mean: 1, p: 30, x })), [1, 1]);
has('metric:mode', 'A value below the mode at a percentile below 50 fits two lognormals');
same('a value below the mode, above it, and past the limit', [.9, 1.1, .51, .505].map((x) => fits({ mode: 1, p: 5, x })), [2, 1, 2, 0]);
has('metric:mode', 'there is always one');
check('an sd and a mode: one, always', [1e-9, 1e-3, .3, 1, 7, 1e4, 1e12].every((SD) => fits({ SD, mode: 1 }) === 1));
/* How many lognormals an sd and a percentile fit, at the most, over a wide range of values. */
const most = (p) => Math.max(...Array.from({ length: 4001 }, (_, i) => fits({ SD: 1, p, x: exp(-3 + i * 8 / 4000) })));
for (const key of ['metric:percentile', 'metric:SD']) has(key, 'Above P99.36 up to three lognormals can fit; the page shows the narrowest');
same('an sd with P50, P95, P99.35, P99.4 and P99.9', [50, 95, 99.35, 99.4, 99.9].map(most), [1, 1, 1, 3, 3]);
{
  const all = M.resolve(['mean', 'percentile'], { 'mean@1': { mean: '5' }, 'percentile@2': { p: '95', x: '12' } }, 5);
  check('of several the page shows the narrowest', all.solutions.length === 2 && all.pick === 0 && all.stats.sigma < all.solutions[1].sigma);
}
for (const key of ['metric:GSD', 'metric:error']) has(key, '1 or more');
same('a gsd of 1, of less, and an error factor of 1', [['GSD', '1'], ['GSD', '0.9'], ['error', '1']].map(([id, v]) => { const r = M.resolve(['mu', id], { 'mu@1': { mu: '0' }, [`${id}@2`]: { [M.METRIC_FIELD[id]]: v } }, 5); return r.stats ? r.stats.sigma : !!r.error; }), [0, true, 0]);

/* ---- What can be typed -------------------------------------------------------------------- */

const number = (text, kind) => N.read(text, kind).value;
has('set:metrics', '`0.35`, `0,35`, `3.5e-4`, `3.5×10⁻⁴`, `12 500` and `12,500.5` are all read.');
same('they are', ['0.35', '0,35', '3.5e-4', '3.5×10⁻⁴', '12 500', '12,500.5', '1,234'].map((s) => number(s)), [.35, .35, 3.5e-4, 3.5e-4, 12500, 12500.5, 1.234]);
has('metric:CV', '`0.3` and `30 %` are the same');
same('a fraction, a percentage and no sign', ['0.3', '30 %', '30'].map((s) => number(s, 'fraction') ?? number(s)), [.3, .3, 30]);
has('set:percentiles', '`5 25 50 75 95` or `2.5 50 97.5`');
same('percentiles', [N.percentiles('5 25 50 75 95'), N.percentiles('2.5 50 97.5')], [[5, 25, 50, 75, 95], [2.5, 50, 97.5]]);
has('metric:data', 'as in `1,5 2,3`');
same('data with decimal commas, and one below a limit', [N.data('1,5 2,3').values, N.data('0.4 <0.1 0.7').below], [[1.5, 2.3], [.1]]);
{
  const link = 'logn.html#A=gm:3,gsd:2,name:Kd&B=mean:5,sd:2&unit=mg/L';
  has('set:dists', `\`${link}\``);
  const got = L.decode(link.slice(link.indexOf('#')));
  const opened = got.state;
  same('the link in the text, with nothing in it not understood', got.strange, []);
  same('what it opens', [opened.dists.map((d) => [d.letter, d.name, d.metrics]), opened.settings.unit], [[['A', 'Kd', ['GM', 'GSD']], ['B', 'B', ['mean', 'SD']]], 'mg/L']);
  for (const [words, metric, fields] of [['p95:12', 'percentile', { p: '95', x: '12' }], ['min:1,max:9,p:90', 'minmax', { min: '1', max: '9', p: '90' }], ['ef:3', 'error', { error_factor: '3' }]]) {
    has('set:dists', `\`${words}\``);
    const [dist] = L.decode(`#A=${metric === 'minmax' ? '' : 'mu:0,'}${words}`).state.dists;
    const slot = dist.metrics.indexOf(metric) + 1;
    same(`${words} in a link`, dist.values[`${metric}@${slot}`], fields);
  }
}
{
  const of = (text) => { const { powers, lnConstant, error } = M.parseProduct(text); return error || [powers, +exp(lnConstant).toPrecision(12)]; };
  for (const words of ['`A × B`, `1000 × A`, `A × B / C^2`, `sqrt(A × B)`', '`A × A` is `A^2` and `A × B / B` is `A`']) has('metric:product', words);
  same('products', ['A × B', '1000 × A', 'A × B / C^2', 'sqrt(A × B)', 'A × A', 'A^2'].map(of), [[{ A: 1, B: 1 }, 1], [{ A: 1 }, 1000], [{ A: 1, B: 1, C: -2 }, 1], [{ A: .5, B: .5 }, 1], [{ A: 2 }, 1], [{ A: 2 }, 1]]);
  same('A × B / B', Object.entries(of('A × B / B')[0]).filter(([, power]) => power), [['A', 1]]);
  same('its signs', ['A×B', 'A*B', 'A·B', 'A/B', 'A^3'].map((s) => typeof of(s)), Array(5).fill('object'));
  check('and a sum refused', typeof of('A + B') === 'string' && typeof of('A - B') === 'string');
  const dist = (letter, metrics, values) => ({ letter, name: letter, metrics, values, pick: 0 });
  const all = M.resolveAll([dist('A', ['mu', 'sigma'], { 'mu@1': { mu: '1' }, 'sigma@2': { sigma: '0.5' } }), dist('B', ['mu', 'sigma'], { 'mu@1': { mu: '-2' }, 'sigma@2': { sigma: '1.5' } }), dist('C', ['product'], { 'product@1': { product: '7 * A^2 / B' } })], 5);
  const { stats } = all[2];
  has('metric:product', 'μ is the sum of the μ:s, each times its power, plus the logarithm of the number; σ² is the sum of the σ²:s, each times its power squared.');
  near('its μ', stats.mu, 2 * 1 + 2 + log(7));
  near('its σ', stats.sigma, sqrt(4 * .25 + 2.25));
}
{
  has('sec:table', 'A heading such as gm, median, gsd, mean, sd, CV, P5 or 95 % says what its column is');
  same('headings', ['gm', 'median', 'gsd', 'mean', 'sd', 'CV', 'P5', '95 %'].map(T.meaning), ['GM', 'GM', 'GSD', 'mean', 'SD', 'CV', 'p5', 'p95']);
  has('sec:table', 'Without headings the first two columns of numbers are taken for the mean and the sd.');
  same('without a heading', T.parse('Cs\t3\t2\nSr\t4\t1').columns.map((c) => c.what), ['name', 'mean', 'SD']);
}

/* ---- The page's limits ----------------------------------------------------------------------- */

const constant = (file, name) => Number(new RegExp(`\\b${name} = ([\\d_]+)`).exec(read(`../js/${file}`))[1]);
gives('set:dists', 'The page holds up to # lognormal distributions', L.LETTERS.length);
same('lettered A to H', [L.LETTERS[0], L.LETTERS.slice(-1), texts['set:dists'].includes('lettered A to H')], ['A', 'H', true]);
gives('set:dists', 'type to rename it, up to # characters', L.NAME_LENGTH);
same('at most so many percentiles', drawn('set:percentiles').facts.find(([what]) => what === 'At most')[1], String(constant('logn-ui.js', 'MOST_PERCENTILES')));
gives('sec:table', 'also those past the # that are shown. At most # rows are worked out.', constant('logn-ui-table.js', 'SHOWN'), T.ROWS);
gives('sec:compare', 'with # significant digits', T.cellText(1 / 3).replace(/^0\./, '').length);
gives('sec:results', 'with # significant digits however many are shown', T.cellText(1 / 3).replace(/^0\./, '').length);
gives('sec:code', 'The numbers have # significant digits.', /s=0\.(\d+)/.exec(C.lines('scipy', M.statsFrom(0, 1 / 3)).lines.map(({ code }) => code).join('\n'))[1].length);
has('sec:results', 'Numbers from 0.0001 to a million are written out, others as 1.234e+7.');
same('numbers written out and not', [1e-4, 9.99e-5, 999999, 12340000].map((v) => /e/.test(M.format(v, 6))), [false, true, false, true]);
same('as in the text', M.format(12340000, 4), '1.234e+7');
{
  const some = (n) => Array.from({ length: n }, (_, i) => exp(Math.sin(5 * i)));
  gives('metric:data', 'most sensitive in the tails, from # values', [...Array(20).keys()].find((n) => n > 1 && M.andersonDarling(some(n))));
}

/* the bars: as many as the square root of the values, five at least and fifty at most */
gives('set:raw', 'The bars are as many as the square root of the number of values, but at least # and at most #.', 5, 50);
{
  const bars = (n) => {
    const values = Array.from({ length: n }, (_, i) => exp(M.norminv(0, 1, (i + .5) / n)));
    const drawn = [{ letter: 'A', name: 'A', colour: '#d77501', mu: 0, sigma: 1, data: { values, below: [], steps: M.stepCdf(values) } }];
    const theme = { paper: '#ffffff', grid: '#dbe0e6', ink: '#161b22', quiet: '#5d6773', data: 'rgba(96,96,96,.25)', font: 'sans-serif' };
    const built = G.build({ drawn, axis: 'log', curves: 'pdf', raw: true, limits: { min: .1, max: 99.9, from: 5, to: 95, band: true, line: true, at: 50 }, marks: [], unit: '', theme, width: 800, height: 460 });
    return built.data.find((trace) => trace.meta.part === 'data').x.length / 4;    // the corners of a bar
  };
  same('with 9, 100 and 10,000 values', [9, 100, 10000].map(bars), [5, 10, 50]);
}

/* what a new page starts with */
const fresh = state.settings;
const newPage = (key) => drawn(key).facts.find(([what]) => what === 'New page')[1];
same('a new page', [newPage('set:range'), newPage('set:band'), newPage('set:line')], [`P${fresh.min} to P${fresh.max}`, `P${fresh.from} to P${fresh.to}`, `P${fresh.at}`]);
same('the axis and the curves in force on it', drawn('sec:chart').sections.flatMap(({ choices }) => (choices || []).filter(([, , on]) => on).map(([name]) => name)), ['logarithmic', 'PDF over CDF']);

if (failures.length) console.log(failures.map((f) => `FAIL  ${f}`).join('\n'));
console.log(`${checks - failures.length} of ${checks} checks passed`);
process.exitCode = failures.length ? 1 : 0;

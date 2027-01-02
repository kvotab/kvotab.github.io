/* ==========================================================================
   logn/js/logn-table.js, a table of lognormals converted row by row

       node logn/tests/test-table.mjs

   Tables as they are pasted -- from a spreadsheet, a CSV file, a report,
   with a heading or without, with decimal commas -- read into the columns
   they have; what a heading says a column is; the rows worked out, each the
   same as the page works out one distribution; and tables written for a
   spreadsheet and as a CSV file, read back.
   ========================================================================== */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const file = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const page = vm.createContext({});
vm.runInContext(readFileSync(file('../../resources/js/erf.js'), 'utf8'), page, { filename: 'erf.js' });
for (const name of ['logn-number.js', 'logn-model.js', 'logn-table.js']) vm.runInContext(readFileSync(file(`../js/${name}`), 'utf8'), page, { filename: name });
const { LognModel: M, LognTable: T } = page;

let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks++;
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
}
const same = (label, got, want) => check(label, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
/* A table in short: its heading, what each column is, its rows. */
const short = (text) => { const t = T.parse(text); return t && [t.heading, t.columns.map((c) => c.what), t.rows]; };

/* ---- Reading a table -------------------------------------------------------- */

const PLAIN = [['Cs', '3', '2'], ['Sr', '0.5', '0.2']];
same('from a spreadsheet, no heading', short('Cs\t3\t2\nSr\t0.5\t0.2'), [null, ['name', 'mean', 'SD'], PLAIN]);
same('with a heading that says what they are', short('Element\tGM (mg/L)\tGSD\r\nCs\t3\t2\r\nSr\t0.5\t0.2\r\n'), [['Element', 'GM (mg/L)', 'GSD'], ['name', 'GM', 'GSD'], PLAIN]);
same('one that says nothing of the numbers: nothing is taken for anything', short('Element\ta\tb\nCs\t3\t2\nSr\t0.5\t0.2'), [['Element', 'a', 'b'], ['name', '', ''], PLAIN]);
same('which is told of', ['Element\ta\tb\nCs\t3\t2', 'Element\tGM\tb\nCs\t3\t2', 'Cs\t3\t2', 'Element\tmean ± sd\nCs\t3 ± 2'].map((text) => T.parse(text).unclear), [true, false, false, false]);
same('semicolons and decimal commas', short('Cs;3;2\nSr;0,5;0,2'), [null, ['name', 'mean', 'SD'], [['Cs', '3', '2'], ['Sr', '0,5', '0,2']]]);
same('a CSV file with quotes', short('\ufeff"name","mean","sd"\n"Cs, ""soil""","3","2"\n"Sr","0.5","0.2"'), [['name', 'mean', 'sd'], ['name', 'mean', 'SD'], [['Cs, "soil"', '3', '2'], PLAIN[1]]]);
same('commas and blanks', short('name, mean, sd\nCs, 3, 2\nSr, 0.5, 0.2'), [['name', 'mean', 'sd'], ['name', 'mean', 'SD'], PLAIN]);
same('blanks alone, names with blanks in them', short('Kd Cs-137 3 2\nKd Sr-90   0.5 0.2'), [null, ['name', 'mean', 'SD'], [['Kd Cs-137', '3', '2'], ['Kd Sr-90', '0.5', '0.2']]]);
same('blanks and decimal commas', short('Kd Cs 3 2\nKd Sr 0,5 0,2'), [null, ['name', 'mean', 'SD'], [['Kd Cs', '3', '2'], ['Kd Sr', '0,5', '0,2']]]);
same('a heading over blanks, its words apart', short('Element   geometric mean   gsd\nCs   3   2'), [['Element', 'geometric mean', 'gsd'], ['name', 'GM', 'GSD'], [PLAIN[0]]]);
same('a heading a word short, the names having none', T.parse('mean sd\nCs 3 2\nSr 0.5 0.2').columns.map((c) => [c.title, c.what]), [['', 'name'], ['mean', 'mean'], ['sd', 'SD']]);
same('no names', short('5 2\n6 3'), [null, ['mean', 'SD'], [['5', '2'], ['6', '3']]]);
same('no names and commas', short('5,2\n6,3'), [null, ['mean', 'SD'], [['5', '2'], ['6', '3']]]);
same('percentiles, picked out among other columns', short('Element n P5 P95\nCs 12 0.1 10\nSr 3 1 5')[1], ['name', '', 'p5', 'p95']);
same('two that go together of three that have a meaning', short('Element\tmean\tsd\tGM\nCs\t3\t2\t2.5')[1], ['name', 'mean', 'SD', '']);
same('two that say the same are not both taken', short('Element\tGSD\tCV\tGM\nCs\t3\t2\t2.5')[1], ['name', 'GSD', '', 'GM']);
same('three columns of numbers with nothing said of them: the first two', short('3\t2\t7\n4\t1\t8')[1], ['mean', 'SD', '']);
same('a heading over one column of numbers', short('Element\tKd\nCs\t5'), [['Element', 'Kd'], ['name', ''], [['Cs', '5']]]);
same('two lines of words have none', short('Element\tunit\nCs\tmg')[0], null);
same('a heading of percentiles, which are numbers themselves', short('5 %\t95 %\n1\t2'), [['5 %', '95 %'], ['p5', 'p95'], [['1', '2']]]);
same('names that are numbers', short('No.\tmean\tsd\n1\t3\t2')[1], ['name', 'mean', 'SD']);
same('a column of words is not taken for what its heading says', short('Element\tmean\tsd\tGM\nCs\tn/a\t2\t3')[1], ['name', '', 'SD', 'GM']);
same('an empty cell, and an empty first one', short('Cs\t\t2\n\t3\t2'), [null, ['name', 'mean', 'SD'], [['Cs', '', '2'], ['', '3', '2']]]);
same('empty lines are none', T.parse('\n\nCs\t3\t2\n\n').rows.length, 1);
same('nothing', [T.parse(''), T.parse(' \n ')], [null, null]);
same('one line', short('Cs 3 2'), [null, ['name', 'mean', 'SD'], [PLAIN[0]]]);
same('rows of different lengths', short('Cs\t3\t2\tnote\nSr\t0.5')[1], ['name', 'mean', 'SD', '']);
{
  const t = T.parse(Array.from({ length: T.ROWS + 7 }, (_, i) => `x${i}\t3\t2`).join('\n'));
  same('the most rows, and how many are past them', [t.rows.length, t.more], [T.ROWS, 7]);
}

for (const [heading, want] of [
  ['Mean', 'mean'], ['mean (mg/L)', 'mean'], ['Arithmetic mean', 'mean'], ['Medelvärde', 'mean'], ['GM', 'GM'], ['geometric mean [m³/kg]', 'GM'], ['geo. mean', 'GM'], ['geo_mean', 'GM'], ['Median', 'GM'], ['P50', 'GM'],
  ['GSD', 'GSD'], ['geometric standard deviation', 'GSD'], ['Geo SD', 'GSD'], ['SD', 'SD'], ['Std. dev.', 'SD'], ['St.Dev', 'SD'], ['Standard deviation', 'SD'], ['standardavvikelse', 'SD'], ['CV', 'CV'], ['RSD', 'CV'],
  ['mode', 'mode'], ['Best estimate', 'mode'], ['EF', 'error'], ['error factor', 'error'], ['μ', 'mu'], ['mu', 'mu'], ['meanlog', 'mu'], ['log-mean', 'mu'], ['mean of ln(x)', 'mu'], ['σ', 'sigma'], ['sdlog', 'sigma'], ['ln SD', 'sigma'],
  ['P5', 'p5'], ['P0.5', 'p0.5'], ['p95 (mg/L)', 'p95'], ['P97.5', 'p97.5'], ['P2,5', 'p2.5'], ['5%', 'p5'], ['95 %', 'p95'], ['95th percentile', 'p95'], ['5th %-ile', 'p5'], ['95%-ile', 'p95'], ['percentile 99', 'p99'], ['q0.05', 'p5'], ['quantile 0.975', 'p97.5'],
  ['Nuclide', 'name'], ['Parameter', 'name'], ['Namn', 'name'],
  ...['CV (%)', 'CV, %', 'CV %', 'CV%', '%CV', '% RSD', 'RSD (%)', 'CV [percent]', 'Coefficient of variation (CV), %', 'rel. std. dev. (%)'].map((heading) => [heading, 'CV%']), ['COV', 'CV'], ['CV (-)', 'CV'],
  /* of ln x they are μ and σ; of log₁₀ x, and of a logarithm that is not said, they are nothing the page has */
  ['mean (ln)', 'mu'], ['Mean (ln x)', 'mu'], ['mean ln', 'mu'], ['ln(GM)', 'mu'], ['mean of ln(Kd)', 'mu'], ['SD (ln mg/L)', 'sigma'], ['ln GSD', 'sigma'], ['σ (ln)', 'sigma'], ['mu (log)', 'mu'],
  ...['mean (log10)', 'SD (log₁₀)', 'μ (log10)', 'σ (log10)', 'GSD (log10)', 'sigma_log10', 'log10 mean', 'mean log10', 'mean of log10(x)', 'mean (log)', 'SD (log)', 'P95 (ln)', 'Median (log10)', 'GSD (%)'].map((heading) => [heading, '']),
  ['mean (geometric)', 'GM'], ['SD (geometric)', 'GSD'], ['Mean (arithmetic)', 'mean'], ['geom. mean', 'GM'], ['Geom mean', 'GM'], ['geom. medelvärde', 'GM'], ['Geometriskt medelvärde', 'GM'], ['g.m.', 'GM'], ['med.', 'GM'], ['median value', 'GM'], ['medianvärde', 'GM'],
  ['geom. SD', 'GSD'], ['geom. std. dev.', 'GSD'], ['geometric std dev', 'GSD'], ['g.s.d.', 'GSD'], ['geom. std.avv.', 'GSD'], ['Geometrisk standardavvikelse', 'GSD'], ['σg', 'GSD'], ['sigma_g', 'GSD'],
  ['mean value', 'mean'], ['avg.', 'mean'], ['average value', 'mean'], ['medelv.', 'mean'], ['std. avvikelse', 'SD'], ['st.avv.', 'SD'],
  ['P 95', 'p95'], ['P-95', 'p95'], ['p_95', 'p95'], ['pct 95', 'p95'], ['percentil 95', 'p95'], ['95-percentil', 'p95'], ['95:e percentilen', 'p95'],
  ['Median, mg/L', 'GM'], ['Median mg/L', 'GM'], ['Mean, mg/(kg·d)', 'mean'], ['GM (mg/(kg·d))', 'GM'], ['SD mg L⁻¹', 'SD'], ['p2,5 (mg/L)', 'p2.5'], ['Mean (μ)', 'mean'], ['SD (σ)', 'SD'], ['Mean (n=12)', 'mean'], ['Median (95 % CI)', 'GM'],
  ...['mean depth', 'mean annual', 'Mean max', 'median age group', 'p-value', 'p<0.05', 'mean ± sd', 'Mean*', '%', '(mg/L)', 'ln', 'log Kd', 'n (%)', 'Kd (L/kg)', 'µg/L', '95 % CI'].map((heading) => [heading, '']),
  ['n', ''], ['min', ''], ['max', ''], ['unit', ''], ['', ''], ['P100', ''], ['P0', ''], ['pH', ''], ['meaning', ''], ['0', ''], ['sdx', ''],
]) same(`the heading "${heading}"`, T.meaning(heading), want);

/* ---- Tables as they come: titles, units, marks of thousands ----------------------- */

const whats = (text) => T.parse(text).columns.map(({ what }) => what);
const medians = (text) => T.convert(T.parse(text), 5).map(({ name, stats, error }) => [name, stats ? +stats.median.toPrecision(5) : error]);
{
  const t = T.parse('Table 3. Kd values, soils\t\t\n\nElement\tGM\tGSD\n\tL/kg\t-\nCs\t3\t2\nSr\t0.5\t0.2');
  same('a title over the heading is left out, and a line of units under it is part of it', [t.above, t.heading, t.rows, t.columns.map(({ what }) => what)], [1, ['Element', 'GM (L/kg)', 'GSD'], PLAIN, ['name', 'GM', 'GSD']]);
}
same('units in brackets', T.parse('Element\tGM\tGSD\n(-)\t(L/kg)\t(-)\nCs\t3\t2').columns.map(({ title }) => title), ['Element', 'GM (L/kg)', 'GSD (-)']);
same('a title with commas and a number over columns parted by blanks', [T.parse('Table 3, soil and sediment 2024\nElement GM GSD\nCs 3 2').above, short('Table 3, soil and sediment 2024\nElement GM GSD\nCs 3 2')], [1, [['Element', 'GM', 'GSD'], ['name', 'GM', 'GSD'], [PLAIN[0]]]]);
same('remarks over a CSV file', [T.parse('# by hand; see the report\n# 2024-01-01\nname,mean,sd\nCs,3,2\nSr,0.5,0.2').above, short('# by hand; see the report\n# 2024-01-01\nname,mean,sd\nCs,3,2\nSr,0.5,0.2')], [2, [['name', 'mean', 'sd'], ['name', 'mean', 'SD'], PLAIN]]);
same('of two lines of headings the one that says more', short('\tStockholm\t\tUppsala\t\nElement\tGM\tGSD\tGM\tGSD\nCs\t1\t2\t3\t4')[1], ['name', 'GM', 'GSD', '', '']);
same('percentiles under a title', [T.parse('Table 1\t\t\nElement\t5 %\t95 %\nCs\t1\t2').above, whats('Table 1\t\t\nElement\t5 %\t95 %\nCs\t1\t2')], [1, ['name', 'p5', 'p95']]);
same('numbers in percent are no heading', [short('Cs\t5 %\t10 %\nSr\t6 %\t11 %')[0], short('Element\tKd\tlow\thigh\nCs\t1\t5 %\t10 %\nSr\t2\t6 %\t11 %')[0]], [null, ['Element', 'Kd', 'low', 'high']]);
same('a row of words under the heading is a row', T.parse('Element\tGM\tGSD\nCs\tn/a\tn/a\nSr\t3\t2').rows.length, 2);
same('a semicolon in a note parts no cells', short('name,mean,sd,note\nCs,3,2,a;b\nSr,0.5,0.2,c')[2], [['Cs', '3', '2', 'a;b'], ['Sr', '0.5', '0.2', 'c']]);

same('thousands by commas, seen by the point in another number', medians('x\tGM\tGSD\nA\t12,500\t2.5\nB\t950\t2'), [['A', 12500], ['B', 950]]);
same('by points, and by blanks that hold', [medians('x;GM;GSD\nA;1.200,5;2\nB;12.500;2,5'), medians('x\tGM\tGSD\nA\t1\u00a0200,5\t2'), medians('A 12\u202f500 2')[0][0]], [[['A', 1200.5], ['B', 12500]], [['A', 1200.5]], 'A']);
same('a comma with nothing else to go by is a decimal mark', medians('x\tGM\tGSD\nA\t1,234\t2\nB\t2,500\t2'), [['A', 1.234], ['B', 2.5]]);
same('what a row is as a distribution of the page is without the marks', T.convert(T.parse('x\tGM\tGSD\nA\t12,500\t2.5'), 5)[0].values, { 'GM@1': { GM: '12500' }, 'GSD@2': { GSD: '2.5' } });
same('two numbers of a CSV file are not one', medians('x,GM,GSD\nA,100,2.5\nB,300,4.5'), [['A', 100], ['B', 300]]);
same('powers of ten between blanks', T.parse('Cs 3 × 10⁻⁵ 2\nSr 4·10^-6 2.5').rows, [['Cs', '3×10⁻⁵', '2'], ['Sr', '4·10^-6', '2.5']]);

same('a CV whose heading says percent', T.convert(T.parse('x\tGM\tCV (%)\na\t1\t30\nb\t1\t30 %\nc\t1\t12,5\nd\t1\t'), 5).map(({ stats, error }) => (stats ? +stats.cv.toPrecision(10) : error)), [0.3, 0.3, 0.125, 'A number is missing.']);
same('one whose heading does not', T.convert(T.parse('x\tGM\tCV\na\t1\t0.3'), 5).map(({ stats }) => +stats.cv.toPrecision(10)), [0.3]);
same('an sd in percent of a mean that is not is no sd', whats('x\tMean (mg/L)\tSD (%)\nA\t3\t20'), ['name', 'mean', '']);
same('nor is one in another unit', whats('x\tMean (mg/L)\tSD (µg/L)\tGSD\nA\t3\t2\t1.5'), ['name', 'mean', '', 'GSD']);
same('both in percent, or one that does not say', [whats('x\tMean (%)\tSD (%)\nA\t3\t2'), whats('x\tMean (mg/L)\tSD\nA\t3\t2')], [['name', 'mean', 'SD'], ['name', 'mean', 'SD']]);

same('a line break in a cell', short('name\tmean\tsd\n"Cs\n(soil)"\t3\t2\nSr\t0.5\t0.2')[2], [['Cs (soil)', '3', '2'], PLAIN[1]]);
same('and in a heading', T.parse('"name","Mean\r\n(mg/L)","SD"\r\n"Cs",3,2').columns.map(({ title, what }) => [title, what]), [['name', 'name'], ['Mean (mg/L)', 'mean'], ['SD', 'SD']]);
same('a quote that never ends takes nothing with it', T.parse('"abc\t3\t2\n"def\t1\t2').rows, [['"abc', '3', '2'], ['"def', '1', '2']]);
same('the names of a table with numbers for its rows', [whats('No.\tNuclide\tGM\tGSD\n1\tCs-137\t3\t2'), whats('No.\tGM\tGSD\tnote\n1\t3\t2\tok')], [['', 'name', 'GM', 'GSD'], ['name', 'GM', 'GSD', '']]);

/* ---- What the columns are ------------------------------------------------------- */

const label = (what) => ({ GM: 'gm', mu: 'μ', GSD: 'gsd', CV: 'CV' }[what] || what);
const problem = (...whats) => T.problem(whats.map((what) => ({ what })), label);
same('two that go together', [problem('name', 'mean', 'SD'), problem('p5', '', 'p95'), problem('p5', 'GM')], ['', '', '']);
same('one, none, three', [problem('name', 'mean'), problem('name', ''), problem('mean', 'SD', 'GM')],
  ['Choose what two of the columns are.', 'Choose what two of the columns are.', 'Choose two columns, not more: two numbers fix a lognormal.']);
same('the same twice', problem('GM', 'GM'), 'Two columns are both gm.');
same('two that say the same', problem('GSD', 'CV'), 'gsd and CV say the same thing, so they do not fix a lognormal together.');
same('a CV either way is one', [problem('CV', 'CV%'), problem('GM', 'CV%'), problem('CV%', 'GSD')], ['CV and CV% say the same thing, so they do not fix a lognormal together.', '', 'CV% and gsd say the same thing, so they do not fix a lognormal together.']);
same('a percentile with no number', problem('p', 'GM'), 'Give the percentile a number above 0 and below 100.');

/* ---- The rows worked out ----------------------------------------------------------- */

{
  const rows = T.convert(T.parse('name\tmean\tsd\nCs\t5\t2,5\nSr\t-1\t2\nI\t3\t\nU\tabc\t1\nPu\t7\t3'), 5);
  same('the names', rows.map((r) => r.name), ['Cs', 'Sr', 'I', 'U', 'Pu']);
  same('what is wrong with a row stands with it, and the others are worked out', rows.map((r) => r.error), ['', 'The mean must be above 0.', 'A number is missing.', 'The mean: “abc” is not a number.', '']);
  same('as the page works out one', rows[0].stats, M.resolve(['mean', 'SD'], { 'mean@1': { mean: '5' }, 'SD@2': { SD: '2.5' } }, 5).stats);
  same('what a row is as a distribution of the page', [rows[0].metrics, rows[0].values], [['mean', 'SD'], { 'mean@1': { mean: '5' }, 'SD@2': { SD: '2,5' } }]);
}
{
  const [row] = T.convert(T.parse('Kd\tP5\tP95\nCs\t1\t10'), 5);
  const want = M.resolve(['percentile'], { 'percentile@1': { p: '5', x: '1' }, 'percentile@2': { p: '95', x: '10' } }, 5);
  same('two percentiles', [row.metrics, row.stats], [['percentile'], want.stats]);
  const [two] = T.convert(T.parse('Kd\tmean\tP95\nCs\t5\t12'), 5);
  same('a mean and a percentile that two lognormals have: the narrower, and it says there are two', [two.several, +two.stats.sigma.toFixed(6)], [2, 0.667814]);
  same('rows with no names are numbered', T.convert(T.parse('5 2\n6 3'), 5).map((r) => r.name), ['1', '2']);
  same('a CV in percent', +T.convert(T.parse('x\tGM\tCV\na\t1\t30 %'), 5)[0].stats.cv.toPrecision(12), 0.3);
}

/* ---- Tables as text ------------------------------------------------------------------- */

const ROWS = [['Name', 'μ', 'mean'], ['a\tb', 0.1, 1234.5], ['c "d"', NaN, undefined], ['e;f', -2e-7, 3]];
same('a number as a cell: fifteen digits, which is where 0.1 + 0.2 is 0.3', [0.1 + 0.2, 1 / 3, 2 / 3 * 1e20, 1e-300, 0, -0].map((v) => T.cellText(v)), ['0.3', '0.333333333333333', '66666666666666700000', '1e-300', '0', '0']);
same('and one that is none', [NaN, Infinity, null, undefined, 'text'].map((v) => T.cellText(v)), ['', '', '', '', 'text']);
same('for a spreadsheet', T.forSpreadsheet(ROWS, '.'), 'Name\tμ\tmean\na b\t0.1\t1234.5\nc "d"\t\t\ne;f\t-2e-7\t3');
same('with decimal commas', T.forSpreadsheet(ROWS, ',').split('\n')[1], 'a b\t0,1\t1234,5');
const quote = (cell) => `"${cell.replace(/"/g, '""')}"`;
same('a CSV file', T.csv(ROWS, '.', quote), '\uFEFF"Name","μ","mean"\r\n"a\tb","0.1","1234.5"\r\n"c ""d""","",""\r\n"e;f","-2e-7","3"');
same('with decimal commas, and semicolons between the cells', T.csv(ROWS, ',', quote).split('\r\n')[1], '"a\tb";"0,1";"1234,5"');
for (const mark of ['.', ',']) {
  const back = T.parse(T.csv([['name', 'GM', 'GSD'], ['a, b', 3.25, 2.5], ['c', 0.001, 7]], mark, quote));
  same(`that file read back, with the mark ${mark}`, T.convert(back, 5).map((r) => [r.name, +r.stats.median.toPrecision(12), +r.stats.gsd.toPrecision(12)]), [['a, b', 3.25, 2.5], ['c', 0.001, 7]]);
}

for (const f of failures) console.log(`FAIL  ${f}`);
console.log(`${checks - failures.length} of ${checks} checks passed`);
process.exitCode = failures.length ? 1 : 0;

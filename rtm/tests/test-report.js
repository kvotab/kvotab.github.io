#!/usr/bin/env node
/* ==========================================================================
   A REPORT OF A MODEL, ITS TABLES AND ITS PAGE (rtm/js/rtm-report.js), in Node

   What a model's text says as tables, of each kind of line it can have; the
   numbers of a chart cut to what a sheet holds; and the page: its figures and
   tables numbered, a table that belongs to a figure saying which, and nothing
   that a text, a name or a comment holds read as markup or as style. How the
   page fills one, shows it and prints it is test-ui-report.py's to prove.

     node rtm/tests/test-report.js
   ========================================================================== */
'use strict';

const path = require('path');

const root = path.join(__dirname, '..', '..');
const load = (f) => require(path.join(root, f));
const M = load('rtm/js/rtm-model.js');
global.RtmModel = M;
const E = load('rtm/js/rtm-equations.js');
const { RTM_EXAMPLES } = load('rtm/js/rtm-examples.js');
const R = load('rtm/js/rtm-report.js');

let checks = 0;
const failed = [];
function check(label, got, want = true) {
  checks += 1;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? '  ok ' : '  FAIL'} ${label}${ok ? '' : `\n         got  ${JSON.stringify(got)}\n         want ${JSON.stringify(want)}`}`);
  if (!ok) failed.push(label);
}
/** HTML as it is read, a power as ^. */
const read = (html) => html.replace(/<sup>/g, '^').replace(/<\/?[a-z][^>]*>/g, '').replace(/\u00a0/g, ' ');

// ---------------------------------------------------------------- numbers and words

check('a number to four figures, written out from a thousandth to a million, else with a power of ten',
  [0, 1, 0.5, 0.001234567, 0.0001234567, 12.34567, 9999.7, 12345.67, 999999, 1e6, -2.5e-8, 1e-9, Infinity, -Infinity, NaN, null].map((v) => read(R.number(v))),
  ['0', '1.000', '0.5000', '0.001235', '1.235 × 10^−4', '12.35', '10000', '12346', '999999', '1.000 × 10^6', '−2.500 × 10^−8', '1.000 × 10^−9', '∞', '−∞', '', '']);
check('  a time or a distance without the noughts that only say how many figures there are', [0.5, 1, 1e-9, 2.5e6, 0.0025].map((v) => read(R.number(v, true))), ['0.5', '1', '10^−9', '2.5 × 10^6', '0.0025']);
check('a number typed in a line of words, its figures as they were typed', ['k = 2.2e-7', 'at 1E+06 s, 1e-10', 'm=-3.0e2', '1e5*[A]'].map((v) => read(R.powers(v))),
  ['k = 2.2 × 10^−7', 'at 10^6 s, 10^−10', 'm=−3.0 × 10^2', '10^5*[A]']);
check('  and what only looks like one is left', ['Fe2e3x', 'a1e5', '2e5.5', 'e-3', '3 e-3'].map((v) => R.powers(v)), ['Fe2e3x', 'a1e5', '2e5.5', 'e-3', '3 e-3']);
check('a heading with a capital, unless it begins with a name of the model, or with what is no plain word',
  ['time (s)', 'distance from the left-hand face (m)', 'log molality', 'kd (1/s)', 'pH', 'x (m)', 'tot(Ca) (mol/kgw)', 'k1', 'rate, at the end', 'dye', 'Ca+2', 'slow, at first', 'slow'].map((h) => R.capital(h, new Set(['kd', 'dye', 'slow, at first']))),
  ['Time (s)', 'Distance from the left-hand face (m)', 'Log molality', 'kd (1/s)', 'pH', 'x (m)', 'tot(Ca) (mol/kgw)', 'k1', 'Rate, at the end', 'dye', 'Ca+2', 'slow, at first', 'Slow']);

// ---------------------------------------------------------------- what a text says

const TEXT = `## A column  # of its own
# What it is.
<SETTINGS>
MODE = transport
CELLS = 10

<SPECIES>
H+      1.68046985326473e-8   D=9.3e-9  left=1e-7     # the acid
Ca+2    1e-3                  D=1e-9    left=2.5e-3   a=5  b=0.165
Calcite 0.05                  mineral                 # <b>white</b>
X       0                     R=Rf                    # held back

<EQUILIBRIUM>
H2O <=> H+ + OH-,             logK = -14.0000000
CO3-2 + H+ <=> HCO3-,         logK = 10.329, dH = -14.9   # by phreeqc.dat
 <=> Fe+3 + e-,               analytic = 1 2 3

<REACTIONS>
Calcite => Ca+2 + CO3-2,      r = kc*(1 - SR(Calcite))  # far from equilibrium
X = Y, kf = 1e-3, kr = 2e-4
# only a remark

<PARAMETERS>
Rf   all    4
kc   0-4    1e-9      # the first half
kc   5-9    0  matrix

<DATA>
time H+
1    1e-7

<PHASES>
`;
const { tables, others } = R.sections(TEXT, { time: 's', amount: 'mol/kgw' });
check('a table to each section that is a list, and what else the text has by name', [tables.map((t) => t.title), others],
  [['The species, amounts in mol/kgw', 'What is held at equilibrium', 'The reactions', 'The parameters'], ['<DATA>']]);
check('the species: what each starts at and what comes in, its D and its remark; the rest as it is written',
  [tables[0].head, tables[0].rows], [['Species', 'At the start', 'At the left end', 'D (m²/s)', 'What else is given', 'Remark'],
    [['H+', 1.68046985326473e-8, '1e-7', '9.3e-9', '', 'the acid'], ['Ca+2', '1e-3', '2.5e-3', '1e-9', 'a = 5, b = 0.165', ''],
      ['Calcite', '0.05', '', '', 'mineral', '<b>white</b>'], ['X', '0', '', '', 'R = Rf', 'held back']]]);
check('  a number of more figures than are typed by hand is a number, to be written to four', typeof tables[0].rows[0][1], 'number');
check('the equilibria: log K in a column of its own, what else in another, with nothing on the left as it was typed',
  [tables[1].head, tables[1].rows], [['Relation', 'log K', 'What else is given', 'Remark'],
    [[{ equation: 'H2O ⇌ H+ + OH-' }, -14, '', ''], [{ equation: 'CO3-2 + H+ ⇌ HCO3-' }, '10.329', 'dH = -14.9', 'by phreeqc.dat'], [{ equation: '⇌ Fe+3 + e-' }, '', 'analytic = 1 2 3', '']]]);
check('the reactions, the sign in the middle as it was meant', tables[2].rows,
  [[{ equation: 'Calcite → Ca+2 + CO3-2' }, 'r = kc*(1 - SR(Calcite))', 'far from equilibrium'], [{ equation: 'X = Y' }, 'kf = 1e-3, kr = 2e-4', '']]);
check('the parameters, and where each value holds', [tables[3].head, tables[3].rows], [['Parameter', 'Where', 'Value', 'Remark'],
  [['Rf', '', '4', ''], ['kc', 'cells 0-4', '1e-9', 'the first half'], ['kc', 'cells 5-9, in the rock', '0', '']]]);
check('  a column that says nothing in any row is left out', R.sections('<SPECIES>\nA 1\nB 0\n').tables, [{ title: 'The species', head: ['Species', 'At the start'], rows: [['A', '1'], ['B', '0']] }]);
check('a text with none of them, or with nothing in it', [R.sections('# only words'), R.sections('')], [{ tables: [], others: [] }, { tables: [], others: [] }]);

// ---------------------------------------------------------------- the numbers of a figure

const line = (n, x = (i) => i) => Array.from({ length: n }, (_, i) => [x(i), i]);
const xs = (rows) => rows.map((r) => r[0]);
check('some rows of a long table: even steps, the first and the last among them', xs(R.some(line(1001), 11)), [0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);
check('  of steps that are not even, those nearest to even ones', xs(R.some([0, 1, 2, 3, 4, 5, 48, 51, 60, 99, 100].map((x) => [x, 0]), 5)), [0, 5, 51, 60, 100]);
check('  along a log axis even in the logarithm, with where it started, which that axis cannot show',
  xs(R.some([[0, 0], ...line(701, (i) => 10 ** (i / 100 - 3))], 9, { log: true, from: 1e-3, to: 1e4 })).map((x) => Number(x.toPrecision(3))), [0, 0.001, 0.01, 0.1, 1, 10, 100, 1000, 10000]);
check('  only of the part of the axis that is drawn', xs(R.some(line(1001), 5, { from: 200, to: 600 })), [0, 200, 333, 467, 600]);
check('  all of them where there are no more than asked for', xs(R.some(line(4), 5)), [0, 1, 2, 3]);
for (const most of [3, 7, 11]) {
  for (const n of [12, 50, 999]) {
    for (const log of [false, true]) {
      const got = R.some(line(n, (i) => i ** 2), most, { log });
      if (got.length > most || got[0][0] !== 0 || got.at(-1)[0] !== (n - 1) ** 2 || xs(got).some((x, i, a) => i && x <= a[i - 1])) check(`  ${most} of ${n}${log ? ', log' : ''}`, xs(got), 'in order, no more than asked for');
    }
  }
}

check('what headings end in is said once: a unit, a place, both', [['A (mol/L)', 'B (mol/L)'], ['A at cell 0 (1 m)', 'pH at cell 0 (1 m)'], ['A (mol/L) at cell 0 (1 m)', 'B (mol/L) at cell 0 (1 m)'], ['A at cell 0', 'A at cell 9'],
  ['A (mol/L)', 'B'], ['SI(Calcite)', 'SI(Gypsum)'], ['A (mol/L)']].map((h) => R.sharedWords(R.shared(h))), ['in mol/L', 'at cell 0 (1 m)', 'in mol/L, at cell 0 (1 m)', '', '', '', '']);

const chart = (n, k, head = (j) => `S${j} (mol/L) at cell 0 (0.5 m)`) => ({ head: ['time (s)', ...Array.from({ length: k }, (_, j) => head(j))], rows: Array.from({ length: n }, (_, i) => [i, ...Array.from({ length: k }, (__, j) => i * j)]) });
const brief = (blocks) => blocks.map((b) => (b.table ? [b.table.head.length, b.table.rows.length, b.says] : b.p));
check('a short table whole, a long one a row here and there, which it says', [R.numbers(chart(25, 2), { of: 'time', what: 'time' }), R.numbers(chart(2600, 2), { of: 'time', what: 'time' })].map(brief),
  [[[3, 25, 'in mol/L, at cell 0 (0.5 m)']], [[3, 11, 'in mol/L, at cell 0 (0.5 m); 11 of 2,600 times']]]);
check('  the headings without what is said over them', R.numbers(chart(3, 2), { of: 'time' })[0].table.head, ['time (s)', 'S0', 'S1']);
check('more columns than stand beside each other go on in the next table, with the first column', brief(R.numbers(chart(5, 9), { of: 'time' })), [[8, 5, 'in mol/L, at cell 0 (0.5 m)'], [3, 5, 'its further columns']]);
check('  and more than there is any reading of are not there, which is said', brief(R.numbers(chart(5, 22), { of: 'time' })), ['The numbers of this figure are in 22 columns, more than a sheet has room for: a workbook saved from its tab has them.']);
{
  // Measured between the cells: rows of their own, blank but for them.
  const rows = [...Array.from({ length: 20 }, (_, i) => [i + 0.5, i, null]), ...Array.from({ length: 20 }, (_, i) => [i + 1, null, i])].sort((a, b) => a[0] - b[0]);
  const [b] = R.numbers({ head: ['distance (m)', 'A', 'A, measured'], rows }, { of: 'profile', what: 'cell' });
  check('of rows with a point measured between two cells and those of the cells, the cells\'', [b.table.head, b.table.rows.length, b.says], [['distance (m)', 'A'], 11, '11 of 20 cells']);
}
const points = (n) => ({ head: ['column', ...Array.from({ length: 9 }, (_, j) => `c${j}`)], rows: Array.from({ length: n }, (_, i) => [i % 2 ? 'pH' : 'Ca+2', ...Array(9).fill(i)]) });
check('where the first column does not tell the rows apart, all the columns stand in one table; and of many such rows none is picked', [brief(R.numbers(points(10), { of: 'fit' })), brief(R.numbers(points(2400), { of: 'fit' }))],
  [[[10, 10, '']], ['The numbers of this figure are in 2,400 rows, more than a sheet has room for: a workbook saved from its tab has them.']]);
check('no table of no rows, or of one column', [R.numbers({ head: ['time', 'A'], rows: [] }, { of: 'time' }), R.numbers({ head: ['time'], rows: [[1]] }, { of: 'time' })], [[], []]);
check('a table that goes with one: the place its columns are of said once, blank columns left out',
  R.besides({ head: ['species', 'where it starts (mol/L) at cell 0 (1 m)', 'where it ends (mol/L) at cell 0 (1 m)', 'when it settles (s)', 'note'], rows: [['A', 1, 2, 3, null]] }, 'Every species'),
  { table: { head: ['species', 'where it starts', 'where it ends', 'when it settles (s)'], rows: [['A', 1, 2, 3]] }, says: 'Every species, in mol/L, at cell 0 (1 m).' });

// ---------------------------------------------------------------- the page

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"><text>a → b</text></svg>';
const figure = (key, says) => ({ figure: { svg, width: 600, height: 300 }, says, alt: says, key });
const it = { title: 'Lime & water', of: 'A. Writer · 2026-12-27', notes: 'First line\nand more', mind: ['It stopped at 1e-3 s.'], by: 'Reactive Transport 1', names: new Set(['dye']), parts: [
  { title: 'The model', blocks: [{ p: 'k is 2.2e-7.' }, { list: ['one', 'two'] }, { pre: 'a   b' }, { table: { head: ['Species', 'Start'], rows: [['A', '1e-3'], ['B', '-0.5']] }, says: 'The species.' }] },
  { title: 'Results', blocks: [figure('time', 'A against time.'), { table: { head: ['time (s)', 'dye', 'note'], rows: [[0, 1.5e-7, null], [1, -2, null]] }, of: 'time', says: 'in mol/L' }, figure('profile', 'A along it.')] },
  { title: 'The fit', blocks: [figure('fit', 'The fit.'), { table: { head: ['n', 'v'], rows: [[1, 2]] }, of: 'fit' }, { h: 'How it was made' }, { pairs: [['Runs', '20, in 1e-1 s'], ['Two', 'lines\nof it']] }] },
  { title: 'The text', blocks: [{ text: '## Lime\n<SPECIES>\nA  1   # <i>x</i>\n' }] }] };
const page = R.page(it);
const between = (html, a, b) => html.split(a).slice(1).map((s) => read(s.split(b)[0]));
check('the figures are numbered as they come, and a table that has the numbers of one says which', [between(page, '<figcaption>', '</figcaption>'), between(page, '<caption>', '</caption>')],
  [['Figure 1. A against time.', 'Figure 2. A along it.', 'Figure 3. The fit.'], ['Table 1. The species.', 'Table 2. The numbers of Figure 1, in mol/L.', 'Table 3. The numbers of Figure 3.']]);
check('the parts, each under its heading, and one in a part', [between(page, '<h2', '</h2>').map((s) => s.replace(/^[^>]*>/, '')), between(page, '<h3', '</h3>').map((s) => s.replace(/^[^>]*>/, ''))], [['The model', 'Results', 'The fit', 'The text'], ['How it was made']]);
check('over it all the title, who and when, what to know first and what the writer has to say', [between(page, '<h1>', '</h1>'), between(page, '<p class="of">', '</p>'), between(page, '<div class="mind">', '</div>'), between(page, '<p class="notes">', '</p>')],
  [['Lime &amp; water'], ['A. Writer · 2026-12-27'], ['To know before the numbers are used.It stopped at 10^−3 s.'], ['First line\nand more']]);
const cells = between(page, '<tbody>', '</tbody>').map((s) => s.trim());
check('numbers as paper has them, those typed too; a heading with a capital, and the model\'s own names as they are', [cells[0], cells[1], between(page, '<thead>', '</thead>')], [['A10^−3', 'B−0.5'].join('\n'), ['01.500 × 10^−7', '1−2.000'].join('\n'), ['SpeciesStart', 'Time (s)dye', 'NV'].map((h, i) => (i === 2 ? 'nv' : h))]);
check('numbers to the right, words to the left', [/<th scope="col" class="words">Species<\/th><th scope="col">Start<\/th>/.test(page), /<td>1.500/.test(page)], [true, true]);
check('a figure is a picture of its own in the page, with words for whoever cannot see it', [page.match(/<img [^>]*>/g).map((s) => s.replace(/base64,[^"]+/, 'base64,…')),
  Buffer.from(/base64,([^"]+)/.exec(page)[1], 'base64').toString('utf8') === svg], [['A against time.', 'A along it.', 'The fit.'].map((s) => `<img src="data:image/svg+xml;base64,…" width="600" alt="${s}">`), true]);
check('the text, its lines numbered', between(page, '<li data-n="', '</li>').map((s) => s.replace('">', ' ')), ['1 ## Lime', '2 &lt;SPECIES&gt;', '3 A  1   # &lt;i&gt;x&lt;/i&gt;']);
check('a heading keeps what stands under it on its sheet: a figure, or a table that is not cut', [/<h2 style="--keep: 360px">Results/.test(page), /<h3 style="--keep: \d+px">How it was made/.test(page), /<h2>The text/.test(page)], [true, true, true]);
check('a short table is whole on a sheet, a long one may go on on the next, its headings again', [12, 13].map((n) => /class="scroll whole"/.test(R.page({ title: 'T', parts: [{ title: 'P', blocks: [{ table: { head: ['a', 'b'], rows: line(n) }, says: 'S' }] }] }))), [true, false]);
check('  the last of a long text together on a sheet, that none of them stands there alone', [8, 9, 30].map((n) => between(R.page({ title: 'T', parts: [{ title: 'P', blocks: [{ text: Array(n).fill('A 1').join('\n') }] }] }), '<ol class="text', '</ol>')
  .map((s) => [s.startsWith(' whole'), s.split('\n').length])), [[[true, 8]], [[false, 5], [true, 4]], [[false, 26], [true, 4]]]);
{
  const type = (longest) => (/<ol class="text whole"(?: style="--k: ([\d.]+)")?>/.exec(R.page({ title: 'T', parts: [{ title: 'P', blocks: [{ text: `A 1\n${'x'.repeat(longest)}` }] }] })) || [])[1] || '1';
  check('long lines of a text in smaller type, and no smaller than can be read', [80, 106, 120, 400].map(type), ['1', '1', '0.88', '0.80']);
}

// Whatever a model holds is words, and nothing else.
const EVIL = '"></style></script><script>alert(1)</script><img src=x onerror=alert(1)>\\" } body { display:none } /*';
const all = R.page({ title: EVIL, of: EVIL, notes: EVIL, mind: [EVIL], by: EVIL, sheet: `${EVIL}\nand`, parts: [{ title: EVIL, blocks: [{ p: EVIL }, { list: [EVIL] }, { h: EVIL }, { pre: EVIL }, { pairs: [[EVIL, EVIL]] }, { text: EVIL },
  { table: { head: [EVIL, EVIL], rows: [[EVIL, { equation: EVIL }]] }, says: EVIL, after: EVIL }, { figure: { svg, width: 1, height: 1 }, says: EVIL, alt: EVIL }] }] });
{
  // The page without its style and without what stands in quotes in a tag: what is left of the tags is the page's own.
  const bare = all.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[a-z][^<>]*>/g, (tag) => tag.replace(/"[^"]*"/g, '""'));
  const tags = [...bare.matchAll(/<([a-z0-9]+)([^<>]*)>/g)];
  check('a title, a name, a remark or a line that holds markup is written out as it stands', [tags.filter((t) => t[1] === 'script').length, tags.filter((t) => t[1] === 'img').length, tags.filter((t) => /\son[a-z]+=/.test(t[2])).length,
    all.split('&lt;img src=x onerror=alert(1)&gt;').length - 1 >= 14], [0, 1, 0, true]);
}
{
  const style = /<style>([\s\S]*?)<\/style>/.exec(all)[1];
  // Every string of the style closed, and nothing of the title outside of one.
  const bare = style.replace(/"(?:[^"\\\n]|\\.)*"/g, '""').replace(/\/\*[\s\S]*?\*\//g, '');
  check('  and in the style, where the title stands at the foot of every sheet, it is a string', [/alert|display:none \}/.test(bare), (bare.match(/\{/g) || []).length === (bare.match(/\}/g) || []).length, bare.includes('"') && !/""/.test(bare)], [false, true, false]);
}
/** What of a page is left open at its end, and how many of its parts are closed out of their turn. */
function closing(html) {
  const open = [];
  let crossed = 0;
  for (const [, close, tag, rest] of html.replace(/<style>[\s\S]*?<\/style>/, '').matchAll(/<(\/?)([a-z0-9]+)([^<>]*)>/g)) {
    if (['meta', 'img', 'br'].includes(tag) || rest.endsWith('/')) continue;
    if (!close) open.push(tag); else if (open.pop() !== tag) crossed += 1;
  }
  return [open, crossed];
}
/** Whether a page fetches anything, and whether anything in it runs. */
const reaching = (html) => [/(?:src|href)="(?!data:)/.test(html), /url\(|@import|<script|<link| on[a-z]+=/.test(html)];
check('every part of the page is closed, and in its turn', closing(page), [[], 0]);
check('nothing is fetched from anywhere, and nothing in it runs', reaching(page), [false, false]);

// The equations of a model (rtm-equations.js), as rtm-ui-report.js puts them in: a heading for each part of them.
for (const example of ['redoxplume', 'matrixtracer']) {
  const { text } = RTM_EXAMPLES.find((e) => e.id === example);
  const parts = E.of(text, M.compile(text));
  const written = R.page({ title: 'T', parts: [{ title: 'Its equations', blocks: parts.flatMap((p) => [{ h: p.title }, { equations: p }]) }] });
  const heads = between(written, '<h3', '</h3>').map((s) => s.replace(/^[^>]*>/, ''));
  check(`the equations of a model, each part of them under its heading: ${example}`, [heads.length > 3, heads], [true, parts.map((p) => p.title)]);
  check('  every equation there is, as MathML', (written.match(/<math[ >]/g) || []).length >= parts.reduce((sum, p) => sum + p.rows.reduce((n, r) => n + r.eqs.length, 0), 0));
  check('  a heading keeps the first of them on its sheet', (written.match(/<h3 style="--keep: \d+px">/g) || []).length, parts.length);
  check('  every part closed, nothing fetched and nothing that runs', [closing(written), reaching(written)], [[[], 0], [false, false]]);
}
check('a page of nothing but a title', /<h1>T<\/h1>/.test(R.page({ title: 'T', parts: [] })));

console.log(`\n${checks - failed.length} of ${checks} checks passed`);
if (failed.length) { console.log(`FAILED: ${failed.join('; ')}`); process.exitCode = 1; }

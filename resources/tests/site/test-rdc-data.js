/* rdc.html's model (rdc/js/rdc.js) and the ICRP 107 data built into
   the page, in Node.

     node resources/tests/site/test-rdc-data.js

   rdc.js is run as the page runs it, a classic script after rndecaydata.js,
   rndatatree.js, ode-core.js and facsimile-solver.js, in a context of its own.

   - the data: every radionuclide of the element list (rndatatree.js) once,
     each with a record (rndecaydata.js) whose half-life, energies and
     branches are numbers in range, whose daughters have records too, and
     whose branches add up to no more than one but for rounding in the file;
   - the decay: a nuclide and a chain of two against their exact solutions,
     shares that add up to a little over one scaled back, the units of time
     and the time scale a chain opens with, moles per becquerel, the
     quantities the chart shows, a log axis's points and the CSV export;
   - the chain drawn: U-238's circles and arrows, the text on an arrow, and
     the cells of the periodic table in an element's box;
   - the numbers typed into the page's fields.

   Exit status 0 when every check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..', '..');
const page = vm.createContext({ console });
for (const file of ['resources/js/rndecaydata.js', 'resources/js/rndatatree.js', 'resources/js/ode-core.js',
                    'resources/js/facsimile-solver.js', 'rdc/js/rdc.js']) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), page, { filename: path.basename(file) });
}
const P = (expr) => vm.runInContext(expr, page);

let pass = 0, fail = 0;
function check(label, got, want) {
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log(`ok    ${label}`); } else { fail++; console.log(`FAIL  ${label}\n      got ${JSON.stringify(got)}${typeof want === 'function' ? '' : `\n      want ${JSON.stringify(want)}`}`); }
}
const near = (want, rel) => (got) => Number.isFinite(got) && Math.abs(got - want) <= rel * Math.max(1, Math.abs(want));

// ── The data ─────────────────────────────────────────────────────────────────
const names = P('collectRadionuclideNames(datatree)');
check('the element list has 1,252 radionuclides, as the page says', names.length, 1252);
check('... each once', names.filter((n, i) => names.indexOf(n) !== i), []);
check('... each with a record in rndecaydata.js', names.filter((n) => !P(`icrpRn(${JSON.stringify(n)})`)), []);

const problems = [], rounded = [], incomplete = [];
for (const name of names) {
  const rn = P(`icrpRn(${JSON.stringify(name)})`);
  if (rn.Halflife !== 'Stable' && !(Number(rn.Halflife_y) > 0)) problems.push(`${name}: half-life ${rn.Halflife_y}`);
  for (const field of ['Alpha_energy', 'Electron_energy', 'Photon_energy']) {
    if (rn[field] !== undefined && !(Number(rn[field]) >= 0)) problems.push(`${name}: ${field} ${rn[field]}`);
  }
  let total = 0;
  for (const branch of rn.Progenies || []) {
    const share = Number(branch.br);
    if (!(share >= 0 && share <= 1)) problems.push(`${name}: share ${branch.br} to ${branch.name}`);
    else total += share;
    if (branch.name !== 'SF' && !P(`icrpRn(${JSON.stringify(branch.name)})`)) problems.push(`${name}: no record of its daughter ${branch.name}`);
  }
  if (total > 1.001) problems.push(`${name}: shares add up to ${total}`);
  else if (total > 1 + 1e-6) rounded.push(name);
  else if (total > 0 && total < 0.999) incomplete.push(name);
}
check('every half-life, energy and share is a number in range, every daughter has a record, and no shares add up to more than 1.001', problems, []);
console.log(`      (${rounded.length} add up to a little over one, which the chart scales back; ${incomplete.length} to under 0.999)`);

check('a radionuclide decays; a stable nuclide, and one with no half-life, do not',
  P(`[decays(icrpRn('Cs-137')), decays({ Halflife: 'Stable', Halflife_y: 1 }), decays({ Halflife: '1 y', Halflife_y: 0 })]`), [true, false, false]);
const source = P('searchSource(datatree)');
check('the search offers every radionuclide under its element, then the elements',
  [source.length, source[0], source[source.length - 1]],
  [names.length + 118, { label: 'H-3', category: 'Hydrogen' }, { label: 'Oganesson', category: 'Element' }]);

// ── The decay ────────────────────────────────────────────────────────────────
const LN2 = Math.log(2);
function solve(records, y0, tEnd) {
  page.__args = { records, y0, tEnd };
  const res = P(`(() => { const a = __args; const A = decayMatrix(a.records.map(r => r.name), a.records);
    return solveDecayChain(A, a.y0, a.tEnd, { rtol: 1e-8, atol: 1e-12 }); })()`);
  return res.yout.map((series) => series[series.length - 1]);
}
check('one nuclide: half of its activity is left after a half-life',
  solve([{ name: 'P', Halflife_y: 10, Progenies: [] }], [100], 10)[0], near(50, 1e-5));
{
  const lp = LN2 / 2, ld = LN2 / 8, t = 5;
  const bateman = 100 * ld / (ld - lp) * (Math.exp(-lp * t) - Math.exp(-ld * t));
  const [p, d] = solve([{ name: 'P', Halflife_y: 2, Progenies: [{ name: 'D', br: 1 }] }, { name: 'D', Halflife_y: 8, Progenies: [] }], [100, 0], t);
  check('a chain of two: the parent as e^-λt, the daughter by Bateman\'s equation', [p, d], ([gp, gd]) => near(100 * Math.exp(-lp * t), 1e-5)(gp) && near(bateman, 1e-5)(gd));
  check('... 15.7214 Bq of the daughter', bateman, near(15.721436067628932, 1e-12));
}
{
  const [, d] = solve([{ name: 'P', Halflife_y: 1000, Progenies: [{ name: 'D', br: 1 }] }, { name: 'D', Halflife_y: 1, Progenies: [] }], [100, 0], 20);
  check('a short-lived daughter grows into equilibrium with its parent', d, near(100 * Math.exp(-LN2 / 1000 * 20) * (LN2 / 1) / (LN2 / 1 - LN2 / 1000), 1e-5));
}
{
  page.__records = [
    { name: 'P', Halflife_y: 1, Progenies: [{ name: 'A', br: 0.7000035 }, { name: 'B', br: 0.3000015 }] },
    { name: 'A', Halflife_y: 2, Progenies: [] }, { name: 'B', Halflife_y: 4, Progenies: [] },
    { name: 'Q', Halflife_y: 1, Progenies: [{ name: 'A', br: 0.7 }, { name: 'B', br: 0.302 }] }];
  const A = P(`decayMatrix(__records.map(r => r.name), __records)`);
  check('shares of a parent that add up to a little over one are scaled back to one',
    [A[1][0] / (LN2 / 2), A[2][0] / (LN2 / 4)], ([a, b]) => near(0.7, 1e-12)(a) && near(0.3, 1e-12)(b) && Math.abs(a + b - 1) < 1e-12);
  check('... and those over 1.001 are left as they are', [A[1][3] / (LN2 / 2), A[2][3] / (LN2 / 4)], ([a, b]) => near(0.7, 1e-12)(a) && near(0.302, 1e-12)(b));
  check('a member loses its own activity at its decay constant', [A[0][0], A[1][1], A[2][2]], [-LN2, -LN2 / 2, -LN2 / 4]);
}

/* The units of time, to the last bit as the page has always worked them out. */
const Y = P('YEAR_DAYS');
check('the year is the tropical year of rndecaydata.js', Y, 365.242196);
check('the years in a second, a minute, an hour, a day and a year',
  P(`['second', 'minute', 'hour', 'day', 'year'].map(yearsIn)`), [1 / 60 / 60 / 24 / Y, 1 / 60 / 24 / Y, 1 / 24 / Y, 1 / Y, 1]);
check('the seconds, minutes, hours and days in a year',
  P(`['second', 'minute', 'hour', 'day', 'year'].map(perYear)`), [Y * 24 * 60 * 60, Y * 24 * 60, Y * 24, Y, 1]);
check('a unit the chart does not know counts as years', P(`[yearsIn('fortnight'), perYear('fortnight')]`), [1, 1]);
check('a chain opens on the largest unit in which its start\'s half-life is more than one',
  P(`[30 / (YEAR_DAYS * 24 * 60), 30 / (YEAR_DAYS * 24 * 60 * 60), 2 / YEAR_DAYS, 4.468e9, 1e-12].map(y => chooseDefaultTimeScale(y).unit)`),
  ['minute', 'second', 'day', 'year', 'second']);
check('... and says how many of it', P(`chooseDefaultTimeScale(0.5).value`), 0.5 * Y);

check('moles in a becquerel of a nuclide with a half-life of a year: a year of seconds over ln 2 atoms',
  P('molesPerBq({ Halflife_y: 1 }) * AVOGADRO * Math.log(2)'), near(86400 * 365.242196, 1e-12));
{
  const rec = { Halflife_y: 30, Alpha_energy: 1, Electron_energy: 0.25, Photon_energy: 0.5, DCC_ing: 1.3e-8 };
  page.__rec = rec;
  check('the quantities on the chart, for a becquerel: Bq, mol, MeV/s and a dose coefficient',
    P(`['Bq', 'Mole', 'Total_energy', 'DCC_ing'].map(u => quantityFactor(__rec, u))`), [1, P('molesPerBq(__rec)'), 1.75, 1.3e-8]);
}
{
  const out = P(`prepareDataForXAxis([{ x: [0, 1, 2], y: [4, 5, 6], name: 'a' }], 'log')`);
  check('a log axis leaves out the point at no time, and the values stay with their times', out, [{ x: [1, 2], y: [5, 6], name: 'a' }]);
  check('a linear axis keeps every point', P(`prepareDataForXAxis([{ x: [0, 1], y: [4, 5] }], 'linear')`), [{ x: [0, 1], y: [4, 5] }]);
}
{
  const csv = P(`chartCsv({ source: 'ICRP 107', settings: null, quantity: 'Bq', timeunit: 'year', names: ['Sr-90', 'Y-90'],
    inventory: [1000, 0], traces: [{ x: [0, 1], y: [1000, 975.6] }, { x: [0, 1], y: [0, 975.5] }] })`);
  check('the CSV export: a byte-order mark, where the data come from, the inventories, then a row for each time',
    csv.split('\r\n'), ['\ufeffRDC export', 'Data source,ICRP 107', 'Quantity,Bq', 'Time unit,year',
      'Initial inventories (Bq),1000.00000000,0.00000000000', '', 'Time (year),Sr-90 - Bq,Y-90 - Bq',
      '0.00000000000,1000.00000000,0.00000000000', '1.00000000000,975.600000000,975.500000000']);
  check('... with ENSDF\'s chain settings, and text with a comma quoted',
    P(`chartCsv({ source: 'ENSDF 2026-01, read', settings: { branch: { text: 'All branches' }, life: { text: 'Over 1 s' } }, quantity: 'Bq', timeunit: 'day', names: [], inventory: [], traces: [] })`).split('\r\n').slice(1, 3),
    ['Data source,"ENSDF 2026-01, read"', 'Chain settings,All branches,Over 1 s']);
}

// ── The chain drawn ──────────────────────────────────────────────────────────
check('a share on an arrow: in whole percent, in tenths, or as a power of ten',
  P(`[formatBR(0.37), formatBR(0.012), formatBR(3e-6)]`), ['37%', '1.2%', '3.0\u00d710\u207b\u2074%']);
check('a share from ENSDF says what is known of it',
  P(`[branchText({ br: 0.5 }), branchText({ known: true, br: 0.5, limit: 'LE' }), branchText({ known: false, br: 0 }),
      branchText({ known: true, br: 0.2, more: true, inferred: true, via: ['A', 'B', 'C', 'D'] }), branchText({ known: true, br: 0.2, via: ['A', 'B'] })]`),
  ['50%', '\u226450%', '?', '\u226520%*\nvia A \u2026 D', '20%\nvia A, B']);
{
  const els = P(`chainElements(icrpRn('U-238'), icrpRn)`);
  const nodes = els.filter((e) => !e.data.source), edges = els.filter((e) => e.data.source);
  const ids = new Set(nodes.map((n) => n.data.id));
  check('U-238\'s chain: 22 circles and 27 arrows, as the page draws it', [nodes.length, edges.length], [22, 27]);
  check('... the start first, at the origin, numbered 0 in the first colour',
    [nodes[0].data.id, nodes[0].position, nodes[0].data.index, nodes[0].data.color], ['U-238', { x: 0, y: 0 }, 0, [31, 119, 180]]);
  check('... every arrow from one circle to another', edges.filter((e) => !ids.has(e.data.source) || !ids.has(e.data.target)), []);
  check('... the members that decay numbered in turn, each with the line its number gives',
    nodes.filter((n) => n.data.type === 1).every((n, i) => n.data.index === i
      && JSON.stringify(n.data.color) === JSON.stringify(P('COLORS')[i % 10]) && n.data.dash === P('LINES')[Math.floor(i / 10)]), true);
  check('... and Pb-206 at the end, black',
    nodes.filter((n) => n.data.type === 0).map((n) => [n.data.id, n.data.color]), [['Pb-206', [0, 0, 0]]]);
  check('... each member where its neutrons and protons put it',
    nodes.slice(1).filter((n) => n.data.type !== 2).every((n) => {
      page.__name = n.data.id;
      const at = P(`chainPosition(icrpRn(__name), { x: (238 - 92) * 100, y: 92 * 100 })`);
      return at.x === n.position.x && at.y === n.position.y;
    }), true);
}
{
  const cells = P('PERIODIC_CELLS');
  const z = cells.map((c) => c[2]);
  const main = cells.filter((c) => c[1] <= 7).map((c) => c[2]);
  check('the periodic table in an element\'s box has 118 cells', cells.length, 118);
  check('... the main table holds 1-56, 72-88 and 104-118, each once and in order',
    main, Array.from({ length: 118 }, (_, i) => i + 1).filter((n) => n <= 56 || (n >= 72 && n <= 88) || n >= 104));
  check('... the actinides 89-103 in the last row', cells.filter((c) => c[1] === 9.3).map((c) => c[2]), Array.from({ length: 15 }, (_, i) => 89 + i));
  /* The row held 56-70, one short: lutetium lit no cell, barium two, and
     each lanthanide the cell of the one after it. */
  check('... the lanthanides 57-71 in the row above it', cells.filter((c) => c[1] === 8.3).map((c) => c[2]), Array.from({ length: 15 }, (_, i) => 57 + i));
  check('... so every element from 1 to 118 has a cell of its own', z.slice().sort((p, q) => p - q), Array.from({ length: 118 }, (_, i) => i + 1));
  check('... and no cell outside the 18 columns', z.length === 118 && cells.every((c) => c[0] >= 1 && c[0] <= 18), true);
}

// ── Numbers typed in ─────────────────────────────────────────────────────────
check('a number typed in: 6.21E12 and 6,21e12 alike, spaces between digits, a bare decimal point',
  P(`['6.21E12', '6,21e12', '6 210 000', '.5', '7'].map(readNumber)`), [6.21e12, 6.21e12, 6210000, 0.5, 7]);
check('... and no sign, hex, Infinity, 1e999 or empty field',
  P(`['-5', '\u22125', '+5', '0x10', 'Infinity', '1e999', '', 'abc'].map(readNumber)`).map((v) => Number.isNaN(v)), [true, true, true, true, true, true, true, true]);
check('a colour as CSS takes it', P('rgbText(COLORS[1])'), 'rgb(255,127,14)');

console.log(`\n${pass} of ${pass + fail} checks pass`);
process.exit(fail ? 1 : 0);

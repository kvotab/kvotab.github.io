#!/usr/bin/env node
/* What is said of a run that PHREEQC has looked at (rtm/js/rtm-pqview.js). Small models are run in the page's own solver and
   given to PHREEQC, the page's own copy: which phases are over saturation, at it and under it, by how much, where and when,
   beside what is worked out here from PHREEQC's activities and log K; what the model holds is at saturation and not over it.
   Then the sentences for everything that a look can come back with, on reports made up for them.

       node rtm/tests/test-pqview.js [-v]
*/
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const own = (name) => require(path.join(root, 'rtm/js', name));
global.FacsimileModel = require(path.join(root, 'facsimile/js/facsimile-model.js'));
global.FacsimileODE = require(path.join(root, 'resources/js/facsimile-solver.js'));
global.RtmModel = own('rtm-model.js');
global.FacsimileOdeJulia = require(path.join(root, 'facsimile/js/facsimile-ode-julia.js'));
global.RtmAccount = own('rtm-account.js');
global.RtmEdit = own('rtm-edit.js');
global.RtmChecks = own('rtm-checks.js');
global.RtmProblems = own('rtm-problems.js');
const { handleRtmMessage } = own('rtm-worker.js');
const RtmPhreeqc = own('rtm-phreeqc.js');
global.RtmPhreeqc = RtmPhreeqc;
const Engine = own('rtm-phreeqc-engine.js');
const View = own('rtm-pqview.js');
const createPhreeqc = require(path.join(root, 'vendors/phreeqc/phreeqc.js'));

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}
const near = (a, b, by) => Math.abs(a - b) <= by;

const dat = fs.readFileSync(path.join(root, 'vendors/phreeqc/phreeqc.dat'), 'latin1');
/** A number, a time and a cell written plainly. */
const say = { num: (x) => String(Number(x.toPrecision(3))), time: (t) => `${Number(t.toPrecision(3))} s`, place: ({ cell }) => `cell ${cell}` };
const saidOf = (rows, label) => (rows.find((x) => x.label === label) || {}).said;

function run(text) {
  let reply = null;
  const solver = { method: 'ndf', rtol: 1e-7, atol: 1e-20, matrix: 'auto', norm: 'max', maxSteps: 500000, maxPoints: 400, nonNegative: true };
  handleRtmMessage({ type: 'run', id: 1, text, solver }, (m) => {
    if (m.type === 'result') reply = m; else if (m.type === 'error') throw new Error(`${m.stage}: ${m.error}`);
  });
  return reply;
}

const HEAD = '<SETTINGS>\nMODE = batch\nTEND = 1000\nACTIVITY = davies\nEQUILIBRATE = always\n';
const CARBONATE = ` <=> H+ + OH-,             logK = -14
CO2 + H2O <=> H+ + HCO3-,  logK = -6.352
HCO3- <=> H+ + CO3-2,      logK = -10.329
`;
const WATER = 'H+ 1e-8\nOH- 1e-6\nNa+ 4e-3\nCl- 2e-3\nCa+2 1e-3\nCO2 1e-4\nHCO3- 4e-3\nCO3-2 1e-5\n';
// Calcite in the model, held at saturation; and the same water without it, over saturation from the start.
const HELD = `${HEAD}<SPECIES>\n${WATER}Calcite 0.01 mineral\n<EQUILIBRIUM>\n${CARBONATE}Calcite <=> Ca+2 + CO3-2,  logK = -8.48\n`;
const FREE = `${HEAD}<SPECIES>\n${WATER}<EQUILIBRIUM>\n${CARBONATE}`;
// What the database does not know: a species, and the relation it is in.
const OWN = `${HEAD}<SPECIES>\n${WATER}Zed 1e-4\nZedCl- 0\n<EQUILIBRIUM>\n${CARBONATE}Zed + Cl- <=> ZedCl-, logK = 1\n`;
// Two cells, acid coming into the first: calcite is left in the second for longer.
const COLUMN = `<SETTINGS>\nMODE = transport\nCELLS = 2\nLENGTH = 0.05\nDIFFUSION = 1\nLEFT = dirichlet\nRIGHT = neumann\nTEND = 3e4\nACTIVITY = davies\nEQUILIBRATE = always
<SPECIES>
H+ 1e-8 D=1e-7 left=3e-3\nOH- 1e-6 D=1e-7 left=3e-12\nNa+ 4e-3 D=1e-7 left=1e-3\nCl- 2e-3 D=1e-7 left=6e-3\nCa+2 1e-3 D=1e-7 left=1e-3
CO2 1e-4 D=1e-7 left=1e-4\nHCO3- 4e-3 D=1e-7 left=0\nCO3-2 1e-5 D=1e-7 left=0\nCalcite 1e-4 mineral
<EQUILIBRIUM>\n${CARBONATE}Calcite <=> Ca+2 + CO3-2,  logK = -8.48\n`;

/* A report with nothing to remark on, for what no small model comes to. */
const plain = (over = {}, more = {}) => ({ database: 'own.dat', said: 'own.dat, SHA-256 aafef9af3362', version: '3.8.6', water: false,
  report: { waters: 3, cells: 1, times: 3, temperature: 25, temperatureFrom: 'given', temperatures: null, waterError: null, counted: [{ name: 'Na+', as: 'Na+' }], skipped: [], unmapped: [],
    background: [], noH: false, failed: [], ionicStrength: [0.01, 0.02], pH: [7, 7.5], notNeutral: null, drift: [], activity: null, exchange: null, surface: null, redox: null, minerals: [],
    gas: null, solids: null, unchecked: [], phases: [], floor: -3, without: [], unknownPhases: [], named: false, ...over },
  table: { t: [0, 10, 20], cell: [0, 0, 0], layer: [0, 0, 0], mu: [0.01, 0.015, 0.02], pH: [7, 7.2, 7.5], mH: [1e-7, 10 ** -7.2, 10 ** -7.5], cb: [2e-6, 0, -1e-6], aw: [1, 1, 1], si: {}, ...more } });
const lineOf = (over, label, more) => View.lines(plain(over, more), say).find((x) => x.label === label);

(async () => {
  const engine = await Engine.create(createPhreeqc);
  engine.load(dat);
  /** A model run, and looked at through PHREEQC: the worker's answer, and the waters behind it. */
  function look(text, options = {}) {
    const v = RtmPhreeqc.viewRun({ engine, database: { name: 'phreeqc.dat', text: dat }, run: run(text), modelText: text, times: 12, siFloor: -3, unit: 's', ...options });
    return { view: { report: v.report, table: Engine.compact(v), database: 'phreeqc.dat', said: 'phreeqc.dat', version: '3', water: false }, rows: v.rows };
  }
  /** The activity of a species in a water, by PHREEQC. */
  const activity = (row, name) => { const [m, lg] = row.pq.species.get(name); return Math.log10(m) + lg; };

  console.log('--- saturation ---');
  const free = look(FREE);
  const all = View.phases(free.view);
  const calcite = all.find((p) => p.name === 'Calcite');
  // log K of calcite in the database at 25 C, and of CO2(g).
  const best = Math.max(...free.rows.map((r) => activity(r, 'Ca+2') + activity(r, 'CO3-2') + 8.48));
  check('a water with too much calcite in it: over saturation, by its activities and the log K', [calcite.how, near(calcite.most.si, best, 0.002), calcite.most.si > 0.3], ['over', true, true]);
  check('  which the model does not have, so that it may be worth adding', [calcite.model, View.under(free.view, all)[0]],
    ['', 'A phase over saturation that the model does not have would form, sooner or later: it may be worth adding.']);
  const gas = all.find((p) => p.name === 'CO2(g)');
  const atm = Math.max(...free.rows.map((r) => 10 ** (activity(r, 'CO2') + 1.468)));
  check('  a gas is at a pressure, and neither over saturation nor under it', [gas.how, near(Number(/at (\S+) atm/.exec(View.standing(gas))[1]), atm, 0.02 * atm)], ['gas', true]);
  check('  the most over saturation is first, a gas last', [all.slice(0, 2).map((p) => p.name), all.at(-1).how], [['Calcite', 'Aragonite'], 'gas']);
  check('  the pH by its activity, and by its concentration', View.lines(free.view, say)[0].said,
    `${free.rows[0].pq.pH.toFixed(2)}, from the activity of H+. From its concentration alone it would be ${(-Math.log10(free.rows[0].pq.mH)).toFixed(2)}.`);

  const held = look(HELD);
  const there = View.phases(held.view).find((p) => p.name === 'Calcite');
  check('calcite that the model holds: at saturation, not over it', [there.how, View.standing(there), there.model, Math.abs(there.most.si) <= 0.01], ['at', 'at saturation', 'yes, held at saturation', true]);
  check('  and nothing is said to be worth adding, aragonite being under it', [View.under(held.view, View.phases(held.view))[0], View.phases(held.view).find((p) => p.name === 'Aragonite').how],
    ['No phase is over saturation in any of the waters.', 'under']);
  check('  its relation is followed, by its index', held.view.report.unchecked, []);
  check('  the coefficients that the model works out are PHREEQC\'s, or near', /^The model works them out as the run goes \(ACTIVITY = davies\), and they are PHREEQC’s to within 0\.00\d+ in log K\.$/.test(saidOf(View.lines(held.view, say), 'Activity coefficients')));

  const mine = look(OWN);
  check('a species that the database does not have is left out, and its relation is not compared', [saidOf(View.given(mine.view, say), 'Not in the database, 2'), saidOf(View.given(mine.view, say), 'Not compared')].map((x) => String(x).replace(/\([^)]*at most\)/g, '(…)')),
    ['Left out: Zed (…), ZedCl- (…).', 'The constant of a relation with a species that the database does not have: Zed + Cl- <=> ZedCl-.']);

  console.log('--- where and when ---');
  const column = look(COLUMN);
  const [cells, places] = [column.view.report, View.phases(column.view).find((p) => p.name === 'Calcite')];
  const top = column.rows.reduce((a, r) => (r.pq.phases.get('Calcite') > a.pq.phases.get('Calcite') ? r : a));
  check('a column: how many cells and times', View.head(column.view, say), `${2 * cells.times} waters of the run: 2 cells at ${cells.times} times each, at 25 °C (the model gives no temperature).`);
  check('  the highest index with its cell and its time', View.where(column.view, say, places.most), `cell ${top.cell}, ${top.t > 0 ? `${Number(top.t.toPrecision(3))} s` : 'at the start'}`);
  const gone = Math.max(...column.rows.filter((r) => r.cell === 0 && r.t > 2.9e4).map((r) => r.pq.phases.get('Calcite')));
  check('  where the calcite is gone the water is under saturation, and the table says both', [/^yes, held at saturation where there is some; where there is none, (−?\d+\.\d\d) at most$/.test(places.model), gone < -0.1], [true, true]);
  const asked = look(FREE, { phases: ['gypsum', 'Calcite', 'Calsite'] });
  check('phases asked for by name: those, and what the database does not have', [View.phases(asked.view).map((p) => [p.name, p.how]), View.wrong(asked.view, say), View.under(asked.view, View.phases(asked.view))],
    [[['Calcite', 'over'], ['Gypsum', 'none']], ['phreeqc.dat has no phase called Calsite: look at the spelling under Phases, or choose a database that has it.'],
      ['A phase over saturation that the model does not have would form, sooner or later: it may be worth adding.', 'None of the 12 waters has such a mineral, Gypsum: an element of it is missing from them. There is no curve of it.']]);

  console.log('--- the words ---');
  const minus = (x) => View.index(x);
  check('an index in two decimals, with a minus sign and never minus nought', [minus(1.005), minus(-0.003), minus(-3), minus(0)], ['1.00', '0.00', '−3.00', '0.00']);
  const where = (over, x) => View.where(plain(over), say, x);
  check('where and when: the cell where there are several, and the start by its name', [where({ cells: 5 }, { t: 0, cell: 3, layer: 0 }), where({ cells: 5 }, { t: 20, cell: 3, layer: 0 }), where({}, { t: 0, cell: 0, layer: 0 }), where({}, { t: 20, cell: 0, layer: 0 }), where({}, { t: null, cell: null })],
    ['cell 3, at the start', 'cell 3, 20 s', 'at the start', '20 s', '']);
  // How a phase stands is by the hundredth.
  const at = (x) => View.phases(plain({ phases: ['Quartz'] }, { si: { Quartz: [x, -5, -6] } }))[0].how;
  check('a hundredth is at saturation, more is over it and less under', [at(0.0101), at(0.01), at(0), at(-0.01), at(-0.0101)], ['over', 'at', 'at', 'at', 'under']);
  check('PHREEQC\'s mark for none is no index', View.phases(plain({ phases: ['Quartz', 'Gypsum'] }, { si: { Quartz: [-999.999, -2, null], Gypsum: [-999.999, NaN, null] } })).map((p) => [p.name, p.how, p.most && p.most.t]), [['Quartz', 'under', 10], ['Gypsum', 'none', null]]);
  const mineral = (over) => View.phases(plain({ phases: ['Quartz'], minerals: [{ name: 'Quartz', phase: 'Quartz', present: null, absent: null, ...over }] }, { si: { Quartz: [0, 0, 0] } }))[0].model;
  check('what the model has of a mineral', [mineral({ present: [-0.004, 0.002] }), mineral({ present: [-1.5, -1.5] }), mineral({ present: [-0.5, 0.2], absent: -2 }), mineral({ present: [0, 0], absent: -0.3 }), mineral({ absent: -1 })],
    ['yes, held at saturation', 'yes, held at −1.50', 'yes, at −0.50 to 0.20 where there is some; where there is none, −2.00 at most', 'yes, held at saturation where there is some; where there is none, −0.30 at most',
      'yes, but none of it in these waters']);
  const mixed = plain({ phases: ['Aragonite', 'CO2(g)', 'N2(g)'], solids: [{ name: 'Mix', members: ['Aragonite', 'Strontianite'], phases: ['Aragonite', 'Strontianite'], compared: 0 }],
    gas: { fixed: 'volume', volume: 0.5, species: ['CO2(g)'], phases: ['CO2(g)'], compared: 0 } }, { si: { Aragonite: [-1, -1, -1], 'CO2(g)': [-5.2, -5.3, -6], 'N2(g)': [0.31, 0, 0] } });
  check('  in a solid solution, and in the gas; and the pressures of gases', View.phases(mixed).map((p) => [p.name, p.model, View.standing(p)]),
    [['Aragonite', 'yes, in Mix', 'under saturation'], ['N2(g)', '', 'a gas at 2 atm'], ['CO2(g)', 'yes, in the gas', 'a gas at 10^−5.20 atm']]);
  const many = Array.from({ length: 20 }, (_, i) => ({ name: `P${i}`, how: 'under', model: i === 18 ? 'yes' : '' }));
  check('the first of many phases: all that the model has, and the rest up to the number', [View.shown(many, 5).map((p) => p.name), View.shown(many.slice(0, 6), 5).length, View.shown(many.slice(0, 7), 5).length], [['P0', 'P1', 'P2', 'P3', 'P18'], 6, 5]);

  const head = (over) => View.head(plain(over), say);
  check('at what temperature, and why', [head({ temperatureFrom: 'the model text', temperature: 15 }), head({ temperatureFrom: 'the water' }), head({ temperatures: [40, 40], temperatureFrom: 'the run' }), head({ temperatures: [15, 35] }), head({ waters: 1, times: 1 }), head({ waters: 2600, cells: 26, times: 100 }), head({ waters: 26, cells: 26, times: 1 })],
    ['3 waters of the run, from its start to its end, at 15 °C (as the top of the model text has it).', '3 waters of the run, from its start to its end, at 25 °C (as the water on the Model tab has it).', '3 waters of the run, from its start to its end, at the run’s 40 °C.',
      '3 waters of the run, from its start to its end, each at its own temperature in the run, 15 to 35 °C.', '1 water of the run, at 25 °C.', '2,600 waters of the run: 26 cells at 100 times each, at 25 °C.', '26 waters of the run: 26 cells at one time, at 25 °C.']);

  const wrong = (over) => View.wrong(plain(over), say);
  check('nothing wrong, nothing said', wrong({}), []);
  check('a water that PHREEQC would not take, in its own words without the line that it ends there', wrong({ waterError: 'ERROR: Unknown input in SOLUTION, 3 mol/kgw.\nERROR: Calculations terminating due to input errors.' }),
    ['PHREEQC would not take the water on the Model tab, so nothing was filled in from it: Unknown input in SOLUTION, 3 mol/kgw.']);
  const lost = { t: 10, cell: 4, layer: 0, error: 'ERROR: Model failed to converge for initial solution 1.' };
  check('waters that it could not work out, the first of them by its place', [wrong({ failed: [lost] })[0], wrong({ failed: [{ ...lost, t: 0 }, lost], cells: 5 })[0]],
    ['PHREEQC could not work out 1 of the waters, the one at 10 s: Model failed to converge for initial solution 1.', 'PHREEQC could not work out 2 of the waters, the first of them in cell 4 at the start: Model failed to converge for initial solution 1.']);
  check('a database that has none of the model\'s species', wrong({ counted: [] }), ['own.dat has none of the model’s species: what PHREEQC has looked at is water with nothing in it.']);
  check('  but where a water fills in, there is something to look at', wrong({ counted: [], background: [['Na', 0.1]] }), []);

  const charge = (over, more, water = false) => { const x = View.lines({ ...plain(over, more), water }, say).find((l) => l.label === 'Charge'); return [x.tone, x.said]; };
  check('the charge: what there is of it, beside the ionic strength', [charge({}), charge({}, { cb: [1e-9, 0, 0] })],
    [['', 'Positive and negative ions balance, to 0.02 % of the ionic strength.'], ['', 'Positive and negative ions balance, to less than 0.01 % of the ionic strength.']]);
  const off = { notNeutral: { cb: -0.004, t: 20, cell: 0, layer: 0 } };
  check('  too much of one kind: which ion is missing, and how it can be filled in', charge(off),
    ['warn', 'The waters have too much negative charge, 0.004 eq/kgw where it is worst, at 20 s. The model probably leaves out a positive ion, and the ionic strength is then too low. “Fill in from the water” takes what the model does not have from the water on the Model tab.']);
  check('  which is not said where it was', charge({ notNeutral: { ...off.notNeutral, cb: 0.004 } }, {}, true)[1], 'The waters have too much positive charge, 0.004 eq/kgw where it is worst, at 20 s. The model probably leaves out a negative ion, and the ionic strength is then too low.');
  check('no H+ in the run: the pH is PHREEQC\'s, and that is remarked on', lineOf({ noH: true, pH: [7, 7] }, 'pH'), { label: 'pH', said: '7.00, set by PHREEQC so that the charges balance: the run has no H+.', tone: 'warn' });

  const drift = (by) => lineOf({ drift: [{ rel: 'A <=> B', by, t: 20, cell: 3 }, { rel: 'C <=> D', by: 0, t: null, cell: null }], cells: 5 }, 'Activity coefficients');
  check('constants with the coefficients of the start: holding, or not', [drift(0), drift(-0.019), drift(0.15)], [
    { label: 'Activity coefficients', tone: '', said: 'They do not change during the run: the constants that the model starts with hold.' },
    { label: 'Activity coefficients', tone: '', said: 'The model’s constants have them as they are at the start. During the run PHREEQC’s change by up to 0.019 in log K: the constants still hold.' },
    { label: 'Activity coefficients', tone: 'warn', said: 'The model’s constants have them as they are at the start. During the run PHREEQC’s change by up to 0.15 in log K: A <=> B, in cell 3 at 20 s. The constants are that far off by then: write the model again from a water nearer the run, or with coefficients following the ionic strength.' }]);
  check('coefficients that the model works out, too far from PHREEQC\'s', lineOf({ activity: { kind: 'davies', gap: [{ rel: 'A <=> B', by: -0.3, t: 0, cell: 0 }] } }, 'Activity coefficients'),
    { label: 'Activity coefficients', tone: 'warn', said: 'The model works them out as the run goes (ACTIVITY = davies), and they are up to 0.3 from PHREEQC’s in log K: A <=> B, at the start. The database may work some of them out in a way that this page does not, or PHREEQC counts species that the model leaves out.' });

  const WHY = ' The model may lack a species that PHREEQC counts, or have other constants than the database.';
  const pair = (one, name, close, far, label) => [lineOf({ [name]: { ...one, ...close } }, label), lineOf({ [name]: { ...one, ...far } }, label)].map((x) => [x.tone, x.said]);
  check('an exchanger', pair({ exchangers: ['X'], worst: 'CaX2', t: 20, cell: 0 }, 'exchange', { gap: 1e-9 }, { gap: -0.02 }, 'Exchanger X'),
    [['', 'As PHREEQC loads it from the same waters, every species on it to within 1e-9 of the sites.'], ['warn', `Not as PHREEQC loads it from the same waters. The species on it are up to 0.02 of the sites apart: CaX2, at 20 s.${WHY}`]]);
  check('  that PHREEQC would not load', lineOf({ exchange: { exchangers: ['X'], error: 'ERROR: No.' } }, 'Exchanger X'), { label: 'Exchanger X', tone: 'warn', said: 'PHREEQC would not load it from the waters: No.' });
  const sites = { sites: ['Hfo_sOH', 'Hfo_wOH'], potentials: ['psi'], cd: false, worst: 'Hfo_wOCa+', t: 20, cell: 0 };
  check('a surface with its double layer', pair(sites, 'surface', { gap: 1e-9, psiGap: { by: 1e-8, name: 'psi', t: 20, cell: 0 } }, { gap: 1e-9, psiGap: { by: 0.002, name: 'psi', t: 20, cell: 0 } }, 'Surface Hfo_sOH, Hfo_wOH'),
    [['', 'As PHREEQC loads it from the same waters, with its double layer, every species on it to within 1e-9 of the sites and the potential to within 0.00001 mV.'],
      ['warn', `Not as PHREEQC loads it from the same waters, with its double layer. The species on it are up to 1e-9 of the sites apart, and the potential 2 mV: Hfo_wOCa+, at 20 s.${WHY}`]]);
  check('  and without electrostatics', lineOf({ surface: { ...sites, gap: 0, psiGap: null } }, 'Surface Hfo_sOH, Hfo_wOH').said, 'As PHREEQC loads it from the same waters, without electrostatics, every species on it to within 0 of the sites.');
  check('a gas phase', pair({ species: ['CO2(g)', 'O2(g)'], phases: [], fixed: 'pressure', pressure: 1, compared: 6, worst: 'O2(g)', t: 0, cell: 0 }, 'gas', { gap: 1e-6 }, { gap: 0.1 }, 'Gas'),
    [['', 'CO2(g), O2(g), at 1 atm in all: each is at the pressure that PHREEQC works out from the water, to within 0.000001 in log10.'],
      ['warn', `CO2(g), O2(g), at 1 atm in all: up to 0.1 in log10 from the pressures that PHREEQC works out from the water: O2(g), at the start.${WHY}`]]);
  check('  of which there is none in these waters: no line of it', lineOf({ gas: { species: ['CO2(g)'], phases: [], compared: 0 } }, 'Gas') === undefined);
  check('the electron', pair({ electron: 'e-', pe: [-3.4, 14], elements: ['Fe', 'S'], worst: 'S(-2)', t: 20, cell: 0 }, 'redox', { gap: 1e-8 }, { gap: 0.4 }, 'pe').concat([[lineOf({ redox: { electron: 'e-', pe: [4, 4], elements: [] } }, 'pe').said]]),
    [['', '-3.4 to 14. Given each water at its pe, PHREEQC shares Fe and S out between their valences as the run does, to within 1e-8 of the element.'],
      ['warn', `-3.4 to 14. Given each water at its pe, PHREEQC shares Fe and S out between their valences otherwise than the run, by up to 0.4 of the element: S(-2), at 20 s.${WHY}`],
      ['4, given to PHREEQC with each water. No element of the run has more than one valence to share out.']]);
  const solid = (over) => { const x = lineOf({ solids: [{ name: 'CaSr', members: ['Aragonite', 'Strontianite'], phases: ['Aragonite', 'Strontianite'], binary: true, compared: 4, worst: 'Aragonite', t: 20, cell: 0, gap: 0, ...over }] }, 'Solid solution CaSr'); return [x.tone, x.said]; };
  check('a solid solution', [solid({ gap: 1e-7 }), solid({ gap: -0.02 }), solid({ compared: 0 })],
    [['', 'Aragonite and Strontianite: the water holds each as its share of the solid asks for, with its activity coefficient there, to within 1e-7 in its index.'],
      ['warn', `Aragonite and Strontianite: the water is up to 0.02 in the index from what their shares of the solid ask for: Aragonite, at 20 s.${WHY}`], ['', 'There is none of it in these waters.']]);

  console.log('--- what it was given ---');
  const given = View.given(plain({ counted: [{ name: 'H2O2', as: 'H2O2' }, { name: 'UO2OH', as: '(UO2)2(OH)2+2' }], skipped: [{ name: 'A', why: 'a mineral' }, { name: 'H2O', why: 'the water' }, { name: 'B', why: 'a mineral' }],
    unmapped: Array.from({ length: 15 }, (_, i) => ({ name: `R${i}`, peak: 1e-3 / (i + 1) })), background: [['Cl', 0.1], ['Na', 0.1]], unchecked: ['a', 'b', 'c', 'd', 'e'] }), say);
  check('the database by the name that a record has, what was counted and what was not, and why', given.map((x) => [x.label, x.said]), [
    ['Database', 'own.dat, SHA-256 aafef9af3362, read by PHREEQC 3.8.6.'], ['Counted, 2', 'H2O2, UO2OH as (UO2)2(OH)2+2.'], ['Left out', 'A and B, a mineral; H2O, the water.'],
    ['Not in the database, 15', `Left out: ${Array.from({ length: 12 }, (_, i) => `R${i} (${Number((1e-3 / (i + 1)).toPrecision(3))} at most)`).join(', ')} and 3 more.`],
    ['From the water on the Model tab', 'Held as they are there: Cl 0.1, Na 0.1 mol/kgw.'], ['Not compared', 'The constants of 5 relations with a species that the database does not have: a, b, c and 2 more.']]);
  check('all of it in a few sentences, for a chart saved as a page', View.note(plain({ phases: ['Quartz', 'Gypsum', 'Calcite'] }, { si: { Quartz: [1, 0.5, 0], Gypsum: [-2, -3, -4], Calcite: [0, 0.001, 0] } }), say),
    'PHREEQC 3.8.6 with own.dat, SHA-256 aafef9af3362 has looked at 3 waters of the run, from its start to its end, at 25 °C. pH 7.00 to 7.50. Over saturation, with the highest index: Quartz (1.00). At saturation: Calcite.');

  console.log(`\n${checks - failures.length} of ${checks} checks passed`);
  if (failures.length) { console.log(`FAILED: ${failures.join('; ')}`); process.exitCode = 1; }
})().catch((e) => { console.error(e); process.exitCode = 1; });

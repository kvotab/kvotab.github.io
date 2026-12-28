#!/usr/bin/env node
/* What PHREEQC writes where it has no number (rtm/js/rtm-pqmarks.js): that these are its marks, asked of the page's own
   PHREEQC with a water that lacks sulphate, a mineral the database lacks and an isotope nobody gave; that no real index or
   activity of a water with everything in it is taken for one; and how the page says it, in a note, under a curve and with
   a file.

       node rtm/tests/test-pqmarks.js [-v]
*/
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const RtmPqMarks = require(path.join(root, 'rtm/js/rtm-pqmarks.js'));
const RtmPhreeqcEngine = require(path.join(root, 'rtm/js/rtm-phreeqc-engine.js'));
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
const { isMark, given, kindOf, said, standsFor, listed, inFile } = RtmPqMarks;

/** The last row of what an input's selected output gives, by its headings. */
function lastRow(engine, input) {
  const rows = engine.run(input, 1);
  return Object.fromEntries(rows[0].map((h, k) => [h, rows[rows.length - 1][k]]));
}

(async () => {
  const engine = await RtmPhreeqcEngine.create(createPhreeqc);
  const dat = fs.readFileSync(path.join(root, 'vendors/phreeqc/phreeqc.dat'), 'latin1');
  engine.load(dat);

  console.log('--- these are the marks PHREEQC writes ---');
  {
    const r = lastRow(engine, `
SOLUTION 1
 pH 7
 units mmol/kgw
 Ca 1
 Cl 2
SELECTED_OUTPUT 1
 -reset false
 -time true
 -step true
 -distance true
 -totals S(6)
 -molalities SO4-2
 -activities SO4-2 Ca+2
 -saturation_indices Gypsum CO2(g) H2O(g)
 -equilibrium_phases Gypsum
USER_PUNCH 1
 -headings SI LA LM ACT MOL lost log_K_phase log_K_species EQUI LG
 -start
 10 PUNCH SI("Gypsum"), LA("SO4-2"), LM("SO4-2"), ACT("SO4-2"), MOL("SO4-2"), SI("Nophase"), LK_PHASE("Nophase"), LK_SPECIES("Nope"), EQUI("Gypsum"), LG("SO4-2")
 -end
END
`);
    const marks = ['si_Gypsum', 'si_CO2(g)', 'la_SO4-2', 'SI', 'LA', 'LM', 'log_K_phase', 'log_K_species', 'time', 'step', 'dist_x'];
    check('a water with no sulphate: no index of gypsum or of CO2, no activity of sulphate, no time of its own', marks.map((h) => r[h]),
      [-999.999, -999.999, -999.999, -99.99, -99.99, -99.99, -999.9, -999.99, -99, -99, -99]);
    check('  each is known for a mark, and gives no number', marks.map((h) => [isMark(h, r[h]), given(h, r[h])]), marks.map(() => [true, null]));
    const numbers = ['la_Ca+2', 'si_H2O(g)', 'S(6)(mol/kgw)', 'm_SO4-2(mol/kgw)', 'EQUI', 'LG'];
    check('  what it has, and what is truly nought, is a number', numbers.map((h) => isMark(h, r[h]) || given(h, r[h]) !== r[h]), numbers.map(() => false));
    check('  the molality and the activity of a species that is not there, 1e-99, are read as nought', [r.ACT, r.MOL, given('ACT', r.ACT), given('MOL', r.MOL)], [1e-99, 1e-99, 0, 0]);
    check('  a mineral the database lacks is -99: a mark where PHREEQC said so, and a number of the reader\'s where it did not',
      [r.lost, isMark('lost', r.lost, true), isMark('lost', r.lost), engine.warnings().some((w) => /Mineral Nophase, not found/.test(w))], [-99, true, false, true]);
  }
  {
    const r = lastRow(engine, `
SOLUTION_MASTER_SPECIES
 [13C] [13C]O2 0 [13C] 13
SOLUTION_SPECIES
 [13C]O2 = [13C]O2
  log_k 0
ISOTOPES
 [13C]
  -isotope [13C] permil 0.0111802
SOLUTION 1
 pH 7
SELECTED_OUTPUT 1
 -reset false
 -isotopes [13C]
END
`);
    const [name, v] = Object.entries(r)[0] || [];
    check('an isotope with no ratio is -9999.999, and no number', [name, v, isMark(name, v), kindOf(name).kind], ['I_[13C]', -9999.999, true, 'isotope']);
  }

  console.log('\n--- and no number of a water is one ---');
  {
    // Every element phreeqc.dat has a phase of, a little of each: every phase has an index, none of them a mark.
    const RtmPhreeqc = require(path.join(root, 'rtm/js/rtm-phreeqc.js'));
    const phases = RtmPhreeqc.readDatabase(dat).phases.filter((p) => !/\s/.test(p));
    engine.load(dat);
    const r = lastRow(engine, `
SOLUTION 1
 pH 7
 pe 0
 units mmol/kgw
 Ca 1
 Mg 1
 Na 5 charge
 K 1
 Fe 0.01
 Mn 0.01
 Al 0.001
 Ba 0.0001
 Sr 0.01
 Si 0.2
 Cl 5
 C(4) 2
 S(6) 1
 S(-2) 0.0001
 N(5) 0.01
 N(-3) 0.01
 B 0.01
 P 0.001
 F 0.01
 Li 0.01
 Br 0.01
 Zn 0.0001
 Cd 0.0001
 Pb 0.0001
 Cu 0.0001
SELECTED_OUTPUT 1
 -reset false
 -saturation_indices ${phases.join(' ')}
 -activities Ca+2 SO4-2 HCO3- Fe+2 Fe+3 HS- Al+3 Pb+2 Cu+2
END
`);
    const all = Object.entries(r);
    const none = all.filter(([h, v]) => isMark(h, v)).map(([h]) => h);
    check(`of the ${all.length} indices and activities of a water with an amount of nearly everything, only those of a gas it has none of lack a number`,
      [all.length > 60, none.every((h) => /^si_(Ntg|Mtg|Oxg|Hdg|H2Sg|.*\(g\))$/.test(h))], [true, true]);
    check('  and the lowest of the others is a number all the same', all.filter(([h, v]) => !isMark(h, v)).every(([h, v]) => given(h, v) === v));
  }
  engine.close();

  console.log('\n--- what is given ---');
  check('a text, nothing, an infinity: no number', [given('pH', 'x'), given('pH', null), given('pH', undefined), given('pH', Infinity), given('pH', NaN)], [null, null, null, null, null]);
  check('nought and what is below it are numbers', [given('pH', 0), given('si_Gypsum', -45.2), given('EC', -100)], [0, -45.2, -100]);
  check('-99 in a column of the reader\'s own is a number, in PHREEQC\'s time it is none', [given('T', -99), given('time', -99)], [-99, null]);

  console.log('\n--- what a column is of ---');
  check('by PHREEQC\'s own headings', ['si_Gypsum', 'si_CO2(g)', 'la_SO4-2', 'I_R(18O)', 'V_mine', 'dist_x', 'sulphate'].map((h) => Object.values(kindOf(h)).join(' ')),
    ['mineral Gypsum', 'gas CO2(g)', 'species SO4-2', 'isotope R(18O)', 'value mine', 'clock distance', 'value sulphate']);

  console.log('\n--- how it is said ---');
  const one = (name, none, of, ...more) => said([{ name, none, of }], ...more);
  check('some of them', one('si_Gypsum', 2, 10), '2 of 10 waters have no such mineral, Gypsum: an element of it is missing from them.');
  check('one of them', one('si_Gypsum', 1, 1234), '1 of 1,234 waters has no such mineral, Gypsum: an element of it is missing from it.');
  check('none of them has it', one('la_SO4-2', 10, 10), 'None of the 10 waters has such a species, SO4-2: an element of it is missing from them.');
  check('an isotope', one('I_R(D)', 10, 10), 'None of the 10 waters has such an isotope, R(D): an element of it is missing from them.');
  check('one water, and it has none', one('si_CO2(g)', 1, 1), 'There is no such gas, CO2(g): an element of it is missing from the water.');
  check('a column of the reader\'s own punching', one('gypsum', 2, 10), '2 of 10 waters have no number for gypsum: PHREEQC wrote its mark for a mineral or a species that is not there.');
  check('  in none', one('gypsum', 10, 10, 'realisations'), 'None of the 10 realisations has a number for gypsum: PHREEQC wrote its mark for a mineral or a species that is not there.');
  check('under a curve', [one('si_Gypsum', 2, 10, 'waters', 'gap'), one('si_Gypsum', 10, 10, 'waters', 'gap')],
    ['2 of 10 waters have no such mineral, Gypsum: an element of it is missing from them. Its curve has a gap there.',
      'None of the 10 waters has such a mineral, Gypsum: an element of it is missing from them. There is no curve of it.']);
  check('several columns in one sentence', said([{ name: 'si_Gypsum', none: 2, of: 10 }, { name: 'la_SO4-2', none: 10, of: 10 }, { name: 'si_Barite', none: 1, of: 10 }]),
    'A dash stands where a water lacks an element of the mineral, gas or species, so that PHREEQC has no number for it: Gypsum in 2 of 10 waters, SO4-2 in all 10, Barite in 1.');
  check('  many, and the rest are counted', said('ABCDEFGH'.split('').map((p) => ({ name: `si_${p}`, none: 3, of: 10 })), 'draws', 'gap'),
    'A curve has a gap where a water lacks an element of the mineral, gas or species, so that PHREEQC has no number for it: A in 3 of 10 draws, B in 3, C in 3, D in 3, E in 3, F in 3, and 2 columns more.');
  check('nothing to say of a calculation with no time, or of columns that are whole', said([{ name: 'time', none: 10, of: 10 }, { name: 'pH', none: 0, of: 10 }]), '');

  console.log('\n--- a file with them in it ---');
  {
    const head = ['row', 'pH', 'pH, PHREEQC', 'si_Gypsum', 'gypsum', 'time'];
    const rows = [[1, 7, 7, -999.999, -99.99, -99], [2, 7, 7, 0.2, 0.2, -99], [3, 7, 7, -999.999, 'refused', -99], [4, 7, null, null, null, null]];
    const list = listed(head, rows);
    check('each column\'s marks are found and counted, but a time that no SOLUTION has', list, [{ name: 'si_Gypsum', mark: -999.999, times: 2 }, { name: 'gypsum', mark: -99.99, times: 1 }]);
    check('  and said', inFile(list), '-999.999 in si_Gypsum; -99.99 in gypsum: those are no numbers, but PHREEQC\'s marks for what is not there.');
    check('  one of them', inFile(list.slice(0, 1)), '-999.999 in si_Gypsum: that is no number, but PHREEQC\'s mark for what is not there.');
    check('  the same in many columns', inFile('ABCDE'.split('').map((p) => ({ name: `si_${p}`, mark: -999.999, times: 1 }))),
      '-999.999 in si_A, si_B, si_C and 2 more: that is no number, but PHREEQC\'s mark for what is not there.');
    check('  and nothing of a file without', inFile(listed(head, [[1, 7, 7, 0.1, 0.1, -99]])), '');
    check('  -99 under a heading of PHREEQC\'s, where it said that the database lacks a mineral, and never under one of the reader\'s own',
      listed(['Eh', 'Eh, PHREEQC', 'index'], [[-99, -99, -99], [-99, 5, -99]], ['Eh, PHREEQC', 'index']), [{ name: 'Eh', mark: -99, times: 1 }, { name: 'index', mark: -99, times: 2 }]);
    check('  a heading the table has too, saved as "la_Ca+2, PHREEQC", is the same column', listed(['la_Ca+2, PHREEQC'], [[-999.999]]), [{ name: 'la_Ca+2', mark: -999.999, times: 1 }]);
  }
  check('what each stands for', [standsFor('si_Gypsum', -999.999), standsFor('gypsum', -99.99), standsFor('x', -99), standsFor('k', -999.9), standsFor('I_R(D)', -9999.999), standsFor('dist_x', -99)], [
    'no such mineral, Gypsum: an element of it is missing from the water', 'a mineral, a gas or a species that the water has none of',
    'a mineral or a gas that the database does not have', 'a log K of what the database does not have', 'an isotope or a calculated value that has no number',
    'a calculation with no distance of its own, as a SOLUTION\'s']);

  console.log(failures.length ? `\n${failures.length} of ${checks} checks FAILED` : `\nall ${checks} checks passed`);
  // Not process.exit(): output still on its way to a pipe would be cut.
  process.exitCode = failures.length ? 1 : 0;
})();

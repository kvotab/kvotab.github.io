#!/usr/bin/env node
/* Slips in an input for PHREEQC (rtm/js/rtm-pqcheck.js). PHREEQC itself, the page's own copy, is asked about each: that it
   makes of the line what the page says it does, that it takes the line as each button puts it right, and that nothing is
   said of a line it reads as it was meant -- a comma in a comment, a title, a description or a BASIC program among them.

       node rtm/tests/test-pqcheck.js [-v]
*/
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const Check = require(path.join(root, 'rtm/js/rtm-pqcheck.js'));
const RtmChecks = require(path.join(root, 'rtm/js/rtm-checks.js'));
const RtmPhreeqc = require(path.join(root, 'rtm/js/rtm-phreeqc.js'));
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

const dat = fs.readFileSync(path.join(root, 'vendors/phreeqc/phreeqc.dat'), 'latin1');
const names = Check.namesOf(dat);
const slips = (text, more) => Check.slips(text, { names, database: 'phreeqc.dat', ...more });
/** A text with one of its slips put right, as the page puts it (RtmChecks.applyFix). */
function put(text, fix) {
  const e = RtmChecks.applyFix(text, fix);
  return e ? text.slice(0, e.from) + e.insert + text.slice(e.to) : null;
}
/** A text with the first fix of each of its slips made, one after another, until there is nothing more to say. */
function righted(text) {
  let t = text;
  for (let k = 0; k < 60; k++) {
    const s = slips(t).find((x) => x.fixes.length);
    if (!s) break;
    t = put(t, s.fixes[0]);
  }
  return t;
}

(async () => {
  let engine = await RtmPhreeqcEngine.create(createPhreeqc);
  engine.load(dat);
  /** What PHREEQC makes of an input: { row, warnings, error }, row the last of its selected output 1. */
  async function asked(input) {
    if (engine.broken) engine = await RtmPhreeqcEngine.create(createPhreeqc);
    engine.load(dat);
    try {
      const rows = engine.run(`${input}\nEND\n`, 1);
      const row = rows[rows.length - 1] || [];
      return { row, head: rows[0], warnings: engine.warnings(), error: '' };
    } catch (e) {
      return { row: null, warnings: engine.broken ? [] : engine.warnings(), error: e.message };
    }
  }
  const numbers = (r) => (r.row ? r.row.map((v) => (typeof v === 'number' ? Number(v.toPrecision(6)) : v)) : r.error);

  console.log('--- the keywords ---');
  check('the same as the reader of databases and inputs knows', [[...Check.KEYWORDS].sort(), [...Check.ALSO].sort()],
    [[...RtmPhreeqc.KEYWORDS].sort(), [...RtmPhreeqc.KEYWORD_NAMES].sort()]);

  /* ---- a comma in a number ---- */
  console.log('--- PHREEQC stops at a comma, and the page says at what it stops ---');
  const OUT = `
SELECTED_OUTPUT 1
 -reset false
 -pH true
 -pe true
 -temperature true
 -water true
 -ionic_strength true
 -totals Ca Na C S(6) K
USER_PUNCH 1
 -headings alk calcite X kin step gas ss
 10 PUNCH ALK, EQUI("Calcite"), TOT("X"), KIN("Slow"), TOTAL_TIME, GAS("CO2(g)"), LK_PHASE("Mine")`;
  const water = (more) => `SOLUTION 1\n units mmol/kgw\n Na 1\n Cl 1\n${more}`;
  // Each a line with %s for a number: what is written, 1,5 unless said, against what PHREEQC then reads, 1.
  const KINDS = [
    ['an amount', water(' Ca %s')],
    ['one with its unit and a charge after it', water(' Ca %s umol/kgw charge')],
    ['one with an exponent, 1,5e-3', water(' Ca %s'), '1,5e-3', '1', '1.5e-3'],
    ['a pH', water(' pH %s'), '7,5', '7', '7.5'],
    ['a pe', water(' pe %s'), '-2,5', '-2', '-2.5'],
    ['a temperature', water(' temp %s'), '15,5', '15', '15.5'],
    ['an alkalinity in mg/L as HCO3', 'SOLUTION 1\n units mg/L\n Na 100\n Alkalinity %s as HCO3', '122,5', '122', '122.5'],
    ['the water', water(' -water %s'), '0,5', '0.0', '0.5'],
    ['the index a pH is to hold a mineral at', water(' Ca 1\n C(4) 1\n pH 7 Calcite %s'), '0,5', '0', '0.5'],
    ['a saturation index', `${water(' Ca 1')}\nEQUILIBRIUM_PHASES 1\n Calcite %s 10`, '0,5', '0', '0.5'],
    ['the amount of a phase', `${water('')}\nEQUILIBRIUM_PHASES 1\n Calcite 0 %s`, '0,001', '0', '0.001'],
    ['the pressure of a gas', `${water(' Ca 1')}\nEQUILIBRIUM_PHASES 1\n CO2(g) %s`, '-3,5', '-3', '-3.5'],
    ['a reaction', `${water('')}\nREACTION 1\n NaCl 1\n %s mmol in 2 steps`],
    ['how much of a thing a reaction has', `${water('')}\nREACTION 1\n NaCl %s\n 1 mmol`, '0,5', '0', '0.5'],
    ['the temperature of a reaction', `${water(' Ca 1')}\nREACTION_TEMPERATURE 1\n %s`, '40,5', '40', '40.5'],
    ['an exchanger', `${water(' Ca 1')}\nEXCHANGE 1\n X %s\n -equilibrate 1`, '0,1', '0', '0.1'],
    ['a mixture', `${water(' Ca 1')}\nEND\nMIX 1\n 1 %s`, '0,5', '0', '0.5'],
    ['a log K', `PHASES\nMine\n NaCl = Na+ + Cl-\n log_k %s\n${water(' Ca 1')}`, '-8,48', '-8', '-8.48'],
    ['what there is of a reactant', `RATES\nSlow\n-start\n10 SAVE 0.1 * M * TIME\n-end\n${water('')}\nKINETICS 1\n Slow\n -formula NaCl 1\n -m0 %s\n -steps 1`, '0,01', '0', '0.01'],
    ['a gas phase', `${water(' Ca 1')}\nGAS_PHASE 1\n -fixed_pressure\n -pressure 1\n -volume 1\n CO2(g) %s`, '0,5', '0', '0.5'],
    ['a temperature under a spread of waters', 'SOLUTION_SPREAD\n -units mmol/kgw\nNumber\ttemp\tNa\tdescription\n1\t%s\t1\tdeep, 1,5 m', '15,5', '15', '15.5'],
    ['a water changed', `${water(' Ca 1')}\nEND\nSOLUTION_MODIFY 1\n -totals\n Na %s\nEND\nRUN_CELLS\n -cells 1`, '0,005', '0', '0.005'],
  ];
  for (const [what, input, was = '1,5', cut = '1', right = '1.5'] of KINDS) {
    const text = input.replace('%s', was);
    const [a, b, c] = [await asked(text + OUT), await asked(input.replace('%s', cut) + OUT), await asked(input.replace('%s', right) + OUT)];
    const list = slips(text);
    const said = list.length === 1 && list[0].kind === 'comma' ? list[0] : null;
    check(`${what}: ${was} is ${cut} to PHREEQC, which is said, and the button writes ${right}`,
      [String(numbers(a)) === String(numbers(b)), String(numbers(c)) !== String(numbers(b)), said && said.said, said && put(text, said.fixes[0])],
      [true, true, `PHREEQC stops at the comma of ${was}, and reads ${was.split(',')[0]}.`, input.replace('%s', right)]);
  }
  {
    // Where numbers follow one another, a comma may have been meant between two of them.
    const t = `${water('')}\nREACTION_TEMPERATURE 1\n 25,50`;
    const s = slips(t)[0];
    check('25,50 of a REACTION_TEMPERATURE may be one or two of them: a button for each',
      [s.fixes.map((f) => f.word), (await asked(put(t, s.fixes[1]) + OUT)).row[2]], [['Write 25.50', 'Write 25 50'], 50]);
    const u = `${water('')}\nREACTION 1\n NaCl 1\n 1,2,3 mmol`;
    const v = slips(u)[0];
    const [one, three] = [await asked(u + OUT), await asked(put(u, v.fixes[0]) + OUT)];
    check('1,2,3 mmol is 1 mmol to PHREEQC, and three steps once there are spaces, 6 mmol in all',
      [v.said, v.fixes.map((f) => f.word), Number(one.row[6].toFixed(6)), Number(three.row[6].toFixed(6))],
      ['PHREEQC stops at the comma of 1,2,3, and reads 1.', ['Write 1 2 3'], 0.002, 0.004]);
  }
  check('1,500 may be one and a half or fifteen hundred: a button for each', slips(water(' Ca 1,500'))[0].fixes.map((f) => f.word), ['Write 1.500', 'Write 1500']);
  check('1,500.0 and 1.500,5 are fifteen hundred', [slips(water(' Ca 1,500.0'))[0].fixes, slips(water(' Ca 1.500,5'))[0].fixes].map((f) => f.map((x) => x.word)),
    [['Write 1500.0'], ['Write 1500.5']]);
  check('two in a line are one thing to say, and one button puts both right',
    slips(water(' -isotope 13C -12,5 0,2')).map((s) => [s.said, s.fixes.map((f) => f.word)]),
    [['PHREEQC stops at the comma of -12,5 and 0,2, and reads -12 and 0.', ['Write -12.5 and 0.2']]]);
  {
    const row = 'SOLUTION_SPREAD\n -units mmol/kgw\nNumber\tpH\tNa\tK\tCl\tCa\n1\t7,1\t1,5\t0,2\t3,3\t0,8';
    const s = slips(row)[0];
    check('and many in a line are named by the first', [s.said, s.fixes[0].word, put(row, s.fixes[0]).split('\n')[3]],
      ['PHREEQC stops at the comma of 7,1, and of 4 numbers more on this line, and reads 7.', 'Write them with a point', '1\t7.1\t1.5\t0.2\t3.3\t0.8']);
  }
  {
    const t = water(' Ca 1,5\n K 2,5\n Mg 1,500\n pH 7,5');
    const all = Check.allPoints(slips(t));
    check('every plain one at once, where there are several; 1,500, which may be another number, is left',
      [all.word, put(t, all)], ['Write all 3 with a point', water(' Ca 1.5\n K 2.5\n Mg 1,500\n pH 7.5')]);
    check('and no such button for a single one', Check.allPoints(slips(water(' Ca 1,5'))), null);
  }

  console.log('--- a comma that PHREEQC reads as it was meant, or not at all, is none ---');
  const FINE = [
    ['a description, a title, a comment', 'TITLE Two waters, 1,5 and 2,5 mM\n Mixed 1,5 to 1\nSOLUTION 1 Well 3, 1,5 m down\n units mmol/kgw # 1,5 in the report\n Ca 1.5 # was 1,5\n'],
    ['a BASIC program', 'RATES\nSlow\n-start\n10 x = 1,5\n20 REM 1,5\n30 SAVE 0\n-end\nSOLUTION 1\n Na 1\nUSER_PUNCH 1\n -headings a b\n 10 PUNCH 1,5\n'],
    ['a list with a comma and a space after each', 'SOLUTION 1\n Na 1\nREACTION 1\n NaCl 1\n 1, 2, 3 mmol\n'],
    ['a value a batch fills in', 'SOLUTION 1\n pH {pH, lab}\n Na {Na}\n'],
    ['a description in a spread of waters', 'SOLUTION_SPREAD\n -units mmol/kgw\nNumber\tNa\tdescription\n1\t1.5\t1,5 m\n'],
    ['an option, with or without its hyphen', 'SOLUTION 1\n -temp 15\n density 1.02\n Redox pe\n UNITS mol/kgw\n Na 1 mmol/kgw as Na\n O(0) 1 O2(g) -0.7\n Mn 1e-6 pe\n Fe 1e-6 O(0)/O(-2)\n pH 7 charge\n'],
    ['an element in capitals, a state with a plus, two states of one', 'SOLUTION 1\n CA 1\n S(+6) 1\n N(3) N(5) 0.5\n Fe(2) 0.1\n Fe(3) 0.1\n Mn 1 mmol/kgw Fe(2)/Fe(3)\n'],
    ['a phase in small letters', 'SOLUTION 1\n Ca 1\n C(4) 1\nEQUILIBRIUM_PHASES 1\n calcite 0 0\n'],
    ['other names of the keywords', 'solution 1\n Na 1\n Ca 1\n C(4) 1\nPURE_PHASES 1\n Calcite 0 0\nEND\nuse solution 1\nSELECT_OUTPUT 1\n -totals Na Ca X\nEOF\n'],
    ['what the input defines itself', 'SOLUTION_MASTER_SPECIES\n Tr Tr+ 0 Tr 40\nSOLUTION_SPECIES\n Tr+ = Tr+\n log_k 0\nPHASES\nMine\n TrCl = Tr+ + Cl-\n log_k 1\nSOLUTION 1\n Tr 1\n Cl 1\nEQUILIBRIUM_PHASES 1\n Mine 0 0\n'],
    ['the page’s own example of a water', fs.readFileSync(path.join(root, 'rtm/js/rtm-ui-pq.js'), 'utf8').match(/const PQ_EXAMPLE = `([^`]+)`/)[1]],
  ];
  for (const [what, text] of FINE) {
    const r = what.startsWith('a value') ? { error: '', warnings: [] } : await asked(text);
    check(what, [slips(text).map((s) => s.said), r.error, r.warnings], [[], '', []]);
  }

  /* ---- a keyword that is none ---- */
  console.log('--- a keyword misspelt: PHREEQC does something else, and the word it may be is offered ---');
  const TAIL = '\nSELECTED_OUTPUT 1\n -reset false\n -temperature true\n -totals Na Ca C\nUSER_PUNCH 1\n -headings calcite n\n 10 PUNCH EQUI("Calcite"), CELL_NO\n';
  const WORDS = [
    ['SOLUTON 1\n Na 1\n Cl 1', 'SOLUTION'], ['SOLUTIONS 1\n Na 1\n Cl 1', 'SOLUTION'], ['Soluton 1\n Na 1\n Cl 1', null], ['Solutions 1\n Na 1\n Cl 1', 'SOLUTION'],
    ['SOLUTION1\n Na 1\n Cl 1', 'SOLUTION 1'], ['SLOUTION 1\n Na 1\n Cl 1', 'SOLUTION'],
    ['SOLUTION 1\n Ca 1\nEQUILIBRUM_PHASES 1\n Calcite 0 10', 'EQUILIBRIUM_PHASES'], ['SOLUTION 1\n Ca 1\nEquilibrium-Phases 1\n Calcite 0 10', 'EQUILIBRIUM_PHASES'],
    ['SOLUTION 1\n Ca 1\nREACTION TEMPERATURE 1\n 40', 'REACTION_TEMPERATURE'], ['SOLUTION 1\n Ca 1\nREACTION_TEMPRATURE 1\n 40', 'REACTION_TEMPERATURE'],
    ['SOLUTION 1\n Ca 1\nEDN\nSOLUTION 2\n Na 1', 'END'], ['SOLUTION 1\n Ca 1\nENDE\nSOLUTION 2\n Na 1', 'END'],
    ['SOLUTION 1\n Ca 1\nGAS PHASE 1\n -fixed_pressure\n CO2(g) 0.5', 'GAS_PHASE'], ['PHASE\nMine\n NaCl = Na+ + Cl-\n log_k 1\nSOLUTION 1\n Na 1', 'PHASES'],
    ['TITLE A water\nSOLUTON 1\n Na 1', 'SOLUTION'], ['SOLUTION 1\n Ca 1\nEXCHANGES 1\n X 0.1\n -equilibrate 1', 'EXCHANGE'],
  ];
  for (const [input, word] of WORDS) {
    const list = slips(input).filter((s) => s.kind === 'keyword');
    const line = input.split('\n').findIndex((l) => list[0] && l === input.split('\n')[list[0].line - 1]);
    if (!word) { check(`${input.split('\n')[0]}: seven letters, not in capitals, may be anything`, list.length, 0); continue; }
    const now = list.length === 1 ? put(input, list[0].fixes[0]) : '';
    const [a, b] = [await asked(input + TAIL), await asked(now + TAIL)];
    check(`${input.split('\n')[line]}: ${word}`,
      [list.map((s) => s.fixes[0].word), slips(now).length, !!a.error || a.warnings.length > 0 || String(numbers(a)) !== String(numbers(b)), b.error, b.warnings],
      [[`Write ${word}`], 0, true, '', []]);
  }
  {
    const list = slips('SOLUTION 1\n Ca 1\nEQUILIBRUM_PHASES 1\n Calcite 0 10\n');
    check('what follows it is looked at as if it stood there: Calcite is no element that is missing', list.map((s) => [s.line, s.said]),
      [[3, 'EQUILIBRUM_PHASES is no keyword of PHREEQC’s, which reads it, and what follows it, as a part of SOLUTION above. Is EQUILIBRIUM_PHASES meant?']]);
    check('at the top of a text what follows it is left out', slips('SOLUTON 1\n Na 1')[0].said,
      'SOLUTON is no keyword of PHREEQC’s, which leaves out what follows it. Is SOLUTION meant?');
  }
  check('words like a keyword that are none of it: names, prose, a title', [
    'TITLE Solutions of the site\n Reactions 1 and 2\nSOLUTION 1\n Na 1',
    'RATES\nReaction_1\n-start\n10 SAVE 0\n-end\nSOLUTION 1\n Na 1\nKINETICS 1\n Reaction_1\n -m0 1\n -steps 1',
    'SOLUTION SEAWATER\n Na 1', 'SOLUTION mix of two\n Na 1', 'SURFACE 1\n SITE_a 1 600 1',
  ].map((t) => slips(t).filter((s) => s.kind === 'keyword').length), [0, 0, 0, 0, 0]);
  {
    const t = 'Water of well 3\npH 7\n\nSOLUTION 1\n Na 1\nEND\nand so on\nSOLUTION 2\n Na 1';
    const list = slips(t);
    const now = list.reduceRight((x, s) => put(x, s.fixes[0]), t);
    check('lines under no keyword are left out, which is said once for all of them; as comments they are nothing to say',
      [list.map((s) => [s.line, s.said, s.fixes[0].word]), slips(now).length, (await asked(t)).warnings.length, (await asked(now)).warnings.length],
      [[[1, 'PHREEQC leaves out this line and the one after it: it starts at the first keyword.', 'Make them comments'],
        [7, 'PHREEQC leaves out this line: after END it goes on at the next keyword.', 'Make it a comment']], 0, 3, 0]);
  }
  check('a text without a single keyword', slips('Na;Cl\n1,5;2,5').map((s) => [s.said, s.fixes.length]),
    [['PHREEQC reads nothing of this: there is no keyword, such as SOLUTION, for it to start at.', 0]]);
  check('a model text of the page’s in its place', slips('# mine\n<SPECIES>\nA 1\n').map((s) => [s.line, s.said]),
    [[2, 'This is a model text of the page’s, not an input of PHREEQC’s: it belongs in the model text.']]);

  /* ---- what the database does not have ---- */
  console.log('--- an element that is not in the database, and how it is written there ---');
  {
    const element = async (name, ...more) => {
      const text = `SOLUTION 1\n units mmol/kgw\n Na 1\n Cl 1\n ${name} 1${more.join('')}`;
      const s = slips(text);
      return { text, s, a: await asked(text) };
    };
    // [as a laboratory has it, as phreeqc.dat has it]
    const CALLED = [['CO3', 'C(4)'], ['CO2', 'C(4)'], ['CO3-2', 'C(4)'], ['CO32-', 'C(4)'], ['SO4', 'S(6)'], ['SO4-2', 'S(6)'], ['SO42-', 'S(6)'], ['SO4--', 'S(6)'],
      ['NO3', 'N(5)'], ['NO3-', 'N(5)'], ['NO2', 'N(3)'], ['NH4', 'N(-3)'], ['NH4+', 'N(-3)'], ['PO4', 'P'], ['SiO2', 'Si'], ['SIO2', 'Si'], ['HS', 'S(-2)'], ['H2S', 'S(-2)'],
      ['Ca+2', 'Ca'], ['Ca2+', 'Ca'], ['Ca++', 'Ca'], ['Ca(2)', 'Ca'], ['Na+', 'Na'], ['Cl-', 'Cl'], ['Fe+2', 'Fe(2)'], ['Fe3+', 'Fe(3)'], ['Fe3', 'Fe(3)'], ['Fe(II)', 'Fe(2)'],
      ['Mn+2', 'Mn(2)'], ['Al+3', 'Al'], ['Sulfate', 'S(6)'], ['Calcium', 'Ca'], ['Chloride', 'Cl'], ['Alkalinty', 'Alkalinity'], ['Alk', 'Alkalinity'], ['CI', 'Cl']];
    const wrong = [];
    for (const [name, there] of CALLED) {
      const { text, s, a } = await element(name);
      const now = s.length === 1 && s[0].fixes.length ? put(text, s[0].fixes[0]) : '';
      const b = await asked(now);
      if (!(s.length === 1 && s[0].kind === 'element' && now === text.replace(` ${name} 1`, ` ${there} 1`)
        && a.warnings.some((w) => w.includes(`Could not find element in database, ${name}.`)) && !b.warnings.length && !b.error)) wrong.push([name, now.split('\n')[4], a.warnings, b.warnings, b.error]);
    }
    check(`${CALLED.length} names that PHREEQC leaves out of the water with a warning, each written as phreeqc.dat has it`, wrong, []);
    check('what is said of one', (await element('SO4')).s[0].said, 'phreeqc.dat has no element SO4, and PHREEQC leaves it out of the water. There it is S(6).');
    const h = (await element('HCO3')).s[0];
    check('HCO3 may be an alkalinity or a carbonate: both are offered', [h.said, h.fixes.map((f) => f.word)],
      ['phreeqc.dat has no element HCO3, and PHREEQC leaves it out of the water. There it is Alkalinity or C(4).', ['Write Alkalinity', 'Write C(4)']]);
    const se = await element('Se');
    check('one the database has under no name', [se.s.map((s) => [s.said, s.fixes.length]), se.a.warnings.length],
      [[['phreeqc.dat has no element Se, and PHREEQC leaves it out of the water: a database that has it may be opened, or the element defined in the input.', 0]], 1]);
    const ca = await element('ca');
    check('one in small letters, which PHREEQC refuses', [ca.s.map((s) => [s.said, s.fixes[0].word]), !!ca.a.error],
      [[['An element begins with a capital letter: PHREEQC will not run the input with ca in it.', 'Write Ca']], true]);
    // A mass is of something: 62 mg of nitrate is a millimole of nitrogen, 62 mg of nitrogen more than four.
    for (const [line, now, mmol, col] of [['NO3 62', 'N(5) 62 as NO3', 1, 'N'], ['SO4 96 mg/L charge', 'S(6) 96 mg/L as SO4 charge', null, ''], ['HCO3 61 # lab', 'Alkalinity 61 as HCO3 # lab', null, ''],
      ['SO4 {SO4}', 'S(6) {SO4} as SO4', null, ''], ['SO4 1 mmol/L', 'S(6) 1 mmol/L', null, ''], ['PO4 95 as P', 'P 95 as P', null, '']]) {
      const t = `SOLUTION 1\n units mg/L\n Na 100\n ${line}`;
      const got = put(t, slips(t)[0].fixes[0]);
      const r = mmol ? await asked(`${got}\nSELECTED_OUTPUT 1\n -reset false\n -totals ${col}`) : null;
      check(`${line} in mg/L is written ${now}${mmol ? `, which PHREEQC makes ${mmol} mmol of` : ''}`, [got.split('\n')[3], r ? Number((r.row[0] * 1000).toFixed(2)) : null], [` ${now}`, mmol]);
    }
    const heads = 'SOLUTION_SPREAD\n -units mmol/kgw\nNumber\tpH\tNa\tSO4\n1\t7\t1\t0.5';
    check('a heading of a spread of waters', [slips(heads).map((s) => [s.line, s.fixes[0].word]), (await asked(heads)).warnings.length, (await asked(righted(heads))).warnings], [[[3, 'Write S(6)']], 1, []]);
    const totals = 'SOLUTION 1\n Na 1\n S(6) 0.5\nSELECTED_OUTPUT 1\n -reset false\n -totals Na SO4';
    const before = await asked(totals);
    const after = await asked(righted(totals));
    check('a total that is asked for: a column of nought, and then of the sulphate',
      [slips(totals)[0].said, before.row[1], Number(after.row[1].toFixed(7))], ['phreeqc.dat has no element SO4: its column would be all 0. There it is S(6).', 0, 0.0005]);
    const commas = 'SOLUTION 1\n Na 1\n Ca 0.5\nSELECTED_OUTPUT 1\n -reset false\n -totals Na, Ca';
    check('names with commas between them, which PHREEQC takes for a part of them',
      [slips(commas)[0].said, (await asked(commas)).row[0], put(commas, slips(commas)[0].fixes[0]).split('\n')[5], Number((await asked(righted(commas))).row[0].toFixed(6))],
      ['PHREEQC takes the comma of Na, for a part of the name, and finds nothing so called: names are parted by spaces.', 0, ' -totals Na Ca', 0.001]);
  }
  console.log('--- a phase that is not there ---');
  for (const [text, words, wrong] of [
    ['SOLUTION 1\n Ca 1\nEQUILIBRIUM_PHASES 1\n Calcit 0 10', ['Write Calcite'], 'not run'],
    ['SOLUTION 1\n Ca 1\nEQUILIBRIUM_PHASES 1\n CO2 -3.5', ['Write CO2(g)'], 'not run'],
    ['SOLUTION 1\n Ca 1\nGAS_PHASE 1\n -fixed_pressure\n CO2 0.5', ['Write CO2(g)'], 'not run'],
    ['SOLUTION 1\n C(4) 1 mmol/kgw CO2 -3.5', ['Write CO2(g)'], 'not run'],
    ['SOLUTION 1\n Ca 1\n C(4) 1\n pH 7 Calcit', ['Write Calcite'], 'not run'],
    ['SOLUTION 1\n Ca 1\nSELECTED_OUTPUT 1\n -saturation_indices Gypsun', ['Write Gypsum'], 'no numbers'],
  ]) {
    const s = slips(text);
    const [a, b] = [await asked(text), await asked(righted(text))];
    check(`${text.split('\n')[s[0].line - 1].trim()}: ${words[0].toLowerCase()}`, [s.map((x) => x.kind), s[0].fixes.map((f) => f.word), wrong === 'not run' ? !!a.error : a.warnings.length > 0, b.error, b.warnings],
      [['phase'], words, true, '', []]);
  }
  check('one near no other is told, with where to look', slips('SOLUTION 1\n Ca 1\nEQUILIBRIUM_PHASES 1\n Portlandite 0 1').map((s) => [s.said, s.fixes.length]),
    [['phreeqc.dat has no phase Portlandite, and PHREEQC will not run the input. Look up how it is written there, or open a database that has it.', 0]]);
  check('no element and no phase is looked up without the database, nor in an input that includes a file',
    [Check.slips('SOLUTION 1\n SO4 1\nEQUILIBRIUM_PHASES 1\n Nope 0 1'), slips('INCLUDE$ more.dat\nSOLUTION 1\n SO4 1')], [[], []]);

  console.log('--- units and signs PHREEQC does not take ---');
  for (const [text, now] of [['units mM', 'units mmol/L'], ['units mmol/kg', 'units mmol/kgw'], ['units µg/L', 'units ug/L'], ['units mg l-1', 'units mg/l'], ['units mol/m3', 'units mmol/L'],
    ['units mg/dm3', 'units mg/L'], ['units mol / kgw', 'units mol/kgw'], ['pH = 7,5', 'pH 7.5'], ['temp = 40', 'temp 40'], ['temp=40', 'temp 40'], ['Ca: 1.5', 'Ca 1.5'], ['Ca=1.5', 'Ca 1.5'],
    ['Ca 1 mmol', 'Ca 1 mmol/kgw'], ['Ca,1.5', 'Ca 1.5']]) {
    const t = `SOLUTION 1\n ${text}\n Na 1\n Cl 1`;
    const right = righted(t);
    const [a, b] = [await asked(t + OUT), await asked(right + OUT)];
    check(`${text}: ${now}`, [slips(t).length, right.split('\n')[1].trim(), !!a.error || a.warnings.length > 0 || (text === 'temp = 40' && a.row[2] === 25), b.error, b.warnings], [1, now, true, '', []]);
  }
  for (const u of ['mol/L', 'mmoles/liter', 'milligrams/L', 'MMOL/KGW', 'mg/kgwater', 'ppm', 'PPB', 'umol/kgs', 'eq/L']) {
    const r = await asked(`SOLUTION 1\n units ${u}\n Na 0.001`);
    if (r.error || slips(`SOLUTION 1\n units ${u}\n Na 0.001`).length) failures.push(`${u} is a unit PHREEQC takes`);
  }
  check('nine units that PHREEQC takes are nothing to say', failures.some((f) => f.endsWith('is a unit PHREEQC takes')), false);
  check('one it has nothing like', slips('SOLUTION 1\n units ng/L\n Na 1').map((s) => [s.said, s.fixes.length]),
    [['PHREEQC does not know the unit ng/L, and will not run the input. It takes mol, g and eq, or these with m or u before them, per L, per kgw (a kilogram of water) or per kgs (of solution); and ppm, ppb and ppt.', 0]]);

  /* ---- a table ---- */
  console.log('--- the columns of a table ---');
  {
    const table = { name: 't.csv', columns: ['Na', 'Ca', 'note', 'K'], rows: [['1,5', '1.5', 'a, 1,5', '1,000'], ['2.5', '2', '', '2,500'], ['0,25', '', '', '1,250']] };
    const list = Check.columns(table, ['Na', 'Ca', 'K']);
    check('those the input asks for, with a comma in their numbers', list.map((s) => [s.name, s.said, s.fixes.map((f) => f.word)]), [
      ['Na', 'The table’s column Na has a comma in 2 of its numbers: PHREEQC stops at it, and reads 1,5 in row 1 as 1.', ['Write them with a point']],
      ['K', 'The table’s column K has a comma in 3 of its numbers: PHREEQC stops at it, and reads 1,000 in row 1 as 1.', ['Write them with a point', 'Write them without the comma']]]);
    const now = Check.pointed(table, list[0].fixes[0]);
    check('one put right is another table, and the rest of it as it was', [now.rows, table.rows[0][0]], [[['1.5', '1.5', 'a, 1,5', '1,000'], ['2.5', '2', '', '2,500'], ['0.25', '', '', '1,250']], '1,5']);
    check('and thousands', Check.pointed(table, list[1].fixes[1]).rows.map((r) => r[3]), ['1000', '2500', '1250']);
    check('a column that is not asked for is nothing to say', Check.columns(table, ['Ca']), []);
  }

  /* ---- its warnings ---- */
  console.log('--- PHREEQC’s warnings in plain words ---');
  {
    const r = await asked('foo\nSOLUTION 1\n Na 1\n SO4 1\n Se 1\nSELECTED_OUTPUT 1\n -totals CO3\n -saturation_indices Nope');
    check('those it gives most, with how a thing is written in the database', [...new Set(r.warnings.map((w) => Check.plain(w, { names, database: 'phreeqc.dat' })))].sort(), [
      'A line stands under no keyword, and is left out.', 'phreeqc.dat has no element CO3: its column is all 0.', 'phreeqc.dat has no element SO4: the water is worked out without it. There it is S(6).',
      'phreeqc.dat has no element Se: the water is worked out without it.', 'phreeqc.dat has no phase Nope: its column has no numbers.']);
    const again = [{ said: 'WARNING: Maximum iterations exceeded, 100\n', times: 4, first: 2 }, { said: 'WARNING: Trying smaller step size, pe step size 10, 5 ... \n', times: 6, first: 1 }];
    check('that it looked for the answer again is one thing, apart from the rest, in as many runs as the most of them',
      Check.told([...again, { said: r.warnings.find((w) => /SO4/.test(w)), times: 3, first: 7 }], { names, database: 'phreeqc.dat' }),
      { list: [{ said: 'phreeqc.dat has no element SO4: the water is worked out without it. There it is S(6).', times: 3, first: 7 }],
        retried: { said: 'PHREEQC did not find the answer at its first try, and found it with smaller steps or another tolerance.', times: 6, first: 1 } });
    const punched = await asked('SOLUTION 1\n Na 1\nSELECTED_OUTPUT 1\n -reset false\nUSER_PUNCH 1\n -headings a\n 10 PUNCH SI("Nope")');
    check('a mineral a program asks for that the database lacks', [Check.lacks(punched.warnings.map((said) => ({ said }))), Check.lacks(r.warnings.map((said) => ({ said }))), Check.plain(punched.warnings[0], { database: 'phreeqc.dat' })],
      [true, false, 'phreeqc.dat has no phase Nope, which the input asks for by name.']);
    const why = async (input) => Check.refused((await asked(input)).error);
    check('what it says of an input it does not run, without that it does not; and where it says no more than that',
      [await why('SOLUTION 1\n Ca 1\nEQUILIBRIUM_PHASES 1\n Calcit 0 1'), await why('SOLUTION 1\n units mM\n Ca 1')], ['Phase not found in database, Calcit.', 'PHREEQC gives no reason.']);
    check('and any other in its own', Check.plain('WARNING: Element C is contained in Calcite (which has 0.0 mass),\n\tbut is not in solution or other phases.'),
      'Element C is contained in Calcite (which has 0.0 mass), but is not in solution or other phases.');
  }

  /* ---- anything at all ---- */
  console.log('--- a text of any kind ---');
  {
    // Lines of inputs cut and put together at random, by a generator with a seed: nothing is thrown, and every fix still fits its text.
    let x = 20261226;
    const rand = (n) => { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; return x % n; };
    const pool = [...KINDS.flatMap((k) => k[1].split('\n')), ...FINE.flatMap((k) => k[1].split('\n')), ...WORDS.flatMap((k) => k[0].split('\n')),
      ',', ';', ';;', '\\', 'a\\', '#', '{', '}', '=', ':', '-', '- 1', 'units', '-units', ' Ca', '1,', ',1', '\t', '(', 'X(', 'units /', '1/1', '-totals ,', '-totals', '\u00b5', '-.-', '+'];
    let bad = '';
    let fixes = 0;
    for (let k = 0; k < 4000 && !bad; k++) {
      const text = Array.from({ length: 1 + rand(9) }, () => { const l = pool[rand(pool.length)]; return rand(4) ? l : l.slice(rand(l.length + 1)) + pool[rand(pool.length)].slice(0, rand(12)); }).join(rand(9) ? '\n' : ';');
      try {
        for (const s of slips(text)) {
          if (!s.said || !(s.line >= 0) || /undefined|NaN|null/.test(JSON.stringify([s.said, s.fixes.map((f) => f.word)]))) bad = `${JSON.stringify(text)}: ${JSON.stringify(s)}`;
          for (const f of s.fixes) { fixes += 1; const now = put(text, f); if (now === null || now === text) bad = `${JSON.stringify(text)}: ${JSON.stringify(f)}`; }
        }
      } catch (e) { bad = `${JSON.stringify(text)}: ${e.stack}`; }
    }
    check('4,000 texts of pieces: each fix fits, nothing is thrown', [bad, fixes > 2000], ['', true]);
  }

  console.log(`\n${checks - failures.length} of ${checks} checks passed${failures.length ? `; FAILED:\n  ${failures.join('\n  ')}` : ''}`);
  process.exitCode = failures.length ? 1 : 0;
})();

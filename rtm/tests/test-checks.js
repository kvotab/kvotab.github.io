#!/usr/bin/env node
/* What a text that compiles may not have meant (rtm/js/rtm-checks.js), and everything wrong with one that does not
   (rtm/js/rtm-problems.js): each slip said on its line, each edit offered putting it right -- made here, and the text
   compiled again -- and not a word of any example of the page, the built-in model or what From PHREEQC writes.

       node rtm/tests/test-checks.js [-v]
*/
'use strict';

const path = require('path');

const root = path.join(__dirname, '..', '..');
const load = (dir, file) => require(path.join(root, dir, file));
global.FacsimileModel = load('facsimile/js', 'facsimile-model.js');
global.FacsimileODE = load('resources/js', 'facsimile-solver.js');
global.RtmModel = load('rtm/js', 'rtm-model.js');
global.FacsimileOdeJulia = load('facsimile/js', 'facsimile-ode-julia.js');
global.RtmAccount = load('rtm/js', 'rtm-account.js');
global.RtmEdit = load('rtm/js', 'rtm-edit.js');
global.RtmChecks = load('rtm/js', 'rtm-checks.js');
global.RtmProblems = load('rtm/js', 'rtm-problems.js');
const { handleRtmMessage } = load('rtm/js', 'rtm-worker.js');
const { RTM_DEFAULT_MODEL } = load('rtm/js', 'rtm-default.js');
const { RTM_EXAMPLES } = load('rtm/js', 'rtm-examples.js');
const { RtmModel, RtmChecks, RtmProblems } = global;

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}

/** What the page says of a text that compiles, but for what the compiler warned of itself. */
const said = (text) => RtmChecks.check(text, RtmModel.compile(text)).filter((p) => !p.old);
/** A text with a fix put in. */
function mended(text, fix) {
  const e = RtmChecks.applyFix(text, fix);
  return e && text.slice(0, e.from) + e.insert + text.slice(e.to);
}
/** Every fault of a text that does not compile. */
// (By a clock that stands still: how long the search may take is tried by itself, further down.)
const faults = (text) => RtmProblems.findAll(text, RtmModel.compile, { now: () => 0 });
const batch = (species, reactions, more = '') => `<SETTINGS>\nMODE = batch\nTEND = 10\n\n<SPECIES>\n${species}\n${more}\n<REACTIONS>\n${reactions}\n`;

console.log('--- not a word of what is right ---');
{
  const spoken = [];
  for (const { id, text } of [{ id: 'the built-in model', text: RTM_DEFAULT_MODEL }, ...RTM_EXAMPLES]) {
    for (const p of said(text)) spoken.push([id, p.line, p.said]);
  }
  check(`nothing is said of the built-in model or any of the ${RTM_EXAMPLES.length} examples`, spoken, []);
}

console.log('\n--- a charge with its number before the sign ---');
{
  const text = batch('Ca2+ 1e-3\nCO32- 1e-3\nB 0', 'Ca2+ + CO32- => B, k = 1');
  const right = batch('Ca+2 1e-3\nCO3-2 1e-3\nB 0', 'Ca+2 + CO3-2 => B, k = 1');
  const [ca, co3, ...rest] = said(text);
  check('Ca2+ and CO32- are said, each on its line, and what each was read as', [ca.line, ca.said, co3.line, co3.said, rest], [
    6, 'Ca2+ is read as 2 Ca with charge +1, 80.2 g/mol. The number of a charge goes after its sign: Ca+2.',
    7, 'CO32- is read as 1 C and 32 O with charge -1, 524 g/mol. The number of a charge goes after its sign: CO3-2.', []]);
  check('  each has its button, and the first one for both', [ca.fixes.map((f) => f.word), co3.fixes.map((f) => f.word)],
    [['Change to Ca+2 everywhere', 'Change both charges'], ['Change to CO3-2 everywhere']]);
  const one = mended(mended(text, ca.fixes[0]), co3.fixes[0]);
  check('  each changed wherever it stands, one at a time or both at once: the text compiles, and nothing more is said of it',
    [one, mended(text, ca.fixes[1]), said(one)], [right, right, []]);
  check('  nothing is changed at once where one of the names is gone from the text', mended(text.replace(/CO32-/g, 'CO3-2'), ca.fixes[1]), null);
  const every = (text) => RtmChecks.check(text, RtmModel.compile(text)).map((p) => [p.line, p.said.split('. ')[0]]);
  check('  a line that does not balance for the name\'s sake is not told of beside it; one that does not balance of its own is',
    [every(batch('Ca2+ 1e-3\nCO3-2 1e-3\nCaCO3 0', 'Ca2+ + CO3-2 => CaCO3, k = 1')), every(batch('Ca2+ 1e-3\nH+ 0\nOH- 1e-3\nH2O 0', 'H+ + 2 OH- => H2O, k = 1'))],
    [[[6, 'Ca2+ is read as 2 Ca with charge +1, 80.2 g/mol']], [[6, 'Ca2+ is read as 2 Ca with charge +1, 80.2 g/mol'],
      [12, 'the charges do not balance, -1 on the left and 0 on the right.'], [12, 'the elements do not balance, 3 H and 2 O on the left, against 2 H and 1 O on the right.']]]);
  const others = 'UO22+ Fe(CN)63- UO2(CO3)34- SiF62- Ra2262+ Hg2+ PO43-'.split(' ');
  const meant = 'UO2+2 Fe(CN)6-3 UO2(CO3)3-4 SiF6-2 Ra226+2 Hg+2 PO4-3'.split(' ');
  check('  so are groups in brackets, halides and a nuclide\'s', said(batch(others.map((n) => `${n} 0`).join('\n'), 'H => H, k = 1', 'H 0'))
    .map((p) => p.fixes[0].renames[0].to), meant);
  check('  but not as many of a group, or an atom, as there is room for: Zr4(OH)15+, H7Si4O12-', said(batch('Zr4(OH)15+ 0\nH7Si4O12- 0\nCa2+ 0', 'Ca2+ => Ca2+, k = 1')).map((p) => p.line), [8]);
  check('  FeOH2+ and S2- in a text that has another written so, and there only; never a surface\'s', [
    said(batch('Ca2+ 0\nFeOH2+ 0\nS2- 0\nAlOH2+ surface 0\nAlOH surface sites=1e-3\nH+ 1e-7', 'Ca2+ => Ca2+, k = 1', '\n<EQUILIBRIUM>\nAlOH + H+ <=> AlOH2+, logK = 7\n')
      .replace('TEND = 10', 'TEND = 10\nEQUILIBRATE = always')).map((p) => p.said.split(' ')[0]),
    said(batch('Ca+2 0\nFeOH2+ 0\nS2- 0', 'S2- => S2-, k = 1'))], [['Ca2+', 'FeOH2+', 'S2-'], []]);
  const both = said(batch('Ca+2 1e-3\nCa2+ 1e-3', 'Ca2+ => Ca+2, k = 1'));
  check('  where the text has the right name too, both lines are named and nothing is offered', [both.map((p) => [p.line, p.fixes]), / Ca\+2 is a species already, on line 6: one of the two is too many\.$/.test(both[0].said)],
    [[[7, []]], true]);
  const ions = 'O2-\nHO2-\nMo7O24-\nCO3-\nCl2-\nHCO3-\nH2PO4-\nNH4+\nI3-\nHfo_wOH2+\nU4+ 0 z=4\nUO2+\nH+';
  check('  not a word of ions that are written so: O2-, HO2-, Mo7O24-, CO3-, Cl2-, H2PO4-, NH4+, UO2+, a surface\'s, one with its z=',
    said(batch(ions.split('\n').map((l) => (l.includes(' ') ? l : `${l} 0`)).join('\n'), 'H+ => H+, k = 1')), []);
}

console.log('\n--- what a species\' name is read as ---');
{
  const names = ['CO3-2', 'CO32-', 'Ca+2', 'H2O', 'CO2(g)', 'Fe(OH)3', 'CaSO4:2H2O', 'Ra226+2', 'U238', 'H3', 'OH-', 'MgCl2_6H2O', 'UF4_2_5H2O', 'HC_18O_3-', 'EDTA4-', 'EDTA-4', 'B', 'Fe', 'Tracer', 'UVIO2s+2'];
  const lines = [...names.map((n) => `${n} 0`), 'Fe5 0 z=3', 'X- exchanger 0.1', 'CaX2 0 exchange', 'e- electron pe=4'];
  const text = `<SPECIES>\n${lines.join('\n')}\n`;
  check('atoms, a nuclide as one, and the charge; a name that says no more than itself says nothing',
    Object.fromEntries(lines.map((l) => l.split(' ')[0]).map((n) => [n, RtmChecks.readAs(text, n)])), {
      'CO3-2': '1 C, 3 O, charge -2', 'CO32-': '1 C, 32 O, charge -1', 'Ca+2': '1 Ca, charge +2', H2O: '2 H, 1 O, no charge',
      'CO2(g)': '1 C, 2 O, no charge', 'Fe(OH)3': '1 Fe, 3 O, 3 H, no charge', 'CaSO4:2H2O': '1 Ca, 1 S, 6 O, 4 H, no charge',
      'Ra226+2': 'the nuclide Ra-226, charge +2', U238: 'the nuclide U-238, no charge', H3: 'the nuclide H-3, no charge', 'OH-': '1 O, 1 H, charge -1',
      MgCl2_6H2O: '1 Mg, 2 Cl, 12 H, 6 O, no charge', UF4_2_5H2O: '1 U, 4 F, 5 H, 2.5 O, no charge', 'HC_18O_3-': 'charge -1', 'EDTA4-': 'charge -1', 'EDTA-4': '', B: '', Fe: '', Tracer: '', 'UVIO2s+2': '', Fe5: '5 Fe, charge +3 by its z=', 'X-': '', CaX2: '', 'e-': '' });
  check('  one that is not in the list of species says nothing', RtmChecks.readAs(text, 'SO4-2'), '');
}

console.log('\n--- equilibria that nothing puts in force ---');
{
  const water = 'CO2 1e-3\nHCO3- 0\nH+ 1e-7';
  const text = batch(water, 'CO2 => CO2, k = 1', '\n<EQUILIBRIUM>\nCO2 <=> H+ + HCO3-, logK = -6.35\n');
  const got = said(text);
  check('a relation, and no EQUILIBRATE: said once, with the two ways', [got.map((p) => p.line), got[0].fixes.map((f) => f.word)],
    [[11], ['EQUILIBRATE = 1', 'EQUILIBRATE = always']]);
  const now = got[0].fixes.map((f) => mended(text, f));
  check('  each writes the setting after the others, and that is the end of it',
    [now.map((t) => t.split('\n')[3]), now.map((t) => said(t).length), RtmModel.compile(now[1]).heldEquilibria !== null],
    [['EQUILIBRATE = 1', 'EQUILIBRATE = always'], [0, 0], true]);
  check('  not a word where 0 is written out, or where the relation has a kf', [
    said(text.replace('TEND = 10', 'TEND = 10\nEQUILIBRATE = 0')).length, said(text.replace('logK = -6.35', 'logK = -6.35, kf = 1')).length], [0, 0]);
}

console.log('\n--- relations and phases that do not balance ---');
{
  // Each line in a text of its own, with every species it names; what is said of it.
  const of = (section, line, more = '') => {
    const names = [...new Set(line.split(',')[0].split(/\s(?:\+|<=>)\s/).map((t) => t.trim().replace(/^[\d.]+\s+/, '')))]
      .slice(section === 'PHASES' ? 1 : 0).filter((n) => n !== 'H2O' && !more.split('\n').some((l) => l.startsWith(`${n} `)));
    const text = batch(`${names.map((n) => `${n} 1e-3${n === 'e-' ? ' electron' : ''}`).join('\n')}\n${more}\nQ 1`, 'Q => Q, k = 1', `\n<${section}>\n${line}\n`)
      .replace('TEND = 10', 'TEND = 10\nEQUILIBRATE = 0');
    return RtmChecks.check(text, RtmModel.compile(text)).filter((p) => /balance|is read as/.test(p.said)).map((p) => p.said);
  };
  check('one ion too many, one H+ too many, in a relation and in a phase', [
    of('EQUILIBRIUM', 'CO2 <=> H+ + OH- + HCO3-, logK = -6.35'), of('EQUILIBRIUM', 'HCO3- <=> 2 H+ + CO3-2, logK = -10.33'), of('PHASES', 'Calcite <=> Ca+2 + 2 CO3-2, logK = -8.48'),
    of('PHASES', 'CaCO3 <=> Ca+2, logK = -8.48')], [
    ['the charges do not balance, 0 on the left and -1 on the right.', 'the elements do not balance, 2 O on the left, against 4 O and 3 H on the right.'],
    ['the charges do not balance, -1 on the left and 0 on the right.', 'the elements do not balance, 1 H on the left, against 2 H on the right.'],
    ['the charges do not balance, 0 on the left and -2 on the right.'],
    ['the charges do not balance, 0 on the left and +2 on the right.', 'the elements do not balance, 1 C and 3 O on the left, against none on the right.']]);
  const right = [
    ['EQUILIBRIUM', 'CO2 <=> H+ + HCO3-, logK = -6.35'], ['EQUILIBRIUM', 'H2O <=> H+ + OH-, logK = -14'], ['EQUILIBRIUM', 'A <=> C + e-, logK = 1'],
    ['EQUILIBRIUM', 'CO2(g) <=> CO2, logK = -1.47'], ['EQUILIBRIUM', 'HS- <=> S5-2 + H+, logK = 1'], ['EQUILIBRIUM', '2 UO2+2 + 2 H2O <=> UO2_2(OH)2+2 + 2 H+, logK = -5.6'],
    ['EQUILIBRIUM', 'Na+ + X- <=> NaX, logK = 0', 'X- exchanger 0.1\nNaX exchange 0'], ['EQUILIBRIUM', 'SOH + Zn+2 <=> SOZn + H+, logK = 1', 'SOH surface sites=1e-3\nSOZn surface 0'],
    ['PHASES', 'Gypsum <=> Ca+2 + SO4-2 + 2 H2O, logK = -4.58'], ['PHASES', 'CaSO4_2H2O <=> Ca+2 + SO4-2 + 2 H2O, logK = -4.58'], ['PHASES', 'CdSO4_2_7H2O <=> Cd+2 + SO4-2 + 2.67 H2O, logK = -1.87'],
    ['PHASES', 'Fe(OH)2_7Cl_3 + 2.7 H+ <=> Fe+3 + 2.7 H2O + 0.3 Cl-, logK = -3'], ['PHASES', 'V2O5 + H+ <=> VO2+ + 0.5 H2O, logK = -0.7'], ['PHASES', 'UO3(C) + 2 H+ <=> UO2+2 + H2O, logK = 7'],
    ['PHASES', 'C3FH6 + 12 H+ <=> 3 Ca+2 + 2 Fe+3 + 12 H2O, logK = 72'], ['PHASES', 'Illite_Imt-2 + 8.45 H+ <=> 0.24 Mg+2 + 0.76 K+ + 2.36 Al+3 + 3.39 H4SiO4, logK = 11'],
    ['PHASES', 'Fix_H+ <=> H+, logK = 0'], ['EQUILIBRIUM', 'Calcite <=> Ca+2 + CO3-2, logK = -8.48', 'Calcite mineral 0.01'],
  ];
  check('  not a word of what the databases write, nor of an exchanger\'s, a surface\'s or a couple of names',
    right.map((r) => [r[1], of(...r)]).filter(([, s]) => s.length), []);
  const both = '<SETTINGS>\nMODE = batch\nTEND = 10\nEQUILIBRATE = 1\n\n<SPECIES>\nCO2 1e-3\nHCO3- 0\nH+ 1e-7\nOH- 1e-7\nCO3-2 0\nCa+2 1e-3\n\n'
    + '<EQUILIBRIUM>\nCO2 <=> H+ + HCO3-, logK = -6.35\nH2O <=> H+ + OH-, logK = -14\nHCO3- <=> 2 H+ + CO3-2, logK = -10.33\n\n<PHASES>\nCalcite <=> 2 Ca+2 + CO3-2, logK = -8.48\n';
  check('  each on its own line, the relation\'s and the phase\'s', RtmChecks.check(both, RtmModel.compile(both)).map((p) => [p.line, p.said.split(',')[0]]),
    [[17, 'the charges do not balance'], [17, 'the elements do not balance'], [20, 'the charges do not balance']]);
}

console.log('\n--- one line that says two things ---');
{
  // The last line of a text of three species: what is said of it, and the line, or lines, that each button makes of it.
  const line = (what, section = 'REACTIONS') => {
    const text = `<SETTINGS>\nMODE = batch\nTEND = 10\nEQUILIBRATE = 1\n\n<SPECIES>\nA 1\nB 1\nC 1\n\n<${section}>\n${what}`;
    let got;
    try { got = RtmChecks.check(text, RtmModel.compile(text)).filter((p) => !p.old); } catch (e) { got = faults(text).faults; }
    return got.filter((p) => p.line === 12).map((p) => [p.said, ...p.fixes.map((f) => mended(text, f).split('\n').slice(11).join(' / '))]);
  };
  check('k given twice: refused, with both values, and either kept', line('A => B, k = 0.5, k = 5'),
    [['k is given twice on this line, 0.5 and 5: keep one.', 'A => B, k = 0.5', 'A => B, k = 5']]);
  check('  the same of a relation\'s logK, and of K beside a logK that is not its logarithm; not of one that is', [line('A <=> B, logK = -10.33, logK = -9', 'EQUILIBRIUM'),
    line('A <=> B, K = 4.5e-7, logK = -10.33', 'EQUILIBRIUM'), line('A <=> B, K = 4.5e-7, logK = -6.35', 'EQUILIBRIUM')], [
    [['logK is given twice on this line, -10.33 and -9: keep one.', 'A <=> B, logK = -10.33', 'A <=> B, logK = -9']],
    [['K = 4.5e-7 and logK = -10.33 on this line do not agree: keep one.', 'A <=> B, K = 4.5e-7', 'A <=> B, logK = -10.33']], []]);
  check('  and of a species\' D, under either name of it', [line('Q 1 D=1e-9 D=2e-9', 'SPECIES'), line('Q 1 De=1e-14 dm=2e-14 left=0', 'SPECIES')], [
    [['D is given twice on this line, 1e-9 and 2e-9: keep one.', 'Q 1 D=1e-9', 'Q 1 D=2e-9']],
    [['De = 1e-14 and dm = 2e-14 on this line say two things of one: keep one.', 'Q 1 De=1e-14 left=0', 'Q 1 dm=2e-14 left=0']]]);
  check('  the same value twice is let be', [line('A => B, k = 0.5, k = 5e-1'), line('Q 1 D=1e-9 D=1.0e-9', 'SPECIES')], [[], []]);
  check('two reactions on a line: refused, and put on lines of their own', [line('A => B, k = 0.5  B => C, k = 0.2'), line('A => B, k = 0.5; 2 B => 2 C, k = 0.2, C => A, k = 1'), line('A => B  B => C, k = 1')]
    .map((x) => [x.length, ...x[0]]), [
    [1, 'There is more than one reaction on this line: each goes on a line of its own.', 'A => B, k = 0.5 / B => C, k = 0.2'],
    [1, 'There is more than one reaction on this line: each goes on a line of its own.', 'A => B, k = 0.5 / 2 B => 2 C, k = 0.2 / C => A, k = 1'],
    [1, 'There is more than one reaction on this line: each goes on a line of its own.', 'A => B / B => C, k = 1']]);
  check('  indented as the line was', line('  A => B, k = 0.5 B => C, k = 0.2')[0].slice(1), ['  A => B, k = 0.5 /   B => C, k = 0.2']);
  check('  and two relations', line('A <=> B, logK = -6.35  B <=> C, logK = 1', 'EQUILIBRIUM'),
    [['There is more than one relation on this line: each goes on a line of its own.', 'A <=> B, logK = -6.35 / B <=> C, logK = 1']]);
  check('two arrows: refused, with the two lines that are meant', [line('A => B => C, k = 0.5'), line('A => 2 B => C, k = 0.5')], [
    [['Two arrows in one reaction: write A => B and B => C on lines of their own.']], [['Two arrows in one reaction: write A => 2 B and 2 B => C on lines of their own.']]]);
  check('kb where the arrow goes one way: said, and the arrow changed', [line('A => B, kf = 0.5, kb = 0.3'), line('A => B, k = 0.5, kb = 0.3')], [
    [['kb is not used: => goes one way. For both ways write <=>.', 'A <=> B, kf = 0.5, kb = 0.3']], [['kb is not used: => goes one way. For both ways write <=>.', 'A <=> B, kf = 0.5, kb = 0.3']]]);
  check('  k where it goes both ways: refused, and kf or => written; kf alone where the way back has its constant',
    [line('A <=> B, k = 0.5')[0].slice(1), line('A <=> B, k = 0.5, kb = 0.1')[0].slice(1)], [['A <=> B, kf = 0.5', 'A => B, k = 0.5'], ['A <=> B, kf = 0.5, kb = 0.1']]);
  check('an order: said, and the rate written that has it', line('A => B, k = 0.5, order = 2'),
    [['order is not used by the rate k*[A]. For another order write the rate: r = k*[A]^2.', 'A => B, r = k*[A]^2, k = 0.5']]);
  check('  a constant that no rate and no other name reads', [line('A => B, r = vm*[A]/(km + [A]), v0 = 1, vm = v0*2, km = 0.1, km2 = 3'), line('A => B, n = 3, k = 0.5')], [
    [['km2 is not used by the rate vm*[A]/(km + [A]).', 'A => B, r = vm*[A]/(km + [A]), v0 = 1, vm = v0*2, km = 0.1']], [['n is not used by the rate k*[A]. For another order write the rate: r = k*[A]^3.', 'A => B, r = k*[A]^3, k = 0.5']]]);
  check('  not a word of names that are read, one by way of another', line('A => B, r = vm*[A]/(km + [A]), v0 = 1, vm = v0*2, km = 0.1, on = water'), []);
}

console.log('\n--- one thing given on two lines ---');
{
  const head = '<SETTINGS>\nMODE = transport\nCELLS = 10\nLENGTH = 1\nTEND = 10\n';
  const text = `${head}TEND = 20\n\n<PARAMETERS>\nkc all 1\nkc 1-9 2\nkd all 1\nkd all 2\nkf all 1\nkg all 2*kf\nkf all 3\n\n<SPECIES>\nA 1 D=1e-2\n\n<INITIAL>\nA 0-3 1\nA 0-5 2\n\n<REACTIONS>\nA => , k = kc\n`;
  const got = said(text);
  check('a setting: both lines are named, and either is kept', [got[0].line, got[0].said, ...got[0].fixes.map((f) => [f.word, mended(text, f).split('\n').slice(0, 6).join('/')])], [
    5, 'TEND is given again on line 6, and the last counts: 20, not 10.',
    ['Keep TEND = 20', '<SETTINGS>/MODE = transport/CELLS = 10/LENGTH = 1/TEND = 20/'], ['Keep TEND = 10', '<SETTINGS>/MODE = transport/CELLS = 10/LENGTH = 1/TEND = 10/']]);
  check('a parameter, and a species in <INITIAL>, for all the cells of an earlier line; not one for some of them, nor one read between', got.slice(1).map((p) => [p.line, p.said]), [
    [11, 'kd is given again on line 12 for every cell this line names, and the last counts: this line does nothing.'],
    [21, 'A is given again on line 22 for every cell this line names, and the last counts: this line does nothing.']]);
  check('  the line taken out: the text compiles, and that is the end of it', said(mended(mended(mended(text, got[2].fixes[0]), got[1].fixes[0]), got[0].fixes[0])), []);
  const rock = (a, b) => said(`${head.replace('LENGTH = 1\n', 'LENGTH = 1\nAPERTURE = 1e-3\nMATRIX_CELLS = 5\nMATRIX_DEPTH = 0.1\nMATRIX_POROSITY = 0.01\n')}\n<PARAMETERS>\n${a}\n${b}\n\n<SPECIES>\nA 1 D=1e-2 De=1e-4\n\n<REACTIONS>\nA => , k = kc\n`).length;
  check('  one for the fracture beside one for the rock is let be; one for both after either, or the same again, is not',
    [rock('kc all 1 matrix', 'kc all 2 fracture'), rock('kc all 1', 'kc all 2 matrix'), rock('kc all 1 matrix', 'kc all 2'), rock('kc all 1 matrix', 'kc all 2 matrix')], [0, 0, 1, 1]);
  const after = (settings) => { const t = `<SETTINGS>\n${settings}\n\n<SPECIES>\nA 1\n`; return mended(t, { edits: [RtmChecks.setting(RtmChecks.read(t), 'GRID', 'log')] }).split('\n\n')[0].split('\n').pop(); };
  check('  a setting written stands under the others where they are in a column, and else as it is typed', [after('TIME_UNIT = year'), after('MODE = batch\nTEND = 1'), after('  MODE    = batch\n  TEND    = 1'), after('CELLS = 4\nMODE  = batch'), after('')],
    ['GRID = log', 'GRID = log', '  GRID    = log', 'GRID  = log', 'GRID = log']);
  check('  the last line of a text is taken out with the end of the one before it', mended('<SETTINGS>\nTEND = 1\nTEND = 2', { edits: [RtmChecks.cut(RtmChecks.read('<SETTINGS>\nTEND = 1\nTEND = 2'), 3)] }), '<SETTINGS>\nTEND = 1');
}

console.log('\n--- numbers that cannot be what they say ---');
{
  // Of a text with `line` in it, or lines: whether it is refused, what is said of the first of them, and that as each button leaves it.
  const TEXT = '<SETTINGS>\nMODE = transport\nCELLS = 4\nLENGTH = 1\nTEND = 1\nEQUILIBRATE = 1\nRIGHT = dirichlet\n\n<SPECIES>\nA 1 D=1e-3\nB 0\n\n<REACTIONS>\nA => B, k = 0.5\n';
  const of = (line, section = 'SETTINGS', more = '') => {
    const text = section === 'SETTINGS' ? TEXT.replace('TEND = 1', `TEND = 1\n${line}`) : TEXT.includes(`<${section}>`) ? TEXT.replace(`<${section}>`, `<${section}>\n${line}`) : `${TEXT}\n<${section}>\n${line}\n`;
    const all = more ? text.replace('\nB 0\n', `\nB 0\n${more}\n`) : text;
    const at = all.split('\n').indexOf(line.split('\n')[0]) + 1;
    let refused = false;
    let got;
    try { got = RtmChecks.check(all, RtmModel.compile(all)).filter((p) => !p.old); } catch (e) { refused = true; got = faults(all).faults; }
    return [refused, ...got.filter((p) => p.line === at).map((p) => [p.said, ...p.fixes.map((f) => mended(all, f).split('\n')[at - 1])])];
  };
  check('a fraction of 30 is refused, and 30 % written; one below 0, at 0, over 100 is refused', ['POROSITY = 30', 'POROSITY = 5', 'POROSITY = 0', 'POROSITY = -0.3', 'POROSITY = 250'].map((l) => of(l)), [
    [true, ['POROSITY is a fraction between 0 and 1, not 30: 30 % is 0.30.', 'POROSITY = 0.30']], [true, ['POROSITY is a fraction between 0 and 1, not 5: 5 % is 0.05.', 'POROSITY = 0.05']],
    [true, ['POROSITY is a fraction between 0 and 1, not 0.']], [true, ['POROSITY is a fraction between 0 and 1, not -0.3.']], [true, ['POROSITY is a fraction between 0 and 1, not 250.']]]);
  check('  a rock\'s likewise, but that it may be 0', [of('MATRIX_POROSITY = 2\nMATRIX_CELLS = 0'), of('MATRIX_POROSITY = 0\nMATRIX_CELLS = 0')], [[true, ['MATRIX_POROSITY is a fraction between 0 and 1, not 2: 2 % is 0.02.', 'MATRIX_POROSITY = 0.02']], [false]]);
  check('what must be above 0, and what cannot be below it, is refused, on its line', ['TEND = 0', 'TEND = -5 days', 'MAX_STEP = -1', 'PECLET = -2', 'SURFACE_LAYER = -0.1', 'APERTURE = -1e-3'].map((l) => of(l)), [
    [true, ['TEND = 0 must be above 0: it is how long the run goes on.']], [true, ['TEND = -5 days must be above 0: it is how long the run goes on.']], [true, ['MAX_STEP = -1 cannot be below 0.']],
    [true, ['PECLET = -2 cannot be below 0.']], [true, ['SURFACE_LAYER = -0.1 cannot be below 0.']], [true, ['APERTURE = -1e-3 cannot be below 0.']]]);
  check('  so is a D below 0; what the flow may do is not', [of('Q 1 D=-2e-9', 'SPECIES'), of('VELOCITY = -0.1\nADVECTION = 1')], [[true, ['D = -2e-9 for Q: a diffusivity is zero or more.']], [false]]);
  check('a refusal that is about a setting is on the setting\'s line', [of('GRID_POWER = -1')[1], of('CELLS = 0')[1], of('LENGTH = 0')[1]].map((p) => p[0]),
    ['GRID_POWER = -1 must be above zero.', 'Transport needs CELLS of at least 1.', 'Transport needs a LENGTH greater than zero.']);
  check('a K below 0 is refused, and is its logarithm', of('A <=> B, K = -6.35', 'EQUILIBRIUM'), [true, ['K = -6.35: K is above 0, and its logarithm is logK.', 'A <=> B, logK = -6.35']]);
  check('less than nothing: at the start, at an end, in some cells; not at an end that is a wall', [of('Q -1.0', 'SPECIES'), of('Q 0 left=-2 right=-3', 'SPECIES'), of('A 0-2 -1', 'INITIAL'),
    said(TEXT.replace('RIGHT = dirichlet\n', '').replace('A 1 D=1e-3', 'A 1 D=1e-3 right=-3')).filter((p) => /below 0/.test(p.said))], [
    [false, ['Q is given -1.0, below 0: there cannot be less than none of it.']],
    [false, ['Q is given -2 at the left end, below 0: there cannot be less than none of it.'], ['Q is given -3 at the right end, below 0: there cannot be less than none of it.']],
    [false, ['A is given -1, below 0: there cannot be less than none of it.']], []]);
  check('  a temperature, an alkalinity and a total may be', ['T -5', 'Alk -1e-3', 'TOTH -2e-3', 'H_tot -1'].map((l) => of(l, 'SPECIES')), [[false], [false], [false], [false]]);
  check('a pH for the concentration of H+, and its logarithm', [of('H+ 7', 'SPECIES'), of('H+ 7.4 left=6.5', 'SPECIES', 'Ca+2 1e-3 left=1e-3'), of('H+ -8', 'SPECIES'), of('H+ all 4', 'INITIAL', 'H+ 1e-7')], [
    [false, ['H+ takes a concentration, not a pH: pH 7 is 1e-7.', 'H+ 1e-7']],
    [false, ['H+ takes a concentration, not a pH: pH 7.4 is 3.98e-8.', 'H+ 3.98e-8 left=6.5'], ['H+ takes a concentration, not a pH: pH 6.5 is 3.16e-7.', 'H+ 7.4 left=3.16e-7']],
    [false, ['H+ takes a concentration, not its logarithm: -8 is 1e-8.', 'H+ 1e-8']], [false, ['H+ takes a concentration, not a pH: pH 4 is 1e-4.', 'H+ all 1e-4']]]);
  check('  not a word of an acid that has its anion, or of 1', [of('H+ 5', 'SPECIES', 'Cl- 5'), of('H+ 1', 'SPECIES')], [[false], [false]]);
  check('a rate constant below 0: told, and the minus taken out; not one of a rate of the line\'s own', [of('A => B, k = -0.5', 'REACTIONS'), of('A <=> B, kf = 1, kb = -2', 'REACTIONS'), of('A => B, r = k*[A], k = -0.5', 'REACTIONS')], [
    [false, ['k = -0.5 runs the reaction backwards, and what it uses up grows: the arrow says which way it goes, and k is above 0.', 'A => B, k = 0.5']],
    [false, ['kb = -2 runs the reaction backwards, and what it uses up grows: the arrow says which way it goes, and kb is above 0.', 'A <=> B, kf = 1, kb = 2']], [false]]);
  check('a K given as its logarithm; not a logK of 0, 0.3 or -6.35', ['4.5e-7', '0', '0.3', '-6.35'].map((v) => of(`A <=> B, logK = ${v}`, 'EQUILIBRIUM')), [
    [false, ['logK = 4.5e-7 says that K is 1. If 4.5e-7 is K itself, write K = 4.5e-7.', 'A <=> B, K = 4.5e-7']], [false], [false], [false]]);
  check('kelvin: told of and changed, refused or not; not of hot water that says it is under pressure', [of('TEMPERATURE = 298.15'), of('TEMPERATURE = 283'), of('TEMPERATURE = 363.15\nACTIVITY = davies'), of('TEMPERATURE = 300\nPRESSURE = 90'), of('TEMPERATURE = 95')], [
    [false, ['TEMPERATURE is in °C: 298.15 K is 25.', 'TEMPERATURE = 25']], [false, ['TEMPERATURE is in °C: 283 K is 9.85.', 'TEMPERATURE = 9.85']],
    [true, ['TEMPERATURE is in °C: 363.15 K is 90.', 'TEMPERATURE = 90']], [false], [false]]);
  check('a density in g/cm3, a pressure in pascal, part of a cell', [of('MATRIX_DENSITY = 2.65\nMATRIX_CELLS = 0'), of('PRESSURE = 5e6'), of('CELLS = 10.4')], [
    [false, ['MATRIX_DENSITY is in kg/m3: 2.65 g/cm3 is 2650.', 'MATRIX_DENSITY = 2650']],
    [false, ['PRESSURE is in atm: 5e6 Pa is 49.3.', 'PRESSURE = 49.3']], [false, ['CELLS is a whole number: 10.4 is taken as 10.', 'CELLS = 10']]]);
  check('a comma that parts a number where a blank would, and nothing else on the line refused it; not in a line that commas divide', [of('Q D=2,0E-8 left=1', 'SPECIES'), of('Q,D=0,1', 'SPECIES')], [
    [false, ['2,0E-8 is read as D = 2 and a start of 0E-8: a number is written with a point, 2.0E-8.', 'Q D=2.0E-8 left=1']], [false]]);
}

console.log('\n--- settings that nothing uses ---');
{
  // What is said of a text with these settings and this species' line: each with the line it is on, and what is written there or anew by its buttons.
  // The reaction is slow enough for four cells: a grid too coarse is told of as well (test-grid.js).
  const of = (settings, species = 'A 1 D=1e-2', reactions = 'A => , k = 1e-3', more = '') => {
    const text = `<SETTINGS>\n${settings}\n\n<SPECIES>\n${species}\n\n<REACTIONS>\n${reactions}\n${more}`;
    let got;
    try { got = RtmChecks.check(text, RtmModel.compile(text)); } catch (e) { got = faults(text).faults; }
    const lines = text.split('\n');
    return got.map((p) => [p.line ? lines[p.line - 1] : '', p.said, ...p.fixes.map((f) => {
      const now = mended(text, f).split('\n');
      return now.filter((l) => l && !lines.includes(l)).join(' / ');
    })]);
  };
  const column = 'MODE = transport\nCELLS = 4\nLENGTH = 1\nTEND = 1';
  check('a column without its MODE, and what says so where no setting does', [of('CELLS = 4\nLENGTH = 1\nLEFT = dirichlet\nTEND = 1'), of('TEND = 1', 'A 1 left=2')], [
    [['CELLS = 4', 'CELLS, LENGTH and LEFT are given, but not MODE = transport: this is one well-mixed water, and has no column.', 'MODE = transport']],
    [['A 1 left=2', 'left= and right= are the water at the ends of a column, and MODE = transport is not given: this is one well-mixed water.', 'MODE = transport']]]);
  check('  not where a batch is asked for, nor of a D alone', [of('MODE = batch\nCELLS = 4\nTEND = 1', 'A 1 left=2'), of('TEND = 1')], [[], []]);
  check('a flow that is not on; not where 0 is written, or TRAVEL_TIME turns it on', [of(`${column}\nVELOCITY = 1e-3\nPECLET = 8`), of(`${column}\nVELOCITY = 1e-3\nADVECTION = 0`), of(`${column}\nTRAVEL_TIME = 5\nPECLET = 8`), of(`${column}\nVELOCITY = 1e-3`, 'A 1')], [
    [['VELOCITY = 1e-3', 'VELOCITY and PECLET are given, but ADVECTION is not on: the water stands still.', 'ADVECTION = 1']], [], [],
    [['VELOCITY = 1e-3', 'VELOCITY is given, but ADVECTION is not on: the water stands still.', 'ADVECTION = 1']]]);
  check('  one that is on and has no speed: said once, whether anything else moves or not', [of(`${column}\nADVECTION = 1`), of(`${column}\nADVECTION = 1`, 'A 1')], [
    [['ADVECTION = 1', 'ADVECTION is on, but no VELOCITY is given, nor a TRAVEL_TIME: the water stands still.']],
    [['', 'Transport is on but nothing moves: give a species D = ... , or set a VELOCITY.']]]);
  check('  with 0 written out for the flow, what would have it used is said', of(`${column}\nVELOCITY = 1\nADVECTION = 0`, 'A 1'),
    [['ADVECTION = 0', 'Transport is on but nothing moves: give a species D = ... , or ADVECTION = 1 for the VELOCITY to be used.', 'ADVECTION = 1']]);
  check('the shape of a grid that is not that grid; not beside GRID = linear', [of(`${column}\nGRID_RATIO = 10`), of(`${column}\nGRID = log\nFACES = i/4`), of(`${column}\nGRID = linear\nGRID_POWER = 2`)], [
    [['GRID_RATIO = 10', 'GRID_RATIO is given, but not GRID = log: it is not used.', 'GRID = log']], [['FACES = i/4', 'FACES is given, but not GRID = faces: it is not used.', 'GRID = faces']], []]);
  check('water at an end that is a wall; not where the wall is written', [of(column, 'A 1 D=1 right=0'), of(`${column}\nRIGHT = neumann`, 'A 1 D=1 right=0'), of(`${column}\nRIGHT = dirichlet`, 'A 1 D=1 right=0')], [
    [['A 1 D=1 right=0', 'right= is given, and the right end is a wall, as it is where RIGHT is not given: nothing comes in there.', 'RIGHT = dirichlet']], [], []]);
  check('a fracture\'s wall with no rock and nothing on it', [of(`${column}\nAPERTURE = 1e-3`), of(`${column}\nAPERTURE = 1e-3`, 'A 1 D=1e-2 Kdf=1e-3')], [
    [['APERTURE = 1e-3', 'APERTURE is given, and nothing touches the rock: that goes with a rock matrix, MATRIX_DEPTH and MATRIX_POROSITY, or with a species\' Kdf.']], []]);
  check('equilibrium without relations', of('TEND = 1\nEQUILIBRATE = 1'), [['EQUILIBRATE = 1', 'EQUILIBRATE is on, but there is no <EQUILIBRIUM>: the page knows no relations of its own, so nothing is brought to equilibrium.']]);
  check('a time that is not given, in the model\'s unit; not where nothing goes on in it', [of('TIME_UNIT = year'), of('MODE = batch', 'A 1', '')], [
    [['', 'TEND, how long the run goes on, is not given: it is 1 year, unless Simulated time says otherwise.', 'TEND = 1']], []]);
  check('yes and no in every way they are taken', ['1', 'yes', 'TRUE', 'On', '1.0', '0', 'no', 'off', 'False', '0.0'].map((w) => RtmModel.compile(`<SETTINGS>\n${column}\nVELOCITY = 1\nADVECTION = ${w}\n<SPECIES>\nA 1 D=1\n`).settings.ADVECTION),
    [1, 1, 1, 1, 1, 0, 0, 0, 0, 0]);
  check('  another word is refused, not read as no; a scheme is told from it', [of(`${column}\nVELOCITY = 1\nADVECTION = ja`), of(`${column}\nVELOCITY = 1\nADVECTION = limited`), of(`${column}\nADVECTION = 2`)], [
    [['ADVECTION = ja', 'ADVECTION is 1 or 0, on or off, not "ja".', 'ADVECTION = 1', 'ADVECTION = 0']],
    [['ADVECTION = limited', 'ADVECTION is 1 or 0, on or off, not "limited".', 'ADVECTION = 1 / ADVECTION_SCHEME = limited']],
    [['ADVECTION = 2', 'ADVECTION is 1 or 0, on or off, not "2".', 'ADVECTION = 1', 'ADVECTION = 0']]]);
  check('what is refused for want of a setting has a button that writes it', [of('TEND = 1\nMATRIX_DEPTH = 0.1'), of(`${column}\nEXTRA_CELLS = 3`)].map((x) => [x[0][0], x[0][2]]), [
    ['MATRIX_DEPTH = 0.1', 'MODE = transport'], ['EXTRA_CELLS = 3', 'RIGHT = semi-infinite']]);
  check('a warning of the compiler\'s that is about a setting is on its line, with a button for what it advises', of(`${column}\nMATRIX_CELLS = 2\nMATRIX_DEPTH = 1\nMATRIX_POROSITY = 0.1\nMATRIX_FIRST = 0.2\nAPERTURE = 1e-3`, 'A 1 D=1e-2 De=1e-3').map((p) => [p[0], p[2]]),
    [['MATRIX_CELLS = 2', 'MATRIX_CELLS = 3']]);
}

console.log('\n--- a diffusivity and a velocity out of all reason ---');
{
  // Half a metre in cells of a centimetre: what is said of its species and settings, and what each button writes in place of what was there.
  const of = (settings, ...species) => {
    const text = `<SETTINGS>\nMODE = transport\nCELLS = 50\nLENGTH = 0.5\n${settings}\n\n<SPECIES>\n${species.join('\n')}\n`;
    const lines = text.split('\n');
    return said(text).filter((p) => / m²?\/| m\//.test(p.said)).map((p) => [lines[p.line - 1].split(' ')[0], p.said, ...p.fixes.map((f) => [f.word, mended(text, f).split('\n').filter((l) => l && !lines.includes(l)).join(' / ')])]);
  };
  const years = 'TIME_UNIT = year\nTEND = 1000';
  check('m2/s in a text of years: told in SI, and put in m2/a', of(years, 'I 0 left=1 D=1e-10'), [
    ['I', 'D = 1e-10 m²/a is 3.17e-18 m²/s, and a solute in water has about 1e-9. In 1000 a it spreads less than a cell.', ['It is in m²/s: change to 0.00315576', 'I 0 left=1 D=0.00315576']]]);
  check('  several at once, by one button; one that no unit makes right by itself', of(years, 'I 0 D=1e-10', 'K 0 D=0.03', 'L 0 D=2e-9', 'M 0 D=1e-20'), [
    ['I', 'D = 1e-10 m²/a is 3.17e-18 m²/s, and a solute in water has about 1e-9. In 1000 a it spreads less than a cell. The same goes for L.', ['They are in m²/s: change both', 'I 0 D=0.00315576 / L 0 D=0.0631152']],
    ['M', 'D = 1e-20 m²/a is 3.17e-28 m²/s, and a solute in water has about 1e-9. In 1000 a it spreads less than a cell.']]);
  check('  not one that spreads over its cells all the same, nor in seconds, where the number is what it is', [of('TIME_UNIT = year\nTEND = 1e8', 'Pu 0 D=1e-10'), of('TEND = 1e6', 'I 0 D=1e-10'), of('TEND = 1', 'I 0 D=1e-9')], [[], [], []]);
  check('cm2/s in a text of metres and seconds', of('TEND = 10 a', 'I 0 left=1 D=1e-5'), [
    ['I', 'D = 1e-5 m²/s, and a solute in water has about 1e-9. 1e-5 cm²/s is 1e-9 m²/s.', ['It is in cm²/s: change to 1e-9', 'I 0 left=1 D=1e-9']]]);
  check('m2/a where no unit of time is named: the number changed, or the text said to be in years', of('TEND = 1000', 'I 0 D=0.0315576'), [
    ['I', 'D = 0.0316 m²/s, and a solute in water has about 1e-9. 0.0316 m²/a is 1e-9 m²/s.', ['It is in m²/a: change to 1e-9', 'I 0 D=1e-9'], ['TIME_UNIT = year', 'TIME_UNIT = year']]]);
  check('  a dispersivity times a flow is no solute\'s D, nor is a model of ones', [of('TEND = 1e7\nADVECTION = 1\nVELOCITY = 1e-4', 'I 0 D=1e-5'), of('TEND = 10', 'I 0 D=1')], [[], []]);
  const rock = `${years}\nADVECTION = 1\nVELOCITY = 1\nMATRIX_DEPTH = 1\nMATRIX_POROSITY = 0.005\nAPERTURE = 1e-4`;
  check('a rock\'s De, likewise', [of(rock, 'I 0 De=1e-14'), of(rock, 'I 0 De=3e-7'), of(rock.replace(years, 'TEND = 1e9').replace('VELOCITY = 1', 'VELOCITY = 1e-7'), 'I 0 Dm=3e-6')], [
    [['I', 'De = 1e-14 m²/a is 3.17e-22 m²/s, and rock and clay have some 1e-14 to 1e-10.', ['It is in m²/s: change to 3.15576e-7', 'I 0 De=3.15576e-7']]], [],
    [['I', 'Dm = 3e-6 m²/s, and rock and clay have some 1e-14 to 1e-10. 3e-6 cm²/s is 3e-10 m²/s.', ['It is in cm²/s: change to 3e-10', 'I 0 Dm=3e-10'], ['It is in m²/a: change to 9.50643e-14', 'I 0 Dm=9.50643e-14']]]]);
  check('  not where there is no rock', of('TEND = 1', 'I 0 D=1e-9 Dm=1e-4'), []);
  check('a velocity in m/s in a text of years, and in m/a in one of seconds', [of(`${years}\nADVECTION = 1\nVELOCITY = 1e-8`, 'I 0 left=1'), of('TEND = 1e10\nADVECTION = 1\nVELOCITY = 2', 'I 0 left=1')], [
    [['VELOCITY', 'VELOCITY = 1e-8 m/a is 3.17e-16 m/s: in 1000 a the water moves less than a cell.', ['It is in m/s: change to 0.315576', 'VELOCITY = 0.315576']]],
    [['VELOCITY', 'VELOCITY = 2 m/s: in 1e10 s the water goes through the column 4e10 times. 2 m/a is 6.34e-8 m/s.', ['It is in m/a: change to 6.33762e-8', 'VELOCITY = 6.33762e-8']]]]);
  check('  a clock that is no time has no seconds', of(`${years}\nCLOCK = distance (m)`, 'I 0 left=1 D=1e-10'), []);
}

console.log('\n--- a name in <SPECIES> that is no species ---');
{
  const of = (species, reactions = 'A => , k = 1', settings = '') => {
    const text = `<SETTINGS>\nMODE = batch\nTEND = 1\n${settings}\n<SPECIES>\nA 1\n${species}\n\n<REACTIONS>\n${reactions}\n`;
    return said(text).map((p) => [p.said, ...p.fixes.map((f) => mended(text, f).split('\n').filter((l) => l && !text.split('\n').includes(l)).join(' / '))]);
  };
  const is = (name) => `${name} is read as a substance of that name, which nothing here uses. `;
  check('a pH, a pe, an Eh, a temperature: said, and written where each belongs', [of('pH 7.4'), of('pe 4'), of('Eh 0.3'), of('temp 15')], [
    [[`${is('pH')}The pH of the water is that of its H+: H+ 3.98e-8.`, 'H+ 3.98e-8']], [[`${is('pe')}The pe of the water is that of its e-: e- electron pe=4.`, 'e- electron pe=4']],
    [[`${is('Eh')}The Eh of the water is that of its e-: e- electron pe=5.07.`, 'e- electron pe=5.07']], [[`${is('temp')}The temperature is a setting, TEMPERATURE.`, 'TEMPERATURE = 15']]]);
  check('  no button where the water has its H+ already, or its temperature', [of('pH 7\nH+ 1e-7'), of('temp 15', 'A => , k = 1', 'TEMPERATURE = 25\n')].map((x) => x[0].length), [1, 1]);
  check('  not a word where something reads it: it is the text\'s own', of('temp 15', 'A => , r = 0.1*[A]*[temp]'), []);
}

console.log('\n--- water that comes in as the old water ---');
{
  const column = (species, more = '') => `<SETTINGS>\nMODE = transport\nLENGTH = 0.1\nCELLS = 20\nTEND = 1e5\nADVECTION = 1\nVELOCITY = 1e-6\n${more}\n<SPECIES>\n${species}\n`;
  const of = (text) => said(text).map((p) => [p.line, p.said, ...p.fixes.map((f) => f.word)]);
  const brine = column('Ca+2 0 D=1e-9 left=5e-3\nNa+ 1e-2 D=1e-9   # the old water\nCl- 1e-2 D=1e-9 left=1e-2');
  check('an ion of the old water with no left=, where another water comes in: what it does to the charges, and the button', of(brine), [
    [11, 'Na+ has no left=, and so comes in with the water as it is in the column at the start, 0.01. The water that comes in is then out of charge '
      + 'balance by 33 %; without Na+ it is in balance.', 'Na+ left=0']]);
  const right = mended(brine, said(brine)[0].fixes[0]);
  check('  the button writes it on the line, before what is said after a #, and nothing is left to say', [right.split('\n')[10], of(right)], ['Na+ 1e-2 D=1e-9 left=0   # the old water', []]);
  check('  the model reckons the same: the charge balance of what comes in', ['Na+ 1e-2 D=1e-9 ', 'Na+ 1e-2 D=1e-9 left=0 '].map((line) => {
    const m = RtmModel.compile(brine.replace('Na+ 1e-2 D=1e-9 ', line));
    const z = [2, 1, -1];
    const c = m.speciesList.map((sp) => (sp.left === null ? sp.initial : sp.left));
    return Math.round((100 * c.reduce((a, x, k) => a + z[k] * x, 0)) / c.reduce((a, x, k) => a + Math.abs(z[k]) * x, 0));
  }), [33, 0]);
  check('  two of them, with one button', of(column('Ca+2 0 D=1e-9 left=5e-3\nNa+ 6e-3 D=1e-9\nK+ 4e-3 D=1e-9\nCl- 1e-2 D=1e-9 left=1e-2')).map((p) => p.slice(1)), [
    ['Na+ and K+ have no left=, and so come in with the water as they are in the column at the start, 0.006 and 0.004. The water that comes in is then '
      + 'out of charge balance by 33 %; without Na+ and K+ it is in balance.', 'left=0 for Na+ and K+']]);
  check('  water that comes from the right: right=', of(column('Ca+2 0 D=1e-9 right=5e-3\nNa+ 1e-2 D=1e-9\nCl- 1e-2 D=1e-9 right=1e-2', 'RIGHT = dirichlet\nLEFT = free')
    .replace('VELOCITY = 1e-6', 'VELOCITY = -1e-6')).map((p) => p[2]), ['Na+ right=0']);
  check('  not of ions both waters have, of a start that is out of balance itself, of two that would each do, nor of water that is let in by <INFLOW>', [
    column('Na+ 1e-2 D=1e-9\nCl- 1e-2 D=1e-9\nBr- 0 D=1e-9 left=1e-6'),
    column('Ca+2 0 D=1e-9 left=5e-3\nNa+ 2e-2 D=1e-9\nCl- 1e-2 D=1e-9 left=1e-2'),
    column('Ca+2 0 D=1e-9 left=5e-3\nNa+ 1e-2 D=1e-9\nK+ 1e-2 D=1e-9\nCl- 2e-2 D=1e-9 left=2e-2'),
    `${brine}\n<INFLOW>\nt 1e4\nCa+2 1e-2\nCl- 2e-2\n`].map((t) => of(t).length), [0, 0, 0, 0]);
}

console.log('\n--- the edits ---');
{
  const r = RtmChecks.read('<SETTINGS>\n  MODE        = batch\n  TEND        = 10   # s\n\n<SPECIES>\nA 1\n');
  check('a setting written after the last, its = under the others\' and past the comment', RtmChecks.setting(r, 'PRESSURE', 2),
    { line: 3, from: 24, to: 24, insert: '\n  PRESSURE    = 2', was: '' });
  check('  one that is there already has its value changed, the comment left', RtmChecks.setting(r, 'TEND', 20), { line: 3, from: 16, to: 18, insert: '20', was: '10' });
  check('  and a text without settings gets some', mended('<SPECIES>\nA 1\n', { edits: [RtmChecks.setting(RtmChecks.read('<SPECIES>\nA 1\n'), 'TEND', 5)] }),
    '<SETTINGS>\nTEND = 5\n\n<SPECIES>\nA 1\n');
  const fix = { edits: [RtmChecks.put(RtmChecks.read('A 1\nB 2'), 2, 2, 3, '3')] };
  check('an edit is made only where what it changes still stands', [mended('A 1\nB 2', fix), mended('A 1\nB 4', fix), mended('A 1', fix)], ['A 1\nB 3', null, null]);
}

console.log('\n--- everything wrong at once ---');
{
  const text = batch('A 1\nB 0,5\nC zero', 'A => B, k = 0,2\nA + Q => C, k = 1\nB => C').replace('TEND', 'TENDD');
  const got = faults(text);
  check('every line that is wrong, in the order of the text, and all of them, two with the same slip told of together', [got.faults.map((f) => f.line), got.whole], [[3, 7, 8, 12, 13], true]);
  check('  and none that only follows from another: B and C are names all the same', got.faults.filter((f) => /"[BC]" is used/.test(f.said)), []);
  const commas = got.faults.filter((f) => /decimal comma/.test(f.said));
  check('  a decimal comma is named for what it is, with the number as it should be', commas.map((f) => [f.line, f.said, f.fixes.map((x) => x.word)]),
    [[7, '0,5 has a decimal comma: a number is written with a point, 0.5. The same on line 11.', ['Change to 0.5', 'Change both decimal commas']]]);
  check('  and put right, one or both', commas[0].fixes.map((f) => { const lines = mended(text, f).split('\n'); return [lines[6], lines[10]]; }), [['B 0.5', 'A => B, k = 0,2'], ['B 0.5', 'A => B, k = 0.2']]);
  check('one with nothing wrong has none', faults(batch('A 1\nB 0', 'A => B, k = 1')), { faults: [], whole: true });
  const two = batch('Usite 1\nB 0', 'U_site => B, r = k[U_site]');
  check('a second and a third thing wrong with one line are found with the first, each where it stands on the line as it is', faults(two).faults.map((f) => [f.line, two.split('\n')[f.line - 1].slice(f.from, f.to), f.fixes[0].word]),
    [[10, 'k[U_site]', 'Change to k*[U_site]'], [10, 'U_site', 'Change to Usite'], [10, 'k', 'Add k = 1 to the line']]);
  check('  each put right by itself, in any order', [0, 1, 2].map((i) => mended(two, faults(two).faults[i].fixes[0]).split('\n')[9]),
    ['U_site => B, r = k*[U_site]', 'Usite => B, r = k[Usite]', 'U_site => B, r = k[U_site], k = 1']);
  let n = 0;
  const slow = RtmProblems.findAll(text, (t) => { n += 1; return RtmModel.compile(t); }, { now: () => n * 400 });
  check('a text slow to compile is looked through for a while only, and the list says it may not be whole', [slow.whole, slow.faults.length < 6], [false, true]);
}

console.log('\n--- what to write instead ---');
{
  const s = (settings, species, reactions, more = '') => `<SETTINGS>\n${settings}\n\n<SPECIES>\n${species}\n${more}\n<REACTIONS>\n${reactions}\n`;
  const one = (reactions, species = 'A 1\nB 0') => s('MODE = batch\nTEND = 1', species, reactions);
  // What the slip is, the text as it is typed, and the text as it was meant.
  const SLIPS = [
    ['a decimal comma, in every kind of line', s('MODE = batch\nTEND = 0,5', 'A 0,5\nB 0', 'A => B, k = 1,5e-3\nB => , r = 0,1*[B]'), s('MODE = batch\nTEND = 0.5', 'A 0.5\nB 0', 'A => B, k = 1.5e-3\nB => , r = 0.1*[B]')],
    ['a unit after an amount', s('MODE = batch\nTEND = 1\nCONC_UNIT = mol/kgw', 'A 1 mmol/kgw\nB 0', 'A => B, k = 1'), s('MODE = batch\nTEND = 1\nCONC_UNIT = mol/kgw', 'A 0.001\nB 0', 'A => B, k = 1')],
    ['a unit after a length', s('MODE = transport\nTEND = 1\nLENGTH = 10 cm', 'A 0 D=1e-9 left=1\nB 0', 'A => B, k = 1'), s('MODE = transport\nTEND = 1\nLENGTH = 0.1', 'A 0 D=1e-9 left=1\nB 0', 'A => B, k = 1')],
    ['a unit after a rate constant', one('A => B, k = 0.5 1/s'), one('A => B, k = 0.5')],
    ['blanks round the = of a species\' D', s('MODE = transport\nTEND = 1', 'A 0 D = 2e-8 left=1\nB 0', 'A => B, k = 1'), s('MODE = transport\nTEND = 1', 'A 0 D=2e-8 left=1\nB 0', 'A => B, k = 1')],
    ['a power of ten that has lost its height, or its sign its height', one('A => B, k = 2·10-3', 'A 6×1023\nB 0'), one('A => B, k = 2e-3', 'A 6e23\nB 0')],
    ['a point between two digits, raised', one('A => B, k = 1·5'), one('A => B, k = 1.5')],
    ['a raised power', one('A => B, k = 1, r = k·[A]²'), one('A => B, k = 1, r = k·[A]^2')],
    ['an ion by its signs', one('Ca++ => B, k = 1', 'Ca++ 1e-3\nB 0'), one('Ca+2 => B, k = 1', 'Ca+2 1e-3\nB 0')],
    ['an ion with its charge after a ^', one('CO3^2- => B, k = 1', 'CO3^2- 1e-3\nB 0'), one('CO3-2 => B, k = 1', 'CO3-2 1e-3\nB 0')],
    ['two ions as print has them', one('Ca²⁺ + CO₃²⁻ => B, k = 1', 'Ca²⁺ 1e-3\nCO₃²⁻ 1e-3\nB 0'), one('Ca+2 + CO3-2 => B, k = 1', 'Ca+2 1e-3\nCO3-2 1e-3\nB 0')],
    ['no comma before k', one('A => B k = 1'), one('A => B, k = 1')],
    ['no comma between kf and kb', one('A <=> B kf = 1 kb = 2'), one('A <=> B, kf = 1, kb = 2')],
    ['no * after a constant, on several lines', one('A => B, k = 1, r = k[A]\nB => , k = 2, r = 2k[B]'), one('A => B, k = 1, r = k*[A]\nB => , k = 2, r = 2*k*[B]')],
    ['K for k', one('A => B, K = 0.5'), one('A => B, k = 0.5')],
    ['k1 and k2 for kf and kb', one('A <=> B, k1 = 1, k2 = 2'), one('A <=> B, kf = 1, kb = 2')],
    ['a bracket not closed', one('A => B, r = 0.5*([A] + 1'), one('A => B, r = 0.5*([A] + 1)')],
    ['a bracket too many', one('A => B, r = 0.5*[A])'), one('A => B, r = 0.5*[A]')],
    ['headings without their < and >', 'SETTINGS\nTEND = 1\n\nSPECIES\nA 1\nB 0\n\nREACTIONS\nA => B, k = 1\n', '<SETTINGS>\nTEND = 1\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = 1\n'],
    ['no <REACTIONS>', '<SPECIES>\nA 1\nB 0\n\nA => B, k = 1\n', '<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = 1\n'],
    ['headings misspelt', '<SPECIE>\nA 1\nB 0\n\n<REACTION>\nA => B, k = 1\n', '<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = 1\n'],
    ['a species twice', one('A => B, k = 1', 'A 1\nB 0\nA 1'), one('A => B, k = 1')],
    ['a setting misspelt', s('MODE = batch\nTEDN = 1', 'A 1\nB 0', 'A => B, k = 1'), one('A => B, k = 1')],
    ['a setting without its =', s('MODE = batch\nTEND 1', 'A 1\nB 0', 'A => B, k = 1'), one('A => B, k = 1')],
    ['a setting\'s value misspelt', s('MODE = trasport\nTEND = 1', 'A 1\nB 0', 'A => B, k = 1'), s('MODE = transport\nTEND = 1', 'A 1\nB 0', 'A => B, k = 1')],
    ['a species in other letters', one('Usite => B, k = 1', 'U_site 1\nB 0'), one('U_site => B, k = 1', 'U_site 1\nB 0')],
    ['a species that has no line, given one in the others\' columns', one('Aq + Q => B, k = 1', 'Aq    1\nB     0'), one('Aq + Q => B, k = 1', 'Aq    1\nB     0\nQ     0')],
    ['a constant in other letters', one('A => B, kc = 1, r = Kc*[A]'), one('A => B, kc = 1, r = kc*[A]')],
    ['a dispersivity', s('MODE = transport\nTEND = 1\nLENGTH = 10\nDISPERSIVITY = 0.1\nADVECTION = 1\nVELOCITY = 1', 'A 0 left=1\nB 0', 'A => B, k = 1'),
      s('MODE = transport\nTEND = 1\nLENGTH = 10\nPECLET = 100\nADVECTION = 1\nVELOCITY = 1', 'A 0 left=1\nB 0', 'A => B, k = 1')],
    ['no rate given', one('A => B'), one('A => B, k = 1')],
    ['half-lives', one('A => B, half-life = 5 d\nB => , t1/2 = 2 min'), one('A => B, k = ln(2)/432000\nB => , k = ln(2)/120')],
    ['kelvin', s('MODE = batch\nTEND = 1\nTEMPERATURE = 298 K', 'A 1\nB 0', 'A => B, k = 1'), s('MODE = batch\nTEND = 1\nTEMPERATURE = 24.85', 'A 1\nB 0', 'A => B, k = 1')],
    ['another language\'s comments', '// a model\n<SPECIES>\nA 1 // the first\nB 0\n<REACTIONS>\nA => B, k = 1\n', '# a model\n<SPECIES>\nA 1 # the first\nB 0\n<REACTIONS>\nA => B, k = 1\n'],
    ['arrows without a blank', one('A→B, k = 1\nB->A, k = 2'), one('A => B, k = 1\nB => A, k = 2')],
    ['if( )', one('A => B, r = if([A] > 0.5, 2, 0)'), one('A => B, r = step([A] - 0.5)*2')],
    ['cells counted from 1', s('MODE = transport\nTEND = 1\nCELLS = 10', 'A 1\nB 0', 'A => B, k = 1', '\n<INITIAL>\nA 1-10 2\n'), s('MODE = transport\nTEND = 1\nCELLS = 10', 'A 1\nB 0', 'A => B, k = 1', '\n<INITIAL>\nA 0-9 2\n')],
    ['a line that has strayed', one('A => B, k = 1', 'A 1\nB => , k = 2\nB 0'), one('B => , k = 2\nA => B, k = 1')],
    ['a constant on a line of its own', one('A => B\nk = 0.5'), one('A => B, k = 0.5')],
    ['a comma between the thousands', one('A => B, k = 1', 'A 4,000\nB 0'), one('A => B, k = 1', 'A 4000\nB 0')],
    ['a + without its blanks', one('A+B => , k = 1'), one('A + B => , k = 1')],
    ['a number after the equation, with nothing to say what it is', one('A => B, 0.5'), one('A => B, k = 0.5')],
    ['a blank in a number', one('A => B, k = 1', 'A 1.0 E-3\nB 0'), one('A => B, k = 1', 'A 1.0E-3\nB 0')],
    ['another program\'s name for the time', s('MODE = batch\nTMAX = 1', 'A 1\nB 0', 'A => B, k = 1'), one('A => B, k = 1')],
    ['a setting among the parameters', `${one('A => B, k = km')}\n<PARAMETERS>\nLENGTH = 10\nkm = 1\n`, `<SETTINGS>\nLENGTH = 10\n${one('A => B, k = km').slice(11)}\n<PARAMETERS>\nkm = 1\n`],
    ['parameters with an = before their cells, and with no value', `${s('MODE = transport\nTEND = 1\nCELLS = 10', 'A 1\nB 0', 'A => B, r = (km + kn)*[A]')}\n<PARAMETERS>\nkm = 0-4 0.2\nkm 5-9\nkn\n`,
      `${s('MODE = transport\nTEND = 1\nCELLS = 10', 'A 1\nB 0', 'A => B, r = (km + kn)*[A]')}\n<PARAMETERS>\nkm 0-4 0.2\nkm 5-9 1\nkn = 1\n`],
    ['a part of the column in centimetres', s('MODE = transport\nTEND = 1\nCELLS = 10\nLENGTH = 1', 'A 1\nB 0', 'A => B, r = km*[A]', '\n<INITIAL>\nA 0cm-35cm 2\n\n<PARAMETERS>\nkm 0-35cm 0.2\n'),
      s('MODE = transport\nTEND = 1\nCELLS = 10\nLENGTH = 1', 'A 1\nB 0', 'A => B, r = km*[A]', '\n<INITIAL>\nA 0-0.35m 2\n\n<PARAMETERS>\nkm 0-0.35m 0.2\n')],
    ['a constant among the settings', s('MODE = batch\nTEND = 1\nkm = 0.1', 'A 1\nB 0', 'A => B, r = km*[A]'), `${one('A => B, r = km*[A]')}\n\n<PARAMETERS>\nkm  all  0.1`],
    ['a dispersivity and a length, each with its unit', s('MODE = transport\nTEND = 1\nDISPERSIVITY = 5 mm\nLENGTH = 10 cm\nADVECTION = 1\nVELOCITY = 1', 'A 0 left=1\nB 0', 'A => B, k = 1'),
      s('MODE = transport\nTEND = 1\nPECLET = 20\nLENGTH = 0.1\nADVECTION = 1\nVELOCITY = 1', 'A 0 left=1\nB 0', 'A => B, k = 1')],
    ['units in a table\'s headings', `${one('A => B, k = 1')}\n<DATA>\nt [h]  A [mM]\n1      0.5\n2      0.25\n`, `${one('A => B, k = 1')}\n<DATA>\nt  A\n3600      5e-4\n7200      2.5e-4\n`],
    ['measured values as a Swedish spreadsheet has them', `${one('A => B, k = 1')}\n<DATA>\nTid (s)\tA (mol/l)\tB\n0,5\t0,95\t\n1\t\t0,1\n1\u00a0000,5\t0,2\t0,3\n12 000\t0,1\t\n`,
      `${one('A => B, k = 1')}\n<DATA>\ntime\tA\tB\n0.5\t0.95\t-\n1\t-\t0.1\n1000.5\t0.2\t0.3\n12000\t0.1\t-\n`],
    ['  a row that is as long as it should be by chance, out of a blank in a number and an empty cell', `${one('A => B, k = 1')}\n<DATA>\ntime\tA\tB\n1\t0.9\t0.1\n1 000\t\t0.1\n12 500\t0.2\n`,
      `${one('A => B, k = 1')}\n<DATA>\ntime\tA\tB\n1\t0.9\t0.1\n1000\t-\t0.1\n12500\t0.2\t-\n`],
    ['  with ; between them', `${one('A => B, k = 1')}\n<DATA>\nTid;A;B\n0,5;0,95;\n1;;0,1\n`, `${one('A => B, k = 1')}\n<DATA>\ntime  A  B\n0.5  0.95  -\n1  -  0.1\n`],
    ['a table against time by the name of its unit', `${one('A => B, k = 1')}\n<DATA>\nTimmar\tA\n1\t0.5\n2,5\t0.25\n`, `${one('A => B, k = 1')}\n<DATA>\ntime\tA\n3600\t0.5\n9000\t0.25\n`],
    ['a table along the column in centimetres', `${s('MODE = transport\nTEND = 1', 'A 1\nB 0', 'A => B, k = 1')}\n<DATA>\nAvstånd(cm)\tA\n5\t0.5\n10\t0.25\n`, `${s('MODE = transport\nTEND = 1', 'A 1\nB 0', 'A => B, k = 1')}\n<DATA>\ndistance\tA\n0.05\t0.5\n0.1\t0.25\n`],
    ['a table with no names over it', `${one('A => B, k = 1')}\n<DATA>\n1 0.5\n2 0.25\n`, `${one('A => B, k = 1')}\n<DATA>\ntime  A\n1 0.5\n2 0.25\n`],
    ['a table that does not say what it is against', `${one('A => B, k = 1')}\n<DATA>\nA B\n1 0.5 0.5\n`, `${one('A => B, k = 1')}\n<DATA>\ntime  A B\n1 0.5 0.5\n`],
    ['a blank between the thousands, and blanks between the columns', `${one('A => B, k = 1')}\n<DATA>\ntime  A\n1 000  0.5\n12 500  0.25\n`, `${one('A => B, k = 1')}\n<DATA>\ntime  A\n1000  0.5\n12500  0.25\n`],
    ['a relation without its constant', s('TEND = 1\nEQUILIBRATE = 1', 'A 1\nB 0', 'A => B, k = 1', '\n<EQUILIBRIUM>\nA <=> B\n'), s('TEND = 1\nEQUILIBRATE = 1', 'A 1\nB 0', 'A => B, k = 1', '\n<EQUILIBRIUM>\nA <=> B, logK = 0\n')],
  ];
  /** A text with the first button pressed of the first fault that has one -- for all of its kind, where there is that -- and so on, until none is left. */
  const pressed = (text) => {
    let t = text;
    for (let i = 0; i < 12; i += 1) {
      const f = faults(t).faults.find((x) => x.fixes.length);
      if (!f) return t;
      t = mended(t, f.fixes.find((x) => /\b(?:both|all)\b/.test(x.word)) || f.fixes[0]);
    }
    return t;
  };
  const got = SLIPS.map(([what, text, want]) => [what, pressed(text), want]);
  check(`${SLIPS.length} slips, each put right by the first button offered: the text as it was meant`, got.filter(([, t, want]) => t !== want), []);
  check('  which compiles', got.filter(([, t]) => { try { RtmModel.compile(t); return false; } catch (e) { return true; } }).map(([what]) => what), []);
  check('  and before that every fault has a line, and marks on it what is wrong', SLIPS.filter(([, text]) => faults(text).faults.some((f) => !f.line || (f.from !== undefined
    && !text.split('\n')[f.line - 1].slice(f.from, f.to).trim()))).map(([what]) => what), []);
  {
    const [, table, want] = SLIPS.find(([what]) => what.startsWith('measured values as'));
    const first = faults(table).faults[0];
    check('  a whole table by one button, on the first line of it that something is wrong with', [first.line, first.fixes.map((x) => x.word), mended(table, first.fixes[1]) === want], [13, ['Change to time', 'Put the whole table right'], true]);
    const rows = (t) => faults(`${one('A => B, k = 1')}\n<DATA>\n${t}\n`).faults.map((f) => f.said.split(':')[0]);
    check('  a table that is right is let be: numbers of three figures, a tab beside blanks, two tables, one along a radius', [rows('time A B\n1 200 0.95\n2 300 0.9'), rows('time\tA  B\n1\t200  0.95\n2  300\t0.9'), rows('time\tA\n1\t0.5\n\t\ntime\tB\n1\t0.5'),
      rows('radius A\n1 0.5').map((x) => /^<DATA>, the table/.test(x))], [[], [], [], [true]]);
  }
  check('a text that compiles has no fault: the built-in model and every example', [RTM_DEFAULT_MODEL, ...RTM_EXAMPLES.map((e) => e.text)].map((t) => faults(t)).filter((f) => f.faults.length || !f.whole), []);

  /** What is said of a text's faults, with the words of their buttons. */
  const of = (text) => faults(text).faults.map((f) => [f.line, f.said, ...f.fixes.map((x) => x.word)]);
  check('the names of species: another one is never offered for an ion, nor one of two as near', [of(one('HCO3 => B, k = 1', 'HCO3- 1\nB 0')), of(one('SO4-2 => B, k = 1', 'PO4-3 1\nSO3-2 1\nB 0')),
    of(one('Tracer => B, k = 1', 'Tracer1 1\nTracer2 1\nB 0')), of(one('Fe+2 => B, k = 1', 'Fe+3 1\nB 0'))].map((x) => x[0]), [
    [10, 'HCO3 is not in <SPECIES>. Did you mean HCO3-?', 'Change to HCO3-', 'Add HCO3 to <SPECIES>'],
    [11, 'SO4-2 is not in <SPECIES>, where each species has a line.', 'Add SO4-2 to <SPECIES>'],
    [11, 'Tracer is not in <SPECIES>, where each species has a line.', 'Add Tracer to <SPECIES>'],
    [10, 'Fe+2 is not in <SPECIES>, where each species has a line.', 'Add Fe+2 to <SPECIES>']]);
  const { nearest, nearestSpecies } = RtmProblems;
  check('  a name one letter off, or two in a long one; not a name with other digits, one of two as near, or one that is only a little like it', [nearest('kab', ['kac', 'vmax']), nearest('VELCOTY', Object.keys(RtmModel.SETTINGS)),
    nearest('kf1', ['kf2']), nearest('kab', ['kac', 'kad']), nearest('CORROSION', Object.keys(RtmModel.SETTINGS))], ['kac', 'VELOCITY', '', '', '']);
  check('  of a formula, what differs in its capitals or in its charge\'s place alone; not a word that is a letter off', [nearestSpecies('co2', ['CO2', 'CO']), nearestSpecies('CO32-', ['CO3-2', 'HCO3-']), nearestSpecies('HgS', ['HgSx', 'Hg+2'])], ['CO2', 'CO3-2', '']);
  const missing = one('A + Q => B, k = 1\nB => P + W, k = 1');
  check('several species without a line: one button lists them all', of(missing).map((x) => [x[0], ...x.slice(2)]),
    [[10, 'Add Q to <SPECIES>', 'Add all 3 to <SPECIES>'], [11, 'Add P to <SPECIES>'], [11, 'Add W to <SPECIES>']]);
  check('  each at nought, where the others are', mended(missing, faults(missing).faults[0].fixes[1]), one('A + Q => B, k = 1\nB => P + W, k = 1', 'A 1\nB 0\nQ 0\nP 0\nW 0'));
  check('one button for the same slip on several lines, on the first of them', of(one('A => B k = 1\nB => A k = 2\nA => , k = 3')).map((x) => [x[0], ...x.slice(2)]),
    [[10, 'Put the comma in', 'Put the commas in on both lines'], [11, 'Put the comma in']]);
  // What print writes on a line, read as it is meant, is read so again once a first slip on it is put right.
  const slips = (line) => faults(`<SPECIES>\nA 1\nB 0\nC 0\n\n<REACTIONS>\n${line}\n`).faults.map((f) => [f.said, ...f.fixes.map((x) => x.word)]);
  const twice = [['A → B k = 0,5', 'A => B k = 0,5'], ['A + C −> B k = 1,5', 'A + C -> B k = 1,5'], ['A ⇌ B K = 10 k = 0,1', 'A <=> B K = 10 k = 0,1'],
    ['A → B, k = 2×10⁻³ + 1,5 kb = 1', 'A => B, k = 2e-3 + 1,5 kb = 1']];
  check('two slips on a line with print\'s signs: the same words and the same buttons as in plain letters',
    twice.filter(([print, plain]) => JSON.stringify(slips(print)) !== JSON.stringify(slips(plain))).map(([print, plain]) => [print, slips(print), slips(plain)]), []);
  check('  two of them for the first of these', slips(twice[0][0]).map(([, ...words]) => words), [['Change to 0.5'], ['Put the comma in']]);
  check('what stands in a call is a list, and no number with a decimal comma', of(`${one('B => A, r = [B')}\n<PARAMETERS>\nkm  all  max(1,5)\n`).map((x) => x.slice(1)), [['A bracket is not closed: [B', 'Write [B]']]);
  check('the long list of all settings only where nothing is near', [of(s('POROSTY = 0.3', 'A 1', 'A => , k = 1'))[0][1], /^"XYZZY" is not a setting\. Known: MODE, CELLS/.test(of(s('XYZZY = 0.3', 'A 1', 'A => , k = 1'))[0][1])],
    ['"POROSTY" is not a setting. Did you mean POROSITY?', true]);
  check('what other programs set, and what goes for it here', [of(s('LENGTH = 2\nDX = 0.01\nMAXITER = 50\nTITLE = a try', 'A 1', 'A => , k = 1')).map((x) => x.slice(1))], [[
    ['"DX" is not a setting. The width of a cell is LENGTH over CELLS: 2/0.01 is 200 cells.', 'Change to CELLS = 200'],
    ['"MAXITER" is not a setting. How the solver goes about it is set under Solver, beside the text; METHOD, RTOL and ATOL may stand here.', 'Take this line out'],
    ['"TITLE" is not a setting. What a text is about is said in a comment, after a #.', 'Make it a comment']]]);
  // The solver as others name it, and what it may not be.
  const solver = (line) => of(s(line, 'A 1', 'A => , k = 1')).map((x) => x.slice(1))[0];
  check('  the method and the tolerances by the names other programs have for them', ['SOLVER = bdf', 'RELTOL = 1e-6', 'abs_tol = 1e-9', 'METHOD = CVODE', 'METHOD = ode15s', 'METHOD = Rosenbrock 2-3',
    'METHOD = RK45', 'METHOD = Radau', 'METHOD = FBDF by GMRES', 'METHOD = tsit'].map((line) => solver(line).slice(-1)[0]),
  ['Change to METHOD', 'Change to RTOL', 'Change to ATOL', 'Change to bdf', 'Change to ndf', 'Change to ros23', 'Change to dp45', 'Change to radauiia5', 'Change to fbdf-gmres', 'Change to tsit5']);
  check('  the time and the porosity by a word of others\', though another setting is nearer in its letters', ['TIME = 10', 'THETA = 0.3'].map((line) => solver(line).slice(-1)[0]), ['Change to TEND', 'Change to POROSITY']);
  check('  a method that is none, and the list of those there are', solver('METHOD = xyz'), ['METHOD must be ndf, bdf, auto, ros23 or dp45, or one of the ports from Julia: fbdf, fbdf-gmres, qndf, qbdf, '
    + 'kencarp4, radauiia5, rodas5p, rosenbrock23, trbdf2, tsit5, vern7 or defaultodealgorithm, not "xyz".']);
  check('  a tolerance that cannot be one', ['RTOL = 1', 'RTOL = 1e-15', 'ATOL = 0'].map((line) => solver(line)[0]), ['RTOL = 1 must be 1e-13 or more, and below 1: it is the share of an amount that a step may be wrong by.',
    'RTOL = 1e-15 must be 1e-13 or more, and below 1: it is the share of an amount that a step may be wrong by.', 'ATOL = 0 must be above 0: it is the amount that a step may be wrong by, where there is next to nothing.']);
  const input = 'SOLUTION 1\n  temp 15\n  pH 7.4\n  units mmol/kgw\n  Na 50\n  Cl 50 charge\nEND\n';
  check('an input of PHREEQC\'s: said once, with the button that opens it where such a one is read', [faults(input).faults.map((f) => [f.line, f.from, f.to, f.fixes]), of(input)[0][1]], [
    [[1, 0, 10, [{ word: 'Open it in From PHREEQC…', open: 'phreeqc' }]]], 'This is an input of PHREEQC’s and no model text. From PHREEQC… reads it, and writes the model of its water.']);
  check('  not a model text that has a word of PHREEQC\'s somewhere', of(`<SPECIES>\nA 1\n<PHASES>\n${'EXCHANGE'}\n`).map((x) => /PHREEQC/.test(x[1])), [false]);
  check('a text with nothing on it: a small model to begin with, which compiles, and no more to look for', (() => { const { faults: [f], whole } = faults('\n'); return [f.line, f.fixes.length, whole, RtmModel.compile(mended('\n', f.fixes[0])).species]; })(),
    [0, 1, true, ['A', 'B']]);

  // Names that the compiler gives what a rate reads, S_0__, are its own affair.
  const laws = ['k*[A', '2[A]', '[A]*foo', '([A] + [B]))', '[A]*[B', 'if([A], 1)', '[A] [B]', '{A}*', 'SI(Calcite)*[A] +', '[A]^', 'k*A*[B]', 'exp([A]', 'min([A], [B])', 'pow([A], 2)', '[A]^[B]', '[Q]*[A]'];
  const all = laws.flatMap((law) => { const t = one(`A => B, k = 1, r = ${law}`); let e = null; try { RtmModel.compile(t); } catch (x) { e = x.message; } return [e, ...faults(t).faults.map((f) => f.said)]; });
  check(`${laws.length} rates that cannot be read, and in no word of what is said an inner name`, [all.includes(null), all.filter((x) => /(?:SI|SR|S|A)_\d+__/.test(x))], [false, []]);

  // Errors the compiler finds only when it has the whole text.
  const water = (relations, species = 'CO2 1e-3\nHCO3- 0\nCO3-2 0\nH+ 1e-7') => s('TEND = 1\nEQUILIBRATE = 1', species, 'CO2 => CO2, k = 1', `\n<EQUILIBRIUM>\n${relations}\n`);
  const first = 'CO2 <=> H+ + HCO3-, logK = -6.35';
  const second = 'HCO3- <=> H+ + CO3-2, logK = -10.33';
  check('two relations that are one: both lines named, either taken out', of(water(`${first}\n${second}\n2 CO2 <=> 2 H+ + 2 HCO3-, logK = -12.7`)), [[14, 'Lines 12 and 14 are the same relation: keep one.', 'Take line 14 out', 'Take line 12 out']]);
  check('  one that follows from two others: those named', of(water(`${first}\n${second}\nCO2 <=> 2 H+ + CO3-2, logK = -16.68`)), [[14, 'This relation follows from those on lines 12 and 13: leave one of them out.', 'Take line 14 out']]);
  // Every warning, those of the compiler's own as well, but of the reaction, which is there to be one.
  const every = (t, set = 'EQUILIBRATE = 1') => { const u = t.replace('EQUILIBRATE = 1', set); try { return RtmChecks.check(u, RtmModel.compile(u)).filter((p) => !/changes nothing/.test(p.said)).map((p) => [p.line, p.said]); } catch (e) { return faults(u).faults.map((f) => [f.line, f.said]); } };
  const none = (acid) => water(`${first}\n${second}`, `CO2 0\nHCO3- 0\nCO3-2 0\nH+ ${acid}`);
  check('  not a word of relations among species there is none of, held or not', ['1e-7 fixed', '1e-7', '0'].flatMap((acid) => [every(none(acid)), every(none(acid), 'EQUILIBRATE = always')]), [[], [], [], [], [], []]);
  const dry = water(`${first}\n${second}`, 'CO2 1e-3\nHCO3- 0\nCO3-2 0\nH+ 0 fixed');
  check('  one held at 0 that a relation needs some of: which, whether the relation is held through the run or at its start', [every(dry), every(dry, 'EQUILIBRATE = always')], [
    [[9, 'H+ is fixed at 0 and takes part in "CO2 <=> H+ + HCO3-, logK = -6.35", which cannot hold with none of it: give it the amount it is held at.']],
    [[12, 'H+ is fixed and takes part in "CO2 <=> H+ + HCO3-, logK = -6.35", so it has to be above zero everywhere for the relation to be held.'],
      [13, 'H+ is fixed and takes part in "HCO3- <=> H+ + CO3-2, logK = -10.33", so it has to be above zero everywhere for the relation to be held.']]]);
  check('a setting that is missing or wrong, on the line of the one that asks for it', [of(s('MODE = transport\nLENGTH = 0', 'A 1', 'A => , k = 1'))[0][0], of(s('GRID = faces\nMODE = transport', 'A 1', 'A => , k = 1'))[0][0]], [3, 2]);

  // A fault that is made good is gone, whichever of its buttons is pressed.
  const each = SLIPS.flatMap(([what, text]) => faults(text).faults.flatMap((f) => f.fixes.map((fix) => {
    const t = mended(text, fix);
    return t && t !== text && !faults(t).faults.some((g) => g.said === f.said && t.split('\n')[g.line - 1] === text.split('\n')[f.line - 1]) ? null : [what, fix.word];
  })));
  check(`each of the ${each.length} buttons offered makes its fault go`, each.filter(Boolean), []);
}

console.log('\n--- numbers and names that say something else ---');
{
  const of = (text) => said(text).map((p) => [p.line, p.said, ...p.fixes.map((f) => f.word)]);
  check('5*10-3 is arithmetic, 47, and so is the 5.10-3 of older print, 2.1', of(batch('A 5.10-3\nB 0', 'A => B, k = 5*10-3')), [
    [6, '5.10-3 is read as 5.10, less 3, which is 2.1. A power of ten is written 5e-3.', 'Change to 5e-3'],
    [10, '5*10-3 is read as 5 times 10, less 3, which is 47. A power of ten is written 5e-3.', 'Change to 5e-3']]);
  check('  what it is read as is what the compiler makes of it', [...RtmModel.compile(batch('A 5.10-3\nB 0', 'A => B, k = 5*10-3')).initialState()][0], 5.10 - 3);
  check('  not 5*10^-3, nor a sum with its blanks, nor a product that goes on: 2*10-x', of(batch('A 5*10^-3\nB 0', 'A => B, k = 2 * 10 - 3\nB => , x = 2, r = 2*10-x*[B]')), []);
  check('the number of a nuclide after a dash is read as its charge; so is any other', of(batch('Cs-137 1e-3\nPCB-153 1e-3\nB 0', 'Cs-137 => B, k = 1\nPCB-153 => B, k = 1')).filter((x) => !/balance/.test(x[1])), [
    [6, 'Cs-137 is read as carrying the charge -137. The number of a nuclide goes after its element: Cs137.', 'Change to Cs137 everywhere', 'Change both names'],
    [7, 'PCB-153 is read as carrying the charge -153. A number that is part of a name follows a letter or a _: PCB_153.', 'Change to PCB_153 everywhere']]);
}

console.log('\n--- more equations than are built without asking ---');
{
  const column = (cells, more = '', species = 'A 1 D=1e-9') => `<SETTINGS>\nMODE = transport\nLENGTH = 1\nTEND = 10\nCELLS = ${cells}\n${more}\n<SPECIES>\n${species}\n`;
  const solutes = (n) => Array.from({ length: n }, (_, i) => `S${i} 1 D=1e-9`).join('\n');
  const rock = 'APERTURE = 1e-3\nMATRIX_DEPTH = 1\nMATRIX_POROSITY = 0.01';
  const ask = (text, equations) => { let last; handleRtmMessage({ type: 'compile', id: 1, text, equations }, (m) => { last = m; }); return last; };
  const first = (text) => { const r = ask(text); return r.faults ? [r.faults[0].line, r.faults[0].said, r.faults[0].fixes] : r.type; };
  check('a nought or two too many in CELLS: the line, how many equations, what they take, and the button that builds them',
    first(column(100000, '', solutes(14))), [5, '100,000 cells of 14 species are 1.4 million equations, and would take some 3 GB of memory or more. '
      + 'Up to 14,000 cells are built without asking.', [{ word: 'Build it anyway', equations: 1400000 }]]);
  check('  the rock behind each cell counted, on the line of the larger of the two numbers', [first(column(300, `${rock}\nMATRIX_CELLS = 999`)), first(column(20000, rock))], [
    [9, '300 cells, each with 999 of rock behind it, of 1 species are 300,000 equations, and would take some 600 MB of memory or more. Up to 200 cells are built without asking.',
      [{ word: 'Build it anyway', equations: 300000 }]],
    [5, '20,000 cells, each with 12 of rock behind it, of 1 species are 260,000 equations, and would take some 500 MB of memory or more. Up to 15,000 cells are built without asking.',
      [{ word: 'Build it anyway', equations: 260000 }]]]);
  const outlet = 'RIGHT = semi-infinite\nADVECTION = 1\nVELOCITY = 1e-8';
  check('  and the cells past an outlet, on the line that says how many', first(column(10, `EXTRA_CELLS = 300000\n${outlet}`)).slice(0, 2),
    [6, '10 cells and 300,000 past the right-hand end of 1 species are 300,010 equations, and would take some 600 MB of memory or more.']);
  check('  a batch has one cell, whatever CELLS says', ask(column(4000000).replace('transport', 'batch')).type, 'compiled');
  const both = ask(`${column(4000000, 'POROSITY = 30')}<REACTIONS>\nA => Q, k = 1\n`);
  check('  what else is wrong with the text is found all the same', both.faults.map((f) => f.line), [5, 6, 10]);

  const built = (text, n) => { RtmModel.allowEquations(n); try { return RtmModel.compile(text).cells; } catch (e) { return e.about; } finally { RtmModel.allowEquations(Infinity); } };
  const past = RtmModel.compile(column(20, outlet)).extra.n;
  check('  worked out where nothing says how many: known only once the cells are there, and counted then', [past > 0, built(column(20, outlet), 20 + past), built(column(20, outlet), 19 + past)],
    [true, 20 + past, { tooMany: 20 + past }]);
  check('as many as are allowed, and not one more', [built(column(60), 60), built(column(61), 60), built(column(61), 61), built(column(61), Infinity)], [60, { tooMany: 61 }, 61, 61]);
  check('  the worker goes by what comes with the message: more than its own number, never less', [ask(column(61), 10).type, ask(column(200001)).type, ask(column(200001), 200001).type],
    ['compiled', 'error', 'compiled']);

  // Longer than the list of arguments a call can take: what is said of every cell at once is worked out one by one.
  const long = ask(`${column(130000, 'ADVECTION = 1\nVELOCITY = 1e-6\nTEMPERATURE = warm\nEQUILIBRATE = 1', 'A 1 D=1e-9\nB 0 D=1e-9')}<PARAMETERS>\nwarm 0-9 20\nwarm 10-129999 30\n<EQUILIBRIUM>\nA <=> B, K = 1e300\n`, 260000);
  check('a column of 130,000 cells, its temperature going from cell to cell, none of them settled at the start', [long.type, long.error, long.model && [
    long.model.temperature.start, long.model.speciated, long.model.warnings.find((w) => /brought to equilibrium/.test(w))]],
    ['compiled', undefined, [[20, 30], { cells: 130000, stuck: 130000, iterations: 100 },
      'The start could not be brought to equilibrium in every cell: after 100 rounds a relation, or a total, is still off (worst residual 4.91e+2). Look for a log K or an amount that is far out.']]);
}

check('no rule failed', [RtmChecks.check.failed, RtmProblems.better.failed], [[], []]);
console.log(failures.length ? `\n${failures.length} of ${checks} checks FAILED` : `\nall ${checks} checks passed`);
// Not process.exit(): output still on its way to a pipe would be cut.
process.exitCode = failures.length ? 1 : 0;

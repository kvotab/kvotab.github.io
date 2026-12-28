#!/usr/bin/env node
/* What print and other programs write, as the model text has it (rtm/js/rtm-notation.js): the names of ions, minerals and
   nuclides against what a chemist reads in them, a line of print's against the line it is read as, in the same columns,
   powers of ten against the numbers they are, and every unit against its size in metres, seconds, moles and kilograms
   worked out here.

       node rtm/tests/test-notation.js [-v]
*/
'use strict';

const path = require('path');

const root = path.join(__dirname, '..', '..');
const N = require(path.join(root, 'rtm/js/rtm-notation.js'));
global.FacsimileModel = require(path.join(root, 'facsimile/js/facsimile-model.js'));
const M = require(path.join(root, 'rtm/js/rtm-model.js'));

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}
/** A table of [as written, as it should be], those that are not. */
const wrong = (table, of) => table.map(([from, to]) => [from, of(from), to]).filter(([, got, to]) => got !== to);

console.log('--- the names of species ---');
{
  const names = [
    // A charge raised, after a ^, in braces, in brackets, by its signs.
    ['Ca²⁺', 'Ca+2'], ['Ca^2+', 'Ca+2'], ['Ca^+2', 'Ca+2'], ['Ca^{2+}', 'Ca+2'], ['Ca(2+)', 'Ca+2'], ['Ca(+2)', 'Ca+2'], ['Ca++', 'Ca+2'], ['Fe+++', 'Fe+3'], ['Fe^3+', 'Fe+3'],
    ['CO₃²⁻', 'CO3-2'], ['CO3^2-', 'CO3-2'], ['CO3--', 'CO3-2'], ['CO_3^{2-}', 'CO3-2'], ['SO4^-2', 'SO4-2'], ['S2O3^2−', 'S2O3-2'], ['PO4^3-', 'PO4-3'],
    ['H⁺', 'H+'], ['Na(+)', 'Na+'], ['Cl(-)', 'Cl-'], ['OH⁻', 'OH-'], ['HCO₃⁻', 'HCO3-'], ['H2PO4^-', 'H2PO4-'], ['e⁻', 'e-'],
    ['UO₂²⁺', 'UO2+2'], ['UO2(CO3)3^4-', 'UO2(CO3)3-4'], ['UO2(CO3)3----', 'UO2(CO3)3-4'],
    // Digits lowered; water of crystals.
    ['H₂O', 'H2O'], ['Fe(OH)₃', 'Fe(OH)3'], ['CaSO4·2H2O', 'CaSO4(H2O)2'], ['CaSO4:2H2O', 'CaSO4(H2O)2'], ['CaSO4.H2O', 'CaSO4(H2O)'],
    // Nuclides: the number goes after the element, and the charge after that.
    ['137Cs', 'Cs137'], ['¹³⁷Cs', 'Cs137'], ['¹³⁷Cs⁺', 'Cs137+'], ['226Ra²⁺', 'Ra226+2'], ['[14]C', 'C14'],
    // Quotes, a colon, the water it is in, letters that no name here has.
    ['A:', 'A'], ['"Ca+2"', 'Ca+2'], ['Ca+2(aq)', 'Ca+2'], ['Ca²⁺(aq)', 'Ca+2'], ['Na-montmorillonite', 'Na_montmorillonite'], ['α-FeOOH', 'alpha_FeOOH'], ['Kväve', 'Kvave'],
    ['A\u200B', 'A'],
  ];
  check(`${names.length} names as print and other programs write them`, wrong(names, N.nameOf), []);
  const own = ['Ca+2', 'H+', 'X-', 'U_site', 'CO2(g)', 'CO2(aq)', 'Fe(III)', 'Fe(OH)3', 'Zr4(OH)15+', 'e-', 'Cs137', 'Ra226+2', 'A', 'EDTA-4'];
  check('a name that is one here comes back as it is', own.filter((n) => N.nameOf(n) !== n), []);
  check('  and so does what says something of its own: a sum, a value, a list', ['A+B', 'A=1', 'H+/OH-', 'A,B', '2*A'].filter((n) => N.nameOf(n) !== n), []);
  check('what comes back of an ion carries the charge that was written', [['Ca²⁺', 2], ['CO₃²⁻', -2], ['UO2(CO3)3^4-', -4], ['Fe+++', 3], ['¹³⁷Cs⁺', 1], ['PO4^3-', -3]]
    .filter(([n, z]) => M.chargeOf(N.nameOf(n)) !== z), []);
}

console.log('\n--- a line as it is read ---');
{
  // The section it stands in, as it is written, as it is read: with the exponents as short as they can be written.
  const lines = [
    ['REACTIONS', 'A -> B, k = 1', 'A => B, k = 1'], ['REACTIONS', 'A --> B, k = 1', 'A =>  B, k = 1'], ['REACTIONS', 'A ==> B, k = 1', 'A =>  B, k = 1'], ['REACTIONS', 'A = > B, k = 1', 'A =>  B, k = 1'],
    ['REACTIONS', 'A → B, k = 1', 'A=> B, k = 1'], ['REACTIONS', 'A  →  B, k = 1', 'A =>  B, k = 1'], ['REACTIONS', 'A → , k = 1', 'A=> , k = 1'], ['REACTIONS', '→ A, r = 1', '=>A, r = 1'],
    ['REACTIONS', 'A <-> B, kf = 1, kb = 2', 'A <=> B, kf = 1, kb = 2'], ['REACTIONS', 'A ⇌ B, kf = 1, kb = 2', 'A<=>B, kf = 1, kb = 2'], ['REACTIONS', 'Cl- ↔ B, kf = 1, kb = 2', 'Cl-<=>B, kf = 1, kb = 2'],
    ['REACTIONS', 'A <- B, k = 1', 'A <= B, k = 1'], ['REACTIONS', 'A ← B, k = 1', 'A<= B, k = 1'],
    ['EQUILIBRIUM', 'H2O ⇌ H+ + OH-, logK = −14', 'H2O<=>H+ + OH-, logK = -14'], ['PHASES', 'Calcite → Ca+2 + CO3-2, logK = –8.48', 'Calcite=> Ca+2 + CO3-2, logK = -8.48'],
    ['SPECIES', 'A 1.0×10⁻³', 'A 1.0e-3'], ['SPECIES', 'A 1.0 × 10^-3', 'A 1.0e-3'], ['SPECIES', 'A 1.0x10^-3', 'A 1.0e-3'], ['SPECIES', 'A 10⁻³', 'A 1e-3'], ['SPECIES', 'A 1.0E−3', 'A 1.0E-3'], ['SPECIES', 'A 1 D=1.0×10⁻⁹ left=0', 'A 1 D=1.0e-9 left=0'],
    ['SPECIES', 'A\u00A01', 'A 1'], ['SPECIES', 'Ａ １', 'A 1'], ['SPECIES', 'A 1\u200B', 'A 1 '], ['SETTINGS', 'TEND = 1.0×10⁴', 'TEND = 1.0e4'], ['SETTINGS', 'TEND = 365.25·24·3600', 'TEND = 365.25*24*3600'],
    ['REACTIONS', 'A => B, k = 3.0•10⁵', 'A => B, k = 3.0e5'], ['REACTIONS', 'A => B, k = 2·10^−3', 'A => B, k = 2e-3'], ['REACTIONS', 'A => B, k = 2·10^(−3)', 'A => B, k = 2e-3'], ['REACTIONS', 'A => B, k = 2×10^{-3}', 'A => B, k = 2e-3'],
    ['REACTIONS', 'A => B, r = k·[A] – 2×[B]÷3', 'A => B, r = k*[A] - 2*[B]/3'], ['REACTIONS', 'A => B, k = ln(2)∕5', 'A => B, k = ln(2)/5'],
    ['PARAMETERS', 'kmax 0–9 0.2', 'kmax 0-9 0.2'], ['PARAMETERS', 'kmax 0–0.35m 1.0×10⁻³', 'kmax 0-0.35m 1.0e-3'], ['PARAMETERS', 'kmax = 2 x 10^-3', 'kmax = 2e-3'], ['INITIAL', 'A 0–9 2', 'A 0-9 2'], ['DATA', '1.0×10⁻³ 2', '1.0e-3 2'],
  ];
  check(`${lines.length} lines as print has them, each read as it is meant`, lines.map(([section, code, want]) => [code, N.shown(N.evened(code, section)), want]).filter(([, got, want]) => got !== want), []);
  check('  each as long as it is written, so that what is found on it stands in the same columns', lines.filter(([section, code]) => N.evened(code, section).length !== code.length).map(([, code]) => code), []);
  check('  and with nothing left on it to change', lines.filter(([section, code]) => N.marksOf(N.evened(code, section)).length || N.twoWaysOf(N.evened(code, section)).length).map(([, code]) => code), []);
  check('  read again, it is the same', lines.filter(([section, code]) => N.evened(N.evened(code, section), section) !== N.evened(code, section)).map(([, code]) => code), []);
  const numbers = [['1.0×10⁻³', 0.001], ['1.0 × 10^-3', 0.001], ['6.022×10²³', 6.022e23], ['10⁻³', 0.001], ['−8.48', -8.48], ['2·10^(−12)', 2e-12], ['5×10^{+3}', 5000], ['.5×10¹', 5], ['1.5 x 10^10', 1.5e10], ['3⋅10⁻¹⁰', 3e-10]];
  check(`${numbers.length} numbers, each the one it is`, numbers.map(([code, want]) => [code, Number(N.evened(`k = ${code}`, 'SETTINGS').slice(4)), want]).filter(([, got, want]) => got !== want), []);
  const kept = [
    ['REACTIONS', 'A => B, k = 2*10^-3'], ['REACTIONS', 'A => B, r = x10^3*[A]'], ['REACTIONS', 'A<=>B, kf = 1, kb = 2'], ['REACTIONS', 'e- => B, k = 1'], ['PARAMETERS', 'kmax 2 3'], ['PARAMETERS', 'k 2 x10^-3'],
    // What is told, and not guessed at: two numbers in one, a power that has lost its height or its sign its height, one that stands after a /.
    ['REACTIONS', 'A => B, k = 1·5'], ['SPECIES', 'A 6×1023'], ['SPECIES', 'A 5×10-3'], ['REACTIONS', 'A => B, r = 1/2×10⁻³*[A]'],
    // An arrow with no blank beside it; the name of a phase; a raised power; words that are shown as they are written.
    ['REACTIONS', 'A→B, k = 1'], ['REACTIONS', 'CaSO4·2H2O => B, k = 1'], ['REACTIONS', 'A => B, r = [CaSO4·2H2O]'], ['REACTIONS', 'A => B, r = [A]²'], ['SETTINGS', 'CLOCK = day −1'],
  ];
  check('what is right as it is, and what may be one thing or another, is read as it is written', kept.filter(([section, code]) => N.evened(code, section) !== code).map(([section, code]) => [code, N.evened(code, section)]), []);
  check('  and the words of an output\'s unit, the rest of its line read', N.evened('x = 2×[A], unit = m³·a⁻¹', 'OUTPUT'), 'x = 2*[A], unit = m³·a⁻¹');
  check('where the words begin: the whole of CLOCK, the unit of an output, and nowhere else', [['SETTINGS', 'CLOCK = day'], ['OUTPUT', 'x = [A], unit = g'], ['OUTPUT', 'x = [A]'], ['REACTIONS', 'A => B, unit = 1']].map(([section, code]) => code.length - N.wordsAt(code, section)), [11, 10, 0, 0]);
  check('what was read is shown without the noughts that keep its columns, and no other number is touched', ['A 1.0e-003', 'k = 2e-0003', 'k = 1e005 + 10.05', 'e0 = 1e0', 'Fe003', 'rate2e01'].map(N.shown),
    ['A 1.0e-3', 'k = 2e-3', 'k = 1e5 + 10.05', 'e0 = 1e0', 'Fe003', 'rate2e01']);
}

console.log('\n--- what has to be written otherwise ---');
{
  /** A line as it is read with its marks put in, and what kinds they are. */
  const asHere = (section, known) => (code) => N.marksOf(N.evened(code, section), known).reverse().reduce((s, e) => s.slice(0, e.from) + e.insert + s.slice(e.to), N.evened(code, section));
  const lines = [
    ['A->B', 'A => B'], ['A→B', 'A => B'], ['A⇌B', 'A <=> B'], ['A<->B', 'A <=> B'], ['A←B', 'A <= B'], ['2 A→3 B', '2 A => 3 B'], ['A→ B', 'A => B'], ['A →B', 'A => B'],
  ];
  check(`${lines.length} arrows without a blank`, wrong(lines, asHere('REACTIONS')), []);
  const rest = [
    ['A 5×10-3', 'A 5e-3'], ['A 1.0·10-3', 'A 1.0e-3'], ['A 1\u200B.0', 'A 1.0'], ['A => B, r = k·[A]²', 'A => B, r = k*[A]^2'], ['A => B, r = [A]⁻¹', 'A => B, r = [A]^(-1)'], ['A => B, r = 1/2×10⁻³', 'A => B, r = 1/2e-3'], ['A => B, r = k×10-3', 'A => B, r = k*1e-3'],
  ];
  check(`${rest.length} powers, and a character that cannot be seen`, wrong(rest, (code) => asHere(code.includes('=>') ? 'REACTIONS' : 'SPECIES')(code)), []);
  check('what is written as it is here has nothing to change: arithmetic among it', ['A => B, k = 1', 'A <=> B, kf = 1, kb = 2', 'e- => B', 'k = 2*10^-3', 'k = 5*10-3', 'B<=>C', 'x10^3', 'r = k*[A]^2']
    .filter((s) => N.marksOf(s).length), []);
  check('a minus before an arrow is the ion\'s where the text has one, and else the arrow\'s', [asHere('REACTIONS', (n) => n === 'Cl-')('Cl-->B'), asHere('REACTIONS')('A-->B')], ['Cl- => B', 'A => B']);
  check('each kind by its name', [['REACTIONS', 'A->B'], ['SPECIES', 'A 1×10-3'], ['REACTIONS', 'A => , r = [A]²'], ['SPECIES', 'A\u200BB 1']].map(([section, code]) => [...new Set(N.marksOf(N.evened(code, section)).map((e) => e.kind))].join()), ['arrow', 'number', 'sign', 'hidden']);
  /** The numbers of a line that may be two: the number as it is written, and each of the two. */
  const two = (code) => N.twoWaysOf(code).map((e) => [code.slice(e.from, e.to), ...e.ways]);
  check('a number that may be two: a power that has lost its height, a point between two digits', ['A 6×1023', 'A 6.02 x 1023', 'k = 1·5', 'k = 1·5 + 2∙25', 'r = [A]×1023'].map(two),
    [[['6×1023', '6e23', '6*1023']], [['6.02 x 1023', '6.02e23', '6.02*1023']], [['1·5', '1.5', '1*5']], [['1·5', '1.5', '1*5'], ['2∙25', '2.25', '2*25']], [['×1023', '*1e23', '*1023']]]);
  check('  a longer product, a power of ten, a number of 10 and what has letters beside it are not', ['TEND = 365·24·3600', 'k = 2·10⁻³', 'k = 2·10^-3', 'A 6×10', 'k = 2*1023', 'CaSO4·2H2O', 'k = 1.5·2.5'].map(two), [[], [], [], [], [], [], []]);
  check('  and of those nothing else is said', ['A 6×1023', 'k = 1·5'].flatMap((s) => N.marksOf(s)), []);
}

console.log('\n--- units ---');
{
  const YEAR = 365.25 * 86400;
  const near = (a, b) => Math.abs(a / b - 1) < 1e-14;
  const size = (u) => { const x = N.unitOf(u); return x && [x.times / x.over, x.of]; };
  // Each unit, its size in metres, seconds, moles, kilograms and kilograms of water, and what it is of.
  const units = [
    ['m', 1, 'm1'], ['cm', 0.01, 'm1'], ['mm', 1e-3, 'm1'], ['µm', 1e-6, 'm1'], ['μm', 1e-6, 'm1'], ['um', 1e-6, 'm1'], ['km', 1e3, 'm1'],
    ['m2/s', 1, 'm2 s-1'], ['m²/s', 1, 'm2 s-1'], ['m^2/s', 1, 'm2 s-1'], ['m**2/s', 1, 'm2 s-1'], ['m2 s-1', 1, 'm2 s-1'], ['m² s⁻¹', 1, 'm2 s-1'], ['cm2/s', 1e-4, 'm2 s-1'], ['m2/a', 1 / YEAR, 'm2 s-1'],
    ['m/s', 1, 'm1 s-1'], ['m/a', 1 / YEAR, 'm1 s-1'], ['m/year', 1 / YEAR, 'm1 s-1'], ['cm/d', 0.01 / 86400, 'm1 s-1'], ['km/h', 1000 / 3600, 'm1 s-1'],
    ['s', 1, 's1'], ['min', 60, 's1'], ['h', 3600, 's1'], ['d', 86400, 's1'], ['days', 86400, 's1'], ['a', YEAR, 's1'], ['yr', YEAR, 's1'], ['ka', 1e3 * YEAR, 's1'],
    ['1/s', 1, 's-1'], ['/s', 1, 's-1'], ['s-1', 1, 's-1'], ['s^-1', 1, 's-1'], ['s⁻¹', 1, 's-1'], ['per s', 1, 's-1'], ['1/h', 1 / 3600, 's-1'],
    ['M-1 s-1', 1e-3, 'm3 mol-1 s-1'], ['L/mol/s', 1e-3, 'm3 mol-1 s-1'], ['L/(mol s)', 1e-3, 'm3 mol-1 s-1'], ['L mol-1 s-1', 1e-3, 'm3 mol-1 s-1'],
    ['M', 1000, 'm-3 mol1'], ['mol/L', 1000, 'm-3 mol1'], ['mol/dm3', 1000, 'm-3 mol1'], ['mM', 1, 'm-3 mol1'], ['mmol/L', 1, 'm-3 mol1'], ['mol/m3', 1, 'm-3 mol1'], ['µM', 1e-3, 'm-3 mol1'], ['umol/L', 1e-3, 'm-3 mol1'],
    ['mol/kgw', 1, 'kgw-1 mol1'], ['mmol/kgw', 1e-3, 'kgw-1 mol1'], ['mol/kg', 1, 'kg-1 mol1'], ['mg/L', 1e-3, 'kg1 m-3'], ['ppm', 1e-3, 'kg1 m-3'],
    ['kJ/mol', 1e3, 'J1 mol-1'], ['kcal/mol', 4184, 'J1 mol-1'], ['g/cm3', 1000, 'kg1 m-3'], ['kg/m3', 1, 'kg1 m-3'], ['bar', 1e5, 'Pa1'], ['atm', 101325, 'Pa1'],
    ['m3/kg', 1, 'kg-1 m3'], ['mL/g', 1e-3, 'kg-1 m3'], ['%', 0.01, ''], ['°C', 1, 'C1'], ['K', 1, 'K1'],
  ];
  check(`${units.length} units, each with its size and what it is of`, units.filter(([u, value, of]) => { const s = size(u); return !s || !near(s[0], value) || s[1] !== of; }).map(([u]) => [u, size(u)]), []);
  check('what is no unit is none', ['k', 'foo', '', '1', 'm/', 'Bq/L', 'x', '[A]'].filter((u) => N.unitOf(u)), []);
  const q = (s) => { const x = N.quantityOf(s); return x && [x.number, x.unit]; };
  check('a number and its unit, a blank between or not', ['10 cm', '1.0E-3 mol/L', '0.1 /h', '0.1 1/s', '30%', '1E-3M', '1.33*10**12 L/mol/s', '−5'].map(q),
    [['10', 'cm'], ['1.0E-3', 'mol/L'], ['0.1', '/h'], ['0.1', '1/s'], ['30', '%'], ['1E-3', 'M'], ['1.33*10**12', 'L/mol/s'], null]);
  check('  a number by itself, a name and arithmetic are none', ['0.5', '2 k', '3 [A]', '2 *', 'A'].filter((s) => N.quantityOf(s)), []);
  const cm = N.unitOf('cm');
  check('35 cm is 0.35 to the last figure, the size being two whole numbers: 35 times 0.01 is not', [(35 * cm.times) / cm.over, 35 * 0.01 === 0.35], [0.35, false]);
  const seconds = (unit) => M.compile(`<SETTINGS>\nTIME_UNIT = ${unit}\n<SPECIES>\nA 1\n`).timeUnit.seconds;
  const times = ['s', 'sec', 'second', 'seconds', 'min', 'minute', 'minutes', 'h', 'hour', 'hours', 'd', 'day', 'days', 'a', 'y', 'yr', 'year', 'years'];
  check('every TIME_UNIT the compiler takes has the seconds it has there', times.filter((u) => !size(u) || size(u)[0] !== seconds(u) || size(u)[1] !== 's1'), []);
}

console.log('\n--- whole texts ---');
{
  /** What a model comes to: its species, what they start with, how fast each changes at two times, its parameters, outputs, data and settings. */
  const comesTo = (text) => {
    const m = M.compile(text);
    const y = m.initialState();
    const rates = [0, 0.3].map((time) => { const dy = new Float64Array(y.length); m.rhs(time, y, dy); return [...dy]; });
    return JSON.stringify([m.speciesNames, [...y], rates, m.parameters, m.quantities.map((q) => [q.key, q.unit]), m.data, m.settings, m.tables]);
  };
  const same = (table) => table.filter(([, written, meant]) => { try { return comesTo(written) !== comesTo(meant); } catch (e) { return true; } })
    .map(([what, written]) => { try { M.compile(written); return what; } catch (e) { return `${what}: ${e.message}`; } });
  const column = (parameters, more = '') => `<SETTINGS>\nMODE = transport\nCELLS = 20\nLENGTH = 1\nTEND = 10\n<PARAMETERS>\n${parameters}\n<SPECIES>\nA 1 D=1\nB 0\n<REACTIONS>\nA => B, k = 1, r = k*kmax*[A]\n${more}`;
  const beaker = (species, lines, more = '') => `<SETTINGS>\nTEND = 1\n${more}<SPECIES>\n${species}\n<REACTIONS>\n${lines}\n`;
  const texts = [
    ['arrows, powers of ten, print\'s minus, times and over', beaker('A 1.0×10⁻³\nB 2·10^−4\nC 0', 'A → B, k = 2×10⁻³\nB ⇌ C, kf = 10⁻², kb = 5x10^-3\nC ← B, k = 1\nA → , r = 3·[A]·[B]÷(1 + [C]) – 0'),
      beaker('A 1.0e-3\nB 2e-4\nC 0', 'A => B, k = 2e-3\nB <=> C, kf = 1e-2, kb = 5e-3\nC <= B, k = 1\nA => , r = 3*[A]*[B]/(1 + [C]) - 0')],
    ['an = after a species\' name', beaker('A = 1\nB=0.5 z=0\nC =0  fixed', 'A => B, k = 1'), beaker('A 1\nB 0.5 z=0\nC 0  fixed', 'A => B, k = 1')],
    ['a relation, and a setting in print\'s numbers', '<SETTINGS>\nTEND = 1×10²\nEQUILIBRATE = 1\nTEMPERATURE = 25\n<SPECIES>\nH+ 10⁻⁷\nOH- 10⁻⁷\nH2O 55.5 fixed\n<EQUILIBRIUM>\nH2O ⇌ H+ + OH-, logK = −14\n',
      '<SETTINGS>\nTEND = 100\nEQUILIBRATE = 1\nTEMPERATURE = 25\n<SPECIES>\nH+ 1e-7\nOH- 1e-7\nH2O 55.5 fixed\n<EQUILIBRIUM>\nH2O <=> H+ + OH-, logK = -14\n'],
    ['cells by print\'s dash, and what starts in them, is measured, is worked out', column('kmax 0–9 0.2\nkmax 10–19 2×10⁻¹', '<INITIAL>\nA 0–4 1.5×10⁻³\n<OUTPUT>\nhalf = [A]×0.5, unit = mol·m⁻³\n<DATA>\ntime A cell=9\n1.0×10⁰ 5×10⁻¹\n'),
      column('kmax 0-9 0.2\nkmax 10-19 0.2', '<INITIAL>\nA 0-4 1.5e-3\n<OUTPUT>\nhalf = [A]*0.5, unit = mol·m⁻³\n<DATA>\ntime A cell=9\n1 0.5\n')],
    ...['kmax = 0.2', 'kmax 0.2', 'kmax=0.2', 'kmax all = 0.2', 'kmax 2×10⁻¹', 'kmax 1/5', 'kmax = 1/5', 'kmax 0-19 0.2', 'kmax 0-19 = 0.2', 'kmax 0-1m 0.2', 'kmax 0m-1m 0.2', 'KMAX_ = 0.2\nkmax = KMAX_ '].map((line) => [line,
      column(line.includes('KMAX_') ? line : `KMAX_ all 0.2\n${line}`), column('KMAX_ all 0.2\nkmax all 0.2')]),
    ...[['kmax 0-0.35m 0.2', 'kmax 0-6 0.2'], ['kmax 0-0.35m = 0.2', 'kmax 0-6 0.2'], ['kmax 0–3.5×10⁻¹m 0.2', 'kmax 0-6 0.2'], ['kmax 0.37m 0.2', 'kmax 7 0.2'], ['kmax 5 0.2', 'kmax 5-5 0.2'], ['kmax 5', 'kmax all 5'], ['kmax 5 * 2', 'kmax all 10'],
      ['kmax 5 -2', 'kmax 5-5 -2'], ['kmax = 5 -2', 'kmax all 3'], ['kmax 0-1e-1m 3', 'kmax 0-1 3'], ['kmax = x', 'kmax all x'], ['kmax 2*x + 1', 'kmax all 2*x + 1'], ['kmax\t0-9\t0.2', 'kmax 0-9 0.2']].map(([line, meant]) => [line, column(line), column(meant)]),
  ];
  check(`${texts.length} texts in other forms, each the same model as in the plainest, to the last bit`, same(texts), []);
  const rock = (line) => `<SETTINGS>\nMODE = transport\nCELLS = 5\nTEND = 1\nMATRIX_CELLS = 3\nMATRIX_DEPTH = 0.1\nMATRIX_POROSITY = 0.01\nAPERTURE = 1e-3\n<PARAMETERS>\n${line}\n<SPECIES>\nA 1 D=1e-9\nB 0\n<REACTIONS>\nA => B, k = 1, r = k*kd*[A]\n`;
  check('  the words fracture and matrix after them', same([['kd = 0.2 matrix', rock('kd = 0.2 matrix'), rock('kd all 0.2 matrix')], ['kd 0.2 fracture', rock('kd 0.2 fracture'), rock('kd all 0.2 fracture')],
    ['kd 0–0.4m = 0.2 matrix', rock('kd 0–0.4m = 0.2 matrix'), rock('kd 0-1 0.2 matrix')]]), []);
  /** What is said of a line that is none. */
  const said = (line) => { try { M.compile(column(line)); return ''; } catch (e) { return e.message.replace(/^Line 7: /, ''); } };
  const refused = [
    ['kmax', '"kmax" is no parameter and its value: kmax = 0.2'], ['kmax all', 'kmax has no value: it is written kmax = 0.2 for the whole column.'], ['kmax 0-9', 'kmax has no value: it is written kmax = 0.2 for the whole column, and kmax 0-9 0.2 for those cells.'],
    ['kmax 0-0.35m', 'kmax has no value: it is written kmax = 0.2 for the whole column, and kmax 0-0.35m 0.2'], ['kmax = 0-9 0.2', 'A value for some of the cells has no = before them: kmax 0-9 0.2.'], ['kmax = 0-0.35m 2×10⁻¹', 'A value for some of the cells has no = before them: kmax 0-0.35m 2e-1.'],
    ['kmax 0-35cm 0.2', '"0-35cm" is not a cell, a range such as 0-9'], ['kmax 1e-3 1e-4', '"1e-3" is not a cell'], ['TEND = 5', 'TEND is a setting, and its line goes under <SETTINGS>.'], ['kmax = 0,2', 'In "0,2"'], ['kmax = k2', 'In "k2": "k2" is not defined here.'], ['t = 5', '"t" is the time in a rate law'],
  ];
  check(`${refused.length} lines that are no parameter's, each with what is wrong and a line that is right`, refused.filter(([line, begins]) => !said(line).startsWith(begins)).map(([line]) => [line, said(line)]), []);
  check('what is quoted of a line has its exponents as short as they can be', said('kmax 1.0×10⁻³ 2').slice(0, 22), '"1.0e-3" is not a cell');
  // A species may have the name of what a line can say of one, where an equation has it: then its = is that of an amount.
  check('D = 1 is a species of that name where an equation has one, and nothing said of a species else', ['D => E, k = 1', 'E => , k = 1'].map((line) => { try { return comesTo(beaker('D = 1\nE = 0', line)) === comesTo(beaker('D 1\nE 0', line)); } catch (e) { return e.message.slice(0, 7); } }), [true, 'Line 4:']);
}

// A list of numbers typed into a box, a decimal comma in it or not.
{
  const read = (text) => { const { words, why } = N.listed(text); return why || words.join(' '); };
  const lists = [['0.5, 1, 2', '0.5 1 2'], ['0,5; 1; 2', '0.5 1 2'], ['0,5;1;2', '0.5 1 2'], ['0,5;  1 ;2,25', '0.5 1 2.25'], ['1 2 3', '1 2 3'], ['1,2,3', '1 2 3'], ['1.5,2,5', '1.5 2 5'], ['1.5, 2,5', '1.5 2 5'],
    ['1, 2, 3', '1 2 3'], ['1e-6; 1,5e-6', '1e-6 1.5e-6'], ['\u22121,5; 2', '-1.5 2'], ['0,5h; 1h', '0.5h 1h'], ['100s, 1h', '100s 1h'], ['', ''], ['  7 ', '7'], ['1, 2; 3', '1 2 3']];
  check(`${lists.length} lists as they are typed, with a point or a decimal comma, each number by itself`, lists.filter(([text, want]) => read(text) !== want).map(([text]) => [text, read(text)]), []);
  check('  and where a comma may be either, that is said, and how to write it', ['0,5', '0,5, 1, 2', '0,5 1 2', '1, 2,3'].map(read),
    ['0,5', '0,5', '0,5', '2,3'].map((n) => `${n} may be one number or two: write ${n.replace(',', '.')}, or a blank after the comma`));
}

console.log(`\n${failures.length ? `${failures.length} of ${checks} checks FAILED: ${failures.join('; ')}` : `${checks} of ${checks} checks passed`}`);
process.exitCode = failures.length ? 1 : 0;

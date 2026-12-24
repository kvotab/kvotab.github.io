#!/usr/bin/env node
/*
  ensdf.html: finding a nuclide by what is typed and by what it gives off.

      node ensdf/tests/test-find.js

  Three parts, none of which needs a browser:

    1. ensdf-lines.js on a made-up database of four states: which lines are
       collected and which are left out, the list made ready, what a reader
       types read as energies, and what is found -- several energies, the
       tolerance, the least intensity, the orders.
    2. The same on the release under ensdf/data/: the lines file on the site
       is what collect() makes of the per-mass files, and the nuclides a
       spectroscopist would name are found by their lines (137Cs, 60Co, 40K,
       241Am), with a half-life asked for too, where a nuclide has the lines
       of what it carries in equilibrium (226Ra by 214Bi and 214Pb) and the
       gamma ray of an isomer is told once.
    3. ensdf-suggest.js: what a name being typed may come to.

  Exit status 0 when every check passes.
*/
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const C = require(path.join(ROOT, 'ensdf/js/ensdf-core.js'));
const L = require(path.join(ROOT, 'ensdf/js/ensdf-lines.js'));
const S = require(path.join(ROOT, 'ensdf/js/ensdf-suggest.js'));

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)}${typeof want === 'function' ? '' : ` (expected ${JSON.stringify(want)})`}`}`);
}
const near = (x, tol) => (v) => Math.abs(v - x) <= tol;

/* ---------------------------------------------------------------- 1 */
/* Two mass numbers. Z = 10, A = 20 decays by beta-minus with three gamma
   rays, one given only as an upper limit and one with no intensity; its
   isomer by IT; Z = 11, A = 20 has a data set of relative intensities, one
   under spontaneous fission, and one of two states measured together, which
   is of neither by itself; Z = 12, A = 24 gives off alpha particles. */
const MADE = [
  { a: 24, nuc: { 12: { rad: [{ s: 0, mode: 'A', g: [['100.0', '1', '50', '2', 'E2', '100']], al: [['5000.5', '3', '80', '1', '0', '1.0'], ['4900', '', '20', 'LT', '100', '']] }] } } },
  { a: 20, nuc: {
    11: { rad: [{ s: 0, mode: 'B-', grel: 1, g: [['300', '', '100', '', '', '']] }, { s: 0, mode: 'SF', g: [['310', '', '4', '', '', '']] },
      { s: -1, mode: 'EC', par: [[0, '0'], [1, '50']], g: [['320', '', '60', '', '', '']], al: [['4000', '', '60', '', '0', '']] }] },
    10: { rad: [
      { s: 0, mode: 'B-', g: [['200.25', '2', '12.345678', '5', 'M1', '200'], ['450', '', '3', 'LT', '', ''], ['500', '', '', '', '', ''], ['0', '', '5', '', '', ''], ['600', '', '0.5', 'AP', '', '']] },
      { s: 1, mode: 'IT', g: [['99.9', '', '70', '', 'M4', '99.9']] },
    ] },
  } },
  null,
];
const made = L.collect(MADE);
check('collect: the data sets by mass number, then by Z, each with the state it is of and how that decays',
  made.g.map((s) => s.slice(0, 4)), [[10, 20, 0, 'B-'], [10, 20, 1, 'IT'], [12, 24, 0, 'A']]);
check('... a line is its energy and its intensity, to four figures; no number, no energy, and an upper limit are left out, “about” is kept',
  made.g[0][4], [200.25, 12.35, 600, 0.5]);
check('... relative intensities, spontaneous fission and a data set that is of no one state give no lines', [...made.g, ...made.a].some((s) => s[0] === 11), false);
check('... alpha particles are a list of their own, with the same rule for an upper limit', made.a, [[12, 24, 0, 'A', [5000.5, 80]]]);
check('... and the list says which version of itself it is', made.v, 1);

const rd = L.ready(made);
check('ready: the lines of a kind in the order of their energy', Array.from(rd.g.e), [99.9, 100, 200.25, 600]);
check('... each with its intensity and the data set it is from', [Array.from(rd.g.i), Array.from(rd.g.who).map((w) => rd.g.sets[w].join())],
  [[70, 50, 12.35, 0.5], ['10,20,1,IT', '12,24,0,A', '10,20,0,B-', '10,20,0,B-']]);
check('... and how many there are', [rd.g.n, rd.a.n], [4, 1]);
check('ready: nothing to make ready is no lines, not a fault', [L.ready(null).g.n, L.ready({}).a.n], [0, 0]);

const E = (t) => L.energies(t);
check('energies: one', E('661.7').list, [661.7]);
check('... several, set apart by blanks or a semicolon', [E('1173.2 1332.5').list, E('1173.2;1332.5').list, E(' 1173.2\t1332.5 ').list], [[1173.2, 1332.5], [1173.2, 1332.5], [1173.2, 1332.5]]);
check('... a comma is the decimal mark', E('1173,2 1332,5').list, [1173.2, 1332.5]);
check('... unless a point is, when a comma sets energies apart', E('1173.2,1332.5').list, [1173.2, 1332.5]);
check('... “keV” is no part of an energy, and an exponent is', [E('661.7 keV').list, E('661.7keV').list, E('1.4608e3').list], [[661.7], [661.7], [1460.8]]);
check('... what is no energy is named, and the rest read', [E('661.7 abc -5 0').list, E('661.7 abc -5 0').bad], [[661.7], ['abc', '-5', '0']]);
check('... the same energy twice is one', E('100 100,0 1e2').list, [100]);
check('... six at the most, and the reader is told there were more', [E('1 2 3 4 5 6 7 8').list.length, E('1 2 3 4 5 6 7 8').more, E('1 2 3').more], [L.MAX_ENERGIES, true, false]);
check('... nothing typed is no energy and no fault', [E('').list, E(null).bad, E('   ').list], [[], [], []]);

/* The made-up states, as an index of ensdf-core's. */
const madeIdx = C.index({ nuclides: [
  { z: 10, a: 20, s: [{ t: '10 S', ts: 10, br: [] }, { e: '99.9', t: '1 S', ts: 1, br: [] }] },
  { z: 12, a: 24, s: [{ t: '1 Y', ts: C.YEAR_S, br: [] }] },
] });
const find = (opt) => L.find(rd, madeIdx, opt);
const who = (r) => r.groups.map((g) => g.key);
check('find: the states with a line within the tolerance of the energy', who(find({ energies: [100], tol: 1 })), ['10,20,1', '12,24,0']);
check('... the strongest first', find({ energies: [100], tol: 1 }).groups.map((g) => g.score), [70, 50]);
check('... a tolerance of nothing is the energy itself', who(find({ energies: [100], tol: 0 })), ['12,24,0']);
check('... the edge of the tolerance is inside it', who(find({ energies: [100.1], tol: 0.2 })), ['10,20,1', '12,24,0']);
check('... a line is told with how far it is from the energy asked for', find({ energies: [100.5], tol: 1 }).groups.map((g) => +g.lines[0].de.toFixed(3)), [-0.6, -0.5]);
check('... the least intensity leaves the weaker out', who(find({ energies: [100], tol: 1, minI: 60 })), ['10,20,1']);
check('... several energies: only a state with a line at each', [who(find({ energies: [200, 600], tol: 1 })), who(find({ energies: [200, 100], tol: 1 }))], [['10,20,0'], []]);
check('... where none has them all, how many have each is still counted', find({ energies: [200, 100], tol: 1 }).per, [1, 2]);
check('... and its place is by the weakest of its lines', find({ energies: [200, 600], tol: 1 }).groups[0].score, 0.5);
check('... alpha particles are looked for among alpha particles', [who(find({ kind: 'a', energies: [5000], tol: 1 })), who(find({ kind: 'g', energies: [5000], tol: 1 }))], [['12,24,0'], []]);
check('... a half-life asked for leaves out the states that live less', who(find({ energies: [100], tol: 1, minLifeS: 5 })), ['12,24,0']);
check('... no energy finds nothing', [who(find({ energies: [] })), find({ energies: [] }).lines], [[], 0]);
const both = find({ energies: [100], tol: 1 }).groups;
check('sorted: by name is by Z, then A, then state', L.sorted(both, 'name').map((g) => g.key), ['10,20,1', '12,24,0']);
check('... by half-life the longest lived first', L.sorted(both, 'life').map((g) => g.key), ['12,24,0', '10,20,1']);
check('... by energy the nearest first', L.sorted(find({ energies: [100.02], tol: 1 }).groups, 'energy').map((g) => g.key), ['12,24,0', '10,20,1']);
check('... turned round', L.sorted(both, 'intensity', true).map((g) => g.key), ['12,24,0', '10,20,1']);
check('... and an order not known is by intensity', L.sorted(both, 'nonsense').map((g) => g.key), ['10,20,1', '12,24,0']);

/* ---------------------------------------------------------------- 2 */
const REL = (() => {
  let list = null;
  new Function('KVOT_ENSDF_DATA', fs.readFileSync(path.join(ROOT, 'ensdf/data/releases.js'), 'utf8'))((id, part, p) => { list = p; });
  return list[0].id;
})();
const dataFile = (name) => {
  let got = null;
  new Function('KVOT_ENSDF_DATA', fs.readFileSync(path.join(ROOT, 'ensdf/data', REL, name), 'utf8'))((id, part, p) => { got = { id, part, p }; });
  return got;
};
const linesFile = dataFile('lines.js');
check(`the release ${REL} has its lines as a file of the site's kind`, [linesFile.id, linesFile.part, linesFile.p.v], [REL, 'lines', 1]);
const details = fs.readdirSync(path.join(ROOT, 'ensdf/data', REL, 'a')).filter((f) => /^\d+\.js$/.test(f)).map((f) => dataFile(`a/${f}`).p);
check('... and it is what collect() makes of the per-mass files, to the character', JSON.stringify(L.collect(details)) === JSON.stringify(linesFile.p), true);
check('... tens of thousands of gamma rays, a few thousand alpha particles', [linesFile.p.g.reduce((n, s) => n + s[4].length / 2, 0), linesFile.p.a.reduce((n, s) => n + s[4].length / 2, 0)],
  ([g, a]) => g > 80000 && g < 120000 && a > 2000 && a < 3500);
check('... small enough to be fetched when the view is first used', fs.statSync(path.join(ROOT, 'ensdf/data', REL, 'lines.js')).size, (n) => n < 1.6e6);
check('... every line has an energy and an intensity above nothing', [...linesFile.p.g, ...linesFile.p.a].every((s) => s[4].length % 2 === 0 && s[4].every((v) => v > 0 && Number.isFinite(v))), true);

const idx = C.index(dataFile('summary.js').p);
const R = L.ready(linesFile.p);
const nameOf = (g) => C.name(g.z, g.a, g.k, idx.get(g.z, g.a)).text;
const names = (r, n = 3) => r.groups.slice(0, n).map(nameOf);
const look = (energies, more = {}) => L.find(R, idx, { energies, tol: 1, ...more });

check('661.7 keV: 137mBa, which gives it off, and 137Cs, whose own data set has it, lead', names(look([661.7]), 2), ['137mBa', '137Cs']);
check('... at 89.9 and 85.1 per cent of their decays', look([661.7]).groups.slice(0, 2).map((g) => g.score), [89.9, 85.1]);
check('1173.2 and 1332.5 keV together: 60Co first', names(look([1173.2, 1332.5]), 1), ['60Co']);
check('... far fewer have both than have either', look([1173.2, 1332.5]), (r) => r.groups.length < Math.min(...r.per) && r.groups.length > 1);
check('1460.8 keV with a half-life of a year: 40K', names(look([1460.8], { minLifeS: C.YEAR_S }), 1), ['40K']);
check('59.54 keV: 241Am among the first, at 35.9 per cent', look([59.54], { tol: 0.1, minLifeS: C.YEAR_S }).groups.find((g) => nameOf(g) === '241Am'), (g) => !!g && near(35.9, 0.3)(g.score));
check('an alpha particle of 5485.6 keV within 1 keV: 241Am', names(look([5485.6], { kind: 'a' }), 3), (n) => n.includes('241Am'));
check('an alpha particle of 5304.3 keV, at least a day: 210Po at 100 per cent', look([5304.3], { kind: 'a', minLifeS: 86400 }).groups[0], (g) => nameOf(g) === '210Po' && near(100, 0.1)(g.score));

/* With a half-life asked for, a nuclide has the lines of what it carries. */
const year = look([661.7], { minLifeS: C.YEAR_S });
check('661.7 keV with a year or more: 137Cs first, and no 137mBa, which lives 2.55 minutes', [names(year, 1), names(year, 99).includes('137mBa')], [['137Cs'], false]);
const cs = year.groups[0];
check('... the 661.657 keV photon is told once: by the data set of 137Cs, and not again as the isomer’s it carries', cs.lines.map((l) => [l.e, l.i, l.mode]), [[661.657, 85.1, 'B-']]);
const ra = look([609.3, 351.9], { minLifeS: C.YEAR_S });
check('609.3 and 351.9 keV with a year or more: 226Ra first', names(ra, 1), ['226Ra']);
const via = (g, ai) => { const l = g.lines.find((x) => x.ask === ai); return [C.name(l.from.z, l.from.a, l.from.k, idx.get(l.from.z, l.from.a)).text, l.mode]; };
check('... by the lines of 214Bi and 214Pb, which it carries', [via(ra.groups[0], 0), via(ra.groups[0], 1)], [['214Bi', 'B-'], ['214Pb', 'B-']]);
check('... each at the share of the decays of 226Ra that passes through them, which is all but two in ten thousand', ra.groups[0].lines.filter((l) => l.i > 1).map((l) => [l.e, +l.i.toFixed(1), +l.f.toFixed(3), l.f < 1]),
  [[609.321, 45.4, 1, true], [351.932, 35.7, 1, true]]);
const own = (e, name) => { const g = look([e], { tol: 0.1 }).groups.find((x) => nameOf(x) === name); return g ? +g.score.toFixed(1) : null; };
check('... with any half-life it is 214Bi and 214Pb that have them, and 226Ra has neither', [own(609.3, '214Bi'), own(351.9, '214Pb'), own(609.3, '226Ra'), names(look([609.3, 351.9]), 99).includes('226Ra')], [45.4, 35.7, null, false]);
/* What is carried is what stands between a nuclide and the next that lives
   as long: 232Th has 228Ra (5.75 y) and 228Th (1.9 y) between it and 208Tl. */
check('2614.5 keV with a year or more: 228Th has the line of 208Tl, at the 35.9 per cent of its decays that pass through it; 232Th, with 228Ra and 228Th between, does not',
  ['228Th', '232Th'].map((n) => { const g = look([2614.5], { minLifeS: C.YEAR_S }).groups.find((x) => nameOf(x) === n); return g ? +g.score.toFixed(1) : null; }), [35.9, null]);
check('... with a thousand years or more it is 232Th that has it, the whole series in its keeping', look([2614.5], { minLifeS: 1000 * C.YEAR_S }).groups.find((x) => nameOf(x) === '232Th'), (g) => !!g && near(35.9, 0.2)(g.score));
check('... a nuclide found has a state that lives as long as was asked', look([100], { tol: 50, minLifeS: C.YEAR_S }).groups.every((g) => g.st.ts >= C.YEAR_S), true);
const car = L.carriers(idx, C.YEAR_S);
check('carriers: 137mBa is carried by 137Cs, at the 94.7 per cent that passes through it', car.get('56,137,1').map((c) => [C.name(c.z, c.a, c.k, idx.get(c.z, c.a)).text, +c.f.toFixed(3)]), [['137Cs', 0.947]]);
check('... 214Bi by 226Ra, the first above it that lives a year: not by 238U, which has 234U, 230Th and 226Ra between', car.get('83,214,0').map((c) => C.name(c.z, c.a, c.k, idx.get(c.z, c.a)).text), ['226Ra']);
check('... the same list is handed out again, not worked out again', L.carriers(idx, C.YEAR_S) === car, true);
check('... and with no half-life asked for nothing is carried', L.carriers(idx, 0).size, 0);
const t0 = process.hrtime.bigint();
for (let i = 0; i < 200; i++) look([100 + i * 7.3], { tol: 2 });
check('a search is a matter of milliseconds: 200 of them in well under a second', Number(process.hrtime.bigint() - t0) / 1e6, (ms) => ms < 800);

/* ---------------------------------------------------------------- 3 */
const sug = (q, n) => S.suggest(idx, q, n).map((x) => x.key);
check('suggest: an element’s isotopes, the stable first and then the longest lived', sug('cs', 4), ['133Cs', '135Cs', '137Cs', '134Cs']);
check('... by its name, or the start of it, in either spelling', [sug('caesium', 1), sug('cesium', 1), sug('tech', 3)], [['133Cs'], ['133Cs'], ['97Tc', '98Tc', '99Tc']]);
check('... the start of a mass number narrows them', sug('cs13', 8), (k) => k.length === 8 && k.every((x) => /^13\dCs$/.test(x)) && k[0] === '133Cs');
check('... a whole name is that nuclide, with its isomers after it', [sug('cs137'), sug('ba-137'), sug('137ba')], [['137Cs'], ['137Ba', '137mBa'], ['137Ba', '137mBa']]);
check('... the element’s whole name after the mass number does as its symbol', [sug('60cobalt'), sug('60co').slice(0, 2), sug('60cob')], [['60Co', '60mCo'], ['60Co', '60mCo'], ['60Co']]);
check('... a hyphen, a blank and capitals make no difference', [sug('U-238', 1), sug('u 238', 1), sug('URANIUM-238', 1), sug('238U', 1)], [['238U'], ['238U'], ['238U'], ['238U']]);
check('... a mass number alone: every nuclide that has it, the stable first', sug('137', 3), ['137Ba', '137La', '137Cs']);
check('... the mass number first, with the start of a symbol', sug('137c'), ['137Cs', '137Ce']);
check('... an m after the mass number asks for isomers: 99mTc', [sug('tc99m'), sug('99mtc'), sug('tc-99m')], [['99mTc'], ['99mTc'], ['99mTc']]);
check('... 99mo is molybdenum-99 before it is an isomer of anything', sug('99mo', 1), ['99Mo']);
check('... a bare m on a nuclide with several isomers puts first the one a search selects, the longest lived', sug('hf178m'), ['178m2Hf', '178m1Hf', '178m3Hf']);
check('... and a numbered one is that one', [sug('hf178m2'), sug('178m2hf'), sug('am242m1')], [['178m2Hf'], ['178m2Hf'], ['242m1Am']]);
check('... one letter is the element with that symbol, with room kept for others it may be the start of', sug('k', 8), (k) => k[0] === '39K' && k.includes('40K') && k.some((x) => /Kr$/.test(x)));
check('... the neutron is a name too', [sug('n', 1), sug('neu')], [['1n'], ['1n']]);
check('... what is no name offers nothing', [sug(''), sug('   '), sug('xx'), sug('9999'), sug('z=43'), sug('60co!'), sug(null)], [[], [], [], [], [], [], []]);
check('... no more than asked for, eight unless told', [sug('u').length, sug('u', 3).length, sug('c', 20).length > 8], [8, 3, true]);
check('... each is told with its long name and its half-life', S.suggest(idx, 'tc99m')[0], { z: 43, a: 99, k: 1, key: '99mTc', name: '⁹⁹ᵐTc', long: 'technetium-99m', life: '6.01 h', stable: false });
check('... the first offered for a whole name is the nuclide a search for it selects', ['60Co', 'U-238', 'Tc-99m', 'cobalt-60', 'Am-242m', 'hf178m', 'pb'].map((q) => {
  const p = C.parseQuery(q), s = S.suggest(idx, q, 1)[0];
  if (p.a === undefined) return !!s && s.z === p.z;
  const n = idx.get(p.z, p.a);
  return !!s && s.z === p.z && s.a === p.a && s.k === Math.max(0, C.stateForLabel(n, p.iso));
}), [true, true, true, true, true, true, true]);
check('... no nuclide twice', ['c', 'co', '99m', 'u23', '137', 'n'].map((q) => { const k = sug(q, 20); return new Set(k).size === k.length; }), [true, true, true, true, true, true]);
check('... and nothing without a database', S.suggest(null, 'cs'), []);
check('elementsFor: the symbol before the names that begin so', S.elementsFor('co').map((e) => [C.ELEMENTS[e.z][0], e.exact]), [['Co', true], ['Cu', false], ['Cn', false]]);

console.log(`\n${checks - failures.length} of ${checks} checks pass`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}

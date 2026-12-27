#!/usr/bin/env node
/*
  ensdf.html: finding a nuclide by what is typed and by what it gives off.

      node ensdf/tests/test-find.js

  Five parts, none of which needs a browser:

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
    3. ensdf-suggest.js: what a name being typed may come to; the ways of
       writing a nuclide's name that ensdf-core.js's findState() reads; and
       what the search field takes for an energy.
    4. ensdf-peaks.js: lists of peaks as they are typed or pasted, the
       nuclides that together explain them, on a made-up database of four and
       on the three examples of the view, and the peaks that others account
       for.
    5. ensdf-library.js: a reader's own list of nuclides, the daughters
       counted with each, and the library of their lines.

  Exit status 0 when every check passes.
*/
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const C = require(path.join(ROOT, 'ensdf/js/ensdf-core.js'));
const L = require(path.join(ROOT, 'ensdf/js/ensdf-lines.js'));
const S = require(path.join(ROOT, 'ensdf/js/ensdf-suggest.js'));
const K = require(path.join(ROOT, 'ensdf/js/ensdf-peaks.js'));
const LIB = require(path.join(ROOT, 'ensdf/js/ensdf-library.js'));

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
{
  const of = (...g) => { const r = L.ready({ v: 1, a: [], g }).g; return Array.from(r.e).map((e, i) => `${e}:${r.i[i]}`).join(' '); };
  check('... a decay that two data sets tell of counts by the one with the most lines, whose are the numbers kept', of([1, 5, 0, 'B-', [100, 50, 200, 5]], [1, 5, 0, 'B-', [101, 60, 200.1, 6, 300, 1]]), '101:60 200.1:6 300:1');
  check('... both where they have no line in common, or are of two states or two ways of decay', [of([1, 5, 0, 'B-', [100, 50]], [1, 5, 0, 'B-', [400, 60]]), of([1, 5, 0, 'B-', [100, 50]], [1, 5, 1, 'B-', [100, 60]]), of([1, 5, 0, 'B-', [100, 50]], [1, 5, 0, 'IT', [100, 60]])], ['100:50 400:60', '100:50 100:60', '100:50 100:60']);
  check('... and a line that two ways of decay have figure for figure once', of([1, 5, 0, 'B-', [100, 50, 677, 0.008]], [1, 5, 0, 'EC', [677, 0.008, 700, 1]]), '100:50 677:0.008 700:1');
}

const E = (t) => L.energies(t);
check('energies: one', E('661.7').list, [661.7]);
check('... several, set apart by blanks or a semicolon', [E('1173.2 1332.5').list, E('1173.2;1332.5').list, E(' 1173.2\t1332.5 ').list], [[1173.2, 1332.5], [1173.2, 1332.5], [1173.2, 1332.5]]);
check('... a comma is the decimal mark', E('1173,2 1332,5').list, [1173.2, 1332.5]);
check('... unless a point is, when a comma sets energies apart', E('1173.2,1332.5').list, [1173.2, 1332.5]);
check('... “keV” is no part of an energy, and an exponent is', [E('661.7 keV').list, E('661.7keV').list, E('1.4608e3').list], [[661.7], [661.7], [1460.8]]);
check('... “MeV” is a thousand keV, for each energy before it back to the last unit', ['1.17 1.33 MeV', '1,17MeV', '661.7 keV 1.17 MeV', '1.1732 mev 661.7'].map((t) => E(t).list), [[1170, 1330], [1170], [661.7, 1170], [1173.2, 661.7]]);
check('... the first letters of a unit at the end are one on its way, and no fault', ['661.7 k', '661.7ke', '1.17 M', '661.7 keV'].map((t) => [E(t).list, E(t).bad]), [[[661.7], []], [[661.7], []], [[1.17], []], [[661.7], []]]);
check('... but are one anywhere else', [E('661.7 k 1332.5').bad, E('k').bad, E('661.7 x').bad], [['k'], ['k'], ['x']]);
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
/* The processor's own work: the clock on the wall also counts what other programs do. */
const t0 = process.cpuUsage();
for (let i = 0; i < 200; i++) look([100 + i * 7.3], { tol: 2 });
const work = process.cpuUsage(t0);
check('a search is a matter of milliseconds: 200 of them in well under a second of the processor', (work.user + work.system) / 1000, (ms) => ms < 900);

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
check('... an isomer that goes by the energy of its level, by the start of that', [sug('124sn(2'), sug('Sn-124 (2325.01)'), sug('124sn('), sug('124sn(9'), sug('sn(2'), sug('124mSn(')], [['124Sn(2325.01)', '124m1Sn'], ['124Sn(2325.01)'], ['124Sn(2325.01)', '124m1Sn'], [], [], []]);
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

/* Names that are no element's: tritium, thoron. */
check('suggest: a nuclide with a name of its own, by it and by its beginning', [sug('tritium'), sug('tri'), sug('radiocarbon'), sug('radio'), sug('actinon'), sug('thoron')], [['3H'], ['3H'], ['14C'], ['14C'], ['219Rn'], ['220Rn']]);
check('... told by both of its names', S.suggest(idx, 'tritium')[0].long, 'tritium, hydrogen-3');
check('... T and D are hydrogen’s, before what else begins so', [sug('t', 2)[0], sug('d', 2)[0], sug('ti', 1), sug('ti')[0]], ['3H', '2H', ['48Ti'], '48Ti']);
check('... begun, it comes after the isotopes of the element that begins so', sug('thor'), (k) => k.length === 8 && k.slice(0, 7).every((x) => /Th$/.test(x)) && k[7] === '220Rn');
const state = (q, alone) => { const s = C.findState(idx, q, alone); return s ? C.name(s.z, s.a, s.k, idx.get(s.z, s.a)).text : null; };
check('findState: a nuclide by any of the ways of writing its name', ['137Cs', 'Cs-137', 'caesium-137', 'cesium-137', 'cs137', 'Cs 137'].map((q) => state(q)), Array(6).fill('137Cs'));
check('... and an isomer', [['99mTc', 'Tc-99m', 'tc99m'].map((q) => state(q)), state('Am-242m1'), state('178m2Hf')], [Array(3).fill('99mTc'), '242m1Am', '178m2Hf']);
check('... or by a name of its own', ['tritium', 'T', 'deuterium', 'D', 'radiocarbon', 'thoron', 'actinon'].map((q) => state(q)), ['3H', '3H', '2H', '2H', '14C', '220Rn', '219Rn']);
check('... an m that could be the end of a mass number or the start of a symbol: 16mN is the isomer, 99Mo molybdenum', [state('16mN'), state('99Mo'), state('99mo')], ['16mN', '99Mo', '99Mo']);
check('... an element is a nuclide only where one is asked for: its best known', [state('Cs'), state('Cs', true), state('Ra', true)], [null, '133Cs', '226Ra']);
check('... and what is not there is not found', ['200Cs', '60m4Co', 'xx99', ''].map((q) => state(q)), [null, null, null, null]);

/* What the search field takes for an energy, and not for a name or a mass number. */
const T = (t) => { const r = L.typed(t); return r && [r.list, r.kinds[0]]; };
check('typed: an energy by its unit, its decimals, its size or its company', ['661.7', '661,7', '661', '1332 keV', '1.33 MeV', '1173.2 1332.5'].map(T), [[[661.7], 'g'], [[661.7], 'g'], [[661], 'g'], [[1332], 'g'], [[1330], 'g'], [[1173.2, 1332.5], 'g']]);
check('... one of an α particle’s energies is looked for among those first', ['5485.6', '5.4 MeV', '12500'].map(T), [[[5485.6], 'a'], [[5400], 'a'], [[12500], 'g']]);
check('... and a mass number, a name and nothing are none', ['137', '60', 'cs 137', '12a', '0', '', null].map(T), Array(7).fill(null));

/* ---------------------------------------------------------------- 4 */
/* Lists of peaks as they are pasted, the energies told from what stands beside them. */
const read = (t) => { const r = K.read(t); return [r.list, r.column, r.columns]; };
const THREE = [59.54, 661.66, 1173.2];
for (const [what, text, want] of [
  ['energies in a row, by blanks and semicolons', '661.7 1173.2; 1332.5', [[661.7, 1173.2, 1332.5], 1, 1]],
  ['with a comma for the decimals', '661,7 1173,2', [[661.7, 1173.2], 1, 1]],
  ['one on each line, with the unit', '661.7 keV\n1173.2 keV\r\n1332.5 keV', [[661.7, 1173.2, 1332.5], 1, 1]],
  ['a table: the first column, not the areas beside it', '59.54 1200 0.8\n661.66 9000 1.2\n1173.2 500 1.7', [THREE, 1, 3]],
  ['... with headings', 'Energy Area FWHM\n59.54 1200 0.8\n661.66 9000 1.2\n1173.2 500 1.7', [THREE, 1, 3]],
  ['... with headings of more words than there are columns', 'Energy (keV) Net area FWHM\n59.54 1200 0.8\n661.66 9000 1.2\n1173.2 500 1.7', [THREE, 1, 3]],
  ['... whose first column counts the peaks', '1 59.54 1200\n2 661.66 9000\n3 1173.2 500', [THREE, 2, 3]],
  ['... out of a spreadsheet, by the heading that has “energy” in it', 'No\tChannel\tEnergy (keV)\tArea\n1\t120\t59.54\t1200\n2\t1322\t661.66\t9000\n3\t2344\t1173.2\t500', [THREE, 3, 4]],
  ['... or “keV”', 'Peak\tkeV\tArea\n1\t59.54\t1200\n2\t661.66\t9000\n3\t1173.2\t500', [THREE, 2, 3]],
  ['... with names in it, and a cell left empty', 'keV\tNuclide\tArea\n59.54\tAm-241\t1200\n661.66\t\t9000\n1173.2\tCo-60\t500', [THREE, 1, 3]],
  ['... names first', 'Am-241 59.54 1200\nCs-137 661.66 9000\nCo-60 1173.2 500', [THREE, 2, 3]],
  ['... with semicolons between the columns and commas for decimals', '59,54;1200;0,8\n661,66;9000;1,2\n1173,2;500;1,7', [THREE, 1, 3]],
  ['... with MeV at the head of the energies', 'E(MeV) Counts\n0.05954 1200\n0.66166 9000\n1.1732 500', [THREE, 1, 2]],
  ['... with MeV after each energy', '0.05954 MeV 1200\n0.66166 MeV 9000\n1.1732 MeV 500', [THREE, 1, 2]],
  ['energies in MeV, one on each line', '0.05954 MeV\n0.66166 MeV\n1.1732 MeV', [THREE, 1, 1]],
  ['... with an uncertainty in brackets after each energy, with a blank before it or without', '59.54(1) 1200 0.8\n661.66 (2) 9000 1.2\n1173.2(3) 500 1.7', [THREE, 1, 3]],
  ['... or as a decimal in them', '59.54 (0.01) 1200 0.8\n661.66 (0.02) 9000 1.2\n1173.2 (.03) 500 1.7', [THREE, 1, 3]],
  ['... with a part in brackets after the areas, which is no column', '59.54 1200 (3.5 %) 0.8\n661.66 9000 (1.2 %) 1.2\n1173.2 500 (5.1 %) 1.7', [THREE, 1, 3]],
  ['... with a daughter in brackets after some of the names', 'Am-241 59.54 1200\nCs-137 (Ba-137m) 661.66 9000\nCo-60 1173.2 500\nCo-60 1332.5 480', [[59.54, 661.66, 1173.2, 1332.5], 2, 3]],
  ['... with powers of ten', '1 5.954E+01 1.2E+03\n2 6.6166E+02 9.0E+03\n3 1.1732E+03 5.0E+02', [THREE, 2, 3]],
  ['... with commas between the columns, and points in the numbers', '59.54,1200\n661.66,9000\n1173.2,500', [THREE, 1, 2]],
  ['... out of a CSV file, with a heading', 'Channel,"Energy (keV)",Area\n120.1,59.54,1200\n1322.8,661.66,9000\n2344.6,1173.2,500', [THREE, 2, 3]],
  ['... with channels first, and a heading with a blank before its unit', 'Channel Energy (keV) Area\n120.1 59.54 1200\n1322.8 661.66 9000\n2344.6 1173.2 500', [THREE, 2, 3]],
  ['... whose heading has more words than there are columns, in line as a program prints them', 'Peak  Centroid   Energy    FWHM   Net peak\n No.  channel    (keV)    (keV)      area\n   1   120.14    59.54     0.87   1.20E+03\n   2  1322.80   661.66     1.31   9.00E+03\n   3  2344.60  1173.20     1.72   5.00E+02', [THREE, 3, 5]],
  ['... some of whose lines have a name after them', '1 59.54 1200 Am-241\n2 661.66 9000 Cs-137\n3 911.2 300\n4 1173.2 500 Co-60\n6 1332.5 480 Co-60', [[59.54, 661.66, 911.2, 1173.2, 1332.5], 2, 4]],
  ['... with an uncertainty after a sign, in a cell of a spreadsheet', 'Energy\tArea\n59.54 ± 0.02\t1200\n661.66 ± 0.03\t9000\n1173.2 +/- 0.1\t500', [THREE, 1, 2]],
  ['... with a mark before some of its lines, and a number in its heading', 'Peak  Energy   Net area\n No.  (keV)   1 sigma %\n  1    59.54   1.2E+003\nM 2   661.66   9.0E+003\nm 3   911.20   3.0E+002\n  4  1173.20   5.0E+002\n  5  1332.50   4.8E+002', [[59.54, 661.66, 911.2, 1173.2, 1332.5], 2, 3]],
  ['energies in lines of three, each larger than the one before: a list', '59.5 88.0 122.1\n136.5 165.9 391.7\n514.0 661.7 898.0', [[59.5, 88, 122.1, 136.5, 165.9, 391.7, 514, 661.7, 898], 1, 1]],
  ['... or with a comma at the end of each line, whatever their order', '661.7, 59.5,\n1173.2, 88.0,\n1332.5, 122.1', [[661.7, 59.5, 1173.2, 88, 1332.5, 122.1], 1, 1]],
  ['... whatever their order, on four lines of two', '661.7, 59.5,\n1173.2, 88.0,\n1332.5, 122.1,\n1408.0, 136.5,\n', [[661.7, 59.5, 1173.2, 88, 1332.5, 122.1, 1408, 136.5], 1, 1]],
  ['a CSV file with every cell in quotes', '"Energy (keV)","Area"\n"59.54","1200"\n"661.66","9000"\n"1173.2","500"', [THREE, 1, 2]],
  /* As they come out of a report as text, with one blank between the columns: what stands over what is known by the words alone. */
  ['a report with its blanks lost: the unit of the first column', 'Energy (MeV) Net peak area\n0.05954 1200 5\n0.66166 90000 12\n1.1732 500 3', [THREE, 1, 3]],
  ['... or in square brackets', 'E [MeV] Area Unc\n0.05954 1200 5\n0.66166 90000 12\n1.1732 500 3', [THREE, 1, 3]],
  ['... beside a width in another unit', 'E [MeV] FWHM [keV] Net peak area\n0.05954 0.87 1200 5\n0.66166 1.31 90000 12\n1.1732 1.72 500 3', [THREE, 1, 4]],
  ['... X-rays in keV under a title with MeV in it', 'Calibrated to 2 MeV\nEnergy (keV) Area\n5.90 1200\n6.49 300\n13.95 500', [[5.9, 6.49, 13.95], 1, 2]],
  ['... or of a column that nothing is known to stand over', 'Nuclide Energy (MeV) Net peak area\nAm-241 0.05954 1200 5\nCs-137 0.66166 90000 12\nCo-60 1.1732 500 3', [THREE, 2, 4]],
  ['... but not by a title with MeV in it, over energies in keV', 'Calibrated to 2 MeV\nNuclide Energy Net peak area\nAm-241 59.54 1200 5\nCs-137 661.66 90000 12\nCo-60 1173.2 500 3', [THREE, 2, 4]],
  ['... a channel and not the energy before it, with words that go together', 'Channel Energy (keV) Net area\n120.1 59.54 1200\n1322.8 661.66 90000\n2344.6 1173.2 500', [THREE, 2, 3]],
  ['... a number and a channel', 'Peak No. Channel Energy / keV Net area Area uncert.\n1 120.1 59.54 1200 35\n2 1322.8 661.66 90000 120\n3 2344.6 1173.2 500 25', [THREE, 3, 5]],
  ['... a heading of two lines, the second with a word for each column', 'Peak ROI ROI Peak Energy FWHM Net Peak Net Area Continuum\nNo. start end centroid (keV) (keV) Area Uncert. Counts\n1 230 246 238.12 59.54 0.87 1.20E+003 35.1 210\n2 1310 1335 1322.80 661.66 1.31 9.00E+003 95.4 340\n3 2330 2360 2344.60 1173.20 1.72 5.00E+002 25.0 120', [THREE, 5, 9]],
  ['... the centroid, where what is in keV is a range and a library', 'ROI # RANGE (keV) GROSS NET +/- CENTROID FWHM LIBRARY (keV)\n1 55.1 63.2 2500 1200 80 59.54 0.87 Am-241\n2 655.0 668.0 9900 9000 110 661.66 1.31 Cs-137\n3 1168.0 1178.0 700 500 40 1173.20 1.72 Co-60', [THREE, 7, 9]],
  ['... the peak’s energy, not its width before it', 'Nuclide\tFWHM (keV)\tEnergy error (keV)\tEnergy (keV)\nAm-241\t0.87\t0.02\t59.54\nCs-137\t1.31\t0.03\t661.66\nCo-60\t1.72\t0.1\t1173.2', [THREE, 4, 4]],
  ['... or the library’s, where no other is given', 'Nuclide\tActivity\tLibrary energy\nAm-241\t5.1\t59.54\nCs-137\t12.0\t661.66\nCo-60\t3.3\t1173.2', [THREE, 3, 3]],
  ['... a title that begins with “Energy” is no heading of the numbers of the peaks', 'Energy calibration of 1 December\nNr Net area centroid\n1 1200 59.54\n2 90000 661.66\n3 500 1173.2', [THREE, 3, 3]],
  ['... the heading next to the numbers goes before one further off', 'Energy\tArea\nArea\tEnergy\n1200\t59.54\n90000\t661.66\n500\t1173.2', [THREE, 2, 2]],
  ['... in line, with the unit on the second line of the heading', 'Peak   Centroid    Energy     Net\n No.   (channel)   (MeV)     area\n   1     120.14   0.05954     1200\n   2    1322.80   0.66166    90000\n   3    2344.60   1.17320      500', [THREE, 3, 4]],
  ['energies with their uncertainties', '661.66(2) 1173.2 (3) 1332.5 ± 0.1 1460.8+-0.2 2614.5 (0.01)', [[661.66, 1173.2, 1332.5, 1460.8, 2614.5], 1, 1]],
  ['... with decimal commas, in MeV', '0,66166(2) 1,1732 ± 0,0003 MeV', [[661.66, 1173.2], 1, 1]],
  ['two lines of two energies are no table', '661.7 1173.2\n1332.5 59.5', [[661.7, 1173.2, 1332.5, 59.5], 1, 1]],
  ['nothing', '', [[], 1, 1]],
]) check(`peaks read: ${what}`, read(text), want);
check('... what is no energy is named', K.read('cs 661.7 keV').bad, ['cs']);
{
  /* A spectrum pasted channel by channel, and a text of nothing but brackets: each done with at once, where a search for every line or bracket through all of the text takes minutes. */
  const t0 = process.cpuUsage(), long = K.read(`Channel Energy (keV) Counts\n${Array.from({ length: 200000 }, (_, i) => `${i} ${(20 + i * 0.37).toFixed(2)} ${(i * 7919) % 5000}`).join('\n')}`), odd = K.read('1 ('.repeat(200000)), work = process.cpuUsage(t0);
  check('... a text of 200,000 lines or brackets is read as any other', [long.list.length, long.column, long.more, odd.list, (work.user + work.system) / 1e6 < 20], [100, 2, true, [1], true]);
}
check('... and so is a line of a table that is no peak’s', [K.read('Energy Area FWHM\n59.54 1200 0.8\n661.66 9000 1.2\n1173.2 500 1.7\nTotal 10700')].map((r) => [r.list, r.bad]), [[THREE, ['Total 10700']]]);
check('... a hundred at the most, and it is told that there were more', [K.read(Array.from({ length: 130 }, (_, i) => 100 + i).join(' ')).list.length, K.read(Array.from({ length: 130 }, (_, i) => 100 + i).join(' ')).more], [100, true]);

/* A made-up database of four: A and B, C that lives ten seconds, and D that decays to it. */
const four = C.index({ nuclides: [
  { z: 30, a: 60, s: [{ t: '', ts: 1e6, br: [] }] },
  { z: 31, a: 61, s: [{ t: '', ts: 1e7, br: [] }] },
  { z: 32, a: 62, s: [{ t: '', ts: 10, br: [['A', 100, [[30, 58, 0, 1]]]] }] },
  { z: 33, a: 62, s: [{ t: '', ts: 1e6, br: [['EC', 100, [[32, 62, 0, 1]]]] }] },
] });
const fourLines = L.ready({ v: 1, a: [], g: [[30, 60, 0, 'B-', [100, 100, 300, 50, 900, 1]], [31, 61, 0, 'B-', [300.5, 90, 1200, 80]], [32, 62, 0, 'IT', [500, 100]]] });
const by = (peaks, more = {}) => K.explain(fourLines, four, { peaks, tol: 1, from: 50, to: 3000, minLifeS: 1e5, ...more });
const told = (r) => r.found.map((f) => [f.a, f.hits.map((h) => h.peak), f.missing.map((m) => m.e)]);
check('explain: the nuclide whose lines are there, by the peaks they are at', told(by([100, 300])), [[60, [0, 1], []]]);
check('... with the strong lines it ought to show and does not', told(by([100])), [[60, [0], [300]]]);
check('... its share is that of its lines, each by its intensity and by how well a detector sees it', by([100]).found[0].share, near(100 / (100 + 50 * 150 / 300 + 150 / 900), 1e-9));
check('... two nuclides that share a peak both have it', told(by([100, 300.4, 1200])).sort(), [[60, [0, 1], []], [61, [1, 2], []]]);
check('... a line outside what was measured is not missed, and a peak there is looked for by nobody', [told(by([300.5], { to: 1000 })), by([100, 300.5], { from: 200 }).outside], [[[61, [0], []]], [100]]);
check('... a peak at 511 keV is set aside: every positron makes one', [by([511, 100, 300]).aside, told(by([511, 100, 300]))], [[0], [[60, [1, 2], []]]]);
check('... a line that is next to nothing beside the nuclide’s strongest explains no peak', [told(by([900])), by([900]).left], [[], [{ peak: 0, near: [] }]]);
check('... a nuclide has the lines of the short-lived one it decays to, and that one is not named', told(by([500])), [[62, [0], []]]);
check('... which it is where every half-life counts', by([500], { minLifeS: 0 }).found.map((f) => f.z), [32]);
check('... and no peak is no nuclide', [by([]).found, by([]).left], [[], []]);

/* The three examples of the view, as they stand in it, with the nuclides of each. */
const examples = [...fs.readFileSync(path.join(ROOT, 'ensdf/js/ensdf-ui-peaks.js'), 'utf8').matchAll(/example\('([\d. ]+)', '(\w+)', '([^']+)'\)/g)].map(([, text, life, what]) => {
  const peaks = K.read(text).list;
  const r = K.explain(R, idx, { peaks, tol: 1, from: 50, to: 3000, minLifeS: C.LIFE_OPTIONS.find((o) => o.id === life).life });
  return { what, peaks, r };
});
check('the examples of the view: a calibration source, the natural background and uranium', examples.map((e) => [e.what, e.r.found.map(nameOf).sort(), e.r.left.length]), [
  ['a calibration source', ['109Cd', '113Sn', '137Cs', '139Ce', '241Am', '57Co', '60Co', '85Sr', '88Y'], 0],
  ['the natural background', ['226Ra', '232Th', '40K'], 0],
  ['uranium', ['235U', '238U'], 0],
]);
const orOf = (name) => { const f = examples[0].r.found.find((x) => nameOf(x) === name); return f.or.map(nameOf); };
check('... a nuclide that one peak alone speaks for has others beside it that would do as well: 85Kr for 85Sr, and none for 60Co', [orOf('85Sr'), orOf('60Co')], [['85Kr'], []]);
const lone = K.explain(R, idx, { peaks: [911.2], tol: 1, from: 50, to: 3000, minLifeS: C.YEAR_S });
check('911.2 keV by itself is not taken for 228Ra, whose stronger lines are not there, and is left with it named beside it', [lone.found.length, lone.left.map((l) => l.near.map(nameOf).includes('228Ra')), lone.left[0].near.find((n) => nameOf(n) === '228Ra').missing[0].e], [0, [true], (338.32)], );
const sums = (p, peaks) => K.arithmetic(p, peaks, 1).map((x) => [x.what, x.of]);
check('arithmetic: 2103.5 and 1592.5 keV are 2614.5 with one and with both photons of a positron away', [sums(2103.5, [2614.5, 2103.5, 1592.5]), sums(1592.5, [2614.5, 2103.5, 1592.5])], [[['escape', [2614.5]]], [['escape2', [2614.5]]]]);
check('... 2505.7 is the two lines of 60Co at once', sums(2505.7, [1173.2, 1332.5, 2505.7]), [['sum', [1173.2, 1332.5]]]);
check('... nothing escapes a line of less than 1022 keV', sums(150.7, [661.7, 150.7]), []);

/* ---------------------------------------------------------------- 5 */
const files = new Map();
const detailOf = (a) => { if (!files.has(a)) files.set(a, dataFile(`a/${String(a).padStart(3, '0')}.js`).p); return files.get(a); };
const list = LIB.names('60Co, Cs-137 Tc 99 m;Am241 cobalt 57\n137 Cs Cs 5.27 60Cs tritium xyz 16mN', idx);
check('names: as they are written side by side or below one another, each nuclide once', list.list.map(nameOf), ['60Co', '137Cs', '99mTc', '241Am', '57Co', '3H', '16mN']);
check('... with why another is not taken', list.bad.map((b) => `${b.text} ${b.why}`), ['Cs needs its mass number too', '5.27 is not the name of a nuclide', '60Cs is not in this database', 'xyz is not the name of a nuclide']);
check('... an isomer that goes by the energy of its level, with a blank before it or without', [LIB.names('60Co 124Sn (2325.01), 136Pm(70.0+Y)+69Ge(397.96)', idx), LIB.names('60Co (a source) 124Sn (1200)', idx)].map((r) => [r.list.map(nameOf), r.bad.map((b) => b.text)]),
  [[['60Co', '124Sn (2325.01)', '136Pm (70.0+Y)', '69Ge (397.96)'], []], [['60Co'], ['(a source)', '124Sn (1200)']]]);
const one = (name) => LIB.names(name, idx).list[0];
const taken = (name, how) => LIB.taken(idx, one(name), how).filter((c) => c.f > 0.01).map((c) => `${nameOf(c)} ${c.f.toFixed(3)}`);
check('taken: the daughters under a half-life, each at the share of the decays that passes through it', [taken('137Cs', '1h'), taken('99Mo', '1d'), taken('90Sr', '1d'), taken('90Sr', 'all')], [['137mBa 0.947'], ['99mTc 0.876'], [], ['90Y 1.000']]);
check('... “all” is every one that lives shorter than the nuclide: 226Ra has 210Pb too', [taken('226Ra', '1y').some((t) => /^210Pb/.test(t)), taken('226Ra', 'all').some((t) => /^210Pb/.test(t))], [false, true]);
check('... none for a stable one, and none asked for', [taken('12C', 'all'), taken('60Co', 'all'), taken('226Ra', '')], [[], [], []]);
check('masses: the mass numbers whose details the list needs', [LIB.masses(idx, [one('226Ra'), one('137Cs')], ''), LIB.masses(idx, [one('99Mo')], '1d'), LIB.masses(idx, [one('226Ra')], '1y')], [[137, 226], [99], [208, 209, 210, 212, 214, 218, 222, 226]]);
const facts = (name, how) => LIB.facts(idx, one(name), LIB.taken(idx, one(name), how));
check('facts: Bq in a gram, by hand from the half-life', ['60Co', '137Cs', '14C'].map((n) => facts(n, '').activity / (Math.LN2 * 6.02214076e23 / (idx.get(one(n).z, one(n).a).s[0].ts * one(n).a))), (r) => r.every(near(1, 1e-9)));
check('... the energy of 137Cs is its own, or with that of 137mBa', [facts('137Cs', '').energy, facts('137Cs', '1h').energy], ([a, b]) => near(0.187, 0.001)(a) && near(0.814, 0.001)(b));
check('... 252Cf’s is marked as not all of it, since it fissions, and 60Co’s is all', [facts('252Cf', '').partly, facts('60Co', '').partly], [true, false]);
check('... a stable one has none', [facts('12C', '').life, facts('12C', '').emit], [Infinity, null]);
const lib = (names, how, kind = 'g', minI = 5) => LIB.library(idx, LIB.names(names, idx).list, { how, kind, minI, detailOf });
const rowOf = (r) => [r.e, r.de, r.i, r.di, nameOf(r.from)];
check('library: 60Co’s two lines, in numbers with their uncertainties', lib('60Co', '').rows.map(rowOf), [[1173.228, 0.003, 99.85, 0.03, '60Co'], [1332.492, 0.004, 99.9826, 0.0006, '60Co']]);
check('... 137Cs has the one of 137mBa once, by its own data set, with its daughter or without', [lib('137Cs', '').rows.map(rowOf), lib('137Cs', '1h').rows.map(rowOf)], Array(2).fill([[661.657, 0.003, 85.1, 0.2, '137Cs']]));
check('... 99Mo’s 140.5 keV is 99mTc’s, at the share of the decays that passes through it, the uncertainty too', lib('99Mo', '1d').rows.filter((r) => Math.abs(r.e - 140.5) < 0.1).map((r) => [nameOf(r.from), +(r.i / r.f).toFixed(1), +(r.di / r.f).toFixed(1), +r.f.toFixed(3)]), [['99mTc', 89, 3, 0.876]]);
check('... the photons of annihilation are among them, and marked as worked out', lib('22Na', '').rows.map((r) => [r.e, Math.round(r.i), r.made]), [[511, 180, true], [1274.537, 100, false]]);
check('... α particles', lib('241Am', '', 'a', 1).rows.map((r) => [r.e, r.de, r.i, r.di]), [[5388, '', 1.66, 0.02], [5442.8, 0.13, 13.1, 0.3], [5485.56, 0.12, 84.8, 0.5]]);
check('... and those that have no line in it, with why', lib('90Sr 252Cf 12C 60Co', '', 'g', 1).without.map((w) => `${nameOf(w.who)}: ${w.why}`), ['90Sr: none in this database', '252Cf: none so strong', '12C: stable']);
/* What the file says of an intensity, or what the share of a daughter makes of it, as a sign. */
const stated = (unc, more = false, f = 1) => L.signOf({ row: ['100', '', '5', unc], more, f });
check('signOf: what a file says of an intensity, and none for a number with its uncertainty', ['AP', 'CA', 'SY', 'GT', 'GE', '2', '', undefined].map((u) => stated(u)), ['≈', '≈', '≈', '>', '≥', '', '', '']);
check('... at a share that is a lower limit every line is at least so strong, the photons worked out from positrons too', [stated('AP', true), stated('3', true), L.signOf({ made: true, more: true }), L.signOf({ made: true })], ['≥', '≥', '≥', '']);
const by105 = LIB.strongest(one('105Te'), [], detailOf, 'a', 1).lines[0];
check('... that of the α particles of 105Te is about 100 %', [by105.i, L.signOf(by105)], [100, '≈']);
check('strongest: 241Am by its α particle, 60Co by its γ ray', [nameOf(one('241Am')), LIB.strongest(one('241Am'), [], detailOf, 'a', 1).lines[0].e, LIB.strongest(one('60Co'), [], detailOf, 'g', 1).lines[0].e], ['241Am', 5485.56, 1332.492]);

console.log(`\n${checks - failures.length} of ${checks} checks pass`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}

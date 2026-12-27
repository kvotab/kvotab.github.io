#!/usr/bin/env node
/*
  ensdf.html: a decay as a scheme of levels, a nuclide's lines as a chart,
  how an evaluation is cited, and the names of the data sets written out.

      node ensdf/tests/test-scheme.js

  Four parts, none of which needs a browser:

    1. ensdf-scheme.js on a made-up decay: a level's energy as the file writes
       it, which level each gamma ray ends in, which rays and levels a drawing
       takes, and which rays can be given off in one decay. And on one data
       set of each kind that is not of one listed state by itself: which
       states it stands under, and what is said of it.
    2. The same on every decay data set of the release under ensdf/data/: how
       many gamma rays find their final level, that none ends above the level
       it leaves, that no level is drawn without a way down, and that every
       data set with radiation in it stands somewhere, under a name of its
       own. And decays anyone would check by hand: 60Co, 137Cs, 40K, and of
       the others 108In, 206Pb and 163Dy.
    3. ensdf-lines.js, spectrum(): every line of a state by itself, or with
       the daughters it carries, at their share of its decays, or of one
       data set.
    4. ensdf-cite.js: authors in the ways ENSDF writes them, where an
       evaluation was printed, and the database itself. And the names of the
       data sets, "177HF(N,G) E=TH", as nuclides and reactions are written:
       of each form one, and then every name of the release.

  Exit status 0 when every check passes.
*/
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const C = require(path.join(ROOT, 'ensdf/js/ensdf-core.js'));
const L = require(path.join(ROOT, 'ensdf/js/ensdf-lines.js'));
const S = require(path.join(ROOT, 'ensdf/js/ensdf-scheme.js'));
const CITE = require(path.join(ROOT, 'ensdf/js/ensdf-cite.js'));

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
check('levelEnergy: a number, and one with an offset the evaluators do not know, before it or after it',
  ['1332.508', '108+X', 'X+60.58', 'X', '1.2E3'].map((t) => { const e = S.levelEnergy(t); return [e.e, e.off]; }), [[1332.508, ''], [108, 'X'], [60.58, 'X'], [0, 'X'], [1200, '']]);
check('... what is no energy is none', ['', null, undefined, 'SP', '100+', '1.2.3', 'X+Y'].map(S.levelEnergy), [null, null, null, null, null, null, null]);

/* The daughter, mass 100: the ground state, a level, an isomer, one that only
   the adopted data name, and the highest. The decay feeds the last and the isomer. */
const DAUGHTER = {
  lv: [['0.0', '', '0+', 'STABLE', '', '', '', '', 0], ['500.0', '1', '2+', '1 PS', '', '', '', ''], ['1200.1', '1', '6-', '3 M', '', 'M', '', '', 1], ['1666.9', '2', '(1+)', '', '', '', '', ''], ['2000.0', '1', '3-', '', '', '', '', '']],
  gm: [[4, '333.2', '', '1', '', '', '', '', '', '', 3, '']],
};
const g = (e, i, from, di = '') => [String(e), '1', String(i), di, '', from];
const rad = (over) => ({
  s: 0, dsid: '100XX B- DECAY', mode: 'B-', under: [40, 100], br: '1.0',
  b: [['', '', '900', '10', '1', '2000.0', '6.0'], ['', '', '1200', '90', '1', '1200.1', '7.1']],
  g: [g(500, 100, '500.0'), g(700.1, 60, '1200.1'), g(799.9, 9, '2000.0'), g(1500, 1, '2000.0'), g(333, 0.5, '2000.0'), g(77, 2, ''), g(1200, 3, '1200.1', 'LT')], ...over,
});
const s = S.scheme(rad(), DAUGHTER);
const ends = (sc) => sc.rays.map((r) => `${sc.levels[r.from].text}>${sc.levels[r.to].text}`);
check('scheme: the levels its records name, lowest first, and the ground state whether it is named or not',
  s.levels.map((l) => l.text), ['0.0', '500.0', '1200.1', '1666.9', '2000.0']);
check('... each with its spin, half-life and number among the states, from the adopted data', s.levels.map((l) => [l.j, l.t, l.k]),
  [['0+', 'STABLE', 0], ['2+', '1 PS', -1], ['6-', '3 M', 1], ['(1+)', '', -1], ['3-', '', -1]]);
check('... a γ ray ends in the level its energy leads to, or, where none is there, in the one the adopted data say',
  ends(s), ['500.0>0.0', '1200.1>500.0', '2000.0>1200.1', '2000.0>500.0', '2000.0>1666.9', '1200.1>0.0']);
check('... one that is placed at no level is counted apart', s.loose.map((x) => x[0]), ['77']);
check('... an intensity that is an upper limit is marked as one', s.rays.map((r) => r.upper), [false, false, false, false, false, true]);
check('... the feeds go to their levels, with their share', s.feeds.map((f) => [f.kind, s.levels[f.to].text, f.i]), [['b', '2000.0', 10], ['b', '1200.1', 90]]);
const alone = S.scheme(rad(), null);
check('without the daughter’s adopted data the ray no level settles is lost, and said to be', [ends(alone).length, alone.lost, alone.levels.length], [5, 1, 4]);
check('... and nothing is known of its levels but their energies', alone.levels.map((l) => [l.j, l.k]), [['', -1], ['', -1], ['', -1], ['', -1]]);
check('finals: where each γ ray of the data set ends, in its order, nothing where that is not known', S.finals(rad(), DAUGHTER), ['0.0', '500.0', '1200.1', '500.0', '1666.9', '', '0.0']);
check('the recoil is reckoned with: 10 MeV in mass 12 leaves 4.5 keV with the nucleus, and the ray ends in the ground state, not in a level at 4 keV',
  ends(S.scheme({ s: 0, mode: 'B-', under: [6, 12], g: [g(9995.5, 1, '10000')], b: [['', '', '', '1', '', '4.0', '']] }, null)), ['10000>0.0']);
/* Two levels a tenth of a keV apart, and a ray whose energy fits the lower a little better. */
const close = { s: 0, mode: 'B-', under: [40, 100], g: [g(285.52, 1, '460.0')], b: [['', '', '', '1', '', '174.45', ''], ['', '', '', '1', '', '174.55', '']] };
const adopted = (e, to) => ({ lv: [['0.0', '', '', '', '', '', '', '', 0], ['174.46'], ['174.56'], ['460.0']], gm: [[3, e, '', '', '', '', '', '', '', '', to]] });
check('of two levels a ray’s energy may lead to it ends in the one the adopted data have for it, whichever is nearer',
  [null, adopted('285.50', 1), adopted('285.50', 2), adopted('290.0', 2)].map((d) => ends(S.scheme(close, d))[0]), ['460.0>174.45', '460.0>174.45', '460.0>174.55', '460.0>174.45']);
check('an energy given in whole keV may be a keV off, and one that is further off leads nowhere', [97, 94].map((e) => S.finals({ s: 0, mode: 'B-', under: [82, 210], g: [g(e, 1, '1192')], b: [['', '', '', '1', '', '1096', '']] }, null)[0]), ['1096', '']);

const names = (set) => [...set].map((i) => s.rays[i].e).sort((p, q) => p - q);
const with500 = S.cascade(s, 0), with700 = S.cascade(s, 1);
check('cascade: with the 500 keV ray come those that lead to the level it leaves', [names(with500.before), names(with500.after)], [[700.1, 1500], []]);
check('... and not the one before the isomer, which breaks the cascade', names(with500.before).includes(799.9), false);
check('... with a ray that leaves the isomer, only those after it', [names(with700.before), names(with700.after)], [[], [500]]);
const free = S.scheme(rad(), { ...DAUGHTER, lv: DAUGHTER.lv.map((l) => l.map((v, i) => (i === 3 || i === 4 ? '' : v)).slice(0, 8)) });
check('... with no isomer there, nor a half-life of a microsecond or more, the whole cascade', [...S.cascade(free, 0).before].map((i) => free.rays[i].e).sort((p, q) => p - q), [700.1, 799.9, 1500]);

const what = (sc, opt) => { const v = S.shown(sc, opt); return [v.rays.map((i) => sc.rays[i].e), v.levels.map((i) => sc.levels[i].text)]; };
check('shown: a few rays are all drawn', what(s, {})[0].length, 6);
check('... from an intensity up: those rays, and the levels they and the feeds as strong come to', what(s, { min: 50 }), [[500, 700.1], ['0.0', '500.0', '1200.1']]);
check('... a level fed that strongly has its way down, weaker or not', what(free, { min: 80 }), [[500, 700.1], ['0.0', '500.0', '1200.1']]);
check('... unless it is an isomer, which lives', what(s, { min: 80 }), [[500], ['0.0', '500.0', '1200.1']]);
check('... the rays of the level an isomeric transition leaves are drawn however weak', what({ ...s, start: 2 }, { min: 80 }), [[500, 700.1, 1200], ['0.0', '500.0', '1200.1']]);
check('... and a decay to the ground state alone has that level', what(S.scheme({ s: 0, mode: 'B-', under: [40, 100], b: [['', '', '', '100', '', '0.0', '']] }, DAUGHTER), {}), [[], ['0.0']]);
check('decaysOf: of the state asked for, the largest share first, without fission',
  S.decaysOf({ rad: [rad({ br: '0.2' }), rad({ s: 1 }), rad({ mode: 'SF', br: '0.9' }), rad({ br: '' }), rad({ br: '0.8' })] }, 0).map((d) => Math.round(d.pct)), [80, 20, null]);

const ecSet = (ec, mode = 'EC') => ({ s: 0, mode, under: [40, 100], ec });
const branch = (mode, z = 40) => ({ br: [[mode, 100, [[z, 100, 0, 1]]]] });
const captures = [['', '', '', '60', '', '', '0.0', '']], positrons = [['', '5', '', '60', '', '', '0.0', '']];
check('modeOf: a data set with captures and positrons is of the two together, whichever of them it is called after',
  [S.modeOf(ecSet(positrons)), S.modeOf(ecSet(positrons, 'B+')), S.modeOf(ecSet(captures))], ['EC+B+', 'EC+B+', 'EC']);
check('... and so is one whose state says it decays that way to that daughter, and to no other', [S.modeOf(ecSet(captures), branch('EC+B+')), S.modeOf(ecSet(captures), branch('EC')), S.modeOf(ecSet(captures), branch('EC+B+', 42))], ['EC+B+', 'EC', 'EC']);
check('... any other decay is what its data set says', [S.modeOf(rad(), branch('EC+B+')), S.modeOf({ ...ecSet(positrons), mode: 'ECP' })], ['B-', 'ECP']);
/* 26F, with an isomer of 2.2 ms, and a nuclide of two isomers whose first is the shorter lived. */
const f26 = [{ ts: 0.0082 }, { ts: 0.0022 }], sc46 = [{ ts: 7.24e6 }, { ts: 9.4e-6 }, { ts: 18.75 }];
check('stateNamed: the state a data set’s name tells by its half-life, in brackets or after a colon',
  ['26F B-N DECAY (2.2 MS)', '26F B- DECAY (8.2 MS)', '26F B- DECAY:2.0 MS', '26F B- DECAY (LT 2.4 MS)'].map((t) => S.stateNamed(f26, t)), [1, 0, 1, 1]);
check('... without one it is the ground state, or for an isomeric transition the longest-lived isomer, where there is one',
  [S.stateNamed(f26, '26F B-N DECAY'), S.stateNamed(sc46, '46SC B- DECAY'), S.stateNamed(sc46, '46SC IT DECAY'), S.stateNamed([{ ts: 5 }], '46SC IT DECAY'), S.stateNamed([{ st: 1 }, {}], '46SC IT DECAY')], [0, 0, 2, 0, 1]);
check('... and what is no half-life, or like that of no state, tells nothing', ['26F B- DECAY: (7+)+(21+)', '26F B- DECAY (30 S)', '26F B- DECAY (1 US)', '26F B- DECAY:MIXED'].map((t) => S.stateNamed(f26, t)), [0, 0, 0, 0]);

/* Data sets that are not of one listed state by itself. 100Zr with an isomer
   at 400 keV, and 98Zr; each entry says in par what it is of: the state, or -1,
   then the energy, spin and half-life of its own, and another nuclide's Z and A. */
const ZR = { 100: { z: 40, a: 100, s: [{ e: '0.0', j: '0+' }, { e: '400', j: '(4+)' }] }, 98: { z: 40, a: 98, s: [{ e: '0.0', j: '0+' }] } };
const zr = (z, a) => ZR[a], here = { z: 40, a: 100, k: 0 }, iso = { ...here, k: 1 };
const GROUND = [0, '0.0', '', '0+', '7.1 S', '4'], ISOMER = [1, '400', '', '(4+)', '2.5 S'];
const own0 = { s: 0, dsid: 'own', mode: 'B-', under: [41, 100], br: '1' };
const near1 = { s: 1, dsid: 'near', mode: 'B-', under: [41, 100], qp: '3000', par: [[1, '520', 'AP', '(4+)', '2.4 S', '1']] };
const both2 = { s: -1, dsid: 'both', mode: 'EC', under: [39, 100], qp: '3000', par: [ISOMER, GROUND], ec: [['', '5', '', '1', '', '', '0.0', '']] };
const some = { s: -1, dsid: 'some', mode: 'B-N', under: [41, 99], par: [GROUND, [-1, '0+Y', '', '(1+)', '48 MS']] };
const level4 = { s: -1, dsid: 'level', mode: 'IT', under: [40, 100], qp: '', par: [[-1, '4027.3', '4', '(|>12+)', '202 NS', '3']], g: [g(200, 100, '4027.0')] };
const bare = { s: -1, dsid: 'bare', mode: 'B-', under: [41, 100], qp: '-2.5', ion: 40, par: [[0, '0', '', '0+', '48 D', '3']] };
const halves = { s: 0, dsid: 'halves', mode: 'SF', under: [20, 48] };
const shared = { s: -1, dsid: 'shared', mode: 'SF', under: [20, 50], par: [[0, '0.0', '', '0+', '3 H', '', 40, 98], GROUND] };
const zrDet = { rad: [level4, bare, some, own0, near1, both2, halves, shared] };
const ids = (list) => list.map((x) => (x.rad || x).dsid);
check('othersOf: what concerns a state and is not of it by itself: measured with another state, which comes first; its bare atoms; a level that is not listed',
  [ids(S.othersOf(zrDet, 0)), S.othersOf(zrDet, 0).map((o) => o.here)], [['some', 'both', 'level', 'bare'], [true, true, false, false]]);
check('... a level that is not listed stands under every state, bare atoms only under the state they are in', ids(S.othersOf(zrDet, 1)), ['both', 'level', 'some']);
check('... they are not among the state’s own, which are as before', [ids(S.decaysOf(zrDet, 0)), ids(S.decaysOf(zrDet, 1))], [['own'], ['near']]);
check('... and nothing concerns a nuclide without data', [S.othersOf(null, 0), S.othersOf({}, 0)], [[], []]);
check('fissionOf: a data set measured on two nuclides at once is of this one as well as of the other', [ids(S.fissionOf(zrDet, 0)), ids(S.fissionOf(zrDet, 1)), S.fissionOf(null, 0)], [['halves', 'shared'], [], []]);
check('placeOf: the state a data set stands under first', [own0, near1, both2, some, level4, bare, shared].map(S.placeOf), [0, 1, 1, 0, 0, 0, 0]);

const told = (r, of = here) => S.whose(r, of, zr);
check('whose: nothing where the data set is of the state, at its energy', told(own0), null);
check('... one matched by its spin and half-life says so, and the energy it has', [told(near1, iso).text, told(near1, iso).full],
  ['The data set has ¹⁰⁰ᵐZr at ≈ 520 keV, (4+), 2.4 s: it is matched by its spin and half-life, not by its energy.', '¹⁰⁰ᵐZr, at ≈ 520 keV in the data set']);
const spun = (j) => told({ ...near1, par: [[1, '520', '10', j, '2.4 S', '1']] }, iso).text.replace(/.*: it is/, 'it is');
check('... and where the spin is another, or tells nothing, that it was not by that', [spun('(7-)'), spun(''), spun('(4+,5+)')],
  ['it is matched by its half-life, not by its energy or spin.', 'it is matched by its half-life, not by its energy.', 'it is matched by its spin and half-life, not by its energy.']);
check('... two states together: named in the order of the states, the other one for a button', [told(both2), told(both2, iso).tag],
  [{ text: 'Measured on ¹⁰⁰Zr and ¹⁰⁰ᵐZr together: what each of them gives off is not told apart.', name: '¹⁰⁰Zr + ¹⁰⁰ᵐZr', full: '¹⁰⁰Zr + ¹⁰⁰ᵐZr', tag: 'with ¹⁰⁰ᵐZr', spin: '', level: '', life: '7.1 s + 2.5 s' }, 'with ¹⁰⁰Zr']);
check('... with a level that is not listed: by its energy, last; for a state that is none of them, by them all', [told(some).text, told(some).name, told(some).tag, told(some, iso).tag],
  ['Measured on ¹⁰⁰Zr and a level at 0+Y keV together: what each of them gives off is not told apart.', '¹⁰⁰Zr + ¹⁰⁰Zr (0+Y keV)', 'with a level at 0+Y keV', 'of ¹⁰⁰Zr and a level at 0+Y keV']);
const under98 = { ...shared, par: [[0, '0.0', '', '0+', '3 H'], [...GROUND, 40, 100]] };
check('... another nuclide by its own name, the lighter first, and the other of the two where the data set stands under that one',
  [told(shared).name, told(shared).tag, told(under98, { z: 40, a: 98, k: 0 }).name, told(under98, { z: 40, a: 98, k: 0 }).tag], ['⁹⁸Zr + ¹⁰⁰Zr', 'with ⁹⁸Zr', '⁹⁸Zr + ¹⁰⁰Zr', 'with ¹⁰⁰Zr']);
check('... a level that is not listed: its energy, its spin as it is read, its half-life', told(level4),
  { text: 'This is the decay of a level of ¹⁰⁰Zr at 4027.3 keV, (≥12+), T½ 202 ns, which matches none of the states listed here.', name: '¹⁰⁰Zr', full: '¹⁰⁰Zr at 4027.3 keV', tag: 'from 4027.3 keV', spin: '(≥12+)', level: '4027.3 keV', life: '202 ns' });
check('... atoms without their electrons: with their charge, and that the Q-value is not theirs', [told(bare).text, told(bare).name, told(bare).tag, told({ ...bare, qp: '' }).text.includes('Q-value')],
  ['This is the decay of ¹⁰⁰Zr⁴⁰⁺, atoms stripped of 40 electrons, with a half-life of 48 d. The Q-value is that of the whole atom.', '¹⁰⁰Zr⁴⁰⁺', 'of ¹⁰⁰Zr⁴⁰⁺', false]);
check('tagForFile: the same in a file’s name, in plain characters', [told(both2), told(level4), told(bare), told(some)].map(S.tagForFile), ['-with-100mZr', '-from-4027.3-keV', '-of-100Zr40+', '-with-a-level-at-0+Y-keV']);

const kev = (r, k, st) => { const e = S.energyOf(r, k, st); return Number.isNaN(e) ? 'none' : e; };
check('energyOf: the Q-value, with the isomer’s energy or the level’s', [kev({ ...own0, qp: '3000' }, 0), kev(near1, 1, { e: '400' }), kev({ ...level4, qp: '50' }, 0)], [3000, 3400, 4077.3]);
check('... none for two states together, for bare atoms, or where the level’s energy or the Q-value is not known, as for an isomeric transition',
  [both2, bare, { ...level4, qp: '50', par: [[-1, '0+X']] }, own0, level4].map((r) => kev(r, 0)), ['none', 'none', 'none', 'none', 'none']);
/* The level a transition leaves, with what is written at it. */
const start = (r, det) => { const sc = S.scheme(r, det), l = sc.levels[sc.start]; return l ? [l.text, l.j, l.t, l.k] : 'none'; };
check('scheme: an isomeric transition leaves the state it is of', start(rad({ s: 1, mode: 'IT' }), DAUGHTER), ['1200.1', '6-', '3 M', 1]);
check('... or the level its data set has that state at, which is then the state: its spin, half-life and number', start(rad({ s: 1, mode: 'IT', par: [[1, '1999.6', '', '6-', '3 M']] }), DAUGHTER), ['2000.0', '6-', '3 M', 1]);
check('... or a level that is not listed, near enough to the energy given, with what the data set says of it', start(level4, null), ['4027.0', '(|>12+)', '202 NS', -1]);
check('... and what the adopted data say of it goes before that', start(level4, { lv: [['0.0'], ['4027.2', '', '12+', '201 NS']] }), ['4027.0', '12+', '201 NS', -1]);
check('... where nothing says which level it leaves there is none, and none for another decay',
  [start({ ...level4, par: [[-1, '3000', '', '']] }, null), start({ ...both2, mode: 'IT', g: level4.g }, null), start(rad({ s: 1 }), DAUGHTER)], ['none', 'none', 'none']);
/* An isomer at 500.0 keV that gives off 180.0 keV, and the data set a little off it: a level of the adopted data is nearer. */
const beside = (e, ray) => start({ s: 1, mode: 'IT', under: [72, 179], g: [g(ray, 40, e), g(320, 50, (e - ray).toFixed(1))] },
  { lv: [['0.0', '', '9/2+', 'STABLE', '', '', '', '', 0], ['320.0', '', '11/2+'], ['500.0', '', '25/2-', '25 D', '', 'M', '', '', 1], ['501.4', '', '(7/2+)']], gm: [[2, '180.0', '', '9', '', '', '', '', '', '', 1, '']] });
check('... another adopted level may be nearer than the state is: then it is where a γ ray of the state leaves from', [beside('501.4', '180.4'), beside('504.0', '180.4')], [['501.4', '25/2-', '25 D', 1], ['504.0', '25/2-', '25 D', 1]]);
check('... and where none does, or the level is further off than a data set would have it, nothing says', [beside('501.4', '181.4'), beside('508.0', '180.4')], ['none', 'none']);

/* Shares of a level, and drawings by the lowest levels: ten levels 100 keV apart, the n:th with n rays of the same intensity, to each below it. */
const ladder = (grel, last = 100) => S.scheme({ s: 0, mode: 'EC', under: [48, 108], grel, ec: [['', '', '', '100', '', '', '900', '']],
  g: Array.from({ length: 9 }, (_, n) => Array.from({ length: n + 1 }, (_x, m) => g(100 * (m + 1), n === 8 ? last : 100, String(100 * (n + 1))))).flat() }, null);
check('scheme: whether the intensities are relative, and then only to the others from the same level', [undefined, 1, 2].map((x) => { const l = ladder(x); return [l.relative, l.shares]; }), [[false, false], [true, false], [true, true]]);
const cutAt = (l, opt = { most: 20 }) => { const v = S.shown(l, opt); return [v.low, v.min, v.rays.length, v.levels.length]; };
check('shown: where so many rays are as strong as one another that no cut leaves few enough, the lowest levels are drawn with all their rays', cutAt(ladder(1)), [true, 0, 15, 6]);
check('... where a cut does, it is made: the nine strong rays, and a way down from each level they come to', cutAt(ladder(1, 1000)), [false, 200, 17, 10]);
check('... but not among shares of a level, which say nothing of how strong a ray is beside those from another', [cutAt(ladder(2, 1000)), cutAt(ladder(2, 1000), { most: 60 })], [[true, 0, 15, 6], [false, 0, 45, 10]]);
check('... a cut the reader asks for is made in either', [cutAt(ladder(2, 1000), { min: 500 }), cutAt(ladder(1, 1000), { min: 500 })], [[false, 500, 17, 10], [false, 500, 17, 10]]);
const isomeric = S.shown({ ...ladder(1), start: 9 }, { most: 20 });
check('... with the level a transition starts from come all its rays and the way on from where they end', [isomeric.low, isomeric.levels.includes(9), ladder(1).levels[9].out.every((i) => isomeric.rays.includes(i))], [true, true, true]);
check('... the way down included: no level drawn is a dead end', isomeric.levels.filter((l) => l > 0 && !ladder(1).levels[l].out.some((i) => isomeric.rays.includes(i))), []);

/* ---------------------------------------------------------------- 2 */
const { releases } = readData('releases.js');
const REL = releases[0].id;
function readData(name) {
  let out;
  new Function('KVOT_ENSDF_DATA', fs.readFileSync(path.join(ROOT, 'ensdf/data', name), 'utf8'))((id, part, payload) => { out = part === 'releases' ? { releases: payload } : payload; });
  return out;
}
const idx = C.index(readData(`${REL}/summary.js`));
const details = new Map();
function detail(a) {
  if (!details.has(a)) {
    const f = `${REL}/a/${String(a).padStart(3, '0')}.js`;
    details.set(a, fs.existsSync(path.join(ROOT, 'ensdf/data', f)) ? readData(f) : null);
  }
  return details.get(a);
}
const nucOf = (z, a) => { const d = detail(a); return (d && d.nuc[z]) || null; };
const sum = { sets: 0, rays: 0, lost: 0, up: 0, dead: 0, most: 0, bare: 0, both: 0, other: 0, own: 0, named: 0, low: 0, gap: 0, shares: 0, lowShares: 0, it: 0, start: 0, not: [] };
/* The rays the adopted data have as well, by the level they leave and their energy: whether they end in the same level here. */
function againstAdopted(sc, det) {
  const known = ((det && det.lv) || []).map((lv) => S.levelEnergy(lv[0]));
  const apart = (p, q) => (p && q && p.off === q.off ? Math.abs(p.e - q.e) : Infinity);
  const closest = (list, l) => list.reduce((best, x, i) => (apart(x, l) < apart(list[best], l) ? i : best), 0);
  for (const r of known.length ? sc.rays : []) {
    const own = closest(known, sc.levels[r.from]);
    if (apart(known[own], sc.levels[r.from]) > 0.5) continue;
    const same = det.gm.filter((x) => x[0] === own && x[10] !== '' && known[x[10]] && Math.abs(Number(x[1]) - r.e) <= 0.3).sort((p, q) => Math.abs(p[1] - r.e) - Math.abs(q[1] - r.e))[0];
    if (!same) continue;
    /* The level of the scheme the adopted one is: the nearest, unless the scheme has none like it. */
    const to = closest(sc.levels, known[same[10]]);
    if (apart(sc.levels[to], known[same[10]]) > 1) continue;
    sum.both += 1;
    if (to !== r.to) sum.other += 1;
  }
}
for (const f of fs.readdirSync(path.join(ROOT, 'ensdf/data', REL, 'a'))) {
  const det = detail(parseInt(f, 10));
  for (const [z, n] of Object.entries(det.nuc)) {
    const states = idx.get(+z, det.a).s;
    for (const r of (n.rad || []).filter((x) => x.mode !== 'SF')) {
      if (r.s >= 0) sum.own += 1;
      if (r.s >= 0 && S.stateNamed(states, r.dsid) === r.s) sum.named += 1;
      const sc = S.scheme(r, nucOf(r.under[0], r.under[1]));
      againstAdopted(sc, nucOf(r.under[0], r.under[1]));
      sum.sets += 1;
      sum.rays += sc.rays.length;
      sum.lost += sc.lost;
      sum.up += sc.rays.filter((x) => !(sc.levels[x.to].e < sc.levels[x.from].e)).length;
      const v = S.shown(sc, {});
      sum.most = Math.max(sum.most, v.rays.length);
      if (!v.levels.length) sum.bare += 1;
      for (const l of v.levels) {
        const lv = sc.levels[l];
        if ((lv.k < 0 || l === sc.start) && lv.out.length && !lv.out.some((i) => v.rays.includes(i))) sum.dead += 1;
      }
      if (r.grel === 2) sum.shares += 1;
      if (v.low) {
        sum.low += 1;
        if (sc.shares) sum.lowShares += 1;
        /* Its levels from the ground state up to the last with a ray from every ray's end: whether one of theirs is left out. */
        const last = Math.max(...v.levels.filter((l) => l !== sc.start));
        if (sc.start < 0 && sc.rays.some((x, i) => x.from <= last && !v.rays.includes(i))) sum.gap += 1;
      }
      if (r.mode === 'IT') {
        sum.it += 1;
        const l = sc.levels[sc.start], st = states[r.s];
        if (l) sum.start += 1;
        if (l && st && (l.k !== r.s || l.j !== (st.j || ''))) sum.not.push(`${det.a}${C.ELEMENTS[z][0]} ${r.dsid}: ${l.text} ${l.j} for ${st.e} ${st.j}`);
      }
    }
  }
}
check(`${REL}: every decay data set is a scheme with a level at least`, [sum.sets > 3800, sum.bare], [true, 0]);
check('... of a listed state by itself, whose name alone tells which it is in ninety-nine of a hundred', [sum.own > 3700, sum.named / sum.own], ([n, v]) => n && v > 0.99 && v < 1);
check('... of the γ rays the evaluators place, no more than a quarter of a per cent have a final level nothing settles', sum.lost / (sum.rays + sum.lost), (v) => v > 0 && v < 0.0025);
check('... of those the adopted data have as well, not one in two thousand ends in another level than there', [sum.both > 80000, sum.other / sum.both < 5e-4], [true, true]);
const th = S.decaysOf(nucOf(92, 233), 0)[0].rad;
check('... 233U: rays to the ground state of 229Th and to its isomer at 8 eV are told apart as the evaluators have them', [288.50, 465.37].map((e) => S.finals(th, nucOf(90, 229))[th.g.findIndex((x) => Math.abs(x[0] - e) < 0.005)]), ['8355734E-9', '0.0']);
check('... none ends at the level it leaves or above it', sum.up, 0);
check('... no level is drawn that has a way down and is not given one', sum.dead, 0);
check('... and no drawing left to itself has more γ rays than it has room for', sum.most, (v) => v > 20 && v <= 28);
check('... a few take the lowest levels, each with every ray that leaves it', [sum.low, sum.gap], ([low, gap]) => low > 5 && low < 40 && gap === 0);
check('... among them some of the twenty or so whose intensities are shares of a level', [sum.shares, sum.lowShares], ([n, low]) => n > 10 && n < 40 && low > 0 && low < n);
check('... the level an isomeric transition leaves is known for all but one in thirty', sum.start / sum.it, (v) => v > 0.965 && v < 1);
check('... and is the state it is of, with that state’s spin', sum.not, []);

/* Every data set that lists radiation stands under a state of its nuclide, those under one state each by a name of its own, and what is said of it is whole. */
const SAYS = {
  near: /^The data set has \S+ at (≈ )?[\d.XYZ+E×⁰¹²³⁴⁵⁶⁷⁸⁹]+ keV(, [^:]+)?: it is matched by its (spin and half-life, not by its energy|half-life, not by its energy( or spin)?)\.$/u,
  both: /^Measured on \S+(,| and) .+ together: what each of them gives off is not told apart\.$/u,
  level: /^This is the decay of a level of \S+ at ([≈<>≤≥] )?[\d.XYZ+]+ keV(, .+)?, which matches none of the states listed here\.$/u,
  ion: /^This is the decay of \S+⁺, atoms stripped of \d+ electrons, with a half-life of [\d.]+ \S+\. The Q-value is that of the whole atom\.$/u,
};
const met = { near: 0, both: 0, level: 0, ion: 0, fission: 0 }, odd = [], twice = [], nowhere = [];
let only = 0, sets = 0;
const nuclide = (z, a) => idx.get(z, a);
for (const nuc of idx.list) {
  const { z, a } = nuc, det = nucOf(z, a);
  const seen = new Set();
  nuc.s.forEach((st, k) => {
    const own = S.decaysOf(det, k, st), others = S.othersOf(det, k, st), fission = S.fissionOf(det, k);
    [...own, ...others].forEach((d) => seen.add(d.rad));
    fission.forEach((r) => seen.add(r));
    if (others.length && !own.length && !fission.length) only += 1;
    const names = others.map((d) => `${d.mode} ${d.rad.under} ${S.whose(d.rad, { z, a, k }, nuclide).tag}`);
    if (new Set(names).size < names.length) twice.push(`${a}${C.ELEMENTS[z][0]} ${names}`);
  });
  for (const r of (det && det.rad) || []) {
    sets += 1;
    if (!seen.has(r)) nowhere.push(r.dsid);
    const who = S.whose(r, { z, a, k: S.placeOf(r) }, nuclide);
    if (!who) { if (r.par || r.s < 0) odd.push(r.dsid); continue; }
    const kind = r.mode === 'SF' ? 'fission' : r.s >= 0 ? 'near' : r.ion !== undefined ? 'ion' : r.par.length > 1 ? 'both' : 'level';
    met[kind] += 1;
    if (!SAYS[kind === 'fission' ? 'both' : kind].test(who.text) || /undefined|null|NaN/.test(Object.values(who).join(' ')) || (r.s < 0 && (!who.tag || !who.name || !who.full))) odd.push(`${r.dsid}: ${who.text}`);
  }
}
check(`${REL}: every data set that lists radiation stands under a state of its nuclide`, [sets > 4000, nowhere], [true, []]);
check('... sixty or so are of two states together, as many of a level that is not listed, some of bare atoms, and some fission data sets of two nuclides or three', met, (m) => m.both > 40 && m.both < 90 && m.level > 40 && m.level < 90 && m.ion >= 2 && m.fission > 10);
check('... what is said of each is a whole sentence of its kind', odd, []);
check('... those that concern one state are told apart by their names', twice, []);
check('... and to more than sixty states they are all there is', only, (n) => n > 60 && n < 120);

/* Three to check by hand. */
const in108 = [0, 1].map((k) => S.othersOf(nucOf(49, 108), k));
check('108In: its decay by electron capture was measured on the ground state, 58.0 min, and the isomer, 39.6 min, together, and is of both', in108.map((o) => o.map((d) => [d.rad.dsid, d.here])), [0, 1].map(() => [['108IN EC DECAY (58.0 M+39.6 M)', true]]));
const mixed = S.scheme(in108[0][0].rad, nucOf(48, 108)), lowest = S.shown(mixed);
check('... its intensities are shares of each level, so the lowest levels are drawn: 633 keV from 2+ to the ground state of 108Cd, and 876 keV from 4+ to 2+',
  [mixed.shares, lowest.low, ...[633, 875.4].map((e) => { const r = mixed.rays[lowest.rays.find((i) => Math.abs(mixed.rays[i].e - e) < 1)]; return `${mixed.levels[r.from].j} ${mixed.levels[r.to].j}`; })], [true, true, '2+ 0+', '4+ 2+']);
const pb = S.othersOf(nucOf(82, 206), 0), fromPb = S.scheme(pb[0].rad, nucOf(82, 206));
check('206Pb: stable, and the database has the decay of its level at 4027 keV, 12+, 202 ns, which is not of the ground state',
  [idx.get(82, 206).s[0].st, pb.length, pb[0].here, fromPb.levels[fromPb.start].j, fromPb.levels[fromPb.start].t], [1, 1, false, '12+', '202 NS']);
check('... by way of the 7− isomer, 803 keV from 2+ to the ground state at the end', [fromPb.levels.some((l) => l.k === 1 && l.j === '7-'), S.shown(fromPb).rays.map((i) => fromPb.rays[i]).filter((r) => Math.abs(r.e - 803.1) < 0.2).map((r) => `${fromPb.levels[r.from].j} ${fromPb.levels[r.to].j}`)], [true, ['2+ 0+']]);
const dy = S.othersOf(nucOf(66, 163), 0);
check('163Dy: stable as an atom; without its electrons it decays to 163Ho by β⁻, with a half-life of 48 days', [idx.get(66, 163).s[0].st, dy.map((d) => [d.mode, d.rad.under, d.rad.par[0][4], d.here])], [1, [['B-', [67, 163], '48 D', false]]]);
const hf = S.decaysOf(nucOf(72, 179), 2)[0], fromHf = S.scheme(hf.rad, nucOf(72, 179));
check('179Hf: its isomer of 25 days leaves a level of 25/2−, and not the one of 7/2+ a tenth of a keV above', [fromHf.levels[fromHf.start].text, fromHf.levels[fromHf.start].j], ['1105.84', '25/2-']);

const of = (z, a, i = 0) => { const { rad: r } = S.decaysOf(nucOf(z, a), 0)[i]; return S.scheme(r, nucOf(r.under[0], r.under[1])); };
const co = of(27, 60);
const at = (sc, e) => sc.rays.findIndex((r) => Math.abs(r.e - e) < 0.6);
const e1173 = co.rays[at(co, 1173.2)], e1332 = co.rays[at(co, 1332.5)];
check('60Co: 1173 keV goes from 2505.7 to 1332.5 keV, 4+ to 2+, and 1332 keV on to the ground state, 0+',
  [co.levels[e1173.from].j, co.levels[e1173.to].text, co.levels[e1173.to].j, co.levels[e1332.to].text, co.levels[e1332.to].j], ['4+', '1332.508', '2+', '0.0', '0+']);
check('... and the two come in one decay', [S.cascade(co, at(co, 1332.5)).before.has(at(co, 1173.2)), S.cascade(co, at(co, 1173.2)).after.has(at(co, 1332.5))], [true, true]);
const cs = of(55, 137), ba = cs.levels[cs.rays[at(cs, 661.7)].from];
check('137Cs: 661.7 keV leaves the isomer 137mBa, 11/2−, which 94.7 % of the decays land on', [ba.k, ba.j, Math.round(10 * cs.feeds.filter((f) => cs.levels[f.to] === ba).reduce((t, f) => t + f.i, 0)) / 10], [1, '11/2-', 94.7]);
check('40K: β⁻ to 40Ca, 89 %, and electron capture to 40Ar', S.decaysOf(nucOf(19, 40), 0).map((d) => [d.rad.under.join(), Math.round(d.pct)]), [['20,40', 89], ['18,40', 11]]);
/* The page's other parts name a decay by the state's branches: the data sets are to have the same names. */
const named = { sets: 0, other: [], both: 0 };
for (const nuc of idx.shown) {
  const det = nucOf(nuc.z, nuc.a);
  nuc.s.forEach((st, k) => {
    for (const { rad: r, mode } of S.decaysOf(det, k, st)) {
      const own = (st.br || []).filter((b) => ['EC', 'B+', 'EC+B+'].includes(b[0]) && b[2].some((t) => t[0] === r.under[0] && t[1] === r.under[1]));
      if (!own.length || !['EC', 'B+'].includes(r.mode)) continue;
      named.sets += 1;
      if (mode === 'EC+B+') named.both += 1;
      if (mode !== own[0][0]) named.other.push(`${nuc.a}${C.ELEMENTS[nuc.z][0]}${k || ''} ${own[0][0]} ${mode}`);
    }
  });
}
check(`${REL}: a thousand data sets called EC or B+ are of captures and positrons together, as their states say: 22Na, 40K; 7Be is not`,
  [named.both > 1000, ...[[11, 22], [19, 40], [4, 7]].map(([z, a]) => S.decaysOf(nucOf(z, a), 0, idx.get(z, a).s[0]).filter((d) => d.rad.under[0] < z).map((d) => d.mode).join())], [true, 'EC+B+', 'EC+B+', 'EC']);
check('... the name differs from the state’s own only where that says one of the two and the data set has both, as for 20Na and 45Cr', [named.other.length < 20, named.other.filter((t) => !/ (EC|B\+) EC\+B\+$/.test(t)), ['20Na EC EC+B+', '45Cr B+ EC+B+'].every((t) => named.other.includes(t))], [true, [], true]);

/* ---------------------------------------------------------------- 3 */
const Y = C.YEAR_S;
const lines = (z, a, under, kind = 'g') => {
  const carried = under ? C.buildChain(idx, z, a, 0, { minHalfLifeS: under, maxNodes: 1 }).root.carried : [];
  return L.spectrum({ z, a, k: 0 }, carried, detail, kind);
};
const strongest = (sp, n) => sp.lines.slice().sort((p, q) => q.i - p.i).slice(0, n).map((l) => [Math.round(l.e * 10) / 10, +l.i.toPrecision(4), `${l.from.a}${C.ELEMENTS[l.from.z][0]}`]);
check('spectrum: 60Co by itself', strongest(lines(27, 60, 0), 2), [[1332.5, 99.98, '60Co'], [1173.2, 99.85, '60Co']]);
check('... in the order of energy', lines(27, 60, 0).lines.map((l) => l.e), (e) => e.every((v, i) => !i || v > e[i - 1]));
check('... each line with its row and its data set', lines(27, 60, 0).lines.every((l) => l.rad.g.includes(l.row)), true);
check('226Ra by itself has its 186 keV line', strongest(lines(88, 226, 0), 1), [[186.2, 3.565, '226Ra']]);
check('... with the daughters that live less than a year, those of 214Bi and 214Pb', strongest(lines(88, 226, Y), 3), [[609.3, 45.44, '214Bi'], [351.9, 35.71, '214Pb'], [295.2, 18.47, '214Pb']]);
check('... its α particles with those of 222Rn, 218Po and 214Po', strongest(lines(88, 226, Y, 'a'), 4).map((l) => l[2]), ['218Po', '214Po', '222Rn', '226Ra']);
check('232Th with the daughters under ten years: 2614.5 keV of 208Tl at the 35.9 % of the decays that pass through it', lines(90, 232, 10 * Y).lines.find((l) => Math.abs(l.e - 2614.5) < 0.1), (l) => !!l && Math.abs(l.i - 35.85) < 0.1 && Math.abs(l.f - 0.3593) < 0.001);
check('137Cs with 137mBa has the 661.7 keV line once, not once of each', lines(55, 137, 3600).lines.filter((l) => Math.abs(l.e - 661.7) < 0.2).length, 1);
const na = lines(11, 22, 0).lines[0];
check('22Na: two photons of 511 keV for each positron, and marked as worked out', [na.e, Math.round(na.i), na.made, na.row === undefined], [510.999, 180, true, true]);
check('... which a nuclide without positrons has not', lines(27, 60, 0).lines.some((l) => l.made), false);
const made = { rad: [{ s: 0, mode: 'B-', g: [g(100, 50, ''), g(200, 1, '', 'LT'), ['300', '', '', '', '', ''], ['', '', '5', '', '', '']] }, { s: 0, mode: 'EC', grel: 1, g: [g(400, 100, '')] }, { s: 1, mode: 'IT', g: [g(50, 10, '')] }, { s: 0, mode: 'SF', g: [g(600, 3, '')] }] };
const left = L.spectrum({ z: 1, a: 5, k: 0 }, [], () => ({ nuc: { 1: made } }), 'g');
check('what cannot be drawn is counted: a limit, a line with no intensity, one of a data set with relative ones', [left.lines.map((l) => l.e), left.left, left.relative], [[100], { limit: 1, none: 1, relative: 1 }, false]);
const onlyRelative = L.spectrum({ z: 1, a: 5, k: 0 }, [], () => ({ nuc: { 1: { rad: [made.rad[1]] } } }), 'g');
check('... and a state that has only relative intensities is drawn by them, and says so', [onlyRelative.lines.length, onlyRelative.relative], [1, true]);

/* A decay that is in the database twice over is counted once, and so are its positrons. */
const byMode = (...sets) => L.once(sets.map(([decay, e, n = e.length]) => ({ decay, e, n }))).map((c) => sets.findIndex(([, e]) => e === c.e));
check('once: of two data sets of a decay that have a line in common the one with the most lines counts, of two with as many the later one', [byMode(['B-', [100, 200]], ['B-', [102, 300, 400]]), byMode(['B-', [100]], ['B-', [100]]), byMode(['B-', [100, 200], 0], ['B-', [100], 1])], [[1, 1], [1, 1], [1, 1]]);
check('... both count with none in common, and those of two decays', [byMode(['B-', [100]], ['B-', [103]]), byMode(['B-', [100]], ['IT', [100]]), byMode(['B-', []], ['B-', [5]])], [[0, 1], [0, 1], [0, 1]]);
const itself = (z, a, k = 0, kind = 'g') => L.spectrum({ z, a, k }, [], detail, kind), twins = (s) => s.twice.map((t) => `${t.rad.dsid} > ${t.by.dsid}`);
const na20 = itself(11, 20);
check('20Na: 200 photons of 511 keV in 100 decays and its 1633.6 keV line once, though two groups have measured it', [na20.lines.filter((l) => l.made).map((l) => +l.i.toFixed(1)), na20.lines.filter((l) => Math.abs(l.e - 1633.6) < 0.5).map((l) => l.i), twins(na20)], [[200], [79.3], ['20NA B+ DECAY:1 > 20NA B+ DECAY:2']]);
check('46K by the data set with the most lines; 26F, 45mSc, 159Sm and 213mRa by the one named after the adopted half-life, their α particles too',
  [itself(19, 46), itself(9, 26), itself(21, 45, 1), itself(62, 159), itself(88, 213, 1), itself(88, 213, 1, 'a')].map((s) => twins(s).join()),
  ['46K B- DECAY: DATA SET #2 > 46K B- DECAY: DATA SET #1', '26F B- DECAY (9.7 MS) > 26F B- DECAY (8.2 MS)', '45SC IT DECAY (318 MS) > 45SC IT DECAY (325.8 MS)', '159SM B- DECAY > 159SM B- DECAY (11.37 S)', '213RA A DECAY (2.15 MS) > 213RA A DECAY (2.18 MS)', '213RA A DECAY (2.15 MS) > 213RA A DECAY (2.18 MS)']);
check('137I has one for its γ rays and one for its neutrons, which have no line in common: both count', [twins(itself(53, 137)), new Set(itself(53, 137).lines.map((l) => l.rad.dsid)).size], [[], 2]);
check('80Br’s 677.0 keV, figure for figure in the data sets of both its decays, is one line; 131mTe’s two of 182.25 keV, of unlike intensity, are two', [itself(35, 80).lines.filter((l) => l.e === 677).length, itself(52, 131, 1).lines.filter((l) => l.e === 182.25).length], [1, 2]);
const twoSets = L.spectrum({ z: 1, a: 5, k: 0 }, [], () => ({ nuc: { 1: { rad: [20, 30].map((i, n) => ({ s: 0, mode: 'EC', g: [g(700 + n, 5, '')], ec: [['', String(i), '1', '', '', '', '0', '']] })).concat({ s: 0, mode: 'B+P', ec: [['', '4', '1', '', '', '', '0', '']] }) } } }), 'g').lines.find((l) => l.made);
check('of two data sets of one decay the one with the most positrons counts, and those of another decay besides: 30 and 4 of 100, two photons for each', [twoSets.i, twoSets.over], [68, undefined]);
check('110Sb, 150Tb and 205At have the photons of their positrons in the file, as a γ ray of 511 keV: none is made beside it', [[51, 110], [65, 150], [85, 205]].map(([z, a]) => itself(z, a).lines.filter((l) => Math.abs(l.e - 511) < 0.5).map((l) => [!!l.made, l.i])), [[[false, 183.2]], [[false, 44.9]], [[false, 6.8]]]);
check('... 77Rb has a γ ray there that leaves a level, and its positrons besides', itself(37, 77).lines.filter((l) => Math.abs(l.e - 511) < 0.5).map((l) => !!l.made).sort(), [false, true]);
const cu56 = itself(29, 56).lines.find((l) => l.made);
check('56Cu’s positrons add up to 128 % in the file: one is counted in each decay, and what they add up to is told', [cu56.i, +cu56.over.toFixed(1)], [200, 128.2]);
{
  let made = 0, most = 0, twice = 0;
  for (const n of idx.list) n.s.forEach((st, k) => { if (st.st) return; const s = itself(n.z, n.a, k); twice += s.twice.length; for (const l of s.lines) if (l.made) { made += 1; most = Math.max(most, l.i); } });
  check(`${REL}: 666 states have the line made, of none more than two photons a decay; nine have a decay of γ rays twice over`, [made, most, twice], [666, 200, 9]);
}

/* The lines of one data set, in place of those of the state by itself. */
const g1 = { s: -1, mode: 'EC', grel: 1, g: [g(700, 30, '')], ec: [['', '5', '', '1', '', '', '0.0', '']] }, g2 = { ...g1, grel: 2 }, g0 = { ...g1, grel: undefined };
const ofSet = (set, kind = 'g') => L.spectrum({ z: 1, a: 5, k: 0 }, [], () => ({ nuc: { 1: made } }), kind, set);
check('spectrum: of one data set given, its lines and no others, whatever state it is of', [ofSet(g1).lines.map((l) => l.e), ofSet(g1).lines[0].rad === g1, ofSet(g0).lines.map((l) => l.e), ofSet(made.rad[0]).lines.map((l) => l.e)], [[700], true, [510.999, 700], [100]]);
check('... whether its intensities are relative, and then only to the others from the same level', [g0, g1, g2].map((x) => [ofSet(x).relative, ofSet(x).shares]), [[false, false], [true, false], [true, true]]);
check('... α particles of a set that has none are none', ofSet(g1, 'a').lines, []);
const mixedLines = L.spectrum({ z: 49, a: 108, k: 0 }, [], detail, 'g', in108[0][0].rad), alone108 = L.spectrum({ z: 49, a: 108, k: 0 }, [], detail, 'g');
check('108In: a hundred lines per 100 decays in its own data set, and hundreds in the one it shares with its isomer, as shares of each level',
  [alone108.lines.length > 80 && alone108.lines.length < 200, alone108.relative, mixedLines.lines.length > 600, mixedLines.shares, mixedLines.lines.find((l) => Math.abs(l.e - 633) < 1).i], [true, false, true, true, 100]);

/* ---------------------------------------------------------------- 4 */
const who = (t) => { const p = CITE.people(t); return p.more ? p.names.concat('…') : p.names; };
check('people: capitals become names, initials close up', [who('E. BROWNE, J. K. TULI'), who('J.Katakura AND Z.D. Wu')], [['E. Browne', 'J.K. Tuli'], ['J. Katakura', 'Z.D. Wu']]);
check('... McCutchan, Ajzenberg-Selove, S.-C. Wu', who('E.A. MCCUTCHAN, F. AJZENBERG-SELOVE, S. -C. WU'), ['E.A. McCutchan', 'F. Ajzenberg-Selove', 'S.-C. Wu']);
check('... names in small letters stay as they are written', who('M. Shamsuzzoha Basunia, Balraj Singh'), ['M. Shamsuzzoha Basunia', 'Balraj Singh']);
check('... the marks for an author’s address go', who('J.E. Purcell{+#}, C.G. Sheu{+*}, T.W. BURROWS (a)'), ['J.E. Purcell', 'C.G. Sheu', 'T.W. Burrows']);
check('... “et al.” is kept as that', [who('C.M. Baglin et al.'), who('')], [['C.M. Baglin', '…'], []]);
check('printed: Nuclear Data Sheets and Nuclear Physics, in the ways the file writes them', ['NDS 114, 1849 (2013)', 'NDS 77,433 (1996)', 'NP A541, 1 (1992)', 'NDS 177, 509, 2021'].map((t) => Object.values(CITE.printed(t)).join('|')),
  ['Nucl. Data Sheets|114|1849|2013', 'Nucl. Data Sheets|77|433|1996', 'Nucl. Phys.|A541|1|1992', 'Nucl. Data Sheets|177|509|2021']);
check('... and what is in ENSDF only was not', ['ENSDF', '', null].map(CITE.printed), [null, null, null]);
check('evaluation: as it is cited', CITE.evaluation({ authors: 'E. BROWNE, J. K. TULI', cit: 'NDS 114, 1849 (2013)' }), 'E. Browne and J.K. Tuli, Nucl. Data Sheets 114, 1849 (2013).');
check('... three authors, and more than are named', [CITE.evaluation({ authors: 'A. ONE, B. TWO, C. THREE', cit: 'NDS 1, 2 (2003)' }), CITE.evaluation({ authors: 'A. One et al.', cit: 'NDS 1, 2 (2003)' })],
  ['A. One, B. Two and C. Three, Nucl. Data Sheets 1, 2 (2003).', 'A. One et al., Nucl. Data Sheets 1, 2 (2003).']);
check('... nothing for one that was not printed', CITE.evaluation({ authors: 'E.A. MCCUTCHAN', cit: 'ENSDF' }), '');
check('database: by the date of its release, by its month where it has no more, and without one', [{ id: '260901' }, { id: '0410' }, { id: 'opened' }, null].map((r) => CITE.database(r).replace(/ Version.*/, '')),
  ['From ENSDF database as of September 1, 2026.', 'From ENSDF database as of October 2004.', 'From ENSDF database.', 'From ENSDF database.']);
/* One evaluation is by a group whose name has a number and capitals of its own. */
const cited = idx.list.filter((n) => n.ev).map((n) => ({ n, text: CITE.evaluation({ authors: n.ev[3], cit: n.ev[4] }).replace(/^ICTP-2014 Workshop Group/, 'A Group') }));
check(`${REL}: most evaluations were printed, and each of those is cited with an author, a volume, a page and a year`,
  [cited.filter((c) => c.text).length / cited.length > 0.8, cited.filter((c) => c.text && !/^[^\d{}()+~#*]*\p{Lu}[^\d{}()+~#*]*, Nucl\. (Data Sheets|Phys\.) A?\d+, \d+ \((19|20)\d\d\)\.$/u.test(c.text)).map((c) => c.text)], [true, []]);
check('... with no name left in capitals', cited.filter((c) => /\b\p{Lu}{3,}\b/u.test(c.text)).map((c) => c.text), []);

/* The raised figures are made here as the module makes them, so that the lines below can be read. */
const raised = (t) => t.replace(/\^(\d+)/g, (m, n) => C.sup(n));
for (const [what, sets] of Object.entries({
  'a decay, with the half-life it is told from others by': { '226RA A DECAY (1603 Y)': '^226Ra α decay (1603 y)', '34CL IT DECAY (31.99 M)': '^34Cl IT decay (31.99 min)', '54V IT DECAY (0.9 US)': '^54V IT decay (0.9 µs)', '13B B-N DECAY:17.30 MS': '^13B β⁻n decay: 17.30 ms' },
  'the decays by more than one particle, and by a heavy one': { '9C B+P DECAY': '^9C β⁺p decay', '48CA 2B- DECAY': '^48Ca 2β⁻ decay', '223RA 14C DECAY': '^223Ra ^14C decay' },
  'the decay of two nuclides, of the neutron, and of an element by its number': { '248CM,252CF SF DECAY': '^248Cm, ^252Cf SF decay', '1NN B- DECAY (613.9 S)': '^1n β⁻ decay (613.9 s)', '26710 A DECAY': '^267Ds α decay' },
  'a reaction, and its energy': { '177HF(N,G) E=TH': '^177Hf(n,γ) E=thermal', '20NE(3HE,D) E=25.83 MEV': '^20Ne(^3He,d) E=25.83 MeV', '40K(G,G):MOSSBAUER': '^40K(γ,γ): Mössbauer', "31P(P,P')": '^31P(p,p′)' },
  'several reactions, on one target or on two': { '36AR(A,PG),(A,P)': '^36Ar(α,pγ), (α,p)', '12C(MU-,9C),14N(MU-,9C)': '^12C(μ⁻,^9C), ^14N(μ⁻,^9C)' },
  'heavy ions, a target of the natural element, and a polarized beam': { '(HI,XNG):SD': '(HI,xnγ): SD', 'PB(17NE,17NE)': 'Pb(^17Ne,^17Ne)', '1H(P,P),(POL P,P)': '^1H(p,p), (pol p,p)' },
  'words': { 'ADOPTED LEVELS, GAMMAS': 'Adopted levels, gammas', 'COULOMB EXCITATION': 'Coulomb excitation', 'COULOMB EXCITATION: HI': 'Coulomb excitation: HI', COMMENTS: 'Comments' },
  'what is none of these, as it stands': { '163DY[+66] B- DECAY (48 D)': '163DY[+66] B- DECAY (48 D)', '(HI,XNYPG)': '(HI,XNYPG)', '': '' },
})) check(`a data set’s name: ${what}`, Object.keys(sets).map(CITE.setName), Object.values(sets).map(raised));
const dsids = new Set();
for (let a = 1; a < 320; a++) for (const n of Object.values((detail(a) || { nuc: {} }).nuc)) for (const d of n.ds || []) dsids.add(d[1]);
const written = [...dsids].map((t) => [t, CITE.setName(t)]);
check(`${REL}: every data set’s name is written out but four, of atoms without their electrons and of a particle that is none`, [dsids.size > 14000, written.filter(([t, w]) => t === w).map(([t]) => t).sort()], [true, ['(HI,XNYPG)', '163DY[+66] B- DECAY (48 D)', '183HF{+71+} IT DECAY', '187RE[+75] B- DECAY (32.9 Y)']]);
check('... with no more left out or put in than the case of its letters and its blanks', written.filter(([t, w]) => t !== w && /DECAY/.test(t) !== /decay/.test(w)).map(([t]) => t), []);
check('... and no two of one nuclide by one name', (() => {
  const twice = [];
  for (let a = 1; a < 320; a++) for (const n of Object.values((detail(a) || { nuc: {} }).nuc)) {
    const by = new Map();
    for (const d of n.ds || []) { const w = CITE.setName(d[1]); if (by.has(w) && by.get(w) !== d[1]) twice.push([by.get(w), d[1]]); by.set(w, d[1]); }
  }
  return twice;
})(), []);
check('a day of the file’s, as the page writes one', ['14-NOV-2012', '1-Jan-2010', '01-SEPT-1999', '2012', '', null].map(CITE.day), ['14 Nov 2012', '1 Jan 2010', '1 Sep 1999', '2012', '', '']);

console.log(`\n${checks - failures.length} of ${checks} checks pass`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}

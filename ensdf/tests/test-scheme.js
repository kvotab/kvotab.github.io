#!/usr/bin/env node
/*
  ensdf.html: a decay as a scheme of levels, a nuclide's lines as a chart, and
  how an evaluation is cited.

      node ensdf/tests/test-scheme.js

  Four parts, none of which needs a browser:

    1. ensdf-scheme.js on a made-up decay: a level's energy as the file writes
       it, which level each gamma ray ends in, which rays and levels a drawing
       takes, and which rays can be given off in one decay.
    2. The same on every decay data set of the release under ensdf/data/: how
       many gamma rays find their final level, that none ends above the level
       it leaves, and that no level is drawn without a way down. And three
       decays anyone would check by hand: 60Co, 137Cs, 40K.
    3. ensdf-lines.js, spectrum(): every line of a state by itself, or with
       the daughters it carries, at their share of its decays.
    4. ensdf-cite.js: authors in the ways ENSDF writes them, where an
       evaluation was printed, and the database itself.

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
const free = S.scheme(rad(), { ...DAUGHTER, lv: DAUGHTER.lv.map((l) => l.slice(0, 8)) });
check('... with no isomer there, the whole cascade', [...S.cascade(free, 0).before].map((i) => free.rays[i].e).sort((p, q) => p - q), [700.1, 799.9, 1500]);

const what = (sc, opt) => { const v = S.shown(sc, opt); return [v.rays.map((i) => sc.rays[i].e), v.levels.map((i) => sc.levels[i].text)]; };
check('shown: a few rays are all drawn', what(s, {})[0].length, 6);
check('... from an intensity up: those rays, and the levels they and the feeds as strong come to', what(s, { min: 50 }), [[500, 700.1], ['0.0', '500.0', '1200.1']]);
check('... a level fed that strongly has its way down, weaker or not', what(free, { min: 80 }), [[500, 700.1], ['0.0', '500.0', '1200.1']]);
check('... unless it is an isomer, which lives', what(s, { min: 80 }), [[500], ['0.0', '500.0', '1200.1']]);
check('... the rays of the state that decays are drawn however weak', what(s, { min: 80, top: 2 }), [[500, 700.1, 1200], ['0.0', '500.0', '1200.1']]);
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
const sum = { sets: 0, rays: 0, lost: 0, up: 0, dead: 0, most: 0, bare: 0, both: 0, other: 0, named: 0 };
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
    for (const k of new Set((n.rad || []).map((r) => r.s))) {
      for (const { rad: r } of S.decaysOf(n, k)) {
        if (S.stateNamed(idx.get(+z, det.a).s, r.dsid) === k) sum.named += 1;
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
          if (lv.k < 0 && lv.out.length && !lv.out.some((i) => v.rays.includes(i))) sum.dead += 1;
        }
      }
    }
  }
}
check(`${REL}: every decay data set is a scheme with a level at least`, [sum.sets > 3800, sum.bare], [true, 0]);
check('... whose name alone tells of which state it is in ninety-nine of a hundred', sum.named / sum.sets, (v) => v > 0.99 && v < 1);
check('... of the γ rays the evaluators place, no more than a quarter of a per cent have a final level nothing settles', sum.lost / (sum.rays + sum.lost), (v) => v > 0 && v < 0.0025);
check('... of those the adopted data have as well, not one in two thousand ends in another level than there', [sum.both > 80000, sum.other / sum.both < 5e-4], [true, true]);
const th = S.decaysOf(nucOf(92, 233), 0)[0].rad;
check('... 233U: rays to the ground state of 229Th and to its isomer at 8 eV are told apart as the evaluators have them', [288.50, 465.37].map((e) => S.finals(th, nucOf(90, 229))[th.g.findIndex((x) => Math.abs(x[0] - e) < 0.005)]), ['8355734E-9', '0.0']);
check('... none ends at the level it leaves or above it', sum.up, 0);
check('... no level is drawn that has a way down and is not given one', sum.dead, 0);
check('... and no drawing left to itself has more than a hundred γ rays', sum.most, (v) => v < 100);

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

console.log(`\n${checks - failures.length} of ${checks} checks pass`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}

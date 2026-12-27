#!/usr/bin/env node
/*
  ensdf.html: what follows from the values of a database.

      node ensdf/tests/test-derive.js

  ensdf-derive.js works out what a reader asks for and the file has not --
  Q(EC), S(2n), S(2p), Q(2 beta-), Q(beta- n), heat, partial half-lives --
  and finds the values of the file that cannot be right. Four parts, none of
  which needs a browser:

    1. A made-up database whose nuclides have known masses, so that each of
       its values and each of those worked out from them is known by another
       way. One value at a time is then spoilt as real files have them spoilt
       -- a decimal point astray, a sign turned round -- and is to be the
       only one that is called doubtful.
    2. The release under ensdf/data/: the misprints that are in it, by name,
       and Q-values and separation energies as they have been published.
    3. Heat, against the specific powers of the calorimetry of plutonium;
       partial half-lives, with the limits turned round; fission, and where
       the energy that is left out for it matters.
    4. How a value worked out is written, with its uncertainty.

  Exit status 0 when every check passes.
*/
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const C = require(path.join(ROOT, 'ensdf/js/ensdf-core.js'));
const V = require(path.join(ROOT, 'ensdf/js/ensdf-derive.js'));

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
/* Mass excesses, keV: those of the neutron, the hydrogen atom and 4He, and
   for the rest the liquid drop, smooth as the neighbours of a real nuclide
   are. Every quantity here is a difference of these. */
const [NEUTRON, HYDROGEN, HELIUM] = [8071.318, 7288.971, 2424.916];
const pairing = (z, n) => (z % 2 === 0 && n % 2 === 0 ? 1 : z % 2 && n % 2 ? -1 : 0);
const binding = (z, a) => 1000 * (15.8 * a - 18.3 * a ** (2 / 3) - 0.714 * z * (z - 1) / a ** (1 / 3) - 23.2 * (a - 2 * z) ** 2 / a + (pairing(z, a - z) * 12) / Math.sqrt(a));
const mass = (z, a) => z * HYDROGEN + (a - z) * NEUTRON - binding(z, a);
const value = {
  qb: (z, a) => mass(z, a) - mass(z + 1, a),
  sn: (z, a) => mass(z, a - 1) + NEUTRON - mass(z, a),
  sp: (z, a) => mass(z - 1, a - 1) + HYDROGEN - mass(z, a),
  qa: (z, a) => mass(z, a) - mass(z - 2, a - 4) - HELIUM,
};
/** Fourteen elements with twelve isotopes each, and the neutron; and some more nuclides, if given. */
function made(change = () => {}, more = []) {
  const nuclides = [{ z: 0, a: 1, n: 1, s: [{ e: '0.0', t: '10.2 M', ts: 612, br: [['B-', 100, []]] }], q: ['782.347', '1', '', '', '', '', '', '', '2021WA16'] }];
  for (let z = 42; z < 56; z++) {
    const mid = Math.round(2.35 * z);
    for (let a = mid - 6; a < mid + 6; a++) {
      const q = ['qb', 'sn', 'sp', 'qa'].flatMap((f) => [value[f](z, a).toFixed(1), '3']);
      nuclides.push({ z, a, n: a - z, s: [{ e: '0.0', t: '100 S', ts: 100, br: [] }], q: [...q, '2021WA16'] });
    }
  }
  nuclides.push(...more);
  const get = (z, a) => nuclides.find((n) => n.z === z && n.a === a);
  change(get);
  return C.index({ release: { id: 'made' }, nuclides });
}
const doubted = (idx) => idx.list.flatMap((n) => V.FIELDS.filter((f) => V.doubtful(idx, n.z, n.a, f)).map((f) => `${n.z},${n.a} ${f}`));
const PLACE = { qb: 0, sn: 2, sp: 4, qa: 6 };
const spoil = (z, a, f, by) => (get) => { const q = get(z, a).q; q[PLACE[f]] = by(q[PLACE[f]]); };

const clean = made();
check('a database without a misprint: 168 nuclides, and nothing doubtful', [clean.list.length, V.doubts(clean)], [169, 0]);
for (const [what, z, a, f, by] of [
  ['a decimal point four places astray, as in the S(n) of 173Ir', 48, 113, 'sn', (t) => (Number(t) / 1e4).toFixed(4)],
  ['an exponent too many, as in the S(p) of 24O', 48, 113, 'sp', (t) => (Number(t) * 10).toFixed(1)],
  ['the sign of a Q(β⁻) turned round, as in 210Ac', 45, 109, 'qb', (t) => (-Number(t)).toFixed(1)],
  ['a figure too many in a Q(α), as in 99Sn’s S(p)', 50, 118, 'qa', (t) => (Number(t) * 10).toFixed(1)],
]) {
  const idx = made(spoil(z, a, f, by));
  const off = V.doubtful(idx, z, a, f);
  check(`${what}: it is the one doubted, and no other`, doubted(idx), [`${z},${a} ${f}`]);
  check('... by its neighbours, which say about what it is', [off.why, Math.abs(off.about - value[f](z, a)) < 300], ['neighbours', true]);
}
{
  /* Two of them, side by side: the first set aside does not hide the second. */
  const idx = made((get) => { spoil(48, 113, 'sn', (t) => (Number(t) / 1000).toFixed(3))(get); spoil(49, 113, 'sn', (t) => (Number(t) / 1000).toFixed(3))(get); });
  check('two misprints side by side are both found, and nothing beside them', doubted(idx), ['48,113 sn', '49,113 sn']);
}
{
  /* A Q(alpha) is tied to those of its isotopes, and to those of the nuclides with a proton more or less as well. */
  const qa = spoil(50, 118, 'qa', (t) => (Number(t) * 10).toFixed(1));
  const alone = made((get) => { qa(get); get(50, 117).q[6] = ''; get(50, 119).q[6] = ''; });
  check('a Q(α) with a figure too many, between two isotopes that have none: the nuclides with a proton more and less tell', doubted(alone), ['50,118 qa']);
  /* One reported and not observed since. What is left to speak against the misprint goes by its values. */
  const witness = (aq) => made((get) => { qa(get); get(50, 119).q[6] = ''; get(51, 119).q[6] = ''; get(48, 114).aq = aq; });
  const left = witness('NOT OBSERVED');
  check('... a nuclide that the chart leaves out bears witness as others do', [left.get(48, 114).hidden, doubted(left), doubted(witness(undefined))], [true, ['50,118 qa'], ['50,118 qa']]);
  check('... and nothing is worked out from its values', [V.derived(left, 48, 114, 's2n'), V.derived(left, 48, 115, 's2n'), V.derived(witness(undefined), 48, 115, 's2n') !== null], [null, null, true]);
}
{
  /* At the edge: a nuclide with a Q(beta-) of which no other value tells. */
  const edge = (z, a, qb) => ({ z, a, n: a - z, s: [{ e: '0.0', t: '100 S', ts: 100, br: [] }], q: [qb.toFixed(1), 'CA', '', '', '', '', '', '', '2019MO01'] });
  const idx = made(undefined, [edge(58, 129, 12170)]);
  check('a Q(β⁻) at the edge above those of isobars with fewer protons, as that of 149Lu, is doubted, and no other', [doubted(idx), V.doubtful(idx, 58, 129, 'qb')], [['58,129 qb'], { why: 'isobars' }]);
  /* Isobars of A = 190 by themselves, [Z, Q(beta-)]: which are doubted. */
  const among = (...list) => doubted(made(undefined, list.map(([z, qb]) => edge(z, 190, qb)))).map((s) => +s.split(',')[0]);
  check('... two in one row are both found, whichever has more', [among([70, 5000], [72, 3000], [74, 1000], [76, 9000], [78, 11000]), among([70, 5000], [72, 3000], [74, 1000], [76, 12000], [78, 9000])], [[76, 78], [76, 78]]);
  check('... one 2 MeV above the others is not doubted', among([70, 600], [72, 300], [74, 0], [76, 2300]), []);
  check('... nor either of two that stand against each other, with nobody else or as many against each', [among([70, -5000], [72, 9000]), among([70, -4000], [72, -5000], [74, 12000], [76, 9000])], [[], []]);
  check('... nor one with an odd number of protons for those with an even, which have less', among([70, 1000], [72, 500], [74, 0], [75, 3600]), []);
}
{
  /* Another mass evaluation: all of one mass number 400 keV off, and with values from systematics 2 MeV. */
  const shifted = (keV, unc) => made((get) => { for (let z = 42; z < 56; z++) { const n = get(z, 112); if (n) { n.q[2] = (Number(n.q[2]) + keV).toFixed(1); n.q[4] = (Number(n.q[4]) + keV).toFixed(1); if (unc) { n.q[3] = unc; n.q[5] = unc; } } } });
  check('a mass number from another evaluation, 400 keV off, is not doubted', V.doubts(shifted(400)), 0);
  check('... nor is one from systematics, 2 MeV off', V.doubts(shifted(2000, 'SY')), 0);
}
{
  const idx = made((get) => { get(47, 110).q[2] = '-1200'; get(51, 121).q[4] = '-2000'; get(52, 122).q[4] = '-3100'; get(53, 126).q[2] = '-900'; get(53, 126).s[0].ts = 1e-9; });
  const why = (z, a, f) => (V.doubtful(idx, z, a, f) || {}).why;
  check('a nuclide that lives 100 s is not unbound for a neutron', why(47, 110, 'sn'), 'unbound');
  check('... nor by 3 MeV for a proton, though by 2 it may be', [why(52, 122, 'sp'), why(51, 121, 'sp') === 'unbound'], ['unbound', false]);
  check('... and one that lives a nanosecond may be', why(53, 126, 'sn') === 'unbound', false);
}
{
  const [z, a] = [48, 112];
  const want = {
    qe: mass(z, a) - mass(z - 1, a),
    s2n: mass(z, a - 2) + 2 * NEUTRON - mass(z, a),
    s2p: mass(z - 2, a - 2) + 2 * HYDROGEN - mass(z, a),
    q2b: mass(z, a) - mass(z + 2, a),
    qbn: mass(z, a) - mass(z + 1, a - 1) - NEUTRON,
  };
  for (const [what, v] of Object.entries(want)) {
    const d = V.derived(clean, z, a, what);
    check(`${what} from the file’s values is what the masses give, ${v.toFixed(1)} keV`, d && d.v, near(v, 0.21));
  }
  check('... the uncertainties added in quadrature', ['qe', 's2n'].map((what) => V.derived(clean, z, a, what).u.toFixed(4)), ['0.3000', (0.3 * Math.SQRT2).toFixed(4)]);
  check('... neither estimated nor of two mass evaluations', [V.derived(clean, z, a, 's2n').est, V.derived(clean, z, a, 's2n').mixed], [false, false]);
  const idx = made((get) => { get(z, a).q[3] = 'SY'; get(z, a - 1).q[8] = '2017WA10'; get(z + 1, a).q[2] = ''; });
  const s2n = V.derived(idx, z, a, 's2n');
  check('one from systematics makes it an estimate without an uncertainty, and another reference one of two evaluations', [s2n.est, s2n.u, s2n.mixed], [true, 0, true]);
  check('... which values it is of', s2n.of, [{ sign: 1, z, a, field: 'sn' }, { sign: 1, z, a: a - 1, field: 'sn' }]);
  check('... and none where a value is not there', V.derived(idx, z, a, 'qbn'), null);
  const spoilt = made(spoil(z, a, 'sn', (t) => (Number(t) / 1e4).toFixed(4)));
  check('... or is doubtful', [V.derived(spoilt, z, a, 's2n'), V.derived(spoilt, z, a + 1, 's2n'), V.derived(spoilt, z, a, 'q2b') !== null], [null, null, true]);
  V.attach(spoilt);
  const n = spoilt.get(z, a), get = (mode) => C.COLOUR_MODES[mode].get(n);
  check('attach: the chart gets the values worked out, and leaves a doubtful one grey', [get('qe'), get('q2b'), Number.isNaN(get('sn')), Number.isNaN(get('s2n')), get('sp')].map((x) => (typeof x === 'number' ? +x.toFixed(1) : x)),
    [+V.derived(spoilt, z, a, 'qe').v.toFixed(1), +V.derived(spoilt, z, a, 'q2b').v.toFixed(1), true, true, +value.sp(z, a).toFixed(1)]);
}

/* ---------------------------------------------------------------- 2 */
const load = (name) => { let got = null; new Function('KVOT_ENSDF_DATA', fs.readFileSync(path.join(ROOT, 'ensdf/data', name), 'utf8'))((id, part, p) => { got = p; }); return got; };
const REL = load('releases.js')[0].id;
const idx = C.index(load(`${REL}/summary.js`));
const at = (name) => { const s = C.findState(idx, name); return { ...s, nuc: idx.get(s.z, s.a), st: idx.get(s.z, s.a).s[s.k] }; };
{
  const why = (name, f) => { const o = at(name), d = V.doubtful(idx, o.z, o.a, f); return d && [d.why, d.about == null ? null : Math.round(d.about / 100) / 10]; };
  check(`${REL}: 173Ir’s S(n) of 1.0960 keV, 186Tl’s of 8197E3 and 99Sn’s S(p) of 13337, with what they ought to be, MeV`,
    [why('173Ir', 'sn'), why('186Tl', 'sn'), why('99Sn', 'sp')], [['neighbours', 11], ['neighbours', 8.2], ['neighbours', 1.3]]);
  check('... 210Ac’s Q(β⁻) and 170Au’s S(p), whose signs are turned round', [why('210Ac', 'qb'), why('170Au', 'sp')], [['neighbours', -5.3], ['neighbours', -1.5]]);
  check('... the Q(α) of 177Au, with a figure too many, of 186Tl and 18Na, with a decimal point astray, and of 103Rb, 108Nb and 98Rh, whose signs are turned round',
    ['177Au', '186Tl', '18Na', '103Rb', '108Nb', '98Rh'].map((n) => why(n, 'qa')), [['neighbours', 6.3], ['neighbours', 5.7], ['neighbours', -9.4], ['neighbours', -12.2], ['neighbours', -7.9], ['neighbours', -1.4]]);
  check('... the Q(β⁻) of 31K, 149Lu and 214U, which is the energy of their electron capture', ['31K', '149Lu', '214U'].map((n) => why(n, 'qb')), Array(3).fill(['isobars', null]));
  check('... of a Q(ε), which is the Q(β⁻) of the isobar with a proton less turned round, what is wrong with that, turned round with it', [why('210Th', 'qe'), V.doubtful(idx, 72, 149, 'qe'), why('120Sn', 'qe')], [['neighbours', 5.3], { why: 'isobars' }, null]);
  check('... and the separation energies of A = 105, which are all negative there, though 105Rh lives 35 h', ['105Zr', '105Mo', '105Ru', '105Rh', '105Pd'].map((n) => (why(n, 'sn') || [])[0]), Array(5).fill('unbound'));
  check('... 52 of its 13,074 values in all, and none of a stable nuclide but 105Pd', [V.doubts(idx), idx.shown.filter((n) => n.s[0] && n.s[0].st && V.FIELDS.some((f) => V.doubtful(idx, n.z, n.a, f))).map((n) => `${n.z},${n.a}`)], [52, ['46,105']]);
}
{
  /* Q(2 beta-), MeV, from "New calculations for phase space factors involved in double beta decay", arXiv:1307.0290. */
  const q = (name) => { const o = at(name); return V.derived(idx, o.z, o.a, 'q2b').v / 1000; };
  for (const [name, v] of [['76Ge', 2.039], ['82Se', 2.995], ['100Mo', 3.034], ['116Cd', 2.814], ['130Te', 2.527], ['136Xe', 2.458], ['150Nd', 3.371]]) check(`Q(2β⁻) of ${name} is the published ${v} MeV`, q(name), near(v, 0.0035));
  const n = (name) => { const o = at(name); return V.derived(idx, o.z, o.a, 'qbn').v; };
  check('137I and 87Br, which give off delayed neutrons, have energy left for one, and 137Cs has not', [n('137I') > 0, n('87Br') > 0, n('137Cs') < 0], [true, true, true]);
}

/* ---------------------------------------------------------------- 3 */
{
  /* The specific powers that calorimetry of plutonium goes by, mW/g; of 241Pu that of DOE-STD-1128-98, table 2.4. */
  for (const [name, mW, tol] of [['238Pu', 567.57, 0.01], ['239Pu', 1.9288, 0.01], ['240Pu', 7.0824, 0.01], ['241Pu', 3.29, 0.01], ['242Pu', 0.1159, 0.012], ['241Am', 114.2, 0.01]]) {
    const o = at(name);
    check(`heat: ${name} gives off ${mW} mW/g`, 1000 * V.heat(o.st, o.a).perG, near(mW, tol * mW));
  }
  const co = V.heat(at('60Co').st, 60), sr = at('90Sr');
  check('... of 1 TBq by the energy of a decay: 60Co 2.6 MeV, 0.417 W, nearly all of it photons', [+co.perTBq.toFixed(3), co.photons > 0.95], [0.417, true]);
  check('... with its daughter’s energy when that is given: 90Sr with 90Y', V.heat(sr.st, 90, { mev: sr.st.emit[1] + at('90Y').st.emit[1], more: false }).perG / V.heat(sr.st, 90).perG, near(1 + at('90Y').st.emit[1] / sr.st.emit[1], 1e-3));
  check('... none for a stable nuclide, or one whose energy is not known', [V.heat(at('12C').st, 12), V.heat(at('132Pr').st, 132), V.heat(null, 1)], [null, null, null]);
  check('... and none by the gram where the half-life is not known', Number.isNaN(V.heat({ emit: [0, 1, 0] }, 100).perG), true);
}
{
  const of = (name, mode) => { const { st } = at(name), dm = st.dm.find((d) => d[0] === mode), p = V.partial(st, Number(dm[2]), dm[1]); return p && [p.s / C.YEAR_S, p.sign]; };
  check('partial half-lives: 252Cf by spontaneous fission 85.76 y (IAEA, 2007), 40K by β⁻ decay the longer by the share of the other way', [of('252Cf', 'SF')[0], of('40K', 'B-')[0] / (at('40K').st.ts / C.YEAR_S)], ([a, b]) => Math.abs(a - 85.76) < 0.6 && Math.abs(b - 1 / 0.8928) < 1e-3);
  const st = { ts: 100 };
  check('... a share below a limit is a half-life above one, and the other way round', ['<', 'LE', '>', '>=', 'AP', '=', undefined].map((op) => { const p = V.partial(st, 10, op); return [Math.round(p.s), p.sign]; }), [[1000, '>'], [1000, '≥'], [1000, '<'], [1000, '≤'], [1000, '≈'], [1000, ''], [1000, '']]);
  check('... none where the share or the half-life is not known', [V.partial(st, NaN), V.partial(st, null), V.partial(st, 0), V.partial({}, 10), V.partial(null, 10)], [null, null, null, null, null]);
  const life = { t: '150 NS', dt: 'GT', ts: 1.5e-7 };
  check('... of a half-life that is itself a limit: its sign stays, and with a share that is one too, only where both pull the same way', ['=', 'AP', 'LT', 'GT'].map((op) => { const p = V.partial(life, 50, op); return p && p.sign; }), ['>', '>', '>', null]);
}
{
  /* What comes from a limit is a limit too. */
  const signs = ['', '≈', '<', '≤', '>', '≥'];
  check('signs: of a product, both ways round: the limit’s, of two that pull the same way the narrower, and none of two that do not', signs.map((p) => signs.map((q) => V.product(p, q) ?? 'x').join('.')),
    ['.≈.<.≤.>.≥', '≈.≈.<.≤.>.≥', '<.<.<.<.x.x', '≤.≤.<.≤.x.x', '>.>.x.x.>.>', '≥.≥.x.x.>.≥']);
  const gram = (name) => { const { a, st } = at(name), g = V.activity(st, a); return g && g.sign; };
  check('... the activity of a gram is at most so much where the half-life is at least so much: 72Fe (≥ 150 ns), 34Ne (> 60 ns), 24N (< 52 ns), 175m1Ta (≤ 100 ns), 28F (about 0.046 as), 60Co', ['72Fe', '34Ne', '24N', '175m1Ta', '28F', '60Co'].map(gram), ['≤', '<', '>', '≥', '≈', '']);
  check('... and a level of less than 300 keV lives more than so long, so that a gram of 7H has less than so many', [C.lifeSign(at('7H').st), gram('7H'), C.halfLifeAlt(at('7H').st), C.lifeSign(at('8Be').st), C.halfLifeAlt(at('8Be').st).slice(0, 4)], ['>', '<', 'T½ > 1.52×10⁻²¹ s from the width', '', 'T½ ≈']);
  check('... none for a stable one, or one whose half-life is not known', [gram('12C'), V.activity({ ts: undefined }, 5), V.activity(null, 5)], [null, null, null]);
  const warm = (name) => { const { a, st } = at(name), h = V.heat(st, a); return h && [h.gSign, Number.isFinite(h.perG), h.sign]; };
  check('... the heat of a gram has the sign of both: 137Cs; 252Cf, whose fissions are not counted; 151Eu, which lives at least so long; 250Cm, about so long and not all counted', ['137Cs', '252Cf', '151Eu', '250Cm'].map(warm), [['', true, ''], ['≥', true, '≥'], ['≤', true, ''], ['≥', true, '≥']]);
  check('... of 72Fe, which lives at least so long and gives off at least so much, nothing is known by the gram, and at least so much by the TBq', warm('72Fe'), ['', false, '≥']);
  const all = idx.list.flatMap((n) => n.s.map((st) => [n, st])).filter(([, st]) => !st.st && st.ts > 0);
  const count = {};
  for (const [, st] of all) { const s = C.lifeSign(st); count[s] = (count[s] || 0) + 1; }
  check(`${REL}: how the half-lives are known: 211 of them as limits or as about so much`, count, (c) => c[''] === 4282 && c['>'] === 120 && c['<'] === 42 && c['≈'] === 27 && c['≥'] === 21 && c['≤'] === 1);
  check(`${REL}: those whose heat by the gram nothing can be said of, for the half-life and the energy are limits that pull it opposite ways`, all.filter(([n, st]) => { const h = V.heat(st, n.a); return h && !Number.isFinite(h.perG); }).map(([n, st]) => C.asciiText(C.name(n.z, n.a, n.s.indexOf(st), n).text)), ['72Fe', '95Br', '96Br']);
}
{
  const f = (name) => V.fission(at(name).st);
  check('fission: 252Cf’s 3 % is ten times its other energy and is told of; 238U’s 5×10⁻⁵ % is nothing beside it', [f('252Cf') > 3, f('238U'), V.fissionShare(at('238U').st) > 0], [true, 0, true]);
  check('... a limit is no share', V.fissionShare({ br: [['SF', 5, [], 0, '<'], ['A', 95, []]] }), 0);
  check('... and where the other energy is not known nothing can be said', V.fission({ br: [['SF', 100, []]] }), 0);
  const long = idx.list.flatMap((n) => n.s.filter((st) => st.ts > 86400 && V.fission(st)).map((st) => C.name(n.z, n.a, n.s.indexOf(st), n).text));
  check(`${REL}: the nuclides of more than a day for which it matters`, long, ['244Pu', '248Cm', '250Cm', '250Cf', '252Cf', '254Cf', '255Es', '257Fm', '268Db']);
}

/* ---------------------------------------------------------------- 4 */
check('rounded: two figures of an uncertainty under 25, one above it, and the value to the same place',
  [[2039.104, 1.27], [2457.7, 2.69], [9122.61, 0.0184], [28.28, 0.25], [3371, 28.3], [123456, 2600], [123456, 2400]].map(([v, u]) => Object.values(V.rounded(v, u))),
  [['2039.1', '1.3'], ['2458', '3'], ['9122.610', '0.018'], ['28.3', '0.3'], ['3370', '30'], ['123000', '3000'], ['123500', '2400']]);
check('... to a whole keV without one, and never “-0”', [V.rounded(-5.04, 0), V.rounded(-0.04, 0.12), V.rounded(-0.4, 0), V.rounded(1234.5, NaN)].map((r) => [r.v, r.u]), [['-5', ''], ['-0.04', '0.12'], ['0', ''], ['1235', '']]);

console.log(`\n${checks - failures.length} of ${checks} checks pass`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}

#!/usr/bin/env node
/*
  ensdf.html: nuclides by half-life and decay, and by what differs from
  another source; and a nuclide's levels by what is typed over them.

      node ensdf/tests/test-select.js

  Five parts, none of which needs a browser:

    1. ensdf-select.js on what a reader types: a half-life with its unit, a
       list of elements, and what picks out some of a nuclide's levels.
    2. The same on a made-up database of a few nuclides, and another beside
       it: which states are found, how the states of the two are paired --
       a ground state that is an isomer in the other, an isomer whose level
       has moved, one that is gone -- and what is said to differ.
    3. The release under ensdf/data/: the lists against a count made here in
       another way, the release against itself, and against ICRP Publication
       107 (resources/js/rndecaydata.js), whose 1,252 radionuclides all have
       their state in it.
    4. What the site's other two tools call a state, which the panel links to
       them by: Dose Coefficients as ICRP 107 does, and Radionuclide Decay
       Chains by its own list of the release's states. Where a new release
       changes RENAMED or UNKNOWN of ensdf-select.js, the check says what to
       write there.
    5. The two files ensdf-ui-lists.js loads when they are asked for: the
       addresses it has for them, stamps and all, are those the script and
       the page that load them already have.

  Exit status 0 when every check passes.
*/
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const C = require(path.join(ROOT, 'ensdf/js/ensdf-core.js'));
const S = require(path.join(ROOT, 'ensdf/js/ensdf-select.js'));

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)}${typeof want === 'function' ? '' : ` (expected ${JSON.stringify(want)})`}`}`);
}
const near = (x, tol) => (v) => Math.abs(v - x) <= tol;
const Y = C.YEAR_S;

/* ---------------------------------------------------------------- 1 */
const time = (t) => { const v = S.time(t); return v === null ? 'none' : Number.isNaN(v) ? 'unread' : +v.toPrecision(12); };
check('time: a number and its unit, in seconds', ['30 d', '5.3 h', '10 min', '2 s', '3 ms', '1e3 s', '.5 s', '30d'].map(time), [2592000, 19080, 600, 2, 0.003, 1000, 0.5, 2592000]);
check('... a comma is a decimal mark', time('5,3 h'), 19080);
check('... a number by itself is in years', [time('10'), time('1E3')], [+(10 * Y).toPrecision(12), +(1000 * Y).toPrecision(12)]);
check('... years in thousands, millions and thousand millions, as ENSDF, ICRP 107 and geologists write them', ['2 ky', '2 My', '2 Gy', '2 By', '2 ka', '2 Ma'].map((t) => Math.round(S.time(t) / Y)), [2e3, 2e6, 2e9, 2e9, 2e3, 2e6]);
check('... both signs for a micro', [time(`3 ${String.fromCharCode(0xB5)}s`), time(`3 ${String.fromCharCode(0x3BC)}s`), time('3 us')], [0.000003, 0.000003, 0.000003]);
check('... units written out, and years as geologists shorten them', ['5 hours', '12 hrs', '10 seconds', '5 mins', '2 weeks', '3 days', '2 kyr', '2 Myr', '2 Gyr'].map((t) => Math.round(S.time(t) / (/yr/.test(t) ? Y : 1))), [18000, 43200, 10, 300, 1209600, 259200, 2e3, 2e6, 2e9]);
check('... and what was read is said with the unit as the page writes it', ['5,3 hours', '10', '2 my', '1e6', '30 D', '3 us', '5 M', '2 weeks', 'abc'].map((t) => S.timeText(t)),
  ['5.3 h', '10 y', '2 My', C.expText('1e6 y'), '30 d', `3 ${String.fromCharCode(0xB5)}s`, '5 min', '2 weeks', '']);
check('... nothing typed is no bound', ['', '  ', null, undefined].map(time), ['none', 'none', 'none', 'none']);
check('... what is no time is not read', ['abc', '3 q', '-4 d', '1.2.3 d', '0 d', 'd', '1 d 2 h'].map(time), Array(7).fill('unread'));
const els = (t) => { const r = S.elements(t); return [r.set && [...r.set], r.bad]; };
check('elements: a nuclide is none, and no range from its element to the one its mass number is the atomic number of', [els('Co-60'), els('60-Co Cs'), els('Co-Ni'), els('27-28')], [[null, ['Co-60']], [[55], ['60-Co']], [[27, 28], []], [[27, 28], []]]);
check('shareOf: a share that is only said to be more than nothing is not known', [S.shareOf({ br: [['B-N', 0, [], 0, '>']] }, 'bn'), S.shareOf({ br: [['B-N', 0.4, [], 0, '>']] }, 'bn'), S.shareOf({ br: [['B-', 100, []]] }, 'bn')], [NaN, 0.4, -1]);
check('elements: symbols, names, atomic numbers, and one to another', ['Cs Ba', 'cs, ba', 'uranium', '92', '57-59', 'U-Pu', `U ${String.fromCharCode(0x2013)} Pu`].map((t) => els(t)[0]), [[55, 56], [55, 56], [92], [92], [57, 58, 59], [92, 93, 94], [92, 93, 94]]);
check('... from the higher to the lower is the same', els('59-57')[0], [57, 58, 59]);
check('... N is nitrogen, in either case, and not the neutron, which goes by its name or as 0', ['N', 'n', 'N-F', 'neutron', '0'].map((t) => els(t)[0]), [[7], [7], [7, 8, 9], [0], [0]]);
check('... nothing typed is any element', els(' '), [null, []]);
check('... what is none is said, and the rest still counts', [els('Zz'), els('Cs Zz Ba'), els('Cs-137')], [[null, ['Zz']], [[55, 56], ['Zz']], [null, ['Cs-137']]]);

/* A nuclide's levels, [energy, its uncertainty, spin and parity, half-life], and its gamma rays, [the level each leaves, energy]. */
const some = {
  lv: [['0.0', '', '0+', 'STABLE'], ['1332.514', '4', '2+', '0.735 PS'], ['2158.632', '18', '(2,3)+', '0.59 PS'], ['2505.753', '4', '4(+)', '3.3 NS'], ['100+X', '', 'J+2', ''], ['2626.06', '5', '(9/2-,7/2)', '2.1 H'], ['3000', '', '(9/2,7/2)-', '']],
  gm: [[1, '1332.508'], [2, '826.1'], [2, '2158.6'], [3, '1173.24'], [5, '120.3'], [9, '500']],
};
const lev = (t) => { const r = S.levels(some, t); return r && [[...r.levels].join(' '), [...r.gammas].join(' ')]; };
check('levels: nothing typed is all of them', [lev(''), lev('  '), lev(null)], Array(3).fill(['0 1 2 3 4 5 6', '']));
check('... an energy is that of a level or of a γ ray, to a keV, and the level the ray leaves is picked out with it', [lev('1332'), lev('826'), lev('1173 keV')], [['1', '0'], ['2', '1'], ['3', '3']]);
check('... or to the last figure typed', [lev('1332.5'), lev('1332,5'), lev('1332.7'), lev('2505.75')], [['1', '0'], ['1', '0'], ['', ''], ['3', '']]);
check('... between two, in either order', [lev('800-1400'), lev(`1400 ${String.fromCharCode(0x2013)} 800`)], Array(2).fill(['1 2 3', '0 1 3']));
check('... in MeV', [lev('1.33 MeV'), lev('2.50-2.63 MeV')], [['1', '0'], ['3 5', '']]);
check('... a γ ray whose level is not listed is picked out by itself', lev('500'), ['', '5']);
check('... a spin with its parity, among several too, and with the parity after them all', [lev('2+'), lev('3+'), lev('4+'), lev('9/2-'), lev('7/2-')].map((v) => v[0]), ['1 2', '2', '3', '5 6', '6']);
check('... the sign as a minus or a hyphen, and the spin in parentheses', [lev(`9/2${String.fromCharCode(0x2212)}`), lev('(9/2)-'), lev('9/2')].map((v) => v[0]), ['5 6', '5 6', '5 6']);
check('... a whole number without a parity is an energy', lev('2'), ['', '']);
check('... a half-life and longer, the stable one with them, and shorter', [lev('1 ns'), lev('< 1 ns'), lev(`${String.fromCharCode(0x2265)} 3.3 ns`), lev('<= 3.3 ns'), lev('> 1 h')].map((v) => v[0]), ['0 3 5', '1 2', '0 3 5', '1 2 3', '0 5']);
check('... what is none of these is not read', ['abc', '2++', '1332 x y', '-5', '5 parsec'].map(lev), Array(5).fill(null));
check('... and a nuclide with no levels has none of them', [S.levels({}, ''), S.levels({ lv: [] }, '2+')].map((r) => r.levels.size + r.gammas.size), [0, 0]);

/* ---------------------------------------------------------------- 2 */
/* a state: level, half-life as text and in seconds, branches, energy given off */
const st = (e, t, ts, br = [], over = {}) => ({ e: String(e), t, ts, dm: br.map(([m, p]) => [m, '=', String(p), '']), br: br.map(([m, p, op]) => [m, p, [], 0, op]), emit: [0, 1, 0.5], ...over });
const db = (nuclides) => C.index({ release: { id: 'x', label: 'x' }, nuclides: nuclides.map((n) => ({ nd: 1, nl: 1, ng: 0, q: null, ev: null, ...n, n: n.a - n.z })) });
const D = 86400;
const HERE = [
  { z: 10, a: 20, s: [st(0, '10 D', 10 * D, [['B-', 100]]), st(100, '2 H', 7200, [['IT', 80], ['B-', 20]])] },
  { z: 10, a: 21, s: [{ e: '0', st: true }] },
  { z: 11, a: 20, s: [st(0, '3 Y', 3 * Y, [['EC', 60], ['B+', 10], ['A', 30]])] },
  { z: 11, a: 25, s: [st(0, '1 S', 1, [['B-', 90], ['B-N', 10]])] },
  { z: 12, a: 24, s: [st(0, '5E3 Y', 5e3 * Y, [['A', 100], ['SF', 0.5]], { emit: [5, 0, 0], emitx: 1 })] },
  { z: 12, a: 26, s: [st(0, '7 Y', 7 * Y, [['A', 100], ['SF', 0.001, 'LT']])] },
  { z: 13, a: 30, s: [st(0, '17 M', 1020, [['B-', 100]]), st('X', '11 M', 660, [['B-', 100]])] },
  { z: 14, a: 30, aq: 'NOT OBSERVED', s: [st(0, '9 Y', 9 * Y, [['B-', 100]])] },
  { z: 15, a: 30, s: [{ e: '0', j: '', br: [['B-', null, []]] }] },
];
const here = db(HERE);
const nameOf = (r) => `${r.a}${C.ELEMENTS[r.z][0]}${r.k ? `/${r.k}` : ''}`;
const list = (opt, by = 'life') => S.sorted(S.select(here, opt), by).map(nameOf);
check('select: every radioactive state, the longest lived first, one with no half-life last; what was only looked for is not among them',
  list({}), ['24Mg', '26Mg', '20Na', '20Ne', '20Ne/1', '30Al', '30Al/1', '25Na', '30P']);
check('... from a half-life up, down to one, and between two', [list({ from: 10 * D }), list({ to: 1000 }), list({ from: 7200, to: 3 * Y })], [['24Mg', '26Mg', '20Na', '20Ne'], ['30Al/1', '25Na'], ['20Na', '20Ne', '20Ne/1']]);
check('... the bounds count', list({ from: 7200, to: 7200 }), ['20Ne/1']);
check('... ground states, isomers', [list({ states: 'ground' }).length, list({ states: 'isomers' })], [7, ['20Ne/1', '30Al/1']]);
check('... of some elements', list({ elements: new Set([11, 12]) }), ['24Mg', '26Mg', '20Na', '25Na']);
check('... by a decay: ε and β⁺ are one, a limit is no branch, delayed neutrons stand by themselves', ['ec', 'sf', 'bn', 'a', 'it'].map((decay) => list({ decay })), [['20Na'], ['24Mg'], ['25Na'], ['24Mg', '26Mg', '20Na'], ['20Ne/1']]);
check('... with its share of the decays, ε and β⁺ together', S.select(here, { decay: 'ec' })[0].share, 70);
check('... with at least a share of them', [list({ decay: 'a', share: 50 }), list({ decay: 'sf', share: 1 }), list({ decay: 'bm', share: 25 })], [['24Mg', '26Mg'], [], ['20Ne', '30Al', '30Al/1', '25Na']]);
check('... a share ENSDF does not give is none that can be asked for, and is not a number', [S.select(here, { decay: 'bm' }).filter((r) => r.a === 30 && r.z === 15).map((r) => String(r.share)), list({ decay: 'bm', share: 0.01 }).includes('30P')], [['NaN'], false]);
check('... the stable ones, and all of them', [list({ decay: 'stable' }), list({ decay: 'all' })[0], list({ decay: 'all' }).length], [['21Ne'], '21Ne', 10]);
check('... a stable one lives longer than any half-life asked for', list({ decay: 'all', from: 1e30 }), ['21Ne']);
const row = S.select(here, { states: 'isomers' })[0];
check('... a row has its activity per gram and its energy per decay', [+(row.activity / ((Math.LN2 / 7200) * C.AVOGADRO / 20)).toPrecision(9), row.energy], [1, 1.5]);
{
  const life = (dt) => S.select(db([{ z: 20, a: 48, s: [st(0, '1 Y', Y, [['B-', 100]], { dt })] }]), {})[0].aSign;
  check('... whose activity is at most so much where the half-life is at least so long, and the other way about', ['', 'GT', 'GE', 'LT', 'LE', 'AP'].map(life), ['', '<', '≤', '>', '≥', '≈']);
}
check('sorted: by name, by share, and turned round, those without a value last either way',
  [list({}, 'name').slice(0, 3), S.sorted(S.select(here, { decay: 'bm' }), 'share').map(nameOf), S.sorted(S.select(here, { decay: 'bm' }), 'share', true).map(nameOf)],
  [['20Ne', '20Ne/1', '20Na'], ['20Ne', '25Na', '30Al', '30Al/1', '20Ne/1', '30P'], ['20Ne/1', '20Ne', '25Na', '30Al', '30Al/1', '30P']]);

/* Another release: 20Ne's isomer moved by 3 keV and lives longer, 30Al turned
   round, 21Ne with a half-life, 26Mg gone, 27Mg new, 24Mg the same. */
const THERE = [
  { z: 10, a: 20, s: [st(0, '10 D', 10 * D, [['B-', 100]]), st(103, '4 H', 14400, [['IT', 100]])] },
  { z: 10, a: 21, s: [st(0, '1E20 Y', 1e20 * Y, [['2B-', 100]])] },
  { z: 11, a: 20, s: [st(0, '2 Y', 2 * Y, [['EC', 100]], { emit: [0, 1, 1] })] },
  { z: 11, a: 25, s: [st(0, '1 S', 1, [['B-', 100]]), st(900, '50 MS', 0.05, [['IT', 100]])] },
  { z: 12, a: 24, s: [st(0, '5E3 Y', 5e3 * Y, [['A', 100]], { emit: [5, 0, 1] })] },
  { z: 12, a: 27, s: [st(0, '4 Y', 4 * Y, [['B-', 100]])] },
  { z: 13, a: 30, s: [st(0, '11 M', 660, [['B-', 100]]), st('X', '17 M', 1020, [['B-', 100]])] },
  { z: 15, a: 30, s: [st(0, '6 S', 6, [['B-', 100]])] },
];
const there = S.fromIndex(db(THERE));
const p = S.pair(here, there);
const pairs = Object.fromEntries(p.pairs.map((x) => [nameOf(x.row), [x.o.iso, x.turned]]));
check('pair: ground states, and an isomer by its level, 3 keV off', [pairs['20Ne'], pairs['20Ne/1'], pairs['20Na']], [[0, false], [1, false], [0, false]]);
check('... two states the other source has the other way round go by their half-lives', [pairs['30Al'], pairs['30Al/1']], [[1, true], [0, true]]);
check('... a ground state with no half-life is still the ground state', pairs['30P'], [0, false]);
check('... what only one of them has', [p.alone.map((o) => o.name), p.fresh.map(nameOf)], [['²⁵ᵐNa', '²⁷Mg'], ['26Mg']]);
const life = S.compare(here, there, { what: 'life', least: 0 });
const d = (r) => [nameOf(r), +r.d.toPrecision(4)];
check('compare: half-lives, the difference in per cent of the other’s, the largest first', S.sorted(life.rows, 'diff').map(d), [['20Ne/1', -50], ['20Na', 50]]);
check('... how many were compared: those with a half-life in both', life.compared, 7);
check('... what is stable in one of the two only', life.stable.map((r) => [nameOf(r), !!r.st.st, r.o.stable]), [['21Ne', true, false]]);
check('... those named the other way round', life.turned.map(nameOf).sort(), ['30Al', '30Al/1']);
check('... of a difference or more', [S.compare(here, there, { least: 50 }).rows.length, S.compare(here, there, { least: 50.1 }).rows.length], [2, 0]);
check('... of a half-life or more, in either source', [S.compare(here, there, { life: 3 * 3600 }).compared, S.compare(here, there, { life: 3 * 3600 }).rows.map(nameOf).sort(), S.compare(here, there, { life: 5 * Y }).fresh.map(nameOf), S.compare(here, there, { life: 5 * Y }).alone.length], [4, ['20Na', '20Ne/1'], ['26Mg'], 0]);
const energy = S.compare(here, there, { what: 'energy', least: 0 });
check('... energies per decay, with the parts they are of', energy.rows.map((r) => [...d(r), r.parts]), [['20Na', -25, [0, 1, 0.5]]]);
check('... those that are not all known, or not at all, are left out, and counted: 24Mg and 30P', energy.partly, 2);
/* ICRP 107 gives no level: isomers go by half-life alone. */
const icrpOf = (name, state, z, a, h, e = [0, 0, 0]) => ({ name, state, Z: z, A: a, Halflife: h, Alpha_energy: e[0], Electron_energy: e[1], Photon_energy: e[2] });
const small = S.fromIcrp([icrpOf('Ne-20', '', 10, 20, '10 d'), icrpOf('Ne-20m', 'm', 10, 20, '2.1 h'), icrpOf('Ne-20n', 'n', 10, 20, '1 s'), icrpOf('Ne-21', '', 10, 21, 'Stable'), icrpOf('Mg-24', '', 12, 24, '5.5 ky')]);
check('fromIcrp: the publication’s records, its units and its names', small.map((o) => [o.name, o.iso, o.stable, o.num, o.unit, Number.isNaN(o.ts) ? '' : +(o.ts / D).toPrecision(6)]),
  [['Ne-20', 0, false, '10', 'd', 10], ['Ne-20m', 1, false, '2.1', 'h', 0.0875], ['Ne-20n', 1, false, '1', 's', 0.0000115741], ['Ne-21', 0, true, '', '', ''], ['Mg-24', 0, false, '5.5', 'ky', 2008830]]);
const q = S.pair(here, small);
check('... an isomer finds the state with its half-life, within a factor of three, and no other', [q.pairs.map((x) => `${nameOf(x.row)}=${x.o.name}`), q.alone.map((o) => o.name)], [['20Ne=Ne-20', '20Ne/1=Ne-20m', '21Ne=Ne-21', '24Mg=Mg-24'], ['Ne-20n']]);

/* ---------------------------------------------------------------- 3 */
function readData(name) {
  let out;
  new Function('KVOT_ENSDF_DATA', fs.readFileSync(path.join(ROOT, 'ensdf/data', name), 'utf8'))((id, part, payload) => { out = payload; });
  return out;
}
const REL = readData('releases.js')[0].id;
const summary = readData(`${REL}/summary.js`);
const idx = C.index(summary);
const states = summary.nuclides.filter((n) => !n.hidden).flatMap((n) => (n.s || []).map((s, k) => ({ n, s, k })));
const count = (test) => states.filter(test).length;
const found = (opt) => S.select(idx, opt).length;
check(`${REL}: all states, the radioactive ones and the stable ones are as many as the summary has`, [found({ decay: 'all' }), found({}), found({ decay: 'stable' })], [states.length, count((x) => !x.s.st), count((x) => x.s.st)]);
check('... from a year up, and from a year to a thousand', [found({ from: Y }), found({ from: Y, to: 1000 * Y })], [count((x) => x.s.ts >= Y), count((x) => x.s.ts >= Y && x.s.ts <= 1000 * Y)]);
check('... with α decay in one per cent of the decays or more, by the branches themselves', found({ decay: 'a', share: 1 }),
  count((x) => !x.s.st && (x.s.br || []).filter((b) => b[0] === 'A' && !/^[<L]/.test(b[4] || '')).reduce((t, b) => t + (b[1] || 0), 0) >= 1));
const has = (opt, z, a, k = 0) => S.select(idx, opt).some((r) => r.z === z && r.a === a && r.k === k);
check('... 252Cf and 248Cm by spontaneous fission in one per cent or more, 240Pu only without that', [has({ decay: 'sf', share: 1 }, 98, 252), has({ decay: 'sf', share: 1 }, 96, 248), has({ decay: 'sf', share: 1 }, 94, 240), has({ decay: 'sf' }, 94, 240)], [true, true, false, true]);
check('... 87Br and 137I by delayed neutrons, 137Cs not', [has({ decay: 'bn' }, 35, 87), has({ decay: 'bn' }, 53, 137), has({ decay: 'bn' }, 55, 137)], [true, true, false]);
check('... 178m2Hf among the isomers that live ten years or more', has({ states: 'isomers', from: 10 * Y }, 72, 178, 2), true);

const itself = S.fromIndex(idx);
for (const what of ['life', 'energy']) {
  const r = S.compare(idx, itself, { what });
  check(`the release and itself, by ${what}: every state is its own, and nothing differs`, [r.rows.length, r.alone.length, r.fresh.length, r.turned.length, r.stable.length], [0, 0, 0, 0, 0]);
}
const records = new Function(`${fs.readFileSync(path.join(ROOT, 'resources/js/rndecaydata.js'), 'utf8')};return decaydata;`)();
const icrp = S.fromIcrp(records);
check('ICRP 107: every half-life is read, and 1,252 of its nuclides are radioactive', [icrp.filter((o) => !o.stable && !(o.ts > 0)).length, icrp.filter((o) => !o.stable).length], [0, 1252]);
check('... in seconds as the publication itself has them in years', icrp.map((o, i) => (o.stable ? 0 : Math.abs(o.ts / Y / records[i].Halflife_y - 1))).filter((v) => v > 2e-3).length, 0);
const byLife = S.compare(idx, icrp, { what: 'life', least: 5, asIcrp: true });
check('... each of the 1,252 has its state in the release', [byLife.compared, byLife.alone.length], [1252, 0]);
const diff = (z, a, k = 0, r = byLife) => { const x = r.rows.find((y) => y.z === z && y.a === a && y.k === k); return x ? Math.round(x.d * 10) / 10 : null; };
check('... 60Fe, 79Se, 59Ni and 146Sm have other half-lives now, 137Cs and 14C have not', [diff(26, 60), diff(34, 79), diff(28, 59), diff(62, 146), diff(55, 137), diff(6, 14)], [74.7, 10.8, -24.8, -34, null, null]);
check('... with any difference asked for, those that have none are not among them', [byLife.compared, S.compare(idx, icrp, { least: 0 }).rows.length], [1252, 504]);
check('... nineteen in twenty agree to five per cent', byLife.rows.length / byLife.compared, (v) => v < 0.05);
check('... the ground states of 134Pr and 178Ta are its isomers', [[59, 134], [73, 178]].map(([z, a]) => byLife.turned.some((r) => r.z === z && r.a === a && r.k === 0)), [true, true]);
check('... and none of those named the other way round differs for that', byLife.rows.filter((r) => r.turned).length, 0);
check('... 209Bi is stable in it, and 180mTa, whose half-life is a limit here', [[83, 209, 0], [73, 180, 1]].map(([z, a, k]) => byLife.stable.some((r) => r.z === z && r.a === a && r.k === k && r.o.stable)), [true, true]);
const byEnergy = S.compare(idx, icrp, { what: 'energy', least: 10, asIcrp: true });
check('... the energies per decay agree to ten per cent for nearly nine in ten', byEnergy.rows.length / byEnergy.compared, (v) => v > 0.05 && v < 0.12);
check('... those of 137Cs, 60Co and 226Ra do, that of 99Tc is lower here', [diff(55, 137, 0, byEnergy), diff(27, 60, 0, byEnergy), diff(88, 226, 0, byEnergy), diff(43, 99, 0, byEnergy)], (v) => v.slice(0, 3).every((x) => x === null) && Math.abs(v[3] + 16.4) < 0.2);
check('... of a day or more, what the release has and the publication has not', byLifeOf(D).filter((r) => !r.st.st).map(nameOf), (v) => v.includes('252Es') && v.includes('136Xe') && v.length < 25);
function byLifeOf(life) { return S.compare(idx, icrp, { life, asIcrp: true }).fresh; }

/* ---------------------------------------------------------------- 4 */
const inIcrp = new Map(S.pair(idx, icrp).pairs.filter((x) => !x.o.stable).map((x) => [`${x.row.z},${x.row.a},${x.row.k}`, x.o.name]));
const linked = states.map((x) => ({ ...x, to: S.elsewhere(x.n, x.k), name: `${C.ELEMENTS[x.n.z][0]}-${x.n.a}${C.isomerLabel(x.n, x.k)}`, icrp: inIcrp.get(`${x.n.z},${x.n.a},${x.k}`) || null }));
const lasting = linked.filter((x) => x.n.z && !x.s.st && x.s.ts >= S.INTAKE);
check('elsewhere: the states of ten minutes or more that ICRP 107 has by another name are those of RENAMED', S.RENAMED,
  Object.fromEntries(lasting.filter((x) => x.icrp && x.icrp !== x.name.replace(/m1$/, 'm').replace(/m2$/, 'n')).map((x) => [x.name, x.icrp])));
check('... and those it does not have, or has as stable, those of UNKNOWN', [...S.UNKNOWN].join(' '), lasting.filter((x) => !x.icrp).map((x) => x.name).join(' '));
check('... so that each has the name of its own state there, or none', lasting.filter((x) => x.to.dose !== x.icrp).map((x) => x.name), []);
check('... 178m2Hf is its Hf-178m, 124m2Sb its Sb-124n, and 252Es not in it', [[72, 178, 2], [51, 124, 2], [99, 252, 0]].map(([z, a, k]) => S.elsewhere(idx.get(z, a), k).dose), ['Hf-178m', 'Sb-124n', null]);
check('... and none that is stable or lives a shorter time, for whose intake there is no dose', linked.filter((x) => x.to.dose && !lasting.includes(x)).map((x) => x.name), []);
/* The script is not there where this tool was fetched without the others, as its README says how to. */
const chainsFile = path.join(ROOT, 'rdc/js/rdc-ensdf.js');
if (fs.existsSync(chainsFile)) {
  const there = require(chainsFile).database(summary, []).states;
  const same = (x) => { const s = there.get(x.to.chains); return !!s && s.z === x.n.z && s.a === x.n.a && s.k === x.k; };
  check('... Radionuclide Decay Chains has each state under the name it is asked for by', linked.filter((x) => x.to.chains && !same(x)).map((x) => x.name), []);
  check('... and is asked for all of its states that decay to something, but the few isomers without a number of their own', [...there.values()].filter((s) => (idx.get(s.z, s.a).s[s.k].br || []).length && !S.elsewhere(idx.get(s.z, s.a), s.k).chains).length, (v) => v < 15);
} else console.log('skip  ... by what names Radionuclide Decay Chains has them: rdc/js/rdc-ensdf.js is not here');

/* ---------------------------------------------------------------- 5 */
/* A stamp left behind in one of two places has the browser keep an old copy there. */
const inFile = (file, re) => (re.exec(fs.readFileSync(path.join(ROOT, file), 'utf8')) || [])[1] || `none in ${file}`;
const worker = /['"]\.\/(ensdf\/js\/ensdf-worker\.js\?v=\w+)['"]/, records107 = /['"]\.\/(resources\/js\/rndecaydata\.js\?v=\w+)['"]/;
check('the worker that reads a database for the comparison is the one that reads those opened', inFile('ensdf/js/ensdf-ui-lists.js', worker), inFile('ensdf/js/ensdf-sources.js', worker));
/* The tool's own repository, kvotab/ensdf, has no rdc.html. */
if (fs.existsSync(path.join(ROOT, 'rdc.html'))) check('... and the file of ICRP 107 the one rdc.html loads', inFile('ensdf/js/ensdf-ui-lists.js', records107), inFile('rdc.html', records107));

console.log(`\n${checks - failures.length} of ${checks} checks pass`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}

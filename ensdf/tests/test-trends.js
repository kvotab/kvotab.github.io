#!/usr/bin/env node
/*
  ensdf.html: a quantity along isotopes, isotones or isobars.

      node ensdf/tests/test-trends.js

  ensdf-trends.js has what the Trends tab draws and lists: the nuclides of a
  line of the chart, the value that each has of a quantity, how sure it is,
  the lines beside, and the axis for them. Three parts, none of which needs a
  browser:

    1. Values: the file's own, those that follow from the neighbours', limits,
       estimates, stable nuclides, and a value that cannot be right, in a
       made-up database where each is known.
    2. Lines: which nuclides are on one and where along it, those beside it,
       its name and its full shells; and the axis, for energies and for
       half-lives.
    3. The release under ensdf/data/: every quantity along every line there
       is, each value on its axis and each axis with ticks enough to read it;
       and values as they have been published.

  What the Help and the (i) of the tab tell of trends is held to the release
  in test-help.js, and the tab itself is tried in test-ui-decay.py.

  Exit status 0 when every check passes.
*/
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const C = require(path.join(ROOT, 'ensdf/js/ensdf-core.js'));
const V = require(path.join(ROOT, 'ensdf/js/ensdf-derive.js'));
const SET = require(path.join(ROOT, 'ensdf/js/ensdf-settings.js'));
const T = require(path.join(ROOT, 'ensdf/js/ensdf-trends.js'));

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)}${typeof want === 'function' ? '' : ` (expected ${JSON.stringify(want)})`}`}`);
}

/* ---------------------------------------------------------------- 1 */
console.log('1. A value');
/** A nuclide: its half-life as the file and the reader have it, its Q-values and separation energies, and more. */
const nuclide = (z, a, life, q = [], more = {}) => ({
  z, a, q: Array.from({ length: 9 }, (_, i) => q[i] || ''), ...more,
  s: life === null ? [] : [{ e: '0.0', br: [], ...(life === 'STABLE' ? { t: 'STABLE', st: 1 } : { t: life[0], dt: life[1], ts: life[2], ...(life[3] ? { w: 1 } : {}) })}],
});
const base = (...nuclides) => C.index({ release: { id: 'made' }, nuclides });
/* Tin about N = 70, some indium and antimony, and what a file may have odd about it. */
const made = base(
  nuclide(0, 1, ['10 M', '1', 600], ['782.3', '4']),
  nuclide(0, 4, ['1.75 MEV', 'LT', 2.6e-22, true]),
  nuclide(2, 4, 'STABLE', [], { e2: '27420' }),
  nuclide(2, 5, ['648 KEV', '', 7e-22, true]),
  nuclide(2, 8, ['119 MS', '1', 0.119], [], { e2: '3.1E+3' }),
  nuclide(49, 118, ['5.0 S', '3', 5], ['4425', '8', '6000', '40']),
  nuclide(49, 119, ['2.4 M', '1', 144], ['+2366', 'SY', '8530', '11']),
  nuclide(50, 116, 'STABLE', ['-4704', '5', '9563.5', '1', '9278', '3', '-3374', '3']),
  nuclide(50, 117, 'STABLE', ['-1758', '3', '6943.1', '5', '9437', '3', '', ''], { e2: '' }),
  nuclide(50, 118, 'STABLE', ['-3656', '3', '9326.4', '5', '1.00E4', '8'], { e2: '1229.666' }),
  nuclide(50, 119, ['20 H', 'GT', 72000], ['-591', '8', '6483.5', '6', '10110', 'CA']),
  nuclide(50, 120, ['3.1 Y', 'SY', 3.1 * C.YEAR_S], ['', '', '', '', '+10688', 'GT']),
  nuclide(50, 121, ['30 S', '+5-9', 30], ['403', '3', '6170', '3']),
  nuclide(50, 122, null, ['1.6E3', 'AP', '8815', '3']),
  nuclide(50, 123, ['', '', undefined], ['1408', '3', '5946', '1']),
  nuclide(50, 124, ['9 MS', '1', 0.009], ['', '', '8489', '1'], { aq: 'NOT OBSERVED' }),
  nuclide(50, 125, ['9.6 D', '1', 9.6 * 86400], ['2357', '1', '5733.5', '2']),
  nuclide(51, 119, ['38 H', '1', 38 * 3600], ['-2293', '14', '9550', '9', '5110', '8']),
  nuclide(51, 121, 'STABLE', ['-1050', '26', '9252', '10', '5779', '8']),
);
const of = (z, a, what, idx = made) => T.valueOf(idx, z, a, what);
const parts = (v, ...names) => v && names.map((n) => (typeof v[n] === 'number' ? +v[n].toPrecision(6) : v[n]));

check('what can be followed is what the chart can be coloured by, but the way of decay and the year', [T.QUANTITIES.filter((q) => !C.COLOUR_MODES[q]), Object.keys(C.COLOUR_MODES).filter((m) => !T.QUANTITIES.includes(m))], [[], ['mode', 'year']]);
check('... and what a link and the page’s settings may have: these quantities, and these three ways', [['trend.what', T.QUANTITIES], ['trend.along', T.WAYS]].map(([p, list]) => list.filter((x) => { const st = SET.fresh(); SET.put(st, p, 'x'); SET.put(st, p, x); return SET.get(st, p) !== x; })), [[], []]);

check('... each with a name in the files that the tab saves', [...(/const IN_FILE = \{([^}]*)\}/.exec(fs.readFileSync(path.join(ROOT, 'ensdf/js/ensdf-ui-trends.js'), 'utf8')) || ['', ''])[1].matchAll(/(\w+):/g)].map((m) => m[1]), T.QUANTITIES);

check('a half-life, in seconds, with what its uncertainty lets it be', parts(of(49, 118, 'halflife'), 'v', 'lo', 'hi', 'sign', 'est'), [5, 4.7, 5.3, '', false]);
check('... of two that are not alike the larger', parts(of(50, 121, 'halflife'), 'lo', 'hi'), [21, 39]);
check('... one that is only known to be more', parts(of(50, 119, 'halflife'), 'v', 'lo', 'hi', 'sign'), [72000, 72000, 72000, '>']);
check('... of a level whose width is less than so much, the other way round', parts(of(0, 4, 'halflife'), 'v', 'sign'), [2.6e-22, '>']);
check('... one from systematics is an estimate', parts(of(50, 120, 'halflife'), 'est', 'sign'), [true, '']);
check('a stable nuclide’s has no end', [of(50, 118, 'halflife')].map((v) => [v.v === Infinity, v.stable, v.sign]), [[true, true, '']]);
check('no half-life, no states and no such nuclide: no value', [of(50, 123, 'halflife'), of(50, 122, 'halflife'), of(50, 130, 'halflife')], [null, null, null]);

check('an energy of the file’s own, with its own figures and its uncertainty', parts(of(50, 118, 'sn'), 'v', 'lo', 'hi', 'text', 'unc', 'est', 'sign'), [9326.4, 9325.9, 9326.9, '9326.4', '5', false, '']);
check('... with a power of ten, whose last figure the uncertainty is of', parts(of(50, 118, 'sp'), 'v', 'lo', 'hi', 'text', 'unc'), [10000, 9200, 10800, '1.00E4', '8']);
check('... calculated: an estimate, of which nothing more is known', parts(of(50, 119, 'sp'), 'v', 'lo', 'hi', 'unc', 'est'), [10110, 10110, 10110, 'CA', true]);
check('... a limit, and one that is about so much', [parts(of(50, 120, 'sp'), 'v', 'sign', 'est'), parts(of(50, 122, 'qb'), 'v', 'sign')], [[10688, '>', false], [1600, '≈']]);
check('... none where the file has none', [of(50, 120, 'qb'), of(50, 117, 'qa')], [null, null]);
check('... nor of a nuclide that is not on the chart', [of(50, 124, 'sn'), of(50, 124, 'halflife')], [null, null]);

check('Q(EC) is the Q(β⁻) of the isobar with a proton less, turned round figure for figure', of(50, 118, 'qe'), { v: -4425, lo: -4433, hi: -4417, sign: '', est: false, text: '-4425', unc: '8', of: [{ sign: -1, z: 49, a: 118, field: 'qb' }] });
check('... also of one that is below zero, and of an estimate, written with its plus', [parts(of(51, 119, 'qe'), 'v', 'text'), parts(of(50, 119, 'qe'), 'v', 'text', 'est')], [[591, '591'], [-2366, '-2366', true]]);
check('... none where that one has none, or is not there', [of(51, 121, 'qe', base(nuclide(51, 121, 'STABLE'), nuclide(50, 121, 'STABLE'))), of(49, 119, 'qe')], [null, null]);

check('S(2n), worked out: the sum of two S(n), their uncertainties in quadrature, and which they are', of(50, 118, 's2n'),
  (v) => Math.abs(v.v - 16269.5) < 1e-9 && Math.abs(v.u - Math.hypot(0.5, 0.5)) < 1e-9 && Math.abs(v.hi - v.v - v.u) < 1e-9 && Math.abs(v.v - v.lo - v.u) < 1e-9 && !v.est && v.text === undefined && JSON.stringify(v.of.map((t) => [t.z, t.a, t.field])) === '[[50,118,"sn"],[50,117,"sn"]]');
check('... an estimate where one of the two is', [of(49, 119, 'q2b').est, of(49, 118, 'q2b').est], [true, false]);
check('... none where one is not there, or its nuclide is not on the chart', [of(50, 116, 's2n'), of(50, 125, 's2n')], [null, null]);
check('the first 2⁺ level, and none where there is no number', [parts(of(50, 118, 'e2'), 'v', 'lo', 'hi', 'text', 'unc'), of(2, 8, 'e2').v, of(50, 117, 'e2'), of(50, 119, 'e2')], [[1229.67, 1229.67, 1229.67, '1229.666', ''], 3100, null, null]);
{
  /* The liquid drop, as in test-derive.js, and one S(n) with its point astray. */
  const [N, H, HE] = [8071.318, 7288.971, 2424.916], pair = (z, n) => (z % 2 === 0 && n % 2 === 0 ? 1 : z % 2 && n % 2 ? -1 : 0);
  const mass = (z, a) => z * H + (a - z) * N - 1000 * (15.8 * a - 18.3 * a ** (2 / 3) - 0.714 * z * (z - 1) / a ** (1 / 3) - 23.2 * (a - 2 * z) ** 2 / a + (pair(z, a - z) * 12) / Math.sqrt(a));
  const list = [];
  for (let z = 46; z < 53; z++) for (let a = 108; a < 120; a++) list.push(nuclide(z, a, ['100 S', '1', 100], [mass(z, a) - mass(z + 1, a), 3, mass(z, a - 1) + N - mass(z, a), 3, mass(z - 1, a - 1) + H - mass(z, a), 3, mass(z, a) - mass(z - 2, a - 4) - HE, 3].map((x, i) => (i % 2 ? '3' : x.toFixed(1)))));
  const at = (z, a) => list.find((n) => n.z === z && n.a === a);
  at(49, 113).q[2] = (Number(at(49, 113).q[2]) / 1000).toFixed(4);
  at(48, 112).q[0] = String(-3 * Number(at(48, 112).q[0]) + 9000);
  const spoilt = base(...list);
  const sn = of(49, 113, 'sn', spoilt), qe = of(49, 112, 'qe', spoilt);
  check('a value that cannot be right stands as the file has it, and says so', [sn.text, sn.doubt && sn.doubt.why, of(49, 114, 'sn', spoilt).doubt], [at(49, 113).q[2], 'neighbours', undefined]);
  check('... Q(EC) by the value it is of', [V.doubtful(spoilt, 48, 112, 'qb').why, qe.doubt && qe.doubt.why, qe.text], ['neighbours', 'neighbours', `-${at(48, 112).q[0]}`]);
  check('... and nothing is worked out from it', [of(49, 113, 's2n', spoilt), of(49, 114, 's2n', spoilt), of(49, 115, 's2n', spoilt) !== null], [null, null, true]);
  check('... nor is it on the axis', (() => { const ax = T.axis('sn', T.along(spoilt, 'isotopes', 49, 'sn').map((p) => p.value)); return ax.lo > 1000; })(), true);
}

/* ---------------------------------------------------------------- 2 */
console.log('\n2. A line');
const list = (way, no, what, idx = made) => T.along(idx, way, no, what).map((p) => [p.z, p.a, p.at, p.stable ? 1 : 0, p.value ? 1 : 0]);
check('the isotopes of tin in order, each at its N, with those that have no value and without the one that is not on the chart', list('isotopes', 50, 'sn'),
  [[50, 116, 66, 1, 1], [50, 117, 67, 1, 1], [50, 118, 68, 1, 1], [50, 119, 69, 0, 1], [50, 120, 70, 0, 0], [50, 121, 71, 0, 1], [50, 122, 72, 0, 1], [50, 123, 73, 0, 1], [50, 125, 75, 0, 1]]);
check('the isotones with N = 70, each at its Z', list('isotones', 70, 'qb'), [[49, 119, 49, 0, 1], [50, 120, 50, 0, 0], [51, 121, 51, 1, 1]]);
check('the isobars with A = 119, each at its Z', list('isobars', 119, 'halflife'), [[49, 119, 49, 0, 1], [50, 119, 50, 0, 1], [51, 119, 51, 0, 1]]);
check('neutrons alone are a line too, and hydrogen without one is none of them', [list('isotopes', 0, 'halflife').map((p) => p[1]), T.along(base(nuclide(1, 1, 'STABLE')), 'isotopes', 0, 'halflife')], [[1, 4], []]);
check('a nuclide without neutrons is on the lines there are of it', T.WAYS.map((way) => T.along(base(nuclide(1, 1, 'STABLE')), way, T.lineOf(way, 1, 1), 'halflife').map((p) => [p.z, p.a, p.at])), [[[1, 1, 0]], [[1, 1, 1]], [[1, 1, 1]]]);
check('a line that nothing is on is empty', [T.along(made, 'isobars', 300, 'qb'), T.along(made, 'isotopes', 118, 'qb')], [[], []]);
check('the number of the line that a nuclide is on, and its place along it', T.WAYS.map((way) => [T.lineOf(way, 50, 118), T.placeOf(way, 50, 118)]), [[50, 68], [68, 50], [118, 50]]);

/* Lines beside: a made-up row of elements of which some have no first 2+ level, one has an S(n) that cannot be right, and some are not there. */
{
  const row = base(...[40, 41, 42, 44, 46, 47, 48, 52].map((z) => nuclide(z, 2 * z + 10, ['1 S', '1', 1], ['100', '1', z === 46 ? '-500' : '7000', '5'], z % 2 ? {} : { e2: '500' })));
  check('beside a line stand the two nearest on each side, in order', T.beside(row, 'isotopes', 44, 'halflife'), [41, 42, 46, 47]);
  check('... that have a value of the quantity: every other has none of a first 2⁺ level', T.beside(row, 'isotopes', 44, 'e2'), [40, 42, 46, 48]);
  check('... and that can be right', T.beside(row, 'isotopes', 44, 'sn'), [41, 42, 47, 48]);
  check('... no more than four away, and fewer where there are no more', [T.beside(row, 'isotopes', 48, 'e2'), T.beside(row, 'isotopes', 40, 'e2'), T.beside(row, 'isotopes', 57, 'e2')], [[44, 46, 52], [42, 44], []]);
  check('... none under nought', T.beside(base(nuclide(1, 1, 'STABLE'), nuclide(2, 4, 'STABLE')), 'isotopes', 1, 'halflife'), [2]);
}
check('what a line is called', [T.titled('isotopes', 50), T.titled('isotopes', 0), T.titled('isotones', 82), T.titled('isobars', 137), T.titled('isotopes', 130)], ['the isotopes of tin (Z = 50)', 'the nuclides of neutrons alone', 'the isotones with N = 82', 'the isobars with A = 137', 'the isotopes of element 130 (Z = 130)']);
check('... and in a few letters', [T.tagged('isotopes', 50), T.tagged('isotones', 82), T.tagged('isobars', 137), T.symbol(130)], ['Sn', 'N 82', 'A 137', 'Z 130']);
check('the full shells that it goes past: of neutrons along isotopes, of protons along the others', [T.magic('isotopes', 50, 90), T.magic('isotones', 49, 60), T.magic('isobars', 51, 81)], [[{ at: 50, name: 'N = 50' }, { at: 82, name: 'N = 82' }], [{ at: 50, name: 'Z = 50' }], []]);

/* The axis */
const values = (...vs) => vs.map((v) => (v === null ? null : { v, lo: v, hi: v }));
const seen = (ax) => ax && [ax.unit, ax.per, ax.ticks.map((t) => t.text)];
check('energies under 5 MeV are in keV, at 1, 2 or 5 times a power of ten', seen(T.axis('sn', values(1200, 3300, null))), ['keV', 1, ['1500', '2000', '2500', '3000']]);
check('... and larger ones in MeV, the values as they were', (() => { const ax = T.axis('sn', values(-2000, 12564)); return [...seen(ax), ax.ticks.map((t) => t.v)]; })(), ['MeV', 1000, ['0', '5', '10'], [0, 5000, 10000]]);
check('... a figure below zero with the minus of print', seen(T.axis('qb', values(-900, 400))), ['keV', 1, ['−500', '0']]);
check('... in MeV too where it is the lowest that is far from nought', seen(T.axis('qb', values(-12000, 3000))), ['MeV', 1000, ['−10', '−5', '0']]);
check('... with room under the least and over the most', (() => { const ax = T.axis('sn', values(1000, 2000)); return [ax.lo, ax.hi, ax.log, ax.stable]; })(), [940, 2060, false, false]);
check('the first 2⁺ level is counted from nought', T.axis('e2', values(800, 4041)).lo, 0);
check('one value alone has an axis too, about a hundredth of it to each side; also nought', [seen(T.axis('sn', values(7000))), seen(T.axis('sn', values(0)))], [['MeV', 1000, ['6.95', '7', '7.05']], ['keV', 1, ['−1', '−0.5', '0', '0.5', '1']]]);
check('nothing to draw, no axis: no values, or doubted ones alone', [T.axis('sn', values(null)), T.axis('sn', [{ v: 5, lo: 5, hi: 5, doubt: { why: 'neighbours' } }]), T.axis('halflife', [])], [null, null, null]);
{
  const Y = C.YEAR_S, stable = { v: Infinity, lo: Infinity, hi: Infinity, stable: true };
  const ax = T.axis('halflife', [...values(0.02, 3e9 * Y), stable]);
  check('half-lives by powers of ten, with ticks that a reader knows by name, and a place for the stable', [ax.log, ax.unit, ax.stable, ax.ticks.map((t) => t.text)], [true, '', true, ['1 s', '1 h', '1 y', '10⁶ y']]);
  check('... never nearer to each other than there is room for', ax.ticks.slice(1).every((t, i) => Math.log10(t.v / ax.ticks[i].v) >= Math.log10(ax.hi / ax.lo) / 6), true);
  check('... none is stable: no place for it', T.axis('halflife', values(1, 100)).stable, false);
  check('... all are: an axis all the same', T.axis('halflife', [stable]), (x) => x.stable && x.lo > 0 && x.hi > x.lo && x.ticks.length >= 2);
  check('... one alone: two powers of ten about it', (() => { const x = T.axis('halflife', values(60)); return [+Math.log10(x.hi / x.lo).toFixed(3), x.ticks.map((t) => t.text)]; })(), [2, ['10 s', '1 min', '10 min']]);
  check('... from the shortest to the longest there are', T.axis('halflife', values(2e-23, 8e24 * Y)).ticks.map((t) => t.text), ['10⁻²⁴ s', '1 ps', '1 s', '10³ y', '10¹⁵ y']);
}

/* ---------------------------------------------------------------- 3 */
const load = (name) => { let got = null; new Function('KVOT_ENSDF_DATA', fs.readFileSync(path.join(ROOT, 'ensdf/data', name), 'utf8'))((id, part, p) => { got = p; }); return got; };
const REL = load('releases.js')[0].id;
const idx = C.index(load(`${REL}/summary.js`));
console.log(`\n3. The release ${REL}`);
{
  let lines = 0, drawn = 0;
  const bad = { value: [], ticks: [], outside: [], order: [], missing: [] };
  for (const way of T.WAYS) {
    const count = new Map();
    for (const n of idx.shown) { const no = T.lineOf(way, n.z, n.a); count.set(no, (count.get(no) || 0) + 1); }
    for (const [no, many] of count) {
      for (const what of T.QUANTITIES) {
        lines++;
        const points = T.along(idx, way, no, what), name = `${way} ${no} ${what}`, ax = T.axis(what, points.map((p) => p.value));
        if (points.length !== many) bad.missing.push(name);
        if (points.some((p, i) => i && p.at <= points[i - 1].at)) bad.order.push(name);
        const some = points.map((p) => p.value).filter((v) => v && !v.doubt);
        if (some.some((v) => Number.isNaN(v.v) || !(v.lo <= v.v) || !(v.hi >= v.v))) bad.value.push(name);
        if (!ax !== !some.length) bad.ticks.push(name);
        if (!ax) continue;
        drawn++;
        if (ax.ticks.length < 2 || ax.ticks.length > 9 || ax.ticks.some((t) => !(t.v >= ax.lo && t.v <= ax.hi) || !t.text || /NaN|undefined|-/.test(t.text))) bad.ticks.push(name);
        if (some.some((v) => Number.isFinite(v.v) && !(v.v >= ax.lo && v.v <= ax.hi))) bad.outside.push(name);
      }
    }
  }
  check(`every quantity along every line of the chart, ${lines} of them: each nuclide of it is there once, in order`, [lines > 6000, bad.missing, bad.order], [true, [], []]);
  check('... each value is a number within its uncertainty', bad.value, []);
  check(`... and each of the ${drawn} that have a value has an axis with two to nine ticks, on which all are`, [bad.ticks, bad.outside], [[], []]);
}
{
  /* The chart of nuclides is coloured by the same quantities, by what attach() has put at each nuclide. */
  V.attach(idx);
  const apart = [];
  for (const n of idx.shown) {
    const g = n.s[0], life = !g ? NaN : g.st ? Infinity : g.ts > 0 ? g.ts : NaN;
    for (const what of T.QUANTITIES) {
      const v = T.valueOf(idx, n.z, n.a, what), here = v && !v.doubt ? v.v : NaN, there = what === 'halflife' ? life : C.COLOUR_MODES[what].get(n);
      if (!Object.is(here + 0, there + 0)) apart.push(`${n.a}${T.symbol(n.z)} ${what}: ${here}, ${there}`);
    }
  }
  check(`each value is the one that the chart is coloured by, and none is where that has none (${idx.shown.length} nuclides)`, apart, []);
}
{
  /* As the evaluations of atomic masses of 2016 and 2020 have them, keV. */
  const near = (z, a, what, v, by) => Math.abs(T.valueOf(idx, z, a, what).v - v) < by;
  check('S(2n) of 132Sn and 134Sn, S(2p) of 208Pb, Q(EC) of 137Ba, S(n) of 236U and 239U are as the mass evaluation has them, within a few keV',
    [near(50, 132, 's2n', 12564, 10), near(50, 134, 's2n', 6031, 10), near(82, 208, 's2p', 15381, 10), near(56, 137, 'qe', -1175.63, 0.5), near(92, 236, 'sn', 6545.5, 1), near(92, 239, 'sn', 4806.38, 1)], Array(6).fill(true));
  check('the first 2⁺ levels of 208Pb, 132Sn, 152Sm and 238U, keV', [[82, 208], [50, 132], [62, 152], [92, 238]].map(([z, a]) => +T.valueOf(idx, z, a, 'e2').v.toFixed(1)), [4085.5, 4041.2, 121.8, 44.9]);
  check('the lines beside tin are cadmium, indium, antimony and tellurium, and beside N = 82 those of an even N for a first 2⁺ level', [T.beside(idx, 'isotopes', 50, 's2n').map((z) => T.tagged('isotopes', z)), T.beside(idx, 'isotones', 82, 'e2')], [['Cd', 'In', 'Sb', 'Te'], [78, 80, 84, 86]]);
}

console.log(`\n${checks - failures.length} of ${checks} checks pass`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}

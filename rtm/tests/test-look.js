#!/usr/bin/env node
/* What the charts are drawn with (rtm/js/rtm-look.js), measured: every colour of both themes stands out from what it lies
   on, any two can be told apart by the usual sight and by one with no difference between red and green, the shades, the
   scale and the inks keep to the same; one species has one colour from chart to chart; and no file of the page has a
   curve's colour of its own.

   The measure is made here from the published definitions -- WCAG 2.2's contrast, CIEDE2000, the matrices of Machado,
   Oliveira and Fernandes (2009) for the two kinds of sight without a cone -- and CIEDE2000 itself tried against the pairs
   that Sharma, Wu and Dalal (2005) published for the purpose.

       node rtm/tests/test-look.js [-v]
*/
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const L = require(path.join(root, 'rtm/js/rtm-look.js'));

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}

/* ---------------------------------------------------------------- the measure */
const linear = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const bright = (hex) => { const [r, g, b] = linear(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [bright(a), bright(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const SIGHT = {
  usual: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  'no red cones': [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  'no green cones': [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
};
const seenAs = (rgb, sight) => SIGHT[sight].map((row) => Math.max(0, Math.min(1, row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2])));
function toLab([r, g, b]) {
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = f(0.2126729 * r + 0.7151522 * g + 0.0721750 * b);
  const z = f((0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
function ciede2000([L1, a1, b1], [L2, a2, b2]) {
  const deg = Math.PI / 180;
  const mean = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(mean ** 7 / (mean ** 7 + 25 ** 7)));
  const [p1, p2] = [(1 + G) * a1, (1 + G) * a2];
  const [C1, C2] = [Math.hypot(p1, b1), Math.hypot(p2, b2)];
  const angle = (a, b) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / deg + 360) % 360);
  const [h1, h2] = [angle(p1, b1), angle(p2, b2)];
  let dh = C1 * C2 === 0 ? 0 : h2 - h1;
  if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * deg);
  const [Lm, Cm] = [(L1 + L2) / 2, (C1 + C2) / 2];
  const hm = C1 * C2 === 0 ? h1 + h2 : Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : (h1 + h2 + (h1 + h2 < 360 ? 360 : -360)) / 2;
  const T = 1 - 0.17 * Math.cos((hm - 30) * deg) + 0.24 * Math.cos(2 * hm * deg) + 0.32 * Math.cos((3 * hm + 6) * deg) - 0.2 * Math.cos((4 * hm - 63) * deg);
  const [SL, SC, SH] = [1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2), 1 + 0.045 * Cm, 1 + 0.015 * Cm * T];
  const RT = -Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * deg) * 2 * Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7));
  const [l, c, h] = [(L2 - L1) / SL, (C2 - C1) / SC, dH / SH];
  return Math.sqrt(l * l + c * c + h * h + RT * c * h);
}
const SHARMA = [
  [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425], [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
  [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0000], [[50, 0, 0], [50, -1, 2], 2.3669],
  [[50, 2.4900, -0.0010], [50, -2.4900, 0.0009], 7.1792], [[50, 2.4900, -0.0010], [50, -2.4900, 0.0011], 7.2195],
  [[50, -0.0010, 2.4900], [50, 0.0009, -2.4900], 4.8045], [[50, 2.5, 0], [73, 25, -18], 27.1492],
  [[50, 2.5, 0], [61, -5, 29], 22.8977], [[50, 2.5, 0], [56, -27, -3], 31.9030], [[50, 2.5, 0], [58, 24, 15], 19.4535],
  [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644], [[22.7233, 20.0904, -46.6940], [23.0331, 14.9730, -42.5619], 2.0373],
  [[2.0776, 0.0795, -1.1350], [0.9033, -0.0636, -0.5514], 0.9082],
];
check('CIEDE2000 as it is reckoned here gives the published differences', SHARMA.map(([a, b]) => Number(ciede2000(a, b).toFixed(4))), SHARMA.map(([, , d]) => d));

/** The least of a measure over every pair of a list, and whose it is. */
function closest(list, sight) {
  const lab = list.map((h) => toLab(seenAs(linear(h), sight)));
  let least = [Infinity];
  for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) { const d = ciede2000(lab[i], lab[j]); if (d < least[0]) least = [d, list[j], list[i]]; }
  return least;
}
const THEMES = ['light', 'dark'];
const against = (colour, theme) => Math.min(...L.GROUNDS[theme].map((g) => contrast(colour, g)));

/* ---------------------------------------------------------------- the colours */
for (const theme of THEMES) {
  const ten = L.COLOURS[theme];
  check(`${theme}: ten colours, each its own`, [ten.length, new Set(ten).size], [10, 10]);
  check(`${theme}: each stands out by 3 : 1 from everything a chart lies on`, ten.filter((c) => against(c, theme) < 3).map((c) => [c, against(c, theme)]), []);
  for (const [sight, all, four] of [['usual', 14, 20], ['no green cones', 9, 13], ['no red cones', 9, 13]]) {
    const [d, ...of] = closest(ten, sight);
    const [d4, ...of4] = closest(ten.slice(0, 4), sight);
    if (verbose) console.log(`      ${theme}, ${sight}: ${d.toFixed(1)} the least of all, ${d4.toFixed(1)} of the first four`);
    check(`${theme}, ${sight}: any two of the ten are ${all} apart, of the first four ${four}`, [d >= all || [d, ...of], d4 >= four || [d4, ...of4]], [true, true]);
  }
}
// The same number is the same colour in both: its hue is within a fifth of the circle, or it has none.
const hue = (hex) => { const [, a, b] = toLab(linear(hex)); return Math.hypot(a, b) < 6 ? null : (Math.atan2(b, a) * 180) / Math.PI; };
check('blue is blue in either theme, and so are the others', L.COLOURS.light.filter((c, k) => {
  const [h1, h2] = [hue(c), hue(L.COLOURS.dark[k])];
  if (h1 === null || h2 === null) return h1 !== h2;
  const d = Math.abs(h1 - h2) % 360;
  return Math.min(d, 360 - d) > 40;
}), []);

const css = fs.readFileSync(path.join(root, 'resources/css/kvot.css'), 'utf8');
/** A variable of the site, as its rule for a theme has it: the first `:root` is the light one. */
function ofSite(theme, name) {
  const from = theme === 'dark' ? css.indexOf('[data-theme="dark"] {') : css.indexOf(':root');
  return new RegExp(`${name}:\\s*(#[0-9a-f]{6})`).exec(css.slice(from))[1];
}
for (const theme of THEMES) {
  const { text, muted, grid, surface, page } = L.INKS[theme];
  check(`${theme}: the inks of a chart drawn for elsewhere are the site's own`, [text, muted, grid, surface, page],
    ['--text-primary', '--text-muted', '--border-color', '--bg-surface', '--bg-primary'].map((v) => ofSite(theme, v)));
  check(`${theme}: what a chart lies on is the site's`, L.GROUNDS[theme], [page, surface]);
}

/* ---------------------------------------------------------------- the lines */
check('the first ten curves are whole lines', Array.from({ length: 10 }, (_, k) => L.line(k, 'light').dash), Array(10).fill('solid'));
check('the eleventh has the first one\'s colour', L.line(10, 'light').color, L.line(0, 'light').color);
{
  const own = Array.from({ length: 40 }, (_, k) => L.line(k, 'light'));
  const kept = Array.from({ length: 40 }, (_, k) => L.line(k, 'light', true));
  const all = [...own, ...kept].map((l) => `${l.color} ${l.dash}`);
  check('forty curves and forty of a kept run are eighty different lines', new Set(all).size, 80);
  check('a kept run has its curve\'s colour', kept.filter((l, k) => l.color !== own[k].color), []);
  check('no curve of the run on show has a dash that marks a kept run', own.filter((l) => kept.some((x) => x.dash === l.dash)), []);
}
check('what was measured of the eleventh is not marked as that of the first', new Set([0, 10, 20, 30].map(L.symbol)).size, 4);
for (const theme of THEMES) {
  const bars = Array.from({ length: 20 }, (_, k) => L.fill(k, theme));
  check(`${theme}: twenty bars have twenty colours, the first ten those of the curves`, [new Set(bars).size, bars.slice(0, 10)], [20, L.COLOURS[theme]]);
}
for (const theme of THEMES) {
  const fields = Array.from({ length: 20 }, (_, k) => L.field(k, theme));
  const ink = Math.min(...fields.map((f) => contrast(f, L.INKS[theme].text)));
  const [d, ...of] = closest(fields.slice(0, 10), 'usual');
  if (verbose) console.log(`      ${theme}: a name on a field ${ink.toFixed(1)} : 1 at the least, two fields ${d.toFixed(1)} apart`);
  check(`${theme}: a name can be read on every field of a map, by 4 : 1 with nothing laid under it`, ink >= 4 || ink, true);
  check(`${theme}: any two of ten fields are 9 apart`, d >= 9 || [d, ...of], true);
}
check('a tint lets through what is under it', L.tint('#196ea8', 0.18), 'rgba(25,110,168,0.18)');

/* ---------------------------------------------------------------- shades and scales */
const lightness = (hex) => toLab(linear(hex))[0];
for (const theme of THEMES) {
  const faint = [];
  const near = [];
  for (const c of L.COLOURS[theme]) {
    for (let n = 2; n <= 6; n++) {
      const s = L.shades(c, n, theme);
      faint.push(...s.filter((x) => against(x, theme) < 3).map((x) => [c, x, against(x, theme)]));
      for (let j = 1; j < n; j++) if ((lightness(s[j]) - lightness(s[j - 1])) * (theme === 'dark' ? 1 : -1) < 5) near.push([c, s[j - 1], s[j]]);
    }
  }
  check(`${theme}: every shade of every colour, two to six of them, stands out by 3 : 1`, faint, []);
  check(`${theme}: each further from the ground than the one before, by 5 of lightness at the least`, near, []);
  check(`${theme}: one place has the colour itself`, L.shades(L.COLOURS[theme][2], 1, theme), [L.COLOURS[theme][2]]);

  const ramp = L.ramp(theme);
  check(`${theme}: the scale goes from 0 to 1, and every colour of it stands out by 3 : 1`,
    [ramp[0][0], ramp[ramp.length - 1][0], ramp.filter(([, c]) => against(c, theme) < 3)], [0, 1, []]);
  const steps = Array.from({ length: 21 }, (_, i) => lightness(L.along(i / 20, theme)));
  check(`${theme}: it goes one way, from near the ground to far from it, 40 of lightness in all`,
    [steps.slice(1).every((v, i) => (v - steps[i]) * (theme === 'dark' ? 1 : -1) > 0), Math.abs(steps[20] - steps[0]) > 40], [true, true]);
  for (const scale of ['YlOrRd', 'Viridis', 'Cividis', 'Greys']) {
    const zones = L.zones(5, scale, theme).map(lightness);
    check(`${theme}: five zones on ${scale}, the first nearest the page, in equal steps`,
      zones.slice(1).every((v, i) => (v - zones[i]) * (theme === 'dark' ? 1 : -1) > 6), true);
  }
}

/* ---------------------------------------------------------------- one species, one colour */
/** The charts of a visit one after another, each [ticked, names]: the number of every name on each of them, as [name, number] pairs. */
function visit(...charts) {
  let homes = [];
  return charts.map(([ticked, names]) => {
    const got = L.share(homes, ticked, names);
    homes = got.homes;
    return names.map((nm) => [nm, got.of.get(nm)]);
  });
}
const time = (...ticked) => [ticked, ticked];
check('what is ticked first is blue, then orange, green', visit(time('Ca+2', 'Cl-', 'H+'))[0], [['Ca+2', 0], ['Cl-', 1], ['H+', 2]]);
{
  const [, less, more, again] = visit(time('Ca+2', 'Cl-', 'H+'), time('Cl-', 'H+'), time('Cl-', 'H+', 'K+'), time('Ca+2', 'Cl-', 'H+', 'K+'));
  check('one unticked, the others keep their colours', less, [['Cl-', 1], ['H+', 2]]);
  check('a new one is given a colour nobody has had', more[2], ['K+', 3]);
  check('and the first, ticked again, has its own', again, [['Ca+2', 0], ['Cl-', 1], ['H+', 2], ['K+', 3]]);
}
{
  const ticked = ['Ca+2', 'HCO3-'];
  const [, comp, dist, diagram] = visit(time(...ticked), [ticked, ['CaHCO3+', 'Ca+2', 'Calcite']], [ticked, ['Ca+2', 'HCO3-']], [ticked, ['Calcite', 'CaOH+', 'Ca+2']]);
  check('on another chart a ticked species has its colour, and the others none of the ticked ones\'', comp, [['CaHCO3+', 2], ['Ca+2', 0], ['Calcite', 3]]);
  check('where all of them are ticked it is as Against time has it', dist, [['Ca+2', 0], ['HCO3-', 1]]);
  check('and on a third a thing seen on the second keeps the one it had there', diagram, [['Calcite', 3], ['CaOH+', 4], ['Ca+2', 0]]);
}
{
  const [, , late] = visit(time('a'), [['a'], ['b', 'c']], time('a', 'c', 'd'));
  check('ticked after it was seen on another tab, a species keeps the colour it had there', late, [['a', 0], ['c', 2], ['d', 3]]);
}
{
  const ten = 'abcdefghij'.split('');
  const twelve = [...ten, 'k', 'l'];
  const [all, fewer] = visit(time(...twelve), time(...twelve.slice(1)));
  check('twelve ticked: ten colours, then the first two again as numbers 10 and 11', all.map(([, k]) => k), [0, 1, 2, 3, 4, 5, 6, 8, 9, 7, 10, 11]);
  check('one of the ten unticked, the eleventh has its place and no dash', [fewer.find(([nm]) => nm === 'k')[1], fewer.find(([nm]) => nm === 'l')[1]], [0, 10]);
  const big = visit([ten.slice(0, 5), twelve.slice(3)])[0];
  check('more things than colours are left: each still has its own', new Set(big.map(([, k]) => k)).size, big.length);
  check('none past the ten while one of the ten is not on the chart', big.every(([, k]) => k < 10), true);
}
{
  // Two charts of eight things each, turn about, five species ticked: whatever is lent or let go, a chart drawn twice is the same.
  const ticked = 'pqrst'.split('');
  const A = [ticked, ['p', ...'ABCDEFG'.split('')]];
  const B = [ticked, ['q', ...'HIJKLMN'.split('')]];
  const [a1, a2, b1, b2, a3] = visit(A, A, B, B, A);
  check('a chart drawn again has the colours it had', [a1, b1], [a2, b2]);
  check('no two things on it have the same', [a1, b1, a3].map((c) => new Set(c.map(([, k]) => k)).size), [8, 8, 8]);
  check('the ticked one on it has its own', [a3[0], b1[0]], [['p', 0], ['q', 1]]);
}
{
  // A number that means something else on a chart is given to none of its names; a ticked species has its own all the same.
  const got = L.share([], ['a'], 'abcdefghijk'.split(''), [L.ROLES.rest]).of;
  check('a colour spared for something else is given to nothing on the chart', [...got.values()].includes(L.ROLES.rest), false);
  check('the names that find none left have those past ten', [got.get('a'), got.get('j'), got.get('k')], [0, 10, 11]);
  const grey = 'abcdefghij'.split('');
  check('but one ticked keeps the colour it is known by', L.share([], grey, ['j'], [L.ROLES.rest]).of.get('j'), L.ROLES.rest);
}
check('a name twice in a list is one thing', L.share([], ['a', 'a'], ['a', 'b', 'b']).homes, [['a', 0], ['b', 1]]);

/* ---------------------------------------------------------------- formulas */
const M = require(path.join(root, 'rtm/js/rtm-model.js'));
/** A formula in the characters of print instead of the marks a chart takes: Ca\u00b2\u207a. */
const inPrint = (name) => {
  const raised = { 0: '\u2070', 1: '\u00b9', 2: '\u00b2', 3: '\u00b3', 4: '\u2074', 5: '\u2075', 6: '\u2076', 7: '\u2077', 8: '\u2078', 9: '\u2079', '+': '\u207a', '\u2212': '\u207b' };
  const f = L.formula(name);
  return f && f.replace(/<sup>(.*?)<\/sup>/g, (_, s) => [...s].map((c) => raised[c]).join('')).replace(/<sub>(.*?)<\/sub>/g, (_, s) => [...s].map((c) => (c === '.' ? c : String.fromCharCode(0x2080 + Number(c)))).join(''));
};
const SET = { 'H+': 'H\u207a', 'Ca+2': 'Ca\u00b2\u207a', 'CO3-2': 'CO\u2083\u00b2\u207b', 'Na+1': 'Na\u207a', 'e-': 'e\u207b', H4SiO4: 'H\u2084SiO\u2084',
  'Fe(OH)2+': 'Fe(OH)\u2082\u207a', 'UO2_2(OH)2+2': '(UO\u2082)\u2082(OH)\u2082\u00b2\u207a', '(UO2)2(OH)2+2': '(UO\u2082)\u2082(OH)\u2082\u00b2\u207a', CO2_2: '(CO\u2082)\u2082',
  'CaSO4:2H2O': 'CaSO\u2084\u00b72H\u2082O', 'Ra226+2': '\u00b2\u00b2\u2076Ra\u00b2\u207a', C14: '\u00b9\u2074C', 'CO2(g)': 'CO\u2082(g)', 'Fe(OH)3(am)': 'Fe(OH)\u2083(am)', C10H8: 'C\u2081\u2080H\u2088',
  'X-': 'X\u207b', CaX2: 'CaX\u2082', 'Ca0.5X': 'Ca\u2080.\u2085X', 'Hfo_wOH2+': 'Hfo_wOH\u2082\u207a' };
check('formulas as print has them', Object.fromEntries(Object.keys(SET).map((nm) => [nm, inPrint(nm)])), SET);
check('no formula, or nothing in it to set: as it stands',
  ['Calcite', 'Tracer1', 'Tracer-', 'HO2r', 'UVO2s+', 'A2', 'X2', 'A-2', 'Zone_a2', 'FeS_ppt', 'CaCO3_aq', '(Ca', 'Ca)', 'NaX', 'C', 'ox2', '', 'pH', 'Ca++', 'CO2 at'].filter((nm) => L.formula(nm) !== null), []);
check('a name that only looks like a formula, its mass number or a number after a dash in it: as it stands', ['U-238', 'Cs-137', 'U238O2+2', 'C14O2', 'H2O18'].filter((nm) => L.formula(nm) !== null), []);
{
  // The rule is the model's own: set, a name has the atoms and the charge the model counts, over every species of every example.
  const { RTM_EXAMPLES } = require(path.join(root, 'rtm/js/rtm-examples.js'));
  const names = [...new Set(RTM_EXAMPLES.flatMap((e) => M.compile(e.text).speciesNames))];
  const off = [];
  let set = 0;
  for (const nm of names) {
    const f = L.formula(nm);
    if (!f) continue;
    set += 1;
    const [, sign] = /<sup>(\d*[+\u2212])<\/sup>(?:\([a-z]+\))?$/.exec(f) || [, ''];
    const z = sign ? (sign.endsWith('+') ? 1 : -1) * Number(sign.slice(0, -1) || 1) : 0;
    const plain = f.replace(/<sup>(\d+)<\/sup>([A-Z][a-z]?)/, '$2').replace(/<sup>.*?<\/sup>/g, '').replace(/<\/?sub>/g, '').replace(/\u00b7/g, ':');
    const was = nm === 'e-' ? null : M.elementsOf(nm);
    const now = nm === 'e-' ? null : M.elementsOf(plain);
    if (z !== M.chargeOf(nm) || JSON.stringify(was && [...was]) !== JSON.stringify(now && [...now])) off.push([nm, f]);
  }
  check(`the atoms and the charge that the model counts, of all ${names.length} species of the examples`, [off, set > 60], [[], true]);
}
{
  const T = L.typesetter(['H+', 'Ca+2', 'CO3-2', 'NO3-', 'NO2-', 'CO2', 'CO2(g)', 'O2', 'CaSO4', 'C', 'H2O']);
  const said = (t) => T(t).replace(/<\/?su[bp]>/g, '|');
  check('a name is set wherever it stands by itself in a text', ['Ca+2 at 0.0025 m, measured', 'NO3-/NO2-', 'log a(H+)', 'SI(CaSO4)', 'CO2 CO2 CO2', 'H+ + CO3-2 <=> X', 'CO2(g) (atm)', 'CaSO4.', '3 H2O'].map(said),
    ['Ca|2+| at 0.0025 m, measured', 'NO|3||\u2212|/NO|2||\u2212|', 'log a(H|+|)', 'SI(CaSO|4|)', 'CO|2| CO|2| CO|2|', 'H|+| + CO|3||2\u2212| <=> X', 'CO|2|(g) (atm)', 'CaSO|4|.', '3 H|2|O']);
  const alone = ['C, dissolved', 'O2-2', 'O2-', 'HCO2', 'CO2_2', 'CaSO4:2H2O', 'O2.5', 'xH+', 'H+2', 'CO2(aq)', 'time (d)'];
  check('and left alone where it is part of another name or of a word', alone.map(T), alone);
  check('without names there is nothing to set', L.typesetter(['A', 'B'])('A at 1 m'), 'A at 1 m');
}
{
  // A whole chart: every word of it that is shown, and nothing else of it.
  const x = Float64Array.of(1, 2);
  const chart = {
    data: [
      { type: 'scatter', name: 'Ca+2', x, y: [3, null], text: ['CO3-2 here', 'there'], hovertemplate: 'Ca+2 %{y}<extra></extra>',
        marker: { size: 7, colorbar: { title: { text: 'Ca+2', side: 'right' }, ticktext: ['Ca+2', 'none'] } } },
      { type: 'bar', x: ['Ca+2', 'Calcite'], y: [1, 2], xaxis: 'x2', customdata: [['Ca+2', 1]] },
      { type: 'sankey', node: { label: ['CO3-2', 'Calcite'], pad: 9 }, link: { value: [1], customdata: ['Ca+2 to Calcite'] } },
    ],
    layout: { title: { text: 'Ca+2' }, xaxis: { title: { text: 'time (d)' } }, xaxis2: { type: 'category' }, showlegend: true,
      yaxis: { title: { text: 'Ca+2 concentration (mol/kgw)', font: { size: 11 } } },
      scene: { zaxis: { title: { text: 'Ca+2' }, type: 'log' } }, annotations: [{ text: 'Ca+2', x: 1 }, { x: 2, showarrow: true }] },
  };
  const before = JSON.stringify(chart);
  const T = L.typesetter(['Ca+2', 'CO3-2', 'Calcite']);
  const [ca, co3] = [T('Ca+2'), T('CO3-2')];
  const { data: [a, b, c], layout } = L.printed(chart, T);
  check('a chart drawn with formulas: its curves\' names, what the pointer says, its colour bar', [a.name, a.text, a.hovertemplate, a.marker.colorbar.title, a.marker.colorbar.ticktext],
    [ca, [`${co3} here`, 'there'], `${ca} %{y}<extra></extra>`, { text: ca, side: 'right' }, [ca, 'none']]);
  check('the words of a flow\'s boxes and bands', [c.node, c.link], [{ label: [co3, 'Calcite'], pad: 9 }, { value: [1], customdata: [`${ca} to Calcite`] }]);
  check('its titles and its notes', [layout.title.text, layout.xaxis.title.text, layout.yaxis.title, layout.scene.zaxis, layout.annotations],
    [ca, 'time (d)', { text: `${ca} concentration (mol/kgw)`, font: { size: 11 } }, { title: { text: ca }, type: 'log' }, [{ text: ca, x: 1 }, { x: 2, showarrow: true }]]);
  check('names along an axis stay what they are known by, and are shown set', [b.x, layout.xaxis2, 'labelalias' in layout.xaxis], [['Ca+2', 'Calcite'], { type: 'category', labelalias: { 'Ca+2': ca } }, false]);
  check('its numbers are the very ones given, and the chart given is as it was', [a.x === x, a.marker.size, layout.showlegend, JSON.stringify(chart) === before], [true, 7, true, true]);
}

/* ---------------------------------------------------------------- numbers */
check('a pH, a pe, an SI has two decimals, and nought no sign', [7, -0.001, -1.234, 3.0304].map((v) => L.inLogs(v)), ['7.00', '0.00', '-1.23', '3.03']);
check('thousands have a comma in any language', [999, 1234567].map(L.count), ['999', '1,234,567']);
check('a ratio of two things has three figures, and is written out however large it is', [0, 0.012345, 1, 12.345, 999.6, 1110, 123456.7, -11.1].map(L.three),
  ['0', '0.0123', '1.00', '12.3', '1,000', '1,110', '123,000', '-11.1']);
check('a share is in per cent, one of thousands and one next to nothing too', [0, 1, 0.123456, 11.1, 1234.5, 1e-5, 1e-7, -0.5].map(L.percent),
  ['0 %', '100 %', '12.3 %', '1,110 %', '123,000 %', '0.00100 %', 'under 0.001 %', '-50.0 %']);

/* ---------------------------------------------------------------- where a log axis begins */
{
  const of = (...curves) => L.footOf(curves.map(([hi, pos]) => ({ hi, pos })));
  check('a log axis reaches the least drawn, as long as that is within twelve powers of ten of its own curve\'s highest', [of([1e-3, 1e-14]), of([2.5e-4, 4e-16]), of()], [null, null, null]);
  check('  a curve that goes on down is followed so far', [of([2.5e-4, 1e-56]), of([1, 1e-3], [3e-2, 1e-144])], [-16, -14]);
  check('  one that lies low all through is seen where it lies, and the others with it', [of([1e-3, 1e-5], [1e-40, 1e-45]), of([1e-3, 1e-90], [1e-40, 1e-45])], [null, -45]);
  check('  and one with nothing above nought asks for nothing', [of([0, Infinity], [1e-3, 1e-30]), of([-1, Infinity])], [-15, null]);
}

/* ---------------------------------------------------------------- and nowhere else */
{
  // A chart's file may hold a colour that is none of a curve: what a map's own scale is made of, or the ink of a small picture.
  const drawing = ['charts', 'composition', 'diagrams', 'sweeps', 'fit', 'uncertainty', 'phreeqc', 'batch', 'export'];
  const MAY = { export: ['#8b8f98'] };
  const own = drawing.flatMap((f) => (fs.readFileSync(path.join(root, `rtm/js/rtm-ui-${f}.js`), 'utf8').match(/'(#[0-9a-fA-F]{6}|rgba?\([\d., ]+\))'/g) || [])
    .map((c) => c.slice(1, -1)).filter((c) => c !== 'rgba(0,0,0,0)' && !(MAY[f] || []).includes(c)).map((c) => `${f}: ${c}`));
  check('no file of the page writes a colour of its charts itself', own, []);
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) { console.log(failures.map((f) => `  ${f}`).join('\n')); process.exitCode = 1; }

/* rdc.html's model (rdc/js/rdc.js) and the ICRP 107 data built into
   the page, in Node.

     node resources/tests/site/test-rdc-data.js

   rdc.js is run as the page runs it, a classic script after rndecaydata.js and
   rndatatree.js, in a context of its own, with ensdf-core.js's exponential.

   - the data: every radionuclide of the element list (rndatatree.js) once,
     each with a record (rndecaydata.js) whose half-life, energies and
     branches are numbers in range, whose daughters have records too, and
     whose branches add up to no more than one but for rounding in the file;
   - the decay: a nuclide and chains of two and three against their exact
     solutions, a chain across thirty powers of ten in half-life, the atoms of
     every chain counted, shares that add up to a little over one scaled back,
     equilibrium with the start, the units of time and the time scale a chain
     opens with, moles and grams per becquerel, the quantities the chart and
     the table show, a log axis's points, and the CSV files and the sheets of
     the workbook;
   - the chain drawn: U-238's circles and arrows, the text on an arrow, and
     the cells of the periodic table in an element's box;
   - the numbers and the times typed into the page's fields, and the numbers,
     the spans of time and the shares it writes.

   Exit status 0 when every check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..', '..');
const RE = require(path.join(ROOT, 'rdc/js/rdc-ensdf.js'));
const page = vm.createContext({ console, RE });
page.ENSDF_CORE = require(path.join(ROOT, 'ensdf/js/ensdf-core.js'));
for (const file of ['resources/js/rndecaydata.js', 'resources/js/rndatatree.js', 'rdc/js/rdc.js']) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), page, { filename: path.basename(file) });
}
const P = (expr) => vm.runInContext(expr, page);

let pass = 0, fail = 0;
function check(label, got, want) {
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log(`ok    ${label}`); } else { fail++; console.log(`FAIL  ${label}\n      got ${JSON.stringify(got)}${typeof want === 'function' ? '' : `\n      want ${JSON.stringify(want)}`}`); }
}
const near = (want, rel) => (got) => Number.isFinite(got) && Math.abs(got - want) <= rel * Math.max(1, Math.abs(want));

// ── The data ─────────────────────────────────────────────────────────────────
const names = P('collectRadionuclideNames(datatree)');
check('the element list has 1,252 radionuclides, as the page says', names.length, 1252);
check('... each once', names.filter((n, i) => names.indexOf(n) !== i), []);
check('... each with a record in rndecaydata.js', names.filter((n) => !P(`icrpRn(${JSON.stringify(n)})`)), []);

const problems = [], rounded = [], incomplete = [];
for (const name of names) {
  const rn = P(`icrpRn(${JSON.stringify(name)})`);
  if (rn.Halflife !== 'Stable' && !(Number(rn.Halflife_y) > 0)) problems.push(`${name}: half-life ${rn.Halflife_y}`);
  for (const field of ['Alpha_energy', 'Electron_energy', 'Photon_energy']) {
    if (rn[field] !== undefined && !(Number(rn[field]) >= 0)) problems.push(`${name}: ${field} ${rn[field]}`);
  }
  let total = 0;
  for (const branch of rn.Progenies || []) {
    const share = Number(branch.br);
    if (!(share >= 0 && share <= 1)) problems.push(`${name}: share ${branch.br} to ${branch.name}`);
    else total += share;
    if (branch.name !== 'SF' && !P(`icrpRn(${JSON.stringify(branch.name)})`)) problems.push(`${name}: no record of its daughter ${branch.name}`);
  }
  if (total > 1.001) problems.push(`${name}: shares add up to ${total}`);
  else if (total > 1 + 1e-6) rounded.push(name);
  else if (total > 0 && total < 0.999) incomplete.push(name);
}
check('every half-life, energy and share is a number in range, every daughter has a record, and no shares add up to more than 1.001', problems, []);
console.log(`      (${rounded.length} add up to a little over one, which the chart scales back; ${incomplete.length} to under 0.999)`);

check('a radionuclide decays; a stable nuclide, and one with no half-life, do not',
  P(`[decays(icrpRn('Cs-137')), decays({ Halflife: 'Stable', Halflife_y: 1 }), decays({ Halflife: '1 y', Halflife_y: 0 })]`), [true, false, false]);
const source = P('searchSource(datatree)');
check('the search offers every radionuclide under its element, then the elements',
  [source.length, source[0], source[source.length - 1]],
  [names.length + 118, { label: 'H-3', category: 'Hydrogen' }, { label: 'Oganesson', category: 'Element' }]);

/* The external coefficients are Federal Guidance Report 15's as EPA revised it
   in July 2025: the adult's of its Table 4-5, here for a few that the first
   edition had otherwise, some of them a hundred thousand times as great. */
const FGR15 = { 'H-3': 2.49e-28, 'C-14': 5.04e-23, 'Ni-63': null, 'Tc-99': 5.33e-22, 'Sr-90': 3.22e-21, 'Y-90': 2.09e-19, 'K-40': 5.15e-18, 'Co-60': 7.96e-17,
  'Cs-137': 4.39e-21, 'Ba-137m': 1.73e-17, 'U-238': 8.22e-22, 'Fm-257': 3.2e-18 };
check('the external dose coefficients are those of Federal Guidance Report 15 as revised in July 2025',
  Object.keys(FGR15).filter((n) => FGR15[n] !== null && P(`icrpRn('${n}').DCC_ext`) !== FGR15[n]).map((n) => [n, P(`icrpRn('${n}').DCC_ext`)]), []);
check('... 1,228 nuclides have one, the 24 others none: nothing they give off gets out of the soil', names.filter((n) => !(P(`icrpRn(${JSON.stringify(n)}).DCC_ext`) > 0)).sort(),
  ['Ar-37', 'At-219', 'Ca-41', 'Dy-154', 'Gd-148', 'Gd-150', 'Gd-152', 'Hf-174', 'Ho-163', 'Mn-53', 'Nd-144', 'Os-186', 'Po-212', 'Pr-142m', 'Pt-190', 'Re-187',
    'Rn-215', 'Rn-216', 'Rn-217', 'Sm-146', 'Sm-147', 'Sm-148', 'U-235m', 'V-49']);

// ── Spontaneous fission ──────────────────────────────────────────────────────
{
  /* ICRP 107's own radiations of each nuclide (dose_coefficients/data), energy
     and yield: ff the fission fragments', n the neutrons'. */
  const dir = path.join(ROOT, 'dose_coefficients/data/icrp103/decay');
  const split = names.filter((n) => (P(`icrpRn(${JSON.stringify(n)}).Progenies`) || []).some((p) => p.name === 'SF'));
  check('28 nuclides of ICRP 107 split by themselves', split.length, 28);
  if (fs.existsSync(dir)) {
    const off = split.filter((n) => {
      const r = JSON.parse(fs.readFileSync(path.join(dir, `${n.split('-')[0]}.json`), 'utf8'))[n].r;
      const want = [...r.ff, ...r.n].reduce((sum, [mev, yes]) => sum + mev * yes, 0);
      return Math.abs(P(`fissionEnergy(icrpRn('${n}'))`) / want - 1) > 2e-3;
    });
    check('... and what their fragments and neutrons carry is ICRP 107\'s own, to two in a thousand', off, []);
  } else console.log('skip  ... against ICRP 107\'s own radiations: dose_coefficients/data is not here');
  check('the decay heat counts it: 40 W from a gram of Cf-252, and eight times the rest from Cf-254',
    P(`['Cf-252', 'Cf-254'].map((n) => icrpRn(n)).map((r) => [quantityFactor(r, 'Heat') / quantityFactor(r, 'Mass'), energyPerDecay(r) / (r.Alpha_energy + r.Electron_energy + r.Photon_energy)])`),
    ([a, b]) => Math.abs(a[0] - 40.7) < 0.1 && Math.abs(a[1] - 1.905) < 0.005 && Math.abs(b[1] - 8.288) < 0.01);
  check('... and is as it was where nothing splits', P(`[energyPerDecay(icrpRn('Ra-226')), fissionEnergy(icrpRn('Ra-226'))]`),
    ([e, f]) => f === 0 && e === P(`(({ Alpha_energy: a, Electron_energy: b, Photon_energy: c }) => a + b + c)(icrpRn('Ra-226'))`));
}

// ── The decay ────────────────────────────────────────────────────────────────
const LN2 = Math.log(2);
/* A chain's activities (Bq) and moles at some times, in the order of its records. */
function run(records, start, times) {
  page.__args = { records, start, times };
  return P(`(() => { const a = __args, by = new Map(a.records.map((r) => [r.name, r]));
    const s = decaySystem(a.records.map((r) => r.name), (n) => by.get(n));
    const y0 = s.names.map((n) => a.start[a.records.findIndex((r) => r.name === n)]);
    const out = decayOver(s, y0, a.times), at = a.records.map((r) => s.at.get(r.name));
    return { A: out.A.map((row) => at.map((i) => row[i])), mol: out.mol.map((row) => at.map((i) => row[i])) }; })()`);
}
const solve = (records, y0, tEnd) => run(records, y0, [tEnd]).A[0];
check('one nuclide: half of its activity is left after a half-life',
  solve([{ name: 'P', Halflife_y: 10, Progenies: [] }], [100], 10)[0], near(50, 1e-13));
{
  const lp = LN2 / 2, ld = LN2 / 8, t = 5;
  const bateman = 100 * ld / (ld - lp) * (Math.exp(-lp * t) - Math.exp(-ld * t));
  const [p, d] = solve([{ name: 'P', Halflife_y: 2, Progenies: [{ name: 'D', br: 1 }] }, { name: 'D', Halflife_y: 8, Progenies: [] }], [100, 0], t);
  check('a chain of two: the parent as e^-λt, the daughter by Bateman\'s equation', [p, d], ([gp, gd]) => near(100 * Math.exp(-lp * t), 1e-12)(gp) && near(bateman, 1e-12)(gd));
  check('... 15.7214 Bq of the daughter', bateman, near(15.721436067628932, 1e-12));
  /* The two at one half-life: λ²t e^-λt, where Bateman's equation divides by nothing. */
  const same = solve([{ name: 'P', Halflife_y: 2, Progenies: [{ name: 'D', br: 1 }] }, { name: 'D', Halflife_y: 2, Progenies: [] }], [100, 0], t);
  check('... and with one half-life for both', same[1], near(100 * lp * t * Math.exp(-lp * t), 1e-12));
}
{
  /* Three, the last fed by both ways: 40 % straight, 60 % through D. */
  const l = [LN2 / 3, LN2 / 0.7, LN2 / 11], t = 4, s = [250, 30, 0];
  const e = l.map((x) => Math.exp(-x * t));
  const feed = (from, to) => (e[from] - e[to]) / (l[to] - l[from]);
  const three = (from, mid, to) => e[from] / ((l[mid] - l[from]) * (l[to] - l[from])) + e[mid] / ((l[from] - l[mid]) * (l[to] - l[mid])) + e[to] / ((l[from] - l[to]) * (l[mid] - l[to]));
  const n = [s[0] / l[0], s[1] / l[1]];
  const want = [s[0] * e[0], l[1] * (n[1] * e[1] + 0.6 * n[0] * l[0] * feed(0, 1)),
    l[2] * (0.4 * n[0] * l[0] * feed(0, 2) + n[1] * l[1] * feed(1, 2) + 0.6 * n[0] * l[0] * l[1] * three(0, 1, 2))];
  const chain = [{ name: 'E', Halflife_y: 11, Progenies: [{ name: 'F', br: 1 }] }, { name: 'D', Halflife_y: 0.7, Progenies: [{ name: 'E', br: 1 }] },
    { name: 'P', Halflife_y: 3, Progenies: [{ name: 'E', br: 0.4 }, { name: 'D', br: 0.6 }] }, { name: 'F', Halflife: 'Stable', Halflife_y: 0, Progenies: [] }];
  const got = run(chain, [0, s[1], s[0], 0], [t]);
  check('three members, the third fed two ways, listed in any order: against the exact solution', [got.A[0][2], got.A[0][1], got.A[0][0]],
    (g) => g.every((v, i) => Math.abs(v / want[i] - 1) < 1e-12));
  const atoms = (n[0] + n[1]) * 86400 * Y0() / P('AVOGADRO');
  check('... and every atom of it is somewhere, the stable end\'s too', got.mol[0].reduce((x, y) => x + y, 0) / atoms, near(1, 1e-13));
  check('... which itself has no activity', got.A[0][3], 0);
}
function Y0() { return P('YEAR_DAYS'); }
{
  const [, d] = solve([{ name: 'P', Halflife_y: 1000, Progenies: [{ name: 'D', br: 1 }] }, { name: 'D', Halflife_y: 1, Progenies: [] }], [100, 0], 20);
  check('a short-lived daughter grows into equilibrium with its parent', d, near(100 * Math.exp(-LN2 / 1000 * 20) * (LN2 / 1) / (LN2 / 1 - LN2 / 1000) * (1 - Math.exp(-(LN2 - LN2 / 1000) * 20)), 1e-12));
}
{
  /* From 4.5 billion years to a fifth of a millisecond, and a parent long gone:
     its tail is right in its own digits. */
  const second = 1 / 86400 / Y0(), life = [4.468e9, 1, 1.64e-4 * second];
  const chain = [{ name: 'P', Halflife_y: life[0], Progenies: [{ name: 'D', br: 1 }] }, { name: 'D', Halflife_y: life[1], Progenies: [{ name: 'E', br: 1 }] },
    { name: 'E', Halflife_y: life[2], Progenies: [] }];
  const old = run(chain, [1, 0, 0], [1000]).A[0];
  check('half-lives from 4.5 By to 0.16 ms in one chain: the daughters at the start\'s activity after 1,000 years', old, (g) => g.every((v) => Math.abs(v - 1) < 1e-6 && Math.abs(v / g[0] - 1) < 3e-10));
  /* One time asked for, far on: the solver takes its own steps to it. */
  const gone = [{ name: 'P', Halflife_y: 1, Progenies: [{ name: 'D', br: 1 }] }, { name: 'D', Halflife_y: 1e-3, Progenies: [{ name: 'E', br: 1 }] },
    { name: 'E', Halflife_y: 1e4, Progenies: [] }];
  const tail = (h) => { const [p, d] = run(gone, [1, 0, 0], [h]).A[0]; return [p * Math.pow(2, h), d * Math.pow(2, h) * (1 - 1e-3)]; };
  check('... after 200 half-lives the parent, and a daughter in equilibrium with it, have 2⁻²⁰⁰ of what they had, to ten digits', tail(200), (v) => v.every(near(1, 1e-10)));
  check('... after 1,000 too, however far apart the times asked for', tail(1000).concat(run(gone, [1, 0, 0], [3, 1000]).A[1][0] * Math.pow(2, 1000)), (v) => v.every(near(1, 1e-10)));
  check('... and after 100,000 nothing, and nothing less than that', run(gone, [1, 0, 0], [1e5]).A[0].slice(0, 2), [0, 0]);
}
{
  page.__records = [
    { name: 'P', Halflife_y: 1, Progenies: [{ name: 'A', br: 0.7000035 }, { name: 'B', br: 0.3000015 }] },
    { name: 'A', Halflife_y: 2, Progenies: [] }, { name: 'B', Halflife_y: 4, Progenies: [] },
    { name: 'Q', Halflife_y: 1, Progenies: [{ name: 'A', br: 0.7 }, { name: 'B', br: 0.302 }] }];
  const s = P(`(() => { const by = new Map(__records.map((r) => [r.name, r])); const s = decaySystem(__records.map((r) => r.name), (n) => by.get(n));
    const share = (to, from) => { const row = s.rows[s.at.get(to)].find((x) => x[0] === s.at.get(from)); return row ? row[1] : 0; };
    return { ab: [share('A', 'P'), share('B', 'P')], q: [share('A', 'Q'), share('B', 'Q')], lambda: ['P', 'A', 'B'].map((n) => s.lambda[s.at.get(n)]), order: s.names }; })()`);
  check('shares of a parent that add up to a little over one are scaled back to one', s.ab, ([a, b]) => near(0.7, 1e-12)(a) && near(0.3, 1e-12)(b) && Math.abs(a + b - 1) < 1e-12);
  check('... and those over 1.001 are left as they are', s.q, ([a, b]) => near(0.7, 1e-12)(a) && near(0.302, 1e-12)(b));
  check('a member loses its own atoms at its decay constant', s.lambda, [LN2, LN2 / 2, LN2 / 4]);
  check('... and stands after everything that feeds it', s.order.indexOf('A') > s.order.indexOf('Q') && s.order.indexOf('B') > s.order.indexOf('P'), true);
}
{
  /* Every chain of the file, a becquerel of its start, at a tenth of its
     half-life, at one and at a hundred of them: what has gone is the share the
     file gives no daughter for, and nothing is ever less than nothing. */
  const out = P(`(() => { const bad = [], names = collectRadionuclideNames(datatree); let n = 0;
    for (const name of names) {
      const seen = new Set([name]); (function below(rec) { (rec.Progenies || []).forEach((p) => { if (p.name !== 'SF' && !seen.has(p.name)) { seen.add(p.name); below(icrpRn(p.name)); } }); })(icrpRn(name));
      const s = decaySystem([...seen], icrpRn), start = s.names.map((m) => m === name ? 1 : 0), life = icrpRn(name).Halflife_y;
      const whole = s.records.every((r, j) => !(s.lambda[j] > 0) || Math.abs(s.rows.reduce((t, row) => t + row.filter((x) => x[0] === j).reduce((u, x) => u + x[1], 0), 0) - 1) < 1e-12);
      const run = decayOver(s, start, [0, life / 10, life, life * 100]);
      const total = run.mol.map((m) => m.reduce((a, b) => a + b, 0));
      n += whole ? 1 : 0;
      run.A.forEach((A, t) => { if (A.some((v) => !(v >= 0)) || run.mol[t].some((v) => !(v >= 0))) bad.push(name + ': less than nothing'); });
      total.forEach((v, t) => { if (v > total[0] * (1 + 1e-11) || (whole && Math.abs(v / total[0] - 1) > 1e-11)) bad.push(name + ': ' + v / total[0] + ' of its atoms at time ' + t); });
      if (Math.abs(run.A[2][s.at.get(name)] - 0.5) > 1e-12) bad.push(name + ': ' + run.A[2][s.at.get(name)] + ' Bq after a half-life');
    }
    return { bad, n }; })()`);
  check('every chain: half a becquerel after a half-life, no atom lost or made in 100 of them, and none less than nothing', out.bad.slice(0, 5), []);
  console.log(`      (${out.n} of them have a daughter for every decay)`);
}
{
  const u = P(`(() => { const names = ['U-238']; for (const n of names) for (const p of icrpRn(n).Progenies || []) if (p.name !== 'SF' && !names.includes(p.name)) names.push(p.name);
    const s = decaySystem(names, icrpRn), r = equilibrium(s, 'U-238'), share = sharesReaching(s, 'U-238');
    const grown = decayTo(s, s.names.map((n) => n === 'U-238' ? 1 : 0), 1e7);
    const of = (a, n) => a[s.at.get(n)];
    return { th: of(r, 'Th-234'), pa: of(r, 'Pa-234m'), u4: of(r, 'U-234'), rn: of(r, 'Rn-222'), tl: of(r, 'Tl-210'), pb: of(r, 'Pb-206'), first: r[0],
      worst: Math.max(...s.names.map((n, i) => r[i] > 0 ? Math.abs(grown.A[i] / grown.A[0] / r[i] - 1) : 0)),
      share: [of(share, 'U-238'), of(share, 'Pa-234m'), of(share, 'Pb-206'), of(share, 'Tl-210')] }; })()`);
  check('U-238 in equilibrium: Th-234 and Rn-222 a becquerel for each of its own, and none of Pb-206',
    [u.first, u.th, u.rn, u.pb], ([f, t, r, p]) => f === 1 && Math.abs(t - 1) < 1e-6 && r > 1 && r < 1.0001 && p === 0);
  check('... Pa-234m and Tl-210 by their branches', [u.pa, u.tl], ([a, b]) => near(P(`icrpRn('Th-234').Progenies.find((p) => p.name === 'Pa-234m').br`), 1e-6)(a) && b > 1.9e-4 && b < 2.2e-4);
  check('... which is what ten million years bring it to', u.worst, (v) => v < 1e-9);
  check('... and all of its decays end in Pb-206, but for the half in a million that are fissions', u.share, ([a, b, c, d]) => a === 1 && near(1, 1e-6)(b) && b < 1
    && near(1 - c, 1e-9)(P(`icrpRn('U-238').Progenies.find((p) => p.name === 'SF').br`)) && d > 1.9e-4 && d < 2.2e-4);
  const long = P(`(() => { const by = { P: { name: 'P', Halflife_y: 1, Progenies: [{ name: 'D', br: 1 }] }, D: { name: 'D', Halflife_y: 5, Progenies: [{ name: 'E', br: 1 }] }, E: { name: 'E', Halflife_y: 0.1, Progenies: [] } };
    return Array.from(equilibrium(decaySystem(['P', 'D', 'E'], (n) => by[n]), 'P')); })()`);
  check('a daughter that outlives the start never comes into equilibrium with it, nor what that one feeds', long, [1, 0, 0]);
}

/* The units of time, to the last bit as the page has always worked them out. */
const Y = Y0();
check('the year is the tropical year of rndecaydata.js', Y, 365.242196);
check('the years in a second, a minute, an hour, a day and a year',
  P(`['second', 'minute', 'hour', 'day', 'year'].map(yearsIn)`), [1 / 60 / 60 / 24 / Y, 1 / 60 / 24 / Y, 1 / 24 / Y, 1 / Y, 1]);
check('the seconds, minutes, hours and days in a year',
  P(`['second', 'minute', 'hour', 'day', 'year'].map(perYear)`), [Y * 24 * 60 * 60, Y * 24 * 60, Y * 24, Y, 1]);
check('a unit the chart does not know counts as years', P(`[yearsIn('fortnight'), perYear('fortnight')]`), [1, 1]);
check('a chain opens on the largest unit in which its start\'s half-life is more than one',
  P(`[30 / (YEAR_DAYS * 24 * 60), 30 / (YEAR_DAYS * 24 * 60 * 60), 2 / YEAR_DAYS, 4.468e9, 1e-12].map(y => chooseDefaultTimeScale(y).unit)`),
  ['minute', 'second', 'day', 'year', 'second']);
check('... and says how many of it', P(`chooseDefaultTimeScale(0.5).value`), 0.5 * Y);

check('moles in a becquerel of a nuclide with a half-life of a year: a year of seconds over ln 2 atoms',
  P('molesPerBq({ Halflife_y: 1 }) * AVOGADRO * Math.log(2)'), near(86400 * 365.242196, 1e-12));
{
  const rec = { Halflife_y: 30, Alpha_energy: 1, Electron_energy: 0.25, Photon_energy: 0.5, DCC_ing: 1.3e-8 };
  page.__rec = rec;
  check('the quantities on the chart, for a becquerel: Bq, mol, MeV/s and a dose coefficient',
    P(`['Bq', 'Mole', 'Total_energy', 'DCC_ing'].map(u => quantityFactor(__rec, u))`), [1, P('molesPerBq(__rec)'), 1.75, 1.3e-8]);
}
{
  /* 30 g/mol, of a nuclide the file does not have the mass of. */
  page.__rec = { name: 'Xx-30', Element: 'Xx', A: 30, Halflife_y: 2, Alpha_energy: 4, Electron_energy: 1, Photon_energy: 0 };
  check('... and grams, by the mass number where no mass is known, and watts',
    P(`[quantityFactor(__rec, 'Mass') / molesPerBq(__rec), quantityFactor(__rec, 'Heat')]`), ([m, w]) => near(30, 1e-12)(m) && near(5 * 1.602176634e-13, 1e-12)(w * 1) && Math.abs(w / (5 * 1.602176634e-13) - 1) < 1e-12);
  check('a gram of Ra-226 is a curie, to its 1 % over', P(`1 / quantityFactor(icrpRn('Ra-226'), 'Mass') / 3.7e10`), near(0.988, 1e-3));
  check('an isomer weighs what its ground state does', P(`[molarMass(icrpRn('Tc-99m')), molarMass({ name: 'Tc-99m1', Element: 'Tc', A: 99 })]`), ([a, b]) => Math.abs(a - 98.906) < 0.01 && Math.abs(b - 98.906) < 0.01);
  check('a stable member is counted in moles and grams, not in becquerels, watts or sieverts',
    P(`['Mole', 'Mass', 'Bq', 'Heat', 'DCC_ing'].map((u) => quantityOf(icrpRn('Pb-206'), u, 0, 2))`), ([m, g, ...rest]) => m === 2 && Math.abs(g - 411.95) < 0.05 && rest.every((v) => v === 0));
  const v = P(`(() => { const by = { P: { name: 'P', Element: 'P', A: 1, Halflife_y: 1, Progenies: [{ name: 'D', br: 1 }] }, D: { name: 'D', Element: 'D', A: 1, Halflife: 'Stable', Halflife_y: 0 } };
    const s = decaySystem(['P', 'D'], (n) => by[n]), run = decayOver(s, [8, 0], [0, 1, 3]);
    return [valuesOver(s, run, 'Bq', ['P', 'D']), valuesOver(s, run, 'Mole', ['P', 'D']), molesPerBq(by.P)]; })()`);
  check('the chart\'s rows: a stable member only where nuclides are counted, and their sum', [v[0].rows.map((r) => r.name), v[1].rows.map((r) => r.name)], [['P'], ['P', 'D']]);
  check('... 8, 4 and 1 Bq, and the moles all there', [v[0].total, v[1].total.map((x) => x / (8 * v[2]))], ([a, b]) => [8, 4, 1].every((w, i) => near(w, 1e-13)(a[i])) && b.every((x) => near(1, 1e-13)(x)));
  const grid = P('timeGrid(1000, 601)');
  check('the times of a chart: the start, then 600 steps over six decades, ending on the horizon exactly',
    [grid.length, grid[0], grid[grid.length - 1], grid[1]], ([n, a, z, one]) => n === 602 && a === 0 && z === 1000 && Math.abs(one / 1e-3 - 1) < 1e-12);
  /* 1e-6 of 2030 times 1e6 is not 2030 to the last bit, nor is it for these others. */
  check('... exactly where the steps multiplied out miss it by the last bit too', P('[0.495, 1.98, 7.99, 2030, 4060].map((t) => timeGrid(t, CHART_POINTS)[CHART_POINTS] === t)'), [true, true, true, true, true]);
}
{
  const out = P(`prepareDataForXAxis([{ x: [0, 1, 2], y: [4, 5, 6], name: 'a' }], 'log')`);
  check('a log axis leaves out the point at no time, and the values stay with their times', out, [{ x: [1, 2], y: [5, 6], name: 'a' }]);
  check('a linear axis keeps every point', P(`prepareDataForXAxis([{ x: [0, 1], y: [4, 5] }], 'linear')`), [{ x: [0, 1], y: [4, 5] }]);
}
{
  const csv = P(`chartCsv({ source: 'ICRP 107', settings: null, quantity: 'Bq', timeunit: 'year', names: ['Sr-90', 'Y-90'],
    inventory: [1000, 0], traces: [{ x: [0, 1], y: [1000, 975.6] }, { x: [0, 1], y: [0, 975.5] }] })`);
  check('the CSV export: a byte-order mark, where the data come from, the inventories, then a row for each time',
    csv.split('\r\n'), ['\ufeffRDC export', 'Data source,ICRP 107', 'Quantity,Bq', 'Time unit,year',
      'Initial inventories (Bq),1000.00000000,0.00000000000', '', 'Time (year),Sr-90 - Bq,Y-90 - Bq',
      '0.00000000000,1000.00000000,0.00000000000', '1.00000000000,975.600000000,975.500000000']);
  check('... with ENSDF\'s chain settings, and text with a comma quoted',
    P(`chartCsv({ source: 'ENSDF 2026-01, read', settings: { branch: { text: 'All branches' }, life: { text: 'Over 1 s' } }, quantity: 'Bq', timeunit: 'day', names: [], inventory: [], traces: [] })`).split('\r\n').slice(1, 3),
    ['Data source,"ENSDF 2026-01, read"', 'Chain settings,All branches,Over 1 s']);
  const table = `{ source: 'ICRP 107', settings: null, quantity: 'Activity', startUnit: 'Bq', timeunit: 'year', times: [1, 2500000],
    rows: [{ name: 'Sr-90', life: '28.79 y', start: 1000, values: [976.2, 0] }, { name: 'Y-90', life: '64.1 h', start: 0, values: [976.4, 0] }], total: [1952.6, 0], totalStart: 1000 }`;
  check('the table: a heading for each time, a row for each member and their sum', P(`tableRows(${table})`),
    [['Nuclide', 'Half-life', 'At the start (Bq)', '1 year', '2.5e6 years'], ['Sr-90', '28.79 y', 1000, 976.2, 0], ['Y-90', '64.1 h', 0, 976.4, 0], ['Total', '', 1000, 1952.6, 0]]);
  check('... and as a CSV file', P(`tableCsv(${table})`).split('\r\n'),
    ['\ufeffRDC export', 'Data source,ICRP 107', 'Quantity,Activity', 'Time unit,year', '', 'Nuclide,Half-life,At the start (Bq),1 year,2.5e6 years',
      'Sr-90,28.79 y,1000.00000000,976.200000000,0.00000000000', 'Y-90,64.1 h,0.00000000000,976.400000000,0.00000000000', 'Total,,1000.00000000,1952.60000000,0.00000000000']);
}
{
  const sheets = P(`(() => { const names = ['Cs-137', 'Ba-137m', 'Ba-137'], s = decaySystem(names, icrpRn);
    return { names: s.names, members: memberRows(s, 'Cs-137', s.names.map((n) => n === 'Cs-137' ? 5 : 0)), branches: branchRows(s),
      chart: chartRows({ timeunit: 'year', times: [0, 1], rows: [{ name: 'Cs-137', values: [5, 4.9] }, { name: 'Ba-137m', values: [0, 4.6] }], total: [5, 9.5] }) }; })()`);
  const cs = sheets.members[1], stable = sheets.members[3];
  check('the workbook\'s nuclides: a column under each heading', sheets.members.map((r) => r.length), Array(4).fill(17));
  check('... Cs-137: its half-life in seconds, 3.2 TBq to the gram, all of the start\'s decays, 5 Bq at the start', [cs[0], cs[1], cs[2], cs[4], cs[6], cs[15], cs[16]],
    ([n, z, a, s, b, share, at]) => n === 'Cs-137' && z === 55 && a === 137 && Math.abs(s / (30.1671 * 86400 * Y) - 1) < 1e-3 && Math.abs(b / 3.2e12 - 1) < 0.01 && share === 1 && at === 5);
  check('... and Ba-137, which is stable: no half-life, energy, dose or activity, and all of the decays end there', [stable.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0), stable[15]],
    ([empty, share]) => empty.join() === '4,5,6,8,9,10,11,12,13,14,16' && near(1, 1e-5)(share));
  /* What a member's energies are known as: all of them, a part, in part estimated, or none given. */
  const energies = P(`(() => { const start = icrpRn('Cs-137'); return [{}, { energyKnown: false }, { energyEstimated: true }, { energyKnown: false, energyEstimated: true }, { energyKnown: false, Alpha_energy: 0, Electron_energy: 0, Photon_energy: 0 }]
    .map((o) => memberRows(decaySystem(['Cs-137'], () => Object.assign({}, start, o)), 'Cs-137', [0])[1].slice(8, 13)); })()`);
  check('... energies of which the data sets give only a part are there as at least so much, those estimated in part as that, and none where there is none',
    energies.map((r) => [r[1] > 0, r[4]]), [[true, null], [true, 'at least these'], [true, 'estimated in part'], [true, 'at least these'], [false, 'not known']]);
  check('... and the energy of fission beside them: 6.1 MeV a decay of Cf-252, whose share of fissions is not known for another', P(`[{}, { Fission_energy: 0, fissionKnown: false }]
      .map((o) => memberRows(decaySystem(['Cf-252'], () => Object.assign({}, icrpRn('Cf-252'), o)), 'Cf-252', [0])).map((rows) => [rows[0][11], rows[1][11], rows[1][12]])`),
    ([a, b]) => a[0] === 'Fission fragments and neutrons (MeV per decay)' && Math.abs(a[1] - 6.084) < 1e-3 && a[2] === null && b[1] === 0 && b[2] === 'at least these');
  /* A branch with no percentage carries nothing, and what is past it is reached by a share nobody knows. */
  const ways = P(`(() => { const life = { Halflife: '1 y', Halflife_y: 1, Alpha_energy: 1, Electron_energy: 0, Photon_energy: 0, Element: 'X', A: 1 };
    const by = { P: { name: 'P', Progenies: [{ name: 'Q', br: 0, counts: 0, known: false }, { name: 'R', br: 0.4, counts: 0.4, known: true }, { name: 'T', br: 0, counts: 0, known: true }] },
      Q: { name: 'Q', Progenies: [{ name: 'U', br: 1, counts: 1, known: true }] }, R: { name: 'R', Progenies: [{ name: 'U', br: 1, counts: 1, known: true }] }, T: { name: 'T', Progenies: [] }, U: { name: 'U', Progenies: [] } };
    for (const r of Object.values(by)) Object.assign(r, life);
    const s = decaySystem(['P', 'Q', 'R', 'T', 'U'], (n) => by[n]), open = sharesOpen(s, 'P'), rows = memberRows(s, 'P', s.names.map(() => 0));
    return ['P', 'Q', 'R', 'T', 'U'].map((n) => [n, open[s.at.get(n)], rows[1 + s.at.get(n)][15]]); })()`);
  check('the share of the start\'s decays that reach a member: none given past a branch with no percentage, at least what another way brings, and 0 where it is 0', ways,
    [['P', false, 1], ['Q', true, null], ['R', false, 0.4], ['T', false, 0], ['U', true, 0.4]]);
  check('the workbook\'s branches: from, how, to and how much', sheets.branches, (r) => r.length === 4 && r[0].length === 6
    && r.slice(1).map((x) => x.slice(0, 3).join(' ')).sort().join('; ') === 'Ba-137m IT Ba-137; Cs-137 \u03b2- Ba-137; Cs-137 \u03b2- Ba-137m'
    && Math.abs(r.slice(1).filter((x) => x[0] === 'Cs-137').reduce((t, x) => t + x[3], 0) - 1) < 1e-5);
  check('... a branch that is fission by that word, and a share for each of the parent\'s ways',
    P(`branchRows(decaySystem(['U-238', 'Th-234'], icrpRn)).slice(1).filter((r) => r[0] === 'U-238').map((r) => r.slice(0, 5))`),
    (r) => r.length === 2 && r.map((x) => x.slice(1, 3).join(' ')).sort().join('; ') === 'SF fission; \u03b1 Th-234' && Math.abs(r[0][3] + r[1][3] - 1) < 1e-6 && r.every((x) => x[4] === ''));
  check('... and the chart\'s values, a column for each line and their sum', sheets.chart, [['Time (years)', 'Cs-137', 'Ba-137m', 'Total'], [0, 5, 0, 5], [1, 4.9, 4.6, 9.5]]);
}

// ── The chain drawn ──────────────────────────────────────────────────────────
check('a share on an arrow: to three digits, or as a power of ten',
  P(`[0.37, 0.944, 0.012, 0.0016, 3e-6, 1.234e-5].map(formatBR)`), ['37%', '94.4%', '1.2%', '0.16%', '3.0\u00d710\u207b\u2074%', '1.2\u00d710\u207b\u00b3%']);
check('... four over 99 %, and 100 % of nothing less', P(`[0.9985, 0.9998, 0.99994, 0.99996, 1, 0.99].map(formatBR)`), ['99.85%', '99.98%', '99.99%', '100%', '100%', '99%']);
check('a share from ENSDF says what is known of it',
  P(`[branchText({ br: 0.5 }), branchText({ known: true, br: 0.5, limit: 'LE' }), branchText({ known: false, br: 0 }),
      branchText({ known: true, br: 0.2, more: true, inferred: true, via: ['A', 'B', 'C', 'D'] }), branchText({ known: true, br: 0.2, via: ['A', 'B'] })]`),
  ['50%', '\u226450%', '?', '\u226520%*\nvia A \u2026 D', '20%\nvia A, B']);
{
  const els = P(`chainElements(icrpRn('U-238'), icrpRn)`);
  const nodes = els.filter((e) => !e.data.source), edges = els.filter((e) => e.data.source);
  const ids = new Set(nodes.map((n) => n.data.id));
  check('U-238\'s chain: 22 circles and 27 arrows, as the page draws it', [nodes.length, edges.length], [22, 27]);
  check('... the start first, at the origin, numbered 0 in the first colour',
    [nodes[0].data.id, nodes[0].position, nodes[0].data.index, nodes[0].data.color], ['U-238', { x: 0, y: 0 }, 0, [31, 119, 180]]);
  check('... every arrow from one circle to another', edges.filter((e) => !ids.has(e.data.source) || !ids.has(e.data.target)), []);
  check('... the members that decay numbered in turn, each with the line its number gives',
    nodes.filter((n) => n.data.type === 1).every((n, i) => n.data.index === i
      && JSON.stringify(n.data.color) === JSON.stringify(P('COLORS')[i % 10]) && n.data.dash === P('LINES')[Math.floor(i / 10)]), true);
  check('... and Pb-206 at the end, black',
    nodes.filter((n) => n.data.type === 0).map((n) => [n.data.id, n.data.color]), [['Pb-206', [0, 0, 0]]]);
  check('... each member where its neutrons and protons put it',
    nodes.slice(1).filter((n) => n.data.type !== 2).every((n) => {
      page.__name = n.data.id;
      const at = P(`chainPosition(icrpRn(__name), { x: (238 - 92) * 100, y: 92 * 100 })`);
      return at.x === n.position.x && at.y === n.position.y;
    }), true);
}
check('an element\'s discovery: when, and by whom or where', P(`['Hydrogen', 'Iron', 'Copper', 'Arsenic', 'Nihonium'].map((n) => discoveryText(datatree.find((e) => e.text === n).a_attr))`),
  ['Discovered in 1766 by H. Cavendish.', 'Discovered before 5000 BC in the Middle East.', 'Discovered in 9000 BC in the Middle East.', 'Discovered c. 850\u2013950 by Jabir ibn Hayyan.',
    'Discovered in 2003\u20132004 by Y. Oganessian et al. (JINR in Dubna) and K. Morita et al. (RIKEN in Wako, Japan).']);
{
  /* Words run together, a blank before a comma, powers of ten written flat. */
  const slips = [];
  for (const e of P('datatree')) {
    for (const [key, value] of Object.entries(e.a_attr)) {
      const m = /\p{Lu}\p{Ll}+(?:and (?=\p{Lu})|et al\.)|\p{Lu}{3}in |[a-z]\((?!s\))|\s{2,}| [,;]|10[\u2212\u2013-]\d|\d[eE]-\d|^\s|\s$/u.exec(String(value));
      if (m) slips.push(`${e.text} ${key}: ${String(value).slice(Math.max(0, m.index - 20), m.index + 20)}`);
    }
  }
  check('... and no words run together, stray blanks or flat powers of ten in the elements\' texts', slips, []);
}
{
  const cells = P('PERIODIC_CELLS');
  const z = cells.map((c) => c[2]);
  const main = cells.filter((c) => c[1] <= 7).map((c) => c[2]);
  check('the periodic table in an element\'s box has 118 cells', cells.length, 118);
  check('... the main table holds 1-56, 72-88 and 104-118, each once and in order',
    main, Array.from({ length: 118 }, (_, i) => i + 1).filter((n) => n <= 56 || (n >= 72 && n <= 88) || n >= 104));
  check('... the actinides 89-103 in the last row', cells.filter((c) => c[1] === 9.3).map((c) => c[2]), Array.from({ length: 15 }, (_, i) => 89 + i));
  /* The row held 56-70, one short: lutetium lit no cell, barium two, and
     each lanthanide the cell of the one after it. */
  check('... the lanthanides 57-71 in the row above it', cells.filter((c) => c[1] === 8.3).map((c) => c[2]), Array.from({ length: 15 }, (_, i) => 57 + i));
  check('... so every element from 1 to 118 has a cell of its own', z.slice().sort((p, q) => p - q), Array.from({ length: 118 }, (_, i) => i + 1));
  check('... and no cell outside the 18 columns', z.length === 118 && cells.every((c) => c[0] >= 1 && c[0] <= 18), true);
}

// ── Numbers typed in ─────────────────────────────────────────────────────────
check('a number typed in: 6.21E12 and 6,21e12 alike, spaces between digits, a bare decimal point',
  P(`['6.21E12', '6,21e12', '6 210 000', '.5', '7'].map(readNumber)`), [6.21e12, 6.21e12, 6210000, 0.5, 7]);
check('... and no sign, hex, Infinity, 1e999 or empty field',
  P(`['-5', '\u22125', '+5', '0x10', 'Infinity', '1e999', '', 'abc'].map(readNumber)`).map((v) => Number.isNaN(v)), [true, true, true, true, true, true, true, true]);
check('the times typed for the table: in order, each once, a comma inside a number its decimal mark',
  P(`['1 10 100', '100; 1, 10', '0,5 2,5', '3 1 3', '1e-3', '1 000'].map(readTimes)`), [[1, 10, 100], [1, 10, 100], [0.5, 2.5], [1, 3], [0.001], [0, 1]]);
check('... and none of a list with a word in it, an empty one, or one of more than sixty',
  P(`['1 x', '', '  ', Array.from({ length: 61 }, (_, i) => i + 1).join(' '), Array.from({ length: 60 }, (_, i) => i + 1).join(' ')].map((t) => { const r = readTimes(t); return r && r.length; })`), [null, null, null, null, 60]);
check('the times the table opens with: the horizon and the four powers of ten before it', P('defaultTimes(1000000)'), [100, 1000, 10000, 100000, 1000000]);
check('a number to be read: digits, or a power of ten', P(`[0, 0.0123456, 1600, 3.66e10, 0.000999, 9999, 12345, NaN].map((v) => numberText(v, 3))`),
  ['0', '0.0123', '1600', '3.66\u00d710\u00b9\u2070', '9.99\u00d710\u207b\u2074', '1.00\u00d710\u2074', '1.23\u00d710\u2074', '\u2013']);
check('a number to be typed again', P(`[1000, 0.25, 2500000, 1e-7, 123456].map(shortNumber)`), ['1000', '0.25', '2.5e6', '1e-7', '123456']);
check('a span of time in words', P(`[0, 1 / 86400 / YEAR_DAYS, 59.99 / 86400 / YEAR_DAYS, 1.17 / 1440 / YEAR_DAYS, 8.0207 / YEAR_DAYS, 1, 30.1, 9999, 75400, 7.04e8, 4.468e9, 1.64e-4 / 86400 / YEAR_DAYS, 3e-7 / 86400 / YEAR_DAYS].map(timeText)`),
  ['0', '1 s', '1 min', '1.17 min', '8.02 d', '1 y', '30.1 y', '10 ky', '75.4 ky', '704 My', '4.47 By', '164 \u00b5s', '300 ns']);
check('a half-life without its markup, a mode without its entities', P(`[plainLife('2.01\u00d710<sup>19</sup> y'), modeText('&beta;-'), modeText('&alpha;')]`), ['2.01\u00d710\u00b9\u2079 y', '\u03b2-', '\u03b1']);
check('a colour as CSS takes it', P('rgbText(COLORS[1])'), 'rgb(255,127,14)');

console.log(`\n${pass} of ${pass + fail} checks pass`);
process.exitCode = fail ? 1 : 0;

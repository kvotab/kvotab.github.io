/* ==========================================================================
   ENSDF: AMOUNTS OVER TIME (ensdf-amounts.js, ensdf-units.js), IN NODE

   What the Inventory tab asks of a chain besides its amounts at a time:
   several nuclides at once, a list of them as it is pasted, when a value is
   reached and when it is greatest, and what an amount was on an earlier day.

       node ensdf/tests/test-amounts.js

   Reads the release on the site (ensdf/data/). The numbers it goes by are
   worked out here by hand from the half-lives of that release, with the
   formula beside each, and never with the code they judge.
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'js/ensdf-core.js'));
const U = require(path.join(ROOT, 'js/ensdf-units.js'));
const Q = require(path.join(ROOT, 'js/ensdf-amounts.js'));

let bad = 0, n = 0;
function check(name, ok, detail) {
  n++;
  if (!ok) bad++;
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${name}${!ok && detail !== undefined ? `  -- ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
}
const near = (a, b, rel) => Math.abs(a / b - 1) <= rel;

/* The newest release on the site, as the page reads it. */
const releases = fs.readdirSync(path.join(ROOT, 'data')).filter((d) => /^\d{6}$/.test(d)).sort();
const release = releases[releases.length - 1];
let summary = null;
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'data', release, 'summary.js'), 'utf8'), { KVOT_ENSDF_DATA: (id, part, v) => { summary = v; } });
const idx = C.index(summary);
console.log(`Release ${release}`);

const Y = C.YEAR_S, DAY = 86400, LN2 = Math.LN2;
const all = { minBranch: 0, minHalfLifeS: 0, minIsomerS: 0 };
const life = (z, a, k = 0) => idx.get(z, a).s[k].ts;
const lam = (z, a, k = 0) => LN2 / life(z, a, k);

/* A chain by itself, with one start and its activity in Bq (atoms where it is stable). */
function alone(z, a, k, bq, opt = all) {
  const chain = C.buildChain(idx, z, a, k, opt), sys = C.decaySystem(chain);
  const n0 = sys.members.map((nd) => (nd.key === `${z},${a},${k}` ? bq / lam(z, a, k) : 0));
  return { chain, sys, n0, i: (zz, aa, kk = 0) => sys.members.findIndex((nd) => nd.key === `${zz},${aa},${kk}`) };
}
const span = (sys) => {
  const T = [...sys.lambda].filter((l) => l > 0).map((l) => LN2 / l);
  return { shortest: Math.min(...T), longest: Math.max(...T) };
};
/* A member's activity at a time, and what follow() takes: some value at each of some times. */
const at = (m, i) => (t) => C.decayAt(m.sys, m.n0, [t]).A[0][i];
const over = (m, of) => (ts) => { const r = C.decayAt(m.sys, m.n0, ts, { fine: true }); return ts.map((t, q) => of(r, q)); };
const bqOf = (m, i) => over(m, (r, q) => r.A[q][i]);

/* --------------------------------------------------------------------------
   1. Units
   -------------------------------------------------------------------------- */
{
  const read = (text, now = 'Bq', opt) => { const r = U.amount(text, now, opt); return r.empty ? 'empty' : r.why ? 'why' : `${r.v} ${r.unit}`; };
  check('"5 kBq" is five thousand becquerel and never five', read('5 kBq') === '5 kBq', read('5 kBq'));
  check('a number alone is in the unit chosen', read('5', 'MBq') === '5 MBq' && read('1,5', 'kBq') === '1.5 kBq', [read('5', 'MBq'), read('1,5', 'kBq')]);
  check('mCi and MCi are not the same', U.factor('mCi') === 3.7e7 && read('10 mCi') === '10 mCi' && near(10 * U.factor('mCi'), 370e6, 1e-12), U.factor('mCi'));
  check('what is no amount is told', read('abc') === 'why' && read('5 kg/m3') === 'why' && read('-3 Bq') === 'why', [read('abc'), read('5 kg/m3'), read('-3 Bq')]);
  check('nothing typed is nothing', read('  ') === 'empty');
  check('what every object of the language has is no unit', ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'kconstructor'].every((w) => !U.kindOf(w) && Number.isNaN(U.factor(w)) && read(`5 ${w}`) === 'why' && read('5', w) === 'why'), ['constructor', '__proto__'].map((w) => [U.kindOf(w), U.factor(w), read(`5 ${w}`), read('5', w)]));
  check('a stable nuclide has no activity', read('5 kBq', 'mol', { stable: true }) === 'why' && read('5 g', 'mol', { stable: true }) === '5 g', read('5 kBq', 'mol', { stable: true }));
  const ra = idx.get(88, 226).s[0], g = U.atoms(1, 'g', { a: 226, ts: ra.ts });
  check('a gram of 226Ra is 0.989 Ci', near((g * LN2) / ra.ts / 3.7e10, 0.9887, 1e-3), (g * LN2) / ra.ts / 3.7e10);
  const cf = idx.get(98, 252).s[0], ug = U.atoms(1, 'ug', { a: 252, ts: cf.ts });
  check('a microgram of 252Cf is 0.536 mCi', near((ug * LN2) / cf.ts / 3.7e7, 0.536, 2e-3), (ug * LN2) / cf.ts / 3.7e7);
  check('there and back again is where one was', U.UNITS.every((k) => k.units.every((id) => near(U.fromAtoms(U.atoms(3.7, id, { a: 137, ts: 1e9 }), id, { a: 137, ts: 1e9 }), 3.7, 1e-12))));
}

/* --------------------------------------------------------------------------
   2. Times and days
   -------------------------------------------------------------------------- */
{
  const read = (text, now) => { const r = Q.readTime(text, now); return r.empty ? 'empty' : r.why ? 'why' : [r.s, r.v, r.unit]; };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  check('a number is a time in the unit chosen', same(read('30', 'y'), [30 * Y, 30, 'y']) && same(read('2,5', 'h'), [9000, 2.5, 'h']), [read('30', 'y'), read('2,5', 'h')]);
  check('a unit typed is the one that counts', same(read('2857 d', 'y'), [2857 * DAY, 2857, 'd']) && same(read('90 min', 'y'), [5400, 90, 'min']), [read('2857 d', 'y'), read('90 min', 'y')]);
  check('a unit that the menu has not is worked over', near(read('12 ms', 's')[0], 0.012, 1e-12) && read('12 ms', 's')[2] === 's' && near(read('1 week', 'd')[0] || 7 * DAY, 7 * DAY, 1e-12), [read('12 ms', 's'), read('1 week', 'd')]);
  check('what is no time is told', read('soon', 'y') === 'why' && read('-4', 'y') === 'why' && read('5 kBq', 'y') === 'why', [read('soon', 'y'), read('-4', 'y'), read('5 kBq', 'y')]);
  check('nought is a time, and nothing is none', same(read('0', 'd'), [0, 0, 'd']) && read(' ', 'd') === 'empty');
  check('a time is written in the unit it reads best in', Q.timeText(22.84 * 3600) === '22.84 h' && Q.timeText(399.7 * Y) === '399.7 y' && Q.timeText(0.0012) === '1.2 ms' && Q.timeText(0) === '0 s' && Q.timeText(4.468e9 * Y) === '4.468×10⁹ y' && Q.timeText(2.386 * Y, 2) === '2.4 y' && Q.timeText(4.468e9 * Y, 2) === '4.5×10⁹ y', [Q.timeText(22.84 * 3600), Q.timeText(4.468e9 * Y), Q.timeText(0.0012)]);
  check('from 2019-03-01 to 2026-12-26 is 2857 days, noon to noon', near(U.between('2019-03-01T12:00', '2026-12-26'), 2857 * DAY, 1e-9), U.between('2019-03-01T12:00', '2026-12-26') / DAY);
  check('... and the other way it is as many days less than nothing', near(U.between('2026-12-26', '2019-03-01 12:00'), -2857 * DAY, 1e-9), U.between('2026-12-26', '2019-03-01 12:00') / DAY);
  check('the 30th of February is no day', Number.isNaN(U.date('2026-02-30')) && U.date('') === null && U.dateText(U.date('2026-12-26 14:30')) === '2026-12-26 14:30' && U.dateText(U.date('2026-12-26 14:30'), true) === '2026-12-26T14:30');
}

/* --------------------------------------------------------------------------
   3. A list as it is pasted
   -------------------------------------------------------------------------- */
{
  const read = (text, now = 'Bq') => Q.readList(text, idx, now);
  const line = (r) => r.list.map((e) => `${e.z},${e.a},${e.k} ${e.v} ${e.unit}`).join(' | ');
  let r = read('Cs-137 5 MBq\n60Co; 2,5 GBq\nAm-241\t37\tkBq\n');
  check('three ways to write a line', line(r) === '55,137,0 5 MBq | 27,60,0 2.5 GBq | 95,241,0 37 kBq' && !r.bad.length, [line(r), r.bad]);
  r = read('Ba-137m 1 kBq\n99mTc: 3 GBq\nTc 99 m 4 GBq\nCs 137 = 6');
  check('isomers, colons and blanks inside a name', line(r) === '56,137,1 1 kBq | 43,99,1 3 GBq | 43,99,1 4 GBq | 55,137,0 6 Bq'.replace('56,137,1', `56,137,${C.stateForLabel(idx.get(56, 137), 'm')}`) && !r.bad.length, [line(r), r.bad]);
  r = read('124Sn (2325.01) 5 kBq\n69Ge(397.96): 2 kBq');
  check('... an isomer by the energy of its level', line(r) === '50,124,1 5 kBq | 32,69,2 2 kBq' && !r.bad.length, [line(r), r.bad]);
  r = read('Sr-90+ 5 MBq\nSr-90/Y-90 5 MBq\nhello\nCs-137\nCs-137 lots\nPb-208 5 Bq\nPb-208 5 g\n\n');
  check('what cannot be read is told line by line', r.list.length === 1 && line(r) === '82,208,0 5 g' && r.bad.length === 6, [line(r), r.bad]);
  check('... with the line as it was written', r.bad.map((b) => b.line).join('|') === 'Sr-90+ 5 MBq|Sr-90/Y-90 5 MBq|hello|Cs-137|Cs-137 lots|Pb-208 5 Bq', r.bad);
  check('... and "Sr-90+" is explained and not guessed at', /daughters too/.test(r.bad[0].why), r.bad[0]);
  check('... a line without an amount says so', /no amount/.test(r.bad[3].why), r.bad[3]);
  r = read('Cs-137 1 kBq\r\nCo-60 2 kBq\r\n');
  check('a sheet from Windows has both its line ends', line(r) === '55,137,0 1 kBq | 27,60,0 2 kBq' && !r.bad.length, [line(r), r.bad]);
  r = Q.readList('Cs-137 5\nCo-60 5 kBq', idx, '');
  check('where no unit is chosen, an amount needs its own', line(r) === '27,60,0 5 kBq' && r.bad.length === 1 && r.bad[0].why === 'the amount has no unit: write 5 MBq or 2 g', [line(r), r.bad]);
  r = read('He-9 5 Bq\nHe-9 5 g');
  check('an activity of a nuclide whose half-life nobody knows is told, and its mass taken', line(r) === '2,9,0 5 g' && r.bad.length === 1 && /its half-life is not known/.test(r.bad[0].why), [line(r), r.bad]);
  r = read('Xx-300 1 kBq\nHe-99 1 kBq');
  check('a nuclide that is not there is not another', !r.list.length && r.bad.length === 2, r);
}

/* --------------------------------------------------------------------------
   4. Several nuclides are each of them, added together
   -------------------------------------------------------------------------- */
{
  const starts = [[92, 238, 0], [90, 232, 0], [55, 137, 0], [88, 226, 0], [38, 90, 0]];
  const mix = Q.mixture(idx, starts, all), sys = C.decaySystem(mix);
  const bq = [1000, 200, 3e6, 40, 5e5];
  const n0 = sys.members.map((nd) => { const i = starts.findIndex((s) => s.join() === nd.key); return i < 0 ? 0 : bq[i] / sys.lambda[sys.members.indexOf(nd)]; });
  const times = [0, 3600, 30 * DAY, 30 * Y, 1e4 * Y, 1e9 * Y];
  const got = C.decayAt(sys, n0, times);
  const sum = times.map(() => new Map());
  starts.forEach((s, j) => {
    const m = alone(...s, bq[j]), r = C.decayAt(m.sys, m.n0, times);
    times.forEach((t, q) => m.sys.members.forEach((nd, i) => sum[q].set(nd.key, (sum[q].get(nd.key) || 0) + r.A[q][i])));
  });
  let worst = 0, where = '';
  times.forEach((t, q) => {
    const top = Math.max(...sum[q].values());
    sys.members.forEach((nd, i) => {
      const w = sum[q].get(nd.key) || 0, d = Math.abs(got.A[q][i] - w) / Math.max(w, top * 1e-9);
      if (d > worst) { worst = d; where = `${nd.key} at ${Q.timeText(t)}: ${got.A[q][i]} and ${w}`; }
    });
  });
  check('a mixture is the sum of each nuclide by itself', worst < 1e-9, [worst, where]);
  check('... with every member once, and all of them', new Set(mix.nodes.map((nd) => nd.key)).size === mix.nodes.length && sum[0].size === sys.members.length, [mix.nodes.length, sum[0].size, sys.members.length]);
  const place = new Map(sys.members.map((nd, i) => [nd.key, i]));
  check('... and each after what feeds it', sys.rows.every((row, i) => row.every(([j]) => j < i)) && place.size === sys.members.length);
  check('226Ra is one member, there from the start and growing in out of 238U', sys.members.filter((nd) => nd.key === '88,226,0').length === 1 && sys.rows[place.get('88,226,0')].length > 0);

  const lots = Q.mixture(idx, [[55, 137, 0], [38, 90, 0]], { minBranch: 0, minHalfLifeS: 100 * Y, minIsomerS: 100 * Y });
  check('a nuclide that is entered is never left out by the setting for the members', ['55,137,0', '38,90,0'].every((k) => lots.nodes.some((nd) => nd.key === k)), lots.nodes.map((nd) => nd.key));
  const one = Q.mixture(idx, [[55, 137, 0]], all), same = C.buildChain(idx, 55, 137, 0, all);
  check('one nuclide is its own chain', one.nodes.map((nd) => nd.key).join('|') === same.nodes.map((nd) => nd.key).join('|'), [one.nodes.map((nd) => nd.key), same.nodes.map((nd) => nd.key)]);
  const twice = Q.mixture(idx, [[55, 137, 0], [55, 137, 0], [56, 137, 0]], all);
  check('the same nuclide twice is there once', new Set(twice.nodes.map((nd) => nd.key)).size === twice.nodes.length, twice.nodes.map((nd) => nd.key));
}

/* --------------------------------------------------------------------------
   5. When a value is reached, and when it is greatest
   -------------------------------------------------------------------------- */
{
  let m = alone(55, 137, 0, 1e9);
  let r = Q.follow(bqOf(m, m.i(55, 137)), span(m.sys), 1e5);
  check('1 GBq of 137Cs is 0.1 MBq after log2(10 000) half-lives', r.times.length === 1 && r.times[0].rising === false && near(r.times[0].t, Math.log2(1e4) * life(55, 137), 1e-9), [r.times, Math.log2(1e4) * life(55, 137)]);
  check('... which is close to 400 years', near(r.times[0].t / Y, 399.7, 2e-3), r.times[0].t / Y);
  check('... and it is greatest at the start', r.greatest.t === 0 && near(r.greatest.v, 1e9, 1e-12) && r.ends === '', r.greatest);
  r = Q.follow(bqOf(m, m.i(55, 137)), span(m.sys), 1e9);
  check('... where it is what it is to begin with, once', r.times.length === 1 && r.times[0].t === 0, r.times);
  r = Q.follow(bqOf(m, m.i(55, 137)), span(m.sys), 1e-9);
  check('... and a millionth of a thousandth of a becquerel after log2(10^18), though that is a part in 10^18 of what there was', near(r.times[0].t, Math.log2(1e18) * life(55, 137), 1e-9), r.times);

  m = alone(27, 60, 0, 1e12);
  r = Q.follow(bqOf(m, m.i(27, 60)), span(m.sys), 1e6);
  check('1 TBq of 60Co is 1 MBq after 105 years', near(r.times[0].t, Math.log2(1e6) * life(27, 60), 1e-9) && near(r.times[0].t / Y, 105.1, 2e-3), r.times[0].t / Y);

  /* A daughter is greatest at ln(l2/l1)/(l2 - l1), the parent feeding it alone. */
  m = alone(42, 99, 0, 1e9);
  const tc = m.i(43, 99, C.stateForLabel(idx.get(43, 99), 'm')), l1 = m.sys.lambda[m.i(42, 99)], l2 = m.sys.lambda[tc];
  r = Q.follow(bqOf(m, tc), span(m.sys), 0.5e9);
  check('99mTc out of 99Mo is greatest at ln(l2/l1)/(l2 - l1)', r.greatest.how === 'at' && near(r.greatest.t, Math.log(l2 / l1) / (l2 - l1), 1e-5), [r.greatest.t / 3600, Math.log(l2 / l1) / (l2 - l1) / 3600]);
  check('... which is after 22.8 h', near(r.greatest.t / 3600, 22.84, 2e-3), r.greatest.t / 3600);
  check('... and it is half of the start twice: on its way up and on its way down', r.times.length === 2 && r.times[0].rising === true && r.times[1].rising === false && r.times[0].t < r.greatest.t && r.greatest.t < r.times[1].t, r.times);
  check('... at which it is half of the start', r.times.every((x) => near(at(m, tc)(x.t), 0.5e9, 1e-9)), r.times.map((x) => at(m, tc)(x.t)));
  const under = Q.follow(bqOf(m, tc), span(m.sys), r.greatest.v * (1 - 1e-7)), above = Q.follow(bqOf(m, tc), span(m.sys), r.greatest.v * (1 + 1e-7)), just = Q.follow(bqOf(m, tc), span(m.sys), r.greatest.v);
  check('a value just under the greatest is reached twice, one just over it never, and the greatest itself once', under.times.length === 2 && above.times.length === 0 && just.times.length === 1 && just.times[0].rising === null && near(just.times[0].t, r.greatest.t, 1e-9), [under.times, above.times, just.times]);

  m = alone(94, 241, 0, 1e9);
  const am = m.i(95, 241);
  r = Q.follow(bqOf(m, am), span(m.sys));
  const la = m.sys.lambda[m.i(94, 241)], lb = m.sys.lambda[am];
  check('241Am out of 241Pu is greatest after 73 years', near(r.greatest.t, Math.log(la / lb) / (la - lb), 1e-5) && near(r.greatest.t / Y, 72.9, 5e-3), r.greatest.t / Y);
  check('... at a thirty-fourth of the plutonium there was', near(1e9 / r.greatest.v, 33.9, 5e-3), 1e9 / r.greatest.v);

  m = alone(92, 238, 0, 1000);
  r = Q.follow(bqOf(m, m.i(88, 226)), span(m.sys), 500);
  check('226Ra out of 238U takes hundreds of thousands of years to come to the half', r.times.length === 2 && r.times[0].t / Y > 1e5 && r.times[0].t / Y < 1e6, r.times.map((x) => x.t / Y));
  const sum = (v) => v.reduce((s, x) => s + x, 0);
  r = Q.follow(over(m, (x, q) => sum(x.A[q])), span(m.sys), 5000);
  check('the sum of all members can be asked for as well', r.times.length === 2 && r.times.every((x) => near(sum(C.decayAt(m.sys, m.n0, [x.t], { fine: true }).A[0]), 5000, 1e-8)), r.times.map((x) => x.t / Y));
  /* 234Th comes up to 238U and stays with it: a flat top, whose time has two figures and no more. */
  const th = m.i(90, 234), a = m.sys.lambda[m.i(92, 238)], b = m.sys.lambda[th];
  r = Q.follow(bqOf(m, th), span(m.sys));
  check('234Th out of 238U is greatest about 2.4 years on, and about is what is said', r.greatest.how === 'about' && near(r.greatest.t, Math.log(b / a) / (b - a), 0.02), [r.greatest, Math.log(b / a) / (b - a)]);
  m = alone(20, 48, 0, 1);
  r = Q.follow(bqOf(m, m.i(21, 48)), span(m.sys));
  check('48Sc out of 48Ca, whose life is 10^19 years, is as good as greatest from some thirty of its own half-lives on', r.greatest.how === 'from' && r.greatest.t > 29 * life(21, 48) && r.greatest.t < 34 * life(21, 48), [r.greatest, life(21, 48)]);

  /* What does not decay. */
  m = alone(55, 137, 0, 1e9);
  const ba = m.i(56, 137), all0 = m.n0[m.i(55, 137)], atomsOf = (i) => over(m, (x, q) => x.N[q][i]);
  r = Q.follow(atomsOf(ba), span(m.sys), all0 / 2);
  check('137Ba out of 137Cs goes on growing toward all that there was, and has half of it once, after a half-life and the few minutes of 137mBa', r.ends === 'toward' && near(r.greatest.v, all0, 1e-9) && r.times.length === 1 && r.times[0].rising === true && r.times[0].t > life(55, 137) && r.times[0].t < life(55, 137) + 600, [r.ends, r.times, life(55, 137)]);
  check('... and is never quite all of it', !Q.follow(atomsOf(ba), span(m.sys), all0).times.length);
  r = Q.follow(over(m, (x, q) => sum(x.N[q])), span(m.sys), all0);
  check('the atoms of a chain are as many all the time: no time is when', r.ends === 'same' && !r.times.length && near(r.greatest.v, all0, 1e-9), r);

  /* Relative to the start, whose own life is the end of it. */
  const ratio = (mm, i, root) => [over(mm, (x, q) => (x.A[q][root] > 0 ? x.A[q][i] / x.A[q][root] : NaN)), { ...span(mm.sys), until: 0.9 * Q.FOLLOWED * LN2 / mm.sys.lambda[root] }];
  m = alone(88, 226, 0, 1000);
  let [f, to] = ratio(m, m.i(86, 222), m.i(88, 226));
  r = Q.follow(f, to, 0.5);
  check('222Rn is half of 226Ra once, after its own half-life, and comes to rest beside it', r.times.length === 1 && near(r.times[0].t, life(86, 222), 1e-4) && r.ends === 'toward', [r.times, r.ends]);
  [f, to] = ratio(m, m.i(88, 226), m.i(88, 226));
  check('... and 226Ra itself is as itself all the time', Q.follow(f, to, 0.5).ends === 'same' && !Q.follow(f, to, 0.5).times.length);
  m = alone(42, 99, 0, 1e9);
  [f, to] = ratio(m, m.i(43, 99), m.i(42, 99));
  r = Q.follow(f, to, 1);
  check('99Tc beside 99Mo grows for as long as there is any 99Mo', r.ends === 'growing' && r.times.length === 1 && near(f([r.times[0].t])[0], 1, 1e-9), [r.ends, r.times]);

  /* 1 GBq of 224Ra beside 1 Bq of thorium, which makes it anew: down past 0.01 Bq, up again, and down with the thorium. */
  const mixed = Q.mixture(idx, [[90, 232, 0], [88, 224, 0]], all), ms = C.decaySystem(mixed), of = (z, x) => ms.members.findIndex((nd) => nd.key === `${z},${x},0`);
  const two = { sys: ms, n0: ms.members.map((nd, i) => (i === of(90, 232) ? 1 / ms.lambda[i] : i === of(88, 224) ? 1e9 / ms.lambda[i] : 0)) };
  r = Q.follow(bqOf(two, of(88, 224)), span(ms), 0.01);
  check('a value that is passed three times is told three times', r.times.map((x) => x.rising).join() === 'false,true,false' && r.times.every((x) => near(bqOf(two, of(88, 224))([x.t])[0], 0.01, 1e-8)), r.times);

  r = Q.follow(bqOf(two, of(88, 224)), span(ms), 1e-90);
  check('a value too small for anything to be left is said to be so', r.small && !r.times.length, r);
  r = Q.follow((ts) => ts.map(() => 0), { shortest: 1, longest: 10 }, 5);
  check('what is nothing all the time is never anything', !r.times.length && r.greatest.v === 0, r);
  /* The work of it, by the times it asks for: the chain of 238U has 33 members, and a mixture of many has hundreds. */
  let asked = 0;
  m = alone(92, 238, 0, 1000);
  const f0 = bqOf(m, m.i(88, 226));
  Q.follow((ts) => { asked += ts.length; return f0(ts); }, span(m.sys), 500);
  check('... and not many more than a thousand times are looked at for it', asked < 1500, asked);
}

/* --------------------------------------------------------------------------
   6. Before the day the amounts are of
   -------------------------------------------------------------------------- */
{
  const k = C.stateForLabel(idx.get(43, 99), 'm');
  const m = alone(43, 99, k, 1e6), i = m.i(43, 99, k), i0 = m.i(43, 99);
  const n6 = Q.before(m.sys, m.n0, 6 * 3600);
  check('six hours before, 99mTc was twice as much', near(n6[i] / m.n0[i], 2 ** (6 * 3600 / life(43, 99, k)), 1e-12) && near(n6[i] / m.n0[i], 1.998, 1e-3), n6[i] / m.n0[i]);
  check('... and of its daughter nothing can be said', Number.isNaN(n6[i0]), n6);
  const far = Q.before(m.sys, m.n0, 31 * life(43, 99, k)), last = Q.before(m.sys, m.n0, 29 * life(43, 99, k));
  check('thirty half-lives back is as far as it goes', Number.isNaN(far[i]) && last[i] > 0, [far[i], last[i]]);
  const mix = Q.mixture(idx, [[55, 137, 0], [27, 60, 0]], all), sys = C.decaySystem(mix), n0 = sys.members.map(() => 1e10), b = Q.before(sys, n0, Y);
  const by = (z, a) => b[sys.members.findIndex((nd) => nd.key === `${z},${a},0`)];
  check('each of several nuclides that nothing here feeds has its own answer', near(by(55, 137), 1e10 * 2 ** (Y / life(55, 137)), 1e-12) && near(by(27, 60), 1e10 * 2 ** (Y / life(27, 60)), 1e-12), [by(55, 137), by(27, 60)]);
}

/* --------------------------------------------------------------------------
   7. What a half-life's uncertainty does to an activity
   -------------------------------------------------------------------------- */
{
  const cs = idx.get(55, 137).s[0];
  check('the file\'s half-life of 137Cs has its uncertainty in the last figures', /^30\.\d+ Y$/i.test(cs.t) && /^\d+$/.test(cs.dt), [cs.t, cs.dt]);
  const digits = (cs.t.split(' ')[0].split('.')[1] || '').length, rel = Number(cs.dt) * 10 ** -digits / parseFloat(cs.t);
  check('... and adds ln 2 (t/T) dT/T to the activity', near(Q.lifeError(cs, 2857 * DAY), LN2 * 2857 * DAY / cs.ts * rel, 1e-9), [Q.lifeError(cs, 2857 * DAY), rel]);
  check('... half a thousandth in eight years', near(Q.lifeError(cs, 2857 * DAY), 0.00054, 0.1), Q.lifeError(cs, 2857 * DAY));
  /* Of a gram, the activity is N ln 2 / T: with T a hundredth longer it is worked out anew, and so for a mass out of an activity. */
  const longer = { ...cs, ts: cs.ts * (1 + 1e-6) }, y1 = Y, of = (st) => ({ a: 137, ts: st.ts });
  const left = (st, n) => n * 2 ** (-y1 / st.ts), change = (f) => Math.abs(f(longer) / f(cs) - 1) / 1e-6 * rel;
  const bqOfGram = change((st) => U.fromAtoms(left(st, U.atoms(1, 'g', of(st))), 'Bq', of(st))), gOfBq = change((st) => U.fromAtoms(left(st, U.atoms(1e6, 'Bq', of(st))), 'g', of(st)));
  check('the activity of a gram is off by the half-life itself, less what the decay adds', near(Q.lifeError(cs, Y, -1), bqOfGram, 1e-4) && near(Q.lifeError(cs, Y, -1), rel * (1 - LN2 * Y / cs.ts), 1e-9), [Q.lifeError(cs, Y, -1), bqOfGram]);
  check('... and the mass of an activity by both', near(Q.lifeError(cs, Y, 1), gOfBq, 1e-4) && near(Q.lifeError(cs, Y, 1), rel * (1 + LN2 * Y / cs.ts), 1e-9), [Q.lifeError(cs, Y, 1), gOfBq]);
  check('a half-life without an uncertainty has none to add', Number.isNaN(Q.lifeError({ t: '5 Y', dt: '', ts: 5 * Y }, Y)) && Number.isNaN(Q.lifeError({ t: '5 Y', dt: 'AP', ts: 5 * Y }, Y)) && Number.isNaN(Q.lifeError({ t: '', dt: '', ts: null }, Y)));
}

/* --------------------------------------------------------------------------
   8. Two dates, as a certificate has them
   -------------------------------------------------------------------------- */
{
  const s = U.between('2019-03-01T12:00', '2026-12-26T12:00');
  let m = alone(27, 60, 0, 37e3);
  check('37.0 kBq of 60Co on 2019-03-01 is 13.23 kBq on 2026-12-26', near(at(m, m.i(27, 60))(s), 37e3 * 2 ** (-s / life(27, 60)), 1e-12) && near(at(m, m.i(27, 60))(s), 13.228e3, 1e-3), at(m, m.i(27, 60))(s));
  m = alone(55, 137, 0, 1e6);
  check('1 MBq of 137Cs is 0.835 MBq', near(at(m, m.i(55, 137))(s), 0.835e6, 1e-3), at(m, m.i(55, 137))(s));
}

console.log(bad ? `\n${bad} of ${n} FAILED` : `\nAll ${n} checks passed.`);
process.exitCode = bad ? 1 : 0;

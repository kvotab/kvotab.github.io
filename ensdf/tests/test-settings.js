#!/usr/bin/env node
/*
  ensdf.html: amounts and dates as typed, the settings kept, and addresses.

      node ensdf/tests/test-settings.js

  Three parts, none of which needs a browser:

    1. ensdf-units.js: numbers and amounts as a reader types them, with every
       unit offered, what is refused and in which words, the atoms in an
       amount and back, checked against the specific activities of the
       release under ensdf/data/ and against published ones, and dates.
    2. ensdf-settings.js, what is kept: a setting read back only in a value
       it may have, two open tabs that do not put back each other's settings,
       and the amounts of up to 300 chains.
    3. ensdf-settings.js, addresses: written and read back, every setting of
       the page by itself, a whole link whose silence means the start, and
       addresses that come from anywhere.

  Exit status 0 when every check passes.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/* The dates are by the clock of the computer: the tests' is that of a place with summer time. */
process.env.TZ = 'Europe/Stockholm';

const ROOT = path.resolve(__dirname, '..', '..');
const C = require(path.join(ROOT, 'ensdf/js/ensdf-core.js'));
const U = require(path.join(ROOT, 'ensdf/js/ensdf-units.js'));
const S = require(path.join(ROOT, 'ensdf/js/ensdf-settings.js'));

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)}${typeof want === 'function' ? '' : ` (expected ${JSON.stringify(want)})`}`}`);
}
const near = (x, tol) => (v) => Math.abs(v - x) <= tol;
const says = (re) => (v) => !!v && re.test(v.why || '');

/* ---- 1. Numbers, amounts and dates ---- */
{
  const num = (t) => { const v = U.number(t); return Number.isNaN(v) ? 'NaN' : v; };
  check('numbers: a point, a comma, blanks between groups, exponents of every form', ['2.5', '2,5', '.5', ',5', '5.', '37 000', '1 234 567', '1e6', '1E-3', '1.5 x 10^6', '1.5\u00D710\u2076', '10^3', '10\u207B\u00B3', '-4', '\u22124'].map(num),
    [2.5, 2.5, 0.5, 0.5, 5, 37000, 1234567, 1e6, 1e-3, 1.5e6, 1.5e6, 1e3, 1e-3, -4, -4]);
  check('numbers: nothing typed is null, and what is no number is not guessed at', ['', '  ', '1.000.000', '1,2,3', '1.2.3', '12 34', '5 kBq', 'x', '0x10', 'Infinity', '1e999', '--4', '1e'].map(num), [null, null, 'NaN', 'NaN', 'NaN', 'NaN', 'NaN', 'NaN', 'NaN', 'NaN', 'NaN', 'NaN', 'NaN']);

  const am = (t, now = 'Bq') => { const r = U.amount(t, now); return r.empty ? 'empty' : r.why ? 'why' : `${r.v} ${r.unit}`; };
  check('amounts: a number and its unit, however they are set apart', ['37 kBq', '37kBq', '2,5 GBq', '10 mCi', '1e20 atoms', '1,5e-3g', '3 t', '1 234 kBq'].map((t) => am(t)), ['37 kBq', '37 kBq', '2.5 GBq', '10 mCi', '100000000000000000000 atoms', '0.0015 g', '3 t', '1234 kBq']);
  check('amounts: a number by itself is in the unit chosen', [am('37'), am('37', 'kBq'), am('5', 'g')], ['37 Bq', '37 kBq', '5 g']);
  check('amounts: the micro sign, the Greek letter and a u are one prefix', ['5 uCi', '5 \u00B5Ci', '5 \u03BCCi'].map((t) => am(t)), ['5 uCi', '5 uCi', '5 uCi']);
  check('amounts: units written out', ['5 becquerel', '2 curies', '3 grams', '1 mole', '1 atom'].map((t) => am(t)), ['5 Bq', '2 Ci', '3 g', '1 mol', '1 atoms']);
  check('amounts: the case of a prefix counts', ['1 mBq', '1 MBq', '1 mCi', '1 MCi', '1 mg', '1 Mg', '1 pBq', '1 PBq'].map((t) => am(t)), ['1 mBq', '1 MBq', '1 mCi', '1 MCi', '1 mg', '1 Mg', '1 pBq', '1 PBq']);
  check('amounts: a wrong case is read where it can be only one thing', ['1 kbq', '1 KBq', '1 Kg', '1 gbq', '1 BQ', '1 ci', '1 MOL'].map((t) => am(t)), ['1 kBq', '1 kBq', '1 kg', '1 GBq', '1 Bq', '1 Ci', '1 mol']);
  check('amounts: and refused, with both named, where it could be two', U.amount('1 mbq', 'Bq'), says(/^mbq could be mBq or MBq/));
  check('amounts: the micro sign in what is said', U.amount('1 xCi', 'Bq'), says(/^xCi is not a unit/));
  check('amounts: what cannot be read whole is refused, never read in part', ['5 parsec', '5 Bq more', '1.000.000 Bq', 'kBq', '-5 Bq', '1e999 Bq', '0x10'].map((t) => am(t)), Array(7).fill('why'));
  check('amounts: nothing typed is no amount', [am(''), am('  ')], ['empty', 'empty']);
  check('amounts: a stable nuclide has no activity', [U.amount('5', 'Bq', { stable: true }), U.amount('5 kBq', 'g', { stable: true })], (v) => v.every(says(/stable/)));
  check('amounts: but a mass', U.amount('5 g', 'Bq', { stable: true }), { v: 5, unit: 'g' });
  check('units: every one a menu offers is one that can be typed', U.UNITS.flatMap((g) => g.units).filter((id) => { const r = U.amount(`2 ${U.unitText(id)}`, 'Bq'); return r.unit !== id || U.kindOf(id) === ''; }), []);
  check('units: a prefix written with the micro sign', [U.unitText('uCi'), U.unitText('umol'), U.unitText('ug'), U.unitText('mCi')], ['\u00B5Ci', '\u00B5mol', '\u00B5g', 'mCi']);
  check('units: 10 mCi are 370 MBq', U.factor('mCi') * 10 / U.factor('MBq'), near(370, 1e-9));

  const got = {};
  const release = (() => {
    const ctx = vm.createContext({ KVOT_ENSDF_DATA: (rel, key, v) => { got[key] = v; } });
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'ensdf/data/261207/summary.js'), 'utf8'), ctx);
    return C.index(got.summary);
  })();
  const st = (z, a, k = 0) => ({ a, ts: release.get(z, a).s[k].ts });
  const of = (v, id, z, a, to) => U.fromAtoms(U.atoms(v, id, st(z, a)), to, st(z, a));
  /* The curie was once the activity of a gram of radium; ORNL gives 536 Ci/g for Cf-252 (Martin, Knauer and Balo, OSTI 15053), and DOE-STD-1128-98 table 2.4 has 3.43 Ci/g for Am-241. */
  check('atoms: a gram of Ra-226 is 0.989 Ci', of(1, 'g', 88, 226, 'Ci'), near(0.9887, 5e-4));
  check('atoms: a microgram of Cf-252 is 0.536 mCi', of(1, 'ug', 98, 252, 'mCi'), near(0.536, 5e-4));
  check('atoms: a gram of Am-241 is 3.43 Ci', of(1, 'g', 95, 241, 'Ci'), near(3.43, 0.01));
  check('atoms: back and forth between every two units', U.UNITS.flatMap((g) => g.units).every((id) => Math.abs(U.fromAtoms(U.atoms(3.7, id, st(55, 137)), id, st(55, 137)) / 3.7 - 1) < 1e-12), true);
  check('atoms: an activity of what is stable, or of no known half-life, is no number', [U.atoms(1, 'Bq', { a: 12 }), U.atoms(1, 'Bq', { a: 12, ts: 0 })].map(Number.isNaN), [true, true]);
  check('handy: the prefix that leaves a figure from 1 to 1000', [U.handy(13228, 'Bq'), U.handy(1000, 'Bq'), U.handy(999.9, 'Bq'), U.handy(0.02, 'g'), U.handy(0, 'Bq'), U.handy(1e20, 'Bq')], [{ v: 13.228, unit: 'kBq' }, { v: 1, unit: 'kBq' }, { v: 999.9, unit: 'Bq' }, { v: 20, unit: 'mg' }, { v: 0, unit: 'Bq' }, { v: 1e5, unit: 'PBq' }]);

  const d = (t) => { const v = U.date(t); return Number.isNaN(v) ? 'NaN' : v; };
  check('dates: from a day to another at noon', U.between('2019-03-01', '2026-12-26') / 86400, 2857);
  check('dates: a day by itself is noon of it, and a date field\u2019s form is read', [U.dateText(d('2026-12-26')), U.dateText(d('2026-12-26T14:30')), U.dateText(d('2026-1-2 9.05'))], ['2026-12-26 12:00', '2026-12-26 14:30', '2026-01-02 09:05']);
  check('dates: summer time is an hour, and counted', [U.between('2026-03-28 12:00', '2026-03-29 12:00') / 3600, U.between('2026-10-24 12:00', '2026-10-25 12:00') / 3600], [23, 25]);
  check('dates: an earlier one is less than nothing after', U.between('2026-12-26 12:00', '2026-12-26 06:00'), -21600);
  check('dates: what is no day is no date', ['2026-02-30', '2025-02-29', '2026-13-01', '2026-12-26 24:10', '26/12/2026', 'today'].map(d), Array(6).fill('NaN'));
  check('dates: nothing typed is none', [U.date(''), U.date(null)], [null, null]);
  check('dates: written for a date field', U.dateText(d('2026-12-26 14:30'), true), '2026-12-26T14:30');
  check('dates: a time out of all reckoning is written as nothing', [U.dateText(1e18), U.dateText(NaN)], ['', '']);
}

/* ---- 2. What is kept ---- */
{
  const names = S.SPEC.map((s) => s.path);
  check('settings: each stands once', names.length, new Set(names).size);
  check('settings: each may have the value it has from the start', S.SPEC.filter((s) => !s.kind.ok(s.start)).map((s) => s.path), []);
  const a = S.fresh(), b = S.fresh();
  a.own.list.push('137Cs');
  check('settings: two states share nothing', b.own.list, []);

  const st = S.fresh();
  S.take(st, { colour: 'mode', chainOpt: { minBranch: 0.1, life: '1y', overlay: false, dir: 'up', style: 'series' }, view: 'chain', tab: 'about', legendOpen: true, lines: { text: '661.7', by: 'energy' }, scheme: { min: null }, sel: { z: 55, a: 137, k: 0 } });
  check('kept: every setting read back', [st.colour, st.chainOpt, st.view, st.legend.open, st.lines.text, st.lines.by, st.lines.tol, st.sel], ['mode', { overlay: false, dir: 'up', minBranch: 0.1, life: '1y', style: 'series' }, 'chain', true, '661.7', 'energy', 1, { z: 55, a: 137, k: 0 }]);
  check('kept: the Help tab under its old name', st.tab, 'help');
  const bad = S.fresh();
  S.take(bad, { colour: 'pink', chainOpt: { minBranch: -1, life: 7, overlay: 'yes', dir: 'left', style: 3 }, view: 'map', tab: {}, panelWidth: 'wide', lines: 'x', lives: { from: 4, share: 1e9 }, sel: { z: 1.5 }, own: { list: ['<b>'] }, inv: null, dbKey: 12 });
  check('kept: a value that a setting may not have leaves it as it was', bad, S.fresh());
  S.take(bad, null); S.take(bad, 'text'); S.take(bad, [1]);
  check('kept: nor does what is no list of settings', bad, S.fresh());

  /* Two tabs of the page, and one place where both keep their settings. */
  let store = null;
  const tab = () => { const state = S.fresh(); S.take(state, JSON.parse(store || 'null')); const was = S.known(state); return { state, was, save() { const out = S.changed(state, was, () => JSON.parse(store || 'null')); if (out) store = JSON.stringify(out); return !!out; } }; };
  const one = tab(), two = tab();
  one.state.colour = 'qa'; one.save();
  two.state.chainOpt.minBranch = 1; two.save();
  check('two tabs: neither puts back what the other has changed', [JSON.parse(store).colour, JSON.parse(store).chainOpt], ['qa', { minBranch: 1 }]);
  check('two tabs: and nothing is written where nothing is changed', [one.save(), two.save()], [false, false]);
  two.state.chainOpt.life = '1y'; two.save();
  one.state.chainOpt.dir = 'up'; one.save();
  check('two tabs: settings that belong together are kept one by one', JSON.parse(store).chainOpt, { minBranch: 1, life: '1y', dir: 'up' });
  store = JSON.stringify({ ...JSON.parse(store), later: { form: 1 } });
  one.state.colour = 'mode'; one.save();
  check('two tabs: what another form of the page keeps there stays', JSON.parse(store).later, { form: 1 });
  store = '[1,2]';
  one.state.colour = 'qb'; one.save();
  check('two tabs: what is no list of settings is written over', JSON.parse(store), { colour: 'qb' });

  /* What a link brings is for the visit. Where the reader changes a part of what goes together, all of it is theirs, as it stands. */
  store = JSON.stringify({ inv: { from: 0, end: 100, unit: 'y', for: '88,226,0' }, lines: { kind: 'g', text: '661.7', tol: 2 }, lives: { decay: 'any', share: 0 } });
  const visit = tab();
  for (const [p, v] of [['inv.end', 50], ['inv.unit', 'd'], ['inv.for', '55,137,0'], ['lines.kind', 'a'], ['lines.text', '5486'], ['lines.tol', 5], ['lives.decay', 'A'], ['lives.share', 10]]) { S.put(visit.state, p, v); visit.was[p] = JSON.stringify(v); }
  check('a link: what it brings is not kept', [visit.save(), JSON.parse(store).inv.end], [false, 100]);
  visit.state.inv.end = 20; visit.save();
  check('a link: the end of its span typed anew is kept with its unit and its chain', JSON.parse(store).inv, { from: 0, end: 20, unit: 'd', for: '55,137,0' });
  check('a link: ... and of the rest nothing', [JSON.parse(store).lines, JSON.parse(store).lives], [{ kind: 'g', text: '661.7', tol: 2 }, { decay: 'any', share: 0 }]);
  visit.state.lines.text = '5304'; visit.state.lives.share = 50; visit.save();
  check('a link: an energy typed anew is kept as one of alpha particles, and a share with the decay it is of', [JSON.parse(store).lines, JSON.parse(store).lives], [{ kind: 'a', text: '5304', tol: 2 }, { decay: 'A', share: 50 }]);

  let kept = S.amountsOut('', '88,226,0', { t: 5, e: { '88,226,0': [37, 'kBq'], '82,210,0': [1, 'g'] }, d: '2019-03-01T12:00' });
  check('amounts: kept and read back', [...S.amountsIn(kept)], [['88,226,0', { t: 5, e: { '88,226,0': [37, 'kBq'], '82,210,0': [1, 'g'] }, d: '2019-03-01T12:00' }]]);
  kept = S.amountsOut(kept, 'up:88,226,0', { t: 6, e: { '92,238,0': [1, 'Bq'] } });
  kept = S.amountsOut(kept, 'mix', { t: 7, e: { '55,137,0': [1, 'TBq'] } });
  check('amounts: another chain\u2019s stay', [...S.amountsIn(kept).keys()], ['mix', 'up:88,226,0', '88,226,0']);
  check('amounts: none left, and the chain is gone', [...S.amountsIn(S.amountsOut(kept, 'mix', null)).keys()], ['up:88,226,0', '88,226,0']);
  const level = (third) => S.amountsIn(S.amountsOut('', '72,178,2', { t: 1, e: { '72,178,2': [1, 'Bq', third] } })).get('72,178,2').e['72,178,2'];
  check('amounts: an isomer\u2019s have the energy of its level with them, as the file writes it', ['2446.09', '0+X', '1.3E3'].map(level), [[1, 'Bq', '2446.09'], [1, 'Bq', '0+X'], [1, 'Bq', '1.3E3']]);
  check('amounts: and are kept without it where it cannot be one', [2446.09, '<b>', '', null, 'x'.repeat(17)].map(level), Array(5).fill([1, 'Bq']));
  let many = '';
  for (let i = 1; i <= S.MOST_CHAINS + 5; i++) many = S.amountsOut(many, `1,${i},0`, { t: i, e: { '1,1,0': [i, 'Bq'] } });
  const keys = [...S.amountsIn(many).keys()];
  check('amounts: the last 300 chains are kept', [keys.length, keys[0], keys.at(-1)], [300, '1,305,0', '1,6,0']);
  check('amounts: what cannot be one is left out', [...S.amountsIn(JSON.stringify({ '88,226,0': { t: 1, e: { '88,226,0': [-1, 'Bq'], x: [1, 'Bq'], '82,210,0': [1, 'lb'], '82,214,0': ['1', 'Bq'], '83,214,0': [2, 'Bq'] } }, '<b>': { t: 1, e: { '1,1,0': [1, 'Bq'] } } }))], [['88,226,0', { t: 1, e: { '83,214,0': [2, 'Bq'] } }]]);
  check('amounts: nor does a text that is cut short stop anything', [S.amountsIn('{"88,226,0":{"t"').size, S.amountsIn('7').size, S.amountsIn(null).size], [0, 0, 0]);
  check('amounts: those of an earlier form of the page, without the one Bq it put there itself', S.amountsBefore({ inventories: { '88,226,0': { '88,226,0': [1, 'Bq'] }, '55,137,0': { '55,137,0': [5, 'g'] }, 'up:82,206,0': { '82,206,0': [1, 'Bq'] }, '92,238,0': { '92,238,0': [1, 'Bq'], '92,234,0': [2, 'Bq'] } } }).map(([k, c]) => [k, c.e]),
    [['55,137,0', { '55,137,0': [5, 'g'] }], ['92,238,0', { '92,238,0': [1, 'Bq'], '92,234,0': [2, 'Bq'] }]]);
}

/* ---- 3. Addresses ---- */
{
  const read = (t) => { const p = S.parse(t); return [p.name, Object.fromEntries(p.parts)]; };
  check('addresses: a nuclide by itself', read('#137Cs'), ['137Cs', {}]);
  check('addresses: a nuclide and more', read('#226Ra;view=chain;dir=up'), ['226Ra', { view: 'chain', dir: 'up' }]);
  check('addresses: no nuclide', read('#view=lines;find=lives'), ['', { view: 'lines', find: 'lives' }]);
  check('addresses: the marks other pages use', [read('#60Co?utm=1'), read('#60Co&x=1'), read('#60Co;x=1')].map((r) => r[0]), ['60Co', '60Co', '60Co']);
  check('addresses: nothing', [read(''), read('#'), read(null)], [['', {}], ['', {}], ['', {}]]);
  check('addresses: one that cannot be decoded is a name as it stands', [read('#%'), read('#%E0%A4%A')], [['%', {}], ['%E0%A4%A', {}]]);
  check('addresses: a part that cannot be is left out', read('#60Co;view=%;tab=levels'), ['60Co', { tab: 'levels' }]);
  check('addresses: blanks and signs come through', S.parse(`#${S.format('', [['e', '661,7 1173.2;5+6=&?%#']])}`).parts.get('e'), '661,7 1173.2;5+6=&?%#');
  check('addresses: nothing in one ends it in a letter', S.format('60Co', [['e', "a b;c&d?e#f\"g'h(i)<j>*!"]]), (t) => /^60Co;e=[\w.,:%+~-]*$/.test(t));

  const back = (state, opt) => {
    const parts = S.parse(`#${S.format('60Co', S.carried(state).concat(opt || []))}`).parts;
    const out = S.fresh();
    for (const [p, v] of S.linked(parts)) S.put(out, p, v);
    return out;
  };
  /* Every setting that has a name in an address, by itself, at a value it does not have from the start. */
  const other = { view: 'chain', tab: 'radiation', colour: 'qa', 'chainOpt.dir': 'up', 'chainOpt.style': 'series', finder: 'lives', 'lines.kind': 'a', 'lines.by': 'name', 'lives.by': 'name', 'lives.states': 'isomers', 'diffs.what': 'only', 'diffs.by': 'name', 'rad.kind': 'a', radSort: 'intensity', 'inv.of': 'mix', 'inv.unit': 'd', 'own.list': ['137Cs', '110mAg'], 'own.show': 'a', 'trend.what': 's2n', 'trend.along': 'isobars' };
  const lost = [];
  for (const s of S.SPEC) {
    if (!s.name) continue;
    const state = S.fresh();
    const v = s.path in other ? other[s.path] : typeof s.start === 'boolean' ? !s.start : s.start === null || typeof s.start === 'number' ? 2.5 : 'x1';
    /* On the place where it matters. */
    const at = ['chart', 'chain', 'scheme', 'lines'].flatMap((view) => ['nuclide', 'radiation', 'inventory', 'trends'].flatMap((tab) => S.FINDERS.map((finder) => ({ view, tab, finder })))).find((p) => s.on(p));
    Object.assign(state, at);
    S.put(state, s.path, v);
    if (JSON.stringify(S.get(back(state), s.path)) !== JSON.stringify(v)) lost.push(s.path);
  }
  check('links: every setting there is comes through one', lost, []);
  const st = S.fresh();
  st.view = 'lines'; st.finder = 'lines'; st.lines.text = '609.3 351.9'; st.lines.life = '1y'; st.lives.from = '5 d'; st.colour = 'qa';
  check('links: one carries what matters to what is on show, and nothing else', S.format('226Ra', S.carried(st)), '226Ra;view=lines;e=609.3+351.9;living=1y');
  const chain = S.fresh();
  check('links: a chain as it is from the start needs no more than its view', [S.carried({ ...chain, view: 'chain' }), S.carried(chain)], [[['view', 'chain']], []]);
  const own = (t) => S.linked(S.parse(t).parts);
  check('links: without a release, one says only what it names', own('#60Co;view=chain;branches=0.1'), [['view', 'chain'], ['chainOpt.minBranch', 0.1]]);
  check('links: with one, what it does not name is as from the start', own('#60Co;view=chain;branches=0.1;db=260901'), [['view', 'chain'], ['tab', 'nuclide'], ['chainOpt.dir', 'down'], ['chainOpt.minBranch', 0.1], ['chainOpt.life', C.DEFAULT_LIFE], ['chainOpt.style', 'grid']]);
  check('links: a value that a setting may not have is as if not there', own('#60Co;view=map;tab=<b>;branches=-1;life=a%20b;colour=pink;overlay=perhaps;log=1'), []);
  check('links: nor one that every object of the language has', own('#60Co;colour=constructor;overlay=toString;life=__proto__;view=valueOf').concat(own('#60Co;view=lines;find=own;order=constructor;daughters=toString').slice(2)), []);
  check('links: numbers only in the form they are written in', ['1e5', '0.001', '1e-6', '0x10', 'Infinity', '1e999', ''].map((t) => (own(`#tab=inventory;until=${t}`).find(([p]) => p === 'inv.end') || [])[1] ?? 'none'), [1e5, 0.001, 1e-6, 'none', 'none', 'none', 'none']);
}

console.log(`\n${checks - failures.length} of ${checks} checks pass${failures.length ? `; failed: ${failures.join('; ')}` : ''}`);
process.exitCode = failures.length ? 1 : 0;

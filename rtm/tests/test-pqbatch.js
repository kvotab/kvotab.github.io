#!/usr/bin/env node
/* The last batch kept in the browser (rtm/js/rtm-pqbatch.js), with no page in it: a table and what came of running it are
   the same when they are taken out as they were when they were put away, whatever stands in them; their size is what they
   take; the words that tell which batch it is; and the store, on a stand-in for IndexedDB: the last of this tab, else of
   another, what is too large, what is cut off in the middle, a browser that keeps nothing or has no room. */
'use strict';
const assert = require('assert');
const path = require('path');

const B = require(path.join(__dirname, '..', 'js', 'rtm-pqbatch.js'));
const standIn = require('./stand-in-store.js');

let checks = 0;
const failed = [];
function check(label, got, want = true) {
  checks += 1;
  let ok = true;
  // (as they are: null is not undefined, 0 is not -0, and NaN is itself)
  try { assert.deepStrictEqual(got, want); } catch (e) { ok = false; }
  const show = (x) => { const s = require('util').inspect(x, { depth: 6, breakLength: Infinity }); return s.length > 600 ? `${s.slice(0, 600)}…` : s; };
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${show(got)} (expected ${show(want)})`}`);
  if (!ok) failed.push(label);
}
const threw = async (work) => { try { await work(); return null; } catch (e) { return e; } };
const clone = (x) => structuredClone(x);

/* A table and a batch as the page has them. */
const table = { name: 'waters.csv', columns: ['id', 'pH', 'Na', 'note'], rows: [['KFM01', '7.2', '0.005', 'å, "ä" and ö'], ['KFM02', '8', '', '−3 °C'], ['', '7,4', '1e-3', '水']] };
const sheet = { name: 'waters.xlsx', book: { Sheets: {} }, sheets: ['Data', 'More'], sheet: 'Data', columns: ['a'], rows: [['1'], ['2']] };
function result(over = {}) {
  return { head: ['pH', 'si_Gypsum', 'state'], names: ['pH', 'Na'], table: 'waters.csv', sheet: null, asked: 3, solids: null, groups: null, uncertain: null, draws: null, seed: null,
    stopped: false, seconds: 1.25, version: '3.8.6-17100', database: 'phreeqc.dat', sum: '', text: 'SOLUTION 1\n pH {pH}\n', source: table, rowsSpec: '', random: false,
    lacks: false, told: { list: [{ said: 'Something.', times: 2, first: 0 }], retried: null }, settings: { text: 'SOLUTION 1\n pH {pH}\n', rows: '' }, at: 1750000000000,
    runs: [{ row: 0, draw: null, drawn: null, solid: null, values: [7.2, -999.999, 'react'], said: null },
      { row: 1, draw: null, drawn: null, solid: null, values: null, said: 'No.' }, { row: 2, draw: null, drawn: null, solid: null, values: null, said: 'refused', lost: true }], ...over };
}
/* Solids, and values drawn that the runs of a unit share. */
function many(units, solids, width) {
  const names = Array.from({ length: solids }, (_, i) => `Solid${i}`);
  const runs = [];
  for (let u = 0; u < units; u++) {
    const drawn = [Math.sin(u), Math.cos(u) * 1e-5];
    for (let s = 0; s < solids; s++) {
      const ok = (u + s) % 7 !== 0;
      runs.push({ row: u % 3, draw: u, drawn, solid: names[s], values: ok ? Array.from({ length: width }, (_, k) => Math.exp(-((u * 31 + s * 7 + k) % 97) / 3)) : null, said: ok ? null : `Refused ${u % 5}` });
    }
  }
  return result({ head: Array.from({ length: width }, (_, k) => `c${k}`), solids: names, uncertain: [{ name: 'dU', dist: 'normal', x: [0, 0.5] }, { name: 'dT', dist: 'uniform', x: [0, 1] }], draws: units, seed: 1, random: true, runs });
}
/** Packed, copied as a browser's store copies it, and taken out again. */
const there = (t, r) => B.unpack(clone(B.pack(t, r)));

(async () => {
  console.log('--- the same again ---');
  let got = there(table, result());
  check('a table of texts, empty ones and letters of every kind', got.table, table);
  check('what came of it: numbers, a text, PHREEQC\'s mark, a run refused and one lost', got.result, { ...result(), source: got.table });
  check('  its own table and the one that is open are one', got.result.source === got.table);
  got = there(sheet, null);
  check('a sheet of a workbook, without the workbook; and no batch', got, { table: { name: 'waters.xlsx', sheet: 'Data', columns: ['a'], rows: [['1'], ['2']] }, result: null });
  const odd = { name: 'odd', columns: ['a', 'b', 'c'], rows: [[], [1, null], ['', undefined, 'x'], [NaN, -0, Infinity], ['\ufeffmarked', 'a\tb', 'two\nlines'], [1e-300, 0.1 + 0.2, 2 ** 53]] };
  check('rows of unlike lengths, numbers, what is empty and what is not there', there(odd, null).table, odd);
  const nought = { name: 'nought', columns: ['a', 'b'], rows: [['a\0b', ''], ['', 'c']] };
  check('  and a text with a nought in it', there(nought, null).table, nought);
  check('  no rows at all, and rows of nothing', [there({ name: 'x', columns: [], rows: [] }, null).table.rows, there({ name: 'x', columns: [], rows: [[], []] }, null).table.rows, there({ name: 'x', columns: ['a'], rows: [['']] }, null).table.rows],
    [[], [[], []], [['']]]);
  const drawn = many(40, 5, 6);
  got = there(table, drawn);
  check('realisations with solids: every run, with what was drawn for it', got.result, { ...drawn, source: got.table });
  check('  the values drawn once for the runs that share them', [got.result.runs[0].drawn === got.result.runs[4].drawn, got.result.runs[4].drawn === got.result.runs[5].drawn], [true, false]);
  const other = { name: 'other.csv', columns: ['z'], rows: [['1']] };
  got = there(other, result());
  check('a table opened after the batch: both, each its own', [got.table, got.result.source], [other, table]);
  got = there(null, result());
  check('  and a batch without the table being open', [got.table, got.result.source], [null, table]);
  check('what was put away is as it was', [table.rows.length, result().runs.length, sheet.book], [3, 3, { Sheets: {} }]);

  console.log('\n--- its size ---');
  const weigh = (x) => (ArrayBuffer.isView(x) ? x.byteLength : typeof x === 'string' ? 2 * x.length : x && typeof x === 'object' ? Object.values(x).reduce((s, v) => s + weigh(v), 0) : 8);
  for (const [what, t, r] of [['a batch of three rows', table, result()], ['one of 24,000 runs', table, many(1200, 20, 25)], ['a table alone', { name: 'w', columns: ['a'], rows: Array.from({ length: 20000 }, (_, i) => [String(i / 7), 'x', '']) }, null]]) {
    const guess = B.sizeOf(t, r);
    const real = weigh(B.pack(t, r));
    check(`${what}: as large as it is packed, to within ten kilobytes and a tenth`, Math.abs(guess - real) <= 1e4 + real / 10, true);
  }

  console.log('\n--- in words ---');
  const when = (at) => (at === 1750000000000 ? 'today 14:05' : `at ${at}`);
  const words = (t, r, at = 5) => B.said({ at, ...B.aboutOf(t, r) }, when);
  check('a row each', words(table, result()), 'The last batch, today 14:05: 3 rows of waters.csv; the database phreeqc.dat.');
  check('one row, stopped, with a database of the reader\'s own', words(table, result({ runs: result().runs.slice(0, 1), stopped: true, database: 'thermo.dat', sum: 'ba7816bf8f01cfea414140de5dae2223' })),
    'The last batch, today 14:05: 1 row of waters.csv, stopped before its end; the database thermo.dat, SHA-256 ba7816bf8f01.');
  check('draws and solids', words(table, result({ draws: 10, solids: ['Calcite', 'Gypsum'] })), 'The last batch, today 14:05: 3 rows of waters.csv, 10 draws each, each with 2 solids; the database phreeqc.dat.');
  check('realisations', words(table, many(1200, 20, 3)), 'The last batch, today 14:05: 1,200 realisations from 3 rows of waters.csv, each with 20 solids; the database phreeqc.dat.');
  check('a sheet, and another table opened after it', words(other, result({ source: sheet })), 'The last batch, today 14:05: 3 rows of waters.xlsx, sheet Data; the database phreeqc.dat. And the table opened after it: other.csv, 1 row.');
  check('a table alone', words(sheet, null, 1750000000000), 'The last table, opened today 14:05: waters.xlsx, sheet Data, 2 rows. No batch was run on it.');

  const back = (t, r, at = 5) => B.backSaid({ at, ...B.aboutOf(t, r) }, when);
  check('what is said once it is back', [back(table, result()), back(other, result({ source: sheet })), back(null, result()), back(sheet, null, 1750000000000)],
    ['The batch of today 14:05 is back, and its table.', 'The batch of today 14:05 is back, and the table opened after it.', 'The batch of today 14:05 is back.',
      'The table opened today 14:05 is back: waters.xlsx, sheet Data, 2 rows.']);
  check('  where it could not be kept: too large, a browser that keeps nothing, one that is full, and what is not foreseen', [B.unkept('large', result(), '120 MB', '64 MB'), B.unkept('large', null, '80 MB', '64 MB'),
    B.unkept('refused', result(), '1 kB', '64 MB'), B.unkept('full', result(), '3 MB', '64 MB'), B.unkept('UnknownError', null, '3 MB', '64 MB')],
  ['At most 64 MB of a batch is kept in this browser, and the table and what came out of it take 120 MB: they are not here when the page is loaded again. Export has every row.',
    'At most 64 MB of a batch is kept in this browser, and the table takes 80 MB: it is not here when the page is loaded again. Open it from its file then.',
    'This browser lets the page keep nothing, as in a private window: the table and what came out of it are not here when the page is loaded again. Export has every row.',
    'This browser has no more room for what the page keeps, and the table and what came out of it take 3 MB: they are not here when the page is loaded again. Export has every row.',
    'The table could not be kept in this browser (UnknownError): it is not here when the page is loaded again. Open it from its file then.']);

  console.log('\n--- kept ---');
  const idb = standIn();
  const store = B.openStore(idb);
  check('nothing at first', [await store.last('a'), await store.read('x')], [null, null]);
  const one = await store.keep('a', { at: 1000, table, result: result() });
  const next = B.openStore(idb);
  check('there at the next visit, as it was', await next.read((await next.last('b')).id), { table, result: result() });
  check('  what is known of it is small, and has none of its rows', [Object.keys(await next.last('b')).sort(), idb.shelf('about').size, idb.shelf('held').size], [['at', 'id', 'run', 'size', 'tab', 'table', 'whole'], 1, 1]);
  await next.keep('b', { at: 2000, table: other, result: null });
  check('each tab has its own, and one that has none the latest', [(await next.last('a')).at, (await next.last('b')).at, (await next.last('c')).at], [1000, 2000, 2000]);
  await next.keep('a', { at: 3000, table: other, result: null });
  check('another of the same tab takes its place', [(await next.last('a')).at, idb.shelf('about').size, idb.shelf('held').size, await next.read(one.id)], [3000, 2, 2, null]);
  await next.take((await next.last('a')).id, 'd');
  check('one brought back in a page loaded again is that one\'s from now on', [(await next.last('d')).at, (await next.last('d')).tab, idb.shelf('about').size], [3000, 'd', 2]);
  await next.keep('d', { at: 4000, table, result: null });
  check('  and goes when that has another', [(await next.last('d')).at, idb.shelf('held').size], [4000, 2]);
  await next.keep('d2', { at: 4100, table: other, result: null });
  check('a table opened after the page was loaded again leaves the batch before it where it is', [(await next.last('d')).at, (await next.last('d2')).at, idb.shelf('held').size], [4000, 4100, 3]);
  await next.take((await next.last('d')).id, 'd2');
  check('  that is what the tab has once it is brought back, and the table is not', [(await next.last('d2')).at, idb.shelf('about').size, idb.shelf('held').size], [4000, 2, 2]);
  await next.keep('d3', { at: 4200, table, result: result() }, 'd2');
  check('  and a batch run in the page loaded again takes the place of that before', [(await next.last('d3')).at, [...idb.shelf('about').values()].map((b) => b.tab).sort(), idb.shelf('held').size], [4200, ['b', 'd3'], 2]);
  for (const [i, tab] of ['e', 'f', 'g'].entries()) await next.keep(tab, { at: 5000 + i, table: other, result: null });
  check(`those of the last ${B.TABS} tabs stay`, [[...idb.shelf('about').values()].map((b) => b.at).sort(), idb.shelf('held').size], [[5000, 5001, 5002], 3]);
  await next.forget((await next.last('e')).id);
  check('one forgotten is gone, and what it held', [idb.shelf('about').size, idb.shelf('held').size, (await next.last('e')).at], [2, 2, 5002]);

  console.log('\n--- where that cannot be ---');
  const big = { name: 'big', columns: ['a'], rows: Array.from({ length: 9e6 }, () => [1.5]) };
  check('one larger than there is room for is not kept, and the one before is the last no more', [B.sizeOf(big, null) > B.ROOM, await next.keep('g', { at: 6000, table: big, result: null }), [...idb.shelf('about').values()].map((b) => b.at)], [true, null, [5001]]);
  const shut = B.openStore(standIn({ refuse: true }));
  const no = await threw(() => shut.keep('a', { at: 1, table, result: null }));
  check('a browser that keeps nothing: said, and nothing offered', [no && no.refused, await shut.last('a')], [true, null]);
  const small = standIn({ room: 1 });
  const tight = B.openStore(small);
  await tight.keep('a', { at: 1, table, result: null });
  const full = await threw(() => tight.keep('b', { at: 2, table: other, result: null }));
  check('no room for another: said, and the one kept is as it was', [full && full.name, (await tight.last('b')).at, (await tight.read((await tight.last('b')).id)).table], ['QuotaExceededError', 1, table]);
  // Cut off in the middle: what is known of it is there, and what it holds is not.
  const cut = standIn();
  const poor = B.openStore(cut);
  await poor.keep('a', { at: 1000, table, result: null });
  cut.shelf('about').set('b-x', { id: 'b-x', tab: 'b', at: 2000, whole: false, table: null, run: null });
  check('one begun and not finished is not offered', (await poor.last('b')).at, 1000);
  await poor.keep('a', { at: 3000, table, result: null });
  check('  nor taken away while another tab may be at it', cut.shelf('about').has('b-x'), true);
  await poor.keep('a', { at: 2000 + 3600e3 + 1, table, result: null });
  check('  and gone an hour later', [cut.shelf('about').has('b-x'), cut.shelf('about').size], [false, 1]);
  const last = await poor.last('a');
  cut.shelf('held').clear();
  check('what the browser has lost is not made up', await poor.read(last.id), null);
  cut.shelf('held').set(last.id, { id: last.id, packed: { table: { name: 'x', columns: null } } });
  check('  nor what is no batch', await poor.read(last.id), null);
  cut.shelf('about').set('b-y', { id: 'b-y', tab: 'b', at: 9000, whole: false, table: null, run: null });
  await poor.forgetAll();
  check('all of them forgotten: nothing is left, nor what was begun with one', [cut.shelf('about').size, cut.shelf('held').size, await poor.last('a')], [0, 0, null]);

  console.log(`\n${checks - failed.length} of ${checks} checks passed`);
  if (failed.length) { console.log(`FAILED: ${failed.join('; ')}`); process.exitCode = 1; }
})();

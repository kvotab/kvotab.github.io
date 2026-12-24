#!/usr/bin/env node
/* SPSS data files (smui/js/smui-spss.js) outside the browser: smui-util.js,
   smui-table.js, smui-readtext.js, smui-io.js and smui-spss.js run in a node
   vm context, as the page loads them, on files that sav-write.js writes here.

   Checked: the same content out of the three ways the cells are packed, with
   the numbers' bytes in either order; names (long, cut in the middle of a
   letter, twice the same), labels as notes, measurement levels, value labels
   (of numbers, short and long texts), missing values (single, a range, both,
   open ranges, texts) with the codes kept in the cells; dates, dates with a
   time, times; texts longer than 255 bytes to the last byte; the encodings,
   named, numbered or neither; the weight; the file's label and documents; a
   file that ends early; how File > Open tells such a file from others; and
   that a file cut anywhere, or with bytes changed at random, gives a table or
   says what is wrong, and never anything else.

       node smui/tests/test-spss.js

   Exit status 0 when every check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const savBytes = require('./sav-write.js');

const JS = path.join(__dirname, '..', 'js');
const sandbox = { console, TextDecoder, DecompressionStream, Blob };
sandbox.self = sandbox;
vm.createContext(sandbox);
for (const f of ['smui-util.js', 'smui-table.js', 'smui-readtext.js', 'smui-io.js', 'smui-spss.js']) {
  vm.runInContext(fs.readFileSync(path.join(JS, f), 'utf8'), sandbox, { filename: f });
}
const SM = sandbox.SM;

let n = 0;
const failed = [];
function check(label, got, want = true) {
  n++;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  const ok = a === b;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${a} (expected ${b})`}`);
  if (!ok) failed.push(label);
}
const fails = async (f) => { try { await f(); return 'no error'; } catch (e) { return e.message; } };
const read = async (spec, name = 'prov.sav') => SM.spss.read(await savBytes(spec), name);
const one = async (v, more = {}) => (await read({ variables: [v], ...more })).table.columns[0];
const stored = (c) => c.values.map((_, r) => SM.table.storedOf(c, r));
const seconds = (y, m, d, h = 0, min = 0) => (Date.UTC(y, m - 1, d, h, min) - Date.UTC(1582, 9, 14)) / 1000;
const lettersOf = (w) => Array.from({ length: w }, (_, k) => String.fromCharCode(33 + (k * 7) % 90)).join('');

(async () => {
  /* ---- one content, in every way the file can be written -------------------------------- */
  const FILE = {
    label: 'En enkät', documents: ['Made by the test.', '', 'Tredje raden: åäö'], weight: 'vikt',
    variables: [
      { name: 'kön', label: 'Kön', measure: 1, format: [5, 1, 0], labels: [[1, 'man'], [2, 'kvinna'], [9, 'vill inte svara']], missing: { codes: [9] }, values: [1, 2, 9, null, 1, 2, 2, 1, 1] },
      { name: 'inkomst', label: 'Income a month', measure: 3, values: [31000.5, 0.1, -0.25, 151, 152, -99, -100, 1e300, null] },
      { name: 'ort', width: 12, label: 'Where', values: ['Malmö', 'Åre', '', null, ' Kiruna', 'x', 'Göteborg', 'Hjo', 'Hjo'] },
      { name: 'vikt', values: [1, 1.5, 1, 2, 1, 1, 0.5, 1, 1] },
    ],
  };
  let first = null;
  for (const [packed, how] of [[0, 'as they are'], [1, 'by the file\'s codes'], [2, 'deflated in blocks (.zsav)']]) {
    for (const big of [false, true]) {
      const { table, remarks } = await read({ ...FILE, packed, big, block: 60 }, packed === 2 ? 'prov.zsav' : 'prov.sav');
      const got = { name: table.name, notes: table.notes, remarks, columns: table.columns.map((c) => ({ ...c, id: 0, values: c.values.map(String), missingCodes: c.missingCodes, coded: null })) };
      if (!first) {
        first = got;
        check('the table is named after the file', [table.name, table.source, table.nrows], ['prov', 'from prov.sav', 9]);
        check('names, and labels as notes', table.columns.map((c) => [c.name, c.notes]), [['kön', 'Kön'], ['inkomst', 'Income a month'], ['ort', 'Where'], ['vikt', '']]);
        check('data types and modeling types', table.columns.map((c) => `${c.dataType} ${c.modelingType}`), ['numeric nominal', 'numeric continuous', 'character nominal', 'numeric continuous']);
        check('numbers to the last digit, the missing ones missing', table.columns[1].values.map(String), ['31000.5', '0.1', '-0.25', '151', '152', '-99', '-100', '1e+300', 'NaN']);
        check('texts, blanks at the end left out and those in front kept', table.columns[2].values, ['Malmö', 'Åre', null, null, ' Kiruna', 'x', 'Göteborg', 'Hjo', 'Hjo']);
        check('value labels', { ...table.columns[0].valueLabels }, { 1: 'man', 2: 'kvinna', 9: 'vill inte svara' });
        check('a missing value code is missing to the analyses, and kept in its cell', [table.columns[0].values.map(String), stored(table.columns[0]).map(String), table.columns[0].missingCodes], [['1', '2', 'NaN', 'NaN', '1', '2', '2', '1', '1'], ['1', '2', '9', 'NaN', '1', '2', '2', '1', '1'], [9]]);
        check('the weight goes into the Freq role, and is told', [table.columns[3].preselectRole, table.columns[0].preselectRole, remarks], ['Freq', null, ['the file weights its rows by vikt, which goes into the Freq role of an analysis']]);
        check('the file\'s label, its documents and the weight in the notes', table.notes, 'En enkät\nMade by the test.\n\nTredje raden: åäö\nSPSS weights the rows by vikt, which goes into the Freq role of an analysis here.');
      } else check(`cells ${how}, ${big ? 'high' : 'low'} bytes first: the same`, JSON.stringify(got), JSON.stringify(first));
    }
  }

  /* ---- names ---------------------------------------------------------------------------- */
  {
    const { table } = await read({ variables: [{ name: 'sammaNamn', short: 'SAMMANAM', values: [1] }, { name: 'v2', values: [2] }, { name: 'sammaNamn', short: 'SAMMANA2', values: [3] }] });
    check('a name that is there twice is told apart', table.columns.map((c) => c.name), ['sammaNamn', 'v2', 'sammaNamn 2']);
    check('without the long names, the short ones', (await read({ noNames: true, variables: [{ name: 'EttLångtNamn', short: 'ETTLANGT', values: [1] }] })).table.columns[0].name, 'ETTLANGT');
    // eight bytes of a name in UTF-8 can end in the middle of a letter
    const cut = new TextEncoder().encode('ÅÄÖåäöÅ').subarray(0, 7), eight = Uint8Array.from([...cut, 0xc3]);
    check('a short name cut in the middle of a letter still finds its long one', (await one({ name: 'ÅÄÖ, hela namnet', shortBytes: eight, values: [1] })).name, 'ÅÄÖ, hela namnet');
  }

  /* ---- measurement levels ----------------------------------------------------------------- */
  {
    const level = async (measure, labels, width = 0) => (await one({ name: 'x', measure, labels, width, values: [width ? 'a' : 1] })).modelingType;
    check('nominal, ordinal and scale', [await level(1), await level(2), await level(3)], ['nominal', 'ordinal', 'continuous']);
    check('where the file does not say: nominal when labelled, else continuous', [await level(0, [[1, 'one']]), await level(0)], ['nominal', 'continuous']);
    check('scale stays continuous with labels', await level(3, [[1, 'lowest']]), 'continuous');
    check('a text is ordinal or nominal', [await level(2, null, 3), await level(1, null, 3), await level(3, null, 3), await level(0, null, 3)], ['ordinal', 'nominal', 'nominal', 'nominal']);
    check('a file without the record of levels', (await one({ name: 'x', values: [1], labels: [[1, 'one']] }, { noLevels: true })).modelingType, 'nominal');
  }

  /* ---- missing values ------------------------------------------------------------------------ */
  {
    const V = [1, -1, -2.5, 5, 98, 99, null, 97];
    const m = async (missing, more = {}) => { const c = await one({ name: 'x', values: V, missing, ...more }); return [c.missingCodes, c.values.map(String).join(' '), stored(c).map(String).join(' ')]; };
    const all = '1 -1 -2.5 5 98 99 NaN 97';
    check('three codes', await m({ codes: [97, 98, 99] }), [[97, 98, 99], '1 -1 -2.5 5 NaN NaN NaN NaN', all]);
    check('a range: the values in it that are there', await m({ range: [97, 98.5] }), [[97, 98], '1 -1 -2.5 5 NaN 99 NaN NaN', all]);
    check('a range and a code', await m({ range: [97, 98], codes: [-1] }), [[-1, 97, 98], '1 NaN -2.5 5 NaN 99 NaN NaN', all]);
    check('a range open below', await m({ range: [-Number.MAX_VALUE, 0] }), [[-2.5, -1], '1 NaN NaN 5 98 99 NaN 97', all]);
    check('a range open above', await m({ range: [98, Number.MAX_VALUE] }), [[98, 99], '1 -1 -2.5 5 NaN NaN NaN 97', all]);
    check('a labelled value in the range that nobody has given is a code too', (await m({ range: [90, 100] }, { labels: [[96, 'not asked'], [5, 'five']] }))[0], [96, 97, 98, 99]);
    const many = Array.from({ length: 500 }, (_, i) => i / 10), r = await read({ variables: [{ name: 'ph', values: many, missing: { range: [10, 40] } }] });
    check('a range with hundreds of values in it: missing, without a code for each, and told', [r.table.columns[0].missingCodes, r.table.columns[0].values.filter(Number.isNaN).length, r.remarks], [null, 301, ['the values from 10 to 40 of ph are missing by the file\'s own rule, and left out']]);
    const t = await one({ name: 't', width: 4, values: ['a', 'zz', 'b', 'zz', ''], missing: { codes: ['zz'] }, labels: [['a', 'Alpha'], ['zz', 'No answer']] });
    check('a text\'s codes and labels', [t.missingCodes, t.values, stored(t), { ...t.valueLabels }], [['zz'], ['a', null, 'b', null, null], ['a', 'zz', 'b', 'zz', null], { a: 'Alpha', zz: 'No answer' }]);
    const long = await one({ name: 'lång text', width: 40, values: ['Alltid eller nästan alltid', 'Aldrig', 'VET EJ'], missing: { codes: ['VET EJ'] }, labels: [['Alltid eller nästan alltid', 'Ofta'], ['Aldrig', 'Inte']] });
    check('those of a text over eight letters', [long.missingCodes, long.values, { ...long.valueLabels }], [['VET EJ'], ['Alltid eller nästan alltid', 'Aldrig', null], { 'Alltid eller nästan alltid': 'Ofta', Aldrig: 'Inte' }]);
  }

  /* ---- dates and times --------------------------------------------------------------------------- */
  {
    const d = await one({ name: 'dag', format: [20, 11, 0], values: [seconds(2025, 12, 31), null, seconds(1600, 2, 29), seconds(1969, 12, 31)] });
    check('a date: midnight, UTC, in milliseconds', [d.format, d.values.map((v) => (Number.isNaN(v) ? null : new Date(v).toISOString()))], [{ kind: 'date' }, ['2025-12-31T00:00:00.000Z', null, '1600-02-29T00:00:00.000Z', '1969-12-31T00:00:00.000Z']]);
    for (const [type, name] of [[23, 'ADATE'], [24, 'JDATE'], [28, 'MOYR'], [29, 'QYR'], [30, 'WKYR'], [38, 'EDATE'], [39, 'SDATE']]) check(`${name} is a date`, (await one({ name: 'd', format: [type, 10, 0], values: [seconds(2025, 1, 1)] })).format, { kind: 'date' });
    const t = await one({ name: 'när', format: [22, 20, 0], values: [seconds(2025, 12, 31, 8, 30), seconds(2025, 1, 1)] });
    check('a date with a time', [t.format, new Date(t.values[0]).toISOString()], [{ kind: 'datetime' }, '2025-12-31T08:30:00.000Z']);
    check('a DATE whose values have a time of day shows it', (await one({ name: 'd', format: [20, 11, 0], values: [seconds(2025, 1, 1, 6)] })).format, { kind: 'datetime' });
    const c = await one({ name: 'd', format: [20, 11, 0], values: [seconds(2025, 1, 1), seconds(1900, 1, 1)], missing: { codes: [seconds(1900, 1, 1)] }, labels: [[seconds(1900, 1, 1), 'unknown']] });
    check('a date\'s codes and labels are dates too', [c.missingCodes, Object.keys(c.valueLabels), c.values.map(String)], [[Date.UTC(1900, 0, 1)], [String(Date.UTC(1900, 0, 1))], [String(Date.UTC(2025, 0, 1)), 'NaN']]);
    const r = await read({ variables: [[21, [30600, 33300]], [25, [91800, 45]], [40, [90.25, null]]].map(([type, values], i) => ({ name: `t${i}`, label: i ? '' : 'Start', format: [type, 8, 0], values })).concat({ name: 'n', values: [1, 2] }) });
    check('a time of day (TIME) and lengths of time (DTIME, MTIME): seconds, shown as times', [r.table.columns.map((x) => [x.values.map((v) => (Number.isNaN(v) ? null : v)), x.format, x.notes]), r.remarks],
      [[[[30600, 33300], { kind: 'time', short: true }, 'Start'], [[91800, 45], { kind: 'time', digits: 0 }, ''], [[90.25, null], { kind: 'time', digits: 2 }, ''], [[1, 2], null, '']], []]);
    const u = await one({ name: 't', format: [21, 8, 0], values: [30600, 359999], missing: { codes: [359999] }, labels: [[359999, 'not asked']] });
    check('... with a missing value code and a label', [u.values.map(String), u.missingCodes, Object.entries(u.valueLabels)], [['30600', 'NaN'], [359999], [['359999', 'not asked']]]);
  }

  /* ---- long texts ------------------------------------------------------------------------------------ */
  for (const w of [8, 9, 255, 256, 257, 504, 505, 757, 760, 2000]) {
    const c = await one({ name: 'text', width: w, values: [lettersOf(w), lettersOf(w).slice(0, w - 1), 'kort', null] }, { packed: 1 });
    check(`a text of ${w} bytes, to its last`, [c.values.map((v) => (v || '').length), c.values[0] === lettersOf(w)], [[w, w - 1, 4, 0], true]);
  }
  {
    const { table } = await read({ variables: [{ name: 'a', values: [1, 2] }, { name: 'b', width: 600, values: [lettersOf(600), 'x'] }, { name: 'c', values: [3, 4] }, { name: 'd', width: 300, values: ['y', lettersOf(300)] }, { name: 'e', measure: 2, values: [5, 6] }] });
    check('what stands after a long text is itself', [table.columns.map((c) => c.name), table.columns[2].values, table.columns[3].values.map((v) => v.length), table.columns[4].values, table.columns[4].modelingType], [['a', 'b', 'c', 'd', 'e'], [3, 4], [1, 300], [5, 6], 'ordinal']);
    check('a text cut at its width in the middle of a letter: the half is left out', (await one({ name: 't', width: 4, values: ['aåäö'] })).values, ['aå']);
  }

  /* ---- encodings ---------------------------------------------------------------------------------------- */
  {
    const table = (name) => { const back = new Map(); for (let b = 0; b < 256; b++) back.set(new TextDecoder(name).decode(Uint8Array.from([b])), b); return (s) => Uint8Array.from([...s].map((ch) => { if (!back.has(ch)) throw new Error(`no ${ch} in ${name}`); return back.get(ch); })); };
    const text = async (encode, says, page, s) => { const { table: t } = await read({ encode, says, page, label: s, variables: [{ name: 'x', label: s, width: 20, values: [s], labels: [[s.slice(0, 4), s]] }] }); return [t.notes, t.columns[0].notes, t.columns[0].values[0]]; };
    const L1 = table('windows-1252'), CYR = table('windows-1251');
    check('named: windows-1252', await text(L1, 'windows-1252', 1252, 'Åsa €5'), ['Åsa €5', 'Åsa €5', 'Åsa €5']);
    check('named as SPSS names a code page: CP1251', await text(CYR, 'CP1251', 1251, 'Привет'), ['Привет', 'Привет', 'Привет']);
    check('by its number alone', await text(CYR, null, 1251, 'Привет'), ['Привет', 'Привет', 'Привет']);
    check('a name nobody knows: by its number', await text(CYR, 'my-own-letters', 1251, 'Привет'), ['Привет', 'Привет', 'Привет']);
    check('neither, in UTF-8', await text(null, null, 2, 'Åsa åt'), ['Åsa åt', 'Åsa åt', 'Åsa åt']);
    check('neither, in the old Windows letters', await text(L1, null, 3, 'Åsa åt'), ['Åsa åt', 'Åsa åt', 'Åsa åt']);
    const sjis = (s) => Uint8Array.from([...s].flatMap((ch) => ({ 漢: [0x8a, 0xbf], 字: [0x8e, 0x9a] }[ch] || [ch.charCodeAt(0)])));
    check('Japanese by its code page', (await text(sjis, null, 932, '漢字 1'))[2], '漢字 1');
  }

  /* ---- how many rows there are ------------------------------------------------------------------------------ */
  {
    const V = [{ name: 'x', values: Array.from({ length: 100 }, (_, i) => i + 0.5) }];
    for (const packed of [0, 1]) {
      const b = await savBytes({ variables: V, packed });
      const r = await SM.spss.read(b.slice(0, b.length - 400), 'cut.sav');
      check(`a file that ends early (${packed ? 'packed' : 'as it is'}): the rows that are there, and how many are not`, [r.table.nrows < 100 && r.table.nrows > 40, r.table.columns[0].values.every((v, i) => v === i + 0.5), r.remarks], [true, true, [`the file ends early: ${r.table.nrows} of its 100 rows are there`]]);
      const u = await SM.spss.read(await savBytes({ variables: V, packed, ncases: -1 }), 'x.sav');
      check(`... one that does not say how many it has (${packed ? 'packed' : 'as it is'})`, [u.table.nrows, u.remarks], [100, []]);
    }
    const none = await read({ variables: [{ name: 'x', values: [] }, { name: 'y', width: 3, values: [] }] });
    check('no rows at all: the columns', [none.table.nrows, none.table.columns.map((c) => c.name)], [0, ['x', 'y']]);
  }

  /* ---- how File > Open tells it ------------------------------------------------------------------------------- */
  {
    const file = (bytes, name) => ({ name, arrayBuffer: async () => Uint8Array.from(bytes).buffer, slice: (a, b) => ({ arrayBuffer: async () => Uint8Array.from(bytes.slice(a, b)).buffer }) });
    const b = await savBytes({ variables: [{ name: 'x', values: [1, 2] }] });
    const t = (await SM.io.readFile(file(b, 'enkät.sav')))[0];
    check('File > Open reads it', [t.name, t.nrows, SM.io.origin(t).found.remarks, SM.io.origin(t).file === undefined], ['enkät', 2, [], true]);
    check('... whatever its name', (await SM.io.readFile(file(b, 'data')))[0].nrows, 2);
    check('a .sav that is none says so', await fails(() => SM.io.readFile(file(new TextEncoder().encode('a,b\n1,2\n'), 'x.sav'))), 'not an SPSS data file: it does not begin as one');
    check('one locked with a password says so', await fails(() => SM.io.readFile(file([0x1c, 0, 0, 0, 0, 0, 0, 0, ...new TextEncoder().encode('ENCRYPTEDSAV'), ...new Array(80).fill(7)], 'x.sav'))), 'the file is locked with a password, and only SPSS opens it; save it there without one');
    check('a portable file says what to do', await fails(() => SM.io.readFile(file(new TextEncoder().encode('ASCII SPSS PORT FILE'), 'x.por'))), 'SPSS\'s portable files (.por) are not read; save it as .sav');
  }

  /* ---- damaged files ---------------------------------------------------------------------------------------------- */
  {
    const SAID = /^(the file is damaged, or not all of it is there|it holds no variables|not an SPSS data file \(\.sav\): it does not begin as one|the file is locked with a password.*|unpacked it is larger than this page reads|it has more than 200 million cells, more than this page takes)$/;
    const rand = SM.util.rng(20261223);
    for (const packed of [0, 1, 2]) {
      const b = await savBytes({ ...FILE, packed, block: 200, variables: [...FILE.variables, { name: 'l', width: 300, values: ['a', lettersOf(300)], labels: [['a', 'b']], missing: { codes: ['q'] } }] });
      const odd = [];
      for (let k = 0; k < b.length; k += b.length > 4000 ? 7 : 1) {
        try { await SM.spss.read(b.slice(0, k), 'x.sav'); } catch (e) { if (!SAID.test(e.message)) odd.push([k, String(e.stack).slice(0, 200)]); }
      }
      check(`cut anywhere (${packed}): a table, or what is wrong in words`, odd.slice(0, 3), []);
      const strange = [], t0 = process.cpuUsage().user;
      for (let k = 0; k < 1500; k++) {
        const c = b.slice(), m = 1 + rand.int(4);
        for (let j = 0; j < m; j++) { const at = rand.u() < 0.7 ? rand.int(Math.min(c.length, 1800)) : rand.int(c.length); c[at] = rand.pick([0, 1, 255, 127, 128, rand.int(256)]); }
        try { await SM.spss.read(c, 'x.sav'); } catch (e) { if (!SAID.test(e.message)) strange.push([k, String(e.stack).slice(0, 300)]); }
      }
      check(`1,500 files with bytes changed at random (${packed}): the same`, strange.slice(0, 3), []);
      check(`... none of them takes long (${packed})`, (process.cpuUsage().user - t0) / 1e6 < 60, true);
    }
  }

  console.log(`${n - failed.length} of ${n} checks passed`);
  if (failed.length) { console.log(`failed: ${failed.join('; ')}`); process.exitCode = 1; }
})().catch((e) => { console.error(e); process.exitCode = 1; });

#!/usr/bin/env node
/* A database of the reader's own kept in the browser (rtm/js/rtm-databases.js), with no page in it: the sum of a file's
   bytes, against Node's own and the standard's examples; how a database is named in a record, and that taken apart again;
   and the store, on a stand-in for IndexedDB: what is kept is there at the next visit, byte for byte; one of a name put in
   the place of another of that name; one taken away; a browser that keeps nothing, that has no room, that loses something. */
'use strict';
const crypto = require('crypto');
const path = require('path');

const D = require(path.join(__dirname, '..', 'js', 'rtm-databases.js'));
const standIn = require('./stand-in-store.js');

let checks = 0;
const failed = [];
function check(label, got, want = true) {
  checks += 1;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failed.push(label);
}

const bytes = (text) => new TextEncoder().encode(text);
const theirs = (b) => crypto.createHash('sha256').update(b).digest('hex');
const some = (n, seed = 1) => { let x = seed; return Uint8Array.from({ length: n }, () => { x = (x * 1103515245 + 12345) % 2147483648; return (x >> 16) & 255; }); };
const threw = async (work) => { try { await work(); return null; } catch (e) { return e; } };

(async () => {
  console.log('--- the sum ---');
  // FIPS 180-4's own two, and of nothing.
  check('of the standard\'s examples', [D.sumOf(bytes('abc')), D.sumOf(bytes('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')), D.sumOf(bytes(''))],
    ['ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855']);
  const wrong = [];
  for (let n = 0; n < 200; n++) if (D.sumOf(some(n, n + 1)) !== theirs(some(n, n + 1))) wrong.push(n);
  check('of every length up to 200 bytes, as Node has it', wrong, []);
  const large = some(3e6 + 17);
  check('of three megabytes', D.sumOf(large), theirs(large));
  check('  and of a part of a longer row of bytes, that part alone', D.sumOf(large.subarray(5, 1005)), theirs(large.slice(5, 1005)));

  console.log('\n--- its name ---');
  const sum = D.sumOf(bytes('abc'));
  check('a database in a record, with the beginning of its sum', D.named('thermo.dat', sum), 'thermo.dat, SHA-256 ba7816bf8f01');
  check('  and one that has none, the page\'s own', D.named('phreeqc.dat', ''), 'phreeqc.dat');
  check('  taken apart again, a name with commas in it too', ['thermo.dat, SHA-256 ba7816bf8f01', 'phreeqc.dat', 'one, two.dat', 'one, two.dat, SHA-256 ba7816bf8f01', ' x.dat '].map(D.readName),
    [{ name: 'thermo.dat', sum: 'ba7816bf8f01' }, { name: 'phreeqc.dat', sum: '' }, { name: 'one, two.dat', sum: '' }, { name: 'one, two.dat', sum: 'ba7816bf8f01' }, { name: 'x.dat', sum: '' }]);

  // As PHREEQC's text of a water begins (rtm-phreeqc.js), and as one that a reader has written does.
  const made = (said) => `# Well 3 as PHREEQC leaves it, written on 2026-12-26.\n# Database: ${said}.\n# PHREEQC: 25 C\n\n<SETTINGS>\n`;
  check('the database that a model text names, as it names it', [made(D.named('thermo.dat', sum)), made('phreeqc.dat').replace(/\n/g, '\r\n'), '# Database of mine: x.\nA + B => C, k = 1\n', ''].map(D.inText),
    ['thermo.dat, SHA-256 ba7816bf8f01', 'phreeqc.dat', '', '']);

  console.log('\n--- kept ---');
  const idb = standIn();
  const store = D.openStore(idb);
  check('nothing at first', [await store.list(), await store.bytes('thermo.dat'), store.keeps()], [[], null, true]);
  const own = bytes('SOLUTION_MASTER_SPECIES\nH H+ -1 H 1.008\n# å and a byte that is no UTF-8:');
  const odd = Uint8Array.from([...own, 0xe5]);
  const kept = await store.keep({ name: 'thermo.dat', bytes: odd, date: 1700000000000 }, 1750000000000);
  check('kept: its name, size, date and sum, and when', kept, { name: 'thermo.dat', size: odd.length, date: 1700000000000, sum: theirs(odd), at: 1750000000000 });
  await store.keep({ name: 'a.dat', bytes: bytes('another') }, 1750000000001);
  const next = D.openStore(idb);
  check('there at the next visit, by their names', (await next.list()).map((d) => [d.name, d.size, d.date]), [['a.dat', 7, null], ['thermo.dat', odd.length, 1700000000000]]);
  check('  byte for byte', [...await next.bytes('thermo.dat')], [...odd]);
  check('  as an ArrayBuffer, which every browser takes, a private window\'s too', [...idb.shelf('bytes').values()].map((r) => r.bytes instanceof ArrayBuffer), [true, true]);
  check('  and the list has no bytes in it', Object.keys((await next.list())[0]), ['name', 'size', 'date', 'sum', 'at']);
  const long = some(1000);
  await next.keep({ name: 'part.dat', bytes: long.subarray(100, 200) });
  check('of a part of a longer row of bytes, that part alone', [idb.shelf('bytes').get(theirs(long.slice(100, 200))).bytes.byteLength, [...await next.bytes('part.dat')].length], [100, 100]);
  await next.forget('part.dat');

  console.log('\n--- in the place of another, and taken away ---');
  const other = bytes('a newer file of that name');
  await next.keep({ name: 'thermo.dat', bytes: other });
  check('another file of that name takes its place, and the bytes of the one before go', [[...await next.bytes('thermo.dat')], (await next.list()).length, idb.shelf('bytes').size], [[...other], 2, 2]);
  await next.keep({ name: 'thermo.dat', bytes: other });
  check('the same once more changes nothing', [(await next.list()).length, idb.shelf('bytes').size, [...await next.bytes('thermo.dat')]], [2, 2, [...other]]);
  await next.keep({ name: 'copy.dat', bytes: other });
  check('one file by two names lies here once', [(await next.list()).length, idb.shelf('bytes').size], [3, 2]);
  await next.forget('thermo.dat');
  check('  and is there by the one when the other is taken away', [await next.bytes('thermo.dat'), [...await next.bytes('copy.dat')]], [null, [...other]]);
  await next.forget('copy.dat');
  await next.forget('a.dat');
  await next.forget('never.dat');
  check('all taken away, nothing is left', [await next.list(), idb.shelf('bytes').size], [[], 0]);

  console.log('\n--- where that cannot be ---');
  const shut = D.openStore(standIn({ refuse: true }));
  const no = await threw(() => shut.keep({ name: 'thermo.dat', bytes: own }));
  check('a browser that keeps nothing: said, and nothing taken for kept', [no && no.refused, no && no.message, await shut.list(), shut.keeps()], [true, 'this browser lets the page keep nothing', [], false]);
  const none = D.openStore(null);
  check('  and one without a store at all', [(await threw(() => none.keep({ name: 'x', bytes: own }))).refused, await none.list(), await none.bytes('x')], [true, [], null]);
  // Room for one on a shelf: the second does not fit, and the first is as it was.
  const small = standIn({ room: 1 });
  const tight = D.openStore(small);
  await tight.keep({ name: 'thermo.dat', bytes: own, date: 5 }, 6);
  const full = await threw(() => tight.keep({ name: 'other.dat', bytes: other }));
  check('no room for another: said, and the one kept before is as it was', [full && full.name, (await tight.list()).map((d) => d.name), [...await tight.bytes('thermo.dat')]], ['QuotaExceededError', ['thermo.dat'], [...own]]);
  const again = await threw(() => tight.keep({ name: 'thermo.dat', bytes: other }));
  check('  nor for a newer file of the same name, whose place the one before keeps', [again && again.name, [...await tight.bytes('thermo.dat')], small.shelf('bytes').size], ['QuotaExceededError', [...own], 1]);
  // Bytes in, and no room for their entry in the list: they do not stay behind.
  const half = standIn();
  const mean = D.openStore(half);
  await mean.keep({ name: 'thermo.dat', bytes: own });
  const { open } = half;
  half.open = () => { const req = open(); setTimeout(() => { const db = req.result; const { transaction } = db; db.transaction = (shelf, mode) => { if (shelf === 'about' && mode === 'readwrite') throw Object.assign(new Error('no room'), { name: 'QuotaExceededError' }); return transaction.call(db, shelf, mode); }; }, 0); return req; };
  const cut = await threw(() => D.openStore(half).keep({ name: 'other.dat', bytes: other }));
  check('  the bytes of one that could not be listed do not stay behind', [cut && cut.name, half.shelf('bytes').size, (await mean.list()).length], ['QuotaExceededError', 1, 1]);
  half.open = open;
  // What a browser has lost, or changed.
  const lost = standIn();
  const poor = D.openStore(lost);
  await poor.keep({ name: 'thermo.dat', bytes: own });
  const at = lost.shelf('bytes').get(theirs(own));
  lost.shelf('bytes').set(theirs(own), { ...at, bytes: bytes('SOLUTION_MASTER_SPECIES\nH H+ -1 H 1.009\n').buffer });
  check('bytes that are not those that were kept are not given for them', await poor.bytes('thermo.dat'), null);
  lost.shelf('bytes').clear();
  check('  nor is one whose bytes are gone', await poor.bytes('thermo.dat'), null);
  lost.shelf('about').set('junk', { id: 'junk' });
  check('  and what is no entry is not listed', (await poor.list()).map((d) => d.name), ['thermo.dat']);

  console.log(`\n${checks - failed.length} of ${checks} checks passed`);
  if (failed.length) { console.log(`FAILED: ${failed.join('; ')}`); process.exitCode = 1; }
})();

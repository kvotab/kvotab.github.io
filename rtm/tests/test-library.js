#!/usr/bin/env node
/* The reader's own models (rtm/js/rtm-library.js): what is taken for a model, what is said of one at a glance, the names,
   and the store on a stand-in for the browser's IndexedDB that does no more than the store asks of it.

       node rtm/tests/test-library.js [-v]
*/
'use strict';

const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const RtmLibrary = require(path.join(ROOT, 'rtm/js/rtm-library.js'));
const RtmModel = require(path.join(ROOT, 'rtm/js/rtm-model.js'));
const { RTM_EXAMPLES } = require(path.join(ROOT, 'rtm/js/rtm-examples.js'));
const { RTM_DEFAULT_MODEL } = require(path.join(ROOT, 'rtm/js/rtm-default.js'));

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}

const { isModel, factsOf, uniqueName, fileNames, bareName, inOrder, ALL_SAVED, openStore } = RtmLibrary;

/** IndexedDB, as much of it as the store uses; `refuse` for a browser that opens nothing, `room` for how many models fit. */
function standIn({ refuse = false, room = Infinity } = {}) {
  const kept = new Map();
  const later = (f) => { setTimeout(f, 0); };
  let made = 0;
  const opened = [];
  const connection = () => ({
    shut: false,
    createObjectStore() { made += 1; },
    close() { this.shut = true; },
    transaction() {
      if (this.shut) throw Object.assign(new Error('it is closed'), { name: 'InvalidStateError' });
      const t = { error: null };
      const work = [];
      t.objectStore = () => ({
        getAll() { const r = {}; work.push((now) => { r.result = [...now.values()].map((m) => ({ ...m })); }); return r; },
        put(m) { const copy = { ...m }; work.push((now) => { now.set(copy.id, copy); }); return {}; },
        delete(id) { work.push((now) => { now.delete(id); }); return {}; },
      });
      later(() => {
        const now = new Map(kept);
        for (const f of work) f(now);
        if (now.size > room) { t.error = Object.assign(new Error('no room'), { name: 'QuotaExceededError' }); t.onabort(); return; }
        kept.clear();
        for (const [k, v] of now) kept.set(k, v);
        t.oncomplete();
      });
      return t;
    },
  });
  return {
    kept,
    opened,
    made: () => made,
    open() {
      const req = {};
      later(() => {
        if (refuse) { req.error = new Error('not here'); req.onerror(); return; }
        req.result = connection();
        opened.push(req.result);
        if (!made) req.onupgradeneeded();
        req.onsuccess();
      });
      return req;
    },
  };
}

(async () => {
  console.log('\n--- what is taken for a model ---');
  check('every example and the built-in model is one', [RTM_DEFAULT_MODEL, ...RTM_EXAMPLES.map((e) => e.text)].every(isModel), true);
  check('a note, a table and nothing at all are not', ['', null, 'Notes on <SPECIES> and the rest', 't,c\n0,1\n'].map(isModel),
    [false, false, false, false]);
  check('its section written small, with blanks and a comment after it, is', isModel('# x\n  < species >  # the names\nA 1\n'), true);

  console.log('\n--- at a glance ---');
  check('a batch: its species, its reactions, how long', factsOf('<SETTINGS>\nMODE = batch\nTEND = 20\nTIME_UNIT = day\n\n<SPECIES>\nA 1 # one\n# B 2\n\nB 0\n<REACTIONS>\nA => B, k = 1\n'),
    ['2 species', '1 reaction', 'one stirred cell, 20 d']);
  check('a column: its cells and its relations; a time written with its unit as written',
    factsOf('<SPECIES>\nA 1\n<EQUILIBRIUM>\nA <=> B, K = 1\nB <=> C, K = 1\n<SETTINGS>\nMODE = transport\nCELLS = 50\nTEND = 1e5 a\n'),
    ['1 species', '2 equilibria', 'a column of 50 cells, 100,000 a']);
  check('  a time in the largest unit it fills, to three figures; one that is no plain number as it is written',
    ['127019340', '90', '0.25', '1d6 a', '36 h', '2*DAY'].map((t) => factsOf(`<SPECIES>\nA 1\n<SETTINGS>\nTEND = ${t}\n`)[1].split(', ').slice(1).join(', ')),
    ['4.03 a', '1.5 min', '0.25 s', '1,000,000 a', '1.5 d', '2*DAY']);
  check('nothing said of the mode or the time: as the compiler has them', [factsOf('<SPECIES>\nA 1\n'),
    RtmModel.SETTINGS.MODE.def, RtmModel.SETTINGS.CELLS.def, RtmModel.SETTINGS.TEND.def, RtmModel.SETTINGS.TIME_UNIT.def],
  [['1 species', 'one stirred cell, 1 s'], 'batch', 20, 1, 'second']);
  {
    // Against the compiler, on every example: the species counted by lines are the ones the text writes.
    const off = [];
    for (const e of RTM_EXAMPLES) {
      const m = RtmModel.compile(e.text);
      const said = factsOf(e.text);
      const n = Number(/^([\d,]+) species/.exec(said[0])[1].replace(/,/g, ''));
      const each = m.nspecies / m.allCells;
      const column = (m.settings.MODE === 'transport');
      const where = column ? new RegExp(`^a column of ${m.settings.CELLS} cells, `) : /^one stirred cell, /;
      if (n > each || n < 0.6 * each || !where.test(said[said.length - 1])) off.push([e.id, n, each, said[said.length - 1]]);
    }
    check('every example: a stirred cell or a column of as many cells as the compiler finds, and no more species than it has', off, []);
  }

  console.log('\n--- the names ---');
  check('a name not taken is itself, tidied', uniqueName('  Case   one ', ['Case two']), 'Case one');
  check('one taken gets a number, the first that is free, capitals aside', uniqueName('Case', ['case', 'CASE 2', 'Case 4']), 'Case 3');
  check('none at all is still a name', uniqueName('   ', []), 'A model');
  check('file names: what no system takes left out, .rtm once, no two the same',
    fileNames([{ name: 'a/b: c?' }, { name: 'A b c' }, { name: 'x.rtm' }, { name: '...' }, { name: '' }, { name: 'Å → ö' }]),
    ['a b c.rtm', 'A b c 2.rtm', 'x.rtm', 'model.rtm', 'model 2.rtm', 'Å → ö.rtm']);

  check('a file\'s name as a model\'s: without its folders and what it ends in', ['set/a/one.rtm', 'C:\\models\\two.v2.txt', 'three', ''].map(bareName),
    ['one', 'two.v2', 'three', '']);
  check('files that came together stand by their names, 2 before 10, whatever folder each is in',
    inOrder(['b/case 10.rtm', 'case 2.rtm', 'a/Case 1.rtm', 'z.txt', 'a/case 11.rtm'].map((name) => ({ name }))).map((f) => f.name),
    ['a/Case 1.rtm', 'case 2.rtm', 'b/case 10.rtm', 'a/case 11.rtm', 'z.txt']);
  check('  but those of the .zip of all the models as they stood, and first',
    inOrder([{ name: 'n 2' }, { name: 'z', stood: true }, { name: 'n 1' }, { name: 'a', stood: true }]).map((f) => f.name), ['z', 'a', 'n 1', 'n 2']);
  check('  and what that .zip says of itself is what any reader of a .zip can show', /^[ -~]{10,200}$/.test(ALL_SAVED), true);

  console.log('\n--- the store ---');
  {
    const idb = standIn();
    const store = openStore(idb);
    check('empty to begin with', await store.all(), []);
    await store.put([{ id: 'a', name: 'A', text: 'x', at: 1, picture: '' }, { id: 'b', name: 'B', text: 'y', at: 3, picture: '' }]);
    await store.put([{ id: 'c', name: 'C', text: 'z', at: 2, picture: '' }]);
    check('what is put is there, the latest first', (await store.all()).map((m) => m.id), ['b', 'c', 'a']);
    await store.put([{ id: 'a', name: 'A again', text: 'x2', at: 4, picture: '' }]);
    check('one put again takes its own place', (await store.all()).map((m) => `${m.id} ${m.name}`), ['a A again', 'b B', 'c C']);
    await store.remove(['b', 'nowhere']);
    check('one removed is gone', (await store.all()).map((m) => m.id), ['a', 'c']);
    check('the next visit finds them, the store made once', [(await openStore(idb).all()).map((m) => m.id), idb.made(), store.keeps()],
      [['a', 'c'], 1, true]);
    idb.kept.set('d', { id: 'd', name: 'no text' });
    check('what is not a model is passed over', (await store.all()).map((m) => m.id), ['a', 'c']);
    // A later page in another tab wants the store, or the browser shuts it: let go of, and opened again when it is next needed.
    const n = idb.opened.length;
    const mine = idb.opened[0];
    mine.onversionchange();
    const again = (await store.all()).map((m) => m.id);
    idb.opened[n].close();
    idb.opened[n].onclose();
    check('asked by another tab to let go of it, or shut by the browser, it is opened again when it is needed',
      [mine.shut, again, (await store.all()).map((m) => m.id), idb.opened.length - n, store.keeps()], [true, ['a', 'c'], ['a', 'c'], 2, true]);
  }
  {
    const store = openStore(standIn({ room: 2 }));
    await store.put([{ id: 'a', name: 'A', text: 'x', at: 1 }]);
    let why = '';
    try { await store.put([{ id: 'b', name: 'B', text: 'y', at: 2 }, { id: 'c', name: 'C', text: 'z', at: 3 }]); } catch (e) { why = e.name; }
    check('no room: none of them is kept, what was there still is, and it is said', [why, (await store.all()).map((m) => m.id), store.keeps()],
      ['QuotaExceededError', ['a'], true]);
  }
  for (const [what, idb] of [['a browser that opens nothing', standIn({ refuse: true })], ['one with no such store', null]]) {
    const store = openStore(idb);
    await store.all();
    await store.put([{ id: 'a', name: 'A', text: 'x', at: 1 }, { id: 'b', name: 'B', text: 'y', at: 2 }]);
    await store.remove(['a']);
    check(`${what}: held for the visit, and it says so`, [(await store.all()).map((m) => m.id), store.keeps()], [['b'], false]);
  }

  console.log(`\n${checks - failures.length} of ${checks} checks passed`);
  if (failures.length) { console.log(`failed: ${failures.join(', ')}`); process.exitCode = 1; }
})();

#!/usr/bin/env node
/* Earlier versions of the text, the last run and the runs kept to compare with (rtm/js/rtm-history.js): which texts are one
   more version, which go as they grow old and many, and the store on a stand-in for the browser's.

       node rtm/tests/test-history.js [-v]
*/
'use strict';

const path = require('path');

const RtmHistory = require(path.join(__dirname, '..', 'js/rtm-history.js'));
const standIn = require('./stand-in-store.js');

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}

const { WHY, isNew, isDue, saysMore, letGo, roomFor, sizeOf, openStore, MOST, ROOM, RUN_ROOM, TYPED_EVERY, BESIDE, BESIDE_ROOM, OF_BESIDE } = RtmHistory;
const HOUR = 3600e3;
const DAY = 24 * HOUR;
// Half past two in the afternoon: the hours and the days before it are whole ones.
const NOW = Date.UTC(2026, 11, 26, 14, 30);
let n = 0;
const version = (ago, text, title = 'A model', why = 'run') => ({ id: `v${++n}`, at: NOW - ago, title, text, why });

(async () => {
  console.log('\n--- one more version ---');
  const list = [version(HOUR, '<SPECIES>\nA 1\n'), version(2 * HOUR, '<SPECIES>\nA 2\n')];
  check('a text not kept is one', isNew(list, '<SPECIES>\nA 3\n'), true);
  check('one kept is none, nor with other blanks at its lines\' ends and its own', ['<SPECIES>\nA 2\n', '<SPECIES>  \nA 2\t\n\n\n', '<SPECIES>\r\nA 1'].map((t) => isNew(list, t)),
    [false, false, false]);
  check('blanks within a line count, for a table is read by them', isNew(list, '<SPECIES>\nA  2\n'), true);
  check('nothing written is no version', ['', '  \n\n', null].map((t) => isNew(list, t)), [false, false, false]);
  check('what is being written is kept once the last version is some minutes old, and once',
    [isDue([version(TYPED_EVERY - 1, 'x')], 'y', NOW), isDue([version(TYPED_EVERY + 1, 'x')], 'y', NOW), isDue([version(HOUR, 'y')], 'y', NOW), isDue([], 'y', NOW)],
    [false, true, false, true]);
  check('  a clock put back does not stop it', isDue([version(-DAY, 'x')], 'y', NOW), true);

  console.log('\n--- which go ---');
  {
    const day = Array.from({ length: 40 }, (_, i) => version(i * 20 * 60e3, `t${i}`));
    check('of the last day all are kept', letGo(day, NOW), []);
    const same = [version(1, 'A 1'), version(HOUR, 'A 2'), version(2 * HOUR, 'A 1  \n')];
    check('a text kept twice, the older goes', letGo(same, NOW), [same[2].id]);
    // Three days back, twelve minutes apart: two whole hours of them.
    const back = Array.from({ length: 10 }, (_, i) => version(3 * DAY + 30 * 60e3 + (i + 1) * 12 * 60e3 - 1, `b${i}`));
    const left = back.filter((v) => !letGo(back, NOW).includes(v.id));
    check('of the days before it the last of each hour', left.map((v) => new Date(v.at).toISOString().slice(11, 16)), ['13:48', '12:48']);
    const two = [version(3 * DAY, 'b1', 'One'), version(3 * DAY + 60e3, 'b2', 'Two'), version(3 * DAY + 120e3, 'b3', 'One')];
    check('  for each model', letGo(two, NOW), [two[2].id]);
    const old = [0, 5, 10, 30].map((h) => version(40 * DAY + h * HOUR, `o${h}`));
    check('from a month back the last of each day', letGo(old, NOW), [old[1].id, old[2].id]);
  }
  {
    const many = Array.from({ length: MOST + 5 }, (_, i) => version(i * 60e3, `m${i}`));
    check(`never more than ${MOST}, the oldest going`, letGo(many, NOW), many.slice(MOST).map((v) => v.id));
    const big = Array.from({ length: 5 }, (_, i) => version(i * 60e3, String(i).repeat(ROOM / 4 - 100)));
    check('nor more than there is room for, a small one still going in where a large one does not', letGo([...big, version(HOUR, 'small')], NOW), [big[4].id]);
    check('in whatever order they come', letGo([...many].reverse(), NOW).sort(), many.slice(MOST).map((v) => v.id).sort());
  }
  {
    // Out of a file: beside what is kept here, of which nothing goes.
    const here = [version(HOUR, 'h1'), version(3 * DAY + 60e3, 'h2', 'One')];
    const more = [version(2 * HOUR, 'h1  '), version(3 * DAY + 120e3, 'f1', 'One'), version(3 * DAY + 60e3, 'f2', 'Two'), version(0, 'f3'), version(1, '\n'), version(5 * DAY, 'f3')];
    check('there is room for a text that is not here, and once', roomFor(here, more, NOW).map((v) => v.text), ['f3', 'f2']);
    check('  none for one of an hour that has its version, though that be older', [roomFor([here[1]], [version(3 * DAY, 'later', 'One')], NOW), letGo([here[1], version(3 * DAY, 'later', 'One')], NOW)], [[], [here[1].id]]);
    const full = Array.from({ length: MOST - 1 }, (_, i) => version(i * 60e3, `f${i}`));
    check('  and where they are nearly as many as there may be, for the latest of them', roomFor(full, [version(9, 'x1'), version(5, 'x2')], NOW).map((v) => v.text), ['x2']);
    check('  nor any that would take more than there is room for', roomFor([version(0, 'a'.repeat(ROOM - 10))], [version(0, 'b'.repeat(11)), version(0, 'c')], NOW).map((v) => v.text), ['c']);
  }
  check('a text run after it was written, or as the page was left, is told as run; one that was run stays so', [saysMore('run', 'typed'), saysMore('run', 'open'),
    saysMore('open', 'left'), saysMore('left', 'typed'), saysMore('typed', 'run'), saysMore('run', 'run')], [true, true, true, false, false, false]);
  check('each reason has its words', Object.values(WHY).every((w) => /^[a-z]/.test(w) && !w.endsWith('.')), true);

  console.log('\n--- the store ---');
  {
    const idb = standIn();
    const store = openStore(idb);
    check('empty to begin with', [await store.versions(), await store.run('t1', 'x')], [[], null]);
    await store.keep(version(HOUR, 'one'));
    await store.keep(version(1, 'two'));
    await store.keep(version(0, 'one '));
    check('what is kept is there, the latest first, and once', (await store.versions()).map((v) => v.text), ['one ', 'two']);
    check('the next visit finds them, the shelves made once', [(await openStore(idb).versions()).map((v) => v.text), idb.made(), store.keeps()], [['one ', 'two'], 2, true]);
    await store.forget([(await store.versions())[0].id]);
    check('one forgotten is gone', (await store.versions()).map((v) => v.text), ['two']);
    idb.shelf('versions').set('odd', { id: 'odd', at: 'noon' });
    check('what is no version is passed over', (await store.versions()).map((v) => v.text), ['two']);
    check('more of them out of a file: those that there is a place for are put there, and named', [(await store.bring([version(5, 'two'), version(7, 'three')], NOW)).map((v) => v.text), (await store.versions()).map((v) => v.text)], [['three'], ['two', 'three']]);
  }
  {
    const store = openStore(standIn());
    const run = (id, ago, text, points = 10) => ({ id, at: NOW - ago, text, solver: { method: 'ndf' }, result: { t: new Float64Array(points), states: new Float64Array(points * 3), n: points, width: 3 } });
    check('a run kept: this tab\'s own before a later one of another tab\'s', [await store.keepRun(run('t1', HOUR, 'x')), await store.keepRun(run('t2', 1, 'x')), (await store.run('t1', 'x')).id, (await store.run('t9', 'x')).id],
      [true, true, 't1', 't2']);
    check('  and never one of another text', await store.run('t1', 'y'), null);
    const back = await store.run('t1', 'x');
    check('  its numbers as they were', [back.result.states.length, back.result.n, back.solver.method], [30, 10, 'ndf']);
    for (const [i, id] of ['t3', 't4', 't5'].entries()) await store.keepRun(run(id, -i, id));
    check('those of the last three tabs are kept', [await store.run('t1', 'x'), await store.run('t2', 'x'), (await store.run('t3', 't3')).id], [null, null, 't3']);
    await store.keepRun(run('old', 9 * DAY, 'old'));
    check('  one made long ago, out of a file, is among them, and the oldest of the others goes', [((await store.run('old', 'old')) || {}).id, await store.run('t3', 't3'), (await store.run('t4', 't4')).id, (await store.runs()).length], ['old', null, 't4', 3]);
    check('one too large is not kept, and the tab\'s last goes, which is not of it', [sizeOf(run('t5', 0, 'z', 3e6)) > RUN_ROOM, await store.keepRun(run('t5', 0, 'z', 3e6)), await store.run('t5', 't5')], [true, false, null]);
    await store.forgetRuns();
    check('all of them forgotten', await store.run('t4', 't4'), null);
  }
  {
    const idb = standIn();
    const store = openStore(idb);
    const run = (id, ago, text, points = 10) => ({ id, at: NOW - ago, text, result: { t: new Float64Array(points), states: new Float64Array(points * 3), n: points, width: 3 } });
    const kept = (i, more) => ({ ...run(`${OF_BESIDE}${i}`, (10 - i) * HOUR, `k${i}`), name: '', ...more });
    const names = async (of = store) => (await of.beside()).map((r) => r.id.slice(OF_BESIDE.length));
    check('runs kept to compare with: none to begin with', await names(), []);
    for (let i = 1; i <= BESIDE; i += 1) await store.putBeside(kept(i));
    check(`  ${BESIDE} of them, the latest first`, await names(), ['4', '3', '2', '1']);
    check('  a fifth, and the oldest goes', [await store.putBeside(kept(5)), await names()], [true, ['5', '4', '3', '2']]);
    check('  one given a name is written in its own place', [await store.putBeside(kept(3, { name: 'more clay' })), await names(), (await store.beside()).map((r) => r.name)],
      [true, ['5', '4', '3', '2'], ['', '', 'more clay', '']]);
    check('  the next visit finds them, whichever tab it is, their numbers as they were', [await names(openStore(idb)), (await openStore(idb).beside())[0].result.states.length], [['5', '4', '3', '2'], 30]);
    check('  and only those it does not know, where it knows some', (await store.beside([`${OF_BESIDE}5`, `${OF_BESIDE}3`])).map((r) => r.text), ['k4', 'k2']);
    check('  one too large is not kept, and the others stay', [sizeOf(run('x', 0, 'x', 1.1e6)) > BESIDE_ROOM, await store.putBeside({ ...run(`${OF_BESIDE}9`, 0, 'x', 1.1e6) }), await names()], [true, false, ['5', '4', '3', '2']]);
    await store.putBeside(kept(0));
    check('  one older than all of them, out of a file, stays as it is kept', await names(), ['5', '4', '3', '0']);
    await store.forgetBeside([`${OF_BESIDE}0`]);
    await store.putBeside(kept(2));
    for (const [i, id] of ['t1', 't2', 't3', 't4'].entries()) await store.keepRun(run(id, -i, 'k5'));
    check('the last runs of the tabs are kept beside them, and neither takes the room or the place of the other',
      [(await store.runs()).length, await names(), (await store.run('none', 'k5')).id, await store.run('none', 'k4')], [3, ['5', '4', '3', '2'], 't4', null]);
    await store.forgetRuns();
    check('  the last runs forgotten, the kept ones stay', [await store.runs(), await names()], [[], ['5', '4', '3', '2']]);
    await store.forgetBeside([`${OF_BESIDE}4`, `${OF_BESIDE}2`]);
    check('  and one of them forgotten, the others stay', await names(), ['5', '3']);
  }
  {
    const store = openStore(standIn({ refuse: true }));
    await store.versions();
    await store.keep(version(0, 'one'));
    check('a browser that keeps nothing: held for the visit, and it says so', [(await store.versions()).map((v) => v.text), store.keeps()], [['one'], false]);
  }

  console.log(`\n${checks - failures.length} of ${checks} checks passed`);
  if (failures.length) { console.log(`failed: ${failures.join(', ')}`); process.exitCode = 1; }
})();

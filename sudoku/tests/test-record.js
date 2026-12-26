#!/usr/bin/env node
/*
  What sudoku.html keeps, in Node (SU_RECORD, sudoku/js/sudoku-record.js):
  days and months counted and stepped, the daily puzzles of any day (the
  rule written again here, so that a change to it shows), the streak, which
  days were solved on the day and which later, the games worth offering
  again, how one is kept and how many, and the next puzzle of a level to
  play, the history of games solved, what is counted when one is and what a
  time means beside the earlier ones, the address of a game's puzzle, from
  its start and as it stands, and what an address says, and the progress
  file: written, read back whole, and every field of a broken or hostile one
  checked.

      node sudoku/tests/test-record.js
*/
'use strict';
const path = require('path');
const { isDeepStrictEqual } = require('util');
const ROOT = path.resolve(__dirname, '../..');
const R = require(path.join(ROOT, 'sudoku/js/sudoku-record.js'));
const C = require(path.join(ROOT, 'sudoku/js/sudoku-core.js'));

let checks = 0, failures = 0;
function check(label, ok, detail) {
  checks++;
  if (!ok) { failures++; console.log(`FAIL  ${label}${detail !== undefined ? ': ' + detail : ''}`); } else console.log(`ok    ${label}`);
}
const section = (name) => console.log(`\n# ${name}`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── Days ──────────────────────────────────────────────────────────────────
section('days');
check('a moment\'s day is the visitor\'s own', R.dayKey(new Date(2026, 11, 22, 23, 59)) === '2026-12-22' && R.dayKey(new Date(2027, 0, 1, 0, 0)) === '2027-01-01');
check('a real day is a day', R.isDay('2026-12-22') && R.isDay('2024-02-29'));
check('no day that the calendar has not', !R.isDay('2026-02-29') && !R.isDay('2026-13-01') && !R.isDay('2026-12-32') && !R.isDay('22-12-2026') && !R.isDay(20261222) && !R.isDay(''));
check('a day on: over a month\'s and a year\'s end', R.addDays('2026-12-31', 1) === '2027-01-01' && R.addDays('2026-11-30', 1) === '2026-12-01');
check('a day back: over a leap day', R.addDays('2024-03-01', -1) === '2024-02-29' && R.addDays('2025-03-01', -1) === '2025-02-28');
check('days counted apart', R.dayNumber('2027-01-01') - R.dayNumber('2026-12-22') === 10);
let walk = '2026-11-29', ok = true;
for (let k = 0; k < 800; k++) { const next = R.addDays(walk, 1); if (R.dayNumber(next) !== R.dayNumber(walk) + 1 || !R.isDay(next)) ok = false; walk = next; }
check('800 days stepped one by one, each a real day', ok);
check('a month on and back over a year\'s end', R.addMonths('2026-12', 1) === '2027-01' && R.addMonths('2027-01', -1) === '2026-12' && R.addMonths('2026-11', -11) === '2025-12' && R.addMonths('2026-11', 13) === '2027-12');
check('a day\'s month', R.monthOf('2026-12-22') === '2026-12');

// ── The daily puzzles ────────────────────────────────────────────────────
section('the daily puzzles');
// The rule as the page has always had it, written again.
const OLD = (key, tier, count) => {
  const level = { easy: 2, hard: 4, expert: 5 }[tier];
  const day = Math.round(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / 86400000);
  const offset = { easy: 1234, hard: 4321, expert: 2468 }[tier];
  return { level, n: ((day * 7919 + offset) % count + count) % count + 1 };
};
let agree = true, inRange = true;
let day = '2026-11-29';
for (let k = 0; k < 1000; k++, day = R.addDays(day, 1)) {
  for (const [tier] of R.TIERS) {
    const a = R.dailyRef(day, tier, 10000), b = OLD(day, tier, 10000);
    if (!same(a, b)) agree = false;
    if (a.n < 1 || a.n > 10000) inRange = false;
  }
}
check('every day\'s three puzzles are the ones the page has always given', agree);
check('...each a number of the library', inRange);
check('the tiers are Easy, Hard and Expert', same(R.TIERS, [['easy', 2], ['hard', 4], ['expert', 5]]));
check('a smaller library still gives a number in it', R.dailyRef('2026-12-22', 'hard', 7).n >= 1 && R.dailyRef('2026-12-22', 'hard', 7).n <= 7);
check('the archive starts on the page\'s first day', R.DAILY_FIRST === '2026-11-29' && R.isDay(R.DAILY_FIRST));
const noon = (key) => new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10), 12).getTime();
check('finished on its day: on the day', R.onItsDay('2026-12-22', noon('2026-12-22')) && R.onItsDay('2026-12-22', new Date(2026, 11, 22, 23, 59, 59).getTime()));
check('finished after midnight: later', !R.onItsDay('2026-12-22', new Date(2026, 11, 23, 0, 0, 1).getTime()) && !R.onItsDay('2026-12-22', noon('2027-01-05')));
const daily = { '2026-12-18': { easy: 300 }, '2026-12-19': { hard: 900 }, '2026-12-20': { easy: 200, expert: 1500 }, '2026-12-14': { easy: 100 }, '2026-12-15': { easy: 100 } };
check('a streak runs on to yesterday', same(R.streak(daily, '2026-12-21'), { current: 3, best: 3 }));
check('...and to today', same(R.streak(daily, '2026-12-20'), { current: 3, best: 3 }));
check('a day missed ends it', same(R.streak(daily, '2026-12-22'), { current: 0, best: 3 }));
check('the best streak is the longest run', same(R.streak(Object.assign({}, daily, { '2026-12-16': { easy: 1 }, '2026-12-17': { easy: 1 } }), '2026-12-25'), { current: 0, best: 7 }));
check('days with nothing solved and keys that are no day do not count', same(R.streak({ '2026-12-20': {}, 'x': { easy: 1 }, '2026-12-21': { easy: 9 } }, '2026-12-21'), { current: 1, best: 1 }));
check('no days: no streak', same(R.streak({}, '2026-12-21'), { current: 0, best: 0 }) && same(R.streak(undefined, '2026-12-21'), { current: 0, best: 0 }));
check('a day that has not come (a clock was wrong) does not end it, nor count', same(R.streak(Object.assign({}, daily, { '2027-03-01': { easy: 5 } }), '2026-12-21'), { current: 3, best: 3 }) && same(R.streak({ '2026-12-22': { easy: 5 } }, '2026-12-21'), { current: 0, best: 0 }));
const late = { '2026-12-19': { easy: 400 } };
check('a day\'s tiers: on the day, later, or not', same(R.dayState(daily, late, '2026-12-19'), { easy: 'late', hard: 'day', expert: '' }));
check('...on the day wins over later', same(R.dayState({ d: 1 }, {}, 'x'), { easy: '', hard: '', expert: '' }) && R.dayState({ '2026-12-01': { easy: 1 } }, { '2026-12-01': { easy: 2 } }, '2026-12-01').easy === 'day');

// ── Games left half done ─────────────────────────────────────────────────
section('games left half done');
const G = '53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79';
const blank = { id: 'lib:2:1', givens: G, values: G, notes: Array(81).fill('0').join(','), colours: '0'.repeat(81), at: 5 };
check('opened and left at once: not worth offering', !R.touched(blank));
check('a digit of the player\'s: worth it', R.touched(Object.assign({}, blank, { values: '534' + G.slice(3) })));
check('a note: worth it', R.touched(Object.assign({}, blank, { notes: blank.notes.replace(/^0/, '1a') })));
check('a colour: worth it', R.touched(Object.assign({}, blank, { colours: '3' + blank.colours.slice(1) })));
check('nothing of a game: not', !R.touched(null) && !R.touched({}) && !R.touched({ givens: 5 }));
const noted = Object.assign({}, blank, { notes: Array.from(C.candidates(C.parse(G)), (m) => m.toString(36)).join(',') });
check('notes the game was given at its start (no move in it): not', !R.touched(Object.assign({}, noted, { undo: [] })) && R.touched(Object.assign({}, noted, { undo: [[[0, 'n', 0, 46]]] })));
check('...but any others, whether its moves are known or not', R.touched(Object.assign({}, noted, { undo: [], notes: noted.notes.replace(/[1-9a-z]/, '1') })) && R.touched(Object.assign({}, blank, { undo: [], notes: blank.notes.replace(/^0/, '1a') })));
check('the board alone tells whether anything has been done in it', !R.begun(blank) && !R.begun(noted) && !R.begun(Object.assign({}, noted, { undo: [[[0, 'n', 0, 46]]] })) && !R.begun(null) && !R.begun({ givens: 5 })
  && [{ values: '534' + G.slice(3) }, { colours: '3' + blank.colours.slice(1) }, { marks: '1' + ',0'.repeat(80) }, { notes: blank.notes.replace(/^0/, '1a') }].every((x) => R.begun(Object.assign({}, noted, x))));
check('a digit rubbed out again, and nothing else: not', !R.touched(Object.assign({}, blank, { undo: [[[2, 'v', 0, 4]], [[2, 'v', 4, 0]]] })));
const games = {
  a: Object.assign({}, blank, { id: 'a', values: '534' + G.slice(3), at: 10 }),
  b: Object.assign({}, blank, { id: 'b', values: '534' + G.slice(3), at: 30 }),
  c: Object.assign({}, blank, { id: 'c', at: 40 }),
  d: Object.assign({}, blank, { id: 'd', values: '534' + G.slice(3), at: 50, done: true }),
  e: Object.assign({}, blank, { id: 'e', values: '534' + G.slice(3), at: 20 }),
};
check('in progress: the touched ones, the last played first', same(R.inProgress(games).map((o) => o.id), ['b', 'e', 'a']));
check('...without the one on the board', same(R.inProgress(games, 'b').map((o) => o.id), ['e', 'a']));
check('...and none of nothing', same(R.inProgress(undefined), []));
{
  const day = 86400000, at = noon('2026-12-22'), later = (id, ms) => Object.assign({}, games.a, { id, at: at + ms });
  check('...one from a day that has not come (a clock was wrong) is last, not first for ever', same(R.inProgress({ x: later('x', 90 * day), y: later('y', -day), z: later('z', 0) }, '', at).map((o) => o.id), ['z', 'y', 'x']));
  check('...but what a clock that is an hour ahead says is so', same(R.inProgress({ y: later('y', 0), x: later('x', 3600000) }, '', at).map((o) => o.id), ['x', 'y']) && R.when(at + 3600000, at) === at + 3600000 && R.when(at + 2 * day, at) === 0 && R.when(undefined, at) === 0);
}

section('a game kept');
{
  const o = Object.assign({}, blank, { id: 'lib:2:1', kind: 'lib', level: 2, n: 1, marks: '', elapsed: 5000, mistakes: 0, hints: 0, undo: [], save: null, started: 1000 });
  const full = Object.assign({}, o, { values: '534' + G.slice(3) }), other = (x) => R.boardOf(Object.assign({}, o, x)) !== R.boardOf(o);
  check('it stands as it did when only its clock, its moves and what is counted are others', !other({ elapsed: 9, mistakes: 4, hints: 1, checks: 1, undo: [[[2, 'v', 0, 4]]], at: 77, revealed: true }) && !other({ notes: '', colours: '' }) && !other({ marks: '0,0' }));
  check('...and not with a digit, a note, a colour, a place to go back to or a new start', [{ values: full.values }, { notes: noted.notes }, { colours: '3' + blank.colours.slice(1) }, { marks: '1' + ',0'.repeat(80) }, { save: { values: G, notes: '', colours: '', marks: '' } }, { started: 2000 }].every(other));
  const s = R.sound(null);
  R.keepGame(s, full, 5000);
  check('kept: with when it was', s.games['lib:2:1'].at === 5000 && s.games['lib:2:1'].values === full.values && s.games['lib:2:1'] !== full && full.at === 5);
  R.keepGame(s, Object.assign({}, full, { elapsed: 99000 }), 8000);
  check('...the clock alone is nothing done: it is as long ago as it was', s.games['lib:2:1'].at === 5000 && s.games['lib:2:1'].elapsed === 99000);
  R.keepGame(s, Object.assign({}, full, { values: '5346' + G.slice(4) }), 9000);
  check('...a digit more is', s.games['lib:2:1'].at === 9000);
  R.keepGame(s, Object.assign({}, full, { values: '534678' + G.slice(6) }), 7000);
  check('...and later than what was there, also when this clock is behind', s.games['lib:2:1'].at === 9001);
  const now = noon('2026-12-22');
  s.games['lib:2:1'].at = now + 90 * 86400000;
  R.keepGame(s, full, now);
  check('...but not than a moment that has not come', s.games['lib:2:1'].at === now);
  for (let k = 0; k < 40; k++) R.keepGame(s, Object.assign({}, full, { id: 'g' + k }), now + 1 + k);
  R.keepGame(s, Object.assign({}, o, { id: 'looked at' }), now + 50);
  const left = Object.keys(s.games);
  check('there are thirty at most, those played last; one that is only looked at takes nobody\'s place', left.length === R.GAMES_MAX + 1 && left.includes('g39') && left.includes('g10') && !left.includes('g9') && !left.includes('lib:2:1') && left.includes('looked at'), left.join(' '));
  for (const id of left) s.games[id].at = now + 9 * 86400000;
  R.keepGame(s, Object.assign({}, full, { id: 'new' }), now + 60);
  check('...and the one that is being played is one of them, whatever the clocks say', 'new' in s.games && Object.keys(s.games).length === R.GAMES_MAX + 1);
}

section('the next puzzle of a level');
const taken = (...list) => (n) => list.includes(n);
check('in order: the first one not taken', R.nextNumber(5, taken(), 1) === 1 && R.nextNumber(5, taken(1, 2, 4), 1) === 3);
check('...from the one given on, and round the end', R.nextNumber(5, taken(1, 4, 5), 4) === 2 && R.nextNumber(5, taken(), 4) === 4 && R.nextNumber(5, taken(), 99) === 5);
check('any of them: where the chance falls, or the next free one', R.nextNumber(10, taken(), 1, () => 0.55) === 6 && R.nextNumber(10, taken(6, 7), 1, () => 0.55) === 8 && R.nextNumber(10, taken(), 1, () => 0.9999999) === 10 && R.nextNumber(10, taken(10), 1, () => 1) === 1);
check('every one taken, or a level with none: 0', R.nextNumber(3, () => true, 1) === 0 && R.nextNumber(0, taken(), 1) === 0);
{
  const hits = new Set();
  for (let k = 0; k < 40; k++) hits.add(R.nextNumber(40, taken(), 1, () => (k + 0.5) / 40));
  check('chance reaches every puzzle', hits.size === 40);
}

// ── History ──────────────────────────────────────────────────────────────
section('history');
const at = noon('2026-12-22');
const lib = R.entryOf({ kind: 'lib', level: 3, n: 42, mistakes: 1, hints: 2, givensText: G }, 305, at);
check('a library game keeps its number, not its cells', same(lib, { at, kind: 'lib', level: 3, secs: 305, mistakes: 1, hints: 2, n: 42 }));
const imp = R.entryOf({ kind: 'imp', level: 4, mistakes: 0, hints: 0, givensText: G }, 600, at);
check('a puzzle from a picture keeps its cells', imp.givens === G && imp.n === undefined && imp.level === 4);
const onDay = R.entryOf({ kind: 'daily', level: 4, n: 7, date: '2026-12-22', tier: 'hard', givensText: G }, 700, at);
check('a daily solved on its day says so by having no late mark', onDay.date === '2026-12-22' && onDay.tier === 'hard' && !onDay.late && onDay.n === 7);
const later = R.entryOf({ kind: 'daily', level: 4, n: 7, date: '2026-12-20', tier: 'hard', givensText: G }, 700, at);
check('...and one solved later is marked late', later.late === 1);
check('a practice game keeps its technique', R.entryOf({ kind: 'practice', level: 4, n: 9, tech: 'xWing', givensText: G }, 50, at).tech === 'xWing');
let h = [];
for (let k = 0; k < R.HISTORY_MAX + 25; k++) h = R.addEntry(h, { at: k + 1, kind: 'lib', level: 1 + (k % 7), secs: 100 + k });
check('the history keeps the newest, up to its size', h.length === R.HISTORY_MAX && h[0].at === 26 && h[h.length - 1].at === R.HISTORY_MAX + 25);
check('a level\'s last times, the newest last', same(R.levelTimes([{ level: 2, secs: 5 }, { level: 3, secs: 6 }, { level: 2, secs: 7 }, { level: 2, secs: 8 }], 2, 2), [7, 8]));
check('...all of them when there are fewer', same(R.levelTimes([{ level: 2, secs: 5 }, { level: 2, secs: 0 }, null], 2, 20), [5]));
{
  const h = [{ level: 2, secs: 5, at: 1 }, { level: 3, secs: 6, at: 2 }, { level: 2, secs: 7, at: 3 }];
  const got = R.levelEntries(h, 2, 30);
  check('a level\'s last entries are the entries themselves, the newest last', got.length === 2 && got[0] === h[0] && got[1] === h[2]);
}
{
  const g = { kind: 'lib', level: 3, n: 42, givens: G, started: 1000 }, e = R.entryOf(g, 60, 9000);
  check('an entry says which attempt at the puzzle it was', e.started === 1000 && R.attemptOf(e) === '3:42@1000' && R.attemptOf(e) === R.attemptOf(g) && R.puzzleOf(e) === '3:42');
  check('...of any other puzzle, by its cells', R.attemptOf(R.entryOf({ kind: 'own', level: 3, givensText: G, started: 7 }, 60, 9000)) === `${G}@7`);
  check('a game that has been solved is known by it, and a new start of the same puzzle is another', R.isSolved([lib, e], g) && !R.isSolved([lib, e], Object.assign({}, g, { started: 2000 })) && !R.isSolved([lib], g) && !R.isSolved(undefined, g));
  check('...where it is not known when it was begun nothing is said', R.attemptOf(lib) === '' && !R.isSolved([lib], { kind: 'lib', level: 3, n: 42 }));
}
check('a first time at a level, a new best, or neither', R.judgeTime(0, 5000) === 'first' && R.judgeTime(6000, 5000) === 'best' && R.judgeTime(4000, 5000) === '' && R.judgeTime(5000, 5000) === '');

section('a game solved');
{
  const now = noon('2026-12-22'), s = R.sound(null);
  const o = { id: 'lib:3:42', kind: 'lib', level: 3, n: 42, givens: G, values: G, elapsed: 305400, mistakes: 1, hints: 0, started: 1000, date: '', tier: '', tech: '' };
  R.keepGame(s, Object.assign({}, o, { values: '534' + G.slice(3) }), now);
  const first = R.addSolved(s, o, now);
  check('it is no longer in progress', same(s.games, {}));
  check('it is counted at its level, with its time, its best and that it had no hint', same(s.stats, { 3: { played: 0, solved: 1, time: 305400, best: 305400, clean: 1 } }));
  check('its puzzle is solved, in so many seconds', same(R.unpackSolved(s.solved[3]).findIndex((x) => x > 0), 5) && R.unpackSolved(s.solved[3])[5] === 2 && same(s.times, { '3:42': 305 }));
  check('it is in the list, with which attempt it was', same(s.history, [{ at: now, kind: 'lib', level: 3, secs: 305, mistakes: 1, hints: 0, n: 42, started: 1000 }]));
  check('the card is told that it is the first', same(first, { how: 'first', before: 0, best: 305400, avg: 305400 }));
  const second = R.addSolved(s, Object.assign({}, o, { id: 'lib:3:43', n: 43, elapsed: 200, hints: 2, started: 2000 }), now + 1);
  check('a better time is the best, one with a hint is not one without', same(second, { how: 'best', before: 305400, best: 200, avg: 152800 }) && s.stats[3].clean === 1 && s.stats[3].solved === 2);
  check('...and a time is one second at least', s.times['3:43'] === 1 && s.history[1].secs === 1);
  R.addSolved(s, Object.assign({}, o, { kind: 'daily', date: '2026-12-22', tier: 'hard', started: 3000 }), now + 2);
  R.addSolved(s, Object.assign({}, o, { kind: 'daily', date: '2026-12-20', tier: 'easy', elapsed: 99000, started: 4000 }), now + 3);
  R.addSolved(s, Object.assign({}, o, { kind: 'daily', date: '2026-12-22', tier: 'easy', elapsed: 88000, started: 5000 }), now + 4);
  check('a day\'s puzzle: on its day, or later', same(s.daily, { '2026-12-22': { hard: 305, easy: 88 } }) && same(s.dailyLate, { '2026-12-20': { easy: 99 } }));
  check('...and solved once more the latest time is last', same(Object.keys(s.times), ['3:43', '3:42']) && s.times['3:42'] === 88);
  R.addSolved(s, Object.assign({}, o, { kind: 'imp', n: 0, level: 4 }), now + 5);
  check('a puzzle from elsewhere has no number to be solved', s.solved[4] === undefined && Object.keys(s.times).length === 2 && s.stats[4].solved === 1 && s.history[5].givens === G);
  for (let n = 1; n <= R.TIMES_MAX; n++) R.addSolved(s, Object.assign({}, o, { level: 5, n, elapsed: 1000 * n }), now + 10 + n);
  check('four hundred times are kept, those of the puzzles solved last', Object.keys(s.times).length === R.TIMES_MAX && !('3:42' in s.times) && s.times['5:1'] === 1 && s.times['5:400'] === 400);
  R.addSolved(s, Object.assign({}, o, { level: 5, n: 1 }), now + 500);
  R.addSolved(s, Object.assign({}, o, { level: 5, n: 401 }), now + 501);
  check('...one that is solved again is one of those', Object.keys(s.times).length === R.TIMES_MAX && s.times['5:1'] === 305 && !('5:2' in s.times) && '5:401' in s.times);
  check('all of it is as it should be in the store', isDeepStrictEqual(R.sound(JSON.parse(JSON.stringify(s))), JSON.parse(JSON.stringify(s))));
  const kept = (started, n) => Object.assign({}, o, { n, started, values: '534' + G.slice(3) });
  s.games = { 'lib:3:42': kept(9000, 42), 'lib:3:42~a': kept(1000, 42), 'lib:3:42~b': kept(1000, 42), 'lib:3:44': kept(1000, 44) };
  R.addSolved(s, o, now + 600);
  check('every board of the attempt that is solved goes; the puzzle begun anew elsewhere stays, and so does another one', same(Object.keys(s.games), ['lib:3:42', 'lib:3:44']));
  R.addSolved(s, Object.assign({}, o, { started: 0 }), now + 601);
  check('...where it is not known when it was begun, the one of its name goes', same(Object.keys(s.games), ['lib:3:44']));
}
{
  const bytes = R.unpackSolved(''), list = [1, 8, 9, 77, 10000];
  for (const n of list) R.markSolved(bytes, n);
  const text = R.packSolved(bytes), back = R.unpackSolved(text), found = [];
  for (let n = 1; n <= 10000; n++) if (back[(n - 1) >> 3] & (1 << ((n - 1) & 7))) found.push(n);
  check('solved puzzles written as text and read back', same(found, list) && text.length <= 1668);
  check('...nothing when none is, and none out of what is no such text', R.packSolved(R.unpackSolved('')) === '' && [undefined, 5, '<script>', {}].every((x) => R.packSolved(R.unpackSolved(x)) === '') && R.packSolved(R.unpackSolved('AQAAAA==')) === 'AQ==');
}

// ── Links ────────────────────────────────────────────────────────────────
section('links');
check('a library puzzle by its number', R.linkOf({ kind: 'lib', level: 2, n: 42 }) === '#lib=2-42');
check('a daily puzzle by its library number', R.linkOf({ kind: 'daily', level: 5, n: 9876 }) === '#lib=5-9876');
check('any other by its 81 cells, 0 for empty', R.linkOf({ kind: 'imp', level: 3, givensText: G }) === '#p=' + G.replace(/\./g, '0'));
check('a library number with no level is no library link', R.linkOf({ kind: 'lib', level: 0, n: 3, givensText: G }).startsWith('#p='));
check('a time to beat goes along, in whole seconds', R.linkOf({ kind: 'lib', level: 2, n: 42 }, 305.4) === '#lib=2-42&t=305' && R.linkOf({ kind: 'imp', level: 3, givensText: G }, 61) === `#p=${G.replace(/\./g, '0')}&t=61`);
check('...and none when there is none', R.linkOf({ kind: 'lib', level: 2, n: 42 }, 0) === '#lib=2-42');
check('an address read: a library number', same(R.readLink('#lib=2-42'), { kind: 'lib', level: 2, n: 42, beat: 0 }) && same(R.readLink('#lib=7-10000&t=305'), { kind: 'lib', level: 7, n: 10000, beat: 305 }));
check('...81 cells, zeros or points', same(R.readLink('#p=' + G), { kind: 'p', cells: G, beat: 0 }) && R.readLink('#p=' + G.replace(/\./g, '0') + '&t=9').beat === 9);
check('...what is neither says nothing', ['', '#', '#lib=8-1', '#lib=0-1', '#lib=2-0', '#lib=2', '#p=123', `#p=${G}5`, '#nowhere', '#game', '#daily&t=3', '#x#daily', null, undefined].every((h) => R.readLink(h) === null));
check('...and one of the page\'s places by its name', ['go', 'daily', 'library', 'train', 'first', 'mine', 'import', 'create', 'stats'].every((p) => same(R.readLink('#' + p), { kind: 'place', place: p, beat: 0 })));
check('every address written is read back the same', [{ kind: 'lib', level: 1, n: 1 }, { kind: 'daily', level: 5, n: 9999 }].every((g) => { const r = R.readLink(R.linkOf(g, 77)); return r.level === g.level && r.n === g.n && r.beat === 77; })
  && R.readLink(R.linkOf({ kind: 'imp', givensText: G }, 5)).cells.replace(/0/g, '.') === G);

section('a game as it stands, in an address');
const nine = (s) => Array.from(s, (c) => (c >= '1' && c <= '9' ? +c : 0));
const mid = { level: 4, n: 1234, secs: 3725, givens: nine(G), values: nine('534' + G.slice(3)), notes: new Array(81).fill(0) };
mid.notes[3] = 1 | 32; mid.notes[80 - 3] = 511; mid.notes[79 - 1] = 256;
for (let i = 0; i < 81; i++) if (mid.values[i]) mid.notes[i] = 0;
const packed = R.packPosition(mid);
check('written in letters an address may hold, and short', /^[\w-]+$/.test(packed) && packed.length < 90, packed.length);
check('read back whole: level, number, time, clues, digits, notes', same(R.unpackPosition(packed), mid), JSON.stringify(R.unpackPosition(packed)));
check('...by the address too', same(R.readLink('#g=' + packed), { kind: 'g', position: mid, beat: 0 }));
check('a puzzle that is not the library\'s has no number', same(R.unpackPosition(R.packPosition(Object.assign({}, mid, { level: 0, n: 0 }))), Object.assign({}, mid, { level: 0, n: 0 })));
{
  const empty = { level: 0, n: 0, secs: 0, givens: new Array(81).fill(0), values: new Array(81).fill(0), notes: new Array(81).fill(0) };
  const full = Object.assign({}, empty, { secs: 1048575, notes: new Array(81).fill(511) });
  check('the emptiest board and the fullest come back', same(R.unpackPosition(R.packPosition(empty)), empty) && same(R.unpackPosition(R.packPosition(full)), full) && R.packPosition(full).length <= 200, R.packPosition(full).length);
  check('a time too long is the longest there is, not a small one', R.unpackPosition(R.packPosition(Object.assign({}, empty, { secs: 9e9 }))).secs === 1048575 && R.unpackPosition(R.packPosition(Object.assign({}, empty, { secs: -5 }))).secs === 0);
}
{
  let through = 0, tries = 0, cut = 0;
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  for (let k = 0; k < packed.length; k++) {
    if (k && R.unpackPosition(packed.slice(0, k))) cut++;
    for (const ch of abc) {
      if (ch === packed[k]) continue;
      tries++;
      const p = R.unpackPosition(packed.slice(0, k) + ch + packed.slice(k + 1));
      if (p && !same(p, mid)) through++;
    }
  }
  check('cut short anywhere: nothing, never half a game', cut === 0, cut);
  check(`a letter changed is told by the check (${through} of ${tries} slip through)`, through / tries < 0.02);
}
check('nothing of the kind: nothing', [undefined, null, 5, '', 'AAAA', 'A'.repeat(300), '<script>alert(1)</script>', packed + '!'].every((x) => R.unpackPosition(x) === null) && R.readLink('#g=AAAA').position === null);

// ── The progress file ────────────────────────────────────────────────────
section('the progress file');
const DEFAULTS = { lang: '', mistakes: 'clash', peers: true, same: true, autoNotes: true, counts: true, timer: true, coords: false, celebrate: true, notesStart: 'empty', hintStyle: 'steps' };
const store = {
  settings: Object.assign({}, DEFAULTS, { lang: 'sv', mistakes: 'show', coords: true }),
  current: 'lib:3:42',
  games: {
    'lib:3:42': { id: 'lib:3:42', kind: 'lib', level: 3, n: 42, date: '', tier: '', tech: '', score: 812.5, title: '', givens: G, values: '534' + G.slice(3), notes: Array(81).fill('0').join(','), colours: '0'.repeat(81), elapsed: 61234, mistakes: 1, hints: 0, checks: 0, revealed: false, done: false, started: 1766400000000, undo: [[[2, 'v', 0, 4]], [[3, 'm', 0, 134217727]]], save: null, at: 1766400060000, marks: '0,'.repeat(80) + 'zik0zj', beat: 305, pace: [12, 25, 40, 25, 61, 0] },
    'imp:x': { id: 'imp:x', kind: 'imp', level: 4, n: 0, date: '', tier: '', tech: '', score: 0, title: '', givens: G, values: G, notes: Array(81).fill('0').join(','), colours: '1' + '0'.repeat(80), elapsed: 0, mistakes: 0, hints: 0, checks: 0, revealed: false, done: false, started: 1, undo: [[[0, 'k', 0, 1]]], save: { values: G, notes: '0', colours: '', marks: '' }, at: 2, marks: '', beat: 0, pace: [] },
  },
  solved: { 2: 'AQ==', 3: 'Bw==' },
  times: { '2:1': 300, '3:2': 450 },
  stats: { 2: { played: 0, solved: 1, time: 300000, best: 300000, clean: 1 }, 3: { played: 0, solved: 3, time: 1350000, best: 400000, clean: 2 } },
  daily: { '2026-12-20': { easy: 200 } },
  dailyLate: { '2026-12-19': { hard: 900 } },
  training: { xWing: { done: 3, clean: 2, next: 1, play: 0 } },
  asked: { xWing: 4, nakedPair: 1 },
  mine: { [G]: { kind: 'imp', level: 3, score: 410.5, at: 1766400000000, name: 'Söndagens i tidningen' } },
  seen: { welcome: 1 },
  draft: '5' + '.'.repeat(80),
  history: [lib, imp, onDay, later],
  savedAt: 1766400060000,
};
const text = R.packFile(store, Date.UTC(2026, 11, 22, 10));
const back = R.readFile(text, DEFAULTS);
check('a file says what it is and when it was saved', JSON.parse(text).kind === R.FILE_KIND && JSON.parse(text).saved === '2026-12-22T10:00:00.000Z' && JSON.parse(text).version === 1);
check('a file read back is the progress as it was, every field', !back.error && same(back.store, store), back.error || JSON.stringify(back.store).slice(0, 200));
check('not JSON: said so', R.readFile('{not json', DEFAULTS).error === 'notJson');
check('JSON of another kind: said so', R.readFile('{"kind":"other","store":{}}', DEFAULTS).error === 'notOurs' && R.readFile('[1,2]', DEFAULTS).error === 'notOurs' && R.readFile('null', DEFAULTS).error === 'notOurs');
check('a file of a later version of the page: said so', R.readFile(JSON.stringify({ kind: R.FILE_KIND, version: 99, store: {} }), DEFAULTS).error === 'newer');
const odd = R.sanitise({
  settings: { lang: 5, mistakes: 'show', peers: 'yes', coords: true, extra: 1 },
  current: 'nowhere',
  games: {
    good: store.games['lib:3:42'],
    noGivens: { values: G },
    badGivens: { givens: 'abc' },
    badValues: Object.assign({}, store.games['imp:x'], { values: 'x', notes: '<b>', colours: '9z', marks: '<i>', beat: 'soon', elapsed: -5, mistakes: 'many', undo: [[[99, 'v', 0, 1]], [[1, 'q', 0, 1]], 'x', [[1, 'n', 0, 7]]], save: { values: 'bad' } }),
    badSave: Object.assign({}, store.games['imp:x'], { save: { values: G, notes: '0', colours: '', marks: { 0: 1 } } }),
  },
  solved: { 2: 'AQ==', 9: 'AQ==', 3: '<script>', 4: 5 },
  times: { '2:1': 30, 'x': 5, '3:4': -1 },
  stats: { 2: { solved: 'lots', best: 5 }, z: {} },
  daily: { '2026-02-30': { easy: 1 }, '2026-12-01': { easy: 5, other: 3, hard: 'x' }, '2026-12-02': {} },
  training: { xWing: { done: 2 }, 'bad id': { done: 1 }, constructor: { done: 1 }, valueOf: { done: 1 } },
  asked: { xWing: 2, 'bad id': 3, swordfish: 'often', constructor: 5, toString: 5, nakedPair: -1 },
  draft: '<b>',
  history: [{ at: 5, kind: 'lib', level: 9, secs: 10, n: 3, givens: 'no', date: 'no', tier: 'no', tech: '<x>' }, { at: 0, kind: 'lib', secs: 1 }, 'x', { at: 4, kind: '', secs: 9 }, { at: 6, kind: 'imp', level: 2, secs: 9, givens: G, late: true }],
}, DEFAULTS);
check('a setting of the wrong type is left out, the right ones kept', same(odd.settings, { mistakes: 'show', coords: true }));
check('a game with no puzzle is left out', same(Object.keys(odd.games).sort(), ['badSave', 'badValues', 'good']));
check('...a game\'s broken fields made plain', odd.games.badValues.values === G && odd.games.badValues.notes === '' && odd.games.badValues.colours === '' && odd.games.badValues.elapsed === 0 && odd.games.badValues.mistakes === 0 && odd.games.badValues.save === null && odd.games.badValues.marks === '' && odd.games.badValues.beat === 0);
check('...a kept board with colours that are none: without them', same(odd.games.badSave.save, { values: G, notes: '0', colours: '', marks: '' }));
check('...and only moves that are moves kept for undo', same(odd.games.badValues.undo, [[[1, 'n', 0, 7]]]));
// A file is JSON, where "__proto__" is a key like any other.
const hostile = R.readFile(`{"kind":"${R.FILE_KIND}","version":1,"store":{"games":{"__proto__":{"givens":"${G}","values":"${G}"},"constructor":{"givens":"${G}"}},"training":{"__proto__":{"done":1},"prototype":{"done":2}},"settings":{"__proto__":{"lang":"sv"}}}}`, DEFAULTS);
check('nothing in a file reaches an object\'s prototype', !hostile.error && Object.getPrototypeOf(hostile.store.games) === Object.prototype && Object.keys(hostile.store.games).length === 0
  && Object.getPrototypeOf(hostile.store.training) === Object.prototype && Object.keys(hostile.store.training).length === 0 && !('givens' in {}) && !('done' in {}) && same(hostile.store.settings, {}));
check('a game to carry on that is not there is none', odd.current === null);
check('solved puzzles: only levels and only base64', same(odd.solved, { 2: 'AQ==' }));
check('times: only puzzles\' and only times', same(odd.times, { '2:1': 30 }));
check('statistics: numbers only', same(odd.stats, { 2: { played: 0, solved: 0, time: 0, best: 5, clean: 0 } }));
check('daily days: real days, known tiers, times', same(odd.daily, { '2026-12-01': { easy: 5 } }));
check('training: lessons\' names only', same(odd.training, { xWing: { done: 2, clean: 0, next: 0, play: 0 } }));
check('what help was asked for: techniques\' names and numbers only', same(odd.asked, { xWing: 2 }));
check('a puzzle half typed: 81 cells or nothing', odd.draft === '' && R.sanitise({ draft: G }, DEFAULTS).draft === G && R.sanitise({ draft: G + '1' }, DEFAULTS).draft === '');
check('history: entries with a time, a moment and a kind, each field checked', same(odd.history, [{ at: 5, kind: 'lib', level: 0, secs: 10, mistakes: 0, hints: 0, n: 3 }, { at: 6, kind: 'imp', level: 2, secs: 9, mistakes: 0, hints: 0, givens: G, late: 1 }]));
check('a setting that is a word is one of the words it may be', same(R.sanitise({ settings: { mistakes: 'often', hintStyle: 'all', notesStart: 'x', side: 'up', lang: 'fr', newFrom: 'any' } }, R.DEFAULTS).settings, { hintStyle: 'all', newFrom: 'any' }));
{
  const g = (x) => R.okGame('x', Object.assign({}, store.games['lib:3:42'], x)), O = (s) => s.replace(/\./g, '0');
  check('an empty cell is an empty cell, however it is written', g({ givens: O(G), values: O(G) }).givens === G && g({ givens: O(G), values: O(G) }).values === G && !R.touched(R.okGame('x', Object.assign({}, blank, { givens: O(G), values: O(G) }))));
  check('notes that no cell can have are none', g({ notes: 'zz' + ',0'.repeat(80) }).notes === '' && g({ notes: 'e7' + ',0'.repeat(80) }).notes !== '' && g({ save: { values: G, notes: '512' + ',0'.repeat(80), colours: '', marks: '' } }).save.notes === '' && g({ save: { values: G, notes: '511' + ',0'.repeat(80), colours: '', marks: '' } }).save.notes !== '');
  check('colours of more cells than there are are none, on the board and where it goes back to', g({ colours: '1'.repeat(82) }).colours === '' && g({ save: { values: G, notes: '', colours: '1'.repeat(82), marks: '' } }).save.colours === '');
  check('a game whose name reaches a prototype, or is no name, is none', R.okGame('__proto__', store.games['lib:3:42']) === null && R.okGame('x'.repeat(201), store.games['lib:3:42']) === null && R.okGame('x', [1]) === null && R.okGame('x', 'y') === null);
}
{
  const good = (k) => ({ at: k + 1, kind: 'lib', level: 2, secs: 9, n: 3 }), list = Array.from({ length: R.HISTORY_MAX }, (_, k) => good(k));
  check('entries that are none do not take the place of those that are', R.sanitise({ history: ['x', null, ...list, {}, { at: 'x' }] }, R.DEFAULTS).history.length === R.HISTORY_MAX && R.sanitise({ history: ['x', null, ...list, {}, { at: 'x' }] }, R.DEFAULTS).history[0].at === 1);
}
{
  const H = '1' + G.slice(1), ok = { kind: 'own', level: 2, score: 5, at: 7, name: 'x' };
  const mine = (o) => R.sanitise({ mine: o }, R.DEFAULTS).mine;
  check('puzzles brought in: by their clues, of a kind that is brought in, each field checked', same(mine({
    [G]: { kind: 'imp', level: 9, score: 'x', at: -1, name: 5, more: 1 }, [H.replace(/\./g, '0')]: ok, [H.slice(1)]: ok, x: ok, constructor: ok, [H]: 'y',
  }), { [G]: { kind: 'imp', level: 0, score: 0, at: 0, name: '' } }) && same(mine({ [G]: Object.assign({}, ok, { kind: 'lib' }) }), {}));
  check('...and a name in one line, of sixty characters at the most', mine({ [G]: Object.assign({}, ok, { name: '  a\n\tb  ' + 'c'.repeat(100) }) })[G].name === 'a b ' + 'c'.repeat(56));
  check('what has been shown once: names and numbers', same(R.sanitise({ seen: { welcome: 1, 'bad id': 1, constructor: 1, steps: 'x', app: 3 } }, R.DEFAULTS).seen, { welcome: 1, app: 3 }));
  const pace = (a) => R.okGame('x', Object.assign({}, store.games['lib:3:42'], { pace: a })).pace;
  check('when the digits came: in order, in cells that there are, all of it or nothing', same(pace([1, 25, 1, 809, 9, 0]), [1, 25, 1, 809, 9, 0])
    && [[1], [5, 25, 4, 25], [1, 810], [1, 2.5], ['1', 5], 'x', null, { length: 2 }, [1, -1], new Array(R.PACE_MAX + 2).fill(1)].every((a) => same(pace(a), [])));
}
section('the puzzles brought in');
{
  const s = R.sound(null), P = (k) => String(k).padStart(3, '1') + '.'.repeat(78), bring = (k, now, name) => R.keepMine(s, { givens: P(k), kind: 'own', level: 1, name }, now);
  check('one brought in is kept, under its clues', bring(123, 10, ' En  egen ') === true && same(s.mine[P(123)], { kind: 'own', level: 1, score: 0, at: 10, name: 'En egen' }));
  s.mine[P(123)].name = 'Min';
  check('...and brought in again it is the one that is there, by its name', bring(123, 20, 'x') === false && s.mine[P(123)].name === 'Min' && s.mine[P(123)].at === 10);
  check('...an empty cell written as 0 is the same puzzle', R.keepMine(s, { givens: P(123).replace(/\./g, '0'), kind: 'imp' }, 30) === false && Object.keys(s.mine).length === 1);
  for (let k = 1; k < R.MINE_MAX; k++) bring(200 + k, 100 + k);
  check(`${R.MINE_MAX} of them have room`, Object.keys(s.mine).length === R.MINE_MAX && P(123) in s.mine);
  bring(999, 5);
  check('one more, and the one brought in longest ago goes, never the new one', Object.keys(s.mine).length === R.MINE_MAX && !(P(123) in s.mine) && P(999) in s.mine);
  const g = R.okGame('own:x', { givens: P(999), values: P(999).replace('.', '4'), kind: 'own', started: 5, at: 9 });
  check('what has become of it: nothing yet', same(R.mineState(s, P(999)), { going: null, secs: 0 }));
  s.games[g.id] = g;
  check('...in progress', R.mineState(s, P(999)).going.id === 'own:x' && R.mineState(s, P(201)).going === null);
  s.history = [{ at: 1, kind: 'own', givens: P(999), secs: 50 }, { at: 2, kind: 'own', givens: P(999), secs: 40 }, { at: 3, kind: 'own', givens: P(201), secs: 7 }];
  check('...solved, in the time it was last solved in', R.mineState(s, P(999)).secs === 40);
  // a store that never had such a list has the puzzles among its games
  const from = { games: { 'own:x': { givens: P(5), kind: 'own', started: 50, level: 2 }, 'lib:1:1': { givens: P(6), kind: 'lib', started: 9 } },
    history: [{ at: 30, kind: 'shared', givens: P(7), secs: 5, level: 3 }, { at: 40, kind: 'imp', secs: 5 }, { at: 70, kind: 'own', givens: P(5), secs: 5 }] };
  const got = (o) => R.sanitise(o, R.DEFAULTS).mine;
  check('a store without them has them of its games, those under way and those solved, each once, when it was begun', same(got(from), { [P(7)]: { kind: 'shared', level: 3, score: 0, at: 30, name: '' }, [P(5)]: { kind: 'own', level: 2, score: 0, at: 50, name: '' } }));
  check('...and one with a list has the list: what is removed from it stays away', same(got(Object.assign({ mine: {} }, from)), {}));
}
section('the store');
{
  const blank = R.sound(null);
  check('made out of nothing: the settings as they are from the start, and nothing done', same(blank.settings, R.DEFAULTS) && same([blank.games, blank.history, blank.stats, blank.current, 'mark' in blank], [{}, [], {}, null, false]) && blank.settings !== R.DEFAULTS);
  check('made out of a store: the same store', same(R.sound(JSON.parse(JSON.stringify(store))), Object.assign({}, store, { settings: Object.assign({}, R.DEFAULTS, store.settings) })));
  check('made out of anything at all: a store', [5, 'x', [], [1], true, { games: [], stats: 5, history: {}, settings: 'x', training: [1], asked: 'y', daily: [], times: null }].every((x) => same(Object.assign(R.sound(x), { savedAt: 0 }), blank)));
  const marked = Object.assign({}, store, { mark: 'kim.d1.x7' });
  check('its mark goes along, if it is a short text', R.sound(marked).mark === 'kim.d1.x7' && ['', 5, {}, 'x'.repeat(81), null].every((mark) => !('mark' in R.sound(Object.assign({}, store, { mark })))) && R.sound(Object.assign({}, store, { mark: 'x'.repeat(80) })).mark.length === 80);
  check('...but is never in a file, nor taken out of one', !R.packFile(marked).includes('kim.d1') && marked.mark === 'kim.d1.x7' && !('mark' in R.readFile(JSON.stringify({ kind: R.FILE_KIND, version: 1, store: marked }), R.DEFAULTS).store));
}
check('nothing at all is an empty progress', same(R.sanitise(null, DEFAULTS), { settings: {}, current: null, games: {}, solved: {}, times: {}, stats: {}, daily: {}, dailyLate: {}, training: {}, asked: {}, mine: {}, seen: {}, draft: '', history: [], savedAt: 0 }));
check('a move: four parts, a cell, a field, two values', R.validMove([[0, 'v', 0, 9], [80, 'n', 511, 0], [3, 'k', 0, 6], [4, 'm', 0, 134217727]]) && !R.validMove([]) && !R.validMove([[81, 'v', 0, 1]]) && !R.validMove([[1, 'v', -1, 1]]) && !R.validMove([[1, 'v', 0.5, 1]]) && !R.validMove([[1, 'n', 0, 512]]));
check('...each value one its field can have', !R.validMove([[1, 'v', 0, 10]]) && !R.validMove([[1, 'k', 7, 0]]) && !R.validMove([[1, 'm', 0, 134217728]]) && !R.validMove([[1, 'constructor', 0, 1]]) && !R.validMove([[1, 'toString', 0, 1]]));

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exitCode = failures ? 1 : 0;

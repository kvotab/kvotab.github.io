#!/usr/bin/env node
/*
  What sudoku.html keeps, in Node (SU_RECORD, sudoku/js/sudoku-record.js):
  days and months counted and stepped, the daily puzzles of any day (the
  rule written again here, so that a change to it shows), the streak, which
  days were solved on the day and which later, the games worth offering
  again, the history of games solved and what a time means beside the
  earlier ones, the address of a game's puzzle, and the progress file:
  written, read back whole, and every field of a broken or hostile one
  checked.

      node sudoku/tests/test-record.js
*/
'use strict';
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const R = require(path.join(ROOT, 'sudoku/js/sudoku-record.js'));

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
check('a first time at a level, a new best, or neither', R.judgeTime(0, 5000) === 'first' && R.judgeTime(6000, 5000) === 'best' && R.judgeTime(4000, 5000) === '' && R.judgeTime(5000, 5000) === '');

// ── Links ────────────────────────────────────────────────────────────────
section('links');
check('a library puzzle by its number', R.linkOf({ kind: 'lib', level: 2, n: 42 }) === '#lib=2-42');
check('a daily puzzle by its library number', R.linkOf({ kind: 'daily', level: 5, n: 9876 }) === '#lib=5-9876');
check('any other by its 81 cells, 0 for empty', R.linkOf({ kind: 'imp', level: 3, givensText: G }) === '#p=' + G.replace(/\./g, '0'));
check('a library number with no level is no library link', R.linkOf({ kind: 'lib', level: 0, n: 3, givensText: G }).startsWith('#p='));

// ── The progress file ────────────────────────────────────────────────────
section('the progress file');
const DEFAULTS = { lang: '', mistakes: 'clash', peers: true, same: true, autoNotes: true, counts: true, timer: true, coords: false, celebrate: true, notesStart: 'empty', hintStyle: 'steps' };
const store = {
  settings: Object.assign({}, DEFAULTS, { lang: 'sv', mistakes: 'show', coords: true }),
  current: 'lib:3:42',
  games: {
    'lib:3:42': { id: 'lib:3:42', kind: 'lib', level: 3, n: 42, date: '', tier: '', tech: '', score: 812.5, title: '', givens: G, values: '534' + G.slice(3), notes: Array(81).fill('0').join(','), colours: '0'.repeat(81), elapsed: 61234, mistakes: 1, hints: 0, checks: 0, revealed: false, done: false, started: 1766400000000, undo: [[[2, 'v', 0, 4]]], save: null, at: 1766400060000 },
    'imp:x': { id: 'imp:x', kind: 'imp', level: 4, n: 0, date: '', tier: '', tech: '', score: 0, title: '', givens: G, values: G, notes: Array(81).fill('0').join(','), colours: '1' + '0'.repeat(80), elapsed: 0, mistakes: 0, hints: 0, checks: 0, revealed: false, done: false, started: 1, undo: [[[0, 'k', 0, 1]]], save: { values: G, notes: '0', colours: '' }, at: 2 },
  },
  solved: { 2: 'AQ==', 3: 'Bw==' },
  times: { '2:1': 300, '3:2': 450 },
  stats: { 2: { played: 0, solved: 1, time: 300000, best: 300000, clean: 1 }, 3: { played: 0, solved: 3, time: 1350000, best: 400000, clean: 2 } },
  daily: { '2026-12-20': { easy: 200 } },
  dailyLate: { '2026-12-19': { hard: 900 } },
  training: { xWing: { done: 3, clean: 2, next: 1, play: 0 } },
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
    badValues: Object.assign({}, store.games['imp:x'], { values: 'x', notes: '<b>', colours: '9z', elapsed: -5, mistakes: 'many', undo: [[[99, 'v', 0, 1]], [[1, 'q', 0, 1]], 'x', [[1, 'n', 0, 7]]], save: { values: 'bad' } }),
  },
  solved: { 2: 'AQ==', 9: 'AQ==', 3: '<script>', 4: 5 },
  times: { '2:1': 30, 'x': 5, '3:4': -1 },
  stats: { 2: { solved: 'lots', best: 5 }, z: {} },
  daily: { '2026-02-30': { easy: 1 }, '2026-12-01': { easy: 5, other: 3, hard: 'x' }, '2026-12-02': {} },
  training: { xWing: { done: 2 }, 'bad id': { done: 1 }, constructor: { done: 1 } },
  history: [{ at: 5, kind: 'lib', level: 9, secs: 10, n: 3, givens: 'no', date: 'no', tier: 'no', tech: '<x>' }, { at: 0, kind: 'lib', secs: 1 }, 'x', { at: 6, kind: 'imp', level: 2, secs: 9, givens: G, late: true }],
}, DEFAULTS);
check('a setting of the wrong type is left out, the right ones kept', same(odd.settings, { mistakes: 'show', coords: true }));
check('a game with no puzzle is left out', same(Object.keys(odd.games).sort(), ['badValues', 'good']));
check('...a game\'s broken fields made plain', odd.games.badValues.values === G && odd.games.badValues.notes === '' && odd.games.badValues.colours === '' && odd.games.badValues.elapsed === 0 && odd.games.badValues.mistakes === 0 && odd.games.badValues.save === null);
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
check('history: entries with a time and a moment, each field checked', same(odd.history, [{ at: 5, kind: 'lib', level: 0, secs: 10, mistakes: 0, hints: 0, n: 3 }, { at: 6, kind: 'imp', level: 2, secs: 9, mistakes: 0, hints: 0, givens: G, late: 1 }]));
check('nothing at all is an empty progress', same(R.sanitise(null, DEFAULTS), { settings: {}, current: null, games: {}, solved: {}, times: {}, stats: {}, daily: {}, dailyLate: {}, training: {}, history: [], savedAt: 0 }));
check('a move: four parts, a cell, a field, two values', R.validMove([[0, 'v', 0, 9], [80, 'n', 511, 0], [3, 'k', 0, 6]]) && !R.validMove([]) && !R.validMove([[81, 'v', 0, 1]]) && !R.validMove([[1, 'v', -1, 1]]) && !R.validMove([[1, 'v', 0.5, 1]]) && !R.validMove([[1, 'n', 0, 512]]));

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exitCode = failures ? 1 : 0;

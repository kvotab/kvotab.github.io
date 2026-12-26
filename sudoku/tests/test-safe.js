#!/usr/bin/env node
/*
  What keeps a player's progress safe (SU_SAFE, sudoku/js/sudoku-safe.js), as
  far as it needs no browser, in Node: what a store has in it, the names of
  its copies and which of them stay as the days go; a file of the page's asked
  for again when the connection has gone silent, and given up in time. The
  copies themselves, in the browser's IndexedDB, are tried in test-ui-safe.py.

      node sudoku/tests/test-safe.js
*/
'use strict';
const path = require('path');
// (the browser's storage, as each section has it: none to begin with)
let shelf = null;
Object.defineProperty(globalThis, 'localStorage', { get() { if (!shelf) throw new Error('no storage here'); return shelf; } });
const file = (f) => path.join(__dirname, '../js', f);
const R = require(file('sudoku-record.js'));
const S = require(file('sudoku-safe.js'));

let checks = 0, failures = 0;
process.exitCode = 1;       // until the last line has been written: a promise never kept ends the run without a word
function check(label, got, want = true) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures++;
  console.log(ok ? `ok    ${label}` : `FAIL  ${label}: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`);
}
const section = (name) => console.log(`\n# ${name}`);
const G = '53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79';
const store = (more) => R.sound(Object.assign({}, more));

section('what a store has in it');
check('nothing', S.tally(store()), { solved: 0, going: 0, lessons: 0, mine: 0 });
check('...is worth no copy, nor are settings or a puzzle only looked at', [store(), store({ settings: { lang: 'sv' } }), store({ games: { x: { givens: G, values: G, kind: 'lib' } } }), null].map(S.worth), [false, false, false, false]);
const some = store({ stats: { 2: { solved: 3 }, 5: { solved: 1 } }, games: { x: { givens: G, values: '534' + G.slice(3), kind: 'own' }, y: { givens: G, values: G, kind: 'own' } }, training: { xWing: { done: 2 }, swordfish: { next: 3 } }, mine: { [G]: { kind: 'own' } } });
check('puzzles solved, games in progress, lessons practised, puzzles brought in', S.tally(some), { solved: 4, going: 1, lessons: 1, mine: 1 });
check('each of them alone is worth a copy', [{ stats: { 2: { solved: 1 } } }, { training: { xWing: { done: 1 } } }, { mine: { [G]: { kind: 'own' } } }, { history: [{ at: 1, kind: 'lib', secs: 5 }] }].map((o) => S.worth(store(o))), [true, true, true, true]);
check('whose it is: what its mark begins with', [S.whoOf({ mark: 'kim.8f3' }), S.whoOf({ mark: '' }), S.whoOf({}), S.whoOf(null)], ['kim', '', '', '']);

section('which copies stay');
const DAY = 86400000, noon = (day) => new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), 12).getTime();
{
  const at = noon('2026-12-24'), now = noon('2026-12-26');
  const a = S.copyOf(store({ savedAt: at, mark: 'kim.1' }), 'x', 'day', now), b = S.copyOf(store({ savedAt: at + 3600000, mark: 'kim.2' }), 'y', 'day', now);
  check('a day has one: how it was left that day', [a.key, a.at, a.key === b.key, a.who], ['kim|day|2026-12-24', at, true, 'kim']);
  check('one made before something is replaced is of now, with a name of its own', [S.copyOf(store({ savedAt: at }), 'x', 'before', now).at, S.copyOf(store({ savedAt: at }), 'x', 'before', now).key === S.copyOf(store({ savedAt: at }), 'x', 'before', now + 1).key], [now, false]);
  check('a store last changed on a day that has not come (a clock was wrong) is of today', S.copyOf(store({ savedAt: now + 40 * DAY }), 'x', 'day', now).key, '|day|2026-12-26');
}
{
  // a year of days, one after the other, each with its copy put in and the spare ones taken out
  let left = [];
  const first = noon('2026-01-01'), key = (c) => R.dayKey(c.at);
  let most = 0;
  for (let k = 0; k < 360; k++) {
    const now = noon(R.addDays('2026-01-01', k)), c = S.copyOf(store({ savedAt: now }), 't', 'day', now);
    left.push(c);
    const gone = new Set(S.spare(left, now));
    left = left.filter((x) => !gone.has(x.key));
    most = Math.max(most, left.length);
    if (gone.has(c.key)) check('the new one is never the spare one', false);
  }
  const days = left.map(key).sort().reverse(), last = R.addDays('2026-01-01', 359);
  check('played every day for a year: the last seven days', days.slice(0, 7), Array.from({ length: 7 }, (_, k) => R.addDays(last, -k)));
  const older = days.slice(7), gaps = older.slice(1).map((d, k) => R.dayNumber(older[k]) - R.dayNumber(d));
  check('...and one a week for eight weeks before them', [older.length, gaps.every((g) => g === 7)], [8, true]);
  check('...never more than those', most <= 15);
  check('...the oldest of them two months old', R.dayNumber(last) - R.dayNumber(older[older.length - 1]) >= 55 && first < left[0].at);
}
{
  // played now and then: the days that were played, not those of the calendar
  const seldom = ['2026-03-02', '2026-05-11', '2026-07-01', '2026-09-09', '2026-10-30', '2026-12-01'].map((d) => S.copyOf(store({ savedAt: noon(d) }), 't', 'day', noon(d)));
  check('played six days in a year: all of them', S.spare(seldom, noon('2026-12-26')), []);
}
{
  const now = noon('2026-12-26'), before = (d, who) => ({ key: `${who || ''}|before|${d}`, why: 'before', who: who || '', at: now - d * DAY });
  check('of those made before something was replaced: the latest five, and none for longer than two months', S.spare([before(1), before(2), before(3), before(4), before(5), before(6), before(70)], now), ['|before|6', '|before|70']);
  check('...for each person', S.spare([before(1), before(61), before(2, 'kim'), before(3, 'kim')], now), ['|before|61']);
}

section('a file of the page\'s');
// The clock of this section goes straight on to what is waited for next, as
// soon as nothing else is left to do: a busy computer changes nothing.
let clock = 0, due = [];
globalThis.setTimeout = (f, ms) => { const t = { f, at: clock + ms }; due.push(t); return t; };
globalThis.clearTimeout = (t) => { due = due.filter((x) => x !== t); };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
// What a promise comes to: its value, or 'no: ' and why.
async function got(p) {
  let over = false;
  const said = p.then((x) => x, (e) => `no: ${e.message}`).finally(() => { over = true; });
  for (;;) {
    await new Promise((r) => { setImmediate(r); });
    if (over) return said;
    const next = due.sort((a, b) => a.at - b.at).shift();
    if (!next) return 'waits for ever';
    clock = next.at;
    next.f();
  }
}
// A server that answers as it is told: 'ok', 'slow' (a piece every 14
// seconds), 'silent' (never), 'stalls' (half of it, and then nothing),
// 'empty', 'broken' or a number.
function serve(answers) {
  const asked = [];
  global.fetch = (url, how) => {
    const what = answers[Math.min(asked.length, answers.length - 1)];
    asked.push(how.cache);
    const over = new Promise((_, no) => { how.signal.addEventListener('abort', () => no(new Error('aborted'))); });
    over.catch(() => { /* given up when nobody was reading */ });
    if (what === 'silent') return over;
    if (what === 'broken') return Promise.reject(new TypeError('Failed to fetch'));
    if (typeof what === 'number') return Promise.resolve({ ok: false, status: what });
    const bytes = new TextEncoder().encode('ett två å');
    const parts = what === 'empty' ? [] : [bytes.slice(0, 7), bytes.slice(7)];       // (cut in the middle of the first å)
    let k = 0;
    const piece = () => (what === 'stalls' && k ? over : k < parts.length ? { done: false, value: parts[k++] } : { done: true });
    const read = () => Promise.race([over, (what === 'slow' ? wait(14000) : Promise.resolve()).then(piece)]);
    return Promise.resolve({ ok: true, status: 200, body: { getReader: () => ({ read }) } });
  };
  return asked;
}
(async () => {
  let asked = serve(['ok']);
  check('that comes: its text, letters cut in two put together', [await got(S.text('x')), asked], ['ett två å', ['default']]);
  asked = serve(['silent', 'ok']);
  check('nothing heard: asked for once more, past the browser\'s own copy', [await got(S.text('x')), asked], ['ett två å', ['default', 'no-cache']]);
  asked = serve(['stalls', 'ok']);
  check('silent half way: asked for once more', [await got(S.text('x')), asked.length], ['ett två å', 2]);
  asked = serve(['silent']);
  let from = clock;
  check('never heard of: given up after the second time, half a minute in all', [await got(S.text('x')), asked.length, clock - from], ['no: aborted', 2, 30000]);
  asked = serve(['empty', 'ok']);
  check('an empty file is a mistake of the server\'s, and asked for once more', [await got(S.text('x')), asked.length], ['ett två å', 2]);
  asked = serve(['broken', 'broken']);
  check('the connection broken twice: given up', [await got(S.text('x')), asked.length], ['no: Failed to fetch', 2]);
  asked = serve([404]);
  check('one that is not there is not asked for again', [await got(S.text('x')), asked.length], ['no: HTTP 404', 1]);
  asked = serve(['slow']);
  from = clock;
  check('slow, but coming: waited for, however long it takes', [await got(S.text('x')), asked.length, clock - from], ['ett två å', 1, 42000]);

  section('a browser without any of it');
  check('no IndexedDB: the copies are refused, and nothing stands still', [await got(S.put(some, 'day')), await got(S.list('')), await got(S.get('x')), await got(S.clear())], Array(4).fill('no: no IndexedDB'));
  check('a store with nothing in it asks for no copy', await got(S.put(store(), 'day')), false);
  check('whether it lasts is not known, and nothing stands still', [await S.lasting(), await S.askToLast(true), S.putAside('x'), S.aside(), S.dropAside()], [null, null, false, null, false]);

  section('a text that cannot be read');
  const kept = new Map(), room = 20;
  shelf = { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem(k, v) { if (v.length > room) throw new Error('full'); kept.set(k, v); }, removeItem: (k) => { kept.delete(k); } };
  check('put aside as it is, under a name of its own', [S.putAside('{"games": {"x'), [...kept.keys()], S.aside()], [true, ['sudoku.v1.damaged'], '{"games": {"x']);
  check('one there is no room for is let go, and that is said', [S.putAside('x'.repeat(21)), S.aside()], [false, '{"games": {"x']);
  check('taken away: that there was one is told, once', [S.dropAside(), S.aside(), S.dropAside()], [true, null, false]);

  console.log(`\n${checks - failures}/${checks} checks passed`);
  process.exitCode = failures ? 1 : 0;
})();

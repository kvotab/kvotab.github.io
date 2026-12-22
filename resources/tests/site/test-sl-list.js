/* The departure boards' words and rules (sl/js/sl-list.js, sl/js/sl-leave.js
   and sl/js/sl-other.js), in Node.

     node resources/tests/site/test-sl-list.js

   What a reader is told, held against a second writing of the rule:

   - the time left, at every second of the two hours before a train, at a
     platform, past its time, and tomorrow;
   - how a train is doing, in every state and at every delay;
   - a row's cells and the next train's times, and that nothing an answer
     says can put markup into the page;
   - when to leave, in words, and what a reminder has to say and when;
   - trains at another time: the day it starts on;
   - other ways: which are worth listing, and how they are said.

   Exit status 0 when every check passes. */
'use strict';
const path = require('path');
const JS = path.join(__dirname, '..', '..', '..', 'sl', 'js');
const T = require(path.join(JS, 'sl-time.js'));
const D = require(path.join(JS, 'sl-data.js'));
const L = require(path.join(JS, 'sl-list.js'));
const V = require(path.join(JS, 'sl-leave.js'));
const O = require(path.join(JS, 'sl-other.js'));

let pass = 0, fail = 0;
function check(label, got, want) {
  const ok = typeof want === 'function' ? !!want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log(`ok    ${label}`); } else {
    fail++;
    console.log(`FAIL  ${label}\n      got ${JSON.stringify(got)}${typeof want === 'function' ? '' : `\n      want ${JSON.stringify(want)}`}`);
  }
}
const se = (text) => T.parse(text);
const MIN = 60000;
const train = (at, more = {}) => {
  const scheduled = se(at), expected = more.expected ? se(more.expected) : scheduled;
  return Object.assign({ key: `2266@${at}`, number: '2266', line: '40', destination: 'Uppsala C', platform: '3', scheduled,
    delayMin: Math.round((expected - scheduled) / MIN), state: 'EXPECTED', prediction: 'NORMAL', live: true, deviations: [] }, more, { expected });
};
const ctx = (now, more = {}) => Object.assign({ now: se(now), toName: 'Uppsala C', walk: 0, arrival: () => null, arrivals: true }, more);
const words = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

// ── The time left ────────────────────────────────────────────────────────────
check('a length of time', [0, 1, 59, 60, 61, 71, 120, 605].map(L.span), ['0 min', '1 min', '59 min', '1 h', '1 h 1 min', '1 h 11 min', '2 h', '10 h 5 min']);
{
  /* Every second of the two hours before a train, against the rule in the words
     of a clock: whole minutes that have passed are gone. */
  const d = train('2026-12-22T20:45:00'), wrong = [];
  for (const part of [0, 600]) for (let sec = 7200; sec >= -100; sec--) {
    if (part && sec < 0) continue;
    const c = L.count(d, new Date(+d.expected - sec * 1000 - part)), m = Math.trunc(sec / 60);
    const want = sec <= 0 ? ['Now', 'departing'] : sec < 120 ? [`${m}:${sec % 60 < 10 ? '0' : ''}${sec % 60}`, 'min:sec']
      : m < 60 ? [`${m}`, 'minutes'] : ['20:45', `in ${Math.trunc(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`];
    if (c.big !== want[0] || c.small !== want[1]) wrong.push([sec, c.big, c.small]);
  }
  check('the time left at each of 7,301 seconds, and between two', wrong, []);
}
const at = (d, now) => { const c = L.count(d, se(now)); return `${c.big} / ${c.small}`; };
check('7 min 40 s are 7 minutes, as on the platform', at(train('2026-12-22T20:45:00'), '2026-12-22T20:37:20'), '7 / minutes');
check('by the forecast, not the timetable', at(train('2026-12-22T20:45:00', { expected: '2026-12-22T20:49:00' }), '2026-12-22T20:37:20'), '11 / minutes');
check('at the platform', at(train('2026-12-22T20:45:00', { state: 'ATSTOP' }), '2026-12-22T20:44:20'), 'Now / at the platform');
check('... but one that waits there for its time has that time left', at(train('2026-12-22T20:45:00', { state: 'ATSTOP' }), '2026-12-22T20:39:10'), '5 / minutes');
check('a cancelled one has none', at(train('2026-12-22T20:45:00', { state: 'CANCELLED' }), '2026-12-22T20:39:10'), '— / cancelled');
check('tomorrow\'s first, late in the evening', at(train('2026-12-23T04:15:00'), '2026-12-22T23:40:00'), '04:15 / tomorrow, in 4 h 35 min');
check('after midnight it is today\'s', at(train('2026-12-23T04:15:00'), '2026-12-23T00:40:00'), '04:15 / in 3 h 35 min');

// ── How it is doing ──────────────────────────────────────────────────────────
const NOW = '2026-12-22T20:33:20';
const badge = (more, now = NOW) => { const b = L.badge(train('2026-12-22T20:45:00', more), se(now)); return `${b.text}|${b.kind}`; };
check('by its delay', [-12, -2, -1, 0, 1, 2, 65].map((delayMin) => badge({ delayMin })), ['−12 min|early', '−2 min|early', 'On time|ok', 'On time|ok', 'On time|ok', '+2 min|late', '+65 min|late']);
check('one that has not set out is planned, not on time', badge({ live: false, prediction: '' }), 'Planned|');
check('by its state', Object.keys(D.STATE_LABEL).map((state) => badge({ state }).split('|')[0]),
  ['On time', 'Not confirmed', 'Not calling here', 'At the platform', 'Boarding', 'Doors closed', 'Departed', 'Departed', 'Departed', 'Departed', 'Cancelled', 'Cancelled', 'Replaced']);
check('a state nobody has heard of is not made a word of', badge({ state: 'SOMETHING_NEW' }), 'On time|ok');
check('one whose place is not known', [badge({ prediction: 'LOSTCONTACT' }), badge({ prediction: 'UNRELIABLE' })], ['Uncertain|warn', 'Uncertain|warn']);
check('cancelled stands before late', badge({ state: 'CANCELLED', delayMin: 9 }), 'Cancelled|cancel');
check('one of the planner\'s that has gone', [badge({ planned: true }, '2026-12-22T20:46:30'), badge({ planned: true }, '2026-12-22T20:45:40')], ['Departed|', 'On time|ok']);

const said = (more) => L.spoken(train('2026-12-22T20:45:00', more), { toName: 'Uppsala C' });
check('in a sentence', [said(), said({ live: false }), said({ expected: '2026-12-22T20:50:00' }), said({ state: 'CANCELLED' }), said({ platform: '' })],
  ['20:45 to Uppsala C, platform 3, on time', '20:45 to Uppsala C, platform 3', '20:45 to Uppsala C, now expected 20:50, platform 3', '20:45 to Uppsala C, cancelled', '20:45 to Uppsala C, on time']);

// ── A row, and the next train's times ────────────────────────────────────────
const there = (late = 0) => (d) => ({ when: new Date(+d.expected + 49 * MIN), late });
const row = (d, c) => { const h = L.cellsHtml(d, c), out = {}; for (const k of Object.keys(h)) out[k] = words(h[k]); return out; };
check('a row', row(train('2026-12-22T21:15:00'), ctx(NOW, { arrival: there() })),
  { count: '41 min', time: '21:15', arr: 'at Uppsala C 22:04', dest: '40 Uppsala C', plat: 'Pl. 3', badge: 'On time', dev: '' });
check('past an hour its wait is in hours', row(train('2026-12-22T21:35:00'), ctx(NOW)).count, '1 h 01');
check('late: both times', row(train('2026-12-22T21:15:00', { expected: '2026-12-22T21:21:00' }), ctx(NOW)).time, '21:15 → 21:21');
check('a minute late is not said', row(train('2026-12-22T21:15:00', { expected: '2026-12-22T21:16:00' }), ctx(NOW)).time, '21:15');
check('tomorrow is said', row(train('2026-12-23T04:15:00'), ctx('2026-12-22T23:40:00')).time, '04:15 tomorrow');
check('with the way to the station told, when to leave', row(train('2026-12-22T21:15:00'), ctx(NOW, { walk: 8 })).time, '21:15 leave 21:07');
check('... not for one that is too late to catch', row(train('2026-12-22T20:40:00'), ctx(NOW, { walk: 8 })).time, '20:40');
check('... nor for one that is cancelled', row(train('2026-12-22T21:15:00', { state: 'CANCELLED' }), ctx(NOW, { walk: 8 })).time, '21:15');
check('another platform than the planned one', row(train('2026-12-22T21:15:00', { platform: '4' }), ctx(NOW, { platformWas: () => '3' })).plat, 'Pl. 4 not 3');
check('... the planned one is no news', row(train('2026-12-22T21:15:00'), ctx(NOW, { platformWas: () => '3' })).plat, 'Pl. 3');
check('at another time the clock stands first, and how long it takes', (({ count, time }) => [count, time])(row(train('2026-12-23T07:15:00'), ctx(NOW, { clock: true, day: se('2026-12-23T12:00:00'), arrival: there() }))), ['07:15', '49 min']);
check('... and the day where it is not the one asked for', row(train('2026-12-24T00:15:00'), ctx(NOW, { clock: true, day: se('2026-12-23T12:00:00'), arrival: there() })).time, '49 min Thursday');

const times = (d, c) => words(L.timesHtml(d, c));
check('the next train\'s times', times(train('2026-12-22T20:45:00'), ctx(NOW, { arrival: there() })), 'Scheduled 20:45 Platform 3 At Uppsala C 21:34');
check('... late, with the way told', times(train('2026-12-22T20:45:00', { expected: '2026-12-22T20:50:00' }), ctx(NOW, { arrival: there(5), walk: 8 })), 'Leave by 20:42 in 8 min Scheduled 20:45 Expected 20:50 Platform 3 At Uppsala C 21:39');
check('late at the far end is marked from two minutes', [0, 1, 2, 9].map((n) => /sl-arr-late/.test(L.timesHtml(train('2026-12-22T20:45:00'), ctx(NOW, { arrival: there(n) })))), [false, false, true, true]);
{
  const bad = '<img src=x onerror=alert(1)>"\'&';
  const d = train('2026-12-22T21:15:00', { line: bad, destination: bad, platform: bad, deviations: [{ message: bad }] });
  const all = Object.values(L.cellsHtml(d, ctx(NOW, { toName: bad, arrival: there(), platformWas: () => bad + '1' }))).join('') + L.timesHtml(d, ctx(NOW, { toName: bad, arrival: there(), platformWas: () => bad + '1' }));
  check('nothing an answer says becomes markup', [/<img/.test(all), (all.match(/&lt;img/g) || []).length >= 8], [false, true]);
}

// ── When to leave ────────────────────────────────────────────────────────────
const d45 = train('2026-12-22T20:45:00');
check('eight minutes from the station', T.hhmm(V.leaveBy(d45, 8)), '20:37');
check('... of a late train, later', T.hhmm(V.leaveBy(train('2026-12-22T20:45:00', { expected: '2026-12-22T20:52:00' }), 8)), '20:44');
const leave = (now) => { const w = V.leaveWords(V.leaveBy(d45, 8), se(`2026-12-22T${now}`)); return `${w.text}|${w.tone}`; };
check('in words, as it comes nearer', ['19:20:00', '20:20:00', '20:32:00', '20:32:01', '20:36:00', '20:36:01', '20:37:00', '20:37:30', '20:37:31', '20:41:00'].map(leave),
  ['|later', 'in 17 min|later', 'in 5 min|later', 'in 4 min|soon', 'in 1 min|soon', 'now|now', 'now|now', 'now|now', '1 min ago|missed', '4 min ago|missed']);
check('there is time until half a minute after', ['20:36:59', '20:37:30', '20:37:31'].map((t) => V.canCatch(d45, 8, se(`2026-12-22T${t}`))), [true, true, false]);

const due = (d, now, { walk = 8, next = null, r = { key: d45.key } } = {}) => { const w = V.due(r, d, next, walk, se(`2026-12-22T${now}`)); return w && w.what; };
check('a reminder comes when it is time to leave, half a minute early', ['20:36:29', '20:36:30', '20:44:00'].map((t) => due(d45, t)), [null, 'leave', 'leave']);
check('... ten minutes before the train where no way is told', ['20:34:29', '20:34:30'].map((t) => due(d45, t, { walk: 0 })), [null, 'leave']);
const late45 = train('2026-12-22T20:45:00', { expected: '2026-12-22T20:55:00' });
check('... and moves with the train', ['20:36:30', '20:46:30'].map((t) => due(late45, t)), [null, 'leave']);
check('a cancelled train is told of at once', due(train('2026-12-22T20:45:00', { state: 'CANCELLED' }), '20:00:00'), 'cancelled');
check('... with the next that runs', V.due({ key: 'x' }, train('2026-12-22T20:45:00', { state: 'CANCELLED' }), late45, 8, se('2026-12-22T20:00:00')).next === late45, true);
check('one that has gone', [due(null, '20:50:00'), due(train('2026-12-22T20:45:00', { state: 'DEPARTED' }), '20:45:20')], ['gone', 'gone']);
check('no reminder has nothing to say', V.due(null, d45, null, 8, se('2026-12-22T20:44:00')), null);
check('a way is a whole number of minutes, and no day\'s march', ['8', 8.4, -3, 1000, 'x', null].map(V.whole), [8, 8, 0, 90, 0, 0]);

// ── Another time ─────────────────────────────────────────────────────────────
check('it opens on the first day that time is still ahead', [O.dayFor('08:30', se('2026-12-22T20:33:00')), O.dayFor('21:00', se('2026-12-22T20:33:00')), O.dayFor('20:33', se('2026-12-22T20:33:00'))], [1, 0, 0]);
check('the first time asked: an hour from now, on the quarter', ['20:33:20', '20:45:00', '23:50:00'].map((t) => O.firstTime(se(`2026-12-22T${t}`))), ['21:45', '21:45', '01:00']);

// ── Another way ──────────────────────────────────────────────────────────────
const way = (leaves, arrives, ...on) => ({ leaves: se(`2026-12-23T${leaves}`), arrives: se(`2026-12-23T${arrives}`), rides: on.map((o, i) => ({ on: o, from: 'a', to: `place ${i + 1}`, leaves: se(`2026-12-23T${leaves}`) })) });
const all = [way('01:40', '03:19', 'bus 595', 'bus 593'), way('02:44', '04:19', 'bus 595', 'bus 593'), way('03:44', '05:01', 'bus 595', 'bus 593'), way('04:15', '05:04', 'train 40'), way('01:00', '03:00', 'bus 1', 'bus 2'), way('03:00', '04:50', 'bus 40X')];
const worth = (now, there) => O.sooner(all, se(`2026-12-23T${now}`), there && se(`2026-12-23T${there}`)).map((w) => T.hhmm(w.leaves));
check('only what is there five minutes sooner than the train, and still to come', worth('01:10', '05:04'), ['01:40', '02:44', '03:00']);
check('... three at the most, with no train to be sooner than', worth('00:30', null), ['01:40', '02:44', '03:44']);
check('... none, when none is', worth('01:10', '03:00'), []);
check('how one goes', [O.inWords(all[0].rides), O.inWords(way('01:00', '02:00', 'bus 1', 'metro 14', 'train 40').rides), O.inWords(all[5].rides)],
  ['bus 595 to place 1, then bus 593', 'bus 1 to place 1, then metro 14 to place 2, then train 40', 'bus 40X']);

console.log(`\n${pass}/${pass + fail} checks pass`);
process.exitCode = fail ? 1 : 0;

/*
  What is remembered: days and weeks, who ate what, and that nothing that comes
  from a file or an old version can upset the page.
  Run: node gronsaker/tests/test-store.js
*/
'use strict';
const assert = require('node:assert');
const V = require('../js/gronsaker-veg.js');
const S = require('../js/gronsaker-store.js');
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more ? ': ' + more : '')); };
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, what); };

// ── Days ────────────────────────────────────────────────────────────────────
{
  same('half past midnight belongs to the day before', S.today(new Date(2026, 11, 25, 0, 30)), '2026-12-24');
  same('one minute to four too', S.today(new Date(2026, 11, 25, 3, 59)), '2026-12-24');
  same('at four the new day begins', S.today(new Date(2026, 11, 25, 4, 0)), '2026-12-25');
  same('and lasts over midnight at the turn of the year', S.today(new Date(2027, 0, 1, 2, 0)), '2026-12-31');
  same('the night when the clocks go forward', [S.today(new Date(2027, 2, 28, 1, 59)), S.today(new Date(2027, 2, 28, 4, 1))], ['2027-03-27', '2027-03-28']);
  same('the night when they go back', [S.today(new Date(2026, 9, 25, 2, 30)), S.today(new Date(2026, 9, 25, 4, 1))], ['2026-10-24', '2026-10-25']);
  same('days are counted over months, years and leap days', [S.plus('2026-12-31', 1), S.plus('2027-03-01', -1), S.plus('2028-02-28', 1), S.plus('2026-10-24', 2), S.plus('2027-03-27', 2)], ['2027-01-01', '2027-02-28', '2028-02-29', '2026-10-26', '2027-03-29']);
  same('Christmas Day 2026 is a Friday', S.weekday('2026-12-25'), 4);
  same('the week begins on Monday', S.week('2026-12-25').days, ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']);
  for (const [day, key] of [['2026-12-25', '2026-W52'], ['2026-12-31', '2026-W53'], ['2027-01-03', '2026-W53'], ['2027-01-04', '2027-W01'], ['2024-12-30', '2025-W01'], ['2023-01-01', '2022-W52'], ['2020-12-31', '2020-W53'], ['2021-01-04', '2021-W01'], ['2026-01-01', '2026-W01']]) same('the week of ' + day, S.week(day).key, key);
  // Every day for thirty years: the seven of a week share its key, and the keys go up by one.
  let last = '', weeks = 0;
  for (let d = '2020-01-06'; d < '2050-01-01'; d = S.plus(d, 7)) {
    const w = S.week(d);
    ok('a week has one key', w.days.every(x => S.week(x).key === w.key) && w.days[0] === d, d);
    ok('and weeks come in order', !last || w.week === last.week + 1 && w.year === last.year || w.week === 1 && w.year === last.year + 1 && last.week >= 52, d);
    last = w; weeks++;
  }
  ok('thirty years were gone through', weeks > 1560);
  const f = '2026-12-25';
  same('yesterday, and the day before that', [S.meant({ back: 0 }, f), S.meant({ back: 1 }, f), S.meant({ back: 2 }, f)], ['2026-12-25', '2026-12-24', '2026-12-23']);
  same('the last Monday, Saturday and Friday; but "i fredags" is not today', [S.meant({ weekday: 0 }, f), S.meant({ weekday: 5 }, f), S.meant({ weekday: 4 }, f), S.meant({ weekday: 4, past: true }, f), S.meant({ weekday: 0, past: true }, f)], ['2026-12-21', '2026-12-19', '2026-12-25', '2026-12-18', '2026-12-21']);
  const on = (date, month, now = f) => S.meant({ date, ...(month && { month }) }, now);
  same('a date: the last time it was that day, which may be today', [on(23, 12), on(25, 12), on(26, 12), on(1, 1), on(31, 10)], ['2026-12-23', '2026-12-25', '2025-12-26', '2026-01-01', '2026-10-31']);
  same('without a month: this month or the one before that has it', [on(23), on(25), on(26), on(31), on(30, 0, '2027-03-05'), on(31, 0, '2026-07-01')], ['2026-12-23', '2026-12-25', '2026-11-26', '2026-10-31', '2027-01-30', '2026-05-31']);
  same('a leap day is some years back, and what is no day is none', [on(29, 2), on(29, 2, '2028-03-01'), on(31, 2), on(45, 12)], ['2024-02-29', '2028-02-29', null, null]);
  const n = '2027-01-02', at = (d, now = n) => S.meant(d, now);
  same('a year that is said is that one, and a day to come is none', [at({ date: 31, month: 12, year: 2025 }), at({ date: 2, month: 1, year: 2027 }), at({ date: 3, month: 1, year: 2027 }), at({ date: 29, month: 2, year: 2026 })], ['2025-12-31', '2027-01-02', null, null]);
  same('a day of the week before this one', [at({ weekday: 1, week: 1 }), at({ weekday: 5, week: 1 }), at({ weekday: 6, week: 1 }, '2027-01-04')], ['2026-12-22', '2026-12-26', '2027-01-03']);
  same('the day before and after', [at({ date: 31, month: 12, plus: -1 }), at({ date: 31, month: 12, plus: 1 }), at({ weekday: 5, past: true, plus: 1 }), at({ back: 0, plus: 1 }), at({ date: 2, month: 1, plus: 1 })], ['2026-12-30', '2027-01-01', '2026-12-27', null, '2026-01-03']);
  // Easter as the almanac has it, and what goes by it.
  same('Easter Sunday', [2000, 2008, 2019, 2024, 2025, 2026, 2027, 2028, 2038, 2049, 2076].map(y => at({ easter: 0 }, `${y}-12-31`)), ['2000-04-23', '2008-03-23', '2019-04-21', '2024-03-31', '2025-04-20', '2026-04-05', '2027-03-28', '2028-04-16', '2038-04-25', '2049-04-18', '2076-04-19']);
  for (let y = 2000; y < 2099; y++) { const e = at({ easter: 0 }, `${y}-12-31`); ok('Easter is a Sunday from 22 March to 25 April', S.weekday(e) === 6 && e >= `${y}-03-22` && e <= `${y}-04-25`, e); }
  same('before it has been, it was last year', [at({ easter: -2 }), at({ easter: -2 }, '2027-03-25'), at({ easter: -2 }, '2027-03-26'), at({ easter: 39 }, '2027-05-06'), at({ easter: -47 }, '2027-02-09')], ['2026-04-03', '2026-04-03', '2027-03-26', '2027-05-06', '2027-02-09']);
  same('the first Friday from the 19th of June, the Sundays of Advent, Mother\'s Day, All Saints\'', [at({ weekday: 4, date: 19, month: 6 }), at({ weekday: 4, date: 19, month: 6 }, '2027-07-01'), at({ weekday: 6, date: 27, month: 11 }), at({ weekday: 6, date: 18, month: 12 }), at({ weekday: 6, date: 25, month: 5 }), at({ weekday: 5, date: 31, month: 10 })], ['2026-06-19', '2027-06-25', '2026-11-29', '2026-12-20', '2026-05-31', '2026-10-31']);
  same('whichever was last', [at({ date: 26, month: 12, or: { easter: 1 } }), at({ date: 26, month: 12, or: { easter: 1 } }, '2027-03-29'), at({ date: 5, month: 1, or: { date: 1, month: 5 } }, '2027-01-08'), at({ date: 5, month: 1, or: { date: 1, month: 5 } }, '2027-05-02')], ['2026-12-26', '2027-03-29', '2027-01-05', '2027-05-01']);
  same('what may be a time is a day only when it was lately', [at({ date: 23, month: 12, maybe: true }), at({ date: 20, month: 12, maybe: true }), at({ date: 19, month: 12, maybe: true }), at({ date: 12, month: 10, maybe: true })], ['2026-12-23', '2026-12-20', null, null]);
  same('what is a day and what is not', ['2026-12-25', '2026-02-29', '2028-02-29', '2026-13-01', '2026-1-1', 'x', null, 20261225, '2026-04-31'].map(S.isDay), [true, false, true, false, false, false, false, false, false]);
}

// ── Who ate what ────────────────────────────────────────────────────────────
const family = () => { const a = S.fresh(); a.family = [{ id: 'ma', name: 'Mamma', animal: 'rav', goal: 5 }, { id: 'pa', name: 'Pappa', animal: 'bjorn', goal: 5 }, { id: 'el', name: 'Elsa', animal: 'kanin', goal: 5 }]; return a; };
{
  const a = family(), day = '2026-12-25';
  same('nobody ticked is everybody', S.here(a), ['ma', 'pa', 'el']);
  a.here = ['el', 'ma', 'gone'];
  same('those who are ticked, in the family\'s order', S.here(a), ['ma', 'el']);
  same('noted for two', [S.put(a, day, 'ma', 'gurka'), S.put(a, day, 'el', 'gurka')], [true, true]);
  same('and for nobody else', a.days, { [day]: { ma: ['gurka'], el: ['gurka'] } });
  same('taken back from both', [S.put(a, day, 'ma', 'gurka', false), S.put(a, day, 'el', 'gurka', false)], [true, true]);
  same('and nothing is left behind', a.days, {});
  S.put(a, day, 'el', 'morot'); S.put(a, day, 'el', 'arter'); S.put(a, day, 'el', 'tomat');
  same('kept in the order it was noted', S.eaten(a, day, 'el'), ['morot', 'arter', 'tomat']);
  same('twice is once', S.put(a, day, 'el', 'arter'), false);
  same('taking back what is not there changes nothing', S.put(a, day, 'pa', 'arter', false), false);
  S.put(a, day, 'el', 'arter', false);
  same('taken back out of the middle', S.eaten(a, day, 'el'), ['morot', 'tomat']);
  for (let i = 0; i < 400; i++) S.put(a, day, 'pa', 'x' + i);
  same('a day has an end', S.eaten(a, day, 'pa').length, S.MOST.day);
  a.taste = { pa: { morot: 3 }, el: { tomat: 1 } }; a.calls = { jag: ['pa'], barnen: ['pa', 'el'] }; a.set.who = 'pa';
  S.drop(a, 'pa');
  same('whoever leaves takes their days along', [a.family.length, Object.keys(a.days[day])], [2, ['el']]);
  same('and what they thought of it', a.taste, { el: { tomat: 1 } });
  same('and are not meant by anything any longer, nor by a press', [a.calls, a.set], [{ barnen: ['el'] }, S.fresh().set]);
  S.drop(a, 'el');
  same('and an empty day goes, and the one who is left is everybody', [a.days, a.here], [{}, []]);
  const b = family(), c = family();
  b.here = ['el', 'ma']; S.drop(b, 'pa');
  c.here = ['el', 'ma']; S.drop(c, 'el');
  same('two who were ticked are everybody when the third has left, and one of two is not', [b.here, c.here], [[], ['ma']]);
  same('all of them ticked is everybody in what is read, too', [['el', 'pa', 'ma'], ['pa', 'ma', 'ma']].map(here => S.sound({ ...family(), here }).here), [[], ['pa', 'ma']]);
}
{
  const ids = new Set(Array.from({ length: 1200 }, () => S.newId('m', 1)));
  ok('ids made in the same moment differ', ids.size === 1200);
  ok('and are such as are kept', [...ids].slice(0, 50).every(id => /^[a-z][a-z0-9]{1,23}$/.test(id)));
  same('a name is made tidy', [S.tidy('  Anna\u0000 \n Karin  ', 20), S.tidy('x'.repeat(50), 20).length, S.tidy(null, 5)], ['Anna Karin', 20, '']);
}

{
  const a = family(), day = '2026-12-25', kept = more => S.sound(JSON.parse(JSON.stringify({ ...a, ...more })));
  a.own = [S.own('Tång', 'gron')];
  const [{ id }] = a.own;
  S.put(a, day, 'ma', id); S.put(a, day, 'el', id); S.put(a, day, 'el', id, false); S.put(a, day, 'el', 'gurka');
  same('how often a sort of their own has been noted is counted with it, and kept', [a.own[0].n, kept().own], [2, a.own]);
  same('as long as it is a number', [-1, 0, 1.5, '3', 1e99, null].map(n => 'n' in kept({ own: [{ ...a.own[0], n }] }).own[0]), Array(6).fill(false));
  ok('a sort or a dish that a family has made is told by its id, for years to come', S.isMade(id) && S.isMade(S.newId('r', new Date(2058, 11, 31).getTime())));
  same('and nothing of the page\'s own looks like one', [...V.VEG, ...V.DISHES].filter(v => S.isMade(v.id)), []);
  same('the page\'s sort of a name, if it has one', ['Äpplen', ' GURKA ', 'Tång', ''].map(S.paged), ['apple', 'gurka', undefined, undefined]);
  same('whom a press is for to begin with: one who is there, or everybody', ['pa', 'xx', ['pa'], 7].map(who => kept({ set: { who } }).set.who), ['pa', undefined, undefined, undefined]);
  same('which is this phone\'s own, so that a file does not say it', S.fromFile(S.toFile({ ...a, set: { ...a.set, who: 'pa' } })).all.set, S.fresh().set);
}

// ── What each of them wants to reach ────────────────────────────────────────
{
  const a = family(), m = a.family[2], at = (...by) => { for (const n of by) S.aim(a, m, n); return S.goal(a, m); }, times = (n, by) => Array(n).fill(by);
  same('to begin with it is for a day', [S.weekly(a), 'per' in a, S.goal(a, m)], [false, false, 5]);
  same('one more, one less, and never past the least and the most', [at(1), at(-1, -1), at(...times(9, -1)), at(...times(30, 1))], [6, 4, 1, 15]);
  m.goal = 5; a.per = 'week';
  same('for a week it is three times as many different ones, until somebody has said how many', [S.weekly(a), S.goal(a, m), 'week' in m], [true, 15, false]);
  same('and an even number', Array.from({ length: 15 }, (_, i) => S.goal(a, { goal: i + 1 })), [3, 6, 9, 10, 15, 20, 20, 25, 25, 30, 35, 35, 40, 40, 45]);
  same('by fives, and one by one below ten', [at(1), at(-1), at(-1), at(-1), at(-1), at(1), at(1), at(1)], [20, 15, 10, 9, 8, 9, 10, 15]);
  same('never past the least and the most', [at(...times(30, 1)), at(...times(60, -1))], [60, 1]);
  m.week = 12; same('from a number between two of them to the nearest', [at(1), (m.week = 12, at(-1)), (m.week = 58, at(1)), (m.week = 58, at(-1))], [15, 10, 60, 55]);
  m.week = 20; delete a.per; same('each of the two is remembered', [S.goal(a, m), at(1), m.week, (a.per = 'week', S.goal(a, m)), m.goal], [5, 6, 20, 20, 6]);
}

// ── What is read ────────────────────────────────────────────────────────────
{
  for (const bad of [null, undefined, 5, 'x', [], [1], { family: 5 }, { family: [null, 5, {}, { id: 'a' }, { id: 'ab', name: '' }, { id: '__proto__', name: 'X' }] }, { days: [] }, { days: { '2026-12-25': 5 } }]) same('nothing to use gives an empty one: ' + JSON.stringify(bad), S.sound(bad), S.fresh());
  const a = family();
  a.days = { '2026-12-25': { ma: ['gurka', 'gurka', 'nysort', 5, '../x', 'A'], xx: ['gurka'] }, '2026-02-30': { ma: ['gurka'] }, __proto__: { ma: ['gurka'] } };
  a.set = { sound: 'yes', faces: 0 }; a.seen = ['tips', '<b>', 7]; a.wish = ['majrova', 'majrova']; a.taste = { ma: { gurka: 3, tomat: 9 }, xx: { gurka: 1 } };
  a.cards = { '2026-W52': Array(16).fill('v:gurka'), '2026-W51': ['v:gurka'], x: Array(16).fill('v:gurka'), '2026-W50': Array(16).fill('<img>') };
  a.own = [{ id: 'e1', name: 'Okra', colour: 'gron' }, { id: 'gurka', name: 'Falsk', colour: 'gron' }, { id: 'e2', name: 'Lila sak', colour: 'svart', kind: 'sak' }, { id: 'e3', name: 'Rambutan', colour: 'rod', kind: 'frukt' }];
  a.dishes = [{ id: 'r1', name: 'Vår sallad', veg: ['gurka', 'tomat'] }, { id: 'r2', name: 'Tom', veg: [] }];
  a.calls = JSON.parse('{ "jag": ["ma"], "barnen": ["el", "xx", "el"], "b c": ["ma"], "tom": [], "alla": 7, "__proto__": ["ma"], "constructor": ["pa"] }');
  a.off = ['notter', 'kiwi', 'kiwi', 'gront', '<b>', 7, 'e1', 'enframtidasort'];
  a.dished = JSON.parse('{ "tacos": { "day": "2026-12-20", "veg": ["tomat", "tomat", "majs", 5] }, "r1": { "day": "x", "veg": ["gurka"] }, "r2": { "day": "2026-12-20", "veg": [] }, "r3": 7, "../x": { "day": "2026-12-20", "veg": ["gurka"] }, "__proto__": { "day": "2026-12-20", "veg": ["gurka"] } }');
  const b = S.sound(a);
  same('who is meant: words, and those who are there', Object.entries(b.calls), [['jag', ['ma']], ['barnen', ['el']], ['constructor', ['pa']]]);
  same('days that are none, somebody unknown and nonsense go; a vegetable not yet known stays', b.days, { '2026-12-25': { ma: ['gurka', 'nysort'] } });
  same('choices', b.set, { sound: false, faces: true });
  same('marks', b.seen, ['tips']);
  same('wishes once', b.wish, ['majrova']);
  same('tastes', b.taste, { ma: { gurka: 3 } });
  same('cards', Object.keys(b.cards), ['2026-W52']);
  same('own sorts: none takes the place of the page\'s, an unknown colour is green and an unknown kind a vegetable', b.own, [{ id: 'e1', name: 'Okra', colour: 'gron', kind: 'gront' }, { id: 'e2', name: 'Lila sak', colour: 'gron', kind: 'gront' }, { id: 'e3', name: 'Rambutan', colour: 'rod', kind: 'frukt' }]);
  same('what is left out: kinds and sorts once, never the vegetables as a whole; what was one word for nuts and seeds is both of them', b.off, ['gnotter', 'gfron', 'kiwi', 'e1', 'enframtidasort']);
  same('what was in a dish the last time', b.dished, { tacos: { day: '2026-12-20', veg: ['tomat', 'majs'] } });
  same('nothing is left out in a store that knows nothing of it', S.sound({ family: a.family }).off, []);
  const on = id => S.isOn(b, S.veg(b, id));
  same('a kind goes with all that is in it, a sort alone', ['mandel', 'solrosfron', 'jordnotter', 'kiwi', 'banan', 'gurka', 'e1', 'e2', 'e3', 'ingen'].map(on), [false, false, false, false, true, true, false, true, true, false]);
  const left = (...off) => ['mandel', 'solrosfron', 'jordnotter', 'pumpafron', 'banan', 'e7', 'e8'].filter(id => { const all = { ...S.fresh(), off, own: [{ id: 'e7', name: 'Nötmix', colour: 'vit', kind: 'notter' }, { id: 'e8', name: 'Rambutan', colour: 'rod', kind: 'frukt' }] }; return !S.isOn(all, S.veg(all, id)); });
  same('nuts and seeds go one by one, and one\'s own of that kind with the nuts', [left('gnotter'), left('gfron'), left('frukt'), left('bar')], [['mandel', 'jordnotter', 'e7'], ['solrosfron', 'pumpafron'], ['banan', 'e8'], []]);
  same('a sort of one\'s own says which kind it is', ['e1', 'e3'].map(id => S.veg(b, id).kind), ['gront', 'frukt']);
  same('dishes', b.dishes, [{ id: 'r1', name: 'Vår sallad', veg: ['gurka', 'tomat'] }]);
  same('reading it twice changes nothing', S.sound(JSON.parse(JSON.stringify(b))), b);
  // What a family had made for itself before the page knew of it is the page's from then on, wherever it stands.
  const older = S.sound({
    family: [{ id: 'm1', name: 'A', animal: 'rav', goal: 5 }],
    own: [{ id: 'e1', name: 'Äpple', colour: 'rod' }, { id: 'e2', name: 'JORDGUBBE', colour: 'rod' }, { id: 'e3', name: 'Rambutan', colour: 'rod' }, { id: 'e4', name: 'Tistelnötter', colour: 'vit' }, { id: 'e5', name: 'Hallon', colour: 'rod', kind: 'gront' }],
    days: { '2026-12-25': { m1: ['e1', 'gurka', 'apple', 'e2', 'e3'] } }, dishes: [{ id: 'r1', name: 'Kräm', veg: ['e2', 'e5', 'jordgubbar'] }], dished: { r1: { day: '2026-12-25', veg: ['e5', 'e3'] } }, wish: ['e5', 'e3'], off: ['e1', 'e4'], taste: { m1: { e1: 3, apple: 1, e2: 2, e3: 1 } },
  });
  same('their own that the page knows are the page\'s, the others have their kind by the name', older.own.map(o => [o.id, o.kind]), [['e3', 'gront'], ['e4', 'notter']]);
  same('in the days, once each', older.days, { '2026-12-25': { m1: ['apple', 'gurka', 'jordgubbar', 'e3'] } });
  same('in dishes, wishes and what is left out', [older.dishes[0].veg, older.dished.r1.veg, older.wish, older.off], [['jordgubbar', 'hallon'], ['hallon', 'e3'], ['hallon', 'e3'], ['apple', 'e4']]);
  same('and in what they thought of it, where the page\'s own word goes first', older.taste, { m1: { apple: 1, jordgubbar: 2, e3: 1 } });
  same('and that is done once', S.sound(JSON.parse(JSON.stringify(older))), older);
  const c = S.sound({ family: [{ id: 'aa', name: 'A', animal: 'drake', goal: 99 }, { id: 'aa', name: 'B' }, { id: 'bb', name: 'B', animal: 'rav', goal: -4 }, { id: 'cc', name: 'C', goal: 2.5 }] }, ['kanin', 'rav']);
  same('an unknown animal, a goal out of bounds, the same id twice', c.family, [{ id: 'aa', name: 'A', animal: 'kanin', goal: 15 }, { id: 'bb', name: 'B', animal: 'rav', goal: 1 }, { id: 'cc', name: 'C', animal: 'kanin', goal: 5 }]);
  const weeks = [99, -4, 2.5, '12', null, 12].map(week => S.sound({ family: [{ id: 'm1', name: 'A', week }] }).family[0]);
  same('a goal for the week out of bounds, and what is none', weeks.map(m => ('week' in m ? m.week : 'none')), [60, 1, 'none', 'none', 'none', 12]);
  same('for the week, or else for the day', ['week', 'day', 'WEEK', 7, null, ['week'], {}].map(per => S.sound({ family: [{ id: 'm1', name: 'A' }], per })).map(s => ('per' in s ? s.per : 'none')), ['week', ...Array(6).fill('none')]);
  same('nobody has a name for an id that every object answers to', [S.sound({ family: [{ id: 'constructor', name: 'Kalle' }, { id: 'm2', name: 'Lisa' }], days: { '2026-12-25': { constructor: ['gurka'], m2: ['gurka', 'constructor'] } } })].map(s => [s.family.map(m => m.id), s.days]), [[['m2'], { '2026-12-25': { m2: ['gurka'] } }]]);
  ok('a star for every vegetable there can be', S.sound({ family: [{ id: 'm1', name: 'A' }], wish: Array.from({ length: 300 }, (_, i) => 'v' + i) }).wish.length === 300);
  // A card is kept as long as its rows are to count: for years. What no square can say is none.
  const years = Object.fromEntries(Array.from({ length: 1040 }, (_, i) => [`${2027 + Math.floor(i / 52)}-W${String(i % 52 + 1).padStart(2, '0')}`, Array(16).fill('v:gurka')])), cards = S.sound({ family: [{ id: 'm1', name: 'A' }], cards: years }).cards;
  same('the cards of nineteen years, the latest', [Object.keys(cards).length, '2046-W52' in cards, '2027-W01' in cards], [1000, true, false]);
  same('a square that every object answers to spoils the card', Object.keys(S.sound({ family: [{ id: 'm1', name: 'A' }], cards: { '2026-W50': ['t:constructor', ...Array(15).fill('v:gurka')], '2026-W51': ['v:valueof', ...Array(15).fill('v:gurka')], '2026-W52': ['vgurka', ...Array(15).fill('v:gurka')], '2026-W53': Array(16).fill('b:m') } }).cards), ['2026-W51', '2026-W53']);
  same('two families that have become one have room, and there is an end to that too', [30, 60].map(n => S.sound({ family: Array.from({ length: n }, (_, i) => ({ id: 'm' + i, name: 'N' + i })) }).family.length), [30, 40]);
}
{
  const a = S.fresh();
  a.family = [{ id: 'm1', name: 'A', animal: 'rav', goal: 5 }, { id: 'm2', name: 'B', animal: 'rav', goal: 5 }];
  S.call(a, 'barnen', ['m2']); S.call(a, 'jag', ['m1']); S.call(a, 'barnen', ['m1', 'm2']);
  same('who is meant by a word, the last answer first of all', a.calls, { jag: ['m1'], barnen: ['m1', 'm2'] });
  S.call(a, 'jag', []);
  same('and nobody, to be asked again', a.calls, { barnen: ['m1', 'm2'] });
  for (let i = 0; i < 200; i++) S.call(a, 'w' + i, ['m1']);
  const kept = S.sound(JSON.parse(JSON.stringify(a)));
  same('the oldest go when they are many, and what is there is kept', [Object.keys(a.calls).length, 'w199' in a.calls, 'w0' in a.calls, kept.calls], [80, true, false, a.calls]);
}
{
  const a = S.fresh();
  S.dished(a, 'tacos', '2026-12-18', ['tomat', 'majs']); S.dished(a, 'tacos', '2026-12-25', ['tomat', 'gurka']);
  same('a dish remembers what was in it the last time', a.dished, { tacos: { day: '2026-12-25', veg: ['tomat', 'gurka'] } });
  S.dished(a, 'tacos', '2026-12-25', ['gurka', 'avokado']);
  same('and all of it, when it was noted twice that day', a.dished.tacos.veg, ['tomat', 'gurka', 'avokado']);
}
{
  const kept = {}, storage = { getItem: k => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = v; } }, a = family();
  S.put(a, '2026-12-25', 'el', 'gurka');
  same('kept and read again', [S.save(storage, a), S.load(storage)], [true, a]);
  kept[S.KEY] = '{"family":[{"id"'; same('half a text is an empty one', S.load(storage), S.fresh());
  same('a browser that keeps nothing', [S.save({ setItem() { throw new Error('full'); } }, a), S.load({ getItem() { throw new Error('shut'); } })], [false, S.fresh()]);
}

// ── The file, and two phones ────────────────────────────────────────────────
{
  const a = family(), day = '2026-12-24';
  S.put(a, day, 'el', 'gurka'); a.own = [{ id: 'e1', name: 'Okra', colour: 'gron', kind: 'gront' }]; a.off = ['gnotter']; S.put(a, day, 'ma', 'e1');
  same('to a file and back', S.fromFile(S.toFile(a)).all, a);

  // Goals for the week.
  const weekly = { ...a, per: 'week', family: a.family.map((m, i) => (i ? m : { ...m, week: 25 })) }, empty = S.fresh();
  same('a file says whether the goals are for a week, and how many', S.fromFile(S.toFile(weekly)).all, weekly);
  same('kept and read again too', S.sound(JSON.parse(JSON.stringify(weekly))), weekly);
  same('what is here goes before what a file says', [S.merge(a, weekly), S.merge(weekly, a)].map(x => [S.weekly(x), x.family[0].week]), [[false, undefined], [true, 25]]);
  same('but where nobody is yet it is as in the file', [S.merge(empty, weekly), S.merge(empty, a), S.merge({ ...empty, per: 'week' }, a)].map(x => [S.weekly(x), x.family[0].week]), [[true, 25], [false, undefined], [true, undefined]]);

  // The mark of whoever shares the family between devices.
  const marked = { ...a, mark: 'k3 fikon' };
  same('a mark stays when the store is read', S.sound(JSON.parse(JSON.stringify(marked))), marked);
  same('but only a short text', [{}, 7, '', 'x'.repeat(81)].map(mark => 'mark' in S.sound({ ...a, mark })), [false, false, false, false]);
  ok('it is not in a file', !S.toFile(marked).includes('fikon'));
  same('nor taken from one', S.fromFile(JSON.stringify({ kind: 'gronsakslandet', ...marked })).all, a);
  same('what is put together with a file keeps the one it had', [S.merge(marked, a).mark, S.merge(a, marked).mark], ['k3 fikon', undefined]);
  same('and what is emptied on purpose keeps it too', [S.emptied(marked), S.emptied(a)], [{ ...S.fresh(), mark: 'k3 fikon' }, S.fresh()]);
  for (const [what, text] of [['no JSON', 'hej'], ['another page\'s file', '{"kind":"bokstaver","family":[{"id":"aa","name":"A"}]}'], ['no family', '{"kind":"gronsakslandet"}'], ['an empty one', ''], ['null', 'null']]) ok(what + ' is told of', typeof S.fromFile(text).error === 'string' && !S.fromFile(text).all);

  const b = S.fresh();
  b.family = [{ id: 'zz', name: 'elsa', animal: 'hund', goal: 3 }, { id: 'mo', name: 'Morfar', animal: 'alg', goal: 5 }, { id: 'ma', name: 'Mor', animal: 'gris', goal: 5 }];
  b.own = [{ id: 'e9', name: 'OKRA', colour: 'rod', kind: 'gront' }, { id: 'e8', name: 'Tång', colour: 'gron', kind: 'gront' }];
  b.off = ['kiwi', 'e9'];
  b.days = { [day]: { zz: ['gurka', 'tomat', 'e9'], mo: ['e8'], ma: ['lok'] }, '2026-12-23': { zz: ['majs'] } };
  b.taste = { zz: { e9: 2, gurka: 1 } }; b.cards = { '2026-W52': Array(16).fill('v:gurka') }; b.wish = ['e9', 'majs']; b.dishes = [{ id: 'r1', name: 'Vår', veg: ['e9', 'gurka'] }];
  a.taste = { el: { gurka: 3 } }; a.calls = { jag: ['pa'] }; b.calls = { jag: ['zz'], barnen: ['zz', 'mo'], barn: [] };
  a.dishes = [{ id: 'r7', name: 'VÅR', veg: ['majs'] }]; a.dished = { r7: { day: '2026-12-20', veg: ['majs'] }, tacos: { day: '2026-12-24', veg: ['tomat'] }, wok: { day: '2026-12-24', veg: ['morot'] } };
  b.dished = { r1: { day: '2026-12-23', veg: ['e9', 'gurka'] }, tacos: { day: '2026-12-24', veg: ['majs', 'tomat'] }, wok: { day: '2026-12-01', veg: ['broccoli'] }, pizza: { day: '2026-12-01', veg: ['oliver'] } };
  const m = S.merge(a, b);
  same('what was in a dish is taken from where it was eaten last, and from both when that was the same day', m.dished, { r7: { day: '2026-12-23', veg: ['e1', 'gurka'] }, tacos: { day: '2026-12-24', veg: ['tomat', 'majs'] }, wok: { day: '2026-12-24', veg: ['morot'] }, pizza: { day: '2026-12-01', veg: ['oliver'] } });
  same('who is meant is asked here first', m.calls, { jag: ['pa'], barnen: ['el', 'mo'] });
  same('one with the same name is the same one, one with the same id too, a new one is added', m.family.map(x => [x.id, x.name, x.animal]), [['ma', 'Mamma', 'rav'], ['pa', 'Pappa', 'bjorn'], ['el', 'Elsa', 'kanin'], ['mo', 'Morfar', 'alg']]);
  same('the days are put together', m.days, { [day]: { el: ['gurka', 'tomat', 'e1'], ma: ['e1', 'lok'], mo: ['e8'] }, '2026-12-23': { el: ['majs'] } });
  same('own vegetables of the same name become one', m.own.map(o => o.id), ['e1', 'e8']);
  same('what is thought here goes before what the file says', m.taste, { el: { e1: 2, gurka: 3 } });
  same('wishes speak of the right ones, and a dish of the same name is the one that was here', [m.wish, m.dishes], [['e1', 'majs'], [{ id: 'r7', name: 'VÅR', veg: ['majs'] }]]);
  same('a dish that comes along speaks of the right ones too', S.merge({ ...a, dishes: [], dished: {} }, b).dishes[0].veg, ['e1', 'gurka']);
  same('what either has left out is left out, one\'s own by the id it has here', m.off, ['gnotter', 'kiwi', 'e1']);
  same('and the card comes along', m.cards['2026-W52'].length, 16);
  same('nothing was changed in what was here', [a.family.length, Object.keys(a.days)], [3, [day]]);
  same('the same file twice changes nothing more', S.merge(m, b), m);
  same('and what was put together can be kept', S.sound(JSON.parse(JSON.stringify(m))), m);

  // Two large families, and all that two phones can hold.
  const many = (n, kind) => Array.from({ length: n }, (_, i) => ({ id: kind + i, name: kind.toUpperCase() + i, animal: 'rav', goal: 5 })), six = S.fresh(), eight = S.fresh();
  six.family = many(6, 'aa'); eight.family = [...many(2, 'aa'), ...many(6, 'bb')];
  same('those who have no room are told of', S.crowded(six, eight).map(x => x.id), ['bb4', 'bb5']);
  same('and are the ones who do not come', S.merge(six, eight).family.map(x => x.id), ['aa0', 'aa1', 'aa2', 'aa3', 'aa4', 'aa5', 'bb0', 'bb1', 'bb2', 'bb3']);
  same('nobody has to stand back where there is room', S.crowded(a, b), []);

  // Two who are called the same are two: by what they are called inside on the same phone, and one by one on another.
  const elsas = (...ids) => { const s = S.fresh(); s.family = ids.map((id, i) => ({ id, name: ['Elsa', 'elsa', 'Mamma'][i], animal: ['rav', 'kanin', 'uggla'][i], goal: 5 })); return s; }, had = s => s.family.map(m => `${m.id} ${Object.values(s.days).flatMap(d => d[m.id] || []).sort().join('+')}`);
  const one = elsas('e1', 'e2', 'm1'), other = elsas('x1', 'x2'), third = elsas('x1');
  for (const [id, veg] of [['e1', 'gurka'], ['e2', 'tomat'], ['m1', 'morot']]) S.put(one, '2027-01-01', id, veg);
  same('read in again where it came from, each is still herself', had(S.merge(one, JSON.parse(JSON.stringify(one)))), ['e1 gurka', 'e2 tomat', 'm1 morot']);
  same('and the other way round in the file', had(S.merge(one, { ...JSON.parse(JSON.stringify(one)), family: one.family.slice().reverse() })), ['e1 gurka', 'e2 tomat', 'm1 morot']);
  same('on another phone with two of that name they are those two', had(S.merge(other, one)), ['x1 gurka', 'x2 tomat', 'm1 morot']);
  same('on one with one of them the other comes along', had(S.merge(third, one)), ['x1 gurka', 'e2 tomat', 'm1 morot']);
  same('nothing is lacking then', [S.beyond(one, S.merge(other, one)), S.beyond(one, S.merge(third, one)), S.beyond(one, third).who], [{ who: [], days: 0 }, { who: [], days: 0 }, ['elsa', 'Mamma']]);
  const nine = S.fresh(); nine.family = [...many(8, 'aa'), { id: 'x1', name: 'Elsa', animal: 'rav', goal: 5 }];
  same('the second of them has to have room too', S.crowded(nine, one).map(m => m.id), ['m1']);
  const full = kind => { const f = S.fresh(); f.family = [{ id: 'm1', name: 'A', animal: 'rav', goal: 5 }]; f.own = Array.from({ length: S.MOST.own }, (_, i) => ({ id: kind + 'e' + i, name: kind + i, colour: 'gron', kind: 'gront' })); f.dishes = Array.from({ length: S.MOST.dishes }, (_, i) => ({ id: kind + 'r' + i, name: kind + i, veg: ['gurka'] })); f.wish = f.own.map(o => o.id); return f; }, both = S.merge(full('x'), full('y'));
  same('what both have made of their own is all there', [both.own.length, both.dishes.length, both.wish.length], [S.MOST.own * 2, S.MOST.dishes * 2, S.MOST.own * 2]);
  same('and stays there', S.sound(JSON.parse(JSON.stringify(both))), both);
}

// ── A text that cannot be read ──────────────────────────────────────────────
{
  const a = family(), text = JSON.stringify(a), broken = t => S.read(t).broken;
  same('what was kept is read', S.read(text), { all: a, broken: false });
  same('nothing at all, and a garden that has been emptied, are not broken', [null, undefined, '', JSON.stringify(S.fresh()), JSON.stringify(S.emptied({ ...a, mark: 'k1' }))].map(broken), Array(5).fill(false));
  same('a mark goes with an emptied one', S.read(JSON.stringify(S.emptied({ ...a, mark: 'k1' }))).all.mark, 'k1');
  same('a text that was cut short is, and so is another kind of text', [text.slice(0, -1), text.slice(0, 40), '{', 'x', '\u0000', '[]', '5', 'null', '"text"', 'true'].map(broken), Array(10).fill(true));
  same('and so are days without anybody who had them', [{ days: { '2026-12-25': { ma: ['gurka'] } } }, { family: [{ id: 'X' }], days: {} }, { family: 'x', days: 'y' }].map(x => broken(JSON.stringify(x))), [true, true, false]);
  same('nothing of it is taken for a garden', S.read(text.slice(0, -1)).all, S.fresh());
  const keep = { getItem: () => text }, none = { getItem() { throw new Error('no'); } };
  same('load() is the same without a word about it', [S.load(keep), S.load(none), S.load({ getItem: () => text.slice(0, 50) })], [a, S.fresh(), S.fresh()]);
}

// ── A month ─────────────────────────────────────────────────────────────────
{
  same('a month by the calendar', [S.month('2026-12-25').key, S.month('2026-12-25').days.length, S.month('2026-12-25').days[0], S.month('2026-12-25').days[30]], ['2026-12', 31, '2026-12-01', '2026-12-31']);
  same('the shortest ones', ['2027-02-10', '2028-02-10', '2026-11-30'].map(d => S.month(d).days.length), [28, 29, 30]);
  let n = 0;
  for (let y = 2026; y < 2031; y++) for (let m = 1; m <= 12; m++) { const x = S.month(`${y}-${String(m).padStart(2, '0')}-01`); n += x.days.length; ok('its days are days, one after another, and all of that month', x.year === y && x.month === m && x.days.every((d, i) => S.isDay(d) && d.startsWith(x.key + '-') && (!i || S.plus(x.days[i - 1], 1) === d))); }
  same('five years of them are all their days', n, 5 * 365 + 1);
}

// ── An earlier copy ─────────────────────────────────────────────────────────
{
  const then = family(), D = '2026-12-20', E = '2026-12-21';
  S.put(then, D, 'el', 'gurka'); S.put(then, D, 'pa', 'morot');
  Object.assign(then, { mark: 'old', saved: '2026-11-01', here: ['pa'], calls: { barnen: ['el'], jag: ['pa'] }, wish: ['fankal'], seen: ['valj'] });
  const now = JSON.parse(JSON.stringify(then));
  S.drop(now, 'pa'); S.put(now, E, 'el', 'tomat'); Object.assign(now, { mark: 'new', saved: '2026-12-01', here: ['el'], calls: { barnen: ['ma', 'el'] }, wish: ['fankal', 'chili'], seen: ['valj', 'lek'], set: { sound: true, faces: false } });

  const back = S.back(now, then);
  same('the family, the days and the wishes are as they were', [back.family, back.days, back.wish], [then.family, then.days, then.wish]);
  same('what is this phone\'s own is as it is now', [back.set, back.saved, back.seen, back.here], [now.set, '2026-12-01', ['valj', 'lek'], []]);
  same('and so is the mark, by which the other phones know it', [back.mark, S.back({ ...now, mark: undefined }, then).mark, 'mark' in S.back(S.fresh(), then)], ['new', undefined, false]);
  same('who is meant by a word is as it was then', back.calls, { barnen: ['el'], jag: ['pa'] });
  same('where nobody is left the choices come with it too', S.back(S.emptied(now), { ...then, set: { sound: true, faces: true, who: 'pa' } }).set, { sound: true, faces: true, who: 'pa' });
  same('and whom one mostly notes for goes, when they are not in it', S.back({ ...now, set: { sound: false, faces: true, who: 'nn' } }, then).set, { sound: false, faces: true });
  same('neither of the two is touched', [now.family.length, now.mark, then.mark, then.here], [2, 'new', 'old', ['pa']]);
  same('and the page keeps it as it is', S.sound(JSON.parse(JSON.stringify(back))), back);

  same('what the copy has that is not here', S.beyond(then, now), { who: ['Pappa'], days: 1 });
  same('and what is here that the copy has not', S.beyond(now, then), { who: [], days: 1 });
  same('two that are the same have nothing for each other', [S.beyond(then, JSON.parse(JSON.stringify(then))), S.beyond(S.fresh(), then)], [{ who: [], days: 0 }, { who: [], days: 0 }]);
  const other = S.fresh(); other.family = [{ id: 'zz', name: 'elsa', animal: 'rav', goal: 5 }]; other.own = [{ id: 'eaa', name: 'Tång', colour: 'gron', kind: 'gront' }];
  S.put(other, D, 'zz', 'gurka'); S.put(other, E, 'zz', 'eaa');
  const mine = JSON.parse(JSON.stringify(then)); mine.own = [{ id: 'ebb', name: 'tång', colour: 'gron', kind: 'gront' }]; S.put(mine, E, 'el', 'ebb');
  same('somebody of the same name is the same, and so is a sort of their own', S.beyond(other, mine), { who: [], days: 0 });
  same('whether it is somebody else\'s day is not said twice', S.beyond(mine, other), { who: ['Mamma', 'Pappa'], days: 1 });
}

// ── A table ─────────────────────────────────────────────────────────────────
{
  const a = family();
  a.own = [{ id: 'eaa', name: 'Mors "tång"; torkad', colour: 'gron', kind: 'gront' }, { id: 'ebb', name: '=1+1', colour: 'vit', kind: 'notter' }];
  a.family[1].name = '-Pappa';
  for (const [d, m, ids] of [['2027-01-01', 'el', 'blabar linfron'], ['2026-12-25', 'pa', 'gurka ebb'], ['2026-12-25', 'ma', 'eaa mandel sort9']]) for (const id of ids.split(' ')) S.put(a, d, m, id);
  const text = S.toTable(a), rows = text.slice(1).split('\r\n');
  same('it begins with the mark by which Excel knows its letters, and ends with a line', [text.charCodeAt(0), rows.pop()], [0xFEFF, '']);
  same('a line for each day, person and sort, in order', rows, ['Datum;Vecka;Vem;Sort;Slag;Färg',
    '2026-12-25;52;Mamma;"Mors ""tång""; torkad";Grönsaker;Grönt', '2026-12-25;52;Mamma;Mandel;Nötter;Vitt och brunt',
    "2026-12-25;52;'-Pappa;Gurka;Grönsaker;Grönt", "2026-12-25;52;'-Pappa;'=1+1;Nötter och frön;Vitt och brunt",
    '2027-01-01;53;Elsa;Blåbär;Bär;Blått och lila', '2027-01-01;53;Elsa;Linfrön;Frön;Vitt och brunt']);
  same('without anything noted there is only the head of it', S.toTable(S.fresh()).slice(1), 'Datum;Vecka;Vem;Sort;Slag;Färg\r\n');
}
console.log(`ok: ${checks} checks`);

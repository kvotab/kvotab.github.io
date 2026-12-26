/* node winnetkakort/tests/test-plan.js - what to practise and when: the days,
   a card's record, the day's round, the next pile and the diary. */
'use strict';

const S = require('../js/winnetkakort-sets.js');
const P = require('../js/winnetkakort-plan.js');

let failed = 0, count = 0;
function check(label, got, want) {
  count++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failed++;
}

/* ── Days ─────────────────────────────────────────────────────────────── */

check("a day is the child's own, half past midnight too", P.dayOf(new Date(2026, 11, 23, 0, 30)), '2026-12-23');
check('and a minute to midnight', P.dayOf(new Date(2026, 11, 22, 23, 59)), '2026-12-22');
check('a day after a month, a year and a leap day', [P.addDays('2026-12-31', 1), P.addDays('2027-01-01', -1), P.addDays('2028-02-28', 1), P.addDays('2027-02-28', 1)],
  ['2027-01-01', '2026-12-31', '2028-02-29', '2027-03-01']);
check('days between, over the two days clocks are changed', [P.daysBetween('2026-03-28', '2026-03-30'), P.daysBetween('2026-10-24', '2026-10-26'), P.daysBetween('2026-12-22', '2026-12-20')], [2, 2, -2]);
check('Monday is the first day of the week', ['2026-12-21', '2026-12-27', '2026-12-22'].map(P.weekday), [0, 6, 1]);
/* The week numbers of the Swedish calendar (ISO 8601), against Date's own arithmetic. */
{
  const wrong = [];
  const iso = day => {
    const d = new Date(`${day}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    return Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
  };
  for (let day = '2020-01-01'; day < '2034-01-01'; day = P.addDays(day, 1)) if (P.weekNumber(day) !== iso(day)) wrong.push(day);
  check('the week number of every day of fourteen years', wrong, []);
}
check('what is no day', ['2026-02-30', '2026-13-01', '', null, '26-1-1', '2026-12-22T10'].map(P.isDay), [false, false, false, false, false, false]);
check('a day has its name', P.dayName('2026-12-22'), 'tisdag 22 december');
check('how long ago', ['2026-12-22', '2026-12-21', '2026-12-17', '2026-12-08', '2026-12-07', '2026-12-23'].map(d => P.ago(d, '2026-12-22')),
  ['i dag', 'i går', 'för 5 dagar sedan', 'för 14 dagar sedan', 'den 7 december', 'i dag']);

/* ── A card's record ──────────────────────────────────────────────────── */

const run = (answers, st) => answers.reduce((s, [kan, day]) => P.nextRecord(s, kan, 1234.6, day), st);
check('a card never answered is none', P.statusOf(undefined), 'none');
check('right the first time is known', P.statusOf(run([[true, '2026-01-01']])), 'kan');
check('a miss goes to Öva mer', P.statusOf(run([[false, '2026-01-01']])), 'ova');
check('right once after a miss is on its way', P.statusOf(run([[false, '2026-01-01'], [true, '2026-01-01']])), 'nara');
check('and twice in a row is known', P.statusOf(run([[false, '2026-01-01'], [true, '2026-01-01'], [true, '2026-01-01']])), 'kan');
check('what a record holds', run([[true, '2026-01-01']]), { n: 1, w: 0, s: 1, t: 1235, d: '2026-01-01', b: 1 });
{
  const first = P.nextRecord(undefined, true, 900, '2026-01-01');
  const kept = JSON.stringify(first);
  P.nextRecord(first, false, 900, '2026-01-02');
  check('the record given is left as it was', JSON.stringify(first), kept);
}
check('five times the same afternoon is one step', run(Array(5).fill([true, '2026-01-01'])).b, 1);
{
  /* Answered on the day it is due each time: 2, 7, 21, 60 and 60 days. */
  let st = P.nextRecord(undefined, true, 1, '2026-01-01');
  const waits = [];
  for (let i = 0; i < 6; i++) {
    const due = P.dueOn(st);
    waits.push(P.daysBetween(st.d, due));
    st = P.nextRecord(st, true, 1, due);
  }
  check('known each time, it waits longer and longer, and there is a last step', [waits, st.b], [[2, 7, 21, 60, 60, 60], P.WAITS.length]);
}
{
  const st = P.nextRecord(undefined, true, 1, '2026-01-01');
  check('due on the day, not the day before', ['2026-01-02', '2026-01-03', '2026-03-01'].map(d => P.isDue(st, d)), [false, true, true]);
  const early = P.nextRecord(st, true, 1, '2026-01-02');
  check('asked early it stays on its step, and waits from then', [early.b, P.dueOn(early)], [1, '2026-01-04']);
  const missed = P.nextRecord(P.nextRecord(st, true, 1, '2026-01-03'), false, 1, '2026-01-10');
  check('a miss puts it back to the start', [P.statusOf(missed), missed.b, P.dueOn(missed), P.isDue(missed, '2027-01-01')], ['ova', 0, '', false]);
}
check('a record from before the steps were kept is on the first', [P.stepOf({ n: 3, w: 0, s: 3, t: 1, d: '2026-01-01' }), P.dueOn({ n: 3, w: 0, s: 3, t: 1, d: '2026-01-01' })], [1, '2026-01-03']);
check('and one without a day is due at once', P.isDue({ n: 3, w: 0, s: 3, t: 1, d: '' }, '2026-01-01'), true);
check('and so is one from a day still to come, when the clock was ahead', P.isDue({ n: 3, w: 0, s: 3, t: 1, d: '2027-03-01', b: 3 }, '2026-01-01'), true);
check('a step that cannot be is put within the steps', [P.stepOf({ n: 9, w: 0, s: 9, d: '2026-01-01', b: 99 }), P.stepOf({ n: 9, w: 0, s: 9, d: '2026-01-01', b: -4 })], [4, 1]);

/* ── Choosing ─────────────────────────────────────────────────────────── */

const TODAY = '2026-12-22';
const REC = {
  ova: { n: 2, w: 1, s: 0, t: 9000, d: '2026-12-20' },
  nara: { n: 2, w: 1, s: 1, t: 3000, d: '2026-12-20' },
  due: { n: 1, w: 0, s: 1, t: 2000, d: '2026-12-01', b: 1 },
  kan: { n: 1, w: 0, s: 1, t: 2000, d: '2026-12-22', b: 1 },
};
{
  const facts = S.setById.lp.facts.slice(0, 5);
  const given = { [facts[0].key]: REC.kan, [facts[1].key]: REC.due, [facts[2].key]: REC.nara, [facts[4].key]: REC.ova };
  check('most needed first: missed, new, on its way, due, known', P.mostNeeded(facts, k => given[k], TODAY), [facts[4], facts[3], facts[2], facts[1], facts[0]]);
}
const allKnown = (...ids) => Object.fromEntries(ids.flatMap(id => S.setById[id].facts.map(f => [f.key, REC.kan])));
const next = (last, stats) => P.nextPile(S, last, key => stats[key]);
check('the pile one is at, until it is known', next('t4', {}), 't4');
check('then the first on the path that is not', next('t4', allKnown('t2', 't10', 't5', 't4')), 't3');
check('what was passed over at the start comes first', next('t4', allKnown('t4')), 't2');
check('a pile that gathers others stands where they are', [next('tall', {}), next('t610', {}), next('dall', {})], ['t2', 't9', 'd2']);
check('a finished group goes on to the next', next('d7', allKnown(...S.PATHS.delat)), S.PATHS.mer[0]);
check('never back to an earlier group', next('neg', allKnown(...S.PATHS.mer)), '');
check('nobody has practised, or a pile of one\'s own: no pile', [next('', {}), next('e1', {})], ['', '']);
check('every path leads through real piles, each once', (() => {
  const all = Object.values(S.PATHS).flat();
  return [all.every(id => S.setById[id]), new Set(all).size === all.length, Object.keys(S.PATHS).every(g => S.GROUPS.some(x => x.id === g))];
})(), [true, true, true]);
check('and every pile is on a path or gathers piles that are', S.allSets.map(s => s.id).filter(id => !Object.values(S.PATHS).flat().includes(id) && !S.GATHERED[id]), []);

check('which pile somebody was at, from the records', [
  P.lastPile(S, {}),
  P.lastPile(S, Object.fromEntries(S.setById.t7.facts.map(f => [f.key, REC.kan]))),
  P.lastPile(S, { ...Object.fromEntries(S.setById.tio.facts.map(f => [f.key, REC.ova])), ...Object.fromEntries(S.setById.sm.facts.map(f => [f.key, REC.kan])) }),
], ['', 't7', 'sm']);

const factOf = key => S.factByKey[key];
const round = (stats, last, room = 20) => P.dayRound({ S, stats, factOf, last, today: TODAY, room });
const counts = r => [r.ova, r.nara, r.rep, r.nya, r.pile];
check('nobody has practised: nothing', counts(round({}, '')), [0, 0, 0, 0, '']);
{
  const t7 = S.setById.t7.facts, lp = S.setById.lp.facts;
  const stats = { ...Object.fromEntries(lp.slice(0, 40).map(f => [f.key, REC.due])), [t7[0].key]: REC.ova, [t7[1].key]: REC.nara };
  const r = round(stats, 't7');
  check('the missed, those on their way, the due, and new ones too however many are due', counts(r), [1, 1, 14, 4, 't7']);
  check('no card twice, and as many as there is room for', [r.facts.length, new Set(r.facts.map(f => f.key)).size], [20, 20]);
  check('the new ones are from the pile one is at, in its order', r.facts.slice(-4).map(f => f.key), t7.slice(2, 6).map(f => f.key));
  check('a shorter round has fewer new ones', counts(round(stats, 't7', 10)), [1, 1, 6, 2, 't7']);
  const nearly = { ...stats, ...allKnown('t7') };
  delete nearly[t7[3].key]; delete nearly[t7[4].key];
  check('with two new ones left the due have the rest of the round', counts(round(nearly, 't7')), [0, 0, 18, 2, 't7']);
  const many = Object.fromEntries(lp.slice(0, 25).map((f, i) => [f.key, i < 15 ? REC.ova : REC.nara]));
  check('and no more on their way than there is room for', counts(round(many, 'lp')), [15, 5, 0, 0, '']);
}
{
  const ova = Object.fromEntries(S.setById.lp.facts.slice(0, 30).map(f => [f.key, REC.ova]));
  check('with half the round of cards one cannot do yet, no new ones', [counts(round(ova, 'lp')), counts(round(Object.fromEntries(Object.entries(ova).slice(0, 10)), 'lp'))], [[20, 0, 0, 0, ''], [10, 0, 0, 0, '']]);
  check('with one fewer there are', counts(round(Object.fromEntries(Object.entries(ova).slice(0, 9)), 'lp')).slice(3), [10, 'lp']);
}
{
  const today = Object.fromEntries(S.setById.lp.facts.slice(0, 6).map(f => [f.key, { n: 2, w: 1, s: 1, t: 1, d: TODAY }]));
  check('a card on its way since earlier today rests until tomorrow', round(today, 'tio').nara, 0);
  const latest = { 'add:1:1': { ...REC.ova, d: '2026-12-01' }, 'add:1:2': { ...REC.ova, d: '2026-12-21' }, 'add:1:3': { ...REC.ova, d: '2026-12-10' } };
  check('the latest misses first', round(latest, 'tio').facts.slice(0, 3).map(f => f.key), ['add:1:2', 'add:1:3', 'add:1:1']);
  const over = { 'add:1:1': { ...REC.due, d: '2026-12-19', b: 1 }, 'add:1:2': { ...REC.due, d: '2026-11-01', b: 4 }, 'add:1:3': { ...REC.due, d: '2026-12-01', b: 2 }, 'add:1:4': { ...REC.due, d: '2026-12-22', b: 1 } };
  check('of the due, the longest over their time first; one that is not due is left out', round(over, 'e1').facts.map(f => f.key), ['add:1:3', 'add:1:1']);
  const share = { 'add:1:1': { ...REC.due, d: '2026-11-25', b: 3 }, 'add:1:2': { ...REC.due, d: '2026-12-16', b: 1 } };
  check('six days on a wait of two is longer over than 27 on one of 21', round(share, 'e1').facts.map(f => f.key), ['add:1:2', 'add:1:1']);
  check('a record of a card there is no more is passed by', counts(round({ 'egen:borta=1': REC.ova }, 'e1')), [0, 0, 0, 0, '']);
}

/* ── The diary ────────────────────────────────────────────────────────── */

const days = {};
for (let i = 0; i < 12; i++) P.countCard(days, TODAY, i % 3 !== 0, 1000.4);
check('a day is how many, how many known, and the time', days[TODAY], { n: 12, k: 8, t: 12000 });
{
  const many = {};
  for (let i = 0; i < 805; i++) P.countCard(many, P.addDays('2024-01-01', i), true, 1);
  check('the oldest days are let go', [Object.keys(many).length, many['2024-01-05'], !!many['2024-01-06']], [P.DAYS_KEPT, undefined, true]);
}
const diary = n => Object.fromEntries(n.map(([back, cards]) => [P.addDays(TODAY, -back), { n: cards, k: cards, t: 1 }]));
check('days in a row, today among them', P.inARow(diary([[0, 10], [1, 12], [2, 30], [4, 20]]), TODAY), 3);
check('a today not practised yet does not break it', P.inARow(diary([[1, 12], [2, 30]]), TODAY), 2);
check('nor does one with a few cards', P.inARow(diary([[0, 3], [1, 12], [2, 30]]), TODAY), 2);
check('a day with a few cards is no day of practice', P.inARow(diary([[0, 10], [1, 9], [2, 30]]), TODAY), 1);
check('the longest row there has been', [P.longestRow(diary([[0, 10], [5, 10], [6, 10], [7, 10], [9, 10]])), P.longestRow({})], [3, 0]);
check('how much a day was: nothing, a few, a day of practice, the goal', [P.levelOf(undefined, 20), P.levelOf({ n: 0 }, 20), P.levelOf({ n: 9 }, 20), P.levelOf({ n: 10 }, 20), P.levelOf({ n: 20 }, 20)], [0, 0, 1, 2, 3]);
check('a goal under ten cards is reached under ten', P.levelOf({ n: 5 }, 5), 3);
check('without a goal a day of practice is all of it', [P.levelOf({ n: 9 }, 0), P.levelOf({ n: 10 }, 0)], [1, 3]);
{
  const last = P.lastDays(diary([[0, 20], [6, 4], [7, 50]]), TODAY, 20);
  check('the last seven days, today last', [last.length, last[0].day, last[6].day, last.map(d => d.level)], [7, '2026-12-16', TODAY, [1, 0, 0, 0, 0, 0, 3]]);
  const w = P.weeks(diary([[0, 20]]), TODAY, 20, 6);
  check('whole weeks, Monday first, this one last', [w.length, w.map(x => x.week), w[0].days[0].day, w[5].days[0].day, w[5].days[6].day], [6, [47, 48, 49, 50, 51, 52], '2026-11-16', '2026-12-21', '2026-12-27']);
  check('the days not come yet are marked', w[5].days.map(d => d.future), [false, false, true, true, true, true, true]);
}

console.log(`\n${count - failed} of ${count} checks passed`);
process.exitCode = failed ? 1 : 0;

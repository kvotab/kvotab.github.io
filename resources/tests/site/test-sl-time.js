/* The departure boards' times (sl/js/sl-time.js), in Node.

     node resources/tests/site/test-sl-time.js

   The boards show Swedish time on any device. What the module makes of a time
   is held against the runtime's own calendar (Intl, with the zone named),
   which is another program's:

   - every quarter of an hour of two years, written as SL's departures write
     it and read back, and written as a clock time, a date and a day, with the
     device in Sweden, London, Helsinki, Tokyo, Los Angeles and on UTC;
   - the hour that October has twice and the one that March has not;
   - what is no time at all;
   - the true time from a device whose clock is wrong: fast, slow, right,
     nearly right, set while the page is open, and over a slow connection.

   Exit status 0 when every check passes. */
'use strict';
const path = require('path');
const T = require(path.join(__dirname, '..', '..', '..', 'sl', 'js', 'sl-time.js'));

let pass = 0, fail = 0;
function check(label, got, want) {
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log(`ok    ${label}`); } else {
    fail++;
    console.log(`FAIL  ${label}\n      got ${JSON.stringify(got)}${typeof want === 'function' ? '' : `\n      want ${JSON.stringify(want)}`}`);
  }
}
const iso = (t) => (t == null ? null : new Date(+t).toISOString().replace('.000Z', 'Z'));
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;

/* The runtime's own Swedish calendar: '2026-12-22 20:45:00'. */
const swedish = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', weekday: 'long' });
const dayMonth = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', day: 'numeric', month: 'long' });

// ── Every quarter of an hour of two years, on devices in six zones ───────────
const ZONES = ['Europe/Stockholm', 'Europe/London', 'Europe/Helsinki', 'Asia/Tokyo', 'America/Los_Angeles', 'UTC'];
const FROM = Date.UTC(2026, 0, 1), TO = Date.UTC(2028, 0, 1);
const instants = [];
for (let t = FROM; t < TO; t += 15 * MIN) instants.push([t, swedish.format(t)]);
const twice = new Map();
for (const [t, s] of instants) twice.set(s, (twice.get(s) || []).concat(t));
const doubled = [...twice.values()].filter((v) => v.length > 1).length;
check('two years have two doubled hours, eight quarters', doubled, 8);

const deviceZone = process.env.TZ;
for (const zone of ZONES) {
  process.env.TZ = zone;
  const wrong = { read: 0, clock: 0, seconds: 0, ask: 0, utc: 0 };
  for (const [t, s] of instants) {
    const text = s.replace(' ', 'T');
    const back = +T.parse(text);
    if (!twice.get(s).includes(back)) wrong.read++;
    if (T.hhmm(t) !== s.slice(11, 16)) wrong.clock++;
    if (T.hhmmss(t + 7000) !== s.slice(11, 16) + ':07') wrong.seconds++;
    const p = T.planner(t);
    if (p.date !== s.slice(0, 10).replace(/-/g, '') || p.time !== s.slice(11, 16).replace(':', '')) wrong.ask++;
    if (+T.parse(new Date(t).toISOString()) !== t) wrong.utc++;
  }
  check(`${zone}: ${instants.length} times read, written and asked for as in Sweden`, wrong,
    { read: 0, clock: 0, seconds: 0, ask: 0, utc: 0 });
  check(`${zone}: ${zone === 'Europe/Stockholm' ? 'is' : 'is not'} Swedish time`,
    [T.elsewhere(Date.UTC(2026, 11, 22)), T.elsewhere(Date.UTC(2026, 6, 1))],
    zone === 'Europe/Stockholm' ? [false, false] : [true, true]);
}
process.env.TZ = 'Europe/Berlin';
check('a device in Berlin keeps the same time, so nothing is said', T.elsewhere(Date.UTC(2026, 11, 22)), false);
if (deviceZone === undefined) delete process.env.TZ; else process.env.TZ = deviceZone;

// ── The two odd hours ────────────────────────────────────────────────────────
/* 25 October 2026: 02:00-03:00 comes at 00 UTC (summer time) and at 01 UTC. */
check('October, no now given: the first of the two', iso(T.parse('2026-10-25T02:15:00')), '2026-10-25T00:15:00Z');
check('... looked at beforehand: the first', iso(T.parse('2026-10-25T02:15:00', Date.UTC(2026, 9, 24, 23, 50))), '2026-10-25T00:15:00Z');
check('... a few minutes after it, a late train: still the first', iso(T.parse('2026-10-25T02:15:00', Date.UTC(2026, 9, 25, 0, 25))), '2026-10-25T00:15:00Z');
check('... long after the first: the second', iso(T.parse('2026-10-25T02:15:00', Date.UTC(2026, 9, 25, 0, 50))), '2026-10-25T01:15:00Z');
check('... after both: the second', iso(T.parse('2026-10-25T02:15:00', Date.UTC(2026, 9, 25, 3, 0))), '2026-10-25T01:15:00Z');
check('... an hour that comes once is not moved by it', iso(T.parse('2026-10-25T03:15:00', Date.UTC(2026, 9, 25, 5, 0))), '2026-10-25T02:15:00Z');
/* 28 March 2027: the clocks go from 02:00 to 03:00 at 01 UTC. */
check('March: a time in the skipped hour is the hour after', iso(T.parse('2027-03-28T02:30:00')), '2027-03-28T01:30:00Z');
check('... which reads 03:30', T.hhmm(T.parse('2027-03-28T02:30:00')), '03:30');
check('... the minute before it', iso(T.parse('2027-03-28T01:59:00')), '2027-03-28T00:59:00Z');
check('... the minute after it', iso(T.parse('2027-03-28T03:00:00')), '2027-03-28T01:00:00Z');

// ── What is and is not a time ────────────────────────────────────────────────
check('without seconds', iso(T.parse('2026-12-22T20:45')), '2026-12-22T19:45:00Z');
check('with parts of a second', iso(T.parse('2026-12-22T20:45:10.5')), '2026-12-22T19:45:10Z');
check('with an offset, as the notices are dated', iso(T.parse('2027-01-12T00:30:00+01:00')), '2027-01-11T23:30:00Z');
check('nothing, and what is no time', [null, undefined, '', 'soon', '20:45'].map((x) => T.parse(x)), [null, null, null, null, null]);
check('no time is written as nothing', [T.hhmm(null), T.hhmmss(undefined)], ['', '']);
check('midnight is 00:00, not 24:00', T.hhmmss(T.parse('2026-12-23T00:00:00')), '00:00:00');

// ── Days ─────────────────────────────────────────────────────────────────────
{
  let bad = 0, n = 0;
  const date = (t) => Date.parse(swedish.format(t).slice(0, 10) + 'T00:00:00Z');
  for (let t = Date.UTC(2026, 9, 20); t < Date.UTC(2026, 9, 30); t += 47 * MIN) {
    for (const ahead of [-30, -20, -3, 0, 1, 5, 20, 25, 49, 200]) {
      n++;
      const then = t + ahead * HOUR;
      if (T.days(then, t) !== (date(then) - date(t)) / DAY) bad++;
    }
  }
  check(`calendar days ahead, ${n} pairs around the end of summer time`, bad, 0);
}
const now = T.parse('2026-12-22T23:30:00');
const name = (text) => T.dayName(T.parse(text), now);
check('a day in full', ['2026-12-25T00:10:00', '2027-01-04T23:50:00', '2027-03-28T02:30:00'].map((s) => T.longDay(T.parse(s))), ['Friday 25 December', 'Monday 4 January', 'Sunday 28 March']);
check('today, tomorrow and yesterday by the calendar, not by 24 hours',
  ['2026-12-22T23:59:00', '2026-12-23T00:01:00', '2026-12-21T23:59:00'].map(name), ['today', 'tomorrow', 'yesterday']);
{
  const wrong = [];
  for (let d = 2; d < 30; d++) {
    const t = +now + d * DAY;
    const want = d < 7 ? weekday.format(t) : dayMonth.format(t);
    if (T.dayName(t, now) !== want) wrong.push([d, T.dayName(t, now), want]);
  }
  check('a weekday while it can mean only one day, then the date', wrong, []);
}
check('two days ago is a date, not a weekday to come', name('2026-12-20T12:00:00'), '20 December');

// ── A Swedish clock time so many days on ─────────────────────────────────────
const noon = T.parse('2026-12-22T12:00:00');
check('08:30 tomorrow', iso(T.at(1, '08:30', noon)), '2026-12-23T07:30:00Z');
check('8:30 is taken too', iso(T.at(1, '8:30', noon)), '2026-12-23T07:30:00Z');
check('today, though it has passed', iso(T.at(0, '06:15', noon)), '2026-12-22T05:15:00Z');
check('over the end of the year', T.planner(T.at(10, '00:05', noon)), { date: '20270101', time: '0005' });
check('the day with 25 hours', iso(T.at(1, '08:30', T.parse('2026-10-24T12:00:00'))), '2026-10-25T07:30:00Z');
check('the day with 23 hours', iso(T.at(1, '08:30', T.parse('2027-03-27T12:00:00'))), '2027-03-28T06:30:00Z');
check('just after midnight, when UTC is still the day before', iso(T.at(0, '08:30', T.parse('2026-12-23T00:10:00'))), '2026-12-23T07:30:00Z');
check('what is no clock time', ['24:00', '12:60', 'noon', '', null, '1230'].map((x) => T.at(0, x, noon)), [null, null, null, null, null, null]);

// ── The true time ────────────────────────────────────────────────────────────
/* A device whose clock is `wrong` ms ahead of the truth, asking a service that
   answers in whole seconds after `there` ms and is heard `back` ms later. */
function device(wrong) {
  let truth = Date.UTC(2026, 11, 22, 19, 45, 0, 300);
  const c = T.clock(() => truth + wrong);
  return {
    c,
    set(by) { wrong = by; },
    ask(there, back) {
      const asked = truth + wrong;
      truth += there;
      const stamp = Math.floor(truth / 1000);
      truth += back;
      c.heard(stamp, asked, truth + wrong);
      truth += 3000;
    },
    error: () => +c.now() - truth,
  };
}
{
  const d = device(0);
  for (let i = 0; i < 20; i++) d.ask(80 + 13 * i, 60);
  check('a device that is right is left alone', d.c.wrongBy(), 0);
}
for (const [what, wrong] of [['3 min fast', 180000], ['3 min slow', -180000], ['12 s fast', 12000], ['a day slow', -DAY]]) {
  const d = device(wrong);
  d.ask(80, 60);
  const once = Math.abs(d.error());
  for (let i = 0; i < 20; i++) d.ask(60 + 37 * (i % 7), 50 + 11 * i);
  check(`${what}: right within a second from the first answer on`, [once <= 1000, Math.abs(d.error()) <= 1000], [true, true]);
}
{
  const d = device(3000);
  for (let i = 0; i < 20; i++) d.ask(80, 60);
  check('3 s is not worth a correction', d.c.wrongBy(), 0);
}
{
  const d = device(0);
  for (let i = 0; i < 6; i++) d.ask(9000, 8000);
  check('a very slow connection is not taken for a wrong clock', d.c.wrongBy(), 0);
}
{
  const d = device(60000);
  d.ask(4000, 4000);
  const rough = Math.abs(d.error());
  for (let i = 0; i < 8; i++) d.ask(90, 70);
  check('better answers narrow a rough first one', [rough <= 4500, Math.abs(d.error()) <= 2000], [true, true]);
}
{
  const d = device(180000);
  for (let i = 0; i < 5; i++) d.ask(80, 60);
  d.set(0);
  d.ask(80, 60);
  check('the clock set right while the page is open: the correction goes', d.c.wrongBy(), 0);
  d.set(-600000);
  d.ask(80, 60);
  check('and set wrong: it comes', Math.abs(d.error()) <= 1000, true);
}
{
  const d = device(180000);
  for (let i = 0; i < 3; i++) d.ask(80, 60);
  const settled = d.c.wrongBy(), seen = new Set();
  for (let i = 0; i < 40; i++) { d.ask(50 + (i * 37) % 300, 40 + (i * 53) % 400); seen.add(d.c.wrongBy()); }
  check('a countdown being read is not moved to and fro', [...seen], [settled]);
}
{
  const c = T.clock(() => 1000000);
  c.heard(NaN, 1, 2); c.heard(undefined, 1, 2); c.heard(5000, 20, 10);
  check('an answer without a time, or heard before it was asked for, says nothing', c.wrongBy(), 0);
}

console.log(`\n${pass} of ${pass + fail} checks passed`);
process.exitCode = fail ? 1 : 0;

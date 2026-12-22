/* What the departure boards make of SL's answers (sl/js/sl-data.js and
   sl/js/sl-plan.js), in Node.

     node resources/tests/site/test-sl-data.js

   The answers are made up here, in the shape the two services gave on
   22 December 2026; nothing is asked of the network. What is tried:

   - asking: a refusal made good by a second try, what is not worth a second,
     an answer that never comes, one that is no JSON, and the wait between;
   - one departure and one planner's trip read into the same thing, whichever
     service it comes from, and the names a train goes by;
   - the questions as the planner is asked them, in Swedish time;
   - trips with changes, and what is left out of them;
   - a train in an address, there and back, and what is no such address;
   - the planner's memory: when it is asked and when not, a train pushed out
     of its three, a time at the far end that slips with the departure, an
     answer that fails, and the same number on another day.

   Exit status 0 when every check passes. */
'use strict';
const path = require('path');
const JS = path.join(__dirname, '..', '..', '..', 'sl', 'js');
const T = require(path.join(JS, 'sl-time.js'));
const D = require(path.join(JS, 'sl-data.js'));
const P = require(path.join(JS, 'sl-plan.js'));

let pass = 0, fail = 0;
function check(label, got, want) {
  const ok = typeof want === 'function' ? !!want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log(`ok    ${label}`); } else {
    fail++;
    console.log(`FAIL  ${label}\n      got ${JSON.stringify(got)}${typeof want === 'function' ? '' : `\n      want ${JSON.stringify(want)}`}`);
  }
}
const se = (text) => T.parse(text);                       // Swedish wall-clock
const utc = (t) => new Date(+t).toISOString().replace('.000Z', 'Z');
const NOW = se('2026-12-22T20:33:20');

/* A departure as SL Transport writes it. */
const raw = (number, at, more = {}) => Object.assign({
  destination: 'Uppsala C', direction_code: 2, direction: 'Uppsala C', state: 'EXPECTED', display: '',
  scheduled: at, expected: at,
  journey: { id: Number(at.slice(0, 10).replace(/-/g, '') + String(number).padStart(5, '0')), state: 'NORMALPROGRESS', prediction_state: 'NORMAL' },
  stop_area: { id: 5031, name: 'Solna', type: 'RAILWSTN' }, stop_point: { id: 5032, name: 'Solna', designation: '3' },
  line: { id: 40, designation: '40', transport_mode: 'TRAIN', group_of_lines: 'Pendeltåg' }, deviations: [],
}, more);

/* A planner's leg: minutes on the way, minutes late here and there. */
function leg(number, at, { run = 49, late = 0, lateThere = late, live = true, line = '40', klass = 0, from = 'Solna', to = 'Uppsala C', platform = '3', planned = '3', status } = {}) {
  const go = +se(at), there = go + run * 60000;
  const stop = (name, desig) => ({ id: '9025001000005032', name: `${name}, X`, disassembledName: desig, type: 'platform',
    parent: { disassembledName: name, name: `${name}, X`, type: 'stop' }, properties: { platform: '1', stoppingPointPlanned: planned, platformName: desig } });
  const origin = Object.assign(stop(from, platform), { departureTimePlanned: utc(go) });
  const destination = Object.assign(stop(to, '1'), { arrivalTimePlanned: utc(there) });
  if (live) { origin.departureTimeEstimated = utc(go + late * 60000); destination.arrivalTimeEstimated = utc(there + lateThere * 60000); }
  return { duration: run * 60, origin, destination, stopSequence: [origin, destination],
    transportation: { name: `Tåg Pendeltåg ${line}`, disassembledName: line, product: { class: klass, name: 'Tåg' },
      destination: { name: to, type: 'stop' }, properties: { RealtimeTripId: '90150010040' + String(number).padStart(5, '0') } },
    properties: { tripId: '90150010040' + String(number).padStart(5, '0') },
    realtimeStatus: status || (live ? ['MONITORED'] : undefined) };
}
const walkLeg = () => ({ duration: 120, origin: { name: 'a' }, destination: { name: 'b' }, transportation: { product: { class: 100, name: 'footpath' } } });
const answer = (...journeys) => ({ systemMessages: [], journeys: journeys.map((legs) => ({ interchanges: legs.length - 1, legs })) });

/* ── The network, made up ──────────────────────────────────────────────── */

const asked = new Map();                     // url -> times asked
let script = null;                           // url -> (n) => response, or throws
global.fetch = async (url, how = {}) => {
  const n = (asked.get(url) || 0) + 1;
  asked.set(url, n);
  const r = script(url, n, how);
  if (r === 'never') return new Promise((_, no) => how.signal && how.signal.addEventListener('abort', () => no(new Error('aborted'))));
  if (r instanceof Error) throw r;
  if (typeof r === 'number') return { ok: r === 200, status: r, json: async () => ({ r }) };
  if (r === 'html') return { ok: true, status: 200, json: async () => JSON.parse('<!doctype html>') };
  return { ok: true, status: 200, json: async () => r };
};

async function asking() {
  const plans = {
    'u:once': () => ({ a: 1 }),
    'u:refused-once': (n) => (n === 1 ? 429 : { a: 2 }),
    'u:refused': () => 429,
    'u:not-there': () => 404,
    'u:bad-question': () => 400,
    'u:down-twice': (n) => (n < 3 ? 503 : { a: 3 }),
    'u:lost-once': (n) => (n === 1 ? new TypeError('Failed to fetch') : { a: 4 }),
    'u:silent': () => 'never',
    'u:silent-once': (n) => (n === 1 ? 'never' : { a: 5 }),
    'u:html': () => 'html',
  };
  script = (url, n) => plans[url](n);
  const go = async (url, how) => {
    const t = Date.now();
    try { return { got: await D.ask(url, how), n: asked.get(url), ms: Date.now() - t }; } catch (e) { return { err: e.message, status: e.status, n: asked.get(url), ms: Date.now() - t }; }
  };
  const [once, again, refused, gone, bad, down, lost, silent, silentOnce, html] = await Promise.all([
    go('u:once'), go('u:refused-once', { tries: 2 }), go('u:refused'), go('u:not-there', { tries: 3 }), go('u:bad-question', { tries: 3 }),
    go('u:down-twice', { tries: 3 }), go('u:lost-once', { tries: 2 }), go('u:silent', { patience: 60 }), go('u:silent-once', { tries: 2, patience: 60 }), go('u:html')]);
  check('an answer is asked for once', [once.got, once.n], [{ a: 1 }, 1]);
  check('a refusal is made good by a second try', [again.got, again.n], [{ a: 2 }, 2]);
  check('... a moment later, not at once', again.ms, (t) => t >= 440 && t < 1200);
  check('a refusal with no second try is told, with its number', [refused.err, refused.status, refused.n], ['HTTP 429', 429, 1]);
  check('what is not there is not asked for again', [gone.status, gone.n], [404, 1]);
  check('nor is a bad question', [bad.status, bad.n], [400, 1]);
  check('a service that is down is asked three times, further apart', [down.got, down.n, down.ms > 1300], [{ a: 3 }, 3, true]);
  check('a lost connection is tried again', [lost.got, lost.n], [{ a: 4 }, 2]);
  check('an answer that never comes is given up', [silent.err, silent.n, silent.ms < 1000], ['no answer in 0 s', 1, true]);
  check('... and asked for again', [silentOnce.got, silentOnce.n], [{ a: 5 }, 2]);
  check('a page in place of an answer is a failure', [!!html.err, html.n], [true, 1]);
}

/* ── One departure, from either service ────────────────────────────────── */

function departures() {
  check('a train by SL\'s journey id, a number or a string', [D.trainNumberOf(2026122202266), D.trainNumberOf('2026122200041'), D.trainNumberOf('x'), D.trainNumberOf(null)], ['2266', '41', null, null]);
  check('and by the planner\'s trip id', [D.tripNumberOf('9015001004002266'), D.tripNumberOf('12'), D.tripNumberOf(undefined)], ['2266', null, null]);
  check('a station as the planner names it', D.stopGid(9509), '9091001000009509');

  const d = D.departure(raw(2266, '2026-12-22T20:45:00'), NOW);
  check('a departure: which train on which day', [d.key, d.number, d.line, d.platform], ['2266@202612222045', '2266', '40', '3']);
  check('... on time, by a forecast', [d.delayMin, d.live, utc(d.expected)], [0, true, '2026-12-22T19:45:00Z']);
  const idle = D.departure(raw(2270, '2026-12-22T21:45:00', { journey: { id: 2026122202270, state: 'EXPECTED' } }), NOW);
  check('one that has not set out has no forecast', [idle.live, idle.delayMin, idle.prediction], [false, 0, '']);
  const late = D.departure(raw(2266, '2026-12-22T20:45:00', { expected: '2026-12-22T20:49:40', journey: { id: 2026122202266, state: 'EXPECTED' } }), NOW);
  check('... unless SL says that it is late', [late.live, late.delayMin, late.key], [true, 5, '2266@202612222045']);
  const thin = D.departure({ scheduled: '2026-12-22T20:45:00', line: { designation: '40' } }, NOW);
  check('what an answer leaves out is made nothing of', [thin.key, thin.number, thin.platform, thin.state, +thin.expected === +thin.scheduled, thin.deviations], ['line40@202612222045', null, '', 'EXPECTED', true, []]);
  const told = D.departure(raw(2266, '2026-12-22T20:45:00', { deviations: [{ importance_level: 5, consequence: 'INFORMATION', message: 'Resa förbi Arlanda' }, {}] }), NOW);
  check('its messages', told.deviations, [{ message: 'Resa förbi Arlanda', level: 5, consequence: 'INFORMATION' }, { message: '', level: 0, consequence: '' }]);

  const p = D.departureOf(leg(2266, '2026-12-22T20:45:00', { late: 4, platform: '2' }), 2);
  check('the same train from the planner is the same train', [p.key, p.number, p.line, p.destination, p.directionCode], ['2266@202612222045', '2266', '40', 'Uppsala C', 2]);
  check('... with its delay and its platform', [p.delayMin, p.live, p.platform, p.planned], [4, true, '2', true]);
  const place = (origin) => D.departureOf({ origin: Object.assign({ departureTimePlanned: '2026-12-22T19:45:00Z' }, origin) }).platform;
  check('the platform, by its own name or the stop\'s, and never the station\'s name for one',
    [place({ type: 'stop', disassembledName: 'Solna', properties: { platformName: '4' } }), place({ type: 'platform', disassembledName: '3' }), place({ type: 'stop', disassembledName: 'Solna' })], ['4', '3', '']);
  const q = D.departureOf(leg(2208, '2026-12-23T06:15:00', { live: false }));
  check('tomorrow\'s has only the timetable', [q.key, q.live, q.state, +q.expected === +q.scheduled], ['2208@202612230615', false, 'EXPECTED', true]);
  check('a cancelled one is cancelled', D.departureOf(leg(2266, '2026-12-22T20:45:00', { status: ['TRIP_CANCELLED'] })).state, 'CANCELLED');

  const found = D.rides(answer([leg(2266, '2026-12-22T20:45:00')], [leg(1, '2026-12-22T20:50:00'), leg(2, '2026-12-22T21:10:00')], [walkLeg(), leg(2268, '2026-12-22T21:15:00')]));
  check('direct rides only, a walk to the platform or not', [...found.keys()], ['2266', '2268']);
  check('no answer has no rides', [D.rides(null).size, D.rides({}).size], [0, 0]);

  check('the running time, forecast and timetabled', D.runningTimes(leg(2266, '2026-12-22T20:45:00', { late: 2, lateThere: 5 })), { run: 52 * 60000, runPlanned: 49 * 60000 });
  check('... with no forecast the timetable\'s stands for both', D.runningTimes(leg(2266, '2026-12-22T20:45:00', { live: false })), { run: 49 * 60000, runPlanned: 49 * 60000 });
  check('... one that makes no sense is none', D.runningTimes(leg(2266, '2026-12-22T20:45:00', { run: -3, live: false })), null);
  check('... and only the forecast stands for the timetable', D.runningTimes({ origin: { departureTimeEstimated: '2026-12-22T19:45:00Z' }, destination: { arrivalTimeEstimated: '2026-12-22T20:35:00Z' } }), { run: 50 * 60000, runPlanned: 50 * 60000 });

  const states = { gone: [], cancelled: [], at: [] };
  for (const state of Object.keys(D.STATE_LABEL)) { if (D.gone({ state })) states.gone.push(state); if (D.cancelled({ state })) states.cancelled.push(state); if (D.atPlatform({ state })) states.at.push(state); }
  check('the thirteen states, and what they come to', [Object.keys(D.STATE_LABEL).length, states], [13, { gone: ['NOTCALLED', 'DEPARTED', 'PASSED', 'ASSUMEDDEPARTED', 'MISSED'], cancelled: ['CANCELLED', 'INHIBITED'], at: ['ATSTOP', 'BOARDING', 'BOARDINGCLOSED'] }]);
}

/* ── The questions ─────────────────────────────────────────────────────── */

function questions() {
  const q = (opts) => Object.fromEntries(new URL(D.plannerUrl(Object.assign({ from: 9509, to: 6086, at: se('2026-12-23T00:05:00') }, opts))).searchParams);
  const a = q({});
  check('from here to there', [a.name_origin, a.name_destination, a.type_origin, a.type_destination], ['9091001000009509', '9091001000006086', 'any', 'any']);
  check('at the Swedish minute, of the Swedish day', [a.itd_date, a.itd_time], ['20261223', '0005']);
  check('three trips, direct, from that minute on, without the map', [a.calc_number_of_trips, a.max_changes, a.calc_one_direction, a.gen_c, a.itd_trip_date_time_dep_arr], ['3', '0', 'true', 'false', undefined]);
  check('to be there by then', q({ arrive: true }).itd_trip_date_time_dep_arr, 'arr');
  check('with changes', q({ changes: 3 }).max_changes, '3');
  check('the departures of a station', D.departuresUrl(9509, 1200), 'https://transport.integration.sl.se/v1/sites/9509/departures?transport=TRAIN&forecast=1200');

  const w = D.ways(answer(
    [leg(9, '2026-12-23T02:44:00', { line: '595', klass: 5, run: 2, to: 'Haga norra' }), walkLeg(), leg(10, '2026-12-23T02:57:00', { line: '593', klass: 5, run: 82, from: 'Haga norra', to: 'Uppsala centralstation' })],
    [leg(5, '2026-12-23T01:40:00', { line: '595', klass: 5, run: 2, to: 'Haga norra' }), leg(6, '2026-12-23T01:57:00', { line: '593', klass: 5, run: 82, late: 3, from: 'Haga norra', to: 'Uppsala centralstation' })],
    [leg(7, '2026-12-23T01:00:00', { line: '595', klass: 5, status: ['TRIP_CANCELLED'] })], [walkLeg()]));
  check('ways with a change, the soonest there first', w.map((x) => [T.hhmm(x.leaves), T.hhmm(x.arrives), x.rides.map((r) => r.on)]), [['01:40', '03:22', ['bus 595', 'bus 593']], ['02:44', '04:19', ['bus 595', 'bus 593']]]);
  check('... with where one changes', w[0].rides.map((r) => [r.from, r.to, T.hhmm(r.leaves)]), [['Solna', 'Haga norra', '01:40'], ['Haga norra', 'Uppsala centralstation', '02:00']]);
  check('no answer has no ways', [D.ways(null), D.ways({ journeys: [] })], [[], []]);
}

/* ── A train in an address ─────────────────────────────────────────────── */

function addresses() {
  const d = D.departure(raw(2266, '2026-12-22T20:45:00'), NOW), a = D.addressOf(d);
  check('a train\'s address', a, '#train=2266@202612222045');
  const back = D.readAddress(a);
  check('... read back is the train', [back.key, back.number, +back.scheduled === +d.scheduled], [d.key, d.number, true]);
  check('... with or without the #', D.readAddress('train=2266@202612222045').key, d.key);
  check('a train that has no number has none', D.addressOf({ number: null, scheduled: NOW }), '');
  const no = ['', '#', '#help', '#train=', '#train=2266', '#train=2266@20261222204', '#train=2266@202602312045', '#train=2266@202612222460', '#train=2266@202612222561', '#train=x@202612222045', '#train=2266@202612222045&x=1', null, undefined];
  check('what is no train\'s address is none', no.map(D.readAddress).filter(Boolean), []);
  check('a number is a number, however written', D.readAddress('#train=02266@202612222045').key, d.key);
}

/* ── The planner's memory ──────────────────────────────────────────────── */

async function memory() {
  const real = Date.now;
  let clock = +NOW;
  Date.now = () => clock;
  try {
    const table = [[2266, '2026-12-22T20:45:00', { late: 0 }], [2268, '2026-12-22T21:15:00', { lateThere: 3 }], [2270, '2026-12-22T21:45:00', { live: false }],
      [2272, '2026-12-22T22:15:00', {}], [2266, '2026-12-23T20:45:00', { run: 60, live: false }]];
    let mode = 'direct', changed = 0;
    const seen = [];
    script = (url) => {
      const q = new URL(url).searchParams, at = `${q.get('itd_date')}${q.get('itd_time')}`;
      seen.push(`${at}${q.get('itd_trip_date_time_dep_arr') || ''}/${q.get('max_changes')}`);
      if (mode === 'refuse') return 429;
      const from = table.filter(([, t]) => t.replace(/[-T:]/g, '').slice(0, 12) >= at).map(([n, t, o]) => [leg(n, t, o)]);
      /* A replacement bus, which the board does not list, takes a place. */
      if (mode === 'bus') from.splice(1, 0, [leg(99999, '2026-12-22T20:50:00', { line: '40X', klass: 5 })]);
      return answer(...from.slice(0, 3));
    };
    const listed = (...which) => which.map(([n, t, more]) => D.departure(raw(n, t, more), NOW));
    const three = listed([2266, '2026-12-22T20:45:00'], [2268, '2026-12-22T21:15:00'], [2270, '2026-12-22T21:45:00', { journey: { id: 2026122202270, state: 'EXPECTED' } }]);
    const plan = P.create({ from: 9509, to: 6086, directionCode: 2, changed: () => { changed++; } });

    check('nothing is known before it is asked', [plan.arrival(three[0]), plan.legOf(three[0]), plan.age(three[0])], [null, null, null]);
    await plan.follow(three);
    check('three trains listed, one question, from the first one\'s minute', seen.splice(0), ['202612222045/0']);
    check('... and the board is told', changed, 1);
    const at = (d) => { const a = plan.arrival(d); return a && [T.hhmm(a.when), a.late]; };
    check('when each is there', three.map(at), [['21:34', 0], ['22:07', 3], ['22:34', 0]]);
    const tomorrow = D.departure(raw(2266, '2026-12-23T20:45:00'), NOW);
    check('the same number tomorrow is another train', at(tomorrow), null);

    clock += 30000;
    check('within the minute it is not asked again', [plan.follow(three), seen.length], [null, 0]);
    const moved = listed([2266, '2026-12-22T20:45:00', { expected: '2026-12-22T20:52:00' }], [2268, '2026-12-22T21:15:00'], [2270, '2026-12-22T21:45:00']);
    check('a train that slips is there later by as much, before anybody is asked', at(moved[0]), ['21:41', 7]);
    await plan.follow(moved);
    check('... and is asked about at once', seen.splice(0), ['202612222045/0']);
    const wobble = listed([2266, '2026-12-22T20:45:00', { expected: '2026-12-22T20:52:10' }], [2268, '2026-12-22T21:15:00'], [2270, '2026-12-22T21:45:00']);
    check('one that wobbles by seconds has not moved', [plan.follow(wobble), seen.length], [null, 0]);
    clock += 61000;
    await plan.follow(moved);
    check('a minute later it is asked again', seen.splice(0).length, 1);

    const cancelled = listed([2266, '2026-12-22T20:45:00', { state: 'CANCELLED' }]);
    check('a cancelled train is nowhere, and is not asked about', [at(cancelled[0]), plan.follow(cancelled), seen.length], [null, null, 0]);
    check('nor is an empty list', [plan.follow([]), seen.length], [null, 0]);

    mode = 'refuse';
    clock += 61000;
    await plan.follow(moved);
    check('refused, it is quiet, and what was known stands', [seen.splice(0).length, at(moved[0])], [1, ['21:41', 7]]);
    clock += 30000;
    check('... and it is left alone for a minute', [plan.follow(moved), seen.length], [null, 0]);
    mode = 'bus';
    clock += 31000;
    await plan.follow(moved);
    check('a bus in the way: the train it pushed out is asked for from its own minute', seen.splice(0), ['202612222045/0', '202612222145/0']);
    mode = 'direct';

    /* A train the planner does not know: two questions, not one after another for ever. */
    const stray = moved.concat(listed([4711, '2026-12-22T22:00:00']));
    clock += 61000;
    await plan.follow(stray);
    check('a train it does not know is asked for once more, and let be', seen.splice(0), ['202612222045/0', '202612222200/0']);

    const found = await plan.trains({ at: se('2026-12-22T22:00:00') });
    check('trains from a minute on, as departures', [seen.splice(0), found.map((d) => d.key), found.every((d) => d.planned && d.directionCode === 2)], [['202612222200/0'], ['2272@202612222215', '2266@202612232045'], true]);
    check('... and then tomorrow\'s is known, and today\'s is still itself', [at(tomorrow), at(moved[0])], [['21:45', 0], ['21:41', 7]]);
    check('it knows how long ago it was told', [plan.age(tomorrow), plan.age(moved[0]) >= 0, plan.age(stray[3])], [0, true, null]);
    await plan.trains({ at: se('2026-12-23T08:30:00'), arrive: true });
    check('trains that are there by a time', seen.splice(0), ['202612230830arr/0']);
    const ride = await plan.again(three[1]);
    check('one train asked about again', [seen.splice(0), D.numberOf(ride)], [['202612222115/0'], '2268']);
    await plan.ways(se('2026-12-23T01:00:00'));
    check('ways with changes', seen.splice(0), ['202612230100/3']);
    check('a train of another line is not this one\'s', plan.arrival(Object.assign({}, three[0], { line: '41' })), null);

    table.push([2280, '2026-12-22T23:15:00', { platform: '4', planned: '3' }]);
    const other = (await plan.trains({ at: se('2026-12-22T23:00:00') })).find((d) => d.number === '2280');
    check('the platform it was to leave from', [other.platform, plan.platformWas(other), plan.platformWas(stray[3])], ['4', '3', '']);

    for (let i = 0; i < 40; i++) { table.length = 0; table.push([3000 + i * 2, '2026-12-23T10:00:00', {}], [3001 + i * 2, '2026-12-23T10:30:00', {}]); await plan.trains({ at: se('2026-12-23T09:00:00') }); }
    check('it does not remember for ever', [plan.legOf(three[0]), !!plan.legOf(D.departure(raw(3079, '2026-12-23T10:30:00'), NOW))], [null, true]);
  } finally { Date.now = real; }
}

(async () => {
  await asking();
  departures();
  questions();
  addresses();
  await memory();
  console.log(`\n${pass}/${pass + fail} checks pass`);
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.log('FAIL  the test ran to its end\n' + e.stack); process.exitCode = 1; });

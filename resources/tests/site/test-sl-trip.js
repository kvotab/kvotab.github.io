/* The departure boards' opened train (sl/js/sl-trip.js): its rules, in Node.

     node resources/tests/site/test-sl-trip.js

   On rides made up in the shape of the journey planner's answers:

   - the stops and their times: names, platforms, what is shown when, and that
     they move with the board's own forecast until the train has left;
   - where the train is, at every second of its way by its times, and by
     positions put along the line, beside it, before it and past it;
   - that in words; how full it is; and what SL says of this very train.

   How it is drawn is test-chrome-sl-trip.py's. Exit status 0 when every check
   passes. */
'use strict';
const path = require('path');
const JS = path.join(__dirname, '..', '..', '..', 'sl', 'js');
const T = require(path.join(JS, 'sl-time.js'));
const D = require(path.join(JS, 'sl-data.js'));
const P = require(path.join(JS, 'sl-trip.js'));

let pass = 0, fail = 0;
function check(label, got, want) {
  const ok = typeof want === 'function' ? !!want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log(`ok    ${label}`); } else {
    fail++;
    console.log(`FAIL  ${label}\n      got ${JSON.stringify(got)}${typeof want === 'function' ? '' : `\n      want ${JSON.stringify(want)}`}`);
  }
}
const MIN = 60000;
const se = (text) => T.parse(text.length < 9 ? `2026-12-22T${text.length === 5 ? text + ':00' : text}` : text);
const utc = (t) => new Date(+t).toISOString().slice(0, 19) + 'Z';

/* Name in the planner, minutes after the first, place, platform. */
const LINE = [['Uppsala C', 0, [59.8585, 17.6487], '3'], ['Knivsta', 10, [59.7262, 17.7863], '2'], ['Arlanda central', 18, [59.6494, 17.9285], '2'],
  ['Upplands Väsby', 28, [59.5216, 17.8995], '2'], ['Rotebro', 32, [59.4766, 17.9141], '3'], ['Norrviken', 34, [59.4580, 17.9246], '3'], ['Häggvik', 37, [59.4436, 17.9332], '3'],
  ['Sollentuna', 40, [59.4280, 17.9488], '3'], ['Helenelund', 43, [59.4094, 17.9620], '3'], ['Ulriksdal', 46, [59.3799, 18.0011], '2'], ['Solna', 48, [59.3665, 18.0095], '2']];

/* A ride that is to leave at `at`. `late`: minutes, or for each stop [arrives,
   departs] in seconds behind; live: followed by SL. */
function ride(at, { late = 0, live = true, seats = [], platform = {}, infos = [], short = false, line = LINE, status = null } = {}) {
  const start = se(at), behind = (i, k) => (Array.isArray(late) ? late[i][k] * 1000 : late * MIN);
  const seq = line.map(([name, after, coord, pl], i) => {
    const planned = +start + after * MIN;
    const s = { id: `9025${i}`, name: `${name}, Kommun`, disassembledName: platform[name] || pl, type: 'platform', coord,
      parent: { disassembledName: name }, properties: { stoppingPointPlanned: pl, platformName: platform[name] || pl } };
    if (i < line.length - 1) { s.departureTimePlanned = utc(planned); if (live) s.departureTimeEstimated = utc(planned + behind(i, 1)); if (seats[i] || seats[0]) s.properties.occupancy = seats[i] || seats[seats.length - 1]; }
    if (i) { s.arrivalTimePlanned = utc(planned); if (live) s.arrivalTimeEstimated = utc(planned + behind(i, 0)); }
    return s;
  });
  return { stopSequence: seq, origin: seq[0], destination: seq[seq.length - 1], infos, realtimeStatus: status || (live ? ['MONITORED'] : undefined),
    transportation: { disassembledName: '40', destination: { name: 'Södertälje centrum' }, properties: { RealtimeTripId: '9015001004002269', shortTrain: short } }, properties: { tripId: '9015001004002269' } };
}
const departure = (leg, more = {}) => Object.assign(D.departureOf(leg, 1), more);
const at = (leg, now, more) => P.stopsOf(leg, departure(leg, more), se(now));

// ── The stops ────────────────────────────────────────────────────────────────
{
  const s = at(ride('20:26'), '20:00');
  check('every stop, by the names the boards use', s.map((x) => x.name), ['Uppsala C', 'Knivsta', 'Arlanda C', 'Upplands Väsby', 'Rotebro', 'Norrviken', 'Häggvik', 'Sollentuna', 'Helenelund', 'Ulriksdal', 'Solna']);
  check('... each at its time', s.map((x) => T.hhmm(x.planned)), ['20:26', '20:36', '20:44', '20:54', '20:58', '21:00', '21:03', '21:06', '21:09', '21:12', '21:14']);
  check('... and none late', s.every((x) => x.late === 0 && +x.planned === +x.expected), true);
}
check('late all the way', at(ride('20:26', { late: 7 }), '20:00').map((x) => `${T.hhmm(x.expected)}+${x.late}`).slice(0, 3), ['20:33+7', '20:43+7', '20:51+7']);
check('one it is catching up on is late at one end only', at(ride('20:26', { late: LINE.map((_, i) => [300 - 30 * i, 300 - 30 * i]) }), '20:00').map((x) => x.late), [5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 0]);
check('the planner has only the timetable for a train it does not follow', at(ride('20:26', { live: false }), '20:00').every((x) => +x.planned === +x.expected), true);
{
  /* The board has heard, ten seconds ago, that the train leaves at 20:31; the
     planner said 20:28 a minute ago. */
  const leg = ride('20:26', { late: 2 }), told = { expected: se('20:31'), delayMin: 5 };
  check('until it leaves the stops follow the board\'s own forecast', at(leg, '20:27', told).map((x) => x.late), Array(11).fill(5));
  check('... with all their times', at(leg, '20:27', told).slice(1, 3).map((x) => [x.comes, x.leaves, x.expected].map(T.hhmm)), [['20:41', '20:41', '20:41'], ['20:49', '20:49', '20:49']]);
  check('... though the planner has it gone', at(leg, '20:29:30', told).map((x) => x.late), Array(11).fill(5));
  check('once it has left they are the planner\'s', at(leg, '20:31', told).map((x) => x.late), Array(11).fill(2));
  check('... and what the board heard last is not taken away from them', at(ride('20:26', { late: 6 }), '20:40', { expected: se('20:26'), delayMin: 0 }).map((x) => x.late), Array(11).fill(6));
}
{
  /* As it was on 22 December 2026 for a train between Helenelund and Ulriksdal:
     where it has been, the seconds it came and went; ahead, whole minutes. */
  const late = LINE.map((_, i) => (i < 9 ? [-60, 36] : [0, 0]));
  const s = at(ride('20:26', { late }), '21:10');
  check('it came a minute early, stood, and left on time: a stop has the time it left', [T.hhmmss(s[1].comes), T.hhmmss(s[1].leaves), T.hhmm(s[1].expected), s[1].late], ['20:35:00', '20:36:36', '20:36', 1]);
  const mixed = LINE.map((_, i) => (i === 8 ? [0, 200] : [0, 0]));
  const m = at(ride('20:26', { late: mixed }), '21:10');
  check('a forecast ahead that is older than the stop behind does not turn time back', m.every((x, i) => x.leaves >= x.comes && (!i || x.comes >= m[i - 1].leaves)), true);
}
{
  const s = at(ride('20:26', { platform: { Solna: '1' } }), '20:00');
  check('a platform that is not the planned one is told from it', [s[10].platform, s[10].platformWas, s[0].platform, s[0].platformWas], ['1', '2', '3', '']);
}
check('nothing to show of nothing', [null, {}, { stopSequence: [] }, { stopSequence: ride('20:26').stopSequence.slice(0, 1) }, { stopSequence: [{}, {}] }].map((leg) => P.stopsOf(leg, null, se('20:00')).length), [0, 0, 0, 0, 0]);
{
  /* A ride of two stops, with less said of them than is usual, on a train that goes on from the second. */
  const all = ride('20:26').stopSequence, two = { stopSequence: [Object.assign({}, all[0], { parent: undefined, properties: undefined }),
    Object.assign({}, all[10], { type: 'stop', properties: undefined, departureTimePlanned: utc(se('21:16')), departureTimeEstimated: utc(se('21:17')) })] };
  check('two stops are a ride: the second is where it comes to, whenever it goes on', P.stopsOf(two, null, se('20:00')).map((x) => [x.name, x.platform, x.platformWas, T.hhmm(x.planned), x.late]), [['Uppsala C, Kommun', '3', '', '20:26', 0], ['Solna', '', '', '21:14', 0]]);
}
check('a stop without a place has none', P.stopsOf({ stopSequence: ride('20:26').stopSequence.map((s) => Object.assign({}, s, { coord: undefined })) }, null, se('20:00'))[0].at, null);

// ── Where it is, by its times ────────────────────────────────────────────────
for (const [what, leg] of [['on time', ride('20:26')], ['late', ride('20:26', { late: LINE.map((_, i) => [40 * i, 40 * i + 30]) })]]) {
  const stops = at(leg, '20:00'), wrong = [];
  let k = 0;
  for (let t = +se('20:20'); t <= +se('21:30'); t += 1000) {
    const p = P.whereIs(stops, null, new Date(t));
    /* The rule again, in other words: count the comings and goings behind us. */
    const come = stops.filter((s, i) => i && s.comes <= t).length, gone = stops.filter((s, i) => i < 10 && s.leaves <= t).length;
    const i = come, on = gone > come && i < 10;
    const want = { i, f: on ? (t - stops[i].leaves) / (stops[i + 1].comes - stops[i].leaves) : 0, before: gone === 0, there: come === 10 };
    if (p.i !== want.i || Math.abs(p.f - want.f) > 1e-9 || p.before !== want.before || p.there !== want.there || p.reported) wrong.push([T.hhmmss(t), p, want]);
    k++;
  }
  check(`${what}: at each of ${k} seconds, from before it left until it was there`, wrong.slice(0, 2), []);
}

// ── Where it is, by its position ─────────────────────────────────────────────
const km = (a, b) => Math.hypot((a[0] - b[0]) * 110.57, (a[1] - b[1]) * 111.32 * Math.cos(a[0] * Math.PI / 180));
const NOW = se('20:50');
const fix = (lat, lon, more = {}) => Object.assign({ number: '2269', lat, lon, speed: 90, bearing: 150, at: +NOW - 5000, ageSec: 5 }, more);
{
  const there = at(ride('20:26'), '20:50'), back = there.slice().reverse().map((s, i) => Object.assign({}, s, { comes: there[i].comes, leaves: there[i].leaves }));
  for (const [what, stops] of [['southbound', there], ['northbound', back]]) {
    const wrong = [];
    let n = 0;
    for (let i = 0; i < 10; i++) {
      const [a, b] = [stops[i].at, stops[i + 1].at], long = km(a, b);
      for (let f = 0; f <= 1.0001; f += 0.02) {
        const here = [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])], p = P.whereIs(stops, fix(...here), NOW);
        const near = f * long <= 0.25 ? i : (1 - f) * long <= 0.25 ? i + 1 : null;
        const right = near !== null ? p.i === near && p.f === 0 : p.i === i && Math.abs(p.f - f) < 0.02;
        if (!right || !p.reported || p.there !== (near === 10)) wrong.push([i, f.toFixed(2), p]);
        n++;
      }
    }
    check(`${what}: put at ${n} places along the line it is found there`, wrong.slice(0, 2), []);
  }
  const p = (f, now = NOW) => { const q = P.whereIs(there, f, now); return `${q.i}${q.before ? ' before' : ''}${q.there ? ' there' : ''}${q.reported ? '' : ' by its times'}`; };
  check('beside the line, as the real track is, it is on it', p(fix(59.60, 17.95)), '2');
  check('ten kilometres off it is another train\'s, and the times stand', p(fix(59.60, 18.10)), '2 by its times');
  check('a position a minute and a half old is not where it is', [p(fix(59.70, 17.83, { at: +NOW - 89000 })), p(fix(59.70, 17.83, { at: +NOW - 91000 }))], ['1', '2 by its times']);
  check('... by its age where it has no time', [p(fix(59.70, 17.83, { at: null, ageSec: 80 })), p(fix(59.70, 17.83, { at: null, ageSec: 100 }))], ['1', '2 by its times']);
  check('no position, or none that is one', [p(null), p({}), p(fix(null, 17.8)), p(fix(59.7, null))], Array(4).fill('2 by its times'));
  check('... nor among stops whose places are not known', P.whereIs(there.map((s, i) => (i === 4 ? Object.assign({}, s, { at: null }) : s)), fix(59.70, 17.83), NOW).reported, false);
  check('past the last stop it is there', [p(fix(59.34, 18.05)), P.whereIs(there, fix(59.34, 18.05), NOW).f], ['10 there', 0]);
  const early = se('20:20'), q = P.whereIs(there, fix(59.8583, 17.6485, { at: +early }), early);
  check('at the first stop before its time it has not left', [q.before, q.km, q.reported], [true, 0, true]);
  const behind = P.whereIs(there, fix(59.8595, 17.6485, { at: +early }), early);
  check('... nor with its other end there', [behind.before, behind.i, behind.km], [true, 0, 0]);
  const late = P.whereIs(there, fix(59.8583, 17.6485, { at: +se('20:27') }), se('20:27'));
  check('... and after its time it stands there still', [late.before, late.i, late.f], [false, 0, 0]);
  const south = at(ride('20:26', { line: LINE.slice().reverse().map(([n, , c, pl], i, all) => [n, LINE[LINE.length - 1][1] - all[i][1], c, pl]) }), '20:20');
  const coming = P.whereIs(south, fix(59.331, 18.059, { at: +early }), early);
  check('on its way to the first stop: how far off it is', [south[0].name, coming.before, Math.round(coming.km * 10) / 10], ['Solna', true, 4.8]);
  check('it has left before its times say so', p(fix(59.75, 17.76, { at: +early }), early), '0');
  const speeds = [92.4, 0, -1, 1, null].map((speed) => { const r = P.whereIs(there, fix(59.60, 17.915, { speed }), NOW); return [r.speed, r.standing]; });
  check('its speed, that it stands, or neither', speeds, [[92, false], [null, true], [null, true], [null, false], [null, false]]);
}

// ── In words ─────────────────────────────────────────────────────────────────
const words = (leg, now, f, known = true) => { const s = at(leg, now), t = se(now), w = P.say(s, P.whereIs(s, f, t), t, known); return [`${w.strong} ${w.rest}`.trim(), w.late, w.where]; };
const near = (lat, lon, now, more) => fix(lat, lon, Object.assign({ at: +se(now) - 4000 }, more));
check('between two stops, by its position', words(ride('20:26'), '20:40', near(59.69, 17.85, '20:40')), ['34 min to Solna, there 21:14', '', 'Between Knivsta and Arlanda C, 90 km/h.']);
check('... with no speed there is none', words(ride('20:26'), '20:40', near(59.69, 17.85, '20:40', { speed: null }))[2], 'Between Knivsta and Arlanda C.');
check('... standing there', words(ride('20:26'), '20:40', near(59.69, 17.85, '20:40', { speed: 0 }))[2], 'Between Knivsta and Arlanda C, standing still.');
check('at a stop', words(ride('20:26'), '20:36', near(59.7262, 17.7863, '20:36', { speed: 0 }))[2], 'At Knivsta.');
check('by SL\'s forecast', words(ride('20:26'), '20:40', null)[2], 'By SL’s forecast between Knivsta and Arlanda C.');
check('by the timetable, where SL does not follow it', words(ride('20:26', { live: false }), '20:40', null, false)[2], 'By the timetable between Knivsta and Arlanda C.');
check('late, how late it will be', words(ride('20:26', { late: 7 }), '20:50', null).slice(0, 2), ['31 min to Solna, there 21:21', '7 min late']);
check('two minutes late is said, one is not', [2, 1].flatMap((late) => [words(ride('20:26', { late }), '20:50', null)[1], words(ride('20:26', { late }), '21:17', null)[1]]), ['2 min late', '2 min late', '', '']);
check('minutes are counted down', ['21:12:00', '21:12:01', '21:13:00', '21:13:01', '21:13:59'].map((t) => words(ride('20:26'), t, null)[0]),
  ['2 min to Solna, there 21:14', '1 min to Solna, there 21:14', '1 min to Solna, there 21:14', 'Now coming in to Solna', 'Now coming in to Solna']);
check('there', words(ride('20:26', { late: 3 }), '21:18', null), ['At Solna since 21:17', '3 min late', '']);
check('there before its time: since now', words(ride('20:26'), '21:13', near(59.3665, 18.0095, '21:13'))[0], 'At Solna since 21:13');
check('one that SL has not followed was due there', words(ride('20:26', { live: false }), '21:18', null, false), ['It was due at Solna at 21:14.', '', '']);
check('before it leaves, by its times, there is nothing to say', words(ride('20:26'), '20:20', null), ['', '', '']);
check('at the platform before its time', words(ride('20:26'), '20:20', near(59.8585, 17.6487, '20:20'))[2], 'The train is at Uppsala C.');
check('on its way there', [59.90, 59.8685, 59.862].map((lat) => words(ride('20:26'), '20:20', near(lat, 17.6487, '20:20'))[2]), ['about 5 km', 'about 1 km', 'less than 1 km'].map((far) => `The train is on its way, ${far} from Uppsala C.`));
check('over an hour away', words(ride('20:26', { late: 30 }), '20:40', near(59.80, 17.71, '20:40'))[0], '1 h 4 min to Solna, there 21:44');

// ── How full, and what SL says ───────────────────────────────────────────────
const full = (levels, from) => P.seats(at(ride('20:26', { seats: levels }), '20:00'), from);
const [M, F, S] = ['MANY_SEATS', 'FEW_SEATS', 'STANDING_ONLY'];
check('how full it is', [full([M]), full([F]), full([S])], ['many free seats expected', 'few free seats expected', 'standing room only expected']);
check('... where that changes', [full([M, M, M, F]), full([F, F, F, F, F, F, F, F, F, S]), full([F, F, F, F, M])], ['many free seats expected, few from Upplands Väsby', 'few free seats expected, standing room only from Ulriksdal', 'few free seats expected, many from Rotebro']);
check('... and changes again', full([M, F, M]), 'many free seats expected, few from Knivsta, many from Arlanda C');
check('... from where the train is', full([M, M, M, F], 3), 'few free seats expected');
check('not said, it is not said', [full([]), full(['NOBODY_KNOWS'])], ['', '']);

const info = (id, title, more = {}) => Object.assign({ id: `NOPTIS-${id}`, infoLinks: [{ title }], properties: {} }, more);
const told = (infos, more) => P.messages({ infos }, more);
check('what SL says of the train', told([info(1, 'Tåget vänder i Tumba.')]), ['Tåget vänder i Tumba.']);
check('... once', told([info(1, 'Tåget vänder i Tumba.'), info(2, 'Tåget vänder i Tumba')]), ['Tåget vänder i Tumba.']);
check('... unless its row says it already', told([info(1, 'Tåget vänder i Tumba.')], { deviations: [{ message: 'Tåget vänder i Tumba' }] }), []);
check('a lift is the station\'s', told([info(1, 'Solna: Hissen är avstängd.', { properties: { facilityType: 'LIFT' } })]), []);
{
  const N = require(path.join(JS, 'sl-notices.js')), shows = N.shows;
  N.shows = (id) => id === '77';
  check('a notice that is on the page is not repeated', told([info(77, 'Signalfel.'), info(78, 'Växelfel.')]), ['Växelfel.']);
  N.shows = shows;
}
check('nothing said', [P.messages(null, null), P.messages({}, {}), told([{}, info(1, ' ')])], [[], [], []]);

console.log(`\n${pass} of ${pass + fail} passed`);
process.exitCode = fail ? 1 : 0;

/* What SL says is wrong, on the departure boards (sl/js/sl-notices.js): its
   rules, in Node.

     node resources/tests/site/test-sl-notices.js

   On notices made up in the shape of SL's answers: which of them concern a
   ride between Uppsala C and Solna, which stand at once and which wait behind
   a line, for how long they hold, in words, and when a message among the
   departures is one of them.

   How they are drawn and asked for is test-chrome-sl-notices.py's. Exit status 0
   when every check passes. */
'use strict';
const path = require('path');
const JS = path.join(__dirname, '..', '..', '..', 'sl', 'js');
const T = require(path.join(JS, 'sl-time.js'));
const N = require(path.join(JS, 'sl-notices.js'));

let pass = 0, fail = 0;
function check(label, got, want) {
  const ok = typeof want === 'function' ? !!want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log(`ok    ${label}`); } else {
    fail++;
    console.log(`FAIL  ${label}\n      got ${JSON.stringify(got)}${typeof want === 'function' ? '' : `\n      want ${JSON.stringify(want)}`}`);
  }
}
const AREAS = { 'Uppsala C': 5007, Knivsta: 5006, 'Arlanda C': 5001, 'Upplands Väsby': 5101, Rotebro: 5091, Norrviken: 5081, Häggvik: 5071, Sollentuna: 5061, Helenelund: 5051, Ulriksdal: 5041, Solna: 5031, Huddinge: 5161, Tumba: 5191 };
let id = 100;
function notice(title, { at = [], kind = null, from = '2026-12-22T08:00:00+01:00', upto = '2026-12-22T23:00:00+01:00', weight = 5, text = 'Mer om det.', more = {}, said = {} } = {}) {
  return Object.assign({ version: 1, created: from, deviation_case_id: ++id, publish: Object.assign({ from }, upto ? { upto } : {}),
    priority: { importance_level: weight, influence_level: 3, urgency_level: 1 },
    message_variants: [Object.assign({ header: title, details: text, scope_alias: 'Pendeltåg 40', language: 'sv' }, said)],
    scope: Object.assign({ lines: [{ id: 40, designation: '40', transport_mode: 'TRAIN' }] }, at.length ? { stop_areas: at.map((name) => ({ id: AREAS[name], name, type: 'RAILWSTN' })) } : {}) },
  kind ? { categories: [{ group: 'FACILITY', type: kind }] } : {}, more);
}
const ENDS = ['Uppsala C', 'Solna'];
const read = (...all) => N.read(all, ENDS);
const titles = (list) => list.map((n) => n.title);

// ── Which of them ────────────────────────────────────────────────────────────
check('one about the whole line is about the way', read(notice('Signalfel')).map((n) => [n.title, n.text, n.here, n.closed]), [['Signalfel', 'Mer om det.', true, '']]);
check('one about any station on it too', Object.keys(AREAS).filter((name) => read(notice('Fel', { at: [name] }))[0].here), Object.keys(AREAS).slice(0, 11));
check('one about stations elsewhere is kept, as elsewhere', read(notice('Växelfel i Tumba', { at: ['Tumba', 'Huddinge'] })).map((n) => n.here), [false]);
check('... with one of ours among them it is ours', read(notice('Fel', { at: ['Tumba', 'Solna'] })).map((n) => n.here), [true]);
check('a lift counts at the two ends only', Object.keys(AREAS).filter((name) => read(notice('Avstängd hiss', { at: [name], kind: 'LIFT' })).length), ENDS);
check('... and is said to be what it is', ['LIFT', 'ESCALATOR', 'ENTRANCE', 'TOILET'].map((kind) => read(notice('Avstängd', { at: ['Solna'], kind }))[0].closed), ['a lift closed at Solna', 'an escalator closed at Solna', 'an entrance closed at Solna', 'something closed at Solna']);
check('... on the other board it is the other way round, and the same', N.read([notice('Avstängd hiss', { at: ['Uppsala C'], kind: 'LIFT' })], ENDS.slice().reverse())[0].closed, 'a lift closed at Uppsala C');
{
  const a = notice('Första'), b = Object.assign({}, a, { version: 2, message_variants: [{ header: 'Andra', details: 'x', language: 'sv' }] });
  check('of two versions of one the later', [titles(read(a, b)), titles(read(b, a))], [['Andra'], ['Andra']]);
}
check('its times as instants', read(notice('Fel', { from: '2027-01-12T00:30:00+01:00', upto: '2027-01-15T04:30:00+01:00' })).map((n) => [T.hhmm(n.from), T.longDay(n.from), T.hhmm(n.upto)])[0], ['00:30', 'Tuesday 12 January', '04:30']);
check('one with no end has none', read(notice('Fel', { upto: null }))[0].upto, null);
check('the Swedish text where there are more', read(notice('x', { more: { message_variants: [{ header: 'Signal failure', language: 'en' }, { header: 'Signalfel', details: '', language: 'sv' }] } })).map((n) => n.title), ['Signalfel']);
check('... and another where there is no Swedish', read(notice('x', { more: { message_variants: [{ header: 'Signal failure', details: '', language: 'en' }] } })).map((n) => n.title), ['Signal failure']);
check('a link only to SL', ['https://sl.se/x', 'https://www.sl.se/', 'https://sl.se.evil.example/', 'http://sl.se/', 'javascript:alert(1)', 'https://evilsl.se/', undefined].map((weblink) => read(notice('Fel', { said: { weblink } }))[0].link), ['https://sl.se/x', 'https://www.sl.se/', '', '', '', '', '']);
check('an answer that is none, or with holes in it, is nothing', [N.read(null, ENDS), N.read({}, ENDS), N.read([{}, { publish: {} }, { message_variants: [{ header: ' ' }] }, notice('Fel', { from: 'förr' })], ENDS)], [[], [], []]);

// ── At once, or behind the line ──────────────────────────────────────────────
const NOW = T.parse('2026-12-22T17:30:00');
const both = (list, now = NOW) => { const s = N.sorted(list, now); return [titles(s.now), titles(s.later)]; };
{
  const all = read(notice('Tumba', { at: ['Tumba'], weight: 9 }), notice('Långt fram', { from: '2027-01-12T00:30:00+01:00', upto: null }), notice('Signalfel', { weight: 6 }), notice('Senare', { from: '2026-12-23T17:31:00+01:00', upto: '2026-12-24T12:00:00+01:00' }),
    notice('Snart', { from: '2026-12-23T17:29:00+01:00', upto: '2026-12-24T12:00:00+01:00', weight: 7 }), notice('Slut', { upto: '2026-12-22T17:30:00+01:00' }), notice('Hiss', { at: ['Solna'], kind: 'LIFT', weight: 2 }));
  check('at once what stands or comes within a day, the weightiest first; then what is closed, planned, elsewhere', both(all), [['Snart', 'Signalfel'], ['Hiss', 'Senare', 'Långt fram', 'Tumba']]);
  check('of two as weighty the one that began first; a lift that is to close comes before work that begins sooner', both(read(notice('B', { from: '2026-12-22T09:00:00+01:00' }), notice('A'), notice('Arbete', { from: '2027-01-12T00:30:00+01:00', upto: null }), notice('Hiss', { at: ['Solna'], kind: 'LIFT', from: '2027-01-20T00:30:00+01:00', upto: null }))), [['A', 'B'], ['Hiss', 'Arbete']]);
  check('one that is over is gone, one that was for later has come', both(all, T.parse('2026-12-24T11:00:00')), [['Snart', 'Senare'], ['Långt fram']]);
  check('each is in one of the two, or over, at every hour of a month', (() => {
    for (let h = 0; h < 744; h++) {
      const t = +NOW + h * 3600000, s = N.sorted(all, t), n = all.filter((x) => x.upto === null || x.upto > t).length;
      if (s.now.length + s.later.length !== n || s.now.some((x) => !x.here || x.closed || x.from >= t + 86400000)) return h;
    }
    return 'yes';
  })(), 'yes');
}

const when = (from, upto, now = NOW) => N.period(read(notice('Fel', { from: from + '+01:00', upto: upto && upto + '+01:00' }))[0], now);
check('until when', [when('2026-12-22T08:00:00', '2026-12-22T19:30:00'), when('2026-12-22T08:00:00', '2026-12-23T04:30:00'), when('2026-12-22T08:00:00', '2026-12-26T18:00:00'), when('2026-12-02T08:00:00', '2026-12-30T18:00:00')],
  ['until 19:30', 'until tomorrow 04:30', 'until Saturday 18:00', 'until 30 December']);
check('... not where SL does not say, or guesses months ahead', [when('2026-12-22T08:00:00', null), when('2026-12-22T08:00:00', '2027-03-30T18:00:00')], ['', '']);
check('from when', [when('2026-12-22T22:00:00', '2026-12-22T23:30:00'), when('2026-12-23T00:30:00', '2026-12-23T04:30:00'), when('2026-12-23T22:30:00', '2026-12-24T04:30:00'), when('2027-01-12T00:30:00', '2027-01-15T04:30:00'), when('2027-01-12T00:30:00', null)],
  ['today 22:00–23:30', 'tomorrow 00:30–04:30', 'from tomorrow 22:30 to Thursday 04:30', 'from 12 January 00:30 to 15 January 04:30', 'from 12 January 00:30']);

const line = (...all) => N.lineWords(N.sorted(read(...all), NOW).later, NOW);
const lift = (at) => notice('Avstängd hiss', { at: [at], kind: 'LIFT' }), work = (day) => notice('Banarbete', { from: `2027-01-${day}T00:30:00+01:00`, upto: `2027-01-${day}T04:30:00+01:00` }), away = () => notice('Fel', { at: ['Tumba'] });
check('the line for the rest', [line(lift('Solna')), line(work(12)), line(away()), line(lift('Solna'), work(12), away())],
  ['Line 40: a lift closed at Solna', 'Line 40: a planned change from 12 January', 'Line 40: a notice about another part of the line', 'Line 40: a lift closed at Solna, a planned change from 12 January, a notice about another part of the line']);
check('... of more than one', [line(work(16), work(12), work(14)), line(away(), away()), line(lift('Solna'), lift('Solna'), lift('Uppsala C'))],
  ['Line 40: 3 planned changes, the first from 12 January', 'Line 40: 2 notices about other parts of the line', 'Line 40: a lift closed at Solna, a lift closed at Uppsala C']);

// ── The same, among the departures ───────────────────────────────────────────
const closed = read(notice('Avstängd hiss i Solna', { at: ['Solna'], kind: 'LIFT', text: 'Solna: Hissen mellan plattformen och gatan är avstängd sedan 2026-12-02 på grund av tekniskt fel.\n\nRes via Ulriksdal.' }))[0];
const same = (message) => N.same(message, closed);
check('the departures\' shorter wording of a notice is that notice', same('Solna: Hissen mellan plattformen och gatan är avstängd på grund av tekniskt fel.'), true);
check('... its title is', same('Avstängd hiss i Solna.'), true);
check('... another lift\'s is not', same('Ulriksdal: Hissen mellan biljetthallen och bron är avstängd på grund av ombyggnad.'), false);
check('... nor a word of it', [same('Avstängd'), same('Hissen är avstängd')], [false, false]);
check('nothing said is nothing to show', [same(''), same(' . ')], [true, true]);

console.log(`\n${pass} of ${pass + fail} passed`);
process.exitCode = fail ? 1 : 0;

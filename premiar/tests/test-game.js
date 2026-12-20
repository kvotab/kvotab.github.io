#!/usr/bin/env node
/* The rules of Premiär (premiar/js/premiar-game.js) and its films
   (premiar/js/premiar-deck.js), without a browser.

     node premiar/tests/test-game.js

   The rules: the waiting room, the start, where a film fits in a line, a
   turn (pointing, the year, another trailer, placing), the doubts (who
   may, which places, what they cost, who gets the film), the rounds and
   the end, players lost and taken out, and what a phone is told. Then
   400 whole games played by chance, each checked at every step: every
   line in the order of its years, no film in two places, tickets within
   their bounds. The films: every row of the deck is whole, no trailer is
   there twice, the settings choose what they say, and a game's films are
   drawn as the page says. Exit status 0 when every check passes. */
'use strict';

const path = require('path');
const G = require(path.join(__dirname, '..', 'js', 'premiar-game.js'));
const D = require(path.join(__dirname, '..', 'js', 'premiar-deck.js'));
const MU = require(path.join(__dirname, '..', 'js', 'premiar-music.js'));

let checks = 0;
const failures = [];

function check(label, got, want = true) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) {
    failures.push(label);
    console.log(`FAIL  ${label}: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`);
  }
}

// Films with years of our choosing: the last of the list is drawn first.
function films(years) {
  return years.map((y, i) => ({ id: 'f' + i, y, t: 'Film ' + i, sv: '' }));
}

// A match in which the deck comes out in a known order: start() shuffles
// it, so it is put right after the start. lines: each player's first film;
// rest: the films to come, the first of them first.
function table(names, opts) {
  const o = opts || {};
  const m = G.createMatch({ seed: o.seed == null ? 7 : o.seed, settings: o.settings });
  names.forEach((n, i) => G.join(m, { id: 'p' + i, name: n, kind: o.kinds ? o.kinds[i] : 'phone' }));
  const r = G.start(m, films(new Array(Math.max(40, names.length * 4)).fill(0).map((x, i) => 1950 + i)));
  if (!r.ok) throw new Error('no start: ' + r.why);
  m.order = names.map((n, i) => 'p' + i);
  m.turn = 0;
  const first = o.lines || names.map(() => [1980]);
  m.players.forEach((p, i) => { p.line = first[i].map((y, k) => ({ id: `s${i}_${k}`, y, t: `Start ${i}.${k}`, sv: '' })); });
  const rest = (o.rest || [1990, 1970, 2000, 1960, 1985, 1975, 1995, 1965, 2005, 1955]).map((y, i) => ({ id: 'd' + i, y, t: 'Deck ' + i, sv: 'Lek ' + i }));
  m.deck = rest.slice(1).reverse();
  m.cur = { who: 'p0', card: rest[0], slot: null, year: null, locked: false, swaps: 0, doubts: [], passed: [], result: null };
  return m;
}

const years = (m, i) => G.player(m, 'p' + i).line.map((c) => c.y);

/* ── Settings ────────────────────────────────────────────────────────── */

check('settings: the defaults', G.cleanSettings(null), G.DEFAULTS);
check('settings: a goal that is offered is kept', G.cleanSettings({ goal: 5 }).goal, 5);
check('settings: one that is not is not', G.cleanSettings({ goal: 6 }).goal, 10);
check('settings: no tickets is a choice', G.cleanSettings({ tickets: 0 }).tickets, 0);
check('settings: nonsense leaves the defaults', G.cleanSettings({ tickets: 'x', pool: 'none', from: 1975, horror: 'no', clip: 7, doubtSec: 1 }), G.DEFAULTS);
check('settings: every choice is taken', G.cleanSettings({ what: 'music', goal: 15, tickets: 3, pool: 'all', from: 1980, horror: false, clip: 0, doubtSec: 20 }),
  { what: 'music', goal: 15, tickets: 3, pool: 'all', from: 1980, horror: false, clip: 0, doubtSec: 20 });
check('settings: a game is of films unless it is of music', [G.DEFAULTS.what, G.WHATS, G.cleanSettings({ what: 'books' }).what, G.cleanSettings({ what: 'films' }).what],
  ['films', ['films', 'music'], 'films', 'films']);

/* ── The waiting room ────────────────────────────────────────────────── */

{
  const m = G.createMatch({ seed: 1 });
  check('lobby: a new match waits', m.phase, 'lobby');
  check('lobby: a player with no id is refused', G.join(m, { name: 'X' }).ok, false);
  const a = G.join(m, { id: 'a', name: '  Anna   Maria  ', kind: 'phone' });
  check('lobby: a player comes in', [a.ok, a.back], [true, false]);
  check('lobby: the name is tidied', a.player.name, 'Anna Maria');
  check('lobby: a long name is cut', G.join(m, { id: 'b', name: 'B'.repeat(40), kind: 'local' }).player.name.length, G.NAME_MAX);
  check('lobby: kinds', m.players.map((p) => p.kind), ['phone', 'local']);
  check('lobby: colours differ', m.players[0].color !== m.players[1].color);
  const again = G.join(m, { id: 'a', name: 'Anna' });
  check('lobby: the same id is the same player', [again.back, m.players.length, m.players[0].name], [true, 2, 'Anna']);
  check('lobby: a rename', [G.rename(m, 'a', 'Ada'), m.players[0].name], [true, 'Ada']);
  check('lobby: an empty rename is refused', [G.rename(m, 'a', '   '), m.players[0].name], [false, 'Ada']);
  G.join(m, { id: 'c', name: '', kind: 'phone' });
  check('lobby: a player without a name is in', m.players.length, 3);
  check('lobby: but no start while one has no name', G.start(m, films(new Array(60).fill(1990))).why, 'unnamed');
  G.leave(m, 'c');
  check('lobby: a phone lost in the waiting room is gone', m.players.map((p) => p.id), ['a', 'b']);
  check('lobby: too few films', G.start(m, films([1990, 1991, 1992])).why, 'few films');
  for (let i = 0; i < 8; i++) G.join(m, { id: 'x' + i, name: 'X' + i });
  check('lobby: ten players at most', [m.players.length, G.join(m, { id: 'late', name: 'L' }).why], [10, 'full']);
  check('lobby: ten colours for ten players', new Set(m.players.map((p) => p.color)).size, 10);
  check('lobby: the settings change there', [G.setSettings(m, { goal: 7 }), m.settings.goal], [true, 7]);
  const empty = G.createMatch({ seed: 2 });
  check('lobby: no start with no one', G.start(empty, films(new Array(60).fill(1990))).why, 'no players');
}

/* ── The start ───────────────────────────────────────────────────────── */

{
  const m = G.createMatch({ seed: 3, settings: { tickets: 3 } });
  ['a', 'b', 'c', 'd'].forEach((id) => G.join(m, { id, name: id.toUpperCase() }));
  const pool = films(new Array(50).fill(0).map((x, i) => 1960 + i));
  pool.push({ id: 'f0', y: 2020, t: 'a second film with an id in use' }, { id: 'bad', t: 'no year' }, null);
  check('start: it starts', G.start(m, pool).ok);
  check('start: a film is on show', [m.phase, m.round, m.shown, !!m.cur.card], ['watch', 1, 1, true]);
  check('start: every player has one film', m.players.map((p) => p.line.length), [1, 1, 1, 1]);
  check('start: and the tickets set', m.players.map((p) => p.tickets), [3, 3, 3, 3]);
  check('start: the order holds every player once', m.order.slice().sort(), ['a', 'b', 'c', 'd']);
  check('start: the first in the order is on turn', m.cur.who, m.order[0]);
  check('start: a film with no year, and a second with one id, are left out', m.deck.length, 50 - 4 - 1);
  check('start: no setting changes after it', [G.setSettings(m, { goal: 5 }), m.settings.goal], [false, 10]);
  check('start: no new player after it', G.join(m, { id: 'e', name: 'E' }).why, 'started');
  check('start: one who is in comes back', G.join(m, { id: 'b', name: 'B' }).back, true);
  check('start: not twice', G.start(m, pool).why, 'going');
  const orders = new Set();
  const firsts = new Set();
  for (let seed = 0; seed < 40; seed++) {
    const x = G.createMatch({ seed });
    ['a', 'b', 'c', 'd'].forEach((id) => G.join(x, { id, name: id }));
    G.start(x, films(new Array(50).fill(0).map((q, i) => 1960 + i)));
    orders.add(x.order.join(''));
    firsts.add(x.cur.card.id);
  }
  check('start: seeds next to each other give many orders', orders.size > 12);
  check('start: and many first films', firsts.size > 20);
  const again = (seed) => {
    const x = G.createMatch({ seed });
    ['a', 'b', 'c'].forEach((id) => G.join(x, { id, name: id }));
    G.start(x, films(new Array(50).fill(0).map((q, i) => 1960 + i)));
    return [x.order, x.cur.card.id, x.players.map((p) => p.line[0].id)];
  };
  check('start: one seed, one game', again(99), again(99));
}

/* ── Where a film fits ───────────────────────────────────────────────── */

{
  const line = [{ y: 1970 }, { y: 1980 }, { y: 1980 }, { y: 1995 }];
  check('fits: before the first', [G.fits(line, 0, 1960), G.fits(line, 0, 1971)], [true, false]);
  check('fits: after the last', [G.fits(line, 4, 2001), G.fits(line, 4, 1994)], [true, false]);
  check('fits: between', [G.fits(line, 1, 1975), G.fits(line, 1, 1981), G.fits(line, 1, 1969)], [true, false, false]);
  check('fits: the same year as a neighbour, on either side of it', [G.fits(line, 0, 1970), G.fits(line, 1, 1970), G.fits(line, 2, 1970)], [true, true, false]);
  check('fits: among films of its own year, anywhere', [1, 2, 3].map((i) => G.fits(line, i, 1980)), [true, true, true]);
  check('fits: no such place', [G.fits(line, -1, 1900), G.fits(line, 5, 2020), G.fits(line, 1.5, 1975)], [false, false, false]);
  check('fits: an empty line takes anything', G.fits([], 0, 1999), true);
  check('place: by the year', [1960, 1975, 1980, 1990, 2000].map((y) => G.place(line, y)), [0, 1, 3, 3, 4]);
  check('place: where it says, it fits', [1950, 1970, 1977, 1980, 1995, 2010].every((y) => G.fits(line, G.place(line, y), y)));
  check('sorted', [G.sorted(line), G.sorted([{ y: 2 }, { y: 1 }]), G.sorted([])], [true, false, true]);
}

/* ── A turn, with no one to doubt ────────────────────────────────────── */

{
  const m = table(['Anna'], { lines: [[1980]], rest: [1990, 1970, 1985] });
  check('turn: nothing placed with no place pointed at', G.lock(m, 'p0'), false);
  check('turn: a place outside the line is refused', [G.pick(m, 'p0', 2), G.pick(m, 'p0', -1), G.pick(m, 'p0', 0.5)], [false, false, false]);
  check('turn: pointing', [G.pick(m, 'p0', 0), m.cur.slot], [true, 0]);
  check('turn: pointing again moves it', [G.pick(m, 'p0', 1), m.cur.slot], [true, 1]);
  check('turn: placed, and alone the answer comes at once', [G.lock(m, 'p0'), m.phase], [true, 'reveal']);
  check('turn: right, the film is in the line', [m.cur.result.right, years(m, 0)], [true, [1980, 1990]]);
  check('turn: no more pointing after the answer', [G.pick(m, 'p0', 0), G.lock(m, 'p0')], [false, false]);
  G.next(m);
  check('turn: alone, the next turn is the next round', [m.phase, m.round, m.cur.who, m.cur.card.y], ['watch', 2, 'p0', 1970]);
  G.pick(m, 'p0', 2);
  G.lock(m, 'p0');
  check('turn: wrong, the film is gone', [m.cur.result.right, m.cur.result.taker, years(m, 0)], [false, null, [1980, 1990]]);
  check('turn: where it belonged is told', m.cur.result.at, 0);
  check('turn: the counts', G.player(m, 'p0').stats, { placed: 1, missed: 1, taken: 0, exact: 0 });
}

/* ── The year ────────────────────────────────────────────────────────── */

{
  const m = table(['Anna'], { rest: [1990, 1970, 1985, 1991, 1992, 1993, 1994] });
  check('year: a guess is kept', [G.guess(m, 'p0', 1990), m.cur.year], [true, 1990]);
  check('year: a text of digits too', [G.guess(m, 'p0', '1989'), m.cur.year], [true, 1989]);
  check('year: nonsense is refused', [G.guess(m, 'p0', 'soon'), G.guess(m, 'p0', 19.5), G.guess(m, 'p0', 12), m.cur.year], [false, false, false, 1989]);
  check('year: it can be taken back', [G.guess(m, 'p0', null), m.cur.year, G.guess(m, 'p0', ''), m.cur.year], [true, null, true, null]);
  G.guess(m, 'p0', 1990);
  G.pick(m, 'p0', 1);
  G.lock(m, 'p0');
  check('year: named exactly, a ticket', [m.cur.result.exact, m.cur.result.ticket, G.player(m, 'p0').tickets], [true, true, 3]);
  G.next(m);
  G.guess(m, 'p0', 1970);
  G.pick(m, 'p0', 2);
  G.lock(m, 'p0');
  check('year: a ticket also when the film is lost', [m.cur.result.right, m.cur.result.ticket, G.player(m, 'p0').tickets], [false, true, 4]);
  G.next(m);
  G.guess(m, 'p0', 1986);
  G.pick(m, 'p0', 1);
  G.lock(m, 'p0');
  check('year: a year off is no ticket', [m.cur.result.right, m.cur.result.exact, G.player(m, 'p0').tickets], [true, false, 4]);
  G.next(m);
  G.guess(m, 'p0', 1991);
  G.pick(m, 'p0', 3);
  G.lock(m, 'p0');
  check('year: five tickets', G.player(m, 'p0').tickets, 5);
  G.next(m);
  G.guess(m, 'p0', 1992);
  G.pick(m, 'p0', 4);
  G.lock(m, 'p0');
  check('year: and never a sixth', [m.cur.result.exact, m.cur.result.ticket, G.player(m, 'p0').tickets], [true, false, G.MAX_TICKETS]);
  const none = table(['Anna'], { settings: { tickets: 0 } });
  check('year: no guessing in a game with no tickets', G.guess(none, 'p0', 1990), false);
}

/* ── Another trailer ─────────────────────────────────────────────────── */

{
  const m = table(['Anna', 'Bo'], { rest: [1990, 1970, 1985] });
  const film = m.film;
  G.pick(m, 'p0', 1);
  G.guess(m, 'p0', 1990);
  check('swap: not by one who is not on turn', G.swap(m, 'p1').why, 'not now');
  const r = G.swap(m, 'p0');
  check('swap: another film for a ticket', [r.ok, m.cur.card.y, G.player(m, 'p0').tickets, m.cur.swaps], [true, 1970, 1, 1]);
  check('swap: the place and the year are for the new film', [m.cur.slot, m.cur.year], [null, null]);
  check('swap: it is another film to the phones', m.film, film + 1);
  check('swap: it counts as shown', m.shown, 2);
  G.swap(m, 'p0');
  check('swap: and again while tickets last', [m.cur.card.y, G.player(m, 'p0').tickets], [1985, 0]);
  check('swap: none left', G.swap(m, 'p0').why, 'no ticket');
  const last = table(['Anna'], { rest: [1990] });
  check('swap: no film left to swap for', G.swap(last, 'p0').why, 'no films');
  const s = table(['Anna', 'Bo'], { rest: [1990, 1970, 1985] });
  const before = [s.film, s.shown];
  check('skip: another film at no cost', [G.skip(s), s.cur.card.y, G.player(s, 'p0').tickets], [true, 1970, 2]);
  check('skip: another film to the phones, but not one more shown', [s.film, s.shown], [before[0] + 1, before[1]]);
  G.pick(s, 'p0', 0);
  G.lock(s, 'p0');
  check('skip: not once the film is placed', G.skip(s), false);
  check('discard: a film taken out of the deck before it is drawn', [G.upNext(s).y, G.discard(s, G.upNext(s).id), G.upNext(s), G.discard(s, 'nope')], [1985, true, null, false]);
}

/* ── The doubts ──────────────────────────────────────────────────────── */

{
  // Anna's line: 1970 1980 1990. The film is of 1985: it belongs at place 2.
  const setup = (o) => table(['Anna', 'Bo', 'Cecilia', 'David'], Object.assign({ lines: [[1970, 1980, 1990], [1975], [1960, 1999], [1985]], rest: [1985, 1972, 1991, 1965] }, o || {}));
  let m = setup();
  G.pick(m, 'p0', 1);
  check('doubt: not before the film is placed', G.doubt(m, 'p1', 2).why, 'not now');
  G.lock(m, 'p0');
  check('doubt: placed, the others get their say', [m.phase, m.cur.locked, m.cur.result], ['doubt', true, null]);
  check('doubt: all the others may', G.doubters(m).map((p) => p.id), ['p1', 'p2', 'p3']);
  check('doubt: every place but the one taken', G.freeSlots(m), [0, 2, 3]);
  check('doubt: not the player on turn', G.doubt(m, 'p0', 2).why, 'not you');
  check('doubt: not the place the film was put', G.doubt(m, 'p1', 1).why, 'taken');
  check('doubt: not a place outside the line', G.doubt(m, 'p1', 4).why, 'taken');
  check('doubt: a doubt costs a ticket', [G.doubt(m, 'p1', 0).ok, G.player(m, 'p1').tickets], [true, 1]);
  check('doubt: one doubt each', G.doubt(m, 'p1', 2).why, 'not you');
  check('doubt: a place has one doubter', [G.doubt(m, 'p2', 0).why, G.player(m, 'p2').tickets], ['taken', 2]);
  check('doubt: saying no', [G.pass(m, 'p2'), m.phase], [true, 'doubt']);
  check('doubt: no doubt after a no', G.doubt(m, 'p2', 2).why, 'not you');
  check('doubt: one is still waited for', G.awaited(m).map((p) => p.id), ['p3']);
  check('doubt: the last doubt brings the answer', [G.doubt(m, 'p3', 2).ok, m.phase], [true, 'reveal']);
  check('doubt: wrong, and a doubter right: the film is the doubter\'s', [m.cur.result.right, m.cur.result.taker, m.cur.result.at], [false, 'p3', 2]);
  check('doubt: into the doubter\'s own line, where it belongs there', years(m, 3), [1985, 1985]);
  check('doubt: the player on turn keeps their line', years(m, 0), [1970, 1980, 1990]);
  check('doubt: every doubt cost its ticket', m.players.map((p) => p.tickets), [2, 1, 2, 1]);
  check('doubt: the counts', [G.player(m, 'p0').stats.missed, G.player(m, 'p3').stats.taken, G.player(m, 'p1').stats.taken], [1, 1, 0]);

  m = setup();
  G.pick(m, 'p0', 2);
  G.lock(m, 'p0');
  G.doubt(m, 'p1', 1);
  G.doubt(m, 'p2', 3);
  check('doubt: the clock runs out', [G.reveal(m), m.phase], [true, 'reveal']);
  check('doubt: right, the film stays and the doubts are lost', [m.cur.result.right, m.cur.result.taker, years(m, 0), m.players.map((p) => p.tickets)],
    [true, null, [1970, 1980, 1985, 1990], [2, 1, 1, 2]]);
  check('doubt: no second answer', G.reveal(m), false);

  m = setup();
  G.pick(m, 'p0', 0);
  G.lock(m, 'p0');
  G.doubt(m, 'p1', 3);
  G.reveal(m);
  check('doubt: everyone wrong, no one gets the film', [m.cur.result.right, m.cur.result.taker, m.players.map((p) => p.line.length)], [false, null, [3, 1, 2, 1]]);

  // two places are right (the film is of the same year as a film in the line): the first to doubt has it
  m = setup({ rest: [1980, 1972] });
  G.pick(m, 'p0', 0);
  G.lock(m, 'p0');
  G.doubt(m, 'p2', 2);
  G.doubt(m, 'p1', 1);
  G.reveal(m);
  check('doubt: of two who are right, the first', [m.cur.result.taker, years(m, 2), years(m, 1)], ['p2', [1960, 1980, 1999], [1975]]);

  m = setup({ settings: { tickets: 0 } });
  G.pick(m, 'p0', 1);
  G.lock(m, 'p0');
  check('doubt: none in a game with no tickets', [m.phase, m.cur.result.right], ['reveal', false]);

  m = setup();
  m.players.forEach((p) => { if (p.id !== 'p0') p.tickets = 0; });
  G.pick(m, 'p0', 2);
  G.lock(m, 'p0');
  check('doubt: none when no one has a ticket', m.phase, 'reveal');

  m = setup();
  G.player(m, 'p1').tickets = 0;
  G.setOnline(m, 'p2', false);
  G.pick(m, 'p0', 1);
  G.lock(m, 'p0');
  check('doubt: a phone out of contact may, but is not waited for', [G.doubters(m).map((p) => p.id), G.awaited(m).map((p) => p.id)], [['p2', 'p3'], ['p3']]);
  G.pass(m, 'p3');
  check('doubt: the answer comes when those in contact have had their say', m.phase, 'reveal');

  m = setup();
  G.pick(m, 'p0', 1);
  G.lock(m, 'p0');
  G.pass(m, 'p1');
  G.pass(m, 'p2');
  G.leave(m, 'p3');
  check('doubt: the one waited for loses contact', [m.phase, G.player(m, 'p3').online], ['reveal', false]);

  // a line of one film has two places: one for the player on turn, one for a doubter
  m = table(['Anna', 'Bo', 'Cecilia'], { lines: [[1980], [1975], [1960]], rest: [1990, 1970] });
  G.pick(m, 'p0', 0);
  G.lock(m, 'p0');
  check('doubt: the only other place', G.freeSlots(m), [1]);
  G.doubt(m, 'p2', 1);
  check('doubt: with no place left the answer comes', [m.phase, m.cur.result.taker, years(m, 2)], ['reveal', 'p2', [1960, 1990]]);
}

/* ── Rounds and the end ──────────────────────────────────────────────── */

{
  const m = table(['Anna', 'Bo', 'Cecilia'], { settings: { goal: 5, tickets: 0 }, lines: [[1970, 1975, 1980, 1985], [1980], [1980]], rest: [1990, 1991, 1992, 1993, 1994, 1995] });
  check('rounds: no next before the answer', G.next(m), false);
  G.pick(m, 'p0', 4);
  G.lock(m, 'p0');
  check('end: a full line', G.player(m, 'p0').line.length, 5);
  G.next(m);
  check('end: but the round is played to its end', [m.phase, m.round, m.cur.who], ['watch', 1, 'p1']);
  G.pick(m, 'p1', 1);
  G.lock(m, 'p1');
  G.next(m);
  check('rounds: the turn goes round', m.cur.who, 'p2');
  G.pick(m, 'p2', 0);
  G.lock(m, 'p2');
  check('end: not over until someone goes on', m.phase, 'reveal');
  G.next(m);
  check('end: the round is over, and the game', [m.phase, m.winners, m.cur], ['over', ['p0'], null]);
  check('end: nothing more happens', [G.next(m), G.pick(m, 'p0', 0), G.end(m)], [false, false, false]);

  const two = table(['Anna', 'Bo'], { settings: { goal: 5, tickets: 0 }, lines: [[1970, 1975, 1980, 1985], [1971, 1976, 1981, 1986]], rest: [1990, 1991, 1992] });
  G.pick(two, 'p0', 4);
  G.lock(two, 'p0');
  G.next(two);
  G.pick(two, 'p1', 4);
  G.lock(two, 'p1');
  G.next(two);
  check('end: two full lines share the win', [two.phase, two.winners], ['over', ['p0', 'p1']]);

  const longer = table(['Anna', 'Bo'], { settings: { goal: 5 }, lines: [[1970, 1975, 1980, 1985], [1971, 1976, 1981, 1986]], rest: [1990, 1972] });
  G.pick(longer, 'p0', 4);
  G.lock(longer, 'p0');
  G.pass(longer, 'p1');
  G.next(longer);
  // Bo places wrong; Anna doubts right and has six
  G.pick(longer, 'p1', 4);
  G.lock(longer, 'p1');
  G.doubt(longer, 'p0', 1);
  G.next(longer);
  check('end: the longest line wins', [longer.phase, longer.winners, longer.players.map((p) => p.line.length)], ['over', ['p0'], [6, 4]]);

  const on = table(['Anna', 'Bo'], { settings: { goal: 5, tickets: 0 }, rest: [1990, 1970, 1991] });
  G.pick(on, 'p0', 1);
  G.lock(on, 'p0');
  G.next(on);
  G.pick(on, 'p1', 0);
  G.lock(on, 'p1');
  G.next(on);
  check('rounds: with no full line, the next round', [on.phase, on.round, on.cur.who, on.shown], ['watch', 2, 'p0', 3]);

  const dry = table(['Anna', 'Bo'], { settings: { tickets: 0 }, rest: [1990] });
  G.pick(dry, 'p0', 1);
  G.lock(dry, 'p0');
  G.next(dry);
  check('end: the films run out', [dry.phase, dry.winners], ['over', ['p0']]);

  const cut = table(['Anna', 'Bo'], { lines: [[1980, 1990], [1980]] });
  check('end: ended by the host', [G.end(cut), cut.phase, cut.winners], [true, 'over', ['p0']]);
  const pool = films(new Array(40).fill(0).map((x, i) => 1950 + i));
  check('again: a new game with the same players', [G.start(cut, pool).ok, cut.phase, cut.round, cut.shown, cut.players.map((p) => p.line.length)], [true, 'watch', 1, 1, [1, 1]]);
  G.end(cut);
  G.setOnline(cut, 'p1', false);
  check('lobby: back to the waiting room, without a phone that is gone', [G.toLobby(cut), cut.phase, cut.players.map((p) => p.id), cut.players[0].line], [true, 'lobby', ['p0'], []]);
}

/* ── Players lost and taken out ──────────────────────────────────────── */

{
  let m = table(['Anna', 'Bo', 'Cecilia']);
  G.leave(m, 'p1');
  check('lost: in a game the place is kept', [m.players.length, G.player(m, 'p1').online, m.order], [3, false, ['p0', 'p1', 'p2']]);
  check('lost: and found again', [G.join(m, { id: 'p1' }).back, G.player(m, 'p1').online, G.player(m, 'p1').name], [true, true, 'Bo']);
  check('lost: no one unknown', [G.leave(m, 'zz'), G.remove(m, 'zz'), G.setOnline(m, 'zz', true)], [false, false, false]);

  m = table(['Anna', 'Bo', 'Cecilia']);
  G.remove(m, 'p0');
  check('removed: on turn, the turn passes on', [m.order, m.cur.who, m.phase, m.cur.card.y], [['p1', 'p2'], 'p1', 'watch', 1970]);

  m = table(['Anna', 'Bo', 'Cecilia']);
  G.pick(m, 'p0', 1);
  G.lock(m, 'p0');
  G.pass(m, 'p1');
  G.remove(m, 'p2');
  check('removed: the one the answer waited for', [m.phase, m.cur.result.right, m.order], ['reveal', true, ['p0', 'p1']]);
  G.next(m);
  check('removed: the turns go on without them', m.cur.who, 'p1');

  m = table(['Anna', 'Bo', 'Cecilia'], { settings: { tickets: 0 } });
  G.pick(m, 'p0', 1);
  G.lock(m, 'p0');
  G.next(m);
  G.remove(m, 'p0');
  check('removed: one whose turn is over', [m.order, m.cur.who, m.turn], [['p1', 'p2'], 'p1', 0]);

  m = table(['Anna', 'Bo', 'Cecilia'], { settings: { tickets: 0 } });
  G.pick(m, 'p0', 1);
  G.lock(m, 'p0');
  G.next(m);
  G.pick(m, 'p1', 1);
  G.lock(m, 'p1');
  G.next(m);
  G.remove(m, 'p2');
  check('removed: the last of the round, on turn: the next round', [m.cur.who, m.round, m.phase], ['p0', 2, 'watch']);

  m = table(['Anna']);
  G.remove(m, 'p0');
  check('removed: the last player', [m.phase, m.players.length], ['lobby', 0]);
}

/* ── What a phone is told ────────────────────────────────────────────── */

{
  const m = table(['Anna', 'Bo', 'Cecilia'], { lines: [[1970, 1990], [1975], [1960]], rest: [1985, 1972] });
  let a = G.view(m, 'p0');
  let b = G.view(m, 'p1');
  check('view: whose it is', [a.me.name, a.me.tickets, a.me.line.map((c) => c.y)], ['Anna', 2, [1970, 1990]]);
  check('view: the line of the player on turn', [b.cur.who, b.cur.line.map((c) => c.y), b.me.line.map((c) => c.y)], ['p0', [1970, 1990], [1975]]);
  check('view: everyone, by their counts', a.players.map((p) => [p.name, p.count, p.tickets]), [['Anna', 2, 2], ['Bo', 1, 2], ['Cecilia', 1, 2]]);
  check('view: nothing of the film before the answer', [JSON.stringify(a).includes('Deck 0'), JSON.stringify(a).includes('1985'), a.cur.result], [false, false, null]);
  check('view: the one on turn may swap, the others not', [a.cur.canSwap, b.cur.canSwap], [true, false]);
  G.pick(m, 'p0', 1);
  G.guess(m, 'p0', 1984);
  a = G.view(m, 'p0');
  b = G.view(m, 'p1');
  check('view: the place pointed at is seen by all', [a.cur.slot, b.cur.slot], [1, 1]);
  check('view: the guess at the year only by its player', [a.cur.year, b.cur.year], [1984, null]);
  check('view: later views count higher', a.n > G.view(table(['A']), 'p0').n);
  G.lock(m, 'p0');
  a = G.view(m, 'p0');
  b = G.view(m, 'p1');
  check('view: who may doubt', [a.cur.mayDoubt, b.cur.mayDoubt, b.cur.free, b.cur.waiting], [false, true, [0, 2], ['p1', 'p2']]);
  G.doubt(m, 'p1', 0);
  b = G.view(m, 'p1');
  const c = G.view(m, 'p2');
  check('view: a doubt is seen', [c.cur.doubts, c.cur.free, b.cur.mayDoubt, c.cur.mayDoubt, b.me.tickets], [[{ pid: 'p1', slot: 0 }], [2], false, true, 1]);
  G.pass(m, 'p2');
  a = G.view(m, 'p0');
  check('view: the answer', [a.phase, a.cur.result.right, a.cur.result.card, a.cur.result.at], ['reveal', true, { y: 1985, t: 'Deck 0', sv: 'Lek 0', by: '' }, 1]);
  check('view: with the film in the line', a.cur.line.map((x) => x.y), [1970, 1985, 1990]);
  check('view: the guess is out', G.view(m, 'p1').cur.year, 1984);
  check('view: who is next', a.cur.next, 'p1');
  check('view: one who is not in the game sees it too', [G.view(m, null).me, G.view(m, null).cur.who], [null, 'p0']);
  const film = a.film;
  G.next(m);
  check('view: the next film is another', G.view(m, 'p0').film, film + 1);
  G.end(m);
  check('view: the end', [G.view(m, 'p1').phase, G.view(m, 'p1').winners, G.view(m, 'p1').cur], ['over', ['p0'], null]);
}

/* ── A game of songs ─────────────────────────────────────────────────── */

{
  const m = G.createMatch({ seed: 4, settings: { what: 'music' } });
  G.join(m, { id: 'p0', name: 'Ada' });
  G.join(m, { id: 'p1', name: 'Bea' });
  const song = (i, y) => ({ id: 'yv' + i, y, t: 'Song ' + i, by: 'Singer ' + i, v: 'v' + i, d: 200, k: 20 });
  check('songs: a game of songs starts as one of films does', G.start(m, Array.from({ length: 40 }, (x, i) => song(i, 1960 + (i * 17) % 50))).ok);
  check('songs: a phone is told what kind of game it is', [G.view(m, 'p0').what, G.view(G.createMatch({ seed: 1 }), 'p0').what], ['music', 'films']);
  const on = m.cur.who;
  const other = on === 'p0' ? 'p1' : 'p0';
  const before = JSON.stringify(G.view(m, other));
  check('songs: nothing of the song before the answer', [before.includes('Singer ' + m.cur.card.id.slice(2)), before.includes('"v"')], [false, false]);
  const line = G.player(m, on).line;
  check('songs: a line says who sings', G.view(m, on).me.line.map((c) => c.by), line.map((c) => c.by));
  G.pick(m, on, m.cur.card.y >= line[0].y ? 1 : 0);
  G.lock(m, on);
  G.pass(m, other);
  const card = m.cur.card;
  check('songs: the answer says the song and who sings it', [m.phase, G.view(m, other).cur.result.card], ['reveal', { y: card.y, t: card.t, sv: '', by: card.by }]);
  check('songs: and never the video’s id', JSON.stringify(G.view(m, other)).includes(card.v), false);
}

/* ── Whole games by chance ───────────────────────────────────────────── */

{
  let games = 0;
  let over = 0;
  let wrong = '';
  let doubts = 0;
  let takes = 0;
  let swaps = 0;
  const lengths = [];
  for (let seed = 0; seed < 400 && !wrong; seed++) {
    const rand = G.rng(seed * 7919 + 1);
    const n = 1 + Math.floor(rand() * 6);
    const settings = { goal: G.GOALS[Math.floor(rand() * 3)], tickets: G.TICKETS[Math.floor(rand() * 4)] };
    const m = G.createMatch({ seed, settings });
    for (let i = 0; i < n; i++) G.join(m, { id: 'p' + i, name: 'P' + i, kind: rand() < 0.5 ? 'local' : 'phone' });
    const pool = films(new Array(260).fill(0).map(() => 1930 + Math.floor(rand() * 90)));
    if (!G.start(m, pool).ok) { wrong = 'no start'; break; }
    games++;
    let steps = 0;
    const audit = (at) => {
      if (wrong) return;
      const seen = new Set();
      for (const p of m.players) {
        if (!G.sorted(p.line)) wrong = `seed ${seed}: a line out of order ${at}`;
        if (p.tickets < 0 || p.tickets > G.MAX_TICKETS) wrong = `seed ${seed}: ${p.tickets} tickets ${at}`;
        for (const c of p.line) {
          if (seen.has(c.id)) wrong = `seed ${seed}: a film twice ${at}`;
          seen.add(c.id);
        }
      }
      for (const c of m.deck) if (seen.has(c.id)) wrong = `seed ${seed}: a film both drawn and in the deck ${at}`;
      if (m.cur && m.cur.card && !m.cur.result && seen.has(m.cur.card.id)) wrong = `seed ${seed}: the film on show is in a line ${at}`;
    };
    while (m.phase !== 'over' && steps++ < 5000 && !wrong) {
      const c = m.cur;
      if (m.phase === 'watch') {
        const p = G.player(m, c.who);
        if (rand() < 0.08 && G.swap(m, c.who).ok) { swaps++; audit('after a swap'); continue; }
        // a player who knows the year six times in ten
        const slot = rand() < 0.6 ? G.place(p.line, c.card.y) : Math.floor(rand() * (p.line.length + 1));
        if (rand() < 0.3) G.guess(m, c.who, rand() < 0.5 ? c.card.y : c.card.y + 1);
        if (!G.pick(m, c.who, slot) || !G.lock(m, c.who)) { wrong = `seed ${seed}: a turn refused`; break; }
      } else if (m.phase === 'doubt') {
        const who = G.awaited(m)[0];
        if (!who || rand() < 0.15) G.reveal(m);
        else if (rand() < 0.5) {
          const free = G.freeSlots(m);
          if (G.doubt(m, who.id, free[Math.floor(rand() * free.length)]).ok) doubts++;
        } else G.pass(m, who.id);
      } else if (m.phase === 'reveal') {
        if (c.result.taker) takes++;
        const before = m.round;
        G.next(m);
        if (m.phase === 'watch' && m.round === before && m.turn === 0) wrong = `seed ${seed}: a round that did not count`;
      }
      audit(`in ${m.phase}`);
    }
    if (m.phase === 'over') {
      over++;
      const best = Math.max(...m.players.map((p) => p.line.length));
      if (best < m.settings.goal && m.deck.length) wrong = `seed ${seed}: over with no full line`;
      if (m.winners.some((id) => G.player(m, id).line.length !== best) || !m.winners.length) wrong = `seed ${seed}: a winner without the longest line`;
      if (m.turn !== 0) wrong = `seed ${seed}: over in the middle of a round`;
      lengths.push(m.shown);
    }
  }
  check('games by chance: none broke a rule', wrong, '');
  check('games by chance: all 400 ended', [games, over], [400, 400]);
  check('games by chance: they doubted, took films and swapped', doubts > 300 && takes > 40 && swaps > 100);
  check('games by chance: none ran out of films', Math.max(...lengths) < 250);
}

/* ── The films ───────────────────────────────────────────────────────── */

{
  const all = D.all();
  check('deck: many films', all.length > 1500);
  const bad = all.filter((c) => !(Number.isInteger(c.y) && c.y >= 1895 && c.y <= 2030 && typeof c.t === 'string' && c.t.trim() === c.t && c.t
    && typeof c.sv === 'string' && Number.isInteger(c.d) && c.d >= 20 && c.d <= 300 && typeof c.h === 'boolean'
    && Number.isInteger(c.k) && c.k >= 20 && /^(i\d+(\.m4v)?|c\S+\.webm)$/.test(c.id)));
  check('deck: every row is whole', bad.slice(0, 5), []);
  check('deck: no trailer twice', new Set(all.map((c) => c.id)).size, all.length);
  const twice = new Map();
  for (const c of all) twice.set(c.t + '|' + c.y, (twice.get(c.t + '|' + c.y) || 0) + 1);
  check('deck: no film twice', [...twice].filter((x) => x[1] > 1).slice(0, 5), []);
  check('deck: a Swedish title only where it differs', all.filter((c) => c.sv && c.sv === c.t).length, 0);
  check('deck: in the order of the years', all.every((c, i) => !i || all[i - 1].y <= c.y));
  check('deck: where an Archive trailer is', D.url({ id: 'i2797' }), 'https://archive.org/download/turner_video_2797/2797.mp4');
  check('deck: and its lighter file', D.url({ id: 'i102249.m4v' }), 'https://archive.org/download/turner_video_102249/102249.m4v');
  check('deck: where a Commons trailer is', D.url({ id: 'ctranscoded/a/ab/A film (1950) - trailer.webm/A film (1950) - trailer.webm.480p.vp9.webm' }),
    'https://upload.wikimedia.org/wikipedia/commons/transcoded/a/ab/A%20film%20(1950)%20-%20trailer.webm/A%20film%20(1950)%20-%20trailer.webm.480p.vp9.webm');
  check('deck: a name with a question mark in it is written as an address', D.url({ id: 'c5/50/Who?_(1962).webm' }),
    'https://upload.wikimedia.org/wikipedia/commons/5/50/Who%3F_(1962).webm');
  check('deck: every address is https, at one of the two', all.every((c) => /^https:\/\/(archive\.org\/download\/turner_video_\d+\/\d+\.(mp4|m4v)|upload\.wikimedia\.org\/wikipedia\/commons\/[^\s?#]+\.webm)$/.test(D.url(c))));

  const known = D.pool(G.DEFAULTS);
  const more = D.pool(Object.assign({}, G.DEFAULTS, { pool: 'all' }));
  check('deck: the best known are fewer, and enough', known.length >= 400 && known.length < more.length && more.length === all.length);
  check('deck: the best known are those with many Wikipedias', known.every((c) => c.k >= D.KNOWN) && more.some((c) => c.k < D.KNOWN));
  check('deck: count says how many', D.count(G.DEFAULTS), known.length);
  for (const from of G.FROMS.filter(Boolean)) {
    const p = D.pool(Object.assign({}, G.DEFAULTS, { pool: 'all', from }));
    check(`deck: from ${from} on`, p.length > 100 && p.length < more.length && p.every((c) => c.y >= from));
  }
  const calm = D.pool(Object.assign({}, G.DEFAULTS, { pool: 'all', horror: false }));
  check('deck: without horror', calm.length < more.length && calm.length > more.length / 2 && calm.every((c) => !c.h));
  check('deck: every setting offered leaves enough films for ten players',
    G.FROMS.every((from) => [true, false].every((horror) => ['known', 'all'].every((pool) => D.count({ pool, from, horror }) >= 150))));

  const rand = G.rng(5);
  const game = D.draw(G.DEFAULTS, new Set(), rand, 400);
  check('draw: as many as asked for, none twice', [game.length, new Set(game.map((c) => c.id)).size], [400, 400]);
  check('draw: of the films the settings allow', game.every((c) => c.k >= D.KNOWN));
  const seen = new Set(game.map((c) => c.id));
  const next = D.draw(G.DEFAULTS, seen, rand, 200);
  check('draw: not those shown lately', next.some((c) => seen.has(c.id)), false);
  const most = new Set(known.slice(40).map((c) => c.id));
  check('draw: unless too few are left', D.draw(G.DEFAULTS, most, rand, 100).length, 100);
  check('draw: another draw, other films', D.draw(G.DEFAULTS, new Set(), G.rng(6), 60).map((c) => c.id).join() !== D.draw(G.DEFAULTS, new Set(), G.rng(7), 60).map((c) => c.id).join());
  // the decades with few films come more often than their share
  const share = (list, lo, hi) => list.filter((c) => c.y >= lo && c.y < hi).length / list.length;
  let old = 0;
  let late = 0;
  for (let s = 0; s < 40; s++) {
    const g = D.draw(Object.assign({}, G.DEFAULTS, { pool: 'all' }), new Set(), G.rng(100 + s), 120);
    old += share(g, 1900, 1970) / 40;
    late += share(g, 2000, 2030) / 40;
  }
  check('draw: old films more often than their share of the deck', old > share(more, 1900, 1970) * 1.3);
  check('draw: recent ones less often', late < share(more, 2000, 2030) * 0.9);
  const m = G.createMatch({ seed: 11 });
  for (let i = 0; i < 10; i++) G.join(m, { id: 'p' + i, name: 'P' + i });
  check('draw: a game of ten starts on a draw', G.start(m, D.draw(G.DEFAULTS, new Set(), G.rng(8), 400)).ok);
}

/* ── The songs ───────────────────────────────────────────────────────── */

{
  const all = MU.all();
  check('songs: many songs', all.length > 1000);
  const bad = all.filter((c) => !(Number.isInteger(c.y) && c.y >= 1950 && c.y <= 2030 && typeof c.t === 'string' && c.t.trim() === c.t && c.t
    && typeof c.by === 'string' && c.by.trim() === c.by && c.by && /^[A-Za-z0-9_-]{11}$/.test(c.v) && c.id === 'y' + c.v
    && Number.isInteger(c.d) && c.d >= 100 && c.d <= 900 && Number.isInteger(c.k) && c.k >= 8));
  check('songs: every row is whole', bad.slice(0, 5), []);
  check('songs: no video twice', new Set(all.map((c) => c.v)).size, all.length);
  check('songs: no id of a song is one of a film', D.all().some((c) => c.id[0] === 'y'), false);
  check('songs: in the order of the years', all.every((c, i) => !i || all[i - 1].y <= c.y));
  check('songs: a film has no performer and no video, a song no Swedish title', [D.all().some((c) => 'by' in c || 'v' in c), all.some((c) => 'sv' in c)], [false, false]);

  const music = Object.assign({}, G.DEFAULTS, { what: 'music' });
  const known = MU.pool(music);
  const more = MU.pool(Object.assign({}, music, { pool: 'all' }));
  check('songs: the best known are fewer, and enough', known.length >= 400 && known.length < more.length && more.length === all.length);
  check('songs: the best known are those with many Wikipedias', known.every((c) => c.k >= MU.KNOWN) && more.some((c) => c.k < MU.KNOWN));
  check('songs: count says how many', MU.count(music), known.length);
  for (const from of G.FROMS.filter(Boolean)) {
    const p = MU.pool(Object.assign({}, music, { pool: 'all', from }));
    check(`songs: from ${from} on`, p.length > 100 && p.length <= more.length && p.every((c) => c.y >= from));
  }
  check('songs: horror is no matter', MU.count(Object.assign({}, music, { horror: false })), known.length);
  check('songs: every setting offered leaves enough songs for ten players',
    G.FROMS.every((from) => ['known', 'all'].every((pool) => MU.count({ pool, from }) >= 150)));

  const rand = G.rng(5);
  const game = MU.draw(music, new Set(), rand, 400);
  check('songs: a draw is as many as asked for, none twice', [game.length, new Set(game.map((c) => c.id)).size], [400, 400]);
  const seen = new Set(game.map((c) => c.id));
  check('songs: not those played lately', MU.draw(music, seen, rand, 200).some((c) => seen.has(c.id)), false);
  const share = (list, lo, hi) => list.filter((c) => c.y >= lo && c.y < hi).length / list.length;
  let old = 0;
  for (let s = 0; s < 40; s++) old += share(MU.draw(Object.assign({}, music, { pool: 'all' }), new Set(), G.rng(100 + s), 120), 1900, 1990) / 40;
  check('songs: old songs more often than their share of the list', old > share(more, 1900, 1990) * 1.2);
  const m = G.createMatch({ seed: 12, settings: music });
  for (let i = 0; i < 10; i++) G.join(m, { id: 'p' + i, name: 'P' + i });
  check('songs: a game of ten starts on a draw', G.start(m, MU.draw(music, new Set(), G.rng(8), 400)).ok);
}

console.log(`${checks - failures.length} of ${checks} checks passed`);
if (failures.length) process.exitCode = 1;

#!/usr/bin/env node
/* The rules of Premiär (premiar/js/premiar-game.js) and its films
   (premiar/js/premiar-deck.js), without a browser.

     node premiar/tests/test-game.js

   The rules: the waiting room, two players of one name, the start, where a
   film fits in a line, a turn (pointing, the year, another trailer, half
   of the places struck out, placing), the doubts (who may, which places,
   what they cost, who gets the film), the rounds and the end, the two
   other ways to play (everyone at once, and one line for a team), a time
   to place, a film passed over or put off, one that does not count,
   players lost, taken out, come late and going on at the big screen, the
   list of what was shown, a match kept as data and taken up again, what a
   phone is told, and about how long a game takes (against games played by
   players who miss a year by seven, mostly). Then 900 whole games played
   by chance, 300 in each way, every one checked at every step: every line
   in the order of its years, no film in two places, tickets within their
   bounds, and the match the same after it has been packed and unpacked.
   The films: every row of the deck is whole, no trailer is there twice,
   the settings choose what they say, a game's films are drawn as the page
   says, and the code around the list is the builder's. Exit status 0 when
   every check passes. */
'use strict';

const fs = require('fs');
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

// What is said no to: why, and what came back if it was no refusal.
const no = (r) => (r.ok === false ? r.why : r);

// Films with years of our choosing: the last of the list is drawn first.
function films(years) {
  return years.map((y, i) => ({ id: 'f' + i, y, t: 'Film ' + i, sv: '' }));
}

// A match in which the deck comes out in a known order: start() shuffles
// it, so it is put right after the start, and the film on show is dealt
// anew. lines: each player's films (a team's: the first of them); rest: the
// films to come, the first of them first.
function table(names, opts) {
  const o = opts || {};
  const m = G.createMatch({ seed: o.seed == null ? 7 : o.seed, settings: o.settings });
  names.forEach((n, i) => G.join(m, { id: 'p' + i, name: n, kind: o.kinds ? o.kinds[i] : 'phone' }));
  const r = G.start(m, films(new Array(Math.max(40, names.length * 4)).fill(0).map((x, i) => 1950 + i)));
  if (!r.ok) throw new Error('no start: ' + r.why);
  m.order = names.map((n, i) => 'p' + i);
  m.turn = 0;
  const first = (o.lines || names.map(() => [1980])).map((a, i) => a.map((y, k) => ({ id: `s${i}_${k}`, y, t: `Start ${i}.${k}`, sv: '' })));
  if (m.team) m.team.line = first[0];
  else m.players.forEach((p, i) => { p.line = first[i]; });
  const rest = (o.rest || [1990, 1970, 2000, 1960, 1985, 1975, 1995, 1965, 2005, 1955]).map((y, i) => ({ id: 'd' + i, y, t: 'Deck ' + i, sv: 'Lek ' + i }));
  m.deck = rest.reverse();
  m.cur.before = null;
  G.skip(m);
  return m;
}

const years = (m, i) => G.player(m, 'p' + i).line.map((c) => c.y);
const teamYears = (m) => m.team.line.map((c) => c.y);
// What a player has in hand, in short: where they point, whether placed, and the answer.
const mine = (m, i) => { const h = G.hand(m, 'p' + i); return h && [h.slot, h.locked, h.result && h.result.right]; };

/* ── Settings ────────────────────────────────────────────────────────── */

check('settings: the defaults', G.cleanSettings(null), G.DEFAULTS);
check('settings: a goal that is offered is kept', G.cleanSettings({ goal: 5 }).goal, 5);
check('settings: one that is not is not', G.cleanSettings({ goal: 6 }).goal, 10);
check('settings: no tickets is a choice', G.cleanSettings({ tickets: 0 }).tickets, 0);
check('settings: nonsense leaves the defaults', G.cleanSettings({ way: 'x', tickets: 'x', misses: 2, pool: 'none', own: true, from: 1975, to: 1980, horror: 'no', clip: 7, placeSec: 1, doubtSec: 1, more: 1 }), G.DEFAULTS);
{
  const all = { what: 'music', way: 'all', goal: 15, tickets: 3, misses: 5, pool: 'all', own: 'mix', from: 1980, to: 1999, horror: false, clip: 0, placeSec: 30, doubtSec: 20 };
  check('settings: every choice is taken', G.cleanSettings(all), all);
  const offered = { what: G.WHATS, way: G.WAYS, goal: G.GOALS, tickets: G.TICKETS, misses: G.MISSES, pool: G.POOLS, own: G.OWNS, from: G.FROMS, to: G.TOS, horror: [true, false], clip: G.CLIPS, placeSec: G.PLACE_SECS, doubtSec: G.DOUBT_SECS };
  check('settings: each has its offers', Object.keys(offered), Object.keys(G.DEFAULTS));
  for (const [key, list] of Object.entries(offered)) {
    check(`settings: ${key}, everything offered is kept`, list.map((x) => G.cleanSettings({ [key]: x })[key]), list);
    check(`settings: ${key}, the default is one of the offers`, list.includes(G.DEFAULTS[key]));
  }
}
check('settings: one decade', [G.cleanSettings({ from: 1980, to: 1989 })].map((s) => [s.from, s.to]), [[1980, 1989]]);
check('settings: years the wrong way round leave the end open', [G.cleanSettings({ from: 1990, to: 1989 })].map((s) => [s.from, s.to]), [[1990, 0]]);
check('settings: every decade can be asked for by itself', G.FROMS.slice(1, -1).every((y) => G.TOS.includes(y + 9)));
check('settings: the fewest films to start with', [G.least('turns', 4), G.least('all', 4), G.least('team', 4), G.least('team', 1)], [16, 7, 4, 4]);
check('settings: and those it takes to play to the end', [G.plenty(G.cleanSettings({ goal: 5 }), 4), G.plenty(G.cleanSettings({ goal: 5, way: 'all' }), 4), G.plenty(G.cleanSettings({ way: 'team', misses: 1 }), 4)], [36, 12, 9]);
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
  check('lobby: but no start while one has no name', no(G.start(m, films(new Array(60).fill(1990)))), 'unnamed');
  G.leave(m, 'c');
  check('lobby: a phone lost in the waiting room is gone', m.players.map((p) => p.id), ['a', 'b']);
  check('lobby: too few films', no(G.start(m, films([1990, 1991, 1992]))), 'few films');
  for (let i = 0; i < 8; i++) G.join(m, { id: 'x' + i, name: 'X' + i });
  check('lobby: ten players at most', [m.players.length, no(G.join(m, { id: 'late', name: 'L' }))], [10, 'full']);
  check('lobby: ten colours for ten players', new Set(m.players.map((p) => p.color)).size, 10);
  G.leave(m, 'b');
  G.join(m, { id: 'n', name: 'N' });
  check('lobby: and one who comes when another has gone has the colour that is free', new Set(m.players.map((p) => p.color)).size, 10);
  check('lobby: the settings change there', [G.setSettings(m, { goal: 7 }), m.settings.goal], [true, 7]);
  const empty = G.createMatch({ seed: 2 });
  check('lobby: no start with no one', no(G.start(empty, films(new Array(60).fill(1990)))), 'no players');
}

/* ── Two of one name ─────────────────────────────────────────────────── */

{
  const m = G.createMatch({ seed: 1 });
  const as = (id, name, kind = 'phone') => G.join(m, { id, name, kind }).player.name;
  check('names: the second of a name gets a number, in whatever letters it is written', [as('a', 'Anna'), as('b', 'anna'), as('c', 'ANNA', 'local'), as('d', 'Annas')], ['Anna', 'anna 2', 'ANNA 3', 'Annas']);
  check('names: one who comes back keeps their own, a phone that says its player\'s name without the number too', [as('b', 'anna'), as('b', 'anna 2'), as('a', 'Anna'), as('a', '')], ['anna 2', 'anna 2', 'Anna', 'Anna']);
  check('names: a number that is free is used again', [G.leave(m, 'b'), as('e', 'Anna')], [true, 'Anna 2']);
  check('names: one who takes another\'s name later', [G.rename(m, 'd', ' anna '), G.player(m, 'd').name], [true, 'anna 4']);
  check('names: and one who only writes their own in another way', [G.rename(m, 'a', 'ANNA'), G.player(m, 'a').name], [true, 'ANNA']);
  const long = 'Maximiliana-Elisabeth af Trolle-Wachtmeister';
  const [one, two] = [as('f', long), as('g', long)];
  check('names: a long name makes room for its number', [one.length, two.length, two.endsWith(' 2'), one.startsWith(two.slice(0, -2))], [G.NAME_MAX, G.NAME_MAX, true, true]);
  check('names: those who have not said a name are not of one name', [as('h', ''), as('i', '')], ['', '']);
  // a face is two or more of a text's units, and half of one is no sign at all
  const faces = '😀'.repeat(G.NAME_MAX);
  const face = G.cleanName('a' + faces);
  check('names: no sign is cut in two', [face.length <= G.NAME_MAX, face], [true, 'a' + '😀'.repeat(Math.floor((G.NAME_MAX - 1) / 2))]);
}

/* ── A phone's player goes on at the big screen ──────────────────────── */

{
  const m = table(['Ada', 'Bo', 'Cy'], { lines: [[1980, 1990], [1970], [1960]], kinds: ['phone', 'phone', 'local'], rest: [1985, 1950, 1951, 1952] });
  G.leave(m, 'p0');
  check('kind: a phone lost', [G.player(m, 'p0').online, G.player(m, 'p0').kind], [false, 'phone']);
  check('kind: its player goes on at the big screen', [G.setKind(m, 'p0', 'local'), G.player(m, 'p0').online, G.player(m, 'p0').kind, years(m, 0), m.cur.who], [true, true, 'local', [1980, 1990], 'p0']);
  check('kind: and is there already', G.setKind(m, 'p0', 'local'), false);
  check('kind: it is told so', G.view(m, 'p1').players.find((p) => p.id === 'p0').kind, 'local');
  const k = G.unpack(JSON.parse(JSON.stringify(G.pack(m, (c) => c.id))), (id) => [...m.deck, m.cur.card, ...m.players.flatMap((p) => p.line)].find((c) => c.id === id));
  check('kind: a match taken up again knows it', [k.players[0].kind, k.players[0].phone], ['local', true]);
  check('kind: they can place their film', [G.pick(m, 'p0', 1), G.lock(m, 'p0')], [true, true]);
  check('kind: the phone is back, and is theirs again', [G.join(m, { id: 'p0', name: 'Ada', kind: 'phone' }).back, G.player(m, 'p0').kind, m.players.length], [true, 'phone', 3]);
  check('kind: one who has played at the screen all along has no phone to go to', [G.setKind(m, 'p2', 'phone'), G.player(m, 'p2').kind], [false, 'local']);
  check('kind: one who came by phone has', [G.setKind(m, 'p1', 'local'), G.setKind(m, 'p1', 'phone'), G.player(m, 'p1').kind], [true, true, 'phone']);
  check('kind: nobody', G.setKind(m, 'nobody', 'local'), false);
}

/* ── The start ───────────────────────────────────────────────────────── */

{
  const m = G.createMatch({ seed: 3, settings: { tickets: 3 } });
  ['a', 'b', 'c', 'd'].forEach((id) => G.join(m, { id, name: id.toUpperCase() }));
  const pool = films(new Array(50).fill(0).map((x, i) => 1960 + i));
  pool.push({ id: 'f0', y: 2020, t: 'a second film with an id in use' }, { id: 'bad', t: 'no year' }, { y: 1990, t: 'no id' }, null);
  check('start: it starts', G.start(m, pool).ok);
  check('start: a film is on show', [m.phase, m.round, m.shown, !!m.cur.card], ['watch', 1, 1, true]);
  check('start: every player has one film', m.players.map((p) => p.line.length), [1, 1, 1, 1]);
  check('start: and the tickets set', m.players.map((p) => p.tickets), [3, 3, 3, 3]);
  check('start: the order holds every player once', m.order.slice().sort(), ['a', 'b', 'c', 'd']);
  check('start: the first in the order is on turn', m.cur.who, m.order[0]);
  check('start: a film with no year or no id, and a second with one id, are left out', m.deck.length, 50 - 4 - 1);
  check('start: no setting changes after it', [G.setSettings(m, { goal: 5 }), m.settings.goal], [false, 10]);
  check('start: one who is in comes back', G.join(m, { id: 'b', name: 'B' }).back, true);
  check('start: not twice', no(G.start(m, pool)), 'going');
  const among = (n) => {
    const x = G.createMatch({ seed: 5 });
    ['a', 'b'].forEach((id) => G.join(x, { id, name: id }));
    return G.start(x, films(new Array(n).fill(1990))).ok;
  };
  check('start: with the fewest films there may be, not with one fewer', [among(G.least('turns', 2)), among(G.least('turns', 2) - 1)], [true, false]);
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

// The film to begin with, whose trailer the page has at hand.
for (const way of G.WAYS) {
  const got = [];
  for (let seed = 0; seed < 60; seed++) {
    const m = G.createMatch({ seed, settings: { way } });
    for (let i = 0; i < 4; i++) G.join(m, { id: 'p' + i, name: 'P' + i });
    const pool = films(new Array(40).fill(0).map((x, i) => 1950 + i));
    G.start(m, pool, 'f' + (seed % 40));
    const ids = [...m.deck, m.cur.card, ...(m.team ? m.team.line : []), ...m.players.flatMap((p) => p.line)].map((c) => c.id);
    got.push(m.cur.card.id === 'f' + (seed % 40) && ids.length === 40 && new Set(ids).size === 40);
  }
  check(`start (${way}): it begins with the film asked for, which is nowhere else`, got.every(Boolean));
}
{
  const m = G.createMatch({ seed: 3 });
  G.join(m, { id: 'a', name: 'Ada' });
  check('start: a film to begin with that is not among them is no matter', [G.start(m, films([1950, 1960, 1970, 1980]), 'none').ok, m.deck.length], [true, 2]);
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
  const room = G.createMatch({ seed: 1 });
  G.join(room, { id: 'p0', name: 'Anna' });
  check('turn: in the waiting room there is nothing to place, nor to doubt', [G.hand(room, 'p0'), G.places(room, 'p0'), G.pick(room, 'p0', 0), G.lock(room, 'p0'), G.freeSlots(room), G.atScreen(room)], [null, [], false, false, [], null]);
  const two = table(['Anna', 'Bo']);
  check('turn: nor for one who is not on turn', [G.hand(two, 'p1'), G.places(two, 'p1'), G.pick(two, 'p1', 0)], [null, [], false]);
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
  check('year: from 1880 to 2100', [1880, 2100, 1879, 2101].map((y) => G.guess(m, 'p0', y)), [true, true, false, false]);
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
  check('swap: not by one who is not on turn', no(G.swap(m, 'p1')), 'not now');
  const r = G.swap(m, 'p0');
  check('swap: another film for a ticket', [r.ok, m.cur.card.y, G.player(m, 'p0').tickets, m.cur.swaps], [true, 1970, 1, 1]);
  check('swap: the place and the year are for the new film', [m.cur.slot, m.cur.year], [null, null]);
  check('swap: it is another film to the phones', m.film, film + 1);
  check('swap: it counts as shown', m.shown, 2);
  G.swap(m, 'p0');
  check('swap: and again while tickets last', [m.cur.card.y, G.player(m, 'p0').tickets], [1985, 0]);
  check('swap: none left', no(G.swap(m, 'p0')), 'no ticket');
  const last = table(['Anna'], { rest: [1990] });
  check('swap: no film left to swap for', no(G.swap(last, 'p0')), 'no films');
  check('skip: nor to show in its place', [G.skip(last), last.cur.card.y], [false, 1990]);
  const s = table(['Anna', 'Bo'], { rest: [1990, 1970, 1985] });
  const before = [s.film, s.shown];
  check('skip: another film at no cost', [G.skip(s), s.cur.card.y, G.player(s, 'p0').tickets], [true, 1970, 2]);
  check('skip: another film to the phones, but not one more shown', [s.film, s.shown], [before[0] + 1, before[1]]);
  G.pick(s, 'p0', 0);
  G.lock(s, 'p0');
  check('skip: not once the film is placed', G.skip(s), false);
  check('discard: a film taken out of the deck before it is drawn', [G.upNext(s).y, G.discard(s, G.upNext(s).id), G.upNext(s), G.discard(s, 'nope')], [1985, true, null, false]);
}

/* ── A film passed over, or put off ──────────────────────────────────── */

{
  const m = table(['Ada', 'Bo'], { lines: [[1980, 1984, 1988, 1992], [1970]], settings: { tickets: 2 }, rest: [1990, 1960, 2000, 1950] });
  G.halve(m, 'p0');
  G.pick(m, 'p0', G.places(m, 'p0')[0]);
  G.guess(m, 'p0', 1991);
  check('passed over: before, a ticket spent', [m.cur.card.y, G.player(m, 'p0').tickets, m.shown], [1990, 1, 1]);
  check('passed over: another film, for the same player', [G.skip(m, true), m.cur.card.y, m.cur.who, m.film], [true, 1960, 'p0', m.film]);
  check('passed over: what was done with it is undone', [m.cur.slot, m.cur.year, m.cur.out, G.player(m, 'p0').tickets, years(m, 0)], [null, null, [], 2, [1980, 1984, 1988, 1992]]);
  check('passed over: it was shown, and stands in the list with no answer', [m.shown, m.log.map((e) => [e.card.y, e.who, e.got, e.away])], [2, [[1990, 'p0', [], true]]]);
  check('not to be had: another, and that one was never shown', [G.skip(m), m.cur.card.y, m.shown, m.log.length], [true, 2000, 2, 1]);
  G.pick(m, 'p0', 4);
  G.lock(m, 'p0');
  check('passed over: not once it is placed', [G.skip(m, true), m.cur.card.y], [false, 2000]);
}
{
  const m = table(['Ada', 'Bo'], { settings: { way: 'all' }, rest: [1990, 1960, 2000] });
  G.pick(m, 'p0', 0);
  G.lock(m, 'p0');
  check('passed over (all): also when somebody has placed it, and their answer goes with it', [mine(m, 0), G.skip(m, true), m.cur.card.y, mine(m, 0), years(m, 0), m.log.map((e) => [e.card.y, e.got, e.away])], [[0, true, null], true, 1960, [null, false, null], [1980], [[1990, [], true]]]);
}
{
  const m = table(['Ada'], { rest: [1990, 1960, 2000, 1950] });
  check('put off: the next film', G.upNext(m).id, 'd1');
  check('put off: to the bottom of the deck', [G.later(m, 'd1'), m.deck.map((c) => c.id)], [true, ['d1', 'd3', 'd2']]);
  check('put off: one that is not in the deck', [G.later(m, 'd0'), G.later(m, 'x'), m.deck.length], [false, false, 3]);
  G.later(m, 'd2');
  G.later(m, 'd3');
  check('put off: all of them, and the first is next again', m.deck.map((c) => c.id), ['d3', 'd2', 'd1']);
}

/* ── Half of the places ──────────────────────────────────────────────── */

{
  const long = { lines: [[1960, 1970, 1980, 1990, 2000], [1980]], rest: [1985, 1972, 1991, 1965] };
  let m = table(['Anna', 'Bo'], long);
  check('halve: not by one who is not on turn', no(G.halve(m, 'p1')), 'not now');
  check('halve: half of the places go, for a ticket', [G.halve(m, 'p0').ok, G.hand(m, 'p0').out.length, G.places(m, 'p0').length, G.player(m, 'p0').tickets], [true, 3, 3, 1]);
  check('halve: the right one is not among them', G.places(m, 'p0').includes(3));
  check('halve: a place struck out cannot be pointed at', [G.pick(m, 'p0', G.hand(m, 'p0').out[0]), m.cur.slot], [false, null]);
  check('halve: once a film', [G.mayHalve(m, 'p0'), no(G.halve(m, 'p0')), G.player(m, 'p0').tickets], [false, 'not now', 1]);
  const [out] = m.cur.out;
  G.pick(m, 'p0', 3);
  G.lock(m, 'p0');
  check('halve: nor can a doubter point at one', [G.freeSlots(m), no(G.doubt(m, 'p1', out))], [G.places(m, 'p0').filter((i) => i !== 3), 'taken']);
  G.pass(m, 'p1');
  G.next(m);
  check('halve: the next film has all its places', [m.cur.out, m.cur.halved], [[], false]);

  // by chance, and never a right one: over many matches every wrong place goes at times
  const gone = new Set();
  let right = 0;
  for (let seed = 0; seed < 60; seed++) {
    m = table(['Anna', 'Bo'], Object.assign({ seed }, long));
    G.halve(m, 'p0');
    m.cur.out.forEach((i) => gone.add(i));
    if (m.cur.out.includes(3)) right++;
    if (m.cur.out.length !== 3 || m.cur.out.some((x, i) => i && m.cur.out[i - 1] >= x)) right += 100;
  }
  check('halve: by chance, and never the right place', [[...gone].sort(), right], [[0, 1, 2, 4, 5], 0]);

  m = table(['Anna', 'Bo'], long);
  G.pick(m, 'p0', 0);
  let tries = 0;
  while (tries++ < 50 && !G.hand(m, 'p0').out.includes(0)) { m = table(['Anna', 'Bo'], Object.assign({ seed: tries }, long)); G.pick(m, 'p0', 0); G.halve(m, 'p0'); }
  check('halve: a place pointed at that goes is pointed at no more', [m.cur.out.includes(0), m.cur.slot], [true, null]);
  m = table(['Anna', 'Bo'], long);
  G.pick(m, 'p0', 3);
  G.halve(m, 'p0');
  check('halve: one that stays is still pointed at', m.cur.slot, 3);

  m = table(['Anna'], { lines: [[1980]], rest: [1985, 1990] });
  check('halve: a line of two places is left whole', [G.mayHalve(m, 'p0'), no(G.halve(m, 'p0')), G.player(m, 'p0').tickets], [false, 'not now', 2]);
  m = table(['Anna'], { lines: [[1970, 1980]], rest: [1985, 1990] });
  check('halve: of three places one goes', [G.halve(m, 'p0').ok, m.cur.out.length, m.cur.out.includes(2)], [true, 1, false]);
  m = table(['Anna'], { lines: [[1980, 1980]], rest: [1980, 1990] });
  check('halve: where every place is right none goes', [G.halve(m, 'p0').ok, m.cur.out, m.cur.halved, G.halve(m, 'p0').ok], [true, [], true, false]);
  m = table(['Anna'], Object.assign({ settings: { tickets: 0 } }, long));
  check('halve: not in a game with no tickets', [G.mayHalve(m, 'p0'), G.halve(m, 'p0').ok], [false, false]);
  m = table(['Anna'], long);
  G.player(m, 'p0').tickets = 0;
  check('halve: none left', [G.mayHalve(m, 'p0'), no(G.halve(m, 'p0')), m.cur.out], [true, 'no ticket', []]);

  m = table(['Anna'], long);
  G.halve(m, 'p0');
  G.skip(m);
  check('skip: a film that did not play gives back the ticket spent on it', [G.player(m, 'p0').tickets, m.cur.out, m.cur.card.y], [2, [], 1972]);
  m = table(['Anna'], long);
  G.swap(m, 'p0');
  G.halve(m, 'p0');
  G.skip(m);
  check('skip: but not the one that brought the film', [G.player(m, 'p0').tickets, m.cur.swaps], [1, 1]);
}

/* ── A time to place ─────────────────────────────────────────────────── */

{
  let m = table(['Anna', 'Bo'], { lines: [[1970, 1990], [1980]], rest: [1985, 1972, 1991] });
  G.pick(m, 'p0', 1);
  check('time: up, a place pointed at counts as placed', [G.timeUp(m), m.phase, m.cur.locked], [true, 'doubt', true]);
  G.pass(m, 'p1');
  check('time: and may be right', [m.cur.result.right, m.cur.result.late], [true, false]);
  check('time: no time to be up after the answer', G.timeUp(m), false);
  G.next(m);
  check('time: up with no place pointed at, the film is lost', [G.timeUp(m), m.phase, m.cur.result.right, m.cur.result.late, years(m, 1), G.player(m, 'p1').stats.missed], [true, 'reveal', false, true, [1980], 1]);
  check('time: and no one doubts', m.players.map((p) => p.tickets), [2, 2]);
  check('time: where it belonged is told all the same', m.cur.result.at, 0);
  check('time: up once', [G.timeUp(m), G.player(m, 'p1').stats.missed, m.cur.locked], [false, 1, true]);
  G.next(m);
  G.guess(m, 'p0', 1991);
  G.timeUp(m);
  check('time: a year named exactly is worth its ticket', [m.cur.result.exact, m.cur.result.ticket, G.player(m, 'p0').tickets], [true, true, 3]);
  m = table(['Anna', 'Bo'], { rest: [1985, 1972] });
  G.pick(m, 'p0', 1);
  G.lock(m, 'p0');
  check('time: not while the others doubt', [G.timeUp(m), m.phase], [false, 'doubt']);
}

/* ── A film that does not count ──────────────────────────────────────── */

{
  let m = table(['Anna', 'Bo'], { lines: [[1970, 1980, 1990], [1975]], rest: [1985, 1972, 1991, 1960] });
  check('strike: not before the answer', G.strike(m), false);
  G.halve(m, 'p0');
  G.guess(m, 'p0', 1985);
  // Anna places wrong where she can, Bo doubts right
  const wrong = G.places(m, 'p0').find((i) => i !== 2);
  G.pick(m, 'p0', wrong);
  G.lock(m, 'p0');
  G.doubt(m, 'p1', 2);
  check('strike: before it, the film is Bo\'s', [m.phase, years(m, 1), m.players.map((p) => p.tickets), m.shown, m.log.length], ['reveal', [1975, 1985], [2, 1], 1, 1]);
  const film = m.film;
  check('strike: films, tickets and figures are as they were', [G.strike(m), years(m, 0), years(m, 1), m.players.map((p) => p.tickets), m.players.map((p) => p.stats)],
    [true, [1970, 1980, 1990], [1975], [2, 2], [{ placed: 0, missed: 0, taken: 0, exact: 0 }, { placed: 0, missed: 0, taken: 0, exact: 0 }]]);
  check('strike: another film for the same player', [m.phase, m.cur.who, m.cur.card.y, m.film, m.shown, m.log.length, m.cur.result], ['watch', 'p0', 1972, film + 1, 1, 0, null]);
  G.swap(m, 'p0');
  G.pick(m, 'p0', 3);
  G.lock(m, 'p0');
  G.pass(m, 'p1');
  check('strike: right this time', [years(m, 0), G.player(m, 'p0').tickets, m.cur.swaps, m.log.map((e) => [e.card.y, e.away])], [[1970, 1980, 1990, 1991], 1, 1, [[1972, true], [1991, false]]]);
  G.strike(m);
  check('strike: the film is out of the line, and the ticket for the swap still spent', [years(m, 0), G.player(m, 'p0').tickets, m.cur.swaps, m.cur.card.y, m.log.map((e) => e.card.y)], [[1970, 1980, 1990], 1, 1, 1960, [1972]]);
  G.pick(m, 'p0', 0);
  G.lock(m, 'p0');
  G.pass(m, 'p1');
  check('strike: not when there is no film to show in its place', [m.deck.length, G.strike(m), m.phase, years(m, 0)], [0, false, 'reveal', [1960, 1970, 1980, 1990]]);

  // one who came in while the film was on show keeps what they came with
  m = table(['Anna', 'Bo'], { lines: [[1970, 1980], [1975, 1976]], rest: [1985, 1972, 1991, 1960, 1961, 1962] });
  G.join(m, { id: 'p2', name: 'Cecilia' });
  const theirs = years(m, 2);
  G.pick(m, 'p0', 2);
  G.lock(m, 'p0');
  G.pass(m, 'p1');
  G.strike(m);
  check('strike: one who came in meanwhile keeps their films', [theirs, years(m, 2), G.player(m, 'p2').tickets, m.order], [[1961, 1962], [1961, 1962], 2, ['p0', 'p1', 'p2']]);
}

/* ── One who comes late ──────────────────────────────────────────────── */

{
  const m = table(['Anna', 'Bo'], { lines: [[1970, 1980, 1990], [1975, 1985]], rest: [1986, 1972, 1991, 2001, 1960, 1999, 1965] });
  G.pick(m, 'p0', 2);
  G.lock(m, 'p0');
  const deck = m.deck.length;
  const soon = G.upNext(m);
  const r = G.join(m, { id: 'p2', name: 'Cecilia' });
  check('late: in at once, last in the order', [r.ok, r.back, m.order], [true, false, ['p0', 'p1', 'p2']]);
  check('late: with as many films as the shortest line, in their order, off the deck', [years(m, 2), m.deck.length], [[1965, 1999], deck - 2]);
  check('late: and the next film is the next still', G.upNext(m) === soon);
  check('late: and the tickets everyone started with', G.player(m, 'p2').tickets, 2);
  check('late: no doubting the film that was on show when they came', [G.doubters(m).map((p) => p.id), no(G.doubt(m, 'p2', 0))], [['p1'], 'not you']);
  G.pass(m, 'p1');
  G.next(m);
  G.pick(m, 'p1', 2);
  G.lock(m, 'p1');
  check('late: but the next one', G.doubters(m).map((p) => p.id), ['p0', 'p2']);
  G.reveal(m);
  G.next(m);
  check('late: and a turn in the same round', [m.cur.who, m.round], ['p2', 1]);

  G.join(m, { id: 'p3', name: '' });
  check('late: one with no name yet is not in the game', [m.players.length, m.order.length, G.playing(m).length, G.player(m, 'p3').line], [4, 3, 3, []]);
  check('late: nor waited for, nor among the winners', [G.leaders(m).includes('p3'), G.view(m, 'p0').players.map((p) => p.in)], [false, [true, true, true, false]]);
  G.rename(m, 'p3', 'David');
  check('late: with the name they are', [m.order, G.player(m, 'p3').line.length], [['p0', 'p1', 'p2', 'p3'], 2]);
  G.rename(m, 'p3', 'Dave');
  check('late: a new name brings no new films', [m.order.length, G.player(m, 'p3').line.length, G.player(m, 'p3').name], [4, 2, 'Dave']);
  G.join(m, { id: 'p4' });
  G.leave(m, 'p4');
  check('late: one lost before they had a name is gone', m.players.map((p) => p.id), ['p0', 'p1', 'p2', 'p3']);
  G.leave(m, 'p3');
  G.join(m, { id: 'p3' });
  check('late: lost and found, no second start', [G.player(m, 'p3').line.length, m.order.length], [2, 4]);
  for (let i = 5; i < 11; i++) G.join(m, { id: 'x' + i, name: 'X' });
  check('late: ten at most then too', [m.players.length, no(G.join(m, { id: 'z', name: 'Z' }))], [10, 'full']);
  G.end(m);
  m.players = m.players.slice(0, 4);
  m.order = m.order.slice(0, 4);
  G.join(m, { id: 'p5', name: 'Eva' });
  check('late: when the game is over they wait for the next', [m.phase, m.order.includes('p5'), G.player(m, 'p5').line], ['over', false, []]);
  G.join(m, { id: 'p6', name: '' });
  check('late: which is theirs too, but not without a name', [G.start(m, films(new Array(60).fill(0).map((x, i) => 1950 + i))).ok, m.order.slice().sort(), m.players.map((p) => p.line.length)],
    [true, ['p0', 'p1', 'p2', 'p3', 'p5'], [1, 1, 1, 1, 1, 0]]);
  G.rename(m, 'p6', 'Fia');
  check('late: who gets it in the game', [m.order[5], G.player(m, 'p6').line.length], ['p6', 1]);

  // the phone's page opened again before the big screen has seen it go
  const twice = table(['Anna'], { lines: [[1970, 1980, 1990]], rest: [1986, 1972, 1960, 1950, 1940] });
  G.join(twice, { id: 'p1', name: '' });
  G.join(twice, { id: 'p1', name: 'Bo' });
  check('late: one with no name yet who comes in once more, now with one, is in the game', [twice.order, years(twice, 1).length], [['p0', 'p1'], 3]);

  // the deck nearly out: as many as there are
  const dry = table(['Anna'], { lines: [[1970, 1980, 1990]], rest: [1986, 1972] });
  G.join(dry, { id: 'p1', name: 'Bo' });
  check('late: with what the deck has left', [years(dry, 1), dry.deck.length], [[1972], 0]);
}

/* ── Everyone at once ────────────────────────────────────────────────── */

{
  const setup = (o) => table(['Anna', 'Bo', 'Cecilia'], Object.assign({ lines: [[1970, 1980, 1990], [1975], [1960, 1999]], rest: [1985, 1972, 1991, 1965, 1950, 1951] }, o, { settings: Object.assign({ way: 'all', goal: 5 }, o && o.settings) }));
  let m = setup();
  check('all: no one is on turn, everyone has the film', [m.cur.who, m.cur.picks.map((h) => h.pid)], [null, ['p0', 'p1', 'p2']]);
  check('all: everyone points in their own line', [G.pick(m, 'p0', 2), G.pick(m, 'p1', 2), G.pick(m, 'p1', 1), G.pick(m, 'p2', 1), [0, 1, 2].map((i) => mine(m, i))],
    [true, false, true, true, [[2, false, null], [1, false, null], [1, false, null]]]);
  check('all: everyone may name the year', [G.guess(m, 'p0', 1985), G.guess(m, 'p1', 1984), G.guess(m, 'zz', 1985)], [true, true, false]);
  check('all: no swap', [no(G.swap(m, 'p0')), G.player(m, 'p0').tickets], ['not now', 2]);
  check('all: placed, the others are waited for', [G.lock(m, 'p0'), m.phase, G.placed(m), G.awaited(m).map((p) => p.id)], [true, 'watch', ['p0'], ['p1', 'p2']]);
  check('all: no moving it then', [G.pick(m, 'p0', 0), G.guess(m, 'p0', 1986), G.lock(m, 'p0'), G.halve(m, 'p0').ok], [false, false, false, false]);
  check('all: half of the places for a ticket, in one\'s own line', [G.halve(m, 'p2').ok, G.hand(m, 'p2').out.length, G.player(m, 'p2').tickets, G.hand(m, 'p0').out, G.mayHalve(m, 'p1')], [true, 1, 1, [], false]);
  G.lock(m, 'p1');
  check('all: still one', [m.phase, G.awaited(m).map((p) => p.id)], ['watch', ['p2']]);
  G.pick(m, 'p2', 1);
  G.lock(m, 'p2');
  check('all: the last brings the answer', [m.phase, [0, 1, 2].map((i) => mine(m, i)[2]), m.cur.result.got], ['reveal', [true, true, true], ['p0', 'p1', 'p2']]);
  check('all: the film is in every line', [years(m, 0), years(m, 1), years(m, 2)], [[1970, 1980, 1985, 1990], [1975, 1985], [1960, 1985, 1999]]);
  check('all: the year named exactly, a ticket', [m.players.map((p) => p.tickets), m.cur.result.exact], [[3, 2, 1], ['p0']]);
  G.next(m);
  check('all: every film is a round', [m.round, m.phase, m.cur.card.y, m.cur.picks.map((h) => [h.slot, h.locked, h.out.length])], [2, 'watch', 1972, [[null, false, 0], [null, false, 0], [null, false, 0]]]);
  G.pick(m, 'p0', 1);
  G.pick(m, 'p1', 2);
  G.pick(m, 'p2', 1);
  ['p0', 'p1', 'p2'].forEach((id) => G.lock(m, id));
  check('all: right and wrong side by side', [[0, 1, 2].map((i) => mine(m, i)[2]), [0, 1, 2].map((i) => G.hand(m, 'p' + i).result.at), m.cur.result.got], [[true, false, true], [1, 0, 1], ['p0', 'p2']]);
  check('all: a full line', years(m, 0), [1970, 1972, 1980, 1985, 1990]);
  G.next(m);
  check('all: ends the game after that film', [m.phase, m.winners], ['over', ['p0']]);

  m = setup();
  G.pick(m, 'p0', 2);
  G.lock(m, 'p0');
  G.leave(m, 'p1');
  check('all: a phone out of contact is not waited for', [m.phase, G.awaited(m).map((p) => p.id)], ['watch', ['p2']]);
  G.leave(m, 'p2');
  check('all: the last one waited for loses contact', [m.phase, mine(m, 0)[2], mine(m, 1), G.player(m, 'p1').stats.missed], ['reveal', true, [null, false, null], 0]);
  m = setup();
  G.setOnline(m, 'p0', false);
  G.setOnline(m, 'p1', false);
  G.setOnline(m, 'p2', false);
  check('all: with every phone out of contact the film waits', m.phase, 'watch');
  G.join(m, { id: 'p0' });
  G.pick(m, 'p0', 2);
  G.lock(m, 'p0');
  check('all: and is answered when all who are back have placed', [m.phase, m.cur.result.got], ['reveal', ['p0']]);
  m = setup();
  G.pick(m, 'p0', 2);
  G.lock(m, 'p0');
  G.leave(m, 'p0');
  G.leave(m, 'p1');
  G.leave(m, 'p2');
  check('all: also when one of them had placed', m.phase, 'watch');
  G.remove(m, 'p1');
  G.remove(m, 'p2');
  check('all: or all who are left', [m.phase, G.placed(m)], ['watch', ['p0']]);
  G.join(m, { id: 'p0' });
  check('all: until one of them is back', [m.phase, m.cur.result.got], ['reveal', ['p0']]);

  m = setup();
  check('all: the host does not wait: not before someone has placed', G.reveal(m), false);
  G.pick(m, 'p0', 2);
  G.lock(m, 'p0');
  G.pick(m, 'p1', 0);
  check('all: but then', [G.reveal(m), m.phase, [0, 1, 2].map((i) => mine(m, i)[2])], [true, 'reveal', [true, false, false]]);
  check('all: a place pointed at counts, and with none there is no film', [G.hand(m, 'p1').result.late, G.hand(m, 'p2').result.late], [false, true]);
  check('all: no answer twice', G.reveal(m), false);
  m = setup();
  G.pick(m, 'p1', 1);
  G.setOnline(m, 'p2', false);
  check('all: the time is up', [G.timeUp(m), m.phase, [0, 1, 2].map((i) => mine(m, i))], [true, 'reveal', [[null, false, false], [1, true, true], [null, false, null]]]);
  check('all: once, and no other film then', [G.timeUp(m), G.skip(m), m.film, m.log.length], [false, false, 2, 1]);
  check('all: who was out of contact has not missed', m.players.map((p) => [p.stats.placed, p.stats.missed]), [[0, 1], [1, 0], [0, 0]]);
  G.strike(m);
  check('all: a film that does not count is no one\'s', [m.phase, m.cur.card.y, m.players.map((p) => p.line.length), m.players.map((p) => [p.stats.placed, p.stats.missed]), m.round], ['watch', 1972, [3, 1, 2], [[0, 0], [0, 0], [0, 0]], 1]);

  m = setup();
  G.pick(m, 'p0', 2);
  G.lock(m, 'p0');
  G.halve(m, 'p2');
  check('all: another film when this one does not play', [G.skip(m), m.cur.card.y, m.cur.picks.map((h) => [h.slot, h.locked, h.halved]), G.player(m, 'p2').tickets, m.shown], [true, 1972, [[null, false, false], [null, false, false], [null, false, false]], 2, 1]);

  // at the big screen one after another, another one first with each film
  m = setup({ kinds: ['local', 'phone', 'local'] });
  check('all: the first of those at the screen', G.atScreen(m), 'p0');
  G.pick(m, 'p0', 2);
  G.lock(m, 'p0');
  check('all: then the next of them', G.atScreen(m), 'p2');
  G.pick(m, 'p2', 1);
  G.lock(m, 'p2');
  check('all: then none', [G.atScreen(m), m.phase], [null, 'watch']);
  G.pick(m, 'p1', 1);
  G.lock(m, 'p1');
  check('all: nor after the answer', [G.atScreen(m), m.phase], [null, 'reveal']);
  G.next(m);
  check('all: another begins the next film', G.atScreen(m), 'p2');
  check('all: in turns no one is asked so', G.atScreen(table(['Anna'], { kinds: ['local'] })), null);

  // taken out, and come late
  m = setup();
  G.pick(m, 'p0', 2);
  G.lock(m, 'p0');
  G.pick(m, 'p1', 1);
  G.lock(m, 'p1');
  G.remove(m, 'p2');
  check('all: the one waited for is taken out', [m.phase, m.cur.picks.map((h) => h.pid), m.order], ['reveal', ['p0', 'p1'], ['p0', 'p1']]);
  m = setup();
  G.join(m, { id: 'p3', name: 'David' });
  check('all: one who comes late begins with the next film', [G.hand(m, 'p3'), G.pick(m, 'p3', 0), G.awaited(m).map((p) => p.id), G.player(m, 'p3').line.length], [null, false, ['p0', 'p1', 'p2'], 1]);
  G.pick(m, 'p0', 2);
  G.lock(m, 'p0');
  G.reveal(m);
  G.next(m);
  check('all: which is theirs too', m.cur.picks.map((h) => h.pid), ['p0', 'p1', 'p2', 'p3']);
  m = setup({ settings: { goal: 5, tickets: 0 } });
  check('all: with no tickets no years', [G.guess(m, 'p0', 1985), G.halve(m, 'p0').ok], [false, false]);
  const tie = table(['Anna', 'Bo'], { settings: { way: 'all', goal: 5 }, lines: [[1950, 1951, 1952, 1953], [1960, 1961, 1962, 1963]], rest: [1999, 2000] });
  ['p0', 'p1'].forEach((id) => { G.pick(tie, id, 4); G.lock(tie, id); });
  G.next(tie);
  check('all: two full lines share the win', [tie.phase, tie.winners], ['over', ['p0', 'p1']]);
  const dry = table(['Anna', 'Bo'], { settings: { way: 'all' }, rest: [1990] });
  ['p0', 'p1'].forEach((id) => { G.pick(dry, id, 1); G.lock(dry, id); });
  G.next(dry);
  check('all: the films run out', dry.phase, 'over');
}

/* ── One line for a team ─────────────────────────────────────────────── */

{
  const setup = (o) => table(['Anna', 'Bo', 'Cecilia'], Object.assign({ lines: [[1970, 1980, 1990]], rest: [1985, 1972, 1991, 1965, 1950, 1951] }, o, { settings: Object.assign({ way: 'team', misses: 3 }, o && o.settings) }));
  let m = setup();
  check('team: one line and one purse for all', [teamYears(m), m.team.tickets, m.team.misses, m.players.map((p) => [p.line.length, p.tickets])], [[1970, 1980, 1990], 2, 0, [[0, 0], [0, 0], [0, 0]]]);
  check('team: which is everyone\'s', [G.lineOf(m, 'p1') === m.team.line, G.purseOf(m, 'p2') === m.team], [true, true]);
  check('team: one is on turn', [m.cur.who, G.pick(m, 'p1', 0), G.pick(m, 'p0', 1)], ['p0', false, true]);
  check('team: the others point as advice', [G.tip(m, 'p1', 2), G.tip(m, 'p2', 2), G.tip(m, 'p0', 2), G.tip(m, 'zz', 2), m.cur.tips], [true, true, false, false, [{ pid: 'p1', slot: 2 }, { pid: 'p2', slot: 2 }]]);
  check('team: at another place, and at none', [G.tip(m, 'p1', 0), G.tip(m, 'p2', null), m.cur.tips], [true, true, [{ pid: 'p1', slot: 0 }]]);
  check('team: not outside the line', [G.tip(m, 'p1', 4), m.cur.tips], [false, [{ pid: 'p1', slot: 0 }]]);
  G.pick(m, 'p0', 2);
  G.guess(m, 'p0', 1985);
  check('team: placed, the answer comes at once', [G.lock(m, 'p0'), m.phase, m.cur.result.right, teamYears(m)], [true, 'reveal', true, [1970, 1980, 1985, 1990]]);
  check('team: the ticket is the team\'s, the figures the player\'s', [m.team.tickets, G.player(m, 'p0').tickets, G.player(m, 'p0').stats], [3, 0, { placed: 1, missed: 0, taken: 0, exact: 1 }]);
  check('team: no advice after it', G.tip(m, 'p1', 0), false);
  G.next(m);
  check('team: the next player', [m.cur.who, m.round, m.cur.tips], ['p1', 1, []]);
  G.pick(m, 'p1', 0);
  G.lock(m, 'p1');
  check('team: wrong, the film is gone and a miss counted', [m.cur.result.right, m.cur.result.taker, m.cur.result.at, teamYears(m).length, m.team.misses], [false, null, 1, 4, 1]);
  G.next(m);
  G.timeUp(m);
  check('team: the time up with no place is a miss', [m.cur.result.late, m.team.misses], [true, 2]);
  G.next(m);
  check('team: the round goes round', [m.cur.who, m.round], ['p0', 2]);
  G.pick(m, 'p0', 4);
  G.lock(m, 'p0');
  check('team: the last miss', [m.team.misses, m.phase], [3, 'reveal']);
  G.strike(m);
  check('team: that does not count', [m.team.misses, m.phase, m.cur.who, m.cur.card.y], [2, 'watch', 'p0', 1950]);
  G.pick(m, 'p0', 4);
  G.lock(m, 'p0');
  G.next(m);
  check('team: over with the third, with no winners', [m.phase, m.team.misses, m.winners, teamYears(m).length], ['over', 3, [], 4]);

  m = setup({ settings: { way: 'team', misses: 1 } });
  G.pick(m, 'p0', 0);
  G.lock(m, 'p0');
  G.next(m);
  check('team: one miss may be all there is', m.phase, 'over');
  m = setup({ settings: { way: 'team', goal: 5 } });
  for (const y of [1985, 1972, 1991, 1965]) {
    G.pick(m, m.cur.who, G.place(m.team.line, y));
    G.lock(m, m.cur.who);
    G.next(m);
  }
  check('team: no line is long enough to end it', [m.phase, m.team.line.length], ['watch', 7]);

  m = setup();
  G.swap(m, 'p0');
  G.halve(m, 'p0');
  check('team: swapped and halved from the team\'s tickets', [m.team.tickets, m.cur.out.length, m.cur.card.y, no(G.swap(m, 'p0'))], [0, 2, 1972, 'no ticket']);
  G.tip(m, 'p1', G.places(m, 'p0')[0]);
  check('team: no advice to a place struck out', G.tip(m, 'p2', m.cur.out[0]), false);
  let t = setup();
  let seed = 0;
  for (; seed < 50; seed++) {
    t = setup({ seed });
    G.tip(t, 'p1', 0);
    G.tip(t, 'p2', 2);
    G.halve(t, 'p0');
    if (t.cur.out.includes(0)) break;
  }
  check('team: advice to a place that is struck out goes with it', [seed < 50, t.cur.tips], [true, [{ pid: 'p2', slot: 2 }]]);

  m = setup();
  G.join(m, { id: 'p3', name: 'David' });
  check('team: one who comes late is in the team', [m.order[3], G.player(m, 'p3').line.length, m.team.line.length, m.deck.length], ['p3', 0, 3, 5]);
  G.tip(m, 'p1', 1);
  G.remove(m, 'p1');
  check('team: taken out, with their advice', [m.order, m.cur.tips], [['p0', 'p2', 'p3'], []]);
  G.remove(m, 'p0');
  check('team: taken out on turn, the turn passes on', [m.cur.who, m.phase, m.team.misses, teamYears(m)], ['p2', 'watch', 0, [1970, 1980, 1990]]);
  G.toLobby(m);
  check('team: back in the waiting room there is none', [m.team, m.order, m.log], [null, [], []]);
  check('team: advice only in a team', G.tip(table(['Anna', 'Bo']), 'p1', 0), false);
  const one = table(['Anna'], { settings: { way: 'team' }, rest: [1990, 1991] });
  G.pick(one, 'p0', 1);
  G.lock(one, 'p0');
  G.next(one);
  check('team: of one', [one.phase, one.cur.who, one.round], ['watch', 'p0', 2]);
}

/* ── The list of what was shown ──────────────────────────────────────── */

{
  const m = table(['Anna', 'Bo', 'Cecilia'], { lines: [[1970, 1990], [1980], [1960]], rest: [1985, 1972, 1991, 1965, 1999] });
  G.swap(m, 'p0');
  G.guess(m, 'p0', 1972);
  G.pick(m, 'p0', 0);
  G.lock(m, 'p0');
  G.doubt(m, 'p1', 2);
  G.doubt(m, 'p2', 1);
  G.next(m);
  G.pick(m, 'p1', 1);
  G.lock(m, 'p1');
  G.reveal(m);
  G.next(m);
  G.skip(m);
  G.pick(m, 'p2', 0);
  G.lock(m, 'p2');
  G.reveal(m);
  check('log: every film shown, who placed it and whose it is', m.log.map((e) => [e.card.y, e.who, e.got, e.exact, e.away]),
    [[1985, 'p0', [], [], true], [1972, 'p0', ['p2'], ['p0'], false], [1991, 'p1', ['p1'], [], false], [1999, 'p2', [], [], false]]);
  G.end(m);
  check('log: it is there when the game is over', m.log.length, 4);
  G.start(m, films(new Array(40).fill(0).map((x, i) => 1950 + i)));
  check('log: and empty in the next', m.log, []);
}

/* ── The players' own list ───────────────────────────────────────────── */

{
  const own = (n, y) => new Array(n).fill(0).map((x, i) => ({ id: 'y' + i, y: (y || 1990) + i, t: 'Own ' + i, own: true }));
  const rest = films(new Array(60).fill(0).map((x, i) => 1950 + i));
  const drawn = (m) => [m.cur.card].concat(m.deck.slice().reverse());
  let bad = '';
  const spots = new Set();
  for (let seed = 0; seed < 30 && !bad; seed++) {
    const m = G.createMatch({ seed });
    ['a', 'b', 'c', 'd'].forEach((id) => G.join(m, { id, name: id }));
    if (!G.start(m, own(12).concat(rest)).ok) bad = 'no start';
    if (m.players.some((p) => p.line[0].own)) bad = `seed ${seed}: a line that begins with one of them`;
    const at = drawn(m).map((c, i) => (c.own ? i : -1)).filter((i) => i >= 0);
    if (at.length !== 12 || at.some((i, k) => Math.floor(i / 3) !== k)) bad = `seed ${seed}: at ${at}`;
    at.forEach((i) => spots.add(i % 3));
    if (drawn(m).length !== 72 - 4) bad = `seed ${seed}: ${drawn(m).length} films`;
  }
  check('own: one in three as long as both last, and no line begins with one', bad, '');
  check('own: at any place among the three', [...spots].sort(), [0, 1, 2]);
  const m = G.createMatch({ seed: 3 });
  G.join(m, { id: 'a', name: 'A' });
  G.join(m, { id: 'b', name: 'B' });
  check('own: a game of them alone', [G.start(m, own(9)).ok, m.players.every((p) => p.line[0].own), drawn(m).length], [true, true, 7]);
  const few = G.createMatch({ seed: 3 });
  ['a', 'b', 'c'].forEach((id) => G.join(few, { id, name: id }));
  check('own: with fewer others than players', [G.start(few, own(12).concat(rest.slice(0, 2))).ok, few.players.map((p) => p.line.length), drawn(few).length], [true, [1, 1, 1], 11]);
}

/* ── A match kept, and taken up again ────────────────────────────────── */

{
  const byId = (m) => {
    const all = new Map();
    const add = (c) => { if (c) all.set(c.id, c); };
    m.deck.forEach(add);
    m.players.forEach((p) => p.line.forEach(add));
    if (m.team) m.team.line.forEach(add);
    m.log.forEach((e) => add(e.card));
    if (m.cur) { add(m.cur.card); m.cur.before.players.forEach((p) => p.line.forEach(add)); }
    return all;
  };
  const again = (m, all) => G.unpack(JSON.parse(JSON.stringify(G.pack(m, (c) => (all ? c.id : c)))), (id) => (all ? all.get(id) || null : null));
  const same = (a, b) => JSON.stringify(Object.assign({}, a, { seed: 0 })) === JSON.stringify(Object.assign({}, b, { seed: 0 }));

  for (const way of G.WAYS) {
    const m = table(['Anna', 'Bo', 'Cecilia'], { settings: { way, clip: 30 }, lines: [[1970, 1980, 1990], [1975], [1960]], rest: [1985, 1972, 1991, 1965, 1950, 1951], kinds: ['phone', 'local', 'phone'] });
    const all = byId(m);
    G.halve(m, 'p0');
    G.pick(m, 'p0', 2);
    G.guess(m, 'p0', 1984);
    let k = again(m, all);
    check(`kept (${way}): in the middle of a film, by the films' ids`, !!k && same(m, k));
    check(`kept (${way}): with the films themselves`, same(m, again(m, null)));
    check(`kept (${way}): the films are those the page has`, k.cur.card === m.cur.card && k.deck.every((c, i) => c === m.deck[i]));
    check(`kept (${way}): and it goes on`, [G.lock(k, 'p0'), G.lock(m, 'p0'), same(m, k)], [true, true, true]);
    if (way === 'all') { [m, k].forEach((x) => { G.pick(x, 'p1', 1); G.lock(x, 'p1'); G.pick(x, 'p2', 0); G.lock(x, 'p2'); }); }
    if (way === 'turns') { check('kept (turns): while the others doubt', [m.phase, same(m, again(m, all))], ['doubt', true]); [m, k].forEach((x) => { G.doubt(x, 'p1', 0); G.pass(x, 'p2'); }); }
    k = again(m, all);
    check(`kept (${way}): at the answer`, [m.phase, same(m, k)], ['reveal', true]);
    check(`kept (${way}): where a film can still be struck`, [G.strike(m), G.strike(k), same(m, k)], [true, true, true]);
  }

  const m = table(['Anna', 'Bo'], { lines: [[1970, 1980], [1975]], rest: [1985, 1972, 1991] });
  const all = byId(m);
  const kept = () => JSON.parse(JSON.stringify(G.pack(m, (c) => c.id)));
  const find = (id) => all.get(id) || null;
  check('kept: what the page keeps is small', JSON.stringify(kept()).length < 2500);
  check('kept: a film by its id wherever it is', [kept().cur.card, kept().cur.before.players[0].line, kept().players[0].line, kept().deck], ['d0', ['s0_0', 's0_1'], ['s0_0', 's0_1'], ['d2', 'd1']]);
  check('kept: nothing is not a match', [null, undefined, 7, '', [], {}, { v: 1 }].map((x) => G.unpack(x, find)), new Array(7).fill(null));
  check('kept: nor is another form of it', G.unpack(Object.assign(kept(), { v: 2 }), find), null);
  check('kept: a film of a line no longer known: not taken up', G.unpack(kept(), (id) => (id === 's0_1' ? null : find(id))), null);
  check('kept: nor with the film on show not known', G.unpack(kept(), (id) => (id === 'd0' ? null : find(id))), null);
  const less = G.unpack(kept(), (id) => (id === 'd1' ? null : find(id)));
  check('kept: a film of the deck not known is left out', less.deck.map((c) => c.id), ['d2']);
  const spoilt = (f) => { const o = kept(); f(o); return G.unpack(o, find); };
  check('kept: spoilt data is no match', [
    (o) => { o.phase = 'lobby'; }, (o) => { o.phase = 'over'; }, (o) => { o.phase = 'x'; }, (o) => { o.cur = null; },
    (o) => { o.order.push('zz'); }, (o) => { o.order = []; }, (o) => { o.turn = 2; }, (o) => { o.turn = -1; }, (o) => { o.turn = '0'; },
    (o) => { o.players[0].line.reverse(); }, (o) => { o.players[1].id = 'p0'; }, (o) => { o.players = []; }, (o) => { delete o.players[0].line; },
    (o) => { o.cur.who = 'zz'; }, (o) => { o.phase = 'reveal'; }, (o) => { o.round = null; }, (o) => { o.settings.way = 'all'; },
    (o) => { o.settings.way = 'team'; }, (o) => { o.team = { line: [], tickets: 1, misses: 0 }; }, (o) => { o.cur.picks = []; }, (o) => { o.cur.card = { y: 1985, t: 'no id' }; },
  ].map((f) => spoilt(f)), new Array(21).fill(null));
  const atOnce = table(['Anna', 'Bo'], { settings: { way: 'all' } });
  const those = byId(atOnce);
  check('kept: nor with someone unknown among those who place at once', [(o) => o, (o) => { o.cur.picks[1].pid = 'zz'; return o; }].map((f) => !!G.unpack(f(JSON.parse(JSON.stringify(G.pack(atOnce, (c) => c.id)))), (id) => those.get(id) || null)), [true, false]);
  check('kept: a match in the waiting room, or over, is not taken up', [G.createMatch({ seed: 1 }), (() => { const x = table(['Anna']); G.end(x); return x; })()].map((x) => G.unpack(G.pack(x), find)), [null, null]);
}

/* ── The doubts ──────────────────────────────────────────────────────── */

{
  // Anna's line: 1970 1980 1990. The film is of 1985: it belongs at place 2.
  const setup = (o) => table(['Anna', 'Bo', 'Cecilia', 'David'], Object.assign({ lines: [[1970, 1980, 1990], [1975], [1960, 1999], [1985]], rest: [1985, 1972, 1991, 1965] }, o || {}));
  let m = setup();
  G.pick(m, 'p0', 1);
  check('doubt: not before the film is placed', [no(G.doubt(m, 'p1', 2)), G.pass(m, 'p1')], ['not now', false]);
  G.lock(m, 'p0');
  check('doubt: placed, the others get their say', [m.phase, m.cur.locked, m.cur.result], ['doubt', true, null]);
  check('doubt: all the others may', G.doubters(m).map((p) => p.id), ['p1', 'p2', 'p3']);
  check('doubt: every place but the one taken', G.freeSlots(m), [0, 2, 3]);
  check('doubt: not the player on turn', no(G.doubt(m, 'p0', 2)), 'not you');
  check('doubt: not the place the film was put', no(G.doubt(m, 'p1', 1)), 'taken');
  check('doubt: not a place outside the line', no(G.doubt(m, 'p1', 4)), 'taken');
  check('doubt: a doubt costs a ticket', [G.doubt(m, 'p1', 0).ok, G.player(m, 'p1').tickets], [true, 1]);
  check('doubt: one doubt each', no(G.doubt(m, 'p1', 2)), 'not you');
  check('doubt: a place has one doubter', [no(G.doubt(m, 'p2', 0)), G.player(m, 'p2').tickets], ['taken', 2]);
  check('doubt: saying no', [G.pass(m, 'p2'), m.phase], [true, 'doubt']);
  check('doubt: once, and only those who may doubt', [G.pass(m, 'p2'), G.pass(m, 'p1'), G.pass(m, 'p0'), G.pass(m, 'zz'), m.cur.passed], [false, false, false, false, ['p2']]);
  check('doubt: no doubt after a no', no(G.doubt(m, 'p2', 2)), 'not you');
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
  m = setup();
  G.pick(m, 'p0', 1);
  G.lock(m, 'p0');
  G.pass(m, 'p1');
  G.pass(m, 'p2');
  check('doubt: or is said to be out of it', [G.setOnline(m, 'p3', false), m.phase], [true, 'reveal']);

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
  check('end: nothing more happens', [G.next(m), G.pick(m, 'p0', 0), G.guess(m, 'p0', 1990), G.lock(m, 'p0'), G.timeUp(m), G.skip(m), G.strike(m), G.pass(m, 'p1'), G.reveal(m), G.tip(m, 'p1', 0), G.end(m)], new Array(11).fill(false));
  check('end: nor for a ticket', [no(G.swap(m, 'p0')), no(G.halve(m, 'p0')), no(G.doubt(m, 'p1', 0))], ['not now', 'not now', 'not now']);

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
  const more = table(['Anna', 'Bo', 'Cecilia'], { settings: { tickets: 0 } });
  G.pick(more, 'p0', 1);
  G.lock(more, 'p0');
  G.next(more);
  G.end(more);
  const [figures, seq] = [G.player(more, 'p0').stats.placed, more.seq];
  G.start(more, pool);
  check('again: from the first in the order, with no figures and no winners', [figures, more.turn, more.cur.who === more.order[0], more.players.map((p) => p.stats), more.winners, more.seq > seq],
    [1, 0, true, new Array(3).fill({ placed: 0, missed: 0, taken: 0, exact: 0 }), [], true]);
  check('lobby: back to the waiting room from the middle of a game', [G.toLobby(more), more.phase, more.cur, more.order, more.players.map((p) => p.line)], [true, 'lobby', null, [], [[], [], []]]);
  G.end(cut);
  check('lobby: who won is forgotten there', [cut.winners.length > 0, G.toLobby(cut), cut.winners], [true, true, []]);
  G.start(cut, pool);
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
  check('removed: on turn, the turn passes on', [m.order, m.cur.who, m.phase, m.cur.card.y, m.turn, m.round], [['p1', 'p2'], 'p1', 'watch', 1970, 0, 1]);
  check('removed: and their film is put away', m.log.map((e) => [e.card.y, e.who, e.got, e.away]), [[1990, 'p0', [], true]]);

  m = table(['Anna', 'Bo', 'Cecilia']);
  G.pick(m, 'p0', 1);
  G.lock(m, 'p0');
  G.pass(m, 'p1');
  G.remove(m, 'p2');
  check('removed: the one the answer waited for', [m.phase, m.cur.result.right, m.order], ['reveal', true, ['p0', 'p1']]);
  G.next(m);
  check('removed: the turns go on without them', m.cur.who, 'p1');

  // the film is of 1985 and Anna's line 1970 1980 1990: Bo doubts right, Cecilia wrong
  const four = () => {
    const x = table(['Anna', 'Bo', 'Cecilia', 'David'], { lines: [[1970, 1980, 1990], [1975], [1960], [1965]], rest: [1985, 1972, 1991] });
    G.pick(x, 'p0', 1);
    G.lock(x, 'p0');
    G.doubt(x, 'p1', 2);
    G.doubt(x, 'p2', 0);
    return x;
  };
  m = four();
  G.remove(m, 'p1');
  check('removed: a doubter, and the doubt with them', [m.phase, m.cur.doubts, G.freeSlots(m)], ['doubt', [{ pid: 'p2', slot: 0 }], [2, 3]]);
  G.pass(m, 'p3');
  check('removed: whose film it would have been', [m.phase, m.cur.result.right, m.cur.result.taker], ['reveal', false, null]);
  m = four();
  G.remove(m, 'p0');
  check('removed: on turn while the others doubt: what the doubts cost is given back', [m.phase, m.cur.who, m.players.map((p) => p.tickets), m.log.map((e) => [e.card.y, e.away])], ['watch', 'p1', [2, 2, 2], [[1985, true]]]);
  m = four();
  G.reveal(m);
  G.remove(m, 'p0');
  check('removed: on turn after the answer: it stands', [m.phase, m.cur.who, years(m, 1), m.players.map((p) => p.tickets), m.log.length], ['watch', 'p1', [1975, 1985], [1, 1, 2], 1]);

  m = table(['Anna', 'Bo', 'Cecilia']);
  G.pick(m, 'p0', 1);
  G.lock(m, 'p0');
  G.pass(m, 'p1');
  G.remove(m, 'p1');
  check('removed: one who had said no to doubting', [m.phase, m.cur.passed, G.awaited(m).map((p) => p.id)], ['doubt', [], ['p2']]);

  m = table(['Anna', 'Bo', 'Cecilia']);
  G.join(m, { id: 'p3', name: '' });
  G.remove(m, 'p3');
  check('removed: one who was not in the game yet: the others are', [m.players.length, m.order, m.cur.who], [3, ['p0', 'p1', 'p2'], 'p0']);

  m = table(['Anna', 'Bo', 'Cecilia', 'David'], { settings: { tickets: 0 } });
  G.pick(m, 'p0', 1);
  G.lock(m, 'p0');
  G.next(m);
  G.remove(m, 'p0');
  check('removed: one before the player on turn', [m.turn, m.cur.who, m.order], [0, 'p1', ['p1', 'p2', 'p3']]);
  G.pick(m, 'p1', 0);
  G.lock(m, 'p1');
  G.next(m);
  check('removed: after whom the next comes', [m.cur.who, m.round], ['p2', 1]);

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
  check('removed: the last player', [m.phase, m.players.length, m.cur], ['lobby', 0, null]);
  m = table(['Anna'], { settings: { way: 'team' } });
  G.remove(m, 'p0');
  check('removed: the last of a team', [m.phase, m.cur, m.team], ['lobby', null, null]);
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
  check('view: and have half of the places struck out', [a.cur.canHalve, b.cur.canHalve], [true, false]);
  check('view: no one may doubt before the film is placed, nor is anyone waited for', [a, b].map((v) => [v.cur.mayDoubt, v.cur.waiting]), [[false, []], [false, []]]);
  const buys = (o, spend) => {
    const x = table(['Anna', 'Bo'], Object.assign({ lines: [[1970, 1990], [1975]], rest: [1985, 1972] }, o));
    if (spend) G.player(x, 'p0').tickets = 0;
    const v = G.view(x, 'p0');
    return [v.tickets, v.cur.canSwap, v.cur.canHalve];
  };
  check('view: whether the game has tickets, and what one buys', [buys(), buys({ rest: [1985] }), buys({ lines: [[1970], [1975]] }), buys({}, true), buys({ settings: { tickets: 0 } })],
    [[true, true, true], [true, false, true], [true, true, false], [true, false, false], [false, false, false]]);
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

// when all place at once
{
  const m = table(['Anna', 'Bo', 'Cecilia'], { settings: { way: 'all' }, lines: [[1970, 1990], [1975], [1960]], rest: [1985, 1972] });
  G.join(m, { id: 'p3', name: 'David' });
  G.setOnline(m, 'p2', false);
  G.pick(m, 'p0', 1);
  G.guess(m, 'p0', 1985);
  G.lock(m, 'p0');
  let v = G.view(m, 'p1');
  check('view: each has the film, and their own line', [v.cur.who, v.cur.line.map((c) => c.y), v.cur.slot, v.cur.placed, v.cur.waiting, v.cur.canSwap], ['p1', [1975], null, ['p0'], ['p1'], false]);
  check('view: not one who has come since', [G.view(m, 'p3').cur.who, G.view(m, 'p3').cur.line, G.view(m, 'p3').cur.canHalve], [null, [], false]);
  check('view: nor another\'s guess', [G.view(m, 'p0').cur.year, v.cur.year, JSON.stringify(v).includes('1985')], [1985, null, false]);
  G.pick(m, 'p1', 0);
  G.lock(m, 'p1');
  check('view: the answer is each one\'s own', ['p0', 'p1', 'p2', 'p3'].map((id) => { const r = G.view(m, id).cur.result; return [r.none, r.right, r.got, r.card.y]; }),
    [[false, true, ['p0'], 1985], [false, false, ['p0'], 1985], [true, undefined, ['p0'], 1985], [true, undefined, ['p0'], 1985]]);
  v = G.view(m, null);
  check('view: and no one\'s, where no one is at it', [v.cur.who, v.cur.result.none, v.cur.next], [null, true, null]);
}

/* ── Whatever changes is told ────────────────────────────────────────── */

// (a phone takes a view only when its number is higher than that of the one it has)
{
  const three = (o) => table(['Anna', 'Bo', 'Cecilia'], Object.assign({ lines: [[1970, 1980, 1990], [1975], [1960]], rest: [1985, 1972, 1991, 1965] }, o));
  const room = () => { const m = G.createMatch({ seed: 1 }); G.join(m, { id: 'p0', name: 'Anna' }); return m; };
  const placed = () => { const m = three(); G.pick(m, 'p0', 0); G.lock(m, 'p0'); return m; };
  const answered = () => { const m = placed(); G.reveal(m); return m; };
  const pointed = () => { const m = three(); G.pick(m, 'p0', 1); return m; };
  const acts = {
    'come in': [room, (m) => G.join(m, { id: 'p1', name: 'Bo' })], 'come back': [three, (m) => G.join(m, { id: 'p1' })], 'come late': [three, (m) => G.join(m, { id: 'p3', name: 'David' })],
    rename: [room, (m) => G.rename(m, 'p0', 'Ada')], settings: [room, (m) => G.setSettings(m, { goal: 5 })], start: [room, (m) => G.start(m, films(new Array(40).fill(1990)))],
    leave: [three, (m) => G.leave(m, 'p1')], remove: [three, (m) => G.remove(m, 'p1')], 'remove on turn': [three, (m) => G.remove(m, 'p0')], 'out of contact': [three, (m) => G.setOnline(m, 'p1', false)],
    pick: [three, (m) => G.pick(m, 'p0', 1)], guess: [three, (m) => G.guess(m, 'p0', 1985)], swap: [three, (m) => G.swap(m, 'p0')], halve: [three, (m) => G.halve(m, 'p0')], skip: [three, G.skip],
    tip: [() => three({ settings: { way: 'team' } }), (m) => G.tip(m, 'p1', 1)], lock: [pointed, (m) => G.lock(m, 'p0')], 'time up': [three, G.timeUp],
    doubt: [placed, (m) => G.doubt(m, 'p1', 2)], pass: [placed, (m) => G.pass(m, 'p1')], reveal: [placed, G.reveal], strike: [answered, G.strike], next: [answered, G.next],
    end: [three, G.end], lobby: [three, G.toLobby],
  };
  const quiet = Object.entries(acts).filter(([, [setup, act]]) => {
    const m = setup();
    const { n } = G.view(m, 'p0');
    const r = act(m);
    return !(r === true || r.ok === true) || !(G.view(m, 'p0').n > n);
  }).map(([name]) => name);
  check('told: the number of a view grows with everything that is done', quiet, []);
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

for (const way of G.WAYS) {
  let games = 0;
  let over = 0;
  let wrong = '';
  const did = { doubts: 0, takes: 0, swaps: 0, halves: 0, strikes: 0, ups: 0, tips: 0, late: 0, gone: 0, kept: 0, hosts: 0, over: 0, off: 0, moved: 0 };
  const lengths = [];
  for (let seed = 0; seed < 300 && !wrong; seed++) {
    const rand = G.rng(seed * 7919 + 1);
    const n = 1 + Math.floor(rand() * 6);
    const settings = { way, goal: G.GOALS[Math.floor(rand() * 3)], tickets: G.TICKETS[Math.floor(rand() * 4)], misses: G.MISSES[Math.floor(rand() * 3)] };
    let m = G.createMatch({ seed, settings });
    for (let i = 0; i < n; i++) G.join(m, { id: 'p' + i, name: 'P' + i, kind: rand() < 0.5 ? 'local' : 'phone' });
    const pool = films(new Array(300).fill(0).map(() => 1930 + Math.floor(rand() * 90)));
    const known = new Map(pool.map((c) => [c.id, c]));
    const first = rand() < 0.5 ? pool[Math.floor(rand() * pool.length)].id : null;
    if (!G.start(m, pool, first).ok || (first && m.cur.card.id !== first)) { wrong = 'no start'; break; }
    games++;
    let steps = 0;
    const fail = (why, at) => { if (!wrong) wrong = `${way}, seed ${seed}, step ${steps}: ${why} ${at}`; };
    const audit = (at) => {
      if (wrong) return;
      const seen = new Set();
      const lines = m.team ? [m.team.line] : m.players.map((p) => p.line);
      for (const line of lines) {
        if (!G.sorted(line)) fail('a line out of order', at);
        // a film is in one line only, except when everyone has placed the same one
        const has = new Set();
        for (const c of line) {
          if (has.has(c.id) || (seen.has(c.id) && way !== 'all')) fail('a film twice', at);
          has.add(c.id);
        }
        has.forEach((id) => seen.add(id));
      }
      for (const purse of m.team ? [m.team] : m.players) if (purse.tickets < 0 || purse.tickets > G.MAX_TICKETS) fail(`${purse.tickets} tickets`, at);
      if (m.team && m.players.some((p) => p.line.length || p.tickets)) fail('a line or a ticket of one\'s own in a team', at);
      for (const c of m.deck) if (seen.has(c.id)) fail('a film both drawn and in the deck', at);
      if (m.cur && m.cur.card && m.phase !== 'reveal' && seen.has(m.cur.card.id)) fail('the film on show is in a line', at);
      if (m.phase === 'watch' && m.cur.picks && m.cur.picks.some((h) => h.locked && !G.places(m, h.pid).includes(h.slot))) fail('placed where it cannot be', at);
      if (new Set(m.order).size !== m.order.length || m.order.some((id) => !G.player(m, id))) fail('an order that is not one', at);
      if (m.phase === 'watch' || m.phase === 'doubt') {
        const told = m.players.map((p) => JSON.stringify(G.view(m, p.id))).join('');
        if (told.includes(`"${m.cur.card.t}"`)) fail('a phone was told the film', at);
      }
      // kept and taken up again it is the same match
      if (m.phase !== 'over' && rand() < 0.1) {
        const k = G.unpack(JSON.parse(JSON.stringify(G.pack(m, (c) => c.id))), (id) => known.get(id));
        if (!k) return fail('a match that cannot be taken up again', at);
        k.seed = m.seed;
        if (JSON.stringify(k) !== JSON.stringify(m)) return fail('another match when taken up again', at);
        k.rand = m.rand;
        m = k;
        did.kept++;
      }
    };
    const place = (id) => {
      const line = G.lineOf(m, id);
      const { card } = m.cur;
      if (rand() < 0.1 && G.halve(m, id).ok) {
        did.halves++;
        if (!G.places(m, id).some((i) => G.fits(line, i, card.y))) fail('the right place struck out', '');
        audit('after halving');
      }
      const free = G.places(m, id);
      // a player who knows the year six times in ten
      const slot = rand() < 0.6 ? free.find((i) => G.fits(line, i, card.y)) : free[Math.floor(rand() * free.length)];
      if (rand() < 0.3) G.guess(m, id, rand() < 0.5 ? card.y : card.y + 1);
      if (!G.pick(m, id, slot) || !G.lock(m, id)) fail('a film not placed', '');
    };
    while (m.phase !== 'over' && steps++ < 5000 && !wrong) {
      const c = m.cur;
      if (rand() < 0.01 && m.players.length < G.MAX_PLAYERS) {
        if (G.join(m, { id: 'late' + steps, name: 'L', kind: 'phone' }).ok) did.late++;
        audit('after one came late');
        continue;
      }
      if (rand() < 0.008 && m.order.length > 1) {
        G.remove(m, m.order[Math.floor(rand() * m.order.length)]);
        did.gone++;
        audit('after one was taken out');
        continue;
      }
      if (rand() < 0.02) {
        const p = m.players[Math.floor(rand() * m.players.length)];
        if (p.kind === 'phone') { if (p.online) G.leave(m, p.id); else G.join(m, { id: p.id }); }
        audit('after a phone was lost or found');
        continue;
      }
      if (rand() < 0.02) {
        const p = m.players[Math.floor(rand() * m.players.length)];
        if (G.setKind(m, p.id, p.kind === 'phone' ? 'local' : 'phone')) did.moved++;
        audit('after one went to the big screen, or back to their phone');
        continue;
      }
      if (rand() < 0.02 && m.deck.length > 1) {
        const next = G.upNext(m).id;
        if (!G.later(m, next) || G.upNext(m).id === next) fail('a film that could not be put off', '');
        did.off++;
        audit('after a film was put off');
        continue;
      }
      if (m.phase === 'watch') {
        if (rand() < 0.03 && G.skip(m)) { audit('after another film'); continue; }
        if (rand() < 0.03 && G.skip(m, true)) { did.over++; audit('after a film passed over'); continue; }
        if (rand() < 0.04 && G.timeUp(m)) { did.ups++; audit('after the time was up'); continue; }
        if (way === 'all') {
          const left = c.picks.filter((h) => !h.locked);
          if (rand() < 0.05 && G.reveal(m)) did.hosts++;
          else if (left.length) place(left[Math.floor(rand() * left.length)].pid);
          else if (c.picks.some((h) => G.player(m, h.pid).online)) fail('all have placed, and no answer', '');
          else G.reveal(m);        // all who placed are out of contact: the host goes on
        } else {
          const others = m.order.filter((id) => id !== c.who);
          if (m.team && others.length && rand() < 0.3 && G.tip(m, others[0], G.places(m, c.who)[0])) { did.tips++; audit('after advice'); continue; }
          if (rand() < 0.08 && G.swap(m, c.who).ok) { did.swaps++; audit('after a swap'); continue; }
          place(c.who);
        }
      } else if (m.phase === 'doubt') {
        const who = G.awaited(m)[0];
        if (!who || rand() < 0.15) G.reveal(m);
        else if (rand() < 0.5) {
          const free = G.freeSlots(m);
          if (G.doubt(m, who.id, free[Math.floor(rand() * free.length)]).ok) did.doubts++;
        } else G.pass(m, who.id);
      } else if (m.phase === 'reveal') {
        if (c.result.taker) did.takes++;
        if (rand() < 0.05 && m.deck.length) {
          const n0 = m.log.length;
          if (!G.strike(m) || m.log.length !== n0 - 1) fail('a film that could not be struck', '');
          did.strikes++;
        } else {
          const before = m.round;
          const { turn } = m;
          G.next(m);
          if (m.phase === 'watch' && m.round !== before + (way === 'all' || m.turn <= turn ? 1 : 0)) fail('the rounds do not count', '');
        }
      }
      audit(`in ${m.phase}`);
    }
    if (m.phase === 'over') {
      over++;
      if (m.team) {
        if (m.team.misses < m.settings.misses && m.deck.length) fail('over with misses left', '');
        if (m.team.line.length !== 1 + m.log.filter((e) => e.got.length).length) fail('a line that is not what the list says', '');
        if (m.winners.length) fail('a team with winners', '');
      } else {
        const best = Math.max(...m.players.map((p) => p.line.length));
        if (best < m.settings.goal && m.deck.length) fail('over with no full line', '');
        if (m.winners.some((id) => G.player(m, id).line.length !== best) || !m.winners.length) fail('a winner without the longest line', '');
        if (way === 'turns' && m.turn !== 0) fail('over in the middle of a round', '');
      }
      if (m.log.length !== m.shown) fail(`${m.shown} films shown, ${m.log.length} in the list`, '');
      lengths.push(m.shown);
    }
  }
  check(`games by chance (${way}): none broke a rule`, wrong, '');
  check(`games by chance (${way}): all 300 ended`, [games, over], [300, 300]);
  check(`games by chance (${way}): none ran out of films`, Math.max(...lengths) < 280);
  const some = { turns: ['doubts', 'takes', 'swaps', 'halves', 'strikes', 'ups', 'late', 'gone', 'kept'], all: ['halves', 'strikes', 'ups', 'late', 'gone', 'kept', 'hosts'], team: ['swaps', 'halves', 'strikes', 'ups', 'tips', 'late', 'gone', 'kept'] }[way].concat('over', 'off', 'moved');
  check(`games by chance (${way}): everything there is to do was done`, some.filter((k) => did[k] < 20), []);
}

/* ── About how long a game takes ─────────────────────────────────────── */

// The page's numbers against games played by its own rules, with its own
// films: by players who miss a year by seven, mostly, and put a film where
// that points. Should the lists or the rules be changed so that games take
// another length, the numbers are to be counted again.
{
  const rand = G.rng(20261227);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const lists = { films: D.pool(G.cleanSettings({})), music: MU.pool(G.cleanSettings({ what: 'music' })) };
  const played = (settings, n) => {
    const m = G.createMatch({ seed: Math.floor(rand() * 1e9), settings });
    for (let i = 0; i < n; i++) G.join(m, { id: 'p' + i, name: 'P' + i, kind: 'local' });
    G.start(m, G.shuffle(lists[m.settings.what], rand).slice(0, 400));
    while (m.phase !== 'over') {
      if (m.phase === 'doubt') G.reveal(m);
      else if (m.phase === 'reveal') G.next(m);
      else {
        for (const pid of m.cur.picks ? m.cur.picks.map((h) => h.pid) : [m.cur.who]) {
          const about = Math.round(m.cur.card.y + gauss() * 7);
          const free = G.places(m, pid).filter((i) => G.fits(G.lineOf(m, pid), i, about));
          G.pick(m, pid, free[Math.floor(rand() * free.length)]);
          G.lock(m, pid);
        }
      }
    }
    return m.shown;
  };
  const off = [];
  for (const what of G.WHATS) {
    for (const [settings, n] of [[{ way: 'turns', goal: 5 }, 1], [{ way: 'turns', goal: 7 }, 5], [{ way: 'turns', goal: 10 }, 3], [{ way: 'turns', goal: 15 }, 2], [{ way: 'all', goal: 5 }, 6], [{ way: 'all', goal: 10 }, 4], [{ way: 'team', misses: 1 }, 3], [{ way: 'team', misses: 3 }, 3], [{ way: 'team', misses: 5 }, 2]]) {
      const s = G.cleanSettings(Object.assign({ what, tickets: 0 }, settings));
      let films = 0;
      for (let i = 0; i < 120; i++) films += played(s, n) / 120;
      const share = G.likelyFilms(s, n) / films;
      if (share < 0.8 || share > 1.25) off.push([what, settings, n, Math.round(films * 10) / 10, Math.round(G.likelyFilms(s, n) * 10) / 10]);
    }
  }
  check('how long: as many films as in games that were played', off, []);
  const min = (settings, n) => G.about(G.cleanSettings(settings), n);
  check('how long: the game as it is set at first, for one to eight', [1, 2, 4, 8].map((n) => min({}, n)), [15, 25, 50, 90]);
  check('how long: in whole five minutes, and quarters over the hour, and never none', G.WHATS.flatMap((what) => G.CLIPS.flatMap((clip) => [0, 2].flatMap((tickets) => G.WAYS.flatMap((way) => G.GOALS.flatMap((goal) => G.MISSES.flatMap((misses) => [1, 3, 10].map((n) => min({ what, clip, tickets, way, goal, misses }, n)))))))).filter((x) => x < 5 || x % (x < 60 ? 5 : 15)), []);
  check('how long: more films to get, or more to see of each, and it takes longer', [min({ goal: 5 }, 4) < min({ goal: 10 }, 4), min({ clip: 30 }, 4) < min({ clip: 90 }, 4), min({ clip: 90 }, 4) < min({ clip: 0 }, 4), min({ way: 'all' }, 6) < min({}, 6)], [true, true, true, true]);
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
  check('deck: from every year offered on', G.FROMS.filter(Boolean).filter((from) => {
    const p = D.pool(Object.assign({}, G.DEFAULTS, { pool: 'all', from }));
    return !(p.length > 0 && p.length < more.length && p.every((c) => c.y >= from) && p.length === more.filter((c) => c.y >= from).length);
  }), []);
  check('deck: up to every year offered', G.TOS.filter(Boolean).filter((to) => {
    const p = D.pool(Object.assign({}, G.DEFAULTS, { pool: 'all', to }));
    return !(p.length > 0 && p.length < more.length && p.every((c) => c.y <= to) && p.length === more.filter((c) => c.y <= to).length);
  }), []);
  check('deck: one decade', [...new Set(D.pool(Object.assign({}, G.DEFAULTS, { from: 1980, to: 1989 })).map((c) => Math.floor(c.y / 10)))], [198]);
  const calm = D.pool(Object.assign({}, G.DEFAULTS, { pool: 'all', horror: false }));
  check('deck: without horror', calm.length < more.length && calm.length > more.length / 2 && calm.every((c) => !c.h));
  // the settings can leave few films (one early decade of the best known): most do not
  check('deck: enough films for ten players from every year up to 2000 on',
    G.FROMS.filter((from) => from <= 2000).every((from) => [true, false].every((horror) => ['known', 'all'].every((pool) => D.count({ pool, from, horror }) >= 150))));
  check('deck: and enough for four in every decade from the thirties to the tens',
    G.FROMS.filter((from) => from && from < 2020).every((from) => D.count({ pool: 'all', from, to: from + 9 }) >= G.least('turns', 4)));
  check('deck: the page of an Archive trailer', D.page({ id: 'i102249.m4v' }), 'https://archive.org/details/turner_video_102249');
  check('deck: of one on Commons, of either kind', ['ctranscoded/a/ab/A film (1950) - trailer.webm/A film (1950) - trailer.webm.480p.vp9.webm', 'c5/50/Who?_(1962).webm'].map((id) => D.page({ id })),
    ['https://commons.wikimedia.org/wiki/File:A%20film%20(1950)%20-%20trailer.webm', 'https://commons.wikimedia.org/wiki/File:Who%3F_(1962).webm']);
  check('deck: every trailer has its page', all.filter((c) => !/^https:\/\/(archive\.org\/details\/turner_video_\d+|commons\.wikimedia\.org\/wiki\/File:[^/\s?#]+\.(webm|ogv))$/.test(D.page(c))).map((c) => D.page(c)).slice(0, 5), []);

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
  check('songs: from every year offered on', G.FROMS.filter(Boolean).filter((from) => {
    const p = MU.pool(Object.assign({}, music, { pool: 'all', from }));
    return !(p.length > 100 && p.every((c) => c.y >= from) && p.length === more.filter((c) => c.y >= from).length);
  }), []);
  check('songs: up to every year offered', G.TOS.filter(Boolean).filter((to) => {
    const p = MU.pool(Object.assign({}, music, { pool: 'all', to }));
    return !(p.every((c) => c.y <= to) && p.length === more.filter((c) => c.y <= to).length && p.length < more.length);
  }), []);
  check('songs: the page of a video', MU.page({ v: 'dQw4w9WgXcQ' }), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  check('songs: horror is no matter', MU.count(Object.assign({}, music, { horror: false })), known.length);
  check('songs: enough songs for ten players from every year up to 2010 on',
    G.FROMS.filter((from) => from <= 2010).every((from) => ['known', 'all'].every((pool) => MU.count({ pool, from }) >= 150)));
  check('songs: and enough for four in every decade from the seventies on',
    G.FROMS.filter((from) => from >= 1970).every((from) => MU.count({ pool: 'all', from, to: from + 9 }) >= G.least('turns', 4)));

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

/* ── The code around the lists ───────────────────────────────────────── */

// The two lists are made by programs, with the code around them: what is
// changed in one place only would be lost, or never take effect.
for (const [made, by] of [['premiar-deck.js', 'build-deck.py'], ['premiar-music.js', 'build-music.py']]) {
  const text = fs.readFileSync(path.join(__dirname, '..', 'js', made), 'utf8');
  const [, form] = fs.readFileSync(path.join(__dirname, '..', 'scripts', by), 'utf8').split("JS = r'''");
  const [head, tail] = form.split("'''")[0].split('%(rows)s');
  const n = (/: (\d+) well-known/.exec(text) || [])[1];
  const known = (/const KNOWN = (\d+);/.exec(text) || [])[1];
  const filled = head.replace(/%\(n\)d/g, n).replace(/%\(known\)d/g, known).replace(/%%/g, '%');
  check(`${made}: the code before the list is the builder's`, text.startsWith(filled));
  check(`${made}: and that after it`, text.endsWith(tail.replace(/%%/g, '%')));
}

console.log(`${checks - failures.length} of ${checks} checks passed`);
if (failures.length) process.exitCode = 1;

/* What tangent.html keeps about its players, in Node:

     node tangent/tests/test-book.js

   Names as they are kept, the names used before, the players of the last
   match and a match that is not finished, read back from a browser's storage
   that may hold anything, and what each player did in a match: whole matches
   are played by computers, and what the book has gathered from their events
   is held against counts made here from the match itself, step by step. And
   the titles a match's end gives.
*/
'use strict';

const G = require('../js/tangent-game.js');
const B = require('../js/tangent-book.js');

const { check, part, run } = require('./harness.js');

/* ── Names ─────────────────────────────────────────────────────────────── */

part('names', () => {

check('a name is kept as it is written', B.cleanName('Åsa-Li'), 'Åsa-Li');
check('... on one line, with single blanks and none round it', B.cleanName('  Anna \n\t Li  '), 'Anna Li');
check('... of twelve letters at most, and no blank left at the cut', [B.cleanName('Maximilianus Rex'), B.cleanName('Bartholomew Smith')], ['Maximilianus', 'Bartholomew']);
check('... a blank before it taking none of the twelve', B.cleanName('  Maximilianus'), 'Maximilianus');
check('... an emoji of several parts being one letter, never cut in two', B.cleanName('👨‍👩‍👧'.repeat(14)), '👨‍👩‍👧'.repeat(12));
check('... and so an accent put on afterwards', B.cleanName('e\u0301'.repeat(20)).length, 24);
check('marks that cannot be seen or turn the text round are gone', B.cleanName('\u202eAn\u200bna\u0000\ufeff'), 'An na');
check('nothing, blanks and what is no text are no name', [B.cleanName(''), B.cleanName(' \n '), B.cleanName(7), B.cleanName(null), B.cleanName({})], ['', '', '', '', '']);

{
  let names = [];
  names = B.remember(names, 'Anna', 2);
  names = B.remember(names, 'Bo', 1);
  check('names used before: the newest first, with the colour each had', names, [{ n: 'Bo', c: 1 }, { n: 'Anna', c: 2 }]);
  names = B.remember(names, 'ANNA', 5);
  check('... one only once, however it is written', names, [{ n: 'ANNA', c: 5 }, { n: 'Bo', c: 1 }]);
  check('... no name adds none', B.remember(names, '  ', 1), names);
  for (let k = 0; k < 20; k++) names = B.remember(names, 'n' + k, 0);
  check('... twelve at most', [names.length, names[0].n, names[11].n], [12, 'n19', 'n8']);
  check('the names read back are the names kept', B.cleanNames(JSON.parse(JSON.stringify(names)), 8), names);
  check('... what makes no sense is left out', B.cleanNames([null, 5, { n: 7 }, { n: ' ' }, { n: 'Eva', c: 99 }, { n: 'eva', c: 3 }, { n: 'Ida', c: '2' }], 8), [{ n: 'Eva', c: 0 }, { n: 'Ida', c: 0 }]);
  check('... every colour there is, and no other', B.cleanNames([-1, 0, 1, 7, 8, 1.5].map((c, k) => ({ n: 'n' + k, c })), 8).map(q => q.c), [0, 0, 1, 7, 0, 0]);
  check('... and what is no list is an empty one', [B.cleanNames(null, 8), B.cleanNames('Anna', 8), B.cleanNames({ length: 3 }, 8)], [[], [], []]);
}

});

/* ── The players of the last match ─────────────────────────────────────── */

const HOW = { levels: G.LEVELS, colours: 8, max: 8, touch: true };
const key = (code, k) => ({ kind: 'key', control: 'k:' + code, info: { code, key: k } });
const none = { seat: null, control2: null, kind2: null, info2: null, shield: false, level: 'normal' };

part('roster', () => {

{
  const players = [
    Object.assign({}, none, key('KeyA', 'a'), { id: 4, name: 'Anna', colour: 3, team: 1, shield: true, control2: 'm:2', kind2: 'mouse', info2: { button: 2 }, aim: true }),
    Object.assign({}, none, { id: 5, kind: 'mouse', control: 'm:0', info: { button: 0 }, name: '', colour: 0, team: 0 }),
    Object.assign({}, none, { id: 6, kind: 'pad', control: 'p:1:3', info: { pad: 2, button: 3 }, name: 'Bo', colour: 1, team: 0 }),
    Object.assign({}, none, { id: 7, kind: 'touch', control: null, info: {}, name: '', colour: 6, team: 1, seat: { edge: 2, f: 0.25 } }),
    Object.assign({}, none, { id: 8, kind: 'bot', control: null, info: {}, name: '', colour: 7, team: 0, level: 'hard' }),
  ];
  const back = B.cleanRoster(JSON.parse(JSON.stringify(B.packRoster(players))), HOW);
  const FIELDS = ['kind', 'control', 'info', 'name', 'colour', 'team', 'shield', 'control2', 'kind2', 'info2', 'seat', 'level'];
  const only = (list) => list.map(p => FIELDS.map(f => p[f]).concat(!!p.aim));
  check('the players of a match, kept and read back: the same people on the same buttons', only(back), only(players));
  check('... without a touch screen, no one with a seat', B.cleanRoster(B.packRoster(players), Object.assign({}, HOW, { touch: false })).map(p => p.kind), ['key', 'mouse', 'pad', 'bot']);
}

{
  const read = (raw) => B.cleanRoster(raw, HOW);
  check('what is no list of players is none', [read(null), read({}), read('x'), read([1, null, 'a', { kind: 'ghost' }])], [[], [], [], []]);
  check('a player with no button is left out', read([{ kind: 'key' }, { kind: 'key', info: {} }, { kind: 'mouse', info: { button: -1 } }, { kind: 'mouse', info: { button: 1.5 } }, { kind: 'pad', info: { pad: 0, button: 1 } }, { kind: 'touch' },
    { kind: 'touch', seat: { edge: 4, f: 0.5 } }, { kind: 'touch', seat: { edge: 1, f: 1.5 } }, { kind: 'touch', seat: { edge: 1, f: NaN } }]), []);
  check('... every place along the four edges, to its ends', read([0, 1, 2, 3].map(edge => ({ kind: 'touch', seat: { edge, f: edge / 3 } }))).map(p => [p.seat.edge, p.seat.f]), [[0, 0], [1, 1 / 3], [2, 2 / 3], [3, 1]]);
  check('... the first button and the first pad too', read([{ kind: 'mouse', info: { button: 0 } }, { kind: 'pad', info: { pad: 1, button: 0 } }]).map(p => p.control), ['m:0', 'p:0:0']);
  check('one button is one player\'s: the first\'s', read([key('KeyA', 'a'), key('KeyA', 'a'), Object.assign(key('KeyB', 'b'), { kind2: 'key', info2: { code: 'KeyA', key: 'a' } })]).map(p => [p.control, p.control2]), [['k:KeyA', null], ['k:KeyB', null]]);
  check('a button\'s own name is made from what it is, not read', read([{ kind: 'key', control: 'm:0', info: { code: 'KeyA', key: 'a' } }])[0].control, 'k:KeyA');
  check('one colour is one player\'s; the others get the first that is free', read([{ kind: 'bot', colour: 0 }, { kind: 'bot', colour: 0 }, { kind: 'bot', colour: 1 }, { kind: 'bot', colour: 'red' }, { kind: 'bot', colour: 7 }, { kind: 'bot', colour: 8 }]).map(p => p.colour), [0, 2, 1, 3, 7, 4]);
  check('eight players at the most', read(Array.from({ length: 30 }, () => ({ kind: 'bot' }))).map(p => p.colour), [0, 1, 2, 3, 4, 5, 6, 7]);
  check('an unknown level is normal, and a team is one of two', read([{ kind: 'bot', level: 'godlike', team: 7 }, { kind: 'bot', level: 'easy', team: 1 }]).map(p => [p.level, p.team]), [['normal', 0], ['easy', 1]]);
  check('names are cleaned on the way in, and a computer has none', read([Object.assign(key('KeyA', 'a'), { name: 'A\nnna' }), { kind: 'bot', name: 'HAL' }]).map(p => p.name), ['A nna', '']);
  check('... a key that only says what it writes is that', read([{ kind: 'key', info: { key: 'ä' } }]).map(p => p.control), ['k:ä']);
  check('... more players than colours: the first one again', B.cleanRoster([{ kind: 'bot' }, { kind: 'bot' }, { kind: 'bot' }], Object.assign({}, HOW, { colours: 2 })).map(p => p.colour), [0, 1, 0]);
  check('... a shield only where it was given', read([{ kind: 'bot', shield: true }, { kind: 'bot', shield: 'yes' }, { kind: 'bot' }]).map(p => p.shield), [true, false, false]);
}

});

/* ── A match that is not finished ──────────────────────────────────────── */

part('kept', () => {
  const ALL = Object.assign({}, HOW, { modes: G.MODES.concat('mix'), targets: [3, 5, 7, 10], speeds: ['slow', 'normal', 'fast'] });
  const NOW = 1.8e12, HOUR = 3600e3;
  const people = [
    Object.assign({}, none, key('KeyA', 'a'), { id: 1, name: 'Anna', colour: 2, team: 0, wins: 2, away: true }),
    Object.assign({}, none, { id: 2, kind: 'bot', control: null, info: {}, name: '', colour: 5, team: 1, level: 'hard', wins: 1 }),
    Object.assign({}, none, { id: 3, kind: 'mouse', control: 'm:0', info: { button: 0 }, name: '', colour: 0, team: 0 }),
  ];
  // three rounds of a mixed match by computers, put aside as the fourth begins
  const m = G.createMatch({ aspect: 1.6, seed: 31, mode: 'mix', target: 7, extras: true, spin: -1, players: three.map((b, i) => ({ id: i, bot: b })) }), st = B.newStats(3);
  for (let k = 0; k < 120 * 60 * 6 && m.round < 4; k++) { three.forEach((b, i) => G.botPlay(m, i)); G.step(m); for (const e of m.events) B.note(st, e, m); m.events.length = 0; }
  const pack = (over) => Object.assign(JSON.parse(JSON.stringify(B.packMatch(m, st, people, { speed: 'fast' }, NOW))), over);
  const read = (over, how, now) => B.cleanMatch(pack(over), Object.assign({}, ALL, how), now == null ? NOW + HOUR : now);
  const back = read();
  check('a match put aside and read back: the game, the round, the points, how it is set up', back && [back.game, back.mode, back.round, back.target, back.scores, back.speed, back.spin, back.buttons, back.hold, back.extras, back.teams],
    ['mix', m.mode, 4, 7, m.players.map(p => p.score), 'fast', -1, 1, false, true, false]);
  check('... which games are left of the mix', [back.bag, back.mixed], [m.bag, G.MIXED]);
  check('... who plays, the matches each has won and who is away', back.players.map(p => [p.kind, p.name, p.colour, p.wins, p.away]), [['key', 'Anna', 2, 2, true], ['bot', '', 5, 1, false], ['mouse', '', 0, 0, false]]);
  check('... and what each has done so far', back.stats, st);
  // and the engine takes it up
  const on = G.createMatch({ aspect: 1.2, seed: 1, mode: back.game, target: back.target, mixed: back.mixed, players: three.map((b, i) => ({ id: i, bot: b })), from: { round: back.round, scores: back.scores, teams: back.teamScores, mode: back.mode, bag: back.bag } });
  check('... taken up by the engine: the same round of the same game, the same points', [on.round, on.mode, on.players.map(p => p.score), on.bag], [4, m.mode, back.scores, m.bag]);

  check('twelve hours old: no longer offered', [read({}, {}, NOW + 11.9 * HOUR) !== null, read({}, {}, NOW + 12.1 * HOUR)], [true, null]);
  check('... nor one from the time to come (the clock was put back)', read({}, {}, NOW - 2 * HOUR), null);
  check('a match in its first round, with no point yet, is nothing to go on with', [read({ round: 1, scores: [0, 0, 0] }), read({ round: 1, scores: [0, 1, 0] }) !== null], [null, true]);
  check('... nor is one that is won', read({ scores: [7, 1, 0] }), null);
  check('... nor one with someone missing: a finger on a screen that is not touched, a button that is none, a player too many or too few', [
    read({ players: pack().players.concat({ kind: 'touch', seat: { edge: 1, f: 0.5 } }), scores: [1, 0, 0, 0] }, { touch: false }), read({ players: pack().players.map((p, i) => (i ? p : { kind: 'key', info: {} })) }),
    read({ scores: [1, 0] }), read({ players: pack().players.slice(0, 1), scores: [1] })], [null, null, null, null]);
  check('... nor one of another version, game, speed or number of points', [read({ v: 2 }), read({ game: 'chess' }), read({ mode: 'chess' }), read({ speed: 'warp' }), read({ target: 4 }), read({ round: 1.5 }), read({ teamScores: [0] })], Array(7).fill(null));
  check('... a list missing, of players, points or teams', [read({ players: null }), read({ scores: null }), read({ teamScores: null }), read({ players: {}, scores: {} })], [null, null, null, null]);
  check('... two players are enough, one is not', [read({ players: pack().players.slice(0, 2), scores: [1, 0] }) !== null, read({ players: pack().players.slice(0, 1), scores: [1] })], [true, null]);
  check('... every score up to the one that wins', [0, 6, 7].map(v => read({ scores: [v, 1, 0] }) !== null), [true, true, false]);
  check('... the second round may have no point in it (a round that nobody took)', [read({ round: 2, scores: [0, 0, 0] }) !== null, read({ round: 0 })], [true, null]);
  check('... what was done of it, parts of the floor and of a second too', (q => [q.floor, q.circle, q.who[1].lap])(read({ stats: { who: [{}, { lap: 0.5 }, {}], floor: [0.25, 1], circle: [12.5, 0.5] } }).stats), [[0.25, 1], [12.5, 0.5], 0.5]);
  check('how it is played: balls, buttons, held or tapped, which way', [read({ balls: 1 }), read({ balls: 2, buttons: 2 }), read({ balls: 3, hold: true, spin: 1 }), read({ balls: 0 }), read({ balls: 4 })].map(q => [q.balls, q.buttons, q.hold, q.spin]),
    [[1, 1, false, -1], [2, 2, false, -1], [3, 1, true, 1], [1, 1, false, -1], [1, 1, false, -1]]);
  check('one match won before, or none', [0, 1, 2.5].map(wins => read({ players: pack().players.map(p => Object.assign(p, { wins })) }).players[0].wins), [0, 1, 0]);
  check('... nor what is no match at all', [null, 7, 'match', [], {}].map(q => B.cleanMatch(q, ALL, NOW)), [null, null, null, null, null]);
  const odd = read({ stats: { who: [{ hits: 'many', walls: -3 }, null, { hits: 1e99 }], floor: 'all', circle: [NaN, 4], rounds: [{ mode: 'paint', unit: 1 }, { mode: 'chess', unit: 0 }, { mode: 'tag', unit: 9 }, 5, { mode: 'tag', unit: 3 }, { mode: 'tag', unit: -2 }, { mode: 'tag', unit: -1 }, { mode: 'race', unit: 0 }, { mode: 'race', unit: 2 }] }, mixed: ['tag', 'tag', 'x', 'race'], bag: 'none', balls: 40, spin: 3, buttons: 'two', teams: 'yes' });
  check('what makes no sense of what was done or how it is played is nothing, and the match goes on', [odd.stats.who.map(w => w.hits + w.walls), odd.stats.floor, odd.stats.circle, odd.stats.rounds, odd.mixed, odd.bag, odd.balls, odd.spin, odd.buttons, odd.teams],
    [[0, 0, 0], [], [0, 4], [{ mode: 'paint', unit: 1 }, { mode: 'tag', unit: -1 }, { mode: 'race', unit: 0 }, { mode: 'race', unit: 2 }], ['tag', 'race'], [], 1, 1, 1, false]);
});

/* ── What each player did ──────────────────────────────────────────────── */

/* A whole match by computers, its events read by the book after every so
   many steps as the page does, and `watch` called after each step. */
function play(opts, watch) {
  const n = opts.levels.length;
  const m = G.createMatch(Object.assign({ aspect: 1.6, target: 2, players: opts.levels.map((b, i) => ({ id: i, bot: b, team: i % 2 })) }, opts));
  const st = B.newStats(n);
  let k = 0;
  while (m.phase !== 'matchEnd' && k < 120 * 60 * 12) {
    for (let i = 0; i < n; i++) G.botPlay(m, i);
    G.step(m); k++;
    if (watch) watch(m, k);
    for (const e of m.events) B.note(st, e, m);
    m.events.length = 0;
  }
  return { m, st };
}
const three = ['normal', 'hard', 'normal'];

part('did', () => {

{
  // the ships' own counts, added up over the rounds
  for (const mode of ['ships', 'trails']) {
    const kills = [0, 0, 0], winners = [];
    let was = 'countdown';
    const { m, st } = play({ mode, seed: 5, levels: three }, (g) => {
      if (g.phase === 'roundEnd' && was === 'play') { g.ships.forEach((s, i) => { kills[i] += s.kills; }); winners.push(g.winner); }
      was = g.phase;
    });
    check(`${mode}: hits, as the ships count them`, [st.who.map(w => w.hits), kills.reduce((a, b) => a + b, 0) > 0], [kills, true]);
    check(`${mode}: who took each round`, st.rounds, winners.map(unit => ({ mode, unit })));
    check(`${mode}: said of each player`, [0, 1, 2].map(i => B.done(st, m, i)), kills.map(k => [['hits', k]]));
  }
  const of = (mode, team) => B.done(B.newStats(2), G.createMatch({ mode, teams: true, seed: 1, players: [{ id: 0, team: 0 }, { id: 1, team: 1 }] }), 0, team);
  check('in teams: hits, passes, stars and laps are each player\'s, not the team\'s', ['ships', 'trails', 'tag', 'collect', 'race', 'ball'].map(k => [of(k, false).length > 0 || k === 'race', of(k, true)]), Array(6).fill([true, []]));
  check('... and before any round is over there is no floor and no time to tell of', [of('paint', true), of('king', true)], [[['floor', 0]], [['circle', 0]]]);
  const own = B.newStats(2), g = G.createMatch({ mode: 'trails', seed: 1, players: [{ id: 0 }, { id: 1 }] });
  B.note(own, { type: 'die', i: 1, by: 1 }, g);
  B.note(own, { type: 'die', i: 0, by: -1, fuse: true }, g);
  check('one\'s own light trail and the fuse are no one\'s hits', own.who.map(w => w.hits), [0, 0]);
}

{
  let passes = [0, 0, 0], it = -2, round = 0;
  const { m, st } = play({ mode: 'tag', seed: 3, levels: three }, (g) => {
    // "it" goes from one who is still in to another: a pass
    if (g.round === round && it >= 0 && g.it !== it && g.it >= 0 && g.ships[it].alive) passes[it]++;
    it = g.it; round = g.round;
  });
  check('tag: how many times each passed it on', [B.done(st, m, 0), st.who.map(w => w.passes), passes.some(v => v > 0)], [[['passes', passes[0]]], passes, true]);
}

{
  const stars = [0, 0, 0];
  let was = 'countdown';
  const { m, st } = play({ mode: 'collect', seed: 4, levels: three }, (g) => {
    if (g.phase === 'roundEnd' && was === 'play') g.tally.forEach((v, i) => { stars[i] += v; });
    was = g.phase;
  });
  check('collect: every star of every round', [st.who.map(w => w.stars), B.done(st, m, 1)], [stars, [['stars', stars[1]]]]);
}

{
  for (const teams of [false, true]) {
    const best = [0, 0, 0, 0].slice(0, teams ? 2 : 3), circle = best.slice(), won = [];
    let was = 'countdown';
    const end = (g, f) => { if (g.phase === 'roundEnd' && was === 'play') { g.tally.forEach(f); won.push(teams ? g.winTeam : g.winner); } was = g.phase; };
    const p = play({ mode: 'paint', teams, seed: 6, levels: three }, (g) => end(g, (v, u) => { best[u] = Math.max(best[u], v / (g.paintCols * g.paintRows)); }));
    was = 'countdown';
    const k = play({ mode: 'king', teams, seed: 6, levels: three }, (g) => end(g, (v, u) => { circle[u] += v; }));
    check(`paint${teams ? ' in teams' : ''}: the most of the floor in any round`, [p.st.floor, best.map((v, u) => B.done(p.st, p.m, u, teams))], [best, best.map(v => [['floor', Math.round(100 * v)]])]);
    check(`king${teams ? ' in teams' : ''}: the time in the circle, all rounds together`, best.map((v, u) => B.done(k.st, k.m, u, teams)), circle.map(v => [['circle', Math.round(v)]]));
    check('... and who took each round' + (teams ? ', of the two teams' : ''), [p.st.rounds.concat(k.st.rounds).map(r => r.unit), won.every(u => u >= 0 && u < best.length)], [won, true]);
    if (teams) check('... of the team, not of each player in it', [B.done(p.st, p.m, 0, false), B.done(k.st, k.m, 0, false)], [[], []]);
  }
}

{
  const best = [0, 0, 0], from = [0, 0, 0], prog = [0, 0, 0];
  let round = 1, was = 'countdown';
  const { m, st } = play({ mode: 'race', seed: 2, target: 3, levels: three }, (g) => {
    if (g.round !== round) { round = g.round; from.fill(0); prog.fill(0); }
    g.prog.forEach((v, i) => {
      const lapped = v !== prog[i] && v % G.CHECKPOINTS === 0;
      prog[i] = v;
      if (!lapped || was !== 'play') return;   // round the island after someone had won: no lap
      const lap = g.roundTime - from[i];
      if (!best[i] || lap < best[i]) best[i] = lap;
      from[i] = g.roundTime;
    });
    was = g.phase;
  });
  check('race: each one\'s quickest lap', [st.who.map(w => Math.round(100 * w.lap)), best.every(v => v > 2 && v < 40)], [best.map(v => Math.round(100 * v)), true]);
  check('... to a tenth of a second', B.done(st, m, 0), [['lap', Math.round(10 * best[0]) / 10]]);
  // a lap that is done just after someone else has won: the clock stands still by then
  const s1 = B.newStats(2), g1 = G.createMatch({ mode: 'race', seed: 1, players: [{ id: 0 }, { id: 1 }] });
  const at = (i, t) => B.note(s1, { type: 'gate', i, k: 5, at: t }, g1);
  at(0, 9); at(1, 11); at(0, 17); B.note(s1, { type: 'roundEnd', i: 0 }, g1); at(1, 17);
  B.note(s1, { type: 'round', round: 2 }, g1); at(1, 10.5);
  check('... none of what is flown once someone has won', s1.who.map(w => w.lap), [8, 10.5]);
  const none1 = B.newStats(2);
  check('... and nothing of one who never came round', B.done(none1, m, 0), []);
}

{
  const goals = [0, 0, 0, 0], own = [0, 0, 0, 0], order = [];
  let score = [0, 0];
  const { m, st } = play({ mode: 'ball', seed: 8, balls: 2, target: 4, levels: ['normal', 'hard', 'easy', 'normal'] }, (g) => {
    for (const e of g.events) {
      if (e.type !== 'goal') continue;
      order.push(e.team);
      if (e.by >= 0) { if (g.players[e.by].team === e.team) goals[e.by]++; else own[e.by]++; }
    }
    score = g.teams.map(q => q.score);
  });
  check('football: goals to whoever touched the ball last, and own goals', [st.who.map(w => w.goals), st.who.map(w => w.own)], [goals, own]);
  check('... every goal in order, as many as the score', [st.rounds.map(r => r.unit), [0, 1].map(k => st.rounds.filter(r => r.unit === k).length)], [order, score]);
  const s2 = B.newStats(2), g2 = G.createMatch({ mode: 'ball', seed: 1, players: [{ id: 0, team: 0 }, { id: 1, team: 1 }] });
  B.note(s2, { type: 'goal', team: 0, by: 1 }, g2);
  B.note(s2, { type: 'goal', team: 1, by: 1 }, g2);
  B.note(s2, { type: 'goal', team: 1, by: -1 }, g2);
  check('... an own goal is said only where there is one', [B.done(s2, g2, 0), B.done(s2, g2, 1)], [[['goals', 0]], [['goals', 1], ['own', 1]]]);
}

{
  const shot = [0, 0];
  let was = 'countdown';
  const { m, st } = play({ mode: 'coop', seed: 9, levels: ['hard', 'normal'] }, (g) => {
    for (const e of g.events) if (e.type === 'pop' && was === 'play') { const i = Math.max(e.a, e.b); if (Math.min(e.a, e.b) === -1 && i >= 0) shot[i]++; }
    was = g.phase;
  });
  check('together: the arena\'s spheres each shot down', [st.who.map(w => w.shot), shot[0] > 0, B.done(st, m, 1), st.rounds], [shot, true, [['shot', shot[1]]], []]);
  const s3 = B.newStats(2);
  B.note(s3, { type: 'pop', a: 0, b: 1 }, m);
  check('... two players\' spheres that meet are neither\'s', s3.who.map(w => w.shot), [0, 0]);
}

{
  const seen = [];
  let was = 'countdown';
  const { m, st } = play({ mode: 'mix', seed: 12, levels: three }, (g) => { if (g.phase === 'roundEnd' && was === 'play') seen.push({ mode: g.mode, unit: g.winner }); was = g.phase; });
  check('mixed: which game each round was, and who took it', [st.rounds, new Set(seen.map(q => q.mode)).size > 1], [seen, true]);
  check('... the rounds say it: nothing more of each player', B.done(st, m, 0), []);
}

});

/* ── Titles, and who leads ─────────────────────────────────────────────── */

part('titles', () => {
  // a match that is over, from who took each round and what each did
  const over = (rounds, who, o) => {
    const n = who.length, m = G.createMatch(Object.assign({ aspect: 1.6, seed: 1, target: 5, players: who.map((w, i) => ({ id: i, bot: w.bot ? 'normal' : null })) }, o)), st = B.newStats(n);
    who.forEach((w, i) => Object.assign(st.who[i], { walls: w.walls || 0, bumps: w.bumps || 0, turns: w.turns == null ? 10 : w.turns }));
    st.rounds = rounds.map(unit => ({ mode: m.mode, unit }));
    m.players.forEach((p, i) => { p.score = rounds.filter(u => u === i).length; });
    m.champion = m.players.findIndex(p => p.score === m.target);
    return B.titles(st, m).map(q => [q.i, q.what, q.n]);
  };
  const plain = [{}, {}, {}];
  check('the winner who was last halfway: the comeback', over([1, 2, 1, 2, 0, 1, 0, 0, 0, 0], plain), [[0, 'comeback', 0]]);
  check('... in the shortest match there is, too', over([1, 1, 0, 0, 0], [{}, {}], { target: 3 })[0], [0, 'comeback', 0]);
  check('... not when someone was lower, or as low', [[1, 1, 0, 1, 0, 0, 0, 0], [1, 1, 0, 2, 0, 0, 0, 0]].map(r => over(r, plain).some(q => q[1] === 'comeback')), [false, false]);
  check('three rounds in a row and more: a run, of whoever had the longest', over([1, 1, 1, 0, 0, 2, 0, 0, 2, 0], plain), [[1, 'streak', 3]]);
  check('... two as long as each other: neither', over([1, 1, 1, 0, 0, 0, 2, 0, 0], plain).some(q => q[1] === 'streak'), false);
  check('one point behind: so near', over([0, 1, 0, 1, 0, 1, 0, 1, 0], plain), [[1, 'near', 1]]);
  check('walls, bumps and turns: whoever has clearly the most, and enough of it', [over([0, 1, 0, 2, 0, 1, 0, 0], [{ walls: 12 }, { walls: 5 }, { bumps: 9 }]), over([0, 1, 0, 2, 0, 1, 0, 0], [{ walls: 12 }, { walls: 11 }, { bumps: 4 }])],
    [[[2, 'bumper', 9], [0, 'bouncy', 12]], []]);
  const even = [0, 1, 0, 2, 0, 1, 0, 0], fun = (what, list) => over(even, list.map(v => ({ [what]: v })));
  check('... enough: six walls, five bumps, 25 turns', [fun('walls', [6, 4, 0]), fun('walls', [5, 0, 0]), fun('bumps', [5, 3, 0]), fun('bumps', [4, 0, 0]), fun('turns', [25, 19, 19]), fun('turns', [24, 10, 10])],
    [[[0, 'bouncy', 6]], [], [[0, 'bumper', 5]], [], [[0, 'quick', 25]], []]);
  check('... clearly: a fifth more and one besides, a quarter of turns', [fun('walls', [6, 5, 0]), fun('bumps', [12, 10, 0]), fun('turns', [25, 20, 20])], [[], [], []]);
  check('... calm: more than three turns, and clearly the fewest', [fun('turns', [25, 24, 4]), fun('turns', [25, 24, 3]), fun('turns', [40, 40, 20]), fun('turns', [40, 40, 31]), fun('turns', [24, 24, 4])], [[[2, 'calm', 4]], [], [[2, 'calm', 20]], [], []]);
  check('... the most turns, and who turned least while someone turned a lot', over([0, 1, 0, 2, 0, 1, 0, 0], [{ turns: 60 }, { turns: 40 }, { turns: 12 }]), [[2, 'calm', 12], [0, 'quick', 60]]);
  check('... not to someone who hardly pressed at all', over([0, 1, 0, 2, 0, 1, 0, 0], [{ turns: 60 }, { turns: 40 }, { turns: 2 }]).some(q => q[1] === 'calm'), false);
  check('for fun: to the people before the computers', over([0, 1, 0, 2, 0, 1, 0, 0], [{ walls: 20, bot: true }, { bumps: 8 }, { turns: 50, bot: true }]).map(q => q[0])[0], 1);
  check('... the winner too, and to the others before the winner', [over(even, [{ bumps: 8 }, { walls: 20, bot: true }, {}]).map(q => q[0]), over(even, [{ walls: 20 }, { bumps: 8 }, {}]).map(q => q[0])], [[0, 1], [1, 0]]);
  // a run for 0, one point short for 2, and for fun the bumps of 1 and the few turns of 3: four, but for that
  const many = over([1, 2, 1, 1, 1, 2, 2, 3, 0, 0, 0, 0, 2, 0], [{ walls: 30, turns: 40 }, { bumps: 20, turns: 40 }, { turns: 90 }, { turns: 8 }]);
  check('one title each, and three at the most', [new Set(many.map(q => q[0])).size === many.length, many.length], [true, 3]);
  check('no titles on one\'s own', over([], [{ walls: 50 }], { mode: 'coop' }), []);
  check('in teams, and together: only the ones for fun', [over([0, 0, 0, 0, 0], plain, { mode: 'ships', teams: true }), over([0, 0, 0, 0, 0], [{ walls: 9 }, {}, {}], { mode: 'ships', teams: true }), over([], [{ walls: 9 }, {}], { mode: 'coop' })], [[], [[0, 'bouncy', 9]], [[0, 'bouncy', 9]]]);
  // what the titles go by, counted from the match itself
  const seen = [0, 1, 2].map(() => ({ walls: 0, bumps: 0, turns: 0 }));
  const { st } = play({ mode: 'ships', seed: 17, target: 3, levels: three }, (g) => {
    if (g.phase !== 'play' && g.phase !== 'countdown') return;
    for (const e of g.events) {
      if (e.type === 'wall') seen[e.i].walls++; else if (e.type === 'launch' || e.type === 'latch') seen[e.i].turns++;
      else if (e.type === 'bump') { seen[e.i].bumps++; if (e.j >= 0 && e.j !== e.i) seen[e.j].bumps++; }
    }
  });
  check('walls, bumps and turns as the match itself has them', st.who.map(w => [w.walls, w.bumps, w.turns]), seen.map(w => [w.walls, w.bumps, w.turns]));
  check('... and there were some', [seen.some(w => w.walls > 3), seen.some(w => w.bumps > 0), seen.every(w => w.turns > 5)], [true, true, true]);

  const at = (scores, o) => { const m = G.createMatch(Object.assign({ aspect: 1.6, seed: 1, target: 9, players: scores.map((v, i) => ({ id: i, team: i % 2 })) }, o)); m.players.forEach((p, i) => { p.score = scores[i]; }); return m; };
  const teams = at([0, 0, 0], { mode: 'ball' });
  teams.teams[1].score = 3;
  check('who leads: the one with the most, nobody when two are level', [B.leader(at([1, 4, 2])), B.leader(at([4, 4, 2])), B.leader(at([0, 0])), B.leader(teams)], [1, -1, -1, 1]);
});

run(__filename);

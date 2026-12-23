/* What tangent.html keeps about its players, in Node:

     node tangent/tests/test-book.js

   Names as they are kept, the names used before, the players of the last
   match read back from a browser's storage that may hold anything, and what
   each player did in a match: whole matches are played by computers, and
   what the book has gathered from their events is held against counts made
   here from the match itself, step by step.
*/
'use strict';

const G = require('../js/tangent-game.js');
const B = require('../js/tangent-book.js');

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failures.push(label);
}

/* ── Names ─────────────────────────────────────────────────────────────── */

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
  check('... and what is no list is an empty one', [B.cleanNames(null, 8), B.cleanNames('Anna', 8), B.cleanNames({ length: 3 }, 8)], [[], [], []]);
}

/* ── The players of the last match ─────────────────────────────────────── */

const HOW = { levels: G.LEVELS, colours: 8, max: 8, touch: true };
const key = (code, k) => ({ kind: 'key', control: 'k:' + code, info: { code, key: k } });
const none = { seat: null, control2: null, kind2: null, info2: null, shield: false, level: 'normal' };

{
  const players = [
    Object.assign({}, none, key('KeyA', 'a'), { id: 4, name: 'Anna', colour: 3, team: 1, shield: true, control2: 'm:2', kind2: 'mouse', info2: { button: 2 } }),
    Object.assign({}, none, { id: 5, kind: 'mouse', control: 'm:0', info: { button: 0 }, name: '', colour: 0, team: 0 }),
    Object.assign({}, none, { id: 6, kind: 'pad', control: 'p:1:3', info: { pad: 2, button: 3 }, name: 'Bo', colour: 1, team: 0 }),
    Object.assign({}, none, { id: 7, kind: 'touch', control: null, info: {}, name: '', colour: 6, team: 1, seat: { edge: 2, f: 0.25 } }),
    Object.assign({}, none, { id: 8, kind: 'bot', control: null, info: {}, name: '', colour: 7, team: 0, level: 'hard' }),
  ];
  const back = B.cleanRoster(JSON.parse(JSON.stringify(B.packRoster(players))), HOW);
  const FIELDS = ['kind', 'control', 'info', 'name', 'colour', 'team', 'shield', 'control2', 'kind2', 'info2', 'seat', 'level'];
  const only = (list) => list.map(p => FIELDS.map(f => p[f]));
  check('the players of a match, kept and read back: the same people on the same buttons', only(back), only(players));
  check('... without a touch screen, no one with a seat', B.cleanRoster(B.packRoster(players), Object.assign({}, HOW, { touch: false })).map(p => p.kind), ['key', 'mouse', 'pad', 'bot']);
}

{
  const read = (raw) => B.cleanRoster(raw, HOW);
  check('what is no list of players is none', [read(null), read({}), read('x'), read([1, null, 'a', { kind: 'ghost' }])], [[], [], [], []]);
  check('a player with no button is left out', read([{ kind: 'key' }, { kind: 'key', info: {} }, { kind: 'mouse', info: { button: -1 } }, { kind: 'mouse', info: { button: 1.5 } }, { kind: 'pad', info: { pad: 0, button: 1 } }, { kind: 'touch' },
    { kind: 'touch', seat: { edge: 4, f: 0.5 } }, { kind: 'touch', seat: { edge: 1, f: 1.5 } }, { kind: 'touch', seat: { edge: 1, f: NaN } }]), []);
  check('one button is one player\'s: the first\'s', read([key('KeyA', 'a'), key('KeyA', 'a'), Object.assign(key('KeyB', 'b'), { kind2: 'key', info2: { code: 'KeyA', key: 'a' } })]).map(p => [p.control, p.control2]), [['k:KeyA', null], ['k:KeyB', null]]);
  check('a button\'s own name is made from what it is, not read', read([{ kind: 'key', control: 'm:0', info: { code: 'KeyA', key: 'a' } }])[0].control, 'k:KeyA');
  check('one colour is one player\'s; the others get the first that is free', read([{ kind: 'bot', colour: 0 }, { kind: 'bot', colour: 0 }, { kind: 'bot', colour: 1 }, { kind: 'bot', colour: 'red' }]).map(p => p.colour), [0, 2, 1, 3]);
  check('eight players at the most', read(Array.from({ length: 30 }, () => ({ kind: 'bot' }))).map(p => p.colour), [0, 1, 2, 3, 4, 5, 6, 7]);
  check('an unknown level is normal, and a team is one of two', read([{ kind: 'bot', level: 'godlike', team: 7 }, { kind: 'bot', level: 'easy', team: 1 }]).map(p => [p.level, p.team]), [['normal', 0], ['easy', 1]]);
  check('names are cleaned on the way in, and a computer has none', read([Object.assign(key('KeyA', 'a'), { name: 'A\nnna' }), { kind: 'bot', name: 'HAL' }]).map(p => p.name), ['A nna', '']);
  check('... a shield only where it was given', read([{ kind: 'bot', shield: true }, { kind: 'bot', shield: 'yes' }, { kind: 'bot' }]).map(p => p.shield), [true, false, false]);
}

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

console.log(`\n${checks - failures.length}/${checks} checks passed`);
if (failures.length) {
  console.log('failed:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}

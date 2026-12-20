#!/usr/bin/env node
/* The rules of Ute och cyklar (cyklar-game.js) and its words
   (cyklar-words.js), in Node, with nothing else needed:

     node cyklar/tests/test-game.js

   Each rule is played out on a small match set up for it; then random
   matches are played with random players doing random things, and what
   must always hold is checked after every step. CY_GAME=<path> runs the
   checks on another copy of the rules (to see a check fail on a rule
   broken on purpose). Exit status 0 when every check passes. */
'use strict';

const path = require('path');
const G = require(process.env.CY_GAME || path.join(__dirname, '../js/cyklar-game.js'));
const W = require(path.join(__dirname, '../js/cyklar-words.js'));

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  const ok = a === b;
  if (!ok) {
    failures.push(label);
    console.log(`FAIL  ${label}: ${a} (expected ${b})`);
  } else if (process.env.VERBOSE) console.log(`ok    ${label}`);
}

// A word picker that hands out the words given, in order.
function words(...list) {
  let k = 0;
  return () => {
    const w = list[k++ % list.length];
    return typeof w === 'string' ? { cat: 'Test', word: w, alts: [] } : w;
  };
}

// A match with players a, b, c, ... in the waiting room.
function table(n, settings, seed = 1) {
  const m = G.createMatch({ seed, settings: Object.assign({}, G.DEFAULTS, settings || {}) });
  for (let k = 0; k < n; k++) G.join(m, { id: 'abcdefghij'[k], name: 'Player ' + 'ABCDEFGHIJ'[k] });
  return m;
}

// Every card seen, at time t.
function seeAll(m, t = 1000) {
  for (const id of m.cur.ids) G.seen(m, id, t);
}

// The current player draws one short line and ends the turn.
function drawTurn(m, t = 2000) {
  const who = m.cur.who;
  G.strokeBegin(m, who, 100, 100);
  G.strokeMore(m, who, [150, 100, 200, 100]);
  G.strokeEnd(m, who);
  G.endTurn(m, who, 'done', t);
}

function drawAll(m) {
  while (m.phase === 'draw') drawTurn(m);
}

// Through to the votes, everyone voting as told: votes = {voter: target}.
function voteAs(m, votes) {
  for (const [id, target] of Object.entries(votes)) G.vote(m, id, target);
}

function artists(m) {
  return m.cur.ids.filter((id) => id !== m.cur.cyclist);
}

/* ── Words for the guess ─────────────────────────────────────────────── */

check('fold: case, accents, spaces and articles go', ['The Ice-Cream', 'en GLASS', 'ett Äpple', '  a  cat '].map(G.fold), ['icecream', 'glass', 'apple', 'cat']);
check('fold: accents go too, so that a guess typed without them counts', [G.fold('Crème brûlée'), G.fold('får'), G.fold('Höna')], ['cremebrulee', 'far', 'hona']);
check('a guess matches the word, in other case and with an article', [G.guessMatches('the CAT', 'cat', []), G.guessMatches('en katt', 'katt', [])], [true, true]);
check('... or one of its other words', [G.guessMatches('lorry', 'truck', ['lorry']), G.guessMatches('bus', 'truck', ['lorry'])], [true, false]);
check('... and not a part of it', [G.guessMatches('cat', 'caterpillar', []), G.guessMatches('', 'cat', [])], [false, false]);

/* ── Joining ─────────────────────────────────────────────────────────── */

{
  const m = G.createMatch({ seed: 3 });
  const r = G.join(m, { id: 'a', name: '  Ada\u0007  Lovelace   the first ' });
  check('a name: control characters and runs of spaces go, 16 characters at most', G.player(m, 'a').name, 'Ada Lovelace the');
  check('... the first free colour', G.player(m, 'a').color, G.COLOURS[0]);
  check('... a new player', [r.ok, r.back], [true, false]);
  G.join(m, { id: 'b', name: 'ada lovelace the' });
  check('a name someone has: a number added', G.player(m, 'b').name, 'ada lovelace 2');
  G.join(m, { id: 'c', name: 'Cy', color: G.COLOURS[0] });
  check("a colour someone has can not be taken: the next free one instead", G.player(m, 'c').color, G.COLOURS[2]);
  check('... a colour that is no colour of the game neither', [G.profile(m, 'c', { color: '#123456' }), G.player(m, 'c').color], [true, G.COLOURS[2]]);
  G.profile(m, 'c', { color: G.COLOURS[5] });
  check('... a free one can', G.player(m, 'c').color, G.COLOURS[5]);
  for (let k = 3; k < 10; k++) G.join(m, { id: 'p' + k, name: 'P' + k });
  check('ten players at most', [m.players.length, G.join(m, { id: 'x', name: 'X' })], [10, { ok: false, why: 'full' }]);
  check('... with ten colours of their own', new Set(m.players.map((p) => p.color)).size, 10);
  check('one who leaves the waiting room is gone', (G.leave(m, 'p9'), m.players.length), 9);
  check('a drawn face: 40 strokes and 1600 points at most, every point an integer on the board',
    (() => {
      const lots = Array.from({ length: 60 }, (_, k) => [k * 30.4, -5, 2000, 'x', 3.6, 7]);
      const p = (G.profile(m, 'a', { avatar: lots }), G.player(m, 'a'));
      const flat = p.avatar.flat();
      return [p.avatar.length <= 40, flat.length <= 3200, flat.every((v) => Number.isInteger(v) && v >= 0 && v <= 1000), p.avatar[0]];
    })(), [true, true, true, [0, 0, 1000, 0, 4, 7]]);
  check('a face that is not a list is none', (G.profile(m, 'b', { avatar: 'evil' }), G.player(m, 'b').avatar), null);
}

/* ── Starting ────────────────────────────────────────────────────────── */

{
  const m = table(2);
  check('two players can not start', G.start(m, words('cat')), { ok: false, why: 'few', need: 3 });
  G.join(m, { id: 'c', name: 'C' });
  G.leave(m, 'c');
  check('... nor two and one who left', G.canStart(m).ok, false);
  G.join(m, { id: 'c', name: 'C' });
  check('three can', G.start(m, words('cat')).ok, true);
  check('... the first round, its cards to be seen', [m.phase, m.round, m.cur.word, m.cur.cat], ['reveal', 1, 'cat', 'Test']);
  check('... one cyclist, among the players', m.cur.ids.includes(m.cur.cyclist), true);
  check('... no one joins now', G.join(m, { id: 'z', name: 'Z' }), { ok: false, why: 'started' });
  check('... but one who was in comes back', [G.join(m, { id: 'b', name: 'B' }).back, m.players.length], [true, 3]);
}

{
  // the cyclist: everyone in turn
  const seen = new Set();
  let turns = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const m = table(3 + (seed % 8), { turns: 2 }, seed);
    G.start(m, words('cat'));
    seen.add(m.cur.cyclist);
    if (m.cur.turns !== m.cur.ids.length * 2) turns++;
  }
  check('over 400 matches: every seat is the cyclist sometimes', seen.size, 10);
  check('... and every player draws turns times', turns, 0);
}

{
  // the order: anyone may start, and the cyclist is in any place as often
  // as in another -- a cyclist who never started would tell everyone that
  // whoever does knows the word
  const N = 2400;
  const first = { a: 0, b: 0, c: 0, d: 0 };
  const place = [0, 0, 0, 0];
  let wrong = 0;
  for (let seed = 1; seed <= N; seed++) {
    const m = table(4, {}, seed);
    G.start(m, words('cat'));
    const c = m.cur;
    if (c.order.slice().sort().join() !== 'a,b,c,d') wrong++;
    first[c.order[0]]++;
    place[c.order.indexOf(c.cyclist)]++;
  }
  check(`over ${N} matches of four: every player in the order once`, wrong, 0);
  check('... anyone may draw first, each as often as another (within 3 points of a quarter)',
    Object.values(first).map((n) => Math.abs(n / N - 0.25) < 0.03), [true, true, true, true]);
  check('... the cyclist first, second, third or last, each in a quarter of the rounds (within 3 points)',
    place.map((n) => Math.abs(n / N - 0.25) < 0.03), [true, true, true, true]);
}

/* ── The cards ───────────────────────────────────────────────────────── */

{
  const m = table(4, { timer: 30 });
  G.start(m, words('cat'));
  const [a, b, c, d] = m.cur.ids;
  G.seen(m, a, 500);
  G.seen(m, b, 600);
  G.seen(m, c, 700);
  check('the drawing waits for every card to be seen', m.phase, 'reveal');
  G.leave(m, d, 900);
  check('... or for those still here: one away does not hold it up', m.phase, 'draw');
  check('... the first turn has its clock, from when the drawing started', m.cur.deadline, 900 + 30000);
  check('seeing a card twice, or out of turn, changes nothing', [G.seen(m, a, 1000), m.phase], [false, 'draw']);
}

{
  const m = table(3);
  G.start(m, words('cat'));
  G.settle(m, true, 5000);
  check('the host can start the drawing with cards unseen', [m.phase, m.cur.turn], ['draw', 0]);
}

{
  // a caller that gives no time: the clock runs from the time of day
  const m = table(3, { timer: 20 });
  G.start(m, words('cat'));
  const before = Date.now();
  for (const id of m.cur.ids) G.seen(m, id);
  check('a drawing started with no time given still has its clock', m.cur.deadline >= before + 20000 && m.cur.deadline <= Date.now() + 20000, true);
}

/* ── Drawing ─────────────────────────────────────────────────────────── */

{
  const m = table(3, { ink: 'some', timer: 45 });
  G.start(m, words('cat'));
  seeAll(m, 1000);
  const who = m.cur.who;
  const other = m.cur.ids.find((id) => id !== who);
  check('one turn at a time: the others can not draw', [G.strokeBegin(m, other, 10, 10), G.strokeMore(m, other, [20, 20]).length], [null, 0]);
  const full = m.cur.inkFull;
  check('the ink for some: 0.9 of the board', full, 900);
  check('a stroke begun costs a dot of ink', [G.strokeBegin(m, who, 100, 100), m.cur.ink], [[100, 100], full - G.DOT]);
  const kept = G.strokeMore(m, who, [100, 400, 500, 400]);
  check('... its length after', [kept, m.cur.ink], [[100, 400, 500, 400], full - G.DOT - 700]);
  const cut = G.strokeMore(m, who, [500, 0]);
  check('... and cut where the ink runs out', [cut, m.cur.ink], [[500, 212], 0]);
  check('... no more with none left', [G.strokeMore(m, who, [600, 600]), G.strokeBegin(m, who, 1, 1)], [[], null]);
  G.strokeEnd(m, who);
  check('undo: the last stroke of the turn back, and all its ink', [G.undo(m, who), m.cur.strokes.length, m.cur.ink], [true, 0, full]);
  check('... no more to undo', G.undo(m, who), false);
  G.strokeBegin(m, who, -50, 1e9);
  G.strokeMore(m, who, ['x', 1e9, 300, 2000]);
  check('points off the board come back onto it; what is no number is 0', m.cur.strokes[0].pts, [0, 1000, 300, 1000]);
  G.endTurn(m, who, 'done', 3000);
  const next = m.cur.who;
  check('the turn ends: the next player, with the ink full and the clock from now', [next !== who, m.cur.ink, m.cur.deadline], [true, full, 3000 + 45000]);
  check("... who can not undo the last player's stroke", G.undo(m, next), false);
  check('the clock: not yet at its end', [G.tick(m, 47999), m.cur.who], [false, next]);
  check('... at its end the turn goes by', [G.tick(m, 48000), m.cur.turn], [true, 2]);
  check('... the turn is called after the clock', m.events.filter((e) => e.type === 'turnEnd').map((e) => e.why), ['done', 'time']);
}

{
  const m = table(3, { ink: 'little', timer: 0 });
  G.start(m, words('cat'));
  seeAll(m);
  check('with no clock a turn has no end time', m.cur.deadline, null);
  check('a little ink: 0.55 of the board', m.cur.inkFull, 550);
  const m2 = table(3, { ink: 'lots' });
  G.start(m2, words('cat'));
  seeAll(m2);
  check('lots of ink: 1.5 boards', m2.cur.inkFull, 1500);
}

{
  // away: a turn goes by
  const m = table(4, { turns: 1 });
  G.start(m, words('cat'));
  seeAll(m);
  const [p0, p1, p2, p3] = m.cur.order;
  G.leave(m, p1, 1500);
  check("one away: the game goes on with the turn of the one drawing", m.cur.who, p0);
  drawTurn(m);
  check("... and the away player's turn goes by", m.cur.who, p2);
  G.leave(m, p2, 2500);
  check('the player drawing goes away: the turn goes on to the next at once', m.cur.who, p3);
  G.join(m, { id: p1 });
  drawTurn(m);
  check('one back in time draws no turn already gone by', m.phase, 'vote');
}

/* ── One line a turn ─────────────────────────────────────────────────── */

{
  const m = table(3, { ink: 'line', turns: 2, timer: 45 });
  G.start(m, words('cat'));
  seeAll(m, 1000);
  const [p0, p1, p2] = m.cur.order;
  const turnEnds = () => m.events.filter((e) => e.type === 'turnEnd').map((e) => [e.id, e.why, e.drew]);
  check('one line a turn: the phones are told, and the ink is what no line uses up', [G.publicView(m, 1000).settings.ink, m.cur.line, m.cur.inkFull], ['line', true, G.LINE * G.SIDE]);
  check('a tap is a touch that goes less than 15 of the board\'s 1000, and a line may be 60 boards long', [G.TAP, G.LINE, G.SIDE], [15, 60, 1000]);
  check('a line begins', G.strokeBegin(m, p0, 100, 100), [100, 100]);
  // up and down the board ten times: six times what lots of ink is
  const zig = [];
  for (let k = 0; k < 10; k++) zig.push(100 + k * 80, k % 2 ? 100 : 1000);
  check('... and goes on for as long as the player likes', [G.strokeMore(m, p0, zig).length, m.cur.strokes[0].pts.length, G.strokeInk(m.cur.strokes[0].pts) > 6 * G.INK.lots * G.SIDE], [20, 22, true]);
  check('... one line: no second while it is drawn', [G.strokeBegin(m, p0, 5, 5), m.cur.strokes.length], [null, 1]);
  check('... and nothing is taken back', [G.undo(m, p0), m.cur.strokes.length], [false, 1]);
  check('the finger lifts: the turn ends with the line', [G.strokeEnd(m, p0, 5000), m.cur.who, m.cur.turn, m.cur.strokes.length, m.cur.drawing], ['turn', p1, 1, 1, false]);
  check('... called so, and the next turn has its clock from then', [turnEnds(), m.cur.deadline], [[[p0, 'line', true]], 5000 + 45000]);
  check('... whoever drew draws no more', [G.strokeBegin(m, p0, 5, 5), G.strokeMore(m, p0, [9, 9]), G.strokeEnd(m, p0, 5100), G.cutLine(m, p0)], [null, [], false, false]);
  // a tap is no line
  G.strokeBegin(m, p1, 300, 300);
  check('a tap is no line: it is taken back and the turn goes on', [G.strokeEnd(m, p1, 6000), m.cur.who, m.cur.turn, m.cur.strokes.length, m.cur.ink], ['tap', p1, 1, 1, m.cur.inkFull]);
  G.strokeBegin(m, p1, 300, 300);
  G.strokeMore(m, p1, [300 + G.TAP - 1, 300]);
  check('... nor is a touch that goes less far than a tap may', [G.strokeEnd(m, p1, 6100), m.cur.who, m.cur.strokes.length], ['tap', p1, 1]);
  check('... a finger lifted with nothing drawn changes nothing', [G.strokeEnd(m, p1, 6200), m.cur.who, m.cur.strokes.length], [true, p1, 1]);
  // a line cut short by its phone's contact going
  G.strokeBegin(m, p1, 300, 300);
  G.strokeMore(m, p1, [600, 300, 600, 600]);
  check('a line cut short (its phone lost contact) is taken back by the page, by nobody else', [G.cutLine(m, p0), G.cutLine(m, p1), m.cur.who, m.cur.strokes.length, m.cur.drawing, m.cur.ink], [false, true, p1, 1, false, m.cur.inkFull]);
  check('... once', G.cutLine(m, p1), false);
  check('... and the turn is still theirs, for one line', [G.strokeBegin(m, p1, 300, 300).slice(), G.strokeMore(m, p1, [300 + G.TAP, 300])], [[300, 300], [300 + G.TAP, 300]]);
  check('the shortest line that is one ends the turn', [G.strokeEnd(m, p1, 7000), m.cur.who, m.cur.strokes.length], ['turn', p2, 2]);
  // the clock, and a player who goes
  G.strokeBegin(m, p2, 500, 500);
  G.strokeMore(m, p2, [700, 500]);
  check('the clock runs out under the finger: the turn goes by, the line stays as far as it came', [G.tick(m, 7000 + 45000), m.cur.who, m.cur.turn, m.cur.strokes.length, m.cur.strokes[2].pts], [true, p0, 3, 3, [500, 500, 700, 500]]);
  check('... and the finger lifted after that is nothing', [G.strokeEnd(m, p2, 53000), m.cur.who], [false, p0]);
  G.strokeBegin(m, p0, 50, 50);
  G.strokeMore(m, p0, [50, 400]);
  G.leave(m, p0, 54000);
  check('the player drawing goes away for good: the turn goes by, the line stays', [m.cur.who, m.cur.strokes.length, turnEnds().slice(-1)[0]], [p1, 4, [p0, 'away', true]]);
  check('the host moves on: a turn with no line', [G.settle(m, true, 55000), m.cur.who, turnEnds().slice(-1)[0]], [true, p2, [p1, 'skip', false]]);
  check('a player may pass', [G.endTurn(m, p2, 'done', 56000), m.phase, turnEnds().slice(-1)[0]], [true, 'vote', [p2, 'done', false]]);
  check('the round had a line a turn at most', m.cur.strokes.map((st) => st.turn), [0, 1, 2, 3]);
}

{
  // no line without end: it stops where the paper is painted over
  const m = table(3, { ink: 'line', turns: 1, timer: 0 });
  G.start(m, words('cat'));
  seeAll(m);
  const who = m.cur.who;
  G.strokeBegin(m, who, 0, 0);
  let sent = 0;
  for (let k = 0; k < G.LINE + 5; k++) sent += G.strokeMore(m, who, k % 2 ? [0, 0] : [1000, 0]).length;
  check('a line stops at ' + G.LINE + ' boards: no more is kept', [m.cur.ink, sent / 2 < G.LINE + 1, Math.round(G.strokeInk(m.cur.strokes[0].pts)), G.strokeMore(m, who, [500, 500])], [0, true, G.LINE * G.SIDE, []]);
  check('... and it ends the turn as any line does', [G.strokeEnd(m, who, 1), m.cur.who !== who], ['turn', true]);
  // with ink, a finger lifted ends no turn and takes nothing back
  const m2 = table(3, { ink: 'some', turns: 1 });
  G.start(m2, words('cat'));
  seeAll(m2);
  const w2 = m2.cur.who;
  G.strokeBegin(m2, w2, 10, 10);
  check('with ink: a finger lifted ends no turn, a tap stays, and no line is cut', [m2.cur.line, G.cutLine(m2, w2), G.strokeEnd(m2, w2, 1), m2.cur.who, m2.cur.strokes.length, G.strokeBegin(m2, w2, 20, 20) !== null], [false, false, true, w2, 1, true]);
}

{
  // random matches with one line a turn
  const broken = new Set();
  const bad = (what) => broken.add(what);
  let steps = 0;
  let lines = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const rnd = G.rng(seed * 104729);
    const pick = (list) => list[Math.floor(rnd() * list.length)];
    const n = 3 + Math.floor(rnd() * 8);
    const m = table(n, { rounds: 1 + Math.floor(rnd() * 3), turns: 1 + Math.floor(rnd() * 3), ink: 'line', timer: pick([0, 20]) }, seed);
    const ids = m.players.map((p) => p.id);
    G.start(m, words('cat', 'dog', 'hen', 'yak', 'emu'));
    let t = 0;
    for (let k = 0; k < 6000 && m.phase !== 'final'; k++) {
      steps++;
      t += Math.floor(rnd() * 2000);
      const id = pick(ids);
      const roll = rnd();
      try {
        if (roll < 0.02) G.leave(m, id, t);
        else if (roll < 0.05) G.join(m, { id });
        else if (m.phase === 'reveal') G.seen(m, id, t);
        else if (m.phase === 'draw') {
          const who = pick([m.cur.who, m.cur.who, m.cur.who, id]);
          const r2 = rnd();
          if (r2 < 0.3) G.strokeBegin(m, who, rnd() * 1200 - 100, rnd() * 1200 - 100);
          else if (r2 < 0.6) G.strokeMore(m, who, rnd() < 0.3 ? [m.cur.strokes.length ? m.cur.strokes[m.cur.strokes.length - 1].pts[0] + 3 : 5, 5] : [rnd() * 1000, rnd() * 1000, rnd() * 1000, rnd() * 1000]);
          else if (r2 < 0.8) { if (G.strokeEnd(m, who, t) === 'turn') lines++; }
          else if (r2 < 0.85) G.cutLine(m, who);
          else if (r2 < 0.9) G.undo(m, who);
          else if (r2 < 0.95) G.endTurn(m, who, 'done', t);
          else G.tick(m, t);
        } else if (m.phase === 'vote') G.vote(m, id, pick(G.candidates(m, id).concat([id])));
        else if (m.phase === 'guess') G.makeGuess(m, m.cur.cyclist, pick(['', 'cat', 'xyz']));
        else if (m.phase === 'judge') G.judge(m, id, rnd() < 0.5);
        else if (m.phase === 'result') G.next(m, words('owl', 'bee', 'ant', 'elk'));
        if (rnd() < 0.01 && m.phase !== 'result' && m.phase !== 'final') G.settle(m, true, t);
      } catch (e) {
        bad('threw: ' + e.message);
      }
      const c = m.cur;
      if (!c) continue;
      const perTurn = {};
      for (const st of c.strokes) perTurn[st.turn] = (perTurn[st.turn] || 0) + 1;
      if (Object.values(perTurn).some((x) => x > 1)) bad('two lines in a turn');
      if (c.strokes.some((st) => st.id !== c.order[st.turn % c.order.length])) bad('a line by one whose turn it was not');
      if (m.phase === 'draw' && !c.drawing && c.strokes.some((st) => st.turn === c.turn)) bad('a line drawn, and the turn not over');
      if (m.phase === 'draw' && (c.ink < 0 || c.ink > c.inkFull)) bad('ink out of bounds');
      if (m.phase !== 'draw' && c.drawing && m.phase !== 'reveal') bad('drawing outside the drawing');
      for (const st of c.strokes) if (!st.pts.every((v) => Number.isInteger(v) && v >= 0 && v <= 1000)) bad('a point off the board');
    }
    if (m.phase !== 'final') bad('a match that never ended (seed ' + seed + ')');
  }
  check(`150 random matches with one line a turn, ${steps} random steps, ${lines > 500 ? 'many' : lines} lines: always within the rules`, [...broken], []);
}

/* ── Votes ───────────────────────────────────────────────────────────── */

{
  const m = table(3, { turns: 1 });
  G.start(m, words('cat'));
  seeAll(m);
  drawAll(m);
  const [a, b, c] = m.cur.ids;
  check('the votes after the last turn', m.phase, 'vote');
  check('no vote for oneself, or for no one', [G.vote(m, a, a), G.vote(m, a, 'zz'), G.vote(m, 'zz', a)], [false, false, false]);
  check('the choice: the others', G.candidates(m, a), [b, c]);
  voteAs(m, { [a]: b, [b]: c, [c]: a });
  check('a tie at the top: a second ballot between the tied', [m.phase, m.cur.ballot, m.cur.among], ['vote', 2, [a, b, c]]);
  check('... the votes asked for again', m.cur.votes, {});
  voteAs(m, { [a]: c, [b]: a, [c]: b });
  check('tied again: no one is out, and the cyclist guesses', [m.phase, m.cur.accused, m.cur.caught], ['guess', null, false]);
}

{
  const m = table(5, { turns: 1 });
  G.start(m, words('cat'));
  seeAll(m);
  drawAll(m);
  const [a, b, c, d, e] = m.cur.ids;
  voteAs(m, { [a]: b, [b]: a, [c]: a, [d]: b, [e]: c });
  check('two tied at the top: a second ballot between the two only', [m.cur.ballot, m.cur.among], [2, [a, b]]);
  check('... the choice: the tied, not oneself', [G.candidates(m, a), G.candidates(m, c), G.vote(m, c, e)], [[b], [a, b], false]);
  voteAs(m, { [a]: b, [b]: a, [c]: b, [d]: b, [e]: a });
  check('... one with the most: out', [m.phase, m.cur.accused], ['guess', b]);
}

{
  const m = table(4, { turns: 1 });
  G.start(m, words('cat'));
  seeAll(m);
  drawAll(m);
  // d, who goes: not the cyclist (the cyclist away would not guess)
  const [a, b, d] = artists(m);
  const c = m.cur.cyclist;
  G.vote(m, a, b);
  G.vote(m, b, a);
  G.leave(m, d, 3000);
  check('the votes wait for those still here', m.phase, 'vote');
  G.vote(m, c, b);
  check('... and are counted once they have voted', [m.phase, m.cur.accused], ['guess', b]);
}

{
  const m = table(3, { turns: 1 });
  G.start(m, words('cat'));
  seeAll(m);
  drawAll(m);
  G.settle(m, true, 4000);
  check('the host can count with no votes: no one out', [m.phase, m.cur.accused], ['guess', null]);
}

/* ── The guess, and the points ───────────────────────────────────────── */

// A round played to its guess: the artists vote for the cyclist (caught)
// or for another (not caught); the cyclist votes for an artist.
function toGuess(n, caught, seed = 5) {
  const m = table(n, { turns: 1 }, seed);
  G.start(m, words({ cat: 'Test', word: 'truck', alts: ['lorry'] }));
  seeAll(m);
  drawAll(m);
  const cy = m.cur.cyclist;
  const art = artists(m);
  const scapegoat = art[0];
  for (const id of art) G.vote(m, id, caught ? cy : (id === scapegoat ? art[1] : scapegoat));
  G.vote(m, cy, scapegoat);
  return { m, cy, art, scapegoat };
}

function points(m) {
  return m.cur.ids.map((id) => m.cur.points[id]);
}

{
  const { m, cy, art } = toGuess(4, true);
  check('caught: the cyclist still guesses', [m.phase, m.cur.caught], ['guess', true]);
  check('only the cyclist guesses', G.makeGuess(m, art[0], 'truck'), false);
  G.makeGuess(m, cy, '  The LORRY ');
  check('a guess of another word of the same thing: right at once, no judging', [m.phase, m.cur.right, m.cur.exact], ['result', true, true]);
  check('caught and right: each artist who voted for the cyclist +1; the cyclist +1',
    points(m), m.cur.ids.map((id) => (id === cy ? 1 : 1)));
}

{
  const { m, cy } = toGuess(4, true);
  G.makeGuess(m, cy, '');
  check('no guess: wrong, no judging', [m.phase, m.cur.right], ['result', false]);
  check('caught and wrong: each artist +2 (the vote, and the catch); the cyclist nothing',
    points(m), m.cur.ids.map((id) => (id === cy ? 0 : 2)));
}

{
  const { m, cy, art, scapegoat } = toGuess(4, false);
  check('not caught', [m.cur.accused, m.cur.caught], [scapegoat, false]);
  G.makeGuess(m, cy, 'van');
  check('a guess not the word: the artists judge it', [m.phase, m.cur.guess], ['judge', 'van']);
  check('... the cyclist does not judge', G.judge(m, cy, true), false);
  G.judge(m, art[0], true);
  G.judge(m, art[1], false);
  check('... the judging waits for all the artists', m.phase, 'judge');
  G.judge(m, art[2], true);
  check('... more yes than no: it counts', [m.phase, m.cur.right, m.cur.exact], ['result', true, undefined]);
  check('not caught and right: the cyclist +3; no artist voted for them', points(m), m.cur.ids.map((id) => (id === cy ? 3 : 0)));
}

{
  const { m, cy, art } = toGuess(5, false);
  G.makeGuess(m, cy, 'van');
  G.judge(m, art[0], true);
  G.judge(m, art[1], true);
  G.judge(m, art[2], false);
  G.judge(m, art[3], false);
  check('as many yes as no: it does not count', m.cur.right, false);
  check('not caught and wrong: the cyclist +2', points(m), m.cur.ids.map((id) => (id === cy ? 2 : 0)));
}

{
  // some artists voted for the cyclist, but not enough
  const m = table(5, { turns: 1 }, 9);
  G.start(m, words('cat'));
  seeAll(m);
  drawAll(m);
  const cy = m.cur.cyclist;
  const [x, y, z, w] = artists(m);
  voteAs(m, { [x]: cy, [y]: z, [z]: y, [w]: y, [cy]: y });
  check('three for another, one for the cyclist: the other is out', [m.cur.accused, m.cur.caught], [y, false]);
  G.makeGuess(m, cy, 'cat');
  check('the one artist who saw it gets a point for it anyway', points(m), m.cur.ids.map((id) => (id === cy ? 3 : id === x ? 1 : 0)));
  check('the scores add up the points', m.players.map((p) => p.score), m.players.map((p) => m.cur.points[p.id]));
}

{
  const { m, cy, art } = toGuess(4, false);
  G.leave(m, cy, 9000);
  check('the cyclist away when it is time to guess: no guess', [m.phase, m.cur.guess, m.cur.right], ['result', '', false]);
}

{
  const { m, cy, art } = toGuess(4, true);
  G.makeGuess(m, cy, 'van');
  for (const id of art) G.leave(m, id, 9000);
  check('all the artists away while judging: it does not count', [m.phase, m.cur.right], ['result', false]);
}

/* ── Rounds, the end, again ──────────────────────────────────────────── */

{
  const m = table(3, { rounds: 3, turns: 1 });
  G.start(m, words('cat', 'dog', 'cow', 'pig'));
  const words3 = [];
  for (let r = 1; r <= 3; r++) {
    check(`round ${r}`, [m.phase, m.round], ['reveal', r]);
    words3.push(m.cur.word);
    seeAll(m);
    drawAll(m);
    G.settle(m, true, 1);
    G.makeGuess(m, m.cur.cyclist, '');
    check(`... a picture kept for the gallery`, m.history.length, r);
    G.next(m, words('cat', 'dog', 'cow', 'pig'));
  }
  check('three words, one a round', words3.length, 3);
  check('after the last round: the end', m.phase, 'final');
  const st = G.standings(m);
  check('the standings, best first, places shared by equal scores', st.map((e) => e.place), st.map((e, k) => 1 + st.findIndex((f) => f.score === e.score)));
  check('... from the scores', st.map((e) => e.score), m.players.map((p) => p.score).sort((a, b) => b - a));
  G.toLobby(m);
  check('back to the waiting room: the same players, no scores', [m.phase, m.players.length, m.players.every((p) => p.score === 0)], ['lobby', 3, true]);
  check('again: a new match, round 1', [G.start(m, words('elk')).ok, m.round, m.history.length], [true, 1, 0]);
}

{
  const m = table(3, { rounds: 5 });
  G.start(m, words('cat'));
  seeAll(m);
  drawAll(m);
  G.settle(m, true, 1);
  G.makeGuess(m, m.cur.cyclist, '');
  check('no words left: the match ends early', [G.next(m, () => null).final, m.phase], [true, 'final']);
}

{
  const m = table(4, { rounds: 2 });
  G.start(m, words('cat'));
  seeAll(m);
  drawAll(m);
  G.settle(m, true, 1);
  G.makeGuess(m, m.cur.cyclist, '');
  G.leave(m, m.players[0].id);
  G.leave(m, m.players[1].id);
  check('too few left for another round: the end', [G.next(m, words('dog')).final, m.phase], [true, 'final']);
  G.toLobby(m);
  check('... back in the waiting room only those still here', m.players.length, 2);
}

/* ── What each sees ──────────────────────────────────────────────────── */

{
  const m = table(4, { turns: 1 });
  G.start(m, words({ cat: 'Food', word: 'pancake', alts: ['crepe'] }));
  const cy = m.cur.cyclist;
  const art = artists(m);
  const noWord = (v) => !/pancake|crepe/.test(JSON.stringify(v));
  const noCyclist = (v) => !JSON.stringify(v).includes('cyclist') && !('caught' in v);
  const phases = [];
  const look = () => {
    const pub = G.publicView(m, 0);
    const mine = G.phoneView(m, cy, 0);
    const theirs = G.phoneView(m, art[0], 0);
    phases.push([m.phase, noWord(pub) && noCyclist(pub), noWord(mine), theirs.secret === 'pancake' && noCyclist(theirs)]);
  };
  look();
  seeAll(m);
  look();
  drawAll(m);
  look();
  for (const id of art) G.vote(m, id, cy);
  G.vote(m, cy, art[0]);
  look();
  check('before the guess no one but the artists sees the word, and no one sees who the cyclist is', phases, [
    ['reveal', true, true, true], ['draw', true, true, true], ['vote', true, true, true], ['guess', true, true, true]]);
  check('the cyclist is told they are the cyclist, and the category', [G.phoneView(m, cy, 0).role, G.phoneView(m, cy, 0).cat], ['cyclist', 'Food']);
  check('... an artist, the word', [G.phoneView(m, art[0], 0).role, G.phoneView(m, art[0], 0).secret], ['artist', 'pancake']);
  G.makeGuess(m, cy, 'waffle');
  const v = G.publicView(m, 0);
  check('judging: the guess, the word and the cyclist, for all', [v.guess, v.word, v.cyclist], ['waffle', 'pancake', cy]);
  for (const id of art) G.judge(m, id, false);
  check('the result: the points for all', G.publicView(m, 0).points, m.cur.points);
}

{
  // the votes are secret until they are counted
  const m = table(3, { turns: 1 });
  G.start(m, words('cat'));
  seeAll(m);
  drawAll(m);
  const [a, b] = m.cur.ids;
  G.vote(m, a, b);
  const v = G.publicView(m, 0);
  check('who has voted is seen, not for whom', [v.voted, v.votes, v.tally], [[a], undefined, undefined]);
  check('... a phone sees its own vote', G.phoneView(m, a, 0).myVote, b);
}

/* ── The players' own words ──────────────────────────────────────────── */

// A table in the waiting room, the words the players': counts[k] words
// handed in by player k, "<id><n>" in the category "Cat <ID>".
function ownTable(counts, settings, seed = 1) {
  const m = table(counts.length, Object.assign({ source: 'players' }, settings || {}), seed);
  counts.forEach((n, k) => {
    const id = 'abcdefghij'[k];
    for (let i = 1; i <= n; i++) G.addWord(m, id, 'Cat ' + id.toUpperCase(), id + i);
  });
  return m;
}

// A round played through to its result, no one drawing or voting.
function playRound(m) {
  seeAll(m);
  drawAll(m);
  G.settle(m, true, 1);
  if (m.phase === 'vote') G.settle(m, true, 1);
  G.makeGuess(m, m.cur.cyclist, '');
}

{
  const m = table(3, { source: 'players' });
  check('a word of one\'s own: a category and a word, cleaned as a name is, 24 characters each at most',
    [G.addWord(m, 'a', '  Things\u0007 in   the kitchen and the hall ', ' a  very long   word that goes on and on '), G.wordsOf(m, 'a')],
    [{ ok: true, k: 1 }, [{ k: 1, cat: 'Things in the kitchen an', word: 'a very long word that go' }]]);
  check('... not without a category, or without a word', [G.addWord(m, 'a', ' ', 'cat').why, G.addWord(m, 'a', 'Animals', '\u0007 ').why, G.addWord(m, 'a').why], ['empty', 'empty', 'empty']);
  check('... not from someone who is not in', G.addWord(m, 'x', 'Animals', 'cat').why, 'player');
  G.addWord(m, 'a', 'Animals', 'Giraffe');
  check('... not the same word twice from one player, however it is written', [G.addWord(m, 'a', 'Africa', 'the GIRAFFE').why, G.addWord(m, 'a', 'Zoo', 'giraffé').why], ['same', 'same']);
  check('... but two players may write the same word, and neither is told', [G.addWord(m, 'b', 'Tall things', 'giraffe').ok, G.addWord(m, 'c', 'Zoo', 'Giraffe').ok], [true, true]);
  for (const w of ['owl', 'bee', 'ant']) G.addWord(m, 'a', 'Animals', w);
  check(`... ${G.MAX_OWN} waiting at most`, [G.wordsOf(m, 'a').length, G.addWord(m, 'a', 'Animals', 'elk').why], [G.MAX_OWN, 'full']);
  check('... one taken back makes room for another', [G.takeWord(m, 'a', 1), G.addWord(m, 'a', 'Animals', 'elk').ok, G.wordsOf(m, 'a').length], [true, true, G.MAX_OWN]);
  check('... only one\'s own can be taken back', [G.takeWord(m, 'b', G.wordsOf(m, 'a')[0].k), G.takeWord(m, 'a', 999), G.wordsOf(m, 'a').length], [false, false, G.MAX_OWN]);
  check('words in another alphabet are told apart', [G.addWord(m, 'b', 'Животные', 'кот').ok, G.addWord(m, 'b', 'Животные', 'собака').ok, G.addWord(m, 'b', 'Животные', 'КОТ').why], [true, true, 'same']);
  check('everyone is told how many each has waiting, and no more', G.publicView(m, 0).players.map((p) => p.words), [G.MAX_OWN, 3, 1]);
  check('... a phone sees its own, and no one else\'s', [G.phoneView(m, 'c', 0).mine, /owl|кот|Tall/.test(JSON.stringify(G.phoneView(m, 'c', 0)))], [[{ k: G.wordsOf(m, 'c')[0].k, cat: 'Zoo', word: 'Giraffe' }], false]);
  G.leave(m, 'b');
  check('the words of one who leaves the waiting room go too', [m.own.some((e) => e.by === 'b'), m.own.length], [false, G.MAX_OWN + 1]);
}

{
  const m = ownTable([1, 1, 0, 2]);
  check('to start, every player has handed in a word: who has not', G.canStart(m), { ok: false, why: 'words', missing: ['c'] });
  check('... and the match does not start', [G.start(m, words('cat')).why, m.phase, m.round], ['words', 'lobby', 0]);
  G.leave(m, 'c');
  check('... without them it does', [G.canStart(m).ok, G.start(m, words('cat')).ok, m.phase], [true, true, 'reveal']);
  check('the word is one of the players\', in its writer\'s category, and waits no more',
    [/^[abd]\d$/.test(m.cur.word), m.cur.cat === 'Cat ' + m.cur.by.toUpperCase(), m.cur.word[0] === m.cur.by, m.own.some((e) => e.word === m.cur.word), m.own.length], [true, true, true, false, 3]);
  check('... never the game\'s', m.cur.word !== 'cat', true);
  check('words are handed in and taken back in the waiting room only', [G.addWord(m, 'a', 'Animals', 'yak').why, G.takeWord(m, 'd', G.wordsOf(m, 'd')[0].k)], ['started', false]);
  const t = table(3, {});
  check('with the game\'s words no one needs to hand in any', [G.canStart(t).ok, G.start(t, words('cat')).ok, t.cur.word, t.cur.by], [true, true, 'cat', null]);
}

{
  // whoever wrote the word is never the cyclist; the others are, each as often
  const cyc = { a: 0, b: 0, c: 0, d: 0 };
  let own = 0;
  let cycFirst = 0;
  let byFirst = 0;
  const N = 2400;
  for (let seed = 1; seed <= N; seed++) {
    const m = ownTable([2, 2, 2, 2], { rounds: 1 }, seed);
    G.start(m, words('cat'));
    if (m.cur.cyclist === m.cur.by) own++;
    if (m.cur.order[0] === m.cur.cyclist) cycFirst++;
    if (m.cur.order[0] === m.cur.by) byFirst++;
    if (m.cur.by === 'a') cyc[m.cur.cyclist]++;
  }
  const mine = cyc.b + cyc.c + cyc.d;
  check(`over ${N} matches the one who wrote the word is never the cyclist`, [own, cyc.a], [0, 0]);
  check('... each of the others as often as another (within 5 points of a third)', ['b', 'c', 'd'].map((id) => Math.abs(cyc[id] / mine - 1 / 3) < 0.05), [true, true, true]);
  check('... and the cyclist draws first in a quarter of the rounds, as does the writer (within 3 points)',
    [Math.abs(cycFirst / N - 0.25) < 0.03, Math.abs(byFirst / N - 0.25) < 0.03], [true, true]);
}

{
  // the cyclist is drawn first, among everyone, and the word then among the
  // others' words: a player with no words left is out cycling as often as
  // one with some. (Drawn the other way round, the writer first, such a
  // player would be the cyclist in a third of the rounds of four.)
  const N = 2400;
  let rounds = 0;
  let none = 0;
  for (let seed = 1; seed <= N; seed++) {
    const m = ownTable([2, 2, 2, 1], { rounds: 2 }, seed);
    G.start(m, words('cat'));
    playRound(m);
    m.own = m.own.filter((e) => e.by !== 'd');   // d's one word played, or as good as
    if (!G.next(m, words('cat')).ok || m.phase !== 'reveal') continue;
    rounds++;
    if (m.cur.cyclist === 'd') none++;
  }
  check(`over ${N} rounds of four, one of them with no words left: that one is the cyclist in a quarter of them, as anyone (within 3 points)`,
    [rounds, Math.abs(none / rounds - 0.25) < 0.03], [N, true]);
}

{
  // the writer is picked among the players, not among the words: writing
  // more words does not make one safe more often
  const by = { a: 0, b: 0, c: 0 };
  const N = 3000;
  for (let seed = 1; seed <= N; seed++) {
    const m = ownTable([5, 1, 1], { rounds: 1 }, seed);
    G.start(m, words('cat'));
    by[m.cur.by]++;
  }
  check('a round takes the word of a player picked at random: one with five words as often as one with one (within 4 points of a third)',
    Object.values(by).map((n) => Math.abs(n / N - 1 / 3) < 0.04), [true, true, true]);
}

{
  const m = ownTable([1, 1, 1], { rounds: 5 });
  check('three players with a word each: enough for one round', G.ownRounds(m), { least: 1, most: 1 });
  G.start(m, words('cat'));
  playRound(m);
  const v = G.publicView(m, 0);
  check('... after which two have words waiting, and the match ends there: one of the two would know whose word it was',
    [G.writers(m, ['a', 'b', 'c']).length, G.more(m), v.more, G.next(m, words('cat')).why, m.phase, m.round], [2, false, false, 'words', 'final', 1]);
  G.toLobby(m);
  check('... the words not played wait for the next match, and to start it everyone hands in one again', [m.own.length, G.canStart(m).why, G.canStart(m).missing.length], [2, 'words', 1]);
  const who = G.canStart(m).missing[0];
  check('... a word that has been played is not handed in again', [G.addWord(m, who, 'Cat', who + '1').why, G.addWord(m, who, 'Cat', 'new').ok, G.start(m, words('cat')).ok], ['used', true, true]);
}

{
  check('the rounds the words are enough for: at the least and at the most',
    [[2, 2, 2], [1, 2, 3], [3, 3, 3, 3], [1, 1, 1, 1, 1], [5, 5, 5]].map((n) => G.ownRounds(ownTable(n, { rounds: 10 }))),
    [{ least: 2, most: 4 }, { least: 1, most: 4 }, { least: 6, most: 10 }, { least: 3, most: 3 }, { least: 5, most: 10 }]);
  check('... no more than the rounds set', G.ownRounds(ownTable([5, 5, 5], { rounds: 4 })), { least: 4, most: 4 });
  check('... none with words from fewer than three', G.ownRounds(ownTable([4, 4, 0])), { least: 0, most: 0 });
  const away = ownTable([2, 2, 2, 2], { rounds: 10 });
  away.players[3].online = false;
  check('... the words of a player who is away are not counted', G.ownRounds(away), { least: 2, most: 4 });
  // every match within them, and both ends met
  const seen = new Set();
  let outside = 0;
  let twoWriters = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const m = ownTable([2, 2, 2], { rounds: 10 }, seed);
    const est = G.ownRounds(m);
    G.start(m, words('cat'));
    for (;;) {
      playRound(m);
      const before = G.writers(m, ['a', 'b', 'c']).length;
      const r = G.next(m, words('cat'));
      if (r.final) break;
      if (before < G.OWN_WRITERS) twoWriters++;
    }
    seen.add(m.round);
    if (m.round < est.least || m.round > est.most) outside++;
  }
  check('400 matches of three players with two words each: 2 to 4 rounds, every number met', [[...seen].sort(), outside], [[2, 3, 4], 0]);
  check(`... never a round with fewer than ${G.OWN_WRITERS} players' words to draw from`, twoWriters, 0);
}

{
  // the words of a player who is away wait for them
  let theirs = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const m = ownTable([1, 1, 1, 3], { rounds: 3 }, seed);
    G.start(m, words('cat'));
    m.players[3].online = false;
    playRound(m);
    const r = G.next(m, words('cat'));
    if (!r.final && m.cur.by === 'd') theirs++;
  }
  check('a round is never drawn from the words of a player who is away', theirs, 0);
}

{
  // two players wrote the same word: it is played once
  let twice = 0;
  let rounds = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const m = table(4, { source: 'players', rounds: 10 }, seed);
    for (const id of ['a', 'b', 'c', 'd']) {
      G.addWord(m, id, 'Animals', 'Giraffe');
      G.addWord(m, id, 'Things', id + ' thing');
    }
    G.start(m, words('cat'));
    const had = [];
    for (;;) {
      had.push(G.fold(m.cur.word));
      playRound(m);
      if (G.next(m, words('cat')).final) break;
    }
    rounds += had.length;
    if (new Set(had).size !== had.length) twice++;
  }
  check('a word that two players wrote is played once', [twice, rounds > 300], [0, true]);
}

{
  // what each sees of the players' own words
  const m = ownTable([2, 2, 2, 2], { rounds: 3, turns: 1, custom: 'secret list\nof the host' });
  G.start(m, words('cat'));
  const cy = m.cur.cyclist;
  const by = m.cur.by;
  const other = m.cur.ids.find((id) => id !== cy && id !== by);
  const waiting = m.own.map((e) => e.word);
  const early = [];
  const look = () => {
    const views = [G.publicView(m, 0), ...m.cur.ids.map((id) => G.phoneView(m, id, 0))];
    early.push([m.phase,
      views.some((v) => 'by' in v),
      views.some((v) => JSON.stringify(v).includes('secret list')),
      // a word still waiting is on its writer's phone only
      m.cur.ids.some((id) => waiting.some((w) => w[0] !== id && JSON.stringify(G.phoneView(m, id, 0)).includes('"' + w + '"'))),
      JSON.stringify(G.phoneView(m, cy, 0)).includes(m.cur.word)]);
  };
  look();
  seeAll(m);
  look();
  drawAll(m);
  look();
  for (const id of m.cur.ids) G.vote(m, id, id === cy ? other : cy);
  look();
  check('before the result no one is told who wrote the word, nor anyone else\'s waiting words, nor the host\'s list; the cyclist not the word',
    early, ['reveal', 'draw', 'vote', 'guess'].map((ph) => [ph, false, false, false, false]));
  check('... the one who wrote it has it on their card like the others', [G.phoneView(m, by, 0).role, G.phoneView(m, by, 0).secret, G.phoneView(m, other, 0).secret], ['artist', m.cur.word, m.cur.word]);
  G.makeGuess(m, cy, '');
  const v = G.phoneView(m, other, 0);
  check('the result tells who wrote the word, and whether a round follows', [v.by, v.more, m.history[0].by], [by, true, by]);
  const g = table(3, { custom: 'secret list' });
  G.start(g, words('cat'));
  check('with the game\'s words: no writer, and the host\'s list stays with the host', [G.phoneView(g, 'a', 0).mine, JSON.stringify(G.publicView(g, 0)).includes('secret')], [[], false]);
}

{
  const m = ownTable([2, 2, 2, 2], { rounds: 2 });
  G.start(m, words('cat'));
  playRound(m);
  G.next(m, words('cat'));
  playRound(m);
  check('the rounds set played: the end, with words still waiting', [G.more(m), G.next(m, words('cat')).final, m.phase, m.own.length], [false, true, 'final', 6]);
  m.players[0].online = false;
  G.toLobby(m);
  check('back in the waiting room: the words of those still here, and of no one who is gone', [m.own.every((e) => e.by !== 'a'), m.own.length > 0, m.own.length === m.own.filter((e) => G.player(m, e.by)).length], [true, true, true]);
}

/* ── Random matches ──────────────────────────────────────────────────── */

{
  let steps = 0;
  const broken = new Set();
  const bad = (what) => broken.add(what);
  for (let seed = 1; seed <= 300; seed++) {
    const rnd = G.rng(seed * 7919);
    const pick = (list) => list[Math.floor(rnd() * list.length)];
    const n = 3 + Math.floor(rnd() * 8);
    const own = seed % 2 === 0;
    const m = table(n, { rounds: 1 + Math.floor(rnd() * 3), turns: 1 + Math.floor(rnd() * 3), ink: pick(['little', 'some', 'lots']), timer: pick([0, 20]), source: own ? 'players' : 'game' }, seed);
    const ids = m.players.map((p) => p.id);
    if (own) {
      // one to three words each, some of them another player's too
      for (const id of ids) for (let k = 1 + Math.floor(rnd() * 3); k > 0; k--) G.addWord(m, id, 'Cat ' + id, pick(['cat', 'ice cream', id + k, id + k + 'x']));
    }
    G.start(m, words('cat', 'dog', { cat: 'Test', word: 'ice cream', alts: ['icecream'] }, 'hen', 'yak', 'emu'));
    if (m.phase === 'lobby') bad('did not start (seed ' + seed + ')');
    let t = 0;
    let pointsSum = 0;
    for (let k = 0; k < 4000 && m.phase !== 'final'; k++) {
      steps++;
      t += Math.floor(rnd() * 3000);
      const id = pick(ids);
      const roll = rnd();
      try {
        if (roll < 0.03) G.leave(m, id, t);
        else if (roll < 0.06) G.join(m, { id });
        else if (m.phase === 'reveal') G.seen(m, id, t);
        else if (m.phase === 'draw') {
          const who = m.cur.who;
          const r2 = rnd();
          if (r2 < 0.3) G.strokeBegin(m, who, rnd() * 1200 - 100, rnd() * 1200 - 100);
          else if (r2 < 0.7) G.strokeMore(m, who, [rnd() * 1000, rnd() * 1000, rnd() * 1000, rnd() * 1000]);
          else if (r2 < 0.8) G.undo(m, who);
          else if (r2 < 0.9) G.endTurn(m, who, 'done', t);
          else G.tick(m, t);
          if (m.cur && m.phase === 'draw' && (m.cur.ink < 0 || m.cur.ink > m.cur.inkFull)) bad('ink out of bounds');
        } else if (m.phase === 'vote') G.vote(m, id, pick(G.candidates(m, id).concat([id])));
        else if (m.phase === 'guess') G.makeGuess(m, m.cur.cyclist, pick(['', 'cat', 'ICE-CREAM', 'xyz']));
        else if (m.phase === 'judge') G.judge(m, id, rnd() < 0.5);
        else if (m.phase === 'result') {
          pointsSum += Object.values(m.cur.points).reduce((a, b) => a + b, 0);
          if (rnd() < 0.5) {
            const waiting = G.writers(m, m.players.filter((p) => p.online).map((p) => p.id)).length;
            const r = G.next(m, words('owl', 'bee', 'ant', 'elk'));
            if (own && !r.final && waiting < G.OWN_WRITERS) bad('a round with the words of fewer than three');
          }
        }
        if (rnd() < 0.02 && m.phase !== 'result' && m.phase !== 'final') G.settle(m, true, t);
      } catch (e) {
        bad('threw: ' + e.message);
      }
      // what must always hold
      if (!['reveal', 'draw', 'vote', 'guess', 'judge', 'result', 'final'].includes(m.phase)) bad('phase ' + m.phase);
      const c = m.cur;
      if (c) {
        if (c.order.length !== c.ids.length || c.ids.some((id) => !c.order.includes(id))) bad('an order that is not the players of the round');
        if (own !== !!c.by) bad(own ? 'a word that no player wrote' : 'a writer for one of the game\'s words');
        if (c.by && c.by === c.cyclist) bad('the writer of the word is the cyclist');
        if (c.by && !c.ids.includes(c.by)) bad('a word of a player who is not in the round');
        // (the game's words here come from a picker that repeats itself)
        if (own && m.history.filter((h) => G.fold(h.word) === G.fold(c.word) && h.n !== c.n).length) bad('a word of the players\' played twice');
        for (const s of c.strokes) if (!s.pts.every((v) => Number.isInteger(v) && v >= 0 && v <= 1000)) bad('a point off the board');
        if (m.phase === 'draw' && !(c.turn >= 0 && c.turn < c.turns)) bad('a turn out of range');
        if (m.phase === 'draw' && c.who !== c.order[c.turn % c.order.length]) bad('the wrong player drawing');
        for (const view of [G.publicView(m, t), ...ids.map((x) => G.phoneView(m, x, t))]) {
          const early = ['reveal', 'draw', 'vote', 'guess'].includes(m.phase);
          if (early && 'cyclist' in view) bad('the cyclist shown early');
          if (early && 'by' in view) bad('the writer shown early');
          if (view.mine && view.mine.length !== m.own.filter((e) => e.by === view.you).length) bad('a phone with words that are not its own');
          if (early && view.word !== undefined) bad('the word shown early');
          if (early && view.you === c.cyclist && view.secret) bad('the word on the cyclist\'s phone');
        }
      }
      const total = m.players.reduce((a, p) => a + p.score, 0);
      if (m.phase === 'final' || m.phase === 'reveal') {
        if (total !== m.history.reduce((a, h) => a + Object.values(h.points).reduce((x, y) => x + y, 0), 0)) bad('scores not the sum of the points');
      }
    }
    if (m.phase !== 'final') bad('a match that never ended (seed ' + seed + ')');
  }
  check(`300 random matches, ${steps} random steps: always within the rules`, [...broken], []);
}

/* ── The words ───────────────────────────────────────────────────────── */

{
  const cats = W.CATS;
  check('13 categories, each in Swedish and English', [cats.length, cats.every((c) => c.sv && c.en)], [13, true]);
  const short = cats.filter((c) => c.words.length < 25).map((c) => c.id);
  check('... each with at least 25 words', short, []);
  const problems = [];
  for (const c of cats) {
    for (const lang of [0, 1]) {
      const keys = new Map();
      for (const w of c.words) {
        const list = w[lang];
        if (!list.length || list.some((x) => !x || x !== x.trim() || /[|;]/.test(x))) problems.push(`${c.id}: ${JSON.stringify(w)}`);
        if (list[0].length > 22) problems.push(`${c.id}: too long for the card: ${list[0]}`);
        for (const x of list) {
          const k = G.fold(x);
          if (keys.has(k) && keys.get(k) !== w) problems.push(`${c.id}: "${x}" twice`);
          keys.set(k, w);
        }
      }
    }
  }
  check('every word: some text, no stray separators, short enough, no two alike in a category', problems, []);
  check(`${W.count()} words in all`, W.count() >= 350, true);

  const rnd = G.rng(11);
  const pickSv = W.picker('sv', ['animals'], '', [], G.fold);
  const w = pickSv(rnd, []);
  check('the picker: a word of the categories chosen, in the language chosen', [w.cat, w.catId, cats[0].words.some((x) => x[0][0] === w.word)], ['Djur', 'animals', true]);
  const pickEn = W.picker('en', ['animals'], '', [], G.fold);
  check('... in English', pickEn(rnd, []).cat, 'Animals');
  const all = cats[0].words.map((x) => G.fold(x[1][0]));
  const allButOne = all.slice(1);
  check('... never a word used in this match', pickEn(rnd, allButOne).word, cats[0].words[0][1][0]);
  check('... nor, while there are others, one used in the last games', W.picker('en', ['animals'], '', allButOne, G.fold)(rnd, []).word, cats[0].words[0][1][0]);
  check('... but those, once nothing else is left', !!W.picker('en', ['animals'], '', all, G.fold)(rnd, []), true);
  check('... and nothing once every word is used', pickEn(rnd, all), null);
  check('own words: one a line or by commas, their other words by slashes, each once',
    W.ownList('Rocket ship / rocket\n\n  moon, Moon; sun'), [['Rocket ship', 'rocket'], ['moon'], ['sun']]);
  const pickOwn = W.picker('en', [], 'kayak/canoe', [], G.fold);
  check('... a category of their own', pickOwn(rnd, []), { cat: 'Our own words', catId: 'own', word: 'kayak', alts: ['canoe'] });
  check('... in Swedish too', W.picker('sv', [], 'kajak', [], G.fold)(rnd, []).cat, 'Egna ord');
  check('... at most 300, of 30 characters', [W.ownList(Array.from({ length: 400 }, (_, k) => 'w' + k).join('\n')).length, W.ownList('x'.repeat(50))[0][0].length], [300, 30]);
}

console.log(`\n${checks - failures.length}/${checks} checks passed`);
if (failures.length) {
  console.log('failed:\n  ' + failures.join('\n  '));
  process.exit(1);
}

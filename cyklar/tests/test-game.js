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
const B = require(path.join(__dirname, '../js/cyklar-board.js'));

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
{
  // the host's own words, and the players', may be in any alphabet
  const same = [['кот', 'КОТ'], ['ёж', 'Еж'], ['γάτα', 'ΓΑΤΑ'], ['λαγός', 'ΛΑΓΟΣ'], ['λαγός', 'λαγοσ'], ['猫', '猫'], ['ねこ', ' ねこ! '], ['고양이', '고양이'], ['बिल्ली', 'बिल्ली'],
    ['قِطّ', 'قط'], ['חָתוּל', 'חתול'], ['แมว', 'แมว'], ['smørrebrød', 'Smørrebrød'], ['Straße 7', 'straße-7'], ['🦊', '🦊'], ['?!', '?!']];
  check('a guess in another alphabet counts when it is the word, in other case and without its accents or points', same.filter(([w, g]) => !G.guessMatches(g, w, [])), []);
  const other = [['кот', 'кит'], ['猫', '犬'], ['ねこ', 'いぬ'], ['बिल्ली', 'बल्ला'], ['고양이', '강아지'], ['แมว', 'หมา'], ['🦊', '🐻'], ['🦊', ''], ['🦊', '!'], ['кот', 'cat'], ['cat', 'кот'], ['cat', '?']];
  check('... and not when it is another', other.filter(([w, g]) => G.guessMatches(g, w, [])), []);
}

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
  const faceOf = (lines) => (G.profile(m, 'a', { avatar: lines }), G.player(m, 'a').avatar);
  check('a drawn face: 800 lines and 1600 points at most, every point an integer on the board',
    (() => {
      const face = faceOf(Array.from({ length: 1000 }, (_, k) => [k * 30.4, -5, 2000, 'x', 3.6, 7]));
      const flat = face.flat();
      return [face.length <= 800, flat.length, faceOf(Array.from({ length: 1000 }, () => [5, 5])).length, flat.every((v) => Number.isInteger(v) && v >= 0 && v <= 1000), face[0]];
    })(), [true, 3200, 800, true, [0, 0, 1000, 0, 4, 7]]);
  const hair = Array.from({ length: 120 }, (_, k) => Array.from({ length: 20 }, (_x, i) => (i % 2 ? 50 * i : 8 * k)));
  check('... one of 120 lines is kept whole', JSON.stringify(faceOf(hair)) === JSON.stringify(hair), true);
  check('a face that is not a list is none', (G.profile(m, 'b', { avatar: 'evil' }), G.player(m, 'b').avatar), null);
}

{
  // back after a while with no contact: what was said of oneself meanwhile was not heard
  const m = table(3);
  const a = () => { const p = G.player(m, 'a'); return [p.name, p.color, p.avatar, p.ready]; };
  const was = a();
  const said = { id: 'a', name: 'Anna', color: G.COLOURS[7], avatar: [[1, 2, 3, 4]], ready: true };
  check('back in the game, a phone whose player is done with the name, the colour and the face is heard', [G.join(m, said).back, a()], [true, ['Anna', G.COLOURS[7], [[1, 2, 3, 4]], true]]);
  G.join(m, { id: 'a', name: 'Ann', color: G.COLOURS[8], avatar: null, ready: false });
  check('... one that is still choosing is not, yet', a(), ['Anna', G.COLOURS[7], [[1, 2, 3, 4]], true]);
  G.join(m, { id: 'a' });
  check('... nor does one that says nothing of itself lose anything', a(), ['Anna', G.COLOURS[7], [[1, 2, 3, 4]], true]);
  G.join(m, { id: 'a', name: '', color: G.COLOURS[1], avatar: null, ready: true });
  check("... and no one is left without a name, or gets another's colour", a(), ['Anna', G.COLOURS[7], null, true]);
  G.profile(m, 'b', { name: 'anna' });
  check('... a name with a number after it stays as it is', [G.player(m, 'b').name, (G.join(m, { id: 'b', name: 'anna', ready: true }), G.player(m, 'b').name)], ['anna 2', 'anna 2']);
  check('(before that the name was another)', was[0], 'Player A');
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
  check('... one who was in comes back', [G.join(m, { id: 'b', name: 'B' }).back, m.players.length], [true, 3]);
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
  G.strokeBegin(m, who, 0, 0);
  G.strokeMore(m, who, [883, 0]);
  check('... no more than it took: a dot with the last 5 units of ink, which would cost 12, gives back 5', [m.cur.ink, (G.strokeBegin(m, who, 9, 9), m.cur.ink), (G.undo(m, who), m.cur.ink)], [5, 0, 5]);
  G.strokeBegin(m, who, 500, 500);
  G.undo(m, who);
  G.undo(m, who);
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

/* ── The ink, on the phone and in the rules ──────────────────────────── */

{
  // The phone says when the ink is out, by its own reckoning (the pad of
  // cyklar-board.js); the turn is ended by the rules', from the points that
  // they are sent. Both must say so at once, whatever is drawn. Here turns
  // are drawn with the pad itself, on a stand-in for a canvas `side` pixels
  // wide: lines this way and that, sent in pieces, taken back now and then,
  // and by phones that lose their contact and take the ink from a view.
  const real = globalThis.setTimeout;
  const rnd = G.rng(4711);
  const far = [];
  let turns = 0;
  let out = 0;
  let undone = 0;
  let backs = 0;
  for (const side of [343, 700]) {
    for (const ink of ['little', 'some', 'lots']) {
      const m = table(3, { ink, timer: 0, turns: 9, rounds: 99 }, 5 + side);
      G.start(m, words('cat'));
      seeAll(m);
      for (let k = 0; k < 250; k++) {
        if (m.phase !== 'draw') { toResult(m); G.next(m, words('cat')); seeAll(m); }
        const who = m.cur.who;
        let left = m.cur.ink;
        let mine = [];
        let send = null;
        const on = {};
        const fire = (type, x, y) => on[type].forEach((f) => f({ preventDefault() {}, pointerId: 1, isPrimary: true, clientX: x, clientY: y }));
        const canvas = { addEventListener: (type, f) => { (on[type] = on[type] || []).push(f); }, getBoundingClientRect: () => ({ left: 0, top: 0, width: side, height: side }), setPointerCapture() {} };
        globalThis.setTimeout = (f) => { send = f; return 1; };
        const pad = new B.Pad(canvas, {
          ink: () => left,
          onBegin: (x, y, pts) => { mine.push(pts); G.strokeBegin(m, who, x, y); },
          onMove: (p) => G.strokeMore(m, who, p),
          onEnd: () => G.strokeEnd(m, who, 0),
          onInk: (n) => { left = n; },
        });
        for (let n = 0; left > 0 && n < 60; n++) {
          let x = side * rnd();
          let y = side * rnd();
          let a = rnd() * 6.28;
          fire('pointerdown', x, y);
          for (let gone = 0, i = 0, len = 10 + rnd() * side; gone < len; i++) {
            const d = 1 + rnd() * 9;
            a += (rnd() - 0.5) * 0.7;
            x = Math.max(0, Math.min(side, x + Math.cos(a) * d));
            y = Math.max(0, Math.min(side, y + Math.sin(a) * d));
            gone += d;
            fire('pointermove', x, y);
            if (i % 3 === 2 && send) { const f = send; send = null; f(); }
            if (!left && rnd() < 0.5) break;
          }
          fire('pointerup', x, y);
          if (Math.abs(left - m.cur.ink) > 1e-6) far.push([side, ink, left, m.cur.ink]);
          if (rnd() < 0.25) {
            mine.pop();
            left = G.inkLeft ? G.inkLeft(m.cur.inkFull, mine) : Math.min(m.cur.inkFull, left + B.inkOf(m.cur.strokes[m.cur.strokes.length - 1].pts));
            G.undo(m, who);
            undone++;
            if (Math.abs(left - m.cur.ink) > 1e-6) far.push([side, ink, left, m.cur.ink, 'taken back']);
          }
          if (rnd() < 0.1) {
            pad.cancel();
            const v = JSON.parse(JSON.stringify(G.phoneView(m, who, 0)));
            left = v.ink;
            mine = G.strokesOf(m).filter((s) => s.id === who && s.turn === v.turn).map((s) => s.pts);
            backs++;
          }
        }
        globalThis.setTimeout = real;
        turns++;
        if (!left && !m.cur.ink) out++;
        G.endTurn(m, who, 'done', 0);
      }
    }
  }
  check(`${turns} turns drawn until the phone says that the ink is out: it is out in the rules too`, [out, turns], [turns, 1500]);
  check(`... and after every line the two have the same ink left, with ${undone} lines taken back and ${backs} phones back in the middle of a turn`, [far.slice(0, 3), undone > 1000 && backs > 400], [[], true]);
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

/* ── Time to vote, guess and judge ───────────────────────────────────── */

{
  const m = table(4, { turns: 1, timer: 0, think: 30 });
  G.start(m, words('cat'));
  seeAll(m, 1000);
  check('the time to vote, guess and judge is a setting of its own: the turns have no clock for that', m.cur.deadline, null);
  while (m.phase === 'draw') G.endTurn(m, m.cur.who, 'done', 9000);
  check('the votes have it, from the end of the last turn', [m.phase, m.cur.deadline, G.publicView(m, 19000).left], ['vote', 39000, 20000]);
  const cy = m.cur.cyclist;
  const [x, y] = artists(m);
  G.vote(m, x, y, 12000);
  G.vote(m, y, x, 13000);
  check('... a vote does not start it afresh', m.cur.deadline, 39000);
  check('... not yet at its end', [G.tick(m, 38999), m.phase, m.cur.ballot], [false, 'vote', 1]);
  check('... at its end the votes that are in are counted; a second ballot has the time anew',
    [G.tick(m, 39000), m.phase, m.cur.ballot, m.cur.among.slice().sort(), m.cur.deadline], [true, 'vote', 2, [x, y].sort(), 69000]);
  check('... with none in, no one is out; and the guess has its time', [G.tick(m, 69000), m.phase, m.cur.accused, m.cur.caught, m.cur.deadline], [true, 'guess', null, false, 99000]);
  G.makeGuess(m, cy, 'lynx', 80000);
  check('... as has the judging, from the guess', [m.phase, m.cur.deadline], ['judge', 110000]);
  G.judge(m, x, true, 90000);
  check('... at its end those who have answered decide', [G.tick(m, 109999), G.tick(m, 110000), m.phase, m.cur.right], [false, true, 'result', true]);
  check('a result has no clock', [m.cur.deadline, G.tick(m, 1e12), m.phase], [null, false, 'result']);
}

{
  const m = table(3, { turns: 1, timer: 45, think: 20 });
  G.start(m, words('cat', 'dog'));
  seeAll(m, 0);
  check('... and the clock of a turn is as it was', m.cur.deadline, 45000);
  while (m.phase === 'draw') G.endTurn(m, m.cur.who, 'done', 1000);
  for (const id of m.cur.ids) G.vote(m, id, id === m.cur.cyclist ? artists(m)[0] : m.cur.cyclist, 2000);
  check('the last vote is in: counted at once, and the guess has its time from then', [m.phase, m.cur.deadline], ['guess', 22000]);
  check('a guess that has not come when its time is up is none', [G.tick(m, 22000), m.phase, m.cur.guess, m.cur.right], [true, 'result', '', false]);
  G.next(m, words('dog'));
  seeAll(m, 30000);
  while (m.phase === 'draw') G.endTurn(m, m.cur.who, 'done', 31000);
  G.settle(m, true, 32000);
  G.makeGuess(m, m.cur.cyclist, 'wolf', 33000);
  check('... and a guess that nobody has judged by then does not count', [m.phase, G.tick(m, 53000), m.phase, m.cur.right], ['judge', true, 'result', false]);
}

{
  const m = table(3, { turns: 1, timer: 45, think: 0 });
  G.start(m, words('cat'));
  seeAll(m, 0);
  while (m.phase === 'draw') G.endTurn(m, m.cur.who, 'done', 1000);
  const none = [[m.phase, m.cur.deadline, G.publicView(m, 5).left]];
  G.settle(m, true, 2000);
  none.push([m.phase, m.cur.deadline]);
  G.makeGuess(m, m.cur.cyclist, 'wolf', 3000);
  none.push([m.phase, m.cur.deadline]);
  check('with no such time none of them has a clock, though the turns had one', [none, G.tick(m, 1e12)], [[['vote', null, null], ['guess', null], ['judge', null]], false]);
  check('... as it is unless it is asked for', G.DEFAULTS.think, 0);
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

{
  // whether a round follows is said before it is asked for, and why not
  const say = (m, pick) => { const v = G.publicView(m, 0, pick); return [v.more, v.ends]; };
  const end = (m) => { const v = G.publicView(m, 0); return [m.phase, v.early, G.unpack(JSON.parse(JSON.stringify(G.pack(m, 0))), 1, 0).early]; };
  const one = table(4, { rounds: 2 });
  G.start(one, words('cat'));
  toResult(one);
  check('after a round that is not the last: another follows', say(one), [true, null]);
  G.leave(one, 'a');
  check('... with three left too', say(one), [true, null]);
  G.leave(one, 'b');
  check('... not with two: too few are left', say(one), [false, 'few']);
  G.join(one, { id: 'new' });
  check('... nor with one more who is still choosing a name, as they are dealt no cards', say(one), [false, 'few']);
  G.join(one, { id: 'b' });
  check('... but again when one of them is back', say(one), [true, null]);
  G.next(one, words('dog'));
  toResult(one);
  check('after the last round: none, as all of them are played', say(one), [false, 'rounds']);
  G.next(one, words('dog'));
  check('... and the end says nothing of it', end(one), ['final', null, null]);

  const pick = W.picker('en', [], 'moon\nsun', [], G.wordKey || G.fold);
  const two = table(3, { rounds: 5 });
  G.start(two, pick);
  toResult(two);
  check('two words of the host\'s own and five rounds: another follows the first', say(two, pick), [true, null]);
  G.next(two, pick);
  toResult(two);
  check('... and none the second: there are no words left', say(two, pick), [false, 'words']);
  check('... and being asked costs the picker nothing, nor the match its chances', [say(two, pick), two.used.length], [[false, 'words'], 2]);
  G.next(two, pick);
  check('... the end keeps why it came early', end(two), ['final', 'words', 'words']);
  G.toLobby(two);
  check('... until the next match', [two.early, (G.start(two, words('cat')), two.early)], [null, null]);

  const few = table(3, { rounds: 5 });
  G.start(few, words('cat'));
  toResult(few);
  G.leave(few, 'a');
  G.next(few, words('dog'));
  check('... too few left: said at the end too', end(few), ['final', 'few', 'few']);
  const o = JSON.parse(JSON.stringify(G.pack(few, 0)));
  check('... a match kept by an earlier version of the page has nothing of it, and one with nonsense there is none',
    [(delete o.early, G.unpack(o, 1, 0).early), (o.early = 'bored', G.unpack(o, 1, 0))], [null, null]);
}

/* ── Joining during a game ───────────────────────────────────────────── */

// The round that is on, played to its result: no one votes, no one guesses.
function toResult(m) {
  if (m.phase === 'reveal') seeAll(m);
  drawAll(m);
  if (m.phase === 'vote') G.settle(m, true, 1);
  if (m.phase === 'vote') G.settle(m, true, 1);
  if (m.phase === 'guess') G.makeGuess(m, m.cur.cyclist, '');
}

{
  const m = table(3, { rounds: 3, turns: 1 });
  G.start(m, words('cat', 'dog', 'cow'));
  const before = m.players.map((p) => p.late);
  const r = G.join(m, { id: 'z', name: 'Zoe' });
  check('one who comes during a game joins it', [r.ok, r.back, m.players.length, before, G.player(m, 'z').late], [true, false, 4, [false, false, false], true]);
  check('... but is not in the round that is on', [m.cur.ids.includes('z'), G.phoneView(m, 'z', 0).role, G.phoneView(m, 'z', 0).secret], [false, undefined, undefined]);
  check('... which everyone is told', G.publicView(m, 0).players.map((p) => p.late), [false, false, false, true]);
  check('... sees no card, has no turn and no vote', [G.seen(m, 'z', 1), (seeAll(m), m.phase), m.cur.order.length], [false, 'draw', 3]);
  drawAll(m);
  check('... and is waited for by no one', [G.vote(m, 'z', 'a'), (voteAs(m, { a: 'b', b: 'c', c: 'b' }), m.phase)], [false, 'guess']);
  G.makeGuess(m, m.cur.cyclist, '');
  check('... no points, and no place in the standings yet', [m.cur.points.z, G.standings(m).map((e) => e.id).sort()], [undefined, ['a', 'b', 'c']]);
  G.next(m, words('dog'));
  check('the next round is dealt to them too', [m.cur.ids.includes('z'), G.player(m, 'z').late, m.cur.order.length], [true, false, 4]);
  check('... and they are in the standings', G.standings(m).length, 4);
  check('... with a role as anyone', ['artist', 'cyclist'].includes(G.phoneView(m, 'z', 0).role), true);
}

{
  const m = table(3, { rounds: 5, turns: 1 });
  G.start(m, words('cat', 'dog'));
  G.join(m, { id: 'z' });
  toResult(m);
  G.next(m, words('dog'));
  check('one still choosing a name is not dealt in', [m.cur.ids.includes('z'), G.player(m, 'z').late], [false, true]);
  G.profile(m, 'z', { name: 'Zoe' });
  toResult(m);
  G.next(m, words('cow'));
  check('... until they have one', m.cur.ids.includes('z'), true);
  G.leave(m, 'z');
  check('... from then on their place is kept while they are away', [m.players.length, G.player(m, 'z').online], [4, false]);
}

{
  const m = table(9, { rounds: 5, turns: 1 });
  G.start(m, words('cat'));
  G.join(m, { id: 'z', name: 'Zoe' });
  check('ten players at most during a game too', [m.players.length, G.join(m, { id: 'y', name: 'Yan' })], [10, { ok: false, why: 'full' }]);
  G.leave(m, 'z');
  check('one who came late and goes before playing leaves the seat free', [m.players.length, G.join(m, { id: 'y', name: 'Yan' }).ok], [9, true]);
  G.leave(m, 'a');
  check('... a player of the round does not', [m.players.length, G.join(m, { id: 'x', name: 'X' })], [10, { ok: false, why: 'full' }]);
}

{
  // with too few left, one who came late makes them enough
  const m = table(3, { rounds: 5, turns: 1 });
  G.start(m, words('cat'));
  toResult(m);
  G.leave(m, 'a');
  G.join(m, { id: 'z', name: 'Zoe' });
  G.next(m, words('dog'));
  check('two of the round and one who came late: another round', [m.phase, m.cur.ids], ['reveal', ['b', 'c', 'z']]);
  G.join(m, { id: 'y', name: 'Yan' });
  G.toLobby(m);
  check('back in the waiting room no one is late', m.players.map((p) => [p.id, p.late]), [['b', false], ['c', false], ['z', false], ['y', false]]);
}

/* ── Leaving for good, and being taken out ───────────────────────────── */

{
  const m = table(5, { rounds: 3, turns: 1, timer: 45 });
  G.start(m, words('cat', 'dog'));
  seeAll(m, 0);
  const state = (id) => { const p = G.publicView(m, 0).players.find((q) => q.id === id); return [p.online, p.out]; };
  const p = m.cur.who;
  G.leave(m, p, 5000, true);
  check('one who leaves for good is away, and not looked for', state(p), [false, true]);
  check('... their turn goes by', [m.cur.who !== p, m.events.filter((e) => e.type === 'turnEnd').map((e) => e.why)], [true, ['away']]);
  const q = m.cur.order.find((id) => id !== p && id !== m.cur.who);
  G.leave(m, q, 6000);
  check('... a phone that lost its contact is', state(q), [false, false]);
  G.leave(m, q, 7000, true);
  check('... until it is taken out', state(q), [false, true]);
  toResult(m);
  G.next(m, words('dog'));
  check('the next round is dealt without them', [m.cur.ids.length, m.cur.ids.includes(p), m.cur.ids.includes(q)], [3, false, false]);
  check('... their points are kept, and one who comes back is in as before', [G.join(m, { id: p }).back, state(p), m.players.length], [true, [true, false], 5]);
  check('... in a waiting room there is nothing to keep: they are gone', (G.toLobby(m), G.leave(m, p, 0, true), m.players.some((x) => x.id === p || x.id === q)), false);
}

/* ── A round dealt again ─────────────────────────────────────────────── */

{
  const m = table(5, { rounds: 3, turns: 2 });
  G.start(m, words('cat'));
  const first = m.cur.deal;
  G.seen(m, 'a', 1);
  check('at the cards the round can be dealt again: another word, no card seen, the same round', [G.redeal(m, words('dog')).ok, m.cur.word, m.cur.seen, m.round, m.cur.n, m.phase], [true, 'dog', {}, 1, 1, 'reveal']);
  check('... a deal of its own', [m.cur.deal > first, G.publicView(m, 0).deal], [true, m.cur.deal]);
  check('... and the word it had does not come back', m.used, ['cat', 'dog']);
  seeAll(m);
  drawTurn(m);
  check('... while it is drawn too, from a clean paper', [G.redeal(m, words('cow')).ok, m.phase, m.cur.strokes, m.cur.turn], [true, 'reveal', [], -1]);
  seeAll(m);
  drawAll(m);
  G.vote(m, 'a', 'b');
  check('... and until the votes are counted', [m.phase, G.redeal(m, words('hen')).ok, m.cur.votes, m.phase], ['vote', true, {}, 'reveal']);
  G.join(m, { id: 'z', name: 'Zoe' });
  G.leave(m, 'e');
  G.redeal(m, words('owl'));
  check('... to those who are in now', m.cur.ids, ['a', 'b', 'c', 'd', 'z']);
  seeAll(m);
  drawAll(m);
  for (const id of m.cur.ids) G.vote(m, id, id === m.cur.cyclist ? m.cur.ids.find((x) => x !== id) : m.cur.cyclist);
  const guessing = JSON.stringify(m.cur);
  check('... not once they are, while the word is guessed', [m.phase, G.redeal(m, words('elk')), JSON.stringify(m.cur) === guessing], ['guess', { ok: false, why: 'phase' }, true]);
  toResult(m);
  check('... not once it is over', [G.redeal(m, words('elk')), m.phase, m.history.length], [{ ok: false, why: 'phase' }, 'result', 1]);
  G.toLobby(m);
  check('... nor in the waiting room', G.redeal(m, words('elk')).ok, false);
}

{
  const m = table(3, { rounds: 3, turns: 1 });
  G.start(m, words('cat'));
  seeAll(m);
  drawTurn(m);
  const was = JSON.stringify(m.cur);
  check('with no other word the round goes on as it was', [G.redeal(m, () => null), JSON.stringify(m.cur) === was, m.round, m.phase], [{ ok: false, why: 'words' }, true, 1, 'draw']);
  G.leave(m, 'a');
  G.leave(m, 'b');
  check('... and with too few players', [G.redeal(m, words('dog')).why, m.round], ['few', 1]);
}

{
  // the cyclist drawn anew: each as often as another, whoever it was before
  const n = { a: 0, b: 0, c: 0, d: 0 };
  let same = 0;
  for (let seed = 1; seed <= 1200; seed++) {
    const m = table(4, { turns: 1 }, seed);
    G.start(m, words('cat'));
    const was = m.cur.cyclist;
    G.redeal(m, words('dog'));
    n[m.cur.cyclist]++;
    if (m.cur.cyclist === was) same++;
  }
  check('over 1200 rounds dealt again: each player the cyclist as often as another', Object.values(n).every((k) => k > 240 && k < 360), true);
  check('... the one it was among them (that it never was twice would tell something)', same > 240 && same < 360, true);
}

/* ── Who is next ─────────────────────────────────────────────────────── */

{
  const m = table(3, { turns: 2 });
  G.start(m, words('cat'));
  check('no one is next before the drawing', G.upNext(m), null);
  seeAll(m);
  const [x, y, z] = m.cur.order;
  check('next: the one after in the order', [m.cur.who, G.upNext(m), G.publicView(m, 0).next], [x, y, y]);
  G.leave(m, y);
  check('... not one who is away', G.upNext(m), z);
  drawTurn(m);
  check('... round again to the first', [m.cur.who, G.upNext(m)], [z, x]);
  G.leave(m, x);
  check('... or to oneself', G.upNext(m), z);
  drawTurn(m);
  check('... and no one after the last turn', [m.cur.who, m.cur.turn, G.upNext(m)], [z, 5, null]);
  drawTurn(m);
  check('... nor when the drawing is over', [m.phase, G.upNext(m)], ['vote', null]);
  const all = table(3, { turns: 1 });
  G.start(all, words('cat'));
  seeAll(all);
  drawTurn(all);
  drawTurn(all);
  check('the last turn with everyone there: no one next, and not the first again', [all.cur.turn, G.upNext(all)], [2, null]);
}

{
  // what is kept of a round that is over: who was in it, and who voted for whom
  const m = table(4, { rounds: 2, turns: 1 });
  G.start(m, words('cat'));
  G.join(m, { id: 'z', name: 'Zoe' });
  seeAll(m);
  drawAll(m);
  const given = {};
  for (const id of m.cur.ids) { given[id] = m.cur.ids.find((x) => x !== id); G.vote(m, id, given[id]); }
  toResult(m);
  check('a round that is over is kept with those who were in it and their votes', [m.history[0].ids, m.history[0].votes], [['a', 'b', 'c', 'd'], given]);
}

/* ── The awards ──────────────────────────────────────────────────────── */

// A match of rounds given: [cyclist, votes, right?, {who: length drawn}]
function played(n, rounds) {
  const m = table(n, { rounds: 10 });
  G.start(m, words('cat'));
  toResult(m);
  m.history = rounds.map(([cyclist, votes, right, drew], k) => {
    const tally = {};
    for (const t of Object.values(votes)) tally[t] = (tally[t] || 0) + 1;
    const top = Math.max(0, ...Object.values(tally));
    const lead = Object.keys(tally).filter((id) => tally[id] === top);
    return {
      n: k + 1, cat: 'Test', word: 'w' + k, by: null, ids: m.players.map((p) => p.id), cyclist, votes, right: !!right, guess: '', points: {},
      accused: lead.length === 1 ? lead[0] : null, caught: lead.length === 1 && lead[0] === cyclist,
      strokes: Object.entries(drew || {}).map(([id, d]) => ({ id, pts: [0, 0, d - G.DOT, 0] })),
    };
  });
  return m;
}

{
  const m = played(4, [
    ['a', { b: 'a', c: 'a', d: 'c', a: 'c' }, false, { a: 100, b: 500 }],      // a tie: a got away
    ['b', { a: 'c', c: 'b', d: 'b', b: 'a' }, true, { c: 100, b: 200 }],       // b caught, and got the word
    ['a', { b: 'c', c: 'a', d: 'c', a: 'c' }, false, { d: 100 }],              // a got away again
  ]);
  check('the awards: the sharpest eye, the cyclist who got away, the word found, and the innocent most suspected', G.awards(m), [
    { key: 'eye', ids: ['c'], n: 3 },
    { key: 'sly', ids: ['a'], n: 2 },
    { key: 'word', ids: ['b'], n: 1 },
    { key: 'suspect', ids: ['c'], n: 6 },
  ]);
}

{
  const m = played(4, [['a', { b: 'a', c: 'a', d: 'a', a: 'b' }, false, { a: 100, b: 500, c: 100, d: 100 }]]);
  check('what most of them did stands out in no one; with less to tell, whoever drew the most', G.awards(m), [{ key: 'pencil', ids: ['b'], n: 63 }]);
  const two = played(4, [['a', { b: 'a', c: 'a', d: 'b', a: 'b' }, false, {}]]);
  check('half of them share one', [G.awards(two).find((x) => x.key === 'eye'), G.awards(two).find((x) => x.key === 'pencil')], [{ key: 'eye', ids: ['b', 'c'], n: 1 }, undefined]);
  const lone = played(5, [['a', { b: 'c', c: 'd', d: 'e', e: 'b', a: 'b' }, false, {}]]);
  check('one vote for someone innocent is no suspicion, two are', [G.awards(lone).find((x) => x.key === 'suspect'), G.awards(played(5, [['a', { b: 'c', c: 'd', d: 'e', e: 'd', a: 'c' }, false, {}]])).find((x) => x.key === 'suspect')], [{ key: 'suspect', ids: ['b'], n: 2 }, { key: 'suspect', ids: ['c', 'd'], n: 2 }]);
  check("the cyclist's own vote is no sharp eye", G.awards(played(3, [['a', { a: 'b', b: 'c', c: 'b' }, false, {}]])).some((x) => x.key === 'eye'), false);
  const many = played(10, [['a', { b: 'a', c: 'a', d: 'a', e: 'a', a: 'b' }, false, {}]]);
  check('four of ten are too many for one award', G.awards(many).some((x) => x.key === 'eye'), false);
  check('no rounds played: none', G.awards(played(3, [])), []);
  G.join(m, { id: 'z', name: 'Zoe' });
  check('one who came late and did not play counts for nothing', G.awards(m), [{ key: 'pencil', ids: ['b'], n: 63 }]);
  const three = played(3, [['a', { b: 'a', c: 'a', a: 'b' }, false, { a: 100, b: 100, c: 100 }]]);
  G.join(three, { id: 'z', name: 'Zoe' });
  check('... nor makes an award of what most of those who played did', G.awards(three).some((x) => x.key === 'eye'), false);
  check('they are told at the end, and not before', ['awards' in G.publicView(m, 0), (m.phase = 'final', G.publicView(m, 0).awards)], [false, [{ key: 'pencil', ids: ['b'], n: 63 }]]);
}

/* ── A match written down, and read back ─────────────────────────────── */

const again = (m, now = 0, then = 0) => G.unpack(JSON.parse(JSON.stringify(G.pack(m, now))), 77, then);

{
  const m = table(4, { rounds: 3, turns: 2, timer: 45 });
  G.profile(m, 'a', { avatar: [[1, 2, 3, 4]] });
  const all = [];
  const same = (label) => {
    const n = again(m, 5000, 5000);
    const views = (x) => JSON.stringify([G.publicView(x, 5000), ...x.players.map((p) => G.phoneView(x, p.id, 5000)), x.history, x.used, x.players, x.settings]);
    all.push([label, m.phase, !!n && views(n) === views(m)]);
    return n;
  };
  same('waiting');
  G.start(m, words('cat', 'dog', 'cow'));
  G.seen(m, 'a', 1000);
  same('cards');
  seeAll(m);
  drawTurn(m);
  same('drawing');
  drawAll(m);
  voteAs(m, { a: 'b', b: 'a' });
  same('votes');
  voteAs(m, { c: 'a', d: 'b' });
  same('a tie');
  voteAs(m, Object.fromEntries(m.cur.ids.map((id) => [id, id === m.cur.among[0] ? m.cur.among[1] : m.cur.among[0]])));
  same('the guess');
  G.makeGuess(m, m.cur.cyclist, 'horse');
  G.judge(m, artists(m)[0], true);
  same('judging');
  G.settle(m, true, 1);
  same('result');
  G.next(m, words('dog'));
  toResult(m);
  G.next(m, words('cow'));
  toResult(m);
  G.next(m, words('hen'));
  same('the end');
  check('a match written down and read back is the same to everyone, in every phase', all.map((x) => x[2]), all.map(() => true));
  check('... the phases', all.map((x) => x[1]), ['lobby', 'reveal', 'draw', 'vote', 'vote', 'guess', 'judge', 'result', 'final']);
}

{
  const m = table(3, { rounds: 3, turns: 1, timer: 45 });
  G.start(m, words('cat'));
  seeAll(m, 10000);
  const n = again(m, 25000, 900000);
  check('the time left of a turn goes on from the time it is read', [m.cur.deadline, n.cur.deadline, G.publicView(n, 900000).left], [55000, 930000, 30000]);
  check('... none left when it was up', G.publicView(again(m, 99000, 5), 5).left, 0);
  const free = table(3, { timer: 0 });
  G.start(free, words('cat'));
  seeAll(free);
  check('... and no clock where there was none', again(free, 1, 2).cur.deadline, null);
  // it is played on to its end
  const back = again(m, 25000, 900000);
  drawAll(back);
  G.settle(back, true, 1);
  G.makeGuess(back, back.cur.cyclist, 'cat');
  check('it is played on', [back.phase, back.history.length, G.next(back, words('dog')).ok, back.round, back.cur.deal > n.cur.deal], ['result', 1, true, 2, true]);
}

{
  const m = table(3, { turns: 1, ink: 'some' });
  G.start(m, words('cat'));
  seeAll(m);
  G.strokeBegin(m, m.cur.who, 100, 100);
  G.strokeMore(m, m.cur.who, [200, 100]);
  const n = again(m);
  check('a stroke that was being drawn is done', [n.cur.drawing, n.cur.strokes.length, n.cur.ink, G.strokeMore(n, n.cur.who, [300, 100])], [false, 1, m.cur.ink, []]);
  const one = table(3, { turns: 1, ink: 'line' });
  G.start(one, words('cat'));
  seeAll(one);
  G.strokeBegin(one, one.cur.who, 100, 100);
  G.strokeMore(one, one.cur.who, [200, 100]);
  const o = again(one);
  check('... and with one line a turn taken back, the turn still theirs', [o.cur.strokes.length, o.cur.ink, o.cur.who === one.cur.who, !!G.strokeBegin(o, o.cur.who, 5, 5)], [0, one.cur.inkFull, true, true]);
}

{
  // what cannot be read is no match, whatever it is
  const m = table(4, { rounds: 3, turns: 1, source: 'players' });
  for (const p of m.players) { G.addWord(m, p.id, 'Cat', p.id + '1'); G.addWord(m, p.id, 'Cat', p.id + '2'); }
  G.start(m, null);
  toResult(m);
  G.next(m, null);
  seeAll(m);
  drawTurn(m);
  const good = JSON.stringify(G.pack(m, 0));
  check("a match with the players' own words is read back too", [!!G.unpack(JSON.parse(good), 1, 0), G.unpack(JSON.parse(good), 1, 0).own.length], [true, 6]);
  check('nothing, a text, a list, a match of another form: none', [null, undefined, 'x', 5, [], {}, Object.assign(JSON.parse(good), { v: 99 })].map((x) => G.unpack(x, 1, 0)), Array(7).fill(null));
  // each part spoilt in its turn
  const spoil = {
    'an unknown phase': (o) => { o.phase = 'party'; },
    'no players': (o) => { o.players = []; },
    'one who came late with the id of another': (o) => { o.players.push(Object.assign({}, o.players[0], { late: true, color: G.COLOURS.find((c) => !o.players.some((p) => p.color === c)) })); },
    'two players with one id': (o) => { o.players[1].id = o.players[0].id; },
    'two players in one colour': (o) => { o.players[1].color = o.players[0].color; },
    'a colour that is none': (o) => { o.players[0].color = 'red'; },
    'a score that is no number': (o) => { o.players[0].score = '7'; },
    'a round with someone unknown': (o) => { o.cur.ids[0] = 'nobody'; },
    'a cyclist who is not in the round': (o) => { o.cur.cyclist = 'nobody'; },
    'an order without one of them': (o) => { o.cur.order.pop(); },
    'a round of two': (o) => { const two = [o.cur.who, o.cur.ids.find((id) => id !== o.cur.who)]; Object.assign(o.cur, { ids: two, order: two, turn: 0, cyclist: two[1], strokes: [], seen: {} }); },
    'someone else drawing': (o) => { o.cur.who = o.cur.order.find((id) => id !== o.cur.who); },
    'a turn past the last': (o) => { o.cur.turn = 99; },
    'more ink than there is': (o) => { o.cur.ink = o.cur.inkFull + 1; },
    'a point off the board': (o) => { o.cur.strokes[0].pts[0] = 1001; },
    'a point that is no number': (o) => { o.cur.strokes[0].pts[1] = 'x'; },
    'half a point': (o) => { o.cur.strokes[0].pts.push(5); },
    'a line of nobody': (o) => { o.cur.strokes[0].id = 'nobody'; },
    'a vote for nobody': (o) => { o.cur.votes = { a: 'nobody' }; },
    'no word': (o) => { o.cur.word = ''; },
    'no round at all': (o) => { o.cur = null; },
    'a picture kept with no lines': (o) => { delete o.history[0].strokes; },
    'a picture kept with a point too far': (o) => { o.history[0].strokes[0].pts[2] = -1; },
    'a round played with no votes kept': (o) => { delete o.history[0].votes; },
    'settings without rounds': (o) => { delete o.settings.rounds; },
    'an ink that is none': (o) => { o.settings.ink = 'gallons'; },
    'words of nobody': (o) => { o.own[0].by = 'nobody'; },
    'words played that are no words': (o) => { o.used = [1]; },
  };
  const taken = [];
  for (const [what, f] of Object.entries(spoil)) {
    const o = JSON.parse(good);
    f(o);
    if (G.unpack(o, 1, 0) !== null) taken.push(what);
  }
  check(`a match spoilt in any of ${Object.keys(spoil).length} ways is none`, taken, []);
  // ... and what only a later step has
  const later = (steps, f) => {
    const n = G.unpack(JSON.parse(good), 1, 0);
    drawAll(n);
    if (steps > 0) for (const id of n.cur.ids) G.vote(n, id, id === n.cur.cyclist ? n.cur.ids.find((x) => x !== id) : n.cur.cyclist);
    if (steps > 1) toResult(n);
    const kept = JSON.parse(JSON.stringify(G.pack(n, 0)));
    const whole = !!G.unpack(kept, 1, 0);
    f(kept.cur);
    return [kept.phase, whole, G.unpack(kept, 1, 0)];
  };
  check('a guess with no count of the votes is none', later(1, (c) => { c.tally = null; }), ['guess', true, null]);
  check('... nor is a result with no points', later(2, (c) => { c.points = null; }), ['result', true, null]);
  check('... or with no count', later(2, (c) => { c.tally = null; }), ['result', true, null]);
  // cut short anywhere: not even JSON, which is the page's to see; a value lost anywhere: read or not, never a throw
  const o = JSON.parse(good);
  let threw = 0;
  const walk = (x, depth) => {
    if (!x || typeof x !== 'object' || depth > 4) return;
    for (const k of Object.keys(x).slice(0, 30)) {
      const was = x[k];
      for (const v of [undefined, null, '', {}, [], -1, 'zz']) {
        x[k] = v;
        try {
          const n = G.unpack(JSON.parse(JSON.stringify(o)), 1, 0);
          if (n) { G.publicView(n, 0); n.players.forEach((p) => G.phoneView(n, p.id, 0)); }
        } catch (e) { threw++; }
      }
      x[k] = was;
      walk(x[k], depth + 1);
    }
  };
  walk(o, 0);
  check('... and any one value changed for another never stops the page', threw, 0);
}

/* ── The evening's wins ──────────────────────────────────────────────── */

{
  const m = table(3, { rounds: 1, turns: 1 });
  const wins = () => G.publicView(m, 0).players.map((p) => p.wins);
  // a match of one round, its points made up
  const play = (...scores) => {
    G.start(m, words('cat'));
    toResult(m);
    m.players.forEach((p, k) => { p.score = scores[k]; });
    G.next(m, words('dog'));
  };
  check('at first no one has won a match', wins(), [0, 0, 0]);
  play(3, 1, 0);
  check('whoever has the most points has won the match', [wins(), G.standings(m).map((e) => [e.id, e.wins])], [[1, 0, 0], [['a', 1], ['b', 0], ['c', 0]]]);
  G.toLobby(m);
  check('... which stands in the waiting room, where the points are gone', G.publicView(m, 0).players.map((p) => [p.score, p.wins]), [[0, 1], [0, 0], [0, 0]]);
  play(2, 2, 1);
  check('those who share the most points have each won', wins(), [2, 1, 0]);
  const n = again(m);
  check('the wins are kept with the match', G.publicView(n, 0).players.map((p) => p.wins), [2, 1, 0]);
  G.toLobby(m);
  G.leave(m, 'a');
  G.join(m, { id: 'a', name: 'Player A' });
  check('one who left the waiting room has theirs when they are back', G.publicView(m, 0).players.map((p) => [p.id, p.wins]), [['b', 1], ['c', 0], ['a', 2]]);
  play(0, 0, 0);
  check('a match where no one has a point has been won by all of them', wins(), [2, 1, 3]);
}

{
  // what an earlier version wrote down had no time to think, no wins and no one gone for good
  const m = table(4, { turns: 1 });
  G.start(m, words('cat'));
  seeAll(m);
  const o = JSON.parse(JSON.stringify(G.pack(m, 0)));
  delete o.wins;
  delete o.settings.think;
  o.players.forEach((p) => { delete p.out; });
  const n = G.unpack(o, 1, 0);
  check('a match written down without the time to think, the wins and who has gone is read all the same',
    [!!n, n && n.settings.think, n && G.publicView(n, 0).players.map((p) => [p.wins, p.out])], [true, 0, Array(4).fill([0, false])]);
  const spoilt = [(x) => { x.wins = []; }, (x) => { x.wins = { a: '1' }; }, (x) => { x.wins = { a: -1 }; }, (x) => { x.settings.think = 'long'; }, (x) => { x.settings.think = -1; }, (x) => { x.players[0].out = 1; }];
  check('... but not with nonsense for them', spoilt.map((f) => { const x = JSON.parse(JSON.stringify(G.pack(m, 0))); f(x); return G.unpack(x, 1, 0); }), Array(spoilt.length).fill(null));
  // the time left to vote goes on as a turn's does
  const v = table(3, { turns: 1, think: 60 });
  G.start(v, words('cat'));
  seeAll(v, 0);
  while (v.phase === 'draw') G.endTurn(v, v.cur.who, 'done', 1000);
  G.leave(v, v.cur.ids[0], 2000, true);
  const back = again(v, 21000, 500000);
  check('the time left to vote goes on when it is read back, and who has gone is gone', [back.cur.deadline, back.players.filter((p) => p.out).length], [540000, 1]);
}

/* ── How long a match takes ──────────────────────────────────────────── */

{
  const mins = (n, s) => G.minutes(Object.assign({}, G.DEFAULTS, s || {}), n);
  check('about how many minutes a match takes: as it is set, for 3, 4, 6 and 10 players', [3, 4, 6, 10].map((n) => mins(n)), [20, 20, 30, 45]);
  check('... shorter with a line a turn, longer with more ink, rounds and turns', [mins(6, { ink: 'line' }), mins(6, { ink: 'lots' }), mins(6, { rounds: 10 }), mins(6, { turns: 3 })], [25, 40, 60, 40]);
  check('... the clock of a turn only when it is shorter than a turn is without', [mins(6, { timer: 60, ink: 'lots' }), mins(6, { timer: 0, ink: 'lots' }), mins(6, { timer: 20, ink: 'lots' })], [40, 40, 30]);
  const odd = [];
  for (const ink of ['little', 'some', 'lots', 'line']) for (const timer of [0, 20, 30, 45, 60, 90]) for (let n = 3; n <= 10; n++) for (let rounds = 1; rounds <= 20; rounds++) for (let turns = 1; turns <= 3; turns++) {
    const v = mins(n, { ink, timer, rounds, turns });
    const ok = v >= 5 && v % (v < 60 ? 5 : 10) === 0 && mins(n, { ink, timer, rounds: rounds + 1, turns }) >= v && (n === 10 || mins(n + 1, { ink, timer, rounds, turns }) >= v);
    if (!ok) odd.push([ink, timer, n, rounds, turns, v].join(' '));
  }
  check('... in fives, from an hour on in tens, never less for more of anything', odd, []);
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
    [G.writers(m, ['a', 'b', 'c']).length, v.ends, v.more, G.next(m, words('cat')).why, m.phase, m.round], [2, 'words', false, 'words', 'final', 1]);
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

  // ... and that no one has another is known before a round is dealt. The
  // others who wrote it have it in their lists as long as it is a secret: one
  // of them is the cyclist, whom its going would tell which word it is
  const m = table(3, { source: 'players', rounds: 9 });
  const all = ['a', 'b', 'c'];
  for (const id of all) G.addWord(m, id, 'Animals', 'Giraffe');
  const told = () => G.publicView(m, 0).players.map((p) => p.words);
  const has = () => all.filter((id) => G.phoneView(m, id, 0).mine.length);
  const before = told();
  G.start(m, null);
  const { by } = m.cur;
  check('... until its round is over the others who wrote it have it still, and no one sees how many words each has', [before, told(), has()], [[1, 1, 1], [0, 0, 0], all.filter((id) => id !== by)]);
  check('... but no other round can be dealt with it', [G.noRound(m, null), G.redeal(m, null).why, m.round, m.phase], ['words', 'words', 1, 'reveal']);
  toResult(m);
  check('... and then it waits with no one', [has(), G.publicView(m, 0).ends], [[], 'words']);
  // (a game ended in the middle of a round: the same)
  const q = table(3, { source: 'players', rounds: 9 });
  for (const id of all) { G.addWord(q, id, 'Animals', 'Giraffe'); G.addWord(q, id, 'Animals', id + ' thing'); }
  G.start(q, null);
  const word = q.cur.word;
  G.toLobby(q);
  check('... nor after a game that is ended in the middle of its round', [q.own.some((e) => e.word === word), q.own.length], [false, word === 'Giraffe' ? 3 : 5]);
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
  check('the rounds set played: the end, with words still waiting', [G.publicView(m, 0).ends, G.next(m, words('cat')).final, m.phase, m.own.length], ['rounds', true, 'final', 6]);
  m.players[0].online = false;
  G.toLobby(m);
  check('back in the waiting room: the words of those still here, and of no one who is gone', [m.own.every((e) => e.by !== 'a'), m.own.length > 0, m.own.length === m.own.filter((e) => G.player(m, e.by)).length], [true, true, true]);
}

/* ── Random matches ──────────────────────────────────────────────────── */

{
  let steps = 0;
  let lates = 0;
  let redeals = 0;
  let kept = 0;
  let outs = 0;
  let timeUps = 0;
  let early = 0;
  const broken = new Set();
  const bad = (what) => broken.add(what);
  for (let seed = 1; seed <= 300; seed++) {
    const rnd = G.rng(seed * 7919);
    const pick = (list) => list[Math.floor(rnd() * list.length)];
    const n = 3 + Math.floor(rnd() * 8);
    const own = seed % 2 === 0;
    let m = table(n, { rounds: 1 + Math.floor(rnd() * 3), turns: 1 + Math.floor(rnd() * 3), ink: pick(['little', 'some', 'lots', 'line']), timer: pick([0, 20]), think: pick([0, 0, 15]), source: own ? 'players' : 'game' }, seed);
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
        if (roll < 0.03) {
          const gone = rnd() < 0.3;
          G.leave(m, id, t, gone);
          if (gone) outs++;
        }
        else if (roll < 0.06) G.join(m, { id });
        else if (roll < 0.063) {
          // someone new during the game, some with no name yet
          const late = 'late' + k;
          if (G.join(m, rnd() < 0.6 ? { id: late, name: 'Late ' + k } : { id: late }).ok) {
            ids.push(late);
            lates++;
            if (m.cur.ids.includes(late)) bad('one who came late in the round that is on');
          }
        } else if (roll < 0.066) {
          const was = m.round;
          const r = G.redeal(m, words('fox', 'emu', 'gnu'));
          if (r.ok) redeals++;
          if (m.round !== was) bad('a round dealt again is another round');
          if (r.ok && m.cur.strokes.length) bad('a round dealt again with something drawn');
        } else if (roll < 0.075) {
          // written down, read back and played on
          const views = (x) => JSON.stringify([G.publicView(x, t), ...x.players.map((p) => G.phoneView(x, p.id, t))]);
          const line = m.cur.line && m.cur.drawing;   // (a line being drawn is taken back)
          const back = G.unpack(JSON.parse(JSON.stringify(G.pack(m, t))), seed + k, t);
          if (!back) bad('a match that could not be read back, in ' + m.phase);
          else {
            if (!line && views(back) !== views(m)) bad('a match read back otherwise, in ' + m.phase);
            m = back;
            kept++;
          }
        }
        else if (m.phase === 'reveal') G.seen(m, id, t);
        else if (m.phase === 'draw') {
          const who = m.cur.who;
          const r2 = rnd();
          if (r2 < 0.3) G.strokeBegin(m, who, rnd() * 1200 - 100, rnd() * 1200 - 100);
          else if (r2 < 0.7) G.strokeMore(m, who, [rnd() * 1000, rnd() * 1000, rnd() * 1000, rnd() * 1000]);
          else if (r2 < 0.8) G.undo(m, who);
          else if (r2 < 0.84) G.strokeEnd(m, who, t);
          else if (r2 < 0.9) G.endTurn(m, who, 'done', t);
          else G.tick(m, t);
          if (m.cur && m.phase === 'draw' && (m.cur.ink < 0 || m.cur.ink > m.cur.inkFull)) bad('ink out of bounds');
        } else if (m.settings.think && rnd() < 0.2 && ['vote', 'guess', 'judge'].includes(m.phase)) {
          if (G.tick(m, t)) timeUps++;
        } else if (m.phase === 'vote') G.vote(m, id, pick(G.candidates(m, id).concat([id])), t);
        else if (m.phase === 'guess') G.makeGuess(m, m.cur.cyclist, pick(['', 'cat', 'ICE-CREAM', 'xyz']), t);
        else if (m.phase === 'judge') G.judge(m, id, rnd() < 0.5, t);
        else if (m.phase === 'result') {
          pointsSum += Object.values(m.cur.points).reduce((a, b) => a + b, 0);
          if (rnd() < 0.5) {
            const waiting = G.writers(m, m.players.filter((p) => p.online).map((p) => p.id)).length;
            const said = G.publicView(m, t).more;
            const r = G.next(m, words('owl', 'bee', 'ant', 'elk'));
            if (own && !r.final && waiting < G.OWN_WRITERS) bad('a round with the words of fewer than three');
            if (said === !!r.final) bad(said ? 'the next round promised, and the end come' : 'the end promised, and another round come');
            if (r.final && r.why) early++;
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
        if (m.phase === 'draw' && !G.player(m, c.who).online) bad('the turn of someone who is away');
        const clock = m.phase === 'draw' ? m.settings.timer : ['vote', 'guess', 'judge'].includes(m.phase) ? m.settings.think : 0;
        if (clock ? c.deadline == null || c.deadline > t + clock * 1000 : m.phase !== 'reveal' && c.deadline != null) bad('a clock where there is none, or none where there is one, in ' + m.phase);
        if (m.players.some((p) => p.out && p.online)) bad('one who has gone and is there');
        if (c.ids.some((id) => G.player(m, id).late)) bad('one in the round who is late for it');
        if (m.players.length > G.MAX_PLAYERS) bad('more than ten players');
        for (const view of [G.publicView(m, t), ...ids.map((x) => G.phoneView(m, x, t))]) {
          const before = ['reveal', 'draw', 'vote', 'guess'].includes(m.phase);
          if (before && 'cyclist' in view) bad('the cyclist shown early');
          if (before && 'by' in view) bad('the writer shown early');
          if (view.mine && view.mine.length !== m.own.filter((e) => e.by === view.you).length) bad('a phone with words that are not its own');
          if (before && view.word !== undefined) bad('the word shown early');
          if (before && view.you === c.cyclist && view.secret) bad('the word on the cyclist\'s phone');
        }
      }
      const total = m.players.reduce((a, p) => a + p.score, 0);
      if (m.phase === 'final' || m.phase === 'reveal') {
        if (total !== m.history.reduce((a, h) => a + Object.values(h.points).reduce((x, y) => x + y, 0), 0)) bad('scores not the sum of the points');
      }
    }
    if (m.phase !== 'final') bad('a match that never ended (seed ' + seed + ')');
    if (JSON.stringify(G.standings(m).filter((e) => e.wins).map((e) => e.id)) !== JSON.stringify(G.standings(m).filter((e) => e.place === 1).map((e) => e.id))) bad('a win of another than who came first');
  }
  check(`300 random matches, ${steps} random steps: always within the rules`, [...broken], []);
  check(`... with players who came late (${lates}), rounds dealt again (${redeals}) and matches read back (${kept}) among them`, lates > 100 && redeals > 100 && kept > 300, true);
  check(`... and players who left for good (${outs}), and votes, guesses and judgings whose time was up (${timeUps})`, outs > 100 && timeUps > 100, true);
  check(`... and matches that ended before their last round (${early}), each as it was said that it would`, early > 10, true);
}

/* ── The words ───────────────────────────────────────────────────────── */

{
  const cats = W.CATS;
  check('17 categories, each in Swedish and English', [cats.length, cats.every((c) => c.sv && c.en)], [17, true]);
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
  // (a slip of the keyboard, or of a search and replace: luftluftballong)
  const doubled = (x) => /(\p{L}{3,})\1/u.test(x);
  check('... none with a part of it twice over', cats.flatMap((c) => c.words.flatMap((x) => x[0].concat(x[1]))).filter(doubled), []);
  const balloon = cats.find((c) => c.id === 'vehicles').words.find((x) => x[1][0] === 'hot-air balloon');
  check('... the hot-air balloon is a word one can guess, with the other names it has', [balloon[0][0], G.guessMatches('ballong', balloon[0][0], balloon[0].slice(1)), G.guessMatches('Varmluftsballong', balloon[0][0], balloon[0].slice(1))], ['luftballong', true, true]);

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
  {
    // ... and in any alphabet: each of them is played, once, and then no more
    const list = ['кот', 'собака', '猫', '犬', 'γάτα', '🦊', '🐻', 'cat'];
    const m = table(3, { rounds: 99 });
    const pick = W.picker('en', [], list.join('\n'), [], G.wordKey || G.fold);
    const had = [];
    G.start(m, pick);
    while (had.length < 20 && m.phase !== 'final') { had.push(m.cur.word); toResult(m); G.next(m, pick); }
    check('... each of them played once, whatever its alphabet, and then no more', [had.slice().sort(), m.early], [list.slice().sort(), 'words']);
    const recent = list.slice(1).map((x) => (G.wordKey || G.fold)(x));
    check('... and after the last games\' words come those not played yet', W.picker('en', [], list.join('\n'), recent, G.wordKey || G.fold)(rnd, []).word, 'кот');
  }
  // the easy ones
  const hard = cats.flatMap((c) => c.words.filter((x) => x[2]).map((x) => x[0][0]));
  check(`${W.count(true)} of them are easy`, [W.count(true), W.count(true) >= 300], [W.count() - hard.length, true]);
  check('... each category has at least 10 of those', cats.filter((c) => c.words.filter((x) => !x[2]).length < 10).map((c) => c.id), []);
  check('... the mark of a hard one is in no word', cats.some((c) => c.words.some((x) => /\*/.test(x[0].join() + x[1].join()))), false);
  const drawn = (easy) => {
    const pick = W.picker('sv', null, 'egetord', [], G.fold, easy);
    const used = [];
    for (let k = 0; k < 2000; k++) { const x = pick(rnd, used); if (!x) break; used.push(G.fold(x.word)); }
    return used;
  };
  const easy = drawn(true);
  const both = drawn(false);
  // (a word may be in two categories; it is played once)
  const many = (list) => new Set(list.map((x) => G.fold(x))).size;
  const words0 = (f) => cats.flatMap((c) => c.words.filter(f).map((x) => x[0][0]));
  check('with easy words only the picker gives every easy word, one\'s own too, and no hard one', [easy.length, easy.includes('egetord')], [many(words0((x) => !x[2])) + 1, true]);
  check('... else the hard ones too', [both.length, hard.every((x) => both.includes(G.fold(x)))], [many(words0(() => true)) + 1, true]);
  check('one\'s own words counted: how many, how many were cut at 30 characters, and how many there is no room for',
    [W.ownCount(''), W.ownCount('moon\nMOON, sun'), W.ownCount('a very long line of words about nothing, moon'), (({ list, cut, over }) => [list.length, cut, over])(W.ownCount(Array.from({ length: 304 }, (_, k) => 'w' + k).join('\n')))],
    [{ list: [], cut: 0, over: 0 }, { list: [['moon'], ['sun']], cut: 0, over: 0 }, { list: [['a very long line of words abou'], ['moon']], cut: 1, over: 0 }, [300, 0, 4]]);
  check('... at most 300, of 30 characters', [W.ownList(Array.from({ length: 400 }, (_, k) => 'w' + k).join('\n')).length, W.ownList('x'.repeat(50))[0][0].length], [300, 30]);
}

console.log(`\n${checks - failures.length}/${checks} checks passed`);
if (failures.length) {
  console.log('failed:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}

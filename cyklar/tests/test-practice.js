#!/usr/bin/env node
/* Practice in Ute och cyklar (cyklar-practice.js): its two rounds and its
   three made-up players, in Node, with nothing else needed:

     node cyklar/tests/test-practice.js

   What each of them draws, says and votes is held against the rules
   (cyklar-game.js), and whole practices are played over the links that the
   page uses (CY_NET.pair), with a referee that does with their messages what
   the page does. CY_PRACTICE=<path> runs the checks on another copy (to see
   one fail on a fault made on purpose). Exit status 0 when all pass. */
'use strict';

const path = require('path');
const G = require('../js/cyklar-game.js');
const N = require('../js/cyklar-net.js');
const P = require(process.env.CY_PRACTICE || path.join(__dirname, '../js/cyklar-practice.js'));

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a !== b) {
    failures.push(label);
    console.log(`FAIL  ${label}: ${a} (expected ${b})`);
  } else if (process.env.VERBOSE) console.log(`ok    ${label}`);
}

const LANGS = ['sv', 'en'];
const flat = (lists) => [].concat(...lists);

/* ── The seed: the two rounds are dealt as they are wanted ───────────── */

{
  const bad = new Set();
  let tries = 0;
  const orders = new Set();
  for (let k = 0; k < 400; k++) {
    const from = (k * 2654435761 + 17) >>> 0;
    const s = P.seed(G, from);
    tries += ((s - from) >>> 0) + 1;
    // as the page does it: with names, colours and faces, the player's own colour one of the made-up players'
    const m = G.createMatch({ seed: s, settings: Object.assign({}, G.DEFAULTS, P.SETTINGS) });
    G.join(m, { id: 'me', name: k % 2 ? 'Alex' : 'Du', color: k % 3 ? P.WHO[k % 3].color : G.COLOURS[0], ready: true });
    P.WHO.forEach((w, i) => G.join(m, { id: P.idOf(i), name: w.name, color: w.color, avatar: w.face, ready: true }));
    const pick = P.pick(LANGS[k % 2]);
    if (!G.start(m, pick).ok) bad.add('it did not start');
    const one = m.cur;
    if (one.cyclist !== P.idOf(2)) bad.add('in the first round another than the third made-up player is out cycling');
    if (one.order[0] !== P.idOf(0)) bad.add('in the first round another than the first draws first');
    if (one.word !== P.ROUNDS[0].word[LANGS[k % 2]][0]) bad.add('another word in the first round');
    m.phase = 'result';
    G.next(m, pick);
    const two = m.cur;
    if (two.cyclist !== 'me') bad.add('in the second round someone else than the player is out cycling');
    if (two.order.indexOf('me') < 2) bad.add('in the second round the player draws before there is something to go by');
    if (two.word !== P.ROUNDS[1].word[LANGS[k % 2]][0]) bad.add('another word in the second round');
    m.phase = 'result';
    G.next(m, pick);
    if (m.phase !== 'final') bad.add('no end after two rounds');
    orders.add(one.order.join() + ' ' + two.order.join());
  }
  check('400 starts: the third made-up player is out cycling in the first round and the player in the second, each round with its word, and then the end', [...bad], []);
  check(`... a seed is found soon: after ${Math.round(tries / 400)} on average`, tries / 400 < 1000);
  check(`... and the turns do not always come in the same order (${orders.size} orders)`, orders.size > 10);
}

/* ── What they are, and what they do ─────────────────────────────────── */

check('three made-up players, each with a name, a colour of the game and a drawn face',
  [P.WHO.length, new Set(P.WHO.map((w) => w.name)).size, new Set(P.WHO.map((w) => w.color)).size, P.WHO.every((w) => G.COLOURS.includes(w.color) && w.face.length > 2)], [3, 3, 3, true]);
{
  const m = G.createMatch({ seed: 1 });
  P.WHO.forEach((w, i) => G.join(m, { id: P.idOf(i), name: w.name, color: w.color, avatar: w.face, ready: true }));
  check('... and the rules keep all of the face', m.players.map((p, i) => JSON.stringify(p.avatar) === JSON.stringify(P.WHO[i].face)), [true, true, true]);
  check('their ids are told from a player\'s', [P.isMade(P.idOf(0)), P.isMade(P.idOf(2)), P.isMade('me'), P.isMade('')], [true, true, false, false]);
}
P.ROUNDS.forEach((r, n) => {
  r.lines.forEach((lines, k) => {
    const ink = lines.reduce((a, pts) => a + G.strokeInk(pts), 0);
    check(`round ${n + 1}, ${P.WHO[k].name}: the lines take no more ink than a turn has (${Math.round(ink)} of ${G.INK.some * 1000}), and lie on the paper`,
      [ink <= G.INK.some * 1000, flat(lines).every((v) => Number.isInteger(v) && v >= 0 && v <= 1000)], [true, true]);
  });
  for (const lang of LANGS) check(`round ${n + 1} (${lang}): a category and a word, and other names for it`, [!!r.cat[lang], r.word[lang].length > 1], [true, true]);
});
for (const lang of LANGS) {
  const r = P.ROUNDS[0];
  check(`the made-up cyclist's guess is close, but not the word, so that it is judged (${lang})`, G.guessMatches(r.guess[lang], r.word[lang][0], r.word[lang].slice(1)), false);
}
check('... by the first two, who do not agree: the player decides', P.ROUNDS[0].counts.slice(0, 2).map((f) => f(P.ROUNDS[0].guess.sv)), [true, false]);
check('the player\'s guess counts to them when it is some kind of a sailing boat',
  ['båt', 'en liten båt', 'Segelbat', 'boat', 'sail', 'ship', 'yacht', 'eka', 'bil', 'car', 'cykel', 'tåg'].map((g) => P.ROUNDS[1].counts.map((f) => f(g)).filter(Boolean).length),
  [3, 3, 3, 3, 3, 3, 3, 3, 0, 0, 0, 0]);
{
  const pick = P.pick('sv');
  check('the words come one a round, and then no more', [pick().word, pick().word, pick()], ['katt', 'segelbåt', null]);
  check('... in English where that is asked for, and in another language than these two too', [P.pick('en')().word, P.pick('fi')().word], ['cat', 'cat']);
}

/* ── Whole practices, over links ─────────────────────────────────────── */

// The page's part, in few words: what the phones say goes to the rules, and each gets its view.
function practice(lang, me, from) {
  const m = G.createMatch({ seed: P.seed(G, from), settings: Object.assign({}, G.DEFAULTS, P.SETTINGS) });
  const pick = P.pick(lang);
  const links = new Map();
  const refused = [];
  const reacts = [];
  const ballots = [];
  const said = {};
  let onward = null;
  let made = 0;
  return new Promise((done, fail) => {
    const late = setTimeout(() => fail(new Error(`no end: ${m.phase}, round ${m.round}, turn ${m.cur && m.cur.turn}`)), 20000);
    const views = () => { for (const [id, l] of links) l.send({ t: 'v', v: G.phoneView(m, id, 0) }); };
    const bot = () => {
      const [near, far] = N.pair();
      wire(far);
      new P.Bot(made++, near, { lang, pace: () => 0 });
    };
    const wire = (far) => {
      far.onmessage = (msg) => {
        if (msg.t === 'hi') {
          G.join(m, { id: msg.pid, name: msg.name, color: msg.color, avatar: msg.avatar, ready: msg.ready });
          far.pid = msg.pid;
          links.set(msg.pid, far);
          if (m.players.length <= P.WHO.length) bot();
          else G.start(m, pick);
          views();
          return;
        }
        const id = far.pid;
        if (id !== 'me') said[msg.t] = (said[msg.t] || 0) + 1;
        const went = {
          seen: () => G.seen(m, id, 0), sb: () => G.strokeBegin(m, id, msg.x, msg.y), sm: () => G.strokeMore(m, id, msg.p).length === msg.p.length, se: () => G.strokeEnd(m, id, 0),
          done: () => G.endTurn(m, id, 'done', 0), vote: () => G.vote(m, id, msg.id, 0), guess: () => G.makeGuess(m, id, msg.text, 0), judge: () => G.judge(m, id, msg.yes, 0),
          next: () => G.next(m, pick).ok, react: () => { reacts.push([m.round, id, msg.k]); setTimeout(onward, 0); return true; },
        }[msg.t]();
        if (!went) refused.push([id, msg.t, m.phase]);
        if (m.phase === 'vote') ballots[m.round - 1] = m.cur.ballot;
        views();
        if (m.phase === 'final') { clearTimeout(late); for (const l of links.values()) l.close('over'); done({ m, refused, reacts, ballots, said }); }
      };
    };
    const [near, far] = N.pair();
    wire(far);
    let step = '';
    near.onmessage = ({ t, v }) => {
      if (t !== 'v' || v.phase === 'lobby') return;
      const now = [v.deal, v.phase, v.turn, v.ballot].join();
      if (now === step) return;
      step = now;
      if (v.phase === 'reveal') near.send({ t: 'seen' });
      else if (v.phase === 'draw' && v.who === 'me') near.send({ t: 'done' });
      else if (v.phase === 'vote') near.send({ t: 'vote', id: me.vote(v) });
      else if (v.phase === 'guess' && v.role === 'cyclist') near.send({ t: 'guess', text: me.guess });
      else if (v.phase === 'judge' && v.role === 'artist') near.send({ t: 'judge', yes: me.yes });
      // on from the result when one of the others has shown what it thinks of it
    };
    onward = () => near.send({ t: 'next' });
    near.send({ t: 'hi', pid: 'me', name: 'Du', color: P.WHO[0].color, avatar: null, ready: true });
  });
}

// Each way to play it, and what the rules make of that: who is caught, whether the guess counts, and the points of the
// player and the three. In the first round Kim and Robin vote for Alex, who votes for Kim, so that a player who votes for
// Kim too makes it even, twice: then the cyclist gets away. In the second round the three do not agree at first, and Kim
// is right.
const can = (v, ...ids) => ids.find((id) => v.canVote.includes(id)) || v.canVote[0];
const [KIM, ROBIN, ALEX] = [0, 1, 2].map(P.idOf);
const WAYS = [
  { name: 'who votes right, says no and knows the boat', lang: 'sv', me: { vote: (v) => can(v, v.round === 1 ? ALEX : ROBIN), guess: 'Segelbåten', yes: false }, caught: [true, false], right: [false, true], ballots: [1, 1], points: [[2, 2, 2, 0], [3, 1, 0, 0]] },
  { name: 'who votes wrong, says yes and has no idea', lang: 'en', me: { vote: (v) => can(v, KIM), guess: '', yes: true }, caught: [false, true], right: [true, false], ballots: [2, 2], points: [[0, 1, 1, 3], [0, 2, 2, 1]] },
  { name: 'whose guess is judged by the three', lang: 'sv', me: { vote: (v) => can(v, v.round === 1 ? ALEX : KIM), guess: 'en båt', yes: false }, caught: [true, true], right: [false, true], ballots: [1, 2], points: [[2, 2, 2, 0], [1, 1, 1, 0]] },
  { name: 'whose guess does not count', lang: 'en', me: { vote: (v) => can(v, v.round === 1 ? ALEX : KIM), guess: 'a car', yes: false }, caught: [true, true], right: [false, false], ballots: [1, 2], points: [[2, 2, 2, 0], [0, 2, 2, 1]] },
];

(async () => {
  for (const [n, way] of WAYS.entries()) {
    let r;
    try { r = await practice(way.lang, way.me, 1000 * n + 7); } catch (e) { check(`a player ${way.name}: played to the end`, e.message, ''); continue; }
    const { m, refused, reacts, ballots, said } = r;
    check(`a player ${way.name}: two rounds, and the end`, [m.phase, m.history.length, m.history.map((h) => h.cyclist)], ['final', 2, [ALEX, 'me']]);
    check('... the rules took all that the made-up players did', refused, []);
    const lines = P.ROUNDS.reduce((a, x) => a + x.lines.reduce((b, l) => b + l.length, 0), 0);
    check('... each line begun and ended as a finger does it, a turn each a round', [said.sb, said.se, said.done], [lines, lines, 6]);
    check('... the lines of all three are in both pictures', m.history.map((h) => [KIM, ROBIN, ALEX].map((id) => h.strokes.filter((s) => s.id === id).length)), P.ROUNDS.map((x) => x.lines.map((l) => l.length)));
    check('... caught or not, the guess right or not, after so many ballots', [m.history.map((h) => h.caught), m.history.map((h) => h.right), ballots], [way.caught, way.right, way.ballots]);
    check('... with the points of the rules', m.history.map((h) => ['me', KIM, ROBIN, ALEX].map((id) => h.points[id])), way.points);
    check('... and one of them shows what it thinks of each result', reacts.map((x) => x.slice(0, 2)), [[1, ROBIN], [2, ROBIN]]);
  }
  console.log(`\n${checks - failures.length}/${checks} checks passed`);
  if (failures.length) {
    console.log('failed:\n  ' + failures.join('\n  '));
    process.exitCode = 1;
  }
})();

#!/usr/bin/env node
/* What the picture is looked at again with (cyklar-board.js: one player's
   lines alone, the picture drawn once more), the sounds of the big screen
   (cyklar-sound.js), and a word that the page's styles are to do without
   (cyklar.css), in Node, with nothing else needed:

     node cyklar/tests/test-look.js

   The canvas, the clock, the frames and the loudspeaker are stand-ins that
   note what is asked of them: nothing is drawn and nothing is heard.
   CY_BOARD=<path>, CY_SOUND=<path> and CY_CSS=<path> run the checks on other
   copies. Exit status 0 when every check passes. */
'use strict';

const fs = require('fs');
const path = require('path');

let T = 0;                 // the clock, in ms
let frames = [];
globalThis.performance = { now: () => T };
globalThis.requestAnimationFrame = (f) => { frames.push(f); return frames.length; };
globalThis.cancelAnimationFrame = () => { frames = []; };
globalThis.window = { devicePixelRatio: 2 };

const B = require(process.env.CY_BOARD || path.join(__dirname, '../js/cyklar-board.js'));
const S = require(process.env.CY_SOUND || path.join(__dirname, '../js/cyklar-sound.js'));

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

// A canvas that notes each line drawn on it since it was last wiped:
// {c: colour, a: how strong, to: where it ends}.
function paper() {
  const lines = [];
  let at = null;
  const ctx = {
    save() {}, restore() { this.globalAlpha = 1; }, setTransform() {}, beginPath() {},
    fillRect() { lines.length = 0; },
    moveTo(x, y) { at = [x, y]; }, lineTo(x, y) { at = [x, y]; }, quadraticCurveTo(a, b, x, y) { at = [x, y]; },
    stroke() { lines.push({ c: this.strokeStyle, a: this.globalAlpha, to: at.map((v) => Math.round(v)) }); },
  };
  return { width: 1000, height: 1000, style: {}, getContext: () => ctx, lines };
}

/* ── A face with fewer points ────────────────────────────────────────── */

{
  const count = (lines) => lines.reduce((n, pts) => n + pts.length / 2, 0);
  // a finger round and round: `n` points some 5 units apart, as a phone's pad hands them over
  const scrawl = (n, r) => {
    const pts = [];
    for (let k = 0; k < n; k++) pts.push(Math.round(500 + r * Math.cos((k * 5) / r) * Math.cos(k / 400)), Math.round(500 + r * Math.sin((k * 5) / r)));
    return pts;
  };
  // how far a point of a line can be from the nearest one kept of it
  const farthest = (pts, kept) => {
    let worst = 0;
    for (let i = 0; i < pts.length; i += 2) {
      let least = Infinity;
      for (let j = 0; j < kept.length; j += 2) least = Math.min(least, Math.hypot(pts[i] - kept[j], pts[i + 1] - kept[j + 1]));
      worst = Math.max(worst, least);
    }
    return worst;
  };
  const few = [scrawl(700, 300), [5, 5]];
  check('a face of few points stays as it is drawn', B.thin(few, 1600) === few, true);
  const long = [scrawl(13000, 400), scrawl(4000, 120), [300, 400], [1, 1, 2, 2]];
  const less = B.thin(long, 1600);
  check('a long one (too long for the relay: 131,072 characters) has fewer points, and no fewer lines',
    [count(long), JSON.stringify(long).length > 131072, count(less) <= 1600, count(less) > 1000, less.length], [17003, true, true, true, 4]);
  check('... each line from where it began to where it ended', less.map((p) => [p.slice(0, 2), p.slice(-2)]), long.map((p) => [p.slice(0, 2), p.slice(-2)]));
  check('... and along the same way: no point of it is 2 % of the board from one that is kept', long.every((p, k) => farthest(p, less[k]) < 20), true);
  check('... what it was made from is left alone', count(long), 17003);
  const dots = Array.from({ length: 800 }, (_, k) => [k, k, k + 1, k, k + 40, k]);
  check('800 short lines: all of them, by their ends', [count(B.thin(dots, 1600)), B.thin(dots, 1600).length], [1600, 800]);
  const longest = Array.from({ length: 800 }, () => Array.from({ length: 60 }, () => 1000));
  check('... and the longest face there can be is a small message (the relay cuts off who sends more than 131,072 characters)', JSON.stringify(B.thin(longest, 1600)).length < 20000, true);
}

/* ── Drawn once more ─────────────────────────────────────────────────── */

const line = (id, x0, y, x1) => ({ id, pts: [x0, y, (x0 + x1) / 2, y, x1, y] });
const three = [line('a', 0, 100, 600), line('b', 0, 200, 300), line('a', 500, 300, 900)];

{
  const at = (f) => B.drawnAt(three, f);
  check('at the start no line is drawn', at(0), { at: 0, pts: null });
  check('at the end all of them are', [at(1), at(7)], [{ at: 3, pts: null }, { at: 3, pts: null }]);
  let last = [0, -1];
  let steady = true;
  const seen = new Set();
  for (let k = 0; k <= 1000; k++) {
    const r = at(k / 1000);
    seen.add(r.at);
    const x = r.pts ? r.pts[r.pts.length - 2] : -1;
    if (r.at < last[0] || (r.at === last[0] && x < last[1] - 1e-9)) steady = false;
    last = [r.at, x];
  }
  check('the lines come in the order they were drawn, each growing from where it began', [steady, [...seen]], [true, [0, 1, 2, 3]]);
  // the first line is 600 of 1300 long, and there are three lifts of the pencil
  const share = (d) => d / (1300 + 3 * 110);
  check('at an even speed: halfway along the first line', at(share(110 + 300)).pts, [0, 100, 300, 100]);
  check('... a quarter of the way, between two points', at(share(110 + 150)).pts, [0, 100, 150, 100]);
  check('... the pencil on its way to the second', at(share(110 + 600 + 50)), { at: 1, pts: null });
  check('... and into it', [at(share(2 * 110 + 600 + 30)).at, at(share(2 * 110 + 600 + 30)).pts], [1, [0, 200, 30, 200]]);
  const dots = [{ id: 'a', pts: [5, 5] }, { id: 'b', pts: [7, 7, 7, 7] }];
  let threw = false;
  try { for (let k = 0; k <= 100; k++) B.drawnAt(dots, k / 100); } catch (e) { threw = true; }
  check('dots, and lines that go nowhere, are no trouble', [threw, B.drawnAt([], 0.5)], [false, { at: 0, pts: null }]);
  const long = [line('a', 0, 0, 1000)];
  check('a small picture is not over in a flash, a big one not without end', [B.againMs([line('a', 0, 0, 10)]), B.againMs(Array(200).fill(long[0]))], [2500, 13000]);
  check('... between them the time follows the lines', Math.round(B.againMs(Array(5).fill(long[0]))), Math.round((5 * 1110) / 0.9));
}

{
  const c = paper();
  const said = [];
  const colours = { a: 'red', b: 'blue' };
  const v = new B.View(c, { strokes: () => three, colourOf: (id) => colours[id], onWho: (id) => said.push(id) });
  v.paint();
  check('a picture as it is: every line in its colour, at full strength', c.lines.map((l) => [l.c, l.a]), [['red', 1], ['blue', 1], ['red', 1]]);
  v.light('b');
  check("one player's lines alone: the others faint, and still there", c.lines.map((l) => [l.c, l.a]), [['red', B.FAINT], ['blue', 1], ['red', B.FAINT]]);
  v.light(null);
  check('... and all of them again', c.lines.map((l) => l.a), [1, 1, 1]);

  v.light('a');
  T = 1000;
  v.again();
  const ms = B.againMs(three);
  check('drawn once more: all of it faint at first, no one lit', [v.running, v.lit, c.lines.map((l) => l.a)], [true, null, [B.FAINT, B.FAINT, B.FAINT]]);
  const go = (t) => { T = 1000 + t; const f = frames; frames = []; f.forEach((x) => x()); };
  const way = (1300 + 3 * 110);
  go((ms * (110 + 300)) / way);
  check('... then the first line, as far as it has come', c.lines.map((l) => [l.c, l.a, l.to[0]]), [['red', B.FAINT, 600], ['blue', B.FAINT, 300], ['red', B.FAINT, 900], ['red', 1, 300]]);
  go((ms * (2 * 110 + 600 + 150)) / way);
  check('... the second, with the first at full strength', c.lines.map((l) => l.a), [1, B.FAINT, B.FAINT, 1]);
  check('... and it is said whose line it is', said, ['a', 'b']);
  go(ms + 1);
  check('at the end the picture is as it was, and nobody draws', [v.running, c.lines.map((l) => l.a), said, frames.length], [false, [1, 1, 1], ['a', 'b', null], 0]);

  T = 50000;
  v.again();
  v.light('b');
  check("someone's lines asked for in the middle of it: it stops", [v.running, v.lit, frames.length, c.lines.map((l) => l.a)], [false, 'b', 0, [B.FAINT, 1, B.FAINT]]);
  v.reset();
  check('put back: as it was', [v.lit, c.lines.map((l) => l.a)], [null, [1, 1, 1]]);
  const empty = new B.View(paper(), { strokes: () => [], colourOf: () => 'red' });
  empty.again();
  check('nothing drawn: nothing to draw once more', empty.running, false);
}

/* ── The sounds ──────────────────────────────────────────────────────── */

{
  check('the sounds', S.names, ['bell', 'turn', 'tick', 'vote', 'caught', 'away', 'end']);
  const all = S.names.map((n) => S.notes(n));
  check('each of notes that can be heard: 100 to 6000 Hz, two seconds at the most', all.every((l) => l.length && l.every(([at, f, d, loud]) => at >= 0 && f >= 100 && f <= 6000 && d > 0 && at + d <= 2 && loud > 0 && loud <= 1)), true);
  // what sounds at once, as if nothing died away: never past the loudest there is
  const most = Math.max(...all.map((l) => Math.max(...l.map(([t]) => l.filter(([at, , d]) => at <= t && t < at + d).reduce((a, n) => a + n[3], 0)))));
  check('... and never too loud together', most * 0.22 < 0.75, true);
  check('the tick is the shortest', all.map((l) => Math.max(...l.map((n) => n[0] + n[2]))).indexOf(Math.min(...all.map((l) => Math.max(...l.map((n) => n[0] + n[2]))))), S.names.indexOf('tick'));

  const made = { contexts: 0, notes: 0, resumed: 0, loud: null, out: null, times: [] };
  let state = 'running';
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  class Ctx {
    constructor() { made.contexts++; this.currentTime = 0; this.destination = {}; }
    get state() { return state; }
    resume() { made.resumed++; return Promise.resolve(); }
    // (the first is the one that all of them go through)
    createGain() {
      const g = { gain: param(), to: null, connect(x) { g.to = x; } };
      if (!made.loud) { made.loud = g; made.out = this.destination; }
      return g;
    }
    createOscillator() {
      const o = { frequency: param(), to: null, connect(x) { o.to = x; }, start(t) { made.notes++; o.t = [t]; made.times.push(o.t); }, stop(t) { o.t.push(t); } };
      return o;
    }
  }
  window.AudioContext = Ctx;
  check('before the first press nothing is played, and nothing is saved up', [S.play('bell'), made.contexts, made.notes], [false, 0, 0]);
  S.on = false;
  S.wake();
  check('with the sounds off a press opens nothing', made.contexts, 0);
  S.on = true;
  S.wake();
  S.wake();
  check('a press opens the way to the loudspeaker, once', made.contexts, 1);
  check('... which all of it goes through, turned well down', [made.loud.to === made.out, made.loud.gain.value > 0.05 && made.loud.gain.value * most < 0.75], [true, true]);
  check('then a sound is its notes', [S.play('vote'), made.notes], [true, 3]);
  const near = (a, b) => Math.abs(a - b) < 0.03;
  check('... each begun in its turn, and ended', made.times.map(([a, b], k) => [near(a - made.times[0][0], S.notes('vote')[k][0]), near(b - a, S.notes('vote')[k][2])]), [[true, true], [true, true], [true, true]]);
  S.on = false;
  check('turned off: silent', [S.play('vote'), made.notes], [false, 3]);
  S.on = true;
  state = 'suspended';
  check('while the browser holds the sound back: silent', [S.play('vote'), made.notes], [false, 3]);
  S.wake();
  check('... until a press lets it go on', made.resumed, 1);
  state = 'running';
  check('a sound there is not makes no noise', [S.play('drum'), made.notes, S.notes('drum')], [true, 3, []]);
  S.notes('tick')[0][1] = 1;
  check('what is asked for is a copy', S.notes('tick')[0][1] > 1, true);
  window.AudioContext = class { constructor() { throw new Error('no sound here'); } };
}

/* ── The styles, on a television some years old ───────────────────────── */
{
  const css = fs.readFileSync(process.env.CY_CSS || path.join(__dirname, '../css/cyklar.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  check('the styles are read', css.length > 50000, true);
  // (Chrome before 87, as in televisions of 2021 and earlier, and Safari before 14.1)
  check('nothing is put in its place by "inset", which their browsers do not know: the page would have no height there', css.match(/(?:^|[^-\w])inset(?:-(?:inline|block)(?:-(?:start|end))?)?\s*:[^;}]*/gm), null);
}

console.log(`\n${checks - failures.length}/${checks} checks passed`);
if (failures.length) {
  console.log('failed:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}

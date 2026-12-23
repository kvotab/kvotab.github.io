#!/usr/bin/env node
/* gitarr/js/gitarr-pitch.js in Node: the detector and the gate that piano.html
   listens with, against plucked strings made in the test (synth.js), and what
   gitarr.html shows of its readings (the tracker) and which way a key turns.
   No page and no browser; gitarr.html's own ear is tested in test-ear.js.

       node gitarr/tests/test-pitch.js

   Exit status 0 when every check passes. */
'use strict';

const path = require('path');
const P = require(path.join(__dirname, '../js/gitarr-pitch.js'));
const S = require(path.join(__dirname, 'synth.js'));

let checks = 0;
const failures = [];
function check(label, ok, detail) {
  checks++;
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok || detail === undefined ? '' : ': ' + detail}`);
}

const NAME = i => `${P.STRINGS[i].name}${P.STRINGS[i].octave}`;
const at = (i, cents) => P.STRINGS[i].freq * Math.pow(2, (cents || 0) / 1200);
const string = (sr, o, dur) => S.add(new Float32Array(Math.round((dur || 1.2) * sr)), sr, Object.assign({ seed: 11 }, o));

/* ── The strings ─────────────────────────────────────────────────────── */

{
  const want = [[6, 'E', 82.4069], [5, 'A', 110], [4, 'D', 146.8324], [3, 'G', 195.9977], [2, 'B', 246.9417], [1, 'E', 329.6276]];
  check('six strings, low E first, A4 = 440 equal temperament',
    P.STRINGS.length === 6 && want.every(([n, name, f], i) => P.STRINGS[i].n === n && P.STRINGS[i].name === name && Math.abs(P.STRINGS[i].freq - f) < 1e-3),
    JSON.stringify(P.STRINGS));
  check('a semitone is 100 cents, and an octave twice the frequency', Math.abs(P.centsBetween(P.noteFreq(70), P.noteFreq(69)) - 100) < 1e-9 && Math.abs(P.noteFreq(81) - 880) < 1e-9 && P.noteFreq(69, 442) === 442);
}

/* ── The detector ────────────────────────────────────────────────────── */

/* Every frame of a signal from 0.2 s on, 30 a second: the pitch after the
   second pass, in cents from the truth; NaN where none is heard. */
function frames(x, sr, f0) {
  const det = P.createDetector(sr), out = [], was = process.cpuUsage();
  for (let end = Math.max(det.need, Math.round(0.2 * sr)); end <= x.length; end += Math.round(sr / 30)) {
    const seg = x.subarray(end - det.need, end), r = det.analyse(seg);
    out.push(r.freq > 0 ? P.centsBetween(det.refineFreq(seg, r.freq), f0) : NaN);
  }
  const used = process.cpuUsage(was);
  return { n: out.length, none: out.filter(Number.isNaN).length, max: Math.max(...out.filter(v => !Number.isNaN(v)).map(Math.abs)), ms: (used.user + used.system) / 1000 / out.length };
}

for (const [sr, limit, strings, cents] of [[48000, 0.1, [0, 1, 2, 3, 4, 5], [-45, 4]], [44100, 0.1, [0, 1, 2, 3, 4, 5], [20]],
  [16000, 0.3, [0, 2, 5], [-17]], [22050, 0.3, [0, 5], [-17]], [32000, 0.3, [2, 5], [-17]], [96000, 0.3, [0, 5], [-17]]]) {
  let worst = 0, none = 0, ms = 0, runs = 0;
  for (const i of strings) for (const c of cents) { const f = at(i, c), r = frames(string(sr, { f0: f, seed: 11 + i }), sr, f); worst = Math.max(worst, r.max); none += r.none; ms += r.ms; runs++; }
  check(`${sr} Hz: the pitch of a clean pluck in every frame, within ${limit} cent`, none === 0 && worst <= limit, `${none} missed, ${worst.toFixed(3)} cents`);
  // the processor's own time, not the clock's: other programs run too
  if (sr === 48000) check('48000 Hz: a frame takes under 4 ms of the processor', ms / runs < 4, `${(ms / runs).toFixed(2)} ms`);
}

/* A stiff string heard through a phone: partials stretched (B), the low end
   cut by the microphone, a little hiss. The first pass alone reads these 5 to
   6 cents sharp while the upper partials ring; the second brings it under a
   cent. */
for (const [B, limit] of [[5e-5, 0.6], [1.5e-4, 1.3]]) {
  let worst = 0, none = 0;
  for (let i = 0; i < 6; i++) {
    const x = string(48000, { f0: at(i, 9), B, seed: 5 + i });
    S.highpass(x, 48000, 150); S.highpass(x, 48000, 150);
    const r = S.rng(4);
    for (let k = 0; k < x.length; k++) x[k] += 0.002 * S.gauss(r);
    const got = frames(x, 48000, at(i, 9));
    worst = Math.max(worst, got.max);
    none += got.none;
  }
  check(`stiff strings (B = ${B}) through a phone: within ${limit} cent of the fundamental`, none === 0 && worst <= limit, `${none} missed, ${worst.toFixed(3)}`);
}

{
  // no odd partials: the wave repeats every half period, and twice that is among the candidates
  const x = string(48000, { f0: at(0), weights: [0, 1, 0, 0.5, 0, 0.3] }), det = P.createDetector(48000), r = det.analyse(x.subarray(24000 - det.need, 24000));
  check('a low E with no odd partials reads as the E over it, with the low E itself among the longer periods',
    Math.abs(P.centsBetween(r.freq, 2 * at(0))) < 2 && r.cands[0].k === 1 && r.cands.some(c => c.k === 2 && Math.abs(P.centsBetween(c.freq, at(0))) < 2), JSON.stringify(r.cands));
  check('a reading lists its own period first and at most the three multiples of it', r.cands[0].k === 1 && r.cands[0].freq === r.freq && r.cands.length <= 4 && r.cands.every((c, k) => !k || (c.k > r.cands[k - 1].k && c.k <= 4)));
  const none = [null, new Float32Array(0), new Float32Array(det.need - 1), new Float32Array(det.need)].map(v => det.analyse(v));
  check('too few samples, or silence: no pitch, and no error', none.every(v => v.freq === 0 && !v.cands.length));
  check('the second pass leaves a frequency it cannot better as it was', det.refineFreq(new Float32Array(10), 100) === 100 && det.refineFreq(null, 100) === 100 && det.refineFreq(x, 0) === 0);
}

/* ── Loud and clear enough ───────────────────────────────────────────── */

{
  const det = P.createDetector(48000), over = (gate, x) => { let n = 0, all = 0; for (let end = det.need; end <= x.length; end += 1600) { all++; if (gate.pass(det.analyse(x.subarray(end - det.need, end)))) n++; } return n / all; };
  check('white noise does not pass, nor silence, nor no reading', over(P.createGate(), S.noise(48000, 2, 0.05)) === 0 && over(P.createGate(), new Float32Array(48000)) === 0 && P.createGate().pass(null) === false);
  check('a pluck passes in every frame', over(P.createGate(), string(48000, { f0: at(1), amp: 0.1 })) === 1);
  check('…and under the floor (-56 dBFS) in none', over(P.createGate(), string(48000, { f0: at(1), amp: 0.0012 })) === 0);
  // The room gets louder: a pluck only just over the old floor no longer counts.
  const gate = P.createGate(), loud = S.noise(48000, 2, 0.02, 4);
  // the level the detector sees, after its low-pass: well under the 0.02 put in
  const level = det.analyse(loud.subarray(0, det.need)).rms;
  over(gate, loud);
  check('the gate follows a loud room up', gate.room() > 0.75 * level, `${gate.room()} for a room at ${level}`);
  const reading = amp => det.analyse(string(48000, { f0: at(1), amp }).subarray(30000 - det.need, 30000));
  check('…and then a faint pluck is not over it, while a real one is', !gate.pass(reading(0.01)) && gate.pass(reading(0.3)));
  for (let k = 0; k < 40; k++) gate.pass(det.analyse(S.noise(48000, det.need / 48000 + 0.001, 0.0002, k + 1)));
  check('…and it comes down again when the room is quiet', gate.room() < 0.001, gate.room());
  const g2 = P.createGate();
  over(g2, string(48000, { f0: at(3) }, 2));
  check('a ringing string does not raise the room', g2.room() < 0.001, g2.room());
}

/* ── What the page shows ─────────────────────────────────────────────── */

const feed = (tr, list) => { let s = null; for (const [t, hit] of list) s = tr.update(t, hit); return s; };
const H = (i, cents) => ({ i, cents, freq: at(i, cents) });

{
  const list = [10, 3, 1, 2];
  check('the median of an even number lies between the middle two, and the list is left as it was', P.median(list) === 2.5 && P.median([5, 1, 9]) === 5 && list.join() === '10,3,1,2', P.median(list));
}
{
  const tr = P.createTracker();
  let s = tr.update(-100, null);
  check('nothing heard yet: nothing shown', s.string === null && s.cents === null && s.freq === null && !s.live && !s.shown && !s.inTune, JSON.stringify(s));
  s = tr.update(0, H(1, -20));
  check('the first string heard is shown at once', s.string === 1 && s.live && s.shown && s.cents === -20, JSON.stringify(s));
  s = feed(tr, [[30, H(1, -21)], [60, H(1, -19)], [90, H(4, 3)]]);
  check('another string takes over at its first reading, with its own cents', s.string === 4 && s.cents === 3 && Math.abs(s.freq - at(4, 3)) < 1e-9, JSON.stringify(s));
  s = tr.update(330, null);
  check('240 ms without a reading: live still', s.live && s.shown);
  s = tr.update(360, null);
  check('…and after 270 it is shown, dimmed', s.shown && !s.live && s.string === 4, JSON.stringify(s));
  s = tr.update(1680, null);
  check('…for 1.6 s', s.shown);
  s = tr.update(1710, null);
  check('…and then goes', !s.shown && s.string === 4);
}
{
  const tr = P.createTracker();
  let s = feed(tr, [[0, H(3, 40)], [30, H(3, 41)], [60, H(3, -200)], [90, H(3, 39)], [120, H(3, 40)]]);
  check('the median throws out a wild reading', Math.abs(s.cents - 40) < 1e-9, s.cents);
  check('the frequency shown goes with the median', Math.abs(P.centsBetween(s.freq, P.STRINGS[3].freq) - s.cents) < 1e-6);
  const rising = feed(P.createTracker(), [[0, H(3, 10)], [30, H(3, 20)], [60, H(3, 30)]]);
  check('…and not with the first of them', Math.abs(rising.freq - at(3, 20)) < 1e-9, rising.freq);
  s = feed(tr, [[150, H(3, 10)], [180, H(3, 10)], [210, H(3, 10)], [240, H(3, 10)]]);
  check('…of the last seven readings', s.cents === 10, s.cents);
  s = tr.update(720, H(3, 30));
  check('…and of none older than 450 ms', s.cents === 30, s.cents);
}
{
  const tr = P.createTracker();
  let s = null, t = 0, first = null, count = 0;
  for (; t <= 2000; t += 30) {
    s = tr.update(t, H(0, -2 + (t % 60 ? 1 : 0)));
    if (s.justTuned !== null) { count++; if (first === null) first = t; }
  }
  check('in tune once within 5 cents for 300 ms', first !== null && first >= 300 && first <= 360, first);
  check('"just tuned" comes once, not every frame', count === 1, count);
  check('the string is marked tuned, and no other', s.inTune && s.tuned.join() === 'true,false,false,false,false,false', s.tuned.join());
  const kept = s;
  s = tr.update(t += 400, null);
  check('quiet: no longer in tune, but its mark stays', !s.inTune && !s.live && s.tuned[0], JSON.stringify(s));
  let again = 0;                                     // how often it is said to be tuned from here on
  for (let k = 0; k < 20; k++) { s = tr.update(t += 30, H(0, 0)); if (s.justTuned !== null) again++; }
  check('plucked again and still in tune: that is no news', s.inTune && again === 0, again);
  for (let k = 0; k < 10; k++) s = tr.update(t += 30, H(0, -9));
  check('9 cents out leaves the mark (under 12), but is not in tune', s.tuned[0] && !s.inTune);
  for (let k = 0; k < 20; k++) { s = tr.update(t += 30, H(0, 1)); if (s.justTuned !== null) again++; }
  check('…and in tune again after that it is no news either', s.inTune && again === 0, again);
  for (let k = 0; k < 14; k++) s = tr.update(t += 30, H(0, -30));
  check('30 cents out for under 400 ms leaves it too', s.tuned[0]);
  for (let k = 0; k < 8; k++) s = tr.update(t += 30, H(0, -30));
  check('…and for longer takes it away', !s.tuned[0]);
  check('…though not from what was told before', kept.tuned[0]);
  for (let k = 0; k < 20; k++) s = tr.update(t += 30, H(0, 1));
  tr.reset();
  s = tr.update(t += 30, null);
  check('reset forgets the string, not the marks', s.string === null && s.tuned[0]);
  tr.clearTuned();
  check('clearTuned clears the marks', tr.update(t += 30, null).tuned.every(v => !v));
}
{
  const tr = P.createTracker();
  let s = feed(tr, [[0, H(2, 1)], [30, H(2, 1)], [60, H(2, 1)], [900, null], [1000, H(2, 1)], [1030, H(2, 1)]]);
  check('in tune for a moment, quiet, and in tune for a moment again is not in tune for 300 ms', !s.inTune && !s.tuned[2], JSON.stringify(s));
  s = feed(tr, [[1060, H(2, 1)], [1090, H(2, 1)], [1200, H(2, 1)], [1310, H(2, 1)]]);
  check('…and going on it is', s.inTune && s.justTuned === 2, JSON.stringify(s));
}
{
  // the page's stricter setting, and any note at all, where a hit's number is the note's
  const tr = P.createTracker({ strings: 128 });
  tr.options.inTuneCents = 2;
  tr.options.offTuneCents = 6;
  let s = null, t = 0;
  for (; t <= 600; t += 30) s = tr.update(t, { i: 69, cents: 4, freq: 441 });
  check('asked for 2 cents, 4 is not in tune', !s.inTune && !s.tuned[69] && s.tuned.length === 128);
  for (let k = 0; k < 20; k++) s = tr.update(t += 30, { i: 69, cents: 1.5, freq: 440.4 });
  check('…and 1.5 is', s.inTune && s.tuned[69]);
  for (let k = 0; k < 30; k++) s = tr.update(t += 30, { i: 69, cents: 7, freq: 441.8 });
  check('…and 7 takes the mark away', !s.tuned[69]);
  s = tr.update(t += 30, { i: 70, cents: 0, freq: 466.2 });
  s = tr.update(t + 200, { i: 69, cents: 0, freq: 440 });
  check('a string that comes back has to be in tune for 300 ms anew', !s.inTune);
}

/* ── Which way to turn ───────────────────────────────────────────────── */

{
  // Seen from the front, headstock up. Posts: the string leaves on the
  // inside, so a left post tightens anticlockwise, a right one clockwise.
  // Keys: one worm gear for both sides, every key tightens anticlockwise
  // seen from its end - the front of a left key rolls up, of a right key down.
  const rows = [];
  let cases = 0;
  for (const row of [false, true]) for (const lefty of [false, true]) for (const reverse of [false, true]) for (let i = 0; i < 6; i++) for (const cents of [-20, 20]) {
    const w = P.turn(i, cents, { lefty, reverse, row }), left = (row || i < 3) !== lefty, tighten = cents < 0;
    let front = left === tighten ? 'up' : 'down';
    if (reverse) front = front === 'up' ? 'down' : 'up';
    cases++;
    if (w.side !== (left ? 'left' : 'right') || w.tighten !== tighten || w.post !== (left === tighten ? 'ccw' : 'cw') || w.keyFront !== front) rows.push(JSON.stringify({ i, cents, lefty, reverse, row, w }));
  }
  check(`sides, posts and keys in all ${cases} cases: three a side or six in a row, right- or left-handed, keys reversed or not`, cases === 96 && !rows.length, rows.join(' '));
  const say = (i, cents, o) => { const w = P.turn(i, cents, o); return `${w.side} ${w.keyFront} ${w.post}`; };
  check('a flat low E: on the left, roll the key\'s front up, the post goes anticlockwise', say(0, -10) === 'left up ccw', say(0, -10));
  check('a flat high E: on the right, roll the key\'s front down, the post goes clockwise', say(5, -10) === 'right down cw', say(5, -10));
  check('…with six keys in a row it is on the left like the others', say(5, -10, { row: true }) === 'left up ccw', say(5, -10, { row: true }));
  check('a left-handed low E is on the right', say(0, -10, { lefty: true }) === 'right down cw', say(0, -10, { lefty: true }));
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}

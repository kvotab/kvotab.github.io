#!/usr/bin/env node
/* What moves a music file's key (karaoke/js/karaoke-shift.js), by what comes
   out of it: nothing changed where nothing is to be, tones at the pitch asked
   for and as loud and clean as they went in, both channels together, an attack
   in its place, a change at the sample it was asked for, silence, and what is
   forgotten. Then the audio worklet around it, with stand-ins for the
   browser's side.

       node karaoke/tests/test-shift.js

   No network and no browser. The sound is made here, tone by tone, so that
   what ought to come out is known. How it sounds with music is for ears; how
   the page plays through it is in test-ui.py. Exit status is 0 when every
   check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const FILE = path.join(__dirname, '..', 'js', 'karaoke-shift.js');
const K = require(FILE);

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'ok    ' : 'FAIL  ') + label + (ok ? '' : ': ' + JSON.stringify(got) + ' (expected ' + JSON.stringify(want) + ')'));
  if (!ok) failures.push(label);
}

const RATE = 44100, SEC = RATE;
const NONE = 1e-12;      // what numbers that are written with sixteen digits leave of nothing
let seed = 1;
const chance = () => { seed = Math.imul(seed, 1664525) + 1013904223 | 0; return (seed >>> 0) / 4294967296; };      // the same numbers in every run
const noise = (n, a = 0.5) => Float32Array.from({ length: n }, () => a * (2 * chance() - 1));
const sine = (f, n, a = 0.5, ph = 0, rate = RATE) => Float32Array.from({ length: n }, (_, i) => a * Math.sin(2 * Math.PI * f * i / rate + ph));
const semis = (k) => Math.pow(2, k / 12);
const db = (x) => 20 * Math.log10(x);

// Sound through a Shifter, block by block; o.before(s, at) is called ahead of each block. What comes back begins where
// what went in does: the delay is taken off.
function run(l, r, o = {}) {
  const s = o.shifter || new K.Shifter(o.rate || RATE), size = o.block || 128;
  if (o.ratio) s.set(o.ratio);
  const n = l.length + s.delay, L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i += size) {
    const m = Math.min(size, n - i), a = new Float32Array(m), b = new Float32Array(m), x = new Float32Array(m), y = new Float32Array(m);
    for (let k = 0; k < m; k++) { a[k] = l[i + k] || 0; b[k] = r[i + k] || 0; }
    if (o.before) o.before(s, i);
    s.process(a, b, x, y, m);
    L.set(x, i); R.set(y, i);
  }
  return { L: L.subarray(s.delay), R: R.subarray(s.delay), early: L.subarray(0, s.delay), s };
}
// A tone of the frequency f in x[from..to]: how loud it is, its phase, and by how many decibels it is above everything else there.
function tone(x, f, from, to, rate = RATE) {
  let c = 0, s = 0, rest = 0;
  const n = to - from;
  for (let i = from; i < to; i++) { const w = 2 * Math.PI * f * i / rate; c += x[i] * Math.cos(w); s += x[i] * Math.sin(w); }
  c *= 2 / n; s *= 2 / n;
  for (let i = from; i < to; i++) { const w = 2 * Math.PI * f * i / rate; rest += (x[i] - c * Math.cos(w) - s * Math.sin(w)) ** 2; }
  return { amp: Math.hypot(c, s), phase: Math.atan2(c, s), clean: 10 * Math.log10(n * (c * c + s * s) / 2 / Math.max(rest, 1e-30)) };
}
const most = (a, b) => { let d = 0; for (let i = 0; i < b.length; i++) d = Math.max(d, Math.abs(a[i] - b[i])); return d; };
const loudest = (x, from = 0, to = x.length) => { let d = 0; for (let i = from; i < to; i++) d = Math.max(d, Math.abs(x[i])); return d; };
const energy = (x, from, to) => { let e = 0; for (let i = Math.max(0, from); i < Math.min(x.length, to); i++) e += x[i] * x[i]; return e; };

// ── the Fourier transform ──────────────────────────────────────────────────
for (const n of [256, 2048]) {      // a power of four, and one that is none
  const re = Float64Array.from({ length: n }, () => chance() - 0.5), im = Float64Array.from({ length: n }, () => chance() - 0.5);
  const R = re.slice(), I = im.slice(), f = K.fourier(n);
  f(R, I);
  let off = 0;
  for (let k = 0; k < n; k++) {
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) { const w = -2 * Math.PI * ((k * i) % n) / n, c = Math.cos(w), s = Math.sin(w); a += re[i] * c - im[i] * s; b += re[i] * s + im[i] * c; }
    off = Math.max(off, Math.abs(a - R[k]), Math.abs(b - I[k]));
  }
  f(I, R);
  let back = 0;
  for (let i = 0; i < n; i++) back = Math.max(back, Math.abs(R[i] / n - re[i]), Math.abs(I[i] / n - im[i]));
  check('the transform of ' + n + ' numbers is the sum it stands for, and backwards it gives them again', [off < 1e-11, back < 1e-14], [true, true]);
}

// ── nothing to change ──────────────────────────────────────────────────────
{
  seed = 101;
  const l = noise(SEC), r = noise(SEC, 0.3);
  const o = run(l, r);
  check('in its own key the sound comes out as it went in, both channels, to a part in a million', [most(o.L, l) < 1e-6, most(o.R, r) < 1e-6], [true, true]);
  check('as many samples later as it says, and before that nothing', [o.s.delay, loudest(o.early) < NONE], [9077, true]);
  check('about a fifth of a second, whatever rate a browser plays at', [22050, 44100, 48000, 88200, 96000].map((rate) => { const d = new K.Shifter(rate).delay / rate; return d > 0.18 && d < 0.22; }), Array(5).fill(true));
  const b = run(l, l, { ratio: semis(3) }).L;
  check('how many samples come at a time makes no difference', [37, 1000, 4096].map((block) => most(run(l, l, { ratio: semis(3), block }).L, b)), [0, 0, 0]);
  check('one channel alone is in both that come out', (() => {
    const s = new K.Shifter(RATE), x = new Float32Array(128), y = new Float32Array(128);
    let same = true, loud = 0;
    for (let i = 0; i + 128 <= SEC / 2; i += 128) { s.process(l.subarray(i, i + 128), undefined, x, y, 128); same = same && most(x, y) < NONE; loud = Math.max(loud, loudest(x)); }
    return [same, loud > 0.4];
  })(), [true, true]);
}

// ── tones ──────────────────────────────────────────────────────────────────
{
  seed = 102;
  const bad = [];
  for (const k of [-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6]) {
    for (const f of [82.4, 220, 440.3, 1318.5, 5000]) {
      const t = tone(run(sine(f, 2 * SEC), sine(f, 2 * SEC), { ratio: semis(k) }).L, f * semis(k), SEC / 2, 3 * SEC / 2);
      if (Math.abs(db(t.amp / 0.5)) > 0.1 || t.clean < (f === 5000 ? 75 : 40)) bad.push([k, f, db(t.amp / 0.5).toFixed(2), t.clean.toFixed(0)]);
    }
  }
  check('a tone from the low E of a guitar to 5 kHz, moved by any of the keys there are, is at the pitch it is to be, as loud within a tenth of a decibel, and 40 dB above all else (at 5 kHz 75)', bad, []);
  const ends = [K.LEAST, K.MOST].map((ratio) => [ratio, tone(run(sine(440, 2 * SEC), sine(440, 2 * SEC), { ratio }).L, 440 * ratio, SEC / 2, 3 * SEC / 2)]);
  check('so it is at the two ends of what the page asks for: six semitones down at one and a half times the pace, six up at half of it', ends.map(([ratio, t]) => [ratio.toFixed(3), Math.abs(db(t.amp / 0.5)) < 0.1, t.clean > 40]), [['0.471', true, true], ['2.828', true, true]]);
  check('and at a browser’s 48 kHz', (() => { const t = tone(run(sine(440, 96000, 0.5, 0, 48000), sine(440, 96000, 0.5, 0, 48000), { ratio: semis(-3), rate: 48000 }).L, 440 * semis(-3), 24000, 72000, 48000); return [Math.abs(db(t.amp / 0.5)) < 0.1, t.clean > 40]; })(), [true, true]);
  const f = 523.25, o = run(sine(f, 2 * SEC, 0.5), sine(f, 2 * SEC, 0.125, 1), { ratio: semis(4) });
  const a = tone(o.L, f * semis(4), SEC / 2, 3 * SEC / 2), b = tone(o.R, f * semis(4), SEC / 2, 3 * SEC / 2);
  check('a tone that is louder in one ear and later in the other stays so', [Math.abs(db(b.amp / a.amp) - db(0.25)) < 0.1, Math.abs(Math.atan2(Math.sin(b.phase - a.phase - 1), Math.cos(b.phase - a.phase - 1))) < 0.02], [true, true]);
  const chord = [110, 164.8, 220, 277.2, 329.6, 440], n = 2 * SEC, mix = new Float32Array(n);
  chord.forEach((x, k) => { const s = sine(x, n, 0.1, k); for (let i = 0; i < n; i++) mix[i] += s[i]; });
  check('a chord is the same chord in the other key: each of its notes within half a decibel', [-5, -2, 3, 6].map((k) => { const x = run(mix, mix, { ratio: semis(k) }).L; return chord.every((g) => Math.abs(db(tone(x, g * semis(k), SEC / 2, 3 * SEC / 2).amp / 0.1)) < 0.5); }), [true, true, true, true]);
  const high = run(sine(15000, SEC), sine(15000, SEC), { ratio: 2 }).L;
  check('what would be higher than there are samples for is left out, and does not come back lower', loudest(high, SEC / 4, 3 * SEC / 4) < 0.005);
  // pieces of noise laid over each other do not add up as those of a tone do: it comes out a little softer
  const loud = [-6, -3, 3, 6].map((k) => { const x = run(noise(2 * SEC), noise(2 * SEC), { ratio: semis(k) }).L; return [10 * Math.log10(energy(x, SEC / 2, 3 * SEC / 2) / SEC / (0.25 / 3) * Math.max(1, semis(k))), x.every(Number.isFinite)]; });
  check('noise is as loud in another key within two decibels, less what is too high to be heard there, and is nowhere out of bounds', loud.map(([d, ok]) => [d > -2 && d < 0, ok]), Array(4).fill([true, true]));
}

// ── attacks ────────────────────────────────────────────────────────────────
{
  // a drum: many tones that begin at once and die away, over nothing
  const at = SEC, n = 2 * SEC, ms = RATE / 1000;
  const drum = (which) => {
    seed = which;
    const x = new Float32Array(n);
    for (let k = 0; k < 60; k++) { const f = 100 * Math.pow(60, chance()), ph = 6.28 * chance(); for (let i = at; i < at + RATE / 3; i++) x[i] += 0.05 * Math.exp(-(i - at) / 1500) * Math.sin(2 * Math.PI * f * (i - at) / RATE + ph); }
    return x;
  };
  const come = (y) => { const part = energy(y, 0, n) / 10; let e = 0, i = 0; while (e < part) { e += y[i] * y[i]; i++; } return i; };      // when a tenth of its energy has come
  const wrong = [];
  for (const which of [11, 22, 33]) {
    const x = drum(which), all = energy(x, 0, n);
    for (const k of [-6, -3, 2, 6]) {
      const y = run(x, x, { ratio: semis(k) }).L, e = energy(y, 0, n);
      const before = 10 * Math.log10(energy(y, 0, Math.round(at - 2 * ms)) / e), off = (come(y) - come(x)) / ms, loud = 10 * Math.log10(e / all);
      if (before > -12 || Math.abs(off) > 5 || Math.abs(loud) > 1.5) wrong.push([which, k, before.toFixed(0), off.toFixed(1), loud.toFixed(1)]);
    }
  }
  check('a drum’s stroke is where it was, within five milliseconds, and as loud, and hardly anything of it is heard before it', wrong, []);
  // a low one: a tone that falls as it dies away. Before a stroke that lies where it is to be there is next to nothing,
  // and at the highest ratio the page asks for no part of it comes round to the other end of a piece.
  const thump = new Float32Array(3 * SEC), hits = Array.from({ length: 10 }, (_, k) => Math.round(SEC * (0.3 + 0.25 * k)) + 97 * k);
  for (const p of hits) for (let i = 0; i < 6000; i++) thump[p + i] += 0.8 * Math.sin(2 * Math.PI * (50 + 100 * Math.exp(-i / 600)) * i / RATE) * Math.exp(-i / 2500);
  const echo = [3, 6, null].map((k) => { const y = run(thump, thump, { ratio: k ? semis(k) : K.MOST }).L; return Math.max(...hits.map((p) => 10 * Math.log10((energy(y, Math.round(p - 40 * ms), Math.round(p - 2 * ms)) + NONE) / energy(y, p, Math.round(p + 40 * ms))))); });
  check('a low drum moved up, by three semitones, by six and at half the pace too: what comes of it before the stroke is 35 dB under the stroke or less', echo.map((e) => (e < -35 ? 'less' : e.toFixed(0))), ['less', 'less', 'less']);
  const x = drum(11);
  const tuned = new Float32Array(n);
  tuned.set(sine(330, n, 0.3));
  for (let i = 0; i < n; i++) tuned[i] += x[i];
  const y = run(tuned, tuned, { ratio: semis(3) }).L;
  check('and a tone that sounds under it goes on', [[SEC / 4, 3 * SEC / 4], [SEC + SEC / 2, 2 * SEC - SEC / 10]].map(([a, b]) => Math.abs(db(tone(y, 330 * semis(3), a, b).amp / 0.3)) < 0.2), [true, true]);
}

// ── a change on the way ────────────────────────────────────────────────────
{
  const n = 3 * SEC, at = Math.round(1.5 * SEC), l = sine(440, n);
  const y = run(l, l, { ratio: semis(-2), before: (s, i) => { if (i === 128 * 100) s.set(semis(3), at); } }).L;
  const old = 440 * semis(-2), next = 440 * semis(3);
  const w = 3000, part = (from) => { const a = tone(y, old, from, from + w).amp, b = tone(y, next, from, from + w).amp; return a > 4 * b ? 'old' : b > 4 * a ? 'new' : 'both'; };
  check('asked for another key from a sample on: until then the old one, from then on the new', [part(at - 2 * w), part(at - Math.round(1.7 * w)), part(at + Math.round(0.7 * w)), part(at + w)], ['old', 'old', 'new', 'new']);
  let dip = 1;
  for (let from = at - SEC / 4; from < at + SEC / 4; from += 441) dip = Math.min(dip, loudest(y, from, from + 441) / 0.5);
  check('with no hole where they meet', dip > 0.6);
  const own = run(l, l, { ratio: semis(3), before: (s, i) => { if (i === 0) s.set(1, at); } }).L;
  check('and back in its own key it is the sound itself again, at its own pitch and as loud', (() => { const t = tone(own, 440, 2 * SEC, 5 * SEC / 2); return [Math.abs(db(t.amp / 0.5)) < 0.05, t.clean > 60]; })(), [true, true]);
  const s = new K.Shifter(RATE);
  s.set(1.1, 5000); s.set(1.2, 9000); s.set(1.3, 7000);
  check('of changes to come, one that comes sooner takes the place of those after it', s.changes, [{ at: 5000, ratio: 1.1 }, { at: 7000, ratio: 1.3 }]);
  s.set(0.9, 0);
  check('and one that is to be now, of all of them', [s.ratio, s.changes], [0.9, []]);
  check('no ratio is taken that it is not made for', [100, 0.01, 'x', undefined].map((r) => { s.set(r); return s.ratio; }), [K.MOST, K.LEAST, 1, 1]);
}

// ── silence ────────────────────────────────────────────────────────────────
{
  seed = 103;
  const x = new Float32Array(4 * SEC);
  x.set(noise(SEC / 2), 0);
  const again = noise(SEC, 0.4), from = 128 * Math.round(5 * SEC / 2 / 128);
  x.set(again, from);
  let slept = false;
  const o = run(x, x, { before: (s, i) => { if (i > 2 * SEC && i < from) slept = slept || s.idle; } });
  check('silence comes out as silence, and in a long one it does no work', [loudest(o.L, SEC / 2 + 4096, from - 4096) < 1e-9, slept], [true, true]);
  check('sound after it is that sound and nothing of what was before', [most(o.L.subarray(from, from + SEC), again) < 1e-6, loudest(o.L, from - 4096, from) < 1e-6], [true, true]);
  let most1 = 0;
  { const s = new K.Shifter(RATE), look = s.look, a = new Float32Array(128); let n = 0; s.look = function (...y) { n++; return look.apply(this, y); };
    for (let i = 0; i < 4 * SEC; i += 128) { n = 0; s.process(x.subarray(i, i + 128), x.subarray(i, i + 128), a, a, 128); if (i > SEC) most1 = Math.max(most1, n); } }
  check('and it wakes with no more to do than at any other moment: two looks at a piece of sound or fewer, whatever comes in', most1 <= 2, true);
  const o2 = run(x, x, { ratio: semis(5) }), o3 = run(again, again, { ratio: semis(5) });
  const heard = (y, a) => energy(y, a + SEC / 4, a + 3 * SEC / 4);
  check('in another key too: nothing in the silence, and after it as loud as with none before it', [loudest(o2.L, SEC / 2 + 8192, from - 8192) < 1e-9, Math.abs(10 * Math.log10(heard(o2.L, from) / heard(o3.L, 0))) < 0.3], [true, true]);
}

// ── what is forgotten ──────────────────────────────────────────────────────
{
  seed = 104;
  const l = noise(SEC), next = noise(SEC, 0.3);
  const a = run(l.subarray(0, 128 * 150), l.subarray(0, 128 * 150), { ratio: semis(2) });
  a.s.set(semis(-3), a.s.frame + 50000);
  a.s.flush();
  check('told to forget: the key asked for last is the one in force, from now on', [a.s.ratio === semis(-3), a.s.changes.length, a.s.frame], [true, 0, 0]);
  a.s.set(1);
  const b = run(next, next, { shifter: a.s });
  check('and nothing of what was on its way comes: what goes in next comes out alone', [loudest(b.early) < NONE, most(b.L, next) < 1e-6], [true, true]);
}

// ── the audio worklet ──────────────────────────────────────────────────────
{
  const made = {}, told = [];
  const world = vm.createContext({ sampleRate: 48000, currentFrame: 4800, Math, Float32Array, Float64Array, Int32Array, Uint8Array,
    AudioWorkletProcessor: class { constructor() { this.port = { onmessage: null, postMessage: (m) => told.push(m) }; } },
    registerProcessor: (name, kind) => { made[name] = kind; } });
  vm.runInContext(fs.readFileSync(FILE, 'utf8'), world, { filename: 'karaoke-shift.js' });
  check('in a browser the file is the processor ka-shift, and says by how much it is late as soon as it is there', [Object.keys(made), (() => { const p = new made['ka-shift'](); return [told.length, told[0].delay === p.shifter.delay]; })()], [['ka-shift'], [1, true]]);

  const p = new made['ka-shift']();
  const n = 48000 * 2, f = 440, x = sine(f, n, 0.5, 0, 48000), out = new Float32Array(n);
  let alive = true;
  const go = (i, input) => {
    const a = new Float32Array(128), b = new Float32Array(128);
    alive = p.process([input ? [x.subarray(i, i + 128), x.subarray(i, i + 128)] : []], [[a, b]]) === true && alive;
    out.set(a, i);
    world.currentFrame += 128;
  };
  world.currentFrame = 100096;
  p.port.onmessage({ data: { flush: true, ratio: semis(-2) } });
  const began = world.currentFrame, when = began + 128 * 300;
  for (let i = 0; i + 128 <= n; i += 128) {
    if (i === 128 * 100) p.port.onmessage({ data: { ratio: semis(2), at: when } });
    go(i, true);
  }
  const d = p.shifter.delay, at = (from) => { const y = out.subarray(from + d, from + d + 4800); return [semis(-2), semis(2)].map((r) => tone(y, f * r, 0, 4800, 48000).amp > 0.45); };
  check('its messages: a key from now on, and one from a moment of the browser’s own clock', [at(128 * 300 - 9600), at(128 * 300 + 4800)], [[true, false], [false, true]]);
  world.currentFrame += 128;
  for (let i = 0; i < 128 * 400; i += 128) go(i, false);
  check('with nothing playing into it, silence, and it stays there for the next song', [loudest(out, 128 * 300, 128 * 400), alive], [0, true]);
  p.port.onmessage({ data: { flush: true } });
  p.port.onmessage({ data: null });
  check('told to forget and nothing more, it keeps its key', p.shifter.ratio === semis(2));
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) {
  console.log('failed:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}

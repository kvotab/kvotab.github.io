#!/usr/bin/env node
/* gitarr.html's ear, in Node: gitarr/js/gitarr-ear.js against plucked strings
   made in the test (synth.js), with no page and no browser.

       node gitarr/tests/test-ear.js

   It reads each signal as the page does the microphone: the newest window,
   about 33 times a second, each string plucked over the ones still ringing.
   Exit status 0 when every check passes. */
'use strict';

const path = require('path');
const P = require(path.join(__dirname, '../js/gitarr-pitch.js'));
const T = require(path.join(__dirname, '../js/gitarr-tunings.js'));
const E = require(path.join(__dirname, '../js/gitarr-ear.js'));
const S = require(path.join(__dirname, 'synth.js'));

let checks = 0;
const failures = [];
function check(label, ok, detail) {
  checks++;
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok || detail === undefined ? '' : ': ' + detail}`);
}

const STD = P.STRINGS.map(s => s.midi);
const NAME = i => (i === null ? '-' : `${P.STRINGS[i].name}${P.STRINGS[i].octave}`);
const at = (i, cents) => P.STRINGS[i].freq * Math.pow(2, (cents || 0) / 1200);

/* Every reading of a signal: [{ t, i, cents, freq, onset, rms, score }], t in
   seconds. The ear starts in silence, so the signal is heard from its first
   sample. `picked(t)` says which string the player has picked, if any. */
function read(x, sr, opts) {
  const o = opts || {}, ear = o.ear || E.createEar(sr, { strings: o.strings === undefined ? STD : o.strings, a4: o.a4 });
  const hop = Math.round(sr * 0.03), pad = new Float32Array(ear.need + x.length), out = [];
  pad.set(x, ear.need);
  for (let end = hop; end <= x.length; end += hop) {
    const t = end / sr;
    if (o.before) o.before(t, ear);
    const h = ear.hear(pad.subarray(end, end + ear.need), 1000 * t, o.picked ? o.picked(t) : null);
    out.push({ t, i: h.hit ? h.hit.i : null, cents: h.hit ? h.hit.cents : NaN, freq: h.hit ? h.hit.freq : NaN, onset: h.onset, rms: h.rms, score: h.score });
  }
  return out;
}
const silence = (sr, dur) => new Float32Array(Math.round(sr * dur));
const hiss = (x, level, seed) => { const r = S.rng(seed || 3); for (let k = 0; k < x.length; k++) x[k] += level * S.gauss(r); return x; };
/* One string, plucked a quarter of a second in; before it the faint hiss that
   every microphone has. */
const one = (sr, o, dur) => S.add(hiss(silence(sr, dur || 1.7), 1e-6), sr, Object.assign({ at: 0.25, seed: 7 }, o));
/* The readings from `from` seconds after that pluck on, against the truth. */
function judge(list, want, cents, from) {
  const l = list.filter(r => r.t > 0.25 + (from === undefined ? 0.36 : from));
  return { n: l.length, none: l.filter(r => r.i === null).length, wrong: l.filter(r => r.i !== null && r.i !== want).length,
    max: Math.max(0, ...l.filter(r => r.i === want).map(r => Math.abs(r.cents - cents))) };
}
const fine = (j, limit) => j.n > 20 && !j.none && !j.wrong && j.max <= limit;
const add = (a, b) => ({ n: a.n + b.n, none: a.none + b.none, wrong: a.wrong + b.wrong, max: Math.max(a.max, b.max) });
const say = j => `readings ${j.n}, none ${j.none}, wrong ${j.wrong}, worst ${j.max.toFixed(3)} cents`;
/* what was shown, run by run: "- x7, A2 x20" */
function runs(list, name) {
  const out = [];
  for (const r of list) { const l = out[out.length - 1]; if (l && l.i === r.i) l.n++; else out.push({ i: r.i, n: 1 }); }
  return out.map(l => `${(name || NAME)(l.i)} x${l.n}`).join(', ');
}

/* ── The transform ───────────────────────────────────────────────────── */

{
  const n = 64, r = S.rng(5), re = Float64Array.from({ length: n }, () => r() - 0.5), im = Float64Array.from({ length: n }, () => r() - 0.5);
  const a = re.slice(), b = im.slice();
  E.createFft(n)(a, b);
  let off = 0;
  for (let k = 0; k < n; k++) {
    let x = 0, y = 0;
    for (let i = 0; i < n; i++) { const w = -2 * Math.PI * i * k / n; x += re[i] * Math.cos(w) - im[i] * Math.sin(w); y += re[i] * Math.sin(w) + im[i] * Math.cos(w); }
    off = Math.max(off, Math.hypot(x - a[k], y - b[k]));
  }
  check('the transform is the sum it stands for, to the last digits', off < 1e-12, off);
}

/* ── One string: the right one, and how far out ──────────────────────── */

for (const [sr, strings, cents] of [[48000, [0, 1, 2, 3, 4, 5], [-45, 0, 33]], [44100, [0, 1, 2, 3, 4, 5], [-12, 80]],
  [8000, [0, 3, 5], [7]], [16000, [0, 2, 5], [-90, 20]], [22050, [1, 5], [7]], [24000, [0, 4], [7]], [32000, [0, 5], [7]], [88200, [0, 5], [7]], [96000, [0, 5], [-20]], [192000, [0], [7]]]) {
  let j = { n: 0, none: 0, wrong: 0, max: 0 };
  for (const i of strings) for (const c of cents) j = add(j, judge(read(one(sr, { f0: at(i, c), seed: 11 + i }), sr), i, c));
  check(`${sr} Hz: the right string in every reading, within 0.1 cent`, fine(j, 0.1), say(j));
}

/* A real string is stiff, and its partials run sharp of the multiples. The
   ear weighs the first five, so the reading runs a little sharp with them. */
for (const [B, limit] of [[5e-5, 0.6], [1e-4, 1.2], [2e-4, 2.3]]) {
  let j = { n: 0, none: 0, wrong: 0, max: 0 };
  for (let i = 0; i < 6; i++) {
    const x = one(48000, { f0: at(i, -10), B, seed: 5 + i });
    S.highpass(x, 48000, 170); S.highpass(x, 48000, 170);
    j = add(j, judge(read(hiss(x, 0.002), 48000), i, -10));
  }
  check(`stiff strings (B = ${B}) through a phone: the right string, within ${limit} cents`, fine(j, limit), say(j));
}

/* ── The octave trap ─────────────────────────────────────────────────── */

for (const [label, i, c, o, hp] of [
  ['low E, fundamental 34 dB down, odd partials weak', 0, 0, { weights: [0.02, 1, 0.08, 0.5, 0.05, 0.3, 0.03, 0.2] }],
  ['low E with its second partial four times the first', 0, 0, { weights: [0.25, 1, 0.5, 0.4, 0.3, 0.2] }],
  ['low E, third partial loudest', 0, 0, { weights: [0.05, 0.3, 1, 0.2, 0.1, 0.3] }],
  ['low E with no fundamental at all, 30 cents flat', 0, -30, { weights: [0, 1, 0.7, 0.5, 0.4, 0.3] }],
  ['low E through a 200 Hz high-pass', 0, 0, {}, 200],
  ['A with no fundamental', 1, 20, { weights: [0, 1, 0.6, 0.5, 0.3, 0.3] }],
  ['A, third partial loudest (an E4)', 1, 0, { weights: [0.3, 0.4, 1, 0.3, 0.2] }],
  ['D, second partial loudest', 2, 0, { weights: [0.3, 1, 0.3, 0.2] }],
  ['G as good as a pure tone', 3, -20, { weights: [1, 0.1, 0.05] }],
  ['B, third partial strong', 4, 0, { weights: [0.5, 0.2, 1] }],
  ['high E as a pure tone', 5, 12, { weights: [1] }],
  ['high E 45 cents flat', 5, -45, {}],
  ['low E 180 cents flat', 0, -180, {}],
  ['low E 180 cents sharp', 0, 180, {}],
  ['G 200 cents flat stays G', 3, -200, {}],
  ['D 200 cents flat stays D', 2, -200, {}],
]) {
  const x = one(24000, Object.assign({ f0: at(i, c) }, o));
  if (hp) { S.highpass(x, 24000, hp); S.highpass(x, 24000, hp); }
  const j = judge(read(x, 24000), i, c);
  check(`${label}: ${NAME(i)}`, fine(j, 0.5), say(j));
}

/* ── String after string, all left ringing ───────────────────────────── */

/* The six strings of a tuning in some order, 0.9 s apart, each up to 35
   cents out, soft and loud. */
function sixStrings(midi, seed, sr) {
  const r = S.rng(1000 + seed * 77), gap = 0.9, x = silence(sr, 0.3 + 6 * gap);
  for (let k = 0; k < 9; k++) r();
  const order = [0, 1, 2, 3, 4, 5].map(i => [r(), i]).sort((a, b) => a[0] - b[0]).map(v => v[1]);
  const plucks = order.map((i, k) => ({ i, at: 0.3 + k * gap, cents: Math.round((r() * 2 - 1) * 35) }));
  plucks.forEach((p, k) => S.add(x, sr, { f0: P.noteFreq(midi[p.i]) * Math.pow(2, p.cents / 1200), at: p.at, amp: 0.08 + 0.14 * r(), tau1: 1.4 + 1.6 * r(), B: 8e-5, seed: seed * 10 + k + 1 }));
  return { x: hiss(x, 0.0003), plucks, gap };
}
for (const t of T.LIST) {
  const sr = 16000, notes = T.make({ tuning: t.id }).letters;
  let late = [], wrong = [], worst = 0;
  for (const seed of [1, 2]) {
    const { x, plucks, gap } = sixStrings(t.midi, seed, sr), list = read(x, sr, { strings: t.midi });
    for (const p of plucks) {
      const mine = list.filter(r => r.t > p.at && r.t <= p.at + gap), first = mine.find(r => r.i === p.i);
      late.push(first ? 1000 * (first.t - p.at) : 9999);
      const after = mine.filter(r => r.t > p.at + 0.4);
      if (after.some(r => r.i !== p.i)) wrong.push(`${notes[p.i]} (string ${6 - p.i}): ${runs(mine, i => (i === null ? '-' : notes[i] + (6 - i)))}`);
      worst = Math.max(worst, ...after.filter(r => r.i === p.i).map(r => Math.abs(r.cents - p.cents)));
    }
  }
  late = late.sort((a, b) => a - b);
  check(`${t.name} (${notes.join(' ')}), one string after another, all ringing on: each of 12 plucks shown within 0.4 s and kept`,
    !wrong.length && late[11] <= 400, wrong.join('; ') || `the latest after ${late[11].toFixed(0)} ms`);
  check(`…within 0.2 s for half of them, and within 4 cents throughout`, late[5] <= 200 && worst <= 4, `${late[5].toFixed(0)} ms, ${worst.toFixed(2)} cents`);
}

/* The sum of an A and a D repeats at the low D under them, which is no string
   of the six, and nearest the low E. */
{
  const sr = 24000, x = hiss(silence(sr, 2.4), 1e-6);
  S.add(x, sr, { f0: at(1, 4), at: 0.2, amp: 0.25, seed: 2 });
  S.add(x, sr, { f0: at(2, -8), at: 1.1, amp: 0.2, seed: 4 });
  const list = read(x, sr), a = list.filter(r => r.t > 0.6 && r.t < 1.1), d = list.filter(r => r.t > 1.5);
  check('a D over a ringing A is a D, 8 cents flat', a.every(r => r.i === 1 && Math.abs(r.cents - 4) < 0.2) && d.every(r => r.i === 2 && Math.abs(r.cents + 8) < 1), runs(list));
}

/* ── Beats ───────────────────────────────────────────────────────────── */

/* Two strings that ring share partials (the A's third is the high E's
   first), a hair apart, and those swell and sink. A swell is no pluck. */
for (const [first, second, cents, seed] of [[5, 1, 5, 1], [5, 1, 12, 2], [4, 0, -14, 2], [4, 0, 12, 1], [5, 0, 5, 1], [0, 5, -6, 1]]) {
  const sr = 16000, x = silence(sr, 3.6);
  S.add(x, sr, { f0: at(first), at: 0.2, amp: 0.2, seed, B: 5e-5 });
  S.add(x, sr, { f0: at(second, cents), at: 1.2, amp: 0.2, seed: seed + 5, B: 5e-5 });
  const list = read(hiss(x, 0.0002), sr).filter(r => r.t > 1.6);
  check(`${NAME(second)} plucked ${cents} cents out over a ringing ${NAME(first)}: it stays on screen for two seconds, however they beat`,
    list.length > 60 && list.every(r => r.i === second), runs(list));
}

/* ── Picked by the player ────────────────────────────────────────────── */

{
  const sr = 24000, x = one(sr, { f0: at(1, -400) });
  const j = judge(read(x, sr, { picked: () => 1 }), 1, -400), a = judge(read(x, sr), 0, 100);
  check('A 400 cents flat, A picked: an A, -400', fine(j, 0.5), say(j));
  check('…which the ear by itself calls a low E, 100 cents sharp', fine(a, 0.5), say(a));
  const e = judge(read(one(sr, { f0: at(0, 30), weights: [0, 1, 0.4, 0.5, 0.3, 0.3] }), sr, { picked: () => 0 }), 0, 30);
  check('low E picked, its fundamental gone: 30 cents, not an octave', fine(e, 0.5), say(e));
  const all = S.add(S.add(hiss(silence(sr, 2.6), 1e-6), sr, { f0: at(3, 10), at: 0.25, amp: 0.2 }), sr, { f0: at(4, -20), at: 1.3, amp: 0.2, seed: 9 });
  const l = read(all, sr, { picked: t => (t > 1.2 ? 4 : 3) });
  check('the string picked is what a pluck is measured against', l.filter(r => r.t > 0.7 && r.t < 1.2).every(r => r.i === 3 && Math.abs(r.cents - 10) < 0.5) && l.filter(r => r.t > 1.75).every(r => r.i === 4 && Math.abs(r.cents + 20) < 0.5), runs(l));
}

/* A new string starts as slack as an octave under its note. Read an octave up
   it was one far too high, and the arrow went the wrong way. Every reading
   counts here, from the first one shown. */
for (const [how, o, strings] of [['close by', {}, [0, 1, 2, 3, 4, 5]], ['by a phone', { hp: 120 }, [0, 1, 5]], ['dying soon', { tau1: 0.6, seed: 31 }, [0, 1, 5]]]) {
  const sr = 16000, off = [];
  let n = 0;
  for (const i of strings) {
    for (const c of [-1150, -900, -600, -400, 400, 600]) {
      const l = read(S.add(hiss(silence(sr, 1.2), 1e-5, 2 + i), sr, Object.assign({ f0: at(i, c), at: 0.3, seed: 5 + i, B: 6e-5 }, o)), sr, { picked: () => i }).filter(r => r.i !== null);
      n++;
      if (l.length < 15 || l.some(r => r.i !== i || Math.abs(r.cents - c) > 5)) off.push(`${NAME(i)} ${c}: ${[...new Set(l.map(r => Math.round(r.cents)))].join(' ') || 'nothing'}`);
    }
  }
  check(`a string picked, from an octave too slack to seven semitones too tight, ${how}: as far out as it is, in every reading`, n === 6 * strings.length && !off.length, off.join('; '));
}
{
  const sr = 16000, x = S.add(hiss(silence(sr, 1.7), 1e-6), sr, { f0: at(0, -400), at: 0.25, seed: 7 });
  const l = read(x, sr).filter(r => r.i !== null);
  check('…but with none picked a low E as slack as that is a D, 200 cents flat: that it is the E is for the player to say', l.length > 20 && l.every(r => r.i === 2 && Math.abs(r.cents + 200) < 3), runs(l));
}

/* The D picked and the A plucked by mistake: the A was called a D for as long
   as it was plucked, after the D had been let go of. */
{
  const sr = 16000, off = [];
  for (const [want, got] of [[2, 1], [0, 1], [1, 0], [3, 4], [5, 4], [4, 2]]) {
    const x = hiss(silence(sr, 5), 1e-6);
    for (const [k, t] of [0.25, 1.9, 3.5].entries()) S.add(x, sr, { f0: at(got, 2), at: t, amp: 0.2 + 0.05 * k, tau1: 0.5, seed: 7 + k });
    const l = read(x, sr, { picked: t => (t < 1.7 ? want : null), before: (() => { let gone = false; return (t, ear) => { if (!gone && t >= 1.7) { gone = true; ear.forget(); } }; })() });
    const then = l.filter(r => r.t < 1.6 && r.i !== null), now = l.filter(r => r.t > 2.2 && r.i !== null);
    if (!(then.length > 20 && then.every(r => r.i === want) && now.length > 40 && now.every(r => r.i === got))) off.push(`${NAME(want)} picked, ${NAME(got)} plucked: ${runs(l)}`);
  }
  check('another string plucked than the one picked, and then none picked: the string plucked is called by its own name', !off.length, off.join('; '));
}

/* ── From out of tune to in tune ─────────────────────────────────────── */

/* A string wound up as it rings, by the pitch it has at each moment; the
   window's middle lies some 85 ms back, so that is what a reading tells. */
for (const [label, i, bend, limit] of [
  ['the low E wound up slowly, 60 cents in 2 s', 0, t => -60 + Math.min(60, 30 * t), 1.5],
  ['the G wound down 40 cents in half a second', 3, t => 40 - Math.min(40, Math.max(0, 80 * (t - 0.6))), 4],
  ['the high E flicked up 150 cents in 0.4 s', 5, t => -150 + Math.min(150, Math.max(0, 375 * (t - 0.7))), 20],
]) {
  const sr = 24000, x = S.add(silence(sr, 3), sr, { f0: at(i), at: 0.25, bend, seed: 3, tau1: 2.5 });
  const list = read(hiss(x, 0.0003), sr).filter(r => r.t > 0.65), off = list.map(r => Math.abs(r.cents - bend(r.t - 0.25 - 0.0845)));
  check(`${label}: followed all the way, within ${limit} cents`, list.every(r => r.i === i) && Math.max(...off) <= limit, `${runs(list)}; worst ${Math.max(...off).toFixed(2)}`);
  check('…and right where it stops', off.slice(-20).every(v => v < 0.3), off.slice(-20).map(v => v.toFixed(2)).join());
}

/* ── What is not a string ────────────────────────────────────────────── */

const shown = list => list.filter(r => r.i !== null).length / list.length;
{
  const sr = 24000;
  const w = read(hiss(silence(sr, 12), 0.01, 5), sr), z = read(silence(sr, 2), sr);
  check('white noise: hardly ever a string (under 1 % of the time)', shown(w) < 0.01, `${(100 * shown(w)).toFixed(1)} %`);
  check('silence: nothing, and no pluck', shown(z) === 0 && z.every(r => !r.onset));
  const loud = f => judge(read(one(sr, { f0: at(1), amp: f, attack: 0.2 }), sr), 1, 0);
  check('a pluck at a thousandth of full scale is heard', fine(loud(0.001), 0.5), say(loud(0.001)));
  check('…and one at a fifth of that is not', loud(0.0002).none === loud(0.0002).n, say(loud(0.0002)));
}
/* A knuckle on the wood, a clap, a sleeve against the guitar: noise that starts
   at once and dies away in a hundredth of a second, or in half a one. In any
   noise some peak stands over the rest, and may pass for a string that has
   only one partial. */
for (const [strings, what] of [[STD, 'string'], [null, 'note, where any will do']]) {
  const sr = 16000, bad = [];
  let onsets = 0;
  for (const tau of [0.012, 0.03, 0.15, 0.4]) {
    for (let seed = 1; seed <= 5; seed++) {
      const x = hiss(silence(sr, 4.4), 0.0002, seed), r = S.rng(100 * seed + 7);
      for (const t of [0.4, 1.3, 2.2, 3.3]) {
        for (let n = 0, from = Math.round(t * sr); n < 8 * tau * sr && from + n < x.length; n++) x[from + n] += 0.2 * S.gauss(r) * Math.exp(-n / (tau * sr));
      }
      const list = read(x, sr, { strings });
      onsets += list.filter(q => q.onset).length;
      if (shown(list)) bad.push(`${1000 * tau} ms, ${seed}: ${runs(list, i => (i === null ? '-' : i))}`);
    }
  }
  // (a long hiss is one thing heard, however often it swells)
  check(`eighty knocks, claps and brushes: no ${what}, though something was heard ${onsets} times`, !bad.length && onsets >= 20, bad.join('; '));
}
{
  // ...but a tone that is held and wavers, a voice's or a violin's, is a note where any will do
  const sr = 16000, wrong = [];
  let all = 0, seen = 0;
  for (const m of [48, 57, 64, 72]) {
    const x = hiss(silence(sr, 2.2), 0.0004, m);
    let ph = 0;
    for (let n = Math.round(0.3 * sr); n < x.length; n++) {
      const t = n / sr - 0.3;
      ph += 2 * Math.PI * P.noteFreq(m) * Math.pow(2, 25 * Math.sin(2 * Math.PI * 5.5 * t) / 1200) / sr;
      let v = 0;
      for (let h = 1; h <= 7; h++) v += Math.sin(h * ph) / h;
      x[n] += 0.06 * Math.min(1, t / 0.08) * v;
    }
    const list = read(x, sr, { strings: null }).filter(r => r.t > 0.6);
    all += list.length;
    seen += list.filter(r => r.i === m).length;
    if (list.some(r => r.i !== null && r.i !== m)) wrong.push(runs(list, i => (i === null ? '-' : i)));
  }
  check('a tone held with vibrato is its note, nearly all of the time', !wrong.length && seen > 0.9 * all, `${seen} of ${all}; ${wrong.join('; ')}`);
}
{
  // a fridge or an amplifier: 100 Hz and its multiples, 165 cents under the A, and never dying away
  const sr = 24000, x = hiss(silence(sr, 5), 0.0002), hum = [[50, 0.004], [100, 0.002], [150, 0.0015], [200, 0.001]];
  for (let n = 0; n < x.length; n++) for (const [f, a] of hum) x[n] += a * Math.sin(2 * Math.PI * f * n / sr);
  const only = read(x, sr);
  check('mains hum by itself: no string', shown(only) === 0, runs(only));
  S.add(x, sr, { f0: at(1, -12), at: 2.5, amp: 0.05 });
  const both = read(x, sr).filter(r => r.t > 2.9);
  check('…and an A plucked in it is an A, 12 cents flat', both.every(r => r.i === 1 && Math.abs(r.cents + 12) < 2.5), `${runs(both)}: ${both.slice(0, 40).map(r => r.cents.toFixed(1)).join()}`);
}
{
  // someone talking: a voice's partials, its pitch sliding, three syllables a second
  const sr = 24000, x = silence(sr, 9);
  let ph = 0;
  for (let n = 0; n < x.length; n++) {
    const t = n / sr, f = 130 * Math.pow(2, 0.4 * Math.sin(2 * Math.PI * 1.3 * t) + 0.12 * Math.sin(2 * Math.PI * 3.7 * t));
    ph += 2 * Math.PI * f / sr;
    let v = 0;
    for (let h = 1; h <= 14; h++) v += Math.sin(h * ph) / h;
    x[n] = 0.05 * Math.sqrt(Math.max(0, Math.sin(2 * Math.PI * 3.1 * t))) * v;
  }
  const list = read(x, sr);
  check('someone talking is hardly ever a string (under 5 % of the time)', shown(list) < 0.05, `${(100 * shown(list)).toFixed(1)} %: ${runs(list)}`);
}

/* ── Rooms ───────────────────────────────────────────────────────────── */

/* No room hisses evenly: a road, a fan or the mains is a hundred times louder
   at 80 Hz than at 2000 (S.room). In one, a string is played here as somebody
   plays it who turns its peg: plucked, damped with the hand, and brushed. */
const R = 16000, db = v => Math.pow(10, v / 20), room = (dur, level, kind, seed) => S.room(R, dur, db(level), kind, seed);
/* add() with a hand in it: a string that swells for `swell` seconds, as one
   brushed with the thumb does, and is damped at `until`. */
function play(x, o) {
  const y = S.add(silence(R, x.length / R), R, Object.assign({ attack: 0 }, o));
  for (let n = Math.round(o.at * R), m = 0; n < x.length; n++, m++) {
    x[n] += y[n] * Math.min(1, o.swell ? m / (o.swell * R) : 1) * (o.until ? Math.min(1, Math.max(0, (o.until - n / R) / 0.05)) : 1);
  }
  return x;
}
/* Every reading between two times is this string, so far out; or none is. */
const is = (list, i, from, to, cents, off) => { const l = list.filter(r => r.t > from && r.t < to); return l.length > 3 && l.every(r => r.i === i && Math.abs(r.cents - cents) < (off || 5)); };
const none = (list, from, to) => list.filter(r => r.t > from && r.t < to).every(r => r.i === null);
/* A check of several takes, as a rule one for each string: says which of them
   went wrong, and what was shown. */
function takes(label, make, ok, opts, list) {
  const bad = (list || [0, 1, 2, 3, 4, 5]).map(i => { const l = read(make(i), R, opts); return ok(l, i) ? '' : `take ${i}: ${runs(l, i => (i === null ? '-' : i))}`; }).filter(Boolean);
  check(label, !bad.length, bad.join('; '));
}

for (const [kind, level, what] of [['air', -60, 'a quiet room'], ['fan', -60, 'a room with a fan'], ['mains', -60, 'a room with a hum of the mains'], ['road', -55, 'a room by a road']]) {
  takes(`${what}: each string plucked, damped and then brushed softly is itself both times, and nothing in between`,
    i => play(play(room(2.6, level, kind, 11 + i), { f0: at(i, -9), at: 0.4, amp: 0.2, attack: 0.5, until: 1.1, seed: i + 1 }), { f0: at(i, 7), at: 1.6, amp: 0.014, swell: 0.04, seed: 21 + i }),
    (l, i) => is(l, i, 0.8, 1.1, -9) && none(l, 1.5, 1.6) && is(l, i, 2.05, 2.55, 7, 9));
}
takes('a road outside, and a microphone that hears little under 120 Hz: a string brushed at a hundredth of full scale is itself', i => {
  const x = room(2.6, -51, 'road', 91 + i), y = silence(R, 2.6);
  play(play(y, { f0: at(i, -9), at: 0.4, amp: 0.12, attack: 0.5, until: 1.1, seed: i + 1 }), { f0: at(i, 7), at: 1.6, amp: 0.01, swell: 0.05, seed: 21 + i, p: 0.12 });
  S.highpass(y, R, 120);
  return x.map((v, n) => v + y[n]);
}, (l, i) => is(l, i, 2.1, 2.55, 7, 9));
takes('a soft pluck in a louder room, damped: nothing is left standing',
  i => play(room(2.2, -53, ['air', 'mains', 'road'][(i + 1) % 3], 31 + i), { f0: at(i, -9), at: 0.4, amp: 0.03, attack: 0.5, until: 1.1, seed: i + 1 }),
  (l, i) => is(l, i, 0.85, 1.1, -9, 9) && none(l, 1.5, 2.2));
takes('a chair moved before the first string: a soft string is heard after it',
  i => { const x = room(2.6, -60, 'air', 41 + i), r = S.rng(i + 1); for (let n = 0; n < 0.3 * R; n++) x[n] += 0.1 * S.gauss(r); return play(x, { f0: at(i, 7), at: 1.6, amp: 0.014, swell: 0.04, seed: i + 1 }); },
  (l, i) => is(l, i, 2.05, 2.55, 7, 9));
takes('a room that gets louder, and stays so: soft strings are heard in it some seconds later', i => {
  const x = room(13, -55, 'road', 11 + i);
  for (let n = 0; n < x.length; n++) x[n] *= Math.min(1, Math.max(0.03, n / R - 1));
  return play(play(x, { f0: at(i, -9), at: 10.8, amp: 0.2, attack: 0.5, until: 11.5, seed: i + 1 }), { f0: at(i, 7), at: 12, amp: 0.014, swell: 0.04, seed: 21 + i });
}, (l, i) => is(l, i, 12.45, 12.95, 7, 9));
takes('a microphone that sends zeros for more than a second, and then the room: a soft string is heard, and once it is damped nothing is',
  i => { const x = room(3.4, -52, 'air', 51 + i); x.fill(0, 0, 1.2 * R); return play(x, { f0: at(i, 7), at: 2.2, amp: 0.014, swell: 0.04, until: 2.9, seed: i + 1 }); },
  (l, i) => is(l, i, 2.65, 2.88, 7, 9) && none(l, 3.3, 3.4));
{
  // the ear used again somewhere else, as when the microphone is changed
  const bad = [];
  for (let i = 0; i < 6; i++) {
    const ear = E.createEar(R, { strings: STD });
    read(room(1.5, -85, 'air', i + 1), R, { ear });
    ear.reset();
    const l = read(play(play(room(2.6, -55, 'road', 11 + i), { f0: at(i, -9), at: 0.4, amp: 0.2, attack: 0.5, until: 1.1, seed: i + 1 }), { f0: at(i, 7), at: 1.6, amp: 0.014, swell: 0.04, seed: 21 + i }), R, { ear });
    if (!is(l, i, 2.05, 2.55, 7, 9)) bad.push(`${NAME(i)}: ${runs(l)}`);
  }
  check('begun anew in a louder room, the ear learns the noise of that one', !bad.length, bad.join('; '));
}

/* A fan, a fridge or the mains sounds when the ear opens, as a string may that
   still rings. The string dies away. */
takes('a fan by itself for six seconds: no string', i => room(6, -45, 'fan', 61 + i), l => none(l, 0, 9));
takes('the mains by itself for six seconds: no string', i => room(6, -45, 'mains', 61 + i), l => none(l, 0, 9));
const waver = depth => i => {
  const x = room(8, -62, 'air', 71 + i);
  for (let n = 0; n < x.length; n++) {
    const t = n / R, a = 0.012 * (1 + depth * Math.sin(2 * Math.PI * (0.35 + 0.05 * i) * t + i + 1));
    for (let h = 1; h <= 4; h++) x[n] += a / h * Math.sin(2 * Math.PI * 100 * h * t + h);
  }
  return x;
};
takes('a hum that wavers by a twentieth: no string', waver(0.05), l => none(l, 0, 9));
takes('…and by a seventh: hardly ever one', waver(0.15), l => shown(l) < 0.25);
{
  const late = [0, 1, 2, 3, 4, 5].map(i => {
    const x = S.add(room(2.6, -60, 'air', 81 + i), R, { f0: at(i, 12), at: 0, amp: 0.2, tau1: 1.5, seed: i + 1, B: 8e-5 }), ear = E.createEar(R, { strings: STD });
    for (let end = 0.5 * R + ear.need; end <= x.length; end += 480) {
      const h = ear.hear(x.subarray(end - ear.need, end), 1000 * end / R, null).hit;
      if (h) return h.i === i ? end / R - 0.5 : 9;
    }
    return 9;
  });
  check('a string that rings when the ear opens in a room is shown within 0.8 s', Math.max(...late) < 0.8, late.map(v => v.toFixed(2)).join());
}
takes('any note: after one that has ended, one that swells so slowly that it begins at no moment is heard too', i => {
  const x = room(5.6, -72, 'air', 21 + i), tone = (f, t) => { let v = 0; for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * f * h * t) / h; return v; };
  for (let n = 0; n < x.length; n++) {
    const t = n / R;
    if (t > 0.3 && t < 1.3) x[n] += 0.06 * Math.min(1, (t - 0.3) / 0.05) * tone(330, t);
    if (t > 2.1) x[n] += 0.08 * Math.min(1, db(-60 + 12 * (t - 2.1))) * tone(196, t);
  }
  return x;
}, l => l.filter(r => r.t > 5).every(r => r.i === 55), { strings: null });

/* ── Knocks, and the same string again ───────────────────────────────── */

/* A hand set down on the guitar: its body sounds, low and for a tenth of a
   second, and not unlike a low string (S.knock). Most knocks are known for
   what they are, about one in seven is not. These were not, each for a reason
   of its own, before the ear waited to see what becomes of a sound. */
const pick = k => { const r = S.rng(77 + k); for (let q = 0; q < 5; q++) r(); return r; };
for (const level of [-70, -58]) {
  takes(`knocks on the guitar over a string that rings (${level} dB): no other string is shown, and that one is there again`, k => {
    const r = pick(k), x = S.add(room(2.7, level, 'air', k), R, { f0: at(k % 6, 8), at: 0.3, amp: 0.05 + 0.15 * r(), tau1: 1.2 + 1.5 * r(), seed: k, B: 8e-5 });
    return S.knock(x, R, { at: 1.4, amp: 0.01 * Math.pow(20, r()), seed: k });
  }, (l, k) => l.filter(r => r.t > 1.42).every(r => r.i === null || r.i === k % 6) && is(l, k % 6, 2.2, 2.7, 8), undefined, [2, 11, 14, 19, 36, 38, 44, 56, 74, 78, 84, 99, 102, 120, 129, 184, 190]);
  takes(`…and where nothing rings: no string`, k => S.knock(room(1.6, level, 'air', k), R, { at: 0.6, amp: 0.01 * Math.pow(20, pick(k)()), seed: k }),
    l => none(l, 0, 9), undefined, [10, 17, 24, 47, 55, 66, 68, 70, 105]);
}
takes('a string plucked again as it rings, its second partial the strongest now: the same string, not one an octave higher', k => {
  const i = k % 4, x = play(room(2.7, -68, 'air', k + 1), { f0: at(i, 4), at: 0.3, amp: 0.15, tau1: 2, until: 1.52, seed: k + 1, attack: 0.5 });
  return S.add(x, R, { f0: at(i, 4), at: 1.5, amp: 0.05, weights: [0.15, 1, 0.12, 0.25, 0.05, 0.15], tau1: 1.2, seed: k + 10, attack: 0.3 });
}, (l, k) => l.filter(r => r.t > 0.7).every(r => r.i === null || r.i === k % 4) && is(l, k % 4, 2.1, 2.6, 4, 6));
takes('a string plucked again and again, no louder than it rings: shown without a break',
  i => { const x = room(3.4, -68, 'air', i + 1); for (let q = 0; q < 4; q++) S.add(x, R, { f0: at(i, -12), at: 0.3 + 0.7 * q, amp: 0.06, tau1: 2.5, seed: 10 * i + 10 + q, attack: 0.4 }); return x; },
  (l, i) => is(l, i, 0.75, 3.35, -12, 40));
takes('four loud knocks on the wood over a soft string: it is there after each of them', k => {
  const x = S.add(hiss(silence(R, 3.6), 0.0002, k + 1), R, { f0: at(1, -12), at: 0.3, amp: 0.05, tau1: 5, seed: k + 1 }), r = S.rng(k + 41);
  for (const t of [1, 1.6, 2.2, 2.8]) for (let n = 0; n < 0.05 * R; n++) x[Math.round(t * R) + n] += 2 * S.gauss(r) * Math.exp(-n / (0.008 * R));
  return x;
}, l => is(l, 1, 0.7, 1, -12) && is(l, 1, 3.2, 3.55, -12));

/* ── One thing at a time ─────────────────────────────────────────────── */

takes('a G plucked hard, but no louder than a third of the A and the D that ring: a G', k => {
  const x = hiss(silence(R, 2.2), 0.0002, k);
  for (const o of [{ f0: at(1), at: 0.1, amp: 0.3, tau1: 3, seed: k }, { f0: at(2), at: 0.2, amp: 0.3, tau1: 3, seed: k + 1 }, { f0: at(3, 7), at: 1.2, amp: 0.1, seed: k + 2, attack: 0.8 }]) S.add(x, R, o);
  return x;
}, l => is(l, 3, 1.6, 2.1, 7), undefined, [1, 2, 3, 4, 5, 6]);
takes('a high E as good as a pure tone, in a hiss: an E', k => S.add(hiss(silence(R, 1.6), 0.003, k + 1), R, { f0: at(5, 9), at: 0.3, amp: 0.2, weights: [1], seed: k + 1, attack: 0.3 }), l => is(l, 5, 0.7, 1.5, 9));
{
  const x = S.add(silence(R, 1.8), R, { f0: at(3, 9), at: 0.8, seed: 1 }), first = read(x, R).find(r => r.i === 3);
  check('the first string over the zeros of a microphone that has been open for a while: shown within a quarter of a second', first && first.t < 1.05, first && first.t);
}
takes('a tone that slides away, as a voice does: gone from the screen within a third of a second', k => {
  const x = hiss(silence(R, 1.6), 0.0002, k + 1), hold = 0.14 + 0.02 * k;
  for (let n = Math.round(0.3 * R), ph = 0; n < x.length; n++) {
    const t = n / R - 0.3;
    ph += 2 * Math.PI * at(2, 10) * Math.pow(2, Math.min(700, Math.max(0, 500 * (t - hold))) / 1200) / R;
    for (let h = 1; h <= 8; h++) x[n] += 0.06 * Math.min(1, t / 0.02) * Math.sin(h * ph) / h;
  }
  return x;
}, l => l.filter(r => r.i !== null).length < 11);
takes('an A so slack that it is nearer the low E, wound down a little more and plucked again: still the A', k => {
  const x = hiss(silence(R, 3.2), 0.0002, k + 1), y = S.add(silence(R, 1.7), R, { f0: at(1, -235), at: 0.3, amp: 0.15, tau1: 2, seed: k + 1, bend: t => Math.max(-30, Math.min(0, -60 * (t - 0.5))) });
  for (let n = 0; n < y.length; n++) x[n] += y[n];
  return S.add(x, R, { f0: at(1, -265), at: 1.7, amp: 0.2, tau1: 2, seed: k + 2 });
}, l => is(l, 1, 0.7, 1.7, -250, 40) && l.filter(r => r.t > 2.1).every(r => r.i === 1));
{
  const bad = [1, 2, 3].map(k => {
    const x = S.add(hiss(silence(R, 2.6), 0.0002, k), R, { f0: at(2, 22), at: 0, amp: 0.1, tau1: 1.2, seed: k, attack: 0 }), ear = E.createEar(R, { strings: STD }), l = [];
    for (let end = 0.6 * R + ear.need; end <= x.length; end += 480) l.push({ i: (ear.hear(x.subarray(end - ear.need, end), 1000 * end / R, 0).hit || { i: null }).i });
    return l.some(r => r.i !== null) ? runs(l) : '';
  }).filter(Boolean);
  check('a D that rings already when the player picks the low E is not that', !bad.length, bad.join('; '));
}
takes('a microphone that sends a steady voltage besides: the low E is itself, and the silence before it is silence',
  k => S.add(hiss(silence(R, 2), 0.0002, k + 1).map(v => v + 0.05), R, { f0: at(0, 5), at: 1, amp: 0.1, seed: k + 1 }), l => is(l, 0, 1.4, 1.9, 5) && l.filter(r => r.t > 0.3 && r.t < 1).every(r => r.rms < 0.001));
takes('the low E picked, its odd partials nearly gone: 30 cents sharp from the first reading on', k => S.add(hiss(silence(R, 2), 0.0004, k + 1), R, { f0: at(0, 30), at: 0.8, amp: 0.15, weights: [0, 1, 0.06, 0.6, 0.06, 0.4, 0.06, 0.3], seed: k + 1 }),
  l => is(l, 0, 1.2, 1.9, 30) && l.every(r => r.i === null || Math.abs(r.cents - 30) < 20), { picked: () => 0 });
{
  const late = [1, 2, 3, 4, 5, 6].map(k => {
    const x = hiss(silence(R, 2.2), 0.0003, k);
    for (const o of [{ f0: at(0), at: 0.1, amp: 0.2, tau1: 3, seed: k }, { f0: at(1), at: 0.3, amp: 0.2, tau1: 3, seed: k + 1 }, { f0: at(5, 8), at: 1.2, amp: 0.1, seed: k + 2 }]) S.add(x, R, o);
    return 1000 * ((read(x, R).find(r => r.t > 1.2 && r.i === 5) || { t: 9 }).t - 1.2);
  });
  check('a high E over a low E and an A that ring: shown within 0.3 s', Math.max(...late) < 300, late.map(v => v.toFixed(0)).join());
}
takes('an A whose odd partials die within a tenth of a second and leave its octave: an A all the same', k => {
  const x = S.add(hiss(silence(R, 1.8), 0.0002, k + 1), R, { f0: at(1, 5), at: 0.3, amp: 0.2, weights: [1, 0, 0.7, 0, 0.5, 0, 0.3], tau1: 0.07 + 0.02 * (k % 3), seed: k + 1 });
  return S.add(x, R, { f0: at(1, 5), at: 0.3, amp: 0.2, weights: [0, 1, 0, 0.6, 0, 0.4], tau1: 2, attack: 0, seed: k + 2 });
}, l => is(l, 1, 0.7, 1.7, 5));

/* ── Strings as a guitar has them ────────────────────────────────────── */

/* A real string swings in two planes that lie a little apart in pitch, so it
   beats against itself: its partials swell and sink with nobody near it, and
   no such swell is a pluck. One string to four are made so here, another is
   plucked over them, and all ring on. */
function ringing(k) {
  const r = S.rng(4000 + 17 * k);
  for (let q = 0; q < 7; q++) r();
  const midi = T.LIST[k % 3 ? 0 : Math.floor(r() * T.LIST.length)].midi, order = [0, 1, 2, 3, 4, 5].map(i => [r(), i]).sort((a, b) => a[0] - b[0]).map(v => v[1]);
  const n = 1 + Math.floor(4 * r()), x = room(4.6, -72 + 14 * r(), 'air', k + 1), cents = order.map(() => 40 * (r() - 0.5));
  const pluck = (i, c, at, amp, tau1) => {
    const apart = 0.5 + 5 * r(), other = 0.3 + 0.6 * r(), f = c => P.noteFreq(midi[i]) * Math.pow(2, c / 1200);
    S.add(x, R, { f0: f(c), at, amp, tau1, B: 6e-5, seed: 100 * k + i, p: 0.08 + 0.3 * r(), attack: 0.6 * r() });
    S.add(x, R, { f0: f(c + apart), at, amp: amp * other, tau1: tau1 * (1 + r()), B: 6e-5, seed: 100 * k + i + 50, p: 0.08 + 0.3 * r(), attack: 0 });
  };
  for (let q = 0; q < n; q++) pluck(order[q], cents[q], 0.2 + 0.35 * q, 0.04 * Math.pow(6, r()), 1.5 + 2 * r());
  const last = 0.3 + 0.35 * n + 0.6 * r();
  pluck(order[n], cents[n], last, 0.04 * Math.pow(6, r()), 1.5 + 2 * r());
  return { x, midi, i: order[n], at: last };
}
{
  const late = [], other = [];
  for (const k of [3, 9, 23, 34, 43, 71, 76, 85, 102, 105, 111, 114]) {
    const { x, midi, i, at } = ringing(k), l = read(x, R, { strings: midi }).filter(r => r.t > at && r.t < at + 2.5), first = l.find(r => r.i === i);
    if (!first || first.t > at + 0.5) late.push(`take ${k}: ${runs(l, i => (i === null ? '-' : i))}`);
    else if (l.some(r => r.t > first.t && r.i !== null && r.i !== i)) other.push(`take ${k}, string ${i}: ${runs(l, i => (i === null ? '-' : i))}`);
  }
  check('a string plucked over others, all of them beating against themselves as real ones do: shown within half a second', !late.length, late.join('; '));
  check('…and none of the others comes up by itself in the two and a half seconds after it', !other.length, other.join('; '));
}

/* Plucked over others that ring, with the thump of the guitar's body in it and
   four different noises round it: [string, cents, loudness, seconds it rings]
   for each that rings, and for the one plucked its attack and where along it
   the pick was, too. */
for (const [what, tuning, rings, [i, cents, amp, tau1, attack, p], body, noise] of [
  ['an A over a G, a D and a high E', 'drop-d', [[3, -3, 0.164, 3.4], [0, -4, 0.156, 2.2], [5, -9, 0.081, 2.3]], [1, -1, 0.021, 1.2, 0.47, 0.32], 0.64, 0.00011],
  ['a B over both E and a D', 'standard', [[5, -9, 0.225, 2.8], [0, -10, 0.057, 3.1], [2, -11, 0.179, 2.7]], [4, 7, 0.045, 1.7, 0.2, 0.09], 0.47, 0.0002],
  ['an A over two D and an F♯', 'open-d', [[5, -15, 0.127, 2.9], [3, 11, 0.121, 1.9], [0, -7, 0.235, 3.2]], [4, 18, 0.079, 2.2, 0.73, 0.23], 0, 0.00186],
  ['a C over a G, an F, an A and a D', 'whole-down', [[1, -7, 0.072, 3.5], [3, 8, 0.041, 3.2], [4, 6, 0.091, 1.9], [0, 11, 0.098, 3.3]], [2, -17, 0.023, 2.6, 0.21, 0.12], 0, 0.00188],
  ['a high E♭ over a B♭, a low E♭ and a D♭', 'half-down', [[4, -13, 0.174, 2.3], [0, 6, 0.257, 2.8], [2, 14, 0.232, 2.1]], [5, -18, 0.042, 2.9, 0.49, 0.18], 0, 0.00054],
]) {
  const midi = T.LIST.find(t => t.id === tuning).midi, f = (i, c) => P.noteFreq(midi[i]) * Math.pow(2, c / 1200);
  takes(`${what} that ring: shown within 0.4 s, and right from then on`, k => {
    const x = silence(R, 1.95), r = S.rng(50 + k);
    for (let n = 0; n < x.length; n++) x[n] = noise * S.gauss(r);
    rings.forEach(([i, c, amp, tau1], q) => S.add(x, R, { f0: f(i, c), at: 0.1 + 0.12 * q, amp, tau1, B: 8e-5, seed: 10 * k + q }));
    S.add(x, R, { f0: f(i, cents), at: 1, amp, tau1, attack, p, B: 8e-5, seed: 10 * k + 9 });
    for (const [hz, tau, a] of [[103, 0.07, 1], [205, 0.05, 0.8], [408, 0.03, 0.5]]) {
      for (let n = R, m = 0; n < x.length && m < 6 * tau * R; n++, m++) x[n] += body * amp * a * Math.exp(-m / (tau * R)) * Math.sin(2 * Math.PI * hz * m / R);
    }
    return x;
  }, l => l.some(r => r.t > 1.1 && r.t <= 1.4 && r.i === i) && l.filter(r => r.t > 1.1 && r.t <= 1.45).every(r => r.i === null || r.i === i || rings.some(v => v[0] === r.i)) && is(l, i, 1.45, 2, cents),
  { strings: midi }, [1, 2, 3, 4]);
}
takes('a high E softer than the fourth partial of a low E has been, a second and a half ago: an E', k => {
  const x = S.add(hiss(silence(R, 2.8), 0.0001, k + 1), R, { f0: at(0), at: 0.3, amp: 0.3, tau1: 0.8, weights: [0.5, 0.5, 0.4, 1.2, 0.2], seed: k + 1 });
  return S.add(x, R, { f0: at(5, 6), at: 1.9, amp: 0.03, weights: [1, 0.5, 0.4], seed: k + 21 });
}, l => is(l, 0, 0.8, 1.3, 0, 9) && is(l, 5, 2.3, 2.75, 6, 9));
{
  // the body's sounds, which are there first, and the D's look for a moment like the low D's
  const midi = T.LIST.find(t => t.id === 'dadgad').midi;
  takes('the D of DADGAD brushed with the thumb, which the guitar\'s body makes sound like the low D at first: the D', k => {
    const x = play(hiss(silence(R, 1.6), 0.0002, k), { f0: at(2, -15), at: 0.3, amp: 0.15, tau1: 2, weights: [0.8, 1, 0.2, 0.02, 0.15, 0.2], swell: 0.1, seed: k });
    for (const [hz, a] of [[221, 1], [369, 1], [99, 1], [262, 0.8], [330, 0.8], [612, 0.7], [815, 0.5]]) {
      for (let n = Math.round(0.3 * R), m = 0; n < x.length; n++, m++) x[n] += 0.0225 * a * Math.min(1, m / 40) * Math.exp(-m / (0.05 * R)) * Math.sin(2 * Math.PI * hz * m / R + k);
    }
    return x;
  }, l => is(l, 2, 0.7, 1.5, -15), { strings: midi }, [1, 2, 3, 4, 5, 6]);
}
takes('a string plucked again as it rings, softer or as loud, and its second partial many times the first: itself all the same', k => {
  const r = S.rng(300 + 19 * k);
  for (let q = 0; q < 5; q++) r();
  const x = room(2.6, -68, 'air', k), second = 0.02 + 0.3 * r(), third = 0.02 + 0.3 * r();
  play(x, { f0: at(k % 6, 4), at: 0.3, amp: 0.05 + 0.2 * r(), tau1: 1.5 + r(), until: 1.52, seed: k, attack: 0.5 });
  return S.add(x, R, { f0: at(k % 6, 4), at: 1.5, amp: 0.015 + 0.08 * r(), weights: [second, 1, third, 0.3 * r(), 0.05, 0.2 * r()], tau1: 1.2, seed: k + 9, attack: 0.5 * r() });
}, (l, k) => l.filter(r => r.t > 1.95).every(r => r.i === k % 6), undefined, [2, 20, 33, 87, 92, 111, 152, 194, 200]);
{
  // how much of each partial is its own was found when nothing else rang, and is not to be found again against itself
  const bad = [];
  for (const [i, cents, B, p, amp, again, louder, k] of [[0, 0, 0.000293, 0.21, 0.118, 0.36, 0.134, 168], [1, 1, 0.000246, 0.41, 0.069, 0.28, 0.124, 211], [3, 1, 0.000265, 0.2, 0.102, 0.27, 0.179, 231],
    [4, 3, 0.000261, 0.39, 0.103, 0.28, 0.133, 64], [4, 5, 0.000243, 0.2, 0.112, 0.3, 0.331, 28], [5, 7, 0.000299, 0.4, 0.085, 0.07, 0.275, 269]]) {
    const x = room(2.6, -68, 'air', k + 1);
    S.add(x, R, { f0: at(i, cents), at: 0.3, amp, tau1: 2, B, p, seed: k + 1, attack: 0.4 });
    const l = read(S.add(x, R, { f0: at(i, cents), at: 1.4, amp: louder, tau1: 2, B, p: again, seed: k + 301, attack: 0.4 }), R);
    if (!is(l, i, 1.85, 2.6, cents, 3)) bad.push(`${NAME(i)}: ${runs(l)}, ${Math.max(...l.filter(r => r.t > 1.85).map(r => Math.abs(r.cents - cents))).toFixed(1)} cents`);
  }
  check('a stiff string plucked again as it rings, somewhere else along it: read within 3 cents all the same', !bad.length, bad.join('; '));
}
takes('a tone that glides by nearly two semitones a second from its first moment on: no string', k => {
  const x = hiss(silence(R, 1.6), 0.0002, k), way = k % 2 ? 1 : -1;
  for (let n = Math.round(0.3 * R), ph = 0; n < x.length; n++) {
    const t = n / R - 0.3;
    ph += 2 * Math.PI * at(k % 6, way * (190 * t - 40)) / R;
    for (let h = 1; h <= 8; h++) x[n] += 0.1 * Math.min(1, t / 0.02) * Math.sin(h * ph) / h;
  }
  return x;
}, l => none(l, 0, 1.2), undefined, [1, 2, 3, 4, 5, 6]);

/* ── Sounding already, let go, died away ─────────────────────────────── */

{
  const sr = 24000, x = S.add(silence(sr, 3), sr, { f0: at(2, 22), at: 0, tau1: 1.5, attack: 0 }).subarray(Math.round(0.6 * sr));
  // the ear opens in the middle of it: no silence before
  const ear = E.createEar(sr, {}), list = [];
  for (let end = ear.need; end <= x.length; end += 720) { const h = ear.hear(x.subarray(end - ear.need, end), 1000 * end / sr, null); list.push({ t: (end - ear.need) / sr, i: h.hit ? h.hit.i : null, cents: h.hit ? h.hit.cents : NaN }); }
  const first = list.findIndex(r => r.i === 2);
  check('a string that rings when the ear opens is shown within half a second, once it is seen to die away',
    first > 0 && list[first].t < 0.5 && list.slice(first).every(r => r.i === 2 && Math.abs(r.cents - 22) < 0.2), runs(list));

  const y = S.add(S.add(hiss(silence(sr, 4), 1e-6), sr, { f0: at(0), at: 0.25, tau1: 3 }), sr, { f0: at(3, 9), at: 2.6, amp: 0.2 });
  const let_go = read(y, sr, { before: (() => { let done = false; return (t, e) => { if (t > 1.2 && !done) { done = true; e.forget(); } }; })() });
  check('told to forget the low E, the ear does not take it up again though it rings on', let_go.filter(r => r.t > 0.7 && r.t < 1.2).every(r => r.i === 0) && let_go.filter(r => r.t > 1.25 && r.t < 2.6).every(r => r.i === null), runs(let_go));
  check('…but the next string plucked', let_go.filter(r => r.t > 3).every(r => r.i === 3), runs(let_go));

  // (the D has no partial where the high E has one, but for its ninth)
  const z = S.add(S.add(silence(sr, 6), sr, { f0: at(2), at: 0.25, tau1: 6, amp: 0.2 }), sr, { f0: at(5), at: 1.2, tau1: 0.35, amp: 0.2, seed: 4 });
  const dead = read(hiss(z, 0.0002), sr), after = dead.filter(r => r.t > 1.6), end = after.findIndex(r => r.i === null);
  check('the high E dies away over a ringing D: nothing is shown, not the D again', end > 10 && after.slice(end).every(r => r.i === null) && after.slice(0, end).every(r => r.i === 5) && after[after.length - 1].rms > 0.01, runs(dead));
}
{
  // the first sound of a microphone: zeros, and then the room at once
  const sr = 24000, x = silence(sr, 2.6);
  for (let n = Math.round(0.3 * sr); n < x.length; n++) x[n] = 0.003 * Math.sin(2 * Math.PI * 110 * n / sr) + 0.002 * Math.sin(2 * Math.PI * 220 * n / sr);
  const hum = read(x, sr);
  check('what sounds when the microphone opens was not plucked there and then', hum.every(r => !r.onset && r.i === null), runs(hum));
  const late = read(S.add(silence(sr, 2.4), sr, { f0: at(3, 9), at: 1.2 }), sr), first = late.find(r => r.i === 3);
  check('a microphone that sends plain zeros in a quiet room: the string is there all the same', first && first.t < 1.6 && late.filter(r => r.t > 1.6).every(r => r.i === 3), runs(late));
}

/* ── Any note, other pitches ─────────────────────────────────────────── */

{
  const sr = 24000, name = m => (m === null ? '-' : T.note(m).text + T.note(m).octave);
  const bad = [];
  let worst = 0;
  for (let m = 28; m <= 85; m += 3) {
    const l = judge(read(one(sr, { f0: P.noteFreq(m) * Math.pow(2, 17 / 1200), seed: m }, 1.4), sr, { strings: null }), m, 17);
    if (l.none || l.wrong) bad.push(`${name(m)}: ${say(l)}`);
    worst = Math.max(worst, l.max);
  }
  check('any note from E1 to C♯6, 17 cents sharp: the note and the cents', !bad.length && worst < 0.5, bad.join('; ') || worst);
  const o = read(one(sr, { f0: 432 / 4 }), sr, { a4: 432 }).filter(r => r.t > 0.65);
  check('A4 = 432: an A of 108 Hz is in tune', o.every(r => r.i === 1 && Math.abs(r.cents) < 0.1), runs(o));
  const d = T.LIST.find(t => t.id === 'drop-d').midi, q = read(one(sr, { f0: 73.4162 }), sr, { strings: d }).filter(r => r.t > 0.65), s = read(one(sr, { f0: 73.4162 }), sr).filter(r => r.t > 0.65);
  check('the low D of drop D is in tune there, and in standard a low E 200 cents flat', q.every(r => r.i === 0 && Math.abs(r.cents) < 0.1) && s.every(r => r.i === 0 && Math.abs(r.cents + 200) < 0.2), `${runs(q)}; ${runs(s)}`);
  const ear = E.createEar(sr, {});
  ear.setStrings(d, 440);
  check('…also when the tuning is changed under way', read(one(sr, { f0: 73.4162 }), sr, { ear }).filter(r => r.t > 0.65).every(r => r.i === 0 && Math.abs(r.cents) < 0.1));
}

/* ── The window it needs, and the time it takes ──────────────────────── */

{
  const rates = [8000, 16000, 22050, 32000, 44100, 48000, 88200, 96000, 176400, 192000], needs = rates.map(r => E.createEar(r, {}).need);
  check('the window fits an AnalyserNode (32,768 samples) at every rate', needs.every(n => n <= 32768), needs.join());
  const ear = E.createEar(48000, {});
  const none = [null, undefined, new Float32Array(0), new Float32Array(ear.need - 1)].map(x => ear.hear(x, 0, null));
  check('fewer samples than that are no reading, and no error', none.every(h => h.hit === null && h.rms === 0 && !h.onset));
  check('settings of the ear are not to be changed', Object.isFrozen(E.EAR));
  // the processor's own time, not the clock's: other programs run too
  const x = sixStrings(STD, 3, 48000).x, was = process.cpuUsage(), list = read(x, 48000), used = process.cpuUsage(was);
  const ms = (used.user + used.system) / 1000 / list.length;
  check('a reading at 48 kHz takes under 4 ms of the processor', ms < 4, `${ms.toFixed(2)} ms`);
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}

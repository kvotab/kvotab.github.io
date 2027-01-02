#!/usr/bin/env node
/* The tones gitarr.html plays, in Node: gitarr/js/gitarr-tone.js, measured
   sample by sample and listened to by the piano page's detector, with no page
   and no loudspeaker.

       node gitarr/tests/test-tone.js

   Exit status 0 when every check passes. */
'use strict';

const path = require('path');
const P = require(path.join(__dirname, '../js/gitarr-pitch.js'));
const T = require(path.join(__dirname, '../js/gitarr-tunings.js'));
const G = require(path.join(__dirname, '../js/gitarr-tone.js'));

let checks = 0;
const failures = [];
function check(label, ok, detail) {
  checks++;
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok || detail === undefined ? '' : ': ' + detail}`);
}

const peak = x => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); return m; };
const rms = x => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length); };
/* How strong a sine of frequency f is in x, by a Hann-weighted projection. */
function level(x, sr, f) {
  let a = 0, b = 0, w = 0;
  for (let k = 0; k < x.length; k++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * k / (x.length - 1)), p = 2 * Math.PI * f * k / sr; a += h * x[k] * Math.cos(p); b += h * x[k] * Math.sin(p); w += h; }
  return 2 * Math.hypot(a, b) / w;
}

/* ── The string ──────────────────────────────────────────────────────── */

const sr = 48000;
{
  // every pitch any tuning has, the ends of what one's own can be, and, a third apart, the notes
  // that Alla toner can have on screen: the button plays the one that is there
  const all = [...new Set([33, 69, ...T.LIST.flatMap(t => [...t.midi]), 27, 31, 35, 73, 77, 81, 85, 86])].sort((a, b) => a - b);
  let worst = 0, worstAt = '', ends = 0, soft = 0, loud = [];
  for (const midi of all) {
    const f = P.noteFreq(midi), x = G.pluck(f, sr, 1.2);
    // the pitch by its own first partial: the frequency at which a projection over half a second is strongest
    const part = x.subarray(Math.round(0.3 * sr), Math.round(0.8 * sr));
    let lo = f * Math.pow(2, -12 / 1200), hi = f * Math.pow(2, 12 / 1200);
    for (let n = 0; n < 24; n++) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (level(part, sr, a) < level(part, sr, b)) lo = a; else hi = b; }
    const off = Math.abs(P.centsBetween((lo + hi) / 2, f));
    if (off > worst) { worst = off; worstAt = T.note(midi).text + T.note(midi).octave; }
    ends = Math.max(ends, Math.abs(x[0]), Math.abs(x[x.length - 1]));
    soft = Math.max(soft, peak(x.subarray(0, 0.0003 * sr)), peak(x.subarray(x.length - 0.01 * sr)));
    loud.push(peak(x));
  }
  check(`each of the ${all.length} pitches tried, D♯1 to D6, is that pitch within 0.1 cent`, worst < 0.1, `${worst.toFixed(3)} at ${worstAt}`);
  check('each starts and ends in silence, so neither end clicks', ends < 1e-6 && soft < 0.03, `${ends}, ${soft.toFixed(3)}`);
  check('each is as loud at its loudest: 0.7 of full scale', loud.every(v => Math.abs(v - 0.7) < 1e-6) && G.PEAK === 0.7, loud.join());
}
{
  const x = G.pluck(P.noteFreq(40), sr, 3.4), f = P.noteFreq(40);
  check('3.4 seconds when asked for, and when not', x.length === Math.round(3.4 * sr) && G.pluck(f, sr).length === Math.round(3.4 * sr));
  const early = rms(x.subarray(0.2 * sr, 0.4 * sr)), late = rms(x.subarray(2.2 * sr, 2.4 * sr));
  check('it dies away as a string does: after two seconds more to between a tenth and a half', late > 0.1 * early && late < 0.5 * early, (late / early).toFixed(3));
  // a phone's loudspeaker plays next to nothing under 200 Hz
  const part = x.subarray(0.1 * sr, 0.6 * sr);
  let low = 0, high = 0;
  for (let h = 1; h <= 26; h++) { const a = level(part, sr, h * f); if (h * f < 200) low += a * a; else high += a * a; }
  check('the low E is carried by its partials over 200 Hz: a third of its energy or more', high / (low + high) > 0.33, (high / (low + high)).toFixed(2));
  // exact multiples: nothing between them
  const between = Math.max(...[1.5, 2.5, 3.5, 4.5, 6.5].map(h => level(part, sr, h * f))), least = Math.min(...[1, 2, 3, 4].map(h => level(part, sr, h * f)));
  check('it has partials at the multiples of its pitch and nothing between', between < 0.02 * least, `${between.toExponential(2)} against ${least.toExponential(2)}`);
}
{
  // at a low rate no partial may fold back: the A at 8 kHz, whose partials over 3.6 kHz are left out
  const x = G.pluck(440, 8000, 0.8);
  check('at 8 kHz no partial over what the rate can carry', x.every(Number.isFinite) && level(x, 8000, 3960) < 1e-4 && level(x, 8000, 3080) > 1e-3, `${level(x, 8000, 3960)} ${level(x, 8000, 3080)}`);
  const y = G.pluck(110, 44100, 0.5), t = process.cpuUsage(), z = G.pluck(82.4, 48000, 3.4), u = process.cpuUsage(t);
  check('at 44.1 kHz as at 48', y.length === 22050 && Math.abs(peak(y) - 0.7) < 1e-6);
  check('a tone takes under a tenth of a second of the processor to make', z.length > 0 && (u.user + u.system) / 1000 < 100, `${((u.user + u.system) / 1000).toFixed(0)} ms`);
}

/* ── The chime ───────────────────────────────────────────────────────── */

for (const rate of [44100, 48000]) {
  const x = G.chime(rate), a = x.subarray(0, Math.round(0.08 * rate)), b = x.subarray(Math.round(0.1 * rate), Math.round(0.25 * rate));
  check(`the chime at ${rate} Hz: 0.55 s, softer than a string, silent at both ends`, x.length === Math.round(0.55 * rate) && Math.abs(peak(x) - 0.3) < 1e-6 && Math.abs(x[0]) < 1e-6 && Math.abs(x[x.length - 1]) < 1e-6, `${x.length} ${peak(x)}`);
  check('…an E and then the A over it', level(a, rate, 1318.51) > 10 * level(a, rate, 1760) && level(b, rate, 1760) > level(b, rate, 1318.51), `${level(a, rate, 1318.51).toFixed(3)} ${level(a, rate, 1760).toFixed(3)}, ${level(b, rate, 1760).toFixed(3)} ${level(b, rate, 1318.51).toFixed(3)}`);
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}

/* ==========================================================================
   GITARR - THE TONES THE PAGE PLAYS

   A plucked string to tune by, and a small chime for a string in tune. Both
   are made here from sines, sample by sample; no recordings.

     pluck(freq, sampleRate, seconds)   Float32Array, -1 to 1
     chime(sampleRate)                  Float32Array

   The string's partials are exact multiples of its pitch. A real string is
   stiff and its partials run a little sharp, but this one is something to
   compare with, and with exact multiples there is one pitch in it and no
   beating of its own. A small loudspeaker plays little under 200 Hz, so a
   low string is heard by the partials above that: they are made strong
   enough to carry it (over a third of the low E's energy), as they are in
   the string itself.
   ========================================================================== */

const GT_TONE = (() => {
  'use strict';

  const PEAK = 0.7;             // the loudest sample of a pluck
  const PLACE = 0.13;           // where the string is plucked, as a share of its length: near the bridge, for strong partials
  const TOP = 5200;             // Hz: no partials over this
  const MOST = 26;              // ...and no more than this many

  function pluck(freq, sampleRate, seconds) {
    const n = Math.max(1, Math.round((seconds || 3.4) * sampleRate));
    const y = new Float64Array(n);
    const count = Math.max(1, Math.min(MOST, Math.floor(Math.min(TOP, 0.45 * sampleRate) / freq)));
    const ring = 1.5 * Math.pow(110 / freq, 0.25);           // seconds the fundamental takes to fall to 37 %
    for (let h = 1; h <= count; h++) {
      const w = 2 * Math.PI * h * freq / sampleRate;
      const level = Math.abs(Math.sin(Math.PI * h * PLACE)) / Math.pow(h, 1.1);
      const fall = Math.exp(-(1 + 0.22 * (h - 1)) / (ring * sampleRate));
      // a rotating pair: each step turns it by w and shrinks it a little
      const c = Math.cos(w) * fall, s = Math.sin(w) * fall;
      let re = 0, im = level;                                // starts at zero, going up
      for (let k = 0; k < n; k++) {
        y[k] += re;
        const t = re * c + im * s;
        im = im * c - re * s;
        re = t;
      }
    }
    return shaped(y, sampleRate, 0.004, 0.12, PEAK);
  }

  /* Two high notes, a fourth apart, the second a little after the first. */
  function chime(sampleRate) {
    const y = new Float64Array(Math.round(0.55 * sampleRate));
    for (const [freq, at] of [[1318.51, 0], [1760, 0.09]]) {
      const from = Math.round(at * sampleRate);
      for (let k = from; k < y.length; k++) {
        const t = (k - from) / sampleRate;
        y[k] += Math.sin(2 * Math.PI * freq * t) * Math.exp(-t / 0.13) * Math.min(1, t / 0.003);
      }
    }
    return shaped(y, sampleRate, 0.002, 0.05, 0.3);
  }

  /* A soft start and a soft end, so that neither clicks, and a set peak. */
  function shaped(y, sampleRate, rise, fall, peak) {
    const n = y.length, a = Math.max(1, Math.round(rise * sampleRate)), b = Math.max(1, Math.round(fall * sampleRate));
    const out = new Float32Array(n);
    let top = 0;
    for (let k = 0; k < n; k++) {
      if (k < a) y[k] *= 0.5 - 0.5 * Math.cos(Math.PI * k / a);
      if (n - 1 - k < b) y[k] *= 0.5 - 0.5 * Math.cos(Math.PI * (n - 1 - k) / b);
      if (Math.abs(y[k]) > top) top = Math.abs(y[k]);
    }
    for (let k = 0; k < n; k++) out[k] = top > 0 ? y[k] * peak / top : 0;
    return out;
  }

  return { pluck, chime, PEAK };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = GT_TONE;

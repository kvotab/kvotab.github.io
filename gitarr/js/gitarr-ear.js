/* ==========================================================================
   GITARR - THE EAR: WHICH STRING WAS JUST PLUCKED, WHILE THE OTHERS RING

   GT_PITCH's detector (gitarr-pitch.js) looks for the one period of a sound.
   A guitar rarely gives it one: whoever tunes plucks string after string and
   lets them ring, and the sum of a D and the A before it repeats best at the
   low D under them, which was read as a low E 200 cents flat - the wrong
   string, and an arrow on the wrong key.

   This ear asks what is NEW instead. When something is plucked it keeps the
   spectrum from just before, and for the next third of a second compares
   with that. A string that rings on is in both and falls out; what has grown
   is the string just plucked, partial by partial. Its fundamental is the one
   whose multiples explain the growth best (score, below), and from then on
   only that string's partials are followed, however the others ring, until
   something new is plucked or it has died away.

   What counts as a sound is measured against the room. Its noise is no
   flat hiss: a fan, a road or the mains is a hundred times louder at 80 Hz
   than at 2000. So the noise is learned as it goes, band by band (listen),
   and a partial is one that stands clear of the noise where it lies.

     createEar(sampleRate, { strings, a4 })   strings: MIDI notes, or null
                                              for any note (the ring of tones)
       .hear(samples, now, string)   one reading: { rms, score, onset, hit },
                                     hit { i, cents, freq } or null; `string`
                                     is the one the player picked, or null
       .setStrings(midi, a4)
       .forget()                    lets go of the string followed and of
                                    what it was called; what rings on is not
                                    taken up again, a new pluck is
       .reset()                     as when the ear opened
   ========================================================================== */

const GT_EAR = (() => {
  'use strict';

  const P = typeof GT_PITCH !== 'undefined' ? GT_PITCH : require('./gitarr-pitch.js');

  const EAR = Object.freeze({
    fs: 8000,          // the spectra are made at about this rate...
    window: 0.169,     // ...over this many seconds (partials 12 Hz apart are told apart)
    lag: 110,          // ms: a reading is compared with one at least this much older
    look: 330,         // ms after a pluck in which it is made out
    fft: 4096,
    low: 62,           // Hz: under this a room rumbles and hums, and a string need not be heard...
    top: 2300,         // ...and over this its partials are few
    partials: 12,      // of a candidate, at most...
    more: 20,          // ...and of one under them all, whose partials lie so close that twelve are soon passed
    step: 10,          // cents between candidates
    reach: 350,        // cents beyond the lowest and the highest string...
    slack: 1200,       // ...and so far under a string that the player picked, for a new one starts as slack as that...
    tight: 700,        // ...and over it
    peakDb: 34,        // a peak this far under the strongest is not one
    leak: 3,           // dB a second: how fast the noise learned may rise; it falls at once
    peakSnr: 5,        // a peak under this many times the noise is not one either...
    fresh: 7,          // ...what has grown counts from this many...
    clear: 8,          // ...and of a pluck's one or two partials the loudest has to be over this: in a hiss some peak always is by five
    off: 0.055,        // a candidate's score falls by this for each 100 cents from a string
    snap: 1.5,         // a pluck's attack lifts the level between the peaks at least this many times...
    rise: 0.02,        // ...and this share of the energy is new
    swell: 0.07,       // growth without an attack that is worth a look
    match: 0.42,       // the score a plucked string has to reach in two readings that agree...
    hint: 0.33,        // ...or in four in a row...
    steady: 0.55,      // ...and one that was sounding already when the ear opened
    thump: 80,         // dB a second: what dies away as fast as this is a knock on the guitar's body...
    brief: 600,        // ...and when it has, within so many ms, the string that rang before is followed again
    far: 100,          // cents: a multiple of the string followed, this far from any string, is that string
    louder: 1.6,       // the loudest partial of a pluck is at least so many times as loud as it has been of late...
    many: 5,           // ...or two of its partials are so many times as loud
    floor: 0.0016,     // -56 dBFS: a sound with no pluck in it has to be this loud...
    least: 0.0003,     // ...and a pluck this loud, -70 dBFS
    aside: 150,        // cents: a sound that was there already is not the string picked from further off
    same: 60,          // cents: a pluck this near the string followed is that string again
    fade: 0.012,       // a string is followed down to this share of its loudest...
    gone: 8,           // ...and let go when it has not been heard in so many readings
    still: 4,          // cents: a string's pitch stays within this for three readings...
    sway: 12,          // ...or within this for six, where it beats against another, or has slid...
    slide: 15,         // ...and one that moves this far in three slides, as a voice does...
    young: 12,         // ...in its first so many readings; later it is a string being tuned
    dying: 0.93,       // a string that was sounding already has to have died away to this, as a hum never does...
    wobble: 7,         // ...and by so many times the noise besides, which makes a hum waver...
    hum: 30,           // ...in so many readings; what has not is one...
    again: 1.1,        // ...and so is what gets this much louder again with no pluck
    opening: 700,      // ms that a microphone may take to fill the window for the first time
    crest: 4,          // dB a second: how fast the ear forgets how loud a partial has been
  });

  /* ── The transform ────────────────────────────────────────────────────── */

  /* In place, radix 2, n a power of two. */
  function createFft(n) {
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      rev[i] = j;
    }
    return (re, im) => {
      for (let i = 1; i < n; i++) {
        const j = rev[i];
        if (i < j) { const a = re[i], b = im[i]; re[i] = re[j]; im[i] = im[j]; re[j] = a; im[j] = b; }
      }
      for (let len = 2; len <= n; len <<= 1) {
        const half = len >> 1, stride = n / len;
        for (let i = 0; i < n; i += len) {
          for (let k = 0, t = 0; k < half; k++, t += stride) {
            const c = cos[t], s = sin[t], p = i + k, q = p + half;
            const xr = re[q] * c + im[q] * s, xi = im[q] * c - re[q] * s;
            re[q] = re[p] - xr; im[q] = im[p] - xi;
            re[p] += xr; im[p] += xi;
          }
        }
      }
    };
  }

  /* ── The ear ──────────────────────────────────────────────────────────── */

  function createEar(sampleRate, options) {
    const o = Object.assign({}, EAR, options || {});
    const decim = Math.max(1, Math.round(sampleRate / o.fs));
    const fs = sampleRate / decim;
    const taps = decim > 1 ? P.lowpassTaps(8 * decim + 1, 0.3 / decim) : new Float64Array([1]);
    const L = Math.round(o.window * fs);              // samples used, at the lower rate...
    const need = (L - 1) * decim + taps.length;       // ...and what they are made from
    const N = o.fft, bin = fs / N;
    const transform = createFft(N);
    const hann = Float64Array.from({ length: L }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / L));
    const y = new Float64Array(L), re = new Float64Array(N), im = new Float64Array(N);
    const half = N / 2 + 1;
    const grown = new Float64Array(half), ref = new Float64Array(half);
    const k1 = Math.min(half - 3, Math.ceil(Math.min(o.top, 0.3 * fs) / bin));
    const topHz = k1 * bin;
    let k0 = 2;

    /* The spectra of the last readings, newest last; the arrays go round. */
    const past = [], spare = [];
    let cur = new Float64Array(half);                 // the newest one
    let level = 0;                                    // ...and the level between its peaks
    const crest = new Float64Array(half);             // how loud each partial has been of late...
    let heard = 0;                                    // ...up to this time
    const hiss = new Float64Array(half);              // the room's noise, bin by bin...
    let bands = [], hissAt = 0;                       // ...made from what it is in some bands: { lo, hi, v }

    let strings = null, a4 = P.A4, grid = [];         // the candidates...
    let beyond = [];                                  // ...and those that only a picked string can be
    let focus = null;        // the string followed, as follow() makes it
    let pluck = null;        // a pluck being made out: { at, last: the last reading, said: the one believed, snap: it had an attack }
    let quiet = true;        // nothing was growing in the last reading
    let steady = [];         // a sound with no pluck in it: { f, a: how loud it is }, reading by reading
    let waiting = false;     // for a pluck: what sounds already is of no interest
    let lastNote = null;     // the string followed last, for a pluck of the same one
    let opened = null;       // when the first reading was asked for

    function setStrings(midi, tuning) {
      strings = midi ? midi.slice() : null;
      a4 = tuning || P.A4;
      const lo = strings ? P.noteFreq(Math.min(...strings), a4) * Math.pow(2, -o.reach / 1200) : 39;
      const hi = strings ? P.noteFreq(Math.max(...strings), a4) * Math.pow(2, o.reach / 1200) : 1150;
      grid = [];
      const up = Math.pow(2, o.step / 1200);
      for (let f = lo; f <= hi; f *= up) grid.push(f);
      beyond = [];
      if (strings) {
        const last = P.noteFreq(Math.min(...strings), a4) * Math.pow(2, -o.slack / 1200), first = P.noteFreq(Math.max(...strings), a4) * Math.pow(2, o.tight / 1200);
        for (let f = grid[0] / up; f >= last; f /= up) beyond.push(f);
        for (let f = grid[grid.length - 1] * up; f <= first; f *= up) beyond.push(f);
      }
      k0 = Math.max(2, Math.floor((strings ? Math.max(o.low, 0.97 * grid[0]) : 0.97 * grid[0]) / bin));
      bands = [];
      for (let from = k0 * bin; from < topHz;) {       // each to half as high again as it starts, and 70 Hz wide at least
        const to = Math.min(topHz, Math.max(from + 70, 1.5 * from));
        bands.push({ lo: Math.round(from / bin), hi: Math.round(to / bin), v: 0 });
        from = to;
      }
      reset();
    }

    function reset() {
      forget();
      quiet = true; waiting = false; opened = null;
      for (const b of bands) b.v = 0;
      crest.fill(0);
      while (past.length) spare.push(past.pop().s);
    }

    /* What the last string was called goes too: it may have been called so
       only because it was the one picked. */
    function forget() {
      focus = null; pluck = null; steady = []; lastNote = null;
      waiting = true;
    }

    /* The string a frequency belongs to: { i, cents }, or the nearest note of
       all where there are no strings. */
    function nearest(f) {
      if (!strings) {
        const m = 69 + 12 * Math.log2(f / a4), n = Math.round(m);
        return { i: n, cents: 100 * (m - n) };
      }
      let best = null;
      for (let i = 0; i < strings.length; i++) {
        const c = P.centsBetween(f, P.noteFreq(strings[i], a4));
        if (!best || Math.abs(c) < Math.abs(best.cents)) best = { i, cents: c };
      }
      return best;
    }

    /* The newest window's spectrum, into cur; returns the level. */
    function spectrum(x) {
      const start = x.length - need, T = taps.length;
      let mean = 0;
      for (let m = 0; m < L; m++) {
        const base = start + m * decim;
        let acc = 0;
        for (let k = 0; k < T; k++) acc += taps[k] * x[base + k];
        y[m] = acc;
        mean += acc;
      }
      mean /= L;
      re.fill(0); im.fill(0);
      let ss = 0;
      for (let m = 0; m < L; m++) { const v = y[m] - mean; ss += v * v; re[m] = v * hann[m]; }
      transform(re, im);
      const g = 4 / L;                                 // so that a sine of amplitude 1 has a peak of 1
      for (let k = 0; k < half; k++) cur[k] = g * Math.hypot(re[k], im[k]);
      return Math.sqrt(ss / L);
    }

    /* The room's noise. In each band it is what lies between the peaks, a low
       quantile of the bins: down to that at once, almost, when the strings
       fall silent, and up again slowly, for strings that ring fill a band
       too. The level between all the peaks of this one spectrum, which an
       attack lifts, is made of the same quantiles. Zeros say nothing about
       the room: after them its noise is learned anew. */
    function listen(now, blank) {
      const up = Math.pow(10, o.leak * Math.min(1000, now - hissAt) / 20000);
      let sum = 0;
      for (const b of bands) {
        const v = [], step = Math.max(1, Math.floor((b.hi - b.lo) / 60));
        for (let k = b.lo; k <= b.hi; k += step) v.push(cur[k]);
        v.sort((p, q) => p - q);
        const q = v[Math.floor(v.length * 0.3)] + 1e-12;
        b.v = blank ? 0 : !b.v ? q : q < b.v ? b.v + 0.3 * (q - b.v) : Math.min(q, b.v * up);
        sum += Math.log(q);
      }
      hissAt = now;
      level = Math.exp(sum / bands.length);
      for (let k = 0, b = 0; k < half; k++) {
        if (b < bands.length - 1 && k >= bands[b].hi) b++;
        hiss[k] = bands[b].v;
      }
    }

    /* Nothing sounds but the room. */
    function hushed() {
      for (let k = k0; k <= k1; k++) if (cur[k] > o.peakSnr * hiss[k]) return false;
      return true;
    }

    function loudest(s) {
      let top = 0;
      for (let k = k0; k <= k1; k++) if (s[k] > top) top = s[k];
      return top;
    }

    /* The peaks of a spectrum: { f, a, w }, strongest first; those within
       peakDb of the strongest and clear of the noise. A peak in what has
       grown lies where the sound itself has one near by, for the growth of a
       partial beside another that rings leans away from that. `up` is how
       many times such a peak is what it has been at its loudest of late: a
       beat between two strings makes a partial grow, but only to where it
       was before. `w`, what it counts for in score(), is the root of its
       size, so that the weak partials count too, and less for such a beat. */
    function peaksOf(s) {
      const least = Math.max(loudest(s) * Math.pow(10, -o.peakDb / 20), 1e-7);
      const out = [];
      for (let k = k0; k <= k1; k++) {
        if (!(s[k] > least && s[k] > o.peakSnr * hiss[k] && s[k] > s[k - 1] && s[k] >= s[k + 1])) continue;
        if (s === cur) {
          const p = tip(s, k);
          p.w = Math.sqrt(p.a);
          out.push(p);
          continue;
        }
        let j = k;
        for (let m = k - 3; m <= k + 3; m++) if (m > 0 && cur[m] > cur[m - 1] && cur[m] >= cur[m + 1]) j = m;
        const up = cur[j] / Math.max(crest[j - 1], crest[j], crest[j + 1], 0.3 * hiss[k], 1e-9);
        out.push({ f: tip(cur, j).f, a: s[k], up, w: Math.sqrt(s[k]) * Math.min(1, Math.max(0.15, up)) });
      }
      return out.sort((p, q) => q.a - p.a).slice(0, 28);
    }

    /* The peak round bin k, between the bins: a parabola through the logs. */
    function tip(s, k) {
      const a = Math.log(s[k - 1] + 1e-12), b = Math.log(s[k] + 1e-12), c = Math.log(s[k + 1] + 1e-12);
      const den = a - 2 * b + c;
      const d = den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)) : 0;
      return { f: (k + d) * bin, a: Math.exp(b - 0.25 * (a - c) * d) };
    }

    /* How well a fundamental explains a set of peaks: the share of them that
       lie on its multiples, each for what it weighs, times the share of its
       multiples that are there. The first keeps an octave too high from
       winning - it leaves the odd partials over - and the second one too
       low, which has a gap at every other place. A fundamental under 130 Hz
       may be missing: few phones hear it. */
    function score(peaks, f, most) {
      let on = 0, all = 0, seen = 0, last = 0;
      for (const p of peaks) {
        all += p.w;
        const h = Math.round(p.f / f);
        if (h < 1 || h > most) continue;
        // a stiff string's partials run sharp of the multiples, up to some 15 cents at the twelfth
        const off = p.f / (h * f) - 1;
        const wide = 0.009 + 0.6 * bin / p.f;
        if (off > wide + 0.0007 * h || off < -wide) continue;
        on += p.w;
        seen |= 1 << h;
        if (h > last) last = h;
      }
      if (!on) return 0;
      let there = 0, places = 0;
      for (let h = 1; h <= last; h++) {
        const w = 1 / Math.sqrt(h);
        const has = (seen >> h) & 1;
        if (h === 1 && !has && f < 130) continue;
        places += w;
        if (has) there += w;
      }
      return (on / all) * (there / places);
    }

    /* The candidate that explains a set of peaks best, those far from any
       string, or from the one picked, for a little less. A string picked may
       lie further out than any string does that the ear has to find by
       itself: a low E a fourth too slack was read an octave up, as one far
       too high, and the arrow went the wrong way. */
    function bestOf(peaks, fixed) {
      const own = fixed === null ? 0 : P.noteFreq(strings[fixed], a4);
      let best = null;
      const look = (f, most) => {
        const s = score(peaks, f, most);
        if (s < 0.2) return;
        let off = 0;
        if (strings) off = Math.abs(fixed === null ? nearest(f).cents : P.centsBetween(f, own) / 4);
        const v = s - o.off * off / 100;
        if (!best || v > best.v) best = { f, v, s };
      };
      for (const f of grid) look(f, o.partials);
      if (own) {
        for (const f of beyond) {
          const c = P.centsBetween(f, own);
          if (c >= -o.slack - 1 && c <= o.tight + 1) look(f, c < 0 ? o.more : o.partials);
        }
      }
      return best;
    }

    /* The frequency of a string from its partials in the newest spectrum:
       each partial's own peak near its place, brought down to the
       fundamental, weighed by its energy and its number squared (a partial
       n times higher tells the pitch n times finer) and by how much of it
       is this string's: another string that rings at nearly the same place
       pulls the peak to and fro as the two beat, the more the louder it is,
       so a partial of the string's own alone counts far more than a shared
       one. Null when no partial of its own stands clear of the room's noise
       and of what there is at this moment: in a knock on the wood there are
       peaks at every place, and the pitch would run off with them. */
    function measure(f, share) {
      let g = f, energy = 0, clear = false;
      for (let round = 0; round < 2; round++) {
        let num = 0, den = 0;
        energy = 0;
        clear = false;
        for (let h = 1; h <= 5; h++) {
          const at = h * g;
          if (at > topHz) break;
          const reach = Math.max(at * (round ? 0.014 : 0.026), 1.5 * bin);
          const lo = Math.max(1, Math.floor((at - reach) / bin)), hi = Math.min(half - 2, Math.ceil((at + reach) / bin));
          let k = -1;
          for (let j = lo; j <= hi; j++) if (cur[j] > cur[j - 1] && cur[j] >= cur[j + 1] && (k < 0 || cur[j] > cur[k])) k = j;
          if (k < 0 || cur[k] < 3 * hiss[k]) continue;
          const p = tip(cur, k), own = share ? share[h] : 1;
          if (own > 0.1 && cur[k] > o.peakSnr * Math.max(hiss[k], level)) clear = true;
          const w = p.a * p.a * h * h * own * own / (0.01 + (1 - own) * (1 - own));
          num += w * p.f / h;
          den += w;
          energy += p.a * p.a * own;
        }
        if (!clear) return null;
        g = num / den;
      }
      return { f: g, a: Math.sqrt(energy) };
    }

    /* How much of each partial came with the pluck: 1 where nothing was
       sounding there before, near 0 where another string was as loud. */
    function shares(f) {
      const out = [0];
      for (let h = 1; h <= 5; h++) {
        const k = Math.round(h * f / bin);
        if (k > k1) { out.push(0); continue; }
        let a = 0, b = 0;
        for (let j = Math.max(0, k - 3); j <= k + 3; j++) { a = Math.max(a, cur[j]); b = Math.max(b, ref[j]); }
        out.push(a > 0 ? Math.max(0.03, 1 - b / a) : 0.03);
      }
      return out;
    }

    /* From here on this string is followed: f its pitch, i its name, `share`
       how much of each partial is its own, `peak`, `low` and `a` how loud it
       has been at most, at least and just now. A string followed already
       stays known for one when it is plucked again, and when its pitch runs
       off under the player's hand, which the comparison with a moment ago
       takes for a pluck. `before` is the one it takes the place of. */
    function follow(f, now, i, plucked) {
      const known = !!focus && focus.sure && Math.abs(P.centsBetween(f, focus.f)) < o.same;
      const before = !focus || !plucked || known ? null : focus.sure ? focus : focus.before;
      const share = known ? focus.share : plucked ? shares(f) : null;
      const m = measure(f, share) || { f, a: 0 };
      focus = { f: m.f, i, share, plucked, before, from: now, at: now, a: m.a, peak: m.a, low: m.a,
        last: known ? focus.last : [m.f], n: known ? focus.n : 1, gone: 0, sure: known && focus.sure, slid: false };
      waiting = false;
    }

    /* A string or a voice? A voice slides from one pitch to the next, and a
       plucked string stands still. What is followed is shown once its pitch
       has stood still for a few readings, and is not if it runs off while it
       is new; one that has slid once has to stand still for longer. Nor is
       it shown while it dies away as a knock on the guitar's body does, which
       is gone in a tenth of a second. (Not where any note will do: there a
       voice is as good as a string, and so is a violin with its vibrato.) */
    function settle(f, falls) {
      const last = focus.last;
      last.unshift(f);
      if (last.length > 6) last.pop();
      focus.n++;
      const within = n => (last.length < n ? Infinity : P.centsBetween(Math.max(...last.slice(0, n)), Math.min(...last.slice(0, n))));
      if (last.length > 2 && focus.n <= o.young && within(3) > o.slide) {
        focus.sure = false;
        focus.slid = true;
      } else if (!focus.sure && !falls) {
        focus.sure = (!focus.slid && within(3) <= o.still) || within(6) <= o.sway;
      }
    }

    /* The string a new pitch is: the one followed, if the pitch is its own
       still (a string far out must not change its name half way up), and
       otherwise the nearest. */
    function stringOf(f) {
      if (!strings) return null;
      if (lastNote && Math.abs(P.centsBetween(f, lastNote.f)) < o.same) return lastNote.i;
      return nearest(f).i;
    }

    /* How loud each partial has been of late, but for the last readings, which
       may have the beginning of a pluck in them. The memory fades, and a
       partial that is not heard any more is forgotten at once: a string
       damped with the hand and plucked again, softly, is a string plucked,
       though it is not as loud as it was. */
    function remember(now) {
      for (const p of past) {
        if (pluck || p.kept || now - p.t < o.lag) continue;
        const d = Math.pow(10, -o.crest * Math.min(1000, p.t - heard) / 20000);
        for (let k = 0; k < half; k++) crest[k] = Math.max(p.s[k], crest[k] * d);
        heard = p.t;
        p.kept = true;
      }
      for (let k = 0; k < half; k++) if (cur[k] < 4 * hiss[k]) crest[k] = 0;
    }

    /* What has grown since an earlier spectrum, into grown; returns its
       share of the energy there is now, the noise's own ups and downs left
       out. */
    function growth(since) {
      let fresh = 0, whole = 0;
      for (let k = k0; k <= k1; k++) {
        const d = cur[k] - since[k];
        grown[k] = d > 0 ? d : 0;
        if (cur[k] > o.fresh * hiss[k]) fresh += grown[k] * grown[k];
        whole += cur[k] * cur[k];
      }
      return whole > 0 ? fresh / whole : 0;
    }

    /* Has it gone from b to a, in so many ms, as fast as the thump of a knock
       on the guitar's body? */
    const dies = (a, b, ms) => a < b * Math.pow(10, -o.thump * ms / 20000);

    /* Is a frequency an octave over another, or another multiple of it? */
    function multiple(f, of) {
      const m = Math.round(f / of);
      return m > 1 && Math.abs(P.centsBetween(f, m * of)) < 45;
    }

    /* The partials of f among what has grown: how many are seen, how many are
       many times as loud as they have been of late, and of the loudest how
       loud it is, how many times what it was, and how many times the noise
       where it lies. */
    function partials(peaks, f) {
      const own = { seen: 0, many: 0, top: 0, up: 0, over: 0 };
      for (const p of peaks) {
        const h = Math.round(p.f / f);
        if (h < 1 || h > o.partials || p.a < 0.03 * peaks[0].a || Math.abs(p.f / (h * f) - 1) > 0.012 + 0.6 * bin / p.f) continue;
        own.seen++;
        if (p.up >= o.many) own.many++;
        if (p.a > own.top) { own.top = p.a; own.up = p.up; own.over = p.a / hiss[Math.round(p.f / bin)]; }
      }
      return own;
    }

    /* Is the growth a string's? One partial or two have to stand well clear of
       the noise where they lie, for in the hiss of a sleeve against the wood
       there is always a peak somewhere. And the partials have to be louder
       than they have been of late: they swell with no pluck too, where two
       strings share one and beat against each other, and in each string by
       itself, for it swings in two planes that lie a little apart in pitch.
       But a multiple of the string followed, with no string near it, is that
       string plucked again, one of its partials the strongest. */
    function enough(own, f) {
      if (own.seen < 3 && own.over < o.clear) return false;
      if (own.many > 1) return true;
      if (focus && focus.sure && !focus.gone && multiple(f, focus.f) && Math.abs(nearest(f).cents) > o.far) return false;
      return own.up >= o.louder;
    }

    /* Something was plucked: which string? Two readings in a row that agree
       are believed, or four that are less sure (a string that starts with
       much of the body's own sound in it); later ones that explain the
       growth better, and agree on another, are believed instead - the first
       moments of a pluck are mostly its noise. */
    function makeOut(now, fixed) {
      growth(ref);
      const peaks = peaksOf(grown), best = bestOf(peaks, fixed);
      if (!best || best.s < o.hint) { pluck.last = null; return best; }
      const last = pluck.last, agree = !!last && Math.abs(P.centsBetween(best.f, last.f)) <= 45;
      const n = agree ? last.n + 1 : 1, own = partials(peaks, best.f);
      pluck.last = { f: best.f, s: best.s, n, top: own.top, t: now };
      if (!agree || !enough(own, best.f)) return best;
      if (own.seen < 2 && dies(own.top, last.top, now - last.t)) return best;
      const s = Math.min(best.s, last.s), said = pluck.said;
      if (s < o.match && n < 4) return best;
      if (said && Math.abs(P.centsBetween(best.f, said.f)) < 45) { said.s = Math.max(said.s, s); return best; }
      if (said && s < said.s + 0.04) return best;
      pluck.said = { f: best.f, s };
      follow(best.f, now, stringOf(best.f), true);
      if (own.seen < 3) focus.slid = true;              // it may be a knock: see for longer what becomes of it
      return best;
    }

    /* What the noise of the room can add to a partial, or take from it. */
    const wobble = f => o.wobble * hiss[Math.round(f / bin)];

    /* Something sounds, and no pluck was heard: it was there when the ear
       opened. A string dies away, and a hum, a fan or a fridge does not, but
       for the wavering that the noise gives it. What has not died away in a
       second is no string, and the ear waits for a pluck. (Where any note
       will do, a hum is as good as a string.) */
    function already(now, fixed) {
      const best = bestOf(peaksOf(cur), fixed);
      if (!best || best.s < o.steady || (fixed !== null && Math.abs(P.centsBetween(best.f, P.noteFreq(strings[fixed], a4))) >= o.aside)) {
        steady = [];
        return best;
      }
      if (steady.length && Math.abs(P.centsBetween(best.f, steady[0].f)) > 30) steady = [];
      const a = (measure(best.f, null) || { a: 0 }).a;
      steady.push({ f: best.f, a });
      if (steady.length >= 4 && (!strings || a + wobble(best.f) < o.dying * Math.max(...steady.map(v => v.a)))) {
        follow(best.f, now, stringOf(best.f), false);
        steady = [];
      } else if (steady.length >= o.hum) {
        waiting = true;
        steady = [];
      }
      return best;
    }

    /* Does the window begin with zeros? A microphone that has just opened has
       filled only the end of it, and some send nothing else in a quiet room. */
    function startsBlank(x) {
      let k = x.length - need;
      const end = k + 64;
      while (k < end && x[k] === 0) k++;
      return k === end;
    }

    function hear(x, now, string) {
      const fixed = strings && Number.isInteger(string) && string >= 0 && string < strings.length ? string : null;
      const nothing = { rms: 0, score: 0, onset: false, hit: null };
      if (!x || x.length < need) return nothing;
      const blank = startsBlank(x);
      if (opened === null) opened = now;
      // compared with the zeros of a microphone that has just opened, all there
      // is in the room would be new, and a hum be taken for a string just plucked
      if (blank && now - opened < o.opening) return nothing;
      cur = spare.pop() || new Float64Array(half);
      const rms = spectrum(x);
      listen(now, blank);
      // the newest earlier spectrum that is old enough to compare with
      let old = null;
      for (const p of past) if (now - p.t >= o.lag) old = p;
      remember(now);
      while (past.length && now - past[0].t > 4 * o.lag && past[0] !== old) spare.push(past.shift().s);
      let best = null;
      const share = old && rms > 1e-6 ? growth(old.s) : 0;
      const snap = share > o.rise && level > o.snap * old.level;
      let started = false;
      if (rms >= o.least && ((snap && (!pluck || !pluck.snap || quiet)) || (share > o.swell && quiet && !pluck))) {
        pluck = { at: now, last: null, said: null, snap };
        started = true;
        ref.set(old.s);
        steady = [];
      }
      quiet = !(snap || share > o.swell);
      if (pluck && snap) pluck.snap = true;
      if (pluck && !pluck.said && !quiet) pluck.at = now;   // something is growing still
      past.push({ t: now, s: cur, level, kept: false });
      if (pluck && now - pluck.at > o.look) pluck = null;
      if (pluck) {
        best = makeOut(now, fixed);
      } else if (waiting && hushed()) {
        waiting = false;                                // what was ringing has died away
      } else if (!focus && !waiting && rms >= o.floor) {
        best = already(now, fixed);
      }

      let hit = null;
      if (focus) {
        const m = measure(focus.f, focus.share), falls = !!m && dies(m.a, focus.a, now - focus.at);
        if (m) {
          focus.peak = Math.max(focus.peak, m.a);
          focus.low = Math.min(focus.low, m.a);
          focus.a = m.a;
        }
        const fresh = focus.at === now;
        focus.at = m ? now : focus.at;
        if (m && strings && !focus.plucked && m.a > o.again * focus.low + wobble(m.f)) {
          focus = null;                                 // not plucked, and louder again: no string
          waiting = true;
        } else if (!m || m.a < o.fade * focus.peak || Math.abs(P.centsBetween(m.f, focus.f)) > 45) {
          // a cough drowns a string for a moment; one that has died away is
          // let go, and another that still rings does not take its place - but
          // after a knock the string that rang before is there again
          if (++focus.gone >= o.gone) {
            focus = now - focus.from < o.brief && focus.before ? Object.assign(focus.before, { gone: 0 }) : null;
            waiting = !focus;
          }
        } else {
          focus.gone = 0;
          if (!fresh) settle(m.f, falls);
          focus.f = m.f;
          if (fixed !== null) focus.i = fixed;
          if (focus.sure) lastNote = { f: m.f, i: focus.i };
          if (strings && !focus.sure) {
            // not known for a string yet
          } else if (!strings) {
            const n = nearest(m.f);
            hit = { i: n.i, cents: n.cents, freq: m.f };
          } else {
            hit = { i: focus.i, cents: P.centsBetween(m.f, P.noteFreq(strings[focus.i], a4)), freq: m.f };
          }
        }
      }
      return { rms, score: best ? best.s : 0, onset: started, hit };
    }

    setStrings(o.strings === undefined ? P.STRINGS.map(s => s.midi) : o.strings, o.a4);
    return { sampleRate, fs, need, hear, setStrings, forget, reset, focus: () => focus };
  }

  return { EAR, createEar, createFft };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = GT_EAR;

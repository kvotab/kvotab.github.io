/* ==========================================================================
   KARAOKE - a song in another key, or at another pace (karaoke-shift.js)

   Sound in, the same sound out so many times higher or lower, at the same
   pace, a fixed while later. The page plays a music file through it: for
   another key the sound is moved by 2^(semitones / 12); for another pace the
   file is played faster or slower, which moves its pitch as well, and that is
   moved back here.

     new KA_SHIFT.Shifter(rate)        for sound of so many samples a second
       .delay                          by how many samples the sound comes later
       .set(ratio, at)                 how much higher it is to come out (1: as it
                                       is), from the sample at, or at once
       .process(l, r, outL, outR, n)   n samples in and as many out
       .flush()                        forget what is on its way
       .frame                          how many samples have come in
     KA_SHIFT.LEAST, KA_SHIFT.MOST     the ratios it is made for

   How it is done: a phase vocoder. The sound is first drawn out by the ratio
   with its pitch unchanged, and then read that much faster. To draw it out,
   pieces of it (4,096 samples at 44.1 and 48 kHz) are taken at one distance and
   laid down at another. For each piece laid down two are looked at, one where
   it is taken and one as far before that as the pieces are laid apart: what
   turns the phase of a tone from the one to the other is what has to turn it
   from the last piece laid down to this one. A tone is a peak in the spectrum;
   everything around the peak, down to the lowest place between it and the next,
   is turned as the peak is, in both channels alike, so that what belongs
   together stays together. Where the sound of a peak has just begun nothing is
   turned; and where most of the spectrum has (a drum) that sound is put, as it
   is, where the ratio wants it: an attack keeps its shape and its place.

   At the ratio 1 the sound comes out as it went in.

   No page, no network: Node runs the class as it is
   (karaoke/tests/test-shift.js). In a browser the file is an audio worklet's,
   and registers the processor 'ka-shift', which says {delay} when it is there and
   takes messages: {ratio, at} (at in samples of the sound's own clock,
   currentFrame) and {flush: true}.
   ========================================================================== */

const KA_SHIFT = (() => {
  'use strict';

  const LEAST = Math.pow(2, -6 / 12) / 1.5, MOST = Math.pow(2, 6 / 12) / 0.5;      // six semitones down at one and a half times the pace; six up at half of it
  const REACH = 16;             // samples on either side that a sample between two is worked out from
  const PHASES = 512;           // places between two samples that those weights are tabled for
  const RISE = 4;               // the sound of a peak has just begun where it has four times the energy it had a moment ago (6 dB)
  const STRUCK = 0.5;           // and something has been struck where that is so for more than this part of the spectrum

  // ── The Fourier transform: n complex numbers, n a power of two ───────────
  // Radix 4, in order out (Stockham's). Backwards it is the same with re and im changed for each other, n times too large.
  function fourier(n) {
    const cos = new Float64Array(n), sin = new Float64Array(n);
    for (let k = 0; k < n; k++) { cos[k] = Math.cos(2 * Math.PI * k / n); sin[k] = -Math.sin(2 * Math.PI * k / n); }
    const tr = new Float64Array(n), ti = new Float64Array(n);
    return (re, im) => {
      let xr = re, xi = im, yr = tr, yi = ti;
      let left = n, s = 1;
      for (; left >= 4; left >>= 2, s <<= 2) {
        const m = left >> 2, sm = s * m;
        for (let p = 0; p < m; p++) {
          const k = p * s;
          const c1 = cos[k], s1 = sin[k], c2 = cos[2 * k], s2 = sin[2 * k], c3 = cos[3 * k], s3 = sin[3 * k];
          const from = s * p, to = 4 * from;
          for (let q = 0; q < s; q++) {
            const a = from + q, b = a + sm, c = b + sm, d = c + sm;
            const ar = xr[a], ai = xi[a], br = xr[b], bi = xi[b], cr = xr[c], ci = xi[c], dr = xr[d], di = xi[d];
            const pr = ar + cr, pi = ai + ci, mr = ar - cr, mi = ai - ci;
            const ur = br + dr, ui = bi + di, vr = di - bi, vi = br - dr;      // v: i times (b - d)
            const e = to + q, f = e + s, g = f + s, h = g + s;
            yr[e] = pr + ur; yi[e] = pi + ui;
            const fr = mr - vr, fi = mi - vi;
            yr[f] = fr * c1 - fi * s1; yi[f] = fr * s1 + fi * c1;
            const gr = pr - ur, gi = pi - ui;
            yr[g] = gr * c2 - gi * s2; yi[g] = gr * s2 + gi * c2;
            const hr = mr + vr, hi = mi + vi;
            yr[h] = hr * c3 - hi * s3; yi[h] = hr * s3 + hi * c3;
          }
        }
        const wr = xr, wi = xi;
        xr = yr; xi = yi; yr = wr; yi = wi;
      }
      if (left === 2) {
        for (let q = 0; q < s; q++) {
          const ar = xr[q], ai = xi[q], br = xr[q + s], bi = xi[q + s];
          yr[q] = ar + br; yi[q] = ai + bi;
          yr[q + s] = ar - br; yi[q + s] = ai - bi;
        }
        const wr = xr, wi = xi;
        xr = yr; xi = yi; yr = wr; yi = wi;
      }
      if (xr !== re) { re.set(xr); im.set(xi); }
    };
  }

  // The weights a sample between two is worked out by: a sinc under a Kaiser window, for PHASES places from the
  // one sample to the next, each place's weights adding up to one.
  function weights() {
    const bessel = (x) => { let sum = 1, term = 1; for (let k = 1; k < 40; k++) { term *= (x / (2 * k)) * (x / (2 * k)); sum += term; } return sum; };
    const beta = 8.5, whole = bessel(beta);
    const w = new Float64Array((PHASES + 1) * 2 * REACH);
    for (let p = 0; p <= PHASES; p++) {
      const at = p * 2 * REACH;
      let sum = 0;
      for (let k = 0; k < 2 * REACH; k++) {
        const x = k - (REACH - 1) - p / PHASES;
        const y = x / REACH;
        const v = Math.abs(y) >= 1 ? 0 : (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * bessel(beta * Math.sqrt(1 - y * y)) / whole;
        w[at + k] = v;
        sum += v;
      }
      for (let k = 0; k < 2 * REACH; k++) w[at + k] /= sum;
    }
    return w;
  }

  class Shifter {
    constructor(rate) {
      const n = rate > 64000 ? 8192 : rate > 32000 ? 4096 : 2048;
      this.n = n;
      this.hop = n / 4;                 // how far apart the pieces are laid down
      // A sample can come out when three more pieces than its own are down, each as far apart in the sound that
      // comes in as the least ratio puts them, and the last of them whole; and the work is spread over a while.
      this.delay = Math.ceil(3 * this.hop / LEAST) + n / 2 + 512;
      this.fft = fourier(n);
      this.table = weights();
      this.win = new Float64Array(n);
      for (let i = 0; i < n; i++) this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
      const ring = n * 4, drawn = n * 2, half = n / 2 + 1;
      this.inMask = ring - 1; this.inL = new Float32Array(ring); this.inR = new Float32Array(ring);      // the sound that has come in
      this.stMask = drawn - 1; this.stL = new Float64Array(drawn); this.stR = new Float64Array(drawn);    // the sound drawn out
      const spectrum = () => ({ lr: new Float64Array(half), li: new Float64Array(half), rr: new Float64Array(half), ri: new Float64Array(half) });
      this.now = spectrum(); this.then = spectrum(); this.laid = spectrum();
      this.re = new Float64Array(n); this.im = new Float64Array(n);
      this.power = new Float64Array(half);
      this.peaks = new Int32Array(half); this.edges = new Int32Array(half + 1); this.begun = new Uint8Array(half);
      this.at = new Float64Array(64);      // for the latest pieces: where in the sound that comes in each has its middle
      this.changes = [];                   // ratios to come: [{at, ratio}], in order
      this.ratio = 1;
      this.flush();
    }

    // Everything on its way is forgotten; the ratio in force stays.
    flush() {
      if (this.changes.length) this.ratio = this.changes[this.changes.length - 1].ratio;
      this.changes = [];
      this.frame = 0;
      this.inL.fill(0); this.inR.fill(0); this.stL.fill(0); this.stR.fill(0);
      for (const s of [this.now, this.then, this.laid]) { s.lr.fill(0); s.li.fill(0); s.rr.fill(0); s.ri.fill(0); }
      this.piece = 0;                      // the piece being worked at
      this.stage = 0;
      this.at[0] = -this.n / 2;            // the first has nothing in it yet
      this.read = 0;                       // the piece the sample to come out next stands at or after
      this.quiet = 0;
      this.idle = false;
    }

    set(ratio, at) {
      const r = Math.min(MOST, Math.max(LEAST, Number(ratio) || 1));
      if (!(at > this.frame)) { this.ratio = r; this.changes = []; return; }
      this.changes = this.changes.filter((c) => c.at < at);
      this.changes.push({ at, ratio: r });
    }

    ratioAt(t) {
      while (this.changes.length && this.changes[0].at <= t) this.ratio = this.changes.shift().ratio;
      return this.ratio;
    }

    // The spectrum of the piece of sound that begins at from, both channels in one transform.
    look(from, to) {
      const { n, re, im, win, inL, inR, inMask } = this;
      for (let i = 0; i < n; i++) { const j = (from + i) & inMask; re[i] = inL[j] * win[i]; im[i] = inR[j] * win[i]; }
      this.fft(re, im);
      const { lr, li, rr, ri } = to;
      for (let k = 0; k <= n / 2; k++) {
        const m = (n - k) & (n - 1);
        lr[k] = (re[k] + re[m]) / 2; li[k] = (im[k] - im[m]) / 2;
        rr[k] = (im[k] + im[m]) / 2; ri[k] = (re[m] - re[k]) / 2;
      }
    }

    // One step of the work on a piece: a third of it. Answers whether there was sound enough for it.
    step() {
      const { n, hop } = this;
      const middle = Math.round(this.at[this.piece & 63]);
      if (this.stage === 0) {
        if (middle + n / 2 > this.frame || this.piece > this.read + 4) return false;      // nor further ahead than there is room for
        this.look(middle - n / 2, this.now);
        this.stage = 1;
        return true;
      }
      if (this.stage === 1) {
        this.look(middle - n / 2 - hop, this.then);
        this.stage = 2;
        return true;
      }
      const ratio = this.ratioAt(this.at[this.piece & 63]);
      this.turn(ratio);
      this.lay();
      this.at[(this.piece + 1) & 63] = this.at[this.piece & 63] + hop / ratio;
      this.piece++;
      this.stage = 0;
      return true;
    }

    // The piece's spectrum, each peak with what is around it turned as the peak has to be.
    turn(ratio) {
      const { now, then, laid, power, peaks, edges, begun } = this;
      const half = this.n / 2;
      const top = ratio > 1 ? Math.floor(half / ratio) : half;      // what would come out higher than there are samples for is left out
      for (let k = 0; k <= half; k++) power[k] = now.lr[k] * now.lr[k] + now.li[k] * now.li[k] + now.rr[k] * now.rr[k] + now.ri[k] * now.ri[k];
      let count = 0;
      for (let k = 1; k < half; k++) {
        const p = power[k];
        if (p > power[k - 1] && p >= power[k + 1] && (k < 2 || p > power[k - 2]) && (k > half - 2 || p >= power[k + 2])) peaks[count++] = k;
      }
      if (!count) { peaks[0] = 0; count = 1; }
      // What is around each peak (from edges[q] up to edges[q + 1]), whether its sound has just begun, and how much of
      // the spectrum has. x and y: the phase's step from one place to the next in what has begun.
      let from = 0, struck = 0, x = 0, y = 0;
      for (let q = 0; q < count; q++) {
        let to = half + 1;
        if (q + 1 < count) {
          to = peaks[q] + 1;
          for (let k = to + 1; k < peaks[q + 1]; k++) if (power[k] < power[to]) to = k;
        }
        let had = 0, has = 0;
        for (let k = from; k < to; k++) {
          has += power[k];
          had += then.lr[k] * then.lr[k] + then.li[k] * then.li[k] + then.rr[k] * then.rr[k] + then.ri[k] * then.ri[k];
        }
        edges[q] = from;
        begun[q] = has >= RISE * had ? 1 : 0;
        if (begun[q]) {
          struck += to - from;
          for (let k = from; k < to && k < half; k++) {
            x += now.lr[k + 1] * now.lr[k] + now.li[k + 1] * now.li[k] + now.rr[k + 1] * now.rr[k] + now.ri[k + 1] * now.ri[k];
            y += now.li[k + 1] * now.lr[k] - now.lr[k + 1] * now.li[k] + now.ri[k + 1] * now.rr[k] - now.rr[k + 1] * now.ri[k];
          }
        }
        from = to;
      }
      edges[count] = half + 1;
      // Something struck (a drum): it lies so far from the piece's middle (pi: at its end), and has to lie that far
      // times the ratio. Where that is outside the piece the next ones have it.
      const off = struck > half * STRUCK ? Math.atan2(-y, -x) : 0;
      const gone = Math.abs(off * ratio) > Math.PI * 0.97;
      const step = off * (ratio - 1), stepC = Math.cos(step), stepS = Math.sin(step);
      for (let q = 0; q < count; q++) {
        const peak = peaks[q], first = edges[q], end = edges[q + 1], moved = begun[q] && off !== 0;
        let c = 1, s = 0;
        if (moved) {
          c = gone ? 0 : Math.cos(step * first); s = gone ? 0 : Math.sin(step * first);
        } else if (!begun[q]) {
          // the turn from what was looked at a hop before to what was laid down a hop before, at the peak, both channels together
          const u = laid.lr[peak] * then.lr[peak] + laid.li[peak] * then.li[peak] + laid.rr[peak] * then.rr[peak] + laid.ri[peak] * then.ri[peak];
          const v = laid.li[peak] * then.lr[peak] - laid.lr[peak] * then.li[peak] + laid.ri[peak] * then.rr[peak] - laid.rr[peak] * then.ri[peak];
          const size = Math.sqrt(u * u + v * v);
          if (size > 1e-30) { c = u / size; s = v / size; }
        }
        for (let k = first; k < end; k++) {
          if (k > top) { laid.lr[k] = 0; laid.li[k] = 0; laid.rr[k] = 0; laid.ri[k] = 0; continue; }
          const ar = now.lr[k], ai = now.li[k], br = now.rr[k], bi = now.ri[k];
          laid.lr[k] = ar * c - ai * s; laid.li[k] = ar * s + ai * c;
          laid.rr[k] = br * c - bi * s; laid.ri[k] = br * s + bi * c;
          if (moved) { const t = c * stepC - s * stepS; s = c * stepS + s * stepC; c = t; }
        }
      }
    }

    // The piece laid down over those before it, a hop on from the last.
    lay() {
      const { n, hop, re, im, win, laid, stL, stR, stMask } = this;
      const half = n / 2;
      for (let k = 1; k < half; k++) {
        re[k] = laid.lr[k] - laid.ri[k]; im[k] = laid.li[k] + laid.rr[k];
        re[n - k] = laid.lr[k] + laid.ri[k]; im[n - k] = laid.rr[k] - laid.li[k];
      }
      for (const k of [0, half]) { re[k] = laid.lr[k]; im[k] = laid.rr[k]; }      // the lowest and the highest have no phase
      this.fft(im, re);
      const from = this.piece * hop - half, gain = 1 / (1.5 * n);      // four windows over each other, each squared, add up to one and a half
      for (let i = 0; i < n; i++) {
        const j = (from + i) & stMask, w = win[i] * gain;
        if (i < n - hop) { stL[j] += re[i] * w; stR[j] += im[i] * w; } else { stL[j] = re[i] * w; stR[j] = im[i] * w; }
      }
    }

    process(l, r, outL, outR, n) {
      const { inL, inR, inMask, stL, stR, stMask, hop, table } = this;
      let loud = false;
      for (let i = 0; i < n; i++) {
        const a = l ? l[i] : 0, b = r ? r[i] : a;
        const j = (this.frame + i) & inMask;
        inL[j] = a; inR[j] = b;
        if (a || b) loud = true;
      }
      // nothing has come in for so long that nothing is on its way: no work until something does
      this.quiet = loud ? 0 : this.quiet + n;
      if (this.quiet > this.delay + 2 * this.n) {
        outL.fill(0, 0, n); outR.fill(0, 0, n);
        this.idle = true;
        this.frame += n;
        return;
      }
      if (this.idle) this.wake();
      this.frame += n;
      this.step();
      for (let i = 0; i < n; i++) {
        const t = this.frame - n + i - this.delay;
        if (t < this.at[this.read & 63]) { outL[i] = 0; outR[i] = 0; continue; }
        while (this.read + 1 > this.piece || t >= this.at[(this.read + 1) & 63]) {
          if (this.read + 1 > this.piece) { if (!this.step()) break; } else this.read++;
        }
        while (this.piece <= this.read + 3 && this.step()) { /* the pieces this sample is under */ }
        const a = this.at[this.read & 63], b = this.at[(this.read + 1) & 63];
        const x = this.read * hop + (t - a) * hop / (b - a);
        const whole = Math.floor(x), part = (x - whole) * PHASES, p = Math.floor(part), f = part - p;
        const w = p * 2 * REACH, v = w + 2 * REACH;
        let sl = 0, sr = 0;
        for (let k = 0; k < 2 * REACH; k++) {
          const j = (whole - (REACH - 1) + k) & stMask, g = table[w + k] + f * (table[v + k] - table[w + k]);
          sl += stL[j] * g; sr += stR[j] * g;
        }
        outL[i] = sl; outR[i] = sr;
      }
    }

    // Sound again after a long silence: the pieces go on from here, with nothing in the ones before.
    wake() {
      const s = this.laid;
      s.lr.fill(0); s.li.fill(0); s.rr.fill(0); s.ri.fill(0);
      this.stL.fill(0); this.stR.fill(0);
      this.piece = 0; this.stage = 0; this.read = 0;
      this.at[0] = this.frame - this.n / 2;
      this.idle = false;
    }
  }

  return { Shifter, fourier, LEAST, MOST };
})();

if (typeof registerProcessor === 'function') {
  registerProcessor('ka-shift', class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.shifter = new KA_SHIFT.Shifter(sampleRate);
      this.began = currentFrame;
      this.port.postMessage({ delay: this.shifter.delay });
      this.port.onmessage = (e) => {
        const m = e.data || {};
        if (m.flush) { this.shifter.flush(); this.began = currentFrame; }
        if (m.ratio) this.shifter.set(m.ratio, m.at ? m.at - this.began : 0);
      };
    }
    process(inputs, outputs) {
      const i = inputs[0], o = outputs[0];
      this.shifter.process(i[0], i[1], o[0], o[1] || o[0], o[0].length);
      return true;
    }
  });
}
if (typeof module !== 'undefined') module.exports = KA_SHIFT;

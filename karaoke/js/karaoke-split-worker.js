/* ==========================================================================
   KARAOKE - the singer told from the music (karaoke-split-worker.js)

   A worker: it is handed a song as sound (two channels at 44.1 kHz) and
   answers with the singer's voice alone, as nearly as a trained model can
   tell it from the rest. Nothing of the song leaves this browser: the model
   comes here, and the song goes nowhere.

   The model is Spleeter's (Deezer Research; Hennequin, Khlif, Voituret and
   Moussallam, "Spleeter: a fast and efficient music source separation tool
   with pre-trained models", Journal of Open Source Software 5(50), 2154,
   2020; code and trained models under the MIT license), its two networks
   for voice and for accompaniment as exported to ONNX by the sherpa-onnx
   project, run by ONNX Runtime Web (Microsoft, MIT license) in WebAssembly.
   The page names each file to fetch with the SHA-256 it must have; a file
   with another is not used.

   How a song is taken apart, as Spleeter does it: the sound is cut into
   frames of 4096 samples, a quarter of a frame apart, and each frame is
   turned into its frequencies. A network looks at 512 frames at a time (12
   seconds), at the 1024 lowest frequencies (up to 11 kHz), and says how
   strong the voice is in each; a second network says the same of everything
   else. The share of the voice in each frequency of each frame is then
   v^2 / (v^2 + a^2), the sound's own frequencies are multiplied by it, and
   the frames are turned back into sound and added up.

   in    {type: 'split', files, left, right, high}
           files: {ort: {url, sha256}, wasm: {...}, vocals: {...}, accompaniment: {...}}
           left, right: Float32Array, 44.1 kHz
           high: what to do above 11 kHz, where the model does not look:
                 'band' (the voice's share there is its share between 7 and 11 kHz,
                 the default) or 'none' (no voice there)
   out   {type: 'fetch', loaded, total}       the model on its way here
         {type: 'ready', cached}              the model is in, and checked
         {type: 'progress', done, of}         parts of the song done
         {type: 'done', left, right, secs}    the voice: Int16Array, 44.1 kHz
         {type: 'error', kind, message}       kind: 'fetch' | 'changed' | 'engine' | 'memory'
   ========================================================================== */

const N = 4096;          // a frame, in samples
const HOP = 1024;        // from one frame to the next
const BINS = 1024;       // the frequencies the model looks at, of a frame's 2049
const HALF = N / 2 + 1;
const T = 512;           // the frames the model looks at at a time
const CACHE = 'karaoke-split-1';

// ── A fast Fourier transform of N points, in place ───────────────────────
const fft = (() => {
  const rev = new Uint16Array(N);
  const bits = Math.log2(N);
  for (let i = 0; i < N; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  const cos = new Float64Array(N / 2), sin = new Float64Array(N / 2);
  for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / N); sin[i] = Math.sin(2 * Math.PI * i / N); }
  // sign -1: forward; +1: back (not divided by N)
  return function run(re, im, sign) {
    for (let i = 0; i < N; i++) {
      const j = rev[i];
      if (j > i) { let x = re[i]; re[i] = re[j]; re[j] = x; x = im[i]; im[i] = im[j]; im[j] = x; }
    }
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, step = N / size;
      for (let i = 0; i < N; i += size) {
        for (let j = i, k = 0; j < i + half; j++, k += step) {
          const wr = cos[k], wi = sign * sin[k];
          const xr = re[j + half] * wr - im[j + half] * wi;
          const xi = re[j + half] * wi + im[j + half] * wr;
          re[j + half] = re[j] - xr; im[j + half] = im[j] - xi;
          re[j] += xr; im[j] += xi;
        }
      }
    }
  };
})();

const WINDOW = (() => {
  const w = new Float64Array(N);
  for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  return w;
})();
const OVERLAP = 1.5;     // what the squared windows of the frames over any one sample add up to

// ── The files: fetched once, kept, and checked each time ─────────────────
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

class Fail extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

async function checked(buf, file) {
  if (!self.crypto || !crypto.subtle) throw new Fail('engine', 'this page cannot check a file here (no secure context)');
  return hex(await crypto.subtle.digest('SHA-256', buf)) === file.sha256;
}

// One file, from what is kept here or from the network, with the bytes it must have.
async function getFile(file, told) {
  let cache = null;
  try { cache = self.caches ? await caches.open(CACHE) : null; } catch (e) { cache = null; }
  if (cache) {
    try {
      const hit = await cache.match(file.url);
      if (hit) {
        const buf = await hit.arrayBuffer();
        if (await checked(buf, file)) { told(buf.byteLength, true); return buf; }
        await cache.delete(file.url);
      }
    } catch (e) { /* nothing kept that can be read: it is fetched */ }
  }
  let r;
  try { r = await fetch(file.url, { credentials: 'omit', cache: 'no-store' }); } catch (e) { throw new Fail('fetch', String(e && e.message || e)); }
  if (!r.ok) throw new Fail('fetch', 'HTTP ' + r.status);
  const parts = [];
  let got = 0;
  if (r.body && r.body.getReader) {
    const reader = r.body.getReader();
    for (;;) {
      let step;
      try { step = await reader.read(); } catch (e) { throw new Fail('fetch', String(e && e.message || e)); }
      if (step.done) break;
      parts.push(step.value);
      got += step.value.byteLength;
      told(got, false);
    }
  } else {
    const all = new Uint8Array(await r.arrayBuffer());
    parts.push(all);
    got = all.byteLength;
    told(got, false);
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  if (!(await checked(out.buffer, file))) throw new Fail('changed', file.url);
  if (cache) {
    try { await cache.put(file.url, new Response(out.buffer.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } })); } catch (e) { /* no room: fetched again next time */ }
  }
  return out.buffer;
}

let engine = null;       // {ort, vocals, accompaniment}, once made

async function ready(files) {
  if (engine) return engine;
  const order = ['ort', 'wasm', 'vocals', 'accompaniment'];
  const total = order.reduce((n, k) => n + files[k].size, 0);
  const have = {};
  let cached = true;
  const got = {};
  for (const k of order) {
    got[k] = await getFile(files[k], (n, kept) => {
      have[k] = n;
      if (!kept) cached = false;
      postMessage({ type: 'fetch', loaded: order.reduce((s, x) => s + (have[x] || 0), 0), total });
    });
  }
  let ort;
  const url = URL.createObjectURL(new Blob([got.ort], { type: 'text/javascript' }));
  try { ort = await import(url); } catch (e) { throw new Fail('engine', String(e && e.message || e)); } finally { URL.revokeObjectURL(url); }
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmBinary = got.wasm;
  const make = (buf) => ort.InferenceSession.create(new Uint8Array(buf), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  let vocals, accompaniment;
  try {
    vocals = await make(got.vocals);
    accompaniment = await make(got.accompaniment);
  } catch (e) { throw new Fail('engine', String(e && e.message || e)); }
  engine = { ort, vocals, accompaniment };
  postMessage({ type: 'ready', cached });
  return engine;
}

// ── The song, taken apart ────────────────────────────────────────────────
async function split(eng, left, right, high) {
  const L = left.length;
  const chans = [left, right];
  // frames begin a frame's length before the sound does, so that every sample has its four frames
  const need = Math.ceil((L + N) / HOP) + 3;
  const chunks = Math.ceil(need / T);
  const out = [new Float32Array(L), new Float32Array(L)];
  const re = new Float64Array(N), im = new Float64Array(N);
  const keepRe = new Float32Array(2 * T * HALF), keepIm = new Float32Array(2 * T * HALF);
  const mag = new Float32Array(2 * T * BINS);
  const lo = Math.round(BINS * 0.65);       // the top third of what the model sees: 7 to 11 kHz
  postMessage({ type: 'progress', done: 0, of: chunks });

  for (let k = 0; k < chunks; k++) {
    // 1. the frames' frequencies
    for (let c = 0; c < 2; c++) {
      const x = chans[c];
      for (let f = 0; f < T; f++) {
        const start = (k * T + f) * HOP - N;
        const base = (c * T + f) * HALF, mbase = (c * T + f) * BINS;
        if (start + N <= 0 || start >= L) {
          keepRe.fill(0, base, base + HALF); keepIm.fill(0, base, base + HALF); mag.fill(0, mbase, mbase + BINS);
          continue;
        }
        for (let i = 0; i < N; i++) {
          const s = start + i;
          re[i] = s >= 0 && s < L ? x[s] * WINDOW[i] : 0;
          im[i] = 0;
        }
        fft(re, im, -1);
        for (let b = 0; b < HALF; b++) { keepRe[base + b] = re[b]; keepIm[base + b] = im[b]; }
        for (let b = 0; b < BINS; b++) mag[mbase + b] = Math.hypot(re[b], im[b]);
      }
    }
    // 2. what the two networks make of them
    let v, a;
    try {
      const feed = () => ({ [eng.vocals.inputNames[0]]: new eng.ort.Tensor('float32', mag, [2, 1, T, BINS]) });
      v = (await eng.vocals.run(feed()))[eng.vocals.outputNames[0]].data;
      a = (await eng.accompaniment.run(feed()))[eng.accompaniment.outputNames[0]].data;
    } catch (e) {
      throw new Fail(/memory|alloc|OOM/i.test(String(e && e.message)) ? 'memory' : 'engine', String(e && e.message || e));
    }
    // 3. the voice's share of each frequency, and the frames back into sound
    for (let c = 0; c < 2; c++) {
      const y = out[c];
      for (let f = 0; f < T; f++) {
        const start = (k * T + f) * HOP - N;
        if (start + N <= 0 || start >= L) continue;
        const base = (c * T + f) * HALF, mbase = (c * T + f) * BINS;
        let top = 0, topAll = 0;
        for (let b = 0; b < BINS; b++) {
          const vv = v[mbase + b] * v[mbase + b], aa = a[mbase + b] * a[mbase + b];
          const m = (vv + 5e-11) / (vv + aa + 1e-10);
          re[b] = m * keepRe[base + b];
          im[b] = m * keepIm[base + b];
          if (b >= lo) { const e = mag[mbase + b] * mag[mbase + b]; top += m * e; topAll += e; }
        }
        // above what the model sees: none of it the voice's, or as much as just below
        const share = high === 'none' || topAll <= 0 ? 0 : top / topAll;
        for (let b = BINS; b < HALF; b++) { re[b] = share * keepRe[base + b]; im[b] = share * keepIm[base + b]; }
        for (let b = 1; b < N / 2; b++) { re[N - b] = re[b]; im[N - b] = -im[b]; }
        fft(re, im, 1);
        const from = Math.max(0, -start), to = Math.min(N, L - start);
        for (let i = from; i < to; i++) y[start + i] += re[i] * WINDOW[i] / (N * OVERLAP);
      }
    }
    postMessage({ type: 'progress', done: k + 1, of: chunks });
  }
  return out;
}

function toInt16(x) {
  const y = new Int16Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const s = Math.round(x[i] * 32767);
    y[i] = s > 32767 ? 32767 : s < -32768 ? -32768 : s;
  }
  return y;
}

self.onmessage = async (e) => {
  const m = e.data || {};
  if (m.type !== 'split') return;
  try {
    const began = performance.now();
    const eng = await ready(m.files);
    const loaded = performance.now();
    const voice = await split(eng, m.left, m.right, m.high === 'none' ? 'none' : 'band');
    const left = toInt16(voice[0]), right = toInt16(voice[1]);
    postMessage({ type: 'done', left, right, secs: (performance.now() - loaded) / 1000, loadSecs: (loaded - began) / 1000 }, [left.buffer, right.buffer]);
  } catch (err) {
    postMessage({ type: 'error', kind: err && err.kind ? err.kind : 'engine', message: String(err && err.message || err) });
  }
};

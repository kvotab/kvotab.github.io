/* ==========================================================================
   KARAOKE - the singer told from the music (karaoke-split-worker.js)

   A worker: it is handed a song as sound (two channels at 44.1 kHz) and
   answers with the singer's voice alone, as nearly as a trained model can
   tell it from the rest. Nothing of the song leaves this browser: the model
   comes here, and the song goes nowhere. The page names each file to fetch
   with the SHA-256 it must have; a file with another is not used.

   There are two models, and the page says which.

   Spleeter's (Deezer Research; Hennequin, Khlif, Voituret and Moussallam,
   "Spleeter: a fast and efficient music source separation tool with
   pre-trained models", Journal of Open Source Software 5(50), 2154, 2020;
   code and trained models under the MIT license), its two networks for
   voice and for accompaniment as exported to ONNX by the sherpa-onnx
   project, run by ONNX Runtime Web (Microsoft, MIT license) in WebAssembly.
   How a song is taken apart, as Spleeter does it: the sound is cut into
   frames of 4096 samples, a quarter of a frame apart, and each frame is
   turned into its frequencies. A network looks at 512 frames at a time (12
   seconds), at the 1024 lowest frequencies (up to 11 kHz), and says how
   strong the voice is in each; a second network says the same of everything
   else. The share of the voice in each frequency of each frame is then
   v^2 / (v^2 + a^2), the sound's own frequencies are multiplied by it, and
   the frames are turned back into sound and added up.

   Demucs's (Meta; Rouard, Massa and Defossez, "Hybrid Transformers for
   Music Source Separation", ICASSP 2023; the code under the MIT license; of
   the trained model its author writes that its license is not clear, some
   of the music it learnt from having been for research only), the model
   htdemucs as exported to ONNX at huggingface.co/Ghilda/htdemucs-onnx, run
   by ONNX Runtime Web on the graphics processor (WebGPU) where the browser
   has one for it, and in WebAssembly, many times slower, where it has not.
   How a song is taken apart, as Demucs does it: the song is made as loud as
   the model expects and cut into pieces of 7.8 seconds, each beginning three
   quarters of a piece after the one before. The model is given a piece both
   as sound and as the frequencies of its frames (the same frames as above),
   and answers twice for each of drums, bass, the rest and the voice: as
   frequencies, which are turned back into sound here, and as sound. The two
   are added, and where pieces overlap the one nearer its own middle counts
   for more. Only the voice is kept.

   in    {type: 'split', model, files, left, right, high, engine}
           model: 'spleeter' (the default) or 'demucs'
           files: Spleeter {ort: {url, sha256, size}, wasm, vocals, accompaniment}
                  Demucs   {ort, wasm, model}
           left, right: Float32Array, 44.1 kHz
           high: Spleeter only: what to do above 11 kHz, where its model does
                 not look: 'band' (the voice's share there is its share
                 between 7 and 11 kHz, the default) or 'none' (no voice there)
           engine: Demucs only, for a test: 'webgpu' or 'wasm' and no other
           wait: Demucs only, for a test: how long the graphics processor is
                 waited for, in milliseconds
   out   {type: 'fetch', loaded, total}       the model on its way here
         {type: 'ready', cached, engine}      the model is in, and checked; engine: 'wasm' | 'webgpu'
         {type: 'progress', done, of}         parts of the song done
         {type: 'done', left, right, secs, loadSecs, engine}    the voice: Int16Array, 44.1 kHz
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
  parts.length = 0;
  if (!(await checked(out.buffer, file))) throw new Fail('changed', file.url);
  if (cache) {
    // a Response takes its own copy of the bytes it is made from
    try { await cache.put(file.url, new Response(out, { headers: { 'Content-Type': 'application/octet-stream' } })); } catch (e) { /* no room: fetched again next time */ }
  }
  return out.buffer;
}

// The files named, one after the other, the page told how far they have come.
async function getFiles(files, order) {
  const total = order.reduce((n, k) => n + files[k].size, 0);
  const have = {}, got = {};
  let cached = true;
  for (const k of order) {
    got[k] = await getFile(files[k], (n, kept) => {
      have[k] = n;
      if (!kept) cached = false;
      postMessage({ type: 'fetch', loaded: order.reduce((s, x) => s + (have[x] || 0), 0), total });
    });
  }
  return { got, cached };
}

// ONNX Runtime, from the bytes fetched: one thread, since a page on a host that
// sends no headers for more (as this site's does not) can have no other.
async function runtime(code, wasm) {
  let ort;
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  try { ort = await import(url); } catch (e) { throw new Fail('engine', String(e && e.message || e)); } finally { URL.revokeObjectURL(url); }
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmBinary = wasm;
  return ort;
}

const said = (e) => String(e && e.message || e);
const short = (e) => /memory|alloc|OOM/i.test(said(e));

// What is promised, or a failure of the kind 'slow' when it has not come in time.
const within = (promise, ms) => new Promise((yes, no) => {
  const timer = setTimeout(() => no(new Fail('slow', 'no answer in ' + Math.round(ms / 1000) + ' s')), ms);
  Promise.resolve(promise).then((v) => { clearTimeout(timer); yes(v); }, (e) => { clearTimeout(timer); no(e); });
});

// ── Spleeter ─────────────────────────────────────────────────────────────
let engine = null;       // {ort, vocals, accompaniment}, once made

async function ready(files) {
  if (engine) return engine;
  const { got, cached } = await getFiles(files, ['ort', 'wasm', 'vocals', 'accompaniment']);
  const ort = await runtime(got.ort, got.wasm);
  const make = (buf) => ort.InferenceSession.create(new Uint8Array(buf), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  let vocals, accompaniment;
  try {
    vocals = await make(got.vocals);
    accompaniment = await make(got.accompaniment);
  } catch (e) { throw new Fail('engine', said(e)); }
  engine = { ort, vocals, accompaniment };
  postMessage({ type: 'ready', cached, engine: 'wasm' });
  return engine;
}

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
      throw new Fail(short(e) ? 'memory' : 'engine', said(e));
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

// ── Demucs ───────────────────────────────────────────────────────────────
const PIECE = 343980;                    // what the model takes at a time: 7.8 s
const STEP = Math.floor(0.75 * PIECE);   // from one piece to the next
const FRAMES = Math.ceil(PIECE / HOP);   // 336: the frames of a piece
const LOW = N / 2;                       // 2048: the frequencies the model is given (the topmost of the 2049 is left out)
const LEAD = HOP / 2 * 3;                // the first frame begins this far before its piece
const SCALE = Math.sqrt(N);              // the frames' frequencies are divided by this, as the model learnt them
const VOICE = 3;                         // of drums, bass, the rest and the voice

const WAIT = 90000;      // how long a graphics processor is waited for: to take the model in, and for its first piece

let demucs = null;       // {ort, session, kind, ...}, once made

// Is there a graphics processor that a page may use, and does it hand out a device?
async function gpu() {
  try {
    if (!self.navigator || !navigator.gpu) return false;
    const adapter = await within(navigator.gpu.requestAdapter(), 10000);
    if (!adapter) return false;
    // one that is the processor itself playing a graphics processor would be slower than WebAssembly
    if (adapter.isFallbackAdapter || (adapter.info && adapter.info.isFallbackAdapter)) return false;
    const device = await within(adapter.requestDevice(), 10000);
    if (!device) return false;
    try { device.destroy(); } catch (e) { /* it was there, which is what was asked */ }
    return true;
  } catch (e) { return false; }
}

async function readyDemucs(files, only, wait) {
  if (demucs) return demucs;
  const { got, cached } = await getFiles(files, ['ort', 'wasm', 'model']);
  const eng = { ort: null, session: null, kind: '', only: !!only, wait, code: got.ort, wasm: got.wasm, bytes: new Uint8Array(got.model) };
  got.model = null;
  // The model on the graphics processor, or else in WebAssembly. Each try has a runtime
  // of its own: one that a graphics processor has failed in, or that still waits for
  // one, makes no model after it (it was seen to wait for ever).
  eng.make = async (kind) => {
    if (eng.session) { try { await within(eng.session.release(), 5000); } catch (e) { /* gone already, or it will not go */ } }
    eng.session = null;
    eng.ort = await runtime(eng.code, eng.wasm);
    try {
      const making = eng.ort.InferenceSession.create(eng.bytes, { executionProviders: [kind], graphOptimizationLevel: 'all' });
      eng.session = await (kind === 'webgpu' ? within(making, eng.wait) : making);
    } catch (e) { throw new Fail(short(e) ? 'memory' : 'engine', said(e)); }
    eng.kind = kind;
    postMessage({ type: 'ready', cached, engine: kind });
  };
  const first = only || (await gpu() ? 'webgpu' : 'wasm');
  try { await eng.make(first); } catch (e) {
    if (only || first === 'wasm') throw e;
    await eng.make('wasm');
  }
  demucs = eng;
  return eng;
}

async function splitDemucs(eng, left, right) {
  const L = left.length;
  const chans = [left, right];
  // the song as loud as the model expects: less the mean of its two channels' middle, over that middle's spread
  let sum = 0;
  for (let i = 0; i < L; i++) sum += (left[i] + right[i]) / 2;
  const mean = L ? sum / L : 0;
  let sq = 0;
  for (let i = 0; i < L; i++) { const d = (left[i] + right[i]) / 2 - mean; sq += d * d; }
  const spread = Math.sqrt(L > 1 ? sq / (L - 1) : 0) + 1e-8;

  const pieces = Math.max(1, Math.ceil(L / STEP));
  const out = [new Float32Array(L), new Float32Array(L)];
  const weight = new Float32Array(L);
  const sound = new Float32Array(2 * PIECE);
  const spec = new Float32Array(4 * LOW * FRAMES);
  const back = new Float32Array(PIECE);
  const re = new Float64Array(N), im = new Float64Array(N);
  const plane = LOW * FRAMES;
  postMessage({ type: 'progress', done: 0, of: pieces });

  const ask = async () => {
    const res = await eng.session.run({
      mix: new eng.ort.Tensor('float32', sound, [1, 2, PIECE]),
      mag: new eng.ort.Tensor('float32', spec, [1, 4, LOW, FRAMES]),
    });
    const freq = res.freq.location && res.freq.location !== 'cpu' ? await res.freq.getData(true) : res.freq.data;
    const time = res.time.location && res.time.location !== 'cpu' ? await res.time.getData(true) : res.time.data;
    if (!freq || !time || freq.length !== 16 * plane || time.length !== 8 * PIECE) throw new Error('the model answered with something else than asked for');
    // numbers that are none (a graphics processor that cannot do this) are no answer
    for (let i = VOICE * 2 * PIECE, end = i + 2 * PIECE; i < end; i += 997) if (!Number.isFinite(time[i])) throw new Error('the model answered with numbers that are none');
    for (let i = VOICE * 4 * plane, end = i + 4 * plane; i < end; i += 997) if (!Number.isFinite(freq[i])) throw new Error('the model answered with numbers that are none');
    return { freq, time };
  };

  for (let k = 0; k < pieces; k++) {
    // 1. the piece: as long as the model takes them; a last one that is shorter has what
    //    comes before it in the song around it, and nothing where the song is not
    const offset = k * STEP;
    const len = Math.min(PIECE, L - offset);
    const trim = (PIECE - len) >> 1;
    const start = offset - trim;
    for (let c = 0; c < 2; c++) {
      const x = chans[c], base = c * PIECE;
      for (let i = 0; i < PIECE; i++) {
        const s = start + i;
        sound[base + i] = s >= 0 && s < L ? (x[s] - mean) / spread : 0;
      }
    }
    // 2. its frames' frequencies; past either end the piece is mirrored
    for (let c = 0; c < 2; c++) {
      const base = c * PIECE;
      for (let f = 0; f < FRAMES; f++) {
        const at = f * HOP - LEAD;
        for (let i = 0; i < N; i++) {
          let s = at + i;
          if (s < 0) s = -s; else if (s >= PIECE) s = 2 * (PIECE - 1) - s;
          re[i] = sound[base + s] * WINDOW[i];
          im[i] = 0;
        }
        fft(re, im, -1);
        const rb = (2 * c) * plane + f, ib = (2 * c + 1) * plane + f;
        for (let b = 0; b < LOW; b++) { spec[rb + b * FRAMES] = re[b] / SCALE; spec[ib + b * FRAMES] = im[b] / SCALE; }
      }
    }
    // 3. what the model makes of it; a graphics processor that fails at the first piece is given up for WebAssembly
    let got;
    try { got = await (k === 0 && eng.kind === 'webgpu' ? within(ask(), eng.wait) : ask()); } catch (e) {
      if (k > 0 || eng.kind !== 'webgpu' || eng.only || !eng.bytes) throw new Fail(short(e) ? 'memory' : 'engine', said(e));
      await eng.make('wasm');
      try { got = await ask(); } catch (e2) { throw new Fail(short(e2) ? 'memory' : 'engine', said(e2)); }
    }
    // a first piece done: what another try would have needed is let go
    eng.bytes = null; eng.code = null; eng.wasm = null;
    // 4. the voice: the frequencies back into sound, and the sound the model made itself
    const fb = VOICE * 4 * plane, tb = VOICE * 2 * PIECE;
    for (let c = 0; c < 2; c++) {
      back.fill(0);
      const rb = fb + (2 * c) * plane, ib = fb + (2 * c + 1) * plane;
      for (let f = 0; f < FRAMES; f++) {
        for (let b = 0; b < LOW; b++) { re[b] = got.freq[rb + b * FRAMES + f]; im[b] = got.freq[ib + b * FRAMES + f]; }
        re[LOW] = 0; im[LOW] = 0;
        for (let b = 1; b < LOW; b++) { re[N - b] = re[b]; im[N - b] = -im[b]; }
        fft(re, im, 1);
        const at = f * HOP - LEAD;
        const from = Math.max(0, -at), to = Math.min(N, PIECE - at);
        for (let i = from; i < to; i++) back[at + i] += re[i] * WINDOW[i] / (SCALE * OVERLAP);
      }
      const y = out[c], tc = tb + c * PIECE + trim;
      for (let i = 0; i < len; i++) y[offset + i] += Math.min(i + 1, PIECE - i) * (back[trim + i] + got.time[tc + i]);
    }
    for (let i = 0; i < len; i++) weight[offset + i] += Math.min(i + 1, PIECE - i);
    postMessage({ type: 'progress', done: k + 1, of: pieces });
  }
  // as loud as the song was. (Demucs adds the song's mean to every part as well; a voice has none of its own.)
  for (let c = 0; c < 2; c++) {
    const y = out[c];
    for (let i = 0; i < L; i++) y[i] = y[i] / weight[i] * spread;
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
    let voice, loaded, kind = 'wasm';
    if (m.model === 'demucs') {
      const eng = await readyDemucs(m.files, m.engine === 'webgpu' || m.engine === 'wasm' ? m.engine : '', m.wait > 0 ? Number(m.wait) : WAIT);
      loaded = performance.now();
      voice = await splitDemucs(eng, m.left, m.right);
      kind = eng.kind;
    } else {
      const eng = await ready(m.files);
      loaded = performance.now();
      voice = await split(eng, m.left, m.right, m.high === 'none' ? 'none' : 'band');
    }
    const left = toInt16(voice[0]), right = toInt16(voice[1]);
    postMessage({ type: 'done', left, right, secs: (performance.now() - loaded) / 1000, loadSecs: (loaded - began) / 1000, engine: kind }, [left.buffer, right.buffer]);
  } catch (err) {
    postMessage({ type: 'error', kind: err && err.kind ? err.kind : 'engine', message: String(err && err.message || err) });
  }
};

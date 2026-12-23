#!/usr/bin/env node
/*
  dose_coefficients.html: the Retention tab's numbers (retention.js), in Node.

      node dose_coefficients/tests/test-retention.mjs [--verbose]

  What needs no outside data:
    - a curve's value between its times: an exponential comes out as it is, a
      power of the time as it is or nearly, a time of the curve's own its
      value, and the first minutes after the intake are read too
    - the activity of a day's excreta against the integral in closed form,
      from the intake in the first day, its decay counted
    - when a curve comes to a level, and when it is under one for good
    - what a measurement says of the intake and its dose
    - the engine's curves, ten times to a decade as the page has them, read
      between those times, against the same calculation asked for the values
      there (worker.js in Node; about 10 s)

  What compares with the ICRP's own curves needs local/oir.json
  (make-local-fixtures.py --oir): the activity in the whole body and in 24
  hours' urine and faeces after an injection of twelve nuclides, workers, at
  262 times to 6000 days. Without it that part is skipped.

  Exit status is 0 when every check passes.
*/
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const JS = path.resolve(HERE, '../js');
const VERBOSE = process.argv.includes('--verbose');
const { valueAt, sampleAt, whenReached, whenBelow, fromMeasurement } = await import(path.join(JS, 'retention.js'));

let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok && !VERBOSE || !detail ? '' : `: ${detail}`}`);
  if (!ok) failures.push(label);
}
const off = (a, b) => (a === b ? 0 : Math.abs(a / b - 1));
const worst = (list) => list.reduce((w, [d, at]) => (d > w[0] || Number.isNaN(d) ? [d, at] : w), [0, null]);

/* ---- curves whose values are known ---------------------------------------------- */
const decade = (from, to, n) => { const out = []; for (let k = 0; ; k++) { const t = 10 ** (from + k / n); if (t > to * (1 + 1e-12)) break; out.push(t); } return out; };
const ts = decade(-3, 20000, 10);
const between = decade(-3, 19900, 37).slice(1);
{
  const law = (f) => worst(between.map((t) => [off(valueAt(ts, ts.map(f), t), f(t)), t]));
  const power = law((t) => 0.3 * t ** 0.7), falling = law((t) => 2 * t ** -1.4), exponential = law((t) => Math.exp(-0.01 * t)), both = law((t) => t ** 0.5 * Math.exp(-0.003 * t));
  check('a power of the time that rises is read exactly between a curve’s times, one that falls within 0.02 %', power[0] < 1e-12 && falling[0] < 2e-4, `${power} ${falling}`);
  check('an exponential too, however steep it is between two of them', exponential[0] < 1e-10, String(exponential));
  check('and the two times one another, within 0.01 %', both[0] < 1e-4, String(both));
  // Two exponentials, the second a thousandth of the first: where the curve turns from the one to the other it is read worst.
  const turns = law((t) => Math.exp(-0.0063 * t) + 1e-3 * Math.exp(-0.0005 * t));
  check('where one exponential gives way to another a thousandth of it, within 3 %', turns[0] < 0.03 && turns[0] > 1e-3, String(turns));
  const ys = ts.map((t) => Math.exp(-0.02 * t));
  check('at a time of the curve’s own its value is the curve’s, to the last bit', ts.every((t, i) => valueAt(ts, ys, t) === ys[i]));
  check('before the first time and after the last it is what it is there, and there is none before the intake', valueAt(ts, ys, 0) === ys[0] && valueAt(ts, ys, 1e-9) === ys[0] && valueAt(ts, ys, 1e9) === ys[ys.length - 1] && Number.isNaN(valueAt(ts, ys, -1)) && Number.isNaN(valueAt([], [], 1)));
  // The engine's curves have the intake itself as their first time.
  const from0 = [0, ...ts], fromOne = [1, ...ys], fromNought = [0, ...ts.map((t) => 1e-6 * t)];
  const early = [1e-5, 4e-4, 0.001, 0.0011, 0.0012, 0.0015, 0.002];
  check('a curve that begins at the intake is read from the intake on', early.every((t) => off(valueAt(from0, fromOne, t), Math.exp(-0.02 * t)) < 1e-9 && off(valueAt(from0, fromNought, t), 1e-6 * t) < 1e-9)
    && valueAt(from0, fromOne, 0) === 1 && valueAt(from0, fromNought, 0) === 0, early.map((t) => `${valueAt(from0, fromOne, t)} ${valueAt(from0, fromNought, t)}`).join('; '));
  // A curve that begins with noughts: straight there, and never under nought.
  const late = ts.map((t, i) => (i < 20 ? 0 : t));
  const inside = decade(Math.log10(ts[16]), ts[22], 90).map((t) => valueAt(ts, late, t));
  check('where a curve is nought nearby it is read in a straight line, never less than nought', inside.every((y) => y >= 0) && valueAt(ts, late, (ts[19] + ts[20]) / 2) === late[20] * ((ts[19] + ts[20]) / 2 - ts[19]) / (ts[20] - ts[19]));
}

/* ---- a day's excreta ------------------------------------------------------------- */
{
  const one = ts.map(() => 1);
  check('at a constant rate a day holds a day’s worth', [1, 2.3, 40, 15000].every((t) => off(sampleAt(ts, one, t), 1) < 1e-12));
  check('and in the first day what has come since the intake', [0.1, 0.25, 0.9].every((t) => off(sampleAt(ts, one, t), t) < 1e-12) && sampleAt(ts, one, 0) === 0 && sampleAt(ts, one, -1) === 0);
  const l = Math.log(2) / 0.25; // a half-life of six hours
  check('what decays in the bottle is gone at the end of the collection', off(sampleAt(ts, one, 5, l), (1 - Math.exp(-l)) / l) < 1e-7, String(off(sampleAt(ts, one, 5, l), (1 - Math.exp(-l)) / l)));
  // A rate that falls with the half-life in the body and the decay: R0 exp(-(b + l) t) in Bq/d; collected, exp(-l t) R0 (exp(-b (t-1)) - exp(-b t)) / b.
  const b = 0.05, rate = ts.map((t) => 0.7 * Math.exp(-(b + l) * t));
  const exact = (t) => 0.7 * Math.exp(-l * t) * (Math.exp(-b * Math.max(0, t - 1)) - Math.exp(-b * t)) / b;
  const w = worst([0.5, 1, 1.5, 3, 7, 20].map((t) => [off(sampleAt(ts, rate, t, l), exact(t)), t]));
  check('a rate that falls, with its decay, comes to the integral in closed form', w[0] < 1e-5, String(w));
  check('a collection of another length is of that length', off(sampleAt(ts, one, 10, 0, 3), 3) < 1e-12);
}

/* ---- when -------------------------------------------------------------------------- */
{
  const rises = ts.map((t) => 1 - Math.exp(-0.01 * t)), falls = ts.map((t) => Math.exp(-0.01 * t));
  const half = Math.log(2) / 0.01;
  check('a curve that rises comes to a level when it does', off(whenReached(ts, rises, 0.5), half) < 2e-4 && off(whenReached(ts, rises, 0.9), Math.log(10) / 0.01) < 2e-3, `${whenReached(ts, rises, 0.5)} for ${half}`);
  check('one that is there from the start, at the start; one that never comes there, never', whenReached(ts, ts.map(() => 2), 1) === ts[0] && whenReached(ts, rises, 1.5) === null);
  check('a curve that falls is under a level from when it passes it', off(whenBelow(ts, falls, 0.5), half) < 1e-9 && off(whenBelow(ts, falls, 0.1), Math.log(10) / 0.01) < 1e-9);
  const twice = ts.map((t) => (t < 1 ? 0.1 : t < 10 ? 1 : 0.01));
  const under = whenBelow(ts, twice, 0.5);
  check('for good: not where it first is under it and comes back', under > ts.filter((t) => t < 9.9).pop() && under <= 10, String(under));
  check('one that is above it at the end is never under it; one that never was above it always', whenBelow(ts, rises, 0.5) === null && whenBelow(ts, falls, 5) === ts[0]);
}

/* ---- a measurement ------------------------------------------------------------------- */
check('an activity measured tells of the intake that would have left it, and of its dose',
  JSON.stringify(fromMeasurement(500, 0.25, 1.3e-8)) === JSON.stringify({ intake: 2000, dose: 2000 * 1.3e-8 }));
check('of nothing measured the intake is nothing; where nothing would be left there is no answer',
  fromMeasurement(0, 0.25, 1e-8).intake === 0 && fromMeasurement(500, 0, 1e-8) === null && fromMeasurement(NaN, 0.25, 1e-8) === null && fromMeasurement(-1, 0.25, 1e-8) === null);

/* ---- the engine's curves --------------------------------------------------------------- */
// The worker fetches its data by URL: from the files here.
const realFetch = globalThis.fetch;
globalThis.fetch = async (u) => {
  const s = String(u);
  if (!s.startsWith('file:')) return realFetch(u);
  const p = fileURLToPath(s);
  return fs.existsSync(p) ? new Response(fs.readFileSync(p)) : new Response(null, { status: 404 });
};
const pending = new Map();
let nextId = 1;
globalThis.self = {
  postMessage: (m) => {
    const p = pending.get(m.id);
    if (!p || m.type === 'progress') return;
    pending.delete(m.id);
    if (m.type === 'result') p.resolve(m.result); else p.reject(new Error(m.message));
  },
};
await import(pathToFileURL(path.join(JS, 'worker.js')).href);
const ask = (msg) => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, { resolve, reject }); self.onmessage({ data: { id, ...msg } }); });
/* The page's output times: ten to a decade from a thousandth of a day, to six figures (ui-settings.js). */
const outputs = (n) => decade(-3, 18250 * (1 - 1e-9), n).map((t) => Number(t.toPrecision(6)));
const catalogs = { 60: await ask({ type: 'catalog', system: '60' }), 103: await ask({ type: 'catalog', system: '103' }) };
async function curves(system, nuclide, route, times, { pick = (f) => f[0], age = 7300, rtol = 1e-6 } = {}) {
  const entry = catalogs[system].nuclides.find((n) => n.name === nuclide), form = pick(entry[route]);
  const [o] = await ask({ type: 'run', system, spec: { nuclide, route, ...form.spec, ...(form.aerosol ? { amad: 1 } : {}), cutoff: 1e-4 }, ages: [age], rtol, outputs: times });
  return { o, s: o.series, lambda: Math.log(2) / entry.T };
}
{
  const LEVEL = 1e-9; // of the intake: under it only the solver's rounding is left in time
  for (const [system, nuclide, route, opts] of [['103', 'Cs-137', 'ingestion', {}], ['103', 'I-131', 'ingestion', { age: 365 }], ['103', 'Pu-239', 'inhalation', {}], ['60', 'Co-60', 'ingestion', { age: 1825 }], ['60', 'Sr-90', 'inhalation', { pick: (f) => f[1] || f[0] }]]) {
    const coarse = await curves(system, nuclide, route, outputs(10), opts), fine = await curves(system, nuclide, route, outputs(40), opts);
    const list = [];
    const compare = (what, a, b) => fine.s.times.forEach((t, i) => { if (t <= coarse.s.times[coarse.s.times.length - 1] && b[i] > LEVEL) list.push([off(valueAt(coarse.s.times, a, t), b[i]), `${what} at ${t} d`]); });
    compare('body', coarse.s.byMember[0], fine.s.byMember[0]);
    compare('urine', coarse.s.urine[0], fine.s.urine[0]);
    compare('faeces', coarse.s.faeces[0], fine.s.faeces[0]);
    const last = fine.s.E[fine.s.E.length - 1];
    fine.s.times.forEach((t, i) => { if (fine.s.E[i] > 1e-6 * last) list.push([Math.abs(valueAt(coarse.s.times, coarse.s.E, t) - fine.s.E[i]) / last, `dose at ${t} d`]); });
    const w = worst(list), sorted = list.map(([d]) => d).sort((a, b) => a - b), at = (q) => sorted[Math.floor(q * (sorted.length - 1))];
    check(`${nuclide} by ${route}, ICRP ${system}: read between the page’s times within 3 %, nine in ten within 0.2 %`, w[0] < 0.03 && at(0.9) < 0.002, `${list.length} values, half within ${(100 * at(0.5)).toFixed(4)} %, nine in ten within ${(100 * at(0.9)).toFixed(3)} %, worst ${(100 * w[0]).toFixed(2)} % (${w[1]})`);
  }
}

/* ---- the ICRP's curves ------------------------------------------------------------------- */
const local = path.join(HERE, 'local/oir.json');
if (!fs.existsSync(local)) console.log('skip  the curves of the OIR Data Viewer: no local/oir.json (make-local-fixtures.py --oir)');
else {
  const { times, nuclides } = JSON.parse(fs.readFileSync(local, 'utf8'));
  const LEFT = 1e-7; // of the injected activity: the viewer’s own numbers end some way under it
  const all = [];
  for (const [name, c] of Object.entries(nuclides)) {
    const { s, lambda } = await curves('103', name, 'injection', outputs(10));
    const mine = { body: (t) => valueAt(s.times, s.byMember[0], t), urine: (t) => sampleAt(s.times, s.urine[0], t, lambda), faeces: (t) => sampleAt(s.times, s.faeces[0], t, lambda) };
    const list = [];
    for (const [what, get] of Object.entries(mine)) c[what].forEach((v, i) => { if (v > LEFT && times[i] > 0) list.push([off(get(times[i]), v), `${what} at ${Number(times[i].toPrecision(4))} d`, what]); });
    const sorted = list.map(([d]) => d).sort((a, b) => a - b), w = worst(list);
    all.push(...list.map(([d, at, what]) => [d, `${name}, ${at}`, what]));
    check(`${name} injected, against the OIR Data Viewer: half of the values within 0.05 %, all within 3 %`, sorted[sorted.length >> 1] < 5e-4 && w[0] < 0.03,
      `${list.length} values, half within ${(100 * sorted[sorted.length >> 1]).toFixed(4)} %, worst ${(100 * w[0]).toFixed(2)} % (${w[1]})`);
  }
  const share = (lim, what) => { const l = all.filter((x) => !what || x[2] === what); return `${(100 * l.filter(([d]) => d <= lim).length / l.length).toFixed(1)} %`; };
  console.log(`      all ${all.length}: within 0.1 % ${share(0.001)}, 0.5 % ${share(0.005)}, 1 % ${share(0.01)}; the body’s ${share(0.001, 'body')} within 0.1 %; worst ${(100 * worst(all)[0]).toFixed(2)} % (${worst(all)[1]})`);
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) { console.log(`failed: ${failures.join('; ')}`); process.exitCode = 1; }

#!/usr/bin/env node
/*
  What the examples say of themselves: the description of each, and what it proposes to try (rtm/scripts/gen-rtm-examples.py, WORDS).

  Every number those words give is worked out here by the page's own engine, from the example's own text, and with the change made that a
  "Write ..." asks for. A claim names the words it stands in, so that neither the words nor the model can be changed by itself.

      node rtm/tests/test-examples.js            all of them
      node rtm/tests/test-examples.js ab grain   only those

  That the models compile and run is rtm/tests/test-model.js's part, and what the page shows of them rtm/tests/test-ui.py's.
*/
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const at = (...p) => path.join(root, ...p);
require(at('resources', 'js', 'ode-core.js'));
global.FacsimileModel = require(at('facsimile', 'js', 'facsimile-model.js'));
const ODE = global.FacsimileODE = require(at('resources', 'js', 'facsimile-solver.js'));
const RtmModel = global.RtmModel = require(at('rtm', 'js', 'rtm-model.js'));
const { RTM_EXAMPLES } = require(at('rtm', 'js', 'rtm-examples.js'));

const only = process.argv.slice(2);
let checks = 0;
const failures = [];
function check(name, ok, detail = '') {
  checks++;
  if (ok !== true) failures.push(name);
  console.log(`${ok === true ? 'ok   ' : 'FAIL '} ${name}${ok === true || !detail ? '' : `: ${detail}`}`);
}
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.abs(b);
const p = (x, d = 4) => (Number.isFinite(x) ? Number(x.toPrecision(d)) : x);

/* ----------------------------------------------------------------------
   The words
   ---------------------------------------------------------------------- */
const page = fs.readFileSync(at('rtm.html'), 'utf8');
const ids = new Set([...page.slice(page.indexOf('id="rtmHelpText"')).matchAll(/ id="(help-[\w-]+)"/g)].map((m) => m[1]));
const lost = RTM_EXAMPLES.filter((e) => !ids.has(e.read)).map((e) => `${e.id} -> ${e.read}`);
check(`each of the ${RTM_EXAMPLES.length} examples names a place in the Help that is there`, !lost.length, lost.join(', '));
const long = RTM_EXAMPLES.filter((e) => e.about.split(/\s+/).length > 85 || e.about.split(/(?<=[.?!])\s+/).some((s) => s.split(/\s+/).length > 35)).map((e) => e.id);
check('  its description is no longer than some 80 words, and no sentence of it than 35', !long.length, long.join(', '));
// What a reader who has not met the subject would have to look up; and what the page's own interface calls otherwise.
const HARD = /\b(limit cycle|lognormal|Monod|Danckwerts|Dirichlet|Ogata|Thiele|mass action|speciat\w+|advect\w+|dispersiv\w+|isotherm|Hermite|Jacobian|stoichiometr\w+)\b/i;
const hard = RTM_EXAMPLES.filter((e) => HARD.test(e.about));
check('  and is without the words of the trade', !hard.length, hard.map((e) => `${e.id}: ${HARD.exec(e.about)[0]}`).join(', '));

/* ----------------------------------------------------------------------
   The runs
   ---------------------------------------------------------------------- */
const of = (id) => RTM_EXAMPLES.find((e) => e.id === id);

/** An example run to its end, with some of its text changed: each change [what stands there, what is to stand]. */
function run(id, changes = [], more = {}) {
  let text = of(id).text;
  for (const [a, b] of changes) {
    if (!text.includes(a)) throw new Error(`the text of ${id} has no "${a}"`);
    text = text.replace(a, b);
  }
  const m = RtmModel.compile(text);
  const r = ODE.runModel(m, { solver: 'ndf', tend: m.settings.TEND, rtol: 1e-6, atol: 1e-20, nonNegative: true, stagnationTol: 0.5, maxSteps: 2e6, maxPoints: 1e9, hmax: m.settings.MAX_STEP || undefined, ...more });
  const n = m.speciesNames.length;
  const made = new Map();
  const y = (k) => { if (!made.has(k)) made.set(k, m.toConcentrations ? m.toConcentrations(r.y[k], r.t[k]) : r.y[k]); return made.get(k); };
  const place = (name, cell) => m.speciesNames.indexOf(name) + cell * (m.stride || 1) * n;
  const between = (t, value) => {
    let k = r.t.findIndex((x) => x >= t);
    if (k < 0) k = r.t.length - 1;
    if (!k) return value(0);
    return value(k - 1) + ((t - r.t[k - 1]) / (r.t[k] - r.t[k - 1])) * (value(k) - value(k - 1));
  };
  const cells = m.grid ? m.grid.centres.length : 1;
  const x = m.grid ? Array.from(m.grid.centres) : [0];
  const one = {
    m, r, cells, x, end: r.t[r.t.length - 1],
    c: (name, t = Infinity, cell = 0) => between(Math.min(t, r.t[r.t.length - 1]), (k) => y(k)[place(name, cell)]),
    series: (name, cell = 0) => Array.from(r.t, (t, k) => y(k)[place(name, cell)]),
    q: (key, t = Infinity, cell = 0) => {
      const which = Int32Array.of(m.quantities.findIndex((a) => a.key === key));
      return between(Math.min(t, r.t[r.t.length - 1]), (k) => m.quantitiesAt(y(k), r.t[k], cell, which, new Float64Array(1))[0]);
    },
    /** When a species first comes up to a value in a cell. */
    when: (name, value, cell = 0) => { const s = one.series(name, cell); const k = s.findIndex((v) => v >= value); return k < 1 ? NaN : r.t[k - 1] + ((value - s[k - 1]) / (s[k] - s[k - 1])) * (r.t[k] - r.t[k - 1]); },
    /** How far along the column a front that falls away from the inlet stands at a value. */
    where: (name, value, t) => { for (let i = 1; i < cells; i++) { const [a, b] = [one.c(name, t, i - 1), one.c(name, t, i)]; if (a >= value && b < value) return x[i - 1] + ((a - value) / (a - b)) * (x[i] - x[i - 1]); } return NaN; },
  };
  return one;
}

/** Fits an example's own numbers to its own measurements, as the Fit tab does. */
let handle = null;
function fitted(id) {
  if (!handle) {
    for (const f of ['rtm-checks', 'rtm-account', 'rtm-problems', 'rtm-column']) if (fs.existsSync(at('rtm', 'js', `${f}.js`))) {
      const mod = require(at('rtm', 'js', `${f}.js`));
      global[{ 'rtm-checks': 'RtmChecks', 'rtm-account': 'RtmAccount', 'rtm-problems': 'RtmProblems', 'rtm-column': 'RtmColumn' }[f]] = mod;
    }
    handle = require(at('rtm', 'js', 'rtm-worker.js')).handleRtmMessage;
  }
  const e = of(id);
  const all = RtmModel.tunables(e.text);
  const wanted = (e.view.fit && e.view.fit.params) || [];
  let answer = null;
  // The constants of the reactions are found in the text; a parameter and an amount at the start go by their names.
  const params = wanted.map((w) => {
    const [kind, name] = [w.what.slice(0, w.what.indexOf(':')), w.what.slice(w.what.indexOf(':') + 1)];
    return { ...(all.find((a) => a.kind === kind && a.name === name) || { kind, name }), start: Number(w.start) };
  });
  handle({ type: 'fit', id: 1, text: e.text, params, solver: { solver: 'ndf', rtol: 1e-6, atol: 1e-20, nonNegative: true } }, (msg) => { if (msg.type === 'fit' || msg.type === 'error') answer = msg; });
  return answer;
}

/* ----------------------------------------------------------------------
   The claims: for each example [the words, what they come to, whether that is so]
   ---------------------------------------------------------------------- */
const CLAIMS = {
  ab: () => {
    const a = run('ab');
    const b = Math.max(...run('ab', [['k = 0.2', 'k = 2']]).series('B'));
    return [['The three always add up to 1', () => [0, 1, 5, 20].map((t) => a.c('A', t) + a.c('B', t) + a.c('C', t)), (v) => v.every((x) => near(x, 1, 1e-6))],
      ['never gets above 0.16', () => p(b), () => b < 0.16 && b > 0.15]];
  },
  mm: () => {
    const [a, b] = [run('mm', [['km = 2.0E-4', 'km = 1.0E-5']]), run('mm')];
    return [['S is gone after about 100 seconds', () => [p(a.c('S', 50)), p(a.c('S', 90)), p(a.c('S', 110))], ([half, late, gone]) => near(half, b.c('S', 0) / 2, 0.05) && late < 0.13 * b.c('S', 0) && gone < 0.02 * b.c('S', 0)]];
  },
  robertson: () => {
    const a = run('robertson', [], { rtol: 1e-9, atol: 1e-14, outputTimes: [0.4] });
    const y = a.r.grid.y[0];
    return [['0.9851721, 3.3864e-5 and 0.0147939', () => Array.from(y, (v) => p(v, 7)), () => near(y[0], 0.9851721, 1e-7) && near(y[1], 3.3864e-5, 1e-4) && near(y[2], 0.0147939, 1e-5)]];
  },
  brusselator: () => {
    const [a, b] = [run('brusselator', [['B  3.0', 'B  1.5']]), run('brusselator')];
    const late = (r) => { const s = r.series('X').filter((_, k) => r.r.t[k] > r.end * 0.6); return [p(Math.min(...s)), p(Math.max(...s))]; };
    return [['The swings die out, and X stays at 1', () => late(a), ([lo, hi]) => near(lo, 1, 0.02) && near(hi, 1, 0.02)], ['Two substances that never come to rest', () => late(b), ([lo, hi]) => hi > 3 * lo]];
  },
  carbonate: () => {
    const pH = ['1.0E-3', '1.0E-2'].map((v) => -Math.log10(run('carbonate', [['CO2     1.0E-3', `CO2     ${v}`]]).c('H+')));
    return [['The pH goes from 4.8 to 4.2', () => pH.map((v) => p(v)), () => Math.abs(pH[0] - 4.8) < 0.05 && Math.abs(pH[1] - 4.2) < 0.05]];
  },
  tracer: () => {
    const wide = (more) => { const r = run('tracer', more); return r.where('X', 0.16, 3e5) - r.where('X', 0.84, 3e5); };
    const [fine, forty, limited] = [wide([]), wide([['CELLS = 400', 'CELLS = 40']]), wide([['CELLS = 400', 'CELLS = 40\nADVECTION_SCHEME = limited']])];
    return [['The front gets a fifth wider', () => p(forty / fine), (v) => v > 1.15 && v < 1.27], ['Forty cells then do as well as four hundred', () => p(limited / fine), (v) => near(v, 1, 0.03)]];
  },
  danckwerts: () => {
    const a = run('danckwerts');
    const b = run('danckwerts', [['LEFT = robin', 'LEFT = dirichlet']]);
    const inside = (r) => { let s = 0; for (let i = 0; i < r.cells; i++) s += r.c('X', 1e5, i) / r.cells; return s; };
    return [['half-way after 0.29 at the first place and 0.86 at the outlet', () => [a.when('X', 0.5, 9), a.when('X', 0.5, 39)].map((t) => p(t * 1e-6, 3)), ([u, v]) => Math.abs(u - 0.29) < 0.006 && Math.abs(v - 0.86) < 0.006],
      ['twice as much in the column as the water has brought', () => p(inside(b) / inside(a)), (v) => v > 1.7 && v < 2.4]];
  },
  retarded: () => {
    const a = run('retarded');
    return [['has come 0.60 m', () => p(a.where('X', 0.5), 3), (v) => Math.abs(v - 0.6) < 0.01], ['has come 0.15 m', () => p(a.where('Y', 0.5), 3), (v) => Math.abs(v - 0.15) < 0.01]];
  },
  doseprofile: () => {
    const [a, b] = [run('doseprofile'), run('doseprofile', [['D=1.0E-9', 'D=1.0E-13']])];
    const share = (r, i) => r.c('P', Infinity, i) / r.c('P', Infinity, 0);
    return [['nearly as much of it everywhere', () => p(share(a, 39)), (v) => v > 0.8], ['has the shape of the dose', () => [12, 24].map((i) => [p(share(b, i), 3), p(Math.exp(-(i * 2.5e-6) / 3e-5), 3)]), (v) => v.every(([x, y]) => near(x, y, 0.06))]];
  },
  barrier: () => {
    const flux = (pores) => {
      const r = run('barrier', [['pores   1-2m    0.01 ', `pores   1-2m    ${pores} `]]);
      const w = r.m.grid.width[r.cells - 1];
      return ['Iodide', 'Caesium'].map((s) => (2 * Math.PI * Number(pores) * 0.002 * r.c(s, Infinity, r.cells - 1)) / Math.log(2.5 / (2.5 - w / 2)));
    };
    const [a, b] = [flux('0.01'), flux('0.1')];
    const r = run('barrier');
    const front = (s) => r.where(s, 0.03, 100);
    return [['as much of the one gets out as of the other', () => a.map((v) => p(v)), () => near(a[0], a[1], 1e-4)], ['Nearly nine times as much', () => p(b[0] / a[0]), (v) => v > 8.5 && v < 9],
      ['is through the clay and in the rock', () => p(front('Iodide'), 3), (v) => v > 1], ['has come some fifteen centimetres', () => p(front('Caesium'), 3), (v) => v > 0.13 && v < 0.17]];
  },
  grain: () => {
    const [a, b] = [run('grain'), run('grain', [['LENGTH = 0.005 ', 'LENGTH = 0.0025 ']])];
    return [['7 % of it left in the middle', () => p(a.c('O2')), (v) => Math.abs(v - 0.07) < 0.005], ['The middle then has 41 %', () => p(b.c('O2')), (v) => Math.abs(v - 0.41) < 0.005], ['has come to 88 % there', () => p(a.c('Tracer')), (v) => Math.abs(v - 0.88) < 0.005]];
  },
  matrixtracer: () => {
    const [a, b] = [run('matrixtracer'), run('matrixtracer', [['Dm=1.0E-3', 'Dm=0']])];
    return [['has a third of what went in', () => p(a.c('X', 120, a.cells - 1), 3), (v) => v > 0.3 && v < 0.37], ['The front comes after 20 seconds', () => p(b.when('X', 0.5, b.cells - 1), 3), (v) => near(v, 20, 0.05)]];
  },
  farfield: () => {
    const [a, b] = [run('farfield'), run('farfield', [['Kd=4.5E-4', '']])];
    const last = a.cells - 1;
    return [['half of what goes in only after 1,800 years', () => p(a.when('Tracer', 0.5, last), 3), (v) => near(v, 1800, 0.03)], ['nearly all of it decays', () => p(a.c('Ra226', Infinity, last), 3), (v) => v < 0.02],
      ['Nearly half of it then gets through', () => p(b.c('Ra226', Infinity, last), 3), (v) => v > 0.4 && v < 0.5]];
  },
  calciterate: () => {
    const [a, b] = [run('calciterate'), run('calciterate', [['kc  all  5e-4', 'kc  all  5e-3']])];
    return [['The water is then full after a few hours', () => [p(b.q('SI(Calcite)', 0.25), 3), p(a.q('SI(Calcite)', 0.25), 3)], ([x, y]) => x > -0.02 && y < -0.3]];
  },
  acidcolumn: () => {
    const a = run('acidcolumn');
    const pH = Array.from({ length: a.cells }, (_, i) => a.q('pH', a.end / 2, i));
    return [['about 3 where the calcite is gone, and over 7 where some is left', () => [p(pH[0], 3), p(pH[a.cells - 1], 3)], ([x, y]) => x > 2.8 && x < 3.3 && y > 7]];
  },
  redoxzones: () => {
    const a = run('redoxzones');
    const pe = (t) => a.q('pe', t);
    const steps = Array.from({ length: 280 }, (_, i) => pe((i + 1) * a.end / 280)).map((v, i, all) => (i ? all[i - 1] - v : 0));
    return [['It goes down in steps', () => [p(pe(1), 3), p(pe(a.end), 3), p(Math.max(...steps), 3)], ([first, last, most]) => first > last + 10 && most > 2]];
  },
  calcitefit: () => {
    const f = fitted('calcitefit');
    return [['5.1e-4 for the rate constant and 1.0e-3 for the CO2', () => (f.params || []).map((x) => p(x.value, 3)), (v) => v.length === 2 && v.some((x) => near(x, 5.1e-4, 0.02)) && v.some((x) => near(x, 1e-3, 0.06))]];
  },
  zincfit: () => {
    const f = fitted('zincfit');
    return [['log K 1.311 and -1.595', () => (f.params || []).map((x) => p(x.value, 5)), (v) => v.length === 2 && v.some((x) => Math.abs(x - 1.311) < 0.002) && v.some((x) => Math.abs(x + 1.595) < 0.002)]];
  },
  freshening: () => {
    const a = run('freshening');
    const last = a.cells - 1;
    const T = Array.from({ length: 200 }, (_, i) => (i + 1) * a.end / 200);
    const pH = Math.max(...T.map((t) => a.q('pH', t, last)));
    return [['the pH, which rises to nearly 9', () => p(pH, 3), (v) => v > 8.6 && v < 9]];
  },
};

for (const id of (only.length ? only : RTM_EXAMPLES.map((e) => e.id))) {
  if (!CLAIMS[id]) continue;
  const e = of(id);
  const words = [e.about, ...e.tries].join(' ');
  let claims;
  try { claims = CLAIMS[id](); } catch (err) { check(`${id} could be run`, false, err.message); continue; }
  for (const [say, value, right] of claims) {
    const got = value();
    check(`${id}: "${say}" (${JSON.stringify(got)})`, words.includes(say) && right(got) === true, words.includes(say) ? 'not so' : 'the words are not there');
  }
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) console.log(`failed: ${failures.join('; ')}`);
process.exitCode = failures.length ? 1 : 0;

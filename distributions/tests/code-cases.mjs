/* The scripts test-code.py runs, with the engine's numbers for what they
   make: written to standard output as JSON. */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const imp = (name) => import(path.join(HERE, '..', 'js', name));
const { FAMILIES } = await imp('families.js');
const { makeDistribution } = await imp('dist.js');
const { pythonText, pythonExpression, DATA_MOST } = await imp('code.js');
const { runMonteCarlo } = await imp('mc.js');
const { rankCorrelation } = await imp('correlate.js');
const { drawAt, uniformsFor } = await imp('sampling.js');
const { parseExpression, evaluateExpression } = await imp('expr.js');

const cases = [];
const U = [1e-6, 0.01, 0.2, 0.5, 0.8, 0.99, 1 - 1e-6];
const plain = (v) => (Number.isFinite(v) ? v : String(v));

/* What the engine says of the last of the distributions. */
function expected(D) {
  const xs = [...new Set(U.map((u) => D.quantile(u)))];
  if (D.kind === 'continuous') xs.push(...xs.slice(1).map((x, i) => (x + xs[i]) / 2));
  const [lo, hi] = D.support;
  if (Number.isFinite(lo)) xs.push(lo - 1);
  if (Number.isFinite(hi)) xs.push(hi + 1);
  const s = D.stats();
  return {
    kind: D.kind, x: xs, pdf: xs.map((x) => plain(D.pdf(x))), cdf: xs.map((x) => D.cdf(x)), sf: xs.map((x) => D.sf(x)),
    u: U, ppf: U.map((u) => plain(D.quantile(u))), isf: U.map((u) => plain(D.isf(u))), mean: plain(s.mean), sd: plain(s.sd),
  };
}

/* specs by letter, in their order; the last is the one compared */
function add(name, specs, more = {}) {
  const items = Object.entries(specs).map(([letter, spec]) => ({ letter, title: more.title || name, spec, D: makeDistribution(spec), mc: null }));
  const text = pythonText(items);
  const last = items[items.length - 1];
  cases.push({ name, letter: last.letter, text, ...expected(last.D), ...more.also });
}

/* ---- the families: as they are, moved, and between bounds ----------------------------------------- */

const OTHER = {
  gev: [{ mu: 3, sigma: 2, xi: 0 }, { mu: 0, sigma: 1, xi: -0.4 }], genpareto: [{ mu: 1, sigma: 2, xi: 0 }, { mu: 0, sigma: 1, xi: -0.3 }],
  beta: [{ alpha: 0.6, beta: 1.7, lo: -3, hi: 9 }], lognormal: [{ mu: 700, sigma: 0.5 }, { mu: -3.7, sigma: 1.9 }], gamma: [{ k: 0.3, theta: 7 }],
  triangular: [{ a: 2, c: 2, b: 5 }], studentt: [{ nu: 2.5, mu: -4, sigma: 0.2 }], negbinomial: [{ r: 2.7, p: 0.11 }], weibull: [{ k: 0.7, lambda: 12 }],
  normal: [{ mu: 1e6, sigma: 0.001 }], trapezoidal: [{ a: 0, b: 0, c: 1, d: 4 }], pert: [{ a: -1, c: 5, b: 6, lambda: 2.5 }],
};
for (const f of FAMILIES) {
  for (const params of [f.defaults, ...(OTHER[f.id] || [])]) {
    const spec = { family: f.id, params };
    const D = makeDistribution(spec);
    /* where the density of the two shapes of two triangles jumps, moved by nothing or by 3 */
    const also = /dtriangular$/.test(f.id) ? { jumps: [params.c, params.c + 3] } : {};
    const tag = `${f.id}(${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(', ')})`;
    add(tag, { A: spec }, { also });
    if (params !== f.defaults && f.id !== 'lognormal') continue;
    if (params.mu === 700) continue;
    add(`${tag} + 3`, { A: { ...spec, shift: 3 } }, { also });
    const [a, b] = [D.quantile(0.15), D.quantile(0.9)];
    if (!(b > a)) continue;
    add(`${tag} between ${a} and ${b}`, { A: { ...spec, trunc: { lo: a, hi: b } } }, { also });
    add(`${tag} + 3 above its median`, { A: { ...spec, shift: 3, trunc: { lo: D.quantile(0.5) + 3, hi: null } } }, { also });
    add(`${tag} below its 70 % percentile`, { A: { ...spec, trunc: { by: 'p', lo: null, hi: 0.7 } } }, { also });
  }
}
add('a normal far out in its upper tail', { A: { family: 'normal', params: { mu: 0, sigma: 1 }, trunc: { lo: 9, hi: 12 } } });

/* ---- from data and from tables ------------------------------------------------------------------------ */

const wave = Array.from({ length: 60 }, (_, i) => Number((4 + Math.sin(i * 12.9898) * 2 + ((i * 7919) % 101) / 40).toPrecision(9)));
const tied = [1, 2, 2, 2, 3, 5, 5, 8.5];
for (const method of ['interpolated', 'histogram', 'kde', 'ecdf']) {
  for (const data of [wave, tied]) {
    const spec = { family: 'empirical', method, data, bw: 'silverman', bins: 'sturges' };
    const what = `${method} of ${data.length} values`;
    add(what, { D: spec });
    add(`${what}, moved and cut`, { D: { ...spec, shift: -1.5, trunc: { lo: 0.5, hi: 4 } } });
  }
}
add('interpolated, cut at a tie', { D: { family: 'empirical', method: 'interpolated', data: tied, trunc: { lo: 2, hi: 5 } } }, { also: { jumps: [5] } });
add('a kernel density in ln x', { D: { family: 'empirical', method: 'kde', data: wave, bw: 'scott', log: true } });
add('a kernel density in ln x, moved and cut', { D: { family: 'empirical', method: 'kde', data: wave, bw: 'scott', log: true, shift: 2, trunc: { by: 'p', lo: 0.05, hi: 0.95 } } });
const many = Array.from({ length: DATA_MOST + 100 }, (_, i) => ((i * 7919) % 2101) / 10 + 1);
add('more values than are written out', { D: { family: 'empirical', method: 'interpolated', data: many } }, { also: { files: { 'd_values.txt': many } } });
const table = (mode, rows, more = {}) => ({ family: 'table', mode, rows, ...more });
add('a cumulative table with a gap', { E: table('cdf', [[0, 0], [1, 0.25], [2, 0.25], [4, 1]]) });
add('a cumulative table with a step', { E: table('cdf', [[0, 0], [1, 0.25], [1, 0.5], [4, 1]]) });
add('a cumulative table, moved and cut', { E: table('cdf', [[4, 1], [1, 0.25], [0, 0], [3, 0.75]], { shift: 10, trunc: { lo: 10.5, hi: null } }) });
add('a probability table', { E: table('pmf', [[0.5, 1], [2.5, 3], [1.5, 2], [0.5, 1]]) });
add('a probability table, moved and cut', { E: table('pmf', [[0.5, 1], [2.5, 3], [1.5, 2]], { shift: 0.25, trunc: { lo: 1, hi: 3 } }) });

/* ---- mixtures ----------------------------------------------------------------------------------------------- */

const N = (mu, sigma, more = {}) => ({ family: 'normal', params: { mu, sigma }, ...more });
const P = (lambda, more = {}) => ({ family: 'poisson', params: { lambda }, ...more });
const mix = (parts, more = {}) => ({ family: 'mixture', parts: Object.entries(parts).map(([letter, [w, spec]]) => ({ w, letter, spec })), ...more });
const G = { family: 'gamma', params: { k: 2, theta: 1.5 } };
const T = N(4, 2, { trunc: { lo: 3, hi: 9 } });
for (const [what, more] of [['', {}], [', moved', { shift: 2.5 }], [', cut', { trunc: { lo: 1, hi: 7 } }], [', moved and cut below only', { shift: -2, trunc: { lo: 0, hi: null } }], [', cut at percentiles', { trunc: { by: 'p', lo: 0.1, hi: 0.8 } }]]) {
  add(`a mixture of three${what}`, { A: N(0, 1), B: G, C: T, D: mix({ A: [1, N(0, 1)], B: [2.5, G], C: [0.5, T] }, more) });
}
const inner = mix({ A: [1, N(0, 1)], B: [1, G] });
add('a mixture of a mixture', { A: N(0, 1), B: G, C: inner, D: mix({ C: [0.3, inner], A: [0.7, N(0, 1)] }) });
add('a mixture of a mixture, cut', { A: N(0, 1), B: G, C: inner, D: mix({ C: [0.3, inner], A: [0.7, N(0, 1)] }, { trunc: { lo: 0.2, hi: 3 } }) });
add('a mixture of counts', { A: P(3), B: P(20), C: mix({ A: [0.35, P(3)], B: [0.65, P(20)] }) });
add('a mixture of counts, moved and cut', { A: P(3), B: P(20), C: mix({ A: [0.35, P(3)], B: [0.65, P(20)] }, { shift: 4, trunc: { lo: 5, hi: 30 } }) });
const steps = table('pmf', [[0.5, 1], [3, 3]]);
add('a mixture of counts and a table', { A: P(2), B: steps, C: mix({ A: [1, P(2)], B: [3, steps] }) });
add('a mixture of counts and a table, moved and cut', { A: P(2), B: steps, C: mix({ A: [1, P(2)], B: [3, steps] }, { shift: 0.5, trunc: { lo: 1, hi: 4 } }) });

/* ---- a name that would be code ---------------------------------------------------------------------------------- */

add('a name with line breaks in it', { A: N(0, 1) }, { title: 'x\nraise SystemExit("a")\r\nraise SystemExit("b")\u2028raise SystemExit("c")\u0085raise SystemExit("d")\u000craise SystemExit("e")\u000braise SystemExit("f")' });

/* ---- Monte Carlo: the script draws with its own numbers -------------------------------------------------------------- */

const specs = { A: N(3, 1), B: G, C: { family: 'uniform', params: { a: 1, b: 2 } } };
const pairs = [{ a: 'A', b: 'B', r: 0.7 }, { a: 'A', b: 'C', r: -0.6 }];
for (const [scheme, expr, method, own] of [
  ['random', 'A * B + C', 'kde', []], ['lhs', 'A + B', 'ecdf', pairs], ['lhs-centred', 'A - B - C', 'histogram', pairs], ['sobol', 'max(A, B, 2) / C', 'interpolated', []], ['halton', 'sqrt(A - 2)', 'kde', []],
]) {
  const n = 4096;
  const run = runMonteCarlo(specs, expr, n, 3, scheme, own);
  const spec = { family: 'empirical', method, data: run.values, bw: 'silverman', bins: 'sturges' };
  const items = Object.entries(specs).map(([letter, sp]) => ({ letter, title: letter, spec: sp, D: makeDistribution(sp), mc: null }));
  const D = makeDistribution(spec);
  items.push({ letter: 'D', title: `Monte Carlo of ${expr}`, spec, D, mc: { expr, n, seed: 3, scheme, pairs: own, letters: ['A', 'B', 'C'] } });
  const s = D.stats();
  cases.push({ name: `Monte Carlo, ${scheme}: ${expr}`, letter: 'D', text: pythonText(items), kind: D.kind, about: { mean: s.mean, sd: s.sd, n, q: [0.05, 0.25, 0.5, 0.75, 0.95].map((u) => D.quantile(u)) } });
}
/* the order the correlations ask for, column by column */
{
  const n = 4096;
  const run = runMonteCarlo(specs, 'A + 0*B + 0*C', n, 3, 'random', pairs);
  const drawn = uniformsFor('random', n, 3, pairs);
  const x = Object.fromEntries(Object.keys(specs).map((l) => [l, drawAt(makeDistribution(specs[l]), drawn(l)).values]));
  const spec = { family: 'empirical', method: 'ecdf', data: run.values };
  const items = Object.entries(specs).map(([letter, sp]) => ({ letter, title: letter, spec: sp, D: makeDistribution(sp), mc: null }));
  items.push({ letter: 'D', title: 'all three', spec, D: makeDistribution(spec), mc: { expr: 'A + 0*B + 0*C', n, seed: 3, scheme: 'random', pairs, letters: ['A', 'B', 'C'] } });
  cases.push({ name: 'the correlations of the draws', letter: 'D', text: pythonText(items), kind: 'discrete', ranks: { AB: rankCorrelation(x.A, x.B), AC: rankCorrelation(x.A, x.C), BC: rankCorrelation(x.B, x.C) } });
}

/* ---- expressions ------------------------------------------------------------------------------------------------------- */

const env = { A: Float64Array.of(2, 0.5, 3), B: Float64Array.of(3, 1.25, 0.1), C: Float64Array.of(-1.5, 4, 2) };
const expressions = [
  'A - (B - C)', 'A - B - C', 'A / (B / C)', 'A / B / C', 'A / (B * C)', '(A + B) * C', 'A + B * C', '-A ^ 2', '(-A) ^ 2', 'A ^ B ^ 2', '(A ^ B) ^ 2', '2 ^ -A', '-(A + B)', '--A', 'A - -B', 'A * -B', '(A * B) ^ C',
  'exp(-A) + ln(B) - log10(B) * log(A)', 'sqrt(A) / abs(C)', 'floor(C) + ceil(C)', 'pow(A, B)', 'min(A, B, C, 1)', 'max(A, C)', 'pi * A ^ 2 - e', '-A * B', '-(A * B)', '-A / B - 1e-7', '1.5e3 * A', '-2 ^ 2 + A', '(A - B) - (C - 1)',
].map((text) => {
  const { tree } = parseExpression(text, (l) => l in env);
  return { text, python: pythonExpression(tree), want: Array.from(evaluateExpression(tree, env, 3), plain) };
});

process.stdout.write(JSON.stringify({ cases, expressions, env: Object.fromEntries(Object.entries(env).map(([k, v]) => [k, Array.from(v)])) }));

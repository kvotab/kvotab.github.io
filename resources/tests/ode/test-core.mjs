#!/usr/bin/env node
/*
  The solver core shared by facsimile.html, rtm.html and Kompartment
  (resources/js/ode/core/ and solvers/), checked on its own.

      node resources/tests/ode/test-core.mjs

  1. The single-file build is the modules: the same run through each gives the
     same bits.
  2. facsimile-solver.js's `saveAt` comes out as it always did: times at or
     before the start are the starting state, a time past the end is dropped,
     a repeated time is repeated.
  3. The four iteration-matrix modes give the LU they name, and `auto` takes
     each page's measurements of when a dense LU is cheaper.
  4. Every shape of Jacobian is accepted, and a pattern without values is
     differenced through its colouring.
  5. Each way of failing has its code.
  6. An event that has been switched off is not reported.
  7. A floating absolute tolerance handed over as a Float64Array keeps its
     high-water mark in that array.
  8. The iteration matrix a block at a time: the blocks are the strongly
     connected components, in block upper triangular order; the block LU
     solves what the dense one does, scaled and with a mass, refactorises,
     and declines what it cannot pivot on; `auto` takes it where the matrix
     falls into blocks, the whole LU's entry (`makeIterationMatrix`) never;
     and the natural ordering's trial, stopped at the other's fill, decides
     as before.
  9. A step the caller will not take (stepCheck answering false) is taken
     again, shorter, and counted; one never taken stops the run at the
     smallest step; the bundle and facsimile-solver.js refuse alike.
 10. A row held with a constrained state (heldWith) is held where it is held,
     put onto zero where it is put there, and released with it; the option
     is checked.
 11. The block LU chosen without the trials that cannot change the choice, as
     the C++ engine chooses it: a Gilbert-Peierls factorisation stops where
     its work comes to what it is given, and only there; every choice made
     lazily is the choice made in full, its refusals and every solve to the
     bit, on made-up matrices of six shapes in three modes, rings, dense
     blocks, arrows made from one pattern at two starts, and four matrices
     found by search on which a whole kept-pivot LU in a column order costs
     less than the block LU; and what is kept of a pattern is used only while
     the pattern holds the same entries.

  The pages' own suites are what check the numbers against references:
  resources/tests/facsimile/, rtm/tests/ and kompartment/test/.
  Exit status is 0 when every check passes.
*/
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../../js/ode/index.js';

const require = createRequire(import.meta.url);
const jsDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'js');
const bundle = require(join(jsDir, 'ode-core.js'));
const FacsimileODE = require(join(jsDir, 'facsimile-solver.js'));

let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok || !detail ? '' : `: ${detail}`}`);
  if (!ok) failures.push(label);
}
function throws(fn) {
  try { fn(); } catch (e) { return e; }
  return null;
}

// Robertson's problem, with its analytic Jacobian as the values of a pattern.
const robertson = {
  f: (t, y, out) => {
    out[0] = -0.04 * y[0] + 1e4 * y[1] * y[2];
    out[1] = 0.04 * y[0] - 1e4 * y[1] * y[2] - 3e7 * y[1] * y[1];
    out[2] = 3e7 * y[1] * y[1];
    return out;
  },
  // Columns 0, 1, 2; every entry present.
  pattern: { n: 3, nnz: 9, colPtr: Int32Array.of(0, 3, 6, 9), rowIdx: Int32Array.of(0, 1, 2, 0, 1, 2, 0, 1, 2) },
  values: new Float64Array(9),
  evaluate(t, y) {
    const v = robertson.values;
    v[0] = -0.04; v[1] = 0.04; v[2] = 0;
    v[3] = 1e4 * y[2]; v[4] = -1e4 * y[2] - 6e7 * y[1]; v[5] = 6e7 * y[1];
    v[6] = 1e4 * y[1]; v[7] = -1e4 * y[1]; v[8] = 0;
    return v;
  },
};
const buf = new Float64Array(1);
const bits = new Uint32Array(buf.buffer);
function hash(rows) {
  let h = 2166136261;
  for (const row of rows) {
    for (const v of row) {
      buf[0] = v + 0;
      h = Math.imul(h ^ bits[0], 16777619) >>> 0;
      h = Math.imul(h ^ bits[1], 16777619) >>> 0;
    }
  }
  return h;
}

// --- 1. the build is the modules -----------------------------------------------
{
  const run = (api, opts) => api.ndf(robertson.f, [0, 0.4, 40, 4e5], Float64Array.of(1, 0, 0), {
    rtol: 1e-6, abstol: [1e-8, 1e-14, 1e-6],
    jacobian: { pattern: robertson.pattern, evaluate: (t, y) => robertson.evaluate(t, y) },
    ...opts,
  });
  for (const [label, opts] of [
    ['auto', {}], ['refactor', { matrix: 'refactor' }], ['sparse', { matrix: 'sparse' }],
    ['dense', { matrix: 'dense' }], ['scaled, two Newton iterations', { scaling: true, minNewton: 2, denseBelow: 0, denseFill: 0.35 }],
  ]) {
    const a = run(core, opts);
    const b = run(bundle, opts);
    check(`the bundle and the modules give the same bits: ${label}`,
      hash(a.y) === hash(b.y) && a.stats.nsteps === b.stats.nsteps, `${a.stats.nsteps} against ${b.stats.nsteps} steps`);
  }
  const res = run(core, {});
  // Hindmarsh's published values at t = 4e5.
  const want = [4.9394e-3, 1.9854e-8, 0.99506];
  const y = res.y[res.y.length - 1];
  check('Robertson at t = 4e5 is the published answer', want.every((w, i) => Math.abs(y[i] / w - 1) < 2e-3),
    Array.from(y).map((v) => v.toExponential(4)).join(' '));
  check('and the three still add up to one', Math.abs(y[0] + y[1] + y[2] - 1) < 1e-9);
}

// --- 2. facsimile-solver.js's saveAt ------------------------------------------
{
  const f = (t, y, out) => { out[0] = -y[0]; return out; };
  const jacobian = { pattern: { n: 1, nnz: 1, colPtr: Int32Array.of(0, 1), rowIdx: Int32Array.of(0) }, evaluate: () => Float64Array.of(-1) };
  const saveAt = [-1, 0, 0.5, 1, 2, 2, 3];
  const res = FacsimileODE.ndf(f, 0, 2, Float64Array.of(1), { rtol: 1e-8, atol: 1e-12, jacobian, saveAt });
  const T = Array.from(res.series.t);
  check('saveAt: the times asked for, those past the end left out', JSON.stringify(T) === JSON.stringify([-1, 0, 0.5, 1, 2, 2]), JSON.stringify(T));
  check('  a time at or before the start is the starting state', res.series.y[0][0] === 1 && res.series.y[1][0] === 1);
  check('  and a time inside the run is the solution there', Math.abs(res.series.y[2][0] - Math.exp(-0.5)) < 1e-7);
  check('  a repeated end time is repeated, and is the end state', res.series.y[4][0] === res.y[0] && res.series.y[5][0] === res.y[0]);
  check('  and the end is the end', res.t === 2 && Math.abs(res.y[0] - Math.exp(-2)) < 1e-7);
  const none = FacsimileODE.ndf(f, 0, 2, Float64Array.of(1), { rtol: 1e-8, atol: 1e-12, jacobian });
  check('no saveAt, no series', none.series === null && none.y[0] === res.y[0]);
}

// --- 3. the iteration matrix -------------------------------------------------------
{
  const tridiagonal = (m) => {
    const I = [], J = [], V = [];
    for (let k = 0; k < m; k++) for (const d of [-1, 0, 1]) if (k + d >= 0 && k + d < m) { I.push(k); J.push(k + d); V.push(d === 0 ? -2 : 1); }
    const T = core.cscFromTriplets(m, m, Int32Array.from(I), Int32Array.from(J), Float64Array.from(V));
    return { pattern: { n: m, nnz: T.nnz, colPtr: T.colptr, rowIdx: T.rowind }, values: T.values };
  };
  const big = tridiagonal(50);
  const lu = (mode, extra = {}) => core.iterationMatrix(big.pattern, big.values, { mode, ...extra }).info.lu;
  check('auto on a tridiagonal matrix: the LU that keeps its pivots', lu('auto') === 'refactor', lu('auto'));
  check('refactor, sparse and dense are what they say',
    lu('refactor') === 'refactor' && lu('sparse') === 'sparse' && lu('dense') === 'dense', `${lu('refactor')} ${lu('sparse')} ${lu('dense')}`);
  const small = tridiagonal(10);
  check('auto below 24 equations is dense, as Kompartment measured it',
    core.iterationMatrix(small.pattern, small.values).info.lu === 'dense');
  check('and sparse from the start with facsimile.html\'s measurements',
    core.makeIterationMatrix(small.pattern, small.values, 'auto', null).info.lu === 'refactor');
  // Every mode solves the same system.
  const b = Float64Array.from({ length: 50 }, (_, i) => Math.sin(i + 1));
  const x = {};
  for (const mode of ['refactor', 'sparse', 'dense']) {
    const m = core.iterationMatrix(big.pattern, big.values, { mode });
    m.form(0.3, big.values, null, null);
    x[mode] = m.solve(b, new Float64Array(50));
  }
  const worst = Math.max(...x.dense.map((v, i) => Math.max(Math.abs(v - x.sparse[i]), Math.abs(v - x.refactor[i]))));
  check('and the three LUs solve I - a*J alike', worst < 1e-13, worst);
  const K = core.sparseIterationMatrix(50, big.pattern, big.values);
  check('Kompartment\'s entry answers with the sparse matrix auto chose', K && K.lu === 'refactor');
  check('  and null where auto chose the dense one', core.sparseIterationMatrix(10, small.pattern, small.values) === null);
  // I - 1*diag(0.5, 1) is singular in its second column; with the second
  // state algebraic and its constraint reading only the first, so is the
  // matrix of the second pattern; and a NaN is a NaN.
  const diagonal = { n: 2, nnz: 2, colPtr: Int32Array.of(0, 1, 2), rowIdx: Int32Array.of(0, 1) };
  const holey = { n: 2, nnz: 2, colPtr: Int32Array.of(0, 1, 2), rowIdx: Int32Array.of(0, 0) };
  const said = (pattern, mode, values, mass) => {
    const m = core.iterationMatrix(pattern, values, { mode, mass, hints: { singular: 'Here is why.' } });
    const e = throws(() => m.form(1, values, null, null));
    return e ? e.message : '';
  };
  for (const mode of ['sparse', 'refactor', 'dense']) {
    const msg = said(diagonal, mode, Float64Array.of(0.5, 1), null);
    check(`a singular matrix says where, with the page's sentence: ${mode}`, /I - h\*J is singular at column 1\. Here is why\./.test(msg), msg);
  }
  check('an algebraic column says its constraint does not determine it',
    /does not determine it/.test(said(holey, 'dense', Float64Array.of(-1, 1), Float64Array.of(1, 0))));
  check('an entry that is not a number is refused, not solved with',
    /not a number/.test(said(holey, 'dense', Float64Array.of(NaN, 1), null)));
}

// --- 4. the shapes of Jacobian ---------------------------------------------------
{
  const f = (t, y, out) => { out[0] = -y[0] + y[1]; out[1] = -2 * y[1]; return out; };
  const exact = (t) => [Math.exp(-t) + (Math.exp(-t) - Math.exp(-2 * t)), Math.exp(-2 * t)];
  const pattern = { n: 2, nnz: 3, colPtr: Int32Array.of(0, 1, 3), rowIdx: Int32Array.of(0, 0, 1) };
  const shapes = {
    'none (differenced densely)': null,
    'an array of rows': [[-1, 1], [0, -2]],
    'a function': () => [Float64Array.of(-1, 1), Float64Array.of(0, -2)],
    'a pattern with values': { pattern, evaluate: () => Float64Array.of(-1, 1, -2) },
    'a pattern alone (differenced)': { pattern },
    'dense rows filled in place': { evaluateDense: (t, y, rows) => { rows[0][0] = -1; rows[0][1] = 1; rows[1][0] = 0; rows[1][1] = -2; return rows; } },
  };
  for (const [label, jacobian] of Object.entries(shapes)) {
    const res = core.ndf(f, [0, 1, 3], Float64Array.of(1, 1), { rtol: 1e-8, abstol: 1e-12, jacobian });
    const y = res.y[2];
    const e = exact(3);
    check(`Jacobian as ${label}`, Math.abs(y[0] - e[0]) < 1e-6 && Math.abs(y[1] - e[1]) < 1e-6,
      `${y[0]} ${y[1]} against ${e[0]} ${e[1]}`);
  }
  const bad = throws(() => core.ndf(f, [0, 1], Float64Array.of(1, 1), { jacobian: { values: 1 } }));
  check('and anything else is refused by name', bad && bad.code === 'jacobian');
}

// --- 5. the ways of failing ---------------------------------------------------------
{
  const decay = (t, y, out) => { out[0] = -y[0]; return out; };
  const code = (fn) => { const e = throws(fn); return e ? e.code : 'none'; };
  check('equal start and end: span', code(() => core.ndf(decay, [1, 1], Float64Array.of(1))) === 'span');
  check('a derivative that is not a number: nonfinite', code(() => core.ndf(() => [NaN], [0, 1], Float64Array.of(1))) === 'nonfinite');
  check('the step budget: steps', code(() => core.ndf(decay, [0, 1e6], Float64Array.of(1), { maxSteps: 5, hmax: 1 })) === 'steps');
  check('a Jacobian with a NaN: singular, saying not a number',
    (() => { const e = throws(() => core.ndf(decay, [0, 1], Float64Array.of(1), { jacobian: [[NaN]] })); return e && e.code === 'singular' && /not a number/.test(e.message); })());
  const stopped = throws(() => core.ndf(decay, [0, 10], Float64Array.of(1), { onStep: () => false }));
  check('onStep answering false: aborted', stopped && stopped.code === 'aborted');
  const e = throws(() => core.ndf(decay, [0, 1e6], Float64Array.of(1), { maxSteps: 30, hmax: 1 }));
  check('and a failure inside the run carries its last steps', e && Array.isArray(e.trace) && e.trace.length === 12 && e.lastY instanceof Float64Array);
  check('Kompartment\'s name for the error is the same class', core.NdfFailure === core.SolverError && e instanceof core.NdfFailure);
}

// --- 6. an event switched off --------------------------------------------------------
{
  const clock = (t, y, out) => { out[0] = 1; return out; };
  const events = (enabled) => ({
    n: 2, direction: Int8Array.of(1, 1), enabled,
    fun: (t, y, out) => { out[0] = y[0] - 2; out[1] = y[0] - 5; return out; },
  });
  const on = core.ndf(clock, [0, 10], Float64Array.of(0), { rtol: 1e-8, abstol: 1e-12, events: events(Uint8Array.of(1, 1)) });
  const off = core.ndf(clock, [0, 10], Float64Array.of(0), { rtol: 1e-8, abstol: 1e-12, events: events(Uint8Array.of(0, 1)) });
  check('the first event stops the run at its crossing', on.stopped && on.stopped.which[0] === 0 && Math.abs(on.stopped.t - 2) < 1e-9, on.stopped && on.stopped.t);
  check('switched off, the next one does', off.stopped && off.stopped.which[0] === 1 && Math.abs(off.stopped.t - 5) < 1e-9, off.stopped && off.stopped.t);
}

// --- 7. a floating tolerance kept by the caller ----------------------------------------
{
  const grow = (t, y, out) => { out[0] = y[0]; return out; };
  const abstol = Float64Array.of(1e-10);
  core.ndf(grow, [0, 5], Float64Array.of(1), { rtol: 1e-6, abstol, autoAbstol: true });
  check('autoAbstol raises a Float64Array abstol in place, to rtol·|y| at the end',
    Math.abs(abstol[0] / (1e-6 * Math.exp(5)) - 1) < 1e-4, abstol[0]);
  const plain = [1e-10];
  core.ndf(grow, [0, 5], Float64Array.of(1), { rtol: 1e-6, abstol: plain, autoAbstol: true });
  check('and never touches a plain array', plain[0] === 1e-10);
}

// --- 8. the iteration matrix a block at a time ------------------------------------------
{
  // A pattern from (row, column) pairs, the diagonal included, and values for it.
  const fromPairs = (n, pairs, value) => {
    const I = [], J = [], V = [];
    for (let i = 0; i < n; i++) { I.push(i); J.push(i); V.push(value(i, i)); }
    for (const [i, j] of pairs) { I.push(i); J.push(j); V.push(value(i, j)); }
    const T = core.cscFromTriplets(n, n, Int32Array.from(I), Int32Array.from(J), Float64Array.from(V));
    return { pattern: { n, nnz: T.nnz, colPtr: T.colptr, rowIdx: T.rowind }, values: T.values };
  };
  // States 0-1 and 3-4-5 are cycles; 2 is fed by 1 and feeds 3; 6 stands alone.
  const small = fromPairs(7, [[1, 0], [0, 1], [2, 1], [3, 2], [4, 3], [5, 4], [3, 5], [6, 6]], () => 1);
  const { nblocks, block } = core.blockTriangular(small.pattern);
  check('the blocks are the strongly connected components', nblocks === 4
    && block[0] === block[1] && block[3] === block[4] && block[4] === block[5]
    && new Set([block[0], block[2], block[3], block[6]]).size === 4, JSON.stringify(Array.from(block)));
  let below = 0;
  const { colPtr, rowIdx } = small.pattern;
  for (let j = 0; j < 7; j++) for (let p = colPtr[j]; p < colPtr[j + 1]; p++) if (block[rowIdx[p]] > block[j]) below++;
  check('  numbered so that no entry lies below the block diagonal', below === 0, below);

  // Decay chains of four nuclides through five cells with a back flow: a block of five
  // cells per nuclide, the blocks fed one way. Solved against the dense LU.
  const cells = 5, nuclides = 4, n = cells * nuclides;
  const state = (c, k) => k * cells + c;
  const pairs = [];
  for (let k = 0; k < nuclides; k++) {
    for (let c = 0; c < cells; c++) {
      if (c + 1 < cells) { pairs.push([state(c + 1, k), state(c, k)]); pairs.push([state(c, k), state(c + 1, k)]); }
      if (k + 1 < nuclides) pairs.push([state(c, k + 1), state(c, k)]);
    }
  }
  const rate = (i, j) => (i === j ? -(0.3 + 0.1 * Math.sin(i)) : 0.05 + 0.02 * Math.cos(i + 2 * j));
  const chains = fromPairs(n, pairs, rate);
  check('decay chains with a back flow fall into a block per nuclide', core.blockTriangular(chains.pattern).nblocks === nuclides);
  const dense = (a, values, w, mass) => {
    const A = Array.from({ length: n }, () => new Float64Array(n));
    const { colPtr: cp, rowIdx: ri } = chains.pattern;
    for (let j = 0; j < n; j++) for (let p = cp[j]; p < cp[j + 1]; p++) A[ri[p]][j] -= a * values[p] * (w ? w[j] / w[ri[p]] : 1);
    for (let i = 0; i < n; i++) A[i][i] += mass ? mass[i] : 1;
    return A;
  };
  const residual = (A, x, b) => Math.max(...A.map((row, i) => Math.abs(row.reduce((s, v, j) => s + v * x[j], 0) - b[i])));
  const lu = new core.BlockLU(chains.pattern);
  const b = Float64Array.from({ length: n }, (_, i) => Math.cos(i + 1));
  const w = Float64Array.from({ length: n }, (_, i) => 10 ** (i % 7 - 3));
  const mass = Float64Array.from({ length: n }, (_, i) => (i % 6 === 5 ? 0 : 1));
  let worst = 0;
  for (const [a, wv, mv] of [[1e-3, null, null], [10, null, null], [1e4, w, null], [3, w, mass], [1e7, null, mass]]) {
    const ok = lu.factor(a, chains.values, wv, mv);
    if (!ok) { worst = Infinity; break; }
    const x = lu.solve(b);
    const A = dense(a, chains.values, wv, mv);
    const scale = Math.max(...A.map((row) => row.reduce((s, v) => s + Math.abs(v), 0))) * Math.max(...x.map(Math.abs));
    worst = Math.max(worst, residual(A, x, b) / scale);
  }
  check('the block LU solves what the dense one does, scaled and with a mass', worst < 1e-15, worst);
  // A singleton block whose pivot is zero, and a value that is not a number, are declined.
  const singletons = fromPairs(4, [[1, 0], [2, 1], [3, 2]], (i, j) => (i === j ? 0.5 : 1));
  const one = new core.BlockLU(singletons.pattern);
  // I - J: 0.5 on the diagonal, -1 below it, so x_k = (1 + x_(k-1)) / 0.5: 2, 6, 14, 30.
  check('one state per block: a triangular matrix is its own factor', one.factor(1, singletons.values) && one.ops === 0
    && JSON.stringify(Array.from(one.solve(Float64Array.of(1, 1, 1, 1)))) === '[2,6,14,30]');
  check('  and a zero pivot is declined', !one.factor(2, singletons.values));
  const nan = Float64Array.from(chains.values);
  nan[3] = NaN;
  check('  as is a value that is not a number', !lu.factor(1, nan));

  // auto takes it where the matrix falls into blocks; the whole LU's entry
  // (makeIterationMatrix) never does; a strongly connected matrix is factorised whole, as before.
  const auto = core.iterationMatrix(chains.pattern, chains.values, { denseBelow: 0, mass });
  check('auto takes the block LU where the matrix falls into blocks', auto.info.lu === 'refactor'
    && /block triangular/.test(auto.info.ordering), auto.info.ordering);
  // (Scaled by w inside, the solve answers the unscaled system.)
  auto.form(3, chains.values, w, null);
  check('  and solves through it', residual(dense(3, chains.values, null, mass), auto.solve(b), b) < 1e-13);
  const pages = core.makeIterationMatrix(chains.pattern, chains.values, 'auto', null);
  check('the whole LU\'s entry factorises whole', !/block/.test(pages.info.ordering), pages.info.ordering);
  const declined = core.iterationMatrix(singletons.pattern, singletons.values, { denseBelow: 0 });
  const said = throws(() => declined.form(2, singletons.values, null, null));
  check('what the block LU declines, Gilbert-Peierls reports', said && /singular at column/.test(said.message), said && said.message);

  // The natural ordering's trial stops once it fills in past reverse Cuthill-McKee's, and
  // the ordering chosen is the one two whole trials chose. An arrow matrix fills in
  // completely in its own order (the dense row and column first) and not at all reversed.
  const m = 60;
  const arrow = fromPairs(m, Array.from({ length: m - 1 }, (_, k) => [[0, k + 1], [k + 1, 0]]).flat(), (i, j) => (i === j ? 4 : 0.1));
  const reversed = fromPairs(m, Array.from({ length: m - 1 }, (_, k) => [[m - 1, k], [k, m - 1]]).flat(), (i, j) => (i === j ? 4 : 0.1));
  const order = (x) => core.iterationMatrix(x.pattern, x.values, { mode: 'sparse', denseBelow: 0 }).info.ordering;
  const whole = (x) => {
    const M = core.makeMiterBuilder(x.pattern).update(1e-3, x.values, null, null);
    const f = new core.SparseLU(m);
    f.factorize(M);
    const natural = f.lnz + f.unz;
    f.factorize(M, { q: core.reverseCuthillMcKee(M) });
    return f.lnz + f.unz < natural ? 'reverse Cuthill-McKee' : 'natural';
  };
  check('the natural trial stopped early decides as two whole trials did',
    order(arrow) === whole(arrow) && order(reversed) === whole(reversed) && order(arrow) !== order(reversed),
    `${order(arrow)} ${whole(arrow)} ${order(reversed)} ${whole(reversed)}`);
}

// --- 9. a step the caller will not take ---------------------------------------------------
{
  const decay = (t, y, out) => { out[0] = -y[0]; return out; };
  let shown = 0;
  const res = core.ndf(decay, [0, 2], Float64Array.of(1), { rtol: 1e-8, abstol: 1e-12, stepCheck: () => shown++ >= 3 });
  check('stepCheck answering false: the step taken again and counted, and the answer the same',
    res.stats.nchecked === 3 && Math.abs(res.end.y[0] - Math.exp(-2)) < 2e-8,
    `${res.stats.nchecked} refused, off by ${Math.abs(res.end.y[0] - Math.exp(-2))}`);
  const never = throws(() => core.ndf(decay, [1, 3], Float64Array.of(1), { stepCheck: () => false }));
  check('  a state never taken: the step cut to the smallest, and the run stops there, saying so',
    never && never.code === 'tolerance' && never.t === 1 && never.stats.nchecked > 0 && never.stats.nsteps === 0,
    never ? `${never.code} at ${never.t}` : 'no failure');
  // Every fifth state the iteration settles on refused, through the modules and the bundle.
  const fifth = () => { let n = 0; return () => ++n % 5 !== 0; };
  const run = (api) => api.ndf(robertson.f, [0, 0.4, 40, 4e5], Float64Array.of(1, 0, 0), {
    rtol: 1e-6, abstol: [1e-8, 1e-14, 1e-6], stepCheck: fifth(),
  });
  const a = run(core);
  const b = run(bundle);
  const y = a.y[a.y.length - 1];
  const want = [4.9394e-3, 1.9854e-8, 0.99506];
  check('  Robertson with every fifth step refused: the published answer, and the same bits from the bundle',
    a.stats.nchecked > 0 && want.every((w, i) => Math.abs(y[i] / w - 1) < 2e-3) && hash(a.y) === hash(b.y)
      && a.stats.nchecked === b.stats.nchecked,
    `${a.stats.nchecked} and ${b.stats.nchecked} refused; ${Array.from(y).map((v) => v.toExponential(4)).join(' ')}`);
  const jacobian = { pattern: { n: 1, nnz: 1, colPtr: Int32Array.of(0, 1), rowIdx: Int32Array.of(0) }, evaluate: () => Float64Array.of(-1) };
  const w = FacsimileODE.ndf(decay, 0, 2, Float64Array.of(1), { rtol: 1e-8, atol: 1e-12, jacobian, stepCheck: fifth() });
  check('  and facsimile-solver.js hands it on', w.stats.nchecked > 0 && Math.abs(w.y[0] - Math.exp(-2)) < 2e-8,
    `${w.stats.nchecked} refused`);
}

// --- 10. rows held with a constrained state ---------------------------------------------
{
  // A' = -k, held at zero from t = 1/k; S = dA/dk beside it, S' = -1, held with A:
  // -t until A empties, and zero from then on, put there when the hold begins.
  // Without heldWith the same S runs on to -t.
  const k = 0.4;
  const f = (t, y, out) => { out[0] = -k; out[1] = -1; return out; };
  const tspan = [0, 1, 2, 2.4, 3, 4, 5];
  const opts = { rtol: 1e-9, abstol: [1e-12, 1e-12], nonNegative: [0] };
  const held = core.ndf(f, tspan, Float64Array.of(1, 0), { ...opts, heldWith: [-1, 0] });
  const free = core.ndf(f, tspan, Float64Array.of(1, 0), opts);
  const sOf = (r) => r.y.map((row) => row[1]);
  const want = tspan.map((t) => (t < 1 / k ? -t : 0));
  const err = Math.max(...sOf(held).map((s, j) => Math.abs(s - want[j])));
  check('heldWith: a row held with a state the floor holds is put onto zero with it and held there',
    err < 1e-9 && held.y.every((row) => row[0] >= 0), `off by ${err}: ${sOf(held).join(' ')}`);
  check('  without it the row runs on, and the state itself comes out the same either way',
    Math.abs(sOf(free)[6] + 5) < 1e-9 && held.y.every((row, j) => row[0] === free.y[j][0]),
    `${sOf(free).join(' ')}`);
  const bundled = bundle.ndf(f, tspan, Float64Array.of(1, 0), { ...opts, heldWith: [-1, 0] });
  check('  the same bits from the bundle', hash(held.y) === hash(bundled.y));
  // Released again: A' = c*t - k, held while c*t < k; S = dA/dk starts again from zero.
  const c = 0.1;
  const g = (t, y, out) => { out[0] = c * t - 0.5; out[1] = -1; return out; };
  const r = core.ndf(g, [0, 2, 4, 6, 8, 10], Float64Array.of(1, 0), { rtol: 1e-9, abstol: 1e-12, nonNegative: [0], heldWith: [-1, 0] });
  const s = r.y.map((row) => row[1]);
  const wantR = [0, -2, 0, -1, -3, -5];
  const errR = Math.max(...s.map((v, j) => Math.abs(v - wantR[j])));
  check('  released with its state, and from zero', errR < 1e-6, `${s.join(' ')}`);
  // The option checked.
  const bad = [[0, 0], [-1], [-1, 2], [-1, 0.5], [-2, 0]].map((hw) => throws(() => core.ndf(f, [0, 1], Float64Array.of(1, 0), { ...opts, heldWith: hw })));
  check('  an entry that is no other state, or a list of the wrong length, refused',
    bad.every((e) => e && e.code === 'heldWith'), bad.map((e) => e?.message ?? 'accepted').join(' | '));
}

// --- 11. the choice made without the trials that cannot change it -------------------------
{
  // Mulberry32, a whole 32-bit number at a time, and a normal by Box and Muller.
  let seed = 11;
  const uniform = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (lo, hi) => lo + Math.floor(uniform() * (hi - lo + 1));
  const normal = () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
  const patternOf = (n, rows, cols) => {
    const T = core.cscFromTriplets(n, n, Int32Array.from(rows), Int32Array.from(cols), new Float64Array(rows.length));
    return { n, nnz: T.nnz, colPtr: T.colptr, rowIdx: T.rowind };
  };
  const copyOf = (p) => ({ n: p.n, nnz: p.nnz, colPtr: Int32Array.from(p.colPtr), rowIdx: Int32Array.from(p.rowIdx) });
  // As the C++ engine's tests make them: random entries; a chain feeding down with a little
  // back flow; blocks of cells one way round; chains side by side feeding each other; dense
  // blocks each feeding the next; and one ring, which is one block. The diagonal always there.
  const madeUp = (n, shape) => {
    const rows = [], cols = [];
    const entry = (r, c) => { rows.push(r); cols.push(c); };
    const width = between(3, 12);
    for (let j = 0; j < n; j++) {
      entry(j, j);
      if (shape === 0) {
        const more = between(0, 3);
        for (let e = 0; e < more; e++) entry(between(0, n - 1), j);
      } else if (shape === 1) {
        if (j + 1 < n) entry(j + 1, j);
        if (j > 0 && uniform() < 0.3) entry(j - 1, j);
      } else if (shape === 2) {
        if (j % 5 !== 4 && j + 1 < n) entry(j + 1, j);
        if (j % 5 !== 0) entry(j - 1, j);
        if (j + 5 < n) entry(j + 5, j);
      } else if (shape === 3) {
        if (j + 4 < n) entry(j + 4, j);
        const more = between(0, 2);
        for (let e = 0; e < more && j + 1 < n; e++) entry(between(j + 1, n - 1), j);
      } else if (shape === 4) {
        const b0 = j - (j % width);
        for (let i = b0; i < Math.min(n, b0 + width); i++) if (i !== j && uniform() < 0.6) entry(i, j);
        if (b0 + width < n) entry(between(b0 + width, Math.min(n - 1, b0 + 2 * width - 1)), j);
      } else {
        entry((j + 1) % n, j);
        if (uniform() < 0.2) entry(between(0, n - 1), j);
      }
    }
    return patternOf(n, rows, cols);
  };

  // Where its work comes to what it is given, a Gilbert-Peierls factorisation stops there,
  // and only there: the whole factorisation's work, ended where it ends, is then no less.
  {
    let stopped = 0, ranOn = 0, wrong = 0;
    for (let t = 1; t <= 60; t++) {
      const n = between(5, 120);
      const p = madeUp(n, t % 6);
      const J = Float64Array.from({ length: p.nnz }, normal);
      // Now and then a column with nothing to pivot on, part of the way along.
      if (t % 7 === 0) {
        const j = between(n >> 1, n - 1);
        for (let k = p.colPtr[j]; k < p.colPtr[j + 1]; k++) J[k] = 0;
      }
      const M = core.makeMiterBuilder(p).update(1, J, null, new Float64Array(n));
      const rcm = core.reverseCuthillMcKee(M);
      for (const q of [rcm, null]) {
        const whole = new core.SparseLU(n).factorize(M, { q });
        if (whole.reached) wrong++;
        const all = whole.flops;
        for (const enough of [0, 1, Math.floor(all / 2), all, all + 1]) {
          const g = new core.SparseLU(n).factorize(M, { q, enough });
          if (g.reached !== (all >= enough)) wrong++;
          else if (g.reached) {
            if (!(g.flops >= enough && g.flops <= whole.flops)) wrong++;
            stopped++;
          } else {
            // Not stopped: the whole factorisation, to the last count.
            if (!(g.flops === whole.flops && g.lnz === whole.lnz && g.unz === whole.unz && g.singular === whole.singular)) wrong++;
            ranOn++;
          }
        }
      }
    }
    check('a Gilbert-Peierls factorisation stops where its work comes to what it was given, and only there',
      wrong === 0 && stopped > 100 && ranOn > 60, `${wrong} wrong, ${stopped} stopped, ${ranOn} ran on`);
    const stoppedLU = new core.SparseLU(3).factorize(core.makeMiterBuilder(robertson.pattern).update(1, robertson.evaluate(0, [1, 1e-5, 0.1])), { enough: 0 });
    check('  and nothing is solved with one stopped', stoppedLU.reached && /stopped at its limit/.test(throws(() => stoppedLU.solve(Float64Array.of(1, 1, 1)))?.message ?? ''));
    // The same LU made whole after that: what a fresh one makes, to the bit.
    const M3 = core.makeMiterBuilder(robertson.pattern).update(1, robertson.evaluate(0, [1, 1e-5, 0.1]));
    stoppedLU.factorize(M3);
    const fresh = new core.SparseLU(3).factorize(M3);
    const rhs = Float64Array.of(1, 2, 3);
    check('  but the next whole factorisation is solved with, as a fresh one is',
      !stoppedLU.reached && stoppedLU.solve(rhs).every((v, i) => Object.is(v, fresh.solve(rhs)[i])));
  }

  // Every factorisation a choice makes is counted, and whether it was a stopped trial (`enough`)
  // or the searching LU's column-order trial stopped at the other's fill (`limit`): a choice made
  // lazily makes only the first kind, and settles later with the second.
  const seen = [];
  const factorize = core.SparseLU.prototype.factorize;
  core.SparseLU.prototype.factorize = function (A, opts = {}) {
    seen.push(opts.enough !== undefined ? 'enough' : opts.limit !== undefined ? 'limit' : 'whole');
    return factorize.call(this, A, opts);
  };
  const tally = { took: 0, full: 0, settledLater: 0, fallbacks: 0, solves: 0, gpCheaper: 0 };
  const faults = [];
  const fault = (what) => { if (faults.length < 8) faults.push(what); };
  const sameBits = (x, y) => x.length === y.length && x.every((v, i) => Object.is(v, y[i]));
  const described = (m) => JSON.stringify(m.info);
  // One matrix's choice made lazily, from a pattern whose shape the other choices of this test
  // keep, and in full, from a copy no other has seen: the same LU, order, fill and pivots; then
  // six formations -- now and then a state of a block of its own with nothing on its diagonal,
  // a value that is no number, rows held -- each one's answer or refusal, and every solve, to
  // the bit. `other`, when given, is made from the same pattern and other values between the
  // lazy choice and its formations, as the solver's next start would be.
  const compare = (label, p, J0, opts, t, other = null) => {
    const at = seen.length;
    const lazy = core.iterationMatrix(p, J0, opts);
    const madeLazily = !seen.slice(at).some((k) => k !== 'enough');
    const whole = core.iterationMatrix(copyOf(p), J0, { ...opts, lazy: false });
    if (other) core.iterationMatrix(p, other, opts);
    if (described(lazy) !== described(whole)) {
      fault(`${label}: chose ${described(lazy)}; in full ${described(whole)}`);
      return;
    }
    const n = p.n;
    if (madeLazily && opts.mode !== 'sparse') {
      tally.took++;
      if (!/block/.test(lazy.info.ordering)) fault(`${label}: made lazily, and not the block LU`);
    } else if (opts.mode !== 'sparse' && lazy.info.lu !== 'dense') tally.full++;
    // The block LU made within its budget, and passed over all the same: the Gilbert-Peierls
    // LU is cheaper, which only its trial, made, can say.
    if (opts.mode === 'auto' && whole.info.lu === 'sparse') {
      const split = core.blockTriangular(p);
      if (split.nblocks > 1) {
        const bk = new core.BlockLU(p, split);
        bk.limit = 4e6;
        if (bk.factor(1e-3, J0, null, opts.mass ?? null)) tally.gpCheaper++;
      }
    }
    if (lazy.info.lu === 'dense') return;
    const diag = new Int32Array(n).fill(-1);
    for (let j = 0; j < n; j++) for (let k = p.colPtr[j]; k < p.colPtr[j + 1]; k++) if (p.rowIdx[k] === j) diag[j] = k;
    const before = seen.length;
    for (let step = 0; step < 6; step++) {
      const J = Float64Array.from(J0, (v) => v * (1 + 0.5 * normal()));
      const a = step === 0 ? 1e-3 : step % 2 === 0 ? 0.5 : 30;
      if (step === 2 && t % 2 === 0) {
        const i = between(0, n - 1);
        if (diag[i] >= 0 && !opts.mass) J[diag[i]] = 2;   // 1 - 0.5 * 2
      }
      if (step === 4 && t % 4 === 0) J[between(0, p.nnz - 1)] = NaN;
      const held = step === 3 && t % 3 === 1 ? Uint8Array.from({ length: n }, () => (uniform() < 0.1 ? 1 : 0)) : null;
      const w = step === 5 ? Float64Array.from({ length: n }, () => 10 ** between(-3, 3)) : null;
      const said = throws(() => lazy.form(a, J, w, held))?.message ?? '';
      const saidWhole = throws(() => whole.form(a, J, w, held))?.message ?? '';
      if (said !== saidWhole || described(lazy) !== described(whole)) {
        fault(`${label}, formation ${step + 1}: '${said}' ${described(lazy)}; in full '${saidWhole}' ${described(whole)}`);
        return;
      }
      if (said) continue;
      const b = Float64Array.from({ length: n }, normal);
      if (!sameBits(lazy.solve(b, new Float64Array(n)), whole.solve(b, new Float64Array(n)))) {
        fault(`${label}: the solve after formation ${step + 1}`);
        return;
      }
      tally.solves++;
    }
    tally.fallbacks += lazy.info.fallbacks;
    // Only the lazy one has anything left to settle; the full one's formations make whole
    // factorisations only.
    if (madeLazily && opts.mode !== 'sparse' && seen.slice(before).includes('limit')) tally.settledLater++;
  };

  for (let t = 1; t <= 300; t++) {
    const n = t % 10 === 0 ? between(200, 500) : between(2, 120);
    const p = madeUp(n, t % 6);
    for (const mode of ['auto', 'refactor', 'sparse']) {
      const mass = t % 3 === 0
        ? Float64Array.from({ length: n }, () => (t % 9 === 0 && uniform() < 0.2 ? 0 : 0.5 + uniform()))
        : null;
      // Now and then the dense LU's line low, or the matrix too big for it.
      const opts = { mode, mass, denseBelow: 0, denseFill: t % 4 === 1 ? 1e-3 : 0.15, ...(t % 11 === 0 ? { denseMaxBytes: 0 } : {}) };
      const J0 = Float64Array.from({ length: p.nnz }, () => normal() * (t % 5 === 0 ? 1e3 : 1));
      const other = t % 2 ? Float64Array.from(J0, (v, k) => v * 10 ** ((k % 13) - 6)) : null;
      compare(`case ${t} of ${n} states, ${mode}`, p, J0, opts, t, other);
    }
  }
  // Rings of cells, each block closed round on itself, now and then feeding the next, their
  // values spread over twelve orders of magnitude: here the Gilbert-Peierls LU in reverse
  // Cuthill-McKee's order can fill in less than a block LU made within its budget, so that only
  // its trial, made, says the block LU is not chosen.
  for (let t = 1; t <= 400; t++) {
    const n = between(100, 300), width = between(20, 64);
    const rows = [], cols = [];
    for (let j = 0; j < n; j++) {
      const b0 = j - (j % width), b1 = Math.min(n, b0 + width);
      rows.push(j); cols.push(j);
      rows.push(j + 1 < b1 ? j + 1 : b0); cols.push(j);
      if (b1 < n && uniform() < 0.2) { rows.push(b1); cols.push(j); }
    }
    const p = patternOf(n, rows, cols);
    const J0 = Float64Array.from({ length: p.nnz }, () => 10 ** between(-6, 6) * (uniform() < 0.5 ? -1 : 1));
    compare(`ring ${t} of ${n} states`, p, J0, { mode: 'auto', denseBelow: 0 }, t);
  }
  // A dense block of 240 states feeding a chain of 160: its block LU, 4,579,560 multiply-adds,
  // is past the budget though under the dense LU's n^3/12.
  {
    const n = 400, m = 240;
    const rows = [], cols = [];
    for (let j = 0; j < n; j++) {
      if (j < m) for (let i = 0; i < m; i++) { rows.push(i); cols.push(j); }
      else { rows.push(j); cols.push(j); }
      if (j >= m - 1 && j + 1 < n) { rows.push(j + 1); cols.push(j); }
    }
    const p = patternOf(n, rows, cols);
    const J0 = Float64Array.from({ length: p.nnz }, normal);
    const bk = new core.BlockLU(p);
    check('a dense block of 240 states: its block LU past the budget, under the dense LU\'s',
      bk.factor(1e-3, J0) && bk.ops > 4e6 && bk.ops <= 0.25 * n * n * n / 3, bk.ops);
    for (const mode of ['auto', 'refactor']) compare(`the dense block, ${mode}`, p, J0, { mode, denseBelow: 0 }, 1);
  }
  // Two dense blocks, of 14 states feeding 6: a block LU within its budget but over the dense
  // LU's n^3/12, where the searching factor fills in. Auto takes the dense LU.
  {
    const rows = [], cols = [];
    for (const [b0, size] of [[0, 14], [14, 6]]) {
      for (let j = b0; j < b0 + size; j++) for (let i = b0; i < b0 + size; i++) { rows.push(i); cols.push(j); }
    }
    rows.push(14); cols.push(13);
    const p = patternOf(20, rows, cols);
    const J0 = Float64Array.from({ length: p.nnz }, normal);
    const bk = new core.BlockLU(p);
    check('two dense blocks: their block LU past the dense LU\'s n^3/12, and the dense LU chosen',
      bk.factor(1e-3, J0) && bk.ops > 20 ** 3 / 12 && core.iterationMatrix(copyOf(p), J0, { denseBelow: 0, lazy: false }).info.lu === 'dense',
      bk.ops);
    compare('two dense blocks', p, J0, { mode: 'auto', denseBelow: 0 }, 1);
  }
  // Arrows in a row, each block a state that every other of the block reads and is read by,
  // each feeding the next: the block LU wins. Made at one start's values and then at another's
  // from the same pattern, the first settles on its own start's matrix when a value that is no
  // number sends it to the searching LU -- which fills in at the second's values and not at its
  // own, and a dense LU says otherwise than a sparse one of the same NaN.
  {
    const blocks = 6, s = 10, n = blocks * s;
    const rows = [], cols = [];
    for (let b = 0; b < blocks; b++) {
      const tip = b * s;
      for (let j = tip; j < tip + s; j++) {
        rows.push(j); cols.push(j);
        if (j !== tip) { rows.push(tip); cols.push(j); rows.push(j); cols.push(tip); }
      }
      if (b + 1 < blocks) { rows.push(tip + s); cols.push(tip + s - 1); }
    }
    const p = patternOf(n, rows, cols);
    const own = Float64Array.from({ length: p.nnz }, normal);
    const offDiagonal = new Uint8Array(p.nnz);
    for (let j = 0; j < n; j++) for (let k = p.colPtr[j]; k < p.colPtr[j + 1]; k++) offDiagonal[k] = p.rowIdx[k] !== j ? 1 : 0;
    const next = Float64Array.from(own, (v, k) => (offDiagonal[k] ? v * 1e6 : v));
    const fillAt = (values) => {
      const M = core.makeMiterBuilder(p).update(1e-3, values, null, null);
      const f = new core.SparseLU(n);
      f.factorize(M, { q: core.reverseCuthillMcKee(M) });
      const byRcm = f.singular ? Infinity : f.lnz + f.unz;
      f.factorize(M, { limit: byRcm });
      return Math.min(byRcm, f.singular || f.over ? Infinity : f.lnz + f.unz);
    };
    const [a, b] = [fillAt(own), fillAt(next)];
    const opts = { mode: 'auto', denseBelow: 0, denseFill: (a + b) / 2 / (n * n) };
    const at = seen.length;
    const first = core.iterationMatrix(p, own, opts);
    const lazily = !seen.slice(at).some((k) => k !== 'enough');
    core.iterationMatrix(p, next, opts);
    const whole = core.iterationMatrix(copyOf(p), own, { ...opts, lazy: false });
    const J = Float64Array.from(own);
    J[3] = NaN;
    const said = throws(() => first.form(0.5, J, null, null))?.message ?? '';
    const saidWhole = throws(() => whole.form(0.5, J, null, null))?.message ?? '';
    check('a matrix made at one start\'s values, then another from the same pattern: the first settles on its own start\'s',
      a < b && lazily && said !== '' && said === saidWhole, `fill ${a} and ${b}, made lazily ${lazily}: '${said}' against '${saidWhole}'`);
  }
  // Four small matrices, found among some 700,000 made up, on which a whole kept-pivot LU in
  // a column order costs less than the block LU, and Markowitz's does not: the choice in full
  // takes it, and the lazy one must not take the block LU without trying that order. Values
  // spread over twelve orders of magnitude, as the rings'.
  {
    const found = [
      ['reverse Cuthill-McKee columns', 6, [[0, 0], [2, 0], [4, 0], [5, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [1, 2], [2, 2], [3, 2], [4, 2], [5, 2], [1, 3], [3, 3], [0, 4], [2, 4], [3, 4], [4, 4], [5, 4], [5, 5]],
        [1e6, -1e-3, 1e-3, 0.1, 1e-5, 10, -1e5, 100, 1e5, 10, -1e4, 100, -1e4, -1e-3, -100, -1e-6, -0.1, -1000, -1e-4, 1, -1e-6, 1e-6]],
      ['reverse Cuthill-McKee columns', 9, [[0, 0], [2, 0], [7, 0], [1, 1], [4, 1], [8, 1], [2, 2], [3, 3], [0, 4], [4, 4], [6, 4], [1, 5], [4, 5], [5, 5], [0, 6], [6, 6], [5, 7], [7, 7], [8, 7], [4, 8], [5, 8], [8, 8]],
        [1e-4, 1e-5, -1e-5, 1e-5, 1e-4, -10, 1e-4, 10, -1e-3, -1e-4, -1e6, 10, -1000, 0.01, 1e6, 1, 1, 0.1, 1e-6, 0.1, -10, -1000]],
      ['natural columns', 8, [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1], [2, 2], [3, 2], [2, 3], [3, 3], [4, 3], [4, 4], [5, 4], [4, 5], [5, 5], [6, 5], [2, 6], [6, 6], [7, 6], [6, 7], [7, 7]],
        [1e4, 1e5, 100, -1e5, 1e-5, -1e4, 0.01, -1e6, 1e6, -1e5, -100, -1000, -1e-5, 10, 1e-3, 1e4, 100, 1e-3, -1e5, -1000]],
      ['natural columns', 10, [[0, 0], [1, 0], [1, 1], [2, 1], [1, 2], [2, 2], [3, 2], [2, 3], [3, 3], [4, 3], [3, 4], [4, 4], [5, 4], [5, 5], [6, 5], [6, 6], [7, 6], [6, 7], [7, 7], [8, 7], [8, 8], [9, 8], [9, 9]],
        [-1e4, 1e4, 1000, 1000, -1e4, -1e-3, -1e-6, 1e6, -1, 10, 1e6, -0.1, 0.1, 1e6, 1e-6, 1e-6, -1000, -1e-4, 10, -10, 1e5, 1e5, 0.1]],
    ];
    let taken = 0;
    for (const [order, n, pairs, values] of found) {
      const T = core.cscFromTriplets(n, n, Int32Array.from(pairs, ([i]) => i), Int32Array.from(pairs, ([, j]) => j), Float64Array.from(values));
      const p = { n, nnz: T.nnz, colPtr: T.colptr, rowIdx: T.rowind };
      const full = core.iterationMatrix(copyOf(p), T.values, { mode: 'refactor', denseBelow: 0, lazy: false });
      if (full.info.ordering === `${order}, threshold rows`) taken++;
      for (const mode of ['auto', 'refactor']) compare(`${order}, ${n} states, ${mode}`, p, T.values, { mode, denseBelow: 0 }, 1);
    }
    check('four matrices on which a whole kept-pivot LU in a column order costs less than the block LU',
      taken === found.length, `${taken} of ${found.length}`);
  }
  check('the choice made lazily is the choice made in full: the same LU, the same refusals, the same bits',
    faults.length === 0, faults.join('\n        '));
  check('  both ways taken, the late settling, and the Gilbert-Peierls LU over a block LU in budget',
    tally.took > 100 && tally.full > 50 && tally.settledLater > 10 && tally.fallbacks > 20 && tally.solves > 1000 && tally.gpCheaper > 0,
    JSON.stringify(tally));
  console.log(`      ${tally.took} made lazily, ${tally.full} in full, ${tally.settledLater} settled later, ${tally.fallbacks} fallbacks, ${tally.solves} solves; the Gilbert-Peierls LU cheaper than a block LU in budget ${tally.gpCheaper} times`);

  // What the choice keeps of a pattern is kept with a copy of it, and used only while the
  // pattern holds the same entries: rewritten in place, it is worked out afresh. Chains of
  // blocks, then the same arrays holding one block.
  {
    const n = 40;
    const chain = madeUp(n, 2);
    const J0 = Float64Array.from({ length: chain.nnz }, normal);
    const p = copyOf(chain);
    const first = core.iterationMatrix(p, J0, { denseBelow: 0 }).info.ordering;
    // The same number of entries in each column, now the rows from its own on, round the end:
    // every column reaches the next, and the matrix is one ring.
    for (let j = 0; j < n; j++) {
      const c = p.colPtr[j + 1] - p.colPtr[j];
      const rows = Array.from({ length: c }, (_, r) => (j + r) % n).sort((x, y) => x - y);
      rows.forEach((r, k) => { p.rowIdx[p.colPtr[j] + k] = r; });
    }
    const ringValues = Float64Array.from({ length: p.nnz }, normal);
    const after = core.iterationMatrix(p, ringValues, { denseBelow: 0 });
    const fresh = core.iterationMatrix(copyOf(p), ringValues, { denseBelow: 0 });
    const b = Float64Array.from({ length: n }, normal);
    after.form(0.5, ringValues, null, null);
    fresh.form(0.5, ringValues, null, null);
    check('a pattern rewritten in place is worked out afresh, not from what was kept of it',
      /block/.test(first) && described(after) === described(fresh) && !/block/.test(after.info.ordering)
        && sameBits(after.solve(b, new Float64Array(n)), fresh.solve(b, new Float64Array(n))),
      `${first}; then ${after.info.ordering} against ${fresh.info.ordering}`);
    // A pattern in plain arrays is never kept, and chooses as one in Int32Arrays does.
    const plain = { n, nnz: chain.nnz, colPtr: Array.from(chain.colPtr), rowIdx: Array.from(chain.rowIdx) };
    check('  and one in plain arrays chooses as the same in Int32Arrays',
      described(core.iterationMatrix(plain, J0, { denseBelow: 0 })) === described(core.iterationMatrix(copyOf(chain), J0, { denseBelow: 0 })));
  }
  core.SparseLU.prototype.factorize = factorize;
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) {
  console.log('failed:\n  ' + failures.join('\n  '));
  process.exit(1);
}

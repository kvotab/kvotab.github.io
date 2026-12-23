/* ==========================================================================
   distributions.html: ROOTS, MINIMA AND INTEGRALS

   The numerical tools the distributions fall back on where a formula runs
   out: Brent's root finder and minimiser, Nelder-Mead for several
   parameters, Newton's method for a square system, adaptive Gauss-Kronrod
   quadrature on a finite interval, and tanh-sinh quadrature over (0, 1),
   which copes with the endpoint singularities of an integral over a
   quantile function.
   ========================================================================== */

import { EPS } from './special.js';

/* ---- one variable --------------------------------------------------------- */

/**
 * A root of f between a and b, where f(a) and f(b) differ in sign
 * (Brent 1973, the zeroin algorithm). Returns NaN if they do not.
 */
export function brentRoot(f, a, b, opts = {}) {
  const xtol = opts.xtol ?? 0;
  const rtol = opts.rtol ?? 4 * EPS;
  const maxIter = opts.maxIter ?? 200;
  let fa = opts.fa ?? f(a);
  let fb = opts.fb ?? f(b);
  if (fa === 0) return a;
  if (fb === 0) return b;
  if (!((fa < 0 && fb > 0) || (fa > 0 && fb < 0))) return NaN;
  let c = a;
  let fc = fa;
  let d = b - a;
  let e = d;
  for (let it = 0; it < maxIter; it++) {
    if ((fb > 0 && fc > 0) || (fb < 0 && fc < 0)) {
      c = a; fc = fa; d = b - a; e = d;
    }
    if (Math.abs(fc) < Math.abs(fb)) {
      a = b; b = c; c = a;
      fa = fb; fb = fc; fc = fa;
    }
    const tol = 2 * rtol * Math.abs(b) + 0.5 * xtol;
    const m = 0.5 * (c - b);
    if (Math.abs(m) <= tol || fb === 0) return b;
    if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
      let p;
      let q;
      const s = fb / fa;
      if (a === c) {
        p = 2 * m * s;
        q = 1 - s;
      } else {
        const qq = fa / fc;
        const r = fb / fc;
        p = s * (2 * m * qq * (qq - r) - (b - a) * (r - 1));
        q = (qq - 1) * (r - 1) * (s - 1);
      }
      if (p > 0) q = -q; else p = -p;
      if (2 * p < Math.min(3 * m * q - Math.abs(tol * q), Math.abs(e * q))) {
        e = d;
        d = p / q;
      } else {
        d = m;
        e = m;
      }
    } else {
      d = m;
      e = m;
    }
    a = b;
    fa = fb;
    b += Math.abs(d) > tol ? d : (m > 0 ? tol : -tol);
    fb = f(b);
    if (Number.isNaN(fb)) return NaN;
  }
  return b;
}

/**
 * A root of an increasing function f, searched for outwards from x0 by
 * doubling steps until it is bracketed, within [lo, hi] (either infinite).
 */
export function rootIncreasing(f, x0, lo = -Infinity, hi = Infinity, scale = 1) {
  let a = x0;
  let fa = f(a);
  if (fa === 0) return a;
  let step = Math.max(Math.abs(scale), 1e-300);
  let b = a;
  let fb = fa;
  for (let i = 0; i < 2000; i++) {
    if (fa < 0) {
      b = a + step;
      if (b >= hi) b = Number.isFinite(hi) ? hi : b;
    } else {
      b = a - step;
      if (b <= lo) b = Number.isFinite(lo) ? lo : b;
    }
    fb = f(b);
    if (fb === 0 || (fa < 0) !== (fb < 0)) break;
    if (b === a) return a;
    a = b;
    fa = fb;
    step *= 2;
  }
  if (fb === 0) return b;
  return brentRoot(f, Math.min(a, b), Math.max(a, b),
    a < b ? { fa, fb } : { fa: fb, fb: fa });
}

/**
 * The minimum of f on [a, b] (Brent's parabolic interpolation with golden
 * sections). Returns { x, f }.
 */
export function brentMin(f, a, b, opts = {}) {
  const tol = opts.tol ?? 1e-10;
  const maxIter = opts.maxIter ?? 200;
  const cgold = 0.3819660112501051;
  let x = opts.x0 !== undefined ? opts.x0 : a + cgold * (b - a);
  let w = x;
  let v = x;
  let fx = f(x);
  let fw = fx;
  let fv = fx;
  let d = 0;
  let e = 0;
  for (let it = 0; it < maxIter; it++) {
    const xm = 0.5 * (a + b);
    const tol1 = tol * Math.abs(x) + 1e-300;
    const tol2 = 2 * tol1;
    if (Math.abs(x - xm) <= tol2 - 0.5 * (b - a)) break;
    let useGolden = true;
    if (Math.abs(e) > tol1) {
      let r = (x - w) * (fx - fv);
      let q = (x - v) * (fx - fw);
      let p = (x - v) * q - (x - w) * r;
      q = 2 * (q - r);
      if (q > 0) p = -p;
      q = Math.abs(q);
      const etemp = e;
      e = d;
      if (!(Math.abs(p) >= Math.abs(0.5 * q * etemp) || p <= q * (a - x) || p >= q * (b - x))) {
        d = p / q;
        const u = x + d;
        if (u - a < tol2 || b - u < tol2) d = xm - x >= 0 ? tol1 : -tol1;
        useGolden = false;
      }
    }
    if (useGolden) {
      e = x >= xm ? a - x : b - x;
      d = cgold * e;
    }
    const u = Math.abs(d) >= tol1 ? x + d : x + (d >= 0 ? tol1 : -tol1);
    const fu = f(u);
    if (fu <= fx) {
      if (u >= x) a = x; else b = x;
      v = w; fv = fw;
      w = x; fw = fx;
      x = u; fx = fu;
    } else {
      if (u < x) a = u; else b = u;
      if (fu <= fw || w === x) {
        v = w; fv = fw;
        w = u; fw = fu;
      } else if (fu <= fv || v === x || v === w) {
        v = u; fv = fu;
      }
    }
  }
  return { x, f: fx };
}

/* ---- several variables ------------------------------------------------------- */

/**
 * Nelder-Mead minimisation of f over R^n from x0. Values that are not
 * finite count as +Infinity, so a constraint can be written as "return
 * Infinity". The coefficients adapt to the dimension (Gao and Han 2012),
 * and the search restarts once from where it stopped, which catches a
 * simplex that collapsed early.
 *
 * Two options end a search sooner: `fTarget`, a value of f that is good
 * enough (the search stops on reaching it, restart included), and
 * `stall`, a number of iterations in which the best value must at least
 * halve (a round stops when it has not: the search is creeping toward a
 * minimum it never reaches, such as one at infinity).
 *
 * @returns {{x: number[], f: number, iterations: number, converged: boolean}}
 */
export function nelderMead(f, x0, opts = {}) {
  const n = x0.length;
  const ftol = opts.ftol ?? 1e-12;
  const xtol = opts.xtol ?? 1e-10;
  const maxIter = opts.maxIter ?? 400 * n;
  const restarts = opts.restarts ?? 1;
  const fTarget = opts.fTarget ?? -Infinity;
  const stall = opts.stall ?? 0;
  const fv = (x) => {
    const y = f(x);
    return Number.isFinite(y) ? y : Infinity;
  };
  const alpha = 1;
  const beta = n >= 3 ? 1 + 2 / n : 2;
  const gamma = n >= 3 ? 0.75 - 1 / (2 * n) : 0.5;
  const delta = n >= 3 ? 1 - 1 / n : 0.5;
  let best = { x: x0.slice(), f: fv(x0) };
  let total = 0;
  let converged = false;
  for (let round = 0; round <= restarts; round++) {
    const start = best.x;
    const steps = opts.steps || start.map((v) => (Math.abs(v) > 1e-8 ? 0.1 * Math.abs(v) : 0.1));
    const simplex = [{ x: start.slice(), f: best.f }];
    for (let i = 0; i < n; i++) {
      const x = start.slice();
      x[i] += steps[i] * (round ? 0.5 : 1);
      let fx = fv(x);
      if (fx === Infinity) {
        x[i] = start[i] - steps[i] * (round ? 0.5 : 1);
        fx = fv(x);
      }
      simplex.push({ x, f: fx });
    }
    converged = false;
    const trail = [];   // the best value at each iteration of this round, for `stall`
    for (let it = 0; it < maxIter; it++, total++) {
      simplex.sort((p, q) => p.f - q.f);
      const fBest = simplex[0].f;
      const fWorst = simplex[n].f;
      if (fBest <= fTarget) { converged = true; break; }
      if (stall) {
        trail.push(fBest);
        if (trail.length > stall && !(fBest <= 0.5 * trail[trail.length - 1 - stall])) break;
      }
      let size = 0;
      for (let i = 1; i <= n; i++) {
        for (let j = 0; j < n; j++) {
          size = Math.max(size, Math.abs(simplex[i].x[j] - simplex[0].x[j]) / (Math.abs(simplex[0].x[j]) + 1e-8));
        }
      }
      if (Math.abs(fWorst - fBest) <= ftol * (Math.abs(fBest) + 1e-30) && size <= xtol) { converged = true; break; }
      if (fBest === Infinity) break;
      const centroid = new Array(n).fill(0);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) centroid[j] += simplex[i].x[j] / n;
      const worst = simplex[n];
      const at = (t) => centroid.map((c, j) => c + t * (worst.x[j] - c));
      const xr = at(-alpha);
      const fr = fv(xr);
      if (fr < simplex[0].f) {
        const xe = at(-alpha * beta);
        const fe = fv(xe);
        simplex[n] = fe < fr ? { x: xe, f: fe } : { x: xr, f: fr };
      } else if (fr < simplex[n - 1].f) {
        simplex[n] = { x: xr, f: fr };
      } else {
        const outside = fr < worst.f;
        const xc = outside ? at(-alpha * gamma) : at(gamma);
        const fc = fv(xc);
        if (fc < (outside ? fr : worst.f)) {
          simplex[n] = { x: xc, f: fc };
        } else {
          for (let i = 1; i <= n; i++) {
            const x = simplex[i].x.map((v, j) => simplex[0].x[j] + delta * (v - simplex[0].x[j]));
            simplex[i] = { x, f: fv(x) };
          }
        }
      }
    }
    simplex.sort((p, q) => p.f - q.f);
    const improved = simplex[0].f < best.f;
    if (simplex[0].f <= best.f) best = { x: simplex[0].x.slice(), f: simplex[0].f };
    if (round > 0 && !improved) break;
    if (best.f <= fTarget) break;
  }
  return { x: best.x, f: best.f, iterations: total, converged };
}

/**
 * Newton's method with a finite-difference Jacobian for F(z) = 0, F from
 * R^n to R^n, with step halving while the residual grows.
 *
 * @returns {{x: number[], norm: number}}
 */
export function newtonSystem(F, z0, opts = {}) {
  const n = z0.length;
  const maxIter = opts.maxIter ?? 50;
  const tol = opts.tol ?? 1e-13;
  let z = z0.slice();
  let r = F(z);
  let norm = Math.hypot(...r);
  for (let it = 0; it < maxIter && Number.isFinite(norm) && norm > tol; it++) {
    const J = [];
    for (let j = 0; j < n; j++) {
      const h = 1e-7 * Math.max(Math.abs(z[j]), 1e-3);
      const zp = z.slice();
      zp[j] += h;
      const rp = F(zp);
      for (let i = 0; i < n; i++) {
        if (!J[i]) J[i] = new Array(n);
        J[i][j] = (rp[i] - r[i]) / h;
      }
    }
    const step = solveLinear(J, r.map((v) => -v));
    if (!step) break;
    let t = 1;
    let accepted = false;
    for (let k = 0; k < 30; k++) {
      const zn = z.map((v, j) => v + t * step[j]);
      const rn = F(zn);
      const nn = Math.hypot(...rn);
      if (Number.isFinite(nn) && nn < norm) {
        z = zn; r = rn; norm = nn;
        accepted = true;
        break;
      }
      t *= 0.5;
    }
    if (!accepted) break;
  }
  return { x: z, norm };
}

/** Gaussian elimination with partial pivoting; null if singular. */
export function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let i = col + 1; i < n; i++) if (Math.abs(M[i][col]) > Math.abs(M[piv][col])) piv = i;
    if (!(Math.abs(M[piv][col]) > 1e-300)) return null;
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let i = col + 1; i < n; i++) {
      const fct = M[i][col] / M[col][col];
      for (let j = col; j <= n; j++) M[i][j] -= fct * M[col][j];
    }
  }
  const x = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = s / M[i][i];
  }
  return x;
}

/** The inverse of a small symmetric matrix, or null. */
export function invertMatrix(A) {
  const n = A.length;
  const cols = [];
  for (let j = 0; j < n; j++) {
    const e = new Array(n).fill(0);
    e[j] = 1;
    const c = solveLinear(A, e);
    if (!c) return null;
    cols.push(c);
  }
  return A.map((_, i) => cols.map((c) => c[i]));
}

/**
 * The Hessian of f at x by central differences, with steps scaled to each
 * coordinate.
 */
export function hessian(f, x, rel = 1e-4) {
  const n = x.length;
  const h = Array.isArray(rel) ? rel.slice() : x.map((v) => rel * Math.max(Math.abs(v), 1e-2));
  const f0 = f(x);
  const H = Array.from({ length: n }, () => new Array(n).fill(0));
  const at = (di, si, dj, sj) => {
    const y = x.slice();
    y[di] += si * h[di];
    if (dj >= 0) y[dj] += sj * h[dj];
    return f(y);
  };
  for (let i = 0; i < n; i++) {
    H[i][i] = (at(i, 1, -1, 0) - 2 * f0 + at(i, -1, -1, 0)) / (h[i] * h[i]);
    for (let j = 0; j < i; j++) {
      const v = (at(i, 1, j, 1) - at(i, 1, j, -1) - at(i, -1, j, 1) + at(i, -1, j, -1)) / (4 * h[i] * h[j]);
      H[i][j] = v;
      H[j][i] = v;
    }
  }
  return H;
}

/* ---- integrals -------------------------------------------------------------------- */

const GK_X = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851,
  0.864864423359769072789712788640926, 0.741531185599394439863864773280788,
  0.586087235467691130294144845693013, 0.405845151377397166906606412076961,
  0.207784955007898467600689403773245, 0];
const GK_WK = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204,
  0.104790010322250183839876322541518, 0.140653259715525918745189590510238,
  0.169004726639267902826583426598550, 0.190350578064785409913256402421014,
  0.204432940075298892414161999234649, 0.209482141084727828012999174891714];
const GK_WG = [0, 0.129484966168869693270611432679082, 0, 0.279705391489276667901467771423780,
  0, 0.381830050505118944950369775488975, 0, 0.417959183673469387755102040816327];

function gk15(f, a, b) {
  const c = 0.5 * (a + b);
  const h = 0.5 * (b - a);
  const fc = f(c);
  let k = fc * GK_WK[7];
  let g = fc * GK_WG[7];
  for (let i = 0; i < 7; i++) {
    const dx = h * GK_X[i];
    const s = f(c - dx) + f(c + dx);
    k += GK_WK[i] * s;
    g += GK_WG[i] * s;
  }
  return { value: k * h, error: Math.abs((k - g) * h) };
}

/**
 * The integral of f over [a, b] by adaptive Gauss-Kronrod (7-15), always
 * splitting the interval with the largest error estimate.
 */
export function integrate(f, a, b, opts = {}) {
  if (a === b) return 0;
  if (a > b) return -integrate(f, b, a, opts);
  const atol = opts.atol ?? 1e-13;
  const rtol = opts.rtol ?? 1e-10;
  const maxIntervals = opts.maxIntervals ?? 400;
  const first = gk15(f, a, b);
  const pieces = [{ a, b, ...first }];
  let total = first.value;
  let error = first.error;
  while (error > Math.max(atol, rtol * Math.abs(total)) && pieces.length < maxIntervals) {
    let worst = 0;
    for (let i = 1; i < pieces.length; i++) if (pieces[i].error > pieces[worst].error) worst = i;
    const p = pieces[worst];
    const m = 0.5 * (p.a + p.b);
    if (m <= p.a || m >= p.b) break;
    const left = gk15(f, p.a, m);
    const right = gk15(f, m, p.b);
    pieces.splice(worst, 1, { a: p.a, b: m, ...left }, { a: m, b: p.b, ...right });
    total = 0;
    error = 0;
    for (const q of pieces) { total += q.value; error += q.error; }
  }
  return total;
}

/**
 * Integrals over (0, 1) of a vector of integrands at once, by tanh-sinh
 * quadrature: f(u, 1 - u) returns an array, every element of which is
 * integrated. f gets both u and its complement, computed separately, so
 * that a quantile function can use its upper-tail form near 1 where 1 - u
 * is not representable; endpoint singularities that are integrable (a
 * quantile function at 0 or 1, a logarithm) are what the method is for.
 * The levels are refined until every element has settled (relative to the
 * largest of its own magnitude and `scale[i]`). `breaks` splits (0, 1)
 * where the integrand has a kink or a jump (a quantile function at a
 * density's corner), so that each piece is smooth inside, which is what
 * the method needs. The last points are 1e-275 from the ends, still a
 * double; what a moment that hardly exists has beyond them (the mean of a
 * Pareto tail of 1.01) is added by the power it goes to the end with.
 */
export function integrate01Vec(f, dims, opts = {}) {
  const cuts = [0, ...(opts.breaks || []).filter((b) => b > 1e-12 && b < 1 - 1e-12).sort((a, b) => a - b), 1];
  return overPieces({ cuts, unit: true }, f, dims, opts);
}

/**
 * Integrals over [cuts[0], cuts[n]] of a vector of integrands at once,
 * f(x) giving them, piece by piece between the increasing cuts, by the same
 * rule, or with `smooth` set by a few nodes in each piece and in the halves
 * of those where they are not enough. With `weights`, one for each piece, f
 * counts so many times there, and is given it as its third argument; a piece
 * of no weight is left out.
 */
export function integrateCutsVec(f, cuts, dims, opts = {}) {
  return overPieces({ cuts, weights: opts.weights }, f, dims, opts);
}

/* As good as the ends of a piece, and inside it. */
const END = 1e-6;

/* A rule on (0, 1) from half its nodes and their weights: the nodes from either end, their weights, what each adds to
   the coefficients of `orders` in the integrand's sum of Legendre polynomials, and its part in what the polynomial
   through them all is at the two ends (none for a rule with nodes there). The first order that the rule has wrong is
   `steps` steps on from the last of `orders`, of two orders each where there are four of them, of one where three. */
function ruleOf(half, orders, steps) {
  const legendre = (k, x) => { let [p, q] = [1, x]; for (let j = 1; j < k; j++) [p, q] = [q, ((2 * j + 1) * x * q - j * p) / (j + 1)]; return q; };
  const all = half.flatMap(([t, w]) => [[t, 1 - t, w], [1 - t, t, w]]);
  const at = (x, t) => all.reduce((s, [v]) => (v === t ? s : s * (x - v) / (t - v)), 1);
  return {
    t: all.map(([t]) => t), tc: all.map(([, tc]) => tc), w: all.map(([, , w]) => w), first: half[0][0], orders: orders.length, steps,
    terms: all.map(([t, , w]) => orders.map((k) => (2 * k + 1) * w * legendre(k, 2 * t - 1))),
    ends: half[0][0] > END ? all.map(([t]) => [at(END, t), at(1 - END, t)]) : null,
  };
}
/* Gauss and Legendre's with eight nodes, and Lobatto's with four, of which two are the ends, or as good as: the weights
   are those that nodes there have. */
const GAUSS = ruleOf([[0.019855071751231884, 0.05061426814518813], [0.10166676129318664, 0.11119051722668724], [0.2372337950418355, 0.15685332293894364], [0.4082826787521751, 0.181341891689181]], [4, 5, 6, 7], 5);
const OUTER = 1 / 15 / ((1 - 2 * END) ** 2 - 0.2);
const LOBATTO = ruleOf([[END, OUTER], [0.5 - Math.sqrt(0.05), 0.5 - OUTER]], [1, 2, 3], 4);

/* The integrals over one piece by a rule, and how far off each may be, into
   `values` and `offs` from `to` on: the highest terms of the integrand there,
   and what is left of them where the rule goes wrong, at the rate at which
   they fall (if they fall slowly, as at a corner, that is no rate to go by:
   then what is left after one step more). A corner or a jump between an end
   and the node next to it is in no term, but the integrand is then not at the
   end what the nodes make it. What the rounding of the integrand can make of
   any of that is nothing. */
function byRule(rule, [a, b, rest, weight], f, dims, { size, sums, missed }, values, offs, to) {
  const len = b - a;
  /* one so short that a value next to an end is the end has no room for a corner */
  const short = len <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));
  const { t, tc, w, steps, first, orders, terms, ends } = short ? GAUSS : rule;
  for (const work of [size, sums, missed]) work.fill(0);
  for (let i = 0; i < t.length; i++) {
    const vals = f(a + len * t[i], rest + len * tc[i], weight);
    for (let k = 0; k < dims; k++) {
      const v = len * weight * vals[k];
      if (!Number.isFinite(v)) continue;
      values[to + k] += w[i] * v;
      size[k] += w[i] * Math.abs(v);
      for (let j = 0; j < orders; j++) sums[4 * k + j] += terms[i][j] * v;
      if (ends) { missed[2 * k] += ends[i][0] * v; missed[2 * k + 1] += ends[i][1] * v; }
    }
  }
  if (ends && !short) {
    for (let i = 0; i < 2; i++) {
      const vals = i ? f(b - len * END, rest + len * END, weight) : f(a + len * END, rest + len * (1 - END), weight);
      for (let k = 0; k < dims; k++) missed[2 * k + i] = Math.abs(len * weight * vals[k] - missed[2 * k + i]);
    }
  } else missed.fill(0);
  for (let k = 0; k < dims; k++) {
    const term = (j) => Math.abs(sums[4 * k + j]);
    /* two by two; of three, the middle one may by chance be next to nothing */
    const high = orders === 4 ? term(2) + term(3) : Math.max(term(1), term(2));
    const fall = orders === 4 ? high / (term(0) + term(1)) : Math.max(term(1) / term(0), Math.sqrt(term(2) / term(0)));
    const rate = fall < 1 ? fall : 1;
    let e = high * rate ** (rate < 0.05 ? steps : 1);
    for (let i = 0; i < 2; i++) { const d = missed[2 * k + i]; if (d > 10 * high * rate && d < Infinity) e = Math.max(e, first * d); }
    offs[to + k] = e > 1e-12 * size[k] ? e : 0;
  }
}

/* The integrals over `count` pieces, many, or few within which little
   changes: a few nodes in each, and as many in either half of one where they
   are not enough (a corner of the integrand, a logarithm at 0). There are
   only so many halvings, and the pieces that are off by most come first, so
   that what no halving settles does not take them from what one does. */
function byPieces(piece, count, f, dims, rtol, scale) {
  const work = { size: new Float64Array(dims), sums: new Float64Array(4 * dims), missed: new Float64Array(2 * dims) };
  /* what one piece may be off by, for the errors of all to come to rtol */
  const each = rtol / Math.sqrt(count);
  /* over the pieces that are done, and those that are not */
  const sum = new Float64Array(dims);
  const open = [];
  const look = (rule, n, at) => {
    const values = new Float64Array(n * dims);
    const offs = new Float32Array(n * dims);
    const whole = sum.slice();
    for (const { value } of open) for (let k = 0; k < dims; k++) whole[k] += value[k];
    for (let i = 0; i < n; i++) {
      byRule(rule, at(i), f, dims, work, values, offs, i * dims);
      for (let k = 0; k < dims; k++) whole[k] += values[i * dims + k];
    }
    const limit = Array.from(whole, (v, k) => each * Math.max(Math.abs(v), scale[k]) || 1e-300);
    for (let i = 0; i < n; i++) {
      let by = 0;
      for (let k = 0; k < dims; k++) by = Math.max(by, offs[i * dims + k] / limit[k]);
      if (by > 1) open.push({ by, piece: at(i), value: values.slice(i * dims, (i + 1) * dims) });
      else for (let k = 0; k < dims; k++) sum[k] += values[i * dims + k];
    }
  };
  look(count > 1000 ? LOBATTO : GAUSS, count, piece);
  for (let left = 4000; open.length && left > 0;) {
    const n = Math.min(open.length, Math.ceil(left / 4));
    if (n < open.length) open.sort((p, q) => q.by - p.by);
    left -= n;
    const halves = open.splice(0, n).flatMap(({ piece: [a, b, rest, weight] }) => {
      const m = (a + b) / 2;
      return [[a, m, rest + (b - m), weight], [m, b, rest, weight]];
    });
    look(GAUSS, halves.length, (i) => halves[i]);
  }
  for (const { value } of open) for (let k = 0; k < dims; k++) sum[k] += value[k];
  return sum;
}

/* The integrals over the pieces between the cuts, each with the weight f has
   there; `unit` says that they are of (0, 1), and what is left above a piece
   is then known too. A few are refined all together; many (data joined by
   lines), and those said to be `smooth`, one by one, except the two at the
   ends of (0, 1), where the integrand may have no bound. */
const MANY = 40;
/* The last node of the rule, and where what is beyond it ends; and minus the
   logarithm of what is left to the end of a piece at a node. */
const LAST = 6;
const FAR = 20;
const left = (t) => Math.PI * Math.sinh(t);

function overPieces({ cuts, weights, unit = false }, f, dims, opts) {
  const rtol = opts.rtol ?? 1e-10;
  const scale = opts.scale || new Array(dims).fill(0);
  const piece = (i) => [cuts[i], cuts[i + 1], unit ? 1 - cuts[i + 1] : 0, weights ? weights[i] : 1];
  const all = [];
  for (let i = 0; i + 1 < cuts.length; i++) if (cuts[i + 1] > cuts[i] && !(weights && !(weights[i] > 0))) all.push(i);
  if (!all.length) return new Array(dims).fill(0);
  let pieces = all;
  let settled = null;
  if (opts.smooth || all.length > MANY) {
    pieces = unit ? [all[0], ...(all.length > 1 ? [all[all.length - 1]] : [])] : [];
    const inside = unit ? all.slice(1, -1) : all;
    settled = byPieces((i) => piece(inside[i]), inside.length, f, dims, rtol, scale);
    if (!pieces.length) return Array.from(settled);
  }
  pieces = pieces.map(piece);
  let h = 0.5;
  const sum = new Float64Array(dims);
  const add = (vals, w) => {
    for (let i = 0; i < dims; i++) {
      const v = w * vals[i];
      if (Number.isFinite(v)) sum[i] += v;
    }
  };
  /* a node t of (0, 1) and its complement, in each piece [a, b]: what the integrands are there */
  const at = (t, tc, w) => pieces.map(([a, b, rest, weight]) => {
    const len = b - a;
    const vals = f(a + len * t, rest + len * tc, weight);
    add(vals, w * len * weight);
    return vals;
  });
  at(0.5, 0.5, Math.PI / 4);
  const term = (t) => {
    const s = 0.5 * Math.PI * Math.sinh(t);
    const e = Math.exp(-2 * s);
    const small = e / (1 + e);
    const large = 1 / (1 + e);
    const w = Math.PI * Math.cosh(t) * e / ((1 + e) * (1 + e));
    return [at(small, large, w), at(large, small, w)];
  };
  const first = [];
  for (let k = 1; k * h <= LAST; k++) first.push(term(k * h));
  /* one that goes to an end like what is left to it to a power near -1 has more beyond the last node than rounding:
     there it goes on as it went from the node before to that one */
  const [before, last] = first.slice(-2);
  const onward = [];
  last.forEach((ends, side) => ends.forEach((vals, i) => vals.forEach((v, k) => {
    const power = Math.log(v / before[side][i][k]) / (left(LAST) - left(LAST - h));
    const [a, b, , weight] = pieces[i];
    if (power < 1 && (1 - power) * left(LAST) < 36) onward.push({ k, power, v: v * (b - a) * weight });
  })));
  const beyond = (t) => { for (const { k, power, v } of onward) sum[k] += v * Math.PI * Math.cosh(t) * Math.exp((power - 1) * left(t) - power * left(LAST)); };
  const end = onward.length ? FAR : LAST;
  for (let k = LAST / h + 1; k * h <= end; k++) beyond(k * h);
  let estimate = Array.from(sum, (v) => v * h);
  for (let level = 1; level <= 8; level++) {
    h /= 2;
    for (let k = 1; k * h <= end; k += 2) (k * h <= LAST ? term : beyond)(k * h);
    const next = Array.from(sum, (v) => v * h);
    let done = true;
    for (let i = 0; i < dims; i++) {
      const whole = settled ? next[i] + settled[i] : next[i];
      if (Math.abs(next[i] - estimate[i]) > rtol * Math.max(Math.abs(whole), scale[i])) done = false;
    }
    estimate = next;
    if (done && level >= 2) break;
  }
  return settled ? estimate.map((v, i) => v + settled[i]) : estimate;
}

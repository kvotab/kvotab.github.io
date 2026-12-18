/**
 * A variable-order, variable-step integrator for stiff systems, built on the
 * numerical differentiation formulas (NDFs) of orders one to five, with the
 * backward differentiation formulas (BDFs) as the special case of every
 * kappa set to zero. It integrates M·y' = f(t, y) for a diagonal mass matrix
 * M of ones and zeros -- an algebraic variable has a zero -- which with M the
 * identity is the ordinary y' = f(t, y).
 *
 * WHAT THE METHOD IS. Both families fit a polynomial through the most recent
 * k+1 solution values and ask that its derivative at the new time equal the
 * right-hand side there. Written in backward differences of the solution,
 * that is
 *
 *     sum_{m=1..k} (1/m) ∇^m y_{n+1}  -  h f(t_{n+1}, y_{n+1})  =  0
 *
 * for the BDF of order k, and the NDF adds a multiple of the predictor's
 * miss, kappa·gamma_k·(y_{n+1} - y⁰_{n+1}), which buys a smaller error
 * constant at a slight cost in stability: L. F. Shampine and M. W. Reichelt,
 * "The MATLAB ODE Suite", SIAM J. Sci. Comput. 18(1) 1-22 (1997), section 2,
 * give the kappa values used here and the error estimate; E. Hairer and G.
 * Wanner, *Solving Ordinary Differential Equations II*, 2nd ed., Springer
 * (1996), chapter V, are the source for the backward-difference formulation
 * and for the order and step-size strategy. The step size is held constant
 * for as long as the error test allows, and the difference table is rescaled
 * when it changes, which is the quasi-constant-step arrangement.
 *
 * HOW THIS FILE IS ARRANGED. The integrator is a driver over four parts, each
 * of which can be read on its own:
 *
 *   DifferenceTable    the columns ∇^j y_n, the predictor read off them, the
 *                      corrector's history term, and the two linear maps that
 *                      re-express them at another step size or another
 *                      endpoint. One of those maps is also the interpolant.
 *   Weighting          the norm every test is measured in -- per state
 *                      against max(|y|, abstol/rtol), or over the whole
 *                      vector with norm control.
 *   jacobianSource     the shapes df/dy may be handed over in, and a
 *   Differencer        differenced one for when it is not, or when what was
 *                      handed over declines a point.
 *   iterationMatrix    Mass - (h/l_k)·J, held and factorised densely or in
 *                      CSC, whichever measured fill says is cheaper: see
 *                      ../core/sparse.js.
 *
 * THREE THINGS BEYOND THE PUBLISHED METHOD, each here because a model needed
 * it:
 *
 *   a constraint that binds   `nonNegative` states are integrated as the
 *                             projected system: where such a state is at zero
 *                             and its equations push it lower, its derivative
 *                             is held at zero and its row of the Jacobian
 *                             with it. The run reports every projection and,
 *                             per state, every step it was held through.
 *                             Rows the caller holds with such a state
 *                             (`heldWith`) are held with it and put onto zero
 *                             with it.
 *   a Jacobian that declines  a supplied df/dy may answer null at a point --
 *                             an entry that is not finite there -- and that
 *                             one evaluation is differenced instead.
 *   a stall                   a run that accepts steps but covers none of
 *                             the interval says so and stops, rather than
 *                             grinding until the tab is closed.
 *
 * ONE INTEGRATOR FOR THREE PAGES. facsimile.html and rtm.html run it through
 * facsimile-solver.js, Kompartment through its variable-order.js. Where the
 * pages were tuned apart -- how many Newton iterations a step must take, how
 * many steps at the floor may fail, whether the Newton system is scaled, when
 * a dense LU is cheaper -- the difference is an option here, and each page
 * passes its own. resources/js/ode/README.md lists them.
 *
 * Shared by facsimile.html, rtm.html and Kompartment. The source is
 * resources/js/ode/ in the site; scripts/build-solvers.mjs copies it into
 * kompartment/src/ode/ and builds resources/js/ode-core.js from it. See
 * resources/js/ode/README.md.
 */

import { EPS } from '../core/linalg.js';
import { iterationMatrix, colourColumns, differenceIncrement, differenceJacobian, DENSE_BELOW, DENSE_FILL } from '../core/sparse.js';
import { locateCrossing } from '../core/events.js';

/** The highest order offered. The NDFs above five are not stable enough to be worth having. */
export const MAX_ORDER = 5;

/**
 * kappa_k for k = 1..5: the NDF's departure from the BDF of the same order,
 * as published. The BDFs are the same formulas with every kappa zero.
 */
const KAPPA = [-0.185, -1 / 9, -0.0823, -0.0415, 0];

/** gamma_k = sum_{j=1..k} 1/j: the coefficient the corrector puts on ∇^{k+1}. */
const GAMMA = [1, 3 / 2, 11 / 6, 25 / 12, 137 / 60];

/** At most this many Newton iterations per attempt at a step. */
const NEWTON_MAX = 4;
/** The Newton error allowed, as a fraction of rtol, so the error test reads a converged corrector. */
const NEWTON_TOL = 0.3;
/** A contraction rate at or above this is not converging. */
const RATE_LIMIT = 0.9;
/** The smallest contraction rate believed, so one good step cannot vouch for every later one. */
const RATE_FLOOR = 0.02;
/**
 * The same floor where the Jacobian is exact and constant -- a linear model,
 * said so by the caller (`stateFree` and `constant`): one iteration solves
 * the step's equations to round-off, and the rate measured is round-off too,
 * so a step stops after one iteration where the floor above would ask for two.
 */
const EXACT_RATE_FLOOR = 1e-6;
/** A correction this far under rtol is converged whatever its rate says. */
const CONVERGED_FLOOR = 1e-3;

/** Safety on the step the error estimate allows, at this order and at the neighbours. */
const SAFETY = 0.8;
const SAFETY_LOWER = 0.75;
const SAFETY_HIGHER = 0.7;
/** The step may not grow by more than this in one change. */
const MAX_GROWTH = 10;
/** Cut on a Newton iteration that will not converge at a fresh Jacobian. */
const NEWTON_CUT = 0.25;

/**
 * The stall guard. Covering almost none of the interval is not on its own
 * evidence of a stall -- a violent initial transient legitimately crawls, and
 * then recovers as the step grows -- so both have to hold: no ground covered
 * over the window, and no larger step than a window ago. The window is the
 * `stallWindow` option; facsimile.html's runs pass 4000.
 */
const STALL_WINDOW_STEPS = 2000;
const STALL_SPAN_FRACTION = 1e-10;

/**
 * Steps accepted in a row without meeting the error test because the step
 * could not be cut any further. One is a discontinuity being crossed; twenty
 * is a run that will never meet its tolerances. The `belowTolRun` option
 * replaces it.
 */
const MAX_BELOW_TOLERANCE = 20;

/** The accepted steps kept for a failure report. */
const TRACE_STEPS = 12;

/**
 * How this solver fails, for the caller to read off `code` rather than off
 * the words:
 *
 *   'span'       the start and end times are equal
 *   'tolerance'  cannot meet the error test without a step below the floor
 *   'nonfinite'  a state, a derivative or the error estimate is not a number
 *   'singular'   the iteration matrix cannot be factorised
 *   'stalled'    accepted steps that cover none of the interval
 *   'steps'      more steps than the budget allows
 *   'jacobian'   the Jacobian option is not a shape this solver accepts
 *   'aborted'    `onStep` asked for the run to stop
 *
 * An error thrown from inside the run also carries `trace` (the last accepted
 * steps), `lastT`, `lastY` and `stats`, for a report of where it happened.
 */
export class SolverError extends Error {
	constructor(code, message, t) {
		super(message);
		this.name = 'SolverError';
		this.code = code;
		this.t = t;
	}
}

/** Kompartment's name for it: its variable-order.js reads `code` off it. */
export const NdfFailure = SolverError;

/* ------------------------------------------------------------------------ *
 * Small numerics
 * ------------------------------------------------------------------------ */

/** The spacing of doubles at `x`. */
function ulp(x) {
	const a = Math.abs(x);
	if (!(a > 0)) return Number.MIN_VALUE;
	return 2 ** Math.max(Math.floor(Math.log2(a)) - 52, -1074);
}

/** The smallest step that moves the clock at `t`. */
function stepFloor(t) {
	return 16 * ulp(t);
}

/**
 * The Newton backward-difference basis at `s` steps past the table's end:
 * c_0 = 1 and c_j = c_{j-1}·(s + j - 1)/j, so that a polynomial through
 * equally spaced points reads sum_j c_j(s)·∇^j y at s.
 */
function basisAt(s, k, out) {
	out[0] = 1;
	for (let j = 1; j <= k; j++) out[j] = out[j - 1] * ((s + j - 1) / j);
	return out;
}

/** Binomial coefficient, for the small integers this file needs. */
function choose(n, r) {
	let v = 1;
	for (let i = 1; i <= r; i++) v = (v * (n - r + i)) / i;
	return v;
}

/**
 * The linear map that re-expresses backward differences of a degree-k
 * polynomial on another grid.
 *
 * The new grid ends `sEnd` old steps past the table's end and has a spacing
 * of `ratio` old steps. The new m-th difference is the alternating sum of the
 * polynomial's values at the new points, and each value is read through the
 * basis above, so the whole map is a (k+1)×(k+1) matrix with T[m][j] = 0 for
 * j < m -- an m-th difference of a polynomial of lower degree is zero, and it
 * is written as exactly that rather than left to rounding.
 *
 * `sEnd = 0` is a change of step size in place; `sEnd < 0` is what an event
 * inside the step asks for, where the table has to end at the event instead.
 */
function regridMatrix(k, sEnd, ratio) {
	const T = new Array(k + 1);
	const c = new Float64Array(k + 1);
	const values = new Array(k + 1);
	for (let i = 0; i <= k; i++) values[i] = Float64Array.from(basisAt(sEnd - i * ratio, k, c));
	for (let m = 0; m <= k; m++) {
		const row = new Float64Array(k + 1);
		for (let j = m; j <= k; j++) {
			let acc = 0;
			for (let i = 0; i <= m; i++) acc += (i % 2 ? -1 : 1) * choose(m, i) * values[i][j];
			row[j] = acc;
		}
		T[m] = row;
	}
	return T;
}

/* ------------------------------------------------------------------------ *
 * The difference table
 * ------------------------------------------------------------------------ */

/**
 * The backward differences of the solution at the current point: `cols[j]`
 * holds ∇^j y_n for every state, with `cols[0]` the state itself. Columns run
 * to maxOrder + 2, since choosing an order needs the difference one above the
 * order in use, and forming that needs the one above again.
 */
class DifferenceTable {
	constructor(neq, maxOrder) {
		this.neq = neq;
		this.cols = new Array(maxOrder + 3);
		for (let j = 0; j < this.cols.length; j++) this.cols[j] = new Float64Array(neq);
		this._scratch = new Float64Array(neq);
		this._basis = new Float64Array(maxOrder + 3);
	}

	/** The table at the start: the state, and h·y' as its first difference. */
	start(y, hf) {
		this.cols[0].set(y);
		this.cols[1].set(hf);
		for (let j = 2; j < this.cols.length; j++) this.cols[j].fill(0);
	}

	/** The state itself. */
	get y() {
		return this.cols[0];
	}

	/** The order-k predictor, sum_{j=0..k} ∇^j y_n. */
	predict(k, out) {
		const c = this.cols;
		const n = out.length;
		// One pass over the states for the orders the formulas have, each sum
		// taken in the order a pass per difference takes it.
		const c0 = c[0], c1 = c[1], c2 = c[2], c3 = c[3], c4 = c[4], c5 = c[5];
		switch (k) {
		case 1: for (let i = 0; i < n; i++) out[i] = c0[i] + c1[i]; return out;
		case 2: for (let i = 0; i < n; i++) out[i] = c0[i] + c1[i] + c2[i]; return out;
		case 3: for (let i = 0; i < n; i++) out[i] = c0[i] + c1[i] + c2[i] + c3[i]; return out;
		case 4: for (let i = 0; i < n; i++) out[i] = c0[i] + c1[i] + c2[i] + c3[i] + c4[i]; return out;
		case 5: for (let i = 0; i < n; i++) out[i] = c0[i] + c1[i] + c2[i] + c3[i] + c4[i] + c5[i]; return out;
		default:
		}
		out.set(c[0]);
		for (let j = 1; j <= k; j++) {
			const col = c[j];
			for (let i = 0; i < out.length; i++) out[i] += col[i];
		}
		return out;
	}

	/**
	 * The corrector's history term, sum_{j=1..k} gamma_j ∇^j y_n: what the
	 * order-k formula's left-hand side comes to before the new value is known,
	 * so that sum_{m=1..k} (1/m)∇^m y_{n+1} = history + gamma_k·d, with d the
	 * correction to the predictor.
	 */
	history(k, out) {
		const c = this.cols;
		const n = out.length;
		// One pass, as in `predict`; the sum starts from 0, as a pass per
		// difference starts it, which is what makes a first term of -0 a +0.
		const c1 = c[1], c2 = c[2], c3 = c[3], c4 = c[4], c5 = c[5];
		const g1 = GAMMA[0], g2 = GAMMA[1], g3 = GAMMA[2], g4 = GAMMA[3], g5 = GAMMA[4];
		switch (k) {
		case 1: for (let i = 0; i < n; i++) out[i] = 0 + g1 * c1[i]; return out;
		case 2: for (let i = 0; i < n; i++) out[i] = 0 + g1 * c1[i] + g2 * c2[i]; return out;
		case 3: for (let i = 0; i < n; i++) out[i] = 0 + g1 * c1[i] + g2 * c2[i] + g3 * c3[i]; return out;
		case 4: for (let i = 0; i < n; i++) out[i] = 0 + g1 * c1[i] + g2 * c2[i] + g3 * c3[i] + g4 * c4[i]; return out;
		case 5: for (let i = 0; i < n; i++) out[i] = 0 + g1 * c1[i] + g2 * c2[i] + g3 * c3[i] + g4 * c4[i] + g5 * c5[i]; return out;
		default:
		}
		out.fill(0);
		for (let j = 1; j <= k; j++) {
			const col = c[j];
			const g = GAMMA[j - 1];
			for (let i = 0; i < out.length; i++) out[i] += g * col[i];
		}
		return out;
	}

	/**
	 * Folds an accepted correction in. `d` is ∇^{k+1} y_{n+1} -- the new value
	 * less the predictor -- and every lower difference follows from
	 * ∇^j y_{n+1} = ∇^j y_n + ∇^{j+1} y_{n+1}. The difference two above the
	 * order, which an order increase would be judged by, is formed on the way.
	 */
	advance(k, d) {
		const c = this.cols;
		const top = c[k + 1];
		const above = c[k + 2];
		if (k >= 1 && k <= 5) {
			// One pass: a state's differences from the highest down, each the
			// one above it added, as a pass per difference adds them.
			const n = d.length;
			const c0 = c[0], c1 = c[1], c2 = c[2], c3 = c[3], c4 = c[4], c5 = c[5];
			for (let i = 0; i < n; i++) {
				let v = d[i];
				above[i] = v - top[i];
				top[i] = v;
				switch (k) {
				case 5: v = c5[i] + v; c5[i] = v;
				// falls through
				case 4: v = c4[i] + v; c4[i] = v;
				// falls through
				case 3: v = c3[i] + v; c3[i] = v;
				// falls through
				case 2: v = c2[i] + v; c2[i] = v;
				// falls through
				default: v = c1[i] + v; c1[i] = v;
				}
				c0[i] += v;
			}
			return;
		}
		for (let i = 0; i < d.length; i++) {
			above[i] = d[i] - top[i];
			top[i] = d[i];
		}
		for (let j = k; j >= 0; j--) {
			const col = c[j];
			const next = c[j + 1];
			for (let i = 0; i < col.length; i++) col[i] += next[i];
		}
	}

	/** The same polynomial, on a grid with `ratio` times the spacing. */
	rescale(k, ratio) {
		this.regrid(k, 0, ratio);
	}

	/**
	 * The same polynomial, on a grid ending `sEnd` steps past the current end
	 * with `ratio` times the spacing. Columns above k are not a property of
	 * the polynomial and are left as they are; the caller knows they are stale.
	 */
	regrid(k, sEnd, ratio) {
		const T = regridMatrix(k, sEnd, ratio);
		const c = this.cols;
		const tmp = this._scratch;
		// Row m of the new table reads only old columns m and above, so working
		// upwards from m = 0 overwrites nothing that is still needed.
		for (let m = 0; m <= k; m++) {
			const row = T[m];
			tmp.fill(0);
			for (let j = m; j <= k; j++) {
				const w = row[j];
				if (w === 0) continue;
				const col = c[j];
				for (let i = 0; i < tmp.length; i++) tmp[i] += w * col[i];
			}
			c[m].set(tmp);
		}
	}

	/**
	 * The interpolant: the degree-k polynomial through the last k+1 points,
	 * read `s` steps past the current end (so s in [-1, 0] is the last step).
	 * States the caller names are held at or above zero, as the solution is,
	 * and where one is put onto zero the rows held with it (`heldWith`) are put
	 * there with it.
	 */
	valueAt(k, s, out, clampAtZero, followers = null) {
		const c = this.cols;
		const b = basisAt(s, k, this._basis);
		out.set(c[0]);
		for (let j = 1; j <= k; j++) {
			const w = b[j];
			const col = c[j];
			for (let i = 0; i < out.length; i++) out[i] += w * col[i];
		}
		if (clampAtZero) {
			for (let m = 0; m < clampAtZero.length; m++) {
				const i = clampAtZero[m];
				if (out[i] < 0) {
					out[i] = 0;
					if (followers) for (let q = followers.start[m]; q < followers.start[m + 1]; q++) out[followers.rows[q]] = 0;
				}
			}
		}
		return out;
	}

	/** A state that has just been projected onto zero has no history worth keeping. */
	forget(i) {
		for (let j = 1; j < this.cols.length; j++) this.cols[j][i] = 0;
	}
}

/* ------------------------------------------------------------------------ *
 * The norm the tests are measured in
 * ------------------------------------------------------------------------ */

/**
 * Every size in this solver is measured against the solution: per state,
 * |v_i| over max(|y_i|, |y_i,new|, abstol_i/rtol), and the result compared
 * with rtol -- the largest of those (`errorNorm: 'max'`, the default), or
 * their root mean square (`'rms'`, what CVODE and SciPy's BDF use). Under norm
 * control the whole vector is weighed at once, by its 2-norm over the larger
 * of the two states' norms, and the choice does not arise.
 *
 * Two of these are kept when the absolute tolerance floats: the error test
 * measures against the floor as it now is, the Newton test against the floor
 * the run began with. See `autoAbstol` below. `skip` names states the error
 * test leaves out -- the algebraic ones, under `suppressAlgebraic` -- which
 * count in every other test. `floor`, set after construction, measures some
 * states against another's size as well: see `weightFloor` below; and
 * `absolute`, set the same way, measures some against abstol/rtol alone,
 * their size left out: see `absolute` below. `scale`, set the same way, may
 * then lower any weight, step by step: see `weightScale` below.
 */
class Weighting {
	constructor(neq, threshold, normControl, rms = false, skip = null) {
		this.threshold = threshold;
		this.normControl = normControl;
		this.rms = !normControl && rms;
		this.inv = new Float64Array(normControl ? 1 : neq);
		this.skip = !normControl && skip && skip.length ? skip : null;
		this.invError = this.skip ? new Float64Array(neq) : this.inv;
		this.floor = null;
		this.absolute = null;
		this.scale = null;
	}

	/** Sets the weights for a step from `y` to `ynew`. */
	update(y, ynew) {
		const th = this.threshold;
		const inv = this.inv;
		if (this.normControl) {
			inv[0] = 1 / Math.max(twoNorm(y), twoNorm(ynew), th[0]);
			return;
		}
		const fl = this.floor;
		if (fl) {
			const { from, factor } = fl;
			for (let i = 0; i < y.length; i++) {
				let w = Math.max(Math.abs(y[i]), Math.abs(ynew[i]), th[i]);
				const k = from[i];
				if (k >= 0) {
					const v = factor[i] * Math.max(Math.abs(y[k]), Math.abs(ynew[k]));
					if (v > w) w = v;
				}
				inv[i] = 1 / w;
			}
		} else {
			for (let i = 0; i < y.length; i++) {
				inv[i] = 1 / Math.max(Math.abs(y[i]), Math.abs(ynew[i]), th[i]);
			}
		}
		const abs = this.absolute;
		if (abs) for (let m = 0; m < abs.length; m++) inv[abs[m]] = 1 / th[abs[m]];
		if (this.scale) this.scale(y, ynew, inv);
		if (this.skip) {
			this.invError.set(inv);
			for (const i of this.skip) this.invError[i] = 0;
		}
	}

	/** The weighted size of `v`. NaN if any entry is. */
	of(v, inv = this.inv) {
		if (this.normControl) return twoNorm(v) * inv[0];
		if (this.rms) {
			// A NaN anywhere carries through the sum, as the maximum's check says.
			let ss = 0;
			for (let i = 0; i < v.length; i++) { const a = v[i] * inv[i]; ss += a * a; }
			return Math.sqrt(ss / v.length);
		}
		let m = 0;
		for (let i = 0; i < v.length; i++) {
			const a = Math.abs(v[i]) * inv[i];
			if (a !== a) return NaN;
			if (a > m) m = a;
		}
		return m;
	}

	/** The weighted size of `v` as the error test measures it. */
	ofError(v) {
		return this.of(v, this.invError);
	}

	/** The weighted size of `a + b`, without forming it. */
	ofSum(a, b) {
		const inv = this.inv;
		if (this.normControl) {
			let ss = 0;
			for (let i = 0; i < a.length; i++) { const v = a[i] + b[i]; ss += v * v; }
			return Math.sqrt(ss) * inv[0];
		}
		if (this.rms) {
			let ss = 0;
			for (let i = 0; i < a.length; i++) { const v = (a[i] + b[i]) * inv[i]; ss += v * v; }
			return Math.sqrt(ss / a.length);
		}
		let m = 0;
		for (let i = 0; i < a.length; i++) {
			const v = Math.abs(a[i] + b[i]) * inv[i];
			if (v !== v) return NaN;
			if (v > m) m = v;
		}
		return m;
	}
}

/*
 * The Newton iteration's two passes over the state, as functions of their own
 * rather than loops inside `ndf`. A function the size of `ndf` is sent back to
 * the interpreter each time a branch it has not run before is first taken --
 * the first failed step, the first change of order, a dozen times in a run --
 * and loops written inside it went back with it, until it was optimised
 * again. Small functions are optimised once and stay so.
 */

/** The Newton residual (h·f - M·history)/l_k - M·d, into `out`, which may be `fv` itself. */
function newtonResidual(out, fv, hist, d, h, scale, mass) {
	const n = out.length;
	if (mass) for (let i = 0; i < n; i++) out[i] = (h * fv[i] - mass[i] * hist[i]) * scale - mass[i] * d[i];
	else for (let i = 0; i < n; i++) out[i] = (h * fv[i] - hist[i]) * scale - d[i];
	return out;
}

/** A Newton correction taken: d += delta, and the iterate y⁰ + d. */
function takeCorrection(d, delta, ynew, pred) {
	for (let i = 0; i < d.length; i++) {
		d[i] += delta[i];
		ynew[i] = pred[i] + d[i];
	}
}

/** Plain Euclidean norm. */
function twoNorm(v) {
	let ss = 0;
	for (let i = 0; i < v.length; i++) ss += v[i] * v[i];
	return Math.sqrt(ss);
}

/* ------------------------------------------------------------------------ *
 * The constraint
 * ------------------------------------------------------------------------ */

/**
 * The right-hand side of the projected system: where a constrained state is
 * at or below zero and its own equation would take it lower, the derivative
 * is held at zero. `<= 0` rather than `< 0`, so a state the projection has
 * just put on zero is held there rather than let below first.
 *
 * Two things are remembered from the last evaluation for the integrator to
 * read: which rows were held, since those rows of the Jacobian are then zero
 * and the iteration matrix has to say so; and the largest derivative held
 * back per constrained state, which is what a step's report of "held at zero"
 * is judged by -- a hold against round-off is not a hold.
 *
 * The rows held with a constrained state (`followers`, from the `heldWith`
 * option) are held whenever it is: their derivatives zero, their rows marked.
 */
function projectedDerivative(f, constrained, neq, followers = null) {
	const heldRows = new Uint8Array(neq);
	const push = new Float64Array(constrained.length);
	// Whether the last evaluation held any row (the Newton iteration asks:
	// see `linear` in ndf).
	const out = { call: null, heldRows, push, held: false };
	out.call = (t, y, dy0) => {
		const dy = f(t, y, dy0);
		let any = false;
		for (let m = 0; m < constrained.length; m++) {
			const i = constrained[m];
			if (y[i] <= 0 && dy[i] < 0) {
				if (-dy[i] > push[m]) push[m] = -dy[i];
				dy[i] = 0;
				heldRows[i] = 1;
				any = true;
			} else {
				heldRows[i] = 0;
			}
		}
		if (followers) {
			const { start, rows } = followers;
			for (let m = 0; m < constrained.length; m++) {
				const h = heldRows[constrained[m]];
				for (let q = start[m]; q < start[m + 1]; q++) {
					const r = rows[q];
					heldRows[r] = h;
					if (h) dy[r] = 0;
				}
			}
		}
		out.held = any;
		return dy;
	};
	return out;
}

/**
 * The `heldWith` option checked: null, or one entry per state, the index of
 * the constrained state it is held with or -1. Given as the rows held with
 * each constrained state, in the order `constrained` has them: those of the
 * m-th are `rows[start[m]]` up to `rows[start[m + 1]]`, ascending; a row held
 * with a state the floor never holds is held never, and left out.
 */
function heldWithOf(option, neq, constrained) {
	if (option == null) return null;
	if (option.length !== neq) {
		throw new SolverError('heldWith', `heldWith needs an entry for each of the ${neq} equations`);
	}
	for (let r = 0; r < neq; r++) {
		const i = option[r];
		if (!(Number.isInteger(i) && i >= -1 && i < neq && i !== r)) {
			throw new SolverError('heldWith', `heldWith's entry ${r} is not another state: ${i}`);
		}
	}
	const place = new Int32Array(neq).fill(-1);
	for (let m = 0; m < constrained.length; m++) place[constrained[m]] = m;
	const start = new Int32Array(constrained.length + 1);
	for (let r = 0; r < neq; r++) if (option[r] >= 0 && place[option[r]] >= 0) start[place[option[r]] + 1]++;
	for (let m = 0; m < constrained.length; m++) start[m + 1] += start[m];
	if (start[constrained.length] === 0) return null;
	const rows = new Int32Array(start[constrained.length]);
	const next = start.slice(0, constrained.length);
	for (let r = 0; r < neq; r++) if (option[r] >= 0 && place[option[r]] >= 0) rows[next[place[option[r]]]++] = r;
	return { start, rows };
}

/* ------------------------------------------------------------------------ *
 * The Jacobian
 * ------------------------------------------------------------------------ */

/**
 * The `jacobian` option, normalised to one shape:
 *
 *   an array of rows          constant: evaluated once, never stale
 *   a function (t, y)         dense rows, re-evaluated when Newton stalls
 *   { pattern, evaluate }     the pattern's values in CSC, with an optional
 *                             column colouring `groups` for differencing
 *                             through the pattern, and a `constant` flag.
 *                             Without `evaluate` the values are differenced.
 *   { evaluateDense }         dense rows filled in place
 *
 * `evaluate` may answer null: no usable matrix at this point. The caller
 * differences that one call and asks again next time.
 *
 * `stateFree` on either object says the values are exact and do not move
 * with the state (they may with the clock): the model is linear. The Newton
 * iteration then keeps the rate it measures at round-off, so the next step
 * can stop after one iteration, and with `constant` as well that rate
 * survives a new matrix and is floored at EXACT_RATE_FLOOR. Only while the
 * system is the linear one the matrix was formed for, though: where the zero
 * floor holds a state -- in the matrix, or in the evaluation at an iterate --
 * it is linear only in pieces, a rate under RATE_FLOOR is not believed and
 * none is recorded, and the iteration goes as it would for any model.
 * Without `stateFree` -- every caller but Kompartment's analytic Jacobian --
 * nothing changes.
 */
function jacobianSource(option, neq) {
	if (option == null) return null;
	if (typeof option === 'function') {
		return { sparse: false, constant: false, evaluate: (t, y) => option(t, y) };
	}
	if (Array.isArray(option)) {
		if (option.length !== neq) {
			throw new SolverError('jacobian',
				`Jacobian is ${option.length}x? but the system has ${neq} equations`);
		}
		return { sparse: false, constant: true, evaluate: () => option };
	}
	if (option.pattern && (option.evaluate == null || typeof option.evaluate === 'function')) {
		if (option.pattern.n !== neq) {
			throw new SolverError('jacobian',
				`Jacobian pattern is ${option.pattern.n}x${option.pattern.n} but the system has ${neq} equations`);
		}
		const evaluate = option.evaluate;
		return {
			sparse: true,
			constant: !!option.constant,
			stateFree: !!option.stateFree,
			pattern: option.pattern,
			groups: Array.isArray(option.groups) ? option.groups : null,
			evaluate: evaluate ? (t, y) => evaluate(t, y) : () => null,
		};
	}
	if (typeof option.evaluateDense === 'function') {
		const rows = new Array(neq);
		for (let i = 0; i < neq; i++) rows[i] = new Float64Array(neq);
		return {
			sparse: false,
			constant: !!option.constant,
			stateFree: !!option.stateFree,
			evaluate: (t, y) => option.evaluateDense(t, y, rows),
		};
	}
	throw new SolverError('jacobian',
		'Jacobian must be a matrix, a function (t, y), or an object with a pattern and an evaluate(t, y)');
}

/**
 * The `weightFloor` option checked: null, or `{from, factor}` with one entry
 * per state, `from` another state's index or -1 and `factor` a finite number
 * of zero or more.
 */
function weightFloorOf(option, neq) {
	if (option == null) return null;
	const { from, factor } = option;
	if (from?.length !== neq || factor?.length !== neq) {
		throw new SolverError('weightFloor', `weightFloor needs a from and a factor for each of the ${neq} equations`);
	}
	for (let i = 0; i < neq; i++) {
		const k = from[i];
		if (!(Number.isInteger(k) && k >= -1 && k < neq) || !(factor[i] >= 0 && Number.isFinite(factor[i]))) {
			throw new SolverError('weightFloor', `weightFloor's entry ${i} is not a state and a factor: ${k}, ${factor[i]}`);
		}
	}
	return { from: Int32Array.from(from), factor: Float64Array.from(factor) };
}

/**
 * df/dy by forward differences, one column at a time or -- given a sparsity
 * pattern -- one group of columns at a time, the groups a colouring of the
 * pattern's columns (../core/sparse.js).
 *
 * A colouring is a set of column groups within which no two columns share a
 * row, so every column of a group can be perturbed in the same evaluation and
 * told apart afterwards by the rows each owns. On a model of sixteen thousand
 * states with a hundred colours that is the difference between a hundred
 * evaluations and sixteen thousand, and between storing the pattern's entries
 * and storing the square.
 *
 * The increment for column j is sqrt(eps) times the larger of |y_j| and the
 * state's own error threshold, rounded to what the addition actually changed
 * so the difference quotient divides by the perturbation that was made.
 */
class Differencer {
	constructor(f, neq, threshold, pattern, groups) {
		this.f = f;
		this.neq = neq;
		this.threshold = threshold;
		this.pattern = pattern;
		this.groups = groups;
		this.work = { ytry: new Float64Array(neq), fd: new Float64Array(neq), del: new Float64Array(neq) };
	}

	/** Dense rows, one evaluation per column. */
	dense(t, y, fy, rows) {
		const { ytry, fd } = this.work;
		ytry.set(y);
		for (let j = 0; j < this.neq; j++) {
			const del = differenceIncrement(y[j], this.threshold[j]);
			ytry[j] = y[j] + del;
			const fj = this.f(t, ytry, fd);
			ytry[j] = y[j];
			for (let i = 0; i < this.neq; i++) rows[i][j] = (fj[i] - fy[i]) / del;
		}
		return rows;
	}

	/** The pattern's values, one evaluation per colour. */
	sparse(t, y, fy, out) {
		if (!this.groups) this.groups = colourColumns(this.pattern);
		return differenceJacobian(this.f, t, y, fy, this.pattern, this.groups, this.threshold, out, this.work);
	}
}

/* ------------------------------------------------------------------------ *
 * The integrator
 * ------------------------------------------------------------------------ */

/**
 * @param {(t: number, y: Float64Array, out: Float64Array) => ArrayLike<number>} f
 *        the right-hand side: it fills `out` and returns it, or returns an
 *        array of its own, which is read at once
 * @param {ArrayLike<number>} tspan  the output times; the first and last bound the run
 * @param {ArrayLike<number>} y0
 * @param {object} [options]
 *   rtol, abstol       number or per state; a Float64Array under autoAbstol
 *                      is updated in place, so a caller that restarts keeps
 *                      the high-water mark
 *   autoAbstol         let each abstol rise to rtol·|y| as the run goes
 *   errorNorm          'max' (default) or 'rms'; normControl weighs the vector
 *   maxOrder, bdf      orders 1..5; bdf zeroes the kappas
 *   hmax, h0           the largest step, the first (both chosen when unset)
 *   maxSteps           the step budget (1e6)
 *   nonNegative        state indices held at or above zero
 *   mass               the diagonal of M: 1 differential, 0 algebraic
 *   suppressAlgebraic  leave the algebraic states out of the error test
 *   weightFloor        {from, factor}, one entry per state: state i is also
 *                      weighed against factor[i]·|y[from[i]]| (from[i] -1:
 *                      not); see where it is read
 *   heldWith           one entry per state: the `nonNegative` state it is
 *                      held with, or -1 -- held where that one is held, and
 *                      put onto zero where it is; see where it is read
 *   absolute           state indices weighed against abstol/rtol alone, their
 *                      size left out, and whose abstol never floats: a
 *                      logarithm; see where it is read
 *   weightScale        (y, ynew, inv) => void, called once the weights of a
 *                      step are set: it may lower inv[i], so that state i
 *                      counts for less, and never raise it; see where it is read
 *   stepCheck          (t, ynew) => bool, called once a step's Newton iteration
 *                      has settled: false and the step is cut, as one whose
 *                      iteration did not settle; see where it is read
 *   iterationMatrix    (pattern, J, opts) => the matrix Newton iterates with,
 *                      in the shape ../core/sparse.js's `iterationMatrix`
 *                      gives it, which is used when this is left out
 *   carry              an object that lives as long as the run, given to
 *                      every solve of it: this solver's own matrix takes again
 *                      the block LU the run's start before took, without the
 *                      trials that chose it (`carry` at ../core/sparse.js's
 *                      `iterationMatrix`)
 *   jacobian           see jacobianSource; differenced densely when absent
 *   matrix             'auto' | 'refactor' | 'sparse' | 'dense': ../core/sparse.js
 *   denseBelow, denseFill  when `auto` takes the dense LU (../core/sparse.js)
 *   scaling            solve the Newton system in the variables y_i / w_i,
 *                      w_i = max(|y_i|, abstol_i/rtol) (off)
 *   minNewton          Newton iterations a step must take unless its
 *                      correction is below the floors: 1 lets a remembered
 *                      contraction rate accept one iteration (1)
 *   stagnationTol      take a correction that has stopped shrinking when it
 *                      is this far under rtol at a fresh Jacobian (0, never)
 *   belowTolRun        failing steps at the smallest step size that may be
 *                      taken in a row, of either kind; unset is this solver's
 *                      own rule: twenty that fail the error test, and none
 *                      whose Newton iteration does not converge
 *   stallWindow        accepted steps the stall guard looks back over (2000)
 *   events             {n, direction, enabled?, fun(t, y, out)}: every event
 *                      stops the run at the crossing
 *   tStart             where this segment of a restarted run began (tspan[0])
 *   landing(t, tNext)  where a step from t to tNext is to end instead, strictly
 *                      between the two, or NaN for where it was going: what
 *                      the caller reads at the clock can turn and turn back
 *                      between two steps, where the error test never looks
 *   hints              {singular, noPattern}: sentences added to those messages
 *   onAccepted(t, y)   every accepted step
 *   onOutput(t, y)     every requested time as it is passed
 *   onStep(t, nsteps)  every sixteenth step; false stops the run ('aborted')
 *   debug(info)        every failed attempt, with what went wrong
 *   endsOnly           keep only the first and last rows
 * @returns {{t: Float64Array, y: Float64Array[], end: {t: number, y: Float64Array},
 *            stopped: object|null, stats: object}}
 *   one row per requested time reached; `end` is where the run stopped, which
 *   is the last requested time or the event in `stopped`
 */
export function ndf(f, tspan, y0, options = {}) {
	const o = options;
	const neq = y0.length;
	const npts = tspan.length;
	const t0 = tspan[0];
	const tEnd = tspan[npts - 1];
	const dir = Math.sign(tEnd - t0);
	const span = Math.abs(tEnd - t0);
	if (!(span > 0)) throw new SolverError('span', 'The start and end times are equal', t0);

	const maxOrder = Math.max(1, Math.min(MAX_ORDER, Math.round(o.maxOrder ?? MAX_ORDER)));
	// The corrector's leading coefficient (1 - kappa_k)·gamma_k, and the error
	// constant kappa_k·gamma_k + 1/(k+1) that multiplies ∇^{k+1} y_{n+1};
	// both indexed by order. Every kappa zero is the BDF.
	const leading = new Float64Array(MAX_ORDER + 2);
	const errorConst = new Float64Array(MAX_ORDER + 2);
	for (let k = 1; k <= MAX_ORDER; k++) {
		const kappa = o.bdf ? 0 : KAPPA[k - 1];
		leading[k] = (1 - kappa) * GAMMA[k - 1];
		errorConst[k] = kappa * GAMMA[k - 1] + 1 / (k + 1);
	}

	const rtol = o.rtol ?? 1e-3;
	// Copied, so that a caller's array is never written to -- except when the
	// caller has asked for the tolerance to follow the run and has handed
	// over an array to hold it, so the high-water mark survives a restart.
	const atol = (o.autoAbstol && o.abstol instanceof Float64Array && o.abstol.length === neq)
		? o.abstol
		: (typeof o.abstol === 'number' || o.abstol == null
			? new Float64Array(neq).fill(o.abstol ?? 1e-6)
			: Float64Array.from(o.abstol));
	const threshold = new Float64Array(neq);
	for (let i = 0; i < neq; i++) threshold[i] = atol[i] / rtol;
	// With a floating absolute tolerance the error test's floor moves and the
	// Newton test's does not: whether a component is accurate enough is fairly
	// judged against its own history, but how well this step's equations have
	// been solved is not, and loosening that leaves a stage half-solved and the
	// error estimate reading a corrector that did not converge. The Newton
	// system's scaling keeps the starting floor too.
	const newtonThreshold = o.autoAbstol ? threshold.slice() : threshold;

	/*
	  M y' = f, with M the diagonal handed in as `mass`: one where the variable
	  has a differential equation, zero where it has an algebraic one. On an
	  algebraic row the corrector asks that the residual itself be zero, and
	  the iteration matrix has no identity there -- the classical way of
	  carrying an index-1 system through a BDF code, and what makes the matrix
	  singular exactly when the constraints do not determine the algebraic
	  variables.
	*/
	const mass = o.mass && o.mass.length === neq ? o.mass : null;
	const algebraic = [];
	if (mass) for (let i = 0; i < neq; i++) if (!mass[i]) algebraic.push(i);
	// Algebraic components are in the error test by default: the correction
	// to the predictor measures how well the polynomial tracks the
	// constraint, which for an index-1 problem is a legitimate if conservative
	// thing to control. `suppressAlgebraic` leaves them out instead, which is
	// what an index-2 system needs.
	const suppressed = algebraic.length && o.suppressAlgebraic ? algebraic : null;

	const rms = (o.errorNorm ?? 'max') === 'rms';
	const errorWeight = new Weighting(neq, threshold, o.normControl, rms, suppressed);
	const newtonWeight = o.autoAbstol ? new Weighting(neq, newtonThreshold, o.normControl, rms) : errorWeight;
	// A state may be weighed against another's size as well as its own: the
	// error it is held to is then rtol of the larger. A sensitivity dy_k/dp
	// integrated beside y is weighed against y_k/|p| too, so that what it is
	// held to is what it means for y -- an elasticity right to rtol -- and one
	// that is negligible beside its state is not asked for rtol of itself,
	// which the rounding of the equation it comes out of can deny it. Not
	// under norm control, which weighs the vector whole.
	const floor = weightFloorOf(o.weightFloor, neq);
	errorWeight.floor = floor;
	newtonWeight.floor = floor;
	// And some states are measured as they stand. The size of a logarithm says
	// nothing of how precisely it is known -- ln C is -20 or -2 as C is 2e-9 or
	// 0.1 -- and an error of rtol in it is an error of rtol·C in C, which is
	// what rtol asks of a concentration; weighed against its own size, the
	// first would be held to twenty times less. Its abstol is that floor and
	// stays it: it does not float. Not under norm control, which weighs the
	// vector whole.
	const absolute = o.absolute && o.absolute.length
		? Int32Array.from(o.absolute).filter((i) => i >= 0 && i < neq) : null;
	errorWeight.absolute = absolute;
	newtonWeight.absolute = absolute;
	const floats = new Uint8Array(neq).fill(1);
	if (absolute) for (const i of absolute) floats[i] = 0;
	// And a state may count for less than its weight says, as the run goes:
	// the caller lowers, step by step, the weights of states whose value
	// matters to less than rtol of itself. The logarithm of a species that is
	// a vanishing part of everything it counts in is one: its error is an
	// error of rtol·C in a total far larger, and asked for rtol of itself it
	// is asked for what the rounding of those totals denies it -- the Newton
	// iteration stalls on it, at every step size. Not under norm control.
	if (typeof o.weightScale === 'function') {
		errorWeight.scale = o.weightScale;
		newtonWeight.scale = o.weightScale;
	}
	// What the caller says of a state the iteration settled on that the
	// weights cannot: states weighed at nothing -- an rtm.html species held by
	// projection, the speciation of its cell's totals, which the iteration
	// leaves at its last linear update -- may be far from what they stand for.
	const stepCheck = typeof o.stepCheck === 'function' ? o.stepCheck : null;
	let nchecked = 0;
	// How many failing steps at the smallest step size may be taken in a row.
	// Unset, this solver's own rule: up to MAX_BELOW_TOLERANCE steps that fail
	// the error test, and none whose Newton iteration will not converge. Set,
	// that many of either, a finite iterate taken as it stands, and 0 for none
	// at all.
	const floorRun = o.belowTolRun == null ? MAX_BELOW_TOLERANCE : Math.max(0, Math.round(o.belowTolRun));
	const floorNewtonRun = o.belowTolRun == null ? 0 : floorRun;
	const minNewton = o.minNewton ?? 1;
	const stagnationTol = o.stagnationTol ?? 0;
	const maxSteps = o.maxSteps ?? 1e6;
	const stallWindow = o.stallWindow ?? STALL_WINDOW_STEPS;

	const hmax = o.hmax > 0 ? Math.min(o.hmax, span) : 0.1 * span;

	// The constraint, and the derivative the solver integrates. An algebraic
	// variable is not projected onto zero: its value is whatever satisfies its
	// constraint, and moving it breaks that.
	let nfevals = 0;
	const raw = (tt, yy, out) => {
		nfevals++;
		return f(tt, yy, out);
	};
	const constrained = Int32Array.from(o.nonNegative ?? []).filter((i) => !(mass && !mass[i]));
	// Rows held with a constrained state (`heldWith`): its derivative held at
	// zero where its state's is, its row of the iteration matrix held with its
	// state's, and put onto zero with its history forgotten wherever its state
	// is put there. A row whose value is a derivative of its state's -- the
	// sensitivities of Kompartment's ../sim/localsens.js, each held with the
	// state it is the sensitivity of -- is zero wherever its state is held at
	// zero, since the state is zero there for every nearby value of what it is
	// taken with respect to, and it becomes so the moment the hold begins.
	const followers = heldWithOf(o.heldWith, neq, constrained);
	const projected = constrained.length ? projectedDerivative(raw, constrained, neq, followers) : null;
	const rhs = projected ? projected.call : raw;
	const clampList = constrained.length ? constrained : null;

	// Statistics, and a short trace of the last accepted steps for a failure report.
	let nsteps = 0, nfailed = 0, npds = 0, ndecomps = 0, nsolves = 0, nbelowtol = 0, negative = 0;
	const held = constrained.length ? new Int32Array(neq) : null;
	const trace = [];

	// Output, one row per requested time.
	const tout = [];
	const yout = [];
	const record = (tv, yv) => {
		if (o.endsOnly && tout.length > 1) {
			tout[1] = tv;
			yout[1] = Float64Array.from(yv);
			return;
		}
		tout.push(tv);
		yout.push(Float64Array.from(yv));
	};
	let nextOut = 1;

	// The state lives in the table's first column.
	const table = new DifferenceTable(neq, maxOrder);
	const y = table.y;
	y.set(y0);
	record(t0, y);
	let t = t0;
	/** The m-th constrained state put onto zero: the rows held with it go there with it, their history forgotten as its is. */
	const followOntoZero = (m, forget) => {
		for (let q = followers.start[m]; q < followers.start[m + 1]; q++) {
			const r = followers.rows[q];
			y[r] = 0;
			if (forget) table.forget(r);
		}
	};
	const fail = (e) => {
		e.trace = trace.slice();
		e.lastT = t;
		e.lastY = Float64Array.from(y);
		e.stats = { nsteps, nfailed, nfevals, npds, ndecomps, nsolves, nchecked };
		return e;
	};

	const f0 = rhs(t0, y, new Float64Array(neq));
	for (let i = 0; i < neq; i++) {
		if (!Number.isFinite(y[i]) || !Number.isFinite(f0[i])) {
			throw new SolverError('nonfinite',
				`The state or its derivative is not a number at t=${t0} (state ${i}).`, t0);
		}
	}

	// Events: read at both ends of every step, located inside it when they cross.
	const events = o.events ?? null;
	const vL = events ? new Float64Array(events.n) : null;
	const vR = events ? new Float64Array(events.n) : null;
	if (events) events.fun(t0, y, vL);
	const tStart = o.tStart ?? t0;
	const landing = typeof o.landing === 'function' ? o.landing : null;
	let stopped = null;

	// --- the Jacobian, and the matrix built from it ---------------------------
	const jac = jacobianSource(o.jacobian, neq);
	const pattern = jac?.sparse ? jac.pattern : null;
	// A linear model, said so by the caller: see `stateFree` at jacobianSource.
	const stateFree = !!jac?.stateFree;
	const exactConstant = stateFree && !!jac.constant;
	// Differenced from the model's own derivative, not the projected one: the
	// rows the projection holds are rows of the identity in the matrix anyway.
	const differ = new Differencer(raw, neq, threshold, pattern, jac?.groups ?? null);
	const fwork = new Float64Array(neq);
	// The pattern's values live here, whether evaluated or differenced, so a
	// supplied Jacobian's own buffer is read once and not held on to.
	const sparseValues = pattern ? new Float64Array(pattern.nnz) : null;
	let denseRows = null;
	let J = null;
	let jacFresh = false;
	const differenced = (fy) => {
		if (pattern) return differ.sparse(t, y, fy, sparseValues);
		if (!denseRows) {
			denseRows = new Array(neq);
			for (let i = 0; i < neq; i++) denseRows[i] = new Float64Array(neq);
		}
		return differ.dense(t, y, fy, denseRows);
	};
	const evaluateJacobian = (fy) => {
		npds++;
		const supplied = jac ? jac.evaluate(t, y) : null;
		if (supplied) {
			if (sparseValues) {
				sparseValues.set(supplied);
				J = sparseValues;
			} else J = supplied;
		} else J = differenced(fy ?? raw(t, y, fwork));
		jacFresh = true;
	};
	evaluateJacobian(f0);

	// The matrix Newton iterates with: this solver's own, which takes again
	// the block LU the run's start before took (`carry`), or one the caller
	// makes from the same arguments (`iterationMatrix`), which a system of a
	// known block form can factorise and solve a block at a time.
	const matrixOpts = {
		n: neq,
		mode: o.matrix ?? 'auto',
		mass,
		denseBelow: o.denseBelow ?? DENSE_BELOW,
		denseFill: o.denseFill ?? DENSE_FILL,
		hints: o.hints,
	};
	const W = o.iterationMatrix
		? o.iterationMatrix(pattern, J, matrixOpts)
		: iterationMatrix(pattern, J, { ...matrixOpts, carry: o.carry ?? null });
	// Which rows the constraint holds for the step being taken, and which W
	// was formed with. The mask is read once per step, from the derivative at
	// the point the step starts from: a state hovering on zero can be caught
	// and released again between one Newton evaluation and the next, and a
	// matrix that followed every flicker was re-formed for ever and never
	// took a step. It changes inside a step only when a state W holds is
	// found to have been released -- see the check after the iteration.
	const heldNow = projected ? new Uint8Array(neq) : null;
	const heldInW = projected ? new Uint8Array(neq) : null;
	const readHeld = () => { if (projected) heldNow.set(projected.heldRows); };
	const heldMoved = () => {
		if (!projected) return false;
		for (let m = 0; m < constrained.length; m++) {
			const i = constrained[m];
			if (heldNow[i] !== heldInW[i]) return true;
		}
		return false;
	};
	/** A state W holds whose derivative the last evaluation did not hold: released inside the step. */
	const releasedInW = () => {
		if (!projected) return false;
		let any = false;
		for (let m = 0; m < constrained.length; m++) {
			const i = constrained[m];
			if (heldInW[i] && !projected.heldRows[i]) {
				heldNow[i] = 0;
				any = true;
				// ...and the rows held with it, released with it.
				if (followers) for (let q = followers.start[m]; q < followers.start[m + 1]; q++) heldNow[followers.rows[q]] = 0;
			}
		}
		return any;
	};
	// The scaled Newton system: each variable in units of its own weight,
	// max(|y_i|, abstol_i/rtol), as the error control sees it. See
	// makeMiterBuilder in ../core/sparse.js for why a chemistry model needs it.
	const wscale = o.scaling ? new Float64Array(neq) : null;
	let anyHeld = false;
	let hW = 0;
	let kW = 0;
	let rate = -1;
	let k = 1;
	let h = 0; //      the step about to be taken
	let hTable = 0; // the spacing the difference table is expressed in
	const formW = () => {
		if (projected) {
			heldInW.set(heldNow);
			anyHeld = false;
			for (let m = 0; m < constrained.length; m++) if (heldInW[constrained[m]]) { anyHeld = true; break; }
		}
		if (wscale) {
			for (let i = 0; i < neq; i++) wscale[i] = Math.max(Math.abs(y[i]), newtonThreshold[i]);
			if (absolute) for (const i of absolute) wscale[i] = newtonThreshold[i];
		}
		try {
			W.form(h / leading[k], J, wscale, anyHeld ? heldInW : null);
		} catch (e) {
			throw fail(new SolverError('singular', `${e.message} (at t=${t})`, t));
		}
		ndecomps++;
		hW = h;
		kW = k;
		// A new matrix converges at a rate of its own -- except an exact one
		// (a constant Jacobian, no rows held), whose rate is round-off
		// whatever the step.
		if (!(exactConstant && !anyHeld)) rate = -1;
	};

	// --- the first step -------------------------------------------------------
	// Sized from y' and an estimate of y'' out of one explicit Euler trial,
	// for the first-order start, over the differential rows only: on an
	// algebraic row f is a constraint residual, not a rate of change. The
	// local error of the step is of the order of h²·y''/2, and a hundredth of
	// the tolerance is asked of it.
	const yp = algebraic.length ? Float64Array.from(f0) : f0;
	for (const i of algebraic) yp[i] = 0;
	const differential = (v) => {
		if (!algebraic.length) return v;
		const w = Float64Array.from(v);
		for (const i of algebraic) w[i] = 0;
		return w;
	};
	let stepSize;
	if (o.h0 > 0) {
		stepSize = o.h0;
	} else {
		errorWeight.update(y, y);
		const d0 = errorWeight.of(differential(y)) / rtol;
		const d1 = errorWeight.of(yp) / rtol;
		let guess = d0 < 1e-5 || d1 < 1e-5 ? 1e-6 : 0.01 * (d0 / d1);
		guess = Math.min(guess, hmax);
		const trial = new Float64Array(neq);
		const df = new Float64Array(neq);
		for (let i = 0; i < neq; i++) trial[i] = y[i] + dir * guess * yp[i];
		const f1 = rhs(t0 + dir * guess, trial, new Float64Array(neq));
		for (let i = 0; i < neq; i++) df[i] = f1[i] - f0[i];
		let d2 = errorWeight.of(differential(df)) / rtol / guess;
		if (!Number.isFinite(d2)) d2 = 100 * d1;
		const m = Math.max(d1, d2);
		const h1 = m <= 1e-15 ? Math.max(1e-6, guess * 1e-3) : Math.sqrt(0.01 / m);
		stepSize = Math.min(100 * guess, h1);
	}
	stepSize = Math.min(hmax, Math.max(stepFloor(t0), stepSize));
	h = dir * stepSize;

	// Order one to begin with, the table's first difference being h·y'.
	{
		const hf = new Float64Array(neq);
		for (let i = 0; i < neq; i++) hf[i] = h * yp[i];
		table.start(y, hf);
	}
	hTable = h;
	readHeld();
	formW();

	// --- work arrays ------------------------------------------------------------
	const pred = new Float64Array(neq);
	const hist = new Float64Array(neq);
	const d = new Float64Array(neq);
	const ynew = new Float64Array(neq);
	const resid = new Float64Array(neq);
	const delta = new Float64Array(neq);
	const interp = new Float64Array(neq);

	let consecutive = 0; // steps taken at this h and k since either changed
	let maskReforms = 0; // re-formations of W for a moved constraint, this step
	let belowTolRun = 0;
	let last = false;
	let tnew = t0;
	let stallStep = 0;
	let stallT = t0;
	let stallH = 0;
	let newtonIts = 0;
	let stepFails = 0;

	/** The interpolant over the step just taken, for events and output. */
	const denseAt = (tq) => table.valueAt(k, (tq - tnew) / h, interp, clampList, followers);

	/** Cuts (or grows) the step by `factor`, rescaling the table to match. */
	const changeStep = (factor) => {
		const hNew = dir * Math.max(stepFloor(t), Math.abs(h) * factor);
		if (hNew !== hTable) {
			table.rescale(k, hNew / hTable);
			hTable = hNew;
		}
		h = hNew;
		consecutive = 0;
		maskReforms = 0;
	};

	/**
	 * Puts constrained states that `should` be onto the bound: a state within
	 * its absolute tolerance of zero that the step is pushing below it. The
	 * move is smaller than the error test could tell, and it ends two things
	 * no shorter step mends -- a Newton iteration flipping across the kink at
	 * zero on every evaluation, and round-off below zero from a coupling to
	 * states many orders larger. The mask is then read afresh at the start
	 * point, since the state is now on the bound and may be held there.
	 */
	const snapOntoBound = (should) => {
		let snapped = false;
		for (let m = 0; m < constrained.length; m++) {
			const i = constrained[m];
			if (y[i] > 0 && y[i] <= atol[i] && should(i)) {
				y[i] = 0;
				table.forget(i);
				if (followers) followOntoZero(m, true);
				negative++;
				snapped = true;
			}
		}
		if (snapped) {
			rhs(t, y, fwork);
			readHeld();
			formW();
		}
		return snapped;
	};

	const floorFailure = (nonfinite) => {
		const hmin = stepFloor(t);
		if (nonfinite) {
			return new SolverError('nonfinite',
				`The state or its derivative became non-finite at t=${t}, and no step `
				+ `size above the smallest allowed (${hmin}) gives a number.`, t);
		}
		return new SolverError('tolerance',
			`Failure at t=${t}: unable to meet the integration tolerances without reducing `
			+ `the step size below the smallest value allowed (${hmin}).`, t);
	};

	/** The four largest weighted entries of `v`, for `debug`. */
	const topOf = (v, w) => Array.from(v, (x, i) => [i, Math.abs(x * w[i])]).sort((a, b) => b[1] - a[1]).slice(0, 4);

	for (;;) {
		// --- the step to try ------------------------------------------------
		const hmin = stepFloor(t);
		stepSize = Math.min(hmax, Math.max(hmin, Math.abs(h)));
		last = false;
		let hTry = dir * stepSize;
		if (1.1 * stepSize >= Math.abs(tEnd - t)) {
			hTry = tEnd - t;
			last = true;
		}
		// A step that would pass over a pulse in what the caller reads at the
		// clock ends on it instead: f is never looked at between two steps.
		if (landing) {
			const at = landing(t, t + hTry);
			if (dir * (at - t) > 0 && dir * (t + hTry - at) > 0) {
				hTry = at - t;
				last = false;
			}
		}
		if (hTry !== hTable) {
			table.rescale(k, hTry / hTable);
			hTable = hTry;
			consecutive = 0;
		}
		h = hTry;
		maskReforms = 0;
		// The mask for this step. The last evaluation was at an iterate a
		// correction short of the state the step starts from, and for a state
		// on the bound that correction can be the difference between held and
		// not; where any constrained state sits on the bound the derivative
		// is read there, once, and the mask taken from that.
		if (projected) {
			let onBound = false;
			for (let m = 0; m < constrained.length; m++) if (y[constrained[m]] <= 0) { onBound = true; break; }
			if (onBound) rhs(t, y, fwork);
			readHeld();
		}
		if (h !== hW || k !== kW || heldMoved()) formW();

		// --- attempts at it --------------------------------------------------
		let err = 0;
		let firstFailure = true;
		for (;;) {
			tnew = last ? tEnd : t + h;
			table.predict(k, pred);
			table.history(k, hist);
			ynew.set(pred);
			d.fill(0);
			if (projected) projected.push.fill(0);
			errorWeight.update(y, ynew);
			if (newtonWeight !== errorWeight) newtonWeight.update(y, ynew);
			const roundoff = 100 * EPS * newtonWeight.of(ynew);

			// The simplified Newton iteration on the correction d, against the
			// matrix W = Mass - (h/l_k)·J formed for this step size and order:
			//
			//     W·Δ = (h·f(t_{n+1}, y⁰ + d) - Mass·history)/l_k - Mass·d
			//
			// The contraction rate measured between two corrections says how
			// much error the last one leaves behind, and a rate remembered from
			// an earlier step at the same W lets a step be taken on one
			// iteration when `minNewton` allows it and that estimate is already
			// inside the tolerance.
			let outcome = 'converged';
			let prev = 0;
			let rho = rate;
			const scale = 1 / leading[k];
			const newtonNorms = o.debug ? [] : null;
			newtonIts = 0;
			// Whether the system iterated on is the linear one the matrix was
			// formed for: no row held in the matrix, none in any evaluation of
			// this attempt. Where one is, the rules of an exact matrix are off.
			let linear = !anyHeld;
			for (let iter = 1; iter <= NEWTON_MAX; iter++) {
				newtonResidual(resid, rhs(tnew, ynew, resid), hist, d, h, scale, mass);
				if (projected?.held) linear = false;
				W.solve(resid, delta);
				nsolves++;
				newtonIts = iter;
				const size = newtonWeight.of(delta);
				if (newtonNorms) newtonNorms.push(size);
				if (!Number.isFinite(size)) { outcome = 'nonfinite'; break; }
				takeCorrection(d, delta, ynew, pred);
				if (size <= roundoff || size <= CONVERGED_FLOOR * rtol) {
					// On a linear model a second correction down at round-off
					// is the rate measured: ode15s keeps none, and so has every
					// next step iterate twice where once solves it -- with a
					// constant Jacobian, exact, at the floor of an exact one;
					// with one that moves with the clock, at the usual floor.
					// (Not on a nonlinear model, where the next step's rate can
					// be larger: it drifted an oscillator from the reference.)
					if (iter >= 2 && stateFree && linear) rho = Math.max(size / prev, exactConstant ? EXACT_RATE_FLOOR : RATE_FLOOR);
					break;
				}
				if (iter === 1) {
					const r = rate < RATE_FLOOR && !linear ? -1 : rate;
					if (minNewton <= 1 && r >= 0 && (r / (1 - r)) * size <= NEWTON_TOL * rtol) break;
					prev = size;
					continue;
				}
				const ratio = size / prev;
				if (ratio >= RATE_LIMIT) {
					// A correction that has stopped shrinking. Ordinarily that
					// is an iteration not converging and the step is too long
					// for it. Where the right-hand side cancels so heavily that
					// its residual cannot be evaluated any finer, the correction
					// stalls at the arithmetic's floor instead, and no shorter
					// step mends that; `stagnationTol` lets such a correction
					// be taken on its size alone, at a Jacobian for this point.
					if (stagnationTol > 0 && jacFresh && size <= stagnationTol * rtol) break;
					outcome = 'slow';
					break;
				}
				rho = Math.max(ratio, exactConstant && linear ? EXACT_RATE_FLOOR : RATE_FLOOR);
				const remaining = (rho / (1 - rho)) * size;
				if (remaining <= NEWTON_TOL * rtol && iter >= minNewton) break;
				if (iter === NEWTON_MAX || remaining * rho ** (NEWTON_MAX - iter) > NEWTON_TOL * rtol) {
					outcome = 'slow';
					break;
				}
				prev = size;
			}

			if (outcome !== 'converged') {
				nfailed++;
				if (o.debug) {
					o.debug({
						t, h, k, newtonIts, newtonNorms, nonfinite: outcome === 'nonfinite',
						jacobianFresh: jacFresh, top: topOf(delta, newtonWeight.inv),
						y: Float64Array.from(y), ynew: Float64Array.from(ynew),
						invwt: Float64Array.from(errorWeight.inv), del: Float64Array.from(delta),
					});
				}
				// Cheapest remedy first: a state the iteration met the kink
				// with, put onto the bound; then a Jacobian from an earlier
				// point; only then a shorter step.
				if (projected && snapOntoBound((i) => projected.heldRows[i])) continue;
				if (!jacFresh) { evaluateJacobian(null); readHeld(); formW(); continue; }
				if (Math.abs(h) <= hmin) {
					// A step of the smallest size whose corrector still will not
					// converge, and none shorter to try. Where the iterate is a
					// number and the caller allows it, the step is taken as it
					// stands and counted: a residual that cannot be evaluated any
					// finer than the arithmetic allows -- a species sitting at
					// 1e-29 against an absolute tolerance of 1e-30 after a
					// restart -- is not mended by any step size, and the
					// implicit step itself is what puts it right.
					if (outcome === 'nonfinite' || belowTolRun >= floorNewtonRun) {
						throw fail(floorFailure(outcome === 'nonfinite'));
					}
					belowTolRun++;
					nbelowtol++;
					err = rtol;
					break;
				}
				changeStep(NEWTON_CUT);
				last = false;
				formW();
				continue;
			}
			// A state W held whose equations, at the point the iteration
			// settled on, no longer push it below zero has been released inside
			// the step. Against the holding matrix it could only have stayed
			// put, so the step is taken again with the row restored -- once;
			// a state caught and released within one step is left to the
			// error test.
			if (maskReforms < 1 && releasedInW()) {
				maskReforms++;
				nfailed++;
				formW();
				continue;
			}
			// A state the caller will not take (stepCheck) is a corrector that
			// did not settle: a Jacobian from this step first, then a shorter
			// step, and at the shortest the run stops and says so.
			if (stepCheck && !stepCheck(tnew, ynew)) {
				nfailed++;
				nchecked++;
				if (o.debug) o.debug({ t, h, k, stepCheck: true, ynew: Float64Array.from(ynew) });
				if (!jacFresh) { evaluateJacobian(null); readHeld(); formW(); continue; }
				if (Math.abs(h) <= hmin) throw fail(floorFailure(false));
				changeStep(NEWTON_CUT);
				last = false;
				formW();
				continue;
			}
			rate = rho;

			// --- the error test ----------------------------------------------
			err = errorConst[k] * errorWeight.ofError(d);
			if (!Number.isFinite(err)) {
				throw fail(new SolverError('nonfinite',
					`The error estimate is not a number at t=${t}: a tolerance or a state weight is NaN.`, t));
			}
			// A constrained state below zero by more than its tolerance is an
			// error like any other, and the step that put it there is cut.
			let forConstraint = false;
			if (projected) {
				let worst = 0;
				for (let m = 0; m < constrained.length; m++) {
					const i = constrained[m];
					if (ynew[i] < 0) {
						const v = -ynew[i] / threshold[i];
						if (v > worst) worst = v;
					}
				}
				if (worst > rtol && worst > err) { err = worst; forConstraint = true; }
			}
			if (err <= rtol) { belowTolRun = 0; break; }

			nfailed++;
			stepFails++;
			if (o.debug) {
				o.debug({
					t, h, k, errTest: err,
					top: topOf(d, errorWeight.inv).map(([i, v]) => [i, v * errorConst[k]]),
					y: Float64Array.from(y), ynew: Float64Array.from(ynew), invwt: Float64Array.from(errorWeight.inv),
				});
			}
			// A state within its tolerance of the bound and pushed past it is
			// put onto the bound and the step tried again from there.
			if (forConstraint && snapOntoBound((i) => ynew[i] < 0)) continue;
			if (Math.abs(h) <= hmin) {
				// Nothing shorter is possible. The step is taken as it is and
				// counted, so the run can say how many of its numbers it could
				// not justify; a run of them is a run that will never finish.
				// After a restart from an interpolated state a species with a
				// lifetime of femtoseconds is off its steady state by more than
				// the tolerance, and no step size mends that -- the implicit
				// step itself does.
				if (belowTolRun >= floorRun) throw fail(floorFailure(false));
				belowTolRun++;
				nbelowtol++;
				break;
			}
			let factor;
			if (firstFailure) {
				firstFailure = false;
				factor = Math.max(0.1, SAFETY * (rtol / err) ** (1 / (k + 1)));
				// Would the order below have allowed a longer step? Its error
				// is read off ∇^k y_{n+1}, which is the table's column k plus
				// the correction. A drop in order never buys a longer step
				// than the one that just failed.
				if (k > 1) {
					const errLower = errorConst[k - 1] * errorWeight.ofSum(table.cols[k], d);
					const lower = Math.max(0.1, SAFETY_LOWER * (rtol / errLower) ** (1 / k));
					if (lower > factor) {
						k--;
						factor = Math.min(1, lower);
					}
				}
			} else {
				factor = 0.5;
			}
			changeStep(factor);
			last = false;
			formW();
		}

		// --- accepted ------------------------------------------------------------
		nsteps++;
		trace.push({ t, h, k, err, newton: newtonIts, failed: stepFails });
		if (trace.length > TRACE_STEPS) trace.shift();
		stepFails = 0;
		if (nsteps > maxSteps) {
			throw fail(new SolverError('steps',
				`Exceeded ${maxSteps} steps at t=${t}. Nothing this solver can do with `
				+ 'the step size will finish this run.', t));
		}
		if (nsteps - stallStep >= stallWindow) {
			const crawling = Math.abs(tnew - stallT) < span * STALL_SPAN_FRACTION;
			const notGrowing = Math.abs(h) <= 2 * stallH;
			if (crawling && notGrowing) {
				throw fail(new SolverError('stalled',
					`The solver stopped making progress at t=${tnew}: ${stallWindow} `
					+ `accepted steps advanced the clock by less than ${span * STALL_SPAN_FRACTION}, `
					+ 'and the step size is no longer growing.', tnew));
			}
			stallStep = nsteps;
			stallT = tnew;
			stallH = Math.abs(h);
		}

		table.advance(k, d);
		if (projected) {
			for (let m = 0; m < constrained.length; m++) {
				const i = constrained[m];
				if (y[i] < 0) {
					y[i] = 0;
					negative++;
					table.forget(i);
					if (followers) followOntoZero(m, true);
				}
				// Held through this step: the derivative held back would have
				// moved the state by more than its tolerance over the step. A
				// projection alone is not a hold -- the error test bounded it.
				if (projected.push[m] * Math.abs(h) > atol[i]) held[i]++;
			}
		}

		if (events) {
			// A crossing at a requested time is put on it (see ../core/events.js).
			const hit = locateCrossing(events, t, vL, tnew, y, vR, denseAt, tStart, tspan, nextOut);
			if (hit) {
				// The table is re-expressed to end at the crossing, with the
				// step from the start of this one to it, so the state there is
				// its first column and the interpolant below covers [t, tE].
				const tE = hit.t;
				table.regrid(k, (tE - tnew) / h, (tE - t) / h);
				h = tE - t;
				hTable = h;
				tnew = tE;
				consecutive = 0;
				if (clampList) {
					for (let m = 0; m < clampList.length; m++) {
						const i = clampList[m];
						if (y[i] < 0) {
							y[i] = 0;
							if (followers) followOntoZero(m, false);
						}
					}
				}
				vR.set(hit.values);
				stopped = { t: tE, y: Float64Array.from(y), which: hit.which };
				last = true;
			}
			vL.set(vR);
		}

		while (nextOut < npts) {
			const tq = tspan[nextOut];
			if (dir * (tnew - tq) < 0) break;
			const at = tq === tnew ? y : denseAt(tq);
			record(tq, at);
			if (o.onOutput) o.onOutput(tq, at);
			nextOut++;
		}
		if (o.onAccepted) o.onAccepted(tnew, y);
		if (o.onStep && (nsteps & 15) === 0 && o.onStep(tnew, nsteps) === false) {
			throw new SolverError('aborted', 'Aborted', tnew);
		}

		t = tnew;
		// The floor follows the solution as it now stands, the last step's
		// included: a caller that restarts from here keeps it.
		if (o.autoAbstol) {
			for (let i = 0; i < neq; i++) {
				const floor = rtol * Math.abs(y[i]);
				if (floats[i] && floor > atol[i]) {
					atol[i] = floor;
					threshold[i] = floor / rtol;
				}
			}
		}
		if (last) break;

		// --- the next step's size and order ------------------------------------
		// Only after k+1 steps at constant step and order, when the whole table
		// is made of real steps at this spacing and the differences an order
		// change is judged by can be believed.
		consecutive++;
		if (consecutive >= k + 1) {
			const allowed = (e, q, safety) => (
				e > 0 ? Math.min(MAX_GROWTH, safety * (rtol / e) ** (1 / (q + 1))) : MAX_GROWTH
			);
			let bestK = k;
			let best = allowed(err, k, SAFETY);
			if (k > 1) {
				const eLower = errorConst[k - 1] * errorWeight.of(table.cols[k]);
				const g = allowed(eLower, k - 1, SAFETY_LOWER);
				if (g > best) { best = g; bestK = k - 1; }
			}
			if (k < maxOrder) {
				const eHigher = errorConst[k + 1] * errorWeight.of(table.cols[k + 2]);
				const g = allowed(eHigher, k + 1, SAFETY_HIGHER);
				if (g > best) { best = g; bestK = k + 1; }
			}
			if (best > 1) {
				k = bestK;
				h *= best;
				consecutive = 0;
			}
		}
		if (!jac?.constant) jacFresh = false;
	}

	const info = W.info;
	return {
		t: Float64Array.from(tout),
		y: yout,
		end: { t, y: Float64Array.from(y) },
		stopped,
		stats: {
			nsteps, nfailed, nfevals, npds, ndecomps, nsolves, nbelowtol, negative, held, nchecked,
			sparse: info.sparse,
			fill: info.fill,
			ordering: info.ordering,
			lu: info.lu,
			repivots: info.repivots || 0,
			fallbacks: info.fallbacks || 0,
			solver: o.bdf ? 'BDF' : 'NDF',
		},
	};
}

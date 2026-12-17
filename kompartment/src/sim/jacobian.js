/**
 * The Jacobian df/dy, generated from the model rather than probed with finite
 * differences.
 *
 * A compartment model's Jacobian is almost all zeros -- a compartment couples
 * only to the compartments it exchanges with, plus its own decay chain -- and
 * both stiff solvers want it. The pattern is worth stating rather than
 * rediscovering: without it, ros23 spends n extra evaluations of f per step
 * and ndf the same per refresh, all to work out a structure the model
 * already knows.
 *
 * Three things are generated here, from the same offsets the derivative
 * function itself uses (`makeLocator` in builder.js, passed in):
 *
 *   pattern   which (row, column) pairs can be non-zero. Structural, read off
 *             the equations -- never off a numerical probe, which would call a
 *             coefficient that happens to be zero at t0 a structural zero and
 *             then quietly drop it for the rest of the run.
 *   jvp       J*v for a seed vector v, by forward-mode differentiation of the
 *             generated code. Exact: no perturbation size to choose, no
 *             cancellation, and a staircase function contributes 0 rather than
 *             the 1e8 artefact a difference across its jump reports.
 *   colouring columns that share no row can be seeded together, so the whole
 *             matrix costs one jvp per colour -- typically five or ten, against
 *             one f per column.
 *
 * The pay-off is the sparsity, not the exactness: an exact dense Jacobian costs
 * about what the finite-difference one costs. What the pattern buys is the
 * colouring here and the sparse factorisation in ../ode/core/sparse.js.
 */

import {
	emitWithTangent, makeTape, tapePrelude, buildFunction, NoDerivative,
} from '../parser/compile.js';
import { expressionOf, tangentOf } from '../domain/availability.js';
import { FUNCTIONS, FUNCTION_ALIASES } from '../parser/functions.js';
import { resolveReference } from '../domain/systems.js';
import { FARF_EQUATION_KEYS } from '../domain/farfield.js';
import { hazardCode } from '../domain/wastepackage.js';
import { colourColumns } from '../ode/core/sparse.js';
import { DEFAULT_SOLVER } from '../ode/solvers.js';

/**
 * How many temporaries the tangent function may hoist.
 *
 * Generated tangent statements are linear in the number of AST nodes, but a
 * model that unrolls per index tuple multiplies that by the tuple count. Past
 * some size the browser spends longer compiling the function than the finite
 * differences would have cost, so the analytic path declines rather than
 * hanging the tab.
 *
 * It used to be the stack that decided, and this number chased it. A hoisted
 * temporary was a `const` in one function body, V8 gives every local a
 * register in the interpreter frame, and a large enough function could not be
 * *called*: it compiled, and the RangeError arrived on the first call, from
 * inside the solver. Worse, how large "large enough" is depends on where the
 * code runs -- measured in this browser, a **worker**, which is where runs
 * actually happen, cannot call a function of 62,000 locals, while the page
 * manages 100,000 and Node a little more. So the real ceiling was a worker's
 * stack, and it was low enough to deny model C (8,427 states,
 * 67,578 statements) its analytic Jacobian and leave it differencing a dense
 * 8,427-square matrix -- about a day's arithmetic, against two minutes.
 *
 * The temporaries are slots in an array now rather than locals -- see
 * `tapePrelude` in ../parser/compile.js -- so the frame holds a handful of
 * registers whatever the model's size, and the stack has stopped being the
 * question. What is left is compile time and the cost of a call, both mild:
 * measured in a worker, 300,000 slots compile in 176 ms and run in 10 ms,
 * where 68,000 locals could not be called at all.
 *
 * So the limit is about work now rather than about frames, and sits where a
 * Jacobian of fifteen colours still costs about a tenth of a second to form.
 * `smokeTest` below remains the real guard: a number measures one shape of
 * bigness, and another engine is not this one.
 */
const MAX_STATEMENTS = 250000;

/**
 * And how many lines it may emit at all.
 *
 * `MAX_STATEMENTS` counts hoisted temporaries, and an equation simple enough
 * to need none -- `y[3]`, a bare reference, a literal -- hoists nothing. A
 * model of a million such slots emits two million lines with a count of zero,
 * so the limit above never fires: forty megabytes of source, four seconds to
 * compile, and no analytic Jacobian worth the wait. This is the other half of
 * the same guard, in lines rather than locals.
 */
const MAX_LINES = 300000;

/**
 * How deep the smoke test calls from.
 *
 * Comfortably past the couple of dozen frames the solver adds. It matters less
 * now that the temporaries are not on the stack, and it costs nothing to keep:
 * the engine this runs in is whichever one the page was opened in, and a guard
 * that proves the function can be entered from depth proves it for all of
 * them.
 */
const SMOKE_DEPTH = 200;

/** How many passes the dependency sets get to settle before we give up. */
const MAX_PATTERN_PASSES = 12;

/**
 * A name, safe to put inside a `//` comment.
 *
 * A line break in a block name would end the comment and leave the rest of the
 * name to be compiled as source. Nothing in the corpus can do it -- project.js
 * gates names through NAME_RE -- but the generated text is a program, and a
 * program that interpolates an outside string wants two locks rather than one.
 * builder.js has the twin of this; it is not exported, so this is a copy
 * rather than an import.
 */
const inComment = (text) => String(text).replace(/[\r\n\u2028\u2029]+/g, ' ');

/**
 * The solvers the mass-balance audit's rows can be left at the diagonal for:
 * see `buildJacobian`. The NDF iterates, and differences -- when asked to, or
 * at a point where the generated matrix is not finite -- through the groups
 * made here, which keep the budgets apart (`budgetsApart`). dp45, tsit5 and
 * vern7 form no matrix, and the SciPy methods take only a generated one.
 * `auto` is explicit methods and then the NDF, so it is one of them;
 * `auto_julia` is not, because its stiff methods want the rows whole.
 *
 * Every other solver gets the rows whole. The Rosenbrocks need them, and the
 * ported methods colour the pattern for themselves when they difference, which
 * puts each budget in with states that feed it. A solver added later and not
 * named here is right from the start, and only slower.
 */
const DIAGONAL_BUDGET_IDS = new Set(['ndf', 'auto', 'dp45', 'tsit5', 'vern7', 'scipy_bdf', 'scipy_radau', 'scipy_lsoda']);

class Refused extends Error {
	constructor(message) {
		super(message);
		this.name = 'JacobianRefused';
	}
}

/** A tangent that would be too large: the ceilings below. */
class TooLarge extends Refused {}

/**
 * Proves the tangent function can be called at all.
 *
 * A generated function large enough that V8 cannot fit its frame on the stack
 * still *compiles*: `new Function` returns it, and the RangeError arrives on
 * the first call -- which would be from inside the solver, mid-run, as a
 * failure with nothing to do with the model. One call with a zero seed here
 * turns that into what it should be: the analytic path declining, and finite
 * differences instead.
 *
 * Only a RangeError counts. The equations are being evaluated at y = 0, which
 * a model is entitled to dislike -- a division, a log, a lookup outside its
 * range -- and none of that says anything about whether the function can run.
 */
function smokeTest(rawJvp, b) {
	const { nstate, nalg, runtime } = b;
	const { P, DEC, MAPS, TAB, MEM, FARF, ctx } = runtime;
	const wasT = ctx.t;
	const call = () => rawJvp(
		FUNCTIONS, ctx,
		new Float64Array(nstate), new Float64Array(nstate), new Float64Array(nstate),
		P, new Float64Array(Math.max(1, nalg)), new Float64Array(Math.max(1, nalg)),
		DEC, MAPS, TAB, MEM, FARF,
	);
	// From depth, not from here. Whether a function of this size can be
	// entered depends on how much stack is left when it is: the same function
	// that runs at the top level can fail two hundred frames down, and the
	// solver calls this one from inside its own Newton iteration. Testing it
	// at the top level answers an easier question than the one being asked.
	const deep = (d) => (d > 0 ? deep(d - 1) : call());
	try {
		deep(SMOKE_DEPTH);
	} catch (e) {
		if (e instanceof RangeError) {
			throw new Refused(
				'the generated tangent function is too large for this engine to call '
				+ `(${e.message})`,
			);
		}
		// Anything else is the model's own arithmetic at y = 0, which is not a
		// reason to decline: the real call is at a real state.
	} finally {
		ctx.t = wasT;
	}
}

/**
 * Proves the matrix it produces is made of numbers.
 *
 * An exact derivative is allowed to be infinite. `d/dA sqrt(A)` at A = 0 is
 * infinite and the rule that says so is right: a transfer of `k * sqrt(A)` out
 * of an empty compartment really does have an unbounded slope there. But a
 * column of Infinity is not a matrix anything can factorise. ros23 formed
 * I - h*d*J, got NaN out of it, and reported "the state or its derivative
 * became non-finite at t=0"; ndf reduced its step to 8e-323 and gave up on
 * the tolerances. Both messages blame the model, and the model is fine --
 * dp45, which differences nothing and forms no iteration matrix, integrates
 * it without complaint.
 *
 * So the analytic path declines here, exactly as it declines a function with
 * no derivative rule, and the solvers difference instead: a difference quotient
 * across a square root is large and finite, which is a bad approximation of an
 * infinite slope but a usable one.
 *
 * The probe is at the run's own initial state and start time -- the builder
 * hands `initialState` over for exactly this -- since that is where the
 * singularities live: sqrt(0), log(0), a compartment that has not been filled
 * yet, and an empty compartment is the commonest initial value in the corpus.
 * Probed at y = 0 instead, as a first version did, a model that starts with a
 * hundred becquerels in every compartment and takes a square root of one of
 * them lost its analytic Jacobian to a state it is never in.
 *
 * Once, at build time, so the status line can say why the run is
 * differencing. The step loop has its own, quieter guard: `evaluate` answers
 * null when a matrix it has just formed has a non-finite entry -- a
 * compartment drained to exactly zero mid-run does that to a square root --
 * and the solvers difference for that one call. See `evaluate`.
 */
function refuseNonFinite(evaluate, b) {
	const { nstate, runtime, initialState } = b;
	const { ctx } = runtime;
	const wasT = ctx.t;
	let values;
	try {
		const y0 = initialState ? initialState() : new Float64Array(nstate);
		values = evaluate(ctx.startTime, y0);
	} catch {
		// As in smokeTest: the model's own arithmetic at the start says
		// nothing about whether the matrix is usable at a real state.
		return;
	} finally {
		ctx.t = wasT;
	}
	if (values === null) {
		throw new Refused(
			'the generated Jacobian has a non-finite entry at the starting state '
			+ '(an exact derivative may be infinite where sqrt or log meets an '
			+ 'empty compartment), and an infinite entry is not a matrix a solver '
			+ 'can factorise',
		);
	}
}

/**
 * The algebraic blocks some generated lines read, as indices into
 * `algebraic`: the block owning every `X[<slot>` or `dX[<slot>` they name,
 * and for every `FARF[k]` call the path's release block, whose `needs` list
 * every setting the path reads (and, worked out semi-analytically, every rate
 * delivering into it). A slot reached through a loop is written as its block's
 * first slot plus the loop's terms (`X[84 + n0]`), and a block whose first slot
 * is 0 without it (`X[n0]`, `X[MAPS[2][n0] * 3 + n1]`: see `makeLocator` in
 * ./builder.js, which leaves a constant 0 out): such a reference reads the
 * block at slot 0. Null when the lines hand `X` over to anything else, or
 * name a slot no block owns: what they read cannot then be told from them.
 * Comments are left out, since they name blocks.
 *
 * @param {string[]} lines
 * @param {Int32Array} owner  the block index of every slot of X, -1 for none
 * @param {(k: number) => number} releaseOf  a path's release block, by FARF index
 */
export function blocksRead(lines, owner, releaseOf) {
	const read = new Set();
	for (const raw of lines) {
		const at = raw.indexOf('//');
		const code = at < 0 ? raw : raw.slice(0, at);
		if (!/X|FARF/.test(code)) continue;
		for (const m of code.matchAll(/\bFARF\[(\d+)\]/g)) {
			const k = releaseOf(Number(m[1]));
			if (!(k >= 0)) return null;
			read.add(k);
		}
		const rest = code.replace(/\bFARF\[\d+\]\.\w+\([^()]*\)/g, '');
		for (const m of rest.matchAll(/\bd?X\b(?:\[(\d+|n\d+\b|MAPS\[))?/g)) {
			if (m[1] == null) return null;
			const k = owner[/^\d/.test(m[1]) ? Number(m[1]) : 0];
			if (!(k >= 0)) return null;
			read.add(k);
		}
	}
	return read;
}

/** `read`, grown by everything its blocks read in turn. */
export function withWhatTheyRead(read, algebraic) {
	const index = new Map(algebraic.map((a, k) => [a.name, k]));
	const stack = [...read];
	while (stack.length) {
		const a = algebraic[stack.pop()];
		for (const name of [...(a.readsAlg ?? []), ...(a.needs ?? [])]) {
			const k = index.get(name);
			if (k != null && !read.has(k)) {
				read.add(k);
				stack.push(k);
			}
		}
	}
	return read;
}

/**
 * @returns {object} either { available: true, ... } or { available: false, reason }
 */
export function buildJacobian(b) {
	// A transfer whose flux is scaled by an availability is differentiated
	// like any other: its value is rate × availability, and both the columns
	// that product reads (the donor, every member of a shared group, the
	// limit's own) and its tangent are generated below from the same list of
	// terms as the value. See `availabilityTerms` in builder.js.
	//
	// It had to be all three at once. An earlier version emitted the
	// availability into the derivative and left the matrix linear, so above a
	// solubility limit Newton was told the flux still moved with the inventory
	// when it no longer did, and `examples/biosphere.json` ran to a million
	// steps and stopped -- at the moment the inventory crossed the limit,
	// whatever the limit was. A wrong matrix is far worse than none, which is
	// why the check in test/run.js compares this one with differences taken
	// across the limit.
	//
	// The mass-balance audit appends budget states that accumulate every
	// flux. They used to take the analytic matrix away from the whole run --
	// "differencing is the honest answer for an audit run" -- and on a model
	// of nine thousand states that was no answer at all: with no pattern to
	// difference through, the solver needed the matrix dense, 0.7 GB, and
	// refused.
	//
	// Nothing reads a budget state. It is an integral kept to be looked at,
	// so its column is empty and it appears in no row but its own, and the
	// rest of the matrix is exact without it. Its own row is the sum of the
	// fluxes it accumulates -- and whether that row is needed depends on the
	// solver. A Newton iteration (NDF, BDF, Radau, the ESDIRKs) converges to
	// the same solution with the budget rows left at their diagonal: the
	// budgets depend on the model and not the other way round, so each
	// iteration sets them from the state it has, and they settle one
	// iteration behind it. A Rosenbrock method puts the matrix into the
	// formula itself, and a missing row is a lower-order budget -- an audit
	// that no longer closes. So for those the rows are generated whole, at
	// the price of a colouring made much wider by rows that reach every state
	// of a nuclide.
	//
	// "At their diagonal" means an exact zero there, and differencing has to
	// keep it one: a budget differenced alongside the states that feed it
	// reads their fluxes as its own slope, and a Newton iteration with that on
	// the diagonal settles slowly or not at all. See DIAGONAL_BUDGET_IDS for
	// the solvers that can be promised the zero.
	const budget = !!(b.budget && b.budgetFamily);
	b.fullBudget = budget && !DIAGONAL_BUDGET_IDS.has(b.project?.simulation?.solver ?? DEFAULT_SOLVER);
	try {
		const made = generate(b);
		if (budget && made.available !== false) made.budgetRows = b.fullBudget ? 'exact' : 'diagonal';
		return made;
	} catch (e) {
		if (e instanceof NoDerivative || e instanceof Refused) {
			// The values are declined; the structure need not be. Where the
			// pattern was worked out before the refusal -- it is, for every
			// refusal of the tangent code -- the solvers are handed it and
			// difference through it, as they do when a numeric Jacobian is
			// asked for. Without it they differenced the whole matrix densely,
			// which on a model of nine thousand states was 0.7 GB, and refused.
			const kept = b.differencingPattern;
			if (!kept) return { available: false, reason: e.message };
			return {
				available: false, reason: e.message, pattern: kept.pattern, groups: kept.groups,
				nnz: kept.pattern.nnz, colours: kept.groups.length,
				density: kept.pattern.nnz / Math.max(1, kept.pattern.n * kept.pattern.n),
			};
		}
		throw e;
	}
}

function generate(b) {
	const { nstate, nalg, runtime } = b;

	// --- the sparsity pattern -------------------------------------------------
	const { algSource, rowSource } = patternSource(b);
	const rawAlgPattern = buildFunction(
		['SX', 'ADD', 'MAPS', 'FARF'], algSource, 'patternAlg',
	);
	const rawRowPattern = buildFunction(
		['SX', 'PAT', 'MAPS', 'DEC', 'FARF'], rowSource, 'patternRows',
	);

	const SX = Array.from({ length: Math.max(1, nalg) }, () => new Set());
	const ADD = (dst, src) => { for (const c of src) dst.add(c); };
	// A block may reference itself at another index -- `E[Cs-137]` inside E --
	// which the topological order does not resolve, so the sets are iterated
	// until they stop growing rather than filled in one pass.
	let previous = -1;
	for (let pass = 0; pass < MAX_PATTERN_PASSES; pass++) {
		rawAlgPattern(FUNCTIONS, runtime.ctx, SX, ADD, runtime.MAPS, runtime.FARF);
		let total = 0;
		for (const s of SX) total += s.size;
		if (total === previous) break;
		previous = total;
		if (pass === MAX_PATTERN_PASSES - 1) {
			throw new Refused('the algebraic dependencies did not settle');
		}
	}

	const cols = Array.from({ length: nstate }, () => new Set());
	const PAT = (row, col) => { cols[col].add(row); };
	// Every diagonal entry is present whether or not the model puts one there:
	// the solvers factorise I - h*J, so the identity contributes it anyway, and
	// a pattern that omits it would make the iteration matrix's structure
	// differ from the Jacobian's.
	for (let i = 0; i < nstate; i++) cols[i].add(i);
	rawRowPattern(
		FUNCTIONS, runtime.ctx, SX, PAT, runtime.MAPS,
		runtime.DEC, runtime.FARF,
	);

	const pattern = toCSC(cols, nstate);

	// --- one seed per colour --------------------------------------------------
	const groups = budgetsApart(colourColumns(pattern), b);
	// Kept where `buildJacobian` can find it if the tangent code below is
	// refused: the structure stands whatever becomes of the values.
	b.differencingPattern = { pattern, groups };
	// The budgets' own group, when they have one: their columns are zero, and
	// the tangent function need not be run to say so.
	const apart = b.budget && !b.fullBudget ? groups[groups.length - 1] : null;

	// --- the tangent function -------------------------------------------------
	// The column sets go with it: a couple of the rules below have to know
	// whether a quantity depends on the state at all, and that is what `SX`
	// says.
	b.SX = SX;
	// Kept until a run's first matrix has chosen how its matrices are made,
	// which may be from the lines it keeps: see `choose` below.
	let made = jvpSourceFor(b);
	const { source: jvpSource, slots, clockFirst } = made;
	const rawJvp = buildFunction(
		['y', 'v', 'dout', 'P', 'X', 'dX', 'DEC', 'MAPS', 'TAB', 'MEM', 'FARF'],
		jvpSource, 'jvp',
	);
	// The scratch the tangent function hoists into, allocated once for the
	// life of the system rather than grown a slot at a time on the first call.
	runtime.ctx.__tape = new Array(slots);
	smokeTest(rawJvp, b);

	// --- is it the same matrix at every point? --------------------------------
	const constant = isConstant(b, SX);
	// ...or at least at every state, moving with the clock alone: a linear
	// model whose rates follow time. The solver keeps the rate its Newton
	// iteration measured on such a matrix (see `stateFree` in
	// ../ode/solvers/ndf.js), which on a linear model is round-off.
	const stateFree = constant || isConstant(b, SX, false);

	// --- evaluation -----------------------------------------------------------
	const {
		P, X, DEC, MAPS, TAB, MEM, FARF, ctx,
	} = runtime;
	// The clock-only slots at `t`, which the tangent function no longer works
	// out itself (see `leftToPasses`): once per matrix, not once per colour.
	const clock = clockFirst ? runtime.clock : null;
	const dX = new Float64Array(Math.max(1, nalg));
	const seed = new Float64Array(nstate);
	const dout = new Float64Array(nstate);
	const values = new Float64Array(pattern.nnz);
	const { colPtr, rowIdx } = pattern;

	/**
	 * The Jacobian at (t, y), as the values of the pattern -- or null when
	 * the matrix it just formed has an entry that is not a number.
	 *
	 * An exact derivative is allowed to be infinite: `d/dA sqrt(A)` at A = 0
	 * is, and the rule that says so is right. But Infinity in one entry makes
	 * I - h*J unfactorisable, and a compartment can reach exactly zero in the
	 * middle of a run -- the non-negative constraint pins it there -- long
	 * after the build-time probe (`refuseNonFinite`) approved the start. So
	 * the caller is told there is no matrix this time and differences instead,
	 * which is what it would have done had there been no analytic Jacobian at
	 * all; a difference quotient across the singularity is large and finite,
	 * a poor approximation of an infinite slope but a usable one. The scan is
	 * one pass over the non-zeros, a few per cent of forming them.
	 */
	// A far-field path files its entries by colour once (`seedFor` in
	// ./farfield.js) and is told the colour each pass is on, so that a pass
	// visits only the entries of the columns it seeds: on an assessment's
	// uranium chain the paths' tangents were a quarter of its solve, walked
	// whole by each of its 65 passes. Where the busiest rows are made apart,
	// the paths file them by the rest's colours instead, and a path holding
	// one of those rows by theirs too, since their passes run it as well.
	const colouring = (gs) => {
		const colourOf = new Int32Array(nstate).fill(-1);
		gs.forEach((group, g) => { for (const j of group) colourOf[j] = g; });
		return colourOf;
	};
	const seeding = (FARF ?? []).filter((F) => typeof F?.seedFor === 'function');
	const colourOf = colouring(groups);
	for (const F of seeding) F.seedFor(groups, colourOf);
	// Each set of passes: its colours, the function its passes run, the
	// entries a pass reads back (null for every entry of its columns), and the
	// group no pass is run for, whose entries are zeros: the budgets'.
	const byColour = [{ gs: groups, fn: rawJvp, take: null, zeros: apart }];

	/**
	 * The passes a run's matrices are made by, chosen at the first matrix it
	 * asks for: a pass of the whole function per colour, or the busiest rows
	 * by passes of their own (`rowsApart`). Not before: a build that only
	 * plans a split or reads the pattern makes no matrix -- the page's
	 * coordinator builds a whole assessment to plan its parts -- and colouring
	 * the whole model twice more and filing its paths by those colours took a
	 * quarter of a second of that build. Not for a matrix made once for the
	 * whole run, nor where the builder was asked to make every colour whole
	 * (`buildSystem`'s `rowsApart`).
	 *
	 * The rows' function is not tried on arrays of zeros, as the whole one is
	 * by `smokeTest`: here that would be in the middle of a run, and a far-field
	 * path asked for its rates at settings of zero works them out from those,
	 * and lays out its layers from them where the run has not yet. Nor need it
	 * be: it is made of fewer of the whole function's own lines, and the whole
	 * function was entered from depth here and called at the run's starting
	 * state. Should it fail to be made all the same, every colour is a pass of
	 * the whole function, which makes the same matrix.
	 */
	let plan = null;
	let sets = null;
	const choose = () => {
		sets = byColour;
		try {
			const found = constant || b.rowsApart === false ? null : rowsApart(pattern, groups, b, made);
			if (found) {
				const rawRows = buildFunction(
					['y', 'v', 'dout', 'P', 'X', 'dX', 'DEC', 'MAPS', 'TAB', 'MEM', 'FARF'],
					found.source, 'jvpRows',
				);
				const { dense, rest, own } = found;
				const entries = (gs, marked) => {
					const start = new Int32Array(gs.length + 1);
					const at = [];
					gs.forEach((group, g) => {
						for (const j of group) {
							for (let k = colPtr[j]; k < colPtr[j + 1]; k++) if (dense[rowIdx[k]] === marked) at.push(k);
						}
						start[g + 1] = at.length;
					});
					return { start, at: Int32Array.from(at) };
				};
				const restOf = colouring(rest);
				const ownOf = colouring(own);
				for (const F of seeding) F.seedFor(rest, restOf);
				for (const p of b.farfLayout ?? []) {
					const F = FARF?.[p.farfIndex];
					if (typeof F?.seedFor !== 'function') continue;
					let holds = false;
					for (let r = p.base; r < p.base + p.width && !holds; r++) holds = dense[r] === 1;
					if (holds) F.seedFor(own, ownOf);
				}
				// The whole colouring's filing is not asked for again.
				for (const F of seeding) F.unseed?.(groups);
				sets = [
					{ gs: rest, fn: rawJvp, take: entries(rest, 0), zeros: b.budget && !b.fullBudget ? rest[rest.length - 1] : null },
					{ gs: own, fn: rawRows, take: entries(own, 1), zeros: null },
				];
				plan = found;
			}
		} catch {
			// A pass per colour, as `sets` already says: the same matrix.
		}
		// The generator's lines are not asked for again either.
		made = null;
		return sets;
	};
	const make = (t, y, passes) => {
		ctx.t = t;
		if (clock) clock(t, y);
		try {
			for (const { gs, fn, take, zeros } of passes) {
				for (let g = 0; g < gs.length; g++) {
					const group = gs[g];
					if (group === zeros) {
						if (take) {
							for (let q = take.start[g]; q < take.start[g + 1]; q++) values[take.at[q]] = 0;
						} else {
							for (const j of group) {
								for (let k = colPtr[j]; k < colPtr[j + 1]; k++) values[k] = 0;
							}
						}
						continue;
					}
					for (const j of group) seed[j] = 1;
					for (const F of seeding) { F.seedGroups = gs; F.seedGroup = g; }
					fn(FUNCTIONS, ctx, y, seed, dout, P, X, dX, DEC, MAPS, TAB, MEM, FARF);
					if (take) {
						for (const j of group) seed[j] = 0;
						for (let q = take.start[g]; q < take.start[g + 1]; q++) {
							const k = take.at[q];
							values[k] = dout[rowIdx[k]];
						}
					} else {
						for (const j of group) {
							seed[j] = 0;
							for (let k = colPtr[j]; k < colPtr[j + 1]; k++) values[k] = dout[rowIdx[k]];
						}
					}
				}
			}
		} finally {
			// Any other product along the state -- a sensitivity's, df/dp's --
			// is a whole pass.
			for (const F of seeding) { F.seedGroups = null; F.seedGroup = -1; }
		}
		for (let k = 0; k < values.length; k++) {
			if (!Number.isFinite(values[k])) return null;
		}
		return values;
	};
	const evaluate = (t, y) => make(t, y, sets ?? choose());

	const evaluateDense = (t, y, J) => {
		if (evaluate(t, y) === null) return null;
		// Cleared first: only the pattern's entries are written, and a caller
		// reusing a matrix would otherwise keep whatever was outside it.
		for (let i = 0; i < nstate; i++) J[i].fill(0);
		for (let j = 0; j < nstate; j++) {
			for (let k = colPtr[j]; k < colPtr[j + 1]; k++) J[rowIdx[k]][j] = values[k];
		}
		return J;
	};

	// Two things have to be true of this function, and neither is visible in
	// the source: that it can be entered at all (smokeTest, above) and that
	// what it returns is finite. Asked a pass per colour, so as not to choose
	// how a run's matrices are made: see `choose`.
	refuseNonFinite((t, y) => make(t, y, byColour), b);

	/**
	 * `J * v` in one pass, for any direction `v`.
	 *
	 * This is what the tangent function *is* -- `evaluate` above only calls it
	 * once per colour group with a seed of ones and reads the columns out. A
	 * caller that wants the product rather than the matrix can have it for the
	 * cost of one call instead of one per colour, which for forward sensitivity
	 * analysis is the difference between a tangent per parameter and a whole
	 * Jacobian per step: 158 ms against 3 on model A.
	 *
	 * `out` is filled and returned; it may be the caller's own array.
	 */
	const jvp = (t, y, v, out = new Float64Array(nstate)) => {
		ctx.t = t;
		if (clock) clock(t, y);
		out.fill(0);
		rawJvp(FUNCTIONS, ctx, y, v, out, P, X, dX, DEC, MAPS, TAB, MEM, FARF);
		return out;
	};

	return {
		available: true,
		pattern,
		groups,
		constant,
		stateFree,
		evaluate,
		jvp,
		evaluateDense,
		values,
		nnz: pattern.nnz,
		colours: groups.length,
		density: pattern.nnz / (nstate * nstate),
		// Where the busiest rows are made by passes of their own: how many rows,
		// their passes, and the passes of the whole function for the rest. Null
		// until a run's first matrix has chosen (`choose`), and where every
		// colour is a pass of the whole function. See rowsApart.
		get rowsApart() {
			return plan ? { rows: plan.rows, passes: plan.own.length, rest: plan.rest.length } : null;
		},
		source: jvpSource,
		// The busiest rows' own tangent function, once it is made.
		get rowsSource() {
			return plan ? plan.source : null;
		},
		// How much of it was compiled, once its repeated statements are loops:
		// see foldBody in ../parser/compile.js.
		compiled: rawJvp.compiled,
	};
}

/**
 * The parameter columns of every algebraic slot: the parameter slots each
 * depends on, through the algebra in between, by the walk that fills the
 * state columns for the Jacobian's pattern. Throws `Refused` where the
 * dependencies do not settle.
 */
function parameterPattern(b) {
	const { nalg, runtime } = b;
	const { algSource } = patternSource(b, { collect: 'param' });
	const rawAlgPattern = buildFunction(['SX', 'ADD', 'MAPS', 'FARF'], algSource, 'patternAlgParam');
	const SP = Array.from({ length: Math.max(1, nalg) }, () => new Set());
	const ADD = (dst, src) => { for (const c of src) dst.add(c); };
	let previous = -1;
	for (let pass = 0; pass < MAX_PATTERN_PASSES; pass++) {
		rawAlgPattern(FUNCTIONS, runtime.ctx, SP, ADD, runtime.MAPS, runtime.FARF);
		let total = 0;
		for (const s of SP) total += s.size;
		if (total === previous) break;
		previous = total;
		if (pass === MAX_PATTERN_PASSES - 1) {
			throw new Refused('the algebraic dependencies did not settle');
		}
	}
	return SP;
}

/**
 * `df/dp * w` in one pass: the driving term of the forward sensitivity
 * equations, differentiated rather than differenced.
 *
 * `S = dy/dp` satisfies `S' = J*S + df/dp`. `J*S` has always been one `jvp`
 * call; `df/dp` was a one-sided difference -- one extra evaluation of the whole
 * derivative per parameter per step, plus the invariant pass to carry the
 * perturbed parameter into the algebra that was worked out from the old one.
 * That was the single approximation left in ../sim/localsens.js and it is gone:
 * this is the same generator, seeded on the parameters instead of on the state.
 *
 * **Why it is a separate call rather than a flag on `jvp`.** The two are asked
 * for at different rates -- `J*S` once per sensitivity block per step, `df/dp`
 * once per *parameter* per step -- and the solvers only ever want the first.
 * A model that cannot produce this one still gets its Jacobian.
 *
 * **What it refuses, and why.** Three blocks carry their own runtime pieces
 * that know how to differentiate along the state and not along a parameter --
 * a semi-analytical far-field path's convolution, a waste package's hazard, a
 * disruptive event's rate. Writing the parameter half of each is a piece of
 * work rather than a line, and a wrong matrix is far worse than none, so a
 * model with any of them is refused here and differenced by the caller
 * exactly as before.
 *
 * **A far-field path on cells is differentiated through its own rates.**
 * Along a parameter its cells are states, held, so what moves is its rates:
 * nothing along a leach rate into the path or the flow of a well it releases
 * into, and along a diffusivity or a Kd its settings are worked out from, the
 * matrix's and the release weights' own tangents -- `coefficientsTangent` in
 * ../domain/farfield.js, the derivative the Jacobian takes when a setting
 * follows the state. The matched layers are held for the run, as they are
 * when the rates are worked out at a parameter moved by a difference.
 *
 * @returns {{available: true, pvp: Function, nparam: number}
 *   | {available: false, reason: string}}
 */
export function buildParamTangent(b) {
	const { nstate, nalg, nparam, runtime } = b;
	if (!(nparam > 0)) {
		return { available: false, reason: 'the model holds no parameters' };
	}
	const has = (what, list) => ((list ?? []).length
		? `a ${what}, whose derivative along a parameter is not generated`
		: null);
	const refusal = has('semi-analytical far-field path', (b.farfLayout ?? []).filter((p) => p.farf?.laplace))
		?? has('waste package', b.wasteLayout)
		?? has('disruptive event', b.disruptionLayout);
	if (refusal) {
		return { available: false, reason: `the model has ${refusal}` };
	}

	try {
		// The parameter columns of every algebraic slot, by the same walk that
		// fills the state columns. It is what says a quantity is structurally
		// still along a parameter -- and what the delay refusal below reads.
		const SP = parameterPattern(b);

		// `SX` is the name the generator reads the column sets under, and for
		// this pass the parameter sets are what "does this move?" means. The
		// state sets are put back before returning, since the caller holds the
		// same object and the Jacobian's own rules read them.
		const keep = b.SX;
		let source;
		try {
			b.SX = SP;
			source = jvpSourceFor(b, { seed: 'param' });
		} finally {
			b.SX = keep;
		}
		const raw = buildFunction(
			['y', 'v', 'dout', 'P', 'X', 'dX', 'DEC', 'MAPS', 'TAB', 'MEM', 'FARF'],
			source.source, 'pvp',
		);
		// The hoisted temporaries share one array with the Jacobian's tangent:
		// the two never run inside one another, and the prelude grows it if it
		// is short. Sized here so the first call does not.
		if ((runtime.ctx.__tape?.length ?? 0) < source.slots) {
			runtime.ctx.__tape = new Array(source.slots);
		}

		const { P, X, DEC, MAPS, TAB, MEM, FARF, ctx } = runtime;
		const dX = new Float64Array(Math.max(1, nalg));

		/**
		 * `(df/dp) * w` at (t, y), with the state held fixed.
		 *
		 * `out` is filled and returned; it may be the caller's own array.
		 */
		const pvp = (t, y, w, out = new Float64Array(nstate)) => {
			ctx.t = t;
			out.fill(0);
			raw(FUNCTIONS, ctx, y, w, out, P, X, dX, DEC, MAPS, TAB, MEM, FARF);
			return out;
		};

		// The same two questions the Jacobian's own tangent has to answer:
		// that the function can be entered at all, and that what it returns is
		// a number. A seed of ones exercises every parameter at once, at the
		// state the run starts from.
		const seed = new Float64Array(nparam).fill(1);
		const wasT = runtime.ctx.t;
		let probe;
		try {
			const y0 = b.initialState ? b.initialState() : new Float64Array(nstate);
			probe = pvp(runtime.ctx.startTime, y0, seed);
		} catch (e) {
			// The model's own arithmetic at the starting point, which says
			// nothing about whether the function is usable at a real state --
			// exactly as `smokeTest` reads it for the Jacobian.
			probe = null;
		} finally {
			runtime.ctx.t = wasT;
		}
		if (probe) {
			for (let i = 0; i < probe.length; i++) {
				if (!Number.isFinite(probe[i])) {
					return {
						available: false,
						reason: 'df/dp has a non-finite entry at the starting state, and a '
							+ 'driving term that is not a number is not one to integrate',
					};
				}
			}
		}
		return { available: true, pvp, nparam };
	} catch (e) {
		if (e instanceof NoDerivative || e instanceof Refused) {
			return { available: false, reason: e.message };
		}
		throw e;
	}
}

// --- the sparsity pattern ---------------------------------------------------

/**
 * Two generated functions: one filling each algebraic slot's set of state
 * columns, one turning those into (row, column) pairs. They are separate
 * because the first is run repeatedly to a fixed point and the second must run
 * exactly once.
 */
function patternSource(b, opts = {}) {
	const {
		project, space, algebraic, stateByName, algByName,
		makeLocator, mapIndex, emitLoop, emitByEquation, stateOffsetExpr, decaying,
		farfLayout, pathByName, farfInletExpr, dydtSlots = [], wasteLayout = [], disruptionLayout = [],
		availabilityTerms,
	} = b;

	// Which columns are being collected. `state` fills each algebraic slot's
	// set of *state* columns, which is what df/dy is read from; `param` fills
	// its set of *parameter* columns, which is what df/dp is read from. The
	// walk is the same one either way -- the only difference is which kind of
	// reference counts as a column and which is passed over -- so it is one
	// function rather than two that would drift.
	const wantParams = opts.collect === 'param';

	const { recorders } = b;
	const algLines = [];
	for (const a of algebraic) {
		// A path's release is read off its own cells with rates that may
		// themselves depend on the state, so both go into its column set --
		// the runtime object knows where its cells are and this does not.
		if (a.kind === 'farfield') {
			algLines.push(`\tFARF[${a.farfIndex}].releasePattern(SX${wantParams ? ', false' : ''});`);
			continue;
		}
		// Waste packages. The hazard reads the clock and the failure settings,
		// so it follows the state only through them; the release reads the
		// two inventories, the hazard, the instant-release fraction and the
		// degradation rate. See ../domain/wastepackage.js and the builder.
		if (a.kind === 'event:lambda') {
			// The expected-value rate follows its rate and window slots.
			const D = a.event;
			const from = Object.values(D.setting);
			if (from.length) {
				algLines.push('\t{');
				algLines.push(`\t\tconst s = SX[${a.base}];`);
				for (const f of from) algLines.push(`\t\tADD(s, SX[${f.base}]);`);
				algLines.push('\t}');
			}
			continue;
		}
		if (a.kind === 'waste_package:hazard') {
			const W = a.waste;
			const from = Object.entries(W.setting).filter(([k]) => k.startsWith('fail_')).map(([, slot]) => slot);
			// ...and the disruptive events that fail a share of these packages.
			for (const { D, share } of W.disrupted ?? []) from.push(D.lambdaSlot, share);
			if (from.length) {
				algLines.push('\t{');
				algLines.push(`\t\tconst s = SX[${a.base}];`);
				for (const f of from) algLines.push(`\t\tADD(s, SX[${f.base}]);`);
				algLines.push('\t}');
			}
			continue;
		}
		if (a.kind === 'waste_package') {
			const W = a.waste;
			for (let off = 0; off < a.width; off++) {
				algLines.push('\t{');
				algLines.push(`\t\tconst s = SX[${a.base + off}];`);
				algLines.push(`\t\ts.add(${W.intact.base + off});`);
				algLines.push(`\t\ts.add(${W.exposed.base + off});`);
				algLines.push(`\t\tADD(s, SX[${W.hazardSlot.base}]);`);
				algLines.push(`\t\tADD(s, SX[${W.setting.irf.base + off}]);`);
				algLines.push(`\t\tADD(s, SX[${W.setting.degradation_rate.base + off}]);`);
				algLines.push('\t}');
			}
			continue;
		}
		// A table read at the clock depends on no state at all, so its column
		// set stays empty and nothing that reads it gains an entry from it.
		if (a.kind === 'lookup') continue;

		// A block that remembers depends on whatever its parts do, plus -- for
		// a running mean -- the state carrying its integral. A snapshot and a
		// delay report the past, which no present state can move, so neither
		// gains a column.
		if (a.recorder) {
			const rec = a.recorder;
			const from = [];
			if (rec.kind === 'min_max' || rec.kind === 'running_mean') from.push(rec.aux.target);
			if (rec.kind === 'trigger') from.push(rec.aux.first, rec.aux.second);
			if (!from.length && !rec.state) continue;
			for (let off = 0; off < a.width; off++) {
				algLines.push('\t{');
				algLines.push(`\t\tconst s = SX[${a.base + off}];`);
				// A running mean's own integral is a state, so it is a column
				// of df/dy and never one of df/dp.
				if (rec.state && !wantParams) algLines.push(`\t\ts.add(${rec.state.base + off});`);
				for (const f of from) algLines.push(`\t\tADD(s, SX[${f.base + off}]);`);
				algLines.push('\t}');
			}
			continue;
		}
		const record = (ast, locate, slotExpr, indent) => {
			const refs = refNodes(ast);
			if (!refs.length) return;
			const body = [];
			for (const r of refs) {
				const loc = locate(r.name, r.indices, r);
				const own = wantParams ? 'param' : 'state';
				if (loc.kind === own) body.push(`${indent}\ts.add(${loc.offset});`);
				else if (loc.kind === 'alg') body.push(`${indent}\tADD(s, SX[${loc.offset}]);`);
			}
			if (!body.length) return;
			algLines.push(`${indent}{`);
			algLines.push(`${indent}\tconst s = SX[${slotExpr}];`);
			algLines.push(...body);
			algLines.push(`${indent}}`);
		};

		if (a.width === 1 && a.dims.length === 0) {
			record(a.asts[0], makeLocator(a, [], null, {}), String(a.base), '\t');
		} else if (a.uniform) {
			emitLoop(algLines, space, a.dims, '\t', (vars, offExpr, indent) => {
				record(a.asts[0], makeLocator(a, a.dims, vars, null),
					`${a.base} + ${offExpr}`, indent);
			});
		} else {
			emitByEquation(algLines, space, a, '\t', ({ ast, vars, tuple, slot, indent }) => {
				record(ast, makeLocator(a, a.dims, vars, tuple), slot, indent);
			});
		}
		// A transfer with an availability is rate × availability, and the
		// availability reads the donor -- every member of its group, for a
		// shared scheme -- and whatever its limit or coefficients read. The
		// transfer's rows take all of it below, as they take the rate's.
		if (a.availability) {
			const t = a.block;
			const src = stateByName.get(t.from);
			const { scheme, operands } = a.availability;
			emitLoop(algLines, space, a.dims, '\t', (vars, offExpr, indent) => {
				algLines.push(`${indent}{`);
				algLines.push(`${indent}\tconst s = SX[${a.base} + ${offExpr}];`);
				// The inventories are state columns, and so no part of df/dp.
				if (!wantParams) {
					for (const term of availabilityTerms(t, scheme, src, a, space, vars, mapIndex)) {
						algLines.push(term.when
							? `${indent}\tif (${term.when}) s.add(${term.off});`
							: `${indent}\ts.add(${term.off});`);
					}
				}
				for (const op of Object.values(operands)) {
					algLines.push(`${indent}\tADD(s, SX[${op.base} + ${offExpr}]);`);
				}
				algLines.push(`${indent}}`);
			});
		}
	}

	const rowLines = [];
	// The audit's rows, whole, for a solver that needs them: see
	// `buildJacobian`. Placed exactly where the derivative writes them, by the
	// derivative's own arithmetic.
	const BF = b.fullBudget && !wantParams ? b.budgetFamily : null;
	for (const t of project.transfers) {
		const alg = algByName.get(t.qname ?? t.name);
		const src = t.from ? stateByName.get(t.from) : null;
		const tgt = t.to ? stateByName.get(t.to) : null;
		const path = t.to && !tgt ? pathByName.get(t.to) : null;
		rowLines.push(`\t// transfer ${inComment(t.name)}`);
		emitLoop(rowLines, space, alg.dims, '\t', (vars, offExpr, indent) => {
			const resolveState = (entry) => stateOffsetExpr(
				space, alg.dims, vars, entry, t.name, mapIndex,
			);
			rowLines.push(`${indent}{`);
			rowLines.push(`${indent}\tconst cols = SX[${alg.base} + ${offExpr}];`);
			const rows = [];
			if (src) rows.push(`const rs = ${resolveState(src)};`);
			if (tgt) rows.push(`const rt = ${resolveState(tgt)};`);
			if (path) {
				rows.push(`const rt = ${
					farfInletExpr(space, alg.dims, vars, path, t.name, mapIndex)};`);
			}
			for (const line of rows) rowLines.push(`${indent}\t${line}`);
			// The flux is donor * rate, so it depends on the donor itself as
			// well as on everything the rate depends on.
			if (t.multiply_by_donor) {
				if (src) rowLines.push(`${indent}\tPAT(rs, rs);`);
				if (tgt || path) rowLines.push(`${indent}\tPAT(rt, rs);`);
			}
			rowLines.push(`${indent}\tfor (const c of cols) {`);
			if (src) rowLines.push(`${indent}\t\tPAT(rs, c);`);
			if (tgt || path) rowLines.push(`${indent}\t\tPAT(rt, c);`);
			rowLines.push(`${indent}\t}`);
			for (const r of BF ? budgetRowsOfTransfer(BF, t, src, tgt, alg.dims, vars) : []) {
				if (t.multiply_by_donor && src) rowLines.push(`${indent}\tPAT(${r.row}, rs);`);
				rowLines.push(`${indent}\tfor (const c of cols) PAT(${r.row}, c);`);
			}
			rowLines.push(`${indent}}`);
		});
	}

	for (const s of project.inflows) {
		const alg = algByName.get(s.qname ?? s.name);
		const tgt = stateByName.get(s.to);
		const path = tgt ? null : pathByName.get(s.to);
		rowLines.push(`\t// source ${inComment(s.name)}`);
		emitLoop(rowLines, space, alg.dims, '\t', (vars, offExpr, indent) => {
			const row = tgt
				? stateOffsetExpr(space, alg.dims, vars, tgt, s.name, mapIndex)
				: farfInletExpr(space, alg.dims, vars, path, s.name, mapIndex);
			rowLines.push(`${indent}{`);
			rowLines.push(`${indent}\tconst r = ${row};`);
			rowLines.push(`${indent}\tfor (const c of SX[${alg.base} + ${offExpr}]) PAT(r, c);`);
			if (BF && tgt) {
				rowLines.push(`${indent}\tfor (const c of SX[${alg.base} + ${offExpr}]) `
					+ `PAT(${BF.budgetAt('in', BF.endpointFamily(tgt, alg.dims, vars))}, c);`);
			}
			rowLines.push(`${indent}}`);
		});
	}

	// A compartment's explicit dy/dt term: a rate into its own row, so the
	// row depends on whatever the term reads -- the compartment itself, very
	// often, which is what makes `-k*C` a diagonal entry.
	for (const slot of dydtSlots) {
		const st = stateByName.get(slot.stateName);
		rowLines.push(`\t// dy/dt term of ${inComment(st.name)}`);
		emitLoop(rowLines, space, slot.dims, '\t', (vars, offExpr, indent) => {
			rowLines.push(`${indent}for (const c of SX[${slot.base} + ${offExpr}]) `
				+ `PAT(${st.base} + ${offExpr}, c);`);
			if (BF) {
				rowLines.push(`${indent}for (const c of SX[${slot.base} + ${offExpr}]) `
					+ `PAT(${BF.budgetAt('explicit', BF.endpointFamily(st, slot.dims, vars))}, c);`);
			}
		});
	}

	// Waste packages: the intact row is -h P, so it depends on P and on what
	// the hazard does; the exposed row is h P - release, so on P, on the
	// hazard's columns and on the release's, which include itself. Where the
	// release goes is an ordinary transfer, above with the rest of them.
	for (const W of wasteLayout) {
		rowLines.push(`\t// waste packages ${inComment(W.q)}`);
		for (let off = 0; off < W.width; off++) {
			const P = W.intact.base + off;
			const M = W.exposed.base + off;
			rowLines.push('\t{');
			rowLines.push(`\t\tPAT(${P}, ${P});`);
			rowLines.push(`\t\tPAT(${M}, ${P});`);
			rowLines.push(`\t\tfor (const c of SX[${W.hazardSlot.base}]) { PAT(${P}, c); PAT(${M}, c); }`);
			rowLines.push(`\t\tfor (const c of SX[${W.releaseSlot.base + off}]) PAT(${M}, c);`);
			rowLines.push('\t}');
		}
		// A release delivered nowhere audited has left: the derivative adds it
		// to the budget's `out`.
		if (BF && !releaseCarried(project, stateByName, W)) {
			emitLoop(rowLines, space, W.intact.dims, '\t', (vars, offExpr, indent) => {
				rowLines.push(`${indent}for (const c of SX[${W.releaseSlot.base} + ${offExpr}]) `
					+ `PAT(${BF.budgetAt('out', BF.familyExpr(W.intact.dims, vars))}, c);`);
			});
		}
	}

	// Disruptive events: the count's row takes the rate's columns; a move is a
	// first-order transfer of the share, so its two rows depend on the donor
	// and on whatever the rate and the share do.
	for (const D of disruptionLayout) {
		rowLines.push(`\t// disruptive event ${inComment(D.q)}`);
		rowLines.push(`\tfor (const c of SX[${D.lambdaSlot.base}]) PAT(${D.entry.base}, c);`);
		D.actions.forEach((a, k) => {
			if (a.kind !== 'move') return;
			const A = stateByName.get(a.from);
			const B = a.to ? stateByName.get(a.to) : null;
			for (let off = 0; off < A.width; off++) {
				const rows = [A.base + off, ...(B ? [B.base + off] : [])];
				for (const r of rows) {
					rowLines.push(`\tPAT(${r}, ${A.base + off});`);
					rowLines.push(`\tfor (const c of SX[${D.lambdaSlot.base}]) PAT(${r}, c);`);
					rowLines.push(`\tfor (const c of SX[${D.shares[k].base}]) PAT(${r}, c);`);
				}
			}
			// A move out of the model is the budget's `out`.
			if (BF && !B) {
				emitLoop(rowLines, space, A.dims, '\t', (vars, offExpr, indent) => {
					const r = BF.budgetAt('out', BF.familyExpr(A.dims, vars));
					rowLines.push(`${indent}PAT(${r}, ${A.base} + ${offExpr});`);
					rowLines.push(`${indent}for (const c of SX[${D.lambdaSlot.base}]) PAT(${r}, c);`);
					rowLines.push(`${indent}for (const c of SX[${D.shares[k].base}]) PAT(${r}, c);`);
				});
			}
		});
	}

	// A path's own rows: transport between its cells, decay within them, and
	// whatever its rates depend on. Where its release goes is an ordinary
	// transfer, and is above with the rest of them.
	for (const p of farfLayout ?? []) {
		rowLines.push(`\t// far-field path ${inComment(p.name)}`);
		rowLines.push(`\tFARF[${p.farfIndex}].pattern(PAT, SX, ${
			p.decaySlot == null ? 'null' : `DEC[${p.decaySlot}]`});`);
	}

	// A running mean's own row: `dS/dt = target`, so it takes the target's
	// columns.
	for (const rec of recorders ?? []) {
		if (rec.kind !== 'running_mean') continue;
		rowLines.push(`\t// running mean ${inComment(rec.name)}`);
		for (let off = 0; off < rec.width; off++) {
			rowLines.push(`\tfor (const c of SX[${rec.aux.target.base + off}]) `
				+ `PAT(${rec.state.base + off}, c);`);
		}
	}

	for (const s of decaying ?? []) {
		const strideM = space.strides(s.dims)[s.m];
		rowLines.push(`\t// decay and ingrowth in ${inComment(s.name)}`);
		emitLoop(rowLines, space, s.dims, '\t', (vars, offExpr, indent) => {
			const nm = vars[s.m];
			rowLines.push(`${indent}{`);
			rowLines.push(`${indent}\tconst si = ${s.base} + ${offExpr};`);
			rowLines.push(`${indent}\tconst D = DEC[${s.slot}];`);
			rowLines.push(`${indent}\tPAT(si, si);`);
			if (BF) rowLines.push(`${indent}\tPAT(${BF.budgetAt('decay', BF.familyExpr(s.dims, vars))}, si);`);
			rowLines.push(`${indent}\tconst o = D.ioff[${nm}], c = D.icnt[${nm}];`);
			rowLines.push(`${indent}\tfor (let q = 0; q < c; q++) {`);
			rowLines.push(`${indent}\t\tPAT(si, si + (D.ipar[o + q] - ${nm}) * ${strideM});`);
			if (BF) {
				rowLines.push(`${indent}\t\tPAT(${BF.budgetAt('ingrowth', BF.familyExpr(s.dims, vars))}, `
					+ `si + (D.ipar[o + q] - ${nm}) * ${strideM});`);
			}
			rowLines.push(`${indent}\t}`);
			rowLines.push(`${indent}}`);
		});
	}

	// The sub-set tables the budget rows are addressed through, declared
	// before anything uses them -- and after everything above has asked.
	if (BF) rowLines.unshift(...BF.mapsSource());

	return {
		algSource: algLines.join('\n') || '\t// nothing algebraic',
		rowSource: rowLines.join('\n') || '\t// no connections',
	};
}

/**
 * The colouring, with the audit's budgets taken out into one group of their
 * own when their rows are left at the diagonal.
 *
 * A budget column holds only its diagonal, which shares a row with no other
 * column, so the colouring is free to put it in any group -- and does, with
 * the first. Differenced there, the quotient in its row is the flux of every
 * state in the group that feeds it, and that lands on the diagonal. In a
 * group of budgets only, the perturbation moves nothing, since nothing reads
 * a budget, and every quotient is exactly zero. One more evaluation when the
 * matrix is differenced; none when it is generated.
 */
function budgetsApart(groups, b) {
	if (!b.budget || b.fullBudget) return groups;
	const from = b.budget.base;
	const to = from + b.budget.terms.length * b.budget.nfam;
	const rest = groups.map((g) => g.filter((j) => j < from || j >= to)).filter((g) => g.length > 0);
	rest.push(Int32Array.from({ length: to - from }, (_, i) => from + i));
	return rest;
}

/**
 * The fewest colours a matrix needs before its busiest rows are worth a look:
 * below this a handful of rows cannot be holding many passes up.
 */
const ROWS_APART_FROM = 12;

/**
 * The busiest rows of the matrix, made by passes of their own, where that pays.
 *
 * A colouring needs at least as many colours as its busiest row has entries,
 * and a few rows that gather from many states set that number for the whole
 * matrix. On an assessment's uranium chain, 90 of 56,475 rows -- inventories
 * summed over many compartments and the first cells of far-field paths, which
 * many routes deliver into -- hold 1.8 % of its entries and make 65 colours of
 * a matrix whose other rows colour in 18. So those rows are coloured by their
 * own pattern, and each of their passes runs a tangent of them alone (`rowsOnly`
 * in `jvpSourceFor`), which works out nothing but the terms that write them;
 * the rest of the matrix is coloured without them and made by the whole
 * tangent function, as all of it was. Each entry is still made once, by a pass
 * seeding its column and, of the columns its row reads, no other, through the
 * same terms in the same order, so it has the bits it had.
 *
 * The rows are those with more entries than a third of the colours. It is done
 * where the rest's passes of the whole function and the rows' passes of their
 * own, each pass weighed by the lines it runs, come to at most half of the
 * whole function's passes over every colour; the colourings are not paid for
 * where the rows' function alone is half the whole one's lines.
 *
 * @returns {null | {dense: Uint8Array, rows: number, rest: Int32Array[],
 *   own: Int32Array[], source: string}}  `rest` is budgetsApart's, the
 *   budgets' own group last where they have one; `own` holds only columns that
 *   reach a marked row
 */
function rowsApart(pattern, groups, b, made) {
	const { n, colPtr, rowIdx } = pattern;
	if (groups.length < ROWS_APART_FROM || !made.rowsOnly) return null;
	const count = new Int32Array(n);
	for (let k = 0; k < rowIdx.length; k++) count[rowIdx[k]]++;
	const most = Math.floor(groups.length / 3);
	const dense = new Uint8Array(n);
	let rows = 0;
	for (let i = 0; i < n; i++) {
		if (count[i] > most) {
			dense[i] = 1;
			rows++;
		}
	}
	if (rows === 0) return null;
	const only = made.rowsOnly(dense);
	if (!only || only.lines * 2 > made.lines) return null;
	// The pattern's entries in the marked rows, or in the others.
	const part = (marked) => {
		const cp = new Int32Array(n + 1);
		const ri = [];
		for (let j = 0; j < n; j++) {
			for (let k = colPtr[j]; k < colPtr[j + 1]; k++) if (dense[rowIdx[k]] === marked) ri.push(rowIdx[k]);
			cp[j + 1] = ri.length;
		}
		return { n, nnz: ri.length, colPtr: cp, rowIdx: Int32Array.from(ri) };
	};
	const occupied = (p, gs) => gs.map((g) => g.filter((j) => p.colPtr[j + 1] > p.colPtr[j])).filter((g) => g.length);
	const others = part(0);
	const busy = part(1);
	const rest = budgetsApart(occupied(others, colourColumns(others)), b);
	const own = occupied(busy, colourColumns(busy));
	if ((rest.length * made.lines + own.length * only.lines) * 2 > groups.length * made.lines) return null;
	return { dense, rows, rest, own, source: only.source };
}

/**
 * The budget rows a transfer's flux lands in, as the derivative writes them:
 * out of the model from its donor's family, into it at its recipient's, and
 * between two families when it crosses from one to another -- a
 * per-nuclide compartment draining into one indexed by nothing. `sign` is
 * the sign the flux carries into that row. A transfer out of a waste package
 * is a move between audited inventories, not an arrival.
 */
function budgetRowsOfTransfer(BF, t, src, tgt, dims, vars) {
	const fS = src ? BF.endpointFamily(src, dims, vars) : null;
	const fT = tgt ? BF.endpointFamily(tgt, dims, vars) : null;
	const rows = [];
	if (src && !tgt) rows.push({ row: BF.budgetAt('out', fS), sign: '+' });
	if (!src && tgt && !BF.wasteNames.has(t.from)) rows.push({ row: BF.budgetAt('in', fT), sign: '+' });
	if (src && tgt && fS !== fT) {
		rows.push({ row: BF.budgetAt('between', fS), sign: '-' });
		rows.push({ row: BF.budgetAt('between', fT), sign: '+' });
	}
	return rows;
}

/** Whether a waste package's release is delivered into an audited compartment. */
function releaseCarried(project, stateByName, W) {
	return project.transfers.some((t) => t.from === W.q && t.to != null && stateByName.has(t.to));
}

// --- the tangent function ---------------------------------------------------

function jvpSourceFor(b, opts = {}) {
	const {
		project, space, algebraic, stateByName, algByName,
		makeLocator, makeCall, mapIndex, emitLoop, emitByEquation, stateOffsetExpr,
		decaying, recorders, farfLayout, pathByName, farfInletExpr, dydtSlots = [], wasteLayout = [],
		disruptionLayout = [], availabilityTerms, availabilitySum,
	} = b;

	/**
	 * Which direction the tangent is taken along.
	 *
	 *   state   `v` seeds the state vector, the derivative is J*v, and a
	 *           parameter is a constant. This is df/dy, and is what the
	 *           solvers want.
	 *   param   `v` seeds the *parameters*, the derivative is (df/dp)*v, and
	 *           the state is held fixed. This is the driving term of the
	 *           forward sensitivity equations, `S' = J*S + df/dp`.
	 *
	 * One generator rather than two, because the two differ in exactly three
	 * places -- which reference carries the seed, which column set says a
	 * quantity is structurally still, and which terms of the assembly survive
	 * -- and a second copy of nine hundred lines of code generation would
	 * disagree with this one about a rule within a month.
	 */
	const alongState = (opts.seed ?? 'state') === 'state';

	// Along the state, a block the builder works out once for the run or once
	// per instant (its slot class 0 or 1) cannot move with the state: its
	// tangent is exactly zero, and its value is what the builder's own passes
	// put in X. So it is not emitted at all, and `generate` runs the clock pass
	// once before the colours instead -- where the tangent function used to
	// work every one of those blocks out again for every colour, and they are
	// most of a landscape model (only 216 of 65,751 slots of model A follow the
	// state). Along a parameter they move, and are emitted as before.
	const slotClass = alongState && b.runtime?.clock ? b.slotClass : null;
	const leftToPasses = (a) => slotClass != null && a.width > 0 && slotClass[a.base] < 2;
	let skipped = 0;
	// And a moving block the derivative does not read -- a dose, worked out for
	// the results -- has no part in its Jacobian: the builder's
	// `derivativeBlocks`, the blocks its own derivative runs. Checked at the
	// end against what the tangent function reads.
	const derivativeOnly = slotClass && b.derivativeBlocks && !opts.everyBlock ? b.derivativeBlocks : null;
	const leftOut = new Set();
	// [from, to) line ranges of what is left out, cut once the ceilings are judged.
	const cuts = [];
	// Where each algebraic block's lines lie, by its place in `algebraic`, and
	// each term of the assembly's, with the rows of the state it writes: what
	// `rowsOnly` below makes the tangent of a few rows from.
	const blockAt = [];
	const terms = [];

	const lines = [];
	// One counter for the whole function: a temporary emitted at top level
	// would otherwise be redeclared by the next block.
	const tape = makeTape('\t');
	const fresh = (indent) => {
		tape.lines = [];
		tape.cse = new Map();
		tape.indent = indent;
		return tape;
	};

	// Whether a block's value can move with the state at all.
	//
	// `SX` is the column set of every algebraic slot, filled by the pattern
	// pass before this runs. Empty means nothing in that slot follows a
	// compartment -- so its tangent is not merely zero at runtime, it is
	// structurally zero, and `dX` is written 0 for it either way.
	//
	// Saying so here matters for more than the size of the generated code. A
	// rule that will not differentiate a *live* argument -- a lookup table
	// whose own points move with the state -- decides that by asking whether
	// the argument has a tangent at all, and a symbolic `dX[i]` answered yes
	// for a table read at the clock. One landscape model's flow of water out
	// of an object is `interpolationUseEndValues(time, ..., WF_out_marine,
	// ...)` with `WF_out_marine` a time series: nothing in it follows the
	// state, and the whole 2,757-state model was declining an analytic
	// Jacobian over it -- falling back to a dense finite-difference matrix
	// that costs 2,757 evaluations of f to form and a dense factorisation to
	// use.
	//
	// The pattern is already the authority on which entries the matrix has,
	// so trusting it here adds no risk that was not already taken.
	const SX = b.SX ?? [];
	const still = new Map();
	const doesNotMove = (target) => {
		if (!target || target.base == null) return false;
		if (still.has(target)) return still.get(target);
		let answer = true;
		for (let i = 0; i < target.width; i++) {
			if (SX[target.base + i]?.size) { answer = false; break; }
		}
		still.set(target, answer);
		return answer;
	};

	const tangentResolver = (locate) => (name, index, node) => {
		const loc = locate(name, index, node);
		// Whichever of the two the seed is on carries it; the other is a
		// constant along this direction and its tangent is structurally zero,
		// which is what lets whole sub-expressions fold away.
		if (loc.kind === 'state') {
			return { value: `y[${loc.offset}]`, tangent: alongState ? `v[${loc.offset}]` : null };
		}
		if (loc.kind === 'param') {
			return { value: `P[${loc.offset}]`, tangent: alongState ? null : `v[${loc.offset}]` };
		}
		return {
			value: `X[${loc.offset}]`,
			tangent: doesNotMove(loc.target) ? null : `dX[${loc.offset}]`,
		};
	};

	// The temporaries live in an array on the context rather than in locals:
	// see `tapePrelude` in ../parser/compile.js. Declared once, at the top.
	lines.push(tapePrelude('\t'));
	lines.push('// --- algebraic blocks and their tangents ---');
	for (let ai = 0; ai < algebraic.length; ai++) {
		const a = algebraic[ai];
		// A block the tangent leaves out is still emitted, and cut from the
		// source at the end. The ceilings below were set for the tangent as it
		// was before anything was left out, so they are judged on that: a model
		// whose whole tangent is too large differences its Jacobian, as it did.
		const cut = leftToPasses(a) ? 'passes'
			: (derivativeOnly && a.width > 0 && !derivativeOnly.has(a.name) ? 'unread' : null);
		const from = lines.length;
		const counted = tape.count;
		try {
			// Sanitised for the same reason builder.js does it: a name with a line
			// break in it would end this comment and compile as source.
			lines.push(`\t// ${a.kind} ${inComment(a.name)}`);
			if (a.kind === 'lookup') {
				// The value still has to be computed -- whatever reads it reads X --
				// but its tangent along any state direction is exactly zero.
				if (a.width === 1 && a.dims.length === 0) {
					lines.push(`\tX[${a.base}] = TAB[${a.tab}].at(ctx.t);`);
					lines.push(`\tdX[${a.base}] = 0;`);
				} else {
					emitLoop(lines, space, a.dims, '\t', (vars, offExpr, indent) => {
						lines.push(
							`${indent}X[${a.base} + ${offExpr}] = TAB[${a.tab} + ${offExpr}].at(ctx.t);`,
						);
						lines.push(`${indent}dX[${a.base} + ${offExpr}] = 0;`);
					});
				}
				continue;
			}
			// A path's release: `sum(w(X)*y)` over a couple of its own cells, so
			// the tangent carries both the seed and, when a rate follows the
			// state, the rate's own tangent. It writes X as well as dX, since the
			// value has to be there for whatever reads it. Along a parameter the
			// cells are held, and the release moves only with the weights: see
			// `releaseAlongParameter`.
			if (a.kind === 'farfield') {
				lines.push(`\tFARF[${a.farfIndex}].release(y, X, ctx.t);`);
				lines.push(alongState
					? `\tFARF[${a.farfIndex}].releaseTangent(y, v, X, dX, ctx.t);`
					: `\tFARF[${a.farfIndex}].releaseAlongParameter(y, X, dX);`);
				continue;
			}
			// Waste packages. The hazard is a function of the clock and of settings
			// that are, in any model so far, constants: its tangent is then zero
			// exactly. A failure setting that follows the state would need the
			// hazard differentiated in each of its closed forms, and that is
			// refused rather than approximated -- the solvers difference instead.
			if (a.kind === 'waste_package:hazard') {
				const W = a.waste;
				const moving = Object.entries(W.setting)
					.filter(([k, slot]) => k.startsWith('fail_') && b.SX?.[slot.base]?.size);
				for (const { D, share } of W.disrupted ?? []) {
					if (b.SX?.[D.lambdaSlot.base]?.size) moving.push([`${D.q}'s rate`]);
					if (b.SX?.[share.base]?.size) moving.push([`${D.q}'s share`]);
				}
				if (moving.length) {
					throw new Refused(
						`'${inComment(W.q)}' fails by a setting that follows the state `
						+ `(${moving.map(([k]) => k).join(', ')}), and the hazard's derivative `
						+ 'along it is not one to guess at',
					);
				}
				const at = (key) => (W.setting[key] ? `X[${W.setting[key].base}]` : '0');
				const extra = (W.disrupted ?? [])
					.map(({ D, share }) => ` + X[${D.lambdaSlot.base}] * X[${share.base}]`).join('');
				lines.push(`\tX[${a.base}] = ${hazardCode(W.failure, {
					t: 'ctx.t', from: at('fail_from'), to: at('fail_to'), start: at('fail_start'),
					rate: at('fail_rate'), scale: at('fail_scale'), shape: at('fail_shape'),
				})}${extra};`);
				lines.push(`\tdX[${a.base}] = 0;`);
				continue;
			}
			// An event's expected-value rate: the rate gated by its window, with
			// no tangent unless a rate or a window follows the state, which is
			// refused for the same reason a moving failure setting is.
			if (a.kind === 'event:lambda') {
				const D = a.event;
				if (Object.values(D.setting).some((slot) => b.SX?.[slot.base]?.size)) {
					throw new Refused(
						`'${inComment(D.q)}' happens at a rate or in a window that follows the state, `
						+ 'and the derivative of that is not one to guess at',
					);
				}
				if (D.timing !== 'poisson') {
					lines.push(`\tX[${a.base}] = 0;`);
				} else {
					const from = D.setting.from ? `X[${D.setting.from.base}]` : 'ctx.startTime';
					const until = D.setting.until ? `X[${D.setting.until.base}]` : 'ctx.endTime';
					lines.push(`\tX[${a.base}] = ctx.dis[${D.index}] * `
						+ `(ctx.t >= ${from} && ctx.t < ${until} ? X[${D.setting.rate.base}] : 0);`);
				}
				lines.push(`\tdX[${a.base}] = 0;`);
				continue;
			}
			// The release, h P irf + d M, differentiated: through the two
			// inventories always, and through the fraction and the rate when
			// either follows the state.
			if (a.kind === 'waste_package') {
				const W = a.waste;
				const haz = `X[${W.hazardSlot.base}]`;
				for (let off = 0; off < a.width; off++) {
					const P = W.intact.base + off;
					const M = W.exposed.base + off;
					// A rate per index, like the fraction: see WASTE_NUCLIDE_KEYS.
					const deg = `X[${W.setting.degradation_rate.base + off}]`;
					const dDeg = b.SX?.[W.setting.degradation_rate.base + off]?.size
						? `dX[${W.setting.degradation_rate.base + off}]` : null;
					const irf = `X[${W.setting.irf.base + off}]`;
					const dIrf = b.SX?.[W.setting.irf.base + off]?.size ? `dX[${W.setting.irf.base + off}]` : null;
					lines.push(`\tX[${a.base + off}] = ${haz} * y[${P}] * ${irf} + ${deg} * y[${M}];`);
					lines.push(`\tdX[${a.base + off}] = ${haz} * (v[${P}] * ${irf}`
						+ `${dIrf ? ` + y[${P}] * ${dIrf}` : ''}) + ${deg} * v[${M}]`
						+ `${dDeg ? ` + ${dDeg} * y[${M}]` : ''};`);
				}
				continue;
			}
			// A block that remembers. Each is differentiable exactly, and each in
			// its own way:
			//
			//   min/max        max(so far, target), whose derivative is the
			//                  target's when the target is the extreme and zero
			//                  when it is not -- which is the derivative of `max`
			//                  wherever one exists
			//   running mean   the integral divided by the time it covers, so the
			//                  tangent is the integral's over the same time
			//   snapshot,      the past, which no present state can move
			//   delay
			//   discrete event an ordinary difference of two expressions
			if (a.recorder) {
				const rec = a.recorder;
				for (let off = 0; off < a.width; off++) {
					const i = a.base + off;
					const at = (slot) => `X[${slot.base + off}]`;
					const dat = (slot) => `dX[${slot.base + off}]`;
					const mem = `MEM[${rec.mem + off}]`;
					switch (rec.kind) {
						case 'min_max':
							lines.push(`\tX[${i}] = ${mem}.extreme(ctx.t, ${at(rec.aux.target)});`);
							lines.push(`\tdX[${i}] = X[${i}] === ${at(rec.aux.target)} `
								+ `? ${dat(rec.aux.target)} : 0;`);
							break;
						case 'running_mean': {
							const st = rec.state.base + off;
							lines.push(`\tX[${i}] = ${mem}.mean(ctx.t, y[${st}], ${at(rec.aux.target)});`);
							lines.push(`\t{`);
							lines.push(`\t\tconst el = ${mem}.elapsedAt(ctx.t);`);
							lines.push(`\t\tdX[${i}] = el > 0 ? ${alongState ? `v[${st}] / el` : '0'} `
								+ `: ${dat(rec.aux.target)};`);
							lines.push(`\t}`);
							break;
						}
						case 'snapshot':
							lines.push(`\tX[${i}] = ${mem}.held(ctx.t);`);
							lines.push(`\tdX[${i}] = 0;`);
							break;
						case 'delay':
							// A delay reports the past, which no present state can
							// move -- *unless the lag itself does*. Then the value
							// slides along the recorded history as the state
							// changes, and `dX = 0` is a Jacobian entry that is
							// simply missing. Refused rather than guessed: the
							// derivative of a lerp over a history is not something
							// to invent, and the solvers fall back to differencing,
							// which gets it right.
							if (b.SX?.[rec.aux.delay.base + off]?.size) {
								throw new Refused(
									'a delay whose lag depends on the state: its value slides '
									+ 'along the recorded history as the state changes, and '
									+ 'that derivative is not one to guess at',
								);
							}
							lines.push(`\tX[${i}] = ${mem}.delayed(ctx.t, ${at(rec.aux.delay)});`);
							lines.push(`\tdX[${i}] = 0;`);
							break;
						default:
							lines.push(`\tX[${i}] = ${at(rec.aux.first)} - ${at(rec.aux.second)};`);
							lines.push(`\tdX[${i}] = ${dat(rec.aux.first)} - ${dat(rec.aux.second)};`);
							break;
					}
				}
				continue;
			}

			const emitOne = (ast, locate, call, slotExpr, indent) => {
				const t = fresh(indent);
				let r;
				try {
					r = emitWithTangent(ast, tangentResolver(locate), t, call);
				} catch (e) {
					// Which block it was. Without this the whole model declines an
					// analytic Jacobian over one equation and the panel says only
					// what the function was -- leaving no way to find the block and
					// no way to know that rewriting it would make the model fast.
					if (e instanceof NoDerivative) {
						throw new NoDerivative(`${e.what} in '${inComment(a.name)}'`);
					}
					throw e;
				}
				lines.push(...t.lines);
				lines.push(`${indent}X[${slotExpr}] = ${r.value};`);
				lines.push(`${indent}dX[${slotExpr}] = ${r.tangent ?? 0};`);
				if (tape.count > MAX_STATEMENTS) {
					throw new TooLarge(
						`the model generates more than ${MAX_STATEMENTS} tangent statements`,
					);
				}
				if (lines.length > MAX_LINES) {
					throw new TooLarge(
						`the model generates more than ${MAX_LINES} lines of tangent code`,
					);
				}
			};

			if (a.width === 1 && a.dims.length === 0) {
				emitOne(a.asts[0], makeLocator(a, [], null, {}), makeCall(a, [], null, {}),
					String(a.base), '\t');
			} else if (a.uniform) {
				emitLoop(lines, space, a.dims, '\t', (vars, offExpr, indent) => {
					emitOne(a.asts[0], makeLocator(a, a.dims, vars, null),
						makeCall(a, a.dims, vars, null), `${a.base} + ${offExpr}`, indent);
				});
			} else {
				emitByEquation(lines, space, a, '\t', ({ ast, vars, tuple, slot, indent }) => {
					emitOne(ast, makeLocator(a, a.dims, vars, tuple),
						makeCall(a, a.dims, vars, tuple), slot, indent);
				});
			}
			// Rate × availability, differentiated: d(r·A) = dr·A + r·dA, the
			// availability's tangent taken through the amount (along the state;
			// along a parameter the inventories are held fixed) and through the
			// limit or the coefficients, where those move. Written after the
			// rate's own value and tangent, exactly as the builder writes the
			// product after the rate. See ../domain/availability.js.
			if (a.availability) {
				const t = a.block;
				const src = stateByName.get(t.from);
				const { scheme, operands } = a.availability;
				emitLoop(lines, space, a.dims, '\t', (vars, offExpr, indent) => {
					const terms = availabilityTerms(t, scheme, src, a, space, vars, mapIndex);
					const ops = {};
					const dops = {};
					for (const [key, op] of Object.entries(operands)) {
						ops[key] = `X[${op.base} + ${offExpr}]`;
						dops[key] = doesNotMove(op) ? null : `dX[${op.base} + ${offExpr}]`;
					}
					const slot = `${a.base} + ${offExpr}`;
					const dA = tangentOf(scheme, 'am', alongState ? 'dam' : null, ops, dops);
					lines.push(`${indent}{`);
					lines.push(`${indent}\tconst am = ${availabilitySum(terms, 'y')};`);
					if (alongState) lines.push(`${indent}\tconst dam = ${availabilitySum(terms, 'v')};`);
					lines.push(`${indent}\tconst av = ${expressionOf(scheme, 'am', ops)};`);
					lines.push(`${indent}\tdX[${slot}] = dX[${slot}] * av${dA ? ` + X[${slot}] * ${dA}` : ''};`);
					lines.push(`${indent}\tX[${slot}] = X[${slot}] * av;`);
					lines.push(`${indent}}`);
				});
			}
		} catch (e) {
			// What is cut may have no derivative rule, or be refused on its
			// merits, and none of it runs; what is too large is still too large.
			if (!cut || e instanceof TooLarge || !(e instanceof NoDerivative || e instanceof Refused)) throw e;
			lines.length = from;
			tape.count = counted;
		} finally {
			if (cut) {
				cuts.push(from, lines.length);
				if (cut === 'passes') skipped++;
				else leftOut.add(a.name);
			}
			blockAt[ai] = { from, to: lines.length, cut: !!cut };
		}
	}

	lines.push('// --- derivative assembly, differentiated ---');
	lines.push('\tdout.fill(0);');
	// The audit's rows, whole, for a solver that needs them: see
	// `buildJacobian`. The tables they are addressed through go here once
	// everything below has asked for them.
	const BF = b.fullBudget && alongState ? b.budgetFamily : null;
	const tablesAt = lines.length;
	lines.push('');

	// Each term's lines, from `from` to here, and the rows it writes as
	// [first, end) ranges of the state: a block's whole width, since an index
	// can be a loop's. A term that writes a budget writes into all of them,
	// as far as `rowsOnly` is concerned.
	const budgetRows = BF ? [b.budget.base, b.budget.base + b.budget.terms.length * b.budget.nfam] : null;
	const whole = (entry) => (entry ? [entry.base, entry.base + entry.width] : null);
	const term = (from, ranges, toBudget = false) => {
		const rows = ranges.filter(Boolean);
		if (toBudget && budgetRows) rows.push(budgetRows);
		terms.push({ from, to: lines.length, rows });
	};

	let fluxSeq = 0;
	for (const t of project.transfers) {
		const alg = algByName.get(t.qname ?? t.name);
		const src = t.from ? stateByName.get(t.from) : null;
		const tgt = t.to ? stateByName.get(t.to) : null;
		const path = t.to && !tgt ? pathByName.get(t.to) : null;
		const from = lines.length;
		let toBudget = false;
		lines.push(`\t// transfer ${inComment(t.name)}`);
		emitLoop(lines, space, alg.dims, '\t', (vars, offExpr, indent) => {
			const f = `df${fluxSeq++}`;
			const rate = `${alg.base} + ${offExpr}`;
			const resolveState = (entry) => stateOffsetExpr(
				space, alg.dims, vars, entry, t.name, mapIndex,
			);
			if (t.multiply_by_donor) {
				const s = resolveState(src);
				// d(donor * rate) = d(donor) * rate + donor * d(rate). Along a
				// parameter the donor is held fixed, so only the second term
				// survives -- which is the whole of df/dp for a linear model.
				lines.push(alongState
					? `${indent}const ${f} = v[${s}] * X[${rate}] + y[${s}] * dX[${rate}];`
					: `${indent}const ${f} = y[${s}] * dX[${rate}];`);
			} else {
				lines.push(`${indent}const ${f} = dX[${rate}];`);
			}
			if (src) lines.push(`${indent}dout[${resolveState(src)}] -= ${f};`);
			if (tgt) lines.push(`${indent}dout[${resolveState(tgt)}] += ${f};`);
			if (path) {
				const inlet = farfInletExpr(space, alg.dims, vars, path, t.name, mapIndex);
				lines.push(`${indent}dout[${inlet}] += ${f};`);
			}
			for (const r of BF ? budgetRowsOfTransfer(BF, t, src, tgt, alg.dims, vars) : []) {
				toBudget = true;
				lines.push(`${indent}dout[${r.row}] ${r.sign}= ${f};`);
			}
		});
		term(from, [whole(src), whole(tgt), whole(path)], toBudget);
	}

	for (const s of project.inflows) {
		const alg = algByName.get(s.qname ?? s.name);
		const tgt = stateByName.get(s.to);
		const path = tgt ? null : pathByName.get(s.to);
		const from = lines.length;
		lines.push(`\t// source ${inComment(s.name)}`);
		emitLoop(lines, space, alg.dims, '\t', (vars, offExpr, indent) => {
			const target = tgt
				? stateOffsetExpr(space, alg.dims, vars, tgt, s.name, mapIndex)
				: farfInletExpr(space, alg.dims, vars, path, s.name, mapIndex);
			lines.push(`${indent}dout[${target}] += dX[${alg.base} + ${offExpr}];`);
			if (BF && tgt) {
				lines.push(`${indent}dout[${BF.budgetAt('in', BF.endpointFamily(tgt, alg.dims, vars))}] `
					+ `+= dX[${alg.base} + ${offExpr}];`);
			}
		});
		term(from, [whole(tgt), whole(path)], !!tgt);
	}

	// A compartment's explicit dy/dt term, differentiated: its slot's tangent
	// lands in the compartment's own row.
	for (const slot of dydtSlots) {
		const st = stateByName.get(slot.stateName);
		const from = lines.length;
		lines.push(`\t// dy/dt term of ${inComment(st.name)}`);
		emitLoop(lines, space, slot.dims, '\t', (vars, offExpr, indent) => {
			lines.push(`${indent}dout[${st.base} + ${offExpr}] += dX[${slot.base} + ${offExpr}];`);
			if (BF) {
				lines.push(`${indent}dout[${BF.budgetAt('explicit', BF.endpointFamily(st, slot.dims, vars))}] `
					+ `+= dX[${slot.base} + ${offExpr}];`);
			}
		});
		term(from, [whole(st)], true);
	}

	// Waste packages: `fail = h P` with the hazard's tangent zero (see above),
	// so d(fail) = h v[P]; the exposed row is fail - release, and the
	// release's tangent is in dX already.
	for (const W of wasteLayout) {
		const from = lines.length;
		lines.push(`\t// waste packages ${inComment(W.q)}`);
		for (let off = 0; off < W.width; off++) {
			const P = W.intact.base + off;
			const M = W.exposed.base + off;
			lines.push('\t{');
			lines.push(`\t\tconst dfail = X[${W.hazardSlot.base}] * v[${P}];`);
			lines.push(`\t\tdout[${P}] -= dfail;`);
			lines.push(`\t\tdout[${M}] += dfail - dX[${W.releaseSlot.base + off}];`);
			lines.push('\t}');
		}
		const toBudget = !!BF && !releaseCarried(project, stateByName, W);
		if (toBudget) {
			emitLoop(lines, space, W.intact.dims, '\t', (vars, offExpr, indent) => {
				lines.push(`${indent}dout[${BF.budgetAt('out', BF.familyExpr(W.intact.dims, vars))}] `
					+ `+= dX[${W.releaseSlot.base} + ${offExpr}];`);
			});
		}
		term(from, [
			[W.intact.base, W.intact.base + W.width], [W.exposed.base, W.exposed.base + W.width],
		], toBudget);
	}

	// Disruptive events: the count's rate has no tangent (see above); a move
	// is `lambda * share * y[A]`, differentiated through the donor and, when
	// the share follows the state, through the share.
	for (const D of disruptionLayout) {
		const from = lines.length;
		const moved = [];
		let toBudget = false;
		lines.push(`\t// disruptive event ${inComment(D.q)}`);
		D.actions.forEach((a, k) => {
			if (a.kind !== 'move') return;
			const A = stateByName.get(a.from);
			const B = a.to ? stateByName.get(a.to) : null;
			const share = D.shares[k];
			const dShare = b.SX?.[share.base]?.size ? `dX[${share.base}]` : null;
			moved.push([A.base, A.base + A.width]);
			if (B) moved.push([B.base, B.base + A.width]);
			if (!B) toBudget = true;
			for (let off = 0; off < A.width; off++) {
				lines.push('\t{');
				lines.push(`\t\tconst dm = X[${D.lambdaSlot.base}] * (X[${share.base}] * v[${A.base + off}]`
					+ `${dShare ? ` + ${dShare} * y[${A.base + off}]` : ''});`);
				lines.push(`\t\tdout[${A.base + off}] -= dm;`);
				if (B) lines.push(`\t\tdout[${B.base + off}] += dm;`);
				lines.push('\t}');
			}
			// Out of the model: the budget's `out`, with the same tangent.
			if (BF && !B) {
				emitLoop(lines, space, A.dims, '\t', (vars, offExpr, indent) => {
					lines.push(`${indent}dout[${BF.budgetAt('out', BF.familyExpr(A.dims, vars))}] += `
						+ `X[${D.lambdaSlot.base}] * (X[${share.base}] * v[${A.base} + ${offExpr}]`
						+ `${dShare ? ` + ${dShare} * y[${A.base} + ${offExpr}]` : ''});`);
				});
			}
		});
		term(from, moved, toBudget);
	}

	// A path: the matrix applied to the seed, plus the rates' own tangents
	// applied to the state when a rate follows a compartment. Where its
	// release goes is an ordinary transfer, differentiated above with the
	// rest of them. Along a parameter the cells are held and decay is not a
	// parameter's, so only the rates' own tangents are left: see
	// `alongParameter`.
	for (const p of farfLayout ?? []) {
		const from = lines.length;
		lines.push(`\t// far-field path ${inComment(p.name)}`);
		lines.push(alongState
			? `\tFARF[${p.farfIndex}].jvp(y, v, dout, X, dX, ${p.decaySlot == null ? 'null' : `DEC[${p.decaySlot}]`});`
			: `\tFARF[${p.farfIndex}].alongParameter(y, X, dX, dout);`);
		term(from, [whole(p)]);
	}

	for (const rec of recorders ?? []) {
		if (rec.kind !== 'running_mean') continue;
		const from = lines.length;
		lines.push(`\t// running mean ${inComment(rec.name)}`);
		for (let off = 0; off < rec.width; off++) {
			lines.push(`\tdout[${rec.state.base + off}] += MEM[${rec.mem + off}].recording `
				+ `? dX[${rec.aux.target.base + off}] : 0;`);
		}
		term(from, [[rec.state.base, rec.state.base + rec.width]]);
	}

	// Decay and ingrowth are exactly linear in y, so their tangent is the same
	// expression with the seed in place of the state. Their coefficients come
	// from the half-lives, which are model data and not parameters, so along a
	// parameter this whole term is zero and is not emitted at all.
	for (const s of alongState ? (decaying ?? []) : []) {
		const strideM = space.strides(s.dims)[s.m];
		const from = lines.length;
		lines.push(`\t// decay and ingrowth in ${inComment(s.name)}`);
		emitLoop(lines, space, s.dims, '\t', (vars, offExpr, indent) => {
			const nm = vars[s.m];
			lines.push(`${indent}{`);
			lines.push(`${indent}\tconst si = ${s.base} + ${offExpr};`);
			lines.push(`${indent}\tconst D = DEC[${s.slot}];`);
			lines.push(`${indent}\tdout[si] -= D.lam[${nm}] * v[si];`);
			if (BF) lines.push(`${indent}\tdout[${BF.budgetAt('decay', BF.familyExpr(s.dims, vars))}] += D.lam[${nm}] * v[si];`);
			lines.push(`${indent}\tconst o = D.ioff[${nm}], c = D.icnt[${nm}];`);
			lines.push(`${indent}\tfor (let q = 0; q < c; q++) {`);
			lines.push(
				`${indent}\t\tdout[si] += D.icoef[o + q] * `
				+ `v[si + (D.ipar[o + q] - ${nm}) * ${strideM}];`,
			);
			if (BF) {
				lines.push(`${indent}\t\tdout[${BF.budgetAt('ingrowth', BF.familyExpr(s.dims, vars))}] += `
					+ `D.icoef[o + q] * v[si + (D.ipar[o + q] - ${nm}) * ${strideM}];`);
			}
			lines.push(`${indent}\t}`);
			lines.push(`${indent}}`);
		});
		term(from, [whole(s)], true);
	}
	if (BF) lines[tablesAt] = BF.mapsSource().join('\n');

	lines.push('\treturn dout;');
	// The check above runs while the algebraic slots are emitted, which is
	// where the size comes from in every model that has any -- but the
	// assembly below it has its own unrolled loops, so the total is measured
	// once more before this is handed to `new Function`.
	if (lines.length > MAX_LINES) {
		throw new TooLarge(
			`the model generates more than ${MAX_LINES} lines of tangent code`,
		);
	}
	// The ceilings are judged; now what is left out goes.
	const kept = [];
	for (let c = 0, at = 0; c <= cuts.length; c += 2) {
		const to = c < cuts.length ? cuts[c] : lines.length;
		for (let k = at; k < to; k++) kept.push(lines[k]);
		at = cuts[c + 1];
	}
	// Nothing kept may read a block left out. If anything does, or hands X to
	// something that cannot be followed, every block is emitted after all.
	let owners = null;
	const readBy = (some) => {
		owners ??= blockOwners(b);
		return blocksRead(some, owners.owner, owners.releaseOf);
	};
	if (leftOut.size) {
		const read = readBy(kept);
		if (!read || [...read].some((k) => leftOut.has(algebraic[k].name))) {
			return jvpSourceFor(b, { ...opts, everyBlock: true });
		}
	}

	/**
	 * The tangent of some rows alone, for `rowsApart`: every term that writes
	 * one of the rows `dense` marks, in the order this function has them, and
	 * the algebraic blocks those terms read -- by their lines, and by what the
	 * builder says each block reads (`withWhatTheyRead`: a path reads its
	 * settings inside itself, on no line) -- or, where that cannot be told,
	 * every block this function keeps. A marked row is summed from the same
	 * terms in the same order as here, so where the same seeds reach it, it
	 * comes out with the same bits. Only the rows those terms write are zeroed
	 * first: the rest of `dout` is left as it was, and is not to be read. Null
	 * where no term writes a marked row.
	 */
	const rowsOnly = alongState ? (dense) => {
		const before = new Int32Array(dense.length + 1);
		for (let i = 0; i < dense.length; i++) before[i + 1] = before[i] + (dense[i] ? 1 : 0);
		const marked = ([first, end]) => before[end] > before[first];
		const chosen = terms.filter((t) => t.rows.some(marked));
		if (!chosen.length) return null;
		const termLines = [];
		for (const t of chosen) for (let i = t.from; i < t.to; i++) termLines.push(lines[i]);
		let read = readBy(termLines);
		const scanned = new Uint8Array(algebraic.length);
		while (read) {
			withWhatTheyRead(read, algebraic);
			const fresh = [];
			for (const k of read) {
				if (scanned[k]) continue;
				scanned[k] = 1;
				const at = blockAt[k];
				if (at && !at.cut) for (let i = at.from; i < at.to; i++) fresh.push(lines[i]);
			}
			const more = fresh.length ? readBy(fresh) : new Set();
			if (!more) {
				read = null;
				break;
			}
			let grew = false;
			for (const k of more) if (!read.has(k)) { read.add(k); grew = true; }
			if (!grew) break;
		}
		const out = [tapePrelude('\t'), '// --- algebraic blocks and their tangents ---'];
		blockAt.forEach((at, k) => {
			if (at.cut || (read && !read.has(k))) return;
			for (let i = at.from; i < at.to; i++) out.push(lines[i]);
		});
		out.push('// --- derivative assembly, differentiated: some rows alone ---');
		// The rows that are written, and the marked rows themselves, zeroed in
		// as few ranges as they make.
		const spans = chosen.flatMap((t) => t.rows);
		for (let i = 0; i < dense.length; i++) if (dense[i]) spans.push([i, i + 1]);
		spans.sort((p, q) => p[0] - q[0]);
		let open = null;
		for (const [first, end] of spans) {
			if (open && first <= open[1]) {
				if (end > open[1]) open[1] = end;
				continue;
			}
			if (open) out.push(`\tdout.fill(0, ${open[0]}, ${open[1]});`);
			open = [first, end];
		}
		if (open) out.push(`\tdout.fill(0, ${open[0]}, ${open[1]});`);
		if (BF) out.push(lines[tablesAt]);
		for (const line of termLines) out.push(line);
		out.push('\treturn dout;');
		return { source: out.join('\n'), lines: out.length };
	} : null;

	// The slot count goes with the source: the caller allocates the scratch
	// the prelude reaches for. See `tapePrelude` in ../parser/compile.js.
	return {
		source: kept.join('\n'), slots: tape.n, clockFirst: skipped > 0, lines: kept.length, rowsOnly,
	};
}

/**
 * Which algebraic block owns each slot of X, -1 for none, and each far-field
 * path's release block by its index into FARF: what `blocksRead` is handed.
 */
function blockOwners(b) {
	const { algebraic, farfLayout } = b;
	const owner = new Int32Array(Math.max(1, b.nalg)).fill(-1);
	algebraic.forEach((a, k) => { if (a.width > 0) owner.fill(k, a.base, a.base + a.width); });
	const release = new Map((farfLayout ?? []).map((p) => [p.farfIndex, algebraic.indexOf(p.algRelease)]));
	return { owner, releaseOf: (k) => release.get(k) ?? -1 };
}

// --- is the matrix the same at every point? ---------------------------------

/**
 * True when df/dy depends on neither the state nor the clock, so it can be
 * factorised once and reused. The test is structural
 * and deliberately conservative: a rate that mentions a compartment might still
 * have a constant derivative, but saying so would mean proving it.
 *
 * With `clockMoves` false, whether it depends on the state alone: a rate that
 * follows the clock no longer counts against it (the Python and Julia
 * packages' `_is_constant(clock=False)`, their `state_free`).
 */
function isConstant(b, SX, clockMoves = true) {
	const { project, algebraic, algByName } = b;

	// A block that remembers moves with what has happened, not only with the
	// clock and the state: a min/max switches between its target and the
	// extreme so far, and a running mean divides by a time that grows. Neither
	// gives a matrix that can be factorised once.
	if ((b.recorders ?? []).some((r) => r.mem >= 0)) return false;
	// Nor does a path worked out semi-analytically: its release carries the
	// inflow of the step being taken with a weight that changes from step to
	// step, so the rows of what it holds move whether or not anything else
	// reads the release.
	if ((b.farfLayout ?? []).some((p) => p.farf?.laplace)) return false;

	const clock = new Map();
	// A reference is resolved before it is followed, exactly as the code
	// generator resolves it. Following the written name instead missed every
	// dependency inside a sub-system -- and reported a matrix that moves with
	// the clock as constant, which is the one direction of error a solver
	// cannot recover from: it would keep factorising a stale matrix.
	const known = (n) => algByName.has(n);
	// Topological order, so a block's dependencies are already decided.
	for (const a of algebraic) {
		// A lookup has no equation to inspect: it is read at the clock, so it
		// is time-dependent by construction.
		let dependsOnTime = a.kind === 'lookup' || a.asts.some(usesClock);
		if (!dependsOnTime) {
			for (const ast of a.asts) {
				for (const r of refNodes(ast)) {
					const q = resolveReference(r.name, a.system ?? '', known);
					if (q && clock.get(q)) { dependsOnTime = true; break; }
				}
				if (dependsOnTime) break;
			}
		}
		// A block that remembers parses no equation of its own, so the walk
		// above sees nothing and marked it clock-independent -- even though
		// every one of them reads the clock. The remembering kinds are caught
		// by the test at the top of this function; a discrete event is not,
		// and its value is `first - second`, so it follows the clock exactly
		// as far as those two do.
		if (a.recorder) {
			dependsOnTime = a.recorder.mem >= 0
				|| Object.values(a.recorder.aux ?? {}).some((slot) => clock.get(slot.name));
		}
		// Waste packages parse no equation either. The hazard reads the clock
		// whenever there is one -- a window, a rate from a start, a Weibull --
		// and never or all-at-once has none; the release follows the hazard,
		// the instant-release fraction and the degradation rate.
		if (a.kind === 'event:lambda') {
			// Gated by a window inside the run it switches with the clock; a
			// rate over the whole run is a constant. `ctx.dis` is a constant
			// of the run too.
			const D = a.event;
			dependsOnTime = D.timing === 'poisson'
				&& (!!D.setting.from || !!D.setting.until
					|| Object.values(D.setting).some((slot) => clock.get(slot.name)));
		}
		if (a.kind === 'waste_package:hazard') {
			const W = a.waste;
			dependsOnTime = !['never', 'at'].includes(W.failure)
				|| Object.entries(W.setting).some(([k, slot]) => k.startsWith('fail_') && clock.get(slot.name))
				|| (W.disrupted ?? []).some(({ D, share }) => clock.get(D.lambdaSlot.name) || clock.get(share.name));
		}
		if (a.kind === 'waste_package') {
			const W = a.waste;
			dependsOnTime = !!clock.get(W.hazardSlot.name)
				|| !!clock.get(W.setting.irf.name) || !!clock.get(W.setting.degradation_rate.name);
		}
		clock.set(a.name, dependsOnTime);
	}

	// A release out of a far-field path is the one rate that reads the state
	// and still has a constant derivative, and it is worth proving rather than
	// giving up on: the release is a fixed weighted sum of the path's own
	// cells, so its tangent is those same weights whatever the state is. The
	// weights move only if the path's settings do, and those are checked below
	// like any other rate.
	//
	// Proved narrowly, by shape: the equation has to be a bare reference to
	// the path -- which is what the editor writes and holds there. `Rock * 2`
	// is linear too and this will not say so, which is the right way round for
	// a test whose wrong answer is a solver reusing a stale matrix.
	// The same holds for a release out of waste packages -- `h P irf + d M`,
	// linear in the two inventories with coefficients that are constant
	// exactly when the release slot does not follow the clock, which is
	// decided above and checked here.
	const paths = new Set([
		// A path on cells: its release is a fixed weighting of its cells. Not
		// a semi-analytical one, whose release carries the inflow of the step
		// being taken with a weight that changes from step to step.
		...(b.farfLayout ?? []).filter((p) => !p.farf?.laplace).map((p) => p.name),
		...(b.wasteLayout ?? []).filter((W) => !clock.get(W.q)).map((W) => W.q),
	]);
	const isBareRelease = (a) => {
		if (!paths.size || !a.asts?.length) return false;
		// ...and the rate has to be used *as* the flux. With
		// `multiply_by_donor` the flux is `donor * rate`, so df/dy carries the
		// rate's own value -- which a release's very much does move -- and the
		// matrix is not constant at all. `Project` refuses that combination on
		// a path, but this test is about what the file says, not about what
		// the validator happened to allow.
		if (a.block?.multiply_by_donor !== false) return false;
		return a.asts.every((ast) => {
			if (ast?.type !== 'ref' || (ast.indices ?? []).length) return false;
			const q = resolveReference(ast.name, a.system ?? '', (n) => paths.has(n));
			return !!q && paths.has(q);
		});
	};

	const rateBlocks = [...project.transfers, ...project.inflows]
		.map((t) => algByName.get(t.qname ?? t.name))
		.filter((a) => a && !isBareRelease(a));
	// A dy/dt term is a rate into its own compartment: one that follows the
	// state or the clock moves the matrix exactly as a transfer rate does.
	rateBlocks.push(...(b.dydtSlots ?? []));
	// A path's rates decide its whole matrix, so a travel time that follows
	// the clock or a compartment moves df/dy just as a transfer rate does.
	for (const p of project.farfields ?? []) {
		const name = p.qname ?? p.name;
		for (const key of FARF_EQUATION_KEYS) {
			const a = algByName.get(`${name}#${key}`);
			if (!a) continue;
			rateBlocks.push(a);
		}
	}
	// A waste package's hazard and settings are rates in the same sense: one
	// that follows the clock or the state moves the two inventories' rows.
	for (const W of b.wasteLayout ?? []) {
		rateBlocks.push(W.hazardSlot, W.setting.irf, W.setting.degradation_rate);
	}
	for (const D of b.disruptionLayout ?? []) rateBlocks.push(D.lambdaSlot, ...D.shares);
	for (const a of rateBlocks) {
		if (!a) continue;
		if (clockMoves && clock.get(a.name)) return false;
		for (let off = 0; off < a.width; off++) {
			if (SX[a.base + off].size) return false;
		}
	}
	return true;
}

function usesClock(ast) {
	switch (ast.type) {
		case 'call': {
			const name = FUNCTION_ALIASES[ast.name] ?? ast.name;
			if (FUNCTIONS[name]?.needsContext) return true;
			return ast.args.some(usesClock);
		}
		case 'unary': return usesClock(ast.operand);
		case 'binary': return usesClock(ast.left) || usesClock(ast.right);
		case 'cond':
			return usesClock(ast.test) || usesClock(ast.then) || usesClock(ast.otherwise);
		default: return false;
	}
}

function refNodes(ast, out = []) {
	switch (ast.type) {
		case 'ref': out.push(ast); break;
		case 'unary': refNodes(ast.operand, out); break;
		case 'binary': refNodes(ast.left, out); refNodes(ast.right, out); break;
		case 'cond':
			refNodes(ast.test, out); refNodes(ast.then, out); refNodes(ast.otherwise, out);
			break;
		case 'call': ast.args.forEach((a) => refNodes(a, out)); break;
		default: break;
	}
	return out;
}

// --- sparsity bookkeeping ---------------------------------------------------

/** Column-major structure, with the position of each diagonal entry. */
export function toCSC(cols, n) {
	const colPtr = new Int32Array(n + 1);
	for (let j = 0; j < n; j++) colPtr[j + 1] = colPtr[j] + cols[j].size;
	const nnz = colPtr[n];
	const rowIdx = new Int32Array(nnz);
	const diag = new Int32Array(n).fill(-1);
	for (let j = 0; j < n; j++) {
		const rows = [...cols[j]].sort((a, c) => a - c);
		let k = colPtr[j];
		for (const r of rows) {
			rowIdx[k] = r;
			if (r === j) diag[j] = k;
			k++;
		}
	}
	return { n, nnz, colPtr, rowIdx, diag };
}

/** True when no two columns in a group share a row. Used by the tests. */
export function colouringIsValid(pattern, groups) {
	const { colPtr, rowIdx } = pattern;
	const seen = new Int32Array(pattern.n).fill(-1);
	for (let g = 0; g < groups.length; g++) {
		for (const j of groups[g]) {
			for (let k = colPtr[j]; k < colPtr[j + 1]; k++) {
				if (seen[rowIdx[k]] === g) return false;
				seen[rowIdx[k]] = g;
			}
		}
	}
	return true;
}

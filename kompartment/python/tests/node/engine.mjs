// The application's own engine, for the Python engine's tests to compare with.
//
//   node engine.mjs <kompartment src directory> < request.json
//
// A request is { task, ... } and the answer one JSON object on stdout:
//
//   project  { model }                 -> the Project the application builds from it
//   projects { models: [...] }         -> the same for each model, and what building its system
//                                        refused (null where it built)
//   shapes   { models: [...] }         -> what is said of each as a file called x.json: null, or the
//                                        message and every problem with its form
//   grid     { model }                 -> the output times
//   units    { texts: [...] }          -> parseUnit of each: its powers and scale, or null
//   switch_times { models: [...] }     -> switchTimes of each model
//   layout   { model }                 -> the built system's states, slots and flags
//   jacobian { model }                 -> whether df/dy is generated, and whether it is constant
//   built    { models: [...], times }  -> of each model: what it is refused with; or the order of its blocks,
//                                        the turn of each that is worked out in another than its lists', its
//                                        start, and at each time every slot, the derivative and the Jacobian
//                                        (rows; null where there is none), the states a little on from the start
//   matrix   { model, points: [{t, y}] } -> the generated Jacobian: its pattern (colPtr, rowIdx),
//                                        colouring, budgetRows, and its values at each point
//   corners  { model, spans: [[from, to, limit]] } -> tableCorners(from, to, limit) of the built
//                                        system for each (a limit of null is none)
//   landing  { model, rtol, steps: [[t, tNext]] } -> where tableLanding(rtol) of the built system
//                                        ends each step (NaN for where it was going), or
//                                        landing: null when it makes none
//   dydt     { model, points: [{t, y}] } -> the derivative and every algebraic slot at each
//   run      { model, overrides }      -> the run's times and every output series, with what each is
//                                        called and is in; or the error, its name and its block
//   atstart  { model, names }          -> valuesAtStart(...).of(name) for each name, and its warnings
//   warnings { models: [...] }         -> the warnings of each model at its start, or the refusal
//   lu       { cases: [{n, a, colPtr, rowIdx, values, mass, b}] } -> the dense LU's factors and solution
//   sparse_lu { cases: [{lu, n, colPtr, rowIdx, values, mass, ops, ...}] } -> each case's sparse LU taken
//                                        through its ops ({form: {a, values, held}} or {solve: b}):
//                                        iterationMatrix (lu 'matrix', with mode, denseBelow, denseFill,
//                                        denseMaxBytes, blocks), RefactorLU (columns or none), BlockLU or
//                                        SparseLU (order 'rcm' or natural) -- its info or counts after each
//                                        form, each solve's answer; and how often the kept-pivot LU chose
//                                        its pivots again from a step past the first, and then from the
//                                        start. Doubles travel as little-endian hex, to the bit
//   package_lu { cases: [{n, colPtr, rowIdx, rcm, ops}] } -> the Julia-derived solvers' SparseLU
//                                        (src/ode/julia/core/linalg.js) behind reverseCuthillMcKee's order
//                                        or none, taken through its ops ({values} factorises, {b} solves):
//                                        the order, each factorisation's ok, singular and fill, each
//                                        solve's answer, as little-endian hex
//   design   { model, opts: [...], drawn } -> designFor(project, system, o) for each o of opts: what kind
//                                        of design it is (tornado, the sensitivity method, or a
//                                        sample) and its runs; or the refusal. With drawn also what each
//                                        input is given in every run of it, and what is said of it
//   designs  { cases: [{ model, opts }] } -> the same of each, with drawn
//   farfield_checks { blocks: [...] }  -> structureProblem, geometryProblem, rockProblem,
//                                        dispersionWarning and extraCells of each far-field
//                                        block (an error's message where one throws)
//   partition { model }                -> partitionOf(system): ok, refusal, count, of, sizes, largest
//   plan     { model, opts: [...] }    -> stateKeys, stateMaterials and splitJobs of the built system,
//                                        planSplit(system, project, o) for each o of opts (with
//                                        binJobs of each plan that splits), and the constants auto
//                                        decides by
//
// Infinity and NaN travel as the strings 'Infinity', '-Infinity' and 'NaN'.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const src = process.argv[2];
const load = (file) => import(pathToFileURL(path.join(src, file)).href);
const { Project } = await load('domain/project.js');
const { checkShape } = await load('domain/modelshape.js');
const { buildSystem } = await load('sim/builder.js');
const { parse } = await load('parser/parser.js');
const { FUNCTIONS } = await load('parser/functions.js');
const { run } = await load('sim/runner.js');
const prob = await load('sim/probabilistic.js');
const { heldSums } = await load('domain/appinputs.js');
const { valuesAtStart } = await load('sim/atstart.js');
const { LU } = await load('ode/core/linalg.js');
const { iterationMatrix, SparseLU, makeMiterBuilder, reverseCuthillMcKee } = await load('ode/core/sparse.js');
const { RefactorLU } = await load('ode/core/refactor.js');
const { BlockLU, blockTriangular } = await load('ode/core/blocks.js');
const packageLinalg = await load('ode/julia/core/linalg.js');
const { partitionOf } = await load('sim/partition.js');
const split = await load('sim/split.js');
const { layerDepths } = await load('domain/farfield.js');
const farf = await load('domain/farfield.js');

const req = JSON.parse(readFileSync(0, 'utf8'), (k, v) => (
	v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : v === 'NaN' ? NaN : v));

const COLLECTIONS = [
	'parameters', 'compartments', 'expressions', 'transfers', 'inflows',
	'lookups', 'index_reductions', 'block_reductions', 'functions',
	'min_maxes', 'running_means', 'snapshots', 'delays', 'triggers',
	'farfields', 'waste_packages', 'events',
];

/** What a design of a model is: see `design` above. */
function designOf(model, o, drawn) {
	try {
		const p = new Project(structuredClone(model));
		const d = prob.designFor(p, buildSystem(p), o);
		const { gsa, tornado } = d.stats;
		const one = { kind: tornado ? 'tornado' : gsa ? `gsa ${gsa.method}` : 'sample', iterations: d.iterations };
		if (!drawn) return one;
		const runs = Array.from({ length: d.iterations }, (_, i) => i);
		return { ...one, names: d.names, stats: d.stats, values: d.names.map((_, k) => runs.map((i) => d.valueFor(k, i))) };
	} catch (e) {
		return { error: e.message };
	}
}
const plain = (x) => JSON.parse(JSON.stringify(x, (k, v) => {
	if (typeof v === 'number' && !Number.isFinite(v)) return String(v);
	if (v instanceof Set) return [...v].sort();
	if (v instanceof Map) return Object.fromEntries(v);
	if (ArrayBuffer.isView(v)) return Array.from(v, (n) => (Number.isFinite(n) ? n : String(n)));
	return v;
}));

function projectDump(p) {
	const out = {
		name: p.name,
		simulation: p.simulation,
		outputTimes: p.outputTimes,
		outputMode: p.outputMode,
		nuclides: p.nuclides,
		decayUnit: p.decayUnit,
		decayCeiling: p.decayCeiling,
		index_lists: p.index_lists,
		materialListName: p.materialListName,
		nuclideListName: p.nuclideListName,
		chains: p.chains,
		scenario: p.scenario,
		scenarios: p.scenarios,
		disabled: p.disabled,
		implicitlyDisabled: p.implicitlyDisabled,
		systems: p.systems,
		transports: p.transports,
		disabledSystems: p.disabledSystems,
		decayModel: p.decayModel(),
		timeGrid: p.timeGrid(),
		blocks: {},
	};
	for (const c of COLLECTIONS) out.blocks[c] = p[c];
	return out;
}

let out;
switch (req.task) {
	case 'project': {
		try {
			out = { project: projectDump(new Project(req.model)) };
		} catch (e) {
			out = { error: e.message, kind: e.name };
		}
		break;
	}
	case 'units': {
		const unitcheck = await load('domain/unitcheck.js');
		out = {
			units: req.texts.map((t) => {
				const d = unitcheck.parseUnit(t);
				return d == null ? null : { powers: Object.fromEntries(d.powers), scale: d.scale };
			}),
		};
		break;
	}
	case 'switch_times': {
		const st = await load('domain/switchtimes.js');
		out = {
			models: req.models.map((m) => st.switchTimes(m)),
		};
		break;
	}
	case 'shapes': {
		out = {
			said: req.models.map((m) => {
				try { checkShape(m, 'x.json'); return null; } catch (e) { return { message: e.message, problems: e.problems }; }
			}),
		};
		break;
	}
	case 'projects': {
		out = {
			projects: req.models.map((model) => {
				let p;
				try {
					p = new Project(model);
				} catch (e) {
					return { error: e.message, kind: e.name };
				}
				let built = null;
				try {
					buildSystem(p);
				} catch (e) {
					built = e.message;
				}
				return { project: plain(projectDump(p)), built };
			}),
		};
		break;
	}
	case 'parse': {
		out = {
			results: req.equations.map((eq) => {
				try {
					return { ast: parse(eq, { calls: (n) => (req.calls ?? []).includes(n) }) };
				} catch (e) {
					return { error: e.message, position: e.position ?? null };
				}
			}),
		};
		break;
	}
	case 'functions': {
		const ctx = { t: 12.5, startTime: 0, endTime: 1000 };
		out = {
			results: req.calls.map(([name, ...args]) => {
				try {
					const spec = FUNCTIONS[name];
					return { value: spec.needsContext ? spec.fn(ctx, ...args) : spec.fn(...args) };
				} catch (e) {
					return { error: e.message };
				}
			}),
		};
		break;
	}
	case 'layout': {
		try {
			const sys = buildSystem(new Project(req.model), { jacobian: false });
			const L = sys.layout;
			out = {
				nstate: L.nstate, nalg: L.nalg, nparam: L.nparam,
				slotClass: L.slotClass,
				states: L.states.map((s) => ({
					name: s.name, base: s.base, width: s.width, dims: s.dims, kind: s.kind,
					hidden: !!s.hidden, role: s.role ?? null,
				})),
				algebraic: L.algebraic.map((a) => ({
					name: a.name, base: a.base, width: a.width, dims: a.dims, kind: a.kind,
					hidden: !!a.hidden, uniform: !!a.uniform, readsAlg: a.readsAlg ?? [],
				})),
				parameters: L.parameters.map((p) => ({ name: p.name, base: p.base, width: p.width, dims: p.dims })),
				P: sys.parameterValues,
				X: sys.evaluateAlgebraic(new Project(req.model).simulation.start_time, sys.initialState()),
				y0: sys.initialState(),
			};
		} catch (e) {
			out = { error: e.message, kind: e.name, stack: e.stack };
		}
		break;
	}
	case 'jacobian': {
		try {
			const sys = buildSystem(new Project(req.model));
			const j = sys.jacobian ?? {};
			out = { available: !!j.available, constant: j.available ? !!j.constant : null, reason: j.reason ?? null,
				nnz: j.pattern?.nnz ?? null, colours: j.groups?.length ?? null };
		} catch (e) {
			out = { error: e.message, kind: e.name, stack: e.stack };
		}
		break;
	}
	case 'built': {
		out = {
			models: req.models.map((model) => {
				let sys;
				try {
					sys = buildSystem(new Project(model));
				} catch (e) {
					return { error: e.message };
				}
				const start = Float64Array.from(sys.initialState());
				const y = start.map((v, i) => (Number.isFinite(v) ? v : 1) + 0.25 * (i + 1));
				const { algebraic } = sys.layout;
				return {
					order: algebraic.map((a) => a.name),
					turns: Object.fromEntries(algebraic.filter((a) => a.turn).map((a) => [a.name, a.turn])),
					constant: !!sys.jacobian.constant, start, y,
					points: req.times.map((t) => {
						const dydt = new Float64Array(y.length);
						sys.dydt(t, y, dydt);
						const X = Float64Array.from(sys.evaluateAlgebraic(t, y));
						const J = Array.from(y, () => new Float64Array(y.length));
						if (sys.jacobian.available) sys.jacobian.evaluateDense(t, y, J);
						return { X, dydt, J: sys.jacobian.available ? J : null };
					}),
				};
			}),
		};
		break;
	}
	case 'matrix': {
		try {
			const sys = buildSystem(new Project(req.model));
			const j = sys.jacobian ?? {};
			out = {
				available: !!j.available, reason: j.reason ?? null, budgetRows: j.budgetRows ?? null,
				colPtr: j.pattern?.colPtr ?? null, rowIdx: j.pattern?.rowIdx ?? null,
				groups: j.groups ? j.groups.map((g) => Array.from(g)) : null,
				values: j.available
					? req.points.map(({ t, y }) => {
						const v = j.evaluate(t, Float64Array.from(y));
						return v ? Array.from(v) : null;
					})
					: null,
			};
		} catch (e) {
			out = { error: e.message, kind: e.name, stack: e.stack };
		}
		break;
	}
	case 'corners': {
		try {
			const sys = buildSystem(new Project(req.model), { jacobian: false });
			out = {
				corners: req.spans.map(([from, to, limit]) => sys.tableCorners(from, to, limit ?? Infinity)),
			};
		} catch (e) {
			out = { error: e.message, kind: e.name, stack: e.stack };
		}
		break;
	}
	case 'landing': {
		try {
			const sys = buildSystem(new Project(req.model), { jacobian: false });
			const land = sys.tableLanding(req.rtol);
			out = { landing: land ? req.steps.map(([t, tNext]) => land(t, tNext)) : null };
		} catch (e) {
			out = { error: e.message, kind: e.name, stack: e.stack };
		}
		break;
	}
	case 'dydt': {
		try {
			const sys = buildSystem(new Project(req.model), { jacobian: false });
			out = {
				points: req.points.map(({ t, y }) => {
					const yy = Float64Array.from(y);
					const X = Float64Array.from(sys.evaluateAlgebraic(t, yy));
					const d = new Float64Array(yy.length);
					sys.dydt(t, yy, d);
					return { X, dydt: d };
				}),
			};
		} catch (e) {
			out = { error: e.message, kind: e.name, stack: e.stack };
		}
		break;
	}
	case 'run': {
		try {
			const model = structuredClone(req.model);
			model.simulation = { ...(model.simulation ?? {}), ...(req.overrides ?? {}) };
			const t0 = performance.now();
			const res = run(model);
			const ms = performance.now() - t0;
			const outs = res.outputs();
			const cols = res.seriesMany(outs);
			out = {
				t: res.t, labels: outs.map((o) => o.label), units: outs.map((o) => o.unit ?? ''), columns: cols, stats: res.stats, ms,
				mass: res.massBalance?.() ?? null,
			};
		} catch (e) {
			// `block`: where a value that is not a number starts (../../src/sim/nonfinite.js).
			out = { error: e.message, kind: e.name, block: e.blockName ?? null, stack: e.stack };
		}
		break;
	}
	case 'atstart': {
		try {
			const v = valuesAtStart(new Project(req.model));
			const one = (n) => {
				const r = v.of(n);
				return r ? { ...r, fields: Object.fromEntries(r.fields) } : null;
			};
			out = {
				t0: v.t0, size: v.size, of: Object.fromEntries(req.names.map((n) => [n, one(n)])),
				// What a run would be warned about at its start (../../src/sim/nonfinite.js).
				warnings: v.warnings,
			};
		} catch (e) {
			out = { error: e.message, kind: e.name, stack: e.stack };
		}
		break;
	}
	case 'warnings': {
		out = { warnings: req.models.map((m) => {
			try {
				return valuesAtStart(new Project(m)).warnings;
			} catch (e) {
				return { error: e.message };
			}
		}) };
		break;
	}
	case 'package_lu': {
		const unhex = (h) => new Float64Array(Uint8Array.from(Buffer.from(h, 'hex')).buffer);
		const hex = (a) => Buffer.from(Float64Array.from(a).buffer).toString('hex');
		out = req.cases.map((c) => {
			const colPtr = Int32Array.from(c.colPtr);
			const rowIdx = Int32Array.from(c.rowIdx);
			const perm = c.rcm ? packageLinalg.reverseCuthillMcKee(c.n, colPtr, rowIdx) : null;
			const lu = new packageLinalg.SparseLU(c.n, colPtr, rowIdx, perm);
			let ok = false;
			const steps = c.ops.map((op) => {
				if (op.values !== undefined) {
					ok = lu.factor(colPtr, rowIdx, unhex(op.values));
					return { ok, singular: lu.singular, fill: lu.fill };
				}
				return ok ? { x: hex(lu.solve(unhex(op.b))) } : { unsolved: true };
			});
			return { perm: perm ? Array.from(perm) : null, steps };
		});
		break;
	}
	case 'sparse_lu': {
		const unhex = (h) => new Float64Array(Uint8Array.from(Buffer.from(h, 'hex')).buffer);
		const hex = (a) => Buffer.from(Float64Array.from(a).buffer).toString('hex');
		// The kept-pivot LU's choices from a step past the first, and from the
		// start again after one of those cost too much.
		const counts = { partial: 0, again: 0 };
		const { choose, factor } = RefactorLU.prototype;
		RefactorLU.prototype.choose = function (s0) {
			if (s0 > 0) {
				counts.partial++;
				this.choseFrom = true;
			} else if (this.choseFrom) counts.again++;
			return choose.call(this, s0);
		};
		RefactorLU.prototype.factor = function (...args) {
			this.choseFrom = false;
			return factor.apply(this, args);
		};
		const pick = (i) => ({ sparse: i.sparse, lu: i.lu, fill: i.fill, ordering: i.ordering, repivots: i.repivots,
			fallbacks: i.fallbacks });
		const results = req.cases.map((c) => {
			const pattern = { n: c.n, nnz: c.colPtr[c.n], colPtr: Int32Array.from(c.colPtr), rowIdx: Int32Array.from(c.rowIdx) };
			const mass = c.mass ? unhex(c.mass) : null;
			const steps = [];
			let solvable = false;
			if (c.lu === 'matrix') {
				let W;
				// A case made as a run's start after one that took the block LU.
				const carry = { blockLU: c.blocksFirst === true };
				try {
					W = iterationMatrix(pattern, unhex(c.values), {
						mode: c.mode, mass, denseBelow: c.denseBelow, denseFill: c.denseFill,
						denseMaxBytes: c.denseMaxBytes, blocks: c.blocks, carry,
					});
				} catch (e) {
					return { refused: e.message };
				}
				const made = pick(W.info);
				const took = carry.blockLU;
				for (const op of c.ops) {
					if (op.form) {
						try {
							W.form(op.form.a, unhex(op.form.values), null, op.form.held ? Uint8Array.from(op.form.held) : null);
							steps.push({ info: pick(W.info) });
							solvable = true;
						} catch (e) {
							steps.push({ error: e.message, info: pick(W.info) });
							solvable = false;
						}
					} else steps.push(solvable ? { x: hex(W.solve(unhex(op.solve))) } : { unsolved: true });
				}
				return { made, took, steps };
			}
			if (c.lu === 'gp') {
				const builder = makeMiterBuilder(pattern);
				const gp = new SparseLU(c.n);
				const q = c.order === 'rcm' ? reverseCuthillMcKee(builder.update(1e-3, unhex(c.values), null, mass)) : null;
				for (const op of c.ops) {
					if (op.form) {
						gp.factorize(builder.update(op.form.a, unhex(op.form.values), null, mass), { q });
						steps.push({ singular: gp.singular, nonFinite: gp.nonFinite, column: gp.failOriginalColumn,
							lnz: gp.lnz, unz: gp.unz, flops: gp.flops });
						solvable = !gp.singular;
					} else steps.push(solvable ? { x: hex(gp.solve(unhex(op.solve))) } : { unsolved: true });
				}
				return { order: q ? Array.from(q) : null, steps };
			}
			let lu, split = null;
			if (c.lu === 'blocks') {
				split = blockTriangular(pattern);
				lu = new BlockLU(pattern, split);
			} else lu = new RefactorLU(pattern, c.columns ? Int32Array.from(c.columns) : null);
			for (const op of c.ops) {
				if (op.form) {
					solvable = lu.factor(op.form.a, unhex(op.form.values), null, mass);
					steps.push({ ok: solvable, ops: lu.ops, nnz: lu.nnz, repivots: lu.repivots, valid: lu.valid });
				} else steps.push(solvable ? { x: hex(lu.solve(unhex(op.solve))) } : { unsolved: true });
			}
			return { blocks: split ? { nblocks: split.nblocks, block: Array.from(split.block) } : null, steps };
		});
		RefactorLU.prototype.choose = choose;
		RefactorLU.prototype.factor = factor;
		out = { results, counts };
		break;
	}
	case 'lu': {
		out = req.cases.map((c) => {
			const lu = new LU(c.n);
			lu.formAndFactor(c.a, { n: c.n, colPtr: c.colPtr, rowIdx: c.rowIdx }, c.values, null, c.mass ?? null);
			if (lu.singular) return { singular: true, column: lu.failColumn, nonFinite: lu.nonFinite };
			return { lu: lu.lu.map((r) => Array.from(r)), piv: Array.from(lu.piv), x: Array.from(lu.solve(Float64Array.from(c.b))) };
		});
		break;
	}
	case 'layer_depths': {
		out = req.cases.map(([penDep, nm, aw, first]) => Array.from(layerDepths(penDep, nm, aw, first)));
		break;
	}
	case 'farfield_checks': {
		const said = (f) => {
			try {
				const v = f();
				return typeof v === 'number' && !Number.isFinite(v) ? String(v) : v;
			} catch (e) {
				return { error: e.message };
			}
		};
		out = {
			checks: req.blocks.map((b) => ({
				structure: said(() => farf.structureProblem(b)),
				geometry: said(() => farf.geometryProblem(b)),
				rock: said(() => farf.rockProblem(b)),
				dispersion: said(() => farf.dispersionWarning(b)),
				extra: said(() => farf.extraCells(b)),
			})),
		};
		break;
	}
	case 'farfield_grids': {
		// The matched matrix layers, the semi-infinite outlet's extra cells and
		// one nuclide's rates over them, for cases the test makes up.
		out = {
			grids: req.grids.map((g) => {
				try {
					const r = farf.matchedGrid(g);
					return { d: Array.from(r.d), h: Array.from(r.h), q: r.q };
				} catch (e) { return { error: e.message }; }
			}),
			extra: req.extra.map(([nf, pe]) => farf.autoExtraCells(nf, pe)),
			rates: req.rates.map((s) => {
				try {
					const c = farf.coefficients(s);
					return {
						aw: c.aw, advF: c.advF, dF: c.dF, fDf: c.fDf, diffFM1: c.diffFM1, diffM1F: c.diffM1F,
						diffMMF: Array.from(c.diffMMF), diffMMB: Array.from(c.diffMMB), d: Array.from(c.d),
					};
				} catch (e) { return { error: e.message }; }
			}),
		};
		break;
	}
	case 'probabilistic': {
		try {
			const o = { ...(req.opts ?? {}) };
			if (req.keep) o.keep = (name, out) => req.keep.includes(name) || req.keep.includes(out.label);
			// A sub-system among the names kept, kept as what it holds added up, as the page keeps it.
			if (req.sums) o.sums = heldSums(req.keep);
			const r = prob.runProbabilistic(req.model, o);
			out = {
				t: r.t, labels: r.outputs.map((x) => x.label), outputs: r.outputs, values: r.values, samples: r.samples,
				names: r.plan.map(prob.slotName), iterations: r.iterations, ran: r.ran,
				stats: { ...r.stats, ms: undefined },
				quantiles: r.outputs.length
					? prob.quantiles(r.values[0], r.t.length, r.iterations).map((q) => q.y) : null,
			};
		} catch (e) {
			out = { error: e.message, kind: e.name, stack: e.stack };
		}
		break;
	}
	case 'design': {
		out = { designs: req.opts.map((o) => designOf(req.model, o, req.drawn)) };
		break;
	}
	case 'designs': {
		out = { cases: req.cases.map((c) => c.opts.map((o) => designOf(c.model, o, true))) };
		break;
	}
	case 'partition': {
		try {
			const p = partitionOf(buildSystem(new Project(req.model)));
			out = { ok: p.ok, refusal: p.refusal, count: p.count, of: p.of, sizes: p.sizes, largest: p.largest };
		} catch (e) {
			out = { error: e.message, kind: e.name, stack: e.stack };
		}
		break;
	}
	case 'plan': {
		try {
			const project = new Project(req.model);
			const sys = buildSystem(project);
			const jobs = split.splitJobs(sys);
			const plans = (req.opts ?? [{}]).map((o) => {
				const p = split.planSplit(sys, project, o);
				return {
					use: p.use, mode: p.mode, why: p.why, predicted: p.predicted ?? null,
					jobs: p.jobs ?? null, owner: p.owner ?? null, bins: p.bins ?? null, parts: p.parts ?? null,
					apart: p.apart === true, workers: p.workers ?? null,
					binned: p.use ? split.binJobs(p) : null,
				};
			});
			out = {
				keys: split.stateKeys(sys.layout), materials: split.stateMaterials(sys.layout),
				jobs: jobs.ok ? { ok: true, jobs: jobs.jobs, owner: jobs.owner, parts: jobs.parts } : { ok: false, why: jobs.why },
				plans,
				constants: {
					SHARED_WORK: split.SHARED_WORK, START_MS: split.START_MS, AUTO_SOLVE_MS: split.AUTO_SOLVE_MS,
					AUTO_STATES: split.AUTO_STATES, AUTO_GAIN: split.AUTO_GAIN, AUTO_GAIN_UNTIMED: split.AUTO_GAIN_UNTIMED,
					PARTS_A_WORKER: split.PARTS_A_WORKER,
				},
			};
		} catch (e) {
			out = { error: e.message, kind: e.name, stack: e.stack };
		}
		break;
	}
	default:
		throw new Error(`No task '${req.task}'`);
}
process.stdout.write(JSON.stringify(plain(out)));

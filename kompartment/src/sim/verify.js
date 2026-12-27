/**
 * Verifying the installation: the problems of ../domain/verification.js solved,
 * and what came out set against what is exact.
 *
 * Each goes the way a run of the reader's own goes, from the model as a project
 * file has it to the series a chart is drawn from: read, built, solved, and
 * asked for by name. What solves it is handed in (`how`), so that the same
 * problems are put to this browser and to an engine on this machine: see
 * `solvedHere`, and `solvedOnEngine` in ../worker/sim-worker.js.
 *
 * A problem that cannot be solved at all has not held, and says why. What an
 * engine says it does not do -- the page does that itself while that engine is
 * chosen -- is no fault of it: it is left out, and said to be.
 *
 * What solves them, `how`:
 *
 *   run(model, labels)        `{t, series, states, steps, solver}`: the series by
 *                             those labels, null for one there is not, and the
 *                             solver it was solved with
 *   sample(model, options)    a probabilistic run, or a sensitivity design's
 *                             (`options.gsa`), as `runProbabilistic` gives it
 *   rates(model, parameters)  dy/dp: `{t, of(state, parameter)}`
 *   solvers                   the solvers to put a problem to, by id
 *   stopped()                 whether somebody has pressed Stop
 *   lost(e)                   whether an error is of what solves them and not of
 *                             the problem: the engine has gone, and nothing is
 *                             known of any problem
 */

import { Project } from '../domain/project.js';
import { PROBLEMS, holds, sampleAgainst, setAgainst, timesGiven } from '../domain/verification.js';
import { gsaTable } from '../domain/gsa.js';
import { datasetEntries, readDataset, restoreResults } from '../io/dataset.js';
import { unzip, zip } from '../io/zip.js';
import { isScipySolver } from '../ode/scipy.js';
import { SOLVER_INFO, solverLabel } from '../ode/solvers.js';
import { buildSystem } from './builder.js';
import { runSensitivity } from './localsens.js';
import { designFor, runProbabilistic } from './probabilistic.js';
import { Results, run } from './runner.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Every solver there is, and the ones that are here without being fetched over the network. */
export const EVERY_SOLVER = Object.keys(SOLVER_INFO);
export const SOLVERS_HERE = EVERY_SOLVER.filter((id) => !isScipySolver(id));

/** The problems solved where this code runs. */
export const solvedHere = () => ({
	run: async (model, labels) => {
		const r = run(new Project(model));
		const outputs = r.outputs();
		return {
			t: r.t,
			series: labels.map((label) => {
				const output = outputs.find((o) => o.label === label);
				return output ? r.series(output) : null;
			}),
			...sizeOf(r),
		};
	},
	sample: async (model, options) => runProbabilistic(new Project(model), options),
	rates: async (model, parameters) => {
		const r = runSensitivity(new Project(model), { parameters });
		return {
			t: r.t,
			of: (state, by) => {
				const s = r.series.find((x) => x.label === state);
				return s ? (r.sens[parameters.indexOf(by)]?.[s.offset] ?? null) : null;
			},
		};
	},
	solvers: SOLVERS_HERE,
});

const sizeOf = (r) => ({ states: r.system.layout.nstate, steps: r.stats?.nsteps ?? null, solver: r.stats?.solver ?? null });

/** What was asked of an engine and is not done there. */
const notThere = (e) => e?.name === 'NotOnThisEngine';

/** A line of a problem: what was compared, how far off it was, and whether that is let be. */
function lineOf(problem, against, found) {
	const line = { of: against.of, ...(against.says ? { says: against.says } : {}), within: against.within ?? problem.within, ...found };
	return { ...line, held: !line.error && holds(line) };
}

const missing = { worst: Infinity, at: null, got: NaN, exact: NaN, points: 0 };

/**
 * What is said of every line of a run that came back without some of the times
 * it was to give, or of a sample without some of its realisations: nothing
 * where all of it is there. What is not there is as far off as a value can be.
 */
const lacking = (there, asked, what) => (there === asked ? {} : { worst: Infinity, error: `Only ${there} of the ${asked} ${what} came back.` });
const cutShort = (problem, t) => {
	const asked = new Project(problem.model()).timeGrid();
	return lacking(timesGiven(asked, t), asked.length, 'output times');
};

const KINDS = {
	/** One run, and its series against functions of time. */
	async run(problem, how) {
		const against = problem.against();
		const { t, series, states, steps } = await how.run(problem.model(), against.map((a) => a.of));
		const short = cutShort(problem, t);
		return { lines: against.map((a, i) => lineOf(problem, a, series[i] ? { ...setAgainst(t, series[i], a.is, a.floor), ...short } : missing)), states, steps };
	},

	/** A sample, and what was drawn and what came of it against the distributions. */
	async sample(problem, how) {
		const r = await how.sample(problem.model(), problem.draws);
		const lines = problem.against().map((a) => {
			const drawn = r.inputs.find((i) => i.output.label === a.of);
			const values = drawn ? r.samples[drawn.k] : atTheEnd(r, a.of);
			return lineOf(problem, a, values ? { ...sampleAgainst(values, a.below), ...lacking(values.length, problem.draws.iterations, 'realisations') } : missing);
		});
		return { lines, runs: r.iterations };
	},

	/** A sensitivity design, and its indices against the function's own. */
	async shares(problem, how) {
		const { method, options, seed, of } = problem.draws;
		const model = problem.model();
		const project = new Project(model);
		const { gsaDesign, stats } = designFor(project, buildSystem(project), { gsa: { method, options }, seed });
		const r = await how.sample(model, { gsa: { method, options }, seed });
		const y = atTheEnd(r, of);
		const { rows } = y ? gsaTable(gsaDesign, y) : { rows: [] };
		const keys = stats.gsa.factors.map((f) => f.key);
		const lines = problem.against().map((a) => {
			const got = rows.find((row) => keys[row.k] === a.of)?.values[a.reads] ?? NaN;
			const off = Math.abs(got - a.value);
			return lineOf(problem, a, { worst: Number.isNaN(off) ? Infinity : off, at: null, got, exact: a.value, points: 1 });
		});
		return { lines, runs: r.iterations };
	},

	/** dy/dp, against the derivatives of the closed form. */
	async rates(problem, how) {
		const r = await how.rates(problem.model(), problem.by);
		const short = cutShort(problem, r.t);
		const lines = problem.against().map((a) => {
			const got = r.of(a.of, a.by);
			return lineOf(problem, { ...a, says: `d ${a.of} / d ${a.by}` }, got ? { ...setAgainst(r.t, got, a.is), ...short } : missing);
		});
		return { lines };
	},

	/** One problem by every solver, a line for each. */
	async solvers(problem, how) {
		const [a] = problem.against();
		const lines = [];
		const left = [];
		for (const id of how.solvers) {
			const model = problem.model();
			model.simulation.solver = id;
			let found = missing;
			let error = null;
			let by = null;
			try {
				const { t, series, solver } = await how.run(model, [a.of]);
				if (series[0]) found = { ...setAgainst(t, series[0], a.is), ...cutShort(problem, t) };
				// An engine may have a quicker one that it takes in place of the one asked for.
				if (solver && solver !== id) by = solver;
			} catch (e) {
				if (how.stopped?.() || how.lost?.(e)) throw e;
				if (notThere(e)) {
					left.push(id);
					continue;
				}
				error = e.message ?? String(e);
			}
			const says = `${id} (${solverLabel(id)})${by ? `, solved with ${by}` : ''}`;
			lines.push(lineOf(problem, { of: id, says }, error ? { ...found, error } : found));
		}
		return { lines, ...(left.length ? { left } : {}) };
	},

	/**
	 * A run written into an archive with its model and read back, number by
	 * number. Made here whatever solves the rest: it is the page that opens a
	 * file, and that writes one of a run made in it.
	 */
	async file(problem) {
		const project = problem.model();
		const made = run(new Project(project));
		const entries = [
			{ name: 'model.json', bytes: new TextEncoder().encode(JSON.stringify(project)) },
			...datasetEntries({ project, results: made, inner: 'model.json' }),
		];
		const opened = await unzip(await zip(entries));
		const model = JSON.parse(new TextDecoder().decode(opened.get('model.json')));
		const back = restoreResults({
			project: new Project(model), system: buildSystem(new Project(model)), data: readDataset(opened), Results,
		});
		const [before, after] = [made, back].map((r) => [Float64Array.from(r.t), ...r.seriesMany(r.outputs())]);
		let points = 0;
		let same = 0;
		before.forEach((column, c) => column.forEach((v, i) => {
			points += 1;
			if (Object.is(v, after[c]?.[i])) same += 1;
		}));
		const [a] = problem.against();
		return { lines: [lineOf(problem, a, { worst: (points - same) / points, at: null, got: same, exact: points, points })], states: made.system.layout.nstate, steps: made.stats?.nsteps ?? null };
	},
};

/** What every run of a sample had of a series at its last time. */
function atTheEnd(r, label) {
	const k = r.outputs.findIndex((o) => o.label === label);
	const times = r.t.length;
	return k < 0 ? null : Float64Array.from({ length: r.iterations }, (_, i) => r.values[k][i * times + times - 1]);
}

/**
 * One problem: solved, and every line of it.
 *
 * @param {object} problem  one of `PROBLEMS`
 * @param {object} [how]  what solves it: as `solvedHere` gives
 * @returns {Promise<{id: string, held: boolean|null, lines: object[], worst: object|null, ms: number, error?: string,
 *   left?: string[], states?: number, steps?: number|null, runs?: number}>}  `held` is null for a problem that was
 *   left out, with `error` why; `worst` the line that has used up most of what it is let differ; `left` the solvers
 *   the engine has not got
 */
export async function verifyProblem(problem, how = solvedHere()) {
	const started = now();
	try {
		const found = await KINDS[problem.kind ?? 'run'](problem, how);
		const used = (line) => (line.within > 0 ? line.worst / line.within : line.worst > 0 ? Infinity : 0);
		const worst = found.lines.reduce((most, line) => (!most || used(line) > used(most) ? line : most), null);
		return { id: problem.id, held: found.lines.length > 0 && found.lines.every((line) => line.held), ...found, worst, ms: now() - started };
	} catch (e) {
		if (how.stopped?.() || how.lost?.(e)) throw e;
		return { id: problem.id, held: notThere(e) ? null : false, error: e.message ?? String(e), lines: [], worst: null, ms: now() - started };
	}
}

/**
 * All of them, one after another.
 *
 * @param {object} [o]
 * @param {object} [o.how]
 * @param {object[]} [o.problems]
 * @param {(problem: object, k: number, n: number) => void} [o.onStart]  told as each is begun
 * @param {(done: object, k: number, n: number) => void} [o.onProblem]  and as each is done
 */
export async function verifyAll({ how = solvedHere(), problems = PROBLEMS, onProblem = null, onStart = null } = {}) {
	const out = [];
	for (const [k, problem] of problems.entries()) {
		onStart?.(problem, k, problems.length);
		const done = await verifyProblem(problem, how);
		out.push(done);
		onProblem?.(done, k, problems.length);
	}
	return out;
}

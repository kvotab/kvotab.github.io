/**
 * Running a model many times over its distributions.
 *
 * A deterministic run reads each parameter's value. A probabilistic one reads
 * its *distribution* -- per index, as ../domain/pdf.js keeps them -- draws a
 * value for each realisation, and integrates the model again. What comes back
 * is not a curve but a band: at every output time, what the spread of outcomes
 * was.
 *
 * **Built once, integrated many times.** The expensive half of a run here is
 * the build -- a minute on model G -- and none of it depends on
 * the parameter values: the layout, the generated derivative, the sparsity
 * pattern and its colouring are all structure. So the system is built once and
 * each realisation only rewrites `P`, which the generated code reads live. Two
 * things do have to be redone per realisation and are:
 *
 *   - `system.evaluateInvariant()`, because the algebra that depends on
 *     neither the clock nor the state is worked out at build time *from the
 *     parameters* and left in `X`. Rewriting `P` without this leaves the last
 *     realisation's transfer rates in place, which is a wrong answer that
 *     looks entirely plausible. See *Three passes, not one* in INTERNALS.md.
 *   - `system.initialState()`, because an initial inventory may be an equation
 *     over parameters.
 *
 * **What is kept.** Every realisation of every series is not an option: a
 * thousand runs of `model G` would be 831,314 series by 356 times by 1,000, which
 * is 2.4 terabytes. So a probabilistic run keeps the series it is asked for --
 * the model's endpoints, or a chosen few -- and for those keeps every
 * realisation, because quantiles need them. What that costs is said before it
 * is spent (`estimate`), and refused rather than attempted when it cannot be
 * held. The inputs it varies -- parameters, and the points of lookup tables
 * that carry a spread -- are kept too, and always, but as the values each
 * realisation set rather than as curves: see `inputs` in `runProbabilistic`
 * and `valueSet`.
 */

import { sampleOccurrences } from '../domain/disruption.js';
import { Project } from '../domain/project.js';
import { buildSystem, tupleByList } from './builder.js';
import { run, outputsOf } from './runner.js';
import { parameterSlots, slotLabel } from './localsens.js';
import { effectiveValue, canBeEndpoint } from '../domain/edit.js';
import {
	streamFor, uniforms, asDistribution, readInOrder, valueAtProbability, distributedSlots,
} from '../domain/sample.js';
import { correlationPairs, imanConover } from '../domain/correlate.js';
import { buildDesign, cholesky } from '../domain/gsa.js';
import { everyKey, runsOf, saysRun, valuesAt } from '../domain/sweep.js';

// The band of a sample and its mean, which a stored run of another tool's is
// summarised by too: see ./spread.js.
export { quantiles, meanOf } from './spread.js';

/**
 * What one distributed slot is called, for the stream that draws it.
 *
 * The indexed name, so `Kd[Tc-99]` and `Kd[I-129]` draw independently -- they
 * are two quantities that happen to share a spelling, and a model that gains a
 * nuclide should not move the numbers drawn for the ones it already had.
 * The same spelling `slotLabel` uses, so a reader naming one in the dialog and
 * this agree.
 */
/**
 * Which correlation group an input is in, or null for none.
 *
 * On the distribution rather than the block, because it is a statement about
 * how this spread is drawn: the same group is the same underlying sample.
 */
export function groupOf(entry) {
	const g = entry?.spec?.group;
	const t = g == null ? '' : String(g).trim();
	return t === '' ? null : t;
}

/** The groups in a plan, with who is in each -- for the dialog to report. */
function groupsOf(plan, names) {
	const out = new Map();
	plan.forEach((e, k) => {
		const g = groupOf(e);
		if (!g) return;
		if (!out.has(g)) out.set(g, []);
		out.get(g).push(names[k]);
	});
	return [...out].map(([name, members]) => ({ name, members }));
}

export function slotName(entry) {
	const idx = Object.values(entry?.index ?? {});
	return idx.length ? `${entry.name}[${idx.join('][')}]` : String(entry?.name ?? '');
}

/**
 * Bytes a run of this shape would hold, and whether that is sane.
 *
 * `double` is what a run holds while it is running -- Float64Array throughout,
 * because that is what the solver produces. `float32` is what a *file* of it
 * costs, which is how the realisations are written: half the size, and still
 * far finer than a Monte Carlo sample of a thousand draws can justify. AMBER
 * offers the same choice and defaults to single precision for the same reason.
 */
export function estimate({ series, times, iterations, precision = 'double' }) {
	const bytes = series * times * iterations * (precision === 'float32' ? 4 : 8);
	return {
		bytes,
		text: bytes >= 1073741824 ? `${(bytes / 1073741824).toFixed(1)} GB`
			: bytes >= 1048576 ? `${Math.round(bytes / 1048576)} MB`
				: `${Math.max(1, Math.round(bytes / 1024))} kB`,
	};
}

/**
 * What every machine can be relied on to give a tab: a run that holds more
 * than this is not started unless the reader says to go ahead.
 */
export const MOST_BYTES = 1073741824;

/**
 * How many realisations a slice tries for its first before the failure is
 * taken to be the model's rather than a draw's: one that will not solve at
 * all fails the run after three, rather than after every realisation of
 * every slice has failed in turn.
 */
export const FIRST_TRIES = 3;

/**
 * How many parts of a sum are read at once (`opts.sums`): their series are
 * the run's length each, and a sub-system holds thousands of them.
 */
export const SUM_BATCH = 256;

/**
 * What a run may hold once the reader has said to go ahead.
 *
 * Not a guess at what a tab can take: a worker in Chrome on a 64-bit machine
 * allocated and filled 6 GB in arrays the size of one kept series without a
 * complaint. It is what a machine with enough memory can be expected to
 * spare for one tab, with room left for everything else the tab holds -- the
 * slices in flight while a pool finishes, the model, the page. Past it a run
 * is refused whatever the reader says.
 */
export const MOST_BYTES_ASKED = 4 * 1073741824;

/**
 * What a sample may come to where an engine on this machine holds it (see
 * serve.py) rather than the tab: the machine's memory is the limit then, not a
 * tab's. Held in double, and run without asking, while it fits in an eighth of
 * the memory; past that, at the reader's word, up to half of it -- the rest for
 * the browser, the model and whatever else the machine is doing. Never less
 * than a tab may hold, and the tab's own limits where the memory is not known.
 *
 * @param {number|null} memory  the machine's memory in bytes, as serve.py says it
 * @returns {{most: number, asked: number}}  `most` in place of `MOST_BYTES`,
 *   `asked` in place of `MOST_BYTES_ASKED`
 */
export function engineLimits(memory) {
	const m = Number.isFinite(memory) && memory > 0 ? memory : 0;
	return { most: Math.max(MOST_BYTES, Math.floor(m / 8)), asked: Math.max(MOST_BYTES_ASKED, Math.floor(m / 2)) };
}

/**
 * What the realisations are held in while the run and everything after it
 * reads them: double while that fits in `MOST_BYTES` -- or `most`, where an
 * engine holds them (`engineLimits`) -- and float32 past it.
 *
 * Half the size, and seven significant figures -- which is what the
 * realisation files are written in anyway, and far finer than a sample can
 * resolve: a percentile read off ten thousand realisations is uncertain in
 * its second figure, not its seventh. Everything that reads a sample widens
 * what it reads to double before computing, so a quantile, a correlation or a
 * histogram is worked out in double either way. Double is kept where it fits
 * only so that a sample of ordinary size stays bit for bit what it was.
 */
export function holdPrecision({ series, times, iterations }, most = MOST_BYTES) {
	return estimate({ series, times, iterations }).bytes > most ? 'float32' : 'double';
}

/**
 * The distributions a model would sample, without running anything.
 *
 * Wanted before a run as well as during one: the dialog says how many values
 * will be drawn and from what, and a model with none is told so rather than
 * running a thousand identical realisations.
 */
export function samplingPlan(project, system) {
	const p = project instanceof Project ? project : new Project(project);
	const sys = system ?? buildSystem(p);
	const all = distributedSlots(
		sys.layout,
		effectiveValue,
		(space, dims, off) => tupleByList(space, dims, off),
	);

	// A model may name which parameters it varies -- Ecolego's
	// `<selected-parameter>`, of which one assessment model lists 427 --
	// and the rest keep their values however good a distribution they carry.
	const chosen = p.simulation?.varied;
	if (!Array.isArray(chosen) || !chosen.length) return all;
	const want = new Set(chosen);
	const named = (e) => {
		const idx = Object.values(e.index ?? {});
		return idx.length ? `${e.name}${idx.map((v) => `[${v}]`).join('')}` : e.name;
	};
	const kept = all.filter((e) => want.has(named(e)) || want.has(e.name));
	// A list that matches nothing is a list about some other spelling of this
	// model -- the importer renames a block whose name is not an identifier --
	// and honouring it would silently vary nothing at all. Better to vary
	// everything, which is what a model with no list means.
	return kept.length ? kept : all;
}

/**
 * Runs `iterations` realisations and keeps the series asked for.
 *
 * @param {object|Project} input
 * @param {object} opts
 * @param {number} opts.iterations
 * @param {number} [opts.seed]         the run is a function of this and nothing else
 * @param {boolean} [opts.latin]       stratified sampling, on by default
 * @param {string[]} [opts.varied]     only these are sampled; the rest stay at
 *                                     the value the model holds. Named as
 *                                     `slotName` spells them.
 * @param {{low: number, high: number}} [opts.tornado]  a one-at-a-time design
 *                                     instead of a sample: see `designFor`
 * @param {{axes: Array<{key: string, every: boolean, values: number[]}>}} [opts.sweep]
 *                                     or one or two parameters, each at a row
 *                                     of values: see `sweepDesignFor`
 * @param {(name: string) => boolean} [opts.keep]  which series to hold on to;
 *                                     never an input, see `inputs`
 * @param {(outputs: object[]) => Array<{output: object, members: number[]}>} [opts.sums]
 *                                     series to hold as sums of others, each
 *                                     after the ones kept: `output` says what
 *                                     the sum is, `members` which outputs it adds
 *                                     up -- what a sub-system holds, which a
 *                                     picture of the spread reads and nothing
 *                                     reads in parts
 * @param {(done: number, total: number) => void} [opts.onProgress]
 * @param {{aborted: boolean}} [opts.signal]
 * @returns {{t: Float64Array, outputs: Array, values: Float64Array[], plan: Array,
 *   samples: Float64Array[], inputs: Array<{output: object, k: number}>,
 *   ran: Uint8Array, iterations: number, stats: object}} where `inputs` are
 *   the varied parameters and table points, each read from `samples[k]`, and
 *   `ran` is 1 for each realisation that integrated
 */
/**
 * What every realisation of a run will set, before any of them is integrated.
 *
 * Shared by the run itself, by a *replay* of one realisation, and by a tornado
 * -- the three ways a design point becomes a model run. The draws are a
 * function of the seed and each input's name and nothing else, so a replay
 * can rebuild realisation 734 of a thousand from the settings alone; it does
 * not need the matrix the run kept.
 *
 * @returns {{plan, names, best, varies, iterations, valueFor, stats}} where
 *   `valueFor(k, i)` is what input `k` is drawn at in realisation `i` -- which
 *   is what it takes there where it is a number: see `valueSet` -- and `stats`
 *   is what to say about the design in the run's statistics
 */
export function designFor(project, system, opts = {}) {
	if (opts.sweep) return sweepDesignFor(system, opts.sweep, project.simulation?.rtol);
	const seed = opts.seed ?? 1;
	const plan = samplingPlan(project, system);
	// The tables read whole per realisation (./builder.js): not in the plan.
	// A curve per realisation is handed out by its number, as a list read in
	// order is (`applyPoint`), and a design that is not a sample holds them, as
	// a partial run holds one it does not name (`held`, below).
	const realised = system.layout.realisationTables ?? [];
	// A model with no distributed parameter can still have dice: a disruptive
	// event that draws its occurrences makes every realisation a different run.
	const dice = (system.layout.events ?? []).some((D) => D.timing === 'poisson' && D.sampled);
	if (!plan.length && realised.length && (opts.tornado || opts.gsa)) {
		throw new Error(`No parameter in this model has a distribution, and a ${opts.tornado ? 'tornado swings' : 'sensitivity design varies'} `
			+ 'parameters: its tables read whole per realisation vary in a probabilistic run, and a design that is not '
			+ 'a sample holds them at the model\'s own curves.');
	}
	if (!plan.length && !((dice || realised.length) && !opts.tornado && !opts.gsa)) {
		throw new Error('No parameter in this model has a distribution' + (dice
			? `, and a ${opts.tornado ? 'tornado swings' : 'sensitivity design varies'} parameters; the disruptive `
				+ 'events are what varies here, and they need a probabilistic run.'
			: ', so every realisation would be the same run. Give a parameter one first, in its settings '
			+ 'or on the Inputs tab — or add a disruptive event that draws its occurrences.'));
	}
	const names = plan.map(slotName);
	const P = system.parameterValues;
	// What each slot holds with nothing sampled, so a parameter held back by a
	// partial run can be put back to it -- and what a tornado swings about.
	const best = plan.map((e) => P[e.slot]);

	// Which of them actually vary. The rest sit at the value the model holds,
	// which is what a partial run is: the spread with one input's uncertainty
	// switched off, against the same numbers everywhere else.
	const varied = opts.varied == null
		? null
		: new Set((Array.isArray(opts.varied) ? opts.varied : [...opts.varied]).map(String));
	const varies = (e) => !varied || varied.has(slotName(e));
	// A table read whole varies by its name, `g` or `g [Cs-135]`, as an input
	// does: one a partial run does not name is held at its own curve.
	const tables = realised.map((t) => ({ ...t, held: !!varied && !varied.has(t.where) }));

	// --- a tornado: not a sample at all, but the same shape of run.
	//
	// One point with everything at its value, then every varying input swung
	// on its own to a low and a high probability with the rest held -- GoldSim's
	// "three simulations per variable", with the central one shared. What a
	// probabilistic run answers statistically this answers by construction,
	// and it is what to run when a distribution is not yet trusted enough to
	// sample from.
	if (opts.tornado) {
		const low = Number(opts.tornado.low ?? 0.05);
		const high = Number(opts.tornado.high ?? 0.95);
		const swung = plan.map((e, k) => k).filter((k) => varies(plan[k]));
		const iterations = 2 * swung.length + 1;
		const valueFor = (k, i) => {
			if (i === 0) return best[k];
			const which = swung[Math.floor((i - 1) / 2)];
			if (which !== k) return best[k];
			// By size, where it is a list of values: twice an input, so put in
			// order as it is asked for.
			return valueAtProbability(asDistribution(plan[k].spec), (i - 1) % 2 === 0 ? low : high, i);
		};
		return {
			plan, names, best, varies, iterations, valueFor, seed, tables,
			stats: { seed, latin: false, sampled: plan.length, tornado: { low, high, swung } },
		};
	}

	// --- a global sensitivity design: an experiment of its own, drawn in
	// probability space -- see ../domain/gsa.js -- and run the way a sample is.
	if (opts.gsa) return { ...gsaDesignFor(project, plan, names, best, varies, seed, opts.gsa), tables };

	const iterations = Math.max(1, Math.round(opts.iterations ?? 100));

	// The uniforms first, all of them, because Latin hypercube is a statement
	// about the whole column: the i-th realisation takes the i-th entry of each
	// parameter's own shuffled stratification.
	//
	// **One stream per parameter, named after it.** A single stream split
	// across the plan in order made a sample a fact about the whole list:
	// giving one more parameter a distribution shifted every parameter after it
	// onto different numbers, so the same seed on a model that had gained an
	// input answered differently for every input it already had. See
	// `streamFor`. It is also what makes `varied` below a comparison rather
	// than a different experiment.
	const latin = opts.latin !== false;
	// **A group is one stream shared.** Inputs a data set puts in the same
	// group are the same uncertainty seen in several places -- one element's
	// concentration ratio quoted for four ecosystems, say -- so they are not
	// two draws that happen to agree, they are one draw used twice. Naming the
	// stream after the group rather than the slot is the whole implementation:
	// every member gets the identical uniform column, so they rise and fall
	// together in every realisation. Members with *different* distributions
	// still get different values, which is what full correlation means -- the
	// rank is shared, not the number.
	const draws = plan.map((e) => uniforms(iterations,
		streamFor(seed, groupOf(e) ?? slotName(e)), { latin }));

	// Inputs the model says move together. A permutation of the columns that
	// take part, and only those -- see ../domain/correlate.js -- so every
	// other input's draws are exactly what they were. A pair with a held
	// input in it is left alone: a column of one value has no ranks to
	// arrange.
	const { pairs, problems } = correlationPairs(project, names);
	// A group already says the correlation is one, and Iman-Conover works by
	// permuting a column -- which would take a member out of step with the
	// rest of its group. The group is the stronger statement and the one the
	// data set makes, so it wins and the pair is reported as ignored.
	const grouped = new Set(plan.map((e, k) => (groupOf(e) ? k : -1)).filter((k) => k >= 0));
	// A list of values read in order takes them by the realisation's number,
	// whatever uniform it is given, so nothing can be made to move with it.
	const inOrder = new Set(plan.map((e, k) => (readInOrder(e.spec) ? k : -1)).filter((k) => k >= 0));
	for (const pr of pairs) {
		const of = [grouped, inOrder].find((s) => s.has(pr.a) || s.has(pr.b));
		if (!of) continue;
		const who = of.has(pr.a) ? names[pr.a] : names[pr.b];
		problems.push(`${names[pr.a]} and ${names[pr.b]}: ${who} is ${of === grouped
			? 'in a correlation group' : 'a list of values read in order'}, `
			+ 'which already fixes its sample. The correlation was ignored.');
	}
	// Such lists in a group of nothing else go together as it is, each at the
	// same place in its own. In one with others in it they do not.
	const members = new Map();
	for (const k of grouped) {
		if (!varies(plan[k])) continue;
		const g = groupOf(plan[k]);
		if (!members.has(g)) members.set(g, []);
		members.get(g).push(k);
	}
	for (const [g, ks] of members) {
		if (ks.every((k) => inOrder.has(k))) continue;
		for (const k of ks.filter((k) => inOrder.has(k))) {
			problems.push(`${names[k]} and the rest of the group ${g}: ${names[k]} is a list of values read in order, `
				+ 'which already fixes its sample. The correlation was ignored.');
		}
	}
	const usable = pairs.filter((pr) => varies(plan[pr.a]) && varies(plan[pr.b])
		&& !grouped.has(pr.a) && !grouped.has(pr.b) && !inOrder.has(pr.a) && !inOrder.has(pr.b));
	const corr = imanConover(draws, usable, names, seed);

	// What moves with another input is read by rank, a list of values too.
	const together = new Set([...grouped, ...usable.flatMap((pr) => [pr.a, pr.b])]);
	const drawn = plan.map((e, k) => (together.has(k) && !inOrder.has(k) ? asDistribution(e.spec) : e.spec));
	const valueFor = (k, i) => (varies(plan[k])
		? valueAtProbability(drawn[k], draws[k][i], i)
		: best[k]);
	return {
		plan, names, best, varies, iterations, valueFor, seed, tables,
		stats: {
			seed, latin, sampled: plan.length,
			correlated: corr.columns.length,
			correlationAdjusted: corr.adjusted,
			correlationProblems: problems,
			groups: groupsOf(plan, names),
			// Which tables are read whole per realisation, and how many curves
			// each has: fewer than the run's realisations, and the first come
			// round again.
			...(tables.some((t) => !t.held)
				? { tables: tables.filter((t) => !t.held).map((t) => ({ name: t.where, rows: t.rows.length, pos: t.pos })) }
				: {}),
		},
	};
}

/**
 * Whether a design's points are realisations: draws of one sample. A tornado's,
 * a sensitivity design's and a sweep's are not -- each is a run that was asked
 * for -- so they roll no dice, hold a table read whole per realisation at the
 * model's own curve, and are read off their outputs rather than their inputs.
 *
 * @param {object} design  from `designFor`
 */
export const isSample = (design) => !design.stats?.tornado && !design.stats?.gsa && !design.stats?.sweep;

/**
 * A sweep's points: one with everything at the model's values, then one for
 * each value of the row, a row for each value of a second parameter.
 *
 * Any parameter can be swept, with a distribution or without, so what it
 * moves is not the sampling plan's: its own, of the same shape, is made here.
 * All the values of one parameter are moved together by a factor on each.
 *
 * @param {object} system
 * @param {{axes: Array<{key: string, name?: string, every: boolean, values: number[]}>}} sweep
 *   as ../domain/sweep.js lays one out
 * @param {number} rtol  what the runs are held to, which says how much of a
 *   difference between two of them is the solver's own
 */
function sweepDesignFor(system, { axes }, rtol) {
	const slots = parameterSlots(system);
	const plan = [];
	const axisOf = [];
	axes.forEach((axis, a) => {
		const of = slots.filter((s) => (axis.every ? everyKey(s.name) : slotLabel(s)) === axis.key);
		if (!of.length) throw new Error(`The sweep is over ${axis.key}, and the model has no such parameter.`);
		for (const { slot, name, index } of of) {
			plan.push({ slot, name, index, spec: null });
			axisOf.push(a);
		}
	});
	const best = plan.map((e) => system.parameterValues[e.slot]);
	const valueFor = (k, i) => {
		const at = valuesAt(axes, i);
		if (!at) return best[k];
		const v = at[axisOf[k]];
		return axes[axisOf[k]].every ? best[k] * v : v;
	};
	return {
		plan,
		names: plan.map(slotName),
		best,
		varies: () => true,
		iterations: runsOf(axes),
		valueFor,
		seed: 1,
		tables: (system.layout.realisationTables ?? []).map((t) => ({ ...t, held: true })),
		// What a run is called where it fails: by its values, not by a number.
		says: (i) => `at ${saysRun(axes, i)}`,
		stats: {
			seed: 1, latin: false, sampled: plan.length,
			// What the model holds of each: one, of a factor.
			sweep: { axes, own: axes.map((axis, a) => (axis.every ? 1 : best[axisOf.indexOf(a)])), rtol },
		},
	};
}

/**
 * The inputs a sensitivity design varies, and the design over them.
 *
 * **A factor is what one column of the design moves.** An input in a
 * correlation group is one draw used in several places, so the group is one
 * factor and its members share the column: a design that moved them apart
 * would be asking about a model the data set does not describe. Everything
 * else that varies is a factor of its own; what a partial run holds is held.
 *
 * **Correlations between factors reach Shapley only.** Its effects are defined
 * for correlated inputs and it draws them from a Gaussian copula with the
 * model's rank correlations (a Spearman ρ is a Pearson 2 sin(πρ/6) between
 * normal scores). The other methods assume independent inputs -- their
 * designs are built on it -- and sample the factors independently, which the
 * statistics say.
 *
 * A list of values (`pg`) hands them out by realisation number or by their
 * places in it, and a design point has neither: here it is read by
 * probability, as the distribution it stands for (`asDistribution`).
 */
function gsaDesignFor(project, plan, names, best, varies, seed, gsa) {
	const factors = [];
	const byKey = new Map();
	plan.forEach((e, k) => {
		if (!varies(e)) return;
		const key = groupOf(e) ?? names[k];
		let f = byKey.get(key);
		if (!f) {
			f = { key, group: groupOf(e), members: [] };
			byKey.set(key, f);
			factors.push(f);
		}
		f.members.push(k);
	});
	if (!factors.length) throw new Error('Every sampled input is held, so a sensitivity design has nothing to vary.');
	const factorOf = new Int32Array(plan.length).fill(-1);
	factors.forEach((f, j) => { for (const k of f.members) factorOf[k] = j; });

	const { pairs, problems } = correlationPairs(project, names);
	const between = pairs.filter((pr) => factorOf[pr.a] >= 0 && factorOf[pr.b] >= 0
		&& factorOf[pr.a] !== factorOf[pr.b]);
	let corr = null;
	let shrunk = 0;
	if (gsa.method === 'shapley' && between.length) {
		const K = factors.length;
		const R = new Float64Array(K * K);
		for (let j = 0; j < K; j++) R[j * K + j] = 1;
		for (const pr of between) {
			const a = factorOf[pr.a];
			const b = factorOf[pr.b];
			const r = 2 * Math.sin((Math.PI * pr.r) / 6);
			R[a * K + b] = r;
			R[b * K + a] = r;
		}
		// Correlations given pair by pair need not be consistent with each
		// other. Shrunk towards independence until they are, and said.
		for (let lambda = 0; lambda < 1; lambda += 0.05) {
			const S = R.map((v, i) => (i % (K + 1) === 0 ? 1 : (1 - lambda) * v));
			if (cholesky(S, K)) { corr = S; shrunk = lambda; break; }
		}
	}
	const drawn = plan.map((e, k) => (factorOf[k] < 0 ? e.spec : asDistribution(e.spec)));
	// Of lists that go together the shortest, which has the longest way from one value to the next.
	const listed = factors.map((f) => {
		const lengths = f.members.map((k) => (drawn[k]?.kind === 'pg' ? drawn[k].values.length : 0)).filter(Boolean);
		return lengths.length ? Math.min(...lengths) : null;
	});
	const design = buildDesign(gsa.method, factors.map((f) => f.key), gsa.options ?? {},
		{ seed, corr, listed, streamFor, uniforms });
	const valueFor = (k, i) => (factorOf[k] < 0
		? best[k]
		: valueAtProbability(drawn[k], design.u[factorOf[k]][i], i));
	return {
		plan, names, best, varies, iterations: design.runs, valueFor, seed, gsaDesign: design,
		stats: {
			seed, latin: false, sampled: plan.length,
			gsa: {
				method: gsa.method,
				options: design.options,
				factors: factors.map((f) => ({ key: f.key, group: f.group, members: f.members })),
				correlated: between.length,
				correlationsUsed: !!corr,
				correlationShrunk: shrunk,
				correlationProblems: problems,
			},
		},
	};
}

/**
 * The value input `k` takes in realisation `i`: what is set into the run, and
 * what the run records of it.
 *
 * The value drawn, where that is a number. A draw that is not -- a gap in a
 * list, a word or a true in one, a distribution with no value there -- leaves
 * a varied input at the last value drawn before it that was, as one run going
 * through the realisations in order holds it, and at the model's own where
 * none was; an input that is held is at the model's own throughout.
 *
 * Read off the design alone and never off what the system last held, so that
 * a realisation is the same run whether the realisations before it ran in
 * this worker, in another, or not at all: shared out among cores, or replayed
 * on its own. The values held over are worked out once a design, for an input
 * that has a draw that is not a number, and only then.
 */
export function valueSet(design, k, i) {
	const v = design.valueFor(k, i);
	if (Number.isFinite(v)) return v;
	if (!design.varies(design.plan[k])) return design.best[k];
	design.heldOver ??= new Map();
	let column = design.heldOver.get(k);
	if (!column) {
		column = new Float64Array(design.iterations);
		let last = design.best[k];
		for (let j = 0; j < design.iterations; j++) {
			const w = design.valueFor(k, j);
			if (Number.isFinite(w)) last = w;
			column[j] = last;
		}
		design.heldOver.set(k, column);
	}
	return column[i];
}

/**
 * Sets one design point into the system, ready to run.
 *
 * @returns {number[]} the values set, one per input of the plan (`valueSet`)
 */
export function applyPoint(system, design, i) {
	const P = system.parameterValues;
	const out = new Array(design.plan.length);
	for (let k = 0; k < design.plan.length; k++) {
		const v = valueSet(design, k, i);
		out[k] = v;
		P[design.plan[k].slot] = v;
	}
	// A table read whole per realisation (./builder.js): realisation `i`
	// takes curve `pos + i` of its rows, round again past the last as a list
	// read in order is. A tornado's points and a sensitivity design's are not
	// realisations, and hold it at the model's own curve, as a partial run
	// holds one it does not vary.
	const sample = isSample(design);
	for (const t of design.tables ?? []) {
		const row = sample && !t.held ? t.rows[(t.pos + i) % t.rows.length] : t.own;
		for (let j = 0; j < t.slots.length; j++) P[t.slots[j]] = row[j];
	}
	// The algebra that was worked out from the old parameters, worked out
	// again from these. Without this the run is silently the last one's.
	system.evaluateInvariant();
	// A tornado has no dice: its points are the model's values swung one at a
	// time, and a random event keeps its expected-value form throughout. Nor
	// has a sensitivity design, whose points are its factors' and nothing
	// else's: an event's dice would be noise in every index.
	drawDisruptions(system, design.seed ?? 1, i, { sample });
	return out;
}

/**
 * Where a build of the model keeps each input a design sets, by the name it
 * goes by in every build: a sampled parameter's or a lookup point's slot by
 * `slotName`, a table read whole per realisation by where it is. A part of a
 * model -- built with the other materials switched off (../sim/split.js) --
 * has its slots elsewhere than the whole model has them, and some not at all.
 * A sweep sets parameters that have no distribution, which are looked for only
 * when one is asked for (`find`): there may be a hundred thousand of them.
 *
 * @returns {{slots: Map<string, number>, tables: Map<string, number[]>, find: (name: string) => number|undefined}}
 */
export function namedInputs(project, system) {
	const slots = new Map();
	for (const entry of samplingPlan(project, system)) slots.set(slotName(entry), entry.slot);
	const tables = new Map((system.layout.realisationTables ?? []).map((t) => [t.where, t.slots]));
	let all = null;
	const find = (name) => {
		all ??= new Map(parameterSlots(system).map((e) => [slotLabel(e), e.slot]));
		return slots.get(name) ?? all.get(name);
	};
	return { slots, tables, find };
}

/**
 * A realisation's inputs as a build has them set (`applyPoint`), by name, for
 * another build to set (`setInputs`): each input of the design, and each
 * table read whole per realisation, with what it holds now.
 */
export function inputsOf(system, design) {
	const P = system.parameterValues;
	return {
		values: design.plan.map((e) => [slotName(e), P[e.slot]]),
		tables: (design.tables ?? []).map((t) => [t.where, t.slots.map((slot) => P[slot])]),
	};
}

/**
 * A realisation's inputs, set by name in a build (`namedInputs`) -- each it
 * has; one it does not is of a part it is not -- and what was worked out from
 * the old ones worked out again, as `applyPoint` does. Its random events are
 * drawn after, by `drawDisruptions`, from the run's seed and the
 * realisation's number, which every build draws alike.
 */
export function setInputs(system, named, inputs) {
	const P = system.parameterValues;
	for (const [name, value] of inputs?.values ?? []) {
		const slot = named.slots.get(name) ?? named.find(name);
		if (slot != null) P[slot] = value;
	}
	for (const [where, row] of inputs?.tables ?? []) {
		const slots = named.tables.get(where);
		if (!slots) continue;
		for (let j = 0; j < slots.length && j < row.length; j++) P[slots[j]] = row[j];
	}
	system.evaluateInvariant();
}

/**
 * The occurrences of this realisation's random events.
 *
 * Each disruptive event that samples draws its own times from a stream keyed
 * by the run's seed, the block's name and the realisation's number -- so two
 * events are independent, a replay reproduces the draw, and one realisation's
 * dice do not depend on how many others were run. The rate and the window are
 * read off their slots after the parameters are set, so a rate that is itself
 * a sampled parameter is drawn at this realisation's value; a rate that moves
 * with the clock or the state cannot be a homogeneous process, and the event
 * keeps its expected-value form with a note in the design's statistics.
 * A tornado has no dice by definition and samples nothing.
 */
export function drawDisruptions(system, seed, i, { sample = true } = {}) {
	const layout = system.layout;
	for (const D of layout.events ?? []) {
		if (D.timing !== 'poisson' || !D.sampled || !sample) {
			system.setDisruption(D.index, { sampled: false });
			continue;
		}
		const fixed = (slot) => slot == null || layout.slotClass?.[slot] === 0;
		if (!fixed(D.rateSlot) || !fixed(D.fromSlot) || !fixed(D.untilSlot)) {
			system.setDisruption(D.index, { sampled: false });
			continue;
		}
		const rate = system.slotValue(D.rateSlot);
		const from = D.fromSlot == null ? system.spanStart() : system.slotValue(D.fromSlot);
		const until = D.untilSlot == null ? system.spanEnd() : system.slotValue(D.untilSlot);
		const stream = streamFor(seed, `${D.name}#occurrences#${i}`);
		system.setDisruption(D.index, {
			sampled: true,
			times: sampleOccurrences(rate, Math.max(from, system.spanStart()), Math.min(until, system.spanEnd()), stream),
		});
	}
}

/**
 * One realisation of a probabilistic run, as an ordinary deterministic run.
 *
 * GoldSim's "Run the following Realization only": the chart shows a band and
 * a table says realisation 734 is the one where the dose peaked, and the
 * question is what *that* run looked like -- every series of it, not just the
 * ones the band kept. Rebuilt from the settings, because the draws are a
 * function of the seed and each input's name; the matrix is not needed and
 * need not still be held.
 *
 * @param {object|Project} input
 * @param {object} opts  the run's settings: `seed`, `iterations`, `latin`,
 *   `varied`, or `tornado`
 * @param {number} index  which realisation, from 0
 * @returns {{results: Results, index: number, iterations: number,
 *   values: Array<{name: string, value: number, held: boolean}>}}
 */
export function runRealization(input, opts, index) {
	const r = realisationOf(input, opts, index);
	const results = run(r.project, { system: r.system, signal: opts.signal });
	return {
		results, index: r.index, iterations: r.iterations, values: r.values,
	};
}

/**
 * One realisation of a probabilistic run set into a build of the model, ready
 * to be solved -- whole (`runRealization`), or in its parts at once as a run
 * of the model is (`runReplaySplit` in ../worker/sim-worker.js), which sends
 * each part the inputs it was set with by name (`inputsOf`).
 *
 * @param {object|Project} input
 * @param {object} opts  the run's settings, as `runRealization` takes them
 * @param {number} index  which realisation, from 0
 * @returns {{project: Project, system: object, design: object, index: number, iterations: number,
 *   values: Array<{name: string, value: number, held: boolean}>}}
 */
export function realisationOf(input, opts, index) {
	const project = input instanceof Project ? input : new Project(input);
	const system = buildSystem(project);
	const design = designFor(project, system, opts);
	const i = Math.min(design.iterations - 1, Math.max(0, Math.round(Number(index)) || 0));
	const set = applyPoint(system, design, i);
	return {
		project,
		system,
		design,
		index: i,
		iterations: design.iterations,
		// Held: not varied, at the model's value in a tornado's point, or
		// held over from a realisation before, the draw being no number.
		values: design.plan.map((e, k) => ({
			name: design.names[k],
			value: set[k],
			held: !design.varies(e) || !Number.isFinite(design.valueFor(k, i)) || (design.stats.tornado
				? set[k] === design.best[k] : false),
		})),
	};
}

/**
 * How far along a realisation is that the solver has taken to `at`: the
 * share of the output times it has passed, as the page's own bar reads a
 * run. Not its share of the span, which on an assessment's grid -- a few
 * times a year at first, every thousand years at the end -- stands still
 * for most of the time it takes.
 */
export function gridShare(grid, at) {
	let lo = 0;
	let hi = grid.length;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (grid[mid] <= at) lo = mid + 1; else hi = mid;
	}
	return lo / Math.max(1, grid.length);
}

/**
 * A probabilistic run set out, with nothing solved: the model built, the
 * design drawn, which of its realisations are this call's, what of each is
 * kept -- and its size checked, before anything is solved -- and the ways to
 * apply a realisation's inputs (`apply`), take what one came to (`take`),
 * count one that failed (`fail`) and say what the whole came to (`finish`).
 * How a realisation is solved is the caller's: whole, here
 * (`runProbabilistic`), or in its parts at once, in workers of their own
 * (`runSplitRealisations` in ./splitdesign.js), which takes a run assembled
 * from them as it would one solved whole.
 *
 * @param {object|Project} input
 * @param {object} opts  the run's: the options listed above `designFor` --
 *   `iterations`, `seed`, `latin`, `varied`, `tornado`, `sweep`, `gsa`, `keep`, `sums`,
 *   `large` -- and `range`, the realisations that are this call's, and
 *   `system`, the model built already, where the caller has built it
 */
export function sampleFrame(input, opts = {}) {
	const project = input instanceof Project ? input : new Project(input);
	const started = Date.now();

	// Built here, or handed in where the caller has built it already -- to
	// plan the parts of a split by -- which is seconds of an assessment.
	const system = opts.system ?? buildSystem(project);
	const design = designFor(project, system, opts);
	const { plan, iterations } = design;

	// Which realisations *this* call integrates. The whole run by default; a
	// slice of it when several workers are sharing the job out.
	//
	// **The design is drawn whole whatever the slice is**, which is the only
	// reason splitting a run is safe. Latin hypercube is a statement about the
	// entire column -- the i-th realisation takes the i-th entry of each
	// parameter's own shuffled stratification -- so a worker given
	// realisations 250 to 500 must draw all thousand uniforms from the same
	// seed and then use the ones that are its own. It costs a few hundred
	// thousand random numbers per worker and it is what makes four cores and
	// one core give the same answer, to the last bit, for the same seed. The
	// same holds of a correlation, which is a permutation of the whole column.
	const from = Math.max(0, Math.min(iterations - 1, Math.round(opts.range?.from ?? 0)));
	const to = Math.max(from + 1, Math.min(iterations, Math.round(opts.range?.to ?? iterations)));
	const span = to - from;

	// The values actually set, kept beside the design that chose them: a
	// sensitivity analysis correlates the *value* of an input against the
	// output, and a log-uniform's uniform is its logarithm, which would rank
	// the same and correlate differently. An input held at its best estimate
	// is recorded as that: a column of one number correlates with nothing,
	// which is the right answer for an input that did not vary.
	//
	// This one is the slice's, not the whole run's: it is filled as each
	// realisation is applied, so a worker only knows its own, and whoever
	// shared the job out stitches them back together in order. A draw that is
	// no number is recorded as the value the realisation ran with, held over
	// from one before it (`valueSet`): a 0 or a NaN there would pair an input
	// with an output it did not make.
	const samples = plan.map(() => new Float64Array(span));
	const apply = (i) => {
		const set = applyPoint(system, design, i);
		for (let k = 0; k < plan.length; k++) samples[k][i - from] = set[k];
	};

	// The output times every realisation is reported at (see below), and how
	// far along them the one being solved is: for a bar that moves while a
	// realisation solves, which on an assessment is minutes. The times it has
	// passed, as the page's own bar reads a run.
	const grid = Array.from(project.timeGrid());
	const times = grid.length;
	const partOf = (i) => (opts.onProgress
		? (_fraction, at) => {
			if (Number.isFinite(at)) opts.onProgress(i - from, span, gridShare(grid, at));
		}
		: undefined);

	// What a realisation reports is a fact about the model, not about a
	// solution (`outputsOf`), and so is what the run keeps of it and how large
	// that is: a run too large for a tab is refused here, before anything is
	// solved, rather than after its first realisation, which on an
	// assessment is minutes.
	const outputs = outputsOf(system, project);
	// **No input is in the matrix** -- no parameter and no lookup table
	// (`canBeEndpoint`). A parameter is a constant, so in each realisation it
	// is the one number the design set -- which `samples` already holds -- and
	// kept as a curve it would be that number at every output time: thirty
	// parameters over forty nuclides are 1,200 series, nearly 4 GB for a
	// thousand realisations on 400 times, against 10 MB as draws. A table is
	// the same at each point that carries a spread, and its curve between the
	// points follows from them. So they are left out whatever `keep` says, and
	// the ones that vary are handed back as `inputs`: which output each is and
	// which column of the draws is its value (a table's point has an output of
	// its own for this; see `lookupPointOutputs` in ./runner.js). One that
	// does not vary is the same in every realisation, which the deterministic
	// run already says.
	const wanted = outputs.map((o, k) => k).filter((k) => canBeEndpoint(outputs[k].kind)
		&& (!opts.keep || opts.keep(outputs[k].block ?? outputs[k].label ?? '', outputs[k])));
	// And sums of others, after them: what a sub-system holds, one series for
	// each index of what is in it, which is all a picture of the spread reads
	// of a shape standing for it. Kept as their parts, the vaults of an
	// assessment are tens of thousands of series, a gigabyte for ten
	// realisations; as sums, a few hundred. See `heldSums` in
	// ../domain/appinputs.js.
	const sums = (opts.sums ? opts.sums(outputs) : []).filter((g) => g?.output && g.members?.length);
	// Not for a tornado, a sensitivity design or a sweep: their points are not
	// realisations of anything, and their tables are read off the outputs.
	const column = new Map();
	if (isSample(design)) {
		plan.forEach((e, k) => { if (design.varies(e)) column.set(e.slot, k); });
	}
	const inputs = outputs
		.filter((o) => o.source === 'P' && column.has(o.offset))
		.map((o) => ({ output: o, k: column.get(o.offset) }));
	// The grid the realisations share is the one the model asked for. A run's
	// own time axis can carry more: a corner the solver landed on -- a package
	// failure at a time, a disruptive event's occurrence -- is an output point
	// of that run, and a sampled event puts corners where each realisation's
	// dice fell. Copied as they came, the columns of two realisations would
	// disagree about which row is which time; so each is read at the
	// requested times, which every run's axis contains exactly.
	//
	// **Exactly** is the word that matters, and it is why every realisation is
	// run `onGrid`. A model asking for the solver's own points is handed only
	// the two ends, so its axis contains *none* of these times and the search
	// below falls back to the first step after each one -- a state from a later
	// time than the row it is written into, from a different later time in
	// every realisation. On a decay model with the solver's own error tuned out
	// of the way that is 2% where a grid run is 7e-8. On the grid the search
	// finds every time exactly and the fallback is only ever the extra corners.
	const rowsOf = (results) => {
		if (results.t.length === times) return null; // the grid itself
		const idx = new Int32Array(times);
		let k = 0;
		for (let j = 0; j < times; j++) {
			while (k < results.t.length && results.t[k] < grid[j]) k++;
			idx[j] = k < results.t.length ? k : results.t.length - 1;
		}
		return idx;
	};

	// Held in double while that fits a tab, and in float32 past it -- see
	// `holdPrecision`. Past `MOST_BYTES` even so, only when the reader has
	// said to go ahead (`opts.large`), and never past `MOST_BYTES_ASKED`.
	const series = wanted.length + sums.length;
	const precision = holdPrecision({ series, times, iterations });
	const size = estimate({ series, times, iterations, precision });
	if (size.bytes > (opts.large ? MOST_BYTES_ASKED : MOST_BYTES)) {
		const designed = !isSample(design);
		// The probabilistic dialog is where that is said, and for a sample alone.
		const askable = !designed && !opts.large && size.bytes <= MOST_BYTES_ASKED;
		throw new Error(`${iterations} ${designed ? 'runs' : 'realisations'} of `
			+ `${series.toLocaleString()} series over ${times} times is ${size.text}`
			+ `${precision === 'float32' ? ' even held as float32' : ''}, `
			+ (askable
				? 'which is more than every machine can give a tab. The probabilistic dialog '
					+ 'can be told to go ahead, on a machine with the memory for it; or choose '
				: 'which is more than a tab can hold. Choose ')
			+ 'fewer endpoints, or '
			+ `${design.stats.tornado ? 'fewer inputs' : design.stats.gsa ? 'a smaller design'
				: design.stats.sweep ? 'fewer values' : 'fewer realisations'}.`);
	}

	// One array per kept series, laid out realisation-major: `[i * times + j]`
	// is realisation i at time j. That is the order they are written in and the
	// order a quantile reads them in, so neither pass strides.
	// Indexed from the start of the *slice*: `[(i - from) * times + j]`.
	const Held = precision === 'float32' ? Float32Array : Float64Array;
	const sum = new Float64Array(times);
	const values = Array.from({ length: series }, () => new Held(span * times));
	const take = (i, results) => {
		const at = (i - from) * times;
		const rows = rowsOf(results);
		for (let w = 0; w < wanted.length; w++) {
			const v = results.series(outputs[wanted[w]]);
			if (!rows) {
				values[w].set(v.subarray ? v.subarray(0, times) : v.slice(0, times), at);
			} else {
				for (let j = 0; j < times; j++) values[w][at + j] = v[rows[j]];
			}
		}
		// A sum is added up in double whatever it is held in, its parts read a
		// few hundred at a time: a sub-system of thousands of series read at
		// once would be their whole length again, for a moment, in every worker.
		for (let g = 0; g < sums.length; g++) {
			const { members } = sums[g];
			sum.fill(0);
			for (let m = 0; m < members.length; m += SUM_BATCH) {
				const got = results.seriesMany(members.slice(m, m + SUM_BATCH).map((k) => outputs[k]));
				for (const v of got) {
					if (!rows) for (let j = 0; j < times; j++) sum[j] += v[j];
					else for (let j = 0; j < times; j++) sum[j] += v[rows[j]];
				}
			}
			values[wanted.length + g].set(sum, at);
		}
	};
	// A realisation that fails is counted and the run goes on: its series are
	// no numbers (`fail`), and what it said is kept to report. Which
	// realisations integrated, 1 each, so that what is read from the draws
	// rather than the matrix -- a varied parameter -- can leave out the ones
	// that failed, as every kept series does with its NaN.
	let failed = 0;
	const trouble = [];
	const ran = new Uint8Array(span).fill(1);
	const fail = (i, e) => {
		// One realisation in a thousand can land on a combination the solver
		// cannot carry -- a rate that makes the model far stiffer than any
		// single value does. That is a fact about the model worth reporting,
		// not a reason to lose the other 999.
		failed++;
		// Named by its number in the whole run, not in this slice: "the 734th
		// realisation" means something to the reader and "the 22nd of worker
		// three" does not.
		if (trouble.length < 5) trouble.push(`${design.says?.(i) ?? `realisation ${i + 1}`}: ${e?.message ?? e}`);
		ran[i - from] = 0;
		const at = (i - from) * times;
		for (const v of values) v.fill(NaN, at, at + times);
	};

	/** What the run comes to: its realisations' kept series, the draws, and what failed. */
	const finish = () => ({
		t: Float64Array.from(grid),
		outputs: [...wanted.map((k) => outputs[k]), ...sums.map((g) => g.output)],
		values,
		plan,
		samples,
		inputs,
		ran,
		iterations,
		// Which realisations these are, so a caller sharing the job out can put
		// them back in order.
		from,
		to,
		// What the kept series are held in: see `holdPrecision`.
		precision,
		stats: {
			failed,
			trouble,
			ms: Date.now() - started,
			...design.stats,
		},
	});

	return {
		project, system, design, plan, iterations, from, to, span, grid, times, apply, partOf, take, fail, finish,
		failed: () => failed,
	};
}

/**
 * Runs `iterations` realisations and keeps the series asked for: each
 * realisation solved whole, here, on the frame `sampleFrame` sets out. A
 * slice of a pool is one of these over its range; a run whose realisations
 * are each solved in parts uses the same frame (./splitdesign.js).
 *
 * @param {object|Project} input
 * @param {object} opts  as `sampleFrame` takes them (listed above `designFor`), and
 * @param {(done: number, total: number, part?: number) => void} [opts.onProgress]
 * @param {{aborted: boolean}} [opts.signal]
 */
export function runProbabilistic(input, opts = {}) {
	const frame = sampleFrame(input, opts);
	const {
		project, system, design, from, to, span, apply, partOf, take, fail,
	} = frame;
	// The first of a slice too is counted where it fails, and the next tried,
	// up to `FIRST_TRIES`, past which it is the model that will not solve
	// rather than one draw. Not so in a sweep: its last values are the
	// furthest out, and a slice of nothing but those that fail is an answer.
	const outcomes = !!design.stats.sweep;
	let early = 0;
	let first = null;
	let start = from;
	for (;; start++) {
		apply(start);
		try {
			// `onGrid`, always: see `steps` in ../sim/runner.js. A realisation
			// must be reported at the times every other realisation is
			// reported at, and the solver's own steps are different in each one.
			first = run(project, { system, signal: opts.signal, onGrid: true, onProgress: partOf(start) });
			break;
		} catch (e) {
			if (opts.signal?.aborted || (!outcomes && (start + 1 >= to || early + 1 >= FIRST_TRIES))) throw e;
			early += 1;
			fail(start, e);
			opts.onProgress?.(start - from + 1, span, 0);
			if (start + 1 >= to) return frame.finish();
		}
	}
	take(start, first);
	// Not kept while the rest run: the states of a realisation of an
	// assessment are a gigabyte, and every worker of a pool holds its own.
	first = null;
	opts.onProgress?.(start - from + 1, span, 0);

	for (let i = start + 1; i < to; i++) {
		if (opts.signal?.aborted) break;
		apply(i);
		try {
			take(i, run(project, { system, signal: opts.signal, onGrid: true, onProgress: partOf(i) }));
		} catch (e) {
			fail(i, e);
		}
		opts.onProgress?.(i - from + 1, span, 0);
	}
	return frame.finish();
}

/**
 * One series' realisations, the way a result file stores them.
 *
 * A run holds them one realisation at a time -- `values[i * times + j]` -- which
 * is the order they are produced in and the order every statistic here reads
 * them in. A result file stores the same numbers one *time* at a time, with the
 * realisations varying fastest: `out[j * iterations + i]`, a matrix of `times`
 * rows and `iterations` columns. That is what Ecolego writes and what the result
 * browser reads, and getting it the wrong way round produces a file that opens,
 * draws, and is wrong -- every "realisation" a slice across time and every
 * "time" a slice across realisations. Hence a named function with a test.
 *
 * Narrowed to float32 on the way, which is what halves a matrix that is
 * `iterations` times the size of the series it came from.
 */
export function timeMajor(values, times, iterations, out = new Float32Array(times * iterations)) {
	for (let i = 0; i < iterations; i++) {
		const from = i * times;
		for (let j = 0; j < times; j++) out[j * iterations + i] = values[from + j];
	}
	return out;
}

/**
 * The two intervals that belong to the *median*, at each time, as order
 * statistics off the sorted realisations.
 *
 * Neither has the closed form its mean-shaped twin does. A standard error is
 * `sd/√n` because the mean of a sample is a sum; the median is not, and its
 * error is `1 / (2·f(m)·√n)` -- which wants the density of the output at its
 * own median, a thing nobody has. So both are read off the sample instead:
 *
 * * `errLo`..`errHi` is the median's own 95% interval, the ranks
 *   `(n-1)/2 ∓ z√n/2`. That is the distribution-free interval for a median --
 *   the sign test inverted, with the normal approximation to the binomial --
 *   and for a large sample it is the asymptotic error above, arrived at
 *   without assuming any shape. Rounded outwards, so the coverage is at least
 *   the nominal one rather than just under it.
 * * `bodyLo`..`bodyHi` is where the realisations are: the middle 68% of them,
 *   the ranks at 0.1587 and 0.8413. For a normal sample that is the median
 *   ± one standard deviation; for a skewed one it is the honest version.
 *
 * Both come out **asymmetric** for a skewed output, and that is the point. A
 * dose whose logarithm is normal has far more room above its median than
 * below it, and the same number either side would say otherwise.
 *
 * Costs a sort of each column, as `quantiles` does, over the realisations the
 * mask keeps and the ones that are finite -- the same set every other statistic
 * about this band was taken over.
 */
export function medianSpread(values, times, iterations, z = 1.959964, mask = null) {
	const errLo = new Float64Array(times);
	const errHi = new Float64Array(times);
	const bodyLo = new Float64Array(times);
	const bodyHi = new Float64Array(times);
	const column = new Float64Array(iterations);
	for (let j = 0; j < times; j++) {
		let n = 0;
		for (let i = 0; i < iterations; i++) {
			if (mask && !mask[i]) continue;
			const v = values[i * times + j];
			if (Number.isFinite(v)) column[n++] = v;
		}
		if (!n) {
			errLo[j] = errHi[j] = bodyLo[j] = bodyHi[j] = NaN;
			continue;
		}
		const slice = column.subarray(0, n);
		slice.sort();
		const at = (k) => slice[Math.min(n - 1, Math.max(0, k))];
		const half = (z * Math.sqrt(n)) / 2;
		errLo[j] = at(Math.floor((n - 1) / 2 - half));
		errHi[j] = at(Math.ceil((n - 1) / 2 + half));
		bodyLo[j] = at(Math.round(0.158655 * (n - 1)));
		bodyHi[j] = at(Math.round(0.841345 * (n - 1)));
	}
	return { errLo, errHi, bodyLo, bodyHi };
}

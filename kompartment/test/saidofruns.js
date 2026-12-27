/**
 * What is said of a run, and what is worked out beside it: its log, its files
 * and the report are of the model as it was run and of the sample as it was
 * drawn, whatever has been edited, undone or stopped since; a realisation is
 * run again as it was drawn; and what is left out, waited for or refused is
 * said to be.
 *
 *   node test/run.js "^said of runs: "
 *
 * Most of it is in modules that run as they are. Where the page itself does
 * it, the functions that do are taken out of its script by their names and run
 * with stand-ins for what they ask of the rest (`pageOf`). With real presses it
 * is in resources/tests/site/test-chrome-kompartment-answers.py.
 */

import { readFileSync } from 'node:fs';
import * as appIn from '../src/domain/appinputs.js';
import * as apps from '../src/domain/apps.js';
import { modelChanges } from '../src/domain/changes.js';
import * as ed from '../src/domain/edit.js';
import { followBeside } from '../src/domain/mentions.js';
import { Project } from '../src/domain/project.js';
import { reportOf } from '../src/domain/report.js';
import * as runlog from '../src/domain/runlog.js';
import { sceneValues } from '../src/domain/scenevalues.js';
import { readSample, sampleEntries, sampleResult } from '../src/io/dataset.js';
import { importModelXML } from '../src/io/eco.js';
import { exportModelXML } from '../src/io/ecoexport.js';
import { plainly } from '../src/io/reportparts.js';
import { buildSystem } from '../src/sim/builder.js';
import { designFor, runProbabilistic, valueSet } from '../src/sim/probabilistic.js';
import { outputsOf, run } from '../src/sim/runner.js';
import { setupProblem } from '../src/ui/optdialog.js';
import { readNumberList, typedText } from '../src/ui/readnum.js';
import * as saving from '../src/ui/savedialog.js';
import * as tables from '../src/ui/tableviews.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`said of runs: ${name}`, fn]);
const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };
const json = (v) => JSON.stringify(v);
const same = (a, b, what) => assert(json(a) === json(b), `${what ?? 'not the same'}: ${json(a)} where ${json(b)} was expected`);

/** A model as it is once it is open. */
const model = (raw) => { const m = ed.migrateKeys({ parameters: [], compartments: [], expressions: [], ...raw }); ed.materialiseShorthand(m); return m; };
const unif = (min, max) => ({ kind: 'unif', params: { min, max } });
/** What decays by k from m0, with what is drawn of either. */
const decay = (simulation = {}, more = {}) => model({
	name: 'Decay', simulation: { start_time: 0, end_time: 10, output_points: 11, spacing: 'linear', solver: 'ndf', rtol: 1e-6, abstol: 1e-9, time_unit: 'year', ...simulation },
	parameters: [{ name: 'k', value: 0.1, pdf: unif(0.01, 1) }, { name: 'm0', value: 100, pdf: unif(10, 1000) }, { name: 'd', value: 2, pdf: unif(1, 3) }],
	compartments: [{ name: 'A', initial: 'm0', unit: 'Bq' }], transfers: [{ name: 'Out', from: 'A', to: null, rate: 'k' }],
	expressions: [{ name: 'Dose', equation: 'A * d', unit: 'Sv' }], ...more,
});

const script = (name) => readFileSync(new URL(`../src/ui/${name}.js`, import.meta.url), 'utf8');
/** What a test runs of the page's script, by the names there; the lots in `ELSEWHERE` are of another file. */
const OWN = {
	log: ['runLogFor', 'ranModel', 'ranFor', 'shownTimeUnit'],
	export: ['downloadHDF5', 'downloadRealisations', 'ranModel', 'ranFor', 'exportCaveat', 'CHANGED_SINCE', 'resultsAreStale'],
	sample: ['startProbabilistic', 'acceptProbabilistic', 'sampleApp', 'appChanges', 'openReplay', 'replayRealisation', 'drawnBy', 'asDrawn', 'currentProb', 'probIsCurrent',
		'previewKey', 'probStale', 'openTornado', 'acceptTornado', 'showTornado'],
	report: ['reportResults'],
	pivot: ['drawPivotTable', 'pivotAxes', 'PIVOT_VALUES', 'listed'],
	another: ['setModel', 'clearPendingCut'],
	search: ['optSetupNow'],
	save: ['openSave', 'whyGone', 'whyNoResults', 'notItsOwnRun', 'oneOfMany', 'resultsAreStale', 'CHANGED_SINCE', 'STOPPED', 'LEFT', 'ENGINE_GONE', 'REPLACED', 'FAILED', 'CLOSED', 'ENGINE_NAMES'],
	kept: ['acceptCategories', 'keptNow', 'askHistograms', 'acceptHistograms', 'askPoints', 'scatterXIndex', 'askSampleColumns',
		'acceptPoints', 'POINTS', 'answers', 'limitsOn', 'currentProb', 'probIsCurrent', 'previewKey'],
	waiting: ['columnAsk', 'notHere', 'column', 'pendingColumn', 'requestColumn', 'sendColumnAsk', 'resultsLive', 'ensureColumns', 'acceptColumns', 'acceptScenarioColumns', 'columnsCame', 'columnsFailed',
		'wholeTable', 'tableHere', 'whyGone'],
	sums: ['groupSums', 'sumsKey', 'requestSums', 'takeSums', 'resultsLive', 'letGoOf', 'whyGone', 'RUN_NOT_HELD'],
	warnings: ['runWarningsShown', 'followPicks', 'optNamesOf'],
	endpoints: ['openEndpoints'],
	looks: ['renderAppearance'],
	times: ['openOutputTimes', 'row', 'fmt', 'KIND_LABEL'],
};
const ELSEWHERE = { looks: script('inspector'), times: script('outputtimes') };
const PAGE = script('app');
const found = new Map();
/** One of them as it is written there. */
const written = (name, lot = null) => {
	const key = `${lot in ELSEWHERE ? lot : ''} ${name}`;
	// A value ends with its line, with what closes a bracket at the end of that, or where it does.
	const value = '(?:[^\\n]*;|[^\\n]*[{[(]\\n[\\s\\S]*?\\n[}\\])][^\\n]*;|[\\s\\S]*?;)\\n';
	const it = new RegExp(`\\n(?:export )?(?:(?:async )?function ${name}\\([\\s\\S]*?\\n\\}|(?:let|const) ${name} =${value})`);
	if (!found.has(key)) found.set(key, it.exec(ELSEWHERE[lot] ?? PAGE)?.[0] ?? '');
	return found.get(key);
};
/** Whatever of the page a test has no part in: called, read or written to, it is nothing again. */
const nothing = new Proxy(function () {}, {
	get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : nothing),
	set: () => true, apply: () => nothing, construct: () => nothing,
});
const orNothing = (given) => new Proxy(given, { get: (t, k) => (k in t ? t[k] : nothing) });
const OF_A_BROWSER = ['window', 'document', 'location', 'history', 'navigator', 'self', 'requestAnimationFrame'];

/**
 * The page as far as some of its functions go, a lot of `OWN`. `given` is what
 * they ask of the rest; what nobody gives is nothing.
 */
function pageOf(lot, { state = {}, ...given }) {
	const names = OWN[lot].filter((name) => written(name, lot));
	const own = names.map((name) => written(name, lot).replace(/^\nexport /, '\n').replace(/\bimport\(/g, 'bring('));
	const scope = { ed, appIn, apps, ...runlog, bring: (path) => import(new URL(path, new URL('../src/ui/', import.meta.url)).href), state: orNothing(state), ...given };
	const inside = new Proxy(scope, {
		has: (t, k) => typeof k === 'string' && (k in t || OF_A_BROWSER.includes(k) || !(k in globalThis)),
		get: (t, k) => (k === Symbol.unscopables ? undefined : k in t ? t[k] : nothing),
	});
	return new Function('scope', `with (scope) { return (() => {${own.join('\n')}\nreturn { ${names.join(', ')} }; })(); }`)(inside);
}

/** An element as far as a test looks at one: what is in it, and what is listening to it. */
const el = (tag, props, ...kids) => {
	const on = {};
	return { ...props, tag, kids, append: (...more) => { kids.push(...more); }, addEventListener: (type, then) => { (on[type] ??= []).push(then); }, fire: (type) => on[type].forEach((then) => then({})) };
};
const wordsOf = (node) => (node?.kids ? node.kids.map(wordsOf).join(' ') : String(node ?? ''));
/** What is in one, itself first, and the one of it that a label names. */
const within = (node) => (Array.isArray(node?.kids) ? [node, ...node.kids.flatMap(within)] : []);
const labelled = (node, label) => within(node).find((it) => it['aria-label'] === label);

test('what these tests run of the page is there by its name', () => {
	// Under another name one is nothing to them.
	same(Object.entries(OWN).flatMap(([lot, names]) => names.filter((name) => !written(name, lot))), [], 'not in its script');
});

// --- a run, and the model it was made of -------------------------------------------------

/** A run as the page holds it: what the worker sent of it, when it was, and the model it was made of as text. */
function ran(raw, more = {}) {
	const results = run(structuredClone(raw));
	const outputs = outputsOf(results.system, results.project);
	const r = {
		t: results.t, outputs, columns: results.seriesMany(outputs), stats: results.stats, stateCount: 1, rev: 1,
		timeUnit: raw.simulation.time_unit, madeAt: new Date(Date.UTC(2026, 2, 4, 5, 6, 7)), ...more,
	};
	return { raw, rev: 1, results: r, resultsModel: json(raw), selected: outputs.map((_, i) => i), scenarioRuns: new Map(), scenarioChoice: [] };
}
/** Another end, unit of time, tolerance and solver, and nothing run since. */
const edited = (state) => Object.assign(state, { rev: 2, raw: structuredClone(state.raw) }) && Object.assign(state.raw.simulation, { end_time: 20, time_unit: 'day', rtol: 0.01, solver: 'dp45' }) && state;

test('the log of a run is of the model as it was run and of when it was, whatever has been edited since', () => {
	const page = (state) => pageOf('log', { state, BUILD: 'b1', currentProb: () => null, otherScenarios: () => [] });
	const of = (state) => page(state).runLogFor();
	const state = ran(decay());
	const before = of(state);
	for (const words of ['span: 0 – 10', 'relative tolerance: 0.000001', 'time unit: year', 'solver: ndf', '2026-03-04T05:06']) assert(before.includes(words), `'${words}' is not in the log: ${before}`);
	same(of(edited(state)), before, 'the log, once the end, the unit, the tolerance and the solver are others');
	same(page(state).shownTimeUnit(), 'year', 'the unit its times are shown in');
});

test('the results as HDF5, and the realisations, have the times and the settings of the run, and it is said that the model has been changed since', async () => {
	const { resultTree } = await import('../src/io/resultfile.js');
	const about = async (state, sample) => {
		const said = [];
		let tree = null;
		const r = state.results;
		const prob = sample ? { t: r.t, outputs: r.outputs, iterations: 3 } : null;
		const page = pageOf('export', {
			state, slug: (name) => name, handoffName: (name) => name, flash: (text) => said.push(text), column: (of, i) => of.columns[i], HUGE_EXPORT: 1e9,
			exportColumns: async () => ({ r, cols: state.selected, beside: [], spec: null }), currentProb: () => prob,
			askProbMatrices: async (indices) => ({ indices, iterations: 3, matrices: indices.map(() => new Float32Array(3 * r.t.length)) }),
			// The file as it is about to be written, less what the writer makes of it.
			bring: async (path) => (path.endsWith('hdf5.js') ? { writeHDF5: (root) => { tree = root; return new Uint8Array(8); } } : { resultTree }),
			deliver: async () => ({ size: '8 B', where: '' }),
		});
		await (sample ? page.downloadRealisations() : page.downloadHDF5());
		return { attrs: tree.attrs, said: said.join(' ') };
	};
	const settings = ({ attrs }) => ['time_unit', 'start_time', 'end_time', 'solver'].map((key) => attrs[key]);
	for (const [what, sample] of [['the results', false], ['three realisations', true]]) {
		const state = ran(decay());
		const [whole, since] = [await about(state, sample), await about(edited(state), sample)];
		same(settings(whole), ['year', 0, 10, 'ndf'], `the settings in the file of ${what}`);
		same(settings(since), settings(whole), `those in the file of ${what}, once the model has others`);
		same([whole, since].map(({ said }) => /has been changed since this run was made/.test(said)), [false, true], `whether that is said of ${what}`);
	}
});

// --- a sample, and one of its runs again ---------------------------------------------------

/** The page over a run of this model: what it asks of its worker, and what each run of that has. */
function askingPage(raw) {
	const asked = [];
	const state = {
		raw, rev: 1, results: { rev: 1, outputs: [], t: [] }, runId: 0, running: false, problems: [], appSession: { values: new Map() },
		prob: null, probRunning: false, probRev: null, probPreview: null, probApp: false,
	};
	const windows = {};
	const page = pageOf('sample', {
		state, engineRaw: () => state.raw, engineFor: () => null, sampleLimits: () => null, workerLimit: () => 1, workersFor: () => 1, summedBy: () => null, modelTimeUnit: () => 'year',
		DEFAULT_SIMULATION: { iterations: 1000, seed: 1, sampling: 'latin' }, DEFAULT_SOLVER: 'ndf', tornadoEnds: () => ({ low: 0.05, high: 0.95 }),
		ensureWorker: () => ({ postMessage: (msg) => { state.running = false; asked.push({ ...msg, project: structuredClone(msg.project) }); } }),
		planFor: () => raw.parameters.map(({ name }) => ({ name })), slotName: (e) => e.name,
		// Its windows, each as it is opened: the test presses in them.
		openReplayDialog: (opts) => { windows.replay = opts; }, openTornadoSetup: (opts) => { windows.tornado = opts; }, openTornadoResult: (opts) => { windows.result = opts; },
	});
	/** Every input of run number `i` of what was asked for: as it is drawn, or as it stands in the model. */
	const values = ({ project, iterations, seed, latin, varied, tornado }, i) => {
		const m = new Project(structuredClone(project));
		const design = designFor(m, buildSystem(m), { iterations, seed, latin, varied, tornado });
		return { ...Object.fromEntries(project.parameters.map((b) => [b.name, b.value])), ...Object.fromEntries(design.names.map((name, k) => [name, valueSet(design, k, i)])) };
	};
	/** The answer to what was asked for last. */
	const answer = (more = {}) => { const { id, iterations, seed, latin } = asked.at(-1); return { id, iterations, outputs: [], quantiles: [], stats: { seed, latin, ms: 1 }, ...more }; };
	return { state, page, asked, windows, values, answer };
}
const some = { varied: ['k', 'm0'], correlations: [{ a: 'k', b: 'm0', r: 0.9 }] };
const all = { varied: null, correlations: [] };

test('a realisation is run again as the sample drew it, whatever another sample was asked for since, or taken back', () => {
	for (const [what, choice] of [['some of the inputs, two together', { iterations: 20, seed: 7, latin: false, ...some }], ['all of them', { iterations: 20, seed: 7, latin: true, ...all }]]) {
		const { state, page, asked, windows, values, answer } = askingPage(decay());
		const before = structuredClone(state.raw);
		page.startProbabilistic(choice);
		// One step back while it is drawn: what is there for the next is not what this one goes by.
		const set = state.raw;
		state.raw = structuredClone(before);
		page.acceptProbabilistic(answer(), state.runId);
		state.raw = set;
		const drawn = values(asked[0], 4);
		const again = (since) => {
			page.openReplay();
			windows.replay.onRun(4);
			same([asked.at(-1).type, asked.at(-1).index], ['replay', 4], `${what}, ${since}: what is asked for`);
			same(values(asked.at(-1), 4), drawn, `${what}, ${since}: the fifth realisation run again, against the fifth drawn`);
		};
		again('at once');
		// Another sample is asked for and stopped: the first is on the screen again.
		page.startProbabilistic({ iterations: 4000, seed: 1, latin: true, varied: ['d'], correlations: [{ a: 'k', b: 'd', r: -0.5 }] });
		state.probRunning = false;
		again('with another asked for and stopped');
		// A step back takes the settings of a sample out of the model, and leaves it on the screen.
		state.raw = before;
		again('after a step back');
	}
});

test('a realisation of an app’s own sample is run again at the controls that the sample was taken at', () => {
	const [k, d] = ['k', 'd'].map((block) => ({ kind: 'value', block }));
	const { state, page, asked, windows, values, answer } = askingPage(decay({ partial: ['k'] }, {
		app: { pages: [{ components: [{ type: 'number', target: k }, { type: 'slider', target: d, min: 0, max: 9 }] }], realisations: 30 },
	}));
	state.appSession.values = new Map([[appIn.targetKey(k), 0.5], [appIn.targetKey(d), 2.5]]);
	page.sampleApp(false);
	const changes = page.appChanges();
	state.results.preview = { from: 'app', signature: appIn.signature(changes), changes };
	page.acceptProbabilistic(answer(), state.runId);
	const drawn = values(asked[0], 4);
	assert(drawn.k === 0.5 && drawn.d === 2.5 && drawn.m0 !== 100, `the fifth is drawn as ${json(drawn)}`);
	page.openReplay();
	windows.replay.onRun(4);
	same(values(asked.at(-1), 4), drawn, 'the fifth run again');
});

test('a run of a tornado is made again with the inputs that the tornado swung, whatever a sample varies since', () => {
	const { state, page, asked, windows, values, answer } = askingPage(decay({ partial: ['m0', 'd'] }));
	page.openTornado();
	windows.tornado.onRun({ low: 0.05, high: 0.95, blocks: null, cores: null });
	const swung = asked.at(-1);
	// What a sample varies is taken back while it runs.
	delete state.raw.simulation.partial;
	page.acceptTornado(answer({ points: 5, table: {}, stats: { ms: 1, tornado: { low: 0.05, high: 0.95 } } }));
	page.startProbabilistic({ iterations: 20, seed: 7, latin: true, ...some });
	state.probRunning = false;
	page.showTornado();
	windows.result.onReplay(3, 'd at its 5th percentile');
	const msg = asked.at(-1);
	same([msg.type, msg.index, msg.tornado], ['replay', 3, { low: 0.05, high: 0.95 }], 'what is asked for');
	same(values(msg, 3), values(swung, 3), 'the run');
	same(values(swung, 3).d, 1.1, 'its input at the lower end');
	const log = runlog.runLogLines({ project: state.raw, payload: {}, replayed: { tornado: true, index: 3, iterations: 5, of: msg.of } }).join('\n');
	assert(log.includes('design point 4 of 5 of a tornado: d at its 5th percentile'), log);
});

test('what a sample is drawn by goes into its file with it, and a realisation of the one that is opened is run again by that', () => {
	const drawn = structuredClone(some);
	const { page, asked, windows, values } = askingPage(decay({ partial: ['d'], iterations: 4000, seed: 1 }));
	const m = decay({ correlations: drawn.correlations });
	const sample = runProbabilistic(new Project(m), { iterations: 20, seed: 7, varied: drawn.varied });
	const inFile = new Map(sampleEntries(sample, { stamp: 'S', drawn }).map((e) => [e.name, e.bytes]));
	const opened = sampleResult(readSample(inFile));
	same(opened.drawn, drawn, 'what the file says it is drawn by');
	page.acceptProbabilistic({ ...opened, quantiles: [] }, 1, { opened: true });
	page.openReplay();
	windows.replay.onRun(4);
	const as = Object.fromEntries(sample.plan.map((e, k) => [e.name, sample.samples[k][4]]));
	same(values(asked.at(-1), 4), { k: as.k, m0: as.m0, d: 2 }, 'the fifth of them');
	// One saved without it is taken to be the model's in that file.
	same(sampleResult(readSample(new Map(sampleEntries(sample, { stamp: 'S' }).map((e) => [e.name, e.bytes])))).drawn, undefined, 'one that does not say');
});

test('how many realisations, their seed and how they are drawn are kept with the model, as what they vary is', () => {
	const { state, page } = askingPage(decay({ iterations: 1000, seed: 1, sampling: 'latin' }));
	const kept = () => { const { iterations, seed, sampling, partial = null, correlations = null } = state.raw.simulation; return { iterations, seed, sampling, partial, correlations }; };
	page.startProbabilistic({ iterations: 60, seed: 7, latin: false, ...some });
	same(kept(), { iterations: 60, seed: 7, sampling: 'random', partial: some.varied, correlations: some.correlations }, 'what is there for the next');
	page.startProbabilistic({ iterations: 1000, seed: 1, latin: true, ...all });
	same(kept(), { iterations: 1000, seed: 1, sampling: 'latin', partial: null, correlations: null }, 'and as it was at first');
});

// --- the report ----------------------------------------------------------------------------

/** The rows of a report's tables, each table's own words before them, and the lines of its lists. */
const cellsOf = (report) => report.body.flatMap((n) => (n.k === 'table' ? [[plainly(n.say)], ...n.rows.map((row) => row.map((c) => plainly(c)))] : (n.items ?? []).map((it) => [plainly(it)])));

test('the report is of the sample whose results it has, and of as many of its realisations as its categories keep', async () => {
	const raw = decay({
		iterations: 1000, seed: 1, sampling: 'latin',
		categories: [{ label: 'High', output: 'A', stat: 'at', time: 5, op: '>', value: 400, include: false }],
	});
	const state = ran(raw);
	const r = state.results;
	const prob = { t: r.t, iterations: 60, quantiles: [0.05, 0.5, 0.95], outputs: r.outputs, screen: { kept: 38 }, stats: { seed: 7, latin: false } };
	const rowsOf = async (sample) => {
		const page = pageOf('report', {
			state, currentProb: () => sample, labelIndex: (outputs) => new Map(outputs.map((o, i) => [o.label, i])), ensureColumns: async () => {},
			bandOf: () => ({ mean: r.columns[0], q: [r.columns[0], r.columns[0], r.columns[0]] }),
		});
		const { results } = await page.reportResults(raw, r, () => {});
		return cellsOf(reportOf(raw, { results }));
	};
	const says = async (sample) => {
		const rows = await rowsOf(sample);
		const beside = (key) => rows.find(([first]) => first === key)?.[1].replace(/\s/g, ' ');
		const heading = rows.map(([first]) => /^What (.*?) came to/.exec(first)?.[1].replace(/\s/g, ' ')).find(Boolean) ?? null;
		return [beside('Realisations'), beside('Drawn by'), beside('Seed'), heading];
	};
	same(await says(prob), ['60', 'Random numbers', '7', '38 of 60 realisations'], 'of the sample on show');
	same(await says({ ...prob, screen: null, stats: { seed: 3, latin: true } }), ['60', 'A Latin hypercube', '3', '60 realisations'], 'of one with all of them kept');
	same(await says(null), ['1000', 'A Latin hypercube', '1', null], 'with none, as the next is to be drawn');
	const rows = json(await rowsOf(prob));
	assert(rows.includes('High: A: value at 5 year > 400, left out'), `the category it leaves out, with its time: ${rows}`);
	// What it varied, and what went together in it, are its own as well: the model has another set of either by now.
	Object.assign(raw.simulation, { partial: ['m0'], correlations: [{ a: 'k', b: 'd', r: 0.9 }] });
	const how = async (sample) => {
		const project = structuredClone(raw);
		const page = pageOf('report', { state, currentProb: () => sample, labelIndex: () => new Map(), ensureColumns: async () => {}, bandOf: () => null });
		const { results } = await page.reportResults(project, r, () => {});
		const report = reportOf(project, { results });
		const row = cellsOf(report).find(([first]) => first === 'Varied')?.[1] ?? null;
		return [row, report.body.filter((n) => n.k === 'items').flatMap((n) => n.items.map((it) => plainly(it))).filter((it) => / with /.test(it))];
	};
	const rest = '. Every other input is held at the model’s value';
	same(await how({ ...prob, drawn: { varied: ['k', 'd'], correlations: [{ a: 'k', b: 'm0', r: -0.5 }] } }), [`k, d${rest}`, ['k with m0 at -0.5']], 'as it was drawn');
	same(await how({ ...prob, drawn: { varied: null, correlations: null } }), [null, []], 'of one that varied all of them, each by itself');
	same(await how({ ...prob, drawn: { varied: [], correlations: null } }), ['Nothing: every input is held at the model’s value', []], 'of one that varied none');
	same(await how(null), [`m0${rest}`, ['k with d at 0.9']], 'with none, as the next is to be drawn');
	// More of them than anybody reads are counted.
	const many = Array.from({ length: 63 }, (_, i) => `k${i}`);
	assert((await how({ ...prob, drawn: { varied: many, correlations: null } }))[0].endsWith(`k59 and 3 more${rest}`), 'sixty-three of them');
});

test('the report counts the radionuclides of a model, and what else it follows apart from them', () => {
	const of = (names, decaying) => cellsOf(reportOf(model({
		name: 'Two sorts', nuclides: names, simulation: { start_time: 0, end_time: 10, output_points: 2 },
		index_lists: [{ name: 'Materials', for_contaminants: true, indices: names }, ...(decaying.length ? [{ name: 'Radionuclides', for_nuclides: true, sub_set_of: 'Materials', indices: decaying }] : [])],
		compartments: [{ name: 'Lake', index_lists: ['Materials'], initial: '1' }],
	})));
	const row = (rows, key) => rows.find(([first]) => first === key)?.[1] ?? null;
	const both = of(['Cs-137', 'Water', 'I-129', 'Clay'], ['Cs-137', 'I-129']);
	same([row(both, 'Nuclides'), row(both, 'Other materials'), row(both, 'Materials')], ['Cs-137, I-129', 'Water, Clay', null], 'two of either');
	assert(row(both, 'Cs-137') && row(both, 'Water') === null, `a half-life of each: ${json(both)}`);
	const none = of(['Water', 'Clay'], []);
	same([row(none, 'Nuclides'), row(none, 'Other materials'), row(none, 'Materials')], [null, null, 'Water, Clay'], 'nothing that decays');
	const only = of(['Cs-137', 'I-129'], ['Cs-137', 'I-129']);
	same([row(only, 'Nuclides'), row(only, 'Other materials'), row(only, 'Materials')], ['Cs-137, I-129', null, null], 'nothing else');
});

// --- the pivot of the Table ------------------------------------------------------------------

test('a pivot says which blocks are added up in a cell, and leaves a cell in two units empty', () => {
	const over = (block, unit) => ['I-129', 'Cs-137'].flatMap((n) => ['Lake', 'Sea'].map((at) => ({ block, label: `${block}[${n}, ${at}]`, dims: ['Nuclide', 'Place'], index: [n, at], unit })));
	// The first is 1, the next 2, then 4: every sum says what is in it.
	const outputs = [...over('Inflow', 'Bq/year'), ...over('Leak', 'Bq/year'), ...over('Store', 'Bq'), ...over('Bare', '')];
	const pivot = (selected, cols) => {
		let sheet = null;
		const wrap = el('div');
		pageOf('pivot', {
			state: { selected, pivot: { rows: 'Nuclide', cols, value: 'peak' } }, ...tables, el, sortOf: () => null, sheetOf: (rows) => { sheet = rows; },
		}).drawPivotTable(wrap, { outputs }, selected.map((i) => [0, 2 ** i]), [0, 1], 'year');
		return { sheet: sheet.map((row) => row.map((v) => (Number.isNaN(v) ? 'empty' : v))), says: wordsOf(wrap.kids.at(-1)) };
	};
	const both = pivot([0, 1, 2, 3, 4, 5, 6, 7], 'Place');
	same(both.sheet, [['Nuclide', 'Lake (Bq/year)', 'Sea (Bq/year)'], ['I-129', 1 + 16, 2 + 32], ['Cs-137', 4 + 64, 8 + 128]], 'two blocks in one unit');
	assert(both.says.includes('Inflow and Leak are added up first, where a cell has more than one of them'), both.says);
	assert(!both.says.includes('left empty'), both.says);
	// What there is of caesium is in Bq, beside what comes in Bq/year; and one without a unit is in no other.
	const mixed = pivot([0, 1, 2, 3, 10, 11, 12, 13], 'Place');
	same(mixed.sheet, [['Nuclide', 'Lake', 'Sea'], ['I-129', 1 + 4096, 2 + 8192], ['Cs-137', 'empty', 'empty']], 'two units');
	assert(mixed.says.includes('2 cells with Bq/year and Bq in them are left empty'), mixed.says);
	const apart = pivot([0, 1, 2, 3, 8, 9, 10, 11], 'block');
	same(apart.sheet, [['Nuclide', 'Inflow (Bq/year)', 'Store (Bq)'], ['I-129', 1 + 2, 256 + 512], ['Cs-137', 4 + 8, 1024 + 2048]], 'each block a column of its own');
	assert(apart.says.includes('Series that differ only in Place are added up first.') && !/left empty|more than one/.test(apart.says), apart.says);
});

// --- the set-up of an analysis -----------------------------------------------------------------

test('the set-up of an analysis changes no number of a run, and an Ecolego export names whatever its file has no place for', () => {
	const analyses = {
		iterations: 77, seed: 5, sampling: 'random', show_mean: true, percentiles: [0.1, 0.9], partial: ['k'], correlations: some.correlations, endpoints: ['Dose'], qa: true,
		categories: [{ label: 'High', output: 'A', stat: 'peak', op: '>', value: 5 }], tornado_low: 0.1, tornado_high: 0.9, gsa: { method: 'sobol' },
		sweep: { axes: [{ of: 'k', spacing: 'linear', from: 0.1, to: 0.5, points: 3 }] },
	};
	const solving = {
		mass_balance: true, auto_abstol: true, norm_control: true, error_norm: 'rms', matrix: 'dense', max_step: 0.5, initial_step: 1e-3, max_steps: 9999, max_order: 3, switch_times: [5], split: 'on',
	};
	const plain = decay();
	const numbers = (raw) => { const r = run(structuredClone(raw)); return json(r.seriesMany(outputsOf(r.system, r.project).filter((o) => o.block === 'Dose')).map((v) => [...v])); };
	const carried = (raw) => { const { xml, report } = exportModelXML(raw); return { back: json(importModelXML(xml).project.simulation), said: json([report.warnings, report.rewritten, report.skipped]) }; };
	const [as, there] = [numbers(plain), carried(plain).back];
	for (const [key, value] of Object.entries({ ...analyses, ...solving })) {
		const raw = decay({ [key]: value });
		same(modelChanges(plain, raw).map((c) => [c.where, c.key, c.numeric]), [['setting', key, key in solving]], 'what is said to have changed, and whether a number has');
		if (key in analyses) same(numbers(raw), as, `a run with ${key}`);
		const { back, said } = carried(raw);
		assert(back !== there || new RegExp(`\\b${key}\\b`).test(said), `${key} is not in the file, and nothing says so: ${said}`);
	}
});

// --- an app's controls, the saved times and a search ---------------------------------------------

test('a number set at one index is that number beside a factor on all of them, wherever the two stand on the page, in a run and in a sample', () => {
	const [nuclides, soils] = [['I-129', 'Cs-137', 'Tc-99'], ['Clay', 'Peat']];
	const at = nuclides.flatMap((n) => soils.map((s) => ({ Nuclides: n, Soils: s })));
	const raw = model({
		name: 'Sorption', simulation: { start_time: 0, end_time: 10, output_points: 3, spacing: 'linear' },
		index_lists: [{ name: 'Nuclides', indices: nuclides }, { name: 'Soils', indices: soils }],
		parameters: [{ name: 'Kd', index_lists: ['Nuclides', 'Soils'], value: 3 }], expressions: [{ name: 'E', equation: 'Kd * 1', index_lists: ['Nuclides', 'Soils'] }],
	});
	// One is drawn between two ends, another from a list of values; Tc-99 is not drawn.
	for (const i of at) ed.setEntryValue(raw, 'Kd', i, 'value', 3);
	for (const s of soils) {
		ed.setEntryValue(raw, 'Kd', { Nuclides: 'I-129', Soils: s }, 'pdf', unif(1, 4));
		ed.setEntryValue(raw, 'Kd', { Nuclides: 'Cs-137', Soils: s }, 'pdf', { kind: 'pg', values: [1, 4, 2] });
	}
	const controls = {
		field: [{ kind: 'value', block: 'Kd', index: { Nuclides: 'I-129', Soils: 'Clay' } }, 5],
		all: [{ kind: 'value', block: 'Kd', factor: true }, 2],
		clay: [{ kind: 'value', block: 'Kd', index: { Soils: 'Clay' }, factor: true }, 3],
	};
	const kd = (m, key) => at.map((i) => { const v = ed.effectiveValue(m.parameters[0], key, i); return key === 'value' ? Number(v) : v ? v.values ?? [v.params.min, v.params.max] : null; });
	for (const page of [['field', 'all', 'clay'], ['field', 'clay', 'all'], ['all', 'field', 'clay'], ['clay', 'field', 'all'], ['all', 'clay', 'field'], ['clay', 'all', 'field']]) {
		raw.app = { pages: [{ components: page.map((name) => ({ type: 'number', target: controls[name][0] })) }] };
		const changes = appIn.inputChanges(raw, new Map(Object.values(controls).map(([target, value]) => [appIn.targetKey(target), value])));
		same(changes.length, 3, 'the controls that say something');
		const copy = structuredClone(raw);
		appIn.applyInputs(copy, changes);
		// Two factors on one value are both of them: 3 times 2 times 3.
		same(kd(copy, 'value'), [5, 6, 18, 6, 18, 6], `the values, with ${page.join(', ')} on the page`);
		const sampled = appIn.sampleModel(raw, changes);
		same(kd(sampled, 'value'), [5, 6, 18, 6, 18, 6], `those of a sample, with ${page.join(', ')}`);
		same(kd(sampled, 'pdf'), [null, [2, 8], [6, 24, 12], [2, 8, 4], null, null], `what it draws from, with ${page.join(', ')}`);
	}
});

/** The window of the saved times over a model, as somebody reads it, presses in it and types. */
function savedTimesOf(m) {
	let [build, body] = [null, null];
	const again = () => { body = el('div'); build(body); };
	pageOf('times', { el, readNumberList, typedText, openModal: (opts) => { ({ build } = opts); again(); }, refreshModal: again }).openOutputTimes(m, {});
	return {
		says: () => wordsOf(body), press: (words) => within(body).find((it) => it.tag === 'button' && wordsOf(it) === words).fire('click'),
		type: (label, text) => { const box = labelled(body, label); box.value = text; box.fire('change'); },
	};
}

test('times that are added to a model that says how many it saves, or that it saves every step, are saved beside those', () => {
	for (const [what, simulation] of Object.entries({
		'evenly spread': { spacing: 'linear', output_points: 11, end_time: 10 }, 'spread from 0 in ratios': { spacing: 'log', output_points: 7, end_time: 1e5 },
		'spread from 2 in ratios': { spacing: 'log', output_points: 9, start_time: 2, end_time: 500 }, 'every step': { spacing: 'solver', end_time: 10 },
	})) {
		// With a list from before, which no run of it reads.
		const m = decay({ ...simulation, output_times: [{ kind: 'times', times: [7.7] }] });
		const saved = () => [...run(structuredClone(m)).t];
		const steps = simulation.spacing === 'solver';
		const said = (n) => (steps ? /every step|The solver’s own steps/ : new RegExp(`\\b${n} saved times`));
		const before = saved();
		const win = savedTimesOf(m);
		assert(said(before.length).test(win.says()), `${what}, ${before.length} times: ${win.says()}`);
		win.press('+ written out');
		win.type(`Series ${steps ? 1 : 2}: times`, '3.21 6.54');
		const now = saved();
		const less = (times, by) => times.filter((t) => !by.some((u) => Math.abs(t - u) <= 1e-12 * u));
		same(less(before, now), [], `${what}: of ${before.length} times, those that are saved no more`);
		// Ratios that begin at 0 have a first of their own beside the run's start.
		assert(less(now, [...before, 3.21, 6.54]).length <= 1, `${what}: times that nobody asked for: ${less(now, [...before, 3.21, 6.54])}`);
		same([3.21, 6.54, 7.7].map((t) => now.includes(t)), [true, true, false], `${what}: the two that are added, and the one of the old list`);
		assert(said(now.length).test(win.says()), `${what}, ${now.length} times then: ${win.says()}`);
	}
});

test('another way of choosing the saved times begins with those that were saved', () => {
	const held = (now, t) => now.some((v) => Math.abs(v - t) <= 1e-9 * Math.max(1e-300, Math.abs(t)));
	for (const [start, end] of [[0, 100], [0, 1e6], [0, 0.5], [10, 1000], [0.001, 3]]) {
		for (const spacing of ['log', 'linear']) {
			for (const to of ['series', 'both']) {
				const m = decay({ start_time: start, end_time: end, output_points: 40, spacing });
				const was = [...ed.savedTimes(m)];
				ed.setSpacing(m, to);
				const now = [...ed.savedTimes(m)];
				const what = `${spacing} to ${to}, ${start} to ${end}`;
				same(was.filter((t) => !held(now, t)), [], `${what}: saved no more`);
				// The first time of a logarithmic grid that begins at 0 comes along, and no other.
				same(now.length, was.length + (spacing === 'log' && start === 0 ? 1 : 0), `${what}: how many there are`);
				same([m.simulation.spacing, ed.outputSeries(m).length], [to, 1], what);
			}
		}
	}
});

test('a search is refused a weight that is not above zero, or that is no number', () => {
	const refused = (weight) => setupProblem({ targets: [{ output: 'Lake', when: 'end', value: 2, weight }], variables: [{ key: 'k', lower: 0.1, upper: 1 }] });
	same([1, 0.25, '3', undefined].map(refused), [null, null, null, null], 'weights that are');
	for (const weight of [0, '0', -3, '', ' ']) assert(/^The weight of Lake has to be above zero\./.test(refused(weight)), `${json(weight)}: ${refused(weight)}`);
	same(refused('abc'), '‘abc’ is not a number, at Lake.', 'a word');
});

test('another model is met with nothing that was set up or worked out for the last one', () => {
	const last = {
		raw: decay(), results: { t: [0], outputs: [] }, resultsModel: '{}', prob: { runId: 1 }, tornado: {}, gsa: {}, sweep: {}, sweepSetup: { axes: [] }, sweepVariables: [], dydp: {},
		optSetup: { targets: [{ output: 'A', value: 50 }], variables: [{ key: 'k', lower: 0.01, upper: 1 }] }, optNames: new Map([['A', 'B']]), selected: [1], scenarioChoice: ['Wet'],
		appSession: { values: new Map([['value:k[]', 0.5]]), views: new Map() }, runPreview: {}, probPreview: {}, preview: {},
		pendingCut: { names: ['A'], system: '' },
	};
	const state = { ...last };
	const cut = [];
	pageOf('another', { state, modelEditor: {}, typedText: () => null, graph: orNothing({ setPendingCut: (names) => cut.push(names) }) })
		.setModel(decay({}, { name: 'Another' }), { name: 'another.json' });
	same(state.raw.name, 'Another', 'the model');
	same(cut, [null], 'the mark on the diagram of what was cut');
	const stays = Object.keys(last).filter((key) => key !== 'raw' && !(state[key] === null || state[key]?.length === 0 || state[key]?.size === 0 || state[key]?.values?.size === 0));
	same(stays, [], 'what is there still');
});

test('the set-up of a search follows what has been renamed since, and says what it leaves out', () => {
	const said = [];
	const state = {
		optSetup: { method: 'simplex', targets: [{ output: 'A', value: 50 }, { output: 'Gone', value: 1 }], variables: [{ key: 'k', lower: 0.01, upper: 1 }, { key: 'm0', lower: 1, upper: 2 }] },
		optNames: new Map([['A', 'Lake'], ['k', 'rate']]),
	};
	const now = pageOf('search', { state, flash: (text) => said.push(text) }).optSetupNow([{ key: 'Lake' }, { key: 'Dose' }], [{ key: 'rate' }, { key: 'm0' }]);
	same([now.targets, now.variables], [[{ output: 'Lake', value: 50 }], [{ key: 'rate', lower: 0.01, upper: 1 }, { key: 'm0', lower: 1, upper: 2 }]], 'what it is of');
	same(said, ['Gone of the last set-up is no longer in the model, and is left out of it.'], 'what is said');
});

// --- what Save can write ---------------------------------------------------------------------------

test('Save says why the files of a run cannot be written: that there is none, or what became of it', () => {
	const { raw, results, selected } = ran(decay());
	const whys = (more = {}, stands = {}) => {
		let can = null;
		pageOf('save', {
			state: { raw, rev: 1, results: { ...results, replayed: null, preview: null, detached: undefined, ...more }, selected, dirty: false, ...stands },
			currentProb: () => null, sampleSaveFacts: () => null, blocksOf: () => [], dt: { collect: () => [] }, runLogFor: () => 'the log', openSaveDialog: (opts) => { can = opts.can; },
		}).openSave();
		return { can, ...Object.fromEntries(saving.KINDS.map((kind) => [kind.key, saving.refusal(kind, can)])) };
	};
	const own = whys();
	same([own.results, own.log, own.archive, own.can.noResults, own.can.changed], [null, null, null, null, null], 'a run of the model as it is');
	const none = whys({}, { results: null });
	same([none.results, none.log, none.archive], Array(3).fill('Nothing has run yet.'), 'no run');
	const gone = ['STOPPED', 'LEFT', 'ENGINE_GONE', 'REPLACED', 'FAILED', 'CLOSED'].map((why) => whys({ detached: /'(.*)'/.exec(written(why))[1], engine: 'python' }));
	for (const { results, log, archive } of gone) {
		assert(/^(The run|The worker that held the run|\w+) .*\. Run it again\.$/.test(results) && log === results && !/Nothing has run/.test(archive), json([results, log, archive]));
	}
	same(new Set(gone.map(({ results }) => results)).size, gone.length, `one sentence for each: ${gone.map(({ results }) => results).join(' ')}`);
	assert(gone[0].results === 'The worker that held the run has ended. Run it again.' && gone[0].archive === 'The worker that held the run has ended: press Run first.', json(gone[0]));
	const since = whys({}, { rev: 2, dirty: true });
	same([since.results, since.archive], [null, 'The model has changed since this run: press Run first.'], 'an edited model');
	assert(/changed since this run was made/.test(since.can.changed), since.can.changed);
	assert(/^What is on screen is one realisation of the probabilistic run/.test(whys({ replayed: { index: 3 } }).archive), 'a realisation');
	assert(/^What is on screen was run at other values than the model’s/.test(whys({ preview: {} }).archive), 'a run of an app');
});

// --- what is waited for, and what is let go -----------------------------------------------------------

/** Numbers by chance, the same ones for a seed. */
const rng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** Whoever has been told something by now has heard it. */
const heard = () => new Promise((then) => { setImmediate(then); });
/** A run whose series are in a worker, and what that has been asked for. */
function away(series, runId) {
	const asked = [];
	let waiting = null;
	const r = {
		runId, t: [0, 1], outputs: Array.from({ length: series }, (_, i) => ({ label: `S${i}`, block: `S${i}` })), columns: [], worker: { postMessage: (m) => asked.push(m) },
		// Whoever waits, on a list that is walked as they are told: one that grows under that would never end.
		get onColumns() { return waiting; },
		set onColumns(list) {
			waiting = list;
			list.push = (then) => { assert(list.length < 50, 'whoever goes on waiting is put on the list that is being walked'); return Array.prototype.push.call(list, then); };
		},
	};
	return { r, asked };
}
const columnsOf = ({ indices, id }) => ({ id, indices, columns: indices.map((i) => Float64Array.of(i, i)) });

test('whoever waits for series of a run is told when the last of its own is here, however the answers come', async () => {
	for (const [what, accept] of [['the run on show', (page, r, m) => page.acceptColumns(m)], ['a scenario beside it', (page, r, m) => page.acceptScenarioColumns({ r }, m)]]) {
		for (let seed = 1; seed <= 12; seed++) {
			const chance = rng(seed);
			const { r, asked } = away(9, 7);
			const page = pageOf('waiting', { state: { results: r, scenarioRuns: new Map([['Wet', { r }]]), stored: null } });
			const told = [];
			let waiters = 0;
			while (waiters < 6 || asked.length) {
				if (waiters < 6 && (!asked.length || chance() < 0.6)) {
					const own = Array.from({ length: 1 + Math.floor(chance() * 3) }, () => Math.floor(chance() * 9));
					waiters++;
					page.ensureColumns(r, own).then(() => told.push(own.filter((i) => !r.columns[i])), (e) => told.push(String(e)));
				} else accept(page, r, columnsOf(asked.splice(Math.floor(chance() * asked.length), 1)[0]));
				await heard();
			}
			same(told, Array(6).fill([]), `${what}, seed ${seed}: what each lacks as it is told`);
		}
	}
});

test('the whole table is copied once every series of every run in it is here, and never one of a run that is held no more', async () => {
	const [own, wet, dry] = [away(2, 7), away(2, 8), away(2, 9)];
	const all = [own.r, wet.r, dry.r];
	const said = [];
	const state = { results: own.r, scenarioRuns: new Map([['Wet', { r: wet.r }], ['Dry', { r: dry.r }]]), stored: null };
	const page = pageOf('waiting', {
		state, shownRun: () => state.results, flash: (text) => said.push(text), MOST_CELLS: 1e6, whyOf: (e) => e.message, drawTable: () => all.forEach((r) => page.column(r, 1)),
		tableSheet: { cells: 3, rows: () => all.map((r) => r.columns[1]?.[0] ?? 'empty') },
	});
	let rows = null;
	const copied = () => { rows = null; page.wholeTable('copied').then((got) => { rows = got; }); return heard(); };
	await copied();
	for (const [k, { r, asked }] of [wet, own, dry].entries()) {
		same([asked.length, rows], [1, null], `with ${k} of three here`);
		if (r === own.r) page.acceptColumns(columnsOf(asked[0])); else page.acceptScenarioColumns({ r }, columnsOf(asked[0]));
		await heard();
	}
	same(rows, [1, 1, 1], 'the rows');
	// One of them stopped before its series had come.
	dry.r.columns = [];
	dry.r.detached = 'stopped';
	await copied();
	same([rows, said], [null, ['Not copied: The worker that held the run has ended. Run it again.']], 'a run that is gone');
});

test('what is drawn of a sample is asked for again as other realisations are kept, and no answer about those before is taken', () => {
	const asked = [];
	const outputs = [{ label: 'A', block: 'A' }, { label: 'Dose', block: 'Dose' }];
	const prob = { runId: 5, rev: 1, iterations: 100, t: [0, 1], outputs, readings: new Map([['scene', {}]]), preview: null };
	const state = {
		raw: decay(), rev: 1, results: { rev: 1, t: [0, 1], outputs, preview: null }, prob, probRunning: false, selected: [0, 1], scatterX: null, tab: 'chart',
		hist: null, points: null, tablePoints: null, histBins: null, histScale: 'linear', chartOpts: { refs: false },
	};
	const page = pageOf('kept', { state, chartAtIndex: () => 1, MOST_PANELS: 12, TABLE_COLUMNS: 50, sensModal: null, ensureWorker: () => ({ postMessage: (m) => asked.push(m) }) });
	const ask = () => { asked.length = 0; page.askHistograms(); page.askPoints(); page.askSampleColumns(); return [...asked]; };
	const answer = (messages) => messages.forEach((m) => (m.type === 'prob-hist' ? page.acceptHistograms({ ...m, items: [{ index: 0, summary: 'of these' }] })
		: page.acceptPoints({ ...m, x: { index: m.x, values: [1] }, ys: m.ys.map((index) => ({ index, values: [1] })) })));
	const waits = () => ['hist', 'points', 'tablePoints'].map((slot) => state[slot]?.asking ?? null);
	const before = ask();
	same(before.map((m) => m.type), ['prob-hist', 'prob-points', 'prob-points'], 'the distribution, the scatter and the table');
	answer(before);
	same([waits(), ask().length], [[false, false, false], 0], 'once they are here');
	page.acceptCategories({ id: 5, screen: { kept: 57 }, quantiles: [], bands: [] });
	same([waits(), prob.readings, prob.screen], [[null, null, null], null, { kept: 57 }], 'as 57 are kept');
	const after = ask();
	same(after.map((m) => m.type), before.map((m) => m.type), 'what is asked for again');
	answer(before);
	same(waits(), [true, true, true], 'at an answer about all hundred');
	answer(after);
	same(waits(), [false, false, false], 'at that about the 57');
});

test('a scene of a run that is held no more says that, and not that its sums are on their way', () => {
	const { r, asked } = away(3, 7);
	const page = pageOf('sums', { state: { results: r, scenarioRuns: new Map(), stored: null } });
	const shapes = [{ id: 's1' }, { id: 's2' }];
	const shown = (picks) => {
		const { values, waiting, gone = null } = sceneValues(shapes, new Map(picks), null, 2, 'amount', (groups) => page.groupSums(r, groups));
		return { values: [...values].map(([id, v]) => [id, [...v]]), waiting, gone };
	};
	const both = [['s1', [0, 1]], ['s2', [2]]];
	same([shown(both).waiting, shown(both).gone, asked.length], [true, null, 1], 'asked for');
	page.takeSums(r, { ...asked[0], values: [[1, 5], [2, 2]] });
	const here = { values: [['s1', [1, 5]], ['s2', [2, 2]]], waiting: false, gone: null };
	same(shown(both), here, 'here');
	page.letGoOf(r, 'stopped');
	same(shown(both), here, 'what had come before the run was stopped');
	const other = shown([['s1', [1]], ['s2', [0]]]);
	same([other.waiting, asked.length], [false, 1], 'another choice of its series, then: whether it waits, and what is asked');
	assert(/no longer held: run the model again/.test(other.gone), `what it says: ${other.gone}`);
});

test('an app’s scenes and profiles, as everything in it that names one, follow an index that is renamed', () => {
	const example = () => model(JSON.parse(readFileSync(new URL('../examples/biosphere.json', import.meta.url), 'utf8')));
	const names = (app) => { const all = []; JSON.stringify(app, (key, v) => { if (typeof v === 'string') all.push(v); return v; }); return all; };
	const shown = (app) => { const all = []; JSON.stringify(app, (key, v) => { if (key === 'nuclide') all.push(v); return v; }); return all; };
	const { name: list, indices } = example().index_lists.find((l) => l.for_contaminants || l.for_nuclides);
	let met = 0;
	for (const was of indices.map((i) => i.name ?? i)) {
		const raw = example();
		const [before, start] = [names(raw.app).filter((v) => v === was).length, shown(raw.app)];
		ed.renameIndex(raw, list, was, 'Xx-1');
		met += start.filter((v) => v === was).length;
		same([names(raw.app).filter((v) => v === was).length, names(raw.app).filter((v) => v === 'Xx-1').length], [0, before], `${was}: named by its old name, and by its new one`);
		same(shown(raw.app), start.map((v) => (v === was ? 'Xx-1' : v)), `what the scenes and profiles start on, with ${was} renamed`);
	}
	assert(met > 0, 'none of them starts on one');
});

test('what a run warned about is said of the block by the name it has, and of none that is gone', () => {
	const raw = decay({}, { systems: ['Bio'] });
	const state = {
		raw, runWarnings: [{ block: 'A', message: 'coarse at depth' }, { block: 'Dose', message: 'no number' }],
		warnNames: new Map(), leftOut: new Set(), search: {}, prevLabels: null, optSetup: null,
	};
	const page = pageOf('warnings', { state, followBeside });
	const says = () => page.runWarningsShown().map((w) => [w.block, w.message]);
	page.followPicks();
	same(says(), [['A', 'coarse at depth'], ['Dose', 'no number']], 'after the run');
	ed.renameBlock(raw, 'A', 'Rock');
	ed.renameBlock(raw, 'Rock', 'Granite');
	same(says(), [['Granite', 'coarse at depth'], ['Dose', 'no number']], 'renamed twice');
	ed.deleteBlock(raw, 'Dose');
	same(says(), [['Granite', 'coarse at depth']], 'the other deleted');
	state.leftOut.add('Granite');
	same(says(), [], 'and this one switched off');
});

test('Endpoints… tells a model that has nothing to choose from yet from one that does not build', async () => {
	const says = async (outputs) => {
		const [said, offered] = [[], []];
		await pageOf('endpoints', {
			state: { raw: decay(), results: null, selected: [] }, whileOpen: () => () => true, outputsNow: () => outputs, flash: (text) => said.push(text),
			bring: async () => ({ openEndpointPicker: (opts) => offered.push(...opts.outputs.map((o) => o.block)) }),
		}).openEndpoints();
		return [said.join(' '), offered];
	};
	const [broken] = await says(null);
	assert(/will not build/.test(broken), broken);
	for (const nothingYet of [[], [{ block: 'k', kind: 'parameter' }]]) {
		const [empty] = await says(nothingYet);
		assert(/^There is nothing to choose from yet/.test(empty) && !/build/.test(empty), empty);
	}
	same(await says([{ block: 'k', kind: 'parameter' }, { block: 'A', kind: 'compartment' }]), ['', ['A']], 'a model with something in it');
});

test('what is set of how a block looks is set of that block, and not of one by its name at the top', () => {
	const raw = model({
		name: 'Two soils', systems: ['Bio'], compartments: [{ name: 'Soil', color: '#112233' }, { name: 'Soil', system: 'Bio' }],
		layout: { Soil: { x: 0, y: 0, w: 200, h: 90 }, 'Bio.Soil': { x: 0, y: 0, w: 220, h: 110 } },
	});
	const [top, own] = raw.compartments;
	const looks = (block, key) => [block.color ?? null, block.shape ?? null, raw.layout[key].w ?? null, raw.layout[key].h ?? null];
	const at = looks(top, 'Soil');
	const settings = () => pageOf('looks', { el, qualifiedName: (b) => (b.system ? `${b.system}.${b.name}` : b.name), typedNumber: Number, throttled: (fn) => fn }).renderAppearance(raw, own, 'compartment', {});
	const steps = [
		['Colour', 'change', '#445566', ['#445566', null, 220, 110]], ['Shape', 'change', 'ellipse', ['#445566', 'ellipse', 220, 110]], ['Width', 'change', '300', ['#445566', 'ellipse', 300, 110]],
		['Height', 'change', '130', ['#445566', 'ellipse', 300, 130]],
		['Use the default size', 'click', null, ['#445566', 'ellipse', null, null]],
		['Use the default colour', 'click', null, [null, 'ellipse', null, null]],
	];
	for (const [label, type, value, then] of steps) {
		const control = labelled(settings(), label);
		if (value !== null) control.value = value;
		control.fire(type);
		same([looks(own, 'Bio.Soil'), looks(top, 'Soil')], [then, at], `after ${label}: the block, and the one at the top`);
	}
});

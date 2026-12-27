/**
 * A scene coloured by the spread: each shape by a statistic of what it holds
 * in each realisation of the app's sample -- the mean, a percentile, or the
 * chance of being over a limit (`SCENE_CURVES` in ../src/domain/apps.js).
 * The statistics (../src/sim/spread.js), worked out where the sample is held
 * and checked against every realisation's own numbers
 * (../src/worker/sim-worker.js), the page's reading of them (../src/ui/app.js),
 * and the view that draws them and says them (../src/ui/sceneview.js).
 *
 * What is drawn on a page -- the spread run, the part coloured by it, the
 * pointer's words -- is checked in a browser:
 * resources/tests/site/test-chrome-kompartment-scene-pictures.py.
 *
 *   node test/run.js "scene spread:"      the part the suite runs
 */

import { readFileSync } from 'node:fs';
import * as apps from '../src/domain/apps.js';
import * as ai from '../src/domain/appinputs.js';
import * as sg from '../src/domain/scenegeom.js';
import * as sc from '../src/domain/scenes.js';
import * as sp from '../src/sim/spread.js';
import * as H from '../src/ui/holdings.js';
import { washOf } from '../src/ui/scenepaint.js';
import { SceneView, pictureLabel, chanceText } from '../src/ui/sceneview.js';
import { SvgCanvas } from '../src/ui/svgcanvas.js';
import { appTopic, APP_TOPICS } from '../src/ui/appinfo.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`scene spread: ${name}`, fn]);

/** The suite's worker, held where the sample is: see `simWorker` in ./run.js. */
let worker = null;

/** The tests, with the worker the suite runs them against. */
export function withWorker(simWorker) {
	worker = simWorker;
	return TESTS;
}

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** One of a function's body in a source file, up to the brace that closes it at its own depth. */
function bodyOf(text, head) {
	const at = text.indexOf(head);
	assert(at >= 0, `no ${head}`);
	const open = text.indexOf('{', at + head.length - 1);
	let depth = 0;
	for (let i = open; i < text.length; i++) {
		if (text[i] === '{') depth++;
		else if (text[i] === '}' && --depth === 0) return text.slice(at, i + 1);
	}
	throw new Error(`${head} never closes`);
}

/** A sample's statistic as anyone would work it out by hand: the realisations that ran, sorted, the one at its place. */
function byHand(sums, which, { q = 0.5, limit = 0, keep = null } = {}) {
	const ran = sums.filter((v, i) => Number.isFinite(v) && (!keep || keep[i]));
	if (!ran.length) return NaN;
	if (which === 'mean') {
		let s = 0;
		for (const v of ran) s += v;
		return s / ran.length;
	}
	if (which === 'over') return ran.filter((v) => v > limit).length / ran.length;
	const sorted = [...ran].sort((a, b) => a - b);
	return sorted[Math.round(q * (sorted.length - 1))];
}

/** A stream of numbers the same each run: no test here hangs on chance. */
function stream(seed) {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		return s / 2 ** 32;
	};
}

// --- the statistics -------------------------------------------------------------------

test('a shape is its own sum in each realisation first and a statistic after: by hand, number for number', () => {
	const n = 37;
	const times = 5;
	const next = stream(11);
	// Three series a realisation-major sample, a decade or more apart; two realisations failed, and are NaN in every one.
	const series = [0, 1, 2].map((s) => Float64Array.from({ length: n * times }, () => 10 ** (4 * next() - s)));
	for (const v of series) for (let j = 0; j < times; j++) { v[4 * times + j] = NaN; v[20 * times + j] = NaN; }
	const keep = Uint8Array.from({ length: n }, (_, i) => (i % 3 ? 1 : 0));
	// The shape adds the first and the last up, over a volume of seven.
	const sum = new Float64Array(n * times);
	sp.addSeries(sum, series[0], n, times);
	sp.addSeries(sum, series[2], n, times);
	sp.overVolume(sum, 7);
	for (const mask of [null, keep]) {
		for (const [which, opts] of [['mean', {}], ['q', { q: 0.05 }], ['q', { q: 0.5 }], ['q', { q: 0.95 }], ['q', {}], ['over', { limit: 300 }]]) {
			const got = sp.sampleStatistic(sum, times, n, { which, ...opts }, mask);
			assert(got instanceof Float64Array && got.length === times);
			for (let j = 0; j < times; j++) {
				const sums = Array.from({ length: n }, (_, i) => (series[0][i * times + j] + series[2][i * times + j]) / 7);
				const want = byHand(sums, which, { ...opts, keep: mask });
				// Not near: the same numbers added in the same order, and the same one picked.
				assert(Object.is(got[j], want), `${which} ${json(opts)} at ${j}${mask ? ', screened' : ''}: ${got[j]} against ${want}`);
			}
		}
	}
	// The median of a shape is not its series' medians added up, which no realisation held.
	const a = Float64Array.from([1, 0, 0]);
	const b = Float64Array.from([0, 1, 0]);
	const both = sp.addSeries(sp.addSeries(new Float64Array(3), a, 3, 1), b, 3, 1);
	const median = (v) => sp.sampleStatistic(v, 1, 3, { which: 'q', q: 0.5 })[0];
	assert(median(both) === 1 && median(a) + median(b) === 0, `${median(both)} against ${median(a) + median(b)}`);
});

test('the chance of being over a limit counts the realisations above it, not at it, of those that ran; a varied parameter counts at every time', () => {
	const v = Float64Array.from([1, 2, 3, 3, NaN, 5]);
	// Of the five that ran, one is over three: the two at it are not.
	assert(json([...sp.chanceOver(v, 1, 6, 3)]) === json([1 / 5]), json([...sp.chanceOver(v, 1, 6, 3)]));
	assert(sp.chanceOver(v, 1, 6, 0)[0] === 1 && sp.chanceOver(v, 1, 6, 5)[0] === 0);
	// Screened: of the realisations kept only.
	assert(sp.chanceOver(v, 1, 6, 2, Uint8Array.from([1, 1, 0, 0, 1, 1]))[0] === 1 / 3);
	// None that ran: no chance at all, rather than none.
	assert(Number.isNaN(sp.chanceOver(Float64Array.from([NaN, NaN]), 1, 2, 0)[0]));
	assert(Number.isNaN(sp.sampleStatistic(Float64Array.from([NaN, NaN]), 1, 2, { which: 'mean' })[0])
		&& Number.isNaN(sp.sampleStatistic(Float64Array.from([NaN, NaN]), 1, 2, { which: 'q', q: 0.5 })[0]));
	// A parameter is one number a realisation: added in at each of the times.
	const sum = sp.addSeries(new Float64Array(6), Float64Array.from([1, 2, 3, 4, 5, 6]), 2, 3);
	sp.addSeries(sum, Float64Array.from([10, 20]), 2, 3, 1);
	assert(json([...sum]) === '[11,12,13,24,25,26]', json([...sum]));
	// Over a volume by division, as a run's shape is, and nothing for an amount.
	const third = sp.overVolume(Float64Array.from([1, 2]), 3);
	assert(third[0] === 1 / 3 && third[1] === 2 / 3);
	assert(json([...sp.overVolume(Float64Array.from([1, 2]), null)]) === '[1,2]');
	// A percentile asked as none is the median, and a limit is a number.
	const s = Float64Array.from([5, 1, 3]);
	assert(sp.sampleStatistic(s, 1, 3, { which: 'q', q: null })[0] === 3 && sp.sampleStatistic(s, 1, 3, { which: 'over', limit: '2' })[0] === 2 / 3);
	assert(sp.SPREAD_MOST === 2e8 && sp.SPREAD_BATCH === 8);
});

// --- where the sample is held -----------------------------------------------------------

test('the worker reads the spread on the shapes off every realisation it holds, over the realisations the categories keep, and refuses what it cannot', async () => {
	const pdf = (params) => ({ kind: 'unif', params, values: null, trmin: null, trmax: null, inorder: true, pos: 0 });
	const model = {
		name: 'spread',
		simulation: {
			start_time: 0, end_time: 40, output_points: 5, spacing: 'linear',
			solver: 'ndf', rtol: 1e-9, abstol: 1e-13, time_unit: 'year',
		},
		parameters: [
			{ name: 'k', unit: '1/year', value: 0.05, index_lists: [], pdf: pdf({ min: 0.01, max: 0.2 }) },
			{ name: 'a0', value: 2, index_lists: [], pdf: pdf({ min: 1, max: 3 }) },
		],
		compartments: [
			{ name: 'A', initial: 'a0', index_lists: [] },
			{ name: 'B', initial: '0', index_lists: [] },
		],
		transfers: [
			{ name: 'a2b', from: 'A', to: 'B', rate: 'k' },
			{ name: 'out', from: 'B', to: null, rate: '0.03' },
		],
	};
	const n = 101;
	const harness = await worker();
	const id = 93;
	const got = await harness.alone(async (ask) => {
		const ran = await ask({ type: 'probabilistic', id, project: structuredClone(model), iterations: n, seed: 7, blocks: ['A', 'B'] });
		const done = ran.find((m) => m.type === 'probabilistic-done');
		if (!done) return { ran };
		const outs = done.payload.outputs;
		const at = (name) => outs.findIndex((o) => o.block === name);
		const [kA, kB, kK] = [at('A'), at('B'), at('k')];
		const times = done.payload.t.length;
		const first = async (msg) => (await ask(msg))[0];
		// Every realisation's own numbers, time by time.
		const points = [];
		for (let j = 0; j < times; j++) points.push(await first({ type: 'prob-points', id, x: kA, ys: [kB, kK], at: j }));
		const shapes = [
			{ id: 'both', ks: [kA, kB], volume: null },
			{ id: 'b', ks: [kB], volume: 4 },
			{ id: 'k', ks: [kK], volume: null },
			// More series than are read at once: A and B five times each, in turns.
			{ id: 'many', ks: Array.from({ length: 2 * 5 }, (_, i) => (i % 2 ? kB : kA)), volume: null },
		];
		const spread = (key, more) => first({ type: 'scene-spread', id, key, shapes, ...more });
		const answers = {
			p95: await spread('p95', { which: 'q', q: 0.95 }),
			mean: await spread('mean', { which: 'mean' }),
			over: await spread('over', { which: 'over', limit: 1.5 }),
		};
		// The realisations that began with less than two in A screened out:
		// what each began with read first, while every realisation is kept.
		const a0 = await first({ type: 'prob-points', id, x: at('a0'), ys: [], at: 0 });
		const cats = await first({ type: 'prob-categories', id, categories: [{
			label: 'small', output: outs[at('a0')].label, stat: 'max', op: '<', value: 2, include: false,
		}] });
		answers.screened = await spread('screened', { which: 'mean' });
		// A series the run has not got is no part of a shape; a shape of nothing else is not answered.
		answers.odd = await spread('odd', {
			which: 'mean', shapes: [{ id: 'odd', ks: [kA, outs.length + 5], volume: null }, { id: 'none', ks: [outs.length + 7], volume: null }],
		});
		// Another sample's id; and more than it reads.
		answers.other = await ask({ type: 'scene-spread', id: id + 1, key: 'other', shapes, which: 'mean' });
		answers.most = await first({ type: 'scene-spread', id, key: 'most', which: 'mean',
			shapes: [{ id: 'many', ks: new Array(Math.ceil(sp.SPREAD_MOST / (n * times)) + 1).fill(kA), volume: null }] });
		return { done, times, points, answers, cats, a0, kA };
	});
	assert(got.done, json(got.ran?.filter((m) => m.type === 'error')));
	const { times, points, answers } = got;
	const col = (j, which) => (which === 'A' ? points[j].x.values : points[j].ys[which === 'B' ? 0 : 1].values);
	assert(points.every((p) => p.x.values.length === n), 'a column is not every realisation');
	// The parameter is the same at every time: one draw a realisation.
	assert(col(0, 'k').every((v, i) => v === col(times - 1, 'k')[i]) && new Set(col(0, 'k')).size === n);
	const curveOf = (answer, shape) => {
		assert(answer?.type === 'scene-spread' && answer.ok === true && answer.key, json(answer));
		const found = answer.spread.values.find(([s]) => s === shape);
		assert(found && found[1] instanceof Float64Array && found[1].length === times, `${shape}: ${json(answer.spread.values)}`);
		return found[1];
	};
	for (let j = 0; j < times; j++) {
		const both = Array.from({ length: n }, (_, i) => col(j, 'A')[i] + col(j, 'B')[i]);
		const b = Array.from({ length: n }, (_, i) => col(j, 'B')[i] / 4);
		const k = [...col(j, 'k')];
		const many = Array.from({ length: n }, (_, i) => {
			let sum = 0;
			for (let m = 0; m < 10; m++) sum += m % 2 ? col(j, 'B')[i] : col(j, 'A')[i];
			return sum;
		});
		assert(sp.SPREAD_BATCH < 10, 'the shape of many series is read in one go, and tests nothing of the batches');
		for (const [answer, which, opts] of [[answers.p95, 'q', { q: 0.95 }], [answers.mean, 'mean', {}], [answers.over, 'over', { limit: 1.5 }]]) {
			for (const [shape, sums] of [['both', both], ['b', b], ['k', k], ['many', many]]) {
				const v = curveOf(answer, shape)[j];
				const want = byHand(sums, which, opts);
				assert(Object.is(v, want), `${shape}, ${which} at ${j}: ${v} against ${want}`);
			}
		}
	}
	// Answered under the key it was asked by: the page files a reading by it.
	assert(answers.p95.key === 'p95' && answers.mean.key === 'mean' && answers.over.key === 'over');
	// Screened: of the realisations the categories keep, as the bands are.
	assert(got.a0.x.values.length === n, 'the draws are of some realisations only');
	const keep = Array.from({ length: n }, (_, i) => (got.a0.x.values[i] < 2 ? 0 : 1));
	assert(got.cats.screen?.kept === keep.filter(Boolean).length && keep.some((x) => !x), json(got.cats.screen));
	for (let j = 0; j < times; j++) {
		const both = Array.from({ length: n }, (_, i) => col(j, 'A')[i] + col(j, 'B')[i]);
		assert(Object.is(curveOf(answers.screened, 'both')[j], byHand(both, 'mean', { keep })), `screened at ${j}`);
	}
	// Asked after the screening, of the realisations it keeps.
	for (let j = 0; j < times; j++) assert(Object.is(curveOf(answers.odd, 'odd')[j], byHand([...col(j, 'A')], 'mean', { keep })), `odd at ${j}`);
	assert(answers.odd.spread.values.length === 1, json(answers.odd.spread.values.map(([shape]) => shape)));
	// A sample not held is said to be gone, under the key; too much is refused and said why.
	const other = answers.other.find((m) => m.key === 'other');
	assert(other && other.ok === false && other.message === 'The realisations are no longer held: sample the spread again.', json(answers.other));
	assert(answers.most.ok === false && /more than 200,000,000: choose one nuclide rather than all of them, or sample fewer realisations\.$/.test(answers.most.message),
		json(answers.most));
});

test('the worker sums a shape a few series at a time and hands its curves over, and the page lets the answer through to the sample it was asked of', () => {
	const w = src('../src/worker/sim-worker.js');
	const branch = bodyOf(w, "if (msg.type === 'scene-spread') {");
	assert(/await inTurn\(async \(\) => \{/.test(branch), 'not answered in turn');
	assert(/for \(let at = 0; at < shape\.ks\.length; at \+= SPREAD_BATCH\) \{\s+const batch = shape\.ks\.slice\(at, at \+ SPREAD_BATCH\);\s+const got = await held\.sample\.series\(batch\);/.test(branch),
		'a shape is read whole');
	assert(/got\.forEach\(\(v, j\) => addSeries\(sum, v, n, times, strideOf\(result, batch\[j\]\)\)\);/.test(branch), 'a parameter is read as a curve');
	assert(/overVolume\(sum, shape\.volume \?\? null\);\s+values\.push\(\[shape\.id, sampleStatistic\(sum, times, n, msg, mask\)\]\);/.test(branch),
		'not over the realisations kept');
	assert(/values\.map\(\(\[, v\]\) => v\.buffer\)\);/.test(branch), 'the curves are copied across');
	// After every wait the sample is the one it was.
	assert(/const got = await held\.sample\.series\(batch\);\s+if \(lastProb !== held\) \{\s+refuse\(gone\);\s+return;\s+\}/.test(branch));
	assert(/if \(e\?\.gone && lastProb === held\) lastProb = null;\s+refuse\(e\?\.gone \? gone : \(e\?\.message \?\? String\(e\)\)\);/.test(branch));

	const app = src('../src/ui/app.js');
	assert(/'sample-entries', 'scene-spread',\s+\]\);/.test(app), 'the answer is dropped once anything has run since');
	assert(/if \(m\.type === 'scene-spread'\) \{ acceptReading\(m, state\.prob\); return; \}/.test(app), 'filed under the run, not the sample');
	assert(/'scene-spread': \{\s+work: null,\s+field: 'spread',\s+also: null,\s+failed: 'The spread on the shapes could not be worked out\.',\s+gone: 'The realisations are no longer held: sample the spread again\.',\s+\},/.test(app));
	const ask = bodyOf(app, 'function askReading(');
	assert(/if \(r\.local && READINGS\[kind\]\.work\) \{/.test(ask), 'a sample is read where it is not');
	assert(/entry\.settle\(\);\s+if \(r === state\.results \|\| r === state\.prob\) renderAppResults\(\);/.test(bodyOf(app, 'function acceptReading(')),
		'the part is not drawn again when its spread comes');
	const view = bodyOf(app, 'function appSampleView(');
	// Running, a sample of other controls than those on show is not ready, and a part says so rather than drawing it.
	assert(/const ready = !live \|\| previewKey\(p\.preview\) === previewKey\(appPreviewNow\(\)\);/.test(view) && /return \{\s+ready,/.test(view),
		'a sample of other controls is drawn');
	// And what the sample keeps, for a shape standing for a sub-system, which it keeps as sums (`sampleKs`).
	assert(/kOf: \(label\) => byLabel\.get\(label\),\s+(?:\/\/[^\n]*\n\s+)*outputs: p\.outputs \?\? \[\],\s+scene: \(question, user\) => readingOf\(p, 'scene-spread', question, user\),/.test(view));
	// New categories: what was read of the realisations kept before goes.
	assert(/prob\.bands = m\.bands;\s+(?:\/\/[^\n]*\n\s+)*prob\.readings = null;/.test(bodyOf(app, 'function acceptCategories(')), 'what was read of the realisations kept before stays');
});

// --- the view --------------------------------------------------------------------------

/** The colours a picture is painted in, as a page would give them. */
function colours() {
	return {
		surface: '#ffffff', sunken: '#eeeeee', text: '#000000', muted: '#555555', faint: '#888888', line: '#999999', grid: '#e5e5e5',
		select: '#2a78d6', danger: '#b3261e', shapes: Object.fromEntries(sc.SCENE_COLOURS.map((c) => [c, '#336699'])),
		ramp: H.rampOf(H.RAMP_STOPS), when: H.rampOf(H.WHEN_STOPS), diff: H.rampOf(H.DIFF_STOPS), font: 'sans-serif',
	};
}

/** What the page's worker answers of each shape, by the statistic: far from the run's own numbers, to be told apart. */
const ANSWERS = {
	q: { vault: [8, 6, 4, 2], rock: [1, 3, 9, 5], soil: [0, 0, 0, 0] },
	mean: { vault: [7, 5, 3, 1], rock: [2, 2, 2, 2], soil: [0, 0, 0, 0] },
	over: { vault: [1, 0.5, 0.25, 0], rock: [0, 0.1, 0.9, 0.3], soil: [0, 0, 0, 0] },
};

/**
 * The app's sample as the page hands a part it (`appSampleView` in
 * ../src/ui/app.js): the series it keeps by label, at places of its own, and
 * a reading of the spread on the shapes answered at once -- or as `entry`
 * says. What it is asked is kept, for the test.
 */
function sampleOf({ kept = ['Vault [A]', 'Rock [A]', 'Soil [A]'], ready = true, entry = null } = {}) {
	const byLabel = new Map(kept.map((label, k) => [label, 10 + k]));
	const asked = [];
	return {
		asked, ready, iterations: 200, t: Float64Array.from([0, 10, 100, 1000]),
		kOf: (label) => byLabel.get(label),
		onto: (v) => v,
		scene: (question, user) => {
			asked.push({ question, user });
			if (entry) return entry;
			const table = ANSWERS[question.which];
			return {
				data: { values: question.shapes.map((s) => [s.id, Float64Array.from(table[s.id])]) }, error: null, pending: false,
			};
		},
	};
}

/**
 * The view of a scene, as a page has it once shown a run and a sample --
 * without the page: three shapes in a row and a road that shows nothing, as
 * ./scenepictures.js draws them, coloured by `curve`.
 */
function site(curve, more = {}) {
	const t = Float64Array.from([0, 10, 100, 1000]);
	const outputs = [];
	const columns = [];
	const add = (block, values) => {
		outputs.push({ block, nuclide: 'A', dims: ['N'], index: ['A'], unit: 'Bq', label: `${block} [A]` });
		columns.push(Float64Array.from(values));
	};
	add('Vault', [1000, 500, 100, 1]);
	add('Rock', [0, 40, 400, 20]);
	add('Soil', [0, 0, 0, 0]);
	const shapes = [
		{ id: 'vault', name: 'Vault', form: 'box', at: [0, 0, 0], size: [30, 20, 5], series: [{ block: 'Vault' }] },
		{ id: 'rock', name: 'Rock', form: 'box', at: [40, 0, 0], size: [30, 20, 5], series: [{ block: 'Rock' }] },
		{ id: 'soil', name: 'Soil', form: 'box', at: [80, 0, 0], size: [30, 20, 5], series: [{ block: 'Soil' }] },
		{ id: 'road', name: 'Road', form: 'box', at: [40, 30, 0], size: [110, 6, 1] },
	];
	const cfg = {
		shapes, view: 'plan', cut: null, per: 'amount', scale: 'log6', nuclide: null, at: 100, labels: true, key: true, arrows: 'none',
		shows: 'time', times: [], curve, limit: null, sample: sampleOf(), user: 'c9',
		results: { t, outputs, column: (i) => columns[i] }, timeUnit: 'year', name: 'Site', clock: null, ...more,
	};
	const view = Object.create(SceneView.prototype);
	Object.assign(view, {
		state: {}, cfg, items: sg.pictureOf(shapes, cfg.view, cfg.cut), frame: sg.frameOf(shapes, cfg.view),
		values: null, times: 0, playing: false, timer: 0, hover: null, frameK: null, saving: '', told: '',
		flows: null, shown: null, routes: [], arrowScale: H.scaleFor(0), arrowPlaces: null, arrowsFor: '', drawnArrows: [], hidden: 0, hoverArrow: null,
		mode: 'time', peaks: null, whenScale: H.timeScaleFor(null), steps: [], panels: [], hoverK: null,
		places: null, placedFor: '', colours: colours(), readout: { textContent: '' },
		wordsOf: (shape) => ({ name: pictureLabel(shape), valued: !!shape.series?.length }),
	});
	view.read();
	return view;
}

const said = (view) => {
	view.say();
	return view.readout.textContent;
};
const pointed = (view, id) => view.shapeText(view.cfg.shapes.find((s) => s.id === id));

test('a picture of a percentile or the mean asks the sample once for each shape, by the sample’s own places, and draws what comes back on the run’s times', () => {
	const view = site('p95');
	const { asked } = view.cfg.sample;
	assert(asked.length === 1 && asked[0].user === 'c9', json(asked));
	// By label, at the sample's places; the road that shows nothing is not asked of.
	assert(json(asked[0].question) === json({
		shapes: [{ id: 'vault', ks: [10], volume: null }, { id: 'rock', ks: [11], volume: null }, { id: 'soil', ks: [12], volume: null }],
		which: 'q', q: 0.95,
	}), json(asked[0].question));
	// Drawn by what came back, not by the run: the vault holds 100 at the time on show in the run.
	assert(view.k === 2 && view.numberOf('vault') === 4 && view.numberOf('rock') === 9 && view.numberOf('soil') === 0 && view.numberOf('road') === undefined);
	// Brought onto the run's times by the sample's own reading of them: a sample on other times is read across.
	const shifted = sampleOf();
	shifted.onto = (v) => Float64Array.from(v, (x, j) => (j ? v[j - 1] : x));
	const across = site('p95', { sample: shifted });
	assert(across.numberOf('vault') === 6 && across.numberOf('rock') === 3 && across.scale.top === 9, json([across.numberOf('vault'), across.numberOf('rock')]));
	// On a scale up to the most the statistic comes to, as a run's is up to the most it does.
	assert(view.scale.top === 9 && view.scale.log && view.scale.decades === 6);
	assert(json(site('mean').cfg.sample.asked[0].question) === json({
		shapes: [{ id: 'vault', ks: [10], volume: null }, { id: 'rock', ks: [11], volume: null }, { id: 'soil', ks: [12], volume: null }],
		which: 'mean',
	}));
	// Over a shape's volume for a picture of concentrations, which the shape is as drawn.
	const per = site('p50', { per: 'volume' });
	assert(json(per.cfg.sample.asked[0].question.shapes.map((s) => s.volume)) === json([3000, 3000, 3000])
		&& per.cfg.sample.asked[0].question.q === 0.5);
	// Of the run: nothing is asked of a sample, and the run's numbers are drawn.
	const run = site('run');
	assert(run.cfg.sample.asked.length === 0 && run.numberOf('vault') === 100 && run.spread === null);
});

test('a picture of the spread says what it is of: its key, its caption, the strip, and a shape pointed at', () => {
	const view = site('p50');
	assert(json(view.keyOf()) === json({ scale: view.scale, title: 'Median · A · Bq' }), json(view.keyOf()));
	assert(view.caption() === 'Site · Plan · 100 year · median of 200 realisations · A', view.caption());
	assert(said(view) === 'Median of 200 realisations.', said(view));
	assert(pointed(view, 'vault') === 'Vault: median 4 Bq', pointed(view, 'vault'));
	assert(site('mean').keyOf().title === 'Mean · A · Bq' && site('p5').keyOf().title === '5th percentile · A · Bq');
	assert(said(site('p75')) === '75th percentile of 200 realisations.');
	assert(site('p95').keyOf().title === '95th percentile · A · Bq' && site('p25').keyOf().title === '25th percentile · A · Bq'
		&& said(site('p95')) === '95th percentile of 200 realisations.', site('p95').keyOf().title);
	// At its peak: the most the statistic comes to, and when.
	const peak = site('p50', { shows: 'peak' });
	assert(peak.keyOf().title === 'Peak of the median · A · Bq' && peak.numberOf('vault') === 8 && peak.numberOf('rock') === 9);
	assert(pointed(peak, 'rock') === 'Rock: median at most 9 Bq, at 100 year', pointed(peak, 'rock'));
	assert(peak.caption() === 'Site · Plan · peak over the run · median of 200 realisations · A', peak.caption());
	// When it peaks: on the ramp of times, as a run's peaks are.
	const when = site('p50', { shows: 'peak_time' });
	assert(when.numberOf('vault') === 0 && when.numberOf('rock') === 100 && Number.isNaN(when.numberOf('soil')));
	assert(when.keyOf().title === 'Time of the peak · year');
	// Side by side: each picture at its time, the time said with it.
	const strip = site('p50', { shows: 'times', times: [10, 1000] });
	strip.hoverK = 3;
	assert(pointed(strip, 'rock') === 'Rock at 1000 year: median 5 Bq', pointed(strip, 'rock'));
});

test('a picture of the chance of being over a limit is on a scale from nothing to certain, in percent, with its limit in the colours’ unit', () => {
	const view = site('over', { limit: 10 });
	assert(json(view.cfg.sample.asked[0].question) === json({
		shapes: [{ id: 'vault', ks: [10], volume: null }, { id: 'rock', ks: [11], volume: null }, { id: 'soil', ks: [12], volume: null }],
		which: 'over', limit: 10,
	}), json(view.cfg.sample.asked[0].question));
	// Up to one, whatever the most the chance comes to.
	assert(view.scale.top === 1 && view.scale.floor === 1e-6 && view.numberOf('rock') === 0.9);
	const key = view.keyOf();
	assert(key.title === 'Chance over 10 Bq · A' && key.low === '≤ 1e-4%' && key.top === '100%', json(key));
	const linear = site('over', { limit: 10, scale: 'linear' }).keyOf();
	assert(linear.low === '0%' && linear.top === '100%' && linear.scale.top === 1 && !linear.scale.log, json(linear));
	assert(view.caption() === 'Site · Plan · 100 year · chance over 10 Bq of 200 realisations · A', view.caption());
	assert(said(view) === 'Chance over 10 Bq of 200 realisations.', said(view));
	assert(pointed(view, 'vault') === 'Vault: 25% chance over 10 Bq', pointed(view, 'vault'));
	// A shape's number on the picture is its chance.
	const look = view.lookOf();
	const vault = look(view.cfg.shapes[0]);
	assert(vault.value === '25%' && vault.fill === H.tintAt(view.colours.ramp, H.positionOn(view.scale, 0.25)).fill, json(vault));
	assert(chanceText(0.125) === '12.5%' && chanceText(1) === '100%' && chanceText(0) === '0%' && chanceText(NaN) === '—');
	// Of concentrations, the limit is too.
	assert(site('over', { limit: 10, per: 'volume' }).keyOf().title === 'Chance over 10 Bq/m³ · A');
	// At the peak.
	const peak = site('over', { limit: 10, shows: 'peak' });
	assert(peak.keyOf().title === 'Peak chance over 10 Bq · A' && pointed(peak, 'rock') === 'Rock: chance over 10 Bq at most 90%, at 100 year',
		pointed(peak, 'rock'));
	// A strip of chances: each picture's shapes at its own time, on the one scale.
	const strip = site('over', { limit: 10, shows: 'times', times: [10, 1000] });
	const c = strip.colours;
	const svg = new SvgCanvas(800, 600);
	strip.paintStrip(svg, 800, 600, { print: true });
	const out = svg.toSVG({ background: c.surface, title: strip.caption() });
	const filled = [...out.matchAll(/<path ([^>]*)\/>/g)].map((m) => m[1]).filter((p) => /fill-rule="evenodd"/.test(p));
	const expected = [1, 3].flatMap((k) => strip.items.map(({ shape }) => (shape.series
		? H.tintAt(c.ramp, H.positionOn(strip.scale, ANSWERS.over[shape.id][k])).fill
		: washOf(c.faint, c.surface, 0.16))));
	assert(json(filled.map((p) => /fill="(#[0-9a-f]{6})"/.exec(p)[1])) === json(expected), 'the strip is not of the chances');
	const words = [...out.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
	assert(words.includes('Site · Plan · at 2 times · chance over 10 Bq of 200 realisations · A') && words.includes('Chance over 10 Bq · A')
		&& words.includes('≤ 1e-4%') && words.includes('100%') && words.includes('50%') && words.includes('30%'), json(words));
});

test('a picture of the spread with nothing to draw says why: no sample, one of other controls, no limit, on its way, refused, or not kept', () => {
	const none = site('p95', { sample: null });
	assert(none.values.size === 0 && said(none) === 'The spread appears once it has been run: Run the spread.', said(none));
	assert(pointed(none, 'vault') === 'Vault: no spread to show' && none.numberOf('vault') === undefined);
	// Dashed and empty, as a shape with nothing to show is.
	assert(none.lookOf()(none.cfg.shapes[0]).dashed === true);
	const old = site('p95', { sample: { ready: false, iterations: 200 } });
	assert(said(old) === 'The spread is of the controls as they were: run it again for these.');
	const limitless = site('over');
	assert(said(limitless) === 'No limit to give the chance of being over: name one in the part’s settings.' && limitless.cfg.sample.asked.length === 0);
	// On its way: every shape stands empty, and the strip says it is being worked out.
	const waiting = site('p95', { sample: sampleOf({ entry: { data: null, error: null, pending: true } }) });
	assert(waiting.waiting && Number.isNaN(waiting.numberOf('vault')) && said(waiting) === 'Working out the spread on the shapes…', said(waiting));
	const refused = site('p95', { sample: sampleOf({ entry: { data: null, error: 'Too much to read.', pending: false } }) });
	assert(said(refused) === 'Too much to read.' && !refused.waiting);
	// A sample that does not keep what a shape shows: that shape shows nothing, and is counted, rather than a sum of some of its series.
	const short = site('p95', { sample: sampleOf({ kept: ['Vault [A]', 'Soil [A]'] }) });
	assert(json(short.cfg.sample.asked[0].question.shapes.map((s) => [s.id, s.ks])) === json([['vault', [10]], ['soil', [11]]]));
	assert(short.missing === 1 && said(short) === '1 shape shows nothing: the spread does not keep what it shows. Run the spread from the app.', said(short));
	assert(pointed(short, 'rock') === 'Rock: not kept by the spread' && short.numberOf('vault') === 4);
	// Nor a shape of several series one of which it does not keep: that shape is counted too, and not asked of.
	const pair = site('p95', {
		sample: sampleOf({ kept: ['Vault [A]', 'Soil [A]'] }),
		shapes: [{ id: 'pair', name: 'Pair', form: 'box', at: [0, 0, 0], size: [30, 20, 5], series: [{ block: 'Vault' }, { block: 'Rock' }] }],
	});
	assert(pair.missing === 1 && pair.cfg.sample.asked.length === 0, json(pair.cfg.sample.asked.map((a) => a.question.shapes)));
	// Nothing at all kept: nothing asked.
	const nothing = site('p95', { sample: sampleOf({ kept: [] }) });
	assert(nothing.cfg.sample.asked.length === 0 && nothing.missing === 3 && /^3 shapes show nothing: the spread does not keep what they show\./.test(said(nothing)), said(nothing));
});

test('a picture of the spread draws no arrows, and is not saved as a file of the run', async () => {
	let asked = 0;
	const flows = () => {
		asked += 1;
		return { data: null, error: null, pending: true };
	};
	const of = (curve) => {
		const t = site(curve, { arrows: 'net' });
		t.cfg.results.flows = flows;
		t.read();
		return t;
	};
	of('run');
	assert(asked === 1, 'the arrows are never asked for, and this proves nothing');
	const spread = of('p95');
	assert(asked === 1 && spread.flows === null && spread.routes.length === 0, 'arrows are asked of the spread');
	// ParaView and Tecplot hold the run; the moving picture is of what is on show.
	assert(await spread.saveRun('paraview') === null && await spread.saveRun('tecplot') === null && spread.saving === '');
	// And a moving picture of the spread waits for it, as it waits for the arrows: in every picture or in none.
	const save = bodyOf(src('../src/ui/sceneview.js'), 'async saveRun(');
	assert(/if \(this\.spread\?\.pending\) \{\s+tell\('Working out the spread on the shapes…'\);\s+await this\.spread\.done;\s+still\(\);\s+this\.read\(\);/.test(save),
		'a moving picture of the spread does not wait for it');
	assert(/\|\| \(this\.spreadOf\(\) && this\.cfg\?\.sample\?\.t !== cfg\.sample\?\.t\) \|\| \(this\.kept\?\.key \?\? null\) !== against\) \{\s+throw new Error\('The picture changed while its run was being saved: save it again\.'\);/.test(save),
		'a moving picture goes on over another sample');
});

// --- the part, the designer, the words ------------------------------------------------

test('a Scene part keeps what it is of and its limit, reads a sample where it is of the spread, and names the limit it needs', () => {
	const read = (c) => apps.readApp({ app: { pages: [{ name: 'P', components: [{ id: 'c1', type: 'scene', x: 0, y: 0, w: 6, h: 8, scene: 'S', ...c }] }] } })
		.pages[0].components[0];
	assert(read({ curve: 'over', limit: 1e3 }).curve === 'over' && read({ curve: 'over', limit: 1e3 }).limit === 1e3);
	assert(read({ curve: 'p95' }).curve === 'p95' && read({ curve: 'p99' }).curve === 'run' && read({}).curve === 'run' && read({}).limit === null);
	assert(json(apps.SCENE_CURVES) === json(['run', 'mean', 'p50', 'p5', 'p25', 'p75', 'p95', 'over']));
	const appOf = (c) => ({ pages: [{ name: 'P', components: [{ id: 'c1', type: 'scene', ...c }] }] });
	assert(ai.usesSpread(appOf({ curve: 'p95' })) && ai.usesSpread(appOf({ curve: 'over' })) && !ai.usesSpread(appOf({ curve: 'run' })));
	// A chance with no limit is a part not yet set up.
	const appinputs = src('../src/domain/appinputs.js');
	assert(/if \(c\.curve === 'over' && c\.limit == null\) return 'Name the limit it gives the chance of being over\.';/.test(bodyOf(appinputs, 'function scenePartProblem(')));
	// The part hands its view what it is of, its limit, and the page's sample.
	const widgets = src('../src/ui/appwidgets.js');
	assert(/curve: c\.curve,\s+limit: c\.limit,\s+sample: ctx\.sample \?\? null,/.test(bodyOf(widgets, 'function scenePart(')), 'the part is not told what it is of');
});

test('the designer asks what a scene is of, and a limit for a chance, in the colours’ unit; the (i) and the Guide say what each is', () => {
	const designer = src('../src/ui/appdesigner.js');
	const rows = bodyOf(designer, 'function scenePartRows(');
	assert(/out\.push\(row\('Of', choice\('curve', \[\.\.\.Object\.entries\(apps\.CURVES\), \['over', 'The chance of being over a limit'\]\], c\.curve,\s+\(v\) => patch\(c, \{ curve: v \}\)\), info\('scene-spread'\)\)\);/.test(rows),
		'the designer does not offer the spread');
	assert(/if \(c\.curve === 'over'\) \{[\s\S]*?out\.push\(row\('Limit', numberBox\('limit', c\.limit, \(v\) => patch\(c, \{ limit: v \}\), \{ placeholder: said \}\)\)\);/.test(rows));
	assert(/const said = own == null \? 'in the unit of the colours' : \(c\.per === 'volume' \? `\$\{own \|\| '1'\}\/m³` : \(own \|\| 'no unit'\)\);/.test(rows));
	assert(/if \(c\.curve !== 'run'\) out\.push\(el\('p', \{ className: 'hint appd-note' \}, spreadNote\(apps\.readApp\(raw\)\)\)\);/.test(rows));
	assert(/if \(c\.arrows !== 'none' && c\.curve !== 'run'\) \{\s+out\.push\(el\('p', \{ className: 'hint appd-note' \}, 'A picture of the spread draws no arrows: what moves is of the run, not of the realisations\.'\)\);/.test(rows));
	// The (i): its choices, and the Guide's heading it leads to.
	const topic = appTopic('scene-spread');
	assert(APP_TOPICS.includes('scene-spread') && topic?.more === 'Coloured by the spread', json(topic));
	assert(json(topic.sections[0].choices.map(([name]) => name)) === json(['The run at the controls', 'Mean, median or a percentile', 'The chance of being over a limit']));
	const words = json(topic).toLowerCase();
	for (const phrase of ['run the spread', 'the median of a shape is not its blocks’ medians added up', 'not the median of its peaks', 'no arrows', 'files for paraview and tecplot are of the run']) {
		assert(words.includes(phrase), `the (i) does not say ${phrase}`);
	}
	const guide = src('../GUIDE.md');
	assert(guide.includes('\n### Coloured by the spread\n') && guide.includes('| **Of**, **Limit** |') && guide.includes('[Coloured by the spread](#coloured-by-the-spread)'));
	const section = guide.slice(guide.indexOf('\n### Coloured by the spread\n'), guide.indexOf('\n### A picture in three dimensions\n')).replace(/\s+/g, ' ');
	for (const phrase of ['| **The chance of being over a limit** |', 'not the median of each realisation\'s own peak', '*Categories of realisation*',
		'not offered for a picture of the spread', 'up to two hundred million numbers']) {
		assert(section.includes(phrase), `the Guide does not say ${phrase}`);
	}
});

test('a reading of the spread is taken under the sample’s own id, whatever has run since it was sampled', async () => {
	const { messageIsCurrent } = await import('../src/ui/app.js');
	assert(messageIsCurrent({ type: 'scene-spread', id: 3 }, 9) && messageIsCurrent({ type: 'scene-spread', id: 9 }, 9), 'an answer about the spread is dropped once anything has run since');
	assert(!messageIsCurrent({ type: 'probabilistic-done', id: 3 }, 9));
});

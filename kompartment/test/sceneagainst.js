/**
 * A scene set against a run kept: each shape coloured by what it holds in the
 * run on show less what it holds in a run kept beside it, on a scale either
 * side of nought (`SCENE_AGAINST` in ../src/domain/apps.js). The arithmetic
 * (../src/ui/holdings.js, ../src/domain/scenevalues.js), the view that draws
 * and says it (../src/ui/sceneview.js), the button that keeps a run and the
 * page that hands the runs kept to the parts (../src/ui/app.js), the
 * designer, the (i) and the Guide.
 *
 * What is drawn on a page -- a run kept by the app's button, a control moved,
 * the pointer's words against a run of the test's own -- is checked in a
 * browser: resources/tests/site/test-chrome-kompartment-scene-against.py.
 *
 *   node test/run.js "scene against:"      the part the suite runs
 */

import { readFileSync } from 'node:fs';
import * as apps from '../src/domain/apps.js';
import * as ai from '../src/domain/appinputs.js';
import * as sg from '../src/domain/scenegeom.js';
import * as sc from '../src/domain/scenes.js';
import * as sv from '../src/domain/scenevalues.js';
import * as H from '../src/ui/holdings.js';
import { paintScene } from '../src/ui/scenepaint.js';
import { SceneView, pictureLabel } from '../src/ui/sceneview.js';
import { SvgCanvas } from '../src/ui/svgcanvas.js';
import { appTopic, APP_TOPICS } from '../src/ui/appinfo.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`scene against: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const same = (a, b) => a.length === b.length && Array.prototype.every.call(a, (x, k) => Object.is(x, b[k]));
const MINUS = '−';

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

function colours() {
	return {
		surface: '#ffffff', sunken: '#eeeeee', text: '#000000', muted: '#555555', faint: '#888888', line: '#999999', grid: '#e5e5e5',
		select: '#2a78d6', danger: '#b3261e', shapes: Object.fromEntries(sc.SCENE_COLOURS.map((c) => [c, '#336699'])),
		ramp: H.rampOf(H.RAMP_STOPS), when: H.rampOf(H.WHEN_STOPS), diff: H.rampOf(H.DIFF_STOPS), font: 'sans-serif',
	};
}

/** What the run on show holds, at 0, 10, 100 and 1000 years. */
const SHOWN = [['Vault', [1000, 500, 100, 1]], ['Rock', [0, 40, 400, 20]], ['Soil', [0, 0, 0, 0]]];

/**
 * What the run kept holds, at the same times: its series in another order
 * than the run's, to be found by name. The rock peaks earlier and lower.
 */
const KEPT = [['Soil', [0, 0, 0, 0]], ['Rock', [0, 350, 300, 20]], ['Vault', [1000, 600, 50, 1]]];

/**
 * A run kept as the page hands a part it (`appBeside` in ../src/ui/app.js):
 * its series by label, read at once -- or not yet, `pending` -- and what it
 * is asked to have ready kept, for the test.
 */
function keptRun({
	key = 'run1', name = 'kept at 10:00', t = [0, 10, 100, 1000], series = KEPT, timeUnit = 'year', units = {}, pending = false,
} = {}) {
	const outputs = [];
	const columns = [];
	for (const [block, values] of series) {
		outputs.push({ block, nuclide: 'A', dims: ['N'], index: ['A'], unit: units[block] ?? 'Bq', label: `${block} [A]` });
		columns.push(Float64Array.from(values));
	}
	const asked = [];
	return {
		key, name, said: `the run ${name}`, timeUnit, t: Float64Array.from(t), outputs, asked,
		column: (i) => (pending ? new Float64Array(t.length).fill(NaN) : columns[i]),
		ready: (indices) => {
			asked.push(indices);
			return Promise.resolve();
		},
	};
}

/**
 * The view of a scene, as a page has it once shown a run -- without the page:
 * three shapes in a row and a road that shows nothing, as ./scenepictures.js
 * draws them, set against the runs kept in `beside`.
 */
function site(more = {}) {
	const t = Float64Array.from([0, 10, 100, 1000]);
	const outputs = [];
	const columns = [];
	for (const [block, values] of SHOWN) {
		outputs.push({ block, nuclide: 'A', dims: ['N'], index: ['A'], unit: 'Bq', label: `${block} [A]` });
		columns.push(Float64Array.from(values));
	}
	const shapes = [
		{ id: 'vault', name: 'Vault', form: 'box', at: [0, 0, 0], size: [30, 20, 5], series: [{ block: 'Vault' }] },
		{ id: 'rock', name: 'Rock', form: 'box', at: [40, 0, 0], size: [30, 20, 5], series: [{ block: 'Rock' }] },
		{ id: 'soil', name: 'Soil', form: 'box', at: [80, 0, 0], size: [30, 20, 5], series: [{ block: 'Soil' }] },
		{ id: 'road', name: 'Road', form: 'box', at: [40, 30, 0], size: [110, 6, 1] },
	];
	const cfg = {
		shapes, view: 'plan', cut: null, per: 'amount', scale: 'log6', nuclide: null, at: 100, labels: true, key: true, arrows: 'none',
		shows: 'time', times: [], curve: 'run', limit: null, sample: null, against: 'kept', beside: [keptRun()], user: 'c9',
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
const pointed = (view, id, k = null) => {
	view.hoverK = k;
	return view.shapeText(view.cfg.shapes.find((s) => s.id === id));
};
const fills = (out) => [...out.matchAll(/<path ([^>]*)\/>/g)].map((m) => m[1]).filter((p) => /fill-rule="evenodd"/.test(p))
	.map((p) => /fill="(#[0-9a-f]{6})"/.exec(p)?.[1] ?? 'none');

// --- the arithmetic ---------------------------------------------------------------------

test('a difference is placed either side of nought, a run is read at another’s times on a straight line, and a shape’s series are found by name and unit', () => {
	// Evenly: half at nought, the ends at the most either way, and no further.
	const lin = H.scaleFor(5, 'linear');
	const at = (s, v) => H.positionAcross(s, v);
	assert(at(lin, 0) === 0.5 && at(lin, 5) === 1 && at(lin, -5) === 0 && at(lin, 2.5) === 0.75 && at(lin, -2.5) === 0.25, 'the linear scale');
	assert(at(lin, 50) === 1 && at(lin, -50) === 0 && at(lin, NaN) === null && at(lin, null) === null, 'beyond the ends, or no number');
	// By decades of its size either way: grey from nought to the floor.
	const log = H.scaleFor(1e6, 'log6');
	assert(at(log, 1e3) === 0.75 && at(log, -1e3) === 0.25 && at(log, 0.5) === 0.5 && at(log, -1) === 0.5 && at(log, 1e6) === 1 && at(log, -1e7) === 0,
		json([at(log, 1e3), at(log, -1e3), at(log, 0.5), at(log, -1)]));
	// Nothing either way: every shape at nought.
	const none = H.scaleFor(0, 'log6');
	assert(none.empty && at(none, 0) === 0.5 && at(none, 3) === 0.5 && at(none, -3) === 0.5);
	// In words, with its sign.
	assert(H.signedText(3e9, 'Bq') === `+${H.amountText(3e9, 'Bq')}` && H.signedText(-2, 'Bq') === `${MINUS}${H.amountText(2, 'Bq')}`
		&& H.signedText(0, 'Bq') === H.amountText(0, 'Bq') && H.signedText(NaN) === '—' && H.signedText(-0.5) === `${MINUS}0.5`,
	json([H.signedText(3e9, 'Bq'), H.signedText(-2, 'Bq'), H.signedText(-0.5)]));
	assert(H.signedText(null, 'Bq') === '—' && H.signedText(undefined) === '—', 'no number said as nought');

	// At the same times, the same numbers, copied.
	const t = Float64Array.from([0, 10, 100, 1000]);
	const v = Float64Array.from([1, 2, 3, 4]);
	const copied = sv.ontoTimes(v, t, Float64Array.from(t));
	assert(copied !== v && same(copied, v), json([...copied]));
	// Between two of its times, on the line between them; outside them, no number.
	const from = [0, 10, 100];
	const values = [0, 1, 10];
	const onto = sv.ontoTimes(values, from, [-1, 0, 5, 10, 55, 100, 200]);
	assert(same(onto, [NaN, 0, 0.5, 1, 5.5, 10, NaN]), json([...onto]));
	// Times wanted out of order are each found.
	assert(same(sv.ontoTimes(values, from, [100, 5, 55]), [10, 0.5, 5.5]));
	assert(same(sv.ontoTimes([1, 2], [0, 10], []), []) && same(sv.ontoTimes([], [], [0, 1]), [NaN, NaN]));
	// Off a straight line, each time is read between the two of its own it falls between, wherever the time before was;
	// and a time the two have in common is its own number, whatever lies beside it -- twenty decades more, or none.
	const curved = sv.ontoTimes([0, 1, 100], [0, 10, 100], [55, 5, 100, 10]);
	assert(same(curved, [50.5, 0.5, 100, 1]), json([...curved]));
	const steep = sv.ontoTimes([1e20, 1, 2], [0, 10, 20], [10, 15]);
	assert(same(steep, [1, 1.5]) && same(sv.ontoTimes([1, NaN], [0, 10], [0, 5]), [1, NaN]), json([...steep]));

	// The same series by name, wherever they are in the other run, and in the same unit; a shape with one missing is none.
	const outputs = [
		{ label: 'Vault [A]', unit: 'Bq' }, { label: 'Rock [A]', unit: 'Bq' }, { label: 'Soil [A]', unit: 'Bq' }, { label: 'Well [A]', unit: 'Bq' },
	];
	const picks = new Map([['vault', [0]], ['both', [0, 1]], ['soil', [2]], ['well', [3]]]);
	const other = [{ label: 'Soil [A]', unit: 'mol' }, { label: 'Rock [A]', unit: 'Bq' }, { label: 'Vault [A]', unit: 'Bq' }];
	const found = sv.keptPicks(outputs, picks, other);
	assert(json([...found]) === json([['vault', [2]], ['both', [2, 1]], ['soil', null], ['well', null]]), json([...found]));
	// One of a shape's series missing there makes the shape none, not the rest of it; of two of one name there, the first.
	const some = sv.keptPicks(outputs, new Map([['mixed', [0, 3]]]), other);
	assert(json([...some]) === json([['mixed', null]]), json([...some]));
	const twice = sv.keptPicks(outputs, new Map([['vault', [0]]]), [{ label: 'Vault [A]', unit: 'Bq' }, { label: 'Vault [A]', unit: 'Bq' }]);
	assert(json([...twice]) === json([['vault', [0]]]), json([...twice]));
});

// --- the picture --------------------------------------------------------------------------

test('a picture set against a run kept draws what each shape holds less what it holds there, at each time, on a ramp either side of nought', () => {
	const view = site();
	const c = view.colours;
	// The run on show less the run kept, time by time; the road shows nothing, as ever.
	const want = { vault: [0, -100, 50, 0], rock: [0, -310, 100, 0], soil: [0, 0, 0, 0] };
	for (const [id, d] of Object.entries(want)) {
		assert(same(view.values.get(id), d), `${id}: ${json([...view.values.get(id)])}`);
		for (let k = 0; k < 4; k++) assert(Object.is(view.numberOf(id, k), d[k]));
	}
	assert(!view.values.has('road') && view.kept.key === 'run1' && view.kept.indices.length === 3, json(view.kept.indices));
	// Per m³ of each shape, the run kept as well as the run on show: the difference of the two concentrations.
	const perVolume = site({ per: 'volume' });
	for (const [id, d] of Object.entries(want)) {
		const got = perVolume.values.get(id);
		assert(d.every((x, k) => Math.abs(got[k] - x / 3000) <= 1e-12 * Math.max(1, Math.abs(x / 3000))), `${id} per m³: ${json([...got])}`);
	}
	// Up to the most it comes to either way over the run, by decades.
	assert(view.scale.top === 310 && view.scale.log && view.scale.floor === 310 / 1e6, json(view.scale));
	// At the time on show, the hundredth year: each shape in the colour of its difference, labelled with its sign.
	assert(view.k === 2);
	const look = view.lookOf();
	for (const shape of view.cfg.shapes.filter((s) => s.series)) {
		const v = want[shape.id][2];
		const tint = H.tintAt(c.diff, H.positionAcross(view.scale, v));
		const got = look(shape);
		assert(got.fill === tint.fill && got.value === H.signedText(v), `${shape.id}: ${json(got)}`);
	}
	assert(look(view.cfg.shapes[1]).value === '+100' && look(view.cfg.shapes[2]).fill === H.tintAt(c.diff, 0.5).fill, 'nought is not the grey');
	// Painted so: the vault and the rock red, the soil grey; at the tenth year both blue.
	const painted = (k) => {
		const svg = new SvgCanvas(800, 600);
		view.frameK = k;
		try {
			paintScene(svg, 800, 600, view.model(svg, 800, 600, { print: true }));
		} finally {
			view.frameK = null;
		}
		return fills(svg.toSVG({ background: c.surface }));
	};
	const tintOf = (v) => H.tintAt(c.diff, H.positionAcross(view.scale, v)).fill;
	// In the order the picture draws its shapes, the road that shows nothing left out.
	const shown = (list) => list.filter((_, i) => view.items[i].shape.series);
	const order = view.items.filter((it) => it.shape.series).map((it) => it.shape.id);
	const now = shown(painted(2));
	const then = shown(painted(1));
	assert(now.length === 3 && json(now) === json(order.map((id) => tintOf(want[id][2]))) && json(then) === json(order.map((id) => tintOf(want[id][1]))),
		json([order, now, then]));
	// Red is more and blue is less: the ends of the ramp the stylesheet's names say.
	const lab = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
	const [r1, , b1] = lab(tintOf(100));
	const [r2, , b2] = lab(tintOf(-310));
	assert(r1 > b1 && b2 > r2, json([tintOf(100), tintOf(-310)]));
	// Linear: half of the most is a quarter of the ramp from the middle.
	view.state.scale = 'linear';
	view.read();
	assert(!view.scale.log && H.positionAcross(view.scale, -155) === 0.25 && view.lookOf()(view.cfg.shapes[1]).fill === H.tintAt(c.diff, 0.5 + 0.5 * (100 / 310)).fill);
});

test('of peaks, the difference of the two peaks wherever each falls; of when they fall, of the two times, and none where a shape never holds anything', () => {
	const peak = site({ shows: 'peak' });
	// The vault peaks at a thousand in both, at the start; the rock at 400 here and 350 there.
	assert(Object.is(peak.numberOf('vault'), 0) && Object.is(peak.numberOf('rock'), 50) && Object.is(peak.numberOf('soil'), 0),
		json(['vault', 'rock', 'soil'].map((id) => peak.numberOf(id))));
	// On the scale the times are on, the most the difference comes to at any time.
	assert(peak.scale.top === 310, json(peak.scale));
	const when = site({ shows: 'peak_time' });
	// The rock's peak comes ninety years later; the vault's when it does there; the soil has none.
	assert(Object.is(when.numberOf('vault'), 0) && Object.is(when.numberOf('rock'), 90) && Number.isNaN(when.numberOf('soil')),
		json(['vault', 'rock', 'soil'].map((id) => when.numberOf(id))));
	// On a scale of its own, of times either side of nought, and on the ramp of differences.
	assert(when.scale.top === 90 && when.scale.floor === 90 / 1e6, json(when.scale));
	const look = when.lookOf();
	assert(look(when.cfg.shapes[1]).fill === H.tintAt(when.colours.diff, 1).fill && look(when.cfg.shapes[1]).value === '+90');
	assert(look(when.cfg.shapes[2]).dashed === true, 'a shape with no peak is drawn as one with a number');
	// A shape whose peak is nothing in the run kept has no time of its peak there either.
	const nothing = site({ shows: 'peak_time', beside: [keptRun({ series: [['Vault', [1000, 600, 50, 1]], ['Rock', [0, 0, 0, 0]], ['Soil', [0, 0, 0, 0]]] })] });
	assert(Number.isNaN(nothing.numberOf('rock')) && nothing.scale.top === 0 && nothing.scale.empty);
});

test('a run kept at other output times is read at this run’s on a straight line between its own, and has no number outside them', () => {
	// Kept at 0, 20, 100 and 1900 years: at the tenth year halfway to the twentieth, and at the thousandth halfway to 1900.
	const run = keptRun({ t: [0, 20, 100, 1900], series: [['Vault', [1000, 800, 60, 2]], ['Rock', [0, 100, 200, 0]], ['Soil', [0, 0, 0, 0]]] });
	const view = site({ beside: [run] });
	assert(same(view.kept.onto.get('vault'), [1000, 900, 60, 31]) && same(view.kept.onto.get('rock'), [0, 50, 200, 100]), json([...view.kept.onto.get('vault')]));
	assert(same(view.values.get('vault'), [0, -400, 40, -30]) && same(view.values.get('rock'), [0, -10, 200, -80]));
	// Its peaks are its own, at its own times.
	const peak = site({ shows: 'peak_time', beside: [run] });
	assert(json(peak.kept.peaks.get('rock')) === json({ value: 200, k: 2, time: 100 }) && peak.numberOf('rock') === 0);
	// One that ends at the hundredth year has no number at the thousandth, and the shape says so there.
	const short = site({ beside: [keptRun({ t: [0, 20, 100], series: [['Vault', [1000, 800, 60]], ['Rock', [0, 100, 200]], ['Soil', [0, 0, 0]]] })] });
	assert(Number.isNaN(short.numberOf('vault', 3)) && short.numberOf('vault', 2) === 40);
	short.state.k = 3;
	assert(pointed(short, 'vault') === `Vault: ${H.amountText(1, 'Bq')}, and the run kept at 10:00 has no number at this time`, pointed(short, 'vault'));
	// A peak of the run kept that falls between this run's times: its own, at its own time, and on the scale of the peaks --
	// where at every time of this run the two hold the same.
	const between = keptRun({ t: [0, 5, 10, 100, 1000], series: [['Vault', [1000, 900, 500, 100, 1]], ['Rock', [0, 5000, 40, 400, 20]], ['Soil', [0, 0, 0, 0, 0]]] });
	const peaks = site({ shows: 'peak', beside: [between] });
	assert(same(peaks.values.get('rock'), [0, 0, 0, 0]) && same(peaks.values.get('vault'), [0, 0, 0, 0]), json([...peaks.values.get('rock')]));
	assert(peaks.numberOf('rock') === -4600 && peaks.numberOf('vault') === 0 && peaks.scale.top === 4600, json([peaks.numberOf('rock'), peaks.scale.top]));
	const times = site({ shows: 'peak_time', beside: [between] });
	assert(json(times.kept.peaks.get('rock')) === json({ value: 5000, k: 1, time: 5 }) && times.numberOf('rock') === 95,
		json([times.kept.peaks.get('rock'), times.numberOf('rock')]));
});

test('a picture set against a run kept says what it is of: its key, its caption, the strip, and a shape pointed at', () => {
	const view = site();
	// The key: the difference from which run, of what, with what grey is on a scale of decades; its ends with their signs.
	const key = view.keyOf();
	assert(key.title === `Difference from the run kept at 10:00 · A · Bq · grey within ±${H.amountText(310 / 1e6)}` && key.tints === view.colours.diff
		&& key.low === `${MINUS}${H.amountText(310)}` && key.top === `+${H.amountText(310)}`, json(key));
	assert(view.caption() === 'Site · Plan · 100 year · difference from the run kept at 10:00 · A', view.caption());
	// The strip: which way is red, and what grey is.
	assert(said(view) === `Red where this run holds more than the run kept at 10:00, blue where it holds less. Grey within ±${H.amountText(310 / 1e6, 'Bq')}.`,
		said(view));
	// A shape pointed at: by how much, as a share of what the run kept holds, and the two numbers.
	assert(pointed(view, 'rock') === 'Rock: 100 Bq (33 %) more than in the run kept at 10:00 (400 Bq against 300 Bq)', pointed(view, 'rock'));
	assert(pointed(view, 'soil') === 'Soil: as much as in the run kept at 10:00 (0 Bq)', pointed(view, 'soil'));
	view.state.k = 1;
	assert(pointed(view, 'vault') === 'Vault: 100 Bq (17 %) less than in the run kept at 10:00 (500 Bq against 600 Bq)', pointed(view, 'vault'));
	// Linear: no grey to say.
	view.state.scale = 'linear';
	view.read();
	assert(view.keyOf().title === 'Difference from the run kept at 10:00 · A · Bq' && said(view) === 'Red where this run holds more than the run kept at 10:00, blue where it holds less.');

	const peak = site({ shows: 'peak' });
	assert(peak.keyOf().title.startsWith('Peak, difference from the run kept at 10:00 · A · Bq') && peak.caption() === 'Site · Plan · peak over the run · difference from the run kept at 10:00 · A');
	assert(said(peak).startsWith('Red where a peak is higher than in the run kept at 10:00, blue where lower.'), said(peak));
	assert(pointed(peak, 'rock') === 'Rock: a peak 50 Bq (14 %) higher than in the run kept at 10:00 (400 Bq at 100 year against 350 Bq at 10 year)', pointed(peak, 'rock'));
	assert(pointed(peak, 'vault') === 'Vault: a peak as high as in the run kept at 10:00 (1000 Bq at 0 year against 1000 Bq at 0 year)', pointed(peak, 'vault'));

	const when = site({ shows: 'peak_time' });
	const wk = when.keyOf();
	assert(wk.title === `Time of the peak, difference from the run kept at 10:00 · year · grey within ±${H.amountText(90 / 1e6)}` && wk.low === `${MINUS}90` && wk.top === '+90',
		json(wk));
	assert(said(when) === `Red where a peak comes later than in the run kept at 10:00, blue where sooner. Grey within ±${H.amountText(90 / 1e6)} year.`, said(when));
	assert(pointed(when, 'rock') === 'Rock: its peak comes 90 year later than in the run kept at 10:00 (at 100 year against 10 year)', pointed(when, 'rock'));
	assert(pointed(when, 'vault') === 'Vault: its peak comes when it does in the run kept at 10:00 (at 0 year against 0 year)', pointed(when, 'vault'));
	assert(pointed(when, 'soil') === 'Soil: nothing above nought at any time in this run', pointed(when, 'soil'));
	// Sooner: the rock kept with its peak at the thousandth year.
	const sooner = site({ shows: 'peak_time', beside: [keptRun({ series: [['Vault', [1000, 600, 50, 1]], ['Rock', [0, 10, 20, 30]], ['Soil', [0, 0, 0, 0]]] })] });
	assert(pointed(sooner, 'rock') === 'Rock: its peak comes 900 year sooner than in the run kept at 10:00 (at 100 year against 1000 year)', pointed(sooner, 'rock'));
	assert(H.positionAcross(sooner.scale, sooner.numberOf('rock')) === 0, 'sooner is not at the blue end');

	// A strip of several times: a shape at the time of the picture it is pointed at on.
	const strip = site({ shows: 'times', times: [10, 1000] });
	assert(pointed(strip, 'rock', 1) === 'Rock at 10 year: 310 Bq (89 %) less than in the run kept at 10:00 (40 Bq against 350 Bq)', pointed(strip, 'rock', 1));
	// Nothing differs: nothing is coloured either way, and the strip says so.
	const equal = site({ beside: [keptRun({ series: SHOWN })] });
	assert(equal.scale.empty && said(equal) === 'No difference from the run kept at 10:00.' && equal.keyOf() !== null, said(equal));
	assert(equal.lookOf()(equal.cfg.shapes[0]).fill === H.tintAt(equal.colours.diff, 0.5).fill);
});

test('a picture set against a run kept with nothing to set against says why: none kept, time counted otherwise, a shape the run kept has not got, series on their way', () => {
	// None kept: the run as it is, and the strip says how one is kept.
	const none = site({ beside: [] });
	assert(none.kept === null && none.scale.top === 1000 && none.values.get('rock')[2] === 400, json(none.scale));
	assert(said(none) === 'No run is kept to set this one against: keep this run, then change the controls.', said(none));
	assert(none.keyOf().title === 'A · Bq' && !none.caption().includes('difference'), json(none.keyOf()));
	// Time in another unit: no difference, and why.
	const days = site({ beside: [keptRun({ timeUnit: 'day' })] });
	assert(days.kept === null && said(days) === 'The run kept at 10:00 counts time in day, this one in year: no difference is drawn.', said(days));
	// A shape whose series the run kept has not got, or counts in another unit, shows nothing and is counted.
	const lost = site({ beside: [keptRun({ series: [['Vault', [1000, 600, 50, 1]], ['Soil', [0, 0, 0, 0]]] })] });
	assert(lost.unkept === 1 && !lost.values.has('rock') && lost.values.has('vault') && lost.lookOf()(lost.cfg.shapes[1]).dashed === true);
	assert(said(lost) === '1 shape shows nothing: the run kept at 10:00 has not got what it shows, in the same unit.', said(lost));
	assert(pointed(lost, 'rock') === 'Rock: not in the run kept at 10:00', pointed(lost, 'rock'));
	const moles = site({ beside: [keptRun({ units: { Rock: 'mol', Soil: 'mol' } })] });
	assert(moles.unkept === 2 && said(moles) === '2 shapes show nothing: the run kept at 10:00 has not got what they show, in the same unit.', said(moles));
	const gone = site({ beside: [keptRun({ series: [['Well', [1, 2, 3, 4]]] })] });
	assert(gone.values.size === 0 && gone.unkept === 3 && said(gone).startsWith('3 shapes show nothing'), said(gone));
	// Series on their way: the shapes stand empty until they come.
	const coming = site({ beside: [keptRun({ pending: true })] });
	assert(coming.waiting && said(coming) === 'Working out what the shapes hold…' && Number.isNaN(coming.numberOf('rock')), said(coming));
	// Of a spread it is no difference, and not drawn as one.
	const spread = site({ curve: 'p50', sample: null });
	assert(spread.kept === null && spread.keptNote === '');
});

test('the run kept it is set against is the one chosen on its strip, or the one kept last', () => {
	const first = keptRun({ key: 'run1', name: 'kept at 10:00' });
	const last = keptRun({ key: 'run2', name: 'kept at 11:00', series: SHOWN });
	const view = site({ beside: [first, last] });
	assert(view.kept.key === 'run2' && view.scale.empty, 'not the one kept last');
	view.state.against = 'run1';
	view.read();
	assert(view.kept.key === 'run1' && view.numberOf('rock') === 100);
	// One let go of: the one kept last again.
	view.state.against = 'run7';
	view.read();
	assert(view.kept.key === 'run2');
	// The strip lists them by name and shows the one on the picture.
	const sync = bodyOf(src('../src/ui/sceneview.js'), '\tsync() {');
	assert(/const runs = cfg\?\.against === 'kept' && !this\.spreadOf\(\) \? \(cfg\.beside \?\? \[\]\) : \[\];/.test(sync)
		&& /el\('option', \{ value: b\.key \}, `Against \$\{b\.name\}`\)/.test(sync) && /this\.againstBox\.hidden = !runs\.length;/.test(sync)
		&& /if \(this\.kept\) this\.againstBox\.value = this\.kept\.key;/.test(sync), 'the strip does not choose the run kept');
	assert(/this\.againstBox\.addEventListener\('change', \(\) => \{\s+this\.state\.against = this\.againstBox\.value;\s+this\.read\(\);/.test(src('../src/ui/sceneview.js')));
});

test('a picture set against a run kept draws no arrows, is not saved as a file of the run, and a moving picture of it waits for the run kept', async () => {
	// No arrows, even with none kept: what moves is of one run.
	for (const beside of [[keptRun()], []]) {
		const asked = [];
		const view = site({ arrows: 'net', beside });
		view.cfg.results.flows = (...args) => { asked.push(args); return { data: null, error: null, pending: true }; };
		view.readFlows();
		assert(!asked.length && view.flows === null && view.routes.length === 0, 'arrows are read of a picture set against a run kept');
	}
	const view = site();
	assert(await view.saveRun('paraview') === null && await view.saveRun('tecplot') === null, 'a difference saved as a file of the run');
	const save = bodyOf(src('../src/ui/sceneview.js'), 'async saveRun(');
	assert(/if \(kind !== 'gif' && \(this\.spreadOf\(\) \|\| this\.kept\)\) return null;/.test(save));
	assert(/if \(this\.kept && this\.waiting\) \{\s+tell\('Reading the run kept…'\);\s+await \(this\.kept\.run\.sumsReady \? this\.kept\.run\.sumsReady\(this\.kept\.groups\) : this\.kept\.run\.ready\(this\.kept\.indices\)\);\s+still\(\);\s+this\.read\(\);/.test(save),
		'a moving picture does not wait for the run kept');
	assert(/const against = this\.kept\?\.key \?\? null;/.test(save) && /\|\| \(this\.kept\?\.key \?\? null\) !== against\) \{/.test(save)
		&& /c\?\.curve, c\?\.limit, c\?\.against\]\.join\('\|'\)/.test(save), 'a moving picture goes on against another run');
	const menu = src('../src/ui/sceneview.js');
	assert(menu.includes("const ran = kind === 'gif' || (!this.spreadOf() && !this.kept);")
		&& menu.includes("else if (!ran) hint = this.kept ? 'of the run, not of a difference' : 'of the run, not of its spread';"));
	assert(/&& !this\.spreadOf\(\)\s+&& cfg\.against !== 'kept'\) \{/.test(bodyOf(menu, '\treadFlows() {')));
});

// --- the part, the page, the designer -----------------------------------------------------

test('a Scene part keeps what it is set against, a button keeps the run, and a difference of a spread is a problem', () => {
	assert(json(apps.SCENE_AGAINST) === json(['none', 'kept']) && apps.ACTIONS.includes('keep'));
	const raw = JSON.parse(readFileSync(new URL('../examples/landscape.json', import.meta.url), 'utf8'));
	const read = (part) => apps.readApp({ ...raw, app: { ...raw.app, pages: [{ name: 'P', components: [{ id: 'z1', x: 0, y: 0, w: 6, h: 6, ...part }] }] } })
		.pages[0].components[0];
	const scene = (more) => read({ type: 'scene', scene: 'Landscape', ...more });
	assert(scene({ against: 'kept' }).against === 'kept' && scene({}).against === 'none' && scene({ against: 'other' }).against === 'none');
	assert(read({ type: 'button', action: 'keep' }).action === 'keep' && read({ type: 'button', action: 'forget' }).action === 'run');
	const problem = (more) => ai.componentProblem(raw, scene(more), null);
	assert(problem({ against: 'kept' }) === null, problem({ against: 'kept' }));
	assert(problem({ against: 'kept', curve: 'p50' }) === 'A difference is of two runs, not of a spread: have it show the run.');
	// The part hands the view what it is set against, and the runs kept it can be.
	const widgets = src('../src/ui/appwidgets.js');
	assert(/against: c\.against,\n\t+beside: ctx\.beside \?\? \[\],/.test(widgets), 'the part is not told what it is set against');
	assert(/keep: 'Keep this run' \}/.test(widgets) && /keep: 'Keep the run on show, to set the next ones against it',/.test(widgets));
});

test('the page keeps an app’s run with its controls, hands the runs kept to the parts, and draws them again as their series come', () => {
	const app = src('../src/ui/app.js');
	assert(/else if \(action === 'keep'\) keepRun\(\{ app: true \}\);/.test(app) && /beside: appBeside\(\),/.test(app), 'the app cannot keep a run');
	const refusal = bodyOf(app, 'function keepRefusal({ app = false } = {}) {');
	// Of the app's own run only from the app; and one it kept makes room.
	assert(/if \(r\.preview && !\(app && r\.preview\.from === 'app'\)\) return 'This is a run at other values than the model holds\.';/.test(refusal)
		&& /if \(heldBeside\(\) >= MOST_HELD && !\(app && oldestAppKept\(\)\)\) \{/.test(refusal), json(refusal.slice(0, 200)));
	const keep = bodyOf(app, 'async function keepRun({ app = false } = {}) {');
	assert(/if \(app && heldBeside\(\) >= MOST_HELD\) forgetBeside\(oldestAppKept\(\)\);/.test(keep)
		&& /if \(r\.preview\?\.from === 'app'\) appIn\.applyInputs\(project, r\.preview\.changes\);\n\taddBeside\(run\);/.test(keep)
		&& /source: 'kept', name: keptName\(when\), date: when, app,/.test(keep), 'the app’s run is kept with the model at other values');
	assert(/return \(state\.stored\?\.runs \?\? \[\]\)\.find\(\(run\) => run\.source === 'kept' && run\.app\) \?\? null;/.test(app));
	assert(/run\.key \?\?= `run\$\{\+\+besideKeys\}`;/.test(app), 'a run kept has no key of its own');
	const beside = bodyOf(app, 'function appBeside(');
	assert(/run\.source !== 'ecolego' && run\.r\?\.t && run\.r\.outputs\?\.length/.test(beside) && /said: besideName\(run\),/.test(beside)
		&& /column: \(i\) => column\(r, i\),/.test(beside) && /ready: \(indices\) => ensureColumns\(r, indices\),/.test(beside));
	// Its series come from its own worker: the app drawn again, and whatever waits for them let go.
	const accept = bodyOf(app, 'function acceptBesideMessage(');
	assert(/renderAppResults\(\);\n\t\tcolumnsCame\(r\);\n\t\treturn;/.test(accept)
		&& /const waiting = r\.onColumns \?\? \[\];\n\tr\.onColumns = \[\];\n\tfor \(const done of waiting\) done\(\);/.test(bodyOf(app, 'function columnsCame(')), 'a run kept’s series come to nothing');
	// A run beside that is in draws the app again, whichever run Results shows: a part set against the runs kept has one more.
	assert(/renderAppResults\(\);\n\tif \(shownBeside\(\) !== run\) return;/.test(bodyOf(app, 'function besideReady(')),
		'the app is drawn again only for the run Results shows');
	assert(/renderAppResults\(\);\n\tif \(!wasShown\) return;/.test(bodyOf(app, 'function forgetBeside(')),
		'the app is drawn again for any run let go of, the one Results shows or not');
});

test('the designer asks what a scene is set against and says how a run is kept; the (i) and the Guide say what each is', () => {
	const designer = src('../src/ui/appdesigner.js');
	assert(/row\('Against', choice\('against', \[\['none', 'nothing: the run as it is'\], \['kept', 'a run kept: the difference from it'\]\], c\.against,\s+\(v\) => patch\(c, \{ against: v \}\)\), info\('scene-against'\)\)\);/.test(designer));
	assert(/if \(c\.against === 'kept'\) out\.push\(el\('p', \{ className: 'hint appd-note' \}, againstNote\(apps\.readApp\(raw\), c\)\)\);/.test(designer));
	assert(/\} else if \(c\.arrows !== 'none' && c\.against === 'kept'\) \{\s+out\.push\(el\('p', \{ className: 'hint appd-note' \}, 'A picture set against a run kept draws no arrows/.test(designer));
	assert(/\['keep', 'Keep this run'\]\];/.test(designer) && /keep: 'Keep this run' \};/.test(designer));
	const note = bodyOf(designer, 'function againstNote(');
	assert(/b\.type === 'button' && b\.action === 'keep'/.test(note) && note.includes('Run beside → Keep this run') && note.includes('have it show the run'));
	// Its (i) leads to the Guide, which says what each is and how a run is kept.
	assert(APP_TOPICS.includes('scene-against') && APP_TOPICS.indexOf('scene-against') === APP_TOPICS.indexOf('scene-spread') + 1);
	const topic = appTopic('scene-against');
	const words = JSON.stringify(topic);
	assert(topic.more === 'Set against a run kept' && words.includes('**Keep this run**') && words.includes('**Run beside → Keep this run**')
		&& words.includes('red where this run holds more') && !/(^|[^*])\*[^*]+\*([^*]|$)/.test(words.replace(/\*\*[^*]+\*\*/g, '')), words.slice(0, 300));
	const guide = src('../GUIDE.md');
	assert(/^### Set against a run kept$/m.test(guide) && guide.includes('| **A run kept** |') && guide.includes('| **Against** | *Nothing*, or *a run kept*')
		&& guide.includes('or **keep this run**, for a scene to set the next runs against'), 'the Guide says nothing of a scene set against a run kept');
	const section = guide.slice(guide.indexOf('### Set against a run kept'), guide.indexOf('### A picture in three dimensions'));
	for (const said of ['**Run beside → Keep this run**', 'grey', 'the difference of the two peaks', 'straight line', 'ParaView', 'Six runs']) {
		assert(section.replace(/\s+/g, ' ').includes(said), `the Guide says nothing of ${said}`);
	}
	assert(!section.includes('Ecolego') && !section.includes('src/'), 'the Guide names what it should not');
});

test('the landscape example has a page of scenes set against a run kept, with a slider and a button that keeps the run', () => {
	const raw = JSON.parse(readFileSync(new URL('../examples/landscape.json', import.meta.url), 'utf8'));
	const app = apps.readApp(raw);
	const page = app.pages.find((p) => p.name === 'Against a run kept');
	assert(page, json(app.pages.map((p) => p.name)));
	const parts = page.components;
	const scenes = parts.filter((c) => c.type === 'scene');
	assert(json(scenes.map((c) => [c.shows, c.against, c.arrows, c.curve])) === json([['time', 'kept', 'none', 'run'], ['peak', 'kept', 'none', 'run'], ['peak_time', 'kept', 'none', 'run']]),
		json(scenes.map((c) => [c.shows, c.against, c.arrows])));
	assert(parts.some((c) => c.type === 'button' && c.action === 'keep') && parts.some((c) => c.type === 'slider' && c.target.block === 'drainage'));
	for (const c of parts) assert(ai.componentProblem(raw, c, null) === null, `${c.id}: ${ai.componentProblem(raw, c, null)}`);
});

test('a picture whose runs add their shapes up where they are reads them so, and none of their series: the same numbers, set against a run kept as well', () => {
	// The page's runs add a shape's series up where the run is (`groupSums` in
	// ../src/ui/app.js), and a picture handed one asks for a sum a shape rather
	// than reading the series: on an assessment those were a quarter of a
	// gigabyte a run, kept on the page. Here a sum is the series added up in
	// the order its group lists them, as the worker adds them up.
	const summing = (run) => {
		const asked = [];
		return {
			...run,
			asked,
			column: () => { throw new Error('a series of the run read'); },
			sums: (groups) => {
				asked.push(groups);
				return {
					values: groups.map((g) => {
						const o = new Float64Array(run.t.length);
						for (const i of g) {
							const c = run.column(i);
							for (let k = 0; k < o.length; k++) o[k] += c[k];
						}
						return o;
					}),
					waiting: false,
				};
			},
		};
	};
	const same = (a, b) => a.size === b.size && [...a].every(([id, v]) => v.every((x, k) => Object.is(x, b.get(id)[k])));
	for (const against of ['none', 'kept']) {
		for (const per of ['amount', 'volume']) {
			const byColumn = site({ against, per });
			const kept = summing(keptRun());
			const view = site({ against, per, results: summing(byColumn.cfg.results), beside: [kept] });
			assert(same(view.values, byColumn.values) && view.waiting === byColumn.waiting, `${against}, ${per}: not the numbers read series by series`);
			assert(view.cfg.results.asked.length === 1 && json(view.cfg.results.asked[0]) === '[[0],[1],[2]]', json(view.cfg.results.asked));
			if (against === 'kept') {
				// The run kept asked for its shapes' sums, its series found by name in it.
				assert(same(view.kept.onto, byColumn.kept.onto) && json(kept.asked) === '[[[2],[1],[0]]]' && json(view.kept.groups) === '[[2],[1],[0]]', json(kept.asked));
			} else {
				assert(!kept.asked.length);
			}
		}
	}
	// A sum not here yet: the shapes empty until it is, as a series on its way leaves them.
	const late = site({ against: 'none', results: { ...site().cfg.results, column: () => { throw new Error('a series read'); }, sums: () => ({ values: null, waiting: true }) } });
	assert(late.waiting && [...late.values.values()].every((v) => v.every(Number.isNaN)));
});

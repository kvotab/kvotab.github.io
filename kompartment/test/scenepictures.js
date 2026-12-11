/**
 * Pictures of a scene for print: the most each shape holds over the run, when
 * it holds it, and the scene at several times side by side (`SCENE_SHOWS` in
 * ../src/domain/apps.js). The arithmetic -- a shape's peak, the output times
 * nearest those named, the scale a time is placed on, where each picture of a
 * strip goes -- and the view's reading of a run each way, as it says it and as
 * it paints it (../src/ui/sceneview.js, ../src/ui/scenepaint.js).
 *
 * What is drawn on a page -- a Scene part each way, the pointer's words on a
 * strip, the picture saved -- is checked in a browser:
 * resources/tests/site/test-chrome-kompartment-scene-pictures.py.
 *
 *   node test/run.js "scene pictures:"      the part the suite runs
 */

import { readFileSync } from 'node:fs';
import * as apps from '../src/domain/apps.js';
import * as sg from '../src/domain/scenegeom.js';
import * as sc from '../src/domain/scenes.js';
import * as sv from '../src/domain/scenevalues.js';
import { OUTSIDE } from '../src/sim/flows.js';
import * as H from '../src/ui/holdings.js';
import {
	washOf, viewport, footOf, paintScene, panelsOf, PANEL_HEAD,
} from '../src/ui/scenepaint.js';
import { arrowRoutes, arrowsAt, peakStep } from '../src/ui/scenearrows.js';
import { SceneView, pictureLabel } from '../src/ui/sceneview.js';
import { SvgCanvas } from '../src/ui/svgcanvas.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`scene pictures: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

function close(a, b, tol, msg) {
	assert(Math.abs(a - b) <= tol, `${msg ?? 'not close'}: ${a} against ${b}`);
}

/** The colours a picture is painted in, as a page would give them. */
function colours() {
	return {
		surface: '#ffffff', sunken: '#eeeeee', text: '#000000', muted: '#555555', faint: '#888888', line: '#999999', grid: '#e5e5e5',
		select: '#2a78d6', danger: '#b3261e', shapes: Object.fromEntries(sc.SCENE_COLOURS.map((n) => [n, '#336699'])),
		ramp: H.rampOf(H.RAMP_STOPS), when: H.rampOf(H.WHEN_STOPS), diff: H.rampOf(H.DIFF_STOPS), font: 'sans-serif',
	};
}

/** OKLab's lightness of a colour `#rrggbb`: what a ramp is to rise or fall by. */
function lightness(hex) {
	const lin = [1, 3, 5].map((i) => {
		const c = parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	const [r, g, b] = lin;
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return {
		L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
	};
}

/**
 * The view of a scene, as a page has it once shown a run -- without the page:
 * a run of four output times, of one nuclide, on three shapes in a row and a
 * road that shows nothing. The vault holds the most at the start, the rock at
 * the third time, and the soil never anything.
 */
function site(shows, times = [], more = {}) {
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
		shows, times, results: { t, outputs, column: (i) => columns[i] }, timeUnit: 'year', name: 'Site', clock: null, ...more,
	};
	const view = Object.create(SceneView.prototype);
	Object.assign(view, {
		state: {}, cfg, items: sg.pictureOf(shapes, cfg.view, cfg.cut), frame: sg.frameOf(shapes, cfg.view),
		values: null, times: 0, playing: false, timer: 0, hover: null, frameK: null, saving: '', told: '',
		flows: null, shown: null, routes: [], arrowScale: H.scaleFor(0), arrowPlaces: null, arrowsFor: '', drawnArrows: [], hidden: 0, hoverArrow: null,
		mode: 'time', peaks: null, whenScale: H.timeScaleFor(null), steps: [], panels: [], hoverK: null,
		places: null, placedFor: '', colours: colours(), readout: { textContent: '' },
		// A field of the class, which a view made without its constructor has not got.
		wordsOf: (shape) => ({ name: pictureLabel(shape), valued: !!shape.series?.length }),
	});
	view.read();
	return view;
}

const texts = (out) => [...out.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
const paths = (out) => [...out.matchAll(/<path ([^>]*)\/>/g)].map((m) => m[1]);
const count = (list, item) => list.filter((x) => x === item).length;

// --- the arithmetic ---------------------------------------------------------------------

test('a shape’s peak is the largest number it comes to, at the first time it comes to it; the output times drawn are those nearest the times named', () => {
	const at = (v) => {
		const p = sv.peakOf(v);
		return [Number.isNaN(p.value) ? 'NaN' : p.value, p.k];
	};
	assert(json(at([1, 5, 3, 5])) === '[5,1]', json(at([1, 5, 3, 5])));
	// The largest number, as a Value part's peak is, not the largest size: below nought, the nearest to it.
	assert(json(at(Float64Array.from([-3, -1, -2]))) === '[-1,1]');
	// Only the times that are numbers count, and infinity is none.
	assert(json(at([NaN, 2, Infinity, -Infinity, 2])) === '[2,1]');
	assert(json(at([])) === '["NaN",-1]' && json(at(null)) === '["NaN",-1]' && json(at([NaN, NaN])) === '["NaN",-1]');
	const peaks = sv.scenePeaks(new Map([['a', [0, 4, 2]], ['b', [7, 1, 0]]]));
	assert(json([...peaks]) === '[["a",{"value":4,"k":1}],["b",{"value":7,"k":0}]]' && sv.scenePeaks(null).size === 0, json([...peaks]));

	const t = [0, 10, 100, 1000];
	assert(json(sv.nearestSteps(t, [90, 1e6, -5, 11])) === '[2,3,0,1]', json(sv.nearestSteps(t, [90, 1e6, -5, 11])));
	// Two named nearest one time are one picture, and a time halfway between two is drawn at the earlier.
	assert(json(sv.nearestSteps(t, [100, 99, 101])) === '[2]' && json(sv.nearestSteps(t, [55])) === '[1]');
	assert(json(sv.nearestSteps(t, [NaN, Infinity, null, '5'])) === '[]' && json(sv.nearestSteps([], [1])) === '[]'
		&& json(sv.nearestSteps(null, [1])) === '[]' && json(sv.nearestSteps(t, null)) === '[]');
});

test('the scale a time of a peak is placed on: the run from end to end, evenly, or in decades from its first time after nought', () => {
	const t = [0, 10, 100, 1000];
	assert(json(H.timeScaleFor(t, 'log6')) === json({ from: 10, to: 1000, log: true, empty: false, before: true }), json(H.timeScaleFor(t, 'log6')));
	assert(json(H.timeScaleFor(t)) === json(H.timeScaleFor(t, 'log6')), 'the scale a part starts on is not the logarithmic one');
	assert(json(H.timeScaleFor(t, 'linear')) === json({ from: 0, to: 1000, log: false, empty: false, before: false }));
	assert(json(H.timeScaleFor([5, 50], 'log3')) === json({ from: 5, to: 50, log: true, empty: false, before: false }));
	// Too few times after nought for decades: evenly, from the first.
	assert(json(H.timeScaleFor([0, 7], 'log6')) === json({ from: 0, to: 7, log: false, empty: false, before: false }));
	assert(json(H.timeScaleFor([-10, -5], 'log6')) === json({ from: -10, to: -5, log: false, empty: false, before: false }));
	// A run of one time, or of none, has no scale of times.
	assert(H.timeScaleFor([0, 0], 'log6').empty && H.timeScaleFor([3], 'linear').empty && H.timeScaleFor([3]).empty
		&& H.timeScaleFor(null).empty && H.timeScaleFor([]).empty);
	const log = H.timeScaleFor(t, 'log6');
	const lin = H.timeScaleFor(t, 'linear');
	const on = (s, v) => H.positionInTime(s, v);
	close(on(log, 100), 0.5, 1e-12, 'a hundred years is not halfway from ten to a thousand');
	// Before the first time after nought is the foot of the scale, after the last its top.
	assert(on(log, 10) === 0 && on(log, 0) === 0 && on(log, 5) === 0 && on(log, 1000) === 1 && on(log, 1e5) === 1);
	assert(on(lin, 250) === 0.25 && on(lin, -1) === 0 && on(lin, 2000) === 1 && on(lin, 0) === 0);
	assert(on(log, NaN) === null && on(log, null) === null && on(log, undefined) === null && on(log, Infinity) === null);
	assert(on(H.timeScaleFor([3]), 3) === 0 && on(H.timeScaleFor([3]), NaN) === null);
});

test('an arrow on a picture of peaks is drawn at the time it carries the most, either way, and one with no such time is not drawn', () => {
	assert(peakStep([1, -5, 3]) === 1 && peakStep([2, -2]) === 0 && peakStep([NaN, 0, 0]) === 1, json([peakStep([1, -5, 3]), peakStep([2, -2])]));
	assert(peakStep([]) === -1 && peakStep(null) === -1 && peakStep([NaN, Infinity]) === -1);
	const s = (...v) => Float64Array.from(v);
	const there = { from: 'a', to: 'b', series: s(1, 1, 6, NaN), lines: ['There'], others: [] };
	const back = { from: 'b', to: 'a', series: s(1, 3, 0, 0), lines: ['Back'], others: [] };
	const out = { from: 'b', to: null, series: s(10, 0, 2, 1), lines: ['Away'], others: [OUTSIDE] };
	const net = arrowRoutes({ arrows: [there, back, out] }, 'net', ['a', 'b']);
	assert(json(net.map((r) => r.key)) === '["a>b","b>"]', json(net.map((r) => r.key)));
	const lay = new Map([
		['a>b', { c: [100, 100], u: [1, 0], gap: 0, points: null }],
		['b>', { c: [200, 50], u: [0, -1], gap: 0, points: null }],
	]);
	const scale = H.scaleFor(10, 'linear');
	const peaks = arrowsAt(net, lay, (route) => peakStep(route.series), scale);
	// a to b carries the most at the third time, 6 net; what leaves b, at the first, 10.
	assert(json(peaks.map((d) => [d.key, d.value])) === '[["a>b",6],["b>",10]]', json(peaks.map((d) => [d.key, d.value])));
	// Each as it is drawn at its own time on a picture of that time.
	assert(json(peaks[0]) === json(arrowsAt(net, lay, 2, scale).find((d) => d.key === 'a>b'))
		&& json(peaks[1]) === json(arrowsAt(net, lay, 0, scale).find((d) => d.key === 'b>')));
	assert(arrowsAt(net, lay, () => -1, scale).length === 0 && arrowsAt(net, lay, () => NaN, scale).length === 0);
});

test('a strip of pictures is laid out in as many columns as make each picture largest, in the order its times are named', () => {
	assert(json(panelsOf(0, 1, 800, 600)) === '[]' && json(panelsOf(-1, 1, 800, 600)) === '[]');
	assert(json(panelsOf(1, 1.5, 400, 300)) === json([{ x: 0, y: 0, w: 400, h: 300 }]));
	// Four of a scene twice as wide as it is high, under a line and over a foot: two by two.
	assert(json(panelsOf(4, 2, 800, 600, { head: 20, foot: 26 })) === json([
		{ x: 0, y: 20, w: 396, h: 273 }, { x: 404, y: 20, w: 396, h: 273 },
		{ x: 0, y: 301, w: 396, h: 273 }, { x: 404, y: 301, w: 396, h: 273 },
	]), json(panelsOf(4, 2, 800, 600, { head: 20, foot: 26 })));
	// Three of a tall one in a wide strip: in one row.
	assert(json(panelsOf(3, 0.5, 900, 300).map((p) => [p.x, p.y, p.w, p.h])) === '[[0,0,294,300],[302,0,294,300],[604,0,294,300]]');
	// A scene of no proportions is laid out as a square one.
	assert(json(panelsOf(3, NaN, 900, 300)) === json(panelsOf(3, 1, 900, 300)) && json(panelsOf(3, 0, 900, 300)) === json(panelsOf(3, 1, 900, 300)));
	// However many and whatever the scene: each the same size, on whole pixels,
	// in the room, on none of the others, along a row and then down.
	for (let n = 1; n <= apps.MAX_SCENE_TIMES; n++) {
		for (const aspect of [0.3, 4 / 3, 5]) {
			const ps = panelsOf(n, aspect, 640, 480, { head: 20, foot: 48 });
			const said = `${n} of ${aspect}: ${json(ps)}`;
			assert(ps.length === n && ps.every((p) => p.w === ps[0].w && p.h === ps[0].h && [p.x, p.y, p.w, p.h].every(Number.isInteger)), said);
			assert(ps.every((p) => p.x >= 0 && p.x + p.w <= 640 && p.y >= 20 && p.y + p.h <= 480 - 48), said);
			for (let i = 0; i < n; i++) {
				for (let j = i + 1; j < n; j++) {
					const a = ps[i];
					const b = ps[j];
					assert(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${said}: ${i} on ${j}`);
				}
			}
			for (let i = 1; i < n; i++) assert(ps[i].y > ps[i - 1].y || (ps[i].y === ps[i - 1].y && ps[i].x > ps[i - 1].x), said);
		}
	}
	// The room over each is the room its time is written in.
	assert(PANEL_HEAD === 20);
});

test('a key of times is told its ends and its colours and painted in them; the ramps of times and of differences are the stylesheet’s', () => {
	const c = colours();
	const svg = new SvgCanvas(800, 600);
	const port = viewport([0, 0, 100, 50], 800, 600);
	const key = {
		scale: H.timeScaleFor([0, 10, 100, 1000], 'log6'), title: 'Time of the peak · year', tints: c.when, low: '≤ 10', top: '1000',
	};
	const foot = footOf(svg, 800, { colours: c, bar: false, key, port });
	assert(foot.key.low === '≤ 10' && foot.key.top === '1000' && foot.key.tints === c.when && foot.key.title === 'Time of the peak · year', json(foot.key));
	// A key of amounts says its own ends, and is in the ramp of amounts.
	const amounts = footOf(svg, 800, { colours: c, bar: false, key: { scale: H.scaleFor(1000, 'log6'), title: 'x' }, port });
	assert(amounts.key.low === '≤ 0.001' && amounts.key.top === '1000' && amounts.key.tints === null, json(amounts.key));
	// A key over a run of one time is not drawn.
	assert(footOf(svg, 800, { colours: c, bar: false, key: { ...key, scale: H.timeScaleFor([5]) }, port }).key === null);
	paintScene(svg, 800, 600, {
		items: [], port, colours: c, look: () => ({}), bar: false, view: 'plan', key, foot,
	});
	const out = svg.toSVG();
	const steps = paths(out).filter((p) => /stroke="none"/.test(p));
	assert(steps.length === 40 && new RegExp(`fill="${c.when[0].fill}"`).test(steps[0]) && new RegExp(`fill="${c.when[c.when.length - 1].fill}"`).test(steps[39]),
		`${steps.length} steps, from ${steps[0]} to ${steps[39]}`);
	assert(!steps.some((p) => new RegExp(`fill="${c.ramp[c.ramp.length - 1].fill}"`).test(p)), 'a key of times is painted in the ramp of amounts');
	assert(json(texts(out)) === json(['Time of the peak · year', '≤ 10', '1000']), json(texts(out)));

	// The ramp of times has the five lightnesses of the ramp of amounts, in a
	// hue of its own; a difference falls to a grey with no hue and rises again,
	// in equal steps either side. Where the page gives no colours, these.
	const Ls = (list) => list.map((hex) => lightness(hex).L);
	const amountL = Ls(H.RAMP_STOPS);
	const whenL = Ls(H.WHEN_STOPS);
	for (let i = 0; i < 5; i++) close(whenL[i], amountL[i], 0.02, `step ${i + 1} of the ramp of times`);
	for (let i = 1; i < 5; i++) assert(whenL[i] < whenL[i - 1], 'the ramp of times does not darken');
	const diffL = Ls(H.DIFF_STOPS);
	assert(diffL[0] < diffL[1] && diffL[1] < diffL[2] && diffL[2] > diffL[3] && diffL[3] > diffL[4], json(diffL));
	close(diffL[0], diffL[4], 0.03, 'the arms of a difference end apart in lightness');
	close(diffL[1], diffL[3], 0.03, 'the arms of a difference step apart in lightness');
	const mid = lightness(H.DIFF_STOPS[2]);
	assert(Math.hypot(mid.a, mid.b) < 0.005, 'the middle of a difference has a hue');
	assert(lightness(H.DIFF_STOPS[0]).b < -0.05 && lightness(H.DIFF_STOPS[4]).a > 0.05, 'less is not blue, or more is not red');
	assert(json(H.rampOf(['not a colour'], H.WHEN_STOPS)) === json(H.rampOf(H.WHEN_STOPS))
		&& json(H.rampOf([], H.DIFF_STOPS)) === json(H.rampOf(H.DIFF_STOPS)) && json(H.rampOf(null)) === json(H.rampOf(H.RAMP_STOPS)));

	// The stylesheet's are these, light and dark, for the page and for every look of an app.
	const css = src('../css/app.css');
	for (const [name, stops] of [['when', H.WHEN_STOPS], ['diff', H.DIFF_STOPS]]) {
		const sets = [...css.matchAll(new RegExp(`(?:\\t+--${name}-[1-5]: #[0-9a-f]{6};\\n){5}`, 'g'))]
			.map((m) => [...m[0].matchAll(/: (#[0-9a-f]{6});/g)].map((x) => x[1]));
		assert(sets.length === 5, `${sets.length} sets of --${name}`);
		assert(json(sets[0]) === json(stops), `--${name} on a light page is not what the painter falls back on: ${json(sets[0])}`);
		assert(sets[1].join() === sets[2].join() && sets[3].join() === sets[0].join() && sets[4].join() === sets[1].join() && sets[0].join() !== sets[1].join(),
			`--${name}: ${json(sets)}`);
		// On a dark ground the least is the darkest, as the ground is.
		const dark = Ls(sets[1]);
		if (name === 'when') for (let i = 1; i < 5; i++) assert(dark[i] > dark[i - 1], `the dark ramp of times does not lighten: ${json(dark)}`);
		else assert(dark[2] < dark[1] && dark[1] < dark[0] && dark[2] < dark[3] && dark[3] < dark[4], `the dark ramp of differences: ${json(dark)}`);
	}
	const paint = src('../src/ui/scenepaint.js');
	assert(/when: rampOf\(\[1, 2, 3, 4, 5\]\.map\(\(i\) => v\(`--when-\$\{i\}`, ''\)\), WHEN_STOPS\)/.test(paint)
		&& /diff: rampOf\(\[1, 2, 3, 4, 5\]\.map\(\(i\) => v\(`--diff-\$\{i\}`, ''\)\), DIFF_STOPS\)/.test(paint), 'the painter does not read the two ramps');
});

// --- the view -----------------------------------------------------------------------------

test('a scene at the time on show, at its peaks, and at the times of its peaks: the number each shape is drawn by and the colour it is drawn in', () => {
	const time = site('time');
	assert(time.mode === 'time' && !time.still() && time.k === 2 && time.peaks === null, json([time.mode, time.k]));
	assert(time.numberOf('vault') === 100 && time.numberOf('rock') === 400 && time.numberOf('vault', 0) === 1000 && time.numberOf('road') === undefined);

	const peak = site('peak');
	assert(peak.mode === 'peak' && peak.still() && peak.peaks.size === 3, json([peak.mode, peak.peaks && [...peak.peaks]]));
	// The peaks are on the scale of the whole run, the one the times are on.
	assert(json(peak.scale) === json(time.scale) && peak.scale.top === 1000);
	assert(peak.numberOf('vault') === 1000 && peak.numberOf('rock') === 400 && peak.numberOf('soil') === 0 && peak.numberOf('road') === undefined);
	// Whatever the time on show.
	peak.state.k = 3;
	assert(peak.numberOf('rock') === 400 && peak.numberOf('rock', 0) === 400);

	const when = site('peak_time');
	assert(when.mode === 'peak_time' && when.still() && json(when.whenScale) === json(H.timeScaleFor([0, 10, 100, 1000], 'log6')));
	// The time each first comes to its most; none for a shape never above nought.
	assert(when.numberOf('vault') === 0 && when.numberOf('rock') === 100 && Number.isNaN(when.numberOf('soil')) && when.numberOf('road') === undefined);

	const c = colours();
	const looks = (view) => Object.fromEntries(view.cfg.shapes.map((s) => [s.id, view.lookOf()(s)]));
	const at = (ramp, p) => H.tintAt(ramp, p).fill;
	const t = looks(time);
	assert(t.vault.fill === at(c.ramp, H.positionOn(time.scale, 100)) && t.rock.fill === at(c.ramp, H.positionOn(time.scale, 400))
		&& t.vault.value === '100', json(t.vault));
	const p = looks(peak);
	assert(p.vault.fill === at(c.ramp, 1) && p.rock.fill === at(c.ramp, Math.log10(400 / 1e-3) / 6) && p.soil.fill === at(c.ramp, 0)
		&& p.vault.value === '1000' && p.rock.value === '400', json(p));
	// Times on the ramp of times: the vault's at the foot, the rock's halfway, in decades from ten years to a thousand.
	const w = looks(when);
	assert(w.vault.fill === at(c.when, 0) && w.rock.fill === at(c.when, 0.5) && w.vault.value === '0' && w.rock.value === '100', json(w));
	assert(w.soil.dashed === true && w.soil.fill === c.surface && w.soil.value === '', 'a shape never above nought has a time of its peak');
	assert(w.road.fill === washOf(c.faint, c.surface, 0.16) && !w.road.dashed && w.road.fill === t.road.fill);
	// The ramp of times is none of the ramp of amounts.
	assert(w.rock.fill !== at(c.ramp, 0.5) && !c.ramp.some((x) => x.fill === w.rock.fill));
});

test('what a still picture is of, in its strip, its caption and its key; and what is said of a shape pointed at', () => {
	const time = site('time');
	const peak = site('peak');
	const when = site('peak_time');
	const strip = site('times', [10, 1000, 999]);
	assert(json([time, peak, when, strip].map((v) => v.whenText())) === '["100 year","Peak over the run","Time of the peak","At 2 times"]',
		json([time, peak, when, strip].map((v) => v.whenText())));
	assert(json([time, peak, when, strip].map((v) => v.caption())) === json([
		'Site · Plan · 100 year · A', 'Site · Plan · peak over the run · A', 'Site · Plan · time of the peak · A', 'Site · Plan · at 2 times · A',
	]), json([time, peak, when, strip].map((v) => v.caption())));
	assert(time.timeText(3) === '1000 year' && strip.timeText(1) === '10 year');

	// The key: of amounts, of peaks, or of times on the ramp of times, told its ends.
	assert(json(time.keyOf()) === json({ scale: time.scale, title: 'A · Bq' }) && json(peak.keyOf()) === json({ scale: peak.scale, title: 'Peak · A · Bq' }));
	const key = when.keyOf();
	assert(key.scale === when.whenScale && key.title === 'Time of the peak · year' && key.tints === when.colours.when && key.low === '≤ 10' && key.top === '1000',
		json(key));
	const even = site('peak_time', [], { scale: 'linear' }).keyOf();
	assert(even.low === '0' && even.top === '1000' && !even.scale.log, json(even));
	assert(site('peak', [], { key: false }).keyOf() === null && site('peak_time', [], { key: false }).keyOf() === null);

	// What is said of a shape pointed at.
	const shape = (id) => time.cfg.shapes.find((s) => s.id === id);
	assert(time.shapeText(shape('rock')) === 'Rock: 400 Bq' && time.shapeText(shape('road')) === 'Road: shows nothing', time.shapeText(shape('rock')));
	assert(peak.shapeText(shape('rock')) === 'Rock: at most 400 Bq, at 100 year' && peak.shapeText(shape('soil')) === 'Soil: at most 0 Bq, at 0 year',
		peak.shapeText(shape('rock')));
	assert(when.shapeText(shape('vault')) === 'Vault: at most 1000 Bq, at 0 year' && when.shapeText(shape('soil')) === 'Soil: nothing above nought at any time',
		when.shapeText(shape('soil')));
	// In a strip, at the time of the picture the pointer is on.
	strip.hoverK = 3;
	assert(strip.shapeText(shape('rock')) === 'Rock at 1000 year: 20 Bq', strip.shapeText(shape('rock')));
	strip.hover = 'vault';
	strip.say();
	assert(strip.readout.textContent === 'Vault at 1000 year: 1 Bq', strip.readout.textContent);
});

test('the times of a strip are the output times nearest those its part names, each once; a part that names none draws the time on show', () => {
	const strip = site('times', [10, 1000, 999]);
	assert(strip.mode === 'times' && json(strip.steps) === '[1,3]' && strip.still(), json([strip.mode, strip.steps]));
	const none = site('times', []);
	assert(none.mode === 'time' && json(none.steps) === '[]' && !none.still());
	const one = site('times', [5]);
	assert(one.mode === 'times' && json(one.steps) === '[0]');
	// Of no run, nothing to draw: the time on show, as it was.
	const empty = site('times', [10], { results: { t: [], outputs: [], column: () => null } });
	assert(empty.mode === 'time' && json(empty.steps) === '[]');
	// Each other way stands still too, and a part that says nothing is at the time on show.
	assert(site('peak').still() && site('peak_time').still() && !site(undefined).still() && site(undefined).mode === 'time');
});

test('a strip of the scene at several times: a picture of each time named, side by side on one scale, each with its time over it, and one foot under them all', () => {
	const view = site('times', [10, 1000, 999]);
	const c = view.colours;
	const svg = new SvgCanvas(800, 600);
	// What its pictures made of their arrows: none, of a part that draws none.
	const tally = view.paintStrip(svg, 800, 600, { print: true });
	const out = svg.toSVG({ background: c.surface, title: view.caption() });
	assert(tally === null && !/NaN|undefined|Infinity/.test(out), 'the strip has a number that is none');
	assert(!/Gradient|clip-path|opacity/.test(out), 'the strip uses what a report’s reader may not draw');
	const words = texts(out);
	// The time of each picture once, in the order named; the line over them all, the directions, the bar and the key once.
	assert(words.indexOf('10 year') >= 0 && words.indexOf('10 year') < words.indexOf('1000 year') && count(words, '10 year') === 1 && count(words, '1000 year') === 1,
		json(words));
	assert(count(words, 'Site · Plan · at 2 times · A') === 1 && count(words, 'A · Bq') === 1 && count(words, 'N') === 1 && count(words, 'E') === 1
		&& count(words, '≤ 0.001') === 1, json(words));
	// The shapes of each picture at that picture's time, on the one scale; the road that shows nothing as it always is.
	const filled = paths(out).filter((p) => /fill-rule="evenodd"/.test(p));
	assert(filled.length === 2 * view.items.length, `${filled.length} shapes painted`);
	const held = { 1: { vault: 500, rock: 40, soil: 0 }, 3: { vault: 1, rock: 20, soil: 0 } };
	const expected = [1, 3].flatMap((k) => view.items.map(({ shape }) => (shape.series
		? H.tintAt(c.ramp, H.positionOn(view.scale, held[k][shape.id])).fill
		: washOf(c.faint, c.surface, 0.16))));
	assert(json(filled.map((p) => /fill="(#[0-9a-f]{6})"/.exec(p)[1])) === json(expected), json(filled.map((p) => /fill="(#[0-9a-f]{6})"/.exec(p)[1])));
	// One key: forty steps, not forty a picture.
	assert(paths(out).filter((p) => /stroke="none"/.test(p) && !/fill-rule/.test(p)).length === 40);
	// The time on show is where it was, and nothing of the screen's is kept of a picture to keep.
	assert(view.frameK === null && view.k === 2 && view.panels.length === 0);

	// On the screen: where each picture is, its time, and how its metres fall on it, for what the pointer is on.
	const screen = new SvgCanvas(800, 400);
	view.panels = [];
	view.paintStrip(screen, 800, 400);
	const [a, b] = view.panels;
	assert(view.panels.length === 2 && a.k === 1 && b.k === 3 && a.y === 0 && b.x > a.x + a.w - 1 && a.w === b.w, json(view.panels.map((p) => [p.x, p.y, p.w, p.h, p.k])));
	// The vault's middle, on each picture, is the vault.
	for (const p of view.panels) {
		const x = p.port.x(0);
		const y = p.port.y(0);
		assert(x > 0 && x < p.w && y > PANEL_HEAD && y < p.h, json([x, y, p]));
		assert(p.arrows.length === 0);
	}
	// The second picture is painted where it is: each of its shapes moved across by as much.
	const moved = paths(screen.toSVG()).filter((p) => /fill-rule="evenodd"/.test(p));
	assert(moved.slice(0, 4).every((p) => !/transform=/.test(p)) && moved.slice(4).every((p) => p.includes(`transform="matrix(1 0 0 1 ${b.x} ${b.y})"`)),
		json(moved.slice(3, 5)));
	// And painted where the pointer takes it to be, in the room under its time -- the room the foot's
	// scale bar is reckoned for: top and bottom where its panel's metres fall.
	const ys = (list) => list.flatMap((p) => [...p.matchAll(/[ML] (-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2])));
	for (const [p, list] of [[a, moved.slice(0, 4)], [b, moved.slice(4)]]) {
		const room = viewport(view.frame, p.w, p.h, { head: PANEL_HEAD });
		const [, low, , high] = view.frame;
		assert(p.port.s === room.s && p.port.y(high) === room.y(high) && p.port.y(low) === room.y(low),
			json([p.port.s, room.s, p.port.y(high), room.y(high)]));
		const top = Math.min(...view.items.map((it) => p.port.y(it.box[3])));
		const bottom = Math.max(...view.items.map((it) => p.port.y(it.box[1])));
		const got = ys(list);
		assert(top > PANEL_HEAD && Math.abs(Math.min(...got) - top) < 0.011 && Math.abs(Math.max(...got) - bottom) < 0.011,
			json([Math.min(...got), top, Math.max(...got), bottom]));
	}
	// No line over the strip on the screen: the time is the strip's own words.
	assert(!texts(screen.toSVG()).includes('Site · Plan · at 2 times · A'));
});

test('an arrow on a picture of peaks is drawn at its own peak, as wide as the most it carries, and on a picture at a time at that time', () => {
	const reading = { arrows: [{ from: 'vault', to: 'rock', series: Float64Array.from([1, 5, 2, 0]), lines: ['Seep'], others: [] }] };
	const drawn = (shows) => {
		const view = site(shows, [], { arrows: 'net' });
		view.routes = arrowRoutes(reading, 'net', ['vault', 'rock', 'soil', 'road']);
		view.shown = { unit: 'Bq' };
		view.arrowScale = H.scaleFor(5, 'log6');
		const m = view.model(new SvgCanvas(800, 600), 800, 600, { print: true });
		return m.arrows.map((a) => [a.key, a.value, a.width]);
	};
	const peak = drawn('peak');
	const now = drawn('time');
	// The time on show is the third: two then, five at the peak.
	assert(peak.length === 1 && now.length === 1 && peak[0][1] === 5 && now[0][1] === 2 && peak[0][2] > now[0][2], json([peak, now]));
});

test('an arrow on a picture of peaks is said at its own peak, and on a strip at the time of the picture it is pointed at on', () => {
	const reading = { arrows: [{ from: 'vault', to: 'rock', series: Float64Array.from([1, 5, 2, 0]), lines: ['Seep'], others: [] }] };
	const [route] = arrowRoutes(reading, 'net', ['vault', 'rock', 'soil', 'road']);
	const of = (shows, times) => {
		const view = site(shows, times, { arrows: 'net' });
		view.routes = [route];
		view.shown = { unit: 'Bq' };
		view.hoverArrow = route.key;
		view.say();
		return view.readout.textContent;
	};
	assert(of('peak') === 'Vault → Rock: 5 Bq/year, by Seep, at its most at 10 year', of('peak'));
	assert(of('time') === 'Vault → Rock: 2 Bq/year, by Seep', of('time'));
	const strip = site('times', [100, 1000], { arrows: 'net' });
	Object.assign(strip, {
		routes: [route], shown: { unit: 'Bq' }, hoverArrow: route.key, hoverK: 3,
	});
	strip.say();
	assert(strip.readout.textContent === 'At 1000 year: Vault → Rock: 0 Bq/year, by Seep', strip.readout.textContent);
	// A picture of when the peaks fall reads no arrows: it has no one time to draw them at.
	const asked = [];
	const when = site('peak_time', [], { arrows: 'net' });
	when.cfg.results.flows = (...args) => { asked.push(args); return { data: null, pending: true }; };
	when.read();
	assert(asked.length === 0 && when.routes.length === 0 && when.flows === null);
	const peaks = site('peak', [], { arrows: 'net' });
	peaks.cfg.results.flows = (...args) => { asked.push(args); return { data: null, pending: true }; };
	peaks.read();
	assert(asked.length === 1 && peaks.flows?.pending === true);
});

// --- the part and the page ----------------------------------------------------------------------

test('a Scene part is drawn at the time on show, at several times, at its peaks or by when they fall; the designer offers the four, and the page’s time leaves the still ones be', () => {
	const widgets = src('../src/ui/appwidgets.js');
	assert(/arrows: c\.arrows,\n(?:\t+\/\/[^\n]*\n)?\t+shows: c\.shows,\n\t+times: c\.times,/.test(widgets), 'the part is not told when it is drawn at');
	const designer = src('../src/ui/appdesigner.js');
	assert(/row\('When', choice\('shows', \[\['time', 'at the time on show'\], \['times', 'at several times, side by side'\],\s+\['peak', 'at the peak over the run'\], \['peak_time', 'the time of the peak'\]\], c\.shows,\s+\(v\) => patch\(c, \{ shows: v \}\)\), info\('scene-when'\)\)\);/.test(designer),
		'the designer does not offer the four');
	assert(/if \(c\.shows === 'times'\) \{\s+out\.push\(row\('Times', textBox\('times', \(c\.times \?\? \[\]\)\.join\(', '\),/.test(designer), 'the times are not asked for, or asked for always');
	assert(/patch\(c, \{ times \}, 'choose the times of a scene'\);[\s\S]{0,80}placeholder: `up to \$\{apps\.MAX_SCENE_TIMES\} \(\$\{unit\}\)`/.test(designer));
	// A still one is not opened at a time, and is not one of the parts the page's time moves.
	assert(/if \(c\.shows !== 'time'\) \{\s+if \(timed\) out\.push\(el\('p', \{ className: 'hint appd-note' \}, 'It stands still: the page’s Time slider does not move it\.'\)\);\s+\} else if \(timed\) \{/.test(designer),
		'a still scene is opened at a time');
	assert(/else if \(c\.type === 'scene' && c\.shows !== 'time'\) continue;/.test(designer), 'a still scene is counted among what the page’s time moves');
	assert(/if \(c\.arrows !== 'none' && c\.shows === 'peak_time'\) \{\s+out\.push\(el\('p', \{ className: 'hint appd-note' \}, 'A picture of when the peaks fall draws no arrows/.test(designer));
	// Its (i) leads to the Guide, which says what each is.
	const info = src('../src/ui/appinfo.js');
	const start = info.indexOf("case 'scene-when':");
	const topic = info.slice(start, info.indexOf('case ', start + 5));
	assert(start >= 0 && /more: 'At several times, and at the peak'/.test(topic), 'the (i) has no topic, or leads nowhere');
	for (const words of ['at the time on show', 'at several times', 'at the peak over the run', 'the time of the peak']) {
		assert(topic.toLowerCase().includes(words), `the (i) says nothing of ${words}`);
	}
	const guide = src('../GUIDE.md');
	assert(/^### At several times, and at the peak$/m.test(guide) && /\| \*\*When\*\* \|/.test(guide), 'the Guide says nothing of when a scene is drawn at');
	// The view: a still picture has no slider and no play button, and no moving picture is made of it.
	const view = src('../src/ui/sceneview.js');
	assert(/const timed = !!cfg\?\.clock \|\| this\.still\(\);/.test(view) && /if \(kind === 'gif' && this\.still\(\)\) return null;/.test(view));
	// Each picture of a strip is painted by the routine that paints one at the time on show, flat or in three dimensions.
	assert(/const m = this\.model\(ctx, p\.w, p\.h, \{ print, bare: true, caption: this\.timeText\(k\) \}\);\s+paintScene\(ctx, p\.w, p\.h, m\);/.test(view)
		&& /this\.paintSpace\(ctx, p\.w, p\.h, \{\s+print: true, ratio, bare: true, caption: this\.timeText\(k\),\s+\}\);/.test(view), 'a picture of a strip is painted by another routine');
	// A strip is saved as it stands, flat or in three dimensions.
	assert(/if \(strip\) return savePainted\(\{ \.\.\.pic, paint: \(ctx\) => \{ this\.paintStrip\(ctx, w, h, \{ print: true, ratio: pic\.scale \}\); \} \}\);/.test(view)
		&& /paint: strip\s+\? \(ctx\) => \{ this\.paintStrip\(ctx, w, h, \{ print: true, ratio: pic\.scale \}\); \}/.test(view), 'a strip is not saved as a strip');
	// A run being saved is given up when the part is drawn at another time.
	assert(/c\?\.key, c\?\.arrows, c\?\.shows,\s+c\?\.curve, c\?\.limit, c\?\.against\]\.join\('\|'\)/.test(view));
});

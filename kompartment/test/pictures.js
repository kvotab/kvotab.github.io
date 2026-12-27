/**
 * The pictures of a sample at one time -- a histogram, how much of it is over a
 * value, one series against another -- with the axes they are drawn on, what
 * the pointer reads off them, and a picture handed over, to a file or to the
 * clipboard. They are painted here on the surface a saved picture is written
 * through, and measured in what that has. In a browser:
 * resources/tests/site/test-chrome-kompartment-pictures.py.
 */

import {
	cumulativePoints, histogramTogether, histogram, describeSample, probabilityOf, shareBelow, stepsTo, valueAt,
} from '../src/domain/distribution.js';
import { lineFit } from '../src/domain/sensitivity.js';
import {
	axisOver, drawAxes, drawLimits, inkier, layOut, limitsOf, rangeOf, reaching, roomy, ticksAlong,
} from '../src/ui/plotaxes.js';
import { renderHistograms, shareText } from '../src/ui/histview.js';
import { equationOf, renderScatter, MOST_POINTS } from '../src/ui/scatterview.js';
import { logTicks, tickTexts } from '../src/ui/chart.js';
import { paint as paintDistribution } from '../src/ui/pdfeditor.js';
import { COPY, copyItem, handOver, pictureSpec } from '../src/ui/picture.js';
import { SvgCanvas } from '../src/ui/svgcanvas.js';
import { Part, onPage } from './asking.js';

const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };
const near = (a, b, by, what = '') => assert(Math.abs(a - b) <= by, `${what} ${a}, not ${b}`);
const same = (a, b, what = '') => assert(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`);

export const TESTS = [];
const test = (name, fn) => TESTS.push([`pictures: ${name}`, fn]);

/** The suite's worker, held where the sample is: see `simWorker` in ./run.js. */
let worker = null;
export function withWorker(simWorker) {
	worker = simWorker;
	return TESTS;
}

/** Numbers that look drawn, and are the same ones every time. */
function draws(seed = 7) {
	let s = seed;
	return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

const COLOURS = {
	surface: '#fff', text: '#010203', muted: '#555', faint: '#888', grid: '#eee', axis: '#999', accent: '#00f', band: '#00f2',
	series: ['#a00', '#0a0', '#00a', '#aa0', '#0aa', '#a0a', '#444', '#888'],
};

// --- the axes ------------------------------------------------------------------------

test('an axis has as many numbers as have room, never two that touch, whatever it runs over and however wide it is', () => {
	const wide = (s) => s.length * 6 + 10;
	const rnd = draws();
	const ranges = [[0, 1], [0, 400], [5.9e-5, 6.1e-5], [1e6, 1.2e7], [1, 1e9], [1e-12, 1e-3], [3e-6, 8e-6], [0.7, 1.3], [1e-30, 1], [2, 2.0001]];
	for (let i = 0; i < 300; i++) {
		const lo = 10 ** (12 * rnd() - 8);
		ranges.push([lo, lo * (1 + 10 ** (9 * rnd() - 3))]);
	}
	for (const [lo, hi] of ranges) {
		for (const log of [false, true]) {
			if (log && !(lo > 0)) continue;
			for (const px of [60, 130, 260, 1100]) {
				const axis = axisOver(lo, hi, log);
				const { ticks, texts } = ticksAlong(axis, px, wide);
				const what = `${lo} to ${hi}${log ? ', logarithmic' : ''}, ${px} px: ${texts.join(' ')}`;
				ticks.forEach((v, k) => {
					assert(v >= lo * (1 - 1e-9) - 1e-300 && v <= hi * (1 + 1e-9), `past an end, ${what}`);
					if (k) assert(axis.at(v) * px - wide(texts[k]) / 2 >= axis.at(ticks[k - 1]) * px + wide(texts[k - 1]) / 2 - 1e-6, `touching, ${what}`);
				});
				assert(new Set(texts).size === texts.length, `the same number twice, ${what}`);
				if (px >= 260) assert(ticks.length > 1, `no two numbers, ${what}`);
			}
		}
	}
	// The chart over time takes its numbers from the same place: a small part of a decade had one of them, or none.
	for (const [lo, hi] of [[1.2, 1.9], [150, 190], [1e-3, 1.2e-3], [5.9e-5, 6.1e-5], [2e5, 3.4e5], [0.02, 40], [1e-9, 1e4]]) {
		const numbers = tickTexts(logTicks(lo, hi), true);
		assert(numbers.length > 1 && new Set(numbers).size === numbers.length, `${lo} to ${hi}: ${numbers.join(' ')}`);
	}
	same(tickTexts(logTicks(1.2, 1.9), true), ['1.2', '1.3', '1.4', '1.5', '1.6', '1.7', '1.8', '1.9'], '1.2 to 1.9');
	same(tickTexts(logTicks(1e4, 1e8), true), ['1e4', '1e5', '1e6', '1e7', '1e8'].flatMap((d, k) => (k < 4 ? [d, `2${d.slice(1)}`, `5${d.slice(1)}`] : [d])), 'over decades');
	// A count has no half realisations.
	assert(ticksAlong(axisOver(0, 3), 200, () => 15, { whole: true }).ticks.every(Number.isInteger), 'halves of a realisation');
});

test('a value is where its axis says, and back, and a range keeps to what an axis can show', () => {
	for (const axis of [axisOver(2, 50), axisOver(2, 50, true)]) {
		near(axis.at(2), 0, 1e-12);
		near(axis.at(50), 1, 1e-12);
		for (const f of [0.1, 0.5, 0.9]) near(axis.at(axis.from(f)), f, 1e-12);
	}
	near(axisOver(1, 100, true).from(0.5), 10, 1e-9, 'halfway along two decades');
	same(rangeOf([[3, NaN, 1], [7]]), { lo: 1, hi: 7 }, 'over the columns');
	same(rangeOf([[0, -2, 5, 9]], true), { lo: 5, hi: 9 }, 'what has a logarithm');
	assert(rangeOf([[0, -2]], true) === null && rangeOf([[NaN]]) === null && rangeOf([]) === null, 'a range of nothing');
	// One value has room on both sides of it.
	same(rangeOf([[4]]), { lo: 2, hi: 6 }, 'one value');
	same(rangeOf([[4]], true), { lo: 2, hi: 8 }, 'one value, logarithmic');
	// What is never under nought is not given an axis that is.
	assert(roomy({ lo: 0, hi: 10 }).lo === 0 && roomy({ lo: 0.1, hi: 10 }).lo === 0 && roomy({ lo: -5, hi: 0 }).hi === 0 && roomy({ lo: 5, hi: 10 }).lo < 5);
});

test('an axis runs out to a limit while what is drawn keeps half of it, and one further off is named at its end', () => {
	const own = { lo: 10, hi: 20 };
	const to = (limits, log = false) => reaching(own, log, limits);
	same(to([]), own, 'no limit');
	same(to([15]), own, 'one inside');
	assert(to([28]).hi > 28 && to([28]).hi < 30 && to([28]).lo === 10, JSON.stringify(to([28])));
	same(to([31]), own, 'one too far off');
	// The nearest first, and one that is too far does not take the near one with it.
	assert(to([28, 1000]).hi < 30 && to([1000, 28]).hi > 28, JSON.stringify(to([1000, 28])));
	assert(to([5]).lo < 5 && to([5]).hi === 20, JSON.stringify(to([5])));
	// Half of a logarithmic axis is half of its decades.
	assert(to([38], true).hi > 38 && to([42], true).hi === 20 && to([0], true).lo === 10, JSON.stringify(to([38], true)));

	const items = [{ limits: [{ name: 'Permit', value: 5 }] }, { limits: [{ name: 'Permit', value: 5 }, { name: 'Goal', value: 1 }] }, {}];
	same(limitsOf(items), [{ name: 'Permit', value: 5 }, { name: 'Goal', value: 1 }], 'a limit on two series is one');

	const drawn = (of, limits, axis = axisOver(0, 10)) => {
		const ctx = new SvgCanvas(400, 200);
		const plot = layOut(ctx, COLOURS, 400, 200, { x: axis, y: axis });
		drawLimits(ctx, COLOURS, plot, limits, of);
		const out = ctx.toSVG();
		return { texts: texts(out), plot, lines: [...out.matchAll(/<path d="([^"]*)"[^>]*stroke-dasharray/g)].map((m) => m[1].match(/-?[\d.]+/g).map(Number)) };
	};
	const x = drawn('x', [{ name: 'Permit', value: 5 }, { name: 'Far', value: 99 }, { name: 'Low', value: -1 }]);
	same(x.texts.sort(), ['Far  99 →', 'Permit  5', '← Low  -1'], 'across');
	near(x.lines[0][0], x.plot.px(5), 1, 'the line of a limit is at');
	assert(x.lines[0].length === 4 && x.lines[0][0] === x.lines[0][2], 'a line for each, and one upright');
	const y = drawn('y', [{ name: 'Permit', value: 5 }, { name: 'Far', value: 99 }]);
	same(y.texts.sort(), ['Permit  5', '↑ Far  99'], 'up');
	near(y.lines[0][1], y.plot.py(5), 1, 'the line of a limit is at');
	// Nought has no place on a logarithmic axis: past its low end.
	same(drawn('x', [{ name: 'None', value: 0 }], axisOver(1, 10, true)).texts, ['← None  0'], 'nought');
	// Two that are close have their names clear of one another: on either side, or one under the other.
	const two = new SvgCanvas(400, 200);
	drawLimits(two, COLOURS, layOut(two, COLOURS, 400, 200, { x: axisOver(0, 10), y: axisOver(0, 1) }), [{ name: 'One', value: 5 }, { name: 'Two', value: 5.1 }, { name: 'Three', value: 5.2 }], 'x');
	const names = [...two.toSVG().matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]*)</g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), w: m[3].length * 6.05 }));
	same(names.length, 3, 'names');
	names.forEach((a, k) => names.slice(k + 1).forEach((b) => assert(Math.abs(a.y - b.y) >= 12 || a.x + a.w <= b.x || b.x + b.w <= a.x, JSON.stringify(names))));
});

test('the plot is where its numbers and titles end, and all of it is in the picture', () => {
	for (const [w, h] of [[260, 150], [1100, 520]]) {
		const ctx = new SvgCanvas(w, h);
		const plot = layOut(ctx, COLOURS, w, h, { x: axisOver(1e6, 1.2e7), y: axisOver(1.0001e-4, 1.0009e-4), xTitle: 'Bq', yTitle: 'Sv/year', top: 20 });
		drawAxes(ctx, COLOURS, plot);
		const longest = Math.max(...plot.up.texts.map((t) => ctx.measureText(t).width));
		assert(plot.x >= longest + 20 && plot.y === 20 && plot.x + plot.w <= w - 10 && plot.y + plot.h <= h - 30, JSON.stringify(plot));
		assert(texts(ctx.toSVG()).includes('Bq') && texts(ctx.toSVG()).includes('Sv/year'), 'no titles');
	}
	// A fitted line is between its points' colour and the ink.
	assert(inkier('#ff0000', { text: '#000000' }, 0.5) === 'rgb(128,0,0)' && inkier('nonsense', { text: '#000000' }) === 'nonsense', inkier('#ff0000', { text: '#000000' }, 0.5));
});

// --- the numbers ----------------------------------------------------------------------

test('several samples are counted into one set of bins, every realisation of all of them', () => {
	const rnd = draws();
	const narrow = Float64Array.from({ length: 1000 }, () => 4 + rnd()).sort();
	const wide = Float64Array.from({ length: 700 }, () => 1 + 9 * rnd()).sort();
	const got = histogramTogether([narrow, wide]);
	same([got.edges.length, got.log, got.counts.length], [37, false, 2], 'bins');
	same(got.counts.map((c) => c.reduce((a, b) => a + b, 0)), [1000, 700], 'counted');
	// The bins of each are the ones its values are in: none of the narrow one's is where it has none.
	got.counts[0].forEach((n, b) => { if (n) assert(got.edges[b + 1] > 4 && got.edges[b] < 5, `${n} of 4 to 5 in ${got.edges[b]} to ${got.edges[b + 1]}`); });
	for (let b = 1; b < 35; b++) {
		const exact = wide.filter((v) => v >= got.edges[b] && v < got.edges[b + 1]).length;
		near(got.counts[1][b], exact, 1, `bin ${b} has`);
	}
	assert(got.under && got.over, 'values past the ends, unsaid');
	same([histogramTogether([narrow, wide], 12).edges.length, histogramTogether([narrow, wide], 1).edges.length], [13, 37], 'as many as asked for');
	// Logarithmic over decades, and not where a sample has a nought.
	const decades = Float64Array.from({ length: 500 }, () => 10 ** (6 * rnd())).sort();
	const nought = Float64Array.from([0, ...decades]);
	const log = histogramTogether([decades, narrow]);
	near(log.edges[1] / log.edges[0], log.edges[20] / log.edges[19], 1e-9, 'steps of');
	assert(log.log && !histogramTogether([nought, narrow]).log && histogramTogether([nought, narrow], null, 'log').refused, 'nought on a logarithmic axis');
	assert(!histogramTogether([decades, narrow], null, 'linear').log, 'linear where linear is asked for');
	// Nothing that varies has no bins.
	assert(histogramTogether([Float64Array.of(3, 3, 3), Float64Array.of(3)]) === null && histogramTogether([new Float64Array(0)]) === null);
	// One that is one value beside one that is not is in one bin.
	same([...histogramTogether([Float64Array.of(5, 5, 5, 5), wide]).counts[0]].filter((n) => n), [4], 'a constant');
});

test('how much of a sample is over a value is read off its curve: exactly of a small one, and of a large one within a thousandth and as well in its tail', () => {
	const rnd = draws();
	for (const n of [1, 2, 7, 500, 2000, 2001, 40000]) {
		for (const kind of ['smooth', 'a third nought', 'one value']) {
			const c = Float64Array.from({ length: n }, () => (kind === 'one value' ? 3 : kind === 'a third nought' && rnd() < 1 / 3 ? 0 : Math.exp(3 * (rnd() + rnd() - 1)))).sort();
			const curve = cumulativePoints(c);
			const what = `${n}, ${kind}`;
			assert(curve.n === n && curve.x.length <= 5000 && curve.below[curve.below.length - 1] === 1, `${what}: ${curve.x.length} points`);
			for (let i = 1; i < curve.x.length; i++) assert(curve.x[i] >= curve.x[i - 1] && curve.below[i] >= curve.below[i - 1] && (curve.x[i] > curve.x[i - 1] || curve.below[i] > curve.below[i - 1]), `${what}: not upwards`);
			// At a value of the sample, and past its ends, it is exact however large the sample is.
			for (const v of [c[0], c[n - 1], c[0] - 1, c[n - 1] + 1, 0]) near(shareBelow(curve, v), probabilityOf(c, v), 1e-12, `${what}, at ${v}:`);
			for (let k = 0; k < 400; k++) {
				const v = valueAt(c, k % 2 ? rnd() : 1 - 10 ** (-4.5 * rnd())) * (1 + 1e-9 * rnd());
				const exact = probabilityOf(c, v);
				near(shareBelow(curve, v), exact, n > 2000 ? 1e-3 : 1e-12, `${what}, at ${v}:`);
				if (exact < 1) near((1 - shareBelow(curve, v)) / (1 - exact), 1, 0.025, `${what}, over ${v}:`);
			}
		}
	}
	// A value many have is one step, and what lies between two points of a thinned one is not.
	const curve = cumulativePoints(Float64Array.from({ length: 9000 }, (_, i) => Math.max(0, i - 3000)));
	assert(curve.x[0] === 0 && curve.x[1] === 0 && curve.x[2] > 0 && stepsTo(curve, 1), JSON.stringify([...curve.x.slice(0, 4)]));
	const middle = Math.floor(curve.x.length / 2);
	assert(!stepsTo(curve, middle) && stepsTo(curve, curve.x.length - 1), 'steps where there are realisations between');
	assert(cumulativePoints(new Float64Array(0)).x.length === 0 && shareBelow(cumulativePoints(new Float64Array(0)), 1) === 0, 'a sample of nothing');
});

test('a line is fitted on the axes it is drawn on, and its equation says which claim it is', () => {
	const x = Float64Array.from({ length: 60 }, (_, i) => 1 + i / 4);
	const fits = (f, translate) => lineFit(x, x.map(f), { translate });
	for (const [translate, f, a, b, says] of [
		['none', (v) => 40 - 2 * v, 40, -2, /^y = 40(\.0+)? − 2(\.0+)?·x$/],
		['log', (v) => 5 * v ** 3, Math.log(5), 3, /^y = 5(\.0+)?·x\^3(\.0+)?$/],
		['y', (v) => 7 * Math.exp(-0.25 * v), Math.log(7), -0.25, /^y = 7(\.0+)?·e\^\(−0\.25(0+)?·x\)$/],
		['x', (v) => 4 + 6 * Math.log10(v), 4, 6 / Math.LN10, /^y = 4(\.0+)? \+ 6(\.0+)?·log₁₀ x$/],
	]) {
		const fit = fits(f, translate);
		assert(fit.ok, `no line for ${translate}`);
		near(fit.a, a, 1e-9, `${translate}: a is`);
		near(fit.b, b, 1e-9, `${translate}: b is`);
		near(fit.r2, 1, 1e-12, `${translate}: R² is`);
		assert(says.test(equationOf(fit)), `${translate}: ${equationOf(fit)}`);
		// On other axes it is not that line.
		assert(fits(f, translate === 'log' ? 'y' : 'log').r2 < 0.9999, `${translate}: a line on every axis`);
	}
	// Past what a number can hold, the exponent is said.
	const steep = lineFit(x, x.map((v) => v), { translate: 'none' });
	assert(/^y = e\^\(1000/.test(equationOf({ ...steep, ok: true, a: 1000, b: 2, xLog: false, yLog: true })), equationOf({ ...steep, a: 1000, b: 2, yLog: true }));
	assert(/^no line/.test(equationOf(fits(() => 0.1 + 0.2, 'none'))) && /^no line/.test(equationOf(null)), 'a line through one value');
});

// --- the pictures ----------------------------------------------------------------------

/** Letters of one width: there is no canvas here to measure them on. */
const RULER = { font: '', measureText(text) { return { width: String(text).length * (parseFloat(/([\d.]+)px/.exec(this.font)?.[1]) || 10) * 0.55 }; } };

/** A canvas that is drawn on through the surface of a saved picture, so that what is on it can be read. */
class Drawn extends Part {
	constructor(tag) {
		super(tag);
		this.clientWidth = 600;
		this.clientHeight = 300;
	}

	getContext() { return (this.drawn = new SvgCanvas(this.clientWidth, this.clientHeight, RULER)); }

	get svg() { return this.drawn?.toSVG() ?? ''; }
}

const style = { getPropertyValue: (name) => (/^--series-/.test(name) ? COLOURS.series[name.slice(9) - 1] : name === '--text-primary' ? COLOURS.text : name === '--surface-2' ? '#fefefe' : '') };

/** Draws a view, and gives it with every picture painted. */
function onView(render, run) {
	onPage(() => {
		const host = new Drawn('div');
		const view = render(host);
		for (const plot of view?.plots ?? []) view.draw(plot);
		// What it measures with is this page's, and is not left to the next.
		try { run(view, host); } finally { SvgCanvas._scratch = null; }
	}, { make: (t) => new Drawn(t), more: { window: { devicePixelRatio: 1 }, getComputedStyle: () => style } });
}

const texts = (svg) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
const pathsOf = (svg, attrs) => [...svg.matchAll(/<path d="([^"]*)"([^>]*)\/>/g)].filter((m) => attrs.every((a) => m[2].includes(a)))
	.map((m) => m[1].split(/(?=[ML] )/).map((p) => [...p.match(/-?[\d.]+/g).map(Number), p[0]]));
const said = (node, name) => node.all(name).map((p) => p.textContent);

const DEFAULT_DIST = { arrange: 'one', as: 'bars', height: 'count', tall: 'linear' };
/** A sample as the worker answers for it. */
function item(label, si, values, { unit = 'Bq', limits = [], bins = null, scale = 'auto' } = {}) {
	const sorted = Float64Array.from(values).sort();
	return {
		label, unit, si, style: null, hist: histogram(sorted, bins, scale), summary: describeSample(sorted), curve: cumulativePoints(sorted),
		limits: limits.map(([name, value]) => ({ name, value, over: sorted.length - Math.round(probabilityOf(sorted, value) * sorted.length) })),
		sorted,
	};
}
const dist = (items, how = {}, more = {}) => (host) => renderHistograms(host, {
	items, together: items.length > 1 ? histogramTogether(items.map((i) => i.sorted), null, more.scale ?? 'auto') : null,
	when: '200 year', of: 400, how: { ...DEFAULT_DIST, ...how }, onHow: () => {}, ...more,
});

test('the numbers under a distribution’s curve tell its ticks apart, and none is cut off or runs into the next', () => {
	/** What is written under the curve, each number with where it begins and ends. */
	const numbers = (spec, width) => {
		let written;
		onPage(() => {
			const canvas = Object.assign(new Drawn('canvas'), { clientWidth: width, clientHeight: 150 });
			// The bars of a list, which no saved picture has a use for.
			const surface = canvas.getContext('2d');
			surface.fillRect = () => {};
			canvas.getContext = () => surface;
			try { paintDistribution(canvas, spec); } finally { SvgCanvas._scratch = null; }
			written = canvas.svg;
		}, { make: (t) => new Drawn(t), more: { window: { devicePixelRatio: 1 }, getComputedStyle: () => style } });
		return [...written.matchAll(/<text([^>]*)>([^<]*)<\/text>/g)].map(([, attrs, text]) => {
			const [x, size] = ['x', 'font-size'].map((k) => parseFloat(new RegExp(` ${k}="([^"]*)"`).exec(attrs)[1]));
			const half = (text.length * size * 0.55) / 2;
			return { text, from: x - half, to: x + half };
		});
	};
	const norm = (mean, sd) => ({ kind: 'norm', params: { mean, sd } });
	const rnd = draws(3);
	const specs = [norm(1e-4, 1e-6), norm(100, 0.01), norm(-5e7, 1e4), { kind: 'unif', params: { min: 1500, max: 1501 } }, { kind: 'logu', params: { min: 1e-9, max: 1e3 } },
		{ kind: 'logu', params: { min: 1.2, max: 8.7 } }, { kind: 'pg', params: {}, values: [1e-5, 2e-5, 7e-4] },
		...Array.from({ length: 60 }, () => { const mean = (rnd() - 0.5) * 10 ** (14 * rnd() - 7); return norm(mean, Math.max(10 ** (12 * rnd() - 9), 1e-7 * Math.abs(mean))); })];
	for (const spec of specs) {
		for (const width of [230, 420, 700]) {
			const row = numbers(spec, width);
			const what = `${JSON.stringify(spec)} on ${width}: ${JSON.stringify(row.map((r) => r.text))}`;
			assert(row.length >= 1 && new Set(row.map((r) => r.text)).size === row.length, what);
			assert(row.every((r) => r.from >= 0 && r.to <= width), `${what}, from ${row[0].from} to ${row.at(-1).to}`);
			assert(row.every((r, i) => !i || r.from > row[i - 1].to), `${what}, and two that touch`);
		}
	}
	same(numbers(norm(1e-4, 1e-6), 420).map((r) => r.text), ['9.6e-5', '9.8e-5', '1.00e-4', '1.02e-4', '1.04e-4'], 'a narrow curve');
});

test('a histogram: a bar to each bin as high as it counts, the strip over it, and a limit with how much is over it', () => {
	const rnd = draws();
	const one = item('Dose', 0, Array.from({ length: 400 }, () => rnd() + rnd()), { unit: 'Sv/year', limits: [['Permit', 1.5], ['Far', 1000]] });
	onView(dist([one]), (view, host) => {
		const [plot] = view.plots;
		const boxes = pathsOf(plot.canvas.svg, ['fill="#a00"']);
		const { counts } = one.hist;
		// Two boxes more: the strip's line and its thick part.
		same(boxes.length, counts.filter((n) => n).length + 2, 'bars');
		const heights = boxes.slice(0, -2).map((p) => Math.abs(p[2][1] - p[0][1]));
		const most = Math.max(...counts);
		counts.filter((n) => n).forEach((n, b) => near(heights[b] / Math.max(...heights), n / most, 0.002, `bar ${b} is`));
		const words = texts(plot.canvas.svg);
		assert(words.includes('Permit  1.5') && words.includes('Far  1000 →') && words.includes('Sv/year') && words.includes('realisations'), words.join('|'));
		// The strip is from the 5th to the 95th percentile, with a tick in ink at the median.
		const [strip, thick] = boxes.slice(-2);
		const at = (p) => plot.laid.px(one.summary.percentiles.find((q) => Math.abs(q.p - p) < 1e-9).value);
		near(strip[0][0], at(0.05), 0.02, 'the strip begins at');
		near(strip[1][0], at(0.95), 0.02, 'the strip ends at');
		near(thick[0][0], at(0.25), 0.02, 'the middle half begins at');
		near(thick[1][0], at(0.75), 0.02, 'the middle half ends at');
		assert(pathsOf(plot.canvas.svg, ['fill="#010203"']).some((p) => Math.abs((p[0][0] + p[1][0]) / 2 - at(0.5)) < 0.02), 'no tick at the median');
		const [under] = said(host, 'hist-stats');
		const over = one.sorted.filter((v) => v > 1.5).length;
		assert(over > 20 && under.includes(`${shareText(over / 400)} over Permit`) && under.includes('0% over Far') && under.includes('n 400'), under);
		// What is under the pointer: the bin there, and how many it has.
		const b = counts.indexOf(most);
		const hit = plot.find(plot.laid, (plot.laid.px(one.hist.edges[b]) + plot.laid.px(one.hist.edges[b + 1])) / 2, plot.laid.y + 20);
		const read = plot.say(hit, COLOURS);
		assert(hit.b === b && read.rows[0].value === `${most} (${shareText(most / 400)})` && read.head.endsWith('Sv/year'), JSON.stringify(read));
		assert(plot.find(plot.laid, 2, 20) === null && plot.find(plot.laid, 300, 299) === null, 'something under the pointer off the plot');
	});
	// Shares are the same bars on another axis.
	onView(dist([one], { height: 'share' }), (view) => {
		const words = texts(view.plots[0].canvas.svg);
		assert(words.includes('share of the realisations (%)') && !words.includes('realisations'), words.join('|'));
	});
	// Every realisation the same: said, not an empty box.
	onView(dist([item('Fixed', 0, Array(50).fill(2.5))]), (view) => {
		assert(texts(view.plots[0].canvas.svg).join() === '2.5 in every realisation', texts(view.plots[0].canvas.svg).join('|'));
	});
	onView(dist([]), (view, host) => assert(view === null && /Nothing is selected/.test(host.textContent), host.textContent));
});

test('several in one: outlines in the bins they share, none of them along the foot, in the look each has on the chart', () => {
	const rnd = draws();
	const low = item('Low', 1, Array.from({ length: 400 }, () => rnd()));
	const high = item('High', 4, Array.from({ length: 400 }, () => 3 + rnd()), { unit: 'Sv' });
	onView(dist([low, high]), (view, host) => {
		const [plot] = view.plots;
		const { laid } = plot;
		same(view.plots.length, 1, 'one picture');
		const foot = laid.y + laid.h;
		for (const [colour, from, to] of [['#0a0', 0, 1], ['#0aa', 3, 4]]) {
			const lines = pathsOf(plot.canvas.svg, [`stroke="${colour}"`]);
			same(lines.length, 1, `outlines in ${colour}`);
			const xs = lines[0].map((p) => laid.axes.x.from((p[0] - laid.x) / laid.w));
			assert(Math.min(...xs) > from - 0.15 && Math.max(...xs) < to + 0.15, `${colour} from ${Math.min(...xs)} to ${Math.max(...xs)}`);
			// Two points on the foot one after the other are a line along it.
			lines[0].forEach((p, k) => assert(p[2] === 'M' || !(Math.abs(p[1] - foot) < 0.02 && Math.abs(lines[0][k - 1][1] - foot) < 0.02 && Math.abs(p[0] - lines[0][k - 1][0]) > 0.02), 'a line along the foot'));
		}
		assert(/Mixed units on one axis \(Bq, Sv\)/.test(said(host, 'hist-foot')[0]) && said(host, 'hist-key-item').join() === 'Low,High', said(host, 'hist-foot')[0]);
		const read = plot.say(plot.find(plot.laid, laid.px(0.5), laid.y + 5), COLOURS);
		same(read.rows.map((r) => r.name), ['Low', 'High'], 'both in the readout');
		assert(read.rows[1].value === '0 (0%)' && read.rows[0].look.stroke === '#0a0', JSON.stringify(read.rows));
	});
	// Each on its own: as many pictures, each on its own axis, the same colours.
	onView(dist([low, high], { arrange: 'each' }), (view, host) => {
		same(view.plots.length, 2, 'pictures');
		assert(view.plots[0].laid.axes.x.hi < 1.2 && view.plots[1].laid.axes.x.lo > 2.8, 'one axis for both');
		assert(pathsOf(view.plots[1].canvas.svg, ['fill="#0aa"']).length > 3 && said(host, 'hist-name').join() === 'Low,High', said(host, 'hist-name').join());
	});
});

test('how much is over a value: a curve that falls, read where the pointer is, with the share on either axis', () => {
	const rnd = draws();
	const values = Array.from({ length: 400 }, () => Math.exp(2 * rnd()));
	const a = item('A', 0, values, { limits: [['Permit', 5]] });
	const b = item('B', 1, values.map((v) => v * 1.4), { limits: [['Permit', 5]] });
	const over = (it, v) => it.sorted.filter((x) => x > v).length / 400;
	for (const as of ['under', 'over']) {
		for (const tall of ['linear', 'log']) {
			onView(dist([a, b], { as, tall }), (view, host) => {
				const [plot] = view.plots;
				const { laid } = plot;
				const what = `${as}, ${tall}`;
				const share = (it, v) => (as === 'over' ? over(it, v) : 1 - over(it, v));
				for (const v of [1.5, 3, 5, 7]) {
					const hit = plot.find(laid, laid.px(v), laid.y + 5);
					const read = plot.say(hit, COLOURS);
					same(read.rows.map((r) => r.value), [a, b].map((it) => shareText(share(it, hit.x))), `${what}, at ${v}`);
					assert(read.head.startsWith(as === 'over' ? 'over ' : 'at or below '), read.head);
					// The dots of the readout are on the curves.
					const marks = new SvgCanvas(600, 300);
					plot.mark(marks, COLOURS, laid, hit);
					const dots = pathsOf(marks.toSVG(), ['fill="#a00"'])[0];
					near(dots[0][1], laid.py(Math.max(laid.axes.y.lo, 100 * share(a, hit.x))), 0.02, `${what}: the dot is at`);
				}
				const [line] = pathsOf(plot.canvas.svg, ['stroke="#a00"']);
				const ys = line.map((p) => p[1]);
				assert(ys.every((y, k) => !k || (as === 'over' ? y >= ys[k - 1] - 0.02 : y <= ys[k - 1] + 0.02)), `${what}: not one way`);
				same(laid.axes.y.log, tall === 'log', what);
				if (tall === 'log') near(laid.axes.y.lo, 0.1, 1e-9, 'down to a decade under one of 400:');
				const words = said(host, 'scatter-line')[0];
				assert(words === `Over Permit (5)A ${shareText(over(a, 5))}B ${shareText(over(b, 5))}`, words);
			});
		}
	}
	// As numbers: a row for each value, one where several have it.
	onView(dist([item('Third', 0, [0, 0, 0, 1, 2, 4])], { as: 'over' }), (view) => {
		same(view.table(), [['series', 'value', 'share at or below', 'share over'], ['Third (Bq)', 0, 0.5, 0.5], ['Third (Bq)', 1, 4 / 6, 1 - 4 / 6], ['Third (Bq)', 2, 5 / 6, 1 - 5 / 6], ['Third (Bq)', 4, 1, 0]], 'the numbers');
	});
	onView(dist([a, b]), (view) => {
		const [head, ...rows] = view.table();
		same(head, ['from', 'to', 'A (Bq)', 'B (Bq)'], 'the bins');
		same([2, 3].map((k) => rows.reduce((s, r) => s + r[k], 0)), [400, 400], 'counted');
	});
});

const DEFAULT_SCATTER = { arrange: 'one', fit: true, xScale: 'auto', yScale: 'auto' };
const column = (label, values, more = {}) => ({ label, unit: 'Bq', values: Float64Array.from(values), si: 0, style: null, limits: [], ...more });
const scatter = (x, ys, how = {}, more = {}) => (host) => renderScatter(host, { x, ys, when: '200 year', of: x.values.length, how: { ...DEFAULT_SCATTER, ...how }, onHow: () => {}, ...more });

/** Where the fitted line of a picture begins and ends, in values. */
function lineIn(plot, colour) {
	const { laid } = plot;
	const [line] = pathsOf(plot.canvas.svg, [`stroke="${inkier(colour, COLOURS)}"`, 'stroke-width="1.75"']);
	return line?.map(([px, py]) => [laid.axes.x.from((px - laid.x) / laid.w), laid.axes.y.from(1 - (py - laid.y) / laid.h)]);
}

test('the line under a picture of a sample says how many realisations it is of, and of how many where the categories leave some out', () => {
	const rnd = draws();
	const one = item('Dose', 0, Array.from({ length: 37 }, rnd));
	const xs = Array.from({ length: 37 }, rnd);
	const foot = (host) => said(host, 'hist-foot')[0];
	onView(dist([one]), (view, host) => {
		assert(foot(host).startsWith('400 realisations, at 200 year.'), foot(host));
	});
	onView(dist([one], {}, { kept: 37 }), (view, host) => {
		assert(foot(host).startsWith('37 of 400 realisations, at 200 year.'), foot(host));
	});
	onView(dist([one], {}, { of: 12000, kept: 12000 }), (view, host) => {
		assert(foot(host).startsWith(`${(12000).toLocaleString()} realisations, at 200 year.`), foot(host));
	});
	const under = (host) => host.all('hist-foot').map((p) => p.textContent).join('|');
	onView(scatter(column('In', xs), [column('Out', xs)]), (view, host) => {
		assert(under(host).includes('37 realisations at 200 year, against In'), under(host));
	});
	onView(scatter(column('In', xs), [column('Out', xs)], {}, { of: 400, kept: 37 }), (view, host) => {
		assert(under(host).includes('37 of 400 realisations at 200 year, against In'), under(host));
	});
});

test('a scatter has a point for each realisation, and its line goes through them on whichever axes it is drawn', () => {
	const xs = Array.from({ length: 80 }, (_, i) => 10 ** (i / 20));
	const law = (v) => 5 * v ** 0.5;
	for (const [xScale, yScale] of [['linear', 'linear'], ['log', 'log'], ['log', 'linear'], ['linear', 'log']]) {
		// Something that is a line on just these axes, so the line drawn is to go through every point.
		const f = { linearlinear: (v) => 3 + 2 * v, loglog: law, loglinear: (v) => 4 + 6 * Math.log10(v), linearlog: (v) => 7 * Math.exp(v / 900) }[xScale + yScale];
		onView(scatter(column('In', xs), [column('Out', xs.map(f))], { xScale, yScale }), (view, host) => {
			const [plot] = view.plots;
			const what = `${xScale} across, ${yScale} up`;
			same(pathsOf(plot.canvas.svg, ['fill="#a00"']).length, 80, `${what}: points`);
			const ends = lineIn(plot, '#a00');
			assert(ends?.length === 2, `${what}: no line`);
			for (const [x, y] of ends) near(plot.laid.py(y), plot.laid.py(f(x)), 0.5, `${what}: at ${x} the line is at`);
			const words = said(host, 'scatter-line')[0];
			assert(/R² = 1\.000/.test(words) && /rank correlation 1\.000/.test(words), words);
		});
	}
	// What an axis cannot show is neither drawn nor fitted, and is said.
	onView(scatter(column('In', [0, ...xs]), [column('Out', [5, ...xs.map(law)])], { xScale: 'log', yScale: 'log' }), (view, host) => {
		same(pathsOf(view.plots[0].canvas.svg, ['fill="#a00"']).length, 80, 'points with a nought');
		assert(/1 left out/.test(said(host, 'scatter-line')[0]) && /R² = 1\.000/.test(said(host, 'scatter-line')[0]), said(host, 'scatter-line')[0]);
	});
	onView(scatter(column('In', xs), [column('Out', xs.map(() => 2))]), (view, host) => {
		assert(/^Outno line/.test(said(host, 'scatter-line')[0]) && !lineIn(view.plots[0], '#a00'), said(host, 'scatter-line')[0]);
	});
	onView(scatter(column('In', xs), [column('Out', xs.map(law))], { fit: false }), (view, host) => {
		assert(!lineIn(view.plots[0], '#a00') && !/R²/.test(host.textContent), 'a line nobody asked for');
	});
});

test('a panel each: its own axes, and a line fitted on them', () => {
	const xs = Array.from({ length: 60 }, (_, i) => 1 + i / 30);
	const straight = column('Straight', xs.map((v) => 3 + 2 * v));
	const steep = column('Steep', xs.map((v) => 1e-3 * Math.exp(4 * v)), { si: 2 });
	// Together the axis up is logarithmic, for the steep one's sake; alone the straight one has its own.
	onView(scatter(column('In', xs), [straight, steep], { arrange: 'each' }), (view, host) => {
		same(view.plots.map((p) => p.laid.axes.y.log), [false, true], 'logarithmic');
		const [a, b] = said(host, 'scatter-line');
		assert(/^y = 3(\.0+)? \+ 2(\.0+)?·x/.test(a) && /R² = 1\.000/.test(a), a);
		assert(/·e\^\(4(\.0+)?·x\)/.test(b) && /R² = 1\.000/.test(b), b);
		for (const [k, colour, f] of [[0, '#a00', (v) => 3 + 2 * v], [1, '#00a', (v) => 1e-3 * Math.exp(4 * v)]]) {
			for (const [x, y] of lineIn(view.plots[k], colour)) near(view.plots[k].laid.py(y), view.plots[k].laid.py(f(x)), 0.5, `panel ${k}: at ${x} the line is at`);
		}
	});
	onView(scatter(column('In', xs), [straight, steep]), (view, host) => {
		same(view.plots.length, 1, 'one picture');
		const [a] = said(host, 'scatter-line');
		assert(/^Straighty = .*e\^/.test(a) && !/R² = 1\.000/.test(a), a);
	});
});

test('the pointer reads one realisation: which it is, with some left out, and marked in every panel', () => {
	const xs = [1, 2, 3, 4, 5];
	const ys = [column('A', [5, 1, 4, 2, 3]), column('B', [10, 30, 20, 50, 40], { si: 1 })];
	// The second and the fourth of seven were left out by a category.
	const realisations = Int32Array.of(0, 2, 4, 5, 6);
	onView(scatter(column('In', xs, { unit: 'm' }), ys, { arrange: 'each' }, { realisations, of: 7 }), (view) => {
		const [a, b] = view.plots;
		const hit = a.find(a.laid, a.laid.px(3) + 3, a.laid.py(4) - 3);
		assert(hit.i === 2 && hit.realisation === 5, JSON.stringify(hit));
		const read = a.say(hit, COLOURS);
		same([read.head, ...read.rows.map((r) => `${r.name} ${r.value}`)], ['Realisation 5', 'In 3 m', 'A 4 Bq'], 'read');
		for (const [plot, value] of [[a, 4], [b, 20]]) {
			const marks = new SvgCanvas(600, 300);
			plot.mark(marks, COLOURS, plot.laid, hit);
			const [ring] = pathsOf(marks.toSVG(), ['stroke="#010203"']);
			near(ring[0][1], plot.laid.py(value), 6, 'the ring is at');
		}
		assert(a.find(a.laid, a.laid.px(1.5), a.laid.py(3)) === null, 'a realisation where there is none');
		same(view.table().map((r) => r.join(' ')), ['realisation In (m) A (Bq) B (Bq)', '1 1 5 10', '3 2 1 30', '5 3 4 20', '6 4 2 50', '7 5 3 40'], 'the numbers');
	});
	// Of a sample too large to draw, one in so many; the line is of all of them.
	const many = Float64Array.from({ length: MOST_POINTS * 2 }, (_, i) => i + 1);
	onView(scatter(column('In', many), [column('Out', many)]), (view, host) => {
		same(pathsOf(view.plots[0].canvas.svg, ['fill="#a00"']).length, MOST_POINTS, 'points');
		assert(/One realisation in 2 is drawn/.test(said(host, 'hist-foot')[0]), said(host, 'hist-foot')[0]);
	});
});

test('all of a view goes into one picture: each panel with its name and its numbers, the key, and what it is of', () => {
	const rnd = draws();
	const items = ['A', 'B', 'C'].map((name, k) => item(name, k, Array.from({ length: 400 }, () => k + rnd())));
	const paper = (view, w) => {
		const page = view.page(w);
		const ctx = new SvgCanvas(w, page.height);
		view.paintPage(ctx, view.colours(), w, page);
		return { page, svg: ctx.toSVG() };
	};
	onView(dist(items, { arrange: 'each' }), (view) => {
		const { page, svg } = paper(view, 700);
		const words = texts(svg);
		for (const name of ['A', 'B', 'C']) assert(words.includes(name), words.join('|'));
		same(words.filter((t) => /^median .* 5–95% .* n 400$/.test(t)).length, 3, 'numbers under the panels');
		assert(words.some((t) => /^400 realisations, at 200 year\.$/.test(t)), 'what it is of');
		same(page.boxes.length, 3, 'panels');
		page.boxes.forEach((p, k) => assert(!k || p.y >= page.boxes[k - 1].y + 300, 'one panel over another'));
		assert(page.height > page.boxes[2].y + 300, `${page.height} high`);
	});
	onView(dist(items), (view) => {
		const { svg, page } = paper(view, 700);
		const words = texts(svg);
		same(words.filter((t) => ['A', 'B', 'C'].includes(t)), ['A', 'B', 'C'], 'the key');
		assert(page.key > page.boxes[0].y + 290 && page.foot > page.key, 'the key is not under the picture');
	});
	onView(scatter(column('In', [1, 2, 3, 4]), [column('Out', [2, 4, 6, 8])]), (view) => {
		const words = texts(paper(view, 500).svg);
		assert(words.some((t) => /^y = .*R² = 1\.000/.test(t)) && words.some((t) => /against In \(Bq\)/.test(t)), words.join('|'));
	});
});

// --- handed over -----------------------------------------------------------------------

test('a picture is put on the clipboard within the press that asked for it, as PNG, and where that cannot be done it is said', async () => {
	assert(pictureSpec(COPY).mime === 'image/png' && pictureSpec('jpeg').extension === 'jpg' && pictureSpec('nonsense') === undefined);
	const picked = [];
	const item = copyItem((kind) => picked.push(kind));
	item.onPick();
	same([item.label, item.disabled, picked], ['Copy as picture', false, [COPY]], 'the item');
	assert(copyItem(() => {}, { disabled: true }).disabled === true);

	const globals = (more, run) => {
		const kept = Object.keys(more).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
		for (const [k, value] of Object.entries(more)) Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
		try { return run(); } finally {
			for (const [k, was] of kept) { if (was) Object.defineProperty(globalThis, k, was); else delete globalThis[k]; }
		}
	};
	class ClipboardItem { constructor(of) { this.of = of; } }
	const written = [];
	const navigator = { clipboard: { write: (items) => { written.push(items); return Promise.resolve(items[0].of['image/png']).then(() => {}); } } };
	let finish = null;
	const made = new Promise((ok) => { finish = ok; });
	// Asked before anything is waited for: after a wait it is no longer part of a press.
	const copying = globals({ ClipboardItem, navigator }, () => handOver(COPY, 'x.png', made));
	assert(written.length === 1 && written[0][0].of['image/png'] === made, 'the clipboard is not given the picture’s making at once');
	finish(new Blob(['x']));
	await copying;

	// One that cannot be made says its own reason, not the clipboard's.
	const fails = await globals({ ClipboardItem, navigator }, () => handOver(COPY, 'x.png', Promise.reject(new Error('no image')))).then(() => '', (e) => e.message);
	same(fails, 'no image', 'a picture that is not made');
	// And one the browser will not take, or has no way to.
	const no = { clipboard: { write: () => Promise.reject(new Error('not allowed')) } };
	same(await globals({ ClipboardItem, navigator: no }, () => handOver(COPY, 'x.png', Promise.resolve(new Blob(['x'])))).then(() => '', (e) => e.message), 'not allowed', 'refused');
	for (const more of [{ ClipboardItem: undefined, navigator }, { ClipboardItem, navigator: {} }]) {
		const why = await globals(more, () => handOver(COPY, 'x.png', Promise.reject(new Error('unheard')))).then(() => '', (e) => e.message);
		assert(/does not let a page copy one\. Save it as PNG/.test(why), why);
	}
});

// --- where the sample is held ------------------------------------------------------------

test('the worker says which realisations the points are, how many are over each limit, and counts all of them into the same bins', async () => {
	const pdf = (min, max) => ({ kind: 'unif', params: { min, max }, values: null, trmin: null, trmax: null, inorder: true, pos: 0 });
	const model = {
		name: 'pictures',
		simulation: { start_time: 0, end_time: 10, output_points: 3, spacing: 'linear', solver: 'ndf', rtol: 1e-6, abstol: 1e-9, time_unit: 'year' },
		parameters: [{ name: 'k', value: 0.05, index_lists: [], pdf: pdf(0.01, 0.2) }, { name: 'a0', value: 2, index_lists: [], pdf: pdf(1, 3) }],
		compartments: [{ name: 'A', initial: 'a0', index_lists: [] }],
		transfers: [{ name: 'out', from: 'A', to: null, rate: 'k' }],
	};
	const harness = await worker();
	const id = 97;
	const got = await harness.alone(async (ask) => {
		const done = (await ask({ type: 'probabilistic', id, project: structuredClone(model), iterations: 60, seed: 3, blocks: ['A'] })).find((m) => m.type === 'probabilistic-done');
		assert(done, 'the sample did not run');
		const outs = done.payload.outputs;
		const at = (name) => outs.findIndex((o) => o.block === name);
		const first = async (msg) => (await ask({ id, ...msg }))[0];
		const [A, k, a0] = [at('A'), at('k'), at('a0')];
		const asked = { type: 'prob-hist', indices: [A, a0], at: 1, limits: { [A]: [1.5, 100], [a0]: [2] } };
		const all = { points: await first({ type: 'prob-points', x: k, ys: [A, a0], at: 1 }), hist: await first(asked), alone: await first({ ...asked, indices: [A] }) };
		await first({ type: 'prob-categories', categories: [{ label: 'small', output: outs[a0].label, stat: 'max', op: '<', value: 2, include: false }] });
		return { all, some: { points: await first({ type: 'prob-points', x: k, ys: [A, a0], at: 1 }), hist: await first(asked) } };
	});
	const { all, some } = got;
	same([...all.points.realisations], Array.from({ length: 60 }, (_, i) => i), 'all of them in order');
	const kept = [...all.points.ys[1].values].flatMap((v, i) => (v < 2 ? [] : [i]));
	assert(kept.length > 10 && kept.length < 50, `${kept.length} kept`);
	same([...some.points.realisations], kept, 'the ones a category keeps, by their own numbers');
	kept.forEach((i, j) => assert(some.points.ys[0].values[j] === all.points.ys[0].values[i], 'a number that is not its realisation'));
	for (const { points, hist } of [all, some]) {
		const over = (k, v) => [...points.ys[k].values].filter((x) => x > v).length;
		same(hist.items.map((i) => i.over), [[over(0, 1.5), 0], [over(1, 2)]], 'over the limits');
		same(hist.together.counts.map((c) => c.reduce((a, b) => a + b, 0)), [points.realisations.length, points.realisations.length], 'in the shared bins');
		const sorted = [...points.ys[0].values].sort((a, b) => a - b);
		same([...hist.items[0].curve.x], sorted, 'the curve');
	}
	assert(all.alone.together === null && all.alone.items[0].over.length === 2, 'one series in shared bins');
});

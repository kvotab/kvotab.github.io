/**
 * The Chart tab's other mode: what a probabilistic run makes of one instant.
 *
 * Over time, a probabilistic run is a band -- the median with the spread drawn
 * behind it -- and that is the right picture for a quantity that moves. It is
 * the wrong one for a quantity that does not: a sampled parameter is one number
 * per realisation and a flat band across the page says only that it is flat.
 * What a reader wants of it is its *shape*, and a shape is a histogram.
 *
 * So the Chart tab has two modes over the same selection, and this draws the
 * second one.
 *
 * **Two arrangements.** *All in one* draws every series over one axis, as
 * outlines in the colours they have on the chart: the picture for several
 * series of the same quantity -- one dose per nuclide, say -- which want
 * comparing and cannot be compared across four boxes with four different axes.
 * Where the units disagree it says so, because then it is the misleading one.
 * *One panel each* gives each its own scale.
 *
 * **Three pictures of a sample.** The histogram says what shape it has. The
 * cumulative curve says how much of it is at or below a value, and its
 * complement how much is over: the picture an assessment is read in, since
 * where it crosses a limit is the probability of exceeding that limit.
 *
 * **Logarithmic where the sample spans decades**, which `histogram` in
 * ../domain/distribution.js decides from the sample's own body rather than
 * from its extremes. A dose over a thousand realisations spans five decades,
 * and on a linear axis that is one tall bin against a tail nobody can see.
 *
 * Nothing here computes anything: the bins, the curves, the summary and how
 * many realisations are over a limit come from the worker, which has them.
 * This turns them into pixels.
 */

import { el } from './parts.js';
import { fmtStat } from './distdialog.js';
import { axisFont, fmtValue, limitValue, lineLook, paintSwatch, pointSwatch } from './chart.js';
import { axisOver, drawAxes, drawLimits, fillBox, layOut, limitsOf, rangeOf, reaching } from './plotaxes.js';
import { PlotView } from './plotview.js';
import { shareBelow, stepsTo } from '../domain/distribution.js';
import { infoButton } from './infopanel.js';
import { panelTopic } from './panelinfo.js';

/** Panels drawn at once. Past this the picture is a wall of thumbnails. */
export const MOST_PANELS = 12;

/** A share as a percentage, to three digits: `12.4%`, `0.1%`. */
export const shareText = (share) => (Number.isFinite(share) ? `${Number((100 * share).toPrecision(3))}%` : '—');

/** A percentile of a summary, which `describeSample` lists as `{p, value}`. */
const percentile = (item, p) => item.summary?.percentiles?.find((x) => Math.abs(x.p - p) < 1e-9)?.value;

/** How high a strip is, over the plot: one for each series. */
const STRIP = 9;

/**
 * A sample as a strip: a line from its 5th to its 95th percentile, thick over
 * the middle half, with a tick in ink at the median. Outlines drawn over one
 * another hide each other; their strips do not.
 */
function drawStrip(ctx, c, plot, item, y) {
	const [p5, p25, p50, p75, p95] = [0.05, 0.25, 0.5, 0.75, 0.95].map((p) => percentile(item, p));
	const { x } = plot.axes;
	if (![p5, p95].every((v) => Number.isFinite(v) && (!x.log || v > 0))) return;
	const at = (v) => Math.min(plot.x + plot.w, Math.max(plot.x, plot.px(v)));
	ctx.save();
	ctx.fillStyle = lineLook(item, item.si, c).stroke;
	fillBox(ctx, at(p5), y - 0.75, Math.max(1, at(p95) - at(p5)), 1.5);
	fillBox(ctx, at(p25), y - 2, Math.max(1, at(p75) - at(p25)), 4);
	ctx.fillStyle = c.text;
	fillBox(ctx, at(p50) - 0.75, y - 4, 1.5, 8);
	ctx.restore();
}

const strips = (n) => 6 + n * STRIP;
const drawStrips = (ctx, c, plot, items) => items.forEach((it, i) => drawStrip(ctx, c, plot, it, 3 + (i + 0.5) * STRIP));

/** Words where there is no picture. */
function sayNothing(ctx, c, w, h, words) {
	ctx.font = axisFont(c);
	ctx.fillStyle = c.muted;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillText(words, w / 2, h / 2);
	return null;
}

/**
 * Histograms on one axis: the bars of one series, or the outlines of several
 * in the bins they share.
 *
 * @param {object} opts
 * @param {object[]} opts.items
 * @param {{edges: Float64Array, counts: ArrayLike<number>[], log: boolean}} opts.laid
 * @param {boolean} opts.share    heights as shares of each sample
 * @param {string} opts.unit
 * @param {boolean} [opts.titled] the heights have a title too
 */
function paintBars(ctx, c, w, h, { items, laid, share, unit, limits, titled = false }) {
	const { edges, counts, log } = laid;
	const k = edges.length - 1;
	const heights = counts.map((cs, i) => Array.from(cs, (n) => (share ? (100 * n) / (items[i].summary?.n || 1) : n)));
	const most = Math.max(...heights.map((hs) => Math.max(...hs)));
	const { lo, hi } = reaching({ lo: edges[0], hi: edges[k] }, log, limits.map((l) => l.value));
	const plot = layOut(ctx, c, w, h, {
		x: axisOver(lo, hi, log), y: axisOver(0, most || 1), xTitle: unit, top: strips(items.length), whole: !share,
		yTitle: titled ? (share ? 'share of the realisations (%)' : 'realisations') : '',
	});
	drawAxes(ctx, c, plot);
	const foot = plot.y + plot.h;
	if (items.length === 1) {
		ctx.fillStyle = lineLook(items[0], items[0].si, c).stroke;
		for (let b = 0; b < k; b++) {
			if (!(heights[0][b] > 0)) continue;
			const [x0, x1] = [plot.px(edges[b]), plot.px(edges[b + 1])];
			// A gap between two bars, as every other filled mark here has.
			const gap = Math.min(1, (x1 - x0) / 6);
			fillBox(ctx, x0 + gap, plot.py(heights[0][b]), Math.max(0.5, x1 - x0 - 2 * gap), foot - plot.py(heights[0][b]));
		}
	} else {
		// Up from the foot where there are some and down to it where there are
		// none, not along it: four outlines on one foot are one coloured line.
		const outline = (hs) => {
			ctx.beginPath();
			for (let b = 0; b < k; b++) {
				if (!(hs[b] > 0)) continue;
				if (!(hs[b - 1] > 0)) ctx.moveTo(plot.px(edges[b]), foot);
				ctx.lineTo(plot.px(edges[b]), plot.py(hs[b]));
				ctx.lineTo(plot.px(edges[b + 1]), plot.py(hs[b]));
				if (!(hs[b + 1] > 0)) ctx.lineTo(plot.px(edges[b + 1]), foot);
			}
		};
		// The fills first: they say where the mass is, and an outline over all
		// of them survives being overlapped.
		ctx.globalAlpha = items.length > 6 ? 0.1 : 0.18;
		heights.forEach((hs, i) => { ctx.fillStyle = lineLook(items[i], items[i].si, c).stroke; outline(hs); ctx.fill(); });
		ctx.globalAlpha = 1;
		heights.forEach((hs, i) => {
			const look = lineLook(items[i], items[i].si, c);
			ctx.strokeStyle = look.stroke;
			ctx.lineWidth = Math.min(1.6, look.width);
			ctx.setLineDash(look.dash);
			outline(hs);
			ctx.stroke();
		});
		ctx.setLineDash([]);
	}
	drawStrips(ctx, c, plot, items);
	drawLimits(ctx, c, plot, limits);
	return plot;
}

/**
 * How much of each sample is at or below a value, or over it: a step at each
 * realisation, and between two points of a sample too large to have them all
 * a straight line.
 */
function paintCurves(ctx, c, w, h, { items, over, log, tall, unit, limits, titled = false }) {
	const drawn = items.filter((it) => it.curve?.x.length);
	// Under a logarithmic axis from the 1st percentile: a smallest realisation can be decades under it.
	const range = rangeOf(drawn.map((it) => (log ? [percentile(it, 0.01), it.curve.x[it.curve.x.length - 1]] : it.curve.x)), log);
	if (!range) return sayNothing(ctx, c, w, h, 'nothing to draw here');
	const { lo, hi } = reaching(range, log, limits.map((l) => l.value));
	// One realisation of the largest sample is the least share there is.
	const least = Math.min(...drawn.map((it) => 100 / it.curve.n));
	const floor = tall === 'log' ? 10 ** Math.floor(Math.log10(least) + 1e-9) : 0;
	const plot = layOut(ctx, c, w, h, {
		x: axisOver(lo, hi, log), y: axisOver(floor, 100, tall === 'log'), xTitle: unit, top: strips(items.length),
		yTitle: titled ? `share of the realisations ${over ? 'over it' : 'at or below it'} (%)` : '',
	});
	drawAxes(ctx, c, plot);
	const y = (below) => plot.py(Math.max(floor, 100 * (over ? 1 - below : below)));
	for (const it of drawn) {
		const look = lineLook(it, it.si, c);
		ctx.strokeStyle = look.stroke;
		ctx.lineWidth = look.width;
		ctx.setLineDash(look.dash);
		ctx.lineJoin = 'round';
		ctx.beginPath();
		// From where there are some below it, or to where there are none over
		// it: the foot of the plot is not drawn on.
		let was = shareBelow(it.curve, lo);
		let begun = over || was > 0;
		if (begun) ctx.moveTo(plot.x, y(was));
		it.curve.x.forEach((v, i) => {
			if (!(v > lo) || v > hi) return;
			if (!begun) ctx.moveTo(plot.px(v), y(was));
			else if (stepsTo(it.curve, i)) ctx.lineTo(plot.px(v), y(was));
			begun = true;
			was = it.curve.below[i];
			ctx.lineTo(plot.px(v), y(was));
		});
		if (!over || was < 1) ctx.lineTo(plot.x + plot.w, y(was));
		ctx.stroke();
	}
	ctx.setLineDash([]);
	drawStrips(ctx, c, plot, items);
	drawLimits(ctx, c, plot, limits);
	return plot;
}

/** How much of a sample is over one of the limits on it, in words. */
const overText = (l, n) => `${shareText(l.over / n)} over ${l.name}`;

/**
 * The plot of some series, for a `PlotView`: painted, with what is under the
 * pointer found, marked and said.
 */
function plotOf(items, { how, together, scale, titled, title, words }) {
	const limits = limitsOf(items);
	const unit = [...new Set(items.map((it) => it.unit).filter(Boolean))].join(', ');
	const each = (it) => ({ look: null, name: it.label, item: it });
	const rows = (c, value) => items.map((it, i) => ({ ...each(it), look: lineLook(it, it.si, c), value: value(it, i) }));
	const mine = (hit) => hit.items === items;
	const withUnit = (v) => `${fmtValue(v)}${unit ? ` ${unit}` : ''}`;
	if (how.as === 'bars') {
		const laid = together ?? { edges: items[0].hist?.edges ?? [], counts: [items[0].hist?.counts ?? []], log: !!items[0].hist?.log };
		const k = laid.edges.length - 1;
		return {
			title, words, items,
			paint: (ctx, c, w, h) => {
				if (k < 1) return sayNothing(ctx, c, w, h, 'no spread here');
				// Every realisation the same: no shape to draw.
				if (!(laid.edges[k] > laid.edges[0])) return sayNothing(ctx, c, w, h, `${fmtValue(laid.edges[0])} in every realisation`);
				return paintBars(ctx, c, w, h, { items, laid, share: how.height === 'share', unit, limits, titled });
			},
			find: (plot, x, y) => {
				if (y < 0 || y > plot.y + plot.h) return null;
				const v = plot.axes.x.from((x - plot.x) / plot.w);
				const b = laid.edges.findIndex((e, i) => i < k && v >= e && v <= laid.edges[i + 1]);
				return b < 0 ? null : { key: `${items[0].label}|${b}`, items, b };
			},
			mark: (ctx, c, plot, hit) => {
				if (!mine(hit)) return;
				ctx.fillStyle = c.band;
				fillBox(ctx, plot.px(laid.edges[hit.b]), plot.y, plot.px(laid.edges[hit.b + 1]) - plot.px(laid.edges[hit.b]), plot.h);
			},
			say: ({ b }, c) => ({
				// A bin at the end holds what lies past it as well.
				head: b === 0 && laid.under ? `up to ${withUnit(laid.edges[1])}`
					: b === k - 1 && laid.over ? `${withUnit(laid.edges[b])} and over`
						: `${fmtValue(laid.edges[b])} to ${withUnit(laid.edges[b + 1])}`,
				rows: rows(c, (it, i) => `${laid.counts[i][b].toLocaleString()} (${shareText(laid.counts[i][b] / (it.summary?.n || 1))})`),
			}),
		};
	}
	const over = how.as === 'over';
	const log = scale === 'log' ? items.every((it) => it.summary?.min > 0)
		: scale === 'linear' ? false : (together ? together.log : !!items[0].hist?.log);
	return {
		title, words, items,
		paint: (ctx, c, w, h) => paintCurves(ctx, c, w, h, { items, over, log, tall: how.tall, unit, limits, titled }),
		find: (plot, x, y) => {
			const f = (x - plot.x) / plot.w;
			return f < 0 || f > 1 || y < 0 || y > plot.y + plot.h ? null : { key: `${items[0].label}|${Math.round(x)}`, items, x: plot.axes.x.from(f) };
		},
		mark: (ctx, c, plot, hit) => {
			if (!mine(hit)) return;
			const x = plot.px(hit.x);
			ctx.strokeStyle = c.axis;
			ctx.lineWidth = 1;
			ctx.setLineDash([3, 3]);
			ctx.beginPath();
			ctx.moveTo(x, plot.y);
			ctx.lineTo(x, plot.y + plot.h);
			ctx.stroke();
			ctx.setLineDash([]);
			for (const it of items) {
				const share = shareBelow(it.curve, hit.x);
				const y = plot.py(Math.max(plot.axes.y.lo, 100 * (over ? 1 - share : share)));
				ctx.beginPath();
				ctx.arc(x, y, 3.5, 0, Math.PI * 2);
				ctx.fillStyle = lineLook(it, it.si, c).stroke;
				ctx.fill();
				ctx.lineWidth = 1.5;
				ctx.strokeStyle = c.surface;
				ctx.stroke();
			}
		},
		say: (hit, c) => ({
			head: `${over ? 'over' : 'at or below'} ${withUnit(hit.x)}`,
			rows: rows(c, (it) => { const share = shareBelow(it.curve, hit.x); return shareText(over ? 1 - share : share); }),
		}),
	};
}

/** The numbers of the picture, as rows: a row a bin, or a row a step of a curve. */
function tableOf(items, how, together) {
	const named = (it) => (it.unit ? `${it.label} (${it.unit})` : it.label);
	if (how.as !== 'bars') {
		// A value several realisations have is one row: its first point is the share below it.
		return [['series', 'value', 'share at or below', 'share over'], ...items.flatMap((it) => Array.from(it.curve?.x ?? [], (v, i) => [
			named(it), v, it.curve.below[i], 1 - it.curve.below[i]]).filter((_, i) => it.curve.x[i + 1] !== it.curve.x[i]))];
	}
	if (together) {
		return [['from', 'to', ...items.map(named)], ...Array.from(together.counts[0], (_, b) => [
			together.edges[b], together.edges[b + 1], ...together.counts.map((c) => c[b])])];
	}
	return [['series', 'from', 'to', 'realisations'], ...items.flatMap((it) => Array.from(it.hist?.counts ?? [], (n, b) => [
		named(it), it.hist.edges[b], it.hist.edges[b + 1], n]))];
}

/** What is drawn in one picture, each by its swatch: `mark` gives the mark of its points. */
export function keyOf(items, c, mark = null) {
	return el('div', { className: 'hist-key' }, ...items.map((it) => {
		const look = lineLook(it, it.si, c);
		return el('span', { className: 'hist-key-item' },
			mark ? pointSwatch(mark(it), look.stroke) : paintSwatch(el('span', { className: 'series-swatch' }), look), it.label);
	}));
}

/** A choice in the head over a picture. */
export function headChoice(word, key, now, options, onPick) {
	const pick = el('select', { className: 'hist-arrange', 'aria-label': word });
	pick.dataset.k = key;
	for (const [value, label] of options) pick.append(el('option', { value, selected: value === now }, label));
	pick.addEventListener('change', () => onPick(pick.value));
	return el('label', { className: 'hist-choice' }, word, pick);
}

/** How many realisations a picture of a sample is of, where the categories may leave some of them out. */
export const realisationsSaid = (of, kept = of) => `${kept < of ? `${kept.toLocaleString()} of ` : ''}${of.toLocaleString()} realisations`;

/**
 * Draws the panels into `host`.
 *
 * @param {HTMLElement} host
 * @param {object} opts
 * @param {Array<{label: string, unit: string, hist: object, summary: object, curve: object, style: object, si: number,
 *   limits: Array<{name: string, value: number, over: number}>}>} opts.items  `style` and `si` are
 *   the look each has on the chart (`lineLook`)
 * @param {object|null} opts.together  the items in the same bins (`histogramTogether`)
 * @param {string} opts.when   what the time is, already in words
 * @param {number} opts.of     how many realisations the run drew
 * @param {number} [opts.kept] how many of them the categories leave
 * @param {number} [opts.more] series selected past what is drawn
 * @param {{arrange: 'one'|'each', as: 'bars'|'under'|'over', height: 'count'|'share', tall: 'linear'|'log'}} opts.how
 * @param {(patch: object) => void} [opts.onHow]
 * @returns {PlotView|null}
 */
export function renderHistograms(host, {
	items, together = null, when, of, kept = of, more = 0, how, onHow = null, scale = 'auto',
}) {
	host.replaceChildren();
	if (!items.length) {
		host.append(el('p', { className: 'hint' },
			'Nothing is selected. Tick a series above to see its distribution.'));
		return null;
	}
	const bars = how.as === 'bars';
	const one = how.arrange === 'one' && items.length > 1;
	if (onHow) {
		host.append(el('div', { className: 'hist-head' },
			// The arrangement, offered only where there is more than one thing to arrange.
			items.length > 1 ? headChoice('Draw', 'arrange', how.arrange,
				[['one', 'all in one'], ['each', 'one panel each']], (arrange) => onHow({ arrange })) : null,
			headChoice('As', 'as', how.as, [['bars', 'histogram'], ['under', 'share at or below'], ['over', 'share over']], (as) => onHow({ as })),
			bars ? headChoice('Heights', 'height', how.height, [['count', 'realisations'], ['share', 'share of them']], (height) => onHow({ height }))
				: headChoice('Share', 'tall', how.tall, [['linear', 'linear'], ['log', 'logarithmic']], (tall) => onHow({ tall })),
			infoButton('panel:distribution', () => panelTopic('distribution'))));
	}
	const view = new PlotView(host);
	const run = `${realisationsSaid(of, kept)}, at ${when}.`;
	const left = more ? ` ${more.toLocaleString()} more series are selected than fit here — narrow the picker above.` : '';
	const past = bars ? '' : how.as === 'over' ? ' Each curve is the share of the realisations over the value under it.'
		: ' Each curve is the share of the realisations at or below the value under it.';
	const strip = ' The strips on top run from the 5th to the 95th percentile, thick over the middle half, with a tick at the median.';
	const refused = (bars ? (one ? together?.refused : items.some((i) => i.hist?.refused)) : scale === 'log' && items.some((i) => !(i.summary?.min > 0)))
		? ` ${bars ? 'Logarithmic bins were' : 'A logarithmic axis was'} asked for and cannot be drawn where a sample reaches zero, which has no logarithm; `
			+ `${bars ? 'those are evenly spaced.' : 'those are on a linear one.'}` : '';
	let foot;
	if (one) {
		const units = new Set(items.map((i) => i.unit).filter(Boolean));
		// Nothing varies: there are no bins to share, and each says its value.
		const flat = bars && !together;
		const box = view.plot(plotOf(items, {
			how, together, scale, titled: true,
			words: `${bars ? 'Histograms' : 'Curves'} of ${items.map((i) => i.label).join(', ')} at ${when}`,
		}), 'is-tall');
		const key = keyOf(items, view.colours());
		const panel = el('div', { className: 'hist-panel hist-one' }, flat ? null : box, flat ? el('p', { className: 'hint' },
			`No series varies over the realisations: ${items.map((i) => `${i.label} is ${fmtStat(i.summary?.min)}`).join(', ')}.`) : null, key);
		host.append(panel);
		for (const l of limitsOf(items)) {
			const on = items.map((it) => ({ it, l: it.limits?.find((x) => x.name === l.name && x.value === l.value) })).filter((x) => x.l);
			host.append(el('div', { className: 'scatter-line' }, el('span', {}, `Over ${l.name} (${limitValue(l.value)})`),
				...on.map(({ it, l: x }) => el('span', { className: 'mono' }, `${it.label} ${shareText(x.over / (it.summary?.n || 1))}`))));
		}
		view.key = items.map((it) => ({ label: it.label, series: it, si: it.si }));
		foot = run + left
			+ (units.size > 1 ? ` Mixed units on one axis (${[...units].join(', ')}) — these are not comparable, and one panel each is `
				+ 'the honest picture for them.' : '')
			+ (bars && together ? ` Each outline is one series, counted into ${together.edges.length - 1} bins shared by all of them`
				+ `${together.log ? ', spaced logarithmically' : ''}`
				+ `${together.under || together.over ? '; what lies past the bins is counted in the ones at the ends' : ''}.` : past)
			+ strip + refused;
	} else {
		const grid = el('div', { className: 'hist-grid' });
		for (const item of items) {
			const s = item.summary ?? {};
			const said = [
				`median ${fmtStat(percentile(item, 0.5))}`,
				`5–95% ${fmtStat(percentile(item, 0.05))} to ${fmtStat(percentile(item, 0.95))}`,
				`n ${(s.n ?? 0).toLocaleString()}`,
				...(item.limits ?? []).map((l) => overText(l, s.n || 1)),
			];
			grid.append(el('div', { className: 'hist-panel' },
				el('div', { className: 'hist-name' }, item.label),
				view.plot({
					...plotOf([item], {
						how, scale, title: item.label, titled: items.length === 1,
						words: `${bars ? 'Histogram' : 'Curve'} of ${item.label} at ${when}: ${said.join(', ')}`,
					}),
					lines: [said.slice(0, 3).join('   '), ...said.slice(3)],
				}, items.length === 1 ? 'is-tall' : ''),
				el('div', { className: 'hist-stats mono' }, ...said.map((t) => el('span', {}, t)))));
		}
		if (items.length === 1) grid.classList.add('is-alone');
		host.append(grid);
		// Each panel is binned on its own, so what the count and the spacing came
		// to is a per-panel fact; the foot reports it where every panel agrees and
		// says "each on its own" where they do not.
		const counts = new Set(items.map((i) => Math.max(0, (i.hist?.edges?.length ?? 1) - 1)));
		const logs = new Set(items.map((i) => !!i.hist?.log));
		foot = run + left
			+ (bars ? ` Bars are ${how.height === 'share' ? 'shares of the realisations' : 'counts'}, in `
				+ (counts.size === 1 ? `${[...counts][0]} bins` : 'a count of bins chosen per panel')
				+ (logs.size === 1 ? (logs.has(true) ? ', spaced logarithmically.' : ', evenly spaced.')
					: ', spaced logarithmically where the sample spans decades.') : past)
			+ strip + refused;
	}
	host.append(el('p', { className: 'hint hist-foot' }, foot));
	view.words = run;
	view.table = () => tableOf(items, how, one ? together : null);
	return view;
}

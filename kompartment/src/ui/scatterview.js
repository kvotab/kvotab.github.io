/**
 * The Chart tab's third picture: one output against another, realisation by
 * realisation.
 *
 * Over time says where a quantity went. A distribution says what one quantity
 * came to. Neither says how two of them move *together* -- and that is the
 * question a scatter answers, and the only one of the three where a reader can
 * see the shape of a relationship rather than a number standing for it. *What
 * drove the spread* reports a rank correlation of 0.91; this is the picture
 * that says whether the 0.91 is a line, a curve, a fan, or two clusters with
 * nothing in between.
 *
 * **A point is a realisation.** Its x is one output's value at the chosen time
 * and its y is another's, from the same realisation -- which is why the worker
 * sends these columns unsorted, where every other question about the sample
 * takes them sorted.
 *
 * **The line is least squares, and it is fitted to what is plotted**, on the
 * axes it is plotted on, so it is straight on them. With both logarithmic that
 * is a power law whose slope is the exponent, with one of them an exponential
 * or so much for each tenfold, and with neither the ordinary fit. The equation
 * says which, because `y = 3.2·x^1.4` and `y = 3.2 + 1.4·x` are different
 * claims and the difference is the whole point of choosing the axis. A panel
 * with axes of its own has a fit of its own.
 *
 * **R² is of the line as drawn**, so a curve fitted straight reports the poor
 * number it deserves rather than the good one it would get in logs. The rank
 * correlation beside it is the same on any axes.
 */

import { el } from './parts.js';
import { fmtStat } from './distdialog.js';
import { POINT_MARKS, axisFont, fmtValue, lineLook, markPath } from './chart.js';
import {
	axisOver, drawAxes, drawLimits, inkier, layOut, limitsOf, rangeOf, reaching, roomy,
} from './plotaxes.js';
import { PlotView } from './plotview.js';
import { headChoice, keyOf, realisationsSaid } from './histview.js';
import { lineFit, spearman } from '../domain/sensitivity.js';
import { infoButton } from './infopanel.js';
import { panelTopic } from './panelinfo.js';

/** Points drawn of one series: past this, one realisation in so many. */
export const MOST_POINTS = 20000;

/** Half the size of a point, and how near the pointer has to be to read one. */
const POINT_R = 2.2;
const NEAR = 12;

/** Whether a column is worth a logarithmic axis: positive, and decades wide. */
function wantsLog(cols) {
	const all = rangeOf(cols);
	return !!all && all.lo > 0 && all.hi / all.lo > 100;
}

/**
 * The scale of an axis: as asked for, or what the values call for. A
 * logarithmic one of nothing positive has nothing to show, and is linear.
 */
const scaleOf = (asked, cols) => (asked === 'linear' ? false
	: asked === 'log' ? !!rangeOf(cols, true) : wantsLog(cols));

/** A number of an equation, with a minus sign rather than a hyphen. */
const num = (v) => fmtStat(v).replace(/^-/, '−');
const plus = (v) => `${v < 0 ? '−' : '+'} ${fmtStat(Math.abs(v))}`;

/**
 * The line as an equation, which is what makes the picture quotable: of the
 * values, whichever of the axes are logarithmic.
 */
export function equationOf(fit) {
	if (!fit?.ok) return 'no line: the points do not vary enough to fit one';
	const { a, b, xLog, yLog } = fit;
	if (!yLog) return xLog ? `y = ${num(a)} ${plus(b * Math.LN10)}·log₁₀ x` : `y = ${num(a)} ${plus(b)}·x`;
	// `ln y = a + b·x`, or of `ln x`: e^a in front, where that is a number at all.
	const front = Math.exp(a);
	const whole = front > 1e-300 && front < 1e300;
	if (xLog) return whole ? `y = ${num(front)}·x^${num(b)}` : `y = e^(${num(a)} ${plus(b)}·ln x)`;
	return whole ? `y = ${num(front)}·e^(${num(b)}·x)` : `y = e^(${num(a)} ${plus(b)}·x)`;
}

/** What `lineFit` is to take the logarithms of. */
const translated = (xLog, yLog) => (xLog && yLog ? 'log' : xLog ? 'x' : yLog ? 'y' : 'none');

/** The rank correlation of the pairs that are both numbers. */
function rankCorrelation(x, y) {
	const xs = [];
	const ys = [];
	for (let i = 0; i < Math.min(x.length, y.length); i++) {
		if (Number.isFinite(x[i]) && Number.isFinite(y[i])) { xs.push(x[i]); ys.push(y[i]); }
	}
	return xs.length > 2 ? spearman(xs, ys) : NaN;
}

/** The mark a series' points have: past eight of them the colours begin again. */
const markFor = (s) => POINT_MARKS[lineLook(s, s.si, { series: Array(8).fill(''), surface: '#fff', text: '' }).set % POINT_MARKS.length];

/** Which of `n` realisations are drawn: all of them, or one in so many. */
const stepOf = (n) => Math.max(1, Math.ceil(n / MOST_POINTS));

/**
 * One panel: the points, and the line through them if it was asked for.
 *
 * @param {object} opts
 * @param {{values: Float64Array, label: string, unit: string}} opts.x
 * @param {object[]} opts.ys
 * @param {Array<object|null>} opts.fits  from `lineFit`, on these axes
 */
function paint(ctx, c, w, h, { x, ys, xLog, yLog, fits, limits }) {
	const xr = rangeOf([x.values], xLog);
	const yr = rangeOf(ys.map((s) => s.values), yLog);
	if (!xr || !yr) {
		ctx.font = axisFont(c);
		ctx.fillStyle = c.muted;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText('nothing to plot here', w / 2, h / 2);
		return null;
	}
	const axis = (r, log, on) => {
		const { lo, hi } = reaching(roomy(r, log), log, on.map((l) => l.value));
		return axisOver(lo, hi, log);
	};
	const units = [...new Set(ys.map((s) => s.unit).filter(Boolean))].join(', ');
	const titled = (label, unit) => (unit ? `${label} (${unit})` : label);
	const plot = layOut(ctx, c, w, h, {
		x: axis(xr, xLog, limits.x), y: axis(yr, yLog, limits.y),
		xTitle: titled(x.label, x.unit), yTitle: ys.length === 1 ? titled(ys[0].label, ys[0].unit) : units,
	});
	drawAxes(ctx, c, plot);

	// The points. Small and semi-transparent, because a thousand realisations
	// of a tight relationship are a thousand dots on one line and what is
	// worth seeing is where they pile up.
	const n = x.values.length;
	const step = stepOf(n);
	ys.forEach((s) => {
		ctx.fillStyle = lineLook(s, s.si, c).stroke;
		ctx.globalAlpha = ys.length > 1 ? 0.45 : 0.55;
		const mark = markFor(s);
		for (let i = 0; i < n; i += step) {
			const [a, b] = [x.values[i], s.values[i]];
			if (!Number.isFinite(a) || !Number.isFinite(b) || (xLog && a <= 0) || (yLog && b <= 0)) continue;
			markPath(ctx, mark, plot.px(a), plot.py(b), POINT_R);
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	});
	// The lines, over all of the points: straight, being fitted on these axes,
	// from edge to edge of the plot or to where they leave it.
	const to = (log) => (log ? Math.log : (v) => v);
	ys.forEach((s, k) => {
		const fit = fits[k];
		if (!fit?.ok) return;
		const { x: ax, y: ay } = plot.axes;
		const at = (v) => fit.a + fit.b * to(xLog)(v);
		const [y0, y1] = [to(yLog)(ay.lo), to(yLog)(ay.hi)];
		// Along the axis, the share of it at which the line is at the foot and at the top.
		const [u0, u1] = [at(ax.lo), at(ax.hi)];
		const where = (v) => (v - u0) / (u1 - u0);
		const cuts = u1 === u0 ? [] : [where(y0), where(y1)].sort((p, q) => p - q);
		const from = Math.max(0, cuts[0] ?? 0);
		const until = Math.min(1, cuts[1] ?? 1);
		if (!(until > from) || (u1 === u0 && (u0 < y0 || u0 > y1))) return;
		const place = (f) => [plot.x + f * plot.w, plot.y + plot.h * (1 - (u0 + f * (u1 - u0) - y0) / (y1 - y0))];
		// Nearer the ink than its points, or it is lost in them.
		ctx.strokeStyle = inkier(lineLook(s, s.si, c).stroke, c);
		ctx.lineWidth = 1.75;
		ctx.beginPath();
		ctx.moveTo(...place(from));
		ctx.lineTo(...place(until));
		ctx.stroke();
	});
	drawLimits(ctx, c, plot, limits.x, 'x');
	drawLimits(ctx, c, plot, limits.y, 'y');
	return plot;
}

/**
 * Draws the scatter into `host`.
 *
 * @param {HTMLElement} host
 * @param {object} opts
 * @param {{label: string, unit: string, values: Float64Array, limits: object[]}} opts.x
 * @param {Array<{label: string, unit: string, values: Float64Array, style: object, si: number, limits: object[]}>} opts.ys
 *   `style` and `si` are the look each has on the chart (`lineLook`)
 * @param {ArrayLike<number>|null} [opts.realisations]  which each point is, from nought; in order where nothing is said
 * @param {string} opts.when
 * @param {number} opts.of     how many realisations the run drew
 * @param {number} [opts.kept] how many of them the categories leave
 * @param {{arrange: 'one'|'each', fit: boolean, xScale: string, yScale: string}} opts.how
 * @param {(patch: object) => void} [opts.onHow]
 * @returns {PlotView|null}  whose `hit`, where there is one, has the `realisation` under the pointer
 */
export function renderScatter(host, { x, ys, realisations = null, when, of, kept = of, more = 0, how, onHow = null }) {
	host.replaceChildren();
	if (!x || !ys.length) {
		host.append(el('p', { className: 'hint' },
			'Pick a series for the horizontal axis, and tick the ones to plot against it.'));
		return null;
	}
	const one = how.arrange === 'one' || ys.length === 1;
	const xLog = scaleOf(how.xScale, [x.values]);
	const together = scaleOf(how.yScale, ys.map((s) => s.values));
	const yLogOf = (s) => (one ? together : scaleOf(how.yScale, [s.values]));
	if (onHow) {
		const box = el('input', { type: 'checkbox', checked: how.fit });
		box.dataset.k = 'fit';
		box.addEventListener('change', () => onHow({ fit: box.checked }));
		const scales = [['auto', 'auto'], ['linear', 'linear'], ['log', 'logarithmic']];
		host.append(el('div', { className: 'hist-head' },
			ys.length > 1 ? headChoice('Draw', 'arrange', how.arrange,
				[['one', 'all in one'], ['each', 'one panel each']], (arrange) => onHow({ arrange })) : null,
			headChoice('Across', 'xScale', how.xScale, scales, (xScale) => onHow({ xScale })),
			headChoice('Up', 'yScale', how.yScale, scales, (yScale) => onHow({ yScale })),
			el('label', { className: 'scatter-fit' }, box, 'regression'),
			infoButton('panel:scatter', () => panelTopic('scatter'))));
	}

	const view = new PlotView(host);
	const n = x.values.length;
	const step = stepOf(n);
	const number = (i) => (realisations ? realisations[i] : i) + 1;
	const fits = new Map(ys.map((s) => [s, how.fit ? lineFit(x.values, s.values, { translate: translated(xLog, yLogOf(s)) }) : null]));
	const said = new Map(ys.map((s) => {
		const f = fits.get(s);
		const rho = rankCorrelation(x.values, s.values);
		return [s, [f ? equationOf(f) : '', f?.ok ? `R² = ${f.r2.toFixed(3)}` : '',
			Number.isFinite(rho) ? `rank correlation ${rho.toFixed(3).replace('-', '−')}` : ''].filter(Boolean)];
	}));
	// The pairs an axis cannot show, which are neither drawn nor fitted.
	const unseen = (s) => {
		let k = 0;
		for (let i = 0; i < n; i++) if ((xLog && x.values[i] <= 0) || (yLogOf(s) && s.values[i] <= 0)) k++;
		return k;
	};
	const line = (s) => {
		const out = unseen(s);
		return el('div', { className: 'scatter-line' },
			one ? el('span', { className: 'scatter-name' }, s.label) : null,
			...said.get(s).map((t) => el('span', { className: 'mono' }, t)),
			out ? el('span', { className: 'hist-unit' }, `${out.toLocaleString()} left out — a logarithm needs a positive number`) : null);
	};
	const plotOf = (series, title) => {
		const yLog = one ? together : yLogOf(series[0]);
		const mine = { x: limitsOf([x]), y: limitsOf(series) };
		const shown = (i, s) => Number.isFinite(x.values[i]) && Number.isFinite(s.values[i]) && !(xLog && x.values[i] <= 0) && !(yLog && s.values[i] <= 0);
		return {
			title,
			words: `${series.map((s) => s.label).join(', ')} against ${x.label} at ${when}, a point for each realisation`,
			lines: series.map((s) => [...(series.length > 1 ? [s.label] : []), ...said.get(s)].join('   ')).filter(Boolean),
			paint: (ctx, c, w, h) => paint(ctx, c, w, h, { x, ys: series, xLog, yLog, fits: series.map((s) => fits.get(s)), limits: mine }),
			find: (plot, px, py) => {
				let best = NEAR * NEAR;
				let hit = null;
				for (const s of series) {
					for (let i = 0; i < n; i += step) {
						if (!shown(i, s)) continue;
						const d = (plot.px(x.values[i]) - px) ** 2 + (plot.py(s.values[i]) - py) ** 2;
						if (d < best) { best = d; hit = { key: `${s.label}|${i}`, i, s, realisation: number(i) }; }
					}
				}
				return hit;
			},
			// Marked in every panel: it is one realisation in all of them.
			mark: (ctx, c, plot, { i, s: under }) => {
				for (const s of series) {
					if (!shown(i, s)) continue;
					markPath(ctx, markFor(s), plot.px(x.values[i]), plot.py(s.values[i]), s === under ? 5 : 4);
					ctx.fillStyle = lineLook(s, s.si, c).stroke;
					ctx.fill();
					ctx.lineWidth = s === under ? 2 : 1.25;
					ctx.strokeStyle = c.text;
					ctx.stroke();
				}
			},
			say: ({ i, s }, c) => ({
				head: `Realisation ${number(i).toLocaleString()}`,
				rows: [
					{ name: x.label, value: `${fmtValue(x.values[i])}${x.unit ? ` ${x.unit}` : ''}` },
					{ look: lineLook(s, s.si, c), mark: markFor(s), name: s.label, value: `${fmtValue(s.values[i])}${s.unit ? ` ${s.unit}` : ''}` },
				],
			}),
		};
	};

	if (one) {
		const box = view.plot(plotOf(ys, ''), 'is-tall');
		const panel = el('div', { className: 'hist-panel hist-one' }, box);
		if (ys.length > 1) {
			view.key = ys.map((s) => ({ label: s.label, series: s, si: s.si, mark: markFor(s) }));
			panel.append(keyOf(ys, view.colours(), markFor));
		}
		host.append(panel, el('div', { className: 'scatter-fits' }, ...ys.map(line)));
	} else {
		host.append(el('div', { className: 'hist-grid is-scatter' }, ...ys.map((s) => el('div', { className: 'hist-panel' },
			el('div', { className: 'hist-name' }, s.label), view.plot(plotOf([s], s.label), 'is-mid'), line(s)))));
	}

	const logs = [xLog ? 'across' : null, (one ? together : ys.every(yLogOf)) ? 'up' : null].filter(Boolean);
	const what = `${realisationsSaid(of, kept)} at ${when}, against ${x.label}${x.unit ? ` (${x.unit})` : ''}.`;
	const refused = [how.xScale === 'log' && !xLog ? 'across' : null, how.yScale === 'log' && !ys.every(yLogOf) ? 'up' : null].filter(Boolean);
	host.append(el('p', { className: 'hint hist-foot' }, what
		+ (logs.length ? ` Logarithmic ${logs.join(' and ')}.` : '')
		+ (refused.length ? ` A logarithmic axis was asked for ${refused.join(' and ')} and cannot be drawn: nothing there is positive.` : '')
		+ (more ? ` ${more.toLocaleString()} more series are selected than fit here.` : '')
		+ (step > 1 ? ` One realisation in ${step} is drawn; the lines are fitted to all of them.` : '')
		+ ' One point is one realisation.'));
	view.words = what;
	view.table = () => {
		const named = (s) => (s.unit ? `${s.label} (${s.unit})` : s.label);
		return [['realisation', named(x), ...ys.map(named)],
			...Array.from({ length: n }, (_, i) => [number(i), x.values[i], ...ys.map((s) => s.values[i])])];
	};
	return view;
}

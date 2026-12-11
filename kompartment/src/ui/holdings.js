/**
 * A run on the diagram and the transfer grid: what is read off a run's
 * holdings to tint a block by what it holds and weigh a line by what it
 * carries, at one of the run's output times.
 *
 * The numbers are worked out where the run is held (`heldAndCarried` in
 * ../sim/flows.js): a series for each block that holds some of the nuclide
 * chosen and for each line that carries some. This is what the two views read
 * them through -- which series stands for a sub-system or a folded group,
 * where a value falls between the least and the most a view shows, and the
 * colour and the weight that place is drawn in. Nothing is drawn here and no
 * page is needed: the diagram (./graph.js) and the grid (./matrix.js) do the
 * drawing, each from the same answers.
 *
 * **One scale for a view, over the whole run.** A view's scale runs up to the
 * most any block it draws holds at any output time, so a colour means the same
 * amount from the first time to the last and the picture can be watched
 * changing. It is the view's own: a sub-system's canvas reads to the most held
 * there, not to the most held in the model, which on an assessment is a vault
 * that would leave everything downstream of it one colour.
 */

import { inkFor } from './ink.js';
import { fmtTime as fmtNumber } from './summary.js';

/**
 * How a value is placed between nothing and the most a view shows: evenly, or
 * by its logarithm over so many decades below the most. A release is a
 * millionth of what the waste holds, so the default is logarithmic.
 */
export const SCALES = [
	{ id: 'linear', label: 'Linear', decades: null },
	{ id: 'log3', label: 'Log, 3 decades', decades: 3 },
	{ id: 'log6', label: 'Log, 6 decades', decades: 6 },
	{ id: 'log9', label: 'Log, 9 decades', decades: 9 },
	{ id: 'log12', label: 'Log, 12 decades', decades: 12 },
];

export const DEFAULT_SCALE = 'log6';

/** The scale an id names, or the default for one that names none. */
export function scaleKind(id) {
	return SCALES.find((s) => s.id === id) ?? SCALES.find((s) => s.id === DEFAULT_SCALE);
}

/**
 * A line's width, in the diagram's own units, for the least and the most it
 * carries. The heaviest is the heaviest a line can be given by hand
 * (`EDGE_WIDTHS` in graph.js runs from 1 to 4): an arrowhead is six of its
 * line's widths across, and one heavier than that covers the name of the
 * line beside it.
 */
export const LINE_MIN = 0.8;
export const LINE_MAX = 4;

/** How many steps a ramp is drawn in: more than an eye tells apart. */
const RAMP_STEPS = 64;

/**
 * The ramp where the stylesheet gives none: one hue, from next to the page to
 * far from it, as `--held-1` to `--held-5` are in app.css.
 */
export const RAMP_STOPS = ['#e3effe', '#9dc8f7', '#4a97ee', '#1b64be', '#0e3d7e'];

/**
 * The ramps a Scene or a Profile part may be coloured in where the stylesheet
 * gives none, by their names (`SCENE_COLOUR_SCALES` in ../domain/apps.js), as
 * `--held-green-1` and the rest are: the blue ramp's five lightnesses, and as
 * much colour at each, in a hue of their own -- or in none.
 */
export const SCALE_STOPS = {
	blue: RAMP_STOPS,
	green: ['#e5f2e4', '#a5d2a3', '#54ac54', '#147c1d', '#034f0b'],
	orange: ['#fde9e1', '#f1b499', '#de723f', '#a74306', '#6b2802'],
	grey: ['#ededed', '#c4c4c4', '#949494', '#666666', '#404040'],
};

/** The tokens of the stylesheet a colour scale's five steps are, by its name: blue's are `--held-1` to `--held-5`. */
export function scaleTokens(scale) {
	const head = scale && scale !== 'blue' && SCALE_STOPS[scale] ? `--held-${scale}-` : '--held-';
	return [1, 2, 3, 4, 5].map((i) => `${head}${i}`);
}

/**
 * The ramp a time is coloured on where the stylesheet gives none -- when a
 * shape holds the most, on a picture of a scene -- as `--when-1` to
 * `--when-5` are: the same five lightnesses as the ramp of amounts, in a hue
 * of their own, so that a map of when is not read as one of how much.
 */
export const WHEN_STOPS = ['#f0eafc', '#cbb8f1', '#a47de2', '#764bb2', '#4b2c75'];

/**
 * The ramp a difference is coloured on where the stylesheet gives none, as
 * `--diff-1` to `--diff-5` are: blue for less, red for more, and a grey with
 * no hue for nothing between them, the two arms in equal steps of lightness.
 */
export const DIFF_STOPS = ['#0c54a0', '#74a7e8', '#efefef', '#e1897f', '#932b27'];

/**
 * What the worker sent of a run, ready to be read: the series by name, and
 * the nuclides there are to choose from, the one with the most to begin with
 * first.
 *
 * @param {object} reply  what `heldAndCarried` returns
 * @returns {object} `{family, families, unit, times, held, carried}`, `held`
 *   and `carried` each a Map from a qualified name to its series; `unit` ''
 *   where the blocks have none and null where they are counted in more than
 *   one
 */
export function readHoldings(reply) {
	const held = new Map((reply?.held ?? []).map((e) => [e.name, e.series]));
	const carried = new Map((reply?.carried ?? []).map((e) => [e.name, e.series]));
	let times = 0;
	for (const s of held.values()) { times = s.length; break; }
	const families = [...(reply?.families ?? [])]
		.sort((a, b) => (b.start - a.start) || String(a.name).localeCompare(String(b.name)));
	return {
		family: reply?.family ?? null,
		families,
		unit: reply?.unit === null ? null : reply?.unit ?? '',
		times,
		held,
		carried,
		// Worked out when first asked for: see `heldUnder` and `peakOf`.
		under: null,
		sums: new Map(),
		peaks: new WeakMap(),
	};
}

/** Every sub-system above a qualified name, the nearest first: `A.B` then `A` for `A.B.C`. */
function ancestors(name) {
	const out = [];
	for (let at = name.lastIndexOf('.'); at > 0; at = name.lastIndexOf('.', at - 1)) out.push(name.slice(0, at));
	return out;
}

/** The series added up, a value per output time; null for none. */
function added(h, series) {
	if (!series.length) return null;
	if (series.length === 1) return series[0];
	const total = new Float64Array(h.times);
	for (const s of series) for (let k = 0; k < total.length; k++) total[k] += s[k];
	return total;
}

/**
 * What a sub-system holds: every block in it, however deep, added up. Null
 * for one that holds none of the nuclide. Added up once and kept.
 */
export function heldUnder(h, path) {
	if (!h.under) {
		h.under = new Map();
		for (const name of h.held.keys()) {
			for (const a of ancestors(name)) {
				if (!h.under.has(a)) h.under.set(a, []);
				h.under.get(a).push(name);
			}
		}
	}
	if (!h.sums.has(path)) {
		h.sums.set(path, added(h, (h.under.get(path) ?? []).map((name) => h.held.get(name))));
	}
	return h.sums.get(path);
}

/**
 * What a set of blocks and sub-systems holds between them -- a folded group
 * of the model -- or null where none of it holds any.
 *
 * @param {string[]} names  blocks, by qualified name
 * @param {string[]} [paths]  sub-systems, everything in each counted
 */
export function heldBy(h, names, paths = []) {
	const series = [];
	for (const name of names) {
		const s = h.held.get(name);
		if (s) series.push(s);
	}
	for (const path of paths) {
		const s = heldUnder(h, path);
		if (s) series.push(s);
	}
	return added(h, series);
}

/**
 * What a set of lines carries between them -- the fluxes of one square of the
 * grid across a folded edge -- or null where none of them carries any.
 */
export function carriedBy(h, names) {
	const series = [];
	for (const name of names) {
		const s = h.carried.get(name);
		if (s) series.push(s);
	}
	return added(h, series);
}

/**
 * The most a series comes to over the run, by size: what a scale is drawn up
 * to. Zero for one that is never a number. Read once per series and kept.
 */
export function peakOf(h, series) {
	if (!series) return 0;
	if (!h.peaks.has(series)) {
		let most = 0;
		for (let k = 0; k < series.length; k++) {
			const v = Math.abs(series[k]);
			if (v > most && v !== Infinity) most = v;
		}
		h.peaks.set(series, most);
	}
	return h.peaks.get(series);
}

/**
 * The scale of a view: from nothing, or from so many decades below it, up to
 * `top`, the most the view shows over the run.
 *
 * @returns {object} `{top, floor, log, decades, empty}`; `empty` where there
 *   is nothing above zero to place anything against
 */
export function scaleFor(top, id = DEFAULT_SCALE) {
	const { decades } = scaleKind(id);
	const log = decades != null;
	if (!(top > 0) || top === Infinity) return { top: 0, floor: 0, log, decades, empty: true };
	return { top, floor: log ? top / 10 ** decades : 0, log, decades, empty: false };
}

/**
 * Where a difference falls on a scale either side of nought -- `scaleFor` of
 * the most it comes to either way, its size placed on it evenly or by
 * decades: ½ at nought and at any size below the scale's foot, 0 at the most
 * it is less and 1 at the most it is more. Null for a value that is not a
 * number.
 */
export function positionAcross(scale, value) {
	const p = positionOn(scale, value);
	if (p == null) return null;
	return value < 0 ? 0.5 - p / 2 : 0.5 + p / 2;
}

/**
 * The scale a time is placed on, for a picture of when something happens:
 * from the run's first output time to its last -- evenly, or by the logarithm
 * from its first output time after nought where the part's scale is a
 * logarithmic one, since a run reported to a million years is read in decades
 * of time as it is in decades of amount.
 *
 * @param {ArrayLike<number>} t  the run's output times, in order
 * @param {string} [id]  one of `SCALES`
 * @returns {{from: number, to: number, log: boolean, empty: boolean, before: boolean}}
 *   `before` where the run has output times before `from`, which the scale
 *   places at its foot
 */
export function timeScaleFor(t, id = DEFAULT_SCALE) {
	const n = t?.length ?? 0;
	if (!n) return { from: 0, to: 0, log: false, empty: true, before: false };
	const first = t[0];
	const to = t[n - 1];
	if (scaleKind(id).decades != null) {
		let from = NaN;
		for (let k = 0; k < n; k++) {
			if (t[k] > 0) { from = t[k]; break; }
		}
		if (from > 0 && to > from) return { from, to, log: true, empty: false, before: first < from };
	}
	return { from: first, to, log: false, empty: !(to > first), before: false };
}

/** Where a time falls on a scale of times: 0 at its start or before it, 1 at its end; null for no time. */
export function positionInTime(scale, time) {
	if (time == null || !Number.isFinite(time)) return null;
	if (scale.empty) return 0;
	const f = scale.log
		? (time <= scale.from ? 0 : Math.log10(time / scale.from) / Math.log10(scale.to / scale.from))
		: (time - scale.from) / (scale.to - scale.from);
	return Math.min(1, Math.max(0, f));
}

/**
 * Where a value falls on a scale: 0 at its foot or below it, 1 at its top. By
 * size, so that a flux against its arrow weighs what it carries. Null for a
 * value that is not a number, which is drawn as no value rather than as none
 * held.
 */
export function positionOn(scale, value) {
	if (value == null || Number.isNaN(value)) return null;
	const v = Math.abs(value);
	if (scale.empty || !(v > 0)) return 0;
	if (!scale.log) return Math.min(1, v / scale.top);
	if (v <= scale.floor) return 0;
	return Math.min(1, Math.log10(v / scale.floor) / scale.decades);
}

// --- the colours ------------------------------------------------------------

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** A `#rrggbb` or `#rgb` colour in OKLab, or null for anything else. */
export function oklabOf(color) {
	const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(color ?? '').trim());
	if (!m) return null;
	let hex = m[1];
	if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
	const r = toLinear(parseInt(hex.slice(0, 2), 16) / 255);
	const g = toLinear(parseInt(hex.slice(2, 4), 16) / 255);
	const b = toLinear(parseInt(hex.slice(4, 6), 16) / 255);
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m2 = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [
		0.2104542553 * l + 0.7936177850 * m2 - 0.0040720468 * s,
		1.9779984951 * l - 2.4285922050 * m2 + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m2 - 0.8086757660 * s,
	];
}

/** An OKLab colour as `#rrggbb`, held inside what a screen shows. */
function hexOf([L, a, b]) {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
	const channel = (v) => {
		const c = Math.round(255 * toGamma(Math.min(1, Math.max(0, v))));
		return c.toString(16).padStart(2, '0');
	};
	return `#${channel(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)}`
		+ `${channel(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)}`
		+ `${channel(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)}`;
}

/**
 * The colours a view tints in, from the least to the most: the stops given,
 * joined evenly in OKLab -- where equal steps look equal -- and each with the
 * ink that reads on it.
 *
 * @param {string[]} stops  hex colours, the least first; what is not a hex
 *   colour is left out, and fewer than two is the built-in ramp
 * @param {string[]} [fallback]  the built-in ramp: of amounts, unless said
 * @returns {Array<{fill: string, strong: string, dim: string}>}
 */
export function rampOf(stops, fallback = RAMP_STOPS) {
	let lab = (stops ?? []).map(oklabOf).filter(Boolean);
	if (lab.length < 2) lab = fallback.map(oklabOf);
	const out = [];
	for (let i = 0; i <= RAMP_STEPS; i++) {
		const x = (i / RAMP_STEPS) * (lab.length - 1);
		const at = Math.min(lab.length - 2, Math.floor(x));
		const f = x - at;
		const fill = hexOf(lab[at].map((c, j) => c + (lab[at + 1][j] - c) * f));
		out.push({ fill, ...inkFor(fill) });
	}
	return out;
}

/** The step of a ramp a place on the scale is drawn in. */
export function tintAt(ramp, position) {
	return ramp[Math.round(Math.min(1, Math.max(0, position)) * (ramp.length - 1))];
}

/** A ramp as a CSS gradient from left to right, for the key beside the views. */
export function rampGradient(ramp, steps = 8) {
	const stops = [];
	for (let i = 0; i <= steps; i++) stops.push(tintAt(ramp, i / steps).fill);
	return `linear-gradient(to right, ${stops.join(', ')})`;
}

/** The width a line is drawn at for a place on the scale. */
export function weightAt(position) {
	const p = Math.min(1, Math.max(0, position));
	return Math.round((LINE_MIN + (LINE_MAX - LINE_MIN) * p) * 100) / 100;
}

// --- the words --------------------------------------------------------------

/** An amount with its unit, as the views say it: `1.234e9 Bq`. */
export function amountText(value, unit = '') {
	if (value == null || Number.isNaN(value)) return '—';
	if (!Number.isFinite(value)) return value > 0 ? 'infinite' : 'minus infinity';
	return `${fmtNumber(value)}${unit ? ` ${unit}` : ''}`;
}

/**
 * A difference as a share of what it is a difference from, in a few figures:
 * `0.001 %`, `1.5 %`, `12 %` -- what says whether a difference is large,
 * where the two numbers it is between read alike. Empty where it is nought,
 * or there is nothing to be a share of.
 */
export function shareText(d, of) {
	if (!Number.isFinite(d) || !Number.isFinite(of) || of === 0) return '';
	const p = Math.abs(d / of) * 100;
	if (!(p > 0)) return '';
	return `${String(p >= 10 ? Math.round(p) : Number(p.toPrecision(2)))} %`;
}

/** A difference with its sign, as the views say it: `+1.234e9 Bq`, `−3 Bq`, `0 Bq`. */
export function signedText(value, unit = '') {
	if (value == null || Number.isNaN(value)) return '—';
	const said = amountText(Math.abs(value), unit);
	return value > 0 ? `+${said}` : (value < 0 ? `−${said}` : said);
}

/** What a flux is counted in: the amount's unit per unit of the model's time. */
export function rateUnit(unit, timeUnit) {
	return `${unit || '1'}/${timeUnit || 'time'}`;
}

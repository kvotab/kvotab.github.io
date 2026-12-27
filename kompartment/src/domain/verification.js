/**
 * The problems an installation is verified with: each a model whose answer is
 * known without this tool, from a closed form or from the literature.
 *
 * Whether a model says something true of a repository or a lake is for the
 * people who made it to show. Whether the program solves the equations it is
 * given is something the program can show, and has to be shown where it runs:
 * the numbers come out of this browser's arithmetic, or out of an engine built
 * on this machine, and neither is the one the tool was tested on. So the
 * problems are solved here, by the parts every run is solved by -- the reader
 * of the equations, the decay model, the solvers, the sampling -- and the
 * answers set against the exact ones.
 *
 * What is exact is worked out in this file and nowhere else: by the formulas
 * written beside each problem, with the browser's own `Math`, reading nothing
 * of the tool. Half-lives are written out, not looked up. A mistake in the
 * tool cannot be in both.
 *
 * Each problem:
 *
 *   id, group, title   what it is called and where it is listed
 *   says               what happens in it, in a sentence or two
 *   forms()            the closed form as it is printed: equations of layouts
 *                      (./formula.js), `{left, right}`
 *   where              what its letters stand for, and what else there is to say
 *                      of the exact values, as runs of text (./report.js)
 *   source             where the form, or the numbers, are from
 *   model()            the model, as a project file has it
 *   against()          what is set against what: `of` the series, `is(t)` its
 *                      exact value, null at a time that is not compared;
 *                      `within` where a line of its own is let differ by more
 *                      or less than the rest
 *   within             how much a value may differ
 *   kind               what is done with the model, where that is not one run:
 *                      a sample, shares of the variance, rates of change,
 *                      every solver, or a file (../sim/verify.js)
 *
 * How much is let differ is part of the problem and not of the answer. A run is
 * solved to a relative tolerance of 1e-9, and what the steps leave is some tens
 * of times that; `within` is ten to a hundred times more again, so that another
 * browser's last digits never decide it and a fault always does.
 */

import { big, call, fence, frac, letter, nameLayout, numberLayout, product, relation, row, sum, word } from './formula.js';
import { parsePDF } from './pdf.js';

/** What the problems are of, in the order they are listed. */
export const VERIFICATION_GROUPS = [
	['decay', 'Decay and ingrowth'],
	['transfers', 'Compartments and transfers'],
	['time', 'What changes with time'],
	['barriers', 'Barriers'],
	['chance', 'Chance and sensitivity'],
	['numbers', 'Solvers, arithmetic and files'],
];

/** A value below this share of the largest the series reaches is measured against that share. */
export const FLOOR = 1e-3;

const LN2 = 0.6931471805599453;

/** What every problem is solved at, where it does not say. */
const settings = (o) => ({
	start_time: 0, output_points: 201, spacing: 'linear', solver: 'ndf', rtol: 1e-9, abstol: 1e-12, time_unit: 'year', ...o,
});

const NUCLIDES = 'Radionuclides';
const overNuclides = { index_lists: [NUCLIDES] };
const overNothing = { index_lists: [] };

/** The parts of a model that a problem does not name are empty. */
const model = (o) => ({ parameters: [], compartments: [], transfers: [], expressions: [], ...o });

const listOf = (name, names, more = {}) => ({ name, indices: names.map((n) => ({ name: n, enabled: true })), ...more });
const number = (name, value, unit = '', more = {}) => ({ name, value, unit, ...overNothing, ...more });

/** 1 - e^-x, without losing the digits of a small x. */
const gone = (x) => -Math.expm1(-x);

/* --- the closed forms ------------------------------------------------------- */

/**
 * Bateman's equations for a chain without branches: what there is of member
 * `n` at `t`, from what there was of it and of every member before it.
 *
 * In amounts each member is fed at its parent's decay constant and in activity
 * at its own, which is the whole of the difference between the two.
 *
 * @param {number[]} halfLives  Infinity for a stable end
 * @param {number[]} start
 * @param {{activity: boolean}} how
 * @returns {(n: number) => (t: number) => number}
 */
function bateman(halfLives, start, { activity }) {
	const rate = halfLives.map((h) => LN2 / h);
	return (n) => (t) => {
		let all = 0;
		for (let m = 0; m <= n; m++) {
			let fed = start[m];
			if (!fed) continue;
			for (let i = m + 1; i <= n; i++) fed *= activity ? rate[i] : rate[i - 1];
			let sum = 0;
			for (let j = m; j <= n; j++) {
				let apart = 1;
				for (let k = m; k <= n; k++) if (k !== j) apart *= rate[k] - rate[j];
				sum += Math.exp(-rate[j] * t) / apart;
			}
			all += fed * sum;
		}
		return all;
	};
}

/** e^-x x^n / n!: what is in the n-th of a row of equal compartments, counted from 0. */
function poisson(n, x) {
	let p = Math.exp(-x);
	for (let i = 1; i <= n; i++) p *= x / i;
	return p;
}

/** What has come past the n-th: the same from `n` and on, added up from the largest so that a small one keeps its digits. */
function poissonFrom(n, x) {
	let p = poisson(n, x);
	let sum = 0;
	for (let i = n + 1; p > 1e-18 * sum && i < 1000; i++) {
		sum += p;
		p *= x / i;
	}
	return sum;
}

/** The error function's complement: a power series near 0, a continued fraction beyond. */
function erfc(x) {
	if (x < 0) return 2 - erfc(-x);
	if (x < 2.5) {
		let term = x;
		let sum = x;
		for (let n = 1; Math.abs(term) > 1e-18 * sum; n++) {
			term *= (-x * x) / n;
			sum += term / (2 * n + 1);
		}
		return 1 - (2 / Math.sqrt(Math.PI)) * sum;
	}
	let f = 0;
	for (let n = 200; n >= 1; n--) f = n / 2 / (x + f);
	return Math.exp(-x * x) / Math.sqrt(Math.PI) / (x + f);
}

/** The probability of being below `z` under the standard normal. */
const normal = (z) => 0.5 * erfc(-z / Math.SQRT2);

/** ... below `x` under a triangle from `a` to `b` with its top at `c`, and under two triangles that share the probability equally. */
const triangle = (x, a, b, c) => (x <= a ? 0 : x >= b ? 1
	: x <= c ? (x - a) ** 2 / ((b - a) * (c - a)) : 1 - (b - x) ** 2 / ((b - a) * (b - c)));
const triangles = (x, a, b, c) => (x <= a ? 0 : x >= b ? 1
	: x <= c ? 0.5 * ((x - a) / (c - a)) ** 2 : 1 - 0.5 * ((b - x) / (b - c)) ** 2);

/** What two compartments in a row hold of what the first began with: the second, emptying at `b` what the first hands on at `a`. */
const second = (a, b) => (t) => (a / (b - a)) * (Math.exp(-a * t) - Math.exp(-b * t));

/* --- and as they are printed --------------------------------------------------- */

/** A symbol with what is below it: a letter slanted, a figure upright. */
const sym = (base, ...below) => nameLayout({ base }, { below: below.map((b) => (typeof b !== 'string' ? b : /^\d+$/.test(b) ? word(b) : letter(b))) });
const num = (v) => numberLayout(v);
const raised = (base, up) => ({ k: 'sup', base, up });
const exp = (up) => raised(word('e'), up);
const root = (body) => ({ k: 'root', body });
const less = (first, ...others) => sum([{ sign: '+', body: first }, ...others.map((body) => ({ sign: '−', body }))]);
const plus = (...all) => sum(all.map((body) => ({ sign: '+', body })));
const minus = (body) => sum([{ sign: '−', body }]);
const at = (f, x) => call(f, [x]);
const both = (...items) => ({ k: 'list', items });
const cases = (value, when, otherwise) => ({ k: 'cases', rows: [{ value, when }, { value: otherwise, when: null }] });
const upTo = (from, x, to) => relation('≤', relation('≤', from, x), to);

const [t_, k_, n_, i_, j_, m_, q_, u_, r_, f_, s_, x_] = [...'tknijmqurfsx'].map(letter);
const lambda = sym('λ');
/** What the letters stand for: a text with the letters themselves in it, set as they are in the equations. */
const told = (text, ...signs) => text.flatMap((part, i) => [...(part ? [part] : []), ...(i < signs.length ? [{ math: signs[i] }] : [])]);
/** What is left at a rate for as long as `time`: e to minus their product. */
const left = (rate, time = t_) => exp(minus(row(rate, time)));
const [k1, k2, k3] = ['1', '2', '3'].map((i) => sym('k', i));
const [t1, r1, r2] = [sym('t', '1'), sym('r', '1'), sym('r', '2')];
const over = (above, under) => ({ k: 'slash', over: above, under });
/** The sum of Bateman's equations over the members `j`, from the first to the n-th. */
const batemanSum = (from) => big('∑', from ? upTo(from, j_, n_) : relation('≤', j_, n_), frac(left(sym('λ', 'j')),
	big('∏', both(from ? upTo(from, k_, n_) : relation('≤', k_, n_), relation('≠', k_, j_)), fence(less(sym('λ', 'k'), sym('λ', 'j'))))));
const lakeForm = { left: at(letter('L'), t_), right: row(frac(row(sym('A', '0'), k1), less(k2, k1)), fence(less(left(k1), left(k2)))) };

/* --- the problems ------------------------------------------------------------ */

const DECAY = { 'H-3': 12.32, 'Cs-137': 30.1671, 'C-14': 5700, 'Pu-239': 24110, 'I-129': 1.57e7, 'U-238': 4.468e9 };
const URANIUM = { 'U-238': 4.468e9, 'U-234': 2.455e5, 'Th-230': 7.538e4, 'Ra-226': 1600, 'Pb-210': 22.2 };
const RADIUM = { 'Th-230': 7.538e4, 'Ra-226': 1600, 'Pb-210': 22.2, 'Pb-206': Infinity };

const chain = (halfLives, unit, simulation, start) => model({
	decay_unit: unit,
	index_lists: [listOf(NUCLIDES, Object.keys(halfLives), { for_contaminants: true })],
	simulation: settings(simulation),
	compartments: [{
		name: 'Waste', initial: '0', unit, ...overNuclides, handle_decay: true,
		entries: Object.entries(start).map(([n, v]) => ({ index: { [NUCLIDES]: n }, initial: String(v) })),
	}],
});
const chainAgainst = (halfLives, start, activity) => {
	const names = Object.keys(halfLives);
	const of = bateman(Object.values(halfLives), names.map((n) => start[n] ?? 0), { activity });
	return names.map((n, i) => ({ of: `Waste [${n}]`, is: of(i) }));
};

const ROW = 10;
const LANDSCAPE = { Lake: [1e6, 0.5], Mire: [2e6, 0.02], Forest: [3e6, 0.001] };
const LANDSCAPE_NUCLIDES = { 'Cs-137': 30.1671, 'I-129': 1.57e7 };
const landscape = (n, o) => (t) => LANDSCAPE[o][0] * Math.exp(-(LN2 / LANDSCAPE_NUCLIDES[n] + LANDSCAPE[o][1]) * t);

const FLOW = [[0, 0.02], [50, 0.02], [60, 0.002], [120, 0.002], [150, 0.03], [300, 0.01]];
/** The area under the straight lines between the points of a table, up to `t`. */
function areaUnder(points, t) {
	let area = 0;
	for (let i = 0; i + 1 < points.length && points[i][0] < t; i++) {
		const [a, ya] = points[i];
		const [b, yb] = points[i + 1];
		const upTo = Math.min(t, b);
		area += ((upTo - a) * (2 * ya + ((yb - ya) * (upTo - a)) / (b - a))) / 2;
	}
	return area;
}

/** The path through the rock. `a` is F√(De Rm), whose square is how long the matrix holds a nuclide back. */
const ROCK = { tw: 50, f: 1e5, de: 3.15e-5, eps: 0.0018, rho: 2700, kd: 1e-4 };
const rock = (o) => ({
	...overNuclides, tw: String(ROCK.tw), surface: 'f', f: String(ROCK.f), kd_f: '0', de_m: String(ROCK.de),
	eps_m: String(ROCK.eps), rho_m: String(ROCK.rho), n_f: 20, n_m: 20, o_b: 4, n_b: '', grid: 'matched',
	handle_decay: true, unit: 'Bq/year', ...o,
});
/** What comes out of a path, for a steady inflow of 1, once it has settled: the path's own transfer function at the decay constant. */
function settled(rate, { pe, depth, kd }) {
	const rm = ROCK.eps + ROCK.rho * kd;
	const z = Math.sqrt((rate * rm) / ROCK.de);
	const g = rate + (ROCK.f / ROCK.tw) * ROCK.de * z * Math.tanh(depth * z);
	return Math.exp((pe / 2) * (1 - Math.sqrt(1 + (4 * ROCK.tw * g) / pe)));
}

/** The kinds of distribution a parameter can have, with the probability of being below `x` under each. */
const DRAWN = [
	['Uniform', 'unif(min=1,max=3)', (x) => (x - 1) / 2],
	['Triangular', 'triang(min=1,max=4,mode=2)', (x) => triangle(x, 1, 4, 2)],
	['Double_triangular', 'dtriang(min=1,max=4,mode=2)', (x) => triangles(x, 1, 4, 2)],
	['Normal', 'norm(mean=10,sd=2)', (x) => normal((x - 10) / 2)],
	['Log_uniform', 'logu(min=0.01,max=100)', (x) => Math.log(x / 0.01) / Math.log(1e4)],
	['Log_triangular', 'logt(min=0.1,max=10,mode=0.5)', (x) => triangle(Math.log(x), Math.log(0.1), Math.log(10), Math.log(0.5))],
	['Log_double_triangular', 'logdt(min=0.1,max=10,mode=0.5)', (x) => triangles(Math.log(x), Math.log(0.1), Math.log(10), Math.log(0.5))],
	['Log_normal', 'logn(gm=3,gsd=2)', (x) => normal(Math.log(x / 3) / Math.log(2))],
	['Normal_cut_off', 'norm(mean=10,sd=2,trmin=8,trmax=13)', (x) => (normal((x - 10) / 2) - normal(-1)) / (normal(1.5) - normal(-1))],
];
const DRAWS = 1000;

/** The variances of Ishigami's function, with 7 and 0.1. */
const ISHIGAMI = (() => {
	const one = 0.5 * (1 + (0.1 * Math.PI ** 4) / 5) ** 2;
	const two = 49 / 8;
	const both = (8 * 0.01 * Math.PI ** 8) / 225;
	const all = one + two + both;
	return { x1: [one / all, (one + both) / all], x2: [two / all, two / all], x3: [0, both / all] };
})();

/**
 * What the functions of the equations come to, to seventeen digits: worked out
 * with fifty digits by mpmath 1.3, a library of its own.
 */
export const FUNCTIONS_AT = [
	['exp(1)', 2.718281828459045],
	['exp(-20.5)', 1.2501528663867426e-9],
	['log(10)', 2.302585092994046],
	['log(1.000001)', 9.999994999180668e-7],
	['log10(2)', 0.3010299956639812],
	['log2(10)', 3.321928094887362],
	['power(2.5, 3.7)', 29.67413253642086],
	['2.5^(-3.7)', 0.03369938443095647],
	['2^3^2', 64],
	['sqrt(2)', 1.4142135623730951],
	['hypot(1, 2)', 2.23606797749979],
	['sin(1)', 0.8414709848078965],
	['cos(1)', 0.5403023058681398],
	['tan(1.5)', 14.101419947171719],
	['asin(0.5)', 0.5235987755982989],
	['acos(0.1)', 1.4706289056333368],
	['atan(10)', 1.4711276743037347],
	['atan2(1, -2)', 2.677945044588987],
	['sinh(2)', 3.6268604078470186],
	['cosh(2)', 3.7621956910836314],
	['tanh(0.5)', 0.46211715726000973],
	['asinh(2)', 1.4436354751788103],
	['acosh(2)', 1.3169578969248167],
	['atanh(0.5)', 0.5493061443340549],
	['erf(0.5)', 0.5204998778130465],
	['erfc(3)', 2.2090496998585441e-5],
	['factorial(20)', 2432902008176640000],
	['binomial(40, 17)', 88732378800],
	['mod(-7, 3)', 2],
	['rem(-7, 3)', -1],
	['percentile(50, 3, 1, 2)', 2],
	['pi()', 3.141592653589793],
];

const TWO = { a: 0.05, b: 0.02 };
/** Two compartments in a row, the first emptying into the second: what several problems below are made of. */
const twoInARow = (simulation, more = {}) => model({
	simulation: settings(simulation),
	parameters: [number('k1', TWO.a, '1/year'), number('k2', TWO.b, '1/year')],
	compartments: [{ name: 'Soil', initial: '1e6', unit: 'Bq', ...overNothing }, { name: 'Lake', initial: '0', unit: 'Bq', ...overNothing }],
	transfers: [
		{ name: 'Leaching', from: 'Soil', to: 'Lake', rate: 'k1', ...overNothing },
		{ name: 'Outflow', from: 'Lake', to: null, rate: 'k2', ...overNothing },
	],
	...more,
});
const lakeOfTwo = (t) => (t <= 0 ? 0 : 1e6 * second(TWO.a, TWO.b)(t));

const BATEMAN = 'H. Bateman, The solution of a system of differential equations occurring in the theory of radio-active '
	+ 'transformations, Proc. Cambridge Philos. Soc. 15 (1910), 423–427.';

export const PROBLEMS = [
	{
		id: 'decay',
		group: 'decay',
		title: 'Decay of six nuclides',
		says: 'Six nuclides, with half-lives from 12 years to 4.5 billion, decay for a million years.',
		forms: () => [
			{ left: at(letter('A'), t_), right: row(sym('A', '0'), left(lambda)) },
		],
		where: told`${letter('A')} is the activity, and ${lambda} is ln 2 over the half-life.`,
		source: 'Half-lives from ICRP Publication 107 (2008).',
		within: 1e-6,
		model: () => model({
			decay_unit: 'Bq',
			index_lists: [listOf(NUCLIDES, Object.keys(DECAY), { for_contaminants: true })],
			simulation: settings({ end_time: 1e6, spacing: 'log', output_points: 121 }),
			compartments: [{ name: 'Inventory', initial: '1e12', unit: 'Bq', ...overNuclides, handle_decay: true }],
		}),
		against: () => Object.entries(DECAY).map(([n, h]) => ({ of: `Inventory [${n}]`, is: (t) => 1e12 * 2 ** (-t / h) })),
	},
	{
		id: 'chain-activity',
		group: 'decay',
		title: 'A decay chain, in activity',
		says: 'Pure U-238 lies for ten million years, and U-234, Th-230, Ra-226 and Pb-210 grow in until all five have the same activity. '
			+ 'Their half-lives lie between 22 years and 4.5 billion.',
		forms: () => [
			{
				left: at(sym('A', 'n'), t_),
				right: row(at(sym('A', '1'), num(0)), big('∏', relation('≤', relation('<', num(1), i_), n_), sym('λ', 'i')), batemanSum()),
			},
		],
		where: told`${sym('A', 'n')} is the activity of the ${n_}-th member and ${sym('λ', 'n')} its decay constant; the first is U-238.`,
		source: BATEMAN,
		within: 1e-6,
		model: () => chain(URANIUM, 'Bq', { end_time: 1e7, spacing: 'log', output_points: 141, abstol: 1e-6 }, { 'U-238': 1e12 }),
		against: () => chainAgainst(URANIUM, { 'U-238': 1e12 }, true),
	},
	{
		id: 'chain-amounts',
		group: 'decay',
		title: 'A decay chain, in amounts',
		says: 'A mole of Th-230 and a tenth of one of Ra-226 turn into Pb-206, which is stable, by way of Pb-210. No atom is lost on the way.',
		forms: () => [
			{
				left: at(sym('N', 'n'), t_),
				right: big('∑', relation('≤', m_, n_), row(at(sym('N', 'm'), num(0)),
					big('∏', relation('<', relation('≤', m_, i_), n_), sym('λ', 'i')), batemanSum(m_))),
			},
		],
		where: told`${sym('N', 'n')} is the amount of the ${n_}-th member and ${sym('λ', 'n')} its decay constant. The whole is 1.1 mol throughout.`,
		source: BATEMAN,
		within: 1e-5,
		model: () => ({
			...chain(RADIUM, 'mol', { end_time: 1e6, spacing: 'log', output_points: 121, abstol: 1e-15 }, { 'Th-230': 1, 'Ra-226': 0.1 }),
			index_reductions: [{ name: 'Atoms', target: 'Waste', operation: 'sum', unit: 'mol', index_lists: [] }],
		}),
		against: () => [...chainAgainst(RADIUM, { 'Th-230': 1, 'Ra-226': 0.1 }, false), { of: 'Atoms', is: () => 1.1 }],
	},

	{
		id: 'row',
		group: 'transfers',
		title: 'Ten compartments in a row',
		says: 'A pulse of Tc-99 and Cs-137 passes through ten compartments that hand on a hundredth of what they hold each year, decaying as it goes. '
			+ 'The last one keeps it.',
		forms: () => [
			{
				left: at(sym('C', 'n'), t_),
				right: row(at(sym('C', '1'), num(0)), left(fence(plus(lambda, k_))),
					frac(raised(fence(row(k_, t_)), less(n_, num(1))), { k: 'after', body: fence(less(n_, num(1))), mark: '!' })),
			},
			{
				left: at(sym('C', '10'), t_),
				right: row(at(sym('C', '1'), num(0)), left(lambda), big('∑', relation('≥', i_, num(9)),
					row(left(k_), frac(raised(fence(row(k_, t_)), i_), { k: 'after', body: i_, mark: '!' })))),
			},
		],
		where: told`${sym('C', 'n')} is what is in the ${n_}-th, ${lambda} the decay constant and ${k_} what each hands on in a year, 0.01. ${n_} goes from 1 to 9; the tenth holds what has come past the ninth.`,
		source: 'The equations of a chain whose members all decay alike; also the Erlang distribution.',
		within: 1e-6,
		model: () => model({
			decay_unit: 'Bq',
			index_lists: [listOf(NUCLIDES, ['Tc-99', 'Cs-137'], { for_contaminants: true })],
			simulation: settings({ end_time: 2000 }),
			parameters: [number('k', 0.01, '1/year')],
			compartments: Array.from({ length: ROW }, (_, i) => ({ name: `C${i + 1}`, initial: i ? '0' : '1e6', unit: 'Bq', ...overNuclides, handle_decay: true })),
			transfers: Array.from({ length: ROW - 1 }, (_, i) => ({ name: `T${i + 1}`, from: `C${i + 1}`, to: `C${i + 2}`, rate: 'k', ...overNuclides })),
		}),
		against: () => [['Tc-99', 2.111e5], ['Cs-137', 30.1671]].flatMap(([n, h]) => Array.from({ length: ROW }, (_, i) => ({
			of: `C${i + 1} [${n}]`,
			is: (t) => 1e6 * Math.exp((-LN2 * t) / h) * (i < ROW - 1 ? poisson(i, 0.01 * t) : poissonFrom(ROW - 1, 0.01 * t)),
		}))),
	},
	{
		id: 'inflow',
		group: 'transfers',
		title: 'An inflow that stops',
		says: 'Cs-137 flows into a lake at a steady rate for a hundred years and then not at all; the lake empties and the nuclide decays throughout.',
		forms: () => [
			{
				left: at(letter('A'), t_),
				right: cases(row(frac(q_, plus(k_, lambda)), fence(less(num(1), left(fence(plus(k_, lambda)))))), relation('≤', t_, sym('t', '1')),
					row(at(letter('A'), sym('t', '1')), left(fence(plus(k_, lambda)), fence(less(t_, sym('t', '1')))))),
			},
		],
		where: told`${letter('A')} is the activity in the lake and ${lambda} the decay constant; ${q_} is the inflow, ${k_} the share of the lake that flows out in a year, and ${t1} the year the inflow stops.`,
		source: 'The first-order linear equation, solved on each side of the stop.',
		within: 1e-5,
		model: () => model({
			decay_unit: 'Bq',
			index_lists: [listOf(NUCLIDES, ['Cs-137'], { for_contaminants: true })],
			simulation: settings({ end_time: 400, output_points: 401 }),
			parameters: [number('k', 0.03, '1/year')],
			lookups: [{ name: 'Discharge', unit: 'Bq/year', interpolation: 'below', points: [[0, 1e9], [100, 0]], ...overNothing }],
			compartments: [{ name: 'Lake', initial: '0', unit: 'Bq', ...overNuclides, handle_decay: true }],
			inflows: [{ name: 'Inflow', to: 'Lake', rate: 'Discharge', ...overNuclides }],
			transfers: [{ name: 'Outflow', from: 'Lake', to: null, rate: 'k', ...overNuclides }],
		}),
		against: () => {
			const r = 0.03 + LN2 / 30.1671;
			return [{ of: 'Lake [Cs-137]', is: (t) => (1e9 / r) * (t <= 100 ? gone(r * t) : gone(r * 100) * Math.exp(-r * (t - 100))) }];
		},
	},
	{
		id: 'exchange',
		group: 'transfers',
		title: 'Fast exchange, slow loss',
		says: 'Water and clay trade what they hold several times a day, and the clay loses a hundredth of its share each year. '
			+ 'The two rates are two hundred thousand times apart, which is what makes a model stiff.',
		forms: () => [
			{
				left: at(letter('W'), t_),
				right: frac(plus(row(fence(less(k1, sym('r', '2'))), left(sym('r', '1'))), row(fence(less(sym('r', '1'), k1)), left(sym('r', '2')))),
					less(sym('r', '1'), sym('r', '2'))),
			},
			{
				left: at(letter('C'), t_),
				right: row(frac(row(fence(less(k1, sym('r', '2'))), fence(less(sym('r', '1'), k1))), row(k2, fence(less(sym('r', '1'), sym('r', '2'))))),
					fence(less(left(sym('r', '2')), left(sym('r', '1'))))),
			},
		],
		where: told`${letter('W')} is the water and ${letter('C')} the clay. ${r1} and ${r2} are the roots of ${relation('=', sum([
			{ sign: '+', body: raised(r_, num(2)) }, { sign: '−', body: row(fence(plus(k1, k2, k3)), r_) }, { sign: '+', body: row(k1, k3) },
		]), num(0))}, where ${k1} takes from the water to the clay, ${k2} back again and ${k3} out of the clay.`,
		source: 'The eigenvalues of a matrix of two rows.',
		within: 1e-5,
		model: () => model({
			simulation: settings({ end_time: 1000, spacing: 'log', output_points: 141 }),
			parameters: [number('k1', 1000, '1/year'), number('k2', 500, '1/year'), number('k3', 0.01, '1/year')],
			compartments: [{ name: 'Water', initial: '1', unit: 'mol', ...overNothing }, { name: 'Clay', initial: '0', unit: 'mol', ...overNothing }],
			transfers: [
				{ name: 'Sorption', from: 'Water', to: 'Clay', rate: 'k1', ...overNothing },
				{ name: 'Desorption', from: 'Clay', to: 'Water', rate: 'k2', ...overNothing },
				{ name: 'Loss', from: 'Clay', to: null, rate: 'k3', ...overNothing },
			],
		}),
		against: () => {
			const [k1, k2, k3] = [1000, 500, 0.01];
			const s = k1 + k2 + k3;
			const root = Math.sqrt(s * s - 4 * k1 * k3);
			const fast = (s + root) / 2;
			// The product of the roots over the large one: their difference would lose the small one's digits.
			const slow = (k1 * k3) / fast;
			const p = (k1 - slow) / (fast - slow);
			const q = (fast - k1) / (fast - slow);
			return [
				{ of: 'Water', is: (t) => p * Math.exp(-fast * t) + q * Math.exp(-slow * t) },
				{ of: 'Clay', is: (t) => ((k1 - fast) * p * Math.exp(-fast * t) + (k1 - slow) * q * Math.exp(-slow * t)) / k2 },
			];
		},
	},
	{
		id: 'growth',
		group: 'transfers',
		title: 'Growth towards a limit',
		says: 'Algae grow in proportion to how many there are and are held back in proportion to the square of it: a rate that reads the compartment it empties.',
		forms: () => [
			{ left: at(letter('y'), t_), right: frac(letter('K'), plus(num(1), row(fence(less(frac(letter('K'), sym('y', '0')), num(1))), left(letter('r'))))) },
		],
		where: told`${letter('y')} is how many there are, ${r_} the rate they grow at when they are few, and ${letter('K')} how many there can be.`,
		source: 'P.-F. Verhulst, Notice sur la loi que la population suit dans son accroissement, Corresp. Math. Phys. 10 (1838), 113–121.',
		within: 1e-6,
		model: () => model({
			simulation: settings({ end_time: 40 }),
			parameters: [number('r', 0.5, '1/year'), number('K', 100, 'kg')],
			compartments: [{ name: 'Algae', initial: '1', unit: 'kg', ...overNothing }],
			inflows: [{ name: 'Growth', to: 'Algae', rate: 'r*Algae', ...overNothing }],
			transfers: [{ name: 'Crowding', from: 'Algae', to: null, rate: 'r*Algae/K', ...overNothing }],
		}),
		against: () => [{ of: 'Algae', is: (t) => 100 / (1 + 99 * Math.exp(-0.5 * t)) }],
	},
	{
		id: 'robertson',
		group: 'transfers',
		title: 'Robertson’s reactions',
		says: 'Three reactions whose rates differ by nine orders of magnitude, followed over a hundred billion seconds: the test every stiff solver is put to.',
		forms: () => [
			{
				left: frac(row(word('d'), letter('A')), row(word('d'), t_)),
				right: sum([{ sign: '−', body: row(k1, letter('A')) }, { sign: '+', body: row(k3, letter('B'), letter('C')) }]),
			},
			{ left: frac(row(word('d'), letter('C')), row(word('d'), t_)), right: row(k2, raised(letter('B'), num(2))) },
		],
		where: told`${letter('A')}, ${letter('B')} and ${letter('C')} are 1 between them, and ${k1}, ${k2} and ${k3} are 0.04, ${num(3e7)} and ${num(1e4)} per second. There is no closed form: the values are the reference solution of the literature, after ${num(40)} and after ${num(1e11)} seconds.`,
		source: 'H. H. Robertson (1966), with the reference solution of E. Hairer and G. Wanner, Solving Ordinary Differential Equations II, '
			+ 'and of the Test Set for Initial Value Problem Solvers (ROBER).',
		within: 1e-6,
		model: () => model({
			simulation: settings({ end_time: 1e11, spacing: 'series', output_times: [{ times: [0, 40, 1e11] }], abstol: 1e-16, time_unit: 'second' }),
			parameters: [number('k1', 0.04, '1/second'), number('k2', 3e7, '1/second'), number('k3', 1e4, '1/second')],
			compartments: ['A', 'B', 'C'].map((name) => ({ name, initial: name === 'A' ? '1' : '0', unit: '', ...overNothing })),
			transfers: [
				{ name: 'R1', from: 'A', to: 'B', rate: 'k1', ...overNothing },
				{ name: 'R2', from: 'B', to: 'C', rate: 'k2*B', ...overNothing },
				{ name: 'R3', from: 'B', to: 'A', rate: 'k3*C', ...overNothing },
			],
		}),
		against: () => {
			const known = {
				A: { 40: 0.7158270687193941, 1e11: 0.2083340149701255e-7 },
				B: { 40: 0.9185534764557338e-5, 1e11: 0.8333360770334713e-13 },
				C: { 40: 0.2841637457458413, 1e11: 0.999999979166505 },
			};
			// Each value for itself: A at the end is a fifty-millionth of what it was.
			return Object.entries(known).map(([of, at]) => ({ of, floor: 0, is: (t) => at[t] ?? null }));
		},
	},
	{
		id: 'solubility',
		group: 'transfers',
		title: 'A solubility limit',
		says: 'Only ten moles of a hundred can be dissolved at a time, so the waste leaches at a steady rate until ten are left, and as an exponential from there.',
		forms: () => [
			{
				left: at(letter('m'), t_),
				right: cases(less(sym('m', '0'), row(k_, letter('L'), t_)), relation('≤', t_, sym('t', '1')), row(letter('L'), left(k_, fence(less(t_, sym('t', '1')))))),
			},
		],
		where: told`${m_} is what is left of the waste, ${letter('L')} the most that can be dissolved, and ${relation('=', t1, over(fence(less(sym('m', '0'), letter('L'))), fence(row(k_, letter('L')))))} the time only that is left.`,
		source: 'The two linear equations on either side of the limit.',
		within: 1e-5,
		model: () => model({
			simulation: settings({ end_time: 200 }),
			parameters: [number('k', 0.1, '1/year'), number('Limit', 10, 'mol')],
			compartments: [{ name: 'Waste', initial: '100', unit: 'mol', ...overNothing }, { name: 'Water', initial: '0', unit: 'mol', ...overNothing }],
			transfers: [{ name: 'Leaching', from: 'Waste', to: 'Water', rate: 'k', availability: { scheme: 'limit', limit: 'Limit' }, ...overNothing }],
		}),
		against: () => {
			const left = (t) => (t <= 90 ? 100 - t : 10 * Math.exp(-0.1 * (t - 90)));
			return [{ of: 'Waste', is: left }, { of: 'Water', is: (t) => 100 - left(t) }];
		},
	},
	{
		id: 'landscape',
		group: 'transfers',
		title: 'Two nuclides in three places',
		says: 'A soil over two index lists, with a rate for each place; its sum over the places and the largest of them, for each nuclide.',
		forms: () => [
			{ left: at(sym('A', 'j'), t_), right: row(at(sym('A', 'j'), num(0)), left(fence(plus(lambda, sym('k', 'j'))))) },
		],
		where: told`${sym('A', 'j')} is the activity in the place ${j_}, ${lambda} the decay constant and ${sym('k', 'j')} what leaves the place in a year; then the sum of the three places, and the largest of them.`,
		source: 'Six exponentials, added up.',
		within: 1e-5,
		model: () => model({
			decay_unit: 'Bq',
			index_lists: [listOf(NUCLIDES, Object.keys(LANDSCAPE_NUCLIDES), { for_contaminants: true }), listOf('Object', Object.keys(LANDSCAPE))],
			simulation: settings({ end_time: 300, output_points: 151 }),
			parameters: [{
				name: 'k', value: 0, unit: '1/year', index_lists: ['Object'],
				entries: Object.entries(LANDSCAPE).map(([o, [, value]]) => ({ index: { Object: o }, value })),
			}],
			compartments: [{
				name: 'Soil', initial: '0', unit: 'Bq', index_lists: [NUCLIDES, 'Object'], handle_decay: true,
				entries: Object.entries(LANDSCAPE).map(([o, [start]]) => ({ index: { Object: o }, initial: String(start) })),
			}],
			transfers: [{ name: 'Runoff', from: 'Soil', to: null, rate: 'k', index_lists: [NUCLIDES, 'Object'] }],
			index_reductions: [
				{ name: 'Everywhere', target: 'Soil', operation: 'sum', unit: 'Bq', ...overNuclides },
				{ name: 'Highest', target: 'Soil', operation: 'max', unit: 'Bq', ...overNuclides },
			],
		}),
		against: () => Object.keys(LANDSCAPE_NUCLIDES).flatMap((n) => {
			const each = Object.keys(LANDSCAPE).map((o) => landscape(n, o));
			return [
				...Object.keys(LANDSCAPE).map((o, i) => ({ of: `Soil [${n}, ${o}]`, is: each[i] })),
				{ of: `Everywhere [${n}]`, is: (t) => each.reduce((sum, of) => sum + of(t), 0) },
				{ of: `Highest [${n}]`, is: (t) => Math.max(...each.map((of) => of(t))) },
			];
		}),
	},

	{
		id: 'table',
		group: 'time',
		title: 'A flow read from a table',
		says: 'Soil is leached at a rate that follows a table over time, straight between its points: high, almost nothing under a frozen spell, and high again.',
		forms: () => [
			{ left: at(letter('m'), t_), right: row(sym('m', '0'), exp(minus(at(letter('S'), t_)))) },
		],
		where: told`${m_} is what is in the soil, and ${at(letter('S'), t_)} the area under the straight lines of the table, from the beginning to ${t_}. What has left the soil is in the sea.`,
		source: 'The first-order linear equation with a rate that changes.',
		within: 1e-5,
		model: () => model({
			simulation: settings({ end_time: 300, output_points: 301 }),
			lookups: [{ name: 'Flow', unit: '1/year', interpolation: 'linear', points: FLOW.map((p) => [...p]), ...overNothing }],
			compartments: [{ name: 'Regolith', initial: '1e10', unit: 'Bq', ...overNothing }, { name: 'Sea', initial: '0', unit: 'Bq', ...overNothing }],
			transfers: [{ name: 'Leaching', from: 'Regolith', to: 'Sea', rate: 'Flow', ...overNothing }],
		}),
		against: () => [
			{ of: 'Regolith', is: (t) => 1e10 * Math.exp(-areaUnder(FLOW, t)) },
			{ of: 'Sea', is: (t) => 1e10 * gone(areaUnder(FLOW, t)) },
		],
	},
	{
		id: 'events',
		group: 'time',
		title: 'Events',
		says: 'A landslide in year 40 carries six tenths of a soil into a lake at once. Storms, one in fifty years, each carry a tenth of it there; '
			+ 'an ordinary run has them at their expected rate.',
		forms: () => [
			{
				left: at(letter('A'), t_),
				right: cases(row(sym('A', '0'), left(fence(plus(lambda, row(r_, f_))))), relation('≤', t_, sym('t', '1')),
					row(fence(less(num(1), s_)), sym('A', '0'), left(fence(plus(lambda, row(r_, f_)))))),
			},
		],
		where: told`${letter('A')} is the soil, ${lambda} the decay constant, ${r_} = 0.02 the storms in a year, ${f_} = 0.1 what each of them takes, and ${s_} = 0.6 what the landslide takes at ${t1}. The lake holds the rest of what has not decayed, and ${row(r_, t_)} storms have been.`,
		source: 'The first-order linear equation, solved on each side of the landslide.',
		within: 1e-6,
		model: () => model({
			decay_unit: 'Bq',
			index_lists: [listOf(NUCLIDES, ['Cs-137'], { for_contaminants: true })],
			simulation: settings({ end_time: 100 }),
			compartments: [
				{ name: 'Soil', initial: '1e6', unit: 'Bq', ...overNuclides, handle_decay: true },
				{ name: 'Lake', initial: '0', unit: 'Bq', ...overNuclides, handle_decay: true },
			],
			events: [
				{ name: 'Landslide', timing: 'at', at: '40', sampled: true, actions: [{ kind: 'move', from: 'Soil', to: 'Lake', fraction: '0.6' }], ...overNothing },
				{ name: 'Storms', timing: 'poisson', rate: '0.02', from: '', until: '', sampled: true, actions: [{ kind: 'move', from: 'Soil', to: 'Lake', fraction: '0.1' }], ...overNothing },
			],
		}),
		against: () => {
			const all = (t) => 1e6 * Math.exp((-LN2 * t) / 30.1671);
			// The row at the landslide is what there was before it.
			const share = (t) => (t <= 40 ? 1 : 0.4) * Math.exp(-0.002 * t);
			return [
				{ of: 'Soil [Cs-137]', is: (t) => all(t) * share(t) },
				{ of: 'Lake [Cs-137]', is: (t) => all(t) * (t <= 40 ? gone(0.002 * t) : 1 - share(t)) },
				{ of: 'Storms', is: (t) => 0.02 * t },
			];
		},
	},
	{
		id: 'bounces',
		group: 'time',
		title: 'A bouncing ball',
		says: 'A ball thrown up at 20 m/s bounces twelve times in thirty seconds, leaving the floor at nine tenths of the speed it landed with. '
			+ 'The solver has to stop at every landing, which nobody tells it the time of.',
		forms: () => [
			{ left: letter('h'), right: less(row(sym('v', 'n'), u_), frac(row(letter('g'), raised(u_, num(2))), num(2))) },
			{ left: sym('v', 'n'), right: row(raised(num(0.9), n_), sym('v', '0')) },
		],
		where: told`${letter('h')} is the height, ${sym('v', 'n')} the speed the ball leaves the floor with after the ${n_}-th landing, and ${u_} the time since.`,
		source: 'Free fall.',
		within: 1e-6,
		model: () => model({
			simulation: settings({ end_time: 30, output_points: 601, time_unit: 'second', non_negative: false }),
			parameters: [number('g', 9.81, 'm/second^2'), number('v0', 20, 'm/second'), number('restitution', 0.9)],
			compartments: [{ name: 'Height', initial: '0', unit: 'm', dydt: 'Velocity', non_negative: false, ...overNothing }],
			expressions: [{ name: 'Velocity', equation: 'V_up - g*(time() - T_bounce)', unit: 'm/second', ...overNothing }],
			triggers: [{ name: 'Bounce', first: 'Height', second: '0', direction: 'falling', ...overNothing }],
			snapshots: [
				{ name: 'T_bounce', target: 'time()', initial: '0', trigger: 'Bounce', unit: 'second', ...overNothing },
				{ name: 'V_up', target: 'restitution*g*(time() - T_bounce)/2', initial: 'v0', trigger: 'Bounce', unit: 'm/second', ...overNothing },
			],
		}),
		against: () => [{
			of: 'Height',
			is: (t) => {
				let v = 20;
				let since = t;
				while (since > (2 * v) / 9.81) {
					since -= (2 * v) / 9.81;
					v *= 0.9;
				}
				return v * since - (9.81 * since * since) / 2;
			},
		}],
	},
	{
		id: 'remembered',
		group: 'time',
		title: 'What has been',
		says: 'A pulse passes through a lake, and four blocks remember it: the most there has been, the mean so far, what there was fifty years ago, '
			+ 'and the year it fell below a tenth of what came in.',
		forms: () => [
			lakeForm,
			{ left: sym('t', 'max'), right: frac(at(word('ln'), frac(k1, k2)), less(k1, k2)) },
		],
		where: told`${letter('L')} is the lake, and ${k1} and ${k2} are what leaves the soil and the lake in a year. The lake is at its largest at ${sym('t', 'max')}, its mean is the integral of ${letter('L')} over ${t_}, and the year it falls below a tenth is found by halving.`,
		source: BATEMAN,
		within: 1e-5,
		model: () => twoInARow({ end_time: 300, output_points: 301 }, {
			min_maxes: [{ name: 'Most', target: 'Lake', operation: 'max', unit: 'Bq', ...overNothing }],
			running_means: [{ name: 'Mean', target: 'Lake', unit: 'Bq', ...overNothing }],
			delays: [{ name: 'Fifty_years_ago', target: 'Lake', delay: '50', unit: 'Bq', ...overNothing }],
			triggers: [{ name: 'Below', first: 'Lake', second: '1e5', direction: 'falling', ...overNothing }],
			snapshots: [{ name: 'Year_below', target: 'time', initial: '0', trigger: 'Below', unit: 'year', ...overNothing }],
		}),
		against: () => {
			const { a, b } = TWO;
			const top = Math.log(a / b) / (a - b);
			// When the lake is back at a tenth: by halving, on the way down.
			let [year, below] = [top, 1000];
			for (let i = 0; i < 80; i++) {
				const mid = (year + below) / 2;
				if (lakeOfTwo(mid) > 1e5) year = mid;
				else below = mid;
			}
			return [
				{ of: 'Lake', is: lakeOfTwo },
				// Read off the solver's steps, and the top may fall between two of them.
				{ of: 'Most', is: (t) => lakeOfTwo(Math.min(t, top)), within: 1e-4 },
				{ of: 'Mean', is: (t) => (t > 0 ? ((1e6 * a) / (b - a)) * (gone(a * t) / a - gone(b * t) / b) / t : 0) },
				{ of: 'Fifty_years_ago', is: (t) => lakeOfTwo(t - 50), within: 1e-4 },
				// The row at the fall itself is neither before it nor after.
				{ of: 'Year_below', is: (t) => (Math.abs(t - year) < 0.01 ? null : t < year ? 0 : year) },
			];
		},
	},

	{
		id: 'packages',
		group: 'barriers',
		title: 'Canisters that fail',
		says: 'Canisters fail from year 1,000 as a Weibull distribution says, each giving up all its C-14 at once. Drums fail at a constant rate: '
			+ 'a tenth of what each holds comes out at once, and the rest as its waste dissolves.',
		forms: () => [
			{
				left: at(letter('C'), t_),
				right: row(sym('A', '0'), left(lambda), fence(less(num(1), exp(minus(raised(fence({ k: 'slash', over: fence(less(t_, sym('t', '0'))), under: letter('η') }), num(2))))))),
			},
			{
				left: at(letter('D'), t_),
				right: row(sym('A', '0'), left(lambda), fence(less(num(1), left(letter('h')),
					frac(row(fence(less(num(1), f_)), letter('h'), fence(less(left(letter('d')), left(letter('h'))))), less(letter('h'), letter('d')))), '[', ']')),
			},
		],
		where: told`${letter('C')} is what has come out of the canisters, which fail from ${sym('t', '0')} on with the scale ${letter('η')}, and ${letter('D')} out of the drums, which fail at the rate ${letter('h')}; ${f_} comes out of a drum at once and the rest at the rate ${letter('d')}. ${lambda} is the decay constant.`,
		source: 'The Weibull distribution, and two compartments in a row.',
		within: 1e-6,
		model: () => model({
			decay_unit: 'Bq',
			index_lists: [listOf(NUCLIDES, ['C-14'], { for_contaminants: true })],
			simulation: settings({ end_time: 1e5, abstol: 1e-3 }),
			waste_packages: [
				{
					name: 'Canisters', packages: 1000, inventory: '1e12', irf: '1', degradation_rate: '0', failure: 'weibull',
					fail_start: '1000', fail_scale: '2e4', fail_shape: '2', handle_decay: true, unit: 'Bq/year', ...overNuclides,
				},
				{
					name: 'Drums', packages: 1000, inventory: '1e12', irf: '0.1', degradation_rate: '1e-5', failure: 'exponential',
					fail_start: '0', fail_rate: '1e-4', handle_decay: true, unit: 'Bq/year', ...overNuclides,
				},
			],
			compartments: ['Out_of_canisters', 'Out_of_drums'].map((name) => ({ name, initial: '0', unit: 'Bq', ...overNuclides, handle_decay: true })),
			transfers: [
				{ name: 'Release_1', from: 'Canisters', to: 'Out_of_canisters', rate: 'Canisters', multiply_by_donor: false, unit: 'Bq/year', ...overNuclides },
				{ name: 'Release_2', from: 'Drums', to: 'Out_of_drums', rate: 'Drums', multiply_by_donor: false, unit: 'Bq/year', ...overNuclides },
			],
		}),
		against: () => {
			const [h, d] = [1e-4, 1e-5];
			const all = (t) => 1e12 * Math.exp((-LN2 * t) / 5700);
			return [
				{ of: 'Out_of_canisters [C-14]', is: (t) => (t <= 1000 ? 0 : all(t) * gone(((t - 1000) / 2e4) ** 2)) },
				{ of: 'Out_of_drums [C-14]', is: (t) => all(t) * (gone(h * t) - (0.9 * h * (Math.exp(-d * t) - Math.exp(-h * t))) / (h - d)) },
			];
		},
	},
	{
		id: 'rock',
		group: 'barriers',
		title: 'A path through rock',
		says: 'Nuclides follow a fracture for fifty years while they diffuse into the rock beside it. I-129 is worked out semi-analytically, without dispersion '
			+ 'and with rock that has no end; Ra-226 on cells, with dispersion and five metres of rock, until what comes out is steady.',
		forms: () => [
			{ left: at(sym('I'), t_), right: product([q_, left(lambda), at(word('erfc'), frac(row(letter('F'), root(row(sym('D', 'e'), sym('R', 'm')))), row(num(2), root(less(t_, sym('t', 'w'))))))]) },
			{
				left: sym('Ra'),
				right: product([q_, at(word('exp'), row(frac(sym('Pe'), num(2)),
					fence(less(num(1), root(plus(num(1), frac(row(num(4), sym('t', 'w'), letter('g')), sym('Pe'))))))))]),
			},
			{
				left: letter('g'),
				right: plus(lambda, product([frac(letter('F'), sym('t', 'w')), root(row(sym('D', 'e'), sym('R', 'm'), lambda)),
					at(word('tanh'), row(sym('x', '0'), root(frac(row(sym('R', 'm'), lambda), sym('D', 'e')))))])),
			},
		],
		where: told`${letter('I')} and ${sym('Ra')} are what comes out of I-129 and Ra-226, ${q_} what goes in, and ${lambda} the decay constant. The water is there for ${sym('t', 'w')} = 50 years and is met by the rock over ${letter('F')}; in the rock ${sym('D', 'e')} is the diffusivity, ${sym('R', 'm')} the capacity, porosity and sorption together, and ${sym('x', '0')} the depth; ${sym('Pe')} is the Péclet number.`,
		source: 'I. Neretnieks, Diffusion in the rock matrix: an important factor in radionuclide retardation?, J. Geophys. Res. 85 (1980), 4379–4397; '
			+ 'and the transfer function of FARF31, SKB TR-90-01.',
		within: 1e-6,
		model: () => model({
			decay_unit: 'Bq',
			index_lists: [listOf(NUCLIDES, ['I-129', 'Ra-226'], { for_contaminants: true })],
			simulation: settings({ end_time: 1e6, spacing: 'log', output_points: 121, abstol: 1e-6 }),
			parameters: [
				{ name: 'Kd', value: 0, unit: 'm3/kg', ...overNuclides, entries: [{ index: { [NUCLIDES]: 'I-129' }, value: ROCK.kd }] },
				{ name: 'Fading', value: 0, unit: '1/year', ...overNuclides, entries: [{ index: { [NUCLIDES]: 'I-129' }, value: LN2 / 1.57e7 }] },
			],
			farfields: [
				{ name: 'Exact_path', ...rock({ method: 'semi-analytical', pe: '1/0', pen_dep: '1/0', kd_m: 'Kd' }) },
				{ name: 'Cells', ...rock({ method: 'discretized', pe: '10', pen_dep: '5', kd_m: 'Kd' }) },
			],
			inflows: [
				{ name: 'Leak_1', to: 'Exact_path', rate: '1e6*exp(-Fading*time())', unit: 'Bq/year', ...overNuclides },
				{ name: 'Leak_2', to: 'Cells', rate: '1e6', unit: 'Bq/year', ...overNuclides },
			],
		}),
		against: () => {
			const a = ROCK.f * Math.sqrt(ROCK.de * (ROCK.eps + ROCK.rho * ROCK.kd));
			const [iodine, radium] = [LN2 / 1.57e7, LN2 / 1600];
			const steady = 1e6 * settled(radium, { pe: 10, depth: 5, kd: 0 });
			return [
				{ of: 'Exact_path [I-129]', is: (t) => (t <= ROCK.tw ? 0 : 1e6 * Math.exp(-iodine * t) * erfc(a / (2 * Math.sqrt(t - ROCK.tw)))) },
				// The grid's own error, which the Guide gives as a few parts in a thousand of a peak.
				{ of: 'Cells [Ra-226]', is: (t) => (t > 5e4 ? steady : null), within: 1e-3 },
			];
		},
	},

	{
		id: 'sample',
		group: 'chance',
		title: 'A sample of a thousand',
		says: 'A thousand realisations, with a parameter of every kind of distribution there is, and an amount that decays at a rate drawn from one of them. '
			+ 'A Latin hypercube takes one value from each thousandth of a distribution, so the sample can never be further than a thousandth from it.',
		forms: () => [
			{
				left: letter('D'),
				right: big('max', x_, fence(less(at(sym('F', 'N'), x_), at(letter('F'), x_)), '|', '|')),
			},
		],
		where: told`${at(sym('F', 'N'), x_)} is the share of the sample that is ${x_} or less, and ${at(letter('F'), x_)} the probability of it. ${letter('D')} is ${over(num(1), letter('N'))} at the most.`,
		source: 'The distribution functions, written out; the distance is Kolmogorov and Smirnov’s.',
		kind: 'sample',
		within: 1 / DRAWS,
		measure: 'in probability',
		draws: { iterations: DRAWS, seed: 1 },
		model: () => model({
			simulation: settings({ end_time: 100, output_points: 3 }),
			parameters: [
				number('k', 0.02, '1/year', { pdf: parsePDF('unif(min=0.01,max=0.03)') }),
				...DRAWN.map(([name, pdf]) => number(name, 1, '', { pdf: parsePDF(pdf) })),
			],
			compartments: [{ name: 'Left', initial: '1', unit: 'mol', ...overNothing }],
			transfers: [{ name: 'Loss', from: 'Left', to: null, rate: 'k', ...overNothing }],
		}),
		against: () => [
			...DRAWN.map(([of, , below]) => ({ of, below })),
			// Less is left the faster it goes, so what is below is what drew a rate above. It is solved
			// for and not only drawn, so its last digits are the solver's.
			{ of: 'Left', below: (x) => 1 - Math.min(1, Math.max(0, (-Math.log(x) / 100 - 0.01) / 0.02)), within: 1.01 / DRAWS },
		],
	},
	{
		id: 'shares',
		group: 'chance',
		title: 'Shares of the variance',
		says: 'Ishigami’s function of three inputs, whose third matters only together with the first: how much of the variance each input explains by itself, '
			+ 'and how much it has a hand in, from Sobol’s design of twenty thousand runs.',
		forms: () => [
			{
				left: letter('Y'),
				right: plus(at(word('sin'), sym('x', '1')), product([num(7), at(raised(word('sin'), num(2)), sym('x', '2'))]),
					product([num(0.1), raised(sym('x', '3'), num(4)), at(word('sin'), sym('x', '1'))])),
			},
			{ left: sym('V', '1'), right: row(frac(num(1), num(2)), raised(fence(plus(num(1), frac(row(num(0.1), raised(letter('π'), num(4))), num(5)))), num(2))) },
			{ left: sym('V', '2'), right: frac(raised(num(7), num(2)), num(8)) },
			{ left: sym('V', '13'), right: frac(product([num(8), raised(num(0.1), num(2)), raised(letter('π'), num(8))]), num(225)) },
		],
		where: told`The variance of ${letter('Y')} is the sum of these three. By itself ${sym('x', '1')} explains ${sym('V', '1')} of it, and in all ${sym('V', '1')} and ${sym('V', '13')}; ${sym('x', '2')} explains ${sym('V', '2')}, and ${sym('x', '3')} has a hand in ${sym('V', '13')} alone.`,
		source: 'T. Ishigami and T. Homma, An importance quantification technique in uncertainty analysis for computer models, Proc. ISUMA ’90 (1990), 398–403.',
		kind: 'shares',
		within: 0.05,
		measure: 'of the variance',
		draws: { method: 'sobol', options: { samples: 4000 }, seed: 1, of: 'Y' },
		model: () => model({
			simulation: settings({ end_time: 1, output_points: 2 }),
			parameters: ['x1', 'x2', 'x3'].map((name) => number(name, 1, '', { pdf: parsePDF(`unif(min=${-Math.PI},max=${Math.PI})`) })),
			expressions: [{ name: 'Y', equation: 'sin(x1) + 7*sin(x2)^2 + 0.1*x3^4*sin(x1)', unit: '', ...overNothing }],
		}),
		against: () => Object.entries(ISHIGAMI).flatMap(([x, [alone, all]]) => [
			{ of: x, says: `${x} by itself`, reads: 'S1', value: alone },
			{ of: x, says: `${x} in all`, reads: 'ST', value: all },
		]),
	},
	{
		id: 'rates',
		group: 'chance',
		title: 'Rates of change',
		says: 'How much two compartments in a row change for a small change of either rate, solved beside them as equations of its own.',
		forms: () => [
			{ left: frac(row(word('∂'), letter('S')), row(word('∂'), k1)), right: minus(row(sym('A', '0'), t_, left(k1))) },
			{
				left: frac(row(word('∂'), letter('L')), row(word('∂'), k1)),
				right: row(sym('A', '0'), fence(less(frac(row(k2, fence(less(left(k1), left(k2)))), raised(fence(less(k2, k1)), num(2))), frac(row(k1, t_, left(k1)), less(k2, k1))))),
			},
			{
				left: frac(row(word('∂'), letter('L')), row(word('∂'), k2)),
				right: row(sym('A', '0'), k1, fence(less(frac(row(t_, left(k2)), less(k2, k1)), frac(less(left(k1), left(k2)), raised(fence(less(k2, k1)), num(2)))))),
			},
		],
		where: told`${letter('S')} is the soil and ${letter('L')} the lake, and ${k1} and ${k2} what leaves each of them in a year: the derivatives of the closed form of each.`,
		source: BATEMAN,
		kind: 'rates',
		within: 1e-4,
		by: ['k1', 'k2'],
		model: () => twoInARow({ end_time: 100, output_points: 101 }),
		against: () => {
			const { a, b } = TWO;
			const d = b - a;
			const fall = (t) => Math.exp(-a * t) - Math.exp(-b * t);
			return [
				{ of: 'Soil', by: 'k1', is: (t) => -1e6 * t * Math.exp(-a * t) },
				{ of: 'Lake', by: 'k1', is: (t) => 1e6 * ((b * fall(t)) / (d * d) - (a * t * Math.exp(-a * t)) / d) },
				{ of: 'Lake', by: 'k2', is: (t) => 1e6 * a * (-fall(t) / (d * d) + (t * Math.exp(-b * t)) / d) },
			];
		},
	},

	{
		id: 'solvers',
		group: 'numbers',
		title: 'One problem, every solver',
		says: 'Two compartments in a row, by each of the solvers in turn, at a relative tolerance of 10⁻⁷.',
		forms: () => [
			lakeForm,
		],
		where: told`${letter('L')} is the lake, and ${k1} and ${k2} are what leaves the soil and the lake in a year.`,
		source: BATEMAN,
		kind: 'solvers',
		within: 1e-4,
		model: () => twoInARow({ end_time: 200, output_points: 101, rtol: 1e-7, abstol: 1e-5 }),
		against: () => [{ of: 'Lake', is: lakeOfTwo }],
	},
	{
		id: 'functions',
		group: 'numbers',
		title: 'The functions of the equations',
		says: 'What each function an equation can call comes to. Every browser has a library of them of its own, and so has every engine.',
		where: ['Each to seventeen digits, worked out with fifty.'],
		source: 'mpmath 1.3, with fifty digits.',
		within: 4e-15,
		model: () => model({
			simulation: settings({ end_time: 1, output_points: 2 }),
			expressions: FUNCTIONS_AT.map(([equation], i) => ({ name: `F${i + 1}`, equation, unit: '', ...overNothing })),
		}),
		against: () => FUNCTIONS_AT.map(([says, value], i) => ({ of: `F${i + 1}`, says, is: () => value })),
	},
	{
		id: 'file',
		group: 'numbers',
		title: 'A run saved and opened again',
		says: 'A run is written into a file with its model, packed, unpacked and read back, as Save and Open do it.',
		where: ['Every number as it was, to the last digit.'],
		source: 'The run itself.',
		kind: 'file',
		within: 0,
		model: () => PROBLEMS.find((p) => p.id === 'landscape').model(),
		against: () => [{ of: 'every number' }],
	},
];

/** The problem of that id. */
export const problemOf = (id) => PROBLEMS.find((p) => p.id === id) ?? null;

/* --- setting one against the other --------------------------------------------- */

/**
 * A series set against its exact values: the largest difference there is, as a
 * share of the exact value -- or of `floor` of the largest exact one, where the
 * value is smaller than that, since the last digits of what is almost gone are
 * nobody's question.
 *
 * What is not a number is as far off as a value can be.
 *
 * @param {ArrayLike<number>} t
 * @param {ArrayLike<number>} got
 * @param {(t: number) => number|null} is  null at a time that is not compared
 * @returns {{worst: number, at: number|null, got: number, exact: number, points: number}}
 */
export function setAgainst(t, got, is, floor = FLOOR) {
	const exact = Array.from(t, (x) => is(x));
	const size = exact.reduce((most, x) => (x == null ? most : Math.max(most, Math.abs(x))), 0);
	const out = { worst: 0, at: null, got: NaN, exact: NaN, points: 0 };
	for (let i = 0; i < exact.length; i++) {
		if (exact[i] == null) continue;
		out.points += 1;
		const off = Math.abs(got[i] - exact[i]);
		const by = Math.max(Math.abs(exact[i]), floor * size);
		const share = off === 0 ? 0 : by > 0 && !Number.isNaN(off) ? off / by : Infinity;
		if (out.at === null || share > out.worst) Object.assign(out, { worst: share, at: t[i], got: got[i], exact: exact[i] });
	}
	return out;
}

/**
 * How far a sample is from its distribution: the largest distance between the
 * share of it at or below a value and the probability of being below it.
 *
 * @param {ArrayLike<number>} values
 * @param {(x: number) => number} below
 * @returns {{worst: number, at: number, got: number, exact: number, points: number}}
 *   `at` the value it is at, `got` and `exact` the two shares there
 */
export function sampleAgainst(values, below) {
	const sorted = Float64Array.from(values).sort();
	const n = sorted.length;
	const out = { worst: 0, at: null, got: NaN, exact: NaN, points: n };
	for (let i = 0; i < n; i++) {
		const p = below(sorted[i]);
		for (const share of [i / n, (i + 1) / n]) {
			const off = Number.isNaN(p) ? Infinity : Math.abs(p - share);
			if (out.at === null || off > out.worst) Object.assign(out, { worst: off, at: sorted[i], got: share, exact: p });
		}
	}
	return out;
}

/**
 * How many of the times a run was to give are among those it gave.
 *
 * What came back is set against the exact values at the times it came back
 * with, so a run that stops short is right at every one of them: what it lacks
 * has to be looked for. Times of its own, where something happened in it, are
 * no fault.
 *
 * @param {ArrayLike<number>} asked  in order, as `Project.timeGrid` gives them
 * @param {ArrayLike<number>} given  in order
 */
export function timesGiven(asked, given) {
	const near = 1e-9 * Math.abs(asked[asked.length - 1] - asked[0]);
	let k = 0;
	let there = 0;
	for (let i = 0; i < asked.length; i++) {
		while (k < given.length && !(given[k] >= asked[i] - near)) k += 1;
		if (k < given.length && given[k] <= asked[i] + near) there += 1;
	}
	return there;
}

/** Whether a line of a problem holds: something was compared, and was off by no more than `within`, but for the rounding of that. */
export const holds = (line) => line.points > 0 && line.worst <= line.within * (1 + 1e-9);

/* --- the model to look at ------------------------------------------------------- */

/** How many points of the exact solution a model that is opened carries for a series. */
const POINTS = 25;

/**
 * A problem's model to open in the editor: named, told of, and with the exact
 * solution as points for the chart to set beside each series, taken at the
 * times the run is saved at.
 *
 * @param {object} problem
 * @param {ArrayLike<number>} t  the times of its run
 * @returns {object}
 */
export function modelToOpen(problem, t) {
	const own = problem.model();
	const times = Array.from(t);
	const references = [];
	for (const line of problem.against()) {
		if (!line.is || line.by) continue;
		const all = times.map((x) => [x, line.is(x)]).filter(([, v]) => v != null && Number.isFinite(v));
		const step = Math.max(1, (all.length - 1) / (POINTS - 1));
		const points = [];
		for (let k = 0; Math.round(k) < all.length; k += step) points.push(all[Math.round(k)]);
		if (points.length > 1) references.push({ kind: 'data', name: `Exact ${line.of}`, of: line.of, points, comment: problem.source });
	}
	return {
		name: problem.title,
		description: `${problem.says}\n\nOne of the problems the installation is verified with. ${references.length ? 'The points on the chart are the exact values. ' : ''}${problem.source}`,
		...own,
		...(references.length ? { references } : {}),
	};
}

/**
 * An equation set as mathematics: what stands over what, what is raised, what
 * is a subscript, and which brackets are left to write once that is said.
 *
 * An equation is typed on one line, and `soilLeach / (1 + Kd*rho/porosity)`
 * has to be taken apart to be read: how far does the first bar reach, and what
 * does the second one divide? Set as mathematics the page answers that. This
 * is the half that decides; it knows the language's precedence and nothing
 * about how the answer is written down.
 *
 * The answer is a *layout*, a small tree of plain objects:
 *
 *   sum       {terms: [{sign, body}]}    a + b − c
 *   product   {factors}                  a · b
 *   frac      {over, under}              one over the other
 *   slash     {over, under}              the same on one line, in an exponent
 *   sup       {base, up}                 raised
 *   root      {body}
 *   fence     {open, body, close}        brackets as high as what they hold
 *   call      {name, args}               f(a, b)
 *   list      {items}                    a, b
 *   cases     {rows: [{value, when}]}    a brace, a row for each case; the last
 *                                        row's `when` is null: otherwise
 *   relation  {sign, left, right}        a ≤ b; without a `right`, what a line
 *                                        broken after its sign ends with
 *   logic     {word, items}              a and b
 *   not       {body}
 *   big       {sign, below, body}        ∑ with what it runs over
 *   binom     {over, under}
 *   after     {body, mark}               n!
 *   num       {digits, exp, unit}        1.5 × 10⁻⁵ m
 *   word      {text}                     upright: a function, a nuclide
 *   letter    {text}                     slanted: an index, the time
 *   name      {base, sub, sup, pre, to}  a block of the model
 *   given     {body, on}                 a term that is there where `on` holds
 *   row       {items}                    one after another
 *
 * ./mathtext.js writes one as MathML, as LaTeX and as Word's own mathematics;
 * ./mathmodel.js says what a name in an equation of a model is drawn as, and
 * at which index it is read.
 *
 * **Nothing is worked out or rearranged.** A layout says what was typed, in the
 * order it was typed: brackets that the picture makes needless are left out, a
 * run of divisions goes under one bar, and a minus sign in front of the first
 * factor stands in front of the product. `test/formula.js` reads layouts back
 * as text, with the brackets that are *seen* and no others, and holds what it
 * reads to the number the equation gives.
 */

import { symbolRuns } from './symbol.js';

// --- the pieces ------------------------------------------------------------

export const word = (text) => ({ k: 'word', text: String(text) });
export const letter = (text) => ({ k: 'letter', text: String(text) });
export const row = (...items) => ({ k: 'row', items: items.filter(Boolean) });
export const frac = (over, under) => ({ k: 'frac', over, under });
export const fence = (body, open = '(', close = ')') => ({ k: 'fence', open, body, close });
export const call = (name, args) => ({ k: 'call', name, args });
export const relation = (sign, left, right) => ({ k: 'relation', sign, left, right });

/** Terms added up, each `{sign: '+' | '−', body}`. */
export const sum = (terms) => ({ k: 'sum', terms });

/** Factors multiplied; one alone is itself. */
export const product = (factors) => (factors.length === 1 ? factors[0] : { k: 'product', factors });

/** ∑, or ∏, over what stands below it. */
export const big = (sign, below, body) => ({ k: 'big', sign, below, body });

/**
 * How tightly a layout holds together, for the brackets round it.
 *
 * A fraction, a function's value and a root are one thing to a sum or a
 * product, and have to be in brackets to be raised: a small 2 after a fraction
 * reads as the denominator's.
 */
const LEVEL = {
	cases: 0, or: 1, and: 2, not: 3, relation: 4, sum: 5, product: 6, power: 7, whole: 8, atom: 9,
};

const at = (n, p) => ({ n, p });

/** Whether the first thing seen of it is a minus sign. */
const startsMinus = (n) => n.k === 'sum' && n.terms[0]?.sign === '−';

/** In brackets, unless it holds together at least as tightly as `least`. */
const wrapped = (l, least) => (l.p >= least ? l.n : fence(l.n));

// --- numbers ---------------------------------------------------------------

/** Whole numbers are written out up to here: nobody reads 31557600 as a power. */
const WRITTEN_OUT = 1e8;

/** Digits in threes, from the point outwards, where there are more than four. */
function grouped(digits) {
	const [whole, part] = digits.split('.');
	const left = whole.length > 4 ? whole.replace(/\B(?=(\d{3})+$)/g, '\u2009') : whole;
	return part === undefined ? left : `${left}.${part}`;
}

/**
 * A number as it is written in a text: `0.05`, `31 557 600`, `1.5 × 10⁻⁵`.
 *
 * Every digit it has, since an equation is not the place to round. `digits` is
 * null where there is nothing before the power of ten: 10⁻⁵ and not 1 × 10⁻⁵.
 *
 * @param {number} value  not negative: a sign is the sum's to write
 */
export function numberLayout(value, unit = '') {
	const num = (digits, exp = null) => ({ k: 'num', digits, exp, ...(unit ? { unit } : {}) });
	if (!Number.isFinite(value)) return num('∞');
	const [mantissa, e] = value.toExponential().split('e');
	const exp = Number(e);
	const whole = Number.isInteger(value) && value < WRITTEN_OUT;
	if (value === 0 || whole || (exp >= -3 && value < WRITTEN_OUT)) return num(grouped(String(value)));
	return num(mantissa === '1' ? null : mantissa, exp);
}

// --- names -----------------------------------------------------------------

const GREEK = {
	alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι',
	kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ',
	phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
	// The capitals that are not a Latin letter's twin: a Greek Beta is a B.
	Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ',
	Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};

/** Two letters that are a word of their own, and no symbol: `On_since`, `no_flow`. */
const SHORT_WORDS = new Set(['as', 'at', 'by', 'do', 'if', 'in', 'is', 'no', 'of', 'on', 'or', 'so', 'to', 'up']);

/** What a head short enough to be a symbol is drawn as, or null for a word. */
function symbolHead(head) {
	const [, text, digits] = /^([A-Za-z]+)(\d*)$/.exec(head) ?? [];
	if (!text) return null;
	const below = digits ? [digits] : [];
	if (Object.hasOwn(GREEK, text)) return { base: GREEK[text], sub: below };
	if (text.length === 1) return { base: text, sub: below };
	// The distribution and equilibrium constants, whose second letter is a
	// subscript wherever they are written: Kd, Km, Ka.
	if (/^K[a-z]$/.test(text)) return { base: 'K', sub: [text[1], ...below] };
	return !digits && text.length === 2 && !SHORT_WORDS.has(text.toLowerCase()) ? { base: text, sub: [] } : null;
}

/**
 * What a block's name is drawn as: a letter with something below it, or the
 * name itself.
 *
 * `Kd_soil`, `rho_b`, `V_lake` and `C1` are symbols spelled on one line, and
 * the first underscore is where the subscript begins. `flush_rate` and
 * `Well_concentration` are words, and stay as they are typed: set as a
 * subscript the second word would qualify the first, and a flush rate is not a
 * flush. What tells them apart is how short the head is.
 *
 * A block with a symbol of its own is drawn as that, whatever its name: see
 * `symbolName`.
 *
 * @returns {{base: string, sub: string[]}}
 */
export function nameParts(name) {
	const text = String(name ?? '');
	const cut = text.indexOf('_');
	if (cut === 0) return { base: text, sub: [] };
	const head = symbolHead(cut < 0 ? text : text.slice(0, cut));
	if (!head) return { base: text, sub: [] };
	const rest = cut < 0 ? [] : text.slice(cut + 1).split('_').filter(Boolean);
	// Nothing after the underscore, `k_`: the name as it is.
	if (cut >= 0 && !rest.length) return { base: text, sub: [] };
	return { base: head.base, sub: [...head.sub, ...rest] };
}

/**
 * The layout of a name.
 *
 * @param {{base: string, sub?: string[]}} parts  from `nameParts`
 * @param {{to?: string|null, below?: object[]}} more  `to`: the block it is,
 *   by its full name; `below`: layouts that go after its own subscript, such
 *   as the index it is read at
 */
export function nameLayout({ base, sub = [] }, { to = null, below = [] } = {}) {
	return { k: 'name', base, sub: [...sub.map(word), ...below], sup: null, pre: null, ...(to ? { to } : {}) };
}

/**
 * The layout of a block's own symbol, written in the markup of ./symbol.js.
 *
 * What stands before the first letter goes before it, as the 14 of ¹⁴C, and
 * the letter after it is upright then: an element is not a quantity. A symbol
 * that goes on after its corners, `K<sub>d</sub>C`, is two names in a row, and
 * the last of them carries the index.
 */
export function symbolName(symbol, { to = null, below = [] } = {}) {
	const parts = [];
	let now = null;
	const start = () => {
		now = { k: 'name', base: '', sub: [], sup: null, pre: null, ...(to ? { to } : {}) };
		parts.push(now);
	};
	for (const run of symbolRuns(symbol)) {
		const text = run.text.trim();
		if (!text) continue;
		if (run.sup || run.sub) {
			if (!now) start();
			if (!now.base) {
				now.pre = { ...(now.pre ?? {}), [run.sup ? 'sup' : 'sub']: text };
				now.upright = true;
			} else if (run.sup) now.sup = `${now.sup ?? ''}${text}`;
			else now.sub.push(word(text));
			continue;
		}
		if (!now || now.sub.length || now.sup) start();
		now.base += text;
		if (run.bold) now.bold = true;
	}
	if (!parts.length) start();
	parts[parts.length - 1].sub.push(...below);
	return parts.length === 1 ? parts[0] : { k: 'row', items: parts };
}

// --- how wide --------------------------------------------------------------

/**
 * Roughly how many characters wide a layout is, small print counted as less.
 *
 * For the two choices that go by it: whether an exponential has its argument
 * raised, and where a long equation is broken in a file that cannot do it by
 * itself.
 */
export function widthOf(n) {
	if (!n) return 0;
	const all = (list, between) => list.reduce((s, x) => s + widthOf(x), 0) + between * Math.max(0, list.length - 1);
	const small = 0.7;
	switch (n.k) {
		case 'sum': return n.terms.reduce((s, t, i) => s + widthOf(t.body) + (i || t.sign === '−' ? 3 : 0), 0);
		case 'product': return all(n.factors, 2);
		case 'frac': return Math.max(widthOf(n.over), widthOf(n.under)) + 1;
		case 'slash': return widthOf(n.over) + widthOf(n.under) + 1;
		case 'sup': return widthOf(n.base) + small * widthOf(n.up);
		case 'root': return widthOf(n.body) + 2;
		case 'fence': return widthOf(n.body) + 2;
		case 'call': return widthOf(n.name) + all(n.args, 2) + 2;
		case 'list': return all(n.items, 2);
		case 'cases': return 3 + Math.max(...n.rows.map((r) => widthOf(r.value) + (r.when ? widthOf(r.when) + 4 : 11)));
		case 'relation': return widthOf(n.left) + widthOf(n.right) + 3;
		case 'logic': return all(n.items, n.word.length + 2);
		case 'not': return widthOf(n.body) + 4;
		case 'given': return widthOf(n.body) + widthOf(n.on) + 3;
		case 'big': return Math.max(2, small * widthOf(n.below)) + widthOf(n.body) + 1;
		case 'binom': return Math.max(widthOf(n.over), widthOf(n.under)) + 2;
		case 'after': return widthOf(n.body) + 1;
		case 'num': return (n.digits?.length ?? 0) + (n.exp == null ? 0 : (n.digits ? 5 : 2) + small * String(n.exp).length)
			+ (n.unit ? n.unit.length + 1 : 0);
		case 'name': return n.base.length + small * (Math.max(all(n.sub, 1), (n.sup ?? '').length)
			+ Math.max((n.pre?.sup ?? '').length, (n.pre?.sub ?? '').length));
		case 'row': return all(n.items, 0);
		default: return (n.text ?? '').length;
	}
}

/** Whether a layout stands higher than one line: what a bracket has to grow for. */
export function isTall(n) {
	if (!n || typeof n !== 'object') return false;
	switch (n.k) {
		case 'frac': case 'cases': case 'big': case 'binom': return true;
		case 'sum': return n.terms.some((t) => isTall(t.body));
		case 'product': return n.factors.some(isTall);
		case 'sup': return isTall(n.base);
		case 'call': return n.args.some(isTall);
		case 'list': case 'row': case 'logic': return n.items.some(isTall);
		case 'relation': return isTall(n.left) || isTall(n.right);
		case 'root': case 'fence': case 'not': case 'after': case 'given': return isTall(n.body);
		default: return false;
	}
}

/** What a layout may hold inside it, by the names its kinds give their parts. */
const PARTS = ['name', 'base', 'left', 'over', 'body', 'below', 'under', 'up', 'right', 'items', 'factors', 'args', 'sub', 'on'];

/** Every layout in a layout, in the order it is read; `visit` may be handed a list of them. */
export function walk(n, visit) {
	if (!n || typeof n !== 'object') return;
	if (Array.isArray(n)) { for (const x of n) walk(x, visit); return; }
	visit(n);
	for (const key of PARTS) if (typeof n[key] === 'object') walk(n[key], visit);
	if (n.terms) for (const t of n.terms) walk(t.body, visit);
	if (n.rows) for (const r of n.rows) { walk(r.value, visit); walk(r.when, visit); }
}

const SHAPED = new Set(['frac', 'sup', 'root', 'cases', 'big', 'binom']);

/**
 * Whether being set says something the typed line does not: what a bar
 * reaches, what is raised, which case is which. `a*b + c` is the same either
 * way.
 */
export function isShaped(n) {
	let shaped = false;
	walk(n, (x) => { shaped ||= SHAPED.has(x.k); });
	return shaped;
}

// --- equations -------------------------------------------------------------

const RELATION = { '==': '=', '~=': '≠', '<': '<', '<=': '≤', '>': '>', '>=': '≥' };

/** What a function of the language is called in mathematics, where that differs. */
const CALLED = {
	log: 'ln', sign: 'sgn',
	asin: 'arcsin', acos: 'arccos', atan: 'arctan', asinh: 'arsinh', acosh: 'arcosh', atanh: 'artanh',
};

/** How wide an exponent may be before `e` with it raised is worse than `exp(…)`. */
const RAISED_MOST = 22;

const isLogic = (ast) => (ast.type === 'binary' && (ast.op in RELATION || ast.op === '&&' || ast.op === '||'))
	|| (ast.type === 'call' && ['not', 'and', 'or', 'nand', 'nor', 'xor'].includes(ast.name));

const isIf = (ast) => ast.type === 'cond' || (ast.type === 'call' && ast.name === 'if');

/**
 * The layout of a parsed equation.
 *
 * @param {object} ast  from `parse` in ../parser/parser.js
 * @param {object} [how]
 * @param {(node: object) => object} [how.ref]  the layout of a reference;
 *   without it, its name as `nameParts` reads it, with the indices written
 * @param {(name: string) => object|null} [how.called]  the layout of the name
 *   of a function or a table of the model's own, where it is called; null for
 *   one of the language's
 * @param {Set<string>} [how.taken]  symbols the model uses for something else:
 *   a block called `t` keeps the letter, and the time is then written *time*
 */
export function layoutOf(ast, how = {}) {
	const taken = how.taken ?? new Set();
	const reference = how.ref ?? ((node) => nameLayout(nameParts(node.name),
		{ below: (node.indices ?? []).filter((i) => i != null).map(word) }));
	const fn = (name) => word(CALLED[name] ?? name);

	/** A value: what an operator or a function is given. */
	const value = (node, line) => {
		if (isLogic(node)) return at(fence(truth(node, line).n, '[', ']'), LEVEL.atom);
		if (isIf(node)) return at(casesOf(node, line), LEVEL.cases);
		switch (node.type) {
			case 'num': {
				const n = numberLayout(node.value, node.unit);
				// 10⁻⁵ is a power and 1.5 × 10⁻⁵ a product already.
				const p = n.unit || (n.exp != null && n.digits) ? LEVEL.product : n.exp != null ? LEVEL.power : LEVEL.atom;
				return at(n, p);
			}
			case 'ref': return at(reference(node), LEVEL.atom);
			case 'unary': {
				const of = value(node.operand, line);
				return at(sum([{ sign: '−', body: wrapped(of, LEVEL.product) }]), LEVEL.sum);
			}
			case 'binary': return binary(node, line);
			case 'call': return called(node, line);
			default: return at(word('?'), LEVEL.atom);
		}
	};

	const alone = (node, line) => value(node, line).n;

	/** What is added: a sum's own terms, or the thing itself as one. */
	const termsOf = (l) => (l.n.k === 'sum' ? l.n.terms : [{ sign: '+', body: wrapped(l, LEVEL.sum) }]);

	const binary = (node, line) => {
		if (node.op === '+' || node.op === '-') {
			const left = termsOf(value(node.left, line));
			const right = value(node.right, line);
			if (node.op === '+' && right.n.k === 'sum' && !startsMinus(right.n)) return at(sum([...left, ...right.n.terms]), LEVEL.sum);
			const sign = node.op === '+' ? '+' : '−';
			return at(sum([...left, { sign, body: wrapped(right, LEVEL.product) }]), LEVEL.sum);
		}
		if (node.op === '^') return power(value(node.left, line), node.right);
		return chain(node, line);
	};

	/** Raised: what is up there is on one line, and needs no bracket of its own. */
	const power = (base, up) => at({
		k: 'sup',
		// A name with something raised already has no room for more.
		base: base.p >= LEVEL.atom && !(base.n.k === 'name' && base.n.sup) && base.n.k !== 'row' ? base.n : fence(base.n),
		up: alone(up, true),
	}, LEVEL.power);

	/**
	 * A run of multiplications and divisions, read from the left as the
	 * language does: what is divided by goes under one bar, and what comes
	 * after a bar begins a new factor. `a*b/c/d*e` is a·b over c·d, times e.
	 */
	const chain = (node, line) => {
		const parts = [];
		let from = node;
		while (from.type === 'binary' && (from.op === '*' || from.op === '/')) {
			parts.unshift([from.op, from.right]);
			from = from.left;
		}
		parts.unshift(['*', from]);

		let minus = false;
		const groups = [];
		parts.forEach(([op, part], k) => {
			let l = value(part, line);
			// −a·b is what (−a)·b is, and is how it is written. What the
			// sign had to have in brackets may do without them now: in
			// −(a − b)/c the bar holds it together.
			if (!k && l.n.k === 'sum' && l.n.terms.length === 1 && startsMinus(l.n)) {
				minus = true;
				const { body } = l.n.terms[0];
				l = body.k === 'fence' && body.open === '('
					? at(body.body, body.body.k === 'cases' ? LEVEL.cases : LEVEL.sum) : at(body, LEVEL.product);
			}
			// A product inside this one goes into the row as it stands.
			const factors = l.n.k === 'product' ? l.n.factors.map((f) => at(f, LEVEL.product)) : [l];
			const now = groups[groups.length - 1];
			if (op === '/') now.under.push(...factors);
			else if (!now || now.under.length) groups.push({ over: factors, under: [] });
			else now.over.push(...factors);
		});

		const together = (list, least = LEVEL.product) => (list.length === 1 && !least
			? list[0].n : product(list.map((l) => wrapped(l, least))));
		const factors = [];
		groups.forEach((g, k) => {
			if (!g.under.length) factors.push(...g.over.map((l) => wrapped(l, LEVEL.product)));
			else if (line) {
				// On one line the bar brackets nothing: what is under it has
				// to be one thing, or in brackets, and what comes after it
				// would be read as under it too.
				const under = g.under.length === 1 && g.under[0].p > LEVEL.product
					? g.under[0].n : fence(together(g.under));
				const over = { k: 'slash', over: together(g.over), under };
				factors.push(k < groups.length - 1 ? fence(over) : over);
			} else {
				const alike = (list) => together(list, list.length > 1 ? LEVEL.product : 0);
				factors.push(frac(alike(g.over), alike(g.under)));
			}
		});
		const body = product(factors);
		if (minus) return at(sum([{ sign: '−', body }]), LEVEL.sum);
		return at(body, body.k === 'frac' ? LEVEL.whole : LEVEL.product);
	};

	const called = (node, line) => {
		const { name, args } = node;
		const plain = (label = name) => at(call(fn(label), args.map((a) => alone(a, line))), LEVEL.whole);
		const joined = (op, list) => list.reduce((left, right) => ({ type: 'binary', op, left, right }));
		switch (name) {
			case 'time': return at(taken.has('t') ? word('time') : letter('t'), LEVEL.atom);
			case 'start_time': return at(nameLayout({ base: 't', sub: ['start'] }), LEVEL.atom);
			case 'end_time': return at(nameLayout({ base: 't', sub: ['end'] }), LEVEL.atom);
			case 'pi': return at(taken.has('π') ? word('pi') : letter('π'), LEVEL.atom);
			case 'eps': return at(word('eps'), LEVEL.atom);
			case 'abs': return at(fence(alone(args[0], line), '|', '|'), LEVEL.atom);
			case 'floor': return at(fence(alone(args[0], line), '⌊', '⌋'), LEVEL.atom);
			case 'ceil': return at(fence(alone(args[0], line), '⌈', '⌉'), LEVEL.atom);
			case 'sqrt': return at({ k: 'root', body: alone(args[0], line) }, LEVEL.whole);
			case 'hypot': return at({
				k: 'root',
				body: alone(joined('+', args.map((a) => ({ type: 'binary', op: '^', left: a, right: { type: 'num', value: 2 } }))), line),
			}, LEVEL.whole);
			case 'power': return power(value(args[0], line), args[1]);
			case 'exp': {
				const up = alone(args[0], true);
				if (!taken.has('e') && !isTall(up) && widthOf(up) <= RAISED_MOST) {
					return at({ k: 'sup', base: word('e'), up }, LEVEL.power);
				}
				return plain();
			}
			case 'log10': case 'log2': return at(call(
				{ k: 'name', base: 'log', upright: true, sub: [word(name.slice(3))], sup: null, pre: null },
				[alone(args[0], line)],
			), LEVEL.whole);
			case 'sum': return value(joined('+', args), line);
			case 'prod': return value(joined('*', args), line);
			case 'mean': return args.length === 1 ? value(args[0], line)
				: value({ type: 'binary', op: '/', left: joined('+', args), right: { type: 'num', value: args.length } }, line);
			case 'factorial': return at({ k: 'after', body: wrapped(value(args[0], line), LEVEL.atom), mark: '!' }, LEVEL.whole);
			case 'binomial': return at({ k: 'binom', over: alone(args[0], line), under: alone(args[1], line) }, LEVEL.whole);
			// A table written into the equation: where it is read, then its
			// points, and what it does past its two ends.
			case 'interpolationUseEndValues': case 'interpolationExtrapolation': {
				const points = [];
				for (let i = 1; i < args.length; i += 2) {
					points.push(args[i + 1]
						? fence({ k: 'list', items: [alone(args[i], line), alone(args[i + 1], line)] }) : alone(args[i], line));
				}
				return at(call({
					k: 'name', base: 'interp', upright: true, sup: null, pre: null,
					sub: [word(name === 'interpolationUseEndValues' ? 'ends held' : 'ends extended')],
				}, [alone(args[0], line), ...points]), LEVEL.whole);
			}
			default: {
				const own = how.called?.(name);
				return own ? at(call(own, args.map((a) => alone(a, line))), LEVEL.whole) : plain();
			}
		}
	};

	/** A condition: `a > b`, `a and b`, and a bare value for "is not zero". */
	const truth = (node, line) => {
		if (node.type === 'binary' && node.op in RELATION) {
			return at(relation(RELATION[node.op], wrapped(value(node.left, line), LEVEL.sum),
				wrapped(value(node.right, line), LEVEL.sum)), LEVEL.relation);
		}
		const all = (text, list, p) => at({
			k: 'logic',
			word: text,
			// `and` binds tighter than `or`, and few would bet on it: one
			// inside the other is in brackets either way.
			items: list.map((a) => truth(a, line)).map((l) => (l.n.k === 'logic' ? (l.n.word === text ? l.n : fence(l.n)) : l.n)),
		}, p);
		if (node.type === 'binary' && node.op === '&&') return all('and', [node.left, node.right], LEVEL.and);
		if (node.type === 'binary' && node.op === '||') return all('or', [node.left, node.right], LEVEL.or);
		if (node.type === 'call') {
			switch (node.name) {
				case 'and': return all('and', node.args, LEVEL.and);
				case 'or': return all('or', node.args, LEVEL.or);
				case 'xor': case 'nand': case 'nor':
					return at(call(fn(node.name), node.args.map((a) => truth(a, line).n)), LEVEL.whole);
				case 'not': {
					const of = truth(node.args[0], line);
					return at({ k: 'not', body: of.p >= LEVEL.whole ? of.n : fence(of.n) }, LEVEL.not);
				}
				default:
			}
		}
		return at(relation('≠', wrapped(value(node, line), LEVEL.sum), numberLayout(0)), LEVEL.relation);
	};

	/** `if` within the last branch of `if` is one more row, not a brace in a brace. */
	const casesOf = (node, line) => {
		const rows = [];
		let from = node;
		while (isIf(from)) {
			const [test, then, otherwise] = from.type === 'cond' ? [from.test, from.then, from.otherwise] : from.args;
			rows.push({ value: alone(then, line), when: truth(test, line).n });
			from = otherwise ?? { type: 'num', value: 0 };
		}
		rows.push({ value: alone(from, line), when: null });
		return { k: 'cases', rows };
	};

	return alone(ast, false);
}

/**
 * An equation in the pieces it may be broken between: what it gives a value to
 * with the sign after it, then those of its right side.
 *
 * @param {{left?: object|null, right: object}} equation
 * @param {number} [most]
 */
export function equationPieces({ left = null, right }, most) {
	return [...(left ? [relation('=', left, null)] : []), ...piecesOf(right, most)];
}

/**
 * The pieces a layout may be broken between, for a page that wraps them: the
 * terms of a sum, each with its sign, and the factors of a long product.
 *
 * @param {object} n
 * @param {number} [most]  how wide a piece may be before it is broken itself
 * @returns {object[]} layouts, to be written one after another
 */
export function piecesOf(n, most = 26) {
	if (n.k === 'sum') {
		return n.terms.flatMap((t, i) => {
			const signed = (body) => ({ k: 'sum', terms: [{ sign: t.sign, body }], ...(i ? { goesOn: true } : {}) });
			const [first, ...rest] = widthOf(t.body) > most ? piecesOf(t.body, most) : [t.body];
			return [signed(first), ...rest];
		});
	}
	if (n.k === 'product' && widthOf(n) > most) {
		return n.factors.map((f, i) => (i ? { k: 'product', factors: [f], goesOn: true } : f));
	}
	return [n];
}

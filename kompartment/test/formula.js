/**
 * Equations set as mathematics: which brackets are left when a division is a
 * bar and a power is raised, what a name is drawn as, at which index each is
 * read, a compartment's rate of change, and the three ways a layout is
 * written down.
 *
 * Two of these hold what is printed to a number. An equation made at random is
 * set, read back as text with the brackets that are *seen* and no others, and
 * has to come to what it came to as typed. And the equations of the bundled
 * models are worked out from what is printed of them -- the letters below each
 * name saying which value is meant -- and have to come to what the engine
 * gives for the same state.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '../src/parser/parser.js';
import { FUNCTIONS } from '../src/parser/functions.js';
import * as ed from '../src/domain/edit.js';
import { Project } from '../src/domain/project.js';
import { buildSystem } from '../src/sim/builder.js';
import { ELEMENT_LIST } from '../src/domain/indexlists.js';
import {
	equationPieces, layoutOf, nameLayout, nameParts, numberLayout, piecesOf, symbolName, widthOf,
} from '../src/domain/formula.js';
import { latex, linesOf, mathmlText, omml, unitPieces } from '../src/domain/mathtext.js';
import { mathOf } from '../src/domain/mathmodel.js';
import { parseXML } from '../src/io/xml.js';

const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };
const same = (a, b, what = '') => assert(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`);

export const TESTS = [];
const test = (name, fn) => TESTS.push([`formula: ${name}`, fn]);

const set = (text, how) => layoutOf(parse(text, { calls: () => true }), how);
const tex = (text, how) => latex(set(text, how));

/** Close enough for arithmetic done in another order, or both the same kind of nothing. */
function agree(a, b, by = 1e-9) {
	if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) && Number.isNaN(b);
	if (!Number.isFinite(a) || !Number.isFinite(b)) return a === b;
	return Math.abs(a - b) <= by * Math.max(1e-300, Math.abs(a), Math.abs(b));
}

// --- what is seen, read back -------------------------------------------------

const RELATION = { '=': '==', '≠': '~=', '<': '<', '≤': '<=', '>': '>', '≥': '>=' };
const TYPED = { ln: 'log', sgn: 'sign', arcsin: 'asin', arccos: 'acos', arctan: 'atan', arsinh: 'asinh', arcosh: 'acosh', artanh: 'atanh' };

/**
 * A layout as a line of the language, with a bracket where one is drawn and
 * nowhere else. A bar brackets what is over it and what is under it, a raised
 * thing is raised whole; what a reader would take apart wrongly is taken apart
 * wrongly here.
 */
function seen(n) {
	const all = (list, between) => list.map(seen).join(between);
	switch (n.k) {
		case 'num': return `${(n.digits ?? '').replace(/\u2009/g, '')}${n.exp == null ? '' : `${n.digits ? '*' : ''}10^(${n.exp})`}`;
		case 'letter': return n.text === 't' ? 'time' : 'pi';
		case 'word': return n.text;
		case 'name': return n.base + n.sub.map((s) => s.text).join('');
		case 'sum': return n.terms.map(({ sign, body }, i) => `${sign === '−' ? '-' : i ? '+' : ''}${seen(body)}`).join('');
		case 'product': return all(n.factors, '*');
		case 'frac': return `(${seen(n.over)})/(${seen(n.under)})`;
		case 'slash': return `${seen(n.over)}/${seen(n.under)}`;
		case 'sup': return n.base.k === 'word' && n.base.text === 'e' ? `exp(${seen(n.up)})` : `${seen(n.base)}^(${seen(n.up)})`;
		case 'root': return `sqrt(${seen(n.body)})`;
		case 'fence': return `${{ '|': 'abs', '⌊': 'floor', '⌈': 'ceil' }[n.open] ?? ''}(${seen(n.body)})`;
		case 'call': return `${TYPED[n.name.text] ?? n.name.text ?? seen(n.name)}(${all(n.args, ', ')})`;
		case 'cases': return n.rows.map(({ value, when }) => (when ? `${seen(when)} ? ${seen(value)} : ` : seen(value))).join('');
		case 'relation': return `${seen(n.left)}${RELATION[n.sign]}${seen(n.right)}`;
		case 'logic': return all(n.items, n.word === 'and' ? ' && ' : ' || ');
		case 'not': return `not(${seen(n.body)})`;
		case 'after': return `factorial(${seen(n.body)})`;
		case 'binom': return `binomial(${seen(n.over)}, ${seen(n.under)})`;
		default: throw new Error(`no way to read ${n.k}`);
	}
}

const truthy = (v) => v !== 0;

/** An equation worked out as the language means it. */
function worth(ast, vars) {
	const of = (n) => worth(n, vars);
	switch (ast.type) {
		case 'num': return ast.value;
		case 'ref': return vars[ast.name];
		case 'unary': return -of(ast.operand);
		case 'cond': return truthy(of(ast.test)) ? of(ast.then) : of(ast.otherwise);
		case 'call': return ast.name === 'time' ? vars.time : FUNCTIONS[ast.name].fn(...ast.args.map(of));
		default: {
			const a = of(ast.left);
			const b = of(ast.right);
			switch (ast.op) {
				case '+': return a + b;
				case '-': return a - b;
				case '*': return a * b;
				case '/': return a / b;
				case '^': return a ** b;
				case '<': return Number(a < b);
				case '<=': return Number(a <= b);
				case '>': return Number(a > b);
				case '>=': return Number(a >= b);
				case '==': return Number(a === b);
				case '~=': return Number(a !== b);
				case '&&': return Number(truthy(a) && truthy(b));
				default: return Number(truthy(a) || truthy(b));
			}
		}
	}
}

/** Numbers in the same order every time. */
function numbers(seed) {
	let s = seed;
	return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

/** An equation made at random, as text, with every bracket a tree can want. */
function madeUp(next, deep) {
	const pick = (list) => list[Math.floor(next() * list.length)];
	const make = (d) => {
		// 2e-5 is exactly two times 1e-5, as few numbers are: 1.5e-5 read back as
		// 1.5 times 1e-5 differs in its last digit, and `mod` makes that large.
		if (d <= 0) return pick(['a', 'b', 'c', 'd', 'a', 'b', '2', '0.5', '2e-5', '1e-4', '3', 'time']);
		const x = () => make(d - 1 - Math.floor(next() * 2));
		switch (pick(['+', '+', '-', '-', '*', '*', '*', '/', '/', '/', '^', 'neg', 'neg', 'call', 'two', 'if', 'cond', 'rel', 'log', 'chain', 'chain', 'exp', 'up'])) {
			case '+': return `(${x()}) + (${x()})`;
			case '-': return `(${x()}) - (${x()})`;
			case '*': return `(${x()}) * (${x()})`;
			case '/': return `(${x()}) / (${x()})`;
			case '^': return `(${x()}) ^ ${pick(['2', '3', '(-1)', '0.5', '(a/b)', '(a*b)'])}`;
			case 'neg': return `-(${x()})`;
			case 'call': return `${pick(['abs', 'sqrt', 'sin', 'atan', 'floor', 'ceil', 'log', 'round', 'log10'])}(${x()})`;
			case 'two': return `${pick(['min', 'max', 'sum', 'prod', 'mean', 'hypot', 'power', 'mod'])}(${x()}, ${x()})`;
			case 'if': return `if(${x()}, ${x()}, ${x()})`;
			case 'cond': return `((${x()}) > (${x()}) ? (${x()}) : (${x()}))`;
			case 'rel': return `((${x()}) ${pick(['<', '<=', '>', '>=', '==', '~='])} (${x()}))`;
			case 'log': return pick([() => `((${x()}) && (${x()}))`, () => `((${x()}) || (${x()}))`, () => `not(${x()})`])();
			case 'exp': return `exp(${x()})`;
			case 'up': return `2 ^ (${x()})`;
			// Runs of products and divisions as people type them, unbracketed.
			default: return ['a', 'b', 'c', 'd'].map((v, i) => (i ? pick([' * ', ' / ']) : pick(['', '-'])) + pick([v, `(${x()})`])).join('');
		}
	};
	return make(deep);
}

test('an equation set as mathematics reads back as the equation that was typed', () => {
	const next = numbers(20261223);
	let read = 0;
	for (let k = 0; k < 6000; k++) {
		const text = madeUp(next, 1 + (k % 4));
		const ast = parse(text);
		const shown = seen(layoutOf(ast));
		let back;
		try { back = parse(shown); } catch (e) { throw new Error(`${text}\n  is seen as ${shown}\n  which cannot be read: ${e.message}`); }
		for (let i = 0; i < 3; i++) {
			const vars = { a: 0.2 + 2 * next(), b: 0.2 + 2 * next(), c: 0.2 + 2 * next(), d: 0.2 + 2 * next(), time: 0.3 + next() };
			const typed = worth(ast, vars);
			const again = worth(back, vars);
			// Arithmetic in another order: near a cancellation the last digits
			// are all there is, so that is not what is held to here.
			if (Math.abs(typed) < 1e-9 && Math.abs(again) < 1e-9) continue;
			assert(agree(typed, again, 1e-6), `${text}\n  is seen as ${shown}\n  and comes to ${again}, not ${typed}`);
			if (Number.isFinite(typed)) read += 1;
		}
	}
	assert(read > 9000, `only ${read} of them came to a number`);
});

test('the test above sees a bracket that is missing', () => {
	// The same reading of layouts that are wrong on purpose.
	const vars = { a: 1.5, b: 0.4, c: 0.7, d: 2, time: 1 };
	const name = (text) => nameLayout({ base: text });
	const plus = { k: 'sum', terms: [{ sign: '+', body: name('b') }, { sign: '+', body: name('c') }] };
	for (const [wrong, text] of [
		[{ k: 'product', factors: [name('a'), plus] }, 'a*(b + c)'],
		[{ k: 'sup', base: { k: 'frac', over: name('a'), under: name('b') }, up: numberLayout(2) }, '(a/b)^2'],
		[{ k: 'sum', terms: [{ sign: '+', body: name('a') }, { sign: '−', body: plus }] }, 'a - (b + c)'],
		[{ k: 'slash', over: name('a'), under: { k: 'product', factors: [name('b'), name('c')] } }, 'a/(b*c)'],
	]) assert(!agree(worth(parse(seen(wrong)), vars), worth(parse(text), vars), 1e-6), `${text} without its bracket reads the same`);
});

test('a bar in place of a bracket, and what is under it', () => {
	for (const [typed, shown] of [
		['a / (1 + b*c/d)', '\\frac{a}{1 + \\frac{b \\cdot c}{d}}'],
		['(a + b)/c', '\\frac{a + b}{c}'],
		['a / b / c', '\\frac{a}{b \\cdot c}'],
		['a * b / c * d', '\\frac{a \\cdot b}{c} \\cdot d'],
		['a / b * c / d', '\\frac{a}{b} \\cdot \\frac{c}{d}'],
		['a * (b * c)', 'a \\cdot b \\cdot c'],
		['a * (b + c)', 'a \\cdot (b + c)'],
		['(a + b)*c', '(a + b) \\cdot c'],
		['a - (b - c)', 'a - (b - c)'],
		['a + (b - c)', 'a + b - c'],
		['a - -b', 'a - (-b)'],
		['-(a - b)/c', '-\\frac{a - b}{c}'],
		['-a*b', '-a \\cdot b'],
		['a * -b', 'a \\cdot (-b)'],
		['(a/b)^2', '\\left(\\frac{a}{b}\\right)^{2}'],
		['a^b^c', '(a^{b})^{c}'],
		['(-a)^2', '(-a)^{2}'],
		['-a^2', '-a^{2}'],
		['2^(a/b)', '2^{a/b}'],
		['2^(a/(b*c))', '2^{a/(b \\cdot c)}'],
		['2^(a/b*c)', '2^{(a/b) \\cdot c}'],
		['sqrt(a^2 + b^2)', '\\sqrt{a^{2} + b^{2}}'],
		['hypot(a, b)', '\\sqrt{a^{2} + b^{2}}'],
		['sin(a)^2', '(\\sin(a))^{2}'],
		['abs(a - b)', '\\lvert a - b \\rvert'],
		['exp(-a*time)', '\\mathrm{e}^{-a \\cdot t}'],
		['exp(a/(b + c) - d*time() + a*b*c*d*2)', '\\exp\\left(\\frac{a}{b + c} - d \\cdot t + a \\cdot b \\cdot c \\cdot d \\cdot 2\\right)'],
		['ln(a) + log10(b)', '\\ln(a) + \\log_{10}(b)'],
		['2*pi', '2 \\cdot \\pi'],
		['mean(a, b, c)', '\\frac{a + b + c}{3}'],
		['factorial(a + 1)', '(a + 1)!'],
		['binomial(a, 2)', '\\binom{a}{2}'],
	]) assert(tex(typed) === shown, `${typed} is ${tex(typed)}, not ${shown}`);
});

test('a condition: rows for its cases, words between, and 1 or 0 where it is a number', () => {
	same(tex('if(a > b, a, c)'), '\\begin{cases} a & \\text{if } a > b \\\\ c & \\text{otherwise} \\end{cases}');
	// A choice in the last branch is one more row; one in the first is not.
	same(set('if(a > 1, 1, if(a > 0, 2, 3))').rows.length, 3, 'an if in an if');
	same(set('a > 1 ? 1 : a > 0 ? 2 : 3').rows.length, 3, 'the same as ? :');
	same(set('if(a > 1, if(a > 2, 1, 2), 3)').rows.length, 2, 'an if in the first branch');
	same(set('if(a, b)').rows[1].value.digits, '0', 'no third argument is nought');
	// A bare value asks whether it is nought.
	same(tex('if(a, 1, 0)'), '\\begin{cases} 1 & \\text{if } a \\neq 0 \\\\ 0 & \\text{otherwise} \\end{cases}');
	same(tex('if(a > 1 && (b < 2 || c), 1, 0)').includes('a > 1 \\text{ and } (b < 2 \\text{ or } c \\neq 0)'), true, 'and, or');
	same(tex('if(not(a > b), 1, 0)').includes('\\text{not } (a > b)'), true, 'not');
	// As a number it is 1 or 0, which is what the square brackets say.
	same(tex('(a > b) * c'), '[a > b] \\cdot c');
	same(tex('2*if(a > b, 1, 0)').startsWith('2 \\cdot \\left(\\begin{cases}'), true, 'a brace among factors is in brackets');
});

test('numbers: every digit, powers of ten where they are easier read', () => {
	const shown = (v, unit) => latex(numberLayout(v, unit));
	for (const [v, text] of [
		[0, '0'], [1, '1'], [0.05, '0.05'], [0.001, '0.001'], [0.0001, '10^{-4}'], [1.5e-5, '1.5 \\times 10^{-5}'],
		[2.8e-6, '2.8 \\times 10^{-6}'], [1000, '1000'], [10000, '10\\,000'], [31557600, '31\\,557\\,600'],
		[1e12, '10^{12}'], [6.02214076e23, '6.02214076 \\times 10^{23}'], [123456.75, '123\\,456.75'], [1e8, '10^{8}'],
	]) assert(shown(v) === text, `${v} is ${shown(v)}, not ${text}`);
	same(shown(0.01, 'm'), '0.01\\,\\mathrm{m}', 'with a unit');
	same(unitPieces('m^3/kg'), [{ text: 'm', up: '3' }, { text: '/kg', up: null }], 'a unit in pieces');
	same(unitPieces('m^-2 s^-1'), [{ text: 'm', up: '−2' }, { text: ' s', up: '−1' }], 'a unit with negative powers');
	// A number with a power of ten is a product already: raised, it needs a bracket.
	same(tex('1.5e-5^2'), '(1.5 \\times 10^{-5})^{2}');
	same(tex('1e-5^2'), '(10^{-5})^{2}');
});

test('names: a letter with something below it, a Greek one, or the name as it is', () => {
	for (const [name, base, sub] of [
		['C1', 'C', ['1']], ['p12', 'p', ['12']], ['Kd', 'K', ['d']], ['Kd_soil', 'K', ['d', 'soil']], ['V_lake', 'V', ['lake']],
		['DC_ing', 'DC', ['ing']], ['rho', 'ρ', []], ['rho_b', 'ρ', ['b']], ['omega_d', 'ω', ['d']], ['Theta', 'Θ', []],
		['T_1_2', 'T', ['1', '2']], ['mu2', 'μ', ['2']],
		// Words stay words, and nothing is lost of a name that is only odd.
		['flush_rate', 'flush_rate', []], ['Well_concentration', 'Well_concentration', []], ['LakeVolume', 'LakeVolume', []],
		['On_since', 'On_since', []], ['Beta', 'Beta', []], ['_x', '_x', []], ['k_', 'k_', []], ['Comp5', 'Comp5', []], ['x', 'x', []],
	]) same(nameParts(name), { base, sub }, name);
	// A symbol is drawn as it is written: its corners, and an element upright.
	const shown = (symbol, below) => latex(symbolName(symbol, { below }));
	same(shown('K<sub>d</sub>'), 'K_{\\mathrm{d}}');
	same(shown('<sup>14</sup>C'), '{}^{14}\\mathrm{C}');
	same(shown('C<sup>*</sup>', [{ k: 'letter', text: 'i' }]), 'C_{i}^{\\text{*}}');
	same(shown('λ'), '\\lambda');
	same(shown(''), '\\text{\\itshape }', 'an empty one is not a crash');
});

test('a symbol the model has for something else is left to it', () => {
	const model = {
		simulation: { start_time: 0, end_time: 1, time_unit: 'year' },
		parameters: [{ name: 't', value: 1 }, { name: 'e', value: 2 }, { name: 'Kd', value: 1 }, { name: 'K_d', value: 2 }],
		expressions: [{ name: 'X', equation: 'exp(-t*time) + e' }, { name: 'Y', equation: 'Kd/K_d' }],
	};
	const m = mathOf(model);
	const right = (q) => latex(m.definitions(q)[0].right);
	same(right('X'), '\\exp(-t \\cdot \\mathrm{time}) + e');
	// Two blocks that would look the same are both called by their names.
	same(right('Y'), '\\frac{\\mathit{Kd}}{\\mathit{K\\_d}}');
});

// --- models ------------------------------------------------------------------

/** A model as the editor holds it, with every list and dimension written out. */
function opened(raw) {
	const project = structuredClone(raw);
	ed.materialiseShorthand(project);
	ed.makeDimensionsExplicit(project);
	return project;
}

const EXAMPLES = readdirSync(new URL('../examples/', import.meta.url)).filter((f) => f.endsWith('.json'));
const example = (file) => opened(JSON.parse(readFileSync(new URL(`../examples/${file}`, import.meta.url), 'utf8')));

/**
 * What a layout of a model comes to, read off what is printed: a name's block,
 * the index each letter below it stands for, the sums over what stands below
 * them. `at` is the index each letter has, by the list it runs over.
 */
function reader(project, m, sys, t, y, X) {
	const lists = ed.indexLists(project);
	const listOf = (name) => lists.find((l) => l.name === name);
	const family = (name) => (listOf(name)?.sub_set_of ? family(listOf(name).sub_set_of) : name);
	const space = sys.layout.indexSpace;
	// What a compartment holds. A path's cells and a package's stages are
	// states too; what an equation reads of those is their release.
	const states = new Map(sys.layout.states.filter((s) => s.kind === 'compartment').map((s) => [s.name, s]));
	const algebraic = new Map(sys.layout.algebraic.map((a) => [a.name, a]));
	const pairsOf = (list) => ed.effectiveChains(project, list);
	const seconds = project.simulation?.time_unit ?? 'year';
	const lambda = (nuclide) => {
		const years = ed.halfLifeOf(project, nuclide);
		return Number.isFinite(years) && years > 0 ? Math.LN2 / (years * { year: 1, day: 365.25, second: 365.25 * 86400, hour: 365.25 * 24 }[seconds]) : 0;
	};

	const indexOf = (n, dim, at) => {
		if (n.k === 'word') {
			const all = space.indexNames(dim);
			return all.includes(n.text) ? n.text : all.find((x) => x.endsWith(`.${n.text}`));
		}
		if (n.k === 'call') {
			const inner = indexOf(n.args[0], n.args[0].of, at);
			return listOf(n.name.of).mapping.pairs.find((p) => p.to === inner)?.from;
		}
		return n.of === 'parent' ? at.get('parent') : at.get(family(n.of));
	};

	const valueOf = (n, at) => {
		const { block, kind } = ed.findBlock(project, n.to);
		const dims = ed.effectiveDims(project, block).filter((d) => !ed.isScenarioDim(project, d));
		const tuple = dims.map((d, k) => indexOf(n.sub[n.sub.length - dims.length + k], d, at));
		if (kind === 'parameter') {
			const index = Object.fromEntries(dims.map((d, k) => [d, tuple[k]]));
			for (const d of ed.effectiveDims(project, block)) if (ed.isScenarioDim(project, d)) index[d] = ed.activeScenario(project);
			const own = (block.entries ?? []).find((e) => Object.hasOwn(e, 'value') && Object.entries(e.index).every(([d, i]) => index[d] === i));
			return Number((own ?? block).value);
		}
		const s = states.get(n.to);
		if (s) return y[s.base + space.offsetOf(s.dims, tuple)];
		const a = algebraic.get(n.to);
		return X[a.base + space.offsetOf(a.dims, tuple)];
	};

	const of = (n, at) => {
		const v = (x) => of(x, at);
		switch (n.k) {
			case 'num': return Number(`${(n.digits ?? '1').replace(/\u2009/g, '')}e${n.exp ?? 0}`);
			case 'letter': return n.text === 'π' ? Math.PI : t;
			case 'name':
				if (n.is === 'decay') return lambda(indexOf(n.sub[0], null, at));
				if (n.is === 'term') {
					// What it stands for: the equation set for this index, or
					// the block's own where the index has none.
					const { block } = at.get('block');
					const own = (block.entries ?? []).find((e) => 'dydt' in e && Object.entries(e.index).every(([d, i]) => at.get(family(d)) === i));
					const set = m.equation((own ?? block).dydt, at.get('block'));
					return set ? v(set) : 0;
				}
				if (n.is === 'share') {
					const { of } = n.sub[0].right;
					return pairsOf(of).find(([p, d]) => p === at.get('parent') && d === at.get(family(of)))[2] ?? 1;
				}
				return valueOf(n, at);
			case 'sum': return n.terms.reduce((s, x) => s + (x.sign === '−' ? -1 : 1) * v(x.body), 0);
			case 'product': return n.factors.reduce((s, x) => s * v(x), 1);
			case 'frac': case 'slash': return v(n.over) / v(n.under);
			case 'sup': return n.base.k === 'word' ? Math.exp(v(n.up)) : v(n.base) ** v(n.up);
			case 'root': return Math.sqrt(v(n.body));
			case 'fence': return v(n.body);
			case 'call': return FUNCTIONS[TYPED[n.name.text] ?? n.name.text].fn(...n.args.map(v));
			case 'cases': return v(n.rows.find((r) => !r.when || v(r.when)).value);
			case 'relation': return Number({ '>': v(n.left) > v(n.right), '≥': v(n.left) >= v(n.right), '<': v(n.left) < v(n.right), '≤': v(n.left) <= v(n.right) }[n.sign]);
			case 'given': return space.indexNames(n.on.right.text).includes(at.get(family(n.on.left.of))) ? v(n.body) : 0;
			case 'big': {
				const below = n.below;
				if (below.k === 'relation') {
					const list = below.right.of;
					return pairsOf(list).filter(([p, d]) => d === at.get(family(list)) && space.indexNames(list).includes(p))
						.reduce((s, [p]) => s + of(n.body, new Map([...at, ['parent', p]])), 0);
				}
				const all = space.indexNames(below.of).map((i) => of(n.body, new Map([...at, [family(below.of), i]])));
				return n.sign === '∑' ? all.reduce((a, b) => a + b, 0) : n.sign === '∏' ? all.reduce((a, b) => a * b, 1) : Math[n.sign](...all);
			}
			default: throw new Error(`no value for ${n.k}`);
		}
	};
	return { of, family, space, states, algebraic };
}

/** Everything a model prints, held to what its engine gives at a few states. */
function held(raw, what, { blocks = 1, rates = 1 } = {}) {
	const project = opened(raw);
	const sys = buildSystem(new Project(structuredClone(project)));
	const m = mathOf(project);
	const n = sys.layout.nstate;
	let equations = 0;
	let derivatives = 0;
	for (const [k, t] of [[0, Number(project.simulation?.start_time ?? 0) + 0.7], [1, Number(project.simulation?.end_time ?? 10) * 0.4 + 1.3]]) {
		const next = numbers(77 + k);
		const y = Float64Array.from({ length: n }, () => 1 + 40 * next());
		const X = Float64Array.from(sys.evaluateAlgebraic(t, y));
		const out = new Float64Array(n);
		sys.dydt(t, y, out);
		const r = reader(project, m, sys, t, y, X);
		const each = (dims, base, visit) => {
			const width = r.space.width(dims);
			for (let off = 0; off < width; off++) {
				const names = r.space.tupleAt(dims, off);
				visit(new Map(dims.map((d, i) => [r.family(d), names[i]])), base + off, names);
			}
		};
		for (const b of ed.allBlocks(project)) {
			const q = ed.qualifiedName(b);
			const a = r.algebraic.get(q);
			const plain = !(b.entries ?? []).some((e) => ['equation', 'rate', 'target'].some((key) => key in e));
			if (a && plain && ['expression', 'transfer', 'inflow', 'index_reduction', 'block_reduction'].includes(b.kind) && !b.availability) {
				const [d] = m.definitions(q);
				assert(d, `${what}: nothing printed for ${q}`);
				each(a.dims, a.base, (at, slot, names) => {
					const got = r.of(d.right, at);
					assert(agree(got, X[slot]), `${what}: ${q} [${names}] is printed as ${latex(d.right)}, which is ${got}; the engine has ${X[slot]}`);
					// And the left side is the block at its own index.
					assert(agree(r.of(d.left, at), X[slot]), `${what}: ${q} [${names}] is not what ${latex(d.left)} names`);
					equations++;
				});
			}
			const s = r.states.get(q);
			const rate = s && b.kind === 'compartment' && m.rateOfChange(q);
			if (rate) {
				each(s.dims, s.base, (at, slot, names) => {
					at.set('block', m.ownerOf(q));
					const got = r.of(rate.whole, at);
					const scale = rate.terms.reduce((z, x) => z + Math.abs(r.of(x.body, at)), 0);
					assert(Math.abs(got - out[slot]) <= 1e-9 * Math.max(scale, 1e-300),
						`${what}: the rate of ${q} [${names}] is printed as ${latex(rate.whole)}, which is ${got}; the engine has ${out[slot]}`);
					derivatives++;
				});
			}
		}
	}
	assert(equations >= blocks && derivatives >= rates, `${what}: only ${equations} equations and ${derivatives} rates were held to anything`);
	return { project, m };
}

test('what is printed of every bundled model is what its engine works out', () => {
	let rates = 0;
	for (const file of EXAMPLES) {
		const raw = example(file);
		const any = (raw.compartments ?? []).length;
		held(raw, file, { blocks: 0, rates: any ? 1 : 0 });
		rates += any;
	}
	assert(rates > 40, `only ${rates} compartments`);
});

const LISTS = [
	{ name: 'Contaminants', for_contaminants: true, indices: ['U-234', 'Th-230', 'Ra-226', 'C-12'] },
	{ name: 'Radionuclides', for_nuclides: true, sub_set_of: 'Contaminants', indices: ['U-234', 'Th-230', 'Ra-226'] },
	{ name: 'Object', indices: ['Lake', 'Mire', 'Forest'] },
	{ name: 'Wet', sub_set_of: 'Object', indices: ['Lake', 'Mire'] },
];
const SIM = { start_time: 0, end_time: 100, output_points: 5, rtol: 1e-6, abstol: 1e-9, time_unit: 'year' };

test('indices: the letter of a list, the element of a nuclide, an index pinned, a sum over regions', () => {
	const both = ['Radionuclides', 'Object'];
	const { m } = held({
		name: 'letters', simulation: SIM, index_lists: LISTS,
		parameters: [
			{ name: 'Kd', value: 2, index_lists: [ELEMENT_LIST], entries: [{ index: { [ELEMENT_LIST]: 'Th' }, value: 7 }] },
			{ name: 'q', value: 0.01, index_lists: ['Object'], entries: [{ index: { Object: 'Mire' }, value: 0.003 }] },
			{ name: 'area', value: 5, index_lists: ['Compartments'], entries: [{ index: { Compartments: 'Near.Soil' }, value: 11 }] },
			{ name: 'speed', value: 0.2, index_lists: ['Transfers'], entries: [{ index: { Transfers: 'Near.down' }, value: 0.05 }] },
		],
		compartments: [
			{ name: 'Soil', system: 'Near', index_lists: both, initial: '1' },
			{ name: 'Sea', index_lists: ['Radionuclides'], initial: '0', dydt: '-1e-3*Sea + 2*area/(1 + time)' },
		],
		transfers: [
			{ name: 'down', system: 'Near', from: 'Near.Soil', to: 'Sea', rate: 'q/(1 + Kd)*speed*area[_source_]', index_lists: both, sum_extra_indices: true },
			{ name: 'wet', from: 'Near.Soil', to: null, rate: '0.02', index_lists: ['Radionuclides', 'Wet'] },
			{ name: 'back', from: 'Sea', to: 'Near.Soil', rate: 'Sea*1e-3', index_lists: ['Radionuclides'], multiply_by_donor: false },
		].slice(0, 2),
		inflows: [{ name: 'rain', to: 'Near.Soil', rate: 'q*3', index_lists: both }],
		expressions: [
			{ name: 'One', equation: 'Near.Soil[Th-230][Mire] + Near.Soil[Lake][U-234]*2', index_lists: [] },
			{ name: 'Part', equation: 'Near.Soil[Ra-226]/Kd[Ra]', index_lists: ['Object'] },
		],
		index_reductions: [{ name: 'All', target: 'Near.Soil', operation: 'sum', index_lists: ['Object'] }],
	}, 'letters', { blocks: 8, rates: 8 });
	same(latex(m.definitions('Near.down')[0].right),
		'\\frac{q_{j}}{1 + K_{\\mathrm{d},e(i)}} \\cdot \\mathit{speed}_{\\mathrm{down}} \\cdot \\mathit{area}_{\\mathrm{Soil}}');
	same(latex(m.definitions('One')[0].right),
		'\\mathit{Soil}_{\\mathrm{Near},\\text{Th-230},\\mathrm{Mire}} + \\mathit{Soil}_{\\mathrm{Near},\\text{U-234},\\mathrm{Lake}} \\cdot 2');
	const soil = m.rateOfChange('Near.Soil');
	assert(latex(soil.whole).includes('0.02 \\cdot \\mathit{Soil}_{i,j}\\;(j \\in \\mathrm{Wet})'), `a part of a list: ${latex(soil.whole)}`);
	const sea = m.rateOfChange('Sea');
	// Over all the regions, under one sign, and by its own symbol where it is long.
	assert(latex(sea.whole).startsWith('\\sum_{j} \\mathit{down}_{i,j} \\cdot \\mathit{Soil}_{i,j}'), latex(sea.whole));
	same(sea.named, ['Near.down'], 'what has to be given beside it');
	same(m.legend([soil.left, soil.whole]).map((x) => `${latex(x.sign)} ${x.text}`), [
		'i Radionuclides', 'j Object', '\\lambda_{i} the decay constant, ln 2 over the half-life',
		'b_{p \\to i} the share of the decays of the one that lead to the other',
		'p \\to i each nuclide that decays to it',
	], 'the letters');
	assert(m.legend([m.definitions('Near.down')[0].right]).some((x) => latex(x.sign) === 'e(i)' && /Elements/.test(x.text)), 'the element of a nuclide is not explained');
});

test('a rate of change in amounts, without decay, with an availability, and with nothing in it', () => {
	const model = (more, compartment = {}) => ({
		name: 'rates', simulation: SIM, index_lists: LISTS,
		parameters: [{ name: 'k', value: 0.02, index_lists: [] }, { name: 'L', value: 4, index_lists: ['Radionuclides'] }],
		compartments: [
			{ name: 'A', index_lists: ['Radionuclides'], initial: '1', ...compartment },
			{ name: 'B', index_lists: ['Contaminants'], initial: '0' },
		],
		transfers: [{ name: 'T', from: 'A', to: null, rate: 'k', index_lists: ['Radionuclides'] }],
		...more,
	});
	// In moles what grows in is the parent's own decays, and in becquerels the
	// daughter's rate of them.
	const bq = held(model({}), 'Bq', { blocks: 1 }).m.rateOfChange('A');
	const mol = held(model({ decay_unit: 'mol' }), 'mol', { blocks: 1 }).m.rateOfChange('A');
	const last = (r) => latex(r.terms[r.terms.length - 1].body);
	same(last(bq), '\\lambda_{i} \\cdot \\sum_{p \\to i} b_{p \\to i} \\cdot A_{p}');
	same(last(mol), '\\sum_{p \\to i} b_{p \\to i} \\cdot \\lambda_{p} \\cdot A_{p}');
	// The pairs are worked out for the list a compartment has: one that lacks
	// the thorium has its radium from the uranium, and so has every one of them
	// when the thorium is switched off.
	const few = [...LISTS, { name: 'Two', sub_set_of: 'Contaminants', indices: ['U-234', 'Ra-226'] }];
	const out = { name: 'T', from: 'A', to: null, rate: 'k', index_lists: ['Two'] };
	const two = held(model({ index_lists: few, transfers: [out] }, { index_lists: ['Two'] }), 'a sub-set', { blocks: 1 }).m;
	same(two.rateOfChange('A').terms.map((x) => x.what), ['out', 'decay', 'ingrowth'], 'a sub-set without the member between');
	const off = LISTS.map((l) => ({ ...l, indices: l.indices.map((name) => ({ name, enabled: name !== 'Th-230' })) }));
	held(model({ index_lists: off }), 'a nuclide switched off', { blocks: 1 });
	held(model({ index_lists: [{ ...LISTS[0], indices: ['U-236', 'Ra-228'] }, { ...LISTS[1], indices: ['U-236', 'Ra-228'] }], simulation: { ...SIM, decay_ceiling: 1e10 } }), 'a ceiling', { blocks: 1 });
	const still = held(model({}, { handle_decay: false }), 'no decay', { blocks: 1 }).m.rateOfChange('A');
	same(still.terms.map((x) => x.what), ['out'], 'decay is printed where it is switched off');
	// A dy/dt term for one index only is not in the equation as if it were
	// everybody's, and not left out of it either.
	const own = { dydt: '-1e-3*A', entries: [{ index: { Radionuclides: 'Th-230' }, dydt: '5 - A/7' }] };
	const each = held(model({}, own), 'a dy/dt term per index', { blocks: 1 }).m;
	const term = each.rateOfChange('A').terms.find((x) => x.what === 'term');
	same(latex(term.body), '\\text{dy/dt term}_{i}');
	assert(each.legend([term.body]).some((x) => /set for each index/.test(x.text)), 'the term is not explained');
	// How much of it is free to move goes between the rate and what is there.
	for (const [availability, shown] of [
		[{ scheme: 'limit', limit: 'L' }, 'k \\cdot \\min\\left(\\frac{L_{i}}{A_{i}}, 1\\right) \\cdot A_{i}'],
		[{ scheme: 'langmuir', top: '1', bottom: 'L' }, 'k \\cdot \\frac{A_{i} + 1}{A_{i} + L_{i}} \\cdot A_{i}'],
		[{ scheme: 'limit', limit: 'L', unavailable: true }, 'k \\cdot \\left(1 - \\min\\left(\\frac{L_{i}}{A_{i}}, 1\\right)\\right) \\cdot A_{i}'],
	]) {
		const more = { transfers: [{ name: 'T', from: 'A', to: null, rate: 'k', index_lists: ['Radionuclides'], availability }] };
		same(latex(held(model(more), JSON.stringify(availability), { blocks: 0 }).m.fluxOf('T').body), shown);
	}
	// What a run leaves out is not in the equation of a run.
	const m = mathOf(opened(model({})));
	same(m.rateOfChange('A', { leftOut: new Set(['T']) }).terms.map((x) => x.what), ['decay', 'ingrowth'], 'a transfer left out');
	const alone = mathOf(opened({ simulation: SIM, compartments: [{ name: 'A', initial: '1', index_lists: [] }] }));
	same(latex(alone.rateOfChange('A').whole), '0', 'a compartment nothing happens to');
	same(alone.rateOfChange('B'), null, 'a block that is not there');
});

test('an equation that cannot be read is null, and a name nobody has is still shown', () => {
	const m = mathOf(opened({ simulation: SIM, expressions: [{ name: 'X', equation: 'a +' }, { name: 'Y', equation: 'nobody*2' }] }));
	same(m.definitions('X'), [], 'half an equation');
	const [y] = m.definitions('Y');
	same(latex(y.right), '\\mathit{nobody} \\cdot 2');
	assert(y.right.factors[0].gone, 'a name nobody has is not marked');
	same(m.equation('', m.ownerOf('X')), null, 'an empty one');
});

// --- written down --------------------------------------------------------------

test('MathML and Word’s mathematics are well formed, and say the same thing', () => {
	const said = (node) => (node.children?.length ? node.children.map(said).join('') : node.text ?? '');
	let count = 0;
	for (const file of EXAMPLES) {
		const m = mathOf(example(file));
		for (const b of ed.allBlocks(example(file))) {
			const q = ed.qualifiedName(b);
			const rate = m.rateOfChange(q);
			for (const n of [...m.definitions(q).flatMap((d) => [d.left, d.right]), ...(rate ? [rate.left, rate.whole] : [])]) {
				const ml = parseXML(mathmlText(n));
				assert(ml.name === 'math' && said(ml).length, `${file} ${q}: no MathML`);
				parseXML(`<x xmlns:m="m" xmlns:w="w">${omml(n)}</x>`);
				const t = latex(n);
				const depth = [...t.replace(/\\[{}]/g, '')].reduce((d, c) => { assert(d >= 0, t); return d + (c === '{') - (c === '}'); }, 0);
				assert(!depth && (t.match(/\\left/g) ?? []).length === (t.match(/\\right/g) ?? []).length, `${file} ${q}: ${t}`);
				count++;
			}
		}
	}
	assert(count > 250, `only ${count} layouts`);
	// Text from a model is text wherever it goes.
	const odd = nameLayout({ base: 'a<b&c', sub: ['x_1$'] });
	assert(mathmlText(odd).includes('a&lt;b&amp;c') && omml(odd).includes('a&lt;b&amp;c'), 'a name breaks out of the markup');
	assert(latex(odd).includes('x\\_1\\$'), latex(odd));
});

test('a long equation has places to break, and none of it is lost there', () => {
	const long = set('alpha*Prey - beta*Prey*Predator + gamma*Predator/(1 + Prey) - delta*Predator*Prey*alpha*beta*gamma*Predator');
	const pieces = piecesOf(long);
	assert(pieces.length > 4, `${pieces.length} pieces`);
	assert(pieces.every((p, i) => !i === !p.goesOn), 'a piece does not say that it goes on');
	// Written one after another they are the equation, signs and all.
	const together = pieces.map((p) => latex(p)).join(' ').replace(/ +/g, ' ');
	same(together, latex(long).replace(/ +/g, ' '), 'the pieces');
	// With what it gives a value to: broken after the sign first of all.
	const whole = equationPieces({ left: nameLayout({ base: 'x' }), right: long });
	same(latex(whole[0]), 'x =', 'the left side');
	same(whole.length, pieces.length + 1, 'the pieces of an equation');
	same([mathmlText(whole[0]).includes('undefined'), omml(whole[0]).includes('undefined')], [false, false], 'a sign with nothing after it');
	same(equationPieces({ right: set('a + b') }).length, 2, 'without a left side');
	const lines = linesOf(long, 40);
	assert(lines.length > 1 && lines.every((l) => widthOf(l) < 60), `lines of ${lines.map(widthOf)}`);
	same(linesOf(set('a + b'), 40).length, 1, 'a short one is one line');
});

/**
 * What the engine reads for a name: in an equation, in the body of a function
 * wherever it is called from, in an initial condition; and in which order a block
 * that reads itself at another index is worked out.
 *
 *   node test/run.js "^scopes: "
 *
 * A name is looked up at many places -- to put the blocks in order, to find which
 * never change, to convert a number with a unit, to find the slot -- and one that
 * looks elsewhere than the others gives a number that is wrong without a word:
 * nought, or what the evaluation before left. So most of it is asked of models
 * made by chance, the same from the same seeds every time, in which the same few
 * names are used in every sub-system by blocks of every kind. Each value, each
 * derivative and each entry of the Jacobian is held to one worked out here from
 * the equation itself, by this file's own reading of the rules (`reader`).
 */

import { readFileSync } from 'node:fs';
import * as ed from '../src/domain/edit.js';
import { Project } from '../src/domain/project.js';
import { nameSuggestions } from '../src/domain/suggest.js';
import { blockCandidates } from '../src/domain/complete.js';
import { parse, referenceNodes } from '../src/parser/parser.js';
import { buildSystem } from '../src/sim/builder.js';

const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
const same = (got, want, what) => {
	const a = JSON.stringify(got), b = JSON.stringify(want);
	ok(a === b, `${what}: ${a}, not ${b}`);
};

const SIM = { start_time: 0, end_time: 10, output_points: 3, spacing: 'linear', time_unit: 'year' };
const NOTHING = { name: 'C', initial: '1', index_lists: [] };

function opened(model) {
	const raw = ed.migrateKeys(JSON.parse(JSON.stringify({ name: 'x', simulation: SIM, compartments: [NOTHING], ...model })));
	ed.materialiseShorthand(raw);
	return raw;
}

/** What a block comes to at 0, 5 and 10, asked for in that order and then at 0 again: `{at: [...], back}`. */
function valuesOf(model, name) {
	const sys = buildSystem(new Project(opened(model)));
	const a = sys.layout.algebraic.find((x) => x.name === name);
	ok(a, `no block ${name}`);
	const y = sys.initialState();
	const read = (t) => [...sys.evaluateAlgebraic(t, y)].slice(a.base, a.base + a.width).map((v) => +v.toPrecision(12));
	const at = [0, 5, 10].map(read);
	same(read(0), at[0], `${name} at 0, asked for again`);
	return a.width === 1 ? at.map((v) => v[0]) : at;
}
const startOf = (model) => [...buildSystem(new Project(opened(model))).initialState()];
/** The words a model is refused with, after the name of the block they are about, or null. */
function refused(model) {
	try { buildSystem(new Project(opened(model))); return null; } catch (e) { return e.message.replace(/^[\w.]+: /, ''); }
}
const found = (model) => ed.allEquationProblems(opened(model)).map((p) => `${p.name}: ${p.message}`);

const par = (name, value, more = {}) => ({ name, value, index_lists: [], ...more });
const exp = (name, equation, more = {}) => ({ name, equation, index_lists: [], ...more });
const fun = (name, parameters, equation, more = {}) => ({ name, parameters, equation, ...more });

// ---------------------------------------------------------------- by chance

/** A small generator with a seed, so that a model that fails can be made again. */
function chance(seed) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6D2B79F5) >>> 0;
		let t = Math.imul(s ^ (s >>> 15), s | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const LISTS = { D: ['a', 'b', 'c'], DS: ['a', 'b'], E: ['u', 'v'] };
/** The list each has its indices from: a value over D is read at the index of a loop over DS. */
const FROM = { D: 'D', DS: 'D', E: 'E' };
const SYSTEMS = ['', 'Bio', 'NF', 'Bio.Deep'];

/** What a name means where it is written: this file's own reading of the rule. */
const means = (ref, system, known) => (ref.includes('.') ? (known(ref) ? ref : null)
	: system && known(`${system}.${ref}`) ? `${system}.${ref}` : known(ref) ? ref : null);

/** Six to fourteen blocks that share five names over four sub-systems, with equations made of one another. */
function world(rand) {
	const pick = (a) => a[Math.floor(rand() * a.length)];
	const few = (n) => Math.floor(rand() * n);
	const blocks = new Map();
	const n = 6 + few(9);
	for (let i = 0; i < n * 2 && blocks.size < n; i++) {
		const system = pick(SYSTEMS), local = pick(['A', 'B', 'W', 'K', 'F']);
		const q = system ? `${system}.${local}` : local;
		if (blocks.has(q)) continue;
		const kind = pick(['parameter', 'expression', 'expression', 'expression', 'expression', 'function', 'function', 'called', 'clock', 'compartment']);
		const dims = kind === 'function' ? pick([[], [], ['D'], ['DS'], ['D', 'E']])
			: kind === 'called' || kind === 'clock' ? [] : pick([[], ['D'], ['D'], ['DS'], ['D', 'E']]);
		blocks.set(q, { q, system, local, kind, dims, params: kind === 'function' ? ['x', 'y'].slice(0, 1 + few(2)) : null });
	}
	blocks.set('C', { q: 'C', system: '', local: 'C', kind: 'compartment', dims: [] });
	const all = [...blocks.values()];
	const known = (q) => blocks.has(q);
	const spelled = (b, system) => {
		const ways = [b.q, b.local].filter((w) => means(w, system, known) === b.q);
		return ways.length ? pick(ways) : null;
	};
	const has = (dims, want) => dims.includes(want) || (want === 'D' && dims.includes('DS'));

	const grow = (env, depth) => {
		const r = rand();
		if (depth <= 0 || r < 0.12) {
			if (env.params?.length && rand() < 0.6) return { k: 'param', name: pick(env.params) };
			return rand() < 0.25 ? { k: 'time' } : { k: 'num', v: 1 + few(9) };
		}
		if (r < 0.55) {
			for (let i = 0; i < 8; i++) {
				const b = pick(all.filter((x) => ['parameter', 'expression', 'clock', 'compartment'].includes(x.kind)));
				const written = spelled(b, env.system);
				if (!written || env.params?.includes(b.local)) continue;
				const idx = {};
				for (const d of b.dims) if (!has(env.dims, d) || rand() < 0.35) idx[d] = pick(LISTS[d]);
				if (b.q === env.q && !Object.keys(idx).length) continue;
				return { k: 'ref', q: b.q, written, idx };
			}
			return { k: 'num', v: 2 };
		}
		if (r < 0.75) {
			// A body calls those before it, so that none calls itself.
			const callable = all.filter((x, i) => x.kind === 'called'
				|| (x.kind === 'function' && x.dims.every((d) => has(env.dims, d)) && (env.before == null || i < env.before)));
			const b = callable.length ? pick(callable) : null;
			const written = b && spelled(b, env.system);
			if (!written) return { k: 'num', v: 3 };
			return b.kind === 'function' ? { k: 'fn', q: b.q, written, args: b.params.map(() => grow(env, depth - 1)) }
				: { k: 'table', q: b.q, written, arg: grow(env, depth - 1) };
		}
		if (r < 0.85) return { k: 'if', l: grow(env, 0), r: grow(env, 0), a: grow(env, depth - 1), b: grow(env, depth - 1) };
		return { k: 'op', o: pick(['+', '-', '*', '+']), l: grow(env, depth - 1), r: grow(env, depth - 1) };
	};
	const text = (e) => ({
		num: () => String(e.v),
		time: () => 'time',
		param: () => e.name,
		ref: () => e.written + Object.values(e.idx).map((i) => `[${i}]`).join(''),
		fn: () => `${e.written}(${e.args.map(text).join(', ')})`,
		table: () => `${e.written}(min(max(${text(e.arg)}, 0), 10))`,
		if: () => `if(${text(e.l)} < ${text(e.r)}, ${text(e.a)}, ${text(e.b)})`,
		op: () => `(${text(e.l)} ${e.o} ${text(e.r)})`,
	}[e.k]());

	const model = {
		systems: SYSTEMS.filter(Boolean),
		index_lists: [{ name: 'D', indices: LISTS.D }, { name: 'DS', sub_set_of: 'D', indices: LISTS.DS }, { name: 'E', indices: LISTS.E }],
		compartments: [], parameters: [], expressions: [], lookups: [], functions: [],
	};
	all.forEach((b, i) => {
		const head = { name: b.local, ...(b.system ? { system: b.system } : {}) };
		const env = { system: b.system, dims: b.dims, q: b.q, params: b.params, before: b.kind === 'function' ? i : null };
		if (b.kind === 'parameter') model.parameters.push({ ...head, value: (b.value = 1 + few(9)), index_lists: b.dims });
		if (b.kind === 'function') model.functions.push({ ...head, parameters: b.params, equation: text(b.tree = grow(env, 3)) });
		if (b.kind === 'called' || b.kind === 'clock') {
			b.points = [[0, 1 + few(9)], [10, 1 + few(9)]];
			model.lookups.push({ ...head, points: b.points, index_lists: [], ...(b.kind === 'called' ? { argument: 'x' } : {}) });
		}
		if (b.kind === 'compartment') {
			b.first = rand() < 0.35 ? grow(env, 2) : { k: 'num', v: 1 + few(9) };
			b.tree = grow({ ...env, q: null }, 2);
			model.compartments.push({ ...head, initial: text(b.first), dydt: text(b.tree), index_lists: b.dims });
		}
		if (b.kind === 'expression') {
			b.tree = grow(env, 3);
			b.at = new Map();
			const own = b.dims.length === 2 && rand() < 0.5 ? b.dims.slice(0, 1) : b.dims;
			for (let k = b.dims.length && rand() < 0.6 ? 1 + few(3) : 0; k > 0; k--) {
				const index = Object.fromEntries(own.map((d) => [d, pick(LISTS[d])]));
				const key = JSON.stringify(index);
				if (!b.at.has(key)) b.at.set(key, { index, tree: grow(env, 2) });
			}
			model.expressions.push({
				...head, equation: text(b.tree), index_lists: b.dims,
				...(b.at.size ? { entries: [...b.at.values()].map((e) => ({ index: e.index, equation: text(e.tree) })) } : {}),
			});
		}
	});
	return { blocks, all, model };
}

const tuples = (dims) => dims.reduce((out, d) => out.flatMap((t) => LISTS[d].map((i) => ({ ...t, [FROM[d]]: i }))), [{}]);
const keyOf = (b, tuple) => b.dims.map((d) => tuple[FROM[d]]).join('|');

/** Every value by itself, worked out when it is asked for, out of the trees the equations were written from. */
function reader({ blocks }) {
	const treeOf = (b, tuple) => [...(b.at?.values() ?? [])]
		.find((e) => Object.entries(e.index).every(([d, i]) => tuple[FROM[d]] === i))?.tree ?? b.tree;
	const pinned = (tuple, idx) => ({ ...tuple, ...Object.fromEntries(Object.entries(idx).map(([d, i]) => [FROM[d], i])) });
	const bound = (f, args, env) => Object.fromEntries(f.params.map((p, i) => [p, { tree: args[i], env }]));
	const along = ([[x0, a], [x1, b]], x) => (x <= x0 ? a : x >= x1 ? b : a + (b - a) * (x - x0) / (x1 - x0));
	const value = (q, tuple, t, y, memo) => {
		const b = blocks.get(q);
		const key = `${q}|${keyOf(b, tuple)}`;
		if (!memo.has(key)) {
			memo.set(key, b.kind === 'parameter' ? b.value : b.kind === 'compartment' ? y(q, tuple)
				: b.kind === 'clock' ? along(b.points, t) : work(treeOf(b, tuple), { tuple }, t, y, memo));
		}
		return memo.get(key);
	};
	const work = (e, env, t, y, memo) => {
		const go = (x) => work(x, env, t, y, memo);
		if (e.k === 'num') return e.v;
		if (e.k === 'time') return t;
		if (e.k === 'param') return work(env.args[e.name].tree, env.args[e.name].env, t, y, memo);
		if (e.k === 'ref') return value(e.q, pinned(env.tuple, e.idx), t, y, memo);
		if (e.k === 'table') return along(blocks.get(e.q).points, Math.min(Math.max(go(e.arg), 0), 10));
		if (e.k === 'if') return go(e.l) < go(e.r) ? go(e.a) : go(e.b);
		if (e.k === 'fn') {
			const f = blocks.get(e.q);
			return work(f.tree, { tuple: env.tuple, args: bound(f, e.args, env) }, t, y, memo);
		}
		const l = go(e.l), r = go(e.r);
		return e.o === '+' ? l + r : e.o === '-' ? l - r : l * r;
	};
	/** What a tree reads, whatever the numbers are: `[block, at which index, whether no index was written]`. */
	const reads = (e, env, out = []) => {
		if (e.k === 'time') out.push(['time']);
		if (e.k === 'param') reads(env.args[e.name].tree, env.args[e.name].env, out);
		if (e.k === 'ref') out.push([e.q, keyOf(blocks.get(e.q), pinned(env.tuple, e.idx)), !Object.keys(e.idx).length]);
		if (e.k === 'table') reads(e.arg, env, out);
		if (e.k === 'fn') reads(blocks.get(e.q).tree, { tuple: env.tuple, args: bound(blocks.get(e.q), e.args, env) }, out);
		if (e.k === 'op' || e.k === 'if') for (const part of [e.l, e.r, e.a, e.b]) if (part) reads(part, env, out);
		return out;
	};
	return { value, work, reads, treeOf };
}

/** Whether something that is read comes back to where it began. */
function goesRound(edges) {
	const at = new Map();
	const walk = (q) => {
		if (at.get(q) === 'open') return true;
		if (at.has(q)) return false;
		at.set(q, 'open');
		for (const next of edges.get(q) ?? []) if (walk(next)) return true;
		at.set(q, 'done');
		return false;
	};
	return [...edges.keys()].some(walk);
}

/** Which words a model has to be refused with, or null where it has to run. */
function toBeRefused(w, r) {
	const round = /refers to itself|Circular reference/;
	const deps = new Map();
	for (const b of w.all.filter((x) => x.kind === 'expression')) {
		const others = new Set();
		const own = new Map(tuples(b.dims).map((tuple) => [keyOf(b, tuple), new Set()]));
		for (const tuple of tuples(b.dims)) {
			for (const [q, key, bare] of r.reads(r.treeOf(b, tuple), { tuple })) {
				if (q !== b.q) others.add(q);
				else if (bare) return round;
				else own.get(keyOf(b, tuple)).add(key);
			}
		}
		if (goesRound(own)) return round;
		deps.set(b.q, others);
	}
	if (goesRound(deps)) return round;
	const moves = (q) => q === 'time' || ['compartment', 'clock'].includes(w.blocks.get(q).kind) || [...(deps.get(q) ?? [])].some(moves);
	// `time` in an initial condition itself is the time the run starts at.
	const held = w.all.filter((b) => b.kind === 'compartment')
		.some((b) => tuples(b.dims).some((tuple) => r.reads(b.first, { tuple }).some(([q]) => q !== 'time' && moves(q))));
	return held ? /Initial condition/ : null;
}

/** One model by chance, held to the reading of this file; what became of it. */
function heldTo(seed) {
	const rand = chance(seed);
	const w = world(rand);
	const r = reader(w);
	const words = toBeRefused(w, r);
	const raw = opened(w.model);
	const where = `model ${seed}`;
	let sys;
	try { sys = buildSystem(new Project(raw)); } catch (e) {
		ok(words, `${where} is refused: ${e.message}`);
		ok(words.test(e.message), `${where} is refused for something else than ${words}: ${e.message}`);
		return 'refused';
	}
	ok(!words, `${where} is not refused with ${words}`);
	same(ed.allEquationProblems(raw).map((p) => `${p.name}: ${p.message}`), [], `${where}, what the page finds wrong with it`);

	const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
	const slot = (layout, b, tuple) => {
		let off = 0;
		for (const d of b.dims) off = off * LISTS[d].length + LISTS[d].indexOf(tuple[FROM[d]]);
		return layout.find((x) => x.name === b.q).base + off;
	};
	const each = (kind, fn) => { for (const b of w.all) if (b.kind === kind) for (const tuple of tuples(b.dims)) fn(b, tuple, `${b.q}[${keyOf(b, tuple)}]`); };
	const n = sys.layout.nstate;
	const y0 = sys.initialState();
	each('compartment', (b, tuple, name) => {
		const want = r.work(b.first, { tuple }, 0, () => NaN, new Map());
		ok(near(y0[slot(sys.layout.states, b, tuple)], want), `${where}: ${name} begins at ${y0[slot(sys.layout.states, b, tuple)]}, not ${want}`);
	});
	const J = Array.from({ length: n }, () => new Float64Array(n));
	for (const t of [0, 7.3, 2.1]) {
		const y = Float64Array.from({ length: n }, () => Math.round(rand() * 90) / 10 + 0.05);
		const at = (yy) => (q, tuple) => yy[slot(sys.layout.states, w.blocks.get(q), tuple)];
		const slope = (b, tuple, yy) => r.work(b.tree, { tuple }, t, at(yy), new Map());
		// The derivative first: what it leaves behind is not to be read by the values asked for after it.
		const dy = new Float64Array(n);
		sys.dydt(t, y, dy);
		each('compartment', (b, tuple, name) => {
			const got = dy[slot(sys.layout.states, b, tuple)], want = slope(b, tuple, y);
			ok(near(got, want), `${where}: ${name} changes by ${got} at ${t}, not ${want}`);
		});
		const X = sys.evaluateAlgebraic(t, y);
		each('expression', (b, tuple, name) => {
			const got = X[slot(sys.layout.algebraic, b, tuple)], want = r.value(b.q, tuple, t, at(y), new Map());
			ok(near(got, want), `${where}: ${name} is ${got} at ${t}, not ${want}`);
		});
		ok(sys.jacobian.available, `${where}: ${sys.jacobian.reason}`);
		sys.jacobian.evaluateDense(t, y, J);
		for (let j = 0; j < n; j++) {
			const h = 1e-6;
			const moved = (by) => Float64Array.from(y, (v, i) => (i === j ? v + by : v));
			each('compartment', (b, tuple, name) => {
				const here = slope(b, tuple, y);
				const up = (slope(b, tuple, moved(h)) - here) / h, down = (here - slope(b, tuple, moved(-h))) / h;
				const scale = Math.max(1, Math.abs(here), Math.abs(up), Math.abs(down));
				// On the corner of a table or of a condition there is no one slope.
				if (Math.abs(up - down) > 1e-3 * scale) return;
				const got = J[slot(sys.layout.states, b, tuple)][j];
				ok(Math.abs(got - (up + down) / 2) <= 1e-3 * scale, `${where}: ${name} by state ${j} is ${got} in the Jacobian at ${t}, not ${(up + down) / 2}`);
			});
		}
	}
	return sys.layout.algebraic.some((a) => a.turn) ? 'in another order' : 'ran';
}

export const TESTS = [

['scopes: whichever blocks share a name, every value, derivative and entry of the Jacobian is what the equations say', () => {
	const became = { ran: 0, refused: 0, 'in another order': 0 };
	for (let seed = 1; seed <= 1200; seed++) became[heldTo(seed)]++;
	ok(became.ran > 300 && became.refused > 300 && became['in another order'] > 10, `the models by chance are not what they should be: ${JSON.stringify(became)}`);
}],

['scopes: the body of a function reads its own sub-system, wherever it is called from', () => {
	const twice = fun('Twice', ['x'], 'x * Rain', { system: 'Bio' });
	const rain = (equation) => exp('Rain', equation, { system: 'Bio' });
	same(valuesOf({ systems: ['Bio'], functions: [twice], expressions: [exp('A', 'Bio.Twice(2)'), rain('1 + time')] }, 'A'), [2, 12, 22], 'a body that follows the clock');
	same(valuesOf({ systems: ['Bio'], functions: [twice], expressions: [exp('A', 'Bio.Twice(2)'), rain('7')] }, 'A'), [14, 14, 14], 'a body that stands still');
	same(valuesOf({ systems: ['Bio'], functions: [twice], expressions: [exp('A', 'Bio.Twice(2)'), rain('1 + C')] }, 'A'), [4, 4, 4], 'a body that follows the state');
	// One at the top level, called where the names it reads are other blocks.
	const mix = fun('Mix', ['x'], 'x * Water');
	const bio = exp('Water', '100', { system: 'Bio' });
	same(valuesOf({ systems: ['Bio'], functions: [mix], expressions: [bio, exp('A', 'Mix(2)', { system: 'Bio' }), exp('Water', '1 + time')] }, 'Bio.A'), [2, 12, 22], 'called where its name is another block');
	// ...and by the very block that has the name.
	same(valuesOf({ systems: ['Bio'], functions: [mix], expressions: [exp('Water', 'Mix(2)', { system: 'Bio' }), exp('Water', '1 + time')] }, 'Bio.Water'), [2, 12, 22], 'called by a block of the name it reads');
	// An argument means what it means at the call.
	same(valuesOf({ systems: ['Bio'], functions: [fun('F', ['x'], 'x * Water', { system: 'Bio' })],
		expressions: [exp('A', 'Bio.F(Water)'), exp('Water', '3', { system: 'Bio' }), exp('Water', '1 + time')] }, 'A'), [3, 18, 33], 'the argument is the caller’s');
}],

['scopes: a table that is called in a body is the one the body could see', () => {
	const curve = (top, more = {}) => ({ name: 'Curve', argument: 'x', points: [[0, 0], [10, top]], index_lists: [], ...more });
	same(valuesOf({ systems: ['Bio'], functions: [fun('F', ['x'], 'Curve(x)', { system: 'Bio' })], lookups: [curve(100, { system: 'Bio' })],
		expressions: [exp('A', 'Bio.F(time)')] }, 'A'), [0, 50, 100], 'its own sub-system’s');
	same(valuesOf({ systems: ['NF'], functions: [fun('F', ['x'], 'Curve(x)')], lookups: [curve(1), curve(100, { system: 'NF' })],
		expressions: [exp('A', 'F(time)', { system: 'NF' })] }, 'NF.A'), [0, 0.5, 1], 'the top level’s, called where there is another');
	// One in an argument, on its way into a body of another sub-system.
	same(valuesOf({ systems: ['NF', 'Bio'], functions: [fun('F', ['x'], '2 * x', { system: 'Bio' })], lookups: [curve(1), curve(100, { system: 'Bio' })],
		expressions: [exp('A', 'Bio.F(Curve(time))')] }, 'A'), [0, 1, 2], 'one in an argument is the caller’s');
	// ...and so is one with a number in it that has a unit, of which each place it goes to has a copy.
	same(valuesOf({ systems: ['Bio'], functions: [fun('F', ['x'], '2 * x', { system: 'Bio' })], lookups: [curve(1), curve(100, { system: 'Bio' })],
		parameters: [par('Depth', 2, { unit: 'm' })], expressions: [exp('A', 'Bio.F(Curve(Depth + 1000[mm]))')] }, 'A'), [0.6, 0.6, 0.6], 'and one that is copied');
}],

['scopes: every name of an equation is met, in the order they are written, wherever in it they stand', () => {
	same(referenceNodes(parse('(a > -b ? c + d : max(e, -f)) * g')).map((node) => node.name).join(' '), 'a b c d e f g', 'an equation with all there is');
	// So what is read there is worked out first, wherever its block stands among the others.
	for (const [equation, want] of [['-W', [-1, -6, -11]], ['max(2, W)', [2, 6, 11]], ['if(W > 3, 1, 2)', [2, 1, 1]],
		['W > 3 ? 1 : 2', [2, 1, 1]], ['time < 3 ? W : 0', [1, 0, 0]], ['time < 3 ? 0 : W', [0, 6, 11]]]) {
		same(valuesOf({ expressions: [exp('A', equation), exp('W', '1 + time')] }, 'A'), want, equation);
	}
}],

['scopes: a number with a unit is converted in a body and as an argument as it is outside a function', () => {
	const depth = par('Depth', 2, { unit: 'm' });
	const at = (more) => valuesOf({ parameters: [depth], ...more }, 'A')[0];
	same(at({ expressions: [exp('A', 'Depth + 1000[mm]')] }), 3, 'outside a function');
	same(at({ functions: [fun('F', ['x'], 'x + 1000[mm]')], expressions: [exp('A', 'F(Depth)')] }), 3, 'in a body, against its argument');
	same(at({ functions: [fun('F', ['x'], 'x + Depth')], expressions: [exp('A', 'F(1000[mm])')] }), 3, 'as the argument');
	// One number that goes to two places is converted at each by what it stands against there.
	same(at({ functions: [fun('F', ['x'], '(x + Depth) * (x + Wide)')], parameters: [depth, par('Wide', 5, { unit: 'cm' })],
		expressions: [exp('A', 'F(1000[mm])')] }), 315, 'at each of its places');
	const twice = { functions: [fun('F', ['x'], 'x + 1000[mm]')], parameters: [depth, par('Wide', 5, { unit: 'cm' })], expressions: [exp('A', 'F(Depth) * F(Wide)')] };
	same(at(twice), 315, 'in a body that is called twice');
	// By the unit of the block that the body reads, not of the caller's of that name.
	same(at({ systems: ['Bio'], functions: [fun('F', ['x'], 'x * (Depth + 1000[mm])', { system: 'Bio' })],
		parameters: [depth, par('Depth', 5, { system: 'Bio', unit: 'cm' })], expressions: [exp('A', 'Bio.F(1)')] }), 105, 'by the unit where the body was written');
}],

['scopes: a block that reads itself at another index has it worked out first, whichever stands first in the list', () => {
	const head = (indices) => valuesOf({ index_lists: [{ name: 'D', indices }], expressions: [exp('Head', '1 + time', { index_lists: ['D'], entries: [
		{ index: { D: 'mid' }, equation: 'Head[top] * 2' }, { index: { D: 'low' }, equation: 'Head[mid] * 2' }] })] }, 'Head')
		.map((row) => Object.fromEntries(row.map((v, i) => [indices[i], v])));
	const want = [{ top: 1, mid: 2, low: 4 }, { top: 6, mid: 12, low: 24 }, { top: 11, mid: 22, low: 44 }];
	for (const indices of [['top', 'mid', 'low'], ['low', 'mid', 'top'], ['mid', 'low', 'top'], ['low', 'top', 'mid']]) {
		same(head(indices).map((r) => ['top', 'mid', 'low'].map((i) => r[i])), want.map((r) => ['top', 'mid', 'low'].map((i) => r[i])), `over ${indices}`);
	}
	// Over two lists, where only one of them is read across.
	const two = valuesOf({ index_lists: [{ name: 'D', indices: ['a', 'b'] }, { name: 'E', indices: ['u', 'v'] }], parameters: [par('p', 1, { index_lists: ['E'], entries: [{ index: { E: 'v' }, value: 10 }] })],
		expressions: [exp('H', 'H[b] + 1', { index_lists: ['D', 'E'], entries: [{ index: { D: 'b' }, equation: 'p * (1 + time)' }] })] }, 'H');
	same(two, [[2, 11, 1, 10], [7, 61, 6, 60], [12, 111, 11, 110]], 'over two lists');
	// What the state does reaches it in the same evaluation, and the Jacobian has it.
	const sys = buildSystem(new Project(opened({ index_lists: [{ name: 'D', indices: ['a', 'b'] }], compartments: [{ name: 'C', initial: '1', index_lists: [], dydt: 'H[a]' }],
		expressions: [exp('H', 'H[b] * 3', { index_lists: ['D'], entries: [{ index: { D: 'b' }, equation: 'C * C' }] })] })));
	const J = [new Float64Array(1)];
	const out = new Float64Array(1);
	for (const c of [2, 5]) {
		sys.dydt(0, Float64Array.of(c), out);
		same(out[0], 3 * c * c, `its rate at ${c}`);
		sys.jacobian.evaluateDense(0, Float64Array.of(c), J);
		same(J[0][0], 6 * c, `its slope at ${c}`);
	}
	// A chain as long as its list.
	const long = Array.from({ length: 3000 }, (_, i) => `i${i}`);
	const chain = valuesOf({ index_lists: [{ name: 'D', indices: long }], expressions: [exp('H', '1 + time', { index_lists: ['D'],
		entries: long.slice(0, -1).map((name, i) => ({ index: { D: name }, equation: `H[${long[i + 1]}] + 1` })) })] }, 'H');
	same([chain[0][0], chain[1][0], chain[2][2999]], [3000, 3005, 11], 'a chain through the whole list');
}],

['scopes: values that are read out of one another round a ring are refused, and it is said which', () => {
	const over = (entries, equation = '1', dims = ['D']) => ({ index_lists: [{ name: 'D', indices: ['a', 'b', 'c'] }, { name: 'E', indices: ['u', 'v'] }],
		expressions: [exp('Head', equation, { index_lists: dims, entries: entries.map(([index, e]) => ({ index, equation: e })) })] });
	same(refused(over([], 'Head[a] * 2 + 1')), '\'Head\' refers to itself at a. An equation cannot read its own value: there is nothing to read until it has been worked out. '
		+ 'Give that index an equation of its own.', 'one equation for all, that reads one of them');
	same(refused(over([[{ D: 'a' }, 'Head[c]'], [{ D: 'b' }, 'Head[a]'], [{ D: 'c' }, 'Head[b]']])), 'Circular reference: Head[a] -> Head[c] -> Head[b] -> Head[a]. '
		+ 'Expressions and transfer rates may not depend on themselves, directly or indirectly.', 'three round');
	same(refused(over([[{ D: 'a', E: 'u' }, 'Head[a][v]'], [{ D: 'a', E: 'v' }, 'Head[a][u]']], '1', ['D', 'E'])), 'Circular reference: Head[a][u] -> Head[a][v] -> Head[a][u]. '
		+ 'Expressions and transfer rates may not depend on themselves, directly or indirectly.', 'over two lists');
	// Which of them comes first is another at another time, so no order will do.
	ok(/^Circular reference: Head\[a\] -> Head\[b\] -> Head\[a\]/.test(refused(over([[{ D: 'a' }, 'if(time > 5, Head[b], 3)'], [{ D: 'b' }, 'if(time > 5, 4, Head[a])']])) ?? ''), 'on a condition');
	ok(/^'Head' refers to itself\. .*'Head\[<index>\]'/.test(refused(over([], 'Head + 1')) ?? ''), 'by its bare name');
	// One that reads itself at an index there is not is refused in its turn: after what is wrong with a block before it.
	const wrong = [exp('A', 'Nobody'), exp('Head', 'Head[z]', { index_lists: ['D'] })];
	same([wrong, [...wrong].reverse()].map((expressions) => refused({ ...over([]), expressions })), ['Unknown name \'Nobody\'. It is not a parameter, compartment, '
		+ 'expression or transfer in this model.', '\'z\' is not an index of any list that \'Head\' is indexed by (D)'], 'two that are wrong');
	// With an equation of its own for that index it runs.
	same(valuesOf(over([[{ D: 'a' }, '1']], 'Head[a] * 2 + 1'), 'Head')[0], [1, 3, 3], 'mended as it says');
	// The page leaves the ring to the build, and marks the bare name alone.
	same(found(over([[{ D: 'b' }, 'Head[a] * 2']])), [], 'read at another index');
	same(found(over([], 'Head + 1')), ['Head: \'Head\' refers to itself'], 'read as it is');
	const parts = ed.equationColourer(opened(over([])));
	same(parts('Head[a] * Head', 'Head').filter((p) => p.text === 'Head').map((p) => p.part), ['ref', 'bad'], 'and the box marks the same one');
}],

['scopes: a name is the block of its own sub-system whatever kind that is, and no other of the name is asked', () => {
	// Water reads NF.A, and NF.A reads the Water of NF: nothing goes round.
	const top = [exp('Water', 'NF.A * 2'), exp('A', 'Water + 1', { system: 'NF' })];
	const own = (more) => ({ systems: ['NF'], expressions: top, ...more });
	same(valuesOf(own({ compartments: [NOTHING, { name: 'Water', system: 'NF', initial: '4', index_lists: [] }] }), 'Water'), [10, 10, 10], 'a compartment');
	same(valuesOf(own({ parameters: [par('Water', 4, { system: 'NF' })] }), 'Water'), [10, 10, 10], 'a parameter');
	same(valuesOf(own({ lookups: [{ name: 'Water', system: 'NF', points: [[0, 4], [10, 9]], index_lists: [] }] }), 'Water'), [10, 15, 20], 'a table');
	// One with dots in it is a block's whole path, wherever it is written.
	same(valuesOf({ systems: ['NF', 'Bio', 'Bio.NF'], expressions: [exp('A', 'NF.Water', { system: 'Bio' }), exp('Water', '1', { system: 'NF' }), exp('Water', '2', { system: 'Bio.NF' })] }, 'Bio.A'),
		[1, 1, 1], 'a path');
	// Whether the matrix is one for the whole run, which a solver then factorises once.
	const constant = (model) => buildSystem(new Project(opened(model))).jacobian.constant;
	const vault = { name: 'V', system: 'NF', initial: '3', index_lists: [] };
	// What a function follows, it follows from where it was written.
	const rate = (rain) => ({ systems: ['Bio', 'NF'], compartments: [vault], functions: [fun('Twice', ['x'], 'x * Rain', { system: 'Bio' })],
		expressions: [exp('Rain', rain, { system: 'Bio' })], transfers: [{ name: 'Out', system: 'NF', from: 'NF.V', rate: 'Bio.Twice(2)', index_lists: [] }] });
	same([constant(rate('1 + time')), constant(rate('7'))], [false, true], 'a rate through a function that follows the clock, and one that does not');
	// A release is a path’s own, a fixed weighing of what the path holds, only where the name is the path’s.
	const path = JSON.parse(readFileSync(new URL('../examples/farfield.json', import.meta.url), 'utf8')).farfields[0];
	const rock = { ...path, name: 'Rock', kd_m: '0.01', de_m: '1e-6', index_lists: [] };
	const into = { name: 'In', from: 'S', to: 'Rock', rate: '0.1', index_lists: [] };
	const model = (more, out) => ({ systems: ['NF'], farfields: [rock], compartments: [{ name: 'S', initial: '1', index_lists: [] }, vault], ...more,
		transfers: [into, { name: 'Out', from: 'Rock', to: 'S', rate: 'Rock', multiply_by_donor: false, index_lists: [], ...out }] });
	const other = { expressions: [exp('Rock', 'V * V', { system: 'NF' })] };
	same([constant(model({})), constant(model(other, { system: 'NF', from: 'NF.V' }))], [true, false], 'a release, and an expression of the path’s name');
	// ...where it is written: read by a function, in that one's sub-system.
	const through = (more, out) => constant(model({ ...other, functions: [fun('Let', [], 'Rock', more)] }, out));
	same([through({}, { system: 'NF', rate: 'Let()' }), through({ system: 'NF' }, { from: 'NF.V', rate: 'NF.Let()' })], [true, false], 'the same through a function');
}],

['scopes: an initial condition reads the block that every other equation there would read, or is refused', () => {
	const from = (more, initial) => ({ systems: ['NF'], compartments: [{ name: 'C', system: 'NF', initial, index_lists: [] }, ...(more.compartments ?? [])],
		...Object.fromEntries(Object.entries(more).filter(([k]) => k !== 'compartments')) });
	const top = [par('Water', 5)];
	same(startOf(from({ parameters: top }, 'Water')), [5], 'the top level’s, where there is no other');
	ok(/^Initial condition cannot read 'Water': its value changes over the run/.test(refused(from({ parameters: top, expressions: [exp('Water', 'time', { system: 'NF' })] }, 'Water')) ?? ''), 'its own, that moves');
	ok(/^Initial condition cannot read 'Water': it is a compartment/.test(refused(from({ parameters: top, compartments: [{ name: 'Water', system: 'NF', initial: '1', index_lists: [] }] }, 'Water')) ?? ''), 'its own, a compartment');
	ok(/^Initial condition cannot read 'Water': .*table/.test(refused(from({ parameters: top, lookups: [{ name: 'Water', system: 'NF', points: [[0, 1], [10, 2]], index_lists: [] }] }, 'Water')) ?? ''), 'its own, a table at the clock');
	const curve = { name: 'Curve', argument: 'x', points: [[0, 0], [10, 10]], index_lists: [] };
	same(startOf(from({ lookups: [curve] }, 'Curve(2) * 3')), [6], 'a table that is called');
	same(startOf(from({ lookups: [curve], parameters: [par('A', 3)] }, 'Curve(A)')), [3], 'at the value of a block');
	same(startOf({ ...from({ lookups: [{ ...curve, index_lists: ['D'], entries: [{ index: { D: 'b' }, points: [[0, 0], [10, 100]] }] }], index_lists: [{ name: 'D', indices: ['a', 'b'] }] }, 'Curve(2)'),
		compartments: [{ name: 'C', initial: 'Curve(2)', index_lists: ['D'] }] }), [2, 20], 'and at each index its own curve');
	// Through a function: what stands still in the function’s sub-system may be read, what moves may not.
	const bio = (equation) => ({ systems: ['NF', 'Bio'], functions: [fun('F', ['x'], 'x * Rain', { system: 'Bio' })], expressions: [exp('Rain', equation, { system: 'Bio' }), exp('A', 'Bio.F(2)')] });
	same(startOf({ ...from(bio('6'), 'Bio.F(2)'), systems: ['NF', 'Bio'] }), [12], 'a function');
	same(startOf({ ...from(bio('6'), 'A'), systems: ['NF', 'Bio'] }), [12], 'a block that calls one');
	ok(/^Initial condition cannot read 'A': its value changes over the run/.test(refused({ ...from(bio('6 + time'), 'A'), systems: ['NF', 'Bio'] }) ?? ''), 'a block whose function follows the clock');
	ok(/^Initial condition cannot read 'Rain': its value changes over the run/.test(refused({ ...from(bio('6 + time'), 'Bio.F(2)'), systems: ['NF', 'Bio'] }) ?? ''), 'a function that follows the clock');
	// A name that is nobody's, where it is written; and that of a block which is switched off.
	const nobody = { systems: ['NF', 'Bio'], functions: [fun('F', ['x'], 'x * Rain', { system: 'Bio' })] };
	ok(/ 'Rain' is not one of those in 'Bio' or at the top level\.$/.test(refused({ ...from(nobody, 'Bio.F(2)'), systems: ['NF', 'Bio'] }) ?? ''), 'a name of a function that is nobody’s');
	same(refused(from({ parameters: [par('Water', 5, { enabled: false })] }, 'Water')), '\'Water\' is disabled, so it has no value for this equation to read. Enable \'Water\', or disable this block as well.',
		'one that is switched off');
}],

['scopes: a function shares its names with the other blocks, and what is wrong with a call is said', () => {
	const f = fun('F', ['x'], 'x * 2', { system: 'Bio' });
	const inBio = { systems: ['Bio'], functions: [f] };
	same(valuesOf({ ...inBio, expressions: [exp('A', 'Bio.F(3)')] }, 'A'), [6, 6, 6], 'by its path');
	same(found({ ...inBio, expressions: [exp('A', 'Bio.F(3)'), exp('B', 'F(3)', { system: 'Bio' })] }), [], 'by its path and by its name');
	same(found({ ...inBio, expressions: [exp('A', 'F(3)')] }), ['A: Unknown function \'F\' (at character 1)'], 'by its bare name from elsewhere');
	ok(/^Unknown function 'F' in "F\(3\)"/.test(refused({ ...inBio, expressions: [exp('A', 'F(3)')] }) ?? ''), 'and the build says the same');
	same(nameSuggestions(opened({ ...inBio, expressions: [exp('A', 'F(3)')] }), 'F', 'A', { call: true })[0], 'Bio.F', 'what it was meant to be');
	const offered = blockCandidates(opened({ ...inBio, expressions: [exp('A', '1')] }), { system: '' }).find((c) => c.name === 'Bio.F');
	same(found({ ...inBio, expressions: [exp('A', `${offered.insert}(1)`)] }), [], 'as it is offered while an equation is typed');
	// Two of one name, each with its own number of arguments.
	const two = { systems: ['Bio'], functions: [f, fun('F', ['x', 'y'], 'x * y')], expressions: [exp('A', 'F(3, 4)'), exp('B', 'F(3)', { system: 'Bio' })] };
	same(found(two), [], 'two of one name');
	same([valuesOf(two, 'A')[0], valuesOf(two, 'Bio.B')[0]], [12, 6], 'and each is its own');
	same(found({ ...two, expressions: [exp('A', 'F(3)')] }), ['A: \'F\' takes 2 arguments (x, y), but is called with 1'], 'counted by the one that is meant');
	// Hidden by a block of another kind; and read, or called, as what it is not.
	const hidden = { systems: ['Bio'], functions: [fun('F', ['x'], 'x')], parameters: [par('F', 3, { system: 'Bio' })], expressions: [exp('A', 'F(2)', { system: 'Bio' })] };
	const called = '\'F\' has a value and is not a function, so it is not called';
	same(found(hidden), [`Bio.A: ${called}. To multiply it by what is in the brackets, write F * (…) (at character 1)`], 'hidden, in the page');
	same(refused(hidden), `${called} as in "F(2)". To multiply it by what is in the brackets, write F * (…).`, 'hidden, in the build');
	const bare = { ...inBio, parameters: [par('F', 3)], expressions: [exp('A', 'F * 2', { system: 'Bio' })] };
	same(found(bare), ['Bio.A: \'F\' is a function, so it has no value of its own: call it, as F(x)'], 'read, in the page');
	same(refused(bare), '\'F\' is a function, so it has no value of its own: call it, as F(x).', 'read, in the build');
	same(found({ functions: [fun('F', ['x'], 'F(x) + 1')] }), ['F: \'F\' calls itself. A function is worked out where it is called, so there would be nothing to stop at'], 'one that calls itself');
	// One that is switched off is there.
	const off = { functions: [fun('F', ['x'], 'x', { enabled: false })], expressions: [exp('A', 'F(2)')] };
	same(refused(off), '\'F\' is disabled, so it has no value for this equation to read. Enable \'F\', or disable this block as well.', 'switched off');
}],

];

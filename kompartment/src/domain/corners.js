/**
 * The times the equations themselves switch at, and whether the solver has
 * been told of them.
 *
 * `if(time > t_on, rate, 0)` is a corner, and a corner the solver does not know
 * of is one it can step over: a source open for five years out of a thousand
 * can come out as no release at all (./switchtimes.js says why). The list that
 * tells it is `simulation.switch_times`, and nothing put a corner there but the
 * person writing the model, who had to know that the list exists.
 *
 * This reads the equations for them. A corner is
 *
 *   - a comparison of the clock with a time that is known before the run:
 *     `time > 1000`, `time() <= t_off`, `time - t0 > 50`; and
 *   - the two ends of a `rampUp` or a `rampDown` of the clock.
 *
 * Both sides have to be straight lines in the time once every name is its
 * number, which is what every one written by hand is; anything else --
 * `mod(time, 1)`, a time that depends on the state -- is not a time known in
 * advance and is not found here. A parameter with a time for each index of a
 * list, one a lake or one a canister, is as many corners as it has times.
 *
 * **Found, and not declared.** What is found is offered, and goes into the
 * model's list when somebody says so: the list is in the file, and every engine
 * that solves the model reads it there. A corner nobody declared would
 * otherwise be landed on by one of them and stepped over by another.
 */

import { parse } from '../parser/parser.js';
import { equationsOf } from './queries.js';
import { blockIndex, functionLocals } from './blocks.js';
import { constantValue } from './transport.js';
import { systemOf, resolveReference } from './systems.js';
import { declaredSwitchTimes, switchTimes } from './switchtimes.js';
import { activeScenario, combinationCount, effectiveValue, indexCombinations, scenarioList } from './edit.js';

/** What an equation has to say before it can hold a corner at all. */
const CLOCK = /\btime\b/;

const COMPARES = new Set(['<', '<=', '>', '>=', '==', '~=', '!=']);
const RAMPS = new Set(['rampUp', 'rampDown']);

/** A parameter with more values than this is data, not a list of times. */
const MOST = 500;

const isClock = (ast) => ast.type === 'call' && ast.name === 'time' && !ast.args.length;

/**
 * An expression as `a * time + b`, or null where it is not a straight line in
 * the time with numbers known before the run.
 *
 * @param {(name: string) => number|null} known  a name's number, if it has one
 */
function line(ast, known, sim) {
	switch (ast.type) {
		case 'num': return { a: 0, b: ast.value };
		case 'ref': {
			if (ast.indices?.length) return null;
			const v = known(ast.name);
			return v == null ? null : { a: 0, b: v };
		}
		case 'call': {
			if (ast.args.length) return null;
			if (ast.name === 'time') return { a: 1, b: 0 };
			if (ast.name === 'start_time') return { a: 0, b: Number(sim.start_time ?? 0) };
			if (ast.name === 'end_time') return { a: 0, b: Number(sim.end_time ?? 0) };
			return null;
		}
		case 'unary': {
			if (ast.op !== '-') return null;
			const v = line(ast.operand, known, sim);
			return v && { a: -v.a, b: -v.b };
		}
		case 'binary': {
			const l = line(ast.left, known, sim);
			const r = l && line(ast.right, known, sim);
			if (!r) return null;
			if (ast.op === '+') return { a: l.a + r.a, b: l.b + r.b };
			if (ast.op === '-') return { a: l.a - r.a, b: l.b - r.b };
			if (ast.op === '*') {
				if (l.a && r.a) return null;
				return { a: l.a * r.b + r.a * l.b, b: l.b * r.b };
			}
			if (ast.op === '/') return r.a || !r.b ? null : { a: l.a / r.b, b: l.b / r.b };
			return null;
		}
		default: return null;
	}
}

/**
 * Every corner in one equation, as `found(at, ast of the time as written)`.
 *
 * @param {(name: string) => {values: number[]}|null} held  the numbers a name
 *   stands for: see `numbersOf`
 */
function walk(ast, held, sim, found) {
	const meet = (l, r) => {
		// Which of the names has a number for each index. One of them is taken
		// a number at a time; of two, which goes with which is the index's to
		// say, and is not worked out here.
		const several = new Set();
		const first = (n) => {
			const values = held(n)?.values;
			if (values?.length > 1) several.add(n);
			return values?.[0] ?? null;
		};
		if (!line(l, first, sim) || !line(r, first, sim) || several.size > 1) return;
		const [name] = several;
		// Written as the time itself, `time > t_on`, the name is the entry and
		// follows the parameter when it is changed.
		const plain = isClock(l) ? r : isClock(r) ? l : null;
		for (const v of name ? held(name).values : [null]) {
			const known = (n) => (n === name ? v : first(n));
			const x = line(l, known, sim);
			const y = x && line(r, known, sim);
			if (y && x.a !== y.a) found((y.b - x.b) / (x.a - y.a), plain);
		}
	};
	switch (ast.type) {
		case 'binary':
			if (COMPARES.has(ast.op)) meet(ast.left, ast.right);
			walk(ast.left, held, sim, found);
			walk(ast.right, held, sim, found);
			break;
		case 'unary': walk(ast.operand, held, sim, found); break;
		case 'cond':
			for (const part of [ast.test, ast.then, ast.otherwise]) walk(part, held, sim, found);
			break;
		case 'call':
			if (RAMPS.has(ast.name) && ast.args.length === 3) {
				meet(ast.args[0], ast.args[1]);
				meet(ast.args[0], ast.args[2]);
			}
			for (const a of ast.args) walk(a, held, sim, found);
			break;
	}
}

/**
 * The numbers a block stands for in the run, or null where it has none that is
 * known before it.
 *
 * `one` says that the list of switch times could name it: a block that holds a
 * value for each index is no single time, though every one of them be the same,
 * and what is declared is then the number.
 *
 * @returns {{one: boolean, values: number[]}|null}
 */
function numbersOf(project, { block, kind }) {
	const v = constantValue(project, block, kind);
	if (v != null) return { one: true, values: [v] };
	const dims = block.index_lists ?? [];
	if (!dims.length) return null;
	if (kind === 'expression') {
		// The same equation at every index, of nothing that has one: an
		// expression made in a model with radionuclides is one a nuclide.
		if ((block.entries ?? []).some((e) => e && Object.hasOwn(e, 'equation'))) return null;
		const same = constantValue(project, { ...block, index_lists: [] }, kind);
		return same == null ? null : { one: false, values: [same] };
	}
	if (kind !== 'parameter' || combinationCount(project, dims) > MOST) return null;
	const scenarios = scenarioList(project)?.name;
	const live = activeScenario(project);
	const values = new Set();
	for (const at of indexCombinations(project, dims)) {
		if (scenarios && Object.hasOwn(at, scenarios) && at[scenarios] !== live) continue;
		const raw = effectiveValue(block, 'value', at);
		if (raw != null && String(raw).trim() !== '' && Number.isFinite(Number(raw))) values.add(Number(raw));
	}
	return values.size ? { one: false, values: [...values] } : null;
}

/** The same instant, however it was worked out. */
const same = (a, b) => Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b));

/**
 * The corners the equations write, inside the run, that no switch time is at.
 *
 * @param {object} project
 * @param {{leftOut?: {has(name: string): boolean}}} [opts]  the blocks the run
 *   leaves out, whose corners no solver meets
 * @returns {Array<{at: number, entry: string|number, blocks: string[]}>} in
 *   order: the time, what to declare it as -- the name it is written as, or the
 *   number -- and the blocks that switch there
 */
export function undeclaredCorners(project, { leftOut = null } = {}) {
	const sim = project?.simulation ?? {};
	const start = Number(sim.start_time ?? 0);
	const end = Number(sim.end_time ?? 0);
	const declared = switchTimes(project);
	const out = [];
	const index = blockIndex(project);
	const numbers = new Map();
	for (const [name, { block, collection }] of index) {
		if (leftOut?.has(name)) continue;
		for (const { key, text } of equationsOf(block, collection)) {
			if (!CLOCK.test(text)) continue;
			const locals = functionLocals(block, key);
			const system = systemOf(block);
			const resolve = (n) => (locals?.has(n) ? null : resolveReference(n, system, (q) => index.has(q)));
			const held = (n) => {
				const q = resolve(n);
				if (!q) return null;
				if (!numbers.has(q)) numbers.set(q, numbersOf(project, index.get(q)));
				return numbers.get(q);
			};
			let ast;
			// Half-typed: the problem strip says so, and this has nothing to add.
			try { ast = parse(text); } catch { continue; }
			walk(ast, held, sim, (at, plain) => {
				if (!(at > start) || !(at < end) || declared.some((t) => same(t, at))) return;
				const entry = plain?.type === 'ref' && held(plain.name).one ? resolve(plain.name) : Number(at.toPrecision(12));
				const already = out.find((c) => same(c.at, at));
				if (!already) out.push({ at, entry, blocks: [name] });
				else {
					if (!already.blocks.includes(name)) already.blocks.push(name);
					if (typeof entry === 'string' && typeof already.entry !== 'string') already.entry = entry;
				}
			});
		}
	}
	return out.sort((a, b) => a.at - b.at);
}

/** The declared list as somebody types it: `t_on, 1000`. */
export function switchTimesText(project) {
	return declaredSwitchTimes(project).map(String).join(', ');
}

/**
 * Sets the declared list, dropping the key when nothing is declared. Whether
 * each entry comes to a time is said by `switchTimeProblems`, which reads what
 * is in the model however it got there.
 */
export function setSwitchTimes(project, entries) {
	const { switch_times: _, ...rest } = project.simulation ?? {};
	project.simulation = entries.length ? { ...rest, switch_times: entries } : rest;
}

/**
 * One line that tells one block from another.
 *
 * The block tree and the graph both need a short second line under a name --
 * the endpoints of a transfer, the equation of an expression, the span of a
 * lookup table -- and it has to be the same line in both places, or the same
 * block reads as two different things depending on where you look at it.
 */

import {
	effectiveDims, givenDims, indexLists, isBlank, transferDims, transportDims, transportEnds, transportOf,
} from '../domain/edit.js';
import { pointNumber } from '../domain/lookup.js';

import { listKin } from '../domain/indexlists.js';

export { summariseIndexList } from '../domain/indexlists.js';

const entriesOf = (list) => `${list.length} ${list.length === 1 ? 'entry' : 'entries'}`;

/** `12 points, 0 to 1e4` -- enough to tell one table from another. */
export function summariseTable(b) {
	const pts = b.points ?? [];
	if (!pts.length) return b.entries?.length ? entriesOf(b.entries) : 'no points';
	// The span by a loop: a table's points spread into one call ran past the
	// stack at some 125,000.
	let lo = Infinity;
	let hi = -Infinity;
	for (const p of pts) {
		const x = pointNumber(p?.[0]);
		if (x < lo) lo = x;
		if (x > hi) hi = x;
	}
	const num = (v) => (Number.isFinite(v) ? String(Number(v.toPrecision(4))) : '?');
	return pts.length === 1
		? `1 point at ${num(lo)}`
		: `${pts.length} points, ${num(lo)} to ${num(hi)}`;
}

/**
 * @param {string} collection the plural the block lives in
 * @param {object} b
 */
export function summarise(collection, b) {
	const dims = b.index_lists ?? [];
	const entries = b.entries ?? [];
	// For an indexed block the dimensions are the useful summary; the
	// block-level value is usually just the fallback.
	const indexed = dims.length ? `[${dims.join(' x ')}]` : '';

	switch (collection) {
		case 'compartments':
			if (indexed) return indexed;
			// What is written in the last one of a chain is read by no run.
			if (b.transport === 'end') return 'starts as the chain does';
			return entries.length ? entriesOf(entries) : String(b.initial ?? '0');
		case 'transfers':
			return `${b.from ?? 'outside'} to ${b.to ?? 'outside'}`;
		case 'inflows':
			return `into ${b.to}`;
		case 'expressions':
			// The two parts of a transport whose equation the run writes say
			// what they are instead; N shows its equation like any expression.
			if (b.transport === 'counter') return 'element counter';
			if (b.transport === 'operation') {
				return `${b.operation ?? 'mean'} over ${
					{ all: 'the chain', point: 'a point', range: 'a stretch' }[b.argument ?? 'all']}`;
			}
			return b.equation ?? '';
		case 'parameters':
			if (indexed) return indexed;
			if (entries.length) return entriesOf(entries);
			return isBlank(b.value) ? 'no value' : String(b.value);
		case 'lookups':
			if (indexed) return indexed;
			return summariseTable(b);
		case 'functions':
			// Its signature: what it is called with, which is the one thing
			// worth knowing about a function from a list.
			return `(${(b.parameters ?? []).join(', ')})`;
		case 'index_reductions':
			return `${b.operation ?? 'sum'} of ${b.target ?? '—'}`;
		case 'block_reductions': {
			const n = (b.targets ?? []).length;
			return `${b.operation ?? 'sum'} of ${n === 1 ? b.targets[0] : `${n} blocks`}`;
		}
		case 'min_maxes':
			return `${b.operation ?? 'max'} of ${b.target ?? '—'}`;
		case 'running_means':
			return `mean of ${b.target ?? '—'}`;
		case 'snapshots':
			return `${b.target ?? '—'} at ${b.trigger ?? 'no trigger'}`;
		case 'delays':
			return `${b.target ?? '—'} delayed by ${b.delay ?? '0'}`;
		case 'farfields':
			// Worked out exactly it has no cells to count.
			return `${b.method === 'semi-analytical' ? 'semi-analytical' : `${b.n_f ?? 20} x ${b.n_m ?? 20} cells`}`
				+ `${b.to ? `, into ${b.to}` : ''}`;
		case 'triggers':
			return `${b.first ?? '0'} ${
				{ rising: '↗', falling: '↘', both: '↕' }[b.direction] ?? '↗'
			} ${b.second ?? '0'}`;
		default:
			return '';
	}
}

/**
 * Where a flux's dimensions came from, in words.
 *
 * A transfer is indexed by the indices its two ends have in common, and that
 * is not a choice -- the dimension rule keeps Ecolego's in step with
 * both ends and there is no picker for it there. So what the interface has to
 * do is say what was inherited, and say when the two ends differed and an
 * intersection had to be taken, which is the one case where the answer is not
 * simply one of the ends' own lists.
 *
 * @param shared what `transferDims` worked out, or null when the ends do not
 *   correspond and there was no rule to follow
 * @param dims what the block is actually indexed by, which may be a part of
 *   that, or have a list of its own besides
 * @param {object} o
 * @param {string} [o.from]
 * @param {string} [o.to]
 * @param {object[]} [o.lists]  the model's index lists
 * @returns a sentence, or '' when there is nothing worth saying
 */
export function describeSharedDims(shared, dims, { from, to, lists = [] } = {}) {
	if (!shared) return '';
	const ends = [from, to].filter(Boolean);
	const between = ends.length === 2 ? `${ends[0]} and ${ends[1]}`
		: ends.length === 1 ? ends[0] : 'its ends';
	const kin = listKin(lists);
	const said = (dims ?? []).filter((d) => !shared.dims.includes(d)).map((d) => {
		const whole = shared.dims.find((g) => kin.within(d, g));
		if (whole) return ` Kept to ${d}, a sub-set of ${whole}.`;
		return kin.scenarios(d) ? ` Also indexed by ${d}, the scenarios.` : ` Also indexed by ${d}, which it is added up over.`;
	}).join('');
	const taken = shared.dims.length ? shared.dims.join(' × ') : 'nothing';

	if (shared.shared.length) {
		// The interesting case: the two ends are on different lists, and this
		// is the one that holds the indices both of them have. The arrow is
		// only worth drawing where there is more than one dimension and which
		// pair became which is a question; with one it repeats the answer.
		const many = shared.dims.length > 1;
		const pairs = shared.shared
			.map((p) => `${p.from} ∩ ${p.to}${many ? ` → ${p.dims}` : ''}`)
			.join(', ');
		return `${taken} — the indices ${between} have in common (${pairs}).${said}`;
	}
	return `Inherited from ${between}: ${taken}.${said}`;
}

/**
 * What a block's index lists follow from, in words: see `givenDims` in
 * ../domain/edit.js. Nothing of a block whose lists are its own to choose, nor
 * of the two numbers of a transport, which have no use for a list.
 */
export function describeGiven(project, block, lists = indexLists(project), given = givenDims(project, block, lists)) {
	const dims = effectiveDims(project, block);
	if (given?.from === 'ends') {
		return describeSharedDims(transferDims(project, block, lists), dims, { from: block.from, to: block.to, lists });
	}
	const path = given && transportOf(project, block);
	if (given?.from === 'chain') return `As ${path} is, the transport it is over: ${given.dims.join(' \u00d7 ') || 'nothing'}.`;
	if (given?.from !== 'transport') return '';
	const { from, to } = transportEnds(project, path);
	return describeSharedDims(transportDims(project, path, lists), dims, {
		from: from.join(', ') || null, to: to.join(', ') || null, lists,
	});
}

/**
 * That an edit has taken values set per index away, and what brings them back.
 *
 * Said wherever it happens, since where is not where it was done: the lists of
 * a compartment are the lists of every arrow at it, and a tick taken off the
 * one is a column of numbers gone from the others.
 *
 * @param {Array<{name: string, values: number}>} gone  from `takeValuesGone`
 * @param {string} [after]  what brings them back
 */
export function describeValuesGone(gone, after = 'Undo brings them back.') {
	const total = gone.reduce((n, g) => n + g.values, 0);
	if (!total) return '';
	const some = gone.slice(0, gone.length > 4 ? 3 : 4).map((g) => (gone.length > 1 ? `${g.values} of ${g.name}` : g.name));
	if (gone.length > 4) some.push(`${gone.slice(3).reduce((n, g) => n + g.values, 0)} of ${gone.length - 3} other blocks`);
	const list = some.length > 1 ? `${some.slice(0, -1).join(', ')} and ${some[some.length - 1]}` : some[0];
	if (total === 1) return `A value set per index in ${list} went with the list it was for. ${after.replace('them', 'it')}`;
	return gone.length > 1
		? `${total} values set per index went with the lists they were for: ${list}. ${after}`
		: `${total} values set per index in ${list} went with the lists they were for. ${after}`;
}

/**
 * A time on the simulation clock, short enough for a panel.
 *
 * Shared by the left panel's Simulation badge and the Information view, so the
 * end of a run reads as `1e5` in both rather than as `1e5` in one place and
 * `100000` in the other.
 *
 * Four significant figures either side of the switch to exponential form. It
 * used to be one digit above 1e5, which rounded a run ending at 123456 years
 * to `1e5` -- fine as a badge, wrong in a panel whose job is to say what the
 * settings are. Also used for the tolerances, where a rounded `3e-7` for
 * 2.5e-7 would be the same kind of lie.
 */
export function fmtTime(v) {
	const n = Number(v ?? 0);
	if (!Number.isFinite(n)) return String(v ?? '');
	if (n !== 0 && (Math.abs(n) >= 1e5 || Math.abs(n) < 1e-3)) {
		return Number(n.toPrecision(4)).toExponential().replace('e+', 'e');
	}
	return String(Number(n.toPrecision(4)));
}

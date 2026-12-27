/**
 * The Table tab's three shapes, as rules that can be tested without a page.
 *
 *   over time  a row per output time, a column per series -- or a row per
 *              time asked for, read off each curve there;
 *   peaks      a row per series: its largest value, when it got there, what
 *              it adds up to over the run, and its value at the times asked
 *              for -- the numbers an assessment quotes;
 *   pivot      one index list down the side and another -- or the blocks --
 *              across the top, each cell one number of the series there.
 *
 * The rows of the last two are things, not times, so they can be put in the
 * order of any column: which series peaks highest, which nuclide is latest.
 * `sortedRows` is that order and `nextSort` what a press on a column's head
 * asks for.
 *
 * A pivot cell can stand for several series: the picked series that differ
 * only in a list that is neither down the side nor across the top. Those are
 * added before the number is taken, since the peak of a sum is the number a
 * reader of the cell means, and the sum of the peaks is not.
 */

import { reduce, valueAt, integral } from '../domain/derived.js';
import { csvCell } from '../io/csv.js';

/**
 * A curve read at the times asked for: interpolated between output points and
 * held flat outside the run, as a derived `at_time` reads one.
 */
export function valuesAt(t, values, times) {
	const n = Math.min(t?.length ?? 0, values?.length ?? 0);
	return times.map((at) => valueAt(t, values, n, at));
}

/**
 * Whether a curve is still on its way up when the run ends: its highest at
 * the last output time, and above the point before it.
 *
 * A peak there is where the run stopped, not where the curve turned, and the
 * number an assessment quotes is the curve's own peak -- which may come after
 * the end of the run. A curve that has levelled off at the end is not rising:
 * its highest is reached at an earlier point, where `time_of_max` puts it.
 */
export function risingAtEnd(t, values) {
	const n = Math.min(t?.length ?? 0, values?.length ?? 0);
	if (n < 2) return false;
	const last = values[n - 1];
	const before = values[n - 2];
	if (!Number.isFinite(last) || !Number.isFinite(before) || !(last > before)) return false;
	return reduce('time_of_max', t, values) === t[n - 1];
}

/**
 * The numbers of one series, for a row of the peaks table.
 *
 * @returns {{peak: number, at: number, total: number, values: number[], rising: boolean}}
 *   `rising` when the curve is still going up at the end of the run
 */
export function peakRow(t, values, times = []) {
	const run = integral(t, values);
	return {
		peak: reduce('max', t, values),
		at: reduce('time_of_max', t, values),
		total: run.length ? run[run.length - 1] : NaN,
		values: valuesAt(t, values, times),
		rising: risingAtEnd(t, values),
	};
}

/** One number of a curve: what a pivot's cells show. */
export function cellValue(kind, t, values, at = NaN) {
	if (kind === 'time_of_peak') return reduce('time_of_max', t, values);
	if (kind === 'integral') {
		const run = integral(t, values);
		return run.length ? run[run.length - 1] : NaN;
	}
	if (kind === 'at') {
		const n = Math.min(t?.length ?? 0, values?.length ?? 0);
		return valueAt(t, values, n, at);
	}
	return reduce('max', t, values);
}

/**
 * The lists the picked series are indexed by, in the order they come, and
 * whether there is more than one block: the choices a pivot can offer for its
 * rows and its columns.
 */
export function pivotChoices(outputs, selected) {
	const lists = [];
	const blocks = new Set();
	for (const i of selected) {
		const o = outputs[i];
		if (!o) continue;
		blocks.add(o.block ?? o.label);
		for (const d of o.dims ?? []) if (!lists.includes(d)) lists.push(d);
	}
	return { lists, blocks: [...blocks] };
}

/**
 * Which series each cell of a pivot adds up.
 *
 * `rows` is a list; `cols` a list or `'block'`. A series not indexed by the
 * list a side asks for has no row or column there and is counted as left out
 * rather than put somewhere it does not belong.
 *
 * @returns {{rowKeys: string[], colKeys: string[], cells: Map<string, number[]>,
 *   summed: string[], together: string[], mixed: Map<string, string[]>, left: number, units: Map<string, string>}}
 *   `cells` is keyed `row \u0001 column`; `summed` names the lists a cell adds
 *   over, and `together` the blocks that share a cell with another; `mixed` has
 *   the units of each cell whose series are in more than one, which are not to
 *   be added; `units` is each column's unit, or '' where its series disagree
 */
export function pivotCells(outputs, selected, { rows, cols }) {
	const rowKeys = [];
	const colKeys = [];
	const cells = new Map();
	const summed = new Set();
	const units = new Map();
	/** What each cell has of blocks and of units; a series that does not say its unit is in no other. */
	const has = new Map();
	let left = 0;
	for (const i of selected) {
		const o = outputs[i];
		if (!o) continue;
		const dims = o.dims ?? [];
		const r = dims.indexOf(rows);
		const c = cols === 'block' ? -2 : dims.indexOf(cols);
		if (r < 0 || c === -1) { left++; continue; }
		const rk = o.index[r];
		const ck = cols === 'block' ? (o.block ?? o.label) : o.index[c];
		if (!rowKeys.includes(rk)) rowKeys.push(rk);
		if (!colKeys.includes(ck)) colKeys.push(ck);
		dims.forEach((d, k) => { if (k !== r && k !== c) summed.add(d); });
		const key = `${rk}\u0001${ck}`;
		if (!cells.has(key)) { cells.set(key, []); has.set(key, { blocks: new Set(), units: new Set() }); }
		cells.get(key).push(i);
		const unit = o.unit ?? '';
		has.get(key).blocks.add(o.block ?? o.label);
		if (unit) has.get(key).units.add(unit);
		if (!units.has(ck)) units.set(ck, unit);
		else if (units.get(ck) !== unit) units.set(ck, '');
	}
	const together = new Set([...has.values()].flatMap(({ blocks }) => (blocks.size > 1 ? [...blocks] : [])));
	const mixed = new Map([...has].flatMap(([key, { units: of }]) => (of.size > 1 ? [[key, [...of]]] : [])));
	return { rowKeys, colKeys, cells, summed: [...summed], together: [...together], mixed, left, units };
}

/**
 * Rows of text as tab-separated lines, which is what a spreadsheet takes from
 * the clipboard: a tab or a line break inside a cell would start a new cell or
 * row, so they become spaces.
 *
 * @param {Array<Array<string|number>>} rows
 */
export function toTSV(rows) {
	return rows.map((row) => row.map((cell) => {
		if (typeof cell === 'number') return Number.isFinite(cell) ? String(cell) : '';
		return String(cell ?? '').replace(/[\t\r\n]+/g, ' ');
	}).join('\t')).join('\n');
}

/** The same rows as a CSV file has them: a number with every digit, and nothing where there is none. */
export function rowsAsCSV(rows) {
	return rows.map((row) => row.map((cell) => {
		if (typeof cell === 'number') return Number.isFinite(cell) ? String(cell) : '';
		return csvCell(cell);
	}).join(',')).join('\n');
}

/** Names side by side as a reader orders them: `I-129` before `I-131`, `C2` before `C10`. */
const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/**
 * The order a table's rows are shown in, by one of its columns.
 *
 * Numbers by size and names as a reader orders them, either way round. A row
 * with nothing in that column -- no number, a series the run did not keep --
 * comes last whichever way, since it is not the smallest of anything; rows
 * that are equal stay in the order they had.
 *
 * @param {Array<number|string|null>} keys the column, a row each
 * @param {1|-1} [dir] 1 for the smallest (or A) first, -1 for the largest
 * @returns {number[]} the rows' places, in the order to show them
 */
export function sortedRows(keys, dir = 1) {
	const blank = (v) => v == null || v === '' || (typeof v === 'number' && Number.isNaN(v));
	const order = keys.map((_, k) => k);
	order.sort((a, b) => {
		const x = keys[a];
		const y = keys[b];
		const bx = blank(x);
		const by = blank(y);
		if (bx || by) return bx === by ? a - b : (bx ? 1 : -1);
		const d = typeof x === 'number' && typeof y === 'number' ? x - y : byName.compare(String(x), String(y));
		// Equal, or not comparable (an infinity against itself): as they were.
		return d ? dir * d : a - b;
	});
	return order;
}

/**
 * What a press on a column's head asks for, given how the table is sorted.
 *
 * A column of numbers starts with its largest, since the question is which
 * is highest; a column of names with A. A second press turns it round and a
 * third gives the rows back in the order they were picked.
 *
 * @param {{col: number, dir: 1|-1}|null} now
 * @param {number} col the column pressed
 * @param {'number'|'text'} kind
 * @returns {{col: number, dir: 1|-1}|null}
 */
export function nextSort(now, col, kind) {
	const first = kind === 'text' ? 1 : -1;
	if (!now || now.col !== col) return { col, dir: first };
	return now.dir === first ? { col, dir: -first } : null;
}

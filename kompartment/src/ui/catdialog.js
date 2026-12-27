/**
 * Sorting realisations into categories, and choosing which to show.
 *
 * See ../domain/categories.js for what a category is. This is the editor: a
 * row per category with its label, the series and statistic it reads, the
 * comparison, and whether it is *included* in what the charts and tables
 * show. The categories are the model's -- they are saved with it, as the
 * realisation count and the seed are -- and once a run stands they are applied
 * to it at once, so the counts beside each row are live.
 *
 * Order matters and is editable: a realisation goes in the first category it
 * meets, so "peak above 1" over "peak above 0.1" sorts the worst cases out
 * before the bad ones, and the other order never fills the first row.
 */

import { choiceList, el, rowNames } from './parts.js';
import { openModal } from './modal.js';
import { fmtTime } from '../domain/timeseries.js';
import { STATS, STAT_LABEL, OPS, categoryProblems, countsNow, placeOf } from '../domain/categories.js';
import { dialogInfo } from './dialoginfo.js';
import { oneOf } from './oneof.js';
import { typedNumber } from './readnum.js';

/**
 * @param {object} opts
 * @param {Array} opts.categories   as `categoriesOf` reads them
 * @param {string[]} opts.outputs   the series a run kept, or the model's outputs
 * @param {Float64Array|number[]} opts.t  the output times, for 'value at a time'
 * @param {string} opts.timeUnit
 * @param {object|null} opts.screen  `{counts, of, kept, missing}` from the worker
 * @param {number} opts.iterations
 * @param {(categories: Array) => void} opts.onChange  every edit, to save and re-sort
 * @param {() => void} [opts.onClose]
 */
export function openCategoriesDialog({
	categories, outputs = [], t = [], timeUnit = 'year', screen = null, iterations = 0,
	onChange, onClose,
}) {
	let cats = categories.map((c) => ({ ...c }));
	let view = { screen, iterations };

	const changed = () => { onChange?.(cats.map((c) => ({ ...c }))); modal.refresh(); };

	const modal = openModal({
		info: dialogInfo('categories'),
		wide: true,
		title: 'Categories of realisation',
		subtitle: 'Sort the realisations by what they did, then show only the ones you mean',
		onClose,
		build: (body) => {
			const problems = categoryProblems(cats, outputs.length ? outputs : null);
			const counts = countsNow(cats, view.screen);
			const share = (n) => (n == null ? ''
				: `${n.toLocaleString()}${view.iterations ? ` (${((100 * n) / view.iterations).toFixed(1)}%)` : ''}`);

			const list = el('div', { className: 'cat-list' });
			const names = rowNames(cats.map((c) => c.label));
			cats.forEach((c, i) => {
				const row = el('div', { className: `cat-row${c.include ? '' : ' is-out'}` });
				const name = names[i];
				const inc = el('input', { type: 'checkbox', checked: c.include, 'aria-label': `${name}: shown`,
					title: 'Included in what the charts, tables and analyses show. Untick to screen '
						+ 'these realisations out.' });
				inc.addEventListener('change', () => { c.include = inc.checked; changed(); });
				const label = el('input', { type: 'text', className: 'cat-label', value: c.label,
					placeholder: 'label', 'aria-label': `${name}: label` });
				label.addEventListener('change', () => { c.label = label.value.trim() || `Category ${i + 1}`; changed(); });
				const out = oneOf(c.output, outputs, (o) => { c.output = o; changed(); },
					{ label: `${name}: series`, className: 'cat-output', none: '— series —', title: 'Which series' });
				const stat = el('select', { className: 'cat-stat', 'aria-label': `${name}: what is read of the series` }, choiceList(STATS.map((s2) => [s2, STAT_LABEL[s2]]), c.stat));
				stat.addEventListener('change', () => {
					c.stat = stat.value;
					if (c.stat === 'at' && c.time == null) c.time = t[Math.min(t.length - 1, c.at)] ?? null;
					changed();
				});
				const when = el('select', { className: 'cat-at', 'aria-label': `${name}: at which time`, hidden: c.stat !== 'at' });
				const place = placeOf(c, t);
				// Its own time, where the model reports at others now: it stays
				// what the category says, and is read at the nearest there is.
				const own = c.time != null && c.time !== t[place];
				if (own) {
					when.append(el('option', { value: '', selected: true }, `${fmtTime(c.time)} ${timeUnit}${
						t.length ? ` (read at ${fmtTime(t[place])})` : ''}`));
				}
				for (let j = 0; j < t.length; j++) {
					when.append(el('option', { value: String(j), selected: !own && j === place }, `${fmtTime(t[j])} ${timeUnit}`));
				}
				when.addEventListener('change', () => { if (when.value !== '') { c.time = t[Number(when.value)]; changed(); } });
				const op = el('select', { className: 'cat-op', 'aria-label': `${name}: how it is compared` }, choiceList(OPS.map((o) => [o, o]), c.op));
				op.addEventListener('change', () => { c.op = op.value; changed(); });
				const v1 = el('input', { type: 'text', className: 'mono cat-value',
					'aria-label': c.op === 'between' ? `${name}: from` : `${name}: compared with`, value: Number.isFinite(c.value) ? String(c.value) : '' });
				// One emptied, or that is no number, has the number it had again:
				// there is nothing to compare with otherwise.
				const read = (box, key) => { const n = typedNumber(box.value, NaN); if (Number.isFinite(n)) c[key] = n; changed(); };
				v1.addEventListener('change', () => read(v1, 'value'));
				const v2 = el('input', { type: 'text', className: 'mono cat-value', 'aria-label': `${name}: to`, hidden: c.op !== 'between',
					value: Number.isFinite(c.value2) ? String(c.value2) : '' });
				v2.addEventListener('change', () => read(v2, 'value2'));
				const count = el('span', { className: 'cat-count mono' }, share(counts[i]));
				const up = el('button', { type: 'button', className: 'ghost icon', title: 'Earlier: sorted into before the rows below', 'aria-label': `Earlier: ${name}`, disabled: i === 0 }, '▲');
				up.addEventListener('click', () => { [cats[i - 1], cats[i]] = [cats[i], cats[i - 1]]; changed(); });
				const down = el('button', { type: 'button', className: 'ghost icon', title: 'Later', 'aria-label': `Later: ${name}`, disabled: i === cats.length - 1 }, '▼');
				down.addEventListener('click', () => { [cats[i + 1], cats[i]] = [cats[i], cats[i + 1]]; changed(); });
				const del = el('button', { type: 'button', className: 'ghost icon', title: 'Remove this category', 'aria-label': `Remove ${name}` }, '×');
				del.addEventListener('click', () => { cats.splice(i, 1); changed(); });
				row.append(inc, label, out, stat, when, op, v1, v2, count, up, down, del);
				list.append(row);
			});
			// Other: what meets none of them. Always included.
			list.append(el('div', { className: 'cat-row cat-other' },
				el('span', {}, ''), el('i', {}, 'Other'),
				el('span', { className: 'cat-span' }, 'everything that meets none of the above — always shown'),
				el('span', { className: 'cat-count mono' }, share(counts[cats.length]))));
			body.append(list);

			const add = el('button', { type: 'button', className: 'ghost' }, 'Add a category');
			add.addEventListener('click', () => {
				let n = cats.length + 1;
				while (cats.some((o) => o.label === `Category ${n}`)) n += 1;
				cats.push({ label: `Category ${n}`, output: outputs[0] ?? '', stat: 'max',
					at: 0, time: null, op: '>', value: NaN, value2: NaN, include: true });
				changed();
			});
			body.append(el('div', { className: 'cat-add' }, add));

			for (const p of problems) body.append(el('p', { className: 'prob-warn' }, p));
			if (view.screen?.missing?.length) {
				body.append(el('p', { className: 'prob-warn' },
					`The run did not keep ${view.screen.missing.join(', ')}, so those categories are empty. `
					+ 'Run again with the series kept, or name one it did keep.'));
			}
			if (view.screen && view.iterations) {
				body.append(el('p', { className: 'prob-more' },
					`${view.screen.kept.toLocaleString()} of ${view.iterations.toLocaleString()} realisations `
					+ 'are shown; the bands, What drove it and the distribution summary are over those.'));
			} else if (!view.iterations) {
				body.append(el('p', { className: 'hint' },
					'Counts appear once a probabilistic run stands. The categories are saved with the model either way.'));
			}
			body.append(el('p', { className: 'sens-note' },
				'A realisation belongs to the first row whose condition it meets, so the order '
				+ 'is part of the definition. The comparison reads one number of one series '
				+ 'per realisation: its peak, its lowest value, its value at the end, or at a time.'));

			const done = el('button', { type: 'button', className: 'primary' }, 'Close');
			done.addEventListener('click', () => modal.close());
			body.append(el('div', { className: 'pdf-foot' },
				el('span', { className: 'pdf-note' }, 'Every change is applied at once and saved with the model.'),
				done));
		},
	});
	return {
		close: () => modal.close(),
		update(next) { view = { ...view, ...next }; modal.refresh(); },
	};
}

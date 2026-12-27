/**
 * A searchable list of things to tick.
 *
 * Every export in this tool asks the same question in the same shape -- which
 * of these several hundred named things do you want -- and it was being asked
 * three different ways: a menu with *what the table shows* and *all of it*, a
 * dialog of its own for endpoints, and nothing at all for the rest. So the
 * question is asked once, here, and the dialogs differ only in what they put
 * into it.
 *
 * **A block, not a series.** The things ticked are blocks: tick `Dose` and
 * every nuclide of it comes. Picking 831,314 series one at a time is not a
 * thing a dialog can offer, and nobody wants three of a block's four indices.
 *
 * **Only so many rows are drawn.** A model with thousands of blocks would
 * otherwise build thousands of checkboxes on every keystroke. The search is
 * how the rest are reached, and *All shown* acts on what the search matched --
 * which is what makes "tick every far-field path" one gesture.
 */

import { el, isRunKey } from './parts.js';

/** Rows drawn at once. The search is how the rest are reached. */
export const MOST_ROWS = 300;

/** `blocks` for `block`; and `series` for `series`, which is one and many. */
const plural = (noun) => (noun.endsWith('s') ? noun : `${noun}s`);

/** What a picker remembers between rebuilds of the dialog around it. */
export function pickerState() {
	return { query: '', kind: '', system: '' };
}

/** The distinct values of one field, in the order they first appear. */
function optionsOf(items, field) {
	const seen = new Set();
	const out = [];
	for (const it of items) {
		const v = it[field] ?? '';
		if (!v || seen.has(v)) continue;
		seen.add(v);
		out.push(v);
	}
	return out.sort();
}

/** Which items the filters leave that have every word searched for, in their name, kind or unit. */
export function matching(items, ui) {
	const words = String(ui.query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
	return items.filter((it) => {
		if (ui.kind && it.kind !== ui.kind) return false;
		if (ui.system && (it.system ?? '') !== ui.system) return false;
		const said = `${it.name} ${it.kind ?? ''} ${it.unit ?? ''}`.toLowerCase();
		return words.every((w) => said.includes(w));
	});
}

/**
 * Draws the picker into `host`.
 *
 * @param {HTMLElement} host
 * @param {object} opts
 * @param {Array<{key, name, kind, unit, count, system, detail?}>} opts.items
 *   `detail`, where there is one, is a line or two under the name -- what
 *   ticking the row would do, say -- wrapped rather than cut short.
 * @param {Set<string>} opts.chosen   ticked keys, edited in place
 * @param {object} opts.ui            from `pickerState()`, edited in place
 * @param {() => void} opts.onChange  rebuild the dialog around it
 * @param {string} [opts.noun]        what one of them is, for the counts
 * @param {boolean} [opts.one]        only one may be chosen, so there is
 *   nothing to tick all of
 * @returns {{shown: number, total: number, picked: number}}
 */
export function renderPicker(host, {
	items, chosen, ui, onChange, onTick = null, noun = 'block', one = false,
}) {
	const shown = matching(items, ui);
	const kinds = optionsOf(items, 'kind');
	const systems = optionsOf(items, 'system');

	const head = el('div', { className: 'pick-head' });
	const search = el('input', {
		type: 'search', className: 'pick-search', value: ui.query,
		placeholder: `Search ${items.length.toLocaleString()} ${plural(noun)}…`,
		'aria-label': 'Search',
	});
	// `input` rather than `change`, so the list narrows as it is typed; the
	// caret is put back by the dialog's own refresh, which restores focus.
	search.addEventListener('input', () => { ui.query = search.value; onChange(); });
	head.append(search);

	const filter = (field, label, values) => {
		if (values.length < 2) return;
		const sel = el('select', { className: 'pick-filter-sel', 'aria-label': label });
		sel.append(el('option', { value: '' }, label));
		for (const v of values) sel.append(el('option', { value: v, selected: ui[field] === v }, v));
		sel.addEventListener('change', () => { ui[field] = sel.value; onChange(); });
		head.append(sel);
	};
	filter('kind', 'any kind', kinds);
	filter('system', 'anywhere', systems);

	const button = (text, title, run) => {
		const b = el('button', { type: 'button', className: 'ghost', title }, text);
		b.addEventListener('click', () => { run(); onChange(); });
		return b;
	};
	// On what the search matched, not on everything: that is what makes
	// "every far-field path" one gesture, and it is also the only way a cap of
	// three hundred rows can be worked around.
	if (!one) head.append(
		button('All shown', 'Tick everything the search and filters leave',
			() => shown.forEach((it) => chosen.add(it.key))),
		button('None', 'Untick everything the search and filters leave',
			() => shown.forEach((it) => chosen.delete(it.key))),
	);
	// The same for the two buttons above the list, which tick and untick in
	// bulk: those *do* rebuild, since every row on screen changes.
	host.append(head);

	const list = el('div', { className: 'pick-list' });
	const rows = shown.slice(0, MOST_ROWS);
	// The one that is chosen is there to be seen, however far down it would be.
	const own = one ? shown.findIndex((it) => chosen.has(it.key)) : -1;
	if (own >= MOST_ROWS) { rows.unshift(shown[own]); rows.pop(); }
	for (const it of rows) {
		const box = el('input', { type: one ? 'radio' : 'checkbox', checked: chosen.has(it.key) });
		if (one) box.name = 'pick-one';
		// A press and not a change, where one is taken by it: the one chosen
		// already is taken too, by whoever has looked and finds it right.
		box.addEventListener(one ? 'click' : 'change', () => {
			if (one) chosen.clear();
			if (box.checked) chosen.add(it.key); else chosen.delete(it.key);
			// Not a full rebuild: a tick changes one box and the counts, and
			// rebuilding three hundred rows for that loses the scroll and the
			// caret. What *else* depends on how many are ticked -- a primary
			// button that is disabled while none are -- is told through
			// `onTick` instead, which is the cheap half of a refresh.
			count.textContent = countText();
			onTick?.(chosen.size, it.key);
		});
		list.append(el('label', { className: 'pick-row', title: it.title ?? it.name },
			box,
			el('span', { className: 'pick-name' }, it.name),
			el('span', { className: 'pick-kind' }, it.kind ?? ''),
			el('span', { className: 'pick-unit mono' }, it.unit ?? ''),
			el('span', { className: 'pick-count mono' },
				it.count > 1 ? `×${it.count.toLocaleString()}` : ''),
			it.detail ? el('span', { className: 'pick-detail mono' }, it.detail) : null));
	}
	if (!shown.length) {
		list.append(el('p', { className: 'hint' },
			items.length ? 'Nothing matches that.' : `There are no ${plural(noun)} to choose from.`));
	}
	host.append(list);

	// With the keyboard: down out of the search into the rows, and there up and
	// down without taking any, which all four arrows do in a set of radio buttons
	// of the browser's. Enter takes the row, or the only one the search has left.
	const boxes = [...list.children].map((row) => row.querySelector('input')).filter(Boolean);
	const press = (ev, box) => { if (!box || ev.isComposing) return; ev.preventDefault(); box.click(); };
	const go = (ev, to) => { if (!to) return; ev.preventDefault(); to.focus(); };
	search.addEventListener('keydown', (ev) => {
		if (ev.key === 'ArrowDown') go(ev, boxes.find((b) => b.checked) ?? boxes[0]);
		if (ev.key === 'Enter' && !isRunKey(ev) && one && boxes.length === 1) press(ev, boxes[0]);
	});
	list.addEventListener('keydown', (ev) => {
		const at = boxes.indexOf(ev.target);
		if (at < 0) return;
		if (ev.key === 'ArrowDown') go(ev, boxes[at + 1] ?? boxes[at]);
		if (ev.key === 'ArrowUp') go(ev, boxes[at - 1] ?? search);
		if (one && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) ev.preventDefault();
		if (ev.key === 'Enter' && !isRunKey(ev)) press(ev, boxes[at]);
	});

	const countText = () => {
		const picked = items.filter((it) => chosen.has(it.key));
		const series = picked.reduce((n, it) => n + (it.count ?? 1), 0);
		const bits = [one ? `${items.length.toLocaleString()} ${items.length === 1 ? noun : plural(noun)}`
			: `${picked.length.toLocaleString()} of ${items.length.toLocaleString()} `
				+ `${items.length === 1 ? noun : plural(noun)} ticked`];
		if (!one && series !== picked.length) bits.push(`${series.toLocaleString()} series`);
		if (shown.length > MOST_ROWS) {
			bits.push(`showing the first ${MOST_ROWS} of ${shown.length.toLocaleString()} matches `
				+ '— narrow the search to reach the rest');
		} else if (shown.length !== items.length) {
			bits.push(`${shown.length.toLocaleString()} match`);
		}
		return bits.join(' · ');
	};
	const count = el('p', { className: 'hint pick-count-line' }, countText());
	host.append(count);

	const picked = items.filter((it) => chosen.has(it.key)).length;
	return { shown: shown.length, total: items.length, picked };
}

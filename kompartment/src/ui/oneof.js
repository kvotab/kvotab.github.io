/**
 * One of a list: a drop-down where the list can be read through, and past that
 * a button that says what is chosen and opens the whole of it with a box to
 * search in.
 *
 * A run of an assessment has hundreds of thousands of series, and a drop-down
 * of them is neither quick to open nor possible to find anything in. Every
 * window that asks for one of them asks through here, so that none of them
 * offers the first few hundred as if they were all there is.
 */

import { el } from './parts.js';
import { chooseSeries } from './peaksdialog.js';

/** The most a drop-down holds. */
export const MOST_LISTED = 300;

/** A button that says what is chosen, and opens the list of what there is. */
export function openerButton(text, open, { disabled = false, label = '', className = '' } = {}) {
	const button = el('button', {
		type: 'button', className: `ghost peak-of${className ? ` ${className}` : ''}`, 'aria-haspopup': 'dialog', disabled,
		...(label ? { 'aria-label': `${label}: ${text}` } : {}),
	}, el('span', { className: 'peak-of-name' }, text), el('span', { 'aria-hidden': 'true' }, '▾'));
	button.addEventListener('click', open);
	return button;
}

/**
 * @param {string} value      the one chosen; shown even where the list has no such one
 * @param {string[]} options
 * @param {(value: string) => void} onPick  told of another one than `value`
 * @param {object} [how]
 * @param {string} [how.label]      what it is a choice of, for whoever does not see the row it is in
 * @param {string} [how.className]
 * @param {boolean} [how.disabled]
 * @param {string} [how.none]       what stands for no choice made yet
 * @param {string} [how.title]      the heading of the search window
 * @param {string} [how.noun]       what one of them is, for its counts
 * @param {Array<{label: string, kind?: string, unit?: string}>} [how.about]  the
 *   options again with their kind and unit, which the search shows and matches
 * @returns {HTMLSelectElement|HTMLButtonElement}
 */
export function oneOf(value, options, onPick, {
	label = '', className = '', disabled = false, none = '—', title = 'Which one', noun = 'series', about = null,
} = {}) {
	if (options.length > MOST_LISTED) {
		return openerButton(value || none, () => chooseSeries(
			about ?? options.map((o) => ({ label: o, kind: '', unit: '' })),
			{
				title, noun, one: true, chosen: [value], topic: 'one-of',
				onDone: ([picked]) => { if (picked !== value) onPick(picked); },
			},
		), { disabled, label, className });
	}
	const sel = el('select', { className, disabled, ...(label ? { 'aria-label': label } : {}) });
	if (!options.includes(value)) sel.append(el('option', { value: value ?? '', selected: true }, value || none));
	for (const o of options) sel.append(el('option', { value: o, selected: o === value }, o));
	sel.addEventListener('change', () => onPick(sel.value));
	return sel;
}

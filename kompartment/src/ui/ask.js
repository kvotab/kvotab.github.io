/**
 * A question the page asks before it goes on: something to type, or yes or no.
 *
 * The browser has boxes for these, `prompt` and `confirm`, and is poor at both.
 * The page stands still while one is up, a run's progress with it. The question
 * is headed by the address of the page. It holds one line, whatever is asked
 * for. And it is gone before anybody has looked at the answer, so that a name
 * that is taken is told of when what was typed is lost. These are windows like
 * the others here, and an answer that cannot be used is told of over what was
 * typed, to be mended there.
 *
 * They have no (i): each is one question, with what has to be known to answer
 * it under its title.
 */

import { isProgramFault } from './faults.js';
import { openModal, refreshModal } from './modal.js';
import { asRead, el } from './parts.js';

/** The two buttons, and what is said beside them. */
const foot = (note, cancel, go) => el('div', { className: 'pdf-foot' }, el('span', { className: 'pdf-note' }, note), cancel, go);

/**
 * Asks for something to be typed.
 *
 * @param {object} q
 * @param {string} q.title
 * @param {string|null} [q.subtitle]
 * @param {string|string[]} [q.says]  what has to be known to answer, a paragraph each
 * @param {Array<{key: string, label: string, value?: string, placeholder?: string, lines?: number,
 *   optional?: boolean}>} q.fields  each may be empty only where it is `optional`
 * @param {string} q.ok  what the answer does: `Rename`, `Save`
 * @param {(typed: object) => string} [q.hint]  a word about what is typed, as it stands
 * @param {(typed: object) => void} take  does it, given what was typed by the
 *   fields' keys. What this throws is said in the window, which stays open.
 */
export function askFor({ title, subtitle = null, says = [], fields, ok, hint = () => '' }, take) {
	const typed = Object.fromEntries(fields.map((f) => [f.key, String(f.value ?? '')]));
	const lacks = () => fields.some((f) => !f.optional && !typed[f.key].trim());
	let why = '';
	let first = null;
	const modal = openModal({
		title,
		subtitle,
		className: 'ask',
		build(body) {
			first = null;
			for (const text of [says].flat()) body.append(el('p', { className: 'ask-says' }, text));
			const go = el('button', { type: 'button', className: 'primary' }, ok);
			const told = el('p', { className: 'ask-why', role: 'alert' });
			const note = el('p', { className: 'ask-hint', role: 'status' });
			const say = () => {
				go.disabled = lacks();
				told.textContent = asRead(why);
				told.hidden = !why;
				note.textContent = why ? '' : hint(typed);
				note.hidden = !note.textContent;
			};
			const answer = () => {
				if (lacks()) return;
				try {
					take({ ...typed });
				} catch (e) {
					// Not an answer that was refused: a mistake in the program.
					if (isProgramFault(e)) throw e;
					why = e.message ?? String(e);
					say();
					first?.focus();
					return;
				}
				modal.close();
				// An edit draws the window in front again, and that was this one:
				// the one behind it is told now that it is in front.
				refreshModal();
			};
			for (const f of fields) {
				const box = f.lines
					? el('textarea', { className: 'ask-box', rows: f.lines, value: typed[f.key], placeholder: f.placeholder ?? '', 'aria-label': f.label })
					: el('input', { type: 'text', className: 'ask-box', value: typed[f.key], placeholder: f.placeholder ?? '', spellcheck: false, autocomplete: 'off', 'aria-label': f.label });
				box.addEventListener('input', () => { typed[f.key] = box.value; why = ''; say(); });
				// Enter is the answer, but in a box of several lines, where it is
				// one more of them and Ctrl or ⌘ with it is the answer. Kept from
				// the page, whose own Ctrl or ⌘ with Enter runs the model.
				box.addEventListener('keydown', (ev) => {
					if (ev.key !== 'Enter' || ev.isComposing || (f.lines && !ev.metaKey && !ev.ctrlKey)) return;
					ev.preventDefault();
					ev.stopPropagation();
					answer();
				});
				first ??= box;
				body.append(el('label', { className: 'ask-field' }, el('span', {}, f.label), box));
			}
			go.addEventListener('click', answer);
			const cancel = el('button', { type: 'button', className: 'ghost' }, 'Cancel');
			cancel.addEventListener('click', () => modal.close());
			body.append(told, note, foot(fields.some((f) => f.lines) ? `Ctrl or ⌘ with Enter: ${ok}` : '', cancel, go));
			say();
		},
	});
	// Straight away and not a frame later: on a phone the keyboard comes up only
	// for a focus that is part of the press.
	first.focus();
	first.select();
	return modal;
}

/** Asks for a name, given to `take` without the spaces about it. */
export const askName = ({ value = '', label = 'Name', ...q }, take) => askFor(
	{ ...q, fields: [{ key: 'name', label, value }], hint: q.hint && (({ name }) => q.hint(name.trim())) },
	({ name }) => take(name.trim()),
);

/**
 * Asks whether to go on.
 *
 * @param {object} q
 * @param {string} q.title          the question
 * @param {string|string[]} [q.says]  what has to be known to answer, a paragraph each
 * @param {string} q.ok             what going on does: `Delete`, `Export it`
 * @returns {Promise<boolean>} false where the window was closed in any other way
 */
export function askYes({ title, says = [], ok }) {
	return new Promise((resolve) => {
		let yes = false;
		let go = null;
		const modal = openModal({
			title,
			className: 'ask',
			onClose: () => resolve(yes),
			build(body) {
				for (const text of [says].flat()) body.append(el('p', { className: 'ask-says' }, text));
				go = el('button', { type: 'button', className: 'primary' }, ok);
				go.addEventListener('click', () => { yes = true; modal.close(); });
				const cancel = el('button', { type: 'button', className: 'ghost' }, 'Cancel');
				cancel.addEventListener('click', () => modal.close());
				body.append(foot('', cancel, go));
			},
		});
		go.focus();
	});
}

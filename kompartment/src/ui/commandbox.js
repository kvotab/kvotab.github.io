/**
 * The command box: a line to type in, and under it what the tool can do that
 * goes by those words. Opened by ⌘K, or by the magnifying glass in the header.
 *
 * What is offered, how a name is matched and in what order the answers come
 * are ./commands.js's; this is the window. With nothing typed it lists the
 * commands under their headings, which is the tool's contents on one page;
 * with something typed, everything that fits it, the best first.
 *
 * The keyboard stays in the line. The row Enter would do is marked, and the
 * arrows move the mark: a combobox and its listbox, in ARIA's words, so that a
 * screen reader reads out the row as the mark comes to it. Nothing is marked
 * until something is typed or an arrow pressed, so that ⌘K and Enter, pressed
 * in a hurry, do nothing; nor where nothing goes by the name typed and what comes
 * nearest would do something at once. A command that cannot be done now can be moved to
 * like any other, since why it cannot is what there is to read there; Enter on
 * it does nothing.
 */

import { el, svg } from './parts.js';
import { openModal } from './modal.js';
import { isHeld, pointerMoved } from './keyboard.js';
import { dialogInfo } from './dialoginfo.js';
import { blockIcon } from './icons.js';
import { ready, findCommands, listCommands, actsAtOnce, keysAs, onMac } from './commands.js';

/** The magnifying glass of the button that opens it. */
export function glass() {
	const g = svg('svg', {
		viewBox: '0 0 16 16', width: 15, height: 15, fill: 'none', stroke: 'currentColor',
		'stroke-width': 1.5, 'stroke-linecap': 'round', 'aria-hidden': 'true',
	});
	g.append(svg('circle', { cx: 7, cy: 7, r: 4.6 }), svg('path', { d: 'M10.5 10.5 14 14' }));
	return g;
}

/** A name with what was typed marked in it. */
function marked(text, ranges) {
	const out = [];
	let at = 0;
	for (const [from, to] of ranges) {
		if (from > at) out.push(text.slice(at, from));
		out.push(el('mark', {}, text.slice(from, to)));
		at = to;
	}
	if (at < text.length) out.push(text.slice(at));
	return out;
}

/** How far Page Up and Page Down move the mark. */
const PAGE = 8;

/**
 * @param {object} opts
 * @param {() => import('./commands.js').Command[]} opts.commands  what can be done,
 *   as things stand when it is asked
 * @param {string[]} [opts.used]  what was used last, the latest first, by its id
 * @param {Promise<import('./commands.js').Command[]>|null} [opts.later]  more of
 *   them, when they have been read: the sections of the Help
 * @param {(query: string) => import('./commands.js').Command} [opts.last]  what
 *   stands after every answer, for a query no name has; and before what has only
 *   a part of it, so that Enter does nothing that was not asked for
 * @param {(command: import('./commands.js').Command) => void} [opts.onRun] told
 *   of the one chosen, before it is done
 * @returns {{close: Function, dialog: HTMLDialogElement, again: Function}}  `again`
 *   for when something else can be done than when the box was opened
 */
export function openCommandBox({ commands, used = [], later = null, last = null, onRun = null }) {
	const mac = onMac();
	let entries = ready(commands());
	/** What `later` brought. */
	let read = [];
	/** The rows on show, in order, and which of them is marked: -1 is none. */
	let rows = [];
	let at = -1;

	const box = el('input', {
		type: 'text', className: 'cmd-box', role: 'combobox', spellcheck: false, autocomplete: 'off',
		placeholder: 'What to do, or where to go',
		'aria-label': 'A command, a setting, a block, an example or a section of the Help',
		'aria-autocomplete': 'list', 'aria-controls': 'cmd-list', 'aria-expanded': 'true',
	});
	const list = el('div', { className: 'cmd-list', id: 'cmd-list', role: 'listbox', 'aria-label': 'Commands' });
	const said = el('span', { className: 'cmd-said', role: 'status' });

	const modal = openModal({
		info: dialogInfo('command-box'),
		title: 'Commands',
		className: 'commandbox',
		build(body) {
			body.append(box, list, el('div', { className: 'cmd-foot' }, said,
				el('span', { className: 'cmd-how', 'aria-hidden': 'true' }, '↑ ↓ to choose, Enter to do it, Esc to close')));
		},
	});

	const run = (command) => {
		if (!command || command.why) return;
		modal.close();
		onRun?.(command);
		command.run();
	};

	/** Marks row `n`, and brings it into view. */
	const mark = (n, { scroll = true } = {}) => {
		rows[at]?.node.setAttribute('aria-selected', 'false');
		at = n;
		const row = rows[at];
		if (!row) { box.removeAttribute('aria-activedescendant'); return; }
		row.node.setAttribute('aria-selected', 'true');
		box.setAttribute('aria-activedescendant', row.node.id);
		if (!scroll) return;
		// The heading over the first row is part of the list's top.
		if (at === 0) list.scrollTop = 0;
		else row.node.scrollIntoView({ block: 'nearest' });
	};

	const rowOf = ({ command, ranges }, n, flat) => {
		const state = command.on === undefined ? '' : command.on ? 'on' : 'off';
		const says = command.why || command.what || '';
		const node = el('div', {
			className: `cmd-row${command.why ? ' is-off' : ''}`, id: `cmd-${n}`, role: 'option',
			'aria-selected': 'false', 'aria-disabled': command.why ? 'true' : null,
		},
		command.kind ? el('span', { className: 'cmd-icon', 'aria-hidden': 'true' }, blockIcon(command.kind)) : null,
		el('span', { className: 'cmd-label' }, ...marked(command.label, ranges)),
		// Beside the name and not in it: run together with it, the two are read
		// out as one word.
		state ? el('span', { className: `cmd-state${command.on ? ' is-on' : ''}` }, state) : null,
		says ? el('span', { className: 'cmd-what' }, says) : null,
		flat ? el('span', { className: 'cmd-group' }, command.group) : null,
		command.keys ? el('kbd', { className: 'cmd-keys' }, keysAs(command.keys, mac)) : null);
		// The keyboard stays in the line, whatever is pressed in the list.
		node.addEventListener('pointerdown', (ev) => ev.preventDefault());
		node.addEventListener('click', () => { mark(n, { scroll: false }); run(command); });
		node.addEventListener('pointermove', () => { if (at !== n && pointerMoved()) mark(n, { scroll: false }); });
		return node;
	};

	const draw = () => {
		const query = box.value;
		const typing = query.trim() !== '';
		const { rows: hits, total, near, part } = findCommands(entries, query);
		const shown = hits.length;
		const groups = typing ? [{ heading: '', rows: hits }] : listCommands(entries, used);
		if (typing && last) hits.splice(part ? 0 : shown, 0, { command: last(query.trim()), ranges: [] });
		rows = [];
		list.replaceChildren();
		groups.forEach(({ heading, rows: some }, k) => {
			const host = heading
				? el('div', { role: 'group', 'aria-labelledby': `cmd-head-${k}` },
					el('div', { className: 'cmd-heading', id: `cmd-head-${k}`, role: 'presentation' }, heading))
				: list;
			for (const row of some) {
				const node = rowOf(row, rows.length, typing);
				rows.push({ node, command: row.command });
				host.append(node);
			}
			if (host !== list) list.append(host);
		});
		list.scrollTop = 0;
		mark(typing && !(near && rows.length && actsAtOnce(rows[0].command)) ? 0 : -1);
		said.textContent = !typing ? ''
			: total === 0 ? 'Nothing goes by that name.'
				: near ? 'Nothing goes by that name. These come nearest.'
					: `${total.toLocaleString()} found${total > shown ? `, the best ${shown} listed` : ''}`;
	};

	box.addEventListener('input', draw);
	box.addEventListener('keydown', (ev) => {
		// A letter being put together by an input method is not a key of ours.
		if (ev.isComposing) return;
		const step = { ArrowDown: 1, ArrowUp: -1, PageDown: PAGE, PageUp: -PAGE }[ev.key];
		if (step !== undefined) {
			ev.preventDefault();
			if (!rows.length) return;
			// Round the ends a row at a time, and to them a page at a time; from
			// no row, to the first or the last.
			mark(at < 0 ? (step > 0 ? 0 : rows.length - 1)
				: Math.abs(step) === 1 ? (at + step + rows.length) % rows.length
					: Math.max(0, Math.min(rows.length - 1, at + step)));
		} else if (ev.key === 'Enter') {
			ev.preventDefault();
			ev.stopPropagation();
			run(rows[at]?.command);
		} else if ((mac ? ev.metaKey : ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
			// The key that opened it closes it again.
			ev.preventDefault();
			ev.stopPropagation();
			modal.close();
		}
	});

	draw();
	box.focus();
	// More of them, once read: listed at once where something has been typed
	// that they may answer, with the mark left on the row it is on.
	later?.then(function come(more) {
		if (!modal.dialog.isConnected || !more.length) return;
		if (isHeld()) {
			setTimeout(come, 100, more);
			return;
		}
		read = more;
		entries = ready([...commands(), ...read]);
		if (!box.value.trim()) return;
		const was = rows[at]?.command.id;
		const moved = at > 0;
		draw();
		const now = moved ? rows.findIndex((r) => r.command.id === was) : -1;
		if (now > 0) mark(now);
	}, () => { /* the Help cannot be read: its sections are not offered */ });

	/** The rows as things stand now, with the mark on the one it was on and the list where it was. */
	const again = () => {
		if (!modal.dialog.isConnected) return;
		if (isHeld()) {
			setTimeout(again, 100);
			return;
		}
		const was = rows[at]?.command.id;
		const from = list.scrollTop;
		entries = ready([...commands(), ...read]);
		draw();
		const now = was === undefined ? -1 : rows.findIndex((r) => r.command.id === was);
		if (now >= 0) mark(now, { scroll: false });
		list.scrollTop = from;
	};

	return { ...modal, again };
}

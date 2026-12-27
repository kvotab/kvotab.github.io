/**
 * The start window: a new model, a file, what this browser has of earlier
 * work, and every example with a picture of it and what it is about.
 *
 * What an example says and shows is read off the example itself -- its
 * description, its diagram (./modelpicture.js) and what is in it
 * (../domain/shows.js) -- so the window has nothing of its own to keep in step
 * with them. They are read when it is first opened and held while the page is.
 */

import { el, svg } from './parts.js';
import { openModal, refreshModal } from './modal.js';
import { dialogInfo } from './dialoginfo.js';
import { modelPicture } from './modelpicture.js';
import { SHOWS, whatItShows } from '../domain/shows.js';

/** The examples read so far, by file: `{ model, shows }`, or null for one that did not come. */
const read = new Map();

const GLYPHS = {
	new: ['M3.5 1.5h5.5l3.5 3.5v9.5h-9z', 'M9 1.5v3.5h3.5', 'M8 7.5v4', 'M6 9.5h4'],
	open: ['M1.5 13V3.5h4.5l1.5 2h6V7', 'M1.5 13l2-6h11.5l-2 6z'],
	steps: ['M2 4l1.2 1.2L5.4 3', 'M2 11.2l1.2 1.2 2.2-2.2', 'M8 4h6', 'M8 11.5h6'],
};

function glyph(name) {
	const g = svg('svg', {
		viewBox: '0 0 16 16', width: 20, height: 20, fill: 'none', stroke: 'currentColor',
		'stroke-width': 1.25, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
	});
	for (const d of GLYPHS[name]) g.append(svg('path', { d }));
	return g;
}

/** The first of what an example says of itself: to the end of a sentence, once there is enough of it. */
export function opening(description, least = 90) {
	const text = String(description ?? '').replace(/`/g, '').replace(/\s+/g, ' ').trim();
	for (const m of text.matchAll(/[.!?](?= [A-ZÅÄÖ"“]|$)/g)) {
		if (m.index + 1 >= least) return text.slice(0, m.index + 1);
	}
	return text;
}

/**
 * @param {object} o
 * @param {Array<{file: string, title: string, group?: string}>} o.examples
 * @param {(file: string) => Promise<object>} o.load  an example's model
 * @param {() => Array<{id: string, name: string, title: string, when: string}>} o.recent
 *   the files opened and saved lately
 * @param {() => Array<{value: string, title: string, when: string}>} o.kept
 *   the models this browser has put aside
 * @param {object} o.does  what each part does, all but the last three after the window is gone:
 *   `new`, `open`, `steps`, `example(file)`, `file(id)`, `keep(value)`,
 *   `dropFile(id)`, `clearFiles()`, `dropKept(value)`
 */
export function openStart({ examples, load, recent, kept, does }) {
	/** The one thing the examples are narrowed to, by its id in SHOWS; null for all of them. */
	let only = null;

	const modal = openModal({
		info: dialogInfo('start'),
		title: 'Start',
		className: 'start',
		build(body) {
			body.append(acts(), again(), gallery());
		},
	});

	/** What a press does once the window is gone. */
	function leave(fn, ...given) {
		return () => { modal.close(); fn(...given); };
	}

	function acts() {
		const act = (icon, name, what, fn) => {
			const b = el('button', { type: 'button', className: 'start-act' },
				glyph(icon), el('b', {}, name), el('span', {}, what));
			b.addEventListener('click', leave(fn));
			return b;
		};
		return el('div', { className: 'start-acts' },
			act('new', 'New model', 'An empty diagram, and a run of a thousand years.', does.new),
			act('open', 'Open a file…', 'A model, an archive with its run, or a project to import.', does.open),
			act('steps', 'Your first model', 'A new model, with what to do next said step by step.', does.steps));
	}

	/** One line of a list of earlier work, and the × that takes it off the list. */
	function row({ name, title, when }, go, drop, dropWords) {
		const b = el('button', { type: 'button', className: 'start-row' },
			el('b', {}, name), title && title !== name ? el('span', { className: 'start-row-title' }, title) : null,
			el('span', { className: 'start-when' }, when));
		b.addEventListener('click', leave(go));
		const off = el('button', { type: 'button', className: 'ghost start-drop', 'aria-label': `${dropWords}: ${name}` }, '×');
		off.addEventListener('click', async () => { await drop(); refreshModal(); });
		return el('li', {}, b, off);
	}

	function again() {
		const files = recent();
		const models = kept();
		const some = [];
		if (files.length) {
			const clear = el('button', { type: 'button', className: 'ghost start-clear' }, 'Clear the list');
			clear.addEventListener('click', async () => { await does.clearFiles(); refreshModal(); });
			some.push(el('section', { className: 'start-list' },
				el('div', { className: 'start-head' }, el('h3', {}, 'Files opened lately'), clear),
				el('ul', {}, ...files.map((f) => row(f, () => does.file(f.id), () => does.dropFile(f.id), 'Take off the list')))));
		}
		if (models.length) {
			some.push(el('section', { className: 'start-list' },
				el('div', { className: 'start-head' }, el('h3', {}, 'Put aside in this browser')),
				el('ul', {}, ...models.map((m) => row({ name: m.title, when: m.when }, () => does.keep(m.value), () => does.dropKept(m.value), 'Delete')))));
		}
		return el('div', { className: 'start-again', hidden: !some.length }, ...some);
	}

	function gallery() {
		const all = examples.every((e) => read.has(e.file));
		const found = (id) => examples.filter((e) => read.get(e.file)?.shows.includes(id));
		const chips = el('div', { className: 'start-chips', role: 'group', 'aria-label': 'Examples that have' });
		for (const { id, label } of all ? SHOWS : []) {
			const n = found(id).length;
			if (!n) continue;
			const chip = el('button', { type: 'button', className: `search-chip${only === id ? ' is-on' : ''}`, 'aria-pressed': only === id ? 'true' : 'false' }, label);
			chip.addEventListener('click', () => { only = only === id ? null : id; refreshModal(); });
			chips.append(chip);
		}
		const host = el('section', { className: 'start-examples' },
			el('div', { className: 'start-head' }, el('h3', {}, 'Examples'), chips));
		const groups = new Map();
		for (const e of examples) {
			if (only && !read.get(e.file)?.shows.includes(only)) continue;
			const name = e.group ?? '';
			if (!groups.has(name)) groups.set(name, []);
			groups.get(name).push(card(e));
		}
		for (const [name, cards] of groups) {
			if (name) host.append(el('h4', {}, name));
			host.append(el('div', { className: 'start-grid' }, ...cards));
		}
		return host;
	}

	function card({ file, title }) {
		const got = read.get(file);
		const picture = got ? modelPicture(got.model) : null;
		const b = el('button', { type: 'button', className: 'start-card', 'data-example': file },
			el('span', { className: 'start-pic' }, picture),
			el('b', {}, title),
			el('span', { className: 'start-says' }, got ? opening(got.model.description) : ''));
		b.addEventListener('click', leave(does.example, file));
		return b;
	}

	// Those not read yet, all asked for at once and drawn together: the
	// window is up with their names before they are here.
	const wanted = examples.filter((e) => !read.get(e.file));
	if (wanted.length) {
		Promise.all(wanted.map(({ file }) => load(file).then(
			(model) => { read.set(file, { model, shows: whatItShows(model) }); },
			() => { read.set(file, null); }, // its name is there, and opening it says why it did not come
		))).then(() => { if (modal.dialog.isConnected) refreshModal(); });
	}
	return modal;
}

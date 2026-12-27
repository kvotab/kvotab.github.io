/**
 * What the page asks before it goes on, in windows of its own: an answer that
 * cannot be used is told of over what was typed, a box that has to be filled in
 * holds the button back, Enter answers, and closing a question any other way
 * than by its button is a no. And what the diagram does with the answers. In a
 * browser: resources/tests/site/test-chrome-kompartment-asking.py.
 */

import { askFor, askName, askYes } from '../src/ui/ask.js';
import { GraphEditor } from '../src/ui/graph.js';
import { openModal, refreshModal } from '../src/ui/modal.js';

const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };

/** As much of an element as a window is made of, or a picture's place on the page. */
export class Part {
	constructor(tag) {
		Object.assign(this, { tagName: tag.toUpperCase(), nodeType: 1, kids: [], on: {}, attrs: {}, dataset: {}, className: '', value: '', hidden: false, disabled: false });
		this.style = { setProperty() {} };
		this.classList = { add: (...names) => { this.className = [this.className, ...names].filter(Boolean).join(' '); } };
	}

	append(...kids) { this.kids.push(...kids); }

	replaceChildren(...kids) { this.kids = kids; }

	addEventListener(type, fn) { (this.on[type] ??= []).push(fn); }

	fire(type, ev = {}) {
		const event = { type, target: this, stopped: false, prevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; }, ...ev };
		for (const fn of this.on[type] ?? []) fn(event);
		return event;
	}

	get textContent() { return this.kids.map((k) => k.textContent).join(''); }

	set textContent(text) { this.kids = [{ nodeType: 3, textContent: String(text) }]; }

	setAttribute(k, v) { this.attrs[k] = v; }

	removeAttribute(k) { delete this.attrs[k]; }

	getAttribute(k) { return this.attrs[k] ?? null; }

	querySelector() { return null; }

	querySelectorAll() { return []; }

	getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }

	contains() { return false; }

	closest() { return null; }

	checkVisibility() { return !this.hidden; }

	focus() { document.activeElement = this; }

	select() { this.selected = true; }

	showModal() { this.open = true; }

	close() { this.open = false; this.fire('close'); }

	remove() {}

	/** Everything in it of a class. */
	all(name) { return this.kids.flatMap((k) => [...((k.className ?? '').split(' ').includes(name) ? [k] : []), ...(k.all?.(name) ?? [])]); }
}

/**
 * Runs something with a page made of them, and gives it the windows opened.
 * Nothing in it may wait: the other tests run at the same time.
 *
 * @param {(windows: Part[]) => void} run
 * @param {{make?: (tag: string) => Part, more?: object}} [opts]  `more` of what a page has
 */
export function onPage(run, { make = (t) => new Part(t), more = {} } = {}) {
	const body = new Part('body');
	const page = {
		document: {
			body, activeElement: body, createElement: make, createElementNS: (_, t) => make(t),
			createTextNode: (t) => ({ nodeType: 3, textContent: t }), addEventListener() {},
		},
		window: { addEventListener() {}, innerWidth: 1280, innerHeight: 800 },
		Element: Part, HTMLElement: Part, requestAnimationFrame: () => 0, ...more,
	};
	const kept = Object.keys(page).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
	for (const [k, value] of Object.entries(page)) Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
	try {
		run(body.kids);
	} finally {
		for (const [k, was] of kept) {
			if (was) Object.defineProperty(globalThis, k, was);
			else delete globalThis[k];
		}
	}
}

const shown = (dialog, name) => dialog.all(name).filter((p) => !p.hidden).map((p) => p.textContent).join('|');
const type = (box, text) => { box.value = text; box.fire('input'); };

export const TESTS = [
	['a question: what cannot be used is told of over what was typed, and the window stays', () => onPage((windows) => {
		const given = [];
		askName({ title: 'Rename Near', value: 'Near', ok: 'Rename', hint: (n) => (n === 'Far' ? 'There is one.' : '') }, (name) => {
			if (name === 'Lake') throw new Error('Lake is taken');
			given.push(name);
		});
		const [d] = windows;
		const [box] = d.all('ask-box');
		const [go] = d.all('primary');
		// Selected, with the keyboard in it: typing is a new name.
		assert(box.value === 'Near' && box.selected && document.activeElement === box, 'the name is not there to be typed over');
		type(box, ' Lake ');
		document.activeElement = go;
		go.fire('click');
		assert(d.open && box.value === ' Lake ' && shown(d, 'ask-why') === 'Lake is taken' && document.activeElement === box,
			`${d.open}, ${box.value}, ${shown(d, 'ask-why')}`);
		// It is about that name: gone with the next letter. A word about the new one is not a refusal.
		type(box, ' Far ');
		assert(shown(d, 'ask-why') === '' && shown(d, 'ask-hint') === 'There is one.' && !go.disabled, shown(d, 'ask-hint'));
		go.fire('click');
		assert(!d.open && given.join() === 'Far', given.join());
	})],

	['a question: nothing typed is no answer, but where it may be left empty', () => onPage((windows) => {
		let given = null;
		const fields = [{ key: 'name', label: 'Name' }, { key: 'comment', label: 'Comment', optional: true }];
		askFor({ title: 'One', fields, ok: 'Save' }, (typed) => { given = typed; });
		const [d] = windows;
		const [name, comment] = d.all('ask-box');
		const [go] = d.all('primary');
		for (const text of ['', '   ']) {
			type(name, text);
			assert(go.disabled, `"${text}" can be saved`);
			// Enter as little as the button, and it goes no further than here.
			const ev = comment.fire('keydown', { key: 'Enter' });
			assert(d.open && given === null && ev.stopped && ev.prevented, 'Enter saved nothing');
		}
		type(name, 'x');
		assert(!go.disabled);
		comment.fire('keydown', { key: 'Enter' });
		assert(!d.open && JSON.stringify(given) === '{"name":"x","comment":""}', JSON.stringify(given));
	})],

	['a question: Enter answers, and in a box of several lines it is one more of them', () => onPage((windows) => {
		const given = [];
		const ask = (lines) => {
			askFor({ title: 'Label', fields: [{ key: 'text', label: 'Label', value: 'a', lines, optional: true }], ok: 'Set' }, ({ text }) => given.push(text));
			return windows.at(-1);
		};
		const one = ask(undefined);
		// The Enter that takes a word an input method offers is not an answer.
		one.all('ask-box')[0].fire('keydown', { key: 'Enter', isComposing: true });
		assert(one.open, 'the Enter of an input method answered');
		one.all('ask-box')[0].fire('keydown', { key: 'Enter' });
		assert(!one.open);
		const several = ask(5);
		const [box] = several.all('ask-box');
		assert(box.tagName === 'TEXTAREA');
		const plain = box.fire('keydown', { key: 'Enter' });
		assert(several.open && !plain.prevented, 'Enter is no new line');
		// Kept from the page, where the same keys run the model.
		const withCtrl = box.fire('keydown', { key: 'Enter', ctrlKey: true });
		assert(!several.open && withCtrl.stopped && withCtrl.prevented);
		const again = ask(5);
		again.all('ask-box')[0].fire('keydown', { key: 'Enter', metaKey: true });
		assert(!again.open && given.length === 3);
	})],

	['a question asked from a window: what is done with the answer is seen in the window', () => onPage((windows) => {
		let approved = 'nobody';
		const settings = openModal({ title: 'Lake', build: (body) => { body.textContent = `Approved by ${approved}`; } });
		askName({ title: 'Approve', ok: 'Approve' }, (name) => {
			approved = name;
			// As every edit of the model does, while the question is in front.
			refreshModal();
		});
		const [under, d] = windows;
		type(d.all('ask-box')[0], 'A. Reader');
		d.all('primary')[0].fire('click');
		assert(under.all('modal-body')[0].textContent === 'Approved by A. Reader', under.all('modal-body')[0].textContent);
		settings.close();
	})],

	['a question of yes or no is a no unless its button is pressed', async () => {
		const answers = [];
		onPage((windows) => {
			for (let k = 0; k < 3; k++) answers.push(askYes({ title: 'Delete it?', says: ['One.', 'Two.'], ok: 'Delete' }));
			const [go, cancel, close] = windows;
			assert(shown(go, 'ask-says') === 'One.|Two.' && document.activeElement === close.all('primary')[0]);
			close.all('modal-close')[0].fire('click');
			cancel.all('ghost')[0].fire('click');
			go.all('primary')[0].fire('click');
		});
		assert(JSON.stringify(await Promise.all(answers)) === '[true,false,false]');
	}],

	['the diagram asks before it deletes what is not on the screen, and only then', async () => {
		const editor = (yes) => {
			const asked = [];
			const model = {
				name: 'M', systems: ['Near', 'Empty'], groups: [{ name: 'Wells' }, { name: 'None' }],
				compartments: [{ name: 'Lake' }, { name: 'Rock', system: 'Near' }, { name: 'Clay', system: 'Near' }, { name: 'A', group: 'Wells' }],
			};
			const g = Object.assign(Object.create(GraphEditor.prototype), {
				project: model, picked: new Set(), pickedShapes: new Set(), said: [],
				hooks: { onAskYes: async (q) => { asked.push(q); return yes; }, onStatus: (text) => g.said.push(text) },
				_select() {}, _changed() { this.changes = (this.changes ?? 0) + 1; },
			});
			return { g, asked, blocks: () => model.compartments.map((c) => c.name).join() };
		};
		for (const yes of [true, false]) {
			// Blocks on their own go without a word.
			let { g, asked, blocks } = editor(yes);
			g.picked = new Set(['Lake']);
			g.deleteSelected();
			assert(!asked.length && blocks() === 'Rock,Clay,A', `${asked.length} asked, ${blocks()}`);
			// A sub-system asks, with how many go with it.
			({ g, asked, blocks } = editor(yes));
			g.picked = new Set(['Near']);
			g.deleteSelected();
			assert(blocks() === 'Lake,Rock,Clay,A', 'gone before the answer');
			await null; await null;
			assert(asked.length === 1 && /^Delete .*Near\?$/.test(asked[0].title) && /^The 2 blocks inside go too\./.test(asked[0].says), JSON.stringify(asked));
			assert(blocks() === (yes ? 'Lake,A' : 'Lake,Rock,Clay,A') && (g.changes ?? 0) === Number(yes), `${yes}: ${blocks()}, ${g.changes}`);
			// And an empty one says that there is nothing in it.
			({ g, asked } = editor(yes));
			g.picked = new Set(['Empty']);
			g.deleteSelected();
			assert(asked.length === 1 && /^There is nothing inside\./.test(asked[0].says), JSON.stringify(asked));
			// A group with something in it asks; an empty one is just taken away.
			({ g, asked, blocks } = editor(yes));
			g._deleteGroup('group:Wells');
			await null; await null;
			assert(asked.length === 1 && /^The block in it goes too\./.test(asked[0].says) && blocks() === (yes ? 'Lake,Rock,Clay' : 'Lake,Rock,Clay,A'), `${yes}: ${blocks()}`);
			({ g, asked } = editor(yes));
			g._deleteGroup('group:None');
			assert(!asked.length && g.project.groups.map((x) => x.name).join() === 'Wells', JSON.stringify(g.project.groups));
		}
	}],

	['a name the diagram cannot use is refused where it was typed, and nothing is made of it', () => {
		const model = () => ({
			name: 'M', systems: ['Near', 'Far'], groups: [{ name: 'Wells' }],
			compartments: [{ name: 'Lake' }, { name: 'Soil' }, { name: 'Rock', system: 'Near' }],
		});
		/** What is done with a name: the reason it is refused, or what the model has then. */
		const named = (ask, name) => {
			const project = model();
			let question = null;
			let take = null;
			const g = Object.assign(Object.create(GraphEditor.prototype), {
				project, picked: new Set(), pickedShapes: new Set(), system: '',
				hooks: { onAskName: (q, fn) => { question = q; take = fn; } },
				_select() {}, _pick() {}, _changed() {},
			});
			ask(g);
			const was = JSON.stringify(project);
			try {
				take(name);
			} catch (e) {
				assert(JSON.stringify(project) === was, `${name} was refused and changed the model all the same`);
				return { question, why: e.message };
			}
			return { question, project };
		};
		const rename = (g) => g._renameSystem('Near');
		const group = (g) => g._groupSelection(['Lake', 'Soil']);
		const regroup = (g) => g._renameGroup('group:Wells');
		const into = (g) => g._moveIntoNewSystem(['Lake', 'Soil']);
		for (const [ask, bad, good, has] of [
			[rename, ['Lake', 'Far', '2x', 'a b'], 'Close', (p) => p.systems.includes('Close') && p.compartments[2].system === 'Close'],
			[group, ['Wells', ''], 'Pair', (p) => p.groups.some((x) => x.name === 'Pair') && p.compartments[0].group === 'Pair'],
			[regroup, [''], 'Bores', (p) => p.groups[0].name === 'Bores'],
			[into, ['2x', 'a.b'], 'Basin', (p) => p.compartments[0].system === 'Basin' && p.compartments[1].system === 'Basin'],
		]) {
			for (const name of bad) assert(named(ask, name).why, `"${name}" was taken`);
			const { question, project, why } = named(ask, good);
			assert(!why && has(project), `${good}: ${why ?? JSON.stringify(project)}`);
			assert(question.title && question.ok && question.value, JSON.stringify(question));
		}
		// The name it has already is no change, and no fault.
		assert(JSON.stringify(named(rename, 'Near').project) === JSON.stringify(model()));
		// One there is already is moved into, which is said before it is done.
		const { question } = named(into, 'Far');
		assert(/ Far /.test(question.hint('Far')) && question.hint('Basin') === '', question.hint('Far'));
		assert(named(into, 'Far').project.compartments[0].system === 'Far');
	}],
];

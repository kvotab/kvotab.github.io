/**
 * A press on something drawn again under it: the control that is clicked in
 * its place is the one that says the same and stands where it stood, and none
 * is where that cannot be told. That the presses land, with a real pointer, is
 * resources/tests/site/test-chrome-kompartment-presses.py.
 *
 * And a Tab to something drawn again before it got there, in the ways the
 * browsers have of it; with real keys it is test-chrome-kompartment-tabs.py.
 */

import { ownId } from '../src/ui/parts.js';
import { landTabs, nextStop, nowAt, placeOf, saysOf } from '../src/ui/presses.js';

const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };

/** A control as far as `presses.js` looks at one. */
const control = (tagName, text, attrs = {}) => ({
	tagName, id: attrs.id ?? '', type: attrs.type ?? '', textContent: text,
	getAttribute: (k) => attrs[k] ?? null,
});
/** A window holding some, in order. */
const holding = (...all) => ({ all, querySelectorAll() { return this.all; } });

/**
 * A page of one form, which is drawn again at every change of a field, and a
 * browser's Tab over it: the field left tells of its change while nothing has
 * the keyboard, and what was next gets it only if it is still there.
 *
 * @param {Array<() => object>} parts  the form's controls, made anew each time
 * @param {object} [o]
 * @param {string} [o.vendor]
 * @param {boolean} [o.fields]    Tab goes from field to field only, as Safari's does
 * @param {boolean} [o.keeps]     the field left has the keyboard while it tells, as in Firefox, and is given it back
 * @param {boolean} [o.takes]     the field takes the key for itself
 * @param {boolean} [o.inWindow]  the form is in a window
 */
function page(parts, { vendor = 'Google Inc.', fields = false, keeps = false, takes = false, inWindow = false } = {}) {
	const heard = {};
	const later = [];
	const on = (type, fn) => { (heard[type] ??= []).push(fn); };
	const doc = {
		body: { isConnected: true, querySelectorAll: () => doc.all },
		all: [],
		activeElement: null,
		defaultView: { navigator: { vendor }, addEventListener: on },
		addEventListener: on,
	};
	const contents = { focus() { doc.activeElement = contents; } };
	const dialog = { isConnected: true, querySelectorAll: () => doc.all, querySelector: (what) => (what === '.modal-body' ? contents : null) };
	doc.body.querySelector = dialog.querySelector;
	const tell = (type, ev) => { for (const fn of heard[type] ?? []) fn(ev); };
	const draw = () => {
		for (const n of doc.all) n.isConnected = false;
		doc.all = parts.map((make) => {
			const n = make();
			return Object.assign(n, {
				isConnected: true, tabIndex: n.tabIndex ?? 0, marked: false,
				hasAttribute: () => true, closest: () => (inWindow ? dialog : null), checkVisibility: () => !n.hidden,
				focus() { doc.activeElement = n; tell('focusin', { target: n }); }, select() { n.marked = true; },
			});
		});
	};
	draw();
	const real = globalThis.setTimeout;
	const tab = (o = {}) => {
		const from = doc.activeElement;
		const ev = { key: 'Tab', defaultPrevented: false, ...o };
		globalThis.setTimeout = (fn) => { later.push(fn); };
		try {
			tell('keydown', ev);
			if (takes) { ev.defaultPrevented = true; draw(); doc.all[0].focus(); } else {
				const stops = doc.all.filter((n) => !n.hidden && !n.disabled && n.tabIndex >= 0 && (!(fields && !ev.altKey) || n.tagName === 'INPUT'));
				const to = stops[stops.indexOf(from) + (ev.shiftKey ? -1 : 1)];
				const at = doc.all.indexOf(from);
				if (o.typed) {
					doc.activeElement = keeps ? from : doc.body;
					draw();
					if (keeps) doc.all[at].focus();
				}
				if (to?.isConnected) to.focus();
			}
		} finally { globalThis.setTimeout = real; }
		for (const fn of later.splice(0)) fn();
		tell('keyup', ev);
		return doc.all.indexOf(doc.activeElement);
	};
	return { doc, tab, contents, at: (k) => { doc.all[k].focus(); } };
}
/** A field, with the id its label is tied to it by (`tieLabels`): another each time it is drawn. */
let drawn = 0;
const field = (label, more = {}) => () => Object.assign(control('INPUT', '', { type: 'text', id: `field-${drawn += 1}`, 'aria-label': label }), more);
const button = (text, more = {}) => () => Object.assign(control('BUTTON', text), more);
const FORM = [field('Name'), button('±'), field('Unit'), field('Value'), field('Value'), button('×', { disabled: true }), field('Rate')];

export const TESTS = [
	['presses: a Tab out of a field that was typed in goes where it goes out of one that was not', () => {
		for (const o of [{}, { keeps: true }, { vendor: 'Apple Computer, Inc.', fields: true }]) {
			for (const shiftKey of [false, true]) {
				for (const from of [0, 2, 3, 4, 6]) {
					const went = [false, true].map((typed) => {
						const p = page(FORM, o);
						landTabs(p.doc);
						p.at(from);
						const at = p.tab({ typed, shiftKey });
						return { at, marked: typed ? p.doc.all[at]?.marked : null };
					});
					const none = from === (shiftKey ? 0 : 6);
					const what = `${JSON.stringify(o)}, ${shiftKey ? 'back' : 'on'} from ${from}`;
					if (none) continue;
					assert(went[0].at === went[1].at, `${what}: ${went[1].at}, and ${went[0].at} with nothing typed`);
					// Marked, as a browser marks what is in a field it goes to by Tab.
					assert(went[1].marked === !['±', '×'].includes(FORM[went[1].at]().textContent), `${what}: marked ${went[1].marked}`);
				}
			}
		}
		// Without it the keyboard is nowhere, which is what this is for.
		const bare = page(FORM);
		bare.at(0);
		assert(bare.tab({ typed: true }) === -1, 'the page stands in for no browser');
	}],

	['presses: a Tab with nothing to go to in its window leaves the keyboard in the window, and only there', () => {
		for (const o of [{}, { keeps: true }, { vendor: 'Apple Computer, Inc.', fields: true }]) {
			for (const [from, shiftKey] of [[6, false], [0, true]]) {
				for (const inWindow of [true, false]) {
					const p = page(FORM, { ...o, inWindow });
					landTabs(p.doc);
					p.at(from);
					p.tab({ typed: true, shiftKey });
					assert((p.doc.activeElement === p.contents) === inWindow, `${JSON.stringify({ ...o, inWindow })}, from ${from}`);
					// Not where nothing was drawn again: the browser goes on to what comes after the window.
					const q = page(FORM, { ...o, inWindow });
					landTabs(q.doc);
					q.at(from);
					q.tab({ shiftKey });
					assert(q.doc.activeElement !== q.contents, `${JSON.stringify({ ...o, inWindow })}, from ${from}, with nothing typed`);
				}
			}
		}
	}],

	['presses: Safari’s Tab passes the buttons until it is seen to stop at one, and with Option the other way about', () => {
		const apple = (o) => { const p = page(FORM, { vendor: 'Apple Computer, Inc.', ...o }); landTabs(p.doc); return p; };
		const by = apple({ fields: true });
		by.at(0);
		assert(by.tab({ typed: true }) === 2, 'it stops at the button');
		by.at(0);
		assert(by.tab({ typed: true, altKey: true }) === 1, 'with Option it does not stop at the button');
		by.at(0);
		assert(by.tab({ typed: true }) === 2, 'and having once done it with Option it does without');
		// A Mac set to go to every control: seen the first time Tab does.
		const every = apple({ fields: false });
		every.at(0);
		assert(every.tab() === 1);
		every.at(0);
		assert(every.tab({ typed: true }) === 1, 'it goes on passing the button');
	}],

	['presses: a Tab that a field keeps, and one to what is still there, are left alone', () => {
		const p = page(FORM, { takes: true });
		landTabs(p.doc);
		p.at(0);
		assert(p.tab({ typed: true }) === 0, 'a Tab the field took for itself went on all the same');
		const q = page(FORM);
		landTabs(q.doc);
		q.at(2);
		assert(q.tab() === 3 && !q.doc.all[3].marked, 'the browser’s own Tab was done again');
		// No other key is one, and neither is Tab with Ctrl, which changes tabs.
		q.at(2);
		assert(q.tab({ typed: true, ctrlKey: true }) !== 3);
	}],

	['presses: the next stop is one that can be stopped at', () => {
		const all = [field('A'), field('Hidden', { hidden: true }), button('Off', { disabled: true }), field('Out', { tabIndex: -1 }), button('On'), field('B')];
		const { doc } = page(all);
		const [a, , , , on, b] = doc.all;
		assert(nextStop(doc.all, a, 1) === on, 'what is hidden, off or left out was a stop');
		assert(nextStop(doc.all, a, 1, true) === b && nextStop(doc.all, b, -1) === on && nextStop(doc.all, b, -1, true) === a);
		assert(nextStop(doc.all, b, 1) === null && nextStop(doc.all, a, -1) === null && nextStop(doc.all, control('INPUT', ''), 1) === null);
	}],

	['presses: a row the change added, or took away, leaves the keyboard with the control after the field', () => {
		let rows = 2;
		const list = () => [...Array.from({ length: rows }, () => [field('Point'), button('×')]).flat(), button('Add')];
		const p = page(list());
		landTabs(p.doc);
		// The last row is typed in, and an empty one comes after it.
		const were = p.doc.all;
		const at = placeOf(were[3], p.doc.body, were);
		assert(at.at === 1 && at.of === 2);
		p.at(2);
		rows = 3;
		const more = page(list());
		const now = nowAt({ ...placeOf(were[2], p.doc.body, were), root: more.doc.body });
		assert(now === null, 'one of three is taken for one of two');
		assert(nowAt({ ...placeOf(were[4], p.doc.body, were), root: more.doc.body }) === more.doc.all[6], 'Add is not found');
	}],

	['presses: an id somebody gave a control is what it says of itself, and one made to tie a label to it is not', () => {
		const ids = ['search-name', 'field-12', 'field-12b', 'my-field-3', ''].map((id) => ownId({ id }));
		assert(JSON.stringify(ids) === JSON.stringify(['search-name', '', 'field-12b', 'my-field-3', '']), JSON.stringify(ids));
		const says = (id) => saysOf(control('INPUT', '', { type: 'text', id }));
		assert(says('field-1') === says('field-2') && says('a') !== says('b'));
	}],

	['presses: a control drawn again is known by what it says and which of its like it is', () => {
		const add = () => control('BUTTON', ' Add ');
		const x = (label) => control('BUTTON', '×', label ? { 'aria-label': label } : {});
		const box = () => holding(x('Remove a'), x('Remove b'), x(), x(), x(), add());
		const was = box();
		const next = box();
		was.all.forEach((node, k) => {
			const place = { ...placeOf(node, was), root: next };
			assert(nowAt(place) === next.all[k], `control ${k} was found as ${next.all.indexOf(nowAt(place))}`);
		});
		// What it is doing does not change what it says: a switch pressed in,
		// a button that may be pressed at last.
		assert(saysOf(add()) === saysOf({ ...add(), className: 'primary', disabled: true }));
		// A field is known by its name, not by what is typed in it.
		assert(saysOf(control('INPUT', 'one', { 'aria-label': 'Value' })) === saysOf(control('INPUT', 'two', { 'aria-label': 'Value' }))
			&& saysOf(control('INPUT', '', { 'aria-label': 'Value' })) !== saysOf(control('INPUT', '', { 'aria-label': 'Unit' })));
	}],

	['presses: where there are more or fewer of its like than there were, none is taken for it', () => {
		const x = () => control('BUTTON', '×');
		const was = holding(x(), x(), x());
		const place = placeOf(was.all[1], was);
		assert(place.at === 1 && place.of === 3, JSON.stringify([place.at, place.of]));
		assert(nowAt({ ...place, root: holding(x(), x()) }) === null, 'the × of another row was taken');
		assert(nowAt({ ...place, root: holding(x(), x(), x(), x()) }) === null, 'the × of another row was taken');
		assert(nowAt({ ...place, root: holding(control('BUTTON', 'Add')) }) === null, 'another control was taken');
		// The only one left that says it is the one that was meant.
		const only = holding(x());
		assert(nowAt({ ...place, root: only }) === only.all[0]);
	}],
];

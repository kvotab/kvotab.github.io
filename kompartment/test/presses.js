/**
 * A press on something drawn again under it: the control that is clicked in
 * its place is the one that says the same and stands where it stood, and none
 * is where that cannot be told. That the presses land, with a real pointer, is
 * resources/tests/site/test-chrome-kompartment-presses.py.
 */

import { nowAt, placeOf, saysOf } from '../src/ui/presses.js';

const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };

/** A control as far as `presses.js` looks at one. */
const control = (tagName, text, attrs = {}) => ({
	tagName, id: attrs.id ?? '', type: attrs.type ?? '', textContent: text,
	getAttribute: (k) => attrs[k] ?? null,
});
/** A window holding some, in order. */
const holding = (...all) => ({ all, querySelectorAll() { return this.all; } });

export const TESTS = [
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

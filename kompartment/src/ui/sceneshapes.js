/**
 * How each of a scene's shapes is drawn in a picture in three dimensions,
 * chosen from a menu: solid, seen through by a quarter, half or three
 * quarters, or left out -- one shape at a time, or a group of them at once: a
 * row of shapes made together (`shapeGroups` in ../domain/scenes.js), which
 * is how an assessment's scene of hundreds of shapes is made and looked into.
 *
 * How a shape is drawn is its *look*: 0 for left out, 25, 50 or 75 for seen
 * through by so many per cent (`SCENE_SEE_THROUGH` in ../domain/apps.js), and
 * none -- not in the map -- for solid. The same menus serve a Scene part's
 * Shapes button, a right-click on its picture, and the part's settings in the
 * App designer; the looks are kept where each says (`looks` and `set`): the
 * viewer's for as long as the page is open (./sceneview.js), the part's in the
 * model (./appdesigner.js), as `hidden` and `see_through`.
 */

import { shapeGroups } from '../domain/scenes.js';
import { SCENE_SEE_THROUGH } from '../domain/apps.js';

/** As many shapes as the menu lists one by one: of a scene of more, by group. */
export const LISTED_ALONE = 24;

/** The ways a shape is drawn, as the menus offer them: solid, seen through by so much, left out. */
const LOOKS = [null, ...SCENE_SEE_THROUGH, 0];

/** What a way of drawing a shape is called in the menus. */
export function lookLabel(look) {
	if (look === 0) return 'Hidden';
	if (look > 0) return `See-through ${look} %`;
	return 'Solid';
}

/** What a shape is called in the menus: as on the picture, or its id where it is called nothing. */
function nameOf(shape, labelOf) {
	return String(labelOf(shape) ?? '').trim() || shape.id;
}

/**
 * How the shapes are drawn once `some` are drawn so (`look`, null for solid):
 * by id, in the scene's order -- and only of its shapes, so that an id the
 * scene no longer has goes at the first change.
 */
export function looksAfter(shapes, now, some, look) {
	const next = new Map(now);
	for (const shape of some) {
		if (look == null) next.delete(shape.id);
		else next.set(shape.id, look);
	}
	const out = new Map();
	for (const shape of shapes) if (next.has(shape.id)) out.set(shape.id, next.get(shape.id));
	return out;
}

/** How many of a scene's shapes are left out and how many seen through, in words: `2 hidden, 1 see-through`. */
export function looksText(shapes, looks) {
	let hidden = 0;
	let through = 0;
	for (const shape of shapes) {
		const look = looks.get(shape.id);
		if (look === 0) hidden += 1;
		else if (look > 0) through += 1;
	}
	return [hidden ? `${hidden} hidden` : '', through ? `${through} see-through` : ''].filter(Boolean).join(', ');
}

/** How a part says its shapes are drawn (`hidden`, `see_through` in ../domain/apps.js), as the menus have it. */
export function partLooks(hidden, seeThrough) {
	const looks = new Map();
	for (const [id, pct] of Object.entries(seeThrough ?? {})) looks.set(id, pct);
	for (const id of hidden ?? []) looks.set(id, 0);
	return looks;
}

/** And as a part says them: `{hidden, see_through}`, the second null where no shape is seen through. */
export function looksOfPart(looks) {
	const hidden = [];
	const through = {};
	for (const [id, look] of looks) {
		if (look === 0) hidden.push(id);
		else if (look > 0) through[id] = look;
	}
	return { hidden, see_through: Object.keys(through).length ? through : null };
}

/** The choices of how to draw some shapes, each ticked where every one of them is drawn so; the menu kept open. */
function choices(some, { shapes, looks, set }) {
	return LOOKS.map((look) => ({
		label: lookLabel(look),
		checked: () => some.every((shape) => (looks().get(shape.id) ?? null) === look),
		keepOpen: true,
		onPick: () => set(looksAfter(shapes, looks(), some, look)),
	}));
}

/**
 * The menu of a scene's shapes: each with a tick where it is drawn, opening
 * the ways it can be -- solid, seen through, left out -- and of a scene of
 * many, by group, each group with the same ways for all of it and then its
 * shapes. It stays open as they change, as a setting's menu does, and the
 * picture is drawn again beside it at each.
 *
 * @param {object} o
 * @param {object[]} o.shapes  the scene's, in its order
 * @param {(shape: object) => string} o.labelOf  what a shape is called on the picture
 * @param {() => Map<string, number>} o.looks  how the shapes are drawn now (see
 *   above): asked again after every pick
 * @param {(looks: Map<string, number>) => void} o.set  draws the shapes so
 * @returns {object[]} items for `openMenu` (./menu.js)
 */
export function shapesMenu(o) {
	const { shapes, labelOf, looks, set } = o;
	const one = (shape) => ({
		label: nameOf(shape, labelOf),
		checked: () => looks().get(shape.id) !== 0,
		items: choices([shape], o),
	});
	const items = [{ label: 'Show every shape', onPick: () => set(new Map()) }, { separator: true }];
	if (shapes.length <= LISTED_ALONE) {
		items.push(...shapes.map(one));
		return items;
	}
	for (const group of shapeGroups(shapes, labelOf)) {
		if (group.shapes.length === 1) {
			items.push(one(group.shapes[0]));
			continue;
		}
		const n = group.shapes.length;
		items.push({
			label: `${group.name} (${n})`,
			checked: () => group.shapes.some((shape) => looks().get(shape.id) !== 0),
			items: [{ heading: `All ${n}` }, ...choices(group.shapes, o), { separator: true }, ...group.shapes.map(one)],
		});
	}
	return items;
}

/**
 * The menu of one shape of a picture, as a right-click on it opens: leave it
 * out or see through it, or its group, or leave out everything else -- to look
 * at it alone, or at what is inside it -- and draw every shape solid again. Of
 * a click on no shape, the last alone.
 *
 * @param {object} o  as `shapesMenu` takes it, and
 * @param {object|null} o.shape  the shape clicked on
 * @returns {object[]} items for `openMenu` (./menu.js)
 */
export function shapeMenu({
	shape, shapes, labelOf, looks, set,
}) {
	const now = looks();
	const items = [];
	const through = (some, label) => ({
		label,
		items: SCENE_SEE_THROUGH.map((pct) => ({
			label: `${pct} %`,
			checked: some.every((s) => now.get(s.id) === pct),
			onPick: () => set(looksAfter(shapes, now, some, pct)),
		})),
	});
	// All but some left out, those keeping how they are drawn.
	const allBut = (some) => {
		const next = new Map(shapes.filter((s) => !some.includes(s)).map((s) => [s.id, 0]));
		for (const s of some) if (now.get(s.id) > 0) next.set(s.id, now.get(s.id));
		return looksAfter(shapes, next, [], null);
	};
	if (shape) {
		const name = nameOf(shape, labelOf);
		const group = shapeGroups(shapes, labelOf).find((g) => g.shapes.includes(shape));
		const many = group && group.shapes.length > 1 ? group : null;
		items.push({ label: `Hide ${name}`, onPick: () => set(looksAfter(shapes, now, [shape], 0)) });
		items.push(through([shape], `See through ${name}`));
		if (now.get(shape.id) > 0) items.push({ label: `Draw ${name} solid`, onPick: () => set(looksAfter(shapes, now, [shape], null)) });
		if (many) {
			const n = many.shapes.length;
			items.push({ label: `Hide every ${many.name} (${n})`, onPick: () => set(looksAfter(shapes, now, many.shapes, 0)) });
			items.push(through(many.shapes, `See through every ${many.name} (${n})`));
		}
		items.push({ label: `Hide all but ${name}`, onPick: () => set(allBut([shape])) });
		if (many) items.push({ label: `Hide all but the ${many.name} (${many.shapes.length})`, onPick: () => set(allBut(many.shapes)) });
		items.push({ separator: true });
	}
	const said = looksText(shapes, now);
	items.push({
		label: 'Show every shape', disabled: !said, hint: said || 'all are solid', onPick: () => set(new Map()),
	});
	return items;
}

/**
 * What a flux may run between.
 *
 * A transfer joins two blocks that hold an inventory, or one of them and the
 * world outside the model: a compartment, a far-field path, a set of waste
 * packages. Not every two of them. Nothing flows into waste packages: what is
 * in them was there at the start, and leaves as their release. And a release,
 * out of a path or out of packages, is not delivered straight into a path.
 *
 * Here, once, since everything that joins two blocks has to agree about it:
 * the reading of a file (`Project`), the edits, a line drawn on the diagram
 * and the menus beside it, the transfer grid and the panel. One of them with a
 * rule of its own offers a line that the next one refuses.
 */

import { findBlock } from './blocks.js';
import { qualifiedName } from './systems.js';

/** The blocks that hold an inventory: the collection and the kind, in the order a list of them is drawn. */
export const HOLDING = [
	['compartments', 'compartment'], ['farfields', 'farfield'], ['waste_packages', 'waste_package'],
];

/** The kinds a flux can run between: the ones that hold an inventory. */
export const HOLDS_INVENTORY = new Set(HOLDING.map(([, kind]) => kind));

/** The kinds whose value is a release that a transfer drawn out of them carries. */
export const RELEASING = new Set(['farfield', 'waste_package']);

/**
 * Why no flux runs from a block of one kind into one of another, or '' where
 * one may. By the kinds alone, `null` being outside the model: it is the same
 * for every two blocks of them, so the grid shades whole rows and columns by
 * it, and a menu says it once over all of a kind.
 *
 * A path's inlet takes an inventory per unit time and a release is exactly
 * that, but with nothing in between where the mass is would be nowhere to be
 * read, so there is a compartment between the two.
 *
 * @param {{from: string|null, to: string|null}} [names] the two blocks, for a
 *   sentence about them; without, it is one about their kinds
 */
export function noFluxWhy(from, to, names = null) {
	if (to === 'waste_package') {
		return names ? `'${names.to}' is a set of waste packages: nothing flows into them, their release comes out`
			: 'Nothing flows into waste packages: their release comes out.';
	}
	if (to === 'farfield' && RELEASING.has(from)) {
		return names ? `A release from ${names.from} cannot be delivered straight into ${names.to}: give it a compartment in between`
			: 'A release is not delivered straight into a path: give it a compartment in between.';
	}
	return '';
}

/** The same asked of two blocks by name; a name the model has not got counts as outside it. */
export function noFluxBetween(project, from, to) {
	const kind = (name) => (name == null ? null : findBlock(project, name)?.kind ?? null);
	return noFluxWhy(kind(from), kind(to), { from, to });
}

/**
 * Whether a name may be one end of a connection, and what to say when it may
 * not.
 *
 * A compartment may be either end, and so may a far-field path: a flux
 * delivered into it lands in its first fracture cell, and what is drawn out of
 * it carries its release. A set of waste packages is only ever a donor. Which
 * two of them may be joined is `noFluxWhy`.
 *
 * @returns {string|null} what is wrong, or null
 */
export function endpointProblem(project, name, end = 'to') {
	const found = findBlock(project, name);
	if (!found) return `'${name}' is not a block in this model`;
	if (!HOLDS_INVENTORY.has(found.kind)) return `'${name}' is not a compartment`;
	return end === 'to' ? noFluxWhy(null, found.kind, { from: null, to: name }) || null : null;
}

/**
 * A transfer that carries a far-field path's release rather than a flux
 * between two compartments.
 *
 * Its rate is not a number anybody types: it *is* the release out of the far
 * end of the path, which the block already works out. So the equation is the
 * path's own name and the editor holds it there -- a rate that could be edited
 * would be a second answer to a question the block has already answered.
 */
export function isReleaseTransfer(project, block) {
	if (!block || block.from == null) return false;
	return RELEASING.has(findBlock(project, block.from)?.kind);
}

/** The releases drawn out of one path, in the order they were drawn. */
export function releaseTransfers(project, pathName) {
	return (project.transfers ?? []).filter((t) => t.from === pathName);
}

/**
 * Why a second release out of a path is refused.
 *
 * A path has one release: it is the flux out of the far end of the fracture,
 * a single quantity the block works out for itself. Two transfers carrying it
 * would each deliver the whole of it, so the model would release twice what
 * the path let through -- and neither line would look wrong.
 *
 * Not the same as a compartment, which may drain into several places at once:
 * there the rate of each is the modeller's to write, and the sum is the model.
 * Here there is nothing to divide.
 */
export function releaseTaken(project, pathName, { allow = null } = {}) {
	const held = releaseTransfers(project, pathName)
		.filter((t) => qualifiedName(t) !== allow);
	if (!held.length) return '';
	const to = held[0].to ?? 'outside the model';
	return `${pathName} already delivers its release to ${to}, as '${held[0].name}'. `
		+ `A block has one release -- for a path the flux out of the far end, for `
		+ `waste packages what leaves them -- and a second line carrying it would `
		+ `deliver the whole of it again. Move that one, or give ${to} a transfer onward.`;
}

/**
 * What one end of a connection may be at: every block that holds an inventory,
 * kind by kind, in the order the model has them.
 *
 * For a menu, a list of choices or the marks on the diagram, which ask about
 * all of the blocks at once. A kind comes with why nothing of it can be there
 * (`why`, '' where something can: `noFluxWhy`), and each of its blocks with
 * what keeps that one from it: it is the other end already (`near`), or its
 * one release is drawn somewhere already (`taken`, that transfer).
 *
 * @param {'from'|'to'} end
 * @param {string|null} other  the block at the other end, null for outside the model
 * @param {{moving?: string|null}} [opts] `moving` is the connection this is an
 *   end of, whose own release does not count against it
 * @returns {Array<{kind: string, why: string,
 *   blocks: Array<{name: string, near: boolean, taken: object|null}>}>} only the
 *   kinds the model has
 */
export function endChoices(project, end, other = null, { moving = null } = {}) {
	const across = other == null ? null : findBlock(project, other)?.kind ?? null;
	// The first release drawn out of each block: read off the transfers once,
	// however many blocks there are to ask about.
	const drawn = new Map();
	if (end === 'from') {
		for (const t of project.transfers ?? []) {
			if (t.from != null && !drawn.has(t.from) && qualifiedName(t) !== moving) drawn.set(t.from, t);
		}
	}
	return HOLDING.map(([many, kind]) => ({
		kind,
		why: end === 'from' ? noFluxWhy(kind, across) : noFluxWhy(across, kind),
		blocks: (project[many] ?? []).map((b) => {
			const name = qualifiedName(b);
			return { name, near: name === other, taken: (RELEASING.has(kind) && drawn.get(name)) || null };
		}),
	})).filter((c) => c.blocks.length);
}

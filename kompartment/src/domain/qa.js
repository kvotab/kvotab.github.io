/**
 * Recording that a block has been reviewed, and noticing when that lapses.
 *
 * > "the definition of expressions (equations) and the transcription of
 * > numerical values from the supporting documentation is subject to a review
 * > and approval process. This form of Quality Assurance lies at the heart of
 * > AMBER."
 *
 * Three states -- **approved**, **needs review**, and no status at all -- with
 * a record of who approved what, when, and why. That much is bookkeeping.
 *
 * **The part that is not bookkeeping is when an approval stops counting.** A
 * parameter approved last month is not approved now if somebody has since
 * changed it; and it is not approved now if somebody has changed something it
 * is *worked out from*. The second is the one nobody tracks by hand: approve
 * `Dose = WellConc * intake * doseCoeff`, then halve `intake`, and the dose has
 * been reviewed only in the sense that a number nobody checked used to be
 * right.
 *
 * This tool can answer that properly, because it already knows what reads what
 * -- the same walk the delete guard and the re-solve fingerprint are built on.
 * So an approval records a *stamp* of the block as it stood, and a status is
 * **computed**, never stored:
 *
 *   - the block's own stamp still matches, and
 *   - everything it reads is itself currently approved.
 *
 * Computed rather than invalidated-on-edit for the reason most of this file
 * exists: a status that is written down by one code path and read by another is
 * a status that goes stale the first time an edit takes a path nobody thought
 * of. Nothing here has to be told about an edit.
 *
 * **What it does not do.** It does not stop a parameter being used: an
 * unapproved block runs exactly as an approved one does. AMBER says the same --
 * "the marking of a parameter as having been reviewed ... does not ensure or
 * prohibit the use of the parameter in any calculations". A lock is the one
 * thing that bites, and it bites on editing rather than on running.
 */

import { qualifiedName, COLLECTIONS } from './systems.js';
import { allBlocks, blockIndex, findBlock } from './blocks.js';
import { referenceGraph } from './queries.js';
import { canonical } from './fingerprint.js';

/** What each is called where somebody reads it. */
export const QA_LABEL = {
	approved: 'Approved',
	review: 'Needs review',
	none: 'No QA status',
	stale: 'Approved, but something changed',
};

/**
 * Fields a review is *about*.
 *
 * What a reviewer checked is the definition: the equation, the number, the
 * unit, the distribution, the index lists it is written over. Not where the box
 * sits on the diagram, not its colour, not the comment -- moving a block does
 * not un-review it, and if it did the feature would be too annoying to leave
 * switched on. The same judgement `NOT_NUMERIC` makes in ./fingerprint.js, and
 * for the same reason, but a longer list: a unit is not a number and a review
 * is still about it.
 */
const NOT_REVIEWED = new Set([
	'x', 'y', 'w', 'h', 'shape', 'colour', 'color', 'label', 'collapsed',
	'comment', 'note', 'notes', 'qa',
	// The group a block is filed under: see ./groups.js.
	'group',
]);

/** A block with what a review is about left in it. */
function reviewed(block) {
	const keep = {};
	for (const [k, v] of Object.entries(block ?? {})) {
		if (NOT_REVIEWED.has(k)) continue;
		keep[k] = v;
	}
	if (Array.isArray(block?.entries)) {
		keep.entries = block.entries.map((e) => {
			const out = {};
			for (const [k, v] of Object.entries(e ?? {})) if (!NOT_REVIEWED.has(k)) out[k] = v;
			return out;
		});
	}
	return keep;
}

/**
 * A stamp of the block as it stands: everything a review was about, however far
 * in -- the parameters of a distribution, the index an entry is for.
 *
 * A string rather than a hash, because it is written into the model file and a
 * reader should be able to see what changed. On a parameter with four hundred
 * indexed entries that is a long string, which is the price of being able to
 * say *what* lapsed rather than only that something did.
 *
 * `review_stamp` of the Python module is the same to the letter.
 */
export function stamp(block) {
	return JSON.stringify(reviewed(block), canonical);
}

/**
 * The stamp as files up to December 2026 have it.
 *
 * A list as the second argument of `JSON.stringify` says which keys to write at
 * *every* depth, not only the first, so what lay inside a distribution or an
 * index was left out: `"pdf":{}`, whatever the distribution. An approval with
 * such a stamp outlived a change of either.
 */
function shallowStamp(block) {
	const keep = reviewed(block);
	return JSON.stringify(keep, Object.keys(keep).sort());
}

/**
 * Gives the approvals of an older file the stamp they would have been given
 * now, where they still hold as that file could tell. From then on a change of
 * a distribution ends them, as any other change does.
 *
 * A function has no index lists, and the stamp of one approved in a file that
 * gave it some has them in it: none, or one of the model's.
 */
export function renewStamps(project) {
	const written = [[], ...(project.index_lists ?? []).map((l) => [l?.name])];
	for (const collection of COLLECTIONS) {
		for (const block of project[collection] ?? []) {
			if (typeof block?.qa?.stamp !== 'string') continue;
			const now = stamp(block);
			const was = collection === 'functions' ? [block, ...written.map((index_lists) => ({ ...block, index_lists }))] : [block];
			if (block.qa.stamp !== now
				&& was.some((b) => block.qa.stamp === stamp(b) || block.qa.stamp === shallowStamp(b))) block.qa.stamp = now;
		}
	}
	return project;
}

/** Whether the QA features are switched on for this model. */
export function enabled(project) {
	return project?.simulation?.qa === true;
}

/** Switches them on or off. Off leaves the records alone, as AMBER's does. */
export function setEnabled(project, on) {
	const sim = project.simulation ?? (project.simulation = {});
	if (on) sim.qa = true; else delete sim.qa;
	return on;
}

/**
 * Records an approval, or a request for review.
 *
 * @param {object} block
 * @param {object} what
 * @param {'approved'|'review'} what.status
 * @param {string} [what.by]        who made the change
 * @param {string} [what.reviewer]  who checked it
 * @param {string} [what.comment]
 * @param {boolean} [what.locked]   refuse edits until it is unlocked
 * @param {string} [what.at]        an ISO date; the caller's clock, not ours
 */
export function record(block, what) {
	const qa = block.qa ?? (block.qa = { history: [] });
	const entry = {
		status: what.status === 'approved' ? 'approved' : 'review',
		by: String(what.by ?? '').trim(),
		reviewer: String(what.reviewer ?? '').trim(),
		comment: String(what.comment ?? '').trim(),
		at: what.at ?? new Date().toISOString(),
	};
	qa.status = entry.status;
	qa.stamp = stamp(block);
	qa.locked = entry.status === 'approved' && !!what.locked;
	qa.history = [...(qa.history ?? []), entry].slice(-50);
	return qa;
}

/**
 * The status of every block, with the reason where it is not simply approved.
 *
 * Four outcomes, and the two in the middle are the point:
 *
 *   `approved`  reviewed, unchanged since, and everything it reads is too
 *   `stale`     reviewed, but the block itself has changed since
 *   `review`    reviewed, unchanged, but something it depends on is not
 *               approved -- or it was marked as needing review outright
 *   `none`      never reviewed
 *
 * The dependency rule is transitive by construction: a block whose input is
 * `stale` is `review`, and so is anything reading *that*. Resolved by walking
 * the graph to a fixed point, which on the largest model here is a handful of
 * passes over a few thousand names.
 *
 * @returns {Map<string, {state: string, why: string}>}
 */
export function statuses(project, graph = null) {
	const g = graph ?? referenceGraph(project);
	const index = blockIndex(project);
	const out = new Map();

	// First pass: what each block says about itself.
	for (const [q, { block }] of index) {
		const qa = block.qa;
		if (!qa || !qa.status) { out.set(q, { state: 'none', why: '' }); continue; }
		if (qa.status !== 'approved') {
			out.set(q, { state: 'review', why: 'marked as needing review' });
			continue;
		}
		if (qa.stamp !== stamp(block)) {
			out.set(q, { state: 'stale', why: 'it has changed since it was approved' });
			continue;
		}
		out.set(q, { state: 'approved', why: '' });
	}

	// Second: an approval is only as good as what it was worked out from.
	// Repeated until nothing moves, so the rule reaches all the way down.
	for (let pass = 0; pass < index.size + 1; pass++) {
		let moved = false;
		for (const [q, at] of out) {
			if (at.state !== 'approved') continue;
			for (const dep of g.reads.get(q) ?? []) {
				const d = out.get(dep);
				if (!d || d.state === 'approved') continue;
				out.set(q, {
					state: 'review',
					why: `${dep} is ${d.state === 'none' ? 'not reviewed' : 'no longer approved'}`,
				});
				moved = true;
				break;
			}
		}
		if (!moved) break;
	}
	return out;
}

/** How many of each, for the panel that says whether a model has been reviewed. */
export function summary(project, graph = null) {
	const counts = { approved: 0, stale: 0, review: 0, none: 0, locked: 0 };
	const found = statuses(project, graph);
	for (const { state } of found.values()) counts[state] = (counts[state] ?? 0) + 1;
	for (const b of allBlocks(project)) if (b.qa?.locked) counts.locked++;
	counts.total = found.size;
	return counts;
}

/**
 * A copy of every locked block, for the next edit to be held against.
 *
 * None where the review is switched off: a lock is a part of it, and one that
 * bit in a model whose settings show nothing of it could not be taken off.
 *
 * @returns {Map<string, {block: object, collection: string, stamp: string}>}
 */
export function lockedCopies(project) {
	const out = new Map();
	if (!enabled(project)) return out;
	for (const collection of COLLECTIONS) {
		for (const block of project[collection] ?? []) {
			if (!block?.qa?.locked) continue;
			out.set(qualifiedName(block), { block: structuredClone(block), collection, stamp: stamp(block) });
		}
	}
	return out;
}

/** Which of those are not as they were: changed, or not there under their name. */
export function touchedLocks(project, copies) {
	return [...copies].filter(([name, copy]) => {
		const found = findBlock(project, name);
		return !found || stamp(found.block) !== copy.stamp;
	}).map(([name]) => name);
}

/**
 * Puts back what an edit has changed of the locked blocks, and says which.
 *
 * Compared by what a review was *about* -- see `stamp` -- so moving a locked
 * block on the diagram, or commenting on it, is not an edit a lock has anything
 * to say about.
 *
 * This is for an edit of values, where the locked block can be left out and the
 * rest of the edit stands. One that is written into several blocks at once, a
 * new name or a deletion, has no such parts: ./edit.js tries it on a copy and
 * refuses the whole of it (`refuseLocked` there).
 *
 * @param {object} project
 * @param {Map} copies  from `lockedCopies`, of the model before the edit
 * @param {object} [o]
 * @param {boolean} [o.asWritten]  the model is a text somebody has applied, and
 *   may be another model altogether: a block it does not have, or has without
 *   its lock, is what the text makes it
 * @returns {string[]} the blocks that were put back
 */
export function restoreLocked(project, copies, { asWritten = false } = {}) {
	const back = [];
	if (asWritten && !enabled(project)) return back;
	for (const name of touchedLocks(project, copies)) {
		const { block, collection } = copies.get(name);
		const found = findBlock(project, name);
		if (asWritten && !found?.block.qa?.locked) continue;
		back.push(name);
		if (!found) {
			// Deleted, which is the most complete way of editing something.
			(project[collection] ??= []).push(structuredClone(block));
			continue;
		}
		// Only the fields a review was about: a move or a comment stands.
		const put = structuredClone(block);
		for (const key of Object.keys(found.block)) {
			if (!(key in put) && !NOT_REVIEWED.has(key)) delete found.block[key];
		}
		for (const key of Object.keys(put)) if (!NOT_REVIEWED.has(key)) found.block[key] = put[key];
	}
	return back;
}

/** Sets or clears a lock, which only an approved block may carry. */
export function setLocked(block, locked) {
	if (!block.qa || block.qa.status !== 'approved') return false;
	block.qa.locked = !!locked;
	return true;
}

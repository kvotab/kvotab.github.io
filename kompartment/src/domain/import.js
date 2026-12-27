/**
 * Taking blocks out of one model and into another.
 *
 * Ecolego has no such thing: a project is opened or it is not, and a block
 * that exists in one model is retyped into the next. The nearest it comes is
 * the library of assessment templates, which are whole models.
 *
 * The mechanics are already here, in `copySelection` and `pasteBlocks` -- the
 * clipboard carries blocks between two models today. What that route cannot do
 * is the part that makes cross-model work hard: the *dimensions*. A copy
 * carries no index lists of its own, so pasting a per-nuclide block into a
 * model with no nuclide list drops the dimension and every value under it, and
 * pasting one whose list has nuclides the receiving model has never heard of
 * drops those values. Both are the right thing for a clipboard, which has to
 * do something sensible in one step and cannot ask. An import can ask.
 *
 * So this is the asking half. `surveyImport` works out everything that would
 * have to be decided -- which lists are missing, which indices are, what it
 * costs to leave them out, what names collide -- without touching either
 * model; `applyImport` carries out the answers and then hands the ordinary
 * paste the job it is already good at.
 *
 * Two rules run through the defaults, both of them conservative about the
 * model being imported *into*:
 *
 *   A dimension the receiving model does not have is added, because dropping
 *   it collapses the block's whole grid onto one value.
 *
 *   A dimension it does have is used as it stands, because widening one is not
 *   a change to the blocks arriving -- it is a change to every block already
 *   indexed by it, and to the size of the state vector. The values that cannot
 *   be kept are counted and offered, rather than being added behind the back
 *   of a model that did not ask for eight more nuclides. One that no block of
 *   it is over yet, as in a new model, is given all there is.
 *
 * What a sub-set here is given, the list it is a sub-set of is given with it,
 * as a radionuclide is a material: an index that one has not is no index of it.
 */

import * as ed from './edit.js';
import { qualifiedName, systemOf, isWithin } from './systems.js';

/** Thrown when an import cannot be carried out as asked. */
export class ImportError extends Error {
	constructor(message) {
		super(message);
		this.name = 'ImportError';
	}
}

/** The lists that are worked out from the model rather than written down. */
const isDerived = (list) => !!(list?.derived || list?.auto);

/**
 * A model as the import will find it.
 *
 * A file can carry its radionuclides as `nuclides: [...]` with no index list
 * saying so; the editor makes that explicit as a model is opened, but this can
 * be handed a file that has not been through it. Left alone, a shorthand model
 * looks like one with no radionuclide dimension at all -- so the survey would
 * offer to add one, and the model would end up with two: the list that was
 * added and the shorthand its own blocks are still written against.
 *
 * Only copied when there is something to make explicit, which is why this is
 * not simply done to both models on the way in: the survey runs again on every
 * tick of a checkbox, and cloning an 8 MB model for each of them is not free.
 */
function asFound(project) {
	if (!project?.nuclides?.length) return project;
	if (ed.materialList(project)) return project;
	const copy = structuredClone(project);
	ed.materialiseShorthand(copy);
	return copy;
}

/**
 * Every block the chosen names stand for.
 *
 * A ticked sub-system stands for everything inside it, at every depth, which
 * is what ticking one means and what `copySelection` will carry.
 */
export function blocksChosen(source, names) {
	const paths = ed.systems(source);
	const chosenSystems = names.filter((n) => paths.includes(n));
	const out = new Set(names.filter((n) => !paths.includes(n) && ed.findBlock(source, n)));
	for (const b of ed.allBlocks(source)) {
		const home = systemOf(b);
		if (chosenSystems.some((p) => isWithin(home, p))) out.add(qualifiedName(b));
	}
	return [...out];
}

/**
 * What each block reads, by name.
 *
 * Kept per source model rather than worked out again for every tick of a
 * checkbox: `influences` tokenizes every equation in the model, which on the
 * 3,789-block files this tool reads is a tenth of a second -- once is nothing,
 * once per keystroke is a dialog that lags. The model a dialog is choosing
 * from is never edited while it is being chosen from, so identity is a safe
 * key, and a weak one so that closing the dialog lets the model go.
 */
const GRAPHS = new WeakMap();

function dependencyGraph(source) {
	const cached = GRAPHS.get(source);
	if (cached) return cached;
	const deps = new Map();
	for (const { from, to } of ed.influences(source)) {
		if (!deps.has(to)) deps.set(to, []);
		deps.get(to).push(from);
	}
	GRAPHS.set(source, deps);
	return deps;
}

/** The indices each block's equations name in brackets (`indicesWritten`), kept as `dependencyGraph` is. */
const WRITTEN = new WeakMap();

function writtenIn(source) {
	if (!WRITTEN.has(source)) WRITTEN.set(source, ed.indicesWritten(source));
	return WRITTEN.get(source);
}

/**
 * What the chosen blocks cannot arrive without.
 *
 * An expression that reads a parameter is half a block on its own, and the
 * half that is missing is not obvious from the diagram -- the reference is
 * inside the equation. Across models this matters much more than it does for a
 * paste within one: a name left dangling in the model it was copied from still
 * meant something there, and in a different model it means nothing at all.
 *
 * Follows `influences`, which is the model's own reference graph, and the two
 * ends of any connection chosen -- a transfer with one end left behind cannot
 * be pasted anywhere.
 *
 * @returns {string[]} the extra names, in the order they were reached.
 */
export function neededBy(source, names) {
	const have = new Set(blocksChosen(source, names));
	const deps = dependencyGraph(source);
	const extra = [];
	const seen = new Set(have);
	const queue = [...have];
	while (queue.length) {
		const name = queue.shift();
		const found = ed.findBlock(source, name);
		const ends = found && (found.kind === 'transfer' || found.kind === 'inflow')
			? [found.block.from, found.block.to].filter(Boolean)
			: [];
		for (const next of [...(deps.get(name) ?? []), ...ends]) {
			if (seen.has(next) || !ed.findBlock(source, next)) continue;
			seen.add(next);
			extra.push(next);
			queue.push(next);
		}
	}
	return extra;
}

/** What these blocks' equations name in brackets, by each list of the blocks they read: the indices it has, and those it has not. */
function namedIn(source, names) {
	const its = new Map();
	const others = new Map();
	const written = writtenIn(source);
	for (const name of names) {
		for (const [list, index, has] of written.get(name) ?? []) {
			const to = has ? its : others;
			to.set(list, (to.get(list) ?? new Set()).add(index));
		}
	}
	return { its, others };
}

/**
 * Which index lists a set of blocks is written in terms of.
 *
 * Both ways a block can name one: the dimensions it declares, and the keys of
 * the values it holds per index -- a hand-written file can carry an entry for
 * a dimension the block no longer declares, and dropping that silently would
 * lose the value it holds. And of those lists the indices an equation names in
 * brackets: without `Lake`, one that reads `K[Lake]` reads nothing.
 */
function listsUsed(source, names) {
	const used = new Map();
	const note = (list, index) => {
		if (!list) return;
		if (!used.has(list)) used.set(list, new Set());
		if (index != null) used.get(list).add(index);
	};
	for (const name of names) {
		const found = ed.findBlock(source, name);
		if (!found) continue;
		for (const d of found.block.index_lists ?? []) note(d, null);
		for (const e of found.block.entries ?? []) {
			for (const [list, index] of Object.entries(e.index ?? {})) note(list, index);
		}
	}
	const written = writtenIn(source);
	for (const name of names) {
		for (const [list, index, has] of written.get(name) ?? []) if (has) used.get(list)?.add(index);
	}
	// A list defined from another brings that other one with it, however
	// deeply: a sub-set of a sub-set is two lists, not one.
	const all = ed.indexLists(source);
	const byName = new Map(all.map((l) => [l.name, l]));
	const queue = [...used.keys()];
	while (queue.length) {
		const l = byName.get(queue.shift());
		for (const parent of [l?.sub_set_of, l?.mapping?.to]) {
			if (!parent || used.has(parent)) continue;
			used.set(parent, new Set());
			queue.push(parent);
		}
	}
	return used;
}

/**
 * How many blocks of the receiving model a list taken from a derived dimension
 * would leave unnamed. Zero for every other kind of list.
 */
function uncoveredBy(target, targetLists, incoming) {
	const backing = incoming?.sub_set_of ?? incoming?.mapping?.to;
	const list = backing ? targetLists.get(backing) : null;
	if (!list?.auto) return 0;
	return (target[list.auto] ?? []).length;
}

/** The list a list is defined from: what it is a sub-set of, or is mapped onto. */
const definedFrom = (list) => list?.sub_set_of ?? list?.mapping?.to ?? null;

/** Which indices of that list each of its own stands for: itself in a sub-set, those grouped under it in a mapping. */
function standsFor(list) {
	if (list?.sub_set_of) return new Map((list.indices ?? []).map((i) => [i.name, [i.name]]));
	const out = new Map();
	for (const { from, to } of list?.mapping?.pairs ?? []) out.set(from, [...out.get(from) ?? [], to]);
	return out;
}

/** How many lists a list is defined through: a root is 0, a sub-set of one is 1. */
function listDepth(byName, name, guard = 0) {
	const list = byName.get(name);
	const parent = list?.of ?? definedFrom(list);
	if (!parent || guard > 8) return 0;
	return 1 + listDepth(byName, parent, guard + 1);
}

/** How many of the blocks' values are keyed by each index of a list. */
function valuesByIndex(source, names, list) {
	const out = new Map();
	for (const name of names) {
		for (const e of ed.findBlock(source, name)?.block.entries ?? []) {
			const at = e.index?.[list];
			if (at != null) out.set(at, (out.get(at) ?? 0) + 1);
		}
	}
	return out;
}

/** Whether a list is one that another is defined from, directly or through others. */
function isAbove(lists, name, other) {
	for (let at = lists.get(other)?.of, n = 0; at && n < 9; at = lists.get(at)?.of, n++) if (at === name) return true;
	return false;
}

/** The list of this model that has an index of it switched off: itself, or the one that it is a sub-set of. */
function offIn(ours, name, index) {
	for (let at = name, n = 0; ours.has(at) && n < 9; at = ours.get(at).of, n++) {
		if (ours.get(at).off.has(index)) return at;
		if (ours.get(at).grouped) return null;
	}
	return null;
}

/** Of what the equations that come name of a list, what is switched off here, by the list that has it so. */
function switchedOff(survey, row, choices) {
	let at = row;
	while (choices[at?.name]?.mode === 'add' && at.incoming?.sub_set_of) at = survey.lists.find((l) => l.name === at.incoming.sub_set_of);
	const out = new Map();
	for (const index of choices[at?.name]?.mode === 'use' ? row.named : []) {
		const list = offIn(survey.ours, choices[at.name].into, index);
		if (list) out.set(list, [...out.get(list) ?? [], index]);
	}
	return [...out];
}

/** How many of them are under any of these. */
const under = (counts, indices) => indices.reduce((sum, i) => sum + (counts.get(i) ?? 0), 0);

/**
 * What importing these blocks would mean, before anything is done about it.
 *
 * Nothing here writes to either model: this is the report the dialog is built
 * from, and `applyImport` is given it back with the answers filled in.
 *
 * @param {object} target the model being imported into
 * @param {object} source the model the blocks come from
 * @param {string[]} names blocks and sub-systems chosen in the source
 * @param {{bringNeeded?: boolean, into?: string|null}} [opts] `into` is where
 *   they are to go, as for `applyImport`: the names that are free depend on it.
 */
export function surveyImport(target, source, names, { bringNeeded = true, into = null } = {}) {
	const chosen = blocksChosen(source, names);
	// The sub-systems keep their identity: a ticked one is carried as a
	// sub-system rather than as a heap of the blocks that were in it.
	const paths = ed.systems(source);
	const ticked = names.filter((n) => paths.includes(n));
	const needed = [];
	let take = [...ticked, ...chosen];
	let payload = null;
	let problem = null;

	// Round and round until nothing new arrives. One pass is not enough, and
	// the reason is the connections: a copy carries the transfers between the
	// blocks chosen without being asked, and a transfer has a *rate*, which
	// reads blocks of its own. Importing one compartment out of one small vault model
	// brings the two inflows into it, whose rates read `NearField.Q` and
	// `NearField.Qeq` -- neither of which was chosen, neither of which anything
	// chosen mentions, and without which the model that arrives does not run.
	// Each pass can pull in blocks whose connections pull in more.
	for (let pass = 0; pass < 8; pass++) {
		try {
			payload = take.length ? ed.copySelection(source, take) : null;
		} catch (e) {
			// An arrow alone is no copy. With what the blocks need brought
			// along, the two it joins are among that.
			const ends = bringNeeded ? neededBy(source, take) : [];
			if (!ends.length) { problem = e.message; break; }
			needed.push(...ends);
			take = [...take, ...ends];
			continue;
		}
		if (!bringNeeded || !payload) break;
		// Of what is asked for as well as of what the copy carries: an arrow asked
		// for beside other blocks is not in it until its ends are.
		const more = neededBy(source, [...take, ...payload.blocks.map((b) => b.name)]);
		if (!more.length) break;
		needed.push(...more);
		take = [...take, ...more];
	}
	const all = [...chosen, ...needed];
	// What a copy actually carries: the blocks above plus the connections
	// between them, which come along without being asked for.
	const coming = payload ? payload.blocks.map((b) => b.name) : [];
	const carried = coming.filter((n) => !all.includes(n));

	// The dimensions of both models as the import will find them, which for a
	// file written in the `nuclides:` shorthand is not what it says.
	const targetLists = ed.indexLists(asFound(target));
	const byName = new Map(targetLists.map((l) => [l.name, l]));
	const sourceLists = new Map(ed.indexLists(asFound(source)).map((l) => [l.name, l]));
	// The receiving model's two material dimensions, so that an incoming one
	// can be offered the matching one by role rather than by name: a donor's
	// catalogue belongs on this model's catalogue and its radionuclides on the
	// radionuclides, whatever either is called.
	const material = targetLists.find((l) => l.for_contaminants) ?? null;
	const nuclides = targetLists.find((l) => l.for_nuclides) ?? material;
	// And its scenarios, of which it can have one list.
	const scenarios = targetLists.find((l) => l.for_scenarios) ?? null;
	const sameRole = (l) => (l?.for_nuclides ? nuclides : l?.for_contaminants ? material : l?.for_scenarios ? scenarios : null);
	// The lists this model's own blocks are over. One that none of them is
	// over, nor over another that holds the same indices, can be given more
	// and nothing here is another for it.
	const over = new Set(ed.allBlocks(target).flatMap((b) => ed.effectiveDims(target, b)));
	const elements = targetLists.some((l) => l.for_elements && over.has(l.name));
	const idle = (l) => !ed.sharingIndices(target, l).some((x) => over.has(x.name))
		&& !(elements && (l.for_contaminants || l.for_nuclides));

	const named = namedIn(source, coming);
	const lists = [];
	for (const [name, indices] of listsUsed(source, coming)) {
		const incoming = sourceLists.get(name) ?? null;
		const here = byName.get(name) ?? null;
		// A dimension the receiving model works out for itself -- one index
		// per compartment, per transfer, per element. There is nothing to add
		// and nothing to choose: it will hold this model's blocks.
		if (isDerived(incoming) || isDerived(here)) {
			lists.push({
				name, incoming, status: 'derived', options: [], missing: [], lost: 0,
			});
			continue;
		}
		const asked = [...indices];
		const counts = valuesByIndex(source, coming, name);
		// Every list in the receiving model this dimension could become,
		// except the ones it works out for itself -- those hold its own blocks
		// and cannot be pointed at. Everything else is offered, including the
		// radionuclide dimension: the files this reads do not agree on how the
		// radionuclides are spelled (one small vault model calls the flagged list
		// `Radionuclides` and keeps a wider `Materials` beside it), so a rule
		// about which dimension may become which would refuse the one mapping
		// somebody actually needs. What each costs is on the row instead.
		const candidates = targetLists.filter((l) => !isDerived(l));
		const row = {
			name,
			incoming,
			// Everything the incoming blocks hold under this dimension, which
			// is what dropping it costs.
			values: under(counts, asked),
			counts,
			// `missing` and `lost` are about the list it is going to use, so
			// they are filled in per candidate and again for the default.
			candidates: candidates.map((l) => {
				const names = new Set((l.indices ?? []).map((i) => i.name));
				const missing = asked.filter((i) => !names.has(i));
				return {
					name: l.name,
					names,
					missing,
					lost: under(counts, missing),
					// Blocks, not `indexListUsers`, which counts the lists defined
					// from this one as well -- and the element dimension is one of
					// those, so every radionuclide list would report one user it
					// does not have.
					users: ed.allBlocks(target)
						.filter((b) => (b.index_lists ?? []).includes(l.name)).length,
					idle: idle(l),
					// Said on the option, because pointing a dimension at this one
					// is what decides whether the values arriving decay.
					material: !!(l.for_contaminants || l.for_nuclides),
					nuclides: !!l.for_nuclides,
					scenarios: !!l.for_scenarios,
				};
			}),
			status: here ? 'present' : 'missing',
			// The materials and the scenarios are the cases where a name that
			// does not match is still obviously the same dimension, so they are
			// offered even when the names differ.
			suggest: here?.name ?? sameRole(incoming)?.name ?? null,
			asked,
			// Picked in brackets by the equations that come: in this list, and in
			// another of the same block where this one has no such index.
			named: named.its.get(name) ?? new Set(),
			beside: named.others.get(name) ?? new Set(),
			// A list taken from one of the derived dimensions is a list of
			// *blocks*, and the receiving model has blocks of its own that it
			// will not name. That is not a problem in the file it came from --
			// there it named them all -- and it is not one this can fix: which
			// of the receiving model's compartments belong in `Parts` is a
			// modelling decision. But a build refuses over it wherever
			// something reads across the two, so it is said before the import
			// rather than found afterwards.
			uncovered: uncoveredBy(target, byName, incoming),
		};
		lists.push(row);
	}

	// The names that will not do where the blocks would land, as `pasteBlocks`
	// works them out, so the preview says what will actually happen rather than
	// only that something will.
	const landing = payload ? ed.pasteNames(target, payload, into) : null;
	const clashes = landing ? [...landing.renamedSystems, ...landing.renamed] : [];

	return {
		chosen,
		needed,
		carried,
		take,
		payload,
		problem,
		// A list that another is defined from is dealt with first, so that a
		// sub-set being added finds the list it is a sub-set of already there.
		lists: lists.sort((a, b) => listDepth(sourceLists, a.name) - listDepth(sourceLists, b.name)),
		// This model's own lists, by name: what is in each, and what it is defined from.
		ours: new Map(targetLists.map((l) => [l.name, {
			names: new Set((l.indices ?? []).map((i) => i.name)),
			off: new Set((l.indices ?? []).filter((i) => i.enabled === false).map((i) => i.name)),
			of: definedFrom(l), grouped: !!l.mapping, derived: isDerived(l), material: !!(l.for_contaminants || l.for_nuclides),
		}])),
		clashes,
		stranded: payload?.stranded ?? [],
		count: coming.length,
	};
}

/**
 * The answers a survey is given when nobody has said otherwise. A list of this
 * model's is used as it stands where blocks of it are over that; where none is,
 * as in a new model, it is given what the blocks that come need.
 *
 * @returns {Object<string, {mode: string, into: string|null, widen: boolean}>}
 */
export function defaultChoices(survey) {
	const out = {};
	for (const row of survey.lists) {
		if (row.status === 'derived') continue;
		const into = row.suggest;
		out[row.name] = into
			? { mode: 'use', into, widen: !!row.candidates.find((c) => c.name === into)?.idle }
			: { mode: 'add', into: null, widen: false };
	}
	return out;
}

/**
 * What the blocks that come want of the list of this model that is to stand for
 * one of theirs. One that no block here is over (`idle`) is given the whole of
 * the one that comes, as one that is added is; any other what the values and the
 * equations that come name of it, and the lists that are added need of it.
 */
function wantedOf(row, choice, survey, choices) {
	const idle = row.candidates.find((c) => c.name === choice.into)?.idle;
	const wanted = new Set([...(idle ? (row.incoming?.indices ?? []).map((i) => i.name) : []), ...row.asked]);
	for (const l of survey?.lists ?? []) {
		if (choices?.[l.name]?.mode !== 'add' || definedFrom(l.incoming) !== row.name) continue;
		for (const group of standsFor(l.incoming).values()) for (const i of group) wanted.add(i);
	}
	return [...wanted];
}

/**
 * What the lists of this model are given by the choices made, each by its name:
 * those that are to stand for a list of the file and get what that has more, and
 * the lists that those are sub-sets of, which have every index of theirs. An
 * index is given all the way up or, where one of those is worked out from the
 * model, not at all.
 *
 * @returns {Map<string, Set<string>>} the lists that others are defined from first
 */
function givenHere(survey, choices) {
	const given = new Map();
	const has = (name, index) => survey.ours.get(name).names.has(index) || !!given.get(name)?.has(index);
	for (const row of survey.lists) {
		const choice = choices?.[row.name];
		if (row.status === 'derived' || choice?.mode !== 'use' || !choice.widen || !survey.ours.has(choice.into)) continue;
		for (const index of wantedOf(row, choice, survey, choices)) {
			const up = [];
			let at = choice.into;
			while (at && survey.ours.has(at) && !has(at, index) && up.length < 9) {
				up.push(at);
				// A group is an index of the grouping alone.
				at = survey.ours.get(at).grouped ? null : survey.ours.get(at).of;
			}
			if (up.some((name) => survey.ours.get(name).derived)) continue;
			for (const name of up) given.set(name, (given.get(name) ?? new Set()).add(index));
		}
	}
	return new Map([...given].sort(([a], [b]) => listDepth(survey.ours, a) - listDepth(survey.ours, b)));
}

/**
 * What one choice costs: the values that will not survive it.
 *
 * With the survey and the other choices, what the lists defined from this one
 * need of it is counted too, and of one that is itself added, what the list it
 * is defined from has not here (`indicesHere`): `of` names that one. Of one of
 * this model's that is to be given what it lacks, `adding` is what it gets,
 * `above` the lists that get it as well, and `missing` what it cannot be given.
 * Of a grouping that is added, `ungrouped` is what this model has in the list it
 * is of and the file has not, which no group of it holds. And of what the
 * equations that come pick in brackets, `off` is what is switched off here, by
 * the list that has it so, and `also` what is an index of this list here and is
 * picked in another of the same block in the file: it will be picked in both.
 *
 * @returns {{missing: string[], lost: number, adding?: string[], above?: string[], of?: string,
 *   ungrouped?: string[], off?: Array<[string, string[]]>, also?: string[], dimension?: boolean}}
 */
export function costOf(row, choice, survey = null, choices = null) {
	if (row.status === 'derived') return { missing: [], lost: 0 };
	if (choice?.mode === 'drop') {
		return { missing: row.asked, lost: row.values, dimension: true };
	}
	if (choice?.mode === 'use') {
		const c = row.candidates.find((x) => x.name === choice.into);
		if (!c) return { missing: [], lost: 0 };
		const wanted = wantedOf(row, choice, survey, choices).filter((i) => !c.names.has(i));
		if (!survey) return choice.widen ? { missing: [], lost: 0, adding: wanted } : { ...c, missing: wanted };
		const chosen = { ...choices, [row.name]: choice };
		const given = givenHere(survey, chosen);
		const missing = wanted.filter((i) => !given.get(c.name)?.has(i));
		const cost = {
			...c, missing, lost: under(row.counts, missing), off: switchedOff(survey, row, chosen),
			also: [...row.beside].filter((i) => c.names.has(i) && !offIn(survey.ours, c.name, i)),
		};
		if (!choice.widen) return cost;
		const adding = wanted.filter((i) => given.get(c.name)?.has(i));
		const above = [...given.keys()].filter((name) => name !== c.name && !survey.ours.get(name).material
			&& isAbove(survey.ours, name, c.name) && adding.some((i) => given.get(name).has(i)));
		return { ...cost, adding, above };
	}
	const here = survey && choice?.mode === 'add' ? indicesHere(survey, row.name, choices) : null;
	if (!here) return { missing: [], lost: 0 };
	const missing = (row.incoming?.indices ?? []).map((i) => i.name).filter((i) => !here.has(i));
	const from = definedFrom(row.incoming);
	const theirs = new Set((survey.lists.find((l) => l.name === from)?.incoming?.indices ?? []).map((i) => i.name));
	const whole = row.incoming?.mapping && theirs.size ? indicesHere(survey, from, choices) : null;
	return {
		missing, lost: under(row.counts, missing), of: choices?.[from]?.into ?? from,
		ungrouped: [...whole ?? []].filter((i) => !theirs.has(i)),
		off: switchedOff(survey, row, { ...choices, [row.name]: choice }),
	};
}

/**
 * The indices a list of the file's has in this model once it is here, by what
 * has been chosen: those of the list it becomes, with the ones that is given;
 * and where it is added its own, but for those that stand for an index the list
 * it is defined from has not here. A sub-set of indices that are not there is
 * no model. Null for one that does not come, or that is worked out from the
 * blocks: see `fitToDerived` for those defined from one of them.
 */
function indicesHere(survey, name, choices, depth = 0) {
	const row = survey.lists.find((l) => l.name === name);
	const choice = choices?.[name];
	if (!row || row.status === 'derived' || !choice || choice.mode === 'drop' || depth > 8) return null;
	if (choice.mode === 'use') {
		return new Set([...(survey.ours.get(choice.into)?.names ?? []), ...(givenHere(survey, choices).get(choice.into) ?? [])]);
	}
	const own = (row.incoming?.indices ?? []).map((i) => i.name);
	const from = definedFrom(row.incoming);
	const there = from ? indicesHere(survey, from, choices, depth + 1) : null;
	if (!there) return new Set(own);
	const of = standsFor(row.incoming);
	return new Set(own.filter((i) => !of.has(i) || of.get(i).some((x) => there.has(x))));
}

/**
 * Writes the lists of the blocks that come as they are called here: one that a
 * list of this model stands for by the name of that, and one that is left out
 * not at all, with the values that are held at its indices. All at once, since
 * the name that one gets may be another's in the file.
 *
 * A block that names no list is over the materials of the file. Those are named
 * here where they are another list than this model's.
 *
 * @returns {number} the values that went with a list that is left out
 */
function asCalledHere(file, payload, survey, choices) {
	const becomes = new Map();
	for (const { name, status } of survey.lists) {
		const choice = choices?.[name];
		if (status === 'derived' || !choice || (choice.into ?? name) === name && choice.mode !== 'drop') continue;
		becomes.set(name, choice.mode === 'drop' ? null : choice.into);
	}
	if (!becomes.size) return 0;
	let lost = 0;
	const now = (list) => (becomes.has(list) ? becomes.get(list) : list);
	for (const { block } of payload.blocks) {
		const over = ed.effectiveDims(file, block);
		if (over.some((d) => becomes.has(d))) {
			block.index_lists = over.map(now).filter((d) => d != null);
			delete block.per_nuclide;
		}
		if (!Array.isArray(block.entries)) continue;
		const kept = block.entries.filter((e) => Object.keys(e.index ?? {}).every((d) => now(d) != null));
		lost += block.entries.length - kept.length;
		for (const e of kept) {
			if (e.index) e.index = Object.fromEntries(Object.entries(e.index).map(([d, i]) => [now(d), i]));
		}
		if (kept.length) block.entries = kept;
		else delete block.entries;
	}
	return lost;
}

/**
 * Carries out an import: all of it, or, where something in it is refused,
 * nothing.
 *
 * @returns a report: what `pasteBlocks` returned, plus what was done to make
 *   the dimensions fit.
 */
export function applyImport(target, source, survey, choices, { into = null } = {}) {
	if (!survey?.payload) throw new ImportError(survey?.problem ?? 'Nothing to import');
	const was = structuredClone(target);
	try {
		return bringIn(target, source, survey, choices, into);
	} catch (e) {
		for (const key of Object.keys(target)) delete target[key];
		Object.assign(target, was);
		throw e;
	}
}

function bringIn(target, source, survey, choices, into) {
	// Both models in the shape every other function here expects, which for a
	// file written in the `nuclides:` shorthand means writing that dimension
	// down. The target is normalised in place because this is the function
	// that edits it, and the editor would have done it on the way in anyway.
	ed.materialiseShorthand(target);
	const work = structuredClone(source);
	ed.materialiseShorthand(work);
	const listsAdded = [];
	const indicesAdded = [];
	const renamedLists = [];
	const dimensionsDropped = [];
	const cut = [];

	// Two dimensions cannot become the same one: a block over both would be over
	// one list twice, and the values under the second would join the wrong axis.
	const seen = new Map();
	for (const [name, choice] of Object.entries(choices ?? {})) {
		if (choice?.mode !== 'use') continue;
		if (seen.has(choice.into)) {
			throw new ImportError(
				`'${seen.get(choice.into)}' and '${name}' would both become `
				+ `'${choice.into}'. One index list can only stand for one.`,
			);
		}
		seen.set(choice.into, name);
	}

	// Which of the source's dimensions are lists of its own *blocks*: a list
	// taken from one of those is a list of names that mean nothing until the
	// blocks they name are here. See `fitToDerived`.
	const fromDerived = new Set(
		ed.indexLists(asFound(source)).filter(isDerived).map((l) => l.name),
	);

	// --- the receiving model: the dimensions that have to be there ---------
	// First what its own lists are given, those that others are defined from
	// before those.
	for (const [name, adding] of givenHere(survey, choices)) {
		const list = ed.findIndexList(target, name);
		if (!list) throw new ImportError(`No index list named '${name}'`);
		// Before the indices, not after: `addIndex` gives a nuclide the table
		// has never heard of a half-life of "stable" so that the model still
		// runs, and a donor that knew better has to have said so first -- an
		// override that is already there is left alone.
		if (list.for_contaminants || list.for_nuclides) carryNuclides(target, source, adding);
		const row = survey.lists.find((r) => choices?.[r.name]?.mode === 'use' && choices[r.name].into === name);
		const theirs = new Map((row?.incoming?.indices ?? []).map((i) => [i.name, i]));
		for (const index of adding) {
			const made = ed.addIndex(target, name, index);
			// As it is in the file: switched off, or a material with a unit of its own.
			const { enabled, unit } = theirs.get(index) ?? {};
			if (unit) made.unit = unit;
			if (enabled === false) ed.setIndexEnabled(target, name, index, false);
		}
		// What a group of the file's holds, but for what is in one of this model's.
		const groups = row?.incoming?.mapping;
		if (list.mapping && groups && (choices[groups.to]?.into ?? groups.to) === list.mapping.to) {
			const whole = new Set((ed.findIndexList(target, list.mapping.to)?.indices ?? []).map((i) => i.name));
			const grouped = new Set((list.mapping.pairs ?? []).map((p) => p.to));
			for (const { from, to } of groups.pairs ?? []) {
				if (adding.has(from) && whole.has(to) && !grouped.has(to)) ed.setMappedIndex(target, name, to, from);
			}
		}
		indicesAdded.push({ list: name, indices: [...adding] });
	}
	for (const row of survey.lists) {
		const choice = choices?.[row.name];
		if (row.status === 'derived' || !choice) continue;

		if (choice.mode === 'drop') {
			dimensionsDropped.push(row.name);
			continue;
		}

		if (choice.mode === 'add') {
			if (ed.findIndexList(target, row.name)) {
				throw new ImportError(
					`An index list named '${row.name}' is already in this model.`,
				);
			}
			const src = row.incoming ?? { name: row.name, indices: [] };
			// Less what the list it is defined from has not in this model; and
			// with nothing left of it, it is no dimension.
			const here = indicesHere(survey, row.name, choices);
			const own = src.indices ?? [];
			const kept = own.filter((i) => !here || here.has(i.name));
			if (own.length && !kept.length) {
				dimensionsDropped.push(row.name);
				continue;
			}
			if (kept.length < own.length) cut.push({ list: row.name, kept: kept.length, was: own.length });
			const made = ed.addIndexList(target, {
				name: row.name,
				indices: kept.map((i) => ({ ...i })),
			});
			// What the list *is*, beyond its indices: a sub-set or a mapping
			// of another, and whether it is the radionuclide dimension. Each
			// only if what it needs came too -- a sub-set whose parent was
			// dropped is a list that cannot be resolved, and a second
			// radionuclide dimension is not a thing a model can have.
			const parentOfList = src.sub_set_of ?? src.mapping?.to ?? null;
			const parentHere = parentOfList
				? (choices[parentOfList]?.mode === 'drop' ? null
					: choices[parentOfList]?.into ?? parentOfList)
				: null;
			// Not asked whether the parent is there *yet*: one of the derived
			// dimensions comes into existence with the blocks that are about
			// to arrive, so a sub-set of `Transfers` added into a model with
			// no transfers has a parent by the time the paste is done.
			// `fitToDerived` looks again afterwards and takes the relation
			// away if it still has nothing to point at.
			if (src.sub_set_of && parentHere) made.sub_set_of = parentHere;
			if (src.mapping && parentHere) {
				const whole = indicesHere(survey, parentOfList, choices);
				made.mapping = {
					to: parentHere,
					pairs: (src.mapping.pairs ?? []).filter((p) => !whole || whole.has(p.to)).map((p) => ({ ...p })),
				};
			}
			if (src.for_nuclides && !ed.indexLists(target).some((l) => l.for_nuclides)) {
				made.for_nuclides = true;
			}
			if (src.for_contaminants && !ed.materialList(target)) {
				made.for_contaminants = true;
			}
			if (src.for_scenarios && !ed.scenarioList(target)) {
				made.for_scenarios = true;
				// The one that is live in the file, as its blocks' values are read there.
				const live = ed.activeScenario(source);
				if (ed.scenarioNames(target).includes(live)) ed.setScenario(target, live);
			}
			if (made.for_contaminants || made.for_nuclides) {
				carryNuclides(target, source, made.indices.map((i) => i.name));
				// `nuclides` is the shorthand the rest of the model is read
				// through; a list that has just become the radionuclide
				// dimension has to be in it.
				ed.syncNuclidesFromMaterialList(target);
			}
			if (src.comment) made.comment = src.comment;
			listsAdded.push({
				name: row.name,
				indices: made.indices.length,
				// Whether its indices are block names -- which is what makes
				// it need reading again once the blocks have landed.
				blockBacked: !!parentOfList && fromDerived.has(parentOfList),
			});
			continue;
		}

		// One that is here stands for it.
		if (!ed.findIndexList(target, choice.into)) throw new ImportError(`No index list named '${choice.into}'`);
		if (choice.into !== row.name) renamedLists.push([row.name, choice.into]);
	}

	// --- and now the ordinary paste ----------------------------------------
	const payload = ed.copySelection(work, survey.take);
	const leftOut = asCalledHere(work, payload, survey, choices);
	// Always to a clear spot. A paste inside one model keeps the coordinates
	// it was copied from, nudged, because that is where the copy belongs; an
	// import arrives in a diagram that knows nothing about it, and landing on
	// top of whatever was drawn there reads as a fault rather than as an
	// import.
	const at = ed.freeSpotIn(target, into ?? (payload.system ?? ''));
	const report = ed.pasteBlocks(target, payload, { system: into, at });

	// Last, because it needs to know what the blocks are called now: a list
	// taken from one of the derived dimensions is a list of *block names*.
	const { narrowed, emptied } = fitToDerived(target, listsAdded, report.renamed);
	for (const name of emptied) {
		const at2 = listsAdded.findIndex((l) => l.name === name);
		if (at2 >= 0) listsAdded.splice(at2, 1);
		dimensionsDropped.push(name);
	}

	return {
		...report,
		// A sub-system that got another name is told of with the blocks that did.
		renamed: [...report.renamedSystems, ...report.renamed],
		listsAdded,
		indicesAdded,
		renamedLists,
		dimensionsDropped,
		narrowed: [...cut, ...narrowed],
		// The values that went with a list left out, or an index not here.
		lostEntries: leftOut + report.lostEntries,
	};
}

/**
 * Cuts an added list down to the blocks that actually arrived.
 *
 * A list taken from one of the derived dimensions is a list of *block names*:
 * `AdvectiveTransfers` in one small vault model is a sub-set of `Transfers` naming
 * seventeen of them, and `Media` is a mapping onto `Compartments`. Added to
 * another model as they stand, they name blocks that model has never had --
 * which is not a warning, it is a model that will not build.
 *
 * So they are re-read against what is now here, under the names things now
 * have. What survives is what came; what does not is gone, and a list with
 * nothing left is not a dimension at all -- the blocks that were indexed by it
 * lose it, which is what they would have had if it had been dropped on the way
 * in, and the caller says so.
 */
function fitToDerived(target, added, renamed) {
	const map = new Map(renamed ?? []);
	const known = new Set(ed.blockNames(target));
	const here = (n) => known.has(map.get(n) ?? n);
	const now = (n) => map.get(n) ?? n;
	const narrowed = [];
	const emptied = [];

	for (const { name, blockBacked } of added) {
		const list = ed.findIndexList(target, name);
		if (!list) continue;
		const parentName = list.sub_set_of ?? list.mapping?.to;
		if (!parentName) continue;
		const parent = ed.findIndexList(target, parentName);
		if (!parent) {
			// It was taken from a list that is not here after all -- dropped
			// on the way in, or a derived one that never came into existence
			// because no block of that kind arrived. A relation pointing at
			// nothing is worse than none: it is a list that cannot resolve.
			delete list.sub_set_of;
			delete list.mapping;
			// And if what it held were block names, none of them names a block
			// here: what is left is a dimension of strings that mean nothing,
			// which is worse than not having the dimension at all.
			if (blockBacked) list.indices = [];
			else continue;
		} else if (!(parent.derived || parent.auto)) continue;

		const was = list.indices.length;
		if (list.sub_set_of) {
			list.indices = list.indices
				.filter((i) => here(i.name))
				.map((i) => ({ ...i, name: now(i.name) }));
		}
		if (list.mapping) {
			// `to` is the parent's index, which here is the block.
			list.mapping.pairs = (list.mapping.pairs ?? [])
				.filter((p) => here(p.to))
				.map((p) => ({ ...p, to: now(p.to) }));
			const used = new Set(list.mapping.pairs.map((p) => p.from));
			list.indices = list.indices.filter((i) => used.has(i.name));
		}
		// The values keyed by those indices are block names as well, and the
		// paste does not re-spell them: it re-spells the keys of the derived
		// dimensions themselves, and this is a list *taken from* one. So they
		// follow the renames here, and whatever names an index that did not
		// survive goes with it.
		const keep = new Set(list.indices.map((i) => i.name));
		for (const kind of ed.KINDS) {
			for (const b of target[kind] ?? []) {
				if (!Array.isArray(b.entries)) continue;
				for (const e of b.entries) {
					const was = e.index?.[name];
					if (was != null && now(was) !== was) e.index[name] = now(was);
				}
				b.entries = b.entries
					.filter((e) => e.index?.[name] == null || keep.has(e.index[name]));
			}
		}

		if (!list.indices.length) {
			emptied.push(name);
			// The blocks that choose their lists first, and then the connections and
			// the parts of a transport, which are given theirs by those.
			for (const follows of [false, true]) {
				for (const b of ed.allBlocks(target)) {
					if (!(b.index_lists ?? []).includes(name) || !!ed.givenDims(target, b) !== follows) continue;
					const { dims } = ed.dimensionsWith(target, b, b.kind, name, false);
					if (dims) ed.setBlockDimensions(target, ed.qualifiedName(b), dims);
				}
			}
			const at = (target.index_lists ?? []).indexOf(list);
			if (at >= 0) target.index_lists.splice(at, 1);
		} else if (list.indices.length !== was) {
			narrowed.push({ list: name, kept: list.indices.length, was });
		}
	}
	return { narrowed, emptied };
}

/**
 * Brings a nuclide's decay data along with the nuclide.
 *
 * ICRP 107 is the default for both the half-life and the chains, so most
 * nuclides need nothing: they are in the table and both models already agree
 * about them. What has to be carried is what the source model said *instead* --
 * `addIndex` gives a name the table has never heard of a half-life of "stable"
 * so the model still runs, and a source that knew better must win over that.
 */
function carryNuclides(target, source, nuclides) {
	for (const n of nuclides) {
		if (!ed.hasHalfLifeOverride(source, n)) continue;
		if (ed.hasHalfLifeOverride(target, n)) continue;
		ed.setHalfLife(target, n, source.half_lives[n]);
	}
}

/** What of a model runs on its clock: a rate, a table of times, a delay. */
const TIMED = new Set(['transfer', 'inflow', 'lookup', 'farfield', 'waste_package', 'event', 'delay', 'running_mean']);

/**
 * What the two models measure in units of their own. A number arrives as it is
 * written, and a rate per year is another rate in a model that counts in days.
 *
 * @returns {Array<{what: 'time'|'amounts', theirs: string, ours: string}>}
 */
export function unitsApart(target, source, survey) {
	const coming = (survey?.payload?.blocks ?? []).map((b) => ed.findBlock(source, b.name)).filter(Boolean);
	const clock = (m) => String(m.simulation?.time_unit ?? 'year');
	const materials = new Set(ed.materialDimensionNames(source));
	const out = [];
	if (clock(source) !== clock(target) && coming.some(({ kind }) => TIMED.has(kind))) {
		out.push({ what: 'time', theirs: clock(source), ours: clock(target) });
	}
	const [theirs, ours] = [ed.inventoryUnit(source), ed.inventoryUnit(target)];
	if (theirs !== ours && coming.some(({ block, kind }) => kind === 'compartment' && ed.effectiveDims(source, block).some((d) => materials.has(d)))) {
		out.push({ what: 'amounts', theirs, ours });
	}
	return out;
}

/**
 * What is worth saying about the nuclides an import would bring.
 *
 * Kept apart from the survey's list rows because it is about the indices
 * rather than about the dimension: two models can agree perfectly on what
 * `Nuclide` is and still disagree about how long Ra-226 lasts.
 */
export function nuclideNotes(target, source, survey, choices) {
	const row = survey.lists.find((l) => l.incoming?.for_nuclides)
		?? survey.lists.find((l) => l.incoming?.for_contaminants);
	if (!row) return null;
	const choice = choices?.[row.name];
	const cost = costOf(row, choice, survey, choices);
	const adding = choice?.mode === 'add'
		? row.incoming.indices.map((i) => i.name).filter((i) => !cost.missing.includes(i))
		: (cost.adding ?? []);
	const conflicts = [];
	const unknown = [];
	for (const n of adding) {
		const theirs = ed.halfLifeOf(source, n);
		const ours = ed.halfLifeOf(target, n);
		if (ours != null && theirs != null && ours !== theirs) {
			conflicts.push({ nuclide: n, source: theirs, target: ours });
		}
		if (theirs == null && ours == null) unknown.push(n);
	}
	return {
		adding,
		conflicts,
		unknown,
		// A model that has written its chains down has stopped following its
		// nuclide list, so a nuclide added to it arrives with no ingrowth
		// until somebody says what it decays into.
		chainsPinned: !!target.chains && adding.length > 0,
	};
}

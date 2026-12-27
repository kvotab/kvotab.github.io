/**
 * A model's own mathematics: what each block is drawn as in an equation, at
 * which index it is read there, and what a compartment's rate of change adds
 * up to.
 *
 * ./formula.js sets an equation and knows no model. This is what it asks: that
 * `Kd` in a rate worked out per radionuclide is K with a d below it, read at
 * the element of the nuclide, and is the block `Near.Kd`. The rules for which
 * index a name is read at are the engine's own (`makeLocator` and
 * `pinIndices` in ../sim/builder.js), so that what is printed is what is run.
 *
 * **An index is a letter, and a letter is a list.** The nuclides are *i* on
 * every page of a model, and the next list *j*, so that a reader learns them
 * once. A sub-set shares the letter of the list it is taken from: it runs over
 * some of the same indices. A grouping has a letter of its own, and is written
 * as what it is -- e(i), the element of i.
 *
 * **A rate of change is written the way it is integrated**: what the transfers
 * and inflows bring, what the transfers take, the dy/dt term, and decay with
 * what grows in. Nobody types that equation. It is what the diagram means, and
 * the first thing a reviewer asks for.
 */

import { parse } from '../parser/parser.js';
import { lookupFunction } from '../parser/functions.js';
import {
	big, call, fence, frac, layoutOf, letter, nameLayout, nameParts, numberLayout, product, relation, row, sum,
	symbolName, walk, widthOf, word,
} from './formula.js';
import { hasSymbol, symbolText } from './symbol.js';
import { baseName, parentOf, qualifiedName, resolveReference, systemOf } from './systems.js';
import { blockIndex } from './blocks.js';
import {
	COMPARTMENT_LIST, SOURCE_INDEX, TARGET_INDEX, TRANSFER_LIST, isDecayDim, lineage, listApplies,
} from './indexlists.js';
import { schemeOf, isShared, basisOf } from './availability.js';
import { FARF_NUCLIDE_KEYS } from './farfield.js';
import { WASTE_NUCLIDE_KEYS, failureOf } from './wastepackage.js';
import { operatedList } from './reduce.js';
import { inventoryUnit } from './units.js';
import * as ed from './edit.js';

/** The letters a list may have, the nuclides' first. `p` is a nuclide's parent and `t` the time. */
const LETTERS = [...'ijklmnqrsuvwxyzacdfgh'];

/**
 * What the settings of the two blocks that are whole calculations are called in
 * their equations: a set of packages (./wastepackage.js) and a far-field path
 * (./farfield.js, whose symbols are the ones on paper).
 */
const SETTING_SYMBOL = {
	inventory: ['P', '0'], irf: ['irf'], degradation_rate: ['d'],
	fail_at: ['t', 'fail'], fail_from: ['t', 'from'], fail_to: ['t', 'to'],
	fail_start: ['t', '0'], fail_rate: ['r'], fail_scale: ['η'], fail_shape: ['k'],
	tw: ['T', 'w'], f: ['F'], aw: ['a', 'w'], aperture: ['δ'], pe: ['P', 'e'],
	kd_f: ['K', 'd,f'], kd_m: ['K', 'd,m'], de_m: ['D', 'e,m'], eps_m: ['ε', 'm'], rho_m: ['ρ', 'm'], pen_dep: ['x', 'max'],
};
const PER_NUCLIDE = new Set([...WASTE_NUCLIDE_KEYS, ...FARF_NUCLIDE_KEYS]);

/** How wide a transfer's rate may be and still be written out in the equation of its compartments. */
const WRITTEN_OUT = 26;

/** What a function's parameters or an availability is given, drawn in brackets where a factor needs them. */
const NEEDS_BRACKETS = new Set(['sum', 'cases', 'relation', 'logic', 'not', 'slash']);
const asFactor = (n) => (NEEDS_BRACKETS.has(n.k) ? [fence(n)] : n.k === 'product' ? n.factors : [n]);

/** Factors multiplied, a 1 among them left out. */
function times(...parts) {
	const factors = parts.filter(Boolean).flatMap(asFactor);
	const kept = factors.filter((f) => !(f.k === 'num' && f.digits === '1' && f.exp == null && !f.unit));
	return product(kept.length ? kept : factors.slice(0, 1));
}

/** Whether a layout is the number nought: a term that adds nothing is not written. */
const isNought = (n) => n?.k === 'num' && n.digits === '0';

/**
 * The mathematics of one model.
 *
 * Everything it needs of the model as a whole is worked out once, here, so a
 * caller that draws many equations keeps the one it was given; it reads the
 * model and does not follow it, so an edit wants a new one.
 *
 * @param {object} project  the model as the editor holds it
 * @param {Map} [index]  from `blockIndex`, where the caller has one
 */
export function mathOf(project, index = blockIndex(project)) {
	const lists = ed.indexLists(project);
	const known = (n) => index.has(n);
	const listOf = (name) => lists.find((l) => l.name === name) ?? null;

	// --- the lists -------------------------------------------------------
	/** The list whose letter a list has: the one a sub-set is taken from. */
	const family = (name) => {
		let at = name;
		for (let i = 0; i <= lists.length; i++) {
			const up = listOf(at)?.sub_set_of;
			if (!up) return at;
			at = up;
		}
		return at;
	};
	const rootOf = (name) => lineage(lists, name).root;
	const scenario = (name) => ed.isScenarioDim(project, name);
	const nuclides = (lists.find((l) => l.for_nuclides && l.indices?.length)
		?? lists.find((l) => l.for_contaminants && l.indices?.length))?.name ?? null;
	const material = lists.find((l) => l.for_contaminants)?.name ?? nuclides;

	// --- the names -------------------------------------------------------
	// Two blocks that would be drawn alike -- `Kd` and `K_d`, or a `lambda`
	// beside the decay constant -- are both called by their names instead.
	const plain = new Set();
	const taken = new Set();
	{
		const drawnAs = new Map();
		for (const [q, { block, kind }] of index) {
			const parts = hasSymbol(block) ? { base: symbolText(block.symbol), sub: [] } : nameParts(block.name);
			const key = `${systemOf(block)}|${parts.base}|${parts.sub.join(',')}`;
			if (drawnAs.has(key)) { plain.add(q); plain.add(drawnAs.get(key)); } else drawnAs.set(key, q);
			if (!parts.sub.length) taken.add(parts.base);
			if (nuclides && parts.base === 'λ' && !parts.sub.length && kind !== 'function') plain.add(q);
			// What a function calls its arguments is a symbol in its body.
			if (kind === 'function') for (const p of block.parameters ?? []) taken.add(nameParts(p).base);
		}
	}

	// A letter for each family of lists, the nuclides' first and each other
	// in the order the model has them; one a block is called by is passed over.
	const letters = new Map();
	{
		const families = [...new Set(lists.map((l) => family(l.name)))].filter((f) => !scenario(f));
		const ordered = [...families.filter((f) => nuclides && f === family(nuclides)), ...families.filter((f) => !nuclides || f !== family(nuclides))];
		const free = LETTERS.filter((c) => !taken.has(c));
		for (const f of ordered) {
			const list = listOf(f);
			// The elements have the letter their name begins with, which is
			// how e(i) reads as "the element of i" -- where it is free.
			const own = list?.mapping && rootOf(f) === (material && rootOf(material)) ? 'e' : null;
			letters.set(f, own && !taken.has(own) && ![...letters.values()].includes(own) ? own : free.shift() ?? '•');
		}
	}
	const letterOf = (list) => ({ ...letter(letters.get(family(list)) ?? '•'), of: list });

	/** Whether the nuclides of a list decay, and into one another. */
	const decayIn = new Map();
	const decayOf = (listName) => {
		if (!decayIn.has(listName)) {
			const names = new Set(ed.projectNuclides(project, listName));
			const decays = [...names].some((n) => Number.isFinite(ed.halfLifeOf(project, n) ?? Infinity));
			const pairs = decays ? ed.effectiveChains(project, listName).filter(([p, d]) => names.has(p) && names.has(d)) : [];
			decayIn.set(listName, { decays, pairs });
		}
		return decayIn.get(listName);
	};

	// --- one name in an equation -----------------------------------------
	/** What an index is called: a block's own name where the index is a block. */
	const indexWord = (name) => word(baseName(String(name)) || String(name));

	/** The end of the transfer that `_source_` and `_target_` stand for. */
	const endOf = (name, owner) => {
		if (name !== SOURCE_INDEX && name !== TARGET_INDEX) return name;
		const end = owner?.kind === 'transfer' ? owner.block[name === SOURCE_INDEX ? 'from' : 'to'] : null;
		return end ?? name.replaceAll('_', '');
	};

	const holds = (dim, name) => (listOf(dim)?.indices ?? []).some((i) => (typeof i === 'string' ? i : i?.name) === name);

	/** Which index of each list the brackets name: by what the list holds, in the order they stand. */
	const pinned = (dims, written) => {
		const out = new Map();
		const claimed = new Set();
		for (const dim of dims) {
			let k = written.findIndex((n, i) => !claimed.has(i) && holds(dim, n));
			if (k < 0) k = written.findIndex((n) => holds(dim, n));
			if (k < 0) continue;
			out.set(dim, written[k]);
			claimed.add(k);
		}
		return { out, left: written.filter((_, i) => !claimed.has(i)) };
	};

	/**
	 * The index a block is read at where nothing is pinned: the equation's own,
	 * the group it belongs to, or -- for a value held per compartment or per
	 * transfer -- the block whose equation it is.
	 */
	const carried = (dim, owner) => {
		const own = owner?.dims ?? [];
		const said = (list) => owner?.letters?.get(family(list)) ?? letterOf(list);
		if (own.some((d) => family(d) === family(dim))) return said(dim);
		const near = own.find((d) => !scenario(d) && rootOf(d) === rootOf(dim));
		if (near) return call(letterOf(dim), [said(near)]);
		const itself = { compartment: COMPARTMENT_LIST, transfer: TRANSFER_LIST }[owner?.kind];
		if (itself && rootOf(dim) === itself) return indexWord(owner.qname);
		return said(dim);
	};

	/** What goes below a block's name for the index it is read at. */
	const indicesOf = (block, written, owner) => {
		const dims = ed.effectiveDims(project, block);
		const { out, left } = pinned(dims, (written ?? []).filter((i) => i != null && i !== '').map((i) => endOf(i, owner)));
		return [
			...dims.filter((d) => out.has(d) || !scenario(d)).map((d) => (out.has(d) ? indexWord(out.get(d)) : carried(d, owner))),
			// Not an index of any list the block has: an error, shown as typed.
			...left.map(indexWord),
		];
	};

	/** A block's name, drawn, with what is given below it. */
	const drawn = (q, below = [], to = q) => {
		const block = index.get(q)?.block;
		if (!block) return nameLayout({ base: baseName(q) || q, sub: [] }, { below });
		if (hasSymbol(block)) return symbolName(String(block.symbol).trim(), { to, below });
		return nameLayout(plain.has(q) ? { base: block.name, sub: [] } : nameParts(block.name), { to, below });
	};

	/** The block an equation is written in, as the owner of what it reads. */
	const ownerOf = (q) => {
		const found = index.get(q);
		return found && {
			qname: q, block: found.block, kind: found.kind, system: systemOf(found.block),
			dims: ed.effectiveDims(project, found.block),
		};
	};

	/** A block in its own equation: at its own indices. */
	const self = (owner) => drawn(owner.qname, indicesOf(owner.block, [], owner));

	// --- a whole equation ------------------------------------------------
	/**
	 * An equation of the model, set; null where it cannot be read.
	 *
	 * @param {string} text
	 * @param {object} owner  from `ownerOf`: whose equation it is, which is
	 *   where a bare name is looked up and what the letters come from
	 * @param {string[]} [locals]  names that are the equation's own: a
	 *   function's arguments
	 */
	const equation = (text, owner, locals = []) => {
		const src = String(text ?? '').trim();
		if (!src) return null;
		const system = owner?.system ?? '';
		const local = new Set(locals.map(String));
		let ast;
		try { ast = parse(src, { calls: () => true }); } catch { return null; }
		const find = (name) => resolveReference(name, system, known);
		const where = (name) => (name.includes('.') ? [word(parentOf(name))] : []);
		return layoutOf(ast, {
			taken,
			ref: (node) => {
				if (local.has(node.name)) return nameLayout(nameParts(node.name));
				const q = find(node.name);
				if (!q) return { ...nameLayout({ base: node.name, sub: [] }, { below: (node.indices ?? []).filter(Boolean).map(word) }), gone: true };
				return drawn(q, [...where(node.name), ...indicesOf(index.get(q).block, node.indices, owner)]);
			},
			called: (name) => {
				if (lookupFunction(name)) return null;
				const q = find(name);
				if (!q) return nameLayout({ base: name, sub: [] });
				const found = index.get(q);
				// A table is read at the equation's index; a function has none.
				return drawn(q, [...where(name), ...(found.kind === 'function' ? [] : indicesOf(found.block, [], owner))]);
			},
		});
	};

	const start = () => Number(project.simulation?.start_time ?? 0);

	/**
	 * What defines a block, each as `{key, left, right}`: the equation it is
	 * typed with, and the name it gives a value to. Empty for a kind that is
	 * not defined by an equation, and without one that cannot be read.
	 */
	const definitions = (q) => {
		const me = ownerOf(q);
		if (!me) return [];
		const { block, kind } = me;
		const typed = (key, left = self(me), says = block) => {
			const right = equation(says[key], me);
			return right ? [{ key, left, right }] : [];
		};
		switch (kind) {
			case 'expression': return typed('equation');
			case 'transfer': case 'inflow': return typed('rate');
			case 'compartment': return typed('initial', call(self(me), [numberOf(start())]), ed.startsAs(project, block));
			case 'function': {
				const names = (block.parameters ?? []).map(String);
				const right = equation(block.equation, me, names);
				return right ? [{ key: 'equation', left: call(drawn(q), names.map((n) => nameLayout(nameParts(n)))), right }] : [];
			}
			case 'index_reduction': case 'block_reduction': {
				const right = reduction(me);
				return right ? [{ key: 'target', left: self(me), right }] : [];
			}
			default: return [];
		}
	};

	/** A number that may be below nought. */
	const numberOf = (v) => (v < 0 ? sum([{ sign: '−', body: numberLayout(-v) }]) : numberLayout(v));

	/** A block that adds up, or picks from, an index or a set of blocks. */
	const reduction = (me) => {
		const { block, kind } = me;
		const operation = block.operation ?? 'sum';
		const all = (body, below, count) => {
			switch (operation) {
				case 'sum': return big('∑', below, body);
				case 'product': return big('∏', below, body);
				case 'mean': return times(frac(numberLayout(1), count), big('∑', below, body));
				default: {
					const name = operation === 'percentile' ? `P${Number(block.percentile ?? 50)}` : operation;
					return big(name, below, body);
				}
			}
		};
		if (kind === 'index_reduction') {
			const target = resolveReference(String(block.target ?? ''), me.system, known);
			const found = target && index.get(target);
			if (!found) return null;
			const over = operatedList(me.dims, ed.effectiveDims(project, found.block), scenario);
			if (!over) return null;
			const at = { ...me, dims: [...me.dims, over] };
			const n = (listOf(over)?.indices ?? []).filter((i) => i?.enabled !== false).length;
			return all(drawn(target, indicesOf(found.block, [], at)), letterOf(over), numberLayout(n));
		}
		const targets = (block.targets ?? []).map((t) => resolveReference(String(t), me.system, known)).filter(Boolean);
		if (!targets.length) return null;
		const names = targets.map((q) => drawn(q, indicesOf(index.get(q).block, [], me)));
		if (operation === 'sum') return sum(names.map((body) => ({ sign: '+', body })));
		if (operation === 'product') return product(names);
		if (operation === 'mean') return frac(sum(names.map((body) => ({ sign: '+', body }))), numberLayout(names.length));
		return call(word(operation === 'percentile' ? `P${Number(block.percentile ?? 50)}` : operation), names);
	};

	// --- what flows ------------------------------------------------------
	/** Whether some index has a value of its own for `key`, so that one equation does not say it. */
	const perIndex = (block, key) => (block.entries ?? []).some((e) => Object.hasOwn(e, key));

	/**
	 * How much of what a compartment holds is free to move, as a factor.
	 *
	 * @returns {object|null} null for the transfer that takes it all
	 */
	const availabilityOf = (me) => {
		const scheme = schemeOf(me.block);
		if (!scheme || !me.block.from || !index.has(me.block.from)) return null;
		const donor = index.get(me.block.from).block;
		const amount = drawn(me.block.from, indicesOf(donor, [], me));
		const isLimit = scheme.scheme === 'limit' || scheme.scheme === 'shared_limit';
		const read = (key) => equation(scheme[key], me) ?? numberLayout(0);
		// Over a group the amount is the group's: what all of its isotopes
		// hold together, in moles where the model says so.
		const held = isShared(scheme.scheme) ? { ...drawn(me.block.from, [word(scheme.over ? `all of ${scheme.over}` : 'the group')]), shared: basisOf(scheme) } : amount;
		const body = isLimit
			? call(word('min'), [frac(read('limit'), held), numberLayout(1)])
			: frac(sum([{ sign: '+', body: held }, { sign: '+', body: asFactor(read('top'))[0] }]),
				sum([{ sign: '+', body: held }, { sign: '+', body: asFactor(read('bottom'))[0] }]));
		return scheme.unavailable ? fence(sum([{ sign: '+', body: numberLayout(1) }, { sign: '−', body }])) : body;
	};

	/**
	 * What a transfer or an inflow carries per unit of time: its rate, times
	 * what the donor holds unless the rate is the flux itself.
	 *
	 * @param {boolean} [short]  the rate by the block's own symbol whatever it is
	 * @returns {{body: object, named: boolean}} `named` where the rate is the
	 *   block's symbol, so that what it is has to be said somewhere
	 */
	const fluxOf = (q, short = false) => {
		const me = ownerOf(q);
		const { block } = me;
		const typed = short || perIndex(block, 'rate') ? null : equation(block.rate, me);
		const written = typed && typed.k !== 'cases' && widthOf(typed) <= WRITTEN_OUT ? typed : null;
		const rate = written ?? self(me);
		const donor = me.kind === 'transfer' && block.multiply_by_donor !== false && block.from && index.has(block.from)
			? drawn(block.from, indicesOf(index.get(block.from).block, [], me)) : null;
		if (written && isNought(written)) return { body: written, named: false };
		return { body: donor ? times(rate, availabilityOf(me), donor) : rate, named: !written };
	};

	/** The part of a list a flux is for, where that is not all its compartment has. */
	const onlyFor = (fluxDims, dims) => fluxDims.filter((d) => {
		const whole = dims.find((x) => family(x) === family(d));
		return whole && whole !== d && listOf(d)?.sub_set_of;
	});

	/**
	 * A compartment's rate of change: `left` = the sum of `terms`.
	 *
	 * Each term has the block it comes through as `via`, and says what it is
	 * in `what`: `in`, `out`, `term` (the dy/dt term), `decay` or `ingrowth`.
	 *
	 * @param {string} q
	 * @param {{leftOut?: Set<string>}} [facts]  the blocks a run leaves out
	 * @returns {{left: object, terms: object[], named: string[], whole: object}|null}
	 *   `named`: the transfers written by their symbols, whose rates have to be
	 *   given beside it
	 */
	const rateOfChange = (q, { leftOut = null } = {}) => {
		const me = ownerOf(q);
		if (!me || me.kind !== 'compartment') return null;
		const { block, dims } = me;
		const amount = self(me);
		const terms = [];
		const named = [];
		const runs = (b) => !leftOut?.has(qualifiedName(b));

		const flux = (b, end, sign) => {
			const via = qualifiedName(b);
			const { body: carriedBy, named: byName } = fluxOf(via);
			if (isNought(carriedBy)) return;
			const fluxDims = ed.effectiveDims(project, b);
			const extra = ed.summedFluxDims(project, b, lists).find((x) => x.end === end)?.dims ?? [];
			let body = carriedBy;
			for (const d of [...extra].reverse()) body = big('∑', letterOf(d), body);
			// A flux that is a sum goes in as one thing, or its later terms
			// would lose the sign it stands behind.
			if (NEEDS_BRACKETS.has(body.k)) body = fence(body);
			// Into or out of a part of the list only: the regions that are wetlands.
			for (const d of onlyFor(fluxDims.filter((x) => !extra.includes(x)), dims)) {
				body = { k: 'given', body, on: relation('∈', letterOf(d), word(d)) };
			}
			terms.push({ sign, body, via, what: end === 'to' ? 'in' : 'out' });
			if (byName) named.push(via);
		};
		for (const b of [...(project.inflows ?? []), ...(project.transfers ?? [])]) if (b.to === q && runs(b)) flux(b, 'to', '+');
		for (const b of project.transfers ?? []) if (b.from === q && runs(b)) flux(b, 'from', '−');

		if (perIndex(block, 'dydt')) {
			// Not one equation but one for each index: named, and given where
			// what is set per index is.
			const it = nameLayout({ base: 'dy/dt term' }, { below: indicesOf(block, [], me) });
			terms.push({ sign: '+', body: { ...it, upright: true, is: 'term' }, via: null, what: 'term' });
		} else {
			const own = equation(block.dydt, me);
			if (own && !isNought(own)) {
				const parts = own.k === 'sum' ? own.terms : [{ sign: '+', body: own }];
				terms.push(...parts.map((t) => ({ ...t, body: NEEDS_BRACKETS.has(t.body.k) ? fence(t.body) : t.body, via: null, what: 'term' })));
			}
		}

		terms.push(...decayTerms(me, (at) => [drawn(q, indicesOf(block, [], at))]));
		return { left: perTime(amount), terms, named, whole: terms.length ? sum(terms) : numberLayout(0) };
	};

	const clock = () => (taken.has('t') ? word('time') : letter('t'));
	const perTime = (amount) => frac(row(word('d'), amount), row(word('d'), clock()));

	/**
	 * What decay takes from something held per nuclide, and what grows into it
	 * from the nuclides that decay to it. None where the block has decay
	 * switched off or its nuclides do not decay.
	 *
	 * @param {object} me  the block, from `ownerOf`
	 * @param {(at: object) => object[]} held  what is held, as factors, read at
	 *   the indices of the owner it is given
	 */
	const decayTerms = (me, held) => {
		const along = me.block.handle_decay === false ? null : me.dims.find((d) => isDecayDim(lists, d, material));
		const { decays, pairs } = along ? decayOf(along) : { decays: false, pairs: [] };
		if (!decays) return [];
		const i = letterOf(along);
		const p = { ...letter('p'), of: 'parent' };
		const rate = (at) => ({ ...nameLayout({ base: 'λ' }, { below: [at] }), is: 'decay' });
		const terms = [{ sign: '−', body: product([rate(i), ...held(me)]), via: null, what: 'decay' }];
		if (pairs.length) {
			const parent = held({ ...me, letters: new Map([[family(along), p]]) });
			const share = { ...nameLayout({ base: 'b' }, { below: [relation('→', p, i)] }), is: 'share' };
			const over = relation('→', p, i);
			terms.push(inventoryUnit(project) === 'mol'
				? { sign: '+', body: big('∑', over, product([share, rate(p), ...parent])), via: null, what: 'ingrowth' }
				: { sign: '+', body: product([rate(i), big('∑', over, product([share, ...parent]))]), via: null, what: 'ingrowth' });
		}
		return terms;
	};

	// --- the two that solve more than one --------------------------------
	/**
	 * What a setting of a set of packages or of a far-field path is called in
	 * the equations of its block, at the block's own nuclide where each has a
	 * value of its own.
	 */
	const settingSymbol = (me, key) => {
		const [base, ...sub] = SETTING_SYMBOL[key] ?? [key];
		const along = PER_NUCLIDE.has(key) ? me.dims.filter((d) => !scenario(d)) : [];
		return nameLayout({ base, sub }, { below: along.map((d) => carried(d, me)) });
	};

	/**
	 * What a set of packages works out, each as `{left, right}`: what is
	 * intact, what is exposed, what is released, and how fast the packages
	 * fail. As ./wastepackage.js has them and ../sim/builder.js runs them, in
	 * the symbols of the block's settings.
	 */
	const packages = (q) => {
		const me = ownerOf(q);
		const way = failureOf(me.block);
		const held = (sup) => (at) => [{ ...drawn(q, indicesOf(me.block, [], at)), sup }];
		const [intact] = held('intact')(me);
		const [exposed] = held('exposed')(me);
		const h = call(letter('h'), [clock()]);
		const irf = settingSymbol(me, 'irf');
		const lost = settingSymbol(me, 'degradation_rate');
		const plus = (body) => ({ sign: '+', body });
		const less = (body) => ({ sign: '−', body });
		// Failing all at one time is a step and no rate: said in words beside it.
		const fails = way !== 'never' && way !== 'at';
		const change = (amount, terms, kept) => {
			const all = [...terms, ...decayTerms(me, kept)];
			return { left: perTime(amount), right: all.length ? sum(all) : numberLayout(0) };
		};
		const out = [change(intact, fails ? [less(product([h, intact]))] : [], held('intact'))];
		if (way === 'never') return out;
		out.push(change(exposed, [
			...(fails ? [plus(product([h, intact, fence(sum([plus(numberLayout(1)), less(irf)]))]))] : []),
			less(product([lost, exposed])),
		], held('exposed')));
		out.push({ left: self(me), right: sum([...(fails ? [plus(product([h, intact, irf]))] : []), plus(product([lost, exposed]))]) });
		if (!fails) return out;
		const from = settingSymbol(me, way === 'uniform' ? 'fail_from' : 'fail_start');
		const age = sum([plus(clock()), less(from)]);
		let rate;
		if (way === 'uniform') rate = frac(numberLayout(1), sum([plus(settingSymbol(me, 'fail_to')), less(clock())]));
		else if (way === 'exponential') rate = settingSymbol(me, 'fail_rate');
		else {
			const [life, shape] = [settingSymbol(me, 'fail_scale'), settingSymbol(me, 'fail_shape')];
			rate = product([frac(shape, life), { k: 'sup', base: fence(frac(age, life)), up: sum([plus(shape), less(numberLayout(1))]) }]);
		}
		out.push({ left: h, right: { k: 'cases', rows: [{ value: rate, when: relation('≥', clock(), from) }, { value: numberLayout(0), when: null }] } });
		return out;
	};

	/**
	 * What a far-field path solves, each as `{left, right}`: the water in the
	 * fracture, the water in the pores of the rock beside it, and what holds a
	 * nuclide back in each. In the symbols of its settings, over the travel
	 * time τ along the path and the depth x into the rock: the equations at the
	 * head of ./farfield-laplace.js, which the cells are an approximation of.
	 */
	const path = (q) => {
		const me = ownerOf(q);
		const along = me.dims.find((d) => isDecayDim(lists, d, material));
		const at = (base, sub) => (o) => nameLayout({ base, sub: [sub] }, { below: along ? [carried(along, o)] : [] });
		const [c, pore, Rf, Rm] = [at('c', 'f'), at('c', 'm'), at('R', 'f'), at('R', 'm')];
		const [tw, pe, aw, De] = ['tw', 'pe', 'aw', 'de_m'].map((key) => settingSymbol(me, key));
		const [tau, x, d] = [letter('τ'), letter('x'), word('∂')];
		const by = (of, over) => frac(row(d, of), row(d, over));
		const squared = (base) => ({ k: 'sup', base, up: numberLayout(2) });
		const twice = (of, over) => frac(row(squared(d), of), row(d, squared(over)));
		const plus = (body) => ({ sign: '+', body });
		const surface = me.block.surface ?? 'f';
		return [
			{
				left: product([Rf(me), by(c(me), clock())]),
				right: sum([
					{ sign: '−', body: by(c(me), tau) }, plus(product([frac(tw, pe), twice(c(me), tau)])),
					plus({ k: 'given', body: product([aw, De, by(pore(me), x)]), on: relation('=', x, numberLayout(0)) }),
					...decayTerms(me, (o) => [Rf(o), c(o)]),
				]),
			},
			{
				left: product([Rm(me), by(pore(me), clock())]),
				right: sum([plus(product([De, twice(pore(me), x)])), ...decayTerms(me, (o) => [Rm(o), pore(o)])]),
			},
			{ left: Rf(me), right: sum([plus(numberLayout(1)), plus(product([settingSymbol(me, 'kd_f'), aw]))]) },
			{ left: Rm(me), right: sum([plus(settingSymbol(me, 'eps_m')), plus(product([settingSymbol(me, 'rho_m'), settingSymbol(me, 'kd_m')]))]) },
			...(surface === 'aw' ? [] : [{
				left: aw,
				right: surface === 'aperture' ? frac(numberLayout(2), settingSymbol(me, 'aperture')) : frac(settingSymbol(me, 'f'), tw),
			}]),
		];
	};

	// --- what the letters are --------------------------------------------
	/**
	 * What a reader has to be told of the letters and symbols in some layouts,
	 * each as `{sign, text}`: a layout, and what it stands for. A letter is said
	 * to run over the first list it is seen on, which is the block's own.
	 */
	const legend = (layouts) => {
		const seen = new Map();
		const add = (key, sign, text) => { if (!seen.has(key)) seen.set(key, { sign, text }); };
		walk(layouts, (n) => {
			if (n.k === 'call' && n.name?.of) {
				add(`${family(n.name.of)}()`, n, `the one of ${n.name.of} that it belongs to`);
			} else if (n.k === 'letter' && n.of === 'parent') {
				add('parent', relation('→', n, letterOf(nuclides)), 'each nuclide that decays to it');
			} else if (n.k === 'letter' && n.of && lists.some((l) => l.name === n.of)) {
				add(family(n.of), letter(n.text), n.of);
			} else if (n.is === 'decay') {
				const plainly = { ...n, sub: [letterOf(nuclides)] };
				add('decay', plainly, 'the decay constant, ln 2 over the half-life');
			} else if (n.is === 'share') {
				add('share', n, 'the share of the decays of the one that lead to the other');
			} else if (n.is === 'term') {
				add('term', n, 'the dy/dt term, which is set for each index');
			} else if (n.shared === 'moles') {
				add('moles', n, 'what they hold together, in moles');
			}
		});
		// The letter of a grouping is explained by the group it is of.
		for (const key of [...seen.keys()]) if (seen.has(`${key}()`)) seen.delete(key);
		return [...seen.values()];
	};

	return {
		equation, ownerOf, definitions, rateOfChange, fluxOf, packages, path, settingSymbol, legend, letterOf, drawn, self, listOf, perIndex,
		/** Whether a kind of block has a value for each index of a list. */
		applies: (list, kind) => listApplies(listOf(list), kind),
	};
}

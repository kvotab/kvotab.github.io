/**
 * What an edit does beyond the block it is made in, what it refuses, and what
 * is taken from the hands that make it: locks and index lists reached from
 * elsewhere, the Inputs table through a spreadsheet, points of a table and
 * numbers read half-way.
 *
 *   node test/run.js "^edits: "
 *
 * What is to hold in every model is asked of models and edits made by chance,
 * from the same seeds every time: which edit reaches which block is not to be
 * thought out beforehand. What a name means is in ./names.js, what a flux has
 * from its two ends in ./givendims.js, a review and its lock in ./locks.js, the
 * Inputs table cell by cell in ./inputs.js. The windows themselves, with real
 * keys, are in resources/tests/site/test-chrome-kompartment-windows.py.
 */

import { readFileSync } from 'node:fs';
import * as ed from '../src/domain/edit.js';
import * as qa from '../src/domain/qa.js';
import { Project } from '../src/domain/project.js';
import { inputCells, inputList, placeInputs, readCells, setInput } from '../src/domain/inputs.js';
import { buildSystem } from '../src/sim/builder.js';
import { GraphEditor } from '../src/ui/graph.js';
import { renderIndexLists, selectIndexList } from '../src/ui/indexlists.js';
import { renderInspector } from '../src/ui/inspector.js';
import { checkText } from '../src/ui/jsoneditor.js';
import { openPDFEditor } from '../src/ui/pdfeditor.js';
import { readNumber } from '../src/ui/readnum.js';
import { toTSV } from '../src/ui/tableviews.js';
import { renderBlockTree } from '../src/ui/tree.js';
import { UndoStack } from '../src/ui/undo.js';
import { Part, onPage } from './asking.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`edits: ${name}`, fn]);
const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };
const json = (v) => JSON.stringify(v);
const same = (a, b, what) => assert(json(a) === json(b), `${what ?? 'not the same'}: ${json(a)} where ${json(b)} was expected`);
const refusal = (fn) => { try { fn(); } catch (e) { return e.message; } return null; };

/** Chance, the same for the same seed. */
function chance(seed) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6D2B79F5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const block = (m, name) => ed.findBlock(m, name).block;
const path = (b) => (b.system ? `${b.system}.${b.name}` : b.name);
const at = (list, index, values) => ({ index: { [list]: index }, ...values });

/** A model of these parts, with every shorthand of a file written out as the editor has it. */
function model(parts) {
	const m = ed.migrateKeys({
		name: 'Edited', ...structuredClone(parts),
		simulation: { start_time: 0, end_time: 10, output_points: 3, spacing: 'linear', time_unit: 'year', ...parts.simulation },
	});
	ed.materialiseShorthand(m);
	ed.syncDerivedUnits(m);
	return m;
}

/** Why it is no model that runs, or null: as it is read, and as it is built. */
const unread = (m) => refusal(() => new Project(structuredClone(m)));
const wrong = (m) => refusal(() => buildSystem(new Project(structuredClone(m))));

/** Approves and locks these blocks, with the review switched on. */
function lock(m, ...names) {
	qa.setEnabled(m, true);
	for (const name of names) {
		qa.record(block(m, name), { status: 'approved', reviewer: 'A. Reviewer', at: '2026-12-27T00:00:00Z' });
		assert(qa.setLocked(block(m, name), true), `${name} could not be locked`);
	}
	return m;
}

// --- a page to draw the panels on ------------------------------------------------------

/** An element with what the panels ask of one beyond a part of a window: its place among others, and the choice that a list of choices stands on. */
class Element extends Part {
	constructor(tag) {
		super(tag);
		const names = () => this.className.split(' ').filter(Boolean);
		this.classList.contains = (name) => names().includes(name);
		this.classList.remove = (...gone) => { this.className = names().filter((n) => !gone.includes(n)).join(' '); };
		this.classList.toggle = (name, on = !names().includes(name)) => { this.classList.remove(name); if (on) this.classList.add(name); };
	}

	taken(kids) {
		return kids.filter((k) => k != null).map((k) => Object.assign(typeof k === 'object' ? k : { nodeType: 3, textContent: String(k) }, { parentElement: this }));
	}

	append(...kids) { this.kids.push(...this.taken(kids)); }

	prepend(...kids) { this.kids.unshift(...this.taken(kids)); }

	replaceChildren(...kids) { this.kids = this.taken(kids); }

	after(...kids) { const { parentElement: up } = this; up.kids.splice(up.kids.indexOf(this) + 1, 0, ...up.taken(kids)); }

	querySelector(name) { return /^\.[\w-]+$/.test(name) ? this.all(name.slice(1))[0] ?? null : null; }

	getContext() { return null; }

	contains(node) { return this.every.includes(node); }

	scrollIntoView() {}

	/** Every element in it, itself first. */
	get every() { return [this, ...this.kids.flatMap((k) => k.every ?? [])]; }

	get value() {
		if (this.tagName !== 'SELECT') return this.typed ?? '';
		const options = this.kids.filter((k) => k.tagName === 'OPTION');
		return (options.find((k) => k.selected) ?? options[0])?.value ?? '';
	}

	set value(text) {
		if (this.tagName !== 'SELECT') this.typed = text;
		else for (const k of this.kids) k.selected = k.value === text;
	}
}
const onScreen = (run) => onPage(run, { make: (tag) => new Element(tag) });
/** Types into a box a key at a time, over what was there, and leaves it. */
const type = (box, text) => {
	for (let k = Math.min(1, text.length); k <= text.length; k++) { box.value = text.slice(0, k); box.fire('input'); }
	box.fire('change');
};
const isBox = (n) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(n.tagName);

// --- a lock reached from elsewhere ------------------------------------------------------

/** A column of soil under a lake, with a well; what evaporates is kept to the shallow ones. */
const soil = () => model({
	index_lists: [
		{ name: 'Contaminants', for_contaminants: true, indices: ['I-129', 'Water'] },
		{ name: 'Radionuclides', for_nuclides: true, sub_set_of: 'Contaminants', indices: ['I-129'] },
		{ name: 'Object', indices: ['a', 'b', 'c'] },
		{ name: 'Shallow', sub_set_of: 'Object', indices: ['a', 'b'] },
		{ name: 'Climate', for_scenarios: true, indices: ['warm', 'cold'] },
	],
	systems: ['Soil'], transports: ['Soil'],
	compartments: [
		{ name: 'Lake', index_lists: ['Object'], initial: '10', unit: 'kg' },
		{ name: 'Well', index_lists: [], initial: '0', unit: 'kg' },
		{ name: 'Pool', index_lists: ['Contaminants'], initial: '1' },
		{ name: 'Fuel', index_lists: ['Radionuclides'], initial: '1', unit: 'Bq' },
		{
			system: 'Soil', name: 'Begin', transport: 'begin', initial: '1', unit: 'kg', index_lists: ['Object'],
			entries: [at('Object', 'b', { initial: '50' }), at('Object', 'c', { initial: '70' })],
		},
		{ system: 'Soil', name: 'End', transport: 'end', initial: '0', unit: 'kg', index_lists: ['Object'] },
	],
	expressions: [{ system: 'Soil', name: 'N', transport: 'number', equation: '3', index_lists: [] }],
	transfers: [
		{ system: 'Soil', name: 'Down', from: 'Soil.Begin', to: 'Soil.End', rate: '0.2', index_lists: ['Object'] },
		{ name: 'In', from: 'Lake', to: 'Soil.Begin', rate: '0.02', index_lists: ['Object'] },
		{ name: 'Dries', from: 'Lake', to: null, rate: '0.1', index_lists: ['Shallow'], entries: [at('Shallow', 'b', { rate: '0.3' })] },
		{ name: 'Turns', from: 'Lake', to: null, rate: '0.1', index_lists: ['Object', 'Climate'], entries: [at('Climate', 'cold', { rate: '0' })] },
		{ name: 'Leaves', from: 'Fuel', to: null, rate: '1e3', multiply_by_donor: false, index_lists: ['Radionuclides'] },
	],
});

/** What reaches a block without being made in it: [what, the block, the edit]. */
const FROM_ELSEWHERE = [
	['an arrow from the end of a transport to a block of no list', 'Soil.Begin', (m) => ed.addTransfer(m, 'Soil.End', 'Well')],
	['the unit of its donor', 'Leaves', (m) => ed.updateBlock(m, 'Fuel', { unit: 'mol' })],
	['the lists of its donor', 'Dries', (m) => ed.setBlockDimensions(m, 'Lake', [])],
	['the unit of a material', 'Pool', (m) => ed.setMaterialUnit(m, 'Water', 'Bq')],
	['the unit of the inventory', 'Fuel', (m) => ed.setDecayUnit(m, 'mol')],
	['the unit of the inventory, by way of its donor', 'Leaves', (m) => ed.setDecayUnit(m, 'mol')],
	['which list the scenarios are', 'Turns', (m) => ed.setScenarioList(m, 'Climate', false)],
	['what a list is a part of', 'Turns', (m) => ed.setListRole(m, 'Climate', 'sub_set', 'Object')],
];

test('a locked block is held against what follows from an edit made elsewhere, before anything of it is made', () => {
	same(wrong(soil()), null, 'the model of this test');
	for (const [what, name, edit] of FROM_ELSEWHERE) {
		const m = lock(soil(), name);
		const was = json(m);
		same(refusal(() => edit(m)), `'${name}' is locked, and this would change it. Unlock it in its settings first.`, what);
		same(json(m), was, `${what}, refused, and the model`);
		// It is that block it comes to, and with another one locked it is done.
		const free = lock(soil(), 'Soil.N');
		const before = qa.stamp(block(free, name));
		edit(free);
		ed.syncDerivedUnits(free);
		assert(qa.stamp(block(free, name)) !== before, `${what}: ${name} is as it was, so the lock had nothing to hold`);
	}
});

// --- models and edits by chance --------------------------------------------------------

const indices = (...names) => names.map((name) => ({ name, enabled: true }));
/** A catalogue and a list, each with parts of which some lie within others, a grouping, and two that stand alone. */
const LISTS = [
	{ name: 'Contaminants', for_contaminants: true, indices: indices('Cs-137', 'I-129', 'Ra-226', 'Water') },
	{ name: 'Radionuclides', for_nuclides: true, sub_set_of: 'Contaminants', indices: indices('Cs-137', 'I-129', 'Ra-226') },
	{ name: 'Mobile', sub_set_of: 'Contaminants', indices: indices('Cs-137', 'I-129') },
	{ name: 'Object', indices: indices('a', 'b', 'c', 'd') },
	{ name: 'Wet', sub_set_of: 'Object', indices: indices('a', 'b') },
	{ name: 'Dry', sub_set_of: 'Object', indices: indices('c', 'd') },
	{ name: 'Shore', sub_set_of: 'Object', indices: indices('a') },
	{ name: 'Kind', indices: indices('x', 'y'), mapping: { to: 'Object', pairs: [['x', 'a'], ['x', 'b'], ['y', 'c'], ['y', 'd']].map(([from, to]) => ({ from, to })) } },
	{ name: 'Site', indices: indices('p', 'q', 'a') },
	{ name: 'Climate', indices: indices('warm', 'cold') },
];
const SYSTEMS = ['', '', '', 'A', 'A.B', 'E'];
const ON = [[], ['Object'], ['Wet'], ['Radionuclides'], ['Mobile'], ['Object', 'Radionuclides'], ['Wet', 'Mobile'], ['Site'], ['Kind']];
/** The parts of a list that a flux may be kept to. */
const PARTS = { Object: ['Object', 'Wet', 'Dry'], Wet: ['Wet', 'Shore', 'Shore'], Radionuclides: ['Radionuclides', 'Mobile', 'Mobile'] };

/** A model that builds: boxes over these lists with values of their own at some indices, and what hangs on them. */
function byChance(r) {
	const pick = (list) => list[Math.floor(r() * list.length)];
	const m = model({ index_lists: LISTS, systems: ['A', 'A.B', 'E'], compartments: [], transfers: [], parameters: [], expressions: [], index_reductions: [], block_reductions: [] });
	const own = (dims, key) => ed.indexCombinations(m, dims).filter(() => dims.length && r() < 0.4).map((index) => ({ index: { ...index }, [key]: `${1 + Math.floor(r() * 9)}` }));
	const make = (kind, name, dims, rest) => {
		const system = pick(SYSTEMS);
		m[kind].push({ name, ...(system ? { system } : {}), index_lists: [...dims], ...rest });
		return m[kind].at(-1);
	};
	for (let i = 0; i < 4; i++) {
		const dims = pick([...ON, ['Wet'], ['Radionuclides'], ['Wet', 'Radionuclides'], ['Wet', 'Radionuclides']]);
		make('compartments', `C${i}`, dims, { unit: 'Bq', initial: '1', entries: own(dims, 'initial') });
	}
	for (let i = 0; i < 3; i++) { const dims = pick(ON); make('parameters', `K${i}`, dims, { unit: 'm', value: 1, entries: own(dims, 'value').map((e) => ({ ...e, value: +e.value })) }); }
	for (let i = 0; i < 2; i++) { const of = pick([...m.compartments, ...m.parameters]); make('expressions', `X${i}`, of.index_lists, { equation: `${path(of)} * 2`, entries: [] }); }
	for (let i = 0; i < 4; i++) {
		const [from, to] = [pick(m.compartments), pick([...m.compartments, null])];
		const was = structuredClone(m.transfers);
		if (from === to || refusal(() => ed.addTransfer(m, path(from), to && path(to), { name: `T${i}`, rate: '0.1' }))) continue;
		const flux = m.transfers.at(-1);
		if (unread(m)) { m.transfers = was; continue; }
		if (r() < 0.8) flux.index_lists = flux.index_lists.map((l) => pick(PARTS[l] ?? [l]));
		flux.entries = own(flux.index_lists, 'rate');
	}
	const over = pick([...m.compartments, ...m.parameters]);
	if (over.index_lists.length) make('index_reductions', 'Sum', over.index_lists.slice(1), { operation: 'sum', target: path(over), over: over.index_lists[0] });
	make('block_reductions', 'Both', over.index_lists, { operation: 'sum', targets: [path(over)] });
	if (r() < 0.5) ed.addTransport(m, { name: 'Col', parent: pick(['', 'A']) });
	ed.syncDerivedUnits(m);
	return m;
}

const names = (m) => ed.allBlocks(m).map(path);
const LISTED = LISTS.map((l) => l.name);
const listed = (m, pick) => pick(ed.indexLists(m).filter((l) => !l.derived));
const within = (list) => (list.indices.length ? list.indices.map((i) => i.name) : ['none']);
/** The edits of the indices of a list, with arguments that may or may not do. */
const OF_INDICES = {
	addIndex: (m, pick) => { const l = listed(m, pick); return [l.name, pick(['Tc-99', ...within(ed.indexLists(m).find((x) => x.name === l.sub_set_of) ?? l)])]; },
	removeIndex: (m, pick) => { const l = listed(m, pick); return [l.name, pick(within(l))]; },
	setIndexEnabled: (m, pick) => { const l = listed(m, pick); return [l.name, pick(within(l)), pick([true, false, false])]; },
};
/** And of the lists themselves. */
const OF_LISTS = {
	...OF_INDICES,
	setListRole: (m, pick) => [pick(['Shore', 'Wet', 'Dry', 'Mobile', 'Object', 'Kind', 'Site', 'Climate', 'Radionuclides']), pick(['plain', 'sub_set', 'mapping']), pick([...LISTED, null])],
	setMappedIndex: (m, pick) => ['Kind', pick(['a', 'b', 'c', 'd']), pick(['x', 'y', null])],
	setScenarioList: (m, pick) => [pick(['Site', 'Climate', 'Object', 'Wet', 'Shore']), pick([true, false])],
	renameIndex: (m, pick) => { const l = listed(m, pick); return [l.name, pick(within(l)), pick(['Tc-99', 'Cs-134'])]; },
	renameIndexList: (m, pick) => [pick(LISTED), pick(['Place', 'Object'])],
};
/** What a list is, of those that a flux is kept to or is kept to a part of, and which of them are the scenarios. */
const OF_ROLES = {
	setListRole: (m, pick) => [pick(['Shore', 'Wet', 'Wet', 'Mobile', 'Object']), pick(['plain', 'sub_set', 'mapping']), pick(['Site', 'Object', 'Climate', null])],
	setScenarioList: (m, pick) => [pick(['Object', 'Wet', 'Shore', 'Climate']), pick([true, true, false])],
};
/** And of all the rest. */
const OF_BLOCKS = {
	addTransfer: (m, pick) => [pick(names(m)), pick([...names(m), null])],
	addSource: (m, pick) => [{ to: pick(names(m)), rate: '1' }],
	addTransport: (m, pick) => [{ name: 'Row', parent: pick(['', 'A', 'E']) }],
	updateBlock: (m, pick) => [pick(names(m)), pick([{ unit: 'kg' }, { rate: '2' }, { multiply_by_donor: false }])],
	setEntryValue: (m, pick) => [pick(names(m)), pick([{ Object: 'a' }, { Wet: 'b' }, { Mobile: 'I-129' }]), pick(['value', 'initial', 'rate']), 7],
	setBlockDimensions: (m, pick) => [pick(names(m)), pick([...ON, ['Object', 'Mobile'], ['Dry']])],
	setConnectionEnd: (m, pick) => [pick(names(m)), pick(['from', 'to']), pick([...names(m), null])],
	setReductionTarget: (m, pick) => [pick(['Sum', 'Both']), pick(names(m))],
	setMaterialUnit: (m, pick) => [pick(['Water', 'I-129']), pick(['Bq', 'g'])],
	setDecayUnit: (m, pick) => [pick(['mol', 'Bq'])],
	renameBlock: (m, pick) => [pick(names(m)), pick(['C1', 'K0', 'New'])],
	deleteBlocks: (m, pick) => [[pick(names(m)), pick(names(m))]],
	moveSelection: (m, pick) => [[pick(names(m)), pick(['A', 'A.B', 'E'])], pick(['', 'A', 'A.B', 'E'])],
	moveIntoNewSystem: (m, pick) => [[pick(names(m)), pick(names(m))], pick(['Sub', 'A'])],
	renameSystem: (m, pick) => [pick(['A', 'A.B', 'E']), pick(['E', 'New'])],
	moveSystem: (m, pick) => [pick(['A', 'A.B', 'E']), pick(['', 'A', 'E'])],
	deleteSystem: (m, pick) => [pick(['A', 'A.B', 'E', 'Col']), { contents: pick(['move', 'delete']) }],
};

/**
 * Makes an edit by chance of a model, and settles it as the editor does.
 * @returns {{name: string, args: any[], said: string|null}} `said` where it was refused
 */
function edited(m, edits, r) {
	const pick = (list) => list[Math.floor(r() * list.length)];
	const name = pick(Object.keys(edits));
	const args = edits[name](m, pick);
	try { ed[name](m, ...args); } catch (e) {
		assert(e instanceof ed.EditError, `${name}(${json(args)}): ${e.stack}`);
		return { name, args, said: e.message };
	}
	return { name, args, said: null };
}

test('whatever edit is made, it is refused and the model is as it was, or it is made and every locked block is as it was', () => {
	const n = { held: 0, refused: 0, made: 0 };
	for (let seed = 1; seed <= 70; seed++) {
		const r = chance(seed);
		let m = byChance(r);
		lock(m, ...names(m).filter(() => r() < 0.25));
		for (let step = 0; step < 14; step++) {
			const was = json(m);
			const copies = qa.lockedCopies(m);
			const { name, args, said } = edited(m, r() < 0.4 ? OF_LISTS : OF_BLOCKS, r);
			const about = `model ${seed}, edit ${step}, ${name}(${json(args)})`;
			if (said != null) {
				assert(json(m) === was, `${about}: refused, and the model is another`);
				n[/ locked, and this would change /.test(said) ? 'held' : 'refused'] += 1;
				continue;
			}
			// A value typed in a locked block itself is put back, and the rest of the edit stands.
			qa.restoreLocked(m, copies);
			ed.syncDerivedUnits(m);
			same(qa.touchedLocks(m, copies), [], `${about}: locked, and another`);
			n.made += 1;
			if (unread(m)) m = JSON.parse(was);
		}
	}
	assert(n.held > 50 && n.refused > 200 && n.made > 300, `chance has met too little: ${json(n)}`);
});

/** The boxes at the two ends of a flux, by the lists they are over; null for the outside. */
const endsOf = (m, flux) => [flux.from, flux.to].map((end) => (end == null ? null : block(m, end).index_lists));

test('an edit of the lists leaves a flux the lists it was given, wherever its ends are over the same ones as before', () => {
	const n = { made: 0, own: 0, apart: 0 };
	for (let seed = 101; seed <= 160; seed++) {
		const r = chance(seed);
		let m = byChance(r);
		for (let step = 0; step < 12; step++) {
			const was = json(m);
			const before = JSON.parse(was);
			const { name, args, said } = edited(m, [OF_INDICES, OF_INDICES, OF_LISTS, OF_ROLES, OF_ROLES][Math.floor(r() * 5)], r);
			const about = `model ${seed}, edit ${step}, ${name}(${json(args)})`;
			if (said != null) { assert(json(m) === was, `${about}: refused, and the model is another`); continue; }
			ed.syncDerivedUnits(m);
			n.made += 1;
			// What was called something else is looked at under its new name.
			const called = (l) => (name === 'renameIndexList' && l === args[0] ? args[1] : l);
			for (const flux of m.transfers) {
				const old = before.transfers.find((t) => path(t) === path(flux));
				const [then, now] = [endsOf(before, old).map((d) => d?.map(called) ?? null), endsOf(m, flux)];
				if (json(then) !== json(now)) continue;
				same(flux.index_lists, old.index_lists.map(called), `${about}: the lists of ${path(flux)}, between ${json(now)}`);
				if (old.index_lists.some((l) => !then.some((d) => d?.includes(called(l))))) n.own += 1;
			}
			// A value is at an index of a list of its block, and nowhere else.
			for (const { block: b } of ['compartments', 'parameters', 'transfers'].flatMap((kind) => m[kind].map((b) => ({ block: b })))) {
				for (const e of b.entries ?? []) {
					for (const [list, i] of Object.entries(e.index)) {
						assert(b.index_lists.includes(list) && ed.indexLists(m).find((l) => l.name === list).indices.some((x) => x.name === i),
							`${about}: ${path(b)}, over ${json(b.index_lists)}, keeps a value at ${list} = ${i}`);
					}
				}
			}
			// With a part and the whole that no longer cover one another, the model says so and which. Another thing made of a list may leave any block without sense.
			const why = wrong(m);
			if (!why) continue;
			n.apart += why.includes('does not cover every index of') ? 1 : 0;
			assert(!Object.hasOwn(OF_INDICES, name) || why.includes('does not cover every index of'), `${about}: ${why}`);
			m = JSON.parse(was);
		}
	}
	assert(n.made > 250 && n.own > 100 && n.apart > 2, `chance has met too little: ${json(n)}`);
});

// --- what an index list is made of ------------------------------------------------------

/** Lakes, a part of them, their kinds and their sites, with a value at some indices of each and an outflow kept to the wet ones. */
const lakes = () => model({
	index_lists: [
		{ name: 'Object', indices: ['a', 'b', 'c'] },
		{ name: 'Wet', sub_set_of: 'Object', indices: ['a', 'b'] },
		{ name: 'Kind', indices: ['x', 'y'], mapping: { to: 'Object', pairs: [{ from: 'x', to: 'a' }, { from: 'x', to: 'b' }, { from: 'y', to: 'c' }] } },
		{ name: 'Site', indices: ['a', 'c', 'n'] },
		{ name: 'Region', indices: ['north', 'south'] },
	],
	systems: ['A', 'B'],
	compartments: [
		{ name: 'Lake', index_lists: ['Object'], initial: '100' },
		{ name: 'Field', system: 'A', index_lists: ['Region'], initial: '1' },
		{ name: 'Field', system: 'B', index_lists: ['Region'], initial: '1' },
	],
	transfers: [{ name: 'Loss', from: 'Lake', to: null, rate: '0.1', index_lists: ['Wet'] }],
	parameters: [
		{ name: 'q', value: 1, index_lists: ['Site'], entries: [at('Site', 'n', { value: 5 }), at('Site', 'a', { value: 7 })] },
		{ name: 'k', value: 1, index_lists: ['Kind'], entries: [at('Kind', 'x', { value: 2 }), at('Kind', 'y', { value: 3 })] },
	],
});
const list = (m, name) => ed.indexLists(m).find((l) => l.name === name);
const inIt = (m, name) => list(m, name).indices.map((i) => i.name).join('');
const values = (m, name) => block(m, name).entries.map((e) => [...Object.values(e.index), e.value]);

test('a list that others are made from is made from no other, and one that a flux is kept to stays the part it is', () => {
	for (const [what, args, why] of [
		['a list with a part', ['Object', 'sub_set', 'Site'], "'Wet' is defined from 'Object', so 'Object' cannot itself be defined from another list."],
		['a list with a part, as a grouping', ['Object', 'mapping', 'Region'], "'Wet' is defined from 'Object', so 'Object' cannot itself be defined from another list."],
		['the part of a flux, as a list of its own', ['Wet', 'plain'], "'Loss' is kept to 'Wet' as a part of 'Object', and would come to act on all of it. Change its index lists first."],
		['the part of a flux, as a part of another', ['Wet', 'sub_set', 'Site'], "'Loss' is kept to 'Wet' as a part of 'Object', and would come to act on all of it. Change its index lists first."],
		['the part of a flux, as a grouping', ['Wet', 'mapping', 'Object'], "'Loss' is kept to 'Wet' as a part of 'Object', and would come to act on all of it. Change its index lists first."],
	]) {
		const m = lakes();
		const was = json(m);
		same(refusal(() => ed.setListRole(m, ...args)), why, what);
		same(json(m), was, `${what}, refused, and the model`);
	}
	// A grouping alone is as good a reason as a part.
	const m = lakes();
	m.index_lists = m.index_lists.filter((l) => l.name !== 'Wet');
	m.transfers = [];
	same(refusal(() => ed.setListRole(m, 'Object', 'sub_set', 'Site')), "'Kind' is defined from 'Object', so 'Object' cannot itself be defined from another list.");
	// And with nothing kept to it, a part may become a list of its own.
	const n = lakes();
	ed.setBlockDimensions(n, 'Loss', ['Object']);
	ed.setListRole(n, 'Wet', 'plain');
	same([list(n, 'Wet').sub_set_of, inIt(n, 'Wet'), wrong(n)], [undefined, 'ab', null]);
});

test('a list made a part of another keeps the indices that one has, and the values at those', () => {
	const m = lakes();
	ed.setListRole(m, 'Site', 'sub_set', 'Object');
	same([inIt(m, 'Site'), values(m, 'q')], ['ac', [['a', 7]]]);
	same(wrong(m), null);
	// One with none of them is left empty, with no value at an index that is not there.
	const n = lakes();
	ed.setBlockDimensions(n, 'k', ['Region']);
	block(n, 'k').entries = [at('Region', 'north', { value: 4 })];
	ed.setListRole(n, 'Region', 'sub_set', 'Object');
	same([inIt(n, 'Region'), values(n, 'k')], ['', []]);
});

test('an index goes from a grouping with what was grouped under it, and a part of a list has the indices of the list only', () => {
	const m = lakes();
	ed.removeIndex(m, 'Kind', 'x');
	same([inIt(m, 'Kind'), list(m, 'Kind').mapping.pairs, values(m, 'k')], ['y', [{ from: 'y', to: 'c' }], [['y', 3]]]);
	same(wrong(m), null);
	const was = json(m);
	same(refusal(() => ed.addIndex(m, 'Wet', 'z')), "'z' is not in 'Object', which 'Wet' is a sub-set of. Add it there first.");
	same(json(m), was, 'refused, and the model');
	ed.addIndex(m, 'Object', 'z');
	ed.addIndex(m, 'Wet', 'z');
	same([inIt(m, 'Object'), inIt(m, 'Wet'), wrong(m)], ['abcz', 'abz', null]);
});

test('a list that a file gives no indices is an empty one, which can be filled, renamed and taken away', () => {
	const bare = () => model({ index_lists: [{ name: 'Object' }, { name: 'Wet', sub_set_of: 'Object' }], parameters: [{ name: 'k', value: 1, index_lists: [] }] });
	const m = bare();
	same([list(m, 'Object').indices, list(m, 'Wet').indices], [[], []]);
	ed.addIndex(m, 'Object', 'a');
	ed.addIndex(m, 'Wet', 'a');
	ed.renameIndexList(m, 'Object', 'Place');
	ed.renameIndex(m, 'Place', 'a', 'b');
	same([inIt(m, 'Place'), inIt(m, 'Wet'), list(m, 'Wet').sub_set_of, wrong(m)], ['b', 'b', 'Place', null]);
	ed.deleteIndexList(m, 'Wet');
	ed.setListRole(bare(), 'Wet', 'mapping', 'Object');
	same(ed.indexLists(m).filter((l) => l.name === 'Wet'), []);
});

test('two blocks of one name in two sub-systems are two of those that a list is for', () => {
	const m = lakes();
	same(ed.indexListUsers(m, 'Region'), ['A.Field', 'B.Field']);
	same(refusal(() => ed.deleteIndexList(m, 'Region')), "'Region' is still used by A.Field, B.Field. Remove it from those first.");
});

test('which list a list is made from is asked before anything goes, unless one alone has all its indices', () => onScreen(() => {
	/** Opens a list, and gives its two boxes, what is said, and how often the model was changed. */
	const open = (m, name) => {
		const host = new Element('div');
		const seen = { said: [], changes: 0 };
		selectIndexList(name);
		renderIndexLists(host, m, { onChange: () => { seen.changes += 1; }, onStatus: (text) => seen.said.push(String(text?.message ?? text)) });
		const [[kind], [of]] = [host.all('ix-role-kind'), host.all('ix-role-of')];
		return Object.assign(seen, { of, choose: (box, value) => { box.value = value; box.fire('change'); }, kind });
	};
	// Two lists have what is in it: nothing is done until one of them is said.
	const m = lakes();
	ed.addIndexList(m, { name: 'Pair', indices: ['a', 'c'] });
	const was = json(m);
	let panel = open(m, 'Pair');
	panel.choose(panel.kind, 'sub_set');
	same([json(m) === was, panel.changes, panel.of.hidden, panel.of.value], [true, 0, false, ''], 'a part of a list not yet said');
	same(panel.of.kids[0].textContent, 'choose a list…');
	panel.choose(panel.of, 'Object');
	same([list(m, 'Pair').sub_set_of, inIt(m, 'Pair'), panel.changes, panel.said], ['Object', 'ac', 1, []]);
	// One with an index that none of them has: what goes is said, and how many values with it.
	const n = lakes();
	panel = open(n, 'Site');
	panel.choose(panel.kind, 'sub_set');
	same([inIt(n, 'Site'), panel.changes], ['acn', 0], 'before a list is said');
	panel.choose(panel.of, 'Object');
	same([inIt(n, 'Site'), values(n, 'q'), panel.said], ['ac', [['a', 7]], ['1 index of Site is not in Object and went, with 1 value. One undo takes it back.']]);
	// One alone has all of them: that is the one.
	const o = lakes();
	ed.addIndexList(o, { name: 'Few', indices: ['b'] });
	panel = open(o, 'Few');
	panel.choose(panel.kind, 'sub_set');
	same([list(o, 'Few').sub_set_of, inIt(o, 'Few'), panel.changes, panel.said], ['Object', 'b', 1, []]);
	// Refused: said, and the boxes are as they were.
	const p = lakes();
	panel = open(p, 'Wet');
	panel.choose(panel.kind, 'plain');
	same([panel.kind.value, panel.of.value, panel.of.hidden, panel.changes, /^'Loss' is kept to 'Wet'/.test(panel.said[0])], ['sub_set', 'Object', false, 0, true]);
}));

// --- a function, and a block that is switched off ---------------------------------------

test('a function has no index lists, whatever a file gives it, and an approval of one with such a list is of the same function', () => {
	const m = model({
		index_lists: [{ name: 'Contaminants', for_contaminants: true, indices: ['I-129'] }, { name: 'Radionuclides', for_nuclides: true, sub_set_of: 'Contaminants', indices: ['I-129'] }],
		compartments: [{ name: 'C', initial: 'Mix(1)', index_lists: ['Radionuclides'] }],
		functions: [
			{ name: 'Mix', parameters: ['x'], equation: 'x + 1', index_lists: ['Radionuclides'] },
			{ name: 'Two', parameters: ['x'], equation: 'x * 2', index_lists: [] },
			{ name: 'Late', parameters: ['x'], equation: 'x * 3' },
		],
	});
	same(m.functions.map((f) => [f.name, 'index_lists' in f, ed.effectiveDims(m, f)]), [['Mix', false, []], ['Two', false, []], ['Late', false, []]]);
	same([ed.effectiveDims(m, { ...m.functions[0], index_lists: ['Radionuclides'] }), ed.indexListUsers(m, 'Radionuclides'), wrong(m)], [[], ['C'], null]);
	// Approved in a file that has the list, or none, in what was approved.
	const approved = (f, index_lists) => ({ ...f, qa: { status: 'approved', stamp: qa.stamp(index_lists ? { ...f, index_lists } : f), history: [] } });
	qa.setEnabled(m, true);
	m.functions = [approved(m.functions[0], ['Radionuclides']), approved(m.functions[1], []), approved(m.functions[2])];
	// Of one that is another function since, nothing is made good; nor is a list that the model does not have a reason.
	m.functions.push({ ...approved(m.functions[0], ['Radionuclides']), name: 'Mixed' }, { ...approved({ name: 'Odd', parameters: ['x'], equation: 'x' }, ['Nowhere']) });
	qa.renewStamps(m);
	const states = qa.statuses(m);
	same(m.functions.map((f) => [f.name, states.get(f.name).state]), [['Mix', 'approved'], ['Two', 'approved'], ['Late', 'approved'], ['Mixed', 'stale'], ['Odd', 'stale']]);
	// And from then on a change of it ends the approval.
	m.functions[0].equation = 'x + 2';
	same(qa.statuses(m).get('Mix').state, 'stale');
});

test('whatever reads a block that is switched off is told that it is off, and not that there is none', () => {
	const off = { enabled: false };
	const reads = [
		['an equation', { expressions: [{ name: 'R', equation: 'q * 2' }] }, 'q'],
		['one index of an equation', { expressions: [{ name: 'R', equation: '1', index_lists: ['L'], entries: [at('L', 'a', { equation: 'q' })] }] }, 'q'],
		['a rate', { transfers: [{ name: 'R', from: 'C', to: null, rate: 'q' }] }, 'q'],
		['a function', { functions: [{ name: 'f', parameters: ['x'], equation: 'x * q' }], expressions: [{ name: 'R', equation: 'f(1)' }] }, 'q'],
		['an aggregate', { block_reductions: [{ name: 'R', operation: 'sum', targets: ['on', 'q'] }] }, 'q'],
		['an aggregate of fluxes', { block_reductions: [{ name: 'R', operation: 'sum', targets: ['Out'] }] }, 'Out'],
		['an index operation', { index_reductions: [{ name: 'R', operation: 'sum', target: 'wide', over: 'L' }] }, 'wide'],
		['an index operation from another sub-system', { index_reductions: [{ name: 'R', system: 'A', operation: 'sum', target: 'wide', over: 'L' }] }, 'wide'],
		['the largest so far', { min_maxes: [{ name: 'R', target: 'q' }] }, 'q'],
		['a mean', { running_means: [{ name: 'R', target: 'q' }] }, 'q'],
		['a delay', { delays: [{ name: 'R', target: 'q', delay: '1' }] }, 'q'],
		['a trigger', { triggers: [{ name: 'R', first: 'q', second: '5' }] }, 'q'],
		['an amount to begin with', { compartments: [{ name: 'R', initial: 'q' }] }, 'q'],
		['an event that moves into it', { events: [{ name: 'R', at: '2', actions: [{ kind: 'move', from: 'C', to: 'D', fraction: '1' }] }] }, 'D'],
		['an event that moves out of it', { events: [{ name: 'R', at: '2', actions: [{ kind: 'move', from: 'D', to: 'C', fraction: '1' }] }] }, 'D'],
		['an event that breaks what it holds', { events: [{ name: 'R', at: '2', actions: [{ kind: 'fail', block: 'W', fraction: '1' }] }] }, 'W'],
	];
	for (const [what, more, name] of reads) {
		const parts = {
			index_lists: [{ name: 'L', indices: ['a', 'b'] }], systems: ['A'],
			waste_packages: [{ name: 'W', index_lists: [], packages: 10, inventory: '1', irf: '0.01', degradation_rate: '1e-3', failure: 'never', ...off }],
			parameters: [{ name: 'q', value: 2, ...off }, { name: 'on', value: 2 }, { name: 'wide', value: 2, index_lists: ['L'], ...off }],
			...more, transfers: [{ name: 'Out', from: 'C', to: null, rate: '1', ...off }, ...(more.transfers ?? [])],
			compartments: [{ name: 'C', initial: '1' }, { name: 'D', initial: '1', ...off }, ...(more.compartments ?? [])],
		};
		const said = wrong(model(parts));
		assert(said?.includes(`'${name}' is disabled`) && said.includes(`Enable '${name}'`) && !/not a block/.test(said), `${what}: ${said}`);
		// Switched on, it is read; and one that is nowhere is what the other words are for.
		const on = model(parts);
		for (const b of [...on.parameters, ...on.transfers, ...on.compartments, ...on.waste_packages]) delete b.enabled;
		same(wrong(on), null, what);
	}
	const none = model({ compartments: [{ name: 'C', initial: '1' }], block_reductions: [{ name: 'R', operation: 'sum', targets: ['gone'] }] });
	assert(/'gone' is not a block in this model/.test(wrong(none)), wrong(none));
});

// --- the Inputs table through a spreadsheet ---------------------------------------------

/** Numbers of every size and shape, in blocks of which some differ in a capital alone. */
function numbers(r) {
	const pick = (l) => l[Math.floor(r() * l.length)];
	const number = () => +((1 + 9 * r()) * 10 ** Math.floor(24 * r() - 12)).toPrecision(pick([1, 2, 3, 5, 8]));
	const spread = () => (r() < 0.4 ? { pdf: { kind: 'unif', params: { min: 1, max: 2 } } } : {});
	const m = model({ index_lists: [{ name: 'Object', indices: ['a', 'b', 'c'] }, { name: 'Site', indices: ['n', 's'] }], systems: ['A'], parameters: [], compartments: [] });
	for (const [name, system] of [['k'], ['K'], ['Kd'], ['kd'], ['q', 'A'], ['Q', 'A'], ['q']]) {
		if (r() < 0.2) continue;
		const dims = pick([[], ['Object'], ['Object', 'Site']]);
		m.parameters.push({
			name, ...(system ? { system } : {}), value: number(), ...(r() < 0.7 ? { unit: pick(['m^3/kg', '1/year', 'm']) } : {}),
			...(r() < 0.3 ? { comment: 'as measured,\n"twice"' } : {}), ...spread(), index_lists: dims,
			entries: ed.indexCombinations(m, dims).filter(() => dims.length && r() < 0.5).map((index) => ({ index: { ...index }, value: number(), ...spread() })),
		});
	}
	for (const name of ['c', 'C', 'Soil']) m.compartments.push({ name, index_lists: [], initial: pick([String(number()), number().toExponential(), '3.0e12', 'q', '0']) });
	return m;
}

/** What a spreadsheet makes of a number, as it is shown there and copied from there. */
const SHOWN = [
	(n, text) => text,
	(n) => n.toExponential(2).replace(/e([+-])(\d)$/, 'E$10$2').replace('e', 'E'),
	(n) => n.toExponential(2).replace(/e([+-])(\d)$/, 'E$10$2').replace('e', 'E').replace('.', ','),
	(n, text) => (/e/i.test(text) ? text : text.replace(/^(\d)(?=(\d{3})+(?!\d))/, '$1\u00a0').replace('.', ',')),
	(n, text) => ` ${text} `,
];

test('the table of inputs comes back from a spreadsheet with the edits made in it, and with no other', () => {
	const n = { edits: 0, rounded: 0 };
	for (let seed = 301; seed <= 420; seed++) {
		const r = chance(seed);
		const pick = (l) => l[Math.floor(r() * l.length)];
		const m = numbers(r);
		// Copied whole or with only its set rows, and each number as that column shows it there.
		const [head, ...lines] = readCells(toTSV(inputCells(inputList(m, { open: r() < 0.5 || new Set(), show: pick(['all', 'all', 'set']) }).rows())));
		const as = pick(SHOWN);
		const shown = (text) => { const v = readNumber(text); return v == null ? text : as(v, text); };
		const [VALUE, UNIT, , COMMENT] = [3, 4, 5, 6];
		// The same edits, typed in the table itself: what the model is to be.
		const typed = structuredClone(m);
		const byHand = (line, cell, text) => {
			const row = [...inputList(typed, { open: true }).rows()].find((x) => x.name === line[0] && x.what === line[1] && x.label === line[2]);
			assert(setInput(row, cell, text, readNumber), `model ${seed}: ${line.slice(0, 3)} is ${text} already`);
			n.edits += 1;
		};
		const rounded = [];
		const back = lines.map((line) => line.map((text, k) => (k === VALUE ? shown(text) : text)));
		for (const [i, line] of lines.entries()) {
			const was = readNumber(line[VALUE]);
			const first = lines.findIndex((x) => x[0] === line[0]) === i;
			if (was != null && r() < 0.15) {
				back[i][VALUE] = shown(String(+(was ? was * pick([3, 0.2]) : 2.5).toPrecision(3)));
				byHand(line, 'value', back[i][VALUE]);
			} else if (was && readNumber(back[i][VALUE]) !== was) rounded.push(line.slice(0, 3).join());
			// A unit is one for the whole block: written in its first row alone, or filled down its rows.
			if (first && line[2] !== 'n' && r() < 0.15 && /^(k|K|kd|Kd|c|C)$/.test(line[0])) {
				const down = r() < 0.5;
				back.forEach((b, j) => { if (b[0] === line[0] && (j === i || down)) b[UNIT] = 'g/L'; });
				byHand(line, 'unit', 'g/L');
			}
			if (first && r() < 0.1) { back[i][COMMENT] = 'looked up'; byHand(line, 'comment', 'looked up'); }
		}
		// As it was or sorted another way, with a line lost here and there that says what the model says, and an empty one.
		const sorted = r() < 0.7;
		const mine = back.map((b, i) => ({ b, by: sorted ? r() : i, kept: json(b) !== json(lines[i]) || r() < 0.9 })).sort((x, y) => x.by - y.by).filter((x) => x.kept).map((x) => x.b);
		mine.splice(Math.floor(r() * mine.length), 0, head.map(() => ''));
		const pasted = structuredClone(m);
		const done = placeInputs(pasted, readCells(toTSV([head, ...mine])), { read: readNumber });
		same(done.refused.map((x) => [x.row?.name, x.why]), [], `model ${seed}: refused`);
		same(pasted, typed, `model ${seed}: the model`);
		same(done.rounded.map((row) => [row.name, row.what, row.label].join()).sort(), rounded.sort(), `model ${seed}: left as they are, as numbers with fewer digits`);
		n.rounded += rounded.length;
	}
	assert(n.edits > 300 && n.rounded > 200, `chance has met too little: ${json(n)}`);
});

// --- what is typed in the settings of a block --------------------------------------------

/** The settings of a block as its window has them, drawn again after every edit: its boxes by the words beside them, and what is said. */
function settings(m, name, unread = new Map()) {
	const host = new Element('div');
	const said = [];
	const draw = () => renderInspector(host, m, { kind: ed.findBlock(m, name).kind, name }, { onChange: draw, onStatus: (text) => said.push(String(text?.message ?? text)) }, { unread });
	draw();
	return {
		said, draw,
		box: (label) => host.every.find((n) => isBox(n) && n.attrs['aria-label'] === label)
			?? host.all('insp-row').find((row) => row.kids[0].textContent.startsWith(label)).every.find(isBox),
		all: (name) => host.all(name),
	};
}

test('points typed with one bad line stay as they are typed, that line said, while the rest of the block is changed', () => onScreen(() => {
	const m = model({ index_lists: [{ name: 'Site', indices: ['n', 's'] }], lookups: [{ name: 'Rain', index_lists: ['Site'], points: [[0, 1], [10, 2]] }] });
	const unread = new Map();
	const { box, all, said, draw } = settings(m, 'Rain', unread);
	/** The boxes of points, and what each says: the block's own, and those at n and at s. */
	const texts = () => all('lk-text').map((area) => area.value);
	const says = () => all('lk-status').map((line) => line.textContent);
	const [bad, worse] = ['0 1\n5 7\n10 abc', '0 4\n3 x'];
	const [third, second] = ['Line 3 ("10 abc") is not a pair of numbers.', 'Line 2 ("3 x") is not a pair of numbers.'];
	type(all('lk-text')[0], bad);
	type(all('lk-text')[2], worse);
	same([block(m, 'Rain').points, block(m, 'Rain').entries ?? [], said], [[[0, 1], [10, 2]], [], [third, second]]);
	// Another setting of it: the window is drawn again, with each text in its own box.
	type(box('Unit'), 'mm');
	same([block(m, 'Rain').unit, texts(), says()], ['mm', [bad, '0, 1\n10, 2', worse], [third, '2 points', second]], 'after the unit');
	// Put right, one of them is a table, and the other waits still.
	type(all('lk-text')[2], '0 4\n3 5');
	same([block(m, 'Rain').entries, texts()], [[at('Site', 's', { points: [[0, 4], [3, 5]] })], [bad, '0, 1\n10, 2', '0, 4\n3, 5']], 'one put right');
	type(all('lk-text')[0], '0 1\n10 2');
	same([texts()[0], says()[0], unread.size], ['0, 1\n10, 2', '2 points', 0], 'the other put back as it was');
	// Typed over points that are others since, by an undo say, it is about nothing that is there.
	type(all('lk-text')[0], bad);
	block(m, 'Rain').points = [[0, 3]];
	draw();
	same([texts()[0], says()[0]], ['0, 3', '1 point'], 'the points are others');
}));

test('what is no number is refused in the words it was typed in, and an emptied box has its number again or lets go of its index', () => onScreen(() => {
	const m = model({
		index_lists: [{ name: 'Site', indices: ['n', 's'] }],
		compartments: [{ name: 'Lake', index_lists: ['Site'], initial: '1', entries: [at('Site', 'n', { initial: '5', abstol: 1e-3 }), at('Site', 's', { initial: '6' })] }],
		parameters: [{ name: 'k', value: 0.1, index_lists: ['Site'], entries: [at('Site', 'n', { value: 5, pdf: { kind: 'unif', params: { min: 1, max: 2 } } }), at('Site', 's', { value: 0 })] }],
	});
	const k = settings(m, 'k');
	const was = json(m);
	for (const text of ['1/2', '5%', '2e-3 1/year', '0x10', '3 m3', 'x']) {
		for (const [label, before] of [['Value', '0.1'], ['n: value', '5']]) {
			k.said.length = 0;
			type(k.box(label), text);
			same([json(m) === was, k.box(label).value, k.said], [true, before, [`'${text}' is not a number`]], `${text} in ${label}`);
		}
	}
	k.said.length = 0;
	type(k.box('Value'), '');
	same([json(m) === was, k.box('Value').value], [true, '0.1'], 'an emptied value');
	assert(/^Value .*has to be a number; write 0 if that is what is meant$/.test(k.said.join('|')), k.said.join('|'));
	// Emptied at an index: the common value is read there, not a nought, and what else is set there stays.
	k.said.length = 0;
	type(k.box('n: value'), '');
	type(k.box('s: value'), '');
	same([block(m, 'k').entries, k.box('n: value').value, k.box('s: value').value, k.said], [[at('Site', 'n', { pdf: { kind: 'unif', params: { min: 1, max: 2 } } })], '0.1', '0.1', []]);
	const lake = settings(m, 'Lake');
	type(lake.box('n: value'), '');
	type(lake.box('s: value'), '');
	same([block(m, 'Lake').entries, lake.box('n: value').value, lake.said, wrong(m)], [[at('Site', 'n', { abstol: 1e-3 })], '1', [], null]);
}));

/** The distribution window, opened: its boxes by the words beside them, its buttons by the words on them, and what it hands over. */
function distribution(windows, more = {}) {
	const given = [];
	openPDFEditor({ title: 'k', onSave: (spec) => given.push(spec), ...more });
	const { every } = windows.at(-1);
	const button = (words) => every.find((n) => n.tagName === 'BUTTON' && n.textContent === words);
	return {
		given, button, notes: () => windows.at(-1).all('pdf-warn').map((n) => n.textContent),
		box: (label) => every.find((n) => n.tagName === 'LABEL' && n.textContent.includes(label)).parentElement.every.find(isBox),
		press: (words) => { if (!button(words).disabled) button(words).fire('click'); },
	};
}
const inWindows = (run) => onPage(run, { make: (tag) => new Element(tag) });

test('the distribution window takes no part of a number for the number: the box is marked, Done waits, and what is wrong is said', () => inWindows((windows) => {
	for (const [text, read] of [['1/2', '0,5'], ['5%', '5'], ['2e-3 1/year', '2e-3'], ['0x10', '16']]) {
		const { given, box, button, notes, press } = distribution(windows);
		type(box('deviation'), '1');
		type(box('Mean'), text);
		same([box('Mean').attrs['aria-invalid'], button('Done').disabled, box('Mean').value], ['true', true, text], text);
		assert(notes().some((n) => n.includes('Mean') && n.includes(text) && n.includes('not a number')), `${text}: ${notes()}`);
		press('Done');
		same(given, [], `${text}, and Done`);
		type(box('Mean'), read);
		same([box('Mean').attrs['aria-invalid'] ?? null, button('Done').disabled], [null, false], read);
		press('Done');
		same(given.map((s) => [s.kind, s.params.mean, s.params.sd]), [['norm', +read.replace(',', '.'), 1]]);
	}
}));

test('the distribution window shows what the file has where a number goes: a comma is read and said, a word waits to be put right', () => inWindows((windows) => {
	const unif = (max, more) => ({ kind: 'unif', params: { min: 0.5, max }, ...more });
	const comma = distribution(windows, { spec: unif('1,5') });
	same([comma.box('Maximum').value, comma.box('Maximum').attrs['aria-invalid'] ?? null, comma.button('Done').disabled], ['1.5', null, false]);
	same(comma.notes(), ['Maximum is written ‘1,5’ in the model, which no run can read. Done writes the number in its box.']);
	comma.press('Done');
	same(comma.given, [unif(1.5)]);
	// A word is said once, at its box, and holds Done back; a cut with one is folded out.
	for (const [label, spec, right] of [['Maximum', unif('much'), unif(2)], ['Truncate above', unif(3, { trmax: 'much' }), unif(3, { trmax: 2 })], ['Maximum', 'unif(min=0.5,max=much)', unif(2)]]) {
		const { given, box, button, notes, press } = distribution(windows, { spec });
		same([box(label).value, box(label).attrs['aria-invalid'], button('Done').disabled], ['much', 'true', true], label);
		same(notes(), [`${label}: ‘much’ is not a number.`]);
		type(box(label), '2');
		same([box(label).attrs['aria-invalid'] ?? null, notes()], [null, []]);
		press('Done');
		same(given.map(({ kind, params, trmax }) => ({ kind, params, ...(trmax == null ? {} : { trmax }) })), [right]);
	}
	// In a list each stays in its place, with what a run makes of it.
	const list = distribution(windows, { spec: { kind: 'pg', values: [1, '2,5', 'x', null, 4] } });
	same(list.box('Values').value, '1\n2.5\nx\n\n4');
	same(list.notes(), ['1 of the values in its list is written ‘2,5’, which no run can read. Done writes the numbers in the box.',
		'2 of the 5 values in its list are not numbers, and each gives its realisation the value of the one before it.']);
	list.press('Done');
	same(list.given, [{ kind: 'pg', values: [1, 2.5, 'x', null, 4] }]);
}));

test('the distribution of one index goes back to the parameter’s own by a button that says so, grey where it has none of its own', () => inWindows((windows) => {
	const spec = { kind: 'unif', params: { min: 1, max: 2 } };
	const own = 'Use the parameter’s own';
	const alone = distribution(windows, { spec });
	same([alone.button('No distribution').disabled, alone.button(own)], [false, undefined], 'of the parameter itself');
	alone.press('No distribution');
	const less = distribution(windows, { spec, under: { own: false } });
	same([less.button('No distribution'), less.button(own).disabled], [undefined, true], 'of an index that goes by it already');
	less.press(own);
	const more = distribution(windows, { spec, under: { own: true } });
	more.press(own);
	same([alone.given, less.given, more.given], [[null], [], [null]]);
}));

test('a unit that is asked for finds the same rows however its power is written', () => {
	const m = numbers(chance(2));
	m.parameters.push({ name: 'D', value: 1, unit: 'm²/s', index_lists: [] }, { name: 'E', value: 1, unit: 'm2/s', index_lists: [] });
	const found = (query) => [...inputList(m, { query, open: true }).rows()].map((row) => [row.name, row.label].join());
	const kd = found('m^3/kg');
	assert(kd.length > 0 && kd.length < found('').length, `${kd.length} rows`);
	for (const as of ['m3/kg', 'm³/kg']) same(found(as), kd, as);
	for (const as of ['m2/s', 'm^2/s', 'm²/s']) same(found(as), ['D,', 'E,'], as);
});

// --- the diagram, the tree and the steps back --------------------------------------------

/** As much of the diagram as its menus are made with. */
const diagram = (m) => Object.assign(Object.create(GraphEditor.prototype), {
	project: m, picked: new Set(), pickedShapes: new Set(), system: '', said: [], hooks: { onStatus(text) { this.said?.push(text); } }, _select() {}, _changed() {},
});
/** An item of a menu by its words, wherever in it. */
const item = (items, words) => items.map((i) => (i.label === words ? i : i.items && item(i.items, words))).find(Boolean);

test('a function is not offered to be switched off, and is offered back where a file has it off', () => {
	const f = { parameters: ['x'], equation: 'x' };
	const m = model({ compartments: [{ name: 'Lake' }, { name: 'Off', enabled: false }], functions: [{ name: 'Mix', ...f }, { name: 'Old', ...f, enabled: false }] });
	const offers = (name) => ['Disable', 'Enable'].filter((words) => item(diagram(m).menuAbout(name, { elsewhere: true }).items, words));
	same(['Lake', 'Off', 'Mix', 'Old'].map(offers), [['Disable'], ['Enable'], [], ['Enable']]);
	item(diagram(m).menuAbout('Old', { elsewhere: true }).items, 'Enable').onPick();
	same([ed.isEnabled(block(m, 'Old')), offers('Old')], [true, []]);
});

test('a recorder added on the diagram records at once: it watches a block there is, and a snapshot is taken by a trigger there is', () => {
	for (const [words, kind] of [['Min/max', 'min_maxes'], ['Running mean', 'running_means'], ['Snapshot', 'snapshots'], ['Delay', 'delays'], ['Trigger', 'triggers']]) {
		const m = model({ systems: ['A'], compartments: [{ name: 'Lake', system: 'A', initial: '1' }], triggers: [{ name: 'Dry', first: 'A.Lake', second: '0.5' }] });
		const g = diagram(m);
		item(g._canvasMenu({ x: 10, y: 20 }), words).onPick();
		const [made, ...more] = m[kind].filter((b) => b.name !== 'Dry');
		same([made && [made.target ?? made.first, more.length], wrong(m)], [['A.Lake', 0], null], words);
		if (words === 'Snapshot') same(made.trigger, 'Dry');
	}
});

test('a sub-system with nothing in it is made and taken away in steps of their own, with its name', () => {
	const m = model({ systems: ['Near'], compartments: [{ name: 'Lake', system: 'Near' }, { name: 'Soil', system: 'Near' }] });
	const steps = new UndoStack();
	steps.reset(m, null);
	const step = (edit) => { edit(); return [steps.record(m, null), steps.undoLabel]; };
	same(step(() => ed.addSystem(m, { name: 'Far', parent: '' })), [true, 'Add sub-system Far']);
	same(step(() => ed.addSystem(m, { name: 'Deep', parent: 'Near' })), [true, 'Add sub-system Deep']);
	same(step(() => ed.deleteSystem(m, 'Far')), [true, 'Delete sub-system Far']);
	// One that its last block has left is there still, and it is the block that has moved.
	same(step(() => ed.moveBlocks(m, ['Near.Lake', 'Near.Soil'], '')), [true, 'Move 2 blocks']);
	same(step(() => ed.deleteSystem(m, 'Near.Deep')), [true, 'Delete sub-system Deep']);
	same([ed.systems(m), step(() => {})[0]], [['Near'], false]);
});

test('a row of the tree that goes leaves the keyboard to the row in its place, or else to the one above', () => onScreen(() => {
	for (let seed = 501; seed <= 520; seed++) {
		const r = chance(seed);
		const m = model({ systems: ['Near'], compartments: ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => ({ name, ...(r() < 0.5 ? { system: 'Near' } : {}) })) });
		const host = new Element('div');
		const view = { open: new Set(['', 'Near']), group: false };
		const rows = () => host.every.filter((n) => n.dataset.key != null);
		const keys = () => rows().map((n) => n.dataset.key);
		renderBlockTree(host, m, null, {}, null, view);
		while (m.compartments.length > 1) {
			const before = keys();
			const [name, ...others] = m.compartments.map(path).sort(() => r() - 0.5);
			const row = rows().find((n) => n.dataset.key.endsWith(`:${name}`));
			row.focus();
			// With others at times, as a selection of several goes.
			const also = others.slice(1).filter(() => r() < 0.2);
			ed.deleteBlocks(m, [name, ...also]);
			renderBlockTree(host, m, null, {}, null, view);
			const from = before.indexOf(row.dataset.key);
			const next = [...before.slice(from), ...before.slice(0, from).reverse()].find((key) => keys().includes(key));
			same(host.contains(document.activeElement) ? document.activeElement.dataset.key : null, next, `model ${seed}: ${name} gone${also.length ? ` with ${also}` : ''}, of ${before}`);
		}
	}
}));

/** What the key of a varied input means, read by this file's own hand: the parameter, and the indices of its lists it is at. */
function varied(m, key) {
	const [, name, at_] = /^(?:every )?([^[]+)(.*)$/.exec(key);
	const b = m.parameters.find((p) => path(p) === name);
	return b && [b, ...at_.split(/[[\]]+/).filter(Boolean).map((i, n) => list(m, b.index_lists[n]).indices.find((x) => x.name === i))];
}
/** The edits after which a name, or an index, is another. */
const OF_NAMES = {
	renameBlock: (m, pick) => [path(pick(m.parameters)), pick(['New', 'Other', 'Third'])],
	moveBlocks: (m, pick) => [[path(pick(m.parameters)), path(pick(m.parameters))], pick(['', 'A', 'A.B', 'E'])],
	moveIntoNewSystem: (m, pick) => [[path(pick(m.parameters))], pick(['Sub', 'Sup'])],
	renameSystem: (m, pick) => [pick(ed.systems(m)), pick(['F', 'G'])],
	moveSystem: (m, pick) => [pick(ed.systems(m)), pick(['', ...ed.systems(m)])],
	deleteSystem: (m, pick) => [pick(ed.systems(m)), { contents: 'move' }],
	renameIndex: (m, pick) => { const l = listed(m, pick); return [l.name, pick(within(l)), pick(['Tc-99', 'Cs-134'])]; },
	renameIndexList: (m, pick) => [pick(LISTED), 'Place'],
};

test('the inputs a run varies, and those a sweep is over, are the same ones whatever they are called', () => {
	let made = 0;
	for (let seed = 601; seed <= 640; seed++) {
		const r = chance(seed);
		const m = byChance(r);
		const keys = m.parameters.flatMap((b) => {
			if (!b.index_lists.length) return [path(b)];
			const all = ed.indexCombinations(m, b.index_lists).map((index) => `${path(b)}${b.index_lists.map((l) => `[${index[l]}]`).join('')}`);
			return [`every ${path(b)}`, all[Math.floor(r() * all.length)]];
		});
		m.simulation.partial = keys.filter((key) => !key.startsWith('every ') && r() < 0.8);
		m.simulation.sweep = { axes: keys.map((of) => ({ of, from: 1, to: 2, points: 3 })) };
		const read = () => [m.simulation.partial, m.simulation.sweep.axes.map((x) => x.of)].map((l) => l.map((key) => varied(m, key)));
		const was = read();
		for (let step = 0; step < 8; step++) {
			const { name, args, said } = edited(m, OF_NAMES, r);
			if (said != null) continue;
			made += 1;
			const is = read();
			const called = [m.simulation.partial, m.simulation.sweep.axes.map((x) => x.of)];
			for (const [k, lot] of was.entries()) {
				for (const [n, means] of lot.entries()) {
					assert(is[k][n]?.length === means.length && means.every((x, i) => x && x === is[k][n][i]),
						`model ${seed}, ${name}(${json(args)}): ${path(means[0])}${means.slice(1).map((i) => ` at ${i.name}`).join('')} is called ${called[k][n]} ${k ? 'in the sweep' : 'among the varied'}`);
				}
			}
			same(m.simulation.sweep.axes.map((x) => x.of.startsWith('every ')), keys.map((key) => key.startsWith('every ')), `model ${seed}, ${name}: one index and every index`);
		}
	}
	assert(made > 100, `${made} edits made`);
});

test('a text of the model is refused for a fault that it brings, and not for one that the open model has already', () => {
	const app = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
	const taken = (...names) => names.map((name) => new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n\\}`).exec(app)?.[0] ?? '').join('\n');
	const state = {};
	const [builtAs] = /\nlet builtAs = .*/.exec(app) ?? [''];
	const refuseUnbuilt = new Function('Project', 'checkableRaw', 'state',
		`let modelEdits = 0; ${builtAs}\n${taken('refuseUnbuilt', 'modelBuilds')}\nreturn refuseUnbuilt;`)(Project, (raw) => raw, state);
	const lake = (...off) => ({
		name: 'Two', simulation: { start_time: 0, end_time: 10 },
		compartments: ['Lake', 'Sea'].map((name) => ({ name, initial: '1', index_lists: [], ...(off.includes(name) ? { enabled: false } : {}) })),
		events: [{ name: 'Flood', at: '5', actions: [{ kind: 'move', from: 'Lake', to: 'Sea', fraction: '1' }], index_lists: [] }],
	});
	const said = (open, text) => { state.raw = open; return checkText(json(text), refuseUnbuilt)?.kind ?? null; };
	same([said(lake(), lake()), said(lake(), lake('Lake'))], [null, 'model'], 'a fault that the text brings');
	same([said(lake('Lake'), { ...lake('Lake'), description: 'Two lakes' }), said(lake('Lake'), lake())], ['unbuilt', null], 'a fault that is there, and one put right');
	same(checkText('{', refuseUnbuilt).kind === 'unbuilt', false, 'half a text');
	assert(/refuseUnbuilt\(parsed\);\s*\} catch \(e\) \{\s*if \(!e\.asBefore\) return refused/.test(taken('applyModelEditor')), 'Apply asks something else');
});

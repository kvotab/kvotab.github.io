/**
 * What a flux may run between, and that everything which joins two blocks
 * agrees about it (../src/domain/ends.js): the edits, the reading of a file,
 * the transfer grid, a line drawn on the diagram, and the menus.
 *
 *   node test/run.js "^ends"
 *
 * With real presses in the page, in
 * resources/tests/site/test-chrome-kompartment-rules.py.
 */

import * as ed from '../src/domain/edit.js';
import { endChoices, noFluxBetween } from '../src/domain/ends.js';
import { Project } from '../src/domain/project.js';
import { GraphEditor } from '../src/ui/graph.js';
import { matrixGrid, matrixFills, emptyTitle, pairItem } from '../src/ui/matrix.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`ends: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const same = (a, b, msg) => assert(json(a) === json(b), `${msg ?? 'not the same'}: ${json(a)} where ${json(b)} was expected`);
/** What `fn` refuses with, '' where it does not. */
const refusal = (fn) => { try { fn(); return ''; } catch (e) { return e.message; } };

/** Two of every kind that holds an inventory, one of each in a sub-system, and a block that holds nothing. */
const model = (kinds = ['farfields', 'waste_packages']) => {
	const raw = {
		name: 'ends', nuclides: [], simulation: { start_time: 0, end_time: 10 }, systems: ['Far'],
		compartments: [{ name: 'A', initial: '1' }, { name: 'B', initial: '0' }, { name: 'B', system: 'Far', initial: '0' }],
		transfers: [], inflows: [], parameters: [], expressions: [{ name: 'E', equation: '1' }],
	};
	if (kinds.includes('farfields')) {
		ed.addFarfield(raw, { name: 'Rock' });
		ed.addFarfield(raw, { name: 'Rock', system: 'Far' });
	}
	if (kinds.includes('waste_packages')) {
		ed.addWastePackage(raw, { name: 'Drums' });
		ed.addWastePackage(raw, { name: 'Cans', system: 'Far' });
	}
	return raw;
};

/** The diagram's editor on a model, with what it told the page. */
const diagram = (raw, system = '') => {
	const said = [];
	const g = Object.assign(Object.create(GraphEditor.prototype), {
		project: raw, picked: new Set(), pickedShapes: new Set(), system, selected: null,
		hooks: { onStatus: (m) => said.push(m?.message ?? m), onSelect: () => {} },
	});
	g._select = (n) => { g.selected = n; };
	g._changed = () => { g.changed = (g.changed ?? 0) + 1; };
	g.said = said;
	return g;
};

/** A submenu of a block's menu, by its label. */
const sub = (g, name, label) => g.menuAbout(name).items.find((x) => x.label === label);
/** Its rows as words: a heading, a rule, an item, one that cannot be chosen with its reason or hint. */
const rows = (items) => items.map((x) => (x.heading ? `# ${x.heading}${x.note ? `: ${x.note}` : ''}`
	: x.separator ? '---'
		: `${x.disabled ? 'x ' : ''}${x.label}${x.hint ? ` (${x.hint})` : ''}${x.note ? ` [${x.note}]` : ''}`));

const INTO_WASTE = 'Nothing flows into waste packages: their release comes out.';
const INTO_PATH = 'A release is not delivered straight into a path: give it a compartment in between.';

// --- one rule ------------------------------------------------------------------

test('for every two blocks the edits, a file, the grid, a drawn line and the menus say the same', () => {
	const names = [null, 'A', 'Far.B', 'Rock', 'Far.Rock', 'Drums', 'Far.Cans'];
	let joined = 0;
	let apart = 0;
	for (const from of names) {
		for (const to of names) {
			if (from === to) continue;
			const pair = `${from} -> ${to}`;
			// The rule, in so many words.
			const waste = ['Drums', 'Far.Cans'];
			const paths = ['Rock', 'Far.Rock'];
			const why = waste.includes(to) ? 'nothing flows into them'
				: paths.includes(to) && [...waste, ...paths].includes(from) ? 'cannot be delivered straight into' : '';
			if (why) apart++; else joined++;
			const agrees = (what, words) => assert(why ? words.includes(why) && (words.includes(to) || words.includes('them'))
				: words === '', `${pair}, ${what}: ${words || 'let through'} where ${why || 'nothing'} was expected`);

			agrees('the rule', noFluxBetween(model(), from, to));
			agrees('the edit', refusal(() => ed.addTransfer(model(), from, to)));
			// Moved there, one end after the other.
			const moved = model();
			const t = ed.addTransfer(moved, 'A', 'B');
			const move = (end, at) => refusal(() => ed.setConnectionEnd(moved, ed.qualifiedName(t), end, at));
			const first = from === 'B' ? 'to' : 'from';
			agrees('an end moved', move(first, first === 'to' ? to : from) || move(first === 'to' ? 'from' : 'to', first === 'to' ? from : to));
			// As a file has it, which may say anything.
			const file = model();
			const release = from != null && from !== 'A' && from !== 'Far.B';
			file.transfers.push({ name: 'T', from, to, rate: release ? from : '1', multiply_by_donor: from != null && !release });
			agrees('a file', refusal(() => new Project(structuredClone(file))));
			if (from == null) {
				const source = model();
				source.inflows.push({ name: 'In', to, rate: '1' });
				agrees('a file’s source', refusal(() => new Project(structuredClone(source))));
				agrees('a source', refusal(() => ed.addSource(model(), { to })));
			}
			// The grid, everything on it open: the square's menu, what it says
			// under the pointer, and whether it is drawn as one that can be filled.
			// Outside is on it too, since something crosses it.
			const raw = model();
			ed.addSource(raw, { to: 'A' });
			const open = matrixGrid(raw, new Set(['Far']));
			const at = (n) => open.slots.findIndex((s) => (n == null ? s.kind === 'outside' : s.kind === 'block' && s.name === n));
			const [i, j] = [at(from), at(to)];
			assert(i >= 0 && j >= 0, `${pair} is not on the grid`);
			if (!(from == null && to === 'A')) {
				const it = pairItem({ ...open, project: raw, hooks: {} }, i, j);
				assert(!!it.disabled === !!why, `${pair}: the square’s menu is ${it.disabled ? 'shut' : 'open'}`);
				agrees('the square', it.disabled ? it.title : '');
				agrees('the pointer', emptyTitle({ ...open, project: raw }, i, j));
				const shut = matrixFills(open).some((f) => f.kind === 'na' && i >= f.i && i < f.i + f.h && j >= f.j && j < f.j + f.w);
				assert(shut === !!why, `${pair}: the square is drawn ${shut ? 'shut' : 'open'}`);
			}
			// The line, from either end, and the menus.
			if (from != null && to != null) {
				const g = diagram(model());
				assert(g._legalEnds('to', from).has(to) === !why, `${pair}: the line’s end is ${why ? 'let' : 'not let'} down there`);
				assert(g._legalEnds('from', to).has(from) === !why, `${pair}: its start is ${why ? 'let' : 'not let'} down there`);
				if (why) {
					agrees('a line let go', g._rejectReason(to, 'to', from));
					agrees('its start let go', g._rejectReason(from, 'from', to));
				}
				const menu = sub(g, from, release ? 'Release to' : 'Transfer to').items;
				assert(menu.some((x) => x.label === to && !x.disabled) === !why, `${pair}: the menu ${why ? 'offers it' : 'has not got it'}`);
			}
		}
	}
	same([joined, apart], [24, 18], 'the pairs gone through');
});

test('a release that is drawn already keeps its block from the start of another line', () => {
	const raw = model();
	const first = ed.addTransfer(raw, 'Rock', 'A');
	ed.addTransfer(raw, 'Far.Cans', null);
	const t = ed.addTransfer(raw, 'A', 'B');
	const g = diagram(raw);
	const starts = g._legalEnds('from', 'B', ed.qualifiedName(t));
	same([...starts], ['A', 'Far.B', 'Far.Rock', 'Drums'], 'where the start can be');
	assert(/^Rock already delivers its release to A, as 'Rock_A'\./.test(g._rejectReason('Rock', 'from', 'B', 'A_B')), g._rejectReason('Rock', 'from', 'B', 'A_B'));
	// Of the line that carries it, the block is where it starts, and it may be put down there again.
	assert(g._legalEnds('from', 'A', ed.qualifiedName(first)).has('Rock'), 'the release’s own block is taken by itself');
	same(refusal(() => ed.setConnectionEnd(raw, ed.qualifiedName(first), 'from', 'Rock')), '', 'the line put down where it starts');
	// And one that holds nothing is not an end, whichever it is.
	assert(/^E is not a compartment, so a transfer cannot start at it\./.test(g._rejectReason('E', 'from', 'B')), g._rejectReason('E', 'from', 'B'));
	assert(/^E is not a compartment, so a transfer cannot end at it\./.test(g._rejectReason('E', 'to', 'A')));
	assert(/cannot start and end at the same/.test(g._rejectReason('B', 'from', 'B')), 'a line let go on its own end');
});

test('a transport is where a line can end by its Begin, and start by its End', () => {
	const raw = model([]);
	ed.addTransport(raw, { name: 'Col' });
	const g = diagram(raw);
	assert(g._legalEnds('to', 'A').has('Col') && g._legalEnds('from', 'A').has('Col'), 'a whole chain is no end');
	assert(!g._legalEnds('to', 'Col').has('Col'), 'a chain into itself');
	const parts = ed.transportParts(raw, 'Col');
	const without = (part) => {
		const cut = structuredClone(raw);
		cut.compartments = cut.compartments.filter((c) => ed.qualifiedName(c) !== ed.qualifiedName(parts[part]));
		return diagram(cut);
	};
	const headless = without('begin');
	assert(!headless._legalEnds('to', 'A').has('Col') && headless._legalEnds('from', 'A').has('Col'), 'a chain with no Begin');
	assert(/with no Begin compartment, so there is nothing in it to feed/.test(headless._rejectReason('Col', 'to', 'A')));
	const endless = without('end');
	assert(endless._legalEnds('to', 'A').has('Col') && !endless._legalEnds('from', 'A').has('Col'), 'a chain with no End');
	assert(/with no End compartment, so there is nothing in it to start at/.test(endless._rejectReason('Col', 'from', 'A')));
	assert(/is a sub-system: open it/.test(headless._rejectReason('Far', 'to', 'A')));
});

test('the lists of an end: the kinds the model has, in order, and what keeps a block from it', () => {
	const raw = model();
	ed.addTransfer(raw, 'Drums', 'A');
	const say = (list) => list.map(({ kind, why, blocks }) => [kind, why, blocks.map((b) => `${b.name}${b.near ? ' near' : ''}${b.taken ? ` ${b.taken.name}` : ''}`).join()]);
	same(say(endChoices(raw, 'to', 'A')), [
		['compartment', '', 'A near,B,Far.B'], ['farfield', '', 'Rock,Far.Rock'], ['waste_package', INTO_WASTE, 'Drums,Far.Cans'],
	]);
	same(say(endChoices(raw, 'from', 'Rock')), [
		['compartment', '', 'A,B,Far.B'], ['farfield', INTO_PATH, 'Rock near,Far.Rock'], ['waste_package', INTO_PATH, 'Drums Drums_A,Far.Cans'],
	]);
	same(say(endChoices(raw, 'from', 'B', { moving: 'Drums_A' })).at(-1), ['waste_package', '', 'Drums,Far.Cans']);
	// A compartment drains into as many as it likes. Of two releases, which a file may have, the first is told of.
	ed.addTransfer(raw, 'A', 'B');
	raw.transfers.push({ ...raw.transfers[0], name: 'Twice' });
	same(say(endChoices(raw, 'from', null)).map((r) => r[2]), ['A,B,Far.B', 'Rock,Far.Rock', 'Drums Drums_A,Far.Cans']);
	same(say(endChoices(raw, 'to')).map((r) => r[1]), ['', '', INTO_WASTE], 'from outside');
	same(say(endChoices(model([]), 'to', 'A')).map((r) => r[0]), ['compartment'], 'kinds the model has not got');
	same(endChoices({}, 'to', null), []);
});

// --- the menus ------------------------------------------------------------------

test('a compartment’s Transfer to has the paths, and says why packages are not among them', () => {
	const raw = model();
	ed.addTransfer(raw, 'A', 'Rock');
	ed.addTransfer(raw, 'A', 'Rock');
	const g = diagram(raw);
	const menu = sub(g, 'A', 'Transfer to');
	same(rows(menu.items), [
		'# Compartments', 'B', 'Far.B', '# Far-field pathways', 'Rock (2 already)', 'Far.Rock', `# Waste packages: ${INTO_WASTE}`, '---', 'outside the model',
	]);
	menu.items.find((x) => x.label === 'Far.Rock').onPick();
	const made = raw.transfers.at(-1);
	same([made.name, made.from, made.to, made.multiply_by_donor], ['A_Rock2', 'A', 'Far.Rock', true]);
	same([g.selected, g.said.at(-1), g.changed], ['A_Rock2', 'Connected A to Far.Rock.', 1]);
	assert(refusal(() => new Project(structuredClone(raw))) === '', refusal(() => new Project(structuredClone(raw))));
	// Nothing but compartments: a list of them and outside, with no headings.
	same(rows(sub(diagram(model([])), 'A', 'Transfer to').items), ['B', 'Far.B', '---', 'outside the model']);
	// The only compartment, and a path: the path alone, under no heading either.
	const one = model(['farfields']);
	one.compartments = one.compartments.slice(0, 1);
	same(rows(sub(diagram(one), 'A', 'Transfer to').items), ['Rock', 'Far.Rock', '---', 'outside the model']);
	const alone = model([]);
	alone.compartments = alone.compartments.slice(0, 1);
	same(rows(sub(diagram(alone), 'A', 'Transfer to').items), ['outside the model']);
	// And packages: the only kind there is, named since it cannot be there.
	const packed = model(['waste_packages']);
	packed.compartments = packed.compartments.slice(0, 1);
	same(rows(sub(diagram(packed), 'A', 'Transfer to').items), [`# Waste packages: ${INTO_WASTE}`, '---', 'outside the model']);
});

test('a transfer’s two ends: every block that can be there, and the ones that cannot with their reason', () => {
	const raw = model();
	ed.addTransfer(raw, 'Drums', 'Far.B');
	const t = ed.addTransfer(raw, 'A', 'B');
	const g = diagram(raw);
	same(rows(sub(g, 'A_B', 'Starts at').items), [
		'# Compartments', 'x A (current)', 'x B (the other end)', 'Far.B', '# Far-field pathways', 'Rock', 'Far.Rock',
		'# Waste packages', 'x Drums [Its release goes to Far.B already, as Drums_B.]', 'Far.Cans', '---', 'outside the model',
	]);
	same(rows(sub(g, 'A_B', 'Ends at').items), [
		'# Compartments', 'x A (the other end)', 'x B (current)', 'Far.B', '# Far-field pathways', 'Rock', 'Far.Rock',
		`# Waste packages: ${INTO_WASTE}`, '---', 'outside the model',
	]);
	// Onto packages: it is their release then, and moves in with them.
	sub(g, 'A_B', 'Starts at').items.find((x) => x.label === 'Far.Cans').onPick();
	same([t.from, t.to, t.rate, t.multiply_by_donor, t.system], ['Far.Cans', 'B', 'Cans', false, 'Far']);
	same([g.selected, g.said.at(-1)], ['Far.A_B', 'Far.A_B now starts at Far.Cans. It moved with its donor, from A_B.']);
	// A release: no path can be its end, and every block that has none drawn its start.
	same(rows(sub(g, 'Far.A_B', 'Ends at').items), [
		'# Compartments', 'A', 'x B (current)', 'Far.B', `# Far-field pathways: ${INTO_PATH}`, `# Waste packages: ${INTO_WASTE}`, '---', 'outside the model',
	]);
	assert(refusal(() => new Project(structuredClone(raw))) === '');
	// Into a path, nothing that releases can be the start; and an end outside keeps the other one in the model.
	const into = ed.addTransfer(raw, null, 'Rock');
	same(rows(sub(g, into.name, 'Starts at').items), [
		'# Compartments', 'A', 'B', 'Far.B', `# Far-field pathways: ${INTO_PATH}`, `# Waste packages: ${INTO_PATH}`, '---', 'x outside the model (current)',
	]);
	same(rows(sub(g, into.name, 'Ends at').items).slice(-2), ['---', 'x outside the model (the other end)']);
});

test('an inflow flows into a compartment or a path', () => {
	const raw = model();
	const s = ed.addSource(raw, { to: 'A' });
	const g = diagram(raw);
	same(rows(sub(g, s.name, 'Flows into').items), [
		'# Compartments', 'x A (current)', 'B', 'Far.B', '# Far-field pathways', 'Rock', 'Far.Rock', `# Waste packages: ${INTO_WASTE}`,
	]);
	sub(g, s.name, 'Flows into').items.find((x) => x.label === 'Far.Rock').onPick();
	same([s.to, s.system], ['Far.Rock', 'Far']);
	assert(refusal(() => new Project(structuredClone(raw))) === '');
});

test('a path’s and packages’ Release to: a compartment, and the one line moves', () => {
	const raw = model();
	const g = diagram(raw);
	const menu = (name) => sub(g, name, 'Release to').items;
	const pick = (name, label) => menu(name).find((x) => x.label === label).onPick();
	const lists = ['# Compartments', 'A', 'B', 'Far.B', `# Far-field pathways: ${INTO_PATH}`, `# Waste packages: ${INTO_WASTE}`, '---', 'outside the model'];
	same(rows(menu('Drums')), lists);
	same(rows(menu('Rock')), lists);
	pick('Rock', 'B');
	same(raw.transfers.map((t) => [t.name, t.from, t.to, t.rate, t.multiply_by_donor]), [['Rock_B', 'Rock', 'B', 'Rock', false]]);
	same(rows(menu('Rock')).slice(0, 4), ['# Compartments', 'A', 'x B (current)', 'Far.B']);
	// Another picked: the line that is there goes there, and there is still one.
	pick('Rock', 'Far.B');
	same(raw.transfers.map((t) => [t.name, t.to]), [['Rock_B', 'Far.B']]);
	same(g.said.at(-1), 'Rock_B now ends at Far.B.');
	pick('Rock', 'outside the model');
	same(raw.transfers.map((t) => t.to), [null]);
	same(rows(menu('Rock')).at(-1), 'x outside the model (current)');
	pick('Far.Cans', 'outside the model');
	same(raw.transfers.map((t) => [t.from, t.to]), [['Rock', null], ['Far.Cans', null]]);
	assert(refusal(() => new Project(structuredClone(raw))) === '');
	// Refused before anything is changed: of two lines with the release, which a file may have, neither goes.
	const two = model();
	two.transfers.push(...['One', 'Two'].map((name) => ({ name, from: 'Rock', to: 'A', rate: 'Rock', multiply_by_donor: false })));
	const before = json(two);
	same(refusal(() => ed.setRelease(two, 'Rock', 'Far.Rock')), 'A release from Rock cannot be delivered straight into Far.Rock: give it a compartment in between');
	same(json(two), before, 'after a release that was refused');
	// A path takes a source term, and is one's only end here; packages take none.
	const labels = (name) => g.menuAbout(name).items.map((x) => x.heading ?? x.label);
	assert(labels('Rock').includes('Inflow') && !labels('Drums').includes('Inflow'), labels('Drums').join());
	g.menuAbout('Far.Rock').items.find((x) => x.label === 'Inflow').onPick();
	same([raw.inflows.at(-1).to, raw.inflows.at(-1).system], ['Far.Rock', 'Far']);
	// One path and one compartment: no kind to tell apart from another, and
	// nothing said of a path that has none but itself to release into.
	const small = model(['farfields']);
	small.farfields = small.farfields.slice(0, 1);
	same(rows(sub(diagram(small), 'Rock', 'Release to').items), ['A', 'B', 'Far.B', '---', 'outside the model']);
});

test('every kind of block has Settings, Cut and Copy in its menu, and Delete last', () => {
	const raw = model();
	ed.addTransfer(raw, 'A', 'B');
	ed.addSource(raw, { to: 'A' });
	ed.addParameter(raw, { name: 'k' });
	ed.addLookup(raw, { name: 'L' });
	ed.addFunction(raw, { name: 'f' });
	ed.addDisruption(raw, { name: 'Quake' });
	const g = diagram(raw);
	let seen = 0;
	for (const [name, { kind }] of ed.blockIndex(raw)) {
		const labels = g.menuAbout(name).items.map((x) => x.label);
		assert(['Settings…', 'Cut', 'Copy'].every((l) => labels.includes(l)) && labels.at(-1) === 'Delete', `${kind}: ${labels.join(' | ')}`);
		seen++;
	}
	assert(seen === 14, `${seen} blocks`);
});

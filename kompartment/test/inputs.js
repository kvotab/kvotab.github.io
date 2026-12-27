/**
 * The inputs in one table: which numbers of a model have a row, what a filter
 * leaves of them, and what typing, emptying and pasting does to the model
 * (../src/domain/inputs.js).
 *
 *   node test/run.js "^inputs"      the part the suite runs
 *
 * The table itself, with real keys and a real clipboard, is
 * resources/tests/site/test-chrome-kompartment-inputs.py.
 */

import { readdirSync, readFileSync } from 'node:fs';
import * as ed from '../src/domain/edit.js';
import {
	EVERY, INPUT_CELLS, INPUT_HEAD, INPUT_KINDS, INPUT_VIEWS, fillInputs, inputCells, inputList, inputName, isWholeTable, placeInputs, readCells, setInput,
} from '../src/domain/inputs.js';
import { KIND_ICON } from '../src/ui/icons.js';
import { readNumber } from '../src/ui/readnum.js';
import { toTSV } from '../src/ui/tableviews.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`inputs: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const same = (a, b, msg) => assert(json(a) === json(b), `${msg ?? 'not the same'}: ${json(a)} where ${json(b)} was expected`);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const EXAMPLES = readdirSync(new URL('../examples/', import.meta.url)).filter((f) => f.endsWith('.json')).sort();
/** A model as the page has it once it is opened, with everything a file may leave unsaid written out. */
const opened = (file) => {
	const raw = ed.migrateKeys(file);
	ed.materialiseShorthand(raw);
	ed.syncDerivedUnits(raw);
	for (const list of raw.index_lists ?? []) ed.findIndexList(raw, list.name);
	return raw;
};
const example = (file) => opened(JSON.parse(src(`../examples/${file}`)));
const how = { read: readNumber };

/** Two lists, a number that differs over each and both of them, and one of each other kind. */
const model = () => opened({
	name: 'Two lists',
	index_lists: [
		{ name: 'Radionuclides', for_contaminants: true, indices: [{ name: 'I-129' }, { name: 'Cs-137' }, { name: 'Ra-226', enabled: false }] },
		{ name: 'Rock', indices: [{ name: 'granite' }, { name: 'gneiss' }] },
	],
	simulation: { t_end: 100, time_unit: 'year' },
	compartments: [
		{ name: 'Water', unit: 'Bq', initial: '1e12', index_lists: ['Radionuclides'], entries: [{ index: { Radionuclides: 'I-129' }, initial: 'M0' }] },
		{ name: 'Soil', system: 'Bio', initial: '0', index_lists: [], comment: 'the top metre' },
	],
	parameters: [
		{ name: 'porosity', value: 0.3, unit: '-', index_lists: [] },
		{ name: 'M0', value: 5, index_lists: [] },
		{
			name: 'Kd', value: 0.1, unit: 'm3/kg', comment: 'from the 2010\ncompilation', index_lists: ['Radionuclides', 'Rock'],
			pdf: { kind: 'unif', params: { min: 0, max: 1 } },
			entries: [
				{ index: { Radionuclides: 'Cs-137', Rock: 'gneiss' }, value: 0.7 },
				{ index: { Radionuclides: 'Ra-226', Rock: 'granite' }, value: 9 },
				{ index: { Radionuclides: 'Cs-137' }, value: 0.5 },
				{ index: { Radionuclides: 'I-129', Rock: 'granite' }, pdf: { kind: 'unif', params: { min: 1, max: 2 } } },
			],
		},
	],
	transfers: [
		{ name: 'Down', from: 'Water', to: 'Bio.Soil', rate: '0.02', index_lists: [] },
		{ name: 'Up', from: 'Bio.Soil', to: 'Water', rate: 'porosity * 2', index_lists: [] },
	],
	inflows: [{ name: 'Rain', to: 'Water', rate: '3', index_lists: [] }],
	expressions: [{ name: 'half', equation: '0.5', index_lists: [] }, { name: 'twice', equation: 'M0 * 2', index_lists: [] }],
	lookups: [{ name: 'Flow', unit: 'm3', points: [[0, 1], [10, 2], [20, 3]], index_lists: [] }],
});

const rows = (raw, filter) => [...inputList(raw, filter).rows()];
const at = (raw, name, label = '', filter = { open: true }, what = null) => rows(raw, filter)
	.find((r) => r.name === name && r.label === label && (what == null || r.what === what));
const said = (raw, filter) => rows(raw, filter).map((r) => `${r.name}${r.label && `[${r.label}]`}=${r.text || `(${r.takes})`}`);
const refused = (fn) => { try { fn(); } catch (e) { assert(e instanceof ed.EditError, `not an EditError: ${e}`); return e.message; } return null; };

// --- the rows -------------------------------------------------------------------

test('a row for each number: the block’s, those set at an index, and every combination once it is opened', () => {
	same(said(model(), { kinds: ['parameter'] }), [
		'Kd[every index]=0.1', 'Kd[Cs-137 · every Rock]=0.5', 'Kd[I-129 · granite]=(0.1)', 'Kd[Cs-137 · gneiss]=0.7', 'Kd[Ra-226 · granite]=9',
		'M0=5', 'porosity=0.3',
	], 'closed');
	// What applies meanwhile is the closest of what stands for the index.
	same(said(model(), { kinds: ['parameter'], query: 'Kd', open: new Set(['Kd\nvalue']) }), [
		'Kd[every index]=0.1', 'Kd[Cs-137 · every Rock]=0.5',
		'Kd[I-129 · granite]=(0.1)', 'Kd[I-129 · gneiss]=(0.1)', 'Kd[Cs-137 · granite]=(0.5)', 'Kd[Cs-137 · gneiss]=0.7', 'Kd[Ra-226 · granite]=9',
	], 'opened');
	const row = at(model(), 'Kd', EVERY);
	same(row.each, { of: 4, set: 1, open: true }, 'how many there are to open');
	assert(at(model(), 'Kd', 'Ra-226 · granite').off?.index === 'Ra-226', 'the row of an index switched off does not say so');
	// What is written of each, as the table has it.
	same(inputCells([at(model(), 'Bio.Soil')])[1], ['Bio.Soil', 'Initial inventory', '', '0', '', '', 'the top metre']);
	same(inputCells([at(model(), 'Kd', EVERY)])[1], ['Kd', '', 'every index', '0.1', 'm3/kg', 'unif(min=0,max=1)', 'from the 2010 compilation']);
	assert(at(model(), 'Kd', 'I-129 · granite').ownPdf && !at(model(), 'Kd', 'Cs-137 · gneiss').ownPdf, 'whose distribution it is');
	same(at(model(), 'Kd', 'Cs-137 · gneiss').pdf, { kind: 'unif', params: { min: 0, max: 1 } }, 'the one that applies is shown');
});

test('what is written as an equation is no number: it is listed where a number could stand, and a rate or an expression is not', () => {
	const names = new Set(rows(model()).map((r) => r.name));
	same([...names], ['Kd', 'M0', 'porosity', 'Bio.Soil', 'Water', 'Rain', 'Down', 'half', 'Flow']);
	const m0 = at(model(), 'Water', 'I-129');
	assert(m0.equation && m0.text === 'M0', json(m0));
	assert(at(model(), 'Flow').points === 3, 'a table says how many points it has');
	assert(/an equation, M0/.test(refused(() => setInput(m0, 'value', '4', readNumber))), 'an equation was typed over');
});

test('a waste package and a far-field path have a row for each setting that is read, and over the lists it can differ by', () => {
	const waste = example('waste-packages.json');
	const of = (raw, name) => [...new Set(rows(raw, { open: true }).filter((r) => r.name === name).map((r) => r.what))];
	same(of(waste, 'Canisters'), ['Inventory', 'Instant release fraction', 'Matrix degradation rate', 'Failures start', 'Weibull scale', 'Weibull shape']);
	same(rows(waste, { open: true }).filter((r) => r.name === 'Canisters' && r.what === 'Weibull shape').map((r) => r.role), ['one'], 'how the packages fail is one value');
	waste.waste_packages[0].failure = 'never';
	same(of(waste, 'Canisters'), ['Inventory', 'Instant release fraction', 'Matrix degradation rate']);

	const path = example('farfield.json');
	const rock = path.farfields[0];
	assert(of(path, 'Rock').length === 9, json(of(path, 'Rock')));
	rock.pen_dep_0 = '0.01';
	assert(of(path, 'Rock').includes('First matrix layer’s thickness'), 'a thickness that is set has no row');
	// Indexed by something beside the nuclides, the travel time is one for each of those.
	path.index_lists.push({ name: 'Object', indices: [{ name: 'A' }, { name: 'B' }] });
	rock.index_lists = [...ed.effectiveDims(path, rock), 'Object'];
	const time = rows(path, { open: true }).filter((r) => r.name === 'Rock' && r.what === 'Water travel time along the path');
	same(time.map((r) => r.label), [EVERY, 'A', 'B']);
	assert(time[0].unit === 'year' && !time[0].unitHere, 'a setting’s unit is not the block’s to say');
	setInput(time[1], 'value', '70', readNumber);
	assert(ed.effectiveValue(rock, 'tw', { Object: 'A' }) === '70' && ed.effectiveValue(rock, 'tw', { Object: 'B' }) === rock.tw, json(rock.entries));
});

test('what a chain starts as is written in its first compartment, and a release has no rate to write', () => {
	const raw = example('waste-packages.json');
	const names = rows(raw).filter((r) => r.kind === 'transfer').map((r) => r.name);
	const releases = raw.transfers.filter((t) => t.from === 'Canisters').map((t) => t.name);
	assert(releases.length && !names.some((n) => releases.includes(n)), `${json(releases)} among ${json(names)}`);
	const chain = { name: 'chain', index_lists: [], simulation: { t_end: 1 }, compartments: [], transfers: [], expressions: [] };
	const made = ed.addTransport?.(chain, { name: 'Rock' });
	if (!made) return;
	const starts = rows(chain).filter((r) => r.kind === 'compartment').map((r) => r.name);
	const end = chain.compartments.find((c) => ed.transportRole(c) === 'end');
	assert(starts.length === 1 && !starts.includes(`${end.system}.${end.name}`), json(starts));
});

test('the count of rows is the rows, for every example, filter and view, and nothing is changed by looking', () => {
	for (const file of [...EXAMPLES, null]) {
		const raw = file ? example(file) : model();
		const was = json(raw);
		const every = rows(raw, { open: true });
		const some = new Set(every.filter((_, i) => i % 3 === 0).map((r) => r.item));
		for (const open of [new Set(), some, true]) {
			for (const show of INPUT_VIEWS) {
				for (const query of ['', 'a', 'I-129', '*1*', 'Kd*', 'year', 'g*', 'xyz']) {
					for (const kinds of [[], ['parameter'], ['compartment', 'waste_package']]) {
						const list = inputList(raw, { open, show, query, kinds });
						const got = [...list.rows()];
						assert(got.length === list.total, `${file} ${show} “${query}” ${kinds}: ${got.length} rows, ${list.total} counted`);
						assert(new Set(got.map((r) => r.id)).size === got.length, `${file}: two rows are one`);
						assert(new Set(got.map((r) => r.name)).size === list.blocks, `${file} ${show} “${query}”: ${list.blocks} blocks counted`);
					}
				}
			}
		}
		assert(json(raw) === was, `${file} was changed by being listed`);
		const { tally } = inputList(raw);
		assert(tally.set === rows(raw, { show: 'set' }).length, `${file}: ${tally.set} set`);
		for (const show of ['spread', 'unitless', 'uncommented']) {
			assert(tally[show] === rows(raw, { show }).length, `${file}: ${tally[show]} ${show}, ${rows(raw, { show }).length} rows`);
		}
	}
});

test('a filter goes by the block, its unit and its comment, and by an index for what is set and not set there', () => {
	const found = (filter) => rows(model(), filter).map((r) => `${r.name}[${r.label}]`);
	same(found({ query: 'KD', kinds: ['parameter'], show: 'set' }), ['Kd[every index]', 'Kd[Cs-137 · every Rock]', 'Kd[Cs-137 · gneiss]', 'Kd[Ra-226 · granite]']);
	same(found({ query: 'metre' }), ['Bio.Soil[]'], 'by a comment');
	same(found({ query: 'm3' }).filter((n) => !n.startsWith('Kd')), ['Flow[]'], 'by a unit');
	same(found({ query: 'Bio.*' }), ['Bio.Soil[]'], 'by a pattern');
	same(found({ query: 'I-129' }), ['Kd[I-129 · granite]', 'Kd[I-129 · gneiss]', 'Water[I-129]', 'Rain[I-129]'], 'by an index');
	same(found({ query: 'gneiss', kinds: ['parameter'] }), ['Kd[I-129 · gneiss]', 'Kd[Cs-137 · gneiss]']);
	same(found({ query: 'gneiss', kinds: ['parameter'], show: 'set' }), ['Kd[Cs-137 · gneiss]'], 'by an index, of what is set');
	same(found({ show: 'unitless' }), ['M0[]', 'Bio.Soil[]', 'half[]']);
	same(found({ show: 'spread' }), ['Kd[every index]', 'Kd[I-129 · granite]']);
	same(found({ show: 'uncommented', kinds: ['compartment'] }), ['Water[every index]']);
	same(rows({}), [], 'a model of nothing');
	assert(INPUT_KINDS.every((k) => ed.KIND_LABEL[k] && KIND_ICON[k] && ed.PLURAL[k]), 'a kind with no name, picture or list');
});

test('a page of rows costs a page of rows, whatever the size of the model', () => {
	const names = (n, p) => Array.from({ length: n }, (_, i) => ({ name: `${p}${i}` }));
	let reads = 0;
	const parameters = Array.from({ length: 400 }, (_, i) => Object.defineProperty(
		{ name: `p${i}`, index_lists: ['A', 'B'], unit: 'm' }, 'value', { enumerable: true, get() { reads += 1; return 1; } }));
	const raw = { index_lists: [{ name: 'A', indices: names(50, 'a') }, { name: 'B', indices: names(40, 'b') }], parameters };
	const list = inputList(raw, { open: true });
	assert(list.total === 400 * 2001, `${list.total} rows`);
	const page = [];
	for (const row of list.rows()) { if (page.length === 300) break; page.push(row); }
	assert(page.length === 300 && page[299].name === 'p0', page[299]?.name);
	assert(reads < 400 * 6 + 300 * 6, `${reads} looks at a value for 300 rows`);
});

// --- typing -----------------------------------------------------------------------

test('a number typed is written as the settings write it, and an emptied one lets go of the index', () => {
	const raw = model();
	const by = model();
	const set = (name, label, text) => setInput(at(raw, name, label), 'value', text, readNumber);
	assert(set('Kd', 'I-129 · gneiss', '0,25'), 'a decimal comma');
	ed.setEntryValue(by, 'Kd', { Radionuclides: 'I-129', Rock: 'gneiss' }, 'value', 0.25);
	assert(set('Kd', 'I-129 · granite', '3'));
	ed.setEntryValue(by, 'Kd', { Radionuclides: 'I-129', Rock: 'granite' }, 'value', 3);
	assert(set('Kd', 'Cs-137 · gneiss', ''), 'an emptied one');
	ed.clearEntryValue(by, 'Kd', { Radionuclides: 'Cs-137', Rock: 'gneiss' }, 'value');
	assert(set('Kd', 'I-129 · granite', ''), 'emptied where a distribution stays');
	ed.clearEntryValue(by, 'Kd', { Radionuclides: 'I-129', Rock: 'granite' }, 'value');
	assert(set('Kd', EVERY, '1e-3'));
	ed.updateBlock(by, 'Kd', { value: 1e-3 });
	// Kept as it was typed where the model keeps text, and as a number where it keeps one.
	assert(set('Water', 'Cs-137', '1e12') && set('Bio.Soil', '', '1 000,5') && set('Down', '', ' 0.5 '));
	ed.setEntryValue(by, 'Water', { Radionuclides: 'Cs-137' }, 'initial', '1e12');
	ed.updateBlock(by, 'Bio.Soil', { initial: '1000.5' });
	ed.updateBlock(by, 'Down', { rate: '0.5' });
	same(raw, by);
});

test('what says nothing new changes nothing, and what cannot be a number is refused with the reason', () => {
	const raw = model();
	const was = json(raw);
	const row = (...a) => at(raw, ...a);
	for (const [r, cell, text] of [
		[row('Kd', EVERY), 'value', ' 0.1 '], [row('Kd', 'I-129 · gneiss'), 'value', ''], [row('Kd', EVERY), 'unit', 'm3/kg'],
		[row('Kd', EVERY), 'comment', 'from the 2010 compilation'], [row('Kd', EVERY), 'pdf', 'unif(min=0,max=1)'],
		[row('Kd', 'I-129 · gneiss'), 'unit', 'm3/kg'], [row('Kd', 'I-129 · gneiss'), 'unit', ''], [row('Down'), 'unit', '1/year'],
		[row('Water', 'I-129'), 'value', 'M0'], [row('Flow'), 'value', '3 points'], [row('Flow'), 'pdf', ''], [row('Kd', 'I-129 · gneiss'), 'pdf', ''],
	]) assert(setInput(r, cell, text, readNumber) === false, `${inputName(r)} ${cell} “${text}” was a change`);
	for (const [r, cell, text, why] of [
		[row('M0'), 'value', 'abc', /“abc” is not a number/], [row('M0'), 'value', '', /has to be there: 0/], [row('Kd', EVERY), 'value', '1..2', /not a number/],
		[row('Flow'), 'value', '4', /edited in its settings/], [row('Kd', 'I-129 · gneiss'), 'unit', 'kg', /whole of Kd/], [row('Down'), 'unit', 'kg', /follows from the model: 1\/year/],
		[row('Kd', 'I-129 · gneiss'), 'comment', 'x', /first row/], [row('Down'), 'pdf', 'unif(min=0,max=1)', /Only a parameter/], [row('M0'), 'pdf', 'about 3', /not a distribution/],
	]) {
		const got = refused(() => setInput(r, cell, text, readNumber));
		assert(why.test(got ?? ''), `${inputName(r)} ${cell} “${text}”: ${got}`);
	}
	assert(json(raw) === was, 'the model was changed by nothing');
});

test('a unit, a comment and a distribution are written to the block, or to the index', () => {
	const raw = model();
	assert(setInput(at(raw, 'M0'), 'unit', ' mol ', readNumber) && setInput(at(raw, 'M0'), 'comment', 'how much there is', readNumber));
	assert(setInput(at(raw, 'M0'), 'pdf', 'norm(mean=5,sd=1)', readNumber));
	const m0 = raw.parameters[1];
	assert(m0.unit === 'mol' && m0.comment === 'how much there is' && m0.pdf.kind === 'norm' && m0.pdf.params.sd === 1, json(m0));
	assert(setInput(at(raw, 'Kd', 'I-129 · granite'), 'pdf', null, readNumber), 'taken away');
	assert(!raw.parameters[2].entries.some((e) => e.pdf) && raw.parameters[2].entries.length === 3, 'an entry with nothing in it stays');
	assert(setInput(at(raw, 'M0'), 'pdf', '', readNumber) && !('pdf' in m0), json(m0));
});

// --- many at once --------------------------------------------------------------------

test('the text of a spreadsheet’s cells is read back into its cells', () => {
	same(readCells('1\t2\n3\t4\n'), [['1', '2'], ['3', '4']]);
	same(readCells('1\r\n2\r\n\r\n4'), [['1'], ['2'], [''], ['4']], 'a blank cell in a column');
	same(readCells('a\t"two\nlines"\t"say ""hey"""\n"x'), [['a', 'two\nlines', 'say "hey"'], ['"x']]);
	same(readCells('"5" pipe\tb'), [['"5" pipe', 'b']], 'a mark that is part of the text');
	same(readCells(''), [['']]);
	same(readCells('\t'), [['', '']]);
	same(readCells('""\t1'), [['', '1']]);
	const cells = [['a', ''], ['b c', '1e5']];
	same(readCells(toTSV(cells)), cells, 'what is copied here');
});

test('pasted cells fill the rows from the caret down, column by column, and say what they could not', () => {
	const raw = model();
	const from = (list, name) => { const all = [...list.rows()]; return all.slice(all.findIndex((r) => r.name === name)); };
	const list = inputList(raw, { kinds: ['parameter'], open: new Set(['Kd\nvalue']) });
	const done = fillInputs(from(list, 'Kd'), 'value', readCells('0,2\tkg\n0.6\tg\n\n1.5\nabc\n\n8\n6\tmol\t\tsix of them\n0,4\t\n1\n'), how);
	assert(done.changed === 10 && done.emptied === 1, `${json(done.refused.map((r) => r.why))} ${done.changed} ${done.emptied}`);
	same(done.refused.map(({ row, why }) => `${inputName(row)}: ${why}`), [
		'Kd at Cs-137 · every Rock: The unit is one for the whole of Kd and stands in its first row',
		'Kd at Cs-137 · granite: “abc” is not a number',
	]);
	assert(done.beyond === 1, 'a line past the last row is not counted');
	const [porosity, m0, kd] = raw.parameters;
	assert(kd.value === 0.2 && kd.unit === 'kg' && m0.value === 6 && m0.unit === 'mol' && m0.comment === 'six of them' && porosity.value === 0.4 && porosity.unit === '-', json(raw.parameters));
	same(ed.setIndexes(kd, 'parameter').map((i) => [i.Radionuclides, i.Rock ?? '', ed.findEntry(kd, i).value ?? null]), [
		['Ra-226', 'granite', 8], ['Cs-137', '', 0.6], ['I-129', 'granite', null], ['I-129', 'gneiss', 1.5],
	], 'a blank cell lets go of the index and an empty one stays empty');
	// A blank cell says nothing of a number that has to be there.
	const blank = fillInputs(from(inputList(raw), 'M0'), 'value', readCells('\n0.9'), how);
	assert(blank.changed === 1 && m0.value === 6 && porosity.value === 0.9, json(blank));
	same(blank.refused, [], 'and is nothing to refuse');
	// A block that is locked is passed over, and says so.
	const locked = fillInputs(from(inputList(raw), 'M0'), 'value', readCells('7\n0.8'), { ...how, held: (name) => (name === 'M0' ? 'It is locked' : null) });
	assert(locked.changed === 1 && m0.value === 6 && locked.refused[0].why === 'It is locked', json(locked));
	same(fillInputs(from(inputList(raw), 'M0'), 'value', readCells('6'), { ...how, held: () => 'It is locked' }).refused, [], 'what it says already is no edit');
});

test('an empty cell beside pasted numbers leaves the unit, the distribution and the comment that stand there; in the table coming back it empties them', () => {
	const raw = model();
	const kd = raw.parameters[2];
	const beside = fillInputs([...inputList(raw, { open: true }).rows()].filter((r) => r.name === 'Kd'), 'value', readCells('0.2\t\t\t\n0.6\t\t\t'), how);
	assert(beside.changed === 2 && !beside.emptied && !beside.refused.length, json(beside));
	assert(kd.value === 0.2 && kd.unit === 'm3/kg' && kd.pdf?.kind === 'unif' && /compilation/.test(kd.comment), json(kd));
	const cells = readCells(toTSV(inputCells(inputList(raw, { open: true }).rows())));
	const first = cells.find((c) => c[0] === 'Kd');
	first[5] = '';
	first[6] = '';
	const back = placeInputs(raw, cells, how);
	assert(back.changed === 2 && back.emptied === 2 && !kd.pdf && !kd.comment && kd.unit === 'm3/kg' && kd.value === 0.2, json([back, kd]));
});

test('a unit filled down the rows of its block is one edit, whichever of them comes first', () => {
	const kd = (raw) => raw.parameters[2];
	const ofKd = (raw) => [...inputList(raw, { open: true }).rows()].filter((r) => r.name === 'Kd');
	const turns = { 'as they are copied': (a) => a, 'the other way about': (a) => a.toReversed(), 'by their numbers': (a) => a.toSorted((x, y) => Number(y[3]) - Number(x[3])) };
	for (const [how1, turn] of Object.entries(turns)) {
		const raw = model();
		const [head, ...lines] = readCells(toTSV(inputCells(ofKd(raw))));
		for (const line of lines) { line[4] = 'L/kg'; line[6] = 'another'; }
		const done = placeInputs(raw, [head, ...turn(lines)], how);
		same([done.changed, done.refused.map((r) => r.why), kd(raw).unit, kd(raw).comment], [2, [], 'L/kg', 'another'], how1);
		// Filled down half the rows, and not the one it stands in: said for each.
		const half = placeInputs(raw, [head, ...turn(lines.map((line, n) => [...line.slice(0, 4), n > 3 ? 'kg/L' : 'L/kg', ...line.slice(5)]))], how);
		same([half.changed, half.refused.length, [...new Set(half.refused.map((r) => r.why))], kd(raw).unit],
			[0, lines.length - 4, ['The unit is one for the whole of Kd and stands in its first row'], 'L/kg'], how1);
	}
	// And in cells pasted at a place, over rows that are listed in another order.
	const raw = model();
	const done = fillInputs(ofKd(raw).toReversed(), 'unit', ofKd(raw).map(() => ['L/kg']), how);
	same([done.changed, done.refused.length, kd(raw).unit], [1, 0, 'L/kg']);
});

test('two names that differ in a capital are two blocks, and a name in other letters finds the one it can be', () => {
	const raw = opened({
		name: 'Two', compartments: [],
		parameters: [{ name: 'k', value: 1, unit: '1/year' }, { name: 'K', value: 100, unit: 'm3' }, { name: 'Porosity', value: 0.3 }],
	});
	const cells = readCells(toTSV(inputCells(inputList(raw).rows())));
	assert(!placeInputs(raw, cells, how).changed, 'the table as it is copied changes it');
	cells.find((c) => c[0] === 'k')[3] = '2';
	const one = placeInputs(raw, cells, how);
	same([one.changed, ...raw.parameters.map((p) => p.value)], [1, 2, 100, 0.3], 'k, and K beside it');
	assert(placeInputs(raw, [['Block', 'Value'], ['POROSITY', '0.4'], ['K', '7']], how).changed === 2, 'in capitals');
	same(raw.parameters.map((p) => [p.value, p.unit ?? '']), [[2, '1/year'], [7, 'm3'], [0.4, '']]);
	// Where it could be either, it is neither.
	raw.parameters.push({ name: 'POROSITY', value: 9 });
	same(placeInputs(raw, [['Block', 'Value'], ['porosity', '1']], how).refused.map((r) => r.why), ['There is no input called porosity']);
});

test('what a spreadsheet shows of a number is no edit of it, and what was typed there is', () => {
	const raw = opened({ name: 'Digits', compartments: [], parameters: [{ name: 'half', value: 4.468e9 }, { name: 'rate', value: 0.0123456 }, { name: 'n', value: 1500 }] });
	const values = () => raw.parameters.map((p) => p.value);
	const back = (half, rate, n) => placeInputs(raw, [['Block', 'Value'], ['half', half], ['rate', rate], ['n', n]], how);
	const shown = back('4,47E+09', '0.0123', '1.50E+03');
	same([shown.changed, shown.rounded.map((r) => r.name)], [0, ['half', 'rate']], 'as it shows them');
	same(values(), [4.468e9, 0.0123456, 1500]);
	// Two digits are a number somebody typed; three that are not the number's are one too.
	const typed = back('4.5e9', '0.0125', '1500.0');
	same([typed.changed, typed.rounded.length], [2, 0], 'as they were typed');
	same(values(), [4.5e9, 0.0125, 1500]);
	// At a place in the table it was typed, whatever it is.
	assert(fillInputs(inputList(raw).rows(), 'value', [['0.0125'], ['4.50e9']], how).changed === 2 && values()[0] === 0.0125, json(values()));
});

test('the table comes back by its names, whatever order it is in and whatever is left of it', () => {
	for (const file of [...EXAMPLES, null]) {
		const raw = file ? example(file) : model();
		const was = json(raw);
		const cells = readCells(toTSV(inputCells(inputList(raw, { open: true }).rows())));
		assert(isWholeTable(cells) && cells[0].length === INPUT_HEAD.length, `${file}: ${json(cells[0])}`);
		const none = placeInputs(raw, cells, how);
		assert(!none.changed && !none.refused.length && json(raw) === was, `${file} was changed by its own table: ${json(none.refused.map((r) => r.why).slice(0, 3))}`);
	}
	const raw = model();
	const cells = readCells(toTSV(inputCells(inputList(raw, { open: true }).rows())));
	const line = (name, label) => cells.find((c) => c[0] === name && c[2] === label);
	line('Kd', 'I-129 · gneiss')[3] = '0,33';
	line('Kd', 'Cs-137 · gneiss')[3] = '';
	line('M0', '')[3] = '12';
	line('M0', '')[4] = 'mol';
	line('Water', 'Cs-137')[3] = 'x';
	const back = [cells[0], ...cells.slice(1).reverse(), ['Gone', '', '', '1'], ['', '']];
	const done = placeInputs(raw, back, how);
	assert(done.changed === 4, json(done));
	same(done.refused.map((r) => r.why), ['There is no input called Gone', '“x” is not a number']);
	assert(done.emptied === 1, `${done.emptied} emptied`);
	const [, m0, kd] = raw.parameters;
	assert(m0.value === 12 && m0.unit === 'mol' && ed.effectiveValue(kd, 'value', { Radionuclides: 'I-129', Rock: 'gneiss' }) === 0.33
		&& !ed.isOverridden(kd, 'value', { Radionuclides: 'Cs-137', Rock: 'gneiss' }), json(raw.parameters));
	// Two columns of it, headed in small letters and the other way about.
	assert(placeInputs(raw, [['value', 'block'], ['0,9', 'porosity']], how).changed === 1 && raw.parameters[0].value === 0.9, 'some of the columns');
	assert(!isWholeTable([['1', '2']]) && !isWholeTable([['Block', 'Index']]), 'any cells at all are the table');
	assert(INPUT_CELLS.length === 4);
});

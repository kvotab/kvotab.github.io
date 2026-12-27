/**
 * What the version report says of two models: every change, where it is and what
 * it came to, and nothing at all of two that say the same.
 *
 *   node test/run.js "^versions: "
 *
 * A reviewer acts on this report, and most of all on its "No differences": what
 * it passes over in silence is looked at by nobody. So the changes are made by
 * chance, from the same seeds every time, in the bundled examples and in a model
 * that has what they have not, and what has to be said of each is worked out
 * here from the change itself and never asked of the report.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { compareModels, reportLines, summary } from '../src/domain/versions.js';
import { materialiseShorthand, migrateKeys, syncDerivedUnits } from '../src/domain/edit.js';
import { SINGULAR, kindName } from '../src/domain/blocks.js';
import * as qa from '../src/domain/qa.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`versions: ${name}`, fn]);
const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };
const json = (v) => JSON.stringify(v);
const same = (a, b, what) => assert(json(a) === json(b), `${what ?? 'not the same'}: ${json(a)} where ${json(b)} was expected`);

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
const pick = (r, list) => list[Math.floor(r() * list.length)];
const below = (r, n) => Math.floor(r() * n);

/** The same things in another order. */
function shuffled(r, list) {
	const out = [...list];
	for (let i = out.length - 1; i > 0; i--) {
		const j = below(r, i + 1);
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

/** The report on two models, line by line. */
const report = (before, after) => reportLines(compareModels(before, after));
/** What it says of the fields of one block, or of the one list there is: the lines that are set in. */
const rows = (lines) => lines.filter((line) => line.startsWith('    ')).map((line) => line.trim());
const NOTHING = 'No differences.';

// --- the models ----------------------------------------------------------------------

/** A model as the page has it once it is open. */
function opened(raw) {
	const model = migrateKeys(structuredClone(raw));
	materialiseShorthand(model);
	syncDerivedUnits(model);
	return model;
}

/** What the bundled examples have not: values over two lists, tables of their own at an index, sub-systems, materials. */
const madeUp = () => ({
	name: 'Made up', author: 'A. Reader', decay_unit: 'Bq',
	simulation: {
		start_time: 0, end_time: 20, output_points: 5, spacing: 'linear', solver: 'dp45', endpoints: ['Dose', 'Geo.Deep [b]'], switch_times: ['tsw', 5],
	},
	index_lists: [
		{ name: 'Contaminants', for_contaminants: true, indices: [{ name: 'Cs-137', enabled: true }, { name: 'Water', unit: 'kg', enabled: true }] },
		{ name: 'Site', indices: [{ name: 'a', enabled: true }, { name: 'b', enabled: false }] },
		{ name: 'Region', indices: ['n', 's'], mapping: { to: 'Site', pairs: [{ from: 'n', to: 'a' }, { from: 's', to: 'b' }] } },
	],
	systems: ['Geo'], groups: [{ name: 'Pair', colour: '#123456' }],
	parameters: [
		{ name: 'Kd', value: 1, unit: 'm3/kg', index_lists: ['Site', 'Contaminants'], pdf: { kind: 'logn', params: { gm: 1, gsd: 2 } },
			entries: [{ index: { Site: 'a', Contaminants: 'Water' }, value: 2, comment: 'measured' },
				{ index: { Site: 'b', Contaminants: 'Cs-137' }, value: 3, pdf: { kind: 'norm', params: { mean: 3, sd: 1 } } }] },
		{ name: 'tsw', value: 7, index_lists: [], enabled: false, group: 'Pair' },
		{ system: 'Geo', name: 'v', value: 2, index_lists: ['Region'] },
	],
	lookups: [{ name: 'Rain', interpolation: 'linear', index_lists: ['Site'], points: [[0, 1], [10, 2, { kind: 'norm', params: { mean: 2, sd: 0.1 } }], [20, 3]],
		entries: [{ index: { Site: 'b' }, points: [[0, 3], [20, 5]] }] }],
	compartments: [{ name: 'Lake', initial: '10', index_lists: ['Site'] }, { system: 'Geo', name: 'Deep', initial: 'v * 2', index_lists: ['Site'], abstol: '1e-7' }],
	transfers: [{ name: 'Up', from: 'Geo.Deep', to: 'Lake', rate: '0.1', multiply_by_donor: true, index_lists: ['Site'],
		entries: [{ index: { Site: 'a' }, rate: 'half(0.4)' }] }],
	functions: [{ name: 'half', parameters: ['u'], equation: 'u / 2' }],
	expressions: [{ name: 'Dose', equation: 'Lake * Kd[a, Water]', index_lists: ['Site'] }],
	events: [{ name: 'Flood', timing: 'at', at: '12',
		actions: [{ kind: 'move', from: 'Lake', to: null, fraction: '0.5' }, { kind: 'move', from: 'Geo.Deep', to: 'Lake', fraction: '0.1' }] }],
	derived: [{ name: 'Worst', kind: 'max', of: 'Dose [a]' }],
	references: [{ name: 'Limit', of: 'Dose', kind: 'limit', value: 50 }],
	half_lives: { 'Cs-137': 30.05 },
	comments: { Site: 'two of them' },
});

/** Every bundled example and the one above, open. */
function models() {
	const dir = new URL('../examples/', import.meta.url);
	const examples = readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
		.map((f) => [f, opened(JSON.parse(readFileSync(new URL(f, dir), 'utf8')))]);
	return [...examples, ['the made-up model', opened(madeUp())]];
}

/** What is drawn and not reckoned with, of a block or a group. */
const DRAWN = new Set(['x', 'y', 'w', 'h', 'shape', 'colour', 'color', 'line_width', 'dash', 'collapsed', 'label']);
const ofTheDrawing = (path) => ['layout', 'view'].includes(path[0]) || (path.length === 3 && path[0] !== 'app' && DRAWN.has(path[2]));

/** Every place in a model: `['parameters', 0, 'value']`, with what stands there. A review is told as one thing, further down. */
function places(model) {
	const out = [];
	const walk = (v, path) => {
		if (path[2] === 'qa') return;
		if (path.length && !ofTheDrawing(path)) out.push([path, v]);
		if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], [...path, Array.isArray(v) ? Number(k) : k]);
	};
	walk(model, []);
	return out;
}

/** A copy of a model with `change(holder, key)` made at one place. */
function changedAt(model, path, change) {
	const copy = structuredClone(model);
	change(path.slice(0, -1).reduce((at, k) => at[k], copy), path[path.length - 1]);
	return copy;
}

/** Nothing said, whether it is written or not: the file may leave it out. */
const saysNothing = ([path, v]) => v === '' || v === null || (v === true && path[path.length - 1] === 'enabled')
	|| (typeof v === 'object' && !Object.keys(v).length && path[path.length - 1] !== 'index_lists');

/** How a report on a change inside one block has to be headed, or null where the change is not in one. */
function headed(model, path) {
	const kind = SINGULAR[path[0]];
	if (!kind || path.length < 3 || ['name', 'system'].includes(path[2])) return null;
	const b = model[path[0]][path[1]];
	return `~ ${kindName(kind)} ${b.system ? `${b.system}.` : ''}${b.name}`;
}

/** That what a report says of a field is not the same words twice. */
function twoSides(lines, at) {
	for (const line of lines) {
		const [before, after] = line.replace(/^[^:]*(\[[^\]]*\][^:]*)*: /, '').split(' → ');
		assert(after === undefined || before !== after, `${at}: "${line}" says the same before and after`);
		assert(!line.includes('[object'), `${at}: "${line}"`);
	}
}

/** What says which thing it is, or that it is a thing of another kind. */
const KNOWN_BY = new Set(['name', 'system', 'id', 'kind']);

// --- every change -----------------------------------------------------------------------

test('whatever is changed in a model is told, under its block and with what it came to', () => {
	const r = chance(20261227);
	let tried = 0;
	for (const [file, model] of models()) {
		const leaves = places(model).filter(([, v]) => v === null || typeof v !== 'object');
		for (const [path, was] of shuffled(r, leaves).slice(0, 45)) {
			const now = typeof was === 'number' ? was + 12345 : typeof was === 'boolean' ? !was : `${was ?? ''}ZQ`;
			const lines = report(model, changedAt(model, path, (at, k) => { at[k] = now; }));
			const at = `${file}, ${path.join('.')} from ${json(was)} to ${json(now)}`;
			assert(!lines.includes(NOTHING), `${at}: "${NOTHING}"`);
			twoSides(lines, at);
			const block = headed(model, path);
			if (block) same(lines.filter((line) => /^[+\-~↔] /.test(line)), [block], `${at}: the blocks it is said of`);
			const end = typeof now === 'string' ? now.slice(-8) : String(now);
			const found = lines.slice(2).filter((line) => line.includes(end));
			assert(found.length, `${at}: the new value is nowhere in\n${lines.join('\n')}`);
			tried += 1;
			// By the field that is another, however far in, but for what something is known by.
			const key = path[path.length - 1];
			if (typeof key !== 'string' || KNOWN_BY.has(key) || path.includes('index')) continue;
			const field = (line) => line.split(': ')[0].toLowerCase();
			assert(found.some((line) => field(line).endsWith(key.toLowerCase())), `${at}: "${key}" is not the field in\n${found.join('\n')}`);
		}
	}
	assert(tried > 900, `only ${tried} changes`);
});

test('whatever is taken out of a model or put into it is told, but for what says nothing where it stands', () => {
	const r = chance(20261228);
	let told = 0;
	let silent = 0;
	for (const [file, model] of models()) {
		// What a far-field path written long ago leaves out has a meaning of its own.
		const there = places(model).filter(([path]) => path[0] !== 'farfields' && !['created', 'saved'].includes(path[0]));
		for (const one of shuffled(r, there).slice(0, 45)) {
			const [path, was] = one;
			const without = changedAt(model, path, (at, k) => { if (Array.isArray(at)) at.splice(k, 1); else delete at[k]; });
			for (const [how, lines] of [['taken out', report(model, without)], ['put in', report(without, model)]]) {
				const at = `${file}, ${path.join('.')} ${how}, which is ${json(was).slice(0, 80)}`;
				twoSides(lines, at);
				assert(saysNothing(one) || !lines.includes(NOTHING), `${at}: "${NOTHING}"`);
			}
			if (saysNothing(one)) silent += 1; else told += 1;
		}
	}
	assert(told > 800 && silent > 5, `${told} told, ${silent} that say nothing`);
});

// --- values per index, points of a table ---------------------------------------------------

/** The ways a file may say where a value stands, of a block over `lists`. */
const WAYS = [
	(at, lists) => ({ index: Object.fromEntries(lists.map((l) => [l, at[l]])) }),
	(at, lists) => ({ index: Object.fromEntries([...lists].reverse().map((l) => [l, at[l]])) }),
	(at, lists) => ({ index: lists.map((l) => at[l]) }),
	(at, lists) => ({ indices: lists.map((l) => at[l]) }),
	(at, lists) => ({ index: lists.length === 1 ? at[lists[0]] : lists.map((l) => at[l]) }),
];

/** Fields as the report has to tell them: only those that differ, in the order of their names. */
const told = (where, was, now) => [...new Set([...Object.keys(was), ...Object.keys(now)])].sort()
	.filter((k) => String(was[k]) !== String(now[k]))
	.map((k) => `${where}.${k}: ${was[k] ?? '(absent)'} → ${now[k] ?? '(absent)'}`);

test('a value per index is told at its index, however a file writes it and wherever in the file it stands', () => {
	const r = chance(31);
	const LISTS = { Site: ['Bay', 'Ness', 'Fen'], RN: ['Cs-137', 'I-129', 'Ra-226', 'Tc-99'] };
	const tried = { value: 0, unit: 0, added: 0, removed: 0, none: 0, two: 0 };
	for (let round = 0; round < 300; round++) {
		const lists = pick(r, [['RN'], ['Site', 'RN'], ['RN', 'Site']]);
		const all = lists.reduce((some, l) => some.flatMap((at) => LISTS[l].map((i) => ({ ...at, [l]: i }))), [{}]);
		const was = new Map(shuffled(r, all).slice(0, 1 + below(r, 6)).map((at) => [at, { value: below(r, 100), ...(r() < 0.3 ? { comment: 'read off a map' } : {}) }]));
		const now = new Map([...was].map(([at, said]) => [at, { ...said }]));
		for (let n = below(r, 4); n > 0; n--) {
			const at = pick(r, all);
			const what = pick(r, ['value', 'unit', 'removed']);
			if (!now.has(at)) { now.set(at, { value: 100 + below(r, 100) }); tried.added += 1; }
			else if (what === 'removed') { now.delete(at); tried.removed += 1; }
			else { now.get(at)[what] = what === 'unit' ? 'L/kg' : 200 + below(r, 100); tried[what] += 1; }
		}
		const written = (values) => ({
			name: 'M', index_lists: Object.entries(LISTS).map(([name, indices]) => ({ name, indices })),
			parameters: [{ name: 'Kd', value: 1, index_lists: lists, entries: shuffled(r, [...values]).map(([at, said]) => ({ ...pick(r, WAYS)(at, lists), ...said })) }],
		});
		const expected = all.flatMap((at) => told(`entries[${lists.map((l) => at[l]).join(', ')}]`, was.get(at) ?? {}, now.get(at) ?? {}));
		const [a, b] = [written(was), written(now)];
		const lines = report(a, b);
		same(rows(lines).sort(), expected.sort(), `round ${round}: ${json(a.parameters[0].entries)} against ${json(b.parameters[0].entries)}`);
		same(lines.includes(NOTHING), expected.length === 0, `round ${round}: that nothing differs`);
		tried.none += expected.length === 0;
		tried.two += lists.length === 2;
	}
	assert(Object.values(tried).every((n) => n > 40), json(tried));
	// Two at one index: both of them are in the file.
	const twice = (...values) => ({ parameters: [{ name: 'Kd', value: 1, index_lists: ['RN'], entries: values.map((value) => ({ index: { RN: 'I-129' }, value })) }] });
	same(rows(report(twice(1, 2), twice(8, 9))), ['entries[I-129].value: 1 → 8', 'entries[I-129, number 2].value: 2 → 9'], 'two at one index');
});

test('a point of a table is told at its x, and a table that differs in more than twelve numbers is one line', () => {
	const r = chance(47);
	const tried = { value: 0, added: 0, removed: 0, turned: 0, few: 0, many: 0 };
	for (let round = 0; round < 200; round++) {
		const size = 3 + below(r, 30);
		const was = new Map(Array.from({ length: size }, (_, i) => [i * 10, { value: below(r, 1000) / 8 }]));
		const now = new Map([...was].map(([x, said]) => [x, { ...said }]));
		for (let n = r() < 0.3 ? 14 + below(r, 10) : below(r, 6); n > 0; n--) {
			const x = below(r, size) * 10 + (r() < 0.2 ? 5 : 0);
			if (!now.has(x)) { now.set(x, { value: 1000 + below(r, 1000) }); tried.added += 1; }
			else if (r() < 0.2 && now.size > 2) { now.delete(x); tried.removed += 1; }
			else { now.get(x).value = 2000 + below(r, 1000); tried.value += 1; }
		}
		// In any order, since a run sorts them; and numbers may be written as text.
		const points = (values) => shuffled(r, [...values]).map(([x, { value }]) => (r() < 0.2 ? [String(x), String(value)] : [x, value]));
		const atAnIndex = r() < 0.4;
		const written = (values) => {
			const table = atAnIndex ? { points: [[0, 1]], entries: [{ index: { Site: 'Bay' }, points: points(values) }] } : { points: points(values) };
			return { index_lists: [{ name: 'Site', indices: ['Bay'] }], lookups: [{ name: 'Rain', index_lists: ['Site'], ...table }] };
		};
		const field = atAnIndex ? 'entries[Bay].points' : 'points';
		const differ = [...new Set([...was.keys(), ...now.keys()])].flatMap((x) => told(`${field}[x = ${x}]`, was.get(x) ?? {}, now.get(x) ?? {}));
		const lines = rows(report(written(was), written(now)));
		if (differ.length <= 12) same(lines.sort(), differ.sort(), `round ${round}: a table of ${size}, ${differ.length} numbers of it another`);
		else {
			assert(lines.length === 1 && lines[0].startsWith(`${field}: `), `round ${round}: ${differ.length} numbers differ, and it says\n${lines.join('\n')}`);
			assert(lines[0].length < 200, `round ${round}: one line, and it has ${lines[0].length} characters`);
			twoSides(lines, `round ${round}`);
		}
		tried[differ.length > 12 ? 'many' : 'few'] += 1;
		tried.turned += differ.length === 0;
	}
	assert(Object.values(tried).every((n) => n > 15), json(tried));
	const spread = (sd) => ({ lookups: [{ name: 'Rain', points: [[0, 1], [10, 2, { kind: 'norm', params: { mean: 2, sd } }]] }] });
	same(rows(report(spread(0.1), spread(0.2))), ['points[x = 10].pdf.params.sd: 0.1 → 0.2'], 'the distribution of a point');
});

test('the points of an outline are told in their order, which is its shape, and those of a table are the same in any', () => {
	const [bay, crossed] = [[[0, 0], [10, 1], [11, 10], [1, 9]], [[0, 0], [11, 10], [10, 1], [1, 9]]];
	const drawn = (points) => ({ scenes: [{ name: 'Section', shapes: [{ name: 'Bay', points }] }] });
	same(report(drawn(bay), drawn(crossed)).slice(3),
		['Elsewhere', 'scenes[Section].shapes[Bay].points: [[0,0],[10,1],[11,10],[1,9]] → [[0,0],[11,10],[10,1],[1,9]]'], 'an outline');
	const table = (points) => ({ lookups: [{ name: 'Rain', points, entries: [{ index: { Site: 'Ness' }, points }] }] });
	same(report(table(bay), table(crossed)).slice(2), [NOTHING], 'a table, and one at an index');
});

test('an equation is shown whole, and of a long list the place where the two part', () => {
	const r = chance(59);
	for (let round = 0; round < 150; round++) {
		const terms = Array.from({ length: 30 + below(r, 40) }, (_, i) => `rate_${i} * ${below(r, 90) + 10}`);
		const list = Array.from({ length: 30 + below(r, 170) }, () => below(r, 9000) + 1000);
		const n = below(r, 25) + 1;
		const from = below(r, list.length - n + 1);
		const other = list.map((v, i) => (i >= from && i < from + n ? v + 9000 : v));
		const model = (equation, values) => ({
			expressions: [{ name: 'E', equation }], parameters: [{ name: 'p', value: 1, pdf: { kind: 'values', params: {}, values } }],
		});
		const [was, now] = [terms.join(' + '), [...terms.slice(0, -1), 'rate_0 * 99999'].join(' + ')];
		const lines = rows(report(model(was, list), model(now, other)));
		const at = `round ${round}: ${n} of ${list.length} numbers, from number ${from + 1} on`;
		assert(lines.includes(`equation: ${was} → ${now}`), `${at}: the equation is not whole in\n${lines.join('\n')}`);
		const values = lines.filter((line) => line.startsWith('pdf.values'));
		same(values.length, n > 12 ? 1 : n, `${at}: how many lines`);
		const [before, after] = values[0].split(' → ');
		assert(before.includes(String(list[from])) && after.includes(String(other[from])), `${at}: ${list[from]} became ${other[from]}, and it says "${values[0]}"`);
		assert(values.every((line) => line.length < 200), `${at}: a line of ${Math.max(...values.map((line) => line.length))} characters`);
	}
});

// --- what is no difference ----------------------------------------------------------------------

/** Every object of a model with its keys in another order. */
const otherKeys = (r, v) => (Array.isArray(v) ? v.map((x) => otherKeys(r, x))
	: v && typeof v === 'object' ? Object.fromEntries(shuffled(r, Object.keys(v)).map((k) => [k, otherKeys(r, v[k])])) : v);

/** Every block, with the name of its collection. */
const blocks = (model) => Object.keys(SINGULAR).flatMap((kind) => (model[kind] ?? []).map((b) => [kind, b]));

/** Ways to write a model that mean the same model. */
const SAME = {
	'keys in another order': (r, m) => { const other = otherKeys(r, m); for (const k of Object.keys(m)) delete m[k]; Object.assign(m, other); },
	'blocks in another order': (r, m) => { for (const kind of Object.keys(SINGULAR)) if (m[kind]) m[kind] = shuffled(r, m[kind]); },
	'values per index in another order': (r, m) => { for (const [, b] of blocks(m)) if (b.entries) b.entries = shuffled(r, b.entries); },
	'points in another order': (r, m) => {
		for (const [, b] of blocks(m)) for (const of of [b, ...(b.entries ?? [])]) if (of.points) of.points = shuffled(r, of.points);
	},
	'nuclides in another order': (r, m) => { if (m.nuclides) m.nuclides = shuffled(r, m.nuclides); },
	'numbers as text': (r, m) => {
		for (const [, b] of blocks(m)) for (const of of [b, ...(b.entries ?? [])]) if (typeof of.value === 'number') of.value = String(of.value);
		if (m.simulation) m.simulation.end_time = String(m.simulation.end_time);
	},
	'what is so anyway written out': (r, m) => {
		for (const [, b] of blocks(m)) { b.enabled ??= true; b.comment ??= ''; b.entries ??= []; }
		if (m.simulation) m.simulation.correlations ??= [];
		m.references ??= [];
		for (const l of m.index_lists ?? []) l.indices = l.indices.map((i) => (typeof i === 'string' ? { name: i, enabled: true } : { enabled: true, ...i }));
	},
	'drawn elsewhere': (r, m) => {
		for (const [, b] of blocks(m)) Object.assign(b, { x: below(r, 900), y: below(r, 900), colour: '#abcdef', line_width: 3, dash: 'dotted', label: 'Another' });
		m.layout = { Lake: { x: 1, y: 2 } };
		m.view = { show_parameters: r() < 0.5 };
		m.saved = '2027-01-01T00:00:00.000Z';
	},
};

test('two models that say the same have no differences, and a change in one written another way is told as it is', () => {
	const r = chance(73);
	const tried = Object.fromEntries(Object.keys(SAME).map((k) => [k, 0]));
	const order = ([head, ...lines]) => [head, ...lines.sort()];
	for (const [file, model] of models()) {
		const leaves = places(model).filter(([path, v]) => v !== null && typeof v !== 'object' && !['index', 'indices'].includes(path[path.length - 2])
			&& !(path.length === 3 && ['name', 'system'].includes(path[2])) && !['x', 'y'].includes(path[path.length - 1]));
		for (let round = 0; round < 12; round++) {
			const ways = shuffled(r, Object.keys(SAME)).slice(0, 1 + below(r, 4));
			const again = (m) => { const copy = structuredClone(m); for (const way of ways) { SAME[way](r, copy); } return copy; };
			for (const way of ways) tried[way] += 1;
			const at = `${file} with ${ways.join(', ')}`;
			const lines = report(model, again(model));
			assert(lines.includes(NOTHING), `${at}:\n${lines.slice(0, 12).join('\n')}`);
			const [path, was] = pick(r, leaves);
			const other = changedAt(model, path, (of, k) => { of[k] = typeof was === 'number' ? was + 7 : typeof was === 'boolean' ? !was : `${was}Q`; });
			same(order(report(model, again(other))), order(report(model, other)), `${at}, and ${path.join('.')} changed`);
		}
	}
	assert(Object.values(tried).every((n) => n > 40), json(tried));
});

test('the order of an index list is told as the order, and the order of the nuclides is none of the report', () => {
	const r = chance(83);
	const ALL = ['Cs-137', 'I-129', 'Ra-226', 'Tc-99', 'Sr-90', 'Cl-36'];
	const tried = { turned: 0, kept: 0, added: 0, removed: 0 };
	for (let round = 0; round < 200; round++) {
		const was = shuffled(r, ALL).slice(0, 2 + below(r, 4));
		// The same, perhaps with some gone and some new, perhaps in another order.
		const kept = was.filter(() => r() < 0.85);
		const fresh = ALL.filter((x) => !was.includes(x) && r() < 0.3);
		const now = r() < 0.5 ? shuffled(r, [...kept, ...fresh]) : [...kept, ...fresh];
		const [a, b] = [was.filter((x) => now.includes(x)), now.filter((x) => was.includes(x))];
		const came = now.filter((x) => !was.includes(x));
		const went = was.filter((x) => !now.includes(x));
		const bits = [came.length ? `+ ${came.join(', ')}` : '', went.length ? `- ${went.join(', ')}` : ''].filter(Boolean);
		const turned = json(a) !== json(b);
		const at = `round ${round}: ${was.join(' ')} against ${now.join(' ')}`;
		const list = (indices) => ({ index_lists: [{ name: 'RN', indices: indices.map((name) => (r() < 0.5 ? name : { name, enabled: true })) }] });
		same(report(list(was), list(now)).slice(2).filter(Boolean), !turned && !bits.length ? [NOTHING] : [
			'Index lists', `~ RN${bits.length ? `: ${bits.join('; ')}` : ''}`, ...(turned ? [`    the order: ${a.join(', ')} → ${b.join(', ')}`] : [])], at);
		same(report({ nuclides: was }, { nuclides: now }).slice(3), !bits.length ? [] : ['Nuclides', ...bits], `the nuclides, ${at}`);
		for (const [k, yes] of Object.entries({ turned, kept: !turned && !bits.length, added: came.length, removed: went.length })) tried[k] += yes ? 1 : 0;
	}
	assert(Object.values(tried).every((n) => n > 15), json(tried));
});

// --- whole blocks -------------------------------------------------------------------------------

test('a block that came, went, was renamed, moved or changed is told as what it is, and each is counted', () => {
	const r = chance(97);
	const FIELD = { parameters: 'value', expressions: 'equation', compartments: 'initial' };
	const tried = { added: 0, removed: 0, changed: 0, renamed: 0, moved: 0, itself: 0 };
	for (let round = 0; round < 200; round++) {
		const [was, now] = [{}, {}];
		const n = { added: 0, removed: 0, changed: 0, renamed: 0, moved: 0 };
		const expected = [];
		for (let i = 4 + below(r, 10); i > 0; i--) {
			const kind = pick(r, Object.keys(FIELD));
			const at = pick(r, ['', 'A', 'B', 'A.C']);
			const what = pick(r, ['', ...Object.keys(n)]);
			// Several that are moved say the same, and are told apart by their names.
			const value = String(what === 'moved' ? below(r, 2) : 100 + i);
			// A block that reads itself does so by the name it has.
			const itself = kind !== 'parameters' && r() < 0.5;
			const equation = (name, says) => (itself ? `${says} * ${name} + ${name}[top]` : says);
			const put = (model, name, system, says) => {
				(model[kind] ??= []).push({ name, ...(system ? { system } : {}), [FIELD[kind]]: equation(name, says) });
				tried.itself += itself;
				return `${system ? `${system}.` : ''}${name}`;
			};
			const [from, to] = [what !== 'added' && put(was, `b${i}`, at, value), what !== 'removed' && put(now,
				what === 'renamed' ? `other${i}` : `b${i}`,
				what === 'moved' || (what === 'renamed' && r() < 0.3) ? pick(r, ['', 'A', 'B', 'A.C'].filter((s) => s !== at)) : at,
				what === 'changed' ? `${value}0` : value)];
			const word = kindName(SINGULAR[kind]);
			if (what) n[what] += 1;
			expected.push(...({
				added: [`+ ${word} ${to}`], removed: [`- ${word} ${from}`],
				changed: [`~ ${word} ${from}`, `    ${FIELD[kind]}: ${equation(`b${i}`, value)} → ${equation(`b${i}`, `${value}0`)}`],
				renamed: [`↔ ${word} ${from} → ${to} (renamed)`], moved: [`↔ ${word} ${from} → ${to} (moved)`],
			}[what] ?? []));
		}
		for (const kind of Object.keys(now)) now[kind] = shuffled(r, now[kind]);
		const lines = report(was, now);
		const at = `round ${round}: ${json(was)} against ${json(now)}`;
		same(lines.slice(3).sort(), expected.sort(), at);
		const count = (model) => Object.values(model).flat().length;
		same(lines[1], expected.length ? `Blocks: ${count(was)} before, ${count(now)} after — ${
			Object.entries(n).filter(([, k]) => k).map(([what, k]) => `${k} ${what}`).join(', ')}` : '', `${at}: the count`);
		same(summary(compareModels(was, now)), expected.length ? lines[1].split(' — ')[1] : 'no differences', `${at}: in one line`);
		for (const k of Object.keys(n)) tried[k] += n[k];
	}
	assert(Object.values(tried).every((k) => k > 100), json(tried));
});

test('a review is told as what it came to, by whom and when, and the stamp it is kept with is not', () => {
	const model = () => ({ simulation: { qa: true }, parameters: [{ name: 'Kd', value: 1, index_lists: [], pdf: { kind: 'logn', params: { gm: 1, gsd: 2 } } }] });
	const reviewed = (...reviews) => {
		const m = model();
		for (const { locked, ...review } of reviews) {
			qa.record(m.parameters[0], review);
			if (locked) qa.setLocked(m.parameters[0], true);
		}
		return m;
	};
	const march = { status: 'approved', reviewer: 'A. Reader', at: '2026-03-02T10:00:00Z' };
	const april = { status: 'review', by: 'B. Reader', at: '2026-04-05T10:00:00Z', comment: 'the unit?' };
	same(rows(report(model(), reviewed(march))), ['review: (absent) → Approved by A. Reader, 2026-03-02'], 'approved');
	same(rows(report(reviewed(march), reviewed(march, april))),
		['review: Approved by A. Reader, 2026-03-02 → Needs review by B. Reader, 2026-04-05, the unit?'], 'marked for review since');
	same(rows(report(reviewed(march), reviewed({ ...march, locked: true }))),
		['review: Approved by A. Reader, 2026-03-02 → Approved by A. Reader, 2026-03-02, locked'], 'locked since');
	// Two of one day, by the time of it; two that read alike to the second, by what else was written.
	const at = (time, more = {}) => reviewed({ ...march, ...more, at: `2026-03-02T${time}Z` }, march);
	const later = (time) => reviewed(march, { ...march, at: `2026-03-02T${time}Z` });
	same(rows(report(reviewed(march), later('13:30:00'))),
		['review: Approved by A. Reader, 2026-03-02 10:00 UTC → Approved by A. Reader, 2026-03-02 13:30 UTC'], 'approved again the same day');
	same(rows(report(reviewed(march), later('10:00:20'))),
		['review: Approved by A. Reader, 2026-03-02 10:00:00 UTC → Approved by A. Reader, 2026-03-02 10:00:20 UTC'], 'approved again within the minute');
	same(rows(report(at('09:00:00', { comment: 'for now' }), at('09:00:00', { comment: 'as measured' }))),
		['review.history[1].comment: for now → as measured'], 'the comment on the review before the last');
	// As a file of the autumn of 2026 has the stamp, with nothing in it of what lies inside a distribution.
	const older = reviewed(march);
	const { qa: review, ...block } = older.parameters[0];
	review.stamp = JSON.stringify(block, Object.keys(block).sort());
	assert(review.stamp !== reviewed(march).parameters[0].qa.stamp, 'the older stamp is not what this test takes it for');
	same(report(older, reviewed(march)).slice(2), [NOTHING], 'the same approval in a file and in the model it was opened into');
});

// --- the Guide -----------------------------------------------------------------------------------

test('the report shown in the Guide is the one there is on two such models', () => {
	const january = {
		name: 'Well', simulation: { end_time: 1000 }, index_lists: [{ name: 'RN', indices: ['Cs-137'] }],
		parameters: [{ name: 'k_old', value: 0.1 },
			{ name: 'Kd', value: 1, index_lists: ['RN'], entries: [{ index: { RN: 'Cs-137' }, value: 100 }], pdf: { kind: 'logn', params: { gm: 1, gsd: 2 } } }],
		compartments: [{ name: 'Soil', initial: '1' }, { name: 'Well', initial: '0' }],
		transfers: [{ name: 'Leach', from: 'Soil', to: 'Well', rate: 'k_old * Soil' }],
		expressions: [{ name: 'Dose', equation: 'Well * 2' }],
		lookups: [{ name: 'Rain', points: [[0, 0.5], [10, 0.5], [20, 0.5]] }],
	};
	const march = structuredClone(january);
	const [k, kd] = march.parameters;
	Object.assign(march, { name: 'Well, revised', simulation: { end_time: 10000 }, expressions: [{ name: 'Dose', equation: 'Lake * 2' }] });
	march.index_lists[0].indices.push('Ra-226');
	k.name = 'k';
	kd.entries = [{ index: { RN: 'Cs-137' }, value: 200 }, { index: { RN: 'Ra-226' }, value: 500, comment: 'site data' }];
	kd.pdf.params.gsd = 3;
	march.compartments[1] = { name: 'Lake', initial: '1000' };
	Object.assign(march.transfers[0], { to: 'Lake', rate: 'k * Soil' });
	march.lookups[0].points[1][1] = 0.8;
	const guide = readFileSync(new URL('../GUIDE.md', import.meta.url), 'utf8');
	const section = guide.slice(guide.indexOf('\n## Version report\n') + 1).split(/\n## /)[0];
	const shown = /\n```\n(Version report: [\s\S]*?)\n```\n/.exec(section)?.[1];
	assert(shown, 'the section "Version report" shows none');
	const lines = reportLines(compareModels(january, march), { before: 'well-jan.json' });
	const theirs = shown.split('\n');
	const at = lines.findIndex((line, i) => line !== theirs[i]);
	assert(shown === lines.join('\n'), `line ${at + 1} of it is "${theirs[at]}" in the Guide and "${lines[at]}" on the page`);
});

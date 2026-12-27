/**
 * Where a piece of work begins: the pictures of the models and what they are
 * said to show (../src/ui/modelpicture.js, ../src/domain/shows.js), the list
 * of files opened lately (../src/ui/recent.js), and the first model step by
 * step (../src/ui/firststeps.js).
 *
 *   node test/run.js "^start"      the part the suite runs
 *
 * The start window itself, with real presses, is
 * resources/tests/site/test-chrome-kompartment-start.py.
 */

import { readdirSync, readFileSync } from 'node:fs';
import * as ed from '../src/domain/edit.js';
import { SHOWS, whatItShows } from '../src/domain/shows.js';
import { pictureOf } from '../src/ui/modelpicture.js';
import { opening } from '../src/ui/startdialog.js';
import { MOST_RECENT, recentFiles } from '../src/ui/recent.js';
import { FIRST_STEPS, stepNow } from '../src/ui/firststeps.js';
import { dialogInfo } from '../src/ui/dialoginfo.js';
import { KIND_ICON } from '../src/ui/icons.js';
import { parseMarkdown } from '../src/ui/markdown.js';
import { fakeIdb } from './drafts.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`start: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const EXAMPLES = readdirSync(new URL('../examples/', import.meta.url)).filter((f) => f.endsWith('.json')).sort();
const example = (file) => JSON.parse(src(`../examples/${file}`));

// --- the pictures ---------------------------------------------------------------

test('every example has a picture, with all of it inside its frame, and is left as it was', () => {
	const kinds = new Set(ed.DRAWN_KINDS.map(([, kind]) => kind));
	for (const file of EXAMPLES) {
		const raw = example(file);
		const was = json(raw);
		const pic = pictureOf(raw);
		assert(json(raw) === was, `${file} was changed by being drawn`);
		assert(pic?.boxes.length > 0, `${file} has no picture`);
		const { x, y, w, h } = pic.frame;
		assert([x, y, w, h].every(Number.isFinite) && w > 0 && h > 0, `${file}: ${json(pic.frame)}`);
		const within = (px, py) => px >= x - 1e-9 && px <= x + w + 1e-9 && py >= y - 1e-9 && py <= y + h + 1e-9;
		for (const b of pic.boxes) {
			assert(kinds.has(b.kind) || b.kind === 'system', `${file}: ${b.name} is a ${b.kind}`);
			assert(b.w > 0 && b.h > 0 && within(b.x, b.y) && within(b.x + b.w, b.y + b.h), `${file}: ${b.name} is outside the picture`);
		}
		for (const l of pic.lines) assert(within(l.x1, l.y1) && within(l.x2, l.y2), `${file}: a line runs out of the picture`);
	}
});

test('a picture has what the diagram has: the kinds its view shows, a line once, and what leaves the model', () => {
	const model = (view = {}) => ({
		name: 'M',
		compartments: [{ name: 'A', initial: 1 }, { name: 'B', initial: 0 }],
		expressions: [{ name: 'E', equation: '2 * k' }],
		parameters: [{ name: 'k', value: 1 }],
		transfers: [
			{ name: 'T1', from: 'A', to: 'B', rate: 'k' }, { name: 'T2', from: 'A', to: 'B', rate: 'E' },
			{ name: 'T3', from: 'B', to: 'A', rate: 1 }, { name: 'Out', from: 'B', to: null, rate: 1 },
		],
		inflows: [{ name: 'In', to: 'A', rate: 1 }],
		view,
	});
	const names = (m) => pictureOf(m).boxes.map((b) => b.name).join();
	const lines = (m, link) => pictureOf(m).lines.filter((l) => l.link === link).length;
	const all = { show_expressions: true, show_parameters: true };
	assert(names(model(all)) === 'A,B,E,k', names(model(all)));
	assert(names(model({ show_expressions: false, show_parameters: false })) === 'A,B');
	// Two transfers one way are one line, and one back is another.
	assert(lines(model({ show_sinks: false, show_sources: false }), false) === 2, `${lines(model({ show_sinks: false, show_sources: false }), false)}`);
	assert(lines(model({ show_sinks: true, show_sources: false }), false) === 3 && lines(model({ show_sinks: true, show_sources: true }), false) === 4);
	// What reads what, only where the model has all of it shown.
	const read = (mode) => lines(model({ ...all, show_influences: mode }), true);
	assert(read('none') === 0 && read('selected') === 0 && read('all') === 3, `${read('none')} ${read('selected')} ${read('all')}`);
	assert(pictureOf({ name: 'Empty', compartments: [] }) === null && pictureOf({}) === null, 'a model with nothing in it has a picture');
	// Where the blocks were put is where they are.
	const placed = model();
	placed.layout = { A: { x: 10, y: 20 }, B: { x: 400, y: 20 } };
	const at = Object.fromEntries(pictureOf(placed).boxes.map((b) => [b.name, [b.x, b.y]]));
	assert(json([at.A, at.B]) === json([[10, 20], [400, 20]]), json(at));
});

test('what is in a sub-system is drawn as the sub-system', () => {
	const m = {
		name: 'M',
		compartments: [{ name: 'Lake', initial: 1 }, { name: 'Top', system: 'Soil', initial: 0 }, { name: 'Deep', system: 'Soil', initial: 0 }],
		transfers: [
			{ name: 'Sink', from: 'Lake', to: 'Soil.Top', rate: 1 }, { name: 'Down', system: 'Soil', from: 'Soil.Top', to: 'Soil.Deep', rate: 1 },
		],
	};
	const pic = pictureOf(m);
	assert(json(pic.boxes.map((b) => [b.name, b.kind])) === json([['Lake', 'compartment'], ['Soil', 'system']]), json(pic.boxes));
	assert(pic.lines.length === 1, `${pic.lines.length} lines`);
	const inside = { name: 'M', compartments: [{ name: 'Top', system: 'Soil', initial: 1 }] };
	assert(pictureOf(inside)?.boxes.map((b) => b.kind).join() === 'system', 'a model all in one sub-system has no picture');
});

test('every kind of block has a colour of its own near to and far off, and so has its mark', () => {
	const css = src('../css/app.css').replace(/\/\*[\s\S]*?\*\//g, '');
	const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sels: sel.split(',').map((s) => s.trim().replace(/\s+/g, ' ')), body }));
	const says = (sel, what) => rules.some((r) => r.sels.includes(sel) && what.test(r.body));
	// A kind renamed without its rule is drawn as nothing in particular: in the
	// background's own colour, which nobody is told of.
	for (const [, kind] of [...ed.DRAWN_KINDS, [null, 'system']]) {
		assert(says(`.gnode-${kind} .gnode-body`, /(^|[;\s])fill: var\(--node-fill-(?!hover)|(^|[;\s])fill: /), `a ${kind} has no colour on the diagram`);
	}
	for (const { tone } of Object.values(KIND_ICON)) assert(rules.some((r) => r.sels.some((s) => s.startsWith(`.bicon-${tone} `))), `the mark of ${tone} has no colour`);
	// And no rule is left for a kind there is none of.
	const kinds = new Set([...ed.DRAWN_KINDS.map(([, kind]) => kind), 'system', 'group']);
	const of = (re) => [...new Set([...css.matchAll(re)].map((m) => m[1]))];
	const stray = of(/\.gnode-([a-z_]+) \.gnode-body/g).filter((k) => !kinds.has(k));
	assert(!stray.length, `rules for no kind of block: ${stray}`);
	const tones = new Set(Object.values(KIND_ICON).map((k) => k.tone));
	const odd = of(/\.bicon-([a-z_]+) \.bicon-(?:body|mark|head)/g).filter((k) => !tones.has(k));
	assert(!odd.length, `rules for no mark: ${odd}`);
	const all = new Set([...ed.DRAWN_KINDS.map(([, kind]) => kind), 'transfer', 'inflow', 'system', 'transport']);
	const lost = [...of(/\.gedge-influence-([a-z_]+)/g)].filter((k) => !all.has(k));
	assert(!lost.length, `rules for no kind of block: ${lost}`);
});

// --- what the examples show -----------------------------------------------------

test('what an example shows is read off it, and there is an example of everything', () => {
	const by = Object.fromEntries(EXAMPLES.map((f) => [f, whatItShows(example(f))]));
	for (const { id, label } of SHOWS) assert(EXAMPLES.some((f) => by[f].includes(id)), `no example has: ${label}`);
	const has = (file, ...ids) => ids.every((id) => by[file].includes(id));
	assert(has('decay-chain.json', 'decay') && has('waste-packages.json', 'waste') && has('farfield.json', 'farfield') && has('scenarios.json', 'scenarios')
		&& has('recorders.json', 'recorders') && has('lookup-driver.json', 'lookups') && has('thermostat.json', 'events') && has('biosphere.json', 'uncertain'), json(by));
	assert(!by['lorenz.json'].includes('decay') && !by['four-compartment.json'].includes('lookups'), json(by));
	assert(json(whatItShows({})) === '[]' && json(whatItShows(null)) === '[]');
	assert(json(whatItShows({ compartments: [{ name: 'A', dydt: ' ' }] })) === '[]' && json(whatItShows({ compartments: [{ name: 'A', dydt: '-A' }] })) === '["dydt"]');
	assert(new Set(SHOWS.map((s) => s.id)).size === SHOWS.length && new Set(SHOWS.map((s) => s.label)).size === SHOWS.length);
});

test('a card has the beginning of the description, to the end of a sentence', () => {
	assert(opening('One. Two is longer.', 4) === 'One.' && opening('One. Two is longer.', 5) === 'One. Two is longer.');
	assert(opening('No end to it') === 'No end to it' && opening(undefined) === '' && opening(null) === '');
	// A number, a name with a point in it and what follows a small letter are no ends.
	assert(opening('It is 3.5 m deep, i.e. shallow. Next.', 5) === 'It is 3.5 m deep, i.e. shallow.');
	assert(opening('Reads `k` and\n`E`.  More.', 3) === 'Reads k and E.');
	for (const file of EXAMPLES) {
		const { description } = example(file);
		const said = opening(description);
		assert(said.length >= 40 && /[.!?]$/.test(said), `${file} is said to be: ${said}`);
	}
});

// --- files opened lately --------------------------------------------------------

/** A file the browser has given a way to: the same one when asked is the one by its path. */
class Handle {
	constructor(path) { this.path = path; this.name = path.split('/').pop(); }

	async isSameEntry(other) { return this.path === other.path; }
}

/** A browser's database that keeps a handle as a handle, as a browser's does. */
function database() {
	const idb = fakeIdb();
	idb.clone = (v) => (v?.handle ? { ...structuredClone({ ...v, handle: null }), handle: v.handle } : structuredClone(v));
	return idb;
}
const names = (files) => files.list().map((f) => f.name).join();

test('files opened lately are newest first, one file once, and so many and no more', async () => {
	const idb = database();
	const files = recentFiles({ idb, most: 3 });
	assert(names(files) === '');
	for (const p of ['a.json', 'b.json', 'c.json']) await files.note({ handle: new Handle(p), name: p, title: `Model ${p[0]}` });
	assert(names(files) === 'c.json,b.json,a.json', names(files));
	const id = files.list()[2].id;
	await files.note({ handle: new Handle('a.json'), name: 'a.json', title: 'Another model' });
	assert(names(files) === 'a.json,c.json,b.json' && files.list()[0].id === id && files.list()[0].title === 'Another model', json(files.list()));
	// The same name in another folder is another file.
	await files.note({ handle: new Handle('old/a.json'), name: 'a.json' });
	assert(names(files) === 'a.json,a.json,c.json', names(files));
	assert(files.handle(files.list()[0].id).path === 'old/a.json' && files.handle('nothing') === null);
	// Another visit has them as they were left.
	const next = recentFiles({ idb, most: 3 });
	assert(names(next) === '');
	await next.load();
	assert(json(next.list()) === json(files.list()), json(next.list()));
	assert(!('handle' in next.list()[0]), 'the way to a file is handed out with its name');
	assert(MOST_RECENT === 8 && /last eight files/.test(json(dialogInfo('start').topic())), 'how many are kept is not what the (i) says');
});

test('one taken off the list, and the list emptied, are so on the next visit', async () => {
	const idb = database();
	const files = recentFiles({ idb });
	for (const p of ['a.json', 'b.json', 'c.json']) await files.note({ handle: new Handle(p), name: p });
	await files.drop(files.list()[1].id);
	const next = recentFiles({ idb });
	await next.load();
	assert(names(files) === 'c.json,a.json' && names(next) === 'c.json,a.json', `${names(files)} | ${names(next)}`);
	await files.drop('nothing');
	assert(names(files) === 'c.json,a.json');
	await files.clear();
	await next.load();
	assert(names(files) === '' && names(next) === '');
});

test('two windows add to one list, and neither writes over the other', async () => {
	const idb = database();
	const one = recentFiles({ idb });
	const two = recentFiles({ idb });
	await Promise.all([
		one.note({ handle: new Handle('a.json'), name: 'a.json' }), one.note({ handle: new Handle('b.json'), name: 'b.json' }),
	]);
	await two.note({ handle: new Handle('c.json'), name: 'c.json' });
	await one.note({ handle: new Handle('d.json'), name: 'd.json' });
	assert(names(one) === 'd.json,c.json,b.json,a.json', names(one));
	await two.load();
	assert(names(two) === names(one));
});

test('where the browser keeps nothing, the window has its own list; a row that is no file is left out', async () => {
	for (const idb of [null, Object.assign(database(), { refuses: 'QuotaExceededError' })]) {
		const files = recentFiles({ idb });
		await files.load();
		await files.note({ handle: new Handle('a.json'), name: 'a.json' });
		assert(names(files) === 'a.json', `${idb ? 'refused' : 'no database'}: ${names(files)}`);
		await files.drop(files.list()[0].id);
		await files.clear();
		assert(names(files) === '');
	}
	const idb = database();
	const files = recentFiles({ idb });
	await files.note({ handle: new Handle('a.json'), name: 'a.json' });
	idb.databases.get('kompartment.recent').get('files').rows.set('x', { id: 'x', name: 'no handle', at: 1e15 });
	idb.databases.get('kompartment.recent').get('files').rows.set('y', { id: 'y', handle: {}, at: 1e15 });
	const next = recentFiles({ idb });
	await next.load();
	assert(names(next) === 'a.json', names(next));
	// A handle that cannot be asked, or that throws, is to no file that is known.
	for (const odd of [{ name: 'a.json' }, { name: 'a.json', isSameEntry() { throw new Error('gone'); } }]) await files.note({ handle: odd, name: 'a.json' });
	assert(names(files) === 'a.json,a.json,a.json', names(files));
});

// --- the first model ------------------------------------------------------------

const FACTS = {
	compartments: [], transfers: [], unit: 'year', run: false, looked: false, press: 'Right-click', twice: 'Double-click',
};
const at = (more) => stepNow({ ...FACTS, ...more })?.id ?? null;
const A = { name: 'Lake' };
const B = { name: 'Sea' };
const T = { from: 'Lake', to: 'Sea' };

test('the next step comes out of the model as it is, and what is undone comes back', () => {
	const way = [
		['first', {}],
		['second', { compartments: [A] }],
		['join', { compartments: [A, B] }],
		['amount', { compartments: [A, B], transfers: [T] }],
		['rate', { compartments: [{ ...A, initial: '1000' }, B], transfers: [T] }],
		['run', { compartments: [{ ...A, initial: '1000' }, B], transfers: [{ ...T, rate: '0.05' }] }],
		['look', { compartments: [{ ...A, initial: '1000' }, B], transfers: [{ ...T, rate: '0.05' }], run: true }],
		[null, { compartments: [{ ...A, initial: '1000' }, B], transfers: [{ ...T, rate: '0.05' }], run: true, looked: true }],
	];
	for (const [id, facts] of [...way, ...way.toReversed()]) assert(at(facts) === id, `${at(facts)} and not ${id}: ${json(facts)}`);
	assert(json(way.map(([id]) => id).filter(Boolean)) === json(FIRST_STEPS.map((s) => s.id)));
	FIRST_STEPS.forEach((s, k) => { const now = stepNow({ ...FACTS, ...way[k][1] }); assert(now.n === k + 1 && now.of === FIRST_STEPS.length, json(now)); });
	// Somebody who knows half of it begins half-way: a run of a model with one compartment does not skip the rest.
	assert(at({ compartments: [A], run: true, looked: true }) === 'second');
	// An outflow joins nothing, and neither does an inflow.
	assert(at({ compartments: [A, B], transfers: [{ from: 'Lake', to: null, rate: '1' }, { from: null, to: 'Sea', rate: '1' }] }) === 'join');
});

test('nought is nothing to hold and no rate; a value per index, a name or an equation is something', () => {
	const with_ = (c, t) => at({ compartments: [{ ...A, ...c }, B], transfers: [{ ...T, ...t }] });
	for (const nought of [undefined, null, '', ' ', 0, '0', '0.0', '0e0']) assert(with_({ initial: nought }) === 'amount', `${json(nought)} was something to hold`);
	for (const some of [1, '1e3', 'M0', '2 * k']) assert(with_({ initial: some }) === 'rate', `${json(some)} was nothing`);
	assert(with_({ initial: 0, entries: [{ initial: 0 }, { initial: '5' }] }) === 'rate' && with_({ initial: 0, entries: [{ initial: 0 }] }) === 'amount');
	assert(with_({ initial: 1 }, { rate: '0' }) === 'rate' && with_({ initial: 1 }, { rate: 'k' }) === 'run' && with_({ initial: 1 }, { rate: 0, entries: [{ rate: 'k' }] }) === 'run');
	// Whichever of the two holds it.
	assert(at({ compartments: [A, { ...B, initial: 3 }], transfers: [T] }) === 'rate');
});

test('the steps name what is on the diagram, and how it is pressed here', () => {
	const says = (more) => stepNow({ ...FACTS, ...more }).says;
	assert(says({}).includes('right-click the place') && says({ press: 'Hold a finger on' }).includes('hold a finger on the place'));
	assert(says({ compartments: [A] }).includes('beside **Lake**'));
	assert(says({ compartments: [A, B] }).includes('of **Lake** onto **Sea**'));
	// Drawn the other way, it is the one it leaves that has to hold something.
	assert(says({ compartments: [A, B], transfers: [{ from: 'Sea', to: 'Lake' }] }).includes('Give **Sea** something'));
	assert(says({ compartments: [{ ...A, initial: 1 }, B], transfers: [T], unit: 'day', twice: 'Tap twice on' }).includes('tap twice on the line')
		&& says({ compartments: [{ ...A, initial: 1 }, B], transfers: [T], unit: 'day' }).endsWith('leave it each day.'));
	for (const { say } of FIRST_STEPS) {
		const text = say({ ...FACTS, compartments: [A, B], transfers: [T] });
		assert(/\.$/.test(text) && !/undefined|\[object/.test(text), text);
	}
});

test('the Guide has the start window and the steps, and no part of the window has a tooltip', () => {
	const guide = src('../GUIDE.md');
	const heads = new Set(parseMarkdown(guide).filter((b) => b.type === 'heading').map((b) => b.text));
	assert(heads.has(dialogInfo('start').topic().more) && heads.has('Your first model'), 'a section is not in the Guide');
	// The words the steps have for what is on the page are the Guide's for it too.
	const first = guide.slice(guide.indexOf('\n## Your first model\n'));
	const part = first.slice(0, first.indexOf('\n## ', 5)).replace(/\s+/g, ' ');
	for (const words of ['Add a compartment', 'Initial inventory', 'Rate coefficient', 'Show me how', 'Chart']) assert(part.includes(`**${words}**`), `*Your first model* is without ${words}`);
	for (const file of ['startdialog.js', 'firststeps.js']) assert(!/\btitle: '(?!Start')|\.title = /.test(src(`../src/ui/${file}`)), `${file} has a tooltip`);
	// The marks are on what the page has.
	const css = src('../css/app.css');
	const marked = [...css.matchAll(/\[data-first-step="(\w+)"\]/g)].map((m) => m[1]);
	for (const id of marked) assert(FIRST_STEPS.some((s) => s.id === id), `a mark for ${id}, which is no step`);
	assert(['first', 'second', 'join', 'run', 'look'].every((id) => marked.includes(id)), json(marked));
});

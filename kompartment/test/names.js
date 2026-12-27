/**
 * What a name means, through everything that can be done to the blocks and the
 * sub-systems it is written among.
 *
 *   node test/run.js "^names: "
 *
 * A name alone means the block of the writer's own sub-system called that, or
 * else the one of the top level; one with dots in it is the whole path of a
 * block. An arrow's ends and what an event acts on are paths too. That is the
 * whole rule, read here by this file's own hand (`means`), so that a fault in
 * how the editor reads it does not hide in the test of it. An arrow lives with
 * the block it leaves, whatever kind that is of: it goes where that one goes, and
 * is in a copy when the blocks at both its ends are.
 *
 * Most of it is asked of models and edits made by chance, from the same seeds
 * every time: a rename or a move that has another block read is a wrong number
 * in a model that builds, and which names it takes is not to be thought out
 * beforehand.
 */

import * as ed from '../src/domain/edit.js';
import { tokenize } from '../src/parser/parser.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`names: ${name}`, fn]);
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

// --- a model read by this file's own hand ----------------------------------------------

/** What each kind of block writes in equations. */
const EQUATIONS = {
	parameters: [], lookups: [],
	compartments: ['initial', 'dydt'], expressions: ['equation'], functions: ['equation'],
	transfers: ['rate'], inflows: ['rate'],
	min_maxes: ['target', 'reset_trigger', 'start_trigger', 'stop_trigger'],
	running_means: ['target', 'reset_trigger', 'start_trigger', 'stop_trigger'],
	snapshots: ['target', 'initial', 'trigger'], delays: ['target', 'delay'], triggers: ['first', 'second'],
	farfields: ['tw', 'aperture', 'kd_m'], waste_packages: ['inventory', 'fail_at', 'fail_rate'],
	events: ['at', 'rate', 'from', 'until', 'trigger'],
	index_reductions: [], block_reductions: [],
};
const KINDS = Object.keys(EQUATIONS);

const home = (b) => b.system ?? '';
const path = (b) => (home(b) ? `${home(b)}.${b.name}` : b.name);
const blocks = (p) => KINDS.flatMap((k) => (p[k] ?? []).map((b) => [k, b]));

/** What a name means where it is written. */
function means(name, system, byPath) {
	if (name.includes('.')) return byPath.get(name) ?? null;
	return (system && byPath.get(`${system}.${name}`)) || (byPath.get(name) ?? null);
}

const OWN = 'its own';

/** Every name a block writes: where, what it means -- a block, nothing, or a name of a function's own -- and the text. */
function namesIn(kind, b, byPath) {
	const out = [];
	const equation = (where, text, locals = null) => {
		if (typeof text !== 'string') return;
		tokenize(text).forEach((t) => {
			if (t.type === 'ident') out.push({ where, to: locals?.has(t.value) ? OWN : means(t.value, home(b), byPath), text: t.value });
		});
	};
	const at = (where, name) => { if (name != null) out.push({ where, to: byPath.get(name) ?? null, text: name }); };
	for (const f of EQUATIONS[kind]) {
		equation(f, b[f], kind === 'functions' ? new Set(b.parameters) : null);
		for (const e of b.entries ?? []) equation(`${f} at an index`, e[f]);
	}
	if (kind === 'transfers' || kind === 'inflows') { at('from', b.from); at('to', b.to); }
	for (const a of b.actions ?? []) {
		equation('share', a.fraction);
		for (const end of ['block', 'from', 'to']) at(`acts on (${end})`, a[end]);
	}
	if (kind === 'index_reductions') out.push({ where: 'target', to: means(b.target, home(b), byPath), text: b.target });
	if (kind === 'block_reductions') for (const t of b.targets) out.push({ where: 'targets', to: means(t, home(b), byPath), text: t });
	return out;
}

const ARROWS = ['transfers', 'inflows'];
const arrows = (p) => ARROWS.flatMap((k) => p[k] ?? []);
/** The blocks at the ends of an arrow, by their paths. */
const ends = (arrow) => [arrow.from, arrow.to].filter((n) => n != null);

/** The names of every block, by the block itself. */
function reading(p) {
	const byPath = new Map(blocks(p).map(([, b]) => [path(b), b]));
	return new Map(blocks(p).map(([k, b]) => [b, namesIn(k, b, byPath)]));
}

// --- models by chance ------------------------------------------------------------------

/** Few of them, so that they meet. */
const NAMES = ['a', 'b', 'K', 'q', 'x', 'p'];
const SYSTEMS = ['A', 'B', 'A.B', 'A.C', 'B.A'];

/** A model of small sub-systems whose blocks read one another, each name written as it may be from where it stands. */
function byChance(r) {
	const pick = (list) => list[Math.floor(r() * list.length)];
	const p = {
		name: 'By chance', simulation: { start_time: 0, end_time: 1 }, index_lists: [{ name: 'L', indices: [{ name: 'i', enabled: true }] }],
		systems: SYSTEMS.filter(() => r() < 0.8), layout: {},
	};
	for (const s of [...p.systems]) if (s.includes('.') && !p.systems.includes(s.split('.')[0])) p.systems.push(s.split('.')[0]);
	const taken = new Set(p.systems);
	const make = (kind, extra = {}) => {
		for (let k = 0; k < 20; k++) {
			const at = r() < 0.35 ? '' : pick(['', '', ...p.systems]);
			const b = { name: pick(NAMES), ...(at ? { system: at } : {}) };
			if (taken.has(path(b))) continue;
			taken.add(path(b));
			(p[kind] ??= []).push(Object.assign(b, extra));
			return;
		}
	};
	for (let i = 0; i < 4; i++) { make('parameters', { value: i }); make('compartments'); make('expressions'); }
	for (const [kind, often, extra] of [
		['functions', 0.5, () => ({ parameters: [pick(NAMES), 'u'] })], ['lookups', 0.4, () => ({ points: [[0, 1], [1, 2]] })],
		['index_reductions', 0.5, () => ({ operation: 'sum' })], ['block_reductions', 0.5, () => ({ operation: 'sum' })],
		['snapshots', 0.4], ['min_maxes', 0.3], ['running_means', 0.3], ['delays', 0.3], ['triggers', 0.4],
		['farfields', 0.3], ['waste_packages', 0.3], ['events', 0.6],
	]) if (r() < often) make(kind, extra?.() ?? {});
	for (let i = 0; i < 3; i++) if (p.compartments) make('transfers');
	if (p.compartments && r() < 0.5) make('inflows');

	const all = blocks(p).map(([, b]) => b);
	const byPath = new Map(all.map((b) => [path(b), b]));
	/** A block's name as it can be written there, or null where none finds it: a block of the top level with a namesake nearer. */
	const written = (b, from, locals = null) => {
		if (!locals?.has(b.name) && means(b.name, from, byPath) === b && !(home(b) && r() < 0.15)) return b.name;
		return home(b) ? path(b) : null;
	};
	const text = (from, locals = null) => {
		const parts = Array.from({ length: 1 + Math.floor(r() * 3) }, () => written(pick(all), from, locals) ?? '1');
		if (locals && r() < 0.7) parts.push([...locals][0]);
		if (r() < 0.1) parts.push('nowhere');
		return parts.join(pick([' + ', ' * ']));
	};
	const boxes = p.compartments ?? [];
	// What an arrow can go into, and what it can leave: into a set of waste packages there goes none.
	const receivers = [...boxes, ...(p.farfields ?? [])];
	const donors = [...receivers, ...(p.waste_packages ?? [])];
	for (const [kind, b] of blocks(p)) {
		for (const f of EQUATIONS[kind]) {
			if (r() < 0.85) b[f] = text(home(b), kind === 'functions' ? new Set(b.parameters) : null);
		}
		if (kind === 'expressions' && r() < 0.2) Object.assign(b, { index_lists: ['L'], entries: [{ index: { L: 'i' }, equation: text(home(b)) }] });
		if (kind === 'transfers') { b.from = path(pick(donors)); b.to = r() < 0.8 ? path(pick(receivers)) : null; }
		if (kind === 'inflows') b.to = path(pick(receivers));
		if (kind === 'index_reductions') b.target = written(pick(all), home(b)) ?? 'nowhere';
		if (kind === 'block_reductions') b.targets = [0, 1].map(() => written(pick(all), home(b)) ?? 'nowhere');
		if (kind === 'events') {
			b.actions = [];
			if (boxes.length) b.actions.push({ kind: 'move', from: path(pick(boxes)), to: r() < 0.7 ? path(pick(boxes)) : null, fraction: text(home(b)) });
			if (p.waste_packages) b.actions.push({ kind: 'fail', block: path(p.waste_packages[0]), fraction: '1' });
		}
	}
	return p;
}

/** What is wrong with a model whose names were these, `except` blocks that are new in it. */
function moved(p, before) {
	const now = reading(p);
	const paths = blocks(p).map(([, b]) => path(b));
	const twice = [...paths, ...ed.systems(p)].find((n, i, a) => a.indexOf(n) !== i);
	if (twice) return `two things are called '${twice}'`;
	for (const [b, was] of before) {
		const is = now.get(b);
		if (!is) continue;
		if (is.length !== was.length) return `'${path(b)}' has ${is.length} names where it had ${was.length}`;
		for (const [k, w] of was.entries()) {
			// One that meant nothing may come to mean something.
			if (w.to == null || is[k].to === w.to) continue;
			const say = (to) => (to === OWN ? to : to ? path(to) : 'nothing');
			return `${w.where} of '${path(b)}' said ${w.text} and meant ${say(w.to)}: it says ${is[k].text} and means ${say(is[k].to)}`;
		}
	}
	return null;
}

test('every one of them means the same block after an edit as before it, whatever is renamed, moved or dissolved', () => {
	const tried = new Map();
	const followed = { compartments: 0, farfields: 0, waste_packages: 0 };
	for (let round = 0; round < 6000; round++) {
		const r = chance(1000003 + round);
		const pick = (list) => list[Math.floor(r() * list.length)];
		const p = byChance(r);
		const some = () => blocks(p).map(([, b]) => path(b)).filter(() => r() < 0.4);
		const one = () => path(pick(blocks(p))[1]);
		const where = () => pick(['', ...ed.systems(p)]);
		const system = ed.systems(p).length ? () => pick(ed.systems(p)) : () => 'A';
		const add = (name, at) => { (p.parameters ??= []).push({ name, value: 1, ...(at ? { system: at } : {}) }); };
		const edits = {
			renameBlock: () => [one(), pick(NAMES)],
			moveBlock: () => [one(), where()],
			moveBlocks: () => [some(), where()],
			moveSelection: () => [[...some(), ...ed.systems(p).filter(() => r() < 0.3)], where()],
			moveIntoNewSystem: () => [some(), pick([...NAMES, 'New'])],
			renameSystem: () => [system(), pick(['A', 'B', 'C', 'K', 'a'])],
			moveSystem: () => [system(), where()],
			deleteSystem: () => [system()],
			addSystem: () => [{ name: pick(NAMES), parent: where() }],
			// A new block, by the name it is offered and by one that is typed.
			uniqueName: () => [pick(NAMES), where()],
			validateName: () => [pick(NAMES), where()],
		};
		const [what, given] = Object.entries(edits)[Math.floor(r() * Object.keys(edits).length)];
		const args = given();
		const before = reading(p);
		const was = json(p);
		// What each arrow leaves, or reaches out of nowhere, and where that is.
		const held = new Map(blocks(p).map(([, b]) => [path(b), b]));
		const kept = arrows(p).map((a) => [a, held.get(ends(a)[0])]).map(([a, b]) => [a, b, home(b)]);
		let refused = null;
		try {
			if (what === 'uniqueName') add(ed.uniqueName(p, ...args), args[1]);
			else if (what === 'validateName') { refused = ed.validateName(p, args[0], { system: args[1] }); if (!refused) add(...args); }
			else ed[what](p, ...args);
		} catch (e) {
			refused = e.message;
		}
		const told = () => `round ${round}, ${what}(${json(args).slice(1, -1)})`;
		if (refused) assert(json(p) === was, `${told()} was refused, and the model is another: ${refused}`);
		const wrong = refused ? null : moved(p, before);
		assert(!wrong, `${told()}: ${wrong}`);
		for (const [a, b, at] of ['moveBlock', 'moveBlocks', 'moveIntoNewSystem'].includes(what) ? kept : []) {
			if (home(b) === at) continue;
			assert(home(a) === home(b), `${told()}: '${path(a)}' stayed behind when '${path(b)}' went`);
			followed[Object.keys(followed).find((k) => p[k]?.includes(b))] += 1;
		}
		const t = tried.get(what) ?? tried.set(what, { made: 0, refused: 0 }).get(what);
		t[refused ? 'refused' : 'made'] += 1;
	}
	// Each of them made often enough to say something.
	for (const [what, t] of tried) assert(t.made > 60, `${what}: ${json(t)}`);
	assert(tried.size === 11, [...tried.keys()].join());
	assert(Object.values(followed).every((n) => n > 30), `arrows that went with their blocks: ${json(followed)}`);
});

test('a copy reads what its original read, or what was copied with it, wherever it is put and whatever has gone since', () => {
	const tried = new Map();
	const carried = { compartments: 0, farfields: 0, waste_packages: 0 };
	for (let round = 0; round < 6000; round++) {
		const r = chance(7000003 + round);
		const pick = (list) => list[Math.floor(r() * list.length)];
		const source = byChance(r);
		const chosen = [...blocks(source).map(([, b]) => path(b)), ...ed.systems(source)].filter(() => r() < 0.3);
		// All of it, but for an arrow that is chosen without what it runs between; and an arrow that is not, when those are.
		const within = (b) => chosen.includes(path(b)) || chosen.some((s) => ed.systems(source).includes(s) && `${home(b)}.`.startsWith(`${s}.`));
		const whole = new Set(blocks(source).filter(([k, b]) => !ARROWS.includes(k) && within(b)).map(([, b]) => path(b)));
		const [along, left] = [[], []];
		for (const a of arrows(source)) {
			if (ends(a).every((n) => whole.has(n))) along.push(path(a));
			else if (within(a)) left.push(path(a));
		}
		const comes = [...whole, ...along];
		const nothing = !comes.length && !chosen.some((n) => ed.systems(source).includes(n));
		same(ed.canTravel(source, chosen), !nothing, `round ${round}: whether anything of ${chosen} goes by itself`);
		if (nothing) {
			const why = refusal(() => ed.copySelection(source, chosen));
			assert(left.length ? why.startsWith(`'${left[0]}' is the arrow between two blocks, so it cannot be copied on its own.`) : why === 'Nothing to copy',
				`round ${round}: ${chosen} copied: ${why}`);
			continue;
		}
		const taken = ed.copySelection(source, chosen);
		same([taken.blocks.map((b) => b.name).sort(), [...taken.stranded].sort()], [comes.sort(), left.sort()], `round ${round}: what comes with ${chosen}, and what is left`);
		for (const [k, b] of blocks(source)) if (along.includes(path(b))) for (const n of ends(b)) carried[KINDS.find((c) => source[c]?.some((x) => path(x) === n))] += 1;
		// What each copied block's names meant, by the paths of what they meant.
		const read = reading(source);
		const origins = taken.blocks.map(({ name, collection }) => {
			const b = source[collection].find((x) => path(x) === name);
			return { name, collection, names: read.get(b).map((n) => ({ ...n, to: n.to === OWN || !n.to ? n.to : path(n.to) })) };
		});
		const way = pick(['beside it', 'into another sub-system', 'after it has gone', 'into another model', 'where it was, in another model']);
		const elsewhere = way.endsWith('another model');
		const p = elsewhere ? byChance(r) : source;
		// Taken away with what reads it left behind, as a step back over a paste or the text of the model can.
		if (way === 'after it has gone') for (const k of KINDS) if (p[k]) p[k] = p[k].filter((b) => !origins.some((o) => o.name === path(b)));
		const system = way === 'beside it' || way === 'where it was, in another model' ? null : pick(['', ...ed.systems(p)]);
		const before = reading(p);
		const counts = Object.fromEntries(KINDS.map((k) => [k, (p[k] ?? []).length]));
		const was = json(p);
		const done = ed.pasteBlocks(p, taken, { system });
		const wrong = moved(p, before);
		assert(!wrong, `round ${round}, ${way}: ${wrong}`);
		// The copies stand after what was there, in the order they were taken.
		const copies = new Map();
		for (const o of origins) copies.set(o.name, p[o.collection][counts[o.collection]++]);
		const now = reading(p);
		const byPath = new Map([...before.keys()].map((b) => [path(b), b]));
		const untold = done.shadowed.map((s) => s.reference);
		for (const o of origins) {
			const c = copies.get(o.name);
			const is = now.get(c);
			assert(is.length === o.names.length, `round ${round}, ${way}: '${path(c)}' has ${is.length} names where '${o.name}' had ${o.names.length}`);
			for (const [k, n] of o.names.entries()) {
				if (n.to == null) continue;
				const it = is[k].to;
				const fits = n.to === OWN ? it === OWN
					: copies.has(n.to) ? it === copies.get(n.to)
						// Not copied: that block where it is there, and never one of the copies in its place.
						: elsewhere || !byPath.has(n.to) ? ![...copies.values()].includes(it) : it === byPath.get(n.to);
				if (fits) continue;
				// What cannot be spelled from where it lands is told, by the text that is left as it was. What is in the copy can.
				const at = copies.has(n.to) ? -1 : untold.indexOf(is[k].text);
				assert(at >= 0, `round ${round}, ${way} (${system}): ${n.where} of '${o.name}' said ${n.text} and meant ${n.to}: `
					+ `the copy '${path(c)}' says ${is[k].text} and means ${it === OWN ? it : it ? path(it) : 'nothing'}`);
				untold.splice(at, 1);
			}
		}
		tried.set(way, (tried.get(way) ?? 0) + 1);
	}
	assert(tried.size === 5 && [...tried.values()].every((n) => n > 300), json([...tried]));
	assert(Object.values(carried).every((n) => n > 60), `arrows that came with their ends: ${json(carried)}`);
});

// --- written cases, with the words ------------------------------------------------------

/** A few blocks of three places: `Kd` at the top level and in B, and A, which reads the first. */
const site = () => ({
	name: 'Site', simulation: { start_time: 0, end_time: 1 }, index_lists: [], systems: ['A', 'B'],
	parameters: [{ name: 'Kd', value: 1 }, { name: 'q', system: 'A', value: 2 }, { name: 'Kd', system: 'B', value: 3 }, { name: 'start', value: 0 }],
	compartments: [{ name: 'Box', system: 'A' }, { name: 'Out' }],
	transfers: [{ name: 'Leak', system: 'A', from: 'A.Box', to: 'Out', rate: 'q * Kd' }],
	expressions: [{ name: 'E', system: 'A', equation: 'Kd * 2' }, { name: 'X', equation: 'Kd + A.q' }],
	functions: [{ name: 'f', system: 'A', parameters: ['p'], equation: 'p * Kd' }],
	events: [{ name: 'Empty', system: 'A', at: 'start', from: 'start', actions: [{ kind: 'move', from: 'A.Box', to: 'Out', fraction: 'q' }] }],
	layout: {},
});

/** Refused in these words, and nothing else about the model is another. */
function refused(p, edit, words) {
	const was = json(p);
	same(refusal(() => edit(p)), words, 'the refusal');
	same(json(p), was, 'a refused edit left something behind');
}

test('an edit that would have another block read is refused, with who reads what, and leaves nothing behind', () => {
	const taken = "'A.Leak' reads 'Kd' of the top level, and a block called that in 'A' would be read in its place. Choose another name.";
	refused(site(), (p) => ed.renameBlock(p, 'A.q', 'Kd'), taken);
	same(ed.validateName(site(), 'Kd', { system: 'A' }), taken, 'a typed name');
	// Offered by the tool it is numbered, for the same reason; and where nothing reads it, free.
	same([ed.uniqueName(site(), 'Kd', 'A'), ed.uniqueName(site(), 'zz', 'A')], ['Kd1', 'zz'], 'the names offered');
	same(ed.validateName(site(), 'q', { system: 'B' }), null, 'a name nothing in B reads');

	const other = "which from inside 'B' would have to be written 'Kd' -- and there that name means a different block. Rename or move one of the two first.";
	refused(site(), (p) => ed.moveBlock(p, 'X', 'B'), `'X' reads 'Kd', ${other}`);
	// A compartment takes what leaves it along, which reads as well.
	refused(site(), (p) => ed.moveBlocks(p, ['A.Box', 'A.q'], 'B'), `'A.Leak' reads 'Kd', ${other}`);

	// A function has names of its own, which come before every block's.
	const p = site();
	Object.assign(p.functions[0], { parameters: ['q'], equation: 'q * A.q' });
	refused(p, (m) => ed.moveBlock(m, 'A.q', ''), "'A.f' reads 'q', which from inside 'A' would have to be written 'q'"
		+ ' -- and there that name is a parameter of its own. Rename one of the two first.');

	// Both or neither: no empty sub-system where the blocks could not go in.
	const t = site();
	ed.addTransport(t, { name: 'T' });
	refused(t, (m) => ed.moveIntoNewSystem(m, ['X', 'T.Begin'], 'New'), "'Begin' is the transport begin of 'T' and stays in it.");
	delete t.systems;
	refused(t, (m) => ed.moveIntoNewSystem(m, ['X', 'T.Begin'], 'New'), "'Begin' is the transport begin of 'T' and stays in it.");
});

test('what is written follows a rename, a move and a sub-system taken away, in each place it is written', () => {
	const p = site();
	ed.renameBlock(p, 'A.Box', 'Bin');
	ed.renameBlock(p, 'start', 'begin');
	// An event acts on paths, and has a setting called `from`, which is an equation.
	const event = (from, more) => [{ name: 'Empty', ...more, at: 'begin', from: 'begin', actions: [{ kind: 'move', from, to: 'Out', fraction: 'q' }] }];
	same(p.events, event('A.Bin', { system: 'A' }), 'the event');
	same(p.transfers[0].from, 'A.Bin', 'the arrow');
	same([...ed.moveBlocks(p, ['A.Bin', 'A.q'], '')], [['A.Bin', 'Bin'], ['A.Leak', 'Leak'], ['A.q', 'q']], 'where they are now');
	same(p.events, event('Bin', { system: 'A' }), 'the event, the two gone from beside it');
	same(p.transfers, [{ name: 'Leak', from: 'Bin', to: 'Out', rate: 'q * Kd' }], 'the arrow with them');
	same(p.expressions[1].equation, 'Kd + q', 'what was written by its path');

	const q = site();
	ed.deleteSystem(q, 'A');
	same([q.expressions.map((b) => b.equation), q.functions[0].equation, q.transfers[0].from, q.events[0].actions[0].from, q.systems],
		[['Kd * 2', 'Kd + q'], 'p * Kd', 'Box', 'Box', ['B']], 'A taken away');
});

test('what comes out of a sub-system is numbered past what is read by its name there, and past a sub-system that comes out with it', () => {
	// A reads `Kd` of the top level: the one that comes out into it is another.
	const p = site();
	p.systems.push('A.B');
	p.parameters.push({ name: 'Kd', system: 'A.B', value: 4 });
	p.expressions.push({ name: 'Y', system: 'A.B', equation: 'Kd * A.q' });
	ed.deleteSystem(p, 'A.B');
	same([p.parameters.map(path), p.expressions.map((b) => b.equation), p.systems],
		[['Kd', 'A.q', 'B.Kd', 'start', 'A.Kd1'], ['Kd * 2', 'Kd + A.q', 'Kd1 * q'], ['A', 'B']], 'one inside another');

	// There is a C at the top level, so the one in A comes out as C1, which is what a block of A is called.
	const q = site();
	q.systems.push('A.C', 'C');
	q.parameters.push({ name: 'C1', system: 'A', value: 5 }, { name: 'k', system: 'A.C', value: 6 });
	q.expressions[0].equation = 'C1 * A.C.k';
	ed.deleteSystem(q, 'A');
	same([q.parameters.map(path), q.expressions.map((b) => b.equation), q.systems],
		[['Kd', 'q', 'B.Kd', 'start', 'C11', 'C1.k'], ['C11 * C1.k', 'Kd + q'], ['B', 'C', 'C1']], 'the two that would be C1');

	refused(site(), (m) => ed.moveBlocks(m, ['X'], 'Nowhere'), "No sub-system named 'Nowhere'");
});

test('a block picked from a list is written so that it is the one read, or refused', () => {
	const p = site();
	same([ed.meantBy(p, 'Kd', 'B'), ed.meantBy(p, 'Kd', 'A'), ed.meantBy(p, ' q ', 'A'), ed.meantBy(p, 'q'), ed.meantBy(p, 'nowhere', 'A')],
		['B.Kd', 'Kd', 'A.q', 'q', 'nowhere'], 'what each means');
	same([ed.referenceTo(p, 'Kd', 'A'), ed.referenceTo(p, 'A.q', 'B')], ['Kd', 'A.q'], 'as they are written');
	refused(p, (m) => ed.referenceTo(m, 'Kd', 'B'),
		"'Kd' of the top level cannot be read from inside 'B': there that name means 'B.Kd'. Rename or move one of the two first.");
	// Both blocks of a name are offered, by their paths; from inside B the one that can be read.
	const all = ['A.Box', 'Out', 'A.E', 'X', 'Kd', 'A.q', 'B.Kd', 'start'];
	same(ed.reducibleBlocks(p), all, 'what can be summed: what has a number of its own');
	same(ed.watchableBlocks(p), [...all, 'A.Empty'], 'what can be watched: an event too');
	same(ed.readFrom(p, all, 'B'), all.filter((n) => n !== 'Kd'), 'what can be read from inside B');
	same(ed.readFrom(p, all, 'A'), all, 'and from inside A');
});

test('a copy whose names mean something else where it lands says so, by the text that is left', () => {
	const other = () => ({
		name: 'Other', simulation: { start_time: 0, end_time: 1 }, index_lists: [], systems: ['S'],
		parameters: [{ name: 'Kd', system: 'S', value: 9 }], compartments: [{ name: 'Tank' }],
	});
	const taken = ed.copySelection(site(), ['X', 'A.Empty']);
	same(taken.reads, ['Kd', 'A.q', 'start'], 'what it read beside it');
	let p = other();
	same(ed.pasteBlocks(p, taken, { system: 'S' }).shadowed, [{ block: 'X', reference: 'Kd', where: 'S' }], 'what is told');
	same(p.expressions, [{ name: 'X', equation: 'Kd + A.q', system: 'S' }], 'left as it was written');
	// At the top level nothing is called that, and there is nothing to tell: the model says that it is not there.
	same(ed.pasteBlocks(other(), taken, { system: '' }).shadowed, [], 'at the top level');
	// One that does not say what it read, off an older clipboard, is read by the model it lands in.
	const { reads, ...older } = structuredClone(taken);
	p = other();
	same([ed.pasteBlocks(p, older, { system: 'S' }).shadowed, p.expressions[0].equation], [[], 'Kd + A.q'], 'one that does not say');

	// An event that acts on a block left behind, whose path a copy takes.
	const source = {
		...site(), compartments: [{ name: 'Out' }, { name: 'Out', system: 'A' }], transfers: [],
		events: [{ name: 'Empty', at: '1', actions: [{ kind: 'move', from: 'Out', to: null, fraction: '1' }] }],
	};
	p = other();
	same(ed.pasteBlocks(p, ed.copySelection(source, ['Empty', 'A.Out']), { system: '' }).shadowed,
		[{ block: 'Empty', reference: 'Out', where: 'the top level' }], 'an event that would come to act on the copy');
	same([p.events[0].actions[0].from, p.compartments.map((b) => b.name)], ['Out', ['Tank', 'Out']], 'as they stand');
});

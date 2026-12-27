/**
 * Blocks brought into a model from another model's file.
 *
 *   node test/run.js "^imports: "
 *
 * The two models are made by strangers. A list has another name in one of them,
 * or the same name over other indices; a block of one has the name of a
 * sub-system of the other; an index stands written as its name alone. Whatever
 * is ticked and however the lists are matched, the model that comes out builds,
 * or what is in the way is said before anything is done; and each number that
 * comes stands at the index it stood at. That is asked of files and answers made
 * by chance, from the same seeds every time, and of the bundled examples taken
 * whole. What the names in a copy mean, see ./names.js; whether the lock of an
 * approved block comes along, ./locks.js.
 */

import { readFileSync, readdirSync } from 'node:fs';
import * as ed from '../src/domain/edit.js';
import * as im from '../src/domain/import.js';
import * as qa from '../src/domain/qa.js';
import { Project } from '../src/domain/project.js';
import { buildSystem } from '../src/sim/builder.js';
import { outputsOf, run } from '../src/sim/runner.js';
import { openImportDialog } from '../src/ui/importblocks.js';
import { onPage } from './asking.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`imports: ${name}`, fn]);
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
/** So many of a list or more, in an order of their own. */
const some = (r, list, least = 1) => {
	const left = [...list];
	return Array.from({ length: least + Math.floor(r() * (list.length - least + 1)) }, () => left.splice(Math.floor(r() * left.length), 1)[0]);
};

/** A file as the page has it once it is opened, or read for the blocks in it. */
function opened(raw) {
	const m = ed.migrateKeys(structuredClone(raw));
	ed.materialiseShorthand(m);
	ed.syncDerivedUnits(m);
	qa.renewStamps(m);
	return m;
}

const built = (m) => { const p = new Project(structuredClone(m)); return [buildSystem(p, { jacobian: false }), p]; };
/** Why a model does not build, or null. */
const wrong = (m) => { try { built(m); return null; } catch (e) { return e.message; } };

/** An index of several lists, whichever of them it names first. */
const inOrder = (at) => Object.fromEntries(Object.entries(at).sort(([a], [b]) => (a < b ? -1 : 1)));

/**
 * Every number of a model as a run of it begins, and how fast each amount
 * changes, by its block and the index it has in each list. A run takes one of
 * the scenarios: that one is its index there.
 */
function numbers(m) {
	const [s, p] = built(m);
	const y = s.initialState();
	const rate = new Float64Array(y.length);
	s.dydt(p.simulation.start_time, y, rate);
	const from = { y, X: s.evaluateAlgebraic(p.simulation.start_time, y), P: s.parameterValues };
	const scenarios = ed.scenarioList(m)?.name;
	const out = new Map();
	for (const o of outputsOf(s, p)) {
		const at = Object.fromEntries((o.dims ?? []).map((d, i) => [d, o.index[i]]));
		const block = ed.findBlock(m, o.block)?.block;
		if (scenarios && block && ed.effectiveDims(m, block).includes(scenarios)) at[scenarios] = ed.activeScenario(m);
		if (from[o.source]) out.set(json([o.block, inOrder(at)]), [from[o.source][o.offset], o.source === 'y' ? rate[o.offset] : 0]);
	}
	return out;
}

const indices = (m, list) => (ed.findIndexList(m, list)?.indices ?? []).map((i) => i.name);
/** Whether an index of a list is in a run: switched on in it, and in the list that one is some of. */
const isOn = (m, list, index) => {
	const l = ed.findIndexList(m, list);
	return l.indices.find((i) => i.name === index).enabled !== false && (!l.sub_set_of || isOn(m, l.sub_set_of, index));
};

// --- files by chance -------------------------------------------------------------------

/** Few of them, so that two files meet. */
const ROCKS = ['granite', 'gneiss', 'schist', 'marble'];
const PLACES = ['north', 'south', 'east'];
const NUCLIDES = ['Cs-137', 'I-129', 'Ni-59'];
const WEATHER = ['warm', 'cold', 'dry'];
const SYSTEMS = ['Geo', 'Bio', 'Lake'];

/** An index in each of the ways a file has it, and at times switched off. */
const asWritten = (r, name, more = {}, on = 0.9) => (Object.keys(more).length || r() < 0.6
	? { name, ...more, ...(r() < 0.5 ? { enabled: r() < on } : {}) } : name);

/** The materials of a file: none, the radionuclides named alone, or both lists written out, by names of the file's own. */
function materials(r) {
	const nuclides = some(r, NUCLIDES);
	const way = r();
	if (way < 0.2) return { lists: [], both: [] };
	if (way < 0.45) return { nuclides, lists: [], both: ['Radionuclides', 'Contaminants'] };
	const [all, those] = pick(r, [['Contaminants', 'Radionuclides'], ['Substance', 'Nuclide']]);
	const named = () => nuclides.map((n) => asWritten(r, n, {}, 1));
	return {
		lists: [
			{ name: all, for_contaminants: true, indices: [...named(), ...(r() < 0.7 ? [asWritten(r, 'Cu', { unit: 'kg' })] : [])] },
			{ name: those, for_nuclides: true, sub_set_of: all, indices: named() },
		],
		both: [those, all],
	};
}

/** A file with a few lists, and a few blocks over them that read one another. */
function fileByChance(r) {
	const lists = [];
	const of = new Map();
	const list = (name, names, more = {}) => {
		lists.push({ name, ...more, indices: names.map((n) => asWritten(r, n)) });
		of.set(name, names);
		return name;
	};
	// A block is over one at most of each family.
	const families = [];
	const rocks = some(r, ROCKS);
	const [whole, part] = pick(r, [['Rock', 'Hard'], ['Rock', 'Solid'], ['Stone', 'Hard']]);
	const kin = [list(whole, rocks)];
	if (r() < 0.75) kin.push(list(part, some(r, rocks), { sub_set_of: whole }));
	// Several rocks to a layer, and at times a rock in none, or a layer of none.
	const layers = ['top', 'deep'];
	if (r() < 0.4) kin.push(list('Layer', layers, { mapping: { to: whole, pairs: some(r, rocks).map((to) => ({ from: pick(r, layers), to })) } }));
	families.push(kin);
	const places = pick(r, ['Site', 'Place']);
	if (r() < 0.6) families.push([list(places, some(r, PLACES))]);
	else if (r() < 0.5) lists.push({ name: places });
	// And the other of the two beside it: either can stand for either.
	if (r() < 0.3) families.push([list(places === 'Site' ? 'Place' : 'Site', some(r, PLACES))]);
	if (r() < 0.4) families.push([list(pick(r, ['Climate', 'Case']), some(r, WEATHER), { for_scenarios: true })]);
	const { nuclides, lists: theirs, both } = materials(r);
	for (const name of both) of.set(name, nuclides ?? theirs.find((l) => l.name === name).indices.map((i) => i.name ?? i));
	if (both.length) families.push(both);

	const systems = SYSTEMS.filter(() => r() < 0.4);
	const m = {
		name: 'By chance', simulation: { start_time: 0, end_time: 1 }, systems, ...(nuclides ? { nuclides } : {}),
		index_lists: some(r, [...lists, ...theirs], lists.length + theirs.length),
		parameters: [], expressions: [], compartments: [], transfers: [],
	};
	const taken = new Set(systems);
	const blocks = new Map();
	/** A block of one of these names, where there is none of that name yet. */
	const add = (kind, names, rest) => {
		const name = pick(r, names);
		const system = r() < 0.5 ? '' : pick(r, ['', ...systems]);
		const path = system ? `${system}.${name}` : name;
		if (taken.has(path)) return;
		taken.add(path);
		const more = rest(system);
		if (!more) return;
		const b = { name, ...(system ? { system } : {}), ...more };
		blocks.set(path, b);
		m[kind].push(b);
	};
	const number = () => Math.round(1 + r() * 999) / 8;
	const dims = () => some(r, families, 0).slice(0, 2).map((f) => pick(r, f));
	/** A number for the whole of a block, and others at a few of its indices. */
	const valued = (over, key, as) => {
		const at = new Map(Array.from({ length: over.length ? Math.floor(r() * 4) : 0 }, () => {
			const index = Object.fromEntries(over.map((d) => [d, pick(r, of.get(d))]));
			return [json(index), { index, [key]: as(number()) }];
		}));
		return { [key]: as(number()), index_lists: over, entries: [...at.values()] };
	};
	for (let k = 0; k < 5; k++) add('parameters', ['Kd', 'Por', 'Vol', 'Lake'], () => valued(dims(), 'value', Number));
	const held = dims();
	for (let k = 0; k < 3; k++) add('compartments', ['Tank', 'Lake', 'Soil', 'Geo'], () => valued([...held], 'initial', String));
	/** A block as an equation of a sub-system names it, at times at one index of a list, and the lists it leaves open. */
	const read = (path, system) => {
		const b = blocks.get(path);
		if (!b.system && system && taken.has(`${system}.${b.name}`)) return null;
		const name = b.system === system ? b.name : path;
		// Of the scenarios a run takes one: no equation names it.
		const list = r() < 0.4 ? pick(r, b.index_lists.filter((d) => !WEATHER.includes(of.get(d)[0]))) : null;
		return { text: list ? `${name}[${pick(r, of.get(list))}]` : name, open: b.index_lists.filter((d) => d !== list) };
	};
	const apart = (a, b) => a !== b && families.some((f) => f.includes(a) && f.includes(b));
	for (let k = 0; k < 4; k++) {
		add('expressions', ['C', 'D', 'Vol', 'Rate'], (system) => {
			const over = [];
			const terms = [];
			for (const { text, open } of some(r, [...blocks.keys()]).slice(0, 3).map((q) => read(q, system)).filter(Boolean)) {
				if (open.some((d) => over.some((o) => apart(o, d)))) continue;
				terms.push(text);
				over.push(...open.filter((d) => !over.includes(d)));
			}
			return terms.length ? { equation: terms.join(' * ') + (r() < 0.5 ? ' + 1' : ''), index_lists: over } : null;
		});
	}
	const tanks = [...blocks].filter(([, b]) => b.initial !== undefined);
	for (const [from, { system = '' }] of tanks) {
		for (const [to] of tanks) {
			const rate = read(pick(r, [...blocks.keys()]), system);
			if (from === to || r() < 0.3 || !rate?.open.every((d) => held.includes(d))) continue;
			m.transfers.push({ name: `F${m.transfers.length}`, ...(system ? { system } : {}), from, to, rate: rate.text });
		}
	}
	return m;
}

/** One that builds, opened. */
function modelByChance(r) {
	for (let tries = 0; tries < 200; tries++) {
		const m = fileByChance(r);
		if (!m.parameters.length) continue;
		let o = null;
		try { o = opened(m); } catch { continue; }
		if (r() < 0.7 && ed.scenarioList(o)) o.scenario = pick(r, ed.scenarioNames(o));
		if (!wrong(o)) return o;
	}
	throw new Error('no model by chance builds');
}

/** What a list is a list of: one can stand for another of these. */
const kindOf = (l) => (l.for_contaminants ? 'materials' : l.for_nuclides ? 'nuclides' : l.for_scenarios ? 'scenarios'
	: `${l.sub_set_of ? 'some ' : ''}${{ Rock: 'rocks', Stone: 'rocks', Hard: 'rocks', Solid: 'rocks', Layer: 'layers' }[l.name] ?? 'places'}`);

/** Answers by chance to what a survey asks: each list as it is proposed, added, left out, or in the place of one of its kind here. */
function answers(r, here, there, survey) {
	const out = im.defaultChoices(survey);
	const plain = r() < 0.4;
	const used = new Set();
	for (const row of plain ? [] : survey.lists) {
		const ways = [out[row.name]];
		if (row.status === 'missing' && !(row.incoming.for_scenarios && ed.scenarioList(here))) ways.push({ mode: 'add', into: null, widen: false });
		if (row.status === 'missing') ways.push({ mode: 'drop', into: null, widen: false });
		for (const c of row.candidates) {
			if (kindOf(ed.findIndexList(here, c.name)) !== kindOf(row.incoming)) continue;
			ways.push(...[false, true, true].map((widen) => ({ mode: 'use', into: c.name, widen })));
		}
		out[row.name] = pick(r, ways.filter((w) => !used.has(w.into))) ?? { mode: 'drop', into: null, widen: false };
		if (out[row.name].into) used.add(out[row.name].into);
	}
	return out;
}

/** The imports by chance: what was chosen of which file, what was said of it, and what came of it. Made once. */
let made = null;
function importsByChance() {
	if (made) return made;
	const r = chance(20261227);
	const pool = Array.from({ length: 60 }, () => modelByChance(r));
	const all = [];
	while (all.length < 700) {
		const there = pick(r, pool);
		const was = r() < 0.15 ? opened({ name: 'New' }) : pick(r, pool.filter((m) => m !== there));
		const here = structuredClone(was);
		const names = some(r, [...ed.blockNames(there), ...ed.systems(there)]).slice(0, 1 + Math.floor(r() * 4));
		const file = json(there);
		// Where they were, the top level, or a sub-system there is.
		const into = r() < 0.5 ? null : pick(r, ['', ...ed.systems(here)]);
		const survey = im.surveyImport(here, there, names, { into });
		assert(survey.payload, `${names}: ${survey.problem}`);
		const asked = json(here) !== json(was);
		const choices = answers(r, here, there, survey);
		const costs = new Map(survey.lists.map((l) => [l.name, im.costOf(l, choices[l.name], survey, choices)]));
		const what = `${all.length}: ${names} into ${into ?? 'their own'}, ${json(choices)}`;
		let report;
		try { report = im.applyImport(here, there, survey, choices, { into }); } catch (e) { throw new Error(`${what}: ${e.message}`); }
		ed.syncDerivedUnits(here);
		// What it gives as it begins, or why it does not build.
		const one = { what, there, was, here, into, survey, choices, costs, report, touched: asked || json(there) !== file, now: null, why: null };
		try { one.now = numbers(here); } catch (e) { one.why = e.message; }
		all.push(one);
	}
	made = all;
	return made;
}

/** The list one of the file's is here, or null where the blocks come without it. */
const listNow = ({ here, choices, report }, name) => (choices[name].mode === 'use' ? choices[name].into
	: choices[name].mode === 'drop' || report.dimensionsDropped.includes(name) ? null : ed.findIndexList(here, name).name);

/** Where what stood at an index of the file's lists is here, or null: one of those lists is not here, or has not that index. */
function spotNow(done, at) {
	const out = {};
	for (const [list, index] of Object.entries(at)) {
		const now = listNow(done, list);
		if (now == null || !indices(done.here, now).includes(index)) return null;
		out[now] = index;
	}
	return inOrder(out);
}

test('whatever is ticked and however the lists are matched, the model that comes out builds, or what is in the way is named beforehand', () => {
	const seen = { whole: 0, some: 0 };
	for (const { what, survey, costs, report, touched, why } of importsByChance()) {
		assert(!touched, `${what}: the file, or this model before anything is brought in, is written in`);
		same([survey.problem, survey.stranded], [null, []], `${what}: what cannot come`);
		same(report.renamed, survey.clashes, `${what}: names that are taken here`);
		// A name that cannot be spelled where it lands is told of: ./names.js.
		if (report.shadowed.length) continue;
		// What this model has not of a list, or has switched off, and an equation that comes names; or the list, where
		// another that the block is over has an index of that name.
		const missing = [...costs].flatMap(([list, c]) => [...c.missing, ...(c.off ?? []).flat(2)].flatMap((i) => [i, `'${c.name ?? list}'`]));
		seen[missing.length ? 'some' : 'whole'] += 1;
		assert(!why || missing.some((i) => why.includes(i)), `${what}: ${why} Said to be missing: ${missing}`);
	}
	assert(seen.whole > 350 && seen.some > 200, json(seen));
});

test('a value per index comes to its index, and the values that have none here are counted beforehand', () => {
	let values = 0;
	for (const done of importsByChance()) {
		const { what, here, survey, costs, report } = done;
		const lost = new Map([...costs.keys()].map((l) => [l, 0]));
		let gone = 0;
		survey.payload.blocks.forEach(({ name, block, collection }, i) => {
			const now = here[collection].find((b) => ed.qualifiedName(b) === report.added[i]);
			const kept = [];
			for (const { index, ...value } of block.entries ?? []) {
				values += 1;
				for (const [list, at] of Object.entries(index)) if (!spotNow(done, { [list]: at })) lost.set(list, lost.get(list) + 1);
				const spot = spotNow(done, index);
				if (spot) kept.push({ index: spot, ...value });
				else gone += 1;
			}
			same((now.entries ?? []).map((v) => ({ ...v, index: inOrder(v.index) })), kept, `${what}: the values of ${name}`);
			same([now.value, now.initial], [block.value, block.initial], `${what}: ${name}, where it has none of its own`);
			if (block.index_lists) same(now.index_lists ?? [], block.index_lists.map((l) => listNow(done, l)).filter(Boolean), `${what}: the lists of ${name}`);
		});
		same(report.lostEntries, gone, `${what}: values that are not here`);
		for (const [list, n] of lost) same(costs.get(list).lost, n, `${what}: said to go with ${list}`);
	}
	assert(values > 1000, `only ${values} values`);
});

test('a block that comes with all it needs gives the numbers it gave, and those that were here give theirs', () => {
	const kept = new Map();
	const asItWas = (m) => { if (!kept.has(m)) kept.set(m, numbers(m)); return kept.get(m); };
	let [ours, theirs] = [0, 0];
	for (const done of importsByChance()) {
		const { what, there, was, here, survey, choices, costs, report, now } = done;
		if (report.shadowed.length || !now) continue;
		for (const [key, value] of asItWas(was)) { ours += 1; same(now.get(key), value, `${what}: ${key} of this model`); }
		const added = new Map(survey.payload.blocks.map((b, i) => [b.name, report.added[i]]));
		if (!Object.values(choices).some((c) => c.widen)) {
			same([...now.keys()].filter((key) => !report.added.includes(JSON.parse(key)[0])).length, asItWas(was).size, `${what}: how many this model has`);
		}
		// Of blocks that come without some of what they read, the parameters.
		const whole = [...costs.values()].every((c) => !c.missing.length && !c.off?.length && !c.also?.length)
			&& !survey.lists.some((l) => l.incoming.for_scenarios && ed.activeScenario(there) !== ed.activeScenario(here));
		for (const [key, [value]] of asItWas(there)) {
			const [name, at] = JSON.parse(key);
			const spot = added.has(name) && (whole || there.parameters.some((b) => ed.qualifiedName(b) === name)) ? spotNow(done, at) : null;
			const scenarios = ed.scenarioList(here)?.name;
			if (!spot || (scenarios in spot && spot[scenarios] !== ed.activeScenario(here)) || Object.entries(spot).some(([l, i]) => !isOn(here, l, i))) continue;
			theirs += 1;
			same(now.get(json([added.get(name), spot]))?.[0], value, `${what}: ${key} of the file`);
		}
	}
	assert(ours > 8000 && theirs > 2000, `only ${ours} and ${theirs} numbers`);
});

test('a list comes as it is in the file, a sub-set of it with the indices its list has here, and one that no block here is over is given all of it', () => {
	const seen = { 'a list added': 0, 'a grouping': 0, 'in no group': 0, 'a sub-set cut': 0, 'a list filled': 0, 'the scenarios': 0, 'a unit': 0, 'left as it is': 0 };
	const count = (m, role) => m.index_lists.filter((l) => l[role]).length;
	for (const done of importsByChance()) {
		const { what, there, was, here, survey, choices, costs } = done;
		same([count(here, 'for_contaminants'), count(here, 'for_nuclides')], [1, 1], `${what}: lists of the materials and the radionuclides`);
		assert(count(here, 'for_scenarios') <= 1, `${what}: two lists of scenarios`);
		const over = ed.allBlocks(was).flatMap((b) => ed.effectiveDims(was, b));
		const inUse = (list) => ed.sharingIndices(was, ed.findIndexList(was, list)).some((l) => over.includes(l.name));
		const proposed = im.defaultChoices(survey);
		for (const row of survey.lists) {
			const theirs = ed.findIndexList(there, row.name);
			if (proposed[row.name].into) same(proposed[row.name].widen, !inUse(proposed[row.name].into), `${what}: ${row.name}, as it is proposed`);
			const its = ed.findIndexList(here, listNow(done, row.name) ?? '');
			if (!its) continue;
			const parent = theirs.sub_set_of ?? theirs.mapping?.to;
			const above = parent && listNow(done, parent);
			const names = its.indices.map((i) => i.name);
			for (const i of theirs.indices) {
				const as = its.indices.find((x) => x.name === i.name);
				if (!as || ed.findIndexList(was, its.name)?.indices.some((x) => x.name === i.name)) continue;
				same([as.enabled, as.unit], [i.enabled, i.unit], `${what}: ${i.name} in ${its.name}`);
				if (i.unit) seen['a unit'] += 1;
			}
			if (choices[row.name].mode === 'add') {
				seen['a list added'] += 1;
				// What each stands for in the list above: itself, or those in the group -- of which one here is enough, and there may be none.
				const there_ = (i) => !above || indices(here, above).includes(i);
				const pairs = theirs.mapping ? theirs.mapping.pairs : theirs.indices.map((i) => ({ from: i.name, to: i.name }));
				const come = theirs.indices.map((i) => i.name).filter((i) => !pairs.some((p) => p.from === i) || pairs.some((p) => p.from === i && there_(p.to)));
				same([names, its.sub_set_of, its.mapping?.to], [come, theirs.sub_set_of && above, theirs.mapping && above], `${what}: ${row.name}`);
				if (theirs.mapping && above) {
					same(its.mapping.pairs, pairs.filter((p) => there_(p.to)), `${what}: what ${row.name} groups`);
					const left = indices(here, above).filter((i) => !indices(there, parent).includes(i));
					same(costs.get(row.name).ungrouped, left, `${what}: said to be in no group of ${row.name}`);
					seen['a grouping'] += 1;
					if (left.length) seen['in no group'] += 1;
				}
				same(costs.get(row.name).missing, theirs.indices.map((i) => i.name).filter((i) => !come.includes(i)), `${what}: said to be left out of ${row.name}`);
				if (come.length < theirs.indices.length) {
					seen['a sub-set cut'] += 1;
					assert(!choices[parent].widen, `${what}: ${row.name} is cut, though ${parent} is given what it needs`);
				}
				if (theirs.for_scenarios && !ed.scenarioList(was)) {
					seen['the scenarios'] += 1;
					same([its.for_scenarios, ed.activeScenario(here)], [true, ed.activeScenario(there)], `${what}: the scenarios`);
				}
			} else if (choices[row.name].widen) {
				const wanted = inUse(its.name) ? row.asked : theirs.indices.map((i) => i.name);
				same(wanted.filter((i) => !names.includes(i)), [], `${what}: not in ${its.name}`);
				if (!over.includes(its.name)) seen['a list filled'] += 1;
			} else if (!its.for_contaminants) {
				seen['left as it is'] += 1;
				// But for what goes to a list that is some of it, which is said where that is.
				const old = ed.findIndexList(was, its.name);
				const along = survey.lists.flatMap((l) => (costs.get(l.name).above?.includes(its.name) ? costs.get(l.name).adding : []));
				const kept = its.indices.filter((i) => !along.includes(i.name) || old.indices.some((x) => x.name === i.name));
				same({ ...its, indices: kept }, old, `${what}: ${its.name}, used as it stands`);
			}
		}
	}
	for (const [what, n] of Object.entries(seen)) assert(n > 3, `${what}: only ${n}`);
});

test('the row of a list offers what a sub-set of it needs, and a second list of scenarios is a list like any other', () => {
	const file = opened({
		index_lists: [
			{ name: 'Object', indices: ['lake', 'mire', 'sea'] }, { name: 'Wet', comment: 'Under water', sub_set_of: 'Object', indices: ['lake', 'sea'] },
			{ name: 'Peat', sub_set_of: 'Object', indices: ['mire'] }, { name: 'Climate', for_scenarios: true, indices: ['warm', 'cold'] },
		],
		parameters: [
			{ name: 'depth', value: 1, index_lists: ['Wet'], entries: [{ index: { Wet: 'lake' }, value: 9 }] },
			{ name: 'growth', value: 2, index_lists: ['Peat'], entries: [{ index: { Peat: 'mire' }, value: 7 }] },
			{ name: 'rain', value: 0.5, index_lists: ['Climate'], entries: [{ index: { Climate: 'cold' }, value: 0.3 }] },
		],
	});
	const model = () => opened({
		index_lists: [{ name: 'Object', indices: ['field', 'sea'] }, { name: 'Case', for_scenarios: true, indices: ['now', 'cold'] }],
		parameters: [{ name: 'area', value: 2, index_lists: ['Object'] }],
	});
	/** What is said of each list -- the indices missing, the values that go with them, the indices it is given -- and what comes of it. */
	const brought = (name, given) => {
		const here = model();
		const survey = im.surveyImport(here, file, [name]);
		const choices = { ...im.defaultChoices(survey), ...given };
		const said = survey.lists.map((l) => im.costOf(l, choices[l.name], survey, choices)).map((c) => [c.missing, c.lost, c.adding ?? []]);
		const { narrowed, dimensionsDropped: gone } = im.applyImport(here, file, survey, choices);
		same(wrong(here), null, name);
		const { index_lists: over, entries = [] } = ed.findBlock(here, name).block;
		return { said, over, values: entries.map((e) => [Object.values(e.index).join(), e.value]), here, narrowed, gone };
	};
	const plain = brought('depth', {});
	same([plain.said, indices(plain.here, 'Object'), indices(plain.here, 'Wet'), plain.values],
		[[[['lake'], 0, []], [['lake'], 1, []]], ['field', 'sea'], ['sea'], []], 'the list as it stands');
	same([plain.narrowed, plain.gone, ed.findIndexList(plain.here, 'Wet').comment], [[{ list: 'Wet', kept: 1, was: 2 }], [], 'Under water'], 'what is said of the sub-set');
	const none = brought('growth', {});
	same([none.said, none.narrowed, none.gone, ed.findIndexList(none.here, 'Peat'), none.over, none.values],
		[[[['mire'], 0, []], [['mire'], 1, []]], [], ['Peat'], null, [], []], 'a sub-set with nothing left is no list');
	const ticked = brought('depth', { Object: { mode: 'use', into: 'Object', widen: true } });
	same([ticked.said, indices(ticked.here, 'Object'), indices(ticked.here, 'Wet'), ticked.values],
		[[[[], 0, ['lake']], [[], 0, []]], ['field', 'sea', 'lake'], ['lake', 'sea'], [['lake', 9]]], 'the list with what is offered');
	const second = brought('rain', { Climate: { mode: 'add', into: null, widen: false } });
	same([second.here.index_lists.filter((l) => l.for_scenarios).map((l) => l.name), ed.activeScenario(second.here)], [['Case'], 'now'], 'the scenarios');
	same([indices(second.here, 'Climate'), second.over, second.values], [['warm', 'cold'], ['Climate'], [['cold', 0.3]]], 'the list beside them');
});

test('a grouping here is given the groups it lacks, with what they hold, and the list that it groups is given none of them', () => {
	const rocks = ['granite', 'gneiss', 'marble'];
	const model = (groups, pairs, more) => opened({
		index_lists: [{ name: 'Rock', indices: rocks }, { name: 'Layer', indices: groups, mapping: { to: 'Rock', pairs: pairs.map(([from, to]) => ({ from, to })) } }],
		parameters: [{ index_lists: ['Layer'], ...more }],
	});
	const file = model(['top', 'deep'], [['top', 'granite'], ['deep', 'gneiss'], ['deep', 'marble']],
		{ name: 'age', value: 1, entries: [{ index: { Layer: 'deep' }, value: 5 }] });
	// What is in a group here stays in it.
	const here = model(['top'], [['top', 'granite'], ['top', 'marble']], { name: 'q', value: 2 });
	const survey = im.surveyImport(here, file, ['age']);
	const { indicesAdded } = im.applyImport(here, file, survey, { ...im.defaultChoices(survey), Layer: { mode: 'use', into: 'Layer', widen: true } });
	same([indicesAdded, indices(here, 'Rock'), indices(here, 'Layer')], [[{ list: 'Layer', indices: ['deep'] }], rocks, ['top', 'deep']], 'what is given');
	same(ed.findIndexList(here, 'Layer').mapping.pairs, [['top', 'granite'], ['top', 'marble'], ['deep', 'gneiss']].map(([from, to]) => ({ from, to })), 'what is in each');
	same([wrong(here), ed.findBlock(here, 'age').block.entries], [null, [{ index: { Layer: 'deep' }, value: 5 }]], 'the value of a group');
});

test('lists of the blocks of a file name them as they are called here', () => {
	const file = opened({
		compartments: [{ name: 'Lake', index_lists: [] }, { name: 'Sea', index_lists: [] }],
		index_lists: [{ name: 'Parts', sub_set_of: 'Compartments', indices: ['Lake', 'Sea'] },
			{ name: 'Media', indices: ['fresh', 'salt'], mapping: { to: 'Compartments', pairs: [{ from: 'fresh', to: 'Lake' }, { from: 'salt', to: 'Sea' }] } }],
		parameters: [
			{ name: 'area', value: 1, index_lists: ['Parts'], entries: [{ index: { Parts: 'Lake' }, value: 5 }, { index: { Parts: 'Sea' }, value: 6 }] },
			{ name: 'Kd', value: 1, index_lists: ['Media'], entries: [{ index: { Media: 'fresh' }, value: 7 }] },
		],
	});
	const here = opened({ parameters: [{ name: 'Lake', value: 3, index_lists: [] }] });
	const survey = im.surveyImport(here, file, ['area', 'Kd', 'Lake', 'Sea']);
	const { renamed, lostEntries } = im.applyImport(here, file, survey, im.defaultChoices(survey));
	same([renamed, lostEntries, wrong(here)], [[['Lake', 'Lake1']], 0, null], 'the name that is taken');
	same([indices(here, 'Parts'), ed.findBlock(here, 'area').block.entries.map((e) => [e.index.Parts, e.value])],
		[['Lake1', 'Sea'], [['Lake1', 5], ['Sea', 6]]], 'some of the blocks');
	same([ed.findIndexList(here, 'Media').mapping.pairs, ed.findBlock(here, 'Kd').block.entries.map((e) => [e.index.Media, e.value])],
		[[{ from: 'fresh', to: 'Lake1' }, { from: 'salt', to: 'Sea' }], [['fresh', 7]]], 'groups of them');
});

test('radionuclides are offered unticked where a block here is over their elements, and one that this model has a half-life for keeps it', () => {
	const file = opened({
		nuclides: ['I-129', 'Zz-1'], half_lives: { 'Zz-1': 1234 },
		parameters: [{ name: 'Kd', value: 1, index_lists: ['Radionuclides'], entries: [{ index: { Radionuclides: 'Zz-1' }, value: 4 }] }],
	});
	const words = 'Add 1 index to Radionuclides';
	const model = (more) => opened({ nuclides: ['I-129'], half_lives: { 'Zz-1': 5 }, ...more });
	// Each element is an index of what is over them: another material is another value there.
	inWindow(model({ parameters: [{ name: 'D', value: 1, index_lists: ['Elements'] }] }), file, (w) => same(w.ticked(words), false, 'over the elements'));
	inWindow(model({}), file, (w) => {
		same([w.ticked(words), w.said('imp-warn')], [true, ['1 half-life differs between the two models — Zz-1 1234 vs 5. This model keeps its own.']], 'over nothing');
		w.take();
		same([indices(w.here, 'Radionuclides'), ed.halfLifeOf(w.here, 'Zz-1')], [['I-129', 'Zz-1'], 5], 'what came');
	});
	// Of two that differ, both are said.
	const two = { nuclides: ['Cs-137', 'I-129'], half_lives: { 'Cs-137': 30, 'I-129': 2 } };
	inWindow(opened({ half_lives: { 'Cs-137': 31, 'I-129': 3 } }), opened({ ...two, parameters: [{ name: 'Kd', value: 1, index_lists: ['Radionuclides'] }] }), (w) => {
		same(w.said('imp-warn'), ['2 half-lives differ between the two models — Cs-137 30 vs 31, I-129 2 vs 3. This model keeps its own.'], 'two of them');
	});
});

test('a whole file brought into a new model gives there the numbers it gives: each of the bundled examples', () => {
	const folder = new URL('../examples/', import.meta.url);
	const files = readdirSync(folder).filter((f) => f.endsWith('.json'));
	assert(files.length > 20, `only ${files.length} files`);
	for (const f of files) {
		const there = opened(JSON.parse(readFileSync(new URL(f, folder), 'utf8')));
		const here = opened({ name: 'New', simulation: there.simulation });
		const survey = im.surveyImport(here, there, [...ed.systems(there), ...ed.blockNames(there)]);
		im.applyImport(here, there, survey, im.defaultChoices(survey));
		ed.syncDerivedUnits(here);
		const [is, was] = [numbers(here), numbers(there)];
		same([...was].filter(([key, n]) => json(is.get(key)) !== json(n)).map(([key]) => key), [], `${f}: other numbers`);
		same(is.size, was.size, `${f}: how many`);
	}
});

// --- what comes along with a block -----------------------------------------------------

test('an approval and its lock come with a block, also out of a file whose stamps have the older form', () => {
	const file = opened({
		index_lists: [{ name: 'Site', indices: ['north', 'south'] }],
		parameters: [
			{ name: 'Kd', value: 1, pdf: { kind: 'norm', params: { mean: 1, sd: 0.1 } }, index_lists: ['Site'], entries: [{ index: { Site: 'south' }, value: 2 }] },
			{ name: 'q', value: 3 }, { name: 'late', value: 4 },
		],
	});
	// The older form has the keys that the block itself has, at every depth.
	const older = ({ qa: _qa, ...b }) => JSON.stringify(b, Object.keys(b).sort());
	for (const b of file.parameters) {
		qa.record(b, { status: 'approved', reviewer: 'A reader', at: '2026-04-02' });
		qa.setLocked(b, true);
		b.qa.stamp = older(b);
	}
	file.parameters[2].value = 5;
	const here = opened({ name: 'Here', parameters: [{ name: 'q', value: 7 }] });
	const source = opened(file);
	const survey = im.surveyImport(here, source, ['Kd', 'q', 'late']);
	const { added } = im.applyImport(here, source, survey, im.defaultChoices(survey));
	const states = qa.statuses(here);
	// One that has a name of its own here, or was changed since, is to be read again.
	same(added.map((name) => [name, states.get(name).state, !!ed.findBlock(here, name).block.qa.locked]),
		[['Kd', 'approved', true], ['q1', 'stale', false], ['late', 'stale', false]]);
	// The page reads a file for its blocks, and one to compare with, as it reads one that is opened.
	const page = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
	for (const [name, read] of [['importFromFile', 'source'], ['compareWithFile', 'other']]) {
		const body = page.slice(page.indexOf(`function ${name}(`)).split('\n}\n')[0];
		assert(body.includes(`ed.materialiseShorthand(${read})`) && body.includes(`qa.renewStamps(${read})`), `${name} takes the stamps as they are`);
	}
});

test('a copy of an event acts on the copies that come with it, and on the blocks themselves where those do not come', () => {
	const near = () => opened({
		simulation: { start_time: 0, end_time: 10, output_points: 3, spacing: 'linear' }, systems: ['Near'],
		compartments: [{ name: 'Buffer', system: 'Near', initial: '100' }, { name: 'Well', system: 'Near', initial: '0' }],
		events: [{ name: 'Quake', system: 'Near', at: '5', actions: [{ kind: 'move', from: 'Near.Buffer', to: 'Near.Well', fraction: '0.5' }] }],
	});
	/** What each compartment holds at the end. */
	const ends = (m) => {
		const r = run(new Project(structuredClone(m)));
		const held = outputsOf(r.system, r.project).filter((o) => o.kind === 'compartment');
		return Object.fromEntries(r.seriesMany(held).map((column, i) => [held[i].label, Math.round(column.at(-1))]));
	};
	const all = ['Near.Buffer', 'Near.Well', 'Near.Quake'];
	const after = (what) => { const m = near(); what(m); return ends(m); };
	const twice = { 'Near.Buffer': 50, 'Near.Well': 50, 'Near1.Buffer': 50, 'Near1.Well': 50 };
	same(after((m) => ed.cloneSystem(m, 'Near')), twice, 'the sub-system beside itself');
	same(after((m) => ed.pasteBlocks(m, ed.copySelection(m, all), { system: '' })),
		{ 'Near.Buffer': 50, 'Near.Well': 50, Buffer: 50, Well: 50 }, 'the three at the top level');
	same(after((m) => ed.cloneBlocks(m, ['Near.Quake'])), { 'Near.Buffer': 25, 'Near.Well': 75 }, 'the event alone');
	const brought = (here, names, into) => {
		const survey = im.surveyImport(here, near(), names);
		im.applyImport(here, near(), survey, im.defaultChoices(survey), { into });
		return ends(here);
	};
	same(brought(near(), ['Near'], null), twice, 'the sub-system out of a file');
	const other = opened({ simulation: near().simulation, compartments: [{ name: 'Well', initial: '7' }] });
	same(brought(other, ['Near.Quake'], ''), { Well: 7, Buffer: 50, Well1: 50 }, 'the event out of a file, which brings the two');
});

test('an import that cannot be made is not made in part', () => {
	const file = opened({
		index_lists: [{ name: 'Rock', indices: ['granite'] }, { name: 'Site', indices: ['north'] }],
		nuclides: ['I-129'], parameters: [{ name: 'Kd', value: 1, index_lists: ['Rock', 'Site'] }],
	});
	for (const [given, into, why] of [
		[{ Site: { mode: 'use', into: 'Rock', widen: true }, Rock: { mode: 'use', into: 'Rock', widen: true } }, null,
			"'Rock' and 'Site' would both become 'Rock'. One index list can only stand for one."],
		[{ Site: { mode: 'use', into: 'Place', widen: true } }, null, "No index list named 'Place'"],
		[{ Rock: { mode: 'add', into: null, widen: false } }, null, "An index list named 'Rock' is already in this model."],
		[{}, 'Nowhere', "No sub-system named 'Nowhere'"],
	]) {
		const here = opened({ name: 'Here', index_lists: [{ name: 'Rock', indices: ['gneiss'] }] });
		const survey = im.surveyImport(here, file, ['Kd']);
		const was = json(here);
		let said = null;
		try { im.applyImport(here, file, survey, { ...im.defaultChoices(survey), ...given }, { into }); } catch (e) { said = e.message; }
		same([said, json(here) === was], [why, true]);
	}
});

// --- the window -------------------------------------------------------------------------

/** The window over a model and a file, as it is read and pressed, with the clock of its checks: `wait()` runs the one that is due. */
function inWindow(here, file, run) {
	const due = [];
	let clock = 0;
	const of = { here, step: 100, report: null };
	const more = {
		setTimeout: (fn) => { due.push(fn); return fn; }, clearTimeout: (fn) => { if (due.includes(fn)) due.splice(due.indexOf(fn), 1); },
		// A check takes as long as the window sees it take.
		Date: { now: () => { clock += of.step; return clock; } },
	};
	onPage((windows) => {
		openImportDialog({ target: () => of.here, source: file, fileName: 'file.json', onImport: (done) => { of.report = done; } });
		const [w] = windows;
		const part = (name, words) => {
			const it = w.all(name).find((n) => n.textContent.includes(words));
			assert(it, `no "${words}" among ${json(w.all(name).map((n) => n.textContent))}`);
			return it;
		};
		const row = (list) => w.all('imp-list').find((n) => n.all('imp-list-name')[0].textContent === list);
		Object.assign(of, {
			said: (name) => w.all(name).map((n) => n.textContent),
			/** What it says of a list, a line to each thing. */
			of: (list) => row(list).kids.slice(1).map((n) => n.textContent),
			tick: (words, on) => { const [box] = part('imp-toggle', words).kids; box.checked = on; box.fire('change'); },
			ticked: (words) => part('imp-toggle', words).kids[0].checked,
			row: (name) => w.all('imp-row').find((n) => n.all('imp-name')[0].textContent === name).fire('click'),
			choose: (select, value) => { select.value = value; select.fire('change'); },
			choice: (list) => row(list).all('imp-choice')[0],
			where: () => w.all('imp-where')[0],
			press: (words) => part('ghost', words).fire('click'),
			take: () => w.all('primary')[0].fire('click'),
			after: () => part('imp-group', 'Afterwards').kids.slice(1).map((n) => n.textContent),
			wait: () => { const [fn] = due.splice(0); fn?.(); return !!fn; },
			shut: () => { if (w.open) w.close(); },
		});
		try { run(of); } finally { of.shut(); }
	}, { more });
}

test('the window says of each list what it is given, what it lacks, what is switched off, and what will be read another way', () => {
	const rocks = (names, more = []) => [{ name: 'Rock', indices: names }, ...more];
	// A sub-set here is given an index together with the list it is some of.
	inWindow(
		opened({ index_lists: rocks(['granite'], [{ name: 'Hard', sub_set_of: 'Rock', indices: ['granite'] }]), parameters: [{ name: 'q', value: 2, index_lists: ['Hard'] }] }),
		opened({
			index_lists: rocks(['granite', 'gneiss'], [{ name: 'Hard', sub_set_of: 'Rock', indices: ['gneiss'] }]),
			parameters: [{ name: 'Kd', value: 1, index_lists: ['Hard'], entries: [{ index: { Hard: 'gneiss' }, value: 9 }] }],
		}),
		(w) => {
			same(w.of('Hard'), ['Add 1 index to Hard and Rock', 'gneiss — not in Hard, so 1 value will be dropped.'], 'as it is proposed');
			w.tick('Hard and Rock', true);
			same(w.of('Hard'), ['Add 1 index to Hard and Rock', 'gneiss — added.'], 'ticked');
			w.take();
			same([indices(w.here, 'Rock'), indices(w.here, 'Hard'), w.report.lostEntries], [['granite', 'gneiss'], ['granite', 'gneiss'], 0], 'what came');
		},
	);
	// One that is some of the model's own blocks cannot be given any.
	const parts = (names) => [{ name: 'Parts', sub_set_of: 'Compartments', indices: names }];
	inWindow(
		opened({ compartments: [{ name: 'Soil', index_lists: [] }], index_lists: parts(['Soil']), parameters: [{ name: 'q', value: 1, index_lists: ['Parts'] }] }),
		opened({
			compartments: [{ name: 'Lake', index_lists: [] }], index_lists: parts(['Lake']),
			parameters: [{ name: 'area', value: 1, index_lists: ['Parts'], entries: [{ index: { Parts: 'Lake' }, value: 5 }] }],
		}),
		(w) => {
			w.row('Lake');
			same(w.of('Parts'), ['Lake — not in Compartments, which Parts is a sub-set of, so 1 value will be dropped.'], 'some of the blocks');
		},
	);
	// Switched off in a list here, or in the one that a list which is added is some of; and in no group of one that is.
	const reads = opened({
		index_lists: rocks(['granite', 'gneiss'], [{ name: 'Hard', sub_set_of: 'Rock', indices: ['gneiss'] },
			{ name: 'Class', indices: ['old', 'new'], mapping: { to: 'Rock', pairs: [{ from: 'old', to: 'granite' }, { from: 'old', to: 'gneiss' }] } }]),
		parameters: [{ name: 'Kd', value: 1, index_lists: ['Rock'] }, { name: 'Por', value: 1, index_lists: ['Hard'] }, { name: 'age', value: 1, index_lists: ['Class'] }],
		expressions: [{ name: 'E', equation: 'Kd[gneiss] * Por[gneiss]', index_lists: [] }],
	});
	const off = 'gneiss — switched off in Rock, and named by an equation that comes, which has no value there until it is switched on.';
	inWindow(
		opened({ index_lists: rocks(['granite', { name: 'gneiss', enabled: false }, 'marble']), parameters: [{ name: 'q', value: 2, index_lists: ['Rock'] }] }), reads,
		(w) => {
			same([w.of('Rock'), w.of('Hard')], [[off], ['1 index, a sub-set of Rock.', off]], 'switched off');
			same(w.of('Class'), ['2 indices.', 'marble — in Rock here, and in no group of Class. What reads Class for every index of Rock will not build until it is '
				+ 'put in one, on the Index lists tab.'], 'a grouping');
			assert(w.wait() && /^The model will not build: E: 'gneiss' is disabled in 'Rock'/.test(w.after()[0]), json(w.after()));
			w.take();
			same(ed.findIndexList(w.here, 'Class').mapping.pairs, [{ from: 'old', to: 'granite' }, { from: 'old', to: 'gneiss' }], 'both rocks of the group');
		},
	);
	// Or in the list that the one which stands for it is some of.
	inWindow(
		opened({
			index_lists: rocks(['granite', { name: 'gneiss', enabled: false }], [{ name: 'Hard', sub_set_of: 'Rock', indices: ['granite', 'gneiss'] }]),
			parameters: [{ name: 'q', value: 2, index_lists: ['Hard'] }],
		}), reads,
		(w) => same([w.of('Rock'), w.of('Hard')], [[off], [off]], 'switched off in the list above'),
	);
	// Picked in brackets in one list of a block, and here an index of another of its lists as well.
	const two = (site, place) => [{ name: 'Site', indices: site }, { name: 'Place', indices: place }];
	inWindow(
		opened({ index_lists: two(['north', 'south'], ['east', 'south']), parameters: [{ name: 'q', value: 2, index_lists: ['Site', 'Place'] }] }),
		opened({
			index_lists: two(['north'], ['east', 'south']), parameters: [{ name: 'Vol', value: 1, index_lists: ['Site', 'Place'] }],
			expressions: [{ name: 'E', equation: 'Vol[south]', index_lists: ['Site'] }],
		}),
		(w) => same([w.of('Site'), w.of('Place')], [['south — in Site here, and not in the file. An equation that comes picks it in brackets from another list '
			+ 'of the same block, and will pick it from both.'], []], 'picked in two'),
	);
});

test('an answer that is given stays given, and one that is only proposed is made anew, with the names, for the place and the model there is', () => {
	const file = opened({
		index_lists: [{ name: 'Rock', indices: ['granite', 'gneiss'] }], systems: ['Near'], compartments: [{ name: 'Lake', index_lists: [] }],
		parameters: [{ name: 'Kd', value: 1, index_lists: ['Rock'], entries: [{ index: { Rock: 'gneiss' }, value: 9 }] }, { name: 'Water', system: 'Near', value: 3, index_lists: [] }],
	});
	const model = (over) => opened({
		index_lists: [{ name: 'Rock', indices: ['granite'] }], systems: ['Far'],
		parameters: [{ name: 'q', value: 2, index_lists: over }, { name: 'Water', value: 1, index_lists: [] }],
	});
	const words = 'Add 1 index to Rock';
	inWindow(model([]), file, (w) => {
		// Nothing here is over it, so it is to be given; a step of undo, and something is.
		same([w.ticked(words), w.said('imp-renames')], [true, []], 'as it is proposed');
		w.here = model(['Rock']);
		w.tick('Bring what they need', false);
		w.tick('Bring what they need', true);
		same(w.ticked(words), false, 'proposed anew');
		// Given by hand it stays, whatever else is ticked, chosen or put in the place of the model.
		w.tick(words, true);
		w.row('Lake');
		w.choose(w.where(), '');
		same([w.ticked(words), w.said('imp-renames')], [true, ['Near.Water → Water1']], 'the top level');
		w.here = model(['Rock']);
		w.row('Lake');
		w.choose(w.where(), 'Far');
		same([w.ticked(words), w.said('imp-renames')], [true, []], 'a sub-system');
		w.choose(w.choice('Rock'), 'drop');
		w.row('Lake');
		same(w.of('Rock'), ['The blocks arrive with no Rock dimension, and 1 value under it go.'], 'left out');
		// A place that is gone with a step of undo is the first again.
		w.here = opened({ name: 'New' });
		w.row('Lake');
		w.row('Lake');
		w.take();
		same([w.report.added, ed.findBlock(w.here, 'Kd').block.index_lists], [['Kd', 'Near.Water'], []], 'what came');
	});
	// And a list that is gone with one is not what was asked for.
	const beside = model([]);
	beside.index_lists.push({ name: 'Stone', indices: [{ name: 'gneiss', enabled: true }] });
	inWindow(beside, file, (w) => {
		w.choose(w.choice('Rock'), 'use:Stone');
		same(w.of('Rock'), ['Add 1 index to Stone', 'granite — added.'], 'in the place of another');
		w.here = model([]);
		w.row('Lake');
		w.row('Lake');
		same(w.of('Rock'), ['Add 1 index to Rock', 'gneiss — added.'], 'proposed anew');
	});
});

test('a sub-system that is ticked is all that is in it, in the sub-systems inside it too', () => {
	const file = opened({
		systems: ['Outer', 'Outer.Inner'], compartments: [{ name: 'Lake', system: 'Outer', index_lists: [] }, { name: 'Sea', system: 'Outer.Inner', index_lists: [] }],
		transfers: [{ name: 'F', system: 'Outer', from: 'Outer.Lake', to: 'Outer.Inner.Sea', rate: '1' }], parameters: [{ name: 'Kd', value: 1, index_lists: [] }],
	});
	inWindow(opened({ name: 'New' }), file, (w) => {
		w.press('None');
		same(w.said('imp-chosen'), ['nothing chosen']);
		w.row('Outer');
		same([w.said('imp-chosen'), w.said('imp-line')], [['3 blocks chosen'], ['3 blocks']], 'what is chosen, and what comes');
		w.take();
		same([w.report.added, ed.systems(w.here)], [['Outer.Lake', 'Outer.Inner.Sea', 'Outer.F'], ['Outer', 'Outer.Inner']], 'what came');
	});
});

test('whether the model builds is asked of every choice, by itself where that is quick and else by a button', () => {
	const file = opened({ parameters: [{ name: 'Kd', value: 1, index_lists: [] }], expressions: [{ name: 'E', equation: 'Kd * nowhere', index_lists: [] }] });
	inWindow(opened({ compartments: [{ name: 'Lake', index_lists: [] }] }), file, (w) => {
		const [asking, good] = [['Checking whether it builds…'], ['The model still builds.']];
		same(w.after(), asking, 'at first');
		w.wait();
		assert(/^The model will not build: E: Unknown name 'nowhere'/.test(w.after()[0]), json(w.after()));
		// Without the one that does not: the answer to the question before it is not left standing.
		w.row('E');
		same(w.after(), asking, 'another choice');
		w.step = 1500;
		w.wait();
		same(w.after(), good, 'without it');
		const slow = 'Not checked: whether a model of this size builds takes more than a second to find out. Check now';
		w.row('E');
		same([w.after(), w.wait()], [[slow], false], 'one that takes long is not asked again by itself');
		w.press('Check now');
		same(w.after(), asking, 'asked for');
		w.wait();
		assert(/^The model will not build: /.test(w.after()[0]), json(w.after()));
		w.row('E');
		w.step = 10;
		w.press('Check now');
		w.wait();
		same(w.after(), good, 'and quick again, it is asked by itself');
		w.row('E');
		same([w.after(), w.wait()], [asking, true]);
	});
	// One that does not build as it is, is not the import's to answer for.
	inWindow(opened({ expressions: [{ name: 'X', equation: 'nobody', index_lists: [] }] }), file, (w) => {
		w.wait();
		same(w.after(), ['Not checked: this model does not build as it stands.']);
		// Until a step of undo puts one that does in its place.
		w.here = opened({ name: 'Undone' });
		w.row('E');
		w.tick('Bring what they need', false);
		w.wait();
		same(w.after(), ['The model still builds.'], 'another model');
	});
	// Asked of the blocks where they are to go: beside what they read there.
	inWindow(
		opened({ systems: ['Far'], parameters: [{ name: 'q', system: 'Far', value: 2, index_lists: [] }] }),
		opened({ expressions: [{ name: 'E', equation: 'q * 2', index_lists: [] }] }),
		(w) => {
			w.wait();
			assert(/^The model will not build: E: Unknown name 'q'/.test(w.after()[0]), json(w.after()));
			w.choose(w.where(), 'Far');
			w.wait();
			same(w.after(), ['The model still builds.'], 'into a sub-system');
		},
	);
});

test('the window says which units differ, and the numbers come as they are written, into the model that is there when Import is pressed', () => onPage((windows) => {
	const file = opened({
		simulation: { time_unit: 'day' }, decay_unit: 'mol', nuclides: ['I-129'], parameters: [{ name: 'Kd', value: 3 }],
		compartments: [{ name: 'Lake', initial: '5' }, { name: 'Sea', initial: '0' }], transfers: [{ name: 'F', from: 'Lake', to: 'Sea', rate: '0.25' }],
	});
	let here = opened({ name: 'Here', nuclides: ['I-129'], parameters: [{ name: 'Lake', value: 1, index_lists: [] }] });
	same(im.unitsApart(here, file, im.surveyImport(here, file, ['Kd'])), [], 'a number that is neither a rate nor an amount');
	const first = here;
	const was = json(first);
	let report = null;
	openImportDialog({ target: () => here, source: file, fileName: 'file.json', onImport: (done) => { report = done; } });
	const [w] = windows;
	const said = (name) => w.all(name).map((n) => n.textContent);
	try {
		same(said('imp-warn'), [
			'The file counts time in days and this model in years. The numbers arrive as they are written.',
			'The file measures its radionuclides in mol and this model in Bq. The numbers arrive as they are written.',
		]);
		same(said('imp-renames'), ['Lake \u2192 Lake1']);
		// A step of undo behind the window puts another model in the place of the one it was opened over.
		here = opened({ name: 'Undone' });
		w.all('imp-foot')[0].all('primary')[0].fire('click');
		same([w.open, json(first) === was, report.added], [false, true, ['Lake', 'Sea', 'Kd', 'F']]);
		same([...here.compartments, ...here.transfers].map((b) => [b.name, b.initial ?? b.rate]), [['Lake', '5'], ['Sea', '0'], ['F', '0.25']], 'the numbers');
		same(here.simulation.time_unit, 'year');
		same(indices(here, 'Radionuclides'), ['I-129'], 'what the amounts are of, which this one had not');
	} finally {
		// Shut whatever comes, or it asks a page that is gone whether the model builds.
		if (w.open) w.close();
	}
}));

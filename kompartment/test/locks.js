/**
 * A review and its lock: what an approval is of, when it lapses, and what a
 * locked block holds against (../src/domain/qa.js, and `refuseLocked` in
 * ../src/domain/edit.js).
 *
 *   node test/run.js "^locks"
 *
 * With the page around it, the JSON tab and the history among it, in
 * resources/tests/site/test-chrome-kompartment-faults.py.
 */

import { readFileSync } from 'node:fs';
import * as ed from '../src/domain/edit.js';
import * as qa from '../src/domain/qa.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`locks: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const same = (a, b, msg) => assert(json(a) === json(b), `${msg ?? 'not the same'}: ${json(a)} where ${json(b)} was expected`);

/** Two sub-systems, a chain of transfers and one path, over two lists. */
const model = () => {
	const raw = ed.migrateKeys({
		name: 'Reviewed',
		simulation: { end_time: 100, time_unit: 'year', qa: true },
		index_lists: [
			{ name: 'Radionuclides', for_contaminants: true, for_nuclides: true, indices: [{ name: 'I-129' }, { name: 'Cs-137' }] },
			{ name: 'Rock', indices: [{ name: 'granite' }, { name: 'gneiss' }] },
		],
		systems: ['Near', 'Bio'],
		compartments: [
			{ name: 'Waste', system: 'Near', unit: 'Bq', initial: '1e9', index_lists: [] },
			{ name: 'Water', system: 'Near', unit: 'Bq', initial: '0', index_lists: [] },
			{ name: 'Soil', system: 'Bio', unit: 'Bq', initial: '0', index_lists: [] },
		],
		transfers: [
			{ name: 'Leak', system: 'Near', from: 'Near.Waste', to: 'Near.Water', rate: 'k', index_lists: [] },
			{ name: 'Flow', system: 'Near', from: 'Near.Water', to: 'Bio.Soil', rate: 'k * 2', index_lists: [] },
		],
		parameters: [
			{ name: 'k', value: 0.1, unit: '1/year', index_lists: [] },
			{ name: 'eaten', value: 100, unit: 'kg/year', index_lists: [] },
			{ name: 'spare', value: 1, index_lists: [] },
			{ name: 'other', value: 2, index_lists: [] },
			{
				name: 'Kd', value: 0.2, unit: 'm3/kg', pdf: { type: 'lognormal', params: { gm: 0.2, gsd: 2 } }, index_lists: ['Rock'],
				entries: [{ index: { Rock: 'gneiss' }, value: 0.4, pdf: { type: 'uniform', params: { min: 0, max: 1 } } }],
			},
		],
		expressions: [
			{ name: 'Dose', equation: 'Bio.Soil * eaten', index_lists: [] },
			{ name: 'Total', equation: 'Dose + 1', index_lists: [] },
		],
	});
	ed.materialiseShorthand(raw);
	ed.syncDerivedUnits(raw);
	return raw;
};
const block = (raw, name) => ed.findBlock(raw, name)?.block;
const lock = (raw, ...names) => {
	for (const name of names) {
		qa.record(block(raw, name), { status: 'approved', reviewer: 'A. Reviewer', at: '2026-12-25T00:00:00Z' });
		assert(qa.setLocked(block(raw, name), true), `${name} could not be locked`);
	}
	return raw;
};

test('an approval is of the definition: a number, a unit or a value at an index ends it, a place, a colour and a comment do not', () => {
	const about = (change, name = 'Kd') => {
		const raw = lock(model(), name);
		change(block(raw, name));
		return qa.statuses(raw).get(name).state;
	};
	same(about(() => {}), 'approved');
	for (const change of [
		(b) => { b.value = 0.3; }, (b) => { b.unit = 'L/kg'; }, (b) => { b.pdf = { type: 'uniform', params: { min: 0, max: 1 } }; },
		(b) => { b.pdf.params.gsd = 10; }, (b) => { delete b.pdf; }, (b) => { b.entries[0].value = 0.5; },
		(b) => { b.entries[0].index.Rock = 'granite'; }, (b) => { b.entries[0].pdf.params.max = 2; }, (b) => { b.entries = []; },
		(b) => { b.index_lists = []; }, (b) => { b.enabled = false; },
	]) same(about(change), 'stale', `${change} left it approved`);
	// The order the keys stand in is nothing anybody has reviewed.
	same(about((b) => { b.pdf = { params: { gsd: 2, gm: 0.2 }, type: 'lognormal' }; }), 'approved');
	for (const change of [
		(b) => { b.comment = 'from the compilation'; }, (b) => { b.entries[0].comment = 'measured'; }, (b) => { b.x = 10; b.y = 20; },
		(b) => { b.color = '#123456'; }, (b) => { b.group = 'Data'; },
	]) same(about(change), 'approved', `${change} ended the approval`);
});

test('an approval is only as good as what the block is worked out from, however far down', () => {
	const raw = lock(model(), 'Dose', 'Total', 'eaten', 'Bio.Soil');
	const at = (name) => qa.statuses(raw).get(name);
	for (const name of ['Dose', 'Total', 'eaten']) same(at(name).state, 'approved', name);
	block(raw, 'eaten').value = 50;
	same([at('eaten').state, at('Dose').state, at('Total').state], ['stale', 'review', 'review']);
	assert(/eaten/.test(at('Dose').why) && /Dose/.test(at('Total').why), `${at('Dose').why}; ${at('Total').why}`);
	same(at('k').state, 'none');
	const n = qa.summary(raw);
	same([n.stale, n.review, n.locked, n.total], [1, 2, 4, 12]);
});

test('an approval from an older file, whose stamp says nothing of a distribution, holds and is held to it from then on', () => {
	const raw = lock(model(), 'Kd', 'k');
	const now = block(raw, 'Kd').qa.stamp;
	// As such a file has it: only the keys the block itself has, at every depth.
	const older = (b) => {
		const { qa: _qa, ...keep } = b;
		return JSON.stringify(keep, Object.keys(keep).sort());
	};
	block(raw, 'Kd').qa.stamp = older(block(raw, 'Kd'));
	assert(/"pdf":\{\}/.test(block(raw, 'Kd').qa.stamp), 'the older form is not what this test takes it for');
	qa.renewStamps(raw);
	same(block(raw, 'Kd').qa.stamp, now);
	same(qa.statuses(raw).get('Kd').state, 'approved');
	block(raw, 'Kd').pdf.params.gsd = 3;
	same(qa.statuses(raw).get('Kd').state, 'stale');
	// One that had lapsed stays so: nothing is approved by being opened.
	block(raw, 'k').qa.stamp = older({ ...block(raw, 'k'), value: 7 });
	qa.renewStamps(raw);
	same([qa.statuses(raw).get('Kd').state, qa.statuses(raw).get('k').state], ['stale', 'stale']);
});

test('a lock is for an approved block only, and goes when the block is marked for review', () => {
	const raw = model();
	assert(qa.setLocked(block(raw, 'k'), true) === false && !block(raw, 'k').qa, 'a block nobody has read was locked');
	lock(raw, 'k');
	same([...qa.lockedCopies(raw).keys()], ['k']);
	qa.record(block(raw, 'k'), { status: 'review' });
	same(qa.lockedCopies(raw).size, 0, 'it is still locked');
	lock(raw, 'k');
	qa.setEnabled(raw, false);
	same(qa.lockedCopies(raw).size, 0, 'a lock bites where the review is switched off, and nothing shows it');
});

test('an edit of values: the locked block is put back, the others keep theirs, and a comment or a place stands', () => {
	const raw = lock(model(), 'k', 'Kd');
	const held = qa.lockedCopies(raw);
	Object.assign(block(raw, 'k'), { value: 9, unit: '1/s', pdf: { type: 'uniform' }, comment: 'looked at', x: 5, color: '#112233' });
	block(raw, 'Kd').entries[0].value = 7;
	delete block(raw, 'Kd').unit;
	block(raw, 'eaten').value = 1;
	same(qa.touchedLocks(raw, held), ['k', 'Kd']);
	same(qa.restoreLocked(raw, held), ['k', 'Kd']);
	const { value, unit, pdf, comment, x, color } = block(raw, 'k');
	same([value, unit, pdf, comment, x, color], [0.1, '1/year', undefined, 'looked at', 5, '#112233']);
	same([block(raw, 'Kd').entries[0].value, block(raw, 'Kd').unit, block(raw, 'eaten').value], [0.4, 'm3/kg', 1]);
	same(qa.restoreLocked(raw, held), [], 'put back twice');
	// What was put back is a copy: writing on it writes nothing on what is held.
	block(raw, 'Kd').entries[0].value = 8;
	same(qa.restoreLocked(raw, held), ['Kd']);
	same(block(raw, 'Kd').entries[0].value, 0.4);
	// And one taken out behind every edit's back is back in its list.
	raw.parameters = raw.parameters.filter((p) => p.name !== 'k');
	same(qa.restoreLocked(raw, held), ['k']);
	same(block(raw, 'k').value, 0.1);
});

test('a text somebody applies: a block that says it is locked is held, one that no longer says so or is not there is not', () => {
	const before = lock(model(), 'k', 'eaten', 'spare');
	const held = qa.lockedCopies(before);
	const text = structuredClone(before);
	block(text, 'k').value = 5;
	block(text, 'eaten').value = 6;
	block(text, 'eaten').qa.locked = false;
	text.parameters = text.parameters.filter((p) => p.name !== 'spare');
	same(qa.restoreLocked(text, held, { asWritten: true }), ['k']);
	same([block(text, 'k').value, block(text, 'eaten').value, block(text, 'spare')], [0.1, 6, undefined]);
	const off = structuredClone(before);
	block(off, 'k').value = 5;
	delete off.simulation.qa;
	same(qa.restoreLocked(off, held, { asWritten: true }), [], 'a lock held in a text without the review');
});

/** Every edit that is written into more than one block, with a locked block it would reach. */
const WRITTEN_WIDE = [
	['its own name', 'eaten', (p) => ed.renameBlock(p, 'eaten', 'intake')],
	['the name of what it reads', 'Dose', (p) => ed.renameBlock(p, 'eaten', 'intake')],
	['the name of the compartment it leaves', 'Near.Leak', (p) => ed.renameBlock(p, 'Near.Waste', 'Canister')],
	['a move to a sub-system', 'eaten', (p) => ed.moveBlock(p, 'eaten', 'Bio')],
	['a move of what it reads', 'Dose', (p) => ed.moveBlock(p, 'eaten', 'Bio')],
	['a move with others', 'spare', (p) => ed.moveBlocks(p, ['other', 'spare'], 'Bio')],
	['a selection dropped on a sub-system', 'spare', (p) => ed.moveSelection(p, ['other', 'spare'], 'Bio')],
	['a move into a new sub-system', 'spare', (p) => ed.moveIntoNewSystem(p, ['other', 'spare'], 'Data')],
	['the name of the sub-system around it', 'Bio.Soil', (p) => ed.renameSystem(p, 'Bio', 'Biosphere')],
	['the sub-system around it moved', 'Bio.Soil', (p) => ed.moveSystem(p, 'Bio', 'Near')],
	['the sub-system around it taken away', 'Near.Leak', (p) => ed.deleteSystem(p, 'Near')],
	['its deletion', 'spare', (p) => ed.deleteBlock(p, 'spare')],
	['its deletion with others', 'spare', (p) => ed.deleteBlocks(p, ['other', 'spare'])],
	['a deleted selection', 'spare', (p) => ed.deleteSelection(p, ['other', 'spare'])],
	['the deletion of the compartment it leaves', 'Near.Leak', (p) => ed.deleteBlock(p, 'Near.Waste')],
	['the deletion of a compartment, with its transfers', 'Near.Waste', (p) => ed.deleteBlock(p, 'Near.Waste')],
	['another donor', 'Near.Leak', (p) => ed.setConnectionEnd(p, 'Near.Leak', 'from', 'Bio.Soil')],
	['an index renamed', 'Kd', (p) => ed.renameIndex(p, 'Rock', 'gneiss', 'schist')],
	['an index taken out', 'Kd', (p) => ed.removeIndex(p, 'Rock', 'gneiss')],
	['the list renamed', 'Kd', (p) => ed.renameIndexList(p, 'Rock', 'Geology')],
];

test('an edit that is written into several blocks is refused whole where one of them is locked, and nothing is changed', () => {
	for (const [what, name, edit] of WRITTEN_WIDE) {
		const raw = lock(model(), name);
		const was = json(raw);
		let said = null;
		try { edit(raw); } catch (e) {
			assert(e instanceof ed.EditError, `${what}: ${e.stack}`);
			said = e.message;
		}
		assert(said, `${what}: ${name} is locked, and it was done`);
		same(said, `'${name}' is locked, and this would change it. Unlock it in its settings first.`, what);
		assert(json(raw) === was, `${what}: refused, and the model is another`);
		// The same with the review switched off, and with the lock on a block that has nothing to do with it.
		for (const ready of [
			(m) => { qa.setEnabled(lock(m, name), false); return m; },
			(m) => lock(m, name === 'k' ? 'Bio.Soil' : 'k'),
		]) {
			const other = ready(model());
			const before = json(other);
			edit(other);
			assert(json(other) !== before, `${what}: nothing was done`);
		}
	}
});

test('several locked blocks are named, and a few of many', () => {
	const said = (names, edit) => {
		const raw = lock(model(), ...names);
		try { edit(raw); } catch (e) { return e.message; }
		return null;
	};
	same(said(['spare', 'other'], (p) => ed.deleteBlocks(p, ['spare', 'other', 'Kd'])),
		"'spare' and 'other' are locked, and this would change them. Unlock them in their settings first.");
	same(said(['spare', 'other', 'Kd'], (p) => ed.deleteBlocks(p, ['spare', 'other', 'Kd'])),
		"'spare', 'other' and 'Kd' are locked, and this would change them. Unlock them in their settings first.");
	same(said(['spare', 'other', 'Kd', 'Total', 'Dose'], (p) => ed.deleteBlocks(p, ['spare', 'other', 'Kd', 'Total', 'Dose'])),
		"'Dose', 'Total' and 3 more are locked, and this would change them. Unlock them in their settings first.");
});

test('an edit that cannot be made for a reason of its own says that reason', () => {
	const raw = lock(model(), 'eaten');
	for (const [edit, said] of [
		[(p) => ed.renameBlock(p, 'eaten', 'spare'), /already|taken|exists/i],
		[(p) => ed.deleteBlock(p, 'eaten'), /still used by Dose/],
		[(p) => ed.moveBlock(p, 'eaten', 'Nowhere'), /No sub-system named 'Nowhere'/],
	]) {
		let message = '';
		try { edit(raw); } catch (e) { message = e.message; }
		assert(said.test(message), `${edit}: ${message || 'done'}`);
	}
});

test('a copy of a locked block can be edited, as it is another block; one that lands under the same name keeps its lock', () => {
	const raw = lock(model(), 'eaten');
	ed.pasteBlocks(raw, ed.copySelection(raw, ['eaten']));
	const copy = raw.parameters.at(-1);
	assert(copy.name !== 'eaten' && copy.qa && !copy.qa.locked, `${copy.name}: ${json(copy.qa)}`);
	assert(block(raw, 'eaten').qa.locked === true, 'the lock of the original went');
	const elsewhere = model();
	elsewhere.expressions = [];
	elsewhere.parameters = elsewhere.parameters.filter((p) => p.name !== 'eaten');
	ed.pasteBlocks(elsewhere, ed.copySelection(raw, ['eaten']));
	assert(block(elsewhere, 'eaten').qa.locked === true, 'the same block in another model lost its lock');
});

test('the page takes the locks anew wherever its model becomes another', () => {
	const text = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
	const starts = [...text.matchAll(/^(?:async )?function (\w+)/gm)];
	const within = (at) => {
		const i = starts.findIndex((m, k) => m.index < at && (starts[k + 1]?.index ?? Infinity) > at);
		return { name: starts[i][1], body: text.slice(starts[i].index, starts[i + 1]?.index) };
	};
	const places = [...text.matchAll(/\bstate\.raw = /g)].map((m) => within(m.index));
	assert(places.length >= 4, `${places.length} places where the model is replaced`);
	for (const { name, body } of [...places, within(text.indexOf('undoStack.record(state.raw'))]) {
		assert(body.includes('state.locked = qa.lockedCopies(state.raw);'), `${name} leaves the locks of the model before`);
	}
});

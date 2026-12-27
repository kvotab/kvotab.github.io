/**
 * What the browser keeps of a model, and which file Save writes to: that the
 * models, the drafts and the files of a page are told apart, whatever fails and
 * whatever comes in between.
 *
 *   node test/run.js "^kept: "
 *
 * A store that is full, a program that writes into the file, a dialog that
 * stays open while the next model is opened: which of them meet is not to be
 * thought out beforehand, so chance has them happen, the same from the same
 * seeds every time, and what is asked is what the page promises. Where the page
 * itself has a part in it, it is its own functions that run, out of
 * ../src/ui/app.js, with everything they draw left out (`pageOf`). What a draft
 * is offered for, one case at a time, is in ./drafts.js, the files opened
 * lately in ./start.js, and a browser's own reload, storage and file dialogs in
 * resources/tests/site/test-chrome-kompartment-drafts.py.
 */

import { readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import * as ed from '../src/domain/edit.js';
import * as qa from '../src/domain/qa.js';
import { Project } from '../src/domain/project.js';
import { modelInHash } from '../src/io/applink.js';
import { gzip } from '../src/io/gzip.js';
import { zip } from '../src/io/zip.js';
import * as aside from '../src/ui/aside.js';
import * as autosave from '../src/ui/autosave.js';
import * as browserdb from '../src/ui/browserdb.js';
import { MOST_RECENT, recentFiles } from '../src/ui/recent.js';
import { UndoStack } from '../src/ui/undo.js';
import { fakeIdb } from './drafts.js';
// Copies of their own, for the test of it and for the pages here: that one of the browser's dialogs is up is a state of the module.
import * as files from '../src/ui/filehandles.js?kept';
import * as filesOfPages from '../src/ui/filehandles.js?kept-pages';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`kept: ${name}`, fn]);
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
const picker = (r) => (list) => list[Math.floor(r() * list.length)];

/** As many turns as everything that is under way on a stand-in for the database takes to be over. */
const turns = async (n = 40) => { for (let k = 0; k < n; k++) await new Promise((resolve) => { setTimeout(resolve, 0); }); };

/** `localStorage`, with room for `most` characters. */
function storage(most = Infinity) {
	const held = new Map();
	return {
		held, room: most,
		get length() { return held.size; },
		key: (i) => [...held.keys()][i] ?? null,
		getItem: (k) => held.get(k) ?? null,
		setItem(k, v) {
			if ([...held].reduce((n, [key, text]) => n + (key === k ? 0 : text.length), String(v).length) > most) throw new DOMException('full', 'QuotaExceededError');
			held.set(k, String(v));
		},
		removeItem: (k) => { held.delete(k); },
	};
}

// --- a draft and its file ---------------------------------------------------------------

test('a draft is offered as one thing that its page had: that model, that title, and the file that model was in or none', async () => {
	const n = { offered: 0, filed: 0, without: 0, older: 0 };
	await Promise.all(Array.from({ length: 60 }, async (_, i) => {
		const r = chance(1 + i);
		const pick = picker(r);
		const idb = fakeIdb();
		const store = storage(r() < 0.5 ? 350 : Infinity);
		// Two of them have one name.
		const disk = ['a.json', 'a.json', 'b.json'].map((name, of) => ({ name, of }));
		/** By page: what it wrote, the last at the end. */
		const wrote = new Map();
		let made = 0;
		for (let p = 1; p <= 4; p++) {
			const id = `page-${p}`;
			const drafts = autosave.draftStore({ idb, store, tab: null, locks: null, id, page: new EventTarget() });
			idb.refuses = null;
			for (const d of (await drafts.look()).left) {
				const text = await drafts.read(d.id);
				const about = `world ${i}, ${d.id} by ${id}: ${d.meta.title} in ${d.handle?.of ?? 'no file'}`;
				const it = wrote.get(d.id).find((x) => x.text === text);
				assert(it?.title === d.meta.title, `${about}, whose model is ${text}`);
				if (it !== wrote.get(d.id).at(-1)) { assert(wrote.get(d.id).at(-1).refused, `${about}: older than what it was told is kept`); n.older += 1; }
				assert(d.handle == null || d.handle.of === it.file?.of, `${about}, and it was in ${it.file?.of ?? 'none'}`);
				assert(d.handle || !it.file || !it.sure, `${about}: the file it is in is known, and not said`);
				n.offered += 1;
				if (d.handle) n.filed += 1; else if (it.file) n.without += 1;
			}
			// A page numbers the files it has a model in, as `fileIdOf` in ../src/ui/app.js does.
			const numbers = new Map();
			const numberOf = (file) => { if (file && !numbers.has(file)) numbers.set(file, numbers.size + 1); return file ? numbers.get(file) : null; };
			let model = null;
			let inBase = null;
			for (let step = 0; step < 6; step++) {
				if (!model || r() < 0.4) model = { title: `M${made += 1}`, file: pick([...disk, null]) };
				const text = json({ name: model.title, edit: made += 1, more: 'x'.repeat(r() < 0.4 ? 300 : 0) });
				idb.refuses = r() < 0.4 ? pick(['QuotaExceededError', 'UnknownError']) : null;
				const what = { text, meta: { title: model.title, unsaved: true, fileId: numberOf(model.file) }, handle: model.file };
				// The last as the page goes, which is not told what became of it.
				const last = r() < 0.4;
				const ok = last ? drafts.hurry(what) && (!idb.refuses || !!autosave.draft(store, id)) : (await drafts.write(what)).ok;
				await turns(3);
				if (!idb.refuses) inBase = model.file;
				wrote.set(id, [...(wrote.get(id) ?? []), { text, title: model.title, file: model.file, sure: inBase === model.file, refused: !ok }]);
				if (last) break;
			}
			await turns(3);
		}
	}));
	assert(n.offered > 80 && n.filed > 30 && n.without > 3 && n.older > 3, `chance has met too little: ${json(n)}`);
});

test('a model that has grown too large leaves no older one of itself behind in localStorage, and the draft it was restored from stays until there is another', async () => {
	const store = storage();
	const drafts = autosave.draftStore({ idb: null, store, tab: null, locks: null, id: 'page-1', page: new EventTarget() });
	assert((await drafts.write({ text: json({ name: 'M' }), meta: { title: 'M' } })).ok && autosave.draft(store, 'page-1'), 'nothing is kept of a small one');
	const grown = json({ name: 'M', more: 'x'.repeat(autosave.MOST) });
	assert(!(await drafts.write({ text: grown, meta: { title: 'M' } })).ok && !store.held.size, 'the model as it was is what is offered next');
	// The draft of another page that it was restored from is let go of when there is one of this page, and not before.
	const idb = fakeIdb();
	const page = (id) => autosave.draftStore({ idb, store: null, tab: null, locks: null, id, page: new EventTarget() });
	await page('first').write({ text: json({ name: 'M' }), meta: { title: 'M' } });
	const second = page('second');
	second.takeOver('first');
	for (const [bytes, kept] of [[autosave.MOST_BYTES, 'first'], [10, 'second']]) {
		await second.write({ text: `{"name":"M","more":"${'x'.repeat(bytes)}"}`, meta: { title: 'M' } });
		same([...idb.databases.get('kompartment.drafts').get('models').rows.keys()], [kept], `one of ${bytes} bytes is written: what is kept`);
	}
});

test('a draft whose model is in its file goes after a day, and one that has changes no file has does not', async () => {
	const idb = fakeIdb();
	const page = (id) => autosave.draftStore({ idb, store: null, tab: null, locks: null, id, page: new EventTarget() });
	for (const [id, more] of [['saved', { unsaved: false }], ['changed', { unsaved: true }], ['typed', { unsaved: false, typed: { p: 1 } }], ['new', { unsaved: false }]]) {
		await page(id).write({ text: '{}', meta: { title: id, ...more } });
	}
	const rows = idb.databases.get('kompartment.drafts');
	for (const [id, row] of rows.get('about').rows) if (id !== 'new') row.at -= 25 * 3600 * 1000;
	same((await page('next').look()).left.map((d) => d.id).sort(), ['changed', 'typed'], 'offered to another window');
	same([...rows.get('about').rows.keys(), ...rows.get('models').rows.keys()], ['changed', 'typed', 'new', 'changed', 'typed', 'new'], 'kept');
});

// --- models put aside -------------------------------------------------------------------

/** What a visit that began now would find put aside, newest first and with the models: on copies, so that nothing is moved by looking. */
async function nextVisit(idb, store, most) {
	const [again, beside] = [fakeIdb(), storage()];
	for (const [name, stores] of idb.databases) again.databases.set(name, new Map([...stores].map(([s, { keyPath, rows }]) => [s, { keyPath, rows: new Map(rows) }])));
	for (const [key, text] of store?.held ?? []) beside.setItem(key, text);
	const models = aside.asideStore({ idb: again, store: beside, most });
	return (await models.load()).map(({ id }) => models.take(id));
}

test('a model put aside is there at the next visit as it was left, or it is said that it is in this window only, and why', async () => {
	const n = { found: 0, beside: 0, told: 0, back: 0 };
	await Promise.all(Array.from({ length: 50 }, async (_, i) => {
		const r = chance(101 + i);
		const pick = picker(r);
		const idb = fakeIdb();
		const store = pick([storage(), storage(600), null]);
		/** Newest first: what was put aside, and `told` of one that goes with its window. */
		let mine = [];
		// Put aside again and refused, it is there as it was as well, which may cost the last of the list its place.
		let twice = 0;
		const sure = () => mine.slice(0, aside.MOST_ASIDE - twice).filter((m) => !m.told);
		let made = 0;
		for (let visit = 1; visit <= 4; visit++) {
			const about = `world ${i}, visit ${visit}`;
			const found = await nextVisit(idb, store);
			for (const m of sure()) {
				// One put aside twice may be there as it was the first time.
				const e = found.find((x) => x.id === m.id) ?? found.find((x) => x.text === m.text);
				assert(e?.text === m.text, `${about}: ${m.title}, put aside and not said to go with its window, is gone; ${found.map((x) => x.title)} are there`);
				if (e.id === m.id) same([e.title, e.label, e.unsaved], [m.title, m.label, m.unsaved], `${about}: what is known of ${m.title}`);
				n.found += 1;
			}
			const told = new Map();
			const models = aside.asideStore({ idb, store, onRefused: (e, why) => told.set(e.id, why) });
			const listed = (await models.load()).map((e) => e.id);
			await turns(20);
			same(listed, found.map((e) => e.id), `${about}: the list`);
			assert(!store?.held.size, `${about}: the database takes them again, and ${[...store?.held.keys() ?? []]} are left in localStorage`);
			mine = found;
			twice = 0;
			for (let step = 0; step < 7; step++) {
				idb.refuses = r() < 0.5 ? pick(['QuotaExceededError', 'UnknownError']) : null;
				const x = r();
				const m = pick(mine);
				if (x < 0.6 || !m) {
					// Another, or at times one that is there already.
					const again = m && r() < 0.2;
					if (again && idb.refuses) twice += 1;
					const text = again ? m.text : json({ made: made += 1, more: 'x'.repeat(r() < 0.1 ? 2 ** 20 : 0) });
					const one = { text, title: `M${made += 1}`, label: 'a.json', unsaved: true };
					const { id } = models.put(one);
					mine = [{ ...one, id }, ...mine.filter((o) => o.text !== text)].slice(0, aside.MOST_ASIDE);
				} else if (x < 0.8) {
					// The file it was being written to has it: that alone is other, and of that one alone.
					const saved = { unsaved: false, label: 'b.json' };
					models.change(m.id, () => ({ ...saved }));
					Object.assign(m, saved);
				} else {
					// Brought back: kept where it was until it is this page's draft, and then nowhere.
					const { text } = models.take(m.id);
					assert(text === m.text, `${about}: ${m.title}, brought back, is ${text}`);
					await turns(20);
					assert(!sure().includes(m) || (await nextVisit(idb, store)).some((o) => o.text === text), `${about}: ${m.title} is brought back, and is nowhere until it is a draft`);
					mine = mine.filter((o) => o !== m);
					n.back += 1;
					idb.refuses = null;
					models.remove(m.id);
				}
				await turns(20);
				for (const o of mine) {
					o.told = told.has(o.id);
					if (store && [...store.held.keys()].some((k) => k.endsWith(o.id))) n.beside += 1;
				}
				same(models.list().map((e) => [e.id, e.title, e.label, e.unsaved]), mine.map((o) => [o.id, o.title, o.label, o.unsaved]), `${about}: the list`);
			}
			n.told += told.size;
			for (const why of told.values()) assert(['this browser has no room left for it', 'this browser is not keeping anything'].includes(why), why);
			idb.refuses = null;
		}
	}));
	assert(n.found > 200 && n.beside > 100 && n.told > 50 && n.back > 60, `chance has met too little: ${json(n)}`);
});

// --- when it is written -----------------------------------------------------------------

/** A clock of the test's own: `pass` lets time go by, and whatever is due in it happen. */
function timer() {
	const due = new Map();
	let now = 0;
	let ids = 0;
	const clock = {
		now: () => now,
		after: (fn, ms) => { due.set(ids += 1, { at: now + ms, fn }); return ids; },
		drop: (id) => { due.delete(id); },
	};
	const pass = async (ms) => {
		const end = now + ms;
		for (;;) {
			for (let k = 0; k < 12; k++) await null;
			const next = [...due].filter(([, t]) => t.at <= end).sort(([, a], [, b]) => a.at - b.at)[0];
			if (!next) break;
			due.delete(next[0]);
			now = Math.max(now, next[1].at);
			next[1].fn();
		}
		now = Math.max(now, end);
	};
	return { clock, pass, wait: (ms) => new Promise((resolve) => { clock.after(resolve, ms); }), work: (ms) => { now += ms; } };
}

test('whatever is changed is written, not long after and not all the time, and what is not kept is said once of each model', async () => {
	const n = { edits: 0, writes: 0, during: 0, refused: 0, told: 0, atOnce: 0 };
	for (let seed = 201; seed <= 260; seed++) {
		const r = chance(seed);
		const { clock, pass, wait, work } = timer();
		const wrong = [];
		const see = (ok, what) => { if (!ok) wrong.push(`run ${seed}, at ${Math.round(clock.now())} ms: ${what}`); };
		// How long this model takes to be written out, in one go, and then to be stored.
		const [out, stored] = [r() < 0.5 ? 2 : Math.floor(r() * 400), r() < 0.5 ? 5 : Math.floor(r() * 9000)];
		const between = Math.min(6000, Math.max(1000, 25 * out));
		let model = 1;
		let text = 0;
		let refuses = false;
		/** The edits that nothing has been written of yet, by when each was made. */
		let owed = [];
		let ended = -Infinity;
		let last = {};
		const said = [];
		const expected = [];
		let going = false;
		let atOnce = false;
		const drafts = {
			id: 'x', remove: async () => {},
			async write(d) {
				see(!going, 'two are written at once');
				going = true;
				const refused = refuses;
				await wait(stored);
				going = false;
				last = { text: d.text, kept: !refused };
				if (!refused) { expected.push(null); return { ok: true, bytes: 1 }; }
				if (expected.at(-1) !== d.of) expected.push(d.of);
				n.refused += 1;
				return { ok: false, why: 'full', bytes: 1 };
			},
		};
		const keeper = autosave.autosaver({
			drafts, clock, onRefused: () => { said.push(model); },
			take: () => {
				see(atOnce || clock.now() - ended >= between, `written out again after ${clock.now() - ended} ms, a model that takes ${out}`);
				atOnce = false;
				work(out);
				ended = clock.now();
				for (const at of owed.splice(0)) see(ended - at <= 10000 + stored + 2 * out, `an edit has waited ${ended - at} ms`);
				n.writes += 1;
				return { text, meta: {}, of: model };
			},
		});
		for (let k = 0; k < 40; k++) {
			const x = r();
			if (x < 0.06) refuses = !refuses;
			// Another model is written when the one before it is.
			if (x < 0.12) { for (let s = 0; s < 80 && keeper.pending; s++) await pass(500); model += 1; }
			text += 1;
			owed.push(clock.now());
			n.edits += 1;
			if (going) n.during += 1;
			keeper.note();
			// A model brought back is written at once, and said to be kept when it is, whatever was being written.
			if (x > 0.9) {
				const mine = text;
				atOnce = true;
				keeper.keep().then((kept) => {
					see(last.text >= mine && kept === last.kept, `${mine} is said ${kept ? '' : 'not '}to be kept, where ${json(last)} was the last`);
					n.atOnce += 1;
				});
			}
			await pass(r() < 0.7 ? r() * 900 : r() * 12000);
		}
		await pass(40000);
		see(!owed.length && last.text === text && !keeper.pending, `the last edit is ${text}, and what is written is ${last.text}`);
		const due = expected.filter((of) => of != null);
		see(json(said) === json(due), `said not to be kept are ${json(said)}, and ${json(due)} are not`);
		assert(!wrong.length, `${wrong[0]}; ${wrong.length} in all`);
		n.told += said.length;
	}
	assert(n.writes < n.edits / 2 && n.during > 100 && n.refused > n.told && n.told > 60 && n.atOnce > 100, `chance has met too little: ${json(n)}`);
});

test('a connection to the database that comes too late is closed, and one that another window waits for is let go of and made again', async () => {
	const idb = fakeIdb();
	const db = browserdb.browserDatabase({ idb, name: 'x', page: new EventTarget(), build: (made) => made.createObjectStore('s') });
	const put = (value) => db.run(['s'], 'readwrite', (tx) => tx.objectStore('s').put(value, 'k'));
	assert((await put(1)).ok, 'it does not open');
	const [held] = idb.connections;
	held.onversionchange();
	assert(held.closed && (await put(2)).ok && idb.connections.length === 2 && !idb.connections[1].closed,
		'a window that would have the database to itself waits for as long as this one is open');
	let answer = null;
	const slow = browserdb.browserDatabase({ idb: { open: () => (answer = {}) }, name: 'x', page: new EventTarget(), second: 1, build() {} });
	same((await slow.run(['s'], 'readonly', () => null)).why, browserdb.NO_ANSWER);
	const late = { closed: false, close() { this.closed = true; } };
	answer.result = late;
	answer.onsuccess();
	assert(late.closed, 'one that nobody waits for any longer is left open');
});

test('in a browser that raises at the name of its storage the page’s modules start, keep what they are given for the visit, and say why no more', async () => {
	const inBrowser = new Worker(`
		const { parentPort, workerData: at } = require('node:worker_threads');
		for (const name of ['indexedDB', 'localStorage', 'sessionStorage']) {
			Object.defineProperty(globalThis, name, { configurable: true, get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } });
		}
		(async () => {
			await import(at + 'app.js');
			const [{ asideStore }, { draftStore }, { recentFiles }] = await Promise.all(['aside', 'autosave', 'recent'].map((m) => import(at + m + '.js')));
			const told = [];
			const models = asideStore({ onRefused: (e, why) => told.push(e.title, why) });
			await models.load();
			const { id } = models.put({ text: '{}', title: 'Aside' });
			const drafts = draftStore();
			const wrote = await drafts.write({ text: '{}', meta: {} });
			const recent = recentFiles();
			await recent.note({ handle: { name: 'a.json' }, name: 'a.json' });
			parentPort.postMessage([wrote.ok, wrote.why, await drafts.look(), models.list().length, models.take(id).text, told, recent.list().length]);
		})().catch((e) => parentPort.postMessage(e.stack));`, { eval: true, workerData: new URL('../src/ui/', import.meta.url).href });
	const got = await new Promise((resolve, reject) => { inBrowser.on('message', resolve); inBrowser.on('error', reject); });
	await inBrowser.terminate();
	const why = 'this browser is not keeping anything';
	same(got, [false, why, { own: null, left: [] }, 1, '{}', ['Aside', why], 1]);
	// And why it is not kept, where a browser has a reason of its own.
	same(['QuotaExceededError', browserdb.NO_ANSWER, 'too large', 'AbortError'].map((of) => browserdb.whyNotKept(of)), ['this browser has no room left for it',
		'the browser’s own storage gives no answer, which closing the browser and opening it again puts right', 'it is larger than a browser will hold', why]);
	// Told that there is no storage, none is looked for: Node has one of its own.
	const told = [];
	aside.asideStore({ idb: null, store: null, onRefused: (e, of) => told.push(e.title, of) }).put({ text: '{}', title: 'M' });
	const drafts = autosave.draftStore({ idb: null, store: null, tab: null, locks: null });
	const { ok } = await drafts.write({ text: '{}', meta: {} });
	same([told, ok, drafts.hurry({ text: '{}', meta: {} })], [['M', why], false, false]);
});

// --- the page and its files -------------------------------------------------------------

const app = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
/** Whatever a test has no part in: called, read, written to or gone through, it is nothing again. */
const nothing = new Proxy(function () {}, {
	get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : nothing),
	set: () => true, apply: () => nothing, construct: () => nothing,
});
const orNothing = (given) => new Proxy(given, { get: (t, k) => (k in t ? t[k] : nothing) });
/** What of the page a test is about: functions of ../src/ui/app.js, with the names they keep things under. */
const OWN = ['askingToReplace', 'askedToReplace', 'fileToldOf', 'openings', 'filesSeen', 'fileIds', 'asideIds', 'asideNow', 'asideOffer', 'modelSource',
	'setModel', 'leavingModel', 'modelTitle', 'noteModelSource', 'isUnsaved', 'whileOpen', 'nextOpening', 'beginOpening', 'openModelFile', 'openRecent', 'setUpFileDrop',
	'saveToFile', 'saveFile', 'showSavePicker', 'savePicker', 'takeForSaving', 'modelToWrite', 'adoptStamps', 'wasSaved', 'noteSaved', 'renderSaveButton', 'lookAtItsFile',
	'bringBack', 'asideOnlyHere', 'becameOf', 'savedPutAside', 'draftNow', 'draftMeta', 'fileIdOf', 'bringBackDraft', 'leaveLinkAddress', 'clearLinkAddress'];
/** Each of them as it is written there. */
const OF_THE_PAGE = OWN.map((name) => new RegExp(`\\n(?:(?:async )?function ${name}\\([\\s\\S]*?\\n\\}|(?:let|const) ${name}\\b[^\\n]*)`).exec(app)?.[0] ?? '');

/** Of a browser, and so nothing here as well: what another test may have put in its place for a while is not this page's. */
const BROWSER = ['window', 'document', 'location', 'history', 'navigator', 'self', 'requestAnimationFrame'];

/** The page as far as models and their files go: `given` stands in for what these ask of the rest, and what nobody gives is nothing. */
function pageOf(given) {
	const undoStack = new UndoStack();
	const state = orNothing({
		raw: null, results: null, dataFile: null, fileHandle: null, fileStamp: null, savedText: null, opened: null, locked: new Map(), autoRun: false, appSession: orNothing({ mode: 'edit' }),
	});
	const scope = {
		ed, qa, Project, aside, autosave, undoStack, state, ...filesOfPages, $: () => null, UNTITLED: 'Untitled', LARGE_FILE: 2e8, EXAMPLES: [],
		typedNow: () => null, typedText: () => null, typedNote: () => '', typedBack: () => '', viewNow: () => null, modelEditor: {}, sourceWords: () => 'another', slug: (name) => name,
		linksOf: () => [], dataFileFits: () => false, dataFileForOpen: async () => null, engineDirectory: async () => null, engineFor: () => null, handOver: () => null,
		workerAvailable: () => false, isProgramFault: () => false, errorParts: (e) => ({ name: e.name, message: e.message }), modelInHash: () => null,
		modelFileFor: async (name, raw) => ({ name, body: json(raw) }), DATA_FILE: /\.(h5|csv)$/, HDF5_FILE: /\.h5$/,
		readModelFile: async (file) => ({ project: JSON.parse(await file.text()), report: null, bare: true }), notHereYet: () => false, DOMException, ...given,
	};
	const inside = new Proxy(scope, {
		has: (t, k) => typeof k === 'string' && (k in t || BROWSER.includes(k) || !(k in globalThis)),
		get: (t, k) => (k === Symbol.unscopables ? undefined : k in t ? t[k] : nothing),
	});
	const each = OWN.filter((_, i) => OF_THE_PAGE[i]).map((name) => `get ${name}() { return ${name}; }`);
	const page = new Function('scope', `with (scope) { return (() => {${OF_THE_PAGE.join('\n')}\nreturn { ${each.join(', ')} }; })(); }`)(inside);
	return Object.assign(Object.create(page), { state, undoStack });
}

test('what these tests take out of the page is there by its name', () => {
	// Under another name one is nothing to them, and so is whatever these call that is not in OWN.
	same(OWN.filter((_, i) => !OF_THE_PAGE[i]), [], 'not in app.js');
});

test('Save goes on writing into a file that has the model in it and nothing else, whatever the file is called', async () => {
	const { readModelFile } = await import('../src/ui/app.js');
	const text = json({ name: 'Lake', compartments: [{ name: 'Lake' }] });
	const plain = new TextEncoder().encode(text);
	const [packed, archive] = [await gzip(plain), await zip([{ name: 'model.json', bytes: plain }, { name: 'measured.csv', bytes: plain }])];
	const opened = async (name, bytes) => {
		const said = [];
		const page = pageOf({ readModelFile, flash: (t) => said.push(String(t)), showError: (e) => said.push(e.message) });
		const handle = { name };
		await page.openModelFile(new File([bytes], name, { type: name.endsWith('.zip') ? '' : 'application/json' }), { handle });
		same([page.state.raw?.name, said], ['Lake', []], name);
		return page.state.fileHandle === handle;
	};
	for (const [name, bytes, goesOn] of [
		['site.json', plain, true], ['site.JSON', plain, true], ['site.json.gz', packed, true], ['site.json', packed, true],
		['site.zip', archive, false], ['site.json', archive, false], ['site.json.gz', archive, false], ['site.json.zip', archive, false],
		['site.json.bak', plain, false], ['runs.jsonl', plain, false],
	]) same(await opened(name, bytes), goesOn, `${name}, ${bytes === plain ? 'a model' : bytes === packed ? 'a model, compressed' : 'an archive'}: whether Save writes into it`);
});

test('a folder dropped on the page is said to be one, and of two files of one name Save goes on in the one that was opened', async () => {
	const said = [];
	const heard = [];
	const page = pageOf({ $: () => nothing, flash: (t) => said.push(String(t)), showError: (e) => said.push(e.message), window: { addEventListener: (what, fn) => heard.push([what, fn]) } });
	page.setUpFileDrop();
	const unread = async () => { throw new DOMException('it is a folder', 'NotReadableError'); };
	const folder = (name) => ({
		kind: 'file', webkitGetAsEntry: () => ({ isDirectory: true }), getAsFileSystemHandle: async () => ({ kind: 'directory', name }),
		file: { name, slice: () => ({ arrayBuffer: unread }), text: unread },
	});
	const model = (name, from) => ({
		kind: 'file', webkitGetAsEntry: () => ({ isDirectory: false }), getAsFileSystemHandle: async () => ({ kind: 'file', name, from }),
		file: { name, size: 1, lastModified: 1, text: async () => json({ name: from, compartments: [] }) },
	});
	const drop = async (...items) => {
		said.length = 0;
		const dataTransfer = { types: ['Files'], files: items.map((i) => i.file), items: [{ kind: 'string' }, ...items] };
		for (const [what, fn] of heard) if (what === 'drop') fn({ preventDefault() {}, dataTransfer });
		await turns(10);
		return [page.state.raw?.name ?? null, page.state.fileHandle?.from ?? null, ...said];
	};
	same(await drop(folder('2025')), [null, null, '2025 is a folder. Drop the model’s own file.']);
	same(await drop(model('model.json', '2025'), model('model.json', '2026')), ['2025', '2025', 'Opened model.json; a drop takes one file at a time.']);
	const { fileId } = page.draftNow().meta;
	same(await drop(folder('older'), model('model.json', '2026')), ['2026', '2026']);
	assert(fileId != null && fileId !== page.draftNow().meta.fileId, 'their drafts are of one file');
	// Of a drive that is slow to answer, and another model asked for before it does.
	let answer;
	same(await drop({ ...model('slow.json', 'slow'), getAsFileSystemHandle: () => new Promise((resolve) => { answer = resolve; }) }), ['2026', '2026']);
	page.setModel({ name: 'Later', compartments: [] }, { example: 'Later' });
	answer({ kind: 'file', name: 'slow.json' });
	await turns(10);
	same([page.state.raw.name, said], ['Later', ['slow.json was not opened: another model was asked for after it.']]);
});

test('a file that a view cannot draw is open, and the model it replaced put aside; one that cannot be made ready is not opened; either is told of', async () => {
	const said = [];
	let fails = null;
	const raise = (where) => { if (fails === where) throw new RangeError('it will not do'); };
	const models = aside.asideStore({ idb: null, store: null, onRefused: (e, why) => page.asideOnlyHere(e, why) });
	const page = pageOf({
		asideStore: models, showError: (e) => said.push(e), flash: (t) => said.push(t), errorParts: (e, name) => ({ name, message: e.message }),
		renderEditorViews: () => raise('drawn'), ed: { ...ed, autoLayout: (raw) => { raise('ready'); ed.autoLayout(raw); } },
	});
	const open = (name) => page.openModelFile(new File([json({ name, compartments: [] })], `${name}.json`));
	const now = () => [page.state.raw.name, page.undoStack.canUndo, models.list().map((e) => [e.title, e.unsaved]), page.asideOffer?.title ?? null,
		...said.splice(0).map((e) => [e.name, e.message, e.hint])];
	await open('First');
	page.state.raw.description = 'changed';
	page.undoStack.record(page.state.raw, null);
	same(now(), ['First', true, [], null], 'opened, and changed');
	fails = 'ready';
	await open('Second');
	same(now(), ['First', true, [], null, ['Second.json', 'it will not do', 'It was not opened, and the model that was open is as it was.']], 'one that cannot be made ready');
	fails = 'drawn';
	await open('Third');
	same(now(), ['Third', false, [['First', true]], 'First', ['Third.json', 'it will not do', null]], 'one that cannot be drawn');
	// And of one put aside that this browser will not keep, why, in the line that offers it.
	await turns(2);
	assert(page.asideOffer.only === 'this browser is not keeping anything' && app.includes('aside.asideStore({ onRefused: asideOnlyHere })'),
		'a model that goes with its window is not said to');
});

test('the browser is asked for leave to write by Save and to read by a file opened again, and has one dialog for files up at a time', async () => {
	const asked = [];
	const says = (answer) => async ({ mode }) => { asked.push(mode); return answer; };
	const handle = (answer) => ({ queryPermission: says('prompt'), requestPermission: says(answer) });
	same([await files.mayWrite(handle('granted')), ...asked.splice(0)], [true, 'readwrite', 'readwrite']);
	same([await files.mayRead(handle('denied')), ...asked.splice(0)], [false, 'read', 'read']);
	const one = { modified: 1, size: 2 };
	const since = [[files.NOT_KNOWN, one], [one, { ...one }], [one, { ...one, size: 3 }], [one, null]].map((two) => files.movedOn(...two));
	same(since, [true, false, true, false], 'written by somebody else');
	let close;
	const first = files.oneFileDialog(() => new Promise((resolve, reject) => { close = reject; }));
	const refused = (dialog) => dialog.then(() => null, (e) => e.name);
	same(await refused(files.oneFileDialog(async () => 'a second one')), 'AbortError');
	close(new DOMException('closed', 'NotFoundError'));
	same([await refused(first), await files.oneFileDialog(async () => 'the next')], ['NotFoundError', 'the next']);
});

test('of the files opened lately the browser keeps those that are on the list and no other, each once', async () => {
	const idb = fakeIdb();
	idb.clone = (v) => ({ ...v });
	const r = chance(9);
	const pick = picker(r);
	const windows = [recentFiles({ idb }), recentFiles({ idb })];
	const file = (k) => ({ k, name: 'model.json', isSameEntry: async (other) => other.k === k });
	let list = [];
	for (let i = 0; i < 60; i++) {
		const recent = pick(windows);
		await recent.load();
		same(recent.list().map((e) => recent.handle(e.id).k), list, 'on the list');
		const off = r() < 0.2 ? pick(list) : null;
		const k = off ?? Math.floor(r() * 14);
		if (off == null) await recent.note({ handle: file(k), name: 'model.json' });
		else await recent.drop(recent.list()[list.indexOf(off)].id);
		list = [...(off == null ? [k] : []), ...list.filter((x) => x !== k)].slice(0, MOST_RECENT);
		same([...idb.databases.get('kompartment.recent').get('files').rows.values()].sort((a, b) => b.at - a.at).map((e) => e.handle.k), list, 'kept');
	}
});

test('the address lets go of a link’s model once another is on the screen, the site’s own page with it, and of nothing else', () => {
	const model = (name) => ({ name, compartments: [] });
	/** A window at an address, within another or on its own; one of another origin raises when it is asked. */
	const at = (url, parent = null) => {
		const location = new URL(url);
		const w = { location, history: { state: null, replaceState: (_, __, to) => { location.href = new URL(to, location).href; } } };
		w.parent = parent ?? w;
		return w;
	};
	const elsewhere = { get location() { throw new DOMException('of another origin', 'SecurityError'); } };
	const [tool, site] = ['https://kvotab.se/kompartment/index.html?tab=build', 'https://kvotab.se/kompartment.html?theme=dark'];
	const save = (page) => page.noteSaved({ name: 'a.json', getFile: async () => ({}) }, page.undoStack.cur);
	const replace = (page) => page.setModel(model('Other'), { label: 'b.json' });
	const edit = (page) => page.leaveLinkAddress();
	for (const [where, frame] of [['on its own', () => null], ['in the site’s page', () => at(`${site}#m=abc`)], ['in a page of another origin', () => elsewhere]]) {
		for (const [what, ...does] of [['edited', edit], ['saved, and then edited', save, edit], ['replaced by another', replace], ['saved, and then replaced', save, replace]]) {
			const parent = frame();
			const w = at(`${tool}#m=abc`, parent);
			const page = pageOf({ window: w, location: w.location, history: w.history, modelInHash, asideStore: aside.asideStore({ idb: null, store: null }), draftKeeper: { note() {} } });
			const [whole, less] = [[tool, site], [`${tool}#m=abc`, `${site}#m=abc`]].map((all) => (parent && parent !== elsewhere ? all : all.slice(0, 1))).reverse();
			const now = () => [w.location.href, ...(whole.length > 1 ? [parent.location.href] : [])];
			page.setModel(model('Linked'), { label: 'Linked', link: true });
			for (const [k, step] of does.entries()) {
				same(now(), whole, `${where}, before it is ${what}`);
				step(page);
				if (k === does.length - 1) same(now(), less, `${where}, ${what}`);
			}
		}
	}
	// A section of the Help in the address is no model.
	const w = at(`${tool}#the-keys`);
	pageOf({ window: w, location: w.location, history: w.history, modelInHash }).setModel(model('Other'), { label: 'b.json' });
	same(w.location.href, `${tool}#the-keys`);
});

test('a model replaced while its file is written is known to be in it, put aside or back on the screen, and the one opened meanwhile keeps its own file', async () => {
	for (const [what, { saves = 1, back = false, refused = false }] of [['put aside', {}], ['saved twice, and put aside', { saves: 2 }], ['put aside, and refused', { refused: true }],
		['back on the screen', { back: true }], ['saved twice, and back on the screen', { saves: 2, back: true }]]) {
		const said = [];
		const writes = [];
		const file = (name) => {
			const now = { name, lastModified: 1, size: 1 };
			const to = { write: async (text) => { now.size = text.length; }, close: async () => { now.lastModified += 1; } };
			return {
				name, getFile: async () => ({ ...now }),
				createWritable: () => new Promise((resolve, reject) => { writes.push(() => (refused ? reject(new DOMException('no', 'NotAllowedError')) : resolve(to))); }),
			};
		};
		const models = aside.asideStore({ idb: null, store: null });
		const page = pageOf({
			asideStore: models, flash: (t) => said.push(t), askYes: async () => { said.push('asks'); return false; }, draftKeeper: { note() {}, keep: async () => true },
			window: { showSaveFilePicker: async () => { throw new DOMException('closed', 'AbortError'); } },
		});
		const { state } = page;
		const save = async () => { page.saveToFile().catch((e) => said.push(e.stack)); await turns(3); };
		const open = async (name, handle) => { page.setModel({ name, compartments: [] }, { label: handle.name, file: { handle, stamp: await files.stampNow(handle) } }); };
		const [a, b] = [file('a.json'), file('b.json')];
		await open('A', a);
		state.raw.description = 'changed';
		page.undoStack.record(state.raw, null);
		for (let k = 0; k < saves; k++) await save();
		await open('B', b);
		if (back) page.bringBack(models.list()[0].id);
		said.length = 0;
		for (const end of writes) { end(); await turns(3); }
		const [own] = models.list();
		assert(said.length === (refused ? 1 : saves) && said.every((t) => t.startsWith(refused ? 'a.json could not be written to' : 'Saved a.json.')), `${what}: it says ${json(said)}`);
		if (!back) {
			same([state.raw.name, page.isUnsaved(), state.fileHandle?.name], ['B', false, 'b.json'], `${what}: the one on the screen`);
			page.bringBack(own.id);
		}
		same([state.raw.name, page.isUnsaved(), state.fileHandle?.name, state.fileStamp?.modified], ['A', refused, 'a.json', refused ? 1 : 1 + saves], what);
		// Of a file that nobody has looked at since it was written it is not known what it holds, and is asked.
		page.setModel({ name: 'A', compartments: [] }, { label: 'a.json', file: { handle: a } });
		said.length = 0;
		await save();
		same(said, ['asks', 'a.json was left as it is.']);
	}
});

/** A turn of the program: everything that waits for nothing else has gone on by the next. */
const turn = () => new Promise((resolve) => { setImmediate(resolve); });
/** What was changed in a model, in the order it was: each change is a word of its description. */
const changes = (text) => JSON.parse(text).description ?? '';

/** An hour with models and files by chance: edited, saved, replaced and brought back, on a slow disk that refuses at times and that another program writes to. */
async function anHour(seed, n) {
	const r = chance(seed);
	const pick = picker(r);
	const log = [];
	const wrong = [];
	const see = (ok, what) => { if (!ok) wrong.push(`hour ${seed}: ${what}\n  ${log.slice(-9).join('\n  ')}`); };
	let busy = 0;
	const slowly = async () => { busy += 1; for (let k = Math.floor(r() * 4); k > 0; k--) await turn(); busy -= 1; };
	let words = 0;
	const word = () => `e${words += 1}`;

	// The disk, and the browser's ways to a file on it.
	const disk = new Map();
	const write = (name, text) => { disk.set(name, { text, modified: words += 1 }); };
	const model = (description) => ({ name: `M${description}`, description, compartments: [] });
	const refuses = { on: false };
	let consent = false;
	/** What was asked for last: a model, or a file and the model that was in it when it was read. */
	let asked = {};
	const handleOf = (name, chosen = false) => ({
		kind: 'file', name,
		async getFile() {
			await slowly();
			const { text, modified } = disk.get(name);
			return { name, lastModified: modified, size: text.length, text: async () => { await slowly(); if (asked.file === name) asked.model = changes(text); return text; } };
		},
		async createWritable() {
			await slowly();
			if (refuses.on && r() < 0.7) { n.refused += 1; refuses.told = name; throw new DOMException('no', 'NotAllowedError'); }
			let text = '';
			return {
				async write(body) { await slowly(); text = body; },
				async close() {
					await slowly();
					const was = disk.has(name) ? changes(disk.get(name).text) : '';
					see(chosen || consent || changes(text).startsWith(was), `${name} held ${was}, and ${changes(text)} is written over it unasked`);
					write(name, text);
					log.push(`${name} is written: ${changes(text)}`);
					n.written += 1;
				},
			};
		},
	});
	for (const name of ['a.json', 'b.json']) write(name, json(model(word())));

	// What the page asks, one question at a time and one of the browser's dialogs.
	const up = new Set();
	const inTurn = async (what, answer) => {
		see(!up.has(what), `${what}, over one that waits for an answer`);
		up.add(what);
		await slowly();
		await slowly();
		up.delete(what);
		return answer();
	};
	const tell = (text) => {
		log.push(`it says: ${text}`);
		if (refuses.told) see(text.includes(refuses.told), `${refuses.told} refused, and it is not named`);
		refuses.told = null;
	};
	const button = { classList: { toggle: (_, on) => { button.unsaved = on; } } };
	const models = aside.asideStore({ idb: null, store: null, onRefused() {} });
	/** By the id of one put aside: what was changed in it. */
	const left = new Map();
	const put = (one) => { const e = models.put(one); left.set(e.id, changes(one.text)); return e; };
	const page = pageOf({
		$: (which) => (which === '#save' ? button : null), asideStore: { ...models, put }, draftKeeper: { note() {}, keep: async () => true },
		flash: (e) => tell(String(e?.message ?? e)), showError: (e) => tell(`${e.message} ${e.hint ?? ''}`),
		download: () => see(false, 'it is downloaded, behind a dialog that is open'),
		recent: { note() {}, handle: (name) => handleOf(name), drop: async () => {} },
		askYes: () => inTurn('a question', () => { n.asked += 1; const yes = r() < 0.5; consent ||= yes; log.push(`asked whether to replace it: ${yes}`); return yes; }),
		window: {
			showSaveFilePicker: async () => {
				if (up.has('a dialog')) throw new DOMException('There is one already.', 'NotAllowedError');
				return inTurn('a dialog', () => {
					if (r() < 0.3) throw new DOMException('closed', 'AbortError');
					n.chosen += 1;
					return handleOf(pick(['a.json', 'b.json', 'c.json']), true);
				});
			},
		},
	});
	const { state } = page;
	let saving = 0;
	const save = () => { saving += 1; page.saveToFile().catch((e) => see(false, e.stack)).finally(() => { saving -= 1; }); };
	const quiet = async () => { for (let still = 0; still < 6; still++) { await turn(); if (saving || busy) still = 0; } };
	const begin = () => { asked = { model: word() }; page.setModel(model(asked.model), { label: 'New model', blank: true }); };
	begin();
	/** Whether what is said of a model and its file is so, for as long as the file is as this page last read or wrote it. */
	const isSo = (mine, unsaved, handle, stamp) => {
		const held = handle && disk.get(handle.name);
		if (!held || !stamp || files.movedOn(stamp, { modified: held.modified, size: held.text.length })) return;
		see(unsaved === (mine !== changes(held.text)), `${mine} is said ${unsaved ? 'not ' : ''}to be in ${handle.name}, which holds ${changes(held.text)}`);
	};

	for (let step = 0; step < 30 && !wrong.length; step++) {
		const x = r();
		if (x < 0.3) {
			state.raw.description += ` ${words += 1}`;
			page.undoStack.record(state.raw, null);
			page.renderSaveButton();
			log.push(`changed: ${state.raw.description}`);
		} else if (x < 0.5) {
			if (saving) continue;
			log.push(`saved, of ${state.fileHandle?.name ?? 'no file'}: ${state.raw.description}`);
			consent = false;
			save();
			// The key again, before the first is done with: at times where something is asked.
			if (r() < 0.5) {
				const [mine, soon] = [state.opened, r() < 0.5 ? Infinity : r() * 5];
				for (let k = 0; k < soon && saving && !up.size; k++) await turn();
				if (saving && state.opened === mine) save();
			}
		} else if (x < 0.62) {
			const name = pick([...disk.keys()]);
			asked = { file: name };
			log.push(`opened ${name}: ${changes(disk.get(name).text)}`);
			page.openRecent(name).catch((e) => see(false, e.stack));
			await (r() < 0.5 ? quiet() : turn());
		} else if (x < 0.68) { begin(); log.push('a new one'); } else if (x < 0.78) {
			// Also before a save of it has ended.
			if (!saving) await quiet();
			const e = pick(models.list());
			if (!e) continue;
			page.bringBack(e.id);
			asked = { model: state.raw.description };
			log.push(`brought back: ${asked.model}`);
		} else if (x < 0.86) {
			await quiet();
			const name = pick([...disk.keys()]);
			write(name, json(model(word())));
			log.push(`another program writes ${name}`);
		} else if (x < 0.9) refuses.on = !refuses.on;
		else {
			await quiet();
			see(state.raw.description.startsWith(asked.model), `${asked.model} was asked for last, and ${state.raw.description} is on the screen`);
			await page.lookAtItsFile();
			const file = state.fileHandle && disk.get(state.fileHandle.name);
			see(!file || page.isUnsaved() || changes(file.text) === state.raw.description,
				`${state.raw.description} is said to be in ${state.fileHandle?.name}, which another program has written`);
			see(button.textContent === (file ? 'Save' : 'Save…') && button.unsaved === page.isUnsaved(), `the button says ${button.textContent}`);
			isSo(state.raw.description, page.isUnsaved(), state.fileHandle, state.fileStamp);
			for (const { id, unsaved, handle, stamp } of models.list()) { isSo(left.get(id), unsaved, handle, stamp); n.aside += 1; }
			n.looked += 1;
		}
		if (r() < 0.6) await turn();
	}
	await quiet();
	assert(!wrong.length, wrong[0]);
}

test('whatever comes in between, Save writes over nothing it has not read, unasked, and the page knows which model is in which file', async () => {
	const n = { written: 0, chosen: 0, asked: 0, refused: 0, aside: 0, looked: 0 };
	for (let seed = 301; seed <= 350; seed++) await anHour(seed, n);
	assert(n.written > 100 && n.chosen > 50 && n.asked > 20 && n.refused > 30 && n.looked > 100, `chance has met too little: ${json(n)}`);
});

/** Visits of a browser one after the other: models are changed, replaced and brought back, some cannot be drawn, and the window is closed or crashes in the middle of anything. */
async function visits(world, n) {
	const r = chance(world);
	const pick = picker(r);
	const [idb, store, tab] = [fakeIdb(), storage(pick([Infinity, Infinity, 900, 200])), storage()];
	// None has to go for being the oldest.
	const most = 99;
	let words = 0;
	const word = () => `e${words += 1}`;
	const log = [];
	/** What the next visit is to find, by the first change of each model: the changes in it, at the least. */
	let due = new Map();
	for (let visit = 1; visit <= 5; visit++) {
		const about = (what) => `world ${world}, visit ${visit}: ${what}\n  ${log.slice(-9).join('\n  ')}`;
		const gone = { on: false };
		const { clock, pass } = timer();
		// A page that has crashed asks for nothing more.
		const still = (fn) => (...a) => { if (gone.on) throw new Error('gone'); return fn(...a); };
		const here = { open: still(idb.open) };
		const beside = { ...store, get length() { return store.length; }, setItem: still(store.setItem), removeItem: still(store.removeItem) };
		const leaves = new EventTarget();
		const drafts = autosave.draftStore({ idb: here, store: beside, tab, locks: null, id: `page-${visit}`, page: leaves });
		idb.refuses = null;
		const listed = (await nextVisit(idb, store, most)).map((e) => changes(e.text));
		const { own, left } = await drafts.look();
		const offered = await Promise.all([own, ...left].filter(Boolean).map(async (d) => ({ d, is: changes(await drafts.read(d.id)) })));
		for (const [first, all] of due) {
			assert([...listed, ...offered.map((o) => o.is)].some((is) => is.startsWith(all)),
				about(`${first} is lost: ${all} was to be there, and there are ${json(listed)} put aside and ${json(offered.map((o) => o.is))} as drafts`));
			n.found += 1;
		}
		if (visit === 5) break;

		const told = new Set();
		const models = aside.asideStore({ idb: here, store: beside, most, page: leaves, onRefused: ({ id }) => told.add(id) });
		await models.load();
		if (r() < 0.2) idb.refuses = 'QuotaExceededError';
		const keeper = autosave.autosaver({ drafts, clock, take: () => page.draftNow(), onRefused: () => told.add(page.state.opened) });
		const page = pageOf({
			drafts, draftKeeper: keeper, asideStore: models, draftsLeft: [], flash() {}, showError() {},
			renderEditorViews: () => { if (r() < 0.2) throw new Error('it cannot be drawn'); },
		});
		const { state } = page;
		/** Every change of the model on the screen, by when it was made; what it had as it came was kept before. */
		let made = [];
		let leaving = null;
		/** And what its draft has of it at the least. */
		let drafted = null;
		const olderThan = (ms) => made.filter((m) => m.at <= clock.now() - ms).at(-1)?.is;
		const came = (kept) => { leaving = made.at(-1)?.is; drafted = olderThan(10000); made = [{ at: kept ? -Infinity : Infinity, is: state.raw.description }]; };
		const drawn = (fn) => { try { fn(); } catch (e) { if (e.message !== 'it cannot be drawn') throw e; } };
		const open = () => {
			drawn(() => page.setModel({ name: 'M', description: word(), compartments: [] }, pick([{ label: 'New model', blank: true }, { label: 'a.json' }])));
			came(false);
			log.push(`opened ${state.raw.description}`);
		};
		open();
		const back = r() < 0.6 ? pick(offered) : null;
		if (back) {
			await page.bringBackDraft(back.d).catch((e) => assert(e.message === 'it cannot be drawn', e.stack));
			came(true);
			log.push(`restored ${back.is}${idb.refuses ? ', and the database refuses' : ''}`);
		}
		const restored = back && state.opened;
		for (let step = 0; step < 9; step++) {
			const x = r();
			leaving = null;
			if (x < 0.5) {
				state.raw.description += ` ${words += 1}`;
				page.undoStack.record(state.raw, null);
				keeper.note();
				made.push({ at: clock.now(), is: state.raw.description });
				log.push(`changed at ${Math.round(clock.now())} ms: ${state.raw.description}`);
			} else if (x < 0.7) open();
			else if (x < 0.9) {
				const e = pick(models.list());
				if (e) {
					drawn(() => page.bringBack(e.id));
					came(!told.has(e.id));
					n.back += 1;
					log.push(`brought back ${state.raw.description}${told.has(e.id) ? ', which was in the window only' : ''}`);
				}
			} else { idb.refuses = idb.refuses ? null : 'QuotaExceededError'; log.push(`the database ${idb.refuses ? 'refuses' : 'takes them again'}`); }
			// It may end here, in the middle of what this has begun; else that is over before the time goes on.
			if (step > 5 && r() < 0.3) break;
			leaving = null;
			await turns(12);
			await pass(r() * 6000);
			// The next may come while what was due is being written.
			if (r() < 0.7) await turns(12);
		}
		await pass(0);
		// Closed, a page still writes what it can; of one that crashes the last ten seconds may go.
		const closed = r() < 0.5 && !(idb.refuses && store.room < Infinity);
		const kept = closed ? state.raw.description : olderThan(10000);
		// The model put aside at this moment goes beside the database then, or where there is no room keeps its draft.
		let room = true;
		if (closed) {
			leaves.dispatchEvent(new Event('pagehide'));
			room = models.hurry();
			keeper.flush({ apart: !room });
		}
		log.push(`${closed ? 'closed' : 'crashed'} at ${Math.round(clock.now())} ms with ${state.raw.description}, put aside ${models.list().map((e) => (told.has(e.id) ? '(told)' : 'one'))}`);
		due = new Map();
		// A model with no change but its first is as it was opened: of a file, or a new one.
		const expect = (is) => { if (is?.includes(' ')) due.set(is.split(' ')[0], is); };
		for (const o of offered) if (o !== back) expect(o.is);
		// One that is being put aside as the page crashes, in a database that refuses it, goes with the page.
		for (const { id } of models.list()) {
			const is = changes(models.take(id).text);
			if (told.has(id)) continue;
			if (is !== leaving) expect(is);
			else if (closed) { expect(room ? is : drafted); n.atOnce += 1; } else if (!idb.refuses) expect(is);
		}
		// The draft it was restored from stays, where this page has none of it.
		if (!told.has(state.opened)) expect(kept); else if (state.opened === restored) expect(back.is);
		n[closed ? 'closed' : 'crashed'] += 1;
		gone.on = true;
		for (const c of idb.connections) c.closed = true;
		await turns(12);
	}
}

test('no model that was changed, put aside or brought back is gone at the next visit, however the last one ended, unless it was said to be', async () => {
	const n = { found: 0, back: 0, closed: 0, crashed: 0, atOnce: 0 };
	await Promise.all(Array.from({ length: 40 }, (_, i) => visits(501 + i, n)));
	// What this page cannot keep stays where it was, and what it has is not kept twice.
	for (const kept of [true, false]) {
		const idb = fakeIdb();
		const models = aside.asideStore({ idb, store: null });
		const { id } = models.put({ text: json({ name: 'M', compartments: [] }), title: 'M' });
		pageOf({ asideStore: models, draftKeeper: { note() {}, keep: async () => kept } }).bringBack(id);
		await turns();
		same((await nextVisit(idb, null)).length, kept ? 0 : 1, `brought back, and ${kept ? '' : 'not '}kept: at the next visit`);
	}
	assert(n.found > 200 && n.back > 60 && n.closed > 40 && n.crashed > 40 && n.atOnce > 5, `chance has met too little: ${json(n)}`);
});

test('a model replaced as the window is closed is there at the next visit: put aside where there is room for it, and else as the draft it had', async () => {
	const handle = { name: 'a.json' };
	for (const [what, room, waits] of [['small', Infinity, 0], ['small, and the browser is a while about it', Infinity, 3], ['larger than there is room for', 700, 0]]) {
		const [idb, store, tab, leaves] = [fakeIdb(), storage(room), storage(), new EventTarget()];
		const drafts = autosave.draftStore({ idb, store, tab, locks: null, id: 'page-1', page: leaves });
		const models = aside.asideStore({ idb, store, page: leaves });
		await drafts.look();
		await models.load();
		const page = pageOf({ asideStore: models, drafts, draftsLeft: [], flash() {}, showError() {} });
		const keeper = autosave.autosaver({ drafts, take: () => page.draftNow() });
		const work = { name: 'An afternoon', compartments: [], description: 'x'.repeat(room < Infinity ? 600 : 6) };
		page.setModel(structuredClone(work), { label: 'a.json', file: { handle, stamp: { size: 1, modified: 1 } } });
		page.state.raw.comment = 'changed';
		page.undoStack.record(page.state.raw, null);
		keeper.note();
		await keeper.now();
		await turns(12);
		// Another in its place, and the window closed in the same moment, or before the browser has written it.
		const was = idb.transactions.length;
		page.setModel({ name: 'B', compartments: [] }, { label: 'b.json' });
		assert(idb.transactions.length > was, `${what}: it is not begun to be written before the next is drawn`);
		keeper.note();
		await turns(waits);
		leaves.dispatchEvent(new Event('pagehide'));
		// Safari keeps every other page waiting for what is left under way.
		assert(waits || idb.transactions.slice(was).every((t) => t.aborted), `${what}: what is being written as the page goes is not taken back`);
		const all = models.hurry();
		same(all, room === Infinity, `${what}: whether every model is kept`);
		keeper.flush({ apart: !all });
		// The next page of this window, while that one is kept to go back to.
		const there = await nextVisit(idb, store);
		const next = storage();
		for (const [k, v] of store.held) next.setItem(k, v);
		const { own, left } = await autosave.draftStore({ idb, store: next, tab, locks: null, id: 'page-2', page: new EventTarget() }).look();
		same([there.map((e) => [e.title, e.unsaved]), own?.meta.title, left.map((d) => d.meta.title)],
			room === Infinity ? [[['An afternoon', true]], 'B', []] : [[], 'B', ['An afternoon']], `${what}: put aside, this window’s draft, and others`);
		// Gone back to, that page writes what was taken back, and lets go of what it left beside the database.
		leaves.dispatchEvent(new Event('pageshow'));
		keeper.note();
		await keeper.now();
		await turns();
		same([...store.held.keys()], [], `${what}: beside the database when the page is back`);
		const [kept] = await nextVisit(idb, store);
		same([kept?.title, kept?.handle?.name], ['An afternoon', 'a.json'], `${what}: put aside, when the page is back`);
	}
	// Written after all as the page went, the database has the file that it was in, which what is beside it cannot say.
	const [idb, store, leaves] = [fakeIdb(), storage(), new EventTarget()];
	const models = aside.asideStore({ idb, store, page: leaves });
	await models.load();
	models.put({ text: json({ name: 'M', compartments: [] }), title: 'M', handle, stamp: { size: 1, modified: 1 } });
	models.hurry();
	// As it stands when the page has gone: nobody there hears that the database took it.
	const beside = storage();
	for (const [k, v] of store.held) beside.setItem(k, v);
	assert(beside.held.size === 1, 'nothing is put beside the database');
	await turns(3);
	const [e] = await nextVisit(idb, beside);
	same([e.handle?.name, e.stamp?.modified, 'filed' in e], ['a.json', 1, false], 'the file of one that is in both');
});

test('Save pressed again while it is asked whether to replace the file is no second question, however slowly the drive answers', async () => {
	for (const yes of [true, false]) {
		const said = [];
		const looks = [];
		let slow = false;
		let answer = null;
		const file = { text: json({ name: 'M', compartments: [] }), modified: 1 };
		const handle = {
			name: 'a.json', kind: 'file',
			async getFile() {
				if (slow) await new Promise((resolve) => { looks.push(resolve); });
				return { name: 'a.json', lastModified: file.modified, size: file.text.length, text: async () => file.text };
			},
			async createWritable() { let body; return { write: async (x) => { body = x; }, close: async () => { file.text = body; file.modified += 1; } }; },
		};
		const page = pageOf({
			flash: (t) => said.push(String(t)), showError: (e) => said.push(e.message), draftKeeper: { note() {} }, asideStore: { list: () => [], put: () => ({}) },
			askYes: () => { said.push('asks'); return new Promise((resolve) => { answer = resolve; }); }, recent: { note() {}, handle: () => handle },
		});
		await page.openRecent('a.json');
		await turns(3);
		page.state.raw.description = 'changed here';
		page.undoStack.record(page.state.raw, null);
		Object.assign(file, { text: '{"name":"of another program"}', modified: 50 });
		// Both pressed before the drive has answered; the answer to the second comes when the question has been put, and answered.
		slow = true;
		page.saveToFile();
		page.saveToFile();
		await turns(3);
		looks.shift()();
		await turns(3);
		same(said.filter((t) => t === 'asks').length, 1, 'what is asked');
		// And pressed once more while it is up.
		page.saveToFile();
		await turns(3);
		slow = false;
		answer(yes);
		await turns(3);
		for (const go of looks.splice(0)) go();
		await turns(3);
		// Replaced, the file has nothing of another program for the second to ask about: it is written once more.
		same(said, yes ? ['asks', 'Saved a.json.', 'Saved a.json.'] : ['asks', 'a.json was left as it is.'], yes ? 'replaced' : 'left as it is');
		same(JSON.parse(file.text).description, yes ? 'changed here' : undefined, 'the file');
		// Asked for anew, it is asked anew, or there is nothing to ask.
		said.length = 0;
		page.saveToFile();
		await turns(3);
		same(said, yes ? ['Saved a.json.'] : ['asks'], 'the next Save');
		answer(false);
		await turns(3);
	}
});

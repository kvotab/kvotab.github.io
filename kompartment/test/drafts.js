/**
 * Work that is in no file yet: the draft every open window keeps, and the
 * browser's database it is kept in (../src/ui/autosave.js,
 * ../src/ui/browserdb.js, ../src/ui/filehandles.js).
 *
 *   node test/run.js "^drafts"      the part the suite runs
 *
 * What a browser does with it -- a reload, a window closed, one that crashed, a
 * nine-megabyte model -- is in
 * resources/tests/site/test-chrome-kompartment-drafts.py. Here the parts are
 * held to what they promise on stand-ins that can be made to fail as a browser
 * does: a quota spent, a connection closed under the page, a handle that is
 * refused, a page with no locks, a database that never answers, and a page that
 * goes in the middle of a write.
 */

import { browserDatabase, NO_ANSWER } from '../src/ui/browserdb.js';
import {
	autosaver, draft, draftStore, keep, MOST, MOST_LEFT,
} from '../src/ui/autosave.js';
import {
	chooseFile, droppedHandles, mayWrite, movedOn, stampNow, stampOf, turnAt, writesBack,
} from '../src/ui/filehandles.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`drafts: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const later = (ms = 0) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** As much of IndexedDB as is asked of it: stores by name, answers a turn later, and the ways it fails. */
export function fakeIdb() {
	const databases = new Map();
	const idb = {
		databases,
		opened: 0,
		/** How a browser copies what it is handed and hands back. */
		clone: (v) => structuredClone(v),
		/** Set to a name: every write fails so. */
		refuses: null,
		/** Set, nothing asked from then on is ever answered: neither a transaction nor, at `'open'`, the opening. */
		silent: false,
		/** Every transaction made, in order. */
		transactions: [],
		/** The connections made, which a browser may close. */
		connections: [],
		open(name) {
			const req = {};
			idb.opened += 1;
			if (idb.silent === 'open') return req;
			queueMicrotask(() => {
				const isNew = !databases.has(name);
				if (isNew) databases.set(name, new Map());
				const stores = databases.get(name);
				const db = {
					closed: false,
					createObjectStore: (s, o = {}) => { stores.set(s, { keyPath: o.keyPath ?? null, rows: new Map() }); },
					close() { db.closed = true; },
					transaction(names, mode) {
						if (db.closed) throw new DOMException('The connection is closed.', 'InvalidStateError');
						const tx = { mode, error: null, aborted: false, committed: false };
						idb.transactions.push(tx);
						const quiet = idb.silent;
						const undo = [];
						let turns = 0;
						const ask = (fn) => {
							const r = {};
							turns += 1;
							setTimeout(() => {
								if (tx.aborted || quiet) return;
								r.result = fn();
								r.onsuccess?.();
								turns -= 1;
							}, 0);
							return r;
						};
						const settle = () => {
							if (tx.aborted) { tx.onabort?.(); return; }
							if (quiet) return;
							if (turns > 0) { setTimeout(settle, 0); return; }
							tx.oncomplete?.();
						};
						tx.abort = () => { tx.aborted = true; for (const back of undo.reverse()) back(); };
						tx.commit = () => { tx.committed = true; };
						tx.objectStore = (s) => {
							const store = stores.get(s);
							const write = (fn) => {
								if (mode !== 'readwrite') throw new DOMException('read only', 'ReadOnlyError');
								if (idb.refuses) {
									tx.error = new DOMException('refused', idb.refuses);
									tx.aborted = true;
									for (const back of undo.reverse()) back();
									return {};
								}
								return ask(fn);
							};
							return {
								get: (key) => ask(() => idb.clone(store.rows.get(key))),
								getAll: () => ask(() => [...store.rows.values()].map((v) => idb.clone(v))),
								put: (value, key) => {
									// As a browser clones what it is handed: a function in it is refused at once.
									const copy = idb.clone(value);
									const at = store.keyPath ? copy[store.keyPath] : key;
									const was = store.rows.get(at);
									const had = store.rows.has(at);
									undo.push(() => { if (had) store.rows.set(at, was); else store.rows.delete(at); });
									return write(() => { store.rows.set(at, copy); return at; });
								},
								delete: (key) => write(() => { store.rows.delete(key); }),
								clear: () => write(() => { store.rows.clear(); }),
							};
						};
						setTimeout(settle, 0);
						return tx;
					},
				};
				idb.connections.push(db);
				req.result = db;
				if (isNew) req.onupgradeneeded?.({ oldVersion: 0 });
				req.onsuccess?.();
			});
			return req;
		},
	};
	return idb;
}

/** `localStorage` or `sessionStorage`, with room for `most` characters. */
function fakeStorage(most = Infinity) {
	const held = new Map();
	return {
		held,
		get length() { return held.size; },
		key: (i) => [...held.keys()][i] ?? null,
		getItem: (k) => held.get(k) ?? null,
		setItem(k, v) {
			const others = [...held].reduce((n, [key, text]) => n + (key === k ? 0 : text.length), 0);
			if (others + String(v).length > most) throw new DOMException('full', 'QuotaExceededError');
			held.set(k, String(v));
		},
		removeItem: (k) => { held.delete(k); },
	};
}

/** The browser's locks: held until what holds them is over. */
function fakeLocks() {
	const held = new Set();
	return {
		held,
		async request(name, fn) {
			held.add(name);
			try { return await fn({ name }); } finally { held.delete(name); }
		},
		query: async () => ({ held: [...held].map((name) => ({ name })), pending: [] }),
	};
}

/** A browser with windows: each `page` is one opened in a window, `tab` what the window keeps. */
function fakeBrowser() {
	const idb = fakeIdb();
	const store = fakeStorage();
	const locks = fakeLocks();
	let n = 0;
	return {
		idb, store, locks,
		page(tab = fakeStorage(), more = {}) {
			const made = draftStore({ idb, store, tab, locks, id: `page-${++n}`, ...more });
			made.hold();
			return made;
		},
		about: () => [...(idb.databases.get('kompartment.drafts')?.get('about')?.rows.values() ?? [])],
		models: () => [...(idb.databases.get('kompartment.drafts')?.get('models')?.rows.keys() ?? [])],
	};
}

const modelText = (name, more = {}) => JSON.stringify({ name, compartments: [{ name: 'A', initial: '1' }], ...more });
const meta = (title, more = {}) => ({ title, label: title, edited: true, unsaved: true, ...more });

test('each window has its own, offered again to the window it was in and to no other while it is open', async () => {
	const b = fakeBrowser();
	const tabs = [fakeStorage(), fakeStorage()];
	const one = b.page(tabs[0]);
	const two = b.page(tabs[1]);
	assert((await one.write({ text: modelText('One'), meta: meta('One') })).ok, 'the first was not written');
	assert((await two.write({ text: modelText('Two'), meta: meta('Two') })).ok, 'the second was not written');
	assert(b.about().length === 2, `one draft is written over the other: ${JSON.stringify(b.about())}`);
	// Again, in place of itself.
	await later(2);
	await one.write({ text: modelText('One again'), meta: meta('One again') });
	assert(b.about().length === 2 && b.about().some((d) => d.meta.title === 'One again'), JSON.stringify(b.about()));

	// A third window finds nothing: both are open.
	const three = b.page();
	let found = await three.look();
	assert(found.own === null && !found.left.length, `an open window's is offered: ${JSON.stringify(found)}`);

	// The first loaded again: another page in the same window.
	one.release();
	const oneAgain = b.page(tabs[0]);
	found = await oneAgain.look();
	assert(found.own?.meta.title === 'One again' && !found.own.open && !found.left.length, JSON.stringify(found));
	assert(found.own.bytes === modelText('One again').length, 'the size is not the model’s');
	assert(await oneAgain.read(found.own.id) === modelText('One again'), 'the model in it is another');
	// What it opens meanwhile writes over nothing.
	await oneAgain.write({ text: modelText('Something new'), meta: meta('Something new') });
	assert(b.about().length === 3 && (await oneAgain.read(found.own.id)) === modelText('One again'), 'the draft on offer was written over');

	// Closed: whichever window opens next finds both, the newest first.
	two.release();
	found = await b.page().look();
	assert(found.own === null && found.left.map((d) => d.meta.title).join() === 'One again,Two', found.left.map((d) => d.meta.title).join());
	// Said to have been offered, they are not offered by another -- and are there still.
	await three.offered(...found.left.map((d) => d.id));
	found = await b.page().look();
	assert(found.left.length === 2 && found.left.every((d) => d.offered), JSON.stringify(found.left));

	// A window copied, which has the same `sessionStorage`: it is told that the page is still open.
	const copy = b.page(tabs[0]);
	found = await copy.look();
	assert(found.own?.meta.title === 'Something new' && found.own.open === true, JSON.stringify(found.own));
});

test('restored, a draft is the new page’s, and the one it came from goes with the first writing and not before', async () => {
	const b = fakeBrowser();
	const tab = fakeStorage();
	const before = b.page(tab);
	await before.write({ text: modelText('Mine'), meta: meta('Mine') });
	before.release();
	const page = b.page(tab);
	const { own } = await page.look();
	page.takeOver(own.id);
	assert(b.about().length === 1 && b.about()[0].id === own.id, 'the old one went before there was another');
	await page.write({ text: modelText('Mine'), meta: meta('Mine') });
	assert(b.about().length === 1 && b.about()[0].id === page.id && b.models().join() === page.id, JSON.stringify(b.about()));
	// Let go of, both halves go.
	await page.remove(page.id);
	assert(!b.about().length && !b.models().length, 'something of it is left');
});

test('what changed as the page went is found by the next, and leaves localStorage free', async () => {
	const b = fakeBrowser();
	const tab = fakeStorage();
	const page = b.page(tab);
	await page.write({ text: modelText('Written down'), meta: meta('Written down') });
	await later(2);
	assert(page.hurry({ text: modelText('In a hurry'), meta: meta('In a hurry') }), 'nothing was begun');
	page.release();
	assert([...b.store.held.keys()].join() === `ecolego.draft.v1.${page.id}`, [...b.store.held.keys()].join());
	const next = b.page(tab);
	const { own } = await next.look();
	assert(own?.meta.title === 'In a hurry' && JSON.parse(await next.read(own.id)).name === 'In a hurry', JSON.stringify(own));
	assert(!b.store.held.size, 'the copy was left in localStorage');
	// An older copy than what the database has says nothing new.
	b.store.setItem(`ecolego.draft.v1.${own.id}`, JSON.stringify({ at: own.at - 1000, meta: meta('Old'), raw: { name: 'Old' } }));
	const again = await b.page(tab).look();
	assert(again.own.meta.title === 'In a hurry' && !b.store.held.size, JSON.stringify(again.own));
});

test('one an earlier version of the tool left is found, once, and moved', async () => {
	const b = fakeBrowser();
	b.store.setItem('ecolego.draft.v1', JSON.stringify({
		at: 1000, meta: { label: 'old.json', name: 'Old', edited: true }, raw: { name: 'Old', compartments: [] },
	}));
	const page = b.page();
	const { own, left } = await page.look();
	assert(own === null && left.length === 1 && left[0].meta.label === 'old.json' && left[0].at === 1000, JSON.stringify(left));
	assert(JSON.parse(await page.read(left[0].id)).name === 'Old' && !b.store.held.size, 'it was not moved');
	assert((await b.page().look()).left.length === 1, 'it is there twice, or not at all');
	// Rubbish under the key is nothing, as it was.
	b.store.setItem('ecolego.draft.v1.x', 'not json');
	assert((await b.page().look()).left.length === 1, 'rubbish was taken for a draft');
});

test('a model that is in its file is not offered to another window, and the ten newest are kept', async () => {
	const b = fakeBrowser();
	const tab = fakeStorage();
	const page = b.page(tab);
	await page.write({ text: modelText('Saved'), meta: meta('Saved', { unsaved: false }) });
	page.release();
	assert(!(await b.page().look()).left.length, 'a model in its file is offered to another window');
	const own = (await b.page(tab).look()).own;
	assert(own?.meta.title === 'Saved' && own.meta.unsaved === false, 'its own window cannot open it again');
	// But one with an edit to its text that was not applied is not all in the file.
	const half = b.page();
	await half.write({ text: modelText('Half'), meta: meta('Half', { unsaved: false, typed: { of: 3, p: 1, s: 1, mid: 'x' } }) });
	half.release();
	const offered = (await b.page().look()).left;
	assert(offered.length === 1 && offered[0].meta.title === 'Half' && offered[0].meta.typed.mid === 'x', `the drafts offered are ${JSON.stringify(offered.map((d) => d.meta))}`);
	await b.page().remove(offered[0].id);
	for (let k = 0; k < MOST_LEFT + 3; k++) {
		const p = b.page();
		await p.write({ text: modelText(`M${k}`), meta: meta(`M${k}`) });
		p.release();
		await later(2);
	}
	const { left } = await b.page().look();
	assert(left.length === MOST_LEFT && left[0].meta.title === `M${MOST_LEFT + 2}`, left.map((d) => d.meta.title).join());
	assert(b.models().length === MOST_LEFT + 1, `${b.models().length} models are kept: what is let go of is not taken out`);
});

test('without a database it is kept in localStorage, and refused aloud when it is too large for either', async () => {
	const store = fakeStorage();
	const tab = fakeStorage();
	const none = (more = {}) => draftStore({ idb: null, store, tab, locks: null, ...more });
	const page = none({ id: 'a' });
	const r = await page.write({ text: modelText('Small'), meta: meta('Small') });
	assert(r.ok && draft(store, 'a')?.raw.name === 'Small', JSON.stringify(r));
	const { own, left } = await none({ id: 'b' }).look();
	assert(own?.meta.title === 'Small' && !own.open && !left.length, `without locks: ${JSON.stringify({ own, left })}`);
	const next = none({ id: 'c' });
	await next.look();
	assert(JSON.parse(await next.read('a')).name === 'Small', 'it cannot be read back');
	await next.remove('a');
	assert(!store.held.size, 'it was not let go of');

	const huge = modelText('Huge', { note: 'x'.repeat(MOST + 1) });
	const refused = await page.write({ text: huge, meta: meta('Huge') });
	assert(!refused.ok && /larger than a browser will hold/.test(refused.why) && refused.bytes === huge.length, JSON.stringify(refused));
	assert(!store.held.size, 'what was refused left something behind');

	// In the database it is no size at all; and a quota spent is said to be one.
	const b = fakeBrowser();
	const withOne = b.page();
	assert((await withOne.write({ text: huge, meta: meta('Huge') })).ok, 'a model past localStorage is not kept in the database');
	b.idb.refuses = 'QuotaExceededError';
	const full = await withOne.write({ text: huge, meta: meta('Huge') });
	assert(!full.ok && /no room left/.test(full.why), JSON.stringify(full));
	// ... while one that fits in localStorage is kept there.
	assert((await withOne.write({ text: modelText('Small'), meta: meta('Small') })).ok && draft(b.store, withOne.id)?.raw.name === 'Small',
		'a small model is refused with localStorage free');
	b.idb.refuses = null;
	await withOne.write({ text: modelText('Small'), meta: meta('Small') });
	assert(!b.store.held.size, 'the copy in localStorage outlived the database’s refusal');
	// Neither: nothing is thrown.
	const nowhere = draftStore({ idb: null, store: null, tab: null, locks: null });
	nowhere.hold();
	const said = await nowhere.write({ text: modelText('Small'), meta: meta('Small') });
	assert(!said.ok && /not keeping anything/.test(said.why), JSON.stringify(said));
	assert((await nowhere.look()).own === null && await nowhere.read('x') === null, 'something was found nowhere');
	nowhere.release();
});

test('a connection the browser closed is opened again, and a file it will not keep does not cost the draft', async () => {
	const b = fakeBrowser();
	const page = b.page();
	await page.write({ text: modelText('One'), meta: meta('One') });
	for (const c of b.idb.connections) c.closed = true;
	const r = await page.write({ text: modelText('Two'), meta: meta('Two') });
	assert(r.ok && b.about()[0].meta.title === 'Two' && !b.store.held.size, `${JSON.stringify(r)} ${JSON.stringify(b.about())}`);
	assert(b.idb.connections.length === 2, `${b.idb.connections.length} connections`);

	// A handle travels with the draft where it can, and is left out where not.
	await page.write({ text: modelText('Two'), meta: meta('Two'), handle: { name: 'two.json' } });
	assert(b.about()[0].handle?.name === 'two.json', 'the file it was saved in is not kept with it');
	const bad = await page.write({ text: modelText('Three'), meta: meta('Three'), handle: { getFile() {} } });
	assert(bad.ok && b.about()[0].meta.title === 'Three' && !b.about()[0].handle, JSON.stringify(b.about()[0]));

	// One that never opens says so each time, and is asked again the next.
	let asked = 0;
	const db = browserDatabase({ idb: { open() { asked += 1; throw new Error('no'); } }, name: 'x', build() {} });
	const no = await db.run(['a'], 'readonly', () => null);
	assert(!no.ok && no.why === 'no database', JSON.stringify(no));
	await db.run(['a'], 'readonly', () => null);
	assert(asked === 2 && db.now(['a'], () => {}) === false, `asked ${asked} times`);
});

test('a page that goes takes back what it was in the middle of, and asks again when it is back', async () => {
	const idb = fakeIdb();
	const page = new EventTarget();
	const says = (what) => page.dispatchEvent(new Event(what));
	const db = browserDatabase({ idb, name: 'x', page, build: (made) => made.createObjectStore('s') });
	const put = (value) => db.run(['s'], 'readwrite', (tx) => { tx.objectStore('s').put(value, 'k'); });
	const get = async () => (await db.run(['s'], 'readonly', (tx) => tx.objectStore('s').get('k'))).result;
	says('pageshow');
	assert((await put('first')).ok && await get() === 'first', 'a page that has only been shown writes nothing');

	let answer = null;
	const asked = idb.transactions.length;
	put('second').then((did) => { answer = did; });
	await later(0);
	assert(idb.transactions.length === asked + 1 && !answer, 'the write was over before the page went');
	says('pagehide');
	assert(idb.transactions.at(-1).aborted, 'what was under way is left standing: in Safari no other page gets an answer');
	assert(idb.databases.get('x').get('s').rows.get('k') === 'first', 'half of it is left');
	// What the page asks on its way out -- it hears that it is hidden after it has heard that it goes -- waits too.
	let late = null;
	get().then((value) => { late = value; });
	await later(10);
	assert(idb.transactions.length === asked + 1, 'a page that is away begins another');
	assert(answer === null && late === null, `it is answered while the page is away: ${JSON.stringify([answer, late])}`);
	// All but what cannot wait, which is told to end.
	assert(db.now(['s'], (tx) => { tx.objectStore('s').put('on the way out', 'k'); }) && idb.transactions.at(-1).committed,
		'what goes on the way out is not told to finish');
	await later(5);
	says('pageshow');
	for (let k = 0; k < 50 && !(answer && late); k++) await later(1);
	assert(answer?.ok && late !== null && await get() === 'second', `back, it is not asked again: ${JSON.stringify([answer, late, await get()])}`);

	// Gone as the database was being opened: the same.
	const other = browserDatabase({ idb, name: 'y', page, build: (made) => made.createObjectStore('s') });
	const first = other.run(['s'], 'readonly', (tx) => tx.objectStore('s').get('k'));
	says('pagehide');
	await later(5);
	says('pageshow');
	const did = await first;
	assert(did.ok && did.result === undefined, `gone as it was opened: ${JSON.stringify(did)}`);
	// ... or in the moment it stood open, with nothing asked of it yet.
	const third = browserDatabase({ idb, name: 'w', page, build: (made) => made.createObjectStore('s') });
	const begun = idb.transactions.length;
	const last = third.run(['s'], 'readonly', (tx) => tx.objectStore('s').get('k'));
	queueMicrotask(() => says('pagehide'));
	await later(5);
	assert(idb.databases.has('w') && idb.transactions.length === begun, 'one that opened as the page went is asked all the same');
	says('pageshow');
	assert((await last).ok, 'and not once the page is back');

	// Where a transaction cannot be told to end, none is left behind.
	const plain = fakeIdb();
	const old = browserDatabase({ idb: plain, name: 'z', page, build: (made) => made.createObjectStore('s') });
	await old.run(['s'], 'readonly', (tx) => tx.objectStore('s').get('k'));
	const make = plain.connections[0].transaction;
	plain.connections[0].transaction = (...a) => { const tx = make(...a); delete tx.commit; return tx; };
	says('pagehide');
	assert(!old.now(['s'], (tx) => { tx.objectStore('s').put('x', 'k'); }) && plain.transactions.at(-1).aborted,
		'a browser that cannot tell it to end is left with it standing');
	says('pageshow');
});

test('a database that never answers is not waited for, and what it would have held is kept elsewhere', async () => {
	const idb = fakeIdb();
	const page = new EventTarget();
	const db = browserDatabase({ idb, name: 'x', page, second: 2, build: (made) => made.createObjectStore('s') });
	const get = (how) => db.run(['s'], 'readonly', (tx) => tx.objectStore('s').get('k'), how);
	assert((await get()).ok, 'it does not open');
	idb.silent = true;
	const none = await get();
	assert(!none.ok && none.why === NO_ANSWER && idb.transactions.at(-1).aborted, `without an answer: ${JSON.stringify(none)}`);
	// Not asked again at once: each question would be waited for as long.
	const asked = idb.transactions.length;
	assert((await get()).why === NO_ANSWER && idb.transactions.length === asked, 'it is asked again at once');
	// A longer one is given longer.
	const slow = browserDatabase({ idb, name: 'x', page, second: 5, build() {} });
	let over = false;
	slow.run(['s'], 'readonly', (tx) => tx.objectStore('s').get('k'), { patience: 40 }).then(() => { over = true; });
	await later(60);
	assert(!over, 'a question that may take longer is given up as soon as the others');
	// Nor is an opening waited for.
	const shut = fakeIdb();
	shut.silent = 'open';
	const never = await browserDatabase({ idb: shut, name: 'x', page, second: 2, build() {} }).run(['s'], 'readonly', () => null);
	assert(!never.ok && never.why === NO_ANSWER, `never opened: ${JSON.stringify(never)}`);

	// The drafts: the page before wrote what it could where it is written at once, and that is what is found.
	const store = fakeStorage();
	const locks = { request: () => new Promise(() => {}), query: () => new Promise(() => {}) };
	const dead = fakeIdb();
	dead.silent = true;
	const before = draftStore({ idb: dead, store, tab: fakeStorage(), locks, id: 'before', page, second: 2 });
	assert(before.hurry({ text: '{"name":"Kept"}', meta: { title: 'Kept', unsaved: true } }), 'the page before kept nothing');
	const next = draftStore({ idb: dead, store, tab: fakeStorage(), locks, id: 'next', page, second: 2 });
	const { left } = await next.look();
	assert(left.length === 1 && left[0].meta.title === 'Kept' && await next.read(left[0].id) === '{"name":"Kept"}',
		`with nothing answered, the next page is offered ${JSON.stringify(left)}`);
	const wrote = await next.write({ text: '{"name":"Next"}', meta: { title: 'Next' } });
	assert(wrote.ok && draft(store, 'next')?.raw.name === 'Next', `a draft is not kept: ${JSON.stringify(wrote)}`);
	const large = await next.write({ text: JSON.stringify({ name: 'x'.repeat(MOST) }), meta: {} });
	assert(!large.ok && /gives no answer/.test(large.why), `one too large for elsewhere: ${JSON.stringify(large.why)}`);
});

test('restored and gone at once, a draft takes the place of the one it came from', async () => {
	for (const through of [true, false]) {
		const idb = fakeIdb();
		const store = fakeStorage();
		const page = () => new EventTarget();
		const first = draftStore({ idb, store, tab: fakeStorage(), locks: null, id: 'first', page: page() });
		await first.write({ text: '{"name":"M"}', meta: { title: 'M', unsaved: true } });
		const second = draftStore({ idb, store, tab: fakeStorage(), locks: null, id: 'second', page: page() });
		assert((await second.look()).left.length === 1, 'the draft is not there');
		second.takeOver('first');
		// Safari lets through nothing that is begun as a page goes.
		if (!through) idb.connections.at(-1).transaction = () => { throw new DOMException('gone', 'InvalidStateError'); };
		assert(second.hurry({ text: '{"name":"M"}', meta: { title: 'M', unsaved: true } }), 'nothing is kept on the way out');
		await later(5);
		const { left } = await draftStore({ idb, store, tab: fakeStorage(), locks: null, id: 'third', page: page() }).look();
		assert(left.length === 1 && left[0].id === 'second', `${through ? 'written' : 'only noted'} on the way out: ${JSON.stringify(left.map((d) => d.id))}`);
	}
});

test('it waits for the typing to stop, writes the model as it is then, and says once that it cannot', async () => {
	const b = fakeBrowser();
	const drafts = b.page();
	let model = modelText('First');
	let taken = 0;
	const said = [];
	const keeper = autosaver({
		drafts, settle: 30, onRefused: (r) => said.push(r),
		take: () => { taken += 1; return model === null ? null : { text: model, meta: meta(JSON.parse(model).name) }; },
	});
	const until = async (what, why) => { for (let k = 0; k < 200; k++) { if (await what()) return; await later(5); } throw new Error(why); };
	keeper.note();
	await later(10);
	keeper.note();
	model = modelText('Second');
	assert(taken === 0 && keeper.pending, 'it did not wait');
	await until(() => b.about()[0]?.meta.title === 'Second', 'it was not written');
	await until(() => !keeper.pending, 'it is still pending');
	assert(taken === 1 && keeper.at > 0, `written out ${taken} times`);
	// Nothing owed, nothing done as the page goes; something owed, it goes now.
	keeper.flush();
	assert(taken === 1 && !b.store.held.size, 'a page with nothing to say was written out again');
	model = modelText('Third');
	keeper.note();
	keeper.flush();
	assert(JSON.parse(b.store.getItem(`ecolego.draft.v1.${drafts.id}`) ?? '{}').raw?.name === 'Third', 'what was owed as the page went is lost');
	await until(() => !keeper.pending, 'it is still pending');
	assert(!b.store.held.size, 'the page that stayed left its copy in localStorage');
	// At once, when the window is put behind another.
	model = modelText('Fourth');
	keeper.note();
	await keeper.now();
	assert(b.about()[0].meta.title === 'Fourth', 'it was not written when the window went behind');
	// And whether it is kept, asked while the write before is under way: of the model as it stands, not of that one.
	model = modelText('Going');
	keeper.note();
	const before = keeper.now();
	model = modelText('Brought back');
	assert(await keeper.keep() === true && b.about()[0].meta.title === 'Brought back', JSON.stringify(b.about()));
	await before;
	// A model that needs no draft takes the last one away.
	model = null;
	assert(await keeper.keep() === false, 'no draft is said to be one');
	model = null;
	keeper.note();
	await keeper.now();
	assert(!b.about().length && keeper.at === null, 'the draft of a model that is gone stands');
	// Refused: said once, and again only after one was kept.
	b.idb.refuses = 'QuotaExceededError';
	model = modelText('Huge', { note: 'x'.repeat(MOST + 1) });
	for (let k = 0; k < 3; k++) { keeper.note(); await keeper.now(); }
	assert(await keeper.keep() === false, 'a refused draft is said to be kept');
	assert(said.length === 1 && said[0].bytes === model.length && keeper.at === null, `${said.length} refusals said`);
	b.idb.refuses = null;
	keeper.note();
	await keeper.now();
	b.idb.refuses = 'QuotaExceededError';
	keeper.note();
	await keeper.now();
	assert(said.length === 2, `${said.length} refusals said after one was kept`);
	b.idb.refuses = null;
	// One write that fails is not the last one that is tried.
	model = 'not a model';
	keeper.note();
	let failed = null;
	await keeper.now().catch((e) => { failed = e; });
	assert(failed instanceof SyntaxError && !keeper.pending, `a mistake in the program went unheard: ${failed}`);
	model = modelText('Fifth');
	keeper.note();
	await keeper.now();
	assert(b.about()[0].meta.title === 'Fifth', 'after a write that failed nothing is written any more');
});

test('edits that keep coming do not put the draft off: each is written ten seconds later at the latest', async () => {
	// A clock of the test's own: a model that takes a quarter of a second to write out, and a number typed every other second.
	let now = 0;
	let ids = 0;
	const due = new Map();
	const clock = {
		now: () => now,
		after: (fn, ms) => { due.set(ids += 1, { at: now + ms, fn }); return ids; },
		drop: (id) => { due.delete(id); },
	};
	const pass = async (ms) => {
		const end = now + ms;
		for (;;) {
			const next = [...due].filter(([, t]) => t.at <= end).sort(([, a], [, b]) => a.at - b.at)[0];
			if (!next) break;
			due.delete(next[0]);
			now = Math.max(now, next[1].at);
			next[1].fn();
			for (let k = 0; k < 10; k++) await null;
		}
		now = Math.max(now, end);
	};
	for (const every of [2000, 300, 7000]) {
		const waiting = [];
		let longest = 0;
		let writes = 0;
		const drafts = { id: 'x', write: async () => ({ ok: true }), remove: async () => {} };
		const keeper = autosaver({
			drafts, clock,
			take: () => {
				writes += 1;
				for (const at of waiting.splice(0)) longest = Math.max(longest, now - at);
				now += 250;
				return { text: 'x', meta: {} };
			},
		});
		for (let k = 0; k < 40000 / every; k++) { waiting.push(now); keeper.note(); await pass(every); }
		await pass(10000);
		assert(!waiting.length && !keeper.pending, `an edit every ${every} ms: ${waiting.length} are written nowhere`);
		assert(longest <= 10000 + 250, `an edit every ${every} ms: one waited ${longest} ms`);
		// And one that is alone does not wait for it: the typing has stopped.
		writes = 0;
		longest = 0;
		waiting.push(now);
		keeper.note();
		await pass(6000);
		assert(writes === 1 && longest <= 6000, `alone: ${writes} writes, after ${longest} ms`);
	}
});

test('a page kept to come back to lets go of its lock and takes it again', async () => {
	const b = fakeBrowser();
	const tab = fakeStorage();
	const page = b.page(tab);
	await page.write({ text: modelText('Left'), meta: meta('Left') });
	assert(b.locks.held.size === 1, `${b.locks.held.size} locks`);
	page.release();
	await later();
	assert(!b.locks.held.size, 'the lock of a page that was left is held');
	page.hold();
	await later();
	assert(b.locks.held.has(`kompartment.page.${page.id}`), 'the page that is back has no lock');
	// Let go of before it was given: it is not kept for ever.
	const quick = b.page();
	quick.release();
	await later(5);
	assert(b.locks.held.size === 1, 'a lock let go of before it came is held for ever');
});

test('Save writes back to a model’s own file, and knows when somebody else has', async () => {
	assert(writesBack('site.json') && writesBack('SITE.JSON') && writesBack('site.json.gz'), 'a model’s own file is not written back to');
	assert(!writesBack('site.zip') && !writesBack('site.eco') && !writesBack('site.eas') && !writesBack('model.xml') && !writesBack(null),
		'an archive or an Ecolego project would be written over by the model alone');
	const was = stampOf({ lastModified: 5, size: 10 });
	assert(!movedOn(was, { modified: 5, size: 10 }) && movedOn(was, { modified: 6, size: 10 }) && movedOn(was, { modified: 5, size: 11 }), 'the stamps');
	assert(!movedOn(null, was) && !movedOn(was, null), 'a file that cannot be read was taken for one that has moved on');
	assert((await stampNow({ getFile: async () => ({ lastModified: 1, size: 2 }) })).size === 2, 'the stamp now');
	assert(await stampNow({ getFile: async () => { throw new Error('gone'); } }) === null, 'a file that is gone has a stamp');

	const handle = (now, answer) => ({ asked: 0, async queryPermission() { return now; }, async requestPermission() { this.asked += 1; return answer; } });
	const given = handle('granted', 'denied');
	assert(await mayWrite(given) && !given.asked, 'it asks for what it has');
	const asks = handle('prompt', 'granted');
	assert(await mayWrite(asks) && asks.asked === 1, 'it does not ask');
	assert(!await mayWrite(handle('prompt', 'denied')) && await mayWrite({}), 'a refusal, or a handle that says nothing');
});

test('saves to one file are written one at a time, in the order they were asked for', async () => {
	const file = (path) => ({ path, isSameEntry: async (other) => other.path === path });
	const wrote = [];
	const write = async (name, turn, until) => {
		await turn.before();
		wrote.push(`${name} begins`);
		await until;
		wrote.push(`${name} ends`);
		turn.over();
	};
	let go;
	const slow = new Promise((resolve) => { go = resolve; });
	// Neither another file nor one that cannot be asked whether it is the same waits for a slow one.
	write('odd', turnAt({ isSameEntry() { throw new Error('gone'); } }));
	write('first', turnAt(file('a.json')), slow);
	// The same file by another handle to it, as the one that is kept with a draft.
	write('second', turnAt(file('a.json')));
	write('third', turnAt(file('a.json')));
	write('other', turnAt(file('b.json')));
	await later(5);
	assert([...wrote].sort().join() === 'first begins,odd begins,odd ends,other begins,other ends', `while the first is being written: ${wrote}`);
	go();
	await later(5);
	assert(wrote.slice(5).join() === 'first ends,second begins,second ends,third begins,third ends', `one after another: ${wrote}`);
	// One that is not to be after all, or that failed, keeps nobody waiting, and saying so twice is once.
	const [given, next, last] = [turnAt(file('a.json')), turnAt(file('a.json')), turnAt(file('a.json'))];
	const went = [];
	next.before().then(() => went.push('next'));
	last.before().then(() => went.push('last'));
	given.over();
	given.over();
	await later(5);
	assert(went.join() === 'next', `with one given up, and the next under way: ${went}`);
	next.over();
	await later(5);
	assert(went.join() === 'next,last', `with the next over: ${went}`);
	last.over();
});

test('Open asks with the browser’s own dialog where there is one', async () => {
	const kept = globalThis.showOpenFilePicker;
	try {
		delete globalThis.showOpenFilePicker;
		assert(await chooseFile({ what: 'Models', ends: ['.json'] }) === undefined, 'a browser without one has one');
		const file = { name: 'a.json' };
		let asked = null;
		globalThis.showOpenFilePicker = async (o) => { asked = o; return [{ name: 'a.json', getFile: async () => file }]; };
		let chosen = 0;
		const got = await chooseFile({ what: 'Models', ends: ['.json', '.eco'], onChosen: () => { chosen += 1; } });
		assert(got.file === file && got.handle.name === 'a.json' && chosen === 1, JSON.stringify(got));
		// Told as it is chosen, before its drive has handed it over.
		globalThis.showOpenFilePicker = async () => [{ name: 'a.json', getFile: async () => { assert(chosen === 2, 'told after the file'); return file; } }];
		await chooseFile({ what: 'Models', ends: ['.json'], onChosen: () => { chosen += 1; } });
		assert(chosen === 2, 'told more than once');
		assert(Object.values(asked.types[0].accept)[0].join() === '.json,.eco', JSON.stringify(asked));
		globalThis.showOpenFilePicker = async () => { throw new DOMException('closed', 'AbortError'); };
		assert(await chooseFile({ what: 'Models', ends: ['.json'] }) === null, 'closing it is not an answer');
		globalThis.showOpenFilePicker = async () => { throw new DOMException('not here', 'SecurityError'); };
		assert(await chooseFile({ what: 'Models', ends: ['.json'] }) === undefined, 'a frame that may not ask is left without a way to open');
	} finally {
		if (kept) globalThis.showOpenFilePicker = kept; else delete globalThis.showOpenFilePicker;
	}

	// A drop: a handle for each file, in the files' own places -- two folders may each have an a.json -- and none for a
	// folder, for one the browser gives none of, and for one that comes under another name.
	const item = (name, kind = 'file', from = '') => ({ kind: 'file', getAsFileSystemHandle: async () => ({ kind, name, from }) });
	const files = ['a.json', 'folder', 'a.json', 'c.json', 'd.json', 'e.json'].map((name) => ({ name }));
	const handles = await droppedHandles({ files, items: [item('a.json', 'file', '2025'), item('folder', 'directory'), { kind: 'string' },
		item('a.json', 'file', '2026'), { kind: 'file' }, { kind: 'file', getAsFileSystemHandle: async () => { throw new Error('no'); } }, item('f.json')] });
	assert(JSON.stringify(handles.map((h) => h && h.from)) === '["2025",null,"2026",null,null,null]', JSON.stringify(handles));
	assert(JSON.stringify([await droppedHandles(null), await droppedHandles({}), await droppedHandles({ files: files.slice(0, 1) })]) === '[[],[],[null]]', 'a drop of nothing, and one with no items');
});

test('a draft in localStorage is one page’s, under its id', () => {
	const store = fakeStorage();
	keep({ name: 'A' }, { label: 'a' }, store, 'one');
	keep({ name: 'B' }, { label: 'b' }, store, 'two');
	assert(draft(store, 'one').raw.name === 'A' && draft(store, 'two').raw.name === 'B' && draft(store) === null, [...store.held.keys()].join());
	// Full: the one that would not go in leaves the others alone.
	const small = fakeStorage(120);
	assert(keep({ name: 'A' }, {}, small, 'one').ok, 'the first did not fit');
	const r = keep({ name: 'B'.repeat(100) }, {}, small, 'two');
	assert(!r.ok && /refused to store it \(QuotaExceededError\)/.test(r.why) && draft(small, 'one').raw.name === 'A', JSON.stringify(r));
});

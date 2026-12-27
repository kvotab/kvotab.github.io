/**
 * Models put aside when another took their place.
 *
 * New, an example picked from the list at the top, a file opened or dropped,
 * a draft restored: each replaces the model in the tab, and undo does not
 * reach back across a replaced model -- the thing it would put back is not on
 * screen to be looked at first. So a slip on the example list took an
 * afternoon's unsaved work with it, and the tab's draft went the same way two
 * seconds later, written over by the model that replaced it.
 *
 * Now the model being replaced is put aside first, when it is worth keeping:
 * one that has been edited since it was opened, or one that came from
 * anywhere but the example list or New as they come -- those are one choice
 * away, and a list of five filled with them would push out the ones that are
 * not. The line above the tabs names it and brings it back, which puts the
 * model it replaces aside in its turn; and the list at the top keeps the last
 * five between visits, under a heading of their own.
 *
 * **Where they are kept.** In this tab, always; and in the browser's own
 * database (IndexedDB) for the next visit, which holds a 35 MB assessment as
 * easily as a test model. One the database will not take is kept in
 * `localStorage` where it is small, until the database takes it. So is one that
 * is on its way there as the page goes, when a write is taken back
 * (./browserdb.js): a model replaced and the window closed at once is a model
 * put aside. What is too large for that has its draft still, which the next
 * model's is then not written over (`flush` in ./autosave.js). Every access
 * is wrapped: a private window, storage switched off or a quota reached leaves
 * the list in this tab only, and the editor working -- and that is said
 * (`onRefused`), since the draft of a model goes as the model leaves the tab.
 *
 * Nothing is asked first, as nothing was before: the model goes aside and the
 * new one opens, and the way back is one click.
 */

import { browserDatabase, browsersIdb, whyNotKept } from './browserdb.js';
import { browserStore } from './browserstore.js';

/** How many are kept. */
export const MOST_ASIDE = 5;

/** Past this the model is kept in this tab and not written for the next visit. */
export const MOST_BYTES = 64 * 1024 * 1024;

const DB_NAME = 'kompartment.aside';
const STORE = 'models';

/** Where one that the database would not take is in `localStorage`, with its id after it. */
const BESIDE = 'kompartment.aside.';

/** The largest that is kept there, in characters: a few megabytes are all there is for the whole site. */
export const MOST_BESIDE = 1024 * 1024;

/** And as the page goes, till the next one comes: as much as a draft may be there. */
export const MOST_GOING = 3 * 1024 * 1024;

/** How many seconds the list may take to be read or written: five assessments of 35 MB are a while. */
const PATIENCE = 60;

/**
 * Whether the model being replaced is worth putting aside.
 *
 * @param {object} o
 * @param {boolean} o.edited   whether it was changed since it was opened (the
 *   undo history has a step in it: a layout edit counts, which a revision
 *   counter that only numeric edits move would not)
 * @param {object|null} o.source  where it came from: `{example}` for one of
 *   the bundled ones, `{problem}` for one the installation is verified with,
 *   `{blank: true}` or the label `New model` for New, `{broughtBack}` or
 *   `{restored}` for one put back
 */
export function worthPuttingAside({ edited, source }) {
	if (edited) return true;
	if (!source) return false;
	// One brought back from the list, or a draft restored, is worth keeping
	// again as it is, whatever it was first called: a model begun with New and
	// brought back is not New as it comes.
	if (source.broughtBack || source.restored) return true;
	if (source.example || source.problem) return false;
	if (source.blank || source.label === 'New model') return false;
	return true;
}

/** An id that sorts by when it was made and is not reused. */
function newId() {
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * The list, in this tab and in the browser's database.
 *
 * Synchronous to read -- the list at the top is built from it on every change
 * -- and written through to the database behind, where a failure is nothing
 * worse than a list that lasts the visit.
 *
 * @param {object} [o]
 * @param {IDBFactory|null} [o.idb]  the database, or null for none
 * @param {Storage|null} [o.store]   `localStorage`
 * @param {number} [o.most]
 * @param {EventTarget} [o.page]     what says that the page goes, and that it is back
 * @param {(entry: object, why: string) => void} [o.onRefused]  told of one that
 *   is in this tab only, and why
 */
export function asideStore({ idb = browsersIdb(), store = browserStore(), most = MOST_ASIDE, page = globalThis, onRefused = null } = {}) {
	/** Newest first: `{ id, title, label, at, text, unsaved, handle, stamp, typed }`, and `only` for one that is in this tab only. */
	const entries = [];
	/** What is being written of them now: `{ entry }` for each write. */
	const onTheWay = new Set();
	const db = browserDatabase({
		idb,
		page,
		name: DB_NAME,
		build: (made) => made.createObjectStore(STORE, { keyPath: 'id' }),
	});
	// When each was put aside, strictly later than the one before: several in
	// one millisecond still sort in the order they were put aside.
	let lastAt = 0;
	const stamp = () => {
		lastAt = Math.max(Date.now(), lastAt + 0.001);
		return lastAt;
	};

	/** One transaction; resolves with what `fn` asked for, or null for any failure. */
	const transact = async (mode, fn) => {
		const did = await db.run([STORE], mode, (tx) => fn(tx.objectStore(STORE)), { patience: PATIENCE });
		return did.ok ? did.result : null;
	};

	const meta = ({ text, ...rest }) => ({ ...rest, bytes: text.length });

	/** An entry as what is stored has it; null for what is not one. */
	const entryOf = (e) => (!e || typeof e.text !== 'string' || !e.id ? null : {
		id: String(e.id), title: String(e.title ?? ''), label: String(e.label ?? ''),
		at: Number(e.at) || 0, text: e.text,
		// One that does not say may have changes no file has.
		unsaved: e.unsaved !== false, handle: e.handle ?? null, stamp: e.stamp ?? null, typed: e.typed ?? null,
		...(e.filed ? { filed: true } : {}),
	});

	/** Those in `localStorage`. */
	const besideNow = () => {
		const found = [];
		for (let i = 0; i < (store?.length ?? 0); i++) {
			try {
				const key = store.key(i);
				if (key?.startsWith(BESIDE)) found.push(entryOf(JSON.parse(store.getItem(key))));
			} catch { /* what can be read is what there is */ }
		}
		return found.filter(Boolean);
	};
	/**
	 * Puts one there, which takes no time: whether there was room. Which file it was in only
	 * the database can say, and `filed` that there is one to ask for.
	 */
	const putBeside = (entry, most) => {
		if (!store || entry.text.length > most) return false;
		try {
			store.setItem(BESIDE + entry.id, JSON.stringify({ ...entry, handle: null, stamp: null, filed: !!entry.handle }));
			return true;
		} catch {
			return false;
		}
	};
	const letGoBeside = (id) => {
		try { store?.removeItem(BESIDE + id); } catch { /* nothing to do about it */ }
	};

	/** Writes one, and lets go of what it takes the place of. */
	const write = (entry, gone = []) => db.run([STORE], 'readwrite', (tx) => {
		const s = tx.objectStore(STORE);
		for (const id of gone) s.delete(id);
		if (entry.text.length <= MOST_BYTES) s.put(entry);
	}, { patience: PATIENCE });

	/** One just put aside, kept for the next visit: in the database, or beside it, or told of. */
	const keep = async (entry, gone) => {
		const way = { entry };
		onTheWay.add(way);
		try { await kept(entry, gone); } finally { onTheWay.delete(way); }
	};
	const kept = async (entry, gone) => {
		let did = await write(entry, gone);
		// A handle a browser will not keep is not worth the model.
		if (!did.ok && entry.handle) did = await write({ ...entry, handle: null }, gone);
		const large = entry.text.length > MOST_BYTES;
		// Nor does one it has now stay beside it, where it was kept while the database would not have it.
		if (did.ok && !large) { letGoBeside(entry.id); return; }
		// Brought back or let go of meanwhile.
		if (!entries.includes(entry)) return;
		if (!large && putBeside(entry, MOST_BESIDE)) return;
		entry.only = true;
		onRefused?.(meta(entry), whyNotKept(large ? 'too large' : did.why));
	};

	return {
		/**
		 * What earlier visits put aside, joined to what this one already has:
		 * the newest `most` kept, the rest let go from the database too.
		 */
		async load() {
			const stored = await transact('readonly', (s) => s.getAll());
			const beside = besideNow();
			const twice = [];
			// Newest first, and what is beside the database before what is in it: one there is
			// the later of the two, of which the database would not take what it became.
			const found = [...beside, ...(Array.isArray(stored) ? stored.map(entryOf) : [])]
				.filter(Boolean).sort((a, b) => b.at - a.at);
			for (const e of found) {
				const here = entries.find((x) => x.id === e.id);
				if (here) {
					if (here.filed && e.handle) Object.assign(here, { handle: e.handle, stamp: e.stamp });
					continue;
				}
				// One brought back and put aside again before it was let go of: the later of the two.
				if (entries.some((x) => x.text === e.text)) { twice.push(e); continue; }
				entries.push(e);
			}
			entries.sort((a, b) => b.at - a.at);
			for (const e of entries) { lastAt = Math.max(lastAt, e.at); delete e.filed; }
			const gone = [...entries.splice(most), ...twice];
			if (gone.length) transact('readwrite', (s) => { for (const g of gone) s.delete(g.id); });
			for (const g of gone) letGoBeside(g.id);
			// The database may take now what it would not before.
			for (const e of beside) if (entries.includes(e)) write(e).then((did) => { if (did.ok) letGoBeside(e.id); });
			return entries.map(meta);
		},

		/** Newest first, without the models themselves. */
		list() {
			return entries.map(meta);
		},

		/**
		 * Puts a model aside. The same model put aside again moves to the top
		 * rather than taking a second place, and the oldest past `most` goes.
		 *
		 * @param {{text: string, title: string, label?: string, unsaved?: boolean,
		 *   handle?: object|null, stamp?: object|null, typed?: object|null}} m
		 *   `unsaved` where it has changes no file has, `handle` and `stamp` the file
		 *   it was last in, for Save to go on writing there (./filehandles.js), and
		 *   `typed` what was edited on the JSON tab and not applied (`typedNow` in
		 *   ./app.js)
		 * @returns {object} the entry, without the model
		 */
		put({ text, title, label = '', unsaved = true, handle = null, stamp: file = null, typed = null }) {
			const was = entries.findIndex((e) => e.text === text);
			const old = was >= 0 ? entries.splice(was, 1)[0] : null;
			const entry = {
				id: newId(), title: String(title ?? ''), label: String(label ?? ''), at: stamp(), text,
				unsaved, handle, stamp: file, typed: typed ?? old?.typed ?? null,
			};
			entries.unshift(entry);
			const gone = [...(old ? [old] : []), ...entries.splice(most)].map((e) => e.id);
			for (const g of gone) letGoBeside(g);
			keep(entry, gone);
			return meta(entry);
		},

		/**
		 * What has become of one since it was put aside: the file it was being
		 * written to has it now. `change` gives what is other of the entry.
		 */
		change(id, change) {
			const entry = entries.find((e) => e.id === id);
			if (!entry) return;
			Object.assign(entry, change(entry));
			keep(entry, []);
		},

		/**
		 * The page is going, and what is being written with it: that goes beside the
		 * database, where the next page finds it.
		 *
		 * @returns {boolean} whether every model put aside is kept, or was said not to be
		 */
		hurry() {
			let all = true;
			for (const { entry } of onTheWay) {
				if (entries.includes(entry) && !entry.only && !putBeside(entry, MOST_GOING)) all = false;
			}
			return all;
		},

		/**
		 * Takes one out of the list, to be brought back: the entry with its model, or
		 * null. It stays in the database until it is kept as what it is brought back
		 * to be, which is when it is to be let go of (`remove`).
		 */
		take(id) {
			const k = entries.findIndex((e) => e.id === id);
			return k < 0 ? null : entries.splice(k, 1)[0];
		},

		/** Lets one go. */
		remove(id) {
			const k = entries.findIndex((e) => e.id === id);
			if (k >= 0) entries.splice(k, 1);
			letGoBeside(id);
			transact('readwrite', (s) => s.delete(id));
		},
	};
}

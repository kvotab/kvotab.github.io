/**
 * Keeping the model across a refresh, a crash and a window closed too soon.
 *
 * A model is an hour of somebody's work -- blocks drawn, equations typed, index
 * lists filled in -- and the page holds all of it in one JavaScript object. So
 * a draft of it is written down a moment after each change, and offered back
 * the next time the tool is opened.
 *
 * **A draft, not a file.** It is not a save: it lives in this browser, on this
 * machine, under this origin, and the way to keep a model is still *Save…*,
 * which writes a file the reader can put somewhere and send to somebody. The
 * offer says so.
 *
 * **One for each page that opens.** Every page has a draft of its own under an
 * id of its own, so two windows never write over one another's, and a page that
 * has just opened writes over nothing: what the window was working on before is
 * another page's draft, and stands until it is answered. Which one that was is
 * in `sessionStorage`, which is the window's and lasts a reload. Whether the
 * page that wrote a draft is still open is asked of the browser's locks: each
 * page holds one of its own for as long as it lives, and a lock goes with its
 * page however the page went, a crash included.
 *
 * **Where it is written.** Into the browser's database, which holds a 35 MB
 * assessment as easily as a test model (./browserdb.js). But a page on its way
 * out hears no more answers, and Safari lets nothing through that is asked of
 * the database then: so what has changed since the last write goes into
 * `localStorage` too, which is written at once, up to the few megabytes it
 * holds for the whole site. The next page to open moves it into the database.
 * Where there is no database, or it gives no answer, `localStorage` holds the
 * draft itself.
 *
 * **Why it can decline.** A model past what a browser will hold is *not* kept:
 * refusing loudly, with the size said, is the only honest answer, because a
 * draft that is silently not being written is worse than no draft at all.
 * Cleared site data and browsers with storage switched off behave the same way
 * and are handled the same way: every access is wrapped, and a failure turns
 * the feature off rather than the editor.
 */

import { browserStore, windowStore, storeHolds } from './browserstore.js';
import { browserDatabase, browsersIdb, NO_ANSWER, whyNotKept } from './browserdb.js';

/**
 * Where a draft is in `localStorage`, with the page's id after it. Versioned,
 * so an old shape is ignored rather than read.
 *
 * The name is two products old and stays that way: a storage key is where a
 * reader's unsaved work is, and renaming it to match a title discards that work
 * in every browser holding any -- silently, because the new name finds nothing.
 * See the same note in clipboard.js.
 */
const KEY = 'ecolego.draft.v1';

/** Which page's draft this window wrote last: in `sessionStorage`. */
const LAST = 'kompartment.draft.last';

/** The lock a page holds while it is open, with its id after it. */
const LOCK = 'kompartment.page.';

/**
 * The most a draft may be in `localStorage`, serialised.
 *
 * Under the usual 5 MB quota with room to spare: `setItem` throws when the
 * quota is exceeded, and a throw part-way through leaves the old draft gone
 * and the new one not written. Better to decide before writing.
 */
export const MOST = 3 * 1024 * 1024;

/** The most it may be in the database. The largest assessment here is 35 MB. */
export const MOST_BYTES = 64 * 1024 * 1024;

/** How long after the last edit the draft is written, at the least. */
export const SETTLE = 1000;

/**
 * And at the most. A model that takes long to write out is written less often:
 * writing it is held to a twenty-fifth of the time.
 */
const SETTLE_MOST = 6000;
const SETTLE_SHARE = 25;

/**
 * And the longest an edit waits, however many come after it: whoever types a
 * number every other second into a large model is never done typing.
 */
export const AT_LATEST = 10_000;

/** The time the writer goes by; a test has one of its own. */
const CLOCK = {
	now: () => performance.now(),
	after: (fn, ms) => setTimeout(fn, ms),
	drop: (id) => clearTimeout(id),
};

/** How many drafts of pages that are gone are kept, the newest. */
export const MOST_LEFT = 10;

/** How long a draft whose model is in a file as it stands is kept for the window that wrote it. */
const SAVED_FOR = 24 * 60 * 60 * 1000;

const NOTHING_KEPT = whyNotKept('');
const TOO_LARGE = whyNotKept('too large');

/** How many seconds a model may take to be written or read: ten, and one for every four million characters. */
const patienceFor = (bytes) => 10 + Math.ceil(bytes / 4e6);

/** And how many the browser may take to say which pages are open. */
const LOCKS_WITHIN = 3;

/** Whether this browser will hold anything at all. Asked once, and cheaply. */
export function available(store = browserStore()) {
	return storeHolds(store, KEY);
}

const keyOf = (id) => (id ? `${KEY}.${id}` : KEY);

/**
 * Writes a draft into `localStorage`, if it fits.
 *
 * @param {string} text    the model, serialised
 * @param {object} [meta]  what it is called and where it came from
 * @param {Storage|null} [store]
 * @param {string|null} [id]  the page's
 * @param {string[]} [over]   the drafts it takes the place of, by their pages' ids
 * @returns {{ok: true, bytes: number} | {ok: false, why: string, bytes: number}}
 */
export function keepText(text, meta = {}, store = browserStore(), id = null, over = []) {
	if (!store) return { ok: false, why: NOTHING_KEPT, bytes: 0 };
	const whole = `{"at":${Date.now()},"id":${JSON.stringify(id)},${over.length ? `"over":${JSON.stringify(over)},` : ''
	}"meta":${JSON.stringify(meta)},"raw":${text}}`;
	if (whole.length > MOST) {
		// And the old one goes, so a stale draft of a model that has since
		// grown is not offered back as though it were current.
		forget(store, id);
		return { ok: false, why: TOO_LARGE, bytes: whole.length };
	}
	try {
		store.setItem(keyOf(id), whole);
		return { ok: true, bytes: whole.length };
	} catch (e) {
		forget(store, id);
		return { ok: false, why: `the browser refused to store it (${e.name})`, bytes: whole.length };
	}
}

/** The same for a model as it is held. */
export function keep(raw, meta = {}, store = browserStore(), id = null) {
	let text;
	try {
		text = JSON.stringify(raw);
	} catch (e) {
		return { ok: false, why: `the model would not serialise (${e.message})`, bytes: 0 };
	}
	return keepText(text, meta, store, id);
}

/**
 * The draft in `localStorage` under a page's id, or null.
 *
 * Anything unreadable is treated as nothing: a half-written value, a draft
 * from an older shape of the file, a key somebody else's script wrote.
 */
export function draft(store = browserStore(), id = null) {
	if (!store) return null;
	let text;
	try {
		text = store.getItem(keyOf(id));
	} catch {
		return null;
	}
	if (!text) return null;
	try {
		const held = JSON.parse(text);
		if (!held || typeof held !== 'object' || !held.raw || typeof held.raw !== 'object') {
			return null;
		}
		return {
			raw: held.raw, meta: held.meta ?? {}, at: Number(held.at) || 0,
			...(Array.isArray(held.over) ? { over: held.over.map(String) } : {}),
		};
	} catch {
		return null;
	}
}

/** Forgets the draft in `localStorage`. */
export function forget(store = browserStore(), id = null) {
	if (!store) return;
	try { store.removeItem(keyOf(id)); } catch { /* nothing to do about it */ }
}

/** Every page's id with a draft in `localStorage`; null for one from before there were ids. */
function idsIn(store) {
	const ids = [null];
	try {
		for (let i = 0; i < (store?.length ?? 0); i++) {
			const key = store.key(i);
			if (key?.startsWith(`${KEY}.`) && key !== `${KEY}.probe`) ids.push(key.slice(KEY.length + 1));
		}
	} catch { /* what can be listed is what is looked at */ }
	return ids;
}

/** An id that sorts by when it was made and is not reused. */
export function newId() {
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * The drafts of every page of the tool in this browser, and this page's own.
 *
 * What a draft says of itself (`about`) is kept apart from the model in it, so
 * that a page starting up reads a few hundred bytes for each and not the
 * models.
 *
 * @param {object} [o]
 * @param {IDBFactory|null} [o.idb]
 * @param {Storage|null} [o.store]   `localStorage`
 * @param {Storage|null} [o.tab]     `sessionStorage`
 * @param {LockManager|null} [o.locks]
 * @param {string} [o.id]            this page's
 * @param {EventTarget} [o.page]     what says that the page goes, and that it is back
 * @param {number} [o.second]        how long a second of waiting is, in ms
 */
export function draftStore({
	idb = browsersIdb(),
	store = browserStore(),
	tab = windowStore(),
	locks = globalThis.navigator?.locks ?? null,
	id = newId(),
	page = globalThis,
	second = 1000,
} = {}) {
	const db = browserDatabase({
		idb,
		page,
		second,
		name: 'kompartment.drafts',
		build: (made) => {
			made.createObjectStore('about', { keyPath: 'id' });
			made.createObjectStore('models');
		},
	});
	const BOTH = ['about', 'models'];

	/** Which page's draft this window wrote last, as it stood when this page opened. */
	let before = null;
	try { before = tab?.getItem(LAST) ?? null; } catch { /* a window that keeps nothing has no last */ }

	/** Drafts the database would not take, where they are: id -> `{ about, text }`. */
	const outside = new Map();
	/** The drafts this page's model was restored from: gone once it is written as this page's. */
	const takenOver = new Set();
	/** The id of a draft that was written apart from this page's as the page went: see `hurry`. */
	let apartAs = null;

	// --- which pages are open -------------------------------------------------

	let wanted = false;
	let letGo = null;
	/** Holds this page's lock, for as long as the page is open or until `pause`. */
	const hold = () => {
		if (wanted || !locks?.request) return;
		wanted = true;
		Promise.resolve(locks.request(LOCK + id, () => (wanted
			? new Promise((resolve) => { letGo = resolve; }) : null)))
			.catch(() => { /* no locks here: see `openPages` */ });
	};
	const release = () => {
		wanted = false;
		letGo?.();
		letGo = null;
	};

	/** The ids of the pages open now, or null where the browser does not say. */
	const openPages = async () => {
		if (!locks?.query) return null;
		try {
			let late = null;
			const { held = [] } = await Promise.race([locks.query(),
				new Promise((_, no) => { late = setTimeout(() => no(new Error(NO_ANSWER)), LOCKS_WITHIN * second); })]).finally(() => clearTimeout(late));
			return new Set(held.map((l) => String(l.name)).filter((n) => n.startsWith(LOCK)).map((n) => n.slice(LOCK.length)));
		} catch {
			return null;
		}
	};

	// --- reading ----------------------------------------------------------------

	const aboutOf = (d) => ({
		id: String(d.id), at: Number(d.at) || 0, bytes: Number(d.bytes) || 0,
		meta: d.meta && typeof d.meta === 'object' ? d.meta : {}, handle: d.handle ?? null, offered: !!d.offered,
	});

	/**
	 * What pages on their way out left in `localStorage`, moved into the
	 * database: it holds more, and `localStorage` is the whole site's. One that
	 * was restored from another a moment before takes the other's place.
	 */
	const moveIn = async () => {
		for (const key of idsIn(store)) {
			const copy = draft(store, key);
			if (!copy) continue;
			// One from before there were ids gets one that is the same each time.
			const page = key ?? `earlier-${copy.at.toString(36)}`;
			const text = JSON.stringify(copy.raw);
			const was = await db.run(['about'], 'readonly', (tx) => tx.objectStore('about').get(page));
			if (was.ok && was.result?.at >= copy.at) { forget(store, key); continue; }
			// Only the database holds the way back to a file, and what it has here is
			// of an earlier draft, which may have been of another model: it goes
			// along where this one says that it was in that very file, and not else.
			const file = copy.meta.fileId;
			const sameFile = file != null && was.result?.meta?.fileId === file;
			const about = {
				...aboutOf({ id: page, handle: sameFile ? was.result.handle : null }), at: copy.at, meta: copy.meta, bytes: text.length,
			};
			const over = (copy.over ?? []).filter((d) => d !== page);
			const did = was.ok ? await db.run(BOTH, 'readwrite', (tx) => {
				tx.objectStore('about').put(about);
				tx.objectStore('models').put(text, page);
				for (const gone of over) {
					tx.objectStore('about').delete(gone);
					tx.objectStore('models').delete(gone);
				}
			}) : was;
			for (const gone of over) { forget(store, gone); outside.delete(gone); }
			if (did.ok) forget(store, key);
			else outside.set(page, { about, text, key });
		}
	};

	const removeAll = async (ids) => {
		for (const gone of ids) {
			const there = outside.get(gone);
			if (there) { forget(store, there.key); outside.delete(gone); }
			forget(store, gone);
		}
		if (!ids.length) return;
		await db.run(BOTH, 'readwrite', (tx) => {
			for (const gone of ids) {
				tx.objectStore('about').delete(gone);
				tx.objectStore('models').delete(gone);
			}
		});
	};

	return {
		id,

		hold,
		release,

		/**
		 * What there is to offer, without the models themselves.
		 *
		 * `own` is what this window was working on before this page, or null, and
		 * `left` the drafts of pages that are gone, newest first. Each is `{ id,
		 * at, bytes, meta, handle, offered, open }`; `open` says that the page is
		 * still there, which for `own` means that this window is a copy of
		 * another. Where the browser does not say which pages are open, none is
		 * taken to be.
		 */
		async look() {
			await moveIn();
			const got = await db.run(['about'], 'readonly', (tx) => tx.objectStore('about').getAll());
			const all = (got.ok && Array.isArray(got.result) ? got.result : [])
				.filter((d) => d && d.id && d.id !== id && !outside.has(String(d.id))).map(aboutOf);
			for (const { about } of outside.values()) if (about.id !== id) all.push(about);
			const open = await openPages();
			for (const d of all) d.open = !!open?.has(d.id);
			all.sort((a, b) => b.at - a.at);
			const own = all.find((d) => d.id === before) ?? null;
			const gone = all.filter((d) => d !== own && !d.open);
			// A model that is in a file as it stands needs no draft: it is kept a
			// day, for a window that comes back to it, and never offered to another.
			// One with an edit to its text that was not applied is not all in a file.
			const saved = (d) => d.meta.unsaved === false && !d.meta.typed;
			const unsaved = gone.filter((d) => !saved(d));
			const left = unsaved.slice(0, MOST_LEFT);
			const now = Date.now();
			await removeAll([
				...unsaved.slice(MOST_LEFT),
				...gone.filter((d) => saved(d) && now - d.at > SAVED_FOR),
			].map((d) => d.id));
			return { own, left };
		},

		/** The model in a draft, as text, or null where it is no longer there. */
		async read(which) {
			const there = outside.get(which);
			if (there) return there.text;
			const got = await db.run(['models'], 'readonly', (tx) => tx.objectStore('models').get(which), { patience: patienceFor(MOST_BYTES) });
			return got.ok && typeof got.result === 'string' ? got.result : null;
		},

		/** Lets drafts go. */
		remove: (...ids) => removeAll(ids),

		/** Marks drafts as offered, so that no other window offers them again. */
		async offered(...ids) {
			await db.run(['about'], 'readwrite', (tx) => {
				const s = tx.objectStore('about');
				for (const which of ids) {
					const req = s.get(which);
					req.onsuccess = () => { if (req.result) s.put({ ...req.result, offered: true }); };
				}
			});
		},

		/** This page's model came from the draft `which`: it goes when this page's own is written. */
		takeOver(which) {
			takenOver.add(which);
		},

		/**
		 * This page's draft, written.
		 *
		 * @param {object} d
		 * @param {string} d.text   the model
		 * @param {object} d.meta   see `draftMeta` in app.js
		 * @param {FileSystemFileHandle|null} [d.handle]  the file it was last saved in
		 * @returns {Promise<{ok: true, bytes: number} | {ok: false, why: string, bytes: number}>}
		 */
		async write({ text, meta, handle = null }) {
			const bytes = text.length;
			const about = { id, at: Date.now(), bytes, meta, offered: false };
			const old = [...takenOver].filter((d) => d !== id);
			const put = (more) => db.run(BOTH, 'readwrite', (tx) => {
				tx.objectStore('about').put({ ...about, ...more });
				tx.objectStore('models').put(text, id);
				for (const gone of old) {
					tx.objectStore('about').delete(gone);
					tx.objectStore('models').delete(gone);
				}
			}, { patience: patienceFor(bytes) });
			let did = bytes > MOST_BYTES ? { ok: false, why: 'too large' } : await put(handle ? { handle } : {});
			// A handle a browser will not keep is not worth the draft.
			if (!did.ok && handle && did.why === 'DataCloneError') did = await put({});
			let kept = did.ok ? { ok: true, bytes } : null;
			if (kept) forget(store, id);
			else kept = keepText(text, meta, store, id);
			if (!kept.ok) {
				return { ok: false, why: whyNotKept(did.why === 'too large' ? '' : did.why, kept.why), bytes };
			}
			try { tab?.setItem(LAST, id); } catch { /* the next page takes it for another window's */ }
			for (const gone of old) {
				takenOver.delete(gone);
				if (!did.ok) await removeAll([gone]);
				else { forget(store, outside.get(gone)?.key ?? gone); outside.delete(gone); }
			}
			// The page was away and is back: what it left behind as it went is in this one.
			if (apartAs) { const gone = apartAs; apartAs = null; await removeAll([gone]); }
			return kept;
		},

		/**
		 * This page's draft while the page is on its way out: into `localStorage`,
		 * which is written at once, and into the database for what gets through.
		 *
		 * `apart`, it is written as another page's: the draft this page has is of a
		 * model that is nowhere else yet (./aside.js), and stays beside it.
		 */
		hurry({ text, meta, handle = null }, { apart = false } = {}) {
			if (apart) apartAs ??= newId();
			const as = apart ? apartAs : id;
			const old = [...takenOver].filter((d) => d !== id);
			const kept = keepText(text, meta, store, as, old);
			const about = { id: as, at: Date.now(), bytes: text.length, meta, offered: false, ...(handle ? { handle } : {}) };
			const begun = db.now(BOTH, (tx) => {
				tx.objectStore('about').put(about);
				tx.objectStore('models').put(text, as);
				for (const gone of old) {
					tx.objectStore('about').delete(gone);
					tx.objectStore('models').delete(gone);
				}
			});
			if (kept.ok || begun) {
				try { tab?.setItem(LAST, as); } catch { /* as in `write` */ }
			}
			return kept.ok || begun;
		},
	};
}

/**
 * A writer that waits for the typing to stop.
 *
 * One keystroke is not worth serialising a model for, and a model that takes
 * 40 ms to stringify would make every keystroke cost that. `SETTLE` after the
 * last edit is late enough to be free and early enough to be worth having.
 *
 * `take` gives the model as it stands when it is written -- `{ text, meta,
 * handle }`, or null for one that is not worth a draft, which takes away the
 * draft there was. `onRefused` is called the first time a model turns out not
 * to fit, and not again until one does or another model is there (`of`) -- so
 * the reader is told once that this model is not being kept, rather than every
 * second for as long as they work on it.
 *
 * @param {object} o
 * @param {ReturnType<typeof draftStore>} o.drafts
 * @param {() => {text: string, meta: object, handle?: any}|null} o.take
 * @param {(r: {why: string, bytes: number}) => void} [o.onRefused]
 * @param {number} [o.settle]  how long it waits, at the least
 * @param {number} [o.latest]  how long an edit waits, at the most
 * @param {typeof CLOCK} [o.clock]
 */
export function autosaver({ drafts, take, onRefused = null, settle = SETTLE, latest = AT_LATEST, clock = CLOCK }) {
	let timer = null;
	let writing = false;
	/** The last write, as a promise. */
	let going = null;
	/** Something has changed that no write under way has with it, and since when. */
	let owed = false;
	let since = null;
	/** Whether it has been said that the model is not kept, and of which. */
	let said = false;
	let saidOf = null;
	let cost = 0;
	let bytes = 0;
	let at = null;

	const wait = () => Math.min(SETTLE_MOST, Math.max(settle, cost * SETTLE_SHARE));

	const write = () => {
		if (timer) { clock.drop(timer); timer = null; }
		if (!writing) going = written();
		return going;
	};

	const written = async () => {
		writing = true;
		owed = false;
		since = null;
		// Whatever goes wrong in one write, the next edit is written.
		try {
			const began = clock.now();
			const what = take();
			cost = clock.now() - began;
			if (what) {
				bytes = what.text.length;
				const r = await drafts.write(what);
				at = r.ok ? Date.now() : null;
				const of = what.of ?? null;
				if (r.ok) said = false;
				else if (!said || saidOf !== of) { said = true; saidOf = of; onRefused?.(r); }
			} else {
				at = null;
				said = false;
				await drafts.remove(drafts.id);
			}
		} finally {
			writing = false;
			if (owed) note();
		}
	};

	const note = () => {
		const now = clock.now();
		owed = true;
		since ??= now;
		if (timer) clock.drop(timer);
		timer = clock.after(write, Math.max(0, Math.min(wait(), since + latest - now)));
	};

	return {
		/** An edit happened; write it when the typing stops. */
		note,

		/** Write it now, if there is anything to: the window is put behind another. */
		now() {
			if (timer) return write();
			return Promise.resolve();
		},

		/** Writes it now, as it stands, and says whether it is kept. */
		async keep() {
			// One under way may be of the model that was here before.
			if (writing) await going.catch(() => {});
			await write();
			return at !== null;
		},

		/**
		 * The page is going: what has not been written yet goes now, however it can,
		 * and `apart` where the draft there is has to stay.
		 */
		flush({ apart = false } = {}) {
			if (!owed && !writing) return;
			// Worked out for nothing past what gets through: see ./browserdb.js.
			if (bytes > 2 * MOST) return;
			const what = take();
			if (what) drafts.hurry(what, { apart });
		},

		/** When the draft was last written, or null: none is kept of this model. */
		get at() { return at; },

		get pending() { return owed || writing; },
	};
}

/** "3 minutes ago", for the offer. */
export function howLongAgo(ms, at = Date.now()) {
	const s = Math.max(0, Math.round((at - ms) / 1000));
	if (s < 45) return 'a moment ago';
	const m = Math.round(s / 60);
	if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
	const h = Math.round(m / 60);
	if (h < 36) return `${h} hour${h === 1 ? '' : 's'} ago`;
	const d = Math.round(h / 24);
	return `${d} day${d === 1 ? '' : 's'} ago`;
}

/**
 * The browser's own database, IndexedDB, reached in one place.
 *
 * It is where what is too large for `localStorage` (./browserstore.js) is kept:
 * the models put aside (./aside.js), the draft of every open window
 * (./autosave.js) and the files opened lately (./recent.js). It holds a 35 MB
 * assessment as easily as a test model.
 *
 * Nothing here throws. A private window, storage switched off, a quota spent, a
 * database that gives no answer: each leaves a page that works and keeps
 * nothing, so an answer is `{ok: false, why}` and what it means is the caller's
 * to say.
 *
 * **As the page goes.** A page left for another is kept by the browser, to come
 * back to, and in Safari a transaction it was in the middle of is kept as it
 * stands: whatever any other page asks of the same stores waits for it, for as
 * long as that page is kept. So what is under way as the page goes is taken
 * back, which lets the others in at once, and is asked again if the page is
 * shown once more; and what is asked while it is away waits for that. Whoever
 * asked notices that it took its time, and nothing else. What must not be lost
 * with a page that never comes back is written elsewhere as it goes: see
 * `hurry` in ./aside.js and in ./autosave.js.
 *
 * **Without an answer.** The page has to work where one never comes, whatever
 * is behind it: a page of another version, a browser at fault. So a question is
 * waited for as long as it can reasonably take and then given up, and nothing
 * more is asked for a while.
 */

/** How many seconds an answer is waited for, where the caller does not say. */
const PATIENCE = 5;

/** How long nothing is asked after a question that got no answer, in ms; twice as long after the next. */
const SILENCE = 30_000;

/** The answer to a question that is given up. */
export const NO_ANSWER = 'no answer';

/**
 * The browser's own, or null where there is none. A browser that keeps a page
 * from its storage may throw at the name itself, as one does at `localStorage`
 * with every cookie blocked: that is no database either.
 */
export function browsersIdb() {
	try {
		return globalThis.indexedDB ?? null;
	} catch {
		return null;
	}
}

/**
 * Why something was not kept, in words, from the `why` of an answer; or
 * `other`, where that says it better.
 */
export function whyNotKept(why, other = 'this browser is not keeping anything') {
	return why === 'QuotaExceededError' ? 'this browser has no room left for it'
		: why === NO_ANSWER ? 'the browser’s own storage gives no answer, which closing the browser and opening it again puts right'
			: why === 'too large' ? 'it is larger than a browser will hold' : other;
}

/**
 * A database by its name.
 *
 * @param {object} o
 * @param {IDBFactory|null} [o.idb]  the browser's, or null for none
 * @param {string} o.name
 * @param {number} [o.version]
 * @param {(db: IDBDatabase, from: number) => void} o.build  makes the stores there are not yet
 * @param {EventTarget} [o.page]  what says that the page goes, and that it is back
 * @param {number} [o.second]     how long a second of waiting is, in ms
 */
export function browserDatabase({
	idb = browsersIdb(), name, version = 1, build, page = globalThis, second = 1000,
}) {
	let opening = null;
	/** The connection while it stands, for `now`, which has no time to ask for one. */
	let open = null;

	/** What is under way: called, each takes itself back. */
	const underWay = new Set();
	/** While the page is away, `{ again, shown }`: a promise that it is shown again, and what settles it. */
	let away = null;
	page?.addEventListener?.('pagehide', () => {
		if (!away) {
			away = {};
			away.again = new Promise((resolve) => { away.shown = resolve; });
		}
		for (const takeBack of [...underWay]) takeBack();
	});
	page?.addEventListener?.('pageshow', () => {
		const was = away;
		away = null;
		was?.shown();
	});

	/** Until when nothing is asked, and how many questions in a row have had no answer. */
	let silentUntil = 0;
	let unanswered = 0;

	/** How many questions wait to begin: for the connection, or for the page to be back. */
	let behind = 0;

	/**
	 * Something asked of the browser: settled once, by its answer, by being taken
	 * back as the page goes, or by `patience` seconds without one. The seconds
	 * are counted one at a time, so that those a page or a computer sleeps
	 * through are not among them.
	 *
	 * @param {number} patience
	 * @param {(end: (did: object) => void) => (() => void)} ask  begins it, and gives back what undoes it
	 */
	const answered = (patience, ask) => new Promise((resolve) => {
		let undo = null;
		let over = false;
		let waited = 0;
		let clock = null;
		const end = (did) => {
			if (over) return;
			over = true;
			clearInterval(clock);
			underWay.delete(takeBack);
			if (did.ok) unanswered = 0;
			resolve(did);
		};
		const giveUp = (why) => {
			end({ ok: false, why });
			try { undo?.(); } catch { /* it is over in the browser too */ }
		};
		const takeBack = () => giveUp('left');
		underWay.add(takeBack);
		clock = setInterval(() => {
			waited += 1;
			if (waited < patience) return;
			silentUntil = Date.now() + SILENCE * 2 ** Math.min(unanswered, 5);
			unanswered += 1;
			giveUp(NO_ANSWER);
		}, second);
		undo = ask(end);
	});

	const connect = () => {
		if (opening) return opening;
		const trying = answered(PATIENCE, (end) => {
			if (!idb) { end({ ok: false, why: 'no database' }); return null; }
			let req;
			try {
				req = idb.open(name, version);
			} catch {
				end({ ok: false, why: 'no database' });
				return null;
			}
			let given = false;
			req.onupgradeneeded = (ev) => {
				try { build(req.result, ev?.oldVersion ?? 0); } catch { /* there already */ }
			};
			req.onsuccess = () => {
				const db = req.result;
				// One nobody waits for any longer is not left open.
				if (given) { try { db.close(); } catch { /* closed already */ } return; }
				const gone = () => { if (open === db) { open = null; opening = null; } };
				// Another window upgrading the database, or deleting it, waits for
				// every connection to close: this one closes rather than keep it
				// waiting for as long as this window is open, and the next write
				// opens it again.
				db.onversionchange = () => {
					try { db.close(); } catch { /* closed already */ }
					gone();
				};
				// ... and one the browser closes itself, as when site data is cleared.
				db.onclose = gone;
				open = db;
				end({ ok: true, db });
			};
			req.onerror = () => end({ ok: false, why: 'no database' });
			req.onblocked = () => end({ ok: false, why: 'no database' });
			// Being made, it is a transaction like any other.
			return () => { given = true; req.transaction?.abort(); };
		});
		opening = trying;
		// A failure is not remembered: the next write asks again, since a quota is
		// freed and a blocked upgrade goes through.
		if (idb) trying.then((did) => { if (!did.ok && opening === trying) opening = null; });
		return trying;
	};

	/** The connection, once the page is there to ask on it. */
	const ready = async () => {
		while (away) await away.again;
		if (Date.now() < silentUntil) return { ok: false, why: NO_ANSWER };
		return connect();
	};

	const attempt = (db, stores, mode, fn, patience) => answered(patience, (end) => {
		let tx;
		let asked = null;
		try {
			tx = db.transaction(stores, mode);
			asked = fn(tx);
		} catch (e) {
			// Half of what it was asked for is not left standing.
			try { tx?.abort?.(); } catch { /* it never began */ }
			end({ ok: false, why: e?.name ?? 'error', closed: !tx && e?.name === 'InvalidStateError' });
			return null;
		}
		const no = () => end({ ok: false, why: tx.error?.name ?? 'error' });
		tx.oncomplete = () => end({
			ok: true,
			result: typeof asked === 'function' ? asked() : asked ? asked.result : null,
		});
		tx.onerror = no;
		tx.onabort = no;
		return () => tx.abort();
	});

	return {
		/**
		 * One transaction over `stores`.
		 *
		 * @param {string[]} stores
		 * @param {'readonly'|'readwrite'} mode
		 * @param {(tx: IDBTransaction) => IDBRequest|(() => any)|void} fn  asks for
		 *   what it wants, and gives back the request whose answer is the result, or
		 *   what works the result out once everything is in; asked again where the
		 *   page went in the middle of it and is back
		 * @param {{patience?: number}} [how]  how many seconds it may take
		 * @returns {Promise<{ok: true, result: any}|{ok: false, why: string}>}  begun
		 *   in the same turn where the connection stands, since what is drawn next
		 *   may take a while, and never before what was asked for earlier
		 */
		async run(stores, mode, fn, { patience = PATIENCE } = {}) {
			for (let opened = 0; ;) {
				let made = { ok: true, db: open };
				if (!open || away || behind || Date.now() < silentUntil) {
					behind += 1;
					try { made = await ready(); } finally { behind -= 1; }
				}
				const { ok, db, why } = made;
				if (!ok) {
					if (why === 'left') continue;
					return { ok, why };
				}
				// Gone while the connection was made.
				if (away) continue;
				const did = await attempt(db, stores, mode, fn, patience);
				if (did.why === 'left') continue;
				// A connection closed under the page, which Safari does when its
				// database process is started again: opened once more, once.
				if (!did.closed || opened) return did;
				opened += 1;
				if (open === db) { open = null; opening = null; }
			}
		},

		/**
		 * A write begun at once, on the connection already open, and told to
		 * finish without waiting to be heard: what a page on its way out still
		 * gets through, in Chrome and up to about 800 kB. Safari lets nothing
		 * through that is begun then, so what matters is also written elsewhere;
		 * told to finish, it keeps nobody waiting there either.
		 *
		 * @returns {boolean} whether it was begun
		 */
		now(stores, fn) {
			if (!open) return false;
			let tx = null;
			try {
				tx = open.transaction(stores, 'readwrite');
				fn(tx);
				// Where it cannot be told to, it is not left standing.
				if (tx.commit) tx.commit();
				else if (away) tx.abort();
				return !!tx.commit || !away;
			} catch {
				try { tx?.abort?.(); } catch { /* it never began */ }
				return false;
			}
		},
	};
}

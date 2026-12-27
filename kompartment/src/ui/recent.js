/**
 * The files opened and saved lately, to be opened again from the start window.
 *
 * Only where a browser gives the page a file it can go back to
 * (./filehandles.js): Chrome and Edge. What is kept is the browser's own way to
 * the file, with its name and the model's, and never what was in it: a file
 * opened again is the file as it is by then, and the browser asks before the
 * page may read it on another visit. The list is this browser's and goes
 * nowhere.
 *
 * Several windows write to the one list, so it is read again before anything
 * is added to it and when it is shown.
 */

import { browserDatabase, browsersIdb } from './browserdb.js';

/** How many are kept. */
export const MOST_RECENT = 8;

const STORE = 'files';

/** Whether two handles are to one file. A handle that cannot be asked is not. */
async function sameFile(a, b) {
	try {
		return a === b || !!await a.isSameEntry?.(b);
	} catch {
		return false;
	}
}

/**
 * The list: in this window, and in the browser's database where there is one.
 *
 * @param {object} [o]
 * @param {IDBFactory|null} [o.idb]
 * @param {number} [o.most]
 */
export function recentFiles({ idb = browsersIdb(), most = MOST_RECENT } = {}) {
	/** Newest first: `{ id, name, title, at, handle }`. */
	let entries = [];
	const db = browserDatabase({
		idb,
		name: 'kompartment.recent',
		build: (made) => made.createObjectStore(STORE, { keyPath: 'id' }),
	});
	let doing = Promise.resolve();
	/** One change at a time: each reads the list, and another between would be written over. */
	const inTurn = (fn) => {
		const done = doing.then(fn, fn);
		doing = done.catch(() => {});
		return done;
	};

	const read = async () => {
		const got = await db.run([STORE], 'readonly', (tx) => tx.objectStore(STORE).getAll());
		// Nothing to be had is not an empty list: what this window has stands.
		if (!got.ok || !Array.isArray(got.result)) return;
		entries = got.result
			.filter((e) => e?.handle && typeof e.name === 'string')
			.sort((a, b) => b.at - a.at)
			.slice(0, most);
	};

	return {
		/** Newest first, as last read. */
		list: () => entries.map(({ id, name, title, at }) => ({ id, name, title, at })),

		/** The browser's handle to one of them; null once it is off the list. */
		handle: (id) => entries.find((e) => e.id === id)?.handle ?? null,

		/** Reads what every window has put there. */
		load: () => inTurn(read),

		/**
		 * A file opened, or written to: it goes first, and the last past `most`
		 * goes off the list.
		 *
		 * @param {{handle: object, name: string, title?: string}} file
		 */
		note: ({ handle, name, title = '' }) => inTurn(async () => {
			await read();
			const same = [];
			for (const e of entries) if (await sameFile(handle, e.handle)) same.push(e);
			const at = Math.max(Date.now(), (entries[0]?.at ?? 0) + 0.001);
			const entry = {
				id: same[0]?.id ?? `${at.toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
				name, title, at, handle,
			};
			entries = [entry, ...entries.filter((e) => !same.includes(e))];
			const gone = [...same.slice(1), ...entries.splice(most)];
			await db.run([STORE], 'readwrite', (tx) => {
				const s = tx.objectStore(STORE);
				for (const g of gone) s.delete(g.id);
				s.put(entry);
			});
		}),

		/** Takes one off the list; the file is left as it is. */
		drop: (id) => inTurn(async () => {
			entries = entries.filter((e) => e.id !== id);
			await db.run([STORE], 'readwrite', (tx) => { tx.objectStore(STORE).delete(id); });
		}),

		/** Empties the list. */
		clear: () => inTurn(async () => {
			entries = [];
			await db.run([STORE], 'readwrite', (tx) => { tx.objectStore(STORE).clear(); });
		}),
	};
}

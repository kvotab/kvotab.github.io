/**
 * What this browser keeps for the tool, reached in one place.
 *
 * `localStorage` is where the conveniences live: which panels are up, the
 * zoom of the matrix, the engine chosen beside Run, a draft of the model. It
 * is also the one browser object that can refuse at every step. Reaching for
 * it throws where site data is blocked; a read or a write throws in a frame
 * without the permission; a write throws when the quota is spent, and in some
 * private windows always. None of that may stop a page that works without
 * storage, so nothing here throws: a value that cannot be read is a value not
 * kept, and a write that is refused says so and no more.
 *
 * The rest of `src/` names `localStorage` nowhere (`test/lint.js` checks):
 * a read outside a `try` is a page that does not start for some reader. What is
 * too large for it is in the browser's database: see ./browserdb.js.
 */

/** `localStorage`, or null where reaching for it throws -- which it does. */
export function browserStore() {
	try {
		// Not `typeof localStorage` alone: in a browser with site data blocked
		// the *access* throws, not the lookup.
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

/**
 * `sessionStorage`, which is one window's own: it lasts a reload and goes with
 * the window. Null where reaching for it throws.
 */
export function windowStore() {
	try {
		return typeof sessionStorage === 'undefined' ? null : sessionStorage;
	} catch {
		return null;
	}
}

/**
 * Whether a store will hold anything at all: one write and its removal,
 * tried beside `key`.
 */
export function storeHolds(store, key) {
	if (!store) return false;
	try {
		const probe = `${key}.probe`;
		store.setItem(probe, '1');
		store.removeItem(probe);
		return true;
	} catch {
		return false;
	}
}

/** The text kept under `key`, or null: none was kept, or none can be read. */
export function storedText(key) {
	try {
		return browserStore()?.getItem(key) ?? null;
	} catch {
		return null;
	}
}

/**
 * Keeps `text` under `key`, or takes away what was kept for null.
 *
 * @returns {boolean} whether the browser took it
 */
export function storeText(key, text) {
	try {
		const store = browserStore();
		if (!store) return false;
		if (text == null) store.removeItem(key);
		else store.setItem(key, String(text));
		return true;
	} catch {
		return false;
	}
}

/**
 * A choice between on and off: what was kept, or `unsaid` where the reader
 * has not said (or the browser kept nothing).
 */
export function storedChoice(key, unsaid) {
	const text = storedText(key);
	return text === 'on' ? true : text === 'off' ? false : unsaid;
}

/** Keeps a choice between on and off. */
export function storeChoice(key, on) {
	return storeText(key, on ? 'on' : 'off');
}

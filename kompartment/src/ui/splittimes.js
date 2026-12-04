/**
 * What solving each model has taken in this browser, whole and in parts.
 *
 * Whether a model is worth solving in its independent parts is decided by
 * what the two ways have been timed to take *here* (see *MEASURED* in
 * ../sim/split.js): the same model that gains fourfold from its parts in one
 * browser on one machine can lose by as much in another. The worker that
 * runs a model times it and says what it found; this is where that is kept,
 * so the next visit starts from what the last one learned rather than from a
 * guess at the model's shape.
 *
 * **Kept per browser, not in the model.** It is a fact about this machine and
 * this browser, as the number of cores is (see ./cores.js), and it changes no
 * number of a run: a model sent to a colleague should not arrive with the
 * timings of the machine it was written on.
 *
 * A record is filed under a short name of the model's state layout and of the
 * simulation settings its solve follows, which the worker makes: nothing of
 * the model itself is written here, and a model changed in a way that moves
 * its states, or run over another span, is simply another name. The list is
 * kept short -- the models of the last few months, not every one ever opened
 * -- and the least recently run goes first.
 */

const KEY = 'kompartment.split';

/** How many records are kept. Each is under a kilobyte. */
export const MOST_RECORDS = 60;

/**
 * What this page holds, so a browser whose storage refuses -- a private
 * window, blocked site data -- still learns for as long as the page is open.
 * `null` until the stored ones have been read.
 */
let held = null;

/** Where the records are stored: the browser's, or whatever a test hands in. */
let store = null;

/** Reads through `storage` instead of the browser's, and forgets what was read. For tests. */
export function useStorage(storage) {
	store = storage;
	held = null;
}

function storage() {
	if (store) return store;
	return typeof localStorage === 'undefined' ? null : localStorage;
}

const isRecord = (r) => r != null && typeof r === 'object' && !Array.isArray(r);

function read() {
	if (held) return held;
	held = {};
	try {
		const text = storage()?.getItem(KEY);
		const parsed = text ? JSON.parse(text) : null;
		if (isRecord(parsed)) {
			for (const [name, record] of Object.entries(parsed)) if (isRecord(record)) held[name] = record;
		}
	} catch {
		// Nothing readable is nothing learned: the next run starts afresh.
		held = {};
	}
	return held;
}

/**
 * Every record held, by name, for a run to be sent with: the worker looks its
 * own model up in them.
 *
 * @returns {Record<string, object>}
 */
export function splitTimes() {
	const out = {};
	for (const [name, record] of Object.entries(read())) {
		const { at: _at, ...times } = record;
		out[name] = times;
	}
	return out;
}

/**
 * Keeps what a run timed, under the name the worker gave it.
 *
 * @param {string} name
 * @param {object} record  see `timesAfter` in ../sim/split.js
 * @param {number} [now]   when, for the order they are let go in
 */
export function keepSplitTimes(name, record, now = Date.now()) {
	if (typeof name !== 'string' || !name || !isRecord(record)) return;
	const all = read();
	all[name] = { ...record, at: now };
	const names = Object.keys(all);
	if (names.length > MOST_RECORDS) {
		names.sort((a, b) => (all[a].at ?? 0) - (all[b].at ?? 0));
		for (const old of names.slice(0, names.length - MOST_RECORDS)) delete all[old];
	}
	try {
		storage()?.setItem(KEY, JSON.stringify(all));
	} catch {
		// Not stored, which a private window refuses: `held` keeps it for
		// this page, which is as long as such a window keeps anything.
	}
}

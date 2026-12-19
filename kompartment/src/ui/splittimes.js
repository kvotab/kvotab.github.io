/**
 * What solving each model has taken in this browser, whole and in parts, and
 * how it was last divided into parts.
 *
 * Whether a model is worth solving in its independent parts is decided by
 * what the two ways have been timed to take *here* (see *MEASURED* in
 * ../sim/split.js): the same model that gains fourfold from its parts in one
 * browser on one machine can lose by as much in another. The worker that
 * runs a model times it and says what it found; this is where that is kept,
 * so the next visit starts from what the last one learned rather than from a
 * guess at the model's shape.
 *
 * And how the last split of a model that worked divided it: which materials
 * each part held, by number, and on how many workers. A run's parts can then
 * start while the whole model is built, as they do when a model is run again
 * in one page (`partsAhead` in ../worker/sim-worker.js), in the first run of
 * a page opened again too, or after a Stop.
 *
 * **Kept per browser, not in the model.** It is a fact about this machine and
 * this browser, as the number of cores is (see ./cores.js), and it changes no
 * number of a run: a model sent to a colleague should not arrive with the
 * timings of the machine it was written on.
 *
 * A record is filed under a short name the worker makes -- of the model's
 * state layout and the simulation settings its solve follows, for its times;
 * of its name, its materials, its solve and split settings and the cores it is
 * given, for its division -- and holds numbers only: nothing of the model
 * itself is written here, and a model changed in a way that moves its states,
 * or run over another span, is simply another name. The lists are kept short
 * -- the models of the last few months, not every one ever opened -- and the
 * least recently run goes first.
 */

import { browserStore } from './browserstore.js';

/** Where the times are kept. */
const KEY = 'kompartment.split';

/** And where the divisions are. */
const DIVISIONS = 'kompartment.divisions';

/** How many records are kept of each. A record of times is under a kilobyte, and so is a division of a model in 32 parts. */
export const MOST_RECORDS = 60;

/**
 * What this page holds, by key, so a browser whose storage refuses -- a
 * private window, blocked site data -- still learns for as long as the page
 * is open. A key not read yet has none.
 */
const held = new Map();

/** Where the records are stored: the browser's, or whatever a test hands in. */
let store = null;

/** Reads through `storage` instead of the browser's, and forgets what was read. For tests. */
export function useStorage(storage) {
	store = storage;
	held.clear();
}

const storage = () => store ?? browserStore();

const isRecord = (r) => r != null && typeof r === 'object' && !Array.isArray(r);

function read(key) {
	if (held.has(key)) return held.get(key);
	let records = Object.create(null);
	try {
		const text = storage()?.getItem(key);
		const parsed = text ? JSON.parse(text) : null;
		if (isRecord(parsed)) {
			for (const [name, record] of Object.entries(parsed)) if (isRecord(record)) records[name] = record;
		}
	} catch {
		// Nothing readable is nothing learned: the next run starts afresh.
		records = Object.create(null);
	}
	held.set(key, records);
	return records;
}

/** Every record under `key`, by name, without when each was kept. */
function recordsOf(key) {
	const out = {};
	for (const [name, record] of Object.entries(read(key))) {
		const { at: _at, ...rest } = record;
		out[name] = rest;
	}
	return out;
}

/**
 * Keeps `record` under `name` in `key`'s list, or lets the one there go where
 * `record` is null, and lets the least recently kept go past `MOST_RECORDS`.
 */
function keep(key, name, record, now) {
	const all = read(key);
	if (record == null) {
		if (!Object.hasOwn(all, name)) return;
		delete all[name];
	} else {
		all[name] = { ...record, at: now };
		const names = Object.keys(all);
		if (names.length > MOST_RECORDS) {
			names.sort((a, b) => (all[a].at ?? 0) - (all[b].at ?? 0));
			for (const old of names.slice(0, names.length - MOST_RECORDS)) delete all[old];
		}
	}
	try {
		storage()?.setItem(key, JSON.stringify(all));
	} catch {
		// Not stored, which a private window refuses: `held` keeps it for
		// this page, which is as long as such a window keeps anything.
	}
}

/**
 * Every record held, by name, for a run to be sent with: the worker looks its
 * own model up in them.
 *
 * @returns {Record<string, object>}
 */
export function splitTimes() {
	return recordsOf(KEY);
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
	keep(KEY, name, record, now);
}

/**
 * Every division held, by name, for a run to be sent with: the worker looks
 * its own model up in them (`keptDivision` in ../worker/sim-worker.js).
 *
 * @returns {Record<string, {jobs: number[][], states: number[], workers: number}>}
 */
export function divisions() {
	return recordsOf(DIVISIONS);
}

/**
 * Keeps how a run's split divided its model, under the name the worker gave
 * it, or, given null -- a run of the model that was not split, or whose split
 * did not work -- lets go of the division kept under it, as the worker lets
 * go of its own.
 *
 * @param {string} name
 * @param {{jobs: number[][], states: number[], workers: number}|null} division
 *   see `divisionToKeep` in ../worker/sim-worker.js
 * @param {number} [now]  when, for the order they are let go in
 */
export function keepDivision(name, division, now = Date.now()) {
	if (typeof name !== 'string' || !name) return;
	if (division != null && !(isRecord(division) && Array.isArray(division.jobs))) return;
	keep(DIVISIONS, name, division, now);
}

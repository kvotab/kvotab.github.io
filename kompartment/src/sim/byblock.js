/**
 * A run's outputs a block at a time.
 *
 * What the page reads of a run besides its series is the list of its outputs
 * (`donePayload` in ./runner.js), an object each: on the largest assessment
 * 688,922 of them. Most of that list is what the rest of it says -- a label is
 * its block and its index (`Soil [Cs-137, Lake]`, or the block alone), a
 * nuclide one of the names in its index, and an output's kind, dimensions and
 * unit, whether it changes over the run and whether it has one value for it
 * are, far more often than not, the output's before it -- so it travels said
 * once: from an engine that keeps the run, in its archive (`page.byBlock`,
 * which the worker asks for: `KEPT` in ../worker/sim-worker.js), and from the
 * worker to the page with every finished run (`packPayload`, `unpackPayload`).
 * Whole, the assessment's list is 247 MB of JSON in an archive and 133 MB to
 * clone into the page, which rebuilds it on its own thread for seven tenths of a
 * second; a block at a time it is a few megabytes, read back in a tenth. Made
 * whole again it is a hundred megabytes of objects, so a worker holding a run an
 * engine keeps reads it an output at a time instead (`PackedOutputs`), and the
 * page makes it whole once for the runs whose lists are the same (`listOutputs`).
 *
 *     count      how many outputs there are
 *     names      every name an index holds, once; `kinds`, `dims` (the lists
 *                of dimensions) and `units` the same
 *     blocks     runs of outputs, [n, block, kind, dims, nuclide, unit,
 *                changes, constant]: n outputs in a row of the block, the
 *                numbers of their kind, dimensions and unit in those lists,
 *                where in each one's index its nuclide is (-1: it has none),
 *                0 where they cannot change over the run (`timeDependent:
 *                false`), and 1 where each has one value for the run, the next
 *                of `constants`
 *     index      each output's index, a number in `names` a dimension, output
 *                after output
 *     constants  those values, in their order
 *
 * Each value is numbered where it is first met, and a run goes on for as long
 * as the next output is of the same block with the same kind, dimensions,
 * place of its nuclide, unit, change and value for the run: the Python, Julia
 * and C++ engines write the same lists in the same order, and are checked
 * against what this writes (../../test/fixtures/byblock.json, which
 * ../../test/byblock-fixtures.mjs writes).
 */

/**
 * The outputs, as `donePayload` lists them, a block at a time -- or null where
 * one of them is not what the page makes of its block and its index (a label
 * that is not the two, a nuclide not in the index, an index without
 * dimensions), for the list to go whole. A value for the run that is not a
 * number goes as none, as JSON and the whole list carry it: null.
 *
 * @param {Array<object>} outputs
 * @returns {object|null}
 */
export function packOutputs(outputs) {
	const packer = outputPacker();
	for (const o of outputs) if (!packer.add(o)) return null;
	return packer.packed();
}

/**
 * `packOutputs` an output at a time, for a list made a block at a time while
 * a run's parts solve (`listMeanwhile` in ../worker/sim-worker.js): `add(o)`
 * takes the next output as `donePayload` lists it, false where it is one the
 * list cannot be packed with (and it goes whole); `packed()` is the list so
 * far, packed as `packOutputs` packs it.
 */
export function outputPacker() {
	const numbered = () => ({ of: new Map(), list: [] });
	const number = (table, key, value = key) => {
		let n = table.of.get(key);
		if (n === undefined) {
			n = table.list.length;
			table.of.set(key, n);
			table.list.push(value);
		}
		return n;
	};
	const names = numbered();
	const kinds = numbered();
	const dimsOf = numbered();
	const units = numbered();
	const blocks = [];
	const index = [];
	const constants = [];
	let last = null;
	let count = 0;
	return {
		add(o) {
			const dims = o.dims ?? [];
			const ix = o.index ?? null;
			if (typeof o.block !== 'string' || typeof o.kind !== 'string' || !Array.isArray(dims)) return false;
			if ((ix === null) !== (dims.length === 0)) return false;
			if (ix && (!Array.isArray(ix) || ix.length !== dims.length || ix.some((x) => typeof x !== 'string'))) return false;
			if (dims.some((d) => typeof d !== 'string')) return false;
			if (o.label !== (ix ? `${o.block} [${ix.join(', ')}]` : o.block)) return false;
			let place = -1;
			if (o.nuclide !== null && o.nuclide !== undefined) {
				place = ix ? ix.indexOf(o.nuclide) : -1;
				if (place < 0) return false;
			}
			const unit = o.unit ?? null;
			if (unit !== null && typeof unit !== 'string') return false;
			const kind = number(kinds, o.kind);
			// One dimension, the usual case, keyed without the JSON, and never as a list's key is: those start `[`.
			const d = number(dimsOf, dims.length === 1 ? `1${dims[0]}` : JSON.stringify(dims), dims);
			if (ix) for (const x of ix) index.push(number(names, x));
			const u = number(units, unit === null ? null : `"${unit}`, unit);
			const changes = o.timeDependent === false ? 0 : 1;
			const has = typeof o.constant === 'number' && Number.isFinite(o.constant) ? 1 : 0;
			if (has) constants.push(o.constant);
			if (last && last[1] === o.block && last[2] === kind && last[3] === d && last[4] === place && last[5] === u
				&& last[6] === changes && last[7] === has) {
				last[0]++;
			} else {
				last = [1, o.block, kind, d, place, u, changes, has];
				blocks.push(last);
			}
			count++;
			return true;
		},
		packed: () => ({
			count, names: names.list, kinds: kinds.list, dims: dimsOf.list, units: units.list,
			blocks, index, constants,
		}),
	};
}

/**
 * The outputs back from a block at a time: the objects `donePayload` makes of
 * them, field for field and in the same order. What does not add up is refused,
 * in the engine's name -- an engine is what would have sent it.
 *
 * @param {object} byBlock
 * @returns {Array<object>}
 */
export function unpackOutputs(byBlock) {
	const bad = (why) => Object.assign(new Error(`The engine's list of the run's series ${why}: the run cannot be read here.`),
		{ name: 'Engine' });
	const { count, names, kinds, dims, units, blocks, index, constants } = byBlock ?? {};
	if (!Number.isInteger(count) || count < 0 || count > 2 ** 32 - 1
		|| ![names, kinds, dims, units, blocks, index, constants].every(Array.isArray)) {
		throw bad('is not one this page reads');
	}
	const out = new Array(count);
	let k = 0;
	let x = 0;
	let v = 0;
	for (const run of blocks) {
		const [n, block, kn, dn, place, un, changes, has] = Array.isArray(run) ? run : [];
		const kind = kinds[kn];
		const d = dims[dn];
		const unit = units[un];
		if (!Number.isInteger(n) || n < 1 || k + n > count || typeof block !== 'string' || typeof kind !== 'string'
			|| !Array.isArray(d) || unit === undefined || !Number.isInteger(place) || place < -1 || place >= d.length
			|| (changes !== 0 && changes !== 1) || (has !== 0 && has !== 1)) {
			throw bad(`has a run of outputs it cannot have, at its output ${k + 1}`);
		}
		const w = d.length;
		for (const end = k + n; k < end; k++) {
			let ix = null;
			let label = block;
			let nuclide = null;
			if (w) {
				if (x + w > index.length) throw bad('runs out of index names');
				ix = new Array(w);
				for (let q = 0; q < w; q++) {
					const name = names[index[x++]];
					if (typeof name !== 'string') throw bad('names an index name it does not have');
					ix[q] = name;
				}
				label = w === 1 ? `${block} [${ix[0]}]` : `${block} [${ix.join(', ')}]`;
				if (place >= 0) nuclide = ix[place];
			}
			let constant = null;
			if (has) {
				constant = constants[v++];
				if (typeof constant !== 'number') throw bad('runs out of values for the run');
			}
			const o = { kind, block, nuclide, dims: d, index: ix, label, unit, constant };
			if (!changes) o.timeDependent = false;
			out[k] = o;
		}
	}
	if (k !== count || x !== index.length || v !== constants.length) {
		throw bad(`does not add up: it says ${count} outputs and lists ${k}, with ${index.length - x} index names `
			+ `and ${constants.length - v} values over`);
	}
	return out;
}

/**
 * The outputs a block at a time, read as a list an output at a time: `length`,
 * and `at(k)` the object `unpackOutputs` makes of output `k`, made when it is
 * asked for (`labelAt(k)` its label alone). What a worker holding a run an
 * engine keeps holds of its outputs -- the few megabytes the engine sent, where
 * the list made whole is a hundred megabytes on the largest assessment, and
 * every worker holding a run beside held one. The runs are checked when it is
 * made, an output's index names when it is read.
 */
export class PackedOutputs {
	constructor(byBlock) {
		const bad = (why) => Object.assign(new Error(`The engine's list of the run's series ${why}: the run cannot be read here.`),
			{ name: 'Engine' });
		const { count, names, kinds, dims, units, blocks, index, constants } = byBlock ?? {};
		if (!Number.isInteger(count) || count < 0 || count > 2 ** 32 - 1
			|| ![names, kinds, dims, units, blocks, index, constants].every(Array.isArray)) {
			throw bad('is not one this page reads');
		}
		// Where each run starts: among the outputs, in `index` and in `constants`.
		const runs = blocks.length;
		this.first = new Float64Array(runs + 1);
		this.indexAt = new Float64Array(runs + 1);
		this.valueAt = new Float64Array(runs + 1);
		let k = 0;
		let x = 0;
		let v = 0;
		blocks.forEach((run, r) => {
			const [n, block, kn, dn, place, un, changes, has] = Array.isArray(run) ? run : [];
			const d = dims[dn];
			if (!Number.isInteger(n) || n < 1 || k + n > count || typeof block !== 'string' || typeof kinds[kn] !== 'string'
				|| !Array.isArray(d) || units[un] === undefined || !Number.isInteger(place) || place < -1 || place >= d.length
				|| (changes !== 0 && changes !== 1) || (has !== 0 && has !== 1)) {
				throw bad(`has a run of outputs it cannot have, at its output ${k + 1}`);
			}
			this.first[r] = k;
			this.indexAt[r] = x;
			this.valueAt[r] = v;
			k += n;
			x += n * d.length;
			v += n * has;
		});
		if (k !== count || x !== index.length || v !== constants.length) {
			throw bad(`does not add up: it says ${count} outputs and lists ${k}, with ${index.length - x} index names `
				+ `and ${constants.length - v} values over`);
		}
		this.first[runs] = k;
		this.byBlock = byBlock;
		this.length = count;
	}

	/** The run output `k` is in. */
	runOf(k) {
		let lo = 0;
		let hi = this.byBlock.blocks.length - 1;
		while (lo < hi) {
			const mid = (lo + hi + 1) >> 1;
			if (this.first[mid] <= k) lo = mid;
			else hi = mid - 1;
		}
		return lo;
	}

	/** Output `k`'s index names, or null: from where its run's lie in `index`. */
	namesOf(r, j, w) {
		const { names, index } = this.byBlock;
		const ix = new Array(w);
		const from = this.indexAt[r] + j * w;
		for (let q = 0; q < w; q++) {
			const name = names[index[from + q]];
			if (typeof name !== 'string') {
				throw Object.assign(new Error('The engine\'s list of the run\'s series names an index name it does not have: '
					+ 'the run cannot be read here.'), { name: 'Engine' });
			}
			ix[q] = name;
		}
		return ix;
	}

	at(k) {
		if (!Number.isInteger(k) || k < 0 || k >= this.length) return undefined;
		const { kinds, dims, units, blocks, constants } = this.byBlock;
		const r = this.runOf(k);
		const [, block, kn, dn, place, un, changes, has] = blocks[r];
		const j = k - this.first[r];
		const d = dims[dn];
		const w = d.length;
		const ix = w ? this.namesOf(r, j, w) : null;
		const label = !w ? block : w === 1 ? `${block} [${ix[0]}]` : `${block} [${ix.join(', ')}]`;
		const o = {
			kind: kinds[kn], block, nuclide: ix && place >= 0 ? ix[place] : null, dims: d, index: ix, label,
			unit: units[un], constant: has ? constants[this.valueAt[r] + j] : null,
		};
		if (!changes) o.timeDependent = false;
		return o;
	}

	labelAt(k) {
		if (!Number.isInteger(k) || k < 0 || k >= this.length) return undefined;
		const r = this.runOf(k);
		const [, block, , dn] = this.byBlock.blocks[r];
		const w = this.byBlock.dims[dn].length;
		return w ? `${block} [${this.namesOf(r, k - this.first[r], w).join(', ')}]` : block;
	}
}

/** Two packed lists alike, value for value. */
function samePacked(a, b) {
	if (a === b) return true;
	if (!a || !b || a.count !== b.count) return false;
	const flat = (p, q) => p.length === q.length && p.every((v, i) => Object.is(v, q[i]));
	const nested = (p, q) => p.length === q.length && p.every((v, i) => flat(v, q[i]));
	return flat(a.names, b.names) && flat(a.kinds, b.kinds) && flat(a.units, b.units) && flat(a.index, b.index)
		&& flat(a.constants, b.constants) && nested(a.dims, b.dims) && nested(a.blocks, b.blocks);
}

/**
 * Lists made whole lately, for a run whose list is one of them to share it
 * rather than hold its own: the run on show and the same model's run run again,
 * kept, or opened beside it -- each a hundred megabytes on the largest
 * assessment. Held weakly: a run let go of lets its list go. What reads a list
 * reads it and writes nothing into it, so the runs sharing one cannot tell.
 */
const madeWhole = [];
const MOST_REMEMBERED = 8;

/** A packed list made whole: one made already of the same list, or made now. */
export function listOutputs(byBlock) {
	for (let i = madeWhole.length - 1; i >= 0; i--) {
		const list = madeWhole[i].list.deref();
		if (!list) madeWhole.splice(i, 1);
		else if (samePacked(madeWhole[i].byBlock, byBlock)) return list;
	}
	const list = unpackOutputs(byBlock);
	madeWhole.push({ byBlock, list: new WeakRef(list) });
	if (madeWhole.length > MOST_REMEMBERED) madeWhole.shift();
	return list;
}

/**
 * A finished run's account (`donePayload`) as the worker sends it to the page:
 * its outputs a block at a time (`byBlock`) in place of the list -- packed
 * here, or as an engine sent them packed already. As it was where they will
 * not go so.
 *
 * @param {object} payload
 * @param {object|null} [byBlock]  the outputs packed already
 */
export function packPayload(payload, byBlock = null) {
	const packed = byBlock ?? (Array.isArray(payload.outputs) ? packOutputs(payload.outputs) : null);
	if (!packed) return payload;
	const { outputs: _listed, ...rest } = payload;
	return { ...rest, byBlock: packed };
}

/**
 * And as the page takes it: the same account, its outputs listed again -- the
 * list of a run made lately, where it is the same list (`listOutputs`).
 */
export function unpackPayload(payload) {
	if (!payload?.byBlock) return payload;
	const { byBlock, ...rest } = payload;
	return { ...rest, outputs: listOutputs(byBlock) };
}

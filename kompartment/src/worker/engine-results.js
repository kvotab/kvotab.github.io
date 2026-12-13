/**
 * A run an engine on this machine holds (see serve.py).
 *
 * The largest assessment's states over its output times are a hundred and
 * sixty megabytes, and a chart of it shows a dozen series. So an engine keeps
 * the run it made, and this is everything the page needs of it but the states:
 * the times, the run report, what the zero floor held, the mass-balance audit
 * the engine worked out, and what the page reads of a run besides its series --
 * the outputs as it lists them, each parameter's one value, the nuclides, how
 * df/dy was had, what the zero floor held -- as the engine worked those out
 * (`page`, its outputs a block at a time: `unpackOutputs`), so that the model
 * is not built here to hold the run. An engine that
 * sends no `page` has the run held against this worker's own build of the model,
 * which it was checked against (`checkLayout` in ../io/dataset.js).
 *
 * A series is asked of the engine when the page asks for it (`fetchSeries`),
 * by its label, and the engine works it out from its states as `seriesMany`
 * would here. So are what the diagram's blocks hold and its lines carry, what
 * moves between a scene's shapes, a chain read by place and *Where it goes*
 * (`reading`): only those come over. What
 * needs every state -- saving the run, keeping it beside, working an edit out
 * over it -- fetches the whole run first (`fetchArchive`), and the engine is
 * then told it may let go of it.
 */

import { Results } from '../sim/runner.js';

export const engineName = (handle) => (
	handle.engine?.name === 'julia' ? 'Julia' : handle.engine?.name === 'cpp' ? 'C++' : 'Python');

/**
 * What the server said went wrong, as an error the page shows: `gone` when the
 * engine no longer holds what was asked about (let go of, left unasked about,
 * or held by an engine since restarted).
 */
export async function refusal(res, handle) {
	const said = await res.json().catch(() => ({}));
	const gone = res.status === 404 || res.status === 410;
	return Object.assign(new Error(said.error ?? `The ${engineName(handle)} engine's server answered ${res.status}.`), {
		name: 'Engine',
		gone,
		hint: gone
			? 'Run the model again to have its results here.'
			: 'Is serve.py still running? Its window says what the engine printed.',
	});
}

/**
 * A reading as the engines send it (`holdings_answer`, `scene_flows_answer`,
 * `profile_answer`, `account_answer`): the header's length (four bytes,
 * little-endian), the header as JSON, zeros to the next multiple of eight
 * bytes, and the numbers it names after it as little-endian doubles -- every
 * series, each `times` long, an account's output times first; or a chain's
 * depths, where the header counts any, and then its values. Read into what
 * `heldAndCarried`, `sceneFlows`, `chainProfile` or `flowAccount` (../sim) give,
 * each array its own buffer: they are handed to the page one by one.
 *
 * @param {ArrayBuffer} buffer
 * @returns {object} `{family, families, unit, held, carried}`, `{nuclide, unit,
 *   arrows}` or a chain by place
 */
export function readReading(buffer) {
	const n = new DataView(buffer).getUint32(0, true);
	const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n)));
	const at = Math.ceil((4 + n) / 8) * 8;
	const T = header.times;
	if (header.along !== undefined) return readProfile(buffer, header, at);
	if (Array.isArray(header.links)) return readAccount(buffer, header, at);
	const holdings = Array.isArray(header.held);
	const count = holdings ? header.held.length + header.carried.length : header.arrows.length;
	if (!Number.isInteger(T) || buffer.byteLength - at !== count * T * 8) {
		throw Object.assign(new Error(`The engine's answer holds ${(buffer.byteLength - at) / 8} numbers for ${count} series `
			+ `of ${T} times.`), { name: 'Engine' });
	}
	const data = new Float64Array(buffer, at, count * T);
	let k = 0;
	const next = () => data.slice(T * k, T * ++k);
	if (holdings) {
		return {
			family: header.family, families: header.families, unit: header.unit,
			held: header.held.map((name) => ({ name, series: next() })),
			carried: header.carried.map((name) => ({ name, series: next() })),
		};
	}
	return {
		nuclide: header.nuclide, unit: header.unit,
		arrows: header.arrows.map((a) => ({
			from: a.from, to: a.to, series: next(), lines: a.lines, others: a.others,
		})),
	};
}

/** *Where it goes*, as `flowAccount` gives it: the output times, each place's series, each route's total. */
function readAccount(buffer, header, at) {
	const T = header.times;
	const count = Number.isInteger(T) ? T * (1 + header.places.length + header.links.length) : NaN;
	if (!Number.isInteger(count) || buffer.byteLength - at !== count * 8) {
		throw Object.assign(new Error(`The engine's answer holds ${(buffer.byteLength - at) / 8} numbers for `
			+ `${header.places.length} places and ${header.links.length} routes of ${T} times.`), { name: 'Engine' });
	}
	const data = new Float64Array(buffer, at, count);
	let k = 0;
	const next = () => data.slice(T * k, T * ++k);
	const t = Array.from(next());
	if (header.family === null) return { family: null, families: [], t, places: [], links: [], held: 0 };
	return {
		family: header.family, families: header.families, unit: header.unit, t,
		places: header.places.map((p) => ({ key: p.key, label: p.label, block: p.block, series: next() })),
		links: header.links.map((l) => ({ kind: l.kind, name: l.name, from: l.from, to: l.to, cum: next() })),
	};
}

/** A chain by place, as `chainProfile` gives it: the depths, where there are any, then the values. */
function readProfile(buffer, header, at) {
	const { times, along, layers } = header;
	const rows = Number.isInteger(layers) ? layers + 1 : NaN;
	const depths = header.depth ?? 0;
	const count = depths + times * along * rows;
	if (![times, along, depths].every(Number.isInteger) || !Number.isInteger(rows) || buffer.byteLength - at !== count * 8) {
		throw Object.assign(new Error(`The engine's answer holds ${(buffer.byteLength - at) / 8} numbers for ${along} places `
			+ `of ${rows} rows at ${times} times.`), { name: 'Engine' });
	}
	const data = new Float64Array(buffer, at, count);
	return {
		chain: header.chain, kind: header.kind, nuclide: header.nuclide, nuclides: header.nuclides, unit: header.unit,
		along, release: header.release, layers,
		depth: depths ? data.slice(0, depths) : null,
		...(header.names ? { names: header.names } : {}),
		times,
		values: data.slice(depths),
	};
}

/**
 * A run's outputs as an engine that keeps the run lists them a block at a time
 * (`page.byBlock`), back into the list the page reads: the objects
 * `donePayload` makes of a run here, field for field and in the same order --
 * the list an engine sends whole (`page.outputs`) where the worker does not
 * ask for it so (`KEPT` in ./sim-worker.js), or where an output is not what
 * its block and its index make of it.
 *
 * On the largest assessment that list is 688,922 objects, 247 MB of JSON
 * written and deflated by the engine and inflated and parsed here, for every
 * run the engine keeps and every file it opens. A block at a time it is a few
 * megabytes, since most of it is what the rest of it says: a label is its
 * block and its index (`Soil [Cs-137, Lake]`, or the block alone), a nuclide
 * is one of the names in its index, and an output's kind, dimensions and
 * unit, whether it changes over the run and whether it has one value for the
 * run are, far more often than not, the output's before it.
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
 * Each engine writes it as ../../test/byblock-fixtures.mjs does, and is
 * checked against what that writes.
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
 * Whether a refusal of a reading says no more than that it is not asked
 * there, and the run is to be brought over and read here: an engine from
 * before the readings, which serve.py does not ask (`is not something this
 * engine is asked`), or a serve.py from before them, left running while the
 * page was updated, which has no way to ask and answers as it answers for a
 * job it does not have.
 *
 * @param {number} status  the server's answer's status
 * @param {Error} error    the refusal, as `refusal` reads it
 */
export function notAskedThere(status, error) {
	return /is not something this engine is asked/.test(error?.message ?? '')
		|| (status === 404 && error?.message === 'there is no such job');
}

export class EngineResults extends Results {
	/**
	 * @param {object} opts  as `Results` takes them, `solution.y` null
	 * @param {{engine: {name: string, token: string}, job: string}} opts.handle
	 *   the engine and the job whose run it holds
	 * @param {object|null} opts.massBalance  the audit the engine worked out
	 * @param {object|null} opts.page  what the page reads of the run, worked out
	 *   by the engine; null to read it off `opts.system`
	 * @param {object} opts.raw  the model, as the page sent it
	 */
	constructor({ handle, massBalance = null, page = null, raw = null, ...rest }) {
		super(rest);
		this.handle = handle;
		this.audit = massBalance;
		this.page = page;
		this.raw = raw;
		this.listed = null;
	}

	/** Whether the states are with an engine rather than here. */
	get onEngine() { return true; }

	massBalance() { return this.audit; }

	/** The outputs as the engine listed them: read back once where it sent them a block at a time. */
	outputs() {
		if (!this.page) return super.outputs();
		this.listed ??= this.page.outputs ?? unpackOutputs(this.page.byBlock);
		return this.listed;
	}

	constantOf(output) { return this.page ? (output.constant ?? null) : super.constantOf(output); }

	heldAtZero() { return this.page ? this.page.heldAtZero : super.heldAtZero(); }

	get jacobian() { return this.page ? this.page.jacobian : super.jacobian; }

	get nuclides() { return this.page ? this.page.nuclides : super.nuclides; }

	/** The length of the state vector. */
	get stateCount() { return this.page ? this.page.stateCount : this.system.layout.nstate; }

	seriesMany() {
		throw new Error('The run is held by an engine: its series are fetched (fetchSeries), not worked out here.');
	}

	total() {
		throw new Error('The run is held by an engine: its states are not here to add up.');
	}

	get headers() { return { 'X-Kompartment-Token': this.handle.engine.token }; }

	/**
	 * The series for these outputs, in their order: a parameter's one value
	 * here, as `seriesMany` gives it; everything else from the engine, by
	 * label, in one request.
	 */
	async fetchSeries(outputs) {
		const n = this.t.length;
		const cols = outputs.map(() => new Float64Array(n));
		const asked = [];
		outputs.forEach((o, k) => {
			const value = this.constantOf(o);
			if (value !== null && value !== undefined) cols[k].fill(value);
			else asked.push(k);
		});
		if (!asked.length) return cols;
		let res;
		try {
			res = await fetch(`/engine/runs/${this.handle.job}/series`, {
				method: 'POST',
				headers: { ...this.headers, 'Content-Type': 'application/json' },
				body: JSON.stringify({ labels: asked.map((k) => outputs[k].label) }),
			});
		} catch (e) {
			throw Object.assign(new Error(`The ${engineName(this.handle)} engine could not be reached `
				+ `(${e.message ?? e}).`), { name: 'Engine', hint: 'Is serve.py still running?' });
		}
		if (!res.ok) throw await refusal(res, this.handle);
		const flat = new Float64Array(await res.arrayBuffer());
		if (flat.length !== asked.length * n) {
			throw Object.assign(new Error(`The ${engineName(this.handle)} engine sent ${flat.length} numbers for `
				+ `${asked.length} series of ${n} times.`), { name: 'Engine' });
		}
		asked.forEach((k, j) => cols[k].set(flat.subarray(j * n, (j + 1) * n)));
		return cols;
	}

	/**
	 * What the diagram reads of the run (`holdings`: `{family}`) or a scene's
	 * arrows (`scene-flows`: `{shapes, nuclide}`), worked out by the engine where
	 * the run is held, as `heldAndCarried` and `sceneFlows` work it out here: on
	 * an assessment a few megabytes come over where the run is hundreds, and the
	 * worker is not kept for a minute bringing it. Null from an engine that does
	 * not work them out, for the run to be brought over and them worked out here.
	 */
	async reading(op, asked) {
		let res;
		try {
			res = await fetch(`/engine/runs/${this.handle.job}/${op}`, {
				method: 'POST',
				headers: { ...this.headers, 'Content-Type': 'application/json' },
				body: JSON.stringify(asked),
			});
		} catch (e) {
			throw Object.assign(new Error(`The ${engineName(this.handle)} engine could not be reached `
				+ `(${e.message ?? e}).`), { name: 'Engine', hint: 'Is serve.py still running?' });
		}
		if (!res.ok) {
			const error = await refusal(res, this.handle);
			// An engine or a server from before it was asked these: worked out here instead.
			if (notAskedThere(res.status, error)) return null;
			throw error;
		}
		return readReading(await res.arrayBuffer());
	}

	/**
	 * Has the engine keep this run beside the page's next ones, under an id of
	 * its own (`/engine/runs/<id>/keep`): the id, or null from a server from
	 * before this, which has no way to keep one.
	 */
	async keepBeside() {
		let res;
		try {
			res = await fetch(`/engine/runs/${this.handle.job}/keep`, { method: 'POST', headers: this.headers });
		} catch (e) {
			throw Object.assign(new Error(`The ${engineName(this.handle)} engine could not be reached `
				+ `(${e.message ?? e}).`), { name: 'Engine', hint: 'Is serve.py still running?' });
		}
		if (!res.ok) {
			const error = await refusal(res, this.handle);
			if (notAskedThere(res.status, error)) return null;
			throw error;
		}
		return (await res.json()).kept ?? null;
	}

	/** The whole run, as the archive *Save with results* writes it, from the engine. */
	async fetchArchive() {
		let res;
		try {
			res = await fetch(`/engine/runs/${this.handle.job}/archive`, { headers: this.headers });
		} catch (e) {
			throw Object.assign(new Error(`The ${engineName(this.handle)} engine could not be reached `
				+ `(${e.message ?? e}).`), { name: 'Engine', hint: 'Is serve.py still running?' });
		}
		if (!res.ok) throw await refusal(res, this.handle);
		return res.arrayBuffer();
	}

	/** Tells the engine it may let go of the run. Kept alive, since this worker may be ended next. */
	forget() {
		fetch(`/engine/runs/${this.handle.job}/forget`, {
			method: 'POST', headers: this.headers, keepalive: true,
		}).catch(() => {});
	}
}

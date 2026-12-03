/**
 * Lists of values kept in a data file beside the model.
 *
 * A list of values (`pg`) is not a distribution but the sample itself, one
 * value per realisation, and a probabilistic assessment model carries
 * thousands of them, a thousand values each. Written into the model's JSON a
 * value costs 20 to 34 bytes, eight as a double, so such a model runs to
 * hundreds of megabytes of text
 * -- more than this page will decompress (`MAX_INFLATED`, ../io/inflate.js),
 * and more than a model should be to read or to compare with another.
 *
 * A model may keep them in an HDF5 file beside it instead. It names the file
 * once,
 *
 *   "data_file": {"path": "run7.h5", "sha256": "9f2c…"}
 *
 * and each list kept there names its dataset where its values would be:
 *
 *   "pdf": {"kind": "pg", "values": {"h5": "/parameters/NearField.Kd/values", "row": 3}, …}
 *
 * `h5` is the dataset's path; `row` the row of a two-dimensional dataset (from
 * 0), which a one-dimensional one has none of; `start` and `count` a part of
 * that row (from `start`, 0 by default, `count` values, the rest by default).
 * The file's path is relative to the model file's folder, or absolute, and its
 * SHA-256 -- of the whole file -- is checked before anything is read when the
 * model gives one, so a data file of another run is refused rather than read.
 *
 * Every engine reads the lists as it loads the model, into the list the spec
 * would otherwise hold, and nothing that samples can tell the difference. A
 * value that is not a finite number is a gap, as `null` is in a list written
 * out. The Python package writes such files (`Model.save(path, data=…)`) and
 * holds the full description: python/kompartment/io/datalinks.py.
 *
 * This module is the part that reads nothing: where the lists are, which are
 * links, and the slice a link takes of a dataset already read. The reading is
 * ../io/datalinks.js.
 *
 * **A link nobody read is refused** (`unresolvedLinks`, which `Project` asks).
 * Unread, the spec has no values, the sampler finds it incomplete, and the
 * parameter would sit at its deterministic value in every realisation of a
 * run that looked like any other.
 */

import { COLLECTIONS } from './systems.js';

/** The model's key naming its data file. */
export const DATA_FILE = 'data_file';
/** The key of a link: the dataset's path. */
export const LINK = 'h5';

/** Whether a list's `values` is a link rather than the values. */
export function isLink(values) {
	return values != null && typeof values === 'object' && !Array.isArray(values)
		&& !ArrayBuffer.isView(values) && typeof values[LINK] === 'string';
}

const isList = (spec) => spec != null && typeof spec === 'object' && spec.kind === 'pg';

/**
 * A lookup table's curves, one per realisation: `realisations` beside the
 * points they vary, `{values: rows | link, pos}`. See ../sim/builder.js.
 */
export const isTable = (spec) => spec != null && typeof spec === 'object' && !Array.isArray(spec)
	&& Object.prototype.hasOwnProperty.call(spec, 'values');

function qualified(block) {
	const name = String(block.name ?? '');
	return block.system ? `${block.system}.${name}` : name;
}

function indexLabel(index) {
	if (index == null) return '';
	if (Array.isArray(index)) return index.join(', ');
	if (typeof index === 'object') return Object.values(index).join(', ');
	return String(index);
}

function* pointSpecs(points) {
	if (!Array.isArray(points)) return;
	for (const p of points) {
		if (Array.isArray(p) && p.length > 2 && isList(p[2])) yield [p[2], `@ ${p[0]}`];
		else if (p && typeof p === 'object' && !Array.isArray(p) && isList(p.pdf)) yield [p.pdf, `@ ${p.x}`];
	}
}

/**
 * Every list of values in the model: `{collection, block, spec, where}`, with
 * `block` the qualified name and `where` naming the list for a person --
 * `Kd_cement [Cs-135, DSI]`, `Release [I-129] @ 1000`.
 *
 * A list is where a distribution can be: a block's `pdf` and its entries', and
 * the points of a lookup table (the block's own and its entries'). And a
 * table's curves read whole per realisation, `realisations` beside the points
 * they vary, are one too, with `table: true` and `holder`, the block or entry
 * whose points they are: a matrix rather than a list, but kept in a data file
 * the same way. Values are never walked, so this costs the blocks, not the
 * numbers.
 */
export function* listsOf(project) {
	for (const collection of COLLECTIONS) {
		const blocks = project?.[collection];
		if (!Array.isArray(blocks)) continue;
		for (const block of blocks) {
			if (!block || typeof block !== 'object') continue;
			const name = qualified(block);
			if (isList(block.pdf)) yield { collection, block: name, spec: block.pdf, where: name };
			for (const [spec, at] of pointSpecs(block.points)) {
				yield { collection, block: name, spec, where: `${name} ${at}` };
			}
			if (isTable(block.realisations)) {
				yield { collection, block: name, spec: block.realisations, where: name, table: true, holder: block };
			}
			if (!Array.isArray(block.entries)) continue;
			for (const entry of block.entries) {
				if (!entry || typeof entry !== 'object') continue;
				const label = `${name} [${indexLabel(entry.index)}]`;
				if (isList(entry.pdf)) yield { collection, block: name, spec: entry.pdf, where: label };
				for (const [spec, at] of pointSpecs(entry.points)) {
					yield { collection, block: name, spec, where: `${label} ${at}` };
				}
				if (isTable(entry.realisations)) {
					yield { collection, block: name, spec: entry.realisations, where: label, table: true, holder: entry };
				}
			}
		}
	}
}

/**
 * The lists kept in the data file: `{spec, where, table, holder}` for each
 * whose values are a link (`holder` for a table's curves).
 */
export function linksOf(project) {
	const out = [];
	for (const { spec, where, table, holder } of listsOf(project)) {
		if (isLink(spec.values)) out.push({ spec, where, table: !!table, ...(table ? { holder } : {}) });
	}
	return out;
}

/** The model's `data_file`, `{path, sha256}`, or null when it names none. Throws for one that is not a path. */
export function dataFileOf(project) {
	const raw = project?.[DATA_FILE];
	if (raw == null) return null;
	if (typeof raw !== 'object' || Array.isArray(raw) || typeof raw.path !== 'string' || !raw.path.trim()) {
		throw new Error(`The model's ${DATA_FILE} names no file: it should be `
			+ '{"path": "<file>.h5", "sha256": "<its SHA-256>"}.');
	}
	const sha = raw.sha256;
	if (sha != null && !(typeof sha === 'string' && /^[0-9a-f]{64}$/i.test(sha))) {
		throw new Error(`The model's ${DATA_FILE} gives ${JSON.stringify(sha)} as the file's SHA-256, `
			+ 'which is 64 hexadecimal digits.');
	}
	return { path: raw.path, sha256: typeof sha === 'string' ? sha.toLowerCase() : null };
}

/** The file's own name, from the path the model gives it. */
export function dataFileName(path) {
	return String(path).replace(/\\/g, '/').split('/').pop();
}

/**
 * A sentence saying the model holds lists nobody has read from its data file,
 * or null when it holds none.
 */
export function unresolvedLinks(project) {
	const found = linksOf(project);
	if (!found.length) return null;
	const df = project?.[DATA_FILE];
	const named = df && typeof df === 'object' ? df.path : null;
	const n = found.length;
	return `${n} list${n === 1 ? '' : 's'} of values ${n === 1 ? 'is' : 'are'} kept in `
		+ `${named ? dataFileName(named) : 'a data file'} (${found[0].where}, first), which ${n === 1 ? 'has' : 'have'} not been read `
		+ '(resolveLinks in src/io/datalinks.js): unread, each such parameter would be at its deterministic '
		+ 'value in every realisation.';
}

/** A dataset path as the reader lists them: `/a/b`. */
export function normPath(path) {
	return `/${String(path).replace(/\\/g, '/').split('/').filter((p) => p !== '' && p !== '.').join('/')}`;
}

/**
 * What a data file that has been read offers a list of values to be taken
 * from: its datasets of numbers in one or two dimensions, each `{path, dims,
 * rows}`, in the order of their paths. `rows` names the rows of a matrix where
 * the file names them -- a dataset of text called `rows` beside it, a name
 * for each row, as the Python package writes one (`/<collection>/<block>/rows`,
 * whose names are the `where` of `listsOf`) -- and is null where it does not.
 * `datasets` is the reader's map of path to `{values, dims}`.
 */
export function listSources(datasets) {
	const out = [];
	for (const [path, d] of datasets) {
		if (!ArrayBuffer.isView(d?.values) || !d.values.length) continue;
		if (d.dims.length !== 1 && d.dims.length !== 2) continue;
		let rows = null;
		if (d.dims.length === 2) {
			const named = datasets.get(`${path.slice(0, path.lastIndexOf('/'))}/rows`);
			if (named && Array.isArray(named.values) && named.values.length === d.dims[0]
				&& named.values.every((n) => typeof n === 'string')) rows = named.values;
		}
		out.push({ path, dims: [...d.dims], rows });
	}
	return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/**
 * The link to a list of `source` (one of `listSources`): the dataset, the row
 * of a matrix, and `start` and `count` where they take less than the whole --
 * left out where they are what they would be anyway, as the Python package
 * writes a link.
 */
export function linkTo(source, { row = 0, start = 0, count = null } = {}) {
	const link = { [LINK]: source.path };
	if (source.dims.length === 2) link.row = row;
	if (start) link.start = start;
	if (count != null) link.count = count;
	return link;
}

/** Whether two links take the same list of the same dataset. */
export function sameLink(a, b) {
	if (!isLink(a) || !isLink(b)) return false;
	return normPath(a[LINK]) === normPath(b[LINK])
		&& (a.row ?? 0) === (b.row ?? 0)
		&& (a.start ?? 0) === (b.start ?? 0)
		&& (a.count ?? null) === (b.count ?? null)
		&& (a.realisation ?? null) === (b.realisation ?? null);
}

/**
 * Where the list `where` names (as `listsOf` names one: `Kd [Cs-135]`) is
 * in a data file that names its rows: `{source, row}`, or null where no row
 * of it has that name.
 */
export function sourceOf(sources, where) {
	if (!where) return null;
	for (const source of sources) {
		const row = source.rows ? source.rows.indexOf(where) : -1;
		if (row >= 0) return { source, row };
	}
	return null;
}

function whole(link, key, said) {
	const v = link[key];
	if (v == null) return null;
	if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
		throw new Error(`${said}, and its ${key} is ${JSON.stringify(v)}, which is not a whole number of at least 0.`);
	}
	return v;
}

/**
 * The list a link takes of a dataset `{values, dims}` that has been read, as
 * a plain array of numbers. Throws, naming `where` and the file, when the
 * dataset does not have what the link asks for.
 */
export function valuesOfLink(dataset, link, where, fileName) {
	const { first, count } = sliceOfLink(dataset, link, where, fileName);
	return Array.from(dataset.values.subarray(first, first + count));
}

/**
 * A table's curves a link takes of a dataset that has been read: one plain
 * array per realisation. The dataset is a matrix, and the link says which of
 * its dimensions the realisations are -- `"realisation": "row"`, a curve per
 * row, or `"column"`, a curve per column -- since a square one cannot say it
 * itself; `start` and `count` take a run of the realisations. Throws, naming
 * `where` and the file, when the dataset does not have what the link asks for.
 */
export function rowsOfLink(dataset, link, where, fileName) {
	const { first, count, along, width, dims } = shapeOfLink(dataset, link, where, fileName);
	const { values } = dataset;
	const out = new Array(count);
	for (let r = 0; r < count; r++) {
		const at = first + r;
		if (along === 'row') {
			out[r] = Array.from(values.subarray(at * width, (at + 1) * width));
		} else {
			const row = new Array(width);
			for (let j = 0; j < width; j++) row[j] = values[j * dims[1] + at];
			out[r] = row;
		}
	}
	return out;
}

/**
 * The realisations a link takes of a matrix, `{first, count, along, width}`,
 * checked as `rowsOfLink` checks them but copying nothing.
 */
export function shapeOfLink(dataset, link, where, fileName) {
	const path = normPath(link[LINK]);
	const said = `${where}: its realisations are ${path} in ${fileName}`;
	const { values, dims } = dataset;
	if (!ArrayBuffer.isView(values)) throw new Error(`${said}, which holds text, not numbers.`);
	if (dims.length !== 2) {
		throw new Error(`${said}, which has ${dims.length === 1 ? 'one dimension' : `${dims.length} dimensions`}: `
			+ "a table's realisations are a matrix, a curve per row or per column.");
	}
	const along = link.realisation;
	if (along !== 'row' && along !== 'column') {
		throw new Error(`${said}, and the link says neither "realisation": "row" nor "column": which of its `
			+ `${dims[0]}×${dims[1]} the realisations are.`);
	}
	const total = along === 'row' ? dims[0] : dims[1];
	const width = along === 'row' ? dims[1] : dims[0];
	const start = whole(link, 'start', said) ?? 0;
	const count = whole(link, 'count', said) ?? total - start;
	if (start > total || count < 1 || start + count > total) {
		throw new Error(`${said}, which holds ${total} realisations, and the link asks for ${count} from `
			+ `realisation ${start} (from 0).`);
	}
	return { first: start, count, along, width, dims };
}

/**
 * Where in a dataset's values the list a link takes is, `{first, count}`,
 * checked as `valuesOfLink` checks it but copying nothing: what a page asks of
 * every list when a data file is opened, before it holds the file.
 */
export function sliceOfLink(dataset, link, where, fileName) {
	const path = normPath(link[LINK]);
	const said = `${where}: its list is ${path} in ${fileName}`;
	const { values, dims } = dataset;
	if (!ArrayBuffer.isView(values)) throw new Error(`${said}, which holds text, not numbers.`);
	const row = whole(link, 'row', said);
	let width;
	let first;
	if (dims.length === 2) {
		if (row == null) throw new Error(`${said}, which is ${dims[0]}×${dims[1]}, and the link names no row of it.`);
		if (row >= dims[0]) {
			throw new Error(`${said}, which has ${dims[0]} rows, and the link names row ${row} (from 0).`);
		}
		width = dims[1];
		first = row * width;
	} else {
		if (row != null && row !== 0) throw new Error(`${said}, which has one dimension, and the link names row ${row} of it.`);
		width = values.length;
		first = 0;
	}
	const start = whole(link, 'start', said) ?? 0;
	const count = whole(link, 'count', said) ?? width - start;
	if (start > width || count < 1 || start + count > width) {
		throw new Error(`${said}, which has ${width} values${dims.length === 2 ? ' a row' : ''}, and the link `
			+ `asks for ${count} from value ${start} (from 0).`);
	}
	return { first: first + start, count };
}

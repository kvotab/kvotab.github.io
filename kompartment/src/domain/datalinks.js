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
 * the points of a lookup table (the block's own and its entries'). Values are
 * never walked, so this costs the blocks, not the numbers.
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
			if (!Array.isArray(block.entries)) continue;
			for (const entry of block.entries) {
				if (!entry || typeof entry !== 'object') continue;
				const label = `${name} [${indexLabel(entry.index)}]`;
				if (isList(entry.pdf)) yield { collection, block: name, spec: entry.pdf, where: label };
				for (const [spec, at] of pointSpecs(entry.points)) {
					yield { collection, block: name, spec, where: `${label} ${at}` };
				}
			}
		}
	}
}

/** The lists kept in the data file: `{spec, where}` for each whose values are a link. */
export function linksOf(project) {
	const out = [];
	for (const { spec, where } of listsOf(project)) if (isLink(spec.values)) out.push({ spec, where });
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

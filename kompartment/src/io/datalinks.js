/**
 * Reading the lists a model keeps in its data file.
 *
 * What a link is, and why, is ../domain/datalinks.js; this is the half that
 * reads a file: its SHA-256 checked against the one the model names, the HDF5
 * read with this tool's own reader (./hdf5read.js), and each link's slice put
 * where the values would be. The bytes are the caller's to find -- a page has
 * no path to the file beside the one it opened, and a script in Node has.
 */

import { readHDF5 } from './hdf5read.js';
import {
	DATA_FILE, dataFileOf, dataFileName, linksOf, normPath, valuesOfLink, LINK,
} from '../domain/datalinks.js';

/** The SHA-256 of some bytes, in lowercase hexadecimal as a model writes it. */
export async function sha256Hex(bytes) {
	const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
	const digest = await globalThis.crypto.subtle.digest('SHA-256', u8);
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * A data file read: `{name, datasets: Map(path -> {values, dims}),
 * problems: Map(path -> why)}`. Throws when the file is not the one the model
 * names (`sha256`), or not HDF5 at all.
 */
export async function readDataFile(bytes, { name = 'the data file', sha256 = null } = {}) {
	const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
	if (sha256) {
		const got = await sha256Hex(u8);
		if (got !== sha256) {
			throw new Error(`${name} is not the data file this model was saved with: its SHA-256 is ${got}, `
				+ `and the model names ${sha256}.`);
		}
	}
	let read;
	try {
		read = await readHDF5(u8);
	} catch (e) {
		throw new Error(`${name} could not be read as HDF5: ${e.message}`);
	}
	const datasets = new Map(read.datasets.map((d) => [normPath(d.path), { values: d.values, dims: d.dims }]));
	const problems = new Map();
	for (const p of read.problems) {
		const at = p.indexOf(': ');
		problems.set(normPath(at < 0 ? p : p.slice(0, at)), at < 0 ? p : p.slice(at + 2));
	}
	return { name, datasets, problems };
}

/**
 * Reads every linked list of `project` from its data file, in place, and
 * says how many there were. `bytes` are the file's: `await
 * fs.readFile(...)` beside the model, or a file somebody picked. The model's
 * `data_file` is left as it was.
 */
export async function resolveLinks(project, bytes) {
	const found = linksOf(project);
	if (!found.length) return 0;
	const df = dataFileOf(project);
	if (!df) {
		throw new Error(`${found[0].where}: its list is kept in a data file (${found[0].spec.values[LINK]}), `
			+ `and the model names none (${DATA_FILE}).`);
	}
	const file = await readDataFile(bytes, { name: dataFileName(df.path), sha256: df.sha256 });
	for (const { spec, where } of found) spec.values = valuesFromFile(file, spec.values, where);
	return found.length;
}

/** One link's values from a file read by `readDataFile`. */
export function valuesFromFile(file, link, where) {
	const path = normPath(link[LINK]);
	const got = file.datasets.get(path);
	if (!got) {
		// Its own problem, or that of the group it is in: a group whose links
		// the reader cannot follow hides everything below it.
		const parts = path.split('/');
		let why;
		for (let n = parts.length; n > 0 && why == null; n--) why = file.problems.get(parts.slice(0, n).join('/') || '/');
		throw new Error(why
			? `${where}: its list is ${path} in ${file.name}, which could not be read: ${why}`
			: `${where}: its list is ${path} in ${file.name}, which holds no such dataset.`);
	}
	return valuesOfLink(got, link, where, file.name);
}

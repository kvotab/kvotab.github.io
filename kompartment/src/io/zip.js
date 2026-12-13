/**
 * A small ZIP reader.
 *
 * An .eco project file is a ZIP of the project directory. To read one in a
 * browser without pulling in a dependency we parse the central directory ourselves and
 * hand the compressed bytes to the platform's own inflate via
 * DecompressionStream('deflate-raw'), which both modern browsers and Node 18+
 * provide.
 *
 * Supported: stored (method 0) and deflate (method 8), the only two that
 * appear in these files. Encrypted archives are detected and refused with an
 * explanation rather than a corrupt result.
 */

import { inflateRaw as inflateRawJS, InflateError, MAX_INFLATED } from './inflate.js';

export class ZipError extends Error {
	constructor(message) {
		super(message);
		this.name = 'ZipError';
	}
}

/**
 * The most a whole archive may expand to.
 *
 * MAX_INFLATED bounds one entry, and one entry was never the danger: a 26 MB
 * archive of a hundred entries, each just inside the per-entry cap, expands to
 * 25 GB -- and the reader held every one of them at once. The budget below is
 * shared across the archive, so the hundredth entry is refused by what the
 * ninety-nine before it already spent. The same number as the per-entry cap,
 * because how much may come out of a file does not depend on how many pieces
 * it arrives in.
 */
export const MAX_ARCHIVE_INFLATED = MAX_INFLATED;

/**
 * The most an entry the caller marks as large may expand to, and how far past
 * what it takes in the archive.
 *
 * An assessment's result files (see ./ecoruns.js) are numbers rather than a
 * model, and a run of a large model saves far more of them than any model
 * holds: they run to hundreds of megabytes, and past a gigabyte. Numbers
 * compress a few times over, and a file built to exhaust memory about a
 * thousand times. So a large entry may expand to LARGE_RATIO times what it
 * takes in the archive -- never less than MAX_INFLATED, never more than
 * MAX_LARGE_INFLATED -- and outside the archive's budget, because nothing
 * keeps it: it is read when its run is shown, and let go (`take`, `stream`).
 */
export const LARGE_RATIO = 64;
export const MAX_LARGE_INFLATED = 2 ** 31;

/** What is left of one archive's decompression allowance. */
class Budget {
	constructor(limit, entry = MAX_INFLATED) {
		this.limit = limit;
		// The most one entry may expand to: MAX_INFLATED unless a test says otherwise.
		this.entry = entry;
		this.spent = 0;
	}

	get left() { return this.limit - this.spent; }

	/** Refuses a size that has only been claimed, without taking it. */
	check(name, bytes) {
		if (bytes <= this.left) return;
		const mb = (n) => Math.round(n / 1048576);
		throw new ZipError(
			`'${name}' takes this archive past the ${mb(this.limit)} MB this reader `
			+ `will decompress in total: ${mb(this.spent)} MB have come out already and `
			+ `this entry adds ${mb(bytes)} more. No real project expands that far, so `
			+ `the archive is either damaged or built to exhaust memory.`,
		);
	}

	spend(name, bytes) {
		this.check(name, bytes);
		this.spent += bytes;
	}
}

const DEFERRED = Symbol('deferred');
const STREAM = Symbol('stream');

/**
 * The entries of an archive: a Map of name to bytes, most of them produced on
 * the first `get` rather than on the way past.
 *
 * `unzip` used to inflate and retain every entry. An .eas assessment carries a
 * `simulation/` folder of result files that dwarfs the model it belongs to,
 * and the importer reads model.xml and the XML beside it and nothing else --
 * so all of that work, and all of the memory it held, was spent on bytes
 * nobody would ever look at.
 *
 * A deferred entry inflates with the bundled inflater, because `get` answers
 * synchronously and `DecompressionStream` does not. The XML is inflated up
 * front instead, where the platform's faster path is still available.
 */
class ZipEntries extends Map {
	/**
	 * Registers an entry to be produced when something asks for it, and, for
	 * one read as it arrives, how to produce it as a stream.
	 */
	defer(name, produce, stream = null) {
		super.set(name, { [DEFERRED]: produce, [STREAM]: stream });
		return this;
	}

	get(name) {
		const held = super.get(name);
		if (!held || !held[DEFERRED]) return held;
		const bytes = held[DEFERRED]();
		super.set(name, bytes);
		return bytes;
	}

	/**
	 * An entry's bytes without keeping them: produced again on every call, so
	 * that a result file read once to be decoded is not held beside what it
	 * was decoded into.
	 */
	take(name) {
		const held = super.get(name);
		if (!held || !held[DEFERRED]) return held;
		return held[DEFERRED]();
	}

	/**
	 * An entry as the chunks it inflates to, without keeping it: through the
	 * platform's inflater where it has one for raw DEFLATE, which works off
	 * the page's thread and hands the bytes over as they come, so a reader
	 * can decode them as they arrive rather than hold the whole entry first.
	 * Elsewhere, and for an entry not deferred as one to stream, one chunk.
	 */
	async *stream(name) {
		const held = super.get(name);
		if (!held || !held[DEFERRED]) {
			if (held) yield held;
			return;
		}
		if (held[STREAM]) yield* held[STREAM]();
		else yield held[DEFERRED]();
	}

	// Every way of reading the values out goes through `get`, so an entry is
	// the same array however it is reached and is produced at most once --
	// `take` and `stream` aside, which keep nothing on purpose.
	*[Symbol.iterator]() {
		for (const name of [...super.keys()]) yield [name, this.get(name)];
	}

	entries() { return this[Symbol.iterator](); }

	*values() { for (const [, bytes] of this) yield bytes; }

	forEach(fn, thisArg) {
		for (const [name, bytes] of this) fn.call(thisArg, bytes, name, this);
	}
}

const EOCD_SIG = 0x06054b50;
const EOCD64_LOCATOR_SIG = 0x07064b50;
const EOCD64_SIG = 0x06064b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

/**
 * @param {ArrayBuffer|Uint8Array} data
 * @param {{inflateLimit?: number, large?: (name: string) => boolean,
 *   entryLimit?: number, largeLimit?: number}} [opts]  `inflateLimit` is what
 *   the whole archive may inflate to, `MAX_ARCHIVE_INFLATED` unless a test
 *   says otherwise; `large` marks the entries that may be large (see
 *   LARGE_RATIO); `entryLimit` and `largeLimit` stand in for MAX_INFLATED and
 *   MAX_LARGE_INFLATED in a test
 * @returns {Promise<Map<string, Uint8Array>>} entry name -> bytes
 */
export async function unzip(data, opts = {}) {
	const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

	const eocd = findEOCD(bytes, view);
	let { entryCount, cdOffset } = eocd;

	// ZIP64, for the rare enormous project.
	if (entryCount === 0xffff || cdOffset === 0xffffffff) {
		const z64 = findZip64(bytes, view, eocd.offset);
		if (z64) { entryCount = z64.entryCount; cdOffset = z64.cdOffset; }
	}

	const out = new ZipEntries();
	// One allowance for the whole archive, spent by every entry that inflates
	// -- including the ones that inflate later, on first access.
	const budget = new Budget(opts.inflateLimit ?? MAX_ARCHIVE_INFLATED, opts.entryLimit ?? MAX_INFLATED);
	const largeLimit = opts.largeLimit ?? MAX_LARGE_INFLATED;
	let p = cdOffset;

	for (let i = 0; i < entryCount; i++) {
		if (p < 0 || p + 46 > bytes.length || view.getUint32(p, true) !== CD_SIG) {
			throw new ZipError('The central directory is damaged');
		}
		const flags = view.getUint16(p + 8, true);
		const method = view.getUint16(p + 10, true);
		let compressedSize = view.getUint32(p + 20, true);
		let uncompressedSize = view.getUint32(p + 24, true);
		const nameLen = view.getUint16(p + 28, true);
		const extraLen = view.getUint16(p + 30, true);
		const commentLen = view.getUint16(p + 32, true);
		let localOffset = view.getUint32(p + 42, true);

		// The record's three variable parts have to fit too. `subarray` would
		// quietly clip a name that runs off the end, and the entry would then
		// be looked up -- and reported -- under a name the archive never gave it.
		if (p + 46 + nameLen + extraLen + commentLen > bytes.length) {
			throw new ZipError(
				`The central directory runs past the end of this ${bytes.length}-byte archive`,
			);
		}

		const nameBytes = bytes.subarray(p + 46, p + 46 + nameLen);
		const name = decodeName(nameBytes);

		if (flags & 0x01) {
			throw new ZipError(
				`'${name}' is encrypted. Ecolego can obfuscate a project on save; ` +
				`re-save it without that option, or export the model, before importing.`,
			);
		}

		// ZIP64 extended information, when the 32-bit fields are saturated.
		if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff
			|| localOffset === 0xffffffff) {
			const extra = readZip64Extra(
				view, p + 46 + nameLen, extraLen,
				{ compressedSize, uncompressedSize, localOffset }, name,
			);
			compressedSize = extra.compressedSize;
			uncompressedSize = extra.uncompressedSize;
			localOffset = extra.localOffset;
		}

		p += 46 + nameLen + extraLen + commentLen;

		if (name.endsWith('/')) continue; // a directory entry

		// Every one of these numbers came out of the file, and a file is
		// entitled to lie. `DataView` answers an out-of-range read with a
		// RangeError from inside the standard library, which reaches the user
		// as "Offset is outside the bounds of the DataView" -- true, and
		// useless. Checked here instead, so a damaged archive is reported as a
		// damaged archive.
		if (localOffset < 0 || localOffset + 30 > bytes.length) {
			throw new ZipError(
				`'${name}' says its data begins at byte ${localOffset}, which is `
				+ `outside this ${bytes.length}-byte archive.`,
			);
		}
		// The local header repeats the name and extra field, and its extra
		// field length can differ from the central one.
		if (view.getUint32(localOffset, true) !== LFH_SIG) {
			throw new ZipError(`The local header for '${name}' is damaged`);
		}
		const lNameLen = view.getUint16(localOffset + 26, true);
		const lExtraLen = view.getUint16(localOffset + 28, true);
		const dataStart = localOffset + 30 + lNameLen + lExtraLen;
		if (dataStart > bytes.length || dataStart + compressedSize > bytes.length) {
			throw new ZipError(
				`'${name}' claims ${compressedSize} bytes from ${dataStart}, which `
				+ `runs past the end of this ${bytes.length}-byte archive.`,
			);
		}
		const raw = bytes.subarray(dataStart, dataStart + compressedSize);

		const large = !!opts.large?.(name);
		if (method === 0) {
			// Stored data cannot expand, so it is outside the budget: it is
			// already in the archive and bounded by it. Deferred all the same,
			// because a copy nobody asked for is still a copy -- and streamed
			// as it lies, since a stream is read rather than kept.
			out.defer(name, () => raw.slice(), large ? async function* storedChunk() { yield raw; } : null);
		} else if (method === 8) {
			// The XML is what the importer reads, and so the only thing worth
			// the platform's asynchronous inflater up front. Everything else
			// waits until something asks for it -- see ZipEntries -- and a
			// large entry, read as it arrives, gets that inflater then.
			if (/\.xml$/i.test(name)) {
				out.set(name, await inflateEntry(raw, uncompressedSize, name, budget));
			} else if (large) {
				// Refused when it is read, not here: a result file that will not
				// read costs its run and not the model beside it.
				const limit = () => largeAllowanceFor(uncompressedSize, compressedSize, name, budget.entry, largeLimit);
				out.defer(name, () => inflateSync(raw, uncompressedSize, name, limit()),
					() => inflateStream(raw, uncompressedSize, name, limit()));
			} else {
				out.defer(name, () => inflateEntrySync(raw, uncompressedSize, name, budget));
			}
		} else {
			throw new ZipError(
				`'${name}' uses compression method ${method}, which is not supported ` +
				`(only stored and deflate are).`,
			);
		}
	}

	return out;
}

/**
 * What an archive on disk holds, and where, read from its end and nothing
 * else: name to `{method, compressedSize, uncompressedSize, localOffset}`, in
 * the order its directory lists them, directories left out.
 *
 * A results file is a model with a run beside it, and the run of an
 * assessment is a gigabyte, which an engine on this machine can open where
 * the file lies (`openModelFile` in ../ui/app.js). Read whole to take the
 * model out, the run would be in the tab after all; the directory says
 * where the model is, and `unzipFile` reads just that.
 *
 * Only an archive as this application writes one is read so: one that needs
 * ZIP64, is encrypted, or whose directory does not read is null, and is read
 * whole with `unzip`, which says what is wrong with it.
 *
 * @param {Blob} blob
 * @returns {Promise<Map<string, object>|null>}
 */
export async function zipDirectory(blob) {
	const size = blob.size;
	const from = Math.max(0, size - 0x10000 - 22);
	const tail = new Uint8Array(await blob.slice(from, size).arrayBuffer());
	let eocd;
	try {
		eocd = findEOCD(tail, new DataView(tail.buffer));
	} catch {
		return null;
	}
	const at = new DataView(tail.buffer);
	const cdSize = at.getUint32(eocd.offset + 12, true);
	const { entryCount, cdOffset } = eocd;
	// The directory ends where the end record begins, as a writer lays it out.
	if (entryCount === 0xffff || cdOffset === 0xffffffff || cdOffset + cdSize !== from + eocd.offset) return null;
	const cd = new Uint8Array(await blob.slice(cdOffset, cdOffset + cdSize).arrayBuffer());
	const view = new DataView(cd.buffer);
	const out = new Map();
	let p = 0;
	for (let i = 0; i < entryCount; i++) {
		if (p + 46 > cd.length || view.getUint32(p, true) !== CD_SIG) return null;
		const flags = view.getUint16(p + 8, true);
		const method = view.getUint16(p + 10, true);
		const compressedSize = view.getUint32(p + 20, true);
		const uncompressedSize = view.getUint32(p + 24, true);
		const nameLen = view.getUint16(p + 28, true);
		const extraLen = view.getUint16(p + 30, true);
		const commentLen = view.getUint16(p + 32, true);
		const localOffset = view.getUint32(p + 42, true);
		if (p + 46 + nameLen + extraLen + commentLen > cd.length) return null;
		if (flags & 0x01 || compressedSize === 0xffffffff || uncompressedSize === 0xffffffff
			|| localOffset === 0xffffffff) return null;
		const name = decodeName(cd.subarray(p + 46, p + 46 + nameLen));
		p += 46 + nameLen + extraLen + commentLen;
		if (name.endsWith('/')) continue;
		out.set(name, { method, compressedSize, uncompressedSize, localOffset });
	}
	return out;
}

/**
 * The entries of an archive on disk that `want` asks for, each read from where
 * `directory` (`zipDirectory`) says it lies, and nothing else read: a Map of
 * name to bytes as `unzip` gives them, inflated within the same allowance --
 * a `large` entry within its own, as `unzip` allows one -- and checked as it
 * checks them.
 *
 * @param {Blob} blob
 * @param {Map<string, object>} directory  from `zipDirectory`
 * @param {{want?: (name: string) => boolean, large?: (name: string) => boolean,
 *   inflateLimit?: number, entryLimit?: number, largeLimit?: number}} [opts]
 * @returns {Promise<Map<string, Uint8Array>>}
 */
export async function unzipFile(blob, directory, opts = {}) {
	const want = opts.want ?? (() => true);
	const budget = new Budget(opts.inflateLimit ?? MAX_ARCHIVE_INFLATED, opts.entryLimit ?? MAX_INFLATED);
	const largeLimit = opts.largeLimit ?? MAX_LARGE_INFLATED;
	const out = new Map();
	for (const [name, e] of directory) {
		if (!want(name)) continue;
		const head = new Uint8Array(await blob.slice(e.localOffset, e.localOffset + 30).arrayBuffer());
		const view = new DataView(head.buffer);
		if (head.length < 30 || view.getUint32(0, true) !== LFH_SIG) {
			throw new ZipError(`The local header for '${name}' is damaged`);
		}
		const dataStart = e.localOffset + 30 + view.getUint16(26, true) + view.getUint16(28, true);
		if (dataStart + e.compressedSize > blob.size) {
			throw new ZipError(
				`'${name}' claims ${e.compressedSize} bytes from ${dataStart}, which `
				+ `runs past the end of this ${blob.size}-byte archive.`,
			);
		}
		const raw = new Uint8Array(await blob.slice(dataStart, dataStart + e.compressedSize).arrayBuffer());
		if (e.method === 0) {
			out.set(name, raw);
		} else if (e.method === 8) {
			out.set(name, opts.large?.(name)
				? inflateSync(raw, e.uncompressedSize, name,
					largeAllowanceFor(e.uncompressedSize, e.compressedSize, name, budget.entry, largeLimit))
				: await inflateEntry(raw, e.uncompressedSize, name, budget));
		} else {
			throw new ZipError(
				`'${name}' uses compression method ${e.method}, which is not supported ` +
				`(only stored and deflate are).`,
			);
		}
	}
	return out;
}

function findEOCD(bytes, view) {
	// The end-of-central-directory record sits in the last 64KB, after a
	// variable-length comment.
	const min = Math.max(0, bytes.length - 0x10000 - 22);
	for (let p = bytes.length - 22; p >= min; p--) {
		if (view.getUint32(p, true) === EOCD_SIG) {
			return {
				offset: p,
				entryCount: view.getUint16(p + 10, true),
				cdOffset: view.getUint32(p + 16, true),
			};
		}
	}
	throw new ZipError(
		'This does not look like a ZIP archive. An Ecolego project (.eco) is a ' +
		'zipped project folder; a bare model.xml should be opened directly instead.',
	);
}

/**
 * The ZIP64 end record, for the rare enormous project.
 *
 * Every offset read here is a number out of the file, and the two functions
 * below used to believe all of them. An unchecked `DataView` read answers with
 * a RangeError from inside the standard library, so a crafted archive reported
 * itself as "Offset is outside the bounds of the DataView" -- exactly the
 * message the checks in `unzip` were written to keep away from the user,
 * arriving by the one route that had none of its own.
 */
function findZip64(bytes, view, eocdOffset) {
	const locator = eocdOffset - 20;
	if (locator < 0 || locator + 20 > bytes.length) return null;
	if (view.getUint32(locator, true) !== EOCD64_LOCATOR_SIG) return null;
	const at = view.getBigUint64(locator + 8, true);
	const z64 = Number(at);
	// 56 bytes: through the central directory offset, the last field wanted.
	if (!Number.isSafeInteger(z64) || z64 < 0 || z64 + 56 > bytes.length) {
		throw new ZipError(
			`This archive says its ZIP64 directory is at byte ${at}, which is outside `
			+ `its own ${bytes.length} bytes.`,
		);
	}
	if (view.getUint32(z64, true) !== EOCD64_SIG) return null;
	return {
		entryCount: Number(view.getBigUint64(z64 + 32, true)),
		cdOffset: Number(view.getBigUint64(z64 + 48, true)),
	};
}

function readZip64Extra(view, start, length, current, name) {
	let p = start;
	// The extra field's length is a number in the file too, and the records
	// inside it carry lengths of their own, so the walk is clamped to the
	// archive and each 64-bit read is checked against the record it is in.
	const end = Math.min(start + length, view.byteLength);
	const out = { ...current };
	while (p + 4 <= end) {
		const id = view.getUint16(p, true);
		const size = view.getUint16(p + 2, true);
		if (id === 0x0001) {
			let q = p + 4;
			const stop = Math.min(p + 4 + size, end);
			const next = () => {
				if (q + 8 > stop) {
					throw new ZipError(
						`The ZIP64 record for '${name}' says it is ${size} bytes long but `
						+ `does not hold the sizes it promises; the archive looks damaged.`,
					);
				}
				const v = Number(view.getBigUint64(q, true));
				q += 8;
				return v;
			};
			if (out.uncompressedSize === 0xffffffff) out.uncompressedSize = next();
			if (out.compressedSize === 0xffffffff) out.compressedSize = next();
			if (out.localOffset === 0xffffffff) out.localOffset = next();
			break;
		}
		p += 4 + size;
	}
	return out;
}

function decodeName(nameBytes) {
	// Bit 11 of the flags means the name is UTF-8, and without it the spec
	// says CP437. There used to be a branch on that bit which decoded UTF-8
	// down both arms -- a ternary with nothing in it. UTF-8 is kept, on
	// purpose and unconditionally: CP437 needs a 128-entry table TextDecoder
	// does not carry, its low half is ASCII and so identical to UTF-8, and
	// every name in these archives is ASCII, because the writer emits
	// UTF-8 and sets the flag. A high byte in an unflagged name therefore
	// comes back as U+FFFD, which garbles that name in the "the archive
	// holds:" message and does nothing else -- model.xml is matched on its
	// basename, and that cannot contain one.
	return new TextDecoder('utf-8').decode(nameBytes);
}

/**
 * `deflate-raw` is a recent addition to DecompressionStream -- Node gained it
 * after 20.10, older Safari lacks it -- so we probe once and fall back to the
 * bundled inflate. The native path is preferred where present because it is
 * substantially faster on large archives.
 */
let nativeRawDeflate = null;
function hasNativeRawDeflate() {
	if (nativeRawDeflate !== null) return nativeRawDeflate;
	try {
		if (typeof DecompressionStream === 'undefined') {
			nativeRawDeflate = false;
		} else {
			// eslint-disable-next-line no-new
			new DecompressionStream('deflate-raw');
			nativeRawDeflate = true;
		}
	} catch {
		nativeRawDeflate = false;
	}
	return nativeRawDeflate;
}

/**
 * Whether an error is the platform's inflater refusing the data, rather than
 * this module's own cap. The platform says why in words of its own, or in
 * none -- Node 26's says nothing at all of a bad block or of data that stops
 * short -- and it refuses bytes after the end of the stream, which the bundled
 * inflater leaves alone, as zlib does. So the bundled inflater reads such an
 * entry again: it gives the entry back, or says what is wrong with it in the
 * same words on every platform.
 */
function platformRefused(e) {
	return !(e instanceof ZipError) && !(e instanceof InflateError);
}

/**
 * How much this entry may produce: the smaller of the per-entry cap and what
 * is left of the archive's budget, with the directory's own claim refused
 * before a byte is decompressed. A declared size costs nothing to inspect and
 * everything to believe.
 */
function allowanceFor(expectedSize, name, budget) {
	if (expectedSize > budget.entry) {
		throw new ZipError(
			`'${name}' says it expands to ${Math.round(expectedSize / 1048576)} MB, `
			+ `past the ${Math.round(budget.entry / 1048576)} MB this reader will `
			+ `decompress. No real model is that large.`,
		);
	}
	budget.check(name, expectedSize);
	return Math.min(budget.entry, budget.left);
}

/**
 * How much a large entry may produce (see LARGE_RATIO), with the directory's
 * claim refused before a byte is decompressed.
 */
function largeAllowanceFor(expectedSize, compressedSize, name, floor, ceiling) {
	const limit = Math.min(ceiling, Math.max(floor, LARGE_RATIO * compressedSize));
	if (expectedSize <= limit) return limit;
	const mb = (n) => Math.round(n / 1048576);
	throw new ZipError(limit < ceiling
		? `'${name}' says it expands ${Math.round(expectedSize / Math.max(1, compressedSize))} times over, `
			+ `to ${mb(expectedSize)} MB. A result file may expand ${LARGE_RATIO} times, which numbers `
			+ 'never reach, so the archive is either damaged or built to exhaust memory.'
		: `'${name}' says it expands to ${mb(expectedSize)} MB, past the ${mb(ceiling)} MB this `
			+ 'reader will decompress for one file.');
}

/** Checks what came out against the directory. */
function sizeAsSaid(length, expectedSize, name) {
	if (expectedSize && length !== expectedSize) {
		throw new ZipError(
			`'${name}' inflated to ${length} bytes but the directory says ` +
			`${expectedSize}; the archive looks damaged.`,
		);
	}
}

/** Charges what actually came out, and checks it against the directory. */
function accept(buf, expectedSize, name, budget) {
	budget.spend(name, buf.length);
	sizeAsSaid(buf.length, expectedSize, name);
	return buf;
}

async function inflateEntry(raw, expectedSize, name, budget) {
	const limit = allowanceFor(expectedSize, name, budget);
	let buf;
	try {
		if (hasNativeRawDeflate()) {
			// The browser's own inflater is not bounded either, so the stream
			// is cut off at the cap rather than read to the end. A zip bomb is
			// a small file: the compressed side says nothing about how much
			// comes out.
			const stream = new Blob([raw]).stream()
				.pipeThrough(new DecompressionStream('deflate-raw'))
				.pipeThrough(cappedAt(limit, name));
			try {
				buf = new Uint8Array(await new Response(stream).arrayBuffer());
			} catch (e) {
				if (!platformRefused(e)) throw e;
				buf = inflateRawJS(raw, expectedSize, limit);
			}
		} else {
			buf = inflateRawJS(raw, expectedSize, limit);
		}
	} catch (e) {
		if (e instanceof ZipError) throw e;
		throw new ZipError(`Could not decompress '${name}': ${e.message}`);
	}
	return accept(buf, expectedSize, name, budget);
}

/**
 * The same, for an entry inflated on first access. `get` answers
 * synchronously, so this path is the bundled inflater's alone -- see
 * ZipEntries.
 */
function inflateEntrySync(raw, expectedSize, name, budget) {
	const limit = allowanceFor(expectedSize, name, budget);
	let buf;
	try {
		buf = inflateRawJS(raw, expectedSize, limit);
	} catch (e) {
		if (e instanceof ZipError) throw e;
		throw new ZipError(`Could not decompress '${name}': ${e.message}`);
	}
	return accept(buf, expectedSize, name, budget);
}

/** A large entry, whole, by the bundled inflater: outside the budget (see LARGE_RATIO). */
function inflateSync(raw, expectedSize, name, limit) {
	let buf;
	try {
		buf = inflateRawJS(raw, expectedSize, limit);
	} catch (e) {
		if (e instanceof ZipError) throw e;
		throw new ZipError(`Could not decompress '${name}': ${e.message}`);
	}
	sizeAsSaid(buf.length, expectedSize, name);
	return buf;
}

/**
 * A large entry as the chunks the platform's inflater hands over, cut off at
 * its allowance as `inflateEntry` cuts the XML off; whole, from the bundled
 * inflater, where there is no platform inflater for raw DEFLATE. A reader
 * that stops early stops the inflater too.
 */
async function* inflateStream(raw, expectedSize, name, limit) {
	if (!hasNativeRawDeflate()) {
		yield inflateSync(raw, expectedSize, name, limit);
		return;
	}
	const reader = new Blob([raw]).stream()
		.pipeThrough(new DecompressionStream('deflate-raw'))
		.pipeThrough(cappedAt(limit, name))
		.getReader();
	let total = 0;
	let done = false;
	try {
		for (;;) {
			let next;
			try {
				next = await reader.read();
			} catch (e) {
				done = true;
				if (e instanceof ZipError) throw e;
				if (!platformRefused(e)) throw new ZipError(`Could not decompress '${name}': ${e.message}`);
				// The bundled inflater reads it again from the start: what it
				// gives beyond what has been handed over is the rest.
				const whole = inflateSync(raw, expectedSize, name, limit);
				if (whole.length > total) yield whole.subarray(total);
				return;
			}
			if (next.done) break;
			total += next.value.byteLength;
			yield next.value;
		}
		done = true;
	} finally {
		if (!done) reader.cancel().catch(() => {});
	}
	sizeAsSaid(total, expectedSize, name);
}

/**
 * A transform that passes bytes through and fails past a total.
 *
 * `new Response(stream).arrayBuffer()` will happily assemble tens of
 * gigabytes; this is what stops it, at the same cap the JavaScript inflater
 * uses so that the two paths refuse the same archives.
 */
function cappedAt(limit, name) {
	let total = 0;
	return new TransformStream({
		transform(chunk, controller) {
			total += chunk.byteLength;
			if (total > limit) {
				controller.error(new InflateError(
					`'${name}' expands past the ${Math.round(limit / 1048576)} MB left for `
					+ `it, which is far more than any real model -- the archive is either `
					+ `damaged or built to exhaust memory`,
				));
				return;
			}
			controller.enqueue(chunk);
		},
	});
}

/** Decodes an entry as UTF-8 text. */
export function entryText(bytes) {
	return new TextDecoder('utf-8').decode(bytes);
}

// --- writing ------------------------------------------------------------------

/**
 * CRC-32, which a ZIP entry carries and a reader checks.
 *
 * The table is built once on first use rather than written out: 256 entries of
 * hex would be a screenful of numbers nobody can check by eye, and the
 * polynomial they come from is one line that can be.
 */
let crcTable = null;

export function crc32(bytes) {
	if (!crcTable) {
		crcTable = new Uint32Array(256);
		for (let n = 0; n < 256; n++) {
			let c = n;
			// 0xedb88320 is the reversed form of the CRC-32 polynomial, which
			// is the form a right-shifting implementation needs.
			for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
			crcTable[n] = c >>> 0;
		}
	}
	let c = 0xffffffff;
	for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

/** Runs bytes through one of `CompressionStream`'s formats, or null. */
async function compress(bytes, format) {
	try {
		const out = new Response(
			new Blob([bytes]).stream().pipeThrough(new CompressionStream(format)),
		);
		return new Uint8Array(await out.arrayBuffer());
	} catch {
		return null;
	}
}

/**
 * Deflate, in the raw form a ZIP entry holds.
 *
 * Two routes, because `deflate-raw` is newer than `deflate` and not everywhere
 * yet -- Node 20 has the second and not the first, which is how this was
 * found: the archive came out 2% *larger* than the JSON in it, because every
 * entry had quietly fallen back to stored.
 *
 * The second route is zlib's own framing with the framing removed. A zlib
 * stream is a two-byte header, the raw deflate data, and a four-byte Adler-32:
 * take the middle and it is exactly what a ZIP entry wants. Safe because
 * `CompressionStream` never sets a preset dictionary, which is the one thing
 * that would make the header longer than two bytes.
 *
 * Null when neither is available, and the caller stores instead. A correct
 * archive that is larger than it needs to be beats a save that fails.
 */
async function deflateRaw(bytes) {
	if (typeof CompressionStream === 'undefined') return null;
	const direct = await compress(bytes, 'deflate-raw');
	if (direct) return direct;
	const wrapped = await compress(bytes, 'deflate');
	if (!wrapped || wrapped.length < 7) return null;
	return wrapped.subarray(2, wrapped.length - 4);
}

/**
 * One or more entries, as a ZIP archive.
 *
 * Enough of the format to be read by anything -- local headers, deflate or
 * stored data, a central directory and an end record. No ZIP64: an entry is
 * refused past 4 GB rather than written in a form half the tools in the world
 * would not open, and the largest model here is 35 MB before it is compressed.
 *
 * Sizes are known before anything is written, so there are no data descriptors
 * and the local header is complete -- which is the shape the widest range of
 * readers, including this file's own, handles without special cases.
 *
 * **What is written is what `unzip` will read back.** The reader stops at
 * `MAX_ARCHIVE_INFLATED` of deflated data for the whole archive, and a run
 * saved with its model can be larger than that -- so Save wrote archives that
 * Open refused. An entry that would take the deflated total past the reader's
 * allowance is stored instead: stored data is outside it, being already in the
 * archive and bounded by it. The file is larger, and it opens.
 *
 * `store` writes every entry stored. Deflate is the platform's, and platforms'
 * encoders choose different bytes for the same data; stored entries are the
 * same archive wherever it is made, which is what the .eco export wants
 * (see ./ecoexport.js).
 *
 * @param {Array<{name: string, bytes: Uint8Array}>} entries
 * @param {{modified?: Date, inflateLimit?: number, store?: boolean}} [opts]
 *   `inflateLimit` is the reader's allowance, `MAX_ARCHIVE_INFLATED` unless a
 *   test says otherwise
 * @returns {Promise<Uint8Array>}
 */
export async function zip(entries, opts = {}) {
	// The count is 16 bits in the end record, for the same reason.
	if (entries.length > 0xffff) {
		throw new ZipError(`${entries.length.toLocaleString()} entries need ZIP64, which this writer does not produce.`);
	}
	const when = dosTime(opts.modified ?? new Date(0));
	const limit = opts.store ? -1 : opts.inflateLimit ?? MAX_ARCHIVE_INFLATED;
	const local = [];
	const central = [];
	let offset = 0;
	let inflated = 0;

	for (const entry of entries) {
		const name = new TextEncoder().encode(entry.name);
		const raw = entry.bytes;
		if (raw.length > 0xffffffff) {
			throw new ZipError(`'${entry.name}' is ${raw.length} bytes, which needs ZIP64 `
				+ 'and is more than this writer will produce.');
		}
		// Stored when deflate did not help, which happens for something already
		// compressed and for the empty file -- and when the reader would not
		// inflate this much more of one archive. Not compressed at all then:
		// deflating a hundred megabytes to throw the answer away is time.
		const fits = inflated + raw.length <= limit;
		const packed = fits ? await deflateRaw(raw) : null;
		const useDeflate = packed != null && packed.length < raw.length;
		if (useDeflate) inflated += raw.length;
		const data = useDeflate ? packed : raw;
		const method = useDeflate ? 8 : 0;
		const sum = crc32(raw);

		const lfh = new Uint8Array(30 + name.length);
		const lv = new DataView(lfh.buffer);
		lv.setUint32(0, LFH_SIG, true);
		lv.setUint16(4, 20, true);          // version needed: 2.0, for deflate
		lv.setUint16(6, 0x0800, true);      // the name is UTF-8
		lv.setUint16(8, method, true);
		lv.setUint16(10, when.time, true);
		lv.setUint16(12, when.date, true);
		lv.setUint32(14, sum, true);
		lv.setUint32(18, data.length, true);
		lv.setUint32(22, raw.length, true);
		lv.setUint16(26, name.length, true);
		lfh.set(name, 30);

		const cdh = new Uint8Array(46 + name.length);
		const cv = new DataView(cdh.buffer);
		cv.setUint32(0, CD_SIG, true);
		cv.setUint16(4, 20, true);          // version made by
		cv.setUint16(6, 20, true);          // version needed
		cv.setUint16(8, 0x0800, true);
		cv.setUint16(10, method, true);
		cv.setUint16(12, when.time, true);
		cv.setUint16(14, when.date, true);
		cv.setUint32(16, sum, true);
		cv.setUint32(20, data.length, true);
		cv.setUint32(24, raw.length, true);
		cv.setUint16(28, name.length, true);
		cv.setUint32(42, offset, true);
		cdh.set(name, 46);

		local.push(lfh, data);
		central.push(cdh);
		offset += lfh.length + data.length;
		// The end record says where the directory starts in 32 bits, and a
		// number past them would be written as something else entirely: an
		// archive that every reader opens at the wrong place.
		if (offset > 0xffffffff) {
			throw new ZipError('The archive would be larger than 4 GB, which needs ZIP64 '
				+ 'and is more than this writer will produce.');
		}
	}

	const cdSize = central.reduce((n, c) => n + c.length, 0);
	const eocd = new Uint8Array(22);
	const ev = new DataView(eocd.buffer);
	ev.setUint32(0, EOCD_SIG, true);
	ev.setUint16(8, entries.length, true);
	ev.setUint16(10, entries.length, true);
	ev.setUint32(12, cdSize, true);
	ev.setUint32(16, offset, true);

	const parts = [...local, ...central, eocd];
	const total = parts.reduce((n, p) => n + p.length, 0);
	const out = new Uint8Array(total);
	let at = 0;
	for (const p of parts) { out.set(p, at); at += p.length; }
	return out;
}

/**
 * A date and time in the form a ZIP entry carries: MS-DOS, two seconds of
 * resolution, and no year before 1980.
 *
 * The default is the epoch, which lands on 1980-01-01 -- deliberately, so that
 * saving the same model twice gives the same bytes. A file whose checksum
 * changes when nothing in it did is a file nobody can compare.
 */
function dosTime(d) {
	const year = Math.max(1980, d.getFullYear());
	return {
		date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | Math.max(1, d.getDate()),
		time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
	};
}

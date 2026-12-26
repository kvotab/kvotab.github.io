/* ==========================================================================
   ENSDF.HTML: OPENING AN ENSDF FILE OF YOUR OWN

   Reads what a visitor drops or picks -- a release zip as NNDC publishes it
   (ensdf_YYMMDD.zip), the ensdf.001 ... ensdf.300 files out of one, any
   ENSDF text, or one of these packed with gzip -- through ensdf-parse.js,
   and answers with the same summary and per-mass details the built-in
   release is made of.

   Zip entries are inflated by the browser's own DecompressionStream, so no
   zip library is fetched. Files are read one at a time and each is dropped
   once it has been parsed; a whole release is 265 MB of text and never has
   to be in memory at once.

   What a zip says of each of its entries, its length and its CRC-32, is
   held against what came out of it, so that a damaged download is not read
   as if it were whole. A file that cannot be read -- a damaged entry of a
   zip, one of several files chosen -- is left out and told of (`skipped`),
   and the rest is read all the same. Where nothing is left to read, the
   error says what the file seems to be in place of ENSDF: a web page saved
   for the release, a zip that is cut short or locked with a password.

   Runs in the page's worker (ensdf-worker.js) and, where a worker cannot be
   started -- a page opened from the file system -- on the page itself.

   One global: KVOT_ENSDF_OPEN.
   ========================================================================== */
/* global KVOT_ENSDF */
(function (root) {
  'use strict';

  const P = root.KVOT_ENSDF;

  /* What gzip packed, given in parts. The browser holds the length and the CRC-32 at its end against what came out. */
  async function gunzip(parts) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('this browser cannot unpack files: unpack it and open the ensdf.* files instead');
    }
    try {
      return new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    } catch (e) {
      throw new Error('it is damaged: download it once more');
    }
  }

  /* The CRC-32 of bytes that were kept in a zip as they are. */
  let table = null;
  function crc32(bytes) {
    if (!table) {
      table = Uint32Array.from({ length: 256 }, (_, n) => {
        let c = n;
        for (let i = 0; i < 8; i++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        return c >>> 0;
      });
    }
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  const begins = (b, ...bytes) => b.length >= bytes.length && bytes.every((v, i) => b[i] === v);
  const looksZip = (b) => begins(b, 0x50, 0x4b, 0x03, 0x04) || begins(b, 0x50, 0x4b, 0x05, 0x06);
  const looksGzip = (b) => begins(b, 0x1f, 0x8b);
  const decoder = new TextDecoder('latin1');

  /* What a file that is not ENSDF is, by how it begins; '' where that does not tell. */
  function kindOf(b) {
    if (begins(b, 0x25, 0x50, 0x44, 0x46)) return 'a PDF document';
    if (begins(b, 0x37, 0x7a, 0xbc, 0xaf)) return 'a 7-Zip archive: unpack it and open the ensdf.* files';
    if (begins(b, 0x52, 0x61, 0x72, 0x21)) return 'a RAR archive: unpack it and open the ensdf.* files';
    if (begins(b, 0x89, 0x50, 0x4e, 0x47) || begins(b, 0xff, 0xd8, 0xff) || begins(b, 0x47, 0x49, 0x46)) return 'a picture';
    if (decoder.decode(b.subarray(257, 262)) === 'ustar') return 'a tar archive: unpack it and open the ensdf.* files';
    const text = decoder.decode(b.subarray(0, 400)).trimStart().toLowerCase();
    if (/^(<!doctype html|<html|<head|<\?xml[^>]*>\s*<!doctype html)/.test(text)) return 'a web page: the download may have given an error page in place of the release';
    return '';
  }

  /* What a zip's directory says of its entries beside what zipEntries() (ensdf-parse.js) gives, in the same order:
     whether one is locked with a password, and its CRC-32. */
  function marksOf(bytes, count) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = bytes.length - 22;
    while (dv.getUint32(end, true) !== 0x06054b50) end--;
    const out = [];
    for (let p = dv.getUint32(end + 16, true); out.length < count;) {
      out.push({ locked: (dv.getUint16(p + 8, true) & 1) === 1 || dv.getUint16(p + 10, true) === 99, crc: dv.getUint32(p + 16, true) });
      p += 46 + dv.getUint16(p + 28, true) + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    }
    return out;
  }

  /* The entries of a zip that are to be read: the ENSDF files, or where none is named as one, every file. */
  function entriesOf(bytes) {
    let entries;
    try {
      entries = P.zipEntries(bytes);
      marksOf(bytes, entries.length).forEach((m, i) => Object.assign(entries[i], m));
    } catch (e) {
      throw new Error(/zip64/.test(e.message) ? 'it is a zip file of a kind that is not read here (zip64): unpack it and open the ensdf.* files'
        : 'the zip file is damaged or cut short: download it once more');
    }
    entries = entries.filter((e) => !e.name.endsWith('/'));
    const ens = entries.filter((e) => P.isEnsdfName(e.name));
    if (ens.length) entries = ens;
    return entries.sort((p, q) => p.name.localeCompare(q.name, 'en', { numeric: true }));
  }

  async function unpacked(bytes, e) {
    if (e.locked) throw new Error('it is locked with a password: unpack it and open the files');
    if (e.offset + e.csize > bytes.length) throw new Error('the zip file is cut short: download it once more');
    const raw = bytes.subarray(e.offset, e.offset + e.csize);
    if (e.method === 0) {
      if (crc32(raw) !== e.crc) throw new Error('it is damaged: download it once more');
      return raw;
    }
    if (e.method === 8) {
      /* gzip is the same packing between a head of ten bytes and a foot with the CRC-32 and the length. */
      const foot = new DataView(new ArrayBuffer(8));
      foot.setUint32(0, e.crc, true);
      foot.setUint32(4, e.size, true);
      return gunzip([new Uint8Array([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 255]), raw, foot.buffer]);
    }
    throw new Error(`it is packed in a way that is not read here (method ${e.method}): unpack it and open the files`);
  }

  /* A file's text. ENSDF is one byte a character; a program may have saved it as UTF-16, or ended its lines as old Macs did. */
  function textOf(b) {
    const text = begins(b, 0xff, 0xfe) ? new TextDecoder('utf-16le').decode(b)
      : begins(b, 0xfe, 0xff) ? new TextDecoder('utf-16be').decode(b) : decoder.decode(b);
    return text.includes('\n') ? text : text.replace(/\r/g, '\n');
  }

  /* A file's bytes, whole. One changed or moved away since it was chosen is said to be so. */
  async function bytesOf(blob) {
    try {
      return new Uint8Array(await blob.arrayBuffer());
    } catch (e) {
      throw new Error('it could not be read: it may have been changed or moved since it was chosen');
    }
  }

  /**
   * A release label from a file name: ensdf_250101.zip -> ENSDF 2025-01-01,
   * and the parts of an older one, ensdf_120307_099.zip -> ENSDF 2012-03-07
   * or ENSDF_0410_099.zip -> ENSDF 2004-10 (until 2011 NNDC named a release
   * by its month alone).
   */
  function labelFor(names) {
    for (const n of names) {
      if (!/ensdf/i.test(n)) continue;
      let m = /(?:^|[^\d])(\d{2})(\d{2})(\d{2})(?:[^\d]|$)/.exec(n);
      if (m && +m[2] >= 1 && +m[2] <= 12) return { id: `${m[1]}${m[2]}${m[3]}`, label: `ENSDF 20${m[1]}-${m[2]}-${m[3]}` };
      m = /ensdf[_-](\d{2})(\d{2})(?:[_.]|$)/i.exec(n);
      if (m && +m[2] >= 1 && +m[2] <= 12) return { id: `${m[1]}${m[2]}`, label: `ENSDF 20${m[1]}-${m[2]}` };
    }
    return { id: '', label: names.length === 1 ? names[0] : `${names.length} ENSDF files` };
  }

  /* Mass numbers as ranges, "1–99, 200–294": a part of a release has a gap where the next part would have been. */
  function rangesOf(masses) {
    const all = [...new Set(masses)].sort((p, q) => p - q);
    const out = [];
    for (const a of all) {
      const last = out[out.length - 1];
      if (last && a - last[1] <= 5) last[1] = a; else out.push([a, a]);
    }
    return out;
  }

  /**
   * @param {Array<File|Blob>} files
   * @param {function({done: number, total: number, name: string})} [progress]
   * @param {{folder?: string, stopped?: function(): boolean}} [how] - the
   *   name of the folder the files were in; and whether nobody waits for
   *   them any longer, asked after each file
   * @returns {Promise<{summary: Object, details: Map<number, Object>}>} in
   *   summary.release: id, label, name (the label without the mass numbers
   *   a part of a release has), source, and skipped: [{name, why}], what
   *   could not be read or holds no ENSDF data, left out where there is none
   */
  async function readFiles(files, progress, how = {}) {
    const builder = P.createBuilder();
    const names = files.map((f) => f.name || 'file');
    const skipped = [];
    const skip = (name, e) => skipped.push({ name, why: (e && e.message) || String(e) });
    const halt = () => { if (how.stopped && how.stopped()) throw Object.assign(new Error('the reading was stopped'), { name: 'AbortError' }); };
    /* First pass: what is there to read, so progress can count it. */
    const jobs = [];
    for (const f of files) {
      const name = f.name || 'file';
      try {
        /* Only a zip is read whole up front; plain files wait their turn. */
        const head = await bytesOf(f.slice(0, 400));
        if (looksZip(head)) {
          const bytes = await bytesOf(f);
          const entries = entriesOf(bytes);
          if (!entries.length) throw new Error('it is a zip file with nothing in it');
          for (const e of entries) jobs.push({ name: e.name, of: name, read: () => unpacked(bytes, e) });
        } else if (looksGzip(head)) {
          jobs.push({ name, read: async () => gunzip([await bytesOf(f)]) });
        } else {
          const kind = kindOf(head);
          if (kind) throw new Error(`it is ${kind}`);
          jobs.push({ name, read: () => bytesOf(f) });
        }
      } catch (e) {
        skip(name, e);
      }
      halt();
    }
    let done = 0;
    for (const job of jobs) {
      const { name } = job;
      try {
        const data = await job.read();
        const kind = job.of ? '' : kindOf(data);
        if (kind) throw new Error(`it is ${kind}`);
        const before = builder.datasetCount;
        builder.addText(textOf(data));
        /* A file chosen by itself that has no data set in it is told of; what stands beside the data in a release, a list or a note, is not. */
        if (builder.datasetCount === before && !job.of) throw new Error('it is not an ENSDF file: no data set was found in it');
      } catch (e) {
        skip(name, e);
      }
      job.read = null;
      done++;
      if (progress) progress({ done, total: jobs.length, name });
      halt();
    }
    const id = labelFor(how.folder ? [how.folder, ...names] : names);
    const name = !id.id && how.folder ? how.folder : id.label;
    const source = names.length <= 3 ? names.join(', ') : `${names[0]} … ${names[names.length - 1]}, ${names.length} files`;
    const result = builder.finish({
      id: id.id || 'opened', label: name, name, source: how.folder ? `${how.folder}: ${source}` : source, opened: true, ...(skipped.length ? { skipped } : {}),
    });
    const { release, nuclides } = result.summary;
    if (!release.nuclides) {
      /* Said of the one file, or of the first of several that say the same. */
      if (skipped.length) throw new Error(`${skipped[0].name}: ${skipped[0].why}${skipped.length > 1 ? `; and ${skipped.length - 1} more could not be read` : ''}`);
      throw new Error(builder.datasetCount ? 'no adopted ENSDF data sets were found; is this a part of a release?' : `${names.join(', ')}: there is no ENSDF file in it`);
    }
    /* A release that came in parts, _099, _199 and _300, of which not all are here, is named by what it holds. */
    if (id.id && names.every((n) => /[_-]\d{3}\.\w+$/.test(n))) {
      const ranges = rangesOf(nuclides.map((n) => n.a));
      if (ranges.length > 1 || ranges[0][0] > 10 || ranges[0][1] < 260) {
        release.label = `${id.label}, A = ${ranges.map(([from, to]) => (from === to ? `${from}` : `${from}–${to}`)).join(', ')}`;
      }
    }
    return result;
  }

  root.KVOT_ENSDF_OPEN = { readFiles, labelFor };
})(typeof self !== 'undefined' ? self : this);

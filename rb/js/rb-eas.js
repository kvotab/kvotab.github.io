/* ==========================================================================
   ECOLEGO ASSESSMENTS (.eas)

   An Ecolego assessment keeps the runs made with its model beside the model.
   It is a ZIP archive: simulation.xml lists every run kept -- what it saved,
   in which units, indexed by which lists -- and simulation/results/ holds each
   run's numbers, a file per run. Ecolego 5 kept one run, in results.dta;
   Ecolego 6 keeps the current run and any it was asked to archive, each in a
   file named by the run's GUID. Ecolego 4 kept one, in a results.dta that is
   something else altogether (easJavaResultFile).

   Each run opens as an HDF5 file of its own: written here, in memory, with
   h5wasm, in the shape this page reads results in, and then registered like
   any file read from disk. So a run is browsed as a file is -- the tree, the
   charts of a group's members, two runs compared in one tree, the exports.

       /time                         the output times, with their unit
       /IndexLists/Radionuclides     the members of each index list, in order
       /Nearfield/Conc_SWW/          a block indexed by one list: a group,
            @IndexLists = ['Materials']   which draws its members together
            Ac-227, Am-241, ...      one series per member
       /Biosphere/Dose_Crops/Cereals/Ac-227
                                     indexed by two: the nuclide is the leaf
       /Nearfield/Q_BF_SWW           a block that is not indexed

   A run in which nothing depends on time keeps no output times: it opens
   without a /time, each output one value, or one per realisation.

   The format is read as Kompartment reads it (kompartment/src/io/ecoruns.js),
   whose reading was checked against Ecolego's own runs of the same models.
   Two things differ, because this page shows the file rather than a model's
   run beside it. Every output the run saved comes in, named by the path
   Ecolego gives it. And a transfer is shown as Ecolego stored it: Ecolego 6
   stores a transfer's flux, Bq per year, and Ecolego 5 its rate; the unit
   each was saved with says which.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/* The ZIP records read here, by their signatures. */
const EAS_ZIP_END = 0x06054b50;
const EAS_ZIP_END64_LOCATOR = 0x07064b50;
const EAS_ZIP_END64 = 0x06064b50;
const EAS_ZIP_CENTRAL = 0x02014b50;
const EAS_ZIP_LOCAL = 0x04034b50;

/* A result file's header, and the header in front of each output's numbers. */
const EAS_DTA_HEADER = 1024;
const EAS_DTA_BLOCK_HEADER = 64;

/* What a stream begins with that Java wrote an object to, and what stands in
   front of each thing in one, by the names Java's own specification has for
   them (Java Object Serialization Specification, chapter 6). */
const EAS_JAVA_STREAM = 0xaced0005;
const EAS_JAVA = Object.freeze({
  NULL: 0x70, REFERENCE: 0x71, CLASSDESC: 0x72, OBJECT: 0x73, STRING: 0x74, ARRAY: 0x75,
  BLOCKDATA: 0x77, ENDBLOCKDATA: 0x78, BLOCKDATALONG: 0x7a
});
/* The number the first thing in a stream is referred to by; the others follow it. */
const EAS_JAVA_FIRST = 0x7e0000;
/* How many bytes a value of each of Java's own types takes, by the letter that stands for the type. */
const EAS_JAVA_BYTES = Object.freeze({ B: 1, C: 2, D: 8, F: 4, I: 4, J: 8, S: 2, Z: 1 });
/* How many things are read from one, and how deep in one another: more than any run holds. */
const EAS_JAVA_MOST = 2e7;
const EAS_JAVA_DEPTH = 64;

/** How many bytes of numbers an attribute can hold: HDF5 has room for 64 KB, its own words among them. */
const EAS_ATTRIBUTE_BYTES = 60000;

/* Attributes written as integers; every other number is written as a double. */
const EAS_INTEGER_ATTRIBUTES = new Set(['n_iter', 'outputs', 'series', 'not read', 'members']);

/**
 * The files open that exist only here, by the name each was registered under:
 * the runs opened from assessments, the files opened from an archive
 * (rb-packed.js) and those written out as HDF5 as they were opened. `file` is
 * the one open, `saveAs` the name it is saved under as HDF5 (pythonFileName),
 * `is` what it is, in words; of a run or a file of an archive, `assessment`
 * and `run` are what it was opened from and which one of that.
 *
 * @type {Map<string, {file: Object, saveAs: string, is: string, assessment?: string, run?: string}>}
 */
const easOpenedRuns = new Map();

/** What is said of a file open that exists only here; undefined for any other. */
function openedOnlyHere(fileKey) {
  const opened = easOpenedRuns.get(fileKey);
  return opened && loadedFiles[fileKey] === opened.file ? opened : undefined;
}

/* ── the archive ─────────────────────────────────────────────────────── */

/** The letters past ASCII of code page 850, DOS's for western Europe: a Windows there still names files in archives by it. */
const EAS_ZIP_CP850 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0';

/** The letters and signs past ASCII that files have in their names there. */
const EAS_ZIP_LETTERS = new Set('åäöÅÄÖéèêëüçàâæøÆØÉÜßáíóúñµ°²³±§½–');

/**
 * The names in an archive's directory, which says of a name that it is UTF-8 or
 * nothing at all. UTF-8 it may be all the same, from a Mac or from Unix. Else
 * it is in code page 850, as Windows' own ZIP folders and 7-Zip write it, or,
 * from some programs, in Windows-1252. In the wrong one of the two hardly a
 * letter comes out that names have, and one program wrote them all: they are
 * read in the one that gives more of them, and where that does not tell, in
 * the former.
 *
 * @param {Array<{called: Uint8Array, flags: number}>} found
 * @returns {string[]}
 */
function easZipNames(found) {
  const names = found.map(({ called, flags }) => {
    try { return UTF8_STRICT.decode(called); } catch (_) { return flags & 0x0800 ? new TextDecoder('utf-8').decode(called) : null; }
  });
  const unsaid = found.filter((_, i) => names[i] === null).map(({ called }) => called);
  const cp850 = (bytes) => Array.from(bytes, byte => (byte > 0x7f ? EAS_ZIP_CP850[byte - 0x80] : String.fromCharCode(byte))).join('');
  const windows1252 = (bytes) => WINDOWS_1252.decode(bytes);
  const lettersBy = (read) => unsaid.reduce((n, bytes) => n + [...read(bytes)].filter(letter => EAS_ZIP_LETTERS.has(letter)).length, 0);
  const read = lettersBy(windows1252) > lettersBy(cp850) ? windows1252 : cp850;
  return names.map((name, i) => (name === null ? read(found[i].called) : name).replace(/\\/g, '/'));
}

/**
 * The entries of a ZIP archive, by name, with forward slashes: Ecolego 5
 * wrote its archives on Windows with backslashes. Nothing is unpacked here.
 *
 * Every number used comes out of the file, and a file may lie, so each is
 * checked against the archive before anything is read where it points.
 *
 * @param {Uint8Array} bytes
 * @returns {Map<string, {name: string, flags: number, method: number,
 *   packed: number, size: number, local: number}>}
 */
function easZipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const damaged = (why) => new Error(`it is not a ZIP archive this page can read: ${why}`);

  // The end record sits in the last 64 KB, after a comment of its own.
  let end = -1;
  for (let p = bytes.length - 22, stop = Math.max(0, bytes.length - 22 - 0xffff); p >= stop; p--) {
    if (view.getUint32(p, true) === EAS_ZIP_END) { end = p; break; }
  }
  if (end < 0) throw damaged('it has no directory');
  let count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  // ZIP64, for an archive past 4 GB or 65,535 entries.
  if (count === 0xffff || at === 0xffffffff) {
    const locator = end - 20;
    if (locator >= 0 && view.getUint32(locator, true) === EAS_ZIP_END64_LOCATOR) {
      const record = Number(view.getBigUint64(locator + 8, true));
      if (!Number.isSafeInteger(record) || record < 0 || record + 56 > bytes.length
          || view.getUint32(record, true) !== EAS_ZIP_END64) {
        throw damaged('its ZIP64 directory is damaged');
      }
      count = Number(view.getBigUint64(record + 32, true));
      at = Number(view.getBigUint64(record + 48, true));
    }
  }

  const found = [];
  for (let i = 0; i < count; i++) {
    if (!Number.isSafeInteger(at) || at < 0 || at + 46 > bytes.length
        || view.getUint32(at, true) !== EAS_ZIP_CENTRAL) {
      throw damaged('its directory is damaged');
    }
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    let packed = view.getUint32(at + 20, true);
    let size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    let local = view.getUint32(at + 42, true);
    const next = at + 46 + nameLength + extraLength + commentLength;
    if (next > bytes.length) throw damaged('its directory runs past the end of the file');
    const called = bytes.subarray(at + 46, at + 46 + nameLength);

    // ZIP64 sizes, where the 32-bit ones are saturated: in this order, and
    // only those that are.
    if (packed === 0xffffffff || size === 0xffffffff || local === 0xffffffff) {
      for (let p = at + 46 + nameLength, stop = p + extraLength; p + 4 <= stop;) {
        const id = view.getUint16(p, true);
        const length = view.getUint16(p + 2, true);
        if (id === 0x0001) {
          let q = p + 4;
          const last = Math.min(p + 4 + length, stop);
          const take = () => {
            if (q + 8 > last) throw damaged(`the sizes of ${easZipNames([{ called, flags }])[0]} are damaged`);
            const v = Number(view.getBigUint64(q, true));
            q += 8;
            return v;
          };
          if (size === 0xffffffff) size = take();
          if (packed === 0xffffffff) packed = take();
          if (local === 0xffffffff) local = take();
          break;
        }
        p += 4 + length;
      }
    }
    at = next;
    found.push({ called, flags, method, packed, size, local });
  }
  const entries = new Map();
  for (const [i, name] of easZipNames(found).entries()) {
    const { flags, method, packed, size, local } = found[i];
    if (!name.endsWith('/')) entries.set(name, { name, flags, method, packed, size, local });
  }
  return entries;
}

/**
 * One entry's bytes, unpacked by the browser's own inflater.
 *
 * Unpacked into exactly the size the directory gives, and refused the moment
 * it would run past it: a small archive can claim little and unpack to
 * gigabytes, and nothing on the packed side says so.
 *
 * @param {Uint8Array} bytes - The archive
 * @param {Object} entry - From easZipEntries
 * @returns {Promise<Uint8Array>}
 */
async function easZipRead(bytes, entry) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { name, flags, method, packed, size, local } = entry;
  const damaged = () => new Error(`${name} in the archive is damaged`);
  if (flags & 0x01) {
    throw new Error(`${name} is encrypted. Save the file again without a password, and it opens here.`);
  }
  if (size > KVOT_FILE_SIZE_LIMITS.dataset) {
    throw new Error(`${name} unpacks to ${kvotFormatBytes(size)}, more than the `
                    + `${kvotFormatBytes(KVOT_FILE_SIZE_LIMITS.dataset)} this page reads.`);
  }
  if (!Number.isSafeInteger(local) || local < 0 || local + 30 > bytes.length
      || view.getUint32(local, true) !== EAS_ZIP_LOCAL) {
    throw damaged();
  }
  // The local header repeats the name and has an extra field of its own.
  const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
  if (start + packed > bytes.length) throw damaged();
  const raw = bytes.subarray(start, start + packed);
  // Stored: read in place. Nothing here writes to an entry.
  if (method === 0) {
    if (packed !== size) throw damaged();
    return raw;
  }
  if (method !== 8) throw new Error(`${name} is packed by a method this page does not read (${method}).`);

  let inflater;
  try {
    inflater = new DecompressionStream('deflate-raw');
  } catch (_) {
    throw new Error('this browser cannot unpack a ZIP archive. A current Chrome, Edge, Firefox or Safari can.');
  }
  const out = new Uint8Array(size);
  let filled = 0;
  const reader = new Blob([raw]).stream().pipeThrough(inflater).getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (filled + value.byteLength > size) throw damaged();
      out.set(value, filled);
      filled += value.byteLength;
    }
  } catch (e) {
    reader.cancel().catch(() => {});
    if (e && /damaged/.test(e.message)) throw e;
    throw damaged();
  }
  if (filled !== size) throw damaged();
  return out;
}

/* ── the XML ─────────────────────────────────────────────────────────── */

/** An entry, or its text, parsed as XML: its root element. */
function easXml(xml, name) {
  const text = typeof xml === 'string' ? xml : new TextDecoder('utf-8').decode(xml);
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error(`its ${name} is not readable XML.`);
  return doc.documentElement;
}

/** The child elements named `tag`. */
function easKids(el, tag) {
  const out = [];
  if (el) for (const c of el.children) if (c.localName === tag) out.push(c);
  return out;
}

/** The first child element named `tag`, or null. */
function easKid(el, tag) {
  if (el) for (const c of el.children) if (c.localName === tag) return c;
  return null;
}

/** The trimmed text of the first child named `tag`, or null. */
function easText(el, tag) {
  const k = easKid(el, tag);
  return k ? k.textContent.trim() : null;
}

/** A comma-separated list of names. */
const easNames = (text) => String(text ?? '').split(',').map(s => s.trim()).filter(Boolean);

/**
 * What an Ecolego 5 model says about its blocks' indices, or an Ecolego 4 one.
 *
 * Both write an output's index names into simulation.xml without naming
 * the lists they belong to, and the name of a list is what makes a group of
 * radionuclides chart as one. The model has them: each block names its lists,
 * and the index-list model holds every list. Ecolego 6 names the lists in
 * simulation.xml itself.
 *
 * @param {Element} model - model.xml's root
 * @returns {{lists: Map<string, string[]>, blocks: Map<string, {lists: string[], type: string}>}}
 */
function easModelIndices(model) {
  const lists = new Map();
  for (const l of easKids(easKid(model, 'index-list-model'), 'index-list')) {
    const name = (l.getAttribute('name') || '').trim();
    if (name) lists.set(name, easKids(l, 'index').map(i => (i.getAttribute('name') ?? i.textContent).trim()));
  }
  const blocks = new Map();
  for (const el of model.querySelectorAll('component, connection')) {
    const id = easText(el, 'id');
    if (id) blocks.set(id, { lists: easNames(el.getAttribute('index-lists')), type: el.getAttribute('type') || '' });
  }
  return { lists, blocks };
}

/**
 * The unit of time a model counts in, '' when it says none. A model may be
 * tens of megabytes: its settings are looked for in the text, and only they
 * are read as XML.
 *
 * @param {Uint8Array} bytes - model.xml
 * @returns {string}
 */
function easModelTimeUnit(bytes) {
  const text = new TextDecoder('utf-8').decode(bytes);
  const end = '</simulation-settings>';
  const from = text.lastIndexOf('<simulation-settings');
  const to = from < 0 ? -1 : text.indexOf(end, from);
  return to < 0 ? '' : easText(easXml(text.slice(from, to + end.length), 'model.xml'), 'time-unit') || '';
}

/**
 * The unit of time a run says it counts in: Ecolego 6 says it of the run,
 * Ecolego 5 and 4 only of its `time`. '' when the run says none, null when it
 * lists no times.
 */
function easRunTimeUnit({ ctx, info }) {
  const said = easText(info, 'time-unit');
  if (said) return said;
  const time = easKids(easKid(ctx, 'simulation-outputs'), 'output-info').find(o => o.getAttribute('id') === 'time');
  return time ? easText(easKid(time, 'output-units'), 'output-unit') || '' : null;
}

/* ── the runs ────────────────────────────────────────────────────────── */

/**
 * An assessment: the runs it keeps, ready to be converted one at a time.
 *
 * @param {string} fileName
 * @param {Uint8Array} bytes
 * @returns {Promise<{version: string, runs: Object[], model: Object|null}>}
 */
async function readEcolegoAssessment(fileName, bytes) {
  const entries = easZipEntries(bytes);
  const simEntry = entries.get('simulation.xml');
  const results = new Map();
  for (const [name, entry] of entries) {
    const m = /^simulation\/results\/([^/]+)\.dta$/i.exec(name);
    if (m) results.set(m[1].toUpperCase(), entry);
  }
  const noResults = () => new Error('it keeps no results. An Ecolego assessment (.eas) holds them when it '
                                    + 'is saved after a run; a project (.eco) never does.');
  if (!simEntry || !results.size) throw noResults();
  const sim = easXml(await easZipRead(bytes, simEntry), 'simulation.xml');
  if (sim.localName !== 'simulation-model') throw new Error('its simulation.xml is not one Ecolego wrote.');

  let version = '';
  const versionEntry = entries.get('.version');
  if (versionEntry) {
    const text = new TextDecoder('utf-8').decode(await easZipRead(bytes, versionEntry));
    version = (/^\s*version\s*=\s*([^\r\n]*)/m.exec(text) || [])[1]?.trim() || '';
  }

  // A header alone is a run whose numbers were not kept. Ecolego 4's file has none.
  const holdsNumbers = async (entry) => entry.size > EAS_DTA_HEADER || easIsJavaStream(await easZipRead(bytes, entry));

  const runs = [];
  for (const ctx of easKids(sim, 'simulation-context')) {
    const info = easKid(ctx, 'simulation-info');
    const guid = (ctx.getAttribute('guid') || '').trim().toUpperCase();
    const entry = results.get(guid || 'RESULTS');
    // A run listed whose numbers were not kept.
    if (!entry || !(await holdsNumbers(entry))) continue;
    const kind = (easText(info, 'simulation-info-type') || '').toUpperCase();
    const date = Number(easText(info, 'date'));
    runs.push({
      ctx,
      info,
      entry,
      // Ecolego 6 names every run by a GUID, Ecolego 5 and 4 kept one, unnamed.
      // Two of the file's conventions follow which it was: see easRunTree.
      six: !!guid,
      name: easText(info, 'simulation-name') || '',
      date: Number.isFinite(date) && date > 0 ? date : null,
      archived: ctx.getAttribute('archive') === 'true',
      probabilistic: !!kind && kind !== 'DETERMINISTIC',
      outputs: easKids(easKid(ctx, 'simulation-outputs'), 'output-info')
        .filter(o => o.getAttribute('id') && o.getAttribute('id') !== 'time' && easText(o, 'sub-system') !== 'true').length
    });
  }
  if (!runs.length) throw noResults();

  // What a run leaves to the model to say: Ecolego 5 and 4 name an output's
  // index lists only there, and Ecolego 6 an archived run's unit of time.
  runs.forEach((run) => { run.timeUnit = easRunTimeUnit(run); });
  const older = runs.some(run => !run.six);
  let model = null;
  const modelEntry = entries.get('model.xml');
  if (modelEntry && (older || runs.some(run => run.timeUnit === ''))) {
    try {
      const xml = await easZipRead(bytes, modelEntry);
      if (older) model = easModelIndices(easXml(xml, 'model.xml'));
      const unit = easModelTimeUnit(xml);
      runs.filter(run => run.timeUnit === '').forEach((run) => { run.timeUnit = unit; run.unitOfModel = !!unit; });
    } catch (e) {
      // The lists are then named by their members, or numbered (see easRunTree), and the times have no unit.
      kvotWarn(`[eas] ${fileName}: the model could not be read:`, e.message);
    }
  }

  runs.forEach((run) => { run.label = easRunLabel(run); });
  return { version, runs, model };
}

/** What a run is called: its name, or which run it is when it has none. */
function easRunLabel(run) {
  if (run.name) return run.name;
  if (!run.archived) return 'current run';
  return run.date ? `archived ${easStamp(run.date).slice(0, 16)}` : 'archived run';
}

/** A time as result files write `created_time`: 2017-02-14 11:22:37, local time. */
function easStamp(ms) {
  const d = new Date(ms);
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} `
    + `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

/* ── a run's numbers ─────────────────────────────────────────────────── */

/** The GUID text a block header's first sixteen bytes stand for. */
function easGuidAt(bytes, at) {
  // The low half comes first in the file, and a GUID's text reads from the high half.
  let s = '';
  for (const from of [at + 8, at]) {
    for (let i = from; i < from + 8; i++) s += bytes[i].toString(16).padStart(2, '0');
  }
  s = s.toUpperCase();
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

/**
 * @typedef {Object} EasResultFile - A run's numbers, whichever Ecolego wrote them
 * @property {number} simulations - One for a single run, one per realisation
 * @property {number} times - How many output times
 * @property {function(Element): (Float64Array|null)} timesOf - The output
 *   times, by what simulation.xml says of them (its output-info)
 * @property {function(Element): (function(boolean, number[]): (EasNumber|null)|null)} numbersOf -
 *   An output's numbers: null when the run did not keep it. Asked with whether
 *   it changes over time and how many members each of its index lists has,
 *   null when what was kept is of another size.
 */
/**
 * @callback EasNumber - One number of an output
 * @param {number} sim - The simulation
 * @param {number} ti - The time; 0 for what cannot change over the run
 * @param {number} cell - The cell of the output's index lists, as easRunTree counts them
 * @returns {number}
 */

/**
 * A result file: how many simulations and output times it holds, and where
 * each output's numbers are -- big-endian doubles, simulation by simulation,
 * then time by time, then through the output's own indices. Nothing is
 * decoded here.
 *
 *     0      int32   simulations (one for a single run, one per realisation)
 *     4      int32   output times
 *     1024   a block per output: the GUID's low and high halves, the size
 *            in bytes of the numbers, padding to 64 bytes, the numbers
 *
 * @param {Uint8Array} bytes
 * @returns {EasResultFile}
 */
function easResultFile(bytes) {
  if (easIsJavaStream(bytes)) return easJavaResultFile(bytes);
  if (bytes.length < EAS_DTA_HEADER) throw new Error('its result file is shorter than the header it starts with.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const simulations = view.getInt32(0, false);
  const times = view.getInt32(4, false);
  const blocks = new Map();
  for (let at = EAS_DTA_HEADER; at < bytes.length;) {
    if (at + EAS_DTA_BLOCK_HEADER > bytes.length) throw new Error('its result file ends inside a block header.');
    const size = Number(view.getBigInt64(at + 16, false));
    const start = at + EAS_DTA_BLOCK_HEADER;
    if (!(size >= 0) || start + size > bytes.length) throw new Error('a block of its result file runs past the end.');
    blocks.set(easGuidAt(bytes, at), { start, size });
    at = start + size;
  }
  const blockOf = (output) => blocks.get((output.getAttribute('guid') || '').trim().toUpperCase());
  return {
    simulations,
    times,
    // The first row: Ecolego 5 writes the times only into the first
    // realisation's, Ecolego 6 into every one.
    timesOf(output) {
      const block = blockOf(output);
      return block && block.size >= times * 8 ? easDoubles(view, block.start, times) : null;
    },
    numbersOf(output) {
      const block = blockOf(output);
      if (!block) return null;
      // Realisation by realisation, each its times -- or its one value -- and
      // at each time the cells: that of row (sim, ti) is number (sim * per + ti) * cells + cell.
      return (timed, sizes) => {
        const per = timed ? times : 1;
        const cells = sizes.reduce((n, size) => n * size, 1);
        if (block.size !== simulations * per * cells * 8) return null;
        return (sim, ti, cell) => view.getFloat64(block.start + ((sim * per + ti) * cells + cell) * 8, false);
      };
    }
  };
}

/** Doubles as a result file has them, big-endian, from a byte on. */
function easDoubles(view, at, count) {
  const out = new Float64Array(count);
  for (let i = 0; i < count; i++) out[i] = view.getFloat64(at + i * 8, false);
  return out;
}

/* ── Ecolego 4's numbers ─────────────────────────────────────────────── */

/** Whether bytes are a stream that Java wrote an object to. */
function easIsJavaStream(bytes) {
  return bytes.length > 4 && new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, false) === EAS_JAVA_STREAM;
}

/**
 * The object in a Java stream, as plain things: text is text, an array of
 * objects or of arrays is an array, and an object is the name of its class,
 * its fields by name, and what its class wrote after them, which for a map is
 * its keys and values in turn. Numbers are not decoded: they are the letter
 * of their type, where the first of them is and how many there are.
 *
 * Every number used comes out of the file, and a file may lie: nothing is
 * read past the end, and no more, nor deeper, than a run can be.
 *
 * @param {Uint8Array} bytes
 * @returns {{class: string, fields: Map<string, *>, written: Array}}
 */
function easJavaObject(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8');
  const damaged = () => new Error('its result file is damaged.');
  const things = [];      // all that can be referred to, in the order they come
  let at = 4;
  let depth = 0;

  // The next bytes: where they start
  const take = (count) => {
    const from = at;
    if (!(count >= 0) || from + count > bytes.length) throw damaged();
    at += count;
    return from;
  };
  const byte = () => bytes[take(1)];
  const short = () => view.getUint16(take(2), false);
  const int = () => view.getInt32(take(4), false);
  const text = () => {
    const length = short();
    const from = take(length);
    return decoder.decode(bytes.subarray(from, from + length));
  };
  const keep = (made) => {
    if (things.push(made) > EAS_JAVA_MOST) throw new Error('its result file holds more than this page reads.');
    return made;
  };
  const referred = () => {
    const made = things[int() - EAS_JAVA_FIRST];
    if (made === undefined) throw damaged();
    return made;
  };

  // One thing inside another, and no deeper than a run can be
  const within = (read) => {
    if (++depth > EAS_JAVA_DEPTH) throw damaged();
    const made = read();
    depth--;
    return made;
  };

  // A class: its name, the fields it has, and the class it extends
  const classRead = () => within(() => {
    const tag = byte();
    if (tag === EAS_JAVA.NULL) return null;
    if (tag === EAS_JAVA.REFERENCE) {
      const made = referred();
      if (!made || !Array.isArray(made.has)) throw damaged();
      return made;
    }
    if (tag !== EAS_JAVA.CLASSDESC) throw damaged();
    const made = { name: text(), flags: 0, has: [], extends: null };
    take(8);              // which version of the class it is
    keep(made);
    made.flags = byte();
    for (let n = short(); n > 0; n--) {
      const type = String.fromCharCode(byte());
      made.has.push({ type, name: text() });
      if (type === 'L' || type === '[') thing();     // the name of the field's own class
      else if (!EAS_JAVA_BYTES[type]) throw damaged();
    }
    written();            // what it may say of itself: nothing that is wanted here
    made.extends = classRead();
    return made;
  });

  // What a class wrote of its own accord, up to the mark of its end
  const written = () => {
    const all = [];
    for (;;) {
      const tag = byte();
      if (tag === EAS_JAVA.ENDBLOCKDATA) return all;
      if (tag === EAS_JAVA.BLOCKDATA) take(byte());
      else if (tag === EAS_JAVA.BLOCKDATALONG) take(int());
      else {
        at--;
        all.push(thing());
      }
    }
  };

  const objectRead = () => {
    const of = classRead();
    if (!of) throw damaged();
    const made = keep({ class: of.name, fields: new Map(), written: [] });
    // Its ancestors' part comes first
    const line = [];
    for (let c = of; c; c = c.extends) if (line.unshift(c) > EAS_JAVA_DEPTH) throw damaged();
    for (const { flags, has } of line) {
      if (!(flags & 0x02)) throw damaged();          // a class that writes itself in its own way
      for (const { type, name } of has) {
        const size = EAS_JAVA_BYTES[type];
        made.fields.set(name, size ? { type, at: take(size), count: 1 } : thing());
      }
      if (flags & 0x01) made.written = made.written.concat(written());
    }
    return made;
  };

  const arrayRead = () => {
    const of = classRead();
    if (!of) throw damaged();
    const type = of.name.charAt(1);                  // [D holds doubles, [[D arrays of them
    const size = EAS_JAVA_BYTES[type];
    if (size) {
      const count = int();
      return keep({ type, at: take(count * size), count });
    }
    const made = keep([]);
    const count = int();
    if (!(count >= 0)) throw damaged();
    for (let i = 0; i < count; i++) made.push(thing());
    return made;
  };

  const thing = () => within(() => {
    const tag = byte();
    if (tag === EAS_JAVA.NULL) return null;
    if (tag === EAS_JAVA.REFERENCE) return referred();
    if (tag === EAS_JAVA.STRING) return keep(text());
    if (tag === EAS_JAVA.ARRAY) return arrayRead();
    if (tag === EAS_JAVA.OBJECT) return objectRead();
    throw damaged();
  });

  const made = thing();
  if (!made || !(made.fields instanceof Map)) throw damaged();
  return made;
}

/**
 * Ecolego 4's result file: the object it kept a run in, as Java wrote it.
 *
 *     SimpleRepository
 *         int numberOfSimulations
 *         Map resultData           from an output's id to an array of what
 *                                  each simulation gave:
 *             Double                   one number
 *             double[time]             one that changes over time
 *             double[index]            a list's, each one number
 *             double[index][time]      a list's, over time; and so on, an
 *                                      array for each list, the first outermost
 *
 * So a cell of several lists is counted with the last list running fastest.
 *
 * @param {Uint8Array} bytes
 * @returns {EasResultFile}
 */
function easJavaResultFile(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { fields } = easJavaObject(bytes);
  const many = fields.get('numberOfSimulations');
  const map = fields.get('resultData');
  if (many?.type !== 'I' || !Array.isArray(map?.written)) {
    throw new Error('its result file is a Java object, but not one that Ecolego 4 wrote.');
  }
  const simulations = view.getInt32(many.at, false);
  const kept = new Map();
  for (let i = 0; i + 1 < map.written.length; i += 2) {
    const [id, runs] = map.written.slice(i, i + 2);
    if (typeof id === 'string' && Array.isArray(runs) && runs.length === simulations) kept.set(id, runs);
  }
  const runsOf = (output) => kept.get((output.getAttribute('id') || '').trim()) || null;

  // Where the doubles of a thing start, if it is that many of them: an array, or a Double, which is one
  const startOf = (held, count) => {
    const doubles = held?.class === 'java.lang.Double' ? held.fields.get('value') : held;
    return doubles?.type === 'D' && doubles.count === count ? doubles.at : -1;
  };
  // Where each array of doubles starts, through the lists around them; null when they are of another size
  let looked = 0;
  const startsOf = (held, sizes, count) => {
    if (++looked > EAS_JAVA_MOST) throw new Error('its result file holds more than this page reads.');
    if (!sizes.length) {
      const start = startOf(held, count);
      return start < 0 ? null : [start];
    }
    if (!Array.isArray(held) || held.length !== sizes[0]) return null;
    const all = [];
    for (const inner of held) {
      const starts = startsOf(inner, sizes.slice(1), count);
      if (!starts) return null;
      for (const start of starts) all.push(start);
    }
    return all;
  };

  const time = kept.get('time')?.[0];
  const times = time?.type === 'D' ? time.count : 0;
  return {
    simulations,
    times,
    timesOf: (output) => {
      const start = startOf(runsOf(output)?.[0], times);
      return start < 0 ? null : easDoubles(view, start, times);
    },
    numbersOf(output) {
      const runs = runsOf(output);
      if (!runs) return null;
      return (timed, sizes) => {
        // The arrays innermost are of times, or of the last list's members where there are none
        const count = timed ? times : sizes[sizes.length - 1] ?? 1;
        const around = timed ? sizes : sizes.slice(0, -1);
        const starts = [];
        for (const held of runs) {
          const found = startsOf(held, around, count);
          if (!found) return null;
          starts.push(found);
        }
        return timed ? (sim, ti, cell) => view.getFloat64(starts[sim][cell] + ti * 8, false)
          : (sim, ti, cell) => view.getFloat64(starts[sim][Math.floor(cell / count)] + (cell % count) * 8, false);
      };
    }
  };
}

/** What a name has to be before it can be an HDF5 link: `/` is HDF5's own. */
function easLinkName(s) {
  const out = String(s ?? '').replace(/\//g, '⁄').trim();
  return out === '' || out === '.' || out === '..' ? '_' : out;
}

function easGroup(attrs = {}) {
  return { kind: 'group', attrs, children: new Map() };
}

/**
 * The group called `name` in `parent`, made if there is none. A dataset
 * already there keeps its name, and the group goes beside it, numbered: a
 * result that is in the file under an awkward name is better than one that
 * is not in it at all.
 */
function easChildGroup(parent, name) {
  for (let n = 1; ; n++) {
    const key = n === 1 ? name : `${name} (${n})`;
    const found = parent.children.get(key);
    if (!found) {
      const made = easGroup();
      parent.children.set(key, made);
      return made;
    }
    if (found.kind === 'group') return found;
  }
}

/** Puts a dataset at `path`, numbered when the name is taken. */
function easPlace(root, path, node) {
  let at = root;
  for (const part of path.slice(0, -1)) at = easChildGroup(at, part);
  const last = path[path.length - 1];
  let key = last;
  for (let n = 2; at.children.has(key); n++) key = `${last} (${n})`;
  at.children.set(key, node);
  return at;
}

/**
 * The unit of each cell of an output. Ecolego 6 gives one for the output;
 * Ecolego 5 one per cell, keyed by the cell's position in each list.
 *
 * @returns {(position: number[]) => string}
 */
function easUnitsOf(o) {
  let common = null;
  const keyed = new Map();
  for (const u of easKids(easKid(o, 'output-units'), 'output-unit')) {
    const text = u.textContent.trim();
    const position = [];
    for (let k = 1; u.hasAttribute(`index-${k}`); k++) position.push(Number(u.getAttribute(`index-${k}`)));
    const listed = (u.getAttribute('indices') || '').trim();
    if (listed) position.push(...listed.split(',').map(Number));
    if (position.length) keyed.set(position.join(','), text);
    else if (common === null) common = text;
  }
  const fallback = common ?? (keyed.size ? keyed.values().next().value : '');
  return (position) => keyed.get(position.join(',')) ?? fallback;
}

/**
 * One run as the tree of an HDF5 result file (see the top of this section),
 * with the numbers left in the result file until each series is written.
 *
 * @param {Object} assessment - From readEcolegoAssessment
 * @param {Object} run - One of its runs
 * @param {Uint8Array} dta - The run's result file
 * @param {string} fileName - The assessment's name
 * @returns {{tree: Object, series: number, notRead: number}}
 */
function easRunTree(assessment, run, dta, fileName) {
  const file = easResultFile(dta);
  const S = file.simulations;
  const nt = file.times;
  if (!(S >= 1) || !(nt >= 0)) throw new Error('its result file holds no simulation.');
  if (!run.probabilistic && S !== 1) throw new Error(`it holds ${S} simulations where a single run holds one.`);
  // A run of one realisation is drawn as a single run: there is no spread to show.
  const sampled = S > 1;
  const { ctx, info } = run;

  // The lists the outputs are indexed by: Ecolego 6 names them once for the
  // run, Ecolego 5 and 4 write each output's own, unnamed, and the model names them.
  const runLists = new Map();
  for (const l of easKids(easKid(ctx, 'index-lists'), 'index-list')) {
    const name = (l.getAttribute('name') || '').trim();
    if (name) runLists.set(name, easKids(l, 'index').map(i => i.textContent.trim()));
  }
  const model = assessment.model;
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const unnamed = [];          // lists named here for want of a name: [members, name]
  const nameOf = (members, given) => {
    if (given) return given;
    // Named by the model's list with exactly these members, when one has them.
    const matches = model ? [...model.lists].filter(([, m]) => same(m, members)).map(([n]) => n) : [];
    if (matches.length === 1) return matches[0];
    const seen = unnamed.find(([m]) => same(m, members));
    if (seen) return seen[1];
    const made = `Index list ${unnamed.length + 1}`;
    unnamed.push([members, made]);
    return made;
  };
  const used = new Map();      // list name -> members, for /IndexLists

  const outputs = easKids(easKid(ctx, 'simulation-outputs'), 'output-info');
  const timeInfo = outputs.find(o => o.getAttribute('id') === 'time');
  // None where nothing in the run depends on time
  const t = nt && timeInfo ? file.timesOf(timeInfo) : null;
  if (nt && !t) throw new Error('its result file has no output times.');
  const timeUnit = run.timeUnit || '';

  const created = run.date ? easStamp(run.date) : null;
  const root = easGroup();
  if (t) {
    root.children.set('time', {
      kind: 'dataset', shape: [nt], make: () => t,
      attrs: { unit: timeUnit, name: 'time', probabilistic: 'FALSE', created_time: created }
    });
  }
  const lists = easGroup();
  root.children.set('IndexLists', lists);

  let series = 0;
  let notRead = 0;
  let written = 0;
  for (const o of outputs) {
    const id = (o.getAttribute('id') || '').trim();
    if (!id || id === 'time' || easText(o, 'sub-system') === 'true') continue;
    const numbers = file.numbersOf(o);
    // Listed but not kept: an output the run was not asked to save.
    if (!numbers) continue;

    // Which index names each dimension holds, in the output's own order.
    const named = easNames(o.getAttribute('index-lists'));
    let dims;
    if (named.length) {
      dims = named.map(n => (runLists.has(n) ? { name: n, members: runLists.get(n) } : null));
    } else {
      const inline = easKids(easKid(o, 'index-lists'), 'index-list')
        .map(l => easKids(l, 'index').map(i => i.textContent.trim()));
      const given = model?.blocks.get(id)?.lists ?? [];
      dims = inline.map((members, k) => ({
        name: nameOf(members, given.length === inline.length ? given[k] : null),
        members
      }));
    }
    if (dims.some(d => !d || !d.members.length)) { notRead++; continue; }
    const cells = dims.reduce((n, d) => n * d.members.length, 1);
    const timeDependent = easText(o, 'time-dependent') === 'true';
    if (timeDependent && !nt) continue;      // a series, of a run without a time to keep it at
    const per = timeDependent ? nt : 1;
    const number = numbers(timeDependent, dims.map(d => d.members.length));
    if (!number) { notRead++; continue; }
    for (const d of dims) used.set(d.name, d.members);

    const unitOf = easUnitsOf(o);
    const kind = easText(o, 'block-type') ?? model?.blocks.get(id)?.type ?? '';
    // The leaf is the dimension a result is read along: a list this page
    // charts as one, when the output has one, or else the last.
    let leaf = dims.length - 1;
    const charted = RB_CHART_INDEX_LISTS.find(n => dims.some(d => d.name === n));
    if (charted) leaf = dims.findIndex(d => d.name === charted);
    // Which index runs fastest depends on which Ecolego wrote the file: the
    // first in Ecolego 6's, the last in Ecolego 5's and 4's. Read the other way
    // round, two assessments of one model, one saved by each, put 203 of 255
    // inventory cells under the wrong source.
    const lastFastest = !run.six;
    const blockPath = id.split('.').map(easLinkName);
    const shape = sampled ? (timeDependent ? [nt, S] : [S]) : [per];
    const common = {
      time_dependent: timeDependent ? 'TRUE' : 'FALSE',
      probabilistic: sampled ? 'TRUE' : 'FALSE',
      n_iter: sampled ? S : null,
      block: id,
      kind,
      created_time: created
    };
    // The groups that hold this output's members -- one, or one per index
    // of the other lists -- and the units of what each holds.
    const holders = new Map();

    for (let c = 0; c < cells; c++) {
      const position = new Array(dims.length);
      let rest = c;
      for (let k = 0; k < dims.length; k++) {
        const j = lastFastest ? dims.length - 1 - k : k;
        position[j] = rest % dims[j].members.length;
        rest = Math.floor(rest / dims[j].members.length);
      }
      const names = position.map((p, k) => dims[k].members[p]);
      const label = names.length ? `${id} [${names.join(', ')}]` : id;
      const unit = unitOf(position);
      const path = names.length
        ? [...blockPath, ...names.filter((_, k) => k !== leaf).map(easLinkName), easLinkName(names[leaf])]
        : blockPath;
      // A probabilistic series is written as this page reads one, time by
      // time with a column per realisation.
      const make = () => {
        const out = new Float64Array(S * per);
        for (let sim = 0; sim < S; sim++) {
          for (let ti = 0; ti < per; ti++) out[ti * S + sim] = number(sim, ti, c);
        }
        return out;
      };
      const holder = easPlace(root, path, {
        kind: 'dataset', shape, make,
        attrs: { unit, ...common, name: label, index: [label] }
      });
      if (names.length) {
        if (!holders.has(holder)) holders.set(holder, new Set());
        holders.get(holder).add(unit);
      }
      series++;
    }
    written++;
    // Said once, on each group that holds members: what makes this page draw
    // them together, when they are of a list it charts as one.
    for (const [holder, units] of holders) {
      holder.attrs = {
        IndexLists: [dims[leaf].name],
        unit: units.size === 1 ? [...units][0] : '',
        ...common
      };
    }
  }

  for (const [name, members] of used) {
    easPlace(lists, [easLinkName(name)], {
      kind: 'dataset', shape: [members.length], make: () => members, attrs: { name, members: members.length }
    });
  }

  if (!t && !series) throw new Error('its result file holds neither output times nor values.');

  // Ecolego 5 and 4 do not say when a run starts and ends, and Ecolego 6 may say 0 of both: the output times do
  const said = ['start-time', 'end-time'].map(tag => Number(easText(info, tag) ?? NaN));
  const [start, end] = !t ? [NaN, NaN] : said[0] < said[1] ? said : [t[0], t[nt - 1]];
  const inputs = easKids(easKid(info, 'simulation-inputs'), 'simulation-input').map(i => i.textContent.trim());
  root.attrs = {
    source: assessment.version ? `Ecolego ${assessment.version}` : 'Ecolego',
    assessment: fileName,
    run: run.label,
    archived: run.archived ? 'TRUE' : 'FALSE',
    created_time: created,
    'simulation type': run.probabilistic ? 'PROBABILISTIC' : 'DETERMINISTIC',
    n_iter: sampled ? S : null,
    time_unit: t ? timeUnit : null,
    start_time: Number.isFinite(start) ? start : null,
    end_time: Number.isFinite(end) ? end : null,
    solver: easText(info, 'java-solver'),
    'abs-error-tolerance': Number(easText(info, 'abs-error-tolerance') ?? NaN),
    'rel-error-tolerance': Number(easText(info, 'rel-error-tolerance') ?? NaN),
    'simulation inputs': inputs.length ? inputs : null,
    outputs: written,
    series,
    'not read': notRead || null,
    Information: easInformation(fileName, assessment, run, { S, sampled, timed: !!t, start, end, timeUnit, written, series, notRead })
  };
  return { tree: root, series, notRead };
}

/**
 * The root's Information, which the page shows when the pointer is over the
 * file's tab: which run this is, as markup with every name escaped.
 */
function easInformation(fileName, assessment, run, s) {
  const e = escapeHtml;
  const which = run.name ? `the run “${e(run.name)}”` : `the ${run.archived ? 'archived run' : 'current run'}`;
  const saved = run.date ? `, saved ${e(easStamp(run.date).slice(0, 16))}` : '';
  const kind = s.sampled ? `Probabilistic, ${s.S.toLocaleString('en-US')} realisations` : 'Deterministic';
  const span = !s.timed ? ', without output times: nothing it kept changes over time'
    : Number.isFinite(s.start) && Number.isFinite(s.end)
      ? `, ${e(String(s.start))} to ${e(String(s.end))} ${e(s.timeUnit)}`
        // (a model's unit can be changed after a run)
        + (run.unitOfModel ? ' (the model’s unit of time: the run names none)' : '') : '';
  const notRead = s.notRead ? `; ${s.notRead} could not be read` : '';
  return `<p>${e(fileName)}: ${which}${saved}, from ${e(assessment.version ? `Ecolego ${assessment.version}` : 'Ecolego')}.</p>`
    + `<p>${kind}${span}. ${s.written.toLocaleString('en-US')} outputs, `
    + `${s.series.toLocaleString('en-US')} ${s.timed ? 'series' : 'values'}${notRead}.</p>`;
}

/* ── writing it ──────────────────────────────────────────────────────── */

/** Attributes onto an h5wasm object: strings, lists of strings, numbers, and lists of numbers of a type of their own. */
function easSetAttributes(obj, attrs) {
  for (const [name, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null) continue;
    if (ArrayBuffer.isView(value)) {
      // (HDF5 keeps an attribute's numbers with its dataset, 64 KB at most of them)
      if (value.byteLength > EAS_ATTRIBUTE_BYTES) obj.create_attribute(name, `${value.length.toLocaleString('en-US')} numbers: ${value.slice(0, 5).join(', ')}, …`);
      else if (value.length) obj.create_attribute(name, value, value.length === 1 ? [] : [value.length]);
    } else if (typeof value === 'number') {
      if (!Number.isFinite(value)) continue;
      obj.create_attribute(name, value, [],
        Number.isInteger(value) && EAS_INTEGER_ATTRIBUTES.has(name) ? '<i' : '<d');
    } else if (Array.isArray(value)) {
      if (value.length) obj.create_attribute(name, value.map(String));
    } else {
      obj.create_attribute(name, String(value));
    }
  }
}

/**
 * A tree written as an HDF5 file in h5wasm's memory, and its bytes.
 *
 * Writing holds the page about a tenth of a millisecond per series, so it
 * stops to let the page draw now and then and says how far it has come.
 *
 * A dataset is written as doubles of its shape, or as a list of strings,
 * unless it names its own HDF5 type, as a MAT-file's arrays do (rb-mat.js).
 * One that is a scale of others (`scale`, its name as one), and one that has
 * them (`along`, for each dimension its name and the path of its scale), are
 * written so as HDF5 has it, once all are there.
 *
 * @param {Object} tree - From easRunTree or matTree
 * @param {function(number): void} [onProgress] - Series written so far
 * @returns {Promise<ArrayBuffer>}
 */
async function easWriteHdf5(tree, onProgress) {
  await waitForH5Wasm();
  const { FS, File } = window.h5wasm;
  const path = `/eas_${Date.now()}_${Math.random().toString(36).slice(2, 11)}.h5`;
  let written = 0;
  let paused = performance.now();
  const scaled = [];
  try {
    const f = new File(path, 'w');
    try {
      easSetAttributes(f, tree.attrs);
      const walk = async (into, node) => {
        for (const [name, child] of node.children) {
          if (child.kind === 'group') {
            const g = into.create_group(name);
            easSetAttributes(g, child.attrs);
            await walk(g, child);
            continue;
          }
          const data = child.make();
          const ds = child.dtype
            ? into.create_dataset({ name, data, shape: child.shape, dtype: child.dtype })
            : Array.isArray(data)
              ? into.create_dataset({ name, data })
              : into.create_dataset({ name, data, shape: child.shape, dtype: '<d' });
          easSetAttributes(ds, child.attrs);
          if (child.scale) ds.make_scale(child.scale);
          if (child.along && child.along.length) scaled.push([ds, child.along]);
          // Written once: what it was made from need not outlive the writing.
          child.make = null;
          written++;
          if (performance.now() - paused > 150) {
            if (onProgress) onProgress(written);
            await yieldForFrame();
            paused = performance.now();
          }
        }
      };
      await walk(f, tree);
      for (const [ds, along] of scaled) {
        along.forEach(({ name, scale }, i) => {
          if (name) ds.set_dimension_label(i, name);
          if (scale) ds.attach_scale(i, scale);
        });
      }
    } finally {
      f.close();
    }
    const bytes = FS.readFile(path);
    return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
      ? bytes.buffer : bytes.slice().buffer;
  } finally {
    try { FS.unlink(path); } catch (e) { ignoreFailure('easWriteHdf5', e); }
  }
}

/* ── opening one ─────────────────────────────────────────────────────── */

/**
 * Open an Ecolego assessment: each run it keeps that the reader picks, as a
 * file of its own. One run opens straight away; for several the reader is
 * asked which, all of them ticked. Does not refresh the tree.
 *
 * A run that cannot be read is reported and the others still open.
 *
 * An assessment read again -- in VS Code, one rewritten on disk -- opens the
 * runs that were open (`reopen`, see openRunsOf) without asking, as a file
 * rewritten on disk is read again without asking; only when none of them is
 * in it any more is the reader asked.
 *
 * @param {string} fileName - The assessment's display name
 * @param {ArrayBuffer} buffer - Its bytes
 * @param {string} [context] - Label for failure reporting
 * @param {{reopen?: string[]}} [options] - The labels of the runs to open
 *   again, if it was open before
 * @returns {Promise<string[]>} The names the runs were registered under
 */
async function ingestEcolegoAssessment(fileName, buffer, context = 'ingestEcolegoAssessment', { reopen = null } = {}) {
  if (!buffer || typeof buffer.byteLength !== 'number' || buffer.byteLength === 0) {
    throw new Error(`${fileName} is empty.`);
  }
  if (buffer.byteLength > KVOT_FILE_SIZE_LIMITS.dataset) {
    throw new Error(kvotFileTooLarge({ name: fileName, size: buffer.byteLength },
                                     KVOT_FILE_SIZE_LIMITS.dataset).reason);
  }
  setFileLoadProgress(null, `${fileName} — reading the runs it keeps…`);
  const bytes = new Uint8Array(buffer);
  const assessment = await readEcolegoAssessment(fileName, bytes);
  const { runs } = assessment;

  let picked = runs.map((_, i) => i);
  const again = Array.isArray(reopen) ? runs.map((run, i) => (reopen.includes(run.label) ? i : -1)).filter(i => i >= 0) : [];
  if (again.length) {
    picked = again;
  } else if (runs.length > 1) {
    setFileLoadProgress(null, `${fileName} — which runs to open?`);
    picked = await rbAskChoices({
      title: `Runs in ${fileName}`,
      message: `This assessment keeps ${runs.length} runs. Each one you pick opens as a file of its own.`,
      okLabel: 'Open',
      allLabel: 'All runs',
      choices: runs.map(run => ({
        label: run.label,
        detail: [run.probabilistic ? 'probabilistic' : 'deterministic',
                 run.archived ? 'archived' : 'current',
                 run.date && run.name ? easStamp(run.date).slice(0, 16) : null,
                 `${run.outputs.toLocaleString('en-US')} outputs`].filter(Boolean).join(' · '),
        checked: true
      }))
    });
    if (!picked || !picked.length) return [];
  }

  // A tab for each run: the assessment's name alone when it keeps one run,
  // with the run's label after it when it keeps several, whichever are opened.
  const base = fileName.replace(/\.eas$/i, '');
  const taken = new Set();
  const names = runs.map((run) => {
    let name = runs.length === 1 ? fileName : `${fileName} · ${run.label}`;
    for (let n = 2; taken.has(name); n++) name = `${fileName} · ${run.label} (${n})`;
    taken.add(name);
    return name;
  });
  const saveName = (i) => `${base}${runs.length === 1 ? '' : ` - ${names[i].slice(fileName.length + 3)}`}.h5`
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');

  const opened = [];
  for (const [k, i] of picked.entries()) {
    const run = runs[i];
    const step = picked.length > 1 ? `${fileName} — run ${k + 1} of ${picked.length}, ${run.label}` : fileName;
    try {
      setFileLoadProgress(null, `${step}: unpacking…`);
      const dta = await easZipRead(bytes, run.entry);
      const { tree, series } = easRunTree(assessment, run, dta, fileName);
      setFileLoadProgress(null, `${step}: writing ${series.toLocaleString('en-US')} series…`);
      await yieldForPaint();
      const h5 = await easWriteHdf5(tree, (done) => setFileLoadProgress(series ? done / series : null,
        `${step}: ${done.toLocaleString('en-US')} of ${series.toLocaleString('en-US')} series written…`));
      const name = await ingestHdf5Buffer(names[i], h5, context);
      easOpenedRuns.set(name, { file: loadedFiles[name], assessment: fileName, run: run.label, saveAs: saveName(i), is: `a run of ${fileName} that this page opened` });
      opened.push(name);
    } catch (err) {
      if (picked.length === 1) throw err;
      reportFailure(context, err, { told: notOpened(`The run “${run.label}” of ${fileName}`, err) });
    }
  }
  return opened;
}

/**
 * The runs of an assessment that are open now, by their labels, or the files
 * of an archive, by their names in it: what one read again opens without
 * asking (ingestEcolegoAssessment, ingestZipFile).
 *
 * @param {string} fileName - The assessment's or the archive's display name
 * @returns {string[]}
 */
function openRunsOf(fileName) {
  const out = [];
  for (const [fileKey, opened] of easOpenedRuns) {
    if (opened.assessment === fileName && openedOnlyHere(fileKey) && !out.includes(opened.run)) out.push(opened.run);
  }
  return out;
}

/* ── the run as a file elsewhere ─────────────────────────────────────── */

/**
 * The name a file is known by outside this page. One that exists only here --
 * a run opened from an assessment, a table written out as HDF5 -- is saved as
 * HDF5 under this name (saveOpenedRun); a Python script that reads it names
 * that file.
 *
 * @param {string} fileKey - The name a file was registered under
 * @returns {string}
 */
function pythonFileName(fileKey) {
  const opened = openedOnlyHere(fileKey);
  return opened ? opened.saveAs : fileKey;
}

/**
 * Those of a script's files that exist only here: for each name a script
 * reads, what it is.
 *
 * @param {string[]} names - Names as pythonFileName gives them
 * @returns {Array<{name: string, fileKey: string, is: string}>}
 */
function openedRunsNamed(names) {
  const out = [];
  for (const [fileKey, opened] of easOpenedRuns) {
    if (openedOnlyHere(fileKey) && names.includes(opened.saveAs)) out.push({ name: opened.saveAs, fileKey, is: opened.is });
  }
  return out;
}

/**
 * Save a file that exists only here as the HDF5 file it was opened as.
 *
 * @param {string} fileKey - The name it was registered under
 */
function saveOpenedRun(fileKey) {
  const opened = openedOnlyHere(fileKey);
  const buffer = loadedFileBuffers[fileKey];
  if (!opened || !(buffer instanceof ArrayBuffer)) {
    notifyUser(`${fileKey} is no longer open.`);
    return;
  }
  saveFileAs(new Blob([buffer], { type: 'application/x-hdf5' }), opened.saveAs);
}

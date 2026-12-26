/* ==========================================================================
   PACKED FILES (.gz, .zip)

   A file packed with gzip opens as the file that is in it, under the name it
   has on the disk. Of a zip archive the files that this page opens do: the
   one there is, or those the reader chooses, each as a file of its own, as
   the runs of an Ecolego assessment are (rb-eas.js) -- which is a zip archive
   too, as is what numpy.savez writes (rb-numpy.js).
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** How many files of an archive are listed to choose among. */
const PACKED_LIST_MAX = 200;
/** An archive or a packed file inside another is opened, but no deeper than this. */
const PACKED_DEEPEST = 3;

/**
 * What gzip packed, unpacked: no more of it than this page reads of a file.
 *
 * @param {string} fileName
 * @param {ArrayBuffer} buffer
 * @returns {Promise<ArrayBuffer>}
 */
async function gunzip(fileName, buffer) {
  let inflater;
  try {
    inflater = new DecompressionStream('gzip');
  } catch (_) {
    throw new Error(`${fileName}: this browser cannot unpack it. A current Chrome, Edge, Firefox or Safari can.`);
  }
  const most = KVOT_FILE_SIZE_LIMITS.dataset;
  const parts = [];
  let size = 0;
  const reader = new Blob([buffer]).stream().pipeThrough(inflater).getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > most) throw new Error(`${fileName} unpacks to more than the ${kvotFormatBytes(most)} this page reads.`);
      parts.push(value);
    }
  } catch (err) {
    reader.cancel().catch(() => {});
    if (err && /unpacks to more/.test(err.message)) throw err;
    throw new Error(size ? `${fileName} could not be unpacked past its first ${kvotFormatBytes(size)}: it is cut short or damaged, or it was packed in several pieces.`
      : `${fileName} could not be unpacked: it is damaged, or cut short.`);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.byteLength; }
  return out.buffer;
}

/**
 * Open what a file packed with gzip holds.
 *
 * @param {string} fileName - Display name
 * @param {ArrayBuffer} buffer
 * @param {string} context - Label for failure reporting
 * @param {Object} options - Of ingestFileBuffer
 * @returns {Promise<string[]>} The names registered
 */
async function ingestGzipFile(fileName, buffer, context, options) {
  setFileLoadProgress(null, `${fileName} — unpacking it…`);
  await yieldForPaint();
  const inner = await gunzip(fileName, buffer);
  const called = (options.called || fileName).replace(/\.(?:gz|gzip)$/i, '').replace(/\.tgz$/i, '.tar');
  return ingestFileBuffer(fileName, inner, context, { ...options, called, depth: packedDeeper(fileName, options) });
}

/** How deep in packed files the next one is. */
function packedDeeper(fileName, { depth = 0 }) {
  if (depth >= PACKED_DEEPEST) throw new Error(`${fileName} is packed more than ${PACKED_DEEPEST} times over.`);
  return depth + 1;
}

/**
 * Open a zip archive: an assessment of Ecolego's, NumPy's arrays, or the files
 * in it that its reader chooses.
 *
 * @param {string} fileName - Display name
 * @param {ArrayBuffer} buffer
 * @param {string} context - Label for failure reporting
 * @param {Object} options - Of ingestFileBuffer; `reopen`: the files of it that are open, read again without asking
 * @returns {Promise<string[]>} The names registered; none where the reader chose none
 */
async function ingestZipFile(fileName, buffer, context, options) {
  const bytes = new Uint8Array(buffer);
  let entries;
  try {
    entries = easZipEntries(bytes);
  } catch (err) {
    throw new Error(`${fileName}: ${err.message}.`);
  }
  if (entries.has('simulation.xml') || entries.has('model.xml')) return ingestEcolegoAssessment(fileName, buffer, context, options);
  const names = [...entries.keys()];
  if (names.length && names.every(name => /\.npy$/i.test(name))) return ingestNumpyArchive(fileName, bytes, entries, context);
  const office = officeKind(names);
  if (office) throw new Error(`${fileName}: ${whyNotOpened(buffer, office)}`);

  // What a computer puts in of its own is no file of the reader's
  const own = names.filter(name => !/(?:^|\/)(?:__MACOSX\/|\.|Thumbs\.db$|desktop\.ini$)/i.test(name) && entries.get(name).size > 0);
  // (a text beside other files may be a letter about them)
  const known = [];
  let looked = 0;
  for (const name of own.filter(name => RB_FILE_ENDING.test(name))) {
    if (TEXT_ENDING.test(name) && own.length > 1 && looked < PACKED_LIST_MAX) {
      looked++;
      const text = await easZipRead(bytes, entries.get(name)).catch(() => null);
      if (!text || !await textHoldsTable(text.slice(0, TABLE_HEAD).buffer)) continue;
    }
    known.push(name);
  }
  const files = (known.length ? known : own.length === 1 ? own : []).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!files.length) {
    throw new Error(`${fileName}: ${own.length ? `Of the ${docCount(own.length, 'file')} in it, none is of a kind that this page opens. ${OPENS_WHAT}` : 'There is no file in it.'}`);
  }
  const depth = packedDeeper(fileName, options);
  const again = Array.isArray(options.reopen) ? files.filter(name => options.reopen.includes(name)) : [];
  let chosen = files;
  if (again.length) {
    chosen = again;
  } else if (files.length > 1) {
    const listed = files.slice(0, PACKED_LIST_MAX);
    setFileLoadProgress(null, `${fileName} — which files to open?`);
    const picked = await rbAskChoices({
      title: `Files in ${fileName}`,
      message: `${files.length > listed.length ? `The first ${listed.length} of ${files.length.toLocaleString('en-US')} that this page opens.` : `${files.length} that this page opens.`} Each one you pick opens as a file of its own.`,
      okLabel: 'Open', allLabel: 'All of them',
      choices: listed.map(name => ({ label: name, detail: kvotFormatBytes(entries.get(name).size), checked: listed.length <= 8 }))
    });
    if (!picked || !picked.length) return [];
    chosen = picked.map(i => listed[i]);
  }

  const opened = [];
  for (const [k, name] of chosen.entries()) {
    const as = `${fileName} · ${name}`;
    try {
      setFileLoadProgress(null, `${fileName} — ${chosen.length > 1 ? `file ${k + 1} of ${chosen.length}, ` : ''}${name}: unpacking…`);
      await yieldForPaint();
      const inner = await easZipRead(bytes, entries.get(name));
      // (a copy of its own: what is stored and not packed lies in the archive's)
      const alone = inner.byteOffset === 0 && inner.byteLength === inner.buffer.byteLength ? inner.buffer : inner.slice().buffer;
      const names = await ingestFileBuffer(as, alone, context, { called: name.split('/').pop(), reopen: openRunsOf(as), depth });
      for (const one of names) {
        if (one === as) easOpenedRuns.set(one, { file: loadedFiles[one], assessment: fileName, run: name, saveAs: `${fileStem(name.split('/').pop())}.h5`, is: `${name} of ${fileName}, as this page opened it` });
      }
      opened.push(...names);
    } catch (err) {
      if (chosen.length === 1) throw err;
      reportFailure(context, err, { told: notOpened(as, err) });
    }
  }
  return opened;
}

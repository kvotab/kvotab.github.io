/* ==========================================================================
   RTM.HTML: THE TEXT OF A FILE, AND WHOSE TEXT IT IS, THE RULES

   Every file that is opened as a text is read here -- a model text, one of
   skbrtm's databases, an input or a database of PHREEQC's, a table, by itself
   or out of a .zip -- so that each is met in the same way:

     - UTF-8, and UTF-16 where it starts with its mark, as a spreadsheet's
       "Unicode text" does;
     - Windows-1252 where it is not UTF-8, which older programs write, and
       that is said: some of its letters may be other ones;
     - what is no text is refused, with what it is where its first bytes tell:
       read as one it is a page of rubbish, or a table of one column;
     - what is too large is refused before it is read, with its size.

     read(file, { max, what })   a File's text, a promise of { text, older,
                              bytes, date }: older, whether it was read as
                              Windows-1252; bytes, what the file holds; date,
                              the file's own, in ms, null where it has none.
                              It fails with an Error that says why, in a
                              sentence with the file's name in it. max: the
                              most bytes; what: what is opened, 'a text'
     decode(bytes, name)      { text, older } of bytes at hand
     olderSaid(names)         what is said of files that were read so
     inComments(text)         whether its letters beyond the plain ones all
                              stand after a #, as in PHREEQC's own databases,
                              where nothing hangs on them
     sizeSaid(bytes)          52 MB, 20.5 MB, 340 kB
     tooLarge(name, size, max, what)   the sentence of a file over the limit
     phreeqcOf(text)          'input' or 'database' for a text of PHREEQC's,
                              else null
     inputIn(text)            the input for PHREEQC in a text that may hold
                              more than it, a model text under it say

   WHOSE TEXT. An input for PHREEQC starts with one of its keywords, but many
   of those are everyday words -- a note may start with "Solution" -- so that
   something more in it has to be PHREEQC's: another keyword in capitals, a
   setting of a water with its value, an option with its hyphen. A database
   names its elements, hydrogen among them, and works nothing out.

   No page in it. One global, RtmFiles.
   ========================================================================== */
(function (root, factory) {
  const check = root.RtmPqCheck || (typeof require === 'function' ? require('./rtm-pqcheck.js') : null);
  const api = factory(check);
  root.RtmFiles = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (RtmPqCheck) {
  'use strict';

  const MB = 1e6;

  /** A size as a person reads it, a megabyte a million bytes, as a computer's own list of files has it. */
  function sizeSaid(bytes) {
    if (bytes < 1000) return `${bytes} byte${bytes === 1 ? '' : 's'}`;
    if (bytes < 999500) return `${Math.round(bytes / 1000)} kB`;
    const mb = bytes / MB;
    return `${mb < 99.95 ? String(Math.round(mb * 10) / 10) : Math.round(mb).toLocaleString('en')} MB`;
  }
  const tooLarge = (name, size, max, what = 'a text') => `${name} is ${sizeSaid(size)}, and ${what} of ${sizeSaid(max)} at most is opened here.`;

  /** What a file is by its first bytes, where it is one that people have and that is no text. */
  const STARTS = [
    [[0x25, 0x50, 0x44, 0x46, 0x2d], 'a PDF'],
    [[0x50, 0x4b, 0x03, 0x04], 'a .zip, or a document of Word’s or Excel’s, which is one inside'],
    [[0xd0, 0xcf, 0x11, 0xe0], 'a document of an older Word or Excel'],
    [[0x89, 0x50, 0x4e, 0x47], 'a picture (PNG)'],
    [[0xff, 0xd8, 0xff], 'a picture (JPEG)'],
    [[0x47, 0x49, 0x46, 0x38], 'a picture (GIF)'],
    [[0x89, 0x48, 0x44, 0x46], 'an HDF5 file'],
    [[0x4d, 0x41, 0x54, 0x4c, 0x41, 0x42, 0x20, 0x35], 'a MATLAB file'],
    [[0x1f, 0x8b], 'a file packed by gzip'],
    [[0x7b, 0x5c, 0x72, 0x74, 0x66], 'rich text (RTF), its letters among codes: save it as plain text first'],
  ];
  const startsWith = (bytes, start) => start.every((b, i) => bytes[i] === b);

  /** A byte that no text has: a control character that is no space, line end, page end, end of file or escape. */
  const isOdd = (b) => (b < 32 && b !== 9 && b !== 10 && b !== 11 && b !== 12 && b !== 13 && b !== 26 && b !== 27) || b === 127;

  const olderSaid = (names) => (names.length === 1 ? `${names[0]} is not UTF-8, so it was read as Windows-1252, as older programs write a text: look at its special letters.`
    : `${names.length} of the files are not UTF-8, so they were read as Windows-1252, as older programs write a text: look at their special letters.`);
  const inComments = (text) => !/^[^#\n]*[^\u0000-\u007f]/m.test(text);

  /** Bytes read as UTF-16, or null where they are none, though they start with its mark: units that stand for no letter, by the dozen. */
  function utf16(bytes, order) {
    const text = new TextDecoder(order).decode(bytes);
    const lost = (text.match(/\ufffd/g) || []).length;
    return lost > 1 + text.length / 1000 ? null : text;
  }

  function decode(bytes, name) {
    const no = /\.xlsx?$/i.test(name) ? 'neither a workbook nor a text' : 'no text';
    const refuse = (what) => { throw new Error(`${name} is ${what ? `no text, but ${what}` : `${no}, whatever its name says`}.`); };
    const order = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null;
    if (order) {
      const text = utf16(bytes, order);
      if (text === null) refuse('');
      return { text, older: false };
    }
    const known = STARTS.find(([start]) => startsWith(bytes, start));
    if (known) refuse(known[1]);
    if (bytes.includes(0)) refuse('');
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), older: false };
    } catch (e) {
      // Bytes that are not UTF-8 either: an older text has hardly a control character in it, and packed data has many.
      const n = Math.min(bytes.length, 65536);
      let odd = 0;
      for (let i = 0; i < n; i++) if (isOdd(bytes[i])) odd += 1;
      if (odd > n / 100) refuse('');
      return { text: new TextDecoder('windows-1252').decode(bytes), older: true };
    }
  }

  async function read(file, { max = 20 * MB, what = 'a text' } = {}) {
    if (file.size > max) throw new Error(tooLarge(file.name, file.size, max, what));
    let bytes;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch (e) {
      // Moved or deleted since it was chosen, a folder, or one that lies in a cloud and cannot be fetched.
      throw new Error(`${file.name} could not be read: ${e.message}`);
    }
    return { ...decode(bytes, file.name), bytes, date: file.lastModified || null };
  }

  /* ---------------------------------------------------------------------
     Whose text
     --------------------------------------------------------------------- */
  /** No more of a text than this is looked at: a database is long, and what it is shows at its start. */
  const LOOKED_AT = 400000;
  const SECTION = /^[ \t]*<[ \t]*[A-Z][A-Z ]*[A-Z][ \t]*>[ \t]*(?:#.*)?$/im;
  /** What only works something out, and a database has none of. */
  const WORK = new Set(['SOLUTION', 'SOLUTION_SPREAD', 'REACTION', 'MIX', 'USE', 'SAVE', 'TRANSPORT', 'ADVECTION', 'EQUILIBRIUM_PHASES',
    'KINETICS', 'INVERSE_MODELING', 'RUN_CELLS']);

  /**
   * The keyword a line starts with, by PHREEQC's usual name for it, or null. END stands alone, and USE before the name of a block: a licence
   * has lines such as "END OF TERMS AND CONDITIONS" and "Use of the Software".
   */
  const keyOf = (words) => {
    const key = RtmPqCheck.keyword(words[0].text);
    if (key === 'END' && words.length > 1) return null;
    if (key === 'USE' && !(words.length > 1 && RtmPqCheck.keyword(words[1].text))) return null;
    return key;
  };
  /** Whether a line is one that PHREEQC has a use for and a person's note has not. */
  function isPhreeqcs(words, block) {
    const first = words[0].text;
    if (keyOf(words)) return first === first.toUpperCase();
    if (/^-[a-z][a-z_0-9]+$/i.test(first)) return true;
    if (block !== 'SOLUTION') return false;
    return words.length > 1 && (/^(units?)$/i.test(first) || (/^(pH|pe|temp|temperature|density|water|pressure)$/i.test(first) && /^[-+]?[\d.{]/.test(words[1].text)));
  }

  function phreeqcOf(text) {
    const start = String(text).slice(0, LOOKED_AT);
    if (SECTION.test(start)) return null;
    let first = null;
    let block = null;
    let signs = 0;
    let elements = 0;
    let works = false;
    for (const { words } of RtmPqCheck.read(start).lines) {
      if (!words.length) continue;
      const key = keyOf(words);
      if (first === null) first = key || '';
      // The line it starts with is a keyword, or is not: what counts is what else there is.
      else if (isPhreeqcs(words, block)) signs += 1;
      if (key) {
        block = key;
        if (WORK.has(key)) works = true;
      } else if (block === 'SOLUTION_MASTER_SPECIES' && /^(H|O|E)$/.test(words[0].text)) elements += 1;
    }
    if (elements > 1 && !works) return 'database';
    return signs >= (first ? 1 : 3) && (first || works) ? 'input' : null;
  }

  function inputIn(text) {
    const lines = String(text).split('\n');
    if (!SECTION.test(text)) return String(text);
    // From the first line that starts a block of PHREEQC's to the next section of a model text, or the end.
    const from = lines.findIndex((l) => { const m = /^\s*([A-Z_$]{3,})(?:\s|$)/.exec(l); return m && RtmPqCheck.keyword(m[1]); });
    if (from < 0) return String(text);
    let to = lines.findIndex((l, i) => i > from && SECTION.test(l));
    if (to < 0) to = lines.length;
    // The comments right above a section are that section's.
    else while (to > from + 1 && /^\s*(?:#.*)?$/.test(lines[to - 1])) to -= 1;
    return `${lines.slice(from, to).join('\n').trimEnd()}\n`;
  }

  return { read, decode, olderSaid, inComments, sizeSaid, tooLarge, phreeqcOf, inputIn };
}));

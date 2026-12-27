/* ==========================================================================
   ZOTERIFY.HTML: WHAT A FILE IS

   A file is known by its first bytes and not by its name alone: Zotero's
   backup is a database called "zotero.sqlite.1.bak", and what is called
   "report.docx" may be the sign-in page of the place it was fetched from.
   When a file is not one of the two the page wants, this says which it is
   and what to do about it; when it should be and cannot be read, what is
   wrong with it.

     kindOf(bytes)              what the first bytes are of: a word, below
     roleOf(name, head)         'document', 'database', 'wal', 'beside' (a
                                passing file of SQLite's, which nobody
                                needs) or null
     refusal(name, bytes)       why a file with no role cannot be used
     notADocument(name, bytes)  why a file that should be a Word document is
                                none, or '' when it looks like one
     notADatabase(name, bytes)  the same for the library
     entries(bytes)             what a zip file holds, by its own directory:
                                [{ name, method, size, packed, at }], or null
                                when the directory is not there, as in a
                                file cut short; `at` is where the data begins

   The directory is read here, apart from JSZip, so that the check of a
   saved document (zoterify-check.js) does not ask the library that wrote it.

   Runs under Node for zoterify/tests/ and in the browser as ZFFile.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ZFFile = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const begins = (bytes, ...codes) => codes.every((c, k) => bytes[k] === c);
  /** The first bytes as text, each byte a character, without a byte order mark. */
  const asText = (bytes, n = 512) => Array.from(bytes.subarray(0, n), (b) => String.fromCharCode(b)).join('').replace(/^\u00ef\u00bb\u00bf|^\u00ff\u00fe|^\u00fe\u00ff/u, '').replace(/\u0000/gu, '');

  /** 'empty', 'zip', 'sqlite', 'wal', 'ole' (Office's older format, and
      its encrypted files), 'pdf', 'rtf', 'html', 'xml', or ''. */
  function kindOf(bytes) {
    if (!bytes.length) return 'empty';
    if (begins(bytes, 0x50, 0x4b, 3, 4) || begins(bytes, 0x50, 0x4b, 5, 6)) return 'zip';
    if (asText(bytes, 15) === 'SQLite format 3') return 'sqlite';
    if (begins(bytes, 0x37, 0x7f, 6, 0x82) || begins(bytes, 0x37, 0x7f, 6, 0x83)) return 'wal';
    if (begins(bytes, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return 'ole';
    const text = asText(bytes).trimStart();
    if (text.startsWith('%PDF')) return 'pdf';
    if (text.startsWith('{\\rtf')) return 'rtf';
    if (/^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<(?:!doctype html|html|head|body)\b/iu.test(text)) return 'html';
    if (/^<\?xml\b|^<\w/u.test(text)) return 'xml';
    return '';
  }

  const TEMPLATE = /\.dot[xm]?$/iu;
  /** The files that lie beside zotero.sqlite and are not the library. */
  const BESIDE = /\.(?:sqlite|sqlite3|db)-(?:shm|journal)$/iu;

  function roleOf(name, head) {
    if (/\.(?:docx|docm)$/iu.test(name)) return 'document';
    if (TEMPLATE.test(name)) return null;
    if (/-wal$/iu.test(name)) return 'wal';
    if (BESIDE.test(name)) return 'beside';
    if (/\.(?:sqlite|sqlite3|db)$/iu.test(name)) return 'database';
    return { sqlite: 'database', wal: 'wal', zip: 'document' }[kindOf(head)] || null;
  }

  // What to do about a document that Word can open and this page cannot.
  const IN_WORD = 'Open it in Word and save it as a Word Document (.docx).';
  const LIBRARY = 'What this page reads is the library itself: the folder with zotero.sqlite in it. In Zotero, Settings → Advanced → Files and Folders → Show Data Directory opens it.';

  /** A file with no role: a sentence or two on what it is. */
  function refusal(name, bytes) {
    if (/^~\$/u.test(name)) return LOCK;
    if (TEMPLATE.test(name)) return 'It is a Word template. Open it in Word, save the document you get from it, and open that here.';
    if (/\.(?:bib|bibtex|ris|enw|nbib|rdf|csljson)$/iu.test(name)) return `It is a list of references exported from a library. ${LIBRARY}`;
    const kind = kindOf(bytes);
    if (['pdf', 'rtf', 'html', 'ole', 'empty', 'xml'].includes(kind)) return notADocument(name, bytes);
    return 'It is neither a Word document (.docx) nor a Zotero library (zotero.sqlite).';
  }

  const EMPTY = 'The file is empty. If it is kept in Dropbox, OneDrive or iCloud, it may not have come down to this computer yet: open it there once, and then here.';
  const LOCK = 'It is the small file that Word keeps beside a document while the document is open. Open the document itself.';

  /** Whether `word` stands in the bytes in UTF-16, as the names of the parts of an OLE file do. */
  function hasWide(bytes, word) {
    const codes = Array.from(word, (c) => c.charCodeAt(0));
    for (let at = bytes.indexOf(codes[0]); at >= 0; at = bytes.indexOf(codes[0], at + 1)) {
      if (codes.every((c, k) => bytes[at + 2 * k] === c && bytes[at + 2 * k + 1] === 0)) return true;
    }
    return false;
  }

  function notADocument(name, bytes) {
    if (/^~\$/u.test(name)) return LOCK;
    switch (kindOf(bytes)) {
      case 'zip': return notAWordPackage(bytes);
      case 'empty': return EMPTY;
      case 'ole':
        if (hasWide(bytes, 'EncryptedPackage')) return 'It is locked with a password, or by your organisation’s protection, and only Word can open it. In Word: File → Info → Protect Document, take the protection away, save, and open it here.';
        if (hasWide(bytes, 'Workbook')) return 'It is an Excel workbook, not a Word document.';
        if (hasWide(bytes, 'PowerPoint Document')) return 'It is a PowerPoint presentation, not a Word document.';
        return `It is in Word’s older format, .doc${/\.docx$/iu.test(name) ? ', whatever its name says' : ''}. ${IN_WORD}`;
      case 'pdf': return `It is a PDF${/\.pdf$/iu.test(name) ? '' : ', whatever its name says'}. If you have the Word document it was made from, open that. Word can open a PDF too, and save it as .docx.`;
      case 'rtf': return `It is an RTF file. ${IN_WORD}`;
      case 'html': return 'It is a web page, not a document. The place it was fetched from may have given its sign-in page instead: sign in there, and fetch the document again.';
      case 'xml': return `It is an XML file, not a Word document. ${IN_WORD}`;
      case 'sqlite': return 'It is a database, not a Word document.';
      default: return 'It is not a Word document: nothing in it is as Word writes it. It may be damaged.';
    }
  }

  /** What a zip file is, by the names of what it holds; '' for a Word document. */
  function notAWordPackage(bytes) {
    const all = entries(bytes);
    if (!all) return 'It is damaged or cut short: its end is missing. Fetch or copy it again. If Word can still open it, save it from there under a new name.';
    const names = new Set(all.map((e) => e.name));
    const any = (re) => all.some((e) => re.test(e.name));
    if (names.has('xl/workbook.xml') || names.has('xl/workbook.bin')) return 'It is an Excel workbook, not a Word document.';
    if (names.has('ppt/presentation.xml')) return 'It is a PowerPoint presentation, not a Word document.';
    if (names.has('visio/document.xml')) return 'It is a Visio drawing, not a Word document.';
    if (names.has('content.xml') && names.has('mimetype')) return `It is an OpenDocument file (.odt). ${IN_WORD}`;
    if (any(/(?:^|\/)Index(?:\.zip$|\/Document\.iwa$)/u)) return 'It is a Pages document. In Pages: File → Export To → Word.';
    if (names.has('_rels/.rels') || names.has('[Content_Types].xml')) return '';
    if (any(/\.docx?$/iu)) return 'It is a zip file with a document in it. Unpack it, and open the document from the folder.';
    if (any(/(?:^|\/)zotero\.sqlite$/u)) return 'It is a zip file with a Zotero library in it. Unpack it, and open the folder.';
    return 'It is a zip file, and there is no Word document in it.';
  }

  /** The page size a database gives itself, 0 when it gives none. */
  const pageSizeOf = (bytes) => { const v = (bytes[16] << 8) | bytes[17]; return v === 1 ? 65536 : v; };
  const long = (bytes, at) => ((bytes[at] * 0x1000000) + (bytes[at + 1] << 16) + (bytes[at + 2] << 8) + bytes[at + 3]);

  function notADatabase(name, bytes) {
    const kind = kindOf(bytes);
    if (kind === 'empty') return 'The file is empty. Look for the zotero.sqlite in your Zotero data directory: Zotero → Settings → Advanced → Files and Folders → Show Data Directory.';
    if (kind === 'wal') return 'It holds the latest changes to a library, not the library. Open zotero.sqlite, which is beside it, or the whole folder.';
    if (kind !== 'sqlite') return `It is not a database. ${LIBRARY}`;
    // The header says how many pages there are, when it was written by whoever wrote the file last.
    const pages = long(bytes, 28);
    if (bytes.length >= 100 && pages && long(bytes, 24) === long(bytes, 92) && bytes.length < pages * pageSizeOf(bytes)) {
      return `It is cut short: ${Math.floor((100 * bytes.length) / (pages * pageSizeOf(bytes)))}% of it is there. It may still have been on its way when it was copied. Copy it again with Zotero closed, or open it where Zotero keeps it.`;
    }
    return '';
  }

  /* ---------------------------------------------------------------------
     The directory of a zip file

     A number too large for its field is written as FULL there, and stands
     in a place of 64 bits. Some programs write so for small files as well.
     --------------------------------------------------------------------- */
  const FULL = 0xffffffff;
  const long64 = (view, at) => Number(view.getBigUint64(at, true));

  /** The numbers of an entry, those that are FULL taken from its extra fields, [at, end), where they stand in this order under the number 1. */
  function widened(view, at, end, numbers) {
    while (at + 4 <= end) {
      const next = at + 4 + view.getUint16(at + 2, true);
      if (view.getUint16(at, true) === 1) {
        let from = at + 4;
        return numbers.map((n) => { if (n !== FULL || from + 8 > next) return n; from += 8; return long64(view, from - 8); });
      }
      at = next;
    }
    return numbers;
  }

  function entries(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // The end record is the last 22 bytes, or stands before a comment of up to 64 KB.
    let end = bytes.length - 22;
    while (end >= 0 && end >= bytes.length - 65557 && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0 || view.getUint32(end, true) !== 0x06054b50) return null;
    let count = view.getUint16(end + 10, true);
    let at = view.getUint32(end + 16, true);
    if (count === 0xffff || at === FULL) { // the end record of 64 bits, by the locator before this one
      const far = end >= 20 && view.getUint32(end - 20, true) === 0x07064b50 ? long64(view, end - 12) : bytes.length;
      if (far + 56 > bytes.length || view.getUint32(far, true) !== 0x06064b50) return null;
      [count, at] = [long64(view, far + 32), long64(view, far + 48)];
    }
    const utf8 = new TextDecoder();
    const out = [];
    for (let k = 0; k < count; k++) {
      if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) return null;
      const [name, extra, comment] = [28, 30, 32].map((o) => view.getUint16(at + o, true));
      const more = at + 46 + name;
      const [size, packed, local] = widened(view, more, Math.min(more + extra, bytes.length), [24, 20, 42].map((o) => view.getUint32(at + o, true)));
      if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) return null;
      const data = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      if (data + packed > bytes.length) return null;
      out.push({ name: utf8.decode(bytes.subarray(at + 46, more)), method: view.getUint16(at + 10, true), size, packed, at: data });
      at = more + extra + comment;
    }
    return out;
  }

  return { kindOf, roleOf, refusal, notADocument, notADatabase, entries };
}));

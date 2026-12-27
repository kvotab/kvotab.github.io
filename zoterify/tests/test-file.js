#!/usr/bin/env node
/* zoterify-file.js: what a file is by its first bytes, what it is taken for,
   what is said of one that cannot be used, and the directory of a zip file.

       node zoterify/tests/test-file.js

   Exit status is 0 when every check passes. */
'use strict';

const fs = require('fs');
const path = require('path');
const F = require('../js/zoterify-file.js');

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a !== b) failures.push(`${label}\n     got  ${a}\n     want ${b}`);
}
/** That a sentence says something, and nothing of what it should not. */
function says(label, text, ...words) {
  checks++;
  const missing = words.filter((w) => !text.includes(w));
  if (missing.length || !text) failures.push(`${label}\n     got  ${JSON.stringify(text)}\n     without ${JSON.stringify(missing)}`);
}

const bytes = (...parts) => new Uint8Array(Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p)))));
const fixture = (name) => new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', name)));
const wide = (s) => Buffer.from(s, 'utf16le');

/* ---- a zip file made by hand, stored, with what it says of itself --------
   `wide`: with every number in its place of 64 bits, after an extra field
   of another kind, as some programs write small files too. ------------------ */
function zip(files, comment = '', wide = false) {
  const long = (...numbers) => { const b = Buffer.alloc(8 * numbers.length); numbers.forEach((n, k) => b.writeBigUInt64LE(BigInt(n), 8 * k)); return b; };
  const [local, central] = [[], []];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const [n, data] = [Buffer.from(name, 'utf8'), Buffer.from(text, 'utf8')];
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(n.length, 26);
    local.push(head, n, data);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(n.length, 28);
    entry.writeUInt32LE(at, 42);
    central.push(entry, n);
    if (wide) {
      for (const o of [20, 24, 42]) entry.writeUInt32LE(0xffffffff, o);
      const extra = Buffer.concat([Buffer.from([0x55, 0x54, 5, 0, 1, 0, 0, 0, 0]), Buffer.from([1, 0, 24, 0]), long(data.length, data.length, at)]);
      entry.writeUInt16LE(extra.length, 30);
      central.push(extra);
    }
    at += 30 + n.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(at, 16);
  end.writeUInt16LE(Buffer.byteLength(comment), 20);
  if (!wide) return bytes(...local, directory, end, comment);
  end.writeUInt32LE(0xffffffff, 16);
  const count = Object.keys(files).length;
  const far = Buffer.concat([Buffer.from([0x50, 0x4b, 6, 6]), long(44), Buffer.alloc(12), long(count, count, directory.length, at)]);
  const locator = Buffer.concat([Buffer.from([0x50, 0x4b, 6, 7, 0, 0, 0, 0]), long(at + directory.length), Buffer.from([1, 0, 0, 0])]);
  return bytes(...local, directory, far, locator, end, comment);
}

/* ---- what the first bytes are of ------------------------------------------ */
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const docx = fixture('fixture.docx');
const library = fixture('fixture.sqlite');
const KINDS = [
  ['empty', new Uint8Array(0)], ['zip', docx], ['zip', zip({})], ['sqlite', library], ['wal', fixture('fixture-wal.sqlite-wal')], ['ole', bytes(OLE, 'x')],
  ['pdf', bytes('%PDF-1.7\n')], ['pdf', bytes([0xef, 0xbb, 0xbf], '\n%PDF-1.4')], ['rtf', bytes('{\\rtf1\\ansi')],
  ['html', bytes('\n<!DOCTYPE html><html>')], ['html', bytes('<!-- saved -->\n<HTML lang="en">')], ['html', bytes('<?xml version="1.0"?>\n<html xmlns="x">')],
  ['html', bytes([0xff, 0xfe], wide('<html><body>'))],
  ['xml', bytes('<?xml version="1.0"?><w:document>')], ['xml', bytes('<w:document>')], ['', bytes('Dear all, <b>')], ['', bytes([0, 1, 2, 3])],
];
check('the kind of a file by its first bytes', KINDS.map(([, b]) => F.kindOf(b)), KINDS.map(([kind]) => kind));

/* ---- what it is taken for -------------------------------------------------- */
const role = (name, b = bytes('?')) => F.roleOf(name, b.subarray(0, 1024));
check('by its name', ['Report.docx', 'report.DOCM', 'zotero.sqlite', 'my.sqlite3', 'library.db', 'zotero.sqlite-wal', 'zotero.sqlite-shm', 'zotero.sqlite-journal'].map((n) => role(n)),
  ['document', 'document', 'database', 'database', 'database', 'wal', 'beside', 'beside']);
check('by what is in it, where the name does not say: a backup of Zotero\'s, a document without an ending', [role('zotero.sqlite.bak', library), role('zotero.sqlite.1.bak', library), role('Report', docx), role('Report (1)', docx)],
  ['database', 'database', 'document', 'document']);
check('neither: a template, a PDF, a picture, notes', [role('Report.dotx', docx), role('old.dot', bytes(OLE)), role('a.pdf', bytes('%PDF-1.7')), role('a.png', bytes([0x89, 0x50])), role('notes.txt')],
  [null, null, null, null, null]);

/* ---- a document that is none ----------------------------------------------- */
const word = { '[Content_Types].xml': '<Types/>', '_rels/.rels': '<Relationships/>', 'word/document.xml': '<w:document/>' };
check('a Word document is nothing to remark on', [F.notADocument('a.docx', docx), F.notADocument('a.docx', zip(word)), F.notADocument('a.docx', zip(word, 'a comment'))], ['', '', '']);
const not = (b, name = 'a.docx') => F.notADocument(name, b);
says('an empty file: that it may still be in the cloud', not(new Uint8Array(0)), 'empty', 'Dropbox, OneDrive or iCloud');
says('one cut short: that its end is missing', not(docx.subarray(0, 3000)), 'cut short', 'copy it again');
says('one with a password: what to do in Word', not(bytes(OLE, new Uint8Array(600), wide('EncryptedPackage'), 'x')), 'password', 'Protect Document');
says('.doc under the name .docx', not(bytes(OLE, new Uint8Array(600), wide('WordDocument'))), 'older format, .doc, whatever its name says', 'save it as a Word Document (.docx)');
check('... and under its own name', F.refusal('old.doc', bytes(OLE, new Uint8Array(600), wide('WordDocument'))).includes('whatever'), false);
says('an old workbook', not(bytes(OLE, new Uint8Array(600), wide('Workbook'))), 'Excel');
says('an old presentation', not(bytes(OLE, new Uint8Array(600), wide('PowerPoint Document'))), 'PowerPoint');
says('a PDF under the name .docx', not(bytes('%PDF-1.7')), 'PDF, whatever its name says');
says('the sign-in page of the place it was fetched from', not(bytes('<!doctype html><html>')), 'sign-in page');
says('RTF', not(bytes('{\\rtf1')), 'RTF', '.docx');
says('a workbook', not(zip({ '[Content_Types].xml': '', 'xl/workbook.xml': '' })), 'Excel');
says('a presentation', not(zip({ '[Content_Types].xml': '', 'ppt/presentation.xml': '' })), 'PowerPoint');
says('OpenDocument', not(zip({ mimetype: '', 'content.xml': '' })), 'OpenDocument', '.docx');
says('Pages', not(zip({ 'Index/Document.iwa': '' })), 'Pages', 'Export To');
says('a zip file with a document in it', not(zip({ 'reports/One.docx': '' })), 'Unpack it');
says('a zip file with a library in it', not(zip({ 'Zotero/zotero.sqlite': '' })), 'Unpack it', 'folder');
says('another zip file', not(zip({ 'a.txt': '' })), 'zip file', 'no Word document');
says('nothing it knows', not(bytes([1, 2, 3])), 'not a Word document');
says('the file Word keeps beside an open document', F.notADocument('~$report.docx', bytes('x')), 'while the document is open');

/* ---- a library that is none ------------------------------------------------- */
check('a library is nothing to remark on, one that is written through a -wal file either', [F.notADatabase('zotero.sqlite', library), F.notADatabase('zotero.sqlite', fixture('fixture-wal.sqlite'))], ['', '']);
says('one cut short: how much of it is there', F.notADatabase('zotero.sqlite', library.subarray(0, 60000)), '54% of it');
{
  const old = library.slice(0, 60000);
  old[95] ^= 1; // the number of pages is of an older writing
  check('... which is not said where the file does not tell how long it is', F.notADatabase('zotero.sqlite', old), '');
  const large = new Uint8Array(65536);
  large.set(library.subarray(0, 100));
  large.set([0, 1], 16); // pages of 65,536 bytes
  large.set([0, 0, 0, 2], 28);
  says('one with the largest pages there are', F.notADatabase('zotero.sqlite', large), '50% of it');
}
says('an empty one', F.notADatabase('zotero.sqlite', new Uint8Array(0)), 'empty', 'Show Data Directory');
says('the changes in place of the library', F.notADatabase('zotero.sqlite', fixture('fixture-wal.sqlite-wal')), 'latest changes', 'zotero.sqlite');
says('something else by its name', F.notADatabase('zotero.sqlite', bytes('hello')), 'not a database', 'zotero.sqlite');

/* ---- a file that is neither -------------------------------------------------- */
says('a list exported from Zotero: that the library itself is wanted', F.refusal('refs.bib', bytes('@article{')), 'exported', 'zotero.sqlite');
says('... as RIS', F.refusal('refs.ris', bytes('TY  - JOUR')), 'exported');
says('a template', F.refusal('SKB.dotx', docx), 'template', 'save the document you get from it');
says('a PDF', F.refusal('a.pdf', bytes('%PDF-1.7')), 'PDF', '.docx');
check('... which is not said to be named otherwise', F.refusal('a.pdf', bytes('%PDF-1.7')).includes('whatever'), false);
says('anything', F.refusal('notes.txt', bytes('hello')), 'neither a Word document', 'zotero.sqlite');

/* ---- the directory of a zip file ---------------------------------------------- */
{
  const b = zip({ 'a.xml': 'one', 'mapp/å.xml': 'två' }, 'said last');
  const all = F.entries(b);
  check('the names and sizes, with a comment after the directory', all.map((e) => [e.name, e.method, e.size, e.packed]), [['a.xml', 0, 3, 3], ['mapp/å.xml', 0, 4, 4]]);
  check('... and where the data of each is', all.map((e) => Buffer.from(b.subarray(e.at, e.at + e.packed)).toString()), ['one', 'två']);
  const w = zip({ 'a.xml': 'one', 'mapp/å.xml': 'två' }, 'said last', true);
  check('the same in a file whose numbers stand in their places of 64 bits', F.entries(w).map((e) => [e.name, e.method, e.size, e.packed, Buffer.from(w.subarray(e.at, e.at + e.packed)).toString()]), [['a.xml', 0, 3, 3, 'one'], ['mapp/å.xml', 0, 4, 4, 'två']]);
  check('... which is a Word document like another', F.notADocument('a.docx', zip(word, '', true)), '');
  const lost = w.slice();
  lost[w.length - 9 - 22 - 20] = 9; // its locator is none
  check('... and one that does not say where they are', F.entries(lost), null);
  const short = w.slice();
  short[Buffer.from(w).indexOf(Buffer.from([1, 0, 24, 0])) + 2] = 8; // a place for the first of its three numbers alone
  check('... or says it of one of them', F.entries(short), null);
  const long = b.slice();
  long[Buffer.from(b).indexOf(Buffer.from([0x50, 0x4b, 1, 2])) + 21] = 1; // 256 bytes more than it has
  check('a part that would reach past the end of the file', F.entries(long), null);
  check('a file in the middle of a larger array', F.entries(new Uint8Array([...new Uint8Array(7), ...b]).subarray(7)).map((e) => e.name), ['a.xml', 'mapp/å.xml']);
  check('cut short, or none: null', [F.entries(b.subarray(0, b.length - 12)), F.entries(bytes('x')), F.entries(new Uint8Array(0))], [null, null, null]);
  const broken = b.slice();
  broken[0] = 9; // the first file's own head is not where the directory has it
  check('... and one whose parts are not where it says', F.entries(broken), null);
  check('the fixture, as Python reads it', F.entries(docx).map((e) => e.name).slice(0, 3), ['[Content_Types].xml', '_rels/.rels', 'word/document.xml']);
}

console.log(`${checks} checks`);
if (failures.length) {
  console.log(`${failures.length} FAILED:\n  ${failures.join('\n  ')}`);
  process.exitCode = 1;
} else {
  console.log('all passed');
}

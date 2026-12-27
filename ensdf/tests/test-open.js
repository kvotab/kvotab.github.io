#!/usr/bin/env node
/*
  ensdf.html: opening files of one's own.

      node ensdf/tests/test-open.js

  ensdf-open.js, which the page's worker runs, on files made here of the
  fixture's one ENSDF text (ensdf/tests/fixture/ensdf.003): packed as zip
  and as gzip, damaged in every way a download is, locked, and files that
  are something else altogether. No browser is needed: Node has the same
  DecompressionStream.

    1. what is read, and under which name;
    2. what is wrong with a file, in words that name it;
    3. several files, of which some can be read;
    4. three hundred zips damaged at a place taken by chance: none is read
       as if it were whole;
    5. a reading that is stopped.

  Exit status 0 when every check passes.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..', '..');
globalThis.self = globalThis;
globalThis.KVOT_ENSDF = require(path.join(ROOT, 'ensdf/js/ensdf-parse.js'));
new Function(fs.readFileSync(path.join(ROOT, 'ensdf/js/ensdf-open.js'), 'utf8'))();
const { readFiles, labelFor } = globalThis.KVOT_ENSDF_OPEN;
const TEXT = fs.readFileSync(path.join(__dirname, 'fixture', 'ensdf.003'));

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)}${typeof want === 'function' ? '' : ` (expected ${JSON.stringify(want)})`}`}`);
}
const has = (...words) => (got) => typeof got === 'string' && words.every((w) => got.includes(w));

/* A zip of entries {name, data, stored, flags, method, spoil}: spoil is given the packed bytes to change. */
function zip(entries) {
  const parts = [], dir = [];
  let at = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name), packed = Buffer.from(e.stored ? e.data : zlib.deflateRawSync(e.data));
    const method = e.method === undefined ? (e.stored ? 0 : 8) : e.method;
    if (e.spoil) e.spoil(packed);
    const h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(e.flags || 0, 6); h.writeUInt16LE(method, 8);
    h.writeUInt32LE(zlib.crc32(e.data), 14); h.writeUInt32LE(packed.length, 18); h.writeUInt32LE(e.data.length, 22); h.writeUInt16LE(name.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(e.flags || 0, 8); c.writeUInt16LE(method, 10);
    c.writeUInt32LE(zlib.crc32(e.data), 16); c.writeUInt32LE(packed.length, 20); c.writeUInt32LE(e.data.length, 24); c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(at, 42);
    parts.push(h, name, packed);
    dir.push(c, name);
    at += 30 + name.length + packed.length;
  }
  const d = Buffer.concat(dir), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(d.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, end]);
}
const F = (bytes, name) => new File([bytes], name);
/* The fixture as another mass number, so that two files are two parts of a release. */
const ofMass = (a) => Buffer.from(TEXT.toString('latin1').replace(/^( {0,2})3(?=[A-Z ])/gm, (m, sp) => String(a).padStart(sp.length + 1)), 'latin1');
const read = (files, how) => readFiles(files, null, how).then((r) => r.summary.release, (e) => e.message);
const brief = (r) => (typeof r === 'string' ? r : [r.label, r.nuclides, (r.skipped || []).map((s) => `${s.name}: ${s.why}`)]);
const three = { name: 'ensdf.003', data: TEXT };
const damage = (b) => { b.fill(0xff, 40, 100); };

(async () => {
  /* ---------------------------------------------------------------- 1 */
  const whole = await readFiles([F(TEXT, 'ensdf.003')]);
  const count = whole.summary.release.nuclides, sets = whole.summary.release.datasets;
  check('the text itself', brief(whole.summary.release), ['ensdf.003', 2, []]);
  check('... with its details by mass number', [...whole.details.keys()], [3]);
  const same = async (label, files, name) => {
    const r = await read(files);
    check(label, typeof r === 'string' ? r : [r.label, r.nuclides, r.datasets, 'skipped' in r], [name, count, sets, false]);
  };
  await same('a zip', [F(zip([three]), 'ensdf_250803.zip')], 'ENSDF 2025-08-03');
  await same('a zip that only holds, and does not pack', [F(zip([{ ...three, stored: true }]), 'ensdf_250803.zip')], 'ENSDF 2025-08-03');
  await same('gzip', [F(zlib.gzipSync(TEXT), 'ensdf.003.gz')], 'ensdf.003.gz');
  await same('UTF-16, little end first', [F(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(TEXT.toString('latin1'), 'utf16le')]), 'mine.txt')], 'mine.txt');
  await same('UTF-16, big end first', [F(Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(TEXT.toString('latin1'), 'utf16le').swap16()]), 'mine.txt')], 'mine.txt');
  await same('UTF-8 with its mark', [F(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), TEXT]), 'mine.txt')], 'mine.txt');
  await same('lines ended as old Macs did', [F(Buffer.from(TEXT.toString('latin1').replace(/\r?\n/g, '\r'), 'latin1'), 'mine.txt')], 'mine.txt');
  await same('... and as Windows does', [F(Buffer.from(TEXT.toString('latin1').replace(/\r?\n/g, '\r\n'), 'latin1'), 'mine.txt')], 'mine.txt');
  await same('a list and a note beside the data in a zip are passed over in silence',
    [F(zip([three, { name: 'readme.txt', data: Buffer.from('What this is.\n') }, { name: 'index.html', data: Buffer.from('<html></html>') }]), 'ensdf_250803.zip')], 'ENSDF 2025-08-03');

  const folder = await read([F(TEXT, 'ensdf.003')], { folder: 'ensdf_250803' });
  check('a folder gives the release its name', [folder.label, folder.source], ['ENSDF 2025-08-03', 'ensdf_250803: ensdf.003']);
  check('... or is the name itself', (await read([F(TEXT, 'ensdf.003')], { folder: 'My data' })).label, 'My data');
  const many = await read(Array.from({ length: 5 }, (_, i) => F(TEXT, `ensdf.00${i + 1}`)));
  check('five files are named by the first and the last', many.source, 'ensdf.001 … ensdf.005, 5 files');

  /* A release that came in parts. */
  const part = (n, ...masses) => F(zip(masses.map((a) => ({ name: `ensdf.${String(a).padStart(3, '0')}`, data: ofMass(a) }))), `ensdf_211101_${n}.zip`);
  const first = await read([part('099', 3, 40, 41, 42)]);
  check('one part of a release says which mass numbers it holds', [first.label.startsWith('ENSDF 2021-11-01, A = 3'), first.name], [true, 'ENSDF 2021-11-01']);
  check('... with the gap where a part is missing', (await read([part('099', 3), part('300', 230)])).label, 'ENSDF 2021-11-01, A = 3, 230');
  check('a release in one file is not taken for a part', (await read([F(zip([three]), 'ensdf_250803.zip')])).label, 'ENSDF 2025-08-03');
  check('labelFor gives what the dose page makes its key of', labelFor(['ensdf_211101_099.zip']), { id: '211101', label: 'ENSDF 2021-11-01' });

  /* ---------------------------------------------------------------- 2 */
  const wrong = async (label, files, ...words) => check(label, await read(files), has(...words));
  await wrong('a zip whose one entry is damaged', [F(zip([{ ...three, spoil: damage }]), 'ensdf_250803.zip')], 'ensdf.003', 'damaged', 'download it once more');
  await wrong('a stored entry with one byte changed', [F(zip([{ ...three, stored: true, spoil: (b) => { b[500] ^= 1; } }]), 'ensdf_250803.zip')], 'ensdf.003', 'damaged');
  await wrong('a zip locked with a password', [F(zip([{ ...three, flags: 1 }]), 'ensdf_250803.zip')], 'locked with a password');
  await wrong('... or with AES', [F(zip([{ ...three, method: 99, flags: 1 }]), 'ensdf_250803.zip')], 'locked with a password');
  await wrong('a packing that is not read', [F(zip([{ ...three, method: 14 }]), 'ensdf_250803.zip')], 'method 14', 'unpack it');
  await wrong('a zip cut short', [F(zip([three]).subarray(0, 2000), 'ensdf_250803.zip')], 'ensdf_250803.zip', 'damaged or cut short');
  await wrong('an empty zip', [F(zip([]), 'ensdf_250803.zip')], 'nothing in it');
  await wrong('a zip of something else', [F(zip([{ name: 'word/document.xml', data: Buffer.from('<w/>') }]), 'report.docx')], 'report.docx', 'no ENSDF file in it');
  await wrong('gzip cut short', [F(zlib.gzipSync(TEXT).subarray(0, 900), 'ensdf.003.gz')], 'ensdf.003.gz', 'damaged');
  await wrong('a web page saved as the release', [F('<!DOCTYPE html>\n<html><body>404</body></html>', 'ensdf_250803.zip')], 'web page', 'error page');
  await wrong('... and the same packed', [F(zlib.gzipSync('<!doctype html><title>404</title>'), 'ensdf.003.gz')], 'web page');
  await wrong('a PDF', [F('%PDF-1.7 ...', 'manual.pdf')], 'manual.pdf', 'PDF');
  await wrong('a picture', [F(Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), 'chart.png')], 'chart.png', 'picture');
  const tar = Buffer.concat([Buffer.alloc(512), TEXT]);
  tar.write('ustar', 257);
  await wrong('a tar archive', [F(tar, 'ensdf.tar')], 'tar archive');
  await wrong('... packed with gzip', [F(zlib.gzipSync(tar), 'ensdf.tar.gz')], 'tar archive');
  await wrong('any text', [F('These are some words.\n', 'notes.txt')], 'notes.txt', 'not an ENSDF file');
  await wrong('a file that is gone since it was chosen', [{ name: 'ensdf.003', size: 10, slice: () => ({ arrayBuffer: () => Promise.reject(new Error('NotReadableError')) }) }], 'ensdf.003', 'changed or moved');

  /* ---------------------------------------------------------------- 3 */
  check('a damaged entry is left out and told of, the rest is read', brief(await read([F(zip([three, { name: 'ensdf.004', data: TEXT, spoil: damage }]), 'ensdf_250803.zip')])),
    ['ENSDF 2025-08-03', 2, ['ensdf.004: it is damaged: download it once more']]);
  check('of several files the wrong ones are named', brief(await read([F(TEXT, 'ensdf.003'), F('%PDF-1.7', 'a.pdf'), F('words\n', 'b.txt')])),
    ['3 ENSDF files', 2, ['a.pdf: it is a PDF document', 'b.txt: it is not an ENSDF file: no data set was found in it']]);
  await wrong('of several that all are wrong the first is named and the rest counted', [F('%PDF-1.7', 'a.pdf'), F('words\n', 'b.txt'), F('words\n', 'c.txt')], 'a.pdf', 'and 2 more could not be read');

  /* ---------------------------------------------------------------- 4 */
  const good = zip([three]);
  const body = [30 + 'ensdf.003'.length, good.length - 22 - 46 - 'ensdf.003'.length];
  let asWhole = 0, seed = 20261226;
  const chance = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 300; i++) {
    const b = Buffer.from(good), at = body[0] + Math.floor(chance() * (body[1] - body[0] - 24));
    for (let j = 0; j < 24; j++) b[at + j] = Math.floor(chance() * 256);
    const r = await read([F(b, 'ensdf_250803.zip')]);
    if (typeof r !== 'string') asWhole++;
  }
  check('of 300 zips with 24 bytes changed by chance none is read as if whole', asWhole, 0);

  /* ---------------------------------------------------------------- 5 */
  let seen = 0, left = false;
  const files = Array.from({ length: 6 }, (_, i) => F(TEXT, `ensdf.00${i + 1}`));
  const stopped = await readFiles(files, () => { seen++; if (seen === 2) left = true; }, { stopped: () => left }).then(() => 'read to its end', (e) => e.name);
  check('a reading nobody waits for ends at the next file', [stopped, seen], ['AbortError', 2]);

  console.log(`\n${checks - failures.length} of ${checks} checks pass`);
  if (failures.length) {
    console.log('FAILED:\n  ' + failures.join('\n  '));
    process.exitCode = 1;
  }
})();

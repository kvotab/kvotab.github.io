#!/usr/bin/env node
/* The text of a file, and whose text it is (rtm/js/rtm-files.js): the same words written in UTF-8, in UTF-16 with its mark
   and in Windows-1252 come out the same; what is no text is refused with what it is, and what is too large before it is
   read; PHREEQC's inputs and databases are known for what they are, the page's models, skbrtm's databases and people's
   notes never taken for them, over every text in the repository. */
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const F = require(path.join(root, 'rtm/js/rtm-files.js'));
require(path.join(root, 'facsimile/js/facsimile-model.js'));
const Import = require(path.join(root, 'rtm/js/rtm-import.js'));
const Library = require(path.join(root, 'rtm/js/rtm-library.js'));

let checks = 0;
const failed = [];
function check(label, got, want = true) {
  checks += 1;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failed.push(label);
}
const bytes = (...parts) => new Uint8Array(Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p)))));
const refusal = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
/** A File as a browser gives one: its name, its size, its bytes. */
const file = (name, data, size = data.length) => ({ name, size, asked: 0, async arrayBuffer() { this.asked += 1; return data.buffer.slice(data.byteOffset, data.byteOffset + data.length); } });

(async () => {
  console.log('--- the same text, however it is written ---');
  const TEXT = '# vid Åspö, 15 °C, 3 µmol/L\r\n<SPECIES>\r\nA 1\r\n';
  const utf16 = (s, big) => { const b = Buffer.from(`\ufeff${s}`, 'utf16le'); if (big) b.swap16(); return new Uint8Array(b); };
  check('UTF-8', F.decode(new Uint8Array(Buffer.from(TEXT)), 'a.rtm'), { text: TEXT, older: false });
  check('  with its mark, which is no letter of the text', F.decode(bytes([0xef, 0xbb, 0xbf], Buffer.from(TEXT)), 'a.rtm'), { text: TEXT, older: false });
  check('UTF-16, the low byte first, as Excel\'s Unicode text', F.decode(utf16(TEXT), 'a.txt'), { text: TEXT, older: false });
  check('  and the high byte first', F.decode(utf16(TEXT, true), 'a.txt'), { text: TEXT, older: false });
  check('Windows-1252, which older programs write, and it is known to have been', F.decode(bytes(TEXT), 'a.rtm'), { text: TEXT, older: true });
  // Quotes, a dash and a euro have places there that no other coding of the kind gives them.
  check('  its quotes, dash and euro too', F.decode(bytes('A ', [0x93, 0x31, 0x94, 0x96, 0x80]), 'a.txt').text, 'A “1”–€');
  check('  what is said of it, by its name', F.olderSaid(['old.rtm']),
    'old.rtm is not UTF-8, so it was read as Windows-1252, as older programs write a text: look at its special letters.');
  check('  and of several', F.olderSaid(['a', 'b', 'c']),
    '3 of the files are not UTF-8, so they were read as Windows-1252, as older programs write a text: look at their special letters.');
  check('letters that stand in comments alone, as in PHREEQC\'s own databases', [F.inComments('Ca 1 # 25 °C\n# µ\n'), F.inComments('Å 1 # 25 °C'), F.inComments('Ca 1')], [true, false, true]);
  check('nothing at all is an empty text', F.decode(new Uint8Array(0), 'empty.rtm'), { text: '', older: false });

  console.log('\n--- what is no text ---');
  const START = { 'a PDF': '%PDF-1.7\n1 0 obj', 'a .zip, or a document of Word’s or Excel’s, which is one inside': 'PK\x03\x04\x14\x00',
    'a document of an older Word or Excel': '\xd0\xcf\x11\xe0\xa1\xb1', 'a picture (PNG)': '\x89PNG\r\n\x1a\n', 'a picture (JPEG)': '\xff\xd8\xff\xe0',
    'a picture (GIF)': 'GIF89a', 'an HDF5 file': '\x89HDF\r\n', 'a MATLAB file': 'MATLAB 5.0 MAT-file', 'a file packed by gzip': '\x1f\x8b\x08',
    'rich text (RTF), its letters among codes: save it as plain text first': '{\\rtf1\\ansi' };
  for (const [what, start] of Object.entries(START)) {
    check(`${what.split(':')[0]}, whatever it is called`, refusal(() => F.decode(bytes(start, 'xxxx'), 'a.rtm')), `a.rtm is no text, but ${what}.`);
  }
  const NOT = 'a.csv is no text, whatever its name says.';
  check('bytes with noughts among them, which no text has', refusal(() => F.decode(bytes('a,b\n1,2\n', [0, 1, 2]), 'a.csv')), NOT);
  // Packed data without a nought in it: every byte from 1 to 255, over and over.
  const packed = Uint8Array.from({ length: 4000 }, (_, i) => 1 + ((i * 7919) % 255));
  check('packed data that happens to have none', refusal(() => F.decode(packed, 'a.csv')), NOT);
  // The same behind the mark of UTF-16: a thirtieth of its pairs of bytes are halves of letters that have no other half.
  const marked = new Uint8Array(4002);
  marked.set([0xff, 0xfe]);
  let r = 1;
  for (let i = 2; i < marked.length; i++) { r = (r * 48271) % 2147483647; marked[i] = r & 255; }
  check('packed data that begins with the mark of UTF-16', refusal(() => F.decode(marked, 'a.csv')), NOT);
  check('  and one that is called a workbook', refusal(() => F.decode(marked, 'a.xlsx')), 'a.xlsx is neither a workbook nor a text, whatever its name says.');
  check('a text with a page end, a tab, an escape and the old mark of a file\'s end is one', refusal(() => F.decode(bytes('A\t1\f\n\x1b[0m\xe5\x1a'), 'a.txt')), '');

  console.log('\n--- the size ---');
  check('a size as a list of files has it', [1, 999, 1000, 340400, 999600, 1e6, 20e6, 20.46e6, 52428800, 1.5e9].map(F.sizeSaid),
    ['1 byte', '999 bytes', '1 kB', '340 kB', '1 MB', '1 MB', '20 MB', '20.5 MB', '52.4 MB', '1,500 MB']);
  const big = file('big.rtm', new Uint8Array(4), 52428800);
  let why = '';
  try { await F.read(big); } catch (e) { why = e.message; }
  check('one over the limit is refused with both sizes, before a byte of it is read', [why, big.asked], ['big.rtm is 52.4 MB, and a text of 20 MB at most is opened here.', 0]);
  why = '';
  try { await F.read(file('waters.csv', new Uint8Array(4), 300e6), { max: 250e6, what: 'a table' }); } catch (e) { why = e.message; }
  check('  in the words of what it was opened as', why, 'waters.csv is 300 MB, and a table of 250 MB at most is opened here.');
  const one = file('a.rtm', new Uint8Array(Buffer.from('A 1\n')));
  const { bytes: held, ...read } = await F.read(one);
  check('one within it is read', read, { text: 'A 1\n', older: false, date: null });
  check('  with its bytes as they are, and its date where the file has one', [[...held], (await F.read({ ...one, lastModified: 1700000000000 })).date], [[65, 32, 49, 10], 1700000000000]);
  why = '';
  try { await F.read({ name: 'gone.rtm', size: 4, async arrayBuffer() { throw new Error('A requested file could not be found.'); } }); } catch (e) { why = e.message; }
  check('one that cannot be read any more is said to be so, by name', why, 'gone.rtm could not be read: A requested file could not be found.');

  console.log('\n--- whose text ---');
  const dat = F.decode(new Uint8Array(fs.readFileSync(path.join(root, 'vendors/phreeqc/phreeqc.dat'))), 'phreeqc.dat');
  check('phreeqc.dat is a database', [F.phreeqcOf(dat.text), F.inComments(dat.text)], ['database', true]);
  const KINDS = [
    ['a water', 'SOLUTION 1\n  pH 7\n  Na 1\nEND\n', 'input'],
    ['  in small letters, one line', 'solution 1; temp 15; pH 7.4; units mmol/kgw; Na 50; end', 'input'],
    ['  after a title and comments', '# from the lab\n\nTITLE Well 3\nSOLUTION 1\n pe 4\n', 'input'],
    ['  a batch\'s, with {names} to fill in', '# Solids: Calcite\nSOLUTION 1\n units mol/kgw\n pH {pH}\n', 'input'],
    ['  what an input defines, and no more', 'PHASES\nMine\n NaCl = Na+ + Cl-\n -log_k 1.5\n', 'input'],
    ['  after a line that PHREEQC leaves out', 'Example 1\nSOLUTION 1\n pH 7\nEQUILIBRIUM_PHASES 1\n Calcite 0 1\nEND\n', 'input'],
    ['elements and species added to a database, with a water', 'SOLUTION_MASTER_SPECIES\nH H+ -1 H 1.008\nO H2O 0 O 16\nSOLUTION 1\n pH 7\n', 'input'],
    ['a note that starts with a word of PHREEQC\'s', 'Solution chemistry of uranium\n\nThe water has pH 7 at 15 degrees.\nUse with care.\n', null],
    ['a list of things to do', 'Mix the two waters\nPrint the report\nSave it\nEnd of the month: send it\n', null],
    ['a licence', `Use of the Software is at your own risk.\n${'TITLE and mix\nEND OF TERMS AND CONDITIONS\n'.repeat(3)}`, null],
    ['  what an input uses again, and an END that says of what', 'USE solution 1\nUSE exchange 1\nREACTION 1\n NaCl 1\n 1 mmol\nEND of the first\n', 'input'],
    ['a model of the page\'s', '<SETTINGS>\nMODE = batch\n\n<SPECIES>\nA 1\n', null],
    ['  one with no species yet', '# to come\n<SETTINGS>\nTEND = 10\n', null],
    ['  one that is no more than its reactions', 'A + B => C, k = 1\n', null],
    ['one of skbrtm\'s databases', 'SOLUTION ; Groundwater\nspecies ; Na+\nconcentration ; 1\n', null],
    ['nothing', '', null], ['one word of PHREEQC\'s', 'SOLUTION', null], ['a table', 'pH,Na,Cl\n7,1,1\n', null],
  ];
  for (const [what, text, want] of KINDS) check(what, F.phreeqcOf(text), want);
  // The page's own, and every text of the repository's: PHREEQC's are its database, and scripts that hold inputs of its.
  const { RTM_EXAMPLES } = require(path.join(root, 'rtm/js/rtm-examples.js'));
  const texts = RTM_EXAMPLES.map((e) => e.text);
  check(`none of the page's ${texts.length} examples is taken for PHREEQC's`, [texts.length > 30, texts.filter((t) => F.phreeqcOf(t) !== null).length], [true, 0]);
  const others = [];
  let seen = 0;
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      // (what a tool has put into a folder of its own, such as .vscode-test, is not the repository's)
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!/\.(md|txt|in|csv|dat|rtm|fac|bib)$/i.test(e.name)) continue;
      let t;
      try { t = F.decode(new Uint8Array(fs.readFileSync(p)), e.name).text; } catch (err) { continue; }
      seen += 1;
      const kind = F.phreeqcOf(t);
      if (kind && !Library.isModel(t) && !Import.isDatabase(t)) others.push(`${path.relative(root, p)}: ${kind}`);
    }
  };
  walk(root);
  check(`nor any other text there is (${seen})`, [seen > 50, others], [true, ['vendors/phreeqc/phreeqc.dat: database']]);

  console.log('\n--- an input in a model text ---');
  const input = 'SOLUTION 1\n pH 7\n Na 1\nEND\n';
  check('alone, it is all of it', F.inputIn(input), input);
  check('pasted under a model text, it is the part from its first keyword', F.inputIn(`<SPECIES>\nA 1\n\n${input}`), input);
  check('pasted over one, the part before the next section, and before the comments that head it', [F.inputIn(`${input}<SPECIES>\nA 1\n`), F.inputIn(`${input}\n# a model\n<SPECIES>\nA 1\n`)], [input, input]);
  check('a model text without one is given as it is', F.inputIn('<SPECIES>\nA 1\n'), '<SPECIES>\nA 1\n');

  console.log(`\n${checks - failed.length} of ${checks} checks passed`);
  if (failed.length) { console.log(`FAILED: ${failed.join('; ')}`); process.exitCode = 1; }
})();

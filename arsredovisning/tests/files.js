#!/usr/bin/env node
/* The files test-ui.py gives the page: books as an accounting program exports
   them, last year's annual report in the three formats the page reads, drafts,
   documents with faults, and files that are none of these. All are made from
   the companies of books.js, which do not exist.

       node arsredovisning/tests/files.js <folder>

   With them go the documents the page should write from the same books and the
   same texts, written here by the page's rule files without the page
   (expected-*.xhtml), and fields.json, what the test types. The three documents
   are also what a validator is asked about: README.md says how. */
'use strict';

const fs = require('fs');
const path = require('path');

const { BYGG: B, MODELL: M, EXPORT: X } = require('./load.js');
const { Books, cp437, consultant, workshop, newcomer } = require('./books.js');
const { FIELDS, WORKSHOP, EVERYTHING, NEWCOMER, PEOPLE } = require('./fields.js');

const folder = process.argv[2];
if (!folder) {
  console.error('usage: node arsredovisning/tests/files.js <folder>');
  process.exit(2);
}
fs.mkdirSync(folder, { recursive: true });
const write = (name, data) => fs.writeFileSync(path.join(folder, name), data);
const blob = async (b) => Buffer.from(await b.arrayBuffer());

const read = (sie) => B.parseSie(B.decodeSie(cp437(sie)).text);
const document = (sie, fields, people = PEOPLE, own) => B.buildIxbrl(M.modell(M.rakna(read(sie), own), fields, people));

(async () => {
  // ── Books ─────────────────────────────────────────────────────────────────
  const books = consultant();
  const of = { 'consultant.se': books.sie(), 'consultant-older.se': books.sie({ last: 1 }), 'consultant-last.se': books.sie({ years: 3, last: 2 }),
    'workshop.se': workshop().sie(), 'newcomer.se': newcomer().sie() };

  /* The consultant under another name since the last export; and another company with the same years and the same numbers. */
  const known = ['Exempelkonsult i Uppsala AB', '559999-9983'];
  const called = (name, number) => books.sie().replace(`#FNAMN "${known[0]}"`, `#FNAMN "${name}"`).replace(`#ORGNR ${known[1]}`, `#ORGNR ${number}`);
  of['consultant-renamed.se'] = called('Exempelkonsult i Knivsta AB', known[1]);
  of['neighbour.se'] = called('Granne i Exempelby AB', '559666-6668');

  /* Two companies whose program left their numbers out: only their names tell them apart. */
  const numberless = (text) => text.replace(/^#ORGNR .*\r?\n/m, '');
  of['consultant-numberless.se'] = numberless(books.sie());
  of['neighbour-numberless.se'] = numberless(of['neighbour.se']);

  /* The consultant again after another invoice of 10 000 kronor. */
  const later = consultant();
  later.book('2026-06-30', 'Efterfakturering', [1510, 10000], [3041, -10000]);
  later.book('2026-06-30', 'Årets resultat, rättat', [8999, 10000], [2099, -10000]);
  of['consultant-changed.se'] = later.sie();
  /* And the workshop after buying something more. */
  const more = workshop();
  more.book('2025-12-30', 'Verktyg till svarven', [1210, 10000], [1930, -10000]);
  of['workshop-changed.se'] = more.sie();

  /* An account that no item of a limited company's report takes, one whose item is the page's own suggestion and one whose
     item is from BAS's table for the tax return, and one with a name that a spreadsheet would work out. */
  const odd = new Books('Udda i Exempelby AB', '559777-7772', ['#FTYP AB']);
  odd.accounts({ 1930: 'Företagskonto', 2081: 'Aktiekapital', 2999: 'OBS-konto', 3041: '=1+1', 2050: 'Eget konto', 2200: 'Avsatt för garantier', 2870: 'Skuld till intressebolag' });
  odd.year('2025-01-01', '2025-12-31');
  odd.book('2025-01-01', 'Aktiekapital', [1930, 25000], [2081, -25000]);
  odd.book('2025-06-30', 'Försäljning', [1930, 40000], [3041, -40000]);
  odd.book('2025-06-30', 'Oklart', [2050, -1200], [1930, 1200]);
  odd.book('2025-06-30', 'Garantier och lån', [1930, 3000], [2200, -1000], [2870, -2000]);
  of['odd.se'] = odd.sie();

  for (const [name, text] of Object.entries(of)) write(name, cp437(text));
  /* Only the vouchers, as a SIE file of type 4i has them. */
  write('vouchers-only.se', cp437(['#FLAGGA 0', '#SIETYP 4', '#FNAMN "Exempelkonsult i Uppsala AB"', '#ORGNR 559999-9983', '#RAR 0 20250701 20260630',
    '#VER A 1 20250701 "Hyra"', '{', '#TRANS 5010 {} 100', '#TRANS 1930 {} -100', '}', ''].join('\r\n')));

  const head = ['Exempelkonsult i Uppsala AB', '559999-9983', 'Avser perioden 2025-07-01 - 2026-06-30', 'Period fg år: 2024-07-01 - 2025-06-30'];
  write('balance.csv', '\ufeff' + ['Balansräkning', ...head, '1930 Företagskonto;50 000,00;500,25;50 500,25;50 000,00',
    '2081 Aktiekapital;-50 000,00;0,00;-50 000,00;-50 000,00', '2099 Årets resultat;0,00;-500,25;-500,25;0,00'].join('\r\n'));
  write('result.csv', '\ufeff' + ['Resultaträkning', ...head, '3041 Försäljning;900,25;800,00;900,25;800,00', '5010 Lokalhyra;-400,00;-800,00;-400,00;-800,00'].join('\r\n'));
  /* The income statement once more, after the rent has been moved to an account of its own. */
  write('result-later.csv', '\ufeff' + ['Resultaträkning', ...head, '3041 Försäljning;900,25;800,00;900,25;800,00', '5020 El för belysning;-400,00;-800,00;-400,00;-800,00'].join('\r\n'));
  write('letter.txt', 'Hej!\r\n\r\nBokföringen kommer nästa vecka.\r\n');

  // ── What the page should write ────────────────────────────────────────────
  write('expected-consultant.xhtml', document(books.sie({ years: 4 }), FIELDS));
  write('expected-workshop.xhtml', document(workshop().sie(), EVERYTHING));
  write('expected-newcomer.xhtml', document(newcomer().sie(), NEWCOMER));
  write('fields.json', JSON.stringify({ consultant: FIELDS, workshop: WORKSHOP, newcomer: NEWCOMER, people: PEOPLE }, null, 1));

  // ── Last year's report, as that year's page would have written it ─────────
  const LAST = { ...FIELDS, 'bygg-ar-from': '2024-07-01', 'bygg-ar-tom': '2025-06-30', 'bygg-fg-from': '2023-07-01', 'bygg-fg-tom': '2024-06-30',
    'bygg-ar2-from': '2022-07-01', 'bygg-ar2-tom': '2023-06-30', 'bygg-ar2-netto': '812', 'bygg-ar2-resultat': '291', 'bygg-ar2-soliditet': '89,2',
    ...Object.fromEntries(['from', 'tom', 'netto', 'resultat', 'soliditet'].map((part) => [`bygg-ar3-${part}`, ''])),
    'bygg-verksamhet': 'Bolaget säljer konsulttjänster i Uppsala.', 'bygg-anstallda': '2', 'bygg-anstallda-fg': '1', 'bygg-disp-utdelning': '', 'bygg-yttrande': '',
    'bygg-datum': '2025-10-03', 'bygg-intyg-arsstamma': '2025-10-20' };
  const last = document(books.sie({ years: 3, last: 2 }), LAST);
  write('last-year.xhtml', last);
  const blocks = X.blocksFromIxbrl(last);
  write('last-year.docx', await blob(await X.buildDocx(blocks)));
  write('last-year.pdf', await blob(X.buildPdf(blocks)));
  /** A document with pieces of it changed. Each piece must be there. */
  const changed = (whole, ...changes) => changes.reduce((text, [from, to]) => {
    const now = text.replace(from, to);
    if (now === text) throw new Error(`nothing in the document is ${from}`);
    return now;
  }, whole);
  /* The amount of an item, in whichever order its tag has its attributes. */
  const amount = (name, context) => new RegExp(`(<ix:nonFraction(?=[^>]*name="[\\w-]+:${name}")(?=[^>]*contextRef="${context}")[^>]*>)([^<]*)(<)`, 'g');
  /* The same report with another amount in the bank. */
  write('last-year-differs.xhtml', changed(last, [amount('KassaBank', 'balans0'), '$1123\u00a0456$3']));
  /* And with markup written as text in what it says, as somebody could to have it run on another's page. It begins with
     what would end a field's value, so that it is markup there too if it is not made text. */
  const mark = '"><img src=x onerror="window.__ran=4">';
  const asText = mark.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  write('last-year-markup.xhtml', changed(last, ['Bolaget säljer konsulttjänster i Uppsala.', `Bolaget säljer ${asText} i Uppsala.`]));

  // ── Documents for part B ──────────────────────────────────────────────────
  const whole = fs.readFileSync(path.join(folder, 'expected-consultant.xhtml'), 'utf8');
  write('faulty.xhtml', changed(whole, [amount('KassaBank', 'balans0'), '$11$3'], [/559999-9983<\/ix:nonNumeric>/, '559999-9991</ix:nonNumeric>'],
    ['Jag intygar att resultaträkningen', 'Jag intyger att resultaträkningen']));
  /* What a document from somebody unknown could try: to run a script, to fetch, and to have the page run what it says.
     Nothing answers at the port of the addresses, so what is asked for is asked for in vain. */
  write('hostile.xhtml', changed(whole, [/(name="[\w-]+:ForetagetsNamn"[^>]*>)[^<]*</, `$1${asText}<`], ['Bolaget säljer konsulttjänster.', `Bolaget säljer ${asText}.`], ['<body>', '<body onload="parent.__ran = 1"><script>parent.__ran = 2</script><img src="http://127.0.0.1:9/fetched.png" alt="" onerror="parent.__ran = 3"/>'
    + '<iframe src="http://127.0.0.1:9/framed.html"></iframe><p style="background: url(http://127.0.0.1:9/styled.png)">Hej</p>'],
    ['<head>', '<head><link rel="stylesheet" href="http://127.0.0.1:9/linked.css"/>']));
  write('not-xhtml.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml"><body><p>Hej</body></html>');
  const zip = (...files) => Buffer.from(X.zipStore(files.map(([name, text]) => ({ name, data: Buffer.from(text) }))));
  const small = '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Om</title></head><body><p>Hej</p></body></html>';
  write('document.zip', zip(['__MACOSX/._arsredovisning.xhtml', 'x'], ['info.txt', 'Hej'], ['om.html', small], ['arsredovisning.xhtml', whole], ['version.html', small]));
  write('nothing.zip', zip(['info.txt', 'Hej']));

  // ── Drafts ────────────────────────────────────────────────────────────────
  const kept = (sie) => {
    const book = read(sie);
    const lists = Object.fromEntries(['kontonamn', 'ib', 'ub', 'ubFg', 'res', 'resFg'].map((name) => [name, [...book[name]]]));
    return { ...book, ...lists, aldre: book.aldre.map((year) => ({ ...year, ub: [...year.ub], res: [...year.res] })) };
  };
  /* As the page's first version kept its only one: every field of the page in
     it, part B's too, no word of where a text came from. */
  const book = kept(books.sie());
  write('first-version.json', JSON.stringify({ version: 1, sparat: '2026-11-30T09:15:00.000Z', foretag: 'Exempelkonsult i Uppsala AB', rakenskapsar: '2026-06-30',
    falt: { orgnr: '5599999983', typ: 'arsredovisning_komplett', 'bygg-orgnr': '559999-9983', 'bygg-foretagsnamn': 'Exempelkonsult i Uppsala AB', 'bygg-sate': 'Uppsala',
      'bygg-verksamhet': 'Text ur ett gammalt utkast.', 'bygg-principer': 'Årsredovisningen är upprättad i enlighet med årsredovisningslagen och BFNAR 2016:10 Årsredovisning i mindre företag.' },
    personer: [{ tilltalsnamn: 'Kim', efternamn: 'Ek', roll: 'Styrelseledamot' }], bok: { book, koppling: [['6530', 'OvrigaRorelsekostnader']] } }));
  write('wrong.json', '{"version": 7, "falt": {}}');
  write('broken.json', '{"version": 2, ');
  /* Markup in every place a draft has a text. */
  const hostile = { ...book, foretagsnamn: mark, kalla: mark, program: mark, varningar: [mark], kontonamn: book.kontonamn.map(([account]) => [account, mark]) };
  write('hostile.json', JSON.stringify({ version: 2, sparat: '2026-12-01T09:00:00.000Z', foretag: mark, orgnr: '559999-9983', rakenskapsar: '2026-06-30', kallor: { 'bygg-sate': mark },
    falt: { 'bygg-sate': mark, 'bygg-foretagsnamn': mark }, personer: [{ tilltalsnamn: mark, efternamn: mark, roll: mark, datum: '' }],
    bok: { book: hostile, koppling: [['6530', mark], [mark, mark]], egnaRader: [{ nyckel: mark, celler: { [mark]: mark } }], egnaNoter: { [mark]: { [mark]: { ib: mark, rorelser: { [mark]: mark } } } },
      minne: { 'bygg-avskr-ar-InventarierVerktygInstallationer': mark, [mark]: mark } } }));
})();

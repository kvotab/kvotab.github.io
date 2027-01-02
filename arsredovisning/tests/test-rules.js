#!/usr/bin/env node
/* ==========================================================================
   ARSREDOVISNING.HTML, THE RULES

   From an accounting program's file to the annual report, with no browser: how
   the file is read, where each account goes, that the statements add up in
   whole kronor, the notes, the change in equity, what is missing and what is
   worth a look, and the iXBRL document itself.

   The books are made up (books.js), kept with vouchers so that they always add
   up. Where a rule can be worked out a second way it is, here, and the rules
   that must hold whatever the numbers are tried on some hundred random
   companies. What the document says is read back out of its text.

       node arsredovisning/tests/test-rules.js [--verbose]

   Exit status is 0 when every check passes.
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');

const { TAXONOMI: T, BYGG: B, NOTER: N, MODELL: M, RAD: R } = require('./load.js');
const { Books, cp437, consultant, workshop, newcomer } = require('./books.js');
const { FIELDS, WORKSHOP, NEWCOMER, PEOPLE } = require('./fields.js');

const { check, same, section, text, plain, done } = require('./check.js');

const read = (books, opts) => B.parseSie(B.decodeSie(cp437(books.sie(opts))).text);
const lines = (...rows) => B.parseSie(rows.join('\n'));

/* ======================================================================
   1. Numbers
   ====================================================================== */
section('numbers');

for (const [typed, want] of [
  ['1 234 567', 1234567], ['1234567,50 kr', 1234567.5], ['\u221212', -12], ['1.234.567', 1234567], ['12.500', 12500], ['12.5', 12.5],
  ['0.500', 0.5], ['1.234,56', 1234.56], ['1,234.56', 1234.56], ['1\u00a0000', 1000], [',5', 0.5], ['33,7 %', 33.7], ['100:-', 100], ['100,-', 100], ['5 SEK', 5],
  ['-3', -3], ['+3', 3],
]) same(`"${plain(typed)}" typed is ${want}`, B.tal(typed), want);
same('nothing typed is no number at all, and not zero; nor is a dash, as in a table', ['', '  ', null, 'kr', '-', '\u2013', '\u2212 '].map((t) => B.tal(t) === undefined), Array(7).fill(true));
check('what is no number says so and is not zero', ['abc', '12a', '1,2,3', '12.34.5', '--3', '1 2.3.4', ','].every((s) => Number.isNaN(B.tal(s))),
  ['abc', '12a', '1,2,3', '12.34.5', '--3', '1 2.3.4', ','].filter((s) => !Number.isNaN(B.tal(s))).join(' | '));
same('half a krona rounds up, below nought too', [50, 49, -50, -51, 150, -150, 0].map(B.helKrona), [1, 0, 0, -1, 2, -1, 0]);
check('and nought has no sign', Object.is(B.helKrona(-50), 0) && Object.is(B.helKrona(-1), 0));
same('kronor to öre, exactly where the sum of the numbers is not', [B.ore(0.1 + 0.2), B.ore('12.30'), B.ore(1.005), B.ore(undefined), B.ore(-0.29 * 3)], [30, 1230, 101, 0, -87]
  .map((v, i) => (i === 2 ? Math.round(1.005 * 100) : v)));
same('an amount in the document: groups of three with a hard space, a comma, no sign', [B.belopp(1234567), B.belopp(-950), B.belopp(66.666, 2), B.belopp(1.5, 'efter behov'), B.belopp(2, 'efter behov'), B.belopp(0)],
  ['1\u00a0234\u00a0567', '950', '66,67', '1,5', '2', '0']);
same('an organisation number is written with its hyphen, whichever way it came', ['5599999983', '165599999983', '559999-9983', ' 559999 9983', '55999'].map(B.orgnummer),
  ['559999-9983', '559999-9983', '559999-9983', '559999-9983', '55999']);
check('the check digit: right in the made-up companies, wrong one off', R.luhn('559999-9983') && R.luhn('5599999991') && R.luhn('16559888-8880') && !R.luhn('559999-9984') && !R.luhn('559999-998'));

/* ======================================================================
   2. The accounting program's file
   ====================================================================== */
section('the file');

{
  const swedish = 'Åkeri i Öregrund AB, café';
  const of = (bytes) => { const r = B.decodeSie(bytes); return [r.text, r.encoding]; };
  same('PC8, as SIE says', of(cp437(swedish)), [swedish, 'CP437 (PC8)']);
  same('Windows-1252, as some programs write', of(Uint8Array.from(Buffer.from(swedish, 'latin1'))), [swedish, 'Windows-1252']);
  same('UTF-8', of(new TextEncoder().encode(swedish)), [swedish, 'UTF-8']);
  same('the last byte of PC8 is a hard space, not one short of the table', B.decodeSie(Uint8Array.from([0x86, 0xff])).text, 'å\u00a0');
  const long = 'å'.repeat(20000);
  check('a long file whole, past the pieces it is read in', B.decodeSie(cp437(long)).text === long);
}
same('a line in fields: quotes, an escaped quote, a backslash that is only that, an empty field, an object list',
  B.sieFields('#TRANS 1930 {1 "a b" 6 "x}"} -12.50 "" "He said \\"yes\\"" C:\\temp'),
  ['#TRANS', '1930', '{1 "a b" 6 "x}"}', '-12.50', '', 'He said "yes"', 'C:\\temp']);

{
  const books = consultant();
  const book = read(books, { years: 4 });
  const [y2, y1, now] = [books.years[1], books.years[2], books.years[3]];
  const kr = (map) => [...map].map(([k, v]) => [k, v / 100]).sort();
  const sorted = (map) => [...map].sort();
  same('who and when', [book.foretagsnamn, book.orgnr, book.program, book.rakenskapsar, book.foregaende],
    ['Exempelkonsult i Uppsala AB', '559999-9983', 'Exempelprogrammet 1.0', { from: '2025-07-01', tom: '2026-06-30' }, { from: '2024-07-01', tom: '2025-06-30' }]);
  same('the closing balances are the books\' own', sorted(book.ub), kr(books.closing(now)));
  same('the results too', sorted(book.res), kr(books.result(now)));
  same('last year\'s', [sorted(book.ubFg), sorted(book.resFg)], [kr(books.closing(y1)), kr(books.result(y1))]);
  same('and the two years before, newest first', book.aldre.map((y) => [y.from, y.tom, sorted(y.ub)]),
    [[y2.from, y2.to, kr(books.closing(y2))], [books.years[0].from, books.years[0].to, kr(books.closing(books.years[0]))]]);
  same('of the vouchers only those of fixed assets are kept, and of them only those rows', book.verifikationer.map((v) => [v.text, v.rader]),
    [['Dator', [['1220', 31990.4]]], ['Avskrivningar', [['1229', -23678.08]]]]);
  same('nothing to warn of', book.varningar, []);
}
{
  const only = lines('#RAR 0 20250101 20251231', '#ORGNR 5599999991', '#FNAMN X', '#KONTO 1930 Bank', '#IB 0 1930 100', '#UB 0 1930 150', '#RES 0 3041 -50');
  same('a file of one year: last year\'s closing is this year\'s opening', [only.foregaende, only.ubFg.get('1930')], [null, 100]);
  const warned = (...rows) => lines(...rows).varningar.map(plain).join(' ');
  check('no year, number, balances or results: each said', ['#RAR 0', '#ORGNR', '#UB', '#RES'].every((tag) => warned('#FNAMN X').includes(tag)), warned('#FNAMN X'));
  check('a trading partnership is said to be none of the page\'s', warned('#FTYP HB').includes('HB') && !warned('#FTYP AB').includes('AB'));
  check('another currency too', warned('#VALUTA EUR').includes('EUR') && !/svenska kronor/.test(warned('#VALUTA SEK')));
  check('a file that ends before the year does', /2025-10-31/.test(warned('#RAR 0 20250101 20251231', '#OMFATTN 20251031')) && !/omfattar/.test(warned('#RAR 0 20250101 20251231', '#OMFATTN 20251231')));
  const vouchers = lines('#RAR 0 20250101 20251231', '#VER A 1 20250301 "Köp"', '{', '#TRANS 1220 {} 100', '#RTRANS 1220 {} 7', '#BTRANS 1220 {} 9', '#TRANS 1220 {1 "x"} 5', '#TRANS 1220 3', '#TRANS 1930 {} -108', '}',
    '#VER A 2 20240301 "Året före"', '{', '#TRANS 1220 {} 1', '}', '#VER A 3 20260101 "Året efter"', '{', '#TRANS 1220 {} 1', '}');
  same('of a voucher only #TRANS counts, with an object, an empty list of them or none, and only this year\'s vouchers', vouchers.verifikationer.map((v) => v.rader), [[['1220', 100], ['1220', 5], ['1220', 3]]]);
  same('a balance that is no number is left out', [...lines('#RAR 0 20250101 20251231', '#UB 0 1930 abc', '#UB 0 1931 ""', '#UB 0 1932 5').ub], [['1932', 5]]);
  const comma = lines('#RAR 0 20250101 20251231', '#IB 0 1220 1000,25', '#UB 0 1220 1500,75', '#UB 0 1930 "-1 234,50"', '#UB 0 1510 12.500', '#RES 0 3041 -99,90', '#VER A 1 20250301 "Köp"', '{', '#TRANS 1220 {} 500,50', '#TRANS 1930 {} -500,50', '}');
  same('an amount with a decimal comma is read, and a point is always the decimal point', [[...comma.ib], [...comma.ub], [...comma.res], comma.verifikationer.map((v) => v.rader)],
    [[['1220', 1000.25]], [['1220', 1500.75], ['1930', -1234.5], ['1510', 12.5]], [['3041', -99.9]], [[['1220', 500.5]]]]);
  const unread = (...rows) => lines('#RAR 0 20250101 20251231', '#ORGNR 5599999991', '#UB 0 1932 5', '#RES 0 3041 -5', ...rows).varningar.map(plain);
  same('a row whose amount cannot be read is said to be left out, with the row; one of a voucher only where its account is kept', [unread('#UB 0 1930 12x'), unread('#UB 0 1930', '#IB 0 1510 x', '#RES -1 3041 y', '#UB 0 1940 z'),
    unread('#VER A 1 20250301 "Köp"', '{', '#TRANS 1220 {} x', '#TRANS 1930 {} x', '}'), unread()],
  [['En rad har ett belopp som inte går att läsa, och är inte med: #UB 0 1930 12x.'], ['4 rader har belopp som inte går att läsa, och är inte med: #UB 0 1930 och #IB 0 1510 x och #RES -1 3041 y med flera.'],
    ['En rad har ett belopp som inte går att läsa, och är inte med: #TRANS 1220 {} x.'], []]);
}
{
  const head = ['Exempelkonsult i Uppsala AB', '559999-9983', 'Avser perioden 2025-07-01 - 2026-06-30', 'Period fg år: 2024-07-01 - 2025-06-30'];
  const balance = ['\ufeffBalansräkning', ...head, '1930 Företagskonto;1 000,50;500,00;1 500,50;1 000,50', '2081 Aktiekapital;-50 000,00;0,00;-50 000,00;-50 000,00', 'Summa;1;2;3;4'].join('\r\n');
  const result = ['Resultaträkning', ...head, '3041 Försäljning;900,25;800,00;900,25;800,00', '5010 Lokalhyra;-400,00;-300,00;-400,00;-300,00'].join('\r\n');
  const one = B.parseSpirisCsv(balance);
  const two = B.parseSpirisCsv(result, one);
  same('Spiris\'s two halves make one book', [two.foretagsnamn, two.orgnr, two.rakenskapsar, two.foregaende, [...two.ub], [...two.ubFg], [...two.ib]],
    ['Exempelkonsult i Uppsala AB', '559999-9983', { from: '2025-07-01', tom: '2026-06-30' }, { from: '2024-07-01', tom: '2025-06-30' },
      [['1930', 1500.5], ['2081', -50000]], [['1930', 1000.5], ['2081', -50000]], [['1930', 1000.5], ['2081', -50000]]]);
  same('its results are turned to SIE\'s signs, where an income is negative', [[...two.res], [...two.resFg]], [[['3041', -900.25], ['5010', 400]], [['3041', -800], ['5010', 300]]]);
  const kept = JSON.stringify([[...two.ub], [...two.ubFg], [...two.ib], [...two.res], [...two.resFg]]);
  const again = B.parseSpirisCsv(['Balansräkning', ...head, '1920 Plusgiro;0,00;700,00;700,00;0,00', '2081 Aktiekapital;-50 000,00;0,00;-50 000,00;-50 000,00'].join('\r\n'), two);
  same('one half read again takes the place of that half: an account that is gone is gone, and the other half is as it was', [[...again.ub], [...again.ubFg], [...again.ib], [...again.res], [...again.resFg]],
    [[['1920', 700], ['2081', -50000]], [['1920', 0], ['2081', -50000]], [['1920', 0], ['2081', -50000]], [...two.res], [...two.resFg]].map((l) => l.map((r) => [...r])));
  same('  and the book it was read into is not touched', JSON.stringify([[...two.ub], [...two.ubFg], [...two.ib], [...two.res], [...two.resFg]]), kept);
  const cost = B.parseSpirisCsv(['Resultaträkning', ...head, '3041 Försäljning;900,25;800,00;900,25;800,00'].join('\r\n'), two);
  same('  the income statement\'s half too', [[...cost.res], [...cost.ub]], [[['3041', -900.25]], [...two.ub]]);
}
{
  const books = consultant();
  const newer = read(books, { years: 2 });
  const older = read(books, { years: 2, last: 1 });
  const { book, text: said, annat } = B.laggSamman(newer, older);
  same('a file from two years back fills in the years before', [annat, book.rakenskapsar.tom, book.foregaende.tom, book.aldre.map((y) => y.tom)], [false, '2026-06-30', '2025-06-30', ['2024-06-30', '2023-06-30']]);
  check('and it is said which', /2024-06-30/.test(said) && /2023-06-30/.test(said), said);
  const turned = B.laggSamman(read(books, { years: 2, last: 1 }), read(books, { years: 2 })).book;
  same('the same whichever file came first', [turned.rakenskapsar.tom, turned.aldre.map((y) => y.tom)], ['2026-06-30', ['2024-06-30', '2023-06-30']]);
  const again = B.laggSamman(B.laggSamman(read(books, { years: 2 }), read(books, { years: 2, last: 1 })).book, read(books, { years: 2 }));
  same('a new export of the same year keeps the years it lacks', [again.annat, again.text, again.book.aldre.map((y) => y.tom)], [false, '', ['2024-06-30', '2023-06-30']]);
  const year = (last) => read(books, { years: 1, last });
  same('and years that come one at a time, the oldest first, stand newest first', B.laggSamman(B.laggSamman(read(books), year(0)).book, year(1)).book.aldre.map((y) => y.tom), ['2024-06-30', '2023-06-30']);
  check('another company\'s file is not mixed in', B.laggSamman(read(consultant()), read(workshop())).annat === true);
}
{
  /* An account that was moved to another before the newer file was written: the newer file's last year is whole without it. */
  const rows = (year, tom, ...more) => lines(`#RAR 0 ${year}0101 ${year}1231`, `#RAR -1 ${year - 1}0101 ${year - 1}1231`, '#ORGNR 5599999991', '#FNAMN X', ...more);
  const older = () => rows(2024, 0, '#UB 0 1510 900', '#UB 0 1930 100', '#UB 0 2081 -1000', '#RES 0 3041 -50', '#UB -1 1930 1000', '#UB -1 2081 -1000', '#RES -1 3041 -40');
  const newer = (...more) => rows(2025, 0, '#UB 0 1511 900', '#UB 0 1930 100', '#UB 0 2081 -1000', '#RES 0 3041 -60', ...more);
  const last = ['#UB -1 1511 900', '#UB -1 1930 100', '#UB -1 2081 -1000'];
  const sorted = (map) => [...map].sort();
  const whole = B.laggSamman(newer(...last), older()).book;
  same('the newer file\'s last year is its own: an account only the older file has is not added to it', [sorted(whole.ubFg), [...whole.ubFg.values()].reduce((a, b) => a + b, 0)], [[['1511', 900], ['1930', 100], ['2081', -1000]], 0]);
  same('  what it lacks altogether is still fetched: that year\'s results, and the year before', [sorted(whole.resFg), whole.aldre.map((y) => y.tom)], [[['3041', -50]], ['2023-12-31']]);
  const bare = B.laggSamman(newer(), older());
  same('a newer file with neither opening balances nor last year\'s has both from the older one, so that no account is said to have changed between them', [sorted(bare.book.ubFg), sorted(bare.book.ib)], Array(2).fill([['1510', 900], ['1930', 100], ['2081', -1000]]));
  check('  and it is said that the year was fetched', /2024-12-31/.test(bare.text), bare.text);
  const [a, b] = [newer(), older()];
  const before = JSON.stringify([a, b].map((x) => [[...x.ubFg], [...x.ib], [...x.resFg], x.aldre.length, x.kontonamn.size]));
  B.laggSamman(a, b);
  same('the two books put together are as they were', JSON.stringify([a, b].map((x) => [[...x.ubFg], [...x.ib], [...x.resFg], x.aldre.length, x.kontonamn.size])), before);
}
{
  const who = (foretagsnamn, orgnr = '') => ({ foretagsnamn, orgnr });
  same('two books are of one company by their numbers, and by their names where a number is missing', [
    B.sammaBolag(who('A AB', '559999-9983'), who('B AB', '5599999983')), B.sammaBolag(who('A AB', '559999-9983'), who('A AB', '559999-9991')), B.sammaBolag(who('Räv & Co AB'), who('RÄV & CO  Aktiebolag (publ)', '559999-9983')),
    B.sammaBolag(who('Räven AB'), who('Haren AB')), B.sammaBolag(who(''), who('Haren AB')), B.sammaBolag(who('AB'), who('AB'))], [true, false, true, false, undefined, undefined]);
  const nameless = (name) => lines('#RAR 0 20250101 20251231', `#FNAMN "${name}"`, '#UB 0 1930 5', '#RES 0 3041 -5');
  same('two companies\' files without numbers are not mixed either; the same company\'s are put together', [B.laggSamman(nameless('Räven AB'), nameless('Haren AB')).annat, B.laggSamman(nameless('Räven AB'), nameless('Räven AB')).annat], [true, false]);
}

/* ======================================================================
   3. Which item an account belongs to
   ====================================================================== */
section('the accounts\' items');

for (const [account, item] of Object.entries({
  1220: 'InventarierVerktygInstallationer', 1510: 'Kundfordringar', 1930: 'KassaBankExklRedovisningsmedel', 2081: 'Aktiekapital',
  2091: 'BalanseratResultat', 2099: 'AretsResultatEgetKapital', 2440: 'Leverantorsskulder', 2510: 'Skatteskulder', 3041: 'Nettoomsattning',
  5010: 'OvrigaExternaKostnader', 7210: 'Personalkostnader', 8910: 'SkattAretsResultat',
  1670: 'FordringarIntresseforetagGemensamtStyrdaForetagKortfristiga', 2870: 'SkulderIntresseforetagGemensamtStyrdaForetagKortfristiga',
})) same(`${account} is ${B.labelOf(item)}`, B.defaultElement(account), item);
same('each says where it is from: the taxonomy, BAS\'s table for the tax return where that has a gap, or the page where neither has it',
  B.accounts(lines('#RAR 0 20250101 20251231', ...[1510, 1640, 1670, 1600, 2200, 2300, 1000].map((k) => `#UB 0 ${k} 5`))).map((r) => [r.konto, r.kalla || '']),
  [['1000', ''], ['1510', 'b'], ['1600', 'e'], ['1640', 's'], ['1670', 's'], ['2200', 'e'], ['2300', 'e']]);
same('an account of five figures goes where its first four go', B.defaultElement('19301'), B.defaultElement('1930'));
same('the program\'s own result line, a name and a number of three figures go nowhere', ['8999', 'Bank', '193'].map((k) => B.defaultElement(k)), ['', '', '']);
same('that line is any of 8990 to 8999, with a fifth figure too', ['8989', '8990', '8999', '89991'].map((k) => B.arResultatrad(k)), [false, true, true, true]);
same('an account is of the balance sheet or of the result by its first digit, and by the balance it has where it has only the other', B.accounts(lines('#RAR 0 20250101 20251231',
  '#UB 0 1930 5', '#RES 0 1930 1', '#UB 0 3041 5', '#RES 0 3041 -50', '#RES 0 1940 7', '#UB 0 4010 9')).map((r) => [r.konto, r.typ]), [['1930', 'balans'], ['1940', 'resultat'], ['3041', 'resultat'], ['4010', 'balans']]);
{
  const wrong = [];
  for (const list of [T.BAS, T.BAS_TIDIGARE]) {
    for (const [from, to, item, source] of list) if (from > to || (from === 8990 ? item !== '' : !B.POSTER.has(item)) || !/^[bse]$/.test(source)) wrong.push([from, to, item, source]);
  }
  same('every row of the tables names an item an account can have, but the program\'s own result line, and where the row comes from', wrong, []);
  const twice = T.BAS.filter(([from], i) => T.BAS.some(([a, b], j) => j !== i && from >= a && from <= b)).map(([from]) => from);
  same('no account has two rows', twice, []);
  const side = [];
  for (const [from, to, item] of [...T.BAS, ...T.BAS_TIDIGARE]) {
    const balance = T.BS.some((row) => row.n === item);
    if (item && (balance !== (from < 3000) || balance !== (to < 3000))) side.push([from, item]);
  }
  same('accounts 1000-2999 have items of the balance sheet, the rest of the income statement', side, []);
  const differ = T.BAS_TIDIGARE.map(([from]) => from).filter((k) => B.defaultElement(k, '2025-01-01') !== B.defaultElement(k, '2026-01-01'));
  check('a year begun before BAS 2026 follows the older chart where the two differ', T.BAS_TIDIGARE.length > 0 && differ.length > 0, differ.join(' '));
  same('each of the document\'s sums has parts that exist', Object.entries(T.CALC).flatMap(([sum, parts]) => parts.filter(([n]) => !B.LABEL.has(n)).map(([n]) => `${sum}: ${n}`)), []);
}
same('the labels are the statements\' own', ['Aktiekapital', 'BalanseratResultat', 'AretsResultatEgetKapital'].map(B.labelOf), ['Aktiekapital', 'Balanserat resultat', 'Årets resultat']);

/* ======================================================================
   4. The statements
   ====================================================================== */
section('the statements');

const krona = (map, name) => map.get(name) ?? 0;
/** Each sum of a statement worked out again from its rows; what does not add up. */
function uneven(values) {
  return Object.entries(T.CALC).filter(([sum]) => values.has(sum)).map(([sum, parts]) => {
    const there = parts.filter(([n]) => values.has(n));
    return [sum, values.get(sum) - there.reduce((total, [n, weight]) => total + weight * values.get(n), 0), there.length];
  }).filter(([, rest, count]) => count && rest);
}
/** The accounts of each item added up in öre, by hand: item -> öre. */
function byHand(rows, balance, field) {
  const out = new Map();
  for (const row of rows) {
    if ((row.typ === 'balans') !== balance || !row.element) continue;
    const item = (row.flytt && row.flytt[/Fg$/.test(field) ? 'fg' : 'nu']) || row.element;
    out.set(item, (out.get(item) || 0) + Math.round(row[field] * 100) * (B.BALANCE.get(item) === 'credit' ? -1 : 1));
  }
  return out;
}

{
  const k = M.rakna(read(consultant(), { years: 4 }));
  const s = k.statements;
  same('the consultant\'s result and balance', [krona(s.is, 'AretsResultat'), krona(s.bs, 'Tillgangar'), krona(s.isFg, 'AretsResultat'), krona(s.bsFg, 'Tillgangar')], [599021, 1527588, 475837, 833154]);
  same('no difference, no remark', [s.avvikelser, s.avvikelserFg, s.noteringar], [[], [], []]);
  same('equity and assets in per cent', [B.soliditet(s.bs), B.soliditet(s.bsFg)], [91.5, 95.9]);
  const w = M.rakna(read(workshop())).statements;
  same('the workshop\'s', [krona(w.is, 'AretsResultat'), krona(w.bs, 'Tillgangar'), w.avvikelser, w.noteringar], [1145289, 5480669, [], []]);
  same('a write-up is in its fund and the premium in its own', [krona(w.bs, 'Uppskrivningsfond'), krona(w.bs, 'Overkursfond'), krona(w.bs, 'Reservfond')], [200000, 150000, 25000]);
}
{
  const reserve = new Map([['EgetKapital', 500], ['ObeskattadeReserver', 100], ['Tillgangar', 1000]]);
  same('untaxed reserves count as equity less the tax they carry', B.soliditet(reserve), 57.9);
  same('no assets, no percentage', B.soliditet(new Map()), undefined);
}
{
  const k = M.rakna(read(newcomer()));
  const s = k.statements;
  check('a result not booked against equity is added, and said', krona(s.bs, 'AretsResultatEgetKapital') === krona(s.is, 'AretsResultat') && s.avvikelser.length === 0
    && s.noteringar.length === 1 && /inte bokfört mot eget kapital/.test(s.noteringar[0]), text(s.noteringar));
  const b = new Books('X', '559999-9991').accounts({ 1930: 'Bank', 2081: 'Aktiekapital', 2091: 'Balanserat', 2099: 'Årets resultat', 3041: 'Försäljning' });
  b.year('2024-01-01', '2024-12-31').book('2024-01-01', 'Start', [1930, 25000], [2081, -25000]).book('2024-06-01', 'Sålt', [1930, 1000], [3041, -1000]).book('2024-12-31', 'Resultat', [2099, -1000], [1930, 1000]);
  b.years[0].vouchers.pop();
  b.names.set('8999', 'Årets resultat');
  b.close('2024-12-31');
  b.year('2025-01-01', '2025-12-31').book('2025-06-01', 'Sålt', [1930, 3000], [3041, -3000]);
  const t = M.rakna(read(b)).statements;
  same('last year\'s result still on its account is retained earnings, this year\'s is added', [krona(t.bs, 'BalanseratResultat'), krona(t.bs, 'AretsResultatEgetKapital'), t.avvikelser], [1000, 3000, []]);
}
{
  const vat = (paid, tax) => {
    const b = new Books('X', '559999-9991').accounts({ 1930: 'Bank', 1630: 'Skattekonto', 2081: 'Aktiekapital', 2510: 'Skatteskulder', 2518: 'Betald F-skatt', 2650: 'Moms' });
    b.year('2024-01-01', '2024-12-31').book('2024-01-01', 'Start', [1930, 25000], [2081, -25000]).book('2024-02-01', 'Skatt', [2518, 500], [1930, -500]).book('2024-02-01', 'Skatt', [1930, 900], [2510, -900]);
    b.year('2025-01-01', '2025-12-31').book('2025-02-01', 'Skatt', [2518, paid], [1930, -paid]).book('2025-03-01', 'Skattekonto', [1630, tax], [1930, -tax]);
    return M.rakna(read(b));
  };
  const owed = vat(100, 40);
  same('tax owed less tax paid is one item: a debt while it is one', [krona(owed.statements.bs, 'Skatteskulder'), krona(owed.statements.bs, 'OvrigaFordringarKortfristiga'), owed.omforingar.length], [300, 40, 0]);
  const due = vat(1000, -70);
  same('a claim when it has turned, that year only, and the tax account\'s debt among the debts',
    [krona(due.statements.bs, 'Skatteskulder'), krona(due.statements.bs, 'OvrigaFordringarKortfristiga'), krona(due.statements.bs, 'OvrigaKortfristigaSkulder'), krona(due.statements.bsFg, 'Skatteskulder'), due.omforingar.length],
    [0, 600, 70, 400, 2]);
  const again = due.rows.map((row) => ({ ...row, ub: row.konto === '2518' ? 0 : row.ub }));
  same('judged again after a change, nothing is left of the move before', [B.reclassify(again).length, again.filter((row) => row.flytt).map((row) => row.konto)], [1, ['1630']]);
  check('both are said, with the accounts and the day', due.omforingar.some((s) => /2510, 2518/.test(s) && /2025-12-31/.test(s) && !/2024-12-31/.test(s)), text(due.omforingar));
}
{
  const small = (...balances) => M.rakna(lines('#RAR 0 20250101 20251231', '#RAR -1 20240101 20241231', ...balances)).statements;
  const [some, whole] = [100.99, 101].map((cash) => small(`#UB 0 1930 ${cash}`, '#UB 0 2081 -100'));
  same('books that differ by less than a krona go together, and are written so that they do, on the amount in whole kronor; by a krona they do not', [some.avvikelser, krona(some.bs, 'Tillgangar'), krona(some.bs, 'EgetKapitalSkulder'), whole.avvikelser.length], [[], 100, 100, 1]);
  const alone = small('#UB 0 1930 1000.49', '#UB 0 2099 -1000.50', '#RES 0 3041 -1000.50');
  same('where the result is all the equity there is, and a krona more than the assets when each is rounded, it gives way', [alone.avvikelser, krona(alone.is, 'AretsResultat'), krona(alone.bs, 'Tillgangar'), krona(alone.bs, 'EgetKapitalSkulder'), krona(alone.bs, 'AretsResultatEgetKapital'), uneven(alone.bs)], [[], 1000, 1000, 1000, 1000, []]);
  const booked = (own) => small('#UB 0 1930 150', '#UB 0 2081 -100', '#UB 0 2099 -50', '#RES 0 3041 -50', `#RES 0 8999 ${own}`).noteringar.map(plain);
  same('a program that says another result than the accounts give is told of', [booked('50'), booked('50.99'), booked('75').map((t) => /^Konto 8999 säger .* 75 kr, men resultatkontona ger 50 kr/.test(t))], [[], [], [true]]);
  const s = small('#UB 0 1930 100', '#UB 0 2081 -100', '#UB 0 1510 0.20', '#UB 0 2440 -0.20', '#UB -1 1510 0.10', '#UB -1 2440 -0.10', '#UB 0 1460 0.20', '#UB -1 1460 200', '#UB -1 2091 -200');
  same('a row of less than half a krona both years is not there, nor a sum of nothing else; one that had an amount is', [['Kundfordringar', 'KortfristigaFordringar', 'Leverantorsskulder', 'KortfristigaSkulder'].filter((n) => s.bs.has(n) || s.bsFg.has(n)),
    s.bs.get(B.defaultElement('1460')), s.bsFg.get(B.defaultElement('1460'))], [[], 0, 200]);
}
{
  const book = read(consultant());
  const without = M.rakna(book, { koppling: new Map([['1510', '']]) });
  check('an account left out makes the balance sheet not add up, and that is said', without.statements.avvikelser.some((s) => /Summa tillgångar mot/.test(s) && plain(s).includes('187 500')), text(without.statements.avvikelser));
  const moved = M.rakna(book, { koppling: new Map([['5410', 'RavarorFornodenheterKostnader'], ['1930', 'Tillgangar'], ['1510', 'FinnsInte']]) });
  const row = (k, konto) => k.rows.find((r) => r.konto === konto);
  same('an account moved by hand is in its new item, and marked; a sum or an unknown item is no choice',
    [row(moved, '5410').element, row(moved, '5410').egen, row(moved, '5410').forslag, row(moved, '1930').element, row(moved, '1510').element],
    ['RavarorFornodenheterKostnader', true, 'OvrigaExternaKostnader', 'KassaBankExklRedovisningsmedel', 'Kundfordringar']);
  same('the result is the same whichever item a cost is in', krona(moved.statements.is, 'AretsResultat'), 599021);
}

/* Random companies: the rules that hold whatever the numbers. */
{
  let seed = 20261222;
  /* mulberry32: in whole numbers all the way, so that it does not come round again. */
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const amount = (most) => { const kronor = random() * most; return random() < 0.4 ? Math.round(kronor) : Math.round(kronor * 100) / 100; };
  const decided = (most) => Math.round(random() * most);      // what a meeting decides is in whole kronor
  const pick = (list) => list[Math.floor(random() * list.length)];
  const NAMES = {
    1010: 'Utvecklingsutgifter', 1019: 'Ackumulerade avskrivningar', 1110: 'Byggnader', 1119: 'Ackumulerade avskrivningar', 1210: 'Maskiner', 1219: 'Ackumulerade avskrivningar',
    1220: 'Inventarier', 1229: 'Ackumulerade avskrivningar', 1350: 'Andelar', 1380: 'Fordringar', 1460: 'Lager', 1510: 'Kundfordringar', 1610: 'Fordran', 1630: 'Skattekonto', 1710: 'Hyra',
    1790: 'Upplupet', 1810: 'Aktier', 1910: 'Kassa', 1930: 'Bank', 2081: 'Aktiekapital', 2085: 'Uppskrivningsfond', 2086: 'Reservfond', 2091: 'Balanserat', 2097: 'Överkurs', 2099: 'Årets resultat', 2110: 'Fonder',
    2150: 'Överavskrivningar', 2220: 'Garantier', 2350: 'Lån', 2390: 'Övriga lån', 2417: 'Kort del', 2440: 'Leverantörer', 2510: 'Skatt', 2610: 'Moms', 2710: 'Personalskatt', 2893: 'Ägare',
    2920: 'Löner', 2990: 'Övrigt', 3001: 'Varor', 3041: 'Tjänster', 3740: 'Öresutjämning', 3990: 'Övrigt', 4010: 'Inköp', 5010: 'Hyra', 6530: 'Redovisning', 7210: 'Löner', 7510: 'Avgifter',
    7832: 'Avskrivningar', 7970: 'Förlust', 8210: 'Utdelning', 8310: 'Ränta', 8410: 'Ränta', 8811: 'Fonder', 8910: 'Skatt', 8999: 'Årets resultat',
  };
  const costs = ['4010', '5010', '6530', '7210', '7510', '7832', '7970', '8410', '8811', '8910'];
  const incomes = ['3001', '3041', '3990', '8210', '8310', '3740'];
  const assets = ['1010', '1110', '1210', '1220', '1350', '1380', '1460', '1510', '1610', '1630', '1710', '1790', '1810', '1910'];
  const debts = ['2110', '2150', '2220', '2350', '2390', '2417', '2440', '2510', '2610', '2710', '2893', '2920', '2990', '1019', '1119', '1219', '1229'];
  const wrong = { avvikelser: 0, summor: [], langt: [], omslutning: 0, resultat: 0, kolumn: [], skillnad: 0, over: 0, total: 0, noter: [], stilla: [0, 0], jamna: [0, 0], jamnaNoter: [0, 0], langtNoter: [0, 0], summorLangt: [0, 0], slutsiffror: [0, 0] };
  let tried = 0;
  for (let company = 0; company < 400; company += 1) {
    const b = new Books('Slumpbolaget AB', '559999-9991').accounts(NAMES);
    for (let y = 0; y < 3; y += 1) {
      const [from, to] = [`${2023 + y}-01-01`, `${2023 + y}-12-31`];
      b.year(from, to);
      if (!y) b.book(from, 'Start', [1930, 50000], [2081, -50000]);
      else {
        const before = -(b.years[y].opening.get('2099') || 0) / 100;
        if (before) b.book(from, 'Resultat', [2099, before], [2091, -before]);
        if (random() < 0.3) { const out = decided(9000); b.book(from, 'Utdelning', [2091, out], [1930, -out]); }
        if (random() < 0.25) { const put = decided(4000); b.book(from, 'Till reservfonden', [2091, put], [2086, -put]); }
        if (random() < 0.25) { const up = amount(9000); b.book(from, 'Uppskrivning', [1110, up], [2085, -up]); }
        if (random() < 0.15) { const more = 25000; const over = decided(8000); b.book(from, 'Emission', [1930, more + over], [2081, -more], [2097, -over]); }
      }
      for (let i = 0; i < 3 + random() * 5; i += 1) { const v = amount(80000); b.book(from, 'Kostnad', [pick(costs), v], [1930, -v]); }
      for (let i = 0; i < 1 + random() * 3; i += 1) { const v = amount(200000); b.book(from, 'Intäkt', [1930, v], [pick(incomes), -v]); }
      for (let i = 0; i < random() * 5; i += 1) { const v = amount(30000); b.book(from, 'Tillgång', [pick(assets), v], [1930, -v]); }
      for (let i = 0; i < random() * 5; i += 1) { const v = amount(30000); b.book(from, 'Skuld', [1930, v], [pick(debts), -v]); }
      b.close(to);
    }
    const book = read(b, { years: 3, vouchers: company % 2 === 0 });
    const k = M.rakna(book);
    const s = k.statements;
    tried += 1;
    wrong.avvikelser += s.avvikelser.length + s.avvikelserFg.length;
    for (const [is, bs, rows] of [[s.is, s.bs, ['res', 'ub']], [s.isFg, s.bsFg, ['resFg', 'ubFg']]]) {
      wrong.summor.push(...uneven(is), ...uneven(bs));
      for (const [name, exact] of [...byHand(k.rows, false, rows[0]), ...byHand(k.rows, true, rows[1])]) {
        const shown = krona(is, name) || krona(bs, name);
        if (Math.abs(shown * 100 - exact) > 100) wrong.langt.push([company, name, shown, exact]);
      }
      for (const [whole, exact] of rows[0] === 'res' ? [[is, s.exakt.is], [bs, s.exakt.bs]] : [[is, s.exakt.isFg], [bs, s.exakt.bsFg]]) {
        for (const [name, v] of whole) {
          const away = Math.abs(v * 100 - exact.get(name));
          if (away > (T.CALC[name] ? 200 : 100)) wrong.langt.push([company, name, v, exact.get(name)]);
          if (T.CALC[name]) { wrong.summorLangt[0] += 1; if (away > 100) wrong.summorLangt[1] += 1; }
          if (name === 'AretsResultat' || name === 'Tillgangar') { wrong.slutsiffror[0] += 1; if (away > 50) wrong.slutsiffror[1] += 1; }
        }
      }
      if (krona(bs, 'Tillgangar') !== krona(bs, 'EgetKapitalSkulder')) wrong.omslutning += 1;
      if (krona(is, 'AretsResultat') !== krona(bs, 'AretsResultatEgetKapital')) wrong.resultat += 1;
    }
    for (const [whole, exact] of [[s.is, s.exakt.is], [s.isFg, s.exakt.isFg], [s.bs, s.exakt.bs], [s.bsFg, s.exakt.bsFg]]) {
      for (const [name, v] of exact) {
        if (T.CALC[name] || !v || v % 100) continue;
        wrong.jamna[0] += 1;
        if (krona(whole, name) * 100 !== v) wrong.jamna[1] += 1;
      }
    }
    for (const [name, exact] of s.exakt.bs) {
      if (T.CALC[name] || s.exakt.bsFg.get(name) !== exact) continue;
      wrong.stilla[0] += 1;
      if (krona(s.bs, name) !== krona(s.bsFg, name)) wrong.stilla[1] += 1;
    }
    const { kolumner, rader, skillnader } = k.egetKapital;
    wrong.skillnad += skillnader.length;
    for (const column of kolumner) {
      const cells = rader.map((r) => r.celler[column] || 0);
      const end = cells.pop();
      if (cells.reduce((a, v) => a + v, 0) !== end) wrong.kolumn.push([company, column]);
    }
    for (const r of rader) if (kolumner.slice(0, -1).reduce((a, c) => a + (r.celler[c] || 0), 0) !== r.celler[B.TOTALT]) wrong.total += 1;
    const carried = rader.find((r) => r.nyckel === 'nyrakning');
    if (carried && carried.celler[B.TOTALT]) wrong.over += 1;
    for (const note of k.noter) {
      const adds = note.delar.every((d) => d.ib + d.rorelser.reduce((a, r) => a + r.belopp, 0) === d.ub);
      if (note.summa !== krona(s.bs, note.post) || note.ingaende !== krona(s.bsFg, note.post) || !adds) wrong.noter.push([company, note.post, note.summa, krona(s.bs, note.post), note.ingaende, krona(s.bsFg, note.post)]);
      /* An account ending in 9 holds the depreciation, the others what was paid. */
      if (note.delar.some((d) => d.slag !== 'anskaffning' && d.slag !== 'avskrivning')) continue;
      for (const d of note.delar) {
        const its = k.rows.filter((r) => r.element === note.post && /9$/.test(r.konto) === (d.slag === 'avskrivning'));
        const [begun, ended] = ['ib', 'ub'].map((field) => its.reduce((sum, r) => sum + Math.round(r[field] * 100), 0));
        for (const [shown, exact] of [[d.ib, begun], [d.ub, ended], [d.ub - d.ib, ended - begun]]) {
          wrong.langtNoter[0] += 1;
          if (Math.abs(shown * 100 - exact) > 100) wrong.langtNoter[1] += 1;
          if (exact % 100) continue;
          wrong.jamnaNoter[0] += 1;
          if (shown * 100 !== exact) wrong.jamnaNoter[1] += 1;
        }
      }
    }
  }
  const few = (list) => `${list.length}: ${text(list.slice(0, 3))}`;
  check(`${tried} random companies, three years each: the statements go together`, wrong.avvikelser === 0 && wrong.omslutning === 0 && wrong.resultat === 0, text([wrong.avvikelser, wrong.omslutning, wrong.resultat]));
  check('  every sum is the sum of its rows, to the krona', wrong.summor.length === 0, few(wrong.summor));
  check('  no row is more than a krona from its accounts, and no sum more than two', wrong.langt.length === 0, few(wrong.langt));
  const rare = ([all, off]) => all > 1000 && off <= all / 1000;
  check('  what has not moved since last year has last year\'s amount, in all but one row of a thousand', rare(wrong.stilla), text(wrong.stilla));
  check('  what is whole kronor in the books is the same amount in the statements, in all but one row of a thousand', rare(wrong.jamna), text(wrong.jamna));
  check('  and in the notes, what was bought and written off in the year too, and where nothing stays nothing', rare(wrong.jamnaNoter), text(wrong.jamnaNoter));
  check('  where no amount is more than a krona from its accounts, in all but one of a thousand', rare(wrong.langtNoter), text(wrong.langtNoter));
  check('  and no sum in the statements, in all but one of ten thousand', wrong.summorLangt[0] > 10000 && wrong.summorLangt[1] <= wrong.summorLangt[0] / 10000, text(wrong.summorLangt));
  check('  the result and the total are the nearest krona in 93 companies of a hundred', wrong.slutsiffror[0] > 1000 && wrong.slutsiffror[1] <= wrong.slutsiffror[0] * 0.07, text(wrong.slutsiffror));
  check('  the change in equity goes from the opening to the closing amount in every column', wrong.kolumn.length === 0 && wrong.skillnad === 0, few(wrong.kolumn));
  check('  and across in every row', wrong.total === 0, wrong.total);
  check('  carrying last year\'s result forward leaves no stray krona, in all but one company of a hundred', wrong.over <= tried / 100, `${wrong.over} of ${tried}`);
  check('  every note begins on last year\'s balance sheet, ends on this year\'s and adds up', wrong.noter.length === 0, few(wrong.noter));
}
{
  const s = B.statements(B.accounts(lines('#RAR 0 20250101 20251231', '#UB 0 2440 -700', '#UB 0 2099 700', '#RES 0 6530 700', '#RES 0 8999 -700')), ['2025-12-31']);
  same('a company with nothing left still has both sides of its balance sheet, at nought', [s.bs.get('Tillgangar'), s.bs.get('EgetKapitalSkulder'), s.bs.get('KortfristigaSkulder'), s.avvikelser, s.bsFg.size], [0, 0, 700, [], 0]);
  const none = B.statements(B.accounts(lines('#RAR 0 20250101 20251231', '#RES 0 6530 0')), ['2025-12-31']);
  same('  but not a balance sheet where there is none', none.bs.size, 0);
  const reserves = new Map([['EgetKapital', 20000], ['ObeskattadeReserver', 100000], ['Tillgangar', 200000]]);
  same('untaxed reserves are equity to 79.4 per cent, in the equity ratio and by themselves', [B.justeratEgetKapital(reserves), B.soliditet(reserves), B.justeratEgetKapital(new Map())], [99400, 49.7, 0]);
}

/* ======================================================================
   5. The change in equity
   ====================================================================== */
section('the change in equity');

/** The table's rows, as [label, the amounts of the columns asked for]. */
const table = (k, ...columns) => k.egetKapital.rader.map((r) => [r.label, ...columns.map((c) => r.celler[c] ?? '')]);
{
  const k = M.rakna(read(consultant()));
  same('the consultant\'s: last year\'s result carried forward, this year\'s earned', table(k, 'BalanseratResultat', 'AretsResultatEgetKapital', B.TOTALT),
    [['Belopp vid årets ingång', 273196, 475837, 799033], ['Balanseras i ny räkning', 475837, -475837, 0], ['Årets resultat', '', 599021, 599021], ['Belopp vid årets utgång', 749033, 599021, 1398054]]);
  const w = M.rakna(read(workshop()));
  same('the workshop\'s: a dividend, new shares with a premium, a reserve fund filled, a write-up',
    table(w, 'Aktiekapital', 'Uppskrivningsfond', 'Reservfond', 'Overkursfond', 'BalanseratResultat'), [
      ['Belopp vid årets ingång', 100000, 0, 20000, 0, 980000], ['Balanseras i ny räkning', '', '', '', '', 1395380], ['Utdelning', '', '', '', '', -200000],
      ['Nyemission', 50000, '', '', 150000, ''], ['Förändring av reservfond', '', '', 5000, '', -5000], ['Uppskrivning av anläggningstillgång', '', 200000, '', '', ''],
      ['Årets resultat', '', '', '', '', ''], ['Belopp vid årets utgång', 150000, 200000, 25000, 150000, 2170380]]);
  same('only the columns the company has, and the total', w.egetKapital.kolumner.map((c) => B.EK.get(c).rubrik), ['Aktiekapital', 'Uppskrivningsfond', 'Reservfond', 'Fri överkursfond', 'Balanserat resultat', 'Årets resultat', 'Totalt']);
  const first = M.rakna(read(newcomer()));
  check('a first year has no opening row', first.egetKapital.rader[0].label !== 'Belopp vid årets ingång' && first.egetKapital.rader.some((r) => r.nyckel === 'nyemission'), text(first.egetKapital.rader.map((r) => r.label)));
  const own = M.rakna(read(workshop()), { egnaRader: [{ nyckel: 'utdelning', celler: { BalanseratResultat: -150000, Aktiekapital: 7 } }] });
  same('a row written by hand stands, a column it cannot have is left out, and what then lacks is told', [table(own, 'BalanseratResultat', 'Aktiekapital')[2], own.egetKapital.skillnader],
    [['Utdelning', -150000, ''], [{ kolumn: 'BalanseratResultat', belopp: -50000 }]]);
  const odd = new Books('X', '559999-9991').accounts({ 1930: 'Bank', 2081: 'Aktiekapital', 2091: 'Balanserat', 2093: 'Tillskott', 2099: 'Årets resultat', 2440: 'Leverantörsskulder', 3041: 'Försäljning', 8999: 'Årets resultat' });
  odd.year('2024-01-01', '2024-12-31').book('2024-01-01', 'Start', [1930, 50000], [2081, -50000]).book('2024-06-01', 'Sålt', [1930, 100.4], [3041, -100.4]).close('2024-12-31');
  odd.year('2025-01-01', '2025-12-31').book('2025-05-01', 'Balanserat', [2099, 100.4], [2091, -100.4]).book('2025-05-01', 'Tillskott', [1930, 50.4], [2093, -50.4]).book('2025-06-01', 'Sålt', [1930, 10], [3041, -10])
    .book('2025-06-01', 'Faktura', [1930, 20.5], [2440, -20.5]).close('2025-12-31');
  const kept = M.rakna(read(odd));
  same('what is carried forward and what is put in are rounded each for itself, and a debt gives way for them', [table(kept, 'BalanseratResultat').map(([, v]) => v), kept.egetKapital.skillnader, krona(kept.statements.bs, 'Leverantorsskulder')], [[0, 100, 50, '', 150], [], 21]);
  const drift = new Books('X', '559999-9991').accounts({ 1930: 'Bank', 2081: 'Aktiekapital', 2091: 'Balanserat', 2440: 'Leverantörsskulder' });
  drift.year('2024-01-01', '2024-12-31').book('2024-01-01', 'Start', [1930, 50700.3], [2081, -50000], [2091, -700.3]);
  drift.year('2025-01-01', '2025-12-31').book('2025-05-01', 'Öresutjämning', [2091, -0.6], [2440, 0.6]);
  const still = M.rakna(read(drift));
  same('öre that have moved are no contribution of a krona', [table(still, 'BalanseratResultat'), still.egetKapital.skillnader], [[['Belopp vid årets ingång', 700], ['Belopp vid årets utgång', 700]], []]);
  drift.years.splice(0);
  drift.year('2024-01-01', '2024-12-31').book('2024-01-01', 'Start', [1930, 50700.7], [2081, -50000], [2091, -700.7]);
  drift.year('2025-01-01', '2025-12-31').book('2025-05-01', 'Öresutjämning', [2091, 0.8], [1930, -0.8]);
  const slid = M.rakna(read(drift));
  same('nor a dividend of one, where the balance sheet has to show a krona less', [table(slid, 'BalanseratResultat'), slid.egetKapital.skillnader], [[['Belopp vid årets ingång', 701], ['Belopp vid årets utgång', 700]], [{ kolumn: 'BalanseratResultat', belopp: -1 }]]);
  const both = M.rakna(read(workshop()), { egnaRader: [{ nyckel: 'aterbetalning', celler: { BalanseratResultat: -50000 } }] });
  same('the page takes only the rest for a dividend', [table(both, 'BalanseratResultat').filter(([l]) => /Utdelning|Återbetalning/.test(l)), both.egetKapital.skillnader],
    [[['Utdelning', -150000], ['Återbetalning av aktieägartillskott', -50000]], []]);
}

/* A press on "Rätta raderna" takes every row over, and one on "Rätta noten" the whole note. What nobody has changed of
   it is not corrected: it goes on following the books. */
{
  const later = workshop();
  later.book('2025-12-31', 'Ränta', [8410, 1000], [1930, -1000]).book('2025-12-31', 'Resultatet rättat', [8999, -1000], [2099, 1000])
    .book('2025-12-31', 'Maskin', [1210, 5000], [1930, -5000]);
  const [book, after] = [read(workshop()), read(later)];
  const k = M.rakna(book);
  const taken = (change) => {
    const egnaRader = k.egetKapital.rader.filter((r) => r.nyckel).map(({ nyckel, celler: { [B.TOTALT]: total, ...celler } }) => ({ nyckel, celler }));
    change(egnaRader, (nyckel) => egnaRader.find((r) => r.nyckel === nyckel));
    return M.rattadeRader(book, { koppling: new Map(), egnaRader });
  };
  const keys = (rows) => rows.map((r) => r.nyckel);
  const dividend = taken((rows, row) => { row('utdelning').celler.BalanseratResultat = -150000; });
  same('of the rows opened only what is changed is corrected: nothing, one changed, one struck out, one put in and left empty', [taken(() => {}), dividend,
    taken((rows, row) => Object.assign(row('nyemission'), { celler: {}, borta: true })), taken((rows) => rows.push({ nyckel: 'tillskott', celler: { BalanseratResultat: 0 } }))].map(keys), [[], ['utdelning'], ['nyemission'], []]);
  same('where a row left alone would be worked out anew beside the one put in, all stand as they were left', keys(taken((rows) => rows.push({ nyckel: 'tillskott', celler: { BalanseratResultat: 5 } }))).sort(),
    [...keys(k.egetKapital.rader.filter((r) => r.nyckel)), 'tillskott'].sort());
  /* Opened once more, with some of them corrected already. Beside a repayment the page takes only the rest for a dividend. */
  const again = (egnaRader, change = () => {}) => {
    const all = M.oppnadeRader(egnaRader, M.rakna(book, { egnaRader }).egetKapital);
    change((nyckel) => all.find((r) => r.nyckel === nyckel));
    return [keys(all).sort(), keys(M.rattadeRader(book, { koppling: new Map(), egnaRader: all }))];
  };
  const everyRow = keys(k.egetKapital.rader.filter((r) => r.nyckel));
  const repaid = [{ nyckel: 'aterbetalning', celler: { BalanseratResultat: -50000 } }];
  same('with a row corrected every row is opened again, and it alone is corrected when no other is changed', [again(dividend), again(repaid)],
    [[[...everyRow].sort(), ['utdelning']], [[...everyRow, 'aterbetalning'].sort(), ['aterbetalning']]]);
  same('  and another changed then is corrected too', again(dividend, (row) => { row('reservfond').celler.BalanseratResultat = -1; })[1].sort(), ['reservfond', 'utdelning']);
  const { egetKapital } = M.rakna(after, { egnaRader: dividend });
  same('with the books read again what was changed stands and the others follow', [egetKapital.rader.filter((r) => ['utdelning', 'arets'].includes(r.nyckel)).map((r) => [r.nyckel, r.celler[B.TOTALT], r.egen]), egetKapital.skillnader],
    [[['utdelning', -150000, true], ['arets', 1144289, false]], [{ kolumn: 'BalanseratResultat', belopp: -50000 }]]);

  const machines = 'MaskinerAndraTekniskaAnlaggningar';
  const noted = (change) => {
    const egnaNoter = Object.fromEntries(k.noter.map((n) => [n.post, N.tillEgen(n)]));
    change(egnaNoter);
    return M.rattadeNoter(book, { koppling: new Map(), egnaNoter });
  };
  const bought = `${machines}ForandringAnskaffningsvardenInkop`;
  same('of the notes only those changed: none, one by a movement, one by what it began with, one by a movement left empty not', [() => {}, (all) => { all[machines].anskaffning.rorelser[bought] = 340000; },
    (all) => { all.ByggnaderMark.uppskrivning.ib = 7; }, (all) => { all[machines].nedskrivning = { ib: 0, rorelser: { x: 0 } }; }].map((change) => Object.keys(noted(change))), [[], [machines], ['ByggnaderMark'], []]);
  same('and an untouched one has the machine bought since', M.rakna(after, { egnaNoter: noted(() => {}) }).noter.find((n) => n.post === machines).summa, 685000);
}

/* ======================================================================
   6. The notes on fixed assets
   ====================================================================== */
section('the notes on fixed assets');

/** A note in short: per group its opening amount, its movements by their names and its closing amount, then the book value. */
const short = (note) => [...note.delar.map((d) => [d.slag, d.ib, Object.fromEntries(d.rorelser.map((r) => [r.etikett, r.belopp])), d.ub]), note.summa];
{
  const book = read(workshop());
  const k = M.rakna(book);
  const note = (post, from = k) => from.noter.find((n) => n.post === post);
  same('land and buildings: a project taken into use, depreciation, a write-up', short(note('ByggnaderMark')), [
    ['anskaffning', 2300000, { Omklassificeringar: 150000 }, 2450000], ['avskrivning', -80000, { 'Årets avskrivningar': -86000 }, -166000],
    ['uppskrivning', 0, { 'Årets uppskrivningar': 200000 }, 200000], 2484000]);
  same('machines: bought, and sold with their depreciation', short(note('MaskinerAndraTekniskaAnlaggningar')), [
    ['anskaffning', 800000, { 'Inköp': 350000, 'Försäljningar/utrangeringar': -200000 }, 950000],
    ['avskrivning', -160000, { 'Försäljningar/utrangeringar': 80000, 'Årets avskrivningar': -190000 }, -270000], 680000]);
  same('a car traded in: the old one out and the new one in, of one voucher', short(note('InventarierVerktygInstallationer')), [
    ['anskaffning', 300000, { 'Inköp': 400000, 'Försäljningar/utrangeringar': -300000 }, 400000],
    ['avskrivning', -60000, { 'Försäljningar/utrangeringar': 90000, 'Årets avskrivningar': -110000 }, -80000], 320000]);
  same('the project itself, moved', short(note('PagaendeNyanlaggningarForskottMateriellaAnlaggningstillgangar')), [['anskaffning', 150000, { Omklassificeringar: -150000 }, 0], 0]);
  same('shares written down', short(note('AndraLangfristigaVardepappersinnehav')), [['anskaffning', 100000, {}, 100000], ['nedskrivning', 0, { 'Årets nedskrivningar': -25000 }, -25000], 75000]);
  same('a claim lent and repaid', short(note('AndraLangfristigaFordringar')), [['anskaffning', 50000, { 'Tillkommande fordringar': 20000, 'Reglerade fordringar': -10000 }, 60000], 60000]);
  check('all of them exact, from the vouchers', k.noter.length === 7 && k.noter.every((n) => !n.ungefar && !n.skillnad && !n.skillnadFg && !n.egen), text(k.noter.map((n) => [n.post, n.ungefar, n.skillnad])));
  same('the year\'s depreciation in the notes is the income statement\'s', N.aretsAvskrivningar(k.noter), krona(k.statements.is, 'AvskrivningarNedskrivningarMateriellaImmateriellaAnlaggningstillgangar'));
  same('the notes stand in the balance sheet\'s order', k.noter.map((n) => T.BS.findIndex((r) => r.n === n.post)).every((at, i, all) => !i || all[i - 1] < at), true);

  const bare = M.rakna(read(workshop(), { vouchers: false }));
  same('without vouchers only what each account changed by, and the note says it is rough', [short(note('MaskinerAndraTekniskaAnlaggningar', bare)), note('MaskinerAndraTekniskaAnlaggningar', bare).ungefar], [[
    ['anskaffning', 800000, { 'Inköp': 150000 }, 950000], ['avskrivning', -160000, { 'Årets avskrivningar': -110000 }, -270000], 680000], true]);

  same('shares written down are that without vouchers too', short(note('AndraLangfristigaVardepappersinnehav', bare)), [['anskaffning', 100000, {}, 100000], ['nedskrivning', 0, { 'Årets nedskrivningar': -25000 }, -25000], 75000]);
  const machine = note('MaskinerAndraTekniskaAnlaggningar');
  const kept = N.tillEgen(machine);
  const own = M.rakna(book, { egnaNoter: { MaskinerAndraTekniskaAnlaggningar: kept } });
  const again = note('MaskinerAndraTekniskaAnlaggningar', own);
  same('a note taken over by hand is the same note, marked', [short(again), again.egen, again.konton], [short(machine), true, machine.konton]);
  kept.anskaffning.rorelser[Object.keys(kept.anskaffning.rorelser)[0]] += 1000;
  same('and one changed so that it no longer meets the balance sheet says by how much', note('MaskinerAndraTekniskaAnlaggningar', M.rakna(book, { egnaNoter: { MaskinerAndraTekniskaAnlaggningar: kept } })).skillnad, 1000);
  same('the assets that are depreciated', N.skrivsAv(k.noter).map((n) => n.post), ['HyresratterLiknandeRattigheter', 'ByggnaderMark', 'MaskinerAndraTekniskaAnlaggningar', 'InventarierVerktygInstallationer']);
  same('a depreciation time is read off only where it comes out in whole years', N.skrivsAv(k.noter).map(N.avskrivningstid), [10, 0, 5, 0]);
  const shared = (...items) => N.deladeSkulder(new Map(items.map((n) => [n, 5]))).map((d) => d.namn);
  same('a loan with a long and a short part is in two items, and one with only the one is not', [N.deladeSkulder(k.statements.bs).map((d) => d.namn), shared('OvrigaLangfristigaSkulderKreditinstitut'), shared('OvrigaKortfristigaSkulderKreditinstitut')], [['Skulder till kreditinstitut'], [], []]);
}
{
  /* Two years of one company, the second with these vouchers. */
  const moved = (...vouchers) => {
    const b = new Books('X', '559999-9991').accounts({ 1210: 'Maskiner', 1219: 'Ackumulerade avskrivningar på maskiner', 1220: 'Inventarier', 1229: 'Ackumulerade avskrivningar på inventarier', 1930: 'Bank', 2081: 'Aktiekapital', 7832: 'Avskrivningar', 7973: 'Förlust', 8999: 'Årets resultat', 2099: 'Årets resultat' });
    b.year('2024-01-01', '2024-12-31').book('2024-01-01', 'Start', [1930, 50000], [2081, -50000]).book('2024-01-02', 'Köp', [1220, 10000], [1210, 8000], [1930, -18000]).book('2024-12-31', 'Avskrivning', [7832, 5600], [1229, -4000], [1219, -1600]).close('2024-12-31');
    b.year('2025-01-01', '2025-12-31');
    for (const [text, ...rows] of vouchers) b.book('2025-06-01', text, ...rows);
    b.close('2025-12-31');
    const { noter } = M.rakna(read(b));
    return ['MaskinerAndraTekniskaAnlaggningar', 'InventarierVerktygInstallationer'].map((post) => short(noter.find((n) => n.post === post)));
  };
  same('an asset moved to another item takes its depreciation along', moved(['Omföring', [1210, 10000], [1220, -10000], [1229, 4000], [1219, -4000]]), [
    [['anskaffning', 8000, { Omklassificeringar: 10000 }, 18000], ['avskrivning', -1600, { Omklassificeringar: -4000 }, -5600], 12400],
    [['anskaffning', 10000, { Omklassificeringar: -10000 }, 0], ['avskrivning', -4000, { Omklassificeringar: 4000 }, 0], 0]]);
  same('depreciation taken back in a voucher of its own belongs to what was sold, and is a correction of the year\'s where nothing was', [
    moved(['Såld', [1930, 5000], [7973, 5000], [1220, -10000]], ['Dess avskrivningar', [1229, 4000], [7973, -4000]])[1], moved(['Avskrivning', [7832, 2000], [1229, -2000]], ['Rättad', [1229, 500], [7832, -500]])[1]], [
    [['anskaffning', 10000, { 'Försäljningar/utrangeringar': -10000 }, 0], ['avskrivning', -4000, { 'Försäljningar/utrangeringar': 4000 }, 0], 0],
    [['anskaffning', 10000, {}, 10000], ['avskrivning', -4000, { 'Årets avskrivningar': -1500 }, -5500], 4500]]);
}
{
  const b = new Books('X', '559999-9991').accounts({ 1220: 'Inventarier', 1229: 'Ackumulerade avskrivningar', 1510: 'Kundfordringar', 1930: 'Bank', 2081: 'Aktiekapital', 2099: 'Årets resultat', 2440: 'Leverantörsskulder', 7832: 'Avskrivningar', 8999: 'Årets resultat' });
  b.year('2024-01-01', '2024-12-31').book('2024-01-01', 'Start', [1220, 8000.64], [1510, 500.58], [1930, 91499.2], [2440, -0.42], [2081, -100000]);
  b.year('2025-01-01', '2025-12-31').book('2025-02-01', 'Inköp', [1220, 6000], [1930, -6000]).book('2025-12-31', 'Avskrivning', [7832, 1600.68], [1229, -1600.68]).close('2025-12-31');
  same('what was paid in whole kronor is that in the note, whichever way the öre beside it have to go', M.rakna(read(b)).noter[0].delar.map((d) => [d.ib, d.rorelser.map((r) => r.belopp), d.ub]), [[8000, [6000], 14000], [0, [-1600], -1600]]);
}
{
  const halves = M.rakna(lines('#RAR 0 20250101 20251231', '#KONTO 1110 "Byggnader"', '#KONTO 1118 "Ackumulerade nedskrivningar på byggnader"', '#KONTO 1119 "Ackumulerade avskrivningar på byggnader"', '#KONTO 1138 "Uppskrivning av mark"',
    '#UB 0 1110 1000.50', '#UB 0 1119 -100.50', '#UB 0 1138 200.50', '#UB 0 1118 -50.50', '#UB 0 2081 -1050')).noter[0];
  same('four amounts of half a krona: two of them give way, the largest, by a krona each', [halves.delar.map((d) => [d.slag, d.ub]), halves.summa], [[['anskaffning', 1000], ['avskrivning', -100], ['uppskrivning', 200], ['nedskrivning', -50]], 1050]);
}
{
  const kind = (konto, namn, ub, post = 'InventarierVerktygInstallationer') => N.slagFor({ konto, namn, ub, ib: 0, ubFg: 0 }, N.POST.get(post));
  same('what an account carries goes by its name, and by its number where the name says nothing', [
    kind('1229', 'Ackumulerade avskrivningar på inventarier', -5), kind('1229', 'Ack av- och nedskrivningar', -5), kind('1228', 'Ackumulerade nedskrivningar', -5), kind('1110', 'Uppskrivning av byggnad', 5, 'ByggnaderMark'), kind('1220', 'Uppskrivning', 5),
    kind('1229', 'Konto', -5), kind('1228', 'Konto', -5), kind('1229', 'Konto', 5), kind('1225', 'Ej avskrivningsbar konst', 5), kind('1220', 'Inventarier', 5), kind('1229', 'Värdeminskning', -5), kind('1359', 'Värdeminskning', -5, 'AndraLangfristigaVardepappersinnehav')],
  ['avskrivning', 'avskrivning', 'nedskrivning', 'uppskrivning', 'anskaffning', 'avskrivning', 'nedskrivning', 'anskaffning', 'anskaffning', 'anskaffning', 'avskrivning', 'nedskrivning']);
}

/* ======================================================================
   7. The years
   ====================================================================== */
section('the years');

same('a day moved by years: the last of February stays the last', [M.skiftAr('2025-02-28', -1), M.skiftAr('2024-02-29', -1), M.skiftAr('2025-06-30', 1), M.skiftAr('2025-12-31', -2), M.skiftAr('', 1), M.skiftAr('2025-13', 1)],
  ['2024-02-29', '2023-02-28', '2026-06-30', '2023-12-31', '', '']);
same('and by months, from a month\'s end to a month\'s end', [R.flytta('2025-12-31', 6, true), R.flytta('2025-08-31', 6, true), R.flytta('2026-02-28', 7, true), R.flytta('2026-01-31', 1), R.flytta('2025-11-15', 6)],
  ['2026-06-30', '2026-02-28', '2026-09-30', '2026-02-28', '2026-05-15']);
same('the last day a financial year can have, eighteen months after its first', ['2025-01-01', '2025-07-01', '2024-09-01', '2025-08-31', '2025-08-15'].map(R.langst), ['2026-06-30', '2026-12-31', '2026-02-28', '2027-02-28', '2027-02-14']);
same('a year\'s short name', [M.periodEtikett({ from: '2025-07-01', tom: '2026-06-30' }), M.periodEtikett({ from: '2025-01-01', tom: '2025-12-31' }), M.periodEtikett({ from: '', tom: '2025-12-31' }), M.periodEtikett({})], ['2025/26', '2025', '2025', '']);
{
  const book = read(consultant(), { years: 4 });
  const { rows } = M.rakna(book);
  same('the two years before from the books, in thousands', M.aldreAr(book, rows).map((y) => [y.from, y.tom, plain(y.netto), y.resultat, y.soliditet, y.bokfort]),
    [['2023-07-01', '2024-06-30', '1 265', '179', '92,5', true], ['2022-07-01', '2023-06-30', '812', '291', '89,2', true]]);
  const other = M.rakna(book, { koppling: new Map([['3041', 'OvrigaRorelseintakter']]) });
  same('an account given another item has it in the years before too', M.aldreAr(book, other.rows).map((y) => [y.netto, y.resultat]), [['', '179'], ['', '291']]);
  const two = read(consultant());
  same('and only their days where the books have no more', M.aldreAr(two, M.rakna(two).rows).map((y) => [y.from, y.tom, y.netto, y.resultat, y.soliditet, y.bokfort]),
    [['2023-07-01', '2024-06-30', '', '', '', false], ['2022-07-01', '2023-06-30', '', '', '', false]]);
  const gap = { ...book, aldre: book.aldre.slice(1) };
  same('a year the books lack is empty, and the one before it is still its own', M.aldreAr(gap, rows).map((y) => [y.tom, plain(y.netto), y.bokfort]), [['2024-06-30', '', false], ['2023-06-30', '812', true]]);
  const days = (from, tom) => M.aldreAr({ ...two, foregaende: { from, tom } }, []).map((y) => [y.from, y.tom]);
  same('where last year was longer or shorter than twelve months, the years before end the day before it began all the same, and are of twelve', [days('2023-07-01', '2024-12-31'), days('2024-07-01', '2024-12-31'), days('2024-03-01', '2025-02-28'), days('2025-03-01', '2026-02-28')],
    [[['2022-07-01', '2023-06-30'], ['2021-07-01', '2022-06-30']], [['2023-07-01', '2024-06-30'], ['2022-07-01', '2023-06-30']],
      [['2023-03-01', '2024-02-29'], ['2022-03-01', '2023-02-28']], [['2024-03-01', '2025-02-28'], ['2023-03-01', '2024-02-29']]]);
  same('a first year has none', M.aldreAr(read(newcomer()), []), []);
  const next = M.tillNastaAr({ 'bygg-sate': 'Uppsala', 'bygg-principer': 'P', 'bygg-handelser': 'H', 'bygg-datum': '2026-10-05', 'bygg-disp-utdelning': '1000', 'bygg-anstallda': '2', 'bygg-avskr-ar-ByggnaderMark': '50',
    'bygg-ar2-netto': '1 265', 'bygg-ar2-from': '2023-07-01', 'bygg-ar3-netto': '812', 'bygg-antal-aktier': '1000', 'bygg-ovrigt': 'x' });
  same('next year begins with what stays, and with this year\'s numbers one step back', next, { 'bygg-sate': 'Uppsala', 'bygg-principer': 'P', 'bygg-avskr-ar-ByggnaderMark': '50', 'bygg-antal-aktier': '1000',
    'bygg-anstallda-fg': '2', 'bygg-ar3-from': '2023-07-01', 'bygg-ar3-netto': '1 265' });
}

/* ======================================================================
   8. The model, what is missing, what is worth a look
   ====================================================================== */
section('what is missing');

/** The model of a company with these fields changed, and the lists of what is missing and what is worth a look. */
function model(change = {}, { books = consultant(), years = 4, own, people = PEOPLE, today = '2026-11-01', vouchers = true } = {}) {
  const k = M.rakna(read(books, { years, vouchers }), own);
  const m = M.modell(k, { ...FIELDS, ...change }, people);
  return { k, m, missing: R.brister(m), advice: R.rad(m, k, today) };
}
{
  const { m, missing, advice } = model();
  same('with everything filled in nothing is missing and nothing is worth a look', [missing, advice], [[], []]);
  same('the model: kronor all the way, the years in the overview, the disposition', [m.flerarsoversikt.map((y) => [y.ar, y.rubrik, y.varden.Nettoomsattning, y.varden.Soliditet]), m.resultatdisposition], [
    [[0, '2025/26', 2214601, 91.5], [1, '2024/25', 1987350, 95.9], [2, '2023/24', 1265000, 92.5], [3, '2022/23', 812000, 89.2]],
    { overkursfond: 0, balanserat: 749033, aretsResultat: 599021, summa: 1348054, utdelning: 200000, balanserasINyRakning: 1148054, antalAktier: 1000 }]);
  same('the file\'s name', M.filnamn(m), 'arsredovisning-5599999983-2026-06-30');
  same('the day the content was decided is the day of signing, unless said', [m.klartDatum, model({ 'bygg-klart-datum': '2026-10-01' }).m.klartDatum], ['2026-10-05', '2026-10-01']);
  same('no books, no model, and that is what is missing', [M.modell({ statements: null }, FIELDS, PEOPLE), R.brister(null).map((b) => b.id)], [null, ['bygg-drop']]);
}
for (const [what, change, id, says] of [
  ['the name', { 'bygg-foretagsnamn': ' ' }, 'bygg-foretagsnamn', /namn saknas/], ['the number', { 'bygg-orgnr': '' }, 'bygg-orgnr', /saknas/], ['a digit of the number', { 'bygg-orgnr': '559999-998' }, 'bygg-orgnr', /tio siffror/],
  ['the seat', { 'bygg-sate': '' }, 'bygg-sate', /Säte/], ['the year\'s first day', { 'bygg-ar-from': '' }, 'bygg-ar-from', /första dag/], ['the year\'s last day', { 'bygg-ar-tom': '' }, 'bygg-ar-tom', /sista dag/],
  ['the right order of the two', { 'bygg-ar-from': '2026-07-01' }, 'bygg-ar-tom', /slutar innan/], ['last year\'s days', { 'bygg-fg-from': '' }, 'bygg-fg-from', /föregående år/],
  ['what the company does', { 'bygg-verksamhet': '' }, 'bygg-verksamhet', /verksamheten/], ['the principles', { 'bygg-principer': '' }, 'bygg-principer', /principerna/],
  ['the number of employees', { 'bygg-anstallda': '' }, 'bygg-anstallda', /också när det är 0/], ['the depreciation time', { 'bygg-avskr-ar-InventarierVerktygInstallationer': '' }, 'bygg-avskr-ar-InventarierVerktygInstallationer', /inventarier/],
  ['the place', { 'bygg-ort': '' }, 'bygg-ort', /Ort/], ['the date', { 'bygg-datum': '' }, 'bygg-datum', /Datum/],
  ['who signs the certificate', { 'bygg-intyg-efternamn': '' }, 'bygg-intyg-efternamn', /fastställelseintyget/], ['that person\'s role', { 'bygg-intyg-roll': '' }, 'bygg-intyg-roll', /Rollen/],
  ['what the meeting decided instead', { 'bygg-intyg-godkant': 'nej' }, 'bygg-intyg-beslut', /beslutade i stället/],
  ['the first name of who signs the certificate', { 'bygg-intyg-tilltalsnamn': ' ' }, 'bygg-intyg-tilltalsnamn', /Tilltalsnamnet.*fastställelseintyget/],
  ['the right order of last year\'s two days', { 'bygg-fg-from': '2025-07-01' }, 'bygg-fg-tom', /föregående året slutar innan/],
  ['the right order of an older year\'s', { 'bygg-ar2-from': '2024-07-01' }, 'bygg-ar2-tom', /2024-06-30 slutar innan/],
  ['the first day of an older year with figures', { 'bygg-ar3-from': '' }, 'bygg-ar3-from', /första dag saknas/],
  ['the last day of one', { 'bygg-ar2-tom': '' }, 'bygg-ar2-tom', /sista dag saknas/],
]) {
  const { missing } = model(change);
  check(`without ${what} just that is missing, and its field is named`, missing.length === 1 && missing[0].id === id && says.test(missing[0].text), text(missing));
}
{
  const ids = (r) => r.missing.map((b) => b.id);
  same('nought employees is an answer, and so is per cent for a time', [ids(model({ 'bygg-anstallda': '0' })), ids(model({ 'bygg-avskr-ar-InventarierVerktygInstallationer': '', 'bygg-avskr-procent-InventarierVerktygInstallationer': '20 %' }))], [[], []]);
  same('nobody signing', ids(model({}, { people: [{ tilltalsnamn: 'Kim', efternamn: ' ', roll: '', datum: '' }] })), ['bygg-underskrifter']);
  same('no certificate, nothing asked of it', ids(model({ 'bygg-intyg-arsstamma': '', 'bygg-intyg-efternamn': '', 'bygg-intyg-roll': '' })), []);
  same('a dividend of more than there is, and one below nought', [model({ 'bygg-disp-utdelning': '1 348 056' }).missing, model({ 'bygg-disp-utdelning': '-5' }).missing].map((l) => l.map((b) => [b.id, /större|negativ/.test(b.text)])),
    [[['bygg-disp-utdelning', true]], [['bygg-disp-utdelning', true]]]);
  same('a year\'s days with no figures are not asked about, and no year at all is', ids(model({ 'bygg-ar3-from': '', 'bygg-ar3-netto': '', 'bygg-ar3-resultat': '', 'bygg-ar3-soliditet': '' })), []);
  const impossible = (change) => model(change).missing.map((b) => [b.id, plain(b.text)]);
  same('a number nobody can have stops the document, and is not left out in silence', [impossible({ 'bygg-anstallda': '-1' }), impossible({ 'bygg-anstallda-fg': '-2' }), impossible({ 'bygg-antal-aktier': '0' }), impossible({ 'bygg-antal-aktier': '-500' }), impossible({ 'bygg-antal-aktier': '12,5' })], [
    [['bygg-anstallda', '”-1” kan inte vara medelantalet anställda: det ska vara noll eller mer.']], [['bygg-anstallda-fg', '”-2” kan inte vara medelantalet anställda föregående år: det ska vara noll eller mer.']],
    ...['0', '-500', '12,5'].map((v) => [['bygg-antal-aktier', `”${v}” kan inte vara antal aktier: det ska vara ett helt tal större än noll.`]])]);
  const signing = (...people) => model({}, { people: people.map(([tilltalsnamn, efternamn, roll, datum = '']) => ({ tilltalsnamn, efternamn, roll, datum })) });
  const half = signing(['Kim', 'Ek', 'Styrelseledamot'], ['Robin', '', 'Styrelseledamot'], ['', '', 'VD'], ['', '', '']);
  same('one who signs without a surname stops the document, and is not left out of it in silence; an empty row is nobody', [half.missing.map((b) => [b.id, b.text]), ids(signing(['Kim', 'Ek', 'Styrelseledamot'], ['', '', '']))], [[['bygg-underskrifter', 'Efternamn saknas på Robin och VD som skriver under.']], []]);
  same('a first name or a role that is missing is told of', signing(['', 'Ek', 'Styrelseledamot'], ['Robin', 'Ö', '']).advice.map((a) => [a.id, a.text]),
    [['bygg-underskrifter', 'Tilltalsnamn saknas för Ek, som skriver under.'], ['bygg-underskrifter', 'Roll saknas för Ö, som skriver under.']]);
  same('all of it may be paid out', ids(model({ 'bygg-disp-utdelning': '1 348 054' })), []);
  const words = model({ 'bygg-disp-utdelning': 'tusen', 'bygg-ar2-netto': 'x' }).missing;
  check('what cannot be read as a number is said, field by field, and is not taken for nought', words.length === 2 && words.every((b) => /går inte att läsa/.test(b.text)) && words.map((b) => b.id).sort().join() === 'bygg-ar2-netto,bygg-disp-utdelning', text(words));
  same('statements that do not go together', ids(model({}, { own: { koppling: new Map([['1510', '']]) } })).slice(0, 1), ['bygg-uppstallning']);
  const off = (kronor) => model({}, { own: { egnaRader: [{ nyckel: 'nyrakning', celler: { BalanseratResultat: 475837 + kronor, AretsResultatEgetKapital: -475837 } }, { nyckel: 'tillskott', celler: {} }, { nyckel: 'utdelning', celler: {} }] } });
  same('equity rows that do not add up stop the document; a krona of rounding does not, and is told', [ids(off(-500)), off(-1).missing, off(-1).advice.map((a) => [a.id, /avrundningen/.test(a.text)])], [['bygg-eget-kapital'], [], [['bygg-eget-kapital', true]]]);
  const note = N.tillEgen(model().k.noter[0]);
  note.anskaffning.ib += 10;
  const lastYear = consultant();
  lastYear.years[2].vouchers[0].rows[0][1] += 50000;
  const askew = B.parseSie(lastYear.sie({ years: 4 }).split('\r\n').filter((row) => !/^#(UB -1 1930|IB 0 1930) /.test(row)).join('\n'));
  const k2 = M.rakna(askew);
  const now = M.modell(k2, FIELDS, PEOPLE);
  check('last year\'s statements that do not go together stop the document as this year\'s do, for they are in it too', now.avvikelser.length === 0 && (now.avvikelserFg || []).length > 0
    && R.brister(now).some((b) => b.id === 'bygg-uppstallning' && /året före går inte ihop/.test(b.text)), text([now.avvikelser, now.avvikelserFg, R.brister(now)]));
  const one = M.rakna(read(consultant(), { years: 1 }));
  same('  and a file of one year, with no results for the year before, is not stopped for it', R.brister(M.modell(one, FIELDS, PEOPLE)).filter((b) => b.id === 'bygg-uppstallning'), []);
  same('a note that does not end on the balance sheet', ids(model({}, { own: { egnaNoter: { InventarierVerktygInstallationer: note } } })), ['bygg-not-InventarierVerktygInstallationer']);
}

section('what is worth a look');
for (const [what, change, opts, id, says, other] of [
  ['an account with a balance and no item', {}, { own: { koppling: new Map([['1510', '']]) } }, 'bygg-koppling', /1510 Kundfordringar har saldo/],
  ['a wrong check digit', { 'bygg-orgnr': '559999-9984' }, {}, 'bygg-orgnr', /sista siffra/],
  ['a year of more than eighteen months', { 'bygg-ar-from': '2024-07-01', 'bygg-fg-from': '2023-07-01', 'bygg-fg-tom': '2024-06-30', 'bygg-ar2-from': '2022-07-01', 'bygg-ar2-tom': '2023-06-30', 'bygg-ar3-from': '2021-07-01', 'bygg-ar3-tom': '2022-06-30' }, {}, 'bygg-ar-from', /18 månader/],
  ['a year one day more than eighteen months', { 'bygg-ar-from': '2024-12-30', 'bygg-fg-from': '2024-01-01', 'bygg-fg-tom': '2024-12-29', 'bygg-ar2-from': '2023-01-01', 'bygg-ar2-tom': '2023-12-31', 'bygg-ar3-from': '2022-01-01', 'bygg-ar3-tom': '2022-12-31' }, {}, 'bygg-ar-from', /18 månader/],
  ['a year that has not ended', {}, { today: '2026-06-30' }, 'bygg-ar-tom', /inte slut än/],
  ['years in the overview that overlap', { 'bygg-ar2-tom': '2024-12-31' }, {}, 'bygg-ar2-tom', /går in i varandra: ett slutar 2024-12-31, och nästa börjar 2024-07-01/],
  ['a gap between them', { 'bygg-ar3-tom': '2023-05-31' }, {}, 'bygg-ar3-tom', /följer inte på varandra: ett slutar 2023-05-31, och nästa börjar 2023-07-01/],
  ['a signing that has not been yet', {}, { today: '2026-10-04' }, 'bygg-datum', /^Dagen för underskriften, 2026-10-05, har inte varit än/, 'bygg-intyg-arsstamma'],
  ['a meeting that has not', {}, { today: '2026-10-27' }, 'bygg-intyg-arsstamma', /^Dagen för årsstämman, 2026-10-28, har inte varit än/],
  ['a certificate of a day to come', { 'bygg-intyg-datum': '2026-11-02' }, {}, 'bygg-intyg-datum', /^Dagen för fastställelseintyget, 2026-11-02, har inte/],
  ['one signing on a day to come', { 'bygg-intyg-arsstamma': '' }, { people: [{ tilltalsnamn: 'Kim', efternamn: 'Ek', roll: 'Styrelseledamot', datum: '2026-11-02' }] }, 'bygg-underskrifter', /^Dagen då Kim Ek skrev under, 2026-11-02, har inte/],
  ['one signing before it was written', {}, { people: [{ tilltalsnamn: 'Kim', efternamn: 'Ek', roll: 'Styrelseledamot', datum: '2026-10-04' }] }, 'bygg-underskrifter', /Kim Ek skrev enligt fälten under 2026-10-04, innan innehållet var bestämt 2026-10-05/],
  ['one signing after the meeting', {}, { people: [{ tilltalsnamn: 'Kim', efternamn: 'Ek', roll: 'Styrelseledamot', datum: '2026-10-29' }] }, 'bygg-underskrifter', /Kim Ek skrev enligt fälten under 2026-10-29, efter årsstämman 2026-10-28/],
  ['a gap between the years', { 'bygg-fg-tom': '2025-05-31' }, {}, 'bygg-fg-tom', /slutar 2025-05-31/],
  ['two years only, when there were results before them', { 'bygg-ar2-netto': '', 'bygg-ar2-resultat': '', 'bygg-ar2-soliditet': '', 'bygg-ar3-netto': '', 'bygg-ar3-resultat': '', 'bygg-ar3-soliditet': '' }, {}, 'bygg-ar2-netto', /punkt 5\.5/],
  ['a turnover that leapt, with no comment', { 'bygg-kommentar-flerar': '' }, {}, 'bygg-kommentar-flerar', /30 procent 2024\/25 och 2023\/24/],
  ['a dividend without the board\'s statement', { 'bygg-yttrande': '' }, {}, 'bygg-yttrande', /18 kap\. 4 §/],
  ['notes without vouchers behind them', {}, { vouchers: false }, 'bygg-not-InventarierVerktygInstallationer', /verifikationerna saknas/],
  ['signed before the year ended', { 'bygg-datum': '2026-06-30' }, {}, 'bygg-datum', /innan räkenskapsåret var slut/],
  ['content decided after the signing', { 'bygg-klart-datum': '2026-10-06' }, {}, 'bygg-klart-datum', /efter att årsredovisningen skrevs under/],
  ['a meeting later than six months', { 'bygg-intyg-arsstamma': '2027-01-01' }, { today: '2027-02-01' }, 'bygg-intyg-arsstamma', /senast 2026-12-31/],
  ['a meeting before the signing', { 'bygg-intyg-arsstamma': '2026-10-04' }, {}, 'bygg-intyg-arsstamma', /innan årsredovisningen skrevs under/],
  ['a certificate before the meeting', { 'bygg-intyg-datum': '2026-10-27' }, {}, 'bygg-intyg-datum', /före årsstämman/],
  ['a managing director named and not signing', { 'bygg-avgivande': 'vd' }, {}, 'bygg-underskrifter', /ingen av dem/],
  ['one signing and not named', {}, { people: [{ tilltalsnamn: 'Kim', efternamn: 'Ek', roll: 'VD', datum: '' }] }, 'bygg-avgivande', /avges bara av styrelsen/],
  ['wages and nought employees', { 'bygg-anstallda': '0' }, {}, 'bygg-anstallda', /personalkostnader/],
]) {
  const { advice } = model(change, opts);
  check(`${what}: said, and nothing else${other ? ' but what follows of it' : ''}`, advice.length === (other ? 2 : 1) && advice[0].id === id && says.test(plain(advice[0].text)) && (!other || advice[1].id === other), text(advice));
}
{
  const w = (change = {}) => {
    const k = M.rakna(read(workshop()));
    return R.rad(M.modell(k, { ...WORKSHOP, ...change }, PEOPLE), k, '2026-11-01').map((a) => a.id);
  };
  same('the workshop: its write-up, its loans, their security, and the dividend the page took for one', w(), ['bygg-eget-kapital', 'bygg-ovrigt', 'bygg-langfristiga5', 'bygg-sak-foretagsinteckningar']);
  same('each falls silent when its note is written', w({ 'bygg-ovrigt': 'Uppskrivningsfonden.', 'bygg-langfristiga5': '600 000', 'bygg-sak-foretagsinteckningar': '1 000 000' }), ['bygg-eget-kapital']);
  const byHand2 = M.rakna(read(workshop()), { egnaRader: [{ nyckel: 'utdelning', celler: { BalanseratResultat: -200000 } }] });
  check('a dividend written in by hand is not asked about', !R.rad(M.modell(byHand2, WORKSHOP, PEOPLE), byHand2, '2026-11-01').some((a) => a.id === 'bygg-eget-kapital'));
  const second = new Books('X', '559999-9991').accounts({ 1930: 'Bank', 2081: 'Aktiekapital', 2091: 'Balanserat', 2099: 'Årets resultat', 3041: 'Sålt', 8999: 'Årets resultat' });
  second.year('2024-03-01', '2024-12-31').book('2024-03-01', 'Start', [1930, 25000], [2081, -25000]).book('2024-06-01', 'Sålt', [1930, 9000], [3041, -9000]).close('2024-12-31');
  second.year('2025-01-01', '2025-12-31').book('2025-05-01', 'Balanserat', [2099, 9000], [2091, -9000]).book('2025-06-01', 'Sålt', [1930, 9500], [3041, -9500]).close('2025-12-31');
  const its = M.rakna(read(second));
  const early = Object.fromEntries(Object.keys(FIELDS).filter((id) => /^bygg-ar[23]-/.test(id)).map((id) => [id, '']));
  check('a company in its second year has no more than two years to show', !R.rad(M.modell(its, { ...WORKSHOP, ...early }, PEOPLE), its, '2026-11-01').some((a) => a.id === 'bygg-ar2-netto'));
  const k = M.rakna(read(newcomer()));
  const advice = R.rad(M.modell(k, NEWCOMER, PEOPLE), k, '2026-11-01');
  check('a loss of more than half the share capital asks for a balance sheet for liquidation purposes, and not for a tax', advice.some((a) => /25 kap\. 13 §/.test(a.text)) && !advice.some((a) => /skatt/.test(a.text)), text(advice));
  const half = (reserve) => {
    const c = new Books('X', '559999-9991').accounts({ 1930: 'Bank', 2081: 'Aktiekapital', 2099: 'Årets resultat', 2110: 'Periodiseringsfonder', 6530: 'Redovisning', 8811: 'Avsättning', 8999: 'Årets resultat' });
    c.year('2025-01-01', '2025-12-31').book('2025-01-01', 'Start', [1930, 100000], [2081, -100000]).book('2025-06-01', 'Redovisning', [6530, 60000 - reserve], [1930, reserve - 60000]).book('2025-12-31', 'Fond', [8811, reserve], [2110, -reserve]).close('2025-12-31');
    const x = M.rakna(read(c));
    return R.rad(M.modell(x, { ...NEWCOMER, 'bygg-orgnr': '559999-9991', 'bygg-ar-from': '2025-01-01' }, PEOPLE), x, '2026-11-01').filter((a) => /25 kap/.test(a.text)).map((a) => plain(a.text));
  };
  same('half the share capital is reckoned with the equity part of untaxed reserves: 40,000 and a reserve of 20,000 is more than half of 100,000, a reserve of 10,000 is not', [20000, 10000, 0].map((reserve) => half(reserve).map((t) => t.split(', mindre än hälften')[0])),
    [[], ['Eget kapital är 47 940 kr med de obeskattade reservernas del'], ['Eget kapital är 40 000 kr']]);
  const b = new Books('X', '559999-9991').accounts({ 1930: 'Bank', 1685: 'Lån till delägare', 1510: 'Kundfordringar', 2081: 'Aktiekapital', 2440: 'Leverantörsskulder', 3041: 'Sålt' });
  b.year('2025-01-01', '2025-12-31').book('2025-01-01', 'Start', [1930, 25000], [2081, -25000]).book('2025-02-01', 'Lån', [1685, 5000], [1930, -5000]).book('2025-02-01', 'Fel sida', [2440, 700], [1930, -700]).book('2025-02-01', 'Sålt', [1930, 9000], [3041, -9000]);
  const o = M.rakna(read(b));
  const said = R.rad(M.modell(o, { ...NEWCOMER, 'bygg-orgnr': '559999-9991', 'bygg-ar-from': '2025-01-01' }, PEOPLE), o, '2026-11-01').map((a) => plain(a.text)).join(' | ');
  check('a loan to an owner, a debt below nought and a profit without tax are each said', /1685 Lån till delägare/.test(said) && /Leverantörsskulder \(-700 kr\) är negativ /.test(said) && /ingen skatt är bokförd/.test(said), said);
}
same('the days that follow of the year\'s end: the meeting, the filing, the fee', [R.datum({ rakenskapsar: { tom: '2025-12-31' } }), R.datum({ rakenskapsar: { tom: '2025-08-31' }, faststallelseintyg: { datumArsstamma: '2026-01-31' } }), R.datum({ rakenskapsar: { tom: '' } })],
  [{ stamma: '2026-06-30', inlamning: '', avgift: '2026-07-31' }, { stamma: '2026-02-28', inlamning: '2026-02-28', avgift: '2026-03-31' }, null]);

/* ======================================================================
   9. The example the page has a button for
   ====================================================================== */
section('the example');
{
  const file = fs.readFileSync(path.join(__dirname, '..', 'exempel', 'exempelkonsult.se'));
  check('the file is what books.js writes', file.equals(Buffer.from(cp437(consultant().sie({ years: 4 })))), 'run: node arsredovisning/tests/books.js');
}

done();

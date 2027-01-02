/* The bookkeeping: a SIE file read, and its accounts put on the form's rows.

     node inkomstdeklaration/tests/test-books.js

   The rule everything rests on is that an account's amount ends up on one row
   and once: an asset as its debit, the rest as its credit, with the printed
   sign turned round. It is tried on every account BAS has a row for. */
'use strict';

const { check, every, done } = require('./check.js');
const S = require('../js/sru.js');
const SIE = require('../js/sru-sie.js');
const K = require('../js/sru-koppling.js');

const EDITIONS = ['2025P4', '2026P4'];
const lines = (...l) => l.join('\r\n');

/* ── Reading SIE ────────────────────────────────────────────────────────── */

const book = SIE.las(lines('#FLAGGA 0', '#PROGRAM "Bokföring \\"Ett\\"" 2.1', '#FORMAT PC8', '#SIETYP 4', '#ORGNR 559999-9991',
  '#FNAMN "Exempelbolaget AB"', '#FTYP AB', '#KPTYP EUBAS97', '#RAR 0 20260101 20261231', '#RAR -1 20250101 20251231', '#OMFATTN 20261231',
  '#KONTO 1930 "Företagskonto"', '#KONTO 3001 Försäljning', '#KONTO 4010 "Inköp"', '#SRU 1930 7281', '#SRU 1930 7999', '#SRU 3001 nej',
  '#IB 0 1930 100.00', '#UB 0 1930 250.50', '#IB -1 1930 50', '#UB 0 2099 -150.50 0', '#UB 0 1510 {1 "A"} 7',
  '#RES 0 3001 -300.75', '#RES -1 3001 -200', '#RES 0 4010 {} 5', '#RES 0 4010 150.25',
  '#VER A 1 20260101 "Text"', '{', '#TRANS 1930 {} 10', '}'));
check('the company and the program', [book.orgnr, book.namn, book.ftyp, book.kptyp, book.program, book.fel, book.varningar],
  ['559999-9991', 'Exempelbolaget AB', 'AB', 'EUBAS97', 'Bokföring "Ett" 2.1', '', []]);
check('the two years', [book.ar, book.forra], [{ fran: '2026-01-01', till: '2026-12-31' }, { fran: '2025-01-01', till: '2025-12-31' }]);
check('the balances, and not the entries', [book.ub, book.res, book.resForra], [{ 1930: 250.5, 2099: -150.5 }, { 3001: -300.75, 4010: 150.25 }, { 3001: -200 }]);
check("last year's balance is this year's opening one", book.ubForra, { 1930: 100 });
check('the codes in the file, those that are codes', book.sru, { 1930: ['7281', '7999'] });
const withUb = SIE.las(lines('#FLAGGA 0', '#RAR 0 20260101 20261231', '#IB 0 1930 1', '#UB -1 1930 2', '#UB 0 1930 3'));
check("last year's own closing balance goes first", withUb.ubForra, { 1930: 2 });

check('the accounts in order, a sub-account after its account', SIE.konton(SIE.las(lines('#FLAGGA 0', '#RES 0 3001 -1', '#UB 0 19301 1', '#UB 0 2010 -1', '#UB 0 1930 1',
  '#UB 0 1940 1', '#RES -1 4010 5', '#UB 0 1510 0'))).map(k => [k.konto, k.slag, k.saldo, k.forra]),
  [['1930', 'balans', 1, 0], ['19301', 'balans', 1, 0], ['1940', 'balans', 1, 0], ['2010', 'balans', -1, 0], ['3001', 'resultat', -1, 0], ['4010', 'resultat', 0, 5]]);

check('a balance or a result by its number, and by where the file has it when that is only one of them', SIE.konton(SIE.las(lines('#FLAGGA 0', '#RAR 0 20260101 20261231',
  '#RES 0 1930 -1', '#UB 0 3001 2', '#UB 0 1510 3', '#RES 0 1510 4', '#UB 0 4010 5', '#RES 0 4010 6'))).map(k => [k.konto, k.slag, k.saldo]),
  [['1510', 'balans', 3], ['1930', 'resultat', -1], ['3001', 'balans', 2], ['4010', 'resultat', 6]]);
check('a list in braces is one field, and what stands close after it the next', SIE.falt('#TRANS 1910 {1 "A B"}-5 20260101'), ['#TRANS', '1910', '{1 "A B"}', '-5', '20260101']);

/* å ä ö Å Ä Ö in the three character sets */
const bytes = { PC8: [0x86, 0x84, 0x94, 0x8f, 0x8e, 0x99], 'Windows-1252': [0xe5, 0xe4, 0xf6, 0xc5, 0xc4, 0xd6], 'UTF-8': [...new TextEncoder().encode('åäöÅÄÖ')] };
for (const [set, b] of Object.entries(bytes)) check(`written in ${set}`, SIE.avkoda(new Uint8Array(b)), { text: 'åäöÅÄÖ', kodning: set });
check('a long file in PC8 comes out whole', SIE.avkoda(new Uint8Array(20000).fill(0x84)).text, 'ä'.repeat(20000));

const wrong = (...l) => SIE.las(lines(...l));
check('not a SIE file', wrong('hej', '1;2;3').fel.slice(0, 36), 'Filen ser inte ut som en SIE-fil. Ex');
check('entries only, for another program to import', wrong('#FLAGGA 0', '#SIETYP 4', '#VER A 1 20260101').fel.includes('(SIE 4I)'));
check('rows that are cut short are passed over', SIE.las(lines('#FLAGGA 0', '#RAR 0 20260101 20261231', '#UB 0', '#UB 0 1930', '#UB 0 1940 x', '#UB 0 1910 5')).ub, { 1910: 5 });
{
  /* An amount as other programs write it, and what cannot be read. */
  const read = (...rows) => { const b = SIE.las(lines('#FLAGGA 0', '#RAR 0 20260101 20261231', '#UB 0 1910 1', '#RES 0 3001 -1', ...rows)); return [Object.fromEntries(b.ub), b.varningar, b.fel]; };
  const amount = (...text) => text.map(t => read(`#UB 0 1930 ${t}`)[0][1930]);
  check('a decimal comma is a decimal point', amount('250,50', '-250,5', '+1,00', '"1 000,25"', '"-12 345 678,90"', '"1\u00a0000,25"'), [250.5, -250.5, 1, 1000.25, -12345678.9, 1000.25]);
  check('and so it is where points or commas part the thousands', amount('1.000,25', '-12.345.678,90', '1,000.25', '12,345,678.90'), [1000.25, -12345678.9, 1000.25, 12345678.9]);
  check('a file with a comma in every amount has them all', (b => [Object.fromEntries(b.ub), Object.fromEntries(b.res), Object.fromEntries(b.ubForra), b.fel, b.varningar])(SIE.las(lines('#FLAGGA 0', '#RAR 0 20260101 20261231', '#IB 0 1930 10,50', '#UB 0 1930 20,25', '#RES 0 3001 -20,25'))),
    [{ 1930: 20.25 }, { 3001: -20.25 }, { 1930: 10.5 }, '', []]);
  check('an amount in two fields is one', amount('1 000.00', '-12 345,50', '1 234 567.00', '1 000', '1 050 200'), [1000, -12345.5, 1234567, 1000, 1050200]);
  check('and it is said, so that it can be compared with the books', read('#UB 0 1930 1 000.00')[1], ['Filen har belopp med mellanslag i, som 1 000.00. De är lästa som ett tal. Jämför beloppen med bokföringen.']);
  check('but what comes after an amount can be a quantity', [...amount('500.00 100.00', '500 12', '500 0', '5000 100.00', '500 125'), read('#ENHET 1930 st', '#UB 0 1930 500 100.00')[0][1930], read('#UB 0 1930 500 125')[1]], [500, 500, 500, 5000, 500, 500, []]);
  check('what cannot be read is named, and not counted', [read('#UB 0 1930 12x')[0], read('#UB 0 1930 12x')[1], read('#UB 0 1930 12x', '#RES 0 4010', '#UB -1 1930 1,000', '#RES 0 4020 -', '#IB 0 1940 5,-')[1]],
    [{ 1910: 1 }, ['Ett saldo i filen går inte att läsa och räknas inte med. Raden är #UB 0 1930 12x'],
      ['5 saldon i filen går inte att läsa och räknas inte med. De första raderna är #UB 0 1930 12x, #RES 0 4010, #UB -1 1930 1,000']]);
  check('nothing is said of what is not used: another year, or a part of an account', read('#UB -2 1930 x', '#UB 0 1930 {1 "A"} 7', '#IB -1 1930 x')[1], []);
  check('no amount that can be read: that is what it says', SIE.las(lines('#FLAGGA 0', '#RAR 0 20260101 20261231', '#UB 0 1930 x', '#RES 0 3001 y')).fel, 'Beloppen i filen går inte att läsa, som i raden #UB 0 1930 x');
}
check('where no Swedish letter decides it, a file is in the set the format prescribes', SIE.avkoda(new Uint8Array([0x41, 0xa7])).kodning, 'PC8');
check('no balances at all', wrong('#FLAGGA 0', '#KONTO 1930 Bank').fel, 'Filen har inga saldon: posterna #UB och #RES saknas.');
const YEAR = '#RAR 0 20260101 20261231';
const warned = (...l) => wrong('#FLAGGA 0', ...l).varningar.map(v => v.split('.')[0]);
check('no year in it', warned('#UB 0 1930 1', '#RES 0 3001 -1'), ['Filen säger inte vilket räkenskapsår den gäller (#RAR saknas)']);
check('another currency', warned(YEAR, '#VALUTA EUR', '#UB 0 1930 1', '#RES 0 3001 -1'), ['Bokföringen är förd i EUR']);
check('exported before the year was over', warned(YEAR, '#OMFATTN 20260630', '#UB 0 1930 1', '#RES 0 3001 -1'), ['Filen är exporterad 2026-06-30, innan räkenskapsåret slutar 2026-12-31']);
check('half of the accounts', [warned(YEAR, '#UB 0 1930 1'), warned(YEAR, '#RES 0 3001 -1')],
  [['Filen har inga resultatkonton med saldo (#RES)'], ['Filen har inga balanskonton med saldo (#UB)']]);

/* ── The rows ───────────────────────────────────────────────────────────── */

const account = (konto, saldo, more = {}) => ({ konto: String(konto), namn: '', slag: /^[12]/.test(konto) ? 'balans' : 'resultat', saldo, forra: 0, sru: [], ...more });
const place = (deklaration, accounts, val = {}) => K.koppla(accounts, { deklaration, period: '2026P4', k1: false, kontoval: {}, ...val });
const rows = (r) => Object.fromEntries([...r.varden].map(([k, v]) => [k, v.belopp]));

/* Every account BAS has a row for, in debit and in credit. */
for (const period of EDITIONS) {
  for (const [deklaration, k1] of [['INK2'], ['INK3'], ['INK4'], ['NE', false], ['NE', true]]) {
    const schema = S.blankett(S.deklaration(deklaration).rakenskapsschema, period);
    const tried = K.tabell(deklaration, k1).flatMap(([from, to]) => [...new Set([from, (from + to) >> 1, to])].flatMap(n => [[n, 1000], [n, -1000]]));
    every(`${deklaration}${deklaration === 'NE' ? (k1 ? ', K1' : ', full') : ''} ${period}: an account is on one row, once, with its sign`, tried, ([konto, saldo]) => {
      const r = place(deklaration, [account(konto, saldo)], { period, k1 });
      if (r.varden.size !== 1) return `${konto} is on ${r.varden.size} rows (${[...r.varden.keys()]})`;
      const [[code, { belopp }]] = r.varden;
      const f = schema.avKod.get(code);
      const profit = /^899/.test(konto);
      const want = f.sida === 'T' || profit ? saldo : -saldo;
      const signed = f.tecken === '-' ? -belopp : belopp;
      return signed === want ? '' : `${konto} with ${saldo} is ${belopp} on ${code} (${f.tecken}${f.sida})`;
    });
    every(`${deklaration}${deklaration === 'NE' && k1 ? ', K1' : ''} ${period}: BAS names rows that are there, in order and apart`, K.tabell(deklaration, k1).map((t, i, all) => [t, all[i - 1]]),
      ([[from, to, ...codes], before]) => (from <= to && (!before || before[1] < from) && codes.length < 3 && codes.length && codes.every(k => schema.avKod.has(k)) ? '' : `${from}-${to}`));
  }
}

check('an open choice is made once: råvaror or handelsvaror, not both', rows(place('INK2', [account(4010, 700000)])), { 7511: 700000 });
check('two accounts of a pair are taken together, the total on one row', [rows(place('INK2', [account(4950, -500), account(4951, 200)])),
  rows(place('INK2', [account(4950, 500), account(4951, -200)]))], [{ 7411: 300 }, { 7510: 300 }]);
check('in NE an open choice is made once too: depreciation on machines, a sale of equipment and a grant without VAT',
  [8850, 3001, 3790, 3970, 3980].map(n => Object.keys(rows(place('NE', [account(n, -100)]))).join()), ['7505', '7400', '7400', '7401', '7401']);
check("a row with only last year's amount, and one whose accounts cancel each other",
  [...place('INK2', [account(1510, 0, { forra: 500 }), account(1930, 40), account(1940, -40)]).varden].map(([k, v]) => [k, v.belopp, v.forra, v.konton.length]), [['7251', 0, 500, 0], ['7281', 0, 0, 2]]);
check('in NE each account goes to its own row: interest got and interest paid', Object.keys(rows(place('NE', [account(8310, -900), account(8410, 400)]))).length, 2);
check("a profit is booked in debit on 8999, a loss in credit", [rows(place('INK2', [account(8999, 5000)])), rows(place('INK2', [account(8999, -5000)]))], [{ 7450: 5000 }, { 7550: 5000 }]);
check('two accounts of a pair that cancel each other are on its first row', [...place('INK2', [account(4950, -5), account(4951, 5)]).varden].map(([k, v]) => [k, v.belopp, v.konton.length]), [['7411', 0, 2]]);
check('öre are added before they are rounded', rows(place('INK2', [account(1930, 0.5), account(1940, 0.5), account(1910, 0.4)])), { 7281: 1 });
check('halves of a krona go away from zero, in minus as in plus', [K.kronor(50), K.kronor(-50), K.kronor(49), K.kronor(-149)], [1, -1, 0, -1]);
check("last year's amount beside this year's", [...place('INK2', [account(1930, 10, { forra: 7 })]).varden].map(([k, v]) => [k, v.belopp, v.forra]), [['7281', 10, 7]]);
check('a sub-account follows its account', rows(place('INK2', [account(19301, 10)])), { 7281: 10 });

/* What decides an open choice, the strongest first. */
const why = (konto, more, val) => { const [k] = place('INK2', [account(konto, 1000, more)], val).konton; return [k.kod, k.grund, k.avviker]; };
check('nothing said: the row that stands first', why(4010, { namn: 'Inköp' }), ['7511', 'forval', '']);
check('the name says it', why(4010, { namn: 'Inköp av handelsvaror' }), ['7512', 'namn', '']);
check("the file's code goes before the name", why(4010, { namn: 'Inköp av handelsvaror', sru: ['7511'] }), ['7511', 'fil', '']);
check('your own choice goes before it all', why(4010, { namn: 'Inköp av handelsvaror', sru: ['7511'] }, { kontoval: { 4010: '7513' } }), ['7513', 'eget', '']);
check('a code in the file against BAS is told and not followed', why(1910, { sru: ['7214'] }), ['7281', 'bas', '7214']);
check('a code in the file for an account BAS has not got is followed', why(1595, { sru: ['7261'] }), ['7261', 'fil', '']);
check('a code that cannot take the account is not', why(1910, { sru: ['7410'] }), ['7281', 'bas', '']);
check('a choice that cannot take the account is not either', why(1930, {}, { kontoval: { 1930: '7410' } }), ['7281', 'bas', '']);
check('left out by you', [rows(place('INK2', [account(1930, 5)], { kontoval: { 1930: '-' } })), place('INK2', [account(1930, 5)], { kontoval: { 1930: '-' } }).okopplade.length], [{}, 0]);
check('no row: 1595 is told, 9010 is the company\'s own affair', place('INK2', [account(1595, 5), account(9010, 5)]).okopplade.map(k => k.konto), ['1595']);
check('names of rows in an association', ['Medlemsavgifter', 'Serviceavgifter', 'Gåvor'].map(namn => place('INK3', [account(3890, -10, { namn })]).konton[0].kod), ['8650', '8651', '8652']);

check('a name moves no account that BAS puts among something else', [[3890, -10], [6980, 10]].map(([n, saldo]) => place('INK3', [account(n, saldo, { namn: 'Medlemsavgifter' })]).konton[0].kod), ['8650', '8751']);

/* The rows that are two halves of one. */
const halves = (form) => [...new Map([...K.partners(S.blankett(form, '2026P4')).values()].map(p => [p.join('/'), p])).values()].map(([plus, minus]) => `${plus}/${minus}`);
check('INK2R: 3.2, 3.12–3.15, 3.23, 3.24 and the result', halves('INK2R'),
  ['7411/7510', '7414/7518', '7415/7519', '7423/7530', '7416/7520', '7421/7526', '7422/7527', '7450/7550']);
check('INK4R: 3.2, 3.11–3.13, 3.17 and the result, there and in the capital', halves('INK4R'), ['7411/7510', '7414/7518', '7415/7519', '7416/7520', '7427/7537', '7450/7550', '7312/7313']);
check('INK3R, over the column between them, and NE, which has none', [halves('INK3R'), halves('NE')], [['8655/8755', '8656/8756', '8660/8761', '8663/8763', '8685/8785'], []]);
check('under its headings, each once', K.alternativ('balans', { deklaration: 'INK2', period: '2026P4' }).map(g => g.rubrik), [...new Set(K.alternativ('balans', { deklaration: 'INK2', period: '2026P4' }).map(g => g.rubrik))]);
every('a list to choose from has every row once, and no sum', ['INK2', 'INK3', 'INK4', 'NE'].flatMap(d => ['balans', 'resultat'].map(s => [d, s])), ([d, s]) => {
  const codes = K.alternativ(s, { deklaration: d, period: '2026P4' }).flatMap(g => g.rader.map(x => x.kod));
  const schema = S.blankett(S.deklaration(d).rakenskapsschema, '2026P4');
  const pairs = K.partners(schema);
  const want = schema.falt.filter(f => (s === 'balans' ? /[TS]/ : /R/).test(f.sida) && !f.forsta && !['7314', '8685', '8785'].includes(f.kod)
    && !(pairs.has(f.kod) && pairs.get(f.kod)[1] === f.kod)).map(f => f.kod);
  return JSON.stringify(codes) === JSON.stringify(want) ? '' : `${d} ${s}`;
});

done();

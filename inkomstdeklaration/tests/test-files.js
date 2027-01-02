/* The forms, the periods, the numbers and the two files, in Node:

     node inkomstdeklaration/tests/test-files.js

   What a file should look like is written out here from Skatteverket's
   "Teknisk information om filöverföring", not taken from the page's code. The
   person numbers are the ones that text and Skatteverket's brochure on person
   numbers use as examples; the organisation numbers are outside those that are
   given out. */
'use strict';

const { check, every, done } = require('./check.js');
const S = require('../js/sru.js');
const P = require('../js/sru-prova.js');
const D = require('../js/sru-data.js');

const EDITIONS = ['2025P4', '2026P4'];

/* ── The periods ────────────────────────────────────────────────────────── */

check('the period follows the last day of the year', ['2026-01-31', '2026-04-30', '2026-05-31', '2026-06-30', '2026-07-31',
  '2026-08-31', '2026-09-30', '2026-12-31'].map(S.periodFor), ['2026P1', '2026P1', '2026P2', '2026P2', '2026P3', '2026P3', '2026P4', '2026P4']);
check('no date, no period', ['', null, '2026', '20261231', 'x'].map(S.periodFor), ['', '', '', '', '']);
check('steps between periods', [S.stega('2026P4', 1), S.stega('2026P1', -1), S.stega('2026P4', -4), S.stega('2026P2', 5), S.stega('nej', 1)],
  ['2027P1', '2025P4', '2025P4', '2027P3', '']);
check('each edition of the field codes is for four periods', ['2025P4', '2026P3', '2026P4', '2027P3'].map(p => S.utgavaFor(p)).map(u => [u.id, u.exakt]),
  [['2025P4', true], ['2025P4', true], ['2026P4', true], ['2026P4', true]]);
check('a period outside them says so', ['2024P4', '2027P4'].map(p => S.utgavaFor(p)).map(u => [u.id, u.exakt]), [['2025P4', false], ['2026P4', false]]);
check('the dates of 2026P4', S.tider('2026P4'), { test: '2026-12-15', produktion: '2027-01-07', fysisk: '2027-05-03', juridisk: '2027-08-02' });
check('the last days for a company', ['2027P1', '2027P2', '2027P3'].map(p => S.tider(p).juridisk), ['2027-12-01', '2028-01-17', '2028-04-03']);
check('no dates for a period the page has not got', S.tider('2031P1'), null);
check('the year of the books is among the periods to choose', [S.perioder('2019-12-31').includes('2019P4'), S.perioder('').includes('2019P4'),
  S.perioder('')[0]], [true, false, '2027P3']);

/* ── The forms ──────────────────────────────────────────────────────────── */

/* Row and code read off the printed forms. */
const ROWS = {
  INK2: { 1.1: '7104', 1.2: '7114', 1.4: '7132' },
  INK2R: { 2.27: '7301', 2.28: '7302', 2.29: '7321', 3.1: '7410', 3.5: '7511', 3.6: '7512', 3.25: '7528', 3.26: '7450', 3.27: '7550' },
  INK2S: { 4.1: '7650', 4.2: '7750', '4.3a': '7651', '4.3c': '7653', '4.5c': '7754', '4.6a': '7654', '4.14a': '7763', 4.15: '7670', 4.16: '7770' },
  INK4DU: {},
  NE: { B10: '7300', R1: '7400', R2: '7401', R11: '7440', R12: '7600', R43: '7714', R47: '7630', R48: '7730' },
};
for (const edition of EDITIONS) {
  const forms = S.blanketter(edition).map(n => S.blankett(n, edition));
  const fields = forms.flatMap(b => b.falt.map(f => ({ b, f })));
  for (const [form, rows] of Object.entries(ROWS)) {
    const b = S.blankett(form, edition);
    check(`${edition}: ${form}, the codes of its rows`, Object.fromEntries(Object.keys(rows).map(p => [p, (b.falt.find(f => f.punkt === p) || {}).kod])), rows);
  }
  every(`${edition}: no code twice on a form`, forms, b => (b.avKod.size === b.falt.length ? '' : b.namn));
  every(`${edition}: every form has a name, a text and a kind of filer`, forms, b => (b.titel && b.om && /^(fysisk|juridisk|bada)$/.test(b.vem) ? '' : b.namn));
  every(`${edition}: every field has a text and a type the page knows`, fields, ({ b, f }) => (f.text && (P.granser(f.typ)
    || /^(Datum|Orgnr|Str_|Landkod|BetalningsAr)/.test(f.typ)) ? '' : `${b.namn} ${f.kod} ${f.typ}`));
  every(`${edition}: every rule names codes on the same form`, fields, ({ b, f }) => {
    const codes = (f.regel.match(/\d{4}/g) || []);
    return codes.every(k => b.avKod.has(k)) ? '' : `${b.namn} ${f.kod}: ${f.regel}`;
  });
  every(`${edition}: Ja and Nej belong together both ways`, fields.filter(({ f }) => f.svar), ({ b, f }) => {
    const other = b.avKod.get(f.par);
    return other.par === f.kod && other.fraga === f.fraga && other.svar !== f.svar ? '' : `${b.namn} ${f.kod}`;
  });
  every(`${edition}: every declaration's forms are there`, D.DEKLARATIONER.flatMap(d => d.blanketter.map(n => [d.id, n])),
    ([d, n]) => (S.blankett(n, edition) ? '' : `${d}: ${n}`));
}
check('the periods to choose from: every one a form can be for, and three years back', [S.perioder('').length, S.perioder('').at(-1), S.perioder('').every((p, i, all) => !i || p < all[i - 1])], [20, '2022P4', true]);
check('the forms in the order they are numbered', (n => ['K2', 'K4', 'K9', 'K10', 'K10A', 'K11', 'N3A', 'N9', 'N12'].map(x => n.indexOf(x)).every((x, i, all) => x >= 0 && (!i || x > all[i - 1])))(S.blanketter('2026P4')));
check('2026P4 has a form that 2025P4 had not', [S.blanketter('2025P4').includes('N12'), S.blanketter('2026P4').includes('N12')], [false, true]);
check('NE lost a field in 2026P4', [!!S.faltkod('NE', '8008', '2025P4'), !!S.faltkod('NE', '8008', '2026P4')], [true, false]);
check('a period between the editions has the earlier one', !!S.faltkod('NE', '8008', '2026P3'));

/* ── The numbers ────────────────────────────────────────────────────────── */

const DAY = new Date(2026, 11, 22);
const id = (t) => S.nummer(t, DAY);
check("Skatteverket's own examples", ['111111-1116', '030910+1416', '640823-3234', '556000-0100'].map(t => id(t).id),
  ['201111111116', '190309101416', '196408233234', '165560000100']);
check('what kind of number it is', ['559999-9991', '640823-3234', '701063-2391', '164008233234'].map(t => id(t).slag), ['org', 'person', 'samordning', '']);
check('twelve digits are taken as they are', ['19640823-3234', '196408233234', '16559999-9991', '165599999991'].map(t => id(t).id),
  ['196408233234', '196408233234', '165599999991', '165599999991']);
check('spaces, a long dash and a VAT number', ['559999 9991', '559999–9991', 'SE559999999101', 'se559999999101'].map(t => id(t).id),
  Array(4).fill('165599999991'));
check('a birthday still to come this year was in the last century', [S.nummer('261223-0001', DAY).id, S.nummer('261222-0001', DAY).id],
  ['192612230001', '202612220001']);
check('the check digit', [id('559999-9991').fel, id('559999-9992').fel], ['', 'kontrollsiffran, den sista, stämmer inte']);
check('a wrong check digit still gives the number', id('559999-9992').id, '165599999992');
/* The last digit is worked out here: each second digit doubled, the sum of all digits a whole ten. */
const whole = (nine) => nine + (10 - [...nine.replace(/\D/g, '')].reduce((sum, c, i) => sum + [...String(c * (2 - i % 2))].reduce((a, x) => a + Number(x), 0), 0) % 10) % 10;
check('the check digit as it is counted here', ['640823-323', '556000-010', '111111-111'].map(whole), ['640823-3234', '556000-0100', '111111-1116']);
check('a coordination number is the day and sixty', ['640861-323', '640891-323', '640860-323', '640892-323'].map(n => id(whole(n))).map(n => [n.slag, n.fel]),
  [['samordning', ''], ['samordning', ''], ['', 'numret börjar inte med ett datum som finns'], ['', 'numret börjar inte med ett datum som finns']]);
check('born on the day that is only there some years', [id(whole('000229-123')).id.slice(0, 8), id(`19${whole('000229-123')}`).fel, id(`19${whole('960229-123')}`).fel], ['20000229', 'numret börjar inte med ett datum som finns', '']);
every('what is no number says why', ['', '12345', '640832-3234', 'abc', '99559999-9991', '16640823-3234'], t => (id(t).id || !id(t).fel ? t : ''));
check('its digits as they stand when they make no number', ['12345', 'abc', null, '559999-9991'].map(S.identitet), ['12345', '', '', '165599999991']);
check('as it is read', [S.visaNummer('165599999991'), S.visaNummer('196408233234'), S.visaNummer('12')], ['559999-9991', '19640823-3234', '12']);

/* ── The characters ─────────────────────────────────────────────────────── */

check('signs a word processor puts in', S.filtext('Kap 3 – 4: “Åsa’s”…\u00a05\u202f000'), { text: "Kap 3 - 4: \"Åsa's\"... 5 000", frammande: [] });
check('letters that cannot be written, named once', S.filtext('Łódź Ł 漢'), { text: '?ód? ? ?', frammande: ['Ł', 'ź', '漢'] });
check('a decomposed letter is put together', S.filtext('A\u030asa').text, 'Åsa');
check('one line of it', S.filtext(' a\r\nb\tc  d ').text, 'a b c d');
check('ISO 8859-1, a byte a letter', [...S.latin1('Åäö é')], [0xc5, 0xe4, 0xf6, 0x20, 0xe9]);
check('read back from both', [S.avkoda(new Uint8Array([0xc5, 0xe4])), S.avkoda(new TextEncoder().encode('Åä'))], ['Åä', 'Åä']);

/* ── INFO.SRU and BLANKETTER.SRU ────────────────────────────────────────── */

const WHEN = { datum: '20270201', tid: '120000' };
check('INFO.SRU, the records in their order', S.infoSru({ orgnr: '559999-9991', namn: 'Exempelbolaget AB', adress: 'Gatan 1', postnr: '753 34',
  postort: 'Uppsala', kontakt: 'Alex Exempelsson', email: 'a@example.com', telefon: '018-00 00 00', ...WHEN }), [
  '#DATABESKRIVNING_START', '#PRODUKT SRU', '#SKAPAD 20270201 120000', '#PROGRAM kvot ab inkomstdeklaration.html', '#FILNAMN BLANKETTER.SRU',
  '#DATABESKRIVNING_SLUT', '#MEDIELEV_START', '#ORGNR 165599999991', '#NAMN Exempelbolaget AB', '#ADRESS Gatan 1', '#POSTNR 75334',
  '#POSTORT Uppsala', '#KONTAKT Alex Exempelsson', '#EMAIL a@example.com', '#TELEFON 018-00 00 00', '#MEDIELEV_SLUT', ''].join('\r\n'));
check('INFO.SRU without what is optional', S.infoSru({ orgnr: '559999-9991', namn: 'A', postnr: '75334', postort: 'B', ...WHEN }).split('\r\n').slice(6),
  ['#MEDIELEV_START', '#ORGNR 165599999991', '#NAMN A', '#POSTNR 75334', '#POSTORT B', '#MEDIELEV_SLUT', '']);

const long = S.infoSru({ orgnr: '559999-9991', namn: 'N'.repeat(300), adress: 'A'.repeat(300), postort: 'O'.repeat(300), telefon: '0'.repeat(20), ...WHEN }).split('\r\n');
check('no longer than a record may be', ['#NAMN ', '#ADRESS ', '#POSTORT ', '#TELEFON '].map(k => long.find(l => l.startsWith(k)).length - k.length), [250, 250, 250, 15]);
check('the time a file is made, always with two digits', [S.stampel(new Date(2027, 0, 5, 7, 8, 9)), S.stampel(new Date(2026, 11, 22, 23, 59, 59))],
  [{ datum: '20270105', tid: '070809' }, { datum: '20261222', tid: '235959' }]);

const main = { orgnr: '559999-9991', namn: 'Exempelbolaget AB', ...WHEN };
const file = S.blanketterSru([
  { namn: 'INK2R', period: '2026P4', ident: null, varden: new Map([['7450', '1'], ['7410', '100'], ['7012', '20261231'], ['7011', '20260101'], ['7302', '-5']]) },
  { namn: 'INK2S', period: '2026P4', ident: null, varden: new Map() },
  { namn: 'K10', period: '2026P4', ident: { orgnr: '640823-3234', namn: 'Alex Exempelsson' }, varden: new Map([['4511', '7'], ['9999', '1']]) },
], main);
check("BLANKETTER.SRU: the form's own order, no empty form, another person's own number", file, [
  '#BLANKETT INK2R-2026P4', '#IDENTITET 165599999991 20270201 120000', '#NAMN Exempelbolaget AB', '#UPPGIFT 7011 20260101', '#UPPGIFT 7012 20261231',
  '#UPPGIFT 7302 -5', '#UPPGIFT 7410 100', '#UPPGIFT 7450 1', '#BLANKETTSLUT',
  '#BLANKETT K10-2026P4', '#IDENTITET 196408233234 20270201 120000', '#NAMN Alex Exempelsson', '#UPPGIFT 4511 7', '#UPPGIFT 9999 1', '#BLANKETTSLUT',
  '#FIL_SLUT', ''].join('\r\n'));

const back = S.lasBlanketterSru(file);
check('read back', [back.fel, back.block.map(b => [b.namn, b.period, b.orgnr, b.vem, Object.fromEntries(b.varden)])], [[], [
  ['INK2R', '2026P4', '165599999991', 'Exempelbolaget AB', { 7011: '20260101', 7012: '20261231', 7302: '-5', 7410: '100', 7450: '1' }],
  ['K10', '2026P4', '196408233234', 'Alex Exempelsson', { 4511: '7', 9999: '1' }]]]);
const other = S.lasBlanketterSru('#BLANKETT ink2 - 2025P4\n#IDENTITET 165599999991 20260101 1\n#SYSTEMINFO x y\n#UPPGIFT\t7104\t12\n#UPPGIFT 7104 13\n#BLANKETTSLUT\n#UPPGIFT 1 2\n#HEJ\n#FIL_SLUT');
check("another program's file: tabs, small letters, a code given twice", [other.block.length, other.block[0].namn, other.block[0].varden.get('7104')], [1, 'INK2', '12']);
check('and what was wrong with it', other.fel, ['INK2 har fältkoden 7104 två gånger. Den första gäller.', 'En uppgift står utanför blankettblocken: 1 2', 'Okänd post #HEJ.']);
check('a file with no form in it', S.lasBlanketterSru('#FIL_SLUT').fel, ['Filen innehåller inga blankettblock.']);
check('INFO.SRU read', S.lasInfoSru('#MEDIELEV_START\r\n#ORGNR 165599999991\r\n#NAMN  Exempelbolaget AB \r\n#POSTNR 75334\r\n#FAX 1\r\n'),
  { orgnr: '165599999991', namn: 'Exempelbolaget AB', postnr: '75334' });
check('what kind of file it is', ['#DATABESKRIVNING_START', '#BLANKETT INK2-2026P4', '\r\n#FLAGGA 0', '{"slag":1}', 'hej', '', '#KONTO 1930 "Bank"'].map(S.filslag),
  ['info', 'blanketter', 'sie', 'utkast', '', '', 'sie']);
check('a letter on one line', S.brevtext('Rad 1\r\nRad "2"\n\nRad – 4'), "Rad 1\\nRad '2'\\n\\nRad - 4");

/* ── What is typed in a field ───────────────────────────────────────────── */

const f = (form, code) => S.faltkod(form, code, '2026P4');
const kr = f('INK2R', '7410');
const read = (field, texts) => texts.map(t => P.tolka(field, t).varde);
check('amounts as they are written', read(kr, ['12 345', '12\u00a0345', '12.345', '12.345.678', '1.234,56', '1,234.56', "12'345", '12345 kr', '12 345:-', '+7', '007', '0']),
  ['12345', '12345', '12345', '12345678', '1235', '1235', '12345', '12345', '12345', '7', '7', '0']);
check('öre are rounded, halves away from zero', [read(kr, ['250000,4', '250000,50', '0,4']), read(f('INK2R', '7302'), ['−3,5', '-0,4', '3,5'])],
  [['250000', '250001', '0'], ['-4', '0', '4']]);
check('signs before and after, short and long', read(f('INK2R', '7302'), ['-500', '−500', '–500', '500-', '- 500']), Array(5).fill('-500'));
check('what is no amount', ['tolv', '12a', '1,234', '1,2,3', '--5', '1 000,345'].map(t => { const r = P.tolka(kr, t); return [!!r.fel, r.tal]; }), Array(6).fill([true, null]));
check('no minus on a profit, whose sign is printed; one on sales, where the field allows it', [P.tolka(f('INK2R', '7450'), '-5').fel, P.tolka(kr, '-5')],
  ['får inte vara negativt: tecknet står förtryckt på blanketten', { varde: '-5', tal: -5, fel: '' }]);
check('a number of shares is not in kronor', [P.tolka(f('K4', '3100'), '10,5').fel, P.tolka(f('K4', '3100'), '10').varde], ['ska vara ett helt tal', '10']);
check('dates', read(f('INK2', '7011'), ['2026-01-01', '20260101', '2026/1/1', '2026.01.01', ' 2026-01-01 ', '2026-02-30', '2026-13-01', '1 jan']),
  ['20260101', '20260101', '20260101', '20260101', '20260101', '', '', '']);
check('a year before the year 100 is a slip of the pen', P.datum('0026-01-01'), '');
check('shown again as they are read', [P.visa(kr, '1234567'), P.visa(f('INK2R', '7302'), '-1234'), P.visa(f('INK2', '7011'), '20260101'), P.visa(f('K10', '4530'), '165599999991')],
  ['1\u00a0234\u00a0567', '−1\u00a0234', '2026-01-01', '559999-9991']);
check('a tick', [P.tolka(f('NE', '7021'), 'x').varde, P.tolka(f('NE', '7021'), 'nej').fel], ['X', 'är en kryssruta: X eller tomt']);
check('signs the file cannot hold, in a letter and in a field', [P.tolka(f('FRI', '99'), 'Łódź').fel, P.tolka({ typ: 'Str_36' }, 'Łódź').fel], Array(2).fill('har tecken som inte går att skriva i filen: Ł ź'));
check('a letter that is too long', [P.tolka(f('FRI', '99'), 'x'.repeat(4000)).fel, !!P.tolka(f('FRI', '99'), 'x'.repeat(4001)).fel], ['', true]);

/* What a field holds when it has been read reads the same again. */
every('every kind of field reads what it shows', EDITIONS.flatMap(e => S.blanketter(e).flatMap(n => S.blankett(n, e).falt)), x => {
  const g = P.granser(x.typ);
  const sample = g ? (g.decimaler ? '1.5' : String(Math.min(1234, g.max))) : /^Datum/.test(x.typ) ? '20260131' : /^Orgnr_Id_P/.test(x.typ) ? '196408233234'
    : /^Orgnr/.test(x.typ) ? '165599999991' : x.typ === 'Str_X' ? 'X' : x.typ === 'Landkod_EES' ? 'FI' : x.typ === 'BetalningsAr' ? '2026' : 'Text';
  const again = P.tolka(x, P.visa(x, sample));
  return again.varde === sample && !again.fel ? '' : `${x.kod} ${x.typ}: ${sample} -> ${JSON.stringify(again)}`;
});

/* The rules between fields: vinst or förlust, never both. */
const vinst = f('INK2R', '7450');
{
  /* The rules Skatteverket writes beside a field, in the four forms they have. */
  const rule = (regel, values) => P.bryter({ regel }, k => values[k] || '');
  check('a rule between fields: not with, only with, not with an amount, not with one over nought', [
    [rule('!10/11', { 11: '5' }), rule('!10/11', { 12: '5' })], [rule('?10/11', {}), rule('?10/11', { 10: '0' })],
    [rule('!10<>0', { 10: '0' }), rule('!10<>0', { 10: '-5' })], [rule('!10>0', { 10: '-5' }), rule('!10>0', { 10: '0' }), rule('!10>0', { 10: '5' })], rule('!10 ?11', { 10: '1' })], [
    [[{ slag: 'uteslut', koder: ['11'] }], []], [[{ slag: 'krav', koder: ['10', '11'] }], []],
    [[], [{ slag: 'uteslut', koder: ['10'] }]], [[], [], [{ slag: 'uteslut', koder: ['10'] }]], [{ slag: 'uteslut', koder: ['10'] }, { slag: 'krav', koder: ['11'] }]]);
}
check('nought is written without a sign', [P.visaTal(0), P.visaTal(-1), P.visaTal(-1234.5), P.visa({ typ: 'Numeriskt_B' }, '0')], ['0', '−1', '−1\u00a0234,5', '0']);
{
  const letter = S.blankett('FRI', '2026P4').falt[0];
  const short = { typ: 'Str_36' };
  check('a text that is too long says how long it is', [P.tolka(letter, 'a'.repeat(4000)).fel, P.tolka(letter, 'a'.repeat(4001)).fel, P.tolka(short, 'a'.repeat(36)).fel, P.tolka(short, 'a'.repeat(37)).fel],
    ['', 'får vara högst 4 000 tecken och är 4\u00a0001', '', 'får vara högst 36 tecken och är 37']);
}
{
  const letter = S.blankett('FRI', '2026P4').falt[0];
  const short = { typ: 'Str_36' };
  const none = 'får inte innehålla tecknet #';
  check('the sign # is for the file’s own, in a letter too', [P.tolka(letter, 'Faktura #12\nmer').fel, P.tolka(short, 'nr #1').fel, P.tolka(letter, 'Faktura 12\nmer').fel, P.tolka(letter, 'ł #').fel], [none, none, '', 'har ett tecken som inte går att skriva i filen: ł']);
  /* These two end a line where text is read, but not a record. */
  const odd = S.lasBlanketterSru(['#BLANKETT N9-2026P4', '#IDENTITET 165599999991 20270201 120000', '#NAMN Ett\u2028två AB', '#UPPGIFT 7011 20260101\u2029', '\u2028', '#BLANKETTSLUT', '#FIL_SLUT'].join('\r\n'));
  check('a line separator inside a record is a space', [odd.block.map(b => [b.namn, b.vem, Object.fromEntries(b.varden)]), odd.fel], [[['N9', 'Ett två AB', { 7011: '20260101' }]], []]);
  check('and so it is in the sender’s file, and in what is written', [S.lasInfoSru('#MEDIELEV_START\n#NAMN Ett\u2029två\n#MEDIELEV_SLUT').namn, S.filtext('Ett\u2029två\u2028tre')], ['Ett två', { text: 'Ett två tre', frammande: [] }]);
}
check('two rows that exclude each other', [P.bryter(vinst, k => ({ 7550: '5' }[k] || '')), P.bryter(vinst, () => '')],
  [[{ slag: 'uteslut', koder: ['7550'] }], []]);

done();

/* The work itself: what can be done to it, how it is kept, and what the page,
   the printout and the workbook make of it.

     node inkomstdeklaration/tests/test-work.js

   There is no browser here. The storage is a stand-in, and the HTML the page is
   drawn with is read by the small reader below, which accepts only tags that
   are closed in order and attributes in quotes. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { check, every, thrown, done } = require('./check.js');
const S = require('../js/sru.js');
const SIE = require('../js/sru-sie.js');
const P = require('../js/sru-prova.js');
const R = require('../js/sru-rakna.js');
const C = require('../js/sru-kontroll.js');
const A = require('../js/sru-arbete.js');
const U = require('../js/sru-utkast.js');
const X = require('../js/sru-exempel.js');
const V = require('../js/sru-visa.js');
const L = require('../js/sru-underlag.js');
const D = require('../js/sru-data.js');

const TODAY = '2027-02-01';
const DECLARATIONS = ['INK2', 'INK3', 'INK4', 'NE'];

function withBook(d, period = '2026P4', change = (t) => t) {
  const book = SIE.las(change(X.sie(d, period)));
  return A.medBok(A.nytt('INK2', period, 'x'), book, SIE.konton(book), 'bok.se', 'cp437');
}
function calc(w, today = TODAY) {
  const u = A.underlag(w, today);
  const r = R.rakna(u);
  return { u, r, notes: C.kontrollera(u, r) };
}
const firstOf = (w, form, n = 0) => w.block.filter(b => b.namn === form)[n];
const cellOf = (w, id, code) => { const { r } = calc(w); return r.hamta(r.block.find(b => b.id === id), code); };
const names = (w) => w.block.map(b => b.namn);

/** Freeze a work all the way down: an action that changes it throws. */
function frozen(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of o instanceof Map ? o.values() : Object.values(o)) frozen(v);
  }
  return o;
}

/* ── A new work ─────────────────────────────────────────────────────────── */

check('the forms each declaration starts with', DECLARATIONS.map(d => names(A.nytt(d, '2026P4'))),
  [['INK2', 'INK2R', 'INK2S'], ['INK3R', 'INK3S'], ['INK4R', 'INK4S', 'INK4DU', 'INK4DU'], ['NE']]);
check('the usual financial year of each period', ['P1', 'P2', 'P3', 'P4'].map(p => A.rakenskapsar(`2026${p}`)), [
  { fran: '2025-05-01', till: '2026-04-30' }, { fran: '2025-07-01', till: '2026-06-30' },
  { fran: '2025-09-01', till: '2026-08-31' }, { fran: '2026-01-01', till: '2026-12-31' }]);
every('and its last day belongs to it', S.perioder('').filter(p => S.tider(p)), p => (S.periodFor(A.rakenskapsar(p).till) === p ? '' : p));
check('the period to begin with is the last whole year that files can be tested for',
  ['2026-01-10', '2026-12-14', '2026-12-15', '2027-06-01'].map(A.standardperiod), ['2025P4', '2025P4', '2026P4', '2026P4']);
check('a new work is empty', [A.harInnehall(A.nytt('INK2', '2026P4')), A.harEget(A.nytt('INK2', '2026P4'))], [false, false]);
check('two new works are kept in two places', A.nytt('NE', '2026P4').id !== A.nytt('NE', '2026P4').id);

/* ── What is written ────────────────────────────────────────────────────── */

const start = frozen(withBook('INK2'));
const [INK2, INK2R, INK2S] = start.block.map(b => b.id);
let w = A.skriv(start, INK2R, '7450', '5');
check('a value written is the row’s own', [firstOf(w, 'INK2R').egna, firstOf(start, 'INK2R').egna], [{ 7450: '5' }, {}]);
check('a row that is emptied, with an amount worked out, stays empty', A.skriv(start, INK2R, '7450', '', '211608').block[1].egna, { 7450: '' });
check('and without one is not filled in', A.skriv(w, INK2R, '7450', ' ', '').block[1].egna, {});
check('taking away what is written', A.aterstall(w, INK2R, '7450').block[1].egna, {});

const leave = (code, text) => { const n = A.skriv(start, INK2R, code, text); return A.lamna(n, INK2R, code, cellOf(n, INK2R, code)).block[1].egna; };
check('left: the amount worked out, typed, is not a value of one’s own', [leave('7410', '1850000'), leave('7410', ' 1 850 000 ')], [{}, {}]);
check('left: another amount is written as it is shown', leave('7410', '1234567'), { 7410: P.visaTal(1234567) });
check('left: what cannot be read is left as it is', leave('7410', '12x'), { 7410: '12x' });
check('left: a code the form has not got', leave('9999', '5'), { 9999: '5' });
check('left: a row with nothing written', A.lamna(start, INK2R, '7410', cellOf(start, INK2R, '7410')), start);

{
  const yes = S.blankett('INK2S', '2026P4').falt.find(f => f.svar === 'Ja');
  const ticked = A.kryssa(start, INK2S, yes.kod, true);
  check('a box ticked', firstOf(ticked, 'INK2S').egna, { [yes.kod]: 'X' });
  check('Yes and No shut each other out', firstOf(A.kryssa(ticked, INK2S, yes.par, true), 'INK2S').egna, { [yes.par]: 'X' });
  check('and unticked', firstOf(A.kryssa(ticked, INK2S, yes.kod, false), 'INK2S').egna, {});
  const ne = A.nytt('NE', '2026P4', 'x');
  const k1 = { ...ne, k1: false };
  check('a box the page has ticked can be unticked', firstOf(A.kryssa(k1, 'b1', '7023', false, 'X'), 'NE').egna, { 7023: '' });
  check('and ticked again it is the page’s own', firstOf(A.kryssa(A.kryssa(k1, 'b1', '7023', false, 'X'), 'b1', '7023', true, 'X'), 'NE').egna, {});
}

/* ── The forms ──────────────────────────────────────────────────────────── */

{
  const hb = frozen(withBook('INK4'));
  const more = A.laggTill(hb, 'INK4DU');
  check('a form comes after the others of its kind', [names(more.arbete), more.arbete.block[4].id === more.id], [['INK4R', 'INK4S', 'INK4DU', 'INK4DU', 'INK4DU'], true]);
  check('also when the first of them stands first', names(A.laggTill(A.laggTill(A.nytt('NE', '2026P4'), 'NEA').arbete, 'NE').arbete), ['NE', 'NE', 'NEA']);
  check('and one of a new kind last', names(A.laggTill(hb, 'N9').arbete), [...names(hb), 'N9']);
  const gone = A.laggTill(A.taBort(more.arbete, more.id), 'INK4DU');
  check('a form taken away does not lend its place to the next', [gone.id !== more.id, new Set(gone.arbete.block.map(b => b.id)).size], [true, 5]);
  check('a form for somebody else', firstOf(A.medIdent(hb, 'b3', { orgnr: '640823-3234', namn: 'Kim' }), 'INK4DU').ident, { orgnr: '640823-3234', namn: 'Kim' });
}
{
  const ek = frozen(withBook('INK3'));
  const { r } = calc(ek);
  const b = r.block.find(x => x.namn === 'INK3R');
  const pairs = b.def.falt.filter(f => f.forsta && r.hamta(b, f.forsta).varde);
  const both = A.kopieraKolumn(ek, r, b.id);
  const after = calc(both).r;
  every('the second column of INK3R has the first one’s amounts', pairs, f => (after.hamta(after.block[0], f.kod).varde === r.hamta(b, f.forsta).varde ? '' : f.kod));
  const one = A.kopieraKolumn(ek, r, b.id, pairs[0].forsta);
  check('or one row’s', Object.keys(firstOf(one, 'INK3R').egna), [pairs[0].kod]);
  const own = A.skriv(ek, b.id, pairs[0].kod, '7');
  check('an amount that is there already stays', firstOf(A.kopieraKolumn(own, calc(own).r, b.id), 'INK3R').egna[pairs[0].kod], '7');
}

/* ── Declaration, period and year ───────────────────────────────────────── */

{
  const written = A.flytta(A.skriv(start, INK2R, '7450', '5'), '4010', '7512');
  const other = A.medDeklaration(written, 'INK3');
  check('another declaration: its forms, the same books', [names(other), other.bok.fil, other.konton.length, other.kontoval, A.harEget(other)], [['INK3R', 'INK3S'], 'bok.se', start.konton.length, {}, false]);
  check('the same declaration changes nothing', A.medDeklaration(written, 'INK2') === written);
}
const plain = frozen(A.nytt('INK2', '2026P4', 'x'));
check('the year follows the period', A.medPeriod(plain, '2026P2').ar, { fran: '2025-07-01', till: '2026-06-30' });
check('until somebody has said which it is', A.medPeriod(A.medAr(plain, 'fran', '2026-03-01'), '2026P2').ar, { fran: '2026-03-01', till: '2026-12-31' });
check('and the period follows the year’s last day', ['2026-04-30', '20260831', '2026-12-31', '2027-01-31'].map(t => A.medAr(plain, 'till', t).period), ['2026P1', '2026P3', '2026P4', '2027P1']);
check('a day that cannot be read leaves the period', (({ ar, period }) => [ar.till, period])(A.medAr(plain, 'till', '2026-02-30')), ['', '2026P4']);

/* ── Books and files ────────────────────────────────────────────────────── */

const formOf = (ftyp, orgnr = '', kptyp = '') => A.deklarationFor({ ftyp, orgnr, kptyp });
check('the declaration a book belongs to: by the form of the company', ['AB', 'EK', 'BRF', 'HB', 'KB', 'E', 'I', 'S'].map(f => formOf(f)), ['INK2', 'INK2', 'INK2', 'INK4', 'INK4', 'NE', 'INK3', 'INK3']);
check('by its number', ['559999-9991', '769999-9996', '802999-9995', '969999-9992', '640823-3234', '701063-2391'].map(n => formOf('', n)), ['INK2', 'INK2', 'INK3', 'INK4', 'NE', 'NE']);
check('by the chart of accounts, and otherwise not at all', [formOf('', '', 'NE_K1'), formOf('', '', 'EUBAS97'), formOf('X', '1')], ['NE', '', '']);

const book = (d, change) => SIE.las((change || (t => t))(X.sie(d, '2026P4')));
check('another company, another year, or neither', [A.skiljer(plain, book('INK2')), A.skiljer(start, book('INK2')), A.skiljer(start, book('INK3')),
  A.skiljer(start, SIE.las(X.sie('INK2', '2025P4')))], ['', '', 'annan', 'ar']);
{
  const typed = A.skriv({ ...plain, ident: { orgnr: '', namn: 'Mitt namn' } }, 'b2', '7450', '5');
  const b = book('NE');
  const got = A.medBok(typed, b, SIE.konton(b), 'ne.se');
  check('a book put into something begun leaves the declaration, the name and what is written', [got.deklaration, got.ident.namn, firstOf(got, 'INK2R').egna], ['INK2', 'Mitt namn', { 7450: '5' }]);
  check('a book on an empty page decides it all', (({ deklaration, period, k1, ident, ar }) => [deklaration, period, k1, ident.namn === b.namn, ar])(A.medBok(plain, b, SIE.konton(b), 'ne.se')),
    ['NE', '2026P4', true, true, { fran: '2026-01-01', till: '2026-12-31' }]);
  const broken = SIE.las(X.sie('INK2', '2026P4').replace(/#RAR 0 .*/, '#RAR 0 20250701 20260630'));
  check('the period too, by the year in the book', (({ period, ar, arEget }) => [period, ar.till, arEget])(A.medBok(plain, broken, SIE.konton(broken), 'x.se')), ['2026P2', '2026-06-30', true]);
  check('the book taken away again', (({ bok, konton, kontoval, godtagna }) => [bok, konton, kontoval, godtagna])(A.utanBok(A.flytta(start, '4010', '7512'))), [null, [], {}, {}]);
}
{
  const schema = S.blankett('INK2R', '2026P4');
  const minus = schema.falt.find(f => f.kod === '7510');
  check('an account moved: to a row, to a pair by its plus, to none, and back',
    ['7512', minus.kod, '-', ''].map(k => A.flytta(start, '4010', k).kontoval), [{ 4010: '7512' }, { 4010: '7411' }, { 4010: '-' }, {}]);
}

/* ── The files opened again ─────────────────────────────────────────────── */

const stamp = { datum: '20270201', tid: '120000' };
const fileOf = (work) => { const { u, r } = calc(work); return S.blanketterSru(R.filblock(r), { ...u.ident, ...stamp }); };
for (const d of DECLARATIONS) {
  const made = withBook(d);
  const { block, fel } = S.lasBlanketterSru(fileOf(made));
  const { arbete: back, utanfor } = A.oppnaBlanketter(block);
  check(`${d}: opened from its own file`, [fel, back.deklaration, back.period, back.ident.orgnr, back.ident.namn, back.ar, utanfor], [[], d, '2026P4', made.ident.orgnr, made.ident.namn, made.ar, []]);
  /* A total is not one's own: it is worked out again when a row above it changes. */
  const cells = calc(back).r.block.flatMap(b => [...b.falt.values()]);
  const amounts = back.block.flatMap(b => Object.entries(b.egna)).filter(([, v]) => /\d{4}/.test(v) && !/^\d{4}-\d\d-\d\d$/.test(v));
  check(`${d}: amounts are written as they are read`, [amounts, back.block.some(b => Object.values(b.egna).some(v => /^\d{1,3}(\u00a0\d{3})+$/.test(v)))], [[], true]);
  every(`${d}: nothing written that the page works out itself`, cells, c => (c.eget && c.auto && c.auto === c.varde ? `${c.varde}` : ''));
}
{
  const other = A.oppnaBlanketter(S.lasBlanketterSru(fileOf(A.skriv(withBook('INK2'), 'b3', '7670', '99'))).block).arbete;
  check('a total that is not the sum of its rows stays as the file has it', (c => [c.varde, c.eget, c.auto])(cellOf(other, 'b3', '7670')), ['99', true, cellOf(withBook('INK2'), 'b3', '7670').varde]);
}
{
  /* A file that says there was a loss, where its rows make a profit: what it has not got is not put beside it. */
  const file = (forms) => S.blanketterSru(Object.entries(forms).map(([namn, codes]) => ({ namn, period: '2026P4', varden: new Map(Object.entries({ 7011: '20260101', 7012: '20261231', ...codes })), ident: null })), { orgnr: '559999-9991', namn: 'x', ...stamp });
  const open = (text) => A.oppnaBlanketter(S.lasBlanketterSru(text).block).arbete;
  const uppgifter = (text) => text.match(/#(BLANKETT|UPPGIFT) .*/g).map(l => l.trim());
  const pairs = (w) => calc(w).notes.filter(n => /båda vara ifyllda/.test(n.text)).length;
  const loss = file({ INK2: { 7114: '5' }, INK2R: { 7410: '100', 7550: '5' }, INK2S: { 7750: '5', 7770: '5' } });
  check('the other one of two rows is not worked out beside the one in the file', [uppgifter(fileOf(open(loss))), pairs(open(loss))], [uppgifter(loss), 0]);
  const profit = file({ INK2: { 7104: '5' }, INK2R: { 7511: '100', 7450: '5' }, INK2S: { 7650: '5', 7670: '5' } });
  check('a profit as little as a loss', [uppgifter(fileOf(open(profit))), pairs(open(profit))], [uppgifter(profit), 0]);
  const schema = open(file({ INK2R: { 7410: '100', 7550: '5' } }));
  check('and it can be had back', [firstOf(schema, 'INK2R').egna[7450], cellOf(A.aterstall(schema, 'b1', '7450'), 'b1', '7450').varde], ['', '100']);
  check('what the file says nothing of is worked out', (c => [c.varde, c.eget])(cellOf(open(file({ INK2R: { 7410: '100' } })), 'b1', '7450')), ['100', false]);
}
{
  const opened = A.oppnaBlanketter(S.lasBlanketterSru(fileOf(withBook('INK2'))).block).arbete;
  check('a form added to an opened file has a place of its own', A.laggTill(opened, 'N9').arbete.block.map(b => b.id), ['b1', 'b2', 'b3', 'b4']);
  const both = `${fileOf(withBook('INK2'))}`.replace('#FIL_SLUT', '') + fileOf(withBook('INK2', '2025P4'));
  const { arbete: got, utanfor } = A.oppnaBlanketter(S.lasBlanketterSru(both).block);
  const onlyOne = (form, codes) => A.oppnaBlanketter(S.lasBlanketterSru(S.blanketterSru([{ namn: form, period: '2026P4', varden: new Map(Object.entries(codes)), ident: null }], { orgnr: '640823-3234', namn: 'x', datum: '20270201', tid: '120000' })).block).arbete.deklaration;
  check('a file with one attachment: whose it is says for which declaration', [onlyOne('K10', { 4511: '1' }), onlyOne('N9', { 7011: '20260101' }), onlyOne('INK4S', { 7650: '1' })], ['NE', 'INK2', 'INK4']);
  check('of two periods in a file, the first one’s is opened and the other’s named', [got.period, names(got), utanfor], ['2026P4', ['INK2', 'INK2R', 'INK2S'], ['INK2 för 2025P4', 'INK2R för 2025P4', 'INK2S för 2025P4']]);
}
check('who sends: the same as the declaration’s, or somebody else', [A.medInfo(start, { orgnr: '165599999991', namn: 'Vi' }), A.medInfo(start, { orgnr: '165566778899', namn: 'Byrån', postort: 'Umeå' })]
  .map(({ leverantor: l }) => [l.samma, l.orgnr, l.namn, l.postort]), [[true, '559999-9991', 'Vi', ''], [false, '556677-8899', 'Byrån', 'Umeå']]);
check('with the same sender, the number and the name are the declaration’s', (({ orgnr, namn, postort }) => [orgnr, namn, postort])(A.underlag({ ...start, leverantor: { ...start.leverantor, orgnr: '1', namn: 'x', postort: 'Lund' } }, TODAY).leverantor),
  [start.ident.orgnr, start.ident.namn, 'Lund']);

/* ── From one year to the next ──────────────────────────────────────────── */

const inStorage = (w) => U.packaUpp(JSON.parse(JSON.stringify(U.packa(w, false))));
const lastYear = (w) => calc(w).r.block.map(b => [...b.falt.values()].filter(c => c.forra).length);
{
  /* A person's number is not kept. Typed again, last year's forms are still theirs, and nobody else's. */
  for (const d of DECLARATIONS) {
    const w = A.medForra(withBook(d), S.lasBlanketterSru(fileOf(withBook(d, '2025P4'))).block, 'BLANKETTER.SRU');
    const again = { ...inStorage(w), ident: w.ident };
    check(`${d}: last year’s amounts are there when the work is taken up again and the number typed`, [lastYear(w).some(n => n > 3), lastYear(inStorage(w)), lastYear(again)], [true, lastYear(w), lastYear(w)]);
  }
  const old = S.lasBlanketterSru(fileOf(withBook('NE', '2025P4'))).block;
  const both = [...old, ...old.map(b => ({ ...b, orgnr: '194001019991', varden: new Map([['7400', '77']]) }))];
  const two = A.medForra({ ...withBook('NE'), konton: [] }, both, 'BLANKETTER.SRU');
  const forra = (w) => cellOf(w, 'b1', '7400').forra;
  check('of two persons in last year’s file, only the declaration’s own', [forra(two), forra({ ...inStorage(two), ident: two.ident }), forra({ ...two, ident: { orgnr: '19400101-9991', namn: 'B' } })],
    [Number(old[0].varden.get('7400')), Number(old[0].varden.get('7400')), 77]);
}
{
  const file = (d) => S.lasBlanketterSru(fileOf(withBook(d, '2025P4'))).block;
  const who = (w, d = 'INK2') => A.medForra(w, file(d), 'x').ident;
  const mixed = [{ namn: 'K10', period: '2025P4', orgnr: '196408233234', vem: 'Kim', varden: new Map([['4511', '1']]) }, ...file('INK2')];
  check('it is the declaration’s own forms that say it, whatever comes first in the file', [A.medForra(plain, mixed, 'x').ident.orgnr, A.oppnaBlanketter(mixed).arbete.ident.orgnr], ['559999-9991', '559999-9991']);
  check('last year’s file says whom the declaration is for, when nothing else does', [who(plain), who({ ...plain, ident: { orgnr: ' ', namn: 'Vi' } }), who({ ...plain, ident: { orgnr: '1', namn: '' } }), who(A.nytt('NE', '2026P4'), 'NE')],
    [{ orgnr: '559999-9991', namn: 'Exempelbolaget AB' }, { orgnr: '559999-9991', namn: 'Vi' }, { orgnr: '1', namn: '' }, { orgnr: '19640823-3234', namn: 'Alex Exempelsson' }]);
}
{
  /* Last year's work: the same company, the same declaration, the year just before, and something on its forms. */
  const now = withBook('INK2');
  const before = withBook('INK2', '2025P4');
  const year = (w, fran, till) => ({ ...w, ar: { fran, till } });
  const nameOnly = (w, namn) => ({ ...w, ident: { orgnr: '', namn }, bok: w.bok && { ...w.bok, orgnr: '' } });
  const nobody = (w) => { const n = nameOnly(w, ''); return { ...n, bok: { ...n.bok, namn: '' } }; };
  const CASES = [
    ['last year’s', now, before, true], ['this year’s', now, now, false], ['the other way round', before, now, false], ['two years back', now, year(before, '2024-01-01', '2024-12-31'), false],
    ['a year that is not whole', now, year(before, '2025-09-01', '2025-12-31'), true], ['a broken year', year(now, '2026-07-01', '2027-06-30'), year(before, '2025-07-01', '2026-06-30'), true],
    ['another company', now, { ...before, ident: { orgnr: '556677-8899', namn: before.ident.namn } }, false], ['another declaration', now, withBook('INK3', '2025P4'), false], ['another declaration of the same company', now, A.medDeklaration(before, 'INK4'), false],
    ['without a number, the same name', now, nameOnly(before, ' EXEMPELBOLAGET ab '), true], ['without a number, another name', now, nameOnly(before, 'Annat AB'), false], ['the name in the books', nameOnly(now, ''), nameOnly(before, ''), true],
    ['neither a number nor a name', nobody(now), nobody(before), false], ['by hand, nothing written', now, { ...before, bok: null, konton: [] }, false],
    ['by hand, something written', now, A.skriv({ ...before, bok: null, konton: [] }, 'b2', '7410', '5'), true], ['a year without days', now, year(before, '', ''), false], ['a day there is none', now, year(before, '2025-01-01', '2025-12-41'), false]];
  every('which work is last year’s', CASES, ([label, a, b, want]) => (A.arForegangare(frozen(a), frozen(b)) === want ? '' : label));

  /* What comes along, and what of this year's stays. */
  const sender = { ...before.leverantor, postnr: '75334', postort: 'Uppsala' };
  const chosen = A.flytta(A.flytta(A.flytta({ ...before, leverantor: sender }, '4010', '7512'), '6110', '-'), '9999', '7513');
  const { arbete: got, med } = A.medForraArbetet(frozen(now), frozen(chosen));
  check('last year’s work brought along: said in words', med, ['beloppen', 'raderna du valde för 2 konton', 'uppgifterna om den som skickar']);
  check('its amounts beside this year’s, as from its file', [lastYear(got), cellOf(got, 'b2', '7512').forra, got.forraFil.fil], [lastYear(A.medForra(now, S.lasBlanketterSru(fileOf(chosen)).block, 'x')), Number(cellOf(chosen, 'b2', '7512').varde), 'Arbetet på den här sidan']);
  check('its rows for the accounts, and who sends', [cellOf(got, 'b2', '7511').varde, cellOf(got, 'b2', '7512').varde, got.kontoval['6110'], got.leverantor], ['', '640000', '-', sender]);
  const mine = A.medForraArbetet({ ...A.flytta(now, '4010', '7511'), leverantor: { ...now.leverantor, postort: 'Umeå' } }, chosen);
  check('what is chosen and written this year stays', [mine.arbete.kontoval['4010'], mine.arbete.leverantor.postort, mine.med], ['7511', 'Umeå', ['beloppen', 'raden du valde för ett konto']]);
  check('with nothing chosen it is the amounts only', A.medForraArbetet(now, before).med, ['beloppen']);
  check('and with nothing at all, nothing', (({ arbete, med: m }) => [arbete.forraFil, m])(A.medForraArbetet(now, A.nytt('INK2', '2025P4'))), [null, []]);

  /* A sole trader's: kept without the number, it is still theirs, before the number is typed and after. */
  const person = inStorage({ ...withBook('NE', '2025P4'), k1: false });
  const ne = withBook('NE');
  const along = (w) => A.medForraArbetet(w, person).arbete;
  const empty = { ...ne, ident: { orgnr: '', namn: ne.ident.namn } };
  check('for a person, with the number or without', [person.ident.orgnr, lastYear(along(ne))[0] > 5, lastYear(along(empty)), lastYear({ ...along(empty), ident: ne.ident }), lastYear(inStorage(along(ne)))], ['', true, lastYear(along(ne)), lastYear(along(ne)), lastYear(along(ne))]);
  /* An own form of last year is not that of the one a form is for this year. */
  const n9 = A.laggTill(withBook('NE', '2025P4'), 'N9');
  const code = S.blankett('N9', '2025P4').falt.find(f => P.arTal(f) && f.typ !== 'Numeriskt_B').kod;
  const its = (ident) => { const w = A.laggTill(A.medForraArbetet(ne, A.skriv(n9.arbete, n9.id, code, '12')).arbete, 'N9'); return cellOf(A.medIdent(w.arbete, w.id, ident), w.id, code).forra; };
  check('a form for somebody else has none of it', [its(null), its({ orgnr: '19400101-9991', namn: 'B' }), its({ orgnr: '', namn: '' })], [12, null, null]);
  const k1 = (kptyp) => { const { arbete, med: m } = A.medForraArbetet({ ...ne, bok: { ...ne.bok, kptyp }, k1: true }, person); return [arbete.k1, m.slice(1)]; };
  check('and whether the accounts are simplified, unless this year’s books say', [k1(''), k1('NE_K1')], [[false, ['att årsbokslutet inte är förenklat']], [true, []]]);
}

/* ── No action changes the work it is given ─────────────────────────────── */

{
  const old = frozen(A.medForra(A.skriv(withBook('INK2'), 'b2', '7450', '5'), S.lasBlanketterSru(fileOf(withBook('INK2', '2025P4'))).block, 'f.sru'));
  const { r } = calc(old);
  const b = book('INK2');
  const actions = { skriv: () => A.skriv(old, 'b2', '7450', '6'), aterstall: () => A.aterstall(old, 'b2', '7450'), lamna: () => A.lamna(old, 'b2', '7450', cellOf(old, 'b2', '7450')),
    kryssa: () => A.kryssa(old, 'b3', '8040', true), laggTill: () => A.laggTill(old, 'N9'), taBort: () => A.taBort(old, 'b2'), medIdent: () => A.medIdent(old, 'b2', null),
    kopieraKolumn: () => A.kopieraKolumn(old, r, 'b2'), medDeklaration: () => A.medDeklaration(old, 'NE'), medPeriod: () => A.medPeriod(old, '2025P4'), medAr: () => A.medAr(old, 'till', '2026-06-30'),
    medBok: () => A.medBok(old, b, SIE.konton(b), 'ny.se'), utanBok: () => A.utanBok(old), flytta: () => A.flytta(old, '4010', '7512'), medForra: () => A.medForra(old, [], 'x'),
    medInfo: () => A.medInfo(old, { orgnr: '1' }), medForraArbetet: () => A.medForraArbetet(old, old), packa: () => U.packa(old, false), packaMed: () => U.packa(old, true), calc: () => calc(old) };
  every('no action changes the work it is given', Object.entries(actions), ([name, fn]) => { const why = thrown(fn); return why && `${name}: ${why}`; });
}

/* ── Kept, and taken out again ──────────────────────────────────────────── */

const full = (d) => {
  let n = withBook(d);
  n = A.medForra(n, S.lasBlanketterSru(fileOf(withBook(d, '2025P4'))).block, 'BLANKETTER.SRU');
  n = A.skriv(n, n.block[0].id, '7011', '2026-01-01');
  n = A.flytta(A.laggTill(n, 'FRI').arbete, '6110', '-');
  return { ...n, leverantor: { ...n.leverantor, samma: false, orgnr: '556677-8899', namn: 'Byrån', postort: 'Lund' }, godtagna: { '7653:6072': true } };
};
for (const d of DECLARATIONS) {
  const n = full(d);
  check(`${d}: a draft in a file comes back as it was`, U.packaUpp(JSON.parse(JSON.stringify(U.packa(n, true)))), n);
}
check('a file says that the numbers are in it, and the browser’s copy does not', [U.packa(full('NE'), true).medNummer, 'medNummer' in U.packa(full('NE'), false)], [true, false]);

/* Every way a personal number is written, in every place there is for a text. */
const CORE = ['640823', '3234'];
const [P1, P2] = CORE;
const WAYS = [`${P1}-${P2}`, `${P1}${P2}`, `${P1} ${P2}`, `${P1}+${P2}`, `19${P1}-${P2}`, `19${P1}${P2}`, `SE${P1}${P2}01`, '701063-2391'];
const seen = (o) => (JSON.stringify(o).match(/640823[-+ ]?3234|701063[-+ ]?2391/g) || []).length;
const orgFields = S.blankett('INK4DU', '2026P4').falt.concat(S.blankett('K10', '2026P4').falt).filter(f => /^Orgnr/.test(f.typ));
every('no personal number is left in the browser, in whatever way and place it is written', WAYS, (n) => {
  const t = `Lön ${n}, Kim`;
  let k = withBook('INK4');
  k = { ...k, ident: { orgnr: n, namn: t }, konton: k.konton.map((x, i) => (i ? x : { ...x, namn: t })),
    bok: { ...k.bok, fil: `${n}.se`, program: t, orgnr: n, namn: t, varningar: [t] },
    leverantor: { samma: false, ...Object.fromEntries(A.LEVERANTOR.map(f => [f, f === 'orgnr' ? n : t])) } };
  k = A.medIdent(k, 'b3', { orgnr: n, namn: t });
  const fri = A.laggTill(k, 'FRI');
  k = A.skriv(fri.arbete, fri.id, S.blankett('FRI', '2026P4').falt[0].kod, t);
  const k10 = A.laggTill(k, 'K10');
  k = orgFields.reduce((o, f) => A.skriv(o, S.faltkod('K10', f.kod, '2026P4') === f ? k10.id : 'b4', f.kod, n), k10.arbete);
  k = A.medForra(k, S.lasBlanketterSru(fileOf(k)).block.map(b => ({ ...b, vem: t, varden: new Map([...b.varden, ['8000', t]]) })), `${n}.sru`);
  const before = seen(U.packa(k, true));
  const left = seen(U.packa(k, false));
  return before < 15 ? `only ${before} were put in` : left ? `${n}: ${left} left` : '';
});
{
  const n = A.skriv(A.skriv(withBook('INK2'), 'b2', '7410', '6408233234'), 'b2', '7411', '640823-3234');
  const kept = U.packa({ ...n, ident: { ...n.ident, namn: 'Order 1234567890 och 640823-3235' } }, false);
  check('an amount is an amount, whatever it looks like', kept.block[1].egna['7410'], '6408233234');
  check('and the company’s number stays, as do ten digits that are nobody’s', [kept.ident, kept.bok.orgnr], [{ orgnr: '559999-9991', namn: 'Order 1234567890 och 640823-3235' }, '559999-9991']);
}

/* ── The browser’s storage ──────────────────────────────────────────────── */

function storage(quota = Infinity) {
  const m = new Map();
  return { m, get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null), removeItem: (k) => { m.delete(k); },
    setItem(k, v) { if (String(v).length > quota) throw new Error('QuotaExceededError'); m.set(k, String(v)); } };
}
const setStorage = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
let local = storage();
setStorage('localStorage', local);
setStorage('sessionStorage', storage());

check('an empty work is not kept', [U.spara(A.nytt('INK2', '2026P4', 'tom')), local.m.size], ['tomt', 0]);
check('a begun one is', [U.spara(start), [...local.m.keys()]], ['sparat', [`${U.PLATS}x`]]);
check('and is listed, and comes back as it was', U.sparade().map(p => U.packaUpp(p)), [start]);
check('emptied, it is not kept any longer', [U.spara(A.nytt('INK2', '2026P4', 'x')), local.m.size], ['tomt', 0]);
{
  local.setItem('kvot-theme', 'dark');
  local.setItem(`${U.PLATS}trasig`, '{"slag":');
  local.setItem(`${U.PLATS}annan`, JSON.stringify({ ...U.packa(start, false), id: 'nagotannat' }));
  local.setItem(`${U.PLATS}ny`, JSON.stringify({ ...U.packa({ ...start, id: 'ny' }, false), version: 99 }));
  check('what is damaged, or not this page’s, is not listed', U.sparade(), []);
  const realDate = Date;
  let clock = realDate.UTC(2027, 1, 1);
  globalThis.Date = class extends realDate { constructor(...a) { super(...(a.length ? a : [clock += 60000])); } };
  for (let i = 0; i < 12; i++) U.spara({ ...start, id: `a${i}` });
  globalThis.Date = realDate;
  check('ten are kept, the latest first, and the oldest give way', U.sparade().map(p => p.id), ['a11', 'a10', 'a9', 'a8', 'a7', 'a6', 'a5', 'a4', 'a3', 'a2']);
  check('and nothing else is thrown away', local.getItem('kvot-theme'), 'dark');
  const before = local.getItem(`${U.PLATS}a11`);
  const gone = U.slang('a11');
  check('one thrown away', [U.sparade().length, U.slang('a11')], [9, null]);
  U.laggTillbaka('a11', gone);
  check('and put back, it is what it was', [local.getItem(`${U.PLATS}a11`) === before, U.sparade().length], [true, 10]);
  U.slang('a11');
  U.minns('a10', 1);
  check('what the tab had open', (({ utkast, flik }) => [utkast.id, flik])(U.framme()), ['a10', 1]);
  U.slang('a10');
  check('is nothing when it is gone', U.framme(), null);
}
{
  /* The eleventh: one gives way, and it is said which, so that it can be had back. */
  local = storage();
  setStorage('localStorage', local);
  const realDate = Date;
  let clock = realDate.UTC(2027, 1, 1);
  globalThis.Date = class extends realDate { constructor(...a) { super(...(a.length ? a : [clock += 60000])); } };
  const gone = [];
  const keep = (id, more = {}) => U.spara({ ...start, id }, { undan: (u) => gone.push(u), ...more });
  const ids = () => U.sparade().map(p => p.id).join();
  for (let i = 0; i < 10; i++) keep(`b${i}`);
  check('up to ten nothing is said', gone, []);
  const oldest = local.getItem(`${U.PLATS}b0`);
  keep('b10');
  check('the eleventh: which one gave way, and all there was of it', [gone.map(u => [u.id, u.p.ident.namn]), gone[0].kvar === oldest, U.finns('b0'), U.finns('b10')], [[['b0', start.ident.namn]], true, false, true]);
  U.laggTillbaka(gone[0].id, gone[0].kvar);
  keep('b10');
  keep('b5');
  check('put back, it stays when another that is there is saved', [gone.length, U.sparade().length, U.finns('b0')], [1, 11, true]);
  keep('b11', { behall: 'b0' });
  check('one that is to be kept is not the one to go', [gone[1].id, U.finns('b0')], ['b1', true]);
  keep('b12');
  check('and one goes for each that comes', [gone.map(u => u.id).join(), U.sparade().length], ['b0,b1,b0', 11]);
  check('the latest is never the one', ids().startsWith('b12,b11'), true);
  globalThis.Date = realDate;
}
{
  /* Two tabs have a storage in common, and each its own memory of what it has read there. */
  local = storage();
  setStorage('localStorage', local);
  const at = require.resolve('../js/sru-utkast.js');
  const first = require.cache[at];
  delete require.cache[at];
  const other = require(at);
  require.cache[at] = first;
  const kept = () => U.sparade().map(p => p.ident.namn).sort();
  const named = (namn, id = 'x') => ({ ...start, id, ident: { ...start.ident, namn } });
  const slow = () => { const t = Date.now(); while (Date.now() - t < 2); };
  check('a work saved here, and again', [U.spara(named('Ett')), U.spara(named('Två')), kept()], ['sparat', 'sparat', ['Två']]);
  check('another tab that has not read it does not write over it', [other.spara(named('Tre')), kept()], ['annan', ['Två']]);
  check('nor empty it', [other.spara(A.nytt('INK2', '2026P4', 'x')), kept()], ['annan', ['Två']]);
  other.slangEget('x');
  check('nor throw it away when it undoes something of its own', kept(), ['Två']);
  slow();
  other.laser(other.sparade()[0]);
  check('having read it, it can go on with it', [other.spara(named('Fyra')), kept()], ['sparat', ['Fyra']]);
  check('and then it is this one that has to keep off', [U.spara(named('Fem')), kept()], ['annan', ['Fyra']]);
  U.slang('x');
  check('thrown away on purpose, it can be saved here again', [U.spara(named('Fem')), kept()], ['sparat', ['Fem']]);
  U.slangEget('x');
  check('and what is one’s own can be taken back', kept(), []);
  U.spara(named('Sex'));
  const same = other.fristaende(other.packaUpp(other.sparade()[0]));
  check('a draft from a file that is what the browser has goes on in its place', [same.id, other.spara(same)], ['x', 'sparat']);
}
{
  /* A draft opened from a file, when the browser has that work already. */
  local = storage();
  setStorage('localStorage', local);
  const person = { ...withBook('NE'), id: 'anna' };
  const inFile = JSON.stringify(U.packa(person, true));
  const open = () => U.fristaende(U.packaUpp(JSON.parse(inFile)));
  check('a draft the browser has not got is opened in its own place', open(), person);
  U.spara(person);
  check('so is one it has as it is in the file, and the numbers come with the file', open(), person);
  U.spara(A.skriv(person, 'b1', '7400', '5'));
  const got = open();
  check('one that has been worked on since gets another place, and neither is lost', [got.id !== 'anna', /^[a-z0-9]+$/.test(got.id), { ...got, id: 'anna' }, U.packaUpp(U.sparade()[0]).block[0].egna], [true, true, person, { 7400: '5' }]);
}
setStorage('localStorage', storage(10));
check('no room', U.spara(start), 'nej');
setStorage('localStorage', undefined);
check('no storage at all', [U.spara(start), U.sparade(), U.slang('x'), U.framme(), thrown(() => U.laggTillbaka('x', '{}'))], ['nej', [], null, null, '']);
setStorage('localStorage', local = storage());

/* ── A draft from somebody else ─────────────────────────────────────────── */

const packed = JSON.parse(JSON.stringify(U.packa(full('INK2'), true)));
check('what is not a draft is refused in words', [null, 'x', [], {}, { ...packed, version: 2 }, { ...packed, deklaration: 'INK9' }, { ...packed, period: '2026P5' }].map(p => thrown(() => U.packaUpp(p)).split('.')[0]),
  ['Filen är inte ett utkast från den här sidan', 'Filen är inte ett utkast från den här sidan', 'Filen är inte ett utkast från den här sidan', 'Filen är inte ett utkast från den här sidan',
    'Utkastet är sparat med en nyare version av sidan', 'Utkastet går inte att läsa: deklarationen eller perioden saknas', 'Utkastet går inte att läsa: deklarationen eller perioden saknas']);
{
  const got = U.packaUpp({ ...packed, id: '../../x"', kontoval: { 4010: '7512', 6110: 'x"><b>', 'a"b': '7512' }, godtagna: { '7653:6072': 'ja', 'x">y': true },
    ar: { fran: '"><b>', till: '2026-12-31' }, block: [{ namn: 'INK2R"', egna: {} }, { id: 'b9" onclick="x', namn: 'INK2R', egna: { 7450: 5, 'x"y': '1' } }] });
  check('its names of things are made safe', [/^[a-z0-9]+$/.test(got.id), got.kontoval, got.godtagna, got.ar, got.block.map(b => [b.id, b.namn, b.egna])],
    [true, { 4010: '7512' }, { '7653:6072': true }, { fran: '', till: '2026-12-31' }, [['b1', 'INK2R', { 7450: '5' }]]]);
}

{
  const long = (n, one) => Array.from({ length: n }, () => one);
  check('nor a longer name', [U.packaUpp({ ...packed, ident: { orgnr: '1'.repeat(50), namn: 'n'.repeat(300) } }).ident].flatMap(x => [x.orgnr.length, x.namn.length]), [40, 250]);
  const got = U.packaUpp({ ...packed, block: long(501, { namn: 'N9', egna: {} }), forraFil: { fil: 'f'.repeat(300), block: long(501, { namn: 'N9', period: '2025P4', orgnr: '1'.repeat(50), vem: 'v', varden: {} }) } });
  check('no more of it than a declaration can have', [got.block.length, got.forraFil.block.length, got.forraFil.block[0].orgnr.length, got.forraFil.fil.length], [500, 500, 40, 250]);
}

/* ── What the page is drawn with ────────────────────────────────────────── */

const VOID = new Set(['input', 'br']);
const TAG = /<(\/?)([a-z][a-z0-9]*)((?:\s+[a-z][a-z-]*(?:="[^"<>]*")?)*)\s*>/g;
/** Read HTML strictly: what is wrong with it, its tags, and its text. */
function read(html) {
  const open = [];
  const tags = [];
  let text = '';
  let at = 0;
  for (const m of html.matchAll(TAG)) {
    const between = html.slice(at, m.index);
    if (/[<>]/.test(between)) return { wrong: `a loose sign in ${between.slice(0, 80)}`, tags, text };
    text += between;
    at = m.index + m[0].length;
    const [, end, name, attributes] = m;
    if (end) {
      if (open.pop() !== name) return { wrong: `</${name}> closes nothing at ${html.slice(Math.max(m.index - 60, 0), m.index)}`, tags, text };
      continue;
    }
    const list = [...attributes.matchAll(/([a-z][a-z-]*)(?:="([^"]*)")?/g)].map(([, k, v]) => [k, v ?? '']);
    if (new Set(list.map(([k]) => k)).size !== list.length) return { wrong: `an attribute twice in ${m[0]}`, tags, text };
    tags.push({ name, ...Object.fromEntries(list) });
    if (!VOID.has(name)) open.push(name);
  }
  const rest = html.slice(at);
  if (/[<>]/.test(rest)) return { wrong: `a loose sign in ${rest.slice(0, 80)}`, tags, text };
  if (/&(?!(amp|lt|gt|quot|#39);)/.test(html)) return { wrong: `a loose & at ${html.slice(html.search(/&(?!(amp|lt|gt|quot|#39);)/)).slice(0, 40)}`, tags, text };
  return { wrong: open.length ? `<${open.pop()}> is never closed` : '', tags, text: text + rest };
}
/** Everything the page shows of a work, with one form in front: part by part. */
function drawn(work, flik, more = {}) {
  const { u, r, notes } = calc(work);
  const vy = { flik, sok: '', ifyllda: false, oppna: new Set(), allaKonton: true, allaNoter: true, i: '', ...more };
  const c = { u, r, noter: notes, vy, tomt: !A.harInnehall(work) };
  return { konton: V.kontona(c), flikar: V.flikarna(c), lagg: V.attLaggaTill(u), blad: V.blad(c), genvagar: V.genvagar(c), utfall: V.utfallet(c), avstamning: V.avstamningen(c),
    forslag: V.forslagen(c), kontroll: V.kontrollen(c), forain: V.attForaIn(c), kallor: V.kallkort(c) };
}
const rowsOpen = (work, b) => { const def = S.blankett(b.namn, work.period); return new Set(def ? def.falt.map(f => `${b.id}/${f.kod}`) : []); };
const PAGE = fs.readFileSync(path.join(__dirname, '../../inkomstdeklaration.html'), 'utf8');
const SCRIPT = fs.readFileSync(path.join(__dirname, '../js/sru-ui.js'), 'utf8');
const idsInPage = [...PAGE.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
const actions = new Set([...SCRIPT.matchAll(/^ {4}'(sru:[a-z0-9-]+)':/gm)].map(m => m[1]));

/** What is wrong with the drawing of a work, on every form or on those given, with every row folded out. */
function faults(work, forms = work.block) {
  for (const b of forms) {
    const parts = drawn(work, b.id, { oppna: rowsOpen(work, b) });
    const all = [];
    for (const [name, html] of Object.entries(parts)) {
      const got = read(html);
      if (got.wrong) return `${b.namn}, ${name}: ${got.wrong}`;
      all.push(...got.tags);
    }
    const ids = [...idsInPage, ...all.map(t => t.id).filter(Boolean)];
    const twice = ids.find((id, i) => ids.indexOf(id) !== i);
    if (twice) return `${b.namn}: the id ${twice} twice`;
    const lost = all.flatMap(t => [t['aria-controls'], t['aria-describedby'], t.for]).find(id => id && !ids.includes(id));
    if (lost) return `${b.namn}: nothing is called ${lost}`;
    const dead = all.flatMap(t => Object.entries(t).filter(([k]) => k.startsWith('data-on-')).map(([, v]) => v)).find(v => !actions.has(v));
    if (dead) return `${b.namn}: nobody does ${dead}`;
    const mute = all.find(t => (t.name === 'input' || t.name === 'select' || t.name === 'textarea') && !t['aria-label'] && !['blad-orgnr', 'blad-namn', 'sru-ifyllda'].includes(t.id) && !/^fs-/.test(t.id));
    if (mute) return `${b.namn}: ${mute.id} has no name`;
  }
  return '';
}
check('the reader itself: what it refuses', ['<b>x', '<b>x</i>', 'a < b', '<img src=x>', '<b a="1" a="2">x</b>', 'x & y', '<b>x</b>'].map(h => !!read(h).wrong), [true, true, true, true, true, true, false]);
for (const d of DECLARATIONS) {
  every(`${d}: well formed, one of each id, all of it named and every button does something`, [withBook(d), full(d), A.nytt(d, '2026P4')], k => faults(k));
}
every('and so for every form there is, in both editions', ['2025P4', '2026P4'].flatMap(p => S.blanketter(p).map(n => [p, n])), ([p, n]) =>
  faults({ ...A.nytt('INK2', p, 'x'), block: [{ id: 'b1', namn: n, ident: { orgnr: '1', namn: 'x' }, egna: Object.fromEntries(S.blankett(n, p).falt.map(f => [f.kod, f.typ === 'Str_X' ? 'X' : '12'])) }] }));
{
  const empty = calc(A.nytt('INK2', '2026P4'));
  const buttons = [PAGE, V.utkasten([U.packa(start, false)]), ...DECLARATIONS.flatMap(d => [withBook(d), full(d)].flatMap(k => k.block.flatMap(b => [{}, { oppna: rowsOpen(k, b) }, { sok: 'zzz' }, { sok: '4.3c' }]
    .map(m => Object.values(drawn(k, b.id, m)).join('')))))].join('') + SCRIPT + fs.readFileSync(path.join(__dirname, '../js/sru-visa.js'), 'utf8');
  every('every action has a button or a field', actions, a => (new RegExp(`data-on-[a-z]+="${a}"`).test(buttons) ? '' : a));
  every('every action in the page is one there is', PAGE.matchAll(/data-on-[a-z]+="([^"]+)"/g), m => (actions.has(m[1]) ? '' : m[1]));
  every('every thing the script asks the page for is there', new Set([...SCRIPT.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1])), id =>
    (idsInPage.includes(id) || ['blad-orgnr', 'sru-sok'].includes(id) ? '' : id));
  check('an empty page has nothing to say about the forms', [V.genvagar({ ...empty, noter: [], tomt: true }), empty.r.utfall], ['', []]);
}

{
  const wrong = (form, code, i) => { const k = withBook(form); const [b] = k.block.filter(x => /R$/.test(x.namn)); const n = A.skriv(k, b.id, code, '12x');
    return read(drawn(n, b.id, { i: i ? `${b.id}/${code}` : '' }).blad).tags.filter(t => t['aria-invalid'] || t.class === 'sru-radfel').map(t => t['aria-describedby'] || t.id); };
  check('a fault is marked on the field and said on its row, in the first column and in the second', [wrong('INK2', '7410'), wrong('INK3', '8651'), wrong('INK3', '8671')],
    [['fel-b2-7410', 'fel-b2-7410'], ['fel-b1-8651', 'fel-b1-8651'], ['fel-b1-8651', 'fel-b1-8651']]);
  check('and neither while it is typed', [wrong('INK2', '7410', true), wrong('INK3', '8651', true), wrong('INK3', '8671', true)], [[], [], []]);
}

/* A name from a file is text, wherever it is shown. */
const NASTY = '"><img src=x onerror=alert(1)>\'&<b>';
{
  let k = full('INK2');
  k = { ...k, ident: { orgnr: NASTY, namn: NASTY }, konton: k.konton.map(x => ({ ...x, namn: NASTY })),
    bok: { ...k.bok, fil: NASTY, program: NASTY, orgnr: NASTY, namn: NASTY, varningar: [NASTY] }, forraFil: { ...k.forraFil, fil: NASTY },
    leverantor: { samma: false, ...Object.fromEntries(A.LEVERANTOR.map(f => [f, NASTY])) } };
  k = { ...k, block: k.block.map(b => ({ ...b, ident: { orgnr: NASTY, namn: NASTY }, egna: { ...b.egna, 7450: NASTY, 9998: NASTY } })) };
  check('a name of any kind is only text on the page', [faults(k), V.namnet(calc(k).r, calc(k).r.block[0])], ['', 'INK2']);
  const all = k.block.map(b => Object.values(drawn(k, b.id, { oppna: rowsOpen(k, b), sok: '' })).join('')).join('') + V.blad({ u: calc(k).u, r: calc(k).r, noter: [], vy: { flik: 'b2', sok: NASTY, oppna: new Set(), i: '' } });
  check('it is shown, and as it is', [all.includes('<img'), all.split(V.esc(NASTY)).length > 60], [false, true]);
  const printed = L.html(calc(k).u, calc(k).r, calc(k).notes, TODAY);
  check('and on paper', [read(printed).wrong, printed.includes('<img'), printed.includes(V.esc(NASTY))], ['', false, true]);
  const listed = V.utkasten([{ ...U.packa(k, true), id: 'x' }]);
  check('and in the list of what is begun', [read(listed).wrong, listed.includes(V.esc(NASTY))], ['', true]);
}

/* A draft damaged in any way is refused in words or opens and is shown. */
{
  let seed = 7;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const JUNK = [null, undefined, true, -1, 1e300, '', 'x', NASTY, '9'.repeat(5000), [], [[]], {}, { a: 1 }, ['x', null], { 7450: {} }, '__proto__', '2026P4', 'INK4DU'];
  const spots = (o, out = []) => { if (o && typeof o === 'object') for (const k of Object.keys(o)) { out.push([o, k]); spots(o[k], out); } return out; };
  const sources = DECLARATIONS.map(d => JSON.stringify(U.packa(full(d), true)));
  const results = { refused: 0, opened: 0 };
  every('300 damaged drafts', Array.from({ length: 300 }, (_, i) => i), (i) => {
    const p = JSON.parse(sources[i % 4]);
    for (let n = 1 + random(4); n; n--) {
      const all = spots(p);
      /* Half of the time near the top, where there is less of everything. */
      const [o, k] = random(2) ? all[random(all.length)] : all.filter(([x]) => x === p || x === p.ident || x === p.bok || x === p.block)[random(20)];
      if (random(4)) o[k] = JUNK[random(JUNK.length)]; else delete o[k];
    }
    let k;
    try { k = U.packaUpp(JSON.parse(JSON.stringify(p))); } catch (e) { results.refused++; return /^(Filen är inte|Utkastet)/.test(e.message) ? '' : `${i}: ${e.stack.slice(0, 300)}`; }
    results.opened++;
    try {
      const c = calc(k);
      L.tabeller(c.u, c.r, c.notes);
      R.filblock(c.r);
      const why = faults(k, k.block.length ? [k.block[i % k.block.length]] : []);
      return why && `${i}: ${why}`;
    } catch (e) { return `${i}: ${e.stack.slice(0, 400)}`; }
  });
  check('most of them opened, and some were refused', results.opened > 200 && results.refused > 10, true);
}

/* ── What the rows say ──────────────────────────────────────────────────── */

const at = (work, form, more = {}) => read(drawn(work, firstOf(work, form).id, more).blad);
const rowTexts = (work, form, more) => at(work, form, more).tags.filter(t => t.name === 'button' && t.class === 'sru-mer').length;
{
  const { r } = calc(start);
  const say = (form, code) => V.kallan(r.hamta(r.block.find(b => b.namn === form), code));
  check('where an amount comes from, in a few words', [say('INK2R', '7410'), say('INK2S', '7650'), say('INK2S', '7670'), say('INK2S', '7011'), say('INK2R', '7450')],
    ['1 konto', 'INK2R 3.26', 'Summa', 'Underlaget', '1 konto']);
  check('and of several accounts', say('INK2R', '7513'), `${r.koppling.konton.filter(k => k.saldo && k.kod === '7513').length} konton`);
  const own = calc(A.skriv(A.skriv(start, INK2R, '7410', '5'), INK2R, '7511', '', '640000')).r;
  check('a value of one’s own, and an emptied row', ['7410', '7511'].map(k => V.kallan(own.hamta(own.block[1], k))), ['Eget värde', 'Tömd']);
  check('two forms of a kind are numbered, one is not', [calc(withBook('INK4')).r].flatMap(x => x.block.map(b => V.namnet(x, b))), ['INK4R', 'INK4S', 'INK4DU 1', 'INK4DU 2']);
}
{
  const all = rowTexts(start, 'INK2R');
  const filled = calc(start).r.block[1];
  check('only the rows that are filled in', [rowTexts(start, 'INK2R', { ifyllda: true }), all > 60], [[...filled.falt.values()].filter(c => c.varde).length, true]);
  check('a search: by point, by word, by code, by account, and all the words at once',
    ['3.26', 'periodiseringsfond', '7410', '6110', 'övriga externa'].map(sok => rowTexts(start, 'INK2R', { sok }) > 0 && rowTexts(start, 'INK2R', { sok }) < 6), [true, true, true, true, true]);
  const none = at(start, 'INK2R', { sok: '4.3c' });
  check('a search with nothing here says where there is something', [/Ingen rad på INK2R har det du söker/.test(none.text), none.tags.filter(t => t['data-on-click'] === 'sru:sok-dar').map(t => t['data-block'])], [true, [INK2S]]);
  const alone = withBook('INK2', '2026P4', t => t.replace(/^#(IB 0|(IB|UB|RES) -1) .*\r?\n/gm, ''));
  check('no amount of last year, no column for it', [alone, start].map(k => /Förra året/.test(at(k, 'INK2R').text)), [false, true]);
}
{
  const c = calc(start);
  const see = c.r.koppling.konton.filter(k => k.saldo && V.attSe(k));
  const few = read(drawn(start, INK2R, { allaKonton: false }).konton);
  check('the accounts to look at, and no others', few.tags.filter(t => t.class === 'sru-flytta').map(t => t['data-konto']), see.map(k => k.konto));
  const decided = see.reduce((n, k) => A.flytta(n, k.konto, k.kod || '-'), start);
  check('when all of them are decided it says so', [/Alla är avgjorda\./.test(read(drawn(decided, INK2R, { allaKonton: false }).konton).text), /att titta på/.test(few.text)], [true, true]);
}
{
  const only = (k) => ({ ...k, konton: k.konton.filter(x => x.konto === '4010') });
  const button = (k, more) => read(drawn(k, INK2R, more).konton).tags.filter(t => t['data-on-click'] === 'sru:alla-konton').map(t => t['aria-expanded']);
  check('all the accounts can be shown, when there are more than those to look at', [button(start, { allaKonton: false }), button(start), button(only(start), { allaKonton: false })], [['false'], ['true'], []]);
}
/* The words of a piece of the page, with one blank between them. */
const words = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
{
  const part = (k, name, more, flik = k.block[0].id) => words(drawn(k, flik, more)[name]);
  const tabs = read(drawn(start, INK2S).flikar).tags.filter(t => t.role === 'tab').map(t => [t['data-block'], t['aria-selected'], t.tabindex]);
  check('one tab is chosen, and it is the one the Tab key goes to', tabs, [[INK2, 'false', '-1'], [INK2R, 'false', '-1'], [INK2S, 'true', '0']]);
  const search = (form) => { const { arbete, id } = A.laggTill(start, form); return read(drawn(arbete, id).blad).tags.some(t => t.id === 'sru-sok'); };
  const headings = (id) => [...drawn(start, id).blad.matchAll(/<tbody data-nyckel="h-[^"]*-(\d+)">([\s\S]*?)<\/tbody>/g)].map(m => [m[1], ...[...m[2].matchAll(/<tr class="([a-z-]+)"><th[^>]*>([^<]*)/g)].map(x => `${x[1]} ${x[2]}`)]);
  check('a part of the form and what is under it each have a heading', [headings(INK2R)[0], headings(INK2R)[1], headings(INK2S)[0]],
    [['7201', 'sru-rubrik Tillgångar', 'sru-under Immateriella anläggningstillgångar'], ['7214', 'sru-under Materiella anläggningstillgångar'], ['7650', 'sru-rubrik Skattemässiga justeringar']]);
  const faulty = [['b2', '7410'], ['b2', '7511'], ['b3', '7653']].reduce((k, [id, code]) => A.skriv(k, id, code, 'x'), start);
  check('a tab has the number of faults on its form', [...drawn(faulty, INK2).flikar.matchAll(/data-block="(b\d)"[\s\S]*?<\/button>/g)].map(m => [m[1], ...(m[0].match(/<i aria-label="([^"]*)">(\d+)<\/i>/) || []).slice(1)]), [['b1'], ['b2', '2 fel', '2'], ['b3', '1 fel', '1']]);
  check('a remark has its sign, and the sign a name', [...drawn(start, INK2).kontroll.matchAll(/<li class="([a-z]+)">[\s\S]*?aria-label="([^"]*)">([^<]*)<\/span>/g)].map(m => m.slice(1).join(' ')), ['fel Fel ✕', 'varning Varning !', 'varning Varning !']);
  const abroad = A.laggTill(start, 'K9');
  const countries = (egna) => read(drawn(egna ? A.skriv(abroad.arbete, abroad.id, '3663', egna) : abroad.arbete, abroad.id).blad).tags.filter(t => t.name === 'option' && 'selected' in t).map(t => t.value);
  check('a country is chosen by its code', [countries('FI'), countries('')], [['FI'], []]);
  check('there is a search on every form but the letter', [search('N9'), search('FRI')], [true, false]);
  const wrongSum = A.skriv(start, INK2R, '7281', '541000');
  check('what is reconciled, with its amount', [part(start, 'avstamning'), part(wrongSum, 'avstamning')], [
    'Avstämning ✓ Balansräkningen 956 208 ✓ Resultaträkningen 211 608 ! Skatten skillnad 1 823 20,6 % av överskottet 55 372 Bokförd skatt, 3.25 57 195 Den bokförda skatten bygger på ett annat resultat än 4.15, eller innehåller skatt för ett annat år.',
    'Avstämning ✕ Balansräkningen skillnad −8 Tillgångar 956 200 Eget kapital och skulder 956 208 Du har själv skrivit 2.26. ✓ Resultaträkningen 211 608 ! Skatten skillnad 1 823 20,6 % av överskottet 55 372 Bokförd skatt, 3.25 57 195 Den bokförda skatten bygger på ett annat resultat än 4.15, eller innehåller skatt för ett annat år.']);
  const taken = { ...start, godtagna: Object.fromEntries(['7653:6072', '7653:6982', '7754:8314', '7654:schablon', '7132:7412', '8026:2893'].map(i => [i, true])) };
  check('the way to what is left to do, in numbers', [start, wrongSum, taken].map(k => part(k, 'genvagar')), ['! 1 att stämma av 6 förslag ✕ 1 fel', '✕ 2 att stämma av 6 förslag ✕ 1 fel', '✓ Avstämt ✕ 1 fel']);
  check('a list of what is begun is headed by whose it is', [{ ident: { namn: 'Anna' }, bok: { namn: 'B' } }, { ident: { namn: '' }, bok: { namn: 'Bolaget' } }, { ident: { namn: '' }, bok: null }]
    .map(p => words(V.utkasten([{ id: 'x', deklaration: 'INK2', period: '2026P4', sparat: '2027-02-01T10:00:00', ...p }])).replace(' kl.', '')), ['Anna', 'Bolaget', 'Utan namn'].map(n =>
    `Du har ett påbörjat arbete ${n} Inkomstdeklaration 2, 2026P4. Sparat 1 februari 10:00. Återuppta Släng`));
  check('a period without a last day for Inkomstdeklaration 1', /2026P1 ?1 januari – 30 april 2026 ?2026-03-10 ?2026-04-24 ?– ?2026-12-01/.test(words(V.perioderna())));
}
{
  /* One row folded out: its words. */
  const open = (k, form, code, more = {}) => { const b = firstOf(k, form); const html = drawn(k, b.id, { oppna: new Set([`${b.id}/${code}`]), ...more }).blad;
    const row = html.match(new RegExp(`<tr class="sru-detalj" id="mer-${b.id}-${code}">[\\s\\S]*?</tr>(?=</tbody>)`)); return row ? words(row[0]) : null; };
  const ne = withBook('NE');
  check('a row folded out says where its limit is, unless a suggestion does', [/Gränsen är nu 82 200 ?\./.test(open(start, 'INK2R', '7525')), /Gränsen är nu/.test(open(ne, 'NE', '7708')), /Gränsen är nu/.test(open(ne, 'NE', '7714')), /Gränsen är nu/.test(open(start, 'INK2R', '7513'))], [true, true, false, false]);
  const sums = (sok) => (drawn(ne, ne.block[0].id, { sok }).blad.match(/class="sru-delsumma"/g) || []).length;
  check('the sums on the way are between the rows, and not among what is found', [sums('') > 3, sums('R12')], [true, 0]);
  const rowClass = (k, form, code) => { const b = firstOf(k, form); return read(drawn(k, b.id).blad).tags.find(t => t.name === 'tr' && t['data-kod'] === code).class.split(' '); };
  check('a row says by its look that something is wrong, in the first column and in the second',
    [rowClass(start, 'INK2R', '7410'), rowClass(A.skriv(start, INK2R, '7410', 'x'), 'INK2R', '7410'), rowClass(A.skriv(withBook('INK3'), 'b1', '8671', 'x'), 'INK3R', '8651')].map(c => c.includes('fel')), [false, true, true]);
  const label = (form, code) => read(drawn(start, firstOf(start, form).id).blad).tags.find(t => t['data-kod'] === code && t.name === 'input')['aria-label'];
  check('a field that is taken away from the sum says so', [label('INK2R', '7410'), label('INK2R', '7513')], ['3.1 Nettoomsättning', '3.7 Övriga externa kostnader, dras av']);
  const faultText = words(drawn(A.skriv(start, INK2R, '7410', 'x'), INK2R).blad).match(/Nettoomsättning(.*?)7410/)[1].trim();
  check('a fault is said in a sentence', faultText, '”x” är inget belopp.');
  const cell = (...from) => ({ eget: false, varde: '1', delar: from.map(n => ({ slag: 'overford', namn: n, punkt: '1' })) });
  const mixed = V.kallan({ eget: false, varde: '1', delar: [{ slag: 'konton', konton: [{ konto: '1' }, { konto: '2' }] }, { slag: 'overford', namn: 'A', punkt: '1' }, { slag: 'summa' }, { slag: 'forslag' }, { slag: 'beraknad' }, { slag: 'val' }] });
  check('an amount from many places', mixed, '2 konton + A 1 + Summa + Förslag + Uträknat + Underlaget');
  const sign = (code) => read(drawn(start, INK2R).blad.match(new RegExp(`<tr class="[^"]*" data-on-click="sru:rad" data-kod="${code}">[\\s\\S]*?</tr>`))[0]).text.match(/[+−]/);
  check('the printed sign stands before the field', ['7410', '7513', '7281'].map(sign).map(m => m && m[0]), ['+', '−', null]);
  const taken2 = { ...start, godtagna: { '7132:7412': true } };
  const pension = A.skriv(A.skriv(ne, ne.block[0].id, '7711', '10000'), ne.block[0].id, '7400', '5');
  const two = A.laggTill(A.laggTill(start, 'N8').arbete, 'N8').arbete;
  const says = (k, form, code) => open(k, form, code).replace(/ Fältkod .*/, '').replace(/ (Använd|Ta bort|Töm).*$/, '');
  check('what a row folded out says, for each kind of source', [says(start, 'INK2S', '7650'), says(start, 'INK2S', '7670'), says(start, 'INK2S', '7011'), says(taken2, 'INK2', '7132'), says(pension, 'NE', '7712').replace(/^.*?(?=2 426)/, ''),
    says({ ...ne, k1: false }, 'NE', '7023').split('.').slice(-2)[0], says(two, 'N8', '7014'), says(A.skriv(start, INK2R, '7410', '5'), 'INK2R', '7410').match(/Du har.*?1 850 000/)[0], says(A.skriv(start, INK2R, '7410', '', '1'), 'INK2R', '7410').match(/Du har[^.]*/)[0]].map(t => t.replace(/^.*?(?=(211|268|Räk|36 000))/, '')),
  ['211 608 från INK2R 3.26', '268 803 är summan: raderna ovan.', 'Räkenskapsåret i underlaget.', '36 000: 7412 Premier för tjänstepension', '2 426 är 24,26 % av raden ovan.', ' ”Förenklat årsbokslut” är inte valt i underlaget', 'Numreringen när det finns flera blanketter av samma sort.', 'Du har skrivit värdet själv. Uträknat är det 1 850 000', 'Du har tömt raden']);
  check('what cannot be read is said to be written too, and shown in the second column', [open(A.skriv(start, INK2R, '7410', '12x'), 'INK2R', '7410').match(/Du har[^.]*/)[0], open(A.skriv(withBook('INK3'), 'b1', '8671', '12x'), 'INK3R', '8651').match(/Den andra.*? Töm/)[0]],
    ['Du har skrivit värdet själv', 'Den andra kolumnen, fältkod 8671: 12x Töm']);
  check('an amount from one row, two, or more', [cell('A'), cell('A', 'B'), cell('A', 'B', 'C')].map(V.kallan), ['A 1', 'A 1 och B 1', '3 rader']);
}
check('what is open when, for a company and for a person', [['INK2', '2026-12-01'], ['INK2', '2026-12-20'], ['INK2', '2027-02-01'], ['INK2', '2027-08-03'], ['NE', '2027-05-03']]
  .map(([deklaration, day]) => V.periodtext({ deklaration, period: '2026P4' }, day)), ['Testinlämningen öppnar 2026-12-15 och inlämningen 2027-01-07. Sista dag är 2027-08-02.',
  'Testinlämningen är öppen. Inlämningen öppnar 2027-01-07. Sista dag är 2027-08-02.', 'Inlämningen är öppen. Sista dag är 2027-08-02.', 'Sista dag var 2027-08-02.', 'Inlämningen är öppen. Sista dag är 2027-05-03.']);
{
  const offered = [...V.attLaggaTill(calc(start).u).matchAll(/<option value="([A-Z0-9]+)">/g)].map(m => m[1]);
  check('every form of the period can be added, each once', [offered.length, [...offered].sort()], [S.blanketter('2026P4').length, [...S.blanketter('2026P4')].sort()]);
  check('the declaration’s own first', offered.slice(0, 3), ['INK2', 'INK2R', 'INK2S']);
  check('every declaration has its last step', DECLARATIONS.map(d => V.underskriften(d).length > 80 && read(V.underskriften(d)).wrong), ['', '', '', '']);
  check('the table of the periods', [read(V.perioderna()).wrong, read(V.perioderna()).tags.filter(t => t.name === 'tr').length], ['', D.PERIODER.length + 1]);
}

/* ── For the binder ─────────────────────────────────────────────────────── */

{
  const w2 = A.skriv(full('INK2'), 'b2', '7410', '5');
  const c = calc(w2);
  const tables = L.tabeller(c.u, c.r, c.notes);
  check('a sheet for the overview, each form with something in it, the accounts and the remarks', tables.map(t => t.flik), ['Översikt', 'INK2', 'INK2R', 'INK2S', 'Konton', 'Kontroll']);
  const sheet = tables.find(t => t.flik === 'INK2R');
  const b = c.r.block.find(x => x.namn === 'INK2R');
  const rows = new Map(sheet.rader.filter(x => x.celler[2]).map(x => [x.celler[2], x.celler]));
  every('every amount of a form is on its sheet, as a number', [...b.falt].filter(([k, x]) => x.varde !== '' && !/^701/.test(k)), ([k, x]) => (rows.get(k) && rows.get(k)[5] === Number(x.varde) ? '' : `${k}: ${rows.get(k)}`));
  check('a row by its own words, its group before them, a sum marked as one', [rows.get('7410')[1], tables.find(t => t.flik === 'INK2S').rader.find(x => x.celler[2] === '7651').celler[1], ...['7410', '7450'].map(k => sheet.rader.find(x => x.celler[2] === k).slag),
    tables.find(t => t.flik === 'INK2S').rader.find(x => x.celler[2] === '7670').slag], ['Nettoomsättning', 'Bokförda kostnader som inte ska dras av: Skatt på årets resultat', '', '', 'summa']);
  const nameless = calc({ ...w2, ident: { ...w2.ident, orgnr: '' } });
  check('whom it is for, with the number or without', [c, nameless].map(y => L.tabeller(y.u, y.r, y.notes)[0].rader.find(x => x.celler[0] === 'Gäller').celler[1]), ['Exempelbolaget AB, 559999-9991', 'Exempelbolaget AB']);
  check('a table with headings has them, and one without has none', (L.html(c.u, c.r, c.notes, TODAY).match(/<thead>/g) || []).length, tables.filter(t => t.kolumner.some(([n]) => n)).length);
  check('with where it comes from, and what it would have been', [rows.get('7511')[6], rows.get('7410')[6]], ['Konto 4010', `Skrivet för hand. Uträknat: ${P.visaTal(1850000)} (Konto 3001).`]);
  every('every row is as wide as its table', tables.flatMap(t => t.rader.map(x => [t, x])), ([t, x]) => (x.slag === 'rubrik' || x.celler.length <= t.kolumner.length ? '' : `${t.flik}: ${x.celler}`));
  const accounts = tables.find(t => t.flik === 'Konton').rader.map(x => x.celler);
  const strange = calc({ ...w2, konton: w2.konton.map(k => (k.konto === '1930' ? { ...k, sru: ['7214'] } : k)) });
  check('and why it is on its row', [accounts, L.tabeller(strange.u, strange.r, strange.notes).find(t => t.flik === 'Konton').rader.map(x => x.celler)]
    .map(list => ['1930', '4010', '6110'].map(n => list.find(x => String(x[0]) === n).at(-1))), [['BAS', 'BAS lämnar valet öppet', 'Räknas inte med'], ['BAS. Filen anger fältkod 7214.', 'BAS lämnar valet öppet', 'Räknas inte med']]);
  check('with its amounts, this year and last', ['1930', '4010'].map(n => accounts.find(x => String(x[0]) === n).slice(0, 5)), [['1930', 'Företagskonto', 541008, 310000, '2.26'], ['4010', 'Inköp av varor', 640000, 560000, '3.5']]);
  check('on paper a sum looks like one', [...L.html(calc(start).u, calc(start).r, [], TODAY).matchAll(/<tr class="summa">([\s\S]*?)<\/tr>/g)].map(m => words(m[1])).filter(t => /^4\./.test(t)), ['4.15 Överskott (flyttas till p. 1.1 på sid. 1) 7670 + 268 803 Summa: raderna ovan']);
  check('every account with a balance is among the accounts', accounts.length, c.r.koppling.konton.filter(k => k.saldo || k.forra).length);

  const calls = [];
  class Writer {
    constructor(name) { this.name = name; }
    addFormat(f) { return f; }
    setColumn(...a) { calls.push(['column', ...a]); }
    writeString(r, k, v, f, s) { calls.push(['string', r, k, v, s]); }
    writeNumber(r, k, v, f, s) { calls.push(['number', r, k, v, s]); }
    freezePanes(...a) { calls.push(['freeze', ...a]); }
    fitToPage(s, o) { calls.push(['fit', s, o]); }
    save() { return 'made'; }
  }
  const odd = { ...w2, konton: w2.konton.map((k, i) => (i ? k : { ...k, namn: '=HYPERLINK("x")\u0007' })) };
  const o = calc(odd);
  L.excel(o.u, o.r, o.notes, Writer).then((out) => {
    const strings = calls.filter(x => x[0] === 'string');
    check('the workbook is made of the same tables', [out, [...new Set(strings.map(x => x[4]))]], ['made', tables.map(t => t.flik)]);
    check('a text from a file is never a formula, and has no control signs', [strings.filter(x => /^=./.test(x[3]) || /[\u0000-\u0008]/.test(x[3])).length, strings.some(x => x[3] === ' =HYPERLINK("x")')], [0, true]);
    every('no cell is written twice', calls.filter(x => x[0] !== 'column' && x[0] !== 'freeze' && x[0] !== 'fit').map(x => `${x[4]} ${x[1]} ${x[2]}`), (cell, i, all) => (all.indexOf(cell) === i ? '' : cell));
    every('a number is a number', calls.filter(x => x[0] === 'number'), x => (Number.isFinite(x[3]) ? '' : x.join(' ')));
    done();
  });
}

/* ── The scripts as the page loads them ─────────────────────────────────── */

{
  const list = [...PAGE.matchAll(/<script src="\.\/inkomstdeklaration\/js\/([^"?]+)\?v=(\d+)"/g)].map(m => [m[1], m[2]]);
  const files = fs.readdirSync(path.join(__dirname, '../js')).filter(f => f.endsWith('.js'));
  check('the page loads every script there is, each once', list.map(([f]) => f).sort(), files.sort());
  const context = vm.createContext({ TextDecoder, TextEncoder });
  every('each after what it needs, with nothing but the browser’s own', list.map(([f]) => f).filter(f => !['sru-dom.js', 'sru-ui.js'].includes(f)), f =>
    thrown(() => vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', f), 'utf8'), context, { filename: f })));
  const files2 = (scope) => vm.runInContext(`(() => { const b = KVOT_SRU_SIE.las(KVOT_SRU_EXEMPEL.sie('INK2', '2026P4'));
    const w = KVOT_SRU_ARBETE.medBok(KVOT_SRU_ARBETE.nytt('INK2', '2026P4', 'x'), b, KVOT_SRU_SIE.konton(b), 'x');
    const r = KVOT_SRU_RAKNA.rakna(KVOT_SRU_ARBETE.underlag(w, '${TODAY}'));
    return KVOT_SRU.blanketterSru(KVOT_SRU_RAKNA.filblock(r), { ...w.ident, datum: '20270201', tid: '120000' }); })()`, scope);
  check('and they make the same file there', files2(context), fileOf(withBook('INK2')));
}
{
  const css = fs.readFileSync(path.join(__dirname, '../css/inkomstdeklaration.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const sources = PAGE + SCRIPT + ['sru-visa.js', 'sru-underlag.js'].map(f => fs.readFileSync(path.join(__dirname, '../js', f), 'utf8')).join('');
  const rules = new Set([...css.matchAll(/([^{}]+)\{/g)].flatMap(m => [...m[1].matchAll(/\.(-?[a-z][a-zA-Z0-9-]*)/g)].map(x => x[1])));
  every('every class with a rule is used', [...rules].filter(k => /^sru-/.test(k)), k => (new RegExp(`(?<![\\w-])${k}(?![\\w-])`).test(sources) ? '' : k));
  every('every class of the page’s own has a rule', new Set([...sources.matchAll(/(?<![\w#$-])(?:class="|klasser\()([^">]*)/g)].flatMap(m => m[1].match(/sru-[a-z0-9-]*[a-z0-9]/g) || [])), k => (rules.has(k) ? '' : k));
}

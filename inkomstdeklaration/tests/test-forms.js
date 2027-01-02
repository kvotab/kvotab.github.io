/* The forms filled in: amounts carried and added up, the suggestions, the
   reconciliations and the remarks.

     node inkomstdeklaration/tests/test-forms.js

   The amounts expected are worked out by hand from the four made-up companies
   in sru-exempel.js, and from the example Skatteverket works through in its
   guide to NE (SKV 306, "Alice"). */
'use strict';

const { check, every, done } = require('./check.js');
const D = require('../js/sru-data.js');
const S = require('../js/sru.js');
const SIE = require('../js/sru-sie.js');
const R = require('../js/sru-rakna.js');
const F = require('../js/sru-forslag.js');
const C = require('../js/sru-kontroll.js');
const A = require('../js/sru-arbete.js');
const X = require('../js/sru-exempel.js');
const H = require('../js/sru-hjalp.js');

const TODAY = '2027-02-01';
const SENDER = { samma: true, postnr: '75334', postort: 'Uppsala' };

/** A work with a book in it, as when the file is opened on an empty page. */
function withBook(text, period = '2026P4') {
  const book = SIE.las(text);
  const w = A.medBok(A.nytt('INK2', period, 'x'), book, SIE.konton(book), 'bok.se');
  return { ...w, leverantor: { ...w.leverantor, ...SENDER } };
}
/** An empty work, filled in by hand: { form: { code: text } } or a list of them. */
function byHand(declaration, forms, period = '2026P4', ident = { orgnr: { INK2: '559999-9991', INK3: '802999-9995', INK4: '969999-9992', NE: '640823-3234' }[declaration], namn: 'Exempel' }) {
  const list = Array.isArray(forms) ? forms : Object.entries(forms);
  return { ...A.nytt(declaration, period, 'x'), ident, leverantor: { ...A.nytt(declaration, period).leverantor, ...SENDER },
    block: list.map(([namn, egna, whose], i) => ({ id: `b${i + 1}`, namn, ident: whose || null, egna })) };
}
function calc(w, today = TODAY) {
  const u = A.underlag(w, today);
  const r = R.rakna(u);
  const cell = (form, code, n = 0) => r.hamta(r.block.filter(b => b.namn === form)[n], String(code));
  const v = (form, code, n) => { const c = cell(form, code, n); return c ? c.varde : null; };
  const all = (form, n = 0) => Object.fromEntries([...r.block.filter(b => b.namn === form)[n].falt].filter(([, c]) => c.varde !== '').map(([k, c]) => [k, c.varde]));
  return { u, r, v, cell, all, notes: C.kontrollera(u, r) };
}
const accept = (w, ...ids) => ({ ...w, godtagna: Object.fromEntries(ids.map(i => [i, true])) });
const remarks = (x, level) => x.notes.filter(n => !level || n.niva === level).map(n => n.text);

/* ── The four examples ──────────────────────────────────────────────────── */

for (const period of ['2025P4', '2026P4']) {
  for (const d of ['INK2', 'INK3', 'INK4', 'NE']) {
    const x = calc(withBook(X.sie(d, period), period));
    check(`${d} ${period}: the right declaration and period`, [x.u.deklaration, x.u.period], [d, period]);
    check(`${d} ${period}: the books balance and the result is theirs`, x.r.avstamning.filter(a => ['balans', 'resultat'].includes(a.id)).map(a => [a.id, a.skillnad, a.lage]),
      [['balans', 0, 'ok'], ['resultat', 0, 'ok']]);
    check(`${d} ${period}: every account has a row, and nothing is wrong with the values`, [x.r.koppling.okopplade.length, x.r.block.flatMap(b => [...b.falt.values()].filter(c => c.fel)).length], [0, 0]);
  }
}

const ink2 = withBook(X.sie('INK2', '2026P4'));
const INK2R = { 7011: '20260101', 7012: '20261231', 7215: '80000', 7243: '110000', 7251: '210000', 7261: '15200', 7281: '541008', 7301: '50000', 7302: '526608',
  7321: '160000', 7365: '65000', 7368: '18400', 7369: '104200', 7370: '32000', 7410: '1850000', 7411: '20000', 7417: '1200', 7450: '211608', 7511: '640000',
  7513: '247200', 7514: '608697', 7515: '40000', 7522: '6500', 7525: '60000', 7528: '57195' };
let x = calc(ink2);
check('INK2R, every row of it', x.all('INK2R'), INK2R);
check('INK2S and INK2 before anything is accepted', [x.all('INK2S'), x.all('INK2')],
  [{ 7011: '20260101', 7012: '20261231', 7650: '211608', 7651: '57195', 7670: '268803', 8022: '36000' }, { 7011: '20260101', 7012: '20261231', 7104: '268803' }]);
check('the suggestions', x.r.forslag.map(g => [g.namn, g.punkt, ...g.poster.map(p => p.belopp)]),
  [['INK2S', '4.3c', 4500, 3000], ['INK2S', '4.5c', 1200], ['INK2S', '4.20', 25000], ['INK2S', '4.6a', 2550], ['INK2', '1.4', 36000]]);
check('the tax in the books is not that of 4.15 yet', (({ skillnad, lage }) => [skillnad, lage])(x.r.avstamning.find(a => a.id === 'skatt')), [57195 - 55372, 'obs']);

x = calc(accept(ink2, '7653:6072', '7653:6982', '7754:8314', '7654:schablon', '7132:7412', '8026:2893'));
/* 211 608 + 57 195 + 7 500 − 1 200 + 2 550 = 277 653; 20,6 % of 277 650 = 57 195; 24,26 % of 36 000 = 8 733 */
check('accepted: 4.15, 1.1 and the way there', [x.v('INK2S', 7653), x.v('INK2S', 7754), x.v('INK2S', 7654), x.v('INK2S', 7670), x.v('INK2', 7104), x.v('INK2', 7132), x.v('INK2S', 8026)],
  ['7500', '1200', '2550', '277653', '277653', '36000', '25000']);
check('and everything goes together', x.r.avstamning.map(a => [a.id, a.skillnad, a.lage]), [['balans', 0, 'ok'], ['resultat', 0, 'ok'], ['skatt', 0, 'ok'], ['loneskatt', 0, 'ok']]);
check('from the result to what is taxed', x.r.utfall.map(l => [l.text, l.punkt || '', l.belopp]), [['Bokfört resultat', '4.1', 211608], ['Skattemässiga justeringar', '', 66045],
  ['Överskott', '4.15', 277653], ['Skatt, 20,6 %', '', 57195], ['Särskild löneskatt, 24,26 %', '', 8733]]);
check('the tax is of whole tens, and none on a loss', [R.skatt(277653), R.skatt(9), R.skatt(10), R.skatt(-100)], [57195, 0, 2, 0]);
every('and in whole kronor: the öre fall away, and never a krona with them', [...Array.from({ length: 30000 }, (_, i) => 10 * i), 99999999990, 123456789010],
  n => (R.skatt(n) === Number(BigInt(n) * 2060n / 10000n) ? '' : `${n}: ${R.skatt(n)}`));

x = calc(withBook(X.sie('NE', '2026P4')));
check('NE, every row of it', x.all('NE'), { 7011: '20260101', 7012: '20261231', 7212: '24000', 7250: '28000', 7280: '139100', 7381: '21500', 7382: '6400', 7300: '163200',
  7400: '486000', 7401: '38000', 7403: '150', 7500: '52000', 7501: '91700', 7503: '850', 7505: '14400', 7440: '365200', 7600: '365200', 7630: '365200' });
x = calc(accept(withBook(X.sie('NE', '2026P4')), '7601:6072', '7700:8314', '7714:25'));
/* 365 200 + 1 200 − 150 = 366 250, a quarter of it 91 562 */
check('NE: the deduction for own contributions is of R42', [x.r.block[0].delsummor.get('7713').belopp, x.v('NE', 7714), x.v('NE', 7630)], [366250, '91562', '274688']);
check('NE: what goes into Inkomstdeklaration 1', [x.r.attForaIn.blankett, x.r.attForaIn.rader.map(l => [l.punkt, l.belopp])], ['Inkomstdeklaration 1', [['10.1', 274688]]]);

x = calc(withBook(X.sie('INK4', '2026P4')));
check('INK4R: the capital in its parts, and what goes out', ['7310', '7311', '7312', '7314', '7450'].map(k => x.v('INK4R', k)), ['206000', '-455000', '632000', '383000', '632000']);
x = calc(accept(withBook(X.sie('INK4', '2026P4')), '7653:6072', '7653:6982'));
check('INK4S: 632 000 + 2 600 + 1 800', x.v('INK4S', 7670), '636400');

const association = withBook(X.sie('INK3', '2026P4'));
x = calc({ ...association, block: association.block.map(b => (b.namn === 'INK3R' ? { ...b, egna: { 8673: '96 000', 8770: '51 000' } } : b)) });
check('INK3: the second column to 6.21, 7.1 and the main form', [x.v('INK3R', 8685), x.v('INK3S', 8686), x.v('INK3S', 8695), x.r.attForaIn.rader.map(l => [l.punkt, l.belopp])], ['45000', '45000', '45000', [['1.1', 45000]]]);

/* ── Skatteverket's own example ─────────────────────────────────────────── */

const alice = byHand('NE', { NE: { 7501: '4000', 7505: '3000', 7211: '15000', 7212: '7000', 7280: '22000', 7606: '27000', 7704: '700', 7705: '21000', 7021: 'x' } }, '2025P4');
x = calc(alice);
check('Alice in SKV 306: R11, R12, B10 and R48', [x.v('NE', 7440), x.v('NE', 7600), x.v('NE', 7300), x.v('NE', 7730), x.v('NE', 7630)], ['-7000', '-7000', '44000', '1700', '']);

/* ── How amounts travel ─────────────────────────────────────────────────── */

x = calc({ ...ink2, block: ink2.block.map(b => (b.namn === 'INK2R' ? { ...b, egna: { 7450: '300 000' } } : b)) });
check('a value of your own is what is carried on: 3.26 to 4.1, 4.15 and 1.1', [x.v('INK2S', 7650), x.v('INK2S', 7670), x.v('INK2', 7104), x.cell('INK2R', 7450).auto], ['300000', '357195', '357195', '211608']);
check('and the page says that the rows give something else', remarks(x, 'varning').find(t => /^Resultaträkningen/.test(t)),
  'Resultaträkningen går inte ihop. Raderna tillsammans: 211\u00a0608. Årets resultat: 300\u00a0000. Skillnad: 88\u00a0392. Du har själv skrivit 3.26.');
x = calc({ ...ink2, block: ink2.block.map(b => (b.namn === 'INK2S' ? { ...b, egna: { 7651: '' } } : b)) });
check('an emptied row is empty and counts as nothing', [x.v('INK2S', 7651), x.v('INK2S', 7670)], ['', '211608']);

x = calc(byHand('INK2', { INK2: {}, INK2R: { 7410: '1000', 7513: '1500' }, INK2S: {} }));
check('a loss goes the other way: 3.27, 4.2, 4.16 and 1.2', [x.v('INK2R', 7450), x.v('INK2R', 7550), x.v('INK2S', 7650), x.v('INK2S', 7750), x.v('INK2S', 7670), x.v('INK2S', 7770), x.v('INK2', 7104), x.v('INK2', 7114)],
  ['', '500', '', '500', '', '500', '', '500']);
x = calc(byHand('INK2', { INK2: {}, INK2R: { 7410: '1000' }, INK2S: { 7750: '', 7653: '10', 7754: '1010' } }));
check('a sum of nothing is a nought and not an empty row', x.v('INK2S', 7670), '0');

/* What is carried from one form to another, a profit and a loss: what is
   written on the one, and the rows it is found on. */
const CARRIED = [
  ['INK4', [['INK4R', { 7410: '100' }], ['INK4S', {}]], { INK4R: { 7450: '100', 7550: '' }, INK4S: { 7650: '100', 7750: '', 7670: '100', 7770: '' } }],
  ['INK4', [['INK4R', { 7513: '100' }], ['INK4S', {}]], { INK4R: { 7450: '', 7550: '100' }, INK4S: { 7650: '', 7750: '100', 7670: '', 7770: '100' } }],
  ['INK4', [['INK4S', {}], ['N3B', { 7800: '30' }], ['N3B', { 7900: '50' }]], { INK4S: { 7642: '30', 7742: '50', 7770: '20' } }],
  ['INK3', [['INK3R', { 8673: '100' }], ['INK3S', {}]], { INK3R: { 8685: '100', 8785: '' }, INK3S: { 8686: '100', 8786: '', 8695: '100', 8795: '' } }],
  ['INK3', [['INK3R', { 8770: '100' }], ['INK3S', {}]], { INK3R: { 8685: '', 8785: '100' }, INK3S: { 8686: '', 8786: '100', 8695: '', 8795: '100' } }],
  ['INK3', [['INK3K', {}], ['N3B', { 7800: '30' }], ['N3B', { 7900: '50' }]], { INK3K: { 8602: '30', 8703: '50', 8710: '20' } }],
  ['INK2', [['INK2R', { 7528: '40', 7410: '100' }], ['INK2S', {}]], { INK2S: { 7650: '60', 7651: '40', 7670: '100' } }],
  ['NE', [['NE', {}], ['NEA', { 7400: '30' }], ['NEA', { 7500: '50' }]], { NEA: { 7440: '30', 7600: '30', 7680: '30' }, NE: { 7603: '30', 7702: '50' } }],
  ['NE', [['NE', { 7500: '100' }]], { NE: { 7440: '-100', 7600: '-100', 7630: '', 7730: '100' } }],
];
every('carried from form to form, a profit to its row and a loss to its own', CARRIED, ([declaration, forms, want]) => {
  const got = calc(byHand(declaration, forms));
  const wrong = Object.entries(want).flatMap(([form, codes]) => Object.entries(codes).map(([code, value]) => [form, code, value, got.v(form, code)])).filter(([, , value, is]) => value !== is);
  return wrong.map(([form, code, value, is]) => `${form} ${code} is ${JSON.stringify(is)} and not ${value}`).join(', ');
});

/* Last year in the books: its result is worked out of its rows, unless it is booked. */
const lastResult = (...res) => { const y = calc(withBook([X.sie('INK2', '2026P4').replace(/^#RES -1 .*\r?\n/gm, '').replace(/\s+$/, ''), ...res.map(([k, v]) => `#RES -1 ${k} ${v}`)].join('\r\n')));
  return [y.cell('INK2R', 7450).forra, y.cell('INK2R', 7550).forra]; };
check("last year's profit, last year's loss, and one that is booked", [lastResult([3001, -500], [4010, 200]), lastResult([3001, -100], [4010, 200]), lastResult([3001, -500], [4010, 200], [8999, 290]), lastResult()],
  [[300, null], [null, 100], [290, null], [null, null]]);

/* Two N3B: numbered, and added up in 4.7a and 4.7b. */
x = calc(byHand('INK2', [['INK2', {}], ['INK2R', { 7410: '1000' }], ['INK2S', { 7672: '30' }], ['N3B', { 7800: '100', 7806: '50', 7907: '500' }], ['N3B', { 7900: '2000' }], ['N3B', { 7800: '7' }]]));
{
  const numbers = (form, period, ...cards) => { const y = calc(byHand('NE', cards.map(egna => [form, egna]), period)); return cards.map((_, i) => y.v(form, 7014, i)); };
  const [A1, B1] = ['559999-9991', '556677-8899'];
  check('forms of a kind are numbered, one alone is not', [numbers('NEA', '2026P4', {}, {}, {}), numbers('NEA', '2026P4', {})], [['1', '2', '3'], ['']]);
  check('K10 was numbered all through, and is since 2026P4 numbered for each company', [numbers('K10', '2025P4', { 4530: A1 }, { 4530: B1 }), numbers('K10', '2026P4', { 4530: A1 }, { 4530: B1 }),
    numbers('K10', '2026P4', { 4530: A1 }, { 4530: B1 }, { 4530: A1 }), numbers('K10', '2026P4', {}, {})], [['1', '2'], ['', ''], ['1', '', '2'], ['', '']]);
}
check('N3B: its result, and the adjusted cost of the share', [x.v('N3B', 7830), x.v('N3B', 7807), x.v('N3B', 7909), x.v('N3B', 7930, 1), x.v('N3B', 7908, 1), x.v('N3B', 7909, 1)],
  ['100', '100', '350', '2000', '2000', '2000']);
/* 1 000 + 107 − 2 000 = −893, and 30 of the loss is held back in 4.14c: 1.2 is both */
check('INK2S: the profits together, the losses together', [x.v('INK2S', 7659), x.v('INK2S', 7759), x.v('INK2S', 7770), x.v('INK2', 7114)], ['107', '2000', '863', '893']);

/* Näringsbilagan and Inkomstdeklaration 1. */
const naring = { 7400: '100000', 7711: '10000' };
x = calc(byHand('NE', { NE: naring }));
/* 24,26 % of 10 000 is 2 426 */
check('NE: the special tax on pension premiums', [x.v('NE', 7712), x.v('NE', 7630)], ['2426', '87574']);
x = calc(accept(byHand('NE', { NE: naring }), '7714:25'));
/* R42 is 87 574, a quarter 21 893 */
check('NE: with the deduction', [x.v('NE', 7714), x.v('NE', 7630)], ['21893', '65681']);
check('NE: the pension premium goes into Inkomstdeklaration 1 too', x.r.attForaIn.rader.map(l => [l.punkt, l.belopp]), [['10.1', 65681], ['10.6', 10000]]);
x = calc(byHand('NE', [['NE', { 7400: '100000' }], ['INK1', {}]]));
const passive = calc(byHand('NE', [['NE', { 7400: '100000', 7021: 'X' }], ['INK1', {}]]));
check('INK1: an active business is on another row than a passive one', [x.v('INK1', 1200), x.v('INK1', 1250), passive.v('INK1', 1200), passive.v('INK1', 1250), passive.r.attForaIn], ['100000', '', '', '100000', null]);

/* The rows say themselves where on Inkomstdeklaration 1 they go: "p. 10.1 eller 10.3",
   the first for an active business and the second for a passive one. */
{
  const rows = ['2025P4', '2026P4'].flatMap(period => ['NE', 'N3A'].flatMap(form => S.blankett(form, period).falt.filter(f => /INK ?1/.test(f.text)).map(f => ({ period, form, f }))));
  check('seven such rows on NE and eight on N3A, in both editions', rows.length, 30);
  every('each amount goes to the point its own row names', rows.flatMap(x => [{ ...x, passive: false }, { ...x, passive: true }]), ({ period, form, f, passive }) => {
    const points = [...f.text.matchAll(/(?:p\. ?|eller |och )(\d+\.\d+)/g)].map(m => m[1]);
    const own = { [form === 'NE' ? 7400 : 6400]: '100000', [f.kod]: '7001', ...(passive ? { 7021: 'X' } : {}) };
    const got = calc(byHand('NE', [...(form === 'NE' ? [] : [['NE', {}]]), [form, own], ['INK1', {}]], period));
    const ink1 = got.r.block.find(b => b.namn === 'INK1');
    const on = [...ink1.falt].filter(([, c]) => c.varde === '7001').map(([k]) => ink1.def.avKod.get(k).punkt);
    const want = points[passive ? points.length - 1 : 0];
    return JSON.stringify(on) === JSON.stringify([want]) ? '' : `${period} ${form} ${f.kod} is on ${on} and says ${points} (${f.text})`;
  });
}

/* Someone else's form in the same file. */
const others = (orgnr) => calc(byHand('NE', [['NE', { 7400: '100000' }], ['NE', { 7400: '7' }, { orgnr, namn: 'B' }], ['INK1', {}]]));
check("another person's form is kept apart, also before the number is written", [others('701063-2391').v('INK1', 1200), others('').v('INK1', 1200), others('640823-3234').v('INK1', 1200)], ['100000', '100000', '100007']);

/* A business outside the EEA has a form NE of its own, and what it has on forms NEA goes there. */
{
  const ne = (...forms) => calc(byHand('NE', forms));
  const twice = (y) => remarks(y, 'fel').filter(t => /två gånger/.test(t)).length;
  const both = ne(['NE', { 7400: '100000' }], ['NE', { 7400: '7000', 7021: 'X', 7024: 'X' }], ['INK1', {}]);
  check('two forms NE are right when one of them is for a business outside the EEA', [twice(both), both.v('INK1', 1200), both.v('INK1', 1250)], [0, '100000', '7000']);
  check('but not two of the same kind, nor a third', [twice(ne(['NE', { 7400: '1' }], ['NE', { 7400: '1' }])), twice(ne(['NE', { 7400: '1', 7024: 'X' }], ['NE', { 7400: '1', 7024: 'X' }])),
    twice(ne(['NE', { 7400: '1' }], ['NE', { 7400: '1', 7024: 'X' }], ['NE', { 7400: '1' }]))], [1, 1, 1]);
  const spread = ne(['NE', { 7400: '1' }], ['NE', { 7400: '1', 7024: 'X' }], ['NEA', { 7400: '30' }], ['NEA', { 7400: '500', 7024: 'X' }], ['NEA', { 7500: '4' }]);
  check('each NEA is on the NE of its own kind, and on that one only', [0, 1].map(n => [spread.v('NE', 7603, n), spread.v('NE', 7702, n)]), [['30', '4'], ['500', '']]);
  const alone = ne(['NE', { 7400: '1' }], ['NEA', { 7400: '30' }], ['NEA', { 7400: '500', 7024: 'X' }]);
  check('with one NE they are all on it', alone.v('NE', 7603), '530');
  check('the deduction for contributions is offered on the one inside the EEA, whichever comes first', [both, ne(['NE', { 7400: '7000', 7024: 'X' }], ['NE', { 7400: '100000' }])].map(y => y.r.forslag.filter(g => g.kod === '7714').map(g => g.block)), [['b1'], ['b2']]);
}

/* ── Gifts ──────────────────────────────────────────────────────────────── */

{
  /* Skatteverket's own example: a surplus of 300 000 and a gift of 10 000. The tax is 61 800, and 2 060 less. */
  const gifts = (over, gava, tax = {}) => calc(byHand('INK2', { INK2: { 1581: gava }, INK2R: { 7410: over, ...tax }, INK2S: {} }));
  const outcome = (y) => y.r.utfall.filter(l => /^Skatt/.test(l.text)).map(l => [l.text, l.belopp]);
  check('a gift takes 20,6 % of itself off the tax', outcome(gifts('300000', '10000')), [['Skattemässiga justeringar', 0], ['Skatt, 20,6 %', 61800], ['Skattereduktion för gåva', -2060]]);
  check('and leads to its row', (l => [l.punkt, l.block, l.kod])(gifts('300000', '10000').r.utfall.find(l => /gåva/.test(l.text)) || {}), ['1.16', 'b1', '1581']);
  const less = (...a) => (l => (l ? l.belopp : null))(gifts(...a).r.utfall.find(l => /gåva/.test(l.text)));
  check('not more than the tax there is, nor for more than 800 000, and none without a surplus', [less('1000', '10000'), less('90000000', '900000'), less('-70000', '10000'), less('300000', '')], [-206, -164800, null, null]);
  const tax = gifts('300000', '10000', { 7528: '59740' }).r.avstamning.find(a => a.id === 'skatt');
  /* 300 000 − 59 740 are booked as the result, and the tax is put back in 4.3a */
  check('the tax in the books goes together with it', [tax.rader, tax.skillnad, tax.lage], [[['20,6 % av överskottet', 61800], ['Skattereduktion för gåva, 1.16', -2060], ['Bokförd skatt, 3.25', 59740]], 0, 'ok']);

  const book = (year, period, res = { 6993: 12000 }) => withBook(X.sie('INK2', period).replace(/#RAR 0 .*/, `#RAR 0 ${year[0]} ${year[1]}`)
    .concat('\n#KONTO 6993 "Lämnade bidrag och gåvor"\n#KONTO 6970 "Gåva till Exempelhjälpen"\n#KONTO 7630 "Gåvor till personalen"\n', ...Object.entries(res).map(([k, v]) => `#RES 0 ${k} ${v}\n`)), period);
  const offered = (...a) => calc(book(...a)).r.forslag.find(g => g.kod === '1581');
  check('the account for gifts is offered as what the reduction is made of', (g => [g.namn, g.punkt, g.poster.map(p => [p.konto, p.belopp])])(offered(['20260101', '20261231'], '2026P4', { 6993: 12000, 6970: 3000, 7630: 500 }) || { poster: [] }), ['INK2', '1.16', [['6970', 3000], ['6993', 12000]]]);
  check('accepted, it is on the row', calc(accept(book(['20260101', '20261231'], '2026P4'), '1581:6993')).v('INK2', 1581), '12000');
  check('in a broken year it says which gifts count', [['20260101', '20261231'], ['20260501', '20270430']].map(y => / Det är gåvorna under kalenderåret som räknas/.test((offered(y, '2026P4') || {}).text)), [false, true]);
  check('not on the forms before, where 1.16 is another thing', offered(['20250101', '20251231'], '2025P4') === undefined);
}

/* ── The help that goes by the year ─────────────────────────────────────── */

check('gifts are told of on the row that is there for them, and beside what is not deducted', [/godkänt\./.test(H.hjalp('INK2', '1581', '2026P4')), ...['2025P4', '2026P1', '2026P2', '2026P3', '2026P4', '2027P1'].map(p => (/i 1\.16\.$/.test(H.hjalp('INK2S', '7653', p)) ? '1.16' : /på blankett FRI\.$/.test(H.hjalp('INK2S', '7653', p)) ? 'FRI' : ''))],
  [true, '', '', 'FRI', 'FRI', '1.16', '1.16']);
check('travel to work is deducted over 11 000 until 2025, and over 15 000 from 2026', ['2024P4', '2025P4', '2026P4', '2027P4'].map(p => /överstiger (.*) kronor/.exec(H.hjalp('NE', '7704', p))[1]), ['11 000', '11 000', '15 000', '15 000']);
every('every text of help is a text, in each edition', ['2025P4', '2026P4'].flatMap(p => S.blanketter(p).flatMap(n => S.blankett(n, p).falt.map(f => [n, f.kod, p]))), ([n, k, p]) => (typeof H.hjalp(n, k, p) === 'string' && !/undefined|=>/.test(H.hjalp(n, k, p)) ? '' : `${n} ${k} ${p}`));

/* ── The suggestions ────────────────────────────────────────────────────── */

const sie = (year, ub, res, opening = {}) => ['#FLAGGA 0', '#ORGNR 559999-9991', '#FNAMN "Exempelbolaget AB"', '#FTYP AB', `#RAR 0 ${year[0]} ${year[1]}`,
  ...[...Object.entries(ub), ...Object.entries(res), ...Object.entries(opening)].map(([k]) => `#KONTO ${k} "${NAMES[k] || `Konto ${k}`}"`),
  ...Object.entries(opening).map(([k, v]) => `#IB 0 ${k} ${v}`), ...Object.entries(ub).map(([k, v]) => `#UB 0 ${k} ${v}`),
  ...Object.entries(res).map(([k, v]) => `#RES 0 ${k} ${v}`)].join('\n');
const NAMES = { 2118: 'Periodiseringsfond 2018', 2119: 'Periodiseringsfond 2019', 8314: 'Ränta på skattekontot', 8310: 'Ränta på bankkontot', 2120: 'Periodiseringsfond 2020', 2128: 'Periodiseringsfond 2018', 6992: 'Övriga externa kostnader, ej avdragsgilla', 6072: 'Representation, avdragsgill',
  6991: 'Parkeringsböter', 8010: 'Utdelning från dotterbolag', 8070: 'Nedskrivning av andelar', 6250: 'Porto' };
const suggested = (w) => Object.fromEntries(calc(w).r.forslag.flatMap(g => g.poster.map(p => [p.id, p.belopp])));
const FULL = ['20260101', '20261231'];

check('2,55 % of the funds at the start, for a year of twelve months', suggested(withBook(sie(FULL, { 2120: -100000 }, { 3001: -1 }, { 2120: -100000 })))['7654:schablon'], 2550);
check('for eighteen months half as much again', suggested(withBook(sie(['20250701', '20261231'], { 2120: -100000 }, { 3001: -1 }, { 2120: -100000 })))['7654:schablon'], 3825);
check('the rate of the year the year ends in', suggested(withBook(sie(['20240501', '20250430'], { 2120: -100000 }, { 3001: -1 }, { 2120: -100000 }), '2025P1'))['7654:schablon'], 1960);
check('no funds at the start, no such income', '7654:schablon' in suggested(withBook(sie(FULL, { 2126: -100000 }, { 3001: -1 }))), false);
check('funds from the years of a higher tax are counted up: 4 % of 2020, 6 % of 2018', (s => [s['7673:2120'], s['7673:2128']])(suggested(withBook(sie(FULL, { 2120: -40000 }, { 3001: -1 }, { 2120: -100000, 2128: -50000 })))), [2400, 3000]);
check('4 % from 2019 on, 6 % before', (s => [s['7673:2118'], s['7673:2119']])(suggested(withBook(sie(FULL, { 1930: 1 }, { 3001: -1 }, { 2118: -10000, 2119: -10000 })))), [600, 400]);
check('it is the year the fund’s own financial year began that decides: set aside 2020-07–2021-06 it is 4 %, 2018-07–2019-06 6 %, and in 2021 nothing', [
  suggested(withBook(sie(['20260701', '20270630'], { 2121: -40000 }, { 3001: -1 }, { 2121: -100000 })))['7673:2121'],
  suggested(withBook(sie(['20240701', '20250630'], { 1930: 1 }, { 3001: -1 }, { 2119: -100000 }), '2025P2'))['7673:2119'],
  suggested(withBook(sie(FULL, { 2121: -40000 }, { 3001: -1 }, { 2121: -100000 })))['7673:2121']], [2400, 6000, undefined]);
check('a year without its first day: how long it is cannot be said, and nothing is', Object.keys(suggested({ ...withBook(sie(FULL, { 2120: -100000 }, { 3001: -1 }, { 2120: -100000 })), ar: { fran: '', till: '2026-12-31' } })), ['resultat']);
{
  /* The financial year a fund was set aside in: when it began decides the rate, when it ended the last year to return it. */
  const fund = (konto, namn, fran = '2026-01-01', till = '2026-12-31') => { const f = F.fondar({ konto, namn }, { fran, till }); return f && [f.borjade, f.slutade, f.namnet]; };
  check('which year a fund is of: the name first, then the last digit of the account',
    [fund('2126', 'Periodiseringsfond'), fund('2121', 'Fond'), fund('2110', 'Fond 2019'), fund('2110', 'Fond'), fund('2128', 'Fond'), fund('21261', 'Fond')],
    [[2026, 2026, false], [2021, 2021, false], [2019, 2019, true], null, null, [2026, 2026, false]]);
  check('in a broken financial year it began the year before', [fund('2121', 'Fond', '2025-07-01', '2026-06-30'), fund('2110', 'Fond 2020', '2025-07-01', '2026-06-30')], [[2020, 2021, false], [2019, 2020, true]]);
  check('a name with both years says it all', ['Fond 2020/21', 'Fond 2020/2021', 'Fond 2020-2021', 'Fond 2020–21', 'Fond 2020/25'].map(n => fund('2110', n, '2025-07-01', '2026-06-30')),
    [[2020, 2021, true], [2020, 2021, true], [2020, 2021, true], [2020, 2021, true], [2019, 2020, true]]);
}
{
  const said = (from, to, period) => calc(withBook(sie([from, to], { 2120: -100000 }, { 3001: -1 }, { 2120: -100000 }), period)).r.forslag.find(g => g.kod === '7654').text;
  check('what is said of it: the rate, and the year when it is not of twelve months', [said(...FULL), said('20250701', '20261231'), said('20260815', '20261231')],
    ['Statslåneräntan 2,55 % på fonderna vid årets ingång. Intäkten bokförs inte.', 'Statslåneräntan 2,55 % på fonderna vid årets ingång, för ett räkenskapsår på 18 månader. Intäkten bokförs inte.',
      'Statslåneräntan 2,55 % på fonderna vid årets ingång, för ett räkenskapsår på 4,5 månader. Intäkten bokförs inte.']);
}
every('every suggestion has something to tick', ['INK2', 'INK3', 'INK4', 'NE'].map(d => calc(withBook(X.sie(d, '2026P4')))), y => (y.r.forslag.every(g => g.poster.length) ? '' : y.u.deklaration));
check('a year that begins in the middle of a month', [F.manader({ fran: '2026-08-16', till: '2026-12-31' }), F.manader({ fran: '2026-01-01', till: '2026-06-15' })], [4.5, 5.5]);
check('months in a year of the books', [F.manader({ fran: '2026-01-01', till: '2026-12-31' }), F.manader({ fran: '2025-07-01', till: '2026-12-31' }), F.manader({ fran: '2026-09-01', till: '2026-12-31' })], [12, 18, 4]);
const costs = suggested(withBook(sie(FULL, { 1930: 1 }, { 6992: 100, 6072: 200, 6991: 300, 8010: -400, 8070: 500, 6250: 600, 3001: -1 })));
delete costs.resultat;
check('what the names say: not deductible, fines, dividends, write-downs, and not what is called deductible', costs, { '7653:6991': 300, '7653:6992': 100, '7652:8070': 500, '7753:8010': 400 });
check('interest on the tax account is not taxed, that of the bank is', (s => ['7754:8314', '7754:8310'].map(k => s[k]))(suggested(withBook(sie(FULL, { 1930: 1 }, { 3001: -1, 8314: -500, 8310: -300 })))), [500, undefined]);
{
  /* Shares written down and a dividend: on rows of their own where the form has them, otherwise among the other amounts. */
  const shares = (ftyp, orgnr) => { const got = suggested(withBook(sie(FULL, { 1930: 1 }, { 3001: -1, 8070: 500, 8010: -400 }).replace('#FTYP AB', `#FTYP ${ftyp}`).replace('559999-9991', orgnr)
    .replace('Nedskrivning av andelar', 'Nedskrivning av andelar, ej avdragsgill').replace('Utdelning från dotterbolag', 'Skattefri utdelning'))); delete got.resultat; return got; };
  check('shares written down and a dividend, on each form', [shares('AB', '559999-9991'), shares('HB', '969999-9992'), shares('E', '640823-3234')],
    [{ '7652:8070': 500, '7753:8010': 400 }, { '7652:8070': 500, '7754:8010': 400 }, { '7601:8070': 500, '7700:8010': 400 }]);
}
x = calc(withBook(sie(FULL, { 1930: 1000, 2081: -600 }, { 3001: -400 })));
check('a year that is not closed: the result is offered as part of the capital', [x.r.avstamning[0].lage, x.r.avstamning[0].orsak, x.r.forslag[0].kod, x.r.forslag[0].poster[0].belopp, x.v('INK2R', 7450)], ['fel', 'resultat', '7302', 400, '400']);
x = calc(accept(withBook(sie(FULL, { 1930: 1000, 2081: -600 }, { 3001: -400 })), 'resultat'));
check('accepted, the balance sheet goes together', [x.v('INK2R', 7302), x.r.avstamning[0].lage], ['400', 'ok']);
x = calc({ ...accept(ink2, '7653:6072'), block: ink2.block.map(b => (b.namn === 'INK2S' ? { ...b, egna: { 7653: '1' } } : b)) });
check('a value of your own goes before a suggestion', [x.v('INK2S', 7653), x.r.forslag.find(g => g.kod === '7653').eget], ['1', true]);
const age = (orgnr, extra = {}, period = '2026P4') => { const g = calc(byHand('NE', { NE: { 7400: '100000', ...extra } }, period, { orgnr, namn: 'A' })).r.forslag.find(y => y.kod === '7714'); return g && g.poster.map(p => [p.id.slice(5), p.belopp, p.troligt]); };
/* The check digit is wrong in the numbers that end in 1230, so that they are nobody's; the year of birth is read all the same. */
check('own contributions: by the year of birth', [age('640823-3234'), age('19500101-1230'), age('19300101-1230'), age('')],
  [[['25', 25000, true], ['10', 10000, false]], [['25', 25000, false], ['10', 10000, true]], undefined, [['25', 25000, false], ['10', 10000, false]]]);
const likely = (year) => { const g = age(`${year}0101-1230`); return g ? g.filter(p => p[2]).map(p => p[0]).join() : 'none'; };
check('the years that divide them', [1937, 1938, 1958, 1959].map(likely), ['none', '10', '10', '25']);
{
  const offered = (period) => calc(byHand('NE', { NE: { 7400: '100000' } }, period)).r.forslag.find(y => y.kod === '7714').poster.map(p => p.text);
  check('for a year whose limit is not known both are offered, and no year of birth is named', [offered('2026P4'), offered('2027P1'), offered('2024P4'), age('640823-3234', {}, '2027P1').map(p => p[2]), age('19300101-1230', {}, '2027P1')],
    [['25 %: född 1959 eller senare', '10 %: född 1938–1958, eller med hel sjuk- eller aktivitetsersättning eller hel ålderspension'], ...Array(2).fill(['25 %: fulla egenavgifter', '10 %: bara ålderspensionsavgift']), [false, false], undefined]);
}
/* These go by the year and are written by hand: a new edition of the forms needs its own. */
every('the borrowing rate is there for each period of the editions', D.PERIODER, ([p]) => (F.STATSLANERANTA[p.slice(0, 4)] ? '' : p));
every('and the year of birth for full contributions for each calendar year', D.PERIODER.filter(([p]) => p.endsWith('P4')), ([p]) => (F.FULLA_AVGIFTER[p.slice(0, 4)] ? '' : p));
check('two businesses of one person: the deduction is offered on the first', calc(byHand('NE', [['NE', { 7400: '100000' }], ['NE', { 7400: '50000' }]])).r.forslag.filter(g => g.kod === '7714').map(g => g.block), ['b1']);
check('and 20 % in a passive business', age('640823-3234', { 7021: 'X' }), [['20', 20000, false]]);

/* Last year's forms, opened beside this year's. */
const lastYear = (forms) => ({ fil: 'BLANKETTER.SRU', block: forms.map(([namn, varden, orgnr = '165599999991', period = '2025P4']) => ({ namn, period, orgnr, vem: 'x', varden: new Map(Object.entries(varden)) })) });
const before = (w, ...forms) => calc({ ...w, forraFil: lastYear(forms) });
x = before(ink2, ['INK2', { 7114: '5000' }], ['INK2R', { 7410: '900', 7450: '7' }]);
check("last year's loss is offered in 4.14a", x.r.forslag.filter(g => g.kod === '7763').map(g => g.poster[0].belopp), [5000]);
check("last year's amounts come from the file and not from the books", [x.cell('INK2R', 7410).forra, x.cell('INK2R', 7450).forra, calc(ink2).cell('INK2R', 7410).forra], [900, 7, 1620000]);
{
  /* What the forms themselves say is carried from one year to the next. */
  const NEXT = [['INK2', 'INK2S', '7763', 'INK2', { 7114: '5' }, 5], ['INK3', 'INK3S', '8787', 'INK3S', { 8795: '6' }, 6], ['INK3', 'INK3K', '8705', 'INK3K', { 8710: '7' }, 7], ['NE', 'NE', '7705', 'NE', { 7730: '8' }, 8],
    ['NE', 'NE', '7610', 'NE', { 7714: '9' }, 9], ['INK2', 'N3B', '7905', 'N3B', { 7805: '10' }, 10], ['INK2', 'N3B', '7806', 'N3B', { 7809: '11' }, 11], ['INK2', 'N3B', '7806', 'N3B', { 7909: '12' }, -12]];
  every("what is carried on from last year's forms, each to its row and with its amount", NEXT, ([declaration, form, code, from, values, want]) => {
    const w = byHand(declaration, { [form]: {} });
    const got = before(w, [from, values, S.identitet(w.ident.orgnr)]).r.forslag.filter(g => g.poster.some(p => /:forra$/.test(p.id))).map(g => [g.namn, g.kod, ...g.poster.map(p => p.belopp)]);
    return JSON.stringify(got) === JSON.stringify([[form, code, want]]) ? '' : `${form} ${code}: ${JSON.stringify(got)}`;
  });
}
check("another company's file is not", [before(ink2, ['INK2', { 7114: '5000' }, '165599999983']).r.forslag.some(g => g.kod === '7763'), before(ink2, ['INK2R', { 7410: '900' }, '165599999983']).cell('INK2R', 7410).forra], [false, 1620000]);
check('nor is a file for the same year', before(ink2, ['INK2', { 7114: '5000' }, '165599999991', '2026P4']).r.forslag.some(g => g.kod === '7763'), false);

/* ── The limits in the law ──────────────────────────────────────────────── */

/* INK2: 268 803 + the 60 000 set aside = 328 803, a quarter of it 82 200 */
x = calc(ink2);
check('the most a company may set aside', x.r.hogst(x.r.block.find(b => b.namn === 'INK2R'), '7525'), { belopp: 82200, av: '25 % av överskottet före avdraget' });
check('no such limit on another row', x.r.hogst(x.r.block.find(b => b.namn === 'INK2R'), '7513'), null);
x = calc({ ...ink2, block: ink2.block.map(b => (b.namn === 'INK2R' ? { ...b, egna: { 7525: '100 000', 7450: '171 606' } } : b)) });
check('more than that is remarked on, with the limit', remarks(x, 'varning').filter(t => /3\.22/.test(t)), ['INK2R 3.22 Avsättning till periodiseringsfond: 100\u00a0000 är för mycket. Högst 25 % av överskottet före avdraget: 82\u00a0200.']);
const limited = (egna) => remarks(calc(byHand('NE', { NE: { 7400: '100000', 8046: '', 8047: 'X', ...egna } })), 'varning').filter(t => /för mycket/.test(t)).map(t => t.replace(/\u00a0/g, ' ').replace(/^NE (R\d+).*?: (.*)$/, '$1 $2'));
check('NE: R30, R34, R36 and R43 at their limits', limited({ 7708: '10000', 7709: '27000', 7710: '1', 7714: '15749' }), []);
check('NE: over them', [limited({ 7708: '100002' }), limited({ 7709: '30002' }), limited({ 7710: '100002' }), limited({ 7714: '25002' }), limited({ 7612: '100001' })], [
  ['R30 100 002 är för mycket. Högst överskottet före räntefördelningen, R29: 100 000.'], ['R34 30 002 är för mycket. Högst 30 % av R33: 30 000.'],
  ['R36 100 002 är för mycket. Högst överskottet före ökningen, R35: 100 000.'], ['R43 25 002 är för mycket. Högst 25 % av R42: 25 000.'], ['R45 100 001 är för mycket. Det allmänna avdraget är högst 100 000.']]);

/* ── The remarks ────────────────────────────────────────────────────────── */

const whole = { ...ink2, block: ink2.block.map(b => (b.namn === 'INK2S' ? { ...b, egna: { 8041: 'X', 8045: 'X' } } : b)) };
check('a declaration with nothing wrong has nothing remarked on', remarks(calc(whole)), []);
check('and its files can be made', C.hinder(calc(whole).u, calc(whole).r), []);
check('before it is time, it says from when', [remarks(calc(whole, '2026-12-22')), remarks(calc(whole, '2026-12-01'))], [
  ['Skatteverket tar emot filer för 2026P4 från 2027-01-07. Testinlämningen är öppen.'], ['Skatteverket tar emot filer för 2026P4 från 2027-01-07. Testinlämningen öppnar 2026-12-15.']]);

/* Each fault put into it, with what is said, how serious it is and where it leads. */
const own = (form, egna) => ({ block: whole.block.map(b => (b.namn === form ? { ...b, egna: { ...b.egna, ...egna } } : b)) });
const FAULTS = [
  ['no number', { ident: { orgnr: '', namn: 'A' } }, 'fel', /^Skriv numret för den som deklarationen avser/, 'orgnr'],
  ['a number that is none', { ident: { orgnr: '123', namn: 'A' } }, 'fel', /numret ska ha tio eller tolv siffror/, 'orgnr'],
  ['a wrong check digit', { ident: { orgnr: '559999-9992', namn: 'A' } }, 'varning', /^Numret för den som deklarationen avser: kontrollsiffran/, 'orgnr'],
  ["a person's number for a company", { ident: { orgnr: '640823-3234', namn: 'A' } }, 'varning', /^Numret är ett personnummer/, 'orgnr'],
  ["a partnership's number", { ident: { orgnr: '969999-9992', namn: 'A' } }, 'varning', /börjar på 9, som för ett handelsbolag/, 'orgnr'],
  ['no name', { ident: { orgnr: '559999-9991', namn: '' } }, 'fel', /^Skriv namnet på den som deklarationen avser/, 'sru-namn'],
  ['a name the file cannot hold', { ident: { orgnr: '559999-9991', namn: 'Łódź AB' } }, 'varning', /^Namnet har tecken som inte går att skriva i filen: Ł ź/, 'sru-namn'],
  ['no postcode', { leverantor: { ...whole.leverantor, postnr: '' } }, 'fel', /skickar filerna saknas: postnummer/, 'lev-postnr'],
  ['a postcode that is none', { leverantor: { ...whole.leverantor, postnr: '1234' } }, 'fel', /^Postnumret ska ha fem siffror/, 'lev-postnr'],
  ['a telephone number that is too long', { leverantor: { ...whole.leverantor, telefon: '0123456789012345' } }, 'varning', /^Telefonnumret/, 'lev-telefon'],
  ['an e-mail address that is none', { leverantor: { ...whole.leverantor, email: 'a@b' } }, 'varning', /^E-postadressen/, 'lev-email'],
  ['another sender with a wrong number', { leverantor: { ...whole.leverantor, samma: false, orgnr: '12', namn: 'B' } }, 'fel', /^Numret för den som skickar filerna/, 'lev-orgnr'],
  ['no last day of the year', { ar: { fran: '2026-01-01', till: '' } }, 'varning', /^Räkenskapsårets datum saknas på INK2, INK2R och INK2S/, 'ar'],
  ['a year of another period', { ar: { fran: '2025-07-01', till: '2026-06-30' } }, 'fel', /slutar 2026-06-30 men beskattningsperioden är 2026P4/, 'ar'],
  ['a year that ends before it starts', { ar: { fran: '2027-01-01', till: '2026-12-31' } }, 'fel', /^Räkenskapsåret börjar efter att det slutar/, 'ar'],
  ['a year that ends within a month', { ar: { fran: '2026-01-01', till: '2026-12-30' } }, 'varning', /slutar den sista i en månad/, 'ar'],
  ['a year of nineteen months', { ar: { fran: '2025-06-01', till: '2026-12-31' } }, 'varning', /är 19 månader\. Det får vara högst 18/, 'ar'],
  ['a period the page has no codes for', { period: '2028P4', ar: { fran: '2028-01-01', till: '2028-12-31' } }, 'varning', /^Sidan har inte fältkoderna för 2028P4/, 'period'],
  ['the same form twice', { block: [...whole.block, { id: 'b9', namn: 'INK2S', ident: null, egna: { 7653: '1' } }] }, 'fel', /^INK2S är med två gånger/],
  ['a form missing', { block: whole.block.slice(1) }, 'varning', /^INK2 saknas eller är tom\. INK2, INK2R och INK2S lämnas tillsammans/, 'blanketter'],
  ['two of them missing', { block: whole.block.slice(0, 2) }, 'varning', /^INK2 och INK2S saknas eller är tomma/, 'blanketter'],
  ['a form that is not of the period', { block: [...whole.block, { id: 'b9', namn: 'XYZ', ident: null, egna: { 1: '1' } }] }, 'fel', /^XYZ finns inte för 2026P4/],
  ['an empty form', { block: [...whole.block, { id: 'b9', namn: 'N9', ident: null, egna: {} }] }, 'info', /^N9 är tom och kommer inte med/],
  ['a form of a person in the company\'s file', { block: [...whole.block, { id: 'b9', namn: 'K10', ident: null, egna: { 4511: '1' } }] }, 'varning', /^K10 lämnas av en person, men numret är ett organisationsnummer/],
  ['a form for someone without a number', { block: [...whole.block, { id: 'b9', namn: 'K10', ident: { orgnr: '', namn: '' }, egna: { 4511: '1' } }] }, 'fel', /^Numret för den som K10 avser: numret saknas/, 'blad-orgnr'],
  ['a code that is not on the form', own('INK2S', { 9999: '1' }), 'fel', /har en uppgift med fältkoden 9999/],
  ['a word for an amount', own('INK2S', { 7653: 'abc' }), 'fel', /4\.3c .*: ”abc” är inget belopp/],
  ['a minus where the sign is printed', own('INK2S', { 7654: '-5' }), 'fel', /4\.6a .*får inte vara negativt/],
  ['both a profit and a loss', own('INK2R', { 7550: '5' }), 'fel', /kan inte båda vara ifyllda/],
  ['Ja and Nej', own('INK2S', { 8040: 'X' }), 'fel', /både Ja och Nej är ikryssade/],
  ['neither Ja nor Nej', { block: ink2.block }, 'varning', /^INK2S: en fråga är obesvarad/],
  ['another tax than that of the rows', own('INK2S', { 7670: '1' }), 'varning', /4\.15 .*: du har skrivit 1, men raderna ovan ger 268\u00a0803/],
  ['a loss on shares taken from other income', own('INK2S', { 7757: '900' }), 'varning', /^Summan av 4\.7c–4\.7f får inte vara negativ/],
  ['an asset below nought', own('INK2R', { 7281: '-5' }), 'info', /är negativt, −5\. En tillgång är annars positiv/],
  ['a balance sheet that does not go together', own('INK2R', { 7281: '1' }), 'varning', /^Balansräkningen går inte ihop/, 'avstamning'],
  ['another company\'s books', { ident: { orgnr: '559999-9983', namn: 'A' } }, 'varning', /^Bokföringen är för 559999-9991, men deklarationen avser 559999-9983/, 'orgnr'],
  ['the books of another year', { ar: { fran: '2026-02-01', till: '2026-11-30' } }, 'varning', /^Bokföringen är för året som slutar 2026-12-31/, 'ar'],
  ['a sign in the address that the file cannot hold', { leverantor: { ...whole.leverantor, adress: 'ul. Długa 1', kontakt: 'Şen' } }, 'varning', /^Uppgifterna om den som skickar har tecken som inte går att skriva i filen: ł Ş\.$/, 'lev-adress'],
  ['a sign in the name of another sender', { leverantor: { ...whole.leverantor, samma: false, orgnr: '556677-8899', namn: 'Łódź AB' } }, 'varning', /^Uppgifterna om den som skickar har tecken/, 'lev-namn'],
  ['the sign # in the name', { ident: { orgnr: '559999-9991', namn: 'Nr #1 AB' } }, 'fel', /^Namnet får inte innehålla tecknet #\.$/, 'sru-namn'],
  ['the sign # in the sender’s telephone number', { leverantor: { ...whole.leverantor, telefon: '018-1 #2' } }, 'fel', /^Uppgifterna om den som skickar får inte innehålla tecknet #\.$/, 'lev-telefon'],
  ['the sign # in the sender’s name', { leverantor: { ...whole.leverantor, samma: false, orgnr: '556677-8899', namn: '#1' } }, 'fel', /^Uppgifterna om den som skickar får inte innehålla tecknet #/, 'lev-namn'],
  ['the sign # in a letter', { block: [...whole.block, { id: 'b9', namn: 'FRI', ident: null, egna: { 99: 'Faktura #12' } }] }, 'fel', /^FRI .*får inte innehålla tecknet #\.$/],
  ['a name on a form of someone else’s that the file cannot hold', { block: [...whole.block, { id: 'b9', namn: 'K10', ident: { orgnr: '640823-3234', namn: 'Zoë Łuk' }, egna: { 4511: '1' } }] }, 'varning', /^Namnet på den som K10 avser har tecken som inte går att skriva i filen: Ł\.$/, 'blad-namn'],
  ['the sign # in it', { block: [...whole.block, { id: 'b9', namn: 'K10', ident: { orgnr: '640823-3234', namn: '#' }, egna: { 4511: '1' } }] }, 'fel', /^Namnet på den som K10 avser får inte innehålla tecknet #\.$/, 'blad-namn'],
  ['more gifts than count', own('INK2', { 1581: '800 001' }), 'varning', /^INK2 1\.16 .*: 800\u00a0001 är för mycket\. Underlaget är högst 800\u00a0000 för ett kalenderår\.$/],
  ['a gift too small to count', own('INK2', { 1581: '1999' }), 'varning', /^INK2 1\.16 .*: en gåva under 2 000 kronor ger ingen skattereduktion\.$/],
  ['NE twice', { ...byHand('NE', [['NE', { 7400: '1' }], ['NE', { 7400: '1' }]]) }, 'fel', /^NE är med två gånger för samma nummer\. Ta bort den ena, eller kryssa för på den ena att verksamheten bedrivs utanför EES\.$/],
];
for (const [label, change, level, said, place] of FAULTS) {
  const n = calc({ ...whole, ...change }).notes.find(y => said.test(y.text));
  check(`remarked on: ${label}`, n && [n.niva, ...(place ? [n.mal] : [])], [level, ...(place ? [place] : [])]);
}
every('no remark is given twice', FAULTS, ([label, change]) => { const t = remarks(calc({ ...whole, ...change })); return new Set(t).size === t.length ? '' : `${label}: ${t.find((y, i) => t.indexOf(y) !== i)}`; });
{
  /* 13xx up to 1309 are headings in BAS and have no row. */
  const without = (n) => remarks(calc(withBook(sie(FULL, Object.fromEntries(Array.from({ length: n }, (_, i) => [1300 + i, 10]).concat([[2081, -10 * n]])), { 3001: -1, 8999: 1 }))), 'varning').find(t => /ingen rad/.test(t));
  check('accounts without a row: the first six are named', [1, 2, 6, 7].map(without), [
    'Konto 1300 har ingen rad på blanketten. Välj rad, eller räkna bort det.', 'Kontona 1300 och 1301 har ingen rad på blanketten. Välj rad, eller räkna bort dem.',
    'Kontona 1300, 1301, 1302, 1303, 1304 och 1305 har ingen rad på blanketten. Välj rad, eller räkna bort dem.',
    'Kontona 1300, 1301, 1302, 1303, 1304 och 1305 med flera har ingen rad på blanketten. Välj rad, eller räkna bort dem.']);
  const FORM = { 5: 'ett aktiebolag', 7: 'en ekonomisk förening', 8: 'en ideell förening eller stiftelse', 9: 'ett handelsbolag' };
  const OF = { INK2: '57', INK3: '8', INK4: '9' };
  const numbers = { 5: '559999-9991', 7: '769999-9996', 8: '802999-9995', 9: '969999-9992', 2: '222000-0002' };
  every('a number of another kind of company than the declaration is for', Object.keys(OF).flatMap(d => Object.keys(numbers).map(n => [d, n])), ([d, n]) => {
    const got = remarks(calc(byHand(d, {}, '2026P4', { orgnr: numbers[n], namn: 'A' }))).filter(t => /börjar på/.test(t));
    const want = !FORM[n] || OF[d].includes(n) ? [] : [`Organisationsnumret börjar på ${n}, som för ${FORM[n]}. Vald deklaration är ${S.deklaration(d).namn}.`];
    return JSON.stringify(got) === JSON.stringify(want) ? '' : `${d} ${n}: ${got}`;
  });
}
check('a row is named by its point and its text, a long text by its beginning', ['7654', '8026'].map(code => remarks(calc({ ...whole, ...own('INK2S', { [code]: '-5' }) }), 'fel')[0]),
  ['INK2S 4.6a Beräknad schablonintäkt på periodiseringsfonder vid …: får inte vara negativt: tecknet står förtryckt på blanketten.', 'INK2S 4.20 Lån från aktieägare (fysisk person) vid räkenskapsårets …: får inte vara negativt.']);

/* How much may differ before it is remarked on: whole kronor in many rows. */
{
  const difference = (id, ...changes) => { const y = calc(changes.reduce((n, [form, egna]) => ({ ...n, block: n.block.map(b => (b.namn === form ? { ...b, egna: { ...b.egna, ...egna } } : b)) }),
    accept(whole, '7653:6072', '7653:6982', '7754:8314', '7654:schablon', '7132:7412'))).r.avstamning.find(a => a.id === id); return [y.skillnad, y.lage, !!y.text]; };
  check('five kronor apart is rounding, six is not', [
    ['balans', ['INK2R', { 7281: '541013' }]], ['balans', ['INK2R', { 7281: '541002' }]], ['resultat', ['INK2R', { 7450: '211613' }]], ['resultat', ['INK2R', { 7450: '211602' }]],
    ['skatt', ['INK2R', { 7528: '57200' }], ['INK2S', { 7651: '57195' }]], ['skatt', ['INK2R', { 7528: '57189' }], ['INK2S', { 7651: '57195' }]],
    ['loneskatt', ['INK2', { 7132: '36021' }]], ['loneskatt', ['INK2', { 7132: '35975' }]]].map(a => difference(...a)),
  [[5, 'ok', false], [-6, 'fel', true], [5, 'ok', false], [-6, 'fel', true], [5, 'ok', false], [-6, 'obs', true], [-5, 'ok', false], [6, 'obs', true]]);
  check('a result that is not booked is what the balance sheet lacks, also with an 8999 that has nothing on it', [[{}, {}], [{}, { 8999: 0 }], [{ 2099: -40 }, { 8999: 40 }]].map(([ub, res]) =>
    calc(withBook(sie(FULL, { 1930: 100, 2081: -60, ...ub }, { 3001: -40, ...res }))).r.avstamning.filter(a => a.id !== 'skatt').map(a => [a.id, a.skillnad, a.orsak || ''])),
  [[['balans', 40, 'resultat']], [['balans', 40, 'resultat']], [['balans', 0, ''], ['resultat', 0, '']]]);
  /* The tax in the books against that of the rows, when there is something to compare. */
  const tax = (rows) => { const a = calc(byHand('INK2', { INK2: {}, INK2R: rows, INK2S: {} })).r.avstamning.find(y => y.id === 'skatt'); return a ? [...a.rader.map(l => l[1]), a.lage, a.text.slice(0, 27)] : null; };
  check('a surplus with no tax booked, a tax with no surplus, and neither', [tax({ 7410: '1000' }), tax({ 7410: '100', 7513: '500', 7528: '100' }), tax({ 7410: '100', 7513: '500' })],
    [[206, 0, 'obs', 'Ingen skatt är bokförd på å'], [0, 100, 'obs', 'Den bokförda skatten bygger'], null]);
  const unbooked = withBook(sie(FULL, { 1930: 1 }, { 3001: -5000, 7412: 1000 }));
  check('when no tax is booked it says where it goes', ['skatt', 'loneskatt'].map(id => calc(accept(unbooked, '7132:7412')).r.avstamning.find(y => y.id === id).text),
    ['Ingen skatt är bokförd på årets resultat. Den bokförs på konto 8910, med 2512 som motkonto.', 'Ingen särskild löneskatt är bokförd på årets pensionskostnader. Den bokförs på konto 7533, med 2514 som motkonto.']);
  const written = (n) => calc({ ...ink2, block: ink2.block.map(b => (b.namn === 'INK2R' ? { ...b, egna: Object.fromEntries(['7215', '7243', '7251', '7261', '7281', '7301', '7302'].slice(0, n).map(k => [k, '1'])) } : b)) }).r.avstamning[0].text;
  check('the rows you have written yourself are named, up to six', [6, 7].map(written), ['Du har själv skrivit 2.4, 2.15, 2.19, 2.21, 2.26, 2.27.', 'Du har själv skrivit 2.4, 2.15, 2.19, 2.21, 2.26, 2.27 med flera.']);
  check('accounts left out by you are named when the result does not agree', calc({ ...whole, kontoval: { 6110: '-', 6212: '-' } }).r.avstamning.find(a => a.id === 'resultat').text, 'Du har räknat bort kontona 6110, 6212.');
}
check('the gravest first', calc({ ...ink2, ident: { orgnr: '', namn: '' }, leverantor: { samma: true } }, '2026-12-22').notes.map(n => n.niva).join(' '), 'fel fel fel varning varning info');
{
  const k10 = (egna) => calc(byHand('NE', [['NE', { 7400: '5' }], ['K10', egna]])).notes.filter(n => n.block === 'b2').map(n => n.text);
  check('a row that must be filled in: when there is something on the form, and nothing else that stands for it', [{ 4511: '1' }, { 4511: '1', 4530: '559999-9991' }, { 4511: '1', 7050: 'X' }, {}].map(k10),
    [['K10 Företagets organisationsnummer måste fyllas i.'], [], [], ['K10 är tom och kommer inte med i filen.']]);
}
check('an account without a row, and one left out by you', [
  remarks(calc(withBook(sie(FULL, { 1930: 100, 1595: 5, 2081: -105 }, { 3001: -1, 8999: 1 }))), 'varning').filter(t => /Konto 1595/.test(t)).length,
  calc({ ...whole, kontoval: { 6110: '-' } }).r.avstamning.find(a => a.id === 'resultat').text], [1, 'Du har räknat bort konto 6110.']);
const partners = (a, b) => remarks(calc(byHand('INK4', [['INK4R', { 7410: '1000', 7311: '-300' }], ['INK4S', { 8041: 'X', 8045: 'X' }], ['INK4DU', { 8101: a[0], 8104: a[1] }], ...(b ? [['INK4DU', { 8101: b[0], 8104: b[1] }]] : [])])), 'varning').filter(t => /elägar/.test(t));
check('the partners share the result and what was taken out', [partners(['600', '100'], ['400', '200']).length, partners(['600', '100'], ['300', '200'])[0].slice(0, 59), partners(['600', '100'], ['400', '100'])[0].slice(0, 45), partners(['1000', '300']).length],
  [0, 'Delägarnas överskott och underskott är tillsammans 900, men', 'Delägarnas tillskott minus uttag är tillsamma', 1]);
{
  /* A fund is to be returned in the sixth year at the latest. It is said only of one whose name has the year in it: a number can have been used again. */
  const old = (year, name, form = ['AB', '559999-9991'], ub = { 2120: -60000 }) => remarks(calc(withBook(sie([`${year}0101`, `${year}1231`], ub, { 3001: -1 }, { 2120: -60000 })
    .replaceAll(NAMES[2120], name).replace('#FTYP AB', `#FTYP ${form[0]}`).replace('559999-9991', form[1]))), 'varning').filter(y => /sjätte/.test(y));
  const says = 'Konto 2120 Periodiseringsfond 2020 har 60\u00a0000 kvar. Fonden ska återföras senast räkenskapsåret som slutar 2026, det sjätte efter avsättningen.';
  check('a fund six years old with something left in it is remarked on', old(2026, 'Periodiseringsfond 2020'), [says]);
  check('for an association too', old(2026, 'Periodiseringsfond 2020', ['I', '802999-9995']), [says]);
  check('but not one of five years, one without a year in its name, or one that is returned',
    [old(2025, 'Periodiseringsfond 2020'), old(2026, 'Periodiseringsfond'), old(2026, 'Periodiseringsfond 2020', undefined, { 1930: 1 })], [[], [], []]);
  const n = calc(withBook(sie(FULL, { 2120: -60000 }, { 3001: -1 }, { 2120: -60000 }))).notes.find(y => /sjätte/.test(y.text));
  check('and the remark leads to its row', [n.block, n.kod], ['b2', '7321']);
}
check('a simplified year has no funds, and has a limit', remarks(calc(byHand('NE', { NE: { 7400: '3000001', 7320: '5', 8047: 'X' } })), 'varning').map(t => t.slice(0, 40)),
  ['Ett förenklat årsbokslut har inga obeska', 'Omsättningen är 3\u00a0000\u00a0001. Ett förenklat']);

/* What stops the files from being made, in words. */
const stops = (w) => C.hinder(calc(w).u, calc(w).r);
check('an empty page', stops(A.nytt('INK2', '2026P4')), ['numret och namnet för den som deklarationen avser', 'postnummer och postort för den som skickar', 'en ifylld blankett']);
check('another sender', stops({ ...whole, leverantor: { samma: false, orgnr: '', namn: 'B', postnr: '1', postort: '' } }), ['numret och postort för den som skickar']);
check("another person's number", stops({ ...whole, block: [...whole.block, { id: 'b9', namn: 'K10', ident: { orgnr: '1', namn: '' }, egna: { 4511: '1' } }] }), ['numret för den som K10 avser']);

/* ── The files from it ──────────────────────────────────────────────────── */

const WHEN = { datum: '20270201', tid: '120000' };
const text = (w) => { const y = calc(w); return S.blanketterSru(R.filblock(y.r), { ...y.u.ident, ...WHEN }); };
check('an empty form is not in the file, nor one with only its dates', [R.filblock(calc({ ...whole, block: [...whole.block, { id: 'b9', namn: 'N9', ident: null, egna: {} }] }).r).map(b => b.namn), R.filblock(calc(byHand('NE', { NE: {} })).r).length], [['INK2', 'INK2R', 'INK2S'], 0]);
check('the file of the example', text(whole).split('\r\n').filter(l => /BLANKETT|7104|7670|8041/.test(l)), ['#BLANKETT INK2-2026P4', '#UPPGIFT 7104 268803', '#BLANKETTSLUT', '#BLANKETT INK2R-2026P4', '#BLANKETTSLUT', '#BLANKETT INK2S-2026P4', '#UPPGIFT 7670 268803', '#UPPGIFT 8041 X', '#BLANKETTSLUT']);
for (const d of ['INK2', 'INK3', 'INK4', 'NE']) {
  const first = text(withBook(X.sie(d, '2026P4')));
  const opened = A.oppnaBlanketter(S.lasBlanketterSru(first).block).arbete;
  check(`${d}: written, opened and written again, the same file`, text(opened), first);
}

done();

/* node winnetkakort/tests/test-own.js - piles of one's own: what a line
   becomes, what is refused and why, and the link that carries a pile. */
'use strict';

const S = require('../js/winnetkakort-sets.js');
const O = require('../js/winnetkakort-own.js');
const D = require('../js/winnetkakort-draw.js');

let failed = 0, count = 0;
function check(label, got, want) {
  count++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failed++;
}

/* The page groups thousands with a space that does not break; here it is a plain one. */
const asked = f => { const q = S.question(f, f.kind === 'op' ? f.form0 : 'text'); return `${S.plainText(q.tokens)} ${S.fmtPlain(q.answer)}`.replace(/[\u00a0\u2009\u202f]/g, ' '); };
const cards = text => O.readCards(text).facts.map(asked);
const why = text => O.readCards(text).errors.map(e => e.why);

/* ── A line ───────────────────────────────────────────────────────────── */

check('a sum, however its signs are written', ['7·8', '7 x 8', '7*8', '7 × 8 =', '7 · 8 = 56', '7X8=?'].map(l => cards(l)[0]), Array(6).fill('7 · 8 = ? 56'));
check('a division', ['56/8', '56:8', '56 ÷ 8 = 7'].map(l => cards(l)[0]), Array(3).fill('56 / 8 = ? 7'));
check('plus and minus, with every kind of minus', ['45+38', '83-45', '83 − 45', '83 – 45=38'].map(l => cards(l)[0]), ['45 + 38 = ? 83', ...Array(3).fill('83 − 45 = ? 38')]);
check('below zero, and a number in brackets', ['3-5', '-3 + 5', '5 - (-2)', '−4 · 6', '-12/(-4)'].map(l => cards(l)[0]), ['3 − 5 = ? −2', '−3 + 5 = ? 2', '5 − (−2) = ? 7', '−4 · 6 = ? −24', '−12 / (−4) = ? 3']);
check('decimals and thousands', ['2,5 · 4', '0.1+0.2', '12 000 + 500', '1/8'].map(l => cards(l)[0]), ['2,5 · 4 = ? 10', '0,1 + 0,2 = ? 0,3', '12 000 + 500 = ? 12 500', '1 / 8 = ? 0,125']);
check('the number left out is what is asked', ['7 · ? = 56', '? + 8 = 15', '20 - ? = 13', '? / 7 = 6', '42 / ? = 6', '? - 5 = 8'].map(l => cards(l)[0]),
  ['7 · ? = 56 8', '? + 8 = 15 7', '20 − ? = 13 7', '? / 7 = 6 42', '42 / ? = 6 7', '? − 5 = 8 13']);
check('spans give every pair', [cards('6-9 · 6-9').length, cards('2–3 x 4'), cards('10–20 / 5'), cards('10-12 - 9-11')],
  [16, ['2 · 4 = ? 8', '3 · 4 = ? 12'], ['10 / 5 = ? 2', '15 / 5 = ? 3', '20 / 5 = ? 4'], ['10 − 9 = ? 1', '10 − 10 = ? 0', '11 − 9 = ? 2', '11 − 10 = ? 1', '11 − 11 = ? 0', '12 − 9 = ? 3', '12 − 10 = ? 2', '12 − 11 = ? 1']]);
check('two numbers with a minus between them are a sum, not a span', cards('6-9'), ['6 − 9 = ? −3']);
check('parts, percentages, doubles, halves, squares and roots', ['3/4 av 20', '1/4 av 10', '25 % av 80', '150% av 20', 'dubbelt av 37', 'Dubbla 6', 'hälften av 37', '12²', '13^2', '√81', 'roten ur 144'].map(l => cards(l)[0]),
  ['¾ av 20 = ? 15', '¼ av 10 = ? 2,5', '25 % av 80 = ? 20', '150 % av 20 = ? 30', 'Dubbelt av 37 = ? 74', 'Dubbelt av 6 = ? 12', 'Hälften av 37 = ? 18,5', '12² = ? 144', '13² = ? 169', '√81 = ? 9', '√144 = ? 12']);
check('anything whose answer is a number, with a unit or without', ['Hur många ben har en spindel? = 8', 'Sveriges högsta berg = 2 097 m', '1 fot = 12 tum', 'Fryspunkten=-0,5 °C'].map(l => cards(l)[0]),
  ['Hur många ben har en spindel? ? 8', 'Sveriges högsta berg = ? m 2097', '1 fot = ? tum 12', 'Fryspunkten = ? °C −0,5']);
check("a sheet's own numbering is passed by", ['1. 4·6', 'a) 45+38', '(b) 7·7', '12) 3·3'].map(l => cards(l)[0]), ['4 · 6 = ? 24', '45 + 38 = ? 83', '7 · 7 = ? 49', '3 · 3 = ? 9']);
check('but not the first number of a sum', ['1.5+2', '3 + 4'].map(l => cards(l)[0]), ['1,5 + 2 = ? 3,5', '3 + 4 = ? 7']);

/* ── What is refused ──────────────────────────────────────────────────── */

check('an answer that is wrong is never taught', [why('7·8=54'), why('25 % av 80 = 25'), why('√81 = 8'), why('6-9 = 3')], [['blir 56, inte 54'], ['blir 20, inte 25'], ['blir 9, inte 8'], ['blir −3, inte 3']]);
check('what does not come out even', [why('10/3'), why('1/3 av 10'), why('√2'), why('7 · ? = 50')], Array(4).fill(['går inte jämnt ut']));
check('division by nought', [why('5/0'), why('? / 0 = 5'), why('1/0 av 5')], Array(3).fill(['går inte: det går inte att dela med noll']));
check('nought times what is nought cannot be asked', why('? · 0 = 0'), ['går inte att räkna ut']);
check('two question marks, and one without an answer', [why('? + ? = 8'), why('7 + ?')], [['har fler än ett frågetecken'], ['behöver ett svar efter =']]);
check('spans that are backwards, too many or empty', [why('9-6 · 2'), why('1-99 · 1-99'), why('7-9 / 5')], [['har ett spann som går baklänges'], ['ger för många kort'], ['ger inga kort']]);
check('a text without an answer, and what is no text', [why('hej'), why('7 · 8 · 2'), why('= 5')], [['behöver ett = och ett svar'], ['går inte att förstå'], ['går inte att förstå']]);
check('an answer too large', why('99999 · 99999'), ['har ett för stort svar']);
check('a line too long, and a question too long', [why(`${'x'.repeat(95)} = 5`), why(`${'x'.repeat(65)} = 5`)], [['är för lång (högst 90 tecken)'], ['har en för lång fråga (högst 60 tecken)']]);

/* ── A pile ───────────────────────────────────────────────────────────── */

{
  const r = O.readCards('7·8\r\n\r\n  7 x 8  \n7 · ? = 56\nhej\n12·12=144\r8/2\u00a0');
  check('empty lines and the same card twice are passed by, and each line has its number', [r.facts.map(asked), r.errors], [['7 · 8 = ? 56', '7 · ? = 56 8', '12 · 12 = ? 144', '8 / 2 = ? 4'], [{ line: 5, text: 'hej', why: 'behöver ett = och ett svar' }]]);
  const full = O.readCards('1-20 · 1-12');
  check('a pile has its most', [full.facts.length, full.errors.map(e => e.why)], [O.LIMITS.cards, [`ryms inte: en hög har högst ${O.LIMITS.cards} kort`]]);
}
const first = line => O.readCards(line).facts[0];
{
  const own = ['7·8', '56/8', '-3 + 5', '25 % av 80', '3/4 av 20', '√81'];
  check("a card that is the page's own too has its key, its hint and its picture", own.map(l => { const f = first(l), k = S.factByKey[f.key], form = f.form0 || 'text'; return !!k && !!S.hint(k, form).text && JSON.stringify(S.hint(f, form)) === JSON.stringify(S.hint(k, form)); }), own.map(() => true));
}
check('below zero anywhere, and the answer may need a minus', ['5-8', '-3 + 5', '4 · (-2)', '8-5'].map(l => !!first(l).neg), [true, true, true, false]);
check('a card is asked for what can be told from the rest of it', ['7·0', '0·7', '0/7', '0+7', '7-7', '-3 + 5'].map(l => first(l).forms.length), [1, 1, 1, 3, 3, 1]);
check('the same question with another unit is another card', O.readCards('En liter = 1000 ml\nEn liter = 1000 cm³\nen liter = 1 000 ML').facts.length, 2);
check('more than a whole has no hint about its parts', [S.hint(first('5/4 av 20'), 'text').text, /¼ av 20/.test(S.hint(first('3/4 av 20'), 'text').text)], ['', true]);
check('nought: a way to think that does not say it, and no picture of nothing', ['7·0', '0·7', '0/7', '0·0', '30·0'].map(l => { const h = S.hint(first(l), 'c'); return [/ingenting|inget/i.test(h.text), !!h.text, h.pic]; }), Array(5).fill([false, true, null]));
{
  const p = O.pileOf({ id: 'e3', name: 'Läxa v. 51', text: '7·8\n12·13' });
  check('a pile is as the others are', [p.id, p.title, p.own, p.color, p.facts.map(f => f.set)], ['e3', 'Läxa v. 51', true, 'accent', ['e3', 'e3']]);
}

/* No card's hint tells what the card asks, and no card is answered wrongly:
   every sum of two numbers up to 20 and a spread of larger ones, in every form. */
{
  const told = [], wrong = [], crooked = [];
  const numbers = [...Array(21).keys(), 24, 25, 36, 48, 50, 75, 90, 99, 100, 125, 250, 480, 1000];
  for (const sign of ['+', '-', '·', '/']) for (const a of numbers) for (const b of numbers) {
    const line = `${a} ${sign} ${b}`;
    if (sign === '/' && (b === 0 || a % b)) continue;
    const { facts, errors } = O.readCards(line);
    if (errors.length) { wrong.push(line); continue; }
    for (const form of facts[0].forms) {
      const q = S.question(facts[0], form), h = S.hint(facts[0], form);
      const [x, op, y] = [facts[0].a, facts[0].op, facts[0].b];
      const value = { '+': x + y, '-': x - y, '*': x * y, '/': x / y }[op];
      if (!S.sameNumber(value, facts[0].c)) wrong.push(line);
      if (!S.factByKey[facts[0].key] && h.text && S.make.tells(h.text, q)) told.push(`${line} ${form}: ${h.text}`);
      const size = D.picHtml(h.pic).match(/<svg[^>]* width="([^"]*)" height="([^"]*)"/);
      if (size && !(size[1] > 0 && size[2] > 0)) crooked.push(`${line} ${form}: ${size[1]} × ${size[2]}`);
    }
  }
  check('every sum up to 20 and beyond comes out right', wrong, []);
  check('and none of its hints tells the answer', told.slice(0, 5), []);
  check('and every picture has a size', crooked.slice(0, 5), []);
}

/* ── The link ─────────────────────────────────────────────────────────── */

const pile = { id: 'e1', name: 'Läxa 7:an · å ä ö 🦊', text: '7·8\nHur många ben har en spindel? = 8\n25 % av 80' };
const code = O.encode(pile);
check('a link holds only what an address takes as it is', /^[A-Za-z0-9_-]+$/.test(code), true);
check('and gives the pile back', O.decode(code), { name: pile.name, text: pile.text, n: 3 });
check('cut short, changed or something else: no pile', [code.slice(0, -5), code.slice(0, 10), '', 'inte en länk!', btoa('{"n":"x"}'), btoa('[1]'), btoa('null'), btoa('{"n":"x","k":"hej"}'), O.encode({ name: 'x', text: 'x = 1\n'.repeat(2000) })].map(O.decode), Array(9).fill(null));
check('nor what is not written as text is', O.decode(Buffer.concat([Buffer.from('{"n":"L'), Buffer.from([0xe4]), Buffer.from('xa","k":"7*8"}')]).toString('base64url')), null);
check('a name is tidied, and never missing', [O.tidyName('  Min   läxa '), O.tidyName(''), O.tidyName(null), O.tidyName('x'.repeat(60)).length, O.tidyName(`${'x'.repeat(39)} y`).length], ['Min läxa', 'Min hög', 'Min hög', 40, 39]);

console.log(`\n${count - failed} of ${count} checks passed`);
process.exitCode = failed ? 1 : 0;

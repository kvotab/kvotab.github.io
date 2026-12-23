/* node winnetkakort/tests/test-paper.js - what is printed: cards to cut out,
   a page of problems with its key, and the diploma. */
'use strict';

const S = require('../js/winnetkakort-sets.js');
const D = require('../js/winnetkakort-draw.js');
const W = require('../js/winnetkakort-paper.js');
const O = require('../js/winnetkakort-own.js');

let failed = 0, count = 0;
function check(label, got, want) {
  count++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failed++;
}
const setOf = id => S.setById[id];
const text = html => html.replace(/<[^>]*>/g, ' ').replace(/&#(\d+);/g, (m, n) => String.fromCharCode(n)).replace(/\s+/g, ' ').trim();
const each = (html, re) => [...html.matchAll(re)].map(m => m[1]);
/* A turn of the list: enough to tell a shuffled list from the one given, and the same every time. */
const turned = list => { list.push(list.shift()); return list; };

/* ── Cards ────────────────────────────────────────────────────────────── */
{
  const facts = S.setById.t7.facts.concat(S.setById.tio.facts);
  const html = W.cards({ facts, setOf, signs: 'punkt' });
  const sheets = html.split('<section').slice(1);
  check('19 cards or more take a second sheet, each with its back', sheets.length, 2 * Math.ceil(facts.length / W.PER_SHEET));
  check('every sheet is full, with empty cards after the last', sheets.map(s => (s.match(/<div class="wk-pc[ "]/g) || []).length), sheets.map(() => W.PER_SHEET));
  const cardsOn = sheet => sheet.split('<div class="wk-pc').slice(1).map(text);
  const front = cardsOn(sheets[0]), back = cardsOn(sheets[1]);
  const answers = front.map((f, i) => { const row = Math.floor(i / 3); return back[row * 3 + (2 - (i % 3))]; });
  check("a pile's name is text on its cards, whatever is in it", [W.cards({ facts: facts.slice(0, 1), setOf: () => ({ title: 'Läxa <b>', color: 'accent' }), signs: 'punkt' })].map(h => [h.includes('<b>'), text(h).includes('Läxa <b>')]), [[false, true]]);
  check('turned over, each answer is behind its own question', facts.slice(0, 18).filter((f, i) => !answers[i].includes(` ${S.fmtPlain(S.question(f, f.form0).answer)} `)), []);
}

/* ── A page of problems ───────────────────────────────────────────────── */
{
  const { facts } = S.setById.t7;
  const list = W.fill(facts, 48, turned);
  check('a small pile fills the page, going round', [list.length, new Set(list).size], [48, facts.length]);
  check('never the same card twice running', list.filter((f, i) => i && f === list[i - 1]).length, 0);
  let turn = 0;
  const back = W.fill(facts, 48, l => (turn++ % 2 ? l.reverse() : l));
  check('not even where one round ends as the next begins', back.filter((f, i) => i && f === back[i - 1]).length, 0);
  const each7 = facts.map(f => list.filter(x => x === f).length);
  check('and every card as often as the others, give or take one', Math.max(...each7) - Math.min(...each7) <= 1, true);
  check('a large pile gives the first there is room for', [new Set(W.fill(S.setById.tall.facts, 48, turned)).size, W.fill(S.setById.tall.facts, 48, turned).every(f => S.setById.tall.facts.slice(0, 48).includes(f))], [48, true]);
  check('nothing gives nothing, and one card gives itself', [W.fill([], 48, turned), W.fill(facts.slice(0, 1), 3, turned).length], [[], 3]);

  const html = W.problems({ facts: list, title: "7:ans tabell", name: 'Anna <b>', signs: 'kryss' });
  const [page, key] = html.split('<section').slice(1);
  check('a page to write on and its key, in as many rows', [each(page, /--rows: (\d+)/g), each(page, /<li>(.*?)<\/li>/g).length, each(key, /<li>(.*?)<\/li>/g).length], [['16'], 48, 48]);
  check('every problem has a line for its answer, and the key none', [(page.match(/wk-ws-line/g) || []).length, (key.match(/wk-ws-line/g) || []).length], [48, 0]);
  check('no answer on the page to write on', /wk-ans/.test(page), false);
  check('the key has the same problems in the same places, with their answers', each(key, /<li>(.*?)<\/li>/g).map(text), list.map(f => D.answered(S.question(f, 'c')).map(t => (typeof t === 'string' ? t : 'num' in t ? S.fmtPlain(t.num) : S.SIGNS.kryss[t.op])).join(' ')));
  check('a name is text, whatever is in it', [page.includes('Anna <b>'), text(page).includes('Namn: Anna <b>')], [false, true]);
}
{
  const own = O.readCards('Hur många ben har en spindel? = 8\n7·8').facts;
  check('questions in words get the width of half a page', [W.isWide(own), W.roomFor(own), W.isWide(S.setById.t7.facts), W.roomFor(S.setById.t7.facts)], [true, 28, false, 48]);
  check("none of the page's own sums need it", S.GROUPS.filter(g => g.id !== 'mer').flatMap(g => g.sets).filter(s => W.isWide(s.facts)).map(s => s.id), []);
}

/* ── What is drawn, on paper and on the page ──────────────────────────── */
{
  const count = (html, what) => html.split(what).length - 1;
  const drawn = (key, form = 'c') => D.picHtml(S.hint(S.factByKey[key], form).pic);
  const eq = f => D.eqHtml(D.answered(S.question(f, f.kind === 'op' ? f.form0 : 'text')), () => '', 'punkt');
  check('the back of a card has one answer, marked as it', [eq(S.factByKey['mul:7:8']), eq(O.readCards('7 · ? = 56').facts[0])].map(h => [count(h, 'wk-ans'), /wk-ans">(56|8)</.test(h)]), [[1, true], [1, true]]);
  check('words somebody has written are text', D.eqHtml(['<b>Hur</b>'], () => '', 'punkt'), '<span class="wk-word">&#60;b&#62;Hur&#60;/b&#62;</span>');
  check('× and ÷ in the hints of whoever has them', [D.withSigns('6 · 7 = 42 och 42 / 6 = 7', 'kryss'), D.withSigns('6 · 7 = 42 och 42 / 6 = 7', 'punkt')], ['6 × 7 = 42 och 42 ÷ 6 = 7', '6 · 7 = 42 och 42 / 6 = 7']);
  check('a question in words has one question mark', D.asked(S.question(O.readCards('Hur många ben har en spindel? = 8').facts[0], 'text'), 'punkt'), 'Hur många ben har en spindel?');
  const plus = drawn('add:8:7'), minus = drawn('sub:13:5');
  check('8 + 7 in two frames of ten: eight of one colour, seven of the other', [count(plus, '<rect'), count(plus, 'class="wk-pic-a"'), count(plus, 'class="wk-pic-b"')], [20, 8, 7]);
  check('13 − 5: thirteen, and the last five crossed out', [count(minus, '<circle'), count(minus, 'wk-pic-gone'), count(minus, 'wk-pic-x'), minus.lastIndexOf('class="wk-pic-a"') < minus.indexOf('wk-pic-gone')], [13, 5, 5, true]);
  const rows = drawn('mul:3:4'), size = /width="(\d+)" height="(\d+)"/.exec(rows);
  const at = name => [...rows.matchAll(new RegExp(`${name}="([\\d.]+)"`, 'g'))].map(m => Number(m[1]));
  check('3 · 4: three rows with four in each, all of them within the picture', [new Set(at('cy')).size, new Set(at('cx')).size, count(rows, '<circle'), Math.max(...at('cx')) < size[1], Math.max(...at('cy')) < size[2]], [3, 4, 12, true, true]);
  check('and what it shows in words', ['mul:3:4', 'mul:1:7', 'mul:7:1'].map(key => /aria-label="([^"]*)"/.exec(drawn(key))[1]), ['3 rader med 4 prickar', '1 rad med 7 prickar', '7 rader med 1 prick']);
}

/* ── A diploma ────────────────────────────────────────────────────────── */
{
  const html = W.diploma({ name: 'Anna & <i>', set: S.setById.t7, cards: 10, date: 'tisdag 22 december 2026', best: '0:21', motif: '🚀' });
  check('a diploma says who, what, when and how fast', ['Anna & <i>', S.setById.t7.title, 'Alla 10 korten', 'Rekord: 0:21', '22 december 2026', '🚀'].filter(x => !text(html).includes(x)), []);
  check('and no more than there is', [/Rekord/.test(W.diploma({ name: 'A', set: S.setById.t7, cards: 10, date: 'x' })), html.includes('<i>')], [false, false]);
}

console.log(`\n${count - failed} of ${count} checks passed`);
process.exitCode = failed ? 1 : 0;

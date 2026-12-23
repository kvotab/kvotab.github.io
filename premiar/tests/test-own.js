#!/usr/bin/env node
/* The players' own list of Premiär (premiar/js/premiar-own.js), without a
   browser.

     node premiar/tests/test-own.js

   The addresses a video on YouTube is given in; a line with its parts in
   any order, with every mark between them and with none; the year among
   figures that are not one; what is said of a line that cannot be read;
   and that the cards are such as the rules (premiar-game.js) play with.
   Exit status 0 when every check passes. */
'use strict';

const path = require('path');
const OWN = require(path.join(__dirname, '..', 'js', 'premiar-own.js'));
const G = require(path.join(__dirname, '..', 'js', 'premiar-game.js'));

let checks = 0;
const failures = [];

function check(label, got, want = true) {
  checks++;
  if (JSON.stringify(got) === JSON.stringify(want)) return;
  failures.push(label);
  console.log(`FAIL  ${label}: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`);
}

const V = 'aB3_-xYz012';
const W = 'zZ9876543_-';
const LINK = 'https://www.youtube.com/watch?v=' + V;
// A line read as one of a song or a film, in short.
const one = (line, what) => {
  const r = OWN.read(line, what || 'music');
  return r.cards.length ? r.cards.map((c) => [c.y, c.t, c.by, c.v])[0] : r.bad.map((b) => b.why)[0];
};

/* ── The addresses ───────────────────────────────────────────────────── */

for (const link of [
  LINK, 'http://youtube.com/watch?v=' + V, 'youtube.com/watch?v=' + V, 'www.youtube.com/watch?v=' + V,
  `https://www.youtube.com/watch?v=${V}&t=42s`, `https://www.youtube.com/watch?app=desktop&v=${V}`, `https://www.youtube.com/watch?list=PL123&index=4&v=${V}&t=1`,
  'https://m.youtube.com/watch?v=' + V, 'https://music.youtube.com/watch?v=' + V, `https://youtu.be/${V}`, `youtu.be/${V}?si=abc_DEF-123`, `https://youtu.be/${V}?t=30`,
  'https://www.youtube.com/embed/' + V, 'https://www.youtube-nocookie.com/embed/' + V + '?rel=0', 'https://www.youtube.com/shorts/' + V, 'https://www.youtube.com/live/' + V,
  'https://www.youtube.com/v/' + V, 'HTTPS://YOUTU.BE/' + V, `https://www.youtube.com/watch/?v=${V}`,
]) {
  check(`address: ${link}`, [OWN.video(link), one(`1974; Waterloo; ABBA; ${link}`)], [V, [1974, 'Waterloo', 'ABBA', V]]);
}
check('address: what is not one', ['', null, 'youtube', V, 'https://vimeo.com/123456789', 'https://www.youtube.com/', 'https://www.youtube.com/@abba', 'https://youtu.be/short',
  `https://youtu.be/${V}x`, `https://www.youtube.com/playlist?list=${V}`, `https://notyoutube.example/watch?v=${V}`].map(OWN.video), new Array(11).fill(''));

/* ── The parts of a line ─────────────────────────────────────────────── */

const waterloo = [1974, 'Waterloo', 'ABBA', V];
for (const [how, line] of [
  ['semicolons', `1974; Waterloo; ABBA; ${LINK}`],
  ['semicolons with no blanks', `1974;Waterloo;ABBA;${LINK}`],
  ['tabs, from a spreadsheet', `1974\tWaterloo\tABBA\t${LINK}`],
  ['upright bars', `1974 | Waterloo | ABBA | ${LINK}`],
  ['the address first', `${LINK}; 1974; Waterloo; ABBA`],
  ['the year last', `Waterloo; ABBA; ${LINK}; 1974`],
  ['the year in brackets', `Waterloo; ABBA; (1974); ${LINK}`],
  ['the year after the title', `Waterloo (1974); ABBA; ${LINK}`],
  ['quotation marks round a part', `1974;"Waterloo";"ABBA";${LINK}`],
  ['empty parts', `1974;;Waterloo;;ABBA;${LINK};;`],
  ['blanks round it all', `   1974 ;  Waterloo ;  ABBA ; ${LINK}   `],
  ['as people write it', `ABBA - Waterloo (1974) ${LINK}`],
  ['with a long dash', `ABBA – Waterloo (1974) ${LINK}`],
  ['with the year in square brackets', `ABBA - Waterloo [1974] ${LINK}`],
  ['with the year last, no brackets', `ABBA - Waterloo 1974 ${LINK}`],
  ['with the year first', `1974 ABBA - Waterloo ${LINK}`],
  ['with the year first, and a full stop', `1974. ABBA - Waterloo ${LINK}`],
  ['with the address first', `${LINK} ABBA - Waterloo (1974)`],
  ['with a dash before the address', `ABBA - Waterloo (1974) - ${LINK}`],
]) check(`line: ${how}`, one(line), waterloo);

check('line: a song with no performer', one(`1974; Waterloo; ${LINK}`), [1974, 'Waterloo', '', V]);
check('line: a film', one(`1968; Bilbo; ${LINK}`, 'films'), [1968, 'Bilbo', '', V]);
check('line: a film with a dash in its name keeps it', one(`Mission - Impossible (1996) ${LINK}`, 'films'), [1996, 'Mission - Impossible', '', V]);
check('line: a film has no performer', one(`1968; Bilbo; Someone; ${LINK}`, 'films'), [1968, 'Bilbo', '', V]);
check('line: a name with a hyphen is one name', one(`Jay-Z - 99 Problems (2003) ${LINK}`), [2003, '99 Problems', 'Jay-Z', V]);
check('line: a title that is a year, after the year', one(`2019; 1917; ${LINK}`, 'films'), [2019, '1917', '', V]);
check('line: a title with a year in it', one(`2017; Blade Runner 2049; ${LINK}`, 'films'), [2017, 'Blade Runner 2049', '', V]);
check('line: ... before the year', one(`Blade Runner 2049; 2017; ${LINK}`, 'films'), [2017, 'Blade Runner 2049', '', V]);
check('line: ... in brackets, after the year', one(`1997; Titanic (1953); ${LINK}`, 'films'), [1997, 'Titanic (1953)', '', V]);
check('line: a title of four figures that are no year the game takes', one(`2112; Rush; 1976; ${LINK}`), [1976, '2112', 'Rush', V]);
check('line: figures that are no year are the title\'s', one(`1973; 5000 fingrar; ${LINK}`, 'films'), [1973, '5000 fingrar', '', V]);
check('line: letters of any kind', one(`2009; Män som hatar kvinnor; ${LINK}`, 'films'), [2009, 'Män som hatar kvinnor', '', V]);
check('line: and of any alphabet', one(`1954; 七人の侍; ${LINK}`, 'films'), [1954, '七人の侍', '', V]);
check('line: no year, only figures in the address', one(`Waterloo; ABBA; https://youtu.be/${V}?t=1974`), 'year');
check('line: a year out of reach is none', [one(`1066; Hastings; ${LINK}`), one(`2101; Waterloo; ${LINK}`), one(`1879; Waterloo; ${LINK}`)], ['year', 'year', 'year']);
check('line: the first and the last year there are', [one(`1880; A; ${LINK}`)[0], one(`2100; A; ${LINK}`)[0]], [1880, 2100]);
check('line: no address', one('1974; Waterloo; ABBA'), 'link');
check('line: no title', [one(`1974; ${LINK}`), one(`1974; --; ${LINK}`)], ['title', 'title']);
check('line: a long title is cut', one(`1974; ${'a'.repeat(300)}; ${LINK}`)[1].length, OWN.LONG);

/* ── A whole list ────────────────────────────────────────────────────── */

{
  const text = ['# our songs', '', `1974; Waterloo; ABBA; ${LINK}`, '   ', 'Year;Title;Performer;Address', `1999; Something; Else; https://youtu.be/${V}`, `1981; Hej; Du; https://youtu.be/${W}`, `Hej utan år; https://youtu.be/11111111111`].join('\r\n');
  const r = OWN.read(text, 'music');
  check('list: the lines that can be read', r.cards.map((c) => c.t), ['Waterloo', 'Hej']);
  check('list: and those that cannot, by their number and why', r.bad.map((b) => [b.n, b.why]), [[5, 'link'], [6, 'twice'], [8, 'year']]);
  check('list: with what they say', r.bad[0].text, 'Year;Title;Performer;Address');
  check('list: lines apart by any line end', ['\n', '\r', '\r\n'].map((e) => OWN.read(`1974; A; ${LINK}${e}1975; B; https://youtu.be/${W}`, 'films').cards.length), [2, 2, 2]);
  check('list: nothing is an empty list', [OWN.read('', 'music'), OWN.read(null, 'films'), OWN.read('\n\n#\n', 'music')], new Array(3).fill({ cards: [], bad: [] }));
  const id = (i) => String(i).padStart(11, '0');
  const many = OWN.read(new Array(OWN.MAX + 3).fill(0).map((x, i) => `1990; T${i}; https://youtu.be/${id(i)}`).join('\n'), 'films');
  check('list: as many as it takes', [many.cards.length, many.bad.map((b) => b.why)], [OWN.MAX, ['many', 'many', 'many']]);

  const card = r.cards[0];
  check('card: what the game plays with', card, { id: 'y' + V, y: 1974, t: 'Waterloo', sv: '', by: 'ABBA', v: V, d: 0, own: true });
  const m = G.createMatch({ seed: 1, settings: { own: 'only' } });
  G.join(m, { id: 'a', name: 'A' });
  check('card: a game of them starts', G.start(m, many.cards).ok);
  check('card: the years taken are those a guess may be', [G.guess(m, 'a', 1880), G.guess(m, 'a', 2100), G.guess(m, 'a', 1879), G.guess(m, 'a', 2101)], [true, true, false, false]);
}

console.log(`${checks - failures.length} of ${checks} checks passed`);
if (failures.length) process.exitCode = 1;

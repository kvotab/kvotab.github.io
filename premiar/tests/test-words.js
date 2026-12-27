#!/usr/bin/env node
/* The texts of Premiär (premiar/js/premiar-words.js), without a browser.

     node premiar/tests/test-words.js

   Every text is there in English and in Swedish, with the same things to
   fill in. One for music videos takes the place of a text there is, and
   does not speak of films. Every text that premiar.html and premiar.js ask
   for exists, and is given what it has to be filled in with; and there is
   none that nothing asks for.

   The script is read as text here: its calls of t(), and the names handed
   to the functions that call it. A name put together in a new way (see MADE
   below) is a failed check that says so. Exit status 0 when every check
   passes. */
'use strict';

const fs = require('fs');
const path = require('path');
const { WORDS, SONG_WORDS } = require(path.join(__dirname, '..', 'js', 'premiar-words.js'));

const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'premiar.js'), 'utf8');
const page = fs.readFileSync(path.join(__dirname, '..', '..', 'premiar.html'), 'utf8');

let checks = 0;
const failures = [];

function check(label, got, want = true) {
  checks++;
  if (JSON.stringify(got) === JSON.stringify(want)) return;
  failures.push(label);
  console.log(`FAIL  ${label}: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`);
}

const LANGS = ['en', 'sv'];
const names = Object.keys(WORDS.en);
const plain = names.filter((k) => typeof WORDS.en[k] === 'string');
// What there is to fill in: {name}, {n}.
const holes = (s) => [...new Set(String(s).match(/\{\w+\}/g) || [])].map((x) => x.slice(1, -1)).sort();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Every piece of text in a value: the Help is lists within lists.
const pieces = (v) => (typeof v === 'string' ? [v] : Object.values(v).flatMap(pieces));

/* ── The texts themselves ────────────────────────────────────────────── */

check('there are texts', plain.length > 300);
check('every text is in both languages', [names.filter((k) => !(k in WORDS.sv)), Object.keys(WORDS.sv).filter((k) => !(k in WORDS.en))], [[], []]);
check('with the same to fill in', plain.filter((k) => !same(holes(WORDS.en[k]), holes(WORDS.sv[k]))), []);
// a name, numbers and marks, and a word that is spelled the same
check('and none is the same in both, but for those that should be', plain.filter((k) => WORDS.en[k] === WORDS.sv[k]), ['title', 'mins', 'slotMid', 'film1', 'secs', 'fromTo']);

check('the texts for songs are the same ones in both languages', [Object.keys(SONG_WORDS.en).filter((k) => !(k in SONG_WORDS.sv)), Object.keys(SONG_WORDS.sv).filter((k) => !(k in SONG_WORDS.en))], [[], []]);
check('each takes the place of a text there is', Object.keys(SONG_WORDS.en).filter((k) => !(k in WORDS.en)), []);
check('with the same to fill in as that', LANGS.flatMap((l) => Object.keys(SONG_WORDS[l]).filter((k) => !same(holes(SONG_WORDS[l][k]), holes(WORDS[l][k])))), []);
check('and says something else', LANGS.flatMap((l) => Object.keys(SONG_WORDS[l]).filter((k) => SONG_WORDS[l][k] === WORDS[l][k])), []);
const ofFilms = (s) => /film|trailer/i.test(String(s).replace(/\{\w+\}/g, ''));
check('no text for songs speaks of films', LANGS.flatMap((l) => Object.keys(SONG_WORDS[l]).filter((k) => ofFilms(SONG_WORDS[l][k]))), []);
// the choice between the two, and a setting that only a game of films has
check('and every text that speaks of films has one for songs, but for those that a game of songs does not show', LANGS.map((l) => plain.filter((k) => ofFilms(WORDS[l][k]) && !(k in SONG_WORDS[l]))),
  [['whatFilms', 'curtainFormat', 'setHorror'], ['whatFilms', 'curtainFormat', 'setHorror']]);

for (const [what, wrong] of [
  ['empty', (s) => !s.trim()],
  ['with a blank at an end, or two in a row', (s) => s !== s.trim() || /\s\s/.test(s)],
  ['with typewriter quotation marks or three full stops', (s) => /["']|\.\.\./.test(s)],
  ['with a brace left open, or a name of no letters in it', (s) => /[{}]/.test(s.replace(/\{\w+\}/g, ''))],
]) {
  check(`no text is ${what}`, [WORDS, SONG_WORDS].flatMap((W) => LANGS.flatMap((l) => Object.keys(W[l]).filter((k) => pieces(W[l][k]).some(wrong)).map((k) => `${l}: ${k}`))), []);
}

// The Help: headings with paragraphs under them, and lists, one of them that of the keys.
const kindOf = (p) => (typeof p === 'string' ? 'text' : Array.isArray(p) ? 'one of ' + p.length : p.keys ? 'keys ' + p.keys.length
  : p.list ? 'list of ' + p.list.map(([, what]) => kindOf(what)) : 'link to ' + p.link[1]);
const shape = (help) => help.map(([head, paras]) => [typeof head, paras.map(kindOf)]);
check('the Help has the same sections in both languages, each with as many paragraphs', same(shape(WORDS.en.helpBody), shape(WORDS.sv.helpBody)));
check('and nothing to fill in but the page’s address', LANGS.map((l) => holes(pieces(WORDS[l].helpBody).join(' '))), [['addr'], ['addr']]);
// what it puts in quotation marks is what stands on the page: a button's name, and not what it was called once
const quoted = LANGS.map((l) => pieces(WORDS[l].helpBody).flatMap((s) => [...s.matchAll(/[“”]([^”]+)”/g)].map((m) => m[1])));
check('it names the page’s buttons', quoted.every((q) => q.length > 8));
check('as they are named there', LANGS.map((l, i) => quoted[i].filter((q) => !plain.some((k) => WORDS[l][k] === q))), [[], []]);
check('the same ones in both languages', quoted.map((q, i) => q.map((x) => plain.find((k) => WORDS[LANGS[i]][k] === x))).reduce(same));

/* ── What the page and its script ask for ────────────────────────────── */

const asked = new Set();
const unknown = [];
const ask = (name, where) => {
  if (!name) return;
  asked.add(name);
  if (!(name in WORDS.en)) unknown.push(`${name} (${where})`);
};
const lineOf = (at) => 'line ' + script.slice(0, at).split('\n').length;

// What stands between a parenthesis and its end, cut at the commas that are not inside anything.
function split(src, from) {
  const out = [''];
  let depth = 0, quote = '';
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      out[out.length - 1] += c;
      if (c === '\\') out[out.length - 1] += src[++i];
      else if (c === quote) quote = '';
      continue;
    }
    if ('\'"`'.includes(c)) quote = c;
    if ('([{'.includes(c)) depth++;
    if (')]}'.includes(c) && --depth < 0) break;
    if (c === ',' && !depth) { out.push(''); continue; }
    out[out.length - 1] += c;
  }
  return out.map((s) => s.trim().replace(/\s+/g, ' '));
}

// The names in a table of the script's: const X = { why: 'name', … }.
const table = (name) => [...(script.match(new RegExp(`const ${name} = \\{([^}]*)\\}`)) || ['', ''])[1].matchAll(/: '(\w+)'/g)].map((m) => m[1]);
const faces = (script.match(/const REACTIONS = \[([^\]]*)\]/) || ['', ''])[1].split(',').length;
const react = Array.from({ length: faces }, (x, k) => 'react' + k);
const everyone = [...(script.match(/function everyoneText[^]*?\n {2}\}/) || [''])[0].matchAll(/'(\w+)'/g)].map((m) => m[1]);
check('the tables that names are taken from are found', [table('PLAY_KEYS').length, table('TAKE_WHY').length > 4, table('OWN_WHY').length, table('DOOR_WHY').length > 3, table('PASS_WHY').length > 1, table('OUT').length, table('OUT_ON').length, faces, everyone.length > 4], [3, true, 5, true, true, 4, 4, 5, true]);

// Names that are put together, or taken from somewhere: the argument as it is written, and what can come of it.
const MADE = {
  "PLAY_KEYS[m.settings.way]": table('PLAY_KEYS'), "PLAY_KEYS[w]": table('PLAY_KEYS'), "PLAY_KEYS[s.way] + 'Hint'": table('PLAY_KEYS').map((k) => k + 'Hint'),
  "(team ? 'sumShare' : 'sumTicket') + (s.tickets === 1 ? '1' : team ? 'N' : 's')": ['sumShare1', 'sumShareN', 'sumTicket1', 'sumTickets'],
  "TAKE_WHY[r.why] || 'camOld'": [...table('TAKE_WHY'), 'camOld'], "DOOR_WHY[msg.why] || 'doorOld'": [...table('DOOR_WHY'), 'doorOld'], "OWN_WHY[b.why]": table('OWN_WHY'),
  "d.ok ? 'passDone' : PASS_WHY[d.why] || 'passOld'": [...table('PASS_WHY'), 'passDone', 'passOld'],
  "'react' + k": react, "'react' + r.k": react,
  "...everyoneText(res, c.picks)": everyone,
  "PLAY_KEYS[v.way]": table('PLAY_KEYS'), "PLAY_KEYS[v.way] + 'Hint'": table('PLAY_KEYS').map((k) => k + 'Hint'),
  "key + 'Text'": table('OUT').map((k) => k + 'Text'), "OUT_ON[why] || 'tryAgain'": [...table('OUT_ON'), 'tryAgain'],
  // handed on: what is handed is looked for below
  key: [], few: [], "e.getAttribute('data-t')": [], "e.getAttribute('data-t-label')": [], "e.getAttribute('data-t-ph')": [],
};

// The names an argument can come to: one, one of several by conditions, or one of the above.
function namesOf(arg) {
  if (arg in MADE) return MADE[arg];
  const found = [];
  const rest = arg.replace(/[!=]== '[^']*'/g, '').replace(/'(\w*)'/g, (all, k) => { found.push(k); return '•'; });
  return /^(?:[^?:•+]+\? • : )*•$/.test(rest) ? found : null;
}

// What a second argument gives: the names in { a, b: … }; null when it is something else.
function given(arg) {
  if (!arg) return [];
  if (!/^\{.*\}$/.test(arg) || arg.includes('...')) return null;
  return split(arg, 1).filter(Boolean).map((s) => s.match(/^\w+/)[0]).sort();
}

const strange = [], unfilled = [];
let calls = 0;
for (const m of script.matchAll(/(?<![\w.$])t\(/g)) {
  if (script.slice(0, m.index).endsWith('function ')) continue;
  const [first, second] = split(script, m.index + 2);
  if (!first) continue;                    // "t()" in a comment
  calls++;
  const where = lineOf(m.index);
  const can = namesOf(first);
  if (!can) { strange.push(`${first} (${where})`); continue; }
  can.forEach((k) => ask(k, where));
  const has = given(second);
  // (what is handed on with its name in one list is given to t() with it)
  if (first.startsWith('...') || !has) continue;
  for (const k of can) if (plain.includes(k) && !holes(WORDS.en[k]).every((h) => has.includes(h))) unfilled.push(`${k} (${where}): ${holes(WORDS.en[k])} from ${has}`);
  if (can.length && !has.every((h) => can.some((k) => k in WORDS.en && holes(WORDS.en[k]).includes(h)))) unfilled.push(`${can} (${where}): given ${has}`);
}
check('the script’s calls are found', calls > 200);
check('every name in them is one that this test can follow', strange, []);
check('each is given what it has to be filled in with, and nothing else', unfilled, []);

// Names handed to a function that asks for them.
let handed = 0;
for (const [fn, at] of [['orGoTo', 1], ['ticketButton', 1], ['tell', 0], ['someNames', 1]]) {
  for (const m of script.matchAll(new RegExp(`(?<![\\w.$])${fn}\\(`, 'g'))) {
    if (script.slice(0, m.index).endsWith('function ')) continue;
    const arg = split(script, m.index + m[0].length)[at] || '';
    if (!arg.includes("'")) continue;
    handed++;
    const can = namesOf(arg);
    if (can) can.forEach((k) => ask(k, `${fn}, ${lineOf(m.index)}`));
    else strange.push(`${arg} (${fn}, ${lineOf(m.index)})`);
  }
}
// ... kept in a variable called key, or written on an element for later
for (const m of script.matchAll(/\bkey = ([^;]*'[^;]*);|'data-t(?:-label|-ph)?'[,:] ([^,)}]*'[^,)}]*)/g)) {
  handed++;
  const arg = (m[1] || m[2]).trim().replace(/^why \|\| /, '');
  const can = namesOf(arg);
  if (can) can.forEach((k) => ask(k, lineOf(m.index)));
  else strange.push(`${arg} (${lineOf(m.index)})`);
}
check('the names handed on are found', handed > 20);
check('and can be followed', strange, []);

let marked = 0;
const inPage = [];
for (const [, k] of page.matchAll(/\bdata-t(?:-label|-ph)?="([^"]*)"/g)) {
  marked++;
  ask(k, 'premiar.html');
  if (holes(WORDS.en[k] || '').length) inPage.push(k);
}
check('the page’s own texts are found', marked > 100);
check('and none of them has anything to fill in', inPage, []);
// (what stands in the page is in English, and is what is shown until the script has run)
const standing = [...page.matchAll(/<(\w+)[^>]*\bdata-t="(\w+)"[^>]*>([^<]*)<\/\1>/g)].filter(([, , k, s]) => s.trim() && s.trim() !== WORDS.en[k]).map(([, , k]) => k);
check('what stands in the page before the script has run is the English text', standing, []);

check('every text that is asked for exists', unknown, []);
// (a name this test does not follow is still a name in quotation marks somewhere in the script)
check('and every text is asked for', names.filter((k) => !asked.has(k) && !script.includes(`'${k}'`)), []);

console.log(`${checks - failures.length} of ${checks} checks passed`);
if (failures.length) process.exitCode = 1;

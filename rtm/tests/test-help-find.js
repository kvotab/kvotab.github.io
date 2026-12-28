#!/usr/bin/env node
/* ==========================================================================
   THE HELP LOOKED THROUGH, THE RULES (rtm/js/rtm-help-find.js)

   What the Help tab's box finds, with no browser: the rules on texts made up
   here, each with its answer written out, and then on the Help itself, read
   off rtm.html by a small reader of this test's own -- every section found
   by its own name, every section with an address, and every address the
   (i) panels send their readers to one the Help has.

       node rtm/tests/test-help-find.js [--verbose]

   Exit status is 0 when every check passes.
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const H = require(path.join(root, 'rtm', 'js', 'rtm-help-find.js'));

const verbose = process.argv.includes('--verbose');
let checks = 0;
const failures = [];

function check(label, ok, detail) {
  checks += 1;
  const good = ok === true;
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${detail && (verbose || !good) ? `: ${detail}` : ''}`);
  if (!good) failures.push(label);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ======================================================================
   1. Text as it is compared
   ====================================================================== */
console.log('\n--- folding ---');
{
  const samples = ['Plain ASCII, 123.', 'Ångström café NAÏVE Łódź', '“held fixed” — CO₂, 10⁻⁷, Ca²⁺', 'a\u00a0b\u2009c\u202fd', 'İstanbul ß ﬁ', 'x 𝒜 y 😀 z', ''];
  check('folded, a text is as long as it was, whatever is in it', samples.every((s) => H.fold(s).length === s.length),
    samples.map((s) => `${s.length}/${H.fold(s).length}`).join(' '));
  check('capitals and accents go', H.fold('Ångström café NAÏVE') === 'angstrom cafe naive');
  check('the quotes, dashes and blanks of print are the ones a keyboard has', H.fold('“held” — a\u00a0b ‘c’ 1–2') === '"held" - a b \'c\' 1-2');
  check('a small digit or sign is the digit or the sign', H.fold('CO₂ 10⁻⁷ Ca²⁺ 2×3') === 'co2 10-7 ca2+ 2x3');
  check('nothing and nobody are an empty text', H.fold(null) === '' && H.fold(undefined) === '');
}
{
  const raw = '\n      The  water\n        carries\tevery species. \n   ';
  const { text, at } = H.squeeze(raw);
  check('a place reads as its words with one blank between them and none at its ends', text === 'The water carries every species.');
  check('and each character of it is where it stands in the markup\'s own text: a letter at its letter, a blank at a blank',
    at.length === text.length + 1 && [...text].every((c, i) => (c === ' ' ? /\s/.test(raw[at[i]]) : raw[at[i]] === c)) && raw.slice(at[0], at[text.length]) .trim().startsWith('The'),
    `${at.slice(0, 6)}…`);
  check('the place after its last character is the last of the list', at[text.length] === raw.indexOf('species.') + 'species.'.length);
  check('nothing but blanks is nothing', same(H.squeeze(' \n\t '), { text: '', at: [0] }));
}

/* ======================================================================
   2. What a query asks for
   ====================================================================== */
console.log('\n--- a query ---');
{
  check('words, folded, each once', same(H.queryTerms('Calcite  RATE calcite'), ['calcite', 'rate']));
  check('a question\'s small words are left out, and a letter by itself, and its mark; alone they are looked for',
    same(H.queryTerms('How do I hold the pH?'), ['hold', 'ph']) && same(H.queryTerms('unit of k'), ['unit']) && same(H.queryTerms('the'), ['the'])
    && same(H.queryTerms('"the pH"'), ['the ph']) && same(H.queryTerms('Kd, dispersion'), ['kd', 'dispersion']));
  check('what stands between double quotes is one run of text, its blanks single', same(H.queryTerms('"held   fixed" pH'), ['held fixed', 'ph']));
  check('print\'s quotes are quotes', same(H.queryTerms('“held fixed”'), ['held fixed']));
  check('a quote with no partner is not a word', same(H.queryTerms('held "fixed'), ['held', 'fixed']));
  check(`fewer than ${H.FEWEST} letters in all are not looked for; two are`, same(H.queryTerms('a'), []) && same(H.queryTerms(' '), []) && same(H.queryTerms(''), [])
    && same(H.queryTerms('pH'), ['ph']) && same(H.queryTerms('a b'), ['a', 'b']));
}

/* ======================================================================
   3. Places, and which are found
   ====================================================================== */
console.log('\n--- places ---');
const GIVEN = [
  { kind: 'heading', level: 1, id: 'top', raw: 'The Help' },
  { kind: 'text', raw: 'An opening paragraph about the page.' },
  { kind: 'heading', level: 2, id: 'model', raw: 'The model text' },
  { kind: 'text', raw: 'Sixteen sections, of which two are needed.' },
  { kind: 'heading', level: 3, id: 'species', raw: '<SPECIES>' },
  { kind: 'code', raw: 'H2O    55.56   fixed\nH+     1.0E-7' },
  { kind: 'text', raw: 'A name, the concentration it starts at, and then any of: fixed to hold it there.' },
  { kind: 'text', raw: '   \n ' },
  { kind: 'heading', level: 3, id: 'rates', raw: 'Rates' },
  { kind: 'item', raw: 'A rate law may read more than concentrations.' },
  { kind: 'row', raw: 'ADVECTION The speed of the water, which carries every species that is not fixed.' },
  { kind: 'heading', level: 2, id: 'charts', raw: 'Reading the charts' },
  { kind: 'text', raw: 'The rate of a reaction is drawn where it is fixed by the species held.' },
];
const made = H.indexOf(GIVEN, { title: 1 });
{
  // facsimile.html, FARF31.html, SimpleFunctions.html and erosion_corrosion.html have a title at level 2 and no parts, and say nothing of it.
  const under2 = H.indexOf(GIVEN.map((p) => (p.level ? { ...p, level: p.level + 1 } : p)));
  check('a Help whose title is at level 2, as other pages have it, gives the same paths and lines with nothing said of it',
    same(under2.map((e) => [e.n, e.path, e.id, H.pathLine(e, 'Help')]), made.map((e) => [e.n, e.path, e.id, H.pathLine(e, 'Help')])) && under2.length === made.length);
  check('a place with no text is left out, and each of the rest keeps its number among those given',
    made.length === 12 && same(made.map((e) => e.n), [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12]));
  check('a place is under the headings before it, outermost first, the title aside; a heading under those above it, not itself',
    same(made[6].path, ['The model text', '<SPECIES>']) && same(made[4].path, ['The model text']) && same(made[2].path, [])
    && same(made[9].path, ['The model text', 'Rates']) && same(made[11].path, ['Reading the charts']) && same(made[1].path, []));
  check('and has the address of the heading it is under; a heading its own', made[6].id === 'species' && made[9].id === 'rates' && made[11].id === 'charts' && made[4].id === 'species' && made[1].id === 'top');
  check('said as one line: a heading with itself last, and the title where a place is under none',
    H.pathLine(made[6]) === 'The model text › <SPECIES>' && H.pathLine(made[4]) === 'The model text › <SPECIES>'
    && H.pathLine(made[2]) === 'The model text' && H.pathLine(made[1], 'The Help') === 'The Help' && H.pathLine(made[0], 'The Help') === 'The Help');
  const find = (q, opts) => H.findPlaces(made, H.queryTerms(q), opts);
  check('every word must be in the place, in any order', same(find('fixed species').hits.map((e) => e.n), [10, 12]) && find('fixed species').total === 2);
  check('part of a word finds it', same(find('concentr').hits.map((e) => e.n), [6, 9]));
  // "mM" by itself before "mM" in "comments", and a word it begins between the two.
  const three = H.indexOf([{ kind: 'text', raw: 'Comments are left out.' }, { kind: 'text', raw: 'The mmol is a thousandth.' }, { kind: 'text', raw: 'It is 3 mM there.' }]);
  check('a word found whole comes before words that begin with it, and those before words that have it inside',
    same(H.findPlaces(three, ['mm']).hits.map((e) => e.n), [2, 1, 0]) && H.rankOf('3 mm there', ['mm']) === 3 && H.rankOf('the mmol', ['mm']) === 2
    && H.rankOf('comments', ['mm']) === 1 && H.rankOf('comments', ['mm', 'zz']) === 0);
  check('a sign is a word by itself: => found as it stands', H.rankOf('a => b', ['=>']) === 3);
  const other = H.indexOf([{ kind: 'text', raw: 'The grid is even.' }, { kind: 'text', raw: 'A mesh of steel.' }]);
  check('the other words for a thing find its places too, after those that have the word itself, and are marked',
    same(H.findPlaces(other, H.queryTerms('mesh')).hits.map((e) => e.n), [1, 0]) && same(H.matchRanges(other[0].folded, ['mesh']), [[4, 8]])
    && same(H.formsOf('mesh'), ['mesh', 'grid']) && same(H.formsOf('toString'), ['toString']));
  check('every other word is folded as a place is, so that it can be found',
    Object.entries(H.OTHER).every(([k, v]) => H.fold(k) === k && Array.isArray(v) && v.length > 0 && v.every((x) => H.fold(x) === x && x !== k)));
  const panels = H.indexOf([{ kind: 'text', raw: 'The step is long.' }, { kind: 'panel', name: 'Points kept', key: 'set:maxPoints', raw: 'Points kept · How many points of the solution are kept.' },
    { kind: 'text', raw: 'Points of the curve are kept here.' }]);
  check('an (i) panel is a place, by its own name and under no heading; looked for by its name it comes first',
    same(H.findPlaces(panels, H.queryTerms('points kept')).hits.map((e) => [e.n, e.kind]), [[1, 'panel'], [2, 'text']])
    && panels[1].key === 'set:maxPoints' && H.pathLine(panels[1]) === 'Points kept');
  check('the sections named after the words come first, then the rest in the order they are read',
    same(find('rate').hits.map((e) => e.n), [8, 9, 12]) && same(find('species').hits.map((e) => e.n), [4, 10, 12]));
  check('words in quotes are found only as they stand', same(find('"is not fixed"').hits.map((e) => e.n), [10]) && same(find('"fixed is"').hits, []));
  check('the first so many are listed and every one counted', find('the', { most: 2 }).hits.length === 2 && find('the', { most: 2 }).total === find('the').total && find('the').total >= 6);
  check(`as many as ${H.MOST} are listed when no number is given`, H.MOST === 100);
  check('nothing asked for finds nothing', same(H.findPlaces(made, []), { hits: [], total: 0 }));
}
{
  check('where the words stand in a place: every one, in order, those that touch or lie over one another made one',
    same(H.matchRanges('the rate of a reaction rate', ['rate', 'a r']), [[4, 8], [12, 15], [23, 27]])
    && same(H.matchRanges('aaaa', ['aa', 'aaa']), [[0, 4]]) && same(H.matchRanges('abc', ['x']), [])
    // Two words that stand end to start are one mark: two marks would leave a seam in the paint between them.
    && same(H.matchRanges('abcdef', ['abc', 'def']), [[0, 6]]) && same(H.matchRanges('abc def', ['abc', 'def']), [[0, 3], [4, 7]]));
  const long = { text: `${'Start of a long paragraph that goes on. '.repeat(6)}Here the calcite dissolves at a rate of its own. ${'And on it goes after that. '.repeat(6)}`.trim() };
  long.folded = H.fold(long.text);
  const parts = H.snippet(long, ['calcite', 'rate']);
  const joined = parts.map((p) => p.text).join('');
  check('a long place is cut to a window about the first word found, an ellipsis at each cut end',
    parts[0].text === '…' && parts[parts.length - 1].text === '…' && joined.length < 130 && long.text.includes(joined.slice(1, -1)), joined);
  check('the words found are told apart, as the text has them', same(parts.filter((p) => p.found).map((p) => p.text), ['calcite', 'rate']));
  const inner = joined.slice(1, -1);
  const starts = long.text.indexOf(inner);
  check('the window opens and closes between words', starts > 0 && long.text[starts - 1] === ' ' && long.text[starts + inner.length] === ' '
    && !inner.startsWith(' ') && !inner.endsWith(' '), JSON.stringify([long.text[starts - 1], long.text[starts + inner.length]]));
  const short = { text: 'A rate law.', folded: 'a rate law.' };
  check('a short place is said whole', same(H.snippet(short, ['rate']), [{ text: 'A ', found: false }, { text: 'rate', found: true }, { text: ' law.', found: false }]));
}

/* ======================================================================
   4. The Help itself
   ====================================================================== */
console.log('\n--- the Help of rtm.html ---');

/** The Help's places, read off the page's markup: the blocks the page's own reader takes, the outermost of each. */
function readHelp(html) {
  const from = html.indexOf('<article class="rtm-help-text"');
  const to = html.indexOf('</article>', from);
  if (from < 0 || to < 0) return null;
  const src = html.slice(html.indexOf('>', from) + 1, to).replace(/<!--[\s\S]*?-->/g, '');
  const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: '\u00a0', times: '×', minus: '−', middot: '·', rarr: '→', larr: '←', ndash: '–', mdash: '—', hellip: '…', deg: '°' };
  const text = (s) => s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (all, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return Object.prototype.hasOwnProperty.call(ENT, e) ? ENT[e] : all;
  });
  const PLACE = new Set(['h2', 'h3', 'h4', 'p', 'li', 'div', 'tr', 'pre']);
  const KIND = { h2: 'heading', h3: 'heading', h4: 'heading', p: 'text', li: 'item', div: 'item', tr: 'row', pre: 'code' };
  const places = [];
  const open = [];        // the places open, the outermost first
  let cur = null;
  const tag = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  let last = 0;
  for (let m = tag.exec(src); m; m = tag.exec(src)) {
    if (cur) cur.raw += text(src.slice(last, m.index));
    last = tag.lastIndex;
    const name = m[2].toLowerCase();
    if ((name === 'td' || name === 'th') && !m[1] && cur && cur.raw.trim()) cur.raw += ' ';
    if (!PLACE.has(name)) continue;
    if (!m[1]) {
      open.push(name);
      if (open.length === 1) {
        const id = /\sid="([^"]*)"/.exec(m[3]);
        // The Help's title is the one h2 that is no part of it (rtm-ui-help.js levelOf).
        const level = name === 'h2' ? (/rtm-help-part/.test(m[3]) ? 2 : 1) : name[0] === 'h' ? Number(name[1]) : 0;
        cur = { kind: KIND[name], level, id: id ? id[1] : '', raw: '' };
      }
    } else if (open.length) {
      open.pop();
      if (!open.length) { places.push(cur); cur = null; }
    }
  }
  return places;
}

{
  const html = fs.readFileSync(path.join(root, 'rtm.html'), 'utf8');
  const places = readHelp(html);
  check('the Help is the article the page\'s own reader reads', Array.isArray(places) && places.length > 500, places ? `${places.length} places` : 'no article');
  const index = H.indexOf(places || [], { title: 1 });
  const heads = index.filter((e) => e.kind === 'heading');
  const sections = heads.filter((e) => e.level > 1);
  const parts = heads.filter((e) => e.level === 2);
  check('it has one title, its parts and their sections, each with an address of its own, none twice; every section is in a part',
    heads.filter((e) => e.level === 1).length === 1 && parts.length >= 9 && sections.length >= 80 && sections[0].level === 2 && sections.every((e) => /^help-[a-z0-9-]+$/.test(e.id))
    && new Set(sections.map((e) => e.id)).size === sections.length,
    `${sections.length} sections; without an address: ${sections.filter((e) => !/^help-[a-z0-9-]+$/.test(e.id)).map((e) => e.text).join(', ') || 'none'}`);
  check('every place has words in it and stands where its text says',
    index.every((e) => e.text.length > 0 && e.folded.length === e.text.length && e.at.length === e.text.length + 1));
  // Each section looked for by its own name is found, and is among the sections listed first.
  check('mM, asked for, is found as a word before it is found in comments', (() => {
    const ranks = H.findPlaces(index, ['mm'], { most: Infinity }).hits.filter((e) => e.kind !== 'heading').map((e) => H.rankOf(e.folded, ['mm']));
    return ranks[0] === 3 && ranks[ranks.length - 1] === 1 && ranks.every((r, i) => !i || r <= ranks[i - 1]);
  })());
  const lost = [];
  for (const s of sections) {
    const res = H.findPlaces(index, H.queryTerms(`"${s.text.replace(/"/g, '')}"`), { most: Infinity });
    const first = res.hits.findIndex((e) => e.kind !== 'heading');
    const at = res.hits.indexOf(s);
    if (at < 0 || (first >= 0 && at > first)) lost.push(s.text);
  }
  check('each section, looked for by its own name, is found among the sections that come first', lost.length === 0, lost.join(', ') || `${sections.length} looked for`);
  const find = (q) => H.findPlaces(index, H.queryTerms(q), { most: Infinity });
  const under = (q, id) => find(q).hits.some((e) => e.id === id);
  check('what the Help says of itself is so: precip finds precipitate, co2 the CO2 printed with a small 2, "held fixed" its two words together',
    find('precip').hits.some((e) => /precipitat/.test(e.folded)) && find('co2').total > 10
    && find('"held fixed"').total >= 1 && find('"held fixed"').hits.every((e) => e.folded.includes('held fixed')), `${find('precip').total}, ${find('co2').total}, ${find('"held fixed"').total}`);
  check('the additions are found where they are written: Find, a renaming, a link, the keys, the Help\'s own search',
    under('replace all', 'help-find') && under('rename F2', 'help-rename') && under('"#model="', 'help-link')
    && under('Ctrl+Enter', 'help-keys') && under('"double quotes"', 'help-reading'));
  // What somebody new would type: the section that answers is among the first five places.
  const asked = [['getting started', 'help-first'], ['tutorial', 'help-first'], ['glossary', 'help-glossary'], ['half-life', 'help-how-reactions'],
    ['unit of k', 'help-units'], ['mesh', 'help-settings'], ['how do I save?', 'help-first'], ['Arrhenius', 'help-how-reactions'], ['how do I see the pH?', 'help-how-answer'],
    ['numbers into Excel', 'help-how-files'], ['front smeared', 'help-trouble-answer'], ['curve not there', 'help-trouble-answer'], ['water analysis', 'help-how-files'],
    ['how has it been checked', 'help-checked']];
  const missed = asked.filter(([q, id]) => !find(q).hits.slice(0, 5).some((e) => e.id === id));
  check('what somebody new to it would type leads to the section that answers', missed.length === 0, missed.map(([q, id]) => `${q} (${find(q).total} places, wanted ${id}: ${find(q).hits.slice(0, 5).map((e) => e.id).join(' ')})`).join('; '));
  check('a search for a word no Help has finds nothing, and one for a common word more than are listed', find('zzzyx').total === 0 && find('the').total > H.MOST);
  // Every address an (i) panel sends its reader to with Read more is a section of the Help.
  const topics = fs.readFileSync(path.join(root, 'rtm', 'js', 'rtm-ui-topics.js'), 'utf8');
  const sent = [...topics.matchAll(/more\('(?:[^'\\]|\\.)*',\s*'([^']+)'\)/g)].map((m) => m[1]);
  const ids = new Set(heads.map((e) => e.id));
  const astray = [...new Set(sent)].filter((id) => !ids.has(id));
  check('every section an (i) panel sends its reader to is one the Help has', sent.length >= 30 && astray.length === 0, astray.join(', ') || `${new Set(sent).size} sections from ${sent.length} panels`);
  // The keys the Help lists are those the page's own handler answers to, each named in a row.
  const keysAt = index.findIndex((e) => e.id === 'help-keys' && e.kind === 'heading');
  const rows = index.slice(keysAt + 1).filter((e) => e.id === 'help-keys' && e.kind === 'row').map((e) => e.text);
  const edit = fs.readFileSync(path.join(root, 'rtm', 'js', 'rtm-ui-edit.js'), 'utf8');
  const onKey = edit.slice(edit.indexOf('function onKey'), edit.indexOf('function initKeys'));
  const handled = [...new Set([...onKey.matchAll(/key === '([^']+)'/g)].map((m) => m[1]))];
  const said = { Enter: 'Ctrl+Enter', s: 'Ctrl+S', f: 'Ctrl+F', '/': '/', F2: 'F2', F3: 'F3', F8: 'F8', Escape: 'Esc', z: 'Ctrl+Z', y: 'Ctrl+Y' };
  const unsaid = handled.filter((k) => !said[k] || !rows.some((r) => r.startsWith(said[k]) || r.split(' ')[0].split(',').includes(said[k])));
  check('every key the page\'s own handler answers to has a row under The keys', handled.length >= 9 && unsaid.length === 0 && rows.length >= 12,
    unsaid.join(', ') || `${handled.join(' ')}; ${rows.length} rows`);
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) console.log(`failed: ${failures.join(', ')}`);
process.exitCode = failures.length ? 1 : 0;

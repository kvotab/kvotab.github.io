#!/usr/bin/env node
/*
  dose_coefficients.html: the Help looked through (help-find.js), in Node.

      node dose_coefficients/tests/test-help-find.mjs [--verbose]

    - the rules on texts made up here, each with its answer written out:
      text as it is compared, what a query asks for, a radionuclide either
      way round, the places found and their order, the words shown
    - the page's own Help, read off dose_coefficients.html by a small reader
      of this test's own: every section has an address and is found by its
      name; every address that an (i) panel or a link in the text sends its
      reader to is one the Help has; every (i) of the page has a panel; and
      The keys has a row for every key that the page's scripts answer to,
      and none for another

  Exit status is 0 when every check passes.
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const JS = path.resolve(HERE, '../js');
const VERBOSE = process.argv.includes('--verbose');
const H = await import(path.join(JS, 'help-find.js'));

let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok && !VERBOSE || !detail ? '' : `: ${detail}`}`);
  if (!ok) failures.push(label);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const words = (q) => H.queryTerms(q).map((t) => t.text);

/* ---- text as it is compared ------------------------------------------------------------ */
{
  const samples = ['Plain ASCII, 123.', 'Ångström café NAÏVE Łódź', '“held” — H₂O, 10⁻⁷, Ca²⁺', 'a\u00a0b\u2009c\u202fd', 'İstanbul ß ﬁ', 'x 𝒜 y 😀 z', ''];
  check('folded, a text is as long as it was, whatever is in it', samples.every((s) => H.fold(s).length === s.length));
  check('capitals and accents go', H.fold('Ångström café NAÏVE') === 'angstrom cafe naive');
  check('the quotes, dashes and blanks of print are the ones a keyboard has', H.fold('“e” — a\u00a0b ‘c’ 1–2 −3') === '"e" - a b \'c\' 1-2 -3');
  check('a small digit or sign is the digit or the sign', H.fold('H₂O 10⁻⁷ Ca²⁺ 2×3 µm') === 'h2o 10-7 ca2+ 2x3 um');
  check('nothing is an empty text', H.fold(null) === '' && H.fold(undefined) === '');
  const raw = '\n      The  dose\n        to\tevery tissue. \n   ', { text, at } = H.squeeze(raw);
  check('a place reads as its words with one blank between them and none at its ends', text === 'The dose to every tissue.');
  check('and each character of it is where it stands in the markup’s own text', at.length === text.length + 1 && [...text].every((c, i) => (c === ' ' ? /\s/.test(raw[at[i]]) : raw[at[i]] === c)) && at[text.length] === raw.indexOf('tissue.') + 'tissue.'.length);
  check('nothing but blanks is nothing', same(H.squeeze(' \n\t '), { text: '', at: [0] }));
}

/* ---- what a query asks for --------------------------------------------------------------- */
{
  check('words, folded, each once', same(words('Dose  RATE dose'), ['dose', 'rate']));
  check('what stands between double quotes is one run of text, its blanks single; print’s quotes too', same(words('"effective   dose" e(t)'), ['effective dose', 'e(t)']) && same(words('“effective dose”'), ['effective dose']));
  check('a quote with no partner is not a word', same(words('dose "rate'), ['dose', 'rate']));
  check('one letter is not looked for; two are, together or apart', !words('a').length && !words(' ').length && !words('').length && same(words('fA'), ['fa']) && same(words('w T'), ['w', 't']));
  const also = (q) => H.queryTerms(q)[0].also;
  check('a radionuclide is looked for either way round', also('K-40').includes('40k') && also('40K').includes('k-40') && also('cs137').includes('cs-137') && also('Am-242m').includes('242mam') && also('242mAm').includes('am-242m'));
  check('what only looks a little like one is not', !also('icrp').length && !also('60').length && !also('table').length && !also('1990').length && !also('abc-12').length);
}

/* ---- the places found ---------------------------------------------------------------------- */
{
  const made = H.indexOf([
    { kind: 'heading', level: 2, id: 'top', raw: 'The page' },
    { kind: 'text', raw: 'An opening on K-40 in the body.' },
    { kind: 'heading', level: 3, id: 'progeny', raw: 'Progeny' },
    { kind: 'text', raw: 'The activity of a progeny in the body.' },
    { kind: 'item', lead: 'Radon', raw: 'Radon: a gas, 222Rn, and its progeny.' },
    { kind: 'item', lead: 'Lead in progeny', raw: 'Lead in progeny: Pb-214 (not Pb-2140).' },
    { kind: 'row', raw: 'potassium | 40K | 1.25e9 y' },
    { kind: 'text', raw: '   ' },
    { kind: 'heading', level: 3, id: 'other', raw: 'Other' },
    { kind: 'text', raw: 'Nothing of that here, 140K at most.' },
  ]);
  const find = (q, opt) => { const r = H.findPlaces(made, H.queryTerms(q), opt); return [r.hits.map((e) => e.n), r.total]; };
  check('a place with no text is none, and each is under its headings', made.length === 9 && same(made.map((e) => e.path), [[], [], [], ['Progeny'], ['Progeny', 'Radon'], ['Progeny', 'Lead in progeny'], ['Progeny'], [], ['Other']]) && made[3].id === 'progeny' && made[1].id === 'top', JSON.stringify(made.map((e) => e.path)));
  check('the section of the name first, then the item named after it, then the rest as they are read', same(find('progeny'), [[2, 5, 3, 4], 4]), JSON.stringify(find('progeny')));
  check('every word must be in the place', same(find('progeny gas'), [[4], 1]) && same(find('"in the body" activity'), [[3], 1]) && same(find('gas potassium'), [[], 0]));
  check('K-40 finds 40K and not 140K; 40K finds K-40, and as part of a word 140K', same(find('K-40')[0].sort(), [1, 6]) && same(find('40k')[0].sort(), [1, 6, 9]), JSON.stringify([find('K-40'), find('40k')]));
  check('Rn-222 finds 222Rn; Pb-214 is found once in its place, the longer number is not it', same(find('rn-222')[0], [4]) && same(H.matchRanges(made[5].folded, H.queryTerms('214Pb')).map(([a, b]) => made[5].text.slice(a, b)), ['Pb-214']));
  check('so many are listed, and all are counted', same(find('progeny', { most: 2 }), [[2, 5], 4]) && H.MOST === 100 && same(find(''), [[], 0]));
  check('where the words stand, those that touch made one', same(H.matchRanges('dose dose rate doserate', H.queryTerms('dose rate')).map(([a, b]) => [a, b]), [[0, 4], [5, 9], [10, 14], [15, 23]]));
}

/* ---- the words shown ------------------------------------------------------------------------- */
{
  const long = `${'Before it there is much to read. '.repeat(12)}The committed effective dose of an intake is counted at once. ${'After it there is more. '.repeat(12)}`;
  const [entry] = H.indexOf([{ kind: 'text', raw: long }]), terms = H.queryTerms('committed intake'), shown = H.snippet(entry, terms), all = shown.map((p) => p.text).join('');
  check('a long place is cut to the words found, an ellipsis at each end where it goes on, and the words told apart', all.startsWith('…') && all.endsWith('…') && all.length < 140 && same(shown.filter((p) => p.found).map((p) => p.text), ['committed', 'intake']), all);
  const inner = all.slice(1, -1), begins = long.indexOf(inner);
  check('between words at either end, and in the text’s own letters', begins > 0 && long[begins - 1] === ' ' && long[begins + inner.length] === ' ', JSON.stringify(inner));
  const [short] = H.indexOf([{ kind: 'text', raw: 'The dose.' }]);
  check('a place says what it is under, a section itself too, and one under none the Help’s own name', H.pathLine({ kind: 'item', level: 0, path: ['Progeny', 'Radon'] }, 'The Help') === 'Progeny › Radon'
    && H.pathLine({ kind: 'heading', level: 3, path: [], text: 'Progeny' }, 'The Help') === 'Progeny' && H.pathLine({ kind: 'text', level: 0, path: [] }, 'The Help') === 'The Help');
  check('a short one is whole', same(H.snippet(short, H.queryTerms('dose')), [{ text: 'The ', found: false }, { text: 'dose', found: true }, { text: '.', found: false }]));
  check('of a place’s words the first run of them that has most is shown', long.slice(...H.bestRange(entry.folded, H.queryTerms('there intake'))) !== '' && H.bestRange('dose x '.repeat(40) + 'dose rate', H.queryTerms('dose rate'))[0] > 180);
  const taken = new Set();
  check('an item’s address is its section’s and its bold words, and never one there is', H.leadId('help-60', 'Respiratory tract:', taken) === 'help-60-respiratory-tract' && H.leadId('help-60', 'Respiratory tract', taken) === 'help-60-respiratory-tract-2' && H.leadId('help-60', '…', taken) === 'help-60-item');
}

/* ---- the page’s own Help ------------------------------------------------------------------------ */
{
  const html = fs.readFileSync(path.resolve(HERE, '../../dose_coefficients.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const from = html.indexOf('id="dcHelpText"'), text = html.slice(html.indexOf('>', from) + 1, html.indexOf('</article>', from));
  const plain = (s) => s.replace(/<\/t[dh]>\s*<t[dh][^>]*>/g, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, '\u00a0').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const places = [];
  for (const m of text.matchAll(/<(h2|h3|p|li|tr)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const [, tag, attrs, inner] = m;
    places.push({ kind: { h2: 'heading', h3: 'heading', p: 'text', li: 'item', tr: 'row' }[tag], level: tag[0] === 'h' ? Number(tag[1]) : 0, id: /id="([^"]+)"/.exec(attrs)?.[1] || '', lead: tag === 'li' ? plain(/^\s*<b>([\s\S]*?)<\/b>/.exec(inner)?.[1] || '') : '', raw: plain(inner) });
  }
  const index = H.indexOf(places), sections = places.filter((p) => p.level === 3), ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  check(`the Help is read: ${sections.length} sections, ${index.length} places`, sections.length >= 20 && index.length > 200, `${sections.length} ${index.length}`);
  check('every section has an address, and none has another’s', sections.every((s) => /^help-[a-z0-9-]+$/.test(s.id)) && new Set(sections.map((s) => s.id)).size === sections.length && new Set(ids).size === ids.length, ids.filter((x, i) => ids.indexOf(x) !== i).join(', '));
  const lost = sections.filter((s) => { const hit = H.findPlaces(index, H.queryTerms(`"${s.raw.trim()}"`)).hits[0]; return !hit || hit.id !== s.id || hit.kind !== 'heading'; });
  check('and is the first place found by its own name', !lost.length, lost.map((s) => s.raw).join('; '));
  const inText = [...text.matchAll(/<a href="#([^"]+)"/g)].map((m) => m[1]);
  check(`the ${inText.length} links within the text go to sections it has`, inText.length >= 10 && inText.every((id) => sections.some((s) => s.id === id)), inText.filter((id) => !sections.some((s) => s.id === id)).join(', '));
  const topics = fs.readFileSync(path.join(JS, 'ui-topics.js'), 'utf8'), more = [...topics.matchAll(/more: \{ label: '[^']+', id: '([^']+)' \}/g)].map((m) => m[1]);
  check(`the ${more.length} (i) panels send their readers to places the Help has`, more.length > 25 && more.every((id) => ids.includes(id)), more.filter((id) => !ids.includes(id)).join(', '));
  const keys = new Set([...topics.matchAll(/^  '([a-z]+:[A-Za-z0-9]+)':/gm)].map((m) => m[1])), slots = [...html.matchAll(/data-info-key="([^"]+)"/g)].map((m) => m[1]);
  check(`and every one of the page’s ${slots.length} (i) has its panel`, slots.length > 20 && slots.every((k) => keys.has(k)), slots.filter((k) => !keys.has(k)).join(', '));

  // The keys: what the scripts of the page answer to, and what the Help says they do.
  const NAME = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc' };
  const answered = new Set();
  for (const f of fs.readdirSync(JS).filter((x) => /^ui.*\.js$/.test(x))) {
    const js = fs.readFileSync(path.join(JS, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of js.matchAll(/\b(?:e|ev)\.key [!=]== '([^']+)'/g)) answered.add(m[1]);
    for (const m of js.matchAll(/\{([^{}]*)\}\[(?:e|ev)\.key\]/g)) for (const k of m[1].matchAll(/(\w+):/g)) answered.add(k[1]);
  }
  answered.delete('Tab'); // it leaves a list or a menu, as it leaves everything
  const table = text.slice(text.indexOf('id="help-keys"')), told = new Set([...table.slice(0, table.indexOf('</table>')).matchAll(/<kbd>([^<]+)<\/kbd>/g)].map((m) => m[1]));
  const wanted = [...answered].map((k) => NAME[k] || k), untold = wanted.filter((k) => !told.has(k)), extra = [...told].filter((k) => !wanted.includes(k) && !['Ctrl', '⌘', 'Shift'].includes(k));
  check(`The keys has a row for each of the ${wanted.length} keys that the page answers to, and for no other`, wanted.length >= 10 && !untold.length && !extra.length, `not told: ${untold.join(' ')}; told of none: ${extra.join(' ')}`);
  check('and every row says where, which and what', [...table.slice(0, table.indexOf('</table>')).matchAll(/<tr><th scope="row">([\s\S]*?)<\/th><td>([\s\S]*?)<\/td><td>([\s\S]*?)<\/td><\/tr>/g)].length === (table.slice(0, table.indexOf('</table>')).match(/<tr>/g) || []).length - 1);
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) { console.log(`failed: ${failures.join('; ')}`); process.exitCode = 1; }

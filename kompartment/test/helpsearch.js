/**
 * Words looked for in the Help's two documents (../src/ui/helpsearch.js, and
 * the tab that draws what is found, ../src/ui/help.js), and the header's one
 * row (../index.html, ../css/app.css).
 *
 *   node test/run.js "help search"      the part the suite runs
 */

import { readFileSync } from 'node:fs';
import {
	fold, FEWEST, queryTerms, searchIndex, matchRanges, findPlaces, snippet, pathLine,
} from '../src/ui/helpsearch.js';
import { parseMarkdown, outline, slug } from '../src/ui/markdown.js';
import { panelTopic } from '../src/ui/panelinfo.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`help search: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** A document with one of everything a place can be. */
const SMALL = [
	'# The title',
	'',
	'An opening paragraph about **sorption** and the `Kd` of a nuclide.',
	'',
	'## Running it',
	'',
	'Press **Run** — the button at the top — to run the model.',
	'',
	'- the first item, on tolerance',
	'- the second item, on the *solver* and its tolerance',
	'',
	'### A sub-section on solvers',
	'',
	'| Setting | What it does |',
	'|---|---|',
	'| `rtol` | The relative tolerance |',
	'| `abstol` | The absolute tolerance |',
	'',
	'```js',
	'const tolerance = 1e-6;',
	'```',
	'',
	'```figure nothing-drawn',
	'a sketch that names the tolerance',
	'```',
	'',
	'> A quotation about Ångström’s “run”.',
	'',
	'## Another section',
	'',
	'Nothing about that word here.',
].join('\n');

test('text is compared folded, a character for a character', () => {
	assert(fold('Run THE Model') === 'run the model', fold('Run THE Model'));
	// Accents, and the quotes, dashes and spaces of print.
	assert(fold('Ångström’s “run” — naïve café') === 'angstrom\'s "run" - naive cafe', fold('Ångström’s “run” — naïve café'));
	assert(fold('a\u00a0b\u2009c\u2013d\u2212e') === 'a b c-d-e', json(fold('a\u00a0b\u2009c\u2013d\u2212e')));
	// What has no single letter under it is left as it is: a place in the
	// folded text has to be the same place in the text.
	for (const s of ['', 'plain', 'Ångström’s “run”', 'µSv/year × 10⁻⁶', 'ß and ﬁ and İ', 'a 😀 b', '\ud83d', 'x\u0301y',
		'日本語 text', 'TAB\tand\nline']) {
		assert(fold(s).length === s.length, `${json(s)} folds to another length: ${json(fold(s))}`);
	}
	assert(fold('ß') === 'ß' && fold('ﬁ') === 'ﬁ', 'a letter that is two when taken apart was changed');
	assert(fold(null) === '' && fold(undefined) === '' && fold(12) === '12', 'what is no text');
});

test('a query is its words, each looked for, and what is in quotes as it stands', () => {
	assert(json(queryTerms('Tolerance  solver')) === json(['tolerance', 'solver']), json(queryTerms('Tolerance  solver')));
	assert(json(queryTerms('"relative  tolerance" rtol')) === json(['relative tolerance', 'rtol']),
		json(queryTerms('"relative  tolerance" rtol')));
	// Print's quotes are a keyboard's.
	assert(json(queryTerms('“time step”')) === json(['time step']), json(queryTerms('“time step”')));
	// The same word twice is one word; a quote with no partner is no word.
	assert(json(queryTerms('run Run RUN')) === json(['run']), json(queryTerms('run Run RUN')));
	assert(json(queryTerms('"unclosed phrase')) === json(['unclosed', 'phrase']), json(queryTerms('"unclosed phrase')));
	assert(json(queryTerms('a "" b')) === json(['a', 'b']), json(queryTerms('a "" b')));
	// Too little to look for.
	assert(FEWEST === 2, String(FEWEST));
	for (const q of ['', ' ', 'a', ' x ', '""', null, undefined]) assert(queryTerms(q).length === 0, `${json(q)} is looked for`);
	assert(json(queryTerms('kd')) === json(['kd']) && json(queryTerms('a b')) === json(['a', 'b']), 'two letters are too few');
});

test('a document’s places are its blocks as they read, each where the tab draws it', () => {
	const blocks = parseMarkdown(SMALL);
	const index = searchIndex(SMALL, 'guide');
	const of = (kind) => index.filter((e) => e.kind === kind);
	assert(index.every((e) => e.doc === 'guide' && e.folded === fold(e.text) && e.text === e.text.trim()), 'an entry');
	// Each entry's block is that block of the parser the tab draws from.
	for (const e of index) {
		const b = blocks[e.block];
		const want = { heading: ['heading'], text: ['paragraph', 'quote'], item: ['list'], row: ['table'], code: ['code'] }[e.kind];
		assert(b && want.includes(b.type), `${e.kind} at block ${e.block}, which is a ${b?.type}`);
	}
	// The Markdown is taken for what it means.
	assert(of('text')[0].text === 'An opening paragraph about sorption and the Kd of a nuclide.', of('text')[0].text);
	assert(of('text')[1].text === 'Press Run — the button at the top — to run the model.', of('text')[1].text);
	// A list is a place per item, a table a place per row and one for its heads.
	assert(json(of('item').map((e) => [e.part, e.text])) === json([[0, 'the first item, on tolerance'],
		[1, 'the second item, on the solver and its tolerance']]), json(of('item')));
	assert(json(of('row').map((e) => [e.part, e.head, e.text])) === json([[0, true, 'Setting · What it does'],
		[0, false, 'rtol · The relative tolerance'], [1, false, 'abstol · The absolute tolerance']]), json(of('row')));
	// Code is a place; a figure's sketch is not.
	assert(json(of('code').map((e) => e.text)) === json(['const tolerance = 1e-6;']), json(of('code')));
	assert(!index.some((e) => e.text.includes('sketch')), 'a figure’s sketch is looked through');
	// The headings a place is under, without the title, and the id to go to.
	const ids = outline(SMALL).map((h) => h.id);
	assert(json(of('heading').map((e) => [e.level, e.text, e.path, e.id])) === json([
		[1, 'The title', [], slug('The title')],
		[2, 'Running it', [], slug('Running it')],
		[3, 'A sub-section on solvers', ['Running it'], slug('A sub-section on solvers')],
		[2, 'Another section', [], slug('Another section')],
	]), json(of('heading')));
	assert(of('heading').filter((e) => e.level > 1).every((e) => ids.includes(e.id)), 'a heading’s id is not the contents’');
	const row = of('row')[1];
	assert(json(row.path) === json(['Running it', 'A sub-section on solvers']) && row.id === slug('A sub-section on solvers'), json(row));
	assert(json(of('text')[0].path) === json([]) && of('text')[0].id === slug('The title'), 'what is under the title alone');
	const last = index[index.length - 1];
	assert(json(last.path) === json(['Another section']) && last.id === slug('Another section'), 'a section does not end the one before');
	// The quotation, folded.
	assert(of('text').some((e) => e.folded === 'a quotation about angstrom\'s "run".'), json(of('text').map((e) => e.folded)));
	assert(json(searchIndex('', 'x')) === '[]' && json(searchIndex(null, 'x')) === '[]', 'nothing is a place');
});

test('a place has every word, the sections named after them come first, and the rest are counted', () => {
	const index = searchIndex(SMALL, 'guide');
	const find = (q, opts) => findPlaces(index, queryTerms(q), opts);
	const said = (r) => r.hits.map((e) => `${e.kind}:${e.text.slice(0, 24)}`);
	// Every word, in the one place.
	let r = find('solver tolerance');
	assert(r.total === 1 && r.hits[0].kind === 'item' && r.hits[0].part === 1, json(said(r)));
	assert(find('sorption tolerance').total === 0, 'two words of two places are found together');
	// Part of a word, whatever its case.
	assert(find('SORP').total === 1 && find('toleran').total === 5, json([find('SORP').total, find('toleran').total]));
	// A heading that has the word goes before the text that has it earlier.
	r = find('solver');
	assert(json(said(r)) === json(['heading:A sub-section on solvers', 'item:the second item, on the ']), json(said(r)));
	r = find('run');
	assert(r.hits[0].kind === 'heading' && r.hits[0].text === 'Running it' && r.total === 3, json(said(r)));
	// What is in quotes stands as typed: the words alone are in two rows.
	assert(find('relative tolerance').total === 1 && find('"relative tolerance"').total === 1 && find('"tolerance relative"').total === 0,
		'a phrase');
	assert(find('the tolerance').total === 4 && find('"the tolerance"').total === 0, json([find('the tolerance').total]));
	// Print's quotes and accents in the text, a keyboard's in the box.
	assert(find('angstrom\'s "run"').total === 1 && find('"angstrom\'s"').total === 1, 'print against the keyboard');
	// So many handed back, all of them counted, in the order they are read.
	r = find('toleran', { most: 2 });
	assert(r.total === 5 && r.hits.length === 2 && r.hits[0].block === r.hits[1].block && r.hits[0].part < r.hits[1].part, json(said(r)));
	const order = find('toleran').hits.map((e) => [e.block, e.part]);
	assert(json(order) === json([...order].sort((a, b) => a[0] - b[0] || a[1] - b[1])), json(order));
	// Nothing asked for finds nothing, not everything.
	assert(json(findPlaces(index, [])) === json({ hits: [], total: 0 }), 'no word finds places');
});

test('the words found are marked where they stand, and a long place is cut about them', () => {
	// Every occurrence, in order, with those that touch or overlap made one.
	assert(json(matchRanges('abcabc', ['bc'])) === json([[1, 3], [4, 6]]), json(matchRanges('abcabc', ['bc'])));
	assert(json(matchRanges('tolerance', ['toler', 'erance'])) === json([[0, 9]]), json(matchRanges('tolerance', ['toler', 'erance'])));
	assert(json(matchRanges('ab cd', ['ab', ' cd'])) === json([[0, 5]]), 'two that touch');
	assert(json(matchRanges('aaaa', ['aa'])) === json([[0, 4]]) && json(matchRanges('abc', ['x', ''])) === '[]', 'a word in itself, or none');
	// A short place is given whole, in pieces that put together are its text.
	const entry = (text) => ({ text, folded: fold(text) });
	let parts = snippet(entry('Press Run to run the model.'), ['run']);
	assert(json(parts) === json([{ text: 'Press ', found: false }, { text: 'Run', found: true }, { text: ' to ', found: false },
		{ text: 'run', found: true }, { text: ' the model.', found: false }]), json(parts));
	// A long one is a window about the first word found, between words, with
	// an ellipsis where the text goes on; nothing in it is said twice.
	const long = `${'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(4)}The tolérance is here. ${'Sed do eiusmod tempor. '.repeat(8)}`;
	parts = snippet(entry(long), ['tolerance'], 110);
	const body = parts.filter((p) => p.text !== '…').map((p) => p.text).join('');
	assert(parts[0].text === '…' && parts[parts.length - 1].text === '…', json(parts));
	assert(long.includes(body) && body.length <= 110 && body.length > 60, `${body.length}: ${body}`);
	assert(json(parts.filter((p) => p.found).map((p) => p.text)) === json(['tolérance']), 'the word is not marked as it is written');
	assert(!/^\S*\s/.test(body) || /^[A-Z]|^\w+/.test(body), body);
	assert(long[long.indexOf(body) - 1] === ' ' && [' ', undefined].includes(long[long.indexOf(body) + body.length]), `cut inside a word: ${json(body)}`);
	// At the start of a long text nothing goes before it, and at its end nothing after.
	parts = snippet(entry(`tolerance ${'x'.repeat(300)}`), ['tolerance'], 60);
	assert(parts[0].found && parts[parts.length - 1].text === '…', json(parts.map((p) => p.text.slice(0, 12))));
	parts = snippet(entry(`${'word '.repeat(60)}tolerance`), ['tolerance'], 60);
	assert(parts[0].text === '…' && parts[parts.length - 1].found, json(parts.map((p) => p.text.slice(0, 12))));
	// A long text with nothing found in it is its opening.
	parts = snippet(entry('y'.repeat(300)), ['tolerance'], 50);
	assert(parts.length === 2 && parts[0].text.length === 50 && parts[1].text === '…', json(parts.map((p) => p.text.length)));
	// Where a place is, in a line.
	const index = searchIndex(SMALL, 'guide');
	const row = index.find((e) => e.kind === 'row' && !e.head);
	assert(pathLine(row, 'Guide') === 'Running it › A sub-section on solvers', pathLine(row, 'Guide'));
	assert(pathLine(index.find((e) => e.kind === 'heading' && e.level === 3)) === 'Running it › A sub-section on solvers', 'a heading’s own line');
	assert(pathLine(index.find((e) => e.kind === 'text'), 'Guide') === 'Guide', 'what is under no section');
});

test('both documents are looked through whole, quickly, and every place is one the tab can go to', () => {
	const docs = { guide: src('../GUIDE.md'), internals: src('../INTERNALS.md') };
	for (const [id, text] of Object.entries(docs)) {
		const blocks = parseMarkdown(text);
		const index = searchIndex(text, id);
		const ids = new Set(blocks.filter((b) => b.type === 'heading').map((b) => b.id));
		assert(index.length > 1000, `${id}: ${index.length} places`);
		for (const e of index) {
			assert(e.block >= 0 && e.block < blocks.length && e.folded.length === e.text.length && ids.has(e.id),
				`${id}: ${json({ block: e.block, id: e.id, text: e.text.slice(0, 40) })}`);
			const b = blocks[e.block];
			if (e.kind === 'item') assert(e.part >= 0 && e.part < b.items.length, `${id}: item ${e.part} of ${b.items.length}`);
			if (e.kind === 'row' && !e.head) assert(e.part >= 0 && e.part < b.rows.length, `${id}: row ${e.part} of ${b.rows.length}`);
		}
		// Every section of the contents is a place, and is found by its own
		// name as it reads, among the first listed.
		const heads = index.filter((e) => e.kind === 'heading');
		for (const h of outline(text)) assert(heads.some((e) => e.id === h.id), `${id}: the section “${h.text}” is no place`);
		for (const h of heads.filter((_, k) => k % 7 === 0)) {
			const terms = queryTerms(`"${h.text.replace(/["“”]/g, ' ').trim()}"`);
			if (terms.length !== 1) continue;
			const got = findPlaces(index, terms, { most: 5 });
			assert(got.hits.some((e) => e.kind === 'heading' && e.id === h.id), `${id}: the section “${h.text}” is not found by its name`);
		}
		// A query is answered at once: about a millisecond each. By the processor's
		// time and not the clock's, which on a busy computer is twenty times it.
		const terms = queryTerms('tolerance solver');
		const t0 = process.cpuUsage();
		let found = 0;
		for (let k = 0; k < 200; k++) found = findPlaces(index, terms).total;
		const { user, system } = process.cpuUsage(t0);
		const took = (user + system) / 1000;
		assert(found > 0 && took < 2000, `${id}: 200 searches took ${Math.round(took)} ms`);
	}
	// A word of the one document only is found in it and not in the other.
	const g = searchIndex(docs.guide, 'guide');
	const i = searchIndex(docs.internals, 'internals');
	const only = queryTerms('"Reading it in the Help tab"');
	assert(findPlaces(g, only).total >= 1 && findPlaces(i, only).total === 0, 'a heading of the Guide found in How it works');
});

test('the tab lists what is found where the contents were, goes to a place block for block, and says its rules by an (i)', () => {
	const help = src('../src/ui/help.js');
	const css = src('../css/app.css');
	const md = src('../src/ui/markdown.js');
	// Both documents, each read and indexed once, and an answer no longer asked for dropped.
	assert(/const read = await Promise\.allSettled\(DOCS\.map\(load\)\);\n\tif \(ticket !== search\.ticket\) return;/.test(help),
		'both documents are not looked through, or a late answer is listed');
	assert(/if \(!indexes\.has\(doc\.id\)\) indexes\.set\(doc\.id, searchIndex\(read\[k\]\.value, doc\.id\)\);/.test(help), 'a document is indexed at every search');
	assert(/if \(!answer\.ok\) throw new Error\(`\$\{answer\.status\}`\);/.test(help), 'a page that is not there is kept as the document');
	// Looked for a moment after the typing stops; Enter, Shift+Enter and Esc.
	assert(/waiting = setTimeout\(\(\) => look\(host\), 140\);/.test(help), 'the list is drawn again at every letter');
	assert(/const step = ev\.shiftKey \? -1 : 1;/.test(help) && /else if \(ev\.key === 'Escape' && box\.value\) \{[\s\S]{0,200}ev\.stopPropagation\(\);/.test(help),
		'the keys');
	assert(/if \(ev\.key !== '\/' \|\| ev\.metaKey \|\| ev\.ctrlKey \|\| ev\.altKey \|\| ev\.defaultPrevented\) return;\n\t\tif \(!host\.isConnected \|\| host\.offsetParent === null\) return;/.test(help),
		'/ takes the keyboard when the tab is not on show');
	assert(/if \(on\?\.isContentEditable \|\| \['INPUT', 'TEXTAREA', 'SELECT'\]\.includes\(on\?\.tagName\)\) return;/.test(help), '/ is taken from a box being typed in');
	// The list is where the contents were, and the contents come back.
	assert(/host\.classList\.toggle\('is-searching', looking\);/.test(help)
		&& /#panel-help\.is-searching \.help-toc \{ display: none; \}/.test(css)
		&& /#panel-help\.is-searching \.help-results \{ display: flex; \}/.test(css), 'the list is not in the contents’ place');
	assert(/role: 'status'/.test(help) && /'Nothing in the Help has that\.'/.test(help), 'what was found is not said');
	// A place is the article's child of the same number: the tab draws one
	// element a block, and nothing else into the article.
	const render = /export function renderMarkdown\(source\) \{([\s\S]*?)\n\}/.exec(md)?.[1] ?? '';
	const branches = render.split(/\n\t\t(?:if|\} else if) \(block\.type === /).slice(1);
	assert(branches.length === 6, `${branches.length} kinds of block are drawn`);
	for (const b of branches) {
		const appended = (b.match(/frag\.append\(/g) ?? []).length;
		// A fence is one of two things, by an if and its else.
		assert(appended === 1 || (appended === 2 && /if \(drawn\) frag\.append\(drawn\);\n\t\t\telse frag\.append\(/.test(b)),
			`a block is drawn as ${appended} elements: ${b.slice(0, 40)}`);
	}
	assert(/const block = body\.children\[hit\.block\];/.test(help)
		&& /at = \(hit\.head \? table\?\.tHead\?\.rows\[0\] : table\?\.tBodies\[0\]\?\.rows\[hit\.part\]\) \?\? block;/.test(help), 'a place is looked for by other than its number');
	assert(/return hit\.id \? body\.querySelector\(`#\$\{CSS\.escape\(hit\.id\)\}`\) : at;/.test(help), 'a place not found has no section to arrive at');
	// The marks are taken off, and the text put together again.
	assert(/mark\.replaceWith\(\.\.\.mark\.childNodes\);\n\t\tparent\.normalize\(\);/.test(help), 'the marks are left in the text');
	assert(/\.help-hit mark,\n\.help-doc mark\.help-mark \{/.test(css), 'a word found is not marked');
	// No tooltip on the box: an (i) to its right, with a link that lands.
	assert(/const about = infoButton\('panel:help', \(\) => panelTopic\('help'\)\);/.test(help)
		&& /el\('div', \{ className: 'help-head' \}, picker, box, about, blurb,/.test(help), 'the box has no (i) to its right');
	const box = /const box = el\('input', \{([\s\S]*?)\}\);/.exec(help)?.[1] ?? '';
	assert(box.includes("type: 'search'") && !/\btitle:/.test(box), 'the box has a tooltip');
	const topic = panelTopic('help');
	const ids = new Set(parseMarkdown(src('../GUIDE.md')).filter((b) => b.type === 'heading').map((b) => b.id));
	assert(topic?.title && topic.lead && ids.has(slug(topic.more)), `the (i) reads on at ${json(topic?.more)}, which is no heading of the Guide`);
	const said = json(topic);
	for (const key of ['Enter', 'Shift+Enter', 'Esc', '**/**', 'quotes']) assert(said.includes(key), `the (i) does not say ${key}`);
});

test('header: a model’s name and its description share one row, and the description gives way first', () => {
	// Without its comments, which are between the parts.
	const html = src('../index.html').replace(/<!--[\s\S]*?-->/g, '');
	const css = src('../css/app.css');
	assert(/<span class="brand">\s*<span class="brand-name">\s*<img class="brand-mark"[^>]*>\s*<b id="title">[^<]*<\/b>\s*<\/span>\s*<span class="brand-about"><span id="subtitle"><\/span><\/span>\s*<\/span>/.test(html),
		'the name and the description are not two groups of the brand');
	const rule = (sel) => new RegExp(`(?:^|\\n)${sel.replace(/[.#>]/g, '\\$&')} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
	// One row's height, wrapping, with what wraps cut off: the description
	// drops out whole where it has not its least width.
	const brand = rule('.brand');
	assert(/flex-wrap: wrap;/.test(brand) && /height: 26px;/.test(brand) && /overflow: hidden;/.test(brand) && /min-width: 0;/.test(brand), brand);
	const about = rule('.brand-about');
	assert(/min-width: 14ch;/.test(about) && /height: 26px;/.test(about), about);
	const name = rule('.brand-name');
	assert(/flex: 0 1 auto;/.test(name) && /min-width: 0;/.test(name), name);
	// The spacer gives its room to the brand.
	assert(/\.brand ~ \.spacer \{ flex: none; \}/.test(css), 'the spacer still takes the room');
});

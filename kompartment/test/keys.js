/**
 * The Guide's one list of the keys (../GUIDE.md, "The keys") against the code
 * that answers to them, and three things beside it: the sets of the bar over
 * the diagram (../src/ui/canvasbar.js, ../css/app.css), Copy on the Generated
 * code tab (../index.html, ../src/ui/app.js), and the numbers the bundled
 * examples are written with (../examples).
 *
 *   node test/run.js "the keys"      the part the suite runs
 *
 * The list is held to the code both ways. Each place of the list names the
 * files whose key handlers are that place's (PLACES below): every key a place
 * lists has to be one that one of its files tests for, and every key a file
 * tests for has to be listed at one of the file's places. Which keys a file
 * tests for is read off its text (keysTested), in the handful of ways this
 * code writes the test; a file that listens for keys and is read as testing
 * for none fails, so that a way of writing it this does not know is not passed
 * over in silence. Modifiers are not compared: a place lists ⌘D and its file
 * tests for the letter.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { parseMarkdown, headingId } from '../src/ui/markdown.js';
import { panelTopic } from '../src/ui/panelinfo.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`the keys: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

// --- the list as the Guide has it ---------------------------------------------

/** What a key is called in the list, and what a key event calls it. */
const NAMED = {
	'←': 'ArrowLeft', '→': 'ArrowRight', '↑': 'ArrowUp', '↓': 'ArrowDown',
	Enter: 'Enter', Esc: 'Escape', Space: ' ', Tab: 'Tab', Home: 'Home', End: 'End',
	'Page Up': 'PageUp', 'Page Down': 'PageDown', Del: 'Delete', Backspace: 'Backspace',
	'+': '+', '−': '-', 0: '0', '/': '/', '*': '*',
};
const HELD = { '⌘': 'mod', '⇧': 'shift', '⌥': 'alt', 'Ctrl+': 'ctrl', 'Shift+': 'shift', 'Alt+': 'alt' };

/**
 * A key as the list writes it -- `⇧⌘S`, `Alt+↑`, `Page Up`, `Del` -- as the
 * key an event names, with what is held. A letter is a key only with
 * something held. Null for what is no key.
 *
 * @param {string} written
 * @returns {{ key: string, held: string[] } | null}
 */
export function readKey(written) {
	let rest = written;
	const held = [];
	for (;;) {
		const m = /^(⌘|⇧|⌥|Ctrl\+|Shift\+|Alt\+)/.exec(rest);
		if (!m || rest === m[1]) break;
		held.push(HELD[m[1]]);
		rest = rest.slice(m[1].length);
	}
	if (Object.hasOwn(NAMED, rest)) return { key: NAMED[rest], held };
	if (/^[A-Z]$/.test(rest) && held.length) return { key: rest.toLowerCase(), held };
	return null;
}

/**
 * The list's places: a line in bold, and the table under it.
 *
 * @param {string} guide
 * @returns {{ text: string, places: { name: string, line: string, rows: string[][], keys: Set<string>, written: string[], odd: string[] }[] }}
 */
export function keyList(guide) {
	const from = guide.indexOf('\n## The keys\n');
	if (from < 0) return { text: '', places: [] };
	const to = guide.indexOf('\n## ', from + 4);
	const text = guide.slice(from + 1, to < 0 ? guide.length : to);
	const lines = text.split('\n');
	const places = [];
	for (let i = 0; i < lines.length; i++) {
		const m = /^\*\*([^*]+)\*\*/.exec(lines[i]);
		if (!m || lines[i].startsWith('|')) continue;
		const place = { name: m[1], line: lines[i], rows: [], keys: new Set(), written: [], odd: [] };
		let at = i + 1;
		while (at < lines.length && !lines[at].trim()) at++;
		place.head = [lines[at] ?? '', lines[at + 1] ?? ''];
		for (at += 2; at < lines.length && lines[at].startsWith('|'); at++) {
			const cells = lines[at].split('|').slice(1, -1).map((c) => c.trim());
			place.rows.push(cells);
			// A key is a span in bold, in either column, or in the first a span
			// of code: the two keys Markdown would read as its own marks.
			const spans = [...lines[at].matchAll(/\*\*([^*]+)\*\*/g)].map((s) => s[1]);
			for (const s of cells[0].matchAll(/`([^`]+)`/g)) spans.push(s[1]);
			for (const s of spans) {
				const key = readKey(s);
				if (!key) { place.odd.push(s); continue; }
				place.keys.add(key.key);
				place.written.push(s);
			}
		}
		places.push(place);
		i = at - 1;
	}
	return { text, places };
}

// --- the keys a file tests for --------------------------------------------------

/** The names two key events give one key, as the one the list goes by. */
const SAME = { Spacebar: ' ', '=': '+', _: '-' };
const asListed = (key) => {
	const k = Object.hasOwn(SAME, key) ? SAME[key] : key;
	return /^[A-Z]$/.test(k) ? k.toLowerCase() : k;
};

/**
 * The text from `at` to the end of the block the line at `at` is in, or, for
 * a statement with a block of its own (`own`), to the end of that.
 */
function blockFrom(text, at, own = false) {
	const start = text.lastIndexOf('\n', at) + 1;
	const tabs = /^\t*/.exec(text.slice(start))[0].length - (own ? 0 : 1);
	if (tabs < 0) return text.slice(at);
	const end = text.indexOf(`\n${'\t'.repeat(tabs)}}`, at);
	return text.slice(at, end < 0 ? text.length : end);
}

/**
 * The keys a file's handlers test for, by the ways this code writes it:
 *
 *   ev.key === 'Enter'            e.key !== 'Escape'
 *   ev.key.toLowerCase() === 'a'  ['s', 'z'].includes(e.key.toLowerCase())
 *   const k = ev.key; … k === 'Delete'          (to the end of the block)
 *   switch (e.key) { case 'Home': … }           (to the end of the switch)
 *   { ArrowLeft: …, ArrowRight: … }[ev.key]     and a named table, NUDGE[ev.key],
 *                                               made bare or with no prototype
 *   ev.code === 'KeyC'
 *
 * @param {string} text  a file's source
 * @returns {Set<string>}
 */
export function keysTested(text) {
	const out = new Set();
	const add = (k) => out.add(asListed(k));
	const EV = '(?:ev|e|event)';
	for (const m of text.matchAll(new RegExp(`\\b${EV}\\.key(?:\\.toLowerCase\\(\\))?\\s*[!=]==\\s*'([^']+)'`, 'g'))) add(m[1]);
	for (const m of text.matchAll(new RegExp(`\\[((?:'[^']+',?\\s*)+)\\]\\.includes\\(${EV}\\.key(?:\\.toLowerCase\\(\\))?\\)`, 'g'))) {
		for (const q of m[1].matchAll(/'([^']+)'/g)) add(q[1]);
	}
	for (const m of text.matchAll(new RegExp(`\\bconst (\\w+) = ${EV}\\.key(?:\\.toLowerCase\\(\\))?;`, 'g'))) {
		const block = blockFrom(text, m.index);
		for (const c of block.matchAll(new RegExp(`\\b${m[1]} [!=]== '([^']+)'`, 'g'))) add(c[1]);
		for (const t of block.matchAll(new RegExp(`\\{([^{}]*)\\}\\[${m[1]}\\]`, 'g'))) {
			for (const k of t[1].matchAll(/(\w+):/g)) add(k[1]);
		}
	}
	for (const m of text.matchAll(new RegExp(`\\bswitch \\(${EV}\\.key\\) \\{`, 'g'))) {
		for (const c of blockFrom(text, m.index, true).matchAll(/\bcase '([^']+)':/g)) add(c[1]);
	}
	for (const m of text.matchAll(new RegExp(`\\{([^{}]*)\\}\\[${EV}\\.key\\]`, 'g'))) {
		for (const k of m[1].matchAll(/(\w+):/g)) add(k[1]);
	}
	for (const m of text.matchAll(new RegExp(`\\b([A-Z_]+)\\[${EV}\\.key\\]`, 'g'))) {
		const table = new RegExp(`\\bconst ${m[1]} = (?:Object\\.assign\\(Object\\.create\\(null\\), )?\\{([^{}]*)\\}`).exec(text);
		for (const k of (table?.[1] ?? '').matchAll(/(\w+):/g)) add(k[1]);
	}
	for (const m of text.matchAll(new RegExp(`\\b${EV}\\.code === 'Key([A-Z])'`, 'g'))) add(m[1]);
	return out;
}

/**
 * Whose handlers each place's are. A file is named at every place it has a
 * handler for; app.js, which wires the page, is at most of them.
 */
const PLACES = {
	Anywhere: ['app.js', 'parts.js', 'keyboard.js', 'carry.js', 'importblocks.js'],
	'The command box': ['commandbox.js', 'modal.js'],
	'The tabs along the top': ['app.js'],
	'The diagram': ['graph.js'],
	'The bar over the diagram': ['canvasbar.js'],
	'A menu': ['menu.js'],
	'The tree of blocks': ['tree.js', 'app.js'],
	'The Information view': ['mathview.js'],
	'An equation, and a box with a list of suggestions': ['complete.js', 'equationbox.js'],
	'The edges of the panels': ['app.js'],
	'The transfer grid': ['matrix.js', 'carry.js'],
	'Index lists': ['indexlists.js', 'chaingraph.js', 'carry.js'],
	'The Inputs tab': ['inputstable.js'],
	'The Chart and the Table': ['app.js'],
	'The Help tab': ['help.js'],
	'A settings window, and an (i) panel': ['modal.js', 'infopanel.js', 'app.js', 'ask.js'],
	'A list to choose from, with a box to search in': ['pick.js'],
	'A window with two trees': ['dualtree.js'],
	'The App designer': ['appdesigner.js', 'keyboard.js'],
	'A scene being drawn': ['sceneeditor.js', 'scenespace.js'],
	'An app that is running': ['app.js', 'scenespace.js'],
};

/**
 * Files that listen for keys and test for none themselves: each hands the
 * event to a function of another file, which is where the test is read.
 */
const BY_ANOTHER = {
	'appwidgets.js': 'keyboard.js',   // enterTakes
	'sceneview.js': 'scenespace.js',  // keyedLook
};

/** Files that listen and answer to no key: what was pressed is written down, for the report of a fault. */
const ONLY_NOTED = ['faultstrip.js'];

/** Files that see a key of the browser's own through, which is none of the tool's: a Tab to a field drawn again meanwhile. */
const BROWSERS = { 'presses.js': ['Tab'] };

/**
 * Keys a file only keeps from the browser, and does nothing at: in a list to
 * choose one from, a browser takes the next row at an arrow to the side.
 */
const KEPT_FROM_IT = { 'pick.js': ['ArrowLeft', 'ArrowRight'] };

/** Every script of the page, by its name. */
function scripts() {
	const out = new Map();
	const walk = (dir) => {
		for (const entry of readdirSync(new URL(dir, import.meta.url), { withFileTypes: true })) {
			if (entry.isDirectory()) walk(`${dir}${entry.name}/`);
			else if (entry.name.endsWith('.js')) out.set(`${dir}${entry.name}`, src(`${dir}${entry.name}`));
		}
	};
	walk('../src/');
	return out;
}

test('a key as the list writes it is read as the key an event names', () => {
	const read = (w) => { const k = readKey(w); return k ? `${k.held.join('+')}${k.held.length ? ' ' : ''}${json(k.key)}` : null; };
	const cases = {
		'⌘Enter': 'mod "Enter"', '⇧⌘S': 'shift+mod "s"', '⌥⌘C': 'alt+mod "c"', '⌘Y': 'mod "y"',
		'Alt+↑': 'alt "ArrowUp"', 'Shift+Enter': 'shift "Enter"', 'Ctrl+Space': 'ctrl " "',
		'←': '"ArrowLeft"', '→': '"ArrowRight"', '↓': '"ArrowDown"', Esc: '"Escape"', Space: '" "',
		'Page Up': '"PageUp"', 'Page Down': '"PageDown"', Del: '"Delete"', Backspace: '"Backspace"',
		'+': '"+"', '−': '"-"', 0: '"0"', '/': '"/"', '*': '"*"', Home: '"Home"', Tab: '"Tab"',
	};
	for (const [written, want] of Object.entries(cases)) {
		assert(read(written) === want, `${written} is read as ${read(written)}, not ${want}`);
	}
	// What is no key: a word, a letter with nothing held, a modifier alone.
	for (const no of ['Run', 'S', 'a', '⌘', '⇧', 'Alt', 'Enter key', '⌘Enter ', 'F13', '']) {
		assert(readKey(no) === null, `${json(no)} is read as a key: ${json(readKey(no))}`);
	}
});

test('the keys a file tests for are read off each way this code writes it', () => {
	const of = (text) => [...keysTested(text)].sort().join(' ');
	const cases = [
		["if (ev.key === 'Enter') go();", 'Enter'],
		["if (e.key !== 'Escape' || !d.moving) return;", 'Escape'],
		["if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') all();", 'a'],
		["if (mod && ['s', 'z', 'y'].includes(e.key.toLowerCase())) e.preventDefault();", 's y z'],
		["if (ev.key === 'a' || ev.key === 'A') all();", 'a'],
		["if (ev.key === ' ' || ev.key === 'Spacebar') open();", ' '],
		["if (ev.key === '+' || ev.key === '=') nearer(); if (ev.key === '-' || ev.key === '_') further();", '+ -'],
		["\tfn(ev) {\n\t\tconst k = ev.key;\n\t\tif (k === 'Delete' || k === 'Backspace') drop();\n\t\tconst d = { ArrowLeft: [-1, 0], ArrowUp: [0, -1] }[k];\n\t}\n\tother() {\n\t\tif (k === 'Tab') no();\n\t}\n",
			'ArrowLeft ArrowUp Backspace Delete'],
		["\t\tconst key = e.key.toLowerCase();\n\t\tif (key !== 'z' && key !== 'y') return;\n\t});\n\tif (key === 'solver') x();\n", 'y z'],
		["\t\tswitch (e.key) {\n\t\t\tcase 'Home': go(0); break;\n\t\t\tcase ' ':\n\t\t\tcase '*': all(); break;\n\t\t}\n\t\tswitch (kind) {\n\t\t\tcase 'End': no();\n\t\t}\n", '  * Home'],
		["const step = { ArrowRight: 1, ArrowLeft: -1, Home: -at, End: n - 1 - at }[ev.key];", 'ArrowLeft ArrowRight End Home'],
		["const NUDGE = { ArrowLeft: [-1, 0], ArrowDown: [0, 1] };\nif (!mod && NUDGE[ev.key] && n) move(NUDGE[ev.key]);", 'ArrowDown ArrowLeft'],
		["const NUDGE = Object.assign(Object.create(null), {\n\tArrowUp: [0, -1],\n\tArrowRight: [1, 0],\n});\nif (NUDGE[ev.key]) move();", 'ArrowRight ArrowUp'],
		["if (mod && ev.altKey && (ev.code === 'KeyC' || ev.code === 'KeyV')) format();", 'c v'],
		// What is no test of a key: another thing called key, a key of a model.
		["if (state.points?.key === key) return; if (f.key === 'enabled') on(); const key = 'x'; if (key === 'w') wide();", ''],
	];
	for (const [text, want] of cases) assert(of(text) === want, `${json(text)}: ${json(of(text))}, not ${json(want)}`);
});

test('the Guide has every key in one list, place by place, and each key listed is one its place’s code tests for', () => {
	const guide = src('../GUIDE.md');
	const { text, places } = keyList(guide);
	assert(text.startsWith('## The keys\n'), 'the Guide has no section called The keys');
	const all = scripts();
	const tested = new Map(Object.values(PLACES).flat().map((f) => [f, keysTested(all.get(`../src/ui/${f}`) ?? '')]));

	assert(json(places.map((p) => p.name)) === json(Object.keys(PLACES)),
		`the list's places are not the ones this test knows the files of: ${json(places.map((p) => p.name))}`);
	for (const p of places) {
		assert(p.head[0] === '| Key | What it does |' && p.head[1] === '|---|---|', `${p.name}: no table of keys under it`);
		assert(p.rows.length >= 1 && p.rows.every((r) => r.length === 2 && r[1].length > 12), `${p.name}: a row without a key or without what it does`);
		assert(!p.odd.length, `${p.name}: in bold but no key: ${json(p.odd)}`);
		for (const [k, row] of p.rows.entries()) {
			assert(/^(\*\*[^*]+\*\*|`[^`]+`)(, (\*\*[^*]+\*\*|`[^`]+`))*$/.test(row[0]), `${p.name}, row ${k + 1}: its first column is not keys alone: ${row[0]}`);
		}
		for (const key of p.keys) {
			const where = PLACES[p.name].filter((f) => tested.get(f).has(key));
			assert(where.length, `${p.name} lists ${json(key)}, which none of ${PLACES[p.name].join(', ')} tests for`);
		}
	}
	// The same key twice at one place would be two answers to one press.
	for (const p of places) {
		const first = p.rows.flatMap((r) => [...r[0].matchAll(/\*\*([^*]+)\*\*|`([^`]+)`/g)].map((m) => m[1] ?? m[2]));
		const twice = first.filter((k, i) => first.indexOf(k) !== i);
		// Backspace is two keys' worth in a scene: it takes back a corner of an
		// outline being drawn, and removes what is selected.
		assert(!twice.filter((k) => !(p.name === 'A scene being drawn' && k === 'Backspace')).length, `${p.name}: listed twice: ${json(twice)}`);
	}
	// What is held is said before the tables, in the signs the tables use.
	const lead = text.slice(0, text.indexOf('\n**Anywhere**'));
	for (const sign of ['**⌘**', 'Ctrl', '**⇧**', '**Alt**', '**⌥**']) assert(lead.includes(sign), `the list does not say what ${sign} is`);
	const used = new Set(places.flatMap((p) => p.written.flatMap((w) => [...w.matchAll(/⌘|⇧|⌥|Ctrl\+|Shift\+|Alt\+/g)].map((m) => m[0]))));
	assert(json([...used].sort()) === json(['Alt+', 'Ctrl+', 'Shift+', '⇧', '⌘', '⌥'].sort()), `what is held, as the tables write it: ${json([...used].sort())}`);
});

test('every key the code tests for is in the list, at a place its file belongs to', () => {
	const { places } = keyList(src('../GUIDE.md'));
	const listed = new Map(places.map((p) => [p.name, p.keys]));
	const placesOf = new Map();
	for (const [place, files] of Object.entries(PLACES)) for (const f of files) placesOf.set(f, [...(placesOf.get(f) ?? []), place]);

	const all = scripts();
	assert(all.size > 150, `only ${all.size} scripts were read`);
	const missing = [];
	for (const [path, text] of all) {
		const name = path.replace('../src/ui/', '');
		const keys = keysTested(text);
		const listens = /'keydown'/.test(text);
		if (BROWSERS[name]) {
			// What it does refuse is no key: the selecting that Safari begins in a drag.
			const rest = text.replace(/addEventListener\('selectstart', [^\n]*/, '');
			assert(json([...keys]) === json(BROWSERS[name]) && !/preventDefault|stopPropagation/.test(rest), `${name} does more than see ${BROWSERS[name]} through`);
			continue;
		}
		if (!keys.size) {
			// Listens, and is read as testing for nothing: a helper's, or a
			// way of writing the test that keysTested does not know.
			if (listens && !ONLY_NOTED.includes(name)) {
				assert(Object.hasOwn(BY_ANOTHER, name), `${name} listens for keys, and no key it tests for could be read`);
				assert(all.get(`../src/ui/${BY_ANOTHER[name]}`) && placesOf.has(BY_ANOTHER[name]), `${name}'s keys are said to be ${BY_ANOTHER[name]}'s, which has no place`);
			}
			continue;
		}
		assert(placesOf.has(name), `${name} tests for ${json([...keys])} and is at no place of the list`);
		const here = new Set(placesOf.get(name).flatMap((p) => [...(listed.get(p) ?? [])]));
		const still = KEPT_FROM_IT[name] ?? [];
		for (const key of keys) if (!here.has(key) && !still.includes(key)) missing.push(`${name}: ${json(key)}`);
		for (const key of still) {
			const lines = text.split('\n').filter((line) => line.includes(`'${key}'`));
			assert(lines.length && lines.every((line) => /\) ev\.preventDefault\(\);$/.test(line)), `${name} does more at ${key} than keep it from the browser`);
		}
	}
	assert(!missing.length, `tested for in the code and not in the list at the file's places: ${missing.join('; ')}`);
	for (const name of placesOf.keys()) assert(all.has(`../src/ui/${name}`), `${name} is given a place and is no file`);
	for (const name of ONLY_NOTED) {
		const text = all.get(`../src/ui/${name}`) ?? '';
		assert(/'keydown'/.test(text) && !/preventDefault|stopPropagation/.test(text), `${name} is said to answer to no key, and does something about one`);
	}
	for (const name of Object.keys(BY_ANOTHER)) {
		assert(/'keydown'/.test(all.get(`../src/ui/${name}`) ?? '') && !keysTested(all.get(`../src/ui/${name}`)).size,
			`${name} is said to leave its keys to another file, and does not`);
	}
});

/**
 * Files that answer to Enter with ⌘ or Ctrl held themselves, each with what it
 * does then. Everywhere else it is the page's, and runs the model, or the
 * window's, and presses its main button.
 */
const RUN_KEY_TAKEN = {
	'app.js': 'runs the model',
	'modal.js': 'presses the main button of a window that is to be answered',
	'ask.js': 'is the answer, from a box of several lines as well',
	'commandbox.js': 'does what the row marked says, as Enter does',
	'sceneeditor.js': 'closes an outline being drawn, and leaves the rest to the page',
	'faultstrip.js': 'is written down, for the report of a fault',
};

/** Each place in a file where a handler of keys tests for Enter, with the handler's text up to there. */
function entersIn(text) {
	const code = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/^\s*\/\/.*$/gm, (c) => ' '.repeat(c.length));
	const out = [];
	for (const m of code.matchAll(/(?:=== |!== |case )'Enter'|\bEnter: /g)) {
		// A handler begins at its listener, or is a function given the event.
		const before = code.slice(0, m.index);
		const from = Math.max(...[...before.matchAll(/'keydown', \(\w+\) =>|\b(?:function \w+|_\w+|const \w+ =) ?\((?:ev|e)\b[^)]*\)/g)].map((s) => s.index), -1);
		const line = code.indexOf('\n', m.index);
		out.push({ line: before.split('\n').length, from, text: from < 0 ? '' : code.slice(from, line) });
	}
	return out;
}

test('Enter with ⌘ or Ctrl held is no control’s own: what answers to Enter lets it pass, for the model to be run or the window answered', () => {
	const cases = [
		["\tbox.addEventListener('keydown', (ev) => {\n\t\tif (ev.key === 'Enter') go();\n\t});", false],
		["\tbox.addEventListener('keydown', (ev) => {\n\t\tif (isRunKey(ev)) return;\n\t\tif (ev.key === 'Enter') go();\n\t});", true],
		["\tbox.addEventListener('keydown', (ev) => { if (isRunKey(ev)) return; });\n\tlist.addEventListener('keydown', (e) => {\n\t\tswitch (e.key) {\n\t\t\tcase 'Enter': go(); break;\n\t\t}\n\t});", false],
		["function onKey(ev) {\n\tif (ev.metaKey || ev.ctrlKey) return;\n\tconst by = { Enter: 1, ArrowUp: -1 }[ev.key];\n}", true],
	];
	const passes = (at) => at.from >= 0 && /isRunKey\(|metaKey|!mod\b/.test(at.text);
	for (const [text, want] of cases) {
		const found = entersIn(text);
		assert(found.length === 1 && passes(found[0]) === want, `${json(text)} is read as ${json(found)}`);
	}
	let seen = 0;
	const wrong = [];
	for (const [path, text] of scripts()) {
		const name = path.replace('../src/ui/', '');
		const at = entersIn(text);
		if (Object.hasOwn(RUN_KEY_TAKEN, name)) {
			assert(at.length || name === 'faultstrip.js', `${name} is said to take the key, and tests for no Enter`);
			continue;
		}
		for (const each of at) {
			seen += 1;
			if (!passes(each)) wrong.push(`${name}:${each.line}`);
		}
	}
	assert(seen >= 14, `only ${seen} handlers of Enter were found`);
	assert(!wrong.length, `answer to Enter with ⌘ or Ctrl held as to Enter alone: ${wrong.join(', ')}`);
	// The page's own is not behind a window that has to be answered: whatever a
	// control of the window makes of the key, the model behind it is not run.
	const page = src('../src/ui/app.js');
	assert(/if \(\(e\.metaKey \|\| e\.ctrlKey\) && e\.key === 'Enter'\) \{\s*e\.preventDefault\(\);[\s\S]{0,240}?if \(!pageIsHeld\(\)\) runNow\(\);/.test(page),
		'the key runs the model behind a window');
	assert(/if \(mod && e\.key === 'Enter'\) \{\s*e\.preventDefault\(\);\s*if \(pageIsHeld\(\)\) return;/.test(page), 'the key runs an app behind a window');
});

test('the list’s links go somewhere, the Guide and the menus point at keys it has, and the box for a shape’s words keeps its own', () => {
	const guide = src('../GUIDE.md');
	const { text, places } = keyList(guide);
	const ids = new Set(parseMarkdown(guide).filter((b) => b.type === 'heading').map((b) => b.id));
	const links = [...text.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1]);
	assert(links.length >= 9, `the list has ${links.length} links to the sections that say more`);
	for (const id of links) assert(ids.has(id), `the list links to #${id}, which is no heading of the Guide`);
	assert(ids.has(headingId('The keys')), 'The keys is not a heading a link can go to');
	assert(/Every key the application answers to is in one list, \[The keys\]\(#the-keys\)\./.test(guide.replace(/\n/g, ' ')),
		'the section on the diagram’s keyboard does not point at the list');
	// The Help tab's contents take headings of two levels: the list is one.
	assert(/\n## The keys\n/.test(guide) && guide.indexOf('\n## The keys\n') < guide.indexOf('\n## Settings windows\n'), 'the list is not where the settings windows are led up to');

	// A key a menu shows beside an item is one the list has for that place.
	const byFile = { 'graph.js': 'The diagram', 'appdesigner.js': 'The App designer' };
	let hints = 0;
	for (const [file, place] of Object.entries(byFile)) {
		const keys = places.find((p) => p.name === place);
		for (const m of src(`../src/ui/${file}`).matchAll(/\bhint: '((?:\\u[0-9a-f]{4}|[⌘⇧⌥])+[A-Z])'/g)) {
			const written = m[1].replace(/\\u([0-9a-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
			hints++;
			assert(keys.written.includes(written), `${file} shows ${written} in a menu, which the list does not have under ${place}`);
		}
	}
	assert(hints >= 7, `only ${hints} keys shown in menus were found`);

	// Ctrl or ⌘ with Enter in the box for a shape's words sets them, and is
	// kept from the page, whose own it is everywhere else: left to go on, the
	// words are set and the model run as well. That a question keeps it is in
	// ./asking.js; that this box is such a question of several lines, here.
	const app = src('../src/ui/app.js');
	assert(/onAskLabel: \(initial, take\) => askFor\(\{[\s\S]{0,260}?fields: \[\{ key: 'text', label: 'Label', value: initial, lines: \d/.test(app),
		'the box for a shape’s words is no question of several lines');
	// The page's own does not ask whether another handler has had the key:
	// that is what lets it run the model from a box whose Enter is taken.
	const page = /window\.addEventListener\('keydown', \(e\) => \{\n([\s\S]*?)\n\t\}\);/.exec(app)?.[1] ?? '';
	assert(/if \(\(e\.metaKey \|\| e\.ctrlKey\) && e\.key === 'Enter'\) \{/.test(page) && !/defaultPrevented/.test(page),
		'the page’s own key handler is not the one this was written against');
});

// --- the bar over the diagram: its sets ------------------------------------------

/** A rule's declarations, by its selector as the stylesheet writes it. */
function rule(css, selector) {
	const at = css.indexOf(`\n${selector} {\n`);
	return at < 0 ? '' : css.slice(at, css.indexOf('\n}', at) + 1);
}

test('the bar over the diagram is five sets that go to the next row whole, with its (i) and its × at the end of the first', () => {
	const bar = src('../src/ui/canvasbar.js');
	const css = src('../css/app.css');

	// The sets, in the order the keyboard goes along them, and the two at the end.
	const built = /this\.el\.append\(\n\t+el\('div', \{ className: 'canvas-bar-sets' \},\n([\s\S]*?)\n\t+\),\n\t+el\('div', \{ className: 'canvas-bar-end' \}, about, close\),\n\t+\);/.exec(bar)?.[1] ?? '';
	const sets = [...built.matchAll(/\bset\('([^']+)',/g)].map((m) => m[1]);
	assert(json(sets) === json(['Add', 'Arrange', 'Show', 'Zoom', 'Canvas']), `the bar's sets: ${json(sets)}`);
	assert(/const set = \(label, \.\.\.kids\) => el\('div', \{ className: 'canvas-bar-set', role: 'group', 'aria-label': label \}, \.\.\.kids\);/.test(bar),
		'a set is not a group with its name');
	assert(/set\('Show', show, this\.run\),\n\t+set\('Zoom', zoomOut, this\.level, zoomIn, fit\),\n\t+set\('Canvas', this\.grid, this\.snap, canvas, picture\),/.test(built),
		'the sets after Arrange are not what they were');
	assert(/set\('Add',\n\t+el\('span', \{ className: 'canvas-bar-what' \}, 'Add'\),\n\t+\.\.\.blocks, this\.inflow, this\.more, this\.system, shape,\n\t+\),/.test(built), 'the Add set');
	// No separator of the bar's own making: a line is a set's, drawn by the stylesheet.
	assert(!/tb-sep/.test(bar) && !/\.canvas-bar \.tb-sep/.test(css), 'the bar still has separators between its buttons');

	// The bar wraps upwards, so that what cannot share the first row with the
	// (i) and the × goes under them and not they under it.
	const box = rule(css, '.canvas-bar');
	assert(/\tdisplay: flex;\n\tflex-wrap: wrap-reverse;\n/.test(box) && !/\bgap:/.test(box), 'the bar does not wrap upwards');
	const all = rule(css, '.canvas-bar-sets');
	assert(/\tflex: 1 1 var\(--canvas-bar-least\);\n\tflex-wrap: wrap;\n/.test(all) && /\tmin-width: 0;\n/.test(all), 'the sets do not wrap a set at a time in the room the bar has');
	const one = rule(css, '.canvas-bar-set');
	assert(/\tposition: relative;\n\tdisplay: flex;\n\tflex-wrap: wrap;\n/.test(one), 'a set is not one piece of the row');
	const end = rule(css, '.canvas-bar-end');
	assert(/\tflex: none;\n/.test(end) && /\talign-self: flex-end;\n/.test(end) && /\tmargin-left: auto;\n/.test(end), 'the (i) and the × are not kept at the end of the first row');

	// The line between two sets is the later one's, in the gap before it; the
	// box of the sets cuts off what is before its edge, which is where the
	// line of a row's first set is, and no further out than a focus ring.
	const px = (text, name) => Number(new RegExp(`\\t${name}: (-?\\d+)px;`).exec(text)?.[1]);
	const line = rule(css, '.canvas-bar-set::before');
	const gap = Number(/\tgap: 2px (\d+)px;\n/.exec(all)?.[1]);
	const pad = Number(/\tpadding: 0 (\d+)px;\n/.exec(all)?.[1]);
	const out = Number(/\tmargin: 0 -(\d+)px;\n/.exec(all)?.[1]);
	assert(px(line, 'left') < 0 && px(line, 'width') === 1 && /\tbackground: var\(--border\);\n/.test(line), 'a set has no line before it');
	assert(-px(line, 'left') < gap && gap + px(line, 'left') >= 4, `the line is not inside the gap between two sets: ${px(line, 'left')} in ${gap}`);
	assert(/\toverflow-x: clip;\n/.test(all) && pad === out && pad < -px(line, 'left') && pad >= 3,
		`the line before a row's first set is not cut off, or a focus ring is: ${pad} px of room, the line at ${px(line, 'left')}`);
	assert(px(end, 'padding-left') === gap && !/canvas-bar-end::before/.test(css), 'the (i) and the × are not a gap from the sets, or have a line before them');
	// The least the sets are given beside the two: the widest set and the box's room.
	assert(/\n\.canvas-bar \{\n\t--canvas-bar-least: \d+px;\n\}/.test(css), 'the least width of the sets is not said');

	// Said where the bar is read about.
	const topic = json(panelTopic('canvasbar'));
	assert(/narrower than the bar, its sets of buttons go to a second row, each whole/.test(topic), 'the bar’s (i) does not say what it does over a narrow diagram');
	assert(/each of its five sets of buttons goes to the next row whole/.test(src('../GUIDE.md').replace(/\n/g, ' ')), 'the Guide does not say it');
});

// --- Copy, on the Generated code tab --------------------------------------------

test('the Generated code tab has a Copy for the code, grey with no code and away beside the Jacobian', () => {
	const html = src('../index.html');
	const app = src('../src/ui/app.js');
	const fn = (name) => new RegExp(`\\nfunction ${name}\\(.*\\) \\{\\n([\\s\\S]*?)\\n\\}\\n`).exec(app)?.[1] ?? '';

	// In the row of the two views, after them, off until there is code.
	const row = /<div class="toolbar code-views"[^>]*>([\s\S]*?)<span class="spacer">/.exec(html)?.[1] ?? '';
	assert(/data-codeview="jacobian"[\s\S]*<button class="ghost" id="codecopy" type="button" disabled>Copy<\/button>/.test(row), 'no Copy beside the two views');
	assert(!/id="codecopy"[^>]*title=/.test(html), 'Copy has a tooltip');
	assert(/\$\('#codecopy'\)\.addEventListener\('click', copyGeneratedCode\);/.test(app), 'Copy is not wired');

	// One function says what the view shows and whether it is code; the box
	// and Copy both ask it.
	const made = fn('generatedCode');
	assert((made.match(/code: false,/g) ?? []).length === 2 && /return \{ code: true, text: parts\.join\('\\n'\) \};/.test(made),
		'what the view shows does not say whether it is code');
	assert(/\$\('#codeview'\)\.textContent = generatedCode\(\)\.text;\n\tsyncCodeCopy\(\);/.test(fn('renderCode')), 'the box does not show what Copy copies');
	const copy = fn('copyGeneratedCode');
	assert(/const made = generatedCode\(\);\n\tif \(!made\.code\) \{\n\t\tflash\('There is no generated code to copy yet: run the model in the browser first\.', 'warn'\);\n\t\treturn;\n\t\}\n\tcopyText\(made\.text, 'the generated code'\);/.test(copy),
		'Copy does not copy the code, or copies the sentence that says there is none');
	// Grey without code, and not there in the other view: asked without
	// putting the code together.
	const sync = fn('syncCodeCopy');
	assert(/copy\.hidden = generated\.view !== 'code';\n\tcopy\.disabled = !state\.results\?\.generatedSource;/.test(sync) && !/generatedCode\(/.test(sync),
		'Copy is not grey without code and away beside the Jacobian');
	assert(/\$\('#jacview'\)\.hidden = generated\.view !== 'jacobian';\n\tsyncCodeCopy\(\);/.test(fn('showGeneratedView')), 'a change of view leaves Copy as it was');
	// Said how many lines, so that all of it is known to have gone.
	assert(/ — all \$\{many\.toLocaleString\(\)\} lines\.`;/.test(app) && (app.match(/flash\(`Copied \$\{what\}\$\{lines\}`, 'info'\);/g) ?? []).length === 2, 'what was copied is not said');
	assert(/\*\*Copy\*\*, beside the two views, puts all of that code on the clipboard/.test(src('../GUIDE.md')), 'the Guide’s row for the tab does not have Copy');
});

// --- the examples' numbers --------------------------------------------------------

/**
 * A number written with the noise of an addition or a multiplication in its
 * last digits -- 1.0000000000000002e-06 for 1e-06 -- which is what a file
 * shows when it was written by a program that had worked the number out. A
 * number of seventeen digits that is a round one to fifteen.
 */
function noisy(literal) {
	const digits = literal.replace(/[eE].*$/, '').replace(/[-+.]/g, '').replace(/^0+/, '');
	if (digits.length < 16) return false;
	const value = Number(literal);
	const round = Number(value.toPrecision(15));
	if (round === value) return false;
	const kept = round.toExponential().replace(/e.*$/, '').replace(/[-.]/g, '');
	return kept.length <= 12;
}

test('no number of a bundled example is written with floating-point noise in its last digits', () => {
	assert(noisy('1.0000000000000002e-06') && noisy('2.0000000000000003e-06') && noisy('3.9999999999999996e-05') && noisy('0.30000000000000004'),
		'a number with noise in it is not told');
	for (const fine of ['1e-06', '4e-05', '100000000000.0', '0.1', '3.141592653589793', '0.6931471805599453', '1.2345678901234567', '6.02214076e+23', '86400', '0.3333333333333333']) {
		assert(!noisy(fine), `${fine} is taken for noise`);
	}
	const dir = new URL('../examples/', import.meta.url);
	const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
	assert(files.length >= 20, `only ${files.length} examples`);
	const found = [];
	for (const f of files) {
		const text = readFileSync(new URL(f, dir), 'utf8');
		// Numbers as the file writes them, outside its strings.
		const bare = text.replace(/"(?:[^"\\]|\\.)*"/g, '""');
		for (const m of bare.matchAll(/-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g)) if (noisy(m[0])) found.push(`${f}: ${m[0]}`);
	}
	assert(!found.length, `written with noise in their last digits: ${found.join(', ')}`);
});

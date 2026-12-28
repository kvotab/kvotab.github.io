/**
 * When something goes wrong that is not in the model: a mistake in the tool
 * itself (../src/ui/faults.js), and a file that has not the form of a model
 * (../src/domain/modelshape.js).
 *
 *   node test/run.js "^faults"      the part the suite runs
 *
 * What the page does with them -- the line above the tabs, the report, an edit
 * cut short and taken back, a damaged file that leaves the open model alone --
 * is in resources/tests/site/test-chrome-kompartment-faults.py.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
	aboutOf, faultLog, faultOf, faultReport, isMemory, isProgramFault, meaningOf, MOST, MOST_PRESSES, placeOf, pressName, pressTrail,
	saidOfRun, sizeOf,
} from '../src/ui/faults.js';
import { checkShape, ModelShapeError, namelessBlocks, shapeProblems, unknownKeys } from '../src/domain/modelshape.js';
import { RECORDER_KINDS } from '../src/domain/recorders.js';
import { COLLECTIONS } from '../src/domain/systems.js';
import { migrateKeys } from '../src/domain/keys.js';
import { SOLVER_IDS, SOLVER_OPTION_INFO } from '../src/ode/solvers.js';
import * as ed from '../src/domain/edit.js';
import { MAX_OUTPUT_POINTS, Project, SOLVER_NUMBERS, SOLVER_WORDS } from '../src/domain/project.js';
import { pointPairs } from '../src/domain/lookup.js';
import { parsePointsText, pointsToText, sparkPath } from '../src/ui/lookup-editor.js';
import { asRead, choiceList, plural } from '../src/ui/parts.js';
import { summarise, summariseTable } from '../src/ui/summary.js';
import { run } from '../src/sim/runner.js';
import { parse } from '../src/parser/parser.js';
import { ImportReport } from '../src/io/eco.js';
import { ExportReport } from '../src/io/ecoexport.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`faults: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
/** The message a function throws, or null. */
const said = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };

// --- the tool's own mistakes ------------------------------------------------------

/** One error as three browsers report it. */
const CHROME = Object.assign(new TypeError("Cannot read properties of undefined (reading 'name')"), {
	stack: "TypeError: Cannot read properties of undefined (reading 'name')\n    at move (https://kvotab.se/kompartment/src/ui/graph.js:120:9)\n    at https://kvotab.se/kompartment/src/ui/app.js:44:3",
});
const SAFARI = Object.assign(new TypeError('undefined is not an object'), {
	stack: 'move@https://kvotab.se/kompartment/src/ui/graph.js:120:9\n@https://kvotab.se/kompartment/src/ui/app.js:44:3',
});

test('what a browser reports is read as a fault, whichever way it comes, and what is not the tool’s is left out', () => {
	const at = 1000;
	const a = faultOf({ message: `Uncaught TypeError: ${CHROME.message}`, error: CHROME, filename: 'x', lineno: 1, colno: 2 }, at);
	assert(a.name === 'TypeError' && a.message === CHROME.message && a.stack === CHROME.stack && a.at === at, json(a));
	const b = faultOf({ reason: SAFARI }, at);
	assert(b.name === 'TypeError' && b.message === SAFARI.message && b.stack === SAFARI.stack, json(b));
	// A worker's says what and where, and has no error with it.
	const c = faultOf({ message: 'Uncaught RangeError: Invalid array length', filename: 'https://kvotab.se/w.js', lineno: 7, colno: 3 }, at);
	assert(c.name === 'RangeError' && c.message === 'Invalid array length' && c.stack === 'at https://kvotab.se/w.js:7:3', json(c));
	// A promise refused with a text, with nothing, and with an object that is no error.
	assert(faultOf({ reason: 'no such file' }).message === 'no such file' && faultOf({ reason: undefined }).message === 'no message');
	assert(faultOf({ reason: { code: 5 } }).message === 'no message' && faultOf({}).message === 'no message' && faultOf(null).name === 'Error');
	// Not the tool's: the browser about itself, a file from elsewhere, an extension, a dialog closed.
	for (const [what, ev] of Object.entries({
		'a resize loop': { message: 'ResizeObserver loop completed with undelivered notifications.' },
		'the older words for it': { message: 'ResizeObserver loop limit exceeded' },
		'a script from elsewhere': { message: 'Script error.' },
		'an extension’s script': { error: Object.assign(new TypeError('x is null'), { stack: 'at chrome-extension://abc/content.js:1:1' }), message: 'x' },
		'an extension’s, in Safari': { error: Object.assign(new TypeError('x'), { stack: 'f@safari-web-extension://1/a.js:1:1' }), message: 'x' },
		'a dialog closed': { reason: Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' }) },
	})) assert(faultOf(ev) === null, `${what} is taken for a fault`);
	// A message that quotes a whole equation is cut, and so is a stack without end.
	const long = faultOf({ error: Object.assign(new Error('x'.repeat(5000)), { stack: 'y'.repeat(50000) }) });
	assert(long.message.length < 700 && long.stack.length < 4100, `${long.message.length} and ${long.stack.length} characters`);
});

test('a program’s mistake is told from what is said about a model by the name of the error', () => {
	for (const name of ['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'InternalError']) {
		assert(isProgramFault({ name, message: 'x' }), `${name} is not taken for the program's`);
	}
	for (const name of ['BuildError', 'ParseError', 'ValidationError', 'SolverError', 'EditError', 'Engine', 'Error', 'Model file', undefined]) {
		assert(!isProgramFault({ name, message: 'x' }), `${name} is taken for the program's`);
	}
	assert(!isProgramFault() && !isProgramFault({}), 'nothing at all is a fault');
	// Raised with a name of the language's by an operation about the numbers it was given.
	assert(!isProgramFault({ name: 'RangeError', message: 'transport operation: N must be at least 1' }), 'the transport operation’s own words');
	// No error this tool raises about a model is thrown under a name of the
	// language's, but for that one: it would be put down to the tool.
	const own = [];
	const walk = (dir) => {
		for (const e of readdirSync(new URL(dir, import.meta.url), { withFileTypes: true })) {
			if (e.isDirectory()) { walk(`${dir}${e.name}/`); continue; }
			if (!e.name.endsWith('.js')) continue;
			for (const m of src(`${dir}${e.name}`).matchAll(/throw new (TypeError|RangeError|SyntaxError|ReferenceError)\(\s*(.{0,60})/g)) own.push(`${e.name}: ${m[2]}`);
		}
	};
	walk('../src/domain/'); walk('../src/sim/'); walk('../src/parser/'); walk('../src/io/'); walk('../src/worker/');
	const other = own.filter((t) => !/transport operation:/.test(t));
	assert(!other.length, `said about a model under a name of the program's: ${other.join('; ')}`);
});

test('the same fault again is counted and not listed again, and the oldest go when there are many', () => {
	const log = faultLog();
	const f = (message, at, stack = CHROME.stack) => ({ name: 'TypeError', message, stack, at });
	const first = log.add(f('a', 1));
	assert(!first.again && first.fault.times === 1, json(first));
	const second = log.add(f('a', 5));
	assert(second.again && second.fault === first.fault && second.fault.times === 2 && second.fault.at === 1 && second.fault.last === 5, json(second));
	// The same words from another place are another fault; another message from the same place as well.
	assert(!log.add(f('a', 6, 'TypeError: a\n    at other (https://kvotab.se/b.js:1:1)')).again && !log.add(f('b', 7)).again);
	assert(log.list.length === 3, `${log.list.length} listed`);
	for (let k = 0; k < MOST + 5; k++) log.add(f(`m${k}`, 10 + k));
	assert(log.list.length === MOST && log.list.at(-1).message === `m${MOST + 4}`, `${log.list.length} kept`);
	log.list.length = 0;
	assert(log.list.length === MOST, 'the list handed out is the log itself');
	log.clear();
	assert(!log.list.length);
	assert(placeOf(CHROME.stack) === 'at move (https://kvotab.se/kompartment/src/ui/graph.js:120:9)' && placeOf(SAFARI.stack).startsWith('move@')
		&& placeOf('') === '' && placeOf(undefined) === '', placeOf(CHROME.stack));
});

test('the common causes are named in words, and a run that stops on a mistake of the tool’s says so', () => {
	for (const m of ['Array buffer allocation failed', 'Out of memory', 'out of memory', 'Invalid typed array length: 99999999999',
		'Invalid array length', 'Invalid string length', 'could not allocate memory']) {
		assert(isMemory(m) && /no more memory/.test(meaningOf({ message: m }).what), m);
	}
	for (const m of ['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed',
		'Failed to fetch dynamically imported module: https://kvotab.se/x.js', 'error loading dynamically imported module', 'Importing a module script failed.']) {
		assert(/did not arrive/.test(meaningOf({ message: m })?.what), m);
	}
	for (const m of ['Maximum call stack size exceeded', 'too much recursion']) assert(/too deep/.test(meaningOf({ message: m })?.what), m);
	assert(meaningOf({ message: 'x is not a function' }) === null && meaningOf() === null, 'a meaning found where there is none');

	assert(saidOfRun({ name: 'BuildError', message: 'k is not a block' }) === null && saidOfRun() === null, 'about the model, and said to be the tool’s');
	const own = saidOfRun({ name: 'TypeError', message: 'x is not a function' });
	assert(own.what === 'the tool' && own.message === 'The calculation stopped on a mistake in the tool, not in the model: x is not a function', json(own));
	assert(saidOfRun({ name: 'TypeError', message: 'x' }, 'Opening the file').message.startsWith('Opening the file stopped on a mistake in the tool'));
	const full = saidOfRun({ name: 'RangeError', message: 'Array buffer allocation failed' });
	assert(full.what === 'memory' && /^The browser had no more memory to give\. Closing other tabs/.test(full.message), json(full));
	// Out of memory by whatever name it came under.
	assert(saidOfRun({ name: 'Error', message: 'Out of memory' }).what === 'memory');
});

test('what stands beside a problem is words, and not the name of a class of the program’s', () => {
	// Every kind of error the program has, wherever it is raised.
	const kinds = new Set(['Error']);
	for (const file of readdirSync(new URL('../src', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js'))) {
		for (const m of src(`../src/${file}`).matchAll(/class (\w+Error) extends/g)) kinds.add(m[1]);
	}
	assert(kinds.size > 25, `only ${kinds.size} kinds of error were found`);
	for (const name of kinds) for (const blockName of [null, 'Lake']) for (const about of [null, 'Save data']) {
		const words = aboutOf({ name, blockName }, about);
		assert(words && !/Error|^undefined$/.test(words), `${name}, ${blockName}, ${about}: ${words}`);
	}
	assert(aboutOf({ name: 'ZipError' }) === 'the file' && aboutOf({ name: 'SolverError' }) === 'the run' && aboutOf({}) === 'the run', 'the kind of it');
	assert(aboutOf({ name: 'ValidationError', blockName: 'Lake' }) === 'settings' && aboutOf({ name: 'ValidationError' }) === 'the model', 'a setting of a block, and the model');
	// What an engine in Python, Julia or C++ calls a model without the form of one, which here has words for a name.
	assert(aboutOf({ name: 'ModelShapeError' }) === 'the model', 'the form of a model');
	// What was being done says more than the kind, except about a block; and an error that has words for a name keeps them.
	assert(aboutOf({ name: 'ZipError' }, 'Open') === 'Open' && aboutOf({ name: 'ParseError', blockName: 'Lake' }, 'Open') === 'an equation', 'what was being done');
	assert(aboutOf({ name: 'Model file' }, 'Open') === 'Model file' && aboutOf({ name: 'constructor' }) === 'constructor' && aboutOf({ name: 'hasOwnPropertyError' }) === 'the run', 'a name of its own');
	const app = src('../src/ui/app.js');
	assert(!/showError\(\{\s*(?:\.\.\.e\b|name: e\.name)/.test(app) && !/showError\(e\)/.test(app), 'an error is shown by the name of its class');
	assert(/const what = \(e\) =>|const errorParts = \(e, about = null\) => \(\{/.test(app), 'errors are taken apart some other way');
});

test('what an engine or an importer says is shown with the number told and a dash for a dash', () => {
	const told = (text, read) => assert(asRead(text) === read, `${asRead(text)} is shown, and not ${read}`);
	// As they say it, each in its own words.
	told(said(() => parse('exp(1, 2)')), "Function 'exp' takes 1 argument, got 2");
	told(said(() => parse('max()')), "Function 'max' takes at least 1 argument, got 0");
	told(said(() => parse('rampDown(1, 2)')), "Function 'rampDown' takes 3 arguments, got 2");
	const came = Object.assign(new ImportReport(), {
		counts: { compartments: 12, transfers: 1, parameters: 1204, expressions: 0, lookups: 1, index_reductions: 2, index_lists: 1, nuclides: 21 },
	});
	told(came.summary(), 'Imported 12 compartments, 1 transfer, 1204 parameters, 0 expressions, 1 lookup table, 2 index operations, 1 index list, 21 nuclides.');
	const went = Object.assign(new ExportReport(), {
		counts: { compartments: 1, transfers: 0, parameters: 2, expressions: 1, min_maxes: 1, triggers: 3, systems: 1, index_lists: 2, nuclides: 1 },
	});
	told(went.summary(), 'Exported 1 compartment, 0 transfers, 2 parameters, 1 expression, 1 min/max block, 3 discrete events, 1 sub-system, 2 index lists, 1 nuclide.');
	// Two numbers in one sentence, one with its thousands marked, and a verb that goes by the number.
	told("'Rain' has 1 time point(s) but 1,040 value(s); the extra ones were dropped.", "'Rain' has 1 time point but 1,040 values; the extra ones were dropped.");
	told('1 index list comment(s) were left out: there is no comment.', '1 index list comment was left out: there is no comment.');
	told('2 index list comment(s) were left out: there is no comment.', '2 index list comments were left out: there is no comment.');
	told('Rewrote 1 equation(s) to use other names -- check the results -- by hand.', 'Rewrote 1 equation to use other names \u2014 check the results \u2014 by hand.');
	// Nothing else is touched: a name with a number at its end, a minus twice, a word with no number before it, no words at all.
	// Nor is an equation that is quoted, whose two minuses are two minuses.
	for (const as of ['Soil 2 is not a block', 'Layer2 rate(s)', 'a--b', 'x --y', 'the name(s) of it', '']) told(as, as);
	told('Unknown name \'c\' in "a -- 2 b(s) + c" (at character 5) -- 2 name(s) are like it', 'Unknown name \'c\' in "a -- 2 b(s) + c" (at character 5) \u2014 2 names are like it');
	told('\u201ca -- 2 b(s)\u201d has no time in 3 row(s) -- left out', '\u201ca -- 2 b(s)\u201d has no time in 3 rows \u2014 left out');
	told(undefined, '');
	assert([0, 1, 2].map((n) => plural(n, 'block')).join() === '0 blocks,1 block,2 blocks');
	assert([1, 2].map((n) => plural(n, 'inventory', 'inventories')).join() === '1 inventory,2 inventories');
});

test('a press is written down by the control it was on, and with nothing the reader wrote', () => {
	const node = (tagName, { id = '', classes = [], tab = null, home = null, text = 'Secret name' } = {}) => {
		const n = {
			tagName, id, classList: classes, dataset: tab ? { tab } : {}, textContent: text, value: text,
			closest: (sel) => (sel.startsWith('button') ? n : home),
		};
		return n;
	};
	const dialog = node('DIALOG', { classes: ['modal', 'tornado'] });
	const cases = [
		[pressName(node('BUTTON', { id: 'run' }), 'press on'), 'press on button#run'],
		[pressName(node('BUTTON', { classes: ['is-on', 'ghost', 'tree-tab', 'more'] }), 'press on'), 'press on button.ghost.tree-tab'],
		[pressName(node('DIV', { classes: ['tab'], tab: 'matrix' }), 'press on'), 'press on div.tab[matrix]'],
		[pressName(node('INPUT', { classes: ['num'], home: dialog }), 'Enter in'), 'Enter in input.num in dialog.tornado'],
		[pressName(node('SELECT', { id: 'example', home: node('HEADER', { id: 'top' }) }), 'press on'), 'press on select#example in #top'],
		[pressName(null, 'press on'), 'press on'],
		[pressName({}, 'press on'), 'press on'],
	];
	for (const [got, want] of cases) assert(got === want, `${json(got)}, not ${json(want)}`);
	for (const [got] of cases) assert(!/Secret/.test(got), `the reader's own words are in it: ${got}`);
	const trail = pressTrail();
	for (let k = 0; k < MOST_PRESSES + 3; k++) trail.note(`p${k}`, k);
	assert(trail.list.length === MOST_PRESSES && trail.list[0].text === 'p3' && trail.list.at(-1).at === MOST_PRESSES + 2, json(trail.list));
});

test('the report says what happened and what it runs on, and of the model only how large it is', () => {
	const model = { name: 'Client model', compartments: [{ name: 'Lake' }, { name: 'Soil' }], transfers: [{ name: 'Runoff' }], index_lists: [{ name: 'Nuclides' }] };
	const size = sizeOf(model, ['compartments', 'transfers', 'min_maxes'], 5000);
	assert(size === '2 compartments, 1 transfer, 1 index list; 5 kB', size);
	assert(sizeOf(null, []) === 'none open' && sizeOf({}, ['compartments']) === 'no blocks' && /; 1 kB$/.test(sizeOf(model, ['transfers'], 3)));
	const t = Date.UTC(2026, 11, 24, 10, 30, 5);
	const text = faultReport({
		faults: [
			{ name: 'TypeError', message: CHROME.message, stack: CHROME.stack, at: t, last: t + 60000, times: 3, during: 'a run was going' },
			{ name: 'TypeError', message: SAFARI.message, stack: SAFARI.stack, at: t + 5000, last: t + 5000, times: 1, during: null },
		],
		presses: [{ text: 'press on button#run', at: t - 1000 }],
		about: { Build: '2026-12-25', Browser: 'one', Model: size },
	});
	const want = [
		'Kompartment: a fault in the tool',
		'',
		'Build:   2026-12-25',
		'Browser: one',
		'Model:   2 compartments, 1 transfer, 1 index list; 5 kB',
		'',
		'2026-12-24 10:30:10 UTC   TypeError: undefined is not an object',
		'    move@https://kvotab.se/kompartment/src/ui/graph.js:120:9',
		'    @https://kvotab.se/kompartment/src/ui/app.js:44:3',
		'',
		"2026-12-24 10:30:05 UTC   TypeError: Cannot read properties of undefined (reading 'name')",
		'3 times, the last at 2026-12-24 10:31:05 UTC',
		'while a run was going',
		'    at move (https://kvotab.se/kompartment/src/ui/graph.js:120:9)',
		'    at https://kvotab.se/kompartment/src/ui/app.js:44:3',
		'',
		'Pressed before it, the last one last',
		'    10:30:04   press on button#run',
	].join('\n');
	assert(text === want, text);
	assert(!/Lake|Soil|Runoff|Client|Nuclides/.test(text), 'the model’s own names are in the report');
	assert(faultReport({ faults: [] }) === 'Kompartment: a fault in the tool\n', json(faultReport({ faults: [] })));
});

test('an edit that a mistake of the tool’s stops is told from one that is refused, wherever it is made', () => {
	const app = src('../src/ui/app.js');
	// The error itself goes to the notice, which tells the two apart, and not its words.
	assert(/function flash\(message, tone = 'info', act = null\) \{\n(?:\t\/\/.*\n)*\tif \(message instanceof Error\) \{\n\t\tif \(isProgramFault\(message\)\) \{ faultLine\?\.note\(faultOf\(\{ error: message \}\)\); return; \}/.test(app),
		'the notice shows a mistake of the tool’s as though an edit had been refused');
	for (const e of readdirSync(new URL('../src/ui/', import.meta.url))) {
		if (e.endsWith('.js')) assert(!/(?:onStatus\?\.|\bflash)\(e\.message/.test(src(`../src/ui/${e}`)), `${e} hands the notice an error's words alone`);
	}
	assert(/if \(isProgramFault\(e\)\) throw e;\n\t+why = e\.message/.test(src('../src/ui/ask.js')), 'a question takes one for an answer it cannot use');
	// And what could not be done says why in words, where the cause is the tool, the memory or the network.
	assert((app.match(/flash\(`[^`]*\$\{e\.message/g) ?? []).length <= 2, `${(app.match(/flash\(`[^`]*\$\{e\.message/g) ?? []).join('\n')}`);
});

test('the page logs a fault wherever one can come from, and sends the report nowhere', () => {
	const app = src('../src/ui/app.js');
	const strip = src('../src/ui/faultstrip.js');
	// Before anything else at the start, so that a start that fails is said too.
	assert(/\nexport function boot\(\) \{\n(?:\t\/\/.*\n)*\twireFaults\(\);/.test(app), 'the start is not watched from its beginning');
	assert(/page\.addEventListener\('error', /.test(strip) && /page\.addEventListener\('unhandledrejection', /.test(strip), 'not listened for');
	assert(!/fetch\(|sendBeacon|XMLHttpRequest|WebSocket/.test(strip + src('../src/ui/faults.js')), 'something is sent');
	// Nor may the part of the address a link keeps a model in be in the report.
	const about = /function aboutPage\(\) \{([\s\S]*?)\n\}/.exec(app)?.[1] ?? '';
	assert(/Address: `\$\{location\.origin\}\$\{location\.pathname\}\$\{location\.search\}`/.test(about) && !/location\.(href|hash)/.test(about), 'the address is given with what follows #');
	assert(!/raw\.name|\.title/.test(about), 'the model’s name is given');
	// The worker says where in the program it was, from every one of its answers that is an error.
	const worker = src('../src/worker/sim-worker.js');
	assert(/const whatFailed = \(e\) => \(\{\n\tname: e\.name \?\? 'Error', message: [^\n]*, stack: e\.stack \?\? '',\n\}\);/.test(worker), 'an error of the worker’s has no place in it');
	const posts = [...worker.matchAll(/postMessage\(\{[^{}]*type: '(?:error|question-failed|columns-failed|sums-failed)',/g)].map((m) => m[0]);
	assert(posts.length === 4, `${posts.length} are posted`);
	for (const p of posts) assert(/\.\.\.whatFailed\(e\)/.test(p), `an error is posted without its place: ${p}`);
	// What a save writes into a model, and what reading a list fills in, is no edit left unfinished.
	const m = { name: 'x', index_lists: [{ name: 'N', indices: ['a', { name: 'b' }] }], compartments: [{ name: 'A' }] };
	const saved = ed.stampSaved(structuredClone(m), new Date(0));
	ed.findIndexList(saved, 'N');
	assert(json(saved) !== json(m) && ed.editedText(saved) === ed.editedText(m), ed.editedText(saved));
	saved.compartments[0].initial = '5';
	assert(ed.editedText(saved) !== ed.editedText(m), 'an edit is not seen');
	assert(json(m.index_lists[0].indices) === '["a",{"name":"b"}]', 'the model asked about was changed');
});

// --- the form of a model file -------------------------------------------------------

/** Every model of this tool's in the repository: the examples, and what the ports are checked against. */
function* models() {
	for (const dir of ['../examples/', '../cpp/tests/fixtures/', './fixtures/']) {
		for (const f of readdirSync(new URL(dir, import.meta.url))) {
			if (!f.endsWith('.json')) continue;
			const found = [];
			const find = (x, depth) => {
				if (!x || typeof x !== 'object' || depth > 5) return;
				if (Array.isArray(x.compartments) || (Array.isArray(x.parameters) && x.simulation)) { found.push(x); return; }
				for (const y of Object.values(x)) find(y, depth + 1);
			};
			find(JSON.parse(src(`${dir}${f}`)), 0);
			for (const m of found) yield [`${dir}${f}`, m];
		}
	}
}

test('every model in the repository has the form asked for and only keys the format has', () => {
	let n = 0;
	for (const [file, m] of models()) {
		n += 1;
		// Two that are wrong on purpose: what a block makes of them where its form was not asked for.
		const wrong = shapeProblems(m).filter((p) => !/^“(n_f|targets)” of /.test(p));
		assert(!wrong.length, `${file}: ${wrong[0]}`);
		const odd = unknownKeys(migrateKeys(structuredClone(m)));
		assert(!odd.length, `${file}: ${odd[0]?.message}`);
	}
	assert(n > 1000, `only ${n} models were looked at`);
});

test('what the editor makes is known: a block of every kind with every setting, and every setting of a run', () => {
	const raw = {
		name: 'x', simulation: { start_time: 0, end_time: 10, output_points: 5, spacing: 'linear', solver: 'ndf', rtol: 1e-3, abstol: 1e-3 },
		index_lists: [{ name: 'N', indices: ['a', 'b'] }], compartments: [], transfers: [], parameters: [], expressions: [],
	};
	ed.addCompartment(raw, { name: 'A' });
	ed.addCompartment(raw, { name: 'B' });
	ed.addTransfer(raw, 'A', 'B', { name: 'T' });
	ed.addSource(raw, { name: 'S', to: 'A', rate: '1' });
	for (const make of [ed.addExpression, ed.addParameter, ed.addLookup, ed.addFunction, ed.addFarfield, ed.addWastePackage, ed.addDisruption]) make(raw);
	ed.addIndexOperation(raw, { target: 'A' });
	ed.addAggregate(raw, { targets: ['A', 'B'] });
	for (const kind of RECORDER_KINDS) ed.addRecorder(raw, kind, { target: 'A' });
	ed.addTransport(raw, { name: 'Layers' });
	const empty = COLLECTIONS.filter((c) => !raw[c]?.length);
	assert(!empty.length, `no block was made of: ${empty.join(', ')}`);
	assert(!shapeProblems(raw).length, shapeProblems(raw)[0]);
	assert(!unknownKeys(raw).length, unknownKeys(raw)[0]?.message);
	// The settings of the solvers, from the one table of them; and of the panel.
	const labels = /const SIM_LABELS = \{([\s\S]*?)\n\};/.exec(src('../src/ui/app.js'))?.[1] ?? '';
	const settings = [...labels.matchAll(/^\t(\w+): /gm)].map((m) => m[1]).filter((k) => k !== 'scenario').concat(Object.keys(SOLVER_OPTION_INFO));
	assert(settings.length > 25, `${settings.length} settings`);
	const sim = Object.fromEntries(settings.map((k) => [k, 1]));
	const odd = unknownKeys({ simulation: sim });
	assert(!odd.length, `a setting is said to be no key: ${odd.map((r) => r.key).join(', ')}`);
});

test('every setting of a run the program reads or writes is one the format has', () => {
	// Whichever part of the program it is in: the switch of the review was in
	// none of the tables, and a model with it on was told that nobody reads it.
	const seen = new Map();
	const walk = (dir) => {
		for (const f of readdirSync(new URL(dir, import.meta.url), { withFileTypes: true })) {
			if (f.isDirectory()) { walk(`${dir}${f.name}/`); continue; }
			if (!f.name.endsWith('.js')) continue;
			for (const m of src(`${dir}${f.name}`).matchAll(/(?:\bsimulation|[^\w.]sim)\??\.([a-z][a-z_]*)(?![\w(])/g)) {
				if (!seen.has(m[1])) seen.set(m[1], f.name);
			}
		}
	};
	walk('../src/');
	assert(seen.size > 35 && seen.has('qa') && seen.has('end_time'), `${seen.size} settings: ${[...seen.keys()].join(' ')}`);
	// The node of an Ecolego file, which is no setting.
	seen.delete('xml');
	const odd = [...seen].filter(([k]) => unknownKeys({ simulation: { [k]: 1 } }).length);
	assert(!odd.length, `read and not known: ${odd.map(([k, f]) => `${k} (${f})`).join(', ')}`);
});

test('a file of the wrong form is refused by where it is wrong, and one that is only odd is let through', () => {
	const t = (m) => said(() => checkShape(m, 'x.json'));
	const cases = [
		[5, 'the file is a number, and should be a model'],
		[[], 'the file is a list, and should be a model'],
		[null, 'the file is empty (null), and should be a model'],
		['x', 'the file is a text, and should be a model'],
		[{ transfers: 5 }, '“transfers” is a number, and should be a list'],
		[{ transfers: [null] }, 'number 1 in “transfers” is empty (null), and should be a transfer'],
		[{ transfers: [{ name: 'Runoff', entries: 5 }] }, '“entries” of the transfer Runoff is a number, and should be a list'],
		[{ parameters: [{ value: 1 }, { value: { a: 1 } }] }, '“value” of number 2 in “parameters” is an object in braces, and should be a plain value'],
		[{ waste_packages: [{ name: 'Cans', entries: [{ index: 5 }, { index: { N: {} } }] }] }, '“N” of “index” of number 2 in “entries” of the set of waste packages Cans is an object in braces, and should be a plain value'],
		[{ index_lists: [{ name: 'N', indices: 5 }] }, '“indices” of the index list N is a number, and should be a list'],
		[{ half_lives: [1] }, '“half_lives” is a list, and should be an object in braces'],
		[{ simulation: [] }, '“simulation” is a list, and should be the simulation settings'],
		[{ simulation: { output_times: [5] } }, 'number 1 in “output_times” of “simulation” is a number, and should be an object in braces'],
		[{ layout: { A: 5 } }, '“A” of “layout” is a number, and should be an object in braces'],
		[{ app: { pages: [{ components: 5 }] } }, '“components” of number 1 in “pages” of “app” is a number, and should be a list'],
		// Under the older spelling of a key as well.
		[{ indexLists: 5 }, '“indexLists” is a number, and should be a list'],
		// An object where a path or a name belongs, by its number: it is no block, whatever name it has.
		[{ systems: ['Geo', { name: 'Bio' }] }, 'number 2 in “systems” is an object in braces, and should be a plain value'],
		[{ parameters: [{ name: 'k', index_lists: [{ name: 'Site' }] }] }, 'number 1 in “index_lists” of the parameter k is an object in braces, and should be a plain value'],
	];
	for (const [m, want] of cases) assert(t(m) === `x.json does not have the form of a model: ${want}.`, `${json(m)}: ${t(m)}`);
	// Four places are named, and how many more there are.
	const many = { transfers: 5, compartments: 5, parameters: 5, expressions: 5, systems: 5, nuclides: 5 };
	assert(/; and 2 more\.$/.test(t(many)) && (t(many).match(/;/g) ?? []).length === 4, t(many));
	const lots = { compartments: Array.from({ length: 200 }, () => 5) };
	assert(/; and many more\.$/.test(t(lots)), t(lots));
	try { checkShape(many); assert(false, 'let through'); } catch (e) {
		assert(e instanceof ModelShapeError && e.name === 'Model file' && e.problems.length === 6 && e.message.startsWith('This does not have'), e.message);
	}
	// Let through: empty, a key left empty, a number written as a text, keys of
	// somebody's own whatever they hold, a list of one name written as the name.
	const fine = [
		{}, { transfers: null, layout: null, simulation: null }, { compartments: [{ name: 'A', initial: '5', abstol: null, entries: null }] },
		{ parameters: [{ name: 'k', value: '0.5', entries: [{ index: 'a', value: true }] }] }, { compartments: [{ name: 'A', initial: { 'I-129': '5' } }] },
		{ mine: { a: [1, { b: 2 }] }, compartments: [{ name: 'A', reviewer: { who: 'x' } }] }, { index_lists: [{ name: 'N', indices: ['a', { name: 'b' }] }] },
		{ lookups: [{ name: 'L', points: [[0, 1], [5, 2, { type: 'normal' }]] }] }, { simulation: { switch_times: '5; 10', endpoints: ['A', null] } },
		{ transfers: [{ name: 'T', from: null, to: 'A', alias: { transfer: 'x' } }] },
	];
	for (const m of fine) assert(checkShape(m) === m, `${json(m)}: ${t(m)}`);
	// `default`, an older name of a block's value, may be all that the value may, and is read as it.
	const older = {
		name: 'x', nuclides: ['I-129'], lookups: [{ name: 'Q', default: [[0, 1], [10, 2]] }],
		compartments: [{ name: 'A', default: { 'I-129': '5' } }, { name: 'B', default: '3' }],
	};
	assert(checkShape(older) === older, t(older));
	ed.materialiseShorthand(older);
	assert(json(older.lookups[0].points) === '[[0,1],[10,2]]' && json(older.compartments.map((c) => [c.initial, (c.entries ?? []).map((e) => e.initial)])) === '[["0",["5"]],["3",[]]]', json(older));
});

test('the engines read the form of a model from the table here, and are held to what is said here of a file without it', async () => {
	const { modelShapeCases } = await import('./modelshape-fixtures.mjs');
	const cases = modelShapeCases();
	const kept = JSON.parse(src('./fixtures/modelshape.json')).cases;
	assert(json(kept) === json(cases), 'test/fixtures/modelshape.json is not what `node test/modelshape-fixtures.mjs` writes now: write it again');
	assert(cases.length > 1000 && cases.filter((c) => !c.said).length > 5, `${cases.length} files`);
	// A wrong value in every kind of block, in its entries and in the settings of a run.
	for (const kind of [...COLLECTIONS, 'simulation', 'index_lists']) {
		assert(cases.filter((c) => c.said && c.text.includes(`"${kind}":`)).length > 5, `${kind} is hardly looked at`);
	}
	const { spawnSync } = await import('node:child_process');
	const data = spawnSync(process.execPath, [fileURLToPath(new URL('../python/tools/gen_data.mjs', import.meta.url)), '--check'], { encoding: 'utf8' });
	assert(data.status === 0 && /modelshape/.test(data.stdout), `${data.stdout}${data.stderr}`);
});

test('a key the format has not got is named, with the key probably meant and how many have it', () => {
	const of = (m) => unknownKeys(m).map((r) => `${r.name ?? '-'} | ${r.message}`);
	const got = of({
		name: 'x', compartment: [], $schema: 'y', _note: 'z', 'x-reviewer': 'w',
		compartments: [{ name: 'A', intial: 5, system: 'S' }, { name: 'B', intial: 5 }, { name: 'C', intial: 5 }],
		simulation: { endtime: 5, rtoll: 1, colour_of_the_sky: 1, _c: 1 },
		index_lists: [{ name: 'N', indexes: ['a'] }, { name: 'M', indexes: ['b'], for_nuclides: true }],
		farfields: [{ name: 'P', entries: [{ index: {}, kdf: 1 }, { index: {}, unknown: 1 }] }],
	});
	const want = [
		'- | “compartment” is not a key the model can have, so it is not read. Is it “compartments” that is meant?',
		'- | “endtime” is not a key the simulation settings can have, so it is not read. Is it “end_time” that is meant?',
		'- | “rtoll” is not a key the simulation settings can have, so it is not read. Is it “rtol” that is meant?',
		'- | “colour_of_the_sky” is not a key the simulation settings can have, so it is not read.',
		'- | “indexes” is not a key an index list, as N, can have, so it is not read. Is it “indices” that is meant? 1 more has it too.',
		'S.A | “intial” is not a key a compartment can have, so it is not read. Is it “initial” that is meant? 2 more have it too.',
		'P | “kdf” is not a key an entry of a far-field pathway can have, so it is not read. Is it “kd_f” that is meant?',
		'P | “unknown” is not a key an entry of a far-field pathway can have, so it is not read.',
	];
	assert(json(got) === json(want), got.join('\n'));
	// Beside the other warnings, on the block that has it.
	const rows = ed.modelWarnings({ compartments: [{ name: 'A', intial: 5 }], transfers: [], parameters: [], expressions: [] }, { unitProblems: [] });
	const row = rows.find((r) => r.field === 'intial');
	assert(row?.name === 'A' && /“initial”/.test(row.message), json(rows));
	assert(!of(null).length && !of({ compartments: 'x', simulation: 5 }).length, 'what has no form has no keys');
	// A key that every object has is not a key of the format's.
	assert(of(JSON.parse('{"__proto__": 1, "constructor": 2, "toString": 3}')).filter((r) => /constructor|toString/.test(r)).length === 2, of(JSON.parse('{"constructor": 2}')).join());
});

test('a block without a name is said by its place in the file', () => {
	const got = namelessBlocks({ compartments: [{ name: 'A' }, { initial: 1 }], inflows: [{ name: '' }], transfers: 5 });
	assert(json(got) === json([
		'A compartment has no name: number 2 in “compartments”. Give the compartment one in the JSON tab, or take it out there',
		'An inflow has no name: number 1 in “inflows”. Give the inflow one in the JSON tab, or take it out there',
	]), got.join('\n'));
	assert(!namelessBlocks({}).length && !namelessBlocks(null).length);
});

test('opening a file, a link and the JSON tab all look at the form first, and before the open model is let go of', () => {
	const app = src('../src/ui/app.js');
	const read = /async function readModelFile\(file[\s\S]*?\n\}\n/.exec(app)?.[0] ?? '';
	assert((read.match(/modelFromText\(/g) ?? []).length === 3 && !/JSON\.parse\(/.test(read), 'a file is parsed some other way');
	assert(/function modelFromText\(text, name\) \{[\s\S]*?return checkShape\(parsed, name\);\n\}/.test(app), 'the form is not looked at');
	assert(/checkShape\(decodeModel\(/.test(app), 'a link’s model is not looked at');
	assert((app.match(/checkShape\(unnestBlocks\(/g) ?? []).length === 2, 'the JSON tab does not look, as it is typed and at Apply');
	const set = /\nfunction setModel\(raw, source\) \{\n([\s\S]*?)\n\}\n/.exec(app)?.[1] ?? '';
	const ready = set.indexOf('ed.autoLayout(raw);');
	assert(ready > 0 && ready < set.indexOf('leavingModel()') && !/state\./.test(set.slice(0, ready)), 'the open model is touched before the new one is ready');
});

test('a value, an equation or a rate that was never written is said, since a run takes it as 0', () => {
	const model = (over = {}) => ({
		simulation: { start_time: 0, end_time: 1 },
		index_lists: [{ name: 'L', indices: ['a', 'b', 'c', 'd', 'e'].map((name) => ({ name, enabled: name !== 'e' })) }],
		parameters: [{ name: 'k', system: 'S', index_lists: [], value: 1 }, { name: 'q', index_lists: ['L'], value: 2, entries: [{ index: { L: 'a' }, value: 3 }] }],
		expressions: [{ name: 'E', index_lists: [], equation: '1' }],
		compartments: [{ name: 'A', index_lists: [], initial: '', dydt: '' }],
		transfers: [{ name: 'T', index_lists: [], from: 'A', to: null, rate: '1' }],
		...over,
	});
	const of = (m) => ed.blankValueWarnings(m).map((w) => `${w.name} ${w.field}: ${w.message}`);
	const MEANT = 'Write one, or 0 if that is what is meant.';
	// Nothing missing, and a compartment that starts with nothing and has no term of its own.
	assert(!of(model()).length, of(model()).join());
	for (const gap of [undefined, null, '', ' \t']) {
		const got = of(model({
			parameters: [{ name: 'k', system: 'S', index_lists: [], value: gap }],
			expressions: [{ name: 'E', index_lists: [], equation: gap }],
			transfers: [{ name: 'T', index_lists: [], from: 'A', to: null, rate: gap }],
			inflows: [{ name: 'I', index_lists: [], to: 'A', rate: gap }],
		}));
		assert(json(got) === json([['S.k', 'value'], ['E', 'equation'], ['T', 'rate'], ['I', 'rate']]
			.map(([name, key]) => `${name} ${key}: Has no ${key}, so a run takes it as 0. ${MEANT}`)), json([gap, got]));
	}
	assert(!of(model({ parameters: [{ name: 'k', index_lists: [], value: 0 }, { name: 'n', index_lists: [], value: '0' }] })).length, 'nought is a value');
	// Which indices: an entry with nothing in it, and a default that some of them read.
	const q = (value, entries) => of(model({ parameters: [{ name: 'q', index_lists: ['L'], value, entries: Object.entries(entries).map(([L, v]) => ({ index: { L }, value: v })) }] })).join();
	assert(q(2, { a: '' }) === `q value: Has no value for a, so a run takes it as 0. ${MEANT}`, q(2, { a: '' }));
	assert(q('', { a: 1, c: 0 }).includes('Has no value for b, d, so'), q('', { a: 1, c: 0 }));
	assert(q('', { a: 1 }).includes('Has no value for b, c, d, so'), q('', { a: 1 }));
	assert(q('', {}).includes('Has no value, so'), 'all of them are named one by one');
	const six = 'abcdef'.split('').map((name) => ({ name }));
	const many = of(model({ index_lists: [{ name: 'L', indices: six }], parameters: [{ name: 'q', index_lists: ['L'], entries: [{ index: { L: 'a' }, value: 1 }] }] })).join();
	assert(many.includes('Has no value for b, c, d and 2 more of its indices, so'), many);
	// What no run reads: a default where every index that is on has a value, and one that is off.
	assert(!q('', { a: 1, b: 1, c: 1, d: 1 }) && !q(2, { e: '' }), 'what is not read is warned of');
	// A transport's counter and its operations have no equation to write; its number has.
	const part = (transport) => of(model({ expressions: [{ name: 'E', index_lists: [], transport }] })).length;
	assert(part('counter') === 0 && part('operation') === 0 && part('number') === 1, 'the parts of a transport');
	// On the strip with the others, and not for a block that is out of the run.
	const strip = (enabled) => ed.modelWarnings(model({ parameters: [{ name: 'k', index_lists: [], enabled }] })).filter((w) => w.field === 'value').length;
	assert(strip(true) === 1 && strip(false) === 0, 'on the strip, and not where it is switched off');
	// Shown as what it is wherever a parameter's value stands, and not as the 0 a run takes it for.
	for (const gap of [undefined, null, '', ' \t']) assert(summarise('parameters', { value: gap }) === 'no value', json([gap, summarise('parameters', { value: gap })]));
	assert(summarise('parameters', { value: 0 }) === '0' && summarise('parameters', { value: '1e-3' }) === '1e-3' && summarise('parameters', { entries: [{}] }) === '1 entry', 'a value that is written');
	assert(/line\('Value', ed\.isBlank\(block\.value\) \? el\('span', \{ className: 'info-dim' \}, 'no value'\)/.test(src('../src/ui/info.js')), 'the card shows a number for it');
	// None of the examples has one, read as the page reads them.
	for (const file of readdirSync(new URL('../examples', import.meta.url)).filter((f) => f.endsWith('.json'))) {
		const raw = migrateKeys(JSON.parse(src(`../examples/${file}`)));
		if (!raw.compartments) continue;
		ed.materialiseShorthand(raw);
		assert(!of(raw).length, `${file}: ${of(raw).join()}`);
	}
});

test('a point of a table with one of its numbers missing is refused, and is not a point at nought', () => {
	const read = (points) => said(() => new Project({
		simulation: { start_time: 0, end_time: 1 }, compartments: [], transfers: [], parameters: [], expressions: [],
		lookups: [{ name: 'T', index_lists: [], points }],
	}));
	assert(read([[0, 1], [5, '2'], { x: 6, y: 3 }]) === null, 'a point as it should be');
	const nothing = (at, pair) => `T: Lookup point ${at} is (${pair}); both parts must be numbers`;
	for (const [bad, want] of [
		[[5], '5, nothing'], [[5, null], '5, nothing'], [[5, ''], '5, nothing'], [[null, 2], 'nothing, 2'], [[' ', 2], 'nothing, 2'],
		[{ x: 5 }, '5, nothing'], [null, 'nothing, nothing'], [[], 'nothing, nothing'], [[5, 'x'], '5, x'],
	]) assert(read([[0, 1], bad]) === nothing(2, want), `${json(bad)}: ${read([[0, 1], bad])}`);
	// The other way of writing a table, a list of each.
	assert(read([[0, 1, 2], [3, null, 5]]) === nothing(2, '1, nothing'), read([[0, 1, 2], [3, null, 5]]));
});

test('a file with a gap in a table opens, and the table’s settings show the gap as one', () => {
	// The form lets it through, so that it can be mended here; a point that is none it does not.
	const model = (points) => ({ lookups: [{ name: 'T', index_lists: [], points }] });
	const form = (points) => shapeProblems(model(points)).join('; ');
	for (const points of [[[0, 1], [5, null]], [[null, 1]], [[5]], [[0, ''], { x: 3 }]]) assert(form(points) === '', `${json(points)}: ${form(points)}`);
	assert(/number 1 in “points” of the lookup table T is empty \(null\), and should be a point/.test(form([null])), form([null]));
	assert(/is a list/.test(form([[0, [1]]])), 'a list for a number');
	// Not as 0, which leaving the box would have written into the model.
	const points = [[0, 1], [5, null], [null, 3], [7, ''], [8, 'x'], ['9', 2]];
	assert(pointsToText(points) === '0, 1\n5,\n, 3\n7,\n8, x\n9, 2', json(pointsToText(points)));
	assert(/^Line 2 has 1 value; each line needs an x and a y/.test(parsePointsText(pointsToText(points)).error), parsePointsText(pointsToText(points)).error);
	assert(parsePointsText(pointsToText([[0, 0.1], [5, 1e-12]])).points.length === 2 && pointsToText([[0, 0.1], [5, 1e-12]]) === '0, 0.1\n5, 1e-12', 'a table as it should be');
	const drawn = sparkPath([[0, 5], [5, null], [10, 5]], 0, 0, 100, 10);
	assert(drawn === sparkPath([[0, 5], [10, 5]], 0, 0, 100, 10), `the gap is drawn: ${drawn}`);
	assert(summariseTable({ points: [[null, 1], [4, 1], [8, 2]] }) === '3 points, 4 to 8', summariseTable({ points: [[null, 1], [4, 1], [8, 2]] }));
	const box = /export function pointsBox\([\s\S]*?\n\treturn box;\n\}\n/.exec(src('../src/ui/lookup-editor.js'))?.[0] ?? '';
	assert(/describe\(points \?\? \[\], left == null && \(points \?\? \[\]\)\.every\(whole\) \? null : parsePointsText\(area\.value\)\.error\);/.test(box), 'the box says nothing of a gap until it is typed in');
});

test('a file that leaves out settings of its run is opened with what a run takes for them', () => {
	const left = { start_time: 0, end_time: 10 };
	const raw = { simulation: { ...left }, compartments: [{ name: 'A', index_lists: [], initial: '1' }] };
	assert(!ed.simulationProblems(raw).length, `it is refused: ${json(ed.simulationProblems(raw))}`);
	const taken = new Project(structuredClone(raw)).simulation;
	ed.materialiseShorthand(raw);
	for (const key of ['start_time', 'end_time', 'output_points', 'spacing', 'solver', 'rtol', 'abstol', 'time_unit']) assert(raw.simulation[key] === taken[key], `${key}: ${raw.simulation[key]}, and a run takes ${taken[key]}`);
	assert(json(Object.keys(raw.simulation)) === json(['start_time', 'end_time', 'output_points', 'spacing', 'solver', 'rtol', 'abstol', 'time_unit']), `it is given more: ${Object.keys(raw.simulation)}`);
	// A file with none at all, and one with what is no number: that is said, and nothing is put in its place.
	const none = { compartments: [] };
	ed.materialiseShorthand(none);
	assert(none.simulation.end_time === new Project({ compartments: [] }).simulation.end_time, json(none.simulation));
	const wrong = { simulation: { ...left, rtol: null, abstol: 'x', end_time: null } };
	ed.materialiseShorthand(wrong);
	assert(wrong.simulation.rtol === null && wrong.simulation.abstol === 'x', json(wrong.simulation));
	const says = ed.simulationProblems(wrong).map((p) => p.message);
	assert(json(says) === json(['End time must be greater than the start time (0)', 'Relative tolerance must be greater than zero', 'Absolute tolerance must be a number']), json(says));
	// Every setting of the examples stands as it is written.
	for (const file of readdirSync(new URL('../examples', import.meta.url)).filter((f) => f.endsWith('.json'))) {
		const was = migrateKeys(JSON.parse(src(`../examples/${file}`)));
		if (!was.compartments) continue;
		const before = json(was.simulation);
		ed.materialiseShorthand(was);
		assert(json(was.simulation) === before, `${file}: ${before} is ${json(was.simulation)}`);
	}
});

test('a list shows what the file says, also where that is none of its choices', () => {
	const was = globalThis.document;
	const made = (tag) => ({ tag, nodeType: 1, kids: [], append(...kids) { this.kids.push(...kids); } });
	globalThis.document = { createElement: made, createTextNode: (text) => ({ nodeType: 3, text }) };
	try {
		const of = (options, value) => choiceList(options, value).map((o) => [o.value, o.kids.map((k) => k.text).join(''), o.selected]);
		const same = (a, b, what) => assert(json(a) === json(b), `${what}: ${json(a)}`);
		const list = [['year', 'Years'], ['day', 'Days']];
		same(of(list, 'day'), [['year', 'Years', false], ['day', 'Days', true]], 'one of them');
		same(of(list, 'week'), [['week', 'week', true], ['year', 'Years', false], ['day', 'Days', false]], 'none of them');
		for (const none of [null, undefined, '']) same(of(list, none), [['', '—', true], ['year', 'Years', false], ['day', 'Days', false]], `nothing (${none})`);
		// A value is what it is written as: a number of a file is the choice of that number, and null is the choice of none.
		same(of([[null, 'outside'], ['A', 'A']], null), [['', 'outside', true], ['A', 'A', false]], 'none is a choice');
		same(of([['', 'auto'], [3, '3']], '3'), [['', 'auto', false], ['3', '3', true]], 'a number');
		same(of([['', 'auto'], ['3', '3']], 3), [['', 'auto', false], ['3', '3', true]], 'a number of the file’s');
	} finally {
		if (was === undefined) delete globalThis.document; else globalThis.document = was;
	}
	// Every list of a block's settings that shows what the model has is made so.
	assert(/const sel = el\('select', \{\}, choiceList\(options, value\)\);/.test(src('../src/ui/inspector.js')), 'the lists of a block');
	assert(/const sel = el\('select', \{\}, choiceList\(options, sim\[key\] === undefined \? options\[0\]\[0\] : sim\[key\]\)\);/.test(src('../src/ui/app.js')), 'the lists of a run’s settings');
});

test('a setting of the run no run takes is said by the setting, before a run and whoever reads it', () => {
	const model = (patch) => ({
		simulation: { start_time: 0, end_time: 10, output_points: 5, spacing: 'linear', ...patch },
		compartments: [{ name: 'A', index_lists: [], initial: '1' }], transfers: [{ name: 'T', index_lists: [], from: 'A', to: null, rate: '0.1' }],
	});
	const problems = (patch) => ed.simulationProblems(model(patch));
	const says = (patch) => problems(patch).map((p) => `${p.key}: ${p.message}`).join('; ');
	const runs = (patch) => said(() => run(new Project(model(patch)))) === null;
	const cases = [{}];
	for (const key of ['solver', 'time_unit', 'spacing']) for (const v of ['nosuch', 'constructor', '', null, 5]) cases.push({ [key]: v });
	for (const v of ['year', 'second']) cases.push({ time_unit: v });
	for (const v of ['ros23', 'auto']) cases.push({ solver: v });
	for (const [key, least, most, whole] of SOLVER_NUMBERS) {
		// A budget of one step is one a run may be given, and stops at.
		const fine = key === 'max_steps' ? 1000 : least;
		for (const v of [fine, String(fine), least - 1, 'x', '', null, ...(most === Infinity ? [1e6] : [most, most + 1]), whole ? 2.5 : 0.5]) cases.push({ [key]: v });
	}
	for (const [key, words] of SOLVER_WORDS) for (const v of [...words, 'nosuch', '', null]) cases.push({ [key]: v });
	cases.push({ min_order: 4, max_order: 2 }, { min_order: 2, max_order: 4 }, { output_points: MAX_OUTPUT_POINTS + 1 }, { output_points: 1 });
	// What is said here is what a run would refuse, no more and no less, and it is said of the setting that is wrong.
	for (const patch of cases) {
		assert(!problems(patch).length === runs(patch), `${json(patch)}: ${says(patch) || 'nothing'} is said, and it ${runs(patch) ? 'runs' : 'does not run'}`);
		for (const p of problems(patch)) assert(Object.keys(patch).includes(p.key) && !/undefined|null|NaN/.test(p.message), `${json(patch)}: ${says(patch)}`);
	}
	assert(says({ solver: 'nosuch' }) === "solver: 'nosuch' is not a solver this version has: choose another" && says({ solver: null }) === 'solver: No solver is given', says({ solver: 'nosuch' }));
	assert(says({ time_unit: 'week' }) === "time_unit: 'week' is not a time unit (second, minute, hour, day, year)", says({ time_unit: 'week' }));
	assert(says({ max_order: 9 }) === 'max_order: Maximum order must be a whole number from 1 to 5' && says({ max_steps: 0.5 }) === 'max_steps: Step budget must be a whole number of at least 1', says({ max_steps: 0.5 }));
	assert(says({ error_norm: 'l2', newton_kappa: 2 }) === "newton_kappa: Newton tolerance must be a number from 0 to 1; error_norm: 'l2' is not one of its choices (rms, max)", says({ error_norm: 'l2', newton_kappa: 2 }));
	// The panel has a row for each, marks it, and the way there is from the list of problems.
	const app = src('../src/ui/app.js');
	assert(SOLVER_IDS.length > 10 && [...SOLVER_NUMBERS, ...SOLVER_WORDS].every(([key]) => SOLVER_OPTION_INFO[key]?.label), 'a setting without a name');
	assert(/if \(wrong\) \{ sel\.classList\.add\('is-invalid'\); sel\.title = wrong; \}/.test(app) && /\n\tsetting: \(key\) => goToSetting\(key\),/.test(app), 'the panel does not mark it, or the list does not lead there');
});

test('a path that does not say how many cells it has is one of the default’s, and not of undefined', () => {
	const path = (more) => ({ name: 'Rock', index_lists: [], ...more });
	const states = (more) => ed.farfieldStates({ index_lists: [] }, path(more)).states;
	assert(states({ n_m: 12, o_b: 1 }) === 20 * 13 && states({}) === 20 * 13 && states({ n_f: 5, n_m: 3, o_b: 1 }) === 20, json([states({ n_m: 12, o_b: 1 }), states({}), states({ n_f: 5, n_m: 3, o_b: 1 })]));
	assert(ed.extraCells(path({ o_b: ed.CONTINUES })) === ed.extraCells(path({ o_b: ed.CONTINUES, n_f: 20 })) && ed.extraCells(path({ o_b: ed.CONTINUES })) > 0, 'the cells past its end');
	assert(states({ n_f: '' }) !== 20 * 13, 'a count that is blank is taken for one that is not there');
});

test('a table written in one of the other two ways a run reads is opened as pairs', () => {
	const pdf = { kind: 'norm', params: { mean: 1, sd: 1 } };
	const want = [[0, 1], [5, 2], [9, 3]];
	const same = (a, b, what) => assert(json(a) === json(b), `${what}: ${json(a)}`);
	same(pointPairs([[0, 5, 9], [1, 2, 3]]), want, 'the xs beside the ys');
	same(pointPairs([{ x: 0, y: 1 }, { x: 5, y: 2 }, [9, 3]]), want, 'objects, and one as a pair');
	same(pointPairs([{ x: 0, y: 1, pdf }, { x: 5 }]), [[0, 1, pdf], [5, null]], 'a spread, and a gap');
	same(pointPairs([['0', '5', '9'], [1, null, 3]]), [['0', 1], ['5', null], ['9', 3]], 'text, and a gap');
	// Two lists of two are two points, and so are two points that carry a spread each.
	for (const as of [want, [[0, 10], [1, 2]], [[0, 1, pdf], [5, 2, pdf]], [], [[3, 4]]]) assert(pointPairs(as) === as, `${json(as)} is not left as it is`);
	for (const none of [null, undefined, 5, 'x']) assert(pointPairs(none) === none, 'what is no list');
	// The page and a run read one and the same table.
	for (const points of [[[0, 5, 9], [1, 2, 3]], want.map(([x, y]) => ({ x, y }))]) {
		const raw = { simulation: { start_time: 0, end_time: 1 }, index_lists: [{ name: 'L', indices: ['a'] }], lookups: [{ name: 'T', index_lists: ['L'], points, entries: [{ index: { L: 'a' }, points }] }] };
		same(new Project(structuredClone(raw)).lookups[0].points, want, 'a run');
		ed.materialiseShorthand(raw);
		same(raw.lookups[0].points, want, 'the page');
		same(raw.lookups[0].entries[0].points, want, 'the page, for one index');
	}
});

test('an operation over blocks written as one text is opened as a list, and what is no list of them is refused', () => {
	const of = (targets, entries) => ({
		simulation: { start_time: 0, end_time: 1, output_points: 3 }, index_lists: [{ name: 'L', indices: ['a', 'b'] }],
		expressions: [{ name: 'A', index_lists: ['L'], equation: '1' }, { name: 'B', index_lists: ['L'], equation: '2' }],
		block_reductions: [{ name: 'Total', index_lists: ['L'], operation: 'sum', targets, ...(entries ? { entries } : {}) }],
	});
	for (const text of ['A+B', ' A + B ', 'A + + B']) {
		const raw = of(text, [{ index: { L: 'b' }, targets: 'A' }]);
		assert(checkShape(raw) === raw, 'refused as it is written elsewhere');
		assert(json(new Project(structuredClone(raw)).block_reductions[0].targets) === '["A","B"]', 'what a run reads of it');
		ed.materialiseShorthand(raw);
		assert(json(raw.block_reductions[0].targets) === '["A","B"]' && json(raw.block_reductions[0].entries[0].targets) === '["A"]', json(raw.block_reductions));
		ed.syncDerivedUnits(raw);
		ed.autoLayout(raw);
	}
	const none = of('');
	ed.materialiseShorthand(none);
	assert(json(none.block_reductions[0].targets) === '[]', 'an empty text');
	// A number got as far as the diagram, which went through the blocks of it one by one.
	for (const [wrong, found] of [[5, 'a number'], [true, 'true'], [{ A: 1 }, 'an object in braces']]) {
		for (const raw of [of(wrong), of(['A'], [{ index: { L: 'b' }, targets: wrong }])]) {
			const said = shapeProblems(raw);
			assert(said.length === 1 && said[0].includes(`is ${found}, and should be a list or a text`) && said[0].includes('“targets” of '), json(said));
		}
	}
	for (const fine of [null, [], ['A', 'B'], ['A', null]]) assert(!shapeProblems(of(fine)).length, json(fine));
});

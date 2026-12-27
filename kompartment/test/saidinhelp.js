/**
 * The Help says what is so: the Guide and the (i) panels, set against the code.
 *
 *   node test/run.js "^help: "
 *
 * A guide goes wrong without a sound. A setting is given another name, a tab is
 * added, a solver learns to read a setting, and what was written of them stands
 * there as it did. So what it says of things that the code has a list of -- the
 * tabs, the choices of a setting, who reads what, the keys of a file and of the
 * address, the rows of a settings window -- is asked of that list here, and the
 * words of the sentences are left alone. That each topic of a window is in one,
 * and that the Guide tells nothing of the tool's past, is in ./run.js; the keys
 * of the keyboard are in ./keys.js, the version report in ./versions.js.
 */

import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import { readFileSync } from 'node:fs';
import { APP_TOPICS, appTopic } from '../src/ui/appinfo.js';
import { COMMANDS, GROUPS } from '../src/ui/commands.js';
import { COMPONENTS, STATISTICS, THEMES } from '../src/domain/apps.js';
import { DERIVED_KINDS } from '../src/domain/derived.js';
import { DIS_EQUATION_KEYS, TIMINGS } from '../src/domain/disruption.js';
import { DIALOG_TOPICS, dialogInfo } from '../src/ui/dialoginfo.js';
import { FARF_CHOICE_KEYS, FARF_EQUATION_KEYS, FARF_METHODS, FARF_STRUCTURE_KEYS, SURFACES } from '../src/domain/farfield.js';
import { GSA_METHODS } from '../src/domain/gsa.js';
import { GraphEditor } from '../src/ui/graph.js';
import { INPUT_HEAD, INPUT_KINDS } from '../src/domain/inputs.js';
import { INTERPOLATIONS } from '../src/domain/lookup.js';
import { KINDS } from '../src/ui/savedialog.js';
import { LOCAL_SOLVER_IDS, PORTED_IDS, SOLVER_IDS, SOLVER_INFO, SOLVER_OPTION_INFO, SOLVER_OPTIONS, solverLabel } from '../src/ode/solvers.js';
import { AGGREGATE_OPERATIONS, OPERATIONS } from '../src/domain/reduce.js';
import { PDF_KIND_IDS } from '../src/domain/pdf.js';
import { Project } from '../src/domain/project.js';
import { DIRECTIONS, EXTREMES, RECORDER_KINDS } from '../src/domain/recorders.js';
import { REPORT_PARTS } from '../src/domain/reportcontents.js';
import { SCHEMES } from '../src/domain/availability.js';
import { TABLE_COLUMNS } from '../src/domain/scenes.js';
import { FAILURES, WASTE_EQUATION_KEYS } from '../src/domain/wastepackage.js';
import { blockTopic } from '../src/ui/blockinfo.js';
import { closeInfo, setInfoLinks, showInfo } from '../src/ui/infopanel.js';
import { headingId, parseMarkdown } from '../src/ui/markdown.js';
import { isArranged, unnestBlocks } from '../src/domain/nested.js';
import { modelInHash } from '../src/io/applink.js';
import { panelTopic } from '../src/ui/panelinfo.js';
import { renderInspector } from '../src/ui/inspector.js';
import { run } from '../src/sim/runner.js';
import { shapeLabel } from '../src/ui/shapes.js';
import { simTopic } from '../src/ui/siminfo.js';
import { shapeProblems, unknownKeys } from '../src/domain/modelshape.js';
import * as ed from '../src/domain/edit.js';
import { Part, onPage } from './asking.js';
import { literals, sources } from './lint.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`help: ${name}`, fn]);
const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };
const json = (v) => JSON.stringify(v);
const none = (wrong, what) => assert(!wrong.length, `${what}:\n  ${wrong.join('\n  ')}`);

const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const guide = src('../GUIDE.md');
const page = src('../index.html');
const blocks = parseMarkdown(guide);
/** The Guide without its examples, line for line. */
const prose = guide.replace(/```[\s\S]*?```/g, (code) => code.replace(/[^\n]/g, ''));

/** What stands in the Guide under a heading, down to the next heading of any size. */
function under(heading) {
	const from = blocks.findIndex((b) => b.type === 'heading' && b.text === heading);
	assert(from >= 0, `the Guide has no section called ${heading}`);
	const to = blocks.findIndex((b, k) => k > from && b.type === 'heading');
	return blocks.slice(from + 1, to < 0 ? blocks.length : to);
}
/** The rows of the first table there whose head has these words in it. */
const rowsUnder = (heading, head = '') => under(heading).find((b) => b.type === 'table' && b.head.join(' | ').includes(head))?.rows ?? [];
const textUnder = (heading) => under(heading).filter((b) => b.type === 'paragraph').map((b) => b.text.replace(/\s+/g, ' '));

const bold = (text) => [...text.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => m[1]);
const inCode = (text) => [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
/** A text with straight apostrophes, on one line: the page is typeset and the Guide is not. */
const flat = (text) => text.replace(/’/g, '\'').replace(/\s+/g, ' ').trim();

/** The tabs of the page, by what the address calls each and what stands on it. */
const TABS = [...page.matchAll(/data-tab="(\w+)"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2].trim()]);
const ctx = (solver, sim = {}) => ({ solver, solverLabel, scenarios: ['A', 'B'], scenario: 'A', sim: { start_time: 0, end_time: 1e6, time_unit: 'year', rtol: 1e-6, solver, ...sim } });

// --- a page to draw the panels on ------------------------------------------------------

/** An element with what a panel asks of one beyond a part of a window. */
class Element extends Part {
	constructor(tag) {
		super(tag);
		const names = () => this.className.split(' ').filter(Boolean);
		this.classList.contains = (name) => names().includes(name);
		this.classList.toggle = (name, on) => { this.className = [...names().filter((n) => n !== name), ...(on ? [name] : [])].join(' '); };
	}

	taken(kids) {
		return kids.filter((k) => k != null).map((k) => Object.assign(typeof k === 'object' ? k : { nodeType: 3, textContent: String(k) }, { parentElement: this }));
	}

	append(...kids) { this.kids.push(...this.taken(kids)); }

	prepend(...kids) { this.kids.unshift(...this.taken(kids)); }

	after(...kids) { const { parentElement: up } = this; up.kids.splice(up.kids.indexOf(this) + 1, 0, ...up.taken(kids)); }

	replaceChildren(...kids) { this.kids = this.taken(kids); }

	remove() { this.parentElement.kids = this.parentElement.kids.filter((k) => k !== this); }

	querySelector(name) { return this.all(name.slice(1))[0] ?? null; }
}
const onScreen = (fn) => {
	const make = (tag) => new Element(tag);
	const body = make('body');
	return onPage(fn, {
		make,
		more: {
			document: {
				body, activeElement: body, createElement: make, createElementNS: (_, tag) => make(tag),
				createTextNode: (text) => ({ nodeType: 3, textContent: text }), addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
			},
		},
	});
};

// --- the (i) panels ----------------------------------------------------------------------

/** Every (i) there is, by where it is and what it has to say. */
function everyTopic() {
	const out = [];
	/** What a module has a topic for, among the words written in it. */
	const keys = (file, topic) => [...new Set(literals(src(file)).map((l) => l.text))].filter((k) => /^\w+$/.test(k) && topic(k));
	for (const solver of ['ndf', 'scipy_bdf']) {
		const topic = (k) => simTopic(k, ctx(solver));
		for (const k of new Set([...keys('../src/ui/siminfo.js', topic), ...Object.keys(SOLVER_OPTION_INFO)])) out.push([`the setting ${k}`, topic(k)]);
	}
	for (const at of [{}, { systems: true, sample: true, picking: true }]) {
		for (const k of keys('../src/ui/panelinfo.js', (key) => panelTopic(key, at))) out.push([`the panel ${k}`, panelTopic(k, at)]);
	}
	for (const kind of Object.values(ed.SINGULAR)) out.push([`the block ${kind}`, blockTopic(kind)]);
	for (const id of DIALOG_TOPICS) out.push([`the window ${id}`, dialogInfo(id).topic()]);
	for (const key of APP_TOPICS) out.push([`the app's ${key}`, appTopic(key)]);
	return out;
}

/** Every text in a topic, as it reads once the marks of code and of weight are gone; a fact without a value is not one. */
function textsOf(topic) {
	const { more, facts = [], ...rest } = topic;
	const all = [];
	const walk = (v) => {
		if (typeof v === 'string') all.push(v.replace(/`([^`]+)`|\*\*([^*]+)\*\*/g, '$1$2'));
		else if (v && typeof v === 'object') Object.values(v).forEach(walk);
	};
	walk([rest, facts.filter(([, value]) => value != null && value !== '')]);
	return all;
}

test('every (i) shows all that is written for it, and leads to a section of the Guide', () => {
	const headings = new Set(blocks.filter((b) => b.type === 'heading').map((b) => b.id));
	const wrong = [];
	onScreen(() => {
		const topics = everyTopic();
		assert(topics.length > 150, `${topics.length} topics`);
		let led = null;
		setInfoLinks((heading) => { led = heading; });
		try {
			for (const [where, topic] of topics) {
				showInfo(where, topic);
				const [panel] = document.body.all('info-panel');
				const shown = panel.textContent;
				for (const text of textsOf(topic)) if (!shown.includes(text)) wrong.push(`${where}: “${text}” is not on the panel`);
				led = null;
				panel.all('info-panel-more')[0]?.fire('click');
				if (!led || !headings.has(headingId(led))) wrong.push(`${where} leads to ${json(led)}, and the Guide has no such section`);
				// The section on what the solvers read is for that: anything else has one of its own.
				const [, key] = /^the setting (\w+)$/.exec(where) ?? [];
				if (key && key !== 'advanced' && !SOLVER_OPTION_INFO[key] && led === simTopic('advanced', ctx('ndf')).more) wrong.push(`${where} leads to the settings of the solvers, and is none of them`);
			}
		} finally {
			closeInfo();
			setInfoLinks(null);
		}
	});
	none(wrong, 'an (i) that says less than is written, or leads nowhere');
});

/** A block of each kind, in the states that give its window all of its rows. */
const BOTH = ['Radionuclides', 'Site'];
const MOVE = [{ kind: 'move', from: 'A', to: 'B', fraction: 0.5 }];
const STATES = {
	compartments: [{ initial: 1, index_lists: BOTH }],
	transfers: [{ from: 'A', to: 'B', rate: 'k' }, { from: 'A', to: 'B', rate: 1, multiply_by_donor: false }],
	inflows: [{ to: 'A', rate: 1 }, { to: 'One', rate: 'k', sum_extra_indices: true, index_lists: BOTH }],
	parameters: [{ value: 1, index_lists: BOTH }],
	expressions: [{ equation: 'A', index_lists: BOTH }],
	functions: [{ parameters: ['x'], equation: 'x * 2' }],
	lookups: [{ points: [[0, 1], [1, 2]], index_lists: BOTH }],
	index_reductions: [{ target: 'A', operation: 'percentile', percentile: 50, index_lists: ['Site'] }],
	block_reductions: [{ targets: ['A', 'B'], operation: 'sum', index_lists: BOTH }],
	min_maxes: [{ target: 'A', operation: 'max', index_lists: BOTH }],
	running_means: [{ target: 'A', index_lists: BOTH }],
	snapshots: [{ target: 'A', trigger: 'Dry', initial: 0, index_lists: BOTH }],
	delays: [{ target: 'A', delay: 1, index_lists: BOTH }],
	triggers: [{ first: 'time', second: 1, index_lists: BOTH }],
	events: [{ timing: 'at', at: 1, actions: MOVE }, { timing: 'poisson', rate: 1, actions: MOVE }, { timing: 'trigger', trigger: 'Dry', actions: MOVE }],
	waste_packages: [{ inventory: 1, failure: 'at', fail_at: 1, index_lists: BOTH }],
	farfields: SURFACES.map((surface) => ({ tw: 10, pe: 10, f: 100, surface, method: 'discretized', index_lists: BOTH })),
};
/** What is on show in the settings of a block: the names of its rows, its folds and its switches, and which of them can be set. */
function rowsOf(kind, state) {
	const many = Object.keys(ed.SINGULAR).find((k) => ed.SINGULAR[k] === kind);
	const m = ed.migrateKeys({
		name: 'One of each', systems: ['Near'],
		index_lists: [{ name: 'Site', indices: ['Lake', 'Mire'] }, { name: 'Radionuclides', for_nuclides: true, indices: ['Cs-137', 'I-129'] }],
		compartments: [{ name: 'A', index_lists: BOTH }, { name: 'B', index_lists: BOTH }, { name: 'One', index_lists: ['Radionuclides'] }],
		parameters: [{ name: 'k', value: 0.1, index_lists: ['Site'] }],
		triggers: [{ name: 'Dry', first: 'time', second: 1 }],
		simulation: { start_time: 0, end_time: 10, qa: true },
	});
	(m[many] ??= []).push({ name: 'It', ...structuredClone(state) });
	ed.materialiseShorthand(m);
	ed.syncDerivedUnits(m);
	const all = new Set();
	const settable = new Set();
	onScreen(() => {
		const host = new Element('div');
		renderInspector(host, m, { kind, name: 'It' });
		const look = (node) => {
			const is = (node.className ?? '').split(' ');
			if (['insp-label', 'insp-check', 'panel-section-title'].some((name) => is.includes(name)) && !is.includes('insp-dim')) {
				const name = node.textContent.replace(/ \(default\)$/, '');
				all.add(name);
				if (!node.parentElement.kids.some((k) => k.tagName === 'OUTPUT')) settable.add(name);
			}
			node.kids?.forEach(look);
		};
		look(host);
	});
	return { all, settable };
}

test('the (i) of a block and the Guide name the settings that its window has, and say how it is drawn and where it is kept', () => {
	const wrong = [];
	for (const [many, states] of Object.entries(STATES)) {
		const kind = ed.SINGULAR[many];
		const topic = blockTopic(kind);
		const windows = states.map((state) => rowsOf(kind, state));
		const has = (what, name) => windows.some((w) => w[what].has(name));
		// A setting is named at the head of its line, before the dash: `**From** and **To** — its two ends`.
		const lines = topic.sections.flatMap((s) => s.list ?? []);
		const named = lines.flatMap((line) => [...line.matchAll(/((?:\*\*[^*]+\*\*(?:, | and | or )?)+)[^.*—]{0,20} — /g)].flatMap((m) => bold(m[1])));
		assert(named.length > 5, `${kind}: ${named}`);
		for (const name of named) if (!has('all', name)) wrong.push(`${kind}: the (i) tells of ${name}, and the window has none`);
		// The other way round too, but for the two that are told of as a whole: a barrier's own numbers are explained in its window.
		const told = lines.join('\n');
		if (!['waste_package', 'farfield'].includes(kind)) {
			for (const name of new Set(windows.flatMap((w) => [...w.settable]))) if (!bold(told).includes(name)) wrong.push(`${kind}: the window has ${name}, and the (i) does not say what it is`);
		}
		const facts = Object.fromEntries(topic.facts);
		if (facts['In the model file'] !== `\`${many}\``) wrong.push(`${kind} is kept in ${many}, and not in ${facts['In the model file']}`);
		const shape = many === 'transfers' || many === 'inflows' ? 'arrow' : shapeLabel(ed.defaultShapeFor(kind)).replace(/ \(.*/, '').split(' ').at(-1).toLowerCase();
		if (!facts['On the diagram'].includes(shape)) wrong.push(`${kind} is drawn as a ${shape}, and not as ${facts['On the diagram']}`);
		// The Guide has tables of the settings of three kinds, by the names in their windows; one in capitals is another program's.
		const section = { waste_package: 'Waste packages: the source term with its barriers', farfield: 'What the settings mean', event: 'Events' }[kind];
		const rows = windows.flatMap((w) => [...w.all]).map(flat);
		for (const { rows: table } of section ? under(section).filter((b) => b.type === 'table') : []) {
			for (const name of table.flatMap(([cell]) => bold(cell)).map((text) => flat(text.replace(/<\/?sub>/g, '')))) {
				if (!/^[A-Z0-9]{4,}$/.test(name) && !rows.some((row) => row.startsWith(name))) wrong.push(`${kind}: the Guide has a setting called ${name}, and the window has none`);
			}
		}
	}
	assert(Object.keys(STATES).length === Object.keys(ed.SINGULAR).length, 'a kind without a block here');
	none(wrong, 'an (i) and the window it is in do not agree');
});

// --- the Guide's tables ------------------------------------------------------------------

/** Where the Guide has a table of what there is to choose from, how its names are written there, and what there is. */
const CHOICES = [
	['What it does', 'Tab', bold, TABS.map(([, name]) => name)],
	['Compressed model files', '', bold, KINDS.map((k) => k.label)],
	['A report of the model', 'Part', bold, REPORT_PARTS.map((p) => p.label)],
	['When results are saved', '', bold, simTopic('spacing', ctx('ndf')).sections[0].choices.map(([name]) => name)],
	['Lookup tables', '`interpolation`', inCode, INTERPOLATIONS],
	['When only part of an inventory can move', '`scheme`', inCode, SCHEMES],
	['Reducing a dimension', '`operation`', inCode, OPERATIONS],
	['Numbers read off a finished curve', '`kind`', inCode, DERIVED_KINDS],
	['Blocks that remember', 'Block', bold, RECORDER_KINDS.map((kind) => blockTopic(kind).title)],
	['Distributions', 'Kind', inCode, PDF_KIND_IDS],
	['Global sensitivity', 'Method', bold, Object.values(GSA_METHODS).map((m) => m.short)],
	['The parts of an app', 'Part', bold, Object.values(COMPONENTS).map((c) => c.name)],
	['What a result shows', 'Reads', (cell) => [cell], Object.values(STATISTICS)],
	['How an app looks', 'Style', bold, THEMES.map((t) => t.name)],
	['A scene as a table', 'Column', inCode, TABLE_COLUMNS],
	['The inputs in one table', 'Block', (cell) => cell.toLowerCase().split(', '), INPUT_KINDS.map((kind) => blockTopic(kind).title.toLowerCase())],
];

test('a table of choices in the Guide has each there is, and no other', () => {
	const wrong = [];
	for (const [section, head, names, there] of CHOICES) {
		const told = rowsUnder(section, head).flatMap(([cell]) => names(cell)).map(flat);
		const has = there.map(flat);
		for (const name of has) if (!told.includes(name)) wrong.push(`${section}: nothing is said of ${name}`);
		for (const name of told) if (!has.includes(name)) wrong.push(`${section}: there is no ${name}`);
	}
	// What a kind of file can be written as is in its row; an Ecolego project, in the section on those.
	for (const { label, formats } of KINDS.filter((k) => k.formats.length > 1)) {
		const row = rowsUnder('Compressed model files').find(([cell]) => cell === `**${label}**`)?.[1] ?? '';
		for (const [, format] of formats) {
			const elsewhere = flat(guide).includes(`Save… → ${label} → ${format}`);
			if (!elsewhere && !row.toLowerCase().includes(format.toLowerCase())) wrong.push(`${label} can be written as ${format}, and its row does not say so`);
		}
	}
	const sent = textUnder('Compressed model files').map(bold).find((names) => names.includes('Open in the Data Browser')) ?? [];
	for (const { label, browser = false } of KINDS) if (sent.includes(label) !== browser) wrong.push(`${label} ${browser ? 'can' : 'cannot'} be sent to the Data Browser, and the Guide says otherwise`);
	const [, columns = ''] = /\bwith the columns ([^.]*)\./.exec(textUnder('The inputs in one table').join(' ')) ?? [];
	if (json(inCode(columns)) !== json(INPUT_HEAD)) wrong.push(`the inputs are copied with the columns ${INPUT_HEAD.join(', ')}, and the Guide says ${columns}`);
	const together = rowsUnder('Reducing a dimension').filter((row) => row.at(-1).trim()).flatMap(([cell]) => inCode(cell));
	if (json([...together].sort()) !== json([...AGGREGATE_OPERATIONS].sort())) wrong.push(`blocks are combined by ${AGGREGATE_OPERATIONS}, and the Guide says by ${together}`);
	// What the command box lists beside the commands: in its section, and behind its (i).
	const own = GROUPS.filter((group) => !COMMANDS.some((c) => c.group === group));
	for (const [where, text] of [['the Guide', json(rowsUnder('The command box'))], ['its (i)', json(dialogInfo('command-box').topic())]]) {
		for (const group of own) {
			// By the beginnings of its words: `Examples` is told of as an example.
			const words = group.toLowerCase().split(' ').filter((w) => w.length > 3).map((w) => w.slice(0, 5));
			if (!words.every((w) => text.toLowerCase().includes(w))) wrong.push(`the command box lists ${group}, and ${where} does not say so`);
		}
	}
	none(wrong, 'a table of the Guide and what there is do not agree');
});

// --- the solvers ---------------------------------------------------------------------------

const NUMBERS = 'no one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
const number = (word) => NUMBERS.indexOf(word.toLowerCase());

test('the Guide counts the solvers as they are, and names each as the list does', () => {
	const wrong = [];
	const rows = rowsUnder('Solvers', 'id');
	for (const id of SOLVER_IDS) {
		const row = rows.find((r) => r[1] === `\`${id}\``);
		if (flat(bold(row?.[0] ?? '')[0] ?? '') !== flat(solverLabel(id))) wrong.push(`${id} is “${solverLabel(id)}” in the list, and ${row ? row[0] : 'not in the table'}`);
		else if (/↓/.test(row[0]) !== !!SOLVER_INFO[id].remote) wrong.push(`${id} is ${SOLVER_INFO[id].remote ? '' : 'not '}one that is fetched first, and the table says otherwise`);
	}
	if (rows.length !== SOLVER_IDS.length) wrong.push(`${rows.length} rows for ${SOLVER_IDS.length} solvers`);
	const text = textUnder('Solvers');
	const marked = /\b(\w+) marked ↓/.exec(text.join(' '));
	const fetched = SOLVER_IDS.length - LOCAL_SOLVER_IDS.length;
	if (number(marked?.[1] ?? '') !== fetched) wrong.push(`${fetched} solvers are fetched first, and the Guide says ${marked?.[0] ?? 'nothing of them'}`);
	// Where they come from: how many, and which, and which of them are of one sort.
	const [from] = (text.find((t) => /\bof them come from \[DifferentialEquations\.jl\]/.test(t)) ?? '').split(/\. (?=[A-Z])/);
	const [, count = 'nothing of them'] = /(\w+) of them come from/.exec(from) ?? [];
	const named = inCode(from);
	if (number(count) !== PORTED_IDS.length) wrong.push(`${PORTED_IDS.length} solvers are from DifferentialEquations.jl, and the Guide says ${count.toLowerCase()}`);
	for (const id of PORTED_IDS) if (!named.includes(id)) wrong.push(`${id} is from DifferentialEquations.jl, and the Guide does not say so`);
	// This tool's own is named there for what it takes over from `auto`.
	for (const id of named) if (!PORTED_IDS.includes(id) && id !== 'ndf') wrong.push(`${id} is not from DifferentialEquations.jl`);
	for (const [all, word, list] of from.slice(from.indexOf('**,')).matchAll(/\b(\w+) (?:stiff |non-stiff |more )?[^()]*\(([^()]*)\)/g)) {
		if (number(word) > 0 && number(word) !== inCode(list).length) wrong.push(`${inCode(list).length} are named where the Guide says ${word}: ${all}`);
	}
	none(wrong, 'the Guide on the solvers');
});

/**
 * Which solvers a cell of the Guide's table of settings says read one: those it
 * names, by their ids or by their methods, and those of a kind, all of them --
 * or, where it says more of the kind (`with a Newton iteration`), some.
 */
function readersIn(cell, setting, above) {
	const methods = rowsUnder('Solvers', 'id').map((r) => [inCode(r[1])[0], r[2]]).filter(([id]) => LOCAL_SOLVER_IDS.includes(id));
	const named = (text) => [...inCode(text), ...[...text.matchAll(/\b[A-Z]\w{3,}/g)].flatMap(([word]) => methods.filter(([, method]) => method.includes(word)).map(([id]) => id))];
	const [who, without = ''] = cell.split(/\b(?:except|but)\b/);
	const all = [];
	const some = [];
	for (const part of who.split(',')) {
		const only = /\((\w+) only\)/.exec(part);
		if (only && !setting.toLowerCase().startsWith(only[1])) continue;
		if (/^all\b/.test(part)) all.push(...LOCAL_SOLVER_IDS);
		else if (/\bas above\b/.test(part)) { all.push(...above.all); some.push(...above.some); }
		else if (/\bevery stiff solver\b/.test(part)) all.push(...LOCAL_SOLVER_IDS.filter((id) => /^stiff\b/.test(solverLabel(id))));
		else if (/\bthe vendored methods\b/.test(part)) (/\bmethods (?:with|that)\b/.test(part) ? some : all).push(...PORTED_IDS);
		else all.push(...named(part));
	}
	const not = named(without);
	return { all: all.filter((id) => !not.includes(id)), some: some.filter((id) => !not.includes(id)), not };
}

test('the Guide says of each setting of the solvers which of them read it', () => {
	const wrong = [];
	const key = Object.fromEntries(Object.entries(SOLVER_OPTION_INFO).map(([k, info]) => [info.label, k]));
	const told = new Set();
	let above = null;
	for (const [cell, , who] of rowsUnder('The solver\'s own settings', 'read by')) {
		let row = null;
		for (const label of bold(cell)) {
			told.add(label);
			if (!key[label]) { wrong.push(`no setting is called ${label}`); continue; }
			row = readersIn(who, label, above);
			for (const id of LOCAL_SOLVER_IDS) {
				const reads = (SOLVER_OPTIONS[id] ?? []).includes(key[label]);
				if (reads && ![...row.all, ...row.some].includes(id)) wrong.push(`${id} reads ${label}, and the Guide says it is ${who}`);
				if (!reads && row.all.includes(id)) wrong.push(`${id} does not read ${label}, and the Guide says it is ${who}`);
				if (reads && row.not.includes(id)) wrong.push(`${id} reads ${label}, and the Guide says it does not`);
			}
		}
		above = row;
	}
	for (const label of Object.keys(key)) if (!told.has(label)) wrong.push(`nothing is said of ${label}`);
	// What is above them whatever solver is chosen: on the page, in the Guide and behind the (i).
	const app = src('../src/ui/app.js');
	const fold = /className: 'sim-solver-opts' \},([\s\S]*?)\);\n/.exec(app)[1];
	const first = [...fold.matchAll(/\w+Field\('(\w+)'/g)].map((m) => new RegExp(`\\n\\t${m[1]}: '([^']+)'`).exec(app)[1]);
	assert(first.length > 2, first.join());
	const [intro] = textUnder('The solver\'s own settings');
	const inItalics = [...intro.matchAll(/(?<!\*)\*([^*]+)\*(?!\*)/g)].map((m) => m[1]);
	if (json(inItalics) !== json(first)) wrong.push(`first come ${first.join(', ')}, and the Guide says ${inItalics.join(', ') || 'nothing of them'}`);
	const counted = (where, text) => {
		const counts = [...text.matchAll(/\b(\w+) settings\b/g)].map((m) => number(m[1])).filter((n) => n >= 0);
		if (json(counts) !== json([first.length])) wrong.push(`there are ${first.length} of them, and ${where} says ${counts.map((n) => NUMBERS[n]).join(', ') || 'no number'}`);
	};
	counted('the Guide', intro);
	counted('the (i)', simTopic('advanced', ctx('ndf')).lead);
	for (const id of SOLVER_IDS) {
		const facts = simTopic('advanced', ctx(id)).facts.map(([label]) => label);
		if (json(facts.slice(0, facts.indexOf('Solver'))) !== json(first)) wrong.push(`${id}: the (i) begins with ${facts.slice(0, facts.indexOf('Solver')).join(', ') || 'the solver'}`);
	}
	none(wrong, 'the Guide on what the solvers read');
});

test('what the Help says of the two tolerances is how the solvers weigh them', () => {
	const wrong = [];
	// One store runs into another, with next to no absolute tolerance and with one of a fifth of what the
	// relative one allows there: the numbers are others only where the two are added up.
	const numbers = (solver, abstol) => json(run(new Project({
		name: 'Two', compartments: [{ name: 'A', initial: 1 }, { name: 'B', initial: 1 }],
		transfers: [{ name: 'T', from: 'A', to: 'B', rate: '0.7 * (1 + 0.3 * sin(time))' }],
		simulation: { start_time: 0, end_time: 1, output_points: 5, spacing: 'linear', solver, rtol: 1e-6, abstol },
	})).y);
	const added = LOCAL_SOLVER_IDS.filter((id) => numbers(id, 1e-12) !== numbers(id, 1e-7));
	if (json([...added].sort()) !== json([...PORTED_IDS].sort())) wrong.push(`the two are added up by ${added}`);
	const said = json(simTopic('abstol', ctx('ndf')).sections);
	const [, sum = ''] = /\blarger\b[^()]*\(([^()]*\bsum\b[^()]*)\)/.exec(said) ?? [];
	for (const whose of ['DifferentialEquations.jl', 'SciPy']) if (!sum.includes(whose)) wrong.push(`the (i) does not say that the solvers of ${whose} take the sum, and the others the larger`);
	// The Guide's compartment with its own: down to where the relative one governs what there is of it.
	const about = under('A tolerance for one compartment');
	const example = JSON.parse(about.find((b) => b.type === 'code').text);
	const [rtol, ...until] = inCode(textUnder('A tolerance for one compartment').find((t) => /^At a relative tolerance of/.test(t)) ?? '').map(Number);
	const to = [example, ...example.entries].map((own) => own.abstol / rtol);
	const right = until.length === to.length && to.every((v, k) => Math.abs(until[k] / v - 1) < 1e-9);
	if (!right) wrong.push(`the relative tolerance governs down to ${to.join(' and ')}, and the Guide says ${until.join(' and ')}`);
	none(wrong, 'the Help on the tolerances');
});

// --- the file and the address --------------------------------------------------------------

/** What is wrong with a model, or a part of one, as it is written: its form, and the keys that are not read. */
const unread = (raw) => {
	const m = ed.migrateKeys(isArranged(raw) ? unnestBlocks(raw) : structuredClone(raw));
	return [...shapeProblems(m), ...unknownKeys(m).map((u) => u.message)];
};

test('the Guide has a model file as it is read and written: each kind of block, its settings, and every example', () => {
	const wrong = [];
	const row = Object.fromEntries(rowsUnder('The project format', 'Key').map(([key, what]) => [inCode(key)[0], what]));
	for (const key of Object.keys(row)) if (unread({ [key]: null }).length) wrong.push(`a file has no ${key}`);
	// What the row of a kind has all of: what its settings can be set to, and, of the barriers and the events, the settings.
	const set = { transfers: ['null'], min_maxes: EXTREMES, triggers: DIRECTIONS, farfields: [...FARF_METHODS, ...SURFACES], waste_packages: FAILURES, events: TIMINGS };
	const settings = { farfields: [...FARF_EQUATION_KEYS, ...FARF_STRUCTURE_KEYS, ...FARF_CHOICE_KEYS], waste_packages: WASTE_EQUATION_KEYS, events: DIS_EQUATION_KEYS };
	for (const many of Object.keys(ed.SINGULAR)) {
		if (!row[many]) { wrong.push(`a file has ${many}, and the table has no such row`); continue; }
		const told = inCode(row[many]).filter((word) => /^[a-z][\w-]*$/.test(word));
		for (const word of told) {
			const m = ed.migrateKeys({ [many]: [{ name: 'It', [word]: 1 }] });
			const written = Object.keys(m[many][0]).filter((k) => k !== 'name');
			if (!written.includes(word)) wrong.push(`${many}: ${word} is written as ${written.join(' and ')}`);
			else if (unknownKeys(m).length && !set[many]?.includes(word)) wrong.push(`${many}: ${word} is neither a setting nor what one is set to`);
		}
		for (const word of [...set[many] ?? [], ...settings[many] ?? []]) if (!told.includes(word)) wrong.push(`${many}: nothing is said of ${word}`);
	}
	// An example is a file or some of its keys, without the braces around them: a whole one, the simulation's, a block of some kind or a list.
	let section = '';
	let n = 0;
	for (const b of blocks) {
		if (b.type === 'heading') section = b.text;
		if (b.type !== 'code' || b.language !== 'json') continue;
		n += 1;
		try {
			const piece = JSON.parse(/^\s*\{/.test(b.text) ? b.text : `{${b.text}}`);
			const said = [piece, { simulation: piece }, ...[...Object.keys(ed.SINGULAR), 'index_lists'].map((many) => ({ [many]: [piece] }))].map(unread);
			if (said.every((problems) => problems.length)) wrong.push(`the example under ${section}: ${said[0].join('; ')}`);
		} catch (e) { wrong.push(`the example under ${section}: ${e.message}`); }
	}
	assert(n > 20, `${n} examples`);
	none(wrong, 'the Guide and what is in a file do not agree');
});

test('the Guide tells of each key that the page reads in its address, and of no other', () => {
	const wrong = [];
	const read = new Set(sources(fileURLToPath(new URL('../src', import.meta.url)))
		.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/(?:params|URLSearchParams\([^)]*\))\.(?:get|has)\('(\w+)'\)/g)].map((m) => m[1])));
	assert(read.has('tab') && read.has('rb') && read.size > 8, [...read].join());
	const [text] = textUnder('URL parameters');
	const keys = (list) => list.flatMap((t) => [...t.matchAll(/[?&](\w+)/g)].map((m) => m[1]));
	const told = new Set(keys(inCode(text)));
	for (const key of read) if (!told.has(key)) wrong.push(`the page reads ${key}, and the section does not have it`);
	for (const key of told) if (!read.has(key)) wrong.push(`the page does not read ${key}`);
	if (!inCode(text).some((t) => modelInHash(t) === t.slice(3) && t.length > 3)) wrong.push('nothing is said of the model that the address carries');
	// The tabs are in brackets after the key that opens one.
	const [, tabs] = /`\?tab=\w+`[^(·]*\(([^)]*)\)/.exec(text) ?? [null, ''];
	if (json(inCode(tabs).sort()) !== json(TABS.map(([id]) => id).sort())) wrong.push(`the tabs are ${TABS.map(([id]) => id).join(', ')}, and the section has ${inCode(tabs).join(', ')}`);
	for (const key of new Set(keys(inCode(prose)))) if (!read.has(key)) wrong.push(`the Guide has an address with ${key}, which the page does not read`);
	none(wrong, 'the keys of the address');
});

// --- the names on the page --------------------------------------------------------------------

test('the names the Guide gives to a way through the menus are on the page', () => {
	const wrong = [];
	// Every text the page is made with, as it reads: with the arrows and the dots of a menu taken away.
	const plain = (text) => text.replace(/\\u([0-9a-f]{4})/gi, (_, code) => String.fromCharCode(parseInt(code, 16))).replace(/\\'/g, '\'').replace(/[▸▾…]/g, '').replace(/\s+/g, ' ').trim();
	const there = new Set([...page.matchAll(/>([^<>]+)</g)].map((m) => plain(m[1])));
	for (const file of sources(fileURLToPath(new URL('../src', import.meta.url)))) for (const l of literals(readFileSync(file, 'utf8'))) there.add(plain(l.text));
	const ways = [...prose.matchAll(/(?<!\*)(\*{1,2})(?![\s*])((?:[^*\n]|\n(?!\n))*?(?:▸|→)(?:[^*\n]|\n(?!\n))*?)\1(?!\*)/g)];
	assert(ways.length > 60, `${ways.length} ways`);
	for (const { 2: way, index } of ways) {
		for (const name of way.split(/[▸→·]/).map(plain)) {
			// Some have a name of the model's own in them, *Leave Lake*, or a time or a count, which is one of many.
			if (!name || /[\d:]/.test(name) || there.has(name) || there.has(name.split(' ')[0]) && /^Leave /.test(name)) continue;
			wrong.push(`line ${prose.slice(0, index).split('\n').length}, ${flat(way)}: nothing on the page is called ${name}`);
		}
	}
	// The menu of the diagram: each kind of block that it adds, in the table's words.
	const editor = Object.assign(Object.create(GraphEditor.prototype), { project: ed.migrateKeys({ name: 'M' }), system: '', picked: new Set(), hooks: {}, bar: { shown: true } });
	const told = plain(json(rowsUnder('The right-click menus')));
	const at = { x: 0, y: 0 };
	for (const { label } of [...editor._canvasMenu(at), ...editor._otherBlockItems(at)]) if (label && !told.includes(plain(label))) wrong.push(`the diagram's menu has ${label}, and the table does not`);
	none(wrong, 'a way in the Guide that cannot be gone');
});

test('nothing the Guide or a message says is of a panel or a button that the page has not got', () => {
	const wrong = [];
	const gone = /\b(?:inspector|rail|all settings)\b/i;
	guide.split('\n').forEach((line, k) => { if (gone.test(line)) wrong.push(`GUIDE.md:${k + 1}: ${line.trim()}`); });
	const root = fileURLToPath(new URL('..', import.meta.url));
	for (const file of sources(join(root, 'src'))) {
		// A module's address and an element's id are names in the program, and nobody reads them.
		for (const { text } of literals(readFileSync(file, 'utf8'))) if (gone.test(text) && !/^[#./]\S*$/.test(text)) wrong.push(`${relative(root, file)}: ${text.trim()}`);
	}
	none(wrong, 'a word for what is not on the page');
});

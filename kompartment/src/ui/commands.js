/**
 * Finding a command by name: the rules, and the names, without a page.
 *
 * What the command box (./commandbox.js) offers is anything that has a name
 * and can be done or gone to: what the header's buttons do, the tabs, the
 * analyses, the settings of a run, the diagram's own menus, the blocks of the
 * model, the bundled examples and the sections of the Help. A name typed in
 * part finds it wherever it is, which is what a tool with this many places
 * needs most from somebody who does not have them all in mind.
 *
 * The commands with a button or a key of their own are named here (`COMMANDS`);
 * the page says what each does and whether it can be done now, and adds what
 * depends on the model (`commandsNow` in ./app.js). One that cannot be done is
 * listed with the reason, like an analysis that has to wait (./analyses.js).
 */

import { fold, matchRanges } from './helpsearch.js';

/**
 * @typedef {object} Command
 * @property {string} id       its own name, which nothing else has
 * @property {string} label    what it is called, as its button or menu says it
 * @property {string} group    the heading it is under
 * @property {string} [what]   what it does, in half a sentence
 * @property {string} [keys]   the keys that do the same, as a Mac writes them: '⇧⌘S'
 * @property {string} [words]  what somebody may call it who does not know its name
 * @property {string} [why]    the reason it cannot be done now, or ''
 * @property {boolean} [on]    for a switch: whether it is on
 * @property {boolean} [found] offered only once something is typed: one of many
 * @property {string} [kind]   the kind of block it goes to, for its picture
 * @property {() => void} run
 */

/** The commands with a button, a key or a window of their own, group by group. */
export const COMMANDS = [
	{
		group: 'File',
		items: [
			{ id: 'start', label: 'Start window', what: 'the examples with pictures, and earlier work', words: 'gallery template examples recent home welcome open again kept put aside history backup autosave draft recover restore lost' },
			{ id: 'new', label: 'New model', what: 'an empty canvas, with the settings of a run filled in', words: 'blank empty create start over scratch' },
			{ id: 'open', label: 'Open…', what: 'a model from a file', words: 'load file json eco eas ecolego zip' },
			{ id: 'import', label: 'Import…', what: 'blocks, values or a run from another file into this model', words: 'merge excel xlsx hdf5 data' },
			{ id: 'save', label: 'Save', keys: '⌘S', what: 'back to the file the model came from', words: 'write store' },
			{ id: 'save-as', label: 'Save as…', keys: '⇧⌘S', what: 'asks where to put it', words: 'copy rename' },
			{ id: 'export', label: 'Save or export…', what: 'the model, its results or both, in the format you choose', words: 'csv excel xlsx spreadsheet hdf5 matlab eco ecolego download report document word docx latex tex html pdf print' },
			{ id: 'share', label: 'Share as a link…', what: 'the model and its app in one address', words: 'url send' },
			{ id: 'changes', label: 'What has changed since it was opened', what: 'every difference, as a report', words: 'changes version diff compare edits edited history' },
			{ id: 'compare', label: 'Compare with another file…', what: 'every difference between two models, as a report', words: 'version diff' },
		],
	},
	{
		group: 'Edit',
		items: [
			{ id: 'undo', label: 'Undo', keys: '⌘Z', what: 'takes back the last edit', words: 'back revert' },
			{ id: 'redo', label: 'Redo', keys: '⇧⌘Z', what: 'puts back what Undo took', words: 'again forward' },
			{ id: 'cut', label: 'Cut', keys: '⌘X', what: 'what is selected on the diagram, to be pasted elsewhere', words: 'move blocks' },
			{ id: 'copy', label: 'Copy', keys: '⌘C', what: 'what is selected on the diagram', words: 'duplicate clone blocks clipboard' },
			{ id: 'paste', label: 'Paste', keys: '⌘V', what: 'the blocks last copied or cut, into the middle of the diagram', words: 'insert blocks clipboard' },
			{ id: 'delete', label: 'Delete', keys: 'Del', what: 'what is selected on the diagram', words: 'remove erase clear blocks' },
			{ id: 'name', label: 'Name and description', what: 'what the model is called, and what it is', words: 'title author rename' },
			{ id: 'references', label: 'Limits and data…', what: 'lines and measured points to hold the curves against', words: 'limit guideline measured measurements observed observations' },
			{ id: 'times', label: 'Saved times…', what: 'when the results are reported', words: 'output points grid series spacing' },
			{ id: 'endpoints', label: 'Endpoints…', what: 'the outputs that matter, which a large run keeps', words: 'keep outputs choose' },
		],
	},
	{
		group: 'Run',
		items: [
			{ id: 'run', label: 'Run', keys: '⌘Enter', what: 'solves the model', words: 'simulate solve start calculate compute' },
			{ id: 'stop', label: 'Stop', what: 'gives up the run under way', words: 'cancel abort interrupt break off' },
			{ id: 'auto', label: 'Auto-run', what: 'runs again after every edit', words: 'automatic' },
			{ id: 'app', label: 'Run app', what: 'the model’s app by itself, as somebody using it sees it', words: 'launch preview' },
		],
	},
	{
		group: 'Show',
		items: [
			{ id: 'panel', label: 'Left panel', what: 'the settings, the tree of the model and Information', words: 'sidebar hide fold' },
			{ id: 'ask', label: 'Ask the model…', what: 'what reads a block, what it needs, what nothing reads, what is only data', words: 'question query search find filter blocks used uses unused depends on dependencies references where' },
			{ id: 'full', label: 'Full window', what: 'the tool alone, without the site’s header and footer', words: 'screen maximise' },
			{ id: 'light', label: 'Light colours', words: 'theme mode bright colors appearance change switch' },
			{ id: 'dark', label: 'Dark colours', words: 'theme mode night colors appearance change switch' },
			{ id: 'system', label: 'Colours as the system has them', words: 'theme mode automatic colors appearance change switch' },
		],
	},
	{
		group: 'Help',
		items: [
			{ id: 'guide', label: 'Guide', what: 'what the tool does, and how to work it', words: 'manual documentation' },
			{ id: 'steps', label: 'Your first model, step by step', what: 'a new model, with what to do next said as you go', words: 'tutorial tour learn begin introduction getting started' },
			{ id: 'keys', label: 'The keys', what: 'every key the tool answers to', words: 'keyboard shortcuts' },
			{ id: 'internals', label: 'How it works', what: 'the machinery behind it', words: 'internals documentation method' },
			{ id: 'verify', label: 'Verify the installation…', what: 'problems with known answers, solved here and set against them', words: 'validation validate test quality assurance qa accuracy benchmark correct trust record' },
			{ id: 'about', label: 'About Kompartment…', what: 'which copy this is, what it runs on, its licence and how to cite it', words: 'version build licence license credits citation cite system information browser engine third-party help support' },
		],
	},
];

/** What there is behind each tab, by its own name for itself, and what else it is called. */
export const TABS = {
	build: { what: 'the diagram of the model', words: 'diagram canvas draw' },
	matrix: { what: 'the transfers as a grid', words: 'interaction' },
	indexlists: {
		what: 'the nuclides, and what else the model is worked out over',
		words: 'nuclides radionuclides contaminants materials elements half-life half-lives decay chains icrp dimensions',
	},
	inputs: { what: 'every number of the model in one table, to type or paste', words: 'parameters values numbers' },
	chart: { what: 'the results as curves', words: 'graph plot curves results' },
	table: { what: 'the results as numbers', words: 'numbers results values' },
	app: { what: 'a front of your own on the model, for somebody else to use', words: 'dashboard sliders buttons interface scenes map 3d' },
	model: { what: 'the model as text, to read or edit', words: 'text source file' },
	code: { what: 'what the equations become, and the Jacobian', words: 'equations jacobian javascript' },
	help: { what: 'the Guide, and how it works', words: 'manual documentation' },
};

/** What else the settings of a run are called, beside the name each has in the model's file. */
export const SETTING_WORDS = {
	scenario: 'case variant future',
	start_time: 'begin beginning first',
	end_time: 'stop finish final last duration length long horizon',
	output_points: 'number of saved reported times',
	spacing: 'logarithmic log linear grid output saved times',
	time_unit: 'years days hours seconds',
	solver: 'method integrator ode stiff julia scipy',
	rtol: 'relative tolerance precision accuracy error',
	abstol: 'absolute tolerance precision accuracy error',
	non_negative: 'below zero nought',
	mass_balance: 'check audit budget',
	split: 'parallel cores independent',
	switch_times: 'steps discontinuities on off',
	min_change_time: 'interval interpolate speed faster',
};

/** What else the kinds of block the bar over the diagram adds are called. */
export const BLOCK_WORDS = {
	compartment: 'box stock state volume inventory',
	expression: 'equation formula calculation variable',
	parameter: 'constant input number value',
	system: 'group folder module',
};

/** What else the items of the diagram's own menus are called, by the way through the menu to each. */
const MENU_WORDS = {
	'1-D transport': 'advection dispersion diffusion column pipe layers',
	'Far-field pathway': 'rock fracture geosphere matrix diffusion farfcomp',
	'Waste packages': 'canister container failure term near field release',
	'Lookup table': 'time series curve interpolate',
	Event: 'disruption',
	'Reduce over an index': 'sum total aggregate',
	'Combine blocks': 'sum total aggregate',
	'Recorder: Running mean': 'average',
	'Auto-layout': 'arrange align tidy order',
	'Fit to view': 'zoom whole all',
	'Zoom in': 'larger closer',
	'Zoom out': 'smaller',
};

/** What the kinds of block are that a menu names and does not explain, by the same. */
const MENU_WHAT = {
	'Lookup table': 'a value read off a series of points',
	Function: 'arithmetic written once and called from any equation',
	'1-D transport': 'a chain of layers, for transport through soil or sediment',
	'Far-field pathway': 'transport along a fracture in rock',
	Event: 'something that happens at a time, or when a trigger fires',
	'Waste packages': 'the source term with its barriers',
	'Reduce over an index': 'the sum, the mean or the extreme of one block',
	'Combine blocks': 'several blocks in one, index by index',
	'Recorder: Min/max': 'the largest or the smallest a block has been',
	'Recorder: Running mean': 'the mean of a block over the time so far',
	'Recorder: Snapshot': 'a block as it was when a trigger last fired',
	'Recorder: Delay': 'a block as it was a given time ago',
	'Recorder: Trigger': 'the instant one expression crosses another',
};

/** What else a whole group is called. */
const GROUP_WORDS = { Add: 'create insert new', 'Go to': 'show see view', Analyse: 'analysis analyze run', Help: 'documentation' };

/**
 * What is only to be read, or to be opened in place of the model on screen. These
 * come after the rest where a word that was typed is a word of both: `sweep` is the
 * analysis first, and then the section of the Guide on it, though that begins with it.
 */
const ELSEWHERE = new Set(['Examples', 'Guide', 'How it works']);

/** What puts another model in the place of the one on screen, or something into it: by its heading, or by its own name. */
const CHANGES = new Set(['Add', 'Examples', 'Opened lately', 'Kept in this browser']);
const CHANGING = new Set(['new', 'undo', 'redo', 'cut', 'paste', 'delete']);

/**
 * Whether a command does something at once, with no window before it, that has to be
 * taken back where it was not meant: to the model on screen, or a switch turned over. One that
 * only comes near what was typed is then not marked for Enter: `paste` with a letter
 * wrong is not to be a new set of waste packages.
 */
export const actsAtOnce = (command) => CHANGES.has(command.group) || CHANGING.has(command.id) || command.on !== undefined;

/** The groups in the order the box lists them. */
export const GROUPS = ['File', 'Edit', 'Add', 'Go to', 'Run', 'Analyse', 'Show', 'Settings', 'Blocks', 'Opened lately', 'Kept in this browser', 'Examples', 'Help', 'Guide', 'How it works'];

/** Commands from everywhere, group by group, each group's in the order they came. */
export function inOrder(commands) {
	const place = (c) => { const k = GROUPS.indexOf(c.group); return k < 0 ? GROUPS.length : k; };
	return commands.map((c, k) => [place(c), k, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, , c]) => c);
}

/** The commands above as things stand: what each does, and why one cannot. */
export function named(does, waits = {}, on = {}) {
	return COMMANDS.flatMap(({ group, items }) => items
		.filter((it) => does[it.id])
		.map((it) => ({ ...it, group, why: waits[it.id] || '', on: on[it.id], run: does[it.id] })));
}

/**
 * The items of one of the tool's menus as commands, a menu inside it opened
 * out: `Transfer labels ▸ rate` is "Transfer labels: rate". The menu is asked
 * for again when one is chosen, since its items are about the model and the
 * view as they were when it was made.
 *
 * @param {() => import('./menu.js').MenuItem[]} menu
 * @param {{id: string, group: string, name?: (path: string) => string, words?: string, found?: boolean}} as
 * @returns {Command[]}
 */
export function fromMenu(menu, { id, group, name = (path) => path, words = '', found = false }) {
	const leaves = (items, path = []) => items.flatMap((item) => {
		if (!item?.label) return [];
		const here = [...path, item.label.replace(/…$/, '')];
		if (item.items) return item.disabled ? [] : leaves(item.items, here);
		return [{ item, path: here.join(': ') }];
	});
	return leaves(menu()).map(({ item, path }) => ({
		id: `${id}:${path}`,
		label: `${name(path)}${item.label.endsWith('…') ? '…' : ''}`,
		group,
		what: MENU_WHAT[path],
		words: `${words} ${MENU_WORDS[path] ?? ''}`,
		found,
		on: item.checked === undefined ? undefined : !!(typeof item.checked === 'function' ? item.checked() : item.checked),
		why: item.disabled ? String(item.note || item.title || 'Not as things stand.') : '',
		run: () => leaves(menu()).find((l) => l.path === path && !l.item.disabled)?.item.onPick?.({}),
	}));
}

/** The keys as this computer writes them: a Mac's signs, or the words elsewhere. */
export function keysAs(keys, mac) {
	if (!keys || mac) return keys ?? '';
	const held = [['⌘', 'Ctrl+'], ['⌥', 'Alt+'], ['⇧', 'Shift+']].filter(([sign]) => keys.includes(sign));
	return held.map(([, word]) => word).join('') + keys.replace(/[⌘⌥⇧]/g, '');
}

/** Whether this is a Mac, an iPhone or an iPad, whose keys have those signs. */
export function onMac(nav = globalThis.navigator) {
	return /mac|iphone|ipad/i.test(nav?.userAgentData?.platform || nav?.platform || '');
}

// --- finding ------------------------------------------------------------------

const LETTER = /[\p{L}\p{N}]/u;
const UPPER = /\p{Lu}/u;
const LOWER = /\p{Ll}/u;
const DIGIT = /\p{N}/u;

/**
 * Where the words of a name begin. A block's name has no spaces in it: its
 * words are parted by `_` and `.`, by a capital after a small letter, and
 * between letters and digits -- `WellConc` is well and conc, `Cs-137` is cs
 * and 137.
 */
export function wordStarts(text) {
	const out = [];
	let before = '';
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (LETTER.test(ch) && (!LETTER.test(before) || (UPPER.test(ch) && LOWER.test(before))
			|| DIGIT.test(ch) !== DIGIT.test(before))) out.push(i);
		before = ch;
	}
	return out;
}

/**
 * Commands made ready to be looked through: their names folded as the search
 * of the Help folds them, and taken apart into words, once for a list that is
 * looked through at every letter.
 *
 * @param {Command[]} commands
 */
export function ready(commands) {
	return commands.map((command, order) => {
		const folded = fold(command.label);
		const starts = wordStarts(command.label);
		// `Sub-system` is what somebody who types `subsystem` means, and `half-life` goes by halflife.
		const joined = `${folded} ${fold(command.words ?? '')}`.match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)+/gu) ?? [];
		const words = ` ${[fold(command.words ?? ''), ...joined.map((w) => w.replace(/-/g, ''))].join(' ')}`;
		const group = ` ${fold(command.group)} ${GROUP_WORDS[command.group] ?? ''}`;
		return {
			command, order, folded, starts: new Set(starts), initials: starts.map((i) => folded[i]).join(''), words, group,
			says: fold(command.what ?? '').split(/[^\p{L}\p{N}]+/u),
			whole: [...starts.map((at, k) => folded.slice(at, starts[k + 1]).replace(/[^\p{L}\p{N}].*/u, '')), ...`${words}${group}`.split(' ')].filter(Boolean),
		};
	});
}

/**
 * How well a word that was typed fits a command: the name begins with it, a
 * word of the name does, it is somewhere in the name, it is the first letters
 * of the name's words, or it is one of the other words the command goes by.
 * Nought is not at all.
 *
 * Somewhere in the name is for a block's, whose words run together. In a title of
 * something to read or to open, three letters out of the middle of a word are no
 * word of it: `end time` is not *A time-dependent driver*.
 */
function fits(entry, term) {
	let best = 0;
	const inside = term.length > 3 || !ELSEWHERE.has(entry.command.group) ? 50 : 0;
	for (let at = entry.folded.indexOf(term); at >= 0; at = entry.folded.indexOf(term, at + 1)) {
		const how = at === 0 ? 100 : entry.starts.has(at) ? 80 : inside;
		if (how > best) best = how;
		if (best >= 80) break;
	}
	if (best < 45 && term.length > 1 && entry.initials.startsWith(term)) best = 45;
	if (!best && entry.words.includes(` ${term}`)) best = 35;
	if (!best && entry.group.includes(` ${term}`)) best = 20;
	return best;
}

/** The words of what was typed, folded, each to be found on its own; a question mark after one is no part of it. */
export const typed = (query) => [...new Set(fold(query).split(/[\s\u2026]+/).map((w) => w.replace(/[?!,;:]+$/, '')).filter(Boolean))];

/**
 * Small words, which say nothing of what is wanted in a whole sentence: `how do I
 * run the model` is Run. A name that has one is the better for it, and typed by
 * themselves they are words like any other.
 */
const SMALL = new Set(('a an the this that these those my your our its it i we you me us to of in on at by for from with '
	+ 'into and or is are be was were do does did can could how what where which when want please').split(' '));

/**
 * A word typed as one of many, as one of them: `scenarios` finds what is called
 * Scenario too. Only as a whole word of the command: `sens` on the way to
 * `sensitivity` is not several of what begins with `sen`.
 */
const oneOfThem = (term) => (term.length > 3 && /[^s]s$/.test(term) ? term.slice(0, -1) : '');

/** How well one of the words fits a command: as it was typed or, a little less, as one of many. */
const fitOf = (entry, { term, one }) => Math.max(fits(entry, term), one && entry.whole.includes(one) ? fits(entry, one) - 5 : 0);

/** What a word of what is said of a command counts for, where another is the command's own. */
const SAID = 10;

/** Whether a fit is a word of the command, and not a piece of one or its heading. */
const isWord = (how) => how >= 75 || (how >= 30 && how <= 45);

/** The words to mark in a command's name. */
const marksOf = (entry, words) => words.flatMap(({ term, one }) => (entry.whole.includes(one) ? [term, one] : [term]));

/**
 * The commands every word that was typed fits, the best first: those that one of the
 * words is a word of, in the name or among the others they go by, before what there is
 * to read or to open instead (`ELSEWHERE`).
 *
 * In a sentence the small words rule nothing out, and a word may be one of what is said
 * of the command where another is its own: `run the model` is Run, which solves the
 * model. Where nothing has them all, those that come nearest are the answer: `near`, and
 * `part` where the first of them has not something for every word either.
 *
 * @param {ReturnType<typeof ready>} entries
 * @param {string} query
 * @param {{most?: number}} [opts] how many are handed back; `total` counts all
 * @returns {{rows: Array<{command: Command, ranges: number[][]}>, total: number, near: boolean, part: boolean}}
 */
export function findCommands(entries, query, { most = 60 } = {}) {
	const terms = typed(query);
	if (!terms.length) return { rows: [], total: 0, near: false, part: false };
	const whole = fold(query).trim().replace(/\s+/g, ' ');
	const small = terms.every((t) => SMALL.has(t)) ? [] : terms.filter((t) => SMALL.has(t));
	const words = terms.filter((t) => !small.includes(t)).map((term) => ({ term, one: oneOfThem(term) }));
	const hits = [];
	for (const entry of entries) {
		let sum = small.filter((t) => entry.whole.includes(t)).length;
		let own = false;
		let word = false;
		for (const it of words) {
			let how = fitOf(entry, it);
			own ||= how > 0;
			if (!how && entry.says.some((w) => w.startsWith(it.term) || (it.one && w === it.one))) how = SAID;
			if (!how) { own = false; break; }
			sum += how;
			word ||= isWord(how);
		}
		if (!own) continue;
		const name = entry.folded.replace(/[\u2026.]+$/, '');
		// What was typed as one: the name itself, its beginning, a run of it.
		const as = name === whole ? 60 : name.startsWith(whole) ? 30 : name.includes(whole) ? 15 : 0;
		// Between two that fit as well, the shorter name; one of many after the
		// commands, which are what the box is for; and what cannot be done now
		// after what can, unless its own name was typed: Enter on it does nothing.
		const score = sum / words.length + as - Math.min(name.length, 60) / 20
			- (entry.command.found ? 8 : 0) - (entry.command.why ? 61 : 0);
		hits.push({ entry, score, here: word && !ELSEWHERE.has(entry.command.group) });
	}
	if (!hits.length) return nearest(entries, words);
	hits.sort((a, b) => b.here - a.here || b.score - a.score || a.entry.order - b.entry.order);
	return {
		rows: hits.slice(0, most).map(({ entry }) => ({ command: entry.command, ranges: matchRanges(entry.folded, [whole, ...marksOf(entry, words)]) })),
		total: hits.length, near: false, part: false,
	};
}

/**
 * Whether a word is another with one slip of the finger in it: a letter too many,
 * one too few, another in its place, or two that have changed places. The
 * beginning of a longer word will do, since it may not be typed to its end.
 */
function slipped(term, word) {
	if (term.length < 4) return false;
	let at = 0;
	while (at < term.length && term[at] === word[at]) at += 1;
	const rest = (from, to) => word.startsWith(term.slice(from), to);
	return rest(at + 1, at) || rest(at, at + 1) || rest(at + 1, at + 1)
		|| (term[at] === word[at + 1] && term[at + 1] === word[at] && rest(at + 2, at + 2));
}

/** How many are listed of what only comes near. */
const NEAR = 8;

/**
 * What comes nearest where nothing has every word: what has the most of them, one
 * that few commands have counting for more than one that many do. A word nothing has
 * is taken for the one it is a slip of the finger from.
 */
function nearest(entries, words) {
	const found = new Map();
	for (const it of words) {
		let some = entries.map((entry) => ({ entry, how: fitOf(entry, it), marks: marksOf(entry, [it]) })).filter(({ how }) => isWord(how));
		if (!some.length) {
			some = entries.map((entry) => ({ entry, marks: entry.whole.filter((w) => slipped(it.term, w)) })).filter(({ marks }) => marks.length)
				.map(({ entry, marks }) => ({ entry, marks, how: marks.some((w) => entry.folded.includes(w)) ? 60 : 40 }));
		}
		const few = Math.log(1 + entries.length / some.length);
		for (const { entry, how, marks } of some) {
			const had = found.get(entry) ?? { entry, score: 0, marks: [], of: 0 };
			found.set(entry, { entry, score: had.score + how * few, marks: [...had.marks, ...marks], of: had.of + 1 });
		}
	}
	const best = [...found.values()].reduce((most, h) => Math.max(most, h.score), 0);
	const last = ({ command }) => 2 * ELSEWHERE.has(command.group) + !!command.why;
	const hits = [...found.values()].filter((h) => h.score >= best / 2)
		.sort((a, b) => last(a.entry) - last(b.entry) || b.score - a.score || a.entry.folded.length - b.entry.folded.length || a.entry.order - b.entry.order)
		.slice(0, NEAR);
	return {
		rows: hits.map(({ entry, marks }) => ({ command: entry.command, ranges: matchRanges(entry.folded, marks) })),
		total: hits.length, near: hits.length > 0, part: hits.length > 0 && hits[0].of < words.length,
	};
}

/**
 * What the box lists before anything is typed: the commands lately used, then
 * the rest under their headings, in the order they came. What there are many
 * of -- the blocks, the settings, the sections of the Help -- waits for a name.
 *
 * @param {ReturnType<typeof ready>} entries
 * @param {string[]} [used] ids, the latest first
 * @returns {Array<{heading: string, rows: Array<{command: Command, ranges: number[][]}>}>}
 */
export function listCommands(entries, used = []) {
	const by = new Map(entries.map((e) => [e.command.id, e.command]));
	const row = (command) => ({ command, ranges: [] });
	const out = [];
	const late = used.map((id) => by.get(id)).filter((c) => c && !c.why).slice(0, 4);
	if (late.length) out.push({ heading: 'Used lately', rows: late.map(row) });
	for (const { command } of entries) {
		if (command.found) continue;
		const last = out.find((g) => g.heading === command.group);
		if (last) last.rows.push(row(command));
		else out.push({ heading: command.group, rows: [row(command)] });
	}
	return out;
}

/** What was used last, first; as many as are worth keeping. */
export function usedNow(used, id, most = 8) {
	return [id, ...used.filter((u) => u !== id)].slice(0, most);
}

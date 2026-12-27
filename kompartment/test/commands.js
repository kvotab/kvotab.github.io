/**
 * Everything by name: the list of the analyses (../src/ui/analyses.js), and
 * the command box's rules for finding what was typed (../src/ui/commands.js).
 *
 *   node test/run.js "^commands"      the part the suite runs
 *
 * What the page makes of them -- the menu beside Run, the box and its keys,
 * a setting, a block and a section of the Help gone to -- is in
 * resources/tests/site/test-chrome-kompartment-commands.py.
 */

import { readFileSync } from 'node:fs';
import { ANALYSES, analysesMenu, analysesNow } from '../src/ui/analyses.js';
import {
	actsAtOnce, BLOCK_WORDS, COMMANDS, findCommands, fromMenu, GROUPS, inOrder, keysAs, listCommands, named, onMac, ready,
	SETTING_WORDS, TABS, typed, usedNow, wordStarts,
} from '../src/ui/commands.js';
import { panelTopic } from '../src/ui/panelinfo.js';
import { dialogInfo } from '../src/ui/dialoginfo.js';
import { inlineRuns, parseMarkdown } from '../src/ui/markdown.js';
import { keyList } from './keys.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`commands: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

// --- the analyses ---------------------------------------------------------------

/** A model with everything, sampled, designed and not touched since: nothing waits. */
const ALL = {
	going: false, builds: true, run: true, stale: false, of: 'own', held: true,
	parameters: true, spread: true, sample: true, kept: true, oldSample: false,
	designed: true, swept: true, swung: true, derived: true,
};
const every = () => ANALYSES.flatMap((g) => g.items);
const whys = (standing) => Object.fromEntries(analysesNow(standing).flatMap((g) => g.items).map((it) => [it.id, it.why]));

test('with everything there is to ask of nothing waits, and an empty page has a reason for all but the peaks', () => {
	assert(Object.values(whys(ALL)).every((w) => w === ''), json(whys(ALL)));
	const none = whys({
		going: false, builds: true, run: false, stale: false, of: 'own', held: false,
		parameters: false, spread: false, sample: false, kept: false, oldSample: false,
		designed: false, swept: false, swung: false, derived: false,
	});
	const free = Object.keys(none).filter((id) => !none[id]);
	assert(json(free) === json(['peaks']), `these do not wait on an empty page: ${json(free)}`);
	for (const [id, why] of Object.entries(none)) {
		if (why) assert(/^[A-Z].*\.$/.test(why) && why.length < 90, `${id}: the reason is not a short sentence: ${why}`);
	}
});

test('each thing that stands in the way is said by the analyses it stands in the way of, and by no other', () => {
	const cases = [
		[{ run: false }, 'Run the model first.', ['check', 'flows', 'log']],
		[{ stale: true }, 'The model has changed since the run: run it again first.', ['check']],
		[{ of: 'replay' }, 'The run on show is one realisation: run the model first.', ['check']],
		[{ of: 'preview' }, 'The run on show is at other values than the model’s own: run the model first.', ['check']],
		[{ held: false }, 'The run is no longer held: run the model again first.', ['flows']],
		[{ going: true }, 'A run is under way: stop it first, or wait for it.', ['sweep', 'dydp', 'optimise', 'sample', 'tornado', 'gsa', 'drove', 'summary', 'replay']],
		[{ builds: false }, 'The model does not build: the strip over the tabs says why.', ['sweep', 'dydp', 'optimise', 'sample', 'tornado', 'gsa']],
		[{ parameters: false }, 'The model has no parameters.', ['sweep', 'dydp', 'optimise']],
		[{ spread: false }, 'Nothing in the model has a distribution yet.', ['sample', 'tornado', 'gsa']],
		[{ swept: false }, 'Needs a parameter sweep.', ['sweep-result']],
		[{ designed: false }, 'Needs a global sensitivity run.', ['gsa-result']],
		[{ swung: false }, 'Needs a tornado.', ['tornado-result']],
		[{ derived: false }, 'Needs a sensitivity, dy/dp, run.', ['dydp-result']],
		[{ sample: false }, 'Needs a probabilistic run.', ['drove', 'summary', 'replay']],
		[{ kept: false }, 'The realisations are no longer held: run it probabilistically again first.', ['drove', 'summary']],
		[{ oldSample: true }, 'The model has changed since the sample was drawn: draw it again first.', ['replay']],
		[{ sample: false, spread: false }, 'Needs a probabilistic run.', ['drove', 'summary', 'replay', 'categories', 'bands']],
	];
	for (const [change, why, ids] of cases) {
		const got = whys({ ...ALL, ...change });
		const those = Object.keys(got).filter((id) => got[id] === why);
		assert(json(those) === json(ids), `${json(change)}: ${json(why)} is said by ${json(those)}, not ${json(ids)}`);
		if (change.sample !== false || change.spread !== false) {
			const other = Object.entries(got).filter(([id, w]) => w && !ids.includes(id));
			assert(!other.length, `${json(change)} stands in the way of ${json(other)} too`);
		}
	}
	// A run whose model has changed since is still a run to account for, and to read the log of.
	assert(whys({ ...ALL, stale: true }).flows === '' && whys({ ...ALL, stale: true }).log === '');
});

test('a reason a whole group shares is said once, under its heading, and any other under what it is about', () => {
	const groups = analysesNow({ ...ALL, run: false, sample: false, designed: false });
	const by = Object.fromEntries(groups.map((g) => [g.heading, g.note]));
	assert(by['The run on show'] === 'Run the model first.' && by['The realisations'] === 'Needs a probabilistic run.', json(by));
	assert(by['The inputs at their values'] === '' && by['The inputs over their distributions'] === '', json(by));
	const menu = analysesMenu(groups, () => {});
	const items = menu.filter((it) => it.label);
	assert(menu.filter((it) => it.heading).length === ANALYSES.length && items.length === every().length, json(menu.length));
	const said = items.filter((it) => it.note);
	assert(said.length === 1 && said[0].label === 'Global sensitivity result…' && said[0].note === 'Needs a global sensitivity run.', json(said));
	assert(items.filter((it) => it.disabled).length === 7, json(items.filter((it) => it.disabled).map((it) => it.label)));
	// Two reasons in one group: each under its own, and none under the heading.
	const two = analysesNow({ ...ALL, stale: true, held: false }).find((g) => g.heading === 'The run on show');
	assert(two.note === '' && two.items.filter((it) => it.why).length === 2, json(two));
	// What a press does is the page's, told by the name of the analysis.
	const opened = [];
	analysesMenu(analysesNow(ALL), (id) => opened.push(id)).forEach((it) => it.onPick?.());
	assert(json(opened) === json(every().map((it) => it.id)), json(opened));
});

test('every analysis is opened by the page, asked of what the page knows, and said to answer something', () => {
	const app = src('../src/ui/app.js');
	const table = /const ANALYSIS_OPENS = \{([\s\S]*?)\n\};/.exec(app)[1];
	const opens = [...table.matchAll(/^\t'?([a-z-]+)'?: \(\) => (\w+)\(\),$/gm)];
	assert(json(opens.map((m) => m[1]).sort()) === json(every().map((it) => it.id).sort()), json(opens.map((m) => m[1])));
	for (const [, id, fn] of opens) assert(new RegExp(`\\n(async )?function ${fn}\\(`).test(app), `${id} opens ${fn}, which is no function of the page`);
	// The page says how things stand in the words the list asks in.
	const stands = /function analysesStand\(\) \{[\s\S]*?return \{([\s\S]*?)\n\t\};/.exec(app)[1];
	const told = [...stands.matchAll(/^\t\t(\w+):/gm)].map((m) => m[1]);
	assert(json(told.sort()) === json(Object.keys(ALL).sort()), json(told));
	const labels = every().map((it) => it.label);
	assert(new Set(labels).size === labels.length && new Set(every().map((it) => it.id)).size === labels.length);
	for (const { label, what, words } of every()) {
		assert(/…$/.test(label), `${label} opens a window, which the ellipsis says`);
		assert(/^[a-z]/.test(what) && !/[.…]$/.test(what), `${label}: what it answers is not half a sentence: ${what}`);
		assert(words && words === words.toLowerCase(), `${label} goes by no other word`);
	}
	// Both buttons open the one menu, and its last item says what each of them answers.
	assert((app.match(/menuButton\([^)]*\)?, analysesMenuNow\)/g) ?? []).length === 2, 'the two Analyse buttons do not open one menu');
	const topic = panelTopic('analyses');
	for (const { label } of every()) {
		assert(topic.sections.some((s) => s.list.some((l) => l.startsWith(`**${label.replace('…', '')}** — `))), `${label} is not in the topic`);
	}
});

// --- finding ----------------------------------------------------------------------

test('a name is taken apart into its words the way a block is named', () => {
	const words = (t) => wordStarts(t).map((i, k, all) => t.slice(i, all[k + 1] ?? t.length));
	const cases = {
		'Global sensitivity…': ['Global ', 'sensitivity…'], WellConc: ['Well', 'Conc'], C_out: ['C_', 'out'],
		'NearField.Buffer': ['Near', 'Field.', 'Buffer'], 'Cs-137': ['Cs-', '137'], K2d: ['K', '2', 'd'],
		doseCoeff: ['dose', 'Coeff'], 'Sensitivity, dy/dp…': ['Sensitivity, ', 'dy/', 'dp…'], ÅsaÖn: ['Åsa', 'Ön'], '': [], '…': [],
	};
	for (const [text, want] of Object.entries(cases)) assert(json(words(text)) === json(want), `${text}: ${json(words(text))}`);
});

/** The box's list on a small model, as the page puts it together. */
const block = (name, kind = 'expression') => ({ id: `block:${name}`, label: name, group: 'Blocks', kind, found: true, run() {} });
function everything({ waits = {} } = {}) {
	const does = Object.fromEntries(COMMANDS.flatMap((g) => g.items).map((it) => [it.id, () => {}]));
	return inOrder([
		...named(does, waits),
		...every().map(({ id, label, what, words }) => ({ id: `analyse:${id}`, label, what, words, group: 'Analyse', run() {} })),
		...['Dose', 'WellConc', 'Water', 'Kd', 'leachRate', 'NearField.Save', 'C_out', 'Run_total'].map((n) => block(n)),
		...['Dose from a released inventory', 'Peak dose and when it happened'].map((t) => ({ id: `example:${t}`, label: t, group: 'Examples', found: true, run() {} })),
		{ id: 'help:guide:tornado', label: 'Tornado', group: 'Guide', found: true, run() {} },
		{ id: 'help:guide:undo-and-redo', label: 'Undo and redo', group: 'Guide', found: true, run() {} },
	]);
}
const found = (query, list = everything()) => findCommands(ready(list), query).rows.map((r) => r.command.label);
/** The same, without what only comes near. */
const fitting = (query, list = everything()) => (findCommands(ready(list), query).near ? [] : found(query, list));

test('what is typed finds the command meant by it first', () => {
	const cases = {
		save: 'Save', 'save as': 'Save as…', sa: 'Save', run: 'Run', gs: 'Global sensitivity…', sens: 'Sensitivity, dy/dp…',
		monte: 'Probabilistic…', 'monte carlo': 'Probabilistic…', calibr: 'Optimise…', excel: 'Import…', csv: 'Save or export…',
		undo: 'Undo', keyboard: 'The keys', manual: 'Guide', night: 'Dark colours', conc: 'WellConc', kd: 'Kd', KD: 'Kd', dose: 'Dose',
		'dose rel': 'Dose from a released inventory', tornado: 'Tornado…', water: 'Water', c_o: 'C_out', out: 'C_out', '  redo ': 'Redo',
		'result global': 'Global sensitivity result…', sankey: 'Where the inventory goes…', percentile: 'Bands…',
		ask: 'Ask the model…', question: 'Ask the model…', unused: 'Ask the model…', 'depends on': 'Ask the model…', app: 'Run app', launch: 'Run app',
	};
	for (const [query, want] of Object.entries(cases)) assert(found(query)[0] === want, `${json(query)} finds ${json(found(query).slice(0, 3))}, not ${want}`);
	// Every word has to fit, and a word nothing has finds nothing.
	assert(fitting('save tornado').length === 0 && found('qwerty').length === 0 && found('').length === 0 && found(' … ').length === 0);
	assert(json(typed('  Save  AS… ')) === json(['save', 'as']) && json(typed('Where is it?')) === json(['where', 'is', 'it']), json(typed('Where is it?')));
});

/** The box's list with all that is on the page besides: the tabs, the diagram's menus, the settings, the examples and every section of both documents. */
function onThePage({ waits = [] } = {}) {
	const run = () => {};
	const page = src('../index.html');
	const app = src('../src/ui/app.js');
	const tabs = [...page.matchAll(/data-tab="(\w+)"[^>]*>([^<]+)</g)].map(([, tab, label]) => (
		{ id: `tab:${tab}`, label: label.trim(), group: 'Go to', words: `tab ${TABS[tab].words}`, run }));
	const of = (labels, group, words) => fromMenu(() => labels.map((label) => ({ label, onPick: run })), { id: group, group, words, found: true });
	const examples = /const EXAMPLES = \[([\s\S]*?)\n\];/.exec(app)[1];
	const sections = [['GUIDE', 'Guide'], ['INTERNALS', 'How it works']].flatMap(([doc, group]) => parseMarkdown(src(`../${doc}.md`))
		.filter((b) => b.type === 'heading' && b.level > 1)
		.map((b, k) => ({ id: `help:${doc}:${k}`, label: inlineRuns(b.text).map((r) => r.text).join(''), group, found: true, run })));
	assert(tabs.length === Object.keys(TABS).length && sections.length > 300, `${tabs.length} tabs, ${sections.length} sections`);
	return inOrder([
		...everything().filter((c) => c.group !== 'Guide' && c.group !== 'Examples')
			.map((c) => (waits.includes(c.id) ? { ...c, why: 'Not yet.' } : c)),
		...tabs, ...sections,
		...of(['Lookup table', 'Waste packages', 'Far-field pathway', 'Combine blocks'], 'Add', ''),
		...of(['Inflow into Soil', 'Inflow into Repository'], 'Add', 'source input'),
		...[['compartment', 'Compartment'], ['system', 'Sub-system']].map(([kind, label]) => ({ id: `add:${kind}`, label, group: 'Add', words: BLOCK_WORDS[kind], run })),
		...of(['Show grid', 'Auto-layout', 'Fit to view'], 'Show', 'canvas diagram'),
		...[['solver', 'Solver'], ['rtol', 'Rel. tolerance'], ['time_unit', 'Time unit'], ['end_time', 'End']].map(([key, label]) => (
			{ id: `set:${key}`, label, group: 'Settings', words: `simulation setting ${key} ${key.replace(/_/g, ' ')} ${SETTING_WORDS[key]}`, found: true, run })),
		...[...examples.matchAll(/title: (['"`])(.*?)\1/g)].map(([, , label]) => ({ id: `example:${label}`, label, group: 'Examples', found: true, run })),
	]);
}

test('what does something comes before what is written about it, by the words people have for it', () => {
	const list = onThePage();
	const cases = {
		sweep: 'Parameter sweep…', sweeps: 'Parameter sweep…', export: 'Save or export…', report: 'Save or export…', pdf: 'Save or export…', word: 'Save or export…',
		print: 'Save or export…', import: 'Import…', key: 'The keys', keys: 'The keys', shortcut: 'The keys', plot: 'Chart', graph: 'Chart', curves: 'Chart',
		nuclide: 'Index lists', nuclides: 'Index lists', decay: 'Index lists', 'half-life': 'Index lists', material: 'Index lists', dashboard: 'App designer',
		slider: 'App designer', scene: 'App designer', parameters: 'Parameter sweep…', equations: 'Generated code', json: 'JSON', text: 'JSON', table: 'Table',
		backup: 'Start window', recover: 'Start window', history: 'Start window', examples: 'Start window', tutorial: 'Your first model, step by step',
		optimize: 'Optimise…', calibration: 'Optimise…', uncertainty: 'Probabilistic…', distributions: 'Distribution summary…', correlation: 'What drove it…',
		sensitivity: 'Sensitivity, dy/dp…', screening: 'Global sensitivity…', solver: 'Solver', solvers: 'Solver', tolerance: 'Rel. tolerance', units: 'Time unit',
		'dark color': 'Dark colours', zoom: 'Fit to view', arrange: 'Auto-layout', align: 'Auto-layout', canister: 'Add: Waste packages', rock: 'Add: Far-field pathway',
		licence: 'About Kompartment…', version: 'About Kompartment…', validation: 'Verify the installation…', theme: 'Dark colours', budget: 'Where the inventory goes…',
		maximum: 'Peaks and totals…', settings: 'End', diagram: 'Build', dependencies: 'Ask the model…', app: 'App designer', 'run app': 'Run app',
		// By the name a setting has in the file and by what it does, and not by letters out of the middle of a title: A time-depENDent driver.
		'end time': 'End', 'end_time': 'End', duration: 'End', years: 'Time unit', changes: 'What has changed since it was opened',
		cut: 'Cut', copy: 'Copy', paste: 'Paste', delete: 'Delete', remove: 'Delete',
		// Of a name with a hyphen, whole.
		subsystem: 'Sub-system', 'sub-system': 'Sub-system', farfield: 'Add: Far-field pathway', halflife: 'Index lists',
		'add source': 'Inflow into Soil', 'source term': 'Add: Waste packages', box: 'Compartment',
	};
	const named = { 'Add: Waste packages': 'Waste packages', 'Add: Far-field pathway': 'Far-field pathway' };	// the page's menus have the heading before them
	const wrong = Object.entries(cases).filter(([query, want]) => found(query, list)[0] !== (named[want] ?? want));
	assert(!wrong.length, wrong.map(([query, want]) => `${json(query)} finds ${json(found(query, list).slice(0, 3))}, not ${want}`).join('; '));
	// The sections and the examples are there as well, after all that has the word.
	const groups = findCommands(ready(list), 'sweep').rows.map((r) => r.command.group);
	assert(groups.indexOf('Guide') === groups.lastIndexOf('Analyse') + 1 && groups.includes('How it works'), json(groups));
	// A whole group is found by its heading, however that is spelt.
	for (const as of ['analyse', 'analysis', 'analyze']) assert(every().every((it) => found(as, list).includes(it.label)), `${as}: ${json(found(as, list).slice(0, 5))}`);
	// What nothing here is called is the section named after it, and not an example that has the word further in.
	const scenario = findCommands(ready(list), 'scenarios').rows.map((r) => [r.command.label, r.command.group]);
	assert(json(scenario[0]) === json(['Scenarios', 'Guide']) && scenario.some(([, g]) => g === 'Examples'), json(scenario.slice(0, 4)));
	// Nor is the middle of a word a name: the lock is not a block.
	const lock = findCommands(ready([...list, block('Shallow_block')]), 'lock').rows.map((r) => r.command.label);
	assert(/lock$/.test(lock[0]) && lock.indexOf('Shallow_block') > 0, json(lock.slice(0, 4)));
	// A heading typed whole is that section, whatever else has a word of it.
	assert(found('sweeping a parameter', list)[0] === 'Sweeping a parameter', json(found('sweeping a parameter', list).slice(0, 3)));
});

test('a whole sentence finds what is meant: its small words rule nothing out, and one of the others may be of what is said of the command', () => {
	const list = onThePage();
	const cases = {
		'run the model': 'Run', 'How do I run the model?': 'Run', 'save the model': 'Save', 'how do i save?': 'Save', 'please save it': 'Save',
		'open a file': 'Open…', 'compare two files': 'Compare with another file…', 'export to Excel': 'Save or export…', 'print the report': 'Save or export…',
		'run a sweep': 'Parameter sweep…', 'run a tornado': 'Tornado…', 'verify this installation': 'Verify the installation…', 'start over': 'New model', 'undo the last edit': 'Undo',
		'show me the table': 'Table', 'where is the chart': 'Chart', 'what is the solver': 'Solver', 'change the theme': 'Light colours', 'light mode': 'Light colours',
	};
	const same = { 'Light colours': ['Light colours', 'Dark colours'] };	// either will do: both are about it
	const wrong = Object.entries(cases).filter(([query, want]) => !(same[want] ?? [want]).includes(fitting(query, list)[0]));
	assert(!wrong.length, wrong.map(([query, want]) => `${json(query)} finds ${json(found(query, list).slice(0, 3))}, not ${want}`).join('; '));
	// By themselves they are words like any other, and a name typed as it is comes first with them.
	assert(found('what', list)[0].startsWith('What ') && found('what dr', list)[0] === 'What drove it…' && found('where the', list)[0] === 'Where the inventory goes…');
	assert(json(findCommands(ready(list), 'what drove it').rows[0].ranges) === json([[0, 13]]), json(findCommands(ready(list), 'what drove it').rows[0].ranges));
	assert(json(found('in well', [block('Well'), block('Well_in')])) === json(['Well_in', 'Well']));
	// What is said of a command is no name of it: typed alone it finds nothing by that, nor a sentence that has no other word of it.
	const one = [{ id: 'a', label: 'Peaks', group: 'Analyse', what: 'the largest value, when it came', run() {} }];
	assert(!found('largest', one).length && !found('largest value', one).length && fitting('peaks largest', one).length === 1 && fitting('peaks values', one).length === 1);
	assert(json(found('largest peaks', [...one, block('Peaks_largest')])) === json(['Peaks_largest', 'Peaks']), 'what is said of a command counts as its name does');
	assert(!fitting('peaks argest', one).length && !fitting('peaks lars', one).length, 'the middle of a word that is said of it, or the beginning of one in the plural');
});

test('where nothing has every word, or a letter is wrong, what comes nearest is found, and is said to be no more than that', () => {
	const list = onThePage();
	const near = (query, of = list) => { const r = findCommands(ready(of), query); assert(r.near === r.rows.length > 0 && r.total === r.rows.length && r.total <= 8, json([query, r.near, r.total])); return r.rows; };
	const first = (query, of) => near(query, of)[0]?.command.label;
	// The word that few have says most.
	assert(first('save tornado') === 'Tornado…' && near('save tornado').some((r) => r.command.label === 'Save'), json(near('save tornado').map((r) => r.command.label)));
	const slips = {
		expotr: 'Save or export…', sensetivity: 'Sensitivity, dy/dp…', sensitvity: 'Sensitivity, dy/dp…', tornadoo: 'Tornado…', verfy: 'Verify the installation…',
		probabilstic: 'Probabilistic…', optimixe: 'Optimise…', torrnado: 'Tornado…', 'paramter sweep': 'Parameter sweep…', 'run the tornadp': 'Tornado…', improt: 'Import…',
	};
	const wrong = Object.entries(slips).filter(([query, want]) => first(query) !== want);
	assert(!wrong.length, wrong.map(([query, want]) => `${json(query)} is near ${json(near(query).map((r) => r.command.label).slice(0, 3))}, not ${want}`).join('; '));
	assert(json(near('tornadoo')[0].ranges) === json([[0, 7]]), json(near('tornadoo')[0].ranges));
	// Two slips are another word, three letters are too few for one, and a piece out of the middle of a name is no word of it.
	for (const none of ['qwerty', 'tronadoo', 'rnu', 'zz tqo', 'nsitiv zz']) assert(!near(none).length, `${none} is near ${first(none)}`);
	// What has little of it, beside what has most, is left out; and whether the first has something for every word is told.
	const layers = [...Array.from({ length: 30 }, (_, k) => block(`Layer_${k}`)), block('Tornado')];
	assert(json(near('layer tornado', layers).map((r) => r.command.label)) === json(['Tornado']), json(near('layer tornado', layers).map((r) => r.command.label)));
	const parts = Object.fromEntries(['save tornado', 'half-life of the parent', 'sensetivity', 'paramter sweep', 'tornado', ''].map((q) => [q, findCommands(ready(list), q).part]));
	assert(json(parts) === json({ 'save tornado': true, 'half-life of the parent': true, sensetivity: false, 'paramter sweep': false, tornado: false, '': false }), json(parts));
	// Before what is only to be read, and after what can be done: as in the list of what fits.
	const waits = { id: 'u', label: 'Undo', group: 'Edit', why: 'Nothing to undo.', run() {} };
	const redo = { id: 'r', label: 'Undoing at length', group: 'Edit', run() {} };
	const read = { id: 'g', label: 'Undo', group: 'Guide', run() {} };
	assert(json(near('undp', [read, waits, redo]).map((r) => r.command.id)) === json(['r', 'u', 'g']), json(near('undp', [read, waits, redo]).map((r) => r.command.id)));
	// A block by its name without the hyphen; not by three letters of a title.
	assert(found('cs137', [block('Cs-137')])[0] === 'Cs-137' && !fitting('end', [{ id: 'e', label: 'A time-dependent driver', group: 'Examples', run() {} }]).length);
	assert(fitting('end', [block('Pendant')]).length === 1, 'a piece of a block’s name is no longer found');
	// What acts at once is not what Enter does where it only comes near.
	assert(json(near('pasted')[0].command.label) === json('Paste') && actsAtOnce(near('pasted')[0].command));
	const acting = list.filter(actsAtOnce).map((c) => c.id);
	for (const id of ['new', 'undo', 'redo', 'cut', 'paste', 'delete', 'add:system']) assert(acting.includes(id), `${id} is not known to act at once`);
	assert(!list.filter((c) => ['Analyse', 'Guide', 'How it works', 'Go to', 'Settings'].includes(c.group)).some(actsAtOnce) && actsAtOnce({ id: 'auto', group: 'Run', on: false }));
	// What fits is never said to be near.
	assert(findCommands(ready(list), 'tornado').near === false && findCommands(ready(list), '').near === false);
});

test('one that has to wait comes after what can be done, but where its own name is typed', () => {
	const list = onThePage({ waits: ['analyse:sweep-result', 'analyse:gsa-result', 'analyse:tornado-result', 'analyse:dydp-result', 'analyse:summary', 'undo'] });
	const order = found('results', list);
	const answers = every().map((it) => it.label).filter((label) => / result…$/.test(label));
	assert(order[0] === 'Chart' && order[1] === 'Table' && answers.length === 4
		&& json(order.slice(2, 6).sort()) === json([...answers].sort()), json(order.slice(0, 7)));
	// Its reason is what there is to read, and what it waits for comes next.
	assert(json(found('distribution', list).slice(0, 2)) === json(['Distribution summary…', 'Probabilistic…']), json(found('distribution', list).slice(0, 3)));
	assert(found('undo', list)[0] === 'Undo', json(found('undo', list).slice(0, 3)));
	// With nothing in their way they are the ones with the word in their names.
	assert(json(found('results', onThePage()).slice(0, 4).sort()) === json([...answers].sort()), json(found('results', onThePage()).slice(0, 5)));
});

test('a word in the plural finds what is called by its singular, which is marked', () => {
	const [row] = findCommands(ready([block('Dose')]), 'doses').rows;
	assert(row && json(row.ranges) === json([[0, 4]]), json(row));
	// Not where the word is no plural, or nothing would be left of it.
	assert(fitting('mass', [block('Master')]).length === 0 && fitting('gas', [block('Gate')]).length === 0);
	assert(json(found('units', [block('Unit'), block('Units')])) === json(['Units', 'Unit']));
	// Nor where it is only the beginning of a word: of the name, of one of the other words, or of the heading.
	const send = { id: 'send', label: 'Share as a link…', group: 'File', words: 'url send', run() {} };
	assert(fitting('sens', [block('Sender'), send]).length === 0 && fitting('fils', [send]).length === 0, json(fitting('sens', [block('Sender'), send])));
	for (const [several, one] of [['sends', send], ['links', send], ['files', send], ['wells', block('WellConc')], ['layers', block('Layer3')], ['scenarios', block('Scenario…')]]) {
		assert(fitting(several, [one])[0] === one.label, `${several} does not find ${one.label}`);
	}
	const [both] = findCommands(ready([block('Sender sensitivity')]), 'sens').rows;
	assert(json(both.ranges) === json([[7, 11]]), json(both.ranges));
});

test('a command that cannot be done stands after one that fits as well and can, and is found all the same', () => {
	const list = everything({ waits: { undo: 'Nothing to undo.' } });
	const undo = findCommands(ready(list), 'undo').rows;
	assert(undo[0].command.id === 'undo' && undo[0].command.why === 'Nothing to undo.', json(undo.map((r) => r.command.label)));
	const two = [{ id: 'a', label: 'Draw one', group: 'Edit', why: 'Not now.', run() {} }, { id: 'b', label: 'Draw two', group: 'Edit', run() {} }];
	assert(json(found('draw', two)) === json(['Draw two', 'Draw one']), json(found('draw', two)));
	// Equal in all else, a command comes before one of many.
	const same = [{ id: 'x', label: 'Tornado', group: 'Blocks', found: true, run() {} }, { id: 'y', label: 'Tornado', group: 'Analyse', run() {} }];
	assert(findCommands(ready(same), 'tornado').rows[0].command.id === 'y');
});

test('what was typed is marked where it stands in the name, and only so many are handed back of all that fit', () => {
	const [row] = findCommands(ready([block('WellConc')]), 'conc').rows;
	assert(json(row.ranges) === json([[4, 8]]), json(row.ranges));
	const accents = findCommands(ready([block('Åkermark')]), 'aker').rows[0];
	assert(accents && json(accents.ranges) === json([[0, 4]]), json(accents));
	// Found by another word, and by the first letters: nothing in the name to mark.
	assert(json(findCommands(ready(everything()), 'monte').rows[0].ranges) === '[]');
	const many = Array.from({ length: 500 }, (_, k) => block(`Layer_${k}`));
	const { rows, total } = findCommands(ready(many), 'layer', { most: 60 });
	assert(rows.length === 60 && total === 500, `${rows.length} of ${total}`);
	assert(rows[0].command.label === 'Layer_0' && rows[1].command.label === 'Layer_1', json(rows.slice(0, 3).map((r) => r.command.label)));
});

test('with nothing typed the commands are listed under their headings, those lately used first, and what there are many of is not', () => {
	const list = everything({ waits: { redo: 'Nothing to redo.' } });
	const shown = listCommands(ready(list), ['analyse:tornado', 'gone', 'redo', 'block:Kd', 'save', 'open', 'run', 'new']);
	assert(shown[0].heading === 'Used lately', json(shown[0].heading));
	// What is gone, or cannot be done, is not offered as lately used; no more than four are.
	assert(json(shown[0].rows.map((r) => r.command.id)) === json(['analyse:tornado', 'block:Kd', 'save', 'open']), json(shown[0].rows.map((r) => r.command.id)));
	assert(json(shown.slice(1).map((g) => g.heading)) === json(['File', 'Edit', 'Run', 'Analyse', 'Show', 'Help']), json(shown.map((g) => g.heading)));
	assert(shown.slice(1).every((g) => g.rows.every((r) => !r.command.found)), 'one of many is listed unasked');
	assert(listCommands(ready(list)).every((g) => g.heading !== 'Used lately'), 'nothing was used, and it is said');
	assert(json(usedNow(['a', 'b', 'c'], 'c')) === json(['c', 'a', 'b']) && usedNow(Array.from({ length: 20 }, (_, k) => `c${k}`), 'x').length === 8);
});

test('a menu of the tool’s is opened out into commands, and asked again when one of them is chosen', () => {
	const did = [];
	let made = 0;
	const menu = () => {
		made += 1;
		const now = made;
		return [
			{ heading: 'Add here' }, { separator: true },
			{ label: 'Lookup table', onPick: () => did.push(['lookup', now]) },
			{ label: 'Recorder', items: [{ label: 'Delay', onPick: () => did.push(['delay', now]) }, { label: 'Snapshot', disabled: true, title: 'Needs an event' }] },
			{ label: 'Nothing here', disabled: true, items: [{ label: 'inside' }] },
			{ label: 'Show grid', checked: () => true, onPick() {} }, { label: 'Snap', checked: false, onPick() {} },
			{ label: 'Pick a shape…', onPick() {} },
		];
	};
	const list = fromMenu(menu, { id: 'add', group: 'Add', name: (p) => `Add: ${p}`, words: 'x' });
	assert(json(list.map((c) => c.label)) === json(['Add: Lookup table', 'Add: Recorder: Delay', 'Add: Recorder: Snapshot', 'Add: Show grid', 'Add: Snap', 'Add: Pick a shape…']), json(list.map((c) => c.label)));
	assert(list[2].why === 'Needs an event' && list[0].why === '' && list[3].on === true && list[4].on === false && list[0].on === undefined, json(list));
	assert(new Set(list.map((c) => c.id)).size === list.length, json(list.map((c) => c.id)));
	list[1].run();
	assert(json(did) === json([['delay', 2]]), `the menu of when the box opened was used: ${json(did)}`);
	list[2].run();
	assert(did.length === 1, 'an item that cannot be chosen was');
});

test('keys are written as the computer’s own have them', () => {
	const cases = { '⌘S': 'Ctrl+S', '⇧⌘S': 'Ctrl+Shift+S', '⌘Enter': 'Ctrl+Enter', '⌥⌘C': 'Ctrl+Alt+C', '⇧⌘Z': 'Ctrl+Shift+Z', '/': '/' };
	for (const [mac, other] of Object.entries(cases)) {
		assert(keysAs(mac, true) === mac && keysAs(mac, false) === other, `${mac}: ${keysAs(mac, false)}`);
	}
	assert(keysAs(undefined, false) === '' && keysAs('', true) === '');
	assert(onMac({ platform: 'MacIntel' }) && onMac({ platform: 'iPad' }) && onMac({ userAgentData: { platform: 'macOS' }, platform: '' }));
	assert(!onMac({ platform: 'Win32' }) && !onMac({ userAgentData: { platform: 'Windows' }, platform: 'MacIntel' }) && !onMac(null) && !onMac({}));
});

test('the names are the page’s: each does something there, each tab has one, and each key is one the Guide lists', () => {
	const app = src('../src/ui/app.js');
	const now = /function commandsNow\(\) \{([\s\S]*?)\n\}\n/.exec(app)[1];
	const table = /\.\.\.named\(\{([\s\S]*?)\n\t\t\}, \{/.exec(now)[1];
	const does = [...table.matchAll(/(?:^\t\t\t|\{ )'?([a-z-]+)'?: (?:there\()?\(\) =>/gm)].map((m) => m[1]);
	const ids = COMMANDS.flatMap((g) => g.items).map((it) => it.id);
	assert(json([...does].sort()) === json([...ids].sort()), `named and not done, or done and not named: ${json(ids.filter((i) => !does.includes(i)))} ${json(does.filter((i) => !ids.includes(i)))}`);
	assert(new Set(ids).size === ids.length);
	// Every command that cannot always be done says so to somebody: the ids given a reason, or a state, are commands.
	for (const m of now.matchAll(/\n\t\t\}, \{([\s\S]*?)\n\t\t\}/g)) {
		for (const k of m[1].matchAll(/(?:^\t\t\t|, )([a-z]+):/gm)) assert(ids.includes(k[1]), `${k[1]} is given a state, and is no command`);
	}
	const page = src('../index.html');
	const tabs = [...page.matchAll(/data-tab="(\w+)"/g)].map((m) => m[1]);
	assert(json([...new Set(tabs)].sort()) === json(Object.keys(TABS).sort()), json(tabs));
	const { places } = keyList(src('../GUIDE.md'));
	const listed = (name) => new Set(places.find((p) => p.name === name).written);
	const [anywhere, diagram] = [listed('Anywhere'), listed('The diagram')];
	for (const { id, label, keys } of COMMANDS.flatMap((g) => g.items)) {
		// What is selected on the diagram is cut, copied and deleted with the keyboard on it.
		const there = ['cut', 'copy', 'paste', 'delete'].includes(id);
		if (keys) assert((there ? diagram : anywhere).has(keys), `${label}: ${keys} is not among the keys that work ${there ? 'on the diagram' : 'anywhere'}`);
	}
	// A setting's other words are of a setting there is.
	const labels = /const SIM_LABELS = \{([\s\S]*?)\n\};/.exec(app)[1];
	const known = [...labels.matchAll(/^\t([a-z_]+): /gm)].map((m) => m[1]);
	assert(json(Object.keys(SETTING_WORDS).sort()) === json(known.sort()), json([Object.keys(SETTING_WORDS), known]));
	for (const words of [...Object.values(SETTING_WORDS), ...Object.values(BLOCK_WORDS)]) assert(words === words.toLowerCase(), words);
	// Every group the page puts a command in has its place in the order.
	const groups = [...COMMANDS.map((g) => g.group), ...[...now.matchAll(/group: '([^']+)'/g)].map((m) => m[1]), ...[...app.matchAll(/group: 'Settings'/g)].map(() => 'Settings')];
	for (const g of groups) assert(GROUPS.includes(g), `${g} has no place in the order`);
	assert(json(inOrder([{ group: 'Help' }, { group: 'Nowhere' }, { group: 'File', n: 1 }, { group: 'File', n: 2 }]).map((c) => c.n ?? c.group)) === json([1, 2, 'Help', 'Nowhere']));
	for (const { label, what, words } of COMMANDS.flatMap((g) => g.items)) {
		assert(!what || (/^[a-z]/.test(what) && !/[.…]$/.test(what)), `${label}: what it does is not half a sentence: ${what}`);
		assert(words === words.toLowerCase(), `${label}: ${words}`);
	}
});

test('the Guide has a section on each, which their (i) leads to, and says what the box says of itself', () => {
	const heads = new Set(parseMarkdown(src('../GUIDE.md')).filter((b) => b.type === 'heading').map((b) => b.text));
	for (const more of [panelTopic('analyses').more, dialogInfo('command-box').topic().more]) assert(heads.has(more), `the Guide has no section called ${more}`);
	// In the Guide's list of the analyses, every one of them by its name.
	const guide = src('../GUIDE.md');
	const from = guide.indexOf('\n## The analyses\n');
	const part = guide.slice(from, guide.indexOf('\n## ', from + 5));
	for (const { label } of every()) assert(part.includes(`**${label}**`), `the Guide's list of the analyses is without ${label}`);
	for (const { heading } of ANALYSES) assert(part.includes(heading), `the Guide's list of the analyses is without its group ${heading}`);
	// No tooltips on what is new: what it is, is behind its (i).
	assert(!/title:/.test(src('../src/ui/commandbox.js').replace("title: 'Commands'", '')), 'the command box has a tooltip');
	const button = /<button id="(?:find|analyse)"[^>]*>/g;
	for (const m of src('../index.html').matchAll(button)) assert(!/ title=/.test(m[0]), m[0]);
});

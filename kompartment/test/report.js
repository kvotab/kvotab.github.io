/**
 * A model written out as a report (../src/domain/report.js), and the three
 * files of one (../src/io/reporthtml.js, reportdocx.js and reporttex.js).
 *
 *   node test/run.js "^report"      the part the suite runs
 *
 * Every bundled model is written out in each way and the file read back: that
 * each number referred to is there, that XML is XML, and that LaTeX closes
 * what it opens. What the results say is held to the run they are of. How it
 * looks, and the pictures in it, is
 * resources/tests/site/test-chrome-kompartment-report.py.
 */

import { readFileSync, readdirSync } from 'node:fs';
import * as ed from '../src/domain/edit.js';
import { NUMBERED, numberRuns, reportOf, seriesRead } from '../src/domain/report.js';
import { REPORT_PARTS } from '../src/domain/reportcontents.js';
import { reportDocx } from '../src/io/reportdocx.js';
import { reportHtml } from '../src/io/reporthtml.js';
import { columnsOf, plainly } from '../src/io/reportparts.js';
import { reportTex, texted } from '../src/io/reporttex.js';
import { parseXML } from '../src/io/xml.js';
import { unzip } from '../src/io/zip.js';
import { outputsOf, run } from '../src/sim/runner.js';

export const TESTS = [];
const test = (name, fn) => TESTS.push([`report: ${name}`, fn]);
const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };
const same = (a, b, what = '') => assert(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`);

const load = (raw) => { ed.migrateKeys(raw); ed.materialiseShorthand(raw); return raw; };
const examples = readdirSync(new URL('../examples/', import.meta.url)).filter((f) => f.endsWith('.json'))
	.map((f) => [f, load(JSON.parse(readFileSync(new URL(`../examples/${f}`, import.meta.url), 'utf8')))]);

/** Two nuclides in a lake, with limits, points measured, peaks and a dose further in. */
const lake = (more = {}) => load({
	name: 'A lake & <its> 50 % dose_1', author: 'N. N.', nuclides: ['Cs-137', 'I-129'], systems: ['Near'],
	simulation: { start_time: 0, end_time: 100, output_points: 11, spacing: 'linear', solver: 'ndf', rtol: 1e-8, abstol: 1e-12, time_unit: 'year' },
	parameters: [{ name: 'k', value: 0.05, index_lists: [], unit: '1/year', comment: 'What leaves: 5 % & more_or_less {a} #1 ~ ^ \\ $x$' }],
	compartments: [{ name: 'Lake', unit: 'Bq', initial: '1' }],
	transfers: [{ name: 'Out', from: 'Lake', to: null, rate: 'k' }],
	expressions: [{ name: 'Dose', system: 'Near', unit: 'Sv/year', equation: 'Lake * 2' }],
	references: [{ kind: 'limit', of: 'Near.Dose', value: 4, comment: 'The authority' }, { kind: 'data', name: 'Sampling', of: 'Lake [I-129]', points: [[20, 0.3], [5, 0.8]] }],
	derived: [{ name: 'Most', kind: 'max', of: 'Near.Dose [I-129]' }, { name: 'Again', kind: 'max', of: 'Lake [Cs-137]' }],
	...more,
});
function resultsOf(raw, shown) {
	const results = run(raw);
	const outputs = outputsOf(results.system, results.project);
	const cols = results.seriesMany(outputs);
	const asked = new Set();
	return { asked, t: results.t, outputs, shown, valuesOf: (label) => { asked.add(label); const i = outputs.findIndex((o) => o.label === label); return i < 0 ? null : cols[i]; } };
}
const tables = (report) => report.body.filter((n) => n.k === 'table');
const tableCalled = (report, start) => tables(report).find((n) => plainly(n.say).startsWith(start));
const cells = (node) => node.rows.map((r) => r.map((c) => plainly(c)));

/** Everything said anywhere in a report, as one list of runs. */
function runsOf(report) {
	const out = [];
	const take = (r) => { out.push(r); for (const key of ['b', 'i', 'under']) if (Array.isArray(r?.[key])) r[key].forEach(take); };
	for (const [, say] of report.lead) say.forEach(take);
	for (const n of report.body) {
		n.say?.forEach(take);
		for (const row of [n.head ?? [], ...n.rows ?? []]) row.forEach((cell) => cell.forEach(take));
		n.items?.forEach((it) => it.forEach(take));
	}
	return out;
}
const everyPicture = (raw) => ['', ...ed.systems(raw)].map((p) => `diagram:${p}`);

test('every bundled model has one whose numbers follow on, and whose references are to what is there', () => {
	assert(examples.length > 15, 'the bundled models are not found');
	for (const [file, raw] of examples) {
		const report = reportOf(raw, { pictures: new Set(everyPicture(raw)) });
		const at = new Map(report.body.filter((n) => n.id).map((n) => [n.id, n]));
		for (const k of Object.keys(NUMBERED)) {
			const n = report.body.filter((x) => x.k === k).map((x) => x.n);
			same(n, n.map((_, i) => i + 1), `${file}: the numbers of ${k}`);
		}
		for (const r of runsOf(report)) {
			assert(typeof r !== 'function' && r != null, `${file}: something was never said`);
			if (typeof r === 'string') assert(!/undefined|NaN|\[object|null/.test(r), `${file}: ${r}`);
			if (r.to) assert(at.get(r.to)?.n === r.n && at.get(r.to).k === r.k, `${file}: ${r.k} ${r.n} is not there`);
		}
		for (const n of report.body.filter((x) => x.k === 'table')) {
			assert(n.rows.every((r) => r.length === n.rows[0].length) && (!n.head || n.head.length === n.rows[0].length), `${file}: Table ${n.n} is not square`);
		}
	}
});

test('each part is had or not, and the overview always', () => {
	const raw = lake();
	const heads = (parts, more) => reportOf(raw, { parts, pictures: new Set(['diagram:', 'diagram:Near', 'chart']), results: resultsOf(raw, []), ...more })
		.body.filter((n) => n.k === 'head' && n.level === 1).map((n) => plainly(n.say));
	same(heads([]), ['Overview'], 'nothing chosen');
	same(heads(['equations']), ['Overview', 'Equations'], 'equations');
	same(heads(['data']), ['Overview', 'Parameters', 'Limits and measured data'], 'data');
	same(heads(['settings']), ['Overview', 'Index lists', 'Simulation'], 'settings');
	same(heads(['results']), ['Overview', 'Results'], 'results');
	const figures = (parts) => reportOf(raw, { parts, pictures: new Set(['diagram:', 'diagram:Near', 'chart']), results: resultsOf(raw, []) })
		.body.filter((n) => n.k === 'figure').map((n) => n.key);
	same(figures(['diagrams']), ['diagram:', 'diagram:Near'], 'the diagrams without the equations');
	same(figures(REPORT_PARTS.map((p) => p.key)), ['diagram:', 'diagram:Near', 'chart'], 'all of them');
	same(figures(['equations', 'data', 'settings']), [], 'no pictures asked for');
	// What is switched off is not described as if it ran, and is told of.
	const dosed = (enabled) => reportOf(lake({ expressions: [{ name: 'Dose', system: 'Near', unit: 'Sv/year', equation: 'Lake * 2', enabled }], references: [], derived: [] }));
	const [on, off] = [dosed(true), dosed(false)];
	const at = off.body.findIndex((n) => n.k === 'head' && plainly(n.say) === 'Left out of the run');
	assert(at > 0 && plainly(off.body[at + 1].say).includes('Near.Dose'), 'what is switched off is not told of');
	const equations = (report) => report.body.filter((n) => n.k === 'eq').length;
	same(equations(off), equations(on) - 1, 'the equations without it');
});

test('a parameter nobody gave a value has a dash and no number, in one table as in another', () => {
	const about = (value) => {
		const raw = lake({ references: [], derived: [], parameters: [{ name: 'k', value, index_lists: [], unit: '1/year' }, { name: 'q', value, index_lists: ['Radionuclides'], entries: [{ index: { Radionuclides: 'I-129' }, value: 3 }] }] });
		const report = reportOf(raw);
		return [cells(tableCalled(report, 'Parameters with one value'))[0].at(-1), cells(tableCalled(report, 'Values, for each of'))[0].at(-1)];
	};
	for (const gap of [undefined, null, '', ' ']) same(about(gap), ['—', '—'], JSON.stringify(gap));
	same(about(0), ['0', '0'], 'a nought that is written');
});

test('what one index of a block that remembers has of its own is told, and in words where it is no equation', () => {
	const over = { index_lists: ['Rock'] };
	const raw = load({
		name: 'Two rocks', simulation: { start_time: 0, end_time: 10, time_unit: 'year' },
		index_lists: [{ name: 'Rock', indices: ['granite', 'gneiss'] }],
		expressions: [{ name: 'Once', equation: 'time', ...over }, { name: 'Twice', equation: '2 * time', ...over }],
		triggers: [{ name: 'Passed', first: 'Once', second: '2', direction: 'rising', ...over }],
		delays: [{ name: 'Late', target: 'Once', delay: '1', ...over }],
		min_maxes: [{ name: 'Most', target: 'Once', operation: 'max', ...over }],
		running_means: [{ name: 'Mean', target: 'Once', reset_trigger: 'Passed', ...over }],
		snapshots: [{ name: 'Then', target: 'Once', trigger: 'Passed', initial: '-1', ...over }],
	});
	const saying = () => tables(reportOf(raw)).map((n) => plainly(n.say)).filter((s) => s.endsWith('where an index has its own'));
	same(saying(), [], 'before any has');
	const cases = [
		['Most', 'target', 'Twice', 'Target', 'an equation'], ['Most', 'start_trigger', 'Passed', 'Start trigger', 'an equation'],
		['Mean', 'reset_trigger', '', 'Reset trigger', 'none'], ['Mean', 'stop_trigger', 'Passed', 'Stop trigger', 'an equation'],
		['Then', 'trigger', '', 'Trigger', 'none'], ['Then', 'initial', '-7', 'Start value', '−7'],
		['Late', 'delay', '3', 'Delay', '3'],
		['Passed', 'first', 'Twice', 'First expression', 'an equation'], ['Passed', 'second', '4', 'Second expression', '4'], ['Passed', 'direction', 'falling', 'Direction', 'falling'],
	];
	for (const [name, key, value] of cases) ed.setEntryValue(raw, name, { Rock: 'gneiss' }, key, value);
	const report = reportOf(raw);
	for (const [name, key, , what, want] of cases) {
		const table = tableCalled(report, `${what} of ${name} where an index has its own`);
		assert(table, `nothing is said of the ${key} of ${name}`);
		same(table.head.map((c) => plainly(c)), ['Rock', key === 'delay' ? 'Delay (year)' : what], `the columns for ${key} of ${name}`);
		same(table.rows.map((row) => row.map((c) => plainly(c) || (c.some((x) => x.math) ? 'an equation' : 'nothing'))), [['gneiss', want]], `${key} of ${name}`);
	}
	same(saying().length, cases.length, 'and no table more');
});

test('the results are those of the run, to the limits, the points and the peaks', () => {
	const raw = lake();
	const results = resultsOf(raw, ['Lake [I-129]']);
	const report = reportOf(raw, { results, pictures: new Set(['chart']) });
	const e5 = (t) => Math.exp(-0.05 * t);
	const [[line, unit, most, when, last]] = cells(tableCalled(report, 'The largest value'));
	same([line, unit, most, when], ['Lake [I-129]', 'Bq', '1', '0'], 'the line on the chart');
	assert(Math.abs(Number(plainly([last]).replace(/\s*×\s*10\D*(\d+)/, 'e-$1')) / e5(100) - 1) < 1e-3, `at the end ${last}, not ${e5(100)}`);
	same(cells(tableCalled(report, 'Peaks and totals')).map((r) => [r[0], r[2]]), [['Most', '2'], ['Again', '1']], 'the peaks');
	const limits = cells(tableCalled(report, 'How the results stand'));
	same(limits.map((r) => r[2]).sort(), ['Near.Dose [Cs-137]', 'Near.Dose [I-129]'], 'every series of the block the limit is on');
	assert(limits.every((r) => r[1] === '4' && r[3] === '2' && r[5] === '0.5'), JSON.stringify(limits));
	const [[name, points, factor, within]] = cells(tableCalled(report, 'How the model stands'));
	same([name, points, within], ['Sampling', '2 of 2', '2 of 2'], 'the measured points');
	assert(Number(factor) > 0.9 && Number(factor) < 1.3, `the model over measured is ${factor}`);
	// The caption says which block is drawn.
	same(plainly(report.body.find((n) => n.key === 'chart').say), 'What the run came to: Lake', 'the caption');
});

test('what has to be fetched first is all that is read', () => {
	const raw = lake();
	const results = resultsOf(raw, ['Lake [I-129]']);
	const wanted = seriesRead(raw, results).map((i) => results.outputs[i].label);
	reportOf(raw, { results });
	const read = [...results.asked].filter((label) => results.outputs.some((o) => o.label === label));
	assert(read.length >= 4, `only ${read} were read`);
	same(read.filter((label) => !wanted.includes(label)), [], 'read and not fetched');
});

test('the nearest to its limit is the first', () => {
	const raw = lake({ expressions: [{ name: 'Dose', system: 'Near', unit: 'Sv/year', equation: 'Lake * f' }] });
	raw.parameters.push({ name: 'f', index_lists: ['Radionuclides'], value: 1, entries: [{ index: { Radionuclides: 'I-129' }, value: 3 }] });
	const report = reportOf(raw, { results: resultsOf(raw, []) });
	same(cells(tableCalled(report, 'How the results stand')).map((r) => [r[2], r[5]]), [['Near.Dose [I-129]', '0.75'], ['Near.Dose [Cs-137]', '0.25']], 'the order');
});

test('a sample has a table of its own, at the time its mean is largest', () => {
	const raw = lake();
	const sample = {
		t: [0, 1, 2], iterations: 12000, quantiles: [0.05, 0.25, 0.5, 0.75, 0.95],
		of: (label) => (label === 'Lake [I-129]' ? { mean: [1, 5, 2], q: [[0, 1, 0], [0, 2, 0], [0, 4, 0], [0, 8, 0], [0, 9, 0]] } : null),
	};
	const report = reportOf(raw, { results: { ...resultsOf(raw, ['Lake [I-129]', 'Lake [Cs-137]']), sample, says: 'as the median' }, pictures: new Set(['chart']) });
	const table = tableCalled(report, 'What 12');
	same(table.head.map((c) => plainly(c)).slice(2), ['Time (year)', 'Mean', '5th percentile', 'Median', '95th percentile'], 'the columns');
	same(cells(table), [['Lake [I-129]', 'Bq', '1', '5', '1', '4', '9']], 'the values');
	assert(/12.000 realisations/.test(plainly(table.say)), plainly(table.say));
	assert(tableCalled(report, 'The largest value of each line in the model’s own run'), 'the other tables do not say whose they are');
	assert(plainly(report.body.find((n) => n.key === 'chart').say).endsWith('; as the median'), 'the caption does not say what is drawn');
});

test('the Word file is XML in every part, and each mark is there once', async () => {
	const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47);
	for (const [file, raw] of [...examples.filter(([f]) => /biosphere|waste|farfield|recorders/.test(f)), ['lake', lake()]]) {
		const pictures = new Map(everyPicture(raw).map((k) => [k, { png, width: 700, height: 400 }]));
		const report = reportOf(raw, { pictures, results: file === 'lake' ? resultsOf(raw, ['Lake [I-129]']) : null });
		const files = await unzip(await reportDocx(report, pictures));
		const read = (name) => new TextDecoder().decode(files.get(name));
		const doc = read('word/document.xml');
		for (const name of files.keys()) if (/\.(xml|rels)$/.test(name)) parseXML(read(name));
		const marks = [...doc.matchAll(/<w:bookmarkStart [^>]*w:name="([^"]+)"/g)].map((m) => m[1]);
		same(new Set(marks).size, marks.length, `${file}: a mark twice`);
		for (const [, to] of doc.matchAll(/ REF (\S+)/g)) assert(marks.includes(to), `${file}: ${to} is not there`);
	}
});

test('the web page needs nothing beside it', () => {
	const raw = lake();
	const pictures = new Map(everyPicture(raw).map((k) => [k, { url: 'data:image/svg+xml;base64,PHN2Zy8+', width: 700 }]));
	const page = reportHtml(reportOf(raw, { pictures }), pictures);
	assert(!/<script|<link|@import|url\((?!data:)|src="(?!data:)/.test(page), 'it fetches something');
	assert(page.includes('A lake &amp; &lt;its&gt; 50 % dose_1') && !page.includes('<its>'), 'a name is read as mark-up');
	const ids = new Set([...page.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
	for (const [, to] of page.matchAll(/href="#([^"]+)"/g)) assert(ids.has(to), `nothing at #${to}`);
});

test('the LaTeX closes what it opens, and prints what is a command to it', () => {
	same(texted('a_b & 5 % {x} #1 $y$').replace(/\\[_&%{}#$]/g, '').match(/[_&%{}#$]/), null, 'what is left bare');
	for (const [file, raw] of [...examples, ['lake', lake()]]) {
		const pictures = new Map(everyPicture(raw).map((k, i) => [k, { file: `figures/f${i}.png`, width: 700 }]));
		const tex = reportTex(reportOf(raw, { pictures, results: file === 'lake' ? resultsOf(raw, ['Lake [I-129]']) : null }), pictures);
		const open = [];
		for (const [, what, name] of tex.matchAll(/\\(begin|end)\{([^}]+)\}/g)) {
			if (what === 'begin') open.push(name); else same(open.pop(), name, `${file}: closed`);
		}
		same(open, [], `${file}: left open`);
		const bare = tex.replace(/\\[\\{}]/g, '');
		same((bare.match(/\{/g) ?? []).length, (bare.match(/\}/g) ?? []).length, `${file}: braces`);
		const labels = new Set([...tex.matchAll(/\\label\{([^}]+)\}/g)].map((m) => m[1]));
		for (const [, to] of tex.matchAll(/\\ref\{([^}]+)\}/g)) assert(labels.has(to), `${file}: ${to} is not there`);
	}
});

test('the columns of a table have the width of the page and no more', () => {
	const row = (...c) => c.map((x) => [x]);
	const long = 'a very long thing to say of a parameter, '.repeat(8);
	for (const node of [{ head: row('A', 'B'), rows: [row('x', long), row('y', long)] }, { head: null, rows: [row('Name', long)] }, { head: row('A'), rows: [row('1')] }]) {
		const { widths } = columnsOf(node, { across: 9000, char: 98, gap: 200 });
		assert(widths.every((w) => w > 0) && widths.reduce((a, b) => a + b, 0) <= 9001, `${widths}`);
	}
});

test('a number is said to the figures it has, and a count as one', () => {
	const flat = (v) => numberRuns(v).map((r) => r.up ?? r).join('');
	same(flat(0.1 + 0.2), '0.3', 'the last bits of a number are not printed');
	same(numberRuns(-1.5e-9).at(-1), { up: '−9' }, 'the power is raised');
	same(flat(NaN), '—', 'no number');
	assert(flat(12345).length === 6 && !flat(12345).includes(','), 'a comma parts thousands');
});

test('the page writes it from a copy of the model, which the writing makes whole', () => {
	const app = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
	const at = app.indexOf('async function saveReport(');
	assert(at > 0, 'saveReport is not found');
	assert(app.slice(at, app.indexOf('\n}', at)).includes('const project = structuredClone(engineRaw());'), 'the model itself is handed over');
});

/**
 * A model written out as a report: what it is, its diagrams, every equation
 * with what each symbol in it stands for, its data and its settings, and what
 * the run on screen came to.
 *
 * What a model file is to a program, this is to a reader who has not got the
 * program: the appendix a modelling report needs, and the paper a reviewer
 * wants beside the screen. Nothing in it is written by hand and nothing in it
 * is stored, so it cannot be about another version of the model than the one
 * it was made from.
 *
 * This makes the report, and not a file of it. What comes out is a list of
 * nodes, each numbered where a reader goes to it by number, and the writers in
 * ../io (reporthtml.js, reportdocx.js and reporttex.js) set that one list each
 * in its own way: Equation 7 is Equation 7 in all three.
 *
 *   { k: 'head', level, say, id, n }       `n`: its number, `2.1`
 *   { k: 'para', say, as, id }             `as`: 'block', what a block is before
 *                                          its equation; 'where', what the symbols
 *                                          are after it; 'note', small print
 *   { k: 'eq', left, right, id, n }
 *   { k: 'table', say, head, rows, align, id, n }   `head` is null where it has none
 *   { k: 'figure', key, say, id, n }       a picture the caller has, by its key
 *   { k: 'items', items }
 *
 * Text is a list of runs: a string, or one of `{ b }` (strong) and `{ i }`
 * (slanted), which hold runs; `{ code }`, as it is typed in the model;
 * `{ math }`, a layout of ./formula.js in the line; `{ unit }`, with its powers
 * raised; `{ up }`; `{ under }`, runs on a line of their own below, in small
 * print; and `{ to, k, n }`, a reference to something numbered. A cell of a
 * table is a list of runs too. While the
 * report is being made a run may also be a function that gives runs: what can
 * only be said once everything has its number.
 */

import * as ed from './edit.js';
import { blockIndex } from './blocks.js';
import { describeCategory } from './categories.js';
import { describeCorrelation } from './correlate.js';
import { isSeries } from './derived.js';
import { ACTIONS, DIS_LABEL, normaliseActions, shareText, timingOf } from './disruption.js';
import { halfLifeText } from './decaydb.js';
import { OUTFLOW_LABEL, activeEquationKeys, farfSetting } from './farfield.js';
import { letter, numberLayout, walk } from './formula.js';
import { summariseIndexList } from './indexlists.js';
import { INTERPOLATION_BLURB, pointNumber } from './lookup.js';
import { mathOf } from './mathmodel.js';
import { complete, cutEnds, describePDF, kindInfo, nothingLeft, shareUnit, specOf } from './pdf.js';
import { PEAK_LABEL, peaksOf, readPeaks } from './peaks.js';
import { DEFAULT_SIMULATION } from './project.js';
import { QA_LABEL, enabled as reviewed, statuses } from './qa.js';
import { EVENT_FIELDS, RECORDER_KINDS } from './recorders.js';
import { againstLimit, compared, fitOf, readReferences, referencesOf, seriesOf } from './references.js';
import { REPORT_PARTS } from './reportcontents.js';
import { declaredSwitchTimes } from './switchtimes.js';
import { baseName, systemOf } from './systems.js';
import { ordinal, percentOf } from './distribution.js';
import { describeSeries } from './timeseries.js';
import { hasNoUnit } from './unitcheck.js';
import { inventoryUnit } from './units.js';
import { FAILURE_KEYS, WASTE_LABEL, WASTE_NUCLIDE_KEYS, failureOf, wasteUnit } from './wastepackage.js';
import { SOLVER_OPTIONS, SOLVER_OPTION_INFO, solverLabel } from '../ode/solvers.js';

/** What a numbered node is called where it is referred to. */
export const NUMBERED = { eq: 'Equation', table: 'Table', figure: 'Figure' };

/** The rows a table is let have. A value for each of a thousand combinations is a file, not a page. */
const MOST_ROWS = 400;
/** The names a cell is let have. */
const MOST_NAMES = 60;
/** The blocks on a chart that its caption names. */
const MOST_CHARTED = 8;
/** How many columns of values stand beside one another on a page, and how many with their distributions. */
const ACROSS = 5;
const ACROSS_SPREAD = 3;

/** The kinds in the order their equations are given, and what a section of them is headed. */
const KINDS = [
	['compartment', 'Compartments'], ['waste_package', 'Waste packages'], ['farfield', 'Far-field pathways'],
	['transfer', 'Transfers'], ['inflow', 'Inflows'], ['expression', 'Expressions'],
	['index_reduction', 'Operations over an index'], ['block_reduction', 'Blocks combined'], ['function', 'Functions'],
	['min_max', 'Largest and smallest so far'], ['running_mean', 'Running means'], ['snapshot', 'Snapshots'],
	['delay', 'Delays'], ['trigger', 'Triggers'], ['event', 'Events'],
];

/** What one block of a kind is called in a count of them, where its name in the file says it badly. */
const ONE_OF = {
	lookup: 'lookup table', index_reduction: 'operation over an index', block_reduction: 'combination of blocks',
	min_max: 'largest or smallest value so far', farfield: 'far-field pathway',
};
const MANY_OF = { index_reduction: 'operations over an index', block_reduction: 'combinations of blocks', min_max: 'largest or smallest values so far' };

/** The units ICRP 107 gives half-lives in, in words, and how many of them one is. */
const SPANS = {
	us: [1e-6, 'seconds'], ms: [1e-3, 'seconds'], s: [1, 'seconds'], m: [1, 'minutes'], h: [1, 'hours'], d: [1, 'days'],
	y: [1, 'years'], ky: [1e3, 'years'], My: [1e6, 'years'], By: [1e9, 'years'], Gy: [1e9, 'years'],
};

/** The kinds that are told of in words and not by an equation. */
const REMEMBERS = new Set(['min_max', 'running_mean', 'snapshot', 'delay', 'trigger', 'event']);
/** What an index of one of those may have instead of the block's own, as the table of them calls it. */
const OWN = {
	target: 'Target', delay: 'Delay', initial: 'Start value', trigger: 'Trigger',
	reset_trigger: 'Reset trigger', start_trigger: 'Start trigger', stop_trigger: 'Stop trigger',
	first: 'First expression', second: 'Second expression', direction: 'Direction',
};

/** How a set of packages fails, after the name of it. */
const FAILING = {
	never: 'which never fail', at: 'which all fail at one time', uniform: 'which fail evenly over a window',
	exponential: 'which fail at a constant rate', weibull: 'which fail by a Weibull distribution',
};

const isNumber = (s) => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s);
const text = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const minus = (n) => String(n).replace('-', '−');
const sentence = (s) => s.replace(/^./, (c) => c.toUpperCase());
/** A count, written as the numbers beside it are: `12 345`. */
const counted = (n) => numberRuns(n).map((r) => r.up ?? r).join('');
const plural = (n, one, many = `${one}s`) => `${counted(n)} ${n === 1 ? one : many}`;

/** Runs with what was put off until now said in its place. */
const said = (runs) => runs.flatMap((r) => (typeof r === 'function' ? said(r()) : [r]));

/** What a person has written, with what stands in `backticks` as it is typed. */
const prose = (written) => text(written).split(/`([^`]+)`/).map((part, i) => (i % 2 ? { code: part } : part)).filter((part) => part !== '');

/** Runs with something between each two of them, those that say nothing left out. */
function joined(list, between) {
	const out = [];
	for (const runs of list) if (runs?.length) out.push(...(out.length ? [between] : []), ...runs);
	return out;
}

/** A number as it is written in a text: `1.5 × 10⁻⁵`, with the power raised. */
export function numberRuns(value) {
	if (Number.isNaN(value)) return ['—'];
	// What sixteen and seventeen figures add is not the number but how a computer keeps it: 0.30000000000000004 is 0.3.
	const n = numberLayout(Math.abs(Number.isFinite(value) ? Number(value.toPrecision(15)) : value));
	const lead = `${value < 0 ? '−' : ''}${n.digits ?? ''}`;
	return n.exp == null ? [lead] : [`${lead}${n.digits ? '\u2009×\u2009' : ''}10`, { up: minus(n.exp) }];
}

/**
 * Which of a run's series the results of a report are read from, by their
 * numbers: what has to be there before `reportOf` is given the run.
 *
 * @param {{t, outputs, shown?: string[]}} run
 * @returns {number[]}
 */
export function seriesRead(project, { t, outputs, shown = [] }) {
	const read = new Set(shown);
	readPeaks(project, t, (label) => { read.add(label); return null; }, () => '');
	const limited = readReferences(project).flatMap((r) => seriesOf(outputs, r));
	return [...new Set([...outputs.flatMap((o, i) => (read.has(o.label) ? [i] : [])), ...limited])];
}

/** A result, to four figures: what is worth printing of one. */
const roundly = (v) => numberRuns(Number.isFinite(v) ? Number(v.toPrecision(4)) : v);

/** What the text says up to its first stop, for a line that has room for no more. */
function firstSentence(comment, most = 160) {
	const all = text(comment);
	const [one] = /^.*?[.!?](?=\s+\p{Lu}|$)/u.exec(all) ?? [all];
	const cut = one.replace(/\.$/, '');
	return cut.length <= most ? cut : `${cut.slice(0, most).replace(/\s+\S*$/, '')} …`;
}

/**
 * @param {object} project  a copy of the model as the editor holds it: what
 *   reads its index lists makes them whole in it
 * @param {object} [how]
 * @param {string[]} [how.parts]  keys of `REPORT_PARTS`; all of them without it
 * @param {Set<string>|Map<string, *>} [how.pictures]  the keys of the pictures
 *   there are: `diagram:` and the path of a sub-system, and `chart`
 * @param {object|null} [how.results]  the run on screen, where it is of this
 *   model: `{t, outputs, valuesOf, shown, says, sample}`, `shown` the labels of
 *   the lines on the chart and `says` what is drawn, where that is more than one
 *   run; `sample`, where there is one, `{t, iterations, kept, seed, latin,
 *   drawn, quantiles, of}`: what it was drawn with, how many of the realisations
 *   its categories keep, `drawn` the `{varied, correlations}` it was drawn by, and
 *   `of` giving the `{mean, q}` of a label over time, `q` a curve for each quantile
 * @param {string} [how.made]  what the report was made with
 * @param {Date} [how.at]
 * @returns {{title: string, lead: Array<[string, Array]>, body: object[]}}
 */
export function reportOf(project, {
	parts = REPORT_PARTS.map((p) => p.key), pictures = new Set(), results = null, made = '', at = new Date(),
} = {}) {
	const has = (part) => parts.includes(part);
	const index = blockIndex(project);
	const math = mathOf(project, index);
	const left = ed.leftOutOfRun(project);
	const sim = { ...DEFAULT_SIMULATION, ...(project.simulation ?? {}) };
	const timeUnit = sim.time_unit;

	const body = [];
	const counts = { eq: 0, table: 0, figure: 0, head: 0 };
	/** Which numbered node gives each block its value. */
	const given = new Map();
	/** And which its values at the start, where an index has its own. */
	const starts = new Map();
	/** Every layout set in an equation, for the letters in them. */
	const layouts = [];

	const place = [];
	const head = (level, ...say) => {
		place.length = level;
		place[level - 1] = (place[level - 1] ?? 0) + 1;
		body.push({ k: 'head', level, say, id: `head_${++counts.head}`, n: Array.from(place, (n) => n ?? 1).join('.') });
	};
	const para = (say, as = null) => { if (say.length) body.push({ k: 'para', say, as }); };
	const numbered = (k, node, defines = []) => {
		const n = ++counts[k];
		const it = { k, n, id: `${k}_${n}`, ...node };
		body.push(it);
		for (const q of defines) if (!given.has(q)) given.set(q, it);
		return it;
	};
	const table = (say, heads, rows, { align = [], defines = [], from = null } = {}) => {
		if (!rows.length) return null;
		const it = numbered('table', { say, head: heads, rows: rows.slice(0, MOST_ROWS), align }, defines);
		if (rows.length > MOST_ROWS) {
			para([`The first ${MOST_ROWS} of ${counted(rows.length)} rows.${from ? ` ${from}` : ''}`], 'note');
		}
		return it;
	};
	const figure = (key, ...say) => { if (pictures.has(key)) numbered('figure', { key, say }); };
	const refer = (it) => ({ to: it.id, k: it.k, n: it.n });
	const equation = ({ left: l, right }, defines = []) => {
		layouts.push(l, right);
		return numbered('eq', { left: l, right }, defines);
	};

	// --- what is said of a block ---------------------------------------------
	const blockOf = (q) => index.get(q)?.block;
	const unitOf = (q) => {
		const { block, kind } = index.get(q);
		const unit = text(kind === 'transfer' || kind === 'inflow' ? ed.derivedUnit(project, block, kind) : block.unit);
		return hasNoUnit(unit) ? '' : unit;
	};
	/** Whether a block is drawn as it is called, so that its name need not be said beside it. */
	const plainly = (q) => {
		const drawn = math.drawn(q);
		return drawn.k === 'name' && !drawn.sub.length && !drawn.sup && !drawn.pre && drawn.base === blockOf(q).name;
	};
	/** A setting or an equation in a line of text: a number, mathematics, or as it is typed where it cannot be read. */
	const value = (typed, me = null) => {
		const s = text(typed);
		if (!s) return ['—'];
		if (isNumber(s)) return numberRuns(Number(s));
		const set = me && math.equation(s, me);
		return set ? [{ math: set }] : [{ code: s }];
	};
	const inUnit = (runs, unit) => (text(unit) ? [...runs, '\u00a0', { unit: text(unit) }] : runs);
	/** A time as it is said: `1 year`, `100 years`. */
	const inTime = (runs, v) => inUnit(runs, Number(v) === 1 ? timeUnit : `${timeUnit}s`);
	const time = (v) => inTime(numberRuns(Number(v)), v);

	/**
	 * What a symbol stands for: what the block is, in what unit, and where it
	 * is given. Null for one of which there is nothing to say.
	 */
	const meaning = (q, sign, from) => {
		const it = given.get(q);
		const { kind } = index.get(q);
		const said = prose(firstSentence(blockOf(q).comment));
		// One that is told of in words has no number to go to: what it is says where to look.
		const says = said.length || it || !REMEMBERS.has(kind) ? said : [`a ${ONE_OF[kind] ?? kind.replaceAll('_', ' ')}`];
		const named = plainly(q) && systemOf(blockOf(q)) === systemOf(blockOf(from)) ? null : [{ code: q }];
		const where = joined([named, it && [refer(it)]], ', ');
		if (!says.length && !unitOf(q) && !where.length) return null;
		return [{ math: sign }, ...(says.length ? [': ', ...says] : []), ...(inUnits(q, ', in ') ?? []),
			...(where.length ? [' (', ...where, ')'] : [])];
	};
	/** A symbol as an equation has it, without the indices it is read at there: with its sub-system, where it is written with one. */
	const unread = (n) => {
		const own = math.drawn(n.to);
		const next = n.sub[own.sub?.length ?? 0];
		return own.k === 'name' && next?.text === systemOf(blockOf(n.to)) ? { ...own, sub: [...own.sub, next] } : own;
	};
	/** What the symbols of some equations of `q` stand for, those that are the block itself passed over. */
	const where = (q, equations) => {
		const names = new Map();
		walk(equations.flatMap((e) => [e.left, e.right]), (n) => { if (n.k === 'name' && n.to && n.to !== q && !names.has(n.to)) names.set(n.to, unread(n)); });
		// Once everything has its number, so that it can refer to what comes later.
		para([() => {
			const all = [...names].map(([to, sign]) => meaning(to, sign, q)).filter(Boolean);
			return all.length ? ['where ', ...joined(all, '; '), '.'] : [];
		}], 'where');
	};
	/**
	 * The lists a block is over that its letters do not say: where `j` runs
	 * over Object, a block over the wetlands among them is only for those.
	 */
	let runsOver = null;
	const onlyOver = (q) => {
		runsOver ??= new Map(math.legend(layouts).filter(({ sign }) => sign.k === 'letter').map(({ sign, text: list }) => [sign.text, list]));
		return ed.effectiveDims(project, blockOf(q)).filter((d) => {
			const list = !ed.isScenarioDim(project, d) && runsOver.get(math.letterOf(d).text);
			return list && list !== d;
		});
	};
	/** The unit of a block, as one of the facts of it: `in years`, `in Bq`. */
	const inUnits = (q, before = 'in ') => {
		const unit = unitOf(q);
		return unit ? [before, { unit: unit === timeUnit ? `${unit}s` : unit }] : null;
	};
	/** A block's name, some facts of it and what it is, before its equations. */
	const opening = (q, facts = [], { always = false } = {}) => {
		const block = blockOf(q);
		para([() => {
			const only = onlyOver(q);
			const known = joined([...facts, only.length ? [`for each of ${only.join(' and ')}`] : null], ', ');
			if (!always && !text(block.comment) && !known.length && plainly(q)) return [];
			return [{ b: [block.name] }, ...(known.length ? [', ', ...known] : []), '.', ...(text(block.comment) ? [' ', ...prose(block.comment)] : [])];
		}], 'block');
	};

	/** The indices of a block that are said where it is given a value of its own for each. */
	const dimsOf = (q) => ed.effectiveDims(project, blockOf(q)).filter((d) => !ed.isScenarioDim(project, d) || (blockOf(q).entries ?? []).some((e) => d in (e.index ?? {})));

	/** The equations some indices have instead of the block's own; `shown` writes one that is no equation. */
	const perIndex = (q, key, says, unit = '', shown = null) => {
		const block = blockOf(q);
		const own = (block.entries ?? []).filter((e) => Object.hasOwn(e, key));
		if (!own.length) return;
		const me = math.ownerOf(q);
		const dims = ed.effectiveDims(project, block).filter((d) => own.some((e) => e.index?.[d] != null));
		table([`${says} of `, { code: q }, ' where an index has its own'], [...dims.map((d) => [d]), [says, ...(unit ? [' (', { unit }, ')'] : [])]],
			own.map((e) => [...dims.map((d) => [text(e.index?.[d]) || 'every other']), shown?.(e[key]) ?? value(e[key], me)]),
			{ align: [...dims.map(() => 'l'), own.every((e) => isNumber(text(e[key]))) ? 'r' : 'l'] });
	};

	// --- the overview --------------------------------------------------------
	const running = [...index].filter(([q]) => !left.has(q));
	const paths = ['', ...ed.systems(project)];
	// What decays, and what else the model follows: a stable element, water, a
	// population. The catalogue holds both.
	const decaying = ed.nuclideList(project);
	const nuclides = ed.projectNuclides(project, decaying?.name ?? null);
	const known = new Set((decaying?.indices ?? []).map((i) => i?.name ?? i));
	const materials = ed.projectNuclides(project).filter((n) => !known.has(n) && !nuclides.includes(n));

	function overview() {
		head(1, 'Overview');
		for (const line of String(project.description ?? '').split(/\n+/)) para(prose(line));
		const kinds = Object.keys(ed.KIND_LABEL)
			.map((kind) => [kind, running.filter(([, f]) => f.kind === kind).length])
			.filter(([, n]) => n)
			.map(([kind, n]) => plural(n, ONE_OF[kind] ?? kind.replaceAll('_', ' '), MANY_OF[kind] ?? ed.KIND_LABEL[kind].toLowerCase()));
		const scenarios = ed.scenarioNames(project);
		table(['The model in short'], null, [
			[['Time'], [...numberRuns(Number(sim.start_time)), ' to ', ...time(sim.end_time)]],
			nuclides.length ? [['Nuclides'], [names(nuclides)]] : null,
			nuclides.length ? [['Amounts in'], [{ unit: inventoryUnit(project) }]] : null,
			materials.length ? [[nuclides.length ? 'Other materials' : 'Materials'], [names(materials.map((m) => {
				const unit = text(ed.materialUnit(project, m));
				return unit ? `${m} (${unit})` : m;
			}))]] : null,
			scenarios.length ? [['Scenario'], [`${ed.activeScenario(project)}, one of ${scenarios.join(', ')}`]] : null,
			[['Blocks'], [`${counted(running.length)}: ${kinds.join(', ')}`]],
			paths.length > 1 ? [['Sub-systems'], [names(paths.slice(1))]] : null,
			[['Integrated'], [plural(ed.stateCount(project), 'state')]],
		].filter(Boolean));
		if (has('diagrams')) figure('diagram:', 'The model');
	}

	// --- the equations -------------------------------------------------------
	/** A sub-system: its diagram, and the blocks that are in it and not in one further in. */
	function system(path) {
		const own = running.filter(([, { block }]) => systemOf(block) === path);
		const here = KINDS.map(([kind, title]) => [title, own.filter(([, f]) => f.kind === kind)]).filter(([, blocks]) => blocks.length);
		const drawn = path && has('diagrams') && pictures.has(`diagram:${path}`);
		if (!here.length && !drawn) return;
		// A model with no sub-systems has no heading to say that it is itself.
		const level = paths.length > 1 ? 3 : 2;
		if (level === 3) head(2, path || 'The top level');
		if (path && ed.isTransport(project, path)) {
			const parts = ed.transportParts(project, path);
			const { n, why } = ed.transportNumber(project, parts);
			const [first, last, i] = [parts.begin, parts.end, parts.counter].map((b) => b && { b: [b.name] });
			if (first && last) {
				para([`A transport: a chain of ${why ? 'compartments' : plural(n, 'compartment')} that are all alike, drawn as the first of them, `, first, ', and the last, ', last,
					'. A transfer between those two is there between every two neighbours in the chain. What comes from outside arrives at ', first, ', and what leaves the chain leaves from ', last, '. ',
					...(i ? [i, ' is the number of a compartment in the chain, 1 at ', first, '.'] : [])]);
			}
		}
		if (drawn) figure(`diagram:${path}`, 'The sub-system ', { code: path });
		for (const [title, blocks] of here) {
			head(level, title);
			for (const [q, { block, kind }] of blocks) written(q, block, kind);
			if (blocks[0][1].kind === 'compartment') byIndex(blocks.map(([q]) => q), 'initial', 'What there is at the start');
		}
	}

	/** One block: what it is, its equations, and what is in them. */
	function written(q, block, kind) {
		const me = math.ownerOf(q);
		const unit = inUnits(q);
		const defined = math.definitions(q);
		/** The equations of a block that is one, or as it is typed where it cannot be read. */
		const typed = (key) => {
			for (const d of defined) equation(d, [q]);
			if (!defined.length && text(block[key])) para([{ code: `${block.name} = ${text(block[key])}` }]);
			perIndex(q, key, { rate: 'Rate', equation: 'Equation' }[key] ?? 'Value');
			where(q, defined);
		};
		const role = ed.transportOf(project, block) ? ed.transportRole(block) : null;
		// What it is has been said of the chain as a whole.
		if (role === 'counter') return;
		if (role === 'operation') {
			const sums = `the ${block.operation === 'mean' ? 'mean' : 'sum'} of what the chain’s compartments hold`;
			opening(q, [[{ point: 'of a place in the chain, from 0 to 1: what the compartment there holds', range: `of two places in the chain, from 0 to 1: ${sums} between them` }[block.argument] ?? sums], unit], { always: true });
			return;
		}
		switch (kind) {
			case 'compartment': {
				const start = text(block.initial);
				const each = (block.entries ?? []).some((e) => Object.hasOwn(e, 'initial'));
				const plain = !start || isNumber(start);
				// Every compartment of a chain starts as its first one says.
				opening(q, role === 'end' ? [unit] : [
					unit, each ? [() => (starts.has(q) ? ['at the start as in ', refer(starts.get(q))] : ['with a start of its own for some indices'])]
						: plain ? [...numberRuns(Number(start || 0)), ' at the start'] : null,
					block.non_negative === false ? ['allowed below zero'] : null,
					block.handle_decay === false && nuclides.length ? ['without decay'] : null,
				], { always: true });
				const rate = math.rateOfChange(q, { leftOut: left });
				const change = equation({ left: rate.left, right: rate.whole }, [q]);
				const begun = plain || role === 'end' ? [] : defined;
				for (const d of begun) equation(d);
				perIndex(q, 'dydt', 'dy/dt term');
				where(q, [change, ...begun]);
				return;
			}
			case 'transfer':
				opening(q, [
					[`from ${block.from ? baseName(block.from) : 'outside the model'} to ${block.to ? baseName(block.to) : 'outside the model'}`],
					unit, block.multiply_by_donor === false ? ['the flux itself, whatever is left to take'] : null,
				], { always: true });
				typed('rate');
				return;
			case 'inflow': opening(q, [[`into ${baseName(block.to ?? '') || 'nothing'}`], unit], { always: true }); typed('rate'); return;
			case 'expression': opening(q, [role === 'number' ? ['how many compartments the chain has'] : null, unit]); typed('equation'); return;
			case 'function': opening(q, [unit]); typed('equation'); return;
			case 'index_reduction': case 'block_reduction': opening(q, [unit]); typed('target'); return;
			case 'waste_package': packages(q, block, me); return;
			case 'farfield': farfield(q, block, me); return;
			default: {
				opening(q, [remembers(block, kind, me), unit], { always: true });
				if (!RECORDER_KINDS.includes(kind)) return;
				for (const key of ed.entryKeys(kind)) {
					perIndex(q, key, OWN[key], key === 'delay' ? timeUnit : '',
						key === 'direction' ? (v) => [text(v)] : EVENT_FIELDS[kind].includes(key) ? (v) => (text(v) ? null : ['none']) : null);
				}
			}
		}
	}

	/** What a block that remembers holds, and when a trigger or an event happens, in words. */
	function remembers(block, kind, me) {
		const at = (key, none = '—') => (text(block[key]) ? value(block[key], me) : [none]);
		const driven = [
			['start_trigger', 'from when '], ['stop_trigger', 'until '], ['reset_trigger', 'begun again when '],
		].filter(([key]) => text(block[key])).map(([key, says]) => [says, ...at(key), ' fires']);
		const of = (says) => joined([[says, ...at('target')], ...driven], ', ');
		switch (kind) {
			case 'min_max': return of(`the ${block.operation === 'min' ? 'smallest' : 'largest'} value so far of `);
			case 'running_mean': return of('the mean so far of ');
			case 'snapshot': return [...at('target'), ' as it was when ', ...at('trigger', 'no trigger'), ' last fired',
				...(text(block.initial) ? [', and before that ', ...at('initial')] : [])];
			case 'delay': return [...at('target'), ' as it was ', ...inTime(at('delay', '0'), block.delay), ' earlier'];
			case 'trigger': return ['fires when ', ...at('first', '0'),
				{ rising: ' rises past ', falling: ' falls past ' }[block.direction] ?? ' crosses ', ...at('second', '0')];
			default: return happens(block, me, at);
		}
	}

	function happens(block, me, at) {
		const when = timingOf(block);
		const says = when === 'trigger' ? ['happens when ', ...at('trigger'), ' fires']
			: when === 'at' ? ['happens at ', ...inTime(at('at'), block.at)]
				: ['happens at random, at the rate ', ...inUnit(at('rate'), `1/${timeUnit}`),
					...['from', 'until'].filter((key) => text(block[key])).flatMap((key) => [`, ${DIS_LABEL[key].toLowerCase()} `, ...at(key)])];
		const does = normaliseActions(block.actions).filter((a) => ACTIONS.includes(a.kind)).map((a) => [a.kind === 'fail'
			? `fails ${shareText(a.fraction)} of the packages in ${baseName(a.block ?? '') || '—'}`
			: `moves ${shareText(a.fraction)} of ${baseName(a.from ?? '') || '—'} ${a.to ? `to ${baseName(a.to)}` : 'out of the model'}`]);
		return joined([says, ...does], ', ');
	}

	/** The settings of a block that is a calculation of its own, by the symbols its equations have for them. */
	function settings(q, me, all) {
		const block = blockOf(q);
		const keys = all.filter((s) => text(block[s.key]));
		table(['What ', { code: q }, ' is given'], [['Setting'], ['Symbol'], ['Unit'], ['Value']], keys
			.map(({ key, what, unit }) => [[what], [{ math: math.settingSymbol(me, key) }], unit ? [{ unit }] : [], value(block[key], me)]), { align: ['l', 'l', 'l', 'r'] });
		where(q, keys.map(({ key }) => ({ right: math.equation(block[key], me) })));
		for (const { key, what, unit } of keys) perIndex(q, key, what, unit);
	}

	function packages(q, block, me) {
		const way = failureOf(block);
		const many = Number(block.packages) > 1 ? plural(Number(block.packages), 'package') : 'packages';
		opening(q, [[`${many} ${FAILING[way] ?? ''}`], inUnits(q, 'its release in '),
			block.handle_decay === false && nuclides.length ? ['without decay inside'] : null], { always: true });
		const all = math.packages(q);
		all.forEach((e, i) => equation(e, i === 2 ? [q] : []));
		if (way === 'at') para(['Every package fails at one time: what is intact is exposed then, all but the share that is released at once.']);
		settings(q, me, [...WASTE_NUCLIDE_KEYS, ...FAILURE_KEYS[way] ?? []]
			.map((key) => ({ key, what: WASTE_LABEL[key], unit: wasteUnit(key, timeUnit, inventoryUnit(project)) })));
	}

	function farfield(q, block, me) {
		const exact = ed.isSemiAnalytic(block);
		opening(q, [inUnits(q, 'its release in ')], { always: true });
		math.path(q).forEach((e, i) => equation(e, i ? [] : [q]));
		para(['where ', { math: letter('τ') }, ' is how far along the path the water is, in travel time, and ', { math: letter('x') },
			' how deep into the rock. The release is the flux at the end of the path. ',
			exact ? 'Worked out exactly, from the path’s transfer function.'
				: `Worked out on ${plural(Number(block.n_f ?? 20), 'cell')} along the fracture, each with ${plural(Number(block.n_m ?? 20), 'layer')} of rock; `
					+ `downstream of it: ${(OUTFLOW_LABEL[Number(block.o_b ?? 1)] ?? text(block.o_b)).replace(/^./, (c) => c.toLowerCase())}.`], 'where');
		settings(q, me, activeEquationKeys(block).map((key) => ({ key, ...farfSetting(key, timeUnit) })));
	}

	// --- the data ------------------------------------------------------------
	/** A distribution in words, from a specification or from the text a project may have of one. */
	const spread = (pdf) => {
		const spec = specOf(pdf);
		const kind = spec && kindInfo(spec.kind);
		if (!kind) return [];
		if (kind.list || !complete(spec)) return [text(describePDF(spec))];
		const p = spec.params;
		const at = (v) => numberRuns(Number(v));
		const share = (v) => `${percentOf(Number(v) / shareUnit(p))}\u00a0%`;
		const says = 'min' in p ? ['from ', ...at(p.min), ' to ', ...at(p.max), ...('mode' in p ? [', most likely ', ...at(p.mode)] : [])]
			: 'x1' in p ? [`${share(p.p1)} of it below `, ...at(p.x1), ` and ${share(p.p2)} below `, ...at(p.x2)]
				: 'gm' in p ? ['geometric mean ', ...at(p.gm), ', geometric standard deviation ', ...at(p.gsd)]
					: ['mean ', ...at(p.mean), ', standard deviation ', ...at(p.sd)];
		// As a run cuts it: between the two ends whichever way round they are
		// written, and not at all where they would leave nothing of it.
		const [low, high] = cutEnds(spec.trmin, spec.trmax);
		const [from, to] = cutEnds(spec.pmin, spec.pmax);
		const whole = nothingLeft(spec) != null;
		const cut = whole ? [] : joined([
			low != null && ['below ', ...at(low)], high != null && ['above ', ...at(high)],
			from != null && [`below its ${ordinal(percentOf(from))} percentile`], to != null && [`above its ${ordinal(percentOf(to))} percentile`],
		], ' and ');
		return [`${kind.label.replace(/ \(.*/, '')}, `, ...says, ...(cut.length ? [', cut off ', ...cut] : []),
			...(whole ? [', drawn whole, as its truncation would leave nothing of it'] : []), ...(spec.group ? [`, drawn with its group, ${spec.group}`] : [])];
	};
	const saved = 'All of them are in the file that Save makes of the data.';

	/**
	 * The values of blocks that have one for each index: those over one list
	 * side by side in a table of its indices, one over two lists in a table of
	 * its own, across where that fits a page.
	 */
	function byIndex(blocks, key, says) {
		const groups = new Map();
		for (const q of blocks) {
			if (!(blockOf(q).entries ?? []).some((e) => Object.hasOwn(e, key))) continue;
			const dims = dimsOf(q);
			const at = dims.join('\u0000');
			if (!groups.has(at)) groups.set(at, { dims, blocks: [] });
			groups.get(at).blocks.push(q);
		}
		const begins = (q, it) => { if (key === 'initial') starts.set(q, it); };
		const heading = (q) => [systemOf(blockOf(q)) ? { code: q } : { math: math.drawn(q) }, ...(unitOf(q) ? [' (', { unit: unitOf(q) }, ')'] : [])];
		const cell = (q, at) => {
			const pdf = key === 'value' ? spread(ed.effectiveValue(blockOf(q), 'pdf', at)) : [];
			return [...value(ed.effectiveValue(blockOf(q), key, at), math.ownerOf(q)), ...(pdf.length ? [{ under: pdf }] : [])];
		};
		const spreads = (q) => key === 'value' && (blockOf(q).pdf || (blockOf(q).entries ?? []).some((e) => e.pdf));
		for (const { dims, blocks: own } of groups.values()) {
			const [first, second] = ed.dimensionIndices(project, dims);
			if (dims.length === 1) {
				const across = own.some(spreads) ? ACROSS_SPREAD : ACROSS;
				for (let i = 0; i < own.length; i += across) {
					const some = own.slice(i, i + across);
					const it = table([`${says}, for each of ${dims[0]}`], [[dims[0]], ...some.map(heading)],
						first.map((a) => [[a], ...some.map((q) => cell(q, { [dims[0]]: a }))]), { align: ['l', ...some.map(() => 'r')], defines: some, from: saved });
					for (const q of some) begins(q, it);
				}
				continue;
			}
			for (const q of own) {
				const say = [`${says}: `, { code: q }, `, for each of ${dims.join(' and ')}`];
				if (dims.length === 2 && Math.min(first.length, second.length) <= (spreads(q) ? ACROSS_SPREAD : ACROSS + 1)) {
					// The shorter list across.
					const [down, across, along, over] = second.length <= first.length ? [dims[0], dims[1], first, second] : [dims[1], dims[0], second, first];
					begins(q, table([...say, ...(unitOf(q) ? [', in ', { unit: unitOf(q) }] : [])], [[down], ...over.map((b) => [b])],
						along.map((a) => [[a], ...over.map((b) => cell(q, { [down]: a, [across]: b }))]), { align: ['l', ...over.map(() => 'r')], defines: [q], from: saved }));
				} else {
					begins(q, table(say, [...dims.map((d) => [d]), heading(q)],
						ed.indexCombinations(project, dims).map((at) => [...dims.map((d) => [at[d]]), cell(q, at)]), { align: [...dims.map(() => 'l'), 'r'], defines: [q], from: saved }));
				}
			}
		}
	}

	function parameters() {
		const all = running.filter(([, f]) => f.kind === 'parameter').map(([q]) => q);
		if (!all.length) return;
		head(1, 'Parameters');
		const each = all.filter((q) => (blockOf(q).entries ?? []).some((e) => Object.hasOwn(e, 'value') || Object.hasOwn(e, 'pdf')));
		const one = all.filter((q) => !each.includes(q));
		const row = (q) => {
			const b = blockOf(q);
			return {
				name: [{ code: q }], symbol: plainly(q) ? [] : [{ math: math.drawn(q) }], says: prose(b.comment),
				unit: unitOf(q) ? [{ unit: unitOf(q) }] : [], value: value(b.value), pdf: spread(b.pdf),
				at: [() => (given.has(q) ? [refer(given.get(q))] : [])],
			};
		};
		const columns = (rows, list) => list.filter(([key, , always]) => always || rows.some((r) => r[key].length));
		const put = (say, list, rows, defines) => {
			const used = columns(rows, list);
			table(say, used.map(([, title]) => [title]), rows.map((r) => used.map(([key]) => r[key])), {
				align: used.map(([key]) => (key === 'value' ? 'r' : 'l')), defines, from: saved,
			});
		};
		const about = [['name', 'Parameter', true], ['symbol', 'Symbol'], ['says', 'What it is'], ['unit', 'Unit']];
		put([one.length === all.length ? 'Parameters' : 'Parameters with one value'], [...about, ['value', 'Value', true], ['pdf', 'Distribution']], one.map(row), one);
		if (!each.length) return;
		// What each of them is first, then what it is at each index; it is given where its values are.
		const rows = each.map(row);
		if (rows.some((r) => r.says.length)) put(['Parameters with a value for each index'], [...about, ['at', 'Values in', true]], rows, []);
		byIndex(each, 'value', 'Values');
	}

	function tables() {
		const all = running.filter(([, f]) => f.kind === 'lookup').map(([q]) => q);
		if (!all.length) return;
		head(1, 'Lookup tables');
		for (const q of all) {
			const b = blockOf(q);
			const by = text(b.argument);
			opening(q, [inUnits(q), by ? ['read at ', { code: by }] : ['read at the time'],
				[INTERPOLATION_BLURB[b.interpolation ?? 'linear'] ?? text(b.interpolation)], b.cyclic ? ['repeated from its end'] : null], { always: true });
			const x = by ? [by] : ['Time (', { unit: timeUnit }, ')'];
			const y = [{ math: math.drawn(q) }, ...(unitOf(q) ? [' (', { unit: unitOf(q) }, ')'] : [])];
			const curves = [...(b.points?.length ? [[[], b.points]] : []),
				...(b.entries ?? []).filter((e) => e.points?.length).map((e) => [[', at ', Object.values(e.index ?? {}).join(', ')], e.points])];
			curves.forEach(([at, points], i) => curve([{ code: q }, ...at], x, y, points, i ? [] : [q]));
		}
	}

	/** The points of a table, in as many columns as keep it short. */
	function curve(say, x, y, points, defines) {
		const across = points.length > 24 ? 3 : points.length > 8 ? 2 : 1;
		const most = MOST_ROWS * across;
		const shown = points.slice(0, most);
		const down = Math.ceil(shown.length / across);
		const one = (v) => (Number.isNaN(pointNumber(v)) ? [] : numberRuns(pointNumber(v)));
		const cells = (p) => (p ? [one(p[0]), [...one(p[1]), ...(p[2] ? [{ under: spread(p[2]) }] : [])]] : [[], []]);
		numbered('table', {
			say, head: Array.from({ length: across }, () => [x, y]).flat(), align: Array(across * 2).fill('r'),
			rows: Array.from({ length: down }, (_, r) => Array.from({ length: across }, (__, c) => cells(shown[r + c * down])).flat()),
		}, defines);
		if (points.length > most) para([`The first ${counted(most)} of ${counted(points.length)} points. ${saved}`], 'note');
	}

	function references() {
		const all = readReferences(project);
		if (!all.length) return;
		head(1, 'Limits and measured data');
		const from = (r) => text(referencesOf(project)[r.i]?.comment);
		const limits = all.filter((r) => r.kind === 'limit');
		table(['Limits'], [['Limit'], ['On'], ['Value'], ...(limits.some(from) ? [['From']] : [])],
			limits.map((r) => [[r.name], [{ code: r.of }], numberRuns(r.value), ...(limits.some(from) ? [[from(r)]] : [])]), { align: ['l', 'l', 'r', 'l'] });
		for (const r of all.filter((d) => d.kind === 'data')) {
			const bars = r.points.some((p) => Number.isFinite(p.low));
			table([`${r.name}: what was measured of `, { code: r.of }, ...(from(r) ? [`. ${from(r)}`] : [])],
				[['Time (', { unit: timeUnit }, ')'], ['Measured'], ...(bars ? [['From'], ['To']] : [])],
				r.points.map((p) => [numberRuns(p.t), numberRuns(p.v), ...(bars ? [numberRuns(p.low), numberRuns(p.high)] : [])]), { align: ['r', 'r', 'r', 'r'] });
		}
	}

	// --- the settings --------------------------------------------------------
	function lists() {
		const on = (list) => (list.indices ?? []).filter((i) => i?.enabled !== false).map((i) => (typeof i === 'string' ? i : i.name));
		// The lists the program makes by itself are in every model: those of the model are the ones it has something in or uses.
		const used = new Set(running.flatMap(([q]) => ed.effectiveDims(project, blockOf(q))));
		const all = ed.indexLists(project).filter((l) => (l.derived || l.auto ? used.has(l.name) : on(l).length || !(l.for_contaminants || l.for_nuclides)));
		if (!all.length) return;
		head(1, 'Index lists');
		table(['Index lists'], [['List'], ['Letter'], ['What it is'], ['Indices']], all.map((l) => [
			[l.name], ed.isScenarioDim(project, l.name) ? [] : [{ math: math.letterOf(l.name) }], [sentence(summariseIndexList(l))], [names(on(l))],
		]));
		if (!nuclides.length) return;
		const pairs = ed.effectiveChains(project).filter(([p, d]) => nuclides.includes(p) && nuclides.includes(d));
		table(['The nuclides'], [['Nuclide'], ['Half-life'], ...(pairs.length ? [['Decays to']] : [])], nuclides.map((n) => [
			[n], halfLife(n),
			...(pairs.length ? [joined(pairs.filter(([p]) => p === n).map(([, d, b]) => [d, ...(Number(b) === 1 ? [] : [' (', ...numberRuns(Number(b)), ')'])]), ', ')] : []),
		]));
	}

	function halfLife(n) {
		const own = Object.hasOwn(project.half_lives ?? {}, n);
		const years = ed.halfLifeOf(project, n);
		if (years == null) return ['not known'];
		if (!Number.isFinite(years)) return ['stable'];
		const [, digits, unit] = (own ? null : /^([\d.eE+-]+)\s*(\S+)$/.exec(halfLifeText(n) ?? '')) ?? [];
		// To the figures it is given with: 0.101 of a million is 101,000 and not a last bit beside it.
		if (SPANS[unit]) return inUnit(numberRuns(Number((Number(digits) * SPANS[unit][0]).toPrecision(12))), SPANS[unit][1]);
		return [...inUnit(numberRuns(years), 'years'), ...(own ? [', set in this model'] : [])];
	}

	function simulation() {
		head(1, 'Simulation');
		const num = (v) => numberRuns(Number(v));
		const own = (Array.isArray(sim.output_times) ? sim.output_times : []).map((s) => describeSeries(s, Number(sim.start_time), Number(sim.end_time))).join('; ');
		const spaced = `${counted(Number(sim.output_points))}, ${sim.spacing === 'linear' ? 'evenly spaced' : 'spaced by the logarithm'}`;
		const options = (SOLVER_OPTIONS[sim.solver] ?? []).filter((key) => sim[key] != null && sim[key] !== '' && sim[key] !== false && Number(sim[key]) !== 0)
			.map((key) => [[SOLVER_OPTION_INFO[key].label], sim[key] === true ? ['on'] : isNumber(String(sim[key]))
				? (SOLVER_OPTION_INFO[key].unit === true ? time(sim[key]) : inUnit(num(sim[key]), SOLVER_OPTION_INFO[key].unit)) : [String(sim[key])]]);
		const turns = declaredSwitchTimes(project);
		const stores = running.filter(([, f]) => f.kind === 'compartment');
		const free = stores.filter(([, { block }]) => block.non_negative === false).map(([q]) => q);
		table(['How the model is run'], [['Setting'], ['Value']], [
			[['Start'], time(sim.start_time)],
			[['End'], time(sim.end_time)],
			[['Output times'], [{ series: own, both: `${own}, and the solver’s own steps`, solver: 'the solver’s own steps' }[sim.spacing] ?? spaced]],
			turns.length ? [['Switch times'], joined(turns.map((s) => value(s)), ', ')] : null,
			Number(sim.min_change_time) > 0 ? [['Rates every'], time(sim.min_change_time)] : null,
			[['Solver'], [`${solverLabel(sim.solver)} (`, { code: sim.solver }, ')']],
			[['Relative tolerance'], num(sim.rtol)],
			[['Absolute tolerance'], num(sim.abstol)],
			stores.length ? [['Kept from going below zero'], [sim.non_negative === false ? 'No compartment'
				: free.length === stores.length ? 'No compartment' : `Every compartment${free.length ? ` but ${names(free)}` : ''}`]] : null,
			Number(sim.decay_ceiling) > 0 ? [['Decay chains stop above'], inUnit(num(sim.decay_ceiling), 'years')] : null,
			...options,
		].filter(Boolean));
		if (!ed.hasDistributions(project)) return;
		// What the results are of was drawn as it was, whatever the next is to be drawn by.
		const drawn = results?.sample;
		const { varied, correlations } = drawn?.drawn ?? { varied: sim.partial, correlations: sim.correlations };
		table(['How it is sampled'], [['Setting'], ['Value']], [
			[['Realisations'], num(drawn?.iterations ?? sim.iterations)],
			[['Drawn by'], [(drawn?.latin ?? sim.sampling !== 'random') ? 'A Latin hypercube' : 'Random numbers']],
			[['Seed'], [String(drawn?.seed ?? sim.seed)]],
			Array.isArray(varied) ? [['Varied'], varied.length
				? [...joined(varied.slice(0, MOST_NAMES).map((name) => [{ code: name }]), ', '),
					`${varied.length > MOST_NAMES ? ` and ${counted(varied.length - MOST_NAMES)} more` : ''}. Every other input is held at the model’s value`]
				: ['Nothing: every input is held at the model’s value']] : null,
		].filter(Boolean));
		const correlated = (correlations ?? []).map((c) => [describeCorrelation(c)]);
		if (correlated.length) { para(['Correlated, by rank:']); body.push({ k: 'items', items: correlated }); }
		const sorts = (sim.categories ?? []).map((c) => [`${c.label}: ${describeCategory(c, timeUnit)}${c.include === false ? ', left out' : ''}`]);
		if (sorts.length) { para(['Realisations are sorted into categories:']); body.push({ k: 'items', items: sorts }); }
	}

	// --- what it came to -----------------------------------------------------
	function outcome({ t, outputs, valuesOf, shown = [], says = '', sample = null }) {
		const byLabel = new Map(outputs.map((o) => [o.label, o]));
		const scenarios = ed.scenarioNames(project);
		const run = `${sample ? ' in the model’s own run' : ''}${scenarios.length ? ` in the scenario ${ed.activeScenario(project)}` : ''}`;
		const when = ['Time (', { unit: timeUnit }, ')'];
		const wanted = shown.map((label) => [byLabel.get(label), valuesOf(label)]).filter(([o, v]) => o && v);
		const peaks = readPeaks(project, t, valuesOf, (label) => byLabel.get(label)?.unit ?? '');
		const numbers = peaksOf(project).filter((d) => !isSeries(d.kind) && peaks.has(String(d.name)));
		const refs = readReferences(project)
			.map((r) => [r, seriesOf(outputs, r).map((i) => [outputs[i], valuesOf(outputs[i].label)]).filter(([, v]) => v)]).filter(([, s]) => s.length);
		if (!wanted.length && !numbers.length && !refs.length && !pictures.has('chart')) return;
		head(1, 'Results');
		const blocks = [...new Set(wanted.map(([o]) => o.block ?? o.label))];
		figure('chart', 'What the run came to', ...(blocks.length > MOST_CHARTED ? [` in ${counted(blocks.length)} blocks`]
			: blocks.length ? [': ', ...joined(blocks.map((b) => [{ code: b }]), ', ')] : []), ...(says ? [`; ${says}`] : []));
		if (sample) realisations(sample, wanted.map(([o]) => o), when);
		table([`The largest value of each line${run}, and its last`], [['Line'], ['Unit'], ['Largest'], when, ['At the end']], wanted.map(([o, v]) => {
			const most = againstLimit(t, v, Infinity);
			return [[{ code: o.label }], [{ unit: text(o.unit) }], roundly(most?.most ?? NaN), roundly(most?.when ?? NaN), roundly(v[v.length - 1])];
		}), { align: ['l', 'l', 'r', 'r', 'r'] });
		table([`Peaks and totals${run}`], [['Name'], ['What it is'], ['Value'], ['Unit']], numbers.map((d) => {
			const it = peaks.get(String(d.name));
			const says = `${PEAK_LABEL[d.kind] ?? d.kind}${d.kind === 'at_time' ? ` ${numberRuns(Number(d.at)).map((r) => r.up ?? r).join('')}` : ''}: `;
			return [[String(d.name)], [says, { code: String(d.of) }], roundly(it.value), [{ unit: text(it.unit) }]];
		}), { align: ['l', 'l', 'r', 'l'] });
		// The nearest to its limit first: where a block has hundreds of series, the rest say little.
		table([`How the results stand to the limits${run}`], [['Limit'], ['Value'], ['Line'], ['Largest'], when, ['Share of the limit']],
			refs.filter(([r]) => r.kind === 'limit').flatMap(([r, all]) => all.map(([o, v]) => [o, againstLimit(t, v, r.value)])
				.filter(([, it]) => it).sort(([, a], [, b]) => b.share - a.share)
				.map(([o, it]) => [[r.name], numberRuns(r.value), [{ code: o.label }], roundly(it.most), roundly(it.when), roundly(it.share)])),
			{ align: ['l', 'r', 'l', 'r', 'r', 'r'] });
		table([`How the model stands to what was measured${run}`], [['Measured data'], ['Points'], ['Model over measured, on average'], ['Within a factor of two']],
			refs.filter(([r]) => r.kind === 'data').map(([r, [[, v]]]) => {
				const it = fitOf(compared(r.points, t, v));
				return [[r.name], [`${it.used} of ${it.points}`], roundly(it.factor), [it.factors ? `${it.within} of ${it.factors}` : '—']];
			}), { align: ['l', 'r', 'r', 'r'] });
	}

	/** What a sample came to: each line where its mean is largest, which is where its bands are looked at. */
	function realisations({ t, iterations, kept = iterations, quantiles, of }, lines, when) {
		const shares = [...new Set([Math.min(...quantiles), 0.5, Math.max(...quantiles)])].filter((p) => quantiles.includes(p));
		const which = kept === iterations ? plural(iterations, 'realisation') : `${counted(kept)} of ${plural(iterations, 'realisation')}`;
		table([`What ${which} came to, each line at the time its mean is largest`],
			[['Line'], ['Unit'], when, ['Mean'], ...shares.map((p) => [p === 0.5 ? 'Median' : `${ordinal(percentOf(p))} percentile`])],
			lines.flatMap((o) => {
				const { mean, q } = of(o.label) ?? {};
				const most = mean && againstLimit(t, mean, Infinity);
				if (!most) return [];
				const i = Array.from(t).indexOf(most.when);
				return [[[{ code: o.label }], [{ unit: text(o.unit) }], roundly(most.when), roundly(most.most), ...shares.map((p) => roundly(q[quantiles.indexOf(p)][i]))]];
			}), { align: ['l', 'l', 'r', 'r', ...shares.map(() => 'r')] });
	}

	// --- what is beside it ---------------------------------------------------
	function review() {
		const found = [...statuses(project)].filter(([q]) => !left.has(q));
		head(1, 'Review');
		table(['What has been reviewed'], [['Block'], ['Status'], ['By'], ['When'], ['Comment']], found.filter(([, s]) => s.state !== 'none').map(([q, s]) => {
			const last = blockOf(q).qa?.history?.at(-1) ?? {};
			return [[{ code: q }], [`${QA_LABEL[s.state]}${s.why ? `: ${s.why}` : ''}`], [text(last.reviewer || last.by)], [text(last.at).slice(0, 10)], [text(last.comment)]];
		}));
		const never = found.filter(([, s]) => s.state === 'none').length;
		if (never) para([`${plural(never, 'block has', 'blocks have')} not been reviewed.`]);
	}

	/** What the letters are, for before the equations: known once all of them are there. */
	const notation = () => {
		const letters = math.legend(layouts);
		const any = (kind) => running.some(([, f]) => f.kind === kind);
		return joined([
			any('compartment') && ['A compartment is given by its rate of change: what flows in and out of it, its own dy/dt term where it has one, and decay.'],
			any('transfer') && ['A transfer carries its rate times what is in the compartment it leaves, where nothing else is said.'],
			letters.length && ['Here ', ...joined(letters.map(({ sign, text: says }) => [{ math: sign }, sign.k === 'letter' ? ` runs over ${says}` : ` is ${says}`]), '; '), '.'],
		], ' ');
	};

	// --- the report ----------------------------------------------------------
	overview();
	if (has('equations') && running.length) {
		head(1, 'Equations');
		para([notation]);
		for (const path of paths) system(path);
	} else if (has('diagrams')) {
		for (const path of paths.slice(1)) figure(`diagram:${path}`, 'The sub-system ', { code: path });
	}
	if (has('data')) { parameters(); tables(); references(); }
	if (has('settings')) { lists(); simulation(); }
	if (has('results') && results?.t?.length) outcome(results);
	if (reviewed(project)) review();
	if (left.size) {
		head(1, 'Left out of the run');
		para([`Switched off, or off with what they belong to: ${names([...left])}.`]);
	}
	// What refers to a number is said now that everything has its own.
	for (const node of body) {
		if (node.say) node.say = said(node.say);
		if (node.rows) node.rows = node.rows.map((row) => row.map(said));
	}
	return {
		title: ed.modelName(project),
		lead: [
			...(text(project.author) ? [['Author', [text(project.author)]]] : []),
			['Date', [at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })]],
			...(made ? [['Made with', [made]]] : []),
		],
		body: body.filter((node) => node.k !== 'para' || node.say.length),
	};
}

/** Names in a line, and how many more there are where they are too many. */
function names(list, most = MOST_NAMES) {
	return list.length <= most ? list.join(', ') : `${list.slice(0, most).join(', ')} and ${counted(list.length - most)} more`;
}
